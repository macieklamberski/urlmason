import { describe, expect, it } from 'bun:test'
import { toAsciiLowerCaseText } from './texts.js'

describe('toAsciiLowerCaseText', () => {
  it('should write ASCII letters in lowercase', () => {
    const value = 'NEWS'
    const expected = 'news'

    expect(toAsciiLowerCaseText(value)).toBe(expected)
  })

  it('should write the hex of an escape in lowercase', () => {
    const value = 'caf%E9'
    const expected = 'caf%e9'

    expect(toAsciiLowerCaseText(value)).toBe(expected)
  })

  it('should keep a letter outside ASCII as written', () => {
    const value = 'CAFÉ'
    const expected = 'cafÉ'

    expect(toAsciiLowerCaseText(value)).toBe(expected)
  })

  it('should keep text without capitals as written', () => {
    const value = '100%'

    expect(toAsciiLowerCaseText(value)).toBe(value)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(toAsciiLowerCaseText(value)).toBe(value)
  })
})
