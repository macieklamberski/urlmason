import { describe, expect, it } from 'bun:test'
import fc from 'fast-check'
import type { UrlValues } from '../types.js'
import {
  type BuildCase,
  buildCase,
  getRow,
  runOptions,
  selectRow,
  timeout,
  urlCase,
} from './arbitraries.js'

const unreservedRegex = /^[\w.~-]$/
const originRegex = /^[^/]+\/\/[^/?#]+/
const fragmentRegex = /#(.*)/s
const queryRegex = /\?(.*)/s

// The URL a row builds from its values, and the same URL with one unreserved character of a
// value written as its escape, found where a build with another character there differs.
const toEscapedPair = (
  buildCase: BuildCase,
  name: string,
  index: number,
): [string, string] | undefined => {
  const row = getRow(buildCase)
  const value = buildCase.values[name]

  if (typeof value !== 'string') {
    return
  }

  const character = value[index] ?? ''
  const other = character === 'a' ? 'b' : 'a'
  const otherValues: UrlValues = {
    ...buildCase.values,
    [name]: `${value.slice(0, index)}${other}${value.slice(index + 1)}`,
  }
  const url = buildCase.table.buildUrl(row.key, buildCase.values, selectRow(row.id))
  const otherUrl = buildCase.table.buildUrl(row.key, otherValues, selectRow(row.id))

  if (!url || !otherUrl || url.length !== otherUrl.length) {
    return
  }

  const offsets = [...url].flatMap((urlCharacter, offset) => {
    return urlCharacter === otherUrl[offset] ? [] : [offset]
  })
  const offset = offsets[0]

  if (offsets.length !== 1 || offset === undefined) {
    return
  }

  const escaped = `%${character.charCodeAt(0).toString(16).toUpperCase()}`

  return [url, `${url.slice(0, offset)}${escaped}${url.slice(offset + 1)}`]
}

const getPairName = (pair: string): string => {
  return pair.split('=')[0] ?? ''
}

// Pairs in the order given by their indexes, but pairs of one name keep their order, since a
// passed query reads them as a list.
const reorderPairs = (pairs: Array<string>, order: Array<number>): Array<string> => {
  const remaining = [...pairs]

  return order.map((index) => {
    const name = getPairName(pairs[index] ?? '')
    const position = remaining.findIndex((pair) => getPairName(pair) === name)

    return remaining.splice(position, 1)[0] ?? ''
  })
}

describe('with respelled URLs', () => {
  it(
    'should keep the values when an unreserved character in a value is percent-encoded',
    () => {
      const property = fc.property(
        buildCase(),
        fc.nat(),
        fc.nat(),
        (buildCase, nameSeed, indexSeed) => {
          // A `{+x}` value reads as written, never decoded: README, "Reserved values".
          // A character inside an escape such as `%09` is no character of its own.
          const names = Object.keys(buildCase.values).filter((name) => {
            const value = buildCase.values[name]

            return name !== 'raw' && typeof value === 'string' && !value.includes('%')
          })
          const name = names[nameSeed % Math.max(names.length, 1)] ?? ''
          const value = String(buildCase.values[name] ?? '')
          const indexes = Array.from(value, (_, index) => index).filter((index) =>
            unreservedRegex.test(value[index] ?? ''),
          )
          const index = indexes[indexSeed % Math.max(indexes.length, 1)]

          fc.pre(index !== undefined)

          const pair = toEscapedPair(buildCase, name, index)

          fc.pre(pair !== undefined)

          const [url, escaped] = pair
          const match = buildCase.table.readUrl(url)
          const escapedMatch = buildCase.table.readUrl(escaped)

          fc.pre(match !== undefined)

          // A row ranked or written first can read the value inside its `{+x}`, which keeps the
          // escape as written: README, "Reserved values".
          fc.pre(match.values.raw === undefined)

          expect(escapedMatch?.key).toBe(match.key)
          expect(escapedMatch?.values).toEqual(match.values)
        },
      )

      fc.assert(property, runOptions)
    },
    timeout,
  )

  it(
    'should keep the values when the scheme and the host are in uppercase',
    () => {
      const property = fc.property(urlCase(), (urlCase) => {
        const match = urlCase.table.readUrl(urlCase.url)

        fc.pre(match !== undefined)

        const uppercased = urlCase.url.replace(originRegex, (origin) => origin.toUpperCase())
        const uppercasedMatch = urlCase.table.readUrl(uppercased)

        expect(uppercasedMatch?.key).toBe(match.key)
        expect(uppercasedMatch?.values).toEqual(match.values)
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )

  it(
    'should keep the key and values when query pairs are reordered',
    () => {
      const reorderedCase = urlCase()
        .map((urlCase) => {
          const [base = '', fragment] = urlCase.url.split(fragmentRegex)
          const [origin = '', query = ''] = base.split(queryRegex)

          return { urlCase, fragment, origin, pairs: query.split('&') }
        })
        .filter(({ urlCase, pairs }) => !urlCase.url.includes(';') && pairs.length > 1)
        .chain(({ urlCase, fragment, origin, pairs }) => {
          const order = [...pairs.keys()]

          return fc.shuffledSubarray(order, { minLength: order.length }).map((shuffled) => {
            const reordered = reorderPairs(pairs, shuffled).join('&')
            const hash = fragment === undefined ? '' : `#${fragment}`

            return { urlCase, reordered: `${origin}?${reordered}${hash}` }
          })
        })
      const property = fc.property(reorderedCase, ({ urlCase, reordered }) => {
        const match = urlCase.table.readUrl(urlCase.url)

        fc.pre(match !== undefined)

        // A `{+x}` at the end of a template takes the rest of the URL as written, query included:
        // README, "Reserved values".
        const templates = [match.row.main, ...(match.row.aliases ?? [])]

        fc.pre(!templates.some((template) => template.endsWith('{+raw}')))

        const reorderedMatch = urlCase.table.readUrl(reordered)

        expect(reorderedMatch?.key).toBe(match.key)
        expect(reorderedMatch?.values).toEqual(match.values)
      })

      fc.assert(property, runOptions)
    },
    timeout,
  )
})
