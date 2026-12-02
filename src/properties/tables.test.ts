import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import {
  encodings,
  type PropertyRow,
  runOptions,
  tableCase,
  timeout,
  tryDefineTable,
  unrelatedHost,
  urlCase,
} from './arbitraries.js'

const unrelatedRow: PropertyRow = {
  id: 'unrelated',
  key: 'unrelated',
  main: `https://${unrelatedHost}/{a}/feed`,
}

describe('with any table', () => {
  it(
    'should keep the reads of other rows when a row on an unrelated fixed host is added',
    () => {
      const property = fc.property(urlCase(), fc.nat(), (urlCase, position) => {
        const rows = [...urlCase.rows]

        rows.splice(position % (rows.length + 1), 0, unrelatedRow)

        const table = tryDefineTable(rows, urlCase.options)

        fc.pre(table !== undefined)

        const match = urlCase.table.readUrl(urlCase.url)
        const addedMatch = table.readUrl(urlCase.url)

        expect(addedMatch?.row.id).toBe(match?.row.id)
        expect(addedMatch?.values).toEqual(match?.values)

        for (const encoding of encodings) {
          const mainUrl = urlCase.table.getMainUrl(urlCase.url, { encoding })

          expect(table.getMainUrl(urlCase.url, { encoding })).toBe(mainUrl)
        }
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )

  it(
    'should never throw on any string',
    () => {
      const anyString = fc.oneof(
        fc.string(),
        fc.string({ unit: 'binary' }),
        fc.webUrl({ withQueryParameters: true, withFragments: true }),
        urlCase().chain(({ url }) => {
          return fc.tuple(fc.nat({ max: url.length }), fc.string()).map(([offset, text]) => {
            return `${url.slice(0, offset)}${text}${url.slice(offset)}`
          })
        }),
      )
      const property = fc.property(tableCase(), anyString, ({ table }, value) => {
        const reading = () => {
          table.readUrl(value)
          table.readUrl(value, { isAnyHost: true })
          table.getMainUrl(value)
          table.getMainUrl(value, { encoding: 'strict' })
          table.isOwnHost(value)
        }

        expect(reading).not.toThrow()
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )
})
