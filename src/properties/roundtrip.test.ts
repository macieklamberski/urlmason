import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  buildCase,
  configurations,
  describeConfiguration,
  encodings,
  getRow,
  isPendingReservedSlashFix,
  normalizeValues,
  readByRow,
  readOnRow,
  runOptions,
  selectRow,
  timeout,
  toReadValues,
  urlCase,
} from './arbitraries.js'

describe.each(
  configurations.map((configuration) => [describeConfiguration(configuration), configuration]),
)('with %s', (_name, configuration) => {
  const configurations = fc.constant(configuration)

  it(
    'should read every built URL back as its key and values',
    () => {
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
    },
    timeout,
  )

  it(
    'should build a read URL again from its key and values, and read that build the same',
    () => {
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

          if (isPendingReservedSlashFix(configuration, match.row)) {
            continue
          }

          const built = urlCase.table.buildUrl(match.key, match.values, {
            ...selectRow(match.row.id),
            encoding,
          })

          expect(built).toBeDefined()

          const rebuiltMatch = readOnRow(urlCase, match.row.id, built ?? '')

          const rebuiltValues = rebuiltMatch && normalizeValues(rebuiltMatch.values, encoding)

          expect(rebuiltValues).toEqual(normalizeValues(match.values, encoding))
        }
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )
})
