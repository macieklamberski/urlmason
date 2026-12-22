import { isPresent, setKey } from 'trousse'
import { fragmentPairs } from '../pairs.js'
import {
  type CompiledTemplate,
  encodeLiteral,
  type ParsedTemplate,
  type TemplatePart,
} from '../templates.js'
import { toPipedText } from '../utils/checks.js'
import { type FixedSpelling, isSpelledAs, toLowerCaseValue } from '../utils/escapes.js'
import { toWrittenOffset } from '../utils/paths.js'
import { isMultiSegment, openTailName, toPieces } from '../utils/placeholders.js'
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
}

// A part of a URL as written, its values in their spelling, and the values set in the raw values.
export type RawPartReads = {
  readWrittenPart: (writtenPart: WrittenPart) => WrittenMatch | undefined
  respellValues: (
    match: WrittenMatch,
    lowercaseNames: Array<string>,
  ) => Pick<WrittenMatch, 'groups'> & { text: string }
  readRawGroups: (rawParams: RawParams, groups?: Record<string, string>) => boolean
}

// The raw read of a template, and the read of one part of a URL as written it runs on.
export type RawReads = {
  readWrittenPart: (writtenPart: WrittenPart) => WrittenMatch | undefined
  readRawParams: RowTemplate['readRawParams']
}

const slashRunRegex = /\/{2,}/g
const trailingSlashesRegex = /\/+$/

export const createRawReads = (context: RawContext): RawReads => {
  const { parsed, compiled, isSlashRun, isSlashFree, hasSlash, pathEndName, pipeNames } = context
  const { path, isOpen, jobs, restName } = parsed
  const { getCaptured } = compiled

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

  const pathPieces = toPieces(path, (literal) => encodeLiteral(literal, 'path'))
  const fragmentPieces = toPieces(parsed.fragment ?? '', (literal) => {
    return encodeLiteral(literal, 'fragment')
  })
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

    const pairsOptions = {
      values: params,
      lowercaseNames,
      rawParams,
      spelling,
      readWrittenPart,
      respellValues,
      readRawGroups,
    }
    const { query, fragment } = compiled.pairs
    const respelledPairs = query.readRaw({
      ...pairsOptions,
      pairs: readQuery(tableUrl).pairs,
      matches,
    })
    const respelledFragment = fragment?.readRaw({
      ...pairsOptions,
      pairs: fragmentPairs.readUrl(tableUrl).pairs,
      matches: matches.fragmentPairs ?? {},
    })

    if (!respelledPairs || (fragment && !respelledFragment)) {
      return
    }

    let hash: string | undefined

    if (parsed.fragment !== undefined) {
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
      fragmentPairs: respelledFragment,
      rest,
      isRespelled,
      isLoose,
    }
  }

  return { readWrittenPart, readRawParams }
}
