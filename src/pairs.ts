import {
  decodeFormPart,
  decodePercent,
  isPlainObject,
  isPresent,
  isString,
  setKey,
  t,
} from 'trousse'
import locales from './locales.json' with { type: 'json' }
import type { TemplateNameLists } from './rules.js'
import type { RawParams } from './table/context.js'
import type { RawPartReads, WrittenPart } from './table/raw.js'
import type {
  Captured,
  CopyRead,
  FlagValueCheck,
  ParsedTemplate,
  ReadMatches,
  ReadRegex,
  TemplatePart,
} from './templates.js'
import type { UrlEncoding, UrlLenient, UrlMap, UrlRawValues, UrlValue } from './types.js'
import {
  escapeValue,
  type FixedSpelling,
  type SpelledPart,
  singleEscapeRegex,
  spellText,
  spellUrlValue,
  spellValue,
  spellWrittenValue,
  toDecodedText,
  toFoldedEscapes,
  toLowerCaseValue,
  toSpacedText,
  toUpperCaseEscapes,
} from './utils/escapes.js'
import { toWrittenLength } from './utils/paths.js'
import {
  mapTemplate,
  markEscapedBraces,
  toBareName,
  toPieces,
  toPlaceholderNames,
  unmarkBraces,
} from './utils/placeholders.js'
import {
  appendValue,
  cutHref,
  isEntityText,
  isNamed,
  isNameOf,
  type Pair,
  parseQuery,
  readAmpersandEntities,
  readFragmentEntities,
  toFlagNames,
  toPair,
  toSearchParams,
  toUrlQuery,
  type UrlQuery,
  writeQuery,
} from './utils/queries.js'
import type { MapText } from './utils/texts.js'
import { readQuery, type TableUrl } from './utils/urls.js'
import { encodeSlot, toMapEntries } from './utils/values.js'

// The marks that split the pairs of a part another way than at `&`.
export type PairsMark = 'ampersandEntity' | 'semicolonSeparator'

// The parts of a URL that can be made of pairs.
export type PairsPart = Extract<TemplatePart, 'query' | 'fragment'>

// A part of a URL made of `name=value` pairs: the part it is, the character it opens on, how a
// value decodes, the parts a value and a name are spelled as, the marks that split its pairs, and
// the option that keeps the pairs no template names.
export type PairsSettings = {
  part: PairsPart
  opener: '?' | '#'
  decoding: 'form' | 'percent'
  valuePart: SpelledPart
  namePart: SpelledPart
  marks: Array<PairsMark>
  keepOption: 'isQueryKept' | 'isFragmentKept'
}

// A parameter a template sets itself, as `alt=rss`, `id={id}` or the flag `rss`.
export type TemplateParam = {
  name: string
  value: string
  // The name and the value as the template writes them, their escapes kept.
  rawName: string
  rawValue: string
  isFlag: boolean
  isFilled: boolean
}

// A template's pairs read into their parts.
export type ParsedPairs = {
  // The part they sit in, and the pairs as written, without the names behind them.
  part: PairsPart
  text: string | undefined
  params: Array<TemplateParam>
  // The names a URL may carry, as `{?max-results,q}` or, behind pairs, `{&q}`.
  optionalNames: Array<string>
  // The names a pair is taken under: the template's own and its optional ones.
  takenNames: Array<string>
  // The flags whose name holds a value, as `article{id}` of `?article{id}`, decoded and as written.
  nameFlags: Array<string>
  writtenNameFlags: Array<string>
  // The names of the pairs as written, a flag whose name holds a value included.
  pairOrder: Array<string>
  // The pairs no other part of the template names, as `rest` of `{?rest*}`.
  passedName?: string
  // The names a URL may leave out: the optional ones, then the passed one.
  carriedNames: Array<string>
}

type ParseOptions = {
  template: string
  // The pairs as written, with the mark in front of them, and the names behind them.
  text: string | undefined
  optional: RegExpExecArray | null
  // The names the other parts of the template read.
  names: Omit<TemplateNameLists, 'pairValueNames'>
}

type CompiledParam = TemplateParam & {
  // The name as the template writes it, which a URL written as the template is spells the same way.
  writtenName: string
  // The pair as the template writes it: whole for a flag and a fixed value, `name=` where a value
  // fills it.
  pair: Pair
  // The pair a strict build writes for a fixed value.
  strictPair: Pair
  // The values the template takes, decoded.
  regex: ReadRegex
}

type CompiledNameFlag = {
  text: string
  // The name as the template writes it, its escapes kept, so a fixed escape never reads as a
  // placeholder.
  rawText: string
  // The names of URL pairs it takes, decoded.
  regex: ReadRegex
}

type CompileOptions = {
  parsed: ParsedPairs
  lenient: Pick<UrlLenient, PairsMark | 'textCase'>
  // The pattern of a value or of a flag's name, read decoded.
  toRegex: (text: string, part: TemplatePart, isName: boolean) => ReadRegex
  getCaptured: (group: string) => Captured
  // Whether the groups of a match give each name one value, set in the values.
  readGroups: (
    values: Record<string, UrlValue>,
    copyRead: CopyRead,
    groups?: Record<string, string>,
  ) => boolean
  isSameCopy: (name: string, copy: UrlValue, other: UrlValue, read: CopyRead) => boolean
  isFlagValueChecked: FlagValueCheck
}

type ReadOptions = {
  tableUrl: TableUrl
  values: Record<string, UrlValue>
  matches: Required<Pick<ReadMatches, 'params' | 'flags'>>
  copyRead: CopyRead
}

// The raw read of the pairs of a URL a decoded read took.
type RawReadOptions = RawPartReads & {
  pairs: Array<Pair>
  matches: ReadMatches
  values: Record<string, UrlValue>
  lowercaseNames: Array<string>
  rawParams: RawParams
  spelling: FixedSpelling
}

type RawWriteOptions = {
  fill: (text: string, part: TemplatePart, mapLiteral?: MapText) => string
  fillValue: (name: string, part: TemplatePart) => string
  rawParams: RawParams
  pairs: Array<Pair>
}

// A template's pairs of one part as a row reads, builds and writes them.
export type CompiledPairs = ParsedPairs &
  PartTexts & {
    ownNames: Array<string>
    // The parameters it sets to a fixed value, as `alt=rss`, and the ones it reads a value from, as
    // `id={id}`.
    fixedPairs: Array<[name: string, value: string]>
    valueNames: Array<string>
    // The values of the pairs of a URL, set beside the ones read elsewhere, or false where the URL
    // lacks a parameter the template sets.
    read: (options: ReadOptions) => boolean
    // The pairs of the part of a URL under the marks of the row.
    readUrl: (tableUrl: TableUrl) => UrlPairs
    // The pairs the values write, in the order the template writes them.
    fill: (
      values: Record<string, UrlValue>,
      encoding: UrlEncoding,
      rawValues: UrlRawValues,
    ) => Array<Pair>
    // The pairs in the order the template writes them, and every other pair behind them as given.
    orderPairs: (pairs: Array<Pair>, values: Record<string, UrlValue>) => Array<Pair>
    // The values the template reads from a pair it sets itself or a flag of it, or undefined where
    // the pair holds another value than the template takes, or spells or escapes the name otherwise.
    readOwnPair: (
      pair: Pair,
      values: Record<string, UrlValue>,
    ) => Array<[name: string, value: string]> | undefined
    // Whether a pair is one of the flags whose name holds a value.
    isFlagPair: (pair: Pair, values: Record<string, UrlValue>) => boolean
    // The pairs of a URL as the template writes them, their values set in the raw values, or
    // undefined where a pair is given twice or spelled otherwise.
    readRaw: (options: RawReadOptions) => Array<Pair> | undefined
    // The pairs a template writes from raw values, each value filled by the template.
    writeRaw: (options: RawWriteOptions) => Array<Pair>
    // A value as a pretty build writes it, and text and a pair as a URL spells them, in the spelling
    // a build writes.
    encodeValue: MapText
    spellText: (text: string, isName: boolean, encoding?: UrlEncoding) => string
    spellPair: (pair: Pair, encoding?: UrlEncoding) => Pair
  }

// How the pairs of a part are read from its text and written behind its opener.
export type PartTexts = {
  settings: PairsSettings
  // The pairs of the part's text, its opener dropped, with the names decoded as the part decodes
  // them.
  readText: (text: string) => Array<Pair>
  // The pairs behind the part's opener, and nothing for no pair.
  write: (pairs: Array<Pair>) => string
}

export type Pairs = PartTexts & {
  parse: (options: ParseOptions) => ParsedPairs
  compile: (options: CompileOptions) => CompiledPairs
  // The pairs of the part of a URL under the marks, and their names and values decoded.
  readUrl: (tableUrl: TableUrl, lenient: Pick<UrlLenient, PairsMark>) => UrlPairs
}

// The pairs of a part of a URL, and whether a mark split them otherwise than as written.
export type UrlPairs = Pick<UrlQuery, 'pairs' | 'searchParams'> & { isMarked?: boolean }

// Names a URL may carry, as `{?max-results,q}`, and behind fixed pairs `{&q}`. A name may hold a
// hyphen, as the platforms write them. The last may be passed pairs, as `{?page,rest*}`.
export const optionalRegex = /\{(?<operator>[?&])(?<names>[\w-]+(?:,[\w-]+)*\*?)\}$/

// The optional names of a fragment, as `{&end}`, and passed pairs, as `{&rest*}`.
const fragmentOptionalRegex = /\{&[\w-]+(?:,[\w-]+)*\*?\}$/
// A pair of a fragment, as `t={t}` or `muted=`, and a name with no `=`, as `muted`. A name holds no
// slash or `?`, so `/watch?v={id}` stays fixed text.
const fragmentPairRegex = /^[^=&{}#/?]+=(?:[^&{}#]|\{[\w-]+\})*$/
const bareNameRegex = /^[^=&{}#/?]+$/

const encodings: Array<UrlEncoding> = ['pretty', 'strict']

const throwInvalidTemplate = (template: string): never => {
  throw new Error(t(locales.errors.invalidTemplate, { template }))
}

// `{?a,b}` reads a template with no pairs, and `{&a,b}` one with pairs.
export const validateOptionalPlacement = (
  template: string,
  operator: string | undefined,
  text: string | undefined,
): void => {
  if (operator !== undefined && (operator === '?') === Boolean(text)) {
    throwInvalidTemplate(template)
  }
}

// A placeholder names a parameter only in a flag, as `?article{id}`, and never one with a value,
// as `?{name}=1`. A flag never writes one escaped, as `?%7Bname%7D`, which a value holds as fixed
// text. A list in a pair is built joined by commas and read back as one value.
export const validatePairPlaceholders = (
  template: string,
  nameFlags: Array<string>,
  valueEntries: Array<[string, string]>,
  text: string | undefined,
): void => {
  const countPlaceholders = (text: string): number => {
    return toPlaceholderNames(text).length
  }
  const decodedTexts = [...nameFlags, ...valueEntries.flat()]
  const decodedCount = decodedTexts.reduce((count, text) => count + countPlaceholders(text), 0)
  // An escaped brace in a name decodes to a placeholder the template does not write, as `%7Bid%7D`.
  const isEscapedPlaceholder = decodedCount !== countPlaceholders(text ?? '')

  const hasNamedValue = valueEntries.some(([name]) => name.includes('{'))

  if (isEscapedPlaceholder || hasNamedValue || text?.includes('{/')) {
    throwInvalidTemplate(template)
  }
}

// A name read from pairs and a placeholder of the same name would give one value two sources.
export const validatePairValueNames = (names: TemplateNameLists): void => {
  const otherNames = new Set([...names.placeholderNames, ...names.reservedNames])

  if (names.pairValueNames.some((name) => otherNames.has(name))) {
    throwInvalidTemplate(names.template)
  }
}

// A parameter the template names twice, as `types=page&types=post`, has no one value to read.
export const validateParamNames = (template: string, paramNames: Array<string>): void => {
  // Pair names match in any case, so `a` and `A` name one parameter.
  const names = paramNames.map((name) => name.toLowerCase())

  if (new Set(names).size !== names.length) {
    throwInvalidTemplate(template)
  }
}

// Behind another pair a name that starts with `amp;` is written `&amp;`, which a table under the
// mark reads as `&`.
// A name the query takes and the fragment may carry would read one value from either part, and so
// would passed pairs of one part beside any name of the other. A fragment may fix a pair the query
// may carry, as `{?end}#end=1`.
export const validatePartNames = (
  template: string,
  { query, fragment }: PartPairs<ParsedPairs>,
): void => {
  const queryPassed = query.passedName === undefined ? [] : [query.passedName]

  validateParamNames(template, [
    ...query.takenNames,
    ...queryPassed,
    ...(fragment?.carriedNames ?? []),
  ])
  validateParamNames(template, [...queryPassed, ...(fragment?.takenNames ?? [])])
}

export const validateEntityNames = (
  key: string,
  parsed: Pick<ParsedPairs, 'params' | 'nameFlags'>,
  isMarked: boolean,
): void => {
  if (!isMarked) {
    return
  }

  const names = [...parsed.params.map((param) => param.name), ...parsed.nameFlags]
  const name = names.find(isEntityText)

  if (name !== undefined) {
    throw new Error(t(locales.errors.ampersandEntityName, { key, name }))
  }
}

// A `;` the row writes in its own pairs is a separator to a table under the mark.
export const validateSemicolons = (
  key: string,
  parsed: Pick<ParsedPairs, 'part' | 'text'>,
  lenient: UrlLenient | undefined,
): void => {
  if (lenient?.semicolonSeparator === true && parsed.text?.includes(';')) {
    const part = locales.pairParts[parsed.part]

    throw new Error(t(locales.errors.semicolonInPairs, { key, part }))
  }
}

// A fragment the fragment pairs mark reads as pairs: its pairs and the optional names behind them.
export type PairFragment = {
  text: string
  optional: RegExpExecArray | null
}

// A fragment whose every part between `&` is a pair, an empty part left out, reads as pairs. A
// name with no `=` beside pairs, as `muted` of `t={t}&muted`, would read as fixed text, so it
// throws.
export const toPairFragment = (
  template: string,
  fragment: string | undefined,
): PairFragment | undefined => {
  if (fragment === undefined) {
    return
  }

  const optional = fragmentOptionalRegex.test(fragment) ? optionalRegex.exec(fragment) : null
  const text = fragment.slice(0, optional?.index)
  const parts = text.split('&').filter((part) => part)
  const isPair = (part: string): boolean => fragmentPairRegex.test(part)
  const pairCount = parts.filter(isPair).length

  // Optional names alone, as `{&a,b}`, are pairs too, built as `#a=1&b=2`.
  if (pairCount === 0) {
    if (!optional || text) {
      return
    }

    return { text, optional }
  }

  if (pairCount === parts.length) {
    return { text, optional }
  }

  if (parts.every((part) => isPair(part) || bareNameRegex.test(part))) {
    throwInvalidTemplate(template)
  }
}

// The values a template reads from its pairs of a part.
const toValueNames = (parsed: ParsedPairs | undefined): Array<string> => {
  if (!parsed) {
    return []
  }

  const texts = [...parsed.params.map((param) => param.value), ...parsed.nameFlags]

  return [...texts.flatMap(toPlaceholderNames), ...parsed.carriedNames].map(toBareName)
}

// A value an alias reads from its fragment pairs and the main template from its query by name, or
// the other way round, would move between the two parts in the main URL.
export const validatePairMoves = (
  key: string,
  templates: Array<Pick<ParsedTemplate, 'pairs'>>,
): void => {
  const [main, ...aliases] = templates
  // A value moves only from an alias into the main URL, so two aliases never move one.
  const moves = aliases.flatMap((alias) => [
    [main, alias],
    [alias, main],
  ])

  for (const [fragmentTemplate, queryTemplate] of moves) {
    // A name both templates read from one part stays in it, so it does not move.
    const queryNames = toValueNames(queryTemplate.pairs.query).filter((queryName) => {
      return (
        !toValueNames(queryTemplate.pairs.fragment).includes(queryName) &&
        !toValueNames(fragmentTemplate.pairs.query).includes(queryName)
      )
    })
    const name = toValueNames(fragmentTemplate.pairs.fragment).find((fragmentName) => {
      return queryNames.includes(fragmentName)
    })

    if (name !== undefined) {
      throw new Error(t(locales.errors.pairsMove, { key, name }))
    }
  }
}

const toDecode = (settings: PairsSettings): MapText => {
  return settings.decoding === 'form' ? decodeFormPart : decodePercent
}

const toPartTexts = (settings: PairsSettings): PartTexts => {
  return {
    settings,
    // The reader drops one leading `?`: the query's own opener, or behind `#` the `?` a lenient
    // read drops, so `??x=1` holds the pair `?x=1` as the query reads it.
    readText: (text) => {
      const isOpenerKept = settings.opener === '?' || !text.startsWith(settings.opener)

      return parseQuery(isOpenerKept ? text : text.slice(1), toDecode(settings))
    },
    write: (pairs) => writeQuery(pairs, settings.opener),
  }
}

// A part's text with `;` read as `&` under the semicolon mark, as some servers split pairs.
const readSemicolonText = (text: string, isMarkOn: boolean): string => {
  return isMarkOn ? text.replaceAll(';', '&') : text
}

// The query and the fragment as the server sees them under the marks: `&amp;` and its kin read as
// `&` across both, a `#` an entity holds included, and `;` as `&` between the query's pairs.
export const readMarkedQuery = (
  tableUrl: TableUrl,
  lenient: Pick<UrlLenient, PairsMark>,
): UrlQuery & { isMarked: boolean } => {
  const { search, hash } = cutHref(tableUrl.url)
  const written = `${search}${hash}`
  // The `#` of `&#038;` would start a fragment, so the entities are read before it is cut.
  const read = lenient.ampersandEntity === true ? readAmpersandEntities(written) : written
  const [entityQuery] = read.split('#', 1)
  const text = readSemicolonText(entityQuery, lenient.semicolonSeparator === true)

  if (read === written && text === entityQuery) {
    return { ...readQuery(tableUrl), isMarked: false }
  }

  return { ...toUrlQuery(parseQuery(text), read.slice(entityQuery.length)), isMarked: true }
}

// The pairs of a part under the marks. A fragment is split only for a template that reads it as
// pairs, with `&amp;` and `;` read as `&` under their marks and a leading `?` dropped. A lone name,
// as `#page`, is a pair with no value, as `?page` is.
const readUrlPairs = (
  settings: PairsSettings,
  tableUrl: TableUrl,
  lenient: Pick<UrlLenient, PairsMark>,
): UrlPairs => {
  const query = readMarkedQuery(tableUrl, lenient)

  if (settings.part === 'query') {
    return query
  }

  const isMarkOn = (mark: PairsMark): boolean => {
    return settings.marks.includes(mark) && lenient[mark] === true
  }
  const written = query.hash.slice(1)
  const entityRead = isMarkOn('ampersandEntity') ? readFragmentEntities(written) : written
  const text = readSemicolonText(entityRead, isMarkOn('semicolonSeparator'))
  const pairs = parseQuery(text, toDecode(settings))

  return {
    pairs,
    searchParams: toSearchParams(pairs, toDecode(settings)),
    isMarked: query.isMarked || text !== written || text.startsWith('?'),
  }
}

const parsePairs = (
  settings: PairsSettings,
  { template, text, optional, names }: ParseOptions,
): ParsedPairs => {
  const decode = toDecode(settings)

  // A fragment has no `?` to open it, so its optional names are always `{&…}`.
  if (settings.part === 'query') {
    validateOptionalPlacement(template, optional?.groups?.operator, text)
  }

  const optionalNames = optional?.groups?.names.split(',') ?? []
  const passedName = optionalNames.at(-1)?.endsWith('*')
    ? optionalNames.pop()?.slice(0, -1)
    : undefined
  const pairs = parseQuery(text ?? '').filter((pair) => pair.text)
  // An escaped brace is fixed text in a name as in a value, so no placeholder is read in it.
  const entries = pairs.map((pair): [string, string] => {
    return [decode(markEscapedBraces(pair.rawName)), decode(markEscapedBraces(pair.rawValue ?? ''))]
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

  validatePairPlaceholders(template, nameFlags, valueEntries, text)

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
  const carriedNames = paramNames.slice(params.length)

  validatePairValueNames({ ...names, pairValueNames: carriedNames })
  validateParamNames(template, paramNames)

  return {
    part: settings.part,
    text,
    params,
    optionalNames,
    takenNames: [...params.map((param) => param.name), ...optionalNames],
    nameFlags,
    writtenNameFlags,
    pairOrder: entries.map(([name]) => (nameFlags.includes(name) ? name : unmarkBraces(name))),
    passedName,
    carriedNames,
  }
}

const compilePairs = (settings: PairsSettings, options: CompileOptions): CompiledPairs => {
  const { part, valuePart, namePart } = settings
  const { parsed, lenient, toRegex, getCaptured, readGroups, isSameCopy } = options
  const decode = toDecode(settings)
  const toPartPair = (text: string): Pair => toPair(text, decode)
  const { takenNames, optionalNames, passedName } = parsed
  const isMarked = (mark: PairsMark): boolean => {
    return settings.marks.includes(mark) && lenient[mark] === true
  }
  // A `;` would split a pair under the semicolon separator mark.
  const toPartText: MapText = (text) => {
    return isMarked('semicolonSeparator') ? text.replaceAll(';', '%3B') : text
  }
  // Decoded text as a pattern's literal, and a value and fixed text as a build writes them. A `+`
  // a fragment value holds is a plus, written raw.
  const encodeText: MapText = (text) => {
    const plain = unmarkBraces(text)
    const pieces = settings.decoding === 'form' ? [plain] : plain.split('+')

    return toPartText(pieces.map((piece) => escapeValue(piece, valuePart)).join('+'))
  }
  // A value and a pair as a URL spells them, written by the rules a build writes them by.
  const spellUrlText: CompiledPairs['spellText'] = (text, isName, encoding) => {
    return toPartText(spellUrlValue(text, isName ? namePart : valuePart, encoding))
  }
  // Fixed text is spelled alike on every build, so it is spelled once per part and encoding.
  const spelledFixedTexts = new Map<string, string>()
  const spellFixedText = (text: string, textPart: SpelledPart, encoding: UrlEncoding): string => {
    const key = `${textPart} ${encoding} ${text}`
    let spelled = spelledFixedTexts.get(key)

    if (spelled === undefined) {
      spelled = toPartText(spellText(text, textPart, encoding))
      spelledFixedTexts.set(key, spelled)
    }

    return spelled
  }
  const encodeFixedText: MapText = (text) => toPartText(spellText(text, valuePart))
  const encodeFixedName: MapText = (text) => toPartText(spellText(text, namePart))
  // A pair that opens with `amp;` or `%23038;` reads as one behind `&amp;` under the entity mark.
  const toWrittenPair = (text: string): Pair => {
    if (isMarked('ampersandEntity') && isEntityText(text)) {
      return toPartPair(text.replace(';', '%3B'))
    }

    return toPartPair(text)
  }
  const spellPair: CompiledPairs['spellPair'] = (pair, encoding) => {
    const name = spellUrlText(pair.rawName, true, encoding)

    if (pair.rawValue === undefined) {
      return toWrittenPair(name)
    }

    return toWrittenPair(`${name}=${spellUrlText(pair.rawValue, false, encoding)}`)
  }
  const params = parsed.params.map((param): CompiledParam => {
    const writtenName = encodeFixedName(param.rawName)
    const toOwnPair = (name: string, text: string): Pair => {
      return toPartPair(param.isFlag ? name : `${name}=${param.isFilled ? '' : text}`)
    }

    return {
      ...param,
      writtenName,
      pair: toOwnPair(writtenName, encodeFixedText(param.rawValue)),
      strictPair: toOwnPair(
        toPartText(spellText(param.rawName, namePart, 'strict')),
        toPartText(spellText(param.rawValue, valuePart, 'strict')),
      ),
      regex: toRegex(param.value, part, false),
    }
  })
  // A flag's name is read as a path segment is: a value stops at a slash.
  const nameFlags = parsed.nameFlags.map((text, index): CompiledNameFlag => {
    return {
      text,
      rawText: parsed.writtenNameFlags[index],
      regex: toRegex(text, part, true),
    }
  })
  // A value as the template writes it, and as a loose read takes it.
  const valuePieces = Object.fromEntries(
    params.map((param) => [
      param.name,
      {
        written: toPieces(param.rawValue, encodeFixedText),
        loose: toPieces(param.value, encodeText),
      },
    ]),
  )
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
      return options.isFlagValueChecked(getCaptured(group).name, value, values)
    })

    if (isChecked) {
      return match
    }
  }
  // The match of the first flag that takes a pair with no value under the name: its pattern
  // takes the name, no other part of the template names it, and the checks pass the values it
  // holds.
  const readFlagName = (
    name: string,
    values: Record<string, UrlValue>,
  ): RegExpExecArray | undefined => {
    for (const flag of nameFlags) {
      const match = matchFlagName(flag, name, values)

      if (match) {
        return match
      }
    }
  }
  // The index each flag takes among the names of the pairs with no value, undefined for a pair
  // with one: the first name no earlier flag took that the flag takes as `readFlagName` does,
  // else the first its pattern takes, which the checks then refuse, or -1.
  const claimFlags = (
    flagNames: Array<string | undefined>,
    values: Record<string, UrlValue>,
  ): Array<number> => {
    const indexes: Array<number> = []

    for (const flag of nameFlags) {
      const findFree = (match: (name: string) => RegExpExecArray | undefined): number => {
        return flagNames.findIndex((name, nameIndex) => {
          return name !== undefined && !indexes.includes(nameIndex) && match(name) !== undefined
        })
      }
      const checkedIndex = findFree((name) => matchFlagName(flag, name, values))
      // A row whose checks refuse every pair the pattern takes refuses the URL, which then
      // passes to no row of another shape.
      const index =
        checkedIndex === -1 ? findFree((name) => matchFlagPattern(flag, name)) : checkedIndex

      indexes.push(index)
    }

    return indexes
  }
  // A pair's place is the first part of the pairs that takes it: a fixed pair or the flag that
  // took it, then an optional name.
  const namedParts = [
    ...parsed.pairOrder.map((name) => (parsed.nameFlags.includes(name) ? undefined : name)),
    ...optionalNames,
  ]
  const flagPlaces = [...namedParts.keys()].filter((place) => namedParts[place] === undefined)
  const orderPairs: CompiledPairs['orderPairs'] = (pairs, values) => {
    const flagIndexes = claimFlags(toFlagNames(pairs), values)
    const toPlace = (pair: Pair, index: number): number => {
      const flagIndex = flagIndexes.indexOf(index)
      const place =
        flagIndex === -1
          ? namedParts.findIndex((name) => name !== undefined && isNamed(pair, name))
          : flagPlaces[flagIndex]

      return place === -1 ? namedParts.length : place
    }
    const places = pairs.map(toPlace)

    return [...pairs.keys()]
      .sort((left, right) => places[left] - places[right])
      .map((index) => pairs[index])
  }

  // The pairs no other part of the template takes, a name given twice as a list of its values.
  const readPassed = (searchParams: URLSearchParams, values: Record<string, UrlValue>): UrlMap => {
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

  const lowercaseTakenNames = new Set(takenNames.map((name) => name.toLowerCase()))

  // The values the URL gives each name the template takes, by the name in lowercase, read in
  // one pass over the pairs.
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

  const read: CompiledPairs['read'] = ({ tableUrl, values, matches, copyRead }) => {
    const getSearchParams = () => readUrlPairs(settings, tableUrl, lenient).searchParams
    const takenValues =
      takenNames.length > 0 ? readTakenValues(getSearchParams()) : new Map<string, Array<string>>()
    const getTakenValues = (name: string): Array<string> => {
      return takenValues.get(name.toLowerCase()) ?? []
    }

    if (!takenNames.every((name) => hasOneValue(getTakenValues(name), name, copyRead))) {
      return false
    }

    // A value keeps its spaces, as a path and a fragment do, so it reads back as built.
    for (const { name, isFlag, regex } of params) {
      // An empty value is no value, unless the name is a flag.
      const value = isFlag ? getTakenValues(name)[0] : getTakenValues(name).find((text) => text)

      if (value === undefined) {
        return false
      }

      const pairMatch = regex.exec(value)

      if (!pairMatch || !readGroups(values, copyRead, pairMatch.groups)) {
        return false
      }

      setKey(matches.params, name, pairMatch)
    }

    // A template with no flag takes no pair as one, so its pairs are left unread for flags.
    const flagNames =
      nameFlags.length > 0
        ? [...getSearchParams()].map(([name, value]) => (value ? undefined : name))
        : []
    const flagIndexes = claimFlags(flagNames, values)

    for (const [flagIndex, { regex }] of nameFlags.entries()) {
      const flagName = flagNames[flagIndexes[flagIndex]]
      const flagMatch = flagName === undefined ? undefined : regex.exec(flagName)

      if (!flagMatch || !readGroups(values, copyRead, flagMatch.groups)) {
        return false
      }

      matches.flags.push(flagMatch)
    }

    // A flag given twice has one value, as a name is, so a copy under another value reads
    // nothing.
    const hasOtherFlagValue = flagNames.some((name, index) => {
      if (name === undefined || flagIndexes.includes(index)) {
        return false
      }

      const flagMatches = nameFlags
        .map((flag) => matchFlagName(flag, name, values))
        .filter(isPresent)

      return (
        flagMatches.length > 0 &&
        !flagMatches.some((match) => readGroups({ ...values }, copyRead, match.groups))
      )
    })

    if (hasOtherFlagValue) {
      return false
    }

    // An optional name written with no value, as `?x` or `?x=`, is an empty value, which a
    // build writes as `x=`, as RFC 6570 writes it.
    for (const name of optionalNames) {
      const [value] = getTakenValues(name)

      if (value !== undefined) {
        setKey(values, name, value)
      }
    }

    if (passedName !== undefined) {
      const passed = readPassed(getSearchParams(), values)

      if (Object.keys(passed).length > 0) {
        setKey(values, passedName, passed)
      }
    }

    return true
  }

  const fill: CompiledPairs['fill'] = (values, encoding, rawValues) => {
    const isStrict = encoding === 'strict'
    const encodeItem: MapText = (value) => toPartText(spellValue(value, valuePart, encoding))
    const encodeName: MapText = (value) => toPartText(spellValue(value, namePart, encoding))
    // A value as its raw value writes it, where that raw value decodes to the value.
    const encodeItemOf = (name: string): MapText => {
      const rawValue = rawValues[toBareName(name)]
      const rawText = isString(rawValue) ? rawValue : undefined

      return (value) => toPartText(spellWrittenValue(value, valuePart, encoding, rawText))
    }
    // A value or flag name filled: each value in its slot, and the fixed text around it.
    const fillPairText = (
      text: string,
      encodeItemOfName: (name: string) => MapText,
      encodeFixed: MapText,
    ): string => {
      return mapTemplate(
        text,
        (name) => encodeSlot(values[name], encodeItemOfName(name)),
        encodeFixed,
      )
    }
    const pairs: Array<Pair> = []

    for (const own of params) {
      const ownPair = isStrict ? own.strictPair : own.pair

      if (!own.isFilled) {
        pairs.push(ownPair)

        continue
      }

      const encodeFixed: MapText = (fixed) => spellFixedText(fixed, valuePart, encoding)
      const text = fillPairText(own.rawValue, encodeItemOf, encodeFixed)

      pairs.push(appendValue(ownPair, text))
    }

    for (const flag of nameFlags) {
      const encodeFixed: MapText = (fixed) => spellFixedText(fixed, namePart, encoding)

      pairs.push(toWrittenPair(fillPairText(flag.rawText, () => encodeName, encodeFixed)))
    }

    for (const name of optionalNames) {
      const value = values[name]

      if (value === undefined) {
        continue
      }

      const writtenName = encodeName(name)
      const writtenValue = encodeSlot(value, encodeItemOf(name))

      pairs.push(toPartPair(`${writtenName}=${writtenValue}`))
    }

    // A passed map is a pair per name and item, and a list or a string pairs under its own name.
    const passedKey = passedName ?? ''
    const passed = values[passedKey]

    if (passed !== undefined) {
      const map = isPlainObject(passed) ? passed : { [passedKey]: passed }

      for (const [name, item] of toMapEntries(map)) {
        const writtenName = encodeName(name)
        const writtenValue = encodeItem(item)

        pairs.push(toWrittenPair(`${writtenName}=${writtenValue}`))
      }
    }

    return orderPairs(pairs, values)
  }

  const readOwnPair: CompiledPairs['readOwnPair'] = (pair, known) => {
    const param = params.find((own) => isNamed(pair, own.name))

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
    if (param && lenient.textCase !== true && pair.name !== param.name) {
      return
    }

    const flagMatch = pair.rawValue ? undefined : readFlagName(pair.name, known)
    const match = param ? param.regex.exec(decode(pair.rawValue ?? '')) : flagMatch

    if (!match) {
      return
    }

    const ownValues: Array<[name: string, value: string]> = []

    for (const [group, value] of Object.entries(match.groups ?? {})) {
      ownValues.push([getCaptured(group).name, value])
    }

    return ownValues
  }

  const isFlagPair: CompiledPairs['isFlagPair'] = (pair, values) => {
    return !pair.rawValue && readFlagName(pair.name, values) !== undefined
  }

  const readRaw: CompiledPairs['readRaw'] = (options) => {
    const { pairs: givenPairs, matches, values, lowercaseNames, rawParams, spelling } = options
    const { readWrittenPart, respellValues, readRawGroups } = options
    const { isCaseFree, isLoose, isFlagFolded = false } = spelling
    // A `+` in a form value is a space, as the decoded read takes it.
    const pairs =
      isLoose && settings.decoding === 'form'
        ? givenPairs.map((pair) => {
            if (!pair.rawValue?.includes('+')) {
              return pair
            }

            return toPartPair(`${pair.rawName}=${toSpacedText(pair.rawValue)}`)
          })
        : givenPairs
    // A name and fixed text with each escaped letter past ASCII as the `i` flag folds it.
    const toFolded: MapText = (text) => (isFlagFolded ? toFoldedEscapes(text) : text)
    const toWrittenPart = (text: string): Omit<WrittenPart, 'match' | 'pieces'> => {
      return {
        part,
        text,
        start: 0,
        end: text.length,
        toOffset: (offset) => toWrittenLength(text, offset, decode),
        spelling: { ...spelling, isRun: false, isSlashEscapable: true },
      }
    }
    const respelledPairs = [...pairs]
    // A parameter given twice or in another spelling than the row's, as another case, is read
    // differently from server to server. `id%FF` and `id%EF%BF%BD` are one name to a server that
    // reads an escape no UTF-8 holds as U+FFFD.
    const decodedNames = pairs.map((pair) => toDecodedText(pair.name))
    const isGivenOnce = (name: string, spellings: Array<string>): boolean => {
      const decodedName = toDecodedText(name)
      const named = pairs.filter((_, index) => isNameOf(decodedNames[index], decodedName))

      const isSpelled = (pair: Pair): boolean => {
        const rawName = toFolded(toUpperCaseEscapes(pair.rawName))
        const folded = spellings.map(toFolded)

        return isCaseFree ? isNameOf(rawName, folded) : folded.includes(rawName)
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
        respelledPairs[index] = toPartPair(`${rawName}=${value}`)
      }

      return value
    }

    for (const name of optionalNames) {
      const index = pairs.findIndex((given) => isNamed(given, name))

      if (!isGivenOnce(name, [name])) {
        return
      }

      if (index === -1 || values[name] === undefined) {
        continue
      }

      const value = lowercaseNames.includes(name)
        ? lowercasePair(index)
        : (pairs[index].rawValue ?? '')

      setKey(rawParams, name, { value, part })
    }

    for (const param of params) {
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

          respelledPairs[index] = toPartPair(rawName)
        }

        continue
      }

      const decodedMatch = matches.params?.[param.name]
      const pieces = valuePieces[param.name]
      // The decoded read took this pair, so it has a value and a match. The check narrows the
      // type.
      const valueMatch =
        rawValue === undefined || !decodedMatch
          ? undefined
          : readWrittenPart({
              ...toWrittenPart(rawValue),
              match: decodedMatch,
              pieces: isLoose ? pieces.loose : pieces.written,
            })

      if (!valueMatch) {
        return
      }

      const respelledValue = respellValues(valueMatch, lowercaseNames)

      if (!readRawGroups(rawParams, respelledValue.groups)) {
        return
      }

      if (respelledValue.text !== rawValue) {
        respelledPairs[index] = toPartPair(`${rawName}=${respelledValue.text}`)
      }
    }

    const flagNames = toFlagNames(pairs)
    // The decoded read decides which pair each flag takes, and the pair has to be written as the
    // template writes the flag.
    const flagIndexes = claimFlags(flagNames, values)

    for (const [flagIndex, flag] of nameFlags.entries()) {
      const index = flagIndexes[flagIndex]
      const decodedMatch = matches.flags?.[flagIndex]
      // The name is compared whole below, so its fixed text needs no comparison of its own. The
      // decoded read claimed a pair and a match for each flag, so the check narrows the type.
      const flagMatch =
        index === -1 || !decodedMatch
          ? undefined
          : readWrittenPart({ ...toWrittenPart(pairs[index].rawName), match: decodedMatch })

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
        const spell: MapText = (text) => spellUrlText(text, true, encoding)
        const nameValues: Record<string, string> = {}

        for (const [group, text] of groups) {
          setKey(nameValues, getCaptured(group).name, spell(text))
        }

        return mapTemplate(
          flag.rawText,
          (name) => nameValues[toBareName(name)] ?? '',
          isFixedAsWritten ? (fixed) => fixed : spell,
        )
      }
      const toCompared = (text: string): string => {
        const upper = toFolded(toUpperCaseEscapes(text))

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
        encodeFixedName,
      )

      respelledPairs[index] = toPartPair(builtName)
    }

    // A flag given twice, as `?article12&%61rticle12`, is read differently from server to server,
    // but a loose read takes a copy spelled as the flag it read, as a parameter's.
    const claimedNames = flagIndexes.map((index) => pairs[index]?.rawName)
    const hasFlagCopy = flagNames.some((name, index) => {
      return (
        name !== undefined &&
        !flagIndexes.includes(index) &&
        readFlagName(name, values) !== undefined &&
        !(isLoose && claimedNames.includes(pairs[index].rawName))
      )
    })

    if (hasFlagCopy) {
      return
    }

    // A passed name takes every pair no other part of the template names.
    if (passedName !== undefined && lowercaseNames.includes(passedName)) {
      for (const [index, pair] of pairs.entries()) {
        if (!flagIndexes.includes(index) && !isNamed(pair, takenNames)) {
          lowercasePair(index)
        }
      }
    }

    return respelledPairs
  }

  const writeRaw: CompiledPairs['writeRaw'] = ({ fill, fillValue, rawParams, pairs: rawPairs }) => {
    const pairs = params.map((own) => {
      if (!own.isFilled) {
        return own.pair
      }

      return appendValue(own.pair, fill(own.rawValue, part, encodeFixedText))
    })

    for (const { rawText } of nameFlags) {
      pairs.push(toWrittenPair(fill(rawText, part, encodeFixedName)))
    }

    for (const name of optionalNames) {
      if (!rawParams[name]) {
        continue
      }

      const value = fillValue(name, part)
      // A name the URL gives with no `=` is written with none.
      const isBare =
        !value && rawPairs.some((pair) => pair.name === name && pair.rawValue === undefined)

      pairs.push(toPartPair(isBare ? name : `${name}=${value}`))
    }

    return pairs
  }

  return {
    ...parsed,
    ...toPartTexts(settings),
    ownNames: parsed.params.map((param) => param.name),
    fixedPairs: parsed.params
      .filter((param) => !param.value.includes('{'))
      .map((param) => [param.name, unmarkBraces(param.value)]),
    valueNames: parsed.params
      .filter((param) => param.value.includes('{'))
      .map((param) => param.name),
    read,
    readUrl: (tableUrl) => readUrlPairs(settings, tableUrl, lenient),
    fill,
    orderPairs,
    readOwnPair,
    isFlagPair,
    readRaw,
    writeRaw,
    encodeValue: (value) => toPartText(spellValue(value, valuePart)),
    spellText: spellUrlText,
    spellPair,
  }
}

export const createPairs = (settings: PairsSettings): Pairs => {
  return {
    ...toPartTexts(settings),
    parse: (options) => parsePairs(settings, options),
    compile: (options) => compilePairs(settings, options),
    readUrl: (tableUrl, lenient) => readUrlPairs(settings, tableUrl, lenient),
  }
}

// The query: pairs whose values decode as form data, under both marks that split them.
export const queryPairs: Pairs = createPairs({
  part: 'query',
  opener: '?',
  decoding: 'form',
  valuePart: 'query',
  namePart: 'queryName',
  marks: ['ampersandEntity', 'semicolonSeparator'],
  keepOption: 'isQueryKept',
})

// A fragment under the fragment pairs mark: pairs whose values decode as fragment values, so a
// `+` is a plus, under the marks that split a query, which split it too.
export const fragmentPairs: Pairs = createPairs({
  part: 'fragment',
  opener: '#',
  decoding: 'percent',
  valuePart: 'fragmentPair',
  namePart: 'fragmentPairName',
  marks: ['ampersandEntity', 'semicolonSeparator'],
  keepOption: 'isFragmentKept',
})

export const pairsParts: Record<PairsPart, Pairs> = { query: queryPairs, fragment: fragmentPairs }

export const pairsPartNames: Array<PairsPart> = ['query', 'fragment']

// A value for each part.
export const mapPairsParts = <Value>(
  toValue: (part: PairsPart) => Value,
): Record<PairsPart, Value> => {
  return { query: toValue('query'), fragment: toValue('fragment') }
}

// The pairs of a template by part: a query always, and a fragment where it reads one as pairs.
export type PartPairs<Value> = { query: Value; fragment?: Value }

export const mapPartPairs = <From, To>(
  pairs: PartPairs<From>,
  toValue: (from: From, part: PairsPart) => To,
): PartPairs<To> => {
  const query = toValue(pairs.query, 'query')

  return pairs.fragment === undefined
    ? { query }
    : { query, fragment: toValue(pairs.fragment, 'fragment') }
}

// The pairs of every part, or undefined where a part has none.
export const toDefinedPairs = <Value>(
  pairs: PartPairs<Value | undefined>,
): PartPairs<Value> | undefined => {
  const { query, fragment } = pairs

  if (query === undefined || ('fragment' in pairs && fragment === undefined)) {
    return
  }

  return fragment === undefined ? { query } : { query, fragment }
}

// The query and the fragment of a URL, each with its opener.
type UrlTexts = { search: string; hash: string }

// The text of each part of a URL, with its opener.
export const readPartTexts = (texts: UrlTexts): Record<PairsPart, string> => {
  return { query: texts.search, fragment: texts.hash }
}

// The matches of a part's pairs in a template's matches, where the query's sit at the top.
export const readPartMatches = (matches: ReadMatches, part: PairsPart): ReadMatches => {
  return part === 'query' ? matches : (matches.fragmentPairs ?? {})
}

export const toPartMatches = (matches: PartPairs<ReadMatches>): ReadMatches => {
  return matches.fragment ? { ...matches.query, fragmentPairs: matches.fragment } : matches.query
}
