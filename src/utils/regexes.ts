import { escapeRegex, toPercentEscape } from 'trousse'
import { singleEscapeRegex } from './escapes.js'
import type { MapText } from './texts.js'

// A backreference, as `\1` or `\k<name>`, and a named group, as `(?<name>`.
export const groupReferenceRegex = /(?<!\\)(?:\\\\)*\\(?:[1-9]|k<)|\(\?<(?![=!])/
const hexLetterRegex = /[a-f]/i
const slashesRegex = /\/+/
// A character a path holds raw with the meaning of its escape: printable, and no `/`, `?`, `#` or
// `%`, which split or end the path or open an escape.
const pathTextRegex = /^[!-~]$(?<![/?#%])/

// A `%` that opens no escape, as a template's stray `%` reads in a URL.
const strayPercentSource = '(?:%25|%(?![0-9A-Fa-f]{2}))'

// The alternatives of a pattern outside any group or class, as `^\d+$` and `^x$` of `^\d+$|^x$`.
export const splitAlternatives = (source: string): Array<string> => {
  const alternatives: Array<string> = []
  let alternative = ''
  let depth = 0
  let isInClass = false

  for (let index = 0; index < source.length; index++) {
    const character = source[index]
    // An escape is taken whole, so `\|` and `\(` stay text.
    const piece = character === '\\' ? source.slice(index, index + 2) : character

    index += piece.length - 1

    if (character === '|' && depth === 0 && !isInClass) {
      alternatives.push(alternative)
      alternative = ''

      continue
    }

    alternative += piece

    if (isInClass) {
      isInClass = character !== ']'

      continue
    }

    if (character === '[') {
      isInClass = true
    }

    if (character === '(') {
      depth += 1
    }

    if (character === ')') {
      depth -= 1
    }
  }

  return [...alternatives, alternative]
}

// A part of at most `maxLength` characters up to the end, or up to the next of the stops.
export const toLengthGuard = (maxLength: number, stops?: string): string => {
  if (!stops) {
    return `(?=[^]{0,${maxLength}}$)`
  }

  return `(?=[^${stops}]{0,${maxLength}}(?:[${stops}]|$))`
}

// A hex digit of an escape in either case, as RFC 3986 reads `%c3` and `%C3` as one escape.
const toHexDigitSource = (digit: string): string => {
  return hexLetterRegex.test(digit) ? `[${digit.toUpperCase()}${digit.toLowerCase()}]` : digit
}

// Fixed text as a pattern that takes each of its escapes in either case of hex.
export const toLiteralSource = (text: string): string => {
  return text
    .split(singleEscapeRegex)
    .map((piece, index) => {
      if (index % 2 === 0) {
        return escapeRegex(piece)
      }

      return `%${toHexDigitSource(piece[1])}${toHexDigitSource(piece[2])}`
    })
    .join('')
}

// A character's escape in either case of hex, as `%3[aA]` for `:`.
const toEscapeSource = (character: string): string => {
  const hex = toPercentEscape(character).slice(1)

  return `%${toHexDigitSource(hex[0])}${toHexDigitSource(hex[1])}`
}

// Fixed text as a pattern that also takes each character as its escape, a slash only with
// `isSlashEscapable`, since a path reads `%2F` as no separator. A case free one takes a letter's
// escape in either case too, as `%54` and `%74` for `t`.
export const toEscapedLiteralSource = (
  text: string,
  isCaseFree: boolean,
  isSlashEscapable: boolean,
): string => {
  return text
    .split(singleEscapeRegex)
    .map((piece, index) => {
      // A `%25` the template writes for its own stray `%` takes that `%` too. A path reads an
      // escape and its character the same, as `%2B` and `+`, but for what splits or ends it.
      if (index % 2 === 1) {
        const character = String.fromCharCode(Number.parseInt(piece.slice(1), 16))

        if (piece === '%25') {
          return strayPercentSource
        }

        return isSlashEscapable || !pathTextRegex.test(character)
          ? toLiteralSource(piece)
          : `(?:${toLiteralSource(piece)}|${escapeRegex(character)})`
      }

      return [...piece]
        .map((character) => {
          if (character === '/' && !isSlashEscapable) {
            return character
          }

          const cases = isCaseFree
            ? [...new Set([character.toLowerCase(), character.toUpperCase()])]
            : [character]
          const escapes = cases.map(toEscapeSource)

          return `(?:${[escapeRegex(character), ...escapes].join('|')})`
        })
        .join('')
    })
    .join('')
}

// Fixed text as a pattern, with each run of slashes taking one or more under the slash run mark.
export const toRunSource = (text: string, toSource: MapText, isSlashRun: boolean): string => {
  return isSlashRun ? text.split(slashesRegex).map(toSource).join('/+') : toSource(text)
}
