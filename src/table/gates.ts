import { isAnyOf } from 'trousse'
import { type CompiledPairs, type PairsPart, pairsParts } from '../pairs.js'
import type { ReadMatches } from '../templates.js'
import type { UrlRow, UrlValue } from '../types.js'
import { isNameOf } from '../utils/queries.js'
import type { TableUrl } from '../utils/urls.js'
import type { RowTemplate, TableContext } from './context.js'
import type { Gate } from './steps.js'

type FixedPairsTemplate = {
  pairs: { query: Pick<CompiledPairs, 'fixedPairs'>; fragment?: Pick<CompiledPairs, 'fixedPairs'> }
}

type SelectorPairs = Pick<
  CompiledPairs,
  'fixedPairs' | 'valueNames' | 'optionalNames' | 'passedName'
>

type SelectorTemplate = FixedPairsTemplate &
  Pick<RowTemplate, 'asGivenRegex' | 'getOptionalWwwRegex'>

export type GateContext = Pick<TableContext<UrlRow>, 'lenient'> & {
  rows: Array<Pick<UrlRow, 'key'>>
  compiledRows: Array<Array<FixedPairsTemplate>>
  // The parameters that tell each key's feeds apart, and the templates that set a fixed value, in
  // each part made of pairs.
  keySelectorNames: Record<PairsPart, Record<string, Array<string>>>
  fixedPairTemplates: Record<PairsPart, Array<SelectorTemplate>>
}

// A template's read of a URL, with its values after the value steps.
export type GateRead = {
  template: Pick<RowTemplate, 'rowIndex' | 'hasFragment' | 'readRawParams' | 'toRefusal'> & {
    pairs: { query: SelectorPairs; fragment?: SelectorPairs }
  }
  tableUrl: TableUrl
  isWwwOptional: boolean
  matches: ReadMatches
  params: Record<string, UrlValue>
  lowercaseNames: Array<string>
}

const partNames: Array<PairsPart> = ['query', 'fragment']

const toFixedPairs = (
  template: FixedPairsTemplate,
  part: PairsPart,
): CompiledPairs['fixedPairs'] => {
  return template.pairs[part]?.fixedPairs ?? []
}

// A parameter that the templates of a key set to different fixed values, or that only some of
// them set, tells that key's feeds apart, as `alt=rss` beside a row with no `alt`. Under
// another value it names a feed no row knows.
const getSelectorNames = (
  keyTemplates: Array<FixedPairsTemplate>,
  part: PairsPart,
): Array<string> => {
  const fixedNames = keyTemplates.flatMap((template) => {
    return toFixedPairs(template, part).map(([name]) => name)
  })
  const getFixedValues = (template: FixedPairsTemplate, name: string): string => {
    const values = toFixedPairs(template, part)
      .filter(([fixedName]) => fixedName === name)
      .map(([, value]) => value)

    return JSON.stringify([...values].sort((left, right) => left.localeCompare(right)))
  }

  return [...new Set(fixedNames)].filter((name) => {
    return new Set(keyTemplates.map((template) => getFixedValues(template, name))).size > 1
  })
}

export const createGateContext = (
  context: Pick<TableContext<UrlRow>, 'lenient' | 'rows' | 'compiledRows' | 'compiled'>,
): GateContext => {
  const keyRows = Map.groupBy(
    context.compiledRows.entries(),
    ([rowIndex]) => context.rows[rowIndex].key,
  )
  const toKeySelectorNames = (part: PairsPart): Record<string, Array<string>> => {
    return Object.fromEntries(
      [...keyRows].map(([key, keyEntries]) => {
        return [
          key,
          getSelectorNames(
            keyEntries.flatMap(([, templates]) => templates),
            part,
          ),
        ]
      }),
    )
  }
  const toFixedPairTemplates = (part: PairsPart): Array<SelectorTemplate> => {
    return context.compiled.filter((candidate) => toFixedPairs(candidate, part).length > 0)
  }

  return {
    ...context,
    keySelectorNames: {
      query: toKeySelectorNames('query'),
      fragment: toKeySelectorNames('fragment'),
    },
    fixedPairTemplates: {
      query: toFixedPairTemplates('query'),
      fragment: toFixedPairTemplates('fragment'),
    },
  }
}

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
  read: GateRead,
  context: GateContext,
  isCaseFree: boolean,
  part: PairsPart,
): Array<string> => {
  return context.fixedPairTemplates[part]
    .filter((candidate) => {
      const regex = read.isWwwOptional ? candidate.getOptionalWwwRegex() : candidate.asGivenRegex

      return regex.test(read.tableUrl.hostPath)
    })
    .flatMap((candidate) => toFixedPairs(candidate, part))
    .filter(([name, value]) => {
      return !toFixedPairs(read.template, part).some(([ownName, ownValue]) => {
        return isNameOf(name, ownName) && isSameFixedValue(value, ownValue, isCaseFree)
      })
    })
    .map(([name]) => name)
}

const hasUnlistedSelector = (
  read: GateRead,
  context: GateContext,
  isCaseFree: boolean,
  part: PairsPart,
): boolean => {
  const { template, tableUrl } = read
  const pairs = template.pairs[part]

  // A URL with nothing in the part has no parameter to refuse, and a fragment a template writes as
  // text takes any pairs, as a passed query does.
  if (
    !tableUrl.url[part === 'query' ? 'search' : 'hash'] ||
    (part === 'fragment' && template.hasFragment && !pairs)
  ) {
    return false
  }

  const row = context.rows[template.rowIndex]
  const names = [
    ...context.keySelectorNames[part][row.key],
    ...getPathSelectorNames(read, context, isCaseFree, part),
  ]

  // A passed query takes every parameter, so none names a feed the row doesn't know.
  if (names.length === 0 || pairs?.passedName !== undefined) {
    return false
  }

  const rowFixedQuery = context.compiledRows[template.rowIndex].flatMap((candidate) => {
    return toFixedPairs(candidate, part)
  })
  const openNames = [...(pairs?.valueNames ?? []), ...(pairs?.optionalNames ?? [])]

  const { searchParams } = pairsParts[part].readUrl(tableUrl, context.lenient)

  return [...searchParams].some(([name, value]) => {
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
// match. The mark folds ASCII letters only, so a URL the `i` flag of the decoded read took for a
// letter past ASCII in another case, as `/cafÉ` for `/café`, is refused with the mark or without.
export const caseDrift: Gate<GateRead, GateContext> = (read, context) => {
  // A loose read, so an escape never lets the case in. A URL behind an open tail is read too.
  const isRead = (isRespelled: boolean, isCaseFree: boolean, isFlagFolded = false): boolean => {
    const rawRead = read.template.readRawParams(
      read.tableUrl,
      read.matches,
      read.params,
      read.lowercaseNames,
      isRespelled,
      isCaseFree,
      true,
      true,
      isFlagFolded,
    )

    return rawRead !== undefined
  }

  if (isRead(false, false) || isRead(true, false)) {
    return 'taken'
  }

  if (isRead(true, true)) {
    return context.lenient.textCase === true ? 'markTaken' : 'skipped'
  }

  // A URL no spelling reads is taken, as one that writes a value twice two ways, unless it reads
  // with a letter past ASCII folded.
  return isRead(true, true, true) ? 'skipped' : 'taken'
}

export const valueChecks: Gate<GateRead, GateContext> = (read) => {
  return read.template.toRefusal(read.params) === undefined ? 'taken' : 'checkRefused'
}

export const listedSelectors: Gate<GateRead, GateContext> = (read, context) => {
  const hasUnlisted = (isCaseFree: boolean): boolean => {
    return partNames.some((part) => hasUnlistedSelector(read, context, isCaseFree, part))
  }

  if (!hasUnlisted(false)) {
    return 'taken'
  }

  // A fixed value the URL gives in another case needs the fixed case mark.
  if (context.lenient.textCase === true && !hasUnlisted(true)) {
    return 'markTaken'
  }

  return 'refused'
}

// The value checks go before the selectors, so a URL both refuse passes on to the template's shape
// only.
export const readGates: Array<Gate<GateRead, GateContext>> = [
  caseDrift,
  valueChecks,
  listedSelectors,
]
