// The other spellings a platform reads as the same URL, each mark resting on a fetch.
export type UrlLenient = {
  // The placeholders whose value is read in any letter case. The main URL writes it in lowercase.
  // A table throws for one that shares a host label, path segment or query value with another.
  // Every marked value is lowercased, or none where a check refuses them in lowercase.
  valueCase?: Array<string> | undefined
  // The text of the templates outside placeholders, path, query names and fixed values, read in
  // any letter case. The main URL writes it as the template does.
  textCase?: boolean | undefined
  // A URL with or without a trailing slash, where the template's path ends in fixed text or one
  // value. The main URL writes the slash the template does.
  trailingSlash?: boolean | undefined
  // `&amp;` between query pairs read as `&`.
  ampersandEntity?: boolean | undefined
  // `;` between query pairs read as `&`. A row under it that writes `;` in its own query throws.
  semicolonSeparator?: boolean | undefined
  // A `?` behind the one that opens the query read as `&`, as a setting glued on with it. A row
  // under it that writes a second `?` in its own query throws.
  questionMarkSeparator?: boolean | undefined
  // A fragment of `name=value` pairs, as `#t={t}{&end}`, and flags beside them, read and built as a
  // query is, by name and in any order. Without it a fragment is fixed text.
  queryLikeFragment?: boolean | undefined
  // `%7C` and `%7c` read as `|` in a `{+x}` or `{#x}` value, as a strict main URL writes `|`.
  pipeEscape?: boolean | undefined
  // A host the row writes or `hosts` lists read with or without `www` in front, as
  // `www.blog.example.com` for `blog.example.com`, and read as the host without `www`, so a
  // `{host}` value and the main URL hold the host the row writes or `hosts` lists.
  hostWww?: boolean | undefined
  // `www` in front of a tenant label read as that tenant, as `www.alice.example.com` for
  // `alice.example.com`. The main URL writes the host without `www`.
  tenantWww?: boolean | undefined
  // One or more slashes read for each slash the path writes, as `/a//b` for `/a/b`. Without it a
  // URL reads only the slashes the template writes. The main URL writes the template's slashes.
  slashRun?: boolean | undefined
}

export type UrlRow<Key extends string = string> = {
  key: Key
  // The row's URL as a template: `{name}` is one host label, path segment or query value, and
  // `{/name*}` one or more path segments. The README's Templates section lists every form.
  main: string
  // Other URLs that serve the same thing, such as a legacy host, written as `main` is.
  aliases?: Array<string> | undefined
  // A row that is built and never read, such as a feed on a site's own domain, where nothing in
  // the URL names the platform.
  isBuildOnly?: boolean | undefined
  // A name that tells the row from another of its key with the same placeholders, which the
  // values cannot tell apart. A build picks it through `select`, as
  // `(row) => row.variant === 'rss'`.
  variant?: string | undefined
  // The row's own checks beside the table's, in the same forms: a value passes both. A function
  // also gets every value the row read or is built from, as `(date, { host }) => …`. A check left
  // undefined is no check.
  checks?: Record<string, UrlRowCheck | undefined> | undefined
  // The row's trailing slash, pipe escape and slash run marks over the table's, so
  // `{ trailingSlash: false }` turns it off.
  lenient?: Pick<UrlLenient, 'trailingSlash' | 'pipeEscape' | 'slashRun'> | undefined
}

// Names and their values, as `{ lang: 'en' }`. A slot of one value builds it as `lang,en`, a list
// slot as one `lang=en` segment per name, and a passed query as one pair per name. A name given
// twice holds a list, as `{ tag: ['a', 'b'] }`, written once per item.
export type UrlMap = Record<string, string | Array<string>>

// A value of one path segment, host label or query value is a string. A `{/name*}` value spans
// several path segments, so it is a list of segments, as `['a/b', 'c']`.
export type UrlValue = string | Array<string> | UrlMap

// A value left undefined is no value, so the URL it would fill is skipped.
export type UrlValues = Record<string, UrlValue | undefined>

// A host or domain entry a function decides, never given a port. An exact function gets the host
// as written, then without `www`, and a subdomain function the host, then each parent domain. A
// tenant function gets the domain under the tenant label, and in `forSite` each parent domain.
export type UrlHostCheck = (host: string) => boolean

export type UrlHosts = {
  // The exact hosts a host of one placeholder stands for. A pattern stands for one name across
  // suffixes, such as `/^example\.(?:com|de)$/`, anchored at both ends, and matches the host as
  // given or without `www`. A function stands for the hosts it accepts.
  exact?: Array<string | RegExp | UrlHostCheck> | undefined
  // The domains tenants live under: the last label of a host of several stands for one, and a host
  // of one placeholder for every one-label tenant under one. A pattern is anchored at both ends,
  // as `/^blogspot\.(?:com|com\.[a-z]{2})$/`, and a function stands for the domains it accepts.
  tenant?: Array<string | RegExp | UrlHostCheck> | undefined
  // The domains a host of one placeholder stands for together with every host under them, at any
  // depth, as `example.com` for `example.com`, `blog.example.com` and `a.b.example.com`. A pattern
  // and a function stand for the domains they accept.
  subdomain?: Array<string | RegExp | UrlHostCheck> | undefined
}

// A check sees a list value as its segments joined by `/`, as `a/b/c` for `['a/b', 'c']`.
export type UrlCheck = ((value: string) => boolean) | RegExp

export type UrlRowCheck =
  ((value: string, values: Record<string, string | undefined>) => boolean) | RegExp

export type UrlTableOptions = {
  hosts?: UrlHosts | undefined
  // Whether `www` can be a tenant, so `www.example.com` matches a `{user}.example.com` row.
  isWwwTenant?: boolean | undefined
  // A check per placeholder name: a function, as `{ locale: isLocale }`, or a pattern anchored at
  // both ends with no `g` or `y` flag, as `{ id: /^\d+$/ }`. A URL whose value fails its check is
  // neither built nor read.
  checks?: Record<string, UrlCheck> | undefined
  // A value per placeholder name for a build that gets none, as `{ scheme: 'https' }`. A value the
  // caller passes or a page's URL gives wins, the values alone pick the row where they build one,
  // and a read never returns a default.
  defaults?: UrlValues | undefined
  // Whether a rewrite to the main URL keeps the query parameters a row's main URL does not name.
  // A row that writes `{?a,b}` keeps only those names, and one with a passed query every pair.
  // With `false`, a row without either keeps none.
  isQueryKept?: boolean | undefined
  // Whether a rewrite to the main URL keeps a fragment no template of its row writes. A row that
  // writes `{#section}` or a fixed `#!/` keeps writing it.
  isFragmentKept?: boolean | undefined
  // The marks of every row.
  lenient?: UrlLenient | undefined
  // Whether a row that refuses a URL, by a check or by a parameter that tells rows apart, passes
  // it to the next row that fits in the order rows are read, of any shape. For page tables: a
  // feed table passes a URL a check refuses only to rows of the same shape.
  isFallThrough?: boolean | undefined
}

// How the rows whose host is one placeholder read a URL on any host: only those rows, `hosts` left
// aside, and never an exact read. The scheme, the host and a base that is not empty are read under
// the names the template gives them, and a row without `{/base*}` reads only an empty base.
export type UrlReadOptions = {
  // The folder the page lives under, as `/forum`. The URL's path starts with it, in any letter
  // case and trailing slash. It wins over `isAnyHost`.
  base?: string | Array<string> | undefined
  // Whether the URL shows the base: the shortest one under which a row with fixed text in its path
  // reads the URL, then the shortest under which any row does, up to eight segments.
  isAnyHost?: boolean | undefined
}

// The names of a `{?a,b}` or `{&a,b}` list, each as `?a`.
type QueryNames<List extends string> = List extends `${infer Name},${infer Rest}`
  ? `?${Name}` | QueryNames<Rest>
  : `?${List}`

// The names of a template's placeholders.
type TemplateNames<Template extends string> =
  Template extends `${string}{${infer Name}}${infer Rest}`
    ? (Name extends `${'?' | '&'}${infer List}` ? QueryNames<List> : Name) | TemplateNames<Rest>
    : never

// The templates of a row: its main URL and its aliases.
type RowTemplates<Row> = Row extends { main: infer Main extends string }
  ? Main | (Row extends { aliases: ReadonlyArray<infer Alias extends string> } ? Alias : never)
  : never

// The names every template of a union holds.
type CommonNames<Template extends string> = (
  Template extends string
    ? (names: TemplateNames<Template>) => void
    : never
) extends (names: infer Names) => void
  ? Names
  : never

// The keywords: the open tail is no value, and the base is absent where it is empty. A query name
// is absent where the URL leaves it out.
type TailName = '/tail*'
type BaseName = '/base*'
type QueryName = `?${string}`

type ValueName<Name> = Name extends `${'/' | '?'}${infer Bare extends string}*`
  ? Bare
  : Name extends `${'?' | '+' | '#'}${infer Bare extends string}`
    ? Bare
    : Name extends string
      ? Name
      : never

type NameValue<Name> = Name extends `?${string}*`
  ? UrlMap
  : Name extends `${string}*`
    ? Array<string>
    : string

// The values the templates of a key read: a `{/name*}` value a list, a passed query a map, every
// other name a string, and the open tail none. A query name, and a name only some templates hold,
// may be absent. A template the type does not spell out reads any value.
type TemplateValues<Template extends string> = string extends Template
  ? Record<string, UrlValue | undefined>
  : {
      [Name in Exclude<
        CommonNames<Template>,
        TailName | BaseName | QueryName
      > as ValueName<Name>]: NameValue<Name>
    } & {
      [Name in Exclude<
        TemplateNames<Template>,
        TailName | Exclude<CommonNames<Template>, BaseName | QueryName>
      > as ValueName<Name>]?: NameValue<Name>
    }

// The rows of one key, or every row where the rows do not spell their keys out.
type KeyRows<Key, Row> = [Extract<Row, { key: Key }>] extends [never]
  ? Row
  : Extract<Row, { key: Key }>

// The rows of one key a read can return, every one but the build-only rows.
type ReadRows<Key, Row> = Exclude<KeyRows<Key, Row>, { isBuildOnly: true }>

type KeyValues<Key, Row> = TemplateValues<RowTemplates<ReadRows<Key, Row>>>

export type UrlMatch<Key extends string, Row> = Key extends Key
  ? [ReadRows<Key, Row>] extends [never]
    ? never
    : UrlKeyMatch<Key, Row>
  : never

export type UrlKeyMatch<Key extends string, Row> = {
  key: Key
  // The values read, decoded but for a `{+name}` or `{#name}` value and an escape that decodes to
  // no character. The segments a row's `{/tail*}` took are no value, and only the checks see them,
  // as `tail`. A URL with a tail is not exact and has no main URL.
  values: KeyValues<Key, Row>
  row: ReadRows<Key, Row>
  isAliasMatch: boolean
  // Whether the URL is written as the row writes it: the same case, the same trailing slash, each
  // own parameter once and no mark needed. A platform can answer any other spelling with another
  // feed. A read under any host or a base never is.
  isExactMatch: boolean
  // Whether a mark was needed for the URL to read as it did: a value the value case mark
  // lowercased, the other trailing slash, fixed text in another case, `;`, `&amp;` or a second `?`
  // read as `&`, or `%7C` as `|`.
  isLenientMatch: boolean
  // Each value as the URL spells it, for `buildUrl`, which keeps a raw `+` in a path or fragment.
  rawValues?: UrlRawValues
}

// A row a check refusal hides from a read. The row takes `url` as `template` and its check refuses
// it, and the hidden row of another shape, which reads it as `hiddenTemplate`, is never tried.
export type UrlHiddenRow<Row> = {
  key: string
  row: Row
  template: string
  hiddenRow: Row
  hiddenTemplate: string
  url: string
}

// How a built URL spells its values. `pretty` keeps every character the part of the URL allows, so
// `Hello!` stays as it is. `strict` follows RFC 6570 and encodes all but the unreserved characters,
// so `Hello!` is `Hello%21`.
export type UrlEncoding = 'pretty' | 'strict'

// How a URL is written. `encoding` is `pretty` when left out.
export type UrlWriteOptions = {
  encoding?: UrlEncoding | undefined
}

// Values as the URL a read took spells them, as `{ tag: 'Hyde+Park' }` for `/tag/Hyde+Park`, a list
// as its segments and a passed query as a map. Servers split on whether a path `+` is a plus or a
// space, so a build given them keeps the URL's own `+`.
export type UrlRawValues = Record<string, UrlValue | undefined>

// How a URL is built. `select` narrows the key's rows by their fields, as to one format: it gets a
// copy of each row, never the object given. A pretty build writes a value in a path or fragment
// as `rawValues` holds it, where that raw value decodes to the value given.
export type UrlBuildOptions<Row> = UrlWriteOptions & {
  select?: ((row: Row) => boolean) | undefined
  rawValues?: UrlRawValues | undefined
}

// How a main URL is written, and the hosts its URL is read on, as `readUrl` reads them.
export type UrlMainOptions = UrlWriteOptions & UrlReadOptions

// A table's methods take only the keys of its rows, so where the rows spell their keys out, a key
// the table does not hold fails the typecheck. A build of a key no row holds throws.
export type UrlTable<Key extends string, Row> = {
  // A copy of each row given, for a caller that walks every row of a table.
  rows: Array<Row>
  // The hosts the table reads: each host a row writes, or for a host with a placeholder the
  // domain of its fixed labels, as `example.com` of `{user}.example.com`, then every entry `hosts`
  // lists, a pattern and a function as given. A host the table reads is one of the strings or ends
  // in one after a dot, or a pattern or function takes it.
  hosts: Array<string | RegExp | UrlHostCheck>
  buildUrl: (key: Key, values?: UrlValues, options?: UrlBuildOptions<Row>) => string | undefined
  buildUrls: (key: Key, values?: UrlValues, options?: UrlBuildOptions<Row>) => Array<string>
  readUrl: (url: string, options?: UrlReadOptions) => UrlMatch<Key, Row> | undefined
  // The URL written as its row's main URL, a main URL as itself, or undefined for a URL the table
  // does not hold or cannot rewrite safely.
  getMainUrl: (url: string, options?: UrlMainOptions) => string | undefined
  // Whether a URL is on a host a row reads: a host `hosts` lists or a row writes, whatever the
  // path. A host of one placeholder on a table without `hosts` is no host of the table.
  isOwnHost: (url: string) => boolean
  forSite: (url: string) => Pick<UrlTable<Key, Row>, 'buildUrl' | 'buildUrls'> | undefined
}
