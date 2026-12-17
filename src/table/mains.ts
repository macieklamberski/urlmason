import { isAnyOf, omit, parseUrl, setKey, startsWithAnyOf } from 'trousse'
import type { UrlRow, UrlValue } from '../types.js'
import { toPipedText } from '../utils/checks.js'
import { getListedDomain } from '../utils/hosts.js'
import { openTailName } from '../utils/placeholders.js'
import {
  cutHref,
  isNamed,
  isNameOf,
  parseQuery,
  type QueryPair,
  writeBase,
  writeQuery,
} from '../utils/queries.js'
import { readQuery, readWrittenRest, type TableUrl, toUrlJobValues } from '../utils/urls.js'
import { isSameValue } from '../utils/values.js'
import type { FoundTemplate, RawRead, ReadOrigin, RowTemplate, TableContext } from './context.js'

const originRegex = /^[^:/?#]+:\/\/[^/?#]*/
const httpSchemeRegex = /^http:/

// The main URL a table writes for a URL it reads, and the reads that check it.
export type TableMains = {
  isSameRead: TableContext<UrlRow>['isSameRead']
  isOriginFilled: (source: FoundTemplate) => boolean
  writeMainUrl: (template: RowTemplate, tableUrl: TableUrl, rawRead: RawRead) => string | undefined
  writeStrictMainUrl: (readBack: FoundTemplate, mainUrl: string) => string | undefined
  readMainUrl: (
    mainUrl: string,
    source: FoundTemplate,
    origin?: ReadOrigin,
  ) => FoundTemplate | undefined
}

export const createMains = <Row extends UrlRow>(
  context: Omit<TableContext<Row>, 'isReadByNone' | 'isSameRead'> & {
    readRawParams: (found: FoundTemplate) => RawRead | undefined
  },
): TableMains => {
  // Whether a value a template reads is a value the source URL read: in any case for a host value
  // and one a value case mark covers.
  const isSameRead = (
    template: RowTemplate,
    name: string,
    value: UrlValue | undefined,
    sourceValue: UrlValue | undefined,
  ): boolean => {
    if ([...(context.lenient.valueCase ?? []), ...template.hostNames].includes(name)) {
      return isSameValue(value, sourceValue, (left, right) =>
        isAnyOf(left, right, (text) => text.toLowerCase()),
      )
    }

    return isSameValue(value, sourceValue, (left, right) => left === right)
  }

  // Whether the main URL of a read takes a scheme, host or tenant domain the read holds no value
  // for, which the URL fills.
  const isOriginFilled = (source: FoundTemplate): boolean => {
    const [main] = context.compiledRows[source.template.rowIndex]

    return main.originValueNames.some((name) => source.params[name] === undefined)
  }

  // A template that writes its scheme, host or tenant domain itself reads none, so a main URL that
  // takes one as a value gets it from the URL read.
  const fillOrigin = (template: RowTemplate, url: URL, rawRead: RawRead): RawRead => {
    const { jobs } = context.parsedRows[template.rowIndex][0]
    const params = { ...rawRead.params }
    const values = { ...rawRead.values }
    const origin = toUrlJobValues(jobs, url)
    const parent = getListedDomain(url.hostname, context.options.hosts?.tenant)

    if (jobs.parentName !== undefined && parent !== undefined) {
      setKey(origin, jobs.parentName, parent)
    }

    for (const [name, value] of Object.entries(origin)) {
      setKey(params, name, { value, part: 'host' })
      setKey(values, name, value)
    }

    return {
      ...rawRead,
      params,
      values,
    }
  }

  // The URL a template read, written as its row's main URL, or undefined where it cannot be.
  const writeMainUrl = (
    template: RowTemplate,
    tableUrl: TableUrl,
    givenRead: RawRead,
  ): string | undefined => {
    const { url } = tableUrl
    const rawRead = fillOrigin(template, url, givenRead)
    const [main] = context.compiledRows[template.rowIndex]
    // The query and the fragment behind a reserved value are part of it, and stay as written but
    // where the pipe escape mark reads `%7C` as `|`.
    const writtenRest = readWrittenRest(tableUrl)
    const { restName } = template
    const hasReserved = restName !== undefined
    const reservedRest = hasReserved
      ? toPipedText(template.pipeNames, restName, writtenRest)
      : writtenRest
    const pairs = hasReserved ? [] : rawRead.pairs.filter((pair) => pair.text)
    // A fragment no template of the row writes stays, a bare `#` included, but under
    // `isFragmentKept: false`.
    const otherHash = context.options.isFragmentKept === false ? '' : readQuery(tableUrl).hash
    // A parameter the main URL does not name stays, only when its `{?a,b}` names it where it has
    // one, and never under `isQueryKept: false`.
    const isKept = (pair: QueryPair): boolean => {
      // A passed query takes every pair, so each one is a value of the main URL.
      if (main.passedName !== undefined) {
        return true
      }

      if (main.optionalNames.length > 0 || context.options.isQueryKept === false) {
        return isNamed(pair, main.optionalNames)
      }

      return true
    }

    // A respelled or loosely read URL is written from its values, as an alias is, so the main URL
    // has the slash, the fixed text and the one copy of each pair its template writes.
    const isPrettySpelled =
      !main.hasPrettierValue(rawRead.params) &&
      !main.hasOtherName(pairs) &&
      (main.passedName === undefined ||
        pairs.every((pair) => main.spellUrlPair(pair).text === pair.text))

    if (!template.isAlias && !rawRead.isRespelled && !rawRead.isLoose && isPrettySpelled) {
      const origin = url.port ? undefined : main.getHttpsOrigin(rawRead.params)

      if (hasReserved) {
        return `${origin ?? url.origin}${rawRead.pathname}${reservedRest}`
      }

      const mainPairs = pairs.filter((pair) => {
        return isNamed(pair, main.ownNames) || main.isFlagPair(pair, rawRead.values) || isKept(pair)
      })
      const stayingPairs = main.orderPairs(mainPairs, rawRead.values)
      // A query that needs no change stays as written, an empty one, an empty pair and a bare `#`
      // included.
      const stayingQuery = writeQuery(stayingPairs)
      const query = stayingQuery === writeQuery(pairs) ? writeQuery(rawRead.pairs) : stayingQuery

      return `${origin ?? url.origin}${rawRead.pathname}${query}${rawRead.hash ?? otherHash}`
    }

    // A value the alias reads under an optional name is written where the main URL writes it.
    const movedNames = template.optionalNames.filter((name) => main.checkNames.includes(name))
    const ownNames = [...template.ownNames, ...main.ownNames, ...movedNames]
    const isOwnFlag = (pair: QueryPair): boolean => {
      return template.isFlagPair(pair, rawRead.values) || main.isFlagPair(pair, rawRead.values)
    }
    const keptPairs = pairs
      .filter((pair) => !isNamed(pair, ownNames) && !isOwnFlag(pair) && isKept(pair))
      .map((pair) => (main.passedName === undefined ? pair : main.spellUrlPair(pair)))
    const rawUrl = main.getRawUrl(rawRead, keptPairs)

    if (!rawUrl) {
      return
    }

    // An `https` URL read by its row's main template stays `https`, as it does on an exact read.
    const isSchemeKept = !template.isAlias && url.protocol === 'https:'
    const base = isSchemeKept ? rawUrl.base.replace(httpSchemeRegex, 'https:') : rawUrl.base
    const mainUrl = `${base}${writeQuery(rawUrl.pairs)}`

    // A port the main URL cannot keep, as one on a host it writes itself, leaves the URL as it is.
    if (url.port && parseUrl(mainUrl)?.port !== url.port) {
      return
    }

    // An `https` URL is never written down to `http`.
    if (url.protocol === 'https:' && startsWithAnyOf(mainUrl, 'http:')) {
      return
    }

    const hasOtherValue = pairs.some((pair) => {
      const isMainPair = isNamed(pair, main.ownNames) && !isNamed(pair, template.ownNames)
      const isMainFlag =
        main.isFlagPair(pair, rawRead.values) && !template.isFlagPair(pair, rawRead.values)

      if (!isMainPair && !isMainFlag) {
        return false
      }

      const values = main.readOwnPair(pair, rawRead.values)

      return !values?.every(([name, value]) => isSameRead(main, name, value, rawRead.values[name]))
    })

    // A parameter or a flag the main URL sets, given under another value, is read differently
    // from server to server.
    if (hasOtherValue) {
      return
    }

    // A parameter the main URL sets, given twice, is read differently from server to server.
    const isMainPairTwice = main.ownNames.some((name) => {
      return (
        !isNameOf(name, template.ownNames) && pairs.filter((pair) => isNamed(pair, name)).length > 1
      )
    })

    if (isMainPairTwice) {
      return
    }

    // A value the main URL has no place for is left out, its query and fragment with it.
    if (hasReserved) {
      return main.restName === undefined
        ? `${mainUrl}${rawUrl.hash ?? ''}`
        : `${mainUrl}${reservedRest}`
    }

    // A fragment the alias writes is its own, and no part of a main URL that writes none.
    const givenHash = template.hasFragment ? '' : otherHash

    // The fragment stays as given, as on a URL already on its main host.
    return `${mainUrl}${rawUrl.hash ?? givenHash}`
  }

  // A strict build of the values the main URL reads keeps its fixed text as the template writes it.
  // The pairs no row names are spelled strictly too.
  const writeStrictMainUrl = (readBack: FoundTemplate, mainUrl: string): string | undefined => {
    const [main] = context.compiledRows[readBack.template.rowIndex]
    const values = omit(readBack.params, [openTailName])

    const templateUrl = main.getUrl(values, 'strict').url
    const parsedMainUrl = parseUrl(mainUrl)

    if (!templateUrl || !parsedMainUrl) {
      return
    }

    // The origin is the one the main URL writes, so an `https` URL on an `http` template keeps
    // `https`, and a port stays.
    const builtUrl = templateUrl.replace(originRegex, parsedMainUrl.origin)

    // A reserved value holds the query, which stays as the value writes it.
    if (main.restName !== undefined) {
      return builtUrl
    }

    // A fragment the main URL writes is built strictly too, and any other stays as given.
    const hashStart = main.hasFragment ? builtUrl.indexOf('#') : builtUrl.length
    const hash = main.hasFragment ? builtUrl.slice(hashStart) : cutHref(parsedMainUrl).hash
    const builtBody = builtUrl.slice(0, hashStart)
    const queryStart = builtBody.includes('?') ? builtBody.indexOf('?') : builtBody.length
    // The build wrote every pair the row names, its optional ones and flags included, and a passed
    // query took every other pair.
    const keptPairs = parseQuery(parsedMainUrl.search)
      .filter((pair) => {
        return (
          pair.text &&
          !isNamed(pair, main.takenNames) &&
          !main.isFlagPair(pair, values) &&
          main.passedName === undefined
        )
      })
      .map((pair) => main.spellUrlPair(pair, 'strict'))
    const pairs = [...parseQuery(builtBody.slice(queryStart)), ...keptPairs]
    const base = writeBase(builtBody.slice(0, queryStart), pairs)

    return `${base}${writeQuery(pairs)}${hash}`
  }

  // Whether another row of the source's key reads the main URL by its own main template, as
  // `/us/podcast/{id}` beside `/{locale}/podcast/{id}`, and writes it as its own main URL. Its
  // values are named by its own template, so they are not checked against the source's.
  const isKeyMain = (readBack: FoundTemplate, source: FoundTemplate, mainUrl: string): boolean => {
    const { rowIndex, isAlias } = readBack.template

    if (isAlias || context.rows[rowIndex].key !== context.rows[source.template.rowIndex].key) {
      return false
    }

    const rawRead = context.readRawParams(readBack)

    return (
      rawRead !== undefined &&
      writeMainUrl(readBack.template, readBack.tableUrl, rawRead) === mainUrl
    )
  }

  // The read of a main URL under the row and the values of the URL it was written from, and on the
  // stand-in host under the origin the URL was read under.
  const readMainUrl = (
    mainUrl: string,
    source: FoundTemplate,
    origin?: ReadOrigin,
  ): FoundTemplate | undefined => {
    // A kept parameter can pick another row on the main URL's path, as `type=comments` on `/feed`.
    const readBack = context.readTemplate(mainUrl, origin)
    const [sourceMain] = context.compiledRows[source.template.rowIndex]

    if (!readBack) {
      return
    }

    // An earlier row that writes the same main template reads the main URL first, as the same
    // values.
    const isSourceMain =
      readBack.template.rowIndex === source.template.rowIndex ||
      (!readBack.template.isAlias && readBack.template.text === sourceMain.text)

    if (!isSourceMain) {
      if (!isKeyMain(readBack, source, mainUrl)) {
        return
      }

      return readBack
    }

    // A main URL that took its scheme or host from the URL is one only where a main template reads
    // it, as an alias on a host the table does not list writes none.
    if (readBack.template.isAlias && isOriginFilled(source)) {
      return
    }

    // A value moved into the main URL can hold its fixed text, as `Alice_by_Bob` written into
    // `{board}_by_{user}`, so the main URL reads under other values.
    const { optionalNames, passedName, originValueNames } = readBack.template
    const isReadAsWritten = Object.entries(readBack.params).every(([name, value]) => {
      const sourceValue = source.params[name]

      // A scheme or host the source template writes itself is no value of its read, and the main
      // URL took it from the URL.
      const isFromUrl = !readBack.template.isAlias && originValueNames.includes(name)

      if (sourceValue === undefined && isFromUrl) {
        return true
      }

      // A pair the source does not name is copied into the main URL as written, as `page=3` from
      // an alias into `{?page}`, so it holds no fixed text of the main URL.
      if (sourceValue === undefined && (optionalNames.includes(name) || name === passedName)) {
        return true
      }

      return isSameRead(readBack.template, name, value, sourceValue)
    })

    if (!isReadAsWritten) {
      return
    }

    return readBack
  }

  return { isSameRead, isOriginFilled, writeMainUrl, writeStrictMainUrl, readMainUrl }
}
