import { describe, expect, it } from 'bun:test'
import { isTypedValue, toSlotText } from './values.js'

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
