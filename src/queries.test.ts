import { describe, expect, it } from 'bun:test'
import {
  appendValue,
  cutHref,
  decodeQueryValue,
  encodeText,
  type HrefParts,
  isNamed,
  parseQuery,
  type QueryPair,
  readAmpersandEntities,
  readSemicolons,
  toPair,
  toSearchParams,
  writeQuery,
} from './queries.js'

describe('toPair', () => {
  it('should split a pair at its first equals sign', () => {
    const value = 'id=5=7'
    const expected: QueryPair = {
      text: 'id=5=7',
      rawName: 'id',
      rawValue: '5=7',
      name: 'id',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should give a bare name no value', () => {
    const value = 'rss'
    const expected: QueryPair = {
      text: 'rss',
      rawName: 'rss',
      name: 'rss',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should give a name behind an equals sign an empty value', () => {
    const value = 'rss='
    const expected: QueryPair = {
      text: 'rss=',
      rawName: 'rss',
      rawValue: '',
      name: 'rss',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should read + in a name as a space', () => {
    const value = 'sort+by=date'
    const expected: QueryPair = {
      text: 'sort+by=date',
      rawName: 'sort+by',
      rawValue: 'date',
      name: 'sort by',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should read %20 in a name as a space', () => {
    const value = 'sort%20by=date'
    const expected: QueryPair = {
      text: 'sort%20by=date',
      rawName: 'sort%20by',
      rawValue: 'date',
      name: 'sort by',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should keep an escape that is no UTF-8 in a name as written', () => {
    const value = 'id%FF=5'
    const expected: QueryPair = {
      text: 'id%FF=5',
      rawName: 'id%FF',
      rawValue: '5',
      name: 'id%FF',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should keep a question mark that opens a name', () => {
    const value = '?page=2'
    const expected: QueryPair = {
      text: '?page=2',
      rawName: '?page',
      rawValue: '2',
      name: '?page',
    }

    expect(toPair(value)).toEqual(expected)
  })
})

describe('appendValue', () => {
  it('should write a value behind a pair that ends in an equals sign', () => {
    const value = toPair('id=')
    const valueText = '5'
    const expected: QueryPair = {
      text: 'id=5',
      rawName: 'id',
      rawValue: '5',
      name: 'id',
    }

    expect(appendValue(value, valueText)).toEqual(expected)
  })
})

describe('parseQuery', () => {
  it('should return a pair for each part between two ampersands', () => {
    const value = '?alt=rss&max-results=5'
    const expected: Array<string> = ['alt=rss', 'max-results=5']
    const texts = parseQuery(value).map((pair) => pair.text)

    expect(texts).toEqual(expected)
  })

  it('should return no pair for no query', () => {
    const value = ''
    const expected: Array<QueryPair> = []

    expect(parseQuery(value)).toEqual(expected)
  })

  it('should return one empty pair for a bare question mark', () => {
    const value = '?'
    const expected: Array<string> = ['']
    const texts = parseQuery(value).map((pair) => pair.text)

    expect(texts).toEqual(expected)
  })

  it('should keep an empty pair between two ampersands', () => {
    const value = '?a=1&&b=2'
    const expected: Array<string> = ['a=1', '', 'b=2']
    const texts = parseQuery(value).map((pair) => pair.text)

    expect(texts).toEqual(expected)
  })

  it('should drop one leading question mark only', () => {
    const value = '??page=2'
    const expected: Array<string> = ['?page=2']
    const texts = parseQuery(value).map((pair) => pair.text)

    expect(texts).toEqual(expected)
  })

  it('should read a query written without its question mark', () => {
    const value = 'page=2&sort=date'
    const expected: Array<string> = ['page=2', 'sort=date']
    const texts = parseQuery(value).map((pair) => pair.text)

    expect(texts).toEqual(expected)
  })
})

describe('writeQuery', () => {
  const roundTripQueries: Array<string> = [
    '?',
    '??page=2',
    '?a=1&&b=2',
    '?a=1&',
    '?=1',
    '?a==1',
    '?a=1&amp;b=2',
  ]

  it('should write the pairs behind one question mark', () => {
    const value = [toPair('alt=rss'), toPair('max-results=5')]
    const expected = '?alt=rss&max-results=5'

    expect(writeQuery(value)).toBe(expected)
  })

  it('should write nothing for no pair', () => {
    const value: Array<QueryPair> = []
    const expected = ''

    expect(writeQuery(value)).toBe(expected)
  })

  it.each(roundTripQueries)('should write %s back as it was read', (value) => {
    const pairs = parseQuery(value)

    expect(writeQuery(pairs)).toBe(value)
  })
})

describe('isNamed', () => {
  it('should take a pair under its decoded name', () => {
    const value = toPair('%61lt=rss')

    expect(isNamed(value, 'alt')).toBe(true)
  })

  it('should take a pair under a name with an escape that is no UTF-8 as written', () => {
    const value = toPair('%FF=rss')

    expect(isNamed(value, '%FF')).toBe(true)
  })

  it('should take a pair under a name in another case', () => {
    const value = toPair('ALT=rss')

    expect(isNamed(value, ['alt', 'type'])).toBe(true)
  })

  it('should leave a pair under another name', () => {
    const value = toPair('type=rss')

    expect(isNamed(value, 'alt')).toBe(false)
  })
})

describe('readAmpersandEntities', () => {
  it('should read a pair behind &amp; without its amp;', () => {
    const value = parseQuery('?a=1&amp;b=2')
    const expected = '?a=1&b=2'
    const pairs = readAmpersandEntities(value)

    expect(writeQuery(pairs)).toBe(expected)
  })

  it('should read the name of a pair behind &amp; without its amp;', () => {
    const value = parseQuery('?a=1&amp;b=2')
    const expected: Array<string> = ['a', 'b']
    const names = readAmpersandEntities(value).map((pair) => pair.name)

    expect(names).toEqual(expected)
  })

  it('should keep amp; that opens the first pair', () => {
    const value = parseQuery('?amp;a=1&b=2')
    const expected = '?amp;a=1&b=2'
    const pairs = readAmpersandEntities(value)

    expect(writeQuery(pairs)).toBe(expected)
  })

  it('should drop one amp; from a pair that starts with two', () => {
    const value = parseQuery('?a=1&amp;amp;b=2')
    const expected = '?a=1&amp;b=2'
    const pairs = readAmpersandEntities(value)

    expect(writeQuery(pairs)).toBe(expected)
  })

  it('should keep a question mark that opens the first pair', () => {
    const value = parseQuery('??a=1&amp;b=2')
    const expected = '??a=1&b=2'
    const pairs = readAmpersandEntities(value)

    expect(writeQuery(pairs)).toBe(expected)
  })
})

describe('toSearchParams', () => {
  it('should give the names and values the pairs decode to', () => {
    const value = parseQuery('?sort+by=a%20b&id=5')
    const expected: Array<[string, string]> = [
      ['sort by', 'a b'],
      ['id', '5'],
    ]
    const entries = [...toSearchParams(value)]

    expect(entries).toEqual(expected)
  })

  it('should keep a question mark that opens the first name', () => {
    const value = parseQuery('??page=2')
    const expected: Array<[string, string]> = [['?page', '2']]
    const entries = [...toSearchParams(value)]

    expect(entries).toEqual(expected)
  })

  it('should keep an escape that is no UTF-8 in a value as written', () => {
    const value = parseQuery('?q=caf%E9')
    const expected: Array<[string, string]> = [['q', 'caf%E9']]
    const entries = [...toSearchParams(value)]

    expect(entries).toEqual(expected)
  })

  it('should give no entry for an empty pair', () => {
    const value = parseQuery('?a=1&&')
    const expected: Array<[string, string]> = [['a', '1']]
    const entries = [...toSearchParams(value)]

    expect(entries).toEqual(expected)
  })
})

describe('decodeQueryValue', () => {
  it('should read + as a space', () => {
    const value = 'a+b'
    const expected = 'a b'

    expect(decodeQueryValue(value)).toBe(expected)
  })

  it('should keep an equals sign in a value', () => {
    const value = 'a=b'
    const expected = 'a=b'

    expect(decodeQueryValue(value)).toBe(expected)
  })

  it('should keep the spaces around a value', () => {
    const value = '%20a%20'
    const expected = ' a '

    expect(decodeQueryValue(value)).toBe(expected)
  })

  it('should return an empty string for an empty value', () => {
    const value = ''
    const expected = ''

    expect(decodeQueryValue(value)).toBe(expected)
  })

  it('should keep an escape that is no UTF-8 as written', () => {
    const value = 'x%E0%A4'
    const expected = 'x%E0%A4'

    expect(decodeQueryValue(value)).toBe(expected)
  })

  it('should read %2B as a plus sign', () => {
    const value = 'a%2Bb'
    const expected = 'a+b'

    expect(decodeQueryValue(value)).toBe(expected)
  })
})

describe('cutHref', () => {
  it('should cut a URL into its query and its fragment', () => {
    const value = new URL('https://example.com/feed?alt=rss#top')
    const expected: HrefParts = {
      search: '?alt=rss',
      hash: '#top',
    }

    expect(cutHref(value)).toEqual(expected)
  })

  it('should give an empty query for a URL without one', () => {
    const value = new URL('https://example.com/feed')
    const expected: HrefParts = {
      search: '',
      hash: '',
    }

    expect(cutHref(value)).toEqual(expected)
  })

  it('should give an empty fragment for a URL without one', () => {
    const value = new URL('https://example.com/feed?alt=rss')
    const expected: HrefParts = {
      search: '?alt=rss',
      hash: '',
    }

    expect(cutHref(value)).toEqual(expected)
  })

  it('should keep a bare question mark as the query', () => {
    const value = new URL('https://example.com/feed?')
    const expected: HrefParts = {
      search: '?',
      hash: '',
    }

    expect(cutHref(value)).toEqual(expected)
  })

  it('should keep a bare fragment mark as the fragment', () => {
    const value = new URL('https://example.com/feed?alt=rss#')
    const expected: HrefParts = {
      search: '?alt=rss',
      hash: '#',
    }

    expect(cutHref(value)).toEqual(expected)
  })

  it('should keep a second fragment mark in the fragment', () => {
    const value = new URL('https://example.com/feed?alt=rss#top#latest')
    const expected: HrefParts = {
      search: '?alt=rss',
      hash: '#top#latest',
    }

    expect(cutHref(value)).toEqual(expected)
  })

  it('should leave a question mark inside the fragment in the fragment', () => {
    const value = new URL('https://example.com/feed#top?alt=rss')
    const expected: HrefParts = {
      search: '',
      hash: '#top?alt=rss',
    }

    expect(cutHref(value)).toEqual(expected)
  })
})

describe('readSemicolons', () => {
  it('should split a pair at its semicolons as written, an escaped one kept', () => {
    const value = [toPair('url=a%3Bb;title=c')]
    const expected: Array<string> = ['url=a%3Bb', 'title=c']
    const texts = readSemicolons(value).map((pair) => pair.text)

    expect(texts).toEqual(expected)
  })
})

describe('encodeText', () => {
  it('should encode every run of text outside ASCII', () => {
    const value = 'café thé'
    const expected = 'caf%C3%A9%20th%C3%A9'

    expect(encodeText(value)).toBe(expected)
  })
})
