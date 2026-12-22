import { parseUrl } from 'trousse'
import type { UrlRow } from '../types.js'
import { dropTenantWww, isTenantLabelHost } from '../utils/hosts.js'
import { type TableUrl, toTableUrl } from '../utils/urls.js'
import type { RowTemplate, TableContext } from './context.js'
import type { Step } from './steps.js'

export type RewriteContext = Pick<
  TableContext<UrlRow>,
  'options' | 'lenient' | 'getAsGivenRegex' | 'getOptionalWwwRegex'
> & {
  claimed: Array<Pick<RowTemplate, 'takesHost' | 'isNamedHost'>>
  canTakeHost: (hostname: string) => boolean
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

// The rewrites of the host, as one `www` in front dropped.
export const hostRewrites: Array<Step<TableUrl, RewriteContext>> = [tenantWww, hostWww]
