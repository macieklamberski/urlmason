import { describe, expect, it } from 'bun:test'
import {
  endAnchorRegex,
  groupReferenceRegex,
  isCasedSource,
  splitAlternatives,
  toCaseFreeLiteralSource,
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

describe('endAnchorRegex', () => {
  it('should match a dollar at the end', () => {
    const value = '^\\d+$'

    expect(endAnchorRegex.test(value)).toBe(true)
  })

  it('should match a dollar behind an escaped backslash', () => {
    const value = '^a\\\\$'

    expect(endAnchorRegex.test(value)).toBe(true)
  })

  it('should not match an escaped dollar', () => {
    const value = '^\\d+\\$'

    expect(endAnchorRegex.test(value)).toBe(false)
  })

  it('should not match an escaped dollar behind an escaped backslash', () => {
    const value = '^a\\\\\\$'

    expect(endAnchorRegex.test(value)).toBe(false)
  })

  it('should match only the dollar', () => {
    const value = '^a\\\\$'

    expect(value.replace(endAnchorRegex, '')).toBe('^a\\\\')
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

describe('toCaseFreeLiteralSource', () => {
  it('should take each letter in either case', () => {
    const value = 'Feed'
    const expected = '[Ff][eE][eE][dD]'

    expect(toCaseFreeLiteralSource(value)).toBe(expected)
  })

  it('should escape a character with no case', () => {
    const value = '.'
    const expected = '\\.'

    expect(toCaseFreeLiteralSource(value)).toBe(expected)
  })

  it('should take every character the case flag folds alike with the micro sign', () => {
    const value = 'µ'
    const characters = ['µ', 'Μ', 'μ']
    const expected = ['µ', 'Μ', 'μ']

    const sourceRegex = new RegExp(`^${toCaseFreeLiteralSource(value)}$`)
    const matched = characters.filter((character) => sourceRegex.test(character))

    expect(matched).toEqual(expected)
  })

  it('should take every character the case flag folds alike with the small mu', () => {
    const value = 'μ'
    const characters = ['µ', 'Μ', 'μ']
    const expected = ['µ', 'Μ', 'μ']

    const sourceRegex = new RegExp(`^${toCaseFreeLiteralSource(value)}$`)
    const matched = characters.filter((character) => sourceRegex.test(character))

    expect(matched).toEqual(expected)
  })

  it('should take no ASCII character for the small mu', () => {
    const sourceRegex = new RegExp(`^${toCaseFreeLiteralSource('μ')}$`)
    const ascii = Array.from({ length: 128 }, (_, code) => String.fromCharCode(code))

    expect(ascii.filter((character) => sourceRegex.test(character))).toEqual([])
  })

  it('should keep a letter whose capital is two letters as written', () => {
    const value = 'ß'
    const expected = 'ß'

    expect(toCaseFreeLiteralSource(value)).toBe(expected)
  })
})

describe('isCasedSource', () => {
  it('should find a letter in a pattern', () => {
    const value = '^[a-z]+$'

    expect(isCasedSource(value)).toBe(true)
  })

  it('should find no letter in a pattern of digit and punctuation escapes', () => {
    const value = '^\\d+\\.\\d+$'

    expect(isCasedSource(value)).toBe(false)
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
