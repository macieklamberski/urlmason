import { decodePath, isString } from 'trousse'
import { toDecodedUnit } from './escapes.js'
import type { MapText } from './texts.js'

export const trailingSlashRegex = /\/$/
// A `.` or `..` segment is resolved away by a parser, so a URL holding one names another path.
export const dotSegmentRegex = /^(?:\.|%2e){1,2}$/i

// Whether a path holds a `.` or `..` segment.
export const hasDotSegment = (path: string): boolean => {
  return path.split('/').some((segment) => dotSegmentRegex.test(segment))
}

// A path a list or a string of segments names, as `['forum']` or `/forum/`, without empty ones.
export const toSegments = (value: string | Array<string> | undefined): Array<string> => {
  return (isString(value) ? value.split('/') : (value ?? [])).filter((segment) => segment)
}

// The length as written of the first characters of a decoded segment, or undefined where they
// end inside a character as written, as between the two escapes of `é`.
export const toWrittenLength = (
  segment: string,
  length: number,
  decode: MapText = decodePath,
): number | undefined => {
  if (!segment.includes('%')) {
    return length
  }

  let written = 0
  let decoded = 0

  while (decoded < length && written < segment.length) {
    const unit = toDecodedUnit(segment, written)

    decoded += decode(unit).length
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
    const decodedLength = decodePath(segment).length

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
