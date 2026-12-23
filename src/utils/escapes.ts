import { decodePercent, getSequenceLength, toPercentEscape } from 'trousse'
import type { UrlEncoding } from '../types.js'
import { type MapText, toAsciiLowerCaseText, toFoldedCharacter } from './texts.js'

const tripletRegex = /^%[0-9a-f]{2}$/i
// An escape, kept by `split`.
export const singleEscapeRegex = /(%[0-9a-f]{2})/i
// A run of escapes, as `%E0%A4%85`, kept by `split`.
const escapeRunRegex = /((?:%[0-9a-f]{2})+)/i
const percentEscapeRegex = /%[0-9a-f]{2}/gi
// The escapes of a character of two or three bytes, as `%C3%A9`.
const characterEscapesRegex = /%[cd][0-9a-f]%[89ab][0-9a-f]|%e[0-9a-f](?:%[89ab][0-9a-f]){2}/gi
// A character of RFC 3986's unreserved set.
const unreservedRegex = /^[\w\-.~]$/
// A character a path holds raw with the meaning of its escape: printable, and no `/`, `?`, `#` or
// `%`, which split or end the path or open an escape.
const pathTextRegex = /^[!-~]$(?<![/?#%])/
// An escape, or any other character.
const textUnitRegex = /%[0-9a-f]{2}|./gisu
const slashRunRegex = /\/{2,}/g
// An ASCII character outside RFC 3986's unreserved set.
const otherAsciiRegex = /^[^\w\-.~\P{ASCII}]$/u
// A lone surrogate has no UTF-8 form and stays as given. A control character is no URL character,
// so it is encoded with the rest.
const nonAsciiRegex = /[^\p{ASCII}\p{Cs}]+|\p{Cc}+/gu
// The characters `encodeURIComponent` leaves that RFC 6570 encodes outside the unreserved set.
const subDelimiterRegex = /[!'()*]/g

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()
const strictTextDecoder = new TextDecoder('utf-8', { fatal: true })

// The bytes a text writes, each escape as its byte.
const toTextBytes = (text: string): Uint8Array => {
  const bytes = text.split(singleEscapeRegex).flatMap((piece, index) => {
    return index % 2 === 1 ? [Number.parseInt(piece.slice(1), 16)] : [...textEncoder.encode(piece)]
  })

  return new Uint8Array(bytes)
}

// Text decoded to the bytes it writes and read as UTF-8, so a byte no character holds reads as
// U+FFFD, as `URLSearchParams` decodes it, and `%E9` and `%EF%BF%BD` read the same.
export const toDecodedText = (text: string): string => {
  // A text with no escape decodes as written, but a lone surrogate as U+FFFD and a leading U+FEFF
  // dropped as a byte order mark.
  if (!text.includes('%') && text.charCodeAt(0) !== 0xfeff) {
    return text.toWellFormed()
  }

  return textDecoder.decode(toTextBytes(text))
}

// Whether every escape of a text decodes to a UTF-8 character.
export const isUtf8Text = (text: string): boolean => {
  try {
    strictTextDecoder.decode(toTextBytes(text))

    return true
  } catch {
    return false
  }
}

// A text with each plain piece and each escape, as `%2F`, written anew.
export const mapEscapes = (text: string, mapText: MapText, mapEscape: MapText): string => {
  return text
    .split(singleEscapeRegex)
    .map((piece, index) => (index % 2 === 0 ? mapText(piece) : mapEscape(piece)))
    .join('')
}

// The character an escape of one byte writes, as `/` for `%2F`.
const toEscapedCharacter = (triplet: string): string => {
  return String.fromCharCode(Number.parseInt(triplet.slice(1), 16))
}

// A value in lowercase, with its percent escapes as written but those of an unreserved character,
// which RFC 3986 makes the same as the character, so `AB%44C` is `abdc`, as `ABDC` is.
export const toLowerCaseValue = (value: string): string => {
  const toLowerCaseEscape: MapText = (triplet) => {
    const character = toEscapedCharacter(triplet)

    return unreservedRegex.test(character) ? character.toLowerCase() : triplet
  }

  return mapEscapes(value, toAsciiLowerCaseText, toLowerCaseEscape)
}

// The text at an index of a segment that decodes on its own: a character, or the escapes of one.
export const toDecodedUnit = (segment: string, index: number): string => {
  const triplet = segment.slice(index, index + 3)

  if (!tripletRegex.test(triplet)) {
    return segment[index]
  }

  const length = getSequenceLength(Number.parseInt(triplet.slice(1), 16)) * 3
  const sequence = segment.slice(index, index + length)
  const decoded = decodePercent(sequence)

  // An escape that opens no character of its own is kept as written, alone.
  return length === 0 || decoded === sequence || [...decoded].length > 1 ? triplet : sequence
}

// A run of escapes with each unreserved or non-ASCII character it holds written by `encode`. RFC
// 3986 makes an escape the same as its character only for those, so `%2B` stays, since a server
// reads `c%2B%2B` and `c++` as different paths. An escape that decodes to no character, as `%E0%A4`
// of a cut-off `अ`, stays as written, as `{+x}` keeps it.
const encodeEscapeRun = (run: string, encode: MapText, keptRegex: RegExp): string => {
  let written = ''
  let index = 0

  while (index < run.length) {
    const unit = toDecodedUnit(run, index)
    // decodePercent keeps an escape that opens no character as written.
    const decoded = decodePercent(unit)
    const isKept = decoded === unit || keptRegex.test(decoded)

    // A kept escape of a character is written in uppercase hex, as `encode` writes one.
    const keptUnit = decoded === unit ? unit : unit.toUpperCase()

    written += isKept ? keptUnit : encode(decoded)
    index += unit.length
  }

  return written
}

// A value with its valid escapes decoded and written again by `encode`, but those of a character
// `keptRegex` takes, so `%7E` and `~` are one value. By default that is every ASCII character
// outside the unreserved set, so a URL read and built again is the URL it was.
export const encodeDecoded = (
  value: string,
  encode: MapText,
  keptRegex: RegExp = otherAsciiRegex,
): string => {
  return value
    .split(escapeRunRegex)
    .map((piece, index) => {
      return index % 2 === 0 ? encode(piece) : encodeEscapeRun(piece, encode, keptRegex)
    })
    .join('')
}

// A value as RFC 6570 writes it: every character outside the unreserved set encoded, `%` too.
export const encodeStrictValue = (value: string): string => {
  return encodeURIComponent(value).replace(subDelimiterRegex, toPercentEscape)
}

// The parts of a URL a text is spelled for. A query name is a query value that also escapes `=`,
// and a fragment pair and its name are the same in a fragment.
export type SpelledPart =
  'path' | 'fragment' | 'query' | 'queryName' | 'fragmentPair' | 'fragmentPairName'

// What a parser escapes in each part: the URL standard's percent-encode sets, and `\` it reads as
// `/` in a path. See: https://url.spec.whatwg.org/#path-percent-encode-set.
const parserCharacters = { path: ' "<>\\^`{}', fragment: ' "<>`', query: ` "<>'` }
// A value also escapes what changes a server's read: `#`, `%` and `+`, read as a space, everywhere,
// `/`, `?` and `\` in a path or a fragment, `&` in a query or a pair and `=` in a name.
const valueCharacters = {
  path: `${parserCharacters.path}#%+/?`,
  fragment: `${parserCharacters.fragment}#%+/?\\`,
  query: `${parserCharacters.query}#%&+`,
  queryName: `${parserCharacters.query}#%&+=`,
  fragmentPair: `${parserCharacters.fragment}#%&+`,
  fragmentPairName: `${parserCharacters.fragment}#%&+=`,
}
// The characters RFC 3986 keeps out of a path, a query and a fragment, as `[` and `|`, which a
// strict build escapes in a template's text.
const unsafeTextRegex = /[^\w%.~!$&'()*+,;=:@/?-]/g
// The ASCII characters outside RFC 6570's unreserved and reserved sets, but the control ones.
const unreservedOtherRegex = /[^\w\-.~:/?#[\]@!$&'()*+,;=\P{ASCII}\p{Cc}]/gu
const strayPercentRegex = /%(?![0-9a-f]{2})/gi
export const reservedEndRegex = /[?#]/
const hashRegex = /#/
const leadingQuestionMarkRegex = /^\?/
// The characters with a meaning inside a regex character class.
const classSyntaxRegex = /[\\\]^-]/g
// The parts whose raw `+` reads as a space: the query and fragment pairs, which read as a query.
const spacedParts = ['query', 'queryName', 'fragmentPair', 'fragmentPairName']

const toCharacterSource = (characters: string): string => {
  return `[\\0-\\x20\\x7F${characters.replace(classSyntaxRegex, '\\$&')}]`
}
const toCharacterRegexes = (characters: string) => {
  const source = toCharacterSource(characters)

  return { one: new RegExp(`^${source}$`), every: new RegExp(source, 'g') }
}
const parserRegexes = {
  path: toCharacterRegexes(parserCharacters.path),
  fragment: toCharacterRegexes(parserCharacters.fragment),
  query: toCharacterRegexes(parserCharacters.query),
}
// A template's own text keeps every raw character but a parser's and a stray `%`.
const textRegexes = {
  path: toCharacterRegexes(`${parserCharacters.path}%`),
  fragment: toCharacterRegexes(`${parserCharacters.fragment}%`),
  query: toCharacterRegexes(`${parserCharacters.query}%`),
  queryName: toCharacterRegexes(`${parserCharacters.query}%`),
  fragmentPair: toCharacterRegexes(`${parserCharacters.fragment}%`),
  fragmentPairName: toCharacterRegexes(`${parserCharacters.fragment}%`),
}
const valueRegexes = {
  path: toCharacterRegexes(valueCharacters.path),
  fragment: toCharacterRegexes(valueCharacters.fragment),
  query: toCharacterRegexes(valueCharacters.query),
  queryName: toCharacterRegexes(valueCharacters.queryName),
  fragmentPair: toCharacterRegexes(valueCharacters.fragmentPair),
  fragmentPairName: toCharacterRegexes(valueCharacters.fragmentPairName),
}

export const isSpacedPart = (part: SpelledPart): boolean => {
  return spacedParts.includes(part)
}

// Text with each character a regex takes escaped, and every character outside ASCII.
const escapeCharacters = (text: string, regex: RegExp): string => {
  return text.replace(regex, toPercentEscape).replace(nonAsciiRegex, encodeURIComponent)
}

// Text with the characters a URL parser escapes in a part escaped, whatever the runtime's parser
// does. In a path a `?` opens the query and a `#` the fragment, as a rest value writes them.
export const encodeParserText = (text: string, part: keyof typeof parserRegexes): string => {
  const end = part === 'fragment' ? -1 : text.search(part === 'path' ? reservedEndRegex : hashRegex)

  if (end === -1) {
    return text.replace(parserRegexes[part].every, toPercentEscape)
  }

  const head = text.slice(0, end).replace(parserRegexes[part].every, toPercentEscape)
  const rest = encodeParserText(text.slice(end + 1), text[end] === '#' ? 'fragment' : 'query')

  return `${head}${text[end]}${rest}`
}

// Query text with each `+` as the space a query reads it as.
export const toSpacedText = (text: string): string => {
  return text.replaceAll('+', '%20')
}

// Text of a value with the part's value characters escaped as they stand, a `%` too.
export const escapeValue = (text: string, part: SpelledPart): string => {
  return escapeCharacters(text, valueRegexes[part].every)
}

// A value in a part. Pretty decodes each escape but those of the part's value characters, and
// escapes those characters, so `Hello%21` and `Hello!` build `Hello!` and `c++` builds `c%2B%2B`.
// Strict writes it as RFC 6570 does, every character outside the unreserved set escaped, `%` too.
export const spellValue = (
  value: string,
  part: SpelledPart,
  encoding: UrlEncoding = 'pretty',
): string => {
  if (encoding === 'strict') {
    return encodeStrictValue(value)
  }

  const spelled = encodeDecoded(value, (piece) => escapeValue(piece, part), valueRegexes[part].one)

  // A fragment pair's name that opens on `?` is escaped there, since a read drops a `?` behind `#`.
  return part === 'fragmentPairName' ? spelled.replace(leadingQuestionMarkRegex, '%3F') : spelled
}

// A value as a URL spells it, a query or pair `+` read as a space. Pretty spells it as `spellValue`
// does but keeps a raw path or fragment `+`, which servers read as a plus or a space. Strict
// escapes every character outside the unreserved set but keeps each escape of one.
export const spellUrlValue = (
  text: string,
  part: SpelledPart,
  encoding: UrlEncoding = 'pretty',
): string => {
  if (encoding === 'strict') {
    return encodeDecoded(isSpacedPart(part) ? toSpacedText(text) : text, encodeStrictValue)
  }

  if (isSpacedPart(part)) {
    return spellValue(toSpacedText(text), part)
  }

  return text
    .split('+')
    .map((piece) => spellValue(piece, part))
    .join('+')
}

// A value spelled as the URL it was read from wrote it, so a raw path or fragment `+` stays raw
// and an escaped `%` stays escaped. A query or a pair reads a raw `+` as a space. A spelling that
// decodes to another value and a strict build spell the value as `spellValue` does.
export const spellWrittenValue = (
  value: string,
  part: SpelledPart,
  encoding: UrlEncoding = 'pretty',
  rawValue?: string,
): string => {
  const isWritten =
    encoding === 'pretty' &&
    rawValue !== undefined &&
    decodePercent(isSpacedPart(part) ? toSpacedText(rawValue) : rawValue) === value

  return isWritten ? spellUrlValue(rawValue, part) : spellValue(value, part, encoding)
}

// A template's own text as its author spells it: a raw character kept, `/` and `+` included, but
// one a parser escapes and a stray `%`, and an escape decoded as a value's is. Strict also escapes
// what RFC 3986 keeps out of the part, and keeps every escape.
export const spellText = (
  text: string,
  part: SpelledPart,
  encoding: UrlEncoding = 'pretty',
): string => {
  const rawRegex = textRegexes[part].every

  if (encoding === 'strict') {
    return encodeDecoded(text, (piece) => {
      return escapeCharacters(piece, rawRegex).replace(unsafeTextRegex, toPercentEscape)
    })
  }

  return encodeDecoded(text, (piece) => escapeCharacters(piece, rawRegex), valueRegexes[part].one)
}

// A reserved value, as `{+x}`, which reads as written: every escape kept and a stray `%` escaped.
// Pretty escapes only what a parser escapes in the part. Strict escapes, as RFC 6570 does,
// everything outside the unreserved and reserved sets.
export const spellReserved = (
  value: string,
  part: keyof typeof parserRegexes,
  encoding: UrlEncoding = 'pretty',
): string => {
  if (encoding !== 'strict') {
    const written = value.replace(strayPercentRegex, '%25')

    return encodeParserText(written, part).replace(nonAsciiRegex, encodeURIComponent)
  }

  return mapEscapes(
    value,
    (text) => escapeCharacters(text, unreservedOtherRegex),
    (triplet) => triplet,
  )
}

// Text with each escaped character past ASCII written as the `i` flag folds it, as `%C3%89` for
// `%C3%A9`, so two texts compare as a regex with the flag compares their decoded letters.
export const toFoldedEscapes = (text: string): string => {
  return text.replace(characterEscapesRegex, (escapes) => {
    const character = toDecodedText(escapes)
    const folded = toFoldedCharacter(character)

    return folded === character ? escapes : encodeURIComponent(folded)
  })
}

// Text with the hex of its escapes in uppercase, as a template writes them.
export const toUpperCaseEscapes = (text: string): string => {
  return text.replace(percentEscapeRegex, (triplet) => triplet.toUpperCase())
}

// How a read takes fixed text: in any letter case, each character as its escape too, and a run of
// slashes for each slash.
export type FixedSpelling = {
  isCaseFree: boolean
  // Whether an escaped letter past ASCII is taken in another case too, as the `i` flag takes it.
  isFlagFolded?: boolean
  isLoose: boolean
  isRun: boolean
  // Whether a slash can be written as its escape, as in a query, where it splits nothing.
  isSlashEscapable: boolean
}

// Whether text spells fixed text a template writes, an escape in either case of hex. A loose read
// takes a character as its escape and the other way round, but a slash that splits a path, and the
// template's escape of a character a path holds no other way, only as written, while a stray `%`
// reads as the `%25` the template writes for it.
export const isSpelledAs = (text: string, fixed: string, spelling: FixedSpelling): boolean => {
  // Text written as the template writes it spells it, which most text a read meets is.
  if (text === fixed) {
    return true
  }

  const { isCaseFree, isFlagFolded, isLoose, isRun, isSlashEscapable } = spelling
  const toUnits = (value: string): Array<string> => {
    const folded = isFlagFolded ? toFoldedEscapes(value) : value
    const units = (isRun ? folded.replace(slashRunRegex, '/') : folded).match(textUnitRegex) ?? []

    return units.map((unit) => (unit.length === 3 ? unit.toUpperCase() : unit))
  }
  const isSameCharacter = (left: string, right: string): boolean => {
    return (
      left === right || (isCaseFree && toAsciiLowerCaseText(left) === toAsciiLowerCaseText(right))
    )
  }
  const isUnitSpelled = (unit: string, expected: string): boolean => {
    if (unit === expected) {
      return true
    }

    if (expected.length === 3) {
      if (!isLoose) {
        return false
      }

      if (expected === '%25') {
        return unit === '%'
      }

      const character = toEscapedCharacter(expected)

      return !isSlashEscapable && pathTextRegex.test(character) && isSameCharacter(unit, character)
    }

    if (unit.length !== 3) {
      return isSameCharacter(unit, expected)
    }

    if (!isLoose || (expected === '/' && !isSlashEscapable)) {
      return false
    }

    return isSameCharacter(toEscapedCharacter(unit), expected)
  }
  const units = toUnits(text)
  const expectedUnits = toUnits(fixed)

  return (
    units.length === expectedUnits.length &&
    expectedUnits.every((expected, index) => isUnitSpelled(units[index], expected))
  )
}
