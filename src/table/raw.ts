import { decodeFormPart, decodePercent, isPresent, setKey } from 'trousse'
import {
  type CompiledTemplate,
  encodeLiteral,
  type ParsedTemplate,
  type ReadMatches,
  type TemplatePart,
} from '../templates.js'
import type { UrlEncoding, UrlValue } from '../types.js'
import { toPipedText } from '../utils/checks.js'
import {
  type FixedSpelling,
  isSpelledAs,
  toDecodedText,
  toFoldedEscapes,
  toLowerCaseValue,
  toSpacedText,
  toUpperCaseEscapes,
} from '../utils/escapes.js'
import { toWrittenLength, toWrittenOffset } from '../utils/paths.js'
import {
  isMultiSegment,
  mapTemplate,
  openTailName,
  placeholderRegex,
  toBareName,
} from '../utils/placeholders.js'
import { isNamed, isNameOf, type QueryPair, toFlagNames, toPair } from '../utils/queries.js'
import type { MapText } from '../utils/texts.js'
import { readQuery, readWrittenRest, toUrlJobValues, toWrittenPathOffset } from '../utils/urls.js'
import type { RawParams, RowTemplate } from './context.js'

// A part of a URL as written: its text, and the text and range of each value in it by group.
export type WrittenMatch = {
  input: string
  groups: Record<string, string>
  ranges: Record<string, [number, number]>
}

// A part of a URL as written, read at the offsets of a decoded match of it: the text, where the
// part starts and ends in it, and where an offset in the decoded text sits in it.
export type WrittenPart = {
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

// What a template's raw read takes from the template: its trailing slash marks, the value that ends
// its path, and the reserved values the pipe escape mark covers.
export type RawContext = {
  parsed: ParsedTemplate
  compiled: CompiledTemplate
  isSlashRun: boolean
  isSlashFree: boolean
  hasSlash: boolean | undefined
  pathEndName: string | undefined
  pipeNames: Array<string>
  // Whether the template's query is a fragment of pairs, whose values are fragment values.
  isFragmentPairs?: boolean
}

// The pairs of a URL a raw read reads as written, with what the decoded read took from them.
type RawPairsRead = {
  givenPairs: Array<QueryPair>
  matches: ReadMatches
  params: Record<string, UrlValue>
  lowercaseNames: Array<string>
  rawParams: RawParams
  isCaseFree: boolean
  isLoose: boolean
  isFlagFolded: boolean
}

// The raw read of a template, and the reads of a part of a URL as written and of its pairs it runs
// on.
export type RawReads = {
  readWrittenPart: (writtenPart: WrittenPart) => WrittenMatch | undefined
  readRawPairs: (read: RawPairsRead) => Array<QueryPair> | undefined
  readRawParams: RowTemplate['readRawParams']
}

const slashRunRegex = /\/{2,}/g
const trailingSlashesRegex = /\/+$/

const encodings: Array<UrlEncoding> = ['pretty', 'strict']

export const createRawReads = (context: RawContext): RawReads => {
  const { parsed, compiled, isSlashRun, isSlashFree, hasSlash, pathEndName, pipeNames } = context
  const { path, isOpen, jobs, restName } = parsed
  const { getCaptured } = compiled
  const ownParams = compiled.params
  const { isFragmentPairs = false } = context
  const pairsPart: TemplatePart = isFragmentPairs ? 'fragment' : 'query'
  const decodeValue: MapText = isFragmentPairs ? decodePercent : decodeFormPart
  // A fragment of pairs is read as written as a query is.
  const fragmentRawReads =
    parsed.fragmentPairs &&
    compiled.fragmentPairs &&
    createRawReads({
      ...context,
      parsed: parsed.fragmentPairs,
      compiled: compiled.fragmentPairs,
      isFragmentPairs: true,
    })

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
    if (lowercaseNames.length === 0 && pipeNames.length === 0) {
      return { text: match.input, groups: match.groups }
    }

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
      const value = toPipedText(pipeNames, captured.name, lowercased)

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
  // fixed text around them is spelled as the read takes it. A list starts with a slash.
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
    const indices = match.indices?.groups ?? {}
    const ranges: Array<[string, [number, number]]> = []

    for (const [group, range] of Object.entries(indices)) {
      const captured = getCaptured(group)

      if (range !== undefined && captured.part === part && captured.name !== openTailName) {
        ranges.push([group, range])
      }
    }

    ranges.sort(([, left], [, right]) => left[0] - right[0])
    const rest = [...(pieces ?? [])]
    let fixed = rest.shift() ?? ''
    let cursor = start

    for (const [group, [decodedStart, decodedEnd]] of ranges) {
      const { name } = getCaptured(group)
      // The pieces hold no list that may be empty, as the base and the open tail are read apart,
      // so each placeholder in turn is the value of the next range.
      const placeholder = rest.shift()
      const isList = placeholder !== undefined && isMultiSegment(placeholder)
      const from = toOffset(decodedStart)
      const to = endNames.includes(name) ? end : toOffset(decodedEnd)

      // Each offset is one the decoded match found, so it maps. The check narrows the type.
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

  const readRawParams: RowTemplate['readRawParams'] = (
    tableUrl,
    matches,
    params,
    lowercaseNames,
    isRespelled,
    isCaseFree,
    isLoose,
    isTailTaken = false,
    isFlagFolded = false,
  ) => {
    const { url } = tableUrl
    const spelling: FixedSpelling = {
      isCaseFree,
      isFlagFolded,
      isLoose,
      isRun: isRespelled && isSlashRun,
      isSlashEscapable: false,
    }
    const { hostname, path: writtenPath } = tableUrl
    const hostMatch = matches.hostPath

    // A read always matches its host and path. The check narrows the type.
    if (!hostMatch) {
      return
    }

    const pathname = isRespelled ? respellSlash(writtenPath) : writtenPath
    const hostPathText = `${hostname}${pathname}`
    const toPathOffset = (offset: number): number | undefined => {
      const written = toWrittenPathOffset(tableUrl, offset)

      return written === undefined ? undefined : hostname.length + written
    }
    // An open template's path ends where its decoded match ends, in front of the tail.
    const pathEnd = isOpen
      ? toPathOffset((findTailRange(hostMatch)?.[0] ?? hostMatch.input.length + 1) - 1)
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

    const respelledPairs = readRawPairs({
      givenPairs: readQuery(tableUrl).pairs,
      matches,
      params,
      lowercaseNames,
      rawParams,
      isCaseFree,
      isLoose,
      isFlagFolded,
    })

    if (!respelledPairs) {
      return
    }

    let hash: string | undefined
    let fragmentPairs: Array<QueryPair> | undefined

    if (fragmentRawReads) {
      fragmentPairs = fragmentRawReads.readRawPairs({
        givenPairs: compiled.toFragmentPairs(readQuery(tableUrl).hash.slice(1)),
        matches: matches.fragmentPairs ?? {},
        params,
        lowercaseNames,
        rawParams,
        isCaseFree,
        isLoose,
        isFlagFolded,
      })

      if (!fragmentPairs) {
        return
      }

      hash = `#${fragmentPairs.map((pair) => pair.text).join('&')}`
    } else if (parsed.fragment !== undefined) {
      const written = readQuery(tableUrl).hash.slice(1)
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

    for (const [name, value] of Object.entries(toUrlJobValues(jobs, url))) {
      setKey(rawParams, name, { value, part: 'host' })
    }

    // The query and the fragment behind the value that ends the template are part of it, with
    // `%7C` as `|` where the pipe escape mark covers it, as its path is.
    let rest: string | undefined

    if (restName !== undefined) {
      rest = toPipedText(pipeNames, restName, readWrittenRest(tableUrl))
    }

    return {
      params: rawParams,
      values: params,
      pathname: respelledHostPath.text.slice(hostname.length),
      pairs: respelledPairs,
      hash,
      fragmentPairs,
      rest,
      isRespelled,
      isLoose,
    }
  }

  // The pairs of a query, or of a fragment the template writes as pairs, each value the template
  // takes read into the raw values, and the pairs respelled where the read lowercased a value.
  const readRawPairs = ({
    givenPairs,
    matches,
    params,
    lowercaseNames,
    rawParams,
    isCaseFree,
    isLoose,
    isFlagFolded,
  }: RawPairsRead): Array<QueryPair> | undefined => {
    // A `+` in a query value is a space, as the decoded read takes it, and a plus in a fragment.
    const pairs =
      isLoose && !isFragmentPairs
        ? givenPairs.map((pair) => {
            if (!pair.rawValue?.includes('+')) {
              return pair
            }

            return toPair(`${pair.rawName}=${toSpacedText(pair.rawValue)}`)
          })
        : givenPairs
    // A name and fixed text with each escaped letter past ASCII as the `i` flag folds it.
    const toFolded: MapText = (text) => (isFlagFolded ? toFoldedEscapes(text) : text)
    const queryPart = (text: string): Omit<WrittenPart, 'match' | 'pieces'> => {
      return {
        part: pairsPart,
        text,
        start: 0,
        end: text.length,
        toOffset: (offset) => toWrittenLength(text, offset, decodeValue),
        spelling: { isCaseFree, isFlagFolded, isLoose, isRun: false, isSlashEscapable: true },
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

      const isSpelled = (pair: QueryPair): boolean => {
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

      setKey(rawParams, name, { value, part: pairsPart })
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
      // The decoded read took this pair, so it has a value and a match. The check narrows the type.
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
      // The name is compared whole below, so its fixed text needs no comparison of its own. The
      // decoded read claimed a pair and a match for each flag, so the check narrows the type.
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
        if (!flagIndexes.includes(index) && !isNamed(pair, parsed.takenNames)) {
          lowercasePair(index)
        }
      }
    }

    return respelledPairs
  }

  return { readWrittenPart, readRawPairs, readRawParams }
}
