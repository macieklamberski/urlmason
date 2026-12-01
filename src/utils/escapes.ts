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
// The characters a pretty build keeps escaped in a part: those a parser escapes there itself, and
// those that change what a server reads, as `+` read as a space, `&` splitting a query and `/`
// splitting a path. Every other escape is decoded, so `Hello%21` builds `Hello!`.
export const queryKeptRegex = /^[\0-\x20"#%&'+<>\x7F]$/
export const queryNameKeptRegex = /^[\0-\x20"#%&'+<=>\x7F]$/
export const pathKeptRegex = /^[\0-\x20"#%+/<>?\\^`{}\x7F]$/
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

// A text with the escapes of unreserved characters decoded, which RFC 3986 makes the same as the
// characters, and every other escape kept, so `a%72b%7C` is `arb%7C`.
export const decodeUnreservedEscapes = (text: string): string => {
  return text
    .split(singleEscapeRegex)
    .map((piece, index) => {
      if (index % 2 === 0) {
        return piece
      }

      const character = String.fromCharCode(Number.parseInt(piece.slice(1), 16))

      return unreservedRegex.test(character) ? character : piece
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

// A match of a regex on a text with its unreserved escapes decoded, which RFC 3986 makes the same
// as their characters, given as a match on the text as written, so a check pattern that splits a
// segment reads `1%32` as `12` and the value keeps its spelling. Without `isFixedEscaped`, an
// escape outside every group is fixed text written with an escape, which matches only loosely.
export const execUnescaped = (
  regex: RegExp,
  text: string,
  isFixedEscaped: boolean,
): RegExpExecArray | undefined => {
  // The index in the text of each character of the decoded text, and of the end.
  const starts: Array<number> = []
  const escapes: Array<number> = []
  let decoded = ''
  let written = 0

  for (const [index, piece] of text.split(singleEscapeRegex).entries()) {
    const character = String.fromCharCode(Number.parseInt(piece.slice(1), 16))

    if (index % 2 === 1 && unreservedRegex.test(character)) {
      escapes.push(decoded.length)
      starts.push(written)
      decoded += character
      written += piece.length
      continue
    }

    for (const offset of piece.split('').keys()) {
      starts.push(written + offset)
    }

    decoded += piece
    written += piece.length
  }

  starts.push(written)

  const match = escapes.length > 0 ? regex.exec(decoded) : null

  const whole = match?.indices?.[0]

  if (!match?.indices || !whole) {
    return
  }

  const ranges = Object.entries(match.indices.groups ?? {})
  const isEscapeInGroup = (index: number): boolean => {
    return ranges.some(([, range]) => range !== undefined && index >= range[0] && index < range[1])
  }

  if (!isFixedEscaped && !escapes.every(isEscapeInGroup)) {
    return
  }

  const toWritten = (range: [number, number]): [number, number] => {
    return [starts[range[0]], starts[range[1]]]
  }
  // A group the match skipped is left out, as it reads undefined either way.
  const writtenRanges = ranges.flatMap(([group, range]) => {
    return range === undefined ? [] : [[group, toWritten(range)] as const]
  })
  const [start, end] = toWritten(whole)
  const result = [text.slice(start, end)] as RegExpExecArray
  const indices = [[start, end]] as RegExpIndicesArray

  indices.groups = Object.fromEntries(writtenRanges)
  result.index = start
  result.input = text
  result.indices = indices
  result.groups = Object.fromEntries(
    writtenRanges.map(([group, range]) => [group, text.slice(...range)]),
  )

  return result
}
