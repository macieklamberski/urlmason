import { isAnyOf } from 'trousse'
import type { MapText } from './texts.js'

// A list holds the slash in front of it, `{/name*}`, which the name leaves out.
export const placeholderRegex = /\{\/?([\w-]+\*?)\}/g
// A placeholder as written, kept by `split`.
export const placeholderTextRegex = /(\{\/?[\w-]+\*?\})/

// An escaped brace in a query value is fixed text, as `%7Bid%7D`. It is held as a private-use mark
// while the value is decoded, so no placeholder is read in it, and written back as the brace.
const escapedBraceRegex = /%7([bd])/gi
const braceMarkRegex = /[\uE000\uE001]/g

// The folder a site sits in, `{/base*}` behind the host.
export const basePlaceholder = '{/base*}'
// The open tail: `{/tail*}` at the end of a path, which checks see as the value `tail`.
export const openTailName = 'tail'
export const openTailSuffix = '{/tail*}'

export const markEscapedBraces: MapText = (text) => {
  return text.replace(escapedBraceRegex, (_escape, letter: string) => {
    return isAnyOf(letter, 'b') ? '\uE000' : '\uE001'
  })
}

export const unmarkBraces: MapText = (text) => {
  return text.replace(braceMarkRegex, (mark) => (mark === '\uE000' ? '{' : '}'))
}

// The names of the placeholders a text writes, a list's with its `*`, as `tags*` for `{/tags*}`.
export const toPlaceholderNames = (text: string): Array<string> => {
  if (!text.includes('{')) {
    return []
  }

  // Each placeholder without its braces and the slash of a list.
  return (text.match(placeholderRegex) ?? []).map((placeholder) => {
    return placeholder.slice(placeholder.startsWith('{/') ? 2 : 1, -1)
  })
}

export const isMultiSegment = (placeholder: string): boolean => {
  return placeholder.endsWith('*')
}

export const toBareName = (placeholder: string): string => {
  return isMultiSegment(placeholder) ? placeholder.slice(0, -1) : placeholder
}

// A path with the slash of each list moved in front of its brace, `/{name*}`, so it splits into
// its segments at every slash.
export const splitPath = (path: string): Array<string> => {
  return path.replaceAll('{/', '/{').split('/')
}

// A template text with each placeholder and each piece of text around one written anew. A list
// holds the slash in front of it, so a list written as nothing leaves out the slash too.
export const mapTemplate = (
  text: string,
  mapPlaceholder: MapText,
  mapLiteral: MapText = (literal) => literal,
): string => {
  return text
    .split(placeholderRegex)
    .map((piece, index) => {
      if (index % 2 === 0) {
        return mapLiteral(piece)
      }

      const value = mapPlaceholder(piece)

      return isMultiSegment(piece) && value ? `/${value}` : value
    })
    .join('')
}

// A text split at its placeholders, its fixed text as `mapLiteral` writes it.
export const toPieces = (text: string, mapLiteral: MapText): Array<string> => {
  return text.split(placeholderRegex).map((piece, index) => {
    return index % 2 === 1 ? piece : mapLiteral(piece)
  })
}
