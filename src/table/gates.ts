import {
  hasUnlistedPair,
  mapPartPairs,
  type PairsPart,
  type PairsTemplate,
  type PartPairs,
  pairsParts,
  partPairs,
  toOtherFixedNames,
  toSelectorNames,
} from '../pairs.js'
import type { ReadMatches } from '../templates.js'
import type { UrlRow, UrlValue } from '../types.js'
import type { TableUrl } from '../utils/urls.js'
import type { RowTemplate, TableContext } from './context.js'
import type { Gate } from './steps.js'

type FixedPairsTemplate = {
  pairs: PartPairs<Pick<PairsTemplate, 'fixedPairs'>>
}

type SelectorTemplate = FixedPairsTemplate &
  Pick<RowTemplate, 'asGivenRegex' | 'getOptionalWwwRegex'>

export type GateContext = Pick<TableContext<UrlRow>, 'lenient'> & {
  rows: Array<Pick<UrlRow, 'key'>>
  compiledRows: Array<Array<FixedPairsTemplate>>
  // The parameters that tell each key's feeds apart in each part, and the templates that set a
  // fixed value.
  keySelectorNames: Record<string, PartPairs<Array<string>>>
  fixedPairTemplates: Array<SelectorTemplate>
}

// A template's read of a URL, with its values after the value steps.
export type GateRead = {
  template: Pick<RowTemplate, 'rowIndex' | 'readRawParams' | 'toRefusal'> & {
    pairs: PartPairs<
      Pick<PairsTemplate, 'fixedPairs' | 'valueNames' | 'optionalNames' | 'passedName'>
    >
  }
  tableUrl: TableUrl
  isWwwOptional: boolean
  matches: ReadMatches
  params: Record<string, UrlValue>
  lowercaseNames: Array<string>
}

export const createGateContext = (
  context: Pick<TableContext<UrlRow>, 'lenient' | 'rows' | 'compiledRows' | 'compiled'>,
): GateContext => {
  const keyRows = Map.groupBy(
    context.compiledRows.entries(),
    ([rowIndex]) => context.rows[rowIndex].key,
  )
  const keySelectorNames: Record<string, PartPairs<Array<string>>> = Object.fromEntries(
    [...keyRows].map(([key, keyEntries]) => {
      const keyTemplates = keyEntries.flatMap(([, templates]) => templates)

      return [
        key,
        mapPartPairs((part) => {
          return toSelectorNames(keyTemplates.map((template) => template.pairs[part].fixedPairs))
        }),
      ]
    }),
  )
  const fixedPairTemplates = context.compiled.filter((candidate) => {
    return pairsParts.some((part) => candidate.pairs[part].fixedPairs.length > 0)
  })

  return { ...context, keySelectorNames, fixedPairTemplates }
}

// A parameter another template taking the same host and path sets to a value this one does
// not set, tells the two apart too, also across keys, as `type=comments` on `/feed`.
const getPathSelectorNames = (
  read: GateRead,
  context: GateContext,
  part: PairsPart,
  isCaseFree: boolean,
): Array<string> => {
  return context.fixedPairTemplates
    .filter((candidate) => {
      const regex = read.isWwwOptional ? candidate.getOptionalWwwRegex() : candidate.asGivenRegex

      return regex.test(read.tableUrl.hostPath)
    })
    .flatMap((candidate) => {
      const ownPairs = read.template.pairs[part].fixedPairs

      return toOtherFixedNames(candidate.pairs[part].fixedPairs, ownPairs, isCaseFree)
    })
}

const hasUnlistedPartSelector = (
  read: GateRead,
  context: GateContext,
  part: PairsPart,
  isCaseFree: boolean,
): boolean => {
  const { template, tableUrl } = read
  const pairs = template.pairs[part]
  const { searchParams } = partPairs[part].settings.readUrl(tableUrl)

  // A URL with no pairs in the part has no parameter to refuse.
  if (searchParams.size === 0) {
    return false
  }

  const row = context.rows[template.rowIndex]
  const names = [
    ...context.keySelectorNames[row.key][part],
    ...getPathSelectorNames(read, context, part, isCaseFree),
  ]

  // A passed name takes every parameter, so none names a feed the row doesn't know.
  if (names.length === 0 || pairs.passedName !== undefined) {
    return false
  }

  const rowFixedPairs = context.compiledRows[template.rowIndex].flatMap((candidate) => {
    return candidate.pairs[part].fixedPairs
  })

  return hasUnlistedPair({
    searchParams,
    selectorNames: names,
    openNames: [...pairs.valueNames, ...pairs.optionalNames],
    fixedPairs: rowFixedPairs,
    isCaseFree,
  })
}

const hasUnlistedSelector = (
  read: GateRead,
  context: GateContext,
  isCaseFree: boolean,
): boolean => {
  return pairsParts.some((part) => hasUnlistedPartSelector(read, context, part, isCaseFree))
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
  if (!hasUnlistedSelector(read, context, false)) {
    return 'taken'
  }

  // A fixed value the URL gives in another case needs the fixed case mark.
  if (context.lenient.textCase === true && !hasUnlistedSelector(read, context, true)) {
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
