import { describe, expect, it } from 'bun:test'
import {
  isMultiSegment,
  mapTemplate,
  markEscapedBraces,
  splitPath,
  toBareName,
  toPlaceholderNames,
  unmarkBraces,
} from './placeholders.js'

describe('toPlaceholderNames', () => {
  it('should return the names a text writes in order', () => {
    const value = 'https://example.com/{user}/{id}'
    const expected = ['user', 'id']

    expect(toPlaceholderNames(value)).toEqual(expected)
  })

  it('should keep the star of a list', () => {
    const value = '/tags{/tags*}'
    const expected = ['tags*']

    expect(toPlaceholderNames(value)).toEqual(expected)
  })

  it('should return nothing for text without placeholders', () => {
    const value = '/feed.xml'

    expect(toPlaceholderNames(value)).toHaveLength(0)
  })

  it('should return the name of a placeholder next to a closing brace', () => {
    const value = '/feed/{id}}'
    const expected = ['id']

    expect(toPlaceholderNames(value)).toEqual(expected)
  })

  it('should return the name of a list next to a closing brace', () => {
    const value = '/feed{/tags*}}'
    const expected = ['tags*']

    expect(toPlaceholderNames(value)).toEqual(expected)
  })

  it('should return the inner name of a nested brace', () => {
    const value = '/feed/{{id}}'
    const expected = ['id']

    expect(toPlaceholderNames(value)).toEqual(expected)
  })

  it('should return the names of adjacent placeholders', () => {
    const value = '/feed{/tags*}{id}'
    const expected = ['tags*', 'id']

    expect(toPlaceholderNames(value)).toEqual(expected)
  })

  it('should return nothing for an escaped brace', () => {
    const value = '/feed?q=%7Bid%7D'

    expect(toPlaceholderNames(value)).toHaveLength(0)
  })

  it('should return a name that holds a hyphen', () => {
    const value = '/feed/{node-id}'

    expect(toPlaceholderNames(value)).toEqual(['node-id'])
  })

  it('should return nothing for a brace around text that is no name', () => {
    const value = '/feed/{a.b}'

    expect(toPlaceholderNames(value)).toHaveLength(0)
  })
})

describe('isMultiSegment', () => {
  it('should return true for a list', () => {
    const value = 'tags*'

    expect(isMultiSegment(value)).toBe(true)
  })

  it('should return false for one value', () => {
    const value = 'tags'

    expect(isMultiSegment(value)).toBe(false)
  })
})

describe('toBareName', () => {
  it('should drop the star of a list', () => {
    const value = 'tags*'
    const expected = 'tags'

    expect(toBareName(value)).toBe(expected)
  })

  it('should keep a name of one value', () => {
    const value = 'user'

    expect(toBareName(value)).toBe(value)
  })
})

describe('splitPath', () => {
  it('should split a list at the slash in front of its brace', () => {
    const value = '/feed{/tags*}'
    const expected = ['', 'feed', '{tags*}']

    expect(splitPath(value)).toEqual(expected)
  })
})

describe('mapTemplate', () => {
  const toUpperCase = (text: string): string => text.toUpperCase()

  it('should write each placeholder and each piece of text anew', () => {
    const value = '/{user}/feed'
    const expected = '/USER/FEED'
    const written = mapTemplate(value, toUpperCase, toUpperCase)

    expect(written).toBe(expected)
  })

  it('should leave out the slash of a list written as nothing', () => {
    const value = '/feed{/tags*}'
    const expected = '/feed'
    const written = mapTemplate(value, () => '')

    expect(written).toBe(expected)
  })

  it('should write the slash of a list in front of its value', () => {
    const value = '/feed{/tags*}'
    const expected = '/feed/a/b'
    const written = mapTemplate(value, () => 'a/b')

    expect(written).toBe(expected)
  })
})

describe('markEscapedBraces', () => {
  it('should read back as the braces after unmarking', () => {
    const value = '%7Bid%7D'
    const expected = '{id}'

    const unmarked = unmarkBraces(markEscapedBraces(value))

    expect(unmarked).toBe(expected)
  })

  it('should leave no brace a placeholder pattern can take', () => {
    const value = '%7Bid%7D'

    const names = toPlaceholderNames(markEscapedBraces(value))

    expect(names).toHaveLength(0)
  })
})
