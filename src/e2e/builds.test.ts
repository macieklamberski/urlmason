import { describe, expect, it } from 'bun:test'
import * as fc from 'fast-check'
import type { UrlMatch } from '../types.js'
import { encodings, runOptions } from './constants.js'
import {
  namedConfigurations,
  normalizeValues,
  selectRow,
  toTableCase,
  urlCase,
} from './generators.js'
import type { PropertyRow, RowSpec } from './types.js'

describe.each(namedConfigurations)('with $name', ({ configuration }) => {
  const configurations = fc.constant(configuration)

  it('should build a read URL again from its key and values, and read that build the same', async () => {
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

        expect(built).toBeDefined()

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

    await fc.assert(property, runOptions)
  })
})
