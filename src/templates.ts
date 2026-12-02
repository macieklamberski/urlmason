import {
  coerceArray,
  decodeFormPart,
  decodePath,
  decodePercent,
  encodePathSegment,
  escapeRegex,
  execOn,
  getQueryParamValues,
  isAnyOf,
  isBoolean,
  isHttpUrl,
  isNullish,
  isNumber,
  isObject,
  isPlainObject,
  isPresent,
  isString,
  parseUrl,
  setKey,
  toPercentEscape,
  trimArray,
  trimObject,
} from 'trousse'
import {
  type TemplateNameLists,
  validateAdjacentValues,
  validateBasePlacement,
  validateBraces,
  validateDotSegments,
  validateExpressions,
  validateFragment,
  validateHostLabels,
  validateHostText,
  validateKeywords,
  validateListPairs,
  validateOldSpellings,
  validateOptionalPlacement,
  validateParamNames,
  validatePrototypeNames,
  validateQueryPlaceholders,
  validateQueryValueNames,
  validateReservedNames,
  validateReservedPlacement,
  validateTemplateMatch,
} from './rules.js'
import type { UrlEncoding, UrlLenient, UrlMap, UrlValue, UrlValues } from './types.js'
import {
  decodeUnreservedEscapes,
  encodeDecoded,
  encodeStrictValue,
  pathKeptRegex,
  queryKeptRegex,
  queryNameKeptRegex,
  singleEscapeRegex,
} from './utils/escapes.js'
import { nonAsciiLabelRegex } from './utils/hosts.js'
import { dotSegmentRegex, toSegments, toWrittenOffset, trailingSlashRegex } from './utils/paths.js'
import {
  appendValue,
  encodeText,
  entityPrefix,
  isNamed,
  isNameOf,
  nonAsciiRegex,
  parseQuery,
  type QueryPair,
  toFlagNames,
  toPair,
  writeBase,
  writeQuery,
} from './utils/queries.js'
import { toEscapedLiteralSource, toLengthGuard, toLiteralSource } from './utils/regexes.js'
import { type MapText, toAsciiLowerCaseText } from './utils/texts.js'

export type TemplatePart = 'host' | 'path' | 'query' | 'fragment'

export type TextPart = Exclude<TemplatePart, 'host'>

// The pattern of a value, and of one character of it where a value can sit behind fixed text.
type Capture = {
  source: string
  unit: string
  // The length a path segment holding two values or more is read up to.
  segmentMaxLength?: number
}

// A placeholder a pattern captures, with the part of the URL it sits in, and whether its value
// spans several path segments, as a list and the open tail do.
type Captured = {
  name: string
  part: TemplatePart
  isList: boolean
  // Where a check pattern reads it, the characters a value of its part holds, since a pattern can
  // take others, as a slash in a path segment or a dot in a host label.
  unitRegex?: RegExp
}

// A parameter a template sets itself, as `alt=rss`, `id={id}` or the flag `rss`.
type TemplateParam = {
  name: string
  value: string
  // The name and the value as the template writes them, their escapes kept.
  rawName: string
  rawValue: string
  isFlag: boolean
  isFilled: boolean
}

// The names that hold a job by where they sit, whatever they are called: the scheme, a host of one
// placeholder as the whole host, and the last label of a host of several, when it is one
// placeholder, as the domain a tenant lives under.
export type TemplateJobs = {
  schemeName?: string
  hostName?: string
  parentName?: string
}

// A template read into its parts. Its text writes a list as `{/name*}` and the open tail as
// `{/tail*}`.
export type ParsedTemplate = {
  text: string
  scheme: string
  host: string
  // The path without the open tail.
  path: string
  // The query as written, with its question mark.
  search?: string
  isOpen: boolean
  jobs: TemplateJobs
  // The placeholders but the open tail, a list as `name*`.
  names: Array<string>
  params: Array<TemplateParam>
  // The query names a URL may carry, as `{?max-results,q}` or, behind a query, `{&q}`.
  optionalNames: Array<string>
  // The values read as the URL spells them, as `url` of `/proxy/{+url}`. The path writes each as
  // `{url}`.
  reservedNames: Array<string>
  // The one that ends a template with no query, and takes the rest of a URL, its query included.
  restName?: string
  // A list right in front of a reserved value, as `{/options*}/{+source}`, which share segments.
  listSplit?: ListSplit
  // The fragment without its `#`, as `!/video/{id}`, each reserved value written as `{name}`.
  fragment?: string
  fragmentReservedNames: Array<string>
  // The flags whose name holds a value, as `article{id}` of `?article{id}`, decoded and as written.
  nameFlags: Array<string>
  writtenNameFlags: Array<string>
  // The names of the query as written, a flag whose name holds a value included.
  queryOrder: Array<string>
  // The pairs no other part of the template names, as `query` of `{?query*}`.
  passedName?: string
}

// The patterns of a query value or a flag's name, read decoded and as written.
type QueryRegexOptions = {
  text: string
  capture: Capture
  writtenCapture: Capture
  mapLiteral: MapText
}

// The fragment pattern of a URL read decoded or as written.
type FragmentRegexOptions = {
  capture: Capture
  mapLiteral: MapText
  toFixedSource?: MapText
  patterns: Record<string, string>
  maxLength: number
  flags: string
}

type CompiledNameFlag = {
  text: string
  // The name as the template writes it, its escapes kept, so a fixed escape never reads as a
  // placeholder.
  rawText: string
  // The names of URL pairs it takes, decoded, and as written for a URL read in its own spelling.
  regex: RegExp
  rawRegex: RegExp
}

export type FlagValueCheck = (
  name: string,
  value: string,
  values: Record<string, UrlValue>,
) => boolean

export type ListSplit = {
  list: string
  reserved: string
}

type CompiledParam = TemplateParam & {
  // The name as the template writes it, which a URL written as the template is spells the same way.
  writtenName: string
  // The pair as the template writes it: whole for a flag and a fixed value, `name=` where a value
  // fills it.
  pair: QueryPair
  // The pair a strict build writes for a fixed value.
  strictPair: QueryPair
  // The values the template takes, decoded, and the ones of a URL in its own spelling.
  regex: RegExp
  rawRegex: RegExp
  // The value as written with each fixed character also taken as its escape, for a loose read.
  toEscapedRawRegex: (isCaseFree: boolean) => RegExp
}

// A capture's pattern wrapped in its group, with the unit a check pattern reads it by.
type WrapCapture = (name: string, source: string, patternUnit?: string) => string

type CaptureIn = (part: TemplatePart) => WrapCapture

// The values of a URL, and whether copies of a name matched only in another case, which the case
// mark made possible.
export type TemplateRead = {
  values: Record<string, UrlValue>
  isCaseBlind: boolean
}

type CopyRead = Pick<TemplateRead, 'isCaseBlind'>

export type CompiledTemplate = {
  params: Array<CompiledParam>
  nameFlags: Array<CompiledNameFlag>
  // The path matched on the decoded path without its trailing slash, with the open tail behind it
  // read as `tail`, and the path as the template writes it, for a URL read in its own spelling.
  readPathSource: string
  casedPathSource: string
  rawPathSource: string
  // The path as written with each fixed character but a slash also taken as its escape, for a
  // loose read, with a run of slashes for each slash under the slash run mark.
  toEscapedPathSource: (isRun: boolean, isCaseFree: boolean) => string
  // Every placeholder is captured as `p{index}`, so a match is read back to its values.
  captureIn: CaptureIn
  getCaptured: (group: string) => Captured
  // The values of a match of the host and path, with the ones of the query, or undefined where the
  // query lacks a parameter the template sets.
  read: (
    groups: Record<string, string> | undefined,
    getSearchParams: () => URLSearchParams,
  ) => TemplateRead | undefined
  // The value of each placeholder, or undefined where one has none.
  getValues: (params: UrlValues) => Record<string, UrlValue> | undefined
  // The URL the values of `getValues` write, or undefined where it is no URL.
  fill: (values: Record<string, UrlValue>, encoding?: UrlEncoding) => string | undefined
  // The values of a fragment the template takes, given without its `#`, beside the values read
  // elsewhere in the URL: decoded, and as a match of the fragment as written for a URL read in its
  // own spelling.
  readFragment: (hash: string, known: Record<string, UrlValue>) => TemplateRead | undefined
  // The fragment as written, for a URL read in its own spelling.
  rawFragmentRegex?: RegExp
  // The fragment as written with each fixed character but a slash also taken as its escape, for
  // a loose read.
  toEscapedFragmentRegex: (isCaseFree: boolean) => RegExp | undefined
  // The match of the first flag that takes a pair with no value under the name: its pattern takes
  // the name, no other part of the template names it, and the checks pass the values it holds.
  readFlagName: (name: string, values: Record<string, UrlValue>) => RegExpExecArray | undefined
  // The index each flag takes among the names of the pairs with no value, undefined for a pair with
  // one: the first name no earlier flag took that the flag takes as `readFlagName` does, else the
  // first its pattern takes, which the checks then refuse, or -1.
  claimFlags: (names: Array<string | undefined>, values: Record<string, UrlValue>) => Array<number>
  // The pairs in the order the template writes them, and every other pair behind them as given.
  orderPairs: (pairs: Array<QueryPair>, values: Record<string, UrlValue>) => Array<QueryPair>
  // A value as a pretty build writes it in a part of the URL other than the host.
  encodeValue: (value: string, part: TextPart) => string
  // Fixed text of a query value and of a name as a pretty build writes it, and a pair as its text
  // writes it.
  encodeFixedQueryText: MapText
  encodeFixedQueryName: MapText
  toWrittenPair: (text: string) => QueryPair
}

// A text as a pattern: each placeholder a capture, the text around it a literal.
type RegexSourceOptions = {
  text: string
  wrapCapture: WrapCapture
  capture: Capture
  captures?: Record<string, string>
  mapLiteral?: MapText
  // The pattern of a piece of fixed text, as written.
  toFixedSource?: MapText
  patterns?: Record<string, string>
  // The values that take the least text, so the one behind takes all that is left.
  shortNames?: Array<string>
  // Whether each run of slashes the text writes takes one or more slashes, under the slash run
  // mark.
  isSlashRun?: boolean
}

type CompileOptions = {
  parsed: ParsedTemplate
  splitPatterns?: Record<string, string>
  writtenSplitPatterns?: Record<string, string>
  // The marks a table reads a query under, where a `;` or a leading `amp;` written in a name or a
  // value would split its pair, and the names whose copies read in any letter case.
  lenient?: Pick<UrlLenient, 'semicolonSeparator' | 'ampersandEntity' | 'valueCase'>
  // Whether the checks pass a value a flag's name holds, beside the values read so far.
  isFlagValueChecked?: FlagValueCheck
  // Whether the slash run mark covers the template, so a decoded read takes a run of slashes for
  // each slash of the path.
  isSlashRun?: boolean
}

// A list holds the slash in front of it, `{/name*}`, which the name leaves out.
export const placeholderRegex = /\{\/?(\w+\*?)\}/g

// An escaped brace in a query value is fixed text, as `%7Bid%7D`. It is held as a private-use mark
// while the value is decoded, so no placeholder is read in it, and written back as the brace.
const escapedBraceRegex = /%7([bd])/gi
const braceMarkRegex = /[\uE000\uE001]/g
// A character RFC 3986 keeps out of a path, a query and a fragment, as `[` and `|`, which a strict
// build escapes in fixed text.
const unsafeTextRegex = /[^\w%.~!$&'()*+,;=:@/?-]/g

const markEscapedBraces: MapText = (text) => {
  return text.replace(escapedBraceRegex, (_escape, letter: string) => {
    return isAnyOf(letter, 'b') ? '\uE000' : '\uE001'
  })
}

export const unmarkBraces: MapText = (text) => {
  return text.replace(braceMarkRegex, (mark) => (mark === '\uE000' ? '{' : '}'))
}

// A host ends where a path, a query or a list starts, as `{host}{/base*}`.
const templateRegex =
  /^(?<scheme>https?|\{\w+\}):\/\/(?<host>(?:[^/?#{]|\{[^/{}]*\})+)(?<path>(?:\/|\{\/)[^?#]*)?(?<search>\?(?!\?)[^#]*)?$/i
// Query names a URL may carry, as `{?max-results,q}`, and behind a fixed query `{&q}`. A name may
// hold a hyphen, as the platforms write them. The last may be a passed query, as `{?page,query*}`.
const optionalQueryRegex = /\{(?<operator>[?&])(?<names>[\w-]+(?:,[\w-]+)*\*?)\}$/
// A reserved value, as `{+url}`.
const reservedRegex = /\{\+(\w+)\}/g
const listSplitRegex = /\{\/(?<list>\w+)\*\}\/\{\+(?<reserved>\w+)\}/
// The whole fragment as one value, which ends a template: `{#section}`.
const fragmentSuffixRegex = /\{#(\w+)\}$/
// The ASCII characters outside RFC 6570's unreserved and reserved sets, but the control ones.
const unreservedOtherRegex = /[^\w\-.~:/?#[\]@!$&'()*+,;=\P{ASCII}\p{Cc}]/gu
// The printable ASCII characters a URL parser escapes in each part, by the URL standard's path,
// special-query and fragment percent-encode sets, and the `\` it reads as `/` in a path.
// See: https://url.spec.whatwg.org/#path-percent-encode-set.
const pathRespelledRegex = /[ "<>\\^`{}]/g
const queryRespelledRegex = /[ "<>']/g
const fragmentRespelledRegex = /[ "<>`]/g
const reservedEndRegex = /[?#]/
const hashRegex = /#/
// A placeholder as written, kept by `split`.
const placeholderTextRegex = /(\{\/?\w+\*?\})/
const strayPercentRegex = /%(?![0-9a-f]{2})/gi
const wholePlaceholderRegex = /^\{(\w+)\}$/
const slashRunRegex = /\/+/

// The characters that end a host in a URL.
const hostDelimiterRegex = /[/?#@\\]/
const loneSurrogateRegex = /\p{Cs}/u

// The folder a site sits in, `{/base*}` behind the host.
export const basePlaceholder = '{/base*}'
// The label a host label is converted in front of.
const contextLabel = 'example'
// The open tail: `{/tail*}` at the end of a path, which checks see as the value `tail`.
export const openTailName = 'tail'
export const openTailSuffix = '{/tail*}'

// The lists that may hold no segment: the folder and the open tail.
const emptyListNames = ['base*', `${openTailName}*`]
const captureGroupPrefix = 'p'
const multiSegmentCapture = '[^/]+(?:/[^/]+)*'
const runMultiSegmentCapture = '[^/]+(?:/+[^/]+)*'
// A reserved value takes the least text that lets the rest of the template read.
const reservedCapture = '[^]+?'
// A list in front of a reserved value takes the fewest segments, the first split to try.
const shortMultiSegmentCapture = '[^/]+(?:/[^/]+)*?'
const shortRunMultiSegmentCapture = '[^/]+(?:/+[^/]+)*?'
// Two values side by side make a pattern retry every split of the text they share, so a part of a
// URL holding two or more is read only up to this length. No real path segment comes near it.
export const sharedPartMaxLength = 1000
// A URL read as written spells a character of its decoded text in up to nine, as `%E2%80%A8`.
const writtenPartMaxLength = sharedPartMaxLength * 9

// The parts of a template a value stops at: each host label, path segment, query value, flag name
// and fragment segment.
export const toValueParts = (parsed: ParsedTemplate): Array<string> => {
  return [
    ...parsed.host.split('.'),
    ...splitPath(parsed.path),
    ...parsed.params.map((param) => param.value),
    ...parsed.nameFlags,
    ...splitPath(parsed.fragment ?? ''),
  ]
}

// A path or a fragment with a segment of several values that lacks the fixed text ending it is
// refused before any split of that segment is tried.
const toEndingGuard = (
  text: string,
  mapLiteral: MapText,
  isSlashRun = false,
  toFixedSource: MapText = escapeRegex,
): string => {
  const hasSharedSegment = splitPath(text).some((segment) => {
    return [...segment.matchAll(placeholderRegex)].length > 1
  })
  const ending = mapLiteral(text.split(placeholderRegex).at(-1) ?? '')

  if (!hasSharedSegment || !ending) {
    return ''
  }

  return `(?=[^]*${toRunSource(ending, toFixedSource, isSlashRun)}$)`
}

// Fixed text as a pattern, with each run of slashes taking one or more under the slash run mark.
const toRunSource = (text: string, toSource: MapText, isSlashRun: boolean): string => {
  return isSlashRun ? text.split(slashRunRegex).map(toSource).join('/+') : toSource(text)
}

// A text split at its placeholders holds one between each two pieces of fixed text.
const countValues = (pieces: Array<string>): number => {
  return Math.floor(pieces.length / 2)
}

// A reserved value crosses slashes, so one with a value behind it shares the whole text with it.
const hasValueBehindReserved = (text: string, reservedNames: Array<string>): boolean => {
  const pieces = text.split(placeholderRegex)

  return pieces.some((piece, index) => {
    return index % 2 === 1 && index < pieces.length - 2 && reservedNames.includes(piece)
  })
}

const pathCapture: Capture = {
  source: '[^/]+',
  unit: '[^/]',
  segmentMaxLength: sharedPartMaxLength,
}
const writtenPathCapture: Capture = { ...pathCapture, segmentMaxLength: writtenPartMaxLength }
// A query value can hold a line break, which `.` leaves out.
const queryCapture: Capture = { source: '[^]+', unit: '[^]' }

export const isMultiSegment = (placeholder: string): boolean => {
  return placeholder.endsWith('*')
}

export const toBareName = (placeholder: string): string => {
  return isMultiSegment(placeholder) ? placeholder.slice(0, -1) : placeholder
}

// A value as its group reads it. The path is matched with a decoded `%` and `/` written as `%25`
// and `%2F`, so a value there decodes once more, and a list is cut at the slashes left.
const toGroupValue = (captured: Captured, value: string): UrlValue => {
  if (captured.part !== 'path') {
    return value
  }

  if (!captured.isList) {
    return decodePercent(value)
  }

  return value
    .split('/')
    .filter((segment) => segment)
    .map(decodePercent)
}

// The names whose job comes from where they sit in the scheme and the host.
const toJobs = (scheme: string, host: string): TemplateJobs => {
  const labels = host.split('.')
  const toName = (text: string | undefined): string | undefined => {
    return execOn(wholePlaceholderRegex, text)?.[1]
  }

  if (labels.length === 1) {
    return { schemeName: toName(scheme), hostName: toName(host) }
  }

  return { schemeName: toName(scheme), parentName: toName(labels.at(-1)) }
}

const isEmptyList = (placeholder: string): boolean => {
  return emptyListNames.includes(placeholder)
}

// A map as the names and values it holds, one after another, as `['lang', 'en']`.
const toMapItems = (map: UrlMap): Array<string> => {
  return toMapEntries(map).flat()
}

// A map as its names and values, a name with a list once per item.
const toMapEntries = (map: UrlMap): Array<[string, string]> => {
  return Object.entries(map).flatMap(([name, value]) => {
    return coerceArray(value).map((item): [string, string] => [name, item])
  })
}

// Text a value builds from: a string, a number or a boolean, or nothing. A lone surrogate, as text
// cut inside an emoji, has no UTF-8 form.
const isTypedText = (item: unknown): boolean => {
  if (isString(item)) {
    return !loneSurrogateRegex.test(item)
  }

  return isNullish(item) || isNumber(item) || isBoolean(item)
}

// Whether a value builds: text, a list of text, or a map of text or lists of text.
export const isTypedValue = (value: unknown): boolean => {
  if (Array.isArray(value)) {
    return value.every(isTypedText)
  }

  if (!isObject(value)) {
    return isTypedText(value)
  }

  return Object.entries(value).every(([name, item]) => {
    return isTypedText(name) && coerceArray(item).every(isTypedText)
  })
}

// A value as the types write it: a number or a boolean as its text, null as no value, and a map of
// any prototype as a plain one. A list item or a map entry that holds nothing is left out.
const toTypedValue = (value: unknown): UrlValue | undefined => {
  const toTexts = (items: Array<unknown>): Array<string> => {
    return items.filter(isPresent).map(String)
  }

  if (isNullish(value)) {
    return
  }

  if (Array.isArray(value)) {
    return toTexts(value)
  }

  if (!isObject(value)) {
    return String(value)
  }

  const map: UrlMap = {}

  for (const [name, item] of Object.entries(value)) {
    if (Array.isArray(item)) {
      setKey(map, name, toTexts(item))

      continue
    }

    if (isPresent(item)) {
      setKey(map, name, String(item))
    }
  }

  return map
}

// A list is one or more segments, and `base` and `tail` zero or more. An empty segment is dropped,
// as a doubled slash names the same page, and any other list with no segment left is no value. A
// string is read as segments joined by `/`, and a list in a slot of one value is its items.
const getPlaceholderValue = (params: UrlValues, placeholder: string): UrlValue | undefined => {
  const value = toTypedValue(params[toBareName(placeholder)])

  // A map with no name is no value, as a list with no item.
  if (isPlainObject(value)) {
    return trimObject(value)
  }

  // A list in a slot of one value is written as its items joined by commas, without empty ones, as
  // a list slot drops them, and no item left is no value.
  if (!isMultiSegment(placeholder)) {
    return Array.isArray(value) ? trimArray(value) : value
  }

  const segments = toSegments(value)

  if (segments.length === 0 && !isEmptyList(placeholder)) {
    return
  }

  return segments
}

// A path with the slash of each list moved in front of its brace, `/{name*}`, so it splits into
// its segments at every slash.
export const splitPath = (path: string): Array<string> => {
  return path.replaceAll('{/', '/{').split('/')
}

// A value as one text, as its slot writes it: in a list slot a segment per item and a `name=value`
// segment per name of a map, and in a slot of one value its items joined by commas.
export const toSlotText = (value: UrlValue, placeholder: string): string => {
  if (!isMultiSegment(placeholder)) {
    return (isPlainObject(value) ? toMapItems(value) : coerceArray(value)).join(',')
  }

  if (!isPlainObject(value)) {
    return coerceArray(value).join('/')
  }

  return toMapEntries(value)
    .map(([name, item]) => `${name}=${item}`)
    .join('/')
}

// A value as text, as a check sees it: a list as its segments joined by `/`.
export const toValueText = (value: UrlValue): string => {
  if (isPlainObject(value)) {
    return toMapItems(value).join(',')
  }

  return Array.isArray(value) ? value.join('/') : value
}

const respelledRegexes: Record<TextPart, RegExp> = {
  path: pathRespelledRegex,
  query: queryRespelledRegex,
  fragment: fragmentRespelledRegex,
}

// Text with the characters a URL parser escapes in a part escaped, whatever the runtime's parser
// does. In a path a `?` opens the query and a `#` the fragment, as a rest value writes them.
export const encodeParserText = (text: string, part: TextPart): string => {
  const end = part === 'fragment' ? -1 : text.search(part === 'path' ? reservedEndRegex : hashRegex)

  if (end === -1) {
    return text.replace(respelledRegexes[part], toPercentEscape)
  }

  const head = text.slice(0, end).replace(respelledRegexes[part], toPercentEscape)
  const rest = encodeParserText(text.slice(end + 1), text[end] === '#' ? 'fragment' : 'query')

  return `${head}${text[end]}${rest}`
}

// Text of a path segment as pages link it: every character a segment allows kept but the ones a
// parser escapes in the part, a `%` written as `%25` and non-ASCII percent-encoded, so
// `caf%C3%A9` and `café` agree. A fragment value is written as a path segment is.
const encodePathText = (text: string, part: TextPart): string => {
  const segment = encodePathSegment(text.replaceAll('%', '%25')).replace(strayPercentRegex, '%25')

  return encodeParserText(segment, part).replace(nonAsciiRegex, encodeURIComponent)
}

const encodePathValue = (value: string, part: TextPart): string => {
  return encodeDecoded(value, (text) => encodePathText(text, part), pathKeptRegex)
}

// A value in a slot of one value, as `{id}`. A list is its items joined by commas, each item's own
// commas encoded, so the separators stay apart from them.
const encodeSlot = (value: UrlValue, encode: MapText): string => {
  const items = isPlainObject(value) ? toMapItems(value) : value

  if (!Array.isArray(items)) {
    return encode(items)
  }

  return items.map((item) => encode(item).replaceAll(',', '%2C')).join(',')
}

// Fixed text of a template as a URL carries it, its placeholders kept.
export const encodeLiteral = (text: string, part: TextPart): string => {
  return text
    .split(placeholderTextRegex)
    .map((piece, index) => {
      if (index % 2 === 1) {
        return piece
      }

      const encodeText: MapText = (text) => {
        return encodeParserText(text, part).replace(nonAsciiRegex, encodeURIComponent)
      }

      return encodeDecoded(piece, encodeText, pathKeptRegex)
    })
    .join('')
}

// Fixed text as a strict build writes it, with every character RFC 3986 keeps out of the part
// escaped too.
const encodeStrictLiteral = (text: string, part: TextPart): string => {
  return text
    .split(placeholderTextRegex)
    .map((piece, index) => {
      if (index % 2 === 1) {
        return piece
      }

      return encodeParserText(decodeUnreservedEscapes(piece), part)
        .replace(nonAsciiRegex, encodeURIComponent)
        .replace(unsafeTextRegex, encodeURIComponent)
    })
    .join('')
}

// A value as RFC 6570 writes a reserved one: the reserved characters and every escape kept, so a
// URL stays a URL, and everything else outside the unreserved set encoded. A pretty one encodes
// only a stray `%` and what a parser escapes in the part.
const encodeReservedValue = (value: string, isStrict: boolean, part: TextPart): string => {
  if (!isStrict) {
    const written = value.replace(strayPercentRegex, '%25')

    return encodeParserText(written, part).replace(nonAsciiRegex, encodeURIComponent)
  }

  return value
    .split(singleEscapeRegex)
    .map((piece, index) => {
      if (index % 2 === 1) {
        return piece
      }

      return piece
        .replace(unreservedOtherRegex, toPercentEscape)
        .replace(nonAsciiRegex, encodeURIComponent)
    })
    .join('')
}

// A reserved value in its slot. A list is its items joined by commas, each item's own kept.
export const encodeReservedSlot = (value: UrlValue, isStrict: boolean, part: TextPart): string => {
  const items = isPlainObject(value) ? toMapItems(value) : coerceArray(value)

  return items.map((item) => encodeReservedValue(item, isStrict, part)).join(',')
}

// A template text with each placeholder and each piece of text around one written anew. A list
// holds the slash in front of it, so a list written as nothing leaves out the slash too.
export const mapTemplate = (
  text: string,
  mapPlaceholder: MapText,
  mapLiteral: MapText = (literal) => literal,
): string => {
  return text
    .split(placeholderRegex)
    .map((piece, index) => {
      if (index % 2 === 0) {
        return mapLiteral(piece)
      }

      const value = mapPlaceholder(piece)

      return isMultiSegment(piece) && value ? `/${value}` : value
    })
    .join('')
}

// A value behind another value and fixed text never holds that text with more of the value after
// it: the value in front takes all it can. A pattern that says so reads a long run of the fixed
// text once, where one that does not tries every split of it.
const toLaterSource = ({ unit }: Capture, separator: string): string | undefined => {
  // The value in front can only take fixed text it can hold, as text without a slash in a path.
  if (!new RegExp(`^(?:${unit})+$`).test(separator)) {
    return
  }

  // Text free of the fixed text, then an end no longer than it, which can be the fixed text.
  return `(?:(?!${escapeRegex(separator)})${unit})*${unit}{1,${separator.length}}`
}

// A placeholder becomes the capture, the text around it a literal, decoded for a path so an
// encoded brace in it stays a literal, and encoded for a raw query value as the template writes it.
export const toRegexSource = ({
  text,
  wrapCapture,
  capture,
  captures = {},
  mapLiteral = (literal) => literal,
  toFixedSource = toLiteralSource,
  patterns = {},
  shortNames = [],
  isSlashRun = false,
}: RegexSourceOptions): string => {
  const toLiteral = (literal: string): string => {
    return toRunSource(literal, toFixedSource, isSlashRun)
  }
  const pieces = text
    .split(placeholderRegex)
    .map((piece, index) => (index % 2 === 1 ? piece : mapLiteral(piece)))

  // The values of the segment that starts in a piece of fixed text, up to the next slash or list.
  const countSegmentValues = (index: number): number => {
    const end = pieces.findIndex((piece, later) => {
      return later > index && (later % 2 === 0 ? piece.includes('/') : isMultiSegment(piece))
    })

    return countValues(pieces.slice(index, end === -1 ? undefined : end))
  }

  // A segment of several values is read once, in a lookahead, so a failing part behind it retries
  // none of its splits. A slash count keeps a pattern that takes a slash inside the segment, so a
  // segment holding or behind a list or a reserved value, where the count is unknown, stays open,
  // and so does every segment under the slash run mark.
  let isSegmentOpen = false
  let isCountKnown = !isSlashRun
  let slashCount = 0
  let openCount = 0
  const closeSegment = (): string => {
    isSegmentOpen = false

    return `(?=/|$)(?<=^[^/]*(?:/[^/]*){${openCount}}))[^/]*`
  }
  const hasCapture = (index: number): boolean => {
    const end = pieces.findIndex((piece, later) => {
      return later > index && later % 2 === 0 && piece.includes('/')
    })

    return pieces.slice(index, end === -1 ? undefined : end).some((piece, offset) => {
      return offset % 2 === 1 && captures[piece] !== undefined
    })
  }

  const source = pieces
    .map((piece, index) => {
      if (index % 2 === 0) {
        const firstSlash = piece.indexOf('/')
        const isClosing = isSegmentOpen && firstSlash !== -1
        const closing = isClosing ? `${toLiteral(piece.slice(0, firstSlash))}${closeSegment()}` : ''
        const rest = isClosing ? piece.slice(firstSlash) : piece
        const slash = rest.lastIndexOf('/')

        slashCount += piece.split('/').length - 1

        // A text that opens on its values opens a segment too, as a fragment of `#{a}{b}` does.
        if (
          !capture.segmentMaxLength ||
          (slash === -1 && index > 0) ||
          countSegmentValues(index) < 2
        ) {
          return `${closing}${toLiteral(rest)}`
        }

        const head = toLiteral(rest.slice(0, slash + 1))
        const tail = toLiteral(rest.slice(slash + 1))
        const guard = toLengthGuard(capture.segmentMaxLength, '/')

        isSegmentOpen = isCountKnown && !hasCapture(index)
        openCount = slashCount

        return `${closing}${head}${guard}${isSegmentOpen ? '(?=' : ''}${tail}`
      }

      if (captures[piece] !== undefined) {
        isCountKnown = false
      }

      const frontPattern = index > 1 ? patterns[pieces[index - 2]] : undefined
      // A value in front that its pattern ends before the fixed text leaves the rest to this one.
      const isFreed =
        frontPattern !== undefined && !new RegExp(`^${frontPattern}$`, 'i').test(pieces[index - 1])
      const isBehindShort = shortNames.includes(pieces[index - 2])
      const laterSource =
        index > 1 && !isFreed && !isBehindShort
          ? toLaterSource(capture, pieces[index - 1])
          : undefined

      const pattern = captures[piece] === undefined ? patterns[piece] : undefined
      const captureSource = wrapCapture(
        piece,
        captures[piece] ?? pattern ?? laterSource ?? capture.source,
        pattern === undefined ? undefined : capture.unit,
      )

      // A list holds the slash in front of it, so a list that may be empty leaves out both. Under
      // the slash run mark the slash joins a slash the text in front ends in, as `/{/tags*}`.
      if (!isMultiSegment(piece)) {
        return captureSource
      }

      const isJoined = isSlashRun && pieces[index - 1].endsWith('/')
      const slash = isJoined ? '' : toLiteral('/')

      return isEmptyList(piece) ? `(?:${slash}${captureSource})?` : `${slash}${captureSource}`
    })
    .join('')

  return isSegmentOpen ? `${source}${closeSegment()}` : source
}

// A template without its fragment, and the fragment: the text behind a `#`, or `{#name}` at the
// end, which is the whole fragment as a reserved value.
const cutFragment = (template: string): [body: string, fragment?: string] => {
  const suffix = fragmentSuffixRegex.exec(template)

  if (suffix) {
    return [template.slice(0, suffix.index), `{+${suffix[1]}}`]
  }

  const index = template.indexOf('#')

  return index === -1 ? [template] : [template.slice(0, index), template.slice(index + 1)]
}

// A host as a parsed URL spells it: in lowercase, with a label outside ASCII in punycode. The
// placeholders of a label are left as written.
export const toAsciiHost = (host: string): string => {
  const toAsciiLabel = (label: string): string => {
    if (label.includes('{')) {
      return mapTemplate(
        label,
        (name) => `{${name}}`,
        (text) => text.toLowerCase(),
      )
    }

    if (!nonAsciiLabelRegex.test(label)) {
      return label.toLowerCase()
    }

    // A parser reads a host of one label of digits, as `１２３`, as an IPv4 address, so a label is
    // converted in front of a fixed one. A label it maps to more labels is left as written.
    const ascii = parseUrl(`https://${label}.${contextLabel}`)?.hostname

    if (!ascii?.endsWith(`.${contextLabel}`)) {
      return label
    }

    const asciiLabel = ascii.slice(0, -contextLabel.length - 1)

    return asciiLabel.includes('.') ? label : asciiLabel
  }

  return host.split('.').map(toAsciiLabel).join('.')
}

// A template as its scheme, host, path, query parameters and fragment.
export const parseTemplate = (template: string): ParsedTemplate => {
  validateOldSpellings(template)
  validateBraces(template)
  validateExpressions(template)

  const [body, givenFragment] = cutFragment(template)

  validateFragment(template, body, givenFragment)

  // The optional names close the template: `{?a,b}` where it has no query, `{&a,b}` behind one.
  const optional = optionalQueryRegex.exec(body)
  const base = optional ? body.slice(0, optional.index) : body
  const match = templateRegex.exec(base)

  validateTemplateMatch(template, base, match)

  const { scheme: givenScheme, host: givenHost, path: givenPath = '', search } = match.groups ?? {}

  validateHostText(template, givenHost)

  // A parser writes a scheme in lowercase, and a placeholder keeps its name as written.
  const scheme = givenScheme.startsWith('{') ? givenScheme : givenScheme.toLowerCase()
  const host = toAsciiHost(givenHost)

  validateHostLabels(template, host)

  const jobs = toJobs(scheme, host)
  const reservedNames = [...givenPath.matchAll(reservedRegex)].map(([, name]) => name)
  const split = listSplitRegex.exec(givenPath)?.groups
  const hasSplit = split !== undefined && `{/${split.list}*}` !== basePlaceholder
  const listSplit = hasSplit ? { list: split.list, reserved: split.reserved } : undefined
  const baseNames = givenPath.startsWith(basePlaceholder) ? ['base*'] : []
  const splitNames = listSplit ? [`${listSplit.list}*`] : []

  validateReservedPlacement({
    template,
    base,
    ownText: `${scheme}${host}${search ?? ''}`,
    reservedNames,
    besideNames: [...baseNames, ...splitNames],
  })
  validateOptionalPlacement(template, optional?.groups?.operator, search)

  const queryNames = optional?.groups?.names.split(',') ?? []
  const passedName = queryNames.at(-1)?.endsWith('*') ? queryNames.pop()?.slice(0, -1) : undefined
  const optionalNames = queryNames
  const isOpen = givenPath.endsWith(openTailSuffix)
  const pairs = parseQuery(search ?? '').filter((pair) => pair.text)
  const entries = pairs.map((pair): [string, string] => {
    return [pair.name, decodeFormPart(markEscapedBraces(pair.rawValue ?? ''))]
  })

  const isNameFlag = ([name, value]: [string, string]): boolean => {
    return name.includes('{') && !value
  }
  const nameFlags = entries.filter(isNameFlag).map(([name]) => name)
  const valueEntries = entries.filter((entry) => !isNameFlag(entry))
  const writtenNameFlags = pairs
    .filter((_pair, index) => isNameFlag(entries[index]))
    .map((pair) => pair.rawName)
  const valuePairs = pairs.filter((_pair, index) => !isNameFlag(entries[index]))

  validateQueryPlaceholders(template, nameFlags, valueEntries, search)

  // A name with no value, such as `?rss`, is a flag, built with no value.
  const params = valueEntries.map(([name, value], index): TemplateParam => {
    const isFlag = !value
    const isFilled = !isFlag && value.includes('{')

    return {
      name,
      value,
      rawName: valuePairs[index].rawName,
      rawValue: valuePairs[index].rawValue ?? '',
      isFlag,
      isFilled,
    }
  })
  const paramNames = [
    ...params.map((param) => param.name),
    ...optionalNames,
    ...(passedName === undefined ? [] : [passedName]),
  ]
  const fragmentText = givenFragment ?? ''
  const fragmentReservedNames = [...fragmentText.matchAll(reservedRegex)].map(([, name]) => name)
  const fragment = givenFragment?.replace(reservedRegex, '{$1}')
  const placeholders = [...`${base}${fragmentText}`.matchAll(placeholderRegex)]
  const placeholderNames = placeholders.map(([, name]) => toBareName(name))

  const names: TemplateNameLists = {
    template,
    queryValueNames: paramNames.slice(params.length),
    placeholderNames,
    reservedNames: [...reservedNames, ...fragmentReservedNames],
  }

  validateQueryValueNames(names)
  validateParamNames(template, paramNames)
  validatePrototypeNames(names)

  const plainPath = givenPath.replace(reservedRegex, '{$1}')
  const path = isOpen ? plainPath.slice(0, -openTailSuffix.length) : plainPath

  validateReservedNames(names)
  validateAdjacentValues(template)
  validateDotSegments(template, path)
  validateListPairs(template, path)

  // The folder right behind the host and the tail at the end of the path are the only places the
  // keywords sit.
  const basedPath = givenPath.startsWith(basePlaceholder)
    ? givenPath.slice(basePlaceholder.length)
    : givenPath
  const innerPath = isOpen ? basedPath.slice(0, -openTailSuffix.length) : basedPath

  validateKeywords(template, [
    givenScheme,
    givenHost,
    innerPath,
    search,
    optional?.[0],
    fragmentText,
  ])
  validateBasePlacement(template, jobs.hostName, givenPath)

  const lastName = reservedNames.at(-1)
  // A template that writes a query or a fragment keeps the URL's own for itself.
  const isClosed = Boolean(search) || optional !== null || fragment !== undefined
  const isRest = !isClosed && givenPath.endsWith(`{+${lastName}}`)
  const templateText = `${scheme}${host}${path}${search ?? ''}${fragment ?? ''}`

  return {
    text: template,
    scheme,
    host,
    path,
    search,
    isOpen,
    jobs,
    names: [...templateText.matchAll(placeholderRegex)].map(([, name]) => name),
    params,
    optionalNames,
    reservedNames,
    restName: isRest ? lastName : undefined,
    listSplit,
    fragment,
    fragmentReservedNames,
    nameFlags,
    writtenNameFlags,
    queryOrder: entries.map(([name]) => name),
    passedName,
  }
}

// A parsed template as the patterns that read a URL and the function that writes one. A value of
// two in one part of the URL whose check is a pattern is read by that pattern, as `splitPatterns`
// gives it.
export const compileTemplate = ({
  parsed,
  splitPatterns = {},
  writtenSplitPatterns = splitPatterns,
  lenient = {},
  isFlagValueChecked = () => true,
  isSlashRun = false,
}: CompileOptions): CompiledTemplate => {
  const { scheme, host, path, isOpen, names, reservedNames, restName } = parsed
  const captured: Array<Captured> = []
  const captureIn: CaptureIn = (part) => {
    return (name, source, patternUnit) => {
      captured.push({
        name: toBareName(name),
        part,
        isList: part === 'path' && isMultiSegment(name),
        unitRegex: patternUnit === undefined ? undefined : new RegExp(`^${patternUnit}*$`),
      })

      return `(?<${captureGroupPrefix}${captured.length - 1}>${source})`
    }
  }
  const getCaptured = (group: string): Captured => {
    return captured[Number(group.slice(captureGroupPrefix.length))]
  }
  // Two copies of a name hold one value: the same text, in any case where the value case mark
  // covers it.
  const isSameCopy = (name: string, copy: UrlValue, other: UrlValue, read: CopyRead): boolean => {
    const copyText = JSON.stringify(copy)
    const otherText = JSON.stringify(other)

    if (copyText === otherText) {
      return true
    }

    if (!lenient.valueCase?.includes(name)) {
      return false
    }

    if (toAsciiLowerCaseText(copyText) !== toAsciiLowerCaseText(otherText)) {
      return false
    }

    read.isCaseBlind = true

    return true
  }
  // A `;` would split a pair under the semicolon separator mark.
  const encodeQueryPiece = (text: string): string => {
    const written = encodeParserText(encodeText(text), 'query')

    return lenient.semicolonSeparator === true ? written.replaceAll(';', '%3B') : written
  }
  const encodeQueryText = (text: string): string => {
    return encodeQueryPiece(unmarkBraces(text))
  }
  // Fixed query text as the template writes it is built as a value is: an escape kept unless it
  // encodes an unreserved character, and a `+` written as `%20`, since a query reads it as a space.
  const encodeFixedQueryText = (text: string): string => {
    return encodeDecoded(text.replaceAll('+', '%20'), encodeQueryPiece, queryKeptRegex)
  }
  // A name keeps `=` escaped too, which would end it.
  const encodeFixedQueryName = (text: string): string => {
    return encodeDecoded(text.replaceAll('+', '%20'), encodeQueryPiece, queryNameKeptRegex)
  }
  // A strict build also escapes every character RFC 3986 keeps out of a query, as `[` and `|`.
  const encodeStrictFixedQueryText = (text: string): string => {
    return encodeDecoded(text.replaceAll('+', '%20'), (piece) => {
      return encodeQueryPiece(piece).replace(unsafeTextRegex, encodeURIComponent)
    })
  }
  // A `=` in a name would end it there.
  const encodeQueryName = (name: string): string => {
    return encodeQueryText(name).replaceAll('=', '%3D')
  }
  // A pair that opens with `amp;` reads as one behind `&amp;` under the entity mark.
  const toWrittenPair = (text: string): QueryPair => {
    if (lenient.ampersandEntity === true && text.startsWith(entityPrefix)) {
      return toPair(`amp%3B${text.slice(entityPrefix.length)}`)
    }

    return toPair(text)
  }
  // A text as written, with its fixed text taken as `toFixedSource` writes its pattern.
  const toRawQuerySource = (
    { text, writtenCapture, mapLiteral }: QueryRegexOptions,
    toFixedSource?: MapText,
  ): string => {
    const rawSource = toRegexSource({
      text,
      wrapCapture: captureIn('query'),
      capture: writtenCapture,
      mapLiteral,
      toFixedSource,
      patterns: writtenSplitPatterns,
    })
    const isShared = countValues(text.split(placeholderRegex)) > 1
    const rawGuard = isShared ? toLengthGuard(writtenPartMaxLength) : ''

    return `^${rawGuard}${rawSource}$`
  }
  const toQueryRegexes = (
    options: QueryRegexOptions,
  ): Pick<CompiledParam, 'regex' | 'rawRegex'> => {
    const { text, capture } = options
    const source = toRegexSource({
      text,
      wrapCapture: captureIn('query'),
      capture,
      mapLiteral: unmarkBraces,
      patterns: splitPatterns,
    })
    const isShared = countValues(text.split(placeholderRegex)) > 1
    const guard = isShared ? toLengthGuard(sharedPartMaxLength) : ''

    return {
      regex: new RegExp(`^${guard}${source}$`, 'i'),
      rawRegex: new RegExp(toRawQuerySource(options), 'd'),
    }
  }
  const params = parsed.params.map((param): CompiledParam => {
    const options: QueryRegexOptions = {
      text: param.value,
      capture: queryCapture,
      writtenCapture: queryCapture,
      mapLiteral: encodeQueryText,
    }
    const writtenOptions: QueryRegexOptions = {
      ...options,
      text: param.rawValue,
      mapLiteral: encodeFixedQueryText,
    }
    const regexes = {
      ...toQueryRegexes(options),
      rawRegex: new RegExp(toRawQuerySource(writtenOptions), 'd'),
    }
    const writtenName = encodeFixedQueryName(param.rawName)
    const toOwnPair = (name: string, text: string): QueryPair => {
      return toPair(param.isFlag ? name : `${name}=${param.isFilled ? '' : text}`)
    }
    // A loose read takes fixed text of the value written with escapes, built the first time one
    // runs.
    const escapedRawRegexes: Record<string, RegExp> = {}
    const toEscapedRawRegex: CompiledParam['toEscapedRawRegex'] = (isCaseFree) => {
      const key = `${isCaseFree}`

      if (!escapedRawRegexes[key]) {
        const toFixedSource: MapText = (fixed) => toEscapedLiteralSource(fixed, isCaseFree, true)
        const source = toRawQuerySource(options, toFixedSource)

        setKey(escapedRawRegexes, key, new RegExp(source, isCaseFree ? 'di' : 'd'))
      }

      return escapedRawRegexes[key]
    }

    return {
      ...param,
      writtenName,
      pair: toOwnPair(writtenName, encodeFixedQueryText(param.rawValue)),
      strictPair: toOwnPair(
        encodeStrictFixedQueryText(param.rawName),
        encodeStrictFixedQueryText(param.rawValue),
      ),
      ...regexes,
      toEscapedRawRegex,
    }
  })
  // A flag's name is read as a path segment is: a value stops at a slash.
  const nameFlags = parsed.nameFlags.map((text, index): CompiledNameFlag => {
    const rawText = parsed.writtenNameFlags[index]
    const options: QueryRegexOptions = {
      text,
      capture: pathCapture,
      writtenCapture: writtenPathCapture,
      mapLiteral: encodeQueryName,
    }
    const writtenOptions: QueryRegexOptions = {
      ...options,
      text: rawText,
      mapLiteral: encodeFixedQueryName,
    }

    return {
      text,
      rawText,
      ...toQueryRegexes(options),
      rawRegex: new RegExp(toRawQuerySource(writtenOptions), 'd'),
    }
  })
  const takenNames = [...parsed.params.map((param) => param.name), ...parsed.optionalNames]
  // A pair under a name the template takes is no flag, as `print` of `?p{id}&print`.
  const matchFlagPattern = (flag: CompiledNameFlag, name: string): RegExpExecArray | undefined => {
    if (isNameOf(name, takenNames)) {
      return
    }

    return flag.regex.exec(name) ?? undefined
  }
  // Nor is a pair whose value a check refuses.
  const matchFlagName = (
    flag: CompiledNameFlag,
    name: string,
    values: Record<string, UrlValue>,
  ): RegExpExecArray | undefined => {
    const match = matchFlagPattern(flag, name)

    if (!match) {
      return
    }

    const isChecked = Object.entries(match.groups ?? {}).every(([group, value]) => {
      return isFlagValueChecked(getCaptured(group).name, value, values)
    })

    if (isChecked) {
      return match
    }
  }
  const readFlagName: CompiledTemplate['readFlagName'] = (name, values) => {
    for (const flag of nameFlags) {
      const match = matchFlagName(flag, name, values)

      if (match) {
        return match
      }
    }
  }
  const claimFlags: CompiledTemplate['claimFlags'] = (flagNames, values) => {
    const indexes: Array<number> = []

    for (const flag of nameFlags) {
      const findFree = (match: (name: string) => RegExpExecArray | undefined): number => {
        return flagNames.findIndex((name, nameIndex) => {
          return name !== undefined && !indexes.includes(nameIndex) && match(name) !== undefined
        })
      }
      const checkedIndex = findFree((name) => matchFlagName(flag, name, values))
      // A row whose checks refuse every pair the pattern takes refuses the URL, which then passes
      // to no row of another shape.
      const index =
        checkedIndex === -1 ? findFree((name) => matchFlagPattern(flag, name)) : checkedIndex

      indexes.push(index)
    }

    return indexes
  }
  // A pair's place is the first part of the query that takes it: a fixed pair or the flag that
  // took it, then an optional name.
  const namedParts = [
    ...parsed.queryOrder.map((name) => (parsed.nameFlags.includes(name) ? undefined : name)),
    ...parsed.optionalNames,
  ]
  const flagPlaces = [...namedParts.keys()].filter((place) => namedParts[place] === undefined)
  const orderPairs: CompiledTemplate['orderPairs'] = (pairs, values) => {
    const flagIndexes = claimFlags(toFlagNames(pairs), values)
    const toQueryPlace = (pair: QueryPair, index: number): number => {
      const flagIndex = flagIndexes.indexOf(index)
      const place =
        flagIndex === -1
          ? namedParts.findIndex((name) => name !== undefined && isNamed(pair, name))
          : flagPlaces[flagIndex]

      return place === -1 ? namedParts.length : place
    }
    const places = pairs.map(toQueryPlace)

    return [...pairs.keys()]
      .sort((left, right) => places[left] - places[right])
      .map((index) => pairs[index])
  }
  // A list under the slash run mark takes a run of slashes between its segments.
  const toPathCaptures = (isRun: boolean): Record<string, string> => {
    const listCapture = isRun ? runMultiSegmentCapture : multiSegmentCapture
    const shortListCapture = isRun ? shortRunMultiSegmentCapture : shortMultiSegmentCapture
    const splitCaptures = parsed.listSplit
      ? { [`${parsed.listSplit.list}*`]: shortListCapture }
      : {}

    return {
      ...Object.fromEntries(names.filter(isMultiSegment).map((name) => [name, listCapture])),
      ...splitCaptures,
      ...Object.fromEntries(reservedNames.map((name) => [name, reservedCapture])),
    }
  }
  // Two lists share the whole path, as two reserved values do, or one with a value behind it.
  const isSharedPath =
    names.filter(isMultiSegment).length + reservedNames.length > 1 ||
    hasValueBehindReserved(path, reservedNames)
  const pathGuard = isSharedPath ? toLengthGuard(sharedPartMaxLength) : ''
  const rawPathGuard = isSharedPath ? toLengthGuard(writtenPartMaxLength) : ''
  const toPathSource = (patterns: Record<string, string>): string => {
    return toRegexSource({
      text: path.replace(trailingSlashRegex, ''),
      wrapCapture: captureIn('path'),
      capture: pathCapture,
      captures: toPathCaptures(isSlashRun),
      mapLiteral: decodePath,
      patterns,
      shortNames: reservedNames,
      isSlashRun,
    })
  }
  const pathSource = toPathSource(splitPatterns)
  const isOpenEnded = isOpen || restName !== undefined
  const encodePathLiteral: MapText = (literal) => encodeLiteral(literal, 'path')
  // A template with no path is a site, which a URL names with or without the slash of its root.
  const toRawPathSource = (isRun: boolean, toFixedSource?: MapText): string => {
    if (!path) {
      return '/?'
    }

    const source = toRegexSource({
      text: path,
      wrapCapture: captureIn('path'),
      capture: writtenPathCapture,
      captures: toPathCaptures(isRun),
      mapLiteral: encodePathLiteral,
      toFixedSource,
      patterns: writtenSplitPatterns,
      shortNames: reservedNames,
      isSlashRun: isRun,
    })
    const endingGuard = isOpenEnded
      ? ''
      : toEndingGuard(path, encodePathLiteral, isRun, toFixedSource)

    return `${endingGuard}${rawPathGuard}${source}`
  }
  const rawPathSource = toRawPathSource(false)
  const toEscapedPathSource: CompiledTemplate['toEscapedPathSource'] = (isRun, isCaseFree) => {
    return toRawPathSource(isRun && isSlashRun, (text) => {
      return toEscapedLiteralSource(text, isCaseFree, false)
    })
  }
  const readEndingGuard = isOpenEnded
    ? ''
    : toEndingGuard(path.replace(trailingSlashRegex, ''), decodePath, isSlashRun)
  // The decoded path leaves out one trailing slash, so the rest of a run is read in front of it.
  // Whether the URL may end in a slash at all is the trailing slash check's to say.
  const runSlashSource = isSlashRun && path && !isOpenEnded ? '/*' : ''
  // An open tail is every segment behind the path, an empty one included, as pages link them. A
  // decoded line break is part of it, which `.` leaves out.
  const toReadPathSource = (source: string): string => {
    return isOpen
      ? `${pathGuard}${source}(?:/${captureIn('path')(`${openTailName}*`, '[^]*')})?`
      : `${readEndingGuard}${pathGuard}${source}${runSlashSource}`
  }
  const readPathSource = toReadPathSource(pathSource)
  // The path with no check pattern, so a value of any case passes and only fixed text keeps its
  // case, for the fixed case check of a URL no raw read takes.
  const casedPathSource = toReadPathSource(toPathSource({}))

  const { fragment, fragmentReservedNames } = parsed
  const fragmentCaptures = Object.fromEntries(
    fragmentReservedNames.map((name) => [name, reservedCapture]),
  )
  // A fragment is read as a path is: a value up to the next slash, a reserved one as written.
  const toFragmentRegex = ({
    capture,
    mapLiteral,
    toFixedSource,
    patterns,
    maxLength,
    flags,
  }: FragmentRegexOptions): RegExp | undefined => {
    if (fragment === undefined) {
      return
    }

    const source = toRegexSource({
      text: fragment,
      wrapCapture: captureIn('fragment'),
      capture,
      captures: fragmentCaptures,
      mapLiteral,
      toFixedSource,
      patterns,
      shortNames: fragmentReservedNames,
    })
    const isShared =
      fragmentReservedNames.length > 1 || hasValueBehindReserved(fragment, fragmentReservedNames)
    const guard = isShared ? toLengthGuard(maxLength) : ''

    const endingGuard = toEndingGuard(fragment, mapLiteral, false, toFixedSource)

    return new RegExp(`^${guard}${endingGuard}${source}$`, flags)
  }
  const fragmentRegex = toFragmentRegex({
    capture: pathCapture,
    mapLiteral: decodePath,
    patterns: splitPatterns,
    maxLength: sharedPartMaxLength,
    flags: 'di',
  })
  const rawFragmentOptions: FragmentRegexOptions = {
    capture: writtenPathCapture,
    mapLiteral: (literal) => encodeLiteral(literal, 'fragment'),
    patterns: writtenSplitPatterns,
    maxLength: writtenPartMaxLength,
    flags: 'd',
  }
  const rawFragmentRegex = toFragmentRegex(rawFragmentOptions)
  // A fragment value stops at a slash as a path segment does, so `%2F` is no fixed slash.
  const escapedFragmentRegexes: Record<string, RegExp | undefined> = {}
  const toEscapedFragmentRegex: CompiledTemplate['toEscapedFragmentRegex'] = (isCaseFree) => {
    const key = `${isCaseFree}`

    if (!escapedFragmentRegexes[key]) {
      setKey(
        escapedFragmentRegexes,
        key,
        toFragmentRegex({
          ...rawFragmentOptions,
          toFixedSource: (text) => toEscapedLiteralSource(text, isCaseFree, false),
          flags: isCaseFree ? 'di' : 'd',
        }),
      )
    }

    return escapedFragmentRegexes[key]
  }

  const readFragment: CompiledTemplate['readFragment'] = (hash, known) => {
    const match = fragmentRegex?.exec(decodePath(hash))

    if (!match) {
      return
    }

    const values: Record<string, UrlValue> = {}
    const copyRead: CopyRead = { isCaseBlind: false }

    // Every group of a fragment pattern is a value of the template, and set.
    for (const [group, [from, to]] of Object.entries(match.indices?.groups ?? {})) {
      const groupCaptured = getCaptured(group)
      const { name } = groupCaptured
      const matched = match.input.slice(from, to)

      if (groupCaptured.unitRegex && !groupCaptured.unitRegex.test(matched)) {
        return
      }

      let value = decodePercent(matched)

      if (fragmentReservedNames.includes(name)) {
        const start = toWrittenOffset(hash, from)
        const end = toWrittenOffset(hash, to)

        // A match that ends inside a character as written has no text of its own there.
        if (start === undefined || end === undefined) {
          return
        }

        value = hash.slice(start, end)
      }

      // A name the URL holds twice has one value, so two different ones read nothing.
      const copy = values[name] ?? known[name]

      if (copy !== undefined && !isSameCopy(name, copy, value, copyRead)) {
        return
      }

      setKey(values, name, value)
    }

    return { values, isCaseBlind: copyRead.isCaseBlind }
  }

  // The pairs no other part of the template takes, a name given twice as a list of its values.
  const readPassedQuery = (
    searchParams: URLSearchParams,
    values: Record<string, UrlValue>,
  ): UrlMap => {
    const lists = new Map<string, Array<string>>()

    for (const [name, value] of searchParams) {
      const isFlag = !value && readFlagName(name, values) !== undefined

      if (isNameOf(name, takenNames) || isFlag) {
        continue
      }

      const list = lists.get(name)

      if (!list) {
        lists.set(name, [value])

        continue
      }

      list.push(value)
    }

    return Object.fromEntries(
      [...lists].map(([name, list]) => [name, list.length === 1 ? list[0] : list]),
    )
  }

  // A name the template holds twice has one value, as RFC 6570 builds it, so two different ones
  // read nothing.
  const readGroups = (
    values: Record<string, UrlValue>,
    copyRead: CopyRead,
    groups: Record<string, string> = {},
  ): boolean => {
    return Object.entries(groups).every(([group, value]) => {
      const groupCaptured = getCaptured(group)

      // A list that may be empty and holds no segment leaves its group unset.
      if (value === undefined) {
        return true
      }

      if (groupCaptured.unitRegex && !groupCaptured.unitRegex.test(value)) {
        return false
      }

      const groupValue = toGroupValue(groupCaptured, value)
      const known = values[groupCaptured.name]

      if (known !== undefined) {
        return isSameCopy(groupCaptured.name, known, groupValue, copyRead)
      }

      setKey(values, groupCaptured.name, groupValue)

      return true
    })
  }

  // A name the template takes has one value, so a URL that gives it two reads nothing.
  const hasOneValue = (
    searchParams: URLSearchParams,
    name: string,
    copyRead: CopyRead,
  ): boolean => {
    const [first, ...rest] = getQueryParamValues(searchParams, name, {
      preserveEmptyValues: true,
      trimValues: false,
    })

    return rest.every((value) => isSameCopy(name, first, value, copyRead))
  }

  const read: CompiledTemplate['read'] = (groups, getSearchParams) => {
    const values: Record<string, UrlValue> = {}
    const copyRead: CopyRead = { isCaseBlind: false }

    if (!takenNames.every((name) => hasOneValue(getSearchParams(), name, copyRead))) {
      return
    }

    if (!readGroups(values, copyRead, groups)) {
      return
    }

    // A tail is read as a list: without its empty segments, and one with no segment left, as after
    // a doubled slash, is no value.
    if (isOpen && !values[openTailName]?.length) {
      delete values[openTailName]
    }

    // A query value keeps its spaces, as a path and a fragment do, so it reads back as built.
    for (const { name, isFlag, regex } of params) {
      const [value] = getQueryParamValues(getSearchParams(), name, {
        preserveEmptyValues: isFlag,
        trimValues: false,
      })

      if (value === undefined) {
        return
      }

      const queryMatch = regex.exec(value)

      if (!queryMatch || !readGroups(values, copyRead, queryMatch.groups)) {
        return
      }
    }

    const flagNames = [...getSearchParams()].map(([name, value]) => (value ? undefined : name))
    const flagIndexes = claimFlags(flagNames, values)

    for (const [flagIndex, { regex }] of nameFlags.entries()) {
      const flagMatch = execOn(regex, flagNames[flagIndexes[flagIndex]])

      if (!flagMatch || !readGroups(values, copyRead, flagMatch.groups)) {
        return
      }
    }

    // A flag given twice has one value, as a name is, so a copy under another value reads nothing.
    const hasOtherFlagValue = flagNames.some((name, index) => {
      if (name === undefined || flagIndexes.includes(index)) {
        return false
      }

      const matches = nameFlags.map((flag) => matchFlagName(flag, name, values)).filter(isPresent)

      return (
        matches.length > 0 &&
        !matches.some((match) => readGroups({ ...values }, copyRead, match.groups))
      )
    })

    if (hasOtherFlagValue) {
      return
    }

    for (const name of parsed.optionalNames) {
      const [value] = getQueryParamValues(getSearchParams(), name, { trimValues: false })

      if (value !== undefined) {
        setKey(values, name, value)
      }
    }

    if (parsed.passedName !== undefined) {
      const passed = readPassedQuery(getSearchParams(), values)

      if (Object.keys(passed).length > 0) {
        setKey(values, parsed.passedName, passed)
      }
    }

    return { values, isCaseBlind: copyRead.isCaseBlind }
  }

  // An empty value is no value: a host label or path segment left empty builds a broken URL, as
  // `/t//feed`, and a query value left empty a feed the page does not name, as `?videoChannelId=`.
  const getValues: CompiledTemplate['getValues'] = (givenParams) => {
    const values: Record<string, UrlValue> = {}

    for (const name of names) {
      const value = getPlaceholderValue(givenParams, name)

      if (!value) {
        return
      }

      setKey(values, name, value)
    }

    // An optional name with no value, or a list with no item, is left out of the URL. An empty
    // string is a value, written as `name=`, as RFC 6570 writes it.
    const passedNames = parsed.passedName === undefined ? [] : [parsed.passedName]

    for (const name of [...parsed.optionalNames, ...passedNames]) {
      const value = getPlaceholderValue(givenParams, name)

      if (value !== undefined) {
        setKey(values, name, value)
      }
    }

    return values
  }

  const writtenPath = encodeLiteral(path, 'path')
  const strictPath = encodeStrictLiteral(path, 'path')
  const encodePrettyQueryValue = (value: string): string => {
    return encodeDecoded(value, encodeQueryPiece, queryKeptRegex)
  }
  const writtenFragment = fragment === undefined ? undefined : encodeLiteral(fragment, 'fragment')
  const strictFragment =
    fragment === undefined ? undefined : encodeStrictLiteral(fragment, 'fragment')
  const encodeValue: CompiledTemplate['encodeValue'] = (value, part) => {
    return part === 'query' ? encodePrettyQueryValue(value) : encodePathValue(value, part)
  }
  const fill: CompiledTemplate['fill'] = (values, encoding = 'pretty') => {
    const isStrict = encoding === 'strict'
    const encodeQueryItem = isStrict ? encodeStrictValue : encodePrettyQueryValue
    const encodeName = isStrict ? encodeStrictValue : encodeQueryName
    let isMoved = false
    // A query value or flag name filled: each value in its slot, and the fixed text around it.
    const fillQueryValue = (
      text: string,
      encodeItem: MapText,
      encodeFixedText: MapText,
    ): string => {
      return mapTemplate(text, (name) => encodeSlot(values[name], encodeItem), encodeFixedText)
    }
    const fillPlaceholders = (text: string, part: TextPart): string => {
      const encodeItem = (item: string): string => {
        return isStrict ? encodeStrictValue(item) : encodePathValue(item, part)
      }

      return text.replace(placeholderRegex, (_placeholder, name: string) => {
        const value = values[name]

        // A reserved value is written as RFC 6570 writes it, or as a parser writes it in the part.
        // One with a `?` or a `#` in front of more of the path would move that path into a query.
        if (reservedNames.includes(name) || fragmentReservedNames.includes(name)) {
          const written = encodeReservedSlot(value, isStrict, part)
          const isInPath = reservedNames.includes(name) && name !== restName

          if (isInPath && reservedEndRegex.test(written)) {
            isMoved = true
          }

          return written
        }

        // A list holds the slash in front of it, so a list of no segment writes nothing.
        if (!isMultiSegment(name)) {
          return encodeSlot(value, encodeItem)
        }

        // A map in a list slot is one `name=value` segment per name.
        if (isPlainObject(value)) {
          const segments = toMapEntries(value).map(([entryName, item]) => {
            return `${encodeItem(entryName)}=${encodeItem(item)}`
          })

          return `/${segments.join('/')}`
        }

        return value.length > 0 ? `/${coerceArray(value).map(encodeItem).join('/')}` : ''
      })
    }
    const pairs: Array<QueryPair> = []

    for (const own of params) {
      const ownPair = isStrict ? own.strictPair : own.pair

      if (!own.isFilled) {
        pairs.push(ownPair)

        continue
      }

      const encodeFixedText = isStrict ? encodeStrictFixedQueryText : encodeFixedQueryText
      const text = fillQueryValue(own.rawValue, encodeQueryItem, encodeFixedText)

      pairs.push(appendValue(ownPair, text))
    }

    let hasFlagSlash = false
    // A `=` in a flag's name would end the name there.
    const encodeFlagValue = (value: string): string => {
      // A flag's value stops at a slash, as a path segment's does, in either spelling of it.
      if (value.includes('/')) {
        hasFlagSlash = true
      }

      return encodeQueryItem(value).replaceAll('=', '%3D')
    }

    for (const flag of nameFlags) {
      const encodeFixedText = isStrict ? encodeStrictFixedQueryText : encodeFixedQueryName

      pairs.push(toWrittenPair(fillQueryValue(flag.rawText, encodeFlagValue, encodeFixedText)))
    }

    if (hasFlagSlash) {
      return
    }

    for (const name of parsed.optionalNames) {
      const value = values[name]

      if (value === undefined) {
        continue
      }

      const writtenName = encodeName(name)
      const writtenValue = encodeSlot(value, encodeQueryItem)

      pairs.push(toPair(`${writtenName}=${writtenValue}`))
    }

    // A passed map is a pair per name and item, and a list or a string pairs under its own name.
    const passedName = parsed.passedName ?? ''
    const passed = values[passedName]

    if (passed !== undefined) {
      const map = isPlainObject(passed) ? passed : { [passedName]: passed }

      for (const [name, item] of toMapEntries(map)) {
        // A name the template writes itself would not read back into the map.
        if (isNameOf(name, takenNames)) {
          return
        }

        const writtenName = encodeName(name)
        const writtenValue = encodeQueryItem(item)

        pairs.push(toWrittenPair(`${writtenName}=${writtenValue}`))
      }
    }

    // A host and a scheme hold no reserved value and no list.
    const fillOrigin = (text: string): string => {
      return text.replace(placeholderRegex, (_placeholder, name: string) => {
        return encodeSlot(values[name], toValueText)
      })
    }
    const givenHost = fillOrigin(host)

    // A value carried into a host from a path, as `a/b`, would move the URL to another host that
    // still parses, so a delimiter there builds nothing.
    if (hostDelimiterRegex.test(givenHost)) {
      return
    }

    // A host reads in any case and a parser spells it in punycode, so a value is written so too.
    const filledHost = toAsciiHost(givenHost)

    // A parser writes a scheme in lowercase.
    const filledScheme = fillOrigin(scheme).toLowerCase()
    const filledPath = fillPlaceholders(isStrict ? strictPath : writtenPath, 'path')
    const givenFragment = isStrict ? strictFragment : writtenFragment
    // The value that ends the template can hold a query, which is no part of the path.
    const [ownPath] = filledPath.split(reservedEndRegex, 1)

    if (isMoved || ownPath.split('/').some((segment) => dotSegmentRegex.test(segment))) {
      return
    }

    const base = writeBase(`${filledScheme}://${filledHost}${filledPath}`, pairs)
    const filledFragment =
      givenFragment === undefined ? '' : `#${fillPlaceholders(givenFragment, 'fragment')}`
    const url = `${base}${writeQuery(orderPairs(pairs, values))}${filledFragment}`
    const parsedUrl = parseUrl(url)

    // A scheme or host value can move the URL to another scheme or host that still parses, as the
    // scheme `https://evil.example/x?`, and a host value can hold a space no URL takes.
    // biome-ignore lint/plugin: The host holds its port, which isHostOf leaves out.
    if (!parsedUrl || !isHttpUrl(parsedUrl) || parsedUrl.host !== filledHost) {
      return
    }

    if (parsedUrl.protocol !== `${filledScheme}:`) {
      return
    }

    return url
  }

  return {
    params,
    nameFlags,
    readPathSource,
    casedPathSource,
    rawPathSource,
    toEscapedPathSource,
    captureIn,
    getCaptured,
    read,
    getValues,
    fill,
    readFragment,
    rawFragmentRegex,
    toEscapedFragmentRegex,
    readFlagName,
    claimFlags,
    orderPairs,
    encodeValue,
    encodeFixedQueryText,
    encodeFixedQueryName,
    toWrittenPair,
  }
}
