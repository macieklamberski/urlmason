import { isFunction, setKey } from 'trousse'
import {
  validateCheckRegexAnchors,
  validateCheckRegexFlags,
  validatePatternGroups,
} from './rules.js'
import type { CheckFunction } from './utils/checks.js'

const portRegex = /:\d+$/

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
