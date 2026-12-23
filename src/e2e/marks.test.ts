import { describe, expect, it } from 'bun:test'
import * as fc from 'fast-check'
import { readAmpersandEntities } from '../utils/queries.js'
import {
  fixedHosts,
  lenientMarks,
  pipeEscapeRegex,
  queryMarks,
  runOptions,
  valueQuestionMarkRegex,
} from './constants.js'
import {
  configuration,
  entityRun,
  getRow,
  namedConfigurations,
  respellings,
  rowSpec,
  selectRow,
  toTableCase,
  urlCase,
  withFlags,
} from './generators.js'
import type { Configuration, PathPart, RowSpec } from './types.js'

// `valueCase` lowercases a value a read without it keeps as written: README, "`valueCase` lists
// the values read in any letter case, which the main URL writes in lowercase".
const addedMarks = lenientMarks.filter((mark) => mark !== 'valueCase')

const openEnds: Array<PathPart['kind']> = ['reserved', 'pair']

const isQueryMark = (mark: string): boolean => {
  return queryMarks.includes(mark)
}

describe.each(namedConfigurations)('with $name', ({ configuration }) => {
  it('should keep a read when an extra lenient mark is turned on', async () => {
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
        // reads `%7C` and `%7c` as `|`", "`semicolonSeparator` reads `;` … as `&`",
        // "`questionMarkSeparator` reads a second `?` … as `&`" and "`ampersandEntity` reads
        // `&amp;` … as `&`".
        fc.pre(!(mark === 'semicolonSeparator' && urlCase.url.includes(';')))
        // A value that holds a `?` is written with it escaped under the mark, so it reads back whole.
        fc.pre(!(mark === 'questionMarkSeparator' && valueQuestionMarkRegex.test(urlCase.url)))
        fc.pre(!(mark === 'ampersandEntity' && readAmpersandEntities(urlCase.url) !== urlCase.url))
        fc.pre(!(mark === 'pipeEscape' && pipeEscapeRegex.test(urlCase.url)))

        const markedMatch = markedCase.table.readUrl(urlCase.url)

        // A template the mark lets read the URL takes it in its turn, an alias of the same row
        // included: README, "Every mark lets a template read a URL in its turn". A generated row
        // has at most one alias, so the row and the alias flag name the template.
        const isOtherTemplate =
          markedMatch?.row.id !== match.row.id || markedMatch?.isAliasMatch !== match.isAliasMatch

        if (isOtherTemplate && markedMatch?.isLenientMatch) {
          return
        }

        // A template the trailing slash mark lets read the URL in its turn yields it to a template
        // of its shape that writes the slash, which reads it as written: README, "Only a template
        // of its shape that writes the URL's slash goes ahead of it".
        if (isOtherTemplate && mark === 'trailingSlash') {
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

    await fc.assert(property, runOptions)
  })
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

  const fixedHost = fc.record({
    kind: fc.constant('fixed' as const),
    host: fc.constantFrom(...fixedHosts),
  })

  const fixedSpecs = fc.tuple(rowSpec, fixedHost, specs).map(([spec, host, specs]) => {
    const fixedSpec: RowSpec = { ...spec, host }

    return [fixedSpec, ...specs]
  })

  const configurations = withFlags(configuration, { hostWww: true })

  it('should give the www twin of a fixed or listed host the same main URL', async () => {
    const property = fc.property(urlCase(configurations, fixedSpecs), (urlCase) => {
      const row = getRow(urlCase)
      const value = urlCase.table.buildUrl(row.key, urlCase.values, selectRow(row.id))

      fc.pre(urlCase.index === 0 && value !== undefined)

      const mainUrl = urlCase.table.getMainUrl(value)
      const twin = value.replace('://', '://www.')

      expect(urlCase.table.getMainUrl(twin)).toBe(mainUrl)
    })

    await fc.assert(property, runOptions)
  })

  it('should not read www in front of a tenant without the tenant www mark', async () => {
    const tenantConfigurations = withFlags(configurations, { tenantWww: false })
    const property = fc.property(urlCase(tenantConfigurations, specs), (urlCase) => {
      const row = getRow(urlCase)
      const spec = urlCase.specs[urlCase.index] as RowSpec

      fc.pre(spec.host.kind === 'tenant')

      const value = urlCase.table.buildUrl(row.key, urlCase.values, selectRow(row.id))

      fc.pre(value !== undefined)

      const twin = value.replace('://', '://www.')

      expect(urlCase.table.readUrl(twin)).toBeUndefined()
      expect(urlCase.table.isOwnHost(twin)).toBe(false)
    })

    await fc.assert(property, runOptions)
  })
})

describe.each(Object.keys(respellings))('with the %s mark', (mark) => {
  const configurations = withFlags(configuration, { [mark]: true })

  it('should give a respelling the mark covers the same main URL', async () => {
    const property = fc.property(urlCase(configurations), entityRun, (urlCase, run) => {
      const row = getRow(urlCase)
      const value = urlCase.table.buildUrl(row.key, urlCase.values, selectRow(row.id))

      fc.pre(value !== undefined)

      const spec = urlCase.specs[urlCase.index] as RowSpec
      const lastPart = spec.path.at(-1)?.kind ?? 'fixed'

      // `trailingSlash` covers a path that ends in fixed text, one value or a list: README.
      fc.pre(!(mark === 'trailingSlash' && openEnds.includes(lastPart)))

      // A `{+x}` keeps a run in front of it in its value as written, so doubling that slash
      // gives another value, not a respelling: README, `slashRun`.
      fc.pre(!(mark === 'slashRun' && row.main.includes('/{+raw}')))

      // A `{+x}` at the end of a template takes the rest of the URL as written, query included:
      // README, "Reserved values".
      fc.pre(!(isQueryMark(mark) && row.main.endsWith('{+raw}')))

      // A `{+x}` value with a `#` holds the query that follows it in the fragment.
      fc.pre(!(isQueryMark(mark) && String(urlCase.values.raw).includes('#')))

      const mainUrl = urlCase.table.getMainUrl(value)
      const respelled = respellings[mark]?.(value, run) ?? value

      fc.pre(mainUrl !== undefined && respelled !== value)

      const respelledMatch = urlCase.table.readUrl(respelled)

      // A row ranked first, or under `isFallThrough` written first, can take the respelling:
      // README, "Rows are read most specific first".
      if (respelledMatch && respelledMatch.row.id !== row.id) {
        return
      }

      expect(urlCase.table.getMainUrl(respelled)).toBe(mainUrl)
    })

    await fc.assert(property, runOptions)
  })
})
