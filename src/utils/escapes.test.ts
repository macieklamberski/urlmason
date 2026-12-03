import { describe, expect, it } from 'bun:test'
import {
  encodeDecoded,
  encodeParserText,
  encodeStrictValue,
  escapeValue,
  execUnescaped,
  isQueryPart,
  isUtf8Text,
  spellReserved,
  spellWrittenValue,
  toDecodedText,
  toDecodedUnit,
  toLowerCaseValue,
  toUpperCaseEscapes,
} from './escapes.js'

const slugIdRegex = /^(?<slug>[^/]+?)-(?<id>\d+)$/d
const slugIdWithoutIndicesRegex = /^(?<slug>[^/]+?)-(?<id>\d+)$/
const pageSlugRegex = /^(?:(?<page>\d+)-)?(?<slug>.+)$/d

describe('toDecodedText', () => {
  it('should decode the escapes of a character', () => {
    const value = 'caf%C3%A9'
    const expected = 'café'

    expect(toDecodedText(value)).toBe(expected)
  })

  it('should decode escapes in lowercase hex', () => {
    const value = 'caf%c3%a9'
    const expected = 'café'

    expect(toDecodedText(value)).toBe(expected)
  })

  it('should decode a byte no character holds to U+FFFD', () => {
    const value = 'caf%E9'
    const expected = 'caf�'

    expect(toDecodedText(value)).toBe(expected)
  })

  it('should decode a cut-off character to U+FFFD', () => {
    const value = '%E0%A4'
    const expected = '�'

    expect(toDecodedText(value)).toBe(expected)
  })

  it('should decode an escaped slash to a slash', () => {
    const value = 'a%2Fb'
    const expected = 'a/b'

    expect(toDecodedText(value)).toBe(expected)
  })

  it('should keep a plus sign as written', () => {
    const value = 'a+b'

    expect(toDecodedText(value)).toBe(value)
  })

  it('should keep a percent sign that opens no escape as written', () => {
    const value = '100%'

    expect(toDecodedText(value)).toBe(value)
  })

  it('should keep text without escapes as written', () => {
    const value = 'news'

    expect(toDecodedText(value)).toBe(value)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(toDecodedText(value)).toBe(value)
  })
})

describe('isUtf8Text', () => {
  it('should take escapes that decode to a character', () => {
    const value = 'caf%C3%A9'

    expect(isUtf8Text(value)).toBe(true)
  })

  it('should take text without escapes', () => {
    const value = 'news'

    expect(isUtf8Text(value)).toBe(true)
  })

  it('should take an escaped percent sign', () => {
    const value = '100%25'

    expect(isUtf8Text(value)).toBe(true)
  })

  it('should take a percent sign that opens no escape', () => {
    const value = '100%'

    expect(isUtf8Text(value)).toBe(true)
  })

  it('should refuse a byte no character holds', () => {
    const value = 'caf%E9'

    expect(isUtf8Text(value)).toBe(false)
  })

  it('should refuse a byte no character holds behind a query', () => {
    const value = 'a=b&c?ref=caf%E9'

    expect(isUtf8Text(value)).toBe(false)
  })

  it('should refuse a cut-off character', () => {
    const value = '%E0%A4'

    expect(isUtf8Text(value)).toBe(false)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(isUtf8Text(value)).toBe(true)
  })
})

describe('toLowerCaseValue', () => {
  it('should write a value in lowercase', () => {
    const value = 'NEWS'
    const expected = 'news'

    expect(toLowerCaseValue(value)).toBe(expected)
  })

  it('should keep the hex of an escape as written', () => {
    const value = 'Caf%C3%A9'
    const expected = 'caf%C3%A9'

    expect(toLowerCaseValue(value)).toBe(expected)
  })

  it('should write an escaped unreserved character as the character in lowercase', () => {
    const value = 'AB%44C'
    const expected = 'abdc'

    expect(toLowerCaseValue(value)).toBe(expected)
  })

  it('should keep the escape of a reserved character', () => {
    const value = 'A%2BB'
    const expected = 'a%2Bb'

    expect(toLowerCaseValue(value)).toBe(expected)
  })

  it('should write a letter outside ASCII in lowercase', () => {
    const value = 'CAFÉ'
    const expected = 'café'

    expect(toLowerCaseValue(value)).toBe(expected)
  })

  it('should keep a value without letters as written', () => {
    const value = '100%25'

    expect(toLowerCaseValue(value)).toBe(value)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(toLowerCaseValue(value)).toBe(value)
  })
})

describe('toDecodedUnit', () => {
  it('should return the character at an index', () => {
    const value = 'café'
    const index = 3
    const expected = 'é'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the escapes of a character at an index', () => {
    const value = 'caf%C3%A9'
    const index = 3
    const expected = '%C3%A9'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the escapes of a character in lowercase hex', () => {
    const value = '%c3%a9'
    const index = 0
    const expected = '%c3%a9'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the escapes of a character of four bytes', () => {
    const value = '%F0%9F%98%80'
    const index = 0
    const expected = '%F0%9F%98%80'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the escape of an ASCII character', () => {
    const value = '%41%25zz'
    const index = 0
    const expected = '%41'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the escape of a byte that opens no character alone', () => {
    const value = '%FF'
    const index = 0
    const expected = '%FF'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the first escape of a cut-off character alone', () => {
    const value = '%21%E0%A4%E0%A4%85'
    const index = 3
    const expected = '%E0'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the whole character behind a cut-off one', () => {
    const value = '%21%E0%A4%E0%A4%85'
    const index = 9
    const expected = '%E0%A4%85'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return the first escape alone when the next one continues no character', () => {
    const value = '%C3%41'
    const index = 0
    const expected = '%C3'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })

  it('should return a percent sign that opens no escape alone', () => {
    const value = '%zz'
    const index = 0
    const expected = '%'

    expect(toDecodedUnit(value, index)).toBe(expected)
  })
})

describe('encodeDecoded', () => {
  it('should write an escaped unreserved character as the encoder writes it', () => {
    const value = '%7Ealice'
    const expected = '~alice'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should keep an escaped reserved character as an escape', () => {
    const value = 'c%2B%2B'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(value)
  })

  it('should keep an escaped slash the encoder writes raw', () => {
    const value = 'a%2Fb'

    expect(encodeDecoded(value, encodeURI)).toBe(value)
  })

  it('should keep an escaped reserved character in uppercase hex', () => {
    const value = 'c%2b%2b'
    const expected = 'c%2B%2B'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should write a character and its escape as one value', () => {
    const value = 'Hello!'
    const expected = 'Hello%21'

    expect(encodeDecoded(value, encodeStrictValue)).toBe(expected)
  })

  it('should write escapes in lowercase hex in uppercase', () => {
    const value = 'caf%c3%a9'
    const expected = 'caf%C3%A9'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should encode text without escapes', () => {
    const value = 'café'
    const expected = 'caf%C3%A9'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should keep an escaped slash as an escape', () => {
    const value = 'a%2Fb'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(value)
  })

  it('should keep a cut-off character as written', () => {
    const value = '%E0%A4'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(value)
  })

  it('should keep a cut-off character as written beside a whole one', () => {
    const value = '%E0%A4%E0%A4%85'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(value)
  })

  it('should decode the escapes around a cut-off character', () => {
    const value = '%7E%E0%A4%E0%A4%85'
    const expected = '~%E0%A4%E0%A4%85'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should decode an escape behind a cut-off character', () => {
    const value = '%E0%A4%41'
    const expected = '%E0%A4A'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should encode a percent sign behind a cut-off character', () => {
    const value = '%E0%A4%A'
    const expected = '%E0%A4%25A'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should encode a percent sign that opens no escape', () => {
    const value = '100%'
    const expected = '100%25'

    expect(encodeDecoded(value, encodeURIComponent)).toBe(expected)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(encodeDecoded(value, encodeURIComponent)).toBe(value)
  })
})

describe('encodeStrictValue', () => {
  it('should encode the sub-delimiters encodeURIComponent keeps', () => {
    const value = "(it's)!*"
    const expected = '%28it%27s%29%21%2A'

    expect(encodeStrictValue(value)).toBe(expected)
  })

  it('should encode the characters encodeURIComponent encodes', () => {
    const value = 'a b&c=d'
    const expected = 'a%20b%26c%3Dd'

    expect(encodeStrictValue(value)).toBe(expected)
  })

  it('should encode a character outside ASCII', () => {
    const value = 'café'
    const expected = 'caf%C3%A9'

    expect(encodeStrictValue(value)).toBe(expected)
  })

  it('should encode a percent sign', () => {
    const value = '100%25'
    const expected = '100%2525'

    expect(encodeStrictValue(value)).toBe(expected)
  })

  it('should keep the unreserved characters as written', () => {
    const value = 'a-b_c.d~e'

    expect(encodeStrictValue(value)).toBe(value)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(encodeStrictValue(value)).toBe(value)
  })
})

describe('execUnescaped', () => {
  it('should match a value with an unreserved escape as written', () => {
    const value = 'post-1%32'
    const match = execUnescaped(slugIdRegex, value, false)

    const idRange = match?.indices?.groups?.id

    expect(match?.groups).toEqual({ slug: 'post', id: '1%32' })
    expect(idRange).toEqual([5, 9])
  })

  it('should match a slug that reads as hex beside an escape', () => {
    const value = 'f35-1%32'
    const expected = {
      slug: 'f35',
      id: '1%32',
    }
    const match = execUnescaped(slugIdRegex, value, false)

    expect(match?.groups).toEqual(expected)
  })

  it('should match an escape that opens a group', () => {
    const value = 'post-%312'
    const expected = {
      slug: 'post',
      id: '%312',
    }
    const match = execUnescaped(slugIdRegex, value, false)

    expect(match?.groups).toEqual(expected)
  })

  it('should leave out a group the match skips', () => {
    const value = 'p%6Fst'
    const expected = { slug: 'p%6Fst' }
    const match = execUnescaped(pageSlugRegex, value, false)

    expect(match?.groups).toEqual(expected)
  })

  it('should keep the escape of a reserved character', () => {
    const value = 'post-1%2F'

    expect(execUnescaped(slugIdRegex, value, false)).toBeUndefined()
  })

  it('should return undefined for fixed text written with an escape', () => {
    const value = 'post%2D12'

    expect(execUnescaped(slugIdRegex, value, false)).toBeUndefined()
  })

  it('should match fixed text written with an escape when it is allowed', () => {
    const value = 'post%2D1%32'
    const match = execUnescaped(slugIdRegex, value, true)

    expect(match?.groups).toEqual({ slug: 'post', id: '1%32' })
  })

  it('should return undefined for a text without escapes', () => {
    const value = 'post-x'

    expect(execUnescaped(slugIdRegex, value, false)).toBeUndefined()
  })

  it('should return undefined for a text without escapes the pattern matches', () => {
    const value = 'post-12'

    expect(execUnescaped(slugIdRegex, value, false)).toBeUndefined()
  })

  it('should return undefined for a pattern without indices', () => {
    const value = 'post-1%32'

    expect(execUnescaped(slugIdWithoutIndicesRegex, value, false)).toBeUndefined()
  })
})

describe('escapeValue', () => {
  it('should encode every run of text outside ASCII', () => {
    const value = 'café thé'
    const expected = 'caf%C3%A9%20th%C3%A9'

    expect(escapeValue(value, 'query')).toBe(expected)
  })
})

describe('encodeParserText', () => {
  it('should escape the characters a parser escapes in a path', () => {
    const value = 'a b"c<d>e\\f^g`h{i}'
    const expected = 'a%20b%22c%3Cd%3Ee%5Cf%5Eg%60h%7Bi%7D'

    expect(encodeParserText(value, 'path')).toBe(expected)
  })

  it('should keep a pipe in a path', () => {
    const value = 'a|b'
    const expected = 'a|b'

    expect(encodeParserText(value, 'path')).toBe(expected)
  })

  it('should escape a quote in a query and keep a caret and braces', () => {
    const value = "it's^{x}"
    const expected = 'it%27s^{x}'

    expect(encodeParserText(value, 'query')).toBe(expected)
  })

  it('should escape a backtick in a fragment and keep a caret and braces', () => {
    const value = "a`b^{c}'d"
    const expected = "a%60b^{c}'d"

    expect(encodeParserText(value, 'fragment')).toBe(expected)
  })

  it('should escape the text behind a question mark in a path as a query', () => {
    const value = "a^b?c^d'e"
    const expected = 'a%5Eb?c^d%27e'

    expect(encodeParserText(value, 'path')).toBe(expected)
  })

  it('should escape the text behind a hash in a path as a fragment', () => {
    const value = 'a^b#c^d`e'
    const expected = 'a%5Eb#c^d%60e'

    expect(encodeParserText(value, 'path')).toBe(expected)
  })

  it('should escape the text behind a hash in a query as a fragment', () => {
    const value = "a'b#c'd`e"
    const expected = "a%27b#c'd%60e"

    expect(encodeParserText(value, 'query')).toBe(expected)
  })
})

describe('isQueryPart', () => {
  it('should take a query name as a query part', () => {
    const value = 'queryName'

    expect(isQueryPart(value)).toBe(true)
  })
})

describe('spellReserved', () => {
  it('should escape a percent sign followed by one hex digit', () => {
    const value = 'save-20%extra'
    const expected = 'save-20%25extra'

    expect(spellReserved(value, 'path')).toBe(expected)
  })
})

describe('toUpperCaseEscapes', () => {
  it('should write the hex of each escape in uppercase', () => {
    const value = 'a%2fb%c3%a9'
    const expected = 'a%2Fb%C3%A9'

    expect(toUpperCaseEscapes(value)).toBe(expected)
  })
})

describe('spellWrittenValue', () => {
  it('should keep a raw plus of a path spelling', () => {
    const value = 'Hyde+Park'
    const expected = 'Hyde+Park'

    expect(spellWrittenValue(value, 'path', 'pretty', 'Hyde+Park')).toBe(expected)
  })

  it('should spell the rest of a value as a pretty build does', () => {
    const value = 'a+b!'
    const expected = 'a+b!'

    expect(spellWrittenValue(value, 'path', 'pretty', 'a+b%21')).toBe(expected)
  })

  it('should escape a plus whose spelling decodes to another value', () => {
    const value = 'c++'
    const expected = 'c%2B%2B'

    expect(spellWrittenValue(value, 'path', 'pretty', 'C++')).toBe(expected)
  })

  it('should keep a raw plus of a path spelling by default', () => {
    const value = 'Hyde+Park'
    const expected = 'Hyde+Park'

    expect(spellWrittenValue(value, 'path', undefined, 'Hyde+Park')).toBe(expected)
  })

  it('should escape a plus in a query', () => {
    const value = 'Hyde+Park'
    const expected = 'Hyde%2BPark'

    expect(spellWrittenValue(value, 'query', 'pretty', 'Hyde+Park')).toBe(expected)
  })
})
