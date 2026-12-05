import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import type { UrlMatch } from '../types.js'
import { encodings, runOptions } from './constants.js'
import {
  buildCase,
  getRow,
  namedConfigurations,
  normalizeValues,
  readByRow,
  selectRow,
  toReadValues,
  toTableCase,
  urlCase,
} from './generators.js'
import type { PropertyRow, RowSpec } from './types.js'

describe.each(namedConfigurations)('with $name', ({ configuration }) => {
  const configurations = fc.constant(configuration)

  it('should read every built URL back as its key and values', () => {
    const property = fc.property(buildCase(configurations), (buildCase) => {
      const row = getRow(buildCase)

      for (const encoding of encodings) {
        const expected = normalizeValues(toReadValues(buildCase), encoding)

        const urls = buildCase.table.buildUrls(row.key, buildCase.values, {
          ...selectRow(row.id),
          encoding,
        })

        for (const url of urls) {
          expect(readByRow(buildCase, url, encoding)).toEqual(expected)
        }
      }
    })

    fc.assert(property, runOptions)
  })

  it('should build a read URL again from its key and values, and read that build the same', () => {
    const property = fc.property(urlCase(configurations), (urlCase) => {
      const match = urlCase.table.readUrl(urlCase.url)

      fc.pre(match !== undefined)

      for (const encoding of encodings) {
        const { raw } = match.values

        // Strict writes `|` as `%7C`, which a `{+x}` value reads back as written, `%7C`, unless
        // `pipeEscape` reads it as `|`: README "Reserved values", ledger 2026-12-02-1ebe.
        if (encoding === 'strict' && !configuration.pipeEscape && String(raw).includes('|')) {
          continue
        }

        const built = urlCase.table.buildUrl(match.key, match.values, {
          ...selectRow(match.row.id),
          encoding,
        })

        // A build the table would read by a row of another shape builds nothing, as a page
        // `feed` beside a fixed `/feed` row: README "Values a build refuses". Built alone, the row
        // writes a URL another row of the table reads.
        const isLandingElsewhere = (): boolean => {
          const index = urlCase.rows.findIndex((row) => row.id === match.row.id)
          const alone = toTableCase([urlCase.specs[index] as RowSpec], configuration)
          const aloneUrl = alone?.table.buildUrl(match.key, match.values, { encoding })
          const otherMatch = aloneUrl === undefined ? undefined : urlCase.table.readUrl(aloneUrl)

          return otherMatch !== undefined && otherMatch.row.id !== match.row.id
        }

        expect(built !== undefined || isLandingElsewhere()).toBe(true)

        fc.pre(built !== undefined)

        // Another row that reads the build first reads it in its own key and values, as a page
        // `/{a}` ahead of a feed `/{+raw}` whose alias `/legacy/{+raw}` reads `/legacy/x` and
        // builds `/x`: README "A row of the same key that reads the built URL first". Row order
        // resolves such an overlap on purpose, so the row alone must read its build back.
        const readBuilt = (): UrlMatch<string, PropertyRow> | undefined => {
          const rebuiltMatch = urlCase.table.readUrl(built)

          if (rebuiltMatch === undefined || rebuiltMatch.row.id === match.row.id) {
            return rebuiltMatch
          }

          const index = urlCase.rows.findIndex((row) => row.id === match.row.id)
          const alone = toTableCase([urlCase.specs[index] as RowSpec], configuration)

          return alone?.table.readUrl(built)
        }

        const rebuiltMatch = readBuilt()
        const rebuiltValues = rebuiltMatch && normalizeValues(rebuiltMatch.values, encoding)

        expect(rebuiltValues).toEqual(normalizeValues(match.values, encoding))
      }
    })

    fc.assert(property, runOptions)
  })
})
