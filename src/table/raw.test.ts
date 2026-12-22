import { describe, expect, it } from 'bun:test'
import { compileTemplate, parseTemplate, type TemplateRead } from '../templates.js'
import type { FixedSpelling } from '../utils/escapes.js'
import type { Pair } from '../utils/queries.js'
import { type TableUrl, toTableUrl, toWrittenPathOffset } from '../utils/urls.js'
import type { RawParams, RawRead } from './context.js'
import { createRawReads, type RawReads, type WrittenMatch } from './raw.js'

type DecodedRead = {
  tableUrl: TableUrl
  match: RegExpExecArray
  read: TemplateRead
  rawReads: RawReads
}

type RawReadOptions = {
  lowercaseNames?: Array<string>
  isCaseFree?: boolean
  isLoose?: boolean
  isFragmentPairs?: boolean
}

const strictSpelling: FixedSpelling = {
  isCaseFree: false,
  isLoose: false,
  isRun: false,
  isSlashEscapable: false,
}
const tagTemplate = 'https://example.com/tags/{tag}'
const tagPieces = ['/tags/', 'tag', '']
const searchTemplate = 'https://example.com/search?q={query}'
const fragmentSearchTemplate = 'https://example.com/search#q={query}'

const readDecoded = (template: string, url: string, isFragmentPairs = false): DecodedRead => {
  const parsed = parseTemplate(template, isFragmentPairs)
  const compiled = compileTemplate({ parsed })
  const tableUrl = toTableUrl(new URL(url))
  const hostPathRegex = new RegExp(`^example\\.com${compiled.readPathSource}$`, 'di')
  const match = hostPathRegex.exec(tableUrl.hostPath)
  const read = match && compiled.read(match.groups, tableUrl)

  if (!match || !read) {
    throw new Error(`The decoded read of ${template} takes no ${url}`)
  }

  const rawReads = createRawReads({
    parsed,
    compiled,
    isSlashRun: false,
    isSlashFree: false,
    hasSlash: false,
    pathEndName: undefined,
    pipeNames: [],
  })

  return { tableUrl, match, read, rawReads }
}

const readPathPart = (
  url: string,
  spelling: FixedSpelling,
  pieces?: Array<string>,
): WrittenMatch | undefined => {
  const { tableUrl, match, rawReads } = readDecoded(tagTemplate, url)
  const { hostname } = tableUrl
  const text = `${hostname}${tableUrl.path}`

  return rawReads.readWrittenPart({
    match,
    part: 'path',
    text,
    start: hostname.length,
    end: text.length,
    toOffset: (offset) => {
      const written = toWrittenPathOffset(tableUrl, offset)

      return written === undefined ? undefined : hostname.length + written
    },
    pieces,
    spelling,
  })
}

const readRaw = (
  template: string,
  url: string,
  options: RawReadOptions = {},
): RawRead | undefined => {
  const { lowercaseNames = [], isCaseFree = false, isLoose = false, isFragmentPairs } = options
  const { tableUrl, match, read, rawReads } = readDecoded(template, url, isFragmentPairs)

  return rawReads.readRawParams(
    tableUrl,
    { ...read.matches, hostPath: match },
    read.values,
    lowercaseNames,
    false,
    isCaseFree,
    isLoose,
  )
}

describe('readWrittenPart', () => {
  it('should read a value as the URL spells it', () => {
    const value = 'https://example.com/tags/caf%C3%A9'
    const expected: WrittenMatch = {
      input: 'example.com/tags/caf%C3%A9',
      groups: { p0: 'caf%C3%A9' },
      ranges: { p0: [17, 26] },
    }

    expect(readPathPart(value, strictSpelling, tagPieces)).toEqual(expected)
  })

  it('should read nothing where the fixed text holds an escape', () => {
    const value = 'https://example.com/t%61gs/cafe'

    expect(readPathPart(value, strictSpelling, tagPieces)).toBeUndefined()
  })

  it('should read fixed text holding an escape under a loose spelling', () => {
    const value = 'https://example.com/t%61gs/cafe'
    const spelling: FixedSpelling = { ...strictSpelling, isLoose: true }
    const expected: WrittenMatch = {
      input: 'example.com/t%61gs/cafe',
      groups: { p0: 'cafe' },
      ranges: { p0: [19, 23] },
    }

    expect(readPathPart(value, spelling, tagPieces)).toEqual(expected)
  })

  it('should read nothing where the fixed text is in another case', () => {
    const value = 'https://example.com/TAGS/cafe'

    expect(readPathPart(value, strictSpelling, tagPieces)).toBeUndefined()
  })

  it('should read fixed text in another case under a case-free spelling', () => {
    const value = 'https://example.com/TAGS/cafe'
    const spelling: FixedSpelling = { ...strictSpelling, isCaseFree: true }
    const expected: WrittenMatch = {
      input: 'example.com/TAGS/cafe',
      groups: { p0: 'cafe' },
      ranges: { p0: [17, 21] },
    }

    expect(readPathPart(value, spelling, tagPieces)).toEqual(expected)
  })

  it('should read a value without comparing fixed text where the part has no pieces', () => {
    const value = 'https://example.com/t%61gs/cafe'
    const expected: WrittenMatch = {
      input: 'example.com/t%61gs/cafe',
      groups: { p0: 'cafe' },
      ranges: { p0: [19, 23] },
    }

    expect(readPathPart(value, strictSpelling)).toEqual(expected)
  })
})

describe('readRawParams', () => {
  it('should read a path value as the URL spells it', () => {
    const value = 'https://example.com/tags/caf%C3%A9'
    const expected: RawRead = {
      params: { tag: { value: 'caf%C3%A9', part: 'path' } },
      values: { tag: 'café' },
      pathname: '/tags/caf%C3%A9',
      pairs: [],
      isRespelled: false,
      isLoose: false,
    }

    expect(readRaw(tagTemplate, value)).toEqual(expected)
  })

  it('should read a query value as the URL spells it', () => {
    const value = 'https://example.com/search?q=caf%C3%A9'
    const expected: RawParams = { query: { value: 'caf%C3%A9', part: 'query' } }

    const rawRead = readRaw(searchTemplate, value)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read an optional query value as the URL spells it', () => {
    const value = 'https://example.com/search?page=2'
    const expected: RawParams = { page: { value: '2', part: 'query' } }

    const rawRead = readRaw('https://example.com/search{?page}', value)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should write a value the read lowercases in lowercase in the path', () => {
    const value = 'https://example.com/tags/Cafe'
    const options: RawReadOptions = { lowercaseNames: ['tag'] }
    const expected = '/tags/cafe'

    const rawRead = readRaw(tagTemplate, value, options)

    expect(rawRead?.pathname).toBe(expected)
  })

  it('should read nothing where the fixed text of the path holds an escape', () => {
    const value = 'https://example.com/t%61gs/cafe'

    expect(readRaw(tagTemplate, value)).toBeUndefined()
  })

  it('should read nothing for a parameter given twice', () => {
    const value = 'https://example.com/search?q=news&q=news'

    expect(readRaw(searchTemplate, value)).toBeUndefined()
  })

  it('should read a parameter given twice with one value under a loose read', () => {
    const value = 'https://example.com/search?q=news&q=news'
    const options: RawReadOptions = { isLoose: true }
    const expected: RawParams = { query: { value: 'news', part: 'query' } }

    const rawRead = readRaw(searchTemplate, value, options)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read nothing for a parameter name with an escape', () => {
    const value = 'https://example.com/search?%71=news'

    expect(readRaw(searchTemplate, value)).toBeUndefined()
  })

  it('should keep a plus in a query value as written', () => {
    const value = 'https://example.com/search?q=world+news'
    const expected: RawParams = { query: { value: 'world+news', part: 'query' } }

    const rawRead = readRaw(searchTemplate, value)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read a plus in a query value as an escaped space under a loose read', () => {
    const value = 'https://example.com/search?q=world+news'
    const options: RawReadOptions = { isLoose: true }
    const expected: RawParams = { query: { value: 'world%20news', part: 'query' } }

    const rawRead = readRaw(searchTemplate, value, options)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read a fragment pair value as the URL spells it', () => {
    const value = 'https://example.com/search#q=caf%C3%A9'
    const options: RawReadOptions = { isFragmentPairs: true }
    const expected: RawParams = { query: { value: 'caf%C3%A9', part: 'fragment' } }

    const rawRead = readRaw(fragmentSearchTemplate, value, options)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read an optional fragment pair value as the URL spells it', () => {
    const value = 'https://example.com/search#q=a&page=2'
    const options: RawReadOptions = { isFragmentPairs: true }
    const expected: RawParams = {
      page: { value: '2', part: 'fragment' },
      query: { value: 'a', part: 'fragment' },
    }

    const rawRead = readRaw('https://example.com/search#q={query}{&page}', value, options)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read nothing for a fragment pair given twice', () => {
    const value = 'https://example.com/search#q=news&q=news'
    const options: RawReadOptions = { isFragmentPairs: true }

    expect(readRaw(fragmentSearchTemplate, value, options)).toBeUndefined()
  })

  it('should read a fragment pair given twice with one value under a loose read', () => {
    const value = 'https://example.com/search#q=news&q=news'
    const options: RawReadOptions = { isFragmentPairs: true, isLoose: true }
    const expected: RawParams = { query: { value: 'news', part: 'fragment' } }

    const rawRead = readRaw(fragmentSearchTemplate, value, options)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read nothing for a fragment pair name with an escape', () => {
    const value = 'https://example.com/search#%71=news'
    const options: RawReadOptions = { isFragmentPairs: true }

    expect(readRaw(fragmentSearchTemplate, value, options)).toBeUndefined()
  })

  it('should keep a plus in a fragment pair value as written', () => {
    const value = 'https://example.com/search#q=world+news'
    const options: RawReadOptions = { isFragmentPairs: true }
    const expected: RawParams = { query: { value: 'world+news', part: 'fragment' } }

    const rawRead = readRaw(fragmentSearchTemplate, value, options)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should keep a plus in a fragment pair value as written under a loose read', () => {
    const value = 'https://example.com/search#q=world+news'
    const options: RawReadOptions = { isFragmentPairs: true, isLoose: true }
    const expected: RawParams = { query: { value: 'world+news', part: 'fragment' } }

    const rawRead = readRaw(fragmentSearchTemplate, value, options)

    expect(rawRead?.params).toEqual(expected)
  })

  it('should read nothing for a flag written with an equals sign', () => {
    const value = 'https://example.com/search?feed='

    expect(readRaw('https://example.com/search?feed', value)).toBeUndefined()
  })

  it('should write a flag given with an equals sign without it under a loose read', () => {
    const value = 'https://example.com/search?feed='
    const options: RawReadOptions = { isLoose: true }
    const expected: Array<Pair> = [{ text: 'feed', rawName: 'feed', name: 'feed' }]

    const rawRead = readRaw('https://example.com/search?feed', value, options)

    expect(rawRead?.pairs).toEqual(expected)
  })
})
