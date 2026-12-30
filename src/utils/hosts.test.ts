import { describe, expect, it } from 'bun:test'
import type { UrlTableOptions } from '../types.js'
import { getListedDomain, isListedHost } from './hosts.js'

describe('getListedDomain', () => {
  it('should return the nearest listed parent of a host', () => {
    const entries = ['example.com', 'b.example.com']

    expect(getListedDomain('a.b.example.com', entries)).toBe('b.example.com')
  })

  it('should return a listed host itself', () => {
    expect(getListedDomain('example.com', ['example.com'])).toBe('example.com')
  })

  it('should return undefined for a host with no listed parent', () => {
    expect(getListedDomain('a.example.org', ['example.com'])).toBeUndefined()
  })

  it('should return the listed domain of a host of 200,000 labels', () => {
    const value = `${'a.'.repeat(200000)}example.com`

    expect(getListedDomain(value, ['example.com'])).toBe('example.com')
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
