import { describe, expect, it } from 'bun:test'
import { decodePath, dotSegmentRegex, toSegments, toWrittenOffset } from './paths.js'

describe('dotSegmentRegex', () => {
  it('should match a dot segment', () => {
    const value = '.'

    expect(dotSegmentRegex.test(value)).toBe(true)
  })

  it('should match a double-dot segment', () => {
    const value = '..'

    expect(dotSegmentRegex.test(value)).toBe(true)
  })

  it('should match an escaped dot in either case', () => {
    const value = '%2E%2e'

    expect(dotSegmentRegex.test(value)).toBe(true)
  })

  it('should match a dot beside an escaped dot', () => {
    const value = '.%2E'

    expect(dotSegmentRegex.test(value)).toBe(true)
  })

  it('should not match three dots', () => {
    const value = '...'

    expect(dotSegmentRegex.test(value)).toBe(false)
  })

  it('should not match a dot beside other text', () => {
    const value = '.well-known'

    expect(dotSegmentRegex.test(value)).toBe(false)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(dotSegmentRegex.test(value)).toBe(false)
  })
})

describe('toSegments', () => {
  it('should split a path into its segments', () => {
    const value = 'community/forum'
    const expected = ['community', 'forum']

    expect(toSegments(value)).toEqual(expected)
  })

  it('should drop the slashes around a path', () => {
    const value = '/community/'
    const expected = ['community']

    expect(toSegments(value)).toEqual(expected)
  })

  it('should drop an empty segment between two slashes', () => {
    const value = 'guide//setup'
    const expected = ['guide', 'setup']

    expect(toSegments(value)).toEqual(expected)
  })

  it('should take a list of segments', () => {
    const value = ['community', 'forum']
    const expected = ['community', 'forum']

    expect(toSegments(value)).toEqual(expected)
  })

  it('should drop an empty segment of a list', () => {
    const value = ['', 'forum']
    const expected = ['forum']

    expect(toSegments(value)).toEqual(expected)
  })

  it('should return no segment for a bare slash', () => {
    const value = '/'
    const expected: Array<string> = []

    expect(toSegments(value)).toEqual(expected)
  })

  it('should handle empty strings', () => {
    const value = ''
    const expected: Array<string> = []

    expect(toSegments(value)).toEqual(expected)
  })

  it('should return no segment for a missing value', () => {
    const value = undefined
    const expected: Array<string> = []

    expect(toSegments(value)).toEqual(expected)
  })
})

describe('decodePath', () => {
  it('should decode the escapes of a character', () => {
    const value = '/caf%C3%A9/feed'
    const expected = '/café/feed'

    expect(decodePath(value)).toBe(expected)
  })

  it('should decode an escaped at sign', () => {
    const value = '/%40alice'
    const expected = '/@alice'

    expect(decodePath(value)).toBe(expected)
  })

  it('should keep an escaped slash as an escape in uppercase', () => {
    const value = '/a%2fb'
    const expected = '/a%2Fb'

    expect(decodePath(value)).toBe(expected)
  })

  it('should keep an escaped percent sign apart from the escape it spells', () => {
    const value = '/%252F'

    expect(decodePath(value)).toBe(value)
  })

  it('should write a byte no character holds with its percent sign escaped', () => {
    const value = '/caf%E9'
    const expected = '/caf%25E9'

    expect(decodePath(value)).toBe(expected)
  })

  it('should write a percent sign that opens no escape as an escape', () => {
    const value = '/50%25/50%'
    const expected = '/50%25/50%25'

    expect(decodePath(value)).toBe(expected)
  })

  it('should keep a path without escapes as written', () => {
    const value = '/news'

    expect(decodePath(value)).toBe(value)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(decodePath(value)).toBe(value)
  })
})

describe('toWrittenOffset', () => {
  it('should return the offset of a path without escapes', () => {
    const value = '/news'
    const offset = 3

    expect(toWrittenOffset(value, offset)).toBe(offset)
  })

  it('should return the offset behind the escapes of a character', () => {
    const value = '/caf%C3%A9/feed'
    const offset = 5
    const expected = 10

    expect(toWrittenOffset(value, offset)).toBe(expected)
  })

  it('should return the offset in front of the escapes of a character', () => {
    const value = '/caf%C3%A9/feed'
    const offset = 4

    expect(toWrittenOffset(value, offset)).toBe(offset)
  })

  it('should return the offset in a segment behind one with escapes', () => {
    const value = '/caf%C3%A9/feed'
    const offset = 7
    const expected = 12

    expect(toWrittenOffset(value, offset)).toBe(expected)
  })

  it('should return the offset at the end of a path', () => {
    const value = '/caf%C3%A9/feed'
    const offset = 10
    const expected = 15

    expect(toWrittenOffset(value, offset)).toBe(expected)
  })

  it('should return the offset behind the escapes of a character of three bytes', () => {
    const value = '/%E0%A4%85'
    const offset = 2
    const expected = 10

    expect(toWrittenOffset(value, offset)).toBe(expected)
  })

  it('should return the offset behind a character of two UTF-16 units', () => {
    const value = '/%F0%9F%98%80'
    const offset = 3
    const expected = 13

    expect(toWrittenOffset(value, offset)).toBe(expected)
  })

  it('should return no offset inside a character of two UTF-16 units', () => {
    const value = '/%F0%9F%98%80'
    const offset = 2

    expect(toWrittenOffset(value, offset)).toBeUndefined()
  })

  it('should return no offset inside an escaped percent sign', () => {
    const value = '/%25'
    const offset = 2

    expect(toWrittenOffset(value, offset)).toBeUndefined()
  })

  it('should return no offset past the end of a path', () => {
    const value = '/caf%C3%A9'
    const offset = 99

    expect(toWrittenOffset(value, offset)).toBeUndefined()
  })

  it('should return the start of a path', () => {
    const value = '/caf%C3%A9'
    const offset = 0

    expect(toWrittenOffset(value, offset)).toBe(offset)
  })

  it('should return the end of a long run of escapes within a second', () => {
    const value = `/${'%C3%A9'.repeat(50_000)}`
    const offset = 50_001
    const expected = 300_001
    const start = performance.now()

    expect(toWrittenOffset(value, offset)).toBe(expected)
    expect(performance.now() - start).toBeLessThan(1000)
  })
})
