import { describe, expect, it } from 'bun:test'
import type { UrlValue } from '../types.js'
import {
  type CheckFunction,
  type LowercaseRead,
  lowercaseMarked,
  type RowCheckFunction,
  toPipedText,
  toPipeText,
} from './checks.js'

const languageRegex = /^[a-z]{2}(?:-[A-Z]{2})?$/

describe('toPipeText', () => {
  it('should read an escaped pipe in either case as a pipe', () => {
    const value = 'en%7Cde%7cfr'
    const expected = 'en|de|fr'

    expect(toPipeText(value)).toBe(expected)
  })

  it('should keep other escapes as written', () => {
    const value = 'news%2Fsports%7C2024'
    const expected = 'news%2Fsports|2024'

    expect(toPipeText(value)).toBe(expected)
  })

  it('should keep text without an escaped pipe as written', () => {
    const value = 'en|de'

    expect(toPipeText(value)).toBe(value)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(toPipeText(value)).toBe(value)
  })
})

describe('toPipedText', () => {
  it('should read an escaped pipe in a value the pipe escape mark covers', () => {
    const value = 'news%7Csports'
    const expected = 'news|sports'

    expect(toPipedText(['tags'], 'tags', value)).toBe(expected)
  })

  it('should keep an escaped pipe in a value the mark does not cover', () => {
    const value = 'news%7Csports'

    expect(toPipedText(['tags'], 'lang', value)).toBe(value)
  })

  it('should keep an escaped pipe when no value is marked', () => {
    const value = 'news%7Csports'

    expect(toPipedText([], 'tags', value)).toBe(value)
  })
})

describe('lowercaseMarked', () => {
  const isLanguage: CheckFunction = (value) => {
    return languageRegex.test(value)
  }

  it('should lowercase every marked value', () => {
    const value = {
      tag: 'News',
      section: 'Sports',
    }
    const expected: LowercaseRead = {
      values: {
        tag: 'news',
        section: 'sports',
      },
      names: ['tag', 'section'],
    }

    expect(lowercaseMarked(value, ['tag', 'section'], {}, {})).toEqual(expected)
  })

  it('should keep a value the mark does not cover as written', () => {
    const value = {
      tag: 'News',
      section: 'Sports',
    }
    const expected: LowercaseRead = {
      values: {
        tag: 'news',
        section: 'Sports',
      },
      names: ['tag'],
    }

    expect(lowercaseMarked(value, ['tag'], {}, {})).toEqual(expected)
  })

  it('should lowercase each segment of a list and each value of a map', () => {
    const value: Record<string, UrlValue> = {
      path: ['Blog', 'News'],
      filter: {
        tag: 'News',
        lang: ['EN', 'DE'],
      },
    }
    const expected: LowercaseRead = {
      values: {
        path: ['blog', 'news'],
        filter: {
          tag: 'news',
          lang: ['en', 'de'],
        },
      },
      names: ['path', 'filter'],
    }

    expect(lowercaseMarked(value, ['path', 'filter'], {}, {})).toEqual(expected)
  })

  it('should lowercase only ASCII letters', () => {
    const value = { tag: 'ÉCOLE-News' }
    const expected: LowercaseRead = {
      values: { tag: 'École-news' },
      names: ['tag'],
    }

    expect(lowercaseMarked(value, ['tag'], {}, {})).toEqual(expected)
  })

  it('should keep a value its check refuses in lowercase while lowercasing the others', () => {
    const value = {
      tag: 'News',
      lang: 'en-US',
    }
    const expected: LowercaseRead = {
      values: {
        tag: 'news',
        lang: 'en-US',
      },
      names: ['tag'],
    }

    expect(lowercaseMarked(value, ['tag', 'lang'], { lang: isLanguage }, {})).toEqual(expected)
  })

  it('should keep a value a row check refuses in lowercase', () => {
    const value = { tag: 'News' }
    const rowChecks: Record<string, RowCheckFunction> = {
      tag: (text) => text === 'News',
    }
    const expected: LowercaseRead = {
      values: value,
      names: [],
    }

    expect(lowercaseMarked(value, ['tag'], {}, rowChecks)).toEqual(expected)
  })

  it('should keep a marked value as written when a row check of another value reads it', () => {
    const value = {
      topic: 'Sport',
      group: 'Media',
    }
    const rowChecks: Record<string, RowCheckFunction> = {
      topic: (_text, params) => params.group === 'Media',
    }
    const expected: LowercaseRead = {
      values: value,
      names: [],
    }

    expect(lowercaseMarked(value, ['group'], {}, rowChecks)).toEqual(expected)
  })

  it('should keep every value as written when each passes in lowercase alone but not together', () => {
    const value = {
      from: 'A',
      to: 'B',
    }
    const rowChecks: Record<string, RowCheckFunction> = {
      from: (_text, params) => !(params.from === 'a' && params.to === 'b'),
    }
    const expected: LowercaseRead = {
      values: value,
      names: [],
    }

    expect(lowercaseMarked(value, ['from', 'to'], {}, rowChecks)).toEqual(expected)
  })

  it('should skip a marked name the values do not hold', () => {
    const value = { tag: 'News' }
    const expected: LowercaseRead = {
      values: { tag: 'news' },
      names: ['tag'],
    }

    expect(lowercaseMarked(value, ['tag', 'lang'], {}, {})).toEqual(expected)
  })

  it('should return the values as given when no name is marked', () => {
    const value = { tag: 'News' }
    const expected: LowercaseRead = {
      values: value,
      names: [],
    }

    expect(lowercaseMarked(value, undefined, {}, {})).toEqual(expected)
  })

  it('should not change the values given', () => {
    const value = { tag: 'News' }

    const expected = { tag: 'News' }

    lowercaseMarked(value, ['tag'], {}, {})

    expect(value).toEqual(expected)
  })
})
