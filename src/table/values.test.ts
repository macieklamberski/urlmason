import { describe, expect, it } from 'bun:test'
import type { UrlValue } from '../types.js'
import { runSteps } from './steps.js'
import type { ValueContext } from './values.js'
import { pipeEscape } from './values.js'

describe('pipeEscape', () => {
  const context: ValueContext = { lenient: { pipeEscape: true }, template: { pipeNames: ['path'] } }

  it('should read `%7C` as `|` in a value the mark covers', () => {
    const value = { path: 'a%7Cb' }
    const expected: Record<string, UrlValue> = { path: 'a|b' }

    expect(pipeEscape.run(value, context)).toEqual(expected)
  })

  it('should return the values given where no value holds `%7C`', () => {
    const value = { path: 'a/b' }

    expect(pipeEscape.run(value, context)).toBe(value)
  })

  it('should return the values given where the mark covers no value holding `%7C`', () => {
    const value = { id: 'a%7Cb' }

    expect(pipeEscape.run(value, context)).toBe(value)
  })

  it('should be skipped where its mark is off', () => {
    const value = { path: 'a%7Cb' }
    const offContext: ValueContext = { lenient: {}, template: { pipeNames: ['path'] } }

    const piped = runSteps([pipeEscape], value, offContext)

    expect(piped.value).toBe(value)
  })
})
