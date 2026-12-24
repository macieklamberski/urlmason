import { isAnyOf, isPresent, omit, parseUrl } from 'trousse'
import {
  type CompiledPairs,
  mapPairsParts,
  mapPartPairs,
  type PairsPart,
  pairsPartNames,
  pairsParts,
  readMarkedQuery,
  readPartTexts,
  type UrlPairs,
} from '../pairs.js'
import { toCarriedNames } from '../templates.js'
import type { UrlRow, UrlValue } from '../types.js'
import { toPipedText } from '../utils/checks.js'
import { openTailName } from '../utils/placeholders.js'
import { cutHref, isNamed, isNameOf, type Pair, writeBase, writeQuery } from '../utils/queries.js'
import { type ReadOrigin, readWrittenRest, type TableUrl } from '../utils/urls.js'
import { isSameValue } from '../utils/values.js'
import type { FoundTemplate, RawRead, RowTemplate, TableContext } from './context.js'

const originRegex = /^[^:/?#]+:\/\/[^/?#]*/

const toOtherPart = (part: PairsPart): PairsPart => {
  return part === 'query' ? 'fragment' : 'query'
}

// The pairs of a part a main URL takes from a URL: as the template reads them, or as the main
// URL's pairs read them where the template reads none. Only a fragment can be written as text,
// which holds no pairs.
export const readGivenPairs = (
  template: Pick<RowTemplate, 'pairs' | 'hasFragment'>,
  main: Pick<RowTemplate, 'pairs'>,
  tableUrl: TableUrl,
  part: PairsPart,
): UrlPairs => {
  const pairs = template.pairs[part] ?? (template.hasFragment ? undefined : main.pairs[part])

  return pairs?.readUrl(tableUrl) ?? { pairs: [], searchParams: new URLSearchParams() }
}

// The pairs of each part a read gives its main URL, the ones the main URL keeps of them, and
// whether a mark split a part that only the main URL reads, which the read then needed.
export type KeptPairs = {
  given: Record<PairsPart, Array<Pair>>
  kept: Record<PairsPart, Array<Pair>>
  isMarked: boolean
  movedParts: Array<PairsPart>
}

export const readKeptPairs = (
  context: Pick<TableContext<UrlRow>, 'compiledRows' | 'options'>,
  template: RowTemplate,
  tableUrl: TableUrl,
  rawRead: RawRead,
): KeptPairs => {
  const [main] = context.compiledRows[template.rowIndex]
  // The query and the fragment behind a reserved value are part of it.
  const hasReserved = template.restName !== undefined
  const reads = mapPairsParts((part) => readGivenPairs(template, main, tableUrl, part))
  // The pairs of each part as the template read them, or split as the main URL's pairs split
  // them where the template reads none.
  const given = mapPairsParts((part) => {
    if (hasReserved) {
      return []
    }

    return (rawRead.pairs[part] ?? reads[part].pairs).filter((pair) => pair.text)
  })
  const isKeptOff = (part: PairsPart): boolean => {
    return context.options[pairsParts[part].settings.keepOption] === false
  }
  // A pair the main URL does not name stays in its part, only when its `{?a,b}` or `{&a,b}`
  // names it where it has one, and never under the part's keep option set to false, as
  // `isQueryKept: false`.
  const toKeptPairs = (part: PairsPart, mainPart = part): Array<Pair> => {
    const ownPairs = template.pairs[part]
    const mainPairs = main.pairs[mainPart]

    // A main URL that writes the part as text, as a fragment, keeps none of its pairs.
    if (given[part].length === 0 || (!mainPairs && main.hasFragment)) {
      return []
    }

    const optionalNames = mainPairs?.optionalNames ?? []
    const isKept = (pair: Pair): boolean => {
      // A passed query takes every pair, so each one is a value of the main URL.
      if (mainPairs?.passedName !== undefined) {
        return true
      }

      if (optionalNames.length > 0 || isKeptOff(part)) {
        return isNamed(pair, optionalNames)
      }

      return true
    }
    // A value the alias reads under an optional name is written where the main URL writes it.
    const movedNames = (ownPairs?.optionalNames ?? []).filter((name) => {
      return main.checkNames.includes(name)
    })
    // The main URL writes its own pairs itself, in the part they are read from too.
    const writers = [ownPairs, mainPairs, main.pairs[part]].filter(isPresent)
    const ownNames = [...writers.flatMap((pairs) => pairs.ownNames), ...movedNames]
    const isOwnFlag = (pair: Pair): boolean => {
      return writers.some((pairs) => pairs.isFlagPair(pair, rawRead.values))
    }

    return given[part]
      .filter((pair) => !isNamed(pair, ownNames) && !isOwnFlag(pair) && isKept(pair))
      .map((pair) => (mainPairs?.passedName === undefined ? pair : mainPairs.spellPair(pair)))
  }
  // The parts whose passed pairs the main URL writes in the other part, as `{?rest*}` beside
  // `{&rest*}` of a fragment. Their pairs are kept there as the main URL's own part keeps them.
  const movedParts = pairsPartNames.filter((part) => {
    const passedName = template.pairs[part]?.passedName

    return passedName !== undefined && passedName === main.pairs[toOtherPart(part)]?.passedName
  })
  const ownKept = mapPairsParts((part) => {
    if (movedParts.includes(part)) {
      return []
    }

    const pairs = toKeptPairs(part)

    // A pair no template names would join the passed pairs that move in, so it goes where the part
    // keeps none.
    if (movedParts.includes(toOtherPart(part)) && isKeptOff(part)) {
      return pairs.filter((pair) => isNamed(pair, main.pairs[part]?.optionalNames ?? []))
    }

    return pairs
  })
  const kept = mapPairsParts((part) => {
    const other = toOtherPart(part)

    return movedParts.includes(other)
      ? [...ownKept[part], ...toKeptPairs(other, part)]
      : ownKept[part]
  })
  const isMarked = pairsPartNames.some((part) => {
    return !template.pairs[part] && reads[part].isMarked === true && ownKept[part].length > 0
  })

  return { given, kept, isMarked, movedParts }
}

// The main URL a table writes for a URL it reads, and the reads that check it.
export type TableMains = {
  writeMainUrl: (template: RowTemplate, tableUrl: TableUrl, rawRead: RawRead) => string | undefined
  writeStrictMainUrl: (readBack: FoundTemplate, mainUrl: string) => string | undefined
  readMainUrl: (
    mainUrl: string,
    source: FoundTemplate,
    origin?: ReadOrigin,
  ) => FoundTemplate | undefined
}

export const createMains = <Row extends UrlRow>(
  context: TableContext<Row> & {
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

  // The URL a template read, written as its row's main URL, or undefined where it cannot be.
  const writeMainUrl = (
    template: RowTemplate,
    tableUrl: TableUrl,
    rawRead: RawRead,
  ): string | undefined => {
    const { url } = tableUrl
    const [main] = context.compiledRows[template.rowIndex]
    // The query and the fragment behind a reserved value are part of it, and stay as written but
    // where the pipe escape mark reads `%7C` as `|`.
    const writtenRest = readWrittenRest(tableUrl)
    const { restName } = template
    const hasReserved = restName !== undefined
    const reservedRest = hasReserved
      ? toPipedText(template.pipeNames, restName, writtenRest)
      : writtenRest
    // A fragment no template of the row writes stays, a bare `#` included, but under
    // `isFragmentKept: false`.
    const otherHash =
      context.options.isFragmentKept === false
        ? ''
        : readMarkedQuery(tableUrl, context.lenient).hash
    const {
      given: givenPairs,
      kept: keptPairs,
      movedParts,
    } = readKeptPairs(context, template, tableUrl, rawRead)
    const rawUrl = main.getRawUrl(rawRead, keptPairs)

    if (!rawUrl) {
      return
    }

    // A port names another server, so a URL its main template reads keeps its origin as typed.
    const base =
      url.port && !template.isAlias ? rawUrl.base.replace(originRegex, url.origin) : rawUrl.base
    const mainUrl = `${base}${writeQuery(rawUrl.pairs)}`

    // A port the main URL cannot keep, as one on a host it writes itself, leaves the URL as it is.
    if (url.port && parseUrl(mainUrl)?.port !== url.port) {
      return
    }

    // A parameter or a flag the main URL sets, given under another value or twice, is read
    // differently from server to server, in the query and in fragment pairs alike.
    const isMainPairOther = (part: PairsPart, mainPart = part): boolean => {
      const mainPairs = main.pairs[mainPart]
      const partPairs = givenPairs[part]

      if (!mainPairs) {
        return false
      }

      const ownPairs = template.pairs[part]
      const ownNames = ownPairs?.ownNames ?? []
      const isOwnFlagPair = (pair: Pair): boolean => {
        return ownPairs?.isFlagPair(pair, rawRead.values) === true
      }
      const hasOtherValue = partPairs.some((pair) => {
        const isMainPair = isNamed(pair, mainPairs.ownNames) && !isNamed(pair, ownNames)
        const isMainFlag = mainPairs.isFlagPair(pair, rawRead.values) && !isOwnFlagPair(pair)

        if (!isMainPair && !isMainFlag) {
          return false
        }

        const values = mainPairs.readOwnPair(pair, rawRead.values)

        return !values?.every(([name, value]) => {
          return isSameRead(main, name, value, rawRead.values[name])
        })
      })

      return (
        hasOtherValue ||
        mainPairs.ownNames.some((name) => {
          return (
            !isNameOf(name, ownNames) && partPairs.filter((pair) => isNamed(pair, name)).length > 1
          )
        })
      )
    }

    if (pairsPartNames.some((part) => isMainPairOther(part))) {
      return
    }

    if (movedParts.some((part) => isMainPairOther(part, toOtherPart(part)))) {
      return
    }

    // A value the main URL has no place for is left out, its query and fragment with it.
    if (hasReserved) {
      return main.restName === undefined
        ? `${mainUrl}${rawUrl.hash ?? ''}`
        : `${mainUrl}${reservedRest}`
    }

    // A fragment the alias writes as text is its own, and no part of a main URL that writes none.
    // Pairs of a fragment no template names stay as written pairs, as `#autoplay=1&t=30` behind
    // `#autoplay=1` keeps `#t=30`, as a query keeps them.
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

    // The origin is the one the main URL writes, so a port stays.
    const builtUrl = templateUrl.replace(originRegex, parsedMainUrl.origin)

    // A reserved value holds the query, which stays as the value writes it.
    if (main.restName !== undefined) {
      return builtUrl
    }

    // A fragment the main URL writes is built strictly too, and any other stays as given. Optional
    // names alone, as `#{&t}`, build no `#` without a value.
    const hashStart = builtUrl.includes('#') ? builtUrl.indexOf('#') : builtUrl.length
    const builtBody = builtUrl.slice(0, hashStart)
    const queryStart = builtBody.includes('?') ? builtBody.indexOf('?') : builtBody.length
    const givenTexts = readPartTexts(cutHref(parsedMainUrl))
    const builtTexts = readPartTexts({
      search: builtBody.slice(queryStart),
      hash: builtUrl.slice(hashStart),
    })
    // The build wrote every pair the row names, its optional ones and flags included, and passed
    // pairs took every other pair of their part.
    const toKeptPairs = (pairs: CompiledPairs, text: string): Array<Pair> => {
      return pairs
        .readText(text)
        .filter((pair) => {
          return (
            pair.text &&
            !isNamed(pair, pairs.takenNames) &&
            !pairs.isFlagPair(pair, values) &&
            pairs.passedName === undefined
          )
        })
        .map((pair) => pairs.spellPair(pair, 'strict'))
    }
    const strictPairs = mapPartPairs(main.pairs, (pairs, part) => {
      return [...pairs.readText(builtTexts[part]), ...toKeptPairs(pairs, givenTexts[part])]
    })
    const base = writeBase(builtBody.slice(0, queryStart), strictPairs.query)
    const writeHash = (): string => {
      if (!main.hasFragment) {
        return givenTexts.fragment
      }

      if (!main.pairs.fragment || !strictPairs.fragment) {
        return builtTexts.fragment
      }

      return main.pairs.fragment.write(strictPairs.fragment)
    }

    return `${base}${main.pairs.query.write(strictPairs.query)}${writeHash()}`
  }

  // Whether another row of the source's key reads the main URL by its own main template, as
  // `/us/podcast/{id}` beside `/{locale}/podcast/{id}`, and writes a main URL for it. Its values
  // are named by its own template, so they are not checked against the source's.
  const isKeyMain = (readBack: FoundTemplate, source: FoundTemplate): boolean => {
    const { rowIndex, isAlias } = readBack.template

    if (isAlias || context.rows[rowIndex].key !== context.rows[source.template.rowIndex].key) {
      return false
    }

    const rawRead = context.readRawParams(readBack)

    return (
      rawRead !== undefined &&
      writeMainUrl(readBack.template, readBack.tableUrl, rawRead) !== undefined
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
      if (!isKeyMain(readBack, source)) {
        return
      }

      return readBack
    }

    // A value moved into the main URL can hold its fixed text, as `Alice_by_Bob` written into
    // `{board}_by_{user}`, so the main URL reads under other values.
    const carriedNames = toCarriedNames(readBack.template)
    const isReadAsWritten = Object.entries(readBack.params).every(([name, value]) => {
      const sourceValue = source.params[name]

      // A pair the source does not name is copied into the main URL as written, as `page=3` from
      // an alias into `{?page}`, so it holds no fixed text of the main URL.
      if (sourceValue === undefined && carriedNames.includes(name)) {
        return true
      }

      return isSameRead(readBack.template, name, value, sourceValue)
    })

    if (!isReadAsWritten) {
      return
    }

    return readBack
  }

  return { writeMainUrl, writeStrictMainUrl, readMainUrl }
}
