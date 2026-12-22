import { isAnyOf } from 'trousse'
import type { CompiledPairs } from '../pairs.js'
import type { ReadMatches } from '../templates.js'
import type { UrlRow, UrlValue } from '../types.js'
import { isNameOf } from '../utils/queries.js'
import { readQuery, type TableUrl } from '../utils/urls.js'
import type { RowTemplate, TableContext } from './context.js'
import type { Gate } from './steps.js'

type FixedPairsTemplate = {
  pairs: { query: Pick<CompiledPairs, 'fixedPairs'> }
}

type SelectorTemplate = FixedPairsTemplate &
  Pick<RowTemplate, 'asGivenRegex' | 'getOptionalWwwRegex'>

export type GateContext = Pick<TableContext<UrlRow>, 'lenient'> & {
  rows: Array<Pick<UrlRow, 'key'>>
  compiledRows: Array<Array<FixedPairsTemplate>>
  // The parameters that tell each key's feeds apart, and the templates that set a fixed value.
  keySelectorNames: Record<string, Array<string>>
  fixedPairTemplates: Array<SelectorTemplate>
}

// A template's read of a URL, with its values after the value steps.
export type GateRead = {
  template: Pick<RowTemplate, 'rowIndex' | 'readRawParams' | 'toRefusal'> & {
    pairs: {
      query: Pick<CompiledPairs, 'fixedPairs' | 'valueNames' | 'optionalNames' | 'passedName'>
    }
  }
  tableUrl: TableUrl
  isWwwOptional: boolean
  matches: ReadMatches
  params: Record<string, UrlValue>
  lowercaseNames: Array<string>
}

// A parameter that the templates of a key set to different fixed values, or that only some of
// them set, tells that key's feeds apart, as `alt=rss` beside a row with no `alt`. Under
// another value it names a feed no row knows.
const getSelectorNames = (keyTemplates: Array<FixedPairsTemplate>): Array<string> => {
  const fixedNames = keyTemplates.flatMap((template) => {
    return template.pairs.query.fixedPairs.map(([name]) => name)
  })
  const getFixedValues = (template: FixedPairsTemplate, name: string): string => {
    const values = template.pairs.query.fixedPairs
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
  const keySelectorNames: Record<string, Array<string>> = Object.fromEntries(
    [...keyRows].map(([key, keyEntries]) => {
      return [key, getSelectorNames(keyEntries.flatMap(([, templates]) => templates))]
    }),
  )
  const fixedPairTemplates = context.compiled.filter((candidate) => {
    return candidate.pairs.query.fixedPairs.length > 0
  })

  return { ...context, keySelectorNames, fixedPairTemplates }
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
): Array<string> => {
  return context.fixedPairTemplates
    .filter((candidate) => {
      const regex = read.isWwwOptional ? candidate.getOptionalWwwRegex() : candidate.asGivenRegex

      return regex.test(read.tableUrl.hostPath)
    })
    .flatMap((candidate) => candidate.pairs.query.fixedPairs)
    .filter(([name, value]) => {
      return !read.template.pairs.query.fixedPairs.some(([ownName, ownValue]) => {
        return isNameOf(name, ownName) && isSameFixedValue(value, ownValue, isCaseFree)
      })
    })
    .map(([name]) => name)
}

const hasUnlistedSelector = (
  read: GateRead,
  context: GateContext,
  isCaseFree: boolean,
): boolean => {
  const { template, tableUrl } = read

  // A URL with no query has no parameter to refuse.
  if (!tableUrl.url.search) {
    return false
  }

  const row = context.rows[template.rowIndex]
  const names = [
    ...context.keySelectorNames[row.key],
    ...getPathSelectorNames(read, context, isCaseFree),
  ]

  // A passed query takes every parameter, so none names a feed the row doesn't know.
  if (names.length === 0 || template.pairs.query.passedName !== undefined) {
    return false
  }

  const rowFixedQuery = context.compiledRows[template.rowIndex].flatMap(
    (candidate) => candidate.pairs.query.fixedPairs,
  )
  const { valueNames, optionalNames } = template.pairs.query
  const openNames = [...valueNames, ...optionalNames]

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
