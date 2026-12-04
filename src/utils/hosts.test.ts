import { describe, expect, it } from 'bun:test'
import type { UrlTableOptions } from '../types.js'
import { isApexHost, isListedHost } from './hosts.js'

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

describe('isListedHost', () => {
  it('should answer two hosts asked in turn on one table', () => {
    const options: UrlTableOptions = { hosts: { exact: ['example.com'] } }
    const hosts = ['example.com', 'example.org', 'example.com', 'example.org']
    const expected = [true, false, true, false]

    expect(hosts.map((host) => isListedHost(host, options))).toEqual(expected)
  })

  it('should answer one host asked in turn on two tables', () => {
    const comOptions: UrlTableOptions = { hosts: { exact: ['example.com'] } }
    const orgOptions: UrlTableOptions = { hosts: { exact: ['example.org'] } }
    const tables = [comOptions, orgOptions, comOptions, orgOptions]
    const expected = [true, false, true, false]

    expect(tables.map((options) => isListedHost('example.com', options))).toEqual(expected)
  })

  it('should answer one host asked in turn with and without the www mark', () => {
    const options: UrlTableOptions = { hosts: { exact: ['example.com'] } }
    const marks = [true, false, true, false]
    const expected = [true, false, true, false]

    expect(marks.map((mark) => isListedHost('www.example.com', options, mark))).toEqual(expected)
  })
})
