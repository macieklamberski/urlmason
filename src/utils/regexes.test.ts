import { describe, expect, it } from 'bun:test'
import {
  groupReferenceRegex,
  splitAlternatives,
  toEscapedLiteralSource,
  toLengthGuard,
  toLiteralSource,
  toRunSource,
} from './regexes.js'

describe('groupReferenceRegex', () => {
  it('should match a numbered backreference', () => {
    const value = '^(a)\\1$'

    expect(groupReferenceRegex.test(value)).toBe(true)
  })

  it('should match a named backreference', () => {
    const value = '^(?<id>\\d+)\\k<id>$'

    expect(groupReferenceRegex.test(value)).toBe(true)
  })

  it('should match a named group', () => {
    const value = '^(?<id>\\d+)$'

    expect(groupReferenceRegex.test(value)).toBe(true)
  })

  it('should match a backreference behind an escaped backslash', () => {
    const value = '^(a)\\\\\\1$'

    expect(groupReferenceRegex.test(value)).toBe(true)
  })

  it('should not match an escaped backslash in front of a digit', () => {
    const value = '^a\\\\1$'

    expect(groupReferenceRegex.test(value)).toBe(false)
  })

  it('should not match a lookbehind', () => {
    const value = '^(?<=a)b$'

    expect(groupReferenceRegex.test(value)).toBe(false)
  })

  it('should not match a negative lookbehind', () => {
    const value = '^(?<!a)b$'

    expect(groupReferenceRegex.test(value)).toBe(false)
  })

  it('should not match a group that captures nothing', () => {
    const value = '^(?:a|b)$'

    expect(groupReferenceRegex.test(value)).toBe(false)
  })

  it('should not match a null escape', () => {
    const value = '^a\\0$'

    expect(groupReferenceRegex.test(value)).toBe(false)
  })
})

describe('splitAlternatives', () => {
  it('should split a pattern at each bar outside a group', () => {
    const value = '^\\d+$|^latest$'
    const expected = ['^\\d+$', '^latest$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should split at a bar behind a group', () => {
    const value = '^(?:a)\\.example\\.com$|^c\\.example\\.com$'
    const expected = ['^(?:a)\\.example\\.com$', '^c\\.example\\.com$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should keep a bar inside a group', () => {
    const value = '^(?:blog$|feeds)\\.example\\.com$'
    const expected = ['^(?:blog$|feeds)\\.example\\.com$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should keep a bar inside a class', () => {
    const value = '^[$|a]$|^b$'
    const expected = ['^[$|a]$', '^b$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should keep a parenthesis inside a class as text', () => {
    const value = '^a[(]b\\.example\\.com$|^c\\.example\\.com$'
    const expected = ['^a[(]b\\.example\\.com$', '^c\\.example\\.com$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should split at a bar behind a class that text follows', () => {
    const value = '^[a]b$|^c$'
    const expected = ['^[a]b$', '^c$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should keep an escaped parenthesis as text', () => {
    const value = '^\\($|^c$'
    const expected = ['^\\($', '^c$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should keep an escaped bar as text', () => {
    const value = '^a\\|b$'
    const expected = ['^a\\|b$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should keep an escaped bracket inside a class', () => {
    const value = '^[\\]|]$|^z$'
    const expected = ['^[\\]|]$', '^z$']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should return empty alternatives around a lone bar', () => {
    const value = '|'
    const expected = ['', '']

    expect(splitAlternatives(value)).toEqual(expected)
  })

  it('should handle empty strings', () => {
    const value = ''
    const expected = ['']

    expect(splitAlternatives(value)).toEqual(expected)
  })
})

describe('toLengthGuard', () => {
  it('should take a part up to the length to the end', () => {
    const guardRegex = new RegExp(`^${toLengthGuard(3)}`)
    const value = 'abc'

    expect(guardRegex.test(value)).toBe(true)
  })

  it('should refuse a part over the length to the end', () => {
    const guardRegex = new RegExp(`^${toLengthGuard(3)}`)
    const value = 'abcd'

    expect(guardRegex.test(value)).toBe(false)
  })

  it('should take a part up to the length to the next stop', () => {
    const guardRegex = new RegExp(`^${toLengthGuard(3, '/')}`)
    const value = 'abc/defg'

    expect(guardRegex.test(value)).toBe(true)
  })

  it('should refuse a part over the length to the next stop', () => {
    const guardRegex = new RegExp(`^${toLengthGuard(3, '/')}`)
    const value = 'abcd/e'

    expect(guardRegex.test(value)).toBe(false)
  })

  it('should take a part up to the length to the end without a stop', () => {
    const guardRegex = new RegExp(`^${toLengthGuard(3, '/')}`)
    const value = 'abc'

    expect(guardRegex.test(value)).toBe(true)
  })
})

describe('toLiteralSource', () => {
  it('should escape the characters a pattern reads', () => {
    const value = 'feed.xml'
    const expected = 'feed\\.xml'

    expect(toLiteralSource(value)).toBe(expected)
  })

  it('should take each escape in either case of hex', () => {
    const value = 'caf%C3%A9'
    const expected = 'caf%[Cc]3%[Aa]9'

    expect(toLiteralSource(value)).toBe(expected)
  })

  it('should keep an escape of digits as written', () => {
    const value = '%20'
    const expected = '%20'

    expect(toLiteralSource(value)).toBe(expected)
  })

  it('should escape a percent sign that opens no escape', () => {
    const value = '100%'
    const expected = '100\\x25'

    expect(toLiteralSource(value)).toBe(expected)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(toLiteralSource(value)).toBe(value)
  })
})

describe('toEscapedLiteralSource', () => {
  it('should take an escaped slash only as its escape', () => {
    const value = 'a%2Fb'
    const expected = '(?:a|%61)%2[Ff](?:b|%62)'

    expect(toEscapedLiteralSource(value, false, false)).toBe(expected)
  })

  it('should take an escaped plus only as its escape where a slash is escapable', () => {
    const value = 'c%2B'
    const expected = '(?:c|%63)%2[Bb]'

    expect(toEscapedLiteralSource(value, false, true)).toBe(expected)
  })

  it('should take the escape of a letter in either case when case free', () => {
    const value = 't'
    const expected = '(?:[tT]|%74|%54)'

    expect(toEscapedLiteralSource(value, true, false)).toBe(expected)
  })
})

describe('toRunSource', () => {
  const toSource = (text: string): string => `<${text}>`

  it('should take a run of slashes for each slash under the slash run mark', () => {
    const value = 'a/b'
    const expected = '<a>/+<b>'

    expect(toRunSource(value, toSource, true)).toBe(expected)
  })

  it('should take one run of slashes for a double slash under the slash run mark', () => {
    const value = 'a//b'
    const expected = '<a>/+<b>'

    expect(toRunSource(value, toSource, true)).toBe(expected)
  })

  it('should write the text whole without the slash run mark', () => {
    const value = 'a/b'
    const expected = '<a/b>'

    expect(toRunSource(value, toSource, false)).toBe(expected)
  })
})
