import { decodeFormPart, isAnyOf } from 'trousse'
import type { MapText } from './texts.js'

// One pair of a query: the text between two `&`, written back as it is.
export type Pair = {
  text: string
  // The text before the first `=` and the text behind it, undefined for a bare name such as `rss`.
  rawName: string
  rawValue?: string
  // The name as its part decodes it, `decodeFormPart` in a query. Two pairs under one name are one
  // parameter given twice.
  name: string
}

// A URL's href cut once. `search` holds a bare `?` and `hash` a bare `#`, which the `search` and
// `hash` of a URL leave out.
export type HrefParts = {
  search: string
  hash: string
}

// The query of a URL: its pairs, their names and values decoded, and the fragment as written, a
// bare `#` included.
export type UrlQuery = {
  pairs: Array<Pair>
  searchParams: URLSearchParams
  hash: string
}

// What follows `&` where HTML spells it as a character reference: `amp;`, `#38;` and `#x26;` with
// any zeros, `#38;` with its `#` percent-encoded, and a run of them in any order, as a URL
// HTML-escaped more than once spells `&` as `&amp;amp;` or `&amp;#038;`.
const entityRunSource = '(?:amp;|#0*38;|#[xX]0*26;|%230*38;)+'

const leadingQuestionMarkRegex = /^\?/
const entityRunRegex = new RegExp(`^${entityRunSource}`)
// The first `#` no entity holds starts the fragment, which is matched whole and kept as written.
const ampersandEntityRegex = new RegExp(`&${entityRunSource}|#.*`, 'gs')
// Inside a fragment a `#` is text, so only the entities are read.
const fragmentEntityRegex = new RegExp(`&${entityRunSource}`, 'gs')
const pairSeparatorRegex = /=(.*)/s
// A scheme and host with no path, where a parser reads the path `/` before a query.
const pathlessBaseRegex = /^[^/]+:\/\/[^/]+$/

export const cutHref = (url: URL): HrefParts => {
  const { href } = url
  const hashIndex = href.indexOf('#')
  const hashStart = hashIndex === -1 ? href.length : hashIndex
  const searchIndex = href.indexOf('?')
  // A `?` behind the `#` is the fragment's.
  const searchStart = searchIndex === -1 || searchIndex > hashStart ? hashStart : searchIndex

  return {
    search: href.slice(searchStart, hashStart),
    hash: href.slice(hashStart),
  }
}

// Whether a query name is one of the names in any case, its spaces kept: a server keeps them, so
// `alt ` from `alt+` is never `alt`.
export const isNameOf = (name: string, names: string | Array<string>): boolean => {
  return isAnyOf(name, names, (text) => text.toLowerCase())
}

export const isNamed = (pair: Pair, names: string | Array<string>): boolean => {
  return isNameOf(pair.name, names)
}

export const toPair = (text: string, decode: MapText = decodeFormPart): Pair => {
  const [rawName, rawValue] = text.split(pairSeparatorRegex)

  return { text, rawName, rawValue, name: decode(rawName) }
}

// Whether the text opens with what `&` reads as `&` under the ampersand mark, as `amp;b=2`.
export const isEntityText = (text: string): boolean => {
  return entityRunRegex.test(text)
}

// The name of each pair with no value, which a flag can take, and undefined for a pair with one.
export const toFlagNames = (pairs: Array<Pair>): Array<string | undefined> => {
  return pairs.map((pair) => (pair.rawValue ? undefined : pair.name))
}

// The query and fragment as written, with `&` and a run of entities behind it read as `&`. It reads
// the text before the fragment is cut, since the `#` of `&#038;` would start one.
export const readAmpersandEntities = (text: string): string => {
  return text.replace(ampersandEntityRegex, (match) => (match.startsWith('#') ? match : '&'))
}

// A fragment's text, with `&` and a run of entities behind it read as `&`, a `#` in it included.
export const readFragmentEntities = (text: string): string => {
  return text.replace(fragmentEntityRegex, '&')
}

// `;` between two pairs read as `&`, as some servers split a query.
export const readSemicolons = (pairs: Array<Pair>): Array<Pair> => {
  return pairs.flatMap((pair) => pair.text.split(';').map((text) => toPair(text)))
}

// A pair that ends in `=` with a value written behind it, as `id=` and `5` give `id=5`.
export const appendValue = (pair: Pair, valueText: string): Pair => {
  return {
    ...pair,
    text: `${pair.text}${valueText}`,
    rawValue: `${pair.rawValue ?? ''}${valueText}`,
  }
}

// The only reader of a query, given without its fragment. One leading `?` is dropped. An empty pair
// stays in the list, so a bare `?` is one empty pair and no query is no pair.
export const parseQuery = (search: string, decode: MapText = decodeFormPart): Array<Pair> => {
  if (!search) {
    return []
  }

  return search
    .replace(leadingQuestionMarkRegex, '')
    .split('&')
    .map((text) => toPair(text, decode))
}

// The pairs as they are, joined by `&`.
export const writePairs = (pairs: Array<Pair>): string => {
  return pairs.map((pair) => pair.text).join('&')
}

// The only writer of a query: the pairs as they are behind one `?`, and nothing for no pair.
export const writeQuery = (pairs: Array<Pair>): string => {
  if (pairs.length === 0) {
    return ''
  }

  return `?${writePairs(pairs)}`
}

// The only writer of a fragment of pairs behind its `#`. One of optional names alone, as `{&a,b}`,
// opens on `&` as RFC 6570 expands it, and is left out for no pair, as `{?a,b}` writes no `?`.
export const writeFragmentPairs = (pairs: Array<Pair>, isOptionalOnly: boolean): string => {
  if (!isOptionalOnly) {
    return `#${writePairs(pairs)}`
  }

  return pairs.length === 0 ? '' : `#&${writePairs(pairs)}`
}

// The names and values of the pairs, decoded. An empty pair holds neither.
export const toSearchParams = (
  pairs: Array<Pair>,
  decode: MapText = decodeFormPart,
): URLSearchParams => {
  const searchParams = new URLSearchParams()

  for (const pair of pairs) {
    if (pair.text) {
      searchParams.append(pair.name, decode(pair.rawValue ?? ''))
    }
  }

  return searchParams
}

export const toUrlQuery = (pairs: Array<Pair>, hash: string): UrlQuery => {
  return { pairs, searchParams: toSearchParams(pairs), hash }
}

// A query on a host with no path sits behind the slash of its root, as `example.com/?rss`.
export const writeBase = (base: string, pairs: Array<Pair>): string => {
  return pairs.length > 0 && pathlessBaseRegex.test(base) ? `${base}/` : base
}
