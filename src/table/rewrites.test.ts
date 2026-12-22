import { describe, expect, it } from 'bun:test'
import type { UrlLenient } from '../types.js'
import { type TableUrl, toTableUrl } from '../utils/urls.js'
import type { RewriteContext } from './rewrites.js'
import { hostWww, tenantWww } from './rewrites.js'
import { runSteps, type StepsRun } from './steps.js'

const asGivenRegex = /^example\.com\/feed$/
const optionalWwwRegex = /^(?:www\.)?example\.com\/feed$/

const toUrl = (url: string): TableUrl => {
  return toTableUrl(new URL(url))
}

const createContext = (lenient: UrlLenient): RewriteContext => {
  return {
    options: { lenient, hosts: { tenant: ['example.org'] } },
    lenient,
    getAsGivenRegex: () => asGivenRegex,
    getOptionalWwwRegex: () => optionalWwwRegex,
    claimed: [{ takesHost: (host) => host === 'example.com', isNamedHost: true }],
    canTakeHost: (hostname) => hostname.endsWith('example.com'),
  }
}

describe('tenantWww', () => {
  const context = createContext({ tenantWww: true })

  it('should read `www` in front of a tenant label on the tenant host', () => {
    const value = toUrl('https://www.alice.example.org/feed')
    const expected = 'alice.example.org'

    const rewritten = tenantWww.run(value, context)

    expect(rewritten.hostname).toBe(expected)
  })

  it('should return the URL given for a host without `www`', () => {
    const value = toUrl('https://alice.example.org/feed')

    expect(tenantWww.run(value, context)).toBe(value)
  })

  it('should run under its own mark and name it', () => {
    const value = toUrl('https://www.alice.example.org/feed')
    const expected: StepsRun<string> = { value: 'alice.example.org', marks: ['tenantWww'] }

    const rewritten = runSteps([tenantWww], value, context)
    const hostRun: StepsRun<string> = { value: rewritten.value.hostname, marks: rewritten.marks }

    expect(hostRun).toEqual(expected)
  })

  it('should be skipped where only another mark is on', () => {
    const value = toUrl('https://www.alice.example.org/feed')
    const otherContext = createContext({ hostWww: true })
    const expected: StepsRun<TableUrl> = { value, marks: [] }

    expect(runSteps([tenantWww], value, otherContext)).toEqual(expected)
  })
})

describe('hostWww', () => {
  const context = createContext({ hostWww: true })

  it('should read a `www` host on the host a row names', () => {
    const value = toUrl('https://www.example.com/feed')
    const expected = 'example.com'

    const rewritten = hostWww.run(value, context)

    expect(rewritten.hostname).toBe(expected)
  })

  it('should return the URL given for a host a row names itself', () => {
    const value = toUrl('https://example.com/feed')

    expect(hostWww.run(value, context)).toBe(value)
  })

  it('should run under its own mark and name it', () => {
    const value = toUrl('https://www.example.com/feed')
    const expected: StepsRun<string> = { value: 'example.com', marks: ['hostWww'] }

    const rewritten = runSteps([hostWww], value, context)
    const hostRun: StepsRun<string> = { value: rewritten.value.hostname, marks: rewritten.marks }

    expect(hostRun).toEqual(expected)
  })

  it('should be skipped where only another mark is on', () => {
    const value = toUrl('https://www.example.com/feed')
    const otherContext = createContext({ tenantWww: true })
    const expected: StepsRun<TableUrl> = { value, marks: [] }

    expect(runSteps([hostWww], value, otherContext)).toEqual(expected)
  })
})
