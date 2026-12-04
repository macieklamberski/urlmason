import { isFunction, isPlainObject, isString, setKey } from 'trousse'
import {
  validateCheckRegexAnchors,
  validateCheckRegexFlags,
  validatePatternGroups,
} from '../rules.js'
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
const portRegex = /:\d+$/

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

// Every check as a function. A host is read with its port, which names no other host, so the check
// of a name that holds a whole host sees the host alone.
export const toCheckFunctions = <Rest extends Array<unknown>>(
  checks: Record<string, CheckFunction<Rest> | RegExp | undefined> = {},
  hostNames: Array<string> = [],
): Record<string, CheckFunction<Rest>> => {
  const functions: Record<string, CheckFunction<Rest>> = {}

  for (const [name, check] of Object.entries(checks)) {
    if (!check) {
      continue
    }

    if (isFunction(check)) {
      setKey(functions, name, check)

      continue
    }

    validateCheckRegexFlags(name, check)
    validateCheckRegexAnchors(name, check)
    validatePatternGroups(name, check)

    // The anchors bind the whole pattern only where no `|` sits outside a group, as in `^\d+|x$`,
    // and only without the `m` flag, which ends a value at its first line break.
    const wholeRegex = new RegExp(`^(?:${check.source})$`, check.flags.replace('m', ''))

    setKey(functions, name, (value, ..._rest) => {
      return wholeRegex.test(value)
    })
  }

  for (const name of hostNames) {
    const hostCheck = functions[name]

    if (hostCheck) {
      setKey(functions, name, (value, ...rest) => {
        return hostCheck(value.replace(portRegex, ''), ...rest)
      })
    }
  }

  return functions
}
