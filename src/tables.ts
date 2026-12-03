import {
  decodeFormPart,
  decodePath,
  decodePercent,
  endsWithAnyOf,
  escapeRegex,
  isAnyOf,
  isFunction,
  isHostOf,
  isHttpUrl,
  isPlainObject,
  isPresent,
  isString,
  omit,
  parseUrl,
  pick,
  setKey,
  startsWithAnyOf,
  stripWww,
  t,
  trimObject,
} from 'trousse'
import locales from './locales.json' with { type: 'json' }
import {
  type CheckNames,
  validateCaseMark,
  validateCheckNames,
  validateCheckRegexAnchors,
  validateCheckRegexFlags,
  validateEntityNames,
  validateListNames,
  validateListSplit,
  validateOpenTail,
  validatePatternGroups,
  validateSemicolons,
  validateTenantHost,
} from './rules.js'
import {
  type CompiledTemplate,
  compileTemplate,
  encodeLiteral,
  encodeReservedSlot,
  type FlagValueCheck,
  isEmptyList,
  type ListSplit,
  type ParsedTemplate,
  parseTemplate,
  type ReadMatches,
  type ReadRegex,
  sharedPartMaxLength,
  type TemplateJobs,
  type TemplatePart,
  type TemplateRead,
  type TextPart,
  toAsciiHost,
  toReadRegex,
  toRegexSource,
  toValueParts,
} from './templates.js'
import type {
  UrlBuildOptions,
  UrlEncoding,
  UrlHiddenRow,
  UrlHostCheck,
  UrlHosts,
  UrlKeyMatch,
  UrlLenient,
  UrlMatch,
  UrlRawValues,
  UrlReadOptions,
  UrlRow,
  UrlTable,
  UrlTableOptions,
  UrlValue,
  UrlValues,
} from './types.js'
import {
  encodeParserText,
  type FixedSpelling,
  isSpelledAs,
  isUtf8Text,
  singleEscapeRegex,
  toDecodedText,
  toLowerCaseValue,
  toSpacedText,
  toUpperCaseEscapes,
} from './utils/escapes.js'
import {
  hasDotSegment,
  toSegments,
  toWrittenLength,
  toWrittenOffset,
  trailingSlashRegex,
} from './utils/paths.js'
import {
  basePlaceholder,
  isMultiSegment,
  mapTemplate,
  openTailName,
  placeholderRegex,
  splitPath,
  toBareName,
  toPlaceholderNames,
  unmarkBraces,
} from './utils/placeholders.js'
import {
  appendValue,
  cutHref,
  entityPrefix,
  isEntityPair,
  isNamed,
  isNameOf,
  parseQuery,
  type QueryPair,
  readAmpersandEntities,
  readSemicolons,
  toFlagNames,
  toPair,
  toUrlQuery,
  type UrlQuery,
  writeBase,
  writeQuery,
} from './utils/queries.js'
import {
  groupReferenceRegex,
  isCasedSource,
  splitAlternatives,
  toLengthGuard,
} from './utils/regexes.js'
import { copyRow } from './utils/rows.js'
import { type MapText, toAsciiLowerCaseText } from './utils/texts.js'
import { isSameValue, isTypedValue, toCheckParams, toSlotText } from './utils/values.js'

// One URL of a row: its main one or an alias.
type RowTemplate = Pick<ParsedTemplate, 'names' | 'optionalNames' | 'restName' | 'passedName'> &
  Pick<CompiledTemplate, 'orderPairs'> & {
    rowIndex: number
    isAlias: boolean
    // The template as the row writes it.
    text: string
    // The query parameters the template sets itself.
    ownNames: Array<string>
    // The placeholders of the host, which a URL reads in any case.
    hostNames: Array<string>
    // The parameters the template sets to a fixed value, as `alt=rss`, and the ones it reads a
    // value from, as `id={id}`.
    fixedQuery: Array<[name: string, value: string]>
    valueNames: Array<string>
    // The values the template reads from a pair it sets itself or a flag of it, or undefined where
    // the pair holds another value than the template takes or spells the name in another case or
    // escapes it otherwise.
    readOwnPair: (
      pair: QueryPair,
      values: Record<string, UrlValue>,
    ) => Array<[name: string, value: string]> | undefined
    // The host and path a URL the template takes matches, as given and with an optional `www`.
    asGivenRegex: RegExp
    optionalWwwRegex: RegExp
    hostHint?: HostHint
    // Whether the template reads a URL on a host, as a read gates the host.
    takesHost: (hostname: string, isWwwOptional?: boolean) => boolean
    // Whether the host is one a row writes or `hosts` lists, fixed text or one placeholder, not a
    // tenant's label, which only the tenant `www` mark reads `www` in front of.
    isNamedHost: boolean
    // The values of a URL the template takes, read as given or with an optional `www`, and with the
    // other trailing slash where its mark covers the template. A row read on the stand-in host gets
    // the scheme, host and base the URL is read under.
    readParams: (
      tableUrl: TableUrl,
      isWwwOptional: boolean,
      isSlashLoose: boolean,
      origin?: ReadOrigin,
    ) => TemplateRead | undefined
    // The values of a URL as it spells them, sliced at the offsets of the decoded read's matches,
    // read only from a URL written as the template is, or in a spelling a mark covers, then written
    // in the template's spelling. A respelled read also takes the other trailing slash and a run of
    // slashes where the marks cover them, and a case-free one fixed text in any case. A loose read
    // takes the URL as the decoded read took it: each escape in its pretty spelling and a pair
    // given twice with one value.
    readRawParams: (
      tableUrl: TableUrl,
      matches: ReadMatches,
      params: Record<string, UrlValue>,
      lowercaseNames: Array<string>,
      isRespelled: boolean,
      isCaseFree: boolean,
      isLoose: boolean,
      isTailTaken?: boolean,
    ) => RawRead | undefined
    // Whether the decoded path holds its fixed text in the template's case, for a URL no raw read
    // takes, as one behind an open tail.
    isCaseKept: (matches: ReadMatches) => boolean
    // Whether a value the URL spells holds an escape no UTF-8 character holds, as `caf%E9`, which
    // reads as the value of `caf%25E9` too. A reserved value keeps its escapes as written.
    hasNonUtf8Value: (rawRead: RawRead) => boolean
    // Whether the trailing slash mark covers the template.
    isSlashFree: boolean
    // Whether the slash run mark covers the template.
    isSlashRun: boolean
    // The reserved values of the path and the fragment the pipe escape mark covers.
    pipeNames: Array<string>
    // The names the template reads as written, `{+name}` and `{#name}`.
    reservedValueNames: Array<string>
    // The template's URL with values written as they were read, and the pairs no row names kept.
    getRawUrl: (rawRead: RawRead, keptPairs: Array<QueryPair>) => RawUrl | undefined
    // Whether a value of the URL holds an escape a pretty main URL writes raw, as `Hello%21`.
    hasPrettierValue: (rawParams: RawParams) => boolean
    // Each value as the URL spells it: a list as its segments, a passed query as a map, and the
    // scheme, host and base of an any-host read as the origin gives them.
    toRawValues: (rawRead: RawRead, origin?: ReadOrigin) => UrlRawValues
    // Whether a fixed name of the URL is spelled otherwise than a pretty build writes it, as the
    // template's own `a%41b` for `aAb`.
    hasOtherName: (pairs: Array<QueryPair>) => boolean
    // A pair as a URL spells it, in the spelling a build of the row writes.
    spellUrlPair: CompiledTemplate['spellUrlPair']
    // The origin of a template that writes `https` itself, with the host values as the URL has them.
    getHttpsOrigin: (rawParams: RawParams) => string | undefined
    // Whether the template writes `https` itself, which its main URL writes for an `http` URL.
    isHttpsWritten: boolean
    // The checks that refuse the values, the table's before the row's, or none where they pass.
    toRefusal: (params: Record<string, UrlValue>) => BuiltUrl['refusal']
    // The path without its trailing slash and the own parameter names, with every value left out,
    // and whether the path has an open tail. Two templates of one shape differ only in their values
    // and host, as two rows for two values of `format`.
    shape: string
    // The length of the text a URL the template takes holds outside its values, the trailing slash
    // of the path left out.
    fixedTextLength: number
    // The path segments in front of an open tail or a reserved value, and infinity for a template
    // without one.
    openDepth: number
    // Whether the template writes a fragment, which a URL it takes has to carry.
    hasFragment: boolean
    // The flags whose name holds a value, as `?article{id}`, and whether a pair is one of them.
    nameFlagCount: number
    isFlagPair: (pair: QueryPair, values: Record<string, UrlValue>) => boolean
    // Every value the template writes, the names a check or a value case mark may give.
    checkNames: Array<string>
    // A page's origin fills the slots that hold the scheme, the host and the tenant domain.
    getUrl: (
      params?: UrlValues,
      encoding?: UrlEncoding,
      site?: SiteOrigin,
      rawValues?: UrlRawValues,
    ) => BuiltUrl
    // The template's URL for the values, neither checked nor read back.
    fillUrl: (params: UrlValues) => string | undefined
  }

// A template's URL for the values, or why the values build none. A value the types or a table
// check refuse, or one the URL would not read back, builds no URL of the key, and one a row check
// refuses none of the row. Without either, the values leave a placeholder of the template empty.
type BuiltUrl = {
  url?: string
  refusal?: 'table' | 'row'
}

type HostEntry = string | RegExp | UrlHostCheck

// The hosts a template can take, as whole hosts and as endings.
type HostHint = {
  names: Array<string>
  suffixes: Array<string>
}

// A check of the table gets the value alone, and one of a row the values read beside it.
type CheckFunction<Rest extends Array<unknown> = []> = (value: string, ...rest: Rest) => boolean

type RowCheckFunction = CheckFunction<[params: Record<string, string | undefined>]>

// A value as the URL spells it, with the part of the URL it was read from.
type RawParams = Record<string, { value: string; part: TemplatePart }>

// A URL read in its own spelling: its values, and its path and pairs as the template writes them.
type RawRead = {
  params: RawParams
  // The values read, in lowercase where a value case mark covers them.
  values: Record<string, UrlValue>
  pathname: string
  pairs: Array<QueryPair>
  // The fragment of a template that writes one, with its `#`.
  hash?: string
  // Whether the URL has the other trailing slash or fixed text in another case, which a main URL
  // writes as the template does.
  isRespelled: boolean
  // Whether only a loose read took the URL, which is then not written as the row writes it, and
  // which a main URL writes as the template does.
  isLoose: boolean
}

// A URL a template writes from raw values, before its query, with its pairs in the template order.
type RawUrl = {
  base: string
  pairs: Array<QueryPair>
  // The fragment of a template that writes one, with its `#`.
  hash?: string
}

// A URL as the templates read it: the host joined to the decoded path without its trailing slash,
// and the query, parsed by the first template that takes the host and path.
type TableUrl = {
  url: URL
  // Read once, since every table asks for it and `URL` writes it anew on each read.
  hostname: string
  // The path as the templates read it, and joined to the host, decoded without its trailing slash.
  path: string
  hostPath: string
  // Whether the path ends in a slash, which `hostPath` leaves out.
  isSlashed: boolean
  query?: UrlQuery
}

// The scheme and host of a page, and the tenant domain its host lives under.
type SiteOrigin = {
  scheme: string
  host: string
  parent?: string
}

// The scheme, host and base an any-host read takes a URL under.
type ReadOrigin = SiteOrigin & {
  base?: Array<string>
  // The base as the URL spells it.
  writtenBase?: Array<string>
}

// The names the template a stand-in row was made from gives its scheme and its host.
type OriginNames = Pick<TemplateJobs, 'schemeName' | 'hostName'>

// A table, and the read its any-host reads use: on the stand-in host, under the scheme, host and
// base the URL is read under.
type TableParts<Key extends string, Row> = {
  table: UrlTable<Key, Row>
  readStandIn: (url: string, origin: ReadOrigin) => UrlMatch<Key, Row> | undefined
  // The names the row checks and the value case mark give, checked on the table given, not a
  // stand-in.
  checkNames: CheckNames
  findHiddenRows: () => Array<UrlHiddenRow<Row>>
}

// A URL one template's check refuses and another template reads, by a template of each.
type HiddenRead = {
  refusing: RowTemplate
  hidden: RowTemplate
  url: string
}

type ReadTableUrl = { url: string; tableUrl: TableUrl | undefined }

// A URL split as an any-host read takes it: its path segments, a base read off each, and the
// stand-in URL behind each base, written and parsed on first use.
type RootedUrl = {
  url: string
  parsedUrl: URL
  segments: Array<string>
  // The base lengths a read under the base the path shows tries, shortest first, and the ones
  // under the slash run mark, where a base holds a run of slashes and ends on a segment.
  baseLengths: Array<number>
  runBaseLengths: Array<number>
  // Each segment decoded, as a base holds it.
  bases: Array<string>
  standInUrls: Array<ReadTableUrl | undefined>
}

// A template of a row, with the table's checks and marks it is read and built under.
type RowTemplateOptions = {
  built: ParsedTemplate
  row: UrlRow
  rowIndex: number
  isAlias: boolean
  options: UrlTableOptions
  checks: Record<string, CheckFunction>
  rowChecks: Record<string, RowCheckFunction>
  lenient: UrlLenient | undefined
  originNames?: OriginNames
}

// A part of a URL as written: its text, and the text and range of each value in it by group.
type WrittenMatch = {
  input: string
  groups: Record<string, string>
  ranges: Record<string, [number, number]>
}

// A part of a URL as written, read at the offsets of a decoded match of it: the text, where the
// part starts and ends in it, and where an offset in the decoded text sits in it.
type WrittenPart = {
  match: RegExpExecArray
  part: TemplatePart
  text: string
  start: number
  end: number
  toOffset: (offset: number) => number | undefined
  // The template's text of the part split at its placeholders, its fixed text as written, or none
  // where the read compares the fixed text otherwise.
  pieces?: Array<string>
  spelling: FixedSpelling
  // The values that take the text up to the end of the part, as a slash behind them.
  endNames?: Array<string>
}

// A host and path pattern: a fixed host with an optional `www` in front, or any host for a URL
// the template built.
type HostPathRegexOptions = {
  isWwwOptional: boolean
  pathPattern: string
  flags: string
  isAnyHost?: boolean
}

type TableInput<Row> = {
  rows: Array<Row>
  options?: UrlTableOptions
  // The names of each row's templates a stand-in table was made from, by row and template.
  originNames?: Array<Array<OriginNames>>
}

// The rows a stand-in table reads: with a base only, or every one, and of those the ones a
// template takes.
type RootUrlsOptions = {
  isBaseNeeded: boolean
  takesTemplate: (parsed: ParsedTemplate) => boolean
}

const slashRunRegex = /\/{2,}/g
const trailingSlashesRegex = /\/+$/
const anchorsRegex = /^\^|\$$/g
// A value every part of a URL reads the same way, so it can move from one part to another.
const plainValueRegex = /^[\w.~-]+$/
const captureRegex = /\(\?<p\d+>/g
const escapedPipeRegex = /%7c/gi
const fixedPathTextRegex = /[^/]/
const originRegex = /^[^:/?#]+:\/\/[^/?#]*/
const httpSchemeRegex = /^http:/
const portRegex = /:\d+$/
// Escapes that match the same text under either case flag, as `\d`, `\W` and `\.`.
const caseFreeEscapeRegex = /\\[bBdDsSwW]|\\[^a-zA-Z]/g
// A capital, or an escape left that spells a letter, as `\x41`.
const capitalSourceRegex = /[A-Z]|\\/

// A pattern's source without the escapes the case flag leaves alone.
const toCasedSource = (pattern: RegExp): string => {
  return pattern.source.replace(caseFreeEscapeRegex, '')
}

// Text with `%7C` and `%7c` as the `|` the pipe escape mark reads them as.
const toPipeText = (text: string): string => {
  return text.replace(escapedPipeRegex, '|')
}

// The host a row whose host is one placeholder is read on in any-host reads, with the path behind
// the base as its path.
const standInOrigin = 'https://root.invalid'
// An install sits at most a few segments deep, and each base tried is one more pass over the URL.
const maxBasePathSegments = 8
const anyDomainSource = '[^./]+(?:\\.[^./]+)+'
const anyHostSource = '[^/]+'
// The values a template builds a URL from to find the rows a check refusal hides, of each kind the
// first one the checks pass: a value, a reserved value with slashes and a scheme, and a list.
const sampleValues = ['1', 'a', 'en']
const sampleReservedValues = ['https://example.com/a/b', 'a/b']
const sampleLists = [['a', 'b'], ['1']]

// A placeholder in a template's shape: its name left out, its reach over several segments kept.
const toShapePlaceholder = (_: string, name: string): string => {
  return name.endsWith('*') ? '{*}' : '{}'
}

// A template with its placeholders unnamed, so two that differ only in names have one shape.
const toShape = (text: string): string => {
  return text.replace(placeholderRegex, toShapePlaceholder)
}

// A value with its ASCII letters in lowercase, as a rewrite lowercases a URL whose other letters
// are percent escapes.
const toAsciiLowerCase = (value: UrlValue): UrlValue => {
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([name, text]) => {
        return [name, isString(text) ? toAsciiLowerCaseText(text) : text.map(toAsciiLowerCaseText)]
      }),
    )
  }

  return Array.isArray(value) ? value.map(toAsciiLowerCaseText) : toAsciiLowerCaseText(value)
}

// The values with every one the value case mark covers in lowercase, as its main URL holds them.
// Where a table check or any row check refuses that set, as `en-US` in lowercase, every value stays
// as written.
const lowercaseMarked = (
  params: Record<string, UrlValue>,
  caseNames: Array<string> | undefined,
  checks: Record<string, CheckFunction>,
  rowChecks: Record<string, RowCheckFunction>,
): Record<string, UrlValue> => {
  const markedNames = (caseNames ?? []).filter((name) => params[name] !== undefined)

  if (markedNames.length === 0) {
    return params
  }

  const values = { ...params }

  for (const name of markedNames) {
    setKey(values, name, toAsciiLowerCase(params[name]))
  }

  const checkParams = toCheckParams(values)
  // A row check of another value can read a marked one, as `topic` reading `group`.
  const isRefused =
    markedNames.some((name) => checks[name]?.(checkParams[name]) === false) ||
    Object.entries(checkParams).some(([checkName, text]) => {
      return rowChecks[checkName]?.(text, checkParams) === false
    })

  return isRefused ? params : values
}

// Whether the path behind the base holds fixed text, as `viewtopic.php`, which shows where the
// base ends. A path of values alone fits behind a base of any length.
const hasFixedPath = (parsed: ParsedTemplate): boolean => {
  return fixedPathTextRegex.test(parsed.path.replace(placeholderRegex, ''))
}

// Every check as a function. A host is read with its port, which names no other host, so the check
// of a name that holds a whole host sees the host alone.
const toCheckFunctions = <Rest extends Array<unknown>>(
  checks: Record<string, CheckFunction<Rest> | RegExp | undefined> = {},
  hostNames: Array<string> = [],
): Record<string, CheckFunction<Rest>> => {
  const functions: Record<string, CheckFunction<Rest>> = {}

  for (const [name, check] of Object.entries(checks)) {
    if (!check) {
      continue
    }

    if (isFunction(check)) {
      setKey(functions, name, check)

      continue
    }

    validateCheckRegexFlags(name, check)
    validateCheckRegexAnchors(name, check)
    validatePatternGroups(name, check)

    // The anchors bind the whole pattern only where no `|` sits outside a group, as in `^\d+|x$`,
    // and only without the `m` flag, which ends a value at its first line break.
    const wholeRegex = new RegExp(`^(?:${check.source})$`, check.flags.replace('m', ''))

    setKey(functions, name, (value, ..._rest) => {
      return wholeRegex.test(value)
    })
  }

  for (const name of hostNames) {
    const hostCheck = functions[name]

    if (hostCheck) {
      setKey(functions, name, (value, ...rest) => {
        return hostCheck(value.replace(portRegex, ''), ...rest)
      })
    }
  }

  return functions
}

// An origin's values under the names that hold the scheme, the host and the tenant domain.
const toJobValues = (jobs: TemplateJobs | undefined, origin: SiteOrigin): UrlValues => {
  const values: UrlValues = {}

  if (jobs?.schemeName !== undefined) {
    setKey(values, jobs.schemeName, origin.scheme)
  }

  if (jobs?.hostName !== undefined) {
    setKey(values, jobs.hostName, origin.host)
  }

  if (jobs?.parentName !== undefined) {
    setKey(values, jobs.parentName, origin.parent)
  }

  return values
}

const toTableUrl = (url: URL): TableUrl => {
  const path = url.pathname

  return {
    url,
    hostname: url.hostname,
    path,
    hostPath: `${url.hostname}${decodePath(path)}`.replace(trailingSlashRegex, ''),
    isSlashed: path.endsWith('/'),
  }
}

// The query of a URL, parsed once: a URL no template takes the host and path of is never parsed.
const readQuery = (tableUrl: TableUrl): UrlQuery => {
  if (!tableUrl.query) {
    const { search, hash } = cutHref(tableUrl.url)

    tableUrl.query = toUrlQuery(parseQuery(search), hash)
  }

  return tableUrl.query
}

// The query and fragment as the URL spells them, which a mark's rewrite of the query leaves alone.
const readWrittenRest = (tableUrl: TableUrl): string => {
  const { search, hash } = cutHref(tableUrl.url)

  return `${search}${hash}`
}

const toReadTableUrl = (url: string): ReadTableUrl => {
  const parsedUrl = parseUrl(url)

  if (!parsedUrl || !isHttpUrl(parsedUrl)) {
    return { url, tableUrl: undefined }
  }

  // Node 22 keeps a `^` in a path, which newer parsers and a pretty build write as `%5E`.
  parsedUrl.pathname = encodeParserText(parsedUrl.pathname, 'path')

  return { url, tableUrl: toTableUrl(parsedUrl) }
}

// Every table is asked about the same URL in turn, so the last URL read is kept for the next one.
let lastTableUrl: ReadTableUrl | undefined

const readTableUrl = (url: string): TableUrl | undefined => {
  if (!lastTableUrl || lastTableUrl.url !== url) {
    lastTableUrl = toReadTableUrl(url)
  }

  return lastTableUrl.tableUrl
}

// Every table reads the same URL under any host in turn, so the last one split is kept.
let lastRootedUrl: RootedUrl | undefined

const readRootedUrl = (url: string): RootedUrl | undefined => {
  if (lastRootedUrl?.url === url) {
    return lastRootedUrl
  }

  const parsedUrl = readTableUrl(url)?.url

  if (!parsedUrl) {
    return
  }

  const segments = parsedUrl.pathname.split('/')
  const baseLengths: Array<number> = []
  const runBaseLengths: Array<number> = []
  const maxBaseLength = Math.min(segments.length, maxBasePathSegments + 1)

  for (let baseLength = 1; baseLength <= maxBaseLength; baseLength++) {
    if (baseLength > 1 && !segments[baseLength - 1]) {
      continue
    }

    runBaseLengths.push(baseLength)

    // A base stops in front of the first empty segment, as in `//forum` and `/a//forum`.
    if (baseLengths.length === baseLength - 1) {
      baseLengths.push(baseLength)
    }
  }

  lastRootedUrl = {
    url,
    parsedUrl,
    segments,
    baseLengths,
    runBaseLengths,
    bases: segments.map(decodePercent),
    standInUrls: [],
  }

  return lastRootedUrl
}

// The URL on the stand-in host that holds the path behind the base, with the query and fragment.
// It is made the last URL read, so every table reads it parsed once.
const toStandInUrl = (rootedUrl: RootedUrl, baseLength: number): string => {
  const { parsedUrl, segments, standInUrls } = rootedUrl
  let standInUrl = standInUrls[baseLength]

  if (!standInUrl) {
    const rest = segments
      .slice(baseLength)
      .map((segment) => `/${segment}`)
      .join('')

    standInUrl = toReadTableUrl(`${standInOrigin}${rest}${parsedUrl.search}${parsedUrl.hash}`)
    standInUrls[baseLength] = standInUrl
  }

  lastTableUrl = standInUrl

  return standInUrl.url
}

// One pattern any of the patterns matches, so a table reads a URL on none of its rows at once.
const joinRegexes = (regexes: Array<RegExp>): RegExp => {
  // A capture is named, and a name may appear once in a pattern.
  const sources = regexes.map((regex) => `(?:${regex.source.replace(captureRegex, '(?:')})`)

  // Rows that differ only in their query share one host and path pattern.
  return new RegExp([...new Set(sources)].join('|') || '(?!)', 'i')
}

// A function, or a pattern whose flags, groups or capitals would change in the joined host regex,
// which `isListedHost` tests as written after the match. A host is lowercase in every regex, and
// the joined ones differ in their `i` flag, so a capital matches only under the pattern's own flag.
const isTestedEntry = (entry: HostEntry): boolean => {
  if (isString(entry)) {
    return false
  }

  return (
    isFunction(entry) ||
    !isAnyOf(entry.flags, ['', 'i']) ||
    groupReferenceRegex.test(entry.source) ||
    capitalSourceRegex.test(toCasedSource(entry))
  )
}

// A pattern as a regex source without its anchors. Each alternative loses its own anchors, so
// `^\d+$|^x$` reads as `\d+|x` inside the group.
const toPatternSource = (pattern: RegExp): string => {
  const alternatives = splitAlternatives(pattern.source).map((alternative) => {
    return alternative.replace(anchorsRegex, '')
  })

  return `(?:${alternatives.join('|')})`
}

// A host or domain entry as a regex source: a string as a literal, a pattern without its anchors,
// and a tested entry as any domain.
const toEntrySource = (entry: HostEntry): string => {
  if (isString(entry)) {
    return escapeRegex(entry)
  }

  if (isFunction(entry) || isTestedEntry(entry)) {
    return anyDomainSource
  }

  return toPatternSource(entry)
}

// A check pattern as the source that splits a part two values share. A host is lowercase, so a host
// pattern that spells a capital is tested after the match, but a value keeps its case, so a check
// that spells one splits by its own source. Only a group reference, which would point elsewhere in
// the joined regex, makes a check split as any domain.
const toSplitSource = (check: RegExp): string => {
  return groupReferenceRegex.test(check.source) ? anyDomainSource : toPatternSource(check)
}

// The host strings as a parsed URL spells them, so one written in Unicode or capitals matches.
const toAsciiHosts = (hosts: UrlHosts | undefined): UrlHosts | undefined => {
  if (!hosts) {
    return
  }

  const toAsciiEntries = (entries: Array<HostEntry> | undefined): Array<HostEntry> | undefined => {
    return entries?.map((entry) => (isString(entry) ? toAsciiHost(entry) : entry))
  }

  return {
    exact: toAsciiEntries(hosts.exact),
    tenant: toAsciiEntries(hosts.tenant),
    subdomain: toAsciiEntries(hosts.subdomain),
  }
}

const isListedIn = (value: string, entries: Array<HostEntry> = []): boolean => {
  return entries.some((entry) => {
    return isFunction(entry) ? entry(value) : isHostOf(`https://${value}`, entry)
  })
}

// The host or its nearest parent domain an entry lists, tried as `a.b.example.com`, then
// `b.example.com`, `example.com` and `com`.
const getListedDomain = (host: string, entries?: Array<HostEntry>): string | undefined => {
  let start = 0

  while (start !== -1) {
    const domain = host.slice(start)

    if (isListedIn(domain, entries)) {
      return domain
    }

    const dot = host.indexOf('.', start)

    start = dot === -1 ? -1 : dot + 1
  }
}

const encodings: Array<UrlEncoding> = ['pretty', 'strict']

// Whether a table reads a host it writes or lists with or without `www` in front.
const hasHostWwwMark = (options: UrlTableOptions): boolean => {
  return options.lenient?.hostWww === true
}

// A URL whose host is `www` in front of a tenant label, as `www.alice.example.com`, read on the
// tenant's host `alice.example.com` under the tenant `www` mark. A tenant domain's certificate
// covers one label, so only the host without `www` serves the tenant, and the main URL writes it.
const dropTenantWww = (tableUrl: TableUrl, options: UrlTableOptions): TableUrl => {
  // One `www` only, so `www.www.example.com` is the tenant `www` where `www` can be a tenant.
  const isWwwFirst = tableUrl.hostname.startsWith('www.')
  const bareHost = isWwwFirst ? tableUrl.hostname.slice('www.'.length) : tableUrl.hostname
  const parentDomain = bareHost.slice(bareHost.indexOf('.') + 1)
  const isTenantWww =
    options.lenient?.tenantWww === true &&
    isWwwFirst &&
    isListedIn(parentDomain, options.hosts?.tenant)
  const url = isTenantWww ? parseUrl(tableUrl.url.href) : undefined

  if (!url) {
    return tableUrl
  }

  url.hostname = bareHost

  return toTableUrl(url)
}

// Whether a host, with or without `www`, is an exact host, one label under a tenant domain, or a
// subdomain entry or any host under one. `www` is a tenant's label only where it can be a tenant,
// and `www` in front of a tenant is the tenant `www` mark's, which reads the URL without it first.
const isListedHost = (
  host: string,
  options: UrlTableOptions,
  isWwwDropped = hasHostWwwMark(options),
): boolean => {
  const bareHost = stripWww(host)
  const isWwwLabel = host !== bareHost
  const parentDomain = host.slice(host.indexOf('.') + 1)
  const isTenantHost =
    (!isWwwLabel || options.isWwwTenant === true) && isListedIn(parentDomain, options.hosts?.tenant)

  return (
    isListedIn(host, options.hosts?.exact) ||
    (isWwwDropped && isListedIn(bareHost, options.hosts?.exact)) ||
    isTenantHost ||
    getListedDomain(host, options.hosts?.subdomain) !== undefined
  )
}

// A template as two functions: the values of a URL it takes, and its URL for a page's values.
const compileRowTemplate = ({
  built,
  row: { key, checks: givenRowChecks, lenient: rowLenient },
  rowIndex,
  isAlias,
  options,
  checks,
  rowChecks,
  lenient,
  originNames,
}: RowTemplateOptions): RowTemplate => {
  const hasAmpersandMark = lenient?.ampersandEntity === true
  const hasBase = built.path.startsWith(basePlaceholder)
  // A table reads a URL on its own hosts, where the base is empty, so its rows read without it.
  const parsed: ParsedTemplate = hasBase
    ? {
        ...built,
        text: built.text.replace(basePlaceholder, ''),
        path: built.path.slice(basePlaceholder.length),
        names: built.names.filter((name) => name !== 'base*'),
      }
    : built
  const { scheme, host, path, isOpen, jobs, reservedNames, restName, listSplit } = parsed
  const isSlashRun = (rowLenient?.slashRun ?? lenient?.slashRun) === true

  validateListSplit(key, listSplit, [...Object.keys(checks), ...Object.keys(rowChecks)])

  // A reserved value that ends a template takes whatever follows, as an open tail does.
  const isOpenEnded = isOpen || restName !== undefined

  const ownNames = parsed.params.map((param) => param.name)

  validateEntityNames(key, parsed, hasAmpersandMark)
  validateSemicolons(key, parsed.search, lenient)

  const hosts = options.hosts?.exact ?? []
  const tenantDomains = (options.hosts?.tenant ?? []).map((domain) => toEntrySource(domain))
  const domainSource = `(?:${tenantDomains.join('|')})`
  // One host label other than `www` unless `www` is a tenant.
  const tenantSource = options.isWwwTenant ? '[^./]+' : '(?!www\\.)[^./]+'

  const subdomains = options.hosts?.subdomain ?? []
  const hasHosts = hosts.length > 0 || tenantDomains.length > 0 || subdomains.length > 0
  const hostEntries = [...hosts, ...(options.hosts?.tenant ?? []), ...subdomains]
  const hasHostCheck = hostEntries.some(isTestedEntry)

  validateTenantHost(key, jobs.parentName, tenantDomains.length)
  validateOpenTail(key, parsed)
  validateCaseMark(key, parsed, lenient)

  // Two values in one part of the URL: one whose check is a pattern is read by that pattern. The
  // twin of a decoded read is matched case-sensitively, so a pattern with the `i` flag that spells a
  // letter stays out of it, while one that spells none, as `^\d+$`, reads the same there.
  const splitPatterns: Record<string, string> = {}
  const casedSplitPatterns: Record<string, string> = {}

  for (const part of toValueParts(parsed)) {
    const partNames = toPlaceholderNames(part)

    for (const name of partNames.length > 1 ? partNames : []) {
      const check = givenRowChecks?.[name] ?? options.checks?.[name]

      if (!(check instanceof RegExp) || !isAnyOf(check.flags, ['', 'i'])) {
        continue
      }

      setKey(splitPatterns, name, toSplitSource(check))

      if (!check.flags || !isCasedSource(check.source)) {
        setKey(casedSplitPatterns, name, toSplitSource(check))
      }
    }
  }

  // A flag takes a pair only where the checks pass the value its name holds, or that value in
  // lowercase where the value case mark covers it, as the read writes it.
  const isFlagValueChecked: FlagValueCheck = (name, value, values) => {
    const isChecked = (text: string): boolean => {
      const params = { ...toCheckParams(values), [name]: text }

      return (checks[name]?.(text) ?? true) && (rowChecks[name]?.(text, params) ?? true)
    }

    if (isChecked(value)) {
      return true
    }

    return lenient?.valueCase?.includes(name) === true && isChecked(toAsciiLowerCaseText(value))
  }
  const compileOptions = {
    splitPatterns,
    casedSplitPatterns,
    lenient,
    isFlagValueChecked,
    isSlashRun,
  }
  const compiled: CompiledTemplate = compileTemplate({ parsed, ...compileOptions })
  const builtCompiled = hasBase ? compileTemplate({ parsed: built, ...compileOptions }) : compiled
  const ownParams = compiled.params
  const { getCaptured } = compiled
  const toRefusal = (listParams: Record<string, UrlValue>): BuiltUrl['refusal'] => {
    const params = toCheckParams(listParams)
    const entries = Object.entries(params)

    if (entries.some(([name, value]) => !(checks[name]?.(value) ?? true))) {
      return 'table'
    }

    if (entries.some(([name, value]) => !(rowChecks[name]?.(value, params) ?? true))) {
      return 'row'
    }
  }
  // A fixed host matches with or without `www` in front. A URL the template built is read on any
  // host, as a build trusts the host it is given.
  const toHostPathRegex = ({
    isWwwOptional,
    pathPattern,
    flags,
    isAnyHost = false,
  }: HostPathRegexOptions): RegExp => {
    const wwwSource = isWwwOptional ? '(?:www\\.)?' : ''
    const normalize = (value: string): string => {
      return isWwwOptional ? stripWww(value) : value
    }
    const hostSources = [
      ...hosts.map((value) => {
        return `${wwwSource}${toEntrySource(isString(value) ? normalize(value) : value)}`
      }),
      ...(tenantDomains.length > 0 ? [`${tenantSource}\\.${domainSource}`] : []),
      // A subdomain entry is itself and any host under it, at any depth. A tested entry already
      // takes any labels, which a second label loop would split every way.
      ...subdomains.map((value) => {
        return isTestedEntry(value) ? toEntrySource(value) : `(?:[^./]+\\.)*${toEntrySource(value)}`
      }),
    ]
    const isFixedHost = !host.startsWith('{')
    const fixedPrefixSource = isFixedHost ? wwwSource : ''
    const hostCaptures: Record<string, string> = {}

    if (jobs.hostName !== undefined) {
      setKey(
        hostCaptures,
        jobs.hostName,
        isAnyHost ? anyHostSource : `(?:${hostSources.join('|')})`,
      )
    }

    if (jobs.parentName !== undefined) {
      setKey(hostCaptures, jobs.parentName, isAnyHost ? anyHostSource : domainSource)
    }

    const hostSource = toRegexSource({
      text: normalize(host),
      wrapCapture: compiled.captureIn('host'),
      capture: { source: tenantSource, unit: '[^./]' },
      captures: hostCaptures,
      patterns: flags.includes('i') ? splitPatterns : casedSplitPatterns,
    })
    // A host label holding two values or more limits the host as a path segment does.
    const hasSharedLabel = host.split('.').some((label) => {
      return toPlaceholderNames(label).length > 1
    })
    const hostGuard = hasSharedLabel ? toLengthGuard(sharedPartMaxLength, '/') : ''
    const prefixSource = `${hostGuard}${fixedPrefixSource}`

    // A host entry pattern can take a slash, and a host ends at the first one. The host ends at one
    // place, so a lookahead the path starts with runs once.
    return new RegExp(`^${prefixSource}${hostSource}(?![^/])(?<=^[^/]*)${pathPattern}$`, flags)
  }
  const { readPathSource } = compiled
  // A raw value and a reserved one are read from where the match of the value sits in the URL.
  const readFlags = 'di'
  const readOptions = { pathPattern: readPathSource, flags: readFlags }
  const asGivenRegex = toHostPathRegex({ ...readOptions, isWwwOptional: false })
  const optionalWwwRegex = toHostPathRegex({ ...readOptions, isWwwOptional: true })
  const { caseKeptPathSource } = compiled
  const toReadPathRegex = (regex: RegExp, isWwwOptional: boolean, isAnyHost = false): ReadRegex => {
    if (caseKeptPathSource === undefined) {
      return regex
    }

    const caseKeptOptions = { pathPattern: caseKeptPathSource, flags: readFlags.replace('i', '') }

    return toReadRegex(regex, toHostPathRegex({ ...caseKeptOptions, isWwwOptional, isAnyHost }))
  }
  const asGivenReadRegex = toReadPathRegex(asGivenRegex, false)
  const optionalWwwReadRegex = toReadPathRegex(optionalWwwRegex, true)
  const builtRegex = toReadPathRegex(
    toHostPathRegex({ ...readOptions, isWwwOptional: false, isAnyHost: true }),
    false,
    true,
  )
  // A path that ends open takes any slash behind it, and an empty path is the root a URL always
  // has.
  // A value that reads as written and ends the path takes a slash behind it as its own, as an
  // open tail does, so the path has no trailing slash to check.
  const pathEndName = reservedNames.find((name) => path.endsWith(`{${name}}`))
  const hasSlash =
    path && !isOpenEnded && pathEndName === undefined ? path.endsWith('/') : undefined
  const isSlashFree =
    hasSlash !== undefined && (rowLenient?.trailingSlash ?? lenient?.trailingSlash) === true
  const isPipeFree = (rowLenient?.pipeEscape ?? lenient?.pipeEscape) === true
  const everyReservedName = [...reservedNames, ...parsed.fragmentReservedNames]
  const listNames = new Set(parsed.names.filter(isMultiSegment).map(toBareName))
  // A flag's value sits in its name, so it is spelled as a name.
  const flagValueNames = new Set(parsed.nameFlags.flatMap(toPlaceholderNames))
  const pipeNames = isPipeFree ? everyReservedName : []
  const fixedParams = ownParams.filter((param) => !param.value.includes('{'))
  const flagShapes = parsed.nameFlags.map((text) =>
    text.replace(placeholderRegex, toShapePlaceholder),
  )
  const shapeNames = [...ownNames, ...flagShapes]
    .map((name) => name.toLowerCase())
    .sort((left, right) => left.localeCompare(right))
  const shapeQuery = shapeNames.join('&')
  // The shape leaves the trailing slash out, so a twin under the slash mark shares it, and two
  // templates that take one URL take it on one host.
  const readPath = path.replace(trailingSlashRegex, '')
  const shapePath = readPath.replace(placeholderRegex, toShapePlaceholder)
  // A read takes a URL under either scheme and a parameter by its name, so neither is text that
  // stands where another template takes a value.
  const fixedText = unmarkBraces(
    [host, readPath, ...parsed.nameFlags, ...ownParams.map((param) => param.value)]
      .join('')
      .replace(placeholderRegex, ''),
  )
  // A `#` is in no template, so an open template shares its shape with no template that is not.
  const shape = `${shapePath}${isOpenEnded ? '#' : ''}?${shapeQuery}`

  const toHostNames = (value: string): Array<string> => {
    const bare = stripWww(value.toLowerCase())

    return [value.toLowerCase(), bare, `www.${bare}`]
  }
  // The hosts the template can take, or undefined where a pattern or a function can take any.
  const toHostHint = (): HostHint | undefined => {
    const tenantEntries = options.hosts?.tenant ?? []

    if (!host.includes('{')) {
      return { names: toHostNames(host), suffixes: [] }
    }

    if (jobs.hostName !== undefined || jobs.parentName !== undefined) {
      const isHostOnly = jobs.hostName !== undefined

      const hostEntries = isHostOnly ? [...hosts, ...subdomains] : []

      if (!tenantEntries.every(isString) || !hostEntries.every(isString)) {
        return
      }

      const domains = tenantEntries.map((domain) => domain.toLowerCase())
      const names = hostEntries.flatMap(toHostNames)
      // A host under a subdomain entry ends in it, as one under a tenant domain does.
      const parents = isHostOnly
        ? subdomains.filter(isString).map((entry) => entry.toLowerCase())
        : []

      return {
        names: [...names, ...domains.flatMap(toHostNames)],
        suffixes: [...domains, ...parents].map((domain) => `.${domain}`),
      }
    }

    const suffix = host.slice(host.lastIndexOf('}') + 1).toLowerCase()

    if (!suffix.startsWith('.')) {
      return
    }

    return { names: [], suffixes: [suffix] }
  }

  // A row whose host is one placeholder, on a table without hosts, serves any site, so nothing in
  // its URL names the platform, and only an any-host read takes it.
  const doesClaimUrls = jobs.hostName === undefined || hasHosts
  // The host as given and with an optional `www`, compiled on the first host asked about.
  let hostRegexes: Array<RegExp> | undefined
  const takesHost: RowTemplate['takesHost'] = (
    hostname,
    isWwwOptional = hasHostWwwMark(options),
  ) => {
    hostRegexes ??= [false, true].map((isOptional) => {
      return toHostPathRegex({ isWwwOptional: isOptional, pathPattern: '', flags: 'i' })
    })
    const regexes = isWwwOptional ? hostRegexes : hostRegexes.slice(0, 1)

    if (!doesClaimUrls || !regexes.some((regex) => regex.test(hostname))) {
      return false
    }

    // A tested entry matched any domain, so the host is checked as `readMatch` checks it.
    const isHostRead = jobs.hostName !== undefined || jobs.parentName !== undefined

    if (!hasHostCheck || !isHostRead) {
      return true
    }

    if (jobs.parentName === undefined) {
      return isListedHost(hostname, options, isWwwOptional)
    }

    // The tenant domain is the host behind the labels the template writes in front of it.
    const labelCount = host.split('.').indexOf(`{${jobs.parentName}}`)

    return isListedIn(hostname.split('.').slice(labelCount).join('.'), options.hosts?.tenant)
  }
  // The segments in front of whatever ends the path open.
  const openDepth = splitPath(path).length - (restName === undefined ? 0 : 1)
  // A reserved value is read as the URL spells it, so a URL it holds stays that URL: the text its
  // match took, and for the one that ends the template the query and the fragment behind it too.
  const readWritten = (
    tableUrl: TableUrl,
    name: string,
    range: [number, number],
  ): string | undefined => {
    const writtenPath = tableUrl.path
    const hostLength = tableUrl.hostname.length
    const start = toWrittenOffset(writtenPath, range[0] - hostLength)
    const end = toWrittenOffset(writtenPath, range[1] - hostLength)

    // A match that ends inside a character as written has no text of its own there.
    if (start === undefined || end === undefined) {
      return
    }

    if (name === restName) {
      return `${writtenPath.slice(start)}${readWrittenRest(tableUrl)}`
    }

    // The decoded path leaves out its trailing slash, which a value that ends the path holds.
    if (name === pathEndName) {
      return writtenPath.slice(start)
    }

    return writtenPath.slice(start, end)
  }

  const readReserved = (
    match: RegExpExecArray,
    tableUrl: TableUrl,
    params: Record<string, UrlValue>,
  ): boolean => {
    for (const [group, range] of Object.entries(match.indices?.groups ?? {})) {
      const { name } = getCaptured(group)

      if (!range || !reservedNames.includes(name)) {
        continue
      }

      const value = readWritten(tableUrl, name, range)

      if (value === undefined) {
        return false
      }

      setKey(params, name, value)
    }

    return true
  }

  // Each split of the segments a list and the reserved value behind it share is tried, and the
  // first one every check passes is read. The value with the check takes all it can: a checked
  // list its most segments first, and the value behind an unchecked list the fewest list segments.
  const readListSplit = (
    split: ListSplit,
    match: RegExpExecArray,
    tableUrl: TableUrl,
    params: Record<string, UrlValue>,
  ): Record<string, UrlValue> => {
    const ranges = match.indices?.groups ?? {}
    // The row took the URL, so its match holds both values.
    const findGroup = (name: string): string | undefined => {
      return Object.keys(ranges).find((group) => {
        return ranges[group] && getCaptured(group).name === name
      })
    }
    const listGroup = findGroup(split.list) ?? ''
    const reservedGroup = findGroup(split.reserved) ?? ''
    const listRange = ranges[listGroup] ?? [0, 0]
    const reservedRange = ranges[reservedGroup] ?? [0, 0]
    const segments = match.input.slice(listRange[0], reservedRange[1]).split('/')
    const writtenPath = tableUrl.path
    const hostLength = tableUrl.hostname.length
    // The row read the reserved value as written already, so both ends fall between characters.
    const listStart = toWrittenOffset(writtenPath, listRange[0] - hostLength)
    const end = toWrittenOffset(writtenPath, reservedRange[1] - hostLength)

    if (listStart === undefined || end === undefined) {
      return params
    }

    // Decoding writes no slash, so the segments as written are the segments read, one for one.
    const writtenSegments = writtenPath.slice(listStart, end).split('/')
    const writtenStarts = [listStart + 1]

    for (const [index, segment] of writtenSegments.entries()) {
      writtenStarts.push(writtenStarts[index] + segment.length + (index > 0 ? 1 : 0))
    }

    let rest = ''

    if (split.reserved === restName) {
      rest = `${writtenPath.slice(end)}${readWrittenRest(tableUrl)}`
    }

    const hasListCheck = (checks[split.list] ?? rowChecks[split.list]) !== undefined
    const counts = [...segments.keys()]

    for (const count of hasListCheck ? counts.reverse() : counts) {
      const listSegments = segments.slice(0, count)
      const reserved = `${writtenPath.slice(writtenStarts[count], end)}${rest}`

      // An empty segment stays in the reserved value, as `/b` of `a//b`, but under the slash run
      // mark a list holds a run of slashes between its segments.
      const isListEmpty = isSlashRun ? !listSegments.at(-1) : listSegments.includes('')

      if (listSegments.length === 0 || isListEmpty || !reserved) {
        continue
      }

      const list = listSegments.filter((segment) => segment).map(decodePercent)

      const candidate = { ...params, [split.list]: list, [split.reserved]: reserved }

      if (toRefusal(candidate) === undefined) {
        // The match holds the split the checks chose, which the raw read slices the URL at.
        const listEnd = listRange[0] + listSegments.join('/').length

        setKey(ranges, listGroup, [listRange[0], listEnd])
        setKey(ranges, reservedGroup, [listEnd + 1, reservedRange[1]])

        return candidate
      }
    }

    return params
  }

  // The values of a URL whose host and path the regex takes. A URL the template built is read with
  // no host check, as a build trusts the host it is given.
  const readMatch = (
    tableUrl: TableUrl,
    regex: ReadRegex,
    isHostChecked: boolean,
    base?: UrlValues,
  ): TemplateRead | undefined => {
    const { url, hostPath } = tableUrl
    const match = regex.exec(hostPath)

    if (!match) {
      return
    }

    const read = compiled.read(match.groups, () => readQuery(tableUrl).searchParams)

    if (!read) {
      return
    }

    const params = read.values
    let { isCaseBlind } = read
    let fragment: RegExpExecArray | undefined

    // A template that writes a fragment takes only a URL with one it reads.
    if (parsed.fragment !== undefined) {
      const fragmentRead = compiled.readFragment(url.hash.slice(1), params)

      if (!fragmentRead) {
        return
      }

      Object.assign(params, { ...fragmentRead.values, ...params })
      fragment = fragmentRead.matches.fragment

      if (fragmentRead.isCaseBlind) {
        isCaseBlind = true
      }
    }

    // A tested entry matched any domain, so the host read is checked by `isListedHost`.
    const isHostRead = jobs.hostName !== undefined || jobs.parentName !== undefined

    if (isHostChecked && hasHostCheck && isHostRead) {
      const parentValue = jobs.parentName === undefined ? undefined : params[jobs.parentName]
      const isListed = isString(parentValue)
        ? isListedIn(parentValue, options.hosts?.tenant)
        : isListedHost(url.hostname, options, false)

      if (!isListed) {
        return
      }
    }

    // A host is read with its port, as `forSite` fills it.
    if (jobs.hostName !== undefined) {
      setKey(params, jobs.hostName, url.host)
    }

    if (jobs.schemeName !== undefined) {
      setKey(params, jobs.schemeName, url.protocol.slice(0, -1))
    }

    if (reservedNames.length > 0 && !readReserved(match, tableUrl, params)) {
      return
    }

    // A row read under a base sits on the stand-in host, and its checks see the host and base.
    if (base) {
      Object.assign(params, base)
    }

    return {
      values: listSplit ? readListSplit(listSplit, match, tableUrl, params) : params,
      matches: { ...read.matches, hostPath: match, fragment },
      isCaseBlind,
    }
  }

  // The scheme, host and base a stand-in row is read under, by the names its own template gives.
  const toOriginValues = (origin: ReadOrigin | undefined): UrlValues | undefined => {
    if (!origin) {
      return
    }

    const values = toJobValues(originNames, origin)

    if (origin.base) {
      values.base = origin.base
    }

    return values
  }

  const readParams: RowTemplate['readParams'] = (tableUrl, isWwwOptional, isSlashLoose, origin) => {
    if (
      hasSlash !== undefined &&
      tableUrl.isSlashed !== hasSlash &&
      !(isSlashLoose && isSlashFree)
    ) {
      return
    }

    if (!doesClaimUrls) {
      return
    }

    const regex = isWwwOptional ? optionalWwwReadRegex : asGivenReadRegex

    return readMatch(tableUrl, regex, true, toOriginValues(origin))
  }

  // A name the template holds twice reads one value, so two different ones read nothing. A list
  // read under the slash run mark holds one slash between its segments, as its main URL writes it.
  const readRawGroups = (rawParams: RawParams, groups: Record<string, string> = {}): boolean => {
    return Object.entries(groups).every(([group, text]) => {
      const { name, part, isList } = getCaptured(group)
      const value = isList ? text.replace(slashRunRegex, '/') : text

      if (rawParams[name] && rawParams[name].value !== value) {
        return false
      }

      setKey(rawParams, name, { value, part })

      return true
    })
  }

  // The text a match ran on and its values, in lowercase where the read holds them in lowercase,
  // and with `%7C` as `|` where the pipe escape mark covers them.
  const respellValues = (match: WrittenMatch, lowercaseNames: Array<string>) => {
    const groups = { ...match.groups }
    let text = match.input
    // From the last value back, since a value written shorter moves every range behind it.
    const ranges = Object.entries(match.ranges).sort(([, left], [, right]) => {
      return right[0] - left[0]
    })

    for (const [group, range] of ranges) {
      const captured = getCaptured(group)
      const isLowercased = lowercaseNames.includes(captured.name)
      const isPiped = pipeNames.includes(captured.name)

      if (!isLowercased && !isPiped) {
        continue
      }

      const written = text.slice(range[0], range[1])
      const lowercased = isLowercased ? toLowerCaseValue(written) : written
      const value = isPiped ? toPipeText(lowercased) : lowercased

      setKey(groups, group, value)
      text = `${text.slice(0, range[0])}${value}${text.slice(range[1])}`
    }

    return { text, groups }
  }

  // A path with the trailing slash the template writes, where the slash mark covers it.
  const respellSlash = (pathname: string): string => {
    // A path that ends in the slash the template writes keeps it, a run before it included.
    if (!isSlashFree || pathname.endsWith('/') === hasSlash) {
      return pathname
    }

    const bare = pathname.replace(trailingSlashesRegex, '')

    return hasSlash ? `${bare}/` : bare
  }

  // A text split at its placeholders, its fixed text as `mapLiteral` writes it.
  const toPieces = (text: string, mapLiteral: MapText): Array<string> => {
    return text.split(placeholderRegex).map((piece, index) => {
      return index % 2 === 1 ? piece : mapLiteral(piece)
    })
  }
  const pathPieces = toPieces(path, (literal) => encodeLiteral(literal, 'path'))
  const readPathPieces = toPieces(readPath, decodePath)
  const fragmentPieces = toPieces(parsed.fragment ?? '', (literal) => {
    return encodeLiteral(literal, 'fragment')
  })
  // A query value as the template writes it, and as a loose read takes it.
  const queryPieces = Object.fromEntries(
    ownParams.map((param) => [
      param.name,
      {
        written: toPieces(param.rawValue, compiled.encodeFixedQueryText),
        loose: toPieces(param.value, compiled.encodeQueryText),
      },
    ]),
  )
  // A value that ends the path takes a slash behind it as its own.
  const pathEndNames = [pathEndName, restName].filter(isPresent)

  // The values of a part as written, each the text its decoded match's offsets map to, where the
  // fixed text around them is spelled as the read takes it. An empty list the URL leaves out
  // writes nothing, and one it gives starts with a slash.
  const readWrittenPart = ({
    match,
    part,
    text,
    start,
    end,
    toOffset,
    pieces,
    spelling,
    endNames = [],
  }: WrittenPart): WrittenMatch | undefined => {
    const written: WrittenMatch = { input: text, groups: {}, ranges: {} }
    const ranges = Object.entries(match.indices?.groups ?? {})
      .filter(([group, range]) => {
        const captured = getCaptured(group)

        return range !== undefined && captured.part === part && captured.name !== openTailName
      })
      .sort(([, left], [, right]) => left[0] - right[0])
    const rest = [...(pieces ?? [])]
    let fixed = rest.shift() ?? ''
    let cursor = start

    for (const [group, [decodedStart, decodedEnd]] of ranges) {
      const { name } = getCaptured(group)
      let placeholder = rest.shift()

      while (placeholder !== undefined && toBareName(placeholder) !== name) {
        if (!isEmptyList(placeholder)) {
          return
        }

        fixed += rest.shift() ?? ''
        placeholder = rest.shift()
      }

      const isList = placeholder !== undefined && isMultiSegment(placeholder)
      const from = toOffset(decodedStart)
      const to = endNames.includes(name) ? end : toOffset(decodedEnd)

      if (from === undefined || to === undefined) {
        return
      }

      const value = text.slice(from, to)
      const isFixedSpelled =
        pieces === undefined ||
        isSpelledAs(text.slice(cursor, from), `${fixed}${isList ? '/' : ''}`, spelling)
      // A run of slashes in a list is read only where each slash of the template takes a run.
      const isRunTaken = !isList || spelling.isRun || !value.includes('//')

      if (!isFixedSpelled || !isRunTaken) {
        return
      }

      setKey(written.groups, group, value)
      setKey(written.ranges, group, [from, to])
      cursor = to
      fixed = rest.shift() ?? ''
    }

    for (const [index, piece] of rest.entries()) {
      if (index % 2 === 0 && !isEmptyList(piece)) {
        return
      }

      if (index % 2 === 1) {
        fixed += piece
      }
    }

    if (pieces !== undefined && !isSpelledAs(text.slice(cursor, end), fixed, spelling)) {
      return
    }

    return written
  }

  // The range of the open tail of a decoded match of the host and path.
  const findTailRange = (match: RegExpExecArray): [number, number] | undefined => {
    return Object.entries(match.indices?.groups ?? {}).find(([group, range]) => {
      return range !== undefined && getCaptured(group).name === openTailName
    })?.[1]
  }

  const isCaseKept: RowTemplate['isCaseKept'] = ({ hostPath }) => {
    if (!hostPath) {
      return true
    }

    const text = hostPath.input
    const tailRange = findTailRange(hostPath)
    // The decoded path leaves out a trailing slash, and the rest of a run in front of it.
    const end = isOpen
      ? (tailRange?.[0] ?? text.length + 1) - 1
      : text.replace(trailingSlashesRegex, '').length
    const pathMatch = readWrittenPart({
      match: hostPath,
      part: 'path',
      text,
      start: text.indexOf('/') === -1 ? text.length : text.indexOf('/'),
      end,
      toOffset: (offset) => offset,
      pieces: readPathPieces,
      spelling: { isCaseFree: false, isLoose: false, isRun: isSlashRun, isSlashEscapable: false },
    })

    return pathMatch !== undefined
  }

  const readRawParams: RowTemplate['readRawParams'] = (
    tableUrl,
    matches,
    params,
    lowercaseNames,
    isRespelled,
    isCaseFree,
    isLoose,
    isTailTaken = false,
  ) => {
    const { url } = tableUrl
    const givenPairs = readQuery(tableUrl).pairs
    // A `+` in a query value is a space, as the decoded read takes it.
    const pairs = isLoose
      ? givenPairs.map((pair) => {
          if (pair.rawValue === undefined) {
            return pair
          }

          return toPair(`${pair.rawName}=${toSpacedText(pair.rawValue)}`)
        })
      : givenPairs
    const spelling: FixedSpelling = {
      isCaseFree,
      isLoose,
      isRun: isRespelled && isSlashRun,
      isSlashEscapable: false,
    }
    const queryPart = (text: string): Omit<WrittenPart, 'match' | 'pieces'> => {
      return {
        part: 'query',
        text,
        start: 0,
        end: text.length,
        toOffset: (offset) => toWrittenLength(text, offset, decodeFormPart),
        spelling: { ...spelling, isRun: false, isSlashEscapable: true },
      }
    }
    const { hostname, path: writtenPath } = tableUrl
    const hostMatch = matches.hostPath

    if (!hostMatch) {
      return
    }

    const pathname = isRespelled ? respellSlash(writtenPath) : writtenPath
    const hostPathText = `${hostname}${pathname}`
    const toPathOffset = (offset: number): number | undefined => {
      const written = toWrittenOffset(writtenPath, offset - hostname.length)

      return written === undefined ? undefined : hostname.length + written
    }
    const tailRange = findTailRange(hostMatch)
    // An open template's path ends where its decoded match ends, in front of the tail.
    const pathEnd = isOpen
      ? toPathOffset((tailRange?.[0] ?? hostMatch.input.length + 1) - 1)
      : hostPathText.length
    // A template with no path is a site, which a URL names with or without the slash of its root.
    const end = !path && pathEnd !== undefined ? hostname.length : pathEnd
    const behind = hostPathText.slice(end)
    const isBehindTaken = !behind || (!path && behind === '/') || (isOpen && isTailTaken)

    if (end === undefined || !isBehindTaken) {
      return
    }

    const hostPart = readWrittenPart({
      match: hostMatch,
      part: 'host',
      text: hostPathText,
      start: 0,
      end: hostname.length,
      toOffset: (offset) => offset,
      spelling,
    })
    const pathPart = readWrittenPart({
      match: hostMatch,
      part: 'path',
      text: hostPathText,
      start: hostname.length,
      end,
      toOffset: toPathOffset,
      pieces: pathPieces,
      spelling,
      endNames: pathEndNames,
    })
    const rawParams: RawParams = {}

    if (!hostPart || !pathPart) {
      return
    }

    const match: WrittenMatch = {
      input: hostPathText,
      groups: { ...hostPart.groups, ...pathPart.groups },
      ranges: { ...hostPart.ranges, ...pathPart.ranges },
    }
    const respelledHostPath = respellValues(match, lowercaseNames)

    if (!readRawGroups(rawParams, respelledHostPath.groups)) {
      return
    }

    const respelledPairs = [...pairs]
    // A parameter given twice or in another spelling than the row's, as another case, is read
    // differently from server to server. `id%FF` and `id%EF%BF%BD` are one name to a server that
    // reads an escape no UTF-8 holds as U+FFFD.
    const isGivenOnce = (name: string, spellings: Array<string>): boolean => {
      const named = pairs.filter((pair) => isNameOf(toDecodedText(pair.name), toDecodedText(name)))

      const isSpelled = (pair: QueryPair): boolean => {
        const rawName = toUpperCaseEscapes(pair.rawName)

        return isCaseFree ? isNameOf(rawName, spellings) : spellings.includes(rawName)
      }

      const isOnce =
        named.length < 2 || (isLoose && named.every((pair) => pair.rawValue === named[0].rawValue))

      return isOnce && named.every(isSpelled)
    }

    // The value of a pair the read lowercased, written in lowercase in the pair too.
    const lowercasePair = (index: number): string => {
      const { rawName, rawValue = '' } = pairs[index]
      const value = toLowerCaseValue(rawValue)

      if (value !== rawValue) {
        respelledPairs[index] = toPair(`${rawName}=${value}`)
      }

      return value
    }

    for (const name of parsed.optionalNames) {
      const index = pairs.findIndex((given) => isNamed(given, name))

      if (!isGivenOnce(name, [name])) {
        return
      }

      if (index === -1 || params[name] === undefined) {
        continue
      }

      const value = lowercaseNames.includes(name)
        ? lowercasePair(index)
        : (pairs[index].rawValue ?? '')

      setKey(rawParams, name, { value, part: 'query' })
    }

    for (const param of ownParams) {
      // The author's own spelling of the name counts, as `a%b` beside its written `a%25b`.
      if (!isGivenOnce(param.name, [param.writtenName, param.rawName])) {
        return
      }

      // The row took the URL, so a pair under each own name is there.
      const index = pairs.findIndex((pair) => isNamed(pair, param.name))
      const { rawName, rawValue } = pairs[index]

      // The read took the URL, so a flag's pair holds no value.
      if (param.isFlag) {
        // A flag written with an equals sign and no value, as `?xml=`, is the flag, read loosely
        // since the main URL writes it without the sign.
        if (rawValue !== undefined) {
          if (!isLoose) {
            return
          }

          respelledPairs[index] = toPair(rawName)
        }

        continue
      }

      const decodedMatch = matches.params?.[param.name]
      const pieces = queryPieces[param.name]
      const queryMatch =
        rawValue === undefined || !decodedMatch
          ? undefined
          : readWrittenPart({
              ...queryPart(rawValue),
              match: decodedMatch,
              pieces: isLoose ? pieces.loose : pieces.written,
            })

      if (!queryMatch) {
        return
      }

      const respelledValue = respellValues(queryMatch, lowercaseNames)

      if (!readRawGroups(rawParams, respelledValue.groups)) {
        return
      }

      if (respelledValue.text !== rawValue) {
        respelledPairs[index] = toPair(`${rawName}=${respelledValue.text}`)
      }
    }

    const flagNames = toFlagNames(pairs)
    // The decoded read decides which pair each flag takes, and the pair has to be written as the
    // template writes the flag.
    const flagIndexes = compiled.claimFlags(flagNames, params)

    for (const [flagIndex, flag] of compiled.nameFlags.entries()) {
      const index = flagIndexes[flagIndex]
      const decodedMatch = matches.flags?.[flagIndex]
      // The name is compared whole below, so its fixed text needs no comparison of its own.
      const flagMatch =
        index === -1 || !decodedMatch
          ? undefined
          : readWrittenPart({ ...queryPart(pairs[index].rawName), match: decodedMatch })

      // A flag written with an equals sign and no value, as `?article12=`, is read loosely.
      if (!flagMatch || (pairs[index].rawValue !== undefined && !isLoose)) {
        return
      }

      // A flag's name is a parameter's name, a value it holds included, so one escaped where a
      // build writes it otherwise, as `%61rticle12` or `article%312` for `article{id}`, is read
      // differently from server to server. The template's own spelling of its fixed text counts.
      const { rawName } = pairs[index]
      const groups = Object.entries(flagMatch.groups ?? {})
      // The name a build writes in an encoding, its fixed text as the build or the template does.
      const toName = (encoding: UrlEncoding, isFixedAsWritten: boolean): string => {
        const spell: MapText = (text) => compiled.spellUrlText(text, 'queryName', encoding)
        const values: Record<string, string> = {}

        for (const [group, text] of groups) {
          setKey(values, getCaptured(group).name, spell(text))
        }

        return mapTemplate(
          flag.rawText,
          (name) => values[toBareName(name)] ?? '',
          isFixedAsWritten ? (fixed) => fixed : spell,
        )
      }
      const toCompared = (text: string): string => {
        const upper = toUpperCaseEscapes(text)

        return isCaseFree ? upper.toLowerCase() : upper
      }
      const names = encodings.flatMap((encoding) => [
        toName(encoding, false),
        toName(encoding, true),
      ])

      if (!names.some((name) => toCompared(name) === toCompared(rawName))) {
        return
      }

      const respelledName = respellValues(flagMatch, lowercaseNames)

      if (!readRawGroups(rawParams, respelledName.groups)) {
        return
      }

      // The flag is written as a build writes it, without an equals sign, its values as read.
      const valueTexts: Record<string, string> = {}

      for (const [group, text] of Object.entries(respelledName.groups)) {
        setKey(valueTexts, getCaptured(group).name, text)
      }

      const builtName = mapTemplate(
        flag.rawText,
        (name) => valueTexts[toBareName(name)] ?? '',
        compiled.encodeFixedQueryName,
      )

      respelledPairs[index] = toPair(builtName)
    }

    // A flag given twice, as `?article12&%61rticle12`, is read differently from server to server,
    // but a loose read takes a copy spelled as the flag it read, as a parameter's.
    const claimedNames = flagIndexes.map((index) => pairs[index]?.rawName)
    const hasFlagCopy = flagNames.some((name, index) => {
      return (
        name !== undefined &&
        !flagIndexes.includes(index) &&
        compiled.readFlagName(name, params) !== undefined &&
        !(isLoose && claimedNames.includes(pairs[index].rawName))
      )
    })

    if (hasFlagCopy) {
      return
    }

    // A passed query takes every pair no other part of the template names.
    if (parsed.passedName !== undefined && lowercaseNames.includes(parsed.passedName)) {
      for (const [index, pair] of pairs.entries()) {
        if (
          !flagIndexes.includes(index) &&
          !isNamed(pair, [...ownNames, ...parsed.optionalNames])
        ) {
          lowercasePair(index)
        }
      }
    }

    let hash: string | undefined

    if (parsed.fragment !== undefined) {
      const written = tableUrl.url.hash.slice(1)
      const fragmentMatch =
        matches.fragment &&
        readWrittenPart({
          match: matches.fragment,
          part: 'fragment',
          text: written,
          start: 0,
          end: written.length,
          toOffset: (offset) => toWrittenOffset(written, offset),
          pieces: fragmentPieces,
          spelling: { ...spelling, isRun: false },
        })

      if (!fragmentMatch) {
        return
      }

      const respelledFragment = respellValues(fragmentMatch, lowercaseNames)

      if (!readRawGroups(rawParams, respelledFragment.groups)) {
        return
      }

      hash = `#${respelledFragment.text}`
    }

    if (jobs.hostName !== undefined) {
      setKey(rawParams, jobs.hostName, { value: url.host, part: 'host' })
    }

    if (jobs.schemeName !== undefined) {
      setKey(rawParams, jobs.schemeName, { value: url.protocol.slice(0, -1), part: 'host' })
    }

    return {
      params: rawParams,
      values: params,
      pathname: respelledHostPath.text.slice(hostname.length),
      pairs: respelledPairs,
      hash,
      isRespelled,
      isLoose,
    }
  }

  const hasNonUtf8Value: RowTemplate['hasNonUtf8Value'] = (rawRead) => {
    const values = Object.entries(rawRead.params)
      .filter(([name]) => !everyReservedName.includes(name))
      .map(([, param]) => param.value)
    // A passed query takes every pair no other part of the template names.
    const namedNames = [...ownNames, ...parsed.optionalNames]
    const passedPairs =
      parsed.passedName === undefined
        ? []
        : rawRead.pairs.filter((pair) => !isNamed(pair, namedNames))

    return [...values, ...passedPairs.map((pair) => pair.text)].some((text) => !isUtf8Text(text))
  }

  // A reserved value reads as written, and a host takes no escape a parser keeps. A list is
  // spelled a segment at a time, its slashes kept.
  const toMainSpelling = (name: string, rawParam: RawParams[string]): string => {
    const { value, part } = rawParam

    if (part === 'host' || everyReservedName.includes(name)) {
      return value
    }

    if (!listNames.has(name)) {
      return compiled.spellUrlText(value, flagValueNames.has(name) ? 'queryName' : part)
    }

    return value
      .split('/')
      .map((segment) => compiled.spellUrlText(segment, part))
      .join('/')
  }
  const hasOtherName: RowTemplate['hasOtherName'] = (pairs) => {
    return ownParams.some((param) => {
      const pair = pairs.find((given) => isNamed(given, param.name))

      return pair !== undefined && toUpperCaseEscapes(pair.rawName) !== param.writtenName
    })
  }
  const toRawValues: RowTemplate['toRawValues'] = (rawRead, origin) => {
    // A scheme and a host are read as the URL spells them, in lowercase.
    const jobNames = [jobs.schemeName, jobs.hostName].filter(isPresent)
    const rawValues: UrlRawValues = { ...toOriginValues(origin), ...pick(rawRead.values, jobNames) }

    for (const [name, { value }] of Object.entries(rawRead.params)) {
      setKey(rawValues, name, listNames.has(name) ? value.split('/') : value)
    }

    if (origin?.writtenBase) {
      setKey(rawValues, 'base', origin.writtenBase)
    }

    const passed = parsed.passedName === undefined ? undefined : rawRead.values[parsed.passedName]

    if (parsed.passedName !== undefined && isPlainObject(passed)) {
      const toRawItems = (name: string): string | Array<string> => {
        const items = rawRead.pairs.filter((pair) => isNamed(pair, name))
        const texts = items.map((pair) => pair.rawValue ?? '')

        return texts.length === 1 ? texts[0] : texts
      }

      const names = Object.keys(passed)

      setKey(
        rawValues,
        parsed.passedName,
        Object.fromEntries(names.map((name) => [name, toRawItems(name)])),
      )
    }

    return rawValues
  }
  const hasPrettierValue: RowTemplate['hasPrettierValue'] = (rawParams) => {
    return Object.entries(rawParams).some(([name, rawParam]) => {
      return toMainSpelling(name, rawParam) !== rawParam.value
    })
  }
  const getRawUrl: RowTemplate['getRawUrl'] = (rawRead, keptPairs) => {
    const rawParams = rawRead.params
    let isFilled = true
    // A value moved to another part of the URL is written as a pretty build writes it there. A
    // host takes only a value every part reads the same way.
    const fillValue = (name: string, part: TemplatePart): string => {
      const rawParam = rawParams[name]
      const value = rawRead.values[name]

      if (!rawParam) {
        isFilled = false

        return ''
      }

      if (plainValueRegex.test(rawParam.value)) {
        return rawParam.value
      }

      if (rawParam.part === part) {
        return toMainSpelling(name, rawParam)
      }

      if (part === 'host' || !isString(value)) {
        isFilled = false

        return ''
      }

      return compiled.encodeValue(value, part)
    }
    const fill = (text: string, part: TemplatePart, mapLiteral?: MapText): string => {
      const fillPlaceholder = (placeholder: string): string => {
        return fillValue(toBareName(placeholder), part)
      }

      return mapTemplate(text, fillPlaceholder, mapLiteral)
    }
    const fillText = (text: string, part: TextPart): string => {
      return fill(text, part, (literal) => encodeLiteral(literal, part))
    }
    const origin = `${fill(scheme, 'host')}://${fill(host, 'host')}`
    const pairs = ownParams.map((own) => {
      if (!own.isFilled) {
        return own.pair
      }

      return appendValue(own.pair, fill(own.rawValue, 'query', compiled.encodeFixedQueryText))
    })

    for (const { rawText } of compiled.nameFlags) {
      pairs.push(compiled.toWrittenPair(fill(rawText, 'query', compiled.encodeFixedQueryName)))
    }

    for (const name of parsed.optionalNames) {
      if (rawParams[name]) {
        pairs.push(toPair(`${name}=${fillValue(name, 'query')}`))
      }
    }

    const filledPath = fillText(path, 'path')
    const hash =
      parsed.fragment === undefined ? undefined : `#${fillText(parsed.fragment, 'fragment')}`

    // A `.` or `..` segment is resolved away by a parser, so the URL would name another path.
    if (!isFilled || hasDotSegment(filledPath)) {
      return
    }

    const writtenPairs = compiled.orderPairs([...pairs, ...keptPairs], rawRead.values)

    return {
      base: writeBase(`${origin}${filledPath}`, writtenPairs),
      pairs: writtenPairs,
      hash,
    }
  }

  const getHttpsOrigin = (rawParams: RawParams): string | undefined => {
    if (!isAnyOf(scheme, 'https')) {
      return
    }

    // It runs on the values this template read itself, so every host placeholder has one.
    return `https://${mapTemplate(host, (name) => rawParams[toBareName(name)].value)}`
  }

  const hostNames = toPlaceholderNames(host)
  const checkNames = [
    ...built.names.map(toBareName),
    ...parsed.optionalNames,
    ...(parsed.passedName === undefined ? [] : [parsed.passedName]),
    ...(isOpen ? [openTailName] : []),
  ]

  // A reserved value as text, with `%7C` as `|` where the pipe escape mark covers it.
  const toPipedText = (name: string, text: string): string => {
    return pipeNames.includes(name) ? toPipeText(text) : text
  }

  // Whether a value reads back as it was built: decoded, a reserved value as a pretty build writes
  // it, a host value in any case and in punycode, and a passed query that is no map as the one pair
  // under its own name a read gives.
  const isReadBack = (
    placeholder: string,
    value: UrlValue,
    readValue: UrlValue | undefined,
    encoding: UrlEncoding = 'pretty',
    rawValue?: UrlValue,
  ): boolean => {
    const name = toBareName(placeholder)

    // A reserved value reads as the URL writes it. A strict build reads back as RFC 6570 writes
    // it, `a b` as `a%20b`, and a pretty one as given, as `a%20b` and not `a b`, or as its raw value.
    if (everyReservedName.includes(name)) {
      const readText = toPipedText(name, toSlotText(readValue ?? '', placeholder))

      if (encoding === 'strict') {
        const part = reservedNames.includes(name) ? 'path' : 'fragment'

        return toPipedText(name, encodeReservedSlot(value, part, encoding)) === readText
      }

      const isRawRead =
        isString(value) &&
        isString(rawValue) &&
        decodePercent(rawValue) === value &&
        toPipedText(name, rawValue) === readText

      return toPipedText(name, toSlotText(value, placeholder)) === readText || isRawRead
    }

    const builtValue =
      name === parsed.passedName && !isPlainObject(value) ? { [name]: value } : value
    const text = toDecodedText(toSlotText(builtValue, placeholder))
    const readText = toDecodedText(toSlotText(readValue ?? '', placeholder))

    if (name === jobs.schemeName || hostNames.includes(name)) {
      return isAnyOf(toAsciiHost(text), readText, (value) => value.toLowerCase())
    }

    return text === readText
  }

  // A template whose placeholders the values do not all fill builds no URL. One it builds reads
  // back the values it was built from, and the checks see them as the URL writes them.
  const getUrl: RowTemplate['getUrl'] = (givenParams, encoding, site, rawValues) => {
    const ownParams = givenParams ?? {}
    // An undefined value the caller passes leaves the one of the page in place.
    const callerParams = trimObject(ownParams) ?? {}
    const siteParams = site ? omit(toJobValues(jobs, site), Object.keys(callerParams)) : {}
    const params = site ? { ...siteParams, ...callerParams } : ownParams

    if (!checkNames.every((name) => isTypedValue(params[name]))) {
      return { refusal: 'table' }
    }

    const values = builtCompiled.getValues(params)

    if (!values) {
      return {}
    }

    const bareValues = Object.fromEntries(
      Object.entries(values).map(([name, value]) => [toBareName(name), value]),
    )
    const lowercaseValues = lowercaseMarked(bareValues, lenient?.valueCase, checks, rowChecks)

    for (const name of Object.keys(values)) {
      setKey(values, name, lowercaseValues[toBareName(name)])
    }

    const url = builtCompiled.fill(values, encoding, rawValues)
    // A base is read apart from the rest of the URL, as a read under a base takes it.
    const ownUrl = hasBase ? compiled.fill(values, encoding, rawValues) : url
    const parsedUrl = ownUrl === undefined ? undefined : parseUrl(ownUrl)
    const tableUrl = parsedUrl && toTableUrl(parsedUrl)
    const base = hasBase ? { base: values['base*'] } : undefined
    const writtenParams = tableUrl && readMatch(tableUrl, builtRegex, false, base)?.values
    // The checks see each value as the URL writes it, as `a%20b` as `a b` and `Alice` in a host
    // as `alice`, and a value no URL writes as given.
    const readValues = writtenParams
      ? lowercaseMarked(writtenParams, lenient?.valueCase, checks, rowChecks)
      : lowercaseValues
    const refusal = toRefusal(readValues)

    // A page value the caller never gave, refused by a check, is a page this template builds no
    // URL on, so the other templates of the key still build.
    if (refusal && !toRefusal(omit(readValues, Object.keys(siteParams)))) {
      return {}
    }

    if (refusal) {
      return { refusal }
    }

    // A value that moves or breaks the URL builds none, as one a check refuses.
    if (!url || !writtenParams) {
      return { refusal: 'table' }
    }

    const isBuiltAsGiven = Object.entries(values).every(([placeholder, value]) => {
      const name = toBareName(placeholder)

      return isReadBack(placeholder, value, readValues[name], encoding, rawValues?.[name])
    })

    return isBuiltAsGiven ? { url } : { refusal: 'table' }
  }

  const readOwnPair: RowTemplate['readOwnPair'] = (pair, known) => {
    const param = ownParams.find((own) => isNamed(pair, own.name))

    // A name escaped where the template writes it otherwise, as `%74ype` for `type`, is read
    // differently from server to server.
    if (
      param &&
      singleEscapeRegex.test(pair.rawName) &&
      !isNameOf(toUpperCaseEscapes(pair.rawName), param.writtenName)
    ) {
      return
    }

    // A name in another case, as `TYPE` for `type`, is read differently from server to server.
    if (param && lenient?.textCase !== true && pair.name !== param.name) {
      return
    }

    const flagMatch = pair.rawValue ? undefined : compiled.readFlagName(pair.name, known)
    const match = param ? param.regex.exec(decodeFormPart(pair.rawValue ?? '')) : flagMatch

    if (!match) {
      return
    }

    const values: Array<[name: string, value: string]> = []

    for (const [group, value] of Object.entries(match.groups ?? {})) {
      values.push([getCaptured(group).name, value])
    }

    return values
  }

  return {
    rowIndex,
    isAlias,
    text: built.text,
    names: built.names,
    ownNames,
    optionalNames: parsed.optionalNames,
    hostNames,
    fixedQuery: fixedParams.map((param) => [param.name, unmarkBraces(param.value)]),
    valueNames: ownParams.filter((param) => param.value.includes('{')).map((param) => param.name),
    readOwnPair,
    asGivenRegex,
    optionalWwwRegex,
    hostHint: toHostHint(),
    takesHost,
    isNamedHost: jobs.hostName !== undefined || !host.includes('{'),
    readParams,
    readRawParams,
    isCaseKept,
    hasNonUtf8Value,
    isSlashFree,
    isSlashRun,
    pipeNames,
    reservedValueNames: everyReservedName,
    getRawUrl,
    hasPrettierValue,
    toRawValues,
    hasOtherName,
    spellUrlPair: compiled.spellUrlPair,
    getHttpsOrigin,
    isHttpsWritten: isAnyOf(scheme, 'https'),
    toRefusal,
    shape,
    fixedTextLength: fixedText.length,
    openDepth: isOpenEnded ? openDepth : Number.POSITIVE_INFINITY,
    restName,
    hasFragment: parsed.fragment !== undefined,
    nameFlagCount: parsed.nameFlags.length,
    passedName: parsed.passedName,
    checkNames,
    isFlagPair: (pair, values) => {
      return !pair.rawValue && compiled.readFlagName(pair.name, values) !== undefined
    },
    orderPairs: compiled.orderPairs,
    getUrl,
    fillUrl: (params) => {
      const values = builtCompiled.getValues(params)

      return values && builtCompiled.fill(values)
    },
  }
}

const createTable = <const Row extends UrlRow>({
  rows: givenRows,
  options: givenOptions = {},
  originNames = [],
}: TableInput<Row>): TableParts<Row['key'], Row> => {
  type Key = Row['key']
  type Select = (row: Row) => boolean

  // The given rows are copied and never written to.
  const rows = givenRows.map((row) => copyRow<Row>(row))
  const options: UrlTableOptions = {
    ...givenOptions,
    hosts: toAsciiHosts(givenOptions.hosts),
  }

  // A value case mark in another form than a list, as `valueCase: true` past the types, is no mark.
  const lenient: UrlLenient = {
    ...options.lenient,
    valueCase: Array.isArray(options.lenient?.valueCase)
      ? [...options.lenient.valueCase]
      : undefined,
    textCase: options.lenient?.textCase ?? options.lenient?.fixedCase,
  }
  const hasAmpersandMark = lenient.ampersandEntity === true
  const hasTextCaseMark = lenient.textCase === true
  const parsedRows = rows.map((row) => [row.main, ...(row.aliases ?? [])].map(parseTemplate))
  const givenHostNames = [
    ...parsedRows.flat().map((parsed) => parsed.jobs.hostName),
    ...originNames.flat().map((names) => names.hostName),
  ]
  const wholeHostNames = [...new Set(givenHostNames.filter(isPresent))]
  const checks = toCheckFunctions(options.checks, wholeHostNames)
  const rowChecks = rows.map((row) => toCheckFunctions(row.checks, wholeHostNames))
  const compiledRows = rows.map((row, rowIndex) => {
    return parsedRows[rowIndex].map((parsed, index) => {
      return compileRowTemplate({
        built: parsed,
        row,
        rowIndex,
        isAlias: index > 0,
        options,
        checks,
        rowChecks: rowChecks[rowIndex],
        lenient,
        originNames: originNames[rowIndex]?.[index],
      })
    })
  })
  const compiled = compiledRows.flat()

  const namedTemplates = compiled.map((template) => {
    return {
      key: rows[template.rowIndex].key,
      names: template.names,
      optionalNames: template.optionalNames,
      passedName: template.passedName,
    }
  })

  validateListNames(namedTemplates)

  const checkNames: CheckNames = {
    templates: compiled.map((template) => ({
      key: rows[template.rowIndex].key,
      rowIndex: template.rowIndex,
      names: template.checkNames,
      reservedNames: template.reservedValueNames,
    })),
    // A check left undefined gives no name.
    rowCheckNames: rows.map((row) => {
      const givenChecks = row.checks ?? {}

      return Object.keys(givenChecks).filter((name) => givenChecks[name] !== undefined)
    }),
    caseNames: lenient.valueCase ?? [],
  }

  // A template without an open end is read before one with it, and of two with one the deeper
  // first. Then the one that writes more query parameters and flags, then one with a fragment,
  // then the one with more fixed text, then the earlier row.
  const claimed = compiled.filter((candidate) => !rows[candidate.rowIndex].isBuildOnly)
  const bySpecificity = [...claimed].sort((left, right) => {
    if (left.openDepth !== right.openDepth) {
      return right.openDepth - left.openDepth
    }

    const leftNameCount = left.ownNames.length + left.nameFlagCount
    const rightNameCount = right.ownNames.length + right.nameFlagCount

    if (leftNameCount !== rightNameCount) {
      return rightNameCount - leftNameCount
    }

    // A template that writes a fragment is read before one that takes any.
    if (left.hasFragment !== right.hasFragment) {
      return Number(right.hasFragment) - Number(left.hasFragment)
    }

    // Fixed text is read before a placeholder that takes it, as `/posts` before `/{id}`.
    return right.fixedTextLength - left.fixedTextLength
  })
  // A table that passes a refused URL on reads its rows in the order written.
  const inReadOrder = options.isFallThrough ? claimed : bySpecificity
  // The hosts any row takes.
  const hostHints = claimed.map((candidate) => candidate.hostHint)
  const hostNames = new Set(hostHints.flatMap((hint) => hint?.names ?? []))
  const hostSuffixes = [...new Set(hostHints.flatMap((hint) => hint?.suffixes ?? []))]
  const isAnyHostTaken = hostHints.some((hint) => !hint)
  const canTakeHost = (hostname: string): boolean => {
    if (isAnyHostTaken || hostNames.has(hostname)) {
      return true
    }

    return endsWithAnyOf(hostname, hostSuffixes)
  }
  // A URL whose host and path no template takes is none of the rows, whatever its query.
  const asGivenRegex = joinRegexes(claimed.map((candidate) => candidate.asGivenRegex))
  // A URL whose `www` host only the host `www` mark reads, as `www.example.com` for a row that
  // writes or lists `example.com`, is read on the host without `www`, so its values, checks and
  // main URL hold the host the rows name. A host a row writes or lists itself stays as given.
  const dropHostWww = (tableUrl: TableUrl): TableUrl => {
    const { hostname } = tableUrl
    const takesAsGiven = (host: string, candidates: Array<RowTemplate>): boolean => {
      return canTakeHost(host) && candidates.some((candidate) => candidate.takesHost(host, false))
    }

    if (
      !hasHostWwwMark(options) ||
      !hostname.startsWith('www.') ||
      takesAsGiven(hostname, claimed)
    ) {
      return tableUrl
    }

    const bareHost = hostname.slice('www.'.length)
    // `www` in front of a tenant's host is the tenant `www` mark's to read.
    const isTenantHost = isListedIn(
      bareHost.slice(bareHost.indexOf('.') + 1),
      options.hosts?.tenant,
    )
    const namedHosts = claimed.filter((candidate) => candidate.isNamedHost)
    const isTaken = !isTenantHost && takesAsGiven(bareHost, namedHosts)
    const url = isTaken ? parseUrl(tableUrl.url.href) : undefined

    if (!url) {
      return tableUrl
    }

    url.hostname = bareHost

    return toTableUrl(url)
  }
  const optionalWwwRegex = joinRegexes(claimed.map((candidate) => candidate.optionalWwwRegex))

  // The templates of the key's rows in the order written, each row's main URL before its aliases.
  const getRowTemplates = (key: string, select?: Select): Array<Array<RowTemplate>> => {
    if (!rows.some((row) => row.key === key)) {
      throw new Error(t(locales.errors.unknownKey, { key }))
    }

    return compiledRows.filter((_templates, rowIndex) => {
      return rows[rowIndex].key === key && (select?.(copyRow(rows[rowIndex])) ?? true)
    })
  }

  // The URLs each row of the key builds, each listed once, or undefined where a template refuses a
  // value for the key. Every template is asked, so a value a template refuses never builds another
  // template with no place for it, as the home feed for a page that fails its check.
  const buildRowUrls = (
    key: string,
    params: UrlValues | undefined,
    buildOptions: UrlBuildOptions<Row> | undefined,
    site?: SiteOrigin,
  ): Array<Array<string>> | undefined => {
    const rowUrls: Array<Array<string>> = []

    for (const templates of getRowTemplates(key, buildOptions?.select)) {
      const builds = templates.map((candidate) => {
        const build = candidate.getUrl(
          params,
          buildOptions?.encoding,
          site,
          buildOptions?.rawValues,
        )

        // A URL another key reads by a template of another shape names something else, as a page
        // `feed` beside a fixed `/feed` row, so it is left out. Keys of one shape share its URLs,
        // a row of the same key reads the same feed in another spelling, a build-only row writes
        // URLs other rows read by design, and a URL no row reads, as on a host only an any-host
        // read takes, still builds. Another template of the row reads it as the same values, so an
        // alias whose URL a main `/{+raw}` read first as `legacy/…` builds nothing.
        const found =
          build.url === undefined || rows[candidate.rowIndex].isBuildOnly
            ? undefined
            : readTemplate(build.url)
        const isOtherKey = (template: RowTemplate): boolean => {
          return (
            rows[template.rowIndex].key !== key &&
            toShape(template.text) !== toShape(candidate.text)
          )
        }
        const isReadOtherwise = (template: RowTemplate, readParams: Record<string, UrlValue>) => {
          return candidate.names.map(toBareName).some((name) => {
            const value = params?.[name]

            return value !== undefined && !isSameRead(template, name, readParams[name], value)
          })
        }
        const isOtherFeed =
          found !== undefined &&
          found.template !== candidate &&
          (found.template.rowIndex === candidate.rowIndex
            ? isReadOtherwise(found.template, found.params)
            : isOtherKey(found.template))

        if (isOtherFeed) {
          return {}
        }

        return build
      })

      if (builds.some((build) => build.refusal === 'table')) {
        return
      }

      const urls = builds.some((build) => build.refusal === 'row')
        ? []
        : builds.map((build) => build.url)

      rowUrls.push([...new Set(urls.filter(isPresent))])
    }

    return rowUrls
  }

  // A key with several shapes builds the first one whose placeholders the values fill.
  const buildUrl = (
    key: Key,
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ): string | undefined => {
    return buildRowUrls(key, params, buildOptions, site)?.flat()[0]
  }

  // Every URL the values fill of the first row of the key that builds one.
  const buildUrls = (
    key: Key,
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ): Array<string> => {
    return buildRowUrls(key, params, buildOptions, site)?.find((urls) => urls.length > 0) ?? []
  }

  // A parameter that the templates of a key set to different fixed values, or that only some of
  // them set, tells that key's feeds apart, as `alt=rss` beside a row with no `alt`. Under
  // another value it names a feed no row knows.
  const getSelectorNames = (keyTemplates: Array<RowTemplate>): Array<string> => {
    const fixedNames = keyTemplates.flatMap((template) => template.fixedQuery.map(([name]) => name))
    const getFixedValues = (template: RowTemplate, name: string): string => {
      const values = template.fixedQuery
        .filter(([fixedName]) => fixedName === name)
        .map(([, value]) => value)

      return JSON.stringify([...values].sort((left, right) => left.localeCompare(right)))
    }

    return [...new Set(fixedNames)].filter((name) => {
      return new Set(keyTemplates.map((template) => getFixedValues(template, name))).size > 1
    })
  }
  const keyRows = Map.groupBy(compiledRows.entries(), ([rowIndex]) => rows[rowIndex].key)
  const keySelectorNames: Record<string, Array<string>> = Object.fromEntries(
    [...keyRows].map(([key, keyEntries]) => {
      return [key, getSelectorNames(keyEntries.flatMap(([, templates]) => templates))]
    }),
  )
  const fixedQueryTemplates = compiled.filter((candidate) => candidate.fixedQuery.length > 0)
  // A fixed value in another case, as `type=Post` for `type=post`, can be another feed on the
  // server, so only the fixed case mark reads it as the same.
  const isSameFixedValue = (value: string, fixedValue: string, isCaseFree: boolean): boolean => {
    return isCaseFree
      ? isAnyOf(value, fixedValue, (text) => text.toLowerCase())
      : value === fixedValue
  }
  // A parameter another template taking the same host and path sets to a value this one does
  // not set, tells the two apart too, also across keys, as `type=comments` on `/feed`.
  const getPathSelectorNames = (
    template: RowTemplate,
    hostPath: string,
    isWwwOptional: boolean,
    isCaseFree: boolean,
  ): Array<string> => {
    return fixedQueryTemplates
      .filter((candidate) => {
        return (isWwwOptional ? candidate.optionalWwwRegex : candidate.asGivenRegex).test(hostPath)
      })
      .flatMap((candidate) => candidate.fixedQuery)
      .filter(([name, value]) => {
        return !template.fixedQuery.some(([ownName, ownValue]) => {
          return isNameOf(name, ownName) && isSameFixedValue(value, ownValue, isCaseFree)
        })
      })
      .map(([name]) => name)
  }

  const hasUnlistedSelector = (
    template: RowTemplate,
    tableUrl: TableUrl,
    isWwwOptional: boolean,
    isCaseFree: boolean,
  ): boolean => {
    // A URL with no query has no parameter to refuse.
    if (!tableUrl.url.search) {
      return false
    }

    const row = rows[template.rowIndex]
    const names = [
      ...keySelectorNames[row.key],
      ...getPathSelectorNames(template, tableUrl.hostPath, isWwwOptional, isCaseFree),
    ]

    // A passed query takes every parameter, so none names a feed the row doesn't know.
    if (names.length === 0 || template.passedName !== undefined) {
      return false
    }

    const rowFixedQuery = compiledRows[template.rowIndex].flatMap(
      (candidate) => candidate.fixedQuery,
    )
    const openNames = [...template.valueNames, ...template.optionalNames]

    return [...readQuery(tableUrl).searchParams].some(([name, value]) => {
      const isSelectorName = isNameOf(name, names)
      const isOpenName = isNameOf(name, openNames)

      if (!isSelectorName || isOpenName) {
        return false
      }

      return !rowFixedQuery.some(([fixedName, fixedValue]) => {
        return isNameOf(name, fixedName) && isSameFixedValue(value, fixedValue, isCaseFree)
      })
    })
  }

  // Fixed text in another case, as `/Blog` for `/blog`, can be another page on the server, so a
  // template refuses a URL in another case unless the fixed case mark lets it read, as a lenient
  // match.
  const isCaseDrifted = (
    template: RowTemplate,
    tableUrl: TableUrl,
    matches: ReadMatches,
    params: Record<string, UrlValue>,
    lowercaseNames: Array<string>,
  ): boolean => {
    // A loose read, so an escape never lets the case in.
    const isRead = (isRespelled: boolean, isCaseFree: boolean): boolean => {
      const read = template.readRawParams(
        tableUrl,
        matches,
        params,
        lowercaseNames,
        isRespelled,
        isCaseFree,
        true,
      )

      return read !== undefined
    }

    if (isRead(false, false) || isRead(true, false)) {
      return false
    }

    if (isRead(true, true)) {
      return true
    }

    // A URL behind an open tail reads no raw values, so its fixed text is checked on its path.
    return !template.isCaseKept(matches)
  }

  // A template that takes a URL, without values where it refuses the URL.
  type TakenTemplate = {
    template: RowTemplate
    params?: Record<string, UrlValue>
    // The decoded matches the values were read from.
    matches?: ReadMatches
    // The values the value case mark lowercased, which the URL spells otherwise.
    lowercaseNames: Array<string>
    tableUrl: TableUrl
    isWwwOptional: boolean
    // Whether a mark was needed for the URL to read: the other trailing slash, `;` or `&amp;`
    // read as `&`, `%7C` read as `|`, or copies of a case-marked name in two cases.
    isMarkNeeded: boolean
    // The template whose check refused the URL, which passes it on only to its own shape.
    checkRefused?: RowTemplate
  }
  type FoundTemplate = Required<Omit<TakenTemplate, 'checkRefused'>>

  // The first template that takes the URL decides. A value a check refuses passes the URL on only
  // to a template of the same shape, as a row for another value of `format`, and a parameter that
  // names a feed the template doesn't know to every later one. Under `isFallThrough` both do.
  // A template the trailing slash mark lets read the URL decides unless a template of its shape
  // takes the URL with the slash as written, as `/p{id}/` does `/p1/` behind `/p{id}`.
  const findTemplate = (
    tableUrl: TableUrl,
    isWwwOptional: boolean,
    origin?: ReadOrigin,
    isPassedOn = options.isFallThrough === true,
  ): TakenTemplate | undefined => {
    let refused: TakenTemplate | undefined
    let slashRead: TakenTemplate | undefined
    let checkRefused: RowTemplate | undefined

    for (const template of inReadOrder) {
      if (checkRefused && checkRefused.shape !== template.shape) {
        continue
      }

      if (slashRead && slashRead.template.shape !== template.shape) {
        continue
      }

      const spelledRead = template.readParams(tableUrl, isWwwOptional, false, origin)
      let read = spelledRead

      if (!read && template.isSlashFree && !slashRead) {
        read = template.readParams(tableUrl, isWwwOptional, true, origin)
      }

      if (!read) {
        continue
      }

      const writtenParams = read.values
      const pipedParams = { ...writtenParams }

      for (const name of template.pipeNames) {
        const value = pipedParams[name]

        if (isString(value)) {
          setKey(pipedParams, name, toPipeText(value))
        }
      }

      const isPipeRead = template.pipeNames.some((name) => {
        return pipedParams[name] !== writtenParams[name]
      })
      // The checks and everything that reads the values later see a marked value in lowercase.
      const params = lowercaseMarked(
        pipedParams,
        lenient.valueCase,
        checks,
        rowChecks[template.rowIndex],
      )
      // A marked value whose copies the URL writes in two cases, as `alice` and `Alice`, is
      // lowercased in every copy, where no check refuses it in lowercase.
      const isCopyLowercased = read.isCaseBlind && params !== pipedParams
      const lowercaseNames = Object.keys(params).filter((name) => {
        return (
          (isCopyLowercased && (lenient.valueCase ?? []).includes(name)) ||
          !isSameValue(params[name], pipedParams[name], (left, right) => left === right)
        )
      })
      const isCaseDrift = isCaseDrifted(template, tableUrl, read.matches, params, lowercaseNames)

      if (isCaseDrift && !hasTextCaseMark) {
        continue
      }

      const isCheckRefused = template.toRefusal(params) !== undefined

      const isSelectorListed = !hasUnlistedSelector(template, tableUrl, isWwwOptional, false)
      // A fixed value the URL gives in another case needs the fixed case mark.
      const isSelectorCaseFree =
        !isSelectorListed &&
        hasTextCaseMark &&
        !hasUnlistedSelector(template, tableUrl, isWwwOptional, true)

      if (!isCheckRefused && (isSelectorListed || isSelectorCaseFree)) {
        const taken: TakenTemplate = {
          template,
          params,
          matches: read.matches,
          lowercaseNames,
          tableUrl,
          isWwwOptional,
          isMarkNeeded:
            (isWwwOptional && !template.asGivenRegex.test(tableUrl.hostPath)) ||
            isPipeRead ||
            read.isCaseBlind ||
            !spelledRead ||
            isSelectorCaseFree ||
            isCaseDrift,
        }

        if (spelledRead) {
          return taken
        }

        slashRead = taken
        continue
      }

      if (isCheckRefused && !isPassedOn && !checkRefused) {
        checkRefused = template
      }

      if (!refused) {
        refused = {
          template,
          lowercaseNames: [],
          tableUrl,
          isWwwOptional,
          isMarkNeeded: false,
        }
      }
    }

    return slashRead ?? (refused && { ...refused, checkRefused })
  }

  // A URL read in its own spelling. With `isTailTaken` the read also takes a URL behind an open
  // tail, for its raw values alone, since such a URL has no main URL.
  const readRawParams = (
    { template, matches, params, lowercaseNames, tableUrl }: FoundTemplate,
    isTailTaken = false,
  ): RawRead | undefined => {
    // An entity left after `&amp;` is read as `&`, as in `&amp;amp;`, or a pair that starts with
    // `amp;`, is written back as `&amp;`, which the mark reads as another query.
    const hasEntityLeft =
      hasAmpersandMark &&
      readQuery(tableUrl).pairs.some((pair) => pair.text.startsWith(entityPrefix))

    if (hasEntityLeft) {
      return
    }

    const readAs = (isRespelled: boolean, isCaseFree: boolean, isLoose: boolean) => {
      return template.readRawParams(
        tableUrl,
        matches,
        params,
        lowercaseNames,
        isRespelled,
        isCaseFree,
        isLoose,
        isTailTaken,
      )
    }
    // Every URL the decoded read takes is read loosely, so it has a main URL, and is not exact.
    const rawRead = readAs(false, false, false) ?? readAs(false, false, true)

    if (rawRead || !(template.isSlashFree || template.isSlashRun || hasTextCaseMark)) {
      return rawRead
    }

    return readAs(true, hasTextCaseMark, true)
  }

  const readTableTemplate = (
    tableUrl: TableUrl,
    origin?: ReadOrigin,
    isPassedOn?: boolean,
  ): TakenTemplate | undefined => {
    // Without the `www` mark a host reads only as a row writes it.
    if (!hasHostWwwMark(options)) {
      if (!asGivenRegex.test(tableUrl.hostPath)) {
        return
      }

      return findTemplate(tableUrl, false, origin, isPassedOn)
    }

    // With `www` a tenant, a host as given wins, so `www.example.com` is the tenant `www`.
    const asGiven =
      options.isWwwTenant && asGivenRegex.test(tableUrl.hostPath)
        ? findTemplate(tableUrl, false, origin, isPassedOn)
        : undefined

    if (asGiven) {
      return asGiven
    }

    if (optionalWwwRegex.test(tableUrl.hostPath)) {
      return findTemplate(tableUrl, true, origin, isPassedOn)
    }
  }

  // The template a URL is read by. Under the ampersand mark the server sees the query with `&`, so
  // the pairs are the ones of the query with `&amp;` read as `&`.
  const readTemplate = (url: string, origin?: ReadOrigin): FoundTemplate | undefined => {
    const givenUrl = readTableUrl(url)
    const tableUrl = givenUrl && dropHostWww(dropTenantWww(givenUrl, options))

    // A host no row takes is none of the rows, so the query is never read for the marks.
    if (!tableUrl || !canTakeHost(tableUrl.hostname)) {
      return
    }

    const takesHostPath = (): boolean => {
      return [asGivenRegex, optionalWwwRegex].some((regex) => regex.test(tableUrl.hostPath))
    }
    let readableUrl = tableUrl

    if (hasAmpersandMark && takesHostPath() && readQuery(tableUrl).pairs.some(isEntityPair)) {
      const { pairs, hash } = readQuery(tableUrl)

      readableUrl = { ...tableUrl, query: toUrlQuery(readAmpersandEntities(pairs), hash) }
    }

    const hasSemicolon = lenient.semicolonSeparator === true && readableUrl.url.search.includes(';')

    if (hasSemicolon && takesHostPath()) {
      const { pairs, hash } = readQuery(readableUrl)

      readableUrl = { ...readableUrl, query: toUrlQuery(readSemicolons(pairs), hash) }
    }

    const found = readTableTemplate(readableUrl, origin)

    if (!found?.params || !found.matches) {
      return
    }

    // A rest value reads the query as the URL spells it, so a mark's rewrite of it read nothing.
    const isRewriteRead = readableUrl !== tableUrl && found.template.restName === undefined
    const isWwwDropped = tableUrl !== givenUrl
    const isMarkNeeded = found.isMarkNeeded || isRewriteRead || isWwwDropped

    return { ...found, params: found.params, matches: found.matches, isMarkNeeded }
  }

  // The template's URL built from the sample values, the first of each kind its checks pass, with
  // the base empty and every query name it may leave out left out.
  const buildSampleUrl = (template: RowTemplate): string | undefined => {
    const parsed = parsedRows[template.rowIndex][compiledRows[template.rowIndex].indexOf(template)]
    const toSamples = (placeholder: string): Array<UrlValue> => {
      const name = toBareName(placeholder)

      if (name === parsed.jobs.schemeName) {
        return ['https']
      }

      if (name === parsed.jobs.hostName) {
        return template.hostHint?.names ?? []
      }

      if (name === parsed.jobs.parentName) {
        return (options.hosts?.tenant ?? []).filter(isString)
      }

      if (isMultiSegment(placeholder)) {
        return sampleLists
      }

      return parsed.reservedNames.includes(name) ? sampleReservedValues : sampleValues
    }
    const values: Record<string, UrlValue> = {}

    for (const placeholder of template.names) {
      if (placeholder === 'base*') {
        continue
      }

      const name = toBareName(placeholder)
      const sample = toSamples(placeholder).find((candidate) => {
        return template.toRefusal({ ...values, [name]: candidate }) === undefined
      })

      if (sample === undefined) {
        return
      }

      setKey(values, name, sample)
    }

    return template.fillUrl(values)
  }

  // The template whose check refuses the sample URL of another, and the template of another shape
  // that reads it once a URL a check refuses passes on.
  const findHiddenRead = (template: RowTemplate): HiddenRead | undefined => {
    const url = buildSampleUrl(template)
    const tableUrl = url === undefined ? undefined : readTableUrl(url)
    const refusing = tableUrl && readTableTemplate(tableUrl)?.checkRefused
    const hidden = tableUrl && refusing && readTableTemplate(tableUrl, undefined, true)

    if (!url || !refusing || !hidden?.params) {
      return
    }

    return { refusing, hidden: hidden.template, url }
  }

  // Each pair of rows where a check refusal hides the second, once, with the first URL found.
  const findHiddenRows = (): Array<UrlHiddenRow<Row>> => {
    const hiddenReads: Array<HiddenRead> = []
    const hasCheck = [checks, ...rowChecks].some((functions) => Object.keys(functions).length > 0)
    const shapes = new Set(claimed.map((template) => template.shape))

    // A table without a check refuses no URL, and one of one shape passes a refused URL on to all.
    if (options.isFallThrough || !hasCheck || shapes.size < 2) {
      return []
    }

    for (const template of claimed) {
      let hiddenRead: HiddenRead | undefined

      // A check may throw on a sample value no URL it reads holds, as a value left out.
      try {
        hiddenRead = findHiddenRead(template)
      } catch {}

      const isListed = hiddenReads.some((listed) => {
        return (
          listed.refusing.rowIndex === hiddenRead?.refusing.rowIndex &&
          listed.hidden.rowIndex === hiddenRead.hidden.rowIndex
        )
      })

      if (hiddenRead && !isListed) {
        hiddenReads.push(hiddenRead)
      }
    }

    const toText = (template: RowTemplate): string => {
      const { main, aliases = [] } = rows[template.rowIndex]

      return [main, ...aliases][compiledRows[template.rowIndex].indexOf(template)]
    }

    return hiddenReads.map(({ refusing, hidden, url }) => {
      return {
        key: rows[refusing.rowIndex].key,
        row: copyRow(rows[refusing.rowIndex]),
        template: toText(refusing),
        hiddenRow: copyRow(rows[hidden.rowIndex]),
        hiddenTemplate: toText(hidden),
        url,
      }
    })
  }

  // The values of a read are typed from the key it read, which a read here holds as any key.
  const toMatch = (
    match: UrlKeyMatch<string, UrlRow> & { key: Key; row: Row },
  ): UrlMatch<Key, Row> => {
    return match as UrlMatch<Key, Row>
  }

  type RootRow = UrlRow<Key> & { rootRowIndex: number; isMainRead: boolean }
  type RootTable = TableParts<Key, RootRow>
  type RootTables = Record<'all' | 'fixed' | 'based' | 'basedFixed', RootTable>

  // The rows whose host is one placeholder as rows on one fixed host, which stands for whatever
  // host and base a URL is read under. Every other part of a read is the one a table on a fixed
  // host does.
  const defineRootUrls = ({ isBaseNeeded, takesTemplate }: RootUrlsOptions): RootTable => {
    const rootRows: Array<RootRow> = []
    const rootNames: Array<Array<OriginNames>> = []

    for (const [rootRowIndex, row] of rows.entries()) {
      const standIns: Array<string> = []
      const standInNames: Array<OriginNames> = []
      let isMainRead = false

      for (const [index, parsed] of parsedRows[rootRowIndex].entries()) {
        const { schemeName, hostName } = parsed.jobs

        if (hostName === undefined) {
          continue
        }

        // Everything behind the host as written, the query names of `{?url}` and `{&q}` included.
        const rest = parsed.text.slice(`${parsed.scheme}://${parsed.host}`.length)
        const hasBase = rest.startsWith(basePlaceholder)
        const standInRest = hasBase ? rest.slice(basePlaceholder.length) : rest
        const standIn = parseTemplate(`${standInOrigin}${standInRest}`)

        if ((isBaseNeeded && !hasBase) || !takesTemplate(standIn)) {
          continue
        }

        standIns.push(standIn.text)
        standInNames.push({ schemeName, hostName })

        if (index === 0) {
          isMainRead = true
        }
      }

      const [main, ...aliases] = standIns

      if (main !== undefined) {
        rootRows.push({ ...row, key: row.key, main, aliases, rootRowIndex, isMainRead })
        rootNames.push(standInNames)
      }
    }

    return createTable({
      rows: rootRows,
      options: { ...options, hosts: undefined },
      originNames: rootNames,
    })
  }

  // Defined on the first any-host read, so a table never read that way compiles no pattern.
  let rootTables: RootTables | undefined

  const getRootTables = (): RootTables => {
    if (!rootTables) {
      rootTables = {
        all: defineRootUrls({ isBaseNeeded: false, takesTemplate: () => true }),
        fixed: defineRootUrls({ isBaseNeeded: false, takesTemplate: hasFixedPath }),
        based: defineRootUrls({ isBaseNeeded: true, takesTemplate: () => true }),
        basedFixed: defineRootUrls({ isBaseNeeded: true, takesTemplate: hasFixedPath }),
      }
    }

    return rootTables
  }

  // A URL read only by the rows whose host is one placeholder, whatever its host: under the base
  // given, or under the base its own path shows. A row without `{/base*}` reads only an empty base.
  const readRooted = (url: string, readOptions: UrlReadOptions): UrlMatch<Key, Row> | undefined => {
    const rootedUrl = readRootedUrl(url)

    if (!rootedUrl) {
      return
    }

    const { parsedUrl, segments } = rootedUrl
    const isSlashRun = lenient.slashRun === true
    const baseLengths = isSlashRun ? rootedUrl.runBaseLengths : rootedUrl.baseLengths
    const tables = getRootTables()
    // A base is the first segments of the path, with the empty one in front of its first slash,
    // and without the empty ones of a run of slashes.
    const readBehind = (isFixed: boolean, baseLength: number) => {
      const base = rootedUrl.bases.slice(1, baseLength).filter((segment) => segment)
      const writtenBase = segments.slice(1, baseLength).filter((segment) => segment)
      const table =
        baseLength > 1
          ? tables[isFixed ? 'basedFixed' : 'based']
          : tables[isFixed ? 'fixed' : 'all']

      const origin: ReadOrigin = {
        scheme: parsedUrl.protocol.slice(0, -1),
        host: parsedUrl.host,
        base: base.length > 0 ? base : undefined,
        writtenBase: base.length > 0 ? writtenBase : undefined,
      }

      // The values read hold the scheme and host under the names the row gives them, and the
      // base, a marked base in lowercase.
      return table.readStandIn(toStandInUrl(rootedUrl, baseLength), origin)
    }
    const readUnder = (baseLength: number): UrlMatch<Key, Row> | undefined => {
      const match = readBehind(false, baseLength)

      if (!match) {
        return
      }

      const row = rows[match.row.rootRowIndex]
      // A row's slash run mark covers only the path its template writes, not the base.
      const isRunInBase = segments.slice(1, baseLength).includes('')

      return toMatch({
        key: row.key,
        values: match.values,
        row: copyRow(row),
        isAliasMatch: match.isAliasMatch || !match.row.isMainRead,
        isExactMatch: false,
        isLenientMatch: match.isLenientMatch || isRunInBase,
        rawValues: match.rawValues,
      })
    }

    if (readOptions.base !== undefined) {
      const basePath = toSegments(readOptions.base)
      let baseLength = basePath.length + 1

      // Under the slash run mark the base given can hold a run of slashes in the URL, so it ends
      // behind as many segments as it has, the empty ones skipped.
      if (isSlashRun && basePath.length > 0) {
        let count = 0

        for (let index = 1; index < segments.length; index++) {
          if (segments[index]) {
            count += 1
          }

          if (count === basePath.length) {
            baseLength = index + 1

            break
          }
        }
      }

      // Whole segments are compared, so the base `/forum` is no base of `/forums`.
      const urlBase = toSegments(segments.slice(1, baseLength))
      const isUnder =
        urlBase.length === basePath.length &&
        urlBase.every((segment, index) => {
          return isAnyOf(decodePath(segment), decodePath(basePath[index]), (text) =>
            text.toLowerCase(),
          )
        })

      if (!isUnder) {
        return
      }

      return readUnder(baseLength)
    }

    // A row of values alone reads `/forum/viewtopic.php` with no base, as a user in a group, so
    // the bases a row with fixed text reads the URL under go first, each list shortest first.
    for (const baseLength of baseLengths) {
      const match = readBehind(true, baseLength) ? readUnder(baseLength) : undefined

      if (match) {
        return match
      }
    }

    for (const baseLength of baseLengths) {
      const match = readUnder(baseLength)

      if (match) {
        return match
      }
    }
  }

  // A URL read by the table's own rows. A row on the stand-in host gets the scheme, host and base
  // the URL is read under.
  const readOwn = (url: string, origin?: ReadOrigin): UrlMatch<Key, Row> | undefined => {
    const found = readTemplate(url, origin)

    if (!found) {
      return
    }

    const row = rows[found.template.rowIndex]
    // The tail is read for the checks alone: no feed is built from it.
    const values = omit(found.params, [openTailName])
    const rawRead = readRawParams(found)
    // A URL with no main URL, as one behind an open tail, still has raw values.
    const valuesRead = rawRead ?? readRawParams(found, true)
    // A value the value case mark lowercased needed the mark, and one already in lowercase did not.
    const isLenientMatch =
      found.isMarkNeeded || found.lowercaseNames.length > 0 || valuesRead?.isRespelled === true
    const isSchemeRewritten =
      found.template.isHttpsWritten && found.tableUrl.url.protocol === 'http:'
    const rawValues = valuesRead && found.template.toRawValues(valuesRead, origin)

    return toMatch({
      key: row.key,
      values,
      row: copyRow(row),
      isAliasMatch: found.template.isAlias,
      isExactMatch:
        rawRead !== undefined && !rawRead.isLoose && !isLenientMatch && !isSchemeRewritten,
      isLenientMatch,
      rawValues,
    })
  }

  const readUrl: UrlTable<Key, Row>['readUrl'] = (url, readOptions) => {
    if (readOptions?.base !== undefined || readOptions?.isAnyHost) {
      return readRooted(url, readOptions)
    }

    return readOwn(url)
  }

  // Whether a value a template reads is a value the source URL read: in any case for a host value
  // and one a value case mark covers.
  const isSameRead = (
    template: RowTemplate,
    name: string,
    value: UrlValue | undefined,
    sourceValue: UrlValue | undefined,
  ): boolean => {
    if ([...(lenient.valueCase ?? []), ...template.hostNames].includes(name)) {
      return isSameValue(value, sourceValue, (left, right) =>
        isAnyOf(left, right, (text) => text.toLowerCase()),
      )
    }

    return isSameValue(value, sourceValue, (left, right) => left === right)
  }

  // The URL a template read, written as its row's main URL, or undefined where it cannot be.
  const writeMainUrl = (
    template: RowTemplate,
    tableUrl: TableUrl,
    rawRead: RawRead,
  ): string | undefined => {
    const { url } = tableUrl
    const [main] = compiledRows[template.rowIndex]
    // The query and the fragment behind a reserved value are part of it, and stay as written but
    // where the pipe escape mark reads `%7C` as `|`.
    const writtenRest = readWrittenRest(tableUrl)
    const { restName } = template
    const hasReserved = restName !== undefined
    const isRestPiped = hasReserved && template.pipeNames.includes(restName)
    const reservedRest = isRestPiped ? toPipeText(writtenRest) : writtenRest
    const pairs = hasReserved ? [] : rawRead.pairs.filter((pair) => pair.text)
    // A parameter the main URL does not name stays, only when its `{?a,b}` names it where it has
    // one, and never under `isQueryKept: false`.
    const isKept = (pair: QueryPair): boolean => {
      // A passed query takes every pair, so each one is a value of the main URL.
      if (main.passedName !== undefined) {
        return true
      }

      if (main.optionalNames.length > 0 || options.isQueryKept === false) {
        return isNamed(pair, main.optionalNames)
      }

      return true
    }

    // A respelled or loosely read URL is written from its values, as an alias is, so the main URL
    // has the slash, the fixed text and the one copy of each pair its template writes.
    const isPrettySpelled =
      !main.hasPrettierValue(rawRead.params) &&
      !main.hasOtherName(pairs) &&
      (main.passedName === undefined ||
        pairs.every((pair) => main.spellUrlPair(pair).text === pair.text))

    if (!template.isAlias && !rawRead.isRespelled && !rawRead.isLoose && isPrettySpelled) {
      const origin = url.port ? undefined : main.getHttpsOrigin(rawRead.params)

      if (hasReserved) {
        return `${origin ?? url.origin}${rawRead.pathname}${reservedRest}`
      }

      const mainPairs = pairs.filter((pair) => {
        return isNamed(pair, main.ownNames) || main.isFlagPair(pair, rawRead.values) || isKept(pair)
      })
      const stayingPairs = main.orderPairs(mainPairs, rawRead.values)
      // A query that needs no change stays as written, an empty one, an empty pair and a bare `#`
      // included.
      const rest =
        writeQuery(stayingPairs) === writeQuery(pairs)
          ? `${writeQuery(rawRead.pairs)}${rawRead.hash ?? readQuery(tableUrl).hash}`
          : `${writeQuery(stayingPairs)}${rawRead.hash ?? readQuery(tableUrl).hash}`

      return `${origin ?? url.origin}${rawRead.pathname}${rest}`
    }

    // A value the alias reads under an optional name is written where the main URL writes it.
    const movedNames = template.optionalNames.filter((name) => main.checkNames.includes(name))
    const ownNames = [...template.ownNames, ...main.ownNames, ...movedNames]
    const isOwnFlag = (pair: QueryPair): boolean => {
      return template.isFlagPair(pair, rawRead.values) || main.isFlagPair(pair, rawRead.values)
    }
    const keptPairs = pairs
      .filter((pair) => !isNamed(pair, ownNames) && !isOwnFlag(pair) && isKept(pair))
      .map((pair) => (main.passedName === undefined ? pair : main.spellUrlPair(pair)))
    const rawUrl = main.getRawUrl(rawRead, keptPairs)

    if (!rawUrl) {
      return
    }

    // An `https` URL read by its row's main template stays `https`, as it does on an exact read.
    const isSchemeKept = !template.isAlias && url.protocol === 'https:'
    const base = isSchemeKept ? rawUrl.base.replace(httpSchemeRegex, 'https:') : rawUrl.base
    const mainUrl = `${base}${writeQuery(rawUrl.pairs)}`

    // A port the main URL cannot keep, as one on a host it writes itself, leaves the URL as it is.
    if (url.port && parseUrl(mainUrl)?.port !== url.port) {
      return
    }

    // An `https` URL is never written down to `http`.
    if (url.protocol === 'https:' && startsWithAnyOf(mainUrl, 'http:')) {
      return
    }

    const hasOtherValue = pairs.some((pair) => {
      const isMainPair = isNamed(pair, main.ownNames) && !isNamed(pair, template.ownNames)
      const isMainFlag =
        main.isFlagPair(pair, rawRead.values) && !template.isFlagPair(pair, rawRead.values)

      if (!isMainPair && !isMainFlag) {
        return false
      }

      const values = main.readOwnPair(pair, rawRead.values)

      return !values?.every(([name, value]) => isSameRead(main, name, value, rawRead.values[name]))
    })

    // A parameter or a flag the main URL sets, given under another value, is read differently
    // from server to server.
    if (hasOtherValue) {
      return
    }

    // A parameter the main URL sets, given twice, is read differently from server to server.
    const isMainPairTwice = main.ownNames.some((name) => {
      return (
        !isNameOf(name, template.ownNames) && pairs.filter((pair) => isNamed(pair, name)).length > 1
      )
    })

    if (isMainPairTwice) {
      return
    }

    // A value the main URL has no place for is left out, its query and fragment with it.
    if (hasReserved) {
      return main.restName === undefined
        ? `${mainUrl}${rawUrl.hash ?? ''}`
        : `${mainUrl}${reservedRest}`
    }

    // A fragment the alias writes is its own, and no part of a main URL that writes none. A bare
    // `#` stays.
    const givenHash = template.hasFragment ? '' : readQuery(tableUrl).hash

    // The fragment stays as given, as on a URL already on its main host.
    return `${mainUrl}${rawUrl.hash ?? givenHash}`
  }

  // A strict build of the values the main URL reads keeps its fixed text as the template writes it.
  // The pairs no row names are spelled strictly too.
  const writeStrictMainUrl = (readBack: FoundTemplate, mainUrl: string): string | undefined => {
    const [main] = compiledRows[readBack.template.rowIndex]
    const values = omit(readBack.params, [openTailName])

    const templateUrl = main.getUrl(values, 'strict').url
    const parsedMainUrl = parseUrl(mainUrl)

    if (!templateUrl || !parsedMainUrl) {
      return
    }

    // The origin is the one the main URL writes, so an `https` URL on an `http` template keeps
    // `https`, and a port stays.
    const builtUrl = templateUrl.replace(originRegex, parsedMainUrl.origin)

    // A reserved value holds the query, which stays as the value writes it.
    if (main.restName !== undefined) {
      return builtUrl
    }

    // A fragment the main URL writes is built strictly too, and any other stays as given.
    const hashStart = main.hasFragment ? builtUrl.indexOf('#') : builtUrl.length
    const hash = main.hasFragment ? builtUrl.slice(hashStart) : cutHref(parsedMainUrl).hash
    const builtBody = builtUrl.slice(0, hashStart)
    const queryStart = builtBody.includes('?') ? builtBody.indexOf('?') : builtBody.length
    // The build wrote every pair the row names, its optional ones and flags included, and a passed
    // query took every other pair.
    const keptPairs = parseQuery(parsedMainUrl.search)
      .filter((pair) => {
        return (
          pair.text &&
          !isNamed(pair, [...main.ownNames, ...main.optionalNames]) &&
          !main.isFlagPair(pair, values) &&
          main.passedName === undefined
        )
      })
      .map((pair) => main.spellUrlPair(pair, 'strict'))
    const pairs = [...parseQuery(builtBody.slice(queryStart)), ...keptPairs]
    const base = writeBase(builtBody.slice(0, queryStart), pairs)

    return `${base}${writeQuery(pairs)}${hash}`
  }

  // The read of a main URL under the row and the values of the URL it was written from.
  const readMainUrl = (mainUrl: string, source: FoundTemplate): FoundTemplate | undefined => {
    // A kept parameter can pick another row on the main URL's path, as `type=comments` on `/feed`.
    const readBack = readTemplate(mainUrl)

    if (readBack?.template.rowIndex !== source.template.rowIndex) {
      return
    }

    // A value moved into the main URL can hold its fixed text, as `Alice_by_Bob` written into
    // `{board}_by_{user}`, so the main URL reads under other values.
    const { optionalNames, passedName } = readBack.template
    const isReadAsWritten = Object.entries(readBack.params).every(([name, value]) => {
      const sourceValue = source.params[name]

      // A pair the source does not name is copied into the main URL as written, as `page=3` from
      // an alias into `{?page}`, so it holds no fixed text of the main URL.
      if (sourceValue === undefined && (optionalNames.includes(name) || name === passedName)) {
        return true
      }

      return isSameRead(readBack.template, name, value, sourceValue)
    })

    if (!isReadAsWritten) {
      return
    }

    return readBack
  }

  // A URL written as its row's main URL, every value as spelled but where a mark covers it, and a
  // main URL as itself. A main URL under `http` or another `www` is rewritten too. Any other
  // difference, a URL with credentials and a value or a port the main URL cannot keep give nothing.
  const getMainUrl: UrlTable<Key, Row>['getMainUrl'] = (url, writeOptions) => {
    const found = readTemplate(url)

    if (!found) {
      return
    }

    const sourceUrl = found.tableUrl.url

    if (sourceUrl.username || sourceUrl.password) {
      return
    }

    // Where `www` can be a tenant, a URL read only by setting it aside is not known to be this row.
    if (options.isWwwTenant && found.isWwwOptional) {
      return
    }

    const rawRead = readRawParams(found)

    if (!rawRead) {
      return
    }

    const mainUrl = writeMainUrl(found.template, found.tableUrl, rawRead)

    if (!mainUrl) {
      return
    }

    const isStrict = writeOptions?.encoding === 'strict'

    if (!isStrict && mainUrl === sourceUrl.href) {
      return mainUrl
    }

    const readBack = readMainUrl(mainUrl, found)

    if (!readBack) {
      return
    }

    // A strict build writes `caf%E9` and `caf%25E9` alike as `caf%25E9`, both read as one value. A
    // pair an alias keeps can land in the main URL's passed query.
    const mainRawRead = isStrict ? readRawParams(readBack) : undefined

    if (mainRawRead && readBack.template.hasNonUtf8Value(mainRawRead)) {
      return
    }

    const writtenUrl = isStrict ? writeStrictMainUrl(readBack, mainUrl) : mainUrl

    // A strict build respells a value the row reads as written, as `a|b` in `{+path}` as `a%7Cb`.
    if (isStrict && (!writtenUrl || !readMainUrl(writtenUrl, readBack))) {
      return
    }

    // A main URL is written as a URL parser writes it, a value moved into the host in lowercase,
    // so the main URL of a main URL is itself.
    return parseUrl(writtenUrl)?.href
  }

  // The table for one page: the scheme, a host of one placeholder and the tenant domain under
  // `hosts.tenant` come from the page URL, as `example.co.uk` for `alice.example.co.uk`. A value
  // the caller passes wins, so a caller passes the `base` the page names.
  // Whether a URL is on a host some row reads, after the same `www` a read drops in front of a
  // tenant label, whatever its path.
  const isOwnHost: UrlTable<Key, Row>['isOwnHost'] = (url) => {
    const givenUrl = readTableUrl(url)
    const tableUrl = givenUrl && dropTenantWww(givenUrl, options)

    if (!tableUrl || !canTakeHost(tableUrl.hostname)) {
      return false
    }

    return claimed.some((candidate) => candidate.takesHost(tableUrl.hostname))
  }

  const forSite: UrlTable<Key, Row>['forSite'] = (url) => {
    const parsedUrl = parseUrl(url)

    if (!parsedUrl || !isHttpUrl(parsedUrl)) {
      return
    }

    const site: SiteOrigin = {
      scheme: parsedUrl.protocol.slice(0, -1),
      host: parsedUrl.host,
      parent: getListedDomain(parsedUrl.hostname, options.hosts?.tenant),
    }

    return {
      buildUrl: (key, values, buildOptions) => buildUrl(key, values, buildOptions, site),
      buildUrls: (key, values, buildOptions) => buildUrls(key, values, buildOptions, site),
    }
  }

  return {
    table: {
      rows: rows.map(copyRow),
      buildUrl: (key, values, buildOptions) => buildUrl(key, values, buildOptions),
      buildUrls: (key, values, buildOptions) => buildUrls(key, values, buildOptions),
      readUrl,
      getMainUrl,
      isOwnHost,
      forSite,
    },
    checkNames,
    readStandIn: readOwn,
    findHiddenRows,
  }
}

// The finder of each table's hidden rows, run only when asked, since it reads a URL per template.
const hiddenRowFinders = new WeakMap<object, () => Array<UrlHiddenRow<unknown>>>()

// One table of URLs, keyed by what each row is. `buildUrl` writes a row's URL from the values a
// page gave, `buildUrls` lists every spelling of it, `readUrl` takes a URL back to its row and
// values, and `getMainUrl` writes a URL in its row's main spelling.
export const defineTable = <const Row extends UrlRow>(
  givenRows: Array<Row>,
  options: UrlTableOptions = {},
): UrlTable<Row['key'], Row> => {
  const parts = createTable({ rows: givenRows, options })

  validateCheckNames(parts.checkNames)

  hiddenRowFinders.set(parts.table, parts.findHiddenRows)

  return parts.table
}

// The rows of a table a check refusal hides, each with a URL that shows it: a row of another
// shape takes the URL first and its check refuses it, so a table without `isFallThrough` never
// tries the row. A test asserts there are none.
export const findHiddenRows = <Key extends string, Row>(
  table: UrlTable<Key, Row>,
): Array<UrlHiddenRow<Row>> => {
  // A table is keyed to the finder of its own rows.
  const hiddenRows = hiddenRowFinders.get(table)?.() as Array<UrlHiddenRow<Row>> | undefined

  return hiddenRows ?? []
}
