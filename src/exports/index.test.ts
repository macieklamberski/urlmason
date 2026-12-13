import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const exportedTypeRegex = /^export type (\w+)/gm
const lineCommentRegex = /\/\/.*$/gm

describe('index', () => {
  const typesSource = readFileSync(join(import.meta.dir, '..', 'types.ts'), 'utf8')
  const indexFile = readFileSync(join(import.meta.dir, 'index.ts'), 'utf8')
  const indexSource = indexFile.replace(lineCommentRegex, '')
  const typeMatches = [...typesSource.matchAll(exportedTypeRegex)]
  const typeNames: Array<string> = typeMatches.map(([, name]) => name)

  it.each(typeNames)('should export the type %s', (name) => {
    const exportedRegex = new RegExp(`\\b${name},`)

    expect(indexSource).toMatch(exportedRegex)
  })
})
