import {
  decodeFormPart,
  decodePercent,
  isAnyOf,
  isHttpUrl,
  isPlainObject,
  isPresent,
  isString,
  omit,
  parseUrl,
  pick,
  setKey,
  stripWww,
  trimObject,
} from 'trousse'
import {
  type CheckNames,
  validateCaseMark,
  validateCheckNames,
  validateEntityNames,
  validateListNames,
  validateListSplit,
  validateOpenTail,
  validateSemicolons,
  validateTenantHost,
} from './rules.js'
import { createBuilds } from './table/builds.js'
import type {
  BuiltUrl,
  HostHint,
  OriginNames,
  RawParams,
  ReadOrigin,
  RowTemplate,
  TableContext,
  TableInput,
  TableParts,
} from './table/context.js'
import { createMains } from './table/mains.js'
import { createReads } from './table/reads.js'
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
  UrlEncoding,
  UrlHiddenRow,
  UrlHosts,
  UrlLenient,
  UrlRawValues,
  UrlRow,
  UrlTable,
  UrlTableOptions,
  UrlValue,
  UrlValues,
} from './types.js'
import {
  type CheckFunction,
  lowercaseMarked,
  type RowCheckFunction,
  toCheckFunctions,
  toPipeText,
} from './utils/checks.js'
import {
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
  anyHostSource,
  dropTenantWww,
  getListedDomain,
  type HostEntry,
  hasHostWwwMark,
  isListedHost,
  isListedIn,
  isTestedEntry,
  toEntrySource,
  toSplitSource,
} from './utils/hosts.js'
import {
  hasDotSegment,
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
  isNamed,
  isNameOf,
  type QueryPair,
  toFlagNames,
  toPair,
  writeBase,
} from './utils/queries.js'
import { isCasedSource, toLengthGuard } from './utils/regexes.js'
import { copyRow } from './utils/rows.js'
import { type MapText, toAsciiLowerCaseText } from './utils/texts.js'
import {
  joinRegexes,
  readQuery,
  readTableUrl,
  readWrittenRest,
  type SiteOrigin,
  type TableUrl,
  toShapePlaceholder,
  toTableUrl,
} from './utils/urls.js'
import { isTypedValue, toCheckParams, toSlotText } from './utils/values.js'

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

const slashRunRegex = /\/{2,}/g
const trailingSlashesRegex = /\/+$/
// A value every part of a URL reads the same way, so it can move from one part to another.
const plainValueRegex = /^[\w.~-]+$/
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

const encodings: Array<UrlEncoding> = ['pretty', 'strict']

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
  // A template under a base is compiled again with the base on the first build.
  let builtCompiled: CompiledTemplate | undefined = hasBase ? undefined : compiled
  const getBuiltCompiled = (): CompiledTemplate => {
    if (!builtCompiled) {
      builtCompiled = compileTemplate({ parsed: built, ...compileOptions })
    }

    return builtCompiled
  }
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
  // Compiled now, so a host entry or a check that breaks the pattern throws from `defineTable`.
  const asGivenRegex = toHostPathRegex({ ...readOptions, isWwwOptional: false })
  // The other regexes are compiled on first use, as most reads never reach them.
  let optionalWwwRegex: RegExp | undefined
  const getOptionalWwwRegex = (): RegExp => {
    if (!optionalWwwRegex) {
      optionalWwwRegex = toHostPathRegex({ ...readOptions, isWwwOptional: true })
    }

    return optionalWwwRegex
  }
  const { caseKeptPathSource } = compiled
  const toReadPathRegex = (regex: RegExp, isWwwOptional: boolean, isAnyHost = false): ReadRegex => {
    if (caseKeptPathSource === undefined) {
      return regex
    }

    const caseKeptOptions = { pathPattern: caseKeptPathSource, flags: readFlags.replace('i', '') }

    return toReadRegex(regex, toHostPathRegex({ ...caseKeptOptions, isWwwOptional, isAnyHost }))
  }
  const asGivenReadRegex = toReadPathRegex(asGivenRegex, false)
  let optionalWwwReadRegex: ReadRegex | undefined
  let builtRegex: ReadRegex | undefined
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
  // A tested entry matched any domain, so a host the template reads is checked as listed.
  const isHostRead = jobs.hostName !== undefined || jobs.parentName !== undefined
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
  // A URL's host and scheme under the names that hold them. A host is read with its port, as
  // `forSite` fills it.
  const toUrlJobValues = (url: URL): Record<string, string> => {
    const values: Record<string, string> = {}

    if (jobs.hostName !== undefined) {
      setKey(values, jobs.hostName, url.host)
    }

    if (jobs.schemeName !== undefined) {
      setKey(values, jobs.schemeName, url.protocol.slice(0, -1))
    }

    return values
  }
  // Where an offset in the decoded host and path sits in the path as written.
  const toWrittenPathOffset = (tableUrl: TableUrl, offset: number): number | undefined => {
    return toWrittenOffset(tableUrl.path, offset - tableUrl.hostname.length)
  }
  // The path as written from an offset, with the query and the fragment behind it.
  const readWrittenFrom = (tableUrl: TableUrl, start: number): string => {
    return `${tableUrl.path.slice(start)}${readWrittenRest(tableUrl)}`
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
    const start = toWrittenPathOffset(tableUrl, range[0])
    const end = toWrittenPathOffset(tableUrl, range[1])

    // A match that ends inside a character as written has no text of its own there.
    if (start === undefined || end === undefined) {
      return
    }

    if (name === restName) {
      return readWrittenFrom(tableUrl, start)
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
    // The row read the reserved value as written already, so both ends fall between characters.
    const listStart = toWrittenPathOffset(tableUrl, listRange[0])
    const end = toWrittenPathOffset(tableUrl, reservedRange[1])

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
      rest = readWrittenFrom(tableUrl, end)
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

    if (isHostChecked && hasHostCheck && isHostRead) {
      const parentValue = jobs.parentName === undefined ? undefined : params[jobs.parentName]
      const isListed = isString(parentValue)
        ? isListedIn(parentValue, options.hosts?.tenant)
        : isListedHost(url.hostname, options, false)

      if (!isListed) {
        return
      }
    }

    for (const [name, value] of Object.entries(toUrlJobValues(url))) {
      setKey(params, name, value)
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

    if (isWwwOptional && !optionalWwwReadRegex) {
      optionalWwwReadRegex = toReadPathRegex(getOptionalWwwRegex(), true)
    }

    const regex = (isWwwOptional && optionalWwwReadRegex) || asGivenReadRegex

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
      const written = toWrittenPathOffset(tableUrl, offset)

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
        if (!flagIndexes.includes(index) && !isNamed(pair, parsed.takenNames)) {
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

    for (const [name, value] of Object.entries(toUrlJobValues(url))) {
      setKey(rawParams, name, { value, part: 'host' })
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
    const passedPairs =
      parsed.passedName === undefined
        ? []
        : rawRead.pairs.filter((pair) => !isNamed(pair, parsed.takenNames))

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

    const values = getBuiltCompiled().getValues(params)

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

    // A raw value of a value the mark lowercased is lowercased as a read lowercases it, so a raw
    // `C+Plus` spells the value `c+plus`.
    const caseRawValues: UrlRawValues = { ...rawValues }

    if (lowercaseValues !== bareValues) {
      for (const name of lenient?.valueCase ?? []) {
        const rawValue = caseRawValues[name]

        if (isString(rawValue)) {
          setKey(caseRawValues, name, toLowerCaseValue(rawValue))
        }

        if (Array.isArray(rawValue)) {
          setKey(caseRawValues, name, rawValue.map(toLowerCaseValue))
        }
      }
    }

    const url = getBuiltCompiled().fill(values, encoding, caseRawValues)
    // A base is read apart from the rest of the URL, as a read under a base takes it.
    const ownUrl = hasBase ? compiled.fill(values, encoding, caseRawValues) : url
    const parsedUrl = ownUrl === undefined ? undefined : parseUrl(ownUrl)
    const tableUrl = parsedUrl && toTableUrl(parsedUrl)
    const base = hasBase ? { base: values['base*'] } : undefined
    if (!builtRegex) {
      builtRegex = toReadPathRegex(
        toHostPathRegex({ ...readOptions, isWwwOptional: false, isAnyHost: true }),
        false,
        true,
      )
    }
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

      return isReadBack(placeholder, value, readValues[name], encoding, caseRawValues[name])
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
    takenNames: parsed.takenNames,
    hostNames,
    fixedQuery: fixedParams.map((param) => [param.name, unmarkBraces(param.value)]),
    valueNames: ownParams.filter((param) => param.value.includes('{')).map((param) => param.name),
    readOwnPair,
    asGivenRegex,
    getOptionalWwwRegex,
    hostHint: toHostHint(),
    takesHost,
    isNamedHost: jobs.hostName !== undefined || !host.includes('{'),
    readParams,
    readRawParams,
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
      const values = getBuiltCompiled().getValues(params)

      return values && getBuiltCompiled().fill(values)
    },
  }
}

const createTable = <const Row extends UrlRow>({
  rows: givenRows,
  options: givenOptions = {},
  originNames = [],
}: TableInput<Row>): TableParts<Row['key'], Row> => {
  type Key = Row['key']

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
  // A URL whose host and path no template takes is none of the rows, whatever its query.
  // Joined on the first URL on a host the table takes.
  let asGivenRegex: RegExp | undefined
  let optionalWwwRegex: RegExp | undefined
  const getAsGivenRegex = (): RegExp => {
    if (!asGivenRegex) {
      asGivenRegex = joinRegexes(claimed.map((candidate) => candidate.asGivenRegex))
    }

    return asGivenRegex
  }
  const getOptionalWwwRegex = (): RegExp => {
    if (!optionalWwwRegex) {
      optionalWwwRegex = joinRegexes(claimed.map((candidate) => candidate.getOptionalWwwRegex()))
    }

    return optionalWwwRegex
  }

  const context: Omit<TableContext<Row>, 'readTemplate' | 'readTableTemplate' | 'isSameRead'> = {
    rows,
    parsedRows,
    compiledRows,
    compiled,
    claimed,
    inReadOrder,
    options,
    checks,
    rowChecks,
    lenient,
    hostNames,
    hostSuffixes,
    isAnyHostTaken,
    getAsGivenRegex,
    getOptionalWwwRegex,
    createTable,
  }
  const { canTakeHost, readTemplate, readTableTemplate, readRawParams, readOwn, readRooted } =
    createReads(context)

  const readUrl: UrlTable<Key, Row>['readUrl'] = (url, readOptions) => {
    if (readOptions?.base !== undefined || readOptions?.isAnyHost) {
      return readRooted(url, readOptions)
    }

    return readOwn(url)
  }

  const { isSameRead, writeMainUrl, writeStrictMainUrl, readMainUrl } = createMains({
    ...context,
    readTemplate,
    readTableTemplate,
  })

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

  const { buildUrl, buildUrls, findHiddenRows } = createBuilds({
    ...context,
    readTemplate,
    readTableTemplate,
    isSameRead,
  })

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
