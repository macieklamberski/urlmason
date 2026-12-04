import { setDefaultTimeout } from 'bun:test'
import { make } from 'covertable'
import type fc from 'fast-check'
import type { UrlEncoding } from '../types.js'
import type { Configuration } from './types.js'

export const lenientMarks: Array<keyof Configuration> = [
  'textCase',
  'valueCase',
  'trailingSlash',
  'semicolonSeparator',
  'ampersandEntity',
  'pipeEscape',
  'hostWww',
  'tenantWww',
  'slashRun',
]

export const flags: Array<keyof Configuration> = [
  ...lenientMarks,
  'isFallThrough',
  'isQueryKept',
  'isFragmentKept',
  'isWwwTenant',
]

export const encodings: Array<UrlEncoding> = ['pretty', 'strict']

// Raise for a longer run, as `PROPERTY_RUNS=3000 bun test src/e2e`.
// biome-ignore lint/style/noProcessEnv: The run count is the one setting of the property suite.
export const numRuns = Number(process.env.PROPERTY_RUNS ?? 300)

// A property's time grows with its run count, and a CI runner takes several times as long as a
// laptop, so each test gets 60 ms a case in place of bun's fixed 5 seconds.
setDefaultTimeout(numRuns * 60)

// A fixed seed, so a run and its failure replay the same on CI. `random` explores new cases.
// biome-ignore lint/style/noProcessEnv: The seed is the other setting of the property suite.
export const givenSeed = process.env.PROPERTY_SEED ?? '20261202'
export const seed = givenSeed === 'random' ? undefined : Number(givenSeed)

export const runOptions: fc.Parameters<unknown> = { numRuns, maxSkipsPerRun: 1000, seed }

// Every triple of option values appears in at least one configuration.
export const configurations: Array<Configuration> = make(
  Object.fromEntries(flags.map((flag) => [flag, [false, true]])),
  { strength: 3 },
).map((row) => {
  return row as Configuration
})

export const tenantDomain = 'example.org'
export const exactHost = 'example.com'
export const subdomainHost = 'feeds.example.com'
export const unrelatedHost = 'static.example.com'
export const valueCaseNames = ['a', 'user']

export const fixedHosts = ['example.com', 'blog.example.com']
export const fixedSegments = ['feed', 'posts', 'rss.xml']
export const valueNames = ['a', 'b', 'c']
export const mapNames = ['utm', 'ref', 'lang']
export const keys = ['feed', 'page', 'post']

export const exactHostRegex = /^example\.com$/
export const placeholderRegex = /\{[?/+#]?([^}*]+)\*?\}/g
export const queryRegex = /\?[^#]*/
export const originPathRegex = /^([a-z]+:\/\/[^/?#]*)([^?#]*)/
export const httpsRegex = /^https:/

// Patterns the respelling properties cut a URL with.
export const unreservedRegex = /^[\w.~-]$/
export const originRegex = /^[^/]+\/\/[^/?#]+/
export const fragmentSplitRegex = /#(.*)/s
export const querySplitRegex = /\?(.*)/s
// The escape of `|` the pipe escape mark reads.
export const pipeEscapeRegex = /%7c/i

// The marks that rewrite the query.
export const queryMarks = ['semicolonSeparator', 'ampersandEntity']
