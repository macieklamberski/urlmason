import { describe, expect, it } from 'bun:test'
import {
  appendValue,
  cutHref,
  type HrefParts,
  isEntityText,
  isNamed,
  type Pair,
  parseQuery,
  readAmpersandEntities,
  readFragmentEntities,
  readSemicolons,
  toPair,
  toSearchParams,
  writeBase,
  writeQuery,
} from './queries.js'

describe('toPair', () => {
  it('should split a pair at its first equals sign', () => {
    const value = 'id=5=7'
    const expected: Pair = {
      text: 'id=5=7',
      rawName: 'id',
      rawValue: '5=7',
      name: 'id',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should give a bare name no value', () => {
    const value = 'rss'
    const expected: Pair = {
      text: 'rss',
      rawName: 'rss',
      name: 'rss',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should give a name behind an equals sign an empty value', () => {
    const value = 'rss='
    const expected: Pair = {
      text: 'rss=',
      rawName: 'rss',
      rawValue: '',
      name: 'rss',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should read + in a name as a space', () => {
    const value = 'sort+by=date'
    const expected: Pair = {
      text: 'sort+by=date',
      rawName: 'sort+by',
      rawValue: 'date',
      name: 'sort by',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should read %20 in a name as a space', () => {
    const value = 'sort%20by=date'
    const expected: Pair = {
      text: 'sort%20by=date',
      rawName: 'sort%20by',
      rawValue: 'date',
      name: 'sort by',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should keep an escape that is no UTF-8 in a name as written', () => {
    const value = 'id%FF=5'
    const expected: Pair = {
      text: 'id%FF=5',
      rawName: 'id%FF',
      rawValue: '5',
      name: 'id%FF',
    }

    expect(toPair(value)).toEqual(expected)
  })

  it('should keep a question mark that opens a name', () => {
    const value = '?page=2'
    const expected: Pair = {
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
    const expected: Pair = {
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
    const expected: Array<Pair> = []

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

  it('should keep a question mark inside a query written without its question mark', () => {
    const value = 'q=why?'
    const expected: Array<string> = ['q=why?']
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
    const value: Array<Pair> = []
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

  it('should leave a pair under a name that reads the same only in uppercase', () => {
    const value = toPair('straße=1')

    expect(isNamed(value, 'strasse')).toBe(false)
  })
})

describe('writeBase', () => {
  it('should write the slash of the root in front of a query on a host with no path', () => {
    const value = 'https://example.com'
    const pairs = [toPair('alt=rss')]
    const expected = 'https://example.com/'

    expect(writeBase(value, pairs)).toBe(expected)
  })

  it('should keep a base whose path holds a URL', () => {
    const value = 'https://example.com/go/https://example.org'
    const pairs = [toPair('alt=rss')]

    expect(writeBase(value, pairs)).toBe(value)
  })
})

describe('isEntityText', () => {
  it('should return true for text that opens with amp;', () => {
    const value = 'amp;b=2'

    expect(isEntityText(value)).toBe(true)
  })

  it('should return true for text that opens with %23038;', () => {
    const value = '%23038;b=2'

    expect(isEntityText(value)).toBe(true)
  })

  it('should return false for text that opens with %2339;', () => {
    const value = '%2339;s'

    expect(isEntityText(value)).toBe(false)
  })

  it('should return false for text that holds amp; behind other letters', () => {
    const value = 'stamp;x=1'

    expect(isEntityText(value)).toBe(false)
  })
})

describe('readAmpersandEntities', () => {
  it('should read &amp; between pairs as &', () => {
    const value = '?a=1&amp;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should keep amp; that opens the first pair', () => {
    const value = '?amp;a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should read a run of two amp; as one &', () => {
    const value = '?a=1&amp;amp;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read a run of three amp; as one &', () => {
    const value = '?a=1&amp;amp;amp;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should keep a question mark that opens the first pair', () => {
    const value = '??a=1&amp;b=2'
    const expected = '??a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &#038; as & before the fragment is cut', () => {
    const value = '?theme=dark&#038;v=2'
    const expected = '?theme=dark&v=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &#38; as &', () => {
    const value = '?audio&#38;info&#38;embeddable'
    const expected = '?audio&info&embeddable'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &#0038; with any zeros as &', () => {
    const value = '?a=1&#0038;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &#x26; as &', () => {
    const value = '?a=1&#x26;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &#X026; with an uppercase X and a zero as &', () => {
    const value = '?a=1&#X026;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &%23038; with its # percent-encoded as &', () => {
    const value = '?s=usareninf&%23038;h=300'
    const expected = '?s=usareninf&h=300'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &%2338; with its # percent-encoded as &', () => {
    const value = '?a=1&%2338;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &amp;#038; as one &', () => {
    const value = '?a=1&amp;#038;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &amp;amp;#038; as one &', () => {
    const value = '?a=1&amp;amp;#038;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should read &#038;amp; as one &', () => {
    const value = '?a=1&#038;amp;b=2'
    const expected = '?a=1&b=2'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should keep the fragment behind the last &#038;', () => {
    const value = '?v=ohNqsS0sh6w&#038;list=RDohNqsS0sh6w#t=1'
    const expected = '?v=ohNqsS0sh6w&list=RDohNqsS0sh6w#t=1'

    expect(readAmpersandEntities(value)).toBe(expected)
  })

  it('should keep &#123; as an empty pair and a fragment', () => {
    const value = '?a=1&#123;'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep &#39; as written', () => {
    const value = '?a=1&#39;b=2'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep &#246; as written', () => {
    const value = '?a=1&#246;b=2'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep &%2339; as written', () => {
    const value = '?tag=new+year&%2339;s'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep &%23039; as written', () => {
    const value = '?a=1&%23039;b=2'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep a named reference other than amp as written', () => {
    const value = '?topic=1&pretty;b=2'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep &AMP; in uppercase as written', () => {
    const value = '?a=1&AMP;b=2'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep &amp; in the fragment as written', () => {
    const value = '?a=1#b=2&amp;c=3'

    expect(readAmpersandEntities(value)).toBe(value)
  })

  it('should keep &#038; in the fragment as written', () => {
    const value = '#a=1&#038;b=2'

    expect(readAmpersandEntities(value)).toBe(value)
  })
})

describe('readFragmentEntities', () => {
  it('should read &amp; behind a # of the fragment as &', () => {
    const value = 't=1#x&amp;end=2'
    const expected = 't=1#x&end=2'

    expect(readFragmentEntities(value)).toBe(expected)
  })

  it('should read &#038; as &', () => {
    const value = 't=1&#038;end=2'
    const expected = 't=1&end=2'

    expect(readFragmentEntities(value)).toBe(expected)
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
