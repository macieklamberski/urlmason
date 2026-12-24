import { decodePath, decodePercent, getHostname, parseHttpUrl, setKey } from 'trousse'
import { encodeParserText } from './escapes.js'
import { toWrittenOffset, trailingSlashRegex } from './paths.js'
import { cutHref, type MarkedQuery, parseQuery, toUrlQuery, type UrlQuery } from './queries.js'

// A URL as the templates read it: the host joined to the decoded path without its trailing slash,
// and the query, parsed by the first template that takes the host and path.
export type TableUrl = {
  url: URL
  // Read once, since every table asks for it and `URL` writes it anew on each read.
  hostname: string
  // The path as the templates read it, and joined to the host, decoded without its trailing slash.
  path: string
  hostPath: string
  // Whether the path ends in a slash, which `hostPath` leaves out.
  isSlashed: boolean
  query?: UrlQuery
  // The query as each set of marks splits it.
  markedQueries?: Record<string, MarkedQuery>
}

// The scheme and host of a page, and the tenant domain its host lives under.
export type SiteOrigin = {
  scheme: string
  host: string
  parent?: string
}

// The scheme, host and base an any-host read takes a URL under.
export type ReadOrigin = SiteOrigin & {
  base?: Array<string>
  // The base as the URL spells it.
  writtenBase?: Array<string>
}

// The names a template gives its scheme and its host.
export type OriginNames = {
  schemeName?: string
  hostName?: string
}

type ReadTableUrl = { url: string; tableUrl: TableUrl | undefined }

// A URL split as an any-host read takes it: its path segments, a base read off each, and the
// stand-in URL behind each base, written and parsed on first use.
export type RootedUrl = {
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
  // The origin behind each base, made on first use.
  origins: Array<ReadOrigin | undefined>
}

const captureRegex = /\(\?<p\d+>/g

// The host a row whose host is one placeholder is read on in any-host reads, with the path behind
// the base as its path.
export const standInOrigin = 'https://root.invalid'
// An install sits at most a few segments deep, and each base tried is one more pass over the URL.
const maxBasePathSegments = 8

// A placeholder in a template's shape: its name left out, its reach over several segments kept.
export const toShapePlaceholder = (_: string, name: string): string => {
  return name.endsWith('*') ? '{*}' : '{}'
}

export const toTableUrl = (url: URL): TableUrl => {
  const { hostname, pathname: path } = url

  return {
    url,
    hostname,
    path,
    hostPath: `${hostname}${decodePath(path)}`.replace(trailingSlashRegex, ''),
    isSlashed: path.endsWith('/'),
  }
}

// The query of a URL, parsed once: a URL no template takes the host and path of is never parsed.
export const readQuery = (tableUrl: TableUrl): UrlQuery => {
  if (!tableUrl.query) {
    const { search, hash } = cutHref(tableUrl.url)

    tableUrl.query = toUrlQuery(parseQuery(search), hash)
  }

  return tableUrl.query
}

// A URL's host and scheme under the names a template holds them in. A host is read with its port,
// as `forSite` fills it.
export const toUrlJobValues = (jobs: OriginNames, url: URL): Record<string, string> => {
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
export const toWrittenPathOffset = (tableUrl: TableUrl, offset: number): number | undefined => {
  return toWrittenOffset(tableUrl.path, offset - tableUrl.hostname.length)
}

// The query and fragment as the URL spells them, which a mark's rewrite of the query leaves alone.
export const readWrittenRest = (tableUrl: TableUrl): string => {
  const { search, hash } = cutHref(tableUrl.url)

  return `${search}${hash}`
}

const toReadTableUrl = (url: string): ReadTableUrl => {
  const parsedUrl = parseHttpUrl(url)

  if (!parsedUrl) {
    return { url, tableUrl: undefined }
  }

  // A host may end in the dot of the DNS root, as `example.com.`, which names the same host.
  const hostname = getHostname(parsedUrl)

  // A host of one dot, or one still ending in a dot, names no host a table reads.
  if (!hostname || hostname.endsWith('.')) {
    return { url, tableUrl: undefined }
  }

  parsedUrl.hostname = hostname

  // Node 22 keeps a `^` in a path, which newer parsers and a pretty build write as `%5E`.
  // Setting the path parses it again, so a path with nothing to escape is left as parsed.
  const parsedPath = parsedUrl.pathname
  const pathname = encodeParserText(parsedPath, 'path')

  if (pathname !== parsedPath) {
    parsedUrl.pathname = pathname
  }

  return { url, tableUrl: toTableUrl(parsedUrl) }
}

// Every table is asked about the same URL in turn, so the last URL read is kept for the next one.
let lastTableUrl: ReadTableUrl | undefined

export const readTableUrl = (url: string): TableUrl | undefined => {
  if (!lastTableUrl || lastTableUrl.url !== url) {
    lastTableUrl = toReadTableUrl(url)
  }

  return lastTableUrl.tableUrl
}

// Every table reads the same URL under any host in turn, so the last one split is kept.
let lastRootedUrl: RootedUrl | undefined

export const readRootedUrl = (url: string): RootedUrl | undefined => {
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
    origins: [],
  }

  return lastRootedUrl
}

// The URL on the stand-in host that holds the path behind the base, with the query and fragment.
// It is made the last URL read, so every table reads it parsed once.
export const toStandInUrl = (rootedUrl: RootedUrl, baseLength: number): string => {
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

// The scheme, host and base a read behind a base length gives the rows on one placeholder host,
// made once per URL. Every table reads under the same origin and none writes to it, so a match
// copies the base arrays it keeps.
export const toBaseOrigin = (rootedUrl: RootedUrl, baseLength: number): ReadOrigin => {
  const { parsedUrl, segments, bases, origins } = rootedUrl
  let origin = origins[baseLength]

  if (!origin) {
    // A base is the first segments of the path, with the empty one in front of its first slash,
    // and without the empty ones of a run of slashes.
    const base = bases.slice(1, baseLength).filter((segment) => segment)
    const writtenBase = segments.slice(1, baseLength).filter((segment) => segment)

    origin = {
      scheme: parsedUrl.protocol.slice(0, -1),
      host: parsedUrl.host,
      base: base.length > 0 ? base : undefined,
      writtenBase: base.length > 0 ? writtenBase : undefined,
    }
    origins[baseLength] = origin
  }

  return origin
}

// One pattern any of the patterns matches, so a table reads a URL on none of its rows at once.
export const joinRegexes = (regexes: Array<RegExp>): RegExp => {
  // A capture is named, and a name may appear once in a pattern.
  const sources = regexes.map((regex) => `(?:${regex.source.replace(captureRegex, '(?:')})`)

  // Rows that differ only in their query share one host and path pattern.
  return new RegExp([...new Set(sources)].join('|') || '(?!)', 'i')
}
