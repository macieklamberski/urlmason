import { parseUrl } from 'trousse'
import type { UrlRow } from '../types.js'
import { dropTenantWww, isTenantLabelHost } from '../utils/hosts.js'
import {
  cutHref,
  parseQuery,
  readAmpersandEntities,
  readSemicolons,
  toUrlQuery,
} from '../utils/queries.js'
import type { MapText } from '../utils/texts.js'
import { readQuery, type TableUrl, toTableUrl } from '../utils/urls.js'
import type { RowTemplate, TableContext } from './context.js'
import type { Step, StepMark } from './steps.js'

export type RewriteContext = Pick<
  TableContext<UrlRow>,
  'options' | 'lenient' | 'getAsGivenRegex' | 'getOptionalWwwRegex'
> & {
  claimed: Array<Pick<RowTemplate, 'takesHost' | 'isNamedHost'>>
  canTakeHost: (hostname: string) => boolean
}

// The marks whose rewrite changes the query, which a rest value reads as the URL spells it.
export const queryRewriteMarks: Array<StepMark> = ['ampersandEntity', 'semicolonSeparator']

// A host no row takes is none of the rows, so the query is never read for the marks.
const takesHostPath = (tableUrl: TableUrl, context: RewriteContext): boolean => {
  if (!context.canTakeHost(tableUrl.hostname)) {
    return false
  }

  return (
    context.getAsGivenRegex().test(tableUrl.hostPath) ||
    context.getOptionalWwwRegex().test(tableUrl.hostPath)
  )
}

export const tenantWww: Step<TableUrl, RewriteContext> = {
  mark: 'tenantWww',
  run: (tableUrl, context) => {
    return dropTenantWww(tableUrl, context.options)
  },
}

// A URL whose `www` host only the host `www` mark reads, as `www.example.com` for a row that
// writes or lists `example.com`, is read on the host without `www`, so its values, checks and
// main URL hold the host the rows name. A host a row writes or lists itself stays as given.
export const hostWww: Step<TableUrl, RewriteContext> = {
  mark: 'hostWww',
  run: (tableUrl, context) => {
    const { hostname } = tableUrl
    const takesAsGiven = (
      host: string,
      candidates: Array<Pick<RowTemplate, 'takesHost'>>,
    ): boolean => {
      return (
        context.canTakeHost(host) &&
        candidates.some((candidate) => candidate.takesHost(host, false))
      )
    }

    if (!hostname.startsWith('www.') || takesAsGiven(hostname, context.claimed)) {
      return tableUrl
    }

    const bareHost = hostname.slice('www.'.length)

    // `www` in front of a tenant's host is the tenant `www` mark's to read.
    const isTenantHost = isTenantLabelHost(bareHost, context.options)
    const namedHosts = context.claimed.filter((candidate) => candidate.isNamedHost)
    const isTaken = !isTenantHost && takesAsGiven(bareHost, namedHosts)
    const url = isTaken ? parseUrl(tableUrl.url.href) : undefined

    if (!url) {
      return tableUrl
    }

    url.hostname = bareHost

    return toTableUrl(url)
  },
}

// The fragment as the query marks read it, where the fragment pairs mark reads it as pairs.
const readFragment = (hash: string, context: RewriteContext, read: MapText): string => {
  return context.lenient.fragmentPairs === true && hash ? `#${read(hash.slice(1))}` : hash
}

// Under the ampersand mark the server sees the query with `&`, so the pairs and the fragment are
// the ones of the query with `&amp;`, `&#038;` and their kin read as `&`.
export const ampersandEntity: Step<TableUrl, RewriteContext> = {
  mark: 'ampersandEntity',
  run: (tableUrl, context) => {
    if (!takesHostPath(tableUrl, context)) {
      return tableUrl
    }

    const { search, hash } = cutHref(tableUrl.url)
    const written = `${search}${hash}`
    const read = readAmpersandEntities(written)
    const [query] = read.split('#', 1)
    const readHash = readFragment(read.slice(query.length), context, readAmpersandEntities)

    if (`${query}${readHash}` === written) {
      return tableUrl
    }

    return { ...tableUrl, query: toUrlQuery(parseQuery(query), readHash) }
  },
}

export const semicolonSeparator: Step<TableUrl, RewriteContext> = {
  mark: 'semicolonSeparator',
  run: (tableUrl, context) => {
    if (!takesHostPath(tableUrl, context)) {
      return tableUrl
    }

    const { pairs, hash } = readQuery(tableUrl)
    const readHash = readFragment(hash, context, (text) => text.replaceAll(';', '&'))

    if (!pairs.some((pair) => pair.text.includes(';')) && readHash === hash) {
      return tableUrl
    }

    return { ...tableUrl, query: toUrlQuery(readSemicolons(pairs), readHash) }
  },
}

// A fragment of pairs that opens with `?`, as `#?secret=abc&t=30`, is read without it.
export const fragmentQuestionMark: Step<TableUrl, RewriteContext> = {
  mark: 'fragmentPairs',
  run: (tableUrl) => {
    const { pairs, hash } = readQuery(tableUrl)

    if (!hash.startsWith('#?')) {
      return tableUrl
    }

    return { ...tableUrl, query: toUrlQuery(pairs, `#${hash.slice(2)}`) }
  },
}

// The rewrites of the host, as one `www` in front dropped.
export const hostRewrites: Array<Step<TableUrl, RewriteContext>> = [tenantWww, hostWww]

// The `www` rewrites go first, so the query rewrites test the host the rows name.
export const urlRewrites: Array<Step<TableUrl, RewriteContext>> = [
  ...hostRewrites,
  ampersandEntity,
  semicolonSeparator,
  fragmentQuestionMark,
]
