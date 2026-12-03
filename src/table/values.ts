import { isString, setKey } from 'trousse'
import type { UrlLenient, UrlValue } from '../types.js'
import { toPipeText } from '../utils/checks.js'
import type { RowTemplate } from './context.js'
import type { Step } from './steps.js'

// The marks of the template's row, its own over the table's.
export type ValueContext = {
  lenient: UrlLenient
  template: Pick<RowTemplate, 'pipeNames'>
}

export const pipeEscape: Step<Record<string, UrlValue>, ValueContext> = {
  mark: 'pipeEscape',
  run: (values, context) => {
    const pipedValues = { ...values }

    for (const name of context.template.pipeNames) {
      const value = pipedValues[name]

      if (isString(value)) {
        setKey(pipedValues, name, toPipeText(value))
      }
    }

    const isPipeRead = context.template.pipeNames.some((name) => {
      return pipedValues[name] !== values[name]
    })

    return isPipeRead ? pipedValues : values
  },
}

export const valueSteps: Array<Step<Record<string, UrlValue>, ValueContext>> = [pipeEscape]
