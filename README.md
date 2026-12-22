# urlmason

[![codecov](https://codecov.io/gh/macieklamberski/urlmason/branch/main/graph/badge.svg)](https://codecov.io/gh/macieklamberski/urlmason)
[![npm version](https://img.shields.io/npm/v/urlmason.svg)](https://www.npmjs.com/package/urlmason)
[![license](https://img.shields.io/npm/l/urlmason.svg)](https://github.com/macieklamberski/urlmason/blob/main/LICENSE)

Turn URLs into values and values back into URLs, from one list of URL patterns.

Describe each kind of URL once, as a template in the [RFC 6570](https://www.rfc-editor.org/rfc/rfc6570) URI Template syntax, and urlmason reads, builds and cleans up URLs from that one description:

- Turn `https://example.com/@alice/feed.xml` into `{ user: 'alice' }`.
- Turn `{ user: 'alice' }` into `https://example.com/@alice/feed.xml`.
- Turn an old spelling, such as `http://example.com/u/alice/rss`, into `https://example.com/@alice/feed.xml`.

It has no dependencies and runs in any modern JavaScript runtime.

[Quick start](#quick-start)
&nbsp;&nbsp;·&nbsp;&nbsp;
[Templates](#templates)
&nbsp;&nbsp;·&nbsp;&nbsp;
[Encoding](#encoding)
&nbsp;&nbsp;·&nbsp;&nbsp;
[API](#api)

---

## Quick start

```bash
npm install urlmason
```

Define a table of rows. Each row has a key, its main URL, and other URLs that serve the same thing:

```typescript
import { defineTable } from 'urlmason'

const feeds = defineTable(
  [
    {
      key: 'user',
      main: 'https://example.com/@{user}/feed.xml{?page}',
      aliases: [
        'https://example.com/u/{user}/rss',
        'https://old.example.com/{user}/feed',
      ],
    },
    { key: 'tag', main: 'https://example.com/tags{/tags*}.xml' },
    { key: 'post', main: 'https://example.com/@{user}/{id}/comments.xml' },
  ],
  { checks: { id: /^\d+$/ } },
)
```

### Read a URL

```typescript
feeds.readUrl('https://old.example.com/alice/feed')
// {
//   key: 'user',
//   values: { user: 'alice' },
//   row: {…},
//   isAliasMatch: true,
//   isExactMatch: true,
//   isLenientMatch: false,
// }

// A list takes every segment it covers:
feeds.readUrl('https://example.com/tags/news/tech.xml')
// {
//   key: 'tag',
//   values: { tags: ['news', 'tech'] },
//   row: {…},
//   isAliasMatch: false,
//   isExactMatch: true,
//   isLenientMatch: false,
// }

// No row matches, or a value fails its check:
feeds.readUrl('https://example.com/@alice/abc/comments.xml')
// undefined
```

### Build a URL

```typescript
feeds.buildUrl('user', { user: 'alice', page: '2' })
// 'https://example.com/@alice/feed.xml?page=2'

// A value is missing:
feeds.buildUrl('post', { user: 'alice' })
// undefined

// Every spelling of the row, its main URL first:
feeds.buildUrls('user', { user: 'alice' })
// [
//   'https://example.com/@alice/feed.xml',
//   'https://example.com/u/alice/rss',
//   'https://old.example.com/alice/feed',
// ]
```

### Rewrite a URL to its main URL

```typescript
// The row writes {?page}, so `page` stays and every other query parameter goes:
feeds.getMainUrl('http://old.example.com/alice/feed?page=2&utm_source=newsletter')
// 'https://example.com/@alice/feed.xml?page=2'

// Already the main URL:
feeds.getMainUrl('https://example.com/@alice/feed.xml')
// 'https://example.com/@alice/feed.xml'
```

### Encode strictly

```typescript
feeds.buildUrl('tag', { tags: ['news:tech', 'web dev'] })
// 'https://example.com/tags/news:tech/web%20dev.xml'

feeds.buildUrl('tag', { tags: ['news:tech', 'web dev'] }, { encoding: 'strict' })
// 'https://example.com/tags/news%3Atech/web%20dev.xml'
```

### Read a URL on any host

A row whose host is one placeholder can read software that runs on many sites, such as forums, under whatever folder the site sits in. The scheme and the host come back under the names the template gives them:

```typescript
const forums = defineTable([
  { key: 'topic', main: '{scheme}://{host}{/base*}/viewtopic.php?t={topic}' },
  { key: 'forum', main: '{scheme}://{host}{/base*}/feed.php' },
])

forums.readUrl('https://example.org/community/viewtopic.php?t=42', { isAnyHost: true })
// {
//   key: 'topic',
//   values: {
//     topic: '42',
//     scheme: 'https',
//     host: 'example.org',
//     base: ['community'],
//   },
//   row: {…},
//   isAliasMatch: false,
//   isExactMatch: false,
//   isLenientMatch: false,
// }

forums.getMainUrl('https://example.org/community/viewtopic.php?t=%34%32', { isAnyHost: true })
// 'https://example.org/community/viewtopic.php?t=42'

const site = forums.forSite('https://example.org/community/')

site?.buildUrl('forum', { base: ['community'] })
// 'https://example.org/community/feed.php'
```

### Read a URL inside a URL

```typescript
const snapshots = defineTable([
  { key: 'snapshot', main: 'https://archive.example.com/web/{time}/{+url}' },
])

const snapshot = 'https://archive.example.com/web/2020/https://example.org/feed?page=2'

snapshots.readUrl(snapshot)?.values
// { time: '2020', url: 'https://example.org/feed?page=2' }

snapshots.buildUrl('snapshot', { time: '2020', url: 'https://example.org/feed?page=2' })
// 'https://archive.example.com/web/2020/https://example.org/feed?page=2'
```

### Read a fragment

```typescript
const apps = defineTable([
  { key: 'sheet', main: 'https://app.example.com/view#!/home/{book}/{sheet}' },
  { key: 'home', main: 'https://app.example.com/view' },
])

apps.readUrl('https://app.example.com/view#!/home/sales/q1')
// { key: 'sheet', values: { book: 'sales', sheet: 'q1' }, … }

// A row that writes no fragment reads a URL whatever its fragment:
apps.readUrl('https://app.example.com/view#about')?.key
// 'home'

// Under the fragment pairs mark, a fragment of pairs reads as a query does, by name and in any
// order:
const clips = defineTable(
  [{ key: 'clip', main: 'https://video.example.com/v/{id}#t={t}{&end}' }],
  { lenient: { fragmentPairs: true } },
)

clips.readUrl('https://video.example.com/v/abc#end=60&t=30')?.values
// { id: 'abc', t: '30', end: '60' }
```

### Read a tenant's URL

```typescript
const blogs = defineTable([{ key: 'blog', main: 'https://{blog}.{domain}/feed' }], {
  hosts: { tenant: ['example.com', 'example.co.uk'] },
})

blogs.readUrl('https://alice.example.co.uk/feed')?.values
// { blog: 'alice', domain: 'example.co.uk' }
```

The last label of a host of several is the tenant domain, whatever its name, so `https://{blog}.{tld}/feed` reads `tld` the same way.

## Templates

A template is a full URL written in the [RFC 6570](https://www.rfc-editor.org/rfc/rfc6570) URI Template syntax. Builds follow the RFC and are checked against its own test suite, and the few places urlmason departs from it are [listed below](#where-it-differs-from-rfc-6570). Each placeholder reads from and builds into its own part of the URL:

| Placeholder | Takes | Example |
| --- | --- | --- |
| `{name}` | One host label, path segment or query value | `https://{blog}.example.com/posts/{id}` |
| `{/name*}` | One or more path segments | `https://example.com/docs{/path*}` |
| `{?a,b}` | Query names a URL may carry, on a URL with no query | `https://example.com/feed{?page,limit}` |
| `{&a,b}` | The same, behind a query the template writes, or under `fragmentPairs` behind the pairs of a fragment | `https://example.com/feed?alt=rss{&page}` |
| `?name{id}` | A value inside the name of a flag, a pair with no value | `https://example.com/spip.php?article{id}` |
| `{?name*}` | Every pair no other part of the template names, as a map, or `{&name*}` behind a query the template writes | `https://example.com/search{?q,query*}` |
| `{name}` as the scheme | The URL's scheme | `{scheme}://example.com/feed` |
| `{name}` as the whole host | A host the table lists | `{scheme}://{host}/feed` |
| `{name}` as the last label of a host | A tenant domain the table lists | `https://{blog}.{domain}/feed` |
| `{/base*}` | Keyword: the folder a site sits in, possibly empty, which a read on the table's own hosts takes only empty | `{scheme}://{host}{/base*}/feed.php` |
| `{/tail*}` | Keyword: any segments at the end of the path, possibly empty | `https://example.com/{user}{/tail*}` |
| `{+name}` | Path or fragment text as written, slashes included, up to the next fixed text | `https://example.com/raw/{+path}/feed.xml` |
| `{+name}` | At the end of a template with no query or fragment, the rest of the URL | `https://example.com/proxy/{+url}` |
| `{#name}` | The whole fragment as written, at the end of a template | `https://example.com/{page}{#section}` |

A placeholder's job in the scheme, the host and the query comes from where it sits, so any name works there, as `{?extra*}` for a passed query, and a name like `host` in the path is an ordinary value. `base` and `tail` are the two keywords: `{/base*}` goes only right behind the host and `{/tail*}` only at the end of the path, and a template that writes either name anywhere else throws. `{/tail*}` reads whatever follows without returning it as a value, so a URL with segments behind the tail is never exact and gets no main URL. An alias whose main URL has no `{/tail*}` drops the tail, as it drops any value the main URL does not write, so `/app/{id}{/tail*}` under the main `/app/{id}` gives `/app/10` for `/app/10/Counter_Strike` and `/app/10/`.

<details>
<summary>Values, lists and maps</summary>

A value may be a string, a list or a map. A list in a slot of one value is written as its items joined by commas, and a map as its names and values joined by commas, as RFC 6570 writes them. A name keeps one shape everywhere in a table, one value, a list or a map, so `{/path*}` in one row and `{path}` or `{?path}` in another throw when the table is defined, since values read from the first would build the second joined. A row reads a URL only when every value passes its checks, and builds a URL only from values that do.

</details>

<details>
<summary>Templates refused at define time</summary>

A template a table could not read back throws when the table is defined. Two values with no fixed text between them, as `{first}{second}`, have no place where one ends, so they throw, while `{slug}-{id}` and a value in front of a list, as `{user}{/tail*}`, read fine. Two lists with only values between them, as `{/a*}/{v}{/b*}`, throw for the same reason, while `{/base*}{/path*}` reads fine. A list in the query, a fixed `.` or `..` segment, a port or a user in the host, a host label that holds a value beside text outside ASCII, a brace outside a placeholder, and a name every object holds, as `{constructor}`, throw too. A brace meant as fixed text is written escaped, as `%7B` and `%7D`, and builds as [the encoding](#encoding) writes it in that part, so a pretty build of `?q=%7Bid%7D` is `?q={id}`. `{+name}` throws in the host or the query, beside `{/tail*}`, and beside a list other than `{/base*}` or one right in front of it, and `{/tail*}` throws in a path with a list other than `{/base*}`. `{/base*}` behind a host other than one placeholder throws, and so does a host of several labels that ends in a placeholder, on a table without `hosts.tenant`.

</details>

### Rows

```typescript
const pages = defineTable(
  [
    { key: 'post', main: 'https://example.com/{year}/{slug}' },
    // A row the table builds but never reads.
    { key: 'home', main: 'https://example.com/', isBuildOnly: true },
  ],
  {
    checks: { year: /^\d{4}$/ },
  },
)
```

Rows are read in the order written, and the first row that reads a URL wins. So a stricter row goes above a looser one that would read its URLs too, as `/feed?format=rss` above `/feed?format={format}`. A build goes through a key's rows in order and writes the first URL the values fill: a row's main URL, then its aliases, then the next row.

A row holds its `key`, its `main` URL and its `aliases`. `isBuildOnly` marks a row the table builds and never reads, and a row can add [its own `checks`](#row-checks-and-pattern-rules) beside the table's. Two rows can share a key, such as the Atom and the RSS feed of one blog. `variant` tells a row from another of its key with the same placeholders, and a build picks it through `select`, as `(row) => row.variant === 'rss'`. A row may carry fields of its own, such as a `format`, which `select` and a read's `row` see. `table.rows` holds a copy of each row, for code that walks a whole table.

<details>
<summary>How the templates of a row are ranked</summary>

Inside a row, a template without an open end, `{/tail*}` or a `{+name}` that takes the rest of the URL, goes before one with it, and of two with one, the one with more segments in front of it. Then the one that writes more query parameters, as `alt=rss`, `id={id}` or a flag with a value in the name, while `{?a,b}` names don't count. Then one that writes a fragment, then the one with more fixed text in its host, path and values, so `/posts` before `/{id}`. The scheme and the parameter names don't count, since a read takes either scheme and a parameter by its name. So an alias that spells a URL more strictly than its main URL reads it first, whatever order the row lists them in.

</details>

### Checks

A check says which values a placeholder takes. A value that fails its check is neither read nor built, and a list is checked as its segments joined by `/`, as `news/tech`:

```typescript
const reserved = ['about', 'login', 'settings']
const locales = ['en', 'de', 'pl']

const pages = defineTable(
  [
    { key: 'docs', main: 'https://example.com/{locale}/docs' },
    { key: 'user', main: 'https://example.com/{user}' },
  ],
  {
    checks: {
      // A pattern, anchored at both ends.
      id: /^\d+$/,
      // A list of the values a slot takes.
      locale: (value) => locales.includes(value),
      // A list of the values it never takes.
      user: (value) => !reserved.includes(value),
    },
  },
)

pages.readUrl('https://example.com/login')
// undefined
```

A list that only says yes or no to a value belongs here, in the table. A list that changes the URL, as a map from one name to another, stays in the code that calls the table.

<details>
<summary><a id="row-checks-and-pattern-rules"></a>Row checks and pattern rules</summary>

A row can add its own `checks` beside the table's, and a function there also gets the row's other values, as `(date, { host }) => …`. A value the URL or the build leaves out, such as an optional query name, is missing there. A row check or a value case mark that names a value none of the templates writes throws when the table is defined, while the table's checks may name more, so one set of checks can serve several tables. A pattern throws unless it's anchored at both ends with no `g` or `y` flag, and so does one with a backreference or a named group, since it is joined with the table's other patterns. A value that shares a path segment with another stays in that segment even where its pattern takes a slash, as `^\S+$` for `{slug}` of `{slug}-{id}`, under the [`slashRun` mark](#definetablerows-options) too.

A pattern also decides where values that share a part of the URL split, as `{name}-{id}`, and keeps its letter case there. With `name` checked by `/^[a-z-]+$/` and `id` by `/^[A-Z0-9-]+$/`, `/my-post-AB-12` reads `my-post` and `AB-12`, under `textCase` too. A pattern with the `i` flag splits in either case. A template that splits by such a pattern spelling a letter and by one without the flag splits every part in either case.

</details>

### Hosts

`hosts.exact` lists the hosts a host of one placeholder stands for. `hosts.tenant` lists the domains that tenants live under, which the last label of a host of several stands for. `hosts.subdomain` lists domains that a host of one placeholder stands for together with every host under them, so `example.com` covers `player.eu.example.com` too. An entry is a string, a pattern, which takes the whole host with or without its anchors, or a function that takes a host.

<details>
<summary><code>www</code> and hosts outside ASCII</summary>

A host reads as the row writes it, and with or without `www` in front only under the [`hostWww` and `tenantWww` lenient marks](#definetablerows-options). `isWwwTenant` lets `www` be a tenant, so `www.example.com` reads on `https://{user}.example.com/feed`.

A host reads as a parsed URL spells it: in lowercase, with a label outside ASCII in punycode, and without one dot at its end, so `example.com.` reads as `example.com` and `example.com..` reads nothing. A host in a template or a string entry can be written either way: a template on `bücher.example` reads `https://bücher.example/` and `https://xn--bcher-kva.example/` alike, and a build writes the punycode. A pattern or a function sees the host only in that form, and a pattern tests it with its own flags in a read and in `isOwnHost` alike, so `/^Example\.com$/i` takes `example.com` and `/^Example\.com$/` takes no host. A host that ends in a dot in a template or a string entry of `hosts` throws when the table is defined, since no host read ends in one.

</details>

### Limits

A URL part that holds two or more values, such as `{slug}-{id}` in one segment, is read only up to 1,000 characters.

<details>
<summary>Why reads stop at 1,000 characters</summary>

Values side by side can be split in many ways, and the limit keeps a crafted URL from taking long to read. The same limit holds for a path with two lists or a list and a `{+name}`, and for a path or a fragment with two `{+name}` values or a `{+name}` with a value behind it, as `{+path}.{format}`.

</details>

## Encoding

Builds come in two spellings, picked per call with `{ encoding }`:

- **`pretty`, the default,** decodes an escape wherever the raw character reads the same, so `Ann Lee!` builds `/@Ann%20Lee!/feed` and `Hello%21` builds `Hello!`. A character that would change what a server reads stays escaped, so `c++` and `c%2B%2B` both build `c%2B%2B`, since a raw `+` can read as a space. A raw `+` a URL wrote in a path stays through [its raw value](#plus-signs).
- **`strict`** writes a value as RFC 6570 does, encoding everything outside the unreserved characters, so the same value builds `/@Ann%20Lee%21/feed`.

Fixed text the template writes follows the same rule as values, in every part, but a raw character in it stays as the template writes it, `+` included, so `?a+b=1` builds `?a+b=1`. A stray `%` builds `%25`.

<details>
<summary>Escapes each encoding keeps</summary>

A pretty build keeps an escape, in uppercase hex, of `%`, `#` and `+` in every part, of `&` and `'` in a query, of `=` in a query name, and of `/`, `?` and `\` in a path and a fragment value. It also keeps the escape of a character a parser escapes itself in the part, as `%7B` in a path, and one that decodes to no character, as `%E0%A4` of a cut-off `अ`. So `?q=%7Bid%7D` builds `?q={id}`, `?q=a%26b` builds `?q=a%26b` and `/a%72chive` builds `/archive`.

A strict build keeps the escapes fixed text writes, but decodes one of a letter, a digit or `-._~`, which RFC 3986 makes the same as the character, and escapes every character RFC 3986 keeps out of the part. So `?q=[x]` builds `?q=%5Bx%5D`, `/a|b` builds `/a%7Cb` and `/a%72chive` builds `/archive`.

</details>

<details>
<summary>Main URLs under each encoding</summary>

`getMainUrl` takes the same option. Pretty writes each value from the URL's own spelling by the pretty rule, so `/notes/Hello%21` gives `/notes/Hello!`, while `/notes/c++` and `/notes/c%2B%2B` stay as they are, as [plus signs](#plus-signs) do. A list and a passed query follow the same rule, so `/labels/a%3Ab` gives `/labels/a:b` while `/labels/a%2Fb` stays. A reserved value stays as the URL spells it, since it reads as written. Strict builds the main URL from the values it reads, so a strict main URL equals a strict build of the same values. A value that moves to another part of the URL, as from the query into the path, is written as a pretty build writes it there, so `?id=a%3Ab` moves into the path as `/a:b`. So does a plus, so `?cat=c%2B%2B` gives `/c%2B%2B`.

</details>

<details>
<summary>Query order</summary>

A query is written in the order the template writes it, then every other pair in the order the URL or the passed map gives it. Two URLs that differ only in that order stay two spellings, and trousse's `normalizeUrl` with `sortQueryParams` gives them one.

</details>

### Plus signs

Servers split on a raw `+` in a path. Some read it as a space and some as a plus, so only the URL's own spelling says which. Pretty keeps a raw `+` and a `%2B` in a path or fragment value as the URL writes them:

- `getMainUrl` keeps both, so `/tag/Hyde+Park` and `/tag/Hyde%2BPark` are two main URLs.
- `readUrl` returns `rawValues`, each value as the URL spells it, as `{ tag: 'Hyde+Park' }`, a list as its segments and a passed query as a map. A URL behind an open tail and a base read on any host have them too. Values that share a segment, a host label, a query value or a fragment split where `values` split, so `art-deco%2D12` on `/{slug}-{id}` spells `{ slug: 'art-deco', id: '12' }`.
- `buildUrl` takes `{ rawValues }` and writes a path or fragment value as its raw value does, where the raw value decodes to the value. A value changed after the read, as one lowercased, builds as if it had none. Where the building table's [`valueCase` mark](#definetablerows-options) writes the value in lowercase, a raw value that differs from it only in ASCII letter case is written in lowercase too, so a raw `C+Plus` builds `c+plus`.

```typescript
const pages = defineTable([{ key: 'tag', main: 'https://example.com/tag/{tag}' }])
const tagFeeds = defineTable([{ key: 'tag', main: 'https://example.com/tag/{tag}/feed' }])
const match = pages.readUrl('https://example.com/tag/Hyde+Park')

tagFeeds.buildUrl('tag', match?.values, { rawValues: match?.rawValues })
// 'https://example.com/tag/Hyde+Park/feed'

tagFeeds.buildUrl('tag', match?.values)
// 'https://example.com/tag/Hyde%2BPark/feed'
```

The raw values are keyed by value name, so values from several reads can carry the raw values of each. A value built into a query writes a `+` as `%2B`, since a query reads a raw `+` as a space. Strict writes `%2B` everywhere, as RFC 6570 does.

### Where it differs from RFC 6570

RFC 6570 defines how a template builds a URL. Reading one back is urlmason's own:

- A template is a full URL, and each placeholder reads from one part of it.
- A name may hold a hyphen, as `{node-id}` or `{?max-results}`, since platforms write them that way.
- `{?a,b}` ends a URL with no query, and `{&a,b}` one behind a query.
- An empty value or a list with no item builds no URL outside the query's optional names, and an empty path segment is never read as a value.
- `{+x}` reads its value as written, and a list right in front of it shares its segments with it.
- A template may write a fragment, and then reads only a URL that carries it. Under the `fragmentPairs` mark, a fragment of pairs reads as a query does.
- A value inside the name of a flag stops at a slash.
- A name holds one value, even where a template or a URL gives it twice.
- `{?query*}` and `{&query*}` read every pair the template doesn't name into a map.
- Operators beyond these, such as `{.x}`, `{;x}` and `{x:3}`, are refused when a table is defined.

<details>
<summary>Empty values and empty segments</summary>

An empty value builds no URL in a host label, a path segment, a fixed query value, a flag or a `{+x}`, and neither does a list with no item, so a missing value never builds a URL that names nothing. A list leaves its empty items out, so `['a', '', 'b']` builds `/a/b` in `{/p*}` and `a,b` in `{p}`, and a string given to a list is read as segments joined by `/`.

An empty path segment is never read as a value. A URL reads only the slashes its template writes, so `example.com//feed/12` reads no `/feed/{id}` and `example.com//12` no `/{id}`, while `https://example.net/{/tags*}` reads the `//news` it builds. The `slashRun` mark reads a run of slashes as one. A `{+x}` keeps an empty segment as written, and a base or a list never holds one.

</details>

<details>
<summary><a id="reserved-values-and-lists-in-front-of-them"></a>Reserved values and lists in front of them</summary>

`{+x}` sits in the path or the fragment and reads its value as written, never decoded. In front of fixed text it takes the shortest text that lets the whole URL read. At the end of a template with no query and no fragment it takes the rest of the URL, query and fragment included, so a URL inside a URL comes back whole. A strict build writes it as RFC 6570 does, so `a b` builds `a%20b` and `|` builds `%7C`, and the URL reads back the escaped text. A pretty build writes `|` as it is, and `\`, `^`, `{` and `}` in a fragment too. Both write a character no URL holds raw, as a space, `é` or a bare `%`, escaped, so `a b` builds `a%20b`, which reads back as `a%20b`.

A `{x}` value reads `%7C` as `|`, but a `{+x}` or `{#x}` value reads as written, so `a%7Cb` and `a|b` are two values there. A strict main URL writes `|` as `%7C`, so a `{+x}` or `{#x}` value holding `|` gets no strict main URL, unless the table or the row sets `pipeEscape`. Under it the strict main URL of `/p/a|b/feed` is `/p/a%7Cb/feed`, which reads back `a|b`, and the pretty main URL of `/p/a%7Cb/feed` is `/p/a|b/feed`, as a pretty build writes it.

A list right in front of a `{+x}`, as `{/options*}/{+source}`, shares its segments with it. A read takes the first split every check passes, and the value with the check takes all it can: a checked list its most segments, and the value behind an unchecked list the fewest list segments. A table throws where neither of the two has a check.

</details>

<details>
<summary><a id="fragments-flags-and-repeated-names"></a>Fragments, flags and repeated names</summary>

A template may write a fragment, as `#!/video/{id}` or `{#x}`, and then reads only a URL that carries it. A value in it stops at a slash, as in a path, and `{+x}` and `{#x}` read as written. A template without a fragment reads a URL whatever its fragment.

Under the `fragmentPairs` mark, a fragment of only `name=value` pairs, as `#t={t}`, `#t={t}&end={end}` or `#t={t}{&end}`, is read as a query is. Without it, the fragment is fixed text, as every other fragment is, so `#t={t}` reads `#t=30&end=60` as `t` of `30&end=60`, and `{&a,b}` in a fragment throws. Each pair reads by its name, in any order, beside pairs the template does not name, so `#end=60&t=30` and `#x=1&t=30&end=60` read `t` and `end` under `#t={t}{&end}`, and `#end=60` reads nothing, since `t=` is written as fixed text. A name and a value decode as a fragment value, so a raw `+` reads as a plus and stays one, as [Plus signs](#plus-signs) has it, in the template's fixed text too. A fixed pair tells rows apart as a fixed query pair does, so beside `#t={t}`, `#t={t}&mode=clip` reads `#t=30&mode=clip` and `#t=30&mode=other` reads nothing. A build writes the pairs in the template's order, and a main URL writes only the template's own. The `ampersandEntity` and `semicolonSeparator` marks split the pairs as they split a query's. A fragment that opens with a `?`, as `#?secret=abc&t=30`, reads its pairs as lenient, not exact, and its main URL drops the `?`. A name holds the `!` of a hashbang in front of it, so `#!v={id}` reads `#feature=related&!v=abc`. A `{&…}` name of the fragment pairs is no name the query writes, so `?end=1#t={t}{&end}` throws, while `?t=1#t={t}` is two pairs of their own. A name with no `=` beside pairs, as `#t={t}&muted`, throws under the mark, while `muted=` is a pair, read as a flag is. An empty part, as of `#t={t}&`, is left out, as the query leaves it out, and a part that is neither a pair nor a name, as `#!/video/{id}&autoplay=1`, keeps the fragment fixed text. `{&a,b}` goes in a fragment only behind its pairs, and a name with a slash or a `?`, as `#/watch?v={id}`, keeps the fragment fixed text.

A value inside the name of a flag stops at a slash, as in a path, so a value with a slash builds a URL the table does not read, as `?a/b`. Two flags whose names start alike each read their own pair, and a flag given twice reads as not exact, as does one written with an equals sign, as `?xml=`, whose main URL writes `?xml`.

A name holds one value, as RFC 6570 builds it. A template may write a name twice, as `/{user}/{user}`, and a URL may give a query name the template takes twice, as `?q=cats&q=cats`. Either reads only when every copy holds the same value, so `/alice/bob` and `?q=cats&q=dogs` read nothing. Servers differ on which copy of a query name they use, PHP the last, others the first or all of them, so urlmason picks none, and a `{&query*}` map keeps every copy in order for the caller to apply its server's rule. Copies of a name the `valueCase` mark covers hold the same value in any letter case, so `/Alice/alice` reads `alice`. A list in place of the one value would build back as `/alice,bob/alice,bob`.

</details>

<details>
<summary>Query maps</summary>

`{?query*}` and `{&query*}` read every pair the template doesn't name into a map, a name given twice as a list of its values, so a URL read and built again keeps every pair.

A map that holds a name the template writes itself writes that pair after the template's own, as `?q=cats&q=dogs`, which the table does not read.

</details>

## API

### `defineTable(rows, options?)`

Checks the rows and returns a table. A template it can't read throws here, so a table that defines reads without throwing, and builds without throwing for a key it holds. The templates compile on the table's first read or build, so a module of many tables loads fast and pays only for the ones it uses.

```typescript
const table = defineTable(rows, {
  hosts: {
    exact: ['example.com'],
    tenant: ['example.org'],
    subdomain: ['example.net'],
  },
  // `www` as a tenant.
  isWwwTenant: true,
  // A check per placeholder: a pattern anchored at both ends, or a function.
  checks: { id: /^\d+$/, locale: (value) => value.length === 2 },
  // The spellings read beside the template's, each described below.
  lenient: {
    valueCase: ['user'],
    textCase: true,
    trailingSlash: true,
    semicolonSeparator: true,
    ampersandEntity: true,
    fragmentPairs: true,
    pipeEscape: true,
    hostWww: true,
    tenantWww: true,
    slashRun: true,
  },
  // A build that gets no scheme writes https.
  defaults: { scheme: 'https' },
  // A rewrite keeps no query parameter the row does not name.
  isQueryKept: false,
  // A rewrite keeps no fragment the row does not write.
  isFragmentKept: false,
  // A row that refuses a URL passes it to the next row.
  isFallThrough: true,
})
```

`defaults` holds a value per placeholder name, for a build whose values would otherwise build no URL. So `{scheme}://{user}.example.com/feed` with `{ user: 'alice' }` builds `https://alice.example.com/feed`. A value the caller passes wins, then one a page gives through [`forSite`](#tableforsiteurl), then the default. The values alone pick the row, so a default never moves a build to another one, and the defaults then fill what the values leave out of it, as `{?lang}`. Where no row builds from the values alone, the defaults pick the row too. A build a table check refused stays refused. A scheme default other than `http` or `https` throws. A read returns no default, and a main URL on `{scheme}` keeps the scheme of its URL.

<details>
<summary><a id="query-parameters-and-fall-through"></a>Query parameters and fall-through</summary>

`isQueryKept` is `true` when left out, so a rewrite keeps every query parameter of a row that names none. A row that writes `{?a,b}` keeps only those names, and one with `{?query*}` keeps every pair.

`isFragmentKept` is `true` when left out, so a rewrite keeps a fragment its row does not write. With `false`, `https://example.com/embed/a1b2c3#t=24` under `https://example.com/embed/{id}` gives `https://example.com/embed/a1b2c3`, while a row that writes `{#section}` or a fixed `#!/` keeps writing it. A URL whose fragment the main URL drops is still an exact match, as one whose query parameters it drops is.

`isFallThrough` is for page tables: a row that refuses a URL, by a check or by a parameter that tells rows apart, passes it to the next row that fits, of any shape. A value of such a parameter that no row lists reads nothing, so beside `/feed?alt=rss` and `/{page}`, `/feed?alt=atom` is no page named `feed`. Without it, a URL a check refuses goes on only to rows of the same shape and to the other templates of its row that name every value the check refused, which the check sees again. [`findHiddenRows`](#findhiddenrowstable) finds the rows that hides.

</details>

Each lenient mark reads another spelling of a URL as its template's. A read that needed a mark is a lenient match and never an exact one, and `getMainUrl` writes the template's spelling, or for `valueCase` the value in lowercase:

- `trailingSlash` reads a URL with or without a trailing slash, where the template's path ends in fixed text, one value or a list. Without it, `/feed/` reads only where a template or an alias writes `/feed/`.
- `textCase` reads the text of the templates outside placeholders, the path, query names, fixed values and the fragment, with the letters A to Z in either case, so `getMainUrl` respells `/Rss.aspx` as `/rss.aspx`, `format=RSS` as `format=rss` and `#!/Feed` as `#!/feed`. A letter outside them reads only in the template's case, so `/CAF%C3%A9` reads under `/café` and `/caf%C3%89` reads nothing. Without it, `/Rss.aspx` reads only where a template or an alias writes `/Rss.aspx`, since a server can treat path letters as case-sensitive, and `format=RSS` beside an alias of a row that writes `format=rss` reads nothing either.
- `valueCase` lists the values read with the letters A to Z in either case, which the main URL writes in lowercase, as `alice` for `/Alice/feed`, while a letter outside them keeps its case, as `cafÉ` for `/CAF%C3%89`, with an escaped letter or digit written as itself, as `abdc` for `AB%44C`. A value whose check refuses it in lowercase stays as written, as `en-US` under `/^[a-z]{2}-[A-Z]{2}$/`. A `{+x}` or `{#x}` value reads as written, so naming one throws.
- `semicolonSeparator` reads `;` between query pairs as `&`.
- `ampersandEntity` reads `&amp;` between query pairs as `&`, as a URL copied out of HTML spells it, and so the numeric `&#38;` and `&#x26;` with any zeros, as `&#038;`, and `&%23038;`, where the `#` is percent-encoded. A run of them behind one `&`, in any order, reads as one `&`, as a URL escaped twice or more spells it, as `&amp;amp;` and `&amp;#038;`. The `#` of `&#038;` reads as part of the `&`, not as the start of a fragment. No other reference reads, so `&#39;`, `&%2339;` and a named one such as `&pretty;` stay as written, and only lowercase `amp;` reads. Only a reference behind another pair reads, so a first pair that opens with one, as `?amp;b=2`, keeps it and the URL gets no main URL.
- `fragmentPairs` reads a fragment of only `name=value` pairs as a query, by name and in any order, as [Fragments, flags and repeated names](#fragments-flags-and-repeated-names) describes. It changes what a template means, not how a URL is spelled, so a read it takes stays exact. Without it, a fragment is fixed text.
- `pipeEscape` reads `%7C` and `%7c` as `|` in a `{+x}` or `{#x}` value, so a [strict main URL](#reserved-values-and-lists-in-front-of-them) that writes `|` as `%7C` reads back.
- `hostWww` reads a host the row writes or `hosts` lists with or without `www` in front, apex or subdomain, so `www.blog.example.com` reads on `blog.example.com` and `example.com` on `www.example.com`. Without it, a host reads only as the row writes it, so leave it off for a platform whose `www` host is another site or none. A `www` host read only through it is read as the host without `www`, so a `{host}` value, its check and the main URL hold `example.com` for `www.example.com`. A host the row writes or `hosts` lists with `www`, or one under a `subdomain` entry, keeps it.
- `tenantWww` reads `www` in front of a tenant label as that tenant, so `www.alice.example.com` reads as the tenant `alice` and the main URL drops `www`. A tenant domain's certificate covers one label, so only the host without `www` serves the tenant.
- `slashRun` reads one or more slashes for each slash a template writes in its path, at its start, between segments and between the items of a list, so `//feed/12` and `/feed//12` read as `/feed/{id}` and the main URL writes `/feed/12`. A template that writes `//` itself, as `https://example.net/{/tags*}`, reads `//news` as exact and `/news` and `///news` as lenient, and a `{+x}` keeps a run in its value as written. Without it, a URL reads only the slashes its template writes, so `example.com//feed` reads no `/feed`.

<details>
<summary>How lenient marks combine</summary>

`trailingSlash`, `pipeEscape` and `slashRun` also go on one row, and a row's mark wins over the table's, so `{ trailingSlash: false }` turns it off there. A row's `slashRun` covers only the path its template writes, so a run inside a base reads under the table's mark, as `/en//announcements` for the base `['en', 'announcements']`. A mark that changes nothing, as `valueCase` on a value already in lowercase, leaves the read exact.

Under `trailingSlash` and `slashRun` together, a run of slashes at the end of a path reads as the template's trailing slash or none, so `/feed//` reads as `/feed` and `getMainUrl` writes `/feed`. Under `trailingSlash`, a row reads the other slash in its turn, so `/feed/rss/` reads `/feed/rss` before a later `/feed{/path*}` does. Only a template of its shape that writes the URL's slash goes ahead of it, as `/p{id}/` does for `/p1/` behind `/p{id}`.

Every mark lets a template read a URL in its turn, so a template that reads it under the mark goes ahead of a later one that reads it as written, an alias of the same row included. Under `slashRun`, an alias `/legacy/{+raw}` reads `//legacy/x` as `x`, the way it reads `/legacy/x`, before its main `/{+raw}` can read it as `/legacy/x`.

A `valueCase` mark on a value that shares its part of the URL with another value throws when the table is defined, and so does a row that writes `;` in its query under `semicolonSeparator`, or a name `ampersandEntity` would read as another, as `amp;b`.

</details>

### `table.readUrl(url, options?)`

Returns the row a URL is and its values, or `undefined`. A value reads decoded, but for a `{+x}` or `{#x}` value and an escape that decodes to no character, which read as written.

- `isAliasMatch` says the URL matched an alias.
- `isExactMatch` says the URL is written as the row writes it: in the same letter case, with the same trailing slash, each own parameter once and no mark needed.
- `isLenientMatch` says a lenient mark was needed, as for `/Alice/feed/` lowercased to `alice` by the `valueCase` mark, and such a read is never exact. A URL behind an open tail, which is never exact either, still says whether it needed a mark.
- `rawValues` holds each value as the URL spells it, for a build to [keep a raw `+`](#plus-signs).

<details>
<summary>When a read is exact</summary>

A platform can answer any other spelling with another feed. A URL with an escape such as `al%69ce`, or with pairs added or in another order can still be exact. So can one that writes an escape of the fixed text in lowercase hex, as `/caf%c3%a9` for `/café`. A URL under a scheme its row does not write is not, since its main URL writes the row's scheme, and a read under any host or a base never is. Nor is a URL with fixed text written with an escape, such as `q=by%3Aalice` for `q=by:{user}` or `/%74opic` for `/topic`, or a parameter given twice with one value. Its main URL writes the template's spelling and writes each value by the pretty rule, so `/c%2B%2B` stays `/c%2B%2B`. A query name escaped where the template writes it raw, as `?%74ype=rss` for `?type=rss`, gets no main URL, since servers read an escaped name differently. That holds for fixed text with an escaped reserved character too, so `/topic%3A12/c%2B%2B` on `/topic:{id}/{slug}` comes out `/topic:12/c%2B%2B`.

</details>

<details>
<summary>Reads on any host</summary>

With `{ isAnyHost: true }`, a row whose host is one placeholder reads a URL on any host, under the folder its path shows, and `{ base }` names that folder, as `'/forum'` or `['forum']`, in any letter case and with either trailing slash. The scheme and the host are read under the names the row's template gives them, so a row that writes `https` reads no scheme. The Quick start [reads a forum on any host](#read-a-url-on-any-host).

</details>

### `table.buildUrl(key, values, options?)`

Builds the first URL the values fill, or `undefined`. The key's rows are tried in order, each row's main URL before its aliases. A value that would move the URL to another host or scheme returns `undefined`. The table's [`defaults`](#definetablerows-options) fill what the values leave out of the row they pick, and pick the row where the values alone build none. `{ select }` limits the rows to the ones a function picks, `{ encoding }` picks the spelling, and `{ rawValues }` keeps [a raw `+`](#plus-signs) a URL wrote. A key no row holds throws, which the typecheck catches where the rows spell their keys out.

<details>
<summary>Values a build refuses</summary>

A build writes what the template writes for the values given. A URL that does not parse, as one with a space in its host, is left out, and the other templates of the row still build. A value a check refuses still builds nothing, and so does a template the values do not fill. A value can move the URL, so `/posts/{id}` with `..` builds `/posts/..`, which a parser reads as `/`. A built URL can read back as other values, so `/go/{+target}` with `a b` builds `/go/a%20b`, which reads as `a%20b`. A string given to a passed query, as `{?extra*}` with `'hello'`, builds `?extra=hello`, which reads as the map `{ extra: 'hello' }`. An empty optional value, as `{?a}` with `''`, builds `?a=`, and both `?a=` and `?a` read back as `''`. A row of the same key that reads the built URL first reads it back in its own values, so `?channel_id={channelId}` with `UCabc` builds a URL a row `?channel_id=UC{channel}` reads as `{ channel: 'abc' }`. A URL another key reads builds too, so a `{page}` of `feed` builds the URL of a fixed `/feed` row. The checks see each value as given, so `a%20b` is checked as `a%20b` and `Alice` in a host as `Alice`. A value that fails its check and one outside the types, such as a nested map or text cut inside an emoji, return `undefined`. The build doesn't fall back to an alias that has no place for the value, so a page that fails its check never builds the home feed. A value that only a row's own check refuses skips that row and moves on to the next one.

</details>

### `table.buildUrls(key, values, options?)`

Builds every spelling the values fill of the first row that has one: its main URL, then each alias, each URL once. It refuses the same values `buildUrl` does, with an empty list.

### `table.getMainUrl(url, options?)`

Rewrites a URL to its row's main URL, written as a URL parser writes it. Every main URL is written from the row's main template, one of a URL its main template reads too. So `/feed?` gives `/feed`, `?sort=new&&page=2` gives `?sort=new&page=2` and `/caf%c3%a9` under `/café` gives `/caf%C3%A9`. The main URL of a main URL is itself. The scheme and the host are the ones the main URL's template writes, so `http://example.com/feed` writes `http` for an `https` URL too, and `{scheme}://www.example.com/feed` keeps the URL's scheme and writes `www`. It returns `undefined` for a URL the table doesn't hold or can't rewrite safely, such as a URL with credentials. A main URL that another row of the key reads first by its own main template, as `/us/podcast/{id}` beside `/{locale}/podcast/{id}`, is written as that row writes it. It takes `isAnyHost` and `base` as `readUrl` does, and writes the main URL on the URL's own scheme, host, port and base, but where the main URL writes a scheme of its own. A row whose main URL writes a host of its own gets none there.

### `table.hosts`

Lists the hosts the table reads, for a caller that matches markup by host, as a selector of embeds. It holds each host a row writes, then every entry `hosts` lists, each once. A host with a placeholder gives the domain of its fixed labels, as `example.com` of `{user}.example.com`, so a host the table reads is one of the strings or ends in one after a dot. A pattern or a function entry is listed as given, for the caller to test a host with or leave out. A host of one placeholder, a host with a single fixed label behind its last placeholder, as `www.{name}.com`, and a build-only row's host list nothing. Under `hostWww` a `www` host a row writes or `hosts.exact` lists is followed by the host without `www`, as `example.com` after `www.example.com`, since a read takes both.

### `table.isOwnHost(url)`

Returns whether a URL is on a host the table reads, whatever its path: a host `hosts` lists or a row writes, with `www` in front where a read takes it. It answers as `readUrl`'s host check does, so the bare tenant domain, as `example.com` for `{user}.example.com`, is no host of the table, since no row reads a URL on it. `www.example.com` is one where `www` can be a tenant, and `www` in front of a tenant label is one only under `tenantWww`. A host of one placeholder, on a table with no `hosts`, a build-only row's host and a URL that doesn't parse all return `false`.

### `table.forSite(url)`

Returns `buildUrl` and `buildUrls` with the scheme, a host of one placeholder and the last label of a host of several filled from a page's URL, whatever their names.

<details>
<summary>Which values a page fills</summary>

The last label is filled only from a domain `hosts.tenant` lists: the page's host itself, so a page on `example.com` fills it too, or its nearest listed parent domain. A page on a domain the list doesn't name fills nothing, so a build needs the domain given among the values. A placeholder elsewhere is left to the values given, whatever its name. A template whose check refuses a value the page filled in, and the values given leave alone, builds nothing, and the key's other templates still build, as a feed on a fixed host for a page on a host the check refuses.

</details>

### `findHiddenRows(table)`

Returns the rows a check refusal hides in a table without `isFallThrough`: a row takes a URL first and its check refuses it, so a later row of another shape that reads it is never tried. Each entry holds the `key`, the refusing `row` and its `template`, the `hiddenRow` and its `hiddenTemplate`, and the `url` that shows it, one per pair of rows. It takes a wrapper that spreads the table into its own object, as `{ ...table, getPageUrl }`, as the table. It reads one URL built from sample values per template, so it can miss a hidden row, and it runs only when called, so a test asserts `expect(findHiddenRows(table)).toEqual([])`.

## Thanks

- [uritemplate-test](https://github.com/uri-templates/uritemplate-test) suite checks every build urlmason shares with RFC 6570,
- [url-template](https://github.com/bramstein/url-template) checks builds on inputs the suite lacks.

Both run in the tests only, since they build URLs and urlmason also reads them.
