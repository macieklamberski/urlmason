import type { UrlLenient } from '../types.js'

// The marks that turn a step on, each one `true` or not. The value case mark is a list of names.
export type StepMark = Exclude<keyof UrlLenient, 'valueCase'>

// A step under a mark: the input it was given where it changes nothing, else a new one.
export type Step<Input, Context> = {
  mark: StepMark
  run: (input: Input, context: Context) => Input
}

// The input after every step, and the marks of the steps that changed it.
export type StepsRun<Input> = {
  value: Input
  marks: Array<StepMark>
}

// What a gate makes of a read: taken, taken only under a mark, read by none of the template, or
// refused, by a value check or otherwise.
export type GateVerdict = 'taken' | 'markTaken' | 'skipped' | 'refused' | 'checkRefused'

export type Gate<Input, Context> = (input: Input, context: Context) => GateVerdict

// A step whose mark is off is skipped.
export const runSteps = <Input, Context extends { lenient: UrlLenient }>(
  steps: Array<Step<Input, Context>>,
  input: Input,
  context: Context,
): StepsRun<Input> => {
  let value = input
  const marks: Array<StepMark> = []

  for (const step of steps) {
    if (context.lenient[step.mark] !== true) {
      continue
    }

    const output = step.run(value, context)

    if (output !== value) {
      marks.push(step.mark)
      value = output
    }
  }

  return { value, marks }
}

// The first gate that does not take the read decides, and a read any gate took only under a mark
// is taken under one.
export const runGates = <Input, Context>(
  gates: Array<Gate<Input, Context>>,
  input: Input,
  context: Context,
): GateVerdict => {
  let isMarkTaken = false

  for (const gate of gates) {
    const verdict = gate(input, context)

    if (verdict === 'markTaken') {
      isMarkTaken = true
      continue
    }

    if (verdict !== 'taken') {
      return verdict
    }
  }

  return isMarkTaken ? 'markTaken' : 'taken'
}
