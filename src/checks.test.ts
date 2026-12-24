import { describe, expect, it } from 'bun:test'
import { toCheckFunctions } from './checks.js'
import type { CheckFunction, RowCheckFunction } from './utils/checks.js'

const digitsOrXRegex = /^\d+|x$/
const multilineDigitsRegex = /^\d+$/m
const globalDigitsRegex = /^\d+$/g
const stickyDigitsRegex = /^\d+$/y
const caselessWordRegex = /^[a-z]+$/i
const exampleHostRegex = /^example\.com$/
const namedGroupRegex = /^(?<digit>\d)+$/
const backreferenceRegex = /^(\d)\1$/
const unendedDigitsRegex = /^\d+/
const unstartedDigitsRegex = /\d+$/
const digitsRegex = /^\d+$/

describe('toCheckFunctions', () => {
  it('should take a value a pattern matches whole', () => {
    const functions = toCheckFunctions({ id: digitsRegex })

    expect(functions.id('42')).toBe(true)
  })

  it('should refuse a value a pattern matches in part', () => {
    const functions = toCheckFunctions({ id: digitsRegex })

    expect(functions.id('42a')).toBe(false)
  })

  it('should bind the anchors around an alternation outside a group', () => {
    const functions = toCheckFunctions({ id: digitsOrXRegex })

    expect(functions.id('42x')).toBe(false)
    expect(functions.id('newsx')).toBe(false)
  })

  it('should check a whole value under the m flag', () => {
    const functions = toCheckFunctions({ id: multilineDigitsRegex })

    expect(functions.id('42\n43')).toBe(false)
  })

  it('should keep the i flag of a pattern', () => {
    const functions = toCheckFunctions({ tag: caselessWordRegex })

    expect(functions.tag('News')).toBe(true)
  })

  it('should keep a function as given', () => {
    const isNews: CheckFunction = (value) => {
      return value === 'news'
    }
    const functions = toCheckFunctions({ tag: isNews })

    expect(functions.tag).toBe(isNews)
  })

  it('should pass the row values on to a row check', () => {
    const isGroupTopic: RowCheckFunction = (value, params) => {
      return params.group === value
    }
    const functions = toCheckFunctions({ topic: isGroupTopic })

    expect(functions.topic('media', { group: 'media' })).toBe(true)
  })

  it('should check a host without its port', () => {
    const functions = toCheckFunctions({ host: exampleHostRegex }, ['host'])

    expect(functions.host('example.com:8080')).toBe(true)
  })

  it('should give a host function the host without its port', () => {
    const value = 'example.com:8080'
    const hosts: Array<string> = []
    const functions = toCheckFunctions(
      {
        host: (host) => {
          hosts.push(host)

          return true
        },
      },
      ['host'],
    )

    functions.host(value)

    expect(hosts).toEqual(['example.com'])
  })

  it('should keep a port in a value that holds no host', () => {
    const functions = toCheckFunctions({ id: digitsRegex }, ['host'])

    expect(functions.id('42:8080')).toBe(false)
  })

  it('should skip a name without a check', () => {
    const functions = toCheckFunctions({
      id: digitsRegex,
      tag: undefined,
    })

    expect(Object.keys(functions)).toEqual(['id'])
  })

  it('should skip a host name without a check', () => {
    const functions = toCheckFunctions({}, ['host'])

    expect(Object.keys(functions)).toHaveLength(0)
  })

  it('should return no functions without checks', () => {
    const functions = toCheckFunctions()

    expect(Object.keys(functions)).toHaveLength(0)
  })

  it('should throw on a pattern with the g flag', () => {
    const throwing = () => toCheckFunctions({ id: globalDigitsRegex })

    expect(throwing).toThrow('The check of id is a pattern with a g or y flag')
  })

  it('should throw on a pattern with the y flag', () => {
    const throwing = () => toCheckFunctions({ id: stickyDigitsRegex })

    expect(throwing).toThrow('The check of id is a pattern with a g or y flag')
  })

  it('should throw on a pattern without a start anchor', () => {
    const throwing = () => toCheckFunctions({ id: unstartedDigitsRegex })

    expect(throwing).toThrow('The check of id is a pattern without ^ at its start and $ at its end')
  })

  it('should throw on a pattern without an end anchor', () => {
    const throwing = () => toCheckFunctions({ id: unendedDigitsRegex })

    expect(throwing).toThrow('The check of id is a pattern without ^ at its start and $ at its end')
  })

  it('should throw on a pattern with a named group', () => {
    const throwing = () => toCheckFunctions({ id: namedGroupRegex })

    expect(throwing).toThrow('The check of id is a pattern with a backreference or a named group')
  })

  it('should throw on a pattern with a backreference', () => {
    const throwing = () => toCheckFunctions({ id: backreferenceRegex })

    expect(throwing).toThrow('The check of id is a pattern with a backreference or a named group')
  })
})
