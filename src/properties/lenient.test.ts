import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  type Configuration,
  configuration,
  configurations,
  describeConfiguration,
  fixedHosts,
  getRow,
  isPendingReservedSlashFix,
  lenientMarks,
  type PathPart,
  type RowSpec,
  respellings,
  rowSpec,
  runOptions,
  selectRow,
  timeout,
  toTableCase,
  urlCase,
  withFlags,
} from './arbitraries.js'

// `valueCase` lowercases a value a read without it keeps as written: README, "`valueCase` lists
// the values read in any letter case, which the main URL writes in lowercase".
const addedMarks = lenientMarks.filter((mark) => mark !== 'valueCase')

const pipeEscapeRegex = /%7c/i

const openEnds: Array<PathPart['kind']> = ['reserved', 'pair']
const queryMarks = ['semicolonSeparator', 'ampersandEntity']

const isQueryMark = (mark: string): boolean => {
  return queryMarks.includes(mark)
}

describe.each(
  configurations.map((configuration) => [describeConfiguration(configuration), configuration]),
)('with %s', (_name, configuration) => {
  it(
    'should keep a read when an extra lenient mark is turned on',
    () => {
      const property = fc.property(
        urlCase(fc.constant(configuration)),
        fc.constantFrom(...addedMarks),
        (urlCase, mark) => {
          const match = urlCase.table.readUrl(urlCase.url)

          fc.pre(!configuration[mark] && match !== undefined)

          const marked: Configuration = { ...configuration, [mark]: true }
          const markedCase = toTableCase(urlCase.specs, marked)

          fc.pre(markedCase !== undefined)

          // A mark that reads text as other text changes a value holding it: README, "`pipeEscape`
          // reads `%7C` and `%7c` as `|`" and "`semicolonSeparator` reads `;` … as `&`".
          fc.pre(!(mark === 'semicolonSeparator' && urlCase.url.includes(';')))
          fc.pre(!(mark === 'ampersandEntity' && urlCase.url.includes('&amp;')))
          fc.pre(!(mark === 'pipeEscape' && pipeEscapeRegex.test(urlCase.url)))

          // TODO: Under `slashRun` the template's slash in front of a `{+x}` takes a run the value
          // held without the mark. See the todo in src/tables.test.ts.
          fc.pre(!(mark === 'slashRun' && match.row.main.includes('{+raw}')))
          fc.pre(!isPendingReservedSlashFix(marked, match.row))

          const markedMatch = markedCase.table.readUrl(urlCase.url)

          // A row the mark lets read the URL takes it in its turn, as "a row reads the other slash
          // in its turn" under `trailingSlash`: README, "How lenient marks combine".
          if (markedMatch?.row.id !== match.row.id && markedMatch?.isLenientMatch) {
            return
          }

          expect(markedMatch?.key).toBe(match.key)
          expect(markedMatch?.values).toEqual(match.values)

          const mainUrl = urlCase.table.getMainUrl(urlCase.url)
          const markedMainUrl = markedCase.table.getMainUrl(urlCase.url)
          const mainMatch = mainUrl && markedCase.table.readUrl(mainUrl)

          // The same holds for the row's main URL, which then reads as another row's, so the URL
          // gets none: README, "Under `trailingSlash`, a row reads the other slash in its turn".
          if (markedMainUrl === undefined && mainMatch && mainMatch.row.id !== match.row.id) {
            return
          }

          expect(markedMainUrl).toBe(mainUrl)
        },
      )

      fc.assert(property, runOptions)
    },
    timeout,
  )
})

describe('with the host www mark', () => {
  const tenantSpec: RowSpec = {
    key: 'feed',
    scheme: 'https',
    host: { kind: 'tenant' },
    path: [{ kind: 'fixed', text: 'feed' }],
    isSlashEnded: false,
    query: 'none',
    fragment: 'none',
    hasAlias: false,
  }
  const specs = fc.array(rowSpec, { minLength: 1, maxLength: 2 }).map((specs) => {
    return [...specs, tenantSpec]
  })
  // TODO: A row on `http` or on a `{host}` entry keeps `www` in its main URL until the fix of
  // ledger 2026-12-02-f9ec and 2026-12-02-e958 lands, so the twin runs on fixed `https` hosts.
  const fixedHost = fc.record({
    kind: fc.constant('fixed' as const),
    host: fc.constantFrom(...fixedHosts),
  })
  const fixedSpecs = fc.tuple(rowSpec, fixedHost, specs).map(([spec, host, specs]) => {
    const fixedSpec: RowSpec = { ...spec, scheme: 'https', host }

    return [fixedSpec, ...specs]
  })
  const configurations = withFlags(configuration, { hostWww: true })

  it(
    'should give the www twin of a fixed or listed host the same main URL',
    () => {
      // TODO: Under `isWwwTenant` a www URL `hostWww` reads gets no main URL, with no tenant row on
      // its domain. See the todo in src/tables.test.ts.
      const twinConfigurations = withFlags(configurations, { isWwwTenant: false })
      const property = fc.property(urlCase(twinConfigurations, fixedSpecs), (urlCase) => {
        const row = getRow(urlCase)
        const url = urlCase.table.buildUrl(row.key, urlCase.values, selectRow(row.id))

        fc.pre(urlCase.index === 0 && url !== undefined)

        const mainUrl = urlCase.table.getMainUrl(url)
        const twin = url.replace('://', '://www.')

        expect(urlCase.table.getMainUrl(twin)).toBe(mainUrl)
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )

  it(
    'should not read www in front of a tenant without the tenant www mark',
    () => {
      const tenantConfigurations = withFlags(configurations, { tenantWww: false })
      const property = fc.property(urlCase(tenantConfigurations, specs), (urlCase) => {
        const row = getRow(urlCase)
        const spec = urlCase.specs[urlCase.index] as RowSpec

        fc.pre(spec.host.kind === 'tenant')

        // TODO: A `{host}` row with a function in `hosts.exact` reads `www` in front of a tenant
        // without any www mark. See the todo in src/tables.test.ts.
        fc.pre(
          !urlCase.specs.some(({ host }) => host.kind === 'exact' && host.entry === 'function'),
        )

        const url = urlCase.table.buildUrl(row.key, urlCase.values, selectRow(row.id))

        fc.pre(url !== undefined)

        const twin = url.replace('://', '://www.')

        expect(urlCase.table.readUrl(twin)).toBeUndefined()
        expect(urlCase.table.isOwnHost(twin)).toBe(false)
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )
})

describe.each(Object.keys(respellings))('with the %s mark', (mark) => {
  const configurations = withFlags(configuration, { [mark]: true })

  it(
    'should give a respelling the mark covers the same main URL',
    () => {
      const property = fc.property(urlCase(configurations), (urlCase) => {
        const row = getRow(urlCase)
        const url = urlCase.table.buildUrl(row.key, urlCase.values, selectRow(row.id))

        fc.pre(url !== undefined)

        const spec = urlCase.specs[urlCase.index] as RowSpec
        const lastPart = spec.path.at(-1)?.kind ?? 'fixed'

        // `trailingSlash` covers a path that ends in fixed text, one value or a list: README.
        fc.pre(!(mark === 'trailingSlash' && openEnds.includes(lastPart)))

        // TODO: Under `slashRun` the template's slash in front of a `{+x}` takes a run, the read
        // stays exact and the pretty main URL keeps the run. See the todo in src/tables.test.ts.
        fc.pre(!(mark === 'slashRun' && row.main.includes('{+raw}')))
        fc.pre(!isPendingReservedSlashFix(urlCase.configuration, row))

        // A `{+x}` at the end of a template takes the rest of the URL as written, query included:
        // README, "Reserved values".
        fc.pre(!(isQueryMark(mark) && row.main.endsWith('{+raw}')))

        // TODO: Under `slashRun` a path with `{slug}-{id}` reads no run on its trailing slash. See
        // the todo in src/tables.test.ts.
        fc.pre(!(mark === 'slashRun' && spec.path.some((part) => part.kind === 'pair')))

        const mainUrl = urlCase.table.getMainUrl(url)
        const respelled = respellings[mark]?.(url) ?? url

        fc.pre(mainUrl !== undefined && respelled !== url)

        const respelledMatch = urlCase.table.readUrl(respelled)

        // A row ranked first, or under `isFallThrough` written first, can take the respelling:
        // README, "Rows are read most specific first".
        if (respelledMatch && respelledMatch.row.id !== row.id) {
          return
        }

        expect(urlCase.table.getMainUrl(respelled)).toBe(mainUrl)
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )
})
