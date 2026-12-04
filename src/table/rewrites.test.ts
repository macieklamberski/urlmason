import { describe, expect, it } from 'bun:test'
import type { UrlLenient } from '../types.js'
import { readQuery, type TableUrl, toTableUrl } from '../utils/urls.js'
import type { RewriteContext } from './rewrites.js'
import { ampersandEntity, hostWww, semicolonSeparator, tenantWww } from './rewrites.js'
import { runSteps } from './steps.js'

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

  it('should be skipped where its mark is off', () => {
    const value = toUrl('https://www.alice.example.org/feed')
    const offContext = createContext({})

    const rewritten = runSteps([tenantWww], value, offContext)

    expect(rewritten.value).toBe(value)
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

  it('should be skipped where its mark is off', () => {
    const value = toUrl('https://www.example.com/feed')
    const offContext = createContext({})

    const rewritten = runSteps([hostWww], value, offContext)

    expect(rewritten.value).toBe(value)
  })
})

describe('ampersandEntity', () => {
  const context = createContext({ ampersandEntity: true })

  it('should read `&amp;` between pairs as `&`', () => {
    const value = toUrl('https://example.com/feed?id=1&amp;page=2')
    const expected = ['id=1', 'page=2']

    const rewritten = ampersandEntity.run(value, context)

    expect(readQuery(rewritten).pairs.map((pair) => pair.text)).toEqual(expected)
  })

  it('should read a run of `amp;` after `&` as one `&`', () => {
    const value = toUrl('https://example.com/feed?id=1&amp;amp;page=2')
    const expected = ['id=1', 'page=2']

    const rewritten = ampersandEntity.run(value, context)

    expect(readQuery(rewritten).pairs.map((pair) => pair.text)).toEqual(expected)
  })

  it('should read `&#038;` between pairs as `&`', () => {
    const value = toUrl('https://example.com/feed?theme=dark&#038;v=2')
    const expected = ['theme=dark', 'v=2']

    const rewritten = ampersandEntity.run(value, context)

    expect(readQuery(rewritten).pairs.map((pair) => pair.text)).toEqual(expected)
  })

  it('should read the fragment behind the last `&#038;`', () => {
    const value = toUrl('https://example.com/feed?a=1&#038;b=2#t=1')
    const expected = '#t=1'

    const rewritten = ampersandEntity.run(value, context)

    expect(readQuery(rewritten).hash).toBe(expected)
  })

  it('should read `&%23038;` between pairs as `&`', () => {
    const value = toUrl('https://example.com/feed?s=usareninf&%23038;h=300')
    const expected = ['s=usareninf', 'h=300']

    const rewritten = ampersandEntity.run(value, context)

    expect(readQuery(rewritten).pairs.map((pair) => pair.text)).toEqual(expected)
  })

  it('should return the URL given for `&#123;`', () => {
    const value = toUrl('https://example.com/feed?a=1&#123;')

    expect(ampersandEntity.run(value, context)).toBe(value)
  })

  it('should return the URL given for a query without `&amp;`', () => {
    const value = toUrl('https://example.com/feed?id=1&page=2')

    expect(ampersandEntity.run(value, context)).toBe(value)
  })

  it('should return the URL given for a path no row takes', () => {
    const value = toUrl('https://example.com/blog?id=1&amp;page=2')

    expect(ampersandEntity.run(value, context)).toBe(value)
  })

  it('should be skipped where its mark is off', () => {
    const value = toUrl('https://example.com/feed?id=1&amp;page=2')
    const offContext = createContext({})

    const rewritten = runSteps([ampersandEntity], value, offContext)

    expect(rewritten.value).toBe(value)
  })
})

describe('semicolonSeparator', () => {
  const context = createContext({ semicolonSeparator: true })

  it('should read `;` between pairs as `&`', () => {
    const value = toUrl('https://example.com/feed?id=1;page=2')
    const expected = ['id=1', 'page=2']

    const rewritten = semicolonSeparator.run(value, context)

    expect(readQuery(rewritten).pairs.map((pair) => pair.text)).toEqual(expected)
  })

  it('should return the URL given for a query without `;`', () => {
    const value = toUrl('https://example.com/feed?id=1&page=2')

    expect(semicolonSeparator.run(value, context)).toBe(value)
  })

  it('should return the URL given for a path no row takes', () => {
    const value = toUrl('https://example.com/blog?id=1;page=2')

    expect(semicolonSeparator.run(value, context)).toBe(value)
  })

  it('should be skipped where its mark is off', () => {
    const value = toUrl('https://example.com/feed?id=1;page=2')
    const offContext = createContext({})

    const rewritten = runSteps([semicolonSeparator], value, offContext)

    expect(rewritten.value).toBe(value)
  })
})
