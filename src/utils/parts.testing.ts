import { it } from 'bun:test'
import { isFunction, isPlainObject, isString } from 'trousse'
import type { PairsPart } from '../pairs.js'
import { defineTable as defineQueryTable } from '../tables.js'
import type { UrlRow, UrlTableOptions } from '../types.js'

// The part the pairs of a test are in: the query as written, or the fragment, where `itBoth`
// runs a test a second time with its templates, URLs and results moved behind `#`.
let pairsPart: PairsPart = 'query'

const queryStartRegex = /\{\?|\?/
const trailingOptionalRegex = /\{&[^}]*\}$/
const fixedPairRegex = /^[^={]+=/
const queryMarkRegex = /\?|\{&/
const hashSplitRegex = /#(.*)/s
const hashPathRegex = /^[!/]/
const leadingAmpersandRegex = /^&/

type TwinMethod = 'readUrl' | 'getMainUrl' | 'buildUrl' | 'buildUrls' | 'forSite'

const twinMethods: Array<string> = ['readUrl', 'getMainUrl', 'buildUrl', 'buildUrls', 'forSite']
const twinUrlMethods: Array<string> = ['readUrl', 'getMainUrl']

export const isFragmentPart = (): boolean => {
  return pairsPart === 'fragment'
}

// The fragment twin of a template's query, as `#a={a}{&b}` for `?a={a}{&b}` and `#{&a,b}` for
// `{?a,b}`, or undefined where it has none: no query, a fragment of its own or a bare name.
export const toFragmentTwin = (template: string): string | undefined => {
  if (template.includes('#')) {
    return
  }

  const start = template.search(queryStartRegex)
  const query = start === -1 ? '' : template.slice(start)

  if (query.startsWith('{?')) {
    return `${template.slice(0, start)}#{&${query.slice(2)}`
  }

  const body = query.slice(1)
  const fixed = body.replace(trailingOptionalRegex, '')
  const pieces = fixed.split('&')

  if (!fixed || pieces.some((piece) => piece && !fixedPairRegex.test(piece))) {
    return
  }

  return `${template.slice(0, start)}#${body}`
}

const toTemplates = (row: UrlRow): Array<string> => [row.main, ...(row.aliases ?? [])]

// A row whose every template with a query has a twin, with each template written as its twin. A
// key with a row that has none keeps every row as it is, so no value moves between the parts.
const toFragmentRows = (rows: ReadonlyArray<UrlRow>): Array<UrlRow> => {
  const isTwinRow = (row: UrlRow): boolean => {
    return toTemplates(row).every((template) => {
      return !queryMarkRegex.test(template) || toFragmentTwin(template) !== undefined
    })
  }
  const keptKeys = new Set(rows.filter((row) => !isTwinRow(row)).map((row) => row.key))

  return rows.map((row) => {
    if (keptKeys.has(row.key)) {
      return row
    }

    const toTwin = (template: string) => toFragmentTwin(template) ?? template

    return row.aliases
      ? { ...row, main: toTwin(row.main), aliases: row.aliases.map(toTwin) }
      : { ...row, main: toTwin(row.main) }
  })
}

export const toFragmentUrl = (url: string): string | undefined => {
  return url.includes('#') ? undefined : url.replace('?', '#')
}

// A URL, template, message or value of the twin written back with its fragment pairs as the query.
export const toQueryTwin = (value: unknown): unknown => {
  if (isString(value)) {
    const [base, hash] = value.split(hashSplitRegex)

    if (!value.includes('://') || base.includes('?') || hash === undefined) {
      return value
    }

    if (hash.startsWith('{&')) {
      return `${base}{?${hash.slice(2)}`
    }

    // A lone name is a pair, as `#page` is under the mark.
    const isPairs = Boolean(hash) && !hashPathRegex.test(hash)

    return isPairs ? `${base}?${hash.replace(leadingAmpersandRegex, '')}` : value
  }

  if (Array.isArray(value)) {
    return value.map(toQueryTwin)
  }

  if (isPlainObject(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toQueryTwin(item)]))
  }

  return value
}

// A call of the twin, with a URL moved to the fragment unless a row that keeps its query reads it.
const callTwin = (
  query: object,
  fragment: object,
  queryKeys: Set<string>,
  method: TwinMethod,
  args: Array<unknown>,
): unknown => {
  const call = (table: object, callArgs: Array<unknown>): unknown => {
    return Reflect.apply(Reflect.get(table, method), table, callArgs)
  }
  const readKey = (table: object, url: string): string | undefined => {
    return Reflect.get(Reflect.apply(Reflect.get(table, 'readUrl'), table, [url]) ?? {}, 'key')
  }
  const [first, ...rest] = args
  const url = twinUrlMethods.includes(method) && isString(first) ? first : undefined
  const twinUrl = url === undefined ? undefined : toFragmentUrl(url)
  const queryKey = url === undefined ? undefined : readKey(query, url)
  const key = queryKey ?? (twinUrl === undefined ? undefined : readKey(fragment, twinUrl))
  const isQueryUrl = twinUrl === undefined || (key !== undefined && queryKeys.has(key))
  const result = call(fragment, url === undefined || isQueryUrl ? args : [twinUrl, ...rest])

  if (method === 'forSite' && result) {
    return toTwinTable(call(query, args) ?? {}, () => result, queryKeys)
  }

  return toQueryTwin(result)
}

// The table, which in the fragment part answers each call as its twin.
const toTwinTable = <Table extends object>(
  query: Table,
  toFragment: () => object,
  queryKeys: Set<string>,
): Table => {
  return new Proxy(query, {
    get: (target, property) => {
      const value = Reflect.get(target, property)

      if (!isFragmentPart() || !isFunction(value) || !twinMethods.includes(String(property))) {
        return value
      }

      return (...args: Array<unknown>) => {
        return callTwin(target, toFragment(), queryKeys, String(property) as TwinMethod, args)
      }
    },
  })
}

const readThrown = (define: () => unknown): unknown => {
  try {
    define()
  } catch (error) {
    return new Error(String(toQueryTwin((error as Error).message)))
  }
}

// The table of the rows, which in the fragment part answers as its twin: each template with its
// query moved behind `#` under the fragment pairs mark, its results written back as the query.
export const defineTable: typeof defineQueryTable = (rows, options) => {
  const query = defineQueryTable(rows, options)
  const fragmentRows = toFragmentRows(rows)
  const queryKeys = new Set(
    rows
      .filter((row, index) => fragmentRows[index] === row)
      .filter((row) => toTemplates(row).some((template) => queryMarkRegex.test(template)))
      .map((row) => row.key),
  )
  const fragmentOptions: UrlTableOptions = {
    ...options,
    lenient: { ...options?.lenient, fragmentPairs: true },
  }
  let fragment: object | undefined
  const toFragment = (): object => {
    const thrown = fragment
      ? undefined
      : readThrown(() => defineQueryTable(fragmentRows, fragmentOptions))

    if (thrown) {
      throw thrown
    }

    if (!fragment) {
      fragment = defineQueryTable(fragmentRows, fragmentOptions)
    }

    return fragment
  }

  if (isFragmentPart()) {
    toFragment()
  }

  return toTwinTable(query, toFragment, queryKeys)
}

const inFragment = (run: () => void): void => {
  pairsPart = 'fragment'

  try {
    run()
  } finally {
    pairsPart = 'query'
  }
}

type EachArgs<Case> = Case extends ReadonlyArray<unknown> ? [...Case] : [Case]

// A test of a rule the query and the fragment share: run as written, and once more in the fragment.
export const itBoth = (title: string, test: () => void): void => {
  // biome-ignore lint/nursery/useValidTestTitle: The title is the one the test passes.
  it(title, test)
  // biome-ignore lint/plugin: The title is the one the test passes, which opens with "should".
  it(`${title}, in the fragment`, () => inFragment(test))
}

itBoth.each = <Case>(cases: ReadonlyArray<Case>) => {
  return (title: string, test: (...args: EachArgs<Case>) => void): void => {
    const run = (...args: Array<unknown>) => Reflect.apply(test, undefined, args)
    const runInFragment = (...args: Array<unknown>) => inFragment(() => run(...args))

    // biome-ignore lint/nursery/useValidTestTitle: The title is the one the test passes.
    it.each(cases)(title, run)
    it.each(cases)(`${title}, in the fragment`, runInFragment)
  }
}
