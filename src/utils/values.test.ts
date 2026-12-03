import { describe, expect, it } from 'bun:test'
import { isSameValue, isTypedValue, toSlotText, toValueText } from './values.js'

describe('isTypedValue', () => {
  const cutEmoji = '😀'.slice(0, 1)

  it('should take text, a list of text and a map of text or lists', () => {
    const values = [
      'news',
      ['news', 'sports'],
      {
        tag: 'news',
        lang: ['en', 'de'],
      },
    ]

    expect(values.every(isTypedValue)).toBe(true)
  })

  it('should take a number and a boolean as text', () => {
    const values = [5, true, [1, 2], { page: 2 }]

    expect(values.every(isTypedValue)).toBe(true)
  })

  it('should take no value', () => {
    const values = [undefined, null, [undefined], { tag: null }]

    expect(values.every(isTypedValue)).toBe(true)
  })

  it('should refuse a list inside a list', () => {
    const value = [['news']]

    expect(isTypedValue(value)).toBe(false)
  })

  it('should refuse a map inside a map', () => {
    const value = { tag: { name: 'news' } }

    expect(isTypedValue(value)).toBe(false)
  })

  it('should refuse a map inside a list of a map', () => {
    const value = { tag: [{ name: 'news' }] }

    expect(isTypedValue(value)).toBe(false)
  })

  it('should refuse text cut inside an emoji', () => {
    const value = `news${cutEmoji}`

    expect(isTypedValue(value)).toBe(false)
  })

  it('should refuse a map name cut inside an emoji', () => {
    const value = { [`news${cutEmoji}`]: 'en' }

    expect(isTypedValue(value)).toBe(false)
  })

  it('should take a whole emoji', () => {
    const value = 'news😀'

    expect(isTypedValue(value)).toBe(true)
  })

  it('should refuse a function', () => {
    const value = () => 'news'

    expect(isTypedValue(value)).toBe(false)
  })
})

describe('toSlotText', () => {
  it('should write text as it is', () => {
    const value = 'news'
    const expected = 'news'

    expect(toSlotText(value, 'tag')).toBe(expected)
  })

  it('should join a list in a slot of one value by commas', () => {
    const value = ['news', 'sports']
    const expected = 'news,sports'

    expect(toSlotText(value, 'tags')).toBe(expected)
  })

  it('should join a map in a slot of one value as names and values by commas', () => {
    const value = {
      tag: 'news',
      lang: ['en', 'de'],
    }
    const expected = 'tag,news,lang,en,lang,de'

    expect(toSlotText(value, 'query')).toBe(expected)
  })

  it('should join a list in a list slot by slashes', () => {
    const value = ['guide', 'setup']
    const expected = 'guide/setup'

    expect(toSlotText(value, 'path*')).toBe(expected)
  })

  it('should write a map in a list slot as a segment per name and value', () => {
    const value = {
      lang: 'en',
      tag: ['news', 'sports'],
    }
    const expected = 'lang=en/tag=news/tag=sports'

    expect(toSlotText(value, 'path*')).toBe(expected)
  })
})

describe('toValueText', () => {
  it('should join a map as its names and values by commas', () => {
    const value = {
      lang: 'en',
      tag: 'news',
    }
    const expected = 'lang,en,tag,news'

    expect(toValueText(value)).toBe(expected)
  })
})

describe('isSameValue', () => {
  const isExact = (left: string, right: string): boolean => {
    return left === right
  }
  const isCaseFree = (left: string, right: string): boolean => {
    return left.toLowerCase() === right.toLowerCase()
  }

  it('should read two missing values as the same', () => {
    expect(isSameValue(undefined, undefined, isExact)).toBe(true)
  })

  it('should read two maps that differ under one name as different', () => {
    const value1 = {
      lang: 'en',
      page: '2',
    }
    const value2 = {
      lang: 'en',
      page: '3',
    }

    expect(isSameValue(value1, value2, isExact)).toBe(false)
  })

  it('should read a map and a missing value as different', () => {
    const value = { lang: 'en' }

    expect(isSameValue(value, undefined, isExact)).toBe(false)
  })

  it('should read a list and a missing value as different', () => {
    const value = ['news']

    expect(isSameValue(value, undefined, isExact)).toBe(false)
  })

  it('should read a list of one segment and its text as different', () => {
    const value1 = ['News']
    const value2 = 'news'

    expect(isSameValue(value1, value2, isCaseFree)).toBe(false)
  })

  it('should read two lists that differ in a segment as different', () => {
    const value1 = ['news', '2024']
    const value2 = ['news', '2025']

    expect(isSameValue(value1, value2, isExact)).toBe(false)
  })

  it('should read a list and a longer one that starts with it as different', () => {
    const value1 = ['news']
    const value2 = ['news', '2024']

    expect(isSameValue(value1, value2, isExact)).toBe(false)
  })
})
