import {
  coerceArray,
  isBoolean,
  isNullish,
  isNumber,
  isObject,
  isPlainObject,
  isString,
} from 'trousse'
import type { UrlMap, UrlValue } from '../types.js'
import { isMultiSegment } from './placeholders.js'
import type { MapText } from './texts.js'

// A lone surrogate, as text cut inside an emoji, has no UTF-8 form.
const loneSurrogateRegex = /\p{Cs}/u

// A value in a slot of one value, as `{id}`. A list is its items joined by commas, each item's own
// commas encoded, so the separators stay apart from them.
export const encodeSlot = (value: UrlValue, encode: MapText): string => {
  const items = isPlainObject(value) ? toMapItems(value) : value

  if (!Array.isArray(items)) {
    return encode(items)
  }

  return items.map((item) => encode(item).replaceAll(',', '%2C')).join(',')
}

// A map as the names and values it holds, one after another, as `['lang', 'en']`.
export const toMapItems = (map: UrlMap): Array<string> => {
  return toMapEntries(map).flat()
}

// A map as its names and values, a name with a list once per item.
export const toMapEntries = (map: UrlMap): Array<[string, string]> => {
  return Object.entries(map).flatMap(([name, value]) => {
    return coerceArray(value).map((item): [string, string] => [name, item])
  })
}

// Text a value builds from: a string, a number or a boolean, or nothing. A lone surrogate, as text
// cut inside an emoji, has no UTF-8 form.
const isTypedText = (item: unknown): boolean => {
  if (isString(item)) {
    return !loneSurrogateRegex.test(item)
  }

  return isNullish(item) || isNumber(item) || isBoolean(item)
}

// Whether a value builds: text, a list of text, or a map of text or lists of text.
export const isTypedValue = (value: unknown): boolean => {
  if (Array.isArray(value)) {
    return value.every(isTypedText)
  }

  if (!isObject(value)) {
    return isTypedText(value)
  }

  return Object.entries(value).every(([name, item]) => {
    return isTypedText(name) && coerceArray(item).every(isTypedText)
  })
}

// A value as one text, as its slot writes it: in a list slot a segment per item and a `name=value`
// segment per name of a map, and in a slot of one value its items joined by commas.
export const toSlotText = (value: UrlValue, placeholder: string): string => {
  if (!isMultiSegment(placeholder)) {
    return (isPlainObject(value) ? toMapItems(value) : coerceArray(value)).join(',')
  }

  if (!isPlainObject(value)) {
    return coerceArray(value).join('/')
  }

  return toMapEntries(value)
    .map(([name, item]) => `${name}=${item}`)
    .join('/')
}

// A value as text, as a check sees it: a list as its segments joined by `/`.
export const toValueText = (value: UrlValue): string => {
  if (isPlainObject(value)) {
    return toMapItems(value).join(',')
  }

  return Array.isArray(value) ? value.join('/') : value
}

export const toCheckParams = (params: Record<string, UrlValue>): Record<string, string> => {
  return Object.fromEntries(
    Object.entries(params).map(([name, value]) => [name, toValueText(value)]),
  )
}

// Two values read the same: two strings, or two lists of the same segments.
export const isSameValue = (
  left: UrlValue | undefined,
  right: UrlValue | undefined,
  isSame: (left: string, right: string) => boolean,
): boolean => {
  if (left === right) {
    return true
  }

  // A passed query reads the same under each name, in any order of the names.
  if (isPlainObject(left) && isPlainObject(right)) {
    const names = Object.keys(left)

    return (
      names.length === Object.keys(right).length &&
      names.every((name) => isSameValue(left[name], right[name], isSame))
    )
  }

  if (!Array.isArray(left) || !Array.isArray(right)) {
    return isString(left) && isString(right) && isSame(left, right)
  }

  return (
    left.length === right.length && left.every((segment, index) => isSame(segment, right[index]))
  )
}
