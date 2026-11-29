import { describe, expect, it } from 'bun:test'
import { groupBy } from './maps.js'

describe('groupBy', () => {
  it('should group items by their key in the order given', () => {
    const value = ['ant', 'bee', 'ape', 'cat', 'bat']
    const expected = new Map([
      ['a', ['ant', 'ape']],
      ['b', ['bee', 'bat']],
      ['c', ['cat']],
    ])

    expect(groupBy(value, (item) => item[0])).toEqual(expected)
  })

  it('should read any iterable', () => {
    const value = new Set([1, 2, 3, 4])
    const expected = new Map([
      [false, [1, 3]],
      [true, [2, 4]],
    ])

    expect(groupBy(value, (item) => item % 2 === 0)).toEqual(expected)
  })

  it('should return an empty map for no items', () => {
    const value: Array<string> = []

    expect(groupBy(value, (item) => item).size).toBe(0)
  })
})
