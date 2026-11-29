import { describe, expect, it } from 'bun:test'
import { isApexHost } from './hosts.js'

describe('isApexHost', () => {
  it('should take a registrable domain', () => {
    const value = 'example.com'

    expect(isApexHost(value)).toBe(true)
  })

  it('should take a registrable domain under a suffix of two labels', () => {
    const value = 'example.co.uk'

    expect(isApexHost(value)).toBe(true)
  })

  it('should refuse a subdomain', () => {
    const value = 'blog.example.com'

    expect(isApexHost(value)).toBe(false)
  })

  it('should refuse a subdomain under a suffix of two labels', () => {
    const value = 'www.example.co.uk'

    expect(isApexHost(value)).toBe(false)
  })

  it('should handle empty strings', () => {
    const value = ''

    expect(isApexHost(value)).toBe(false)
  })
})
