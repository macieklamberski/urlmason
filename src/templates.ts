import {
  coerceArray,
  decodeFormPart,
  decodePath,
  decodePercent,
  execOn,
  isNullish,
  isObject,
  isPlainObject,
  isPresent,
  isString,
  parseUrl,
  setKey,
  trimArray,
  trimObject,
} from 'trousse'
import {
  isPairFragment,
  type TemplateNameLists,
  validateAdjacentValues,
  validateBareNames,
  validateBasePlacement,
  validateBraces,
  validateDotSegments,
  validateExpressions,
  validateFragment,
  validateHostEnd,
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
import type { UrlEncoding, UrlLenient, UrlMap, UrlRawValues, UrlValue, UrlValues } from './types.js'
import {
  escapeValue,
  type SpelledPart,
  spellReserved,
  spellText,
  spellUrlValue,
  spellValue,
  spellWrittenValue,
} from './utils/escapes.js'
import { nonAsciiLabelRegex } from './utils/hosts.js'
import { toSegments, toWrittenOffset, trailingSlashRegex } from './utils/paths.js'
import {
  basePlaceholder,
  isMultiSegment,
  mapTemplate,
  markEscapedBraces,
  openTailName,
  openTailSuffix,
  placeholderRegex,
  placeholderTextRegex,
  splitPath,
  toBareName,
  toPlaceholderNames,
  unmarkBraces,
} from './utils/placeholders.js'
import {
  appendValue,
  isEntityText,
  isNamed,
  isNameOf,
  parseQuery,
  type QueryPair,
  readAmpersandEntities,
  readSemicolons,
  toFlagNames,
  toPair,
  toSearchParams,
  writeBase,
  writeQuery,
} from './utils/queries.js'
import {
  isCasedSource,
  slashesRegex,
  toCaseFreeLiteralSource,
  toLengthGuard,
  toLiteralSource,
  toRunSource,
} from './utils/regexes.js'
import { type MapText, toAsciiLowerCaseText } from './utils/texts.js'
import { isSameValue, toMapEntries, toMapItems, toValueText } from './utils/values.js'

export type TemplatePart = 'host' | 'path' | 'query' | 'fragment'

export type TextPart = Exclude<TemplatePart, 'host'>
type QueryPart = 'query' | 'queryName' | 'fragmentPair' | 'fragmentPairName'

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

export type TemplateParseOptions = {
  // The fragment pairs mark, which reads a fragment of only pairs as a query.
  isFragmentPairs?: boolean
  // How the query's fixed text decodes, as a fragment's for the pairs of one.
  decodePart?: MapText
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
  // The query names a pair is taken under: the template's own and its optional ones.
  takenNames: Array<string>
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
  // A fragment of pairs, as `t={t}{&end}`, as the query of a template that writes nothing else.
  fragmentPairs?: ParsedTemplate
  // The flags whose name holds a value, as `article{id}` of `?article{id}`, decoded and as written.
  nameFlags: Array<string>
  writtenNameFlags: Array<string>
  // The names of the query as written, a flag whose name holds a value included.
  queryOrder: Array<string>
  // The pairs no other part of the template names, as `query` of `{?query*}`.
  passedName?: string
}

// The pattern of a query value or a flag's name, read decoded.
type QueryRegexOptions = {
  text: string
  capture: Capture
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
  // The names of URL pairs it takes, decoded.
  regex: ReadRegex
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
  // The values the template takes, decoded.
  regex: ReadRegex
}

// A capture's pattern wrapped in its group, with the unit a check pattern reads it by.
type WrapCapture = (name: string, source: string, patternUnit?: string) => string

type CaptureIn = (part: TemplatePart) => WrapCapture

// The decoded matches a read took its values from, which a raw read slices the URL at: the host
// and path, each own parameter's value by name, each flag's name and the fragment.
export type ReadMatches = {
  hostPath?: RegExpExecArray
  params?: Record<string, RegExpExecArray>
  flags?: Array<RegExpExecArray>
  fragment?: RegExpExecArray
  // The matches of a fragment of pairs, read as a query.
  fragmentPairs?: ReadMatches
}

// The values of a URL, the matches they were read from, and whether copies of a name matched only
// in another case, which the case mark made possible.
export type TemplateRead = {
  values: Record<string, UrlValue>
  matches: ReadMatches
  isCaseBlind: boolean
  // Whether the ampersand or semicolon mark split the pairs of a fragment the read took, or the
  // fragment opened with a `?` the read dropped.
  isLenientRead?: boolean
}

type CopyRead = Pick<TemplateRead, 'isCaseBlind'>

// A decoded read, which a regex with the `i` flag matches, or first its twin without the flag.
export type ReadRegex = Pick<RegExp, 'exec'>

export type CompiledTemplate = {
  params: Array<CompiledParam>
  nameFlags: Array<CompiledNameFlag>
  // The path matched on the decoded path without its trailing slash, with the open tail behind it
  // read as `tail`.
  readPathSource: string
  // The decoded read's twin that keeps the case of the split patterns, where the template has one.
  caseKeptPathSource?: string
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
  fill: (
    values: Record<string, UrlValue>,
    encoding?: UrlEncoding,
    rawValues?: UrlRawValues,
  ) => string | undefined
  // The values of a fragment the template takes, given without its `#`, beside the values read
  // elsewhere in the URL.
  readFragment: (hash: string, known: Record<string, UrlValue>) => TemplateRead | undefined
  // The template a fragment of pairs is read and built by, as a query.
  fragmentPairs?: CompiledTemplate
  // The pairs of a fragment, given without its `#`, as the query's marks split them.
  toFragmentPairs: (hash: string) => Array<QueryPair>
  // The names and values of those pairs, decoded as fragment values.
  readFragmentParams: (hash: string) => URLSearchParams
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
  // Fixed text of a query value as the template writes it decoded, of a value and a name as a
  // pretty build writes it, and a pair as its text writes it.
  encodeQueryText: MapText
  encodeFixedQueryText: MapText
  encodeFixedQueryName: MapText
  toWrittenPair: (text: string) => QueryPair
  // A value and a pair as a URL spells them, in the spelling a build writes.
  spellUrlText: (text: string, part: SpelledPart, encoding?: UrlEncoding) => string
  spellUrlPair: (pair: QueryPair, encoding?: UrlEncoding) => QueryPair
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
  casedSplitPatterns?: Record<string, string>
  // The marks a table reads a query under, where a `;` or a leading `amp;` written in a name or a
  // value would split its pair, and the names whose copies read in any letter case.
  lenient?: Pick<UrlLenient, 'semicolonSeparator' | 'ampersandEntity' | 'valueCase'>
  // Whether the checks pass a value a flag's name holds, beside the values read so far.
  isFlagValueChecked?: FlagValueCheck
  // Whether the slash run mark covers the template, so a decoded read takes a run of slashes for
  // each slash of the path.
  isSlashRun?: boolean
  // Whether the template's query is a fragment of pairs, whose values are fragment values.
  isFragmentPairs?: boolean
}

// A host ends where a path, a query or a list starts, as `{host}{/base*}`.
const templateRegex =
  /^(?<scheme>https?|\{\w+\}):\/\/(?<host>(?:[^/?#{]|\{[^/{}]*\})+)(?<path>(?:\/|\{\/)[^?#]*)?(?<search>\?(?!\?)[^#]*)?$/i
// Query names a URL may carry, as `{?max-results,q}`, and behind a fixed query `{&q}`. A name may
// hold a hyphen, as the platforms write them. The last may be a passed query, as `{?page,query*}`.
const optionalQueryRegex = /\{(?<operator>[?&])(?<names>[\w-]+(?:,[\w-]+)*\*?)\}$/
// A reserved value, as `{+url}`.
const reservedRegex = /\{\+([\w-]+)\}/g
const listSplitRegex = /\{\/(?<list>[\w-]+)\*\}\/\{\+(?<reserved>[\w-]+)\}/
// The whole fragment as one value, which ends a template: `{#section}`.
const fragmentSuffixRegex = /\{#([\w-]+)\}$/
const wholePlaceholderRegex = /^\{([\w-]+)\}$/

// The characters that end a host in a URL.
const hostDelimiterRegex = /[/?#@\\]/

// The label a host label is converted in front of.
const contextLabel = 'example'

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

// The parts of a template a value stops at: each host label, path segment, query value, flag name
// and fragment segment.
export const toValueParts = (parsed: ParsedTemplate): Array<string> => {
  return [
    ...parsed.host.split('.'),
    ...splitPath(parsed.path),
    ...parsed.params.map((param) => param.value),
    ...parsed.nameFlags,
    ...(parsed.fragmentPairs
      ? parsed.fragmentPairs.params.map((param) => param.value)
      : splitPath(parsed.fragment ?? '')),
  ]
}

// A path or a fragment with a segment of several values that lacks the fixed text ending it is
// refused before any split of that segment is tried.
const toEndingGuard = (
  text: string,
  mapLiteral: MapText,
  isSlashRun = false,
  toFixedSource: MapText = toLiteralSource,
): string => {
  const hasSharedSegment = splitPath(text).some((segment) => {
    return toPlaceholderNames(segment).length > 1
  })
  const ending = mapLiteral(text.split(placeholderRegex).at(-1) ?? '')

  if (!hasSharedSegment || !ending) {
    return ''
  }

  // Under the slash run mark the path takes a run behind its ending too.
  const trailingRun = isSlashRun ? '/*' : ''

  return `(?=[^]*${toRunSource(ending, toFixedSource, isSlashRun)}${trailingRun}$)`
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
// A query value can hold a line break, which `.` leaves out.
const queryCapture: Capture = { source: '[^]+', unit: '[^]' }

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

// A value in a slot of one value, as `{id}`. A list is its items joined by commas, each item's own
// commas encoded, so the separators stay apart from them.
const encodeSlot = (value: UrlValue, encode: MapText): string => {
  const items = isPlainObject(value) ? toMapItems(value) : value

  if (!Array.isArray(items)) {
    return encode(items)
  }

  return items.map((item) => encode(item).replaceAll(',', '%2C')).join(',')
}

// Fixed text of a template as a build writes it, its placeholders kept.
export const encodeLiteral = (text: string, part: TextPart, encoding?: UrlEncoding): string => {
  return text
    .split(placeholderTextRegex)
    .map((piece, index) => (index % 2 === 1 ? piece : spellText(piece, part, encoding)))
    .join('')
}

// A reserved value in its slot. A list is its items joined by commas, each item's own kept.
export const encodeReservedSlot = (
  value: UrlValue,
  part: TextPart,
  encoding?: UrlEncoding,
): string => {
  const items = isPlainObject(value) ? toMapItems(value) : coerceArray(value)

  return items.map((item) => spellReserved(item, part, encoding)).join(',')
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
  return `(?:(?!${toLiteralSource(separator)})${unit})*${unit}{1,${separator.length}}`
}

// A check pattern without the `i` flag that spells a letter, as `^[A-Z]+$`, takes either case in a
// regex with the flag, so it can split a part where its own check then refuses the value. A part
// it splits is read first by a twin without the flag, which keeps the pattern's case and takes
// fixed text in any case, and the regex with the flag reads what the twin does not.
export const toReadRegex = (regex: RegExp, twin?: RegExp): ReadRegex => {
  if (!twin) {
    return regex
  }

  return { exec: (text) => twin.exec(text) ?? regex.exec(text) }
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
  // segment holding or behind a list or a reserved value, where the count is unknown, stays open.
  // Under the slash run mark each slash the template writes reads a run, so the runs are counted.
  let isSegmentOpen = false
  let isCountKnown = true
  let slashCount = 0
  let openCount = 0
  const slashSource = isSlashRun ? '/+[^/]+' : '/[^/]*'
  const closeSegment = (): string => {
    isSegmentOpen = false

    return `(?=/|$)(?<=^[^/]*(?:${slashSource}){${openCount}}))[^/]*`
  }
  const hasCapture = (index: number): boolean => {
    const end = pieces.findIndex((piece, later) => {
      return later > index && later % 2 === 0 && piece.includes('/')
    })

    return pieces.slice(index, end === -1 ? undefined : end).some((piece, offset) => {
      return offset % 2 === 1 && captures[piece] !== undefined
    })
  }

  // Fixed text as a pattern, at its place among the pieces.
  const toFixedPiece = (piece: string, index: number): string => {
    const firstSlash = piece.indexOf('/')
    const isClosing = isSegmentOpen && firstSlash !== -1
    const closing = isClosing ? `${toLiteral(piece.slice(0, firstSlash))}${closeSegment()}` : ''
    const rest = isClosing ? piece.slice(firstSlash) : piece
    const slash = rest.lastIndexOf('/')

    slashCount += piece.split(isSlashRun ? slashesRegex : '/').length - 1

    // A text that opens on its values opens a segment too, as a fragment of `#{a}{b}` does.
    if (!capture.segmentMaxLength || (slash === -1 && index > 0) || countSegmentValues(index) < 2) {
      return `${closing}${toLiteral(rest)}`
    }

    const head = toLiteral(rest.slice(0, slash + 1))
    const tail = toLiteral(rest.slice(slash + 1))
    const guard = toLengthGuard(capture.segmentMaxLength, '/')

    isSegmentOpen = isCountKnown && !hasCapture(index)
    openCount = slashCount

    return `${closing}${head}${guard}${isSegmentOpen ? '(?=' : ''}${tail}`
  }

  const source = pieces
    .map((piece, index) => {
      if (index % 2 === 0) {
        // A value that reads as written keeps a run of slashes on either side of it, so under the
        // slash run mark the slash next to it takes one slash and the value the rest.
        const isAfterAsWritten =
          isSlashRun && shortNames.includes(pieces[index - 1] ?? '') && piece.startsWith('/')
        const isBeforeAsWritten =
          isSlashRun && shortNames.includes(pieces[index + 1] ?? '') && piece.endsWith('/')

        if (!isAfterAsWritten && !isBeforeAsWritten) {
          return toFixedPiece(piece, index)
        }

        // A lone slash between two such values is one slash, not two.
        const start = isAfterAsWritten ? 1 : 0
        const end = isBeforeAsWritten && piece.length > start ? -1 : undefined
        const middle = piece.slice(start, end)
        const single = toFixedSource('/')

        slashCount += piece.length - middle.length

        const fixedSource = middle ? toFixedPiece(middle, index) : ''
        // The slash in front of the value ends a segment still open.
        const closing = end === -1 && isSegmentOpen ? closeSegment() : ''

        return `${isAfterAsWritten ? single : ''}${fixedSource}${closing}${end === -1 ? single : ''}`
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

// The names a URL may carry or leave out, in the query and in a fragment of pairs.
export const toOptionalNames = (parsed: ParsedTemplate): Array<string> => {
  return [...parsed.optionalNames, ...(parsed.fragmentPairs?.optionalNames ?? [])]
}

// The parts a value sits in a pair in, where a `;` would split it under the semicolon mark.
const pairParts: Array<SpelledPart> = ['query', 'queryName', 'fragmentPair', 'fragmentPairName']

const isPairPart = (part: SpelledPart): boolean => {
  return pairParts.includes(part)
}

// The pairs of a fragment as the query of a template on a host of its own, which a read and a
// build of the fragment run on as they run on a query.
const pairsOrigin = 'https://fragment.invalid/'
const pairsQueryStart = `${pairsOrigin}?`

const parsePairFragment = (template: string, fragment: string): ParsedTemplate => {
  const pairsTemplate = `${pairsQueryStart}${fragment}`

  try {
    return parseTemplate(pairsTemplate, { decodePart: decodePercent })
  } catch (error) {
    throw error instanceof Error
      ? new Error(error.message.replaceAll(pairsTemplate, template))
      : error
  }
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
export const parseTemplate = (
  template: string,
  { isFragmentPairs = false, decodePart = decodeFormPart }: TemplateParseOptions = {},
): ParsedTemplate => {
  validateOldSpellings(template)
  validateBraces(template)
  validateExpressions(template)

  const [body, givenFragment] = cutFragment(template)

  const isPairs = givenFragment !== undefined && isFragmentPairs && isPairFragment(givenFragment)

  validateFragment(template, body, givenFragment, isPairs)

  if (isFragmentPairs) {
    validateBareNames(template, givenFragment)
  }

  const fragmentPairs = isPairs ? parsePairFragment(template, givenFragment) : undefined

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
  validateHostEnd(template, host)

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
  // An escaped brace is fixed text in a name as in a value, so no placeholder is read in it.
  const entries = pairs.map((pair): [string, string] => {
    return [
      decodePart(markEscapedBraces(pair.rawName)),
      decodePart(markEscapedBraces(pair.rawValue ?? '')),
    ]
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
      name: unmarkBraces(name),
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
  const placeholderNames = toPlaceholderNames(`${base}${fragmentText}`).map(toBareName)

  const names: TemplateNameLists = {
    template,
    queryValueNames: [...paramNames.slice(params.length), ...(fragmentPairs?.optionalNames ?? [])],
    placeholderNames,
    reservedNames: [...reservedNames, ...fragmentReservedNames],
  }

  validateQueryValueNames(names)
  validateParamNames(template, [...paramNames, ...(fragmentPairs?.optionalNames ?? [])])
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
    names: toPlaceholderNames(templateText),
    params,
    optionalNames,
    takenNames: [...params.map((param) => param.name), ...optionalNames],
    reservedNames,
    restName: isRest ? lastName : undefined,
    listSplit,
    fragment,
    fragmentReservedNames,
    fragmentPairs,
    nameFlags,
    writtenNameFlags,
    queryOrder: entries.map(([name]) => (nameFlags.includes(name) ? name : unmarkBraces(name))),
    passedName,
  }
}

// A parsed template as the patterns that read a URL and the function that writes one. A value of
// two in one part of the URL whose check is a pattern is read by that pattern, as `splitPatterns`
// gives it.
export const compileTemplate = ({
  parsed,
  splitPatterns = {},
  casedSplitPatterns = splitPatterns,
  lenient = {},
  isFlagValueChecked = () => true,
  isSlashRun = false,
  isFragmentPairs = false,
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
  // A twin read keeps the case of the split patterns without the `i` flag. A pattern with the flag
  // that spells a letter would lose its fold there, so a template with one reads without a twin.
  const casedSplitNames = Object.keys(splitPatterns).filter((name) => {
    return isCasedSource(splitPatterns[name])
  })
  const isCaseKept =
    casedSplitNames.length > 0 &&
    casedSplitNames.every((name) => casedSplitPatterns[name] !== undefined)
  // Two copies of a name hold one value: the same text, in any case where the value case mark
  // covers it.
  const isSameCopy = (name: string, copy: UrlValue, other: UrlValue, read: CopyRead): boolean => {
    if (isSameValue(copy, other, (left, right) => left === right)) {
      return true
    }

    if (!lenient.valueCase?.includes(name)) {
      return false
    }

    const isSameCase = (left: string, right: string): boolean => {
      return toAsciiLowerCaseText(left) === toAsciiLowerCaseText(right)
    }

    if (!isSameValue(copy, other, isSameCase)) {
      return false
    }

    read.isCaseBlind = true

    return true
  }
  // A `;` would split a pair under the semicolon separator mark.
  const toQueryText: MapText = (text) => {
    return lenient.semicolonSeparator === true ? text.replaceAll(';', '%3B') : text
  }
  // Decoded query text as a pattern's literal, and a value and fixed text as a build writes them.
  // A value of a fragment of pairs keeps a raw `+`, as a fragment value does.
  const valuePart: QueryPart = isFragmentPairs ? 'fragmentPair' : 'query'
  // Fixed text of a pair's name, spelled for the part the pairs sit in.
  const namePart: QueryPart = isFragmentPairs ? 'fragmentPairName' : 'queryName'
  const capturedPart: TemplatePart = isFragmentPairs ? 'fragment' : 'query'
  // Fixed text of a fragment of pairs, as a loose read takes it, keeps a raw `+`.
  const encodeQueryText: MapText = (text) => {
    if (isFragmentPairs) {
      return spellQueryText(unmarkBraces(text), valuePart)
    }

    return toQueryText(escapeValue(unmarkBraces(text), 'query'))
  }
  const spellQueryValue = (value: string, part: QueryPart, encoding?: UrlEncoding): string => {
    return toQueryText(spellValue(value, part, encoding))
  }
  const spellQueryText = (text: string, part: QueryPart, encoding?: UrlEncoding): string => {
    return toQueryText(spellText(text, part, encoding))
  }
  // A value of the fragment of a template whose fragment is pairs sits in a pair.
  const toPairPart = (part: SpelledPart): SpelledPart => {
    return part === 'fragment' && parsed.fragmentPairs ? 'fragmentPair' : part
  }
  // A value and a pair as a URL spells them, written by the rules a build writes them by.
  const spellUrlText = (text: string, part: SpelledPart, encoding?: UrlEncoding): string => {
    const spelledPart = toPairPart(part)
    const spelled = spellUrlValue(text, spelledPart, encoding)

    return isPairPart(spelledPart) ? toQueryText(spelled) : spelled
  }
  // Fixed query text is spelled alike on every build, so it is spelled once per part and encoding.
  const spelledFixedTexts = new Map<string, string>()
  const spellFixedQueryText = (text: string, part: QueryPart, encoding: UrlEncoding): string => {
    const key = `${part} ${encoding} ${text}`
    let spelled = spelledFixedTexts.get(key)

    if (spelled === undefined) {
      spelled = spellQueryText(text, part, encoding)
      spelledFixedTexts.set(key, spelled)
    }

    return spelled
  }
  const encodeFixedQueryText: MapText = (text) => spellQueryText(text, valuePart)
  const encodeFixedQueryName: MapText = (text) => spellQueryText(text, namePart)
  // A pair that opens with `amp;` or `%23038;` reads as one behind `&amp;` under the entity mark.
  const toWrittenPair = (text: string): QueryPair => {
    if (lenient.ampersandEntity === true && isEntityText(text)) {
      return toPair(text.replace(';', '%3B'))
    }

    return toPair(text)
  }
  const spellUrlPair = (pair: QueryPair, encoding?: UrlEncoding): QueryPair => {
    const name = spellUrlText(pair.rawName, 'queryName', encoding)

    if (pair.rawValue === undefined) {
      return toWrittenPair(name)
    }

    return toWrittenPair(`${name}=${spellUrlText(pair.rawValue, 'query', encoding)}`)
  }
  const toQueryRegexes = (options: QueryRegexOptions): Pick<CompiledParam, 'regex'> => {
    const { text, capture } = options
    const isShared = countValues(text.split(placeholderRegex)) > 1
    const guard = isShared ? toLengthGuard(sharedPartMaxLength) : ''
    const toSource = (patterns: Record<string, string>, toFixedSource?: MapText): string => {
      const source = toRegexSource({
        text,
        wrapCapture: captureIn(capturedPart),
        capture,
        mapLiteral: unmarkBraces,
        toFixedSource,
        patterns,
      })

      return `^${guard}${source}$`
    }
    const caseBlindRegex = new RegExp(toSource(splitPatterns), 'di')
    const caseKeptRegex =
      isCaseKept && isShared
        ? new RegExp(toSource(casedSplitPatterns, toCaseFreeLiteralSource), 'd')
        : undefined

    return { regex: toReadRegex(caseBlindRegex, caseKeptRegex) }
  }
  const params = parsed.params.map((param): CompiledParam => {
    const writtenName = encodeFixedQueryName(param.rawName)
    const toOwnPair = (name: string, text: string): QueryPair => {
      return toPair(param.isFlag ? name : `${name}=${param.isFilled ? '' : text}`)
    }
    return {
      ...param,
      writtenName,
      pair: toOwnPair(writtenName, encodeFixedQueryText(param.rawValue)),
      strictPair: toOwnPair(
        spellQueryText(param.rawName, namePart, 'strict'),
        spellQueryText(param.rawValue, valuePart, 'strict'),
      ),
      ...toQueryRegexes({ text: param.value, capture: queryCapture }),
    }
  })
  // A flag's name is read as a path segment is: a value stops at a slash.
  const nameFlags = parsed.nameFlags.map((text, index): CompiledNameFlag => {
    return {
      text,
      rawText: parsed.writtenNameFlags[index],
      ...toQueryRegexes({ text, capture: pathCapture }),
    }
  })
  const { takenNames } = parsed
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
  const toPathSource = (patterns: Record<string, string>, toFixedSource?: MapText): string => {
    return toRegexSource({
      text: path.replace(trailingSlashRegex, ''),
      wrapCapture: captureIn('path'),
      capture: pathCapture,
      captures: toPathCaptures(isSlashRun),
      mapLiteral: decodePath,
      toFixedSource,
      patterns,
      shortNames: reservedNames,
      isSlashRun,
    })
  }
  const pathSource = toPathSource(splitPatterns)
  const isOpenEnded = isOpen || restName !== undefined
  const toReadEndingGuard = (toFixedSource?: MapText): string => {
    if (isOpenEnded) {
      return ''
    }

    return toEndingGuard(
      path.replace(trailingSlashRegex, ''),
      decodePath,
      isSlashRun,
      toFixedSource,
    )
  }
  // The decoded path leaves out one trailing slash, so the rest of a run is read in front of it,
  // unless a value that reads as written sits there and holds the run. Whether the URL may end in a
  // slash at all is the trailing slash check's to say.
  const isRunHeld = reservedNames.some((name) => {
    return path.replace(trailingSlashRegex, '').endsWith(`{${name}}`)
  })
  const runSlashSource = isSlashRun && path && !isOpenEnded && !isRunHeld ? '/*' : ''
  // An open tail is every segment behind the path, an empty one included, as pages link them. A
  // decoded line break is part of it, which `.` leaves out.
  const toReadPathSource = (source: string, toFixedSource?: MapText): string => {
    return isOpen
      ? `${pathGuard}${source}(?:/${captureIn('path')(`${openTailName}*`, '[^]*')})?`
      : `${toReadEndingGuard(toFixedSource)}${pathGuard}${source}${runSlashSource}`
  }
  const readPathSource = toReadPathSource(pathSource)
  const caseKeptPathSource = isCaseKept
    ? toReadPathSource(
        toPathSource(casedSplitPatterns, toCaseFreeLiteralSource),
        toCaseFreeLiteralSource,
      )
    : undefined

  const { fragment, fragmentReservedNames } = parsed
  const fragmentPairs =
    parsed.fragmentPairs &&
    compileTemplate({
      parsed: parsed.fragmentPairs,
      splitPatterns,
      casedSplitPatterns,
      lenient,
      isFlagValueChecked,
      isFragmentPairs: true,
    })
  // The pairs of a fragment split as the query's are, under the ampersand and semicolon marks. A
  // name decodes as a fragment value does, a `+` kept.
  const toFragmentPairs: CompiledTemplate['toFragmentPairs'] = (hash) => {
    const text = lenient.ampersandEntity === true ? readAmpersandEntities(hash) : hash
    const parsedPairs = parseQuery(text)
    const pairs = lenient.semicolonSeparator === true ? readSemicolons(parsedPairs) : parsedPairs

    return pairs.map((pair) => ({ ...pair, name: decodePercent(pair.rawName) }))
  }
  const readFragmentParams: CompiledTemplate['readFragmentParams'] = (hash) => {
    return toSearchParams(toFragmentPairs(hash), decodePercent)
  }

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
    if (fragment === undefined || fragmentPairs) {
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
  const fragmentOptions = {
    capture: pathCapture,
    mapLiteral: decodePath,
    maxLength: sharedPartMaxLength,
  }
  const fragmentRegex = toFragmentRegex({
    ...fragmentOptions,
    patterns: splitPatterns,
    flags: 'di',
  })
  const caseKeptFragmentRegex = isCaseKept
    ? toFragmentRegex({
        ...fragmentOptions,
        toFixedSource: toCaseFreeLiteralSource,
        patterns: casedSplitPatterns,
        flags: 'd',
      })
    : undefined
  const fragmentReadRegex = fragmentRegex && toReadRegex(fragmentRegex, caseKeptFragmentRegex)

  // A fragment of pairs is read as the query is: by name, in any order, other pairs beside them.
  const readFragmentPairs = (
    pairs: CompiledTemplate,
    hash: string,
    known: Record<string, UrlValue>,
  ): TemplateRead | undefined => {
    const read = pairs.read(undefined, () => readFragmentParams(hash))

    if (!read) {
      return
    }

    const copyRead: CopyRead = { isCaseBlind: read.isCaseBlind }

    for (const [name, value] of Object.entries(read.values)) {
      const copy = known[name]

      if (copy !== undefined && !isSameCopy(name, copy, value, copyRead)) {
        return
      }
    }

    return {
      values: read.values,
      matches: { fragmentPairs: read.matches },
      isCaseBlind: copyRead.isCaseBlind,
      isLenientRead:
        hash.startsWith('?') || writeQuery(toFragmentPairs(hash)) !== writeQuery(parseQuery(hash)),
    }
  }

  const readFragment: CompiledTemplate['readFragment'] = (hash, known) => {
    if (fragmentPairs) {
      return readFragmentPairs(fragmentPairs, hash, known)
    }

    const match = fragmentReadRegex?.exec(decodePath(hash))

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

    return { values, matches: { fragment: match }, isCaseBlind: copyRead.isCaseBlind }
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

  const lowercaseTakenNames = new Set(takenNames.map((name) => name.toLowerCase()))

  // The values the URL gives each name the template takes, by the name in lowercase, read in one
  // pass over the query.
  const readTakenValues = (searchParams: URLSearchParams): Map<string, Array<string>> => {
    const takenValues = new Map<string, Array<string>>()

    for (const [name, value] of searchParams) {
      const lowercaseName = name.toLowerCase()

      if (!lowercaseTakenNames.has(lowercaseName)) {
        continue
      }

      const list = takenValues.get(lowercaseName)

      if (!list) {
        takenValues.set(lowercaseName, [value])

        continue
      }

      list.push(value)
    }

    return takenValues
  }

  // A name the template takes has one value, so a URL that gives it two reads nothing.
  const hasOneValue = (values: Array<string>, name: string, copyRead: CopyRead): boolean => {
    const [first, ...rest] = values

    return rest.every((value) => isSameCopy(name, first, value, copyRead))
  }

  const read: CompiledTemplate['read'] = (groups, getSearchParams) => {
    const values: Record<string, UrlValue> = {}
    const matches: Required<Pick<ReadMatches, 'params' | 'flags'>> = { params: {}, flags: [] }
    const copyRead: CopyRead = { isCaseBlind: false }

    const takenValues =
      takenNames.length > 0 ? readTakenValues(getSearchParams()) : new Map<string, Array<string>>()
    const getTakenValues = (name: string): Array<string> => {
      return takenValues.get(name.toLowerCase()) ?? []
    }

    if (!takenNames.every((name) => hasOneValue(getTakenValues(name), name, copyRead))) {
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
      // An empty value is no value, unless the name is a flag.
      const value = isFlag ? getTakenValues(name)[0] : getTakenValues(name).find((text) => text)

      if (value === undefined) {
        return
      }

      const queryMatch = regex.exec(value)

      if (!queryMatch || !readGroups(values, copyRead, queryMatch.groups)) {
        return
      }

      setKey(matches.params, name, queryMatch)
    }

    // A template with no flag takes no pair as one, so its query is left unread for flags.
    const flagNames =
      nameFlags.length > 0
        ? [...getSearchParams()].map(([name, value]) => (value ? undefined : name))
        : []
    const flagIndexes = claimFlags(flagNames, values)

    for (const [flagIndex, { regex }] of nameFlags.entries()) {
      const flagName = flagNames[flagIndexes[flagIndex]]
      const flagMatch = flagName === undefined ? undefined : regex.exec(flagName)

      if (!flagMatch || !readGroups(values, copyRead, flagMatch.groups)) {
        return
      }

      matches.flags.push(flagMatch)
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

    // An optional name written with no value, as `?x` or `?x=`, is an empty value, which a build
    // writes as `x=`, as RFC 6570 writes it.
    for (const name of parsed.optionalNames) {
      const [value] = getTakenValues(name)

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

    return { values, matches, isCaseBlind: copyRead.isCaseBlind }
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

    for (const name of [...toOptionalNames(parsed), ...passedNames]) {
      const value = getPlaceholderValue(givenParams, name)

      if (value !== undefined) {
        setKey(values, name, value)
      }
    }

    return values
  }

  // A host with no placeholder is spelled alike on every build.
  const fixedAsciiHost = host.includes('{') ? undefined : toAsciiHost(host)
  const writtenPath = encodeLiteral(path, 'path')
  const strictPath = encodeLiteral(path, 'path', 'strict')
  const writtenFragment = fragment === undefined ? undefined : encodeLiteral(fragment, 'fragment')
  const strictFragment =
    fragment === undefined ? undefined : encodeLiteral(fragment, 'fragment', 'strict')
  const encodeValue: CompiledTemplate['encodeValue'] = (value, part) => {
    const spelledPart = toPairPart(part)
    const spelled = spellValue(value, spelledPart)

    return isPairPart(spelledPart) ? toQueryText(spelled) : spelled
  }
  const fill: CompiledTemplate['fill'] = (values, encoding = 'pretty', rawValues = {}) => {
    const isStrict = encoding === 'strict'
    const encodeQueryItem: MapText = (value) => spellQueryValue(value, valuePart, encoding)
    const encodeName: MapText = (value) => spellQueryValue(value, 'queryName', encoding)
    // A query value as its raw value writes it, where that raw value decodes to the value.
    const encodeQueryItemOf = (name: string): MapText => {
      const rawValue = rawValues[toBareName(name)]
      const rawText = isString(rawValue) ? rawValue : undefined

      return (value) => toQueryText(spellWrittenValue(value, valuePart, encoding, rawText))
    }
    // A query value or flag name filled: each value in its slot, and the fixed text around it.
    const fillQueryValue = (
      text: string,
      encodeItemOf: (name: string) => MapText,
      encodeFixedText: MapText,
    ): string => {
      return mapTemplate(
        text,
        (name) => encodeSlot(values[name], encodeItemOf(name)),
        encodeFixedText,
      )
    }
    const fillPlaceholders = (text: string, part: TextPart): string => {
      return text.replace(placeholderRegex, (_placeholder, name: string) => {
        const value = values[name]
        const rawValue = rawValues[toBareName(name)]
        const encodeItem = (item: string, index = 0): string => {
          const rawItem = Array.isArray(rawValue) ? rawValue[index] : rawValue
          // A passed query's map is never written in a path or a fragment.
          const rawText = isString(rawItem) ? rawItem : undefined

          return spellWrittenValue(item, part, encoding, rawText)
        }

        // A reserved value is written as RFC 6570 writes it, or as a parser writes it in the part.
        if (reservedNames.includes(name) || fragmentReservedNames.includes(name)) {
          // A pretty build writes the value as the URL it was read from wrote it, as `{x}` does.
          const isRawWritten =
            encoding === 'pretty' &&
            isString(value) &&
            isString(rawValue) &&
            decodePercent(rawValue) === value

          return encodeReservedSlot(isRawWritten ? rawValue : value, part, encoding)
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

        const items = coerceArray(value).map((item, index) => encodeItem(item, index))

        return value.length > 0 ? `/${items.join('/')}` : ''
      })
    }
    const pairs: Array<QueryPair> = []

    for (const own of params) {
      const ownPair = isStrict ? own.strictPair : own.pair

      if (!own.isFilled) {
        pairs.push(ownPair)

        continue
      }

      const encodeFixedText: MapText = (fixed) => spellFixedQueryText(fixed, valuePart, encoding)
      const text = fillQueryValue(own.rawValue, encodeQueryItemOf, encodeFixedText)

      pairs.push(appendValue(ownPair, text))
    }

    for (const flag of nameFlags) {
      const encodeFixedText: MapText = (fixed) => spellFixedQueryText(fixed, namePart, encoding)

      pairs.push(toWrittenPair(fillQueryValue(flag.rawText, () => encodeName, encodeFixedText)))
    }

    for (const name of parsed.optionalNames) {
      const value = values[name]

      if (value === undefined) {
        continue
      }

      const writtenName = encodeName(name)
      const writtenValue = encodeSlot(value, encodeQueryItemOf(name))

      pairs.push(toPair(`${writtenName}=${writtenValue}`))
    }

    // A passed map is a pair per name and item, and a list or a string pairs under its own name.
    const passedName = parsed.passedName ?? ''
    const passed = values[passedName]

    if (passed !== undefined) {
      const map = isPlainObject(passed) ? passed : { [passedName]: passed }

      for (const [name, item] of toMapEntries(map)) {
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
    const filledHost = fixedAsciiHost ?? toAsciiHost(givenHost)

    // A parser writes a scheme in lowercase.
    const filledScheme = fillOrigin(scheme).toLowerCase()
    const filledPath = fillPlaceholders(isStrict ? strictPath : writtenPath, 'path')
    const givenFragment = isStrict ? strictFragment : writtenFragment
    const base = writeBase(`${filledScheme}://${filledHost}${filledPath}`, pairs)
    let filledFragment =
      givenFragment === undefined ? '' : `#${fillPlaceholders(givenFragment, 'fragment')}`

    // A fragment of pairs is written as the query is, in the template's order.
    if (fragmentPairs) {
      const pairsUrl = fragmentPairs.fill(values, encoding, rawValues)

      if (pairsUrl === undefined) {
        return
      }

      filledFragment = `#${pairsUrl.slice(pairsQueryStart.length)}`
    }

    const url = `${base}${writeQuery(orderPairs(pairs, values))}${filledFragment}`
    const parsedUrl = parseUrl(url)

    // A scheme or host value can move the URL to another scheme or host that still parses, as the
    // scheme `https://evil.example/x?`, and a host value can hold a space no URL takes.
    // biome-ignore lint/plugin: The host holds its port, which isHostOf leaves out.
    if (!parsedUrl || parsedUrl.host !== filledHost) {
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
    caseKeptPathSource,
    captureIn,
    getCaptured,
    read,
    getValues,
    fill,
    readFragment,
    fragmentPairs,
    toFragmentPairs,
    readFragmentParams,
    readFlagName,
    claimFlags,
    orderPairs,
    encodeValue,
    encodeQueryText,
    encodeFixedQueryText,
    encodeFixedQueryName,
    toWrittenPair,
    spellUrlText,
    spellUrlPair,
  }
}
