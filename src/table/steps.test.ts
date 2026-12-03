import { describe, expect, it } from 'bun:test'
import type { UrlLenient } from '../types.js'
import type { Gate, GateVerdict, Step, StepsRun } from './steps.js'
import { runGates, runSteps } from './steps.js'

type HostContext = { lenient: UrlLenient }

const dropWww: Step<string, HostContext> = {
  mark: 'hostWww',
  run: (host) => {
    return host.startsWith('www.') ? host.slice('www.'.length) : host
  },
}
const dropTrailingDot: Step<string, HostContext> = {
  mark: 'trailingSlash',
  run: (host) => {
    return host.endsWith('.') ? host.slice(0, -1) : host
  },
}

describe('runSteps', () => {
  it('should run a step whose mark is on and name its mark', () => {
    const value = 'www.example.com'
    const context: HostContext = { lenient: { hostWww: true } }
    const expected: StepsRun<string> = { value: 'example.com', marks: ['hostWww'] }

    expect(runSteps([dropWww], value, context)).toEqual(expected)
  })

  it('should skip a step whose mark is off', () => {
    const value = 'www.example.com'
    const context: HostContext = { lenient: { hostWww: false } }
    const expected: StepsRun<string> = { value: 'www.example.com', marks: [] }

    expect(runSteps([dropWww], value, context)).toEqual(expected)
  })

  it('should name no mark for a step that changes nothing', () => {
    const value = 'example.com'
    const context: HostContext = { lenient: { hostWww: true } }
    const expected: StepsRun<string> = { value: 'example.com', marks: [] }

    expect(runSteps([dropWww], value, context)).toEqual(expected)
  })

  it('should give each step the output of the one before', () => {
    const value = 'www.example.com.'
    const context: HostContext = { lenient: { hostWww: true, trailingSlash: true } }
    const expected: StepsRun<string> = {
      value: 'example.com',
      marks: ['hostWww', 'trailingSlash'],
    }

    expect(runSteps([dropWww, dropTrailingDot], value, context)).toEqual(expected)
  })
})

describe('runGates', () => {
  const take: Gate<string, undefined> = () => 'taken'
  const markTake: Gate<string, undefined> = () => 'markTaken'
  const refuse: Gate<string, undefined> = () => 'refused'
  const checkRefuse: Gate<string, undefined> = () => 'checkRefused'

  it('should take a read every gate takes', () => {
    const value = 'https://example.com/feed'
    const expected: GateVerdict = 'taken'

    expect(runGates([take, take], value, undefined)).toBe(expected)
  })

  it('should take a read under a mark where one gate takes it only under one', () => {
    const value = 'https://example.com/feed'
    const expected: GateVerdict = 'markTaken'

    expect(runGates([markTake, take], value, undefined)).toBe(expected)
  })

  it('should give the verdict of the first gate that does not take the read', () => {
    const value = 'https://example.com/feed'
    const expected: GateVerdict = 'checkRefused'

    expect(runGates([markTake, checkRefuse, refuse], value, undefined)).toBe(expected)
  })
})
