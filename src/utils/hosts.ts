import {
  escapeRegex,
  getRegistrableDomain,
  isAnyOf,
  isFunction,
  isHostOf,
  isString,
  parseUrl,
} from 'trousse'
import type { UrlHostCheck, UrlTableOptions } from '../types.js'
import { endAnchorRegex, groupReferenceRegex, splitAlternatives } from './regexes.js'
import { type TableUrl, toTableUrl } from './urls.js'

export type HostEntry = string | RegExp | UrlHostCheck

type ListedHostAnswer = {
  askedHost: string
  isWwwDropped: boolean
  isListed: boolean
}

export const nonAsciiLabelRegex = /\P{ASCII}/u
const startAnchorRegex = /^\^/
// Escapes that match the same text under either case flag, as `\d`, `\W` and `\.`.
const caseFreeEscapeRegex = /\\[bBdDsSwW]|\\[^a-zA-Z]/g
// A capital, or an escape left that spells a letter, as `\x41`.
const capitalSourceRegex = /[A-Z]|\\/

const anyDomainSource = '[^./]+(?:\\.[^./]+)+'
export const anyHostSource = '[^/]+'

// A host that is its own registrable domain, as `example.com` and not `blog.example.com`.
export const isApexHost = (host: string): boolean => {
  return getRegistrableDomain(`https://${host}`) === host
}

// A pattern's source without the escapes the case flag leaves alone.
const toCasedSource = (pattern: RegExp): string => {
  return pattern.source.replace(caseFreeEscapeRegex, '')
}

// A function, or a pattern whose flags, groups or capitals would change in the joined host regex,
// which `isListedHost` tests as written after the match. A host is lowercase in every regex, and
// the joined ones differ in their `i` flag, so a capital matches only under the pattern's own flag.
export const isTestedEntry = (entry: HostEntry): boolean => {
  if (isString(entry)) {
    return false
  }

  return (
    isFunction(entry) ||
    !isAnyOf(entry.flags, ['', 'i']) ||
    groupReferenceRegex.test(entry.source) ||
    capitalSourceRegex.test(toCasedSource(entry))
  )
}

// A pattern as a regex source without its anchors. Each alternative loses its own anchors, so
// `^\d+$|^x$` reads as `\d+|x` inside the group.
const toPatternSource = (pattern: RegExp): string => {
  const alternatives = splitAlternatives(pattern.source).map((alternative) => {
    return alternative.replace(startAnchorRegex, '').replace(endAnchorRegex, '')
  })

  return `(?:${alternatives.join('|')})`
}

// A host or domain entry as a regex source: a string as a literal, a pattern without its anchors,
// and a tested entry as any host, as it may take `localhost`, an IP address or `[::1]`.
export const toEntrySource = (entry: HostEntry): string => {
  if (isString(entry)) {
    return escapeRegex(entry)
  }

  if (isFunction(entry) || isTestedEntry(entry)) {
    return anyHostSource
  }

  return toPatternSource(entry)
}

// A check pattern as the source that splits a part two values share. A host is lowercase, so a host
// pattern that spells a capital is tested after the match, but a value keeps its case, so a check
// that spells one splits by its own source. Only a group reference, which would point elsewhere in
// the joined regex, makes a check split as any domain.
export const toSplitSource = (check: RegExp): string => {
  return groupReferenceRegex.test(check.source) ? anyDomainSource : toPatternSource(check)
}

const statefulFlagsRegex = /[gy]/g
const wholeHostPatterns = new WeakMap<RegExp, RegExp>()

// A host pattern as one that takes the whole host, with or without its own anchors, so
// `/Example\.com/i` takes `example.com` and not `example.com.example.net`, as it does in the
// joined host regex.
const toWholeHostPattern = (pattern: RegExp): RegExp => {
  const known = wholeHostPatterns.get(pattern)

  if (known) {
    return known
  }

  const flags = pattern.flags.replace(statefulFlagsRegex, '')
  const wholeHostRegex = new RegExp(`^${toPatternSource(pattern)}$`, flags)
  wholeHostPatterns.set(pattern, wholeHostRegex)

  return wholeHostRegex
}

export const isListedIn = (value: string, entries: Array<HostEntry> = []): boolean => {
  return entries.some((entry) => {
    if (isFunction(entry)) {
      return entry(value)
    }

    return isHostOf(`https://${value}`, isString(entry) ? entry : toWholeHostPattern(entry))
  })
}

// The host or its nearest parent domain an entry lists, tried as `a.b.example.com`, then
// `b.example.com`, `example.com` and `com`.
export const getListedDomain = (host: string, entries?: Array<HostEntry>): string | undefined => {
  let start = 0

  while (start !== -1) {
    const domain = host.slice(start)

    if (isListedIn(domain, entries)) {
      return domain
    }

    const dot = host.indexOf('.', start)

    start = dot === -1 ? -1 : dot + 1
  }
}

// Whether a table reads a host it writes or lists with or without `www` in front.
export const hasHostWwwMark = (options: UrlTableOptions): boolean => {
  return options.lenient?.hostWww === true
}

// A host as a host entry or a row's host is compared without `www`: one label dropped, so
// `www.www.example.com` is `www.example.com`, and none from a host of two labels, as `www.com`.
export const dropWww = (host: string): string => {
  if (!host.startsWith('www.') || !host.includes('.', 'www.'.length)) {
    return host
  }

  return host.slice('www.'.length)
}

// Whether a host is one label under a tenant domain, as `alice.example.com` under `example.com`.
export const isTenantLabelHost = (host: string, options: UrlTableOptions): boolean => {
  return isListedIn(host.slice(host.indexOf('.') + 1), options.hosts?.tenant)
}

// A URL whose host is `www` in front of a tenant label, as `www.alice.example.com`, read on the
// tenant's host `alice.example.com` under the tenant `www` mark. A tenant domain's certificate
// covers one label, so only the host without `www` serves the tenant, and the main URL writes it.
export const dropTenantWww = (tableUrl: TableUrl, options: UrlTableOptions): TableUrl => {
  // One `www` only, so `www.www.example.com` is the tenant `www` where `www` can be a tenant.
  const isWwwFirst = tableUrl.hostname.startsWith('www.')
  const bareHost = isWwwFirst ? tableUrl.hostname.slice('www.'.length) : tableUrl.hostname
  const isTenantWww =
    options.lenient?.tenantWww === true && isWwwFirst && isTenantLabelHost(bareHost, options)
  const url = isTenantWww ? parseUrl(tableUrl.url.href) : undefined

  if (!url) {
    return tableUrl
  }

  url.hostname = bareHost

  return toTableUrl(url)
}

// The answer depends only on the host, the `www` mark and the hosts and `isWwwTenant` of the
// options, which a table copies when it is defined and never writes. Every template of a table asks
// about the same host in turn, so each table keeps its last answer, keyed on its options object.
const lastListedHosts = new WeakMap<UrlTableOptions, ListedHostAnswer>()

const readListedHost = (host: string, options: UrlTableOptions, isWwwDropped: boolean): boolean => {
  const bareHost = dropWww(host)
  const isWwwLabel = host !== bareHost
  const isTenantHost =
    (!isWwwLabel || options.isWwwTenant === true) && isTenantLabelHost(host, options)

  return (
    isListedIn(host, options.hosts?.exact) ||
    (isWwwDropped && isListedIn(bareHost, options.hosts?.exact)) ||
    isTenantHost ||
    getListedDomain(host, options.hosts?.subdomain) !== undefined
  )
}

// Whether a host, with or without `www`, is an exact host, one label under a tenant domain, or a
// subdomain entry or any host under one. `www` is a tenant's label only where it can be a tenant,
// and `www` in front of a tenant is the tenant `www` mark's, which reads the URL without it first.
export const isListedHost = (
  host: string,
  options: UrlTableOptions,
  isWwwDropped = hasHostWwwMark(options),
): boolean => {
  const last = lastListedHosts.get(options)

  if (last?.askedHost === host && last.isWwwDropped === isWwwDropped) {
    return last.isListed
  }

  const isListed = readListedHost(host, options, isWwwDropped)

  lastListedHosts.set(options, { askedHost: host, isWwwDropped, isListed })

  return isListed
}
