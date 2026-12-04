import { escapeRegex } from 'trousse'
import { mapEscapes } from './escapes.js'
import type { MapText } from './texts.js'

// A backreference, as `\1` or `\k<name>`, and a named group, as `(?<name>`.
export const groupReferenceRegex = /(?<!\\)(?:\\\\)*\\(?:[1-9]|k<)|\(\?<(?![=!])/
// The end anchor, a `$` behind an even run of backslashes, as in `^\d+$` and `^a\\$`, not `^a\$`.
export const endAnchorRegex = /(?<=(?<!\\)(?:\\\\)*)\$$/
const hexLetterRegex = /[a-f]/i
export const slashesRegex = /\/+/
// An escape that takes the same text under either case flag, as `\d`, `\W` and `\.`.
const caseFreeEscapeRegex = /\\[bBdDsSwW]|\\[^a-zA-Z]/g
// A letter, or an escape left that may spell one.
const casedSourceRegex = /\p{L}|\\/u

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

// An escape as a pattern that takes it in either case of hex.
const toTripletSource = (triplet: string): string => {
  return `%${toHexDigitSource(triplet[1])}${toHexDigitSource(triplet[2])}`
}

// Fixed text as a pattern that takes each of its escapes in either case of hex.
export const toLiteralSource = (text: string): string => {
  return mapEscapes(text, escapeRegex, toTripletSource)
}

// A character as the `i` flag without `u` compares it: in uppercase, unless that is two characters,
// as for `ß`, or turns a character past ASCII into an ASCII one, as `ſ` into `S`.
const toFoldedCharacter = (character: string): string => {
  const upper = character.toUpperCase()
  const isAsciiMade = character.charCodeAt(0) > 127 && upper.charCodeAt(0) <= 127

  return upper.length !== 1 || isAsciiMade ? character : upper
}

// The characters of the first plane that the `i` flag folds to another one, by what it folds them
// to, as `µ` and `μ` for `Μ`, built on first use. A character it folds to itself is left out.
let foldedCharacters: Map<string, Array<string>> | undefined

const getFoldedCharacters = (): Map<string, Array<string>> => {
  if (!foldedCharacters) {
    foldedCharacters = new Map()

    for (let code = 0; code <= 0xffff; code++) {
      const character = String.fromCharCode(code)
      const folded = toFoldedCharacter(character)

      if (folded === character) {
        continue
      }

      const characters = foldedCharacters.get(folded)

      if (characters) {
        characters.push(character)
      } else {
        foldedCharacters.set(folded, [character])
      }
    }
  }

  return foldedCharacters
}

// A character as a pattern that takes every character the `i` flag folds alike, the character
// itself first. One the flag folds with no other, as `ß`, stays as written.
const toCaseFreeCharacterSource = (character: string): string => {
  const folded = toFoldedCharacter(character)
  const group = [...(getFoldedCharacters().get(folded) ?? [])]

  if (toFoldedCharacter(folded) === folded) {
    group.push(folded)
    group.sort((left, right) => left.charCodeAt(0) - right.charCodeAt(0))
  }

  const others = group.filter((other) => other !== character)

  if (others.length === 0) {
    return escapeRegex(character)
  }

  return `[${character}${others.join('')}]`
}

// Fixed text as a pattern that takes it in any letter case without the `i` flag, as `[pP]` for `p`.
export const toCaseFreeLiteralSource = (text: string): string => {
  return mapEscapes(
    text,
    (piece) => [...piece].map(toCaseFreeCharacterSource).join(''),
    toTripletSource,
  )
}

// Whether a pattern spells a letter, which a regex with the `i` flag takes in either case. An
// escape such as `\d` takes no letter, and one such as `\x41` may.
export const isCasedSource = (source: string): boolean => {
  return casedSourceRegex.test(source.replace(caseFreeEscapeRegex, ''))
}

// Fixed text as a pattern, with each run of slashes taking one or more under the slash run mark.
export const toRunSource = (text: string, toSource: MapText, isSlashRun: boolean): string => {
  return isSlashRun ? text.split(slashesRegex).map(toSource).join('/+') : toSource(text)
}
