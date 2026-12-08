import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import { encodings, runOptions } from './constants.js'
import { namedConfigurations, selectRow, urlCase } from './generators.js'

describe.each(namedConfigurations)('with $name', ({ configuration }) => {
  const configurations = fc.constant(configuration)

  it('should return a main URL as itself', () => {
    const property = fc.property(urlCase(configurations), (urlCase) => {
      for (const encoding of encodings) {
        const mainUrl = urlCase.table.getMainUrl(urlCase.url, { encoding })

        if (mainUrl === undefined) {
          continue
        }

        expect(urlCase.table.getMainUrl(mainUrl, { encoding })).toBe(mainUrl)
      }
    })

    fc.assert(property, runOptions)
  })

  it('should read a main URL as exact, with the key and values of the URL it came from', () => {
    const property = fc.property(urlCase(configurations), (urlCase) => {
      const match = urlCase.table.readUrl(urlCase.url)

      for (const encoding of encodings) {
        // A strict main URL writes `|` in a `{+x}` value as `%7C`, which reads only through
        // `pipeEscape`, so never as exact: README "Reserved values", ledger 2026-11-28-5d74.
        if (encoding === 'strict' && String(match?.values.raw).includes('|')) {
          continue
        }

        const mainUrl = urlCase.table.getMainUrl(urlCase.url, { encoding })

        if (mainUrl === undefined) {
          continue
        }

        const mainMatch = urlCase.table.readUrl(mainUrl)
        // Rows that write one main template share its main URL, which reads as the earlier row,
        // of whichever key: ledger 2026-12-05-6203.
        const isSharedMain = mainMatch?.row.main === match?.row.main
        // Another row of the key that writes the main URL as its own reads it under its own
        // names: ledger 2026-12-05-8f2d.
        const isNamedAsSource = isSharedMain || mainMatch?.row.id === match?.row.id

        expect(mainMatch?.isExactMatch).toBe(true)
        expect(mainMatch?.key).toBe(isSharedMain ? mainMatch?.key : match?.key)
        expect(mainMatch?.values).toEqual(isNamedAsSource ? match?.values : mainMatch?.values)
      }
    })

    fc.assert(property, runOptions)
  })

  it('should build the main URL from the values a URL reads, given that URL', () => {
    const property = fc.property(urlCase(configurations), (urlCase) => {
      const match = urlCase.table.readUrl(urlCase.url)

      fc.pre(match !== undefined)

      for (const encoding of encodings) {
        const mainUrl = urlCase.table.getMainUrl(urlCase.url, { encoding })
        const mainMatch = mainUrl === undefined ? undefined : urlCase.table.readUrl(mainUrl)

        // A main URL another row reads first is that row's URL, which a build of the source row
        // never writes.
        if (mainMatch?.row.id !== match.row.id) {
          continue
        }

        const built = urlCase.table.buildUrl(match.key, match.values, {
          ...selectRow(match.row.id),
          rawValues: match.rawValues,
          sourceUrl: urlCase.url,
          encoding,
        })

        expect(built).toBe(mainUrl)
      }
    })

    fc.assert(property, runOptions)
  })
})
