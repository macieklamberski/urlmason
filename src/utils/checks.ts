import { isPlainObject, isString, setKey } from 'trousse'
import type { UrlValue } from '../types.js'
import { toAsciiLowerCaseText } from './texts.js'
import { toCheckParams } from './values.js'

// A check of the table gets the value alone, and one of a row the values read beside it.
export type CheckFunction<Rest extends Array<unknown> = []> = (
  value: string,
  ...rest: Rest
) => boolean

export type RowCheckFunction = CheckFunction<[params: Record<string, string | undefined>]>

const escapedPipeRegex = /%7c/gi

// Text with `%7C` and `%7c` as the `|` the pipe escape mark reads them as.
export const toPipeText = (text: string): string => {
  return text.replace(escapedPipeRegex, '|')
}

// A reserved value as text, with `%7C` as `|` where the pipe escape mark covers its name.
export const toPipedText = (pipeNames: Array<string>, name: string, text: string): string => {
  return pipeNames.includes(name) ? toPipeText(text) : text
}

// A value with its ASCII letters in lowercase, as a rewrite lowercases a URL whose other letters
// are percent escapes.
const toAsciiLowerCase = (value: UrlValue): UrlValue => {
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([name, text]) => {
        return [name, isString(text) ? toAsciiLowerCaseText(text) : text.map(toAsciiLowerCaseText)]
      }),
    )
  }

  return Array.isArray(value) ? value.map(toAsciiLowerCaseText) : toAsciiLowerCaseText(value)
}

export type LowercaseRead = {
  values: Record<string, UrlValue>
  names: Array<string>
}

// The values with each one the value case mark covers in lowercase, as its main URL holds them,
// and the names of those it lowercased. A value whose check refuses it in lowercase, as `en-US`,
// stays as written while the others are lowercased. Where every value passes in lowercase alone
// but the checks refuse them together, every value stays as written, as no one of them is the
// value refused.
export const lowercaseMarked = (
  params: Record<string, UrlValue>,
  caseNames: Array<string> | undefined,
  checks: Record<string, CheckFunction>,
  rowChecks: Record<string, RowCheckFunction>,
): LowercaseRead => {
  const markedNames = (caseNames ?? []).filter((name) => params[name] !== undefined)
  const toLowercaseValues = (names: Array<string>): Record<string, UrlValue> => {
    const values = { ...params }

    for (const name of names) {
      setKey(values, name, toAsciiLowerCase(params[name]))
    }

    return values
  }
  // A row check of another value can read a marked one, as `topic` reading `group`.
  const isTaken = (names: Array<string>, values: Record<string, UrlValue>): boolean => {
    const checkParams = toCheckParams(values)

    return (
      names.every((name) => checks[name]?.(checkParams[name]) !== false) &&
      Object.entries(checkParams).every(([checkName, text]) => {
        return rowChecks[checkName]?.(text, checkParams) !== false
      })
    )
  }

  if (markedNames.length === 0) {
    return { values: params, names: [] }
  }

  const values = toLowercaseValues(markedNames)

  if (isTaken(markedNames, values)) {
    return { values, names: markedNames }
  }

  const names = markedNames.filter((name) => isTaken([name], toLowercaseValues([name])))
  const namedValues = toLowercaseValues(names)

  if (names.length === 0 || !isTaken(names, namedValues)) {
    return { values: params, names: [] }
  }

  return { values: namedValues, names }
}
