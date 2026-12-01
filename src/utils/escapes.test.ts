import { describe, expect, it } from 'bun:test'
import {
  decodeUnreservedEscapes,
  encodeDecoded,
  encodeStrictValue,
  execUnescaped,
  isUtf8Text,
  toDecodedText,
  toDecodedUnit,
  toLowerCaseValue,
} from './escapes.js'

const slugIdRegex = /^(?<slug>[^/]+?)-(?<id>\d+)$/d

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

describe('decodeUnreservedEscapes', () => {
  it('should decode the escape of an unreserved character', () => {
    const value = 'a%72b'
    const expected = 'arb'

    expect(decodeUnreservedEscapes(value)).toBe(expected)
  })

  it('should keep the escape of a character outside the unreserved set', () => {
    const value = 'a%7Cb'
    const expected = 'a%7Cb'

    expect(decodeUnreservedEscapes(value)).toBe(expected)
  })

  it('should keep an escape of a byte that is no character on its own', () => {
    const value = 'caf%C3%A9'
    const expected = 'caf%C3%A9'

    expect(decodeUnreservedEscapes(value)).toBe(expected)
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
})
