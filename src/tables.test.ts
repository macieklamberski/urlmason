// biome-ignore-all lint/suspicious/noMisplacedAssertion: itBoth runs each test it takes in it().
import { describe, expect, it } from 'bun:test'
import { endsWithAnyOf, isAnyOf, isLocale, isPlainObject, parseUrl } from 'trousse'
import { findHiddenRows } from './tables.js'
import type {
  UrlBuildOptions,
  UrlHiddenRow,
  UrlHosts,
  UrlLenient,
  UrlMainOptions,
  UrlMatch,
  UrlRawValues,
  UrlReadOptions,
  UrlRow,
  UrlTable,
  UrlTableOptions,
  UrlValue,
  UrlValues,
  UrlWriteOptions,
} from './types.js'
import { defineTable, isFragmentPart, itBoth } from './utils/parts.testing.js'

type PlayerRow = UrlRow & { ratio?: string }

const regionLocaleRegex = /^[a-z]{2}-[A-Z]{2}$/
const digitsRegex = /^\d+$/
const nodeIdRegex = /^\d+:\d+$/
const hexRegex = /^[0-9a-f]+$/i
const exampleHostRegex = /^example\.(?:com|org)$/
const exampleSuffixRegex = /^example\.(?:de|fr)$/
const currencyCodeRegex = /^[A-Z]{3}$/
const pairedNameRegex = /^[A-Z][a-z]\+[A-Z][a-z]+$/
const globalDigitsRegex = /^\d+$/g
const unanchoredDigitsRegex = /\d+$/
const doubledDigitRegex = /^(\d)\1$/
const lettersAndPipesRegex = /^[a-z|]+$/
const hyphenFreeRegex = /^[^-]+$/
const caseFreeLettersRegex = /^[a-z]+$/i
const caseFreeDigitsRegex = /^\d+$/i
const lowercaseWordsRegex = /^[a-z ]+$/
const hostLabelRegex = /^[a-z0-9-]+$/
const formatRegex = /^(?:rss|atom)$/
const wordRegex = /^[\w-]+$/
const lettersRegex = /^[a-z]+$/
const nonEmptyRegex = /^.+$/
const exampleSubdomainRegex = /^.+\.example\.com$/
const capitalExampleComRegex = /Example\.com/i
const capitalExampleOrgRegex = /Example\.org/i
const blogHostRegex = /^blog\.example\.com$/
const apexHostRegex = /^example\.com$/
const letterHostRegex = /^\p{L}+\.example$/u
const letterSetHostRegex = /^[\p{L}--[x]]+\.example$/v
const doubledLetterHostRegex = /^(a)\1\.example$/

type HostCase = {
  main: string
  options: UrlTableOptions
  value: string
}

type HostReadCase = HostCase & {
  expected: Record<string, string>
}

const groupThenAlternativeRegex = /^(?:a)\.example\.com$|^c\.example\.com$/
const anchorInGroupRegex = /^(?:blog$|feeds)\.example\.com$/
const pipeInClassRegex = /^[$|a]$|^b$/
const escapedDollarRegex = /^example\.com\$/
const escapedDollarDigitsRegex = /^\d+\$/
const escapedDollarAlternativeRegex = /^x\$|^\d+$/
const escapedDollarHostRegex = /^a\.org\$|^example\.com$/
const videoIdRegex = /^[\w-]{11}$/

const checkedFormats = defineTable(
  [{ key: 'feed', main: 'https://example.com/feed?format={format}' }],
  { checks: { format: /^(?:rss|atom)$/ }, lenient: { valueCase: ['format'] } },
)

const alternativeChecked = defineTable(
  [{ key: 'post', main: 'https://example.com/posts/{id}-{slug}' }],
  { checks: { id: /^\d+$|^latest$/ } },
)

const mirrored = defineTable([{ key: 'entry', main: 'https://{host}/feed/{id}' }], {
  hosts: { exact: [/(?<x>www2\.)?example\.com/] },
})

const mirroredMarked = defineTable([{ key: 'entry', main: 'https://{host}/feed/{id}' }], {
  hosts: { exact: [/(?<x>www2\.)?example\.com/] },
  lenient: { valueCase: ['id'] },
})

const mirroredQuery = defineTable([{ key: 'entry', main: 'https://{host}/feed?id={id}' }], {
  hosts: { exact: [/(?<mirror>www2\.)?example\.com/] },
})

const slashTwins = defineTable(
  [
    { key: 'post', main: 'https://example.com/p{id}', checks: { id: /^1\d*$/ } },
    { key: 'page', main: 'https://example.com/p{id}/' },
  ],
  { lenient: { trailingSlash: true } },
)

const casedNames = defineTable([{ key: 'page', main: 'https://example.com/{name}-{id}.xml' }], {
  checks: { name: /^[a-z]+$/i, id: /^\d+$/ },
})

const looseChecks = defineTable([{ key: 'item', main: 'https://example.com/items/{id}.xml' }], {
  checks: { id: /^\d+|x$/ },
})

const lineChecks = defineTable([{ key: 'item', main: 'https://example.com/item?id={id}' }], {
  checks: { id: /^\d+$/m },
})

const sourceRegex = /^https?:\/\/\S+$/
const versionRegex = /^[\d.]+$/
const unspacedRegex = /^\S+$/
const optionsRegex = /^[a-z]+=\w+(?:\/[a-z]+=\w+)*$/
const pathPairRegex = /^[\w-]+\/[\w-]+$/

const subdomainRegex = /^example\.(?:de|fr)$/

const tailCheckedPages = defineTable([
  {
    key: 'issue',
    main: 'https://example.com/issues/{id}{/tail*}',
    checks: { tail: /^(?:comments\/5|café)$/ },
  },
])

const sevenCharactersRegex = /^.{7}$/
const yearRegex = /^\d{4}$/
const dateRegex = /^\d{4}(?:\/\d{2}){0,2}$/
const uploadsListRegex = /^UULF/
const upperApexHostRegex = /^EXAMPLE\.com$/i
const casedApexHostRegex = /^EXAMPLE\.com$/
const upperLocalHostRegex = /^LOCALHOST$/i
const uppercaseCodeRegex = /^[A-Z]{2}$/
const caseFreeSlugRegex = /^[a-z]+-[a-z]+$/i
const twoWordsRegex = /^[a-z]+-[a-z]+$/
const hyphenatedLettersRegex = /^[a-z-]+$/
const upperCodeRegex = /^[A-Z0-9-]+$/
const filePathRegex = /^[a-z/]+$/
const letterRegex = /^[a-z]$/
const languageRegex = /^[a-z]{2}$/
const caseFreeLanguageRegex = /^[a-z]{2}$/i
const localHostRegex = /^localhost$/
const caseFreeLocalHostRegex = /^localhost$/i
const numberedNodeRegex = /^node\d+$/
const escapedCapitalHostRegex = /^\x41[.]example$/
const subtractedLetterHostRegex = /^[[a-z]--[x]]+\.example$/v
const segmentsRegex = /^[\w.=-]+(?:\/[\w.=-]+)*$/

type KeyedTable = {
  key: string
  readUrl: (url: string) => { key: string; values: UrlValues } | undefined
  buildUrl: (values: UrlValues, options?: UrlWriteOptions) => string | undefined
  getMainUrl: (url: string, options?: UrlWriteOptions) => string | undefined
}

type ReadValues<Table extends { readUrl: (url: string) => { values: unknown } | undefined }> =
  NonNullable<ReturnType<Table['readUrl']>>['values']

describe('defineTable', () => {
  describe('with a reserved value a URL writes escaped', () => {
    const reserved = defineTable([
      { key: 'path', main: 'https://example.com/r/{+value}/feed' },
      { key: 'fragment', main: 'https://example.com/f{#value}' },
    ])

    it('should build a pretty path value with a space escaped', () => {
      const value = { value: 'a b' }
      const expected = 'https://example.com/r/a%20b/feed'

      expect(reserved.buildUrl('path', value)).toBe(expected)
    })

    it('should build a pretty fragment value with a quote escaped', () => {
      const value = { value: 'a"b' }
      const expected = 'https://example.com/f#a%22b'

      expect(reserved.buildUrl('fragment', value)).toBe(expected)
    })

    it('should build a value given as the URL writes it', () => {
      const value = { value: 'a%20b' }
      const expected = 'https://example.com/r/a%20b/feed'

      expect(reserved.buildUrl('path', value)).toBe(expected)
    })

    it('should build a decoded value from its raw value', () => {
      const value = { value: 'Win 64/Release' }
      const rawValues = { value: 'Win%2064/Release' }
      const expected = 'https://example.com/r/Win%2064/Release/feed'

      expect(reserved.buildUrl('path', value, { rawValues })).toBe(expected)
    })

    it('should build the value itself where its raw value decodes to it in another case', () => {
      const value = { value: 'win 64' }
      const rawValues = { value: 'Win%2064' }
      const expected = 'https://example.com/r/win%2064/feed'

      expect(reserved.buildUrl('path', value, { rawValues })).toBe(expected)
    })

    it('should build a strict value with a space as RFC 6570 does', () => {
      const value = { value: 'a b' }
      const expected = 'https://example.com/r/a%20b/feed'

      expect(reserved.buildUrl('path', value, { encoding: 'strict' })).toBe(expected)
    })

    it('should build a strict value with a pipe as RFC 6570 does', () => {
      const value = { value: 'a|b' }
      const expected = 'https://example.com/r/a%7Cb/feed'

      expect(reserved.buildUrl('path', value, { encoding: 'strict' })).toBe(expected)
    })

    it('should build a pretty value as its raw value writes it', () => {
      const value = { value: 'a+b' }
      const rawValues = { value: 'a%2Bb' }
      const expected = 'https://example.com/r/a%2Bb/feed'

      expect(reserved.buildUrl('path', value, { rawValues })).toBe(expected)
    })

    it('should build a strict value as RFC 6570 does whatever its raw value writes', () => {
      const value = { value: 'a+b' }
      const rawValues = { value: 'a%2Bb' }
      const expected = 'https://example.com/r/a+b/feed'

      expect(reserved.buildUrl('path', value, { rawValues, encoding: 'strict' })).toBe(expected)
    })

    it('should build the value itself where its raw value decodes to another', () => {
      const value = { value: 'feeds' }
      const rawValues = { value: 'news' }
      const expected = 'https://example.com/r/feeds/feed'

      expect(reserved.buildUrl('path', value, { rawValues })).toBe(expected)
    })
  })

  describe('with a query value built from its raw value', () => {
    const queries = defineTable([
      { key: 'query', main: 'https://example.com/v/?id={value}{&page}' },
    ])

    itBoth('should build a value holding a percent sign as its raw value writes it', () => {
      const value = { value: '58/07%95' }
      const rawValues = { value: '58%2F07%2595' }
      const expected = 'https://example.com/v/?id=58/07%2595'

      expect(queries.buildUrl('query', value, { rawValues })).toBe(expected)
    })

    itBoth(
      'should build an optional value holding a percent sign as its raw value writes it',
      () => {
        const value = {
          value: 'a',
          page: 'b%95',
        }
        const rawValues = {
          value: 'a',
          page: 'b%2595',
        }
        const expected = 'https://example.com/v/?id=a&page=b%2595'

        expect(queries.buildUrl('query', value, { rawValues })).toBe(expected)
      },
    )

    itBoth('should build from a read the URL its main URL writes', () => {
      const value = 'https://example.com/v/?id=58%2F07%2595&page=b%2595'
      const read = queries.readUrl(value)
      const built = queries.buildUrl('query', read?.values ?? {}, { rawValues: read?.rawValues })
      const expected = 'https://example.com/v/?id=58/07%2595&page=b%2595'

      expect(built).toBe(expected)
      expect(queries.getMainUrl(value)).toBe(expected)
    })

    itBoth('should build the value itself where its raw value decodes to another', () => {
      const value = { value: 'a%95' }
      const rawValues = { value: 'b%2595' }
      const expected = 'https://example.com/v/?id=a%95'

      expect(queries.buildUrl('query', value, { rawValues })).toBe(expected)
    })
  })

  it('should throw for a value case mark of a reserved value', () => {
    const value = [{ key: 'raw', main: 'https://example.com/raw/{+path}/feed.xml' }]
    const throwing = () => defineTable(value, { lenient: { valueCase: ['path'] } })

    expect(throwing).toThrow(
      'The valueCase mark names path, a value a template reads as written with {+path} or {#path}',
    )
  })

  const strict: UrlWriteOptions = { encoding: 'strict' }
  const anyHostOptions: UrlReadOptions = { isAnyHost: true }
  const tenantDomains: UrlTableOptions = { hosts: { tenant: ['example.com'] } }

  const playerRows: Array<PlayerRow> = [
    {
      key: 'video',
      main: 'https://www.example.com/embed/{videoId}',
      aliases: ['https://example.net/{videoId}', 'https://www.example.com/player?video={videoId}'],
      ratio: '16/9',
    },
    { key: 'playlist', main: 'https://www.example.com/embed/playlist/{playlistId}' },
    { key: 'docs', main: 'https://www.example.com/{locale}/docs{/path*}' },
    { key: 'blog', main: 'https://{username}.example.org/feed' },
    { key: 'search', main: 'https://www.example.com/search?q={query}' },
  ]

  const players = defineTable(playerRows, {
    hosts: { tenant: ['example.org'] },
    checks: { locale: isLocale },
  })

  const sharedMains = defineTable(
    [
      { key: 'episode', main: 'https://{show}.example.com/{n}-{slug}' },
      {
        key: 'episodeEmbed',
        main: 'https://{show}.example.com/{n}-{slug}',
        aliases: ['https://{show}.example.com/{n}-{slug}/embed'],
      },
    ],
    { hosts: { tenant: ['example.com'] } },
  )

  const keyMains = defineTable(
    [
      { key: 'other', main: 'https://embed.example.com/gb/podcast/{gbId}' },
      {
        key: 'podcast',
        main: 'https://embed.example.com/{locale}/podcast/{id}',
        aliases: ['https://example.com/{locale}/podcast/id{id}'],
      },
      {
        key: 'podcast',
        main: 'https://embed.example.com/us/podcast/{id}',
        aliases: ['https://example.com/podcast/id{id}'],
      },
    ],
    { checks: { id: digitsRegex, gbId: digitsRegex } },
  )

  const nodes = defineTable(
    [
      { key: 'node', main: 'https://example.com/n/{node-id}' },
      {
        key: 'file',
        main: 'https://example.com/file/{key}{?node-id}',
        aliases: ['https://example.com/embed?url=https://example.com/file/{key}?node-id={node-id}'],
      },
    ],
    { checks: { 'node-id': nodeIdRegex } },
  )

  const spellings = defineTable([
    {
      key: 'posts',
      main: 'https://feeds.example.com/{username}/rss20.xml',
      aliases: [
        'https://example.com/{username}/rss20.xml',
        'http://example.com/{username}/rss.xml',
      ],
    },
    {
      key: 'blog',
      main: 'https://{blog}.example.org/feeds/posts/default',
      aliases: [
        'https://{blog}.example.org/atom.xml',
        'https://www.example.net/feeds/{blogId}/posts/default',
      ],
    },
    {
      key: 'blog-rss',
      main: 'https://{blog}.example.org/feeds/posts/default?alt=rss',
      aliases: ['https://{blog}.example.org/rss.xml'],
    },
    {
      key: 'tag',
      main: 'https://feeds.example.com/tags.rss?tag={tag}',
      aliases: ['https://example.com/tags.rss?tag={tag}', 'https://example.com/tag/{tag}/rss.xml'],
    },
    {
      key: 'legacy',
      main: 'http://legacy.example.com/feed.xml',
      aliases: ['https://new.example.com/feed'],
    },
    {
      key: 'topic',
      main: 'https://feeds.example.com/topic/{topic}',
      aliases: [
        'https://example.com/topics.rss?topic={topic}',
        'https://example.com/t/{topic}.rss',
      ],
    },
    {
      key: 'user',
      main: 'https://feeds.example.com/user.xml?q=by:{username} sort:time',
      aliases: ['https://example.com/user.xml?q=by:{username}'],
    },
    {
      key: 'issue',
      main: 'https://feeds.example.com/issue/{issue}.xml',
      aliases: ['https://example.com/si/{issue}/{issue}.xml'],
    },
    {
      key: 'format',
      main: 'https://feeds.example.com/posts?alt=rss',
      aliases: ['https://example.com/old?alt=rss'],
    },
    {
      key: 'flagged',
      main: 'https://feeds.example.com/list.rss',
      aliases: ['https://example.com/list.php?xml'],
    },
  ])

  const rooted = defineTable(
    [
      {
        key: 'site',
        main: '{scheme}://{host}{/base*}/feed.xml',
        aliases: ['{scheme}://{host}{/base*}/rss.xml'],
      },
    ],
    {
      hosts: { tenant: ['example.net'] },
    },
  )

  const wwwTenants = defineTable(
    [
      { key: 'site', main: 'https://example.org/rss', aliases: ['https://example.org/rss.atom'] },
      { key: 'blog', main: '{scheme}://{host}/rss' },
    ],
    { hosts: { tenant: ['example.org'] }, isWwwTenant: true },
  )

  const hosted = defineTable(
    [{ key: 'site', main: '{scheme}://{host}/feed.xml', aliases: ['{scheme}://{host}/rss.xml'] }],
    { hosts: { tenant: ['example.net'] } },
  )

  const paged = defineTable([
    {
      key: 'posts',
      main: 'https://feeds.example.com/posts.xml{?max-results,start-index}',
      aliases: ['https://example.com/posts.xml{?max-results,start-index}'],
    },
    {
      key: 'search',
      main: 'https://feeds.example.com/search.xml?q={query}{&max-results,start-index}',
      aliases: ['https://example.com/search.xml?q={query}{&max-results,start-index}'],
    },
  ])

  const formats = defineTable([
    { key: 'posts', main: 'https://example.com/feed{?max-results}' },
    {
      key: 'posts',
      main: 'https://example.com/feed?alt=rss{&max-results}',
      aliases: ['https://example.com/rss.xml{?max-results}'],
    },
  ])

  const unsorted = defineTable([
    {
      key: 'search',
      main: 'https://example.com/feed?type=RSS&q={query}',
      aliases: ['https://old.example.com/feed?type=RSS&q={query}'],
    },
    { key: 'site', main: '{scheme}://{host}{/base*}/index.php?type=rss&format=feed' },
  ])

  const routes = defineTable([
    { key: 'posts', main: 'https://example.com/feed', aliases: ['https://example.com/rss'] },
    { key: 'comments', main: 'https://example.com/feed?type=comments' },
    { key: 'list', main: 'https://example.com/list?sort=new' },
    { key: 'list', main: 'https://example.com/list?sort={sort}' },
  ])

  const sections = defineTable([
    { key: 'posts', main: 'https://example.com/news/feed' },
    { key: 'comments', main: 'https://example.com/{section}/feed?type=comments' },
  ])

  const wwwRoutes = defineTable([
    { key: 'posts', main: 'https://www.example.com/feed' },
    { key: 'comments', main: 'https://example.com/feed?type=comments' },
  ])

  const keptFormats = defineTable([
    { key: 'posts', main: 'https://example.com/feed{?alt}' },
    { key: 'posts', main: 'https://example.com/feed?alt=rss' },
  ])

  const bare = defineTable(
    [
      {
        key: 'feed',
        main: '{scheme}://feeds.example.com/{name}',
        aliases: ['{scheme}://old.example.com/{name}'],
      },
    ],
    { isQueryKept: false },
  )

  const flaggedMain = defineTable([
    {
      key: 'list',
      main: 'https://feeds.example.com/list.php?xml',
      aliases: ['https://example.com/list.rss'],
    },
  ])

  const moved = defineTable([
    {
      key: 'item',
      main: 'https://example.com/items?id={id}',
      aliases: ['https://example.com/item/{id}'],
    },
  ])

  const marked = defineTable(
    [
      { key: 'search', main: 'https://feeds.example.com/search.rss?q={query}' },
      {
        key: 'posts',
        main: 'https://feeds.example.com/{name}',
        aliases: ['https://example.com/{name}/feed/', 'https://example.com/feed.php?name={name}'],
      },
    ],
    { lenient: { valueCase: ['name', 'query'] } },
  )

  const localized = defineTable(
    [
      {
        key: 'posts',
        main: 'https://example.com/{locale}/feed',
        aliases: ['https://example.com/feed.php?l={locale}'],
      },
      { key: 'tag', main: 'https://example.com/tags/{tag}/feed' },
    ],
    {
      lenient: { valueCase: ['locale', 'tag'] },
      checks: {
        locale: (value) => regionLocaleRegex.test(value),
        tag: (value) => !value.includes('%'),
      },
    },
  )

  const listed = defineTable([{ key: 'list', main: 'https://example.com/lists/{user}/{list}' }], {
    lenient: { valueCase: ['user'] },
  })

  const ampersands = defineTable(
    [{ key: 'agenda', main: 'https://example.com/Feed.ashx?M=LD&ID={id}&GUID={guid}' }],
    { lenient: { ampersandEntity: true } },
  )

  const unmarkedAmpersands = defineTable([
    { key: 'agenda', main: 'https://example.com/Feed.ashx?M=LD&ID={id}&GUID={guid}' },
  ])

  const ampersandRoutes = defineTable(
    [
      { key: 'posts', main: 'https://example.com/feed{?page}' },
      { key: 'comments', main: 'https://example.com/feed?type=comments{&page}' },
    ],
    { lenient: { ampersandEntity: true } },
  )

  const ampersandPairs = defineTable(
    [
      { key: 'two', main: 'https://example.com/feed?a={a}&b={b}' },
      { key: 'one', main: 'https://example.com/feed?a={a}' },
    ],
    { lenient: { ampersandEntity: true } },
  )

  const ampersandTags = defineTable(
    [
      { key: 'posts', main: 'https://example.com/feed' },
      { key: 'comments', main: 'https://example.com/feed?type=comments' },
      { key: 'tag', main: 'https://example.com/feed?tag={tag}&type=posts' },
    ],
    { lenient: { ampersandEntity: true } },
  )

  const ampersandItems = defineTable(
    [
      { key: 'item', main: 'https://example.com/list?id={id}' },
      { key: 'list', main: 'https://example.com/list' },
    ],
    {
      checks: { id: (value) => digitsRegex.test(value) },
      lenient: { ampersandEntity: true },
    },
  )
  const movedBoards = defineTable([
    {
      key: 'plain',
      main: 'https://example.com/plain/{board}_by_{user}',
      aliases: ['https://example.com/plain/{board}/{user}'],
    },
  ])

  const tenantBlogs = defineTable([
    {
      key: 'blog',
      main: 'https://{user}.example.com/feed',
      aliases: ['https://example.com/blogs/{user}/feed'],
    },
  ])

  const ampersandAlias = defineTable(
    [
      {
        key: 'feed',
        main: 'https://example.com/feed.rss?a={a}',
        aliases: ['https://example.com/old.rss?a={a}'],
      },
    ],
    { lenient: { ampersandEntity: true } },
  )

  const escapedName = defineTable([
    {
      key: 'item',
      main: 'https://example.com/items?item%20id={id}',
      aliases: ['https://old.example.com/item/{id}'],
    },
  ])

  const semicolons = defineTable(
    [
      {
        key: 'story',
        main: 'https://example.com/story.php?storyId={id}&ft={format}',
        aliases: ['https://old.example.com/story?id={id}&ft={format}'],
      },
      { key: 'share', main: 'https://example.com/share{?url,title}' },
    ],
    { lenient: { semicolonSeparator: true } },
  )

  const escapedSemicolons = defineTable(
    [{ key: 'board', main: 'https://example.com/index.php?action=.xml%3Btype=rss2&board={board}' }],
    { lenient: { semicolonSeparator: true } },
  )

  const equalsName = defineTable([
    { key: 'board', main: 'https://example.com/index.php?a%3Db=1&board={board}' },
  ])

  const ampersandFlags = defineTable(
    [{ key: 'thread', main: 'https://example.com/showthread.php?a=1&{id}-{slug}' }],
    { lenient: { ampersandEntity: true } },
  )

  const unmarkedSemicolons = defineTable([
    { key: 'story', main: 'https://example.com/story.php?storyId={id}&ft={format}' },
  ])

  const pipeEscapes = defineTable(
    [
      { key: 'raw', main: 'https://example.com/p/{+path}/feed' },
      { key: 'clip', main: 'https://example.com/clip{#clip}' },
      { key: 'proxy', main: 'https://example.com/proxy/{+url}' },
      { key: 'route', main: 'https://example.com/r/{+from}/to/{+to}' },
    ],
    { lenient: { pipeEscape: true } },
  )

  const nameFlags = defineTable(
    [
      {
        key: 'article',
        main: 'https://example.com/spip.php?article{id}',
        aliases: ['https://old.example.com/articles/{id}'],
      },
      { key: 'section', main: 'https://example.com/spip.php?rubrique{id}' },
      { key: 'feed', main: 'https://example.com/spip.php?page=backend&id_article={id}' },
      { key: 'thread', main: 'https://forum.example.com/showthread.php?{id}-{slug}' },
      { key: 'clip', main: 'https://video.example.com/watch/?{id}/' },
      { key: 'page', main: 'https://page.example.com/{id}?article{id}' },
    ],
    { checks: { id: digitsRegex } },
  )

  const uncheckedNameFlags = defineTable([
    { key: 'article', main: 'https://example.com/spip.php?article{id}' },
    { key: 'home', main: 'https://example.com/spip.php' },
    { key: 'compare', main: 'https://example.com/compare.php?item{first}&item{second}' },
  ])

  const fixedFlagNames = defineTable([
    { key: 'print', main: 'https://example.com/index.php?p{id}&print' },
    { key: 'items', main: 'https://example.com/list.php?type=rss&item{id}&items' },
  ])

  const checkedFlags = defineTable(
    [
      {
        key: 'feed',
        main: 'https://example.com/feed.php?{format}',
        aliases: ['https://example.com/feeds/{format}'],
      },
    ],
    { checks: { format: formatRegex } },
  )

  const passedQueries = defineTable([
    {
      key: 'search',
      main: 'https://example.com/search{?q,query*}',
      aliases: ['https://old.example.com/find{?q,query*}'],
    },
    { key: 'feed', main: 'https://example.com/feed?alt=rss{&query*}' },
    { key: 'comments', main: 'https://example.com/feed?type=comments' },
    { key: 'article', main: 'https://example.com/spip.php?article{id}{&query*}' },
  ])

  const casedPassedQueries = defineTable(
    [{ key: 'search', main: 'https://example.com/search{?query*}' }],
    { lenient: { valueCase: ['query'] } },
  )

  const slashed = defineTable(
    [
      {
        key: 'posts',
        main: 'https://example.com/{user}/feed',
        aliases: ['https://old.example.com/{user}/rss/'],
      },
      { key: 'topic', main: 'https://example.com/topics/{topic}/' },
      { key: 'tag', main: 'https://example.com/tags/{tag}', lenient: { trailingSlash: false } },
    ],
    { lenient: { trailingSlash: true } },
  )

  const rowSlashed = defineTable([
    { key: 'posts', main: 'https://example.com/{user}/feed', lenient: { trailingSlash: true } },
  ])

  const slashAliases = defineTable([
    { key: 'posts', main: 'https://example.com/feed/', aliases: ['https://example.com/feed'] },
  ])

  const textCased = defineTable(
    [
      {
        key: 'posts',
        main: 'https://example.com/{id}/rss.aspx',
        aliases: ['https://old.example.com/{id}/rss.xml'],
      },
      { key: 'search', main: 'https://example.com/search?q={query}&format=rss' },
      { key: 'app', main: 'https://example.com/app#!/feed' },
    ],
    { lenient: { textCase: true } },
  )

  const semicolonPassedQueries = defineTable(
    [{ key: 'search', main: 'https://example.com/search{?query*}' }],
    { lenient: { semicolonSeparator: true } },
  )

  const entityPassedQueries = defineTable(
    [{ key: 'search', main: 'https://example.com/search{?query*}' }],
    { lenient: { ampersandEntity: true } },
  )

  const unkeptPassedQueries = defineTable(
    [{ key: 'search', main: 'https://example.com/search{?query*}' }],
    { isQueryKept: false },
  )

  const escapedFlag = defineTable([
    {
      key: 'list',
      main: 'https://example.com/list?my%20flag',
      aliases: ['https://old.example.com/list'],
    },
  ])

  const brokenName = defineTable([{ key: 'item', main: 'https://example.com/items?id%FF={id}' }])

  const brokenSecondName = defineTable([
    {
      key: 'item',
      main: 'https://example.com/items?page={id}&id%FF={id}',
      aliases: ['https://old.example.com/item/{id}'],
    },
  ])

  const escapedPercentName = defineTable([
    {
      key: 'item',
      main: 'https://example.com/items?%25FF={id}',
      aliases: ['https://old.example.com/item/{id}'],
    },
  ])

  const keptEscape = defineTable([{ key: 'item', main: 'https://example.com/items/{id}' }])

  const versions = defineTable(
    [
      {
        key: 'atom',
        main: 'https://example.com/feed?format=atom_10',
        aliases: ['https://example.com/feed?format={atomFormat}'],
      },
      {
        key: 'rss',
        main: 'https://example.com/feed?format=rss_200',
        aliases: ['https://example.com/feed?format={rssFormat}'],
      },
      { key: 'page', main: 'https://example.com/feed' },
    ],
    {
      checks: {
        atomFormat: (value) => isAnyOf(value, ['atom', 'atom_03']),
        rssFormat: (value) => isAnyOf(value, ['rss', 'rss2']),
      },
    },
  )

  const checkedPaths = defineTable(
    [
      { key: 'user', main: 'https://example.com/{user}/feed' },
      { key: 'tag', main: 'https://example.com/{tag}/feed' },
      { key: 'page', main: 'https://example.com{/path*}' },
    ],
    {
      checks: {
        user: (value) => digitsRegex.test(value),
        tag: (value) => isAnyOf(value, ['news', 'tech']),
      },
    },
  )

  const checkedNameCase = defineTable(
    [
      { key: 'atom', main: 'https://example.com/feed?Format={atomFormat}' },
      { key: 'rss', main: 'https://example.com/feed?format=rss_200' },
    ],
    { checks: { atomFormat: (value) => isAnyOf(value, 'atom') } },
  )

  const hostVersions = defineTable(
    [
      {
        key: 'pool',
        main: 'https://www.example.com/pool?id={id}',
        aliases: ['{scheme}://{host}/pool?id={id}&format={atomFormat}'],
      },
      {
        key: 'pool',
        main: 'https://www.example.com/pool?id={id}&format=rss_200',
        aliases: ['{scheme}://{host}/pool?id={id}&format=rss_200'],
      },
    ],
    {
      hosts: { exact: ['www.example.com', 'api.example.com'] },
      checks: { atomFormat: (value) => isAnyOf(value, 'atom') },
    },
  )

  const tenantBehindHost = defineTable(
    [
      {
        key: 'blog',
        main: 'https://{user}.example.org/feed',
        checks: { user: (value) => !isAnyOf(value, 'news') },
      },
      { key: 'site', main: 'https://{host}/feed' },
    ],
    { hosts: { tenant: ['example.org'] } },
  )

  const fixedBeforeValue = defineTable(
    [
      { key: 'posts', main: 'https://example.com/posts' },
      { key: 'item', main: 'https://example.com/{id}' },
    ],
    { checks: { id: digitsRegex } },
  )

  const rootFixedBeforeValue = defineTable(
    [
      { key: 'posts', main: '{scheme}://{host}/posts' },
      { key: 'item', main: '{scheme}://{host}/{id}' },
    ],
    { checks: { id: digitsRegex } },
  )

  const schemeTwins = defineTable(
    [
      { key: 'insecure', main: 'http://{host}/index.rdf' },
      { key: 'secure', main: 'https://{host}/index.rdf' },
    ],
    { hosts: { tenant: ['example.org'] } },
  )

  const nameTwins = defineTable([
    { key: 'channel', main: 'https://example.com/feed?channel_id={channelId}' },
    { key: 'playlist', main: 'https://example.com/feed?playlist_id={playlistId}' },
  ])

  const tailFeeds = defineTable([
    { key: 'post', main: 'https://example.com/{user}/{slug}' },
    { key: 'feed', main: 'https://example.com/{user}/{slug}{/tail*}?alt=rss' },
  ])

  const checkedByRegex = defineTable(
    [
      {
        key: 'item',
        main: 'https://example.com/items/{id}',
        aliases: ['https://example.com/item?id={id}'],
      },
      { key: 'tag', main: 'https://example.com/tags/{tag}' },
      { key: 'commit', main: 'https://example.com/commits/{hash}' },
    ],
    {
      checks: {
        id: digitsRegex,
        tag: (value) => isAnyOf(value, ['news', 'tech']),
        hash: hexRegex,
      },
    },
  )

  const movedFormat = defineTable([
    {
      key: 'posts',
      main: 'https://example.com/feed?alt=rss',
      aliases: ['https://old.example.com/feed'],
    },
  ])

  const percentName = defineTable([
    {
      key: 'entry',
      main: 'https://example.com/entries?rate%25={id}',
      aliases: ['https://old.example.com/entry/{id}'],
    },
  ])

  const spaceAndPlusNames = defineTable([
    {
      key: 'item',
      main: 'https://example.com/items?a%2Bb={id}&a%20b={other}',
      aliases: ['https://old.example.com/item/{id}/{other}'],
    },
  ])

  const letterAndEscapeNames = defineTable([
    {
      key: 'item',
      main: 'https://example.com/items?A={id}&%2541={other}',
      aliases: ['https://old.example.com/item/{id}/{other}'],
    },
  ])

  const percentFlag = defineTable([
    {
      key: 'list',
      main: 'https://example.com/list?rate%25',
      aliases: ['https://old.example.com/list'],
    },
  ])

  const renamed = defineTable([
    {
      key: 'item',
      main: 'https://example.com/items?id={id}',
      aliases: ['https://example.com/legacy?i={id}'],
    },
  ])

  const movedVersion = defineTable([
    {
      key: 'posts',
      main: 'https://example.com/feed?v=2',
      aliases: ['https://old.example.com/feed'],
    },
  ])

  const sharedPages = defineTable([
    { key: 'page', main: 'https://example.com/pages/{board}-{user}-{page}.xml' },
    { key: 'search', main: 'https://example.com/search?q={board}-{user}-{page}.xml' },
  ])

  const checkedSharedPages = defineTable(
    [
      { key: 'page', main: 'https://example.com/pages/{board}-c{category}-{user}-s{section}.xml' },
      {
        key: 'app',
        main: 'https://app.example.com/#!/pages/{board}-c{category}-{user}-s{section}',
      },
      { key: 'search', main: 'https://example.com/search?q={board}-c{category}-{user}-s{section}' },
      { key: 'blog', main: 'https://c{category}-{board}.example.com/feed' },
    ],
    { checks: { category: digitsRegex, section: digitsRegex } },
  )

  const atomFiles = defineTable([{ key: 'file', main: 'https://example.com/files{/path*}.atom' }])

  const labeledHosts = defineTable([{ key: 'feed', main: 'https://{a}-{b}-{c}.example.com/feed' }])

  const movedSharedPages = defineTable([
    {
      key: 'page',
      main: 'https://example.com/{board}-{user}',
      aliases: ['https://example.com/old/{board}-{user}'],
    },
  ])

  const domainFeeds = defineTable(
    [
      { key: 'site', main: '{scheme}://{domain}/feed' },
      { key: 'blog', main: '{scheme}://{blog}.{domain}/blog/feed' },
      { key: 'mirror', main: '{scheme}://{host}/mirror/feed' },
    ],
    {
      hosts: { exact: ['Example.org'], tenant: ['example.com'] },
      lenient: { hostWww: true, tenantWww: true },
    },
  )

  const checkedPages = defineTable(
    [
      {
        key: 'page',
        main: 'https://example.org/page-{page}/RSS',
        aliases: ['https://example.org/RSS'],
      },
    ],
    { checks: { page: digitsRegex } },
  )

  const searchNotes = defineTable([{ key: 'search', main: 'https://example.com/search?q={q}' }])

  const threeValuePages = defineTable([
    { key: 'page', main: 'https://example.com/y/{a}-{b}-{c}/feed' },
  ])

  const optionalPosts = defineTable([
    {
      key: 'posts',
      main: 'https://feeds.example.com/posts{?max-results,q}',
      aliases: ['https://example.com/posts?alt=rss{&max-results,q}'],
    },
  ])

  const unkeptFeeds = defineTable(
    [
      {
        key: 'feed',
        main: 'https://feeds.example.com/{name}',
        aliases: ['https://example.com/{name}'],
      },
    ],
    { isQueryKept: false },
  )

  const builtFeeds = defineTable([
    { key: 'feed', main: '{scheme}://{host}/u/{id}/feed' },
    { key: 'search', main: 'https://example.com/search?q={q}' },
    { key: 'docs', main: 'https://example.com/docs{/path*}' },
  ])

  const commitFiles = defineTable([
    { key: 'file', main: 'https://example.com{/project*}/-/commits/{branch}{/file*}' },
  ])

  const snapshots = defineTable(
    [
      { key: 'status', main: 'https://archive.example.com/web/{time}/status' },
      {
        key: 'snapshot',
        main: 'https://archive.example.com/web/{time}/{+url}',
        aliases: ['https://old.example.com/wayback/{time}/{+url}'],
      },
      { key: 'reader', main: 'https://reader.example.com/{+url}' },
      { key: 'proxy', main: '{scheme}://{host}{/base*}/proxy/{+url}' },
    ],
    { checks: { time: digitsRegex } },
  )

  const files = defineTable([
    {
      key: 'raw',
      main: 'https://example.com/raw/{+path}/feed.xml{?page}',
      aliases: ['https://old.example.com/{+path}/rss'],
    },
    { key: 'file', main: 'https://files.example.com/{+path}.{extension}' },
    { key: 'pair', main: 'https://pair.example.com/{+left}/-/{+right}' },
    { key: 'link', main: 'https://link.example.com/go/url:{+url}' },
    { key: 'keyed', main: 'https://keyed.example.com/{+path}/get?key={key}' },
    { key: 'cut', main: 'https://cut.example.com/{+text}Fb' },
    {
      key: 'home',
      main: 'https://home.example.com/start',
      aliases: ['https://go.example.com/{+url}'],
    },
  ])

  const images = defineTable(
    [
      {
        key: 'image',
        main: 'https://cdn.example.com{/options*}/{+source}',
        aliases: ['https://old.example.com/img{/options*}/{+source}'],
      },
      { key: 'proxied', main: '{scheme}://{host}{/base*}/cdn{/options*}/{+source}' },
    ],
    { checks: { source: sourceRegex } },
  )

  const sizedImages = defineTable([
    {
      key: 'image',
      main: 'https://cdn.example.com{/options*}/{+source}',
      checks: { options: (value) => optionsRegex.test(value) },
    },
  ])

  const checkedImages = defineTable(
    [{ key: 'image', main: 'https://cdn.example.com{/options*}/{+source}' }],
    { checks: { options: optionsRegex, source: sourceRegex } },
  )

  const semicolonRests = defineTable(
    [
      { key: 'go', main: 'https://example.com/go/{+target}' },
      { key: 'image', main: 'https://cdn.example.com{/options*}/{+source}' },
    ],
    { checks: { options: optionsRegex }, lenient: { semicolonSeparator: true } },
  )

  const keptAliases = defineTable([
    {
      key: 'user',
      main: 'https://example.com/@{user}/feed.xml{?page}',
      aliases: ['https://old.example.com/{user}/feed'],
    },
    {
      key: 'comments',
      main: 'https://example.com/comments?alt=rss{&page}',
      aliases: ['https://old.example.com/comments'],
    },
    {
      key: 'search',
      main: 'https://example.com/search{?query*}',
      aliases: ['https://old.example.com/search'],
    },
  ])

  const unicodeHosts = defineTable(
    [
      { key: 'book', main: 'https://bücher.example/{id}' },
      { key: 'shop', main: 'https://{host}/shop/{id}' },
      { key: 'blog', main: 'https://{blog}.{domain}/feed' },
    ],
    {
      hosts: {
        exact: ['läden.example'],
        subdomain: ['märkte.example'],
        tenant: ['blogs.bücher.example'],
      },
    },
  )

  const capitalHosts = defineTable([{ key: 'book', main: 'https://Books.Example.com/{id}' }])

  const subdomainPlayers = defineTable(
    [
      { key: 'embed', main: 'https://{host}/embed/{id}' },
      { key: 'feed', main: '{scheme}://{host}/feed' },
    ],
    { hosts: { subdomain: ['example.com', subdomainRegex, (host) => host === 'example.org'] } },
  )

  const apps = defineTable([
    {
      key: 'sheet',
      main: 'https://app.example.com/view#!/home/{book}/{sheet}',
      aliases: ['https://old.example.com/view/{book}/{sheet}'],
    },
    { key: 'home', main: 'https://app.example.com/view' },
    { key: 'feed', main: 'https://reader.example.com/i/#subscription/feed/{+target}' },
    { key: 'guide', main: 'https://docs.example.com/{page}{#section}' },
    { key: 'clip', main: 'https://video.example.com/watch?v={id}#t={time}' },
    { key: 'pair', main: 'https://pair.example.com/#{+left}/-/{+right}' },
    { key: 'twice', main: 'https://twice.example.com/#{name}/{name}' },
    { key: 'cut', main: 'https://cut.example.com/#{+text}Fb' },
    { key: 'note', main: 'https://notes.example.com/#{+path}.{format}' },
    { key: 'board', main: 'https://boards.example.com/#{board}-{user}-{page}.xml' },
    { key: 'entry', main: 'https://entries.example.com/#{id}-{+path}.xml' },
  ])

  const openPages = defineTable([
    { key: 'releases', main: 'https://example.com/{owner}/{repo}/releases' },
    { key: 'repo', main: 'https://example.com/{owner}/{repo}{/tail*}' },
    { key: 'user', main: 'https://example.com/{owner}{/tail*}' },
  ])

  const checkedOpenPages = defineTable(
    [{ key: 'issue', main: 'https://example.com/issues/{id}{/tail*}' }],
    { checks: { id: digitsRegex } },
  )

  const boards = defineTable(
    [
      {
        key: 'topic',
        main: '{scheme}://{host}{/base*}/viewtopic.php?t={topicId}',
        aliases: ['{scheme}://{host}{/base*}/topic/{topicId}'],
      },
      { key: 'tag', main: '{scheme}://{host}{/base*}/tag{/tail*}' },
      { key: 'explore', main: '{scheme}://{host}{/base*}/explore' },
      { key: 'member', main: '{scheme}://{host}{/base*}/{group}/{member}' },
    ],
    { checks: { topicId: digitsRegex } },
  )

  type BoardMatch = NonNullable<ReturnType<typeof boards.readUrl>>

  const topicBoards = defineTable(
    [{ key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php?t={topicId}' }],
    {
      checks: { topicId: digitsRegex },
    },
  )

  const openBoards = defineTable([
    { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php?t={topicId}' },
    { key: 'page', main: '{scheme}://{host}{/base*}{/tail*}' },
  ])

  const mixedBoards = defineTable([
    {
      key: 'board',
      main: 'https://example.com/boards/{board}',
      aliases: ['{scheme}://{host}{/base*}/board/{board}'],
    },
    { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php?t={topicId}' },
  ])

  const fileFeeds = defineTable([{ key: 'file', main: '{scheme}://{host}{/base*}{/path*}.atom' }])

  const rowChecked = defineTable(
    [
      { key: 'item', main: 'https://example.com/items/{id}', checks: { id: digitsRegex } },
      { key: 'tag', main: 'https://example.com/tags/{id}' },
      { key: 'user', main: 'https://example.com/users/{id}', checks: { id: digitsRegex } },
      { key: 'profile', main: 'https://example.com/users/{username}' },
      {
        key: 'commit',
        main: 'https://example.com/commits/{hash}',
        checks: { hash: sevenCharactersRegex },
      },
      {
        key: 'docs',
        main: 'https://example.com/{locale}/docs',
        checks: { locale: regionLocaleRegex },
      },
      {
        key: 'archive',
        main: 'https://example.com/archive{?page}',
        checks: { page: digitsRegex },
      },
      {
        key: 'section',
        main: 'https://example.com/{group}/{topic}',
        aliases: ['http://old.example.com/{group}/{topic}'],
        checks: { topic: (topic, values) => topic === 'Main' || values.group !== 'news' },
      },
    ],
    {
      checks: { hash: hexRegex },
      lenient: { valueCase: ['locale', 'group', 'topic'] },
    },
  )

  const reservedHosts = ['api.example.com', 'open.example.com']

  const newsletters = defineTable(
    [
      {
        key: 'newsletter',
        main: '{scheme}://{host}/feed',
        checks: { host: (host) => !reservedHosts.includes(host) },
      },
      {
        key: 'private-podcast',
        main: '{scheme}://{host}/feed/podcast/{publication}/private/{token}.rss',
      },
    ],
    { hosts: { tenant: ['example.com'] } },
  )

  const playlists = defineTable([
    {
      key: 'playlist',
      main: 'https://example.com/feeds/videos.xml?playlist_id={playlistId}',
      checks: { playlistId: (playlistId) => !uploadsListRegex.test(playlistId) },
    },
    { key: 'videos', main: 'https://example.com/feeds/videos.xml?playlist_id={playlistId}' },
  ])

  const journals = defineTable(
    [
      { key: 'posts', main: '{scheme}://{host}/{journal}/data/rss', isBuildOnly: true },
      {
        key: 'posts',
        main: '{scheme}://{host}/data/rss',
        checks: { host: (host) => host !== 'asylums.example.com' },
      },
    ],
    { hosts: { exact: ['asylums.example.com'], tenant: ['example.com'] } },
  )

  const archives = defineTable(
    [
      {
        key: 'date-archive',
        main: '{scheme}://{host}{/date*}/feed',
        checks: {
          date: (date, { host }) => !(yearRegex.test(date) && endsWithAnyOf(host, '.example.org')),
        },
      },
      { key: 'post-comments', main: '{scheme}://{host}{/post*}/feed' },
    ],
    { hosts: { tenant: ['example.com', 'example.org'] }, checks: { date: dateRegex } },
  )

  const rootChecked = defineTable([
    {
      key: 'topic',
      main: '{scheme}://{host}{/base*}/topic/{topicId}',
      checks: { base: (base) => !endsWithAnyOf(base, 'archive') },
    },
    {
      key: 'post',
      main: '{scheme}://{host}{/base*}/post/{postId}',
      checks: { postId: (postId, { base }) => endsWithAnyOf(base, `/${postId}`) },
    },
  ])

  const profileViews = ['followers', 'following']

  const isChannel = (value: string): boolean => {
    return !isAnyOf(value, profileViews)
  }

  const profileRows: Array<UrlRow> = [
    { key: 'editorial', main: 'https://example.com/editorial{/tail*}' },
    { key: 'channel', main: 'https://example.com/{username}/{channel}{/tail*}' },
    { key: 'profile', main: 'https://example.com/{username}{/tail*}' },
  ]

  const profileChecks = {
    username: (value: string) => !isAnyOf(value, 'editorial'),
    channel: isChannel,
  }

  const fallThroughProfiles = defineTable(profileRows, {
    checks: profileChecks,
    isFallThrough: true,
  })

  const sameShapeProfiles = defineTable(profileRows, { checks: profileChecks })

  const fallThroughRowChecked = defineTable(
    [
      {
        key: 'channel',
        main: 'https://example.com/{username}/{channel}',
        checks: { channel: isChannel },
      },
      { key: 'view', main: 'https://example.com/{username}{/view*}' },
    ],
    { isFallThrough: true },
  )

  const fallThroughIssues = defineTable(
    [
      { key: 'issue', main: 'https://example.com/issues/{id}{/tail*}' },
      { key: 'home', main: 'https://example.com' },
    ],
    { checks: { id: digitsRegex }, isFallThrough: true },
  )

  const fallThroughBlocks = defineTable(
    [
      { key: 'profile', main: 'https://example.com/{username}{/tail*}' },
      { key: 'channel', main: 'https://example.com/{username}/{channel}{/tail*}' },
      {
        key: 'block',
        main: 'https://example.com/{username}/{channel}/{block}',
        checks: { block: digitsRegex },
      },
    ],
    { isFallThrough: true },
  )

  const selectedRows: Array<UrlRow> = [
    { key: 'feed', main: 'https://example.com/feed?alt=rss' },
    { key: 'feed', main: 'https://example.com/feed' },
    { key: 'site', main: 'https://example.com{/tail*}' },
  ]

  const sameShapeSelected = defineTable(selectedRows)

  const fallThroughSites = defineTable(selectedRows, { isFallThrough: true })

  const rootProfileRows: Array<UrlRow> = [
    {
      key: 'channel',
      main: '{scheme}://{host}{/base*}/{username}/{channel}{/tail*}',
      checks: { channel: isChannel },
    },
    { key: 'profile', main: '{scheme}://{host}{/base*}/{username}{/tail*}' },
  ]

  const fallThroughRootProfiles = defineTable(rootProfileRows, { isFallThrough: true })

  const sameShapeRootProfiles = defineTable(rootProfileRows)

  const checkedDomains = ['example.de', 'example.co.uk']

  const isCheckedDomain = (domain: string): boolean => {
    return isAnyOf(domain, checkedDomains)
  }

  const checkedTenants = defineTable(
    [
      { key: 'posts', main: '{scheme}://{host}/rss' },
      { key: 'about', main: '{scheme}://{blog}.{tld}/about' },
    ],
    { hosts: { tenant: [isCheckedDomain] }, lenient: { tenantWww: true } },
  )

  const checkedExact = defineTable([{ key: 'jobs', main: '{scheme}://{host}/jobs/feed' }], {
    hosts: { exact: [isCheckedDomain] },
    lenient: { hostWww: true },
  })

  describe('rows', () => {
    const toRoutes = (): Array<UrlRow> => {
      return [
        { key: 'posts', main: 'https://example.com/feed' },
        { key: 'comments', main: 'https://example.com/comments/feed' },
      ]
    }

    it('should return the rows it was given', () => {
      expect(players.rows).toEqual(playerRows)
    })

    it('should read a URL as the same row after the returned rows are reversed', () => {
      const table = defineTable(toRoutes())
      const value = 'https://example.com/comments/feed'
      const expected = 'comments'

      table.rows.reverse()

      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL as the same row after the key of a returned row is edited', () => {
      const table = defineTable(toRoutes())
      const value = 'https://example.com/feed'
      const expected = 'posts'

      table.rows[0].key = 'comments'

      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should build the URL of a key after the key of a returned row is edited', () => {
      const table = defineTable(toRoutes())
      const expected = 'https://example.com/feed'

      table.rows[0].key = 'comments'

      expect(table.buildUrl('posts')).toBe(expected)
    })

    it('should read a URL as the same row after the key of a row it was given is edited', () => {
      const rows = toRoutes()
      const table = defineTable(rows)
      const value = 'https://example.com/feed'
      const expected = 'posts'

      rows[0].key = 'comments'

      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL as the same row after the key of a row it read is edited', () => {
      const table = defineTable(toRoutes())
      const value = 'https://example.com/feed'
      const expected = 'posts'
      const first = table.readUrl(value)

      if (first) {
        first.row.key = 'comments'
      }

      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL as the same row after an alias of a given row is edited', () => {
      const rows = [
        {
          key: 'posts',
          main: 'https://example.com/{user}/feed',
          aliases: ['https://example.com/{user}/rss'],
        },
      ]
      const table = defineTable(rows)
      const value = 'https://example.com/alice/rss'
      const expected = 'https://example.com/alice/feed'

      rows[0].aliases[0] = 'https://example.com/{user}/atom'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should lowercase a value after the case list of the table options is emptied', () => {
      const lenient = { valueCase: ['user'] }
      const table = defineTable([{ key: 'posts', main: 'https://example.com/{user}/feed' }], {
        lenient,
      })
      const value = 'https://example.com/Alice/feed'
      const expected = 'https://example.com/alice/feed'

      lenient.valueCase.pop()

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read a URL as the same row after a selector edits the key of its row', () => {
      const table = defineTable(toRoutes())
      const value = 'https://example.com/feed'
      const expected = 'posts'
      const select = (row: UrlRow) => {
        row.key = 'comments'

        return true
      }

      table.buildUrl('posts', {}, { select })

      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })
  })

  describe('readUrl', () => {
    const teams = defineTable([{ key: 'team', main: 'https://example.com/team?id={id}' }])

    it('should read a value whose name holds a hyphen', () => {
      const value = 'https://example.com/n/1:217'
      const expected = { 'node-id': '1:217' }
      const read = nodes.readUrl(value)

      expect(read?.values).toEqual(expected)
    })

    it('should return undefined for a value whose name holds a hyphen and fails its check', () => {
      const value = 'https://example.com/n/abc'

      expect(nodes.readUrl(value)).toBeUndefined()
    })

    itBoth('should read a value whose name holds a hyphen inside a URL in a query value', () => {
      const value = 'https://example.com/embed?url=https://example.com/file/abc?node-id=1:217'
      const expected = {
        key: 'abc',
        'node-id': '1:217',
      }
      const read = nodes.readUrl(value)

      expect(read?.values).toEqual(expected)
    })

    itBoth('should type the values of a key as its templates name them', () => {
      const table = defineTable([
        { key: 'user', main: 'https://example.com/u/{user}{?page}' },
        { key: 'tag', main: 'https://example.com/t/{tag}' },
      ])
      const value = 'https://example.com/u/alice'
      const expected: NonNullable<typeof values> = { user: 'alice' }
      const match = table.readUrl(value)
      const values: { user: string; page?: string } | undefined =
        match?.key === 'user' ? match.values : undefined

      expect(values).toEqual(expected)
    })

    it('should return undefined for a URL that is not http', () => {
      const value = 'ftp://www.example.com/embed/x8abc'

      expect(players.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a www host no row takes with or without www', () => {
      const value = 'https://www.example.org/team?id=1'

      expect(teams.readUrl(value)).toBeUndefined()
    })

    itBoth('should read a query value with the spaces around it', () => {
      const value = 'https://feeds.example.com/tags.rss?tag=%20news%20'
      const expected: UrlValues = {
        tag: ' news ',
      }
      const match = spellings.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a query value of one space as the space', () => {
      const value = 'https://feeds.example.com/tags.rss?tag=%20'
      const expected: UrlValues = {
        tag: ' ',
      }
      const match = spellings.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional query value with the spaces around it', () => {
      const value = 'https://example.com/@alice/feed.xml?page=%202%20'
      const expected: UrlValues = {
        user: 'alice',
        page: ' 2 ',
      }
      const match = keptAliases.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional query name with an empty value as an empty value', () => {
      const value = 'https://example.com/@alice/feed.xml?page='
      const expected: UrlValues = {
        user: 'alice',
        page: '',
      }
      const match = keptAliases.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a flag parameter given a space as its value', () => {
      const value = 'https://feeds.example.com/list.php?xml=%20'

      expect(flaggedMain.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should read a URL as not exact when a value the row holds twice is spelled two ways',
      () => {
        const table = defineTable([{ key: 'item', main: 'https://example.com/{id}/feed?id={id}' }])
        const value = 'https://example.com/a%62c/feed?id=abc'
        const match = table.readUrl(value)

        expect(match?.isExactMatch).toBe(false)
      },
    )

    itBoth.each([['{?t}'], ['{?rest*}']])(
      'should read the main URL first beside an alias that adds only %s',
      (optional) => {
        const table = defineTable([
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: [`https://example.com/v/{id}${optional}`],
          },
        ])
        const value = 'https://example.com/v/abc.html'
        const match = table.readUrl(value)

        expect(match?.values).toEqual({ id: 'abc' })
        expect(table.getMainUrl(value)).toBe(value)
      },
    )

    itBoth('should read a URL with an empty first parameter as exact', () => {
      const table = defineTable([{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }])
      const match = table.readUrl('https://ex.com/v/a?&t=1')

      expect(match?.values).toEqual({ id: 'a', t: '1' })
      expect(match?.isExactMatch).toBe(true)
    })

    itBoth('should return undefined for two values of a name the row holds twice', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/{id}/feed?id={id}' }])
      const value = 'https://example.com/Abc/feed?id=abc'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for two values of a name two segments hold', () => {
      const table = defineTable([{ key: 'mirror', main: 'https://example.com/{user}/{user}' }])
      const value = 'https://example.com/alice/bob'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for two values of a name the path and the fragment hold', () => {
      const table = defineTable([{ key: 'anchor', main: 'https://example.com/{user}#{user}' }])
      const value = 'https://example.com/alice#bob'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read one value of a name two segments hold', () => {
      const table = defineTable([{ key: 'mirror', main: 'https://example.com/{user}/{user}' }])
      const value = 'https://example.com/alice/alice'
      const expected: ReadValues<typeof table> = {
        user: 'alice',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a name the URL gives twice with one value', () => {
      const value = 'https://example.com/team?id=51333&id=51333'
      const expected: ReadValues<typeof teams> = {
        id: '51333',
      }
      const match = teams.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should not mark a name the URL gives twice with one value as exact', () => {
      const value = 'https://example.com/team?id=51333&id=51333'
      const match = teams.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth('should write a name the URL gives twice with one value once in the main URL', () => {
      const value = 'https://example.com/team?id=51333&id=51333'
      const expected = 'https://example.com/team?id=51333'

      expect(teams.getMainUrl(value)).toBe(expected)
    })

    itBoth('should return undefined for a name the URL gives two values', () => {
      const value = 'https://example.com/team?id=51333&id=51334'

      expect(teams.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for a name the URL gives twice, once with a trailing space',
      () => {
        const value = 'https://example.com/team?id=51333&id=51333%20'

        expect(teams.readUrl(value)).toBeUndefined()
      },
    )

    itBoth('should return undefined for a name the URL gives twice, once empty', () => {
      const value = 'https://example.com/team?id=&id=51333'

      expect(teams.readUrl(value)).toBeUndefined()
    })

    it('should return the key, the values and the row of a main URL', () => {
      const value = 'https://www.example.com/embed/x8abc'
      const expected: UrlMatch<string, PlayerRow> = {
        key: 'video',
        rawValues: { videoId: 'x8abc' },
        values: { videoId: 'x8abc' },
        row: playerRows[0],
        isAliasMatch: false,
        isExactMatch: true,
        isLenientMatch: false,
      }

      expect(players.readUrl(value)).toEqual(expected)
    })

    it('should mark a URL as exact on a host whose pattern leaves a group of its own unset', () => {
      const value = 'https://example.com/feed/5'
      const match = mirrored.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    itBoth('should read a query value on a host whose pattern sets a group of its own', () => {
      const value = 'https://www2.example.com/feed?id=5'
      const expected: ReadValues<typeof mirroredQuery> = {
        host: 'www2.example.com',
        id: '5',
      }
      const match = mirroredQuery.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should mark a URL an alias takes', () => {
      const value = 'https://example.net/x8abc'
      const match = players.readUrl(value)

      expect(match?.isAliasMatch).toBe(true)
    })

    it('should return a field a row adds at its root', () => {
      const value = 'https://example.net/x8abc'
      const expected = '16/9'
      const match = players.readUrl(value)

      expect(match?.row.ratio).toBe(expected)
    })

    it('should return undefined for a URL with its fixed text in another case', () => {
      const value = 'https://www.example.com/EMBED/x8abc'

      expect(players.readUrl(value)).toBeUndefined()
    })

    it('should read a URL with its fixed text in another case by the next row that takes it', () => {
      const table = defineTable([
        { key: 'blog', main: 'https://example.com/blog' },
        { key: 'user', main: 'https://example.com/{user}' },
      ])
      const value = 'https://example.com/Blog'
      const expected = 'user'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a URL with a trailing slash the row does not write', () => {
      const value = 'https://www.example.com/embed/x8abc/'

      expect(players.readUrl(value)).toBeUndefined()
    })

    it('should not read a URL without the www its row writes, which needs the www mark', () => {
      const value = 'https://example.com/embed/x8abc'

      expect(players.readUrl(value)).toBeUndefined()
    })

    it('should mark a URL under http on a row that writes https as not exact', () => {
      const value = 'http://www.example.com/embed/x8abc'
      const expected: Pick<UrlMatch<string, UrlRow>, 'isExactMatch' | 'isLenientMatch'> = {
        isExactMatch: false,
        isLenientMatch: false,
      }

      expect(players.readUrl(value)).toMatchObject(expected)
    })

    it('should mark a URL under https on a row that writes http as not exact', () => {
      const value = 'https://example.com/alice/rss.xml'
      const match = spellings.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should mark a URL with a port as exact under the scheme its row does not write', () => {
      const table = defineTable([{ key: 'posts', main: 'http://example.com/{username}/feed' }])
      const value = 'https://example.com:8443/alice/feed'
      const match = table.readUrl(value)

      expect(table.getMainUrl(value)).toBe(value)
      expect(match?.isExactMatch).toBe(true)
    })

    itBoth('should read a value from the query', () => {
      const value = 'https://www.example.com/player?video=x8abc&autoplay=1'
      const expected: UrlValues = { videoId: 'x8abc' }
      const match = players.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a multi-segment value under its bare name', () => {
      const value = 'https://www.example.com/pt-BR/docs/api/v2'
      const expected: UrlValues = {
        locale: 'pt-BR',
        path: ['api', 'v2'],
      }
      const match = players.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a tenant label', () => {
      const value = 'https://alice.example.org/feed'
      const expected: UrlValues = { username: 'alice' }
      const match = players.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a path value decoded', () => {
      const value = 'https://www.example.com/embed/caf%C3%A9'
      const expected: UrlValues = { videoId: 'café' }
      const match = players.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host with its port', () => {
      const value = 'https://alice.example.net:8080/feed.xml'
      const expected: ReadValues<typeof hosted> = {
        host: 'alice.example.net:8080',
        scheme: 'https',
      }
      const match = hosted.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a URL no row takes', () => {
      const value = 'https://www.example.com/about/team/history'

      expect(players.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a URL left undefined', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/items/{id}' }])
      const value = undefined

      // @ts-expect-error: This is for testing purposes.
      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a value its check refuses', () => {
      const value = 'https://www.example.com/abcd/docs/api'

      expect(players.readUrl(value)).toBeUndefined()
    })

    it('should read a URL as the alias that writes its trailing slash', () => {
      const value = 'https://example.com/feed'
      const match = slashAliases.readUrl(value)

      expect(match?.isAliasMatch).toBe(true)
    })

    itBoth('should read a name holding + beside an own parameter as a parameter of its own', () => {
      const value = 'https://example.com/items?id=7&id+=8'
      const expected = { id: '7' }
      const match = moved.readUrl(value)

      expect(match?.values).toEqual(expected)
      expect(match?.isExactMatch).toBe(true)
    })

    itBoth('should read a selector name holding + as a parameter no row names', () => {
      const table = defineTable([
        {
          key: 'posts',
          main: 'https://{blog}.example.com/feed',
          aliases: ['https://{blog}.example.com/feed?alt=atom'],
        },
        { key: 'rss', main: 'https://{blog}.example.com/feed?alt=rss' },
      ])
      const value = 'https://a.example.com/feed?alt+=rss'
      const match = table.readUrl(value)

      expect(match?.key).toBe('posts')
      expect(match?.isAliasMatch).toBe(false)
    })

    itBoth('should return undefined for a selector value holding + that no row sets', () => {
      const table = defineTable([
        {
          key: 'posts',
          main: 'https://{blog}.example.com/feed',
          aliases: ['https://{blog}.example.com/feed?alt=atom'],
        },
        { key: 'rss', main: 'https://{blog}.example.com/feed?alt=rss' },
      ])

      expect(table.readUrl('https://a.example.com/feed?alt=atom+')).toBeUndefined()
    })

    it('should read a URL by a template without an open end written before one a reserved value ends', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/{id}' },
        { key: 'page', main: 'https://example.com/{+path}' },
      ])
      const value = 'https://example.com/about'
      const expected = 'post'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL by fixed text written before a reserved value at the same depth', () => {
      const table = defineTable([
        { key: 'docs', main: 'https://example.com/docs{/tail*}' },
        { key: 'section', main: 'https://example.com/{section}/{+path}' },
      ])
      const value = 'https://example.com/docs/intro'
      const expected = 'docs'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth(
      'should read a URL by the first row that takes it, before a stricter row written behind it',
      () => {
        const table = defineTable([
          { key: 'feed', main: 'https://example.com/feed?format={format}' },
          { key: 'rss', main: 'https://example.com/feed?format=rss' },
        ])
        const value = 'https://example.com/feed?format=rss'
        const expected = 'feed'
        const match = table.readUrl(value)

        expect(match?.key).toBe(expected)
      },
    )

    it('should return undefined where a check refuses a URL a template with an open tail reads', () => {
      const table = defineTable(
        [
          { key: 'post', main: 'https://example.com/{id}' },
          { key: 'page', main: 'https://example.com/{slug}{/tail*}' },
        ],
        { checks: { id: digitsRegex } },
      )
      const value = 'https://example.com/about'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should pass a URL a check refuses on to a template that writes its names in another order', () => {
      const table = defineTable([
        {
          key: 'post',
          main: 'https://example.com/feed?full&id={id}',
          checks: { id: digitsRegex },
        },
        { key: 'topic', main: 'https://example.com/feed?id={slug}&full' },
      ])
      const value = 'https://example.com/feed?full&id=news'
      const expected = 'topic'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth(
      'should return undefined where a check refuses a URL whose names join into the names of another template',
      () => {
        const table = defineTable([
          {
            key: 'post',
            main: 'https://example.com/feed?feedid={id}&type={type}',
            checks: { id: digitsRegex },
          },
          { key: 'topic', main: 'https://example.com/feed?feed={name}&idtype={kind}' },
        ])
        const value = 'https://example.com/feed?feedid=news&type=rss&feed=news&idtype=rss'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    it('should read nothing on a base where a host value with a port fails its check', () => {
      const table = defineTable(
        [
          { key: 'x', main: 'https://{host}{/base*}/p/{domain}' },
          { key: 'y', main: 'https://{domain}/y' },
        ],
        { checks: { domain: lettersRegex } },
      )
      const value = 'https://example.com/blog/p/a:8080'

      expect(table.readUrl(value, { base: '/blog' })).toBeUndefined()
    })
  })

  describe('buildUrl', () => {
    const pages = defineTable([
      { key: 'rss', main: 'https://example.com/feed' },
      { key: 'page', main: 'https://example.com/{page}' },
    ])

    it('should build a value whose name holds a hyphen', () => {
      const value = { 'node-id': '1:217' }
      const expected = 'https://example.com/n/1:217'

      expect(nodes.buildUrl('node', value)).toBe(expected)
    })

    it('should return undefined for a value whose name holds a hyphen and fails its check', () => {
      const value = { 'node-id': 'abc' }

      expect(nodes.buildUrl('node', value)).toBeUndefined()
    })

    it('should build a value whose URL the table reads as another key', () => {
      const value = { page: 'feed' }
      const expected = 'https://example.com/feed'

      expect(pages.buildUrl('page', value)).toBe(expected)
    })

    itBoth('should build a row whose URL a row of its key reads in another spelling', () => {
      const table = defineTable([
        { key: 'channel', main: 'https://example.com/feed?id=UC{channel}' },
        { key: 'channel', main: 'https://example.com/feed?id={channelId}' },
      ])
      const value = { channelId: 'UCabc' }
      const expected = 'https://example.com/feed?id=UCabc'

      expect(table.buildUrl('channel', value)).toBe(expected)
    })

    it('should build a main URL a row of another key reads ahead of its alias', () => {
      const table = defineTable(
        [
          { key: 'feed', main: 'https://example.com/news/{id}' },
          {
            key: 'page',
            main: 'https://example.com/{+raw}',
            aliases: ['https://example.com/legacy/{+raw}'],
          },
        ],
        { isFallThrough: true },
      )
      const value = { raw: 'news/5' }
      const expected = 'https://example.com/news/5'

      expect(table.buildUrl('page', value)).toBe(expected)
    })

    it('should build a main URL another template of its row reads as other values', () => {
      const table = defineTable([
        {
          key: 'raw',
          main: 'http://example.com/{+raw}',
          aliases: ['http://example.com/legacy/{+raw}'],
        },
      ])
      const value = { raw: 'legacy/x' }
      const expected = 'http://example.com/legacy/x'

      expect(table.buildUrl('raw', value)).toBe(expected)
    })

    it('should build a URL another key reads with www added', () => {
      const table = defineTable(
        [
          { key: 'feed', main: 'https://www.example.com/feed' },
          { key: 'page', main: 'https://example.com/{page}' },
        ],
        { lenient: { hostWww: true } },
      )
      const value = { page: 'feed' }
      const expected = 'https://example.com/feed'

      expect(table.buildUrl('page', value)).toBe(expected)
    })

    it('should build a URL another key reads with a trailing slash', () => {
      const table = defineTable(
        [
          { key: 'feed', main: 'https://example.com/feed/' },
          { key: 'page', main: 'https://example.com/{page}' },
        ],
        { lenient: { trailingSlash: true } },
      )
      const value = { page: 'feed' }
      const expected = 'https://example.com/feed'

      expect(table.buildUrl('page', value)).toBe(expected)
    })

    itBoth('should build a build-only row whose URL a row of another key reads', () => {
      const table = defineTable([
        { key: 'playlist', main: 'https://example.com/feed?list={listId}' },
        { key: 'videos', main: 'https://example.com/feed?list=UULF{channel}', isBuildOnly: true },
      ])
      const value = { channel: 'abc' }
      const expected = 'https://example.com/feed?list=UULFabc'

      expect(table.buildUrl('videos', value)).toBe(expected)
    })

    itBoth('should build a key whose template another key shares', () => {
      const table = defineTable([
        { key: 'library', main: 'https://example.com/rss?c={id}' },
        { key: 'posts', main: 'https://example.com/rss?c={id}' },
      ])
      const value = { id: '5' }
      const expected = 'https://example.com/rss?c=5'

      expect(table.buildUrl('posts', value)).toBe(expected)
    })

    it('should build a key whose template another key writes with another placeholder name', () => {
      const table = defineTable([
        { key: 'blog', main: 'https://{username}.example.org/feed' },
        { key: 'channel', main: 'https://{subdomain}.example.org/feed' },
      ])
      const value = { subdomain: 'alice' }
      const expected = 'https://alice.example.org/feed'

      expect(table.buildUrl('channel', value)).toBe(expected)
    })

    itBoth(
      'should build a key whose template another key writes with the query in another order',
      () => {
        const table = defineTable([
          { key: 'a', main: 'https://example.com/s?a={a}&b={b}' },
          { key: 'b', main: 'https://example.com/s?b={b}&a={a}' },
        ])
        const value = {
          a: '1',
          b: '2',
        }
        const expected = 'https://example.com/s?b=2&a=1'

        expect(table.buildUrl('b', value)).toBe(expected)
      },
    )

    it('should build a key whose template another key writes under another scheme', () => {
      const table = defineTable([
        { key: 'a', main: 'http://example.com/p/{id}' },
        { key: 'b', main: 'https://example.com/p/{id}' },
      ])
      const value = { id: '1' }
      const expected = 'https://example.com/p/1'

      expect(table.buildUrl('b', value)).toBe(expected)
    })

    it('should build each key whose template another key writes on another host', () => {
      const table = defineTable([
        { key: 'a', main: 'https://example.com/p/{id}' },
        { key: 'b', main: 'https://example.org/p/{id}' },
      ])
      const value = { id: '1' }

      expect(table.buildUrl('a', value)).toBe('https://example.com/p/1')
      expect(table.buildUrl('b', value)).toBe('https://example.org/p/1')
    })

    it('should build a value whose URL the table reads as its own key', () => {
      const value = { page: 'about' }
      const expected = 'https://example.com/about'

      expect(pages.buildUrl('page', value)).toBe(expected)
    })

    const journalHosts = defineTable([
      { key: 'journal', main: 'https://{journal}.example.com/feed' },
    ])

    const rowCheckedPages = defineTable([
      {
        key: 'page',
        main: 'https://example.org/page-{page}/RSS',
        aliases: ['https://example.org/RSS'],
        checks: { page: digitsRegex },
      },
      { key: 'page', main: 'https://example.org/pages/{page}' },
    ])

    const spacelessTags = defineTable([{ key: 'tag', main: 'https://example.com/tags/{tag}' }], {
      checks: { tag: (tag) => !tag.includes(' ') },
    })

    it('should write the main URL of a key', () => {
      const value = { videoId: 'x8abc' }
      const expected = 'https://www.example.com/embed/x8abc'

      expect(players.buildUrl('video', value)).toBe(expected)
    })

    it('should return undefined when the selector takes no row of the key', () => {
      const value = { videoId: 'x8abc' }
      const select = (row: PlayerRow) => {
        return row.ratio === '4/3'
      }
      const options: UrlBuildOptions<PlayerRow> = { select }

      expect(players.buildUrl('video', value, options)).toBeUndefined()
    })

    it('should throw for a key the table does not hold, whatever the selector', () => {
      const value = { videoId: 'x8abc' }
      const select = (row: PlayerRow) => {
        return row.ratio === '4/3'
      }
      const options: UrlBuildOptions<PlayerRow> = { select }
      const throwing = () => players.buildUrl('unknown', value, options)

      expect(throwing).toThrow('No row for unknown')
    })

    it('should return undefined for a selector that tells a row by identity', () => {
      const rows: Array<UrlRow> = [
        { key: 'item', main: 'https://example.com/items/{id}.rss' },
        { key: 'item', main: 'https://example.com/items/{id}.atom' },
      ]
      const table = defineTable(rows)
      const value = { id: '7' }
      const select = (row: UrlRow) => {
        return row === rows[1]
      }
      const options: UrlBuildOptions<UrlRow> = { select }

      expect(table.buildUrl('item', value, options)).toBeUndefined()
    })

    it('should write a host label in lowercase', () => {
      const value = { journal: 'Alice' }
      const expected = 'https://alice.example.com/feed'

      expect(journalHosts.buildUrl('journal', value)).toBe(expected)
    })

    it('should write a value under the value case mark in lowercase', () => {
      const value = {
        user: 'Alice',
        list: 'Reading',
      }
      const expected = 'https://example.com/lists/alice/Reading'

      expect(listed.buildUrl('list', value)).toBe(expected)
    })

    it('should keep a value under the value case mark whose check refuses the lowercase', () => {
      const value = { locale: 'en-US' }
      const expected = 'https://example.com/en-US/feed'

      expect(localized.buildUrl('posts', value)).toBe(expected)
    })

    it('should build nothing from a host label with a space', () => {
      const value = { journal: 'a b' }

      expect(journalHosts.buildUrl('journal', value)).toBeUndefined()
    })

    it('should build nothing from a host label holding a slash', () => {
      const value = { journal: 'attacker.example/x' }

      expect(journalHosts.buildUrl('journal', value)).toBeUndefined()
    })

    it('should build nothing from a host label holding an at sign', () => {
      const value = { journal: 'user@attacker' }

      expect(journalHosts.buildUrl('journal', value)).toBeUndefined()
    })

    it('should build nothing from a host holding a query', () => {
      const table = defineTable([{ key: 'site', main: '{scheme}://{host}{/base*}/feed' }])
      const value = {
        scheme: 'https',
        host: 'attacker.example?x=https://example.com',
      }

      expect(table.buildUrl('site', value)).toBeUndefined()
    })

    it('should write back the URL it read', () => {
      const value = 'https://www.example.com/embed/caf%C3%A9'
      const match = players.readUrl(value)

      expect(players.buildUrl('video', match?.values)).toBe(value)
    })

    itBoth('should write the query in the order the template writes it', () => {
      const value = { query: 'feeds' }
      const expected = 'https://example.com/feed?type=RSS&q=feeds'

      expect(unsorted.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should read back a passed name that opens on ? as it was built', () => {
      const table = defineTable([{ key: 'clip', main: 'https://example.com/v/{id}{?rest*}' }])
      const values = {
        id: 'a',
        rest: { '?x': '1' },
      }
      const url = table.buildUrl('clip', values)
      const expected = {
        values,
        isExactMatch: true,
      }

      expect(url && table.readUrl(url)).toMatchObject(expected)
    })

    itBoth('should build optional names alone without an empty first parameter', () => {
      const table = defineTable([{ key: 'list', main: 'https://ex.com/v/{id}{?a,b}' }])

      expect(table.buildUrl('list', { id: 'x', a: '1', b: '2' })).toBe('https://ex.com/v/x?a=1&b=2')
      expect(table.buildUrl('list', { id: 'x' })).toBe('https://ex.com/v/x')
    })

    itBoth('should write a value that is no text as its text', () => {
      const value = { id: true }
      const expected = 'https://example.com/items?id=true'

      // @ts-expect-error: This is for testing purposes.
      expect(moved.buildUrl('item', value)).toBe(expected)
    })

    it('should build nothing from a value that fails its check, not an alias without it', () => {
      const value = { page: 'about' }

      expect(checkedPages.buildUrl('page', value)).toBeUndefined()
    })

    it('should build the next row from a value its row check refuses', () => {
      const value = { page: 'about' }
      const expected = 'https://example.org/pages/about'

      expect(rowCheckedPages.buildUrl('page', value)).toBe(expected)
    })

    it('should build a value with an escape its check takes as given', () => {
      const value = { tag: 'a%20b' }
      const expected = 'https://example.com/tags/a%20b'

      expect(spacelessTags.buildUrl('tag', value)).toBe(expected)
    })

    it('should build values past ASCII in one host label as one punycode label', () => {
      const value = {
        a: 'café',
        b: 'café',
        c: 'café',
      }
      const expected = 'https://xn--caf-caf-caf-dbbee.example.com/feed'

      expect(labeledHosts.buildUrl('feed', value)).toBe(expected)
    })

    itBoth('should build nothing from text cut inside an emoji', () => {
      const value = { query: `news${'😀'.slice(0, 1)}` }

      expect(players.buildUrl('search', value, strict)).toBeUndefined()
    })
  })

  describe('buildUrls', () => {
    const schemeFeeds = defineTable([
      {
        key: 'feed',
        main: '{scheme}://example.com/feed/{id}',
        aliases: ['https://example.com/feed/{id}'],
      },
    ])

    itBoth('should list the main URL and every alias the values fill', () => {
      const value = { videoId: 'x8abc' }
      const expected: Array<string> = [
        'https://www.example.com/embed/x8abc',
        'https://example.net/x8abc',
        'https://www.example.com/player?video=x8abc',
      ]

      expect(players.buildUrls('video', value)).toEqual(expected)
    })

    itBoth('should write the query of every URL in the order the template writes it', () => {
      const value = { query: 'feeds' }
      const expected: Array<string> = [
        'https://example.com/feed?type=RSS&q=feeds',
        'https://old.example.com/feed?type=RSS&q=feeds',
      ]

      expect(unsorted.buildUrls('search', value)).toEqual(expected)
    })

    it('should return no URL when the values fill no row of the key', () => {
      const value = {}
      const expected: Array<string> = []

      expect(players.buildUrls('video', value)).toEqual(expected)
    })

    it('should list a URL two templates write once', () => {
      const value = {
        scheme: 'https',
        id: '1',
      }
      const expected: Array<string> = ['https://example.com/feed/1']

      expect(schemeFeeds.buildUrls('feed', value)).toEqual(expected)
    })

    it('should return no URL from a value that fails its check', () => {
      const value = { page: 'about' }
      const expected: Array<string> = []

      expect(checkedPages.buildUrls('page', value)).toEqual(expected)
    })

    itBoth('should build the first row of the key for a value that is a dot segment', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/posts/{id}' },
        { key: 'post', main: 'https://example.com/post?id={id}' },
      ])
      const value = { id: '..' }
      const expected = ['https://example.com/posts/..']

      expect(table.buildUrls('post', value)).toEqual(expected)
    })

    itBoth('should build the first row of the key for a reserved value with a space', () => {
      const table = defineTable([
        { key: 'go', main: 'https://example.com/go/{+target}' },
        { key: 'go', main: 'https://example.com/out?target={target}' },
      ])
      const value = { target: 'a b' }
      const expected = ['https://example.com/go/a%20b']

      expect(table.buildUrls('go', value)).toEqual(expected)
    })

    it('should build the main URL alone for a value an alias cannot write', () => {
      const table = defineTable([
        {
          key: 'posts',
          main: 'https://example.com/{username}/rss',
          aliases: ['https://{username}.example.com/rss'],
        },
      ])
      const value = { username: 'alice novak' }
      const expected = ['https://example.com/alice%20novak/rss']

      expect(table.buildUrls('posts', value)).toEqual(expected)
    })

    it('should build no URL of the key for a value holding a lone surrogate', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/posts/{id}' },
        { key: 'post', main: 'https://example.com/latest' },
      ])
      const value = { id: '\uD800' }

      expect(table.buildUrls('post', value)).toHaveLength(0)
    })

    it('should build no URL of the key for a value a later row refuses by a table check', () => {
      const table = defineTable(
        [
          { key: 'feed', main: 'https://example.com/{user}/feed' },
          { key: 'feed', main: 'https://example.com/{user}/{format}.xml' },
        ],
        { checks: { format: formatRegex } },
      )
      const value = {
        user: 'alice',
        format: 'json',
      }

      expect(table.buildUrls('feed', value)).toHaveLength(0)
    })

    it('should list the URLs of the first row of the key that builds one', () => {
      const table = defineTable([
        { key: 'feed', main: 'https://example.com/{user}/feed' },
        { key: 'feed', main: 'https://example.com/feed' },
      ])
      const expected = ['https://example.com/feed']

      expect(table.buildUrls('feed')).toEqual(expected)
    })
  })

  describe('forSite', () => {
    const tenantSites = defineTable([{ key: 'blog', main: 'https://{blog}.{domain}/feed' }], {
      hosts: { tenant: ['example.com'] },
    })

    it('should fill the tenant domain from a page on a listed domain', () => {
      const value = { blog: 'bob' }
      const expected = 'https://bob.example.com/feed'
      const built = tenantSites.forSite('https://alice.example.com/')?.buildUrl('blog', value)

      expect(built).toBe(expected)
    })

    it('should fill no tenant domain from a page on a domain the list does not name', () => {
      const value = { blog: 'bob' }
      const built = tenantSites.forSite('https://other.org/')?.buildUrl('blog', value)

      expect(built).toBeUndefined()
    })

    it('should return undefined for a page URL that is not http', () => {
      const value = 'mailto:alice@example.com'

      expect(unsorted.forSite(value)).toBeUndefined()
    })

    itBoth('should write the query of a URL built for a page in the template order', () => {
      const value = 'https://example.com/about'
      const expected = 'https://example.com/index.php?type=rss&format=feed'
      const page = unsorted.forSite(value)

      expect(page?.buildUrl('site')).toBe(expected)
    })

    itBoth('should write the query of every URL built for a page in the template order', () => {
      const value = 'https://example.com/about'
      const expected: Array<string> = ['https://example.com/index.php?type=rss&format=feed']
      const page = unsorted.forSite(value)

      expect(page?.buildUrls('site')).toEqual(expected)
    })

    it('should fill a host of one placeholder named domain with the page host', () => {
      const value = 'https://alice.example.com/about'
      const expected = 'https://alice.example.com/feed'
      const page = domainFeeds.forSite(value)

      expect(page?.buildUrl('site')).toBe(expected)
    })

    it('should fill the scheme and host slots of any name', () => {
      const value = 'http://example.org/about'
      const expected = 'http://example.org/feed'
      const table = defineTable([{ key: 'feed', main: '{proto}://{site}/feed' }])
      const page = table.forSite(value)

      expect(page?.buildUrl('feed')).toBe(expected)
    })

    describe('on a page whose host a check refuses', () => {
      const showFeeds = defineTable(
        [
          {
            key: 'podcast',
            main: 'https://feeds.example.com/{showId}/rss',
            aliases: ['{scheme}://{host}/rss'],
          },
        ],
        {
          hosts: { tenant: ['example.com'] },
          checks: { host: (host) => !isAnyOf(host, 'sites.example.com') },
        },
      )

      it('should build a template that writes no host', () => {
        const value = 'https://sites.example.com/12345/episode'
        const params = { showId: '12345' }
        const expected = 'https://feeds.example.com/12345/rss'
        const page = showFeeds.forSite(value)

        expect(page?.buildUrl('podcast', params)).toBe(expected)
      })

      it('should return undefined for the host the caller gives', () => {
        const value = 'https://sites.example.com/12345/episode'
        const params = {
          showId: '12345',
          host: 'sites.example.com',
        }
        const page = showFeeds.forSite(value)

        expect(page?.buildUrl('podcast', params)).toBeUndefined()
      })
    })

    it('should leave a path value named after a host slot to the caller', () => {
      const value = 'https://example.org/about'
      const table = defineTable([{ key: 'feed', main: '{scheme}://{site}/domain/{domain}/feed' }])
      const page = table.forSite(value)

      expect(page?.buildUrl('feed')).toBeUndefined()
    })

    it('should leave a path value named undefined to the caller on a template with no host slot', () => {
      const value = 'https://example.com/about'
      const table = defineTable([{ key: 'feed', main: 'https://example.com/{undefined}/feed' }])
      const page = table.forSite(value)

      expect(page?.buildUrl('feed')).toBeUndefined()
    })

    it('should check an IPv6 host of the page without its port', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://{host}/feed',
          checks: { host: (host) => host === '[::1]' },
        },
      ])
      const value = 'http://[::1]:8080/'
      const expected = 'https://[::1]:8080/feed'

      const site = table.forSite(value)

      expect(site?.buildUrl('feed', {})).toBe(expected)
    })

    it('should build an alias another template of the row reads where the site gives the host', () => {
      const table = defineTable(
        [{ key: 'posts', main: 'https://{host}/{category}', aliases: ['https://{host}/feed'] }],
        { hosts: { exact: ['example.com'] }, isFallThrough: true },
      )
      const expected = ['https://example.com/feed']
      const built = table.forSite('https://example.com/')?.buildUrls('posts')

      expect(built).toEqual(expected)
    })
  })

  describe('hosts', () => {
    it('should list the hosts the rows write, then each entry hosts lists, each once', () => {
      const isTestedHost = (host: string) => host === 'tested.example'
      const table = defineTable(
        [
          { key: 'blog', main: 'https://{user}.example.com/feed' },
          { key: 'cdn', main: 'https://{region}-cdn.example.net/{id}' },
          {
            key: 'fixed',
            main: 'https://Feeds.example.org/{id}',
            aliases: ['https://example.org/{id}'],
          },
        ],
        {
          hosts: {
            exact: ['example.org', exampleSuffixRegex],
            subdomain: [isTestedHost],
            tenant: ['example.com'],
          },
        },
      )
      const expected = [
        'example.com',
        'example.net',
        'feeds.example.org',
        'example.org',
        exampleSuffixRegex,
        isTestedHost,
      ]

      expect(table.hosts).toEqual(expected)
    })

    it('should list no host for a host of one placeholder, a single fixed label or a build-only row', () => {
      const table = defineTable([
        { key: 'site', main: '{scheme}://{host}/rss' },
        { key: 'www', main: 'https://www.{name}.com/rss' },
        { key: 'built', main: 'https://build.example.io/{id}', isBuildOnly: true },
      ])

      expect(table.hosts).toHaveLength(0)
    })

    it('should list the host without www beside a www host a row writes under hostWww', () => {
      const table = defineTable(
        [
          {
            key: 'show',
            main: 'https://www.example.com/{id}',
            aliases: ['https://player.example.com/{id}'],
          },
        ],
        { lenient: { hostWww: true } },
      )
      const expected = ['www.example.com', 'player.example.com', 'example.com']

      const read = table.readUrl('https://example.com/1')

      expect(table.hosts).toEqual(expected)
      expect(read?.key).toBe('show')
    })

    it('should list the host without www beside a www host hosts.exact lists under hostWww', () => {
      const table = defineTable([{ key: 'site', main: '{scheme}://{host}/rss/{id}' }], {
        hosts: { exact: ['www.example.org', exampleSuffixRegex] },
        lenient: { hostWww: true },
      })
      const expected = ['www.example.org', exampleSuffixRegex, 'example.org']

      const read = table.readUrl('https://example.org/rss/1')

      expect(table.hosts).toEqual(expected)
      expect(read?.key).toBe('site')
    })

    it('should list no twin for a domain behind a placeholder under hostWww', () => {
      const table = defineTable([{ key: 'blog', main: 'https://{user}.www.example.com/{id}' }], {
        lenient: { hostWww: true },
      })
      const expected = ['www.example.com']

      expect(table.hosts).toEqual(expected)
      expect(table.readUrl('https://alice.example.com/1')).toBeUndefined()
    })

    it('should list no host without www when hostWww is off', () => {
      const table = defineTable([{ key: 'show', main: 'https://www.example.com/{id}' }])
      const expected = ['www.example.com']

      expect(table.hosts).toEqual(expected)
      expect(table.readUrl('https://example.com/1')).toBeUndefined()
    })
  })

  describe('isOwnHost', () => {
    const ownRows: Array<UrlRow> = [
      { key: 'blog', main: 'https://{user}.example.com/feed' },
      { key: 'site', main: '{scheme}://{host}/rss' },
      { key: 'fixed', main: 'https://feeds.example.net/{id}' },
      { key: 'built', main: 'https://build.example.io/{id}', isBuildOnly: true },
    ]
    const ownHosts: UrlHosts = {
      exact: ['example.org', exampleSuffixRegex],
      subdomain: ['example.edu', (host) => host === 'tested.example'],
      tenant: ['example.com'],
    }
    const owned = defineTable(ownRows, { hosts: ownHosts })

    it('should return false for a host that only holds an unanchored tested pattern', () => {
      const table = defineTable(ownRows, { hosts: { exact: [capitalExampleOrgRegex] } })
      const values = ['https://notexample.org/about', 'https://example.org.example.net/about']

      expect(values.map((value) => table.isOwnHost(value))).toEqual([false, false])
    })

    it('should return false for an exact host with www, which needs the www mark', () => {
      const value = 'https://www.example.org/about'

      expect(owned.isOwnHost(value)).toBe(false)
    })

    it('should return true for a host a pattern entry takes', () => {
      const value = 'https://example.de/about'

      expect(owned.isOwnHost(value)).toBe(true)
    })

    it('should return true for a host under a subdomain entry at any depth', () => {
      const value = 'https://a.b.example.edu/about'

      expect(owned.isOwnHost(value)).toBe(true)
    })

    it('should return true for a host a function entry takes', () => {
      const value = 'https://x.tested.example/about'

      expect(owned.isOwnHost(value)).toBe(true)
    })

    it('should return true for one label under a tenant domain', () => {
      const value = 'https://alice.example.com/about'

      expect(owned.isOwnHost(value)).toBe(true)
    })

    it('should return whether a function entry takes the tenant domain behind a tenant label', () => {
      const table = defineTable([{ key: 'blog', main: 'https://{user}.{domain}/feed' }], {
        hosts: { tenant: [(domain) => domain === 'example.net'] },
      })

      expect(table.isOwnHost('https://alice.example.net/about')).toBe(true)
      expect(table.isOwnHost('https://alice.other.net/about')).toBe(false)
    })

    it('should return false for the apex of a tenant domain', () => {
      const value = 'https://example.com/about'

      expect(owned.isOwnHost(value)).toBe(false)
    })

    it('should return false for www in front of a tenant label without the tenant www mark', () => {
      const value = 'https://www.alice.example.com/feed'
      const table = defineTable([ownRows[0]], { hosts: ownHosts })

      expect(table.isOwnHost(value)).toBe(false)
    })

    it('should return false for www in front of a tenant label a row of one placeholder reads', () => {
      const value = 'https://www.alice.example.com/about'

      expect(owned.isOwnHost(value)).toBe(false)
    })

    it('should return true for www in front of a tenant label under the tenant www mark', () => {
      const value = 'https://www.alice.example.com/about'
      const table = defineTable(ownRows, { hosts: ownHosts, lenient: { tenantWww: true } })

      expect(table.isOwnHost(value)).toBe(true)
    })

    it('should return false for the bare tenant domain where www can be a tenant', () => {
      const value = 'https://example.com/about'
      const table = defineTable(ownRows, { hosts: ownHosts, isWwwTenant: true })

      expect(table.isOwnHost(value)).toBe(false)
    })

    it('should return true for www on a tenant domain where www can be a tenant', () => {
      const value = 'https://www.example.com/about'
      const table = defineTable(ownRows, { hosts: ownHosts, isWwwTenant: true })

      expect(table.isOwnHost(value)).toBe(true)
    })

    it('should return false for a host a row writes with www, which needs the www mark', () => {
      const value = 'https://www.feeds.example.net/about'

      expect(owned.isOwnHost(value)).toBe(false)
    })

    it('should return false for a host only a build-only row writes', () => {
      const value = 'https://build.example.io/about'

      expect(owned.isOwnHost(value)).toBe(false)
    })

    it('should return false for a host no row reads', () => {
      const value = 'https://other.com/about'

      expect(owned.isOwnHost(value)).toBe(false)
    })

    it('should return false for any host of a table without hosts', () => {
      const value = 'https://example.org/rss'
      const table = defineTable([{ key: 'site', main: '{scheme}://{host}/rss' }])

      expect(table.isOwnHost(value)).toBe(false)
    })

    it('should return false for a URL that does not parse', () => {
      const value = 'not a url'

      expect(owned.isOwnHost(value)).toBe(false)
    })

    it('should return true for a host an exact pattern with the i flag takes in another case', () => {
      const table = defineTable([{ key: 'post', main: 'https://{host}/posts/{id}' }], {
        hosts: { exact: [upperApexHostRegex] },
      })
      const value = 'https://example.com/posts/1'

      expect(table.isOwnHost(value)).toBe(true)
    })

    it('should return false for a host an exact pattern without the i flag spells in capitals', () => {
      const table = defineTable([{ key: 'post', main: 'https://{host}/posts/{id}' }], {
        hosts: { exact: [casedApexHostRegex] },
      })
      const value = 'https://example.com/posts/1'

      expect(table.isOwnHost(value)).toBe(false)
    })
  })

  describe('getMainUrl', () => {
    itBoth('should write a value whose name holds a hyphen from a URL in a query value', () => {
      const value = 'https://example.com/embed?url=https://example.com/file/abc?node-id=1:217'
      const expected = 'https://example.com/file/abc?node-id=1:217'

      expect(nodes.getMainUrl(value)).toBe(expected)
    })

    it('should write an alias as the main URL its row shares with an earlier row', () => {
      const value = 'https://a.example.com/1-hello/embed'
      const expected = 'https://a.example.com/1-hello'

      expect(sharedMains.getMainUrl(value)).toBe(expected)
    })

    it('should write an alias strictly as the main URL its row shares with an earlier row', () => {
      const value = 'https://a.example.com/1-hello/embed'
      const expected = 'https://a.example.com/1-hello'

      expect(sharedMains.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    it('should write the main URL of the earlier row that shares it', () => {
      const value = 'http://a.example.com/1-hello'
      const expected = 'https://a.example.com/1-hello'

      expect(sharedMains.getMainUrl(value)).toBe(expected)
    })

    it('should write the main URL that another row of its key writes as its own', () => {
      const value = 'https://example.com/us/podcast/id1'
      const expected = 'https://embed.example.com/us/podcast/1'

      expect(keyMains.getMainUrl(value)).toBe(expected)
    })

    it('should write strictly the main URL that another row of its key writes as its own', () => {
      const value = 'https://example.com/us/podcast/id1'
      const expected = 'https://embed.example.com/us/podcast/1'

      expect(keyMains.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    it('should return undefined for a main URL that a row of another key reads', () => {
      const value = 'https://example.com/gb/podcast/id1'

      expect(keyMains.getMainUrl(value)).toBeUndefined()
    })

    it('should write an alias on another host as the main URL', () => {
      const value = 'https://example.com/alice/rss20.xml'
      const expected = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should write an alias under another scheme and file name as the main URL', () => {
      const value = 'http://example.com/alice/rss.xml'
      const expected = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should keep the tenant of an alias', () => {
      const value = 'https://alice.example.org/atom.xml'
      const expected = 'https://alice.example.org/feeds/posts/default'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write the query the main URL sets itself', () => {
      const value = 'https://alice.example.org/rss.xml'
      const expected = 'https://alice.example.org/feeds/posts/default?alt=rss'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should keep a parameter neither URL names', () => {
      const value = 'https://example.com/alice/rss20.xml?max-results=5&start-index=1'
      const expected = 'https://feeds.example.com/alice/rss20.xml?max-results=5&start-index=1'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep a parameter after the query the main URL sets itself', () => {
      const value = 'https://alice.example.org/rss.xml?max-results=5'
      const expected = 'https://alice.example.org/feeds/posts/default?alt=rss&max-results=5'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep a parameter the main URL does not name under strict encoding', () => {
      const table = defineTable([{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }])
      const value = 'https://ex.com/v/a?t=1&x=2'
      const expected = 'https://ex.com/v/a?t=1&x=2'

      expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    itBoth('should drop the parameters of an alias when the table keeps none', () => {
      const option = isFragmentPart() ? { isFragmentKept: false } : { isQueryKept: false }
      const table = defineTable(
        [{ key: 'clip', main: 'https://ex.com/v/{id}', aliases: ['https://ex.com/w/{id}?t={t}'] }],
        option,
      )
      const value = 'https://ex.com/w/a?t=30&x=1'
      const expected = 'https://ex.com/v/a'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth('should drop an empty first parameter from the main URL', () => {
      const table = defineTable([{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }])
      const value = 'https://ex.com/v/a?&t=1'
      const expected = 'https://ex.com/v/a?t=1'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep an optional name given alone from an alias without parameters', () => {
      const table = defineTable([
        { key: 'post', main: 'https://ex.com/p{?a,comments}', aliases: ['https://old.ex.com/p'] },
      ])
      const value = 'https://old.ex.com/p?comments'
      const expected = 'https://ex.com/p?comments'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write the strict main URL of optional names given no value', () => {
      const table = defineTable([{ key: 'watch', main: 'https://example.com/watch/{id}{?t}' }])
      const value = 'https://example.com/watch/abc'
      const expected = 'https://example.com/watch/abc'

      expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    it('should keep a pair behind a doubled ? as a pair named with ?', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed?t={t}' }])
      const value = 'https://example.com/feed??x=1&t=1'

      expect(table.getMainUrl(value)).toBe('https://example.com/feed?t=1&?x=1')
      expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(
        'https://example.com/feed?t=1&%3Fx=1',
      )
    })

    it('should escape the ? of a pair behind a doubled ? in the strict main URL', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed' }])
      const value = 'https://example.com/feed??x=1'
      const expected = 'https://example.com/feed?%3Fx=1'

      expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    itBoth('should write a pair whose name holds a plus once in the strict main URL', () => {
      const table = defineTable([{ key: 'clip', main: 'https://example.com/v/{id}?a+b={x}' }])
      const value = 'https://example.com/v/1?a+b=2'
      const expected = 'https://example.com/v/1?a+b=2'

      expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    itBoth('should return undefined for an entity left in pairs only the main URL reads', () => {
      const table = defineTable(
        [
          {
            key: 'w',
            main: 'https://example.com/w/{id}?c={c}',
            aliases: ['https://example.com/v/{id}/{c}'],
          },
        ],
        { lenient: { ampersandEntity: true } },
      )
      const value = 'https://example.com/v/1/2?amp;x=1'

      expect(table.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should keep the pairs of an alias where only the other part is not kept', () => {
      const option = isFragmentPart() ? { isQueryKept: false } : { isFragmentKept: false }
      const table = defineTable(
        [
          {
            key: 'watch',
            main: 'https://example.com/watch/{t}',
            aliases: ['https://example.com/v?t={t}'],
          },
        ],
        option,
      )
      const value = 'https://example.com/v?t=30&note=x'
      const expected = 'https://example.com/watch/30?note=x'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should keep the part of an alias that reads none of it where only the other is not kept',
      () => {
        const option = isFragmentPart() ? { isQueryKept: false } : { isFragmentKept: false }
        const table = defineTable(
          [
            {
              key: 'watch',
              main: 'https://example.com/watch/{t}',
              aliases: ['https://example.com/v/{t}'],
            },
          ],
          option,
        )
        const value = 'https://example.com/v/30?t=30&note=x'
        const expected = 'https://example.com/watch/30?t=30&note=x'

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )

    it('should keep the encoding of a value', () => {
      const value = 'https://example.com/caf%C3%A9/rss20.xml'
      const expected = 'https://feeds.example.com/caf%C3%A9/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should keep the port of a host read from the URL', () => {
      const value = 'https://alice.example.net:8080/rss.xml'
      const expected = 'https://alice.example.net:8080/feed.xml'

      expect(hosted.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for an alias on a port the main URL cannot keep', () => {
      const value = 'https://example.com:8443/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for an alias with credentials', () => {
      const value = 'https://alice:secret@example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should keep an escape that is no UTF-8 in a path value', () => {
      const value = 'https://example.com/caf%E9/rss20.xml'
      const expected = 'https://feeds.example.com/caf%E9/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep an escape that is no UTF-8 in a query value', () => {
      const value = 'https://example.com/tags.rss?tag=%EA%EE%F2'
      const expected = 'https://feeds.example.com/tags.rss?tag=%EA%EE%F2'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should decode escaped brackets in a query value', () => {
      const value = 'https://example.com/tags.rss?tag=%5Bnews%5D'
      const expected = 'https://feeds.example.com/tags.rss?tag=[news]'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep the spaces around a query value', () => {
      const value = 'https://example.com/tags.rss?tag=%20news%20'
      const expected = 'https://feeds.example.com/tags.rss?tag=%20news%20'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should move a plain value from the path to the query', () => {
      const value = 'https://example.com/tag/news/rss.xml'
      const expected = 'https://feeds.example.com/tags.rss?tag=news'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should move an escaped value from the path to the query', () => {
      const value = 'https://example.com/tag/a%2Fb/rss.xml'
      const expected = 'https://feeds.example.com/tags.rss?tag=a/b'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should escape a plus of a path value moved to the query', () => {
      const value = 'https://example.com/tag/c++/rss.xml'
      const expected = 'https://feeds.example.com/tags.rss?tag=c%2B%2B'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for an own parameter given twice', () => {
      const value = 'https://example.com/tags.rss?tag=news&tag=sport'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for an own parameter under another case', () => {
      const value = 'https://example.com/tags.rss?Tag=news'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for an alias with its fixed text in another case', () => {
      const value = 'https://example.com/alice/RSS20.xml'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for an alias with a trailing slash it does not write', () => {
      const value = 'https://example.com/alice/rss20.xml/'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should write the main URL of an alias that differs from it by the trailing slash', () => {
      const value = 'https://example.com/feed'
      const expected = 'https://example.com/feed/'

      expect(slashAliases.getMainUrl(value)).toBe(expected)
    })

    it('should write a main URL under http as https', () => {
      const value = 'http://feeds.example.com/alice/rss20.xml'
      const expected = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a www the main URL does not write, which needs the www mark', () => {
      const value = 'https://www.feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should keep the values and the fragment of a main URL as given', () => {
      const value = 'http://feeds.example.com/alice/rss20.xml?a=1&b=%5B2%5D#top'
      const expected = 'https://feeds.example.com/alice/rss20.xml?a=1&b=%5B2%5D#top'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should write the optional pairs of a main URL in the order the template names them',
      () => {
        const table = defineTable([{ key: 'list', main: 'https://example.com/list{?page,limit}' }])
        const value = 'https://example.com/list?limit=5&page=2'
        const expected = 'https://example.com/list?page=2&limit=5'

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )

    it('should keep the order of the pairs a main URL keeps', () => {
      const value = 'http://feeds.example.com/alice/rss20.xml?b=%5B2%5D&a=1#top'
      const expected = 'https://feeds.example.com/alice/rss20.xml?b=%5B2%5D&a=1#top'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return a sorted main URL with one name in two cases as it is', () => {
      const value = 'https://feeds.example.com/alice/rss20.xml?tag=news&Tag=art'

      expect(spellings.getMainUrl(value)).toBe(value)
    })

    it('should sort 200 kB of parameters', () => {
      const value = `https://feeds.example.com/alice/rss20.xml?${'b=1&a=1&'.repeat(25000)}b=1`

      expect(spellings.getMainUrl(value)).toBe(value)
    })

    it('should read 200 kB of names with an escape', () => {
      const value = `https://feeds.example.com/alice/rss20.xml?${'%C3=1&a+b=1&'.repeat(16000)}%C3=1`

      expect(spellings.getMainUrl(value)).toBe(value)
    })

    itBoth('should write an alias as the URL its row builds', () => {
      const value = 'https://old.example.com/feed?q=feeds&type=RSS'
      const params = { query: 'feeds' }
      const expected = 'https://example.com/feed?type=RSS&q=feeds'

      expect(unsorted.getMainUrl(value)).toBe(expected)
      expect(unsorted.buildUrl('search', params)).toBe(expected)
    })

    itBoth('should keep a name holding + beside an own parameter of an alias', () => {
      const value = 'https://example.com/tags.rss?tag=news&tag+=art'
      const expected = 'https://feeds.example.com/tags.rss?tag=news&tag+=art'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep a name holding %20 beside an own parameter of an alias', () => {
      const value = 'https://example.com/tags.rss?tag=news&tag%20=art'
      const expected = 'https://feeds.example.com/tags.rss?tag=news&tag%20=art'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should keep the order of parameters under one name', () => {
      const value = 'http://feeds.example.com/alice/rss20.xml?tag=news&a=1&tag=art'
      const expected = 'https://feeds.example.com/alice/rss20.xml?tag=news&a=1&tag=art'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a main URL under http with a trailing slash', () => {
      const value = 'http://feeds.example.com/alice/rss20.xml/'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for a main URL under http with its fixed text in another case', () => {
      const value = 'http://feeds.example.com/alice/RSS20.xml'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should write an https URL under the http its main URL writes', () => {
      const value = 'https://legacy.example.com/feed.xml'
      const expected = 'http://legacy.example.com/feed.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a www host where www can be a tenant', () => {
      const value = 'https://www.example.org/rss.atom'

      expect(wwwTenants.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined when the URL gives a parameter of the main URL another value', () => {
      const value = 'https://alice.example.org/rss.xml?alt=json'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined when the URL escapes the name of a parameter of the main URL',
      () => {
        const value = 'https://alice.example.org/rss.xml?%61lt=rss'

        expect(spellings.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined when the URL writes the name of a parameter of the main URL in another case',
      () => {
        const value = 'https://alice.example.org/rss.xml?ALT=rss'

        expect(spellings.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth('should return undefined when the URL gives a parameter of the main URL twice', () => {
      const value = 'https://alice.example.org/rss.xml?alt=rss&alt=rss'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a value a parser would read as a dot segment', () => {
      const value = 'https://example.com/topics.rss?topic=..'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should move a value that holds a dot from the query to the path', () => {
      const value = 'https://example.com/topics.rss?topic=a.b'
      const expected = 'https://feeds.example.com/topic/a.b'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should encode the fixed text of a query value the main URL writes', () => {
      const value = 'https://example.com/user.xml?q=by:alice'
      const expected = 'https://feeds.example.com/user.xml?q=by:alice%20sort:time'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a main URL with fixed query text under http as https', () => {
      const value = 'http://feeds.example.com/user.xml?q=by:alice%20sort:time'
      const expected = 'https://feeds.example.com/user.xml?q=by:alice%20sort:time'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a fixed query value in another case', () => {
      const value = 'https://example.com/old?alt=RSS'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should write an alias with a flag parameter written with an equals sign', () => {
      const value = 'https://example.com/list.php?xml='
      const expected = 'https://feeds.example.com/list.rss'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a flag parameter given a space as its value', () => {
      const value = 'https://example.com/list.php?xml=%20'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for a name the alias holds twice under two values', () => {
      const value = 'https://example.com/si/ABC-1/ABC-2.xml'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should write an https alias as the main URL that writes http', () => {
      const value = 'https://new.example.com/feed'
      const expected = 'http://legacy.example.com/feed.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should write the main URL of a row of the same key that reads it first', () => {
      const table = defineTable([
        { key: 'podcast', main: 'http://example.com/us/podcast/{id}' },
        {
          key: 'podcast',
          main: '{scheme}://example.com/{locale}/podcast/{id}',
          aliases: ['{scheme}://old.example.com/{locale}/{id}'],
        },
      ])
      const value = 'https://old.example.com/us/1'
      const expected = 'http://example.com/us/podcast/1'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should write http in a strict main URL of a template that writes http', () => {
      const value = 'https://legacy.example.com/feed.xml'
      const expected = 'http://legacy.example.com/feed.xml'

      expect(spellings.getMainUrl(value, strict)).toBe(expected)
    })

    it('should keep the port in a strict main URL', () => {
      const value = 'http://feeds.example.com:8080/alice/rss20.xml'

      expect(spellings.getMainUrl(value, strict)).toBe(value)
    })

    it('should return a main URL that writes http, under http, as it is', () => {
      const value = 'http://legacy.example.com/feed.xml'

      expect(spellings.getMainUrl(value)).toBe(value)
    })

    it('should return a main URL on a port as it is', () => {
      const value = 'http://feeds.example.com:8080/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(value)
    })

    it('should write a main URL with a tenant in its host under http as https', () => {
      const value = 'http://alice.example.org/feeds/posts/default'
      const expected = 'https://alice.example.org/feeds/posts/default'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should drop an empty query from a main URL', () => {
      const value = 'https://feeds.example.com/alice/rss20.xml?'
      const expected = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should drop an empty query from a main URL it writes as https', () => {
      const value = 'http://feeds.example.com/alice/rss20.xml?'
      const expected = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should write an alias on the apex where www can be a tenant', () => {
      const value = 'https://example.org/rss.atom'
      const expected = 'https://example.org/rss'

      expect(wwwTenants.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write the main URL when the URL gives its parameter the same value', () => {
      const value = 'https://alice.example.org/rss.xml?alt=rss'
      const expected = 'https://alice.example.org/feeds/posts/default?alt=rss'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a value that leaves a single dot as a segment', () => {
      const value = 'https://example.com/t/..rss'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for an escaped dot segment', () => {
      const value = 'https://example.com/t/%2E%2e.rss'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should write an http alias of a main URL that writes http', () => {
      const value = 'http://new.example.com/feed'
      const expected = 'http://legacy.example.com/feed.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return a main URL only a parser respells as the parser writes it', () => {
      const value = 'HTTPS://FEEDS.EXAMPLE.COM/alice/rss20.xml'
      const expected = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should write an alias on a host the table lists', () => {
      const value = 'https://alice.example.net/rss.xml'
      const expected = 'https://alice.example.net/feed.xml'

      expect(rooted.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a slash before the query of a main URL with no path', () => {
      const table = defineTable(
        [
          {
            key: 'site',
            main: '{scheme}://{host}{/base*}?format=feed',
            aliases: ['{scheme}://{host}{/base*}/index.php?format=feed'],
          },
        ],
        { hosts: { exact: ['example.com'] } },
      )
      const value = 'https://example.com/index.php?format=feed'
      const expected = 'https://example.com/?format=feed'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should drop an empty pair between kept parameters', () => {
      const value = 'https://example.com/alice/rss20.xml?a=1&&b=2'
      const expected = 'https://feeds.example.com/alice/rss20.xml?a=1&b=2'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for an alias value that holds the fixed text of the main URL', () => {
      const value = 'https://example.com/plain/Art/Alice_by_Bob'

      expect(movedBoards.getMainUrl(value)).toBeUndefined()
    })

    it('should write a value an alias moves into the host of the main URL in lowercase', () => {
      const value = 'https://example.com/blogs/Alice/feed'
      const expected = 'https://alice.example.com/feed'

      expect(tenantBlogs.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for an alias without a value the main URL needs', () => {
      const value = 'https://www.example.net/feeds/2399953/posts/default'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    it('should return a main URL as it is', () => {
      const value = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(value)
    })

    it('should return a main URL without its default port', () => {
      const value = 'https://feeds.example.com:443/alice/rss20.xml'
      const expected = 'https://feeds.example.com/alice/rss20.xml'

      expect(spellings.getMainUrl(value)).toBe(expected)
    })

    const mainUrlSources: Array<string> = [
      'https://example.com/alice/rss20.xml',
      'http://feeds.example.com/alice/rss20.xml',
      'HTTPS://FEEDS.EXAMPLE.COM/alice/rss20.xml',
      'https://feeds.example.com:443/alice/rss20.xml',
      'https://feeds.example.com/alice/rss20.xml?',
      'https://example.com/alice/rss20.xml?b=2&a=1#top',
      'https://example.com/tags.rss?tag=Hello!',
    ]

    it.each(mainUrlSources)('should give the main URL of %s as its own main URL', (value) => {
      const mainUrl = spellings.getMainUrl(value) ?? ''

      expect(spellings.getMainUrl(mainUrl)).toBe(mainUrl)
    })

    it.each(mainUrlSources)('should give the strict main URL of %s as its own', (value) => {
      const mainUrl = spellings.getMainUrl(value, strict) ?? ''

      expect(spellings.getMainUrl(mainUrl, strict)).toBe(mainUrl)
    })

    it('should give the main URL of a URL with a parameter it drops as its own main URL', () => {
      const value = 'https://old.example.com/alice?utm_source=newsletter'
      const mainUrl = bare.getMainUrl(value) ?? ''

      expect(bare.getMainUrl(mainUrl)).toBe(mainUrl)
    })

    it('should give the main URL with a value moved into its host as its own main URL', () => {
      const value = 'https://example.com/blogs/Alice/feed'
      const mainUrl = tenantBlogs.getMainUrl(value) ?? ''

      expect(tenantBlogs.getMainUrl(mainUrl)).toBe(mainUrl)
    })

    it('should return undefined for a URL no row takes', () => {
      const value = 'https://example.com/alice/about'

      expect(spellings.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should write a URL the main URL of its row leaves alone', () => {
      const value = 'https://example.com/feed?type=RSS&q=feeds'

      expect(unsorted.getMainUrl(value)).toBe(value)
    })

    itBoth('should keep the port of a URL its main template reads as given', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post?id={id}' }])
      const value = 'https://example.com:8080/post?id=1'
      const expected = 'https://example.com:8080/post?id=1'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a URL with a user name and no password', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed' }])
      const value = 'https://alice@example.com/feed'

      expect(table.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should keep a parameter of an alias the main URL does not name', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://example.com/feed',
          aliases: ['https://example.com/rss{?page}'],
        },
      ])
      const value = 'https://example.com/rss?page=2'
      const expected = 'https://example.com/feed?page=2'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    describe('with an alias that ends in an open tail', () => {
      const rows = [
        {
          key: 'app',
          main: 'https://store.example.com/app/{id}',
          aliases: ['https://store.example.com/app/{id}{/tail*}'],
        },
      ]
      const apps = defineTable(rows)

      it('should drop a tail of one segment', () => {
        const value = 'https://store.example.com/app/10/Counter_Strike'
        const expected = 'https://store.example.com/app/10'

        expect(apps.getMainUrl(value)).toBe(expected)
      })

      it('should drop a tail of two segments', () => {
        const value = 'https://store.example.com/app/10/Counter_Strike/reviews'
        const expected = 'https://store.example.com/app/10'

        expect(apps.getMainUrl(value)).toBe(expected)
      })

      it('should drop a bare trailing slash', () => {
        const value = 'https://store.example.com/app/10/'
        const expected = 'https://store.example.com/app/10'

        expect(apps.getMainUrl(value)).toBe(expected)
      })

      it('should keep a query behind the tail', () => {
        const value = 'https://store.example.com/app/10/Counter_Strike?l=english'
        const expected = 'https://store.example.com/app/10?l=english'

        expect(apps.getMainUrl(value)).toBe(expected)
      })

      it('should drop a query behind the tail under isQueryKept false', () => {
        const table = defineTable(rows, { isQueryKept: false })
        const value = 'https://store.example.com/app/10/Counter_Strike?l=english'
        const expected = 'https://store.example.com/app/10'

        expect(table.getMainUrl(value)).toBe(expected)
      })

      it('should drop the tail in a strict build', () => {
        const value = 'https://store.example.com/app/10/Counter_Strike'
        const expected = 'https://store.example.com/app/10'

        expect(apps.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
      })

      it('should return undefined for a tail where the main URL ends in one too', () => {
        const table = defineTable([
          {
            key: 'app',
            main: 'https://store.example.com/app/{id}{/tail*}',
            aliases: ['https://store.example.com/games/{id}{/tail*}'],
          },
        ])
        const value = 'https://store.example.com/games/10/Counter_Strike'

        expect(table.getMainUrl(value)).toBeUndefined()
      })
    })
  })

  describe('with a parameter that tells rows apart', () => {
    itBoth('should read the row that sets the value', () => {
      const value = 'https://example.com/feed?alt=rss'
      const expected = 'https://example.com/feed?alt=rss{&max-results}'
      const main = formats.readUrl(value)?.row.main

      expect(main).toBe(expected)
    })

    itBoth('should return undefined for a value no row lists', () => {
      const value = 'https://example.com/feed?alt=rss2'

      expect(formats.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should read a row with an open tail that sets the value behind a row without it',
      () => {
        const value = 'https://example.com/ann/hello?alt=rss'
        const expected = 'feed'
        const match = tailFeeds.readUrl(value)

        expect(match?.key).toBe(expected)
      },
    )

    itBoth('should return undefined for a value no row with an open tail lists', () => {
      const value = 'https://example.com/ann/hello?alt=json'

      expect(tailFeeds.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a listed value in another case', () => {
      const value = 'https://example.com/feed?alt=RSS'

      expect(formats.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a value no row lists under a name in another case', () => {
      const value = 'https://example.com/feed?ALT=rss2'

      expect(formats.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a listed value beside one no row lists', () => {
      const value = 'https://example.com/feed?alt=rss&alt=rss2'

      expect(formats.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a value no row lists on an alias', () => {
      const value = 'https://example.com/rss.xml?alt=rss2'

      expect(formats.readUrl(value)).toBeUndefined()
    })

    itBoth('should read an alias with the value its row sets', () => {
      const value = 'https://example.com/rss.xml?alt=rss'
      const expected = 'https://example.com/feed?alt=rss'

      expect(formats.getMainUrl(value)).toBe(expected)
    })

    itBoth('should read a URL with a parameter no row sets', () => {
      const value = 'https://example.com/feed?page=2'
      const expected = 'https://example.com/feed{?max-results}'
      const main = formats.readUrl(value)?.row.main

      expect(main).toBe(expected)
    })

    itBoth('should return undefined for a value only a row of another key on the path sets', () => {
      const value = 'https://example.com/feed?type=other'

      expect(routes.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return no main URL for a value only a row of another key on the path sets',
      () => {
        const value = 'http://example.com/feed?type=other'

        expect(routes.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth('should read any value on a row that takes the parameter as a value', () => {
      const value = 'https://example.com/list?sort=old'
      const expected = 'https://example.com/list?sort={sort}'
      const main = routes.readUrl(value)?.row.main

      expect(main).toBe(expected)
    })

    itBoth('should read any value of a parameter the table keeps', () => {
      const value = 'https://example.com/feed?alt=rss2'
      const expected = 'https://example.com/feed{?alt}'
      const main = keptFormats.readUrl(value)?.row.main

      expect(main).toBe(expected)
    })

    itBoth(
      'should return no main URL for an alias whose parameter picks another row on the main path',
      () => {
        const value = 'https://example.com/rss?type=comments'

        expect(routes.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth('should read a parameter another path sets as a parameter of no row', () => {
      const value = 'https://example.com/list?sort=new&type=other'
      const expected = 'list'
      const key = routes.readUrl(value)?.key

      expect(key).toBe(expected)
    })

    itBoth('should return undefined for a value a template with a placeholder path sets', () => {
      const value = 'https://example.com/news/feed?type=other'

      expect(sections.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for a value a template on the host without www sets, given with www under the www mark',
      () => {
        const table = defineTable(wwwRoutes.rows, { lenient: { hostWww: true } })
        const value = 'https://www.example.com/feed?type=other'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth('should return undefined for a value a template on the host without www sets', () => {
      const value = 'https://example.com/feed?type=other'

      expect(wwwRoutes.readUrl(value)).toBeUndefined()
    })

    itBoth('should read 200 kB of a listed value', () => {
      const value = `https://example.com/feed?alt=rss${'&alt=rss'.repeat(25000)}`
      const match = formats.readUrl(value)

      expect(match?.key).toBe('posts')
    })

    itBoth('should return no main URL for a value no row lists', () => {
      const value = 'http://example.com/feed?alt=rss2'

      expect(formats.getMainUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for a parameter a template on the path sets beside a shared one',
      () => {
        const table = defineTable([
          { key: 'rss', main: 'https://example.com/feed?format=rss' },
          { key: 'comments', main: 'https://example.com/feed?format=rss&type=comments' },
        ])
        const value = 'https://example.com/feed?format=rss&type=posts'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for a parameter a template on the path sets to the value of another',
      () => {
        const table = defineTable([
          { key: 'typed', main: 'https://example.com/feed?type=rss' },
          { key: 'formatted', main: 'https://example.com/feed?format=rss' },
        ])
        const value = 'https://example.com/feed?type=rss&format=atom'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )
  })

  describe('with a flag parameter written with an equals sign', () => {
    it('should not mark the URL as exact', () => {
      const value = 'https://feeds.example.com/list.php?xml='
      const match = flaggedMain.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should write the flag without the equals sign', () => {
      const value = 'https://feeds.example.com/list.php?xml='
      const expected = 'https://feeds.example.com/list.php?xml'

      expect(flaggedMain.getMainUrl(value)).toBe(expected)
    })

    it('should keep a question mark that opens the name of a parameter it writes behind the flag', () => {
      const value = 'https://feeds.example.com/list.php??page=2&xml='
      const expected = 'https://feeds.example.com/list.php?xml&?page=2'

      expect(flaggedMain.getMainUrl(value)).toBe(expected)
    })

    it('should write an alias that gives the flag of the main URL', () => {
      const value = 'https://example.com/list.rss?xml='
      const expected = 'https://feeds.example.com/list.php?xml'

      expect(flaggedMain.getMainUrl(value)).toBe(expected)
    })

    it('should not mark a flag given twice as exact', () => {
      const value = 'https://feeds.example.com/list.php?xml=&xml='
      const match = flaggedMain.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should write a flag with a value given twice in one spelling once', () => {
      const table = defineTable([
        { key: 'article', main: 'https://example.com/spip.php?article{id}' },
      ])
      const value = 'https://example.com/spip.php?article12&article12'
      const expected = 'https://example.com/spip.php?article12'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should return undefined for an alias that gives a value of the main URL with an equals sign after it',
      () => {
        const value = 'https://example.com/item/5?id=5='

        expect(moved.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for an alias that gives a parameter of the main URL an empty value',
      () => {
        const value = 'https://example.com/item/5?id='

        expect(moved.getMainUrl(value)).toBeUndefined()
      },
    )

    it('should write 200 kB of an alias that repeats a value of the main URL', () => {
      const value = `https://example.com/item/5?${'a&'.repeat(50000)}${'id=5&'.repeat(20000)}`

      expect(moved.getMainUrl(value)).toBeUndefined()
    })
  })

  describe('with pretty encoding', () => {
    const notes = defineTable([
      { key: 'note', main: 'https://example.com/notes/{title}' },
      { key: 'search', main: 'https://example.com/search?q={query}' },
    ])

    it('should write an escaped unreserved path value as the characters it stands for', () => {
      const value = { title: '%7Ealice' }
      const expected = 'https://example.com/notes/~alice'

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    it('should keep an escaped reserved character in a path value as an escape', () => {
      const value = { title: 'c%2B%2B' }
      const expected = 'https://example.com/notes/c%2B%2B'

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    it('should escape a plus in a path value', () => {
      const table = defineTable([{ key: 'tag', main: 'https://example.com/feeds/tag/{tag}' }])
      const value = { tag: 'c++' }
      const expected = 'https://example.com/feeds/tag/c%2B%2B'

      expect(table.buildUrl('tag', value)).toBe(expected)
    })

    itBoth('should escape a plus of a value the path and the query both write', () => {
      const table = defineTable([
        { key: 'thread', main: 'https://example.com/threads/{thread}.atom?thread_id={thread}' },
      ])
      const value = { thread: '12-a+b' }
      const expected = 'https://example.com/threads/12-a%2Bb.atom?thread_id=12-a%2Bb'

      expect(table.buildUrl('thread', value)).toBe(expected)
    })

    itBoth('should escape letters past ASCII in an optional query value and keep its colon', () => {
      const table = defineTable([{ key: 'view', main: 'https://example.com/?format=feed{&id}' }])
      const value = { id: '5:новости' }
      const expected =
        'https://example.com/?format=feed&id=5:%D0%BD%D0%BE%D0%B2%D0%BE%D1%81%D1%82%D0%B8'

      expect(table.buildUrl('view', value)).toBe(expected)
    })

    it('should decode an escaped sub-delimiter a path reads the same raw in a value', () => {
      const value = { title: 'Hello%21' }
      const expected = 'https://example.com/notes/Hello!'

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    itBoth(
      'should decode an escaped reserved character a query reads the same raw in a value',
      () => {
        const value = { query: 'a%2Cb' }
        const expected = 'https://example.com/search?q=a,b'

        expect(notes.buildUrl('search', value)).toBe(expected)
      },
    )

    itBoth('should keep an escaped ampersand in a query value', () => {
      const value = { query: 'a%26b' }
      const expected = 'https://example.com/search?q=a%26b'

      expect(notes.buildUrl('search', value)).toBe(expected)
    })

    it('should keep an escaped slash in a path value', () => {
      const value = { title: 'a%2Fb' }
      const expected = 'https://example.com/notes/a%2Fb'

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    it('should write a percent sign that starts no escape as an escape', () => {
      const value = { title: '50%' }
      const expected = 'https://example.com/notes/50%25'

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    it('should build a URL with an escape that is no UTF-8 as it reads', () => {
      const value = 'https://example.com/notes/%E0%A4%25A'
      const values = notes.readUrl(value)?.values ?? {}

      expect(notes.buildUrl('note', values)).toBe(value)
    })

    it('should read a caret in fixed text of the path as exact, as the build escapes it', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/^rss/{name}' }])
      const value = 'https://example.com/^rss/alice'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })
  })

  describe('with non-ASCII fixed text in the path', () => {
    const menus = defineTable([
      {
        key: 'menu',
        main: 'https://example.com/café/{id}',
        aliases: ['https://old.example.com/café/{id}'],
      },
    ])

    it('should build the fixed text percent-encoded', () => {
      const value = { id: 'lunch' }
      const expected = 'https://example.com/caf%C3%A9/lunch'

      expect(menus.buildUrl('menu', value)).toBe(expected)
    })

    it('should read a URL with the fixed text percent-encoded as exact', () => {
      const value = 'https://example.com/caf%C3%A9/lunch'
      const match = menus.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write the main URL of an alias with the fixed text percent-encoded', () => {
      const value = 'https://old.example.com/caf%C3%A9/lunch'
      const expected = 'https://example.com/caf%C3%A9/lunch'

      expect(menus.getMainUrl(value)).toBe(expected)
    })

    it('should write the main URL of an alias with the fixed text in lowercase hex', () => {
      const value = 'https://old.example.com/caf%c3%a9/lunch'
      const expected = 'https://example.com/caf%C3%A9/lunch'

      expect(menus.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with non-ASCII fixed text in another case', () => {
    it('should return undefined for a letter past ASCII in another case in the path', () => {
      const table = defineTable([{ key: 'menu', main: 'https://example.com/café/{id}' }])
      const value = 'https://example.com/caf%C3%89/lunch'

      expect(table.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for a letter past ASCII in another case in a query value',
      () => {
        const table = defineTable([{ key: 'menu', main: 'https://example.com/{id}?f=café' }])
        const value = 'https://example.com/lunch?f=caf%C3%89'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for a letter past ASCII in another case in a query name',
      () => {
        const table = defineTable([{ key: 'menu', main: 'https://example.com/{id}?café=1' }])
        const value = 'https://example.com/lunch?caf%C3%89=1'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    it('should return undefined for a letter past ASCII in another case in a flag', () => {
      const table = defineTable([{ key: 'menu', main: 'https://example.com/{id}?café' }])
      const value = 'https://example.com/lunch?caf%C3%89'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a letter past ASCII in another case in the fragment', () => {
      const table = defineTable([{ key: 'menu', main: 'https://example.com/app#!/café/{id}' }])
      const value = 'https://example.com/app#!/caf%C3%89/lunch'

      expect(table.readUrl(value)).toBeUndefined()
    })
  })

  describe('with a list in a slot of one value', () => {
    const items = defineTable([
      { key: 'item', main: 'https://example.com/items/{ids}' },
      { key: 'search', main: 'https://example.com/search?ids={ids}' },
    ])

    it('should write an item comma as an escape, apart from the commas between items', () => {
      const value = { ids: ['a,b', 'c'] }
      const expected = 'https://example.com/items/a%2Cb,c'

      expect(items.buildUrl('item', value)).toBe(expected)
    })

    it('should leave the empty items of a list out', () => {
      const value = { ids: ['a', '', 'b'] }
      const expected = 'https://example.com/items/a,b'

      expect(items.buildUrl('item', value)).toBe(expected)
    })

    itBoth('should write a list in a query value as its items joined by commas', () => {
      const value = { ids: ['a,b', 'c'] }
      const expected = 'https://example.com/search?ids=a%2Cb,c'

      expect(items.buildUrl('search', value)).toBe(expected)
    })

    itBoth(
      'should write an escaped item comma in a query value as the item comma it decodes to',
      () => {
        const value = { ids: ['a%2Cb', 'c'] }
        const expected = 'https://example.com/search?ids=a%2Cb,c'

        expect(items.buildUrl('search', value)).toBe(expected)
      },
    )

    it('should write a list strictly as its encoded items joined by commas', () => {
      const value = { ids: ['a,b', 'c!'] }
      const expected = 'https://example.com/items/a%2Cb,c%21'

      expect(items.buildUrl('item', value, strict)).toBe(expected)
    })
  })

  describe('with a map as a value', () => {
    const filters = defineTable([
      { key: 'slot', main: 'https://example.com/filter/{facets}' },
      { key: 'query', main: 'https://example.com/filter?f={facets}' },
    ])
    const listFilters = defineTable([{ key: 'list', main: 'https://example.com/filter{/facets*}' }])

    it('should write a map in a slot of one value as its names and values joined by commas', () => {
      const value = { facets: { lang: 'en', tag: 'a,b' } }
      const expected = 'https://example.com/filter/lang,en,tag,a%2Cb'

      expect(filters.buildUrl('slot', value)).toBe(expected)
    })

    it('should write a map in a list slot as one segment per name', () => {
      const value = { facets: { lang: 'en', tag: 'news' } }
      const expected = 'https://example.com/filter/lang=en/tag=news'

      expect(listFilters.buildUrl('list', value)).toBe(expected)
    })

    itBoth('should write a map in a query value as its names and values joined by commas', () => {
      const value = { facets: { lang: 'en', tag: 'news' } }
      const expected = 'https://example.com/filter?f=lang,en,tag,news'

      expect(filters.buildUrl('query', value)).toBe(expected)
    })

    it('should build nothing from a map with no name', () => {
      const value = { facets: {} }

      expect(filters.buildUrl('slot', value)).toBeUndefined()
    })
  })

  describe('with strict encoding', () => {
    const atHandles = defineTable([
      { key: 'feed', main: 'https://listed.example/@{username}/feed.rss' },
    ])

    const notes = defineTable([
      { key: 'note', main: 'https://example.com/notes/{title}' },
      { key: 'search', main: 'https://example.com/search?q=tag-{query}' },
      { key: 'docs', main: 'https://example.com/docs{/path*}' },
      { key: 'site', main: '{scheme}://{host}/notes/{title}' },
      { key: 'list', main: 'https://example.com/lists/{name}{?page,limit}' },
      { key: 'events', main: 'https://example.com/events?type=rss{&page}' },
    ])

    it('should keep the characters a path segment allows when left out', () => {
      const value = { title: "Hello World! (it's *new*)" }
      const expected = "https://example.com/notes/Hello%20World!%20(it's%20*new*)"

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    it('should escape a caret in a path value as a parser does', () => {
      const value = { title: '^rss' }
      const expected = 'https://example.com/notes/%5Erss'

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    it('should escape a quote in a query value as a parser does', () => {
      const value = { query: "it's" }
      const expected = 'https://example.com/search?q=tag-it%27s'

      expect(notes.buildUrl('search', value)).toBe(expected)
    })

    it('should encode every character outside the unreserved set in a path value', () => {
      const value = { title: "Hello World! (it's *new*)" }
      const expected = 'https://example.com/notes/Hello%20World%21%20%28it%27s%20%2Anew%2A%29'

      expect(notes.buildUrl('note', value, strict)).toBe(expected)
    })

    it('should encode a percent sign in a value, so the value reads back as given', () => {
      const value = { title: 'admin%2F' }
      const expected = 'https://example.com/notes/admin%252F'

      expect(notes.buildUrl('note', value, strict)).toBe(expected)
    })

    itBoth('should encode a query value and keep the fixed text around it', () => {
      const value = { query: 'a,b!' }
      const expected = 'https://example.com/search?q=tag-a%2Cb%21'

      expect(notes.buildUrl('search', value, strict)).toBe(expected)
    })

    it('should encode each segment of a list', () => {
      const value = { path: ['guide', 'first steps!'] }
      const expected = 'https://example.com/docs/guide/first%20steps%21'

      expect(notes.buildUrl('docs', value, strict)).toBe(expected)
    })

    it('should encode every spelling it builds', () => {
      const value = { title: 'Hello!' }
      const expected: Array<string> = ['https://example.com/notes/Hello%21']

      expect(notes.buildUrls('note', value, strict)).toEqual(expected)
    })

    it('should write the main URL of an alias with its values encoded', () => {
      const table = defineTable([
        {
          key: 'post',
          main: 'https://example.com/posts/{slug}',
          aliases: ['https://old.example.com/p/{slug}'],
        },
      ])
      const value = 'https://old.example.com/p/Hello!'
      const expected = 'https://example.com/posts/Hello%21'

      expect(table.getMainUrl(value, strict)).toBe(expected)
    })

    it('should write a main URL spelled the pretty way as the strict one', () => {
      const value = 'https://example.com/notes/Hello!'
      const expected = 'https://example.com/notes/Hello%21'

      expect(notes.getMainUrl(value, strict)).toBe(expected)
    })

    it('should return a main URL already spelled strictly as it is', () => {
      const value = 'https://example.com/notes/Hello%21'

      expect(notes.getMainUrl(value, strict)).toBe(value)
    })

    it('should write a plus sign in a query value as the space it reads as', () => {
      const value = 'https://example.com/search?q=tag-a+b!'
      const expected = 'https://example.com/search?q=tag-a%20b%21'

      expect(notes.getMainUrl(value, strict)).toBe(expected)
    })

    itBoth('should write each optional pair of a main URL once', () => {
      const value = 'http://example.com/lists/news?limit=5&page=2'
      const expected = 'https://example.com/lists/news?page=2&limit=5'

      expect(notes.getMainUrl(value, strict)).toBe(expected)
    })

    itBoth('should write a pair behind a fixed query once', () => {
      const value = 'http://example.com/events?page=2&type=rss'
      const expected = 'https://example.com/events?type=rss&page=2'

      expect(notes.getMainUrl(value, strict)).toBe(expected)
    })

    itBoth('should write an optional pair once beside empty pairs', () => {
      const value = 'http://example.com/lists/news?page=2&&'
      const expected = 'https://example.com/lists/news?page=2'

      expect(notes.getMainUrl(value, strict)).toBe(expected)
    })

    itBoth('should return a main URL with optional pairs already spelled strictly as it is', () => {
      const value = 'https://example.com/lists/news?page=2&limit=5'

      expect(notes.getMainUrl(value, strict)).toBe(value)
    })

    it('should keep fixed text of a main URL as the template writes it', () => {
      const value = 'http://listed.example/@alice/feed.rss'
      const expected = 'https://listed.example/@alice/feed.rss'

      expect(atHandles.getMainUrl(value, strict)).toBe(expected)
    })

    it('should spell a pair no row names strictly, split at its first equals sign', () => {
      const value = 'http://listed.example/@alice/feed.rss?ref=a=b'
      const expected = 'https://listed.example/@alice/feed.rss?ref=a%3Db'

      expect(atHandles.getMainUrl(value, strict)).toBe(expected)
    })

    it('should give the strict build of the same values', () => {
      const value = 'http://listed.example/@Ali%20ce!/feed.rss'
      const expected = 'https://listed.example/@Ali%20ce%21/feed.rss'

      expect(atHandles.getMainUrl(value, strict)).toBe(expected)
    })

    it('should keep an escape no UTF-8 decodes in a pair no row names', () => {
      const value = 'http://listed.example/@alice/feed.rss?tag=caf%E9'
      const expected = 'https://listed.example/@alice/feed.rss?tag=caf%E9'

      expect(atHandles.getMainUrl(value, strict)).toBe(expected)
    })

    it('should return undefined for a value holding an escape no UTF-8 decodes', () => {
      const value = 'https://example.com/notes/caf%E9'

      expect(notes.getMainUrl(value, strict)).toBeUndefined()
    })

    itBoth('should return undefined for a passed pair holding an escape no UTF-8 decodes', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search{?query*}' }])
      const value = 'https://example.com/search?q=caf%E9'

      expect(table.getMainUrl(value, strict)).toBeUndefined()
    })

    it('should keep an escape no UTF-8 decodes in a reserved value', () => {
      const table = defineTable([{ key: 'raw', main: 'https://example.com/p/{+path}/feed' }])
      const value = 'https://example.com/p/caf%E9/feed'

      expect(table.getMainUrl(value, strict)).toBe(value)
    })

    it('should return undefined for a value the strict build reads back as another', () => {
      const table = defineTable([{ key: 'raw', main: 'https://example.com/p/{+path}/feed' }])
      const value = 'https://example.com/p/a|b/feed'

      expect(table.getMainUrl(value, strict)).toBeUndefined()
    })

    it('should return undefined for a value the strict build reads back under another row', () => {
      const table = defineTable([
        {
          key: 'raw',
          main: 'https://example.com/p/{+path}/feed',
          checks: { path: lettersAndPipesRegex },
        },
        { key: 'other', main: 'https://example.com/p/{+path}/feed' },
      ])
      const value = 'https://example.com/p/a|b/feed'

      expect(table.getMainUrl(value, strict)).toBeUndefined()
    })

    describe('with every spelling the tables build', () => {
      type SpellingTable = {
        rows: Array<UrlRow>
        // biome-ignore lint/style/useConsistentMethodSignatures: A method takes a table of any key type.
        buildUrls(key: string, values: UrlValues, options?: UrlBuildOptions<UrlRow>): Array<string>
        readUrl: (
          url: string,
          options?: UrlReadOptions,
        ) => { key: string; values: UrlValues } | undefined
        getMainUrl: (url: string, options?: UrlWriteOptions) => string | undefined
      }
      const tables: Array<SpellingTable> = [
        players,
        spellings,
        rooted,
        wwwTenants,
        hosted,
        paged,
        formats,
        unsorted,
        routes,
        sections,
        wwwRoutes,
        keptFormats,
        bare,
        flaggedMain,
        moved,
        marked,
        localized,
        listed,
        ampersands,
        unmarkedAmpersands,
        ampersandRoutes,
        pipeEscapes,
        ampersandPairs,
        ampersandTags,
        ampersandItems,
        movedBoards,
        tenantBlogs,
        ampersandAlias,
        escapedName,
        semicolons,
        escapedSemicolons,
        equalsName,
        ampersandFlags,
        unmarkedSemicolons,
        nameFlags,
        uncheckedNameFlags,
        fixedFlagNames,
        checkedFlags,
        passedQueries,
        casedPassedQueries,
        slashed,
        rowSlashed,
        slashAliases,
        textCased,
        semicolonPassedQueries,
        entityPassedQueries,
        unkeptPassedQueries,
        escapedFlag,
        brokenName,
        brokenSecondName,
        alternativeChecked,
        mirrored,
        mirroredMarked,
        mirroredQuery,
        escapedPercentName,
        keptEscape,
        versions,
        checkedPaths,
        checkedNameCase,
        hostVersions,
        tenantBehindHost,
        slashTwins,
        fixedBeforeValue,
        rootFixedBeforeValue,
        tailFeeds,
        checkedByRegex,
        movedFormat,
        percentName,
        spaceAndPlusNames,
        letterAndEscapeNames,
        percentFlag,
        renamed,
        movedVersion,
        sharedPages,
        checkedSharedPages,
        atomFiles,
        labeledHosts,
        movedSharedPages,
        domainFeeds,
        atHandles,
        searchNotes,
        casedNames,
        looseChecks,
        threeValuePages,
        optionalPosts,
        unkeptFeeds,
        builtFeeds,
        commitFiles,
        snapshots,
        files,
        images,
        sizedImages,
        checkedImages,
        semicolonRests,
        keptAliases,
        unicodeHosts,
        capitalHosts,
        subdomainPlayers,
        apps,
        openPages,
        checkedOpenPages,
        tailCheckedPages,
        boards,
        topicBoards,
        openBoards,
        mixedBoards,
        fileFeeds,
        rowChecked,
        newsletters,
        playlists,
        journals,
        archives,
        rootChecked,
        fallThroughProfiles,
        sameShapeProfiles,
        fallThroughRowChecked,
        fallThroughIssues,
        fallThroughBlocks,
        sameShapeSelected,
        fallThroughSites,
        fallThroughRootProfiles,
        sameShapeRootProfiles,
        checkedTenants,
        checkedExact,
      ]
      const samples = [
        'Hello!',
        'a b',
        'a+b',
        'a|b',
        "it's",
        '100%',
        'caf%E9',
        'a/b',
        'a=b&c',
        'a;b',
        'amp;x',
        'café',
      ]
      const keptPairs = ['']
      const expressionRegex = /\{[+#./;?&]?([^}]+)\}/g
      const toValue = (name: string, sample: string): UrlValue => {
        if (name === 'scheme') {
          return 'https'
        }

        if (name === 'host') {
          return 'example.com'
        }

        return name.endsWith('*') ? [sample] : sample
      }
      const toValues = (row: UrlRow, sample: string): UrlValues => {
        const templates = [row.main, ...(row.aliases ?? [])].join(' ')
        const names = [...templates.matchAll(expressionRegex)].flatMap(([, list]) =>
          list.split(','),
        )

        return Object.fromEntries(
          names.map((name) => [name.replace('*', ''), toValue(name, sample)]),
        )
      }
      const withPair = (url: string, pair: string): string => {
        if (!pair) {
          return url
        }

        return `${url}${url.includes('?') ? '&' : '?'}${pair}`
      }
      const readBack = (table: SpellingTable, url: string) => {
        const match = table.readUrl(url)
        const refs = parseUrl(url)?.searchParams.getAll('ref')

        return {
          key: match?.key,
          values: match?.values,
          refs: refs?.map((ref) => ref.toLowerCase()),
        }
      }
      const toSources = (table: SpellingTable): Array<{ table: SpellingTable; url: string }> => {
        return table.rows
          .flatMap((row) =>
            samples.flatMap((sample) => table.buildUrls(row.key, toValues(row, sample))),
          )
          .flatMap((spelling) =>
            keptPairs.map((pair) => ({ table, url: withPair(spelling, pair) })),
          )
      }

      it('should read back the values of the URL it came from', () => {
        const value = tables.flatMap(toSources).flatMap(({ table, url }) => {
          const mainUrl = table.getMainUrl(url, strict)

          if (mainUrl === undefined) {
            return []
          }

          const sourceRead = readBack(table, table.getMainUrl(url) ?? url)
          const mainRead = readBack(table, mainUrl)

          return Bun.deepEquals(sourceRead, mainRead)
            ? []
            : [{ url, mainUrl, sourceRead, mainRead }]
        })
        const expected: typeof value = []

        expect(value).toEqual(expected)
      })
    })

    it('should encode a URL built for a page', () => {
      const value1 = 'https://example.org/about'
      const value2 = { title: 'Hello!' }
      const expected = 'https://example.org/notes/Hello%21'
      const site = notes.forSite(value1)

      expect(site?.buildUrl('site', value2, strict)).toBe(expected)
    })

    it('should build a strict reserved value with a question mark and quotes as given', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com/go/{+target}' }])
      const value = { target: "a?q='x'" }
      const expected = "https://example.com/go/a?q='x'"

      expect(table.buildUrl('go', value, { encoding: 'strict' })).toBe(expected)
    })

    it('should keep a parameter no row names in front of the fragment the main URL writes', () => {
      const table = defineTable([{ key: 'doc', main: 'https://example.com/docs/{page}{#section}' }])
      const value = 'https://example.com/docs/intro?lang=en#setup'
      const options: UrlWriteOptions = { encoding: 'strict' }
      const expected = 'https://example.com/docs/intro?lang=en#setup'

      expect(table.getMainUrl(value, options)).toBe(expected)
    })
  })

  describe('with the value case mark', () => {
    const markedCopies = defineTable(
      [
        { key: 'mirror', main: 'https://example.com/m/{user}/{user}' },
        { key: 'search', main: 'https://example.com/search{?q}' },
        { key: 'anchor', main: 'https://example.com/a/{user}#{user}' },
        { key: 'flag', main: 'https://example.com/f/{user}?u-{user}' },
        { key: 'locale', main: 'https://example.com/l/{locale}/{locale}' },
      ],
      {
        lenient: { valueCase: ['user', 'q', 'locale'] },
        checks: { locale: (value) => regionLocaleRegex.test(value) },
      },
    )

    const rowCheckedFormats = defineTable(
      [
        {
          key: 'feed',
          main: 'https://example.com/feed?format={format}',
          checks: { format: (format) => format === 'rss' },
        },
      ],
      { lenient: { valueCase: ['format'] } },
    )

    const countryCodes = defineTable(
      [
        {
          key: 'country',
          main: 'https://example.com/{country}/{code}',
          checks: { country: (_country, values) => values.code === 'GB' },
        },
      ],
      { lenient: { valueCase: ['code'] } },
    )

    const topicFirstSections = defineTable(
      [
        {
          key: 'section',
          main: 'https://example.com/{group}/{topic}',
          checks: { topic: (topic, values) => topic === 'Main' || values.group !== 'news' },
        },
      ],
      { lenient: { valueCase: ['topic', 'group'] } },
    )

    const groupFirstSections = defineTable(
      [
        {
          key: 'section',
          main: 'https://example.com/{group}/{topic}',
          checks: { topic: (topic, values) => topic === 'Main' || values.group !== 'news' },
        },
      ],
      { lenient: { valueCase: ['group', 'topic'] } },
    )

    const pairedSections = defineTable(
      [
        {
          key: 'section',
          main: 'https://example.com/{group}/{topic}',
          checks: { topic: (topic, values) => topic === 'main' || values.group === 'NEWS' },
        },
      ],
      { lenient: { valueCase: ['group', 'topic'] } },
    )

    const tailChecked = defineTable(
      [
        {
          key: 'user',
          main: 'https://example.com/{user}{/tail*}',
          checks: { user: (_user, values) => values.tail === 'feed' },
        },
      ],
      { lenient: { valueCase: ['user'] } },
    )

    const casedPages = defineTable(
      [{ key: 'archive', main: 'https://example.com/archive{?page}' }],
      {
        lenient: { valueCase: ['page'] },
      },
    )

    const casedFragments = defineTable(
      [
        { key: 'view', main: 'https://example.com/view#!/{user}' },
        {
          key: 'profile',
          main: 'https://example.com/u/{member}',
          aliases: ['https://old.example.com/#!/{member}'],
        },
      ],
      { lenient: { valueCase: ['user', 'member'] } },
    )

    const casedBases = defineTable([{ key: 'user', main: '{scheme}://{host}{/base*}/u/{user}' }], {
      lenient: { valueCase: ['base', 'user'] },
    })

    const localeUsers = defineTable(
      [{ key: 'user', main: 'https://example.com/{locale}/{user}' }],
      { checks: { locale: regionLocaleRegex }, lenient: { valueCase: ['locale', 'user'] } },
    )

    const countryUsers = defineTable(
      [
        {
          key: 'user',
          main: 'https://example.com/{country}/{code}/{user}',
          checks: { country: (_country, values) => values.code === 'GB' },
        },
      ],
      { lenient: { valueCase: ['code', 'user'] } },
    )

    const regionUsers = defineTable(
      [{ key: 'user', main: 'https://example.com/{locale}/{code}/{user}' }],
      {
        checks: { locale: regionLocaleRegex, code: uppercaseCodeRegex },
        lenient: { valueCase: ['locale', 'code', 'user'] },
      },
    )

    const toKeyedTable = <Key extends string, Row>(
      table: UrlTable<Key, Row>,
      key: Key,
    ): KeyedTable => {
      return {
        key,
        readUrl: (url) => table.readUrl(url),
        buildUrl: (values, options) => table.buildUrl(key, values, options),
        getMainUrl: table.getMainUrl,
      }
    }

    const caseMarkedSpellings: Array<[string, KeyedTable, UrlValues]> = [
      ['https://feeds.example.com/Alice', toKeyedTable(marked, 'posts'), { name: 'Alice' }],
      ['https://example.com/Alice/feed/', toKeyedTable(marked, 'posts'), { name: 'Alice' }],
      ['https://example.com/feed.php?name=Alice', toKeyedTable(marked, 'posts'), { name: 'Alice' }],
      [
        'https://feeds.example.com/search.rss?q=News',
        toKeyedTable(marked, 'search'),
        { query: 'News' },
      ],
      ['https://example.com/en-US/feed', toKeyedTable(localized, 'posts'), { locale: 'en-US' }],
      [
        'https://example.com/feed.php?l=en-US',
        toKeyedTable(localized, 'posts'),
        { locale: 'en-US' },
      ],
      ['https://example.com/tags/News/feed', toKeyedTable(localized, 'tag'), { tag: 'News' }],
      [
        'https://example.com/lists/Alice/News',
        toKeyedTable(listed, 'list'),
        { user: 'Alice', list: 'News' },
      ],
      [
        'https://example.com/feed?format=RSS',
        toKeyedTable(checkedFormats, 'feed'),
        { format: 'RSS' },
      ],
      [
        'https://example.com/feed?format=RSS',
        toKeyedTable(rowCheckedFormats, 'feed'),
        { format: 'RSS' },
      ],
      [
        'https://example.com/uk/GB',
        toKeyedTable(countryCodes, 'country'),
        { country: 'uk', code: 'GB' },
      ],
      [
        'https://example.com/NEWS/Main',
        toKeyedTable(topicFirstSections, 'section'),
        { group: 'NEWS', topic: 'Main' },
      ],
      [
        'https://example.com/archive?page=Latest',
        toKeyedTable(casedPages, 'archive'),
        { page: 'Latest' },
      ],
      ['https://example.com/view#!/Alice', toKeyedTable(casedFragments, 'view'), { user: 'Alice' }],
      [
        'https://old.example.com/#!/Alice',
        toKeyedTable(casedFragments, 'profile'),
        { member: 'Alice' },
      ],
      [
        'https://example.com/search?tag=News',
        toKeyedTable(casedPassedQueries, 'search'),
        { query: { tag: 'News' } },
      ],
      [
        'https://example.com/feed/AB',
        toKeyedTable(mirroredMarked, 'entry'),
        { host: 'example.com', id: 'AB' },
      ],
      ['https://example.com/en-US/docs', toKeyedTable(rowChecked, 'docs'), { locale: 'en-US' }],
      [
        'https://example.com/NEWS/Main',
        toKeyedTable(rowChecked, 'section'),
        { group: 'NEWS', topic: 'Main' },
      ],
    ]

    itBoth('should write an escaped uppercase letter of a value in lowercase', () => {
      const value = 'https://example.com/search?q=AB%44C'
      const expected = 'https://example.com/search?q=abdc'

      expect(markedCopies.getMainUrl(value)).toBe(expected)
    })

    it('should read a marked value beside a list on a row with a base', () => {
      const table = defineTable(
        [{ key: 'archive', main: 'https://{host}{/base*}/u/{user}/archive{/date*}' }],
        { lenient: { valueCase: ['user'] } },
      )
      const value = 'https://example.org/f/u/Bob/archive/2024/01'
      const expected: ReadValues<typeof table> = {
        host: 'example.org',
        base: ['f'],
        user: 'bob',
        date: ['2024', '01'],
      }
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should read a marked value in lowercase, as its main URL writes it', () => {
      const value = 'https://example.com/EatGreen_News/feed/'
      const expected: ReadValues<typeof marked> = { name: 'eatgreen_news' }
      const match = marked.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a marked value as written where its check refuses the lowercase', () => {
      const value = 'https://example.com/en-US/feed'
      const expected: ReadValues<typeof localized> = { locale: 'en-US' }
      const match = localized.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value the mark lowercased as lenient, not exact', () => {
      const value = 'https://example.com/Alice/feed/'
      const expected: Pick<UrlMatch<string, UrlRow>, 'isExactMatch' | 'isLenientMatch'> = {
        isExactMatch: false,
        isLenientMatch: true,
      }

      expect(marked.readUrl(value)).toMatchObject(expected)
    })

    it('should read a marked value already in lowercase as exact, not lenient', () => {
      const value = 'https://example.com/alice/feed/'
      const expected: Pick<UrlMatch<string, UrlRow>, 'isExactMatch' | 'isLenientMatch'> = {
        isExactMatch: true,
        isLenientMatch: false,
      }

      expect(marked.readUrl(value)).toMatchObject(expected)
    })

    it('should read a marked value its check keeps as written as exact, not lenient', () => {
      const value = 'https://example.com/en-US/feed'
      const expected: Pick<UrlMatch<string, UrlRow>, 'isExactMatch' | 'isLenientMatch'> = {
        isExactMatch: true,
        isLenientMatch: false,
      }

      expect(localized.readUrl(value)).toMatchObject(expected)
    })

    it('should read a value the mark lowercased under any host as lenient', () => {
      const table = defineTable([{ key: 'user', main: '{scheme}://{host}/{user}/feed' }], {
        lenient: { valueCase: ['user'] },
      })
      const value = 'https://example.org/Alice/feed'
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should read a host value under the mark as exact', () => {
      const table = defineTable([{ key: 'user', main: 'https://{user}.example.com/feed' }], {
        lenient: { valueCase: ['user'] },
      })
      const value = 'https://alice.example.com/feed'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write a value of a main URL in lowercase', () => {
      const value = 'https://feeds.example.com/Alice'
      const expected = 'https://feeds.example.com/alice'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    it('should write a value in lowercase on a host whose pattern leaves a group of its own unset', () => {
      const value = 'https://example.com/feed/AB'
      const expected = 'https://example.com/feed/ab'

      expect(mirroredMarked.getMainUrl(value)).toBe(expected)
    })

    it('should write a value of an alias in lowercase', () => {
      const value = 'https://example.com/Alice/feed/'
      const expected = 'https://feeds.example.com/alice'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a query value in lowercase', () => {
      const value = 'https://feeds.example.com/search.rss?q=News'
      const expected = 'https://feeds.example.com/search.rss?q=news'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    it('should keep a question mark that opens the name of a parameter it writes behind another', () => {
      const value = 'https://feeds.example.com/search.rss??page=2&q=News'
      const expected = 'https://feeds.example.com/search.rss?q=news&?page=2'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    it('should keep the escapes of a value it writes in lowercase', () => {
      const value = 'https://feeds.example.com/Caf%C3%A9'
      const expected = 'https://feeds.example.com/caf%C3%A9'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for an alias with its fixed text in another case', () => {
      const value = 'https://example.com/alice/FEED/'

      expect(marked.getMainUrl(value)).toBeUndefined()
    })

    it('should keep the case of a value the list does not name', () => {
      const value = 'https://example.com/lists/Alice/News'
      const expected = 'https://example.com/lists/alice/News'

      expect(listed.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a query value of an alias in lowercase', () => {
      const value = 'https://example.com/feed.php?name=Alice'
      const expected = 'https://feeds.example.com/alice'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    it('should keep a value as written when its check refuses the lowercase', () => {
      const value = 'http://example.com/en-US/feed'
      const expected = 'https://example.com/en-US/feed'

      expect(localized.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should write a value of an alias as written when its check refuses the lowercase',
      () => {
        const value = 'https://example.com/feed.php?l=en-US'
        const expected = 'https://example.com/en-US/feed'

        expect(localized.getMainUrl(value)).toBe(expected)
      },
    )

    it('should run the check of a value on its decoded lowercase', () => {
      const value = 'https://example.com/tags/Caf%C3%A9/feed'
      const expected = 'https://example.com/tags/caf%C3%A9/feed'

      expect(localized.getMainUrl(value)).toBe(expected)
    })

    it('should not read true as the value case mark', () => {
      const table = defineTable([{ key: 'user', main: 'https://example.com/users/{user}' }], {
        // @ts-expect-error: The value case mark takes a list of placeholder names.
        lenient: { valueCase: true },
      })
      const value = 'https://example.com/users/Alice'

      expect(table.getMainUrl(value)).toBe(value)
    })

    it('should throw for a value the mark of the table names', () => {
      const throwing = () => {
        return defineTable([{ key: 'board', main: 'https://example.com/{board}_by_{user}' }], {
          lenient: { valueCase: ['user'] },
        })
      }

      expect(throwing).toThrow(
        'The board row marks the case of user, which shares a part of its URL with another value',
      )
    })

    itBoth('should read a value in capitals whose table check takes only its lowercase', () => {
      const value = 'https://example.com/feed?format=RSS'
      const expected: ReadValues<typeof checkedFormats> = { format: 'rss' }
      const match = checkedFormats.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a value in capitals whose row check takes only its lowercase', () => {
      const value = 'https://example.com/feed?format=RSS'
      const expected: ReadValues<typeof rowCheckedFormats> = { format: 'rss' }
      const match = rowCheckedFormats.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a value its check takes only in lowercase as lenient', () => {
      const value = 'https://example.com/feed?format=RSS'
      const match = checkedFormats.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should read a value in capitals by the row whose check takes its lowercase', () => {
      const table = defineTable(
        [
          { key: 'docs', main: 'https://example.com/{locale}/docs' },
          { key: 'user', main: 'https://example.com/{user}/docs' },
        ],
        { checks: { locale: (locale) => locale === 'en' }, lenient: { valueCase: ['locale'] } },
      )
      const value = 'https://example.com/EN/docs'
      const expected = 'docs'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should build a value in capitals whose table check takes only its lowercase', () => {
      const value = { format: 'RSS' }
      const expected = 'https://example.com/feed?format=rss'

      expect(checkedFormats.buildUrl('feed', value)).toBe(expected)
    })

    it('should keep a value as written where the check of another value refuses its lowercase', () => {
      const value = 'https://example.com/uk/GB'
      const expected: ReadValues<typeof countryCodes> = {
        country: 'uk',
        code: 'GB',
      }
      const match = countryCodes.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should build the values it read where a check refuses the marked values in lowercase', () => {
      const value = 'https://example.com/NEWS/Main'
      const expected = 'https://example.com/NEWS/Main'
      const match = topicFirstSections.readUrl(value)

      expect(topicFirstSections.buildUrl('section', match?.values)).toBe(expected)
    })

    it('should keep every marked value as written where a check refuses them in lowercase', () => {
      const value = 'https://example.com/NEWS/Main'
      const expected: ReadValues<typeof topicFirstSections> = {
        group: 'NEWS',
        topic: 'Main',
      }
      const match = topicFirstSections.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep every marked value as written in the other order of the names', () => {
      const value = 'https://example.com/NEWS/Main'
      const expected: ReadValues<typeof groupFirstSections> = {
        group: 'NEWS',
        topic: 'Main',
      }
      const match = groupFirstSections.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read marked values a check refuses in lowercase as exact, not lenient', () => {
      const value = 'https://example.com/NEWS/Main'
      const expected: Pick<UrlMatch<string, UrlRow>, 'isExactMatch' | 'isLenientMatch'> = {
        isExactMatch: true,
        isLenientMatch: false,
      }

      expect(groupFirstSections.readUrl(value)).toMatchObject(expected)
    })

    it('should lowercase every marked value together where a check takes them only together', () => {
      const value = 'https://example.com/NEWS/Main'
      const expected: ReadValues<typeof pairedSections> = {
        group: 'news',
        topic: 'main',
      }
      const match = pairedSections.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should lowercase a marked value where the check of another marked value refuses its lowercase', () => {
      const value = 'https://example.com/en-US/Alice'
      const expected: ReadValues<typeof localeUsers> = { locale: 'en-US', user: 'alice' }
      const match = localeUsers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a marked value lowercased beside one its check keeps as written as lenient', () => {
      const value = 'https://example.com/en-US/Alice'
      const expected: Pick<UrlMatch<string, UrlRow>, 'isExactMatch' | 'isLenientMatch'> = {
        isExactMatch: false,
        isLenientMatch: true,
      }

      expect(localeUsers.readUrl(value)).toMatchObject(expected)
    })

    it('should write the main URL with only the value a check refuses in lowercase as written', () => {
      const value = 'https://example.com/en-US/Alice'
      const expected = 'https://example.com/en-US/alice'

      expect(localeUsers.getMainUrl(value)).toBe(expected)
    })

    it('should build only the value a check refuses in lowercase as written', () => {
      const value = {
        locale: 'en-US',
        user: 'Alice',
      }
      const expected = 'https://example.com/en-US/alice'

      expect(localeUsers.buildUrl('user', value)).toBe(expected)
    })

    it('should lowercase a marked value where a row check of another value refuses only another marked value in lowercase', () => {
      const value = 'https://example.com/uk/GB/Alice'
      const expected: ReadValues<typeof countryUsers> = {
        country: 'uk',
        code: 'GB',
        user: 'alice',
      }
      const match = countryUsers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep two marked values their checks refuse in lowercase as written beside one lowercased', () => {
      const value = 'https://example.com/en-US/GB/Alice'
      const expected: ReadValues<typeof regionUsers> = {
        locale: 'en-US',
        code: 'GB',
        user: 'alice',
      }
      const match = regionUsers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should run a check that reads the tail on the value in lowercase', () => {
      const value = 'https://example.com/Alice/feed'
      const expected: ReadValues<typeof tailChecked> = { user: 'alice' }
      const match = tailChecked.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should write an optional query value in lowercase', () => {
      const value = 'https://example.com/archive?page=Latest'
      const expected = 'https://example.com/archive?page=latest'

      expect(casedPages.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a value of a passed query in lowercase', () => {
      const value = 'https://example.com/search?tag=News'
      const expected = 'https://example.com/search?tag=news'

      expect(casedPassedQueries.getMainUrl(value)).toBe(expected)
    })

    it('should write a value of a fragment in lowercase', () => {
      const value = 'https://example.com/view#!/Alice'
      const expected = 'https://example.com/view#!/alice'

      expect(casedFragments.getMainUrl(value)).toBe(expected)
    })

    it('should write a value of a fragment in lowercase from http', () => {
      const value = 'http://example.com/view#!/Alice'
      const expected = 'https://example.com/view#!/alice'

      expect(casedFragments.getMainUrl(value)).toBe(expected)
    })

    it('should write a value a fragment alias reads into the path in lowercase', () => {
      const value = 'https://old.example.com/#!/Alice'
      const expected = 'https://example.com/u/alice'

      expect(casedFragments.getMainUrl(value)).toBe(expected)
    })

    it('should read a marked base in lowercase under any host', () => {
      const value = 'https://example.com/Forum/u/Alice'
      const expected: ReadValues<typeof casedBases> = {
        scheme: 'https',
        host: 'example.com',
        base: ['forum'],
        user: 'alice',
      }
      const match = casedBases.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should read a marked base in lowercase under the base given', () => {
      const value = 'https://example.com/Forum/u/Alice'
      const expected: ReadValues<typeof casedBases> = {
        scheme: 'https',
        host: 'example.com',
        base: ['forum'],
        user: 'alice',
      }
      const options: UrlReadOptions = { base: '/forum' }
      const match = casedBases.readUrl(value, options)

      expect(match?.values).toEqual(expected)
    })

    it.each(caseMarkedSpellings)(
      'should read, build and rewrite %s in one spelling',
      (value, table, values) => {
        const match = table.readUrl(value)
        const built = table.buildUrl(values)
        const strictBuilt = table.buildUrl(values, strict)
        const builtMatch = table.readUrl(built ?? '')

        expect(match?.key).toBe(table.key)
        expect(builtMatch?.values).toEqual(match?.values)
        expect(table.buildUrl(match?.values ?? {})).toBe(built)
        expect(table.getMainUrl(value)).toBe(built)
        expect(table.getMainUrl(value, strict)).toBe(strictBuilt)
      },
    )

    it('should write 200 kB of a value in lowercase', () => {
      const value = `https://feeds.example.com/${'A'.repeat(200000)}`

      expect(marked.getMainUrl(value)).toBe(`https://feeds.example.com/${'a'.repeat(200000)}`)
    })

    it('should read two segments of a marked name that differ only in case as one value', () => {
      const value = 'https://example.com/m/Alice/alice'
      const expected: UrlValues = {
        user: 'alice',
      }
      const match = markedCopies.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a marked name the query gives twice in two cases as one value', () => {
      const value = 'https://example.com/search?q=Cats&q=cats'
      const expected: UrlValues = {
        q: 'cats',
      }
      const match = markedCopies.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a marked name of the path and the fragment in two cases as one value', () => {
      const value = 'https://example.com/a/Alice#alice'
      const expected: UrlValues = {
        user: 'alice',
      }
      const match = markedCopies.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a marked name of the path and a flag in two cases as one value', () => {
      const value = 'https://example.com/f/Alice?u-alice'
      const expected: UrlValues = {
        user: 'alice',
      }
      const match = markedCopies.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read copies of a marked name in two cases as lenient', () => {
      const value = 'https://example.com/m/Alice/alice'
      const match = markedCopies.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should write copies of a marked name in two cases in lowercase', () => {
      const value = 'https://example.com/m/Alice/alice'
      const expected = 'https://example.com/m/alice/alice'

      expect(markedCopies.getMainUrl(value)).toBe(expected)
    })

    it('should write copies of a marked name in two cases in lowercase when the first is', () => {
      const value = 'https://example.com/m/alice/Alice'
      const expected = 'https://example.com/m/alice/alice'

      expect(markedCopies.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for copies of a marked name that differ in more than case', () => {
      const value = 'https://example.com/m/Alice/bob'

      expect(markedCopies.readUrl(value)).toBeUndefined()
    })

    it('should read copies whose lowercase the check refuses as the first copy', () => {
      const value = 'https://example.com/l/en-US/en-us'
      const expected: UrlValues = {
        locale: 'en-US',
      }
      const match = markedCopies.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for the main URL of copies whose lowercase the check refuses', () => {
      const value = 'https://example.com/l/en-US/en-us'

      expect(markedCopies.getMainUrl(value)).toBeUndefined()
    })

    it('should read copies that match only in any case as lenient', () => {
      const value = 'https://example.com/l/en-US/en-us'
      const match = markedCopies.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should read a lowercase copy beside one in capitals as lenient', () => {
      const value = 'https://example.com/m/alice/Alice'
      const match = markedCopies.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should read a fragment copy that matches only in any case as lenient', () => {
      const value = 'https://example.com/a/alice#Alice'
      const match = markedCopies.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth('should read a query copy that matches only in any case as lenient', () => {
      const value = 'https://example.com/search?q=alice&q=Alice'
      const match = markedCopies.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should keep only the value a check refuses in lowercase as given', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/{lang}/{topic}' }], {
        checks: { lang: uppercaseCodeRegex },
        lenient: { valueCase: ['lang', 'topic'] },
      })
      const value = {
        lang: 'EN',
        topic: 'News',
      }
      const expected = 'https://example.com/EN/news'

      expect(table.buildUrl('feed', value)).toBe(expected)
    })

    it('should read a marked list already in lowercase as exact', () => {
      const table = defineTable([{ key: 'tags', main: 'https://example.com/t{/tags*}' }], {
        lenient: { valueCase: ['tags'] },
      })
      const value = 'https://example.com/t/news/world'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read no raw values for copies whose lowercase the check refuses', () => {
      const value = 'https://example.com/l/en-US/en-us'
      const match = markedCopies.readUrl(value)

      expect(match?.rawValues).toBeUndefined()
    })

    itBoth(
      'should return undefined for the main URL of an alias whose main pair holds another marked value',
      () => {
        const table = defineTable(
          [
            {
              key: 'user',
              main: 'https://example.com/feed?user={user}',
              aliases: ['https://example.com/u/{user}'],
            },
          ],
          { lenient: { valueCase: ['user'] } },
        )
        const value = 'https://example.com/u/alice?user=bob'

        expect(table.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for the main URL of an alias whose main pair writes its ß as SS',
      () => {
        const table = defineTable(
          [
            {
              key: 'user',
              main: 'https://example.com/feed?user={user}',
              aliases: ['https://example.com/u/{user}'],
            },
          ],
          { lenient: { valueCase: ['user'] } },
        )
        const value = 'https://example.com/u/stra%C3%9Fe?user=STRASSE'

        expect(table.getMainUrl(value)).toBeUndefined()
      },
    )
  })

  describe('with a passed query', () => {
    itBoth('should read every pair no other part names into a map', () => {
      const value = 'https://example.com/search?q=feeds&page=2&sort=new'
      const expected: UrlValues = {
        q: 'feeds',
        query: {
          page: '2',
          sort: 'new',
        },
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should return undefined for a pair the template names in another case', () => {
      const value = 'https://example.com/search?Q=feeds&page=2'

      expect(passedQueries.readUrl(value)).toBeUndefined()
    })

    itBoth('should build a map name the template names in another case', () => {
      const value = {
        q: 'feeds',
        query: {
          Q: 'news',
        },
      }
      const expected = 'https://example.com/search?q=feeds&Q=news'

      expect(passedQueries.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should read a name given twice as a list of its values', () => {
      const value = 'https://example.com/search?tag=a&tag=b'
      const expected: UrlValues = {
        query: {
          tag: ['a', 'b'],
        },
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should build a URL read with a pair named __proto__ back as it was', () => {
      const value = 'https://example.com/search?__proto__=x&a=b'
      const values = passedQueries.readUrl(value)?.values ?? {}

      expect(passedQueries.buildUrl('search', values)).toBe(value)
    })

    itBoth('should build a map member named __proto__ that holds a list', () => {
      const value = { query: JSON.parse('{"__proto__":["x"],"a":"b"}') }
      const expected = 'https://example.com/search?__proto__=x&a=b'

      expect(passedQueries.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should read a flag as a name with an empty value', () => {
      const value = 'https://example.com/search?rss'
      const expected: UrlValues = {
        query: {
          rss: '',
        },
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read no value where no other pair is given', () => {
      const value = 'https://example.com/search?q=feeds'
      const expected: UrlValues = {
        q: 'feeds',
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read the pairs behind a query the template writes', () => {
      const value = 'https://example.com/feed?alt=rss&page=2'
      const expected: UrlValues = {
        query: {
          page: '2',
        },
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional name given twice with one value', () => {
      const value = 'https://example.com/search?q=feeds&q=feeds'
      const expected: UrlValues = {
        q: 'feeds',
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should return undefined for an optional name given two values', () => {
      const value = 'https://example.com/search?q=feeds&q=news'

      expect(passedQueries.readUrl(value)).toBeUndefined()
    })

    itBoth('should read a fixed parameter given twice with one value', () => {
      const value = 'https://example.com/feed?alt=rss&alt=rss'
      const expected = 'feed'
      const match = passedQueries.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should return undefined for a fixed parameter given two values', () => {
      const value = 'https://example.com/feed?alt=rss&alt=atom'

      expect(passedQueries.readUrl(value)).toBeUndefined()
    })

    itBoth('should read a name the template does not take given twice', () => {
      const value = 'https://example.com/search?q=feeds&tag=a&tag=b'
      const expected: UrlValues = {
        q: 'feeds',
        query: {
          tag: ['a', 'b'],
        },
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a row with a fixed parameter before one that passes the query', () => {
      const value = 'https://example.com/feed?type=comments'
      const expected = 'comments'
      const match = passedQueries.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should leave a flag whose name holds a value out of the passed query', () => {
      const value = 'https://example.com/spip.php?article12&lang=fr'
      const expected: UrlValues = {
        id: '12',
        query: {
          lang: 'fr',
        },
      }
      const match = passedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a passed query whose pair another row fixes to another value', () => {
      const table = defineTable([
        { key: 'all', main: 'https://example.com/feed{?query*}' },
        { key: 'comments', main: 'https://example.com/feed?type=comments' },
      ])
      const value = 'https://example.com/feed?type=posts'
      const expected = 'all'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth(
      'should return undefined for an alias whose passed query holds a name the main URL takes',
      () => {
        const table = defineTable([
          {
            key: 'search',
            main: 'https://example.com/search{?q,query*}',
            aliases: ['https://old.example.com/find{?query*}'],
          },
        ])
        const value = 'https://old.example.com/find?q=a&tag=b'

        expect(table.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for an alias whose passed query holds a pair the main URL fixes',
      () => {
        const table = defineTable([
          {
            key: 'search',
            main: 'https://example.com/new?format=rss{&query*}',
            aliases: ['https://example.com/old{?query*}'],
          },
        ])
        const value = 'https://example.com/old?format=rss&tag=b'

        expect(table.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth('should read a pair the check of a flag refuses into the passed query', () => {
      const table = defineTable(
        [{ key: 'article', main: 'https://example.com/spip.php?article{id}{&query*}' }],
        { checks: { id: digitsRegex } },
      )
      const value = 'https://example.com/spip.php?article12&articles'
      const expected: ReadValues<typeof table> = {
        id: '12',
        query: {
          articles: '',
        },
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should build a pair with a value whose name the pattern of a flag takes', () => {
      const value = {
        id: '5',
        query: {
          article12: 'x',
        },
      }
      const expected = 'https://example.com/spip.php?article5&article12=x'

      expect(passedQueries.buildUrl('article', value)).toBe(expected)
    })

    itBoth('should read a passed query under the value case mark in lowercase', () => {
      const value = 'https://example.com/search?sort=New&tag=A&tag=B'
      const expected: UrlValues = {
        query: {
          sort: 'new',
          tag: ['a', 'b'],
        },
      }
      const match = casedPassedQueries.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should build a pair per name and per item of a list, in the order given', () => {
      const value = {
        q: 'feeds',
        query: {
          tag: ['a', 'b'],
          page: '2',
        },
      }
      const expected = 'https://example.com/search?q=feeds&tag=a&tag=b&page=2'

      expect(passedQueries.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should build the names and values of a passed query strictly', () => {
      const value = {
        query: {
          'a b': "it's",
        },
      }
      const expected = 'https://example.com/search?a%20b=it%27s'

      expect(passedQueries.buildUrl('search', value, strict)).toBe(expected)
    })

    const takenNames: Array<{ key: 'search' | 'feed'; values: UrlValues; expected: string }> = [
      {
        key: 'search',
        values: {
          q: 'a',
          query: {
            q: 'b',
          },
        },
        expected: 'https://example.com/search?q=a&q=b',
      },
      {
        key: 'feed',
        values: {
          query: {
            alt: 'atom',
          },
        },
        expected: 'https://example.com/feed?alt=rss&alt=atom',
      },
    ]

    itBoth.each(takenNames)(
      'should build a URL whose passed query holds a name the template takes, as %o',
      ({ key, values, expected }) => {
        expect(passedQueries.buildUrl(key, values)).toBe(expected)
      },
    )

    itBoth(
      'should build a passed query whose name opens with the text a placeholder follows',
      () => {
        const value = {
          id: '12',
          query: {
            article5: '',
          },
        }
        const expected = 'https://example.com/spip.php?article12&article5='

        expect(passedQueries.buildUrl('article', value)).toBe(expected)
      },
    )

    itBoth('should build an equals sign in the name of a passed query escaped', () => {
      const value = {
        query: {
          'c=d': '1',
        },
      }
      const expected = 'https://example.com/search?c%3Dd=1'

      expect(passedQueries.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should build a semicolon in a name escaped under the semicolon separator mark', () => {
      const value = {
        query: {
          'y;z': '2',
        },
      }
      const expected = 'https://example.com/search?y%3Bz=2'

      expect(semicolonPassedQueries.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should build a name that starts with an entity escaped under the entity mark', () => {
      const value = {
        query: {
          a: '2',
          'amp;x': '1',
        },
      }
      const expected = 'https://example.com/search?a=2&amp%3Bx=1'

      expect(entityPassedQueries.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should read back a name that starts with an entity the same as built', () => {
      const value = {
        query: {
          'amp;x': '1',
          a: '2',
        },
      }
      const builtUrl = entityPassedQueries.buildUrl('search', value) ?? ''
      const match = entityPassedQueries.readUrl(builtUrl)

      expect(match?.values).toEqual(value)
    })

    itBoth('should read 600 kB of one name given again and again', () => {
      const value = `https://example.com/search?${'tag=a&'.repeat(100000)}`
      const match = passedQueries.readUrl(value)

      expect(match?.key).toBe('search')
    })

    itBoth('should build a URL read with a passed query back the same', () => {
      const value = 'https://example.com/search?q=feeds&tag=a&tag=b'
      const values = passedQueries.readUrl(value)?.values

      expect(passedQueries.buildUrl('search', values)).toBe(value)
    })

    itBoth('should keep the order of the values of a name in a rewrite', () => {
      const value = 'http://example.com/search?tag=b&q=feeds&tag=a'
      const expected = 'https://example.com/search?q=feeds&tag=b&tag=a'

      expect(passedQueries.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite an alias with its passed query', () => {
      const value = 'https://old.example.com/find?tag=b&q=feeds'
      const expected = 'https://example.com/search?q=feeds&tag=b'

      expect(passedQueries.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite an alias with its passed query strictly', () => {
      const value = "https://old.example.com/find?tag=it's"
      const expected = 'https://example.com/search?tag=it%27s'

      expect(passedQueries.getMainUrl(value, strict)).toBe(expected)
    })

    itBoth('should keep the passed query in a rewrite of a table that keeps no parameter', () => {
      const value = 'http://example.com/search?b=1&a=2'
      const expected = 'https://example.com/search?b=1&a=2'

      expect(unkeptPassedQueries.getMainUrl(value)).toBe(expected)
    })

    itBoth('should read the raw values of a pair given twice as the URL spells them', () => {
      const table = defineTable([
        { key: 'search', main: 'https://example.com/search?type=rss{&query*}' },
      ])
      const value = 'https://example.com/search?type=rss&q=%7E&q=b'
      const expected: UrlRawValues = { query: { q: ['%7E', 'b'] } }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    itBoth('should read the raw values of a name given twice as a list', () => {
      const table = defineTable([
        { key: 'search', main: 'https://example.com/search?type=rss{&query*}' },
      ])
      const value = 'https://example.com/search?type=rss&q=a&tag=x&tag=y'
      const expected: UrlRawValues = { query: { q: 'a', tag: ['x', 'y'] } }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    itBoth('should read an empty raw value for a pair without one', () => {
      const table = defineTable([
        { key: 'search', main: 'https://example.com/search?type=rss{&query*}' },
      ])
      const value = 'https://example.com/search?type=rss&all'
      const expected: UrlRawValues = { query: { all: '' } }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    itBoth('should rewrite a pair without a value as it is under the value case mark', () => {
      const table = defineTable(
        [{ key: 'search', main: 'https://example.com/search?type=rss{&query*}' }],
        { lenient: { valueCase: ['query'] } },
      )
      const value = 'https://example.com/search?type=rss&q=AB&all'
      const expected = 'https://example.com/search?type=rss&q=ab&all'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth('should lowercase only the passed pairs under the value case mark', () => {
      const table = defineTable(
        [{ key: 'search', main: 'https://example.com/search?id={id}{&query*}' }],
        { lenient: { valueCase: ['query'] } },
      )
      const value = 'https://example.com/search?id=AB&q=CD'
      const expected = 'https://example.com/search?id=AB&q=cd'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should write a strict main URL whose own name holds an escape no UTF-8 character holds',
      () => {
        const table = defineTable([
          { key: 'search', main: 'https://example.com/search?caf%E9={id}{&query*}' },
        ])
        const value = 'https://example.com/search?caf%E9=1&q=1'
        const expected = 'https://example.com/search?caf%E9=1&q=1'

        expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
      },
    )

    itBoth(
      'should write a passed name that opens with amp; as given without the entity mark',
      () => {
        const table = defineTable([{ key: 'search', main: 'https://example.com/search{?query*}' }])
        const value = { query: { 'amp;lang': 'en' } }
        const expected = 'https://example.com/search?amp;lang=en'

        expect(table.buildUrl('search', value)).toBe(expected)
      },
    )

    itBoth('should drop an empty pair from the main URL of a URL with a passed query', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search{?q,query*}' }])
      const value = 'https://example.com/search?q=feeds&&sort=new'
      const expected = 'https://example.com/search?q=feeds&sort=new'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should write a plus in a passed pair as an escaped space in the main URL', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search{?q,query*}' }])
      const value = 'https://example.com/search?q=feeds&sort=new+first'
      const expected = 'https://example.com/search?q=feeds&sort=new%20first'

      expect(table.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with a value in the name of a flag', () => {
    itBoth('should read a row with a flag written before a row of fewer names', () => {
      const table = defineTable([
        { key: 'item', main: 'https://example.com/feed{suffix}?{id}' },
        { key: 'search', main: 'https://example.com/feeds{?query*}' },
      ])
      const value = 'https://example.com/feeds?5'
      const expected = 'item'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read the value from the name of a flag', () => {
      const value = 'https://example.com/spip.php?article12'
      const expected: ReadValues<typeof nameFlags> = {
        id: '12',
      }
      const match = nameFlags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the row whose fixed text of the name the flag holds', () => {
      const value = 'https://example.com/spip.php?rubrique3'
      const expected = 'section'
      const match = nameFlags.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should not mark a flag written with an equals sign and no value as exact', () => {
      const value = 'https://example.com/spip.php?article12='
      const match = nameFlags.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should write the main URL of an alias given the flag of the main URL with an equals sign', () => {
      const value = 'https://old.example.com/articles/12?article12='
      const expected = 'https://example.com/spip.php?article12'

      expect(nameFlags.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for an alias given the flag of the main URL with another value', () => {
      const value = 'https://old.example.com/articles/12?article13'

      expect(nameFlags.getMainUrl(value)).toBeUndefined()
    })

    it('should read a flag beside a pair the row does not name', () => {
      const value = 'https://example.com/spip.php?lang=fr&article12'
      const expected: ReadValues<typeof nameFlags> = {
        id: '12',
      }
      const match = nameFlags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a URL without the flag whose name holds the value', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/item?{id}' }])
      const value = 'https://example.com/item'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read two values in the name split by the check of the first', () => {
      const value = 'https://forum.example.com/showthread.php?123-My-Topic'
      const expected: ReadValues<typeof nameFlags> = {
        id: '123',
        slug: 'My-Topic',
      }
      const match = nameFlags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value in front of fixed text in the name', () => {
      const value = 'https://video.example.com/watch/?123/'
      const expected: ReadValues<typeof nameFlags> = {
        id: '123',
      }
      const match = nameFlags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for fixed text of the name in another case', () => {
      const value = 'https://example.com/spip.php?ARTICLE12'

      expect(nameFlags.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a name that holds another value than the path', () => {
      const value = 'https://page.example.com/12?article13'

      expect(nameFlags.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a name whose value fails its check', () => {
      const value = 'https://example.com/spip.php?articlex'

      expect(nameFlags.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a pair with a value under the name', () => {
      const value = 'https://example.com/spip.php?article12=1'

      expect(nameFlags.readUrl(value)).toBeUndefined()
    })

    it('should build the value into the name of the flag', () => {
      const value = {
        id: '12',
      }
      const expected = 'https://example.com/spip.php?article12'

      expect(nameFlags.buildUrl('article', value)).toBe(expected)
    })

    it('should build a value with characters that would split the pair encoded', () => {
      const value = {
        id: '1',
        slug: 'a b&c=d',
      }
      const expected = 'https://forum.example.com/showthread.php?1-a%20b%26c%3Dd'

      expect(nameFlags.buildUrl('thread', value)).toBe(expected)
    })

    it('should build a value in the name of a flag strictly', () => {
      const value = {
        id: '1',
        slug: "it's",
      }
      const expected = 'https://forum.example.com/showthread.php?1-it%27s'

      expect(nameFlags.buildUrl('thread', value, strict)).toBe(expected)
    })

    it('should rewrite a flag written with an equals sign without it', () => {
      const value = 'https://example.com/spip.php?article12='
      const expected = 'https://example.com/spip.php?article12'

      expect(nameFlags.getMainUrl(value)).toBe(expected)
    })

    it('should rewrite an alias to the main URL with the value in the name', () => {
      const value = 'http://old.example.com/articles/12'
      const expected = 'https://example.com/spip.php?article12'

      expect(nameFlags.getMainUrl(value)).toBe(expected)
    })

    it('should keep a pair the row does not name beside the flag', () => {
      const value = 'http://example.com/spip.php?lang=fr&article12'
      const expected = 'https://example.com/spip.php?article12&lang=fr'

      expect(nameFlags.getMainUrl(value)).toBe(expected)
    })

    it('should read a row with a flag written before a row without one', () => {
      const value = 'https://example.com/spip.php?article12'
      const expected = 'article'
      const match = uncheckedNameFlags.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a flag given twice under another value', () => {
      const value = 'https://example.com/spip.php?article12&article13'

      expect(nameFlags.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a flag given twice under another value in another case', () => {
      const value = 'https://example.com/spip.php?ARTICLE13&article12'

      expect(nameFlags.readUrl(value)).toBeUndefined()
    })

    it('should return no main URL for a flag whose fixed name is escaped', () => {
      const value = 'https://example.com/spip.php?%61rticle12'

      expect(nameFlags.getMainUrl(value)).toBeUndefined()
    })

    it('should write the main URL of a flag in the spelling a build writes', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/n?x%21y{id}' }])
      const value = 'https://example.com/n?x!y5'

      expect(table.getMainUrl(value)).toBe(value)
    })

    it('should write the main URL of a flag in the template spelling as a build writes it', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/n?x%21y{id}' }])
      const value = 'https://example.com/n?x%21y5'
      const expected = 'https://example.com/n?x!y5'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should return no main URL for a flag whose value is escaped', () => {
      const value = 'https://example.com/spip.php?article%312'

      expect(nameFlags.getMainUrl(value)).toBeUndefined()
    })

    it('should read a flag whose value is escaped as not exact', () => {
      const value = 'https://example.com/spip.php?article%312'
      const match = nameFlags.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should read a flag a build writes with an escaped value as exact', () => {
      const table = defineTable([{ key: 'forum', main: 'https://example.com/f.php?{id}-{title}' }])
      const value = table.buildUrl('forum', { id: '12', title: 'café au lait' })
      const match = table.readUrl(value ?? '')

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write a flag a build writes with an escaped value as its own main URL', () => {
      const table = defineTable([{ key: 'forum', main: 'https://example.com/f.php?{id}-{title}' }])
      const value = table.buildUrl('forum', { id: '12', title: 'café au lait' })

      expect(table.getMainUrl(value ?? '')).toBe(value)
    })

    it('should write a flag a strict build escapes in the spelling a pretty build writes', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/n?article{num}' }])
      const value = 'https://example.com/n?article%3Aa'
      const expected = 'https://example.com/n?article:a'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read a flag whose fixed name is escaped as not exact', () => {
      const value = 'https://example.com/spip.php?%61rticle12'
      const match = nameFlags.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should read a flag given twice under one value as not exact', () => {
      const value = 'https://example.com/spip.php?article12&%61rticle12'
      const match = nameFlags.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should build a flag beside a fixed flag its pattern takes', () => {
      const value = {
        id: '12',
      }
      const expected = 'https://example.com/index.php?p12&print'

      expect(fixedFlagNames.buildUrl('print', value)).toBe(expected)
    })

    it('should read a flag beside a fixed flag its pattern takes as exact', () => {
      const value = 'https://example.com/index.php?p12&print'
      const match = fixedFlagNames.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write the main URL of a flag beside a fixed flag its pattern takes', () => {
      const value = 'http://example.com/index.php?print&p12'
      const expected = 'https://example.com/index.php?p12&print'

      expect(fixedFlagNames.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a URL whose only pair the pattern takes is a fixed flag', () => {
      const value = 'https://example.com/list.php?type=rss&items'

      expect(fixedFlagNames.readUrl(value)).toBeUndefined()
    })

    it('should read a flag from the first pair whose value passes its check', () => {
      const value = 'https://example.com/feed.php?utm&rss'
      const expected: ReadValues<typeof checkedFlags> = {
        format: 'rss',
      }
      const match = checkedFlags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a flag from the first pair whose value passes the check of its row', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://example.com/feed.php?{format}',
          checks: { format: formatRegex },
        },
      ])
      const value = 'https://example.com/feed.php?utm&rss'
      const expected: ReadValues<typeof table> = {
        format: 'rss',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should write the flag where the template writes it when its check reads another value', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://example.com/feed.php?type={type}&{format}',
          checks: { format: (format, values) => format === values.type },
        },
      ])
      const value = 'http://example.com/feed.php?atom&rss&type=rss'
      const expected = 'https://example.com/feed.php?type=rss&rss&atom'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read a pair the check refuses beside a flag as exact', () => {
      const value = 'https://example.com/feed.php?rss&utm'
      const match = checkedFlags.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should keep a pair the check refuses beside the flag in the main URL of an alias', () => {
      const value = 'https://example.com/feeds/rss?utm'
      const expected = 'https://example.com/feed.php?rss&utm'

      expect(checkedFlags.getMainUrl(value)).toBe(expected)
    })

    it('should keep a pair the check refuses beside the flag in a strict main URL', () => {
      const value = 'http://example.com/feed.php?rss&utm'
      const expected = 'https://example.com/feed.php?rss&utm'

      expect(checkedFlags.getMainUrl(value, strict)).toBe(expected)
    })

    it('should read no row of another shape for a flag whose check refuses its pair', () => {
      const table = defineTable(
        [
          { key: 'article', main: 'https://example.com/p?a{id}' },
          { key: 'page', main: 'https://example.com/p?{slug}' },
        ],
        { checks: { id: digitsRegex } },
      )
      const value = 'https://example.com/p?ax'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a flag given twice whose first value passes its check in lowercase', () => {
      const table = defineTable([{ key: 'tag', main: 'https://example.com/t.php?tag{name}' }], {
        checks: { name: lettersRegex },
        lenient: { valueCase: ['name'] },
      })
      const value = 'https://example.com/t.php?tagNEWS&tagsport'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should refuse long pairs behind a flag of two checked values', () => {
      const table = defineTable([{ key: 'a', main: 'https://example.com/p?article{a}-{b}' }], {
        checks: { a: wordRegex, b: wordRegex },
      })
      const value = `https://example.com/p?article1-2${`&article${'-'.repeat(8990)}!`.repeat(20)}`
      const match = table.readUrl(value)

      expect(match?.key).toBe('a')
    })

    it('should read two flags of one fixed text each from its own pair', () => {
      const value = 'https://example.com/compare.php?item1&item2'
      const expected: UrlValues = {
        first: '1',
        second: '2',
      }
      const match = uncheckedNameFlags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should build two flags of one fixed text in the order the template writes them', () => {
      const value = {
        first: '2',
        second: '1',
      }
      const expected = 'https://example.com/compare.php?item2&item1'

      expect(uncheckedNameFlags.buildUrl('compare', value)).toBe(expected)
    })

    it('should write a flag whose name holds a value between the pairs it sits between', () => {
      const table = defineTable([
        { key: 'item', main: 'https://example.com/index.php?type=rss&article{id}&format=feed' },
      ])
      const value = { id: '12' }
      const expected = 'https://example.com/index.php?type=rss&article12&format=feed'

      expect(table.buildUrl('item', value)).toBe(expected)
    })

    it('should write the flag once in a strict main URL', () => {
      const value = 'http://example.com/spip.php?article12'
      const expected = 'https://example.com/spip.php?article12'

      expect(nameFlags.getMainUrl(value, strict)).toBe(expected)
    })

    it('should write the flag once in a strict main URL of an alias', () => {
      const value = 'http://old.example.com/articles/12'
      const expected = 'https://example.com/spip.php?article12'

      expect(nameFlags.getMainUrl(value, strict)).toBe(expected)
    })

    it('should return undefined for an alias with a flag of another value', () => {
      const value = 'http://old.example.com/articles/12?article13'

      expect(nameFlags.getMainUrl(value)).toBeUndefined()
    })

    it('should keep the flag in a main URL of a table that keeps no parameter', () => {
      const table = defineTable(
        [{ key: 'article', main: 'https://example.com/spip.php?article{id}' }],
        { checks: { id: digitsRegex }, isQueryKept: false },
      )
      const value = 'http://example.com/spip.php?lang=fr&article12'
      const expected = 'https://example.com/spip.php?article12'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should leave the flag of an alias out of its main URL', () => {
      const table = defineTable([
        {
          key: 'post',
          main: 'https://example.com/post/{id}',
          aliases: ['https://example.com/old?article{id}'],
        },
      ])
      const value = 'https://example.com/old?article12'
      const expected = 'https://example.com/post/12'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read a flag spelled otherwise than the path holds its value as not exact', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/post/{id}?article{id}' },
      ])
      const value = 'https://example.com/post/%41?articleA'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should read a lone value in the name of a flag past 1,000 characters', () => {
      const value = `https://example.com/spip.php?article${'1'.repeat(1001)}`
      const expected = 'article'
      const match = uncheckedNameFlags.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should build a value with a slash in the name of a flag', () => {
      const value = {
        id: 'news/12',
      }
      const expected = 'https://example.com/spip.php?articlenews/12'

      expect(uncheckedNameFlags.buildUrl('article', value)).toBe(expected)
    })

    it('should build a value with an escaped slash in the name of a flag as a slash', () => {
      const value = {
        id: 'news%2F12',
      }
      const expected = 'https://example.com/spip.php?articlenews/12'

      expect(uncheckedNameFlags.buildUrl('article', value)).toBe(expected)
    })

    it('should build a value with a slash in the name of a flag strictly', () => {
      const value = {
        id: 'news/12',
      }
      const expected = 'https://example.com/spip.php?articlenews%2F12'

      expect(uncheckedNameFlags.buildUrl('article', value, strict)).toBe(expected)
    })

    it('should rewrite a flag name the template writes with an escape as a build writes it', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/?item%5F{id}' }])
      const value = 'https://example.com/?item%5F12'
      const expected = 'https://example.com/?item_12'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read the copy of a flag whose value passes the check', () => {
      const table = defineTable([{ key: 'article', main: 'https://example.com/?article{id}' }], {
        checks: { id: lettersRegex },
      })
      const value = 'https://example.com/?articleABC&articlexyz'
      const expected: ReadValues<typeof table> = { id: 'xyz' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep a pair with a value beside a flag that is all value', () => {
      const table = defineTable([{ key: 'tag', main: 'https://example.com/tags?{tag}' }])
      const value = 'https://example.com/tags?news&page=2'
      const expected = 'https://example.com/tags?news&page=2'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read a flag value the value case mark lowercases as its raw value', () => {
      const table = defineTable(
        [{ key: 'article', main: 'https://example.com/page?article{id}' }],
        {
          lenient: { valueCase: ['id'] },
        },
      )
      const value = 'https://example.com/page?articleAB'
      const expected = { id: 'ab' }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should take the pair whose every value a function check passes', () => {
      const isDigits = (value: string) => digitsRegex.test(value)
      const table = defineTable(
        [{ key: 'item', main: 'https://example.com/page?item{id}.{part}' }],
        { checks: { id: isDigits, part: isDigits } },
      )
      const value = 'https://example.com/page?item1.x&item1.2'
      const expected: ReadValues<typeof table> = { id: '1', part: '2' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should keep the pair of a second flag out of the passed query', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/forum?t{topic}&p{post}{&query*}' },
      ])
      const value = 'https://example.com/forum?t1&p2&sort=new'
      const expected: ReadValues<typeof table> = {
        topic: '1',
        post: '2',
        query: { sort: 'new' },
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a flag of one value behind a pair with a value', () => {
      const table = defineTable([
        { key: 'page', main: 'https://example.com/index.php?{title}&action={action}' },
      ])
      const value = 'https://example.com/index.php?action=edit&Main_Page'
      const expected: ReadValues<typeof table> = { title: 'Main_Page', action: 'edit' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a copy of a flag that another flag takes with the same value', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/forum.php?t{topic}&t{post}.rss' },
      ])
      const value = 'https://example.com/forum.php?t12&t34.rss&t34.rss'
      const expected: ReadValues<typeof table> = { topic: '12', post: '34' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should refuse a flag name of four values that lacks its ending', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/archive?date{year}-{month}-{day}-{slug}.html' },
      ])
      const value = `https://example.com/archive?date${'-'.repeat(900)}.htm`

      expect(table.readUrl(value)).toBeUndefined()
    })
  })

  describe('with the trailing slash mark', () => {
    it('should read a URL with a trailing slash the row does not write', () => {
      const value = 'https://example.com/alice/feed/'
      const expected = 'posts'
      const match = slashed.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL with another trailing slash as lenient', () => {
      const value = 'https://example.com/alice/feed/'
      const match = slashed.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should return undefined for a URL with another trailing slash and fixed text in another case', () => {
      const value = 'https://example.com/alice/FEED/'

      expect(slashed.readUrl(value)).toBeUndefined()
    })

    it('should write a main URL without the trailing slash its template leaves out', () => {
      const value = 'https://example.com/alice/feed/'
      const expected = 'https://example.com/alice/feed'

      expect(slashed.getMainUrl(value)).toBe(expected)
    })

    it('should write a main URL with the trailing slash its template writes', () => {
      const value = 'https://example.com/topics/news?page=2'
      const expected = 'https://example.com/topics/news/?page=2'

      expect(slashed.getMainUrl(value)).toBe(expected)
    })

    it('should write the main URL of an alias with another trailing slash', () => {
      const value = 'https://old.example.com/alice/rss'
      const expected = 'https://example.com/alice/feed'

      expect(slashed.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a URL with another trailing slash on a row that turns the mark off', () => {
      const value = 'https://example.com/tags/news/'

      expect(slashed.readUrl(value)).toBeUndefined()
    })

    it('should write the main URL of a URL with another trailing slash under the mark of its row', () => {
      const value = 'https://example.com/alice/feed/'
      const expected = 'https://example.com/alice/feed'

      expect(rowSlashed.getMainUrl(value)).toBe(expected)
    })

    describe('on a row read before a row that takes the slash as written', () => {
      const feedPaths = defineTable(
        [
          {
            key: 'posts',
            main: '{scheme}://{host}{/base*}/feed/rss/',
            lenient: { trailingSlash: true },
          },
          { key: 'page', main: '{scheme}://{host}{/base*}/feed{/path*}' },
        ],
        { hosts: { exact: ['example.com'] } },
      )

      it('should read the URL by the row read first', () => {
        const value = 'https://example.com/feed/rss'
        const expected = 'posts'
        const match = feedPaths.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should read the URL by the row read first on any host', () => {
        const value = 'https://example.org/feed/rss'
        const expected = 'posts'
        const match = feedPaths.readUrl(value, anyHostOptions)

        expect(match?.key).toBe(expected)
      })
    })

    itBoth('should read a slash behind a reserved value that ends the path as part of it', () => {
      const table = defineTable([{ key: 'raw', main: 'https://example.com/{+raw}?p={page}' }], {
        lenient: { trailingSlash: true },
      })
      const value = 'https://example.com/a/?p=1'
      const expected = {
        raw: 'a/',
        page: '1',
      }
      const values = table.readUrl(value)?.values

      expect(values).toEqual(expected)
    })

    itBoth(
      'should write a reserved value that ends the path with its slash as its own main URL',
      () => {
        const table = defineTable([{ key: 'raw', main: 'https://example.com/{+raw}?p={page}' }], {
          lenient: { trailingSlash: true },
        })
        const value = 'https://example.com/a/?p=1'

        expect(table.getMainUrl(value)).toBe(value)
      },
    )

    it('should build back a reserved value that ends the path with slashes', () => {
      const table = defineTable([{ key: 'raw', main: 'https://example.com/{+raw}#top' }], {
        lenient: { trailingSlash: true },
      })
      const value = 'https://example.com/a//#top'
      const match = table.readUrl(value)

      expect(table.buildUrl('raw', match?.values)).toBe(value)
    })

    it('should write a main URL for a reserved value under the text case mark too', () => {
      const table = defineTable([{ key: 'raw', main: 'https://example.com/feed/{+raw}/' }], {
        lenient: { trailingSlash: true, textCase: true },
      })
      const value = 'https://example.com/FEED/a//'
      const expected = 'https://example.com/feed/a//'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should keep the trailing slash of a reserved value that ends the template', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com/Go/{+target}' }], {
        lenient: { trailingSlash: true, textCase: true },
      })
      const value = 'https://example.com/go/a/b/'
      const expected = 'https://example.com/Go/a/b/'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read the other trailing slash by the first of two rows of one shape', () => {
      const table = defineTable(
        [
          { key: 'post', main: 'https://example.com/blog/{slug}' },
          { key: 'entry', main: 'https://example.com/blog/{slug}' },
        ],
        { lenient: { trailingSlash: true } },
      )
      const value = 'https://example.com/blog/hello/'
      const expected = 'post'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })
  })

  describe('with the text case mark', () => {
    const menus = defineTable(
      [
        { key: 'path', main: 'https://example.com/café/{id}' },
        { key: 'query', main: 'https://example.com/menu/{id}?f=café' },
        { key: 'fragment', main: 'https://example.com/app#!/café/{id}' },
      ],
      { lenient: { textCase: true } },
    )

    it('should return undefined for a letter past ASCII in another case in the path', () => {
      const value = 'https://example.com/CAF%C3%89/lunch'

      expect(menus.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for a letter past ASCII in another case in a query value',
      () => {
        const value = 'https://example.com/menu/lunch?f=CAF%C3%89'

        expect(menus.readUrl(value)).toBeUndefined()
      },
    )

    it('should return undefined for a letter past ASCII in another case in the fragment', () => {
      const value = 'https://example.com/app#!/CAF%C3%89/lunch'

      expect(menus.readUrl(value)).toBeUndefined()
    })

    it('should write ASCII letters in another case beside a letter past ASCII in the case of its template', () => {
      const value = 'https://example.com/CAF%C3%A9/lunch'
      const expected = 'https://example.com/caf%C3%A9/lunch'

      expect(menus.getMainUrl(value)).toBe(expected)
    })

    it('should read ASCII letters in another case beside a letter past ASCII as lenient', () => {
      const value = 'https://example.com/CAF%C3%A9/lunch'
      const match = menus.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth(
      'should write a query value with ASCII letters in another case beside a letter past ASCII in the case of its template',
      () => {
        const value = 'https://example.com/menu/lunch?f=CAF%C3%A9'
        const expected = 'https://example.com/menu/lunch?f=caf%C3%A9'

        expect(menus.getMainUrl(value)).toBe(expected)
      },
    )

    it('should write a fragment with ASCII letters in another case beside a letter past ASCII in the case of its template', () => {
      const value = 'https://example.com/app#!/CAF%C3%A9/lunch'
      const expected = 'https://example.com/app#!/caf%C3%A9/lunch'

      expect(menus.getMainUrl(value)).toBe(expected)
    })

    it('should write fixed text of a path in the case of its template', () => {
      const value = 'https://example.com/3751/Rss.aspx'
      const expected = 'https://example.com/3751/rss.aspx'

      expect(textCased.getMainUrl(value)).toBe(expected)
    })

    it('should write fixed text of a path escaped in another case in the case of its template', () => {
      const value = 'https://example.com/3751/%52ss.aspx'
      const expected = 'https://example.com/3751/rss.aspx'

      expect(textCased.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should write a fixed query value escaped in another case in the case of its template',
      () => {
        const value = 'https://example.com/search?q=Hello%21&format=%52SS'
        const expected = 'https://example.com/search?q=Hello!&format=rss'

        expect(textCased.getMainUrl(value)).toBe(expected)
      },
    )

    it('should write fixed text of a fragment escaped in another case in the case of its template', () => {
      const value = 'https://example.com/app#!/%46eed'
      const expected = 'https://example.com/app#!/feed'

      expect(textCased.getMainUrl(value)).toBe(expected)
    })

    it('should read fixed text in another case as lenient', () => {
      const value = 'https://example.com/3751/Rss.aspx'
      const match = textCased.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth('should write a fixed query value in the case of its template', () => {
      const value = 'https://example.com/search?q=cats&format=RSS'
      const expected = 'https://example.com/search?q=cats&format=rss'

      expect(textCased.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a query name in the case of its template', () => {
      const value = 'https://example.com/search?Q=cats&format=rss'
      const expected = 'https://example.com/search?q=cats&format=rss'

      expect(textCased.getMainUrl(value)).toBe(expected)
    })

    it('should read fixed fragment text in another case as lenient', () => {
      const value = 'https://example.com/app#!/Feed'
      const match = textCased.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should write fixed fragment text in the case of its template', () => {
      const value = 'https://example.com/app#!/Feed'
      const expected = 'https://example.com/app#!/feed'

      expect(textCased.getMainUrl(value)).toBe(expected)
    })

    it('should write the main URL of an alias with fixed text in another case', () => {
      const value = 'https://old.example.com/3751/RSS.xml'
      const expected = 'https://example.com/3751/rss.aspx'

      expect(textCased.getMainUrl(value)).toBe(expected)
    })

    it('should rewrite a URL holding another URL in a reserved value as its main URL', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com/Go/{+target}' }], {
        lenient: { textCase: true },
      })
      const value = 'https://example.com/go/http://example.org/a'
      const expected = 'https://example.com/Go/http://example.org/a'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite an alias whose fixed name is in another case to the main URL', () => {
      const table = defineTable(
        [
          {
            key: 'post',
            main: 'https://example.com/posts/{id}?type=rss',
            aliases: ['https://example.com/p/{id}'],
          },
        ],
        { lenient: { textCase: true } },
      )
      const value = 'https://example.com/p/1?TYPE=rss'
      const expected = 'https://example.com/posts/1?type=rss'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should return undefined for a parameter another template of the row sets to another value',
      () => {
        const table = defineTable(
          [
            {
              key: 'posts',
              main: 'https://example.com/feed?type=post',
              aliases: ['https://example.com/feed?format=rss'],
            },
          ],
          { lenient: { textCase: true } },
        )
        const value = 'https://example.com/feed?format=rss&type=Comments'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth('should return undefined for a fixed value whose ß the URL writes as SS', () => {
      const table = defineTable(
        [
          {
            key: 'posts',
            main: 'https://example.com/feed?size=groß',
            aliases: ['https://example.com/feed?format=rss'],
          },
        ],
        { lenient: { textCase: true } },
      )
      const value = 'https://example.com/feed?format=rss&size=GROSS'

      expect(table.readUrl(value)).toBeUndefined()
    })

    itBoth('should read a query name in another case behind an open tail as lenient', () => {
      const table = defineTable(
        [{ key: 'issue', main: 'https://example.com/issues/{id}{/tail*}?view={view}' }],
        { lenient: { textCase: true } },
      )
      const value = 'https://example.com/issues/5/comments?VIEW=full'
      const match = table.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth(
      'should read a query name in another case behind an open tail on any host as lenient',
      () => {
        const table = defineTable(
          [{ key: 'tag', main: '{scheme}://{host}{/base*}/tag/{id}{/tail*}?view={view}' }],
          { hosts: { exact: ['example.com'] }, lenient: { textCase: true } },
        )
        const value = 'https://example.org/forum/tag/5/comments?VIEW=full'
        const match = table.readUrl(value, anyHostOptions)

        expect(match?.isLenientMatch).toBe(true)
      },
    )
  })

  describe('with the semicolon separator mark', () => {
    itBoth('should read ; between query pairs as &', () => {
      const value = 'https://example.com/story.php?storyId=5;ft=nprml'
      const expected: UrlValues = {
        id: '5',
        format: 'nprml',
      }
      const match = semicolons.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a URL whose pairs the mark splits as lenient', () => {
      const value = 'https://example.com/story.php?storyId=5;ft=nprml'
      const match = semicolons.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth('should read ; and & side by side', () => {
      const value = 'https://example.com/share?url=a;title=b&page=2'
      const expected: UrlValues = {
        url: 'a',
        title: 'b',
      }
      const match = semicolons.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an escaped ; as part of a value', () => {
      const value = 'https://example.com/share?url=a%3Bb'
      const expected: UrlValues = {
        url: 'a;b',
      }
      const match = semicolons.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should write ; between query pairs as &', () => {
      const value = 'https://example.com/story.php?storyId=5;ft=nprml'
      const expected = 'https://example.com/story.php?storyId=5&ft=nprml'

      expect(semicolons.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite an alias with ; between its pairs to the main URL', () => {
      const value = 'https://old.example.com/story?id=5;ft=nprml'
      const expected = 'https://example.com/story.php?storyId=5&ft=nprml'

      expect(semicolons.getMainUrl(value)).toBe(expected)
    })

    itBoth('should build a ; in a value escaped, so the mark reads it back as one value', () => {
      const value = {
        url: 'a;b',
      }
      const expected = 'https://example.com/share?url=a%3Bb'

      expect(semicolons.buildUrl('share', value)).toBe(expected)
    })

    itBoth('should build a ; the row escapes in its own query escaped', () => {
      const value = { board: '1' }
      const expected = 'https://example.com/index.php?action=.xml%3Btype=rss2&board=1'

      expect(escapedSemicolons.buildUrl('board', value)).toBe(expected)
    })

    const glued = defineTable([{ key: 'video', main: 'https://example.com/video/{id}{?h,t}' }], {
      lenient: { questionMarkSeparator: true },
    })
    const gluedMainUrlCases: Array<[value: string, expected: string]> = [
      ['https://example.com/video/7?h=ab?autoplay=1', 'https://example.com/video/7?h=ab'],
      ['https://example.com/video/7?h=ab?t=5&x=1', 'https://example.com/video/7?h=ab&t=5'],
      ['https://example.com/video/7?h=ab??t=5?', 'https://example.com/video/7?h=ab&t=5'],
      ['https://example.com/video/7?h=a%3Fb', 'https://example.com/video/7?h=a%3Fb'],
    ]

    for (const [value, expected] of gluedMainUrlCases) {
      itBoth(`should split a query at a second ? under the mark in ${value}`, () => {
        expect(glued.getMainUrl(value)).toBe(expected)
      })
    }

    itBoth('should build a ? in a value escaped, so the mark reads it back as one value', () => {
      const expected = 'https://example.com/video/7?h=a%3Fb'

      expect(glued.buildUrl('video', { id: '7', h: 'a?b' })).toBe(expected)
    })

    itBoth('should keep a second ? in its value without the mark', () => {
      const table = defineTable([{ key: 'frame', main: 'https://example.com/plugin?href={href}' }])
      const value = 'https://example.com/plugin?href=https://example.com/watch?v=1'
      const expected = { values: { href: 'https://example.com/watch?v=1' } }

      expect(table.readUrl(value)).toMatchObject(expected)
    })

    itBoth('should return undefined for ; on a row without the mark', () => {
      const value = 'https://example.com/story.php?storyId=5;ft=nprml'

      expect(unmarkedSemicolons.readUrl(value)).toBeUndefined()
    })

    it('should throw for a row that writes ; in its own query', () => {
      const value = [{ key: 'board', main: 'https://example.com/index.php?action=.xml;type=rss2' }]
      const throwing = () => defineTable(value, { lenient: { semicolonSeparator: true } })

      expect(throwing).toThrow(
        'The board row writes ; in its query, which semicolonSeparator reads as a separator',
      )
    })

    itBoth('should escape a semicolon of a path value the main URL writes in its query', () => {
      const table = defineTable(
        [
          {
            key: 'search',
            main: 'https://example.com/search?q={query}',
            aliases: ['https://example.com/search/{query}'],
          },
        ],
        { lenient: { semicolonSeparator: true } },
      )
      const value = 'https://example.com/search/a;b'
      const expected = 'https://example.com/search?q=a%3Bb'

      expect(table.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with the ampersand entity mark', () => {
    it('should build a flag that opens with amp; escaped', () => {
      const value = {
        id: 'amp;12',
        slug: 'hello',
      }
      const expected = 'https://example.com/showthread.php?a=1&amp%3B12-hello'

      expect(ampersandFlags.buildUrl('thread', value)).toBe(expected)
    })

    itBoth('should read &amp; between query pairs as &', () => {
      const value = 'https://example.com/Feed.ashx?M=LD&amp;ID=7&amp;GUID=a1b2'
      const expected: ReadValues<typeof ampersands> = {
        id: '7',
        guid: 'a1b2',
      }
      const match = ampersands.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a URL whose &amp; the mark reads as & as lenient', () => {
      const value = 'https://example.com/Feed.ashx?M=LD&amp;ID=7&amp;GUID=a1b2'
      const match = ampersands.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth('should refuse 8 MB of query on a host no row names', () => {
      const value = `https://other.example.org/Feed.ashx?${'ID=7&'.repeat(1600000)}`

      expect(ampersands.readUrl(value)).toBeUndefined()
    })

    itBoth('should write &amp; between query pairs as &', () => {
      const value = 'https://example.com/Feed.ashx?M=LD&amp;ID=7&amp;GUID=a1b2'
      const expected = 'https://example.com/Feed.ashx?M=LD&ID=7&GUID=a1b2'

      expect(ampersands.getMainUrl(value)).toBe(expected)
    })

    itBoth('should return undefined for &amp; on a row without the mark', () => {
      const value = 'https://example.com/Feed.ashx?M=LD&amp;ID=7&amp;GUID=a1b2'

      expect(unmarkedAmpersands.readUrl(value)).toBeUndefined()
    })

    itBoth('should throw for a name that starts with amp; behind another parameter', () => {
      const throwing = () => {
        return defineTable([{ key: 'list', main: 'https://example.com/list.rss?a=1&amp;x=1' }], {
          lenient: { ampersandEntity: true },
        })
      }

      expect(throwing).toThrow(
        'The list row sets amp;x, which the ampersand mark reads as another parameter',
      )
    })

    itBoth('should build a parameter name that holds amp; behind other letters', () => {
      const table = defineTable(
        [{ key: 'list', main: 'https://example.com/list.rss?stamp;x=1&a=1' }],
        {
          lenient: { ampersandEntity: true },
        },
      )
      const expected = 'https://example.com/list.rss?stamp;x=1&a=1'

      expect(table.buildUrl('list')).toBe(expected)
    })

    itBoth('should build a parameter name that starts with amp; on a row without the mark', () => {
      const table = defineTable([{ key: 'list', main: 'https://example.com/list.rss?a=1&amp;x=1' }])
      const expected = 'https://example.com/list.rss?a=1&amp;x=1'

      expect(table.buildUrl('list')).toBe(expected)
    })

    itBoth('should return undefined for a selector after &amp; under a value no row lists', () => {
      const value = 'https://example.com/feed?page=2&amp;type=other'

      expect(ampersandRoutes.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a URL the row takes only with &amp; left unread', () => {
      const value = 'https://example.com/Feed.ashx?page=2&amp;M=CL&M=LD&ID=7&GUID=a1b2'

      expect(ampersands.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for a value after &amp; that the check of a marked row refuses',
      () => {
        const value = 'https://example.com/list?page=2&amp;id=news'

        expect(ampersandItems.readUrl(value)).toBeUndefined()
      },
    )

    itBoth('should read a doubly escaped &amp;amp; as &', () => {
      const value = 'https://example.com/feed?a=1&amp;amp;b=2'
      const expected: ReadValues<typeof ampersandPairs> = {
        a: '1',
        b: '2',
      }
      const match = ampersandPairs.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a triply escaped &amp;amp;amp; as &', () => {
      const value = 'https://example.com/feed?a=1&amp;amp;amp;b=2'
      const expected: ReadValues<typeof ampersandPairs> = {
        a: '1',
        b: '2',
      }
      const match = ampersandPairs.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a doubly escaped &amp;amp; as lenient', () => {
      const value = 'https://example.com/feed?a=1&amp;amp;b=2'
      const match = ampersandPairs.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth('should write a doubly escaped &amp;amp; as &', () => {
      const value = 'https://example.com/feed?a=1&amp;amp;b=2'
      const expected = 'https://example.com/feed?a=1&b=2'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a triply escaped &amp;amp;amp; as &', () => {
      const value = 'https://example.com/feed?a=1&amp;amp;amp;b=2'
      const expected = 'https://example.com/feed?a=1&b=2'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a doubly escaped &amp;amp; before another pair as &', () => {
      const value = 'https://example.com/feed?zz=1&amp;amp;b=2&a=1'
      const expected = 'https://example.com/feed?a=1&b=2&zz=1'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    itBoth('should return undefined for &amp;amp; on a row without the mark', () => {
      const value = 'https://example.com/Feed.ashx?M=LD&amp;amp;ID=7&amp;amp;GUID=a1b2'

      expect(unmarkedAmpersands.readUrl(value)).toBeUndefined()
    })

    itBoth('should return no main URL for a first pair that starts with a run of amp;', () => {
      const value = 'https://example.com/feed?amp;amp;b=2&a=1'

      expect(ampersandPairs.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should return no main URL for a first pair that starts with amp;', () => {
      const value = 'https://example.com/feed?amp;b=2&a=1'

      expect(ampersandPairs.getMainUrl(value)).toBeUndefined()
    })

    it('should read &#038; between query pairs as &', () => {
      const value = 'https://example.com/feed?a=1&#038;b=2'
      const expected: ReadValues<typeof ampersandPairs> = {
        a: '1',
        b: '2',
      }
      const match = ampersandPairs.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read &#038; between query pairs as lenient', () => {
      const value = 'https://example.com/feed?a=1&#038;b=2'
      const match = ampersandPairs.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should write &#038; between query pairs as &', () => {
      const value = 'https://example.com/feed?a=1&#038;b=2'
      const expected = 'https://example.com/feed?a=1&b=2'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    it('should write &#38; between query pairs as &', () => {
      const value = 'https://example.com/feed?a=1&#38;b=2'
      const expected = 'https://example.com/feed?a=1&b=2'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    it('should write &#x26; between query pairs as &', () => {
      const value = 'https://example.com/feed?a=1&#x26;b=2'
      const expected = 'https://example.com/feed?a=1&b=2'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write &%23038; between query pairs as &', () => {
      const value = 'https://example.com/feed?a=1&%23038;b=2'
      const expected = 'https://example.com/feed?a=1&b=2'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    it('should write &amp;#038; between query pairs as &', () => {
      const value = 'https://example.com/feed?a=1&amp;#038;b=2'
      const expected = 'https://example.com/feed?a=1&b=2'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    it('should read the value behind the last &#038;', () => {
      const value = 'https://example.com/feed?a=ohNqsS0sh6w&#038;b=RDohNqsS0sh6w'
      const expected: ReadValues<typeof ampersandPairs> = {
        a: 'ohNqsS0sh6w',
        b: 'RDohNqsS0sh6w',
      }
      const match = ampersandPairs.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the fragment of a row behind &#038;', () => {
      const table = defineTable([{ key: 'app', main: 'https://example.com/app?a={a}#!/feed' }], {
        lenient: { ampersandEntity: true },
      })
      const value = 'https://example.com/app?a=1&#038;b=2#!/feed'
      const expected = 'https://example.com/app?a=1&b=2#!/feed'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read &#123; as an empty pair and a fragment', () => {
      const value = 'https://example.com/feed?a=1&#123;'
      const expected = 'https://example.com/feed?a=1#123;'

      expect(ampersandPairs.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep &%2339; as written', () => {
      const value = 'https://example.com/feed?a=year&%2339;s'

      expect(ampersandPairs.getMainUrl(value)).toBe(value)
    })

    itBoth('should return no main URL for a first pair that starts with %23038;', () => {
      const value = 'https://example.com/feed?%23038;b=2&a=1'

      expect(ampersandPairs.getMainUrl(value)).toBeUndefined()
    })

    it('should return undefined for &#038; on a row without the mark', () => {
      const value = 'https://example.com/Feed.ashx?M=LD&#038;ID=7&#038;GUID=a1b2'

      expect(unmarkedAmpersands.readUrl(value)).toBeUndefined()
    })

    itBoth('should not mark a doubled &amp; as exact', () => {
      const value = 'https://example.com/feed?a=1&amp;amp;b=2'
      const match = ampersandPairs.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth('should mark a URL with &amp; on a row without the mark as exact', () => {
      const value = 'https://example.com/Feed.ashx?M=LD&ID=7&GUID=a1b2&amp;x=3'
      const match = unmarkedAmpersands.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should mark a URL whose reserved value holds &amp; as exact', () => {
      const table = defineTable([{ key: 'link', main: 'https://example.com/go/{+target}' }], {
        lenient: { ampersandEntity: true },
      })
      const value = 'https://example.com/go/page?x=1&amp;y=2'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    itBoth('should return no main URL for an alias whose first pair starts with amp;', () => {
      const value = 'https://example.com/old.rss?amp;x=2&a=1'

      expect(ampersandAlias.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should not mark an alias whose first pair starts with amp; as exact', () => {
      const value = 'https://example.com/old.rss?amp;x=2&a=1'
      const match = ampersandAlias.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth('should read an encoded &amp; inside a value as part of the value', () => {
      const value = 'https://example.com/feed?tag=A%26amp;B&amp;type=posts'
      const expected: Record<string, string> = { tag: 'A&amp;B' }
      const match = ampersandTags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should write an encoded &amp; inside a value as written', () => {
      const value = 'https://example.com/feed?tag=A%26amp;B&amp;type=posts'
      const expected = 'https://example.com/feed?tag=A%26amp;B&type=posts'

      expect(ampersandTags.getMainUrl(value)).toBe(expected)
    })

    it('should not read an entity in capitals as &', () => {
      const value = 'https://example.com/feed?tag=a&AMP;type=posts&amp;z=1'
      const expected = 'posts'
      const match = ampersandTags.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should not read a string as the ampersand entity mark', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed?a={a}&b={b}' }], {
        // @ts-expect-error: The ampersand entity mark is a boolean.
        lenient: { ampersandEntity: 'yes' },
      })
      const value = 'https://example.com/feed?a=1&amp;b=2'

      expect(table.readUrl(value)).toBeUndefined()
    })

    itBoth('should read 200 kB of &amp;', () => {
      const value = `https://example.com/Feed.ashx?M=LD${'&amp;ID=7'.repeat(22000)}`

      expect(ampersands.readUrl(value)).toBeUndefined()
    })
  })

  describe('with the pipe escape mark', () => {
    it('should read %7C in a reserved value as |', () => {
      const value = 'https://example.com/p/a%7Cb/feed'
      const expected: ReadValues<typeof pipeEscapes> = {
        path: 'a|b',
      }
      const match = pipeEscapes.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read %7c in a reserved value as |', () => {
      const value = 'https://example.com/p/a%7cb/feed'
      const expected: ReadValues<typeof pipeEscapes> = {
        path: 'a|b',
      }
      const match = pipeEscapes.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL whose pipe the mark reads as lenient', () => {
      const value = 'https://example.com/p/a%7Cb/feed'
      const match = pipeEscapes.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should read a URL with a bare pipe as exact', () => {
      const value = 'https://example.com/p/a|b/feed'
      const match = pipeEscapes.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write a strict main URL that reads back a bare pipe', () => {
      const value = 'https://example.com/p/a|b/feed'
      const expected = 'https://example.com/p/a%7Cb/feed'

      expect(pipeEscapes.getMainUrl(value, strict)).toBe(expected)
    })

    it('should read %7C as | under the mark of a row', () => {
      const table = defineTable([
        {
          key: 'raw',
          main: 'https://example.com/p/{+path}/feed',
          lenient: { pipeEscape: true },
        },
      ])
      const value = 'https://example.com/p/a%7Cb/feed'
      const expected: ReadValues<typeof table> = {
        path: 'a|b',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read %7C in a reserved fragment as |', () => {
      const value = 'https://example.com/clip#a%7Cb'
      const expected: ReadValues<typeof pipeEscapes> = {
        clip: 'a|b',
      }
      const match = pipeEscapes.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a fragment whose pipe the mark reads as lenient', () => {
      const value = 'https://example.com/clip#a%7Cb'
      const match = pipeEscapes.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should write a pretty main URL with a bare pipe for %7C', () => {
      const value = 'https://example.com/p/a%7Cb/feed'
      const expected = 'https://example.com/p/a|b/feed'

      expect(pipeEscapes.getMainUrl(value)).toBe(expected)
    })

    it('should write a pretty main URL with a bare pipe for %7C in a fragment', () => {
      const value = 'https://example.com/clip#a%7Cb'
      const expected = 'https://example.com/clip#a|b'

      expect(pipeEscapes.getMainUrl(value)).toBe(expected)
    })

    it('should write a pretty main URL with a bare pipe for %7C in the query of a rest value', () => {
      const value = 'https://example.com/proxy/a?q=b%7Cc'
      const expected = 'https://example.com/proxy/a?q=b|c'

      expect(pipeEscapes.getMainUrl(value)).toBe(expected)
    })

    it('should write a pretty main URL with a bare pipe for %7C in two reserved values', () => {
      const value = 'https://example.com/r/a%7Cb/to/c%7Cd'
      const expected = 'https://example.com/r/a|b/to/c|d'

      expect(pipeEscapes.getMainUrl(value)).toBe(expected)
    })

    it('should build a bare pipe in a reserved fragment', () => {
      const value = {
        clip: 'a|b',
      }
      const expected = 'https://example.com/clip#a|b'

      expect(pipeEscapes.buildUrl('clip', value)).toBe(expected)
    })

    it('should build %7C in a reserved value as written', () => {
      const value = {
        path: 'a%7Cb',
      }
      const expected = 'https://example.com/p/a%7Cb/feed'

      expect(pipeEscapes.buildUrl('raw', value)).toBe(expected)
    })

    it('should build a pipe in a reserved value as %7C under strict encoding', () => {
      const value = {
        path: 'a|b',
      }
      const expected = 'https://example.com/p/a%7Cb/feed'

      expect(pipeEscapes.buildUrl('raw', value, strict)).toBe(expected)
    })

    it('should write a strict main URL that reads back a bare pipe in a fragment', () => {
      const value = 'https://example.com/clip#a|b'
      const expected = 'https://example.com/clip#a%7Cb'

      expect(pipeEscapes.getMainUrl(value, strict)).toBe(expected)
    })
  })

  describe('with the slash run mark', () => {
    const pages = defineTable(
      [{ key: 'page', main: '{scheme}://{host}{/base*}/{page}?format=feed&type=rss' }],
      { hosts: { exact: ['example.com'] }, lenient: { slashRun: true } },
    )
    const plainPages = defineTable(
      [{ key: 'page', main: '{scheme}://{host}{/base*}/{page}?format=feed&type=rss' }],
      { hosts: { exact: ['example.com'] } },
    )
    const tags = defineTable([{ key: 'tags', main: 'https://example.com{/tags*}' }], {
      lenient: { slashRun: true },
    })
    const items = defineTable([{ key: 'item', main: 'https://example.com/feed/{id}' }], {
      lenient: { slashRun: true },
    })

    it('should read a run of slashes inside a list as one slash', () => {
      const value = 'https://example.com/news//world'
      const expected: ReadValues<typeof tags> = { tags: ['news', 'world'] }
      const match = tags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a run of slashes in front of a list as one slash', () => {
      const value = 'https://example.com//news/world'
      const expected: ReadValues<typeof tags> = { tags: ['news', 'world'] }
      const match = tags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a run of slashes inside a list in front of a reserved value', () => {
      const table = defineTable(
        [
          {
            key: 'proxy',
            main: 'https://example.com/proxy{/options*}/{+source}',
            checks: { source: sourceRegex },
          },
        ],
        { lenient: { slashRun: true } },
      )
      const value = 'https://example.com/proxy/a//b/https://example.org/c'
      const expected: ReadValues<typeof table> = {
        options: ['a', 'b'],
        source: 'https://example.org/c',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth(
      'should read a query name escaped behind a run of trailing slashes where the row writes it plain',
      () => {
        const value = 'https://example.com/blog//?%69d=12'
        const expected: ReadValues<typeof table> = { id: '12' }
        const table = defineTable([{ key: 'blog', main: 'https://example.com/blog?id={id}' }], {
          lenient: { slashRun: true, trailingSlash: true },
        })
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )

    it('should read a run of slashes in front of fixed text as one slash', () => {
      const value = 'https://example.com//feed/12'
      const expected: ReadValues<typeof items> = { id: '12' }
      const match = items.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a run of slashes between fixed text and a value as one slash', () => {
      const value = 'https://example.com/feed///12'
      const expected: ReadValues<typeof items> = { id: '12' }
      const match = items.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a run of slashes in front of a value behind an empty base', () => {
      const value = 'https://example.com//release-news?format=feed&type=rss'
      const expected: ReadValues<typeof pages> = {
        scheme: 'https',
        host: 'example.com',
        page: 'release-news',
      }
      const match = pages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a run of slashes as a trailing slash the template writes', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed/' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.com/feed//'
      const expected = 'feed'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should keep a run of slashes inside a reserved value', () => {
      const table = defineTable([{ key: 'proxy', main: 'https://example.com/proxy/{+url}' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.com/proxy/https://example.org//a'
      const expected: ReadValues<typeof table> = { url: 'https://example.org//a' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a run of slashes behind a base on any host', () => {
      const value = 'https://example.com/announcements//release-news?format=feed&type=rss'
      const expected: ReadValues<typeof pages> = {
        scheme: 'https',
        host: 'example.com',
        base: ['announcements'],
        page: 'release-news',
      }
      const match = pages.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a run of slashes in front of a path on any host', () => {
      const value = 'https://example.com//release-news?format=feed&type=rss'
      const expected: ReadValues<typeof pages> = {
        scheme: 'https',
        host: 'example.com',
        page: 'release-news',
      }
      const match = pages.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a run of slashes inside a base on any host', () => {
      const value = 'https://example.com/en//announcements/release-news?format=feed&type=rss'
      const expected: ReadValues<typeof pages> = {
        scheme: 'https',
        host: 'example.com',
        base: ['en', 'announcements'],
        page: 'release-news',
      }
      const match = pages.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a run of slashes inside a base given', () => {
      const value = 'https://example.com/en//announcements/release-news?format=feed&type=rss'
      const expected: ReadValues<typeof pages> = {
        scheme: 'https',
        host: 'example.com',
        base: ['en', 'announcements'],
        page: 'release-news',
      }
      const match = pages.readUrl(value, { base: 'en/announcements' })

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a run of slashes inside a base given deeper than eight segments', () => {
      const value = 'https://example.com/a/b/c/d//e/f/g/h/i/release-news?format=feed&type=rss'
      const expected: ReadValues<typeof pages> = {
        scheme: 'https',
        host: 'example.com',
        base: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'],
        page: 'release-news',
      }
      const match = pages.readUrl(value, { base: 'a/b/c/d/e/f/g/h/i' })

      expect(match?.values).toEqual(expected)
    })

    itBoth(
      'should read a run of slashes inside a base given deeper than eight segments as lenient',
      () => {
        const value = 'https://example.com/a/b/c/d//e/f/g/h/i/release-news?format=feed&type=rss'
        const match = pages.readUrl(value, { base: 'a/b/c/d/e/f/g/h/i' })

        expect(match?.isLenientMatch).toBe(true)
      },
    )

    it('should read a run of slashes as lenient', () => {
      const value = 'https://example.com/news//world'
      const match = tags.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should not read a run of slashes as exact', () => {
      const value = 'https://example.com/news//world'
      const match = tags.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should not read a run of slashes in front of fixed text as exact', () => {
      const value = 'https://example.com//feed/12'
      const match = items.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth('should read a run of slashes inside a base on any host as lenient', () => {
      const value = 'https://example.com/en//announcements/release-news?format=feed&type=rss'
      const match = pages.readUrl(value, anyHostOptions)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should read one slash between list items as exact', () => {
      const value = 'https://example.com/news/world'
      const match = tags.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write a main URL with one slash for a run inside a list', () => {
      const value = 'https://example.com/news//world'
      const expected = 'https://example.com/news/world'

      expect(tags.getMainUrl(value)).toBe(expected)
    })

    it('should write a main URL with one slash for a run in front of fixed text', () => {
      const value = 'https://example.com//feed/12'
      const expected = 'https://example.com/feed/12'

      expect(items.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a main URL with one slash for a run in front of a value', () => {
      const value = 'https://example.com//release-news?format=feed&type=rss'
      const expected = 'https://example.com/release-news?format=feed&type=rss'

      expect(pages.getMainUrl(value)).toBe(expected)
    })

    it('should build one slash between list items', () => {
      const value = { tags: ['news', 'world'] }
      const expected = 'https://example.com/news/world'

      expect(tags.buildUrl('tags', value)).toBe(expected)
    })

    it('should read a fixed doubled slash as exact', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com//{id}' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.com//12'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read 200 kB of slashes inside a list', () => {
      const value = `https://example.com/a${'/'.repeat(200000)}b`
      const match = tags.readUrl(value)

      expect(match?.key).toBe('tags')
    })

    itBoth('should read 200 kB of slashes on any host', () => {
      const value = `https://example.com/a${'/'.repeat(200000)}b?format=feed&type=rss`
      const match = pages.readUrl(value, anyHostOptions)

      expect(match?.key).toBe('page')
    })

    it('should read a lone slash between two reserved values as one slash', () => {
      const table = defineTable(
        [{ key: 'diff', main: 'https://example.com/compare/{+from}/{+to}' }],
        {
          lenient: { slashRun: true },
        },
      )
      const value = 'https://example.com/compare/main/next'
      const expected: ReadValues<typeof table> = { from: 'main', to: 'next' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep the runs of slashes on both sides of a reserved value in the value', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com/go/{+url}/feed/' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.com/go//docs//feed//'
      const expected: ReadValues<typeof table> = { url: '/docs/' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a reserved value behind fixed text that ends in no slash', () => {
      const table = defineTable([{ key: 'out', main: 'https://example.com/out-{+url}' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.com/out-https://example.org/a'
      const expected: ReadValues<typeof table> = { url: 'https://example.org/a' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep a value checked by a pattern that takes a slash in its segment', () => {
      const table = defineTable(
        [
          {
            key: 'page',
            main: 'https://example.com/{user}/{slug}-{id}/files{/path*}',
            checks: { slug: unspacedRegex },
          },
        ],
        { lenient: { slashRun: true } },
      )
      const value = 'https://example.com/alice/notes-2/files/drafts-3/files/a.md'
      const expected: ReadValues<typeof table> = {
        user: 'alice',
        slug: 'notes',
        id: '2',
        path: ['drafts-3', 'files', 'a.md'],
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep a value checked by a pattern that takes a slash in its segment behind runs', () => {
      const table = defineTable(
        [
          {
            key: 'page',
            main: 'https://example.com/{user}/{slug}-{id}/files{/path*}',
            checks: { slug: unspacedRegex },
          },
        ],
        { lenient: { slashRun: true } },
      )
      const value = 'https://example.com//alice//notes-2/files/drafts-3/files/a.md'
      const expected: ReadValues<typeof table> = {
        user: 'alice',
        slug: 'notes',
        id: '2',
        path: ['drafts-3', 'files', 'a.md'],
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep a value checked by a pattern that takes a slash behind a fixed doubled slash', () => {
      const table = defineTable(
        [
          {
            key: 'page',
            main: 'https://example.com/a//{slug}-{id}/files{/path*}',
            checks: { slug: unspacedRegex },
          },
        ],
        { lenient: { slashRun: true } },
      )
      const value = 'https://example.com/a//notes-2/files/drafts-3/files/a.md'
      const expected: ReadValues<typeof table> = {
        slug: 'notes',
        id: '2',
        path: ['drafts-3', 'files', 'a.md'],
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep a value checked by a pattern that takes a slash in front of a reserved value', () => {
      const table = defineTable(
        [
          {
            key: 'page',
            main: 'https://example.com/{slug}-{id}/{+rest}',
            checks: { slug: unspacedRegex },
          },
        ],
        { lenient: { slashRun: true } },
      )
      const value = 'https://example.com/notes-2/drafts-3/a.md'
      const expected: ReadValues<typeof table> = {
        slug: 'notes',
        id: '2',
        rest: 'drafts-3/a.md',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep a value checked by a pattern that takes a slash in a loose read', () => {
      const table = defineTable(
        [
          {
            key: 'page',
            main: 'https://example.com/{user}/{slug}-{id}/files{/path*}',
            checks: { slug: unspacedRegex },
          },
        ],
        { lenient: { slashRun: true, textCase: true } },
      )
      const value = 'https://example.com/alice/notes-2/Files/drafts-3/files/a.md'
      const expected: ReadValues<typeof table> = {
        user: 'alice',
        slug: 'notes',
        id: '2',
        path: ['drafts-3', 'files', 'a.md'],
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a run of slashes behind a path that ends in a slash after a reserved value', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com/go/{+url}/feed/' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.com/go/docs/feed///'
      const expected: ReadValues<typeof table> = { url: 'docs' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a run of slashes in front of an open tail as lenient', () => {
      const table = defineTable(
        [{ key: 'issue', main: 'https://example.com/issues/{id}{/tail*}' }],
        {
          lenient: { slashRun: true },
        },
      )
      const value = 'https://example.com/issues//5/comments'
      const match = table.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    describe('with the trailing slash mark too', () => {
      const bothMarks = {
        slashRun: true,
        trailingSlash: true,
      }
      const feeds = defineTable([{ key: 'feed', main: 'https://example.com/feed' }], {
        lenient: bothMarks,
      })
      const slashedFeeds = defineTable([{ key: 'feed', main: 'https://example.com/feed/' }], {
        lenient: bothMarks,
      })

      it('should read a run of slashes where the template writes no trailing slash', () => {
        const value = 'https://example.com/feed//'
        const expected = 'feed'
        const match = feeds.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should read a run of slashes where the template writes no trailing slash as lenient', () => {
        const value = 'https://example.com/feed//'
        const match = feeds.readUrl(value)

        expect(match?.isLenientMatch).toBe(true)
      })

      it('should not read a run of slashes where the template writes no trailing slash as exact', () => {
        const value = 'https://example.com/feed//'
        const match = feeds.readUrl(value)

        expect(match?.isExactMatch).toBe(false)
      })

      it('should write a main URL without a trailing slash for a run of three slashes', () => {
        const value = 'https://example.com/feed///'
        const expected = 'https://example.com/feed'

        expect(feeds.getMainUrl(value)).toBe(expected)
      })

      it('should write a main URL with the trailing slash for a run of three slashes', () => {
        const value = 'https://example.com/feed///'
        const expected = 'https://example.com/feed/'

        expect(slashedFeeds.getMainUrl(value)).toBe(expected)
      })

      it('should return undefined for a run of slashes under the slash run mark alone', () => {
        const table = defineTable([{ key: 'feed', main: 'https://example.com/feed' }], {
          lenient: { slashRun: true },
        })
        const value = 'https://example.com/feed//'

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should return undefined for a run of slashes under the trailing slash mark alone', () => {
        const table = defineTable([{ key: 'feed', main: 'https://example.com/feed' }], {
          lenient: { trailingSlash: true },
        })
        const value = 'https://example.com/feed//'

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should return undefined for a run of slashes as a trailing slash under the trailing slash mark alone', () => {
        const table = defineTable([{ key: 'feed', main: 'https://example.com/feed/' }], {
          lenient: { trailingSlash: true },
        })
        const value = 'https://example.com/feed//'

        expect(table.readUrl(value)).toBeUndefined()
      })
    })

    describe('on a row that turns the mark off', () => {
      const offRows = defineTable(
        [
          {
            key: 'page',
            main: '{scheme}://{host}{/base*}/{page}?format=feed&type=rss',
            lenient: { slashRun: false },
          },
        ],
        { hosts: { exact: ['example.com'] }, lenient: { slashRun: true } },
      )

      itBoth('should return undefined for a run of slashes in front of a value', () => {
        const value = 'https://example.com//release-news?format=feed&type=rss'

        expect(offRows.readUrl(value)).toBeUndefined()
      })

      itBoth('should read a run of slashes inside a base on any host', () => {
        const value = 'https://example.com/en//announcements/release-news?format=feed&type=rss'
        const expected: ReadValues<typeof offRows> = {
          scheme: 'https',
          host: 'example.com',
          base: ['en', 'announcements'],
          page: 'release-news',
        }
        const match = offRows.readUrl(value, anyHostOptions)

        expect(match?.values).toEqual(expected)
      })

      itBoth('should read a run of slashes inside a base given', () => {
        const value = 'https://example.com/en//announcements/release-news?format=feed&type=rss'
        const expected: ReadValues<typeof offRows> = {
          scheme: 'https',
          host: 'example.com',
          base: ['en', 'announcements'],
          page: 'release-news',
        }
        const match = offRows.readUrl(value, { base: 'en/announcements' })

        expect(match?.values).toEqual(expected)
      })

      itBoth('should read a run of slashes inside a base as lenient', () => {
        const value = 'https://example.com/en//announcements/release-news?format=feed&type=rss'
        const match = offRows.readUrl(value, anyHostOptions)

        expect(match?.isLenientMatch).toBe(true)
      })

      itBoth('should return undefined for a run of slashes behind a base on any host', () => {
        const value = 'https://example.com/en//release-news?format=feed&type=rss'

        expect(offRows.readUrl(value, anyHostOptions)).toBeUndefined()
      })
    })

    describe('on a template that writes a doubled slash in front of a list', () => {
      const leadingTags = defineTable([{ key: 'tags', main: 'https://example.net/{/tags*}' }], {
        lenient: { slashRun: true },
      })

      it('should build a list behind the first slash', () => {
        const value = { tags: ['news'] }
        const expected = 'https://example.net//news'

        expect(leadingTags.buildUrl('tags', value)).toBe(expected)
      })

      it('should read a list behind the first slash as built', () => {
        const value = 'https://example.net//news'
        const expected: ReadValues<typeof leadingTags> = { tags: ['news'] }
        const match = leadingTags.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should read a list behind the first slash as exact', () => {
        const value = 'https://example.net//news'
        const match = leadingTags.readUrl(value)

        expect(match?.isExactMatch).toBe(true)
      })

      it('should read a list behind three slashes', () => {
        const value = 'https://example.net///news'
        const expected: ReadValues<typeof leadingTags> = { tags: ['news'] }
        const match = leadingTags.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should not read a list behind three slashes as exact', () => {
        const value = 'https://example.net///news'
        const match = leadingTags.readUrl(value)

        expect(match?.isExactMatch).toBe(false)
      })

      it('should read a list behind one slash', () => {
        const value = 'https://example.net/news'
        const expected: ReadValues<typeof leadingTags> = { tags: ['news'] }
        const match = leadingTags.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should not read a list behind one slash as exact', () => {
        const value = 'https://example.net/news'
        const match = leadingTags.readUrl(value)

        expect(match?.isExactMatch).toBe(false)
      })

      it('should write a main URL with the doubled slash for a list behind three slashes', () => {
        const value = 'https://example.net///news'
        const expected = 'https://example.net//news'

        expect(leadingTags.getMainUrl(value)).toBe(expected)
      })
    })

    describe('without the mark', () => {
      it('should return undefined for a doubled slash in front of fixed text', () => {
        const table = defineTable([{ key: 'feed', main: 'https://example.com/feed' }])
        const value = 'https://example.com//feed'

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should return undefined for a run of slashes inside a list', () => {
        const table = defineTable([{ key: 'tags', main: 'https://example.com{/tags*}' }])
        const value = 'https://example.com/news//world'

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should read a doubled slash its template builds', () => {
        const table = defineTable([{ key: 'tags', main: 'https://example.net/{/tags*}' }])
        const value = { tags: ['news'] }
        const expected: ReadValues<typeof table> = { tags: ['news'] }
        const url = table.buildUrl('tags', value) ?? ''
        const match = table.readUrl(url)

        expect(match?.values).toEqual(expected)
      })

      itBoth('should return undefined for a run of slashes in front of a value', () => {
        const value = 'https://example.com//release-news?format=feed&type=rss'

        expect(plainPages.readUrl(value)).toBeUndefined()
      })

      itBoth('should return undefined for a run of slashes behind a base on any host', () => {
        const value = 'https://example.com/announcements//release-news?format=feed&type=rss'

        expect(plainPages.readUrl(value, anyHostOptions)).toBeUndefined()
      })
    })

    it('should read a run in front of a reserved value as part of the value', () => {
      const table = defineTable([{ key: 'raw', main: 'http://example.com/{+raw}' }], {
        lenient: { slashRun: true },
      })
      const value = 'http://example.com//a'
      const expected = { raw: '/a' }
      const values = table.readUrl(value)?.values

      expect(values).toEqual(expected)
    })

    it('should read a run behind a reserved value as part of the value', () => {
      const table = defineTable([{ key: 'raw', main: 'http://example.com/{a}/{+raw}/{b}' }], {
        lenient: { slashRun: true },
      })
      const value = 'http://example.com/a/b//c'
      const expected = {
        a: 'a',
        raw: 'b/',
        b: 'c',
      }
      const values = table.readUrl(value)?.values

      expect(values).toEqual(expected)
    })

    it('should read a run in front of the trailing slash as part of a reserved value', () => {
      const table = defineTable([{ key: 'raw', main: 'http://example.com/{+raw}/' }], {
        lenient: { slashRun: true },
      })
      const value = 'http://example.com//a//'
      const expected = { raw: '/a/' }
      const values = table.readUrl(value)?.values

      expect(values).toEqual(expected)
    })

    it('should read a run by a more specific alias before its main reads it as written', () => {
      const table = defineTable(
        [
          {
            key: 'raw',
            main: 'http://example.com/{+raw}',
            aliases: ['http://example.com/legacy/{+raw}'],
          },
        ],
        { lenient: { slashRun: true } },
      )
      const value = 'http://example.com//legacy/x'
      const expected = 'http://example.com/x'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should write a reserved value that keeps a run as its own main URL', () => {
      const table = defineTable([{ key: 'raw', main: 'http://example.com/{+raw}' }], {
        lenient: { slashRun: true },
      })
      const value = 'http://example.com//a'

      expect(table.getMainUrl(value)).toBe(value)
    })

    it('should read a run on the trailing slash of a path with two values in a segment', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{slug}-{id}/feed/' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.com/a-b/feed//'
      const expected = 'https://example.com/a-b/feed/'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should read a base behind a run of slashes into raw values without the empty segment',
      () => {
        const table = defineTable(
          [{ key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php{?t}' }],
          { lenient: { slashRun: true } },
        )
        const value = 'https://example.org/community//forum/viewtopic.php?t=5'
        const options: UrlReadOptions = { isAnyHost: true }
        const expected = ['community', 'forum']
        const rawValues = table.readUrl(value, options)?.rawValues

        expect(rawValues?.base).toEqual(expected)
      },
    )

    itBoth('should read a run of slashes in front of the path under an empty base', () => {
      const table = defineTable([{ key: 'topic', main: '{scheme}://{host}/viewtopic.php{?t}' }], {
        lenient: { slashRun: true },
      })
      const value = 'https://example.org//viewtopic.php?t=5'
      const options: UrlReadOptions = { base: [] }
      const expected = 'topic'
      const match = table.readUrl(value, options)

      expect(match?.key).toBe(expected)
    })
  })

  describe('with a fragment of pairs', () => {
    type FragmentMatch = Pick<UrlMatch<string, UrlRow>, 'key' | 'values'> &
      Partial<Pick<UrlMatch<string, UrlRow>, 'isExactMatch' | 'isLenientMatch'>>
    type FragmentReadCase = [value: string, expected: FragmentMatch]
    type FragmentBuildCase = [
      key: 'clip' | 'search' | 'plus' | 'quote' | 'equals',
      values: UrlValues,
      rawValues: UrlRawValues,
      expected: string | undefined,
    ]
    type FragmentThrowCase = [main: string, lenient: UrlLenient, message: string]

    const queryLikeFragment: UrlLenient = { queryLikeFragment: true }
    const exact = {
      isExactMatch: true,
      isLenientMatch: false,
    }
    const notExact = {
      isExactMatch: false,
      isLenientMatch: false,
    }
    const lenient = {
      isExactMatch: false,
      isLenientMatch: true,
    }
    const pairs = defineTable(
      [
        { key: 'clip', main: 'https://video.example.com/v/{id}#t={t}{&end}' },
        { key: 'watch', main: 'https://video.example.com/watch#!v={id}' },
        { key: 'search', main: 'https://search.example.com/#q={q}' },
        { key: 'video', main: 'https://modes.example.com/v/{id}#t={t}' },
        { key: 'cut', main: 'https://modes.example.com/v/{id}#t={t}&mode=clip' },
        { key: 'plus', main: 'https://plus.example.com/v/{id}#lang=c+&t={t}' },
        { key: 'plusName', main: 'https://plus.example.com/n/{id}#a+b=1&t={t}' },
        { key: 'muted', main: 'https://muted.example.com/v/{id}#t={t}&muted=' },
        { key: 'passed', main: 'https://passed.example.com/v/{id}{?rest*}#t={t}' },
        { key: 'passedCut', main: 'https://passed.example.com/v/{id}{?rest*}#t={t}&mode=clip' },
        { key: 'plain', main: 'https://plain.example.com/v/{id}' },
        { key: 'quote', main: "https://quote.example.com/v/{id}#name=o'neil&t={t}" },
        { key: 'equals', main: 'https://equals.example.com/v/{id}#a%3Db=1&t={t}' },
        { key: 'stray', main: 'https://stray.example.com/v/{id}#t={t}&' },
        { key: 'plainCut', main: 'https://plain.example.com/v/{id}#t={t}&mode=clip' },
        {
          key: 'kept',
          main: 'https://kept.example.com/v/{id}#t={t}{&end}',
          aliases: ['https://alias.example.com/v/{id}#t={t}{&end}'],
        },
      ],
      { lenient: queryLikeFragment },
    )
    const fixedText = defineTable([
      { key: 'clip', main: 'https://video.example.com/v/{id}#t={t}' },
      { key: 'range', main: 'https://video.example.com/r/{id}#t={t}&end={end}' },
    ])

    const readCases: Array<FragmentReadCase> = [
      [
        'https://stray.example.com/v/abc#x=1&t=30',
        { key: 'stray', values: { id: 'abc', t: '30' } },
      ],
      [
        'https://equals.example.com/v/abc#t=1&a%3Db=1',
        { key: 'equals', values: { id: 'abc', t: '1' } },
      ],
      [
        "https://quote.example.com/v/abc#name=o'neil&t=1",
        { key: 'quote', values: { id: 'abc', t: '1' }, ...exact },
      ],
      [
        'https://passed.example.com/v/abc#t=30&mode=clip',
        { key: 'passedCut', values: { id: 'abc', t: '30' } },
      ],
      ['https://passed.example.com/v/abc#t=30', { key: 'passed', values: { id: 'abc', t: '30' } }],
      [
        'https://plain.example.com/v/abc#t=30&mode=clip',
        { key: 'plainCut', values: { id: 'abc', t: '30' } },
      ],
      ['https://plain.example.com/v/abc#t=30', { key: 'plain', values: { id: 'abc' } }],
      [
        'https://muted.example.com/v/abc#muted&t=30',
        { key: 'muted', values: { id: 'abc', t: '30' }, ...exact },
      ],
      [
        'https://muted.example.com/v/abc#muted=&t=30',
        { key: 'muted', values: { id: 'abc', t: '30' }, ...notExact },
      ],
      [
        'https://video.example.com/v/abc#t=30&end=60',
        { key: 'clip', values: { id: 'abc', t: '30', end: '60' }, ...exact },
      ],
      [
        'https://video.example.com/v/abc#end=60&t=30',
        { key: 'clip', values: { id: 'abc', t: '30', end: '60' }, ...exact },
      ],
      [
        'https://video.example.com/v/abc#x=1&t=30&end=60',
        { key: 'clip', values: { id: 'abc', t: '30', end: '60' }, ...exact },
      ],
      ['https://video.example.com/v/abc#t=30', { key: 'clip', values: { id: 'abc', t: '30' } }],
      [
        'https://video.example.com/v/abc#t=30&t=30',
        { key: 'clip', values: { id: 'abc', t: '30' }, ...notExact },
      ],
      [
        'https://video.example.com/v/abc#?secret=abc&t=30',
        { key: 'clip', values: { id: 'abc', t: '30' }, ...lenient },
      ],
      [
        'https://video.example.com/watch#feature=related&!v=abc',
        { key: 'watch', values: { id: 'abc' } },
      ],
      [
        'https://search.example.com/#q=Hyde+Park',
        { key: 'search', values: { q: 'Hyde Park' }, ...exact },
      ],
      ['https://search.example.com/#?q=cats', { key: 'search', values: { q: 'cats' }, ...lenient }],
      [
        'https://modes.example.com/v/abc#t=30&mode=clip',
        { key: 'cut', values: { id: 'abc', t: '30' } },
      ],
      [
        'https://modes.example.com/v/abc#mode=clip&t=30',
        { key: 'cut', values: { id: 'abc', t: '30' } },
      ],
      ['https://modes.example.com/v/abc#t=30', { key: 'video', values: { id: 'abc', t: '30' } }],
      [
        'https://plus.example.com/v/abc#lang=c+&t=30',
        { key: 'plus', values: { id: 'abc', t: '30' }, ...exact },
      ],
      [
        'https://plus.example.com/v/abc#lang=c%20&t=30',
        { key: 'plus', values: { id: 'abc', t: '30' } },
      ],
      [
        'https://plus.example.com/n/abc#a+b=1&t=30',
        { key: 'plusName', values: { id: 'abc', t: '30' } },
      ],
    ]
    const fixedTextReadCases: Array<FragmentReadCase> = [
      [
        'https://video.example.com/v/abc#t=30&end=60',
        { key: 'clip', values: { id: 'abc', t: '30&end=60' } },
      ],
    ]
    const refusedReads = [
      'https://equals.example.com/v/abc#a=b=1&t=1',
      'https://passed.example.com/v/abc#t=30&mode=other',
      'https://plain.example.com/v/abc#t=30&mode=other',
      'https://video.example.com/v/abc#end=60',
      'https://video.example.com/v/abc#t=30&t=31',
      'https://modes.example.com/v/abc#t=30&mode=other',
      'https://plus.example.com/v/abc#lang=c%2B&t=30',
    ]
    const fixedTextRefusedReads = [
      'https://video.example.com/r/abc#end=60&t=30',
      'https://video.example.com/r/abc#?t=30&end=60',
    ]
    const mainUrlCases: Array<[value: string, expected: string | undefined]> = [
      ['https://stray.example.com/v/abc#x=1&t=30', 'https://stray.example.com/v/abc#t=30&x=1'],
      [
        'https://equals.example.com/v/abc#t=1&a%3Db=1',
        'https://equals.example.com/v/abc#a%3Db=1&t=1',
      ],
      [
        "https://quote.example.com/v/abc#name=o'neil&t=1",
        "https://quote.example.com/v/abc#name=o'neil&t=1",
      ],
      ['https://video.example.com/v/abc#t=a%26b', 'https://video.example.com/v/abc#t=a%26b'],
      [
        'https://video.example.com/v/abc#t=a%26b&end=a%3Bb',
        'https://video.example.com/v/abc#t=a%26b&end=a;b',
      ],
      [
        'https://video.example.com/v/abc#end=60&t=30',
        'https://video.example.com/v/abc#t=30&end=60',
      ],
      ['https://video.example.com/v/abc#t=30&x=1', 'https://video.example.com/v/abc#t=30'],
      ['https://video.example.com/v/abc#?secret=abc&t=30', 'https://video.example.com/v/abc#t=30'],
      ['https://search.example.com/#q=Hyde+Park', 'https://search.example.com/#q=Hyde%20Park'],
      ['https://search.example.com/#q=Hyde%2BPark', 'https://search.example.com/#q=Hyde%2BPark'],
      ['https://search.example.com/#?q=cats', 'https://search.example.com/#q=cats'],
      [
        'https://modes.example.com/v/abc#t=30&mode=clip',
        'https://modes.example.com/v/abc#t=30&mode=clip',
      ],
      [
        'https://plus.example.com/v/abc#lang=c+&t=30',
        'https://plus.example.com/v/abc#lang=c+&t=30',
      ],
      [
        'https://plus.example.com/v/abc#lang=c+&t=30&t=30',
        'https://plus.example.com/v/abc#lang=c+&t=30',
      ],
      [
        'https://plus.example.com/v/abc#lang=c%20&t=30&t=30',
        'https://plus.example.com/v/abc#lang=c+&t=30',
      ],
      [
        'https://kept.example.com/v/abc?end=99#t=30&end=60',
        'https://kept.example.com/v/abc?end=99#t=30&end=60',
      ],
      [
        'https://kept.example.com/v/abc?end=60#t=30&end=60',
        'https://kept.example.com/v/abc?end=60#t=30&end=60',
      ],
      [
        'https://kept.example.com/v/abc?foo=1#t=30&end=60',
        'https://kept.example.com/v/abc?foo=1#t=30&end=60',
      ],
      [
        'https://alias.example.com/v/abc?end=1#t=5&end=2',
        'https://kept.example.com/v/abc?end=1#t=5&end=2',
      ],
    ]
    const buildCases: Array<FragmentBuildCase> = [
      ['equals', { id: 'abc', t: '1' }, {}, 'https://equals.example.com/v/abc#a%3Db=1&t=1'],
      ['quote', { id: 'abc', t: '1' }, {}, "https://quote.example.com/v/abc#name=o'neil&t=1"],
      [
        'clip',
        { id: 'abc', end: '60', t: '30' },
        {},
        'https://video.example.com/v/abc#t=30&end=60',
      ],
      ['clip', { id: 'abc', t: 'a&b#c' }, {}, 'https://video.example.com/v/abc#t=a%26b%23c'],
      ['clip', { id: 'abc', end: '60' }, {}, undefined],
      ['search', { q: 'Hyde+Park' }, {}, 'https://search.example.com/#q=Hyde%2BPark'],
      [
        'search',
        { q: 'Hyde Park' },
        { q: 'Hyde+Park' },
        'https://search.example.com/#q=Hyde%20Park',
      ],
      ['plus', { id: 'abc', t: '30' }, {}, 'https://plus.example.com/v/abc#lang=c+&t=30'],
    ]
    const markCases: Array<[value: string, lenient: UrlLenient, expected: string]> = [
      [
        'https://video.example.com/v/abc#t=30&amp;end=60',
        { ampersandEntity: true },
        'https://video.example.com/v/abc#t=30&end=60',
      ],
      [
        'https://video.example.com/v/abc#end=60&#038;t=30',
        { ampersandEntity: true },
        'https://video.example.com/v/abc#t=30&end=60',
      ],
      [
        'https://video.example.com/v/abc#end=60;t=30',
        { semicolonSeparator: true },
        'https://video.example.com/v/abc#t=30&end=60',
      ],
    ]
    const throwCases: Array<FragmentThrowCase> = [
      [
        'https://video.example.com/v/{id}#t={t}{&end}',
        {},
        'Not a URL template: https://video.example.com/v/{id}#t={t}{&end}',
      ],
      [
        'https://video.example.com/v/{id}#{&end}',
        {},
        'Not a URL template: https://video.example.com/v/{id}#{&end}',
      ],
      [
        'https://video.example.com/#!/v/{id}{&end}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/#!/v/{id}{&end}',
      ],
      [
        'https://video.example.com/v{?end}#t={t}{&end}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/v{?end}#t={t}{&end}',
      ],
      [
        'https://video.example.com/v?end=1#t={t}{&end}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/v?end=1#t={t}{&end}',
      ],
      [
        'https://video.example.com/v?END=1#t={t}{&end}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/v?END=1#t={t}{&end}',
      ],
      [
        'https://video.example.com/v/{id}#t={t}&t={t}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/v/{id}#t={t}&t={t}',
      ],
      [
        'https://video.example.com/v/{id}#t={t};s&end={end}',
        { ...queryLikeFragment, semicolonSeparator: true },
        'The clip row writes ; in its fragment pairs, which semicolonSeparator reads as a separator',
      ],
      [
        'https://video.example.com/v/{id}{?rest*}#{&rest*}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/v/{id}{?rest*}#{&rest*}',
      ],
      [
        'https://video.example.com/v/{id}{?rest*}#rest={rest}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/v/{id}{?rest*}#rest={rest}',
      ],
      [
        'https://video.example.com/v/{id}?rest={rest}#{&rest*}',
        queryLikeFragment,
        'Not a URL template: https://video.example.com/v/{id}?rest={rest}#{&rest*}',
      ],
    ]
    const moveCases: Array<[main: string, alias: string, value: string, expected: string]> = [
      [
        'https://video.example.com/v/{id}{?end}#t={t}',
        'https://old.example.com/v/{id}#t={t}{&end}',
        'https://old.example.com/v/abc#end=6&t=5',
        'https://video.example.com/v/abc?end=6#t=5',
      ],
      [
        'https://video.example.com/v?v={id}',
        'https://old.example.com/v#v={id}',
        'https://old.example.com/v#v=abc',
        'https://video.example.com/v?v=abc',
      ],
      [
        'https://video.example.com/v/{id}#{&t,end}',
        'https://old.example.com/v/{id}?t={t}#{&end}',
        'https://old.example.com/v/abc?t=5#end=6',
        'https://video.example.com/v/abc#t=5&end=6',
      ],
      [
        'https://video.example.com/s#{q}',
        'https://old.example.com/s#q={q}',
        'https://old.example.com/s#q=Hyde+Park',
        'https://video.example.com/s#Hyde%20Park',
      ],
      [
        'https://video.example.com/s#q={q}',
        'https://old.example.com/s#{q}',
        'https://old.example.com/s#Hyde+Park',
        'https://video.example.com/s#q=Hyde%2BPark',
      ],
      [
        'https://video.example.com/s#t={t}{&rest*}',
        'https://old.example.com/s?t={t}{&rest*}',
        "https://old.example.com/s?r=a+b&t=5&q=o'n&flag",
        "https://video.example.com/s#t=5&r=a%20b&q=o'n&flag",
      ],
      [
        'https://video.example.com/s?t={t}{&rest*}',
        'https://old.example.com/s#t={t}{&rest*}',
        "https://old.example.com/s#r=a+b&t=5&q=o'n&flag",
        'https://video.example.com/s?t=5&r=a%20b&q=o%27n&flag',
      ],
      [
        'https://video.example.com/s#view=full{&rest*}',
        'https://old.example.com/s{?rest*}',
        'https://old.example.com/s?view=full',
        'https://video.example.com/s#view=full',
      ],
      [
        'https://video.example.com/s?alt=rss#{&rest*}',
        'https://old.example.com/s{?rest*}',
        'https://old.example.com/s?alt=rss',
        'https://video.example.com/s?alt=rss',
      ],
      [
        'https://video.example.com/s{?rest*}#view=full',
        'https://old.example.com/s#{&rest*}',
        'https://old.example.com/s#view=full',
        'https://video.example.com/s#view=full',
      ],
      [
        'https://video.example.com/s{?second*}#{&first*}',
        'https://old.example.com/s{?first*}#{&second*}',
        'https://old.example.com/s?p=1#q=2',
        'https://video.example.com/s?q=2#p=1',
      ],
      [
        'https://video.example.com/s#{&a,rest*}',
        'https://old.example.com/s{?a,rest*}',
        'https://old.example.com/s?a&r',
        'https://video.example.com/s#a&r',
      ],
      [
        'https://video.example.com/s{?a,rest*}',
        'https://old.example.com/s#{&a,rest*}',
        'https://old.example.com/s#a&r',
        'https://video.example.com/s?a&r',
      ],
      [
        'https://video.example.com/s#{+q}',
        'https://old.example.com/s#q={q}',
        'https://old.example.com/s#q=a/b',
        'https://video.example.com/s#a/b',
      ],
    ]
    const reservedCases: Array<string> = [
      'https://video.example.com/v/{id}#t={+t}',
      'https://video.example.com/v/{id}#t={+t}&end={end}',
    ]
    const passedCases: Array<[main: string, alias: string, value: string, expected: string]> = [
      [
        'https://video.example.com/v/{id}{?rest*}#t={t}',
        'https://old.example.com/v/{id}#t={t}{&end}',
        'https://old.example.com/v/abc#t=5&end=6',
        'https://video.example.com/v/abc#t=5&end=6',
      ],
      [
        'https://video.example.com/v/{id}#t={t}{&end}',
        'https://old.example.com/v/{id}{?rest*}#t={t}',
        'https://old.example.com/v/abc?x=1#t=5',
        'https://video.example.com/v/abc?x=1#t=5',
      ],
      [
        'https://video.example.com/v/{id}{?rest*}',
        'https://old.example.com/v/{id}#t={t}',
        'https://old.example.com/v/abc#t=5',
        'https://video.example.com/v/abc',
      ],
      [
        'https://video.example.com/v/{id}{?rest*}',
        'https://old.example.com/v/{id}?t={t}',
        'https://old.example.com/v/abc?t=5',
        'https://video.example.com/v/abc',
      ],
    ]
    const sharedPartCases: Array<[main: string, alias: string, value: string, expected: string]> = [
      [
        'https://docs.example.com/d/{id}/edit#gid={gid}',
        'https://docs.example.com/d/{id}/edit?gid={gid}#gid={gid}',
        'https://docs.example.com/d/a/edit?gid=1#gid=1',
        'https://docs.example.com/d/a/edit#gid=1',
      ],
      [
        'https://docs.example.com/d/{id}/edit?gid={gid}#gid={gid}',
        'https://docs.example.com/d/{id}/edit?gid={gid}',
        'https://docs.example.com/d/a/edit?gid=1',
        'https://docs.example.com/d/a/edit?gid=1#gid=1',
      ],
    ]
    const anchorCases: Array<[value: string, mark: UrlLenient, expected: FragmentMatch]> = [
      ['https://ex.com/v/abc#mode', {}, { key: 'page', values: { slug: 'abc' } }],
      ['https://ex.com/a#mode', queryLikeFragment, { key: 'rest', values: { rest: 'a#mode' } }],
      ['https://ex.com/a#mode', {}, { key: 'rest', values: { rest: 'a#mode' } }],
    ]
    const fixedValueCases: Array<[value: string, main: string, aliases: Array<string>]> = [
      [
        'https://ex.com/w/a#t=1&mode=clip',
        'https://ex.com/v/{id}#t={t}',
        ['https://ex.com/w/{id}#t={t}&mode={m}', 'https://ex.com/w/{id}#t={t}&mode=clip'],
      ],
      [
        'https://ex.com/w/a?t=1&mode=clip',
        'https://ex.com/v/{id}?t={t}',
        ['https://ex.com/w/{id}?t={t}&mode={m}', 'https://ex.com/w/{id}?t={t}&mode=clip'],
      ],
    ]
    const mainPairCases: Array<[main: string, value: string]> = [
      [
        'https://video.example.com/feeds#alt=rss',
        'https://old.example.com/rss.xml#alt=rss&alt=rss',
      ],
      [
        'https://video.example.com/feeds?alt=rss',
        'https://old.example.com/rss.xml?alt=rss&alt=rss',
      ],
      ['https://video.example.com/feeds#alt=rss', 'https://old.example.com/rss.xml#ALT=rss'],
      ['https://video.example.com/feeds?alt=rss', 'https://old.example.com/rss.xml?ALT=rss'],
      ['https://video.example.com/feeds#alt=rss', 'https://old.example.com/rss.xml#%61lt=rss'],
      ['https://video.example.com/feeds?alt=rss', 'https://old.example.com/rss.xml?%61lt=rss'],
    ]
    const listCases: Array<[main: string, alias: string]> = [
      ['https://video.example.com/v/{id}#t={t}{&end}', 'https://old.example.com/v/{id}/{t}{/end*}'],
      ['https://video.example.com/v/{id}?t={t}{&end}', 'https://old.example.com/v/{id}/{t}{/end*}'],
    ]
    const takenCases: Array<[main: string, lenient: UrlLenient]> = [
      ['https://video.example.com/v{?end}#end=1&t={t}', queryLikeFragment],
      ['https://docs.example.com/d/{id}/preview?gid={gid}#gid={tab}', queryLikeFragment],
      ['https://video.example.com/v?t=1#t={t}', queryLikeFragment],
      ['https://docs.example.com/d/{id}/preview{?gid}#gid={tab}', {}],
      ['https://video.example.com/v/{id}#t={t}&muted', {}],
      ['https://video.example.com/#!/video/{id}', queryLikeFragment],
      ['https://video.example.com/#!/video/{id}&autoplay=1', queryLikeFragment],
      ['https://video.example.com/v/{id}#t={t}&', queryLikeFragment],
    ]

    it.each(readCases)('should read %s', (value, expected) => {
      expect(pairs.readUrl(value)).toMatchObject(expected)
    })

    it.each(refusedReads)('should return undefined for %s', (value) => {
      expect(pairs.readUrl(value)).toBeUndefined()
    })

    it.each(fixedTextReadCases)(
      'should read %s as fixed text without the mark',
      (value, expected) => {
        expect(fixedText.readUrl(value)).toMatchObject(expected)
      },
    )

    it.each(fixedTextRefusedReads)('should return undefined for %s without the mark', (value) => {
      expect(fixedText.readUrl(value)).toBeUndefined()
    })

    it.each(mainUrlCases)('should write the main URL of %s', (value, expected) => {
      expect(pairs.getMainUrl(value)).toBe(expected)
    })

    it.each(buildCases)('should build %s from %o', (key, values, rawValues, expected) => {
      const options: UrlBuildOptions<UrlRow> = { rawValues }

      expect(pairs.buildUrl(key, values, options)).toBe(expected)
    })

    it.each(markCases)('should read %s under %o as lenient', (value, mark, expected) => {
      const table = defineTable(
        [{ key: 'clip', main: 'https://video.example.com/v/{id}#t={t}{&end}' }],
        {
          lenient: { ...queryLikeFragment, ...mark },
        },
      )
      const match = table.readUrl(value)

      expect(match).toMatchObject({ values: { id: 'abc', t: '30', end: '60' }, ...lenient })
      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should build a ; in a fragment value escaped under the semicolon separator mark', () => {
      const table = defineTable([{ key: 'clip', main: 'https://video.example.com/v/{id}#t={t}' }], {
        lenient: { ...queryLikeFragment, semicolonSeparator: true },
      })

      expect(table.buildUrl('clip', { id: 'abc', t: 'a;b' })).toBe(
        'https://video.example.com/v/abc#t=a%3Bb',
      )
    })

    it('should read a pair behind #? as lenient where ?? reads exact', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed#t={t}' }], {
        lenient: queryLikeFragment,
      })
      const value = 'https://example.com/feed#??x=1&t=1'

      expect(table.getMainUrl(value)).toBe('https://example.com/feed#t=1&?x=1')
      expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(
        'https://example.com/feed#t=1&%3Fx=1',
      )
      expect(table.readUrl(value)).toMatchObject(lenient)
    })

    it('should escape a passed name that opens on ? behind the #', () => {
      const table = defineTable([{ key: 'clip', main: 'https://example.com/v/{id}#{&rest*}' }], {
        lenient: queryLikeFragment,
      })
      const expected = 'https://example.com/v/a#%3Fx=1'

      expect(table.buildUrl('clip', { id: 'a', rest: { '?x': '1' } })).toBe(expected)
    })

    it('should read pairs behind #? only the main URL reads as lenient', () => {
      const table = defineTable(
        [
          {
            key: 'watch',
            main: 'https://example.com/watch/{id}#{&t}',
            aliases: ['https://example.com/v/{id}'],
          },
        ],
        { lenient: queryLikeFragment },
      )
      const match = table.readUrl('https://example.com/v/1#?t=30')

      expect(table.getMainUrl('https://example.com/v/1#?t=30')).toBe(
        'https://example.com/watch/1#t=30',
      )
      expect(match).toMatchObject(lenient)
    })

    it.each(throwCases)('should throw for %s under %o', (main, mark, message) => {
      const throwing = () => defineTable([{ key: 'clip', main }], { lenient: mark })

      expect(throwing).toThrow(message)
    })

    it.each(moveCases)(
      'should move a value between the parts for %s beside %s, as the query does between names',
      (main, alias, value, expected) => {
        const table = defineTable([{ key: 'clip', main, aliases: [alias] }], {
          lenient: queryLikeFragment,
        })

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )

    it.each(reservedCases)(
      'should throw for a reserved value in fragment pairs, as in a query, in %s',
      (main) => {
        const throwing = () => defineTable([{ key: 'clip', main }], { lenient: queryLikeFragment })

        expect(throwing).toThrow('outside its path')
      },
    )

    it.each(reservedCases)('should define %s as a text fragment without the mark', (main) => {
      const defining = () => defineTable([{ key: 'clip', main }])

      expect(defining).not.toThrow()
    })

    it('should keep a value in its own part when only two aliases read it from different parts', () => {
      const table = defineTable(
        [
          {
            key: 'clip',
            main: 'https://video.example.com/v/{id}',
            aliases: [
              'https://old.example.com/v/{id}{?end}',
              'https://legacy.example.com/v/{id}#{&end}',
            ],
          },
        ],
        { lenient: queryLikeFragment },
      )
      const fromQuery = table.getMainUrl('https://old.example.com/v/abc?end=5')
      const fromFragment = table.getMainUrl('https://legacy.example.com/v/abc#end=5')

      expect(fromQuery).toBe('https://video.example.com/v/abc?end=5')
      expect(fromFragment).toBe('https://video.example.com/v/abc#end=5')
    })

    it('should read &amp; behind a # of a fragment under the entity mark', () => {
      const table = defineTable([{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&end}' }], {
        lenient: { ...queryLikeFragment, ampersandEntity: true },
      })

      expect(table.readUrl('https://ex.com/v/abc#t=1#x&amp;end=2')).toMatchObject({
        values: { id: 'abc', t: '1#x', end: '2' },
        ...lenient,
      })
    })

    it.each(sharedPartCases)(
      'should define %s beside %s, which read a name from one part',
      (main, alias, value, expected) => {
        const table = defineTable([{ key: 'clip', main, aliases: [alias] }], {
          lenient: queryLikeFragment,
        })

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )

    it.each(anchorCases)(
      'should read the anchor of %s beside a row that sets a fragment pair under %o',
      (value, mark, expected) => {
        const table = defineTable(
          [
            { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
            { key: 'page', main: 'https://ex.com/v/{slug}' },
            { key: 'rest', main: 'https://ex.com/{+rest}' },
          ],
          { lenient: mark },
        )

        expect(table.readUrl(value)).toMatchObject(expected)
      },
    )

    itBoth('should refuse a lone name beside a row that sets it, as the query refuses it', () => {
      const table = defineTable([
        { key: 'cut', main: 'https://ex.com/v/{id}?t={t}&mode=clip' },
        { key: 'page', main: 'https://ex.com/v/{slug}' },
        { key: 'rest', main: 'https://ex.com/{+rest}' },
      ])

      expect(table.readUrl('https://ex.com/v/abc?mode')).toBeUndefined()
    })

    it.each(fixedValueCases)(
      'should read %s by the alias that sets the value, as a fixed pair is text',
      (value, main, aliases) => {
        const table = defineTable([{ key: 'clip', main, aliases }], { lenient: queryLikeFragment })

        const match = table.readUrl(value)

        expect(match?.values).toEqual({ id: 'a', t: '1' })
      },
    )

    it.each(passedCases)(
      'should define %s beside %s, whose passed pairs move no value',
      (main, alias, value, expected) => {
        const table = defineTable([{ key: 'clip', main, aliases: [alias] }], {
          lenient: queryLikeFragment,
        })

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )

    it.each(mainPairCases)(
      'should return undefined for the main URL %s of %s, which gives a pair it sets twice or spelled otherwise',
      (main, value) => {
        const table = defineTable(
          [{ key: 'feed', main, aliases: ['https://old.example.com/rss.xml'] }],
          { lenient: queryLikeFragment },
        )

        expect(table.readUrl(value)).toMatchObject({ key: 'feed' })
        expect(table.getMainUrl(value)).toBeUndefined()
      },
    )

    it.each(listCases)('should throw for %s beside %s, which write a list', (main, alias) => {
      const throwing = () => {
        return defineTable([{ key: 'clip', main, aliases: [alias] }], {
          lenient: queryLikeFragment,
        })
      }

      expect(throwing).toThrow('The clip row writes end as a list')
    })

    it.each(takenCases)('should take %s under %o', (main, mark) => {
      const throwing = () => defineTable([{ key: 'clip', main }], { lenient: mark })

      expect(throwing).not.toThrow()
    })

    it('should read a leading ? of a text fragment as written under the mark', () => {
      const table = defineTable([{ key: 'app', main: 'https://ex.com/app#?id={id}' }], {
        lenient: queryLikeFragment,
      })

      expect(table.readUrl('https://ex.com/app#?id=5')).toMatchObject({
        key: 'app',
        values: { id: '5' },
        ...exact,
      })
    })

    it('should keep a leading ? of a fragment the row does not read under the mark', () => {
      const table = defineTable([{ key: 'feed', main: 'https://ex.com/feed' }], {
        lenient: queryLikeFragment,
      })

      expect(table.getMainUrl('https://ex.com/feed#?x')).toBe('https://ex.com/feed#?x')
    })

    it('should read a ; of a text fragment as written under the semicolon separator mark', () => {
      const table = defineTable([{ key: 'video', main: 'https://ex.com/#!/video/{id}' }], {
        lenient: { ...queryLikeFragment, semicolonSeparator: true },
      })

      expect(table.readUrl('https://ex.com/#!/video/a;b')).toMatchObject({
        key: 'video',
        values: { id: 'a;b' },
        ...exact,
      })
    })

    it('should read a fragment a reserved value takes as written under the mark', () => {
      const table = defineTable([{ key: 'rest', main: 'https://ex.com/{+rest}' }], {
        lenient: queryLikeFragment,
      })

      expect(table.readUrl('https://ex.com/a#?b')).toMatchObject({ key: 'rest', ...exact })
    })

    it('should read fragment pairs into a text fragment beside a row that sets one', () => {
      const table = defineTable(
        [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'any', main: 'https://ex.com/v/{id}{#hash}' },
        ],
        { lenient: queryLikeFragment },
      )

      expect(table.readUrl('https://ex.com/v/abc#mode=other')).toMatchObject({
        key: 'any',
        values: { id: 'abc', hash: 'mode=other' },
      })
    })

    it('should return undefined for a fragment pair a checked row reads beside a plain row', () => {
      const table = defineTable(
        [
          { key: 'a', main: 'https://ex.com/v/{id}#t={t}', checks: { id: digitsRegex } },
          { key: 'b', main: 'https://ex.com/v/{slug}' },
        ],
        { lenient: queryLikeFragment },
      )

      expect(table.readUrl('https://ex.com/v/abc#t=1')).toBeUndefined()
    })

    it('should return undefined for a query pair a checked row reads beside a fragment row', () => {
      const table = defineTable(
        [
          { key: 'a', main: 'https://ex.com/v/{id}?t={t}', checks: { id: digitsRegex } },
          { key: 'b', main: 'https://ex.com/v/{slug}#t={t}' },
        ],
        { lenient: queryLikeFragment },
      )

      expect(table.readUrl('https://ex.com/v/abc?t=1#t=2')).toBeUndefined()
    })

    const bareNameHashes: Array<string> = ['t=1&muted', 'muted&t=1']

    it.each(bareNameHashes)('should read a bare name beside fragment pairs in %s', (hash) => {
      const table = defineTable([{ key: 'clip', main: 'https://ex.com/v#t={t}&muted' }], {
        lenient: queryLikeFragment,
      })
      const expected = 'https://ex.com/v#t=1&muted'

      expect(table.getMainUrl(`https://ex.com/v#${hash}`)).toBe(expected)
    })

    it('should return undefined without the bare name a fragment writes beside its pairs', () => {
      const table = defineTable([{ key: 'clip', main: 'https://ex.com/v#t={t}&muted' }], {
        lenient: queryLikeFragment,
      })

      expect(table.readUrl('https://ex.com/v#t=1')).toBeUndefined()
    })

    const valuedFlagHashes: Array<string> = ['p2&t=1', 't=1&p2', 't=1&p2&e=1']

    it.each(valuedFlagHashes)(
      'should read a flag that holds a value beside fragment pairs in %s',
      (hash) => {
        const table = defineTable([{ key: 'clip', main: 'https://ex.com/v#t={t}&p{part}' }], {
          lenient: queryLikeFragment,
        })

        const expected = { values: { t: '1', part: '2' } }

        expect(table.readUrl(`https://ex.com/v#${hash}`)).toMatchObject(expected)
      },
    )

    it('should drop an unread fragment beside pairs that move in under isFragmentKept: false', () => {
      const table = defineTable(
        [{ key: 'clip', main: 'https://ex.com/w#{&rest*}', aliases: ['https://ex.com/s{?rest*}'] }],
        { lenient: queryLikeFragment, isFragmentKept: false },
      )
      const value = 'https://ex.com/s?r=1#section'
      const expected = 'https://ex.com/w#r=1'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should keep a query pair the main URL names beside pairs that move in', () => {
      const table = defineTable(
        [
          {
            key: 'clip',
            main: 'https://ex.com/w{?page,rest*}',
            aliases: ['https://ex.com/s#{&rest*}'],
          },
        ],
        { lenient: queryLikeFragment, isQueryKept: false },
      )
      const value = 'https://ex.com/s?page=2&x=1#r=1'
      const expected = 'https://ex.com/w?page=2&r=1'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should keep a fragment pair the main URL names beside pairs that move in', () => {
      const table = defineTable(
        [
          {
            key: 'clip',
            main: 'https://ex.com/w#{&t,rest*}',
            aliases: ['https://ex.com/s{?rest*}'],
          },
        ],
        { lenient: queryLikeFragment, isFragmentKept: false },
      )
      const value = 'https://ex.com/s?r=1#t=5&x=1'
      const expected = 'https://ex.com/w#t=5&r=1'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should drop an unread query beside pairs that move in under isQueryKept: false', () => {
      const table = defineTable(
        [{ key: 'clip', main: 'https://ex.com/w{?rest*}', aliases: ['https://ex.com/s#{&rest*}'] }],
        { lenient: queryLikeFragment, isQueryKept: false },
      )
      const value = 'https://ex.com/s?x=1#r=1'
      const expected = 'https://ex.com/w?r=1'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    const unmovedValues: Array<string> = ['https://ex.com/s?a=1&r=2', 'https://ex.com/s?view=other']

    it.each(unmovedValues)(
      'should return undefined where moved passed pairs would change a value of %s',
      (value) => {
        const table = defineTable(
          [
            {
              key: 'clip',
              main: 'https://ex.com/w#view=full{&rest*}',
              aliases: ['https://ex.com/s{?a,rest*}'],
            },
          ],
          { lenient: queryLikeFragment },
        )

        expect(table.getMainUrl(value)).toBeUndefined()
      },
    )

    it('should read passed pairs beside an empty marked fragment as exact', () => {
      const table = defineTable(
        [{ key: 'clip', main: 'https://ex.com/w#{&rest*}', aliases: ['https://ex.com/s{?rest*}'] }],
        { lenient: queryLikeFragment },
      )

      expect(table.readUrl('https://ex.com/s?r=2#?')).toMatchObject({
        isExactMatch: true,
        isLenientMatch: false,
      })
    })

    it('should read a marked fragment the main URL keeps nothing of as exact', () => {
      const table = defineTable(
        [{ key: 'clip', main: 'https://ex.com/w/{id}#{&t}', aliases: ['https://ex.com/v/{id}'] }],
        { lenient: queryLikeFragment },
      )

      expect(table.readUrl('https://ex.com/v/1#?x=1')).toMatchObject({
        isExactMatch: true,
        isLenientMatch: false,
      })
    })
  })

  it('should split a query by the marks of each table that reads the URL', () => {
    const rows = [{ key: 'clip', main: 'https://ex.com/v?id={id}{&t}' }]
    const marked = defineTable(rows, { lenient: { ampersandEntity: true } })
    const plain = defineTable(rows)
    const value = 'https://ex.com/v?id=1&amp;t=2'

    expect(marked.readUrl(value)).toMatchObject({ values: { id: '1', t: '2' } })
    expect(plain.readUrl(value)).toHaveProperty('values', { id: '1' })
  })

  describe('with kept parameters', () => {
    itBoth('should keep a listed parameter and drop any other on an alias', () => {
      const value = 'https://example.com/posts.xml?v=2&max-results=5&utm_source=feed'
      const expected = 'https://feeds.example.com/posts.xml?max-results=5'

      expect(paged.getMainUrl(value)).toBe(expected)
    })

    itBoth('should drop a parameter that is not listed from a main URL', () => {
      const value = 'https://feeds.example.com/posts.xml?max-results=5&v=2'
      const expected = 'https://feeds.example.com/posts.xml?max-results=5'

      expect(paged.getMainUrl(value)).toBe(expected)
    })

    itBoth('should return a sorted main URL whose parameters are all listed as it is', () => {
      const value = 'https://feeds.example.com/posts.xml?max-results=5&start-index=10'

      expect(paged.getMainUrl(value)).toBe(value)
    })

    it('should keep the fragment of an alias', () => {
      const value = 'https://example.com/posts.xml?max-results=5#latest'
      const expected = 'https://feeds.example.com/posts.xml?max-results=5#latest'

      expect(paged.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write the listed parameters of an alias in the template order', () => {
      const value = 'https://example.com/posts.xml?start-index=10&max-results=5'
      const expected = 'https://feeds.example.com/posts.xml?max-results=5&start-index=10'

      expect(paged.getMainUrl(value)).toBe(expected)
    })

    itBoth('should drop a name holding + beside an own parameter the list leaves out', () => {
      const table = defineTable([
        { key: 'posts', main: 'https://example.com/posts.xml?id={id}{&page}' },
      ])
      const value = 'https://example.com/posts.xml?id=7&id+=8&ref=home'
      const expected = 'https://example.com/posts.xml?id=7'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should drop every parameter for an empty list', () => {
      const value = 'https://feeds.example.com/alice?format=xml&utm_source=feed'
      const expected = 'https://feeds.example.com/alice'

      expect(bare.getMainUrl(value)).toBe(expected)
    })

    it('should keep the scheme of a main URL it only drops parameters from', () => {
      const value = 'http://feeds.example.com/alice?format=xml'
      const expected = 'http://feeds.example.com/alice'

      expect(bare.getMainUrl(value)).toBe(expected)
    })

    it('should drop an empty pair beside a pair the main URL spells otherwise', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed' }])
      const value = 'https://example.com/feed?sort=a+b&&page=2'
      const expected = 'https://example.com/feed?sort=a+b&page=2'

      expect(table.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with kept fragments', () => {
    it('should drop a fragment no template writes from a main URL', () => {
      const table = defineTable(
        [{ key: 'video', main: 'https://example.com/embed/{id}{?start}' }],
        { isFragmentKept: false },
      )
      const value = 'https://example.com/embed/a1b2c3#t=24'
      const expected = 'https://example.com/embed/a1b2c3'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should drop a fragment no template writes on a rewrite from an alias', () => {
      const table = defineTable(
        [
          {
            key: 'video',
            main: 'https://example.com/embed/{id}',
            aliases: ['https://example.com/watch/{id}'],
          },
        ],
        { isFragmentKept: false },
      )
      const value = 'https://example.com/watch/a1b2c3#t=24'
      const expected = 'https://example.com/embed/a1b2c3'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should drop a bare hash from a main URL', () => {
      const table = defineTable([{ key: 'video', main: 'https://example.com/embed/{id}' }], {
        isFragmentKept: false,
      })
      const value = 'https://example.com/embed/a1b2c3#'
      const expected = 'https://example.com/embed/a1b2c3'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should keep a fragment no template writes by default', () => {
      const table = defineTable([{ key: 'video', main: 'https://example.com/embed/{id}' }])
      const value = 'https://example.com/embed/a1b2c3#t=24'

      expect(table.getMainUrl(value)).toBe(value)
    })

    it('should keep a fragment the row writes from a value', () => {
      const table = defineTable(
        [{ key: 'page', main: 'https://example.com/docs/{page}{#section}' }],
        { isFragmentKept: false },
      )
      const value = 'https://example.com/docs/install#requirements'

      expect(table.getMainUrl(value)).toBe(value)
    })

    it('should keep a fixed fragment the row writes', () => {
      const table = defineTable([{ key: 'user', main: 'https://example.com/#!/{user}' }], {
        isFragmentKept: false,
      })
      const value = 'https://example.com/#!/alice'

      expect(table.getMainUrl(value)).toBe(value)
    })

    it('should drop a fragment no template writes under strict encoding', () => {
      const table = defineTable([{ key: 'video', main: 'https://example.com/embed/{id}' }], {
        isFragmentKept: false,
      })
      const value = 'https://example.com/embed/a1b2c3#t=24'
      const expected = 'https://example.com/embed/a1b2c3'

      expect(table.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    it('should read a URL whose fragment the main URL drops as an exact match', () => {
      const table = defineTable([{ key: 'video', main: 'https://example.com/embed/{id}' }], {
        isFragmentKept: false,
      })
      const value = 'https://example.com/embed/a1b2c3#t=24'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })
  })

  describe('with a parameter name the row writes with an escape', () => {
    const menus = defineTable([{ key: 'menu', main: 'https://example.com/menu?café={id}' }])

    itBoth('should mark a name written with its escapes in lowercase hex as exact', () => {
      const value = 'https://example.com/menu?caf%c3%a9=lunch'
      const match = menus.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    itBoth('should build an equals sign the row escapes in a name escaped', () => {
      const value = { board: '1' }
      const expected = 'https://example.com/index.php?a%3Db=1&board=1'

      expect(equalsName.buildUrl('board', value)).toBe(expected)
    })

    itBoth('should mark the URL the row builds as exact', () => {
      const value = 'https://example.com/items?item%20id=5'
      const match = escapedName.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    itBoth('should write the http spelling of the URL the row builds as its main URL', () => {
      const value = 'http://example.com/items?item%20id=5'
      const expected = 'https://example.com/items?item%20id=5'

      expect(escapedName.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write the name on an alias as the row builds it', () => {
      const value = 'https://old.example.com/item/5'
      const expected = 'https://example.com/items?item%20id=5'

      expect(escapedName.getMainUrl(value)).toBe(expected)
    })

    it('should not mark the name written with + as exact', () => {
      const value = 'https://example.com/items?item+id=5'
      const match = escapedName.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should leave a flag the alias gives with an equals sign as the main URL escapes it', () => {
      const value = 'https://old.example.com/list?my%20flag='
      const expected = 'https://example.com/list?my%20flag'

      expect(escapedFlag.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should mark a name with an escape that is no UTF-8 as exact as the row writes it',
      () => {
        const value = 'https://example.com/items?id%FF=5'
        const match = brokenName.readUrl(value)

        expect(match?.isExactMatch).toBe(true)
      },
    )

    itBoth('should build a name with an escape that is no UTF-8 as the row writes it', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/items?id%FF=5'

      expect(brokenName.buildUrl('item', value)).toBe(expected)
    })

    itBoth(
      'should not mark a name given twice, once with an escape that is no UTF-8, as exact',
      () => {
        const value = 'https://example.com/items?id%FF=5&id%EF%BF%BD=5'
        const match = brokenName.readUrl(value)

        expect(match?.isExactMatch).toBe(false)
      },
    )

    itBoth(
      'should leave a URL with a name given twice, once with an escape that is no UTF-8',
      () => {
        const value = 'http://example.com/items?id%FF=6&id%EF%BF%BD=5'

        expect(brokenName.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should leave an alias with another value under a name with an escape that is no UTF-8',
      () => {
        const value = 'https://old.example.com/item/5?id%FF=rss'

        expect(brokenSecondName.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should leave an alias with a pair some servers read as the name the row escapes',
      () => {
        const value = 'https://old.example.com/item/5?%FF=9'

        expect(escapedPercentName.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should write an alias that gives a name with a percent sign as the row names it',
      () => {
        const value = 'https://old.example.com/entry/5?rate%=5'
        const expected = 'https://example.com/entries?rate%25=5'

        expect(percentName.getMainUrl(value)).toBe(expected)
      },
    )

    it('should write an alias that gives a flag with a percent sign as the row names it', () => {
      const value = 'https://old.example.com/list?rate%'
      const expected = 'https://example.com/list?rate%25'

      expect(percentFlag.getMainUrl(value)).toBe(expected)
    })

    it('should leave an alias with a name read as one parameter and spelled as another', () => {
      const value = 'https://old.example.com/item/5/7?a+b=5'

      expect(spaceAndPlusNames.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should leave an alias with an escaped name spelled as another parameter', () => {
      const value = 'https://old.example.com/item/7/5?%41=5'

      expect(letterAndEscapeNames.getMainUrl(value)).toBeUndefined()
    })

    itBoth(
      'should rewrite a name the template writes with an escape of an unreserved character as a build writes it',
      () => {
        const table = defineTable([
          { key: 'post', main: 'https://example.com/post?item%5Fid={id}' },
        ])
        const value = 'https://example.com/post?item%5Fid=1'
        const expected = 'https://example.com/post?item_id=1'

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )
  })

  describe('with escapes in fixed text', () => {
    const escapedValue = defineTable([
      { key: 'search', main: 'https://example.com/search?q=a%7Cb&page={page}' },
    ])
    const ampersandValue = defineTable([
      { key: 'search', main: 'https://example.com/search?q=a%26b&page={page}' },
    ])
    const unreservedValue = defineTable([
      { key: 'search', main: 'https://example.com/search?q=a%72b&page={page}' },
    ])
    const escapedName = defineTable([
      { key: 'search', main: 'https://example.com/search?a%7Cb={page}' },
    ])
    const equalsName = defineTable([
      { key: 'search', main: 'https://example.com/search?a%3Db={page}' },
    ])
    const escapedFlag = defineTable([
      { key: 'search', main: 'https://example.com/search?a%7Cb{page}' },
    ])
    const escapedPath = defineTable([{ key: 'post', main: 'https://example.com/a%7Cb/{id}' }])
    const bracePath = defineTable([{ key: 'post', main: 'https://example.com/a%7Bb%7D/{id}' }])
    const slashPath = defineTable([{ key: 'post', main: 'https://example.com/a%2Fb/{id}' }])
    const unreservedPath = defineTable([
      { key: 'post', main: 'https://example.com/a%72chive/{id}' },
    ])
    const unreservedFragment = defineTable([
      { key: 'post', main: 'https://example.com/{id}#a%72chive' },
    ])
    const rawBrackets = defineTable([
      { key: 'search', main: 'https://example.com/search?q=[x]{page}' },
    ])
    const rawBracketName = defineTable([
      { key: 'search', main: 'https://example.com/search?a[b]={page}' },
    ])
    const rawPipePath = defineTable([{ key: 'post', main: 'https://example.com/a|b/{id}' }])
    const rawPipeFragment = defineTable([{ key: 'post', main: 'https://example.com/{id}#a|b' }])

    itBoth('should read a query name escaped on a root path where the row writes it plain', () => {
      const value = 'https://example.com/?%69d=12'
      const expected: ReadValues<typeof table> = { id: '12' }
      const table = defineTable([{ key: 'item', main: 'https://example.com/?id={id}' }])
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should build an escape a query reads the same raw decoded in a fixed value', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?q=a|b&page=2'

      expect(escapedValue.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should keep an escaped ampersand in a fixed query value', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?q=a%26b&page=2'

      expect(ampersandValue.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should build an escaped unreserved character in a fixed query value decoded', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?q=arb&page=2'

      expect(unreservedValue.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should build an escape a query reads the same raw decoded in a name', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?a|b=2'

      expect(escapedName.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should keep an escaped equals sign in a name', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?a%3Db=2'

      expect(equalsName.buildUrl('search', value)).toBe(expected)
    })

    it('should build an escape a query reads the same raw decoded in the fixed text of a flag', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?a|b2'

      expect(escapedFlag.buildUrl('search', value)).toBe(expected)
    })

    it('should build an escape a path reads the same raw decoded in fixed path text', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/a|b/5'

      expect(escapedPath.buildUrl('post', value)).toBe(expected)
    })

    it('should keep an escaped brace a parser escapes in fixed path text', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/a%7Bb%7D/5'

      expect(bracePath.buildUrl('post', value)).toBe(expected)
    })

    it('should keep an escaped slash in fixed path text', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/a%2Fb/5'

      expect(slashPath.buildUrl('post', value)).toBe(expected)
    })

    it('should build an escaped unreserved character in fixed path text decoded', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/archive/5'

      expect(unreservedPath.buildUrl('post', value)).toBe(expected)
    })

    it('should build an escaped unreserved character in fixed fragment text decoded', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/5#archive'

      expect(unreservedFragment.buildUrl('post', value)).toBe(expected)
    })

    itBoth(
      'should write the main URL of a URL spelled with the escape as the row builds it',
      () => {
        const value = 'https://example.com/search?q=a%7Cb&page=2'
        const expected = 'https://example.com/search?q=a|b&page=2'

        expect(escapedValue.getMainUrl(value)).toBe(expected)
      },
    )

    itBoth('should keep raw brackets in a fixed query value in a pretty build', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?q=[x]2'

      expect(rawBrackets.buildUrl('search', value)).toBe(expected)
    })

    itBoth('should escape raw brackets in a fixed query value in a strict build', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?q=%5Bx%5D2'

      expect(rawBrackets.buildUrl('search', value, { encoding: 'strict' })).toBe(expected)
    })

    itBoth('should keep an escape in a fixed query value in a strict build', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?q=a%7Cb&page=2'

      expect(escapedValue.buildUrl('search', value, { encoding: 'strict' })).toBe(expected)
    })

    itBoth('should escape raw brackets in a query name in a strict build', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/search?a%5Bb%5D=2'

      expect(rawBracketName.buildUrl('search', value, { encoding: 'strict' })).toBe(expected)
    })

    it('should escape a raw pipe in fixed path text in a strict build', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/a%7Cb/5'

      expect(rawPipePath.buildUrl('post', value, { encoding: 'strict' })).toBe(expected)
    })

    it('should escape a raw pipe in fixed fragment text in a strict build', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/5#a%7Cb'

      expect(rawPipeFragment.buildUrl('post', value, { encoding: 'strict' })).toBe(expected)
    })

    it('should not read an escape of fixed text the template writes plain as lenient', () => {
      const table = defineTable([{ key: 'user', main: 'https://example.com/~alice/{id}' }])
      const value = 'https://example.com/%7Ealice/1'
      const match = table.readUrl(value)

      expect(match?.isLenientMatch).toBe(false)
    })
  })

  describe('with raw values', () => {
    const pages = defineTable(
      [
        { key: 'tag', main: 'https://example.com/tag/{tag}' },
        { key: 'labels', main: 'https://example.com/labels{/labels*}' },
        { key: 'post', main: 'https://example.com/p/{slug}-{id}' },
        { key: 'topic', main: 'https://example.com/topics/{topic}{/tail*}' },
        { key: 'section', main: 'https://example.com/app#{section}' },
        { key: 'raw', main: 'https://example.com/raw/{+target}' },
        { key: 'search', main: 'https://example.com/search?q={query}' },
        { key: 'by', main: 'https://example.com/by?q=by:{user}' },
        { key: 'find', main: 'https://example.com/find{?term}' },
        { key: 'extra', main: 'https://example.com/extra{?params*}' },
        { key: 'article', main: 'https://example.com/spip.php?article{ref}' },
      ],
      { checks: { id: digitsRegex } },
    )
    const tenants = defineTable([{ key: 'blog', main: 'https://{blog}.example.com/feed' }], {
      hosts: { tenant: ['example.com'] },
    })
    const hosts = defineTable([{ key: 'site', main: 'https://{host}/feed' }], {
      hosts: { exact: ['example.org'] },
    })
    const sites = defineTable([{ key: 'tag', main: '{scheme}://{host}{/base*}/tag/{tag}' }])
    const cased = defineTable([{ key: 'tag', main: 'https://example.com/tag/{tag}' }], {
      lenient: { valueCase: ['tag'] },
    })
    it('should read a path value as written', () => {
      const value = 'https://example.com/tag/Hyde+Park'
      const expected = { tag: 'Hyde+Park' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read an escaped plus in a path value as written', () => {
      const value = 'https://example.com/tag/Hyde%2BPark'
      const expected = { tag: 'Hyde%2BPark' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read an escaped letter in a path value as written', () => {
      const value = 'https://example.com/tag/caf%C3%A9'
      const expected = { tag: 'caf%C3%A9' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a list segment by segment', () => {
      const value = 'https://example.com/labels/c++/Hyde%2BPark'
      const expected = { labels: ['c++', 'Hyde%2BPark'] }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read values that share a segment', () => {
      const value = 'https://example.com/p/a+b-12'
      const expected = {
        slug: 'a+b',
        id: '12',
      }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a value in front of an open tail', () => {
      const value = 'https://example.com/topics/Best+of+2006/page/2'
      const expected = { topic: 'Best+of+2006' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a fragment value', () => {
      const value = 'https://example.com/app#Hyde+Park'
      const expected = { section: 'Hyde+Park' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a reserved value', () => {
      const value = 'https://example.com/raw/a%20b+c'
      const expected = { target: 'a%20b+c' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    itBoth(
      'should read the query behind a reserved value that ends the template as written',
      () => {
        const value = 'https://example.com/raw/https://example.org/p?id=1&q=a%20b'
        const expected = { target: 'https://example.org/p?id=1&q=a%20b' }
        const rawValues = pages.readUrl(value)?.rawValues

        expect(rawValues).toEqual(expected)
      },
    )
    it('should read the fragment behind a reserved value that ends the template as written', () => {
      const value = 'https://example.com/raw/https://example.org/p#a%20b'
      const expected = { target: 'https://example.org/p#a%20b' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read the query behind a reserved value split from a list as written', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com{/options*}/{+source}' }], {
        checks: { source: sourceRegex },
      })
      const value = 'https://example.com/a/b/https://example.org/p?id=1#top'
      const expected = {
        options: ['a', 'b'],
        source: 'https://example.org/p?id=1#top',
      }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    itBoth('should build the URL a reserved value that ends the template was read from', () => {
      const value = 'https://example.com/raw/https://example.org/a%2Bb?q=a%2Bb#top'
      const expected = 'https://example.com/raw/https://example.org/a%2Bb?q=a%2Bb#top'
      const rawValues = pages.readUrl(value)?.rawValues
      const built = pages.buildUrl('raw', rawValues, { rawValues })

      expect(built).toBe(expected)
    })
    it('should read a query value', () => {
      const value = 'https://example.com/search?q=Hyde+Park'
      const expected = { query: 'Hyde+Park' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a query value inside fixed text', () => {
      const value = 'https://example.com/by?q=by:Hyde+Park'
      const expected = { user: 'Hyde+Park' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    itBoth('should read an optional query value', () => {
      const value = 'https://example.com/find?term=a%2Bb'
      const expected = { term: 'a%2Bb' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    itBoth('should read a passed query', () => {
      const value = 'https://example.com/extra?x=a+b&y=c'
      const expected = { params: { x: 'a+b', y: 'c' } }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    itBoth('should read a value in a flag name', () => {
      const value = 'https://example.com/spip.php?articlea%2Bb'
      const expected = { ref: 'a%2Bb' }
      const rawValues = pages.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a tenant label', () => {
      const value = 'https://alice.example.com/feed'
      const expected = { blog: 'alice' }
      const rawValues = tenants.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a host', () => {
      const value = 'https://example.org/feed'
      const expected = { host: 'example.org' }
      const rawValues = hosts.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
    it('should read a base on any host as written', () => {
      const value = 'https://example.net/my+site/tag/a+b'
      const expected = {
        scheme: 'https',
        host: 'example.net',
        base: ['my+site'],
        tag: 'a+b',
      }
      const rawValues = sites.readUrl(value, { isAnyHost: true })?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should read a value the value case mark lowercases in lowercase', () => {
      const value = 'https://example.com/tag/Hyde+Park'
      const expected = { tag: 'hyde+park' }
      const rawValues = cased.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should build a value the value case mark lowercased from its raw value', () => {
      const value = 'https://example.com/tag/Hyde+Park'
      const expected = 'https://example.com/tag/hyde+park'
      const match = cased.readUrl(value)
      const built = cased.buildUrl('tag', match?.values, { rawValues: match?.rawValues })

      expect(built).toBe(expected)
    })

    it('should build a raw value in another case where the value case mark covers it', () => {
      const rooms = defineTable([{ key: 'room', main: 'https://example.com/{room}{/tail*}' }])
      const value = 'https://example.com/C+Plus/'
      const expected = 'https://example.com/c+plus/latest.xml'
      const match = rooms.readUrl(value)
      const feeds = defineTable([{ key: 'press', main: 'https://example.com/{room}/latest.xml' }], {
        lenient: { valueCase: ['room'] },
      })
      const built = feeds.buildUrl('press', match?.values, { rawValues: match?.rawValues })

      expect(built).toBe(expected)
    })

    it('should build a raw list in another case where the value case mark covers it', () => {
      const table = defineTable([{ key: 'labels', main: 'https://example.com/labels{/labels*}' }], {
        lenient: { valueCase: ['labels'] },
      })
      const value = { labels: ['C+Plus', 'Hyde%2BPark'] }
      const expected = 'https://example.com/labels/c+plus/hyde%2Bpark'
      const built = table.buildUrl('labels', value, { rawValues: value })

      expect(built).toBe(expected)
    })

    it('should build a raw value with a letter past ASCII under the value case mark', () => {
      const feeds = defineTable([{ key: 'press', main: 'https://example.com/{room}/latest.xml' }], {
        lenient: { valueCase: ['room'] },
      })
      const value = { room: 'Ä+Plus' }
      const expected = 'https://example.com/%C3%84+plus/latest.xml'
      const built = feeds.buildUrl('press', value, { rawValues: value })

      expect(built).toBe(expected)
    })

    it('should not build a raw value that differs in more than case under the value case mark', () => {
      const feeds = defineTable([{ key: 'press', main: 'https://example.com/{room}/latest.xml' }], {
        lenient: { valueCase: ['room'] },
      })
      const value = { room: 'c plus' }
      const expected = 'https://example.com/c%20plus/latest.xml'
      const built = feeds.buildUrl('press', value, { rawValues: { room: 'C%2BPlus' } })

      expect(built).toBe(expected)
    })

    it('should not build a raw value in another case without the value case mark', () => {
      const feeds = defineTable([{ key: 'press', main: 'https://example.com/{room}/latest.xml' }])
      const value = { room: 'c+plus' }
      const expected = 'https://example.com/c%2Bplus/latest.xml'
      const built = feeds.buildUrl('press', value, { rawValues: { room: 'C+Plus' } })

      expect(built).toBe(expected)
    })

    it('should build a raw value as written where a check refuses it in lowercase', () => {
      const feeds = defineTable([{ key: 'press', main: 'https://example.com/{room}/latest.xml' }], {
        checks: { room: pairedNameRegex },
        lenient: { valueCase: ['room'] },
      })
      const value = { room: 'Cc+Plus' }
      const expected = 'https://example.com/Cc+Plus/latest.xml'
      const built = feeds.buildUrl('press', value, { rawValues: value })

      expect(built).toBe(expected)
    })

    it('should build a raw reserved value with a space escaped', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com/go/{+target}' }])
      const value = { target: 'a b' }
      const expected = 'https://example.com/go/a%20b'

      expect(table.buildUrl('go', value, { rawValues: { target: 'a b' } })).toBe(expected)
    })
  })

  describe('with a plus kept as the URL writes it', () => {
    const pages = defineTable([
      { key: 'tag', main: 'https://example.com/tag/{tag}' },
      { key: 'labels', main: 'https://example.com/labels{/labels*}' },
      { key: 'search', main: 'https://example.com/search?q={tag}' },
      { key: 'section', main: 'https://example.com/app#{tag}' },
    ])
    const feeds = defineTable([
      { key: 'tag', main: 'https://example.com/tag/{tag}/feed' },
      { key: 'labels', main: 'https://example.com/feeds{/labels*}.xml' },
      { key: 'search', main: 'https://example.com/feed?q={tag}' },
      { key: 'section', main: 'https://example.com/feed#{tag}' },
    ])

    it('should build a raw plus in a path value from its raw value', () => {
      const value = { tag: 'Hyde+Park' }
      const rawValues = { tag: 'Hyde+Park' }
      const expected = 'https://example.com/tag/Hyde+Park/feed'

      expect(feeds.buildUrl('tag', value, { rawValues })).toBe(expected)
    })

    it('should build each plus of a value as its raw value writes it', () => {
      const value = { tag: 'a+b+c' }
      const rawValues = { tag: 'a+b%2Bc' }
      const expected = 'https://example.com/tag/a+b%2Bc/feed'

      expect(feeds.buildUrl('tag', value, { rawValues })).toBe(expected)
    })

    it('should build a list segment by segment from its raw value', () => {
      const value = { labels: ['c++', 'a+b'] }
      const rawValues = { labels: ['c++', 'a%2Bb'] }
      const expected = 'https://example.com/feeds/c++/a%2Bb.xml'

      expect(feeds.buildUrl('labels', value, { rawValues })).toBe(expected)
    })

    it('should build a raw plus in a fragment value from its raw value', () => {
      const value = { tag: 'Hyde+Park' }
      const rawValues = { tag: 'Hyde+Park' }
      const expected = 'https://example.com/feed#Hyde+Park'

      expect(feeds.buildUrl('section', value, { rawValues })).toBe(expected)
    })

    it('should escape a plus in a path value without a raw value', () => {
      const value = { tag: 'Hyde+Park' }
      const expected = 'https://example.com/tag/Hyde%2BPark/feed'

      expect(feeds.buildUrl('tag', value)).toBe(expected)
    })

    it('should escape a plus in a path value whose raw value decodes to another value', () => {
      const value = { tag: 'hyde+park' }
      const rawValues = { tag: 'Hyde+Park' }
      const expected = 'https://example.com/tag/hyde%2Bpark/feed'

      expect(feeds.buildUrl('tag', value, { rawValues })).toBe(expected)
    })

    it('should escape a plus moved from a path into a query', () => {
      const value = { tag: 'Hyde+Park' }
      const rawValues = { tag: 'Hyde+Park' }
      const expected = 'https://example.com/feed?q=Hyde%2BPark'

      expect(feeds.buildUrl('search', value, { rawValues })).toBe(expected)
    })

    it('should escape a plus in a path value in a strict build', () => {
      const value = { tag: 'Hyde+Park' }
      const rawValues = { tag: 'Hyde+Park' }
      const expected = 'https://example.com/tag/Hyde%2BPark/feed'

      expect(feeds.buildUrl('tag', value, { rawValues, encoding: 'strict' })).toBe(expected)
    })

    it('should build the main URL of a path read with a raw plus', () => {
      const value = 'https://example.com/tag/Hyde+Park'
      const match = pages.readUrl(value)
      const expected = 'https://example.com/tag/Hyde+Park/feed'

      const built = feeds.buildUrl('tag', match?.values, { rawValues: match?.rawValues })

      expect(built).toBe(expected)
    })

    it('should read the raw value of a pair given twice with a plus as a space', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/posts?id={id}' }])
      const value = 'https://example.com/posts?id=a+b&id=a+b'
      const expected: UrlRawValues = { id: 'a%20b' }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })
  })

  describe('with escapes in a value of a main URL', () => {
    const notes = defineTable([
      { key: 'note', main: 'https://example.com/notes/{title}' },
      { key: 'search', main: 'https://example.com/search?q={query}' },
      { key: 'link', main: 'https://example.com/link/{+target}' },
      { key: 'label', main: 'https://example.com/labels{/labels*}' },
      { key: 'find', main: 'https://example.com/find{?params*}' },
    ])

    it('should decode an escape a path reads the same raw', () => {
      const value = 'https://example.com/notes/Hello%21'
      const expected = 'https://example.com/notes/Hello!'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    itBoth('should decode an escape a query reads the same raw', () => {
      const value = 'https://example.com/search?q=a%7Cb'
      const expected = 'https://example.com/search?q=a|b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should keep an escaped plus in a path value', () => {
      const value = 'https://example.com/notes/c%2B%2B'
      const expected = 'https://example.com/notes/c%2B%2B'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should keep a raw plus in a path value as written', () => {
      const value = 'https://example.com/notes/c++'

      expect(notes.getMainUrl(value)).toBe(value)
    })

    it('should escape a raw plus in a path value in strict encoding', () => {
      const value = 'https://example.com/notes/c++'
      const expected = 'https://example.com/notes/c%2B%2B'

      expect(notes.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    it('should write a plus in a query value as the space it reads as', () => {
      const value = 'https://example.com/search?q=a+b'
      const expected = 'https://example.com/search?q=a%20b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should escape a stray percent sign in a path value', () => {
      const value = 'https://example.com/notes/a%b'
      const expected = 'https://example.com/notes/a%25b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should build a plus in a path value escaped', () => {
      const value = { title: 'c++' }
      const expected = 'https://example.com/notes/c%2B%2B'

      expect(notes.buildUrl('note', value)).toBe(expected)
    })

    itBoth('should keep an escaped ampersand in a query value', () => {
      const value = 'https://example.com/search?q=a%26b'
      const expected = 'https://example.com/search?q=a%26b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should decode an escape a path reads the same raw in a list', () => {
      const value = 'https://example.com/labels/a%3Ab'
      const expected = 'https://example.com/labels/a:b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should keep an escaped slash in a list', () => {
      const value = 'https://example.com/labels/a%2Fb'
      const expected = 'https://example.com/labels/a%2Fb'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    itBoth('should decode an escape a query reads the same raw in a passed query', () => {
      const value = 'https://example.com/find?tag%3Aname=a%3Ab'
      const expected = 'https://example.com/find?tag:name=a:b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    itBoth('should keep an escaped ampersand in a passed query', () => {
      const value = 'https://example.com/find?tag=a%26b'
      const expected = 'https://example.com/find?tag=a%26b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should keep escapes of a list in a strict main URL', () => {
      const value = 'https://example.com/labels/a%3Ab'
      const expected = 'https://example.com/labels/a%3Ab'

      expect(notes.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    it('should keep a reserved value as written', () => {
      const value = 'https://example.com/link/a%21b'
      const expected = 'https://example.com/link/a%21b'

      expect(notes.getMainUrl(value)).toBe(expected)
    })

    it('should keep escapes in a strict main URL', () => {
      const value = 'https://example.com/notes/Hello!'
      const expected = 'https://example.com/notes/Hello%21'

      expect(notes.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })
  })

  describe('with an escaped brace in a fixed query name', () => {
    const named = defineTable([{ key: 'item', main: 'https://example.com/n?a%7Bb=1&id={id}' }])

    itBoth('should build the brace raw as a query reads it the same', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/n?a{b=1&id=5'

      expect(named.buildUrl('item', value)).toBe(expected)
    })

    itBoth('should build the brace escaped as the row writes it in a strict build', () => {
      const value = { id: '5' }
      const expected = 'https://example.com/n?a%7Bb=1&id=5'

      expect(named.buildUrl('item', value, { encoding: 'strict' })).toBe(expected)
    })

    itBoth('should read the URL it builds as exact', () => {
      const value = 'https://example.com/n?a{b=1&id=5'
      const expected = {
        values: { id: '5' },
        isExactMatch: true,
      }

      expect(named.readUrl(value)).toMatchObject(expected)
    })

    itBoth('should read the name escaped as written', () => {
      const value = 'https://example.com/n?a%7Bb=1&id=5'
      const expected = { id: '5' }
      const values = named.readUrl(value)?.values

      expect(values).toEqual(expected)
    })
  })

  describe('with an escaped brace in fixed query text', () => {
    const profiles = defineTable([
      {
        key: 'profile',
        main: 'https://example.com/graphql?query=%7Buser(username:%22{username}%22)%7Bprofile%7Bthumbnail%7D%7D%7D',
      },
    ])

    itBoth('should build the braces raw as a query reads them the same', () => {
      const value = { username: 'alice' }
      const expected =
        'https://example.com/graphql?query={user(username:%22alice%22){profile{thumbnail}}}'

      expect(profiles.buildUrl('profile', value)).toBe(expected)
    })

    itBoth('should build the braces escaped as the row writes them in a strict build', () => {
      const value = { username: 'alice' }
      const expected =
        'https://example.com/graphql?query=%7Buser(username:%22alice%22)%7Bprofile%7Bthumbnail%7D%7D%7D'

      expect(profiles.buildUrl('profile', value, { encoding: 'strict' })).toBe(expected)
    })

    itBoth('should read back the URL it builds as exact', () => {
      const value =
        'https://example.com/graphql?query={user(username:%22alice%22){profile{thumbnail}}}'
      const expected = {
        values: { username: 'alice' },
        isExactMatch: true,
      }

      expect(profiles.readUrl(value)).toMatchObject(expected)
    })

    itBoth('should read the URL with the braces escaped as the row writes them', () => {
      const value =
        'https://example.com/graphql?query=%7Buser(username:%22alice%22)%7Bprofile%7Bthumbnail%7D%7D%7D'
      const expected = {
        values: { username: 'alice' },
      }

      expect(profiles.readUrl(value)).toMatchObject(expected)
    })

    itBoth('should not read a URL with other text inside the braces', () => {
      const value =
        'https://example.com/graphql?query={user(username:%22alice%22){profile{avatar}}}'

      expect(profiles.readUrl(value)).toBeUndefined()
    })
  })

  describe('with a question mark inside a query', () => {
    it('should write an alias that gives a parameter of the main URL behind a name that opens with a question mark', () => {
      const value = 'https://old.example.com/feed??page=2&alt=rss'
      const expected = 'https://example.com/feed?alt=rss&?page=2'

      expect(movedFormat.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should write an alias that gives a parameter of the main URL behind a value with a question mark',
      () => {
        const value = 'https://old.example.com/feed?a=1?&alt=rss'
        const expected = 'https://example.com/feed?alt=rss&a=1?'

        expect(movedFormat.getMainUrl(value)).toBe(expected)
      },
    )

    itBoth(
      'should leave an alias that gives the parameter of the main URL a value cut at a question mark',
      () => {
        const value = 'https://example.com/legacy?i=q?r&id=q'

        expect(renamed.getMainUrl(value)).toBeUndefined()
      },
    )

    it('should read 200 kB of a parameter of the main URL on an alias', () => {
      const value = `https://old.example.com/feed?${'a=1&'.repeat(25000)}${'v=2&'.repeat(25000)}`

      expect(movedVersion.getMainUrl(value)).toBeUndefined()
    })

    it('should drop a bare question mark of a URL it writes a value of in lowercase', () => {
      const value = 'https://feeds.example.com/Alice?'
      const expected = 'https://feeds.example.com/alice'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    it('should keep a bare fragment mark of a URL it writes the query of in another order', () => {
      const value = 'https://example.com/feed?q=news&type=RSS#'
      const expected = 'https://example.com/feed?type=RSS&q=news#'

      expect(unsorted.getMainUrl(value)).toBe(expected)
    })

    it('should keep a bare fragment mark of a URL it writes strictly', () => {
      const value = 'https://example.com/feed?q=news&type=RSS#'
      const expected = 'https://example.com/feed?type=RSS&q=news#'

      expect(unsorted.getMainUrl(value, { encoding: 'strict' })).toBe(expected)
    })

    it('should keep a bare fragment mark of a URL it writes the flag of', () => {
      const value = 'https://feeds.example.com/list.php?xml=#'
      const expected = 'https://feeds.example.com/list.php?xml#'

      expect(flaggedMain.getMainUrl(value)).toBe(expected)
    })

    it('should keep a question mark that opens a name under the ampersand mark', () => {
      const value = 'https://example.com/old.rss??page=2&amp;a=1'
      const expected = 'https://example.com/feed.rss?a=1&?page=2'

      expect(ampersandAlias.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with several values in one segment', () => {
    it('should split raw values where an escaped fixed text splits the values', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{slug}-{id}' }])
      const value = 'https://example.com/art-deco%2D12'
      const expected: UrlRawValues = {
        slug: 'art-deco',
        id: '12',
      }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should not mark a URL as exact where the values split at escaped fixed text', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{slug}-{id}' }])
      const value = 'https://example.com/art-deco%2D12'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth('should split raw query values where a case-free check splits the values', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post?v={slug}-{id}' }], {
        checks: { slug: caseFreeSlugRegex },
      })
      const value = 'https://example.com/post?v=art-deco-a-12'
      const expected: UrlRawValues = {
        slug: 'art-deco',
        id: 'a-12',
      }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should split raw fragment values where a case-free check splits the values', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post#{slug}-{id}' }], {
        checks: { slug: caseFreeSlugRegex },
      })
      const value = 'https://example.com/post#art-deco-a-12'
      const expected: UrlRawValues = {
        slug: 'art-deco',
        id: 'a-12',
      }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should write the main URL of an alias where a case-free check splits the values', () => {
      const table = defineTable(
        [
          {
            key: 'post',
            main: 'https://example.com/{slug}/{id}',
            aliases: ['https://example.com/p/{slug}-{id}'],
          },
        ],
        {
          checks: { slug: caseFreeSlugRegex },
        },
      )
      const value = 'https://example.com/p/art-deco-a-12'
      const expected = 'https://example.com/art-deco/a-12'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should give the first value all the fixed text it can hold', () => {
      const value = 'https://example.com/pages/art-deco-alice-2.xml'
      const expected: ReadValues<typeof sharedPages> = {
        board: 'art-deco',
        user: 'alice',
        page: '2',
      }
      const match = sharedPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a later value that ends in the fixed text', () => {
      const value = 'https://example.com/pages/art-alice--2.xml'
      const expected: ReadValues<typeof sharedPages> = {
        board: 'art',
        user: 'alice-',
        page: '2',
      }
      const match = sharedPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read a later value of a query value that ends in the fixed text', () => {
      const value = 'https://example.com/search?q=art-alice--2.xml'
      const expected: ReadValues<typeof sharedPages> = {
        board: 'art',
        user: 'alice-',
        page: '2',
      }
      const match = sharedPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a checked value with an unreserved escape beside another value as exact', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{slug}-{id}' }], {
        checks: { id: digitsRegex },
      })
      const value = 'https://example.com/post-1%32'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write the main URL of a checked value with an unreserved escape beside another value', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{slug}-{id}' }], {
        checks: { id: digitsRegex },
      })
      const value = 'https://example.com/post-1%32'
      const expected = 'https://example.com/post-12'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should write the main URL of a checked query value with an unreserved escape beside another value',
      () => {
        const table = defineTable(
          [{ key: 'post', main: 'https://example.com/post?v={slug}_{id}' }],
          {
            checks: { id: digitsRegex },
          },
        )
        const value = 'https://example.com/post?v=news_1%32'
        const expected = 'https://example.com/post?v=news_12'

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )

    it('should write the main URL of a checked fragment value with an unreserved escape beside another value', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post#{slug}_{id}' }], {
        checks: { id: digitsRegex },
      })
      const value = 'https://example.com/post#news_1%32'
      const expected = 'https://example.com/post#news_12'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should not mark escaped fixed text between two values as exact', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{slug}-{id}' }], {
        checks: { id: digitsRegex },
      })
      const value = 'https://example.com/post%2D1%32'
      const expected = 'https://example.com/post-12'

      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a segment that leaves a value empty', () => {
      const value = 'https://example.com/pages/art--2.xml'

      expect(sharedPages.readUrl(value)).toBeUndefined()
    })

    it('should read 200 kB of the fixed text in a segment', () => {
      const value = `https://example.com/pages/${'-'.repeat(200000)}.xm`

      expect(sharedPages.readUrl(value)).toBeUndefined()
    })

    it('should split a segment where the pattern of a value ends', () => {
      const value = 'https://example.com/pages/art-deco-c12-alice-bob-s3.xml'
      const expected: ReadValues<typeof checkedSharedPages> = {
        board: 'art-deco',
        category: '12',
        user: 'alice-bob',
        section: '3',
      }
      const match = checkedSharedPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should split a fragment segment where the pattern of a value ends', () => {
      const value = 'https://app.example.com/#!/pages/art-deco-c12-alice-bob-s3'
      const expected: ReadValues<typeof checkedSharedPages> = {
        board: 'art-deco',
        category: '12',
        user: 'alice-bob',
        section: '3',
      }
      const match = checkedSharedPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should split a query value where the pattern of a value ends', () => {
      const value = 'https://example.com/search?q=art-deco-c12-alice-bob-s3'
      const expected: ReadValues<typeof checkedSharedPages> = {
        board: 'art-deco',
        category: '12',
        user: 'alice-bob',
        section: '3',
      }
      const match = checkedSharedPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should split a host label where the pattern of a value ends', () => {
      const value = 'https://c12-art-deco.example.com/feed'
      const expected: ReadValues<typeof checkedSharedPages> = {
        category: '12',
        board: 'art-deco',
      }
      const match = checkedSharedPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should refuse segments a pattern splits at every separator', () => {
      const table = defineTable(
        [{ key: 'page', main: 'https://example.com/{a}-{b}/{c}-{d}/{e}-{f}/{g}-{h}.html' }],
        { checks: { b: wordRegex, d: wordRegex, f: wordRegex, h: wordRegex } },
      )
      const segment = `${'-'.repeat(75)}x`
      const value = `https://example.com/${segment}/${segment}/${segment}/${'-'.repeat(75)}!.html`

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read 100 kB of values with a pattern in a segment', () => {
      const value = `https://example.com/pages/${'-c1-s1'.repeat(16000)}-cx-sx.xml`

      expect(checkedSharedPages.readUrl(value)).toBeUndefined()
      expect(checkedSharedPages.getMainUrl(value)).toBeUndefined()
    })

    it('should read a segment of values 1,000 characters long', () => {
      const value = `https://example.com/pages/${'a'.repeat(988)}-alice-2.xml`
      const expected = 'page'
      const match = sharedPages.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a segment of values over 1,000 characters', () => {
      const value = `https://example.com/pages/${'a'.repeat(989)}-alice-2.xml`

      expect(sharedPages.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for a query value of two values over 1,000 characters', () => {
      const value = `https://example.com/search?q=${'a'.repeat(989)}-alice-2.xml`

      expect(sharedPages.readUrl(value)).toBeUndefined()
    })

    it('should read a long value alone in its segment', () => {
      const value = `https://example.com/items/${'a'.repeat(5000)}`
      const expected = 'item'
      const match = keptEscape.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should read 200 kB of the fixed text in a query value', () => {
      const value = `https://example.com/search?q=${'-'.repeat(200000)}.xm`

      expect(sharedPages.readUrl(value)).toBeUndefined()
    })

    it('should rewrite a URL whose split a check pattern with the i flag decides as itself', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{name}-{id}.xml' }], {
        checks: { name: caseFreeSlugRegex, id: hostLabelRegex },
      })
      const value = 'https://example.com/my-post-a-12.xml'
      const expected = 'https://example.com/my-post-a-12.xml'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read the raw values at the split a check pattern decides', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{name}-{id}.xml' }], {
        checks: { name: twoWordsRegex, id: hostLabelRegex },
      })
      const value = 'https://example.com/my-post-a-12.xml'
      const expected: UrlRawValues = { name: 'my-post', id: 'a-12' }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    it('should build a segment a check pattern without the i flag splits on a host the table does not list', () => {
      const table = defineTable([{ key: 'post', main: 'https://{host}/{name}-{id}' }], {
        hosts: { exact: ['example.com'] },
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
      })
      const value = {
        host: 'example.org',
        name: 'my-post',
        id: 'AB-12',
      }
      const expected = 'https://example.org/my-post-AB-12'

      expect(table.buildUrl('post', value)).toBe(expected)
    })

    it('should split a segment by a check with the i flag that spells no letter', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{id}-{name}' }], {
        checks: { id: caseFreeDigitsRegex, name: hostLabelRegex },
      })
      const value = 'https://example.com/12-3-post'
      const expected: ReadValues<typeof table> = { id: '12', name: '3-post' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should split a host label by a check with the i flag that spells no letter', () => {
      const table = defineTable([{ key: 'feed', main: 'https://{id}-{name}.example.com/feed' }], {
        checks: { id: caseFreeDigitsRegex, name: hostLabelRegex },
      })
      const value = 'https://12-3-post.example.com/feed'
      const expected: ReadValues<typeof table> = { id: '12', name: '3-post' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should split a segment in either case by a check with the i flag that spells a letter', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{name}-{id}' }], {
        checks: { name: caseFreeLettersRegex, id: hostLabelRegex },
      })
      const value = 'https://example.com/MyPost-a-12'
      const expected: ReadValues<typeof table> = { name: 'MyPost', id: 'a-12' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should split a segment where a check pattern without the i flag keeps its case', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/{name}-{id}' }], {
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
      })
      const value = 'https://example.com/my-post-AB-12'
      const expected: ReadValues<typeof table> = { name: 'my-post', id: 'AB-12' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth(
      'should split a query value where a check pattern without the i flag keeps its case',
      () => {
        const table = defineTable(
          [{ key: 'post', main: 'https://example.com/post?v={name}-{id}' }],
          {
            checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
          },
        )
        const value = 'https://example.com/post?v=my-post-AB-12'
        const expected: ReadValues<typeof table> = { name: 'my-post', id: 'AB-12' }
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )

    itBoth(
      'should refuse an ASCII letter for a fixed letter past ASCII where a check pattern without the i flag splits a query value',
      () => {
        const table = defineTable(
          [{ key: 'listing', main: 'https://example.com/ara?q=ılan-{name}-{id}' }],
          { checks: { name: hyphenatedLettersRegex, id: upperCodeRegex } },
        )
        const value = 'https://example.com/ara?q=Ilan-ev-AB-12'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for another letter the i flag takes alike for a fixed letter where a check pattern without the i flag splits a query value',
      () => {
        const table = defineTable(
          [{ key: 'unit', main: 'https://example.com/units?q=µ{name}-{id}' }],
          {
            checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
          },
        )
        const value = 'https://example.com/units?q=%CE%BCmeter-AB-12'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for a long s of a shared query value written as a capital S',
      () => {
        const table = defineTable(
          [{ key: 'post', main: 'https://example.com/post?v=ſ{year}-{id}' }],
          {
            checks: { year: digitsRegex, id: digitsRegex },
          },
        )
        const value = 'https://example.com/post?v=S2024-12'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    it('should split a fragment segment where a check pattern without the i flag keeps its case', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post#{name}-{id}' }], {
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
      })
      const value = 'https://example.com/post#my-post-AB-12'
      const expected: ReadValues<typeof table> = { name: 'my-post', id: 'AB-12' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should split a flag name where a check pattern without the i flag keeps its case', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post?{name}-{id}' }], {
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
      })
      const value = 'https://example.com/post?my-post-AB-12'
      const expected: ReadValues<typeof table> = { name: 'my-post', id: 'AB-12' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should write the main URL of a segment a check pattern without the i flag splits under the text case mark', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/p/{name}-{id}.xml' }], {
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
        lenient: { textCase: true },
      })
      const value = 'https://example.com/P/my-post-AB-12.XML'
      const expected = 'https://example.com/p/my-post-AB-12.xml'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read the raw values of a segment a check pattern without the i flag splits under the text case mark', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/p/{name}-{id}' }], {
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
        lenient: { textCase: true },
      })
      const value = 'https://example.com/P/my-post-AB-12'
      const expected: UrlRawValues = { name: 'my-post', id: 'AB-12' }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    itBoth(
      'should read the raw values of a query value a check pattern without the i flag splits under the text case mark',
      () => {
        const table = defineTable(
          [{ key: 'post', main: 'https://example.com/post?v=p-{name}-{id}' }],
          {
            checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
            lenient: { textCase: true },
          },
        )
        const value = 'https://example.com/post?v=P-my-post-AB-12'
        const expected: UrlRawValues = { name: 'my-post', id: 'AB-12' }
        const match = table.readUrl(value)

        expect(match?.rawValues).toEqual(expected)
      },
    )

    it('should read the raw values of a fragment segment a check pattern without the i flag splits under the text case mark', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post#p-{name}-{id}' }], {
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
        lenient: { textCase: true },
      })
      const value = 'https://example.com/post#P-my-post-AB-12'
      const expected: UrlRawValues = { name: 'my-post', id: 'AB-12' }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    it('should read the raw values of a flag name a check pattern without the i flag splits under the text case mark', () => {
      const table = defineTable([{ key: 'post', main: 'https://example.com/post?p-{name}-{id}' }], {
        checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
        lenient: { textCase: true },
      })
      const value = 'https://example.com/post?P-my-post-AB-12'
      const expected: UrlRawValues = { name: 'my-post', id: 'AB-12' }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    it('should give the middle value all the fixed text it can hold', () => {
      const table = defineTable([
        { key: 'file', main: 'https://example.com/files/{name}-{version}.{ext}' },
      ])
      const value = 'https://example.com/files/my-app-1.2.tar.gz'
      const expected: ReadValues<typeof table> = { name: 'my-app', version: '1.2.tar', ext: 'gz' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should give a value the fixed text a check keeps out of the value in front', () => {
      const table = defineTable(
        [{ key: 'release', main: 'https://example.com/releases/{version}-{name}.{ext}' }],
        { checks: { version: versionRegex } },
      )
      const value = 'https://example.com/releases/1.2-my-app.tar.gz'
      const expected: ReadValues<typeof table> = { version: '1.2', name: 'my-app.tar', ext: 'gz' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a segment of values over 1,000 characters behind a value', () => {
      const table = defineTable([
        { key: 'post', main: 'https://example.com/{user}/{year}-{slug}.xml' },
      ])
      const value = `https://example.com/alice/${'a'.repeat(995)}-b.xml`

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read an escaped ending in lowercase hex as exact', () => {
      const table = defineTable([{ key: 'page', main: 'https://example.com/{a}-{b}/café' }])
      const value = 'https://example.com/1-2/caf%c3%a9'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write an escaped ending in uppercase hex in the main URL', () => {
      const table = defineTable([{ key: 'page', main: 'https://example.com/{a}-{b}/café' }])
      const value = 'https://example.com/1-2/caf%c3%a9'
      const expected = 'https://example.com/1-2/caf%C3%A9'

      expect(table.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with a list that ends inside its last segment', () => {
    it('should read the segments with the fixed text cut from the last one', () => {
      const value = 'https://example.com/files/docs/guide.atom'
      const expected: ReadValues<typeof atomFiles> = { path: ['docs', 'guide'] }
      const match = atomFiles.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should build the URL with the fixed text behind the last segment', () => {
      const value = { path: ['docs', 'guide'] }
      const expected = 'https://example.com/files/docs/guide.atom'

      expect(atomFiles.buildUrl('file', value)).toBe(expected)
    })

    it('should return undefined for a URL whose last segment is only the fixed text', () => {
      const value = 'https://example.com/files/docs/.atom'

      expect(atomFiles.readUrl(value)).toBeUndefined()
    })

    it('should read a value in front of the list past 1,000 characters', () => {
      const table = defineTable([
        { key: 'files', main: 'https://example.com/{owner}{/path*}.atom' },
      ])
      const value = `https://example.com/${'a'.repeat(1001)}/docs.atom`
      const expected: ReadValues<typeof table> = { owner: 'a'.repeat(1001), path: ['docs'] }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })
  })

  describe('with several values in one host label', () => {
    it('should read a host of 1,000 characters', () => {
      const value = `https://${'a'.repeat(984)}-b-c.example.com/feed`
      const expected = 'feed'
      const match = labeledHosts.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a host over 1,000 characters', () => {
      const value = `https://${'a'.repeat(985)}-b-c.example.com/feed`

      expect(labeledHosts.readUrl(value)).toBeUndefined()
    })

    it('should read a host label of one value past 1,000 characters', () => {
      const value = `https://${'u'.repeat(1200)}.example.org/feed`
      const expected = 'blog'
      const match = players.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a crafted host of three values', () => {
      const value = `https://${'a-'.repeat(490)}x.example.com/feedx`

      expect(labeledHosts.readUrl(value)).toBeUndefined()
    })

    it('should split raw values where a case-free check splits the values', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://{sub}-{id}.example.com/feed',
          checks: { sub: caseFreeSlugRegex, id: hostLabelRegex },
        },
      ])
      const value = 'https://my-blog-a-12.example.com/feed'
      const expected: UrlRawValues = {
        sub: 'my-blog',
        id: 'a-12',
      }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should not take a host whose label holds a value a check with the i flag refuses', () => {
      const table = defineTable([{ key: 'feed', main: 'https://{lang}-{site}.example.com/feed' }], {
        checks: { lang: caseFreeLanguageRegex },
      })
      const value = 'https://blog-news.example.com/feed'

      expect(table.isOwnHost(value)).toBe(false)
    })
  })

  describe('with a value and fixed text in one host label', () => {
    const suffixedHosts = defineTable([
      { key: 'blog', main: 'https://{user}-blog.example.com/feed' },
    ])

    it('should read the value in front of the fixed text', () => {
      const value = 'https://alice-blog.example.com/feed'
      const expected: ReadValues<typeof suffixedHosts> = { user: 'alice' }
      const match = suffixedHosts.readUrl(value)

      expect(match?.values).toEqual(expected)
    })
  })

  describe('with non-ASCII text in a segment of several values', () => {
    it('should read the URL as written up to its decoded length', () => {
      const value = `https://example.com/old/${'ж'.repeat(400)}-b`
      const match = movedSharedPages.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })
  })

  describe('with www in front of a tenant label', () => {
    const value = 'https://www.alice.example.com/feed'
    const mainUrl = 'https://alice.example.com/feed'
    const lenient = { tenantWww: true }

    const wwwTenantCases: Array<HostReadCase> = [
      {
        main: 'https://{user}.example.com/feed',
        options: { ...tenantDomains, lenient },
        value,
        expected: { user: 'alice' },
      },
      {
        main: 'https://{user}.{domain}/feed',
        options: { ...tenantDomains, lenient },
        value,
        expected: { user: 'alice', domain: 'example.com' },
      },
      {
        main: 'https://{host}/feed',
        options: { hosts: { tenant: ['example.com'], subdomain: ['example.com'] }, lenient },
        value,
        expected: { host: 'alice.example.com' },
      },
      {
        main: 'https://{user}.example.com/feed',
        options: { ...tenantDomains, isWwwTenant: true, lenient },
        value,
        expected: { user: 'alice' },
      },
    ]

    it.each(wwwTenantCases)('should read $value on $main', ({ main, options, expected }) => {
      const table = defineTable([{ key: 'feed', main }], options)
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
      expect(match?.isExactMatch).toBe(false)
      expect(match?.isLenientMatch).toBe(true)
    })

    it.each(wwwTenantCases)('should write $value on $main without www', ({ main, options }) => {
      const table = defineTable([{ key: 'feed', main }], options)

      expect(table.getMainUrl(value)).toBe(mainUrl)
    })

    it('should read a tenant www behind www where www can be a tenant', () => {
      const table = defineTable([{ key: 'feed', main: 'https://{user}.example.com/feed' }], {
        ...tenantDomains,
        isWwwTenant: true,
        lenient,
      })
      const value = 'https://www.www.example.com/feed'
      const match = table.readUrl(value)

      expect(match?.values).toEqual({ user: 'www' })
      expect(table.getMainUrl(value)).toBe('https://www.example.com/feed')
    })

    it('should read a tenant before a host under a subdomain entry', () => {
      const table = defineTable(
        [
          { key: 'blog', main: '{scheme}://{blog}.{domain}/feed' },
          { key: 'platform', main: '{scheme}://{host}/feed' },
        ],
        {
          hosts: { tenant: ['example.com'], subdomain: ['example.com'] },
          lenient,
          isFallThrough: true,
        },
      )

      const match = table.readUrl(value)

      expect(match?.key).toBe('blog')
    })

    it('should keep www in front of a host that is no tenant', () => {
      const table = defineTable([{ key: 'feed', main: 'https://{host}/feed' }], {
        hosts: { tenant: ['example.com'], subdomain: ['example.com'] },
        lenient,
      })
      const value = 'https://www.a.b.example.com/feed'

      const match = table.readUrl(value)

      expect(match?.values).toEqual({ host: 'www.a.b.example.com' })
    })

    it('should read www in front of a tenant label as a whole host without the mark', () => {
      const table = defineTable([{ key: 'feed', main: 'https://{host}/feed' }], {
        hosts: { tenant: ['example.com'], subdomain: ['example.com'] },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual({ host: 'www.alice.example.com' })
      expect(match?.isExactMatch).toBe(true)
    })

    it('should build a value the value case mark lowercased into another row', () => {
      const table = defineTable(
        [
          { key: 'rss', main: 'https://example.com/feed' },
          { key: 'page', main: 'https://example.com/{page}' },
        ],
        { lenient: { valueCase: ['page'] } },
      )
      const value = table.readUrl('https://example.com/FEED')?.values
      const expected = 'https://example.com/feed'

      expect(table.buildUrl('page', value)).toBe(expected)
    })

    it('should not read www in front of a tenant through a function entry', () => {
      const isExampleCom = (host: string): boolean => host === 'example.com'
      const table = defineTable([{ key: 'site', main: 'https://{host}/x' }], {
        hosts: { exact: [isExampleCom], tenant: ['example.org'] },
      })
      const value = 'https://www.alice.example.org/x'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should not take www in front of a tenant through a function entry as its own host', () => {
      const isExampleCom = (host: string): boolean => host === 'example.com'
      const table = defineTable([{ key: 'site', main: 'https://{host}/x' }], {
        hosts: { exact: [isExampleCom], tenant: ['example.org'] },
      })
      const value = 'https://www.alice.example.org/x'

      expect(table.isOwnHost(value)).toBe(false)
    })
  })

  describe('with hosts that rule a URL out', () => {
    const isExampleOrg = (host: string): boolean => {
      return host === 'example.org'
    }

    const listedHostReadCases: Array<HostReadCase> = [
      {
        main: 'https://{user}.example.com/feed',
        options: { ...tenantDomains, lenient: { tenantWww: true } },
        value: 'https://www.alice.example.com/feed',
        expected: { user: 'alice' },
      },
      {
        main: 'https://{user}.example.com/feed',
        options: { ...tenantDomains, isWwwTenant: true },
        value: 'https://www.example.com/feed',
        expected: { user: 'www' },
      },
      {
        main: 'https://{host}/feed',
        options: { hosts: { tenant: [isExampleOrg] }, isWwwTenant: true },
        value: 'https://www.example.org/feed',
        expected: { host: 'www.example.org' },
      },
      {
        main: 'https://{host}/feed',
        options: { hosts: { subdomain: ['example.com'] } },
        value: 'https://blog.example.com/feed',
        expected: { host: 'blog.example.com' },
      },
      {
        main: 'https://{host}/feed',
        options: { hosts: { exact: [groupThenAlternativeRegex] }, lenient: { hostWww: true } },
        value: 'https://www.c.example.com/feed',
        expected: { host: 'c.example.com' },
      },
      {
        main: 'https://blog.{domain}/page',
        options: { ...tenantDomains, isFallThrough: true, lenient: { hostWww: true } },
        value: 'https://www.blog.example.com/page',
        expected: { domain: 'example.com' },
      },
    ]

    const unlistedHostCases: Array<HostCase> = [
      {
        main: 'https://{user}.example.com/feed',
        options: tenantDomains,
        value: 'https://www.alice.example.com/feed',
      },
      {
        main: 'https://{user}.{domain}/feed',
        options: tenantDomains,
        value: 'https://www.alice.example.com/feed',
      },
      {
        main: 'https://{user}.example.com/feed',
        options: tenantDomains,
        value: 'https://www.example.com/feed',
      },
      {
        main: 'https://{host}/feed',
        options: { hosts: { tenant: [apexHostRegex] } },
        value: 'https://aliceXexample.com/feed',
      },
      {
        main: 'https://{host}/feed',
        options: { hosts: { exact: [anchorInGroupRegex] } },
        value: 'https://blog.example.com/feed',
      },
      {
        main: 'https://{host}/feed',
        options: { hosts: { tenant: ['example.org'] } },
        value: 'https://www.www.blog.example.org/feed',
      },
    ]

    it.each(listedHostReadCases)(
      'should read $value on $main',
      ({ main, options, value, expected }) => {
        const table = defineTable([{ key: 'feed', main }], options)
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )

    it.each(unlistedHostCases)(
      'should return undefined for $value on $main',
      ({ main, options, value }) => {
        const table = defineTable([{ key: 'feed', main }], options)

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    it('should read a host of one placeholder named domain as the whole host', () => {
      const value = 'https://alice.example.com/feed'
      const expected: ReadValues<typeof domainFeeds> = {
        scheme: 'https',
        domain: 'alice.example.com',
      }
      const match = domainFeeds.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a tenant domain alone on a host of one placeholder', () => {
      const value = 'https://example.com/feed'

      expect(domainFeeds.readUrl(value)).toBeUndefined()
    })

    it('should read a tenant behind www', () => {
      const value = 'https://www.alice.example.com/blog/feed'
      const expected: ReadValues<typeof domainFeeds> = {
        scheme: 'https',
        blog: 'alice',
        domain: 'example.com',
      }
      const match = domainFeeds.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read an exact host written in another case and behind www', () => {
      const value = 'https://www.example.org/mirror/feed'
      const expected = 'mirror'
      const match = domainFeeds.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a host no row takes', () => {
      const value = 'https://example.net/feed'

      expect(domainFeeds.readUrl(value)).toBeUndefined()
    })

    it('should read a value named domain in front of fixed host labels as one label', () => {
      const value = 'https://blog.example.com/feed'
      const expected: ReadValues<typeof table> = { domain: 'blog' }
      const table = defineTable([{ key: 'feed', main: 'https://{domain}.example.com/feed' }], {
        hosts: { tenant: ['example.org'] },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a host of one label and a trailing dot', () => {
      const table = defineTable([{ key: 'post', main: 'https://{host}/posts/{id}' }], {
        hosts: { exact: [exampleHostRegex] },
      })
      const value = 'https://example./posts/1'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for www as a host label behind another value', () => {
      const table = defineTable([{ key: 'blog', main: 'https://{lang}.{blog}.example.com/feed' }])
      const value = 'https://en.www.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })
  })

  describe('with placeholders whose job comes from their place', () => {
    it('should read a value named host in the path as a plain value', () => {
      const value = 'https://example.com/mirror/alice'
      const expected: ReadValues<typeof table> = { host: 'alice' }
      const table = defineTable([{ key: 'mirror', main: 'https://example.com/mirror/{host}' }])
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should check a path value named domain against no tenant domain', () => {
      const value = 'https://example.de/domain/example.net/.rss'
      const expected: ReadValues<typeof table> = {
        scheme: 'https',
        host: 'example.de',
        domain: 'example.net',
      }
      const table = defineTable(
        [{ key: 'domain', main: '{scheme}://{host}/domain/{domain}/.rss' }],
        {
          hosts: { exact: [isCheckedDomain], tenant: ['example.org'] },
        },
      )
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the last label of a host of several as a tenant domain of any name', () => {
      const value = 'https://alice.example.com/feed'
      const expected: ReadValues<typeof table> = {
        sub: 'alice',
        host: 'example.com',
      }
      const table = defineTable([{ key: 'feed', main: 'https://{sub}.{host}/feed' }], {
        hosts: { tenant: ['example.com'] },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should throw for a tenant domain slot of any name with no tenant domains', () => {
      const throwing = () => {
        return defineTable([{ key: 'feed', main: 'https://{sub}.{host}/feed' }], {
          hosts: { exact: ['example.com'] },
        })
      }

      expect(throwing).toThrow('No hosts for the feed row')
    })

    it('should check a whole host of any name without its port', () => {
      const value = 'https://example.com:8080/feed'
      const expected: ReadValues<typeof table> = {
        proto: 'https',
        site: 'example.com:8080',
      }
      const table = defineTable([{ key: 'feed', main: '{proto}://{site}/feed' }], {
        hosts: { exact: ['example.com'] },
        checks: { site: (site) => site === 'example.com' },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should write an alias with a scheme and host of any name as the main URL', () => {
      const value = 'http://example.com:8080/rss'
      const expected = 'http://example.com:8080/feed'
      const table = defineTable(
        [{ key: 'feed', main: '{proto}://{site}/feed', aliases: ['{proto}://{site}/rss'] }],
        { hosts: { exact: ['example.com'] } },
      )

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should build a scheme of any name written in capitals', () => {
      const value = {
        proto: 'HTTPS',
        site: 'example.com',
      }
      const expected = 'https://example.com/feed'
      const table = defineTable([{ key: 'feed', main: '{proto}://{site}/feed' }], {
        hosts: { exact: ['example.com'] },
      })

      expect(table.buildUrl('feed', value)).toBe(expected)
    })
  })

  describe('with a value that would move or break the URL', () => {
    it('should build a value that is a dot segment', () => {
      const value = {
        scheme: 'https',
        host: 'example.com',
        id: '..',
      }
      const expected = 'https://example.com/u/../feed'

      expect(builtFeeds.buildUrl('feed', value)).toBe(expected)
    })

    it('should build an escaped dot segment as a dot segment', () => {
      const value = {
        scheme: 'https',
        host: 'example.com',
        id: '%2e%2e',
      }
      const expected = 'https://example.com/u/../feed'

      expect(builtFeeds.buildUrl('feed', value)).toBe(expected)
    })

    it('should build a list holding a dot segment', () => {
      const value = { path: ['guide', '..', 'admin'] }
      const expected = 'https://example.com/docs/guide/../admin'

      expect(builtFeeds.buildUrl('docs', value)).toBe(expected)
    })

    it('should build no URL from a scheme value that holds another URL', () => {
      const value = {
        scheme: 'https://evil.example/x?',
        host: 'example.com',
        id: '5',
      }

      expect(builtFeeds.buildUrl('feed', value)).toBeUndefined()
    })

    it('should build no URL from a scheme value with a leading space', () => {
      const value = {
        scheme: ' https',
        host: 'example.com',
        id: '5',
      }

      expect(builtFeeds.buildUrl('feed', value)).toBeUndefined()
    })

    it('should build a URL under a scheme other than http or https', () => {
      const value = {
        scheme: 'javascript',
        host: 'example.com',
        id: '5',
      }
      const expected = 'javascript://example.com/u/5/feed'

      expect(builtFeeds.buildUrl('feed', value)).toBe(expected)
    })

    it('should build no URL from a host value with a line break', () => {
      const value = {
        scheme: 'https',
        host: 'exam\nple.com',
        id: '5',
      }

      expect(builtFeeds.buildUrl('feed', value)).toBeUndefined()
    })

    it('should build no URL from a host value a parser reads as another host', () => {
      const value = {
        scheme: 'https',
        host: '12345',
        id: '5',
      }

      expect(builtFeeds.buildUrl('feed', value)).toBeUndefined()
    })

    it('should build no URL from a list of empty items in a slot of one value', () => {
      const value = {
        scheme: 'https',
        host: 'example.com',
        id: ['', ''],
      }

      expect(builtFeeds.buildUrl('feed', value)).toBeUndefined()
    })

    itBoth('should encode a control character in a value', () => {
      const value = { q: 'a\u0000b' }
      const expected = 'https://example.com/search?q=a%00b'

      expect(builtFeeds.buildUrl('search', value)).toBe(expected)
    })

    it('should write a scheme value in capitals in lowercase', () => {
      const value = {
        scheme: 'HTTPS',
        host: 'example.com',
        id: '5',
      }
      const expected = 'https://example.com/u/5/feed'

      expect(builtFeeds.buildUrl('feed', value)).toBe(expected)
    })

    it('should build no URL for a host value a parser reads as another host', () => {
      const table = defineTable([{ key: 'site', main: 'https://{host}/feed' }])
      const value = { host: 'ex%41mple.com' }

      expect(table.buildUrl('site', value)).toBeUndefined()
    })
  })

  describe('with values read past line breaks and loose checks', () => {
    itBoth('should read a query value holding a line break', () => {
      const value = 'https://example.com/search?q=a%0Ab'
      const expected: ReadValues<typeof searchNotes> = { q: 'a\nb' }
      const match = searchNotes.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL as written when a check of any case takes its value', () => {
      const value = 'https://example.com/Alice-5.xml'
      const match = casedNames.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should hold a check to the whole value when its pattern has a bar', () => {
      const value = 'https://example.com/items/12abc.xml'

      expect(looseChecks.readUrl(value)).toBeUndefined()
    })

    itBoth('should hold a check with the m flag to the whole value', () => {
      const value = 'https://example.com/item?id=12%0Aabc'

      expect(lineChecks.readUrl(value)).toBeUndefined()
    })

    it('should read 1,000 characters of three values in a segment 20 times', () => {
      const value = `https://example.com/y/${'a-'.repeat(499)}a/b/feed`

      for (let read = 0; read < 20; read++) {
        expect(threeValuePages.readUrl(`${value}?read=${read}`)).toBeUndefined()
      }
    })
  })

  describe('with optional query names', () => {
    itBoth('should read the names a URL carries into its values', () => {
      const value = 'https://feeds.example.com/posts?q=cats&max-results=5'
      const expected: UrlValues = {
        'max-results': '5',
        q: 'cats',
      }
      const match = optionalPosts.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional name given twice with one value', () => {
      const value = 'https://feeds.example.com/posts?q=cats&q=cats'
      const expected: UrlValues = {
        q: 'cats',
      }
      const match = optionalPosts.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional name given twice with one value as not exact', () => {
      const value = 'https://feeds.example.com/posts?q=cats&q=cats'
      const match = optionalPosts.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth('should return undefined for an optional name in another case', () => {
      const value = 'https://feeds.example.com/posts?Q=cats'

      expect(optionalPosts.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined for an optional name given two values', () => {
      const value = 'https://feeds.example.com/posts?q=cats&q=dogs'

      expect(optionalPosts.readUrl(value)).toBeUndefined()
    })

    it('should read a URL without the optional names', () => {
      const value = 'https://feeds.example.com/posts'
      const expected: UrlValues = {}
      const match = optionalPosts.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should build the names given and leave the rest out', () => {
      const value = { q: 'cats and dogs' }
      const expected = 'https://feeds.example.com/posts?q=cats%20and%20dogs'

      expect(optionalPosts.buildUrl('posts', value)).toBe(expected)
    })

    itBoth('should build an empty string as the name with no value', () => {
      const value = { q: '' }
      const expected = 'https://feeds.example.com/posts?q='

      expect(optionalPosts.buildUrl('posts', value)).toBe(expected)
    })

    itBoth('should keep only the listed names on a rewrite to the main URL', () => {
      const value = 'https://example.com/posts?alt=rss&max-results=5&utm_source=feed'
      const expected = 'https://feeds.example.com/posts?max-results=5'

      expect(optionalPosts.getMainUrl(value)).toBe(expected)
    })

    it('should keep no extra parameter in a table that keeps none', () => {
      const value = 'https://example.com/alice?format=xml&utm_source=feed'
      const expected = 'https://feeds.example.com/alice'

      expect(unkeptFeeds.getMainUrl(value)).toBe(expected)
    })

    itBoth('should read an optional name given without a value as an empty value', () => {
      const table = defineTable([{ key: 'posts', main: 'https://example.com/posts{?page,sort}' }])
      const value = 'https://example.com/posts?page'
      const expected: UrlValues = {
        page: '',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth(
      'should build an empty optional value with an equals sign, as RFC 6570 writes it',
      () => {
        const table = defineTable([{ key: 'posts', main: 'https://example.com/posts{?page,sort}' }])
        const value = { page: '' }
        const expected = 'https://example.com/posts?page='

        expect(table.buildUrl('posts', value)).toBe(expected)
      },
    )

    itBoth('should keep an optional name given without a value as written in the main URL', () => {
      const table = defineTable([{ key: 'posts', main: 'https://example.com/posts{?page,sort}' }])
      const value = 'https://example.com/posts?page'
      const expected = 'https://example.com/posts?page'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    itBoth('should read an empty raw value for an optional name given without a value', () => {
      const table = defineTable([{ key: 'posts', main: 'https://example.com/posts{?page,sort}' }])
      const value = 'https://example.com/posts?page'
      const expected: UrlRawValues = {
        page: '',
      }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    itBoth('should return undefined for a marked name given twice in two cases', () => {
      const table = defineTable([{ key: 'posts', main: 'https://example.com/posts{?page,sort}' }], {
        lenient: { valueCase: ['sort'] },
      })
      const value = 'https://example.com/posts?sort=A&sort=a'

      expect(table.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should read a URL without an optional name whose check refuses no value', () => {
      const table = defineTable([{ key: 'search', main: 'https://example.com/search{?q,page}' }], {
        checks: { page: (value) => digitsRegex.test(value) },
      })
      const value = 'https://example.com/search?q=news'
      const expected: ReadValues<typeof table> = { q: 'news' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })
  })

  describe('with a value moved to another part of the URL', () => {
    const moves = defineTable([
      {
        key: 'topic',
        main: 'https://example.com/forum/topics/{topic}',
        aliases: ['https://example.com/forum/topic/show?id={topic}'],
      },
      {
        key: 'page',
        main: 'https://example.com/feed{?page}',
        aliases: ['https://example.com/feed/page/{page}'],
      },
      {
        key: 'search',
        main: 'https://example.com/search/{q}',
        aliases: ['https://example.com/find{?q}'],
      },
      {
        key: 'video',
        main: 'https://example.com/v/{id}',
        aliases: ['https://old.example.com/#!/v/{id}'],
      },
      {
        key: 'user',
        main: 'https://example.com/feed.php?format=rss&u={user}',
        aliases: ['https://old.example.com/{user}'],
      },
      {
        key: 'blog',
        main: 'https://{blog}.example.org/feed',
        aliases: ['https://example.org/blogs/{blog}'],
      },
    ])

    itBoth('should move an escaped value from the query to the path', () => {
      const value = 'https://example.com/forum/topic/show?id=4024228%3ATopic%3A55004'
      const expected = 'https://example.com/forum/topics/4024228:Topic:55004'

      expect(moves.getMainUrl(value)).toBe(expected)
    })

    itBoth('should move an escaped plus from the query to the path as an escape', () => {
      const value = 'https://example.com/forum/topic/show?id=c%2B%2B'
      const expected = 'https://example.com/forum/topics/c%2B%2B'

      expect(moves.getMainUrl(value)).toBe(expected)
    })

    it('should move a plus from the query to the path as a space', () => {
      const value = 'https://example.com/forum/topic/show?id=a+b'
      const expected = 'https://example.com/forum/topics/a%20b'

      expect(moves.getMainUrl(value)).toBe(expected)
    })

    itBoth('should move an escaped value from the query to the path in strict encoding', () => {
      const value = 'https://example.com/forum/topic/show?id=4024228%3ATopic%3A55004'
      const expected = 'https://example.com/forum/topics/4024228%3ATopic%3A55004'

      expect(moves.getMainUrl(value, strict)).toBe(expected)
    })

    itBoth('should escape a question mark of a fragment value moved to the path', () => {
      const value = 'https://old.example.com/#!/v/a?b'
      const expected = 'https://example.com/v/a%3Fb'

      expect(moves.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for an escaped value that would move to the host', () => {
      const value = 'https://example.org/blogs/a%2Eb'

      expect(moves.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should write a value the alias reads from the path into an optional name', () => {
      const value = 'https://example.com/feed/page/2'
      const expected = 'https://example.com/feed?page=2'

      expect(moves.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should return undefined for an alias that also gives the optional name another value',
      () => {
        const value = 'https://example.com/feed/page/2?page=3'

        expect(moves.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth('should move a value the alias reads from an optional name into the path', () => {
      const value = 'https://example.com/find?q=cats'
      const expected = 'https://example.com/search/cats'

      expect(moves.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should return undefined for an alias given a fixed value of the main URL in another case',
      () => {
        const value = 'https://old.example.com/bob?format=RSS'

        expect(moves.getMainUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should write the main URL of an alias given a fixed value of the main URL in another case under the text case mark',
      () => {
        const table = defineTable(
          [
            {
              key: 'user',
              main: 'https://example.com/feed.php?format=rss&u={user}',
              aliases: ['https://old.example.com/{user}'],
            },
          ],
          { lenient: { textCase: true } },
        )
        const value = 'https://old.example.com/bob?format=RSS'
        const expected = 'https://example.com/feed.php?format=rss&u=bob'

        expect(table.getMainUrl(value)).toBe(expected)
      },
    )

    itBoth('should write the main URL of an alias given a value of the main URL escaped', () => {
      const value = 'https://old.example.com/bob?u=%62ob'
      const expected = 'https://example.com/feed.php?format=rss&u=bob'

      expect(moves.getMainUrl(value)).toBe(expected)
    })

    itBoth('should return undefined for an alias given another fixed value of the main URL', () => {
      const value = 'https://old.example.com/bob?format=atom'

      expect(moves.getMainUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for an alias given a value of the main URL in another case',
      () => {
        const value = 'https://old.example.com/bob?u=BOB'

        expect(moves.getMainUrl(value)).toBeUndefined()
      },
    )
  })

  describe('with two lists in a path', () => {
    it('should read a path of 1,000 characters', () => {
      const value = `https://example.com/${'a'.repeat(970)}/-/commits/main/docs/guide.md`
      const expected: ReadValues<typeof commitFiles> = {
        project: ['a'.repeat(970)],
        branch: 'main',
        file: ['docs', 'guide.md'],
      }
      const match = commitFiles.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a path over 1,000 characters', () => {
      const value = `https://example.com/${'a'.repeat(971)}/-/commits/main/docs/guide.md`

      expect(commitFiles.readUrl(value)).toBeUndefined()
    })
  })

  describe('with a path that opens on two slashes', () => {
    it('should read a list behind the first slash as built', () => {
      const table = defineTable([{ key: 'tags', main: 'https://example.com/{/tags*}' }])
      const value = 'https://example.com//news'
      const expected: ReadValues<typeof table> = { tags: ['news'] }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a fixed doubled slash as built', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com//{id}' }])
      const value = 'https://example.com//12'
      const expected: ReadValues<typeof table> = { id: '12' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a reserved value with the slash it opens on', () => {
      const table = defineTable([{ key: 'docs', main: 'https://example.com/{+path}' }])
      const value = 'https://example.com//docs'
      const expected: ReadValues<typeof table> = { path: '/docs' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a list behind the first slash under any host', () => {
      const table = defineTable([{ key: 'tags', main: 'https://{host}/{/tags*}' }])
      const value = 'https://example.com//news'
      const expected: ReadValues<typeof table> = {
        host: 'example.com',
        tags: ['news'],
      }

      const match = table.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a doubled slash in front of fixed text and a value', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/feed/{id}' }])
      const value = 'https://example.com//feed/12'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a doubled slash in front of fixed text in another case', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/feed/{id}' }])
      const value = 'https://example.com//Feed/12'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a doubled slash in front of a value', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/{id}' }])
      const value = 'https://example.com//12'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a doubled slash in front of a value and a reserved value', () => {
      const table = defineTable([{ key: 'play', main: 'https://example.com/{show}/{+target}' }])
      const value = 'https://example.com//example.org/rss/a.mp3'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a doubled slash in front of a value under any host', () => {
      const table = defineTable([{ key: 'item', main: 'https://{host}/{id}' }])
      const value = 'https://example.com//12'

      expect(table.readUrl(value, anyHostOptions)).toBeUndefined()
    })
  })

  describe('with checks on values a build writes', () => {
    const checkedNotes = defineTable([{ key: 'note', main: 'https://example.com/n/{note}' }], {
      checks: { note: lowercaseWordsRegex },
    })
    const checkedBlogs = defineTable([{ key: 'blog', main: 'https://{user}.example.com/feed' }], {
      checks: { user: hostLabelRegex },
    })

    it('should check an escaped value as given', () => {
      const value = { note: 'a%20b' }

      expect(checkedNotes.buildUrl('note', value)).toBeUndefined()
    })

    it('should check a host value in the letter case given', () => {
      const value = { user: 'Alice' }

      expect(checkedBlogs.buildUrl('blog', value)).toBeUndefined()
    })

    it('should refuse a host value whose written label fails its check', () => {
      const value = { user: 'al_ice' }

      expect(checkedBlogs.buildUrl('blog', value)).toBeUndefined()
    })
  })

  describe('with defaults', () => {
    const blogs = defineTable(
      [
        { key: 'posts', main: '{scheme}://{user}.example.com/rss' },
        { key: 'posts', main: 'https://example.com/{user}/rss' },
        { key: 'comments', main: '{scheme}://{user}.example.com/comments' },
        { key: 'home', main: 'https://example.com/profile?id={user}' },
      ],
      {
        hosts: { exact: ['example.com'], tenant: ['example.com'] },
        checks: { user: hostLabelRegex },
        defaults: { scheme: 'https' },
      },
    )

    const localized = defineTable([{ key: 'feed', main: '{scheme}://example.com/feed{?lang}' }], {
      hosts: { exact: ['example.com'] },
      defaults: {
        scheme: 'https',
        lang: 'en',
      },
    })

    it('should fill a scheme no value gives', () => {
      const value = { user: 'alice' }
      const expected = 'https://alice.example.com/comments'

      expect(blogs.buildUrl('comments', value)).toBe(expected)
    })

    itBoth(
      'should fill the scheme of a build from the values of a page that writes its own',
      () => {
        const value = blogs.readUrl('http://example.com/profile?id=alice')?.values
        const expected = 'https://alice.example.com/comments'

        expect(blogs.buildUrl('comments', value)).toBe(expected)
      },
    )

    it('should keep a scheme the caller passes', () => {
      const value = {
        user: 'alice',
        scheme: 'http',
      }
      const expected = 'http://alice.example.com/comments'

      expect(blogs.buildUrl('comments', value)).toBe(expected)
    })

    it('should fill a scheme the caller passes as undefined', () => {
      const value = {
        user: 'alice',
        scheme: undefined,
      }
      const expected = 'https://alice.example.com/comments'

      expect(blogs.buildUrl('comments', value)).toBe(expected)
    })

    it('should keep the scheme of the page of a site', () => {
      const value = { user: 'alice' }
      const expected = 'http://alice.example.com/comments'
      const site = blogs.forSite('http://alice.example.com/')

      expect(site?.buildUrl('comments', value)).toBe(expected)
    })

    it('should keep the row the values alone build', () => {
      const value = { user: 'alice' }
      const expected = 'https://example.com/alice/rss'

      expect(blogs.buildUrl('posts', value)).toBe(expected)
    })

    it('should list only the spellings the values alone build', () => {
      const value = { user: 'alice' }
      const expected = ['https://example.com/alice/rss']

      expect(blogs.buildUrls('posts', value)).toEqual(expected)
    })

    it('should list the spellings of a row the default fills', () => {
      const value = { user: 'alice' }
      const expected = ['https://alice.example.com/comments']

      expect(blogs.buildUrls('comments', value)).toEqual(expected)
    })

    it('should build nothing for a value a check refuses', () => {
      const value = { user: 'al_ice' }

      expect(blogs.buildUrl('comments', value)).toBeUndefined()
    })

    it('should fill a row behind one whose own check refuses the value', () => {
      const checkedRows = defineTable(
        [
          {
            key: 'posts',
            main: 'https://example.com/u/{user}/rss',
            checks: { user: digitsRegex },
          },
          { key: 'posts', main: '{scheme}://{user}.example.com/rss' },
        ],
        {
          hosts: { exact: ['example.com'], tenant: ['example.com'] },
          defaults: { scheme: 'https' },
        },
      )
      const value = { user: 'alice' }
      const expected = 'https://alice.example.com/rss'

      expect(checkedRows.buildUrl('posts', value)).toBe(expected)
    })

    it('should keep the defaults given when the table was defined', () => {
      const defaults = { scheme: 'https' }
      const copied = defineTable([{ key: 'posts', main: '{scheme}://{user}.example.com/rss' }], {
        hosts: { tenant: ['example.com'] },
        defaults,
      })
      const value = { user: 'alice' }
      const expected = 'https://alice.example.com/rss'

      defaults.scheme = 'http'

      expect(copied.buildUrl('posts', value)).toBe(expected)
    })

    it('should throw for a scheme default other than http or https', () => {
      const value = () => {
        return defineTable([{ key: 'posts', main: '{scheme}://example.com/rss' }], {
          defaults: { scheme: 'ftp' },
        })
      }
      const expected = 'The default of scheme fills a scheme with a value other than http or https'

      expect(value).toThrow(expected)
    })

    it('should throw for a default no URL writes', () => {
      const value = () => {
        return defineTable([{ key: 'posts', main: '{scheme}://example.com/rss' }], {
          // @ts-expect-error: This is for testing purposes.
          defaults: { user: { name: { first: 'alice' } } },
        })
      }
      const expected = 'The default of user is not a value a URL writes'

      expect(value).toThrow(expected)
    })

    it('should throw for defaults that are no map', () => {
      const value = () => {
        return defineTable([{ key: 'posts', main: '{scheme}://example.com/rss' }], {
          // @ts-expect-error: This is for testing purposes.
          defaults: 'https',
        })
      }
      const expected = 'The defaults are not a map of values by name'

      expect(value).toThrow(expected)
    })

    it('should take a default no template writes', () => {
      const value = { user: 'alice' }
      const expected = 'https://example.com/alice/rss'
      const fixed = defineTable([{ key: 'posts', main: 'https://example.com/{user}/rss' }], {
        defaults: { scheme: 'https' },
      })

      expect(fixed.buildUrl('posts', value)).toBe(expected)
    })

    itBoth('should fill a value the picked row can leave out', () => {
      const value = { scheme: 'https' }
      const expected = 'https://example.com/feed?lang=en'

      expect(localized.buildUrl('feed', value)).toBe(expected)
    })

    itBoth('should fill every default where no value is given', () => {
      const value = {}
      const expected = 'https://example.com/feed?lang=en'

      expect(localized.buildUrl('feed', value)).toBe(expected)
    })

    itBoth('should keep a value the caller passes for one the row can leave out', () => {
      const value = { lang: 'de' }
      const expected = 'https://example.com/feed?lang=de'

      expect(localized.buildUrl('feed', value)).toBe(expected)
    })

    it('should build nothing where another value is missing', () => {
      const value = {}

      expect(blogs.buildUrl('comments', value)).toBeUndefined()
    })

    itBoth('should read no default into the values of a URL', () => {
      const value = 'https://example.com/profile?id=alice'
      const expected = { user: 'alice' }
      const read = blogs.readUrl(value)

      expect(read?.values).toEqual(expected)
    })

    it('should keep the scheme of a URL in its main URL', () => {
      const value = 'http://alice.example.com/comments'

      expect(blogs.getMainUrl(value)).toBe(value)
    })
  })

  describe('with a main URL spelled as a build writes it', () => {
    const semicolonFeeds = defineTable(
      [{ key: 'feed', main: 'https://example.com/feed?a={a}&b={b}' }],
      { lenient: { semicolonSeparator: true } },
    )
    const flagged = defineTable([{ key: 'item', main: 'https://example.com/items?item{id}' }])
    const entitySearches = defineTable(
      [{ key: 'search', main: 'https://example.com/search?q={q}{&query*}' }],
      { lenient: { ampersandEntity: true } },
    )

    itBoth(
      'should return a URL with a semicolon escaped under the semicolon mark as its main URL',
      () => {
        const value = 'https://example.com/feed?a=x%3By&b=1'

        expect(semicolonFeeds.getMainUrl(value)).toBe(value)
      },
    )

    it('should return a URL with an escaped equals sign in a flag value as its main URL', () => {
      const value = 'https://example.com/items?item%3D'

      expect(flagged.getMainUrl(value)).toBe(value)
    })

    itBoth(
      'should return a URL with an escaped entity prefix in a passed name as its main URL',
      () => {
        const value = 'https://example.com/search?q=1&amp%3Bx=2'

        expect(entitySearches.getMainUrl(value)).toBe(value)
      },
    )
  })

  describe('with a host that ends in a dot', () => {
    const dottedHosts = defineTable(
      [
        { key: 'blog', main: 'https://{user}.example.com/feed' },
        { key: 'post', main: 'https://www.example.net/p/{id}' },
        { key: 'site', main: 'https://{host}/rss' },
      ],
      { hosts: { tenant: ['example.com'], exact: ['example.org'] }, lenient: { hostWww: true } },
    )
    const tenantDomains = defineTable([{ key: 'blog', main: 'https://{blog}.{domain}/feed' }], {
      hosts: { tenant: ['example.com'] },
    })

    it('should read a host that ends in a dot as the host without it', () => {
      const value = 'https://alice.example.com./feed'
      const expected = { user: 'alice' }
      const read = dottedHosts.readUrl(value)

      expect(read?.values).toEqual(expected)
    })

    it('should read a host value without the dot the host ends in', () => {
      const value = 'https://example.org./rss'
      const expected = { host: 'example.org' }
      const read = dottedHosts.readUrl(value)

      expect(read?.values).toEqual(expected)
    })

    it('should write the main URL of a host that ends in a dot without the dot', () => {
      const value = 'https://www.example.org./rss'
      const expected = 'https://example.org/rss'

      expect(dottedHosts.getMainUrl(value)).toBe(expected)
    })

    it('should rewrite a host that ends in a dot as the host without it', () => {
      const value = 'https://example.net./p/1'
      const expected = 'https://www.example.net/p/1'

      expect(dottedHosts.getMainUrl(value)).toBe(expected)
    })

    it('should return true for a host a row takes that ends in a dot', () => {
      const value = 'https://example.net./p/1'

      expect(dottedHosts.isOwnHost(value)).toBe(true)
    })

    it('should fill the tenant domain from a page whose host ends in a dot', () => {
      const value = { blog: 'bob' }
      const expected = 'https://bob.example.com/feed'
      const built = tenantDomains.forSite('https://alice.example.com./')?.buildUrl('blog', value)

      expect(built).toBe(expected)
    })

    it('should return undefined for a page whose host still ends in a dot without one', () => {
      const value = 'https://alice.example.com../'

      expect(tenantDomains.forSite(value)).toBeUndefined()
    })

    it('should return undefined for a page whose host is one dot', () => {
      const value = 'https://./'

      expect(tenantDomains.forSite(value)).toBeUndefined()
    })

    it('should throw for a main URL whose host ends in a dot', () => {
      const value: Array<UrlRow> = [{ key: 'post', main: 'https://example.com./x/{id}' }]
      const expected =
        'The template https://example.com./x/{id} writes a host that ends in a dot, which no URL reads'
      const throwing = () => defineTable(value)

      expect(throwing).toThrow(expected)
    })

    it('should throw for an alias whose host ends in a dot', () => {
      const value: Array<UrlRow> = [
        {
          key: 'post',
          main: 'https://example.com/x/{id}',
          aliases: ['https://example.net./x/{id}'],
        },
      ]
      const expected =
        'The template https://example.net./x/{id} writes a host that ends in a dot, which no URL reads'
      const throwing = () => defineTable(value)

      expect(throwing).toThrow(expected)
    })

    it('should throw for an exact host that ends in a dot', () => {
      const value: UrlHosts = { exact: ['example.org.'] }
      const expected = 'The hosts.exact entry example.org. ends in a dot, which no URL reads'
      const throwing = () =>
        defineTable([{ key: 'site', main: 'https://{host}/rss' }], { hosts: value })

      expect(throwing).toThrow(expected)
    })

    it('should throw for a tenant domain that ends in a dot', () => {
      const value: UrlHosts = { tenant: ['example.com.'] }
      const expected = 'The hosts.tenant entry example.com. ends in a dot, which no URL reads'
      const throwing = () => {
        return defineTable([{ key: 'blog', main: 'https://{user}.example.com/feed' }], {
          hosts: value,
        })
      }

      expect(throwing).toThrow(expected)
    })

    it('should throw for a subdomain host that ends in a dot', () => {
      const value: UrlHosts = { subdomain: ['example.org.'] }
      const expected = 'The hosts.subdomain entry example.org. ends in a dot, which no URL reads'
      const throwing = () =>
        defineTable([{ key: 'site', main: 'https://{host}/rss' }], { hosts: value })

      expect(throwing).toThrow(expected)
    })
  })

  describe('with the www matrix', () => {
    type WwwRead = { host?: string; isLenientMatch: boolean; mainUrl?: string }

    const readWww = (table: ReturnType<typeof defineTable>, url: string): WwwRead | undefined => {
      const match = table.readUrl(url)

      if (!match) {
        return
      }

      const host = match.values.host

      return {
        host: typeof host === 'string' ? host : undefined,
        isLenientMatch: match.isLenientMatch,
        mainUrl: table.getMainUrl(url),
      }
    }
    const hostRow = {
      key: 'user',
      main: 'https://{host}/{user}/feed',
    }
    const isExampleHost = (host: string): boolean => host === 'example.com'
    const tables = {
      fixedHost: [{ key: 'user', main: 'https://example.com/{user}/feed' }],
      exactHost: [hostRow],
      patternHost: [hostRow],
      functionHost: [hostRow],
      bothHosts: [hostRow],
      subdomainHost: [hostRow],
    }
    const hosts = {
      fixedHost: undefined,
      exactHost: { exact: ['example.com'] },
      patternHost: { exact: [exampleHostRegex] },
      functionHost: { exact: [isExampleHost] },
      bothHosts: { exact: ['example.com', 'www.example.com'] },
      subdomainHost: { subdomain: ['example.com'] },
    }

    describe('with a fixed host', () => {
      const plain = defineTable(tables.fixedHost, { hosts: hosts.fixedHost })
      const marked = defineTable(tables.fixedHost, {
        hosts: hosts.fixedHost,
        lenient: { hostWww: true },
      })

      it('should read the host as written without the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should not read www in front of the host without the mark', () => {
        const value = 'https://www.example.com/bob/feed'

        expect(readWww(plain, value)).toBeUndefined()
      })

      it('should read the host as written with the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should read www in front of the host with the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          isLenientMatch: true,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })
    })

    describe('with an exact host', () => {
      const plain = defineTable(tables.exactHost, { hosts: hosts.exactHost })
      const marked = defineTable(tables.exactHost, {
        hosts: hosts.exactHost,
        lenient: { hostWww: true },
      })

      it('should read the host as written without the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should not read www in front of the host without the mark', () => {
        const value = 'https://www.example.com/bob/feed'

        expect(readWww(plain, value)).toBeUndefined()
      })

      it('should read the host as written with the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should read www in front of the host with the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: true,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })
    })

    describe('with an exact host pattern', () => {
      const plain = defineTable(tables.patternHost, { hosts: hosts.patternHost })
      const marked = defineTable(tables.patternHost, {
        hosts: hosts.patternHost,
        lenient: { hostWww: true },
      })

      it('should read the host as written without the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should not read www in front of the host without the mark', () => {
        const value = 'https://www.example.com/bob/feed'

        expect(readWww(plain, value)).toBeUndefined()
      })

      it('should read the host as written with the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should read www in front of the host with the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: true,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })
    })

    describe('with an exact host function', () => {
      const plain = defineTable(tables.functionHost, { hosts: hosts.functionHost })
      const marked = defineTable(tables.functionHost, {
        hosts: hosts.functionHost,
        lenient: { hostWww: true },
      })

      it('should read the host as written without the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should not read www in front of the host without the mark', () => {
        const value = 'https://www.example.com/bob/feed'

        expect(readWww(plain, value)).toBeUndefined()
      })

      it('should read the host as written with the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should read www in front of the host with the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: true,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })
    })

    describe('with an exact host listed with www too', () => {
      const plain = defineTable(tables.bothHosts, { hosts: hosts.bothHosts })
      const marked = defineTable(tables.bothHosts, {
        hosts: hosts.bothHosts,
        lenient: { hostWww: true },
      })

      it('should read the host as written without the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should read www in front of the host without the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'www.example.com',
          isLenientMatch: false,
          mainUrl: 'https://www.example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should read the host as written with the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should read www in front of the host with the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'www.example.com',
          isLenientMatch: false,
          mainUrl: 'https://www.example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })
    })

    describe('with an exact host listed with www only', () => {
      const marked = defineTable(tables.exactHost, {
        hosts: { exact: ['www.example.com'] },
        lenient: { hostWww: true },
      })

      it('should read one www in front of the host with the mark', () => {
        const value = 'https://www.www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'www.example.com',
          isLenientMatch: true,
          mainUrl: 'https://www.example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should take one www in front of the host as an own host with the mark', () => {
        const value = 'https://www.www.example.com/bob/feed'

        expect(marked.isOwnHost(value)).toBe(true)
      })

      it('should not read two www in front of the host with the mark', () => {
        const value = 'https://www.www.www.example.com/bob/feed'

        expect(readWww(marked, value)).toBeUndefined()
      })

      it('should not take two www in front of the host as an own host with the mark', () => {
        const value = 'https://www.www.www.example.com/bob/feed'

        expect(marked.isOwnHost(value)).toBe(false)
      })
    })

    describe('with an exact host listed with two www', () => {
      const marked = defineTable(tables.exactHost, {
        hosts: { exact: ['www.www.example.com'] },
        lenient: { hostWww: true },
      })

      it('should read the host as written with the mark', () => {
        const value = 'https://www.www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'www.www.example.com',
          isLenientMatch: false,
          mainUrl: 'https://www.www.example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should take the host as written as an own host with the mark', () => {
        const value = 'https://www.www.example.com/bob/feed'

        expect(marked.isOwnHost(value)).toBe(true)
      })

      it('should not read the host without both www with the mark', () => {
        const value = 'https://example.com/bob/feed'

        expect(readWww(marked, value)).toBeUndefined()
      })

      it('should not take the host without both www as an own host with the mark', () => {
        const value = 'https://example.com/bob/feed'

        expect(marked.isOwnHost(value)).toBe(false)
      })
    })

    describe('with a fixed host written with two www', () => {
      const rows = [{ key: 'user', main: 'https://www.www.example.com/{user}/feed' }]
      const marked = defineTable(rows, { lenient: { hostWww: true } })

      it('should read the host as written with the mark', () => {
        const value = 'https://www.www.example.com/bob/feed'
        const expected: WwwRead = {
          isLenientMatch: false,
          mainUrl: 'https://www.www.example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should not read the host without both www with the mark', () => {
        const value = 'https://example.com/bob/feed'

        expect(readWww(marked, value)).toBeUndefined()
      })

      it('should not take the host without both www as an own host with the mark', () => {
        const value = 'https://example.com/bob/feed'

        expect(marked.isOwnHost(value)).toBe(false)
      })
    })

    describe('with a fixed host of www and one more label', () => {
      const rows = [{ key: 'user', main: 'https://www.com/{user}/feed' }]
      const marked = defineTable(rows, { lenient: { hostWww: true } })

      it('should read the host as written with the mark', () => {
        const value = 'https://www.com/bob/feed'
        const expected: WwwRead = {
          isLenientMatch: false,
          mainUrl: 'https://www.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should not read the host without www with the mark', () => {
        const value = 'https://com/bob/feed'

        expect(readWww(marked, value)).toBeUndefined()
      })

      it('should not take the host without www as an own host with the mark', () => {
        const value = 'https://com/bob/feed'

        expect(marked.isOwnHost(value)).toBe(false)
      })
    })

    describe('with a subdomain entry', () => {
      const plain = defineTable(tables.subdomainHost, { hosts: hosts.subdomainHost })
      const marked = defineTable(tables.subdomainHost, {
        hosts: hosts.subdomainHost,
        lenient: { hostWww: true },
      })

      it('should read the host as written without the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should read www in front of the host without the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'www.example.com',
          isLenientMatch: false,
          mainUrl: 'https://www.example.com/bob/feed',
        }

        expect(readWww(plain, value)).toEqual(expected)
      })

      it('should read the host as written with the mark', () => {
        const value = 'https://example.com/bob/feed'
        const expected: WwwRead = {
          host: 'example.com',
          isLenientMatch: false,
          mainUrl: 'https://example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })

      it('should read www in front of the host with the mark', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected: WwwRead = {
          host: 'www.example.com',
          isLenientMatch: false,
          mainUrl: 'https://www.example.com/bob/feed',
        }

        expect(readWww(marked, value)).toEqual(expected)
      })
    })

    describe('with a fixed host under each scheme', () => {
      const httpRow = defineTable([{ key: 'user', main: 'http://example.com/{user}/feed' }], {
        lenient: { hostWww: true },
      })
      const httpsRow = defineTable([{ key: 'user', main: 'https://example.com/{user}/feed' }], {
        lenient: { hostWww: true },
      })
      const schemeRow = defineTable([{ key: 'user', main: '{scheme}://example.com/{user}/feed' }], {
        lenient: { hostWww: true },
      })
      const wwwSchemeRow = defineTable(
        [{ key: 'user', main: '{scheme}://www.example.com/{user}/feed' }],
        { lenient: { hostWww: true } },
      )
      const wwwHttpRow = defineTable(
        [{ key: 'user', main: 'http://www.example.com/{user}/feed' }],
        {
          lenient: { hostWww: true },
        },
      )

      it('should write the host of an http row read on http with www', () => {
        const value = 'http://www.example.com/bob/feed'
        const expected = 'http://example.com/bob/feed'

        expect(httpRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the host and scheme of an http row read on https with www', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected = 'http://example.com/bob/feed'

        expect(httpRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the host of a https row read on http with www', () => {
        const value = 'http://www.example.com/bob/feed'
        const expected = 'https://example.com/bob/feed'

        expect(httpsRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the host of a https row read on https with www', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected = 'https://example.com/bob/feed'

        expect(httpsRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the host of a scheme row read on http with www', () => {
        const value = 'http://www.example.com/bob/feed'
        const expected = 'http://example.com/bob/feed'

        expect(schemeRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the host of a scheme row read on https with www', () => {
        const value = 'https://www.example.com/bob/feed'
        const expected = 'https://example.com/bob/feed'

        expect(schemeRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the www of a scheme row read on http without it', () => {
        const value = 'http://example.com/bob/feed'
        const expected = 'http://www.example.com/bob/feed'

        expect(wwwSchemeRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the www of a scheme row read on https without it', () => {
        const value = 'https://example.com/bob/feed'
        const expected = 'https://www.example.com/bob/feed'

        expect(wwwSchemeRow.getMainUrl(value)).toBe(expected)
      })

      it('should keep the query as written beside the www of a scheme row', () => {
        const value = 'https://example.com/bob/feed?b=2&a=1'
        const expected = 'https://www.example.com/bob/feed?b=2&a=1'

        expect(wwwSchemeRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the www of an http row read on http without it', () => {
        const value = 'http://example.com/bob/feed'
        const expected = 'http://www.example.com/bob/feed'

        expect(wwwHttpRow.getMainUrl(value)).toBe(expected)
      })

      it('should write the www and scheme of an http row read on https without it', () => {
        const value = 'https://example.com/bob/feed'
        const expected = 'http://www.example.com/bob/feed'

        expect(wwwHttpRow.getMainUrl(value)).toBe(expected)
      })
    })

    describe('with a tenant', () => {
      const tenantRows = [{ key: 'user', main: 'https://{blog}.example.com/{user}/feed' }]
      const hostMarked = defineTable(tenantRows, {
        hosts: { tenant: ['example.com'] },
        lenient: { hostWww: true },
      })
      const tenantMarked = defineTable(tenantRows, {
        hosts: { tenant: ['example.com'] },
        lenient: { tenantWww: true },
      })

      it('should not read www in front of a tenant under the host www mark', () => {
        const value = 'https://www.alice.example.com/bob/feed'

        expect(readWww(hostMarked, value)).toBeUndefined()
      })

      it('should not read www in front of a tenant beside a host row under the host www mark', () => {
        const table = defineTable([...tenantRows, hostRow], {
          hosts: { tenant: ['example.com'] },
          lenient: { hostWww: true },
        })
        const value = 'https://www.alice.example.com/bob/feed'

        expect(readWww(table, value)).toBeUndefined()
      })

      it('should not read www in front of a tenant of a pattern domain beside a host row', () => {
        const table = defineTable([...tenantRows, hostRow], {
          hosts: { tenant: [exampleHostRegex] },
          lenient: { hostWww: true },
        })
        const value = 'https://www.alice.example.com/bob/feed'

        expect(readWww(table, value)).toBeUndefined()
      })

      it('should not read www in front of a tenant of a function domain beside a host row', () => {
        const table = defineTable([...tenantRows, hostRow], {
          hosts: { tenant: [isExampleHost] },
          lenient: { hostWww: true },
        })
        const value = 'https://www.alice.example.com/bob/feed'

        expect(readWww(table, value)).toBeUndefined()
      })

      it('should read www in front of a tenant under the tenant www mark', () => {
        const value = 'https://www.alice.example.com/bob/feed'
        const expected: WwwRead = {
          isLenientMatch: true,
          mainUrl: 'https://alice.example.com/bob/feed',
        }

        expect(readWww(tenantMarked, value)).toEqual(expected)
      })

      it('should not take www in front of a tenant as an own host under the host www mark', () => {
        const value = 'https://www.alice.example.com/bob/feed'

        expect(hostMarked.isOwnHost(value)).toBe(false)
      })

      it('should take www in front of a tenant as an own host under the tenant www mark', () => {
        const value = 'https://www.alice.example.com/bob/feed'

        expect(tenantMarked.isOwnHost(value)).toBe(true)
      })

      it('should not read two www in front of a tenant under both www marks', () => {
        const table = defineTable(tenantRows, {
          hosts: { tenant: ['example.com'] },
          lenient: { hostWww: true, tenantWww: true },
        })
        const value = 'https://www.www.alice.example.com/bob/feed'

        expect(readWww(table, value)).toBeUndefined()
      })

      it('should not take two www in front of a tenant as an own host under both www marks', () => {
        const table = defineTable(tenantRows, {
          hosts: { tenant: ['example.com'] },
          lenient: { hostWww: true, tenantWww: true },
        })
        const value = 'https://www.www.alice.example.com/bob/feed'

        expect(table.isOwnHost(value)).toBe(false)
      })
    })
  })

  describe('with the host www mark', () => {
    const rows: Array<UrlRow> = [
      { key: 'home', main: 'https://example.com/feed' },
      { key: 'blog', main: 'https://blog.example.com/feed' },
      { key: 'news', main: 'https://www.news.example.com/feed' },
    ]
    const plain = defineTable(rows)
    const marked = defineTable(rows, { lenient: { hostWww: true } })
    const markedPages = defineTable(rows, { lenient: { hostWww: true }, isFallThrough: true })

    it('should split a segment by a check that keeps its case on a www host another row writes', () => {
      const table = defineTable(
        [
          { key: 'post', main: 'https://example.com/{name}-{id}' },
          { key: 'about', main: 'https://www.example.com/about' },
        ],
        {
          checks: { name: hyphenatedLettersRegex, id: upperCodeRegex },
          lenient: { hostWww: true },
        },
      )
      const value = 'https://www.example.com/my-post-AB-12'
      const expected: ReadValues<typeof table> = { name: 'my-post', id: 'AB-12' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should not read www in front of a host without the mark', () => {
      const value = 'https://www.example.com/feed'

      expect(plain.readUrl(value)).toBeUndefined()
    })

    it('should read www in front of an apex host as a lenient match', () => {
      const value = 'https://www.example.com/feed'
      const match = marked.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should not mark a URL that reads with www as exact', () => {
      const value = 'https://www.example.com/feed'
      const match = marked.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should read www in front of a subdomain host', () => {
      const value = 'https://www.blog.example.com/feed'
      const expected = 'blog'
      const match = marked.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read www in front of a subdomain host in a fall-through table', () => {
      const value = 'https://www.blog.example.com/feed'
      const expected = 'blog'
      const match = markedPages.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a host without the www its row writes', () => {
      const value = 'https://news.example.com/feed'
      const expected = 'news'
      const match = marked.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should mark a URL spelled as its row writes it as exact', () => {
      const value = 'https://www.news.example.com/feed'
      const match = marked.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read www in front of a host whose row writes www', () => {
      const value = 'https://www.www.news.example.com/feed'
      const expected = 'news'
      const match = marked.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a host that holds a row host behind a label other than www', () => {
      const table = defineTable(
        [
          { key: 'user', main: 'https://{user}.example.com/feed' },
          { key: 'blog', main: 'https://blog.example.com/feed' },
        ],
        { lenient: { hostWww: true } },
      )
      const value = 'https://abc.blog.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should write the main URL on the host the row writes', () => {
      const value = 'https://www.blog.example.com/feed'
      const expected = 'https://blog.example.com/feed'

      expect(marked.getMainUrl(value)).toBe(expected)
    })

    it('should take a host with www as its own', () => {
      const value = 'https://www.blog.example.com/about'

      expect(marked.isOwnHost(value)).toBe(true)
    })

    it('should not read www in front of a tenant under the host www mark alone', () => {
      const table = defineTable([{ key: 'blog', main: 'https://{blog}.example.com/feed' }], {
        hosts: { tenant: ['example.com'] },
        lenient: { hostWww: true },
      })
      const value = 'https://www.alice.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should not read www in front of a fixed host under the tenant www mark alone', () => {
      const table = defineTable(rows, { lenient: { tenantWww: true } })
      const value = 'https://www.blog.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should take a host without www as its own without the mark', () => {
      const value = 'https://blog.example.com/about'

      expect(plain.isOwnHost(value)).toBe(true)
    })

    it('should write a main URL for a www URL where www can be a tenant', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed' }], {
        isWwwTenant: true,
        lenient: { hostWww: true },
      })
      const value = 'https://www.example.com/feed'
      const expected = 'https://example.com/feed'

      expect(table.getMainUrl(value)).toBe(expected)
    })

    it('should read a URL behind an open tail on the host without the www the template writes', () => {
      const table = defineTable(
        [{ key: 'issue', main: 'https://www.example.com/issues/{id}{/tail*}' }],
        { lenient: { hostWww: true } },
      )
      const value = 'https://example.com/issues/5/comments'
      const expected: ReadValues<typeof table> = { id: '5' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a raw value as the URL spells it on the host without the www the template writes', () => {
      const table = defineTable([{ key: 'search', main: 'https://www.example.com/search?q={q}' }], {
        lenient: { hostWww: true },
      })
      const value = 'https://example.com/search?q=a+b'
      const expected: UrlRawValues = { q: 'a+b' }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    it('should return undefined for www in front of a label the template writes as a value', () => {
      const table = defineTable([{ key: 'blog', main: 'https://{blog}.example.com/feed' }], {
        lenient: { hostWww: true },
      })
      const value = 'https://www.alice.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return true from isOwnHost for www in front of a host a function lists', () => {
      const table = defineTable([{ key: 'post', main: 'https://{host}/posts/{id}' }], {
        hosts: { exact: [(host) => host === 'example.com'] },
        lenient: { hostWww: true },
      })
      const value = 'https://www.example.com/posts/1'

      expect(table.isOwnHost(value)).toBe(true)
    })

    it('should return undefined for another subdomain of a host a row writes', () => {
      const value = 'https://web.example.com/feed'

      expect(marked.readUrl(value)).toBeUndefined()
    })

    it('should read a host without the www a row writes as a lenient match', () => {
      const value = 'https://news.example.com/feed'
      const match = marked.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should return undefined for www in front of a value in the host', () => {
      const table = defineTable([{ key: 'user', main: 'https://{user}.example.com/feed' }], {
        lenient: { hostWww: true },
      })
      const value = 'https://www.alice.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return no main URL for a host read without its www where www can be a tenant', () => {
      const table = defineTable([{ key: 'feed', main: 'https://www.example.com/feed' }], {
        isWwwTenant: true,
        lenient: { hostWww: true },
      })
      const value = 'https://example.com/feed'

      expect(table.getMainUrl(value)).toBeUndefined()
    })

    itBoth(
      'should read &amp; on a host without the www a row writes under the ampersand entity mark',
      () => {
        const table = defineTable(
          [{ key: 'feed', main: 'https://www.example.com/Feed.ashx{?id,guid}' }],
          { lenient: { hostWww: true, ampersandEntity: true } },
        )
        const value = 'https://example.com/Feed.ashx?id=7&amp;guid=a1b2'
        const expected: UrlValues = {
          id: '7',
          guid: 'a1b2',
        }
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )
  })

  describe('with fixed text the template spells itself', () => {
    const spelled = defineTable([
      { key: 'plus', main: 'https://example.com/plus?a+b=1&v={v}' },
      { key: 'percent', main: 'https://example.com/percent?f=a%b&v={v}' },
      { key: 'escaped', main: 'https://example.com/escaped?a%41b=1&v={v}' },
      { key: 'percentName', main: 'https://example.com/named?a%b=1&v={v}' },
      { key: 'path', main: 'https://example.com/n/a%2Bb/{v}' },
    ])

    itBoth('should build a plus in fixed query text as the template writes it', () => {
      const value = { v: '1' }
      const expected = 'https://example.com/plus?a+b=1&v=1'

      expect(spelled.buildUrl('plus', value)).toBe(expected)
    })

    itBoth('should return a URL with a plus in a fixed name as its own main URL', () => {
      const value = 'https://example.com/plus?a+b=1&v=1'

      expect(spelled.getMainUrl(value)).toBe(value)
    })

    itBoth('should write a stray percent sign of fixed query text escaped', () => {
      const value = 'https://example.com/percent?f=a%b&v=1'
      const expected = 'https://example.com/percent?f=a%25b&v=1'

      expect(spelled.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a fixed name the template escapes as a pretty build does', () => {
      const value = 'https://example.com/escaped?a%41b=1&v=1'
      const expected = 'https://example.com/escaped?aAb=1&v=1'

      expect(spelled.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write a stray percent sign of a fixed name escaped', () => {
      const value = 'https://example.com/named?a%b=1&v=1'
      const expected = 'https://example.com/named?a%25b=1&v=1'

      expect(spelled.getMainUrl(value)).toBe(expected)
    })

    it('should write a raw plus for an escaped plus of a fixed path as the template does', () => {
      const value = 'https://example.com/n/a+b/1'
      const expected = 'https://example.com/n/a%2Bb/1'

      expect(spelled.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with fixed text written with an escape', () => {
    const escapedFixed = defineTable([
      {
        key: 'posts',
        main: 'https://example.com/rss?type=post&q=by:{user} sort:time',
        aliases: ['https://example.com/rss?q=by:{user}'],
      },
      {
        key: 'files',
        main: 'https://example.com/files/{project}/rss',
        aliases: ['https://example.com/files/{project}/rss?path=/'],
      },
      { key: 'topic', main: 'https://example.com/topic:{id}/feed' },
      { key: 'thread', main: 'https://example.com/thread:{id}/{slug}' },
      { key: 'tag', main: 'https://example.com/tag/{name}:rss' },
      { key: 'search', main: 'https://example.com/search?q={query}&alt=rss' },
      { key: 'app', main: 'https://example.com/app#!/feed/{id}' },
      { key: 'view', main: 'https://example.com/view#view:{id}' },
      { key: 'reader', main: 'https://example.com/reader#!/{+path}' },
    ])

    const insecureEscapedFixed = defineTable([
      { key: 'theme', main: 'http://example.com/theme/{id}/rss' },
    ])

    itBoth('should not mark fixed text of a query value written with an escape as exact', () => {
      const value = 'https://example.com/rss?q=by%3Aalice'
      const match = escapedFixed.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth('should write fixed text of an alias query value as the main URL writes it', () => {
      const value = 'https://example.com/rss?q=by%3Aalice'
      const expected = 'https://example.com/rss?type=post&q=by:alice%20sort:time'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write fixed text of a main URL query value as its template writes it', () => {
      const value = 'https://example.com/rss?type=post&q=by%3Aalice%20sort%3Atime'
      const expected = 'https://example.com/rss?type=post&q=by:alice%20sort:time'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    itBoth(
      'should write fixed text of a query value with an escape in lowercase hex as its template writes it',
      () => {
        const value = 'https://example.com/rss?type=post&q=by%3aalice%20sort%3atime'
        const expected = 'https://example.com/rss?type=post&q=by:alice%20sort:time'

        expect(escapedFixed.getMainUrl(value)).toBe(expected)
      },
    )

    itBoth(
      'should decode an escaped reserved character of a query value beside an escaped fixed value',
      () => {
        const value = 'https://example.com/search?q=Hello%21&alt=%72ss'
        const expected = 'https://example.com/search?q=Hello!&alt=rss'

        expect(escapedFixed.getMainUrl(value)).toBe(expected)
      },
    )

    itBoth(
      'should decode an escaped equals sign of a query value beside an escaped fixed value',
      () => {
        const value = 'https://example.com/search?q=a%3Db&alt=%72ss'
        const expected = 'https://example.com/search?q=a=b&alt=rss'

        expect(escapedFixed.getMainUrl(value)).toBe(expected)
      },
    )

    itBoth('should write a fixed value of an alias as the main URL writes it', () => {
      const value = 'https://example.com/files/app/rss?path=%2F'
      const expected = 'https://example.com/files/app/rss'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should write fixed text of a path with an escaped unreserved character as its template writes it', () => {
      const value = 'https://example.com/%74opic:12/feed'
      const expected = 'https://example.com/topic:12/feed'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should write fixed text of a path with an escaped reserved character as its template writes it', () => {
      const value = 'https://example.com/topic%3A12/feed'
      const expected = 'https://example.com/topic:12/feed'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should write fixed text of a path with an escape in lowercase hex as its template writes it', () => {
      const value = 'https://example.com/topic%3a12/feed'
      const expected = 'https://example.com/topic:12/feed'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should keep an escaped reserved character of a value behind escaped fixed text of a path', () => {
      const value = 'https://example.com/thread%3A12/c%2B%2B'
      const expected = 'https://example.com/thread:12/c%2B%2B'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should keep a plus sign of a value behind escaped fixed text of a path', () => {
      const value = 'https://example.com/thread%3A12/c++'
      const expected = 'https://example.com/thread:12/c++'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should decode an escape of fixed text that a path value holds', () => {
      const value = 'https://example.com/tag/c%3Arss%3Arss'
      const expected = 'https://example.com/tag/c:rss:rss'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should return no main URL for fixed text of a path escaped in another case without the text case mark', () => {
      const value = 'https://example.com/%54opic:12/feed'

      expect(escapedFixed.getMainUrl(value)).toBeUndefined()
    })

    it('should write fixed text of a fragment with an escaped character as its template writes it', () => {
      const value = 'https://example.com/app#%21/feed/12'
      const expected = 'https://example.com/app#!/feed/12'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should write fixed text of a fragment with an escape in lowercase hex as its template writes it', () => {
      const value = 'https://example.com/view#view%3a12'
      const expected = 'https://example.com/view#view:12'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should keep an escaped reserved character of a fragment value behind escaped fixed text', () => {
      const value = 'https://example.com/reader#%21/c%2B%2B/rss'
      const expected = 'https://example.com/reader#!/c%2B%2B/rss'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    it('should read fixed text of a path with an escaped reserved character as not exact', () => {
      const value = 'https://example.com/topic%3A12/feed'
      const match = escapedFixed.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    itBoth(
      'should keep an escaped reserved character of a path value in the main URL of a loose read',
      () => {
        const value = 'https://example.com/files/c%2B%2B/rss?path=%2F'
        const expected = 'https://example.com/files/c%2B%2B/rss'

        expect(escapedFixed.getMainUrl(value)).toBe(expected)
      },
    )

    it('should keep a plus sign in a query value as a space in the main URL', () => {
      const value = 'https://example.com/rss?q=by%3Aalice+bob'
      const expected = 'https://example.com/rss?type=post&q=by:alice%20bob%20sort:time'

      expect(escapedFixed.getMainUrl(value)).toBe(expected)
    })

    itBoth('should return undefined for fixed text written with an escape in another case', () => {
      const value = 'https://example.com/rss?q=BY%3Aalice'

      expect(escapedFixed.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should return undefined for a fixed value of the main URL in another case read through an alias',
      () => {
        const value = 'https://example.com/rss?type=Post&q=by:alice'

        expect(escapedFixed.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should mark a fixed value of the main URL in another case read through an alias as lenient under the text case mark',
      () => {
        const table = defineTable(
          [
            {
              key: 'posts',
              main: 'https://example.com/rss?type=post&q=by:{user} sort:time',
              aliases: ['https://example.com/rss?q=by:{user}'],
            },
          ],
          { lenient: { textCase: true } },
        )
        const value = 'https://example.com/rss?type=Post&q=by:alice'
        const match = table.readUrl(value)

        expect(match?.isExactMatch).toBe(false)
        expect(match?.isLenientMatch).toBe(true)
      },
    )

    it('should write http in the main URL of escaped fixed text of a template that writes http', () => {
      const value = 'https://example.com/t%68eme/1/rss'
      const expected = 'http://example.com/theme/1/rss'

      expect(insecureEscapedFixed.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with rows that differ by a checked value', () => {
    itBoth('should read the main URL of a row behind another row with a checked value', () => {
      const value = 'https://example.com/feed?format=rss_200'
      const expected = 'rss'
      const match = versions.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should read a value the check of a later row takes', () => {
      const value = 'https://example.com/feed?format=rss2'
      const expected = 'rss'
      const match = versions.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should write a value the check of a later row takes as that row writes it', () => {
      const value = 'https://example.com/feed?format=rss2'
      const expected = 'https://example.com/feed?format=rss_200'

      expect(versions.getMainUrl(value)).toBe(expected)
    })

    it('should read a path value the check of a later row takes', () => {
      const value = 'https://example.com/news/feed'
      const expected = 'tag'
      const match = checkedPaths.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a path value no check takes beside an open path', () => {
      const value = 'https://example.com/other/feed'

      expect(checkedPaths.readUrl(value)).toBeUndefined()
    })

    itBoth('should read a row whose parameter name is in another letter case', () => {
      const value = 'https://example.com/feed?format=rss_200'
      const expected = 'rss'
      const match = checkedNameCase.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth(
      'should read the main URL of a row behind an alias on any host with a checked value',
      () => {
        const value = 'https://www.example.com/pool?id=1&format=rss_200'
        const match = hostVersions.readUrl(value)

        expect(match?.isAliasMatch).toBe(false)
      },
    )

    itBoth('should write the main URL of an alias behind an alias with a checked value', () => {
      const value = 'https://api.example.com/pool?format=rss_200&id=1&lang=en-us'
      const expected = 'https://www.example.com/pool?id=1&format=rss_200&lang=en-us'

      expect(hostVersions.getMainUrl(value)).toBe(expected)
    })

    it('should read a row on any host behind a tenant the check of its row refuses', () => {
      const value = 'https://news.example.org/feed'
      const expected = 'site'
      const match = tenantBehindHost.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL without a trailing slash under the twin the check of its row refuses', () => {
      const value = 'https://example.com/p21'
      const expected = 'page'
      const match = slashTwins.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL with a trailing slash by the twin that writes it', () => {
      const value = 'https://example.com/p12/'
      const expected = 'page'
      const match = slashTwins.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL without a trailing slash the check of its row takes', () => {
      const value = 'https://example.com/p12'
      const expected = 'post'
      const match = slashTwins.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a row of fixed text written before a row with a checked value in its place', () => {
      const value = 'https://example.com/posts'
      const expected = 'posts'
      const match = fixedBeforeValue.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a row of fixed text written before a row with a checked value on any host', () => {
      const value = 'https://example.org/posts'
      const expected = 'posts'
      const match = rootFixedBeforeValue.readUrl(value, anyHostOptions)

      expect(match?.key).toBe(expected)
    })
  })

  describe('with rows that take one URL', () => {
    it('should read a URL by the earlier row whose scheme is a letter shorter', () => {
      const value = 'http://alice.example.org/index.rdf'
      const expected = 'insecure'
      const match = schemeTwins.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth('should read a URL by the earlier row whose parameter name is a letter shorter', () => {
      const value = 'https://example.com/feed?channel_id=UC1&playlist_id=PL1'
      const expected = 'channel'
      const match = nameTwins.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    itBoth(
      'should pass a value the check refuses to an alias of the same row of another shape',
      () => {
        const table = defineTable(
          [
            {
              key: 'video',
              main: 'https://example.com/embed/{videoId}{?start}',
              aliases: ['{scheme}://{host}/embed/{videoId}&{settings}'],
            },
          ],
          { hosts: { exact: ['example.com'] }, checks: { videoId: videoIdRegex } },
        )
        const value = 'https://example.com/embed/dQw4w9WgXcQ&t=6s'
        const expected: ReadValues<typeof table> = {
          scheme: 'https',
          host: 'example.com',
          videoId: 'dQw4w9WgXcQ',
          settings: 't=6s',
        }
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )

    itBoth(
      'should pass a value the check refuses to an alias of the same row that leaves out a value no check refuses',
      () => {
        const table = defineTable(
          [
            {
              key: 'video',
              main: 'https://example.com/embed/{videoId}{?start}',
              aliases: ['{scheme}://{host}/embed/{videoId}&{settings}'],
            },
          ],
          { hosts: { exact: ['example.com'] }, checks: { videoId: videoIdRegex } },
        )
        const value = 'https://example.com/embed/dQw4w9WgXcQ&t=6s?start=10'
        const expected: ReadValues<typeof table> = {
          scheme: 'https',
          host: 'example.com',
          videoId: 'dQw4w9WgXcQ',
          settings: 't=6s',
        }
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )

    itBoth(
      'should return undefined for two values the checks refuse beside an alias of the same row that names one',
      () => {
        const table = defineTable(
          [
            {
              key: 'video',
              main: 'https://example.com/embed/{videoId}{?start}',
              aliases: ['{scheme}://{host}/embed/{videoId}&{settings}'],
            },
          ],
          {
            hosts: { exact: ['example.com'] },
            checks: { videoId: videoIdRegex, start: digitsRegex },
          },
        )
        const value = 'https://example.com/embed/dQw4w9WgXcQ&t=6s?start=ten'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for a value the check refuses beside a template of the same row that does not name it',
      () => {
        const table = defineTable(
          [
            {
              key: 'events',
              main: '{scheme}://{host}/events.atom',
              aliases: ['{scheme}://{host}/events.atom?locale={locale}'],
            },
          ],
          { hosts: { exact: ['example.com'] }, checks: { locale: regionLocaleRegex } },
        )
        const value = 'https://example.com/events.atom?locale=1'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should return undefined for a value the check refuses beside a later row of another key and shape',
      () => {
        const table = defineTable(
          [
            { key: 'video', main: 'https://example.com/embed/{videoId}{?start}' },
            { key: 'settings', main: '{scheme}://{host}/embed/{videoId}&{settings}' },
          ],
          { hosts: { exact: ['example.com'] }, checks: { videoId: videoIdRegex } },
        )
        const value = 'https://example.com/embed/dQw4w9WgXcQ&t=6s'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )
  })

  describe('with a pattern as a check', () => {
    it('should read a value named name beside a check named __proto__', () => {
      const checks = Object.fromEntries([['__proto__', digitsRegex]])
      const table = defineTable([{ key: 'user', main: 'https://example.com/u/{name}' }], { checks })
      const value = 'https://example.com/u/alice'
      const expected: ReadValues<typeof table> = {
        name: 'alice',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value split by a check of alternatives', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/p/{id}-{format}' }], {
        checks: { id: pipeInClassRegex },
      })
      const value = 'https://example.com/p/$-rss'
      const expected: ReadValues<typeof table> = {
        id: '$',
        format: 'rss',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value split by a check with an escaped dollar in an alternative', () => {
      const table = defineTable([{ key: 'item', main: 'https://example.com/{slug}-{id}' }], {
        checks: { id: escapedDollarAlternativeRegex },
      })
      const value = 'https://example.com/ab-12'
      const expected: ReadValues<typeof table> = {
        slug: 'ab',
        id: '12',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a pattern in a shared segment up to the slash behind it', () => {
      const table = defineTable(
        [{ key: 'page', main: 'https://example.com/{board}-{user}/feed' }],
        {
          checks: { user: hyphenFreeRegex },
        },
      )
      const value = 'https://example.com/art-alice/feed'
      const expected: ReadValues<typeof table> = {
        board: 'art',
        user: 'alice',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a pattern in a shared segment that reads across a slash', () => {
      const table = defineTable([{ key: 'page', main: 'https://example.com/{board}-{user}' }], {
        checks: { board: hyphenFreeRegex },
      })
      const value = 'https://example.com/art/deco-alice'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a pattern in a flag name that reads across a slash', () => {
      const table = defineTable(
        [{ key: 'thread', main: 'https://forum.example.com/showthread.php?{id}-{slug}' }],
        { checks: { id: hyphenFreeRegex } },
      )
      const value = 'https://forum.example.com/showthread.php?1/2-hello'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a pattern in a shared fragment segment that reads across a slash', () => {
      const table = defineTable(
        [{ key: 'page', main: 'https://app.example.com/#{board}-{user}' }],
        {
          checks: { board: hyphenFreeRegex },
        },
      )
      const value = 'https://app.example.com/#art/deco-alice'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a pattern in a shared host label that reads across a dot', () => {
      const table = defineTable(
        [{ key: 'blog', main: 'https://{board}-{user}.example.com/feed' }],
        {
          checks: { board: hyphenFreeRegex },
        },
      )
      const value = 'https://art.deco-alice.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    itBoth('should read a pattern in a shared query value across a slash', () => {
      const table = defineTable(
        [{ key: 'search', main: 'https://example.com/search?q={board}-{user}' }],
        {
          checks: { board: hyphenFreeRegex },
        },
      )
      const value = 'https://example.com/search?q=art/deco-alice'
      const expected: ReadValues<typeof table> = {
        board: 'art/deco',
        user: 'alice',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a host pattern that reads across a slash', () => {
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed' }], {
        hosts: { exact: [exampleSubdomainRegex] },
      })
      const value = 'https://example.org/blog.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a host that only holds an unanchored tested pattern', () => {
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed' }], {
        hosts: { exact: [capitalExampleComRegex] },
      })
      const values = ['https://notexample.com/feed', 'https://example.com.example.net/feed']

      expect(values.map((value) => table.readUrl(value))).toEqual([undefined, undefined])
    })

    it('should read the whole host of an unanchored tested pattern', () => {
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed' }], {
        hosts: { exact: [capitalExampleComRegex] },
      })

      const match = table.readUrl('https://example.com/feed')

      expect(match?.key).toBe('feed')
    })

    it('should read a value of one alternative of a pattern in a shared segment', () => {
      const value = 'https://example.com/posts/latest-hello'
      const expected: ReadValues<typeof alternativeChecked> = {
        id: 'latest',
        slug: 'hello',
      }
      const match = alternativeChecked.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value of another alternative of a pattern in a shared segment', () => {
      const value = 'https://example.com/posts/12-hello'
      const expected: ReadValues<typeof alternativeChecked> = {
        id: '12',
        slug: 'hello',
      }
      const match = alternativeChecked.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value the pattern takes', () => {
      const value = 'https://example.com/items/123'
      const expected = 'item'
      const match = checkedByRegex.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a value the pattern refuses', () => {
      const value = 'https://example.com/items/alice'

      expect(checkedByRegex.readUrl(value)).toBeUndefined()
    })

    it('should build a URL from a value the pattern takes', () => {
      const value = { id: '123' }
      const expected = 'https://example.com/items/123'

      expect(checkedByRegex.buildUrl('item', value)).toBe(expected)
    })

    it('should build no URL from a value the pattern refuses', () => {
      const value = { id: 'alice' }

      expect(checkedByRegex.buildUrl('item', value)).toBeUndefined()
    })

    itBoth('should write the main URL of a value the pattern takes', () => {
      const value = 'https://example.com/item?id=123'
      const expected = 'https://example.com/items/123'

      expect(checkedByRegex.getMainUrl(value)).toBe(expected)
    })

    itBoth('should write no main URL of a value the pattern refuses', () => {
      const value = 'https://example.com/item?id=alice'

      expect(checkedByRegex.getMainUrl(value)).toBeUndefined()
    })

    it('should read a value in the other letter case under a pattern with the i flag', () => {
      const value = 'https://example.com/commits/5F3A'
      const expected = 'commit'
      const match = checkedByRegex.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a value a function takes beside a pattern', () => {
      const value = 'https://example.com/tags/news'
      const expected = 'tag'
      const match = checkedByRegex.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a value a function refuses beside a pattern', () => {
      const value = 'https://example.com/tags/sports'

      expect(checkedByRegex.readUrl(value)).toBeUndefined()
    })

    it('should throw for a pattern with the g flag', () => {
      const throwing = () => {
        return defineTable([{ key: 'item', main: 'https://example.com/items/{id}' }], {
          checks: { id: globalDigitsRegex },
        })
      }

      expect(throwing).toThrow(
        'The check of id is a pattern with a g or y flag, which answers differently on a second call',
      )
    })

    it('should throw for a pattern without anchors', () => {
      const throwing = () => {
        return defineTable([{ key: 'item', main: 'https://example.com/items/{id}' }], {
          checks: { id: unanchoredDigitsRegex },
        })
      }

      expect(throwing).toThrow(
        'The check of id is a pattern without ^ at its start and $ at its end',
      )
    })

    it('should throw for a pattern ending in an escaped dollar', () => {
      const throwing = () => {
        return defineTable([{ key: 'item', main: 'https://example.com/{a}-{b}' }], {
          checks: { a: escapedDollarDigitsRegex },
        })
      }

      expect(throwing).toThrow(
        'The check of a is a pattern without ^ at its start and $ at its end',
      )
    })

    it('should throw for a pattern with a backreference', () => {
      const throwing = () => {
        return defineTable([{ key: 'item', main: 'https://example.com/items/{id}' }], {
          checks: { id: doubledDigitRegex },
        })
      }

      expect(throwing).toThrow(
        'The check of id is a pattern with a backreference or a named group, which points at another group once joined with other patterns',
      )
    })

    it('should read a segment of values whose pattern takes a slash at the slashes of the URL', () => {
      const table = defineTable(
        [{ key: 'files', main: 'https://example.com/{user}/{slug}-{id}/files{/path*}' }],
        { checks: { slug: unspacedRegex } },
      )
      const value = 'https://example.com/alice/notes-2/files/drafts-3/files/a.md'
      const expected: ReadValues<typeof table> = {
        user: 'alice',
        slug: 'notes',
        id: '2',
        path: ['drafts-3', 'files', 'a.md'],
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a segment of values whose fixed text a reserved value is named after', () => {
      const table = defineTable(
        [{ key: 'range', main: 'https://example.com/{from}to{until}/redirect/{+to}' }],
        { checks: { from: unspacedRegex } },
      )
      const value = 'https://example.com/2020to2021/redirect/2022to2023/redirect/x'
      const expected: ReadValues<typeof table> = {
        from: '2020',
        until: '2021',
        to: '2022to2023/redirect/x',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a reserved value whose pattern takes a slash beside another value', () => {
      const table = defineTable([{ key: 'go', main: 'https://example.com/go/{id}-{+url}' }], {
        checks: { url: sourceRegex },
      })
      const value = 'https://example.com/go/1-https://example.org/a'
      const expected: ReadValues<typeof table> = { id: '1', url: 'https://example.org/a' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })
  })

  describe('with a URL read twice', () => {
    itBoth('should not let an edit of the values read change the next read', () => {
      const value = 'https://example.com/items?id=5'
      const expected: ReadValues<typeof moved> = { id: '5' }
      const match = moved.readUrl(value)

      if (match) {
        match.values.id = '7'
      }

      const nextMatch = moved.readUrl(value)

      expect(nextMatch?.values).toEqual(expected)
    })

    itBoth('should ask a check again for a URL it read before', () => {
      const state = { isAllowed: true }
      const table = defineTable([{ key: 'item', main: 'https://example.com/items?id={id}' }], {
        checks: { id: () => state.isAllowed },
      })
      const value = 'https://example.com/items?id=5'

      table.readUrl(value)
      state.isAllowed = false

      expect(table.readUrl(value)).toBeUndefined()
    })

    itBoth('should write the main URL of a URL it read before', () => {
      const value = 'https://example.com/item/5'
      const expected = 'https://example.com/items?id=5'

      moved.readUrl(value)

      expect(moved.getMainUrl(value)).toBe(expected)
    })

    it('should read the raw values behind an open tail on a host with www and then without it', () => {
      const table = defineTable(
        [{ key: 'issue', main: 'https://{host}/issues/{id}{/tail*}?q={q}' }],
        {
          hosts: { exact: ['www.example.com', 'example.org'] },
          isWwwTenant: true,
          lenient: { hostWww: true },
        },
      )
      const value = 'https://example.com/issues/5/comments?q=a+b'
      const expected: UrlRawValues = { host: 'example.com', id: '5', q: 'a+b' }

      table.readUrl('https://www.example.com/issues/5/comments?q=a+b')
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })
  })

  describe('with an escaped percent sign or slash in a value', () => {
    const tags = defineTable([
      { key: 'tag', main: 'https://example.com/tag/{tag}' },
      { key: 'tag-feed', main: 'https://example.com/data/rss?tag={tag}' },
      { key: 'docs', main: 'https://example.com/docs{/path*}' },
    ])

    it('should read an escaped percent sign in a path value decoded', () => {
      const value = 'https://example.com/tag/100%25'
      const expected: ReadValues<typeof tags> = { tag: '100%' }
      const match = tags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read an escaped slash in a path value decoded', () => {
      const value = 'https://example.com/tag/a%2Fb'
      const expected: ReadValues<typeof tags> = { tag: 'a/b' }
      const match = tags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth(
      'should write a path value with a percent sign read from a path into a query once',
      () => {
        const value = 'https://example.com/tag/100%25'
        const expected = 'https://example.com/data/rss?tag=100%25'
        const match = tags.readUrl(value)

        expect(tags.buildUrl('tag-feed', match?.values)).toBe(expected)
      },
    )

    itBoth('should write a path value with a slash read from a path into a query once', () => {
      const value = 'https://example.com/tag/a%2Fb'
      const expected = 'https://example.com/data/rss?tag=a/b'
      const match = tags.readUrl(value)

      expect(tags.buildUrl('tag-feed', match?.values)).toBe(expected)
    })

    it('should write back a path value with a percent sign it read', () => {
      const value = 'https://example.com/tag/100%25'
      const match = tags.readUrl(value)

      expect(tags.buildUrl('tag', match?.values)).toBe(value)
    })

    it('should write back a path value with a slash it read', () => {
      const value = 'https://example.com/tag/a%2Fb'
      const match = tags.readUrl(value)

      expect(tags.buildUrl('tag', match?.values)).toBe(value)
    })

    it('should read an escaped slash inside one segment of a multi-segment value decoded', () => {
      const value = 'https://example.com/docs/guides/a%2Fb'
      const expected: ReadValues<typeof tags> = { path: ['guides', 'a/b'] }
      const match = tags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should write each segment of a multi-segment value once', () => {
      const value = { path: ['guides', 'a/b', '100%'] }
      const expected = 'https://example.com/docs/guides/a%2Fb/100%25'

      expect(tags.buildUrl('docs', value)).toBe(expected)
    })

    it('should write a multi-segment value given as text at its slashes', () => {
      const value = { path: 'guides/a' }
      const expected = 'https://example.com/docs/guides/a'

      expect(tags.buildUrl('docs', value)).toBe(expected)
    })

    it('should write a list in a slot of one segment as its items joined by commas', () => {
      const value = { tag: ['a', 'b'] }
      const expected = 'https://example.com/tag/a,b'

      expect(tags.buildUrl('tag', value)).toBe(expected)
    })

    itBoth('should read a query value with a percent sign and an ampersand decoded', () => {
      const value = 'https://example.com/data/rss?tag=R%26D%20100%25'
      const expected: ReadValues<typeof tags> = { tag: 'R&D 100%' }
      const match = tags.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should write a query value with a percent sign and an ampersand once', () => {
      const value = { tag: 'R&D 100%' }
      const expected = 'https://example.com/data/rss?tag=R%26D%20100%25'

      expect(tags.buildUrl('tag-feed', value)).toBe(expected)
    })
  })

  describe('with a reserved value', () => {
    it('should read the rest of the URL as written under the semicolon separator mark', () => {
      const value = 'https://example.com/go/x.com/a?p=1;q=2'
      const expected: ReadValues<typeof semicolonRests> = {
        target: 'x.com/a?p=1;q=2',
      }
      const match = semicolonRests.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the rest behind a list as written under the semicolon separator mark', () => {
      const value = 'https://cdn.example.com/w=100/x.com/a.jpg?p=1;q=2'
      const expected: ReadValues<typeof semicolonRests> = {
        options: ['w=100'],
        source: 'x.com/a.jpg?p=1;q=2',
      }
      const match = semicolonRests.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a rest the semicolon separator mark left alone as exact', () => {
      const value = 'https://example.com/go/x.com/a?p=1;q=2'
      const match = semicolonRests.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write the rest of the URL as written under the semicolon separator mark', () => {
      const value = 'http://example.com/go/x.com/a?p=1;q=2'
      const expected = 'https://example.com/go/x.com/a?p=1;q=2'

      expect(semicolonRests.getMainUrl(value)).toBe(expected)
    })

    it('should read the rest of the URL as written, its query and fragment included', () => {
      const value = 'https://archive.example.com/web/2020/https://example.com/a%20b/?b=2&a=1#top'
      const expected: ReadValues<typeof snapshots> = {
        time: '2020',
        url: 'https://example.com/a%20b/?b=2&a=1#top',
      }
      const match = snapshots.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL written as the row writes it as exact', () => {
      const value = 'https://archive.example.com/web/2020/https://example.com/feed?page=2'
      const match = snapshots.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read a value right behind the host', () => {
      const value = 'https://reader.example.com/https://example.com/feed.xml?page=2'
      const expected: ReadValues<typeof snapshots> = {
        url: 'https://example.com/feed.xml?page=2',
      }
      const match = snapshots.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should keep an encoded question mark apart from the query', () => {
      const value = 'https://reader.example.com/https://example.com/a%3Fb'
      const expected: ReadValues<typeof snapshots> = {
        url: 'https://example.com/a%3Fb',
      }
      const match = snapshots.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a row without the value written before the one with it', () => {
      const value = 'https://archive.example.com/web/2020/status'
      const expected = 'status'
      const match = snapshots.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a URL with nothing behind the path', () => {
      const value = 'https://archive.example.com/web/2020/'

      expect(snapshots.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a site with nothing behind its root', () => {
      const value = 'https://reader.example.com/'

      expect(snapshots.readUrl(value)).toBeUndefined()
    })

    it('should read the value behind a base on any host', () => {
      const value = 'https://example.org/tools/proxy/https://example.com/feed?page=2'
      const expected: ReadValues<typeof snapshots> = {
        url: 'https://example.com/feed?page=2',
        scheme: 'https',
        host: 'example.org',
        base: ['tools'],
      }
      const match = snapshots.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should build the value with its reserved characters kept', () => {
      const value = {
        time: '2020',
        url: 'https://example.com/a%20b/?b=2&a=1#top',
      }
      const expected = 'https://archive.example.com/web/2020/https://example.com/a%20b/?b=2&a=1#top'

      expect(snapshots.buildUrl('snapshot', value)).toBe(expected)
    })

    it('should build the value the same under strict encoding', () => {
      const value = {
        url: "https://example.com/it's(new)!?q=a+b",
      }
      const expected = "https://reader.example.com/https://example.com/it's(new)!?q=a+b"

      expect(snapshots.buildUrl('reader', value, strict)).toBe(expected)
    })

    it('should build a pretty URL with a space, a quote and a letter past ASCII escaped', () => {
      const value = {
        url: 'a b|"c"é[1]',
      }
      const expected = 'https://reader.example.com/a%20b|%22c%22%C3%A9[1]'

      expect(snapshots.buildUrl('reader', value)).toBe(expected)
    })

    it('should encode a character outside the reserved and unreserved sets strictly', () => {
      const value = {
        url: 'a b|"c"é[1]',
      }
      const expected = 'https://reader.example.com/a%20b%7C%22c%22%C3%A9[1]'

      expect(snapshots.buildUrl('reader', value, strict)).toBe(expected)
    })

    it('should build a bare pipe that reads back', () => {
      const value = {
        url: 'a|b',
      }
      const expected = 'https://reader.example.com/a|b'

      expect(snapshots.buildUrl('reader', value)).toBe(expected)
    })

    it('should build a pipe as RFC 6570 does under strict encoding', () => {
      const value = {
        url: 'a|b',
      }
      const expected = 'https://reader.example.com/a%7Cb'

      expect(snapshots.buildUrl('reader', value, strict)).toBe(expected)
    })

    it('should build a pretty URL with a quote behind the question mark of its value escaped', () => {
      const value = {
        url: "https://example.com/?q=it's",
      }
      const expected = 'https://reader.example.com/https://example.com/?q=it%27s'

      expect(snapshots.buildUrl('reader', value)).toBe(expected)
    })

    it('should build a pretty URL with an escape kept and a bare percent sign escaped', () => {
      const value = {
        url: '100%/%41%zz',
      }
      const expected = 'https://reader.example.com/100%25/%41%25zz'

      expect(snapshots.buildUrl('reader', value)).toBe(expected)
    })

    it('should keep an escape and encode a bare percent sign strictly', () => {
      const value = {
        url: '100%/%41%zz',
      }
      const expected = 'https://reader.example.com/100%25/%41%25zz'

      expect(snapshots.buildUrl('reader', value, strict)).toBe(expected)
    })

    it('should build a list as its items joined by commas', () => {
      const value = {
        url: ['a,b', 'c'],
      }
      const expected = 'https://reader.example.com/a,b,c'

      expect(snapshots.buildUrl('reader', value)).toBe(expected)
    })

    it('should build a value that moves the URL to another path', () => {
      const value = {
        url: '../admin',
      }
      const expected = 'https://reader.example.com/../admin'

      expect(snapshots.buildUrl('reader', value)).toBe(expected)
    })

    it('should return undefined for an empty value', () => {
      const value = {
        url: '',
      }

      expect(snapshots.buildUrl('reader', value)).toBeUndefined()
    })

    it('should build the value under a site and its base', () => {
      const value1 = 'https://example.org/tools/'
      const value2 = {
        base: ['tools'],
        url: 'https://example.com/feed?page=2',
      }
      const expected = 'https://example.org/tools/proxy/https://example.com/feed?page=2'
      const site = snapshots.forSite(value1)

      expect(site?.buildUrl('proxy', value2)).toBe(expected)
    })

    it('should rewrite an alias to the main URL with the query left in its order', () => {
      const value = 'http://old.example.com/wayback/2020/https://example.com/feed?b=2&a=1#top'
      const expected = 'https://archive.example.com/web/2020/https://example.com/feed?b=2&a=1#top'

      expect(snapshots.getMainUrl(value)).toBe(expected)
    })

    it('should rewrite an alias the same under strict encoding', () => {
      const value = 'https://old.example.com/wayback/2020/https://example.com/feed?b=2&a=1'
      const expected = 'https://archive.example.com/web/2020/https://example.com/feed?b=2&a=1'

      expect(snapshots.getMainUrl(value, strict)).toBe(expected)
    })

    it('should return a main URL whose query is not sorted as it is', () => {
      const value = 'https://archive.example.com/web/2020/https://example.com/feed?b=2&a=1'

      expect(snapshots.getMainUrl(value)).toBe(value)
    })

    it('should rewrite a main URL under http with the value as written', () => {
      const value = 'http://archive.example.com/web/2020/https://example.com/feed?b=2&a=1#top'
      const expected = 'https://archive.example.com/web/2020/https://example.com/feed?b=2&a=1#top'

      expect(snapshots.getMainUrl(value)).toBe(expected)
    })

    it('should keep %7C in the query behind a reserved value without the pipe escape mark', () => {
      const table = defineTable([{ key: 'path', main: 'https://example.com/p/{+path}' }])
      const value = 'https://example.com/p/a/feed?x=a%7Cb'

      expect(table.getMainUrl(value)).toBe(value)
    })
  })

  describe('with a reserved value in front of fixed text', () => {
    itBoth('should read the segments up to the fixed text as written', () => {
      const value = 'https://example.com/raw/a%20b/c%2Fd/feed.xml?page=2'
      const expected: UrlValues = {
        path: 'a%20b/c%2Fd',
        page: '2',
      }
      const match = files.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the shortest value that lets the whole URL read', () => {
      const value = 'https://example.com/raw/a/feed.xml/b/feed.xml'
      const expected: UrlValues = {
        path: 'a/feed.xml/b',
      }
      const match = files.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should stop at fixed text inside a segment', () => {
      const value = 'https://files.example.com/docs/caf%C3%A9.v2.pdf'
      const expected: UrlValues = {
        path: 'docs/caf%C3%A9',
        extension: 'v2.pdf',
      }
      const match = files.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read two values around fixed text, the first as the shortest', () => {
      const value = 'https://pair.example.com/a/b/-/c/-/d'
      const expected: UrlValues = {
        left: 'a/b',
        right: 'c/-/d',
      }
      const match = files.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read the rest of the URL behind fixed text inside a segment', () => {
      const value = 'https://link.example.com/go/url:https://example.org/a?b=1#c'
      const expected: UrlValues = {
        url: 'https://example.org/a?b=1#c',
      }
      const match = files.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read the value behind fixed text written with an escape', () => {
      const value = 'https://link.example.com/go/url%3Ahttps://example.org/a?b=1'
      const expected: UrlValues = {
        url: 'https://example.org/a?b=1',
      }
      const match = files.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should leave the query to a template that writes one', () => {
      const value = 'https://keyed.example.com/a/b/get?key=1'
      const expected: UrlValues = {
        path: 'a/b',
        key: '1',
      }
      const match = files.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a match that ends inside an escape as written', () => {
      const value = 'https://cut.example.com/a%2Fb'

      expect(files.readUrl(value)).toBeUndefined()
    })

    itBoth('should rewrite an alias to a main URL that has no place for the value', () => {
      const value = 'https://go.example.com/https://example.org/feed?page=2#top'
      const expected = 'https://home.example.com/start'

      expect(files.getMainUrl(value)).toBe(expected)
    })

    it('should return undefined for a URL without the fixed text', () => {
      const value = 'https://example.com/raw/a/b/feed.json'

      expect(files.readUrl(value)).toBeUndefined()
    })

    it('should read a value beside another one in a path of 1,000 characters', () => {
      const value = `https://files.example.com/${'a'.repeat(995)}.pdf`
      const expected = 'file'
      const match = files.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a value beside another one in a path over 1,000 characters', () => {
      const value = `https://files.example.com/${'a'.repeat(996)}.pdf`

      expect(files.readUrl(value)).toBeUndefined()
    })

    it('should read 100 kB of a crafted path of a value beside another one', () => {
      const value = `https://files.example.com/a/${'a.'.repeat(50000)}/`

      expect(files.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for two values in a path past the length limit', () => {
      const value = `https://pair.example.com/${'a/'.repeat(600)}-/b`

      expect(files.readUrl(value)).toBeUndefined()
    })

    itBoth('should build the value in front of the fixed text', () => {
      const value = {
        path: 'a%20b/c%2Fd',
        page: '2',
      }
      const expected = 'https://example.com/raw/a%20b/c%2Fd/feed.xml?page=2'

      expect(files.buildUrl('raw', value)).toBe(expected)
    })

    it('should build a value beside another one in its segment', () => {
      const value = {
        path: 'docs/caf%C3%A9',
        extension: 'pdf',
      }
      const expected = 'https://files.example.com/docs/caf%C3%A9.pdf'

      expect(files.buildUrl('file', value)).toBe(expected)
    })

    itBoth('should build a value whose question mark starts the query', () => {
      const value = {
        path: 'a?b',
      }
      const expected = 'https://example.com/raw/a?b/feed.xml'

      expect(files.buildUrl('raw', value)).toBe(expected)
    })

    it('should build a value whose hash starts the fragment', () => {
      const value = {
        path: 'a#b',
      }
      const expected = 'https://example.com/raw/a#b/feed.xml'

      expect(files.buildUrl('raw', value)).toBe(expected)
    })

    it('should build a value with a dot segment', () => {
      const value = {
        path: 'a/../b',
      }
      const expected = 'https://example.com/raw/a/../b/feed.xml'

      expect(files.buildUrl('raw', value)).toBe(expected)
    })

    it('should rewrite an alias to the main URL with the value as written', () => {
      const value = 'http://old.example.com/a%20b/c/rss?utm_source=feed#top'
      const expected = 'https://example.com/raw/a%20b/c/feed.xml#top'

      expect(files.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with a list in front of a reserved value', () => {
    it('should read one list segment where the value behind it passes its check', () => {
      const value = 'https://cdn.example.com/w=100/https://example.org/a.jpg?v=1'
      const expected: ReadValues<typeof images> = {
        options: ['w=100'],
        source: 'https://example.org/a.jpg?v=1',
      }
      const match = images.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read more list segments until the value behind them passes its check', () => {
      const value = 'https://cdn.example.com/w=100/h=50/fit/https://example.org/a/b.jpg#top'
      const expected: ReadValues<typeof images> = {
        options: ['w=100', 'h=50', 'fit'],
        source: 'https://example.org/a/b.jpg#top',
      }
      const match = images.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read raw values where the check of the value behind the list splits them', () => {
      const value = 'https://cdn.example.com/w=100/h=50/fit/https://example.org/a/b.jpg'
      const expected: UrlRawValues = {
        options: ['w=100', 'h=50', 'fit'],
        source: 'https://example.org/a/b.jpg',
      }
      const rawValues = images.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should read the fewest list segments of two splits that pass, with no check of the list', () => {
      const value = 'https://cdn.example.com/w=1/https://example.org/https://example.net/a'
      const expected: ReadValues<typeof images> = {
        options: ['w=1'],
        source: 'https://example.org/https://example.net/a',
      }
      const match = images.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read every segment a checked list takes, given as a function', () => {
      const value = 'https://cdn.example.com/w=100/h=50/example.org/a.jpg'
      const expected: ReadValues<typeof sizedImages> = {
        options: ['w=100', 'h=50'],
        source: 'example.org/a.jpg',
      }
      const match = sizedImages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should leave one segment to the value behind a list that takes every one', () => {
      const value = 'https://cdn.example.com/w=100/h=50/q=80'
      const expected: ReadValues<typeof sizedImages> = {
        options: ['w=100', 'h=50'],
        source: 'q=80',
      }
      const match = sizedImages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the most list segments where both values pass their checks', () => {
      const value = 'https://cdn.example.com/w=100/h=50/https://example.org/a.jpg'
      const expected: ReadValues<typeof checkedImages> = {
        options: ['w=100', 'h=50'],
        source: 'https://example.org/a.jpg',
      }
      const match = checkedImages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined where the list passes and the value behind it never does', () => {
      const value = 'https://cdn.example.com/w=100/h=50/example.org/a.jpg'

      expect(checkedImages.readUrl(value)).toBeUndefined()
    })

    it('should keep an empty segment behind a checked list in the value behind it', () => {
      const value = 'https://cdn.example.com/w=100//q=80'
      const expected: ReadValues<typeof sizedImages> = {
        options: ['w=100'],
        source: '/q=80',
      }
      const match = sizedImages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined where only a list holding an empty segment lets the value pass', () => {
      const value = 'https://cdn.example.com/w=1//https://example.org/a.jpg'

      expect(images.readUrl(value)).toBeUndefined()
    })

    it('should read the split behind a base on any host', () => {
      const value = 'https://example.org/tools/cdn/w=1/q=2/https://example.net/a'
      const expected: ReadValues<typeof images> = {
        options: ['w=1', 'q=2'],
        source: 'https://example.net/a',
        scheme: 'https',
        host: 'example.org',
        base: ['tools'],
      }
      const match = images.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined where no split passes the checks', () => {
      const value = 'https://cdn.example.com/w=100/h=50/example.org/a.jpg'

      expect(images.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a value with no list segment in front of it', () => {
      const value = 'https://cdn.example.com/https://example.org/a.jpg'

      expect(images.readUrl(value)).toBeUndefined()
    })

    it('should build the list in front of the value', () => {
      const value = {
        options: ['w=100', 'h=50'],
        source: 'https://example.org/a.jpg?v=1',
      }
      const expected = 'https://cdn.example.com/w=100/h=50/https://example.org/a.jpg?v=1'

      expect(images.buildUrl('image', value)).toBe(expected)
    })

    it('should rewrite an alias to the main URL with the split it read', () => {
      const value = 'https://old.example.com/img/w=100/h=50/https://example.org/a.jpg?b=2&a=1'
      const expected = 'https://cdn.example.com/w=100/h=50/https://example.org/a.jpg?b=2&a=1'

      expect(images.getMainUrl(value)).toBe(expected)
    })

    it('should throw for a list and a value behind it with a check on neither', () => {
      const value = [{ key: 'image', main: 'https://cdn.example.com{/options*}/{+source}' }]
      const throwing = () => defineTable(value)

      expect(throwing).toThrow(
        'The image row writes options in front of source with a check on neither, so the two are split by a guess',
      )
    })

    it('should read a list and a value behind it of 1,000 characters 50 times', () => {
      const value = `https://cdn.example.com${'/w=1'.repeat(249)}`

      for (let index = 0; index < 50; index++) {
        expect(images.readUrl(value)).toBeUndefined()
      }
    })

    it('should read the most list segments a checked list takes in front of fixed text', () => {
      const table = defineTable([
        {
          key: 'image',
          main: 'https://cdn.example.com{/options*}/{+source}/original',
          checks: { options: optionsRegex },
        },
      ])
      const value = 'https://cdn.example.com/w=100/h=50/photos/a.jpg/original'
      const expected: ReadValues<typeof table> = {
        options: ['w=100', 'h=50'],
        source: 'photos/a.jpg',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read one list segment where an unchecked list and a checked value split two ways', () => {
      const table = defineTable([
        {
          key: 'image',
          main: 'https://cdn.example.com{/options*}/{+source}',
          checks: { source: segmentsRegex },
        },
      ])
      const value = 'https://cdn.example.com/w=1/photos/a.jpg'
      const expected: ReadValues<typeof table> = { options: ['w=1'], source: 'photos/a.jpg' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the raw values at the split the values take', () => {
      const value = 'https://cdn.example.com/w=1/https://example.org/https://example.net/a'
      const expected = {
        options: ['w=1'],
        source: 'https://example.org/https://example.net/a',
      }
      const rawValues = images.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should return undefined for a path over 1,000 characters', () => {
      const value = `https://cdn.example.com/w=1/https://example.org/${'a'.repeat(1000)}`

      expect(images.readUrl(value)).toBeUndefined()
    })
  })

  describe('with an alias whose main URL names a parameter the alias does not', () => {
    itBoth('should rewrite the alias keeping an optional parameter of the main URL', () => {
      const value = 'https://old.example.com/alice/feed?page=3'
      const expected = 'https://example.com/@alice/feed.xml?page=3'

      expect(keptAliases.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite the alias keeping only the parameters the main URL names', () => {
      const value = 'https://old.example.com/alice/feed?page=3&utm_source=newsletter'
      const expected = 'https://example.com/@alice/feed.xml?page=3'

      expect(keptAliases.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite the alias keeping a parameter behind the fixed query', () => {
      const value = 'https://old.example.com/comments?page=3'
      const expected = 'https://example.com/comments?alt=rss&page=3'

      expect(keptAliases.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite the alias keeping its query as the passed query', () => {
      const value = 'https://old.example.com/search?tag=news'
      const expected = 'https://example.com/search?tag=news'

      expect(keptAliases.getMainUrl(value)).toBe(expected)
    })

    itBoth('should rewrite no alias whose values leave a value of the main URL empty', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://example.com/feed/{id}?format={format}',
          aliases: ['https://example.com/feed/{id}'],
        },
      ])
      const value = 'https://example.com/feed/1'

      expect(table.getMainUrl(value)).toBeUndefined()
    })
  })

  describe('with a host outside ASCII', () => {
    it('should read a URL on the host of a template as a parser spells it', () => {
      const value = 'https://xn--bcher-kva.example/42'
      const expected = 'book'
      const match = unicodeHosts.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL on the host of a template as written', () => {
      const value = 'https://bücher.example/42'
      const expected = 'book'
      const match = unicodeHosts.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should build a URL on the host of a template in punycode', () => {
      const value = { id: '42' }
      const expected = 'https://xn--bcher-kva.example/42'

      expect(unicodeHosts.buildUrl('book', value)).toBe(expected)
    })

    it('should read a URL on an exact host', () => {
      const value = 'https://läden.example/shop/42'
      const expected: ReadValues<typeof unicodeHosts> = {
        host: 'xn--lden-loa.example',
        id: '42',
      }
      const match = unicodeHosts.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL on a host under a subdomain entry', () => {
      const value = 'https://shop.märkte.example/shop/42'
      const expected: ReadValues<typeof unicodeHosts> = {
        host: 'shop.xn--mrkte-gra.example',
        id: '42',
      }
      const match = unicodeHosts.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL on a tenant domain', () => {
      const value = 'https://alice.blogs.bücher.example/feed'
      const expected: ReadValues<typeof unicodeHosts> = {
        blog: 'alice',
        domain: 'blogs.xn--bcher-kva.example',
      }
      const match = unicodeHosts.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should build a URL on a host value as written in punycode', () => {
      const value = {
        host: 'läden.example',
        id: '42',
      }
      const expected = 'https://xn--lden-loa.example/shop/42'

      expect(unicodeHosts.buildUrl('shop', value)).toBe(expected)
    })

    it('should read a host row under any host beside a fixed host outside ASCII', () => {
      const value = 'https://example.org/shop/42'
      const expected = 'shop'
      const table = defineTable([
        { key: 'book', main: 'https://bücher.example/feed/{id}' },
        { key: 'shop', main: 'https://{host}/shop/{id}' },
      ])
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL on the host of a template written in capitals as exact', () => {
      const value = 'https://books.example.com/42'
      const match = capitalHosts.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })
  })

  describe('with subdomain hosts', () => {
    it('should read a URL on the domain itself', () => {
      const value = 'https://example.com/embed/42'
      const expected: ReadValues<typeof subdomainPlayers> = {
        host: 'example.com',
        id: '42',
      }
      const match = subdomainPlayers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL on a host one label under the domain', () => {
      const value = 'https://www.example.com/embed/42'
      const expected: ReadValues<typeof subdomainPlayers> = {
        host: 'www.example.com',
        id: '42',
      }
      const match = subdomainPlayers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL on a host several labels under the domain', () => {
      const value = 'https://player.eu.example.com/embed/42'
      const expected: ReadValues<typeof subdomainPlayers> = {
        host: 'player.eu.example.com',
        id: '42',
      }
      const match = subdomainPlayers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host in any letter case, with its port', () => {
      const value = 'https://Player.Example.com:8080/feed'
      const expected: ReadValues<typeof subdomainPlayers> = {
        host: 'player.example.com:8080',
        scheme: 'https',
      }
      const match = subdomainPlayers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host under a domain a pattern takes', () => {
      const value = 'https://player.example.de/embed/42'
      const expected: ReadValues<typeof subdomainPlayers> = {
        host: 'player.example.de',
        id: '42',
      }
      const match = subdomainPlayers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host under a domain a function takes', () => {
      const value = 'https://player.example.org/embed/42'
      const expected: ReadValues<typeof subdomainPlayers> = {
        host: 'player.example.org',
        id: '42',
      }
      const match = subdomainPlayers.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a host that only ends in the letters of the domain', () => {
      const value = 'https://notexample.com/embed/42'

      expect(subdomainPlayers.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a host that holds the domain in front of another', () => {
      const value = 'https://example.com.example.net/embed/42'

      expect(subdomainPlayers.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a host under a domain the function refuses', () => {
      const value = 'https://player.example.net/embed/42'

      expect(subdomainPlayers.readUrl(value)).toBeUndefined()
    })

    it('should build a URL on a host under the domain', () => {
      const value1 = 'https://player.eu.example.com/watch'
      const value2 = {
        id: '42',
      }
      const expected = 'https://player.eu.example.com/embed/42'
      const site = subdomainPlayers.forSite(value1)

      expect(site?.buildUrl('embed', value2)).toBe(expected)
    })

    it('should rewrite a URL under http on a host under the domain', () => {
      const value = 'http://player.eu.example.com/embed/42'
      const expected = 'https://player.eu.example.com/embed/42'

      expect(subdomainPlayers.getMainUrl(value)).toBe(expected)
    })
  })

  describe('with a fragment', () => {
    it('should read the values of a fragment with fixed text, decoded', () => {
      const value = 'https://app.example.com/view#!/home/Sales%20Q1/Sheet1'
      const expected: UrlValues = {
        book: 'Sales Q1',
        sheet: 'Sheet1',
      }
      const match = apps.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL whose fragment is written as the row writes it as exact', () => {
      const value = 'https://app.example.com/view#!/home/Sales%20Q1/Sheet1'
      const match = apps.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should read fixed text of a fragment in another case by the row without the fragment', () => {
      const value = 'https://app.example.com/view#!/HOME/Sales/Sheet1'
      const expected = 'home'
      const match = apps.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a value the fragment repeats in another spelling as not exact', () => {
      const table = defineTable([{ key: 'user', main: 'https://example.com/{user}#{user}' }])
      const value = 'https://example.com/Al%69ce#Alice'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should read a URL without a fragment as the row that writes none', () => {
      const value = 'https://app.example.com/view'
      const expected = 'home'
      const match = apps.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL with a fragment no row writes as the row that writes none', () => {
      const value = 'https://app.example.com/view#about'
      const expected = 'home'
      const match = apps.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a reserved value at the end of a fragment as written', () => {
      const value = 'https://reader.example.com/i/#subscription/feed/https://example.org/a%20b?v=1'
      const expected: UrlValues = {
        target: 'https://example.org/a%20b?v=1',
      }
      const match = apps.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read the whole fragment as written, its slashes kept', () => {
      const value = 'https://docs.example.com/setup#install/mac%20os'
      const expected: UrlValues = {
        page: 'setup',
        section: 'install/mac%20os',
      }
      const match = apps.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a fragment behind a query', () => {
      const value = 'https://video.example.com/watch?v=abc#t=42'
      const expected: UrlValues = {
        id: 'abc',
        time: '42',
      }
      const match = apps.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read two reserved values of a fragment, the first as the shortest', () => {
      const value = 'https://pair.example.com/#a/b/-/c/-/d'
      const expected: UrlValues = {
        left: 'a/b',
        right: 'c/-/d',
      }
      const match = apps.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read one value of a name a fragment holds twice', () => {
      const value = 'https://twice.example.com/#first/first'
      const expected: UrlValues = {
        name: 'first',
      }
      const match = apps.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a name a fragment holds under two values', () => {
      const value = 'https://twice.example.com/#first/second'

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a fragment match that ends inside an escape as written', () => {
      const value = 'https://cut.example.com/#a%2Fb'

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a URL without the fragment its only row writes', () => {
      const value = 'https://docs.example.com/setup'

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a fragment that lacks a value', () => {
      const value = 'https://video.example.com/watch?v=abc#t='

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should build a fragment with each value encoded as a path segment', () => {
      const value = {
        book: 'Sales Q1',
        sheet: 'a/b',
      }
      const expected = 'https://app.example.com/view#!/home/Sales%20Q1/a%2Fb'

      expect(apps.buildUrl('sheet', value)).toBe(expected)
    })

    it('should escape a backtick in a fragment value as a parser does', () => {
      const value = {
        book: 'a`b^c',
        sheet: 'Sheet1',
      }
      const expected = 'https://app.example.com/view#!/home/a%60b^c/Sheet1'

      expect(apps.buildUrl('sheet', value)).toBe(expected)
    })

    it('should build a fragment strictly', () => {
      const value = {
        book: "it's",
        sheet: 'Sheet1',
      }
      const expected = 'https://app.example.com/view#!/home/it%27s/Sheet1'

      expect(apps.buildUrl('sheet', value, strict)).toBe(expected)
    })

    it('should build the whole fragment with its reserved characters kept', () => {
      const value = {
        page: 'setup',
        section: 'install/mac%20os?step=2',
      }
      const expected = 'https://docs.example.com/setup#install/mac%20os?step=2'

      expect(apps.buildUrl('guide', value)).toBe(expected)
    })

    it('should build a fragment behind a query', () => {
      const value = {
        id: 'abc',
        time: '42',
      }
      const expected = 'https://video.example.com/watch?v=abc#t=42'

      expect(apps.buildUrl('clip', value)).toBe(expected)
    })

    it('should return undefined for a build without a value of the fragment', () => {
      const value = {
        page: 'setup',
      }

      expect(apps.buildUrl('guide', value)).toBeUndefined()
    })

    it('should rewrite an alias to a main URL that writes the values in its fragment', () => {
      const value = 'http://old.example.com/view/Sales%20Q1/Sheet1#top'
      const expected = 'https://app.example.com/view#!/home/Sales%20Q1/Sheet1'

      expect(apps.getMainUrl(value)).toBe(expected)
    })

    it('should rewrite a main URL under http with its fragment as written', () => {
      const value = 'http://app.example.com/view#!/home/Sales%20Q1/Sheet1'
      const expected = 'https://app.example.com/view#!/home/Sales%20Q1/Sheet1'

      expect(apps.getMainUrl(value)).toBe(expected)
    })

    it('should rewrite to a main URL with its fragment built strictly', () => {
      const value = "https://old.example.com/view/it's/Sheet1"
      const expected = 'https://app.example.com/view#!/home/it%27s/Sheet1'

      expect(apps.getMainUrl(value, strict)).toBe(expected)
    })

    it('should return a main URL that writes its values in its fragment as it is', () => {
      const value = 'https://app.example.com/view#!/home/Sales/Sheet1'

      expect(apps.getMainUrl(value)).toBe(value)
    })

    it('should read a fragment of values 1,000 characters long', () => {
      const value = `https://boards.example.com/#${'a'.repeat(988)}-alice-2.xml`
      const expected = 'board'
      const match = apps.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a fragment of values over 1,000 characters', () => {
      const value = `https://boards.example.com/#${'a'.repeat(989)}-alice-2.xml`

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should read a reserved value beside another one in a fragment of 1,000 characters', () => {
      const value = `https://notes.example.com/#${'a'.repeat(996)}.xml`
      const expected = 'note'
      const match = apps.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a reserved value beside another one in a fragment over 1,000 characters', () => {
      const value = `https://notes.example.com/#${'a'.repeat(997)}.xml`

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should refuse 1 MB of a crafted fragment that lacks its fixed ending', () => {
      const value = `https://entries.example.com/#${'a-'.repeat(499)}/${'a/'.repeat(500000)}`

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should read 200 kB of a crafted fragment of a reserved value beside another one', () => {
      const value = `https://notes.example.com/#${'a.'.repeat(100000)}/`

      expect(apps.readUrl(value)).toBeUndefined()
    })

    it('should read a reserved value past 1,000 characters behind fixed text of its name', () => {
      const table = defineTable([{ key: 'share', main: 'https://example.com/share#to{+to}' }])
      const value = `https://example.com/share#to${'a'.repeat(1100)}`
      const expected: ReadValues<typeof table> = { to: 'a'.repeat(1100) }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read an escaped slash of a loosely read reserved value as its raw value', () => {
      const table = defineTable([
        { key: 'doc', main: 'https://example.com/app#!/{+folder}/{+file}' },
      ])
      const value = 'https://example.com/app#%21/docs%2Fguides/intro.md'
      const expected = {
        folder: 'docs%2Fguides',
        file: 'intro.md',
      }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })

    it('should read a URL with a fragment by a row that writes one written before a row that takes any', () => {
      const table = defineTable([
        { key: 'section', main: 'https://example.com/posts{#section}' },
        { key: 'page', main: 'https://example.com/posts' },
      ])
      const value = 'https://example.com/posts#top'
      const expected = 'section'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read an escaped ending of a fragment in lowercase hex as exact', () => {
      const table = defineTable([{ key: 'page', main: 'https://example.com/app#{a}-{b}/café' }])
      const value = 'https://example.com/app#1-2/caf%c3%a9'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })
  })

  describe('with an open tail', () => {
    const openMembers = defineTable([
      { key: 'member', main: 'https://example.com/photos/{user}{/tail*}' },
    ])
    const openCaseFree = defineTable(
      [{ key: 'member', main: 'https://example.com/photos/{user}{/tail*}' }],
      { lenient: { textCase: true } },
    )
    const openCheckedName = defineTable(
      [{ key: 'post', main: 'https://example.com/p/{name}-{id}{/tail*}' }],
      { checks: { name: caseFreeLettersRegex, id: digitsRegex } },
    )

    itBoth(
      'should read a query name escaped in front of an open tail where the row writes it plain',
      () => {
        const value = 'https://example.com/blog?%69d=12'
        const expected: ReadValues<typeof table> = { id: '12' }
        const table = defineTable([
          { key: 'blog', main: 'https://example.com/blog{/tail*}?id={id}' },
        ])
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      },
    )

    it('should return no main URL for a URL behind the open tail of a template with no path', () => {
      const value = 'https://example.com/about/team'
      const table = defineTable([{ key: 'site', main: 'https://example.com{/tail*}' }])

      expect(table.getMainUrl(value)).toBeUndefined()
    })

    it('should read a site root under a template with no path as exact', () => {
      const table = defineTable([{ key: 'site', main: 'https://example.com{/tail*}' }])
      const value = 'https://example.com/'
      const match = table.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    itBoth(
      'should read a query name in another case at a site root as lenient under the text case mark',
      () => {
        const table = defineTable([{ key: 'tag', main: 'https://example.com{/tail*}?tag={tag}' }], {
          lenient: { textCase: true },
        })
        const value = 'https://example.com/?Tag=photography'
        const match = table.readUrl(value)

        expect(match?.isLenientMatch).toBe(true)
      },
    )

    itBoth(
      'should read fixed query text in another case at a site root as lenient under the text case mark',
      () => {
        const table = defineTable([{ key: 'feed', main: 'https://example.com{/tail*}?type=rss' }], {
          lenient: { textCase: true },
        })
        const value = 'https://example.com/?TYPE=rss'
        const match = table.readUrl(value)

        expect(match?.isLenientMatch).toBe(true)
      },
    )

    it('should read a flag name in another case at a site root as lenient under the text case mark', () => {
      const table = defineTable(
        [{ key: 'post', main: 'https://example.com{/tail*}?article{id}' }],
        {
          lenient: { textCase: true },
        },
      )
      const value = 'https://example.com/?Article12'
      const match = table.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    it('should not read fixed text in another case behind which a tail follows', () => {
      const value = 'https://example.com/Photos/alice/albums'

      expect(openMembers.readUrl(value)).toBeUndefined()
    })

    it('should not read fixed text in another case with a trailing slash', () => {
      const value = 'https://example.com/Photos/alice/'

      expect(openMembers.readUrl(value)).toBeUndefined()
    })

    it('should read fixed text in another case behind which a tail follows as lenient under the text case mark', () => {
      const value = 'https://example.com/Photos/alice/albums'
      const match = openCaseFree.readUrl(value)

      expect(match?.isLenientMatch).toBe(true)
    })

    itBoth(
      'should not read a fixed query value in another case behind which a tail follows',
      () => {
        const table = defineTable([
          { key: 'topic', main: 'https://example.com/topics/{topic}{/tail*}?format=rss' },
        ])
        const value = 'https://example.com/topics/news/page/2?format=RSS'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    itBoth(
      'should read a fixed query value in another case behind which a tail follows as lenient under the text case mark',
      () => {
        const table = defineTable(
          [{ key: 'topic', main: 'https://example.com/topics/{topic}{/tail*}?format=rss' }],
          { lenient: { textCase: true } },
        )
        const value = 'https://example.com/topics/news/page/2?format=RSS'
        const match = table.readUrl(value)

        expect(match?.isLenientMatch).toBe(true)
      },
    )

    itBoth('should not read a query name in another case behind which a tail follows', () => {
      const table = defineTable([
        { key: 'topic', main: 'https://example.com/topics/{topic}{/tail*}?format=rss' },
      ])
      const value = 'https://example.com/topics/news/page/2?Format=rss'

      expect(table.readUrl(value)).toBeUndefined()
    })

    itBoth(
      'should not read fixed text beside a query value in another case behind which a tail follows',
      () => {
        const table = defineTable([
          { key: 'search', main: 'https://example.com/topics/{topic}{/tail*}?q=by:{user}' },
        ])
        const value = 'https://example.com/topics/news/page/2?q=BY:alice'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    it('should not read a flag name in another case behind which a tail follows', () => {
      const table = defineTable([
        { key: 'topic', main: 'https://example.com/topics/{topic}{/tail*}?xml' },
      ])
      const value = 'https://example.com/topics/news/page/2?XML'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should not read a fragment in another case behind which a tail follows', () => {
      const table = defineTable([
        { key: 'topic', main: 'https://example.com/topics/{topic}{/tail*}#!/feed' },
      ])
      const value = 'https://example.com/topics/news/page/2#!/Feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read a value of any case its check takes behind which a tail follows', () => {
      const value = 'https://example.com/p/Alice-5/comments'
      const expected: ReadValues<typeof openCheckedName> = {
        name: 'Alice',
        id: '5',
      }
      const match = openCheckedName.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL with no segment behind the path without a tail', () => {
      const value = 'https://example.com/acme/app'
      const expected: ReadValues<typeof openPages> = {
        owner: 'acme',
        repo: 'app',
      }
      const match = openPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a doubled slash behind the path as no tail under a check of the tail', () => {
      const table = defineTable([{ key: 'feed', main: 'https://example.com/feed{/tail*}' }], {
        checks: { tail: nonEmptyRegex },
      })
      const value = 'https://example.com/feed//'
      const expected: UrlValues = {}
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a trailing slash behind the path without a tail', () => {
      const value = 'https://example.com/acme/app/'
      const expected: ReadValues<typeof openPages> = {
        owner: 'acme',
        repo: 'app',
      }
      const match = openPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    const lineBreakUrls: Array<string> = [
      'https://example.com/acme/app/a%0Ab',
      'https://example.com/acme/app/a%0Db',
      'https://example.com/acme/app/a%E2%80%A8b',
      'https://example.com/acme/app/a%E2%80%A9b',
    ]

    it.each(lineBreakUrls)('should read a tail that holds a decoded line break in %s', (value) => {
      const expected: ReadValues<typeof openPages> = {
        owner: 'acme',
        repo: 'app',
      }
      const match = openPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should leave the tail out of the values read', () => {
      const value = 'https://example.com/acme/app/issues/12'
      const expected: ReadValues<typeof openPages> = {
        owner: 'acme',
        repo: 'app',
      }
      const match = openPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should check a tail as its segments joined by a slash, without the empty ones', () => {
      const value = 'https://example.com/issues/12//comments//5/'
      const expected = 'issue'
      const match = tailCheckedPages.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a tail its check refuses', () => {
      const value = 'https://example.com/issues/12/history'

      expect(tailCheckedPages.readUrl(value)).toBeUndefined()
    })

    it('should check a tail with its segments decoded', () => {
      const value = 'https://example.com/issues/12/caf%C3%A9'
      const expected = 'issue'
      const match = tailCheckedPages.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL with a query no row names', () => {
      const value = 'https://example.com/acme/app/issues/12?page=2'
      const expected: ReadValues<typeof openPages> = {
        owner: 'acme',
        repo: 'app',
      }
      const match = openPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read slashes alone behind the path without a tail', () => {
      const value = 'https://example.com/acme/app///'
      const expected: ReadValues<typeof openPages> = {
        owner: 'acme',
        repo: 'app',
      }
      const match = openPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a longer last segment as the value and not as a tail', () => {
      const value = 'https://example.com/acme/application'
      const expected: ReadValues<typeof openPages> = {
        owner: 'acme',
        repo: 'application',
      }
      const match = openPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL a row without a tail takes as that row, written before the open one', () => {
      const value = 'https://example.com/acme/app/releases'
      const expected = 'releases'
      const match = openPages.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL two open rows take as the one written first', () => {
      const value = 'https://example.com/acme/app/issues'
      const expected = 'repo'
      const match = openPages.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a value its check takes in front of a tail', () => {
      const value = 'https://example.com/issues/12/comments'
      const expected: ReadValues<typeof checkedOpenPages> = {
        id: '12',
      }
      const match = checkedOpenPages.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a value its check refuses in front of a tail', () => {
      const value = 'https://example.com/issues/alice/comments'

      expect(checkedOpenPages.readUrl(value)).toBeUndefined()
    })

    it('should build the URL without a tail', () => {
      const value = {
        owner: 'acme',
        repo: 'app',
      }
      const expected = 'https://example.com/acme/app'

      expect(openPages.buildUrl('repo', value)).toBe(expected)
    })

    it('should not write a tail given as a value', () => {
      const value = {
        owner: 'acme',
        repo: 'app',
        tail: ['issues', '12'],
      }
      const expected = 'https://example.com/acme/app'

      expect(openPages.buildUrl('repo', value)).toBe(expected)
    })

    it('should write the main URL of a URL without a tail', () => {
      const value = 'http://example.com/acme/app'
      const expected = 'https://example.com/acme/app'

      expect(openPages.getMainUrl(value)).toBe(expected)
    })

    it('should return no main URL for a URL with a tail', () => {
      const value = 'http://example.com/acme/app/issues/12'

      expect(openPages.getMainUrl(value)).toBeUndefined()
    })

    it('should mark a URL without a tail as exact', () => {
      const value = 'https://example.com/acme/app'
      const match = openPages.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should not mark a URL with a tail as exact', () => {
      const value = 'https://example.com/acme/app/issues/12'
      const match = openPages.readUrl(value)

      expect(match?.isExactMatch).toBe(false)
    })

    it('should throw for an open tail in front of another segment', () => {
      const throwing = () => {
        return defineTable([{ key: 'repo', main: 'https://example.com/{owner}{/tail*}/issues' }])
      }

      expect(throwing).toThrow(
        'The template https://example.com/{owner}{/tail*}/issues writes {/tail*}, but base is only {/base*} right behind the host and tail only {/tail*} at the end of the path',
      )
    })

    it('should throw for an open tail in a path with a value of several segments', () => {
      const throwing = () => {
        return defineTable([{ key: 'docs', main: 'https://example.com/docs{/page*}/edit{/tail*}' }])
      }

      expect(throwing).toThrow(
        'The docs row writes {/tail*} in a path with page, which takes several segments, so the two are split by a guess',
      )
    })

    it('should throw for a name written as a list in one row and as one value in another', () => {
      const throwing = () => {
        return defineTable([
          { key: 'events', main: 'https://example.com{/path*}/RSS' },
          { key: 'page', main: 'https://example.com/page/{path}/RSS' },
        ])
      }

      expect(throwing).toThrow(
        'The page row writes path as one value, which another template writes as a list',
      )
    })

    it('should read a path of 20,000 segments', () => {
      const value = `https://example.com${'/segment'.repeat(20000)}`
      const match = openPages.readUrl(value)

      expect(match?.key).toBe('repo')
    })

    it('should read 200 kB of slashes behind the path', () => {
      const value = `https://example.com/acme/app${'/'.repeat(200000)}`
      const match = openPages.readUrl(value)

      expect(match?.key).toBe('repo')
    })

    it('should read a raw value of the query as the URL spells it behind the tail', () => {
      const table = defineTable([
        { key: 'issue', main: 'https://example.com/issues/{id}{/tail*}?q={q}' },
      ])
      const value = 'https://example.com/issues/5/comments?q=a+b'
      const expected: UrlRawValues = { id: '5', q: 'a+b' }
      const match = table.readUrl(value)

      expect(match?.rawValues).toEqual(expected)
    })

    it('should read the raw values of a segment of values in front of the tail', () => {
      const table = defineTable([
        { key: 'feed', main: 'https://example.com/{lang}-{region}/feed{/tail*}' },
      ])
      const value = 'https://example.com/fran%C3%A7ais-ca/feed/x'
      const expected = {
        lang: 'fran%C3%A7ais',
        region: 'ca',
      }
      const rawValues = table.readUrl(value)?.rawValues

      expect(rawValues).toEqual(expected)
    })
  })

  describe('with a base given', () => {
    const communityBase: UrlReadOptions = { base: '/community' }

    it('should read the scheme and host under the names the row gives them', () => {
      const table = defineTable([{ key: 'feed', main: '{proto}://{site}/feed' }])
      const value = 'https://example.org/feed'
      const options: UrlReadOptions = { base: [] }
      const match = table.readUrl(value, options)
      const values = match?.values
      const expected: typeof values = {
        proto: 'https',
        site: 'example.org',
      }

      expect(values).toEqual(expected)
    })

    itBoth('should read a URL under a base with no base path', () => {
      const value = 'https://example.org/viewtopic.php?t=5'
      const options = { base: [] }
      const expected: BoardMatch = {
        key: 'topic',
        values: {
          topicId: '5',
          scheme: 'https',
          host: 'example.org',
        },
        rawValues: { host: 'example.org', scheme: 'https', topicId: '5' },
        row: {
          key: 'topic',
          main: '{scheme}://{host}{/base*}/viewtopic.php?t={topicId}',
          aliases: ['{scheme}://{host}{/base*}/topic/{topicId}'],
        },
        isAliasMatch: false,
        isExactMatch: false,
        isLenientMatch: false,
      }

      expect(boards.readUrl(value, options)).toEqual(expected)
    })

    it('should read a URL under a base with a base path', () => {
      const value = 'https://example.org/community/explore'
      const expected: ReadValues<typeof boards> = {
        scheme: 'https',
        host: 'example.org',
        base: ['community'],
      }
      const match = boards.readUrl(value, communityBase)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a base behind a doubled slash', () => {
      const value = 'https://example.org//community/explore'

      expect(boards.readUrl(value, communityBase)).toBeUndefined()
    })

    it('should return undefined for a doubled slash behind the base in front of a value', () => {
      const value = 'https://example.org/community//alice/bob'

      expect(boards.readUrl(value, communityBase)).toBeUndefined()
    })

    itBoth('should read a query value under a base', () => {
      const value = 'https://example.org/community/viewtopic.php?t=5'
      const expected: ReadValues<typeof boards> = {
        topicId: '5',
        scheme: 'https',
        host: 'example.org',
        base: ['community'],
      }
      const match = boards.readUrl(value, communityBase)

      expect(match?.values).toEqual(expected)
    })

    it('should read an open tail under a base', () => {
      const value = 'https://example.org/community/tag/news/2024'
      const expected: ReadValues<typeof boards> = {
        scheme: 'https',
        host: 'example.org',
        base: ['community'],
      }
      const match = boards.readUrl(value, communityBase)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional query name under a base', () => {
      const table = defineTable([
        { key: 'image', main: '{scheme}://{host}{/base*}/_next/image{?url}' },
      ])
      const value = 'https://example.org/blog/_next/image?url=photo.jpg'
      const options = { base: '/blog' }
      const expected: ReadValues<typeof table> = {
        url: 'photo.jpg',
        scheme: 'https',
        host: 'example.org',
        base: ['blog'],
      }
      const match = table.readUrl(value, options)

      expect(match?.values).toEqual(expected)
    })

    it('should mark a URL an alias reads under a base as an alias', () => {
      const value = 'https://example.org/community/topic/5'
      const match = boards.readUrl(value, communityBase)

      expect(match?.isAliasMatch).toBe(true)
    })

    it('should mark a root alias of a row whose main URL names a host as an alias', () => {
      const value = 'https://example.org/community/board/news'
      const match = mixedBoards.readUrl(value, communityBase)

      expect(match?.isAliasMatch).toBe(true)
    })

    it('should read a base in another letter case than the URL has', () => {
      const value = 'https://example.org/Community/explore'
      const expected: ReadValues<typeof boards> = {
        scheme: 'https',
        host: 'example.org',
        base: ['Community'],
      }
      const match = boards.readUrl(value, communityBase)

      expect(match?.values).toEqual(expected)
    })

    it('should read a base written with an escape', () => {
      const value = 'https://example.org/~alice/explore'
      const options = { base: '/%7Ealice' }
      const expected: ReadValues<typeof boards> = {
        scheme: 'https',
        host: 'example.org',
        base: ['~alice'],
      }
      const match = boards.readUrl(value, options)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should build a URL under the root from the values read', () => {
      const value = 'https://example.org/community/topic/5'
      const expected = 'https://example.org/community/viewtopic.php?t=5'
      const match = boards.readUrl(value, communityBase)
      const topicUrl = boards.forSite(value)?.buildUrl('topic', match?.values)

      expect(topicUrl).toBe(expected)
    })

    it('should return undefined for a URL under another base path', () => {
      const value = 'https://example.org/forum/explore'

      expect(boards.readUrl(value, communityBase)).toBeUndefined()
    })

    it('should return undefined for a base path that only starts a longer segment', () => {
      const value = 'https://example.org/forums/explore'
      const options = { base: '/forum' }

      expect(boards.readUrl(value, options)).toBeUndefined()
    })

    itBoth('should return undefined for a base segment that differs by a space', () => {
      const value = 'https://example.org/community%20/viewtopic.php?t=5'

      expect(boards.readUrl(value, communityBase)).toBeUndefined()
    })

    itBoth('should return undefined for a value its check refuses under a base', () => {
      const value = 'https://example.org/community/viewtopic.php?t=latest'

      expect(boards.readUrl(value, communityBase)).toBeUndefined()
    })

    itBoth('should read under the base given and not under the one the URL shows', () => {
      const value = 'https://example.org/community/viewtopic.php?t=5'
      const options = {
        base: [],
        isAnyHost: true,
      }

      expect(topicBoards.readUrl(value, options)).toBeUndefined()
    })

    it('should not read a row on a fixed host under a base', () => {
      const value = 'https://example.com/boards/news'
      const options = { base: [] }

      expect(mixedBoards.readUrl(value, options)).toBeUndefined()
    })

    it('should read a URL on a host the table does not list', () => {
      const value = 'https://example.org/blog/feed.xml'
      const options = { base: '/blog' }
      const expected: ReadValues<typeof rooted> = {
        scheme: 'https',
        host: 'example.org',
        base: ['blog'],
      }
      const match = rooted.readUrl(value, options)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL on a host the table lists without the host as a value', () => {
      const value = 'https://alice.example.net/blog/feed.xml'
      const options = { base: '/blog' }
      const expected: ReadValues<typeof rooted> = {
        scheme: 'https',
        host: 'alice.example.net',
        base: ['blog'],
      }
      const match = rooted.readUrl(value, options)

      expect(match?.values).toEqual(expected)
    })

    it('should read a list behind a base on a host of the table', () => {
      const table = defineTable([{ key: 'tags', main: 'https://{host}{/base*}/tags{/tags*}' }], {
        hosts: { exact: ['example.com'] },
      })
      const value = 'https://example.com/tags/a/b'
      const expected: ReadValues<typeof table> = { host: 'example.com', tags: ['a', 'b'] }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should return undefined for a base given with SS for the ß the URL writes', () => {
      const table = defineTable([
        { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php{?t}' },
      ])
      const value = 'https://example.org/Stra%C3%9Fe/viewtopic.php?t=5'
      const options: UrlReadOptions = { base: '/STRASSE' }

      expect(table.readUrl(value, options)).toBeUndefined()
    })
  })

  describe('with a base the URL shows', () => {
    it('should read no scheme for a row that writes a fixed one', () => {
      const table = defineTable([{ key: 'feed', main: 'https://{host}/feed' }])
      const value = 'https://example.org/feed'
      const match = table.readUrl(value, anyHostOptions)
      const values = match?.values
      const expected: typeof values = { host: 'example.org' }

      expect(values).toEqual(expected)
    })

    itBoth('should return undefined for a URL that is not http', () => {
      const value = 'ftp://example.org/viewtopic.php?t=5'

      expect(boards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should return undefined for a base behind a doubled slash', () => {
      const value = 'https://example.org//community/explore'

      expect(boards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should return undefined for a base that holds an empty segment', () => {
      const value = 'https://example.org/community//forum/explore'

      expect(boards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should return undefined for a doubled slash behind the base in front of fixed text', () => {
      const value = 'https://example.org/community//explore'

      expect(boards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should keep the scheme and host of a URL while a check reads another table', () => {
      const profiles = defineTable([{ key: 'profile', main: '{scheme}://{host}/@{user}' }])
      const isProfile = (user: string): boolean => {
        return profiles.readUrl(`https://example.net/${user}`, anyHostOptions) !== undefined
      }
      const table = defineTable(
        [
          { key: 'mention', main: '{scheme}://{host}/{user}', checks: { user: isProfile } },
          { key: 'page', main: '{scheme}://{host}/{slug}' },
        ],
        { isFallThrough: true },
      )
      const value = 'https://example.org/about'
      const expected: ReadValues<typeof table> = {
        slug: 'about',
        scheme: 'https',
        host: 'example.org',
      }
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should read a row without a base only at the top of the host', () => {
      const table = defineTable([{ key: 'profile', main: '{scheme}://{host}/@{user}' }])
      const value1 = 'https://example.org/@alice'
      const value2 = 'https://example.org/social/@alice'
      const expected = 'profile'
      const topMatch = table.readUrl(value1, anyHostOptions)

      expect(topMatch?.key).toBe(expected)
      expect(table.readUrl(value2, anyHostOptions)).toBeUndefined()
    })

    itBoth('should find a base with no base path', () => {
      const value = 'https://example.org/viewtopic.php?t=5'
      const expected: BoardMatch = {
        key: 'topic',
        values: {
          topicId: '5',
          scheme: 'https',
          host: 'example.org',
        },
        rawValues: { host: 'example.org', scheme: 'https', topicId: '5' },
        row: {
          key: 'topic',
          main: '{scheme}://{host}{/base*}/viewtopic.php?t={topicId}',
          aliases: ['{scheme}://{host}{/base*}/topic/{topicId}'],
        },
        isAliasMatch: false,
        isExactMatch: false,
        isLenientMatch: false,
      }

      expect(boards.readUrl(value, anyHostOptions)).toEqual(expected)
    })

    itBoth('should find a base with one segment of base path', () => {
      const value = 'https://example.org/community/viewtopic.php?t=5'
      const expected: ReadValues<typeof boards> = {
        topicId: '5',
        scheme: 'https',
        host: 'example.org',
        base: ['community'],
      }
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should find a base with two segments of base path', () => {
      const value = 'https://example.org/sites/community/viewtopic.php?t=5'
      const expected: ReadValues<typeof boards> = {
        topicId: '5',
        scheme: 'https',
        host: 'example.org',
        base: ['sites', 'community'],
      }
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should find a base with eight segments of base path', () => {
      const value = 'https://example.org/a/b/c/d/e/f/g/h/viewtopic.php?t=5'
      const expected: ReadValues<typeof topicBoards> = {
        topicId: '5',
        scheme: 'https',
        host: 'example.org',
        base: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
      }
      const match = topicBoards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should return undefined for a base of nine segments', () => {
      const value = 'https://example.org/a/b/c/d/e/f/g/h/i/viewtopic.php?t=5'

      expect(topicBoards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    itBoth('should find a base with a port', () => {
      const value = 'https://example.org:8080/community/viewtopic.php?t=5'
      const expected: ReadValues<typeof boards> = {
        topicId: '5',
        scheme: 'https',
        host: 'example.org:8080',
        base: ['community'],
      }
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should return a base path with an escape as the URL writes it', () => {
      const value = 'https://example.org/%7Ealice/viewtopic.php?t=5'
      const expected: ReadValues<typeof boards> = {
        topicId: '5',
        scheme: 'https',
        host: 'example.org',
        base: ['~alice'],
      }
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should take the shortest base a row reads the URL under', () => {
      const value = 'https://example.org/tag/tag/news'
      const expected: ReadValues<typeof boards> = {
        scheme: 'https',
        host: 'example.org',
      }
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should read an open tail under the base it finds', () => {
      const value = 'https://example.org/community/tag/news/2024'
      const expected: ReadValues<typeof boards> = {
        scheme: 'https',
        host: 'example.org',
        base: ['community'],
      }
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should read a row with fixed text under a longer root before a row of values alone', () => {
      const value = 'https://example.org/git/explore'
      const expected = 'explore'
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.key).toBe(expected)
    })

    itBoth(
      'should read a row with fixed text under a longer root written before a row of an open tail alone',
      () => {
        const value = 'https://example.org/community/viewtopic.php?t=5'
        const expected = 'topic'
        const match = openBoards.readUrl(value, anyHostOptions)

        expect(match?.key).toBe(expected)
      },
    )

    it('should read a row of values alone where no row with fixed text reads the URL', () => {
      const value = 'https://example.org/staff/alice'
      const expected: ReadValues<typeof boards> = {
        group: 'staff',
        member: 'alice',
        scheme: 'https',
        host: 'example.org',
      }
      const match = boards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    it('should read a row of an open tail alone at the origin', () => {
      const value = 'https://example.org/community/about'
      const expected: ReadValues<typeof openBoards> = {
        scheme: 'https',
        host: 'example.org',
      }
      const match = openBoards.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional query name', () => {
      const table = defineTable([
        { key: 'image', main: '{scheme}://{host}{/base*}/_next/image{?url}' },
      ])
      const value = 'https://example.org/_next/image?url=photo.jpg'
      const expected: ReadValues<typeof table> = {
        url: 'photo.jpg',
        scheme: 'https',
        host: 'example.org',
      }
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional query name behind a fixed query', () => {
      const table = defineTable([
        { key: 'search', main: '{scheme}://{host}{/base*}/feed?type=rss{&q}' },
      ])
      const value = 'https://example.org/feed?type=rss&q=news'
      const expected: ReadValues<typeof table> = {
        q: 'news',
        scheme: 'https',
        host: 'example.org',
      }
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional query name behind an open tail', () => {
      const table = defineTable([
        { key: 'tag', main: '{scheme}://{host}{/base*}/tag{/tail*}{?page}' },
      ])
      const value = 'https://example.org/tag/news/2024?page=2'
      const expected: ReadValues<typeof table> = {
        page: '2',
        scheme: 'https',
        host: 'example.org',
      }
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should read an optional query name of an alias', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: '{scheme}://{host}{/base*}/feed{?category}',
          aliases: ['{scheme}://{host}{/base*}/rss{?category}'],
        },
      ])
      const value = 'https://example.org/rss?category=news'
      const expected: ReadValues<typeof table> = {
        category: 'news',
        scheme: 'https',
        host: 'example.org',
      }
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should build a URL under the base it finds from the values read', () => {
      const value = 'https://example.org/community/topic/5'
      const expected = 'https://example.org/community/viewtopic.php?t=5'
      const match = boards.readUrl(value, anyHostOptions)
      const topicUrl = boards.forSite(value)?.buildUrl('topic', match?.values)

      expect(topicUrl).toBe(expected)
    })

    itBoth('should return undefined for a value its check refuses under every base', () => {
      const value = 'https://example.org/community/viewtopic.php?t=latest'

      expect(topicBoards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should not read a row on a fixed host', () => {
      const value = 'https://example.com/boards/news'

      expect(mixedBoards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should find a root on a host the table does not list', () => {
      const value = 'https://example.org/blog/feed.xml'
      const expected: ReadValues<typeof rooted> = {
        scheme: 'https',
        host: 'example.org',
        base: ['blog'],
      }
      const match = rooted.readUrl(value, anyHostOptions)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should return undefined on a table without hosts read with no option', () => {
      const value = 'https://example.org/community/viewtopic.php?t=5'

      expect(boards.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined on a table without hosts read with the option off', () => {
      const value = 'https://example.org/community/viewtopic.php?t=5'
      const options = { isAnyHost: false }

      expect(boards.readUrl(value, options)).toBeUndefined()
    })

    it('should return undefined for a URL in a folder of a host the table lists', () => {
      const value = 'https://alice.example.net/blog/feed.xml'

      expect(rooted.readUrl(value)).toBeUndefined()
    })

    it('should read the host as a value on a table with hosts read with no option', () => {
      const value = 'https://alice.example.net/feed.xml'
      const expected: ReadValues<typeof rooted> = {
        scheme: 'https',
        host: 'alice.example.net',
      }
      const match = rooted.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return no main URL for a URL only a read under a base takes', () => {
      const value = 'http://example.org/community/topic/5'

      expect(boards.getMainUrl(value)).toBeUndefined()
    })

    itBoth('should try the bases of a path of 20,000 segments', () => {
      const value = `https://example.org${'/segment'.repeat(20000)}/viewtopic.php?t=5`

      expect(boards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should try a value of several segments on 20,000 segments', () => {
      const value = `https://example.org${'/segment'.repeat(20000)}`

      expect(fileFeeds.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should try the bases of 200 kB of slashes', () => {
      const value = `https://example.org/community${'/'.repeat(200000)}`

      expect(boards.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    itBoth('should read a raw base as the URL spells it', () => {
      const table = defineTable([
        { key: 'topic', main: 'https://{host}{/base*}/viewtopic.php?t={id}' },
      ])
      const value = 'https://forum.example.com/My%20Forum/viewtopic.php?t=1'
      const expected: UrlRawValues = { host: 'forum.example.com', base: ['My%20Forum'], id: '1' }
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.rawValues).toEqual(expected)
    })

    itBoth('should read no base for a URL whose path has none', () => {
      const table = defineTable([
        { key: 'topic', main: 'https://{host}{/base*}/viewtopic.php?t={id}' },
      ])
      const value = 'https://forum.example.com/viewtopic.php?t=1'
      const expected = ['host', 'id']
      const match = table.readUrl(value, anyHostOptions)
      const names = Object.keys(match?.values ?? {}).sort((left, right) =>
        left.localeCompare(right),
      )

      expect(names).toEqual(expected)
    })

    itBoth('should read a URL without a base as no lenient match under the slash run mark', () => {
      const table = defineTable(
        [{ key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php?t={id}' }],
        { lenient: { slashRun: true } },
      )
      const value = 'https://forum.example.com/viewtopic.php?t=1'
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.isLenientMatch).toBe(false)
    })

    it('should check a host read with a port on the host alone', () => {
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed' }], {
        checks: { host: exampleHostRegex },
      })
      const value = 'https://example.org:8080/feed'
      const expected = 'feed'
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.key).toBe(expected)
    })

    it('should read fixed text behind a value of a row without a base before a base', () => {
      const table = defineTable([
        { key: 'section', main: '{scheme}://{host}/{section}/viewtopic.php' },
        { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php' },
      ])
      const value = 'https://example.org/forum/viewtopic.php'
      const expected = 'section'
      const match = table.readUrl(value, anyHostOptions)

      expect(match?.key).toBe(expected)
    })

    it('should read a row of values alone with no base where only a row without a base writes the text', () => {
      const table = defineTable([
        { key: 'topic', main: '{scheme}://{host}/viewtopic.php' },
        { key: 'page', main: '{scheme}://{host}{/base*}{/path*}' },
      ])
      const value = 'https://example.org/forum/viewtopic.php'
      const values = table.readUrl(value, anyHostOptions)?.values
      const expected: typeof values = {
        path: ['forum', 'viewtopic.php'],
        scheme: 'https',
        host: 'example.org',
      }

      expect(values).toEqual(expected)
    })

    itBoth('should read a base into raw values as the URL writes it', () => {
      const table = defineTable([
        { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php{?t}' },
      ])
      const value = 'https://example.org/caf%C3%A9/viewtopic.php?t=5'
      const expected = ['caf%C3%A9']
      const rawValues = table.readUrl(value, anyHostOptions)?.rawValues

      expect(rawValues?.base).toEqual(expected)
    })

    itBoth('should keep the base of a match apart from the next table reading the same URL', () => {
      const topics = defineTable([
        { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php{?t}' },
      ])
      const threads = defineTable([
        { key: 'thread', main: '{scheme}://{host}{/base*}/viewtopic.php{?t}' },
      ])
      const value = 'https://example.org/forum/viewtopic.php?t=5'
      const expected = ['forum']
      const topicMatch = topics.readUrl(value, anyHostOptions)
      const topicBase = topicMatch?.values.base as Array<string>
      const topicRawBase = topicMatch?.rawValues?.base as Array<string>

      topicBase.push('changed')
      topicRawBase.push('changed')

      const threadMatch = threads.readUrl(value, anyHostOptions)
      const threadBase = threadMatch?.values.base
      const threadRawBase = threadMatch?.rawValues?.base

      expect(threadBase).toEqual(expected)
      expect(threadRawBase).toEqual(expected)
    })

    itBoth('should keep the base of a match apart from the next read of the same URL', () => {
      const table = defineTable([
        { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php{?t}' },
      ])
      const value = 'https://example.org/forum/viewtopic.php?t=5'
      const expected = ['forum']
      const firstMatch = table.readUrl(value, anyHostOptions)
      const firstBase = firstMatch?.values.base as Array<string>
      const firstRawBase = firstMatch?.rawValues?.base as Array<string>

      firstBase.push('changed')
      firstRawBase.push('changed')

      const secondMatch = table.readUrl(value, anyHostOptions)
      const secondBase = secondMatch?.values.base
      const secondRawBase = secondMatch?.rawValues?.base

      expect(secondBase).toEqual(expected)
      expect(secondRawBase).toEqual(expected)
    })

    it('should read a row on any host when no row on any host writes a base', () => {
      const table = defineTable([
        { key: 'site', main: 'https://example.com/feed.xml' },
        { key: 'feed', main: '{scheme}://{host}/feed.xml' },
      ])
      const value1 = 'https://example.org/feed.xml'
      const value2 = 'https://example.org/blog/feed.xml'
      const expected = 'feed'
      const topMatch = table.readUrl(value1, anyHostOptions)

      expect(topMatch?.key).toBe(expected)
      expect(table.readUrl(value2, anyHostOptions)).toBeUndefined()
    })

    it('should read a row with a base when no row on any host writes fixed text', () => {
      const table = defineTable([{ key: 'page', main: '{scheme}://{host}{/base*}/{slug}' }])
      const value = 'https://example.org/blog/hello'
      const expected: ReadValues<typeof table> = {
        slug: 'hello',
        scheme: 'https',
        host: 'example.org',
        base: ['blog'],
      }
      const match = table.readUrl(value, { base: '/blog' })

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined on a table with no row on any host', () => {
      const table = defineTable([{ key: 'site', main: 'https://example.com/feed.xml' }])
      const value = 'https://example.org/feed.xml'

      expect(table.readUrl(value, anyHostOptions)).toBeUndefined()
    })
  })

  describe('with a main URL on any host', () => {
    const profiles = defineTable([
      {
        key: 'profile',
        main: 'https://{host}/@{user}',
        aliases: ['https://{host}/users/{user}'],
      },
    ])
    const forums = defineTable([
      {
        key: 'topic',
        main: '{scheme}://{host}{/base*}/viewtopic.php?t={topic}',
        aliases: ['{scheme}://{host}{/base*}/index.php?topic={topic}'],
      },
    ])
    const communityBase: UrlMainOptions = { base: '/community' }

    it('should write an alias as the main URL on its own host', () => {
      const value = 'https://mastodon.social/users/alice'
      const expected = 'https://mastodon.social/@alice'

      expect(profiles.getMainUrl(value, anyHostOptions)).toBe(expected)
    })

    it('should write the scheme the main URL writes', () => {
      const value = 'http://mastodon.social/@alice'
      const expected = 'https://mastodon.social/@alice'

      expect(profiles.getMainUrl(value, anyHostOptions)).toBe(expected)
    })

    it('should keep the port of the URL', () => {
      const value = 'https://social.example:8443/users/alice'
      const expected = 'https://social.example:8443/@alice'

      expect(profiles.getMainUrl(value, anyHostOptions)).toBe(expected)
    })

    it('should return a main URL as itself', () => {
      const value = 'https://mastodon.social/@alice'

      expect(profiles.getMainUrl(value, anyHostOptions)).toBe(value)
    })

    itBoth('should keep the base as the URL spells it', () => {
      const value = 'https://example.org/Community/index.php?topic=42'
      const expected = 'https://example.org/Community/viewtopic.php?t=42'

      expect(forums.getMainUrl(value, communityBase)).toBe(expected)
    })

    itBoth('should keep the scheme of the URL where the main URL writes it', () => {
      const value = 'http://example.org/community/index.php?topic=42'
      const expected = 'http://example.org/community/viewtopic.php?t=42'

      expect(forums.getMainUrl(value, anyHostOptions)).toBe(expected)
    })

    itBoth('should write a main URL whose main URL is itself', () => {
      const value = 'https://example.org/Community/index.php?topic=42'
      const mainUrl = forums.getMainUrl(value, communityBase) ?? ''

      expect(forums.getMainUrl(mainUrl, communityBase)).toBe(mainUrl)
    })

    itBoth('should write the main URL strictly under a base', () => {
      const value = 'https://example.org/Community/index.php?topic=a:b'
      const options: UrlMainOptions = { ...communityBase, ...strict }
      const expected = 'https://example.org/Community/viewtopic.php?t=a%3Ab'

      expect(forums.getMainUrl(value, options)).toBe(expected)
    })

    it('should hand the host and base to a check of the row', () => {
      const table = defineTable([
        {
          key: 'post',
          main: '{scheme}://{host}{/base*}/post/{postId}',
          aliases: ['{scheme}://{host}{/base*}/p/{postId}'],
          checks: { postId: (_, { host, base }) => host === 'example.org' && base !== undefined },
        },
      ])
      const value = 'https://example.org/forum/p/5'
      const expected = 'https://example.org/forum/post/5'

      expect(table.getMainUrl(value, { base: '/forum' })).toBe(expected)
    })

    it('should return undefined for a main URL on a host of its own', () => {
      const table = defineTable([
        {
          key: 'subreddit',
          main: 'https://www.reddit.com/r/{subreddit}',
          aliases: ['https://{host}/r/{subreddit}'],
        },
      ])
      const value = 'https://old.example.com/r/news'

      expect(table.getMainUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should return undefined for a main URL with no base under a base', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: '{scheme}://{host}/feed/{id}',
          aliases: ['{scheme}://{host}{/base*}/f/{id}'],
        },
      ])
      const value = 'https://example.org/blog/f/1'

      expect(table.getMainUrl(value, { base: '/blog' })).toBeUndefined()
    })

    it('should write http for an https URL the main URL writes on http', () => {
      const table = defineTable([
        { key: 'feed', main: 'http://{host}/feed/{id}', aliases: ['https://{host}/f/{id}'] },
      ])
      const value = 'https://example.org/f/1'
      const expected = 'http://example.org/feed/1'

      expect(table.getMainUrl(value, anyHostOptions)).toBe(expected)
    })

    it('should return undefined for a URL with credentials', () => {
      const value = 'https://user:secret@mastodon.social/users/alice'

      expect(profiles.getMainUrl(value, anyHostOptions)).toBeUndefined()
    })

    it('should return undefined without the option', () => {
      const value = 'https://mastodon.social/users/alice'

      expect(profiles.getMainUrl(value)).toBeUndefined()
    })
  })

  describe('with a check of a row', () => {
    it('should read a row whose check of a name no template writes is left undefined', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://example.com/{id}',
          checks: { id: digitsRegex, other: undefined },
        },
      ])
      const value = 'https://example.com/1'
      const expected: ReadValues<typeof table> = { id: '1' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read any value under a check left undefined', () => {
      const table = defineTable([
        { key: 'item', main: 'https://example.com/items/{id}', checks: { id: undefined } },
      ])
      const value = 'https://example.com/items/alice'
      const expected: ReadValues<typeof table> = { id: 'alice' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    itBoth('should type a value the URL can leave out as missing in a check of the row', () => {
      const table = defineTable([
        {
          key: 'feed',
          main: 'https://example.com/feeds/{id}{?page}',
          // @ts-expect-error: A value the URL leaves out is undefined.
          checks: { id: (_id, values) => values.page.length > 0 },
        },
      ])
      const value = 'https://example.com/feeds/1?page=2'
      const expected: ReadValues<typeof table> = { id: '1', page: '2' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value the check of the row takes', () => {
      const value = 'https://example.com/items/123'
      const expected = 'item'
      const match = rowChecked.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a value the check of the row refuses', () => {
      const value = 'https://example.com/items/alice'

      expect(rowChecked.readUrl(value)).toBeUndefined()
    })

    it('should read the same value on a row without the check', () => {
      const value = 'https://example.com/tags/alice'
      const expected = 'tag'
      const match = rowChecked.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should pass a value the check of the row refuses to a later row of the same shape', () => {
      const value = 'https://example.com/users/alice'
      const expected: UrlValues = { username: 'alice' }
      const match = rowChecked.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a value the check of the table and the check of the row both take', () => {
      const value = 'https://example.com/commits/5f3a9c1'
      const expected = 'commit'
      const match = rowChecked.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a value only the check of the table takes', () => {
      const value = 'https://example.com/commits/5f3a'

      expect(rowChecked.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a value only the check of the row takes', () => {
      const value = 'https://example.com/commits/zzzzzzz'

      expect(rowChecked.readUrl(value)).toBeUndefined()
    })

    it('should build a URL from a value the check of the row takes', () => {
      const value = { id: '123' }
      const expected = 'https://example.com/items/123'

      expect(rowChecked.buildUrl('item', value)).toBe(expected)
    })

    it('should build no URL from a value the check of the row refuses', () => {
      const value = { id: 'alice' }

      expect(rowChecked.buildUrl('item', value)).toBeUndefined()
    })

    it('should build no URL from a value only the check of the table takes', () => {
      const value = { hash: '5f3a' }

      expect(rowChecked.buildUrl('commit', value)).toBeUndefined()
    })

    it('should write a value as spelled where the check of the row refuses its lowercase', () => {
      const value = 'http://example.com/en-US/docs'
      const expected = 'https://example.com/en-US/docs'

      expect(rowChecked.getMainUrl(value)).toBe(expected)
    })

    it('should write a value as spelled in a strict main URL where the check of the row refuses its lowercase', () => {
      const value = 'http://example.com/en-US/docs'
      const expected = 'https://example.com/en-US/docs'

      expect(rowChecked.getMainUrl(value, strict)).toBe(expected)
    })

    it('should build a URL from a value as spelled where the check of the row refuses its lowercase', () => {
      const value = { locale: 'en-US' }
      const expected = 'https://example.com/en-US/docs'

      expect(rowChecked.buildUrl('docs', value)).toBe(expected)
    })

    itBoth('should build a URL from an optional value the check of the row takes', () => {
      const value = { page: '2' }
      const expected = 'https://example.com/archive?page=2'

      expect(rowChecked.buildUrl('archive', value)).toBe(expected)
    })

    it('should build no URL from an optional value the check of the row refuses', () => {
      const value = { page: 'latest' }

      expect(rowChecked.buildUrl('archive', value)).toBeUndefined()
    })

    it('should rewrite an alias as written where the check of the row refuses its values in lowercase', () => {
      const value = 'http://old.example.com/NEWS/Main'
      const expected = 'https://example.com/NEWS/Main'

      expect(rowChecked.getMainUrl(value)).toBe(expected)
    })

    it('should not let an edit of the checks of a row given change a read under a base', () => {
      const checks: Record<string, RegExp> = { topicId: digitsRegex }
      const table = defineTable([
        { key: 'topic', main: '{scheme}://{host}{/base*}/topic/{topicId}', checks },
      ])
      const value = 'https://example.org/topic/5f3a'

      checks.topicId = hexRegex

      expect(table.readUrl(value, anyHostOptions)).toBeUndefined()
    })

    describe('on a host one row takes and another does not', () => {
      it('should read a row on a host its check takes', () => {
        const value = 'https://alice.example.com/feed'
        const expected = 'newsletter'
        const match = newsletters.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should return undefined for a row on a host its check refuses', () => {
        const value = 'https://api.example.com/feed'

        expect(newsletters.readUrl(value)).toBeUndefined()
      })

      it('should read another row on the host the check of the first row refuses', () => {
        const value = 'https://api.example.com/feed/podcast/123/private/5f3a.rss'
        const expected = 'private-podcast'
        const match = newsletters.readUrl(value)

        expect(match?.key).toBe(expected)
      })
    })

    describe('on rows that share a value of two kinds', () => {
      itBoth('should read a value the check of the first row takes as that row', () => {
        const value = 'https://example.com/feeds/videos.xml?playlist_id=PL5f3a'
        const expected = 'playlist'
        const match = playlists.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      itBoth('should read a value the check of the first row refuses as the next row', () => {
        const value = 'https://example.com/feeds/videos.xml?playlist_id=UULF5f3a'
        const expected = 'videos'
        const match = playlists.readUrl(value)

        expect(match?.key).toBe(expected)
      })
    })

    describe('on a host whose root row is refused and whose path rows are built', () => {
      it('should read the root row on a host its check takes', () => {
        const value = 'https://alice.example.com/data/rss'
        const expected = 'posts'
        const match = journals.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should return undefined for the root row on the host its check refuses', () => {
        const value = 'https://asylums.example.com/data/rss'

        expect(journals.readUrl(value)).toBeUndefined()
      })

      it('should build the path row on the host the check of the root row refuses', () => {
        const value = {
          scheme: 'https',
          host: 'asylums.example.com',
          journal: 'alice',
        }
        const expected = 'https://asylums.example.com/alice/data/rss'

        expect(journals.buildUrl('posts', value)).toBe(expected)
      })

      it('should build no root row on the host its check refuses', () => {
        const value = {
          scheme: 'https',
          host: 'asylums.example.com',
        }

        expect(journals.buildUrl('posts', value)).toBeUndefined()
      })
    })

    describe('on a value one domain reads as another kind', () => {
      it('should read a year as a date on a domain the check takes it on', () => {
        const value = 'https://alice.example.com/2024/feed'
        const expected = 'date-archive'
        const match = archives.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should read a year as the next row on the domain the check refuses it on', () => {
        const value = 'https://alice.example.org/2024/feed'
        const expected: ReadValues<typeof archives> = {
          scheme: 'https',
          host: 'alice.example.org',
          post: ['2024'],
        }
        const match = archives.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should read a year and a month as a date on the domain that refuses a year', () => {
        const value = 'https://alice.example.org/2024/05/feed'
        const expected = 'date-archive'
        const match = archives.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should build no date row from a year on the domain the check refuses it on', () => {
        const value = {
          scheme: 'https',
          host: 'alice.example.org',
          date: '2024',
        }

        expect(archives.buildUrl('date-archive', value)).toBeUndefined()
      })
    })

    describe('under a base', () => {
      it('should return undefined for a base the check of the row refuses', () => {
        const value = 'https://example.org/archive/topic/5'

        expect(rootChecked.readUrl(value, anyHostOptions)).toBeUndefined()
      })

      it('should read a row under a base its check takes', () => {
        const value = 'https://example.org/forum/topic/5'
        const expected: ReadValues<typeof rootChecked> = {
          topicId: '5',
          scheme: 'https',
          host: 'example.org',
          base: ['forum'],
        }
        const match = rootChecked.readUrl(value, anyHostOptions)

        expect(match?.values).toEqual(expected)
      })

      it('should hand the base to a check beside the values read', () => {
        const value = 'https://example.org/forum/5/post/5'
        const options = { base: '/forum/5' }
        const expected: ReadValues<typeof rootChecked> = {
          postId: '5',
          scheme: 'https',
          host: 'example.org',
          base: ['forum', '5'],
        }
        const match = rootChecked.readUrl(value, options)

        expect(match?.values).toEqual(expected)
      })

      it('should return undefined for a value the check refuses under the base given', () => {
        const value = 'https://example.org/forum/5/post/7'
        const options = { base: '/forum/5' }

        expect(rootChecked.readUrl(value, options)).toBeUndefined()
      })
    })
  })

  describe('with fall-through', () => {
    const isNotWww = (value: string): boolean => {
      return value !== 'www'
    }

    itBoth(
      'should read no row for a value no row lists of a parameter that tells rows apart',
      () => {
        const table = defineTable(
          [
            { key: 'rss', main: 'https://example.com/feed?alt=rss' },
            { key: 'page', main: 'https://example.com/{page}' },
          ],
          { isFallThrough: true },
        )
        const value = 'https://example.com/feed?alt=atom'

        expect(table.readUrl(value)).toBeUndefined()
      },
    )

    it('should return undefined for a URL the first row refuses by a check as given', () => {
      const table = defineTable(
        [
          { key: 'user', main: 'https://{user}.example.com/feed', checks: { user: isNotWww } },
          { key: 'site', main: 'https://example.com/feed' },
        ],
        { ...tenantDomains, isWwwTenant: true, isFallThrough: true },
      )
      const value = 'https://www.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read the bare form of a page host its hosts list', () => {
      const table = defineTable([{ key: 'page', main: 'https://www.blog.example.com/page' }], {
        isFallThrough: true,
        hosts: { exact: ['blog.example.com'] },
        lenient: { hostWww: true },
      })
      const value = 'https://blog.example.com/page'
      const expected = 'page'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read the www form of a page host its hosts list', () => {
      const table = defineTable([{ key: 'page', main: 'https://blog.example.com/page' }], {
        isFallThrough: true,
        hosts: { exact: ['www.blog.example.com'] },
        lenient: { hostWww: true },
      })
      const value = 'https://www.blog.example.com/page'
      const expected = 'page'
      const match = table.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a URL the first row takes as without the option', () => {
      const value = 'https://example.com/alice'
      const expected: UrlMatch<string, UrlRow> = {
        key: 'profile',
        values: {
          username: 'alice',
        },
        rawValues: { username: 'alice' },
        row: {
          key: 'profile',
          main: 'https://example.com/{username}{/tail*}',
        },
        isAliasMatch: false,
        isExactMatch: true,
        isLenientMatch: false,
      }

      expect(fallThroughProfiles.readUrl(value)).toEqual(expected)
    })

    it('should read a URL whose values the checks of the deeper row take as that row', () => {
      const value = 'https://example.com/alice/my-channel'
      const expected: UrlMatch<string, UrlRow> = {
        key: 'channel',
        values: {
          username: 'alice',
          channel: 'my-channel',
        },
        rawValues: { channel: 'my-channel', username: 'alice' },
        row: {
          key: 'channel',
          main: 'https://example.com/{username}/{channel}{/tail*}',
        },
        isAliasMatch: false,
        isExactMatch: true,
        isLenientMatch: false,
      }

      expect(fallThroughProfiles.readUrl(value)).toEqual(expected)
    })

    it('should pass a value the check of the table refuses to a row of another shape', () => {
      const value = 'https://example.com/alice/followers'
      const expected: UrlMatch<string, UrlRow> = {
        key: 'profile',
        values: {
          username: 'alice',
        },
        rawValues: { username: 'alice' },
        row: {
          key: 'profile',
          main: 'https://example.com/{username}{/tail*}',
        },
        isAliasMatch: false,
        isExactMatch: false,
        isLenientMatch: false,
      }

      expect(fallThroughProfiles.readUrl(value)).toEqual(expected)
    })

    it('should read a URL with segments behind an open row as that row', () => {
      const value = 'https://example.com/alice/followers/x'
      const expected: UrlMatch<string, UrlRow> = {
        key: 'profile',
        values: {
          username: 'alice',
        },
        rawValues: { username: 'alice' },
        row: {
          key: 'profile',
          main: 'https://example.com/{username}{/tail*}',
        },
        isAliasMatch: false,
        isExactMatch: false,
        isLenientMatch: false,
      }

      expect(fallThroughProfiles.readUrl(value)).toEqual(expected)
    })

    it('should pass a URL to the earlier of two rows of one depth', () => {
      const value = 'https://example.com/editorial/some-article'
      const expected: UrlMatch<string, UrlRow> = {
        key: 'editorial',
        values: {},
        rawValues: {},
        row: {
          key: 'editorial',
          main: 'https://example.com/editorial{/tail*}',
        },
        isAliasMatch: false,
        isExactMatch: false,
        isLenientMatch: false,
      }

      expect(fallThroughProfiles.readUrl(value)).toEqual(expected)
    })

    it('should pass a value the check of a row refuses to a row of another shape', () => {
      const value = 'https://example.com/alice/followers'
      const expected: ReadValues<typeof fallThroughRowChecked> = {
        username: 'alice',
        view: ['followers'],
      }
      const match = fallThroughRowChecked.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a URL two open rows take as the one written first', () => {
      const value = 'https://example.com/alice/my-channel/about'
      const expected: ReadValues<typeof fallThroughBlocks> = {
        username: 'alice',
      }
      const match = fallThroughBlocks.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined where no later row takes the URL', () => {
      const value = 'https://example.com/issues/alice'

      expect(fallThroughIssues.readUrl(value)).toBeUndefined()
    })

    itBoth('should return undefined where the parameter refuses every later row too', () => {
      const value = 'https://example.com/feed?alt=json'

      expect(fallThroughSites.readUrl(value)).toBeUndefined()
    })

    it('should say whether the URL is written as the row that took it writes it', () => {
      const value = 'https://example.com/alice/followers'
      const match = fallThroughRowChecked.readUrl(value)

      expect(match?.isExactMatch).toBe(true)
    })

    it('should write the main URL of the row that took the URL', () => {
      const value = 'http://example.com/alice/followers'
      const expected = 'https://example.com/alice/followers'

      expect(fallThroughRowChecked.getMainUrl(value)).toBe(expected)
    })

    it('should build no URL of another row from a value the check refuses', () => {
      const value = {
        username: 'alice',
        channel: 'followers',
      }

      expect(fallThroughRowChecked.buildUrl('channel', value)).toBeUndefined()
    })

    describe('with the trailing slash mark', () => {
      const slashPages = defineTable(
        [
          { key: 'newest', main: 'https://example.com/newest' },
          { key: 'home', main: 'https://example.com{/tail*}' },
        ],
        { isFallThrough: true, lenient: { trailingSlash: true } },
      )

      it('should read a URL with the other slash by an earlier row before a later exact row', () => {
        const value = 'https://example.com/newest/'
        const expected = 'newest'
        const match = slashPages.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should mark a URL an earlier row reads with the other slash as lenient', () => {
        const value = 'https://example.com/newest/'
        const match = slashPages.readUrl(value)

        expect(match?.isLenientMatch).toBe(true)
      })

      it('should mark a URL an earlier row reads with its own slash as exact', () => {
        const value = 'https://example.com/newest'
        const match = slashPages.readUrl(value)

        expect(match?.isExactMatch).toBe(true)
      })
    })

    itBoth('should read 300 rows that all refuse a value', () => {
      const rows = Array.from({ length: 300 }, (_, index) => {
        return { key: 'item', main: `https://example.com/{username}?id${index}={id}` }
      })
      const table = defineTable(rows, { checks: { id: digitsRegex }, isFallThrough: true })
      const query = Array.from({ length: 300 }, (_, index) => `id${index}=alice`).join('&')
      const value = `https://example.com/alice?${query}`

      expect(table.readUrl(value)).toBeUndefined()
    })

    itBoth('should read 300 rows that a parameter all refuses', () => {
      const rows = Array.from({ length: 300 }, () => {
        return { key: 'page', main: 'https://example.com/{username}' }
      })
      const table = defineTable(
        [{ key: 'feed', main: 'https://example.com/{username}?view=feed' }, ...rows],
        { isFallThrough: true },
      )
      const value = 'https://example.com/alice?view=other'

      expect(table.readUrl(value)).toBeUndefined()
    })

    describe('listed hosts', () => {
      const hostRows: Array<UrlRow> = [{ key: 'profile', main: '{scheme}://{host}/{username}' }]
      const subdomainRows: Array<UrlRow> = [
        { key: 'profile', main: 'https://blog.example.com/{username}' },
      ]
      const apexRows: Array<UrlRow> = [{ key: 'profile', main: 'https://example.com/{username}' }]
      const wwwSubdomainRows: Array<UrlRow> = [
        { key: 'profile', main: 'https://www.blog.example.com/{username}' },
      ]
      const subdomainHosts = { exact: ['blog.example.com'] }
      const bothSubdomainHosts = { exact: ['blog.example.com', 'www.blog.example.com'] }

      it('should return undefined for www in front of a listed subdomain host', () => {
        const value = 'https://www.blog.example.com/alice'
        const table = defineTable(hostRows, { hosts: subdomainHosts, isFallThrough: true })

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should return undefined for www in front of a subdomain host a pattern lists', () => {
        const value = 'https://www.blog.example.com/alice'
        const table = defineTable(hostRows, {
          hosts: { exact: [blogHostRegex] },
          isFallThrough: true,
        })

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should return undefined for www in front of a subdomain host a function lists', () => {
        const value = 'https://www.blog.example.com/alice'
        const table = defineTable(hostRows, {
          hosts: { exact: [(host) => host === 'blog.example.com'] },
          isFallThrough: true,
        })

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should read www in front of an apex host a pattern lists', () => {
        const value = 'https://www.example.com/alice'
        const expected = 'profile'
        const table = defineTable(hostRows, {
          hosts: { exact: [apexHostRegex] },
          isFallThrough: true,
          lenient: { hostWww: true },
        })
        const match = table.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should read the www subdomain host a row writes where the list names it without www', () => {
        const value = 'https://www.blog.example.com/alice'
        const expected = 'profile'
        const table = defineTable(wwwSubdomainRows, { hosts: subdomainHosts, isFallThrough: true })
        const match = table.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      it('should read www in front of a subdomain host where the list names it', () => {
        const value = 'https://www.blog.example.com/alice'
        const expected: Record<string, string> = {
          host: 'www.blog.example.com',
          username: 'alice',
          scheme: 'https',
        }
        const table = defineTable(hostRows, { hosts: bothSubdomainHosts, isFallThrough: true })
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should read www in front of a listed apex host the list names without it', () => {
        const value = 'https://www.example.com/alice'
        const expected: Record<string, string> = {
          host: 'example.com',
          username: 'alice',
          scheme: 'https',
        }
        const table = defineTable(hostRows, {
          hosts: { exact: ['example.com'] },
          isFallThrough: true,
          lenient: { hostWww: true },
        })
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should return undefined for www in front of the subdomain host a row writes', () => {
        const value = 'https://www.blog.example.com/alice'
        const table = defineTable(subdomainRows, { isFallThrough: true })

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should read www in front of the apex host a row writes', () => {
        const value = 'https://www.example.com/alice'
        const expected = 'https://example.com/alice'
        const table = defineTable(apexRows, { isFallThrough: true, lenient: { hostWww: true } })

        expect(table.getMainUrl(value)).toBe(expected)
      })

      it('should read www in front of a listed subdomain host in a table without fall-through', () => {
        const value = 'https://www.blog.example.com/alice'
        const expected: Record<string, string> = {
          host: 'blog.example.com',
          username: 'alice',
          scheme: 'https',
        }
        const table = defineTable(hostRows, { hosts: subdomainHosts, lenient: { hostWww: true } })
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      })
    })

    describe('two values in one segment', () => {
      const rows: Array<UrlRow> = [{ key: 'post', main: 'https://example.com/posts/{id}-{slug}' }]
      const table = defineTable(rows, { checks: { id: digitsRegex }, isFallThrough: true })

      it('should end a value at the end of its check pattern', () => {
        const value = 'https://example.com/posts/123-my-first-post'
        const expected: Record<string, string> = {
          id: '123',
          slug: 'my-first-post',
        }
        const match = table.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should read a value behind the fixed text by its check pattern', () => {
        const value = 'https://example.com/posts/my-first-post-123'
        const expected: ReadValues<typeof slugFirst> = {
          slug: 'my-first-post',
          id: '123',
        }
        const slugFirst = defineTable(
          [{ key: 'post', main: 'https://example.com/posts/{slug}-{id}' }],
          { checks: { id: digitsRegex }, isFallThrough: true },
        )
        const match = slugFirst.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should read a value by the check pattern of its row', () => {
        const value = 'https://example.com/posts/123-my-first-post'
        const expected: ReadValues<typeof rowChecked> = {
          id: '123',
          slug: 'my-first-post',
        }
        const rowChecked = defineTable(
          [
            {
              key: 'post',
              main: 'https://example.com/posts/{id}-{slug}',
              checks: { id: digitsRegex },
            },
          ],
          { isFallThrough: true },
        )
        const match = rowChecked.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should return undefined where the check pattern takes no part of the segment', () => {
        const value = 'https://example.com/posts/draft-my-first-post'

        expect(table.readUrl(value)).toBeUndefined()
      })

      it('should cut at the last fixed text where the check is a function', () => {
        const value = 'https://example.com/posts/123-my-first-post'
        const functionChecked = defineTable(rows, {
          checks: { id: (id) => digitsRegex.test(id) },
          isFallThrough: true,
        })

        expect(functionChecked.readUrl(value)).toBeUndefined()
      })

      it('should end a value at the end of its check pattern in a table without fall-through', () => {
        const value = 'https://example.com/posts/123-my-first-post'
        const expected: Record<string, string> = {
          id: '123',
          slug: 'my-first-post',
        }
        const strict = defineTable(rows, { checks: { id: digitsRegex } })
        const match = strict.readUrl(value)

        expect(match?.values).toEqual(expected)
      })

      it('should read a long run of the fixed text', () => {
        const value = `https://example.com/posts/${'1-'.repeat(100000)}`

        expect(table.readUrl(value)).toBeUndefined()
      })
    })

    describe('under a base', () => {
      it('should pass a refused URL to the next row under the root before a longer root', () => {
        const value = 'https://example.org/alice/followers/x'
        const expected: UrlMatch<string, UrlRow> = {
          key: 'profile',
          values: {
            username: 'alice',
            scheme: 'https',
            host: 'example.org',
          },
          rawValues: { host: 'example.org', scheme: 'https', username: 'alice' },
          row: {
            key: 'profile',
            main: '{scheme}://{host}{/base*}/{username}{/tail*}',
          },
          isAliasMatch: false,
          isExactMatch: false,
          isLenientMatch: false,
        }

        expect(fallThroughRootProfiles.readUrl(value, anyHostOptions)).toEqual(expected)
      })

      it('should pass a refused URL to the next row under the base given', () => {
        const value = 'https://example.org/forum/alice/followers'
        const options = { base: '/forum' }
        const expected: UrlValues = {
          username: 'alice',
          scheme: 'https',
          host: 'example.org',
          base: ['forum'],
        }
        const match = fallThroughRootProfiles.readUrl(value, options)

        expect(match?.values).toEqual(expected)
      })
    })

    describe('without the option', () => {
      it('should return undefined for a value the check refuses beside a row of another shape', () => {
        const value = 'https://example.com/alice/followers'

        expect(sameShapeProfiles.readUrl(value)).toBeUndefined()
      })

      it('should return undefined for a refused value with segments behind it', () => {
        const value = 'https://example.com/alice/followers/x'

        expect(sameShapeProfiles.readUrl(value)).toBeUndefined()
      })

      it('should read a URL by an earlier row before the check of a later row refuses it', () => {
        const value = 'https://example.com/editorial/some-article'
        const expected = 'editorial'
        const match = sameShapeProfiles.readUrl(value)

        expect(match?.key).toBe(expected)
      })

      itBoth('should return undefined for a parameter value no row of the key lists', () => {
        const value = 'https://example.com/feed?alt=json'

        expect(sameShapeSelected.readUrl(value)).toBeUndefined()
      })

      itBoth(
        'should return undefined for a value the check refuses beside a row of another shape, after a parameter value no row lists',
        () => {
          const table = defineTable([
            { key: 'sports', main: 'https://example.com/sports/feed?format=atom' },
            {
              key: 'news',
              main: 'https://example.com/{section}/feed',
              checks: { section: (section) => isAnyOf(section, 'news') },
            },
            { key: 'topic', main: 'https://example.com/{topic}/feed' },
            { key: 'site', main: 'https://example.com{/tail*}{?format}' },
          ])
          const value = 'https://example.com/sports/feed?format=rss'

          expect(table.readUrl(value)).toBeUndefined()
        },
      )

      itBoth(
        'should return undefined for a value a later check refuses beside a row of another shape, after a parameter value no row lists',
        () => {
          const table = defineTable([
            { key: 'sports', main: 'https://example.com/sports/feed?format=atom' },
            { key: 'topic', main: 'https://example.com/{topic}/feed' },
            {
              key: 'kind',
              main: 'https://example.com/{section}/{kind}',
              checks: { kind: (kind) => isAnyOf(kind, 'atom') },
            },
            { key: 'site', main: 'https://example.com{/tail*}{?format}' },
          ])
          const value = 'https://example.com/sports/feed?format=rss'

          expect(table.readUrl(value)).toBeUndefined()
        },
      )

      it('should read a URL refused under one base under a longer base', () => {
        const value = 'https://example.org/alice/followers/x'
        const expected: Record<string, UrlValue> = {
          username: 'followers',
          channel: 'x',
          scheme: 'https',
          host: 'example.org',
          base: ['alice'],
        }
        const match = sameShapeRootProfiles.readUrl(value, anyHostOptions)

        expect(match?.values).toEqual(expected)
      })

      it('should return undefined for a URL refused under the base given', () => {
        const value = 'https://example.org/forum/alice/followers'
        const options = { base: '/forum' }

        expect(sameShapeRootProfiles.readUrl(value, options)).toBeUndefined()
      })
    })

    it('should build an alias the main template reads first', () => {
      const table = defineTable(
        [
          {
            key: 'posts',
            main: 'https://example.com/{category}',
            aliases: ['https://example.com/rss'],
          },
        ],
        { isFallThrough: true },
      )
      const value = { category: 'news' }
      const expected = ['https://example.com/news', 'https://example.com/rss']

      expect(table.buildUrls('posts', value)).toEqual(expected)
    })
  })
  describe('with a function among the hosts', () => {
    it('should read a tenant under a domain the function accepts', () => {
      const value = 'https://alice.example.co.uk/rss'
      const expected = 'posts'
      const match = checkedTenants.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should return undefined for a tenant under a domain the function refuses', () => {
      const value = 'https://alice.example.net/rss'

      expect(checkedTenants.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a tenant two labels under a domain the function accepts', () => {
      const value = 'https://alice.blog.example.de/rss'

      expect(checkedTenants.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for the domain the function accepts as a host', () => {
      const value = 'https://example.co.uk/rss'

      expect(checkedTenants.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for www in front of the domain under the tenant www mark', () => {
      const value = 'https://www.example.co.uk/rss'

      expect(checkedTenants.readUrl(value)).toBeUndefined()
    })

    it('should read www in front of a tenant under the tenant www mark', () => {
      const value = 'https://www.alice.example.co.uk/rss'
      const expected = 'posts'
      const match = checkedTenants.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read a tenant domain slot of any name on a domain the function accepts', () => {
      const value = 'https://alice.example.de/about'
      const expected: ReadValues<typeof checkedTenants> = {
        scheme: 'https',
        blog: 'alice',
        tld: 'example.de',
      }
      const match = checkedTenants.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a tenant domain slot on a domain the function refuses', () => {
      const value = 'https://alice.example.net/about'

      expect(checkedTenants.readUrl(value)).toBeUndefined()
    })

    it('should fill a tenant domain slot of any name for a page under an accepted domain', () => {
      const value1 = 'https://alice.example.co.uk/'
      const value2 = { blog: 'bob' }
      const expected = 'https://bob.example.co.uk/about'
      const page = checkedTenants.forSite(value1)

      expect(page?.buildUrl('about', value2)).toBe(expected)
    })

    it('should build a URL on a host the function refuses', () => {
      const value = {
        scheme: 'https',
        host: 'example.net',
      }
      const expected = 'https://example.net/rss'

      expect(checkedTenants.buildUrl('posts', value)).toBe(expected)
    })

    it('should read an exact host the function accepts with www in front', () => {
      const value = 'https://www.example.de/jobs/feed'
      const expected = 'jobs'
      const match = checkedExact.readUrl(value)

      expect(match?.key).toBe(expected)
    })

    it('should read the host without www of a www host beside a function under hostWww', () => {
      const value = 'https://example.com/jobs/feed'
      const table = defineTable([{ key: 'jobs', main: '{scheme}://{host}/jobs/feed' }], {
        hosts: { exact: [isCheckedDomain, 'www.example.com'] },
        lenient: { hostWww: true },
      })
      const expected = {
        key: 'jobs',
        isLenientMatch: true,
      }

      expect(table.readUrl(value)).toMatchObject(expected)
    })

    it('should report the host without www of a www host beside a function as own under hostWww', () => {
      const value = 'https://example.com/anything'
      const table = defineTable([{ key: 'jobs', main: '{scheme}://{host}/jobs/feed' }], {
        hosts: { exact: [isCheckedDomain, 'www.example.com'] },
        lenient: { hostWww: true },
      })

      expect(table.isOwnHost(value)).toBe(true)
    })

    it('should read the host without www of a www host a function accepts under hostWww', () => {
      const value = 'https://example.com/jobs/feed'
      const table = defineTable([{ key: 'jobs', main: '{scheme}://{host}/jobs/feed' }], {
        hosts: { exact: [(host) => host === 'www.example.com'] },
        lenient: { hostWww: true },
      })
      const expected = {
        key: 'jobs',
        isLenientMatch: true,
      }

      expect(table.readUrl(value)).toMatchObject(expected)
    })

    it('should return undefined for the host without www of a www host beside a function', () => {
      const value = 'https://example.com/jobs/feed'
      const table = defineTable([{ key: 'jobs', main: '{scheme}://{host}/jobs/feed' }], {
        hosts: { exact: [isCheckedDomain, 'www.example.com'] },
      })

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should return undefined for a host under an exact host the function accepts', () => {
      const value = 'https://alice.example.de/jobs/feed'

      expect(checkedExact.readUrl(value)).toBeUndefined()
    })

    it('should read a host of 100,000 characters', () => {
      const value = `https://${'a.'.repeat(50000)}example.de/jobs/feed`

      expect(checkedExact.readUrl(value)).toBeUndefined()
    })

    it('should refuse a host of 100,000 characters in front of a segment of two values', () => {
      const value = `https://${'a.'.repeat(50000)}example.de/x.html`
      const table = defineTable([{ key: 'post', main: '{scheme}://{host}/{slug}-{id}.html' }], {
        hosts: { exact: [isCheckedDomain] },
      })

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should refuse a host of 100,000 characters under a subdomain function', () => {
      const value = `https://${'a.'.repeat(50000)}example.de/feex`
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed' }], {
        hosts: { subdomain: [isCheckedDomain] },
      })

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read a tenant a function lists behind fixed labels', () => {
      const table = defineTable([{ key: 'blog', main: 'https://{user}.blogs.{domain}/feed' }], {
        hosts: { tenant: [(host) => host === 'example.com'] },
      })
      const value = 'https://alice.blogs.example.com/feed'
      const expected: ReadValues<typeof table> = { user: 'alice', domain: 'example.com' }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return true from isOwnHost for a tenant a function lists behind fixed labels', () => {
      const table = defineTable([{ key: 'blog', main: 'https://{user}.blogs.{domain}/feed' }], {
        hosts: { tenant: [(host) => host === 'example.com'] },
      })
      const value = 'https://alice.blogs.example.com/feed'

      expect(table.isOwnHost(value)).toBe(true)
    })

    it('should return undefined for www in front of a tenant domain where www is no tenant', () => {
      const table = defineTable([{ key: 'site', main: 'https://{host}/feed' }], {
        hosts: { exact: [(host) => host === 'example.org'], tenant: ['example.com'] },
      })
      const value = 'https://www.example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })
  })

  describe('with a host pattern the joined host pattern cannot hold', () => {
    const feedRows: Array<UrlRow> = [{ key: 'feed', main: 'https://{host}/feed' }]

    it('should read a host a pattern with the u flag takes', () => {
      const value = 'https://abc.example/feed'
      const expected: Record<string, string> = { host: 'abc.example' }
      const table = defineTable(feedRows, { hosts: { exact: [letterHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a host a pattern with the u flag refuses', () => {
      const value = 'https://42.example/feed'
      const table = defineTable(feedRows, { hosts: { exact: [letterHostRegex] } })

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read a host a pattern with the v flag takes', () => {
      const value = 'https://abc.example/feed'
      const expected: Record<string, string> = { host: 'abc.example' }
      const table = defineTable(feedRows, { hosts: { exact: [letterSetHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host a set subtraction with the v flag takes', () => {
      const value = 'https://y.example/feed'
      const expected: Record<string, string> = { host: 'y.example' }
      const table = defineTable(feedRows, { hosts: { exact: [subtractedLetterHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should return undefined for a host a pattern spells in capitals with a hex escape', () => {
      const value = 'https://a.example/feed'
      const table = defineTable(feedRows, { hosts: { exact: [escapedCapitalHostRegex] } })

      expect(table.readUrl(value)).toBeUndefined()
    })

    it('should read a one-label host a pattern lists', () => {
      const value = 'https://localhost/feed'
      const expected: Record<string, string> = { host: 'localhost' }
      const table = defineTable(feedRows, { hosts: { exact: [localHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a one-label host a pattern with the i flag lists', () => {
      const value = 'https://localhost/feed'
      const expected: Record<string, string> = { host: 'localhost' }
      const table = defineTable(feedRows, { hosts: { exact: [caseFreeLocalHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a one-label host a pattern with an escape lists', () => {
      const value = 'https://node1/feed'
      const expected: Record<string, string> = { host: 'node1' }
      const table = defineTable(feedRows, { hosts: { exact: [numberedNodeRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host a pattern with a backreference takes', () => {
      const value = 'https://aa.example/feed'
      const expected: Record<string, string> = { host: 'aa.example' }
      const table = defineTable(feedRows, { hosts: { exact: [doubledLetterHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host an exact pattern with the i flag spells in capitals', () => {
      const value = 'https://example.com/feed'
      const expected: Record<string, string> = { host: 'example.com' }
      const table = defineTable(feedRows, { hosts: { exact: [upperApexHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host under a subdomain pattern with the i flag spells in capitals', () => {
      const value = 'https://blog.example.com/feed'
      const expected: Record<string, string> = { host: 'blog.example.com' }
      const table = defineTable(feedRows, { hosts: { subdomain: [upperApexHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a tenant under a domain a pattern with the i flag spells in capitals', () => {
      const value = 'https://alice.example.com/feed'
      const expected: ReadValues<typeof table> = {
        blog: 'alice',
        domain: 'example.com',
      }
      const table = defineTable([{ key: 'feed', main: 'https://{blog}.{domain}/feed' }], {
        hosts: { tenant: [upperApexHostRegex] },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a tenant under a domain a pattern with the u flag takes', () => {
      const value = 'https://alice.abc.example/feed'
      const expected: ReadValues<typeof table> = {
        blog: 'alice',
        domain: 'abc.example',
      }
      const table = defineTable([{ key: 'feed', main: 'https://{blog}.{domain}/feed' }], {
        hosts: { tenant: [letterHostRegex] },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host with no dot an exact function takes', () => {
      const value = 'https://localhost/feed'
      const expected: Record<string, string> = { host: 'localhost' }
      const table = defineTable(feedRows, { hosts: { exact: [(host) => host === 'localhost'] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host with no dot an exact pattern spelling capitals takes', () => {
      const value = 'https://localhost/feed'
      const expected: Record<string, string> = { host: 'localhost' }
      const table = defineTable(feedRows, { hosts: { exact: [upperLocalHostRegex] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a bracketed IPv6 host an exact function takes', () => {
      const value = 'https://[::1]/feed'
      const expected: Record<string, string> = { host: '[::1]' }
      const table = defineTable(feedRows, { hosts: { exact: [(host) => host === '[::1]'] } })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a host with no dot a subdomain function takes', () => {
      const value = 'https://localhost/feed'
      const expected: Record<string, string> = { host: 'localhost' }
      const table = defineTable(feedRows, {
        hosts: { subdomain: [(domain) => domain === 'localhost'] },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })

    it('should read a tenant under a domain with no dot a function takes', () => {
      const value = 'https://alice.localhost/feed'
      const expected: ReadValues<typeof table> = {
        blog: 'alice',
        domain: 'localhost',
      }
      const table = defineTable([{ key: 'feed', main: 'https://{blog}.{domain}/feed' }], {
        hosts: { tenant: [(domain) => domain === 'localhost'] },
      })
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
    })
  })

  describe('with an escaped dollar in a host pattern', () => {
    it('should read a host listed by a pattern with an escaped dollar in an alternative', () => {
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed' }], {
        hosts: { exact: [escapedDollarHostRegex] },
      })
      const value = 'https://example.com/feed'
      const expected: ReadValues<typeof table> = {
        scheme: 'https',
        host: 'example.com',
      }
      const match = table.readUrl(value)

      expect(match?.values).toEqual(expected)
      expect(table.isOwnHost(value)).toBe(true)
    })

    it('should not take a host listed by a pattern ending in an escaped dollar', () => {
      const table = defineTable([{ key: 'feed', main: '{scheme}://{host}/feed' }], {
        hosts: { exact: [escapedDollarRegex] },
      })
      const value = 'https://example.com/feed'

      expect(table.readUrl(value)).toBeUndefined()
    })
  })

  describe('with a template or a check the table refuses', () => {
    itBoth('should take a check of the table of a value no template writes', () => {
      const throwing = () => {
        return defineTable([{ key: 'feed', main: 'https://example.com/feed{?page}' }], {
          checks: { id: digitsRegex },
        })
      }

      expect(throwing).not.toThrow()
    })

    it('should throw for a check of a row of a value none of its templates writes', () => {
      const throwing = () => {
        return defineTable([
          {
            key: 'docs',
            main: 'https://example.com/{locale}/docs',
            checks: { lang: digitsRegex },
          },
        ])
      }

      expect(throwing).toThrow('The docs row checks lang, a value none of its templates writes')
    })

    itBoth('should take a check of a row of its open tail, base and passed query', () => {
      const throwing = () => {
        return defineTable([
          {
            key: 'page',
            main: '{scheme}://{host}{/base*}/wiki{/tail*}',
            checks: {
              tail: (tail) => !tail.includes('admin'),
              base: (base) => !base.includes('archive'),
            },
          },
          {
            key: 'search',
            main: 'https://example.com/search{?q,query*}',
            checks: { query: () => true },
          },
        ])
      }

      expect(throwing).not.toThrow()
    })
  })

  describe('with fragment shapes under the query-like fragment mark', () => {
    type ShapeCall = [method: 'readUrl' | 'getMainUrl' | 'buildUrl' | 'define', ...Array<unknown>]
    type ShapeResult = { defined: true } | { thrown: string } | unknown
    type ShapeCase = {
      shape: string
      pass: string
      marks: UrlLenient
      options: UrlTableOptions
      rows: Array<UrlRow>
      call: ShapeCall
      expected: ShapeResult
      comparison: string
      comparedOptions: UrlTableOptions
      comparedRows: Array<UrlRow>
      comparedCall: ShapeCall
      comparedExpected: ShapeResult
    }

    // A call on a table of the rows, with a read cut to its key, values and match kind, and a
    // definition as whether it throws.
    const readShape = (
      rows: Array<UrlRow>,
      options: UrlTableOptions,
      [method, ...args]: ShapeCall,
    ): ShapeResult => {
      try {
        const table = defineTable(rows, options)

        if (method === 'define') {
          return { defined: true }
        }

        const result = Reflect.apply(Reflect.get(table, method), table, args)

        if (!isPlainObject(result)) {
          return result
        }

        const { key, values, rawValues, isExactMatch, isLenientMatch } = result

        return rawValues
          ? { key, values, rawValues, isExactMatch, isLenientMatch }
          : { key, values, isExactMatch, isLenientMatch }
      } catch (error) {
        return { thrown: (error as Error).message }
      }
    }
    // Each fragment shape a query cannot hold, run through every pass under the mark, beside the
    // same table without it or the query twin.
    const shapeCases: Array<ShapeCase> = [
      {
        shape: 'second #',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1#x&end=2'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1#x', end: '2' },
          rawValues: { id: 'a', t: '1#x', end: '2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a#t=1#x&end=2'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1#x', end: '2' },
          rawValues: { id: 'a', t: '1#x', end: '2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'second #',
        pass: 'template read',
        marks: { ampersandEntity: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1#x&amp;end=2'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1#x', end: '2' },
          rawValues: { id: 'a', t: '1#x', end: '2' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a#t=1#x&amp;end=2'],
        comparedExpected: undefined,
      },
      {
        shape: 'second #',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1#x%20y&end=2'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1#x y', end: '2' },
          rawValues: { id: 'a', t: '1#x%20y', end: '2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a#t=1#x%20y&end=2'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1#x y', end: '2' },
          rawValues: { id: 'a', t: '1#x%20y', end: '2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'second #',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#t=1&mode=clip#x'],
        expected: undefined,
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a#t=1&mode=clip#x'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1&mode=clip#x' },
          rawValues: { id: 'a', t: '1&mode=clip#x' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'second #',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}&end={end}',
            aliases: ['https://ex.com/w/{id}#t={t}&end={end}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1#x&end=2'],
        expected: 'https://ex.com/v/a#t=1%23x&end=2',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}&end={end}',
            aliases: ['https://ex.com/w/{id}#t={t}&end={end}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a#t=1#x&end=2'],
        comparedExpected: 'https://ex.com/v/a#t=1%23x&end=2',
      },
      {
        shape: 'second #',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}&end={end}',
            aliases: ['https://ex.com/w/{id}#t={t}&end={end}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1#x%7E&end=2', { encoding: 'strict' }],
        expected: 'https://ex.com/v/a#t=1%23x~&end=2',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}&end={end}',
            aliases: ['https://ex.com/w/{id}#t={t}&end={end}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a#t=1#x%7E&end=2', { encoding: 'strict' }],
        comparedExpected: 'https://ex.com/v/a#t=1%23x~&end=2',
      },
      {
        shape: 'second #',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        call: ['readUrl', 'https://ex.com/v/a#end=2#x&t=1'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', end: '2#x' },
          rawValues: { id: 'a', t: '1', end: '2#x' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a#end=2#x&t=1'],
        comparedExpected: undefined,
      },
      {
        shape: 'second #',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&x=a#b' }],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&x=a#b' }],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: 'second #',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        call: ['buildUrl', 'clip', { id: 'a', t: '1#x', end: '2' }],
        expected: 'https://ex.com/v/a#t=1%23x&end=2',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}&end={end}' }],
        comparedCall: ['buildUrl', 'clip', { id: 'a', t: '1#x', end: '2' }],
        comparedExpected: 'https://ex.com/v/a#t=1%23x&end=2',
      },
      {
        shape: 'anchor',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{slug}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        call: ['readUrl', 'https://ex.com/v/abc#mode'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}?t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{slug}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/abc?mode'],
        comparedExpected: undefined,
      },
      {
        shape: 'anchor',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{slug}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        call: ['readUrl', 'https://ex.com/a#mode'],
        expected: {
          key: 'rest',
          values: { rest: 'a#mode' },
          rawValues: { rest: 'a#mode' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{slug}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/a#mode'],
        comparedExpected: {
          key: 'rest',
          values: { rest: 'a#mode' },
          rawValues: { rest: 'a#mode' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'anchor',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'tab', main: 'https://ex.com/v/{id}#{mode}' }],
        call: ['readUrl', 'https://ex.com/v/a#clip'],
        expected: {
          key: 'tab',
          values: { id: 'a', mode: 'clip' },
          rawValues: { id: 'a', mode: 'clip' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'tab', main: 'https://ex.com/v/{id}#{mode}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a#clip'],
        comparedExpected: {
          key: 'tab',
          values: { id: 'a', mode: 'clip' },
          rawValues: { id: 'a', mode: 'clip' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'anchor',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{slug}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a%20b#mode'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}?t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{slug}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a%20b?mode'],
        comparedExpected: undefined,
      },
      {
        shape: 'anchor',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}' }],
        call: ['readUrl', 'https://ex.com/v/a#t'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t'],
        comparedExpected: undefined,
      },
      {
        shape: 'anchor',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [{ key: 'page', main: 'https://ex.com/v/{id}', aliases: ['https://ex.com/w/{id}'] }],
        call: ['getMainUrl', 'https://ex.com/w/a#mode'],
        expected: 'https://ex.com/v/a#mode',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'page', main: 'https://ex.com/v/{id}', aliases: ['https://ex.com/w/{id}'] },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a#mode'],
        comparedExpected: 'https://ex.com/v/a#mode',
      },
      {
        shape: 'anchor',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: ['https://ex.com/w/{id}#t={t}{&end}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1&mode'],
        expected: 'https://ex.com/v/a#t=1&mode',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}',
            aliases: ['https://ex.com/w/{id}?t={t}{&end}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1&mode'],
        comparedExpected: 'https://ex.com/v/a?t=1&mode',
      },
      {
        shape: 'anchor',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'doc', main: 'https://ex.com/v/{id}#mode' }],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'doc', main: 'https://ex.com/v/{id}#mode' }],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: 'anchor',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'doc', main: 'https://ex.com/v/{id}#mode' }],
        call: ['buildUrl', 'doc', { id: 'a' }],
        expected: 'https://ex.com/v/a#mode',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'doc', main: 'https://ex.com/v/{id}#mode' }],
        comparedCall: ['buildUrl', 'doc', { id: 'a' }],
        comparedExpected: 'https://ex.com/v/a#mode',
      },
      {
        shape: 'hashbang',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'watch', main: 'https://ex.com/watch#!v={id}' }],
        call: ['readUrl', 'https://ex.com/watch#!v=a&t=1'],
        expected: {
          key: 'watch',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'watch', main: 'https://ex.com/watch?!v={id}' }],
        comparedCall: ['readUrl', 'https://ex.com/watch?!v=a&t=1'],
        comparedExpected: {
          key: 'watch',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'hashbang',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'watch', main: 'https://ex.com/watch#!v={id}' }],
        call: ['readUrl', 'https://ex.com/watch#!v=a%20b'],
        expected: {
          key: 'watch',
          values: { id: 'a b' },
          rawValues: { id: 'a%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'watch', main: 'https://ex.com/watch?!v={id}' }],
        comparedCall: ['readUrl', 'https://ex.com/watch?!v=a%20b'],
        comparedExpected: {
          key: 'watch',
          values: { id: 'a b' },
          rawValues: { id: 'a%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'hashbang',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [
          { key: 'watch', main: 'https://ex.com/watch#!v={id}&mode=clip' },
          { key: 'watch', main: 'https://ex.com/watch#!v={id}' },
        ],
        call: ['readUrl', 'https://ex.com/watch#!v=a&mode=other'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'watch', main: 'https://ex.com/watch?!v={id}&mode=clip' },
          { key: 'watch', main: 'https://ex.com/watch?!v={id}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/watch?!v=a&mode=other'],
        comparedExpected: undefined,
      },
      {
        shape: 'hashbang',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch#!v={id}',
            aliases: ['https://ex.com/w#!v={id}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w#!v=a&x=1'],
        expected: 'https://ex.com/watch#!v=a&x=1',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch?!v={id}',
            aliases: ['https://ex.com/w?!v={id}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w?!v=a&x=1'],
        comparedExpected: 'https://ex.com/watch?!v=a&x=1',
      },
      {
        shape: 'hashbang',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch#!v={id}&mode=clip',
            aliases: ['https://ex.com/w#!v={id}{&mode}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w#!v=a&mode=other'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch?!v={id}&mode=clip',
            aliases: ['https://ex.com/w?!v={id}{&mode}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w?!v=a&mode=other'],
        comparedExpected: undefined,
      },
      {
        shape: 'hashbang',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch#!v={id}&mode=clip',
            aliases: ['https://ex.com/w#!v={id}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w#!v=a&mode=clip&mode=clip'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch?!v={id}&mode=clip',
            aliases: ['https://ex.com/w?!v={id}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w?!v=a&mode=clip&mode=clip'],
        comparedExpected: undefined,
      },
      {
        shape: 'hashbang',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [{ key: 'watch', main: 'https://ex.com/watch#!v={id}' }],
        call: ['readUrl', 'https://ex.com/watch#x=1&!v=a'],
        expected: {
          key: 'watch',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'watch', main: 'https://ex.com/watch?!v={id}' }],
        comparedCall: ['readUrl', 'https://ex.com/watch?x=1&!v=a'],
        comparedExpected: {
          key: 'watch',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'hashbang',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'watch', main: 'https://ex.com/watch#!v={id}' }],
        call: ['buildUrl', 'watch', { id: 'a b&c' }],
        expected: 'https://ex.com/watch#!v=a%20b%26c',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'watch', main: 'https://ex.com/watch?!v={id}' }],
        comparedCall: ['buildUrl', 'watch', { id: 'a b&c' }],
        comparedExpected: 'https://ex.com/watch?!v=a%20b%26c',
      },
      {
        shape: 'hashbang',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch#!v={id}',
            aliases: ['https://ex.com/w?!v={id}'],
          },
        ],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'watch',
            main: 'https://ex.com/watch#!v={id}',
            aliases: ['https://ex.com/w?!v={id}'],
          },
        ],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: '{#hash}',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'page', main: 'https://ex.com/p/{id}{#hash}' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
        ],
        call: ['readUrl', 'https://ex.com/p/a#t=1&x=2'],
        expected: {
          key: 'page',
          values: { id: 'a', hash: 't=1&x=2' },
          rawValues: { id: 'a', hash: 't=1&x=2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'page', main: 'https://ex.com/p/{id}{#hash}' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/p/a#t=1&x=2'],
        comparedExpected: {
          key: 'page',
          values: { id: 'a', hash: 't=1&x=2' },
          rawValues: { id: 'a', hash: 't=1&x=2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: '{#hash}',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'page', main: 'https://ex.com/p/{id}{#hash}' }],
        call: ['readUrl', 'https://ex.com/p/a#t=1%20x'],
        expected: {
          key: 'page',
          values: { id: 'a', hash: 't=1%20x' },
          rawValues: { id: 'a', hash: 't=1%20x' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'page', main: 'https://ex.com/p/{id}{#hash}' }],
        comparedCall: ['readUrl', 'https://ex.com/p/a#t=1%20x'],
        comparedExpected: {
          key: 'page',
          values: { id: 'a', hash: 't=1%20x' },
          rawValues: { id: 'a', hash: 't=1%20x' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: '{#hash}',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{id}{#hash}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#t=1&mode=other'],
        expected: {
          key: 'page',
          values: { id: 'a', hash: 't=1&mode=other' },
          rawValues: { id: 'a', hash: 't=1&mode=other' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'page', main: 'https://ex.com/v/{id}{#hash}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a#t=1&mode=other'],
        comparedExpected: {
          key: 'page',
          values: { id: 'a', hash: 't=1&mode=other' },
          rawValues: { id: 'a', hash: 't=1&mode=other' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: '{#hash}',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'page',
            main: 'https://ex.com/p/{id}{#hash}',
            aliases: ['https://ex.com/q/{id}{#hash}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/q/a#t=1&x=2'],
        expected: 'https://ex.com/p/a#t=1&x=2',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'page',
            main: 'https://ex.com/p/{id}{#hash}',
            aliases: ['https://ex.com/q/{id}{#hash}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/q/a#t=1&x=2'],
        comparedExpected: 'https://ex.com/p/a#t=1&x=2',
      },
      {
        shape: '{#hash}',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          {
            key: 'page',
            main: 'https://ex.com/p/{id}{#hash}',
            aliases: ['https://ex.com/q/{id}#hash={hash}'],
          },
        ],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'page',
            main: 'https://ex.com/p/{id}{#hash}',
            aliases: ['https://ex.com/q/{id}#hash={hash}'],
          },
        ],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: '{#hash}',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'page', main: 'https://ex.com/p/{id}{#hash}' }],
        call: ['buildUrl', 'page', { id: 'a', hash: 't=1&x' }],
        expected: 'https://ex.com/p/a#t=1&x',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'page', main: 'https://ex.com/p/{id}{#hash}' }],
        comparedCall: ['buildUrl', 'page', { id: 'a', hash: 't=1&x' }],
        comparedExpected: 'https://ex.com/p/a#t=1&x',
      },
      {
        shape: '{+rest}',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        call: ['readUrl', 'https://ex.com/a/b#t=1'],
        expected: {
          key: 'rest',
          values: { rest: 'a/b#t=1' },
          rawValues: { rest: 'a/b#t=1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/a/b#t=1'],
        comparedExpected: {
          key: 'rest',
          values: { rest: 'a/b#t=1' },
          rawValues: { rest: 'a/b#t=1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: '{+rest}',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#t=1&x=2'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1' },
          rawValues: { id: 'a', t: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a#t=1&x=2'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1&x=2' },
          rawValues: { id: 'a', t: '1&x=2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: '{+rest}',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'rest', main: 'https://ex.com/{+rest}' }],
        call: ['readUrl', 'https://ex.com/a#t=1%20b'],
        expected: {
          key: 'rest',
          values: { rest: 'a#t=1%20b' },
          rawValues: { rest: 'a#t=1%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'rest', main: 'https://ex.com/{+rest}' }],
        comparedCall: ['readUrl', 'https://ex.com/a#t=1%20b'],
        comparedExpected: {
          key: 'rest',
          values: { rest: 'a#t=1%20b' },
          rawValues: { rest: 'a#t=1%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: '{+rest}',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#t=1&mode=other'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}?t={t}&mode=clip' },
          { key: 'rest', main: 'https://ex.com/{+rest}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1&mode=other'],
        comparedExpected: undefined,
      },
      {
        shape: '{+rest}',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          { key: 'rest', main: 'https://ex.com/{+rest}', aliases: ['https://old.ex.com/{+rest}'] },
        ],
        call: ['getMainUrl', 'https://old.ex.com/a#t=1&x=2'],
        expected: 'https://ex.com/a#t=1&x=2',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'rest', main: 'https://ex.com/{+rest}', aliases: ['https://old.ex.com/{+rest}'] },
        ],
        comparedCall: ['getMainUrl', 'https://old.ex.com/a#t=1&x=2'],
        comparedExpected: 'https://ex.com/a#t=1&x=2',
      },
      {
        shape: '{+rest}',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'rest', main: 'https://ex.com/{+rest}#t={t}' }],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'rest', main: 'https://ex.com/{+rest}#t={t}' }],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: '{+rest}',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'rest', main: 'https://ex.com/{+rest}' }],
        call: ['buildUrl', 'rest', { rest: 'a#t=1' }],
        expected: 'https://ex.com/a#t=1',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'rest', main: 'https://ex.com/{+rest}' }],
        comparedCall: ['buildUrl', 'rest', { rest: 'a#t=1' }],
        comparedExpected: 'https://ex.com/a#t=1',
      },
      {
        shape: 'fixed text',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'doc', main: 'https://ex.com/doc#intro' },
          { key: 'video', main: 'https://ex.com/#!/video/{id}' },
        ],
        call: ['readUrl', 'https://ex.com/#!/video/a'],
        expected: {
          key: 'video',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'doc', main: 'https://ex.com/doc#intro' },
          { key: 'video', main: 'https://ex.com/#!/video/{id}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/#!/video/a'],
        comparedExpected: {
          key: 'video',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'fixed text',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'doc', main: 'https://ex.com/doc#intro' },
          { key: 'video', main: 'https://ex.com/#!/video/{id}' },
        ],
        call: ['readUrl', 'https://ex.com/doc#intro'],
        expected: {
          key: 'doc',
          values: {},
          rawValues: {},
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'doc', main: 'https://ex.com/doc#intro' },
          { key: 'video', main: 'https://ex.com/#!/video/{id}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/doc#intro'],
        comparedExpected: {
          key: 'doc',
          values: {},
          rawValues: {},
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'fixed text',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'video', main: 'https://ex.com/#!/video/{id}' }],
        call: ['readUrl', 'https://ex.com/#!/video/a%20b'],
        expected: {
          key: 'video',
          values: { id: 'a b' },
          rawValues: { id: 'a%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'video', main: 'https://ex.com/#!/video/{id}' }],
        comparedCall: ['readUrl', 'https://ex.com/#!/video/a%20b'],
        comparedExpected: {
          key: 'video',
          values: { id: 'a b' },
          rawValues: { id: 'a%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'fixed text',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [{ key: 'doc', main: 'https://ex.com/doc#intro' }],
        call: ['readUrl', 'https://ex.com/doc#outro'],
        expected: undefined,
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'doc', main: 'https://ex.com/doc#intro' }],
        comparedCall: ['readUrl', 'https://ex.com/doc#outro'],
        comparedExpected: undefined,
      },
      {
        shape: 'fixed text',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'video',
            main: 'https://ex.com/#!/video/{id}',
            aliases: ['https://old.ex.com/#!/video/{id}'],
          },
        ],
        call: ['getMainUrl', 'https://old.ex.com/#!/video/a'],
        expected: 'https://ex.com/#!/video/a',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'video',
            main: 'https://ex.com/#!/video/{id}',
            aliases: ['https://old.ex.com/#!/video/{id}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://old.ex.com/#!/video/a'],
        comparedExpected: 'https://ex.com/#!/video/a',
      },
      {
        shape: 'fixed text',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: [
              'https://ex.com/w/{id}#t={t}&mode={m}',
              'https://ex.com/w/{id}#t={t}&mode=clip',
            ],
          },
        ],
        call: ['readUrl', 'https://ex.com/w/a#t=1&mode=clip'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1' },
          rawValues: { id: 'a', t: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}',
            aliases: [
              'https://ex.com/w/{id}?t={t}&mode={m}',
              'https://ex.com/w/{id}?t={t}&mode=clip',
            ],
          },
        ],
        comparedCall: ['readUrl', 'https://ex.com/w/a?t=1&mode=clip'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1' },
          rawValues: { id: 'a', t: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'fixed text',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'doc', main: 'https://ex.com/doc#intro&t={t}' }],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'doc', main: 'https://ex.com/doc#intro&t={t}' }],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: 'fixed text',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'video', main: 'https://ex.com/#!/video/{id}' }],
        call: ['buildUrl', 'video', { id: 'a' }],
        expected: 'https://ex.com/#!/video/a',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'video', main: 'https://ex.com/#!/video/{id}' }],
        comparedCall: ['buildUrl', 'video', { id: 'a' }],
        comparedExpected: 'https://ex.com/#!/video/a',
      },
      {
        shape: 'both parts, one template',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        call: ['readUrl', 'https://ex.com/d/a/edit?gid=1#gid=1'],
        expected: {
          key: 'sheet',
          values: { id: 'a', gid: '1' },
          rawValues: { id: 'a', gid: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        comparedCall: ['readUrl', 'https://ex.com/d/a/edit?gid=1#gid=1'],
        comparedExpected: {
          key: 'sheet',
          values: { id: 'a', gid: '1' },
          rawValues: { id: 'a', gid: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'both parts, one template',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        call: ['readUrl', 'https://ex.com/d/a/edit?gid=1#gid=2'],
        expected: undefined,
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        comparedCall: ['readUrl', 'https://ex.com/d/a/edit?gid=1#gid=2'],
        comparedExpected: undefined,
      },
      {
        shape: 'both parts, one template',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        call: ['readUrl', 'https://ex.com/d/a/edit?gid=a%20b#gid=a%20b'],
        expected: {
          key: 'sheet',
          values: { id: 'a', gid: 'a b' },
          rawValues: { id: 'a', gid: 'a%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        comparedCall: ['readUrl', 'https://ex.com/d/a/edit?gid=a%20b#gid=a%20b'],
        comparedExpected: {
          key: 'sheet',
          values: { id: 'a', gid: 'a b' },
          rawValues: { id: 'a', gid: 'a%20b' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'both parts, one template',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        call: ['readUrl', 'https://ex.com/d/a/edit?gid=1'],
        expected: undefined,
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        comparedCall: ['readUrl', 'https://ex.com/d/a/edit?gid=1'],
        comparedExpected: undefined,
      },
      {
        shape: 'both parts, one template',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'sheet',
            main: 'https://ex.com/d/{id}/edit#gid={gid}',
            aliases: ['https://ex.com/d/{id}/edit?gid={gid}#gid={gid}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/d/a/edit?gid=1#gid=1'],
        expected: 'https://ex.com/d/a/edit#gid=1',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'sheet',
            main: 'https://ex.com/d/{id}/edit#gid={gid}',
            aliases: ['https://ex.com/d/{id}/edit?gid={gid}#gid={gid}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/d/a/edit?gid=1#gid=1'],
        comparedExpected: 'https://ex.com/d/a/edit#gid=1',
      },
      {
        shape: 'both parts, one template',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'sheet',
            main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}',
            aliases: ['https://ex.com/d/{id}/edit?gid={gid}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/d/a/edit?gid=1'],
        expected: 'https://ex.com/d/a/edit?gid=1#gid=1',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'sheet',
            main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}',
            aliases: ['https://ex.com/d/{id}/edit?gid={gid}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/d/a/edit?gid=1'],
        comparedExpected: 'https://ex.com/d/a/edit?gid=1#gid=1',
      },
      {
        shape: 'both parts, one template',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        call: ['readUrl', 'https://ex.com/d/a/edit?x=1&gid=1#x=2&gid=1'],
        expected: {
          key: 'sheet',
          values: { id: 'a', gid: '1' },
          rawValues: { id: 'a', gid: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        comparedCall: ['readUrl', 'https://ex.com/d/a/edit?x=1&gid=1#x=2&gid=1'],
        comparedExpected: undefined,
      },
      {
        shape: 'both parts, one template',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v{?end}#t={t}{&end}' }],
        call: ['define'],
        expected: { thrown: 'Not a URL template: https://ex.com/v{?end}#t={t}{&end}' },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v{?end}#t={t}{&end}' }],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://ex.com/v{?end}#t={t}{&end}' },
      },
      {
        shape: 'both parts, one template',
        pass: 'build',
        marks: {},
        options: { defaults: { gid: '0' } },
        rows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        call: ['buildUrl', 'sheet', { id: 'a' }],
        expected: 'https://ex.com/d/a/edit?gid=0#gid=0',
        comparison: 'the table without the mark',
        comparedOptions: { defaults: { gid: '0' } },
        comparedRows: [{ key: 'sheet', main: 'https://ex.com/d/{id}/edit?gid={gid}#gid={gid}' }],
        comparedCall: ['buildUrl', 'sheet', { id: 'a' }],
        comparedExpected: 'https://ex.com/d/a/edit?gid=0#gid=0',
      },
      {
        shape: 'query and fragment, two templates',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: ['https://ex.com/w/{id}?t={t}'],
          },
        ],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: ['https://ex.com/w/{id}?t={t}'],
          },
        ],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: 'query and fragment, two templates',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        call: ['readUrl', 'https://ex.com/w/a#t=1'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1' },
          rawValues: { id: 'a', t: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        comparedCall: ['readUrl', 'https://ex.com/w/a#t=1'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1' },
          rawValues: { id: 'a', t: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'query and fragment, two templates',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1'],
        expected: 'https://ex.com/v/a',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a#t=1'],
        comparedExpected: 'https://ex.com/v/a',
      },
      {
        shape: 'query and fragment, two templates',
        pass: 'build',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        call: ['buildUrl', 'clip', { id: 'a', t: '1' }],
        expected: 'https://ex.com/v/a',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        comparedCall: ['buildUrl', 'clip', { id: 'a', t: '1' }],
        comparedExpected: 'https://ex.com/v/a',
      },
      {
        shape: 'query and fragment, two templates',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}{&end}',
            aliases: ['https://ex.com/w/{id}/{t}{/end*}'],
          },
        ],
        call: ['define'],
        expected: {
          thrown: 'The clip row writes end as a list, which another template writes as one value',
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}{&end}',
            aliases: ['https://ex.com/w/{id}/{t}{/end*}'],
          },
        ],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://ex.com/v/{id}#t={t}{&end}' },
      },
      {
        shape: 'query and fragment, two templates',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}',
            aliases: ['https://a.com/v/{id}{?end}', 'https://b.com/v/{id}#{&end}'],
          },
        ],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}',
            aliases: ['https://a.com/v/{id}{?end}', 'https://b.com/v/{id}#{&end}'],
          },
        ],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://b.com/v/{id}#{&end}' },
      },
      {
        shape: 'empty #',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'page', main: 'https://ex.com/v/{id}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#'],
        expected: {
          key: 'page',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'page', main: 'https://ex.com/v/{id}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a#'],
        comparedExpected: {
          key: 'page',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'empty #',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'page', main: 'https://ex.com/v/{id}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#&'],
        expected: {
          key: 'page',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
          { key: 'page', main: 'https://ex.com/v/{id}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a#&'],
        comparedExpected: {
          key: 'page',
          values: { id: 'a' },
          rawValues: { id: 'a' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'empty #',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [{ key: 'page', main: 'https://ex.com/v/{id}', aliases: ['https://ex.com/w/{id}'] }],
        call: ['getMainUrl', 'https://ex.com/w/a#'],
        expected: 'https://ex.com/v/a#',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'page', main: 'https://ex.com/v/{id}', aliases: ['https://ex.com/w/{id}'] },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a#'],
        comparedExpected: 'https://ex.com/v/a#',
      },
      {
        shape: 'empty #',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: ['https://ex.com/w/{id}#t={t}{&end}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1&'],
        expected: 'https://ex.com/v/a#t=1',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}',
            aliases: ['https://ex.com/w/{id}?t={t}{&end}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1&'],
        comparedExpected: 'https://ex.com/v/a?t=1',
      },
      {
        shape: 'empty #',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'page', main: 'https://ex.com/v/{id}#' }],
        call: ['define'],
        expected: { thrown: 'Not a URL template: https://ex.com/v/{id}#' },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'page', main: 'https://ex.com/v/{id}#' }],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://ex.com/v/{id}#' },
      },
      {
        shape: 'entities and ;',
        pass: 'template read',
        marks: { ampersandEntity: true, semicolonSeparator: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&end}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1&amp;end=2'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1&amp;end=2'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1' },
          isExactMatch: false,
          isLenientMatch: true,
        },
      },
      {
        shape: 'entities and ;',
        pass: 'template read',
        marks: { ampersandEntity: true, semicolonSeparator: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&end}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1;end=2'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1;end=2'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1' },
          isExactMatch: false,
          isLenientMatch: true,
        },
      },
      {
        shape: 'entities and ;',
        pass: 'raw read',
        marks: { ampersandEntity: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&end}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1%20&amp;end=2'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1 ', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1%20' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1%20&amp;end=2'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1 ', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1%20' },
          isExactMatch: false,
          isLenientMatch: true,
        },
      },
      {
        shape: 'entities and ;',
        pass: 'gates',
        marks: { ampersandEntity: true },
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#t=1&amp;mode=other'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}?t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}?t={t}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1&amp;mode=other'],
        comparedExpected: undefined,
      },
      {
        shape: 'entities and ;',
        pass: 'main URL',
        marks: { ampersandEntity: true },
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#amp;x=2&t=1'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}',
            aliases: ['https://ex.com/w/{id}?t={t}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?amp;x=2&t=1'],
        comparedExpected: undefined,
      },
      {
        shape: 'entities and ;',
        pass: 'main URL',
        marks: { semicolonSeparator: true },
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1;x=2'],
        expected: 'https://ex.com/v/a#t=1&x=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}',
            aliases: ['https://ex.com/w/{id}?t={t}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1;x=2'],
        comparedExpected: 'https://ex.com/v/a?t=1&x=2',
      },
      {
        shape: 'entities and ;',
        pass: 'read order and shape',
        marks: { semicolonSeparator: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&end}' }],
        call: ['readUrl', 'https://ex.com/v/a#end=2;t=1'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&end}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?end=2;t=1'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1', end: '2' },
          rawValues: { id: 'a', end: '2', t: '1' },
          isExactMatch: false,
          isLenientMatch: true,
        },
      },
      {
        shape: 'entities and ;',
        pass: 'define-time checks',
        marks: { semicolonSeparator: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t};end={end}' }],
        call: ['define'],
        expected: {
          thrown:
            'The clip row writes ; in its fragment pairs, which semicolonSeparator reads as a separator',
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t};end={end}' }],
        comparedCall: ['define'],
        comparedExpected: {
          thrown:
            'The clip row writes ; in its query, which semicolonSeparator reads as a separator',
        },
      },
      {
        shape: 'entities and ;',
        pass: 'define-time checks',
        marks: { ampersandEntity: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#amp;x={x}' }],
        call: ['define'],
        expected: {
          thrown: 'The clip row sets amp;x, which the ampersand mark reads as another parameter',
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?amp;x={x}' }],
        comparedCall: ['define'],
        comparedExpected: {
          thrown: 'The clip row sets amp;x, which the ampersand mark reads as another parameter',
        },
      },
      {
        shape: 'entities and ;',
        pass: 'build',
        marks: { ampersandEntity: true, semicolonSeparator: true },
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&end}' }],
        call: ['buildUrl', 'clip', { id: 'a', t: '1;2', end: '&' }],
        expected: 'https://ex.com/v/a#t=1%3B2&end=%26',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&end}' }],
        comparedCall: ['buildUrl', 'clip', { id: 'a', t: '1;2', end: '&' }],
        comparedExpected: 'https://ex.com/v/a?t=1%3B2&end=%26',
      },
      {
        shape: '#?',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'search', main: 'https://ex.com/#q={q}' }],
        call: ['readUrl', 'https://ex.com/#?q=cats'],
        expected: {
          key: 'search',
          values: { q: 'cats' },
          rawValues: { q: 'cats' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'search', main: 'https://ex.com/#q={q}' }],
        comparedCall: ['readUrl', 'https://ex.com/#?q=cats'],
        comparedExpected: undefined,
      },
      {
        shape: '#?',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'search', main: 'https://ex.com/#q={q}' }],
        call: ['readUrl', 'https://ex.com/#?q=a%20b'],
        expected: {
          key: 'search',
          values: { q: 'a b' },
          rawValues: { q: 'a%20b' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'search', main: 'https://ex.com/#q={q}' }],
        comparedCall: ['readUrl', 'https://ex.com/#?q=a%20b'],
        comparedExpected: undefined,
      },
      {
        shape: '#?',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#?t=1&mode=other'],
        expected: undefined,
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a#?t=1&mode=other'],
        comparedExpected: undefined,
      },
      {
        shape: '#?',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          { key: 'search', main: 'https://ex.com/#q={q}', aliases: ['https://old.ex.com/#q={q}'] },
        ],
        call: ['getMainUrl', 'https://old.ex.com/#?q=cats&x=1'],
        expected: 'https://ex.com/#q=cats&x=1',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'search', main: 'https://ex.com/#q={q}', aliases: ['https://old.ex.com/#q={q}'] },
        ],
        comparedCall: ['getMainUrl', 'https://old.ex.com/#?q=cats&x=1'],
        comparedExpected: undefined,
      },
      {
        shape: '#?',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [{ key: 'search', main: 'https://ex.com/#q={q}' }],
        call: ['readUrl', 'https://ex.com/#?x=1&q=cats'],
        expected: {
          key: 'search',
          values: { q: 'cats' },
          rawValues: { q: 'cats' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'search', main: 'https://ex.com/#q={q}' }],
        comparedCall: ['readUrl', 'https://ex.com/#?x=1&q=cats'],
        comparedExpected: undefined,
      },
      {
        shape: '#?',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'app', main: 'https://ex.com/app#?id={id}' }],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'app', main: 'https://ex.com/app#?id={id}' }],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: '#?',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'app', main: 'https://ex.com/app#?id={id}' }],
        call: ['buildUrl', 'app', { id: '5' }],
        expected: 'https://ex.com/app#?id=5',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'app', main: 'https://ex.com/app#?id={id}' }],
        comparedCall: ['buildUrl', 'app', { id: '5' }],
        comparedExpected: 'https://ex.com/app#?id=5',
      },
      {
        shape: '#?',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'search', main: 'https://ex.com/#q={q}' }],
        call: ['buildUrl', 'search', { q: 'a b' }, { rawValues: { q: 'a+b' } }],
        expected: 'https://ex.com/#q=a%20b',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'search', main: 'https://ex.com/?q={q}' }],
        comparedCall: ['buildUrl', 'search', { q: 'a b' }, { rawValues: { q: 'a+b' } }],
        comparedExpected: 'https://ex.com/?q=a%20b',
      },
      {
        shape: 'passed pairs',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&rest*}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1&x=2&y=3'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { x: '2', y: '3' } },
          rawValues: { id: 'a', t: '1', rest: { x: '2', y: '3' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&rest*}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1&x=2&y=3'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { x: '2', y: '3' } },
          rawValues: { id: 'a', t: '1', rest: { x: '2', y: '3' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'passed pairs',
        pass: 'raw read',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&rest*}' }],
        call: ['readUrl', 'https://ex.com/v/a#t=1&x=a%20b'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { x: 'a b' } },
          rawValues: { id: 'a', t: '1', rest: { x: 'a%20b' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&rest*}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1&x=a%20b'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { x: 'a b' } },
          rawValues: { id: 'a', t: '1', rest: { x: 'a%20b' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'passed pairs',
        pass: 'gates',
        marks: {},
        options: {},
        rows: [
          { key: 'cut', main: 'https://ex.com/v/{id}#t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&rest*}' },
        ],
        call: ['readUrl', 'https://ex.com/v/a#t=1&mode=other'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { mode: 'other' } },
          rawValues: { id: 'a', t: '1', rest: { mode: 'other' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'cut', main: 'https://ex.com/v/{id}?t={t}&mode=clip' },
          { key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&rest*}' },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/a?t=1&mode=other'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { mode: 'other' } },
          rawValues: { id: 'a', t: '1', rest: { mode: 'other' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'passed pairs',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}{&rest*}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1&x=2'],
        expected: 'https://ex.com/v/a#t=1&x=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}?t={t}{&rest*}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1&x=2'],
        comparedExpected: 'https://ex.com/v/a?t=1&x=2',
      },
      {
        shape: 'passed pairs',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}{&rest*}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1&x=caf%E9', { encoding: 'strict' }],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}?t={t}{&rest*}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1&x=caf%E9', { encoding: 'strict' }],
        comparedExpected: undefined,
      },
      {
        shape: 'passed pairs',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&rest*}' }],
        call: ['readUrl', 'https://ex.com/v/a#x=2&t=1'],
        expected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { x: '2' } },
          rawValues: { id: 'a', t: '1', rest: { x: '2' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&rest*}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/a?x=2&t=1'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'a', t: '1', rest: { x: '2' } },
          rawValues: { id: 'a', t: '1', rest: { x: '2' } },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'passed pairs',
        pass: 'build',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}{&rest*}' }],
        call: ['buildUrl', 'clip', { id: 'a', t: '1', rest: { x: '2' } }],
        expected: 'https://ex.com/v/a#t=1&x=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}{&rest*}' }],
        comparedCall: ['buildUrl', 'clip', { id: 'a', t: '1', rest: { x: '2' } }],
        comparedExpected: 'https://ex.com/v/a?t=1&x=2',
      },
      {
        shape: 'passed pairs',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}#{&rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}#{&rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://ex.com/v/{id}?t={t}#{&rest*}' },
      },
      {
        shape: 'passed pairs',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&rest*}',
            aliases: ['https://ex.com/w/{id}?t={t}'],
          },
        ],
        call: ['define'],
        expected: { defined: true },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&rest*}',
            aliases: ['https://ex.com/w/{id}?t={t}'],
          },
        ],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://ex.com/v/{id}#{&rest*}' },
      },
      {
        shape: 'passed pairs',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#{&rest*}' },
          { key: 'page', main: 'https://ex.com/p/{rest}' },
        ],
        call: ['define'],
        expected: {
          thrown: 'The page row writes rest as one value, which another template writes as a map',
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          { key: 'clip', main: 'https://ex.com/v/{id}#{&rest*}' },
          { key: 'page', main: 'https://ex.com/p/{rest}' },
        ],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://ex.com/v/{id}#{&rest*}' },
      },
      {
        shape: 'optional names alone',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['readUrl', 'https://ex.com/v/x#a=1&b=2'],
        expected: {
          key: 'clip',
          values: { id: 'x', a: '1', b: '2' },
          rawValues: { id: 'x', a: '1', b: '2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/x?a=1&b=2'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'x', a: '1', b: '2' },
          rawValues: { id: 'x', a: '1', b: '2' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'optional names alone',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['readUrl', 'https://ex.com/v/x#&a=1'],
        expected: {
          key: 'clip',
          values: { id: 'x', a: '1' },
          rawValues: { id: 'x', a: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['readUrl', 'https://ex.com/v/x?&a=1'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'x', a: '1' },
          rawValues: { id: 'x', a: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'optional names alone',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/x#b=2&a=1'],
        expected: 'https://ex.com/v/x#a=1&b=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/x?b=2&a=1'],
        comparedExpected: 'https://ex.com/v/x?a=1&b=2',
      },
      {
        shape: 'optional names alone',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/x'],
        expected: 'https://ex.com/v/x',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/x'],
        comparedExpected: 'https://ex.com/v/x',
      },
      {
        shape: 'optional names alone',
        pass: 'build',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['buildUrl', 'clip', { id: 'x', a: '1', b: '2' }],
        expected: 'https://ex.com/v/x#a=1&b=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['buildUrl', 'clip', { id: 'x', a: '1', b: '2' }],
        comparedExpected: 'https://ex.com/v/x?a=1&b=2',
      },
      {
        shape: 'optional names alone',
        pass: 'build',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['buildUrl', 'clip', { id: 'x' }],
        expected: 'https://ex.com/v/x',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['buildUrl', 'clip', { id: 'x' }],
        comparedExpected: 'https://ex.com/v/x',
      },
      {
        shape: 'strict encoding',
        pass: 'kept pairs',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}' }],
        call: ['getMainUrl', 'https://ex.com/v/a#t=1&x=2', { encoding: 'strict' }],
        expected: 'https://ex.com/v/a#t=1&x=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }],
        comparedCall: ['getMainUrl', 'https://ex.com/v/a?t=1&x=2', { encoding: 'strict' }],
        comparedExpected: 'https://ex.com/v/a?t=1&x=2',
      },
      {
        shape: 'strict encoding',
        pass: 'kept pairs',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}' }],
        call: ['getMainUrl', 'https://ex.com/v/a#t=1&x=a%7E', { encoding: 'strict' }],
        expected: 'https://ex.com/v/a#t=1&x=a~',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }],
        comparedCall: ['getMainUrl', 'https://ex.com/v/a?t=1&x=a%7E', { encoding: 'strict' }],
        comparedExpected: 'https://ex.com/v/a?t=1&x=a~',
      },
      {
        shape: 'strict encoding',
        pass: 'passed pairs',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}{&rest*}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1&x=a%7E', { encoding: 'strict' }],
        expected: 'https://ex.com/v/a#t=1&x=a~',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}?t={t}{&rest*}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1&x=a%7E', { encoding: 'strict' }],
        comparedExpected: 'https://ex.com/v/a?t=1&x=a~',
      },
      {
        shape: 'strict encoding',
        pass: 'optional names alone',
        marks: {},
        options: {},
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/x#b=2&a=1&x=3', { encoding: 'strict' }],
        expected: 'https://ex.com/v/x#a=1&b=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/x?b=2&a=1&x=3', { encoding: 'strict' }],
        comparedExpected: 'https://ex.com/v/x?a=1&b=2',
      },
      {
        shape: 'isFragmentKept: false',
        pass: 'kept pairs',
        marks: {},
        options: { isFragmentKept: false },
        rows: [
          { key: 'page', main: 'https://ex.com/v/{id}', aliases: ['https://ex.com/w/{id}#t={t}'] },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=30&x=1'],
        expected: 'https://ex.com/v/a',
        comparison: 'the query twin',
        comparedOptions: { isQueryKept: false },
        comparedRows: [
          { key: 'page', main: 'https://ex.com/v/{id}', aliases: ['https://ex.com/w/{id}?t={t}'] },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=30&x=1'],
        comparedExpected: 'https://ex.com/v/a',
      },
      {
        shape: 'isFragmentKept: false',
        pass: 'kept pairs',
        marks: {},
        options: { isFragmentKept: false },
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}',
            aliases: ['https://ex.com/w/{id}#t={t}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1&x=2'],
        expected: 'https://ex.com/v/a#t=1',
        comparison: 'the query twin',
        comparedOptions: { isQueryKept: false },
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}',
            aliases: ['https://ex.com/w/{id}?t={t}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1&x=2'],
        comparedExpected: 'https://ex.com/v/a?t=1',
      },
      {
        shape: 'isFragmentKept: false',
        pass: 'passed pairs',
        marks: {},
        options: { isFragmentKept: false },
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}#t={t}{&rest*}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/a#t=1&x=2'],
        expected: 'https://ex.com/v/a#t=1&x=2',
        comparison: 'the query twin',
        comparedOptions: { isQueryKept: false },
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}?t={t}{&rest*}',
            aliases: ['https://ex.com/w/{id}?t={t}{&rest*}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/a?t=1&x=2'],
        comparedExpected: 'https://ex.com/v/a?t=1&x=2',
      },
      {
        shape: 'isFragmentKept: false',
        pass: 'optional names alone',
        marks: {},
        options: { isFragmentKept: false },
        rows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}#{&a,b}',
            aliases: ['https://ex.com/w/{id}#{&a,b}'],
          },
        ],
        call: ['getMainUrl', 'https://ex.com/w/x#a=1&x=2'],
        expected: 'https://ex.com/v/x#a=1',
        comparison: 'the query twin',
        comparedOptions: { isQueryKept: false },
        comparedRows: [
          {
            key: 'clip',
            main: 'https://ex.com/v/{id}{?a,b}',
            aliases: ['https://ex.com/w/{id}{?a,b}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://ex.com/w/x?a=1&x=2'],
        comparedExpected: 'https://ex.com/v/x?a=1',
      },
      {
        shape: 'passed pairs',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}{?rest*}#{&rest*}' }],
        call: ['define'],
        expected: { thrown: 'Not a URL template: https://ex.com/v/{id}{?rest*}#{&rest*}' },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}{?rest*}#{&rest*}' }],
        comparedCall: ['define'],
        comparedExpected: { thrown: 'Not a URL template: https://ex.com/v/{id}{?rest*}#{&rest*}' },
      },
      {
        shape: 'passed pairs',
        pass: 'define-time checks',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}{?rest*}#rest=1' }],
        call: ['define'],
        expected: { thrown: 'Not a URL template: https://ex.com/v/{id}{?rest*}#rest=1' },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}{?rest*}#rest=1' }],
        comparedCall: ['define'],
        comparedExpected: { defined: true },
      },
      {
        shape: 'optional names alone',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          {
            key: 'post',
            main: 'https://ex.com/p#{&a,comments}',
            aliases: ['https://old.ex.com/p'],
          },
        ],
        call: ['readUrl', 'https://ex.com/p#comments'],
        expected: {
          key: 'post',
          values: { comments: '' },
          rawValues: { comments: '' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'post', main: 'https://ex.com/p{?a,comments}', aliases: ['https://old.ex.com/p'] },
        ],
        comparedCall: ['readUrl', 'https://ex.com/p?comments'],
        comparedExpected: {
          key: 'post',
          values: { comments: '' },
          rawValues: { comments: '' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'optional names alone',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'post',
            main: 'https://ex.com/p#{&a,comments}',
            aliases: ['https://old.ex.com/p'],
          },
        ],
        call: ['getMainUrl', 'https://old.ex.com/p#comments'],
        expected: 'https://ex.com/p#comments',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'post', main: 'https://ex.com/p{?a,comments}', aliases: ['https://old.ex.com/p'] },
        ],
        comparedCall: ['getMainUrl', 'https://old.ex.com/p?comments'],
        comparedExpected: 'https://ex.com/p?comments',
      },
      {
        shape: 'leading &',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}' }],
        call: ['readUrl', 'https://ex.com/v/x#&t=1'],
        expected: {
          key: 'clip',
          values: { id: 'x', t: '1' },
          rawValues: { id: 'x', t: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }],
        comparedCall: ['readUrl', 'https://ex.com/v/x?&t=1'],
        comparedExpected: {
          key: 'clip',
          values: { id: 'x', t: '1' },
          rawValues: { id: 'x', t: '1' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'leading &',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://ex.com/v/{id}#t={t}' }],
        call: ['getMainUrl', 'https://ex.com/v/x#&t=1'],
        expected: 'https://ex.com/v/x#t=1',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://ex.com/v/{id}?t={t}' }],
        comparedCall: ['getMainUrl', 'https://ex.com/v/x?&t=1'],
        comparedExpected: 'https://ex.com/v/x?t=1',
      },
      {
        shape: 'strict encoding',
        pass: 'optional names alone',
        marks: {},
        options: {},
        rows: [{ key: 'watch', main: 'https://example.com/watch/{id}#{&t}' }],
        call: ['getMainUrl', 'https://example.com/watch/abc', { encoding: 'strict' }],
        expected: 'https://example.com/watch/abc',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'watch', main: 'https://example.com/watch/{id}{?t}' }],
        comparedCall: ['getMainUrl', 'https://example.com/watch/abc', { encoding: 'strict' }],
        comparedExpected: 'https://example.com/watch/abc',
      },
      {
        shape: 'strict encoding',
        pass: 'kept pairs',
        marks: {},
        options: {},
        rows: [{ key: 'clip', main: 'https://example.com/v/{id}#a+b={x}' }],
        call: ['getMainUrl', 'https://example.com/v/1#a+b=2', { encoding: 'strict' }],
        expected: 'https://example.com/v/1#a+b=2',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [{ key: 'clip', main: 'https://example.com/v/{id}?a+b={x}' }],
        comparedCall: ['getMainUrl', 'https://example.com/v/1?a+b=2', { encoding: 'strict' }],
        comparedExpected: 'https://example.com/v/1?a+b=2',
      },
      {
        shape: '#?',
        pass: 'template read',
        marks: {},
        options: {},
        rows: [
          {
            key: 'watch',
            main: 'https://x.com/watch/{id}#{&t}',
            aliases: ['https://x.com/v/{id}'],
          },
        ],
        call: ['readUrl', 'https://x.com/v/1#?t=30'],
        expected: {
          key: 'watch',
          values: { id: '1' },
          rawValues: { id: '1' },
          isExactMatch: false,
          isLenientMatch: true,
        },
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'watch',
            main: 'https://x.com/watch/{id}#{&t}',
            aliases: ['https://x.com/v/{id}'],
          },
        ],
        comparedCall: ['readUrl', 'https://x.com/v/1#?t=30'],
        comparedExpected: { thrown: 'Not a URL template: https://x.com/watch/{id}#{&t}' },
      },
      {
        shape: '#?',
        pass: 'main URL',
        marks: {},
        options: {},
        rows: [
          {
            key: 'watch',
            main: 'https://x.com/watch/{id}#{&t}',
            aliases: ['https://x.com/v/{id}'],
          },
        ],
        call: ['getMainUrl', 'https://x.com/v/1#?t=30'],
        expected: 'https://x.com/watch/1#t=30',
        comparison: 'the table without the mark',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'watch',
            main: 'https://x.com/watch/{id}#{&t}',
            aliases: ['https://x.com/v/{id}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://x.com/v/1#?t=30'],
        comparedExpected: { thrown: 'Not a URL template: https://x.com/watch/{id}#{&t}' },
      },
      {
        shape: 'entities and ;',
        pass: 'main URL',
        marks: { ampersandEntity: true },
        options: {},
        rows: [
          { key: 'w', main: 'https://x.com/w/{id}#c={c}', aliases: ['https://x.com/v/{id}/{c}'] },
        ],
        call: ['getMainUrl', 'https://x.com/v/1/2#amp;x=1'],
        expected: undefined,
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          { key: 'w', main: 'https://x.com/w/{id}?c={c}', aliases: ['https://x.com/v/{id}/{c}'] },
        ],
        comparedCall: ['getMainUrl', 'https://x.com/v/1/2?amp;x=1'],
        comparedExpected: undefined,
      },
      {
        shape: 'isFragmentKept: false',
        pass: 'kept pairs',
        marks: {},
        options: { isQueryKept: false },
        rows: [
          { key: 'watch', main: 'https://x.com/watch/{t}', aliases: ['https://x.com/v#t={t}'] },
        ],
        call: ['getMainUrl', 'https://x.com/v#t=30&note=x'],
        expected: 'https://x.com/watch/30#note=x',
        comparison: 'the query twin',
        comparedOptions: { isFragmentKept: false },
        comparedRows: [
          { key: 'watch', main: 'https://x.com/watch/{t}', aliases: ['https://x.com/v?t={t}'] },
        ],
        comparedCall: ['getMainUrl', 'https://x.com/v?t=30&note=x'],
        comparedExpected: 'https://x.com/watch/30?note=x',
      },
      {
        shape: 'isFragmentKept: false',
        pass: 'kept pairs',
        marks: {},
        options: { isQueryKept: false },
        rows: [{ key: 'watch', main: 'https://x.com/watch/{t}', aliases: ['https://x.com/v/{t}'] }],
        call: ['getMainUrl', 'https://x.com/v/30#t=30&note=x'],
        expected: 'https://x.com/watch/30#t=30&note=x',
        comparison: 'the query twin',
        comparedOptions: { isFragmentKept: false },
        comparedRows: [
          { key: 'watch', main: 'https://x.com/watch/{t}', aliases: ['https://x.com/v/{t}'] },
        ],
        comparedCall: ['getMainUrl', 'https://x.com/v/30?t=30&note=x'],
        comparedExpected: 'https://x.com/watch/30?t=30&note=x',
      },
      {
        shape: 'optional names alone',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}#{&t}'],
          },
        ],
        call: ['readUrl', 'https://example.com/v/abc.html'],
        expected: {
          key: 'video',
          values: { id: 'abc' },
          rawValues: { id: 'abc' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}{?t}'],
          },
        ],
        comparedCall: ['readUrl', 'https://example.com/v/abc.html'],
        comparedExpected: {
          key: 'video',
          values: { id: 'abc' },
          rawValues: { id: 'abc' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'optional names alone',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}#{&t}'],
          },
        ],
        call: ['getMainUrl', 'https://example.com/v/abc.html'],
        expected: 'https://example.com/v/abc.html',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}{?t}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://example.com/v/abc.html'],
        comparedExpected: 'https://example.com/v/abc.html',
      },
      {
        shape: 'passed pairs',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}#{&rest*}'],
          },
        ],
        call: ['readUrl', 'https://example.com/v/abc.html'],
        expected: {
          key: 'video',
          values: { id: 'abc' },
          rawValues: { id: 'abc' },
          isExactMatch: true,
          isLenientMatch: false,
        },
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}{?rest*}'],
          },
        ],
        comparedCall: ['readUrl', 'https://example.com/v/abc.html'],
        comparedExpected: {
          key: 'video',
          values: { id: 'abc' },
          rawValues: { id: 'abc' },
          isExactMatch: true,
          isLenientMatch: false,
        },
      },
      {
        shape: 'passed pairs',
        pass: 'read order and shape',
        marks: {},
        options: {},
        rows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}#{&rest*}'],
          },
        ],
        call: ['getMainUrl', 'https://example.com/v/abc.html'],
        expected: 'https://example.com/v/abc.html',
        comparison: 'the query twin',
        comparedOptions: {},
        comparedRows: [
          {
            key: 'video',
            main: 'https://example.com/v/{id}.html',
            aliases: ['https://example.com/v/{id}{?rest*}'],
          },
        ],
        comparedCall: ['getMainUrl', 'https://example.com/v/abc.html'],
        comparedExpected: 'https://example.com/v/abc.html',
      },
    ]

    it.each(shapeCases)(
      'should give $shape its $pass result under the mark, beside $comparison',
      ({
        marks,
        options,
        rows,
        call,
        expected,
        comparedOptions,
        comparedRows,
        comparedCall,
        comparedExpected,
      }) => {
        const marked = readShape(
          rows,
          { ...options, lenient: { ...marks, queryLikeFragment: true } },
          call,
        )
        const compared = readShape(
          comparedRows,
          { ...comparedOptions, lenient: marks },
          comparedCall,
        )

        expect(marked).toEqual(expected)
        expect(compared).toEqual(comparedExpected)
      },
    )
  })
})

describe('findHiddenRows', () => {
  const trackRow: UrlRow = { key: 'track', main: 'https://example.com/track/{id}/{+target}' }
  const directRow: UrlRow = {
    key: 'direct',
    main: 'https://example.com/track/{+target}',
    checks: { target: sourceRegex },
  }
  const trackOptions: UrlTableOptions = { checks: { id: digitsRegex } }

  it('should return a row a check refusal hides with both rows and a URL that shows it', () => {
    const value = defineTable([trackRow, directRow], trackOptions)
    const expected: Array<UrlHiddenRow<UrlRow>> = [
      {
        key: 'track',
        row: trackRow,
        template: 'https://example.com/track/{id}/{+target}',
        hiddenRow: directRow,
        hiddenTemplate: 'https://example.com/track/{+target}',
        url: 'https://example.com/track/https://example.com/a/b',
      },
    ]

    expect(findHiddenRows(value)).toEqual(expected)
  })

  it('should return the hidden rows of a wrapper that spreads the table into its own object', () => {
    const table = defineTable([trackRow, directRow], trackOptions)
    const value = {
      ...table,
      platform: 'example',
    }
    const expected = 1

    expect(findHiddenRows(value).length).toBe(expected)
  })

  it('should return a pair of rows once where they meet on several hosts', () => {
    const value = defineTable(
      [
        { ...trackRow, aliases: ['https://example.org/track/{id}/{+target}'] },
        { ...directRow, aliases: ['https://example.org/track/{+target}'] },
      ],
      trackOptions,
    )
    const expected = 1

    expect(findHiddenRows(value).length).toBe(expected)
  })

  it('should return a row hidden behind a base on the hosts of the table', () => {
    const value = defineTable(
      [
        { key: 'track', main: '{scheme}://{host}{/base*}/track/{id}/{+target}' },
        {
          key: 'direct',
          main: '{scheme}://{host}{/base*}/track/{+target}',
          checks: { target: sourceRegex },
        },
      ],
      { ...trackOptions, hosts: { exact: ['example.com'] } },
    )
    const expected = 'https://example.com/track/https://example.com/a/b'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a row hidden on a tenant domain', () => {
    const value = defineTable(
      [
        { key: 'track', main: 'https://{user}.{domain}/track/{id}/{+target}' },
        {
          key: 'direct',
          main: 'https://{user}.{domain}/track/{+target}',
          checks: { target: sourceRegex },
        },
      ],
      { ...trackOptions, hosts: { tenant: ['example.com'] } },
    )
    const expected = 'https://1.example.com/track/https://example.com/a/b'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a row with a list a check refusal hides', () => {
    const value = defineTable(
      [
        { key: 'item', main: 'https://example.com/tag/{id}/{name}' },
        { key: 'tags', main: 'https://example.com/tag{/tags*}' },
      ],
      trackOptions,
    )
    const expected = 'https://example.com/tag/a/b'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return no row for a value no sample value passes the check of', () => {
    const value = defineTable(
      [
        { key: 'item', main: 'https://example.com/{code}' },
        { key: 'feed', main: 'https://example.com/{code}/feed' },
      ],
      { checks: { code: currencyCodeRegex } },
    )

    expect(findHiddenRows(value)).toHaveLength(0)
  })

  it('should return no row under isFallThrough', () => {
    const value = defineTable([trackRow, directRow], { ...trackOptions, isFallThrough: true })

    expect(findHiddenRows(value)).toHaveLength(0)
  })

  it('should return no row where no row of another shape reads a URL a check refuses', () => {
    const value = defineTable(
      [
        { key: 'item', main: 'https://example.com/{id}' },
        { key: 'feed', main: 'https://example.com/{id}/feed' },
      ],
      trackOptions,
    )

    expect(findHiddenRows(value)).toHaveLength(0)
  })

  itBoth('should return no row where a check throws on a sample value', () => {
    const value = defineTable([
      {
        key: 'feed',
        main: 'https://example.com/feeds/{id}{?page}',
        // @ts-expect-error: A value the URL leaves out is undefined.
        checks: { id: (_id, values) => values.page.length > 0 },
      },
      { key: 'feeds', main: 'https://example.com/feeds' },
    ])

    expect(findHiddenRows(value)).toHaveLength(0)
  })

  it('should return a list a check refusal hides with the sample list its check passes', () => {
    const value = defineTable(
      [
        { key: 'topic', main: 'https://example.com/tag/{slug}' },
        { key: 'ids', main: 'https://example.com/tag{/ids*}' },
      ],
      { checks: { slug: lettersRegex, ids: digitsRegex } },
    )
    const expected = 'https://example.com/tag/1'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a reserved value a check refusal hides with the sample its check passes', () => {
    const value = defineTable(
      [
        { key: 'file', main: 'https://example.com/files/{id}/{name}' },
        { key: 'path', main: 'https://example.com/files/{+path}' },
      ],
      { checks: { id: digitsRegex, path: filePathRegex } },
    )
    const expected = 'https://example.com/files/a/b'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a value a check refusal hides with a letter its check passes', () => {
    const value = defineTable(
      [
        { key: 'archive', main: 'https://example.com{/ids*}' },
        { key: 'author', main: 'https://{host}/{initial}' },
      ],
      { hosts: { exact: ['example.com'] }, checks: { ids: digitsRegex, initial: letterRegex } },
    )
    const expected = 'https://example.com/a'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a value a check refusal hides with a language code its check passes', () => {
    const value = defineTable(
      [
        { key: 'archive', main: 'https://example.com{/ids*}' },
        { key: 'lang', main: 'https://{host}/{lang}' },
      ],
      { hosts: { exact: ['example.com'] }, checks: { ids: digitsRegex, lang: languageRegex } },
    )
    const expected = 'https://example.com/en'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a row written behind the row whose check hides it', () => {
    const value = defineTable([directRow, trackRow], trackOptions)
    const expected = 'track'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.hiddenRow.key).toBe(expected)
  })

  it('should return a row hidden by the first sample value its check passes', () => {
    const value = defineTable(
      [trackRow, { ...directRow, checks: { target: pathPairRegex } }],
      trackOptions,
    )
    const expected = 'https://example.com/track/a/b'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a row hidden on a tenant domain listed after a pattern', () => {
    const value = defineTable(
      [
        { key: 'track', main: 'https://{user}.{domain}/track/{id}/{+target}' },
        {
          key: 'direct',
          main: 'https://{user}.{domain}/track/{+target}',
          checks: { target: sourceRegex },
        },
      ],
      { ...trackOptions, hosts: { tenant: [subdomainRegex, 'example.com'] } },
    )
    const expected = 'https://1.example.com/track/https://example.com/a/b'
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows[0]?.url).toBe(expected)
  })

  it('should return a hidden row where every row and the table have a check', () => {
    const value = defineTable(
      [{ ...trackRow, checks: { id: digitsRegex } }, directRow],
      trackOptions,
    )
    const expected = 1

    expect(findHiddenRows(value).length).toBe(expected)
  })

  it('should return each row whose check refusal hides one row', () => {
    const value = defineTable(
      [
        trackRow,
        { ...directRow, aliases: ['https://example.com/go/{+target}'] },
        { key: 'go', main: 'https://example.com/go/{id}/{+target}' },
      ],
      trackOptions,
    )
    const expected = ['track', 'direct']
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows.map((hiddenRow) => hiddenRow.key)).toEqual(expected)
  })

  it('should return each row one check refusal hides', () => {
    const value = defineTable(
      [
        { ...trackRow, aliases: ['https://example.org/track/{id}/{+target}'] },
        directRow,
        {
          key: 'mirror',
          main: 'https://example.org/track/{+target}',
          checks: { target: sourceRegex },
        },
      ],
      trackOptions,
    )
    const expected = ['direct', 'mirror']
    const hiddenRows = findHiddenRows(value)

    expect(hiddenRows.map((hiddenRow) => hiddenRow.hiddenRow.key)).toEqual(expected)
  })

  it('should return no row for a table defineTable did not make', () => {
    const { rows, hosts, buildUrl, buildUrls, readUrl, getMainUrl, isOwnHost, forSite } =
      defineTable([trackRow, directRow], trackOptions)
    const value = {
      rows,
      hosts,
      buildUrl,
      buildUrls,
      readUrl,
      getMainUrl,
      isOwnHost,
      forSite,
    }

    expect(findHiddenRows(value)).toHaveLength(0)
  })
})
