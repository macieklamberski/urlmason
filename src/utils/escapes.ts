import { decodePercent, getSequenceLength, toPercentEscape } from 'trousse'
import type { MapText } from './texts.js'

const tripletRegex = /^%[0-9a-f]{2}$/i
// An escape, kept by `split`.
export const singleEscapeRegex = /(%[0-9a-f]{2})/i
// A run of escapes, as `%E0%A4%85`, kept by `split`.
const escapeRunRegex = /((?:%[0-9a-f]{2})+)/i
// A character of RFC 3986's unreserved set.
const unreservedRegex = /^[\w\-.~]$/
// An ASCII character outside RFC 3986's unreserved set.
const otherAsciiRegex = /^[^\w\-.~\P{ASCII}]$/u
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

// A value in lowercase, with its percent escapes as written but those of an unreserved character,
// which RFC 3986 makes the same as the character, so `AB%44C` is `abdc`, as `ABDC` is.
export const toLowerCaseValue = (value: string): string => {
  return value
    .split(singleEscapeRegex)
    .map((piece, index) => {
      if (index % 2 === 0) {
        return piece.toLowerCase()
      }

      const character = String.fromCharCode(Number.parseInt(piece.slice(1), 16))

      return unreservedRegex.test(character) ? character.toLowerCase() : piece
    })
    .join('')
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
const encodeEscapeRun = (run: string, encode: MapText): string => {
  let written = ''
  let index = 0

  while (index < run.length) {
    const unit = toDecodedUnit(run, index)
    // decodePercent keeps an escape that opens no character as written.
    const decoded = decodePercent(unit)
    const isKept = decoded === unit || otherAsciiRegex.test(decoded)

    // A kept escape of a character is written in uppercase hex, as `encode` writes one.
    const keptUnit = decoded === unit ? unit : unit.toUpperCase()

    written += isKept ? keptUnit : encode(decoded)
    index += unit.length
  }

  return written
}

// A value with its valid escapes of unreserved and non-ASCII characters decoded and written again
// by `encode`, so `%7E` and `~` are one value while `Hello%21` stays, and a URL read and built
// again is the URL it was.
export const encodeDecoded = (value: string, encode: MapText): string => {
  return value
    .split(escapeRunRegex)
    .map((piece, index) => {
      return index % 2 === 0 ? encode(piece) : encodeEscapeRun(piece, encode)
    })
    .join('')
}

// A value as RFC 6570 writes it: every character outside the unreserved set encoded, `%` too.
export const encodeStrictValue = (value: string): string => {
  return encodeURIComponent(value).replace(subDelimiterRegex, toPercentEscape)
}
