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

// The values with every one the value case mark covers in lowercase, as its main URL holds them.
// Where a table check or any row check refuses that set, as `en-US` in lowercase, every value stays
// as written.
export const lowercaseMarked = (
  params: Record<string, UrlValue>,
  caseNames: Array<string> | undefined,
  checks: Record<string, CheckFunction>,
  rowChecks: Record<string, RowCheckFunction>,
): Record<string, UrlValue> => {
  const markedNames = (caseNames ?? []).filter((name) => params[name] !== undefined)

  if (markedNames.length === 0) {
    return params
  }

  const values = { ...params }

  for (const name of markedNames) {
    setKey(values, name, toAsciiLowerCase(params[name]))
  }

  const checkParams = toCheckParams(values)
  // A row check of another value can read a marked one, as `topic` reading `group`.
  const isRefused =
    markedNames.some((name) => checks[name]?.(checkParams[name]) === false) ||
    Object.entries(checkParams).some(([checkName, text]) => {
      return rowChecks[checkName]?.(text, checkParams) === false
    })

  return isRefused ? params : values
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
