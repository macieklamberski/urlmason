import { decodePath, endsWithAnyOf, isAnyOf, isString, omit, parseUrl, setKey } from 'trousse'
import type { ParsedTemplate, ReadMatches } from '../templates.js'
import { parseTemplate } from '../templates.js'
import type { UrlKeyMatch, UrlMatch, UrlReadOptions, UrlRow, UrlValue } from '../types.js'
import { lowercaseMarked, toPipeText } from '../utils/checks.js'
import { dropTenantWww, hasHostWwwMark, isListedIn } from '../utils/hosts.js'
import { toSegments } from '../utils/paths.js'
import { basePlaceholder, openTailName, placeholderRegex } from '../utils/placeholders.js'
import {
  entityPrefix,
  isEntityPair,
  isNameOf,
  readAmpersandEntities,
  readSemicolons,
  toUrlQuery,
} from '../utils/queries.js'
import { copyRow } from '../utils/rows.js'
import {
  readQuery,
  readRootedUrl,
  readTableUrl,
  standInOrigin,
  type TableUrl,
  toStandInUrl,
  toTableUrl,
} from '../utils/urls.js'
import { isSameValue } from '../utils/values.js'
import type {
  FoundTemplate,
  OriginNames,
  RawRead,
  ReadOrigin,
  RowTemplate,
  TableContext,
  TableParts,
  TakenTemplate,
} from './context.js'

// The rows a stand-in table reads: with a base only, or every one, and of those the ones a
// template takes.
type RootUrlsOptions = {
  isBaseNeeded: boolean
  takesTemplate: (parsed: ParsedTemplate) => boolean
}

const fixedPathTextRegex = /[^/]/

// Whether the path behind the base holds fixed text, as `viewtopic.php`, which shows where the
// base ends. A path of values alone fits behind a base of any length.
const hasFixedPath = (parsed: ParsedTemplate): boolean => {
  return fixedPathTextRegex.test(parsed.path.replace(placeholderRegex, ''))
}

// The reads of a table: the template a URL is read by, its raw values, and the reads of its own
// rows and of the rows on any host.
export type TableReads<Row extends UrlRow> = {
  canTakeHost: (hostname: string) => boolean
  readTemplate: TableContext<Row>['readTemplate']
  readTableTemplate: TableContext<Row>['readTableTemplate']
  readRawParams: (found: FoundTemplate, isTailTaken?: boolean) => RawRead | undefined
  readOwn: (url: string, origin?: ReadOrigin) => UrlMatch<Row['key'], Row> | undefined
  readRooted: (url: string, readOptions: UrlReadOptions) => UrlMatch<Row['key'], Row> | undefined
}

export const createReads = <Row extends UrlRow>(
  context: Omit<TableContext<Row>, 'readTemplate' | 'readTableTemplate' | 'isSameRead'>,
): TableReads<Row> => {
  type Key = Row['key']

  const hasAmpersandMark = context.lenient.ampersandEntity === true
  const hasTextCaseMark = context.lenient.textCase === true
  const canTakeHost = (hostname: string): boolean => {
    if (context.isAnyHostTaken || context.hostNames.has(hostname)) {
      return true
    }

    return endsWithAnyOf(hostname, context.hostSuffixes)
  }
  // A URL whose `www` host only the host `www` mark reads, as `www.example.com` for a row that
  // writes or lists `example.com`, is read on the host without `www`, so its values, checks and
  // main URL hold the host the rows name. A host a row writes or lists itself stays as given.
  const dropHostWww = (tableUrl: TableUrl): TableUrl => {
    const { hostname } = tableUrl
    const takesAsGiven = (host: string, candidates: Array<RowTemplate>): boolean => {
      return canTakeHost(host) && candidates.some((candidate) => candidate.takesHost(host, false))
    }

    if (
      !hasHostWwwMark(context.options) ||
      !hostname.startsWith('www.') ||
      takesAsGiven(hostname, context.claimed)
    ) {
      return tableUrl
    }

    const bareHost = hostname.slice('www.'.length)
    // `www` in front of a tenant's host is the tenant `www` mark's to read.
    const isTenantHost = isListedIn(
      bareHost.slice(bareHost.indexOf('.') + 1),
      context.options.hosts?.tenant,
    )
    const namedHosts = context.claimed.filter((candidate) => candidate.isNamedHost)
    const isTaken = !isTenantHost && takesAsGiven(bareHost, namedHosts)
    const url = isTaken ? parseUrl(tableUrl.url.href) : undefined

    if (!url) {
      return tableUrl
    }

    url.hostname = bareHost

    return toTableUrl(url)
  }

  // A parameter that the templates of a key set to different fixed values, or that only some of
  // them set, tells that key's feeds apart, as `alt=rss` beside a row with no `alt`. Under
  // another value it names a feed no row knows.
  const getSelectorNames = (keyTemplates: Array<RowTemplate>): Array<string> => {
    const fixedNames = keyTemplates.flatMap((template) => template.fixedQuery.map(([name]) => name))
    const getFixedValues = (template: RowTemplate, name: string): string => {
      const values = template.fixedQuery
        .filter(([fixedName]) => fixedName === name)
        .map(([, value]) => value)

      return JSON.stringify([...values].sort((left, right) => left.localeCompare(right)))
    }

    return [...new Set(fixedNames)].filter((name) => {
      return new Set(keyTemplates.map((template) => getFixedValues(template, name))).size > 1
    })
  }
  const keyRows = Map.groupBy(
    context.compiledRows.entries(),
    ([rowIndex]) => context.rows[rowIndex].key,
  )
  const keySelectorNames: Record<string, Array<string>> = Object.fromEntries(
    [...keyRows].map(([key, keyEntries]) => {
      return [key, getSelectorNames(keyEntries.flatMap(([, templates]) => templates))]
    }),
  )
  const fixedQueryTemplates = context.compiled.filter(
    (candidate) => candidate.fixedQuery.length > 0,
  )
  // A fixed value in another case, as `type=Post` for `type=post`, can be another feed on the
  // server, so only the fixed case mark reads it as the same.
  const isSameFixedValue = (value: string, fixedValue: string, isCaseFree: boolean): boolean => {
    return isCaseFree
      ? isAnyOf(value, fixedValue, (text) => text.toLowerCase())
      : value === fixedValue
  }
  // A parameter another template taking the same host and path sets to a value this one does
  // not set, tells the two apart too, also across keys, as `type=comments` on `/feed`.
  const getPathSelectorNames = (
    template: RowTemplate,
    hostPath: string,
    isWwwOptional: boolean,
    isCaseFree: boolean,
  ): Array<string> => {
    return fixedQueryTemplates
      .filter((candidate) => {
        return (isWwwOptional ? candidate.optionalWwwRegex : candidate.asGivenRegex).test(hostPath)
      })
      .flatMap((candidate) => candidate.fixedQuery)
      .filter(([name, value]) => {
        return !template.fixedQuery.some(([ownName, ownValue]) => {
          return isNameOf(name, ownName) && isSameFixedValue(value, ownValue, isCaseFree)
        })
      })
      .map(([name]) => name)
  }

  const hasUnlistedSelector = (
    template: RowTemplate,
    tableUrl: TableUrl,
    isWwwOptional: boolean,
    isCaseFree: boolean,
  ): boolean => {
    // A URL with no query has no parameter to refuse.
    if (!tableUrl.url.search) {
      return false
    }

    const row = context.rows[template.rowIndex]
    const names = [
      ...keySelectorNames[row.key],
      ...getPathSelectorNames(template, tableUrl.hostPath, isWwwOptional, isCaseFree),
    ]

    // A passed query takes every parameter, so none names a feed the row doesn't know.
    if (names.length === 0 || template.passedName !== undefined) {
      return false
    }

    const rowFixedQuery = context.compiledRows[template.rowIndex].flatMap(
      (candidate) => candidate.fixedQuery,
    )
    const openNames = [...template.valueNames, ...template.optionalNames]

    return [...readQuery(tableUrl).searchParams].some(([name, value]) => {
      const isSelectorName = isNameOf(name, names)
      const isOpenName = isNameOf(name, openNames)

      if (!isSelectorName || isOpenName) {
        return false
      }

      return !rowFixedQuery.some(([fixedName, fixedValue]) => {
        return isNameOf(name, fixedName) && isSameFixedValue(value, fixedValue, isCaseFree)
      })
    })
  }

  // Fixed text in another case, as `/Blog` for `/blog`, can be another page on the server, so a
  // template refuses a URL in another case unless the fixed case mark lets it read, as a lenient
  // match.
  const isCaseDrifted = (
    template: RowTemplate,
    tableUrl: TableUrl,
    matches: ReadMatches,
    params: Record<string, UrlValue>,
    lowercaseNames: Array<string>,
  ): boolean => {
    // A loose read, so an escape never lets the case in. A URL behind an open tail is read too.
    const isRead = (isRespelled: boolean, isCaseFree: boolean): boolean => {
      const read = template.readRawParams(
        tableUrl,
        matches,
        params,
        lowercaseNames,
        isRespelled,
        isCaseFree,
        true,
        true,
      )

      return read !== undefined
    }

    if (isRead(false, false) || isRead(true, false)) {
      return false
    }

    return isRead(true, true)
  }

  // The first template that takes the URL decides. A value a check refuses passes the URL on only
  // to a template of the same shape, as a row for another value of `format`, and a parameter that
  // names a feed the template doesn't know to every later one. Under `isFallThrough` both do.
  // A template the trailing slash mark lets read the URL decides unless a template of its shape
  // takes the URL with the slash as written, as `/p{id}/` does `/p1/` behind `/p{id}`.
  const findTemplate = (
    tableUrl: TableUrl,
    isWwwOptional: boolean,
    origin?: ReadOrigin,
    isPassedOn = context.options.isFallThrough === true,
  ): TakenTemplate | undefined => {
    let refused: TakenTemplate | undefined
    let slashRead: TakenTemplate | undefined
    let checkRefused: RowTemplate | undefined

    for (const template of context.inReadOrder) {
      if (checkRefused && checkRefused.shape !== template.shape) {
        continue
      }

      if (slashRead && slashRead.template.shape !== template.shape) {
        continue
      }

      const spelledRead = template.readParams(tableUrl, isWwwOptional, false, origin)
      let read = spelledRead

      if (!read && template.isSlashFree && !slashRead) {
        read = template.readParams(tableUrl, isWwwOptional, true, origin)
      }

      if (!read) {
        continue
      }

      const writtenParams = read.values
      const pipedParams = { ...writtenParams }

      for (const name of template.pipeNames) {
        const value = pipedParams[name]

        if (isString(value)) {
          setKey(pipedParams, name, toPipeText(value))
        }
      }

      const isPipeRead = template.pipeNames.some((name) => {
        return pipedParams[name] !== writtenParams[name]
      })
      // The checks and everything that reads the values later see a marked value in lowercase.
      const params = lowercaseMarked(
        pipedParams,
        context.lenient.valueCase,
        context.checks,
        context.rowChecks[template.rowIndex],
      )
      // A marked value whose copies the URL writes in two cases, as `alice` and `Alice`, is
      // lowercased in every copy, where no check refuses it in lowercase.
      const isCopyLowercased = read.isCaseBlind && params !== pipedParams
      const lowercaseNames = Object.keys(params).filter((name) => {
        return (
          (isCopyLowercased && (context.lenient.valueCase ?? []).includes(name)) ||
          !isSameValue(params[name], pipedParams[name], (left, right) => left === right)
        )
      })
      const isCaseDrift = isCaseDrifted(template, tableUrl, read.matches, params, lowercaseNames)

      if (isCaseDrift && !hasTextCaseMark) {
        continue
      }

      const isCheckRefused = template.toRefusal(params) !== undefined

      const isSelectorListed = !hasUnlistedSelector(template, tableUrl, isWwwOptional, false)
      // A fixed value the URL gives in another case needs the fixed case mark.
      const isSelectorCaseFree =
        !isSelectorListed &&
        hasTextCaseMark &&
        !hasUnlistedSelector(template, tableUrl, isWwwOptional, true)

      if (!isCheckRefused && (isSelectorListed || isSelectorCaseFree)) {
        const taken: TakenTemplate = {
          template,
          params,
          matches: read.matches,
          lowercaseNames,
          tableUrl,
          isWwwOptional,
          isMarkNeeded:
            (isWwwOptional && !template.asGivenRegex.test(tableUrl.hostPath)) ||
            isPipeRead ||
            read.isCaseBlind ||
            !spelledRead ||
            isSelectorCaseFree ||
            isCaseDrift,
        }

        if (spelledRead) {
          return taken
        }

        slashRead = taken
        continue
      }

      if (isCheckRefused && !isPassedOn && !checkRefused) {
        checkRefused = template
      }

      if (!refused) {
        refused = {
          template,
          lowercaseNames: [],
          tableUrl,
          isWwwOptional,
          isMarkNeeded: false,
        }
      }
    }

    return slashRead ?? (refused && { ...refused, checkRefused })
  }

  // A URL read in its own spelling. With `isTailTaken` the read also takes a URL behind an open
  // tail, for its raw values alone, since such a URL has no main URL.
  const readRawParams = (
    { template, matches, params, lowercaseNames, tableUrl }: FoundTemplate,
    isTailTaken = false,
  ): RawRead | undefined => {
    // An entity left after `&amp;` is read as `&`, as in `&amp;amp;`, or a pair that starts with
    // `amp;`, is written back as `&amp;`, which the mark reads as another query.
    const hasEntityLeft =
      hasAmpersandMark &&
      readQuery(tableUrl).pairs.some((pair) => pair.text.startsWith(entityPrefix))

    if (hasEntityLeft) {
      return
    }

    const readAs = (isRespelled: boolean, isCaseFree: boolean, isLoose: boolean) => {
      return template.readRawParams(
        tableUrl,
        matches,
        params,
        lowercaseNames,
        isRespelled,
        isCaseFree,
        isLoose,
        isTailTaken,
      )
    }
    // Every URL the decoded read takes is read loosely, so it has a main URL, and is not exact.
    const rawRead = readAs(false, false, false) ?? readAs(false, false, true)

    if (rawRead || !(template.isSlashFree || template.isSlashRun || hasTextCaseMark)) {
      return rawRead
    }

    return readAs(true, hasTextCaseMark, true)
  }

  const readTableTemplate = (
    tableUrl: TableUrl,
    origin?: ReadOrigin,
    isPassedOn?: boolean,
  ): TakenTemplate | undefined => {
    // Without the `www` mark a host reads only as a row writes it.
    if (!hasHostWwwMark(context.options)) {
      if (!context.asGivenRegex.test(tableUrl.hostPath)) {
        return
      }

      return findTemplate(tableUrl, false, origin, isPassedOn)
    }

    // With `www` a tenant, a host as given wins, so `www.example.com` is the tenant `www`.
    const asGiven =
      context.options.isWwwTenant && context.asGivenRegex.test(tableUrl.hostPath)
        ? findTemplate(tableUrl, false, origin, isPassedOn)
        : undefined

    if (asGiven) {
      return asGiven
    }

    if (context.optionalWwwRegex.test(tableUrl.hostPath)) {
      return findTemplate(tableUrl, true, origin, isPassedOn)
    }
  }

  // The template a URL is read by. Under the ampersand mark the server sees the query with `&`, so
  // the pairs are the ones of the query with `&amp;` read as `&`.
  const readTemplate = (url: string, origin?: ReadOrigin): FoundTemplate | undefined => {
    const givenUrl = readTableUrl(url)
    const tableUrl = givenUrl && dropHostWww(dropTenantWww(givenUrl, context.options))

    // A host no row takes is none of the rows, so the query is never read for the marks.
    if (!tableUrl || !canTakeHost(tableUrl.hostname)) {
      return
    }

    const takesHostPath = (): boolean => {
      return [context.asGivenRegex, context.optionalWwwRegex].some((regex) =>
        regex.test(tableUrl.hostPath),
      )
    }
    let readableUrl = tableUrl

    if (hasAmpersandMark && takesHostPath() && readQuery(tableUrl).pairs.some(isEntityPair)) {
      const { pairs, hash } = readQuery(tableUrl)

      readableUrl = { ...tableUrl, query: toUrlQuery(readAmpersandEntities(pairs), hash) }
    }

    const hasSemicolon =
      context.lenient.semicolonSeparator === true && readableUrl.url.search.includes(';')

    if (hasSemicolon && takesHostPath()) {
      const { pairs, hash } = readQuery(readableUrl)

      readableUrl = { ...readableUrl, query: toUrlQuery(readSemicolons(pairs), hash) }
    }

    const found = readTableTemplate(readableUrl, origin)

    if (!found?.params || !found.matches) {
      return
    }

    // A rest value reads the query as the URL spells it, so a mark's rewrite of it read nothing.
    const isRewriteRead = readableUrl !== tableUrl && found.template.restName === undefined
    const isWwwDropped = tableUrl !== givenUrl
    const isMarkNeeded = found.isMarkNeeded || isRewriteRead || isWwwDropped

    return { ...found, params: found.params, matches: found.matches, isMarkNeeded }
  }

  // The values of a read are typed from the key it read, which a read here holds as any key.
  const toMatch = (
    match: UrlKeyMatch<string, UrlRow> & { key: Key; row: Row },
  ): UrlMatch<Key, Row> => {
    return match as UrlMatch<Key, Row>
  }

  type RootRow = UrlRow<Key> & { rootRowIndex: number; isMainRead: boolean }
  type RootTable = TableParts<Key, RootRow>
  type RootTables = Record<'all' | 'fixed' | 'based' | 'basedFixed', RootTable>

  // The rows whose host is one placeholder as rows on one fixed host, which stands for whatever
  // host and base a URL is read under. Every other part of a read is the one a table on a fixed
  // host does.
  const defineRootUrls = ({ isBaseNeeded, takesTemplate }: RootUrlsOptions): RootTable => {
    const rootRows: Array<RootRow> = []
    const rootNames: Array<Array<OriginNames>> = []

    for (const [rootRowIndex, row] of context.rows.entries()) {
      const standIns: Array<string> = []
      const standInNames: Array<OriginNames> = []
      let isMainRead = false

      for (const [index, parsed] of context.parsedRows[rootRowIndex].entries()) {
        const { schemeName, hostName } = parsed.jobs

        if (hostName === undefined) {
          continue
        }

        // Everything behind the host as written, the query names of `{?url}` and `{&q}` included.
        const rest = parsed.text.slice(`${parsed.scheme}://${parsed.host}`.length)
        const hasBase = rest.startsWith(basePlaceholder)
        const standInRest = hasBase ? rest.slice(basePlaceholder.length) : rest
        const standIn = parseTemplate(`${standInOrigin}${standInRest}`)

        if ((isBaseNeeded && !hasBase) || !takesTemplate(standIn)) {
          continue
        }

        standIns.push(standIn.text)
        standInNames.push({ schemeName, hostName })

        if (index === 0) {
          isMainRead = true
        }
      }

      const [main, ...aliases] = standIns

      if (main !== undefined) {
        rootRows.push({ ...row, key: row.key, main, aliases, rootRowIndex, isMainRead })
        rootNames.push(standInNames)
      }
    }

    return context.createTable({
      rows: rootRows,
      options: { ...context.options, hosts: undefined },
      originNames: rootNames,
    })
  }

  // Defined on the first any-host read, so a table never read that way compiles no pattern.
  let rootTables: RootTables | undefined

  const getRootTables = (): RootTables => {
    if (!rootTables) {
      rootTables = {
        all: defineRootUrls({ isBaseNeeded: false, takesTemplate: () => true }),
        fixed: defineRootUrls({ isBaseNeeded: false, takesTemplate: hasFixedPath }),
        based: defineRootUrls({ isBaseNeeded: true, takesTemplate: () => true }),
        basedFixed: defineRootUrls({ isBaseNeeded: true, takesTemplate: hasFixedPath }),
      }
    }

    return rootTables
  }

  // A URL read only by the rows whose host is one placeholder, whatever its host: under the base
  // given, or under the base its own path shows. A row without `{/base*}` reads only an empty base.
  const readRooted = (url: string, readOptions: UrlReadOptions): UrlMatch<Key, Row> | undefined => {
    const rootedUrl = readRootedUrl(url)

    if (!rootedUrl) {
      return
    }

    const { parsedUrl, segments } = rootedUrl
    const isSlashRun = context.lenient.slashRun === true
    const baseLengths = isSlashRun ? rootedUrl.runBaseLengths : rootedUrl.baseLengths
    const tables = getRootTables()
    // A base is the first segments of the path, with the empty one in front of its first slash,
    // and without the empty ones of a run of slashes.
    const readBehind = (isFixed: boolean, baseLength: number) => {
      const base = rootedUrl.bases.slice(1, baseLength).filter((segment) => segment)
      const writtenBase = segments.slice(1, baseLength).filter((segment) => segment)
      const table =
        baseLength > 1
          ? tables[isFixed ? 'basedFixed' : 'based']
          : tables[isFixed ? 'fixed' : 'all']

      const origin: ReadOrigin = {
        scheme: parsedUrl.protocol.slice(0, -1),
        host: parsedUrl.host,
        base: base.length > 0 ? base : undefined,
        writtenBase: base.length > 0 ? writtenBase : undefined,
      }

      // The values read hold the scheme and host under the names the row gives them, and the
      // base, a marked base in lowercase.
      return table.readStandIn(toStandInUrl(rootedUrl, baseLength), origin)
    }
    const readUnder = (baseLength: number): UrlMatch<Key, Row> | undefined => {
      const match = readBehind(false, baseLength)

      if (!match) {
        return
      }

      const row = context.rows[match.row.rootRowIndex]
      // A row's slash run mark covers only the path its template writes, not the base.
      const isRunInBase = segments.slice(1, baseLength).includes('')

      return toMatch({
        key: row.key,
        values: match.values,
        row: copyRow(row),
        isAliasMatch: match.isAliasMatch || !match.row.isMainRead,
        isExactMatch: false,
        isLenientMatch: match.isLenientMatch || isRunInBase,
        rawValues: match.rawValues,
      })
    }

    if (readOptions.base !== undefined) {
      const basePath = toSegments(readOptions.base)
      let baseLength = basePath.length + 1

      // Under the slash run mark the base given can hold a run of slashes in the URL, so it ends
      // behind as many segments as it has, the empty ones skipped.
      if (isSlashRun && basePath.length > 0) {
        let count = 0

        for (let index = 1; index < segments.length; index++) {
          if (segments[index]) {
            count += 1
          }

          if (count === basePath.length) {
            baseLength = index + 1

            break
          }
        }
      }

      // Whole segments are compared, so the base `/forum` is no base of `/forums`.
      const urlBase = toSegments(segments.slice(1, baseLength))
      const isUnder =
        urlBase.length === basePath.length &&
        urlBase.every((segment, index) => {
          return isAnyOf(decodePath(segment), decodePath(basePath[index]), (text) =>
            text.toLowerCase(),
          )
        })

      if (!isUnder) {
        return
      }

      return readUnder(baseLength)
    }

    // A row of values alone reads `/forum/viewtopic.php` with no base, as a user in a group, so
    // the bases a row with fixed text reads the URL under go first, each list shortest first.
    for (const baseLength of baseLengths) {
      const match = readBehind(true, baseLength) ? readUnder(baseLength) : undefined

      if (match) {
        return match
      }
    }

    for (const baseLength of baseLengths) {
      const match = readUnder(baseLength)

      if (match) {
        return match
      }
    }
  }

  // A URL read by the table's own rows. A row on the stand-in host gets the scheme, host and base
  // the URL is read under.
  const readOwn = (url: string, origin?: ReadOrigin): UrlMatch<Key, Row> | undefined => {
    const found = readTemplate(url, origin)

    if (!found) {
      return
    }

    const row = context.rows[found.template.rowIndex]
    // The tail is read for the checks alone: no feed is built from it.
    const values = omit(found.params, [openTailName])
    const rawRead = readRawParams(found)
    // A URL with no main URL, as one behind an open tail, still has raw values.
    const valuesRead = rawRead ?? readRawParams(found, true)
    // A value the value case mark lowercased needed the mark, and one already in lowercase did not.
    const isLenientMatch =
      found.isMarkNeeded || found.lowercaseNames.length > 0 || valuesRead?.isRespelled === true
    const isSchemeRewritten =
      found.template.isHttpsWritten && found.tableUrl.url.protocol === 'http:'
    const rawValues = valuesRead && found.template.toRawValues(valuesRead, origin)

    return toMatch({
      key: row.key,
      values,
      row: copyRow(row),
      isAliasMatch: found.template.isAlias,
      isExactMatch:
        rawRead !== undefined && !rawRead.isLoose && !isLenientMatch && !isSchemeRewritten,
      isLenientMatch,
      rawValues,
    })
  }

  return {
    canTakeHost,
    readTemplate,
    readTableTemplate,
    readRawParams,
    readOwn,
    readRooted,
  }
}
