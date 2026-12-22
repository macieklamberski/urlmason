import { describe, expect, it } from 'bun:test'
import type { ParsedPairs } from './pairs.js'
import { defineTable } from './tables.js'
import {
  type ListSplit,
  type ParsedTemplate,
  parseTemplate,
  type TemplateJobs,
  toAsciiHost,
} from './templates.js'
import type { UrlMap, UrlValues } from './types.js'

type ThrowCase = {
  value: string
  expected: string
}

type ReadCase = {
  main: string
  value: string
  expected: Record<string, string | Array<string>>
}

type UrlCase = {
  main: string
  value: string
}

type BuildCase = {
  main: string
  value: UrlValues
  expected: string
}

const exampleHostRegex = /^example\.com$/
const wordRegex = /^[\w-]+$/
const slashedWordRegex = /^[a-z/]+$/
const newsPathRegex = /^news\/.+$/

describe('parseTemplate', () => {
  const misplacedQueryTemplates: Array<ThrowCase> = [
    {
      value: 'https://example.com/feed{&page}',
      expected: 'Not a URL template: https://example.com/feed{&page}',
    },
    {
      value: 'https://example.com/feeds{/path*}{?path}',
      expected: 'Not a URL template: https://example.com/feeds{/path*}{?path}',
    },
  ]
  const misplacedReservedTemplates: Array<ThrowCase> = [
    {
      value: 'https://example.com/feed?url={+url}',
      expected:
        'The template https://example.com/feed?url={+url} writes {+url} outside its path, or beside a list or an open tail',
    },
    {
      value: 'https://example.com{/options*}-{+url}',
      expected:
        'The template https://example.com{/options*}-{+url} writes {+url} outside its path, or beside a list or an open tail',
    },
    {
      value: 'https://example.com/{+url}{/options*}',
      expected:
        'The template https://example.com/{+url}{/options*} writes {+url} outside its path, or beside a list or an open tail',
    },
    {
      value: 'https://example.com/{+url}{/tail*}',
      expected:
        'The template https://example.com/{+url}{/tail*} writes {+url} outside its path, or beside a list or an open tail',
    },
    {
      value: 'https://example.com{/sizes*}/x{/options*}/{+url}',
      expected:
        'The template https://example.com{/sizes*}/x{/options*}/{+url} writes {+url} outside its path, or beside a list or an open tail',
    },
  ]
  const refusedFragmentTemplates: Array<ThrowCase> = [
    {
      value: 'https://example.com/feed#',
      expected: 'Not a URL template: https://example.com/feed#',
    },
    {
      value: 'https://example.com/{#section}/feed',
      expected: 'Not a URL template: https://example.com/{#section}/feed',
    },
    {
      value: 'https://example.com/{name}#{+name}',
      expected: 'Not a URL template: https://example.com/{name}#{+name}',
    },
  ]
  const misplacedKeywordTemplates: Array<string> = [
    '{tail}://example.com/feed',
    'https://{tail}.example.com/feed',
    'https://example.com/{tail}/feed',
    'https://example.com/feed?page={tail}',
    'https://example.com/feed{?page,base}',
    'https://example.com/feed#{base}',
  ]
  const prefixedSchemeTemplates: Array<ThrowCase> = [
    {
      value: ' https://example.com/feed',
      expected: 'Not a URL template:  https://example.com/feed',
    },
    {
      value: 'xhttps://example.com/feed',
      expected: 'Not a URL template: xhttps://example.com/feed',
    },
  ]

  it('should read a list behind its slash', () => {
    const value = 'https://example.com/-{/labels*}/feed'
    const expected: Partial<ParsedTemplate> = {
      path: '/-{/labels*}/feed',
      names: ['labels*'],
      isOpen: false,
    }

    expect(parseTemplate(value)).toMatchObject(expected)
  })

  it('should read a scheme and a host in capitals in lowercase', () => {
    const value = 'HTTPS://{blog}-Books.Example.com/{id}'
    const expected: Partial<ParsedTemplate> = {
      scheme: 'https',
      host: '{blog}-books.example.com',
    }

    expect(parseTemplate(value)).toMatchObject(expected)
  })

  it('should read a scheme slot and a host of one placeholder of any name', () => {
    const value = '{Proto}://{site}/feed'
    const expected: Partial<ParsedTemplate> = {
      scheme: '{Proto}',
      jobs: {
        schemeName: 'Proto',
        hostName: 'site',
      },
    }

    expect(parseTemplate(value)).toMatchObject(expected)
  })

  it('should read the last label of a host of several as the tenant domain', () => {
    const value = 'https://{blog}.{tld}/feed'
    const expected: TemplateJobs = { parentName: 'tld' }

    expect(parseTemplate(value).jobs).toEqual(expected)
  })

  it('should read no job of a host that ends in fixed labels', () => {
    const value = 'https://{blog}.example.com/feed'
    const expected: TemplateJobs = {}

    expect(parseTemplate(value).jobs).toEqual(expected)
  })

  it('should read no job of a placeholder in front of fixed labels', () => {
    const value = 'https://www.{blog}.example.com/feed'
    const expected: TemplateJobs = {}

    expect(parseTemplate(value).jobs).toEqual(expected)
  })

  it('should read no job of a last label that holds fixed text beside its values', () => {
    const value = 'https://feeds.{site}-{region}/feed'
    const expected: TemplateJobs = {}

    expect(parseTemplate(value).jobs).toEqual(expected)
  })

  it('should read a value named host outside the host as a plain value', () => {
    const value = 'https://example.com/mirror/{host}'
    const expected: Partial<ParsedTemplate> = {
      jobs: {},
      names: ['host'],
    }

    expect(parseTemplate(value)).toMatchObject(expected)
  })

  it('should take the base right behind the host and the tail at the end of the path', () => {
    const value = '{scheme}://{site}{/base*}/feed{/tail*}'
    const throwing = () => parseTemplate(value)

    expect(throwing).not.toThrow()
  })

  it('should throw for a port in the host', () => {
    const value = 'https://example.com:8080/{id}'
    const expected =
      'The template https://example.com:8080/{id} writes a port or a user in its host, which no URL reads'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should read the open tail at the end of the path', () => {
    const value = 'https://example.com/{owner}{/tail*}'
    const expected: Partial<ParsedTemplate> = {
      path: '/{owner}',
      names: ['owner'],
      isOpen: true,
    }

    expect(parseTemplate(value)).toMatchObject(expected)
  })

  it('should read the query parameters the template sets', () => {
    const value = 'https://example.com/feed?alt=rss&id={id}&xml'
    const expected: ParsedPairs['params'] = [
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
      {
        name: 'xml',
        value: '',
        rawName: 'xml',
        rawValue: '',
        isFlag: true,
        isFilled: false,
      },
    ]
    const params = parseTemplate(value).pairs.query.params

    expect(params).toMatchObject(expected)
  })

  it('should read no parameter from an empty pair of the query', () => {
    const value = 'https://example.com/feed?alt=rss&&page=1'
    const expected = ['alt', 'page']
    const names = parseTemplate(value).pairs.query.params.map((param) => param.name)

    expect(names).toEqual(expected)
  })

  it.each(misplacedQueryTemplates)(
    'should throw for the misplaced query names of $value',
    ({ value, expected }) => {
      const throwing = () => parseTemplate(value)

      expect(throwing).toThrow(expected)
    },
  )

  it('should throw for a query that opens with a second question mark', () => {
    const value = 'https://example.com/items??id={id}'
    const expected = 'Not a URL template: https://example.com/items??id={id}'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for a value in the name of a pair with a value', () => {
    const value = 'https://example.com/items?{id}=1'
    const expected = 'Not a URL template: https://example.com/items?{id}=1'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should read an escaped brace pair in a fixed value as fixed text', () => {
    const value = 'https://example.com/search.pl?format=rss&q=su%3A%7BClero%7D'
    const expected: Partial<ParsedTemplate> = {
      names: [],
    }

    expect(parseTemplate(value)).toMatchObject(expected)
  })

  it('should read only the literal braces in a value as a placeholder', () => {
    const value = 'https://example.com/graphql?query=%7Buser(name:%22{name}%22)%7Bavatar%7D%7D'
    const expected: Partial<ParsedTemplate> = {
      names: ['name'],
    }

    expect(parseTemplate(value)).toMatchObject(expected)
  })

  it('should throw for a parameter the template names twice', () => {
    const value = 'https://example.com/search?types=page&types=post'
    const expected = 'Not a URL template: https://example.com/search?types=page&types=post'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should read the fragment pairs the template sets under the mark', () => {
    const value = 'https://example.com/feed#alt=rss&id={id}'
    const expected: ParsedPairs['params'] = [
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
    ]
    const params = parseTemplate(value, true).pairs.fragment?.params

    expect(params).toMatchObject(expected)
  })

  it('should read no parameter from an empty pair of the fragment pairs', () => {
    const value = 'https://example.com/feed#alt=rss&&page=1'
    const expected = ['alt', 'page']
    const names = parseTemplate(value, true).pairs.fragment?.params.map((param) => param.name)

    expect(names).toEqual(expected)
  })

  it('should read an escaped brace pair in a fixed fragment pair value as fixed text', () => {
    const value = 'https://example.com/search.pl#format=rss&q=su%3A%7BClero%7D'
    const expected: Partial<ParsedTemplate> = {
      names: [],
    }

    expect(parseTemplate(value, true)).toMatchObject(expected)
  })

  it('should read only the literal braces in a fragment pair value as a placeholder', () => {
    const value = 'https://example.com/graphql#query=%7Buser(name:%22{name}%22)%7Bavatar%7D%7D'
    const expected: Partial<ParsedTemplate> = {
      names: ['name'],
    }

    expect(parseTemplate(value, true)).toMatchObject(expected)
  })

  it('should throw for a fragment pair the template names twice', () => {
    const value = 'https://example.com/search#types=page&types=post'
    const expected = 'Not a URL template: https://example.com/search#types=page&types=post'
    const throwing = () => parseTemplate(value, true)

    expect(throwing).toThrow(expected)
  })

  it.each(misplacedReservedTemplates)(
    'should throw for the misplaced reserved value of $value',
    ({ value, expected }) => {
      const throwing = () => parseTemplate(value)

      expect(throwing).toThrow(expected)
    },
  )

  it('should throw for a reserved value a placeholder also reads', () => {
    const value = 'https://example.com/{url}/{+url}'
    const expected = 'Not a URL template: https://example.com/{url}/{+url}'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should read a reserved value that ends a template behind the base as the rest', () => {
    const value = '{scheme}://{host}{/base*}/proxy/{+url}'
    const expected = 'url'

    expect(parseTemplate(value).restName).toBe(expected)
  })

  it('should read a reserved value in front of fixed text as no rest', () => {
    const value = 'https://example.com/{+path}/feed.xml'

    expect(parseTemplate(value).restName).toBeUndefined()
  })

  it('should read a list right in front of a reserved value as sharing its segments', () => {
    const value = '{scheme}://{host}{/base*}/cdn{/options*}/{+source}'
    const expected: ListSplit = {
      list: 'options',
      reserved: 'source',
    }

    expect(parseTemplate(value).listSplit).toEqual(expected)
  })

  it('should read the base in front of a reserved value as sharing no segment', () => {
    const value = '{scheme}://{host}{/base*}/{+source}'

    expect(parseTemplate(value).listSplit).toBeUndefined()
  })

  it.each(refusedFragmentTemplates)(
    'should throw for the fragment of $value',
    ({ value, expected }) => {
      const throwing = () => parseTemplate(value)

      expect(throwing).toThrow(expected)
    },
  )

  it('should read the text behind a hash as the fragment', () => {
    const value = 'https://example.com/app?v={id}#!/video/{id}/{+rest}'
    const expected = '!/video/{id}/{rest}'

    expect(parseTemplate(value).fragment).toBe(expected)
  })

  it('should read a fragment expression as the whole fragment, a reserved value', () => {
    const value = 'https://example.com/{page}{?lang}{#section}'
    const expected: Array<string> = ['section']

    expect(parseTemplate(value).fragmentReservedNames).toEqual(expected)
  })

  it('should read a reserved value in front of a fragment as no rest', () => {
    const value = 'https://example.com/{+path}#top'

    expect(parseTemplate(value).restName).toBeUndefined()
  })

  it('should read a reserved value in front of a query as no rest', () => {
    const value = 'https://example.com/{+path}{?page}'

    expect(parseTemplate(value).restName).toBeUndefined()
  })

  it('should read a reserved value in front of fragment pairs as no rest', () => {
    const value = 'https://example.com/{+path}#t={t}{&end}'

    expect(parseTemplate(value, true).restName).toBeUndefined()
  })

  it('should throw for the old spelling of a passed query, naming the new one', () => {
    const value = 'https://example.com/search?{query}'
    const expected =
      'The template https://example.com/search?{query} writes ?{query}, which is spelled {?query*}'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should read the last query name with an asterisk as the passed query', () => {
    const value = 'https://example.com/search{?page,query*}'
    const expected: Partial<ParsedPairs> = {
      passedName: 'query',
      optionalNames: ['page'],
    }

    expect(parseTemplate(value).pairs.query).toMatchObject(expected)
  })

  it('should throw for a passed query whose name a placeholder also reads', () => {
    const value = 'https://example.com/{query}{?query*}'
    const expected = 'Not a URL template: https://example.com/{query}{?query*}'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for a brace outside a complete expression', () => {
    const value = 'https://example.com/{/id*'
    const expected =
      'The template https://example.com/{/id* writes a brace outside a complete expression'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for a template without a scheme', () => {
    const value = 'example.com/feed'
    const expected = 'Not a URL template: example.com/feed'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for two values with no fixed text between them', () => {
    const value = 'https://example.com/{first}{second}'
    const expected =
      'The template https://example.com/{first}{second} writes {first}{second}, two values with no fixed text between them, so the two are split by a guess'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for a host label with a value and text outside ASCII', () => {
    const value = 'https://{blog}-bücher.example/feed'
    const expected =
      'The template https://{blog}-bücher.example/feed writes a host label with a value and text outside ASCII, which no URL reads'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for a fixed dot segment', () => {
    const value = 'https://example.com/x/../{id}'
    const expected =
      'The template https://example.com/x/../{id} writes the segment .., which a URL parser resolves away'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for two lists with only a value between them', () => {
    const value = 'https://example.com{/a*}/{v}{/b*}'
    const expected =
      'The template https://example.com{/a*}/{v}{/b*} writes {/a*} and {/b*} with no fixed text between them, so the two are split by a guess'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it('should throw for a name every object holds', () => {
    const value = 'https://example.com/u/{constructor}'
    const expected =
      'The template https://example.com/u/{constructor} writes constructor, a name every object already holds'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it.each(misplacedKeywordTemplates)('should throw for a keyword in %s', (value) => {
    const expected = 'but base is only {/base*} right behind the host and tail only'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })

  it.each(prefixedSchemeTemplates)(
    'should throw for text in front of the scheme of $value',
    ({ value, expected }) => {
      const throwing = () => parseTemplate(value)

      expect(throwing).toThrow(expected)
    },
  )

  it('should read the fragment from the first hash', () => {
    const value = 'https://example.com/a#b#c'
    const expected = 'b#c'

    expect(parseTemplate(value).fragment).toBe(expected)
  })

  it('should throw for a base behind a fixed host', () => {
    const value = 'https://example.com{/base*}/feed.php'
    const expected =
      'The template https://example.com{/base*}/feed.php writes {/base*} behind a host other than one placeholder, where no URL reads it'
    const throwing = () => parseTemplate(value)

    expect(throwing).toThrow(expected)
  })
})

describe('toAsciiHost', () => {
  it('should write a host in lowercase', () => {
    const value = 'Feeds.Example.com'
    const expected = 'feeds.example.com'

    expect(toAsciiHost(value)).toBe(expected)
  })

  it('should write a label outside ASCII in punycode', () => {
    const value = 'bücher.example'
    const expected = 'xn--bcher-kva.example'

    expect(toAsciiHost(value)).toBe(expected)
  })

  it('should write a label of full-width digits as digits', () => {
    const value = '１２３.example'
    const expected = '123.example'

    expect(toAsciiHost(value)).toBe(expected)
  })

  it('should keep a label a parser maps to two labels as written', () => {
    const value = 'a．b.example'
    const expected = 'a．b.example'

    expect(toAsciiHost(value)).toBe(expected)
  })

  it('should keep a label no parser takes as written', () => {
    const value = 'é x.example'
    const expected = 'é x.example'

    expect(toAsciiHost(value)).toBe(expected)
  })

  it('should keep a label a parser ends at a backslash as written', () => {
    const value = 'bü\\cher.example'
    const expected = 'bü\\cher.example'

    expect(toAsciiHost(value)).toBe(expected)
  })

  it('should keep a placeholder as written and lowercase the text beside it', () => {
    const value = '{blogName}-Books.example.com'
    const expected = '{blogName}-books.example.com'

    expect(toAsciiHost(value)).toBe(expected)
  })
})

describe('defineTable', () => {
  const docs = defineTable([{ key: 'docs', main: 'https://example.com/docs{/path*}' }])

  describe('buildUrl', () => {
    const encodedBuildCases: Array<BuildCase> = [
      {
        main: 'https://example.com/p/{id}',
        value: { id: '😀' },
        expected: 'https://example.com/p/%F0%9F%98%80',
      },
      {
        main: 'https://example.com/p/{id}',
        value: { id: 'caf%c3%a9' },
        expected: 'https://example.com/p/caf%C3%A9',
      },
      {
        main: 'https://{host}',
        value: { host: 'example.com' },
        expected: 'https://example.com',
      },
      {
        main: 'https://example.com/page#!/vidéo/{id}',
        value: { id: '5' },
        expected: 'https://example.com/page#!/vid%C3%A9o/5',
      },
      {
        main: 'https://example.com/page?café{id}',
        value: { id: '5' },
        expected: 'https://example.com/page?caf%C3%A95',
      },
      {
        main: 'https://example.com/search?q=café-{term}',
        value: { term: '1' },
        expected: 'https://example.com/search?q=caf%C3%A9-1',
      },
      {
        main: 'https://example.com/feed{?query*}',
        value: { query: { 'a=b=c': '1' } },
        expected: 'https://example.com/feed?a%3Db%3Dc=1',
      },
      {
        main: 'https://example.com/go/{+url}',
        value: { url: 'feed?next=/../x' },
        expected: 'https://example.com/go/feed?next=/../x',
      },
    ]
    const strictBuildCases: Array<BuildCase> = [
      {
        main: 'https://example.com/feed{?query*}',
        value: { query: { 'a!b': 'x' } },
        expected: 'https://example.com/feed?a%21b=x',
      },
      {
        main: 'https://example.com/page?article{id}',
        value: { id: 'a!b' },
        expected: 'https://example.com/page?articlea%21b',
      },
    ]
    const feeds = defineTable([{ key: 'feed', main: 'https://{host}{/base*}/feed' }])

    it('should write a list as segments behind a slash', () => {
      const value = { path: ['guide', 'first steps'] }
      const expected = 'https://example.com/docs/guide/first%20steps'

      expect(docs.buildUrl('docs', value)).toBe(expected)
    })

    it('should read a string value of a list as segments joined by a slash', () => {
      const value = { path: 'guide//setup' }
      const expected = 'https://example.com/docs/guide/setup'

      expect(docs.buildUrl('docs', value)).toBe(expected)
    })

    it('should build the next row of the key for an empty list', () => {
      const table = defineTable([
        { key: 'docs', main: 'https://example.com/docs{/path*}' },
        { key: 'docs', main: 'https://example.com/docs/index' },
      ])
      const value = { path: [] }
      const expected = 'https://example.com/docs/index'

      expect(table.buildUrl('docs', value)).toBe(expected)
    })

    it('should build nothing for a missing value', () => {
      const value = {}

      expect(docs.buildUrl('docs', value)).toBeUndefined()
    })

    it('should write an empty base as nothing, its slash too', () => {
      const value = {
        host: 'example.com',
        base: [],
      }
      const expected = 'https://example.com/feed'

      expect(feeds.buildUrl('feed', value)).toBe(expected)
    })

    it('should write a missing base as an empty one', () => {
      const value = { host: 'example.com' }
      const expected = 'https://example.com/feed'

      expect(feeds.buildUrl('feed', value)).toBe(expected)
    })

    it('should write a base as segments behind a slash', () => {
      const value = {
        host: 'example.com',
        base: 'community/forum',
      }
      const expected = 'https://example.com/community/forum/feed'

      expect(feeds.buildUrl('feed', value)).toBe(expected)
    })

    it('should write the query in the template order with its values encoded', () => {
      const table = defineTable([
        { key: 'search', main: 'https://example.com/feed?q={query}&alt=rss' },
      ])
      const value = { query: 'news&weather' }
      const expected = 'https://example.com/feed?q=news%26weather&alt=rss'

      expect(table.buildUrl('search', value)).toBe(expected)
    })

    it('should escape a caret in fixed text of a path as a parser does', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/^rss/{name}.xml' }])
      const value = { name: 'devarf' }
      const expected = 'https://example.com/%5Erss/devarf.xml'

      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it('should build a URL in lowercase from a template in capitals', () => {
      const table = defineTable([{ key: 'feed', main: 'HTTPS://Example.com/{id}' }])
      const value = { id: '1' }
      const expected = 'https://example.com/1'

      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it('should build no URL for a host value a parser reads as an address', () => {
      const table = defineTable([{ key: 'shop', main: 'https://{host}/shop/{id}' }])
      const value = {
        host: '１２３４５',
        id: '1',
      }

      expect(table.buildUrl('shop', value)).toBeUndefined()
    })

    it('should write a host value in lowercase', () => {
      const table = defineTable([{ key: 'user', main: '{scheme}://{user}.example.com/feed' }])
      const value = {
        scheme: 'http',
        user: 'Alice',
      }
      const expected = 'http://alice.example.com/feed'

      expect(table.buildUrl('user', value)).toBe(expected)
    })

    it('should leave out an optional value of null', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed{?page}' }])
      const value = { page: null }
      const expected = 'https://example.com/feed'

      // @ts-expect-error: This is for testing purposes.
      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it('should leave out a name of a map that holds nothing', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search{?query*}' }])
      const value = {
        query: {
          tag: undefined,
          lang: 'en',
        },
      }
      const expected = 'https://example.com/search?lang=en'

      // @ts-expect-error: This is for testing purposes.
      expect(table.buildUrl('search', value)).toBe(expected)
    })

    it('should write a map without a prototype as a map', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search{?query*}' }])
      const value = { query: Object.assign(Object.create(null), { tag: 'news' }) }
      const expected = 'https://example.com/search?tag=news'

      expect(table.buildUrl('search', value)).toBe(expected)
    })

    it('should write the numbers of a list as their text', () => {
      const table = defineTable([{ key: 'items', main: 'https://example.com/items?ids={ids}' }])
      const value = { ids: [1, 2] }
      const expected = 'https://example.com/items?ids=1,2'

      // @ts-expect-error: This is for testing purposes.
      expect(table.buildUrl('items', value)).toBe(expected)
    })

    it('should leave out an item of a list that holds nothing', () => {
      const table = defineTable([{ key: 'items', main: 'https://example.com/items?ids={ids}' }])
      const value = { ids: ['1', null, '2'] }
      const expected = 'https://example.com/items?ids=1,2'

      // @ts-expect-error: This is for testing purposes.
      expect(table.buildUrl('items', value)).toBe(expected)
    })

    it.each(encodedBuildCases)('should build $expected', ({ main, value, expected }) => {
      const table = defineTable([{ key: 'feed', main }])

      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it.each(strictBuildCases)('should build $expected strictly', ({ main, value, expected }) => {
      const table = defineTable([{ key: 'feed', main }])

      expect(table.buildUrl('feed', value, { encoding: 'strict' })).toBe(expected)
    })

    it('should escape every semicolon of a value under the semicolon separator mark', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search?q={term}' }], {
        lenient: { semicolonSeparator: true },
      })
      const value = { term: 'a;b;c' }
      const expected = 'https://example.com/search?q=a%3Bb%3Bc'

      expect(table.buildUrl('search', value)).toBe(expected)
    })

    it('should build nothing for a host value that holds an at sign', () => {
      const table = defineTable([{ key: 'feed', main: 'https://{site}.example.com/feed' }])
      const value = { site: 'news@café' }

      expect(table.buildUrl('feed', value)).toBeUndefined()
    })

    it('should build the first row of the key for a reserved value that moves the path into a query', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://example.com/{+section}/{+page}',
          checks: { page: wordRegex },
        },
        { key: 'feed', main: 'https://example.org/feed' },
      ])
      const value = {
        section: 'news/local?sort=new',
        page: 'top',
      }

      const expected = 'https://example.com/news/local?sort=new/top'

      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it('should build the first row of the key for a reserved value that holds a dot segment', () => {
      const table = defineTable([
        { key: 'feed', main: 'https://example.com/go/{+path}', checks: { path: newsPathRegex } },
        { key: 'feed', main: 'https://example.org/feed' },
      ])
      const value = { path: 'news/../local' }

      const expected = 'https://example.com/go/news/../local'

      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it('should build the next row of the key for a scheme value that holds a URL', () => {
      const table = defineTable([
        { key: 'feed', main: '{scheme}://example.com/{+path}', checks: { path: wordRegex } },
        { key: 'feed', main: 'https://example.org/feed' },
      ])
      const value = {
        scheme: 'https://example.com/news?',
        path: 'feed',
      }

      const expected = 'https://example.org/feed'

      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it('should build the first row of the key for a passed name the template takes', () => {
      const table = defineTable(
        [
          {
            key: 'feed',
            main: 'https://example.com/feed?id={id}{&query*}',
            checks: { id: (_id, values) => values.query !== undefined },
          },
          { key: 'feed', main: 'https://example.org/feed' },
        ],
        { lenient: { valueCase: ['id'] } },
      )
      const value = {
        id: 'news',
        query: { id: 'NEWS' },
      }

      const expected = 'https://example.com/feed?id=news&id=NEWS'

      expect(table.buildUrl('feed', value)).toBe(expected)
    })
  })

  describe('readUrl', () => {
    const longLoneValueCases: Array<UrlCase> = [
      {
        main: 'https://example.com/go/{+url}',
        value: `https://example.com/go/https://example.org/${'a/'.repeat(600)}feed`,
      },
      {
        main: 'https://example.com/search?url={url}',
        value: `https://example.com/search?url=${'a'.repeat(1200)}`,
      },
      {
        main: 'https://example.com/page{#rest}',
        value: `https://example.com/page#${'a'.repeat(1200)}`,
      },
      {
        main: 'https://example.com/x/{c}/{a}-{b}',
        value: `https://example.com/x/${'c'.repeat(1200)}/1-2`,
      },
      {
        main: 'https://example.com/x/{a}-{b}/{c}',
        value: `https://example.com/x/1-2/${'c'.repeat(1200)}`,
      },
    ]
    const longWrittenCases: Array<UrlCase> = [
      {
        main: 'https://example.com/search?q={a}-{b}',
        value: `https://example.com/search?q=${'%C3%A9'.repeat(400)}-x`,
      },
      {
        main: 'https://example.com/page?{a}-{b}',
        value: `https://example.com/page?${'%C3%A9'.repeat(400)}-x`,
      },
      {
        main: 'https://example.com/x/{+a}/y/{b}',
        value: `https://example.com/x/${'%C3%A9'.repeat(400)}/y/b`,
      },
      {
        main: 'https://example.com/page#!/{+a}/x/{b}',
        value: `https://example.com/page#!/${'%C3%A9'.repeat(400)}/x/b`,
      },
    ]
    const splitReadCases: Array<ReadCase> = [
      {
        main: 'https://example.com/search?q=pre{term}',
        value: 'https://example.com/search?q=preprefix',
        expected: { term: 'prefix' },
      },
      {
        main: 'https://example.com/v{major}.{minor}',
        value: 'https://example.com/v1.2',
        expected: {
          major: '1',
          minor: '2',
        },
      },
      {
        main: 'https://example.com{/path*}/{year}-{month}.xml',
        value: 'https://example.com/news/local/2024-05.xml',
        expected: {
          path: ['news', 'local'],
          year: '2024',
          month: '05',
        },
      },
      {
        main: 'https://example.com/go/{+url}/{year}-{month}.xml',
        value: 'https://example.com/go/news/local/2024-05.xml',
        expected: {
          url: 'news/local',
          year: '2024',
          month: '05',
        },
      },
      {
        main: 'https://example.com/{year}-{month}+feed',
        value: 'https://example.com/2024-05+feed',
        expected: {
          year: '2024',
          month: '05',
        },
      },
    ]
    const unsplitReadCases: Array<UrlCase> = [
      {
        main: 'https://example.com/search?q=pre{term}',
        value: 'https://example.com/search?q=pre',
      },
      {
        main: 'https://example.com/v.{major}-{minor}',
        value: 'https://example.com/vX1-2',
      },
      {
        main: 'https://example.com/page#!/{+a}/x/{b}',
        value: `https://example.com/page#!/${'a'.repeat(600)}/x/${'b'.repeat(600)}`,
      },
    ]
    const decodedReadCases: Array<ReadCase> = [
      {
        main: 'https://example.com/search?q={term}',
        value: 'https://example.com/search?q=%2541',
        expected: { term: '%41' },
      },
      {
        main: 'https://example.com/p/{id}',
        value: 'https://example.com/p/a%252Fb',
        expected: { id: 'a%2Fb' },
      },
      {
        main: 'https://example.com/{+url}.rss',
        value: 'https://example.com/%F0%9F%98%80.rss',
        expected: { url: '%F0%9F%98%80' },
      },
      {
        main: 'https://example.com/{+url}A.rss',
        value: 'https://example.com/%EF%BF%BDA.rss',
        expected: { url: '%EF%BF%BD' },
      },
      {
        main: 'https://example.com/{+url}AB.rss',
        value: 'https://example.com/%E0%41%42.rss',
        expected: { url: '%E0' },
      },
      {
        main: 'https://example.com/page#!/video/{id}',
        value: 'https://example.com/page#!/video/100%25',
        expected: { id: '100%' },
      },
    ]
    const anyHost = { isAnyHost: true }
    const fiveValueSegments = defineTable(
      [{ key: 'feed', main: 'https://example.com/x/{a}-{b}-{c}-{d}-{e}.xml' }],
      { checks: { a: wordRegex, b: wordRegex, c: wordRegex, d: wordRegex, e: wordRegex } },
    )
    const baseFeeds = defineTable([{ key: 'feed', main: '{scheme}://{host}{/base*}/feed' }])

    it('should read a list into its segments', () => {
      const table = defineTable([{ key: 'labels', main: 'https://example.com/-{/labels*}/feed' }])
      const value = 'https://example.com/-/news/local%20news/feed'
      const expected: NonNullable<typeof match>['values'] = { labels: ['news', 'local news'] }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read nothing from a fragment value its pattern takes with a slash', () => {
      const table = defineTable([
        {
          key: 'clip',
          main: 'https://example.com/#{+r}/{a}-{b}',
          checks: { a: slashedWordRegex },
        },
      ])
      const value = 'https://example.com/#x/y/z-1'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read fixed text a parser escapes as exact', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/^rss/{name}#a`b' }])
      const value = 'https://example.com/%5Erss/devarf#a%60b'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read a host, a scheme and a query value', () => {
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed?id={id}' }])
      const value = 'http://example.org/feed?id=7'
      const expected: NonNullable<typeof match>['values'] = {
        scheme: 'http',
        host: 'example.org',
        id: '7',
      }
      const match = table.readUrl(value, anyHost)

      expect(match?.values).toEqual(expected)
    })

    it('should read nothing from a URL without a parameter the template sets', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed?alt=rss' }])
      const value = 'https://example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read a base into its segments', () => {
      const value = 'https://example.org/community/forum/feed'
      const expected: NonNullable<typeof match>['values'] = {
        scheme: 'https',
        host: 'example.org',
        base: ['community', 'forum'],
      }
      const match = baseFeeds.readUrl(value, anyHost)

      expect(match?.values).toEqual(expected)
    })

    it('should read an empty base as no value', () => {
      const value = 'https://example.org/feed'
      const expected: NonNullable<typeof match>['values'] = {
        scheme: 'https',
        host: 'example.org',
      }
      const match = baseFeeds.readUrl(value, anyHost)

      expect(match?.values).toEqual(expected)
    })

    it('should read nothing from a URL with an empty list', () => {
      const value = 'https://example.com/docs'

      expect(docs.readUrl(value)).toBeUndefined()
    })

    it.each(longLoneValueCases)(
      'should read a lone value past 1,000 characters of $main',
      ({ main, value }) => {
        const table = defineTable([{ key: 'feed', main }])
        const expected = 'feed'
        const match = table.readUrl(value)

        expect(match?.key).toBe(expected)
      },
    )

    it.each(longWrittenCases)(
      'should read escapes past 1,000 characters of $main as written',
      ({ main, value }) => {
        const table = defineTable([{ key: 'feed', main }])
        const match = table.readUrl(value)

        expect(match?.isExactMatch).toBe(true)
      },
    )

    it('should keep the query of a URL out of a reserved value in front of a fixed query', () => {
      const table = defineTable([{ key: 'proxy', main: 'https://example.com/p/{+url}?x=1' }])
      const value = 'https://example.com/p/a?x=1&y=2'
      const expected: NonNullable<typeof match>['values'] = { url: 'a' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it.each(decodedReadCases)('should read $value decoded once', ({ main, value, expected }) => {
      const table = defineTable([{ key: 'feed', main }])
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it.each(splitReadCases)(
      'should read $value as $main splits it',
      ({ main, value, expected }) => {
        const table = defineTable([{ key: 'feed', main }])
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )

    it('should read a reserved value behind fixed text in another case under the fixed case mark', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/proxy/{+url}' }], {
        lenient: { textCase: true },
      })
      const value = 'https://example.com/PROXY/https://example.org/feed'
      const expected: NonNullable<typeof match>['values'] = { url: 'https://example.org/feed' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it.each(unsplitReadCases)('should read nothing from a URL $main refuses', ({ main, value }) => {
      const table = defineTable([{ key: 'feed', main }])

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read a fixed escape behind two values as written', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/{a}/{b}/café' }])
      const value = 'https://example.com/1/2/caf%C3%A9'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read a fixed escape in lowercase hex as written', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/{id}/café' }])
      const value = 'https://example.com/5/caf%c3%a9'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read a lone query value past 9,000 characters as written', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search?url={url}' }])
      const value = `https://example.com/search?url=${'a'.repeat(9100)}`
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read the root of a site with no path as written', () => {
      const table = defineTable([{ key: 'site', main: 'https://{host}' }], {
        hosts: { exact: [exampleHostRegex] },
      })
      const value = 'https://example.com/'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should refuse a segment of five values that lacks its ending', () => {
      const value = `https://example.com/x/${'x-'.repeat(200)}x.xm`

      expect(fiveValueSegments.readUrl(value)).toBeUndefined()
    })

    it('should read a segment of five values with its ending escaped', () => {
      const value = `https://example.com/x/${'x-'.repeat(200)}x.%78ml`
      const match = fiveValueSegments.readUrl(value)

      expect(match?.key).toBe('feed')
    })

    it('should read nothing from a run of slashes in a fragment', () => {
      const table = defineTable([{ key: 'clip', main: 'https://example.com/page#t/{time}' }])
      const value = 'https://example.com/page#t//30'

      expect(table.readUrl(value)).toBeUndefined()
    })

    describe('typed values', () => {
      const table = defineTable([
        { key: 'docs', main: 'https://example.com/docs{/path*}' },
        { key: 'search', main: 'https://example.com/search{?q}' },
        { key: 'feed', main: 'https://example.com/feed?alt=rss{&page,limit}' },
        { key: 'repo', main: 'https://example.com/{owner}{/tail*}' },
        { key: 'proxy', main: 'https://proxy.example.com/{+url}' },
        { key: 'guide', main: 'https://guide.example.com/{page}{#section}' },
        { key: 'find', main: 'https://find.example.com/{?q,query*}' },
      ])

      it('should type a list as its segments', () => {
        const value = 'https://example.com/docs/guide/setup'
        const expected: Array<string> = ['guide', 'setup']
        const match = table.readUrl(value)
        const path: Array<string> | undefined =
          match?.key === 'docs' ? match.values.path : undefined

        expect(path).toEqual(expected)
      })

      it('should type a reserved value as a string under its name', () => {
        const value = 'https://proxy.example.com/https://example.org/feed'
        const expected = 'https://example.org/feed'
        const match = table.readUrl(value)
        const url: string | undefined = match?.key === 'proxy' ? match.values.url : undefined

        expect(url).toBe(expected)
      })

      it('should type a passed query as a map that may be absent', () => {
        const value = 'https://find.example.com/?q=feeds&tag=a&tag=b'
        const expected: UrlMap = { tag: ['a', 'b'] }
        const match = table.readUrl(value)
        const query: UrlMap | undefined = match?.key === 'find' ? match.values.query : undefined

        expect(query).toEqual(expected)
      })

      it('should type the whole fragment as a string under its name', () => {
        const value = 'https://guide.example.com/setup#install'
        const expected = 'install'
        const match = table.readUrl(value)
        const section: string | undefined =
          match?.key === 'guide' ? match.values.section : undefined

        expect(section).toBe(expected)
      })

      it('should leave the open tail out of the values', () => {
        const value = 'https://example.com/alice/repo/issues'
        const expected: NonNullable<typeof match>['values'] = { owner: 'alice' }
        const match = table.readUrl(value)
        // @ts-expect-error: The open tail is no value.
        const tail = match?.key === 'repo' ? match.values.tail : undefined

        expect(match?.values).toEqual(expected)
        expect(tail).toBeUndefined()
      })

      it('should type a query name as a value that may be absent', () => {
        const value = 'https://example.com/search'
        const match = table.readUrl(value)
        const values = match?.key === 'search' ? match.values : undefined
        const expected: typeof values = {}

        expect(values).toEqual(expected)
      })

      it('should type each name of a query list as its own value', () => {
        const value = 'https://example.com/feed?alt=rss&page=2'
        const match = table.readUrl(value)
        const values = match?.key === 'feed' ? match.values : undefined
        const expected: typeof values = { page: '2' }

        expect(values).toEqual(expected)
      })
    })
  })
})
