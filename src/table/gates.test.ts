import { describe, expect, it } from 'bun:test'
import type { UrlLenient } from '../types.js'
import { toTableUrl } from '../utils/urls.js'
import type { RawRead } from './context.js'
import type { GateContext, GateRead } from './gates.js'
import { caseDrift, listedSelectors, valueChecks } from './gates.js'
import type { GateVerdict } from './steps.js'

const rawRead: RawRead = {
  params: {},
  values: {},
  pathname: '/feed',
  pairs: [],
  isRespelled: false,
  isLoose: true,
}

const createRead = (url: string, template: Partial<GateRead['template']> = {}): GateRead => {
  return {
    template: {
      rowIndex: 0,
      fixedQuery: [['alt', 'rss']],
      valueNames: [],
      optionalNames: [],
      fixedFragment: [],
      fragmentValueNames: [],
      fragmentOptionalNames: [],
      readFragmentParams: () => [],
      passedName: undefined,
      readRawParams: () => rawRead,
      toRefusal: () => undefined,
      ...template,
    },
    tableUrl: toTableUrl(new URL(url)),
    isWwwOptional: false,
    matches: {},
    params: {},
    lowercaseNames: [],
  }
}

const createContext = (lenient: UrlLenient): GateContext => {
  return {
    lenient,
    rows: [{ key: 'feed' }],
    compiledRows: [[{ fixedQuery: [['alt', 'rss']], fixedFragment: [] }]],
    keySelectorNames: { fixedQuery: { feed: ['alt'] }, fixedFragment: { feed: [] } },
    fixedQueryTemplates: [],
  }
}

// A template that reads the URL only with its fixed text in any case.
const readsCaseFree: GateRead['template']['readRawParams'] = (...args) => {
  const isCaseFree = args[5]

  if (!isCaseFree) {
    return
  }

  return rawRead
}

describe('caseDrift', () => {
  it('should take a URL written in the case of the template', () => {
    const value = createRead('https://example.com/feed')
    const expected: GateVerdict = 'taken'

    expect(caseDrift(value, createContext({}))).toBe(expected)
  })

  it('should skip the template for a URL in another case', () => {
    const value = createRead('https://example.com/Feed', { readRawParams: readsCaseFree })
    const expected: GateVerdict = 'skipped'

    expect(caseDrift(value, createContext({}))).toBe(expected)
  })

  it('should take a URL in another case under the fixed case mark', () => {
    const value = createRead('https://example.com/Feed', { readRawParams: readsCaseFree })
    const expected: GateVerdict = 'markTaken'

    expect(caseDrift(value, createContext({ textCase: true }))).toBe(expected)
  })
})

describe('valueChecks', () => {
  it('should take values every check passes', () => {
    const value = createRead('https://example.com/feed')
    const expected: GateVerdict = 'taken'

    expect(valueChecks(value, createContext({}))).toBe(expected)
  })

  it('should refuse values a check refuses as refused by a check', () => {
    const value = createRead('https://example.com/feed', { toRefusal: () => 'table' })
    const expected: GateVerdict = 'checkRefused'

    expect(valueChecks(value, createContext({}))).toBe(expected)
  })
})

describe('listedSelectors', () => {
  it('should take a selector set to a value the row lists', () => {
    const value = createRead('https://example.com/feed?alt=rss')
    const expected: GateVerdict = 'taken'

    expect(listedSelectors(value, createContext({}))).toBe(expected)
  })

  it('should refuse a selector set to a value no row lists', () => {
    const value = createRead('https://example.com/feed?alt=atom')
    const expected: GateVerdict = 'refused'

    expect(listedSelectors(value, createContext({}))).toBe(expected)
  })

  it('should refuse a selector set to a listed value in another case', () => {
    const value = createRead('https://example.com/feed?alt=RSS')
    const expected: GateVerdict = 'refused'

    expect(listedSelectors(value, createContext({}))).toBe(expected)
  })

  it('should take a selector set to a listed value in another case under the fixed case mark', () => {
    const value = createRead('https://example.com/feed?alt=RSS')
    const expected: GateVerdict = 'markTaken'

    expect(listedSelectors(value, createContext({ textCase: true }))).toBe(expected)
  })
})
