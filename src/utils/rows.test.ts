import { describe, expect, it } from 'bun:test'
import type { UrlRow } from '../types.js'
import { copyRow } from './rows.js'

describe('copyRow', () => {
  it('should keep the checks of the row given when the copy changes', () => {
    const value: UrlRow = {
      key: 'feed',
      main: 'https://example.com/{id}',
      checks: { id: () => true },
    }
    const copy = copyRow(value)

    copy.checks = {}

    expect(Object.keys(value.checks ?? {})).toEqual(['id'])
  })

  it('should keep the lenient marks of the row given when the copy changes', () => {
    const value: UrlRow = {
      key: 'feed',
      main: 'https://example.com/{id}',
      lenient: { slashRun: true },
    }
    const copy = copyRow(value)

    copy.lenient = {}

    expect(value.lenient?.slashRun).toBe(true)
  })

  it('should keep the lenient marks of the row given when a mark of the copy changes', () => {
    const value: UrlRow = {
      key: 'feed',
      main: 'https://example.com/{id}',
      lenient: { slashRun: true },
    }
    const lenient = copyRow(value).lenient ?? {}

    lenient.slashRun = false

    expect(value.lenient?.slashRun).toBe(true)
  })
})
