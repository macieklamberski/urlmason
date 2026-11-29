import { describe, expect, it } from 'bun:test'
import extendedTests from 'uritemplate-test/extended-tests.json' with { type: 'json' }
import negativeTests from 'uritemplate-test/negative-tests.json' with { type: 'json' }
import specExamples from 'uritemplate-test/spec-examples.json' with { type: 'json' }
import { parseTemplate as parseOracleTemplate } from 'url-template'
import { defineTable } from './tables.js'

type SuiteGroup = {
  variables: Record<string, unknown>
  testcases: Array<Array<unknown>>
}

type SuiteCase = {
  template: string
  variables: Record<string, unknown>
  expected: Array<string>
}

// The suite writes templates without an origin, as `{var}`, and a table takes only full URLs.
const origin = 'https://example.com/'
const strict = { encoding: 'strict' } as const

const toCases = (suite: Record<string, SuiteGroup>): Record<string, SuiteCase> => {
  const cases: Record<string, SuiteCase> = {}

  for (const [group, { variables, testcases }] of Object.entries(suite)) {
    for (const [template, expected] of testcases) {
      cases[`${group}: ${template}`] = {
        template: `${origin}${template}`,
        variables,
        expected: [expected].flat().map((url) => `${origin}${url}`),
      }
    }
  }

  return cases
}

const cases = {
  ...toCases(specExamples),
  ...toCases(extendedTests),
}
const failures = toCases(negativeTests)

const buildCase = ({ template, variables }: SuiteCase): string | undefined => {
  // @ts-expect-error: The suite holds numbers, which a table writes as their text.
  return defineTable([{ key: 'case', main: template }]).buildUrl('case', variables, strict)
}

const builtCases: Array<string> = [
  'Level 1 Examples: {var}',
  "Level 1 Examples: '{var}'",
  'Level 1 Examples: {hello}',
  'Level 2 Examples: {+var}',
  'Level 2 Examples: {+hello}',
  'Level 2 Examples: {+path}/here',
  'Level 3 Examples: {?x,y}',
  'Level 3 Examples: ?fixed=yes{&x}',
  'Level 4 Examples: {list}',
  'Level 4 Examples: {keys}',
  'Level 4 Examples: {/list*}',
  'Level 4 Examples: {/keys*}',
  'Level 4 Examples: {+list}',
  'Level 4 Examples: {+keys}',
  'Level 4 Examples: {#list}',
  'Level 4 Examples: {#keys}',
  'Level 4 Examples: {?list}',
  'Level 4 Examples: {?keys}',
  'Level 4 Examples: {?list*}',
  'Level 4 Examples: {?keys*}',
  'Additional Examples 1: {?assoc_special_chars*}',
  'Additional Examples 3: Empty Variables: {?empty_list*}',
  'Additional Examples 3: Empty Variables: {?empty_assoc*}',
  'Additional Examples 4: Numeric Keys: {?1337*}',
  'Additional Examples 4: Numeric Keys: {?german*}',
  'Additional Examples 1: {/id*}',
  'Additional Examples 1: {random}',
  'Additional Examples 1: /set{?number}',
  'Additional Examples 1: /sparql{?query}',
  'Additional Examples 1: /go{?uri}',
  'Additional Examples 1: /service{?word}',
  'Additional Examples 2: {/id*}{?fields,token}',
  'Additional Examples 3: Empty Variables: {?empty_list}',
  'Additional Examples 3: Empty Variables: {?empty_assoc}',
  'Additional Examples 4: Numeric Keys: {?42}',
  'Additional Examples 2: {/id*}',
  'Additional Examples 4: Numeric Keys: {42}',
  'Additional Examples 4: Numeric Keys: {1337}',
  'Additional Examples 6: Reserved Expansion: {id}',
  'Additional Examples 6: Reserved Expansion: {not_pct}',
  'Additional Examples 6: Reserved Expansion: {list}',
  'Additional Examples 6: Reserved Expansion: {keys}',
  'Additional Examples 6: Reserved Expansion: {+id}',
  'Additional Examples 6: Reserved Expansion: {+not_pct}',
  'Additional Examples 6: Reserved Expansion: {+list}',
  'Additional Examples 6: Reserved Expansion: {+keys}',
  'Additional Examples 6: Reserved Expansion: {#id}',
  'Additional Examples 6: Reserved Expansion: {#not_pct}',
  'Additional Examples 6: Reserved Expansion: {#list}',
  'Additional Examples 6: Reserved Expansion: {#keys}',
  'Additional Examples 8: Literal Encoding: café/{var}',
  'Additional Examples 8: Literal Encoding: x%20y/{var}',
  'Additional Examples 8: Literal Encoding: x%20y{var}z%20w',
  'Level 3 Examples: {?x,y,empty}',
  'Additional Examples 1: /search.{format}{?q,geocode,lang,locale,page,result_type}',
  'Additional Examples 1: /loc{?long,lat}',
  'Additional Examples 5: Explode Combinations: {?id,token,keys*}',
]

const differentCases: Array<string> = ['Additional Examples 3: Empty Variables: {/empty_list*}']

// A name may hold a hyphen, as the platforms write them, where RFC 6570 refuses one.
const hyphenFailures: Array<string> = ['Failure Tests: /sparql{?query,default-graph-uri}']

const refusedCases = Object.keys(cases).filter((name) => {
  return ![...builtCases, ...differentCases].includes(name)
})

describe('RFC 6570 test suite', () => {
  it.each(builtCases)('should build %s as the suite does', (name) => {
    const value = cases[name]
    const built = String(buildCase(value))

    expect(value.expected).toContain(built)
  })

  it.each(refusedCases)('should refuse %s, whose operator no table takes', (name) => {
    const throwing = () => defineTable([{ key: 'case', main: cases[name].template }])

    expect(throwing).toThrow()
  })

  it('should build Failure Tests: /sparql{?query,default-graph-uri}, whose name holds a hyphen', () => {
    const value = failures['Failure Tests: /sparql{?query,default-graph-uri}']
    const expected =
      'https://example.com//sparql?query=PREFIX%20dc%3A%20%3Chttp%3A%2F%2Fpurl.org%2Fdc%2Felements%2F1.1%2F%3E%20SELECT%20%3Fbook%20%3Fwho%20WHERE%20%7B%20%3Fbook%20dc%3Acreator%20%3Fwho%20%7D&default-graph-uri=http%3A%2F%2Fwww.example%2Fbook%2F,http%3A%2F%2Fwww.example%2Fpapers%2F'

    expect(buildCase(value)).toBe(expected)
  })

  it.each(Object.keys(failures).filter((name) => !hyphenFailures.includes(name)))(
    'should refuse the malformed %s',
    (name) => {
      const throwing = () => buildCase(failures[name])

      expect(throwing).toThrow()
    },
  )

  it.todo('should build an empty list in a list slot as nothing, its slash too', () => {
    // {/empty_list*} with [] builds the URL without the slot. A table builds no URL from an empty
    // list, so a value left out never yields a URL that names nothing.
  })
})

const oracleCases: Array<[string, Record<string, string | Array<string>>]> = [
  ['https://example.com/notes/{title}', { title: "Hello World! (it's *new*)" }],
  ['https://example.com/notes/{title}', { title: 'café 50% x/y' }],
  ['https://example.com/docs{/path*}', { path: ['guide', 'first steps;now'] }],
  ['https://example.com/search?q={query}', { query: 'a,b&c=d+e' }],
  ['https://{user}.example.com/feed', { user: 'alice' }],
]

describe('url-template', () => {
  it.each(oracleCases)('should build %s as url-template expands it', (template, values) => {
    const table = defineTable([{ key: 'case', main: template }])
    const expected = parseOracleTemplate(template).expand(values)

    expect(table.buildUrl('case', values, strict)).toBe(expected)
  })
})
