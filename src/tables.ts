import {
  decodeFormPart,
  decodePercent,
  isAnyOf,
  isPlainObject,
  isPresent,
  isString,
  omit,
  parseUrl,
  pick,
  setKey,
  trimObject,
} from 'trousse'
import {
  type CheckNames,
  validateCaseMark,
  validateCheckNames,
  validateDefaults,
  validateEntityNames,
  validateHostEntries,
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
import { createRawReads } from './table/raw.js'
import { createReads } from './table/reads.js'
import {
  type CompiledTemplate,
  compileTemplate,
  encodeLiteral,
  encodeReservedSlot,
  type FlagValueCheck,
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
  UrlWriteOptions,
} from './types.js'
import {
  type CheckFunction,
  lowercaseMarked,
  type RowCheckFunction,
  toCheckFunctions,
  toPipedText,
} from './utils/checks.js'
import {
  isUtf8Text,
  singleEscapeRegex,
  toDecodedText,
  toLowerCaseValue,
  toUpperCaseEscapes,
} from './utils/escapes.js'
import {
  anyHostSource,
  dropWww,
  getListedDomain,
  type HostEntry,
  hasHostWwwMark,
  isListedHost,
  isListedIn,
  isTestedEntry,
  toEntrySource,
  toSplitSource,
} from './utils/hosts.js'
import { hasDotSegment, trailingSlashRegex } from './utils/paths.js'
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
import { appendValue, isNamed, isNameOf, toPair, writeBase } from './utils/queries.js'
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
  toUrlJobValues,
  toWrittenPathOffset,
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

// A host and path pattern: a fixed host with an optional `www` in front, or any host for a URL
// the template built.
type HostPathRegexOptions = {
  isWwwOptional: boolean
  pathPattern: string
  flags: string
  isAnyHost?: boolean
}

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

// A table reads a URL on its own hosts, where the base is empty, so its rows read without it.
const toOwnTemplate = (built: ParsedTemplate): ParsedTemplate => {
  if (!built.path.startsWith(basePlaceholder)) {
    return built
  }

  return {
    ...built,
    text: built.text.replace(basePlaceholder, ''),
    path: built.path.slice(basePlaceholder.length),
    names: built.names.filter((name) => name !== 'base*'),
  }
}

// The names a template's checks and marks may name, and the values it reads as written.
type TemplateNames = {
  checkNames: Array<string>
  reservedNames: Array<string>
}

const toTemplateNames = (built: ParsedTemplate): TemplateNames => {
  const parsed = toOwnTemplate(built)

  return {
    checkNames: [
      ...built.names.map(toBareName),
      ...parsed.optionalNames,
      ...(parsed.passedName === undefined ? [] : [parsed.passedName]),
      ...(parsed.isOpen ? [openTailName] : []),
    ],
    reservedNames: [...parsed.reservedNames, ...parsed.fragmentReservedNames],
  }
}

// The rules a template of a row breaks under the table's checks and marks, which throw.
const validateRowTemplate = ({
  built,
  row: { key },
  options,
  checks,
  rowChecks,
  lenient,
}: Omit<RowTemplateOptions, 'rowIndex' | 'isAlias' | 'originNames'>): void => {
  const parsed = toOwnTemplate(built)

  validateListSplit(key, parsed.listSplit, [...Object.keys(checks), ...Object.keys(rowChecks)])
  validateEntityNames(key, parsed, lenient?.ampersandEntity === true)
  validateSemicolons(key, parsed.search, lenient)
  validateTenantHost(key, parsed.jobs.parentName, options.hosts?.tenant?.length ?? 0)
  validateOpenTail(key, parsed)
  validateCaseMark(key, parsed, lenient)
}

// A template as two functions: the values of a URL it takes, and its URL for a page's values.
const compileRowTemplate = ({
  built,
  row,
  rowIndex,
  isAlias,
  options,
  checks,
  rowChecks,
  lenient,
  originNames,
}: RowTemplateOptions): RowTemplate => {
  validateRowTemplate({ built, row, options, checks, rowChecks, lenient })

  const { checks: givenRowChecks, lenient: rowLenient } = row
  const hasBase = built.path.startsWith(basePlaceholder)
  const parsed = toOwnTemplate(built)
  const { scheme, host, path, isOpen, jobs, reservedNames, restName, listSplit } = parsed
  const isSlashRun = (rowLenient?.slashRun ?? lenient?.slashRun) === true

  // A reserved value that ends a template takes whatever follows, as an open tail does.
  const isOpenEnded = isOpen || restName !== undefined

  const ownNames = parsed.params.map((param) => param.name)

  const hosts = options.hosts?.exact ?? []
  const tenantDomains = (options.hosts?.tenant ?? []).map((domain) => toEntrySource(domain))
  const domainSource = `(?:${tenantDomains.join('|')})`
  // One host label other than `www` unless `www` is a tenant.
  const tenantSource = options.isWwwTenant ? '[^./]+' : '(?!www\\.)[^./]+'

  const subdomains = options.hosts?.subdomain ?? []
  const hasHosts = hosts.length > 0 || tenantDomains.length > 0 || subdomains.length > 0
  const hostEntries = [...hosts, ...(options.hosts?.tenant ?? []), ...subdomains]
  const hasHostCheck = hostEntries.some(isTestedEntry)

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

  // Whether the table's check passes the value a name holds, and the row's, which sees the other
  // values beside it.
  const isTableChecked = (name: string, value: string): boolean => {
    return checks[name]?.(value) ?? true
  }
  const isRowChecked = (name: string, value: string, params: Record<string, string>): boolean => {
    return rowChecks[name]?.(value, params) ?? true
  }
  // A flag takes a pair only where the checks pass the value its name holds, or that value in
  // lowercase where the value case mark covers it, as the read writes it.
  const isFlagValueChecked: FlagValueCheck = (name, value, values) => {
    const isChecked = (text: string): boolean => {
      const params = { ...toCheckParams(values), [name]: text }

      return isTableChecked(name, text) && isRowChecked(name, text, params)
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

    if (entries.some(([name, value]) => !isTableChecked(name, value))) {
      return 'table'
    }

    if (entries.some(([name, value]) => !isRowChecked(name, value, params))) {
      return 'row'
    }
  }
  const toRefusedNames: RowTemplate['toRefusedNames'] = (listParams) => {
    const params = toCheckParams(listParams)

    return Object.keys(params).filter((name) => {
      return !isTableChecked(name, params[name]) || !isRowChecked(name, params[name], params)
    })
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
      return isWwwOptional ? dropWww(value) : value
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
  const everyReservedName = toTemplateNames(built).reservedNames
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
    const bare = dropWww(value.toLowerCase())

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
    if (!hostRegexes) {
      hostRegexes = [false, true].map((isOptional) => {
        return toHostPathRegex({ isWwwOptional: isOptional, pathPattern: '', flags: 'i' })
      })
    }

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
    isWwwOptional = false,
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
      const fragmentRead = compiled.readFragment(readQuery(tableUrl).hash.slice(1), params)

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
        : isListedHost(url.hostname, options, isWwwOptional)

      if (!isListed) {
        return
      }
    }

    for (const [name, value] of Object.entries(toUrlJobValues(jobs, url))) {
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
      // Every table reading the URL shares the origin, so a match keeps its own copy of the base.
      values.base = [...origin.base]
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

    return readMatch(tableUrl, regex, true, toOriginValues(origin), isWwwOptional)
  }

  const { readRawParams } = createRawReads({
    parsed,
    compiled,
    isSlashRun,
    isSlashFree,
    hasSlash,
    pathEndName,
    pipeNames,
  })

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

    const restValue = restName === undefined ? undefined : rawValues[restName]

    if (restName !== undefined && isString(restValue) && rawRead.rest) {
      setKey(rawValues, restName, `${restValue}${rawRead.rest}`)
    }

    // Shared by every table reading the URL, so copied.
    if (origin?.writtenBase) {
      setKey(rawValues, 'base', [...origin.writtenBase])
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
  const { checkNames } = toTemplateNames(built)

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
      const readText = toPipedText(pipeNames, name, toSlotText(readValue ?? '', placeholder))

      if (encoding === 'strict') {
        const part = reservedNames.includes(name) ? 'path' : 'fragment'

        return toPipedText(pipeNames, name, encodeReservedSlot(value, part, encoding)) === readText
      }

      const isRawRead =
        isString(value) &&
        isString(rawValue) &&
        decodePercent(rawValue) === value &&
        toPipedText(pipeNames, name, rawValue) === readText

      return toPipedText(pipeNames, name, toSlotText(value, placeholder)) === readText || isRawRead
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
  const getUrl: RowTemplate['getUrl'] = (
    givenParams,
    encoding,
    site,
    rawValues,
    defaults,
    isDefaultPick,
  ) => {
    const givenValues = givenParams ?? {}
    // An undefined value the caller passes leaves the one of the page or the default in place.
    const callerParams = trimObject(givenValues) ?? {}
    const siteParams = site ? omit(toJobValues(jobs, site), Object.keys(callerParams)) : {}
    const ownParams: UrlValues = { ...siteParams, ...callerParams }
    const filledParams: UrlValues = { ...defaults, ...ownParams }
    const params = site || defaults ? filledParams : givenValues

    if (!checkNames.every((name) => isTypedValue(params[name]))) {
      return { refusal: 'table' }
    }

    // The values alone pick the template, and the defaults fill what they leave out of it.
    if (defaults && !isDefaultPick && !getBuiltCompiled().getValues(ownParams)) {
      return {}
    }

    const values = getBuiltCompiled().getValues(params)

    if (!values) {
      return {}
    }

    const bareValues = Object.fromEntries(
      Object.entries(values).map(([name, value]) => [toBareName(name), value]),
    )
    const lowercaseRead = lowercaseMarked(bareValues, lenient?.valueCase, checks, rowChecks)
    const lowercaseValues = lowercaseRead.values

    for (const name of Object.keys(values)) {
      setKey(values, name, lowercaseValues[toBareName(name)])
    }

    // A raw value of a value the mark lowercased is lowercased as a read lowercases it, so a raw
    // `C+Plus` spells the value `c+plus`.
    const caseRawValues: UrlRawValues = { ...rawValues }

    for (const name of lowercaseRead.names) {
      const rawValue = caseRawValues[name]

      if (isString(rawValue)) {
        setKey(caseRawValues, name, toLowerCaseValue(rawValue))
      }

      if (Array.isArray(rawValue)) {
        setKey(caseRawValues, name, rawValue.map(toLowerCaseValue))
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
      ? lowercaseMarked(writtenParams, lenient?.valueCase, checks, rowChecks).values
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
    originValueNames: [
      jobs.schemeName,
      jobs.hostName,
      jobs.parentName,
      originNames?.schemeName,
      originNames?.hostName,
    ].filter(isPresent),
    getHttpsOrigin,
    isHttpsWritten: isAnyOf(scheme, 'https'),
    toRefusal,
    toRefusedNames,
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

      if (!values) {
        return
      }

      return getBuiltCompiled().fill(values)
    },
  }
}

// A row's templates, parsed: its main URL, then its aliases.
const parseRow = (row: UrlRow): Array<ParsedTemplate> => {
  return [row.main, ...(row.aliases ?? [])].map(parseTemplate)
}

// The table's marks as a read takes them. A value case mark in another form than a list, as
// `valueCase: true` past the types, is no mark.
const toTableLenient = (options: UrlTableOptions): UrlLenient => {
  return {
    ...options.lenient,
    valueCase: Array.isArray(options.lenient?.valueCase)
      ? [...options.lenient.valueCase]
      : undefined,
    textCase: options.lenient?.textCase,
  }
}

// The checks of the table and of each row, which see the names that hold a whole host.
type TableChecks = {
  checks: Record<string, CheckFunction>
  rowChecks: Array<Record<string, RowCheckFunction>>
}

const toTableChecks = (
  rows: Array<UrlRow>,
  options: UrlTableOptions,
  parsedRows: Array<Array<ParsedTemplate>>,
  originNames: Array<Array<OriginNames>> = [],
): TableChecks => {
  const givenHostNames = [
    ...parsedRows.flat().map((parsed) => parsed.jobs.hostName),
    ...originNames.flat().map((names) => names.hostName),
  ]
  const wholeHostNames = [...new Set(givenHostNames.filter(isPresent))]

  return {
    checks: toCheckFunctions(options.checks, wholeHostNames),
    rowChecks: rows.map((row) => toCheckFunctions(row.checks, wholeHostNames)),
  }
}

// The names each template and row may name in its checks and marks.
const toCheckNames = (
  rows: Array<UrlRow>,
  templates: Array<{ rowIndex: number; checkNames: Array<string>; reservedNames: Array<string> }>,
  lenient: UrlLenient,
): CheckNames => {
  return {
    templates: templates.map((template) => ({
      key: rows[template.rowIndex].key,
      rowIndex: template.rowIndex,
      names: template.checkNames,
      reservedNames: template.reservedNames,
    })),
    // A check left undefined gives no name.
    rowCheckNames: rows.map((row) => {
      const givenChecks = row.checks ?? {}

      return Object.keys(givenChecks).filter((name) => givenChecks[name] !== undefined)
    }),
    caseNames: lenient.valueCase ?? [],
  }
}

// Every rule the rows break under the options throws, without compiling a template, so a table
// that defines reads and builds without throwing.
const validateTableRows = (
  rows: Array<UrlRow>,
  options: UrlTableOptions,
  parsedRows: Array<Array<ParsedTemplate>>,
): void => {
  const lenient = toTableLenient(options)
  const { checks, rowChecks } = toTableChecks(rows, options, parsedRows)
  const templates = rows.flatMap((row, rowIndex) => {
    return parsedRows[rowIndex].map((built) => {
      validateRowTemplate({ built, row, options, checks, rowChecks: rowChecks[rowIndex], lenient })

      return { rowIndex, built, ...toTemplateNames(built) }
    })
  })

  validateListNames(
    templates.map(({ rowIndex, built }) => ({
      key: rows[rowIndex].key,
      names: built.names,
      optionalNames: built.optionalNames,
      passedName: built.passedName,
    })),
  )
  validateCheckNames(toCheckNames(rows, templates, lenient))
}

const createTable = <const Row extends UrlRow>({
  rows: givenRows,
  options: givenOptions = {},
  originNames = [],
  parsedRows: givenParsedRows,
  compiledTemplates,
}: TableInput<Row>): TableParts<Row['key'], Row> => {
  type Key = Row['key']

  // The given rows are copied and never written to.
  const rows = givenRows.map((row) => copyRow<Row>(row))
  const options: UrlTableOptions = {
    ...givenOptions,
    hosts: toAsciiHosts(givenOptions.hosts),
  }

  const lenient = toTableLenient(options)
  const parsedRows = givenParsedRows ?? rows.map(parseRow)
  const { checks, rowChecks } = toTableChecks(rows, options, parsedRows, originNames)
  const compiledRows = rows.map((row, rowIndex) => {
    return parsedRows[rowIndex].map((parsed, index) => {
      const isAlias = index > 0
      const compiled = compiledTemplates?.get(parsed)

      // A template reads its row index and alias flag nowhere, so another table's carries this
      // table's.
      if (compiled) {
        return { ...compiled, rowIndex, isAlias }
      }

      const template = compileRowTemplate({
        built: parsed,
        row,
        rowIndex,
        isAlias,
        options,
        checks,
        rowChecks: rowChecks[rowIndex],
        lenient,
        originNames: originNames[rowIndex]?.[index],
      })

      compiledTemplates?.set(parsed, template)

      return template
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

  const checkNames = toCheckNames(
    rows,
    compiled.map((template) => ({
      rowIndex: template.rowIndex,
      checkNames: template.checkNames,
      reservedNames: template.reservedValueNames,
    })),
    lenient,
  )

  // Rows are read in the order written. Inside a row, a template without an open end is read
  // before one with it, and of two with one the deeper first. Then the one that writes more query
  // parameters and flags, then one with a fragment, then the one with more fixed text.
  const claimed = compiled.filter((candidate) => !rows[candidate.rowIndex].isBuildOnly)
  const inReadOrder = [...claimed].sort((left, right) => {
    if (left.rowIndex !== right.rowIndex) {
      return left.rowIndex - right.rowIndex
    }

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

  const context: Omit<
    TableContext<Row>,
    'readTemplate' | 'readTableTemplate' | 'isReadByNone' | 'isSameRead'
  > = {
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
  const {
    readHost,
    readTemplate,
    readTableTemplate,
    isReadByNone,
    readRawParams,
    readOwn,
    readRooted,
    getRootedMainUrl,
  } = createReads(context)

  const readUrl: UrlTable<Key, Row>['readUrl'] = (url, readOptions) => {
    if (readOptions?.base !== undefined || readOptions?.isAnyHost) {
      return readRooted(url, readOptions)
    }

    return readOwn(url)
  }

  const { isSameRead, isOriginFilled, writeMainUrl, writeStrictMainUrl, readMainUrl } = createMains(
    {
      ...context,
      readTemplate,
      readTableTemplate,
      readRawParams,
    },
  )

  // A URL written as its row's main URL, every value as spelled but where a mark covers it, and a
  // main URL as itself. A main URL under `http` or another `www` is rewritten too. Any other
  // difference, a URL with credentials and a value or a port the main URL cannot keep give nothing.
  // A URL on the stand-in host is read under the origin, so the row checks see its host and base.
  const writeOwnMainUrl = (
    url: string,
    writeOptions: UrlWriteOptions | undefined,
    origin?: ReadOrigin,
  ): string | undefined => {
    const found = readTemplate(url, origin)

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

    const [main] = compiledRows[found.template.rowIndex]
    // The open tail of an alias is a value the main URL does not write, so it is dropped like one.
    const isTailDropped = found.template.isAlias && !main.checkNames.includes(openTailName)
    const rawRead = readRawParams(found, isTailDropped)

    if (!rawRead) {
      return
    }

    const mainUrl = writeMainUrl(found.template, found.tableUrl, rawRead)

    if (!mainUrl) {
      return
    }

    const isStrict = writeOptions?.encoding === 'strict'

    // A main URL that took its scheme or host from the URL is read back, even where it is the URL.
    const isAsRead = !isOriginFilled(found)

    if (!isStrict && isAsRead && mainUrl === sourceUrl.href) {
      return mainUrl
    }

    // A main URL that is the URL given reads as the URL did.
    const readBack = isAsRead && mainUrl === url ? found : readMainUrl(mainUrl, found, origin)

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
    // A strict URL that is the main URL is the URL read back.
    if (
      isStrict &&
      (!writtenUrl || (writtenUrl !== mainUrl && !readMainUrl(writtenUrl, readBack, origin)))
    ) {
      return
    }

    // A main URL is written as a URL parser writes it, a value moved into the host in lowercase,
    // so the main URL of a main URL is itself.
    return parseUrl(writtenUrl)?.href
  }

  const getMainUrl: UrlTable<Key, Row>['getMainUrl'] = (url, mainOptions) => {
    if (mainOptions?.base !== undefined || mainOptions?.isAnyHost) {
      return getRootedMainUrl(url, mainOptions)
    }

    return writeOwnMainUrl(url, mainOptions)
  }

  // Whether a URL is on a host some row reads, after the same `www` a read drops, whatever its
  // path.
  const isOwnHost: UrlTable<Key, Row>['isOwnHost'] = (url) => {
    const hostname = readHost(url)

    if (hostname === undefined) {
      return false
    }

    return claimed.some((candidate) => candidate.takesHost(hostname))
  }

  const { buildUrl, buildUrls, findHiddenRows } = createBuilds({
    ...context,
    readTemplate,
    readTableTemplate,
    isReadByNone,
    isSameRead,
  })

  // The table for one page: the scheme, a host of one placeholder and the tenant domain under
  // `hosts.tenant` come from the page URL, as `example.co.uk` for `alice.example.co.uk`. A value
  // the caller passes wins, so a caller passes the `base` the page names.
  const forSite: UrlTable<Key, Row>['forSite'] = (url) => {
    const parsedUrl = readTableUrl(url)?.url

    if (!parsedUrl) {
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
    getStandInMainUrl: writeOwnMainUrl,
    findHiddenRows,
  }
}

// The build of a table, run on its first read or build. A symbol key holds it, so a wrapper that
// spreads the table into its own object keeps it.
const tableBuild = Symbol('tableBuild')

type TableBuild = () => { findHiddenRows: () => Array<UrlHiddenRow<unknown>> }

const getTableBuild = (table: object): TableBuild | undefined => {
  return (table as { [tableBuild]?: TableBuild })[tableBuild]
}

// The host of each template of a read row, or the domain of the labels behind its last
// placeholder, then the `hosts` entries. A host of one placeholder, or one with a single label
// behind it, as `www.{domain}.com`, names no domain. Under `hostWww` a `www` host a row writes or
// `hosts.exact` lists reads without `www` too, so that host is listed beside it. A host without
// `www` needs no twin, as its `www` host ends in it after a dot.
const toTableHosts = (
  rows: Array<UrlRow>,
  parsedRows: Array<Array<ParsedTemplate>>,
  options: UrlTableOptions,
): UrlTable<string, UrlRow>['hosts'] => {
  const { hosts, lenient } = options
  const fixedHosts: Array<string> = []
  const rowHosts = parsedRows.flatMap((templates, rowIndex) => {
    if (rows[rowIndex].isBuildOnly) {
      return []
    }

    return templates.flatMap(({ host }) => {
      const labels = host.split('.')
      const lastPlaceholder = labels.findLastIndex((label) => label.includes('{'))
      const fixedLabels = labels.slice(lastPlaceholder + 1)

      if (lastPlaceholder === -1) {
        fixedHosts.push(host)
      }

      return fixedLabels.length > 1 ? [fixedLabels.join('.')] : []
    })
  })
  const entries = [...(hosts?.exact ?? []), ...(hosts?.subdomain ?? []), ...(hosts?.tenant ?? [])]
  const wwwHosts = lenient?.hostWww
    ? [...fixedHosts, ...(hosts?.exact ?? []).filter(isString)].filter((host) => {
        return host.startsWith('www.')
      })
    : []
  const bareHosts = wwwHosts.map((host) => host.slice('www.'.length))

  return [...new Set([...rowHosts, ...entries, ...bareHosts])]
}

// One table of URLs, keyed by what each row is. `buildUrl` writes a row's URL from the values a
// page gave, `buildUrls` lists every spelling of it, `readUrl` takes a URL back to its row and
// values, and `getMainUrl` writes a URL in its row's main spelling.
export const defineTable = <const Row extends UrlRow>(
  givenRows: Array<Row>,
  options: UrlTableOptions = {},
): UrlTable<Row['key'], Row> => {
  // Copied now, so an edit of a row or an option given before the first read changes no read.
  const rows = givenRows.map((row) => copyRow(row))
  const tableOptions: UrlTableOptions = {
    ...options,
    hosts: options.hosts && {
      exact: options.hosts.exact && [...options.hosts.exact],
      tenant: options.hosts.tenant && [...options.hosts.tenant],
      subdomain: options.hosts.subdomain && [...options.hosts.subdomain],
    },
    checks: options.checks && { ...options.checks },
    defaults: options.defaults && { ...options.defaults },
    lenient: options.lenient && {
      ...options.lenient,
      valueCase: Array.isArray(options.lenient.valueCase)
        ? [...options.lenient.valueCase]
        : options.lenient.valueCase,
    },
  }
  validateHostEntries(tableOptions.hosts)

  const parsedRows = rows.map(parseRow)

  validateTableRows(rows, tableOptions, parsedRows)
  validateDefaults(options.defaults, parsedRows.flat())

  // The templates are compiled on the first read or build, as most of a catalog's tables are never
  // used.
  let parts: TableParts<Row['key'], Row> | undefined
  const getParts = (): TableParts<Row['key'], Row> => {
    if (!parts) {
      parts = createTable({ rows, options: tableOptions, parsedRows })
    }

    return parts
  }
  const getTable = () => getParts().table
  const table: UrlTable<Row['key'], Row> & { [tableBuild]: TableBuild } = {
    [tableBuild]: getParts,
    rows: rows.map(copyRow),
    hosts: toTableHosts(rows, parsedRows, tableOptions),
    buildUrl: (key, values, buildOptions) => getTable().buildUrl(key, values, buildOptions),
    buildUrls: (key, values, buildOptions) => getTable().buildUrls(key, values, buildOptions),
    readUrl: (url, readOptions) => getTable().readUrl(url, readOptions),
    getMainUrl: (url, mainOptions) => getTable().getMainUrl(url, mainOptions),
    isOwnHost: (url) => getTable().isOwnHost(url),
    forSite: (url) => getTable().forSite(url),
  }

  return table
}

// The rows of a table a check refusal hides, each with a URL that shows it: an earlier row of
// another shape takes the URL and its check refuses it, so a table without `isFallThrough` never
// tries the row. A test asserts there are none.
export const findHiddenRows = <Key extends string, Row>(
  table: UrlTable<Key, Row>,
): Array<UrlHiddenRow<Row>> => {
  const hiddenRows = getTableBuild(table)?.().findHiddenRows() as
    | Array<UrlHiddenRow<Row>>
    | undefined

  return hiddenRows ?? []
}
