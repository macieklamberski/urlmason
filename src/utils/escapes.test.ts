import { describe, expect, it } from 'bun:test'
import {
  encodeDecoded,
  encodeParserText,
  encodeStrictValue,
  escapeValue,
  type FixedSpelling,
  isSpacedPart,
  isSpelledAs,
  isUtf8Text,
  spellReserved,
  spellWrittenValue,
  toDecodedText,
  toDecodedUnit,
  toFoldedEscapes,
  toLowerCaseValue,
  toUpperCaseEscapes,
} from './escapes.js'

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

  it('should drop a leading byte order mark from text without escapes', () => {
    const value = '\uFEFFnews'
    const expected = 'news'

    expect(toDecodedText(value)).toBe(expected)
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

  it('should keep a letter outside ASCII as written', () => {
    const value = 'CAFÉ'
    const expected = 'cafÉ'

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

describe('escapeValue', () => {
  it('should encode every run of text outside ASCII', () => {
    const value = 'café thé'
    const expected = 'caf%C3%A9%20th%C3%A9'

    expect(escapeValue(value, 'query')).toBe(expected)
  })

  it('should escape an equals sign in a name of fragment pairs', () => {
    const value = 'a=b&c'
    const expected = 'a%3Db%26c'

    expect(escapeValue(value, 'fragmentPairName')).toBe(expected)
  })

  it('should keep an equals sign in a value of fragment pairs', () => {
    const value = 'a=b&c'
    const expected = 'a=b%26c'

    expect(escapeValue(value, 'fragmentPair')).toBe(expected)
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

describe('isSpacedPart', () => {
  it('should take a query name as a spaced part', () => {
    const value = 'queryName'

    expect(isSpacedPart(value)).toBe(true)
  })

  it('should take a fragment pair as a spaced part', () => {
    const value = 'fragmentPair'

    expect(isSpacedPart(value)).toBe(true)
  })

  it('should not take a fragment as a spaced part', () => {
    const value = 'fragment'

    expect(isSpacedPart(value)).toBe(false)
  })
})

describe('isSpelledAs', () => {
  const pathSpelling: FixedSpelling = {
    isCaseFree: false,
    isLoose: true,
    isRun: false,
    isSlashEscapable: false,
  }
  const querySpelling: FixedSpelling = {
    isCaseFree: false,
    isLoose: true,
    isRun: false,
    isSlashEscapable: true,
  }
  const caseFreeSpelling: FixedSpelling = { ...pathSpelling, isCaseFree: true }

  it('should take text spelled as the fixed text', () => {
    const value = 'feed.xml'
    const fixed = 'feed.xml'

    expect(isSpelledAs(value, fixed, pathSpelling)).toBe(true)
  })

  it('should refuse text in another letter case without the case-free spelling', () => {
    const value = 'Feed.xml'
    const fixed = 'feed.xml'

    expect(isSpelledAs(value, fixed, pathSpelling)).toBe(false)
  })

  it('should take text in another letter case under the case-free spelling', () => {
    const value = 'Feed.xml'
    const fixed = 'feed.xml'

    expect(isSpelledAs(value, fixed, caseFreeSpelling)).toBe(true)
  })

  it('should refuse another letter under the case-free spelling', () => {
    const value = 'food.xml'
    const fixed = 'feed.xml'

    expect(isSpelledAs(value, fixed, caseFreeSpelling)).toBe(false)
  })

  it('should refuse another character for an escaped percent sign', () => {
    const value = '100x'
    const fixed = '100%25'

    expect(isSpelledAs(value, fixed, pathSpelling)).toBe(false)
  })

  it('should refuse a slash for an escaped slash in a path', () => {
    const value = 'a/b'
    const fixed = 'a%2Fb'

    expect(isSpelledAs(value, fixed, pathSpelling)).toBe(false)
  })

  it('should refuse an escaped slash for a slash in a path', () => {
    const value = 'a%2Fb'
    const fixed = 'a/b'

    expect(isSpelledAs(value, fixed, pathSpelling)).toBe(false)
  })

  it('should refuse a raw character for its escape in a query', () => {
    const value = 'a=b'
    const fixed = 'a%3Db'

    expect(isSpelledAs(value, fixed, querySpelling)).toBe(false)
  })

  it('should refuse an escaped letter past ASCII in another case under the case-free spelling', () => {
    const value = 'caf%C3%89'
    const fixed = 'caf%C3%A9'

    expect(isSpelledAs(value, fixed, caseFreeSpelling)).toBe(false)
  })

  it('should take an escaped letter past ASCII in another case under the flag-folded spelling', () => {
    const value = 'caf%C3%89'
    const fixed = 'caf%C3%A9'
    const spelling: FixedSpelling = { ...pathSpelling, isFlagFolded: true }

    expect(isSpelledAs(value, fixed, spelling)).toBe(true)
  })
})

describe('toFoldedEscapes', () => {
  it('should write an escaped letter past ASCII as the i flag folds it', () => {
    const value = 'caf%C3%A9'
    const expected = 'caf%C3%89'

    expect(toFoldedEscapes(value)).toBe(expected)
  })

  it('should write an escaped letter past ASCII in lowercase hex as the i flag folds it', () => {
    const value = 'caf%c3%a9'
    const expected = 'caf%C3%89'

    expect(toFoldedEscapes(value)).toBe(expected)
  })

  it('should keep an escaped letter whose uppercase is two letters', () => {
    const value = 'gro%C3%9F'
    const expected = 'gro%C3%9F'

    expect(toFoldedEscapes(value)).toBe(expected)
  })

  it('should keep an escaped letter whose uppercase is an ASCII letter', () => {
    const value = '%C5%BFeed'
    const expected = '%C5%BFeed'

    expect(toFoldedEscapes(value)).toBe(expected)
  })

  it('should keep ASCII text and its escapes as written', () => {
    const value = 'Feed%2fa%41'
    const expected = 'Feed%2fa%41'

    expect(toFoldedEscapes(value)).toBe(expected)
  })

  it('should keep escapes no UTF-8 character holds', () => {
    const value = '%C0%AF'
    const expected = '%C0%AF'

    expect(toFoldedEscapes(value)).toBe(expected)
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

  it('should keep an escaped percent sign of a query spelling', () => {
    const value = '58/07%95'
    const expected = '58/07%2595'

    expect(spellWrittenValue(value, 'query', 'pretty', '58%2F07%2595')).toBe(expected)
  })

  it('should keep an escaped percent sign of a query spelling holding a raw plus', () => {
    const value = 'a b%95'
    const expected = 'a%20b%2595'

    expect(spellWrittenValue(value, 'query', 'pretty', 'a+b%2595')).toBe(expected)
  })

  it('should spell a strict query value as RFC 6570 does whatever its raw value writes', () => {
    const value = '58/07%95'
    const expected = '58%2F07%2595'

    expect(spellWrittenValue(value, 'query', 'strict', '58/07%2595')).toBe(expected)
  })

  it('should escape a plus in a query', () => {
    const value = 'Hyde+Park'
    const expected = 'Hyde%2BPark'

    expect(spellWrittenValue(value, 'query', 'pretty', 'Hyde+Park')).toBe(expected)
  })
})
