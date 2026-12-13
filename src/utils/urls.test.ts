import { describe, expect, it } from 'bun:test'
import type { ReadOrigin } from '../table/context.js'
import { placeholderRegex } from './placeholders.js'
import {
  joinRegexes,
  type RootedUrl,
  readQuery,
  readRootedUrl,
  readTableUrl,
  readWrittenRest,
  type TableUrl,
  toBaseOrigin,
  toShapePlaceholder,
  toStandInUrl,
  toTableUrl,
  toUrlJobValues,
  toWrittenPathOffset,
} from './urls.js'

const comRegex = /^example\.com\/(?<p0>[^/]+)$/
const orgRegex = /^example\.org\/(?<p0>\d+)$/
const comRepeatRegex = /^example\.com\/(?<p1>[^/]+)$/

const readSplitUrl = (url: string): RootedUrl => {
  const rootedUrl = readRootedUrl(url)

  if (!rootedUrl) {
    throw new Error(`No table reads ${url}`)
  }

  return rootedUrl
}

describe('toShapePlaceholder', () => {
  it('should write a placeholder of one segment without its name', () => {
    const value = 'example.com/{tag}/feed'
    const expected = 'example.com/{}/feed'

    expect(value.replace(placeholderRegex, toShapePlaceholder)).toBe(expected)
  })

  it('should keep the reach of a placeholder over several segments', () => {
    const value = 'example.com{/path*}'
    const expected = 'example.com{*}'

    expect(value.replace(placeholderRegex, toShapePlaceholder)).toBe(expected)
  })
})

describe('toTableUrl', () => {
  it('should join the host to the decoded path without its trailing slash', () => {
    const value = new URL('https://example.com/caf%C3%A9/feed/?tag=news')
    const expected: TableUrl = {
      url: value,
      hostname: 'example.com',
      path: '/caf%C3%A9/feed/',
      hostPath: 'example.com/café/feed',
      isSlashed: true,
    }

    expect(toTableUrl(value)).toEqual(expected)
  })

  it('should read a path without a trailing slash', () => {
    const value = new URL('https://example.com/blog/feed')
    const expected: TableUrl = {
      url: value,
      hostname: 'example.com',
      path: '/blog/feed',
      hostPath: 'example.com/blog/feed',
      isSlashed: false,
    }

    expect(toTableUrl(value)).toEqual(expected)
  })

  it('should keep an escaped slash in the path', () => {
    const value = new URL('https://example.com/news%2Fsports')
    const expected: TableUrl = {
      url: value,
      hostname: 'example.com',
      path: '/news%2Fsports',
      hostPath: 'example.com/news%2Fsports',
      isSlashed: false,
    }

    expect(toTableUrl(value)).toEqual(expected)
  })

  it('should read a host without a path as the host alone', () => {
    const value = new URL('https://example.com')
    const expected: TableUrl = {
      url: value,
      hostname: 'example.com',
      path: '/',
      hostPath: 'example.com',
      isSlashed: true,
    }

    expect(toTableUrl(value)).toEqual(expected)
  })
})

describe('readQuery', () => {
  it('should parse the query and keep the fragment', () => {
    const value = toTableUrl(new URL('https://example.com/feed?tag=news&page=2#top'))
    const query = readQuery(value)
    const expected = {
      pairs: [
        {
          text: 'tag=news',
          rawName: 'tag',
          rawValue: 'news',
          name: 'tag',
        },
        {
          text: 'page=2',
          rawName: 'page',
          rawValue: '2',
          name: 'page',
        },
      ],
      searchParams: new URLSearchParams('tag=news&page=2'),
      hash: '#top',
    }

    expect(query).toEqual(expected)
  })

  it('should keep the parsed query on the URL', () => {
    const value = toTableUrl(new URL('https://example.com/feed?tag=news'))
    const query = readQuery(value)

    expect(value.query).toBe(query)
  })

  it('should return the query parsed before', () => {
    const value = toTableUrl(new URL('https://example.com/feed?tag=news'))
    const query = readQuery(value)

    expect(readQuery(value)).toBe(query)
  })

  it('should read a URL without a query as no pairs', () => {
    const value = toTableUrl(new URL('https://example.com/feed'))
    const query = readQuery(value)

    expect(query.pairs).toHaveLength(0)
  })
})

describe('toUrlJobValues', () => {
  it('should read the host with its port and the scheme under their names', () => {
    const value = new URL('http://example.com:8080/feed')
    const jobs = {
      hostName: 'host',
      schemeName: 'scheme',
    }
    const expected = {
      host: 'example.com:8080',
      scheme: 'http',
    }

    expect(toUrlJobValues(jobs, value)).toEqual(expected)
  })

  it('should read only the host when no name holds the scheme', () => {
    const value = new URL('https://example.com/feed')
    const expected = { site: 'example.com' }

    expect(toUrlJobValues({ hostName: 'site' }, value)).toEqual(expected)
  })

  it('should read nothing when no name holds the host or scheme', () => {
    const value = new URL('https://example.com/feed')
    const values = toUrlJobValues({}, value)

    expect(Object.keys(values)).toHaveLength(0)
  })
})

describe('toWrittenPathOffset', () => {
  it('should place an offset behind an escape in the path as written', () => {
    const value = toTableUrl(new URL('https://example.com/caf%C3%A9/feed'))
    const expected = '/caf%C3%A9/'.length

    expect(toWrittenPathOffset(value, 'example.com/café/'.length)).toBe(expected)
  })

  it('should place an offset in a path without escapes as it decodes', () => {
    const value = toTableUrl(new URL('https://example.com/blog/feed'))
    const expected = '/blog'.length

    expect(toWrittenPathOffset(value, 'example.com/blog'.length)).toBe(expected)
  })
})

describe('readWrittenRest', () => {
  it('should return the query and fragment as the URL spells them', () => {
    const value = toTableUrl(new URL('https://example.com/feed?Tag=News%2fSports&page#Top'))
    const expected = '?Tag=News%2fSports&page#Top'

    expect(readWrittenRest(value)).toBe(expected)
  })

  it('should read a question mark behind the hash as the fragment', () => {
    const value = toTableUrl(new URL('https://example.com/feed#top?page=2'))
    const expected = '#top?page=2'

    expect(readWrittenRest(value)).toBe(expected)
  })

  it('should return an empty string for a URL without a query or fragment', () => {
    const value = toTableUrl(new URL('https://example.com/feed'))
    const expected = ''

    expect(readWrittenRest(value)).toBe(expected)
  })
})

describe('readTableUrl', () => {
  it('should read an http URL', () => {
    const value = 'https://example.com/feed'
    const expected: TableUrl = {
      url: new URL(value),
      hostname: 'example.com',
      path: '/feed',
      hostPath: 'example.com/feed',
      isSlashed: false,
    }

    expect(readTableUrl(value)).toEqual(expected)
  })

  it('should read a host ending in the dot of the DNS root as the host without it', () => {
    const value = 'https://example.com./feed'
    const expected: TableUrl = {
      url: new URL('https://example.com/feed'),
      hostname: 'example.com',
      path: '/feed',
      hostPath: 'example.com/feed',
      isSlashed: false,
    }

    expect(readTableUrl(value)).toEqual(expected)
  })

  it('should write a caret in the path as an escape', () => {
    const value = 'https://example.com/news^sports'
    const expected: TableUrl = {
      url: new URL('https://example.com/news%5Esports'),
      hostname: 'example.com',
      path: '/news%5Esports',
      hostPath: 'example.com/news^sports',
      isSlashed: false,
    }

    expect(readTableUrl(value)).toEqual(expected)
  })

  it('should return the URL read before for the same text', () => {
    const value = 'https://example.com/blog/feed'
    const tableUrl = readTableUrl(value)

    expect(readTableUrl(value)).toBe(tableUrl)
  })

  it('should return undefined for a host still ending in a dot', () => {
    const value = 'https://example../feed'

    expect(readTableUrl(value)).toBeUndefined()
  })

  it('should return undefined for a host of one dot', () => {
    const value = 'https://./feed'

    expect(readTableUrl(value)).toBeUndefined()
  })

  it('should return undefined for a URL with a scheme other than http', () => {
    const value = 'ftp://example.com/feed'

    expect(readTableUrl(value)).toBeUndefined()
  })

  it('should return undefined for text that is not a URL', () => {
    const value = 'example.com/feed'

    expect(readTableUrl(value)).toBeUndefined()
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(readTableUrl(value)).toBeUndefined()
  })
})

describe('readRootedUrl', () => {
  it('should split a URL into its segments and a base behind each', () => {
    const value = 'https://example.com/forum/blog/feed?tag=news#top'
    const expected = {
      url: value,
      parsedUrl: new URL(value),
      segments: ['', 'forum', 'blog', 'feed'],
      baseLengths: [1, 2, 3, 4],
      runBaseLengths: [1, 2, 3, 4],
      bases: ['', 'forum', 'blog', 'feed'],
      foldedPath: '/forum/blog/feed',
      standInUrls: [],
      origins: [],
    }

    expect(readRootedUrl(value)).toEqual(expected)
  })

  it('should fold the path to lowercase', () => {
    const value = 'https://example.com/Forum/Feed'

    const rootedUrl = readRootedUrl(value)

    expect(rootedUrl?.foldedPath).toBe('/forum/feed')
  })

  it('should fold no path that holds a percent escape', () => {
    const value = 'https://example.com/caf%C3%A9/feed'

    const rootedUrl = readRootedUrl(value)

    expect(rootedUrl?.foldedPath).toBeUndefined()
  })

  it('should decode each base', () => {
    const value = 'https://example.com/caf%C3%A9/feed'
    const rootedUrl = readRootedUrl(value)
    const expected = ['', 'café', 'feed']

    expect(rootedUrl?.bases).toEqual(expected)
  })

  it('should stop the bases in front of a run of slashes', () => {
    const value = 'https://example.com/blog//forum/feed'
    const rootedUrl = readRootedUrl(value)
    const expected = [1, 2]

    expect(rootedUrl?.baseLengths).toEqual(expected)
  })

  it('should take a base ending on a segment behind a run of slashes under the run mark', () => {
    const value = 'https://example.com/blog//forum/feed'
    const rootedUrl = readRootedUrl(value)
    const expected = [1, 2, 4, 5]

    expect(rootedUrl?.runBaseLengths).toEqual(expected)
  })

  it('should read a path opening on a run of slashes under the root base alone', () => {
    const value = 'https://example.com//forum/feed'
    const rootedUrl = readRootedUrl(value)
    const expected = [1]

    expect(rootedUrl?.baseLengths).toEqual(expected)
  })

  it('should try at most eight segments as a base', () => {
    const value = 'https://example.com/1/2/3/4/5/6/7/8/9/10/feed'
    const rootedUrl = readRootedUrl(value)
    const expected = [1, 2, 3, 4, 5, 6, 7, 8, 9]

    expect(rootedUrl?.baseLengths).toEqual(expected)
  })

  it('should return the URL split before for the same text', () => {
    const value = 'https://example.com/forum/feed'
    const rootedUrl = readRootedUrl(value)

    expect(readRootedUrl(value)).toBe(rootedUrl)
  })

  it('should handle a long run of slashes', () => {
    const value = `https://example.com${'/'.repeat(200000)}feed`
    const rootedUrl = readRootedUrl(value)
    const expected = [1]

    expect(rootedUrl?.baseLengths).toEqual(expected)
  })

  it('should return undefined for a URL no table reads', () => {
    const value = 'ftp://example.com/forum/feed'

    expect(readRootedUrl(value)).toBeUndefined()
  })
})

describe('toStandInUrl', () => {
  it('should move the path behind the base onto the stand-in host', () => {
    const rootedUrl = readSplitUrl('https://example.com/forum/blog/feed?tag=news#top')
    const expected = 'https://root.invalid/blog/feed?tag=news#top'

    expect(toStandInUrl(rootedUrl, 2)).toBe(expected)
  })

  it('should keep the whole path behind the root base', () => {
    const rootedUrl = readSplitUrl('https://example.com/forum/feed')
    const expected = 'https://root.invalid/forum/feed'

    expect(toStandInUrl(rootedUrl, 1)).toBe(expected)
  })

  it('should keep the query alone behind a base of the whole path', () => {
    const rootedUrl = readSplitUrl('https://example.com/forum/feed?tag=news')
    const expected = 'https://root.invalid?tag=news'

    expect(toStandInUrl(rootedUrl, 3)).toBe(expected)
  })

  it('should make the stand-in URL the last URL read', () => {
    const rootedUrl = readSplitUrl('https://example.com/forum/feed')
    const standInUrl = toStandInUrl(rootedUrl, 2)
    const tableUrl = readTableUrl(standInUrl)
    const expected: TableUrl = {
      url: new URL('https://root.invalid/feed'),
      hostname: 'root.invalid',
      path: '/feed',
      hostPath: 'root.invalid/feed',
      isSlashed: false,
    }

    expect(tableUrl).toEqual(expected)
  })
})

describe('toBaseOrigin', () => {
  it('should read the scheme, host and base behind a base length', () => {
    const rootedUrl = readSplitUrl('https://example.com/forum/blog/feed')
    const expected: ReadOrigin = {
      scheme: 'https',
      host: 'example.com',
      base: ['forum', 'blog'],
      writtenBase: ['forum', 'blog'],
    }

    expect(toBaseOrigin(rootedUrl, 3)).toEqual(expected)
  })

  it('should keep the port and the base as the URL spells it', () => {
    const rootedUrl = readSplitUrl('https://example.com:8443/caf%C3%A9/feed')
    const expected: ReadOrigin = {
      scheme: 'https',
      host: 'example.com:8443',
      base: ['café'],
      writtenBase: ['caf%C3%A9'],
    }

    expect(toBaseOrigin(rootedUrl, 2)).toEqual(expected)
  })

  it('should leave the empty segments of a run of slashes out of the base', () => {
    const rootedUrl = readSplitUrl('https://example.com/blog//forum/feed')
    const expected: ReadOrigin = {
      scheme: 'https',
      host: 'example.com',
      base: ['blog', 'forum'],
      writtenBase: ['blog', 'forum'],
    }

    expect(toBaseOrigin(rootedUrl, 4)).toEqual(expected)
  })

  it('should read no base behind the root base', () => {
    const rootedUrl = readSplitUrl('https://example.com/forum/feed')
    const expected: ReadOrigin = {
      scheme: 'https',
      host: 'example.com',
    }

    expect(toBaseOrigin(rootedUrl, 1)).toEqual(expected)
  })

  it('should return the origin made before for the same base length', () => {
    const rootedUrl = readSplitUrl('https://example.com/forum/feed')
    const origin = toBaseOrigin(rootedUrl, 2)

    expect(toBaseOrigin(rootedUrl, 2)).toBe(origin)
  })
})

describe('joinRegexes', () => {
  const regexes = [comRegex, orgRegex]

  it('should match what any of the patterns matches', () => {
    const regex = joinRegexes(regexes)

    expect(regex.test('example.com/news')).toBe(true)
    expect(regex.test('example.org/42')).toBe(true)
  })

  it('should not match what none of the patterns matches', () => {
    const regex = joinRegexes(regexes)

    expect(regex.test('example.org/news')).toBe(false)
  })

  it('should match in any case', () => {
    const regex = joinRegexes(regexes)

    expect(regex.test('EXAMPLE.com/news')).toBe(true)
  })

  it('should write each named capture as a plain group', () => {
    const regex = joinRegexes(regexes)
    const expected = '(?:^example\\.com\\/(?:[^/]+)$)|(?:^example\\.org\\/(?:\\d+)$)'

    expect(regex.source).toBe(expected)
  })

  it('should join a pattern repeated across rows once', () => {
    const value = [comRegex, comRepeatRegex]
    const regex = joinRegexes(value)
    const expected = '(?:^example\\.com\\/(?:[^/]+)$)'

    expect(regex.source).toBe(expected)
  })

  it('should match nothing for no patterns', () => {
    const regex = joinRegexes([])

    expect(regex.test('')).toBe(false)
  })
})
