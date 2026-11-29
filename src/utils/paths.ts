import { decodePercent, isString } from 'trousse'
import { toDecodedUnit } from './escapes.js'

export const trailingSlashRegex = /\/$/
// A `.` or `..` segment is resolved away by a parser, so a URL holding one names another path.
export const dotSegmentRegex = /^(?:\.|%2e){1,2}$/i

// A path a list or a string of segments names, as `['forum']` or `/forum/`, without empty ones.
export const toSegments = (value: string | Array<string> | undefined): Array<string> => {
  return (isString(value) ? value.split('/') : (value ?? [])).filter((segment) => segment)
}

// A path decoded segment by segment, so `%40` and `@` compare equal. A decoded `%` and `/` are
// written back as `%25` and `%2F`, so `%252F` stays apart from `%2F` and no segment splits.
const decodeComparableSegment = (segment: string): string => {
  return decodePercent(segment).replaceAll('%', '%25').replaceAll('/', '%2F')
}

export const decodePath = (path: string): string => {
  if (!path.includes('%')) {
    return path
  }

  return path.split('/').map(decodeComparableSegment).join('/')
}

// The length as written of the first characters of a decoded segment, or undefined where they
// end inside a character as written, as between the two escapes of `é`.
const toWrittenLength = (segment: string, length: number): number | undefined => {
  if (!segment.includes('%')) {
    return length
  }

  let written = 0
  let decoded = 0

  while (decoded < length && written < segment.length) {
    const unit = toDecodedUnit(segment, written)

    decoded += decodeComparableSegment(unit).length
    written += unit.length
  }

  if (decoded !== length) {
    return
  }

  return written
}

// Where an offset in a decoded path sits in the path as written.
export const toWrittenOffset = (path: string, offset: number): number | undefined => {
  // A path without an escape is written as it decodes.
  if (!path.includes('%')) {
    return offset
  }

  let written = 0
  let decoded = 0

  for (const segment of path.split('/')) {
    const decodedLength = decodeComparableSegment(segment).length

    if (offset <= decoded + decodedLength) {
      const length = toWrittenLength(segment, offset - decoded)

      if (length === undefined) {
        return
      }

      return written + length
    }

    written += segment.length + 1
    decoded += decodedLength + 1
  }
}
