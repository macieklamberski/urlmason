import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  configurations,
  describeConfiguration,
  encodings,
  isPendingReservedSlashFix,
  isPendingWwwFix,
  runOptions,
  timeout,
  urlCase,
} from './arbitraries.js'

describe.each(
  configurations.map((configuration) => [describeConfiguration(configuration), configuration]),
)('with %s', (_name, configuration) => {
  const configurations = fc.constant(configuration)

  it(
    'should return a main URL as itself',
    () => {
      const property = fc.property(urlCase(configurations), (urlCase) => {
        fc.pre(!isPendingWwwFix(urlCase))

        for (const encoding of encodings) {
          const mainUrl = urlCase.table.getMainUrl(urlCase.url, { encoding })

          if (mainUrl === undefined) {
            continue
          }

          expect(urlCase.table.getMainUrl(mainUrl, { encoding })).toBe(mainUrl)
        }
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )

  it(
    'should read a main URL as exact, with the key and values of the URL it came from',
    () => {
      const property = fc.property(urlCase(configurations), (urlCase) => {
        fc.pre(!isPendingWwwFix(urlCase))

        const match = urlCase.table.readUrl(urlCase.url)

        fc.pre(!isPendingReservedSlashFix(configuration, match?.row))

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

          expect(mainMatch?.isExactMatch).toBe(true)
          expect(mainMatch?.key).toBe(match?.key)
          expect(mainMatch?.values).toEqual(match?.values)
        }
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )
})
