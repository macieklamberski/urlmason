import { getRegistrableDomain } from 'trousse'

export const nonAsciiLabelRegex = /\P{ASCII}/u

// A host that is its own registrable domain, as `example.com` and not `blog.example.com`.
export const isApexHost = (host: string): boolean => {
  return getRegistrableDomain(`https://${host}`) === host
}
