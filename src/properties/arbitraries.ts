import { make } from 'covertable'
import fc from 'fast-check'
import { decodePercent, isPresent, isString, parseUrl } from 'trousse'
import { defineTable } from '../tables.js'
import type {
  UrlBuildOptions,
  UrlEncoding,
  UrlHosts,
  UrlLenient,
  UrlMap,
  UrlMatch,
  UrlRow,
  UrlTable,
  UrlTableOptions,
  UrlValues,
} from '../types.js'

export type HostPart =
  | { kind: 'fixed'; host: string }
  | { kind: 'exact'; entry: 'string' | 'pattern' | 'function' }
  | { kind: 'tenant' }
  | { kind: 'subdomain' }

export type PathPart =
  | { kind: 'fixed'; text: string }
  | { kind: 'value' }
  | { kind: 'list' }
  | { kind: 'reserved' }
  | { kind: 'pair' }

export type QueryPart = 'none' | 'fixed' | 'value' | 'flag' | 'flagValue' | 'names' | 'map'

export type FragmentPart = 'none' | 'fixed' | 'value'

export type RowSpec = {
  key: string
  scheme: 'https' | 'http'
  host: HostPart
  path: Array<PathPart>
  isSlashEnded: boolean
  query: QueryPart
  fragment: FragmentPart
  hasAlias: boolean
}

export type Configuration = {
  textCase: boolean
  valueCase: boolean
  trailingSlash: boolean
  semicolonSeparator: boolean
  ampersandEntity: boolean
  pipeEscape: boolean
  hostWww: boolean
  tenantWww: boolean
  slashRun: boolean
  isFallThrough: boolean
  isQueryKept: boolean
  isWwwTenant: boolean
}

export type PropertyRow = UrlRow & { id: string }

export type PropertyTable = UrlTable<string, PropertyRow>

export type TableCase = {
  specs: Array<RowSpec>
  configuration: Configuration
  rows: Array<PropertyRow>
  options: UrlTableOptions
  table: PropertyTable
  [fc.toStringMethod]?: () => string
}

export type BuildCase = TableCase & {
  index: number
  values: UrlValues
}

export type UrlCase = BuildCase & {
  url: string
}

export const lenientMarks: Array<keyof Configuration> = [
  'textCase',
  'valueCase',
  'trailingSlash',
  'semicolonSeparator',
  'ampersandEntity',
  'pipeEscape',
  'hostWww',
  'tenantWww',
  'slashRun',
]

export const flags: Array<keyof Configuration> = [
  ...lenientMarks,
  'isFallThrough',
  'isQueryKept',
  'isWwwTenant',
]

export const encodings: Array<UrlEncoding> = ['pretty', 'strict']

// Raise for a longer run, as `PROPERTY_RUNS=500 bun test src/properties`.
// biome-ignore lint/style/noProcessEnv: The run count is the one setting of the property suite.
export const numRuns = Number(process.env.PROPERTY_RUNS ?? 100)

export const runOptions: fc.Parameters<unknown> = { numRuns, maxSkipsPerRun: 1000 }

// The time a test of `numRuns` runs takes, for bun's per-test limit.
export const timeout = Math.max(5000, numRuns * 100)

// Every triple of option values appears in at least one configuration.
export const configurations: Array<Configuration> = make(
  Object.fromEntries(flags.map((flag) => [flag, [false, true]])),
  { strength: 3 },
).map((row) => {
  return row as Configuration
})

export const tenantDomain = 'example.org'
export const exactHost = 'example.com'
export const subdomainHost = 'feeds.example.com'
export const unrelatedHost = 'static.example.com'
export const valueCaseNames = ['a', 'user']

export const fixedHosts = ['example.com', 'blog.example.com']
const fixedSegments = ['feed', 'posts', 'rss.xml']
const valueNames = ['a', 'b', 'c']
const mapNames = ['utm', 'ref', 'lang']
const keys = ['feed', 'page', 'post']

const exactHostRegex = /^example\.com$/
const placeholderRegex = /\{[?/+#]?([^}*]+)\*?\}/g
const reservedEndRegex = /\{\+raw\}\/?(?:$|[?#]|\{\?)/
const queryRegex = /\?[^#]*/
const httpsRegex = /^https:/

// Characters a value may hold: unreserved, reserved, `+`, space, `%` and text outside ASCII.
const valueCharacters = [...'aZ09-._~', ...'+ %', ...'/?#&=|:@!', ...'é日😀']

const plainValue = fc.string({
  unit: fc.constantFrom(...valueCharacters),
  minLength: 1,
  maxLength: 5,
})

const tenantValue = fc.stringMatching(/^[a-z0-9]{1,6}$/)

const hostPart: fc.Arbitrary<HostPart> = fc.oneof(
  fc.record({ kind: fc.constant('fixed' as const), host: fc.constantFrom(...fixedHosts) }),
  fc.record({
    kind: fc.constant('exact' as const),
    entry: fc.constantFrom('string' as const, 'pattern' as const, 'function' as const),
  }),
  fc.constant({ kind: 'tenant' as const }),
  fc.constant({ kind: 'subdomain' as const }),
)

const pathPart: fc.Arbitrary<PathPart> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant('fixed' as const),
      text: fc.constantFrom(...fixedSegments),
    }),
  },
  { weight: 3, arbitrary: fc.constant({ kind: 'value' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'list' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'reserved' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'pair' as const }) },
)

export const rowSpec: fc.Arbitrary<RowSpec> = fc.record({
  key: fc.constantFrom(...keys),
  scheme: fc.constantFrom('https' as const, 'http' as const),
  host: hostPart,
  path: fc.array(pathPart, { minLength: 1, maxLength: 3 }),
  isSlashEnded: fc.boolean(),
  query: fc.constantFrom<QueryPart>('none', 'fixed', 'value', 'flag', 'flagValue', 'names', 'map'),
  fragment: fc.constantFrom<FragmentPart>('none', 'none', 'fixed', 'value'),
  hasAlias: fc.boolean(),
})

const writeHost = (host: HostPart): string => {
  if (host.kind === 'fixed') {
    return host.host
  }

  if (host.kind === 'tenant') {
    return `{user}.${tenantDomain}`
  }

  return '{host}'
}

const writePath = (parts: Array<PathPart>): string => {
  let path = ''
  let valueIndex = 0

  for (const part of parts) {
    if (part.kind === 'fixed') {
      path += `/${part.text}`
      continue
    }

    if (part.kind === 'value') {
      path += `/{${valueNames[valueIndex]}}`
      valueIndex += 1
      continue
    }

    if (part.kind === 'list') {
      path += '{/tags*}'
      continue
    }

    if (part.kind === 'reserved') {
      path += '/{+raw}'
      continue
    }

    path += '/{slug}-{id}'
  }

  return path
}

const writeQuery = (query: QueryPart): string => {
  switch (query) {
    case 'none':
      return ''
    case 'fixed':
      return '?alt=rss'
    case 'value':
      return '?p={page}'
    case 'flag':
      return '?xml'
    case 'flagValue':
      return '?article{num}'
    case 'names':
      return '{?q,limit}'
    case 'map':
      return '{?extra*}'
  }
}

const writeFragment = (fragment: FragmentPart): string => {
  switch (fragment) {
    case 'none':
      return ''
    case 'fixed':
      return '#top'
    case 'value':
      return '#!/item/{frag}'
  }
}

export const writeTemplate = (spec: RowSpec, prefix = ''): string => {
  const path = `${prefix}${writePath(spec.path)}${spec.isSlashEnded ? '/' : ''}`

  return `${spec.scheme}://${writeHost(spec.host)}${path}${writeQuery(spec.query)}${writeFragment(spec.fragment)}`
}

export const toRow = (spec: RowSpec, index: number): PropertyRow => {
  const row: PropertyRow = { id: `row${index}`, key: spec.key, main: writeTemplate(spec) }

  if (spec.hasAlias) {
    row.aliases = [writeTemplate(spec, '/legacy')]
  }

  return row
}

const toHosts = (specs: Array<RowSpec>): UrlHosts | undefined => {
  const hosts: UrlHosts = {}

  for (const { host } of specs) {
    if (host.kind === 'tenant') {
      hosts.tenant = [tenantDomain]
    }

    if (host.kind === 'subdomain') {
      hosts.subdomain = [subdomainHost]
    }

    if (host.kind !== 'exact') {
      continue
    }

    const exact = hosts.exact ?? []

    if (host.entry === 'string') {
      exact.push(exactHost)
    }

    if (host.entry === 'pattern') {
      exact.push(exactHostRegex)
    }

    if (host.entry === 'function') {
      exact.push((value) => value === exactHost)
    }

    hosts.exact = exact
  }

  if (Object.keys(hosts).length === 0) {
    return
  }

  return hosts
}

export const getNames = (rows: Array<UrlRow>): Array<string> => {
  const templates = rows.flatMap((row) => [row.main, ...(row.aliases ?? [])])
  const names = templates.flatMap((template) => {
    return [...template.matchAll(placeholderRegex)].flatMap((match) => {
      return (match[1] ?? '').split(',')
    })
  })

  return [...new Set(names)]
}

export const toOptions = (
  configuration: Configuration,
  specs: Array<RowSpec>,
  rows: Array<UrlRow>,
): UrlTableOptions => {
  const lenient: UrlLenient = {}
  const names = getNames(rows)

  for (const mark of lenientMarks) {
    if (!configuration[mark] || mark === 'valueCase') {
      continue
    }

    lenient[mark as Exclude<keyof UrlLenient, 'valueCase'>] = true
  }

  const valueCase = valueCaseNames.filter((name) => names.includes(name))

  if (configuration.valueCase && valueCase.length > 0) {
    lenient.valueCase = valueCase
  }

  return {
    hosts: toHosts(specs),
    lenient,
    isFallThrough: configuration.isFallThrough,
    isQueryKept: configuration.isQueryKept,
    isWwwTenant: configuration.isWwwTenant,
  }
}

export const tryDefineTable = (
  rows: Array<PropertyRow>,
  options: UrlTableOptions,
): PropertyTable | undefined => {
  try {
    return defineTable(rows, options)
  } catch {}
}

export const configuration: fc.Arbitrary<Configuration> = fc.record(
  Object.fromEntries(flags.map((flag) => [flag, fc.boolean()])) as Record<
    keyof Configuration,
    fc.Arbitrary<boolean>
  >,
)

export const specs: fc.Arbitrary<Array<RowSpec>> = fc.array(rowSpec, { minLength: 1, maxLength: 3 })

// A counterexample as the rows, options, values and URL that reproduce it.
const printCase = function (this: Partial<UrlCase>): string {
  const { rows, options, index, values, url } = this

  return fc.stringify({ rows, options, index, values, url })
}

export const toTableCase = (
  specs: Array<RowSpec>,
  configuration: Configuration,
): TableCase | undefined => {
  const rows = specs.map(toRow)
  const options = toOptions(configuration, specs, rows)
  const table = tryDefineTable(rows, options)

  if (!table) {
    return
  }

  return { specs, configuration, rows, options, table, [fc.toStringMethod]: printCase }
}

// A table of 1 to 3 rows that defines, under a configuration drawn from the one given.
export const tableCase = (
  configurations: fc.Arbitrary<Configuration> = configuration,
  rowSpecs: fc.Arbitrary<Array<RowSpec>> = specs,
): fc.Arbitrary<TableCase> => {
  return fc
    .tuple(rowSpecs, configurations)
    .map(([specs, configuration]) => toTableCase(specs, configuration))
    .filter(isPresent)
}

const hostValue = (spec: RowSpec): fc.Arbitrary<string> | undefined => {
  if (spec.host.kind === 'exact') {
    return fc.constant(exactHost)
  }

  if (spec.host.kind === 'subdomain') {
    return fc.constantFrom(subdomainHost, `news.${subdomainHost}`)
  }
}

const mapValue: fc.Arbitrary<UrlMap> = fc.dictionary(fc.constantFrom(...mapNames), plainValue, {
  minKeys: 1,
  maxKeys: 2,
})

// The values a row's templates take, each name drawn by the job it has there.
export const valuesFor = (spec: RowSpec): fc.Arbitrary<UrlValues> => {
  const values: Record<string, fc.Arbitrary<UrlValues[string]>> = {}
  const host = hostValue(spec)

  if (host) {
    values.host = host
  }

  if (spec.host.kind === 'tenant') {
    values.user = tenantValue
  }

  let valueIndex = 0

  for (const part of spec.path) {
    if (part.kind === 'value') {
      values[valueNames[valueIndex] ?? 'a'] = plainValue
      valueIndex += 1
    }

    if (part.kind === 'list') {
      values.tags = fc.array(plainValue, { minLength: 1, maxLength: 3 })
    }

    if (part.kind === 'reserved') {
      values.raw = plainValue
    }

    if (part.kind === 'pair') {
      values.slug = plainValue
      values.id = plainValue
    }
  }

  if (spec.query === 'value') {
    values.page = plainValue
  }

  if (spec.query === 'flagValue') {
    values.num = plainValue
  }

  if (spec.query === 'names') {
    values.q = fc.option(plainValue, { nil: undefined })
    values.limit = fc.option(plainValue, { nil: undefined })
  }

  if (spec.query === 'map') {
    values.extra = mapValue
  }

  if (spec.fragment === 'value') {
    values.frag = plainValue
  }

  return fc.record(values)
}

export const buildCase = (
  configurations?: fc.Arbitrary<Configuration>,
  rowSpecs?: fc.Arbitrary<Array<RowSpec>>,
): fc.Arbitrary<BuildCase> => {
  return tableCase(configurations, rowSpecs).chain((tableCase) => {
    return fc.nat({ max: tableCase.specs.length - 1 }).chain((index) => {
      const spec = tableCase.specs[index] as RowSpec

      return valuesFor(spec).map((values) => {
        return { ...tableCase, index, values }
      })
    })
  })
}

// The values a read gives back for the values built: no missing ones, and the value case
// names in lowercase.
export const toReadValues = (buildCase: BuildCase): UrlValues => {
  const lowercased = buildCase.options.lenient?.valueCase ?? []
  const values: UrlValues = {}

  for (const [name, value] of Object.entries(buildCase.values)) {
    if (value === undefined) {
      continue
    }

    values[name] = lowercased.includes(name) && isString(value) ? value.toLowerCase() : value
  }

  return values
}

export const selectRow = (id: string): UrlBuildOptions<PropertyRow> => {
  return { select: (row) => row.id === id }
}

// Respellings a table may read as the same URL, each under a mark or in plain URL syntax.
export const respellings: Record<string, (url: string) => string> = {
  trailingSlash: (url) => {
    const parsed = parseUrl(url)

    if (!parsed) {
      return url
    }

    parsed.pathname = parsed.pathname.endsWith('/')
      ? parsed.pathname.slice(0, -1)
      : `${parsed.pathname}/`

    return parsed.href
  },
  semicolonSeparator: (url) => url.replace(queryRegex, (query) => query.replaceAll('&', ';')),
  ampersandEntity: (url) => url.replace(queryRegex, (query) => query.replaceAll('&', '&amp;')),
  slashRun: (url) => {
    const parsed = parseUrl(url)

    if (!parsed) {
      return url
    }

    parsed.pathname = parsed.pathname.replaceAll('/', '//')

    return parsed.href
  },
  textCase: (url) => {
    const parsed = parseUrl(url)

    if (!parsed) {
      return url
    }

    parsed.pathname = parsed.pathname
      .split('/')
      .map((segment) => (fixedSegments.includes(segment) ? segment.toUpperCase() : segment))
      .join('/')

    return parsed.href
  },
}

// Built URLs and their respellings, as URLs a table may read.
export const urlCase = (
  configurations?: fc.Arbitrary<Configuration>,
  rowSpecs?: fc.Arbitrary<Array<RowSpec>>,
): fc.Arbitrary<UrlCase> => {
  return buildCase(configurations, rowSpecs)
    .map((buildCase) => {
      const row = buildCase.rows[buildCase.index] as PropertyRow
      const urls = encodings.flatMap((encoding) => {
        return buildCase.table.buildUrls(row.key, buildCase.values, {
          ...selectRow(row.id),
          encoding,
        })
      })
      const respelled = urls.flatMap((url) => {
        return [
          url,
          ...Object.values(respellings).map((respell) => respell(url)),
          url.replace(httpsRegex, 'http:'),
          url.replace('://', '://www.'),
          url.includes('?') ? `${url}&utm_source=x` : `${url}?utm_source=x`,
        ]
      })

      return { buildCase, respelled }
    })
    .filter(({ respelled }) => respelled.length > 0)
    .chain(({ buildCase, respelled }) => {
      return fc.constantFrom(...respelled).map((url) => {
        return { ...buildCase, url }
      })
    })
}

export const describeConfiguration = (configuration: Configuration): string => {
  const marks = flags.filter((flag) => configuration[flag])

  return marks.length > 0 ? marks.join(', ') : 'no options'
}

export const getRow = (buildCase: BuildCase): PropertyRow => {
  return buildCase.rows[buildCase.index] as PropertyRow
}

// The read of a URL by the row given: the table's, or where another row ranks first and takes
// it, a table of that row alone.
export const readByRow = (
  buildCase: BuildCase,
  url: string,
  encoding: UrlEncoding,
): UrlValues | undefined => {
  const row = getRow(buildCase)
  const match = buildCase.table.readUrl(url)

  if (!match) {
    return
  }

  const expected = normalizeValues(toReadValues(buildCase), encoding)

  if (
    match.row.id === row.id &&
    Bun.deepEquals(normalizeValues(match.values, encoding), expected)
  ) {
    return expected
  }

  const spec = buildCase.specs[buildCase.index] as RowSpec

  // Under `isFallThrough` a row's main URL reads ahead of its aliases, so it can take an alias
  // URL: README, "A table with isFallThrough reads its rows in the order written".
  for (const template of [row.main, ...(row.aliases ?? [])]) {
    const alone: PropertyRow = { id: row.id, key: row.key, main: template }
    const options = toOptions(buildCase.configuration, [spec], [alone])
    const table = tryDefineTable([alone], options)

    if (table?.buildUrl(row.key, buildCase.values, { encoding }) !== url) {
      continue
    }

    const aloneMatch = table.readUrl(url)

    return aloneMatch && normalizeValues(aloneMatch.values, encoding)
  }
}

// The read of a URL by the row given, or where another row ranks first and takes it, by a table of
// that row alone: README, "Rows are read most specific first".
export const readOnRow = (
  tableCase: TableCase,
  rowId: string,
  url: string,
): UrlMatch<string, PropertyRow> | undefined => {
  const match = tableCase.table.readUrl(url)

  if (match?.row.id === rowId) {
    return match
  }

  const index = tableCase.rows.findIndex(({ id }) => id === rowId)
  const spec = tableCase.specs[index] as RowSpec

  return toTableCase([spec], tableCase.configuration)?.table.readUrl(url)
}

const decodeValue = (value: UrlValues[string]): UrlValues[string] => {
  if (isString(value)) {
    return decodePercent(value)
  }

  if (Array.isArray(value)) {
    return value.map(decodePercent)
  }

  if (value === undefined) {
    return
  }

  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => {
      return [name, Array.isArray(item) ? item.map(decodePercent) : decodePercent(item)]
    }),
  )
}

// Values compared up to their escapes where a URL spells them so. A `{+x}` value reads as
// written: README "`{+x}` sits in the path…, never decoded". A pretty build decodes an escape a
// value holds: README "`Hello%21` builds `Hello!`", ledger 2026-11-25-3278.
export const normalizeValues = (values: UrlValues, encoding: UrlEncoding): UrlValues => {
  const names = encoding === 'pretty' ? Object.keys(values) : ['raw']
  const normalized: UrlValues = { ...values }

  for (const name of names) {
    normalized[name] = decodeValue(values[name])
  }

  return normalized
}

// TODO: Under `hostWww` a main URL keeps `www` for a row on `http` and for a host a `{host}` entry
// reads only through the mark. Fix decided in ledger 2026-12-02-f9ec and 2026-12-02-e958.
export const isPendingWwwFix = (urlCase: UrlCase): boolean => {
  const host = parseUrl(urlCase.url)?.hostname ?? ''

  return (
    urlCase.configuration.hostWww && host.startsWith('www.') && !host.endsWith(`.${subdomainHost}`)
  )
}

// TODO: Under `trailingSlash` a `{+x}` at the end of the path reads the other slash: its pretty
// main URL keeps the slash, a run of two reads a value no build writes, and with `textCase` a
// read gets no main URL. See the todos in src/tables.test.ts.
export const isPendingReservedSlashFix = (
  configuration: Configuration,
  row: UrlRow | undefined,
): boolean => {
  return configuration.trailingSlash && reservedEndRegex.test(row?.main ?? '')
}

export const withFlags = (
  configurations: fc.Arbitrary<Configuration>,
  forced: Partial<Configuration>,
): fc.Arbitrary<Configuration> => {
  return configurations.map((configuration) => {
    return { ...configuration, ...forced }
  })
}
