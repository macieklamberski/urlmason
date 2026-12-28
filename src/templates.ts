import {
  coerceArray,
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
  type CompiledPairs,
  fragmentPairs,
  mapPartPairs,
  optionalRegex,
  type PairsMark,
  type ParsedPairs,
  type PartPairs,
  pairsParts,
  queryPairs,
  readMarkedQuery,
  toPairFragment,
  toPartMatches,
  validatePartNames,
} from './pairs.js'
import {
  type TemplateNameLists,
  validateAdjacentValues,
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
  validatePrototypeNames,
  validateReservedNames,
  validateReservedPlacement,
  validateTemplateMatch,
} from './rules.js'
import type { UrlEncoding, UrlLenient, UrlMap, UrlRawValues, UrlValue, UrlValues } from './types.js'
import {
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
  openTailName,
  openTailSuffix,
  placeholderRegex,
  placeholderTextRegex,
  splitPath,
  toBareName,
  toPlaceholderNames,
  unmarkBraces,
} from './utils/placeholders.js'
import { writeBase } from './utils/queries.js'
import {
  isCasedSource,
  slashesRegex,
  toCaseFreeLiteralSource,
  toLengthGuard,
  toLiteralSource,
  toRunSource,
} from './utils/regexes.js'
import { type MapText, toAsciiLowerCaseText } from './utils/texts.js'
import type { TableUrl } from './utils/urls.js'
import { encodeSlot, isSameValue, toMapEntries, toMapItems, toValueText } from './utils/values.js'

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
export type Captured = {
  name: string
  part: TemplatePart
  isList: boolean
  // Where a check pattern reads it, the characters a value of its part holds, since a pattern can
  // take others, as a slash in a path segment or a dot in a host label.
  unitRegex?: RegExp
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
  // The pairs of each part made of them: the query, and a fragment the query-like fragment mark
  // reads as pairs.
  pairs: PartPairs<ParsedPairs>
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

export type FlagValueCheck = (
  name: string,
  value: string,
  values: Record<string, UrlValue>,
) => boolean

export type ListSplit = {
  list: string
  reserved: string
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
  // The matches of the pairs of a fragment read as pairs.
  fragmentPairs?: ReadMatches
}

// The values of a URL, the matches they were read from, and whether copies of a name matched only
// in another case, which the case mark made possible.
export type TemplateRead = {
  values: Record<string, UrlValue>
  matches: ReadMatches
  isCaseBlind: boolean
  // Whether a mark split the fragment pairs otherwise than as written.
  isMarked?: boolean
}

export type CopyRead = Pick<TemplateRead, 'isCaseBlind'>

// A decoded read, which a regex with the `i` flag matches, or first its twin without the flag.
export type ReadRegex = Pick<RegExp, 'exec'>

export type CompiledTemplate = {
  // The pairs of each part made of them, read, built and written as a pairs part is.
  pairs: PartPairs<CompiledPairs>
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
  read: (groups: Record<string, string> | undefined, tableUrl: TableUrl) => TemplateRead | undefined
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
  // The fragment of a URL with its `#`, as the marks read it.
  readMarkedHash: (tableUrl: TableUrl) => string
  // A value as a pretty build writes it in a part of the URL other than the host.
  encodeValue: (value: string, part: TextPart) => string
  // A value as a URL spells it, in the spelling a build writes.
  spellUrlText: (text: string, part: TextPart, encoding?: UrlEncoding) => string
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
  // The marks a table reads a query under, where a `;`, a `?` or a leading `amp;` written in a name
  // or a value would split its pair, the names whose copies read in any letter case, and the fixed
  // case mark a pair's name reads under.
  lenient?: Pick<UrlLenient, PairsMark | 'valueCase' | 'textCase'>
  // Whether the checks pass a value a flag's name holds, beside the values read so far.
  isFlagValueChecked?: FlagValueCheck
  // Whether the slash run mark covers the template, so a decoded read takes a run of slashes for
  // each slash of the path.
  isSlashRun?: boolean
}

// A host ends where a path, a query or a list starts, as `{host}{/base*}`.
const templateRegex =
  /^(?<scheme>https?|\{\w+\}):\/\/(?<host>(?:[^/?#{]|\{[^/{}]*\})+)(?<path>(?:\/|\{\/)[^?#]*)?(?<search>\?(?!\?)[^#]*)?$/i
// A reserved value, as `{+url}`.
const reservedRegex = /\{\+([\w-]+)\}/g
const listSplitRegex = /\{\/(?<list>[\w-]+)\*\}\/\{\+(?<reserved>[\w-]+)\}/
// The whole fragment as one value, which ends a template: `{#section}`.
const fragmentSuffixRegex = /\{#([\w-]+)\}$/
const lastSlashesRegex = /\/+$/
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
    ...Object.values(parsed.pairs).flatMap((pairs) => {
      return [...pairs.params.map((param) => param.value), ...pairs.nameFlags]
    }),
    ...splitPath(parsed.fragment ?? ''),
  ]
}

// The names a URL may leave out, in each part made of pairs.
export const toCarriedNames = (parsed: Pick<ParsedTemplate, 'pairs'>): Array<string> => {
  return Object.values(parsed.pairs).flatMap((pairs) => pairs.carriedNames)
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
  // A run in front of the ending is tried from its first slash alone.
  const runStart = isSlashRun && ending.startsWith('/') ? '(?<!/)' : ''

  return `(?=[^]*${runStart}${toRunSource(ending, toFixedSource, isSlashRun)}${trailingRun}$)`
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

  // The fixed text up to a segment of several values. A value whose pattern takes a slash can start
  // inside the run in front of it, so only the end of a run, under two lengths of a segment, is
  // given back a slash at a time. The slashes before that are taken a whole length at once.
  const toSegmentHead = (literal: string, maxLength: number): string => {
    if (!isSlashRun) {
      return toLiteral(literal)
    }

    const front = toLiteral(literal.replace(lastSlashesRegex, ''))

    return `${front}(?:/{${maxLength}})*(?!/{${2 * maxLength}})/+`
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

    const head = toSegmentHead(rest.slice(0, slash + 1), capture.segmentMaxLength)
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

// A template as its scheme, host, path, query parameters and fragment. Under the query-like
// fragment mark, a fragment of pairs is read as a query is.
export const parseTemplate = (template: string, isFragmentPairs = false): ParsedTemplate => {
  validateOldSpellings(template)
  validateBraces(template)
  validateExpressions(template)

  const [body, givenFragment] = cutFragment(template)
  const pairFragment = isFragmentPairs ? toPairFragment(givenFragment) : undefined

  // Optional names alone leave no text to check, as `{&a,b}`.
  validateFragment(template, body, pairFragment ? pairFragment.text || undefined : givenFragment)

  // The optional names close the template: `{?a,b}` where it has no query, `{&a,b}` behind one.
  const optional = optionalRegex.exec(body)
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
    ownText: `${scheme}${host}${search ?? ''}${pairFragment?.text ?? ''}`,
    reservedNames,
    besideNames: [...baseNames, ...splitNames],
  })

  const isOpen = givenPath.endsWith(openTailSuffix)
  const fragmentText = givenFragment ?? ''
  const fragmentReservedNames = [...fragmentText.matchAll(reservedRegex)].map(([, name]) => name)
  const fragment = pairFragment ? undefined : givenFragment?.replace(reservedRegex, '{$1}')
  const otherNames = {
    template,
    placeholderNames: toPlaceholderNames(`${base}${fragmentText}`).map(toBareName),
    reservedNames: [...reservedNames, ...fragmentReservedNames],
  }
  const query = queryPairs.parse({ template, text: search, optional, names: otherNames })
  const pairs: ParsedTemplate['pairs'] = pairFragment
    ? { query, fragment: fragmentPairs.parse({ template, ...pairFragment, names: otherNames }) }
    : { query }
  const names: TemplateNameLists = { ...otherNames, pairValueNames: toCarriedNames({ pairs }) }

  validatePartNames(template, pairs)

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
  const isClosed = Boolean(search) || optional !== null || givenFragment !== undefined
  const isRest = !isClosed && givenPath.endsWith(`{+${lastName}}`)
  const templateText = `${scheme}${host}${path}${search ?? ''}${fragment ?? pairFragment?.text ?? ''}`

  return {
    text: template,
    scheme,
    host,
    path,
    search,
    isOpen,
    jobs,
    names: toPlaceholderNames(templateText),
    reservedNames,
    restName: isRest ? lastName : undefined,
    listSplit,
    fragment,
    fragmentReservedNames,
    pairs,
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
  // A value is read whole, and a flag's name as a path segment is: a value stops at a slash.
  const toPairRegex = (text: string, part: TemplatePart, isName: boolean): ReadRegex => {
    const capture = isName ? pathCapture : queryCapture
    const isShared = countValues(text.split(placeholderRegex)) > 1
    const guard = isShared ? toLengthGuard(sharedPartMaxLength) : ''
    const toSource = (patterns: Record<string, string>, toFixedSource?: MapText): string => {
      const source = toRegexSource({
        text,
        wrapCapture: captureIn(part),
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

    return toReadRegex(caseBlindRegex, caseKeptRegex)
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

  const pairsOptions = {
    lenient,
    toRegex: toPairRegex,
    getCaptured,
    readGroups,
    isSameCopy,
    isFlagValueChecked,
  }
  const pairs = mapPartPairs(parsed.pairs, (parsedPairs, part) => {
    return pairsParts[part].compile({ parsed: parsedPairs, ...pairsOptions })
  })
  const partPairs: Partial<Record<TextPart, CompiledPairs>> = pairs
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

  const readFragment: CompiledTemplate['readFragment'] = (hash, known) => {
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

  const read: CompiledTemplate['read'] = (groups, tableUrl) => {
    const values: Record<string, UrlValue> = {}
    const partReads = mapPartPairs(pairs, (partPairs) => {
      const matches: Required<Pick<ReadMatches, 'params' | 'flags'>> = { params: {}, flags: [] }

      return { partPairs, matches }
    })
    const copyRead: CopyRead = { isCaseBlind: false }

    if (!readGroups(values, copyRead, groups)) {
      return
    }

    // A tail is read as a list: without its empty segments, and one with no segment left, as after
    // a doubled slash, is no value.
    if (isOpen && !values[openTailName]?.length) {
      delete values[openTailName]
    }

    const isRead = Object.values(partReads).every(({ partPairs, matches }) => {
      return partPairs.read({ tableUrl, values, matches, copyRead })
    })

    if (!isRead) {
      return
    }

    return {
      values,
      matches: toPartMatches(mapPartPairs(partReads, (partRead) => partRead.matches)),
      isCaseBlind: copyRead.isCaseBlind,
      // A rest value reads the query as the URL spells it, so a mark's read of it read nothing.
      isMarked:
        parsed.restName === undefined &&
        Object.values(pairs).some((partPairs) => partPairs.readUrl(tableUrl).isMarked),
    }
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
    for (const name of toCarriedNames(parsed)) {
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
    return partPairs[part]?.encodeValue(value) ?? spellValue(value, part)
  }
  const spellUrlText: CompiledTemplate['spellUrlText'] = (text, part, encoding) => {
    return partPairs[part]?.spellText(text, false, encoding) ?? spellUrlValue(text, part, encoding)
  }
  const fill: CompiledTemplate['fill'] = (values, encoding = 'pretty', rawValues = {}) => {
    const isStrict = encoding === 'strict'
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
    const filledPairs = mapPartPairs(pairs, (partPairs) => {
      return partPairs.fill(values, encoding, rawValues)
    })
    // A fragment the template writes as text is filled as text.
    const fillFragment = (): string => {
      if (pairs.fragment && filledPairs.fragment) {
        return pairs.fragment.write(filledPairs.fragment)
      }

      return givenFragment === undefined ? '' : `#${fillPlaceholders(givenFragment, 'fragment')}`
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
    const base = writeBase(`${filledScheme}://${filledHost}${filledPath}`, filledPairs.query)
    const url = `${base}${pairs.query.write(filledPairs.query)}${fillFragment()}`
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
    pairs,
    readPathSource,
    caseKeptPathSource,
    captureIn,
    getCaptured,
    read,
    getValues,
    fill,
    readFragment,
    readMarkedHash: (tableUrl) => readMarkedQuery(tableUrl, lenient).hash,
    encodeValue,
    spellUrlText,
  }
}
