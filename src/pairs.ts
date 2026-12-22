import {
  decodeFormPart,
  decodePercent,
  isAnyOf,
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
  placeholderRegex,
  toBareName,
  toPieces,
  toPlaceholderNames,
  unmarkBraces,
} from './utils/placeholders.js'
import {
  appendValue,
  isEntityText,
  isNamed,
  isNameOf,
  type Pair,
  parseQuery,
  toFlagNames,
  toPair,
} from './utils/queries.js'
import type { MapText } from './utils/texts.js'
import { readQuery, type TableUrl, toShapePlaceholder } from './utils/urls.js'
import { encodeSlot, toMapEntries } from './utils/values.js'

// The pairs of a part of a URL, and their names and values decoded.
export type UrlPairs = {
  pairs: Array<Pair>
  searchParams: URLSearchParams
}

// The marks that split the pairs of a part another way than at `&`.
export type PairsMark = 'ampersandEntity' | 'semicolonSeparator'

// A part of a URL made of `name=value` pairs: the part it is, how a value decodes, the parts a
// value and a name are spelled as, and the marks that split its pairs.
export type PairsSettings = {
  part: TemplatePart
  decoding: 'form' | 'percent'
  valuePart: SpelledPart
  namePart: SpelledPart
  marks: Array<PairsMark>
  // The pairs as written split into pairs, and the pairs of a URL, parsed once.
  split: (text: string) => Array<Pair>
  readUrl: (tableUrl: TableUrl) => UrlPairs
}

// A row template's pairs of one part: the names it sets, takes and may leave out, its fixed
// pairs, and the reads and spelling of a pair.
export type PairsTemplate = {
  ownNames: Array<string>
  optionalNames: Array<string>
  takenNames: Array<string>
  passedName?: string
  carriedNames: Array<string>
  // The parameters it sets to a fixed value, as `alt=rss`, and the ones it reads a value from,
  // as `id={id}`.
  fixedPairs: Array<[name: string, value: string]>
  valueNames: Array<string>
  // The values it reads from a pair it sets itself or a flag of it, or undefined where the pair
  // holds another value than the template takes, or spells or escapes the name otherwise.
  readOwnPair: (
    pair: Pair,
    values: Record<string, UrlValue>,
  ) => Array<[name: string, value: string]> | undefined
  // Whether a pair is one of the flags whose name holds a value.
  isFlagPair: (pair: Pair, values: Record<string, UrlValue>) => boolean
  // A pair as a URL spells it, in the spelling a build of the row writes.
  spellPair: (pair: Pair, encoding?: UrlEncoding) => Pair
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

// The names a URL may carry, as `{?max-results,q}` or, behind pairs, `{&q}`, as the template
// writes them.
export type OptionalPairs = {
  text: string
  operator: string
  names: Array<string>
}

// A template's pairs read into their parts.
export type ParsedPairs = {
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
  // The pairs as written, with the mark in front of them.
  text: string | undefined
  optional: OptionalPairs | undefined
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
  lenient: Pick<UrlLenient, PairsMark>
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
  getSearchParams: () => URLSearchParams
  values: Record<string, UrlValue>
  matches: Required<Pick<ReadMatches, 'params' | 'flags'>>
  copyRead: CopyRead
}

// The raw read of the pairs of a URL a decoded read took.
type RawReadOptions = {
  pairs: Array<Pair>
  matches: ReadMatches
  values: Record<string, UrlValue>
  lowercaseNames: Array<string>
  rawParams: RawParams
  spelling: FixedSpelling
  reads: RawPartReads
}

// The pairs of a URL a template writes from raw values, each value filled by the template.
type RawWriteOptions = {
  fill: (text: string, part: TemplatePart, mapLiteral?: MapText) => string
  fillValue: (name: string, part: TemplatePart) => string
  rawParams: RawParams
  pairs: Array<Pair>
}

export type CompiledPairs = {
  part: TemplatePart
  readUrl: PairsSettings['readUrl']
  // The values of the pairs of a URL, set beside the ones read elsewhere, or false where the URL
  // lacks a parameter the template sets.
  read: (options: ReadOptions) => boolean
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
    isCaseFree: boolean,
  ) => Array<[name: string, value: string]> | undefined
  // Whether a pair is one of the flags whose name holds a value.
  isFlagPair: (pair: Pair, values: Record<string, UrlValue>) => boolean
  // The pairs of a URL as the template writes them, their values set in the raw values, or
  // undefined where a pair is given twice or spelled otherwise.
  readRaw: (options: RawReadOptions) => Array<Pair> | undefined
  writeRaw: (options: RawWriteOptions) => Array<Pair>
  // The passed map as the URL spells its items.
  readRawPassed: (
    pairs: Array<Pair>,
    values: Record<string, UrlValue>,
  ) => [name: string, map: UrlMap] | undefined
  // The values a flag's name holds, which are spelled as a name.
  nameValueNames: Array<string>
  // A value as a pretty build writes it, and text as a URL spells it, in the spelling a build
  // writes.
  encodeValue: MapText
  spellText: (text: string, isName: boolean, encoding?: UrlEncoding) => string
  spellPair: (pair: Pair, encoding?: UrlEncoding) => Pair
}

export type Pairs = {
  settings: PairsSettings
  // A template body without its optional names, which close it, and the names.
  cutOptional: (body: string) => [base: string, optional?: OptionalPairs]
  parse: (options: ParseOptions) => ParsedPairs
  compile: (options: CompileOptions) => CompiledPairs
}

type KeptPairsOptions = {
  pairs: Array<Pair>
  template: PairsTemplate
  main: PairsTemplate
  // Every value the main URL writes, which takes a value the template reads under an optional
  // name.
  mainCheckNames: Array<string>
  values: Record<string, UrlValue>
  isOtherKept: boolean | undefined
}

type OtherMainPairOptions = {
  pairs: Array<Pair>
  template: PairsTemplate
  main: PairsTemplate
  values: Record<string, UrlValue>
  isSameRead: (name: string, value: UrlValue | undefined) => boolean
}

type UnlistedPairOptions = {
  searchParams: URLSearchParams
  selectorNames: Array<string>
  openNames: Array<string>
  fixedPairs: Array<[name: string, value: string]>
  isCaseFree: boolean
}

// Names a URL may carry, as `{?max-results,q}`, and behind fixed pairs `{&q}`. A name may hold a
// hyphen, as the platforms write them. The last may be passed pairs, as `{?page,rest*}`.
const optionalRegex = /\{(?<operator>[?&])(?<names>[\w-]+(?:,[\w-]+)*\*?)\}$/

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
  text: string | undefined,
  lenient: UrlLenient | undefined,
): void => {
  if (lenient?.semicolonSeparator === true && text?.includes(';')) {
    throw new Error(t(locales.errors.semicolonInPairs, { key }))
  }
}

// The parts of the pairs a value stops at: each value and each flag's name.
export const toPairParts = (parsed: Pick<ParsedPairs, 'params' | 'nameFlags'>): Array<string> => {
  return [...parsed.params.map((param) => param.value), ...parsed.nameFlags]
}

// The names the template sets to a fixed value, as `alt=rss`.
export const toFixedPairs = (
  parsed: Pick<ParsedPairs, 'params'>,
): Array<[name: string, value: string]> => {
  return parsed.params
    .filter((param) => !param.value.includes('{'))
    .map((param) => [param.name, unmarkBraces(param.value)])
}

// The names the template reads a value from, as `id` of `id={id}`.
export const toValuePairNames = (parsed: Pick<ParsedPairs, 'params'>): Array<string> => {
  return parsed.params.filter((param) => param.value.includes('{')).map((param) => param.name)
}

// The names of the pairs and the flags with each value left out, in lowercase and sorted, so two
// templates that differ only in their values share them.
export const toPairsShape = (parsed: Pick<ParsedPairs, 'params' | 'nameFlags'>): string => {
  const flagShapes = parsed.nameFlags.map((text) => {
    return text.replace(placeholderRegex, toShapePlaceholder)
  })

  return [...parsed.params.map((param) => param.name), ...flagShapes]
    .map((name) => name.toLowerCase())
    .sort((left, right) => left.localeCompare(right))
    .join('&')
}

// The pairs the passed name takes: every pair no other part of the template names.
export const toPassedPairs = (
  template: Pick<PairsTemplate, 'passedName' | 'takenNames'>,
  pairs: Array<Pair>,
): Array<Pair> => {
  if (template.passedName === undefined) {
    return []
  }

  return pairs.filter((pair) => !isNamed(pair, template.takenNames))
}

// The pairs of a URL a template read that its row's main URL keeps beside the ones it writes. A
// parameter the main URL does not name stays, only when its `{?a,b}` names it where it has one,
// and never where the table keeps no other pair.
export const toKeptPairs = ({
  pairs,
  template,
  main,
  mainCheckNames,
  values,
  isOtherKept,
}: KeptPairsOptions): Array<Pair> => {
  const isKept = (pair: Pair): boolean => {
    // A passed name takes every pair, so each one is a value of the main URL.
    if (main.passedName !== undefined) {
      return true
    }

    if (main.optionalNames.length > 0 || isOtherKept === false) {
      return isNamed(pair, main.optionalNames)
    }

    return true
  }

  // A value the alias reads under an optional name is written where the main URL writes it.
  const movedNames = template.optionalNames.filter((name) => mainCheckNames.includes(name))
  const ownNames = [...template.ownNames, ...main.ownNames, ...movedNames]
  const isOwnFlag = (pair: Pair): boolean => {
    return template.isFlagPair(pair, values) || main.isFlagPair(pair, values)
  }

  return pairs
    .filter((pair) => !isNamed(pair, ownNames) && !isOwnFlag(pair) && isKept(pair))
    .map((pair) => (main.passedName === undefined ? pair : main.spellPair(pair)))
}

// Whether a parameter or a flag the main URL sets is given under another value, or a parameter
// twice, which servers read differently.
export const hasOtherMainPair = ({
  pairs,
  template,
  main,
  values,
  isSameRead,
}: OtherMainPairOptions): boolean => {
  const hasOtherValue = pairs.some((pair) => {
    const isMainPair = isNamed(pair, main.ownNames) && !isNamed(pair, template.ownNames)
    const isMainFlag = main.isFlagPair(pair, values) && !template.isFlagPair(pair, values)

    if (!isMainPair && !isMainFlag) {
      return false
    }

    const ownValues = main.readOwnPair(pair, values)

    return !ownValues?.every(([name, value]) => isSameRead(name, value))
  })

  if (hasOtherValue) {
    return true
  }

  return main.ownNames.some((name) => {
    return (
      !isNameOf(name, template.ownNames) && pairs.filter((pair) => isNamed(pair, name)).length > 1
    )
  })
}

// The pairs of a strict build of a main URL: the ones the build wrote, every pair the row names
// included, then the others of the main URL spelled strictly, which a passed name took instead.
export const toStrictPairs = (
  builtPairs: Array<Pair>,
  mainPairs: Array<Pair>,
  main: PairsTemplate,
  values: Record<string, UrlValue>,
): Array<Pair> => {
  const keptPairs = mainPairs
    .filter((pair) => {
      return (
        pair.text &&
        !isNamed(pair, main.takenNames) &&
        !main.isFlagPair(pair, values) &&
        main.passedName === undefined
      )
    })
    .map((pair) => main.spellPair(pair, 'strict'))

  return [...builtPairs, ...keptPairs]
}

// A fixed value in another case, as `type=Post` for `type=post`, can be another feed on the
// server, so only the fixed case mark reads it as the same.
const isSameFixedValue = (value: string, fixedValue: string, isCaseFree: boolean): boolean => {
  return isCaseFree
    ? isAnyOf(value, fixedValue, (text) => text.toLowerCase())
    : value === fixedValue
}

// A parameter that the templates of a key set to different fixed values, or that only some of
// them set, tells that key's feeds apart, as `alt=rss` beside a row with no `alt`.
export const toSelectorNames = (
  fixedLists: Array<Array<[name: string, value: string]>>,
): Array<string> => {
  const fixedNames = fixedLists.flatMap((fixedPairs) => fixedPairs.map(([name]) => name))
  const getFixedValues = (fixedPairs: Array<[string, string]>, name: string): string => {
    const values = fixedPairs.filter(([fixedName]) => fixedName === name).map(([, value]) => value)

    return JSON.stringify([...values].sort((left, right) => left.localeCompare(right)))
  }

  return [...new Set(fixedNames)].filter((name) => {
    return new Set(fixedLists.map((fixedPairs) => getFixedValues(fixedPairs, name))).size > 1
  })
}

// The names of the fixed pairs another template sets to a value the own ones do not set.
export const toOtherFixedNames = (
  fixedPairs: Array<[name: string, value: string]>,
  ownPairs: Array<[name: string, value: string]>,
  isCaseFree: boolean,
): Array<string> => {
  return fixedPairs
    .filter(([name, value]) => {
      return !ownPairs.some(([ownName, ownValue]) => {
        return isNameOf(name, ownName) && isSameFixedValue(value, ownValue, isCaseFree)
      })
    })
    .map(([name]) => name)
}

// Whether a URL gives a selector name under a value no fixed pair of the row sets, which names a
// feed the row does not know. A name the template reads a value from takes any value.
export const hasUnlistedPair = ({
  searchParams,
  selectorNames,
  openNames,
  fixedPairs,
  isCaseFree,
}: UnlistedPairOptions): boolean => {
  return [...searchParams].some(([name, value]) => {
    const isSelectorName = isNameOf(name, selectorNames)
    const isOpenName = isNameOf(name, openNames)

    if (!isSelectorName || isOpenName) {
      return false
    }

    return !fixedPairs.some(([fixedName, fixedValue]) => {
      return isNameOf(name, fixedName) && isSameFixedValue(value, fixedValue, isCaseFree)
    })
  })
}

// A row template's pairs of one part, a name in another case read only under the fixed case mark.
export const toPairsTemplate = (
  parsed: ParsedPairs,
  compiled: CompiledPairs,
  isCaseFree: boolean,
): PairsTemplate => {
  return {
    ownNames: parsed.params.map((param) => param.name),
    optionalNames: parsed.optionalNames,
    takenNames: parsed.takenNames,
    passedName: parsed.passedName,
    carriedNames: parsed.carriedNames,
    fixedPairs: toFixedPairs(parsed),
    valueNames: toValuePairNames(parsed),
    readOwnPair: (pair, values) => compiled.readOwnPair(pair, values, isCaseFree),
    isFlagPair: compiled.isFlagPair,
    spellPair: compiled.spellPair,
  }
}

export const createPairs = (settings: PairsSettings): Pairs => {
  const { part, valuePart, namePart } = settings
  const decode: MapText = settings.decoding === 'form' ? decodeFormPart : decodePercent

  const cutOptional: Pairs['cutOptional'] = (body) => {
    const optional = optionalRegex.exec(body)

    if (!optional?.groups) {
      return [body]
    }

    return [
      body.slice(0, optional.index),
      {
        text: optional[0],
        operator: optional.groups.operator,
        names: optional.groups.names.split(','),
      },
    ]
  }

  const parse: Pairs['parse'] = ({ template, text, optional, names }) => {
    validateOptionalPlacement(template, optional?.operator, text)

    const optionalNames = [...(optional?.names ?? [])]
    const passedName = optionalNames.at(-1)?.endsWith('*')
      ? optionalNames.pop()?.slice(0, -1)
      : undefined
    const pairs = settings.split(text ?? '').filter((pair) => pair.text)
    // An escaped brace is fixed text in a name as in a value, so no placeholder is read in it.
    const entries = pairs.map((pair): [string, string] => {
      return [
        decode(markEscapedBraces(pair.rawName)),
        decode(markEscapedBraces(pair.rawValue ?? '')),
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

  const compile: Pairs['compile'] = ({
    parsed,
    lenient,
    toRegex,
    getCaptured,
    readGroups,
    isSameCopy,
    isFlagValueChecked,
  }) => {
    const { takenNames, optionalNames, passedName } = parsed
    const isMarked = (mark: PairsMark): boolean => {
      return settings.marks.includes(mark) && lenient[mark] === true
    }
    const toSpelledPart = (isName: boolean): SpelledPart => (isName ? namePart : valuePart)
    // A `;` would split a pair under the semicolon separator mark.
    const toPartText: MapText = (text) => {
      return isMarked('semicolonSeparator') ? text.replaceAll(';', '%3B') : text
    }
    // Decoded text as a pattern's literal, and a value and fixed text as a build writes them.
    const encodeText: MapText = (text) => toPartText(escapeValue(unmarkBraces(text), valuePart))
    const spellPairValue = (value: string, isName: boolean, encoding?: UrlEncoding): string => {
      return toPartText(spellValue(value, toSpelledPart(isName), encoding))
    }
    const spellPairText = (text: string, isName: boolean, encoding?: UrlEncoding): string => {
      return toPartText(spellText(text, toSpelledPart(isName), encoding))
    }
    // A value and a pair as a URL spells them, written by the rules a build writes them by.
    const spellUrlText: CompiledPairs['spellText'] = (text, isName, encoding) => {
      return toPartText(spellUrlValue(text, toSpelledPart(isName), encoding))
    }
    // Fixed text is spelled alike on every build, so it is spelled once per part and encoding.
    const spelledFixedTexts = new Map<string, string>()
    const spellFixedText = (text: string, isName: boolean, encoding: UrlEncoding): string => {
      const key = `${toSpelledPart(isName)} ${encoding} ${text}`
      let spelled = spelledFixedTexts.get(key)

      if (spelled === undefined) {
        spelled = spellPairText(text, isName, encoding)
        spelledFixedTexts.set(key, spelled)
      }

      return spelled
    }
    const encodeFixedText: MapText = (text) => spellPairText(text, false)
    const encodeFixedName: MapText = (text) => spellPairText(text, true)
    // A pair that opens with `amp;` or `%23038;` reads as one behind `&amp;` under the entity mark.
    const toWrittenPair = (text: string): Pair => {
      if (isMarked('ampersandEntity') && isEntityText(text)) {
        return toPair(text.replace(';', '%3B'))
      }

      return toPair(text)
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
        return toPair(param.isFlag ? name : `${name}=${param.isFilled ? '' : text}`)
      }

      return {
        ...param,
        writtenName,
        pair: toOwnPair(writtenName, encodeFixedText(param.rawValue)),
        strictPair: toOwnPair(
          spellPairText(param.rawName, true, 'strict'),
          spellPairText(param.rawValue, false, 'strict'),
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
    const matchFlagPattern = (
      flag: CompiledNameFlag,
      name: string,
    ): RegExpExecArray | undefined => {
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
    const readPassed = (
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

    const read: CompiledPairs['read'] = ({ getSearchParams, values, matches, copyRead }) => {
      const takenValues =
        takenNames.length > 0
          ? readTakenValues(getSearchParams())
          : new Map<string, Array<string>>()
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
      const encodeItem: MapText = (value) => spellPairValue(value, false, encoding)
      const encodeName: MapText = (value) => spellPairValue(value, true, encoding)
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

        const encodeFixed: MapText = (fixed) => spellFixedText(fixed, false, encoding)
        const text = fillPairText(own.rawValue, encodeItemOf, encodeFixed)

        pairs.push(appendValue(ownPair, text))
      }

      for (const flag of nameFlags) {
        const encodeFixed: MapText = (fixed) => spellFixedText(fixed, true, encoding)

        pairs.push(toWrittenPair(fillPairText(flag.rawText, () => encodeName, encodeFixed)))
      }

      for (const name of optionalNames) {
        const value = values[name]

        if (value === undefined) {
          continue
        }

        const writtenName = encodeName(name)
        const writtenValue = encodeSlot(value, encodeItemOf(name))

        pairs.push(toPair(`${writtenName}=${writtenValue}`))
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

    const readOwnPair: CompiledPairs['readOwnPair'] = (pair, known, isCaseFree) => {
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
      if (param && !isCaseFree && pair.name !== param.name) {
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

    const readRaw: CompiledPairs['readRaw'] = ({
      pairs: givenPairs,
      matches,
      values,
      lowercaseNames,
      rawParams,
      spelling,
      reads,
    }) => {
      const { isCaseFree, isLoose, isFlagFolded = false } = spelling
      const { readWrittenPart, respellValues, readRawGroups } = reads
      // A `+` in a form value is a space, as the decoded read takes it.
      const pairs =
        isLoose && settings.decoding === 'form'
          ? givenPairs.map((pair) => {
              if (!pair.rawValue?.includes('+')) {
                return pair
              }

              return toPair(`${pair.rawName}=${toSpacedText(pair.rawValue)}`)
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
          named.length < 2 ||
          (isLoose && named.every((pair) => pair.rawValue === named[0].rawValue))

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

            respelledPairs[index] = toPair(rawName)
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
          respelledPairs[index] = toPair(`${rawName}=${respelledValue.text}`)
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

        respelledPairs[index] = toPair(builtName)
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

    const writeRaw: CompiledPairs['writeRaw'] = ({
      fill,
      fillValue,
      rawParams,
      pairs: rawPairs,
    }) => {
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

        pairs.push(toPair(isBare ? name : `${name}=${value}`))
      }

      return pairs
    }

    const readRawPassed: CompiledPairs['readRawPassed'] = (pairs, values) => {
      const passed = passedName === undefined ? undefined : values[passedName]

      if (passedName === undefined || !isPlainObject(passed)) {
        return
      }

      const toRawItems = (name: string): string | Array<string> => {
        const items = pairs.filter((pair) => isNamed(pair, name))
        const texts = items.map((pair) => pair.rawValue ?? '')

        return texts.length === 1 ? texts[0] : texts
      }

      const names = Object.keys(passed)

      return [passedName, Object.fromEntries(names.map((name) => [name, toRawItems(name)]))]
    }

    return {
      part,
      readUrl: settings.readUrl,
      read,
      fill,
      orderPairs,
      readOwnPair,
      isFlagPair,
      readRaw,
      writeRaw,
      readRawPassed,
      nameValueNames: parsed.nameFlags.flatMap(toPlaceholderNames),
      encodeValue: (value) => spellPairValue(value, false),
      spellText: spellUrlText,
      spellPair,
    }
  }

  return { settings, cutOptional, parse, compile }
}

// The query: pairs whose values decode as form data, under both marks that split them.
export const queryPairs: Pairs = createPairs({
  part: 'query',
  decoding: 'form',
  valuePart: 'query',
  namePart: 'queryName',
  marks: ['ampersandEntity', 'semicolonSeparator'],
  split: parseQuery,
  readUrl: readQuery,
})

// A value for each pairs part of a template, and the pairs instance of each.
export type PartPairs<T> = {
  query: T
}

export type PairsPart = keyof PartPairs<unknown>

export const mapPartPairs = <T>(map: (part: PairsPart) => T): PartPairs<T> => {
  return { query: map('query') }
}

export const pairsParts: Array<PairsPart> = ['query']

export const partPairs: PartPairs<Pairs> = {
  query: queryPairs,
}
