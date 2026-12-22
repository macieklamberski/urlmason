import { describe, expect, it } from 'bun:test'
import { createPairs, optionalRegex, type ParsedPairs, queryPairs } from './pairs.js'
import { compileTemplate, parseTemplate } from './templates.js'
import type { UrlLenient, UrlValue } from './types.js'
import { parseQuery, writeQuery } from './utils/queries.js'
import { toTableUrl } from './utils/urls.js'

const names = {
  template: 'https://example.com/feed',
  placeholderNames: [],
  reservedNames: [],
}

const parseText = (text: string, optional: RegExpExecArray | null = null): ParsedPairs => {
  return queryPairs.parse({ template: names.template, text, optional, names })
}

const readValues = (template: string, search: string): Record<string, UrlValue> | undefined => {
  const compiled = compileTemplate({ parsed: parseTemplate(template) })
  const values: Record<string, UrlValue> = {}
  const isRead = compiled.pairs.query.read({
    tableUrl: toTableUrl(new URL(`https://example.com/feed?${search}`)),
    values,
    matches: { params: {}, flags: [] },
    copyRead: { isCaseBlind: false },
  })

  if (!isRead) {
    return
  }

  return values
}

const fillQuery = (
  template: string,
  values: Record<string, UrlValue>,
  lenient: UrlLenient = {},
): string => {
  const compiled = compileTemplate({ parsed: parseTemplate(template), lenient })

  return writeQuery(compiled.pairs.query.fill(values, 'pretty', {}))
}

describe('parse', () => {
  it('should read fixed pairs, values and flags in the order they are written', () => {
    const value = '?alt=rss&id={id}&print'
    const expected: Partial<ParsedPairs> = {
      params: [
        {
          name: 'alt',
          value: 'rss',
          rawName: 'alt',
          rawValue: 'rss',
          isFlag: false,
          isFilled: false,
        },
        {
          name: 'id',
          value: '{id}',
          rawName: 'id',
          rawValue: '{id}',
          isFlag: false,
          isFilled: true,
        },
        { name: 'print', value: '', rawName: 'print', rawValue: '', isFlag: true, isFilled: false },
      ],
      pairOrder: ['alt', 'id', 'print'],
      takenNames: ['alt', 'id', 'print'],
    }

    expect(parseText(value)).toMatchObject(expected)
  })

  it('should read a flag whose name holds a value apart from the parameters', () => {
    const value = '?p={id}&article{id}'
    const expected: Partial<ParsedPairs> = {
      nameFlags: ['article{id}'],
      writtenNameFlags: ['article{id}'],
      pairOrder: ['p', 'article{id}'],
      takenNames: ['p'],
    }

    expect(parseText(value)).toMatchObject(expected)
  })

  it('should read the last optional name with an asterisk as the passed one', () => {
    const value = optionalRegex.exec('{?page,query*}')
    const expected: Partial<ParsedPairs> = {
      optionalNames: ['page'],
      passedName: 'query',
      takenNames: ['page'],
      carriedNames: ['page', 'query'],
    }

    expect(parseText('', value)).toMatchObject(expected)
  })

  it('should decode a value as form data under form decoding', () => {
    const value = '?lang=c+'
    const expected = 'c '

    expect(parseText(value).params[0].value).toBe(expected)
  })

  it('should decode a value by its escapes only under percent decoding', () => {
    const percentPairs = createPairs({
      part: 'query',
      decoding: 'percent',
      valuePart: 'query',
      namePart: 'queryName',
      marks: ['ampersandEntity', 'semicolonSeparator'],
    })
    const value = '?lang=c+'
    const expected = 'c+'
    const parsed = percentPairs.parse({
      template: names.template,
      text: value,
      optional: null,
      names,
    })

    expect(parsed.params[0].value).toBe(expected)
  })

  it('should throw for a name given twice in any case', () => {
    const throwing = () => parseText('?types=page&TYPES=post')

    expect(throwing).toThrow('Not a URL template: https://example.com/feed')
  })

  it('should throw for optional names behind no pairs written with an ampersand', () => {
    const value = optionalRegex.exec('{&page}')
    const throwing = () => parseText('', value)

    expect(throwing).toThrow('Not a URL template: https://example.com/feed')
  })

  it('should throw for an optional name another part of the template reads', () => {
    const value = optionalRegex.exec('{?id}')
    const throwing = () => {
      return queryPairs.parse({
        template: names.template,
        text: undefined,
        optional: value,
        names: { ...names, placeholderNames: ['id'] },
      })
    }

    expect(throwing).toThrow('Not a URL template: https://example.com/feed')
  })
})

describe('read', () => {
  const readCases: Array<{ template: string; search: string; expected: Record<string, UrlValue> }> =
    [
      {
        template: 'https://example.com/feed?id={id}&alt=rss',
        search: 'alt=rss&id=5',
        expected: { id: '5' },
      },
      {
        template: 'https://example.com/feed?id={id}',
        search: 'utm_source=mail&id=5',
        expected: { id: '5' },
      },
      {
        template: 'https://example.com/feed?id={id}',
        search: 'id=5&id=5',
        expected: { id: '5' },
      },
      {
        template: 'https://example.com/feed?ID={id}',
        search: 'id=5',
        expected: { id: '5' },
      },
      {
        template: 'https://example.com/feed{?page}',
        search: 'page=',
        expected: { page: '' },
      },
      {
        template: 'https://example.com/feed?article{id}',
        search: 'article12',
        expected: { id: '12' },
      },
      {
        template: 'https://example.com/search{?page,query*}',
        search: 'page=2&q=cats&tag=a&tag=b',
        expected: { page: '2', query: { q: 'cats', tag: ['a', 'b'] } },
      },
    ]

  it.each(readCases)('should read $search by $template', ({ template, search, expected }) => {
    expect(readValues(template, search)).toEqual(expected)
  })

  const refusedCases: Array<{ template: string; search: string }> = [
    { template: 'https://example.com/feed?id={id}', search: 'id=5&id=6' },
    { template: 'https://example.com/feed?id={id}', search: 'id=' },
    { template: 'https://example.com/feed?alt=rss', search: 'alt=atom' },
    { template: 'https://example.com/feed?alt=rss&id={id}', search: 'id=5' },
    { template: 'https://example.com/feed?article{id}', search: 'article12&article13' },
  ]

  it.each(refusedCases)('should read nothing of $search by $template', ({ template, search }) => {
    expect(readValues(template, search)).toBeUndefined()
  })
})

describe('fill', () => {
  it('should write the pairs in template order, the optional ones behind', () => {
    const value = {
      page: '2',
      id: '5',
    }
    const expected = '?alt=rss&id=5&page=2'

    expect(fillQuery('https://example.com/feed?alt=rss&id={id}{&page}', value)).toBe(expected)
  })

  it('should write a passed map as a pair per item', () => {
    const value = { query: { q: 'cats', tag: ['a', 'b'] } }
    const expected = '?q=cats&tag=a&tag=b'

    expect(fillQuery('https://example.com/search{?query*}', value)).toBe(expected)
  })

  it('should escape a semicolon in a value under the semicolon separator mark', () => {
    const value = { id: 'a;b' }
    const expected = '?id=a%3Bb'

    expect(fillQuery('https://example.com/feed?id={id}', value, { semicolonSeparator: true })).toBe(
      expected,
    )
  })

  it('should escape the semicolon of a passed name read as an entity under the ampersand mark', () => {
    const value = { query: { 'amp;x': '1' } }
    const expected = '?amp%3Bx=1'

    expect(fillQuery('https://example.com/search{?query*}', value, { ampersandEntity: true })).toBe(
      expected,
    )
  })
})

describe('orderPairs', () => {
  it('should put the pairs the template names first, in its order, and the others as given', () => {
    const compiled = compileTemplate({
      parsed: parseTemplate('https://example.com/feed?alt=rss&id={id}{&page}'),
    })
    const value = parseQuery('page=2&utm_source=mail&id=5&alt=rss')
    const expected = '?alt=rss&id=5&page=2&utm_source=mail'

    expect(writeQuery(compiled.pairs.query.orderPairs(value, {}))).toBe(expected)
  })
})

describe('readOwnPair', () => {
  const compiled = compileTemplate({
    parsed: parseTemplate('https://example.com/feed?type={type}&article{id}'),
  })

  it('should read the values of a parameter the template sets', () => {
    const value = parseQuery('type=post')[0]
    const expected: Array<[string, string]> = [['type', 'post']]

    expect(compiled.pairs.query.readOwnPair(value, {})).toEqual(expected)
  })

  it('should read the values of a flag whose name holds one', () => {
    const value = parseQuery('article12')[0]
    const expected: Array<[string, string]> = [['id', '12']]

    expect(compiled.pairs.query.readOwnPair(value, {})).toEqual(expected)
  })

  it('should read nothing of a name in another case without the fixed case mark', () => {
    const value = parseQuery('TYPE=post')[0]

    expect(compiled.pairs.query.readOwnPair(value, {})).toBeUndefined()
  })

  it('should read a name in another case under the fixed case mark', () => {
    const caseFree = compileTemplate({
      parsed: parseTemplate('https://example.com/feed?type={type}&article{id}'),
      lenient: { textCase: true },
    })
    const value = parseQuery('TYPE=post')[0]
    const expected: Array<[string, string]> = [['type', 'post']]

    expect(caseFree.pairs.query.readOwnPair(value, {})).toEqual(expected)
  })

  it('should read nothing of a name escaped where the template writes it otherwise', () => {
    const value = parseQuery('%74ype=post')[0]

    expect(compiled.pairs.query.readOwnPair(value, {})).toBeUndefined()
  })
})

describe('fixedPairs', () => {
  it('should list the parameters the template sets to a fixed value', () => {
    const value = compileTemplate({
      parsed: parseTemplate('https://example.com/feed?alt=rss&id={id}&print'),
    })
    const expected: Array<[string, string]> = [
      ['alt', 'rss'],
      ['print', ''],
    ]

    expect(value.pairs.query.fixedPairs).toEqual(expected)
  })
})

describe('valueNames', () => {
  it('should list the parameters the template reads a value from', () => {
    const value = compileTemplate({
      parsed: parseTemplate('https://example.com/feed?alt=rss&id={id}&q=a{q}'),
    })
    const expected = ['id', 'q']

    expect(value.pairs.query.valueNames).toEqual(expected)
  })
})
