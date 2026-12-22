import { describe, expect, it } from 'bun:test'
import {
  type CheckNames,
  isPairFragment,
  type NamedTemplate,
  type ReservedPlacement,
  type TemplateNameLists,
  validateAdjacentValues,
  validateBareNames,
  validateBasePlacement,
  validateBraces,
  validateCaseMark,
  validateCheckNames,
  validateCheckRegexAnchors,
  validateCheckRegexFlags,
  validateDotSegments,
  validateEntityNames,
  validateExpressions,
  validateFragment,
  validateHostEnd,
  validateHostEntries,
  validateHostLabels,
  validateHostText,
  validateKeywords,
  validateListNames,
  validateListPairs,
  validateListSplit,
  validateOldSpellings,
  validateOpenTail,
  validateOptionalPlacement,
  validateParamNames,
  validatePatternGroups,
  validatePrototypeNames,
  validateQueryPlaceholders,
  validateQueryValueNames,
  validateReservedNames,
  validateReservedPlacement,
  validateSemicolons,
  validateTemplateMatch,
  validateTenantHost,
} from './rules.js'
import { type ListSplit, parseTemplate } from './templates.js'
import type { UrlHosts, UrlLenient } from './types.js'

const dottedHostRegex = /^example\.org\.$/

type RefusedCase = {
  value: string
  expected: string
}

type FragmentCase = {
  body: string
  fragment?: string
}

const wholeTextRegex = /^(.+)$/
const anchoredRegex = /^\d+$/i

const statefulChecks: Array<RegExp> = [/^\d+$/g, /^\d+$/y]
const unanchoredChecks: Array<RegExp> = [/\d+$/, /^\d+/, /^\d+\$/]
const escapedBackslashRegex = /^a\\$/
const groupPatterns: Array<RegExp> = [
  /^(\w)\1$/,
  /^(\w)(\w)\2$/,
  /^(?<letter>\w)\k<letter>$/,
  /^(?<year>\d{4})$/,
]
const plainGroupPatterns: Array<RegExp> = [/^(\d+)-(\w+)$/, /^(?=\d)\w+$/, /^(?<=a)\w+$/, /^\\1$/]

describe('validateOldSpellings', () => {
  const refusedTemplates: Array<RefusedCase> = [
    {
      value: 'https://example.com/{id}/{*}',
      expected: 'The template https://example.com/{id}/{*} writes /{*}, which is spelled {/tail*}',
    },
    {
      value: 'https://example.com/search?{query}',
      expected:
        'The template https://example.com/search?{query} writes ?{query}, which is spelled {?query*}',
    },
    {
      value: 'https://example.com/-/{labels*}',
      expected:
        'The template https://example.com/-/{labels*} writes /{labels*}, which is spelled {/labels*}',
    },
  ]

  it.each(refusedTemplates)('should throw for $value', ({ value, expected }) => {
    const throwing = () => validateOldSpellings(value)

    expect(throwing).toThrow(expected)
  })
})

describe('validateBraces', () => {
  const refusedTemplates: Array<RefusedCase> = [
    {
      value: 'https://example.com/{/id*',
      expected:
        'The template https://example.com/{/id* writes a brace outside a complete expression',
    },
  ]

  it.each(refusedTemplates)('should throw for $value', ({ value, expected }) => {
    const throwing = () => validateBraces(value)

    expect(throwing).toThrow(expected)
  })
})

describe('validateExpressions', () => {
  const refusedTemplates: Array<RefusedCase> = [
    {
      value: 'https://example.com/feed{*}',
      expected: 'The template https://example.com/feed{*} writes {*}, which is spelled {/tail*}',
    },
    {
      value: 'https://example.com/{.format}',
      expected:
        'The template https://example.com/{.format} writes {.format}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{+path,x}',
      expected:
        'The template https://example.com/{+path,x} writes {+path,x}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{+path*}',
      expected:
        'The template https://example.com/{+path*} writes {+path*}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{#section,part}',
      expected:
        'The template https://example.com/{#section,part} writes {#section,part}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{#section*}',
      expected:
        'The template https://example.com/{#section*} writes {#section*}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{;id}',
      expected:
        'The template https://example.com/{;id} writes {;id}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{id:3}',
      expected:
        'The template https://example.com/{id:3} writes {id:3}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{owner,repo}',
      expected:
        'The template https://example.com/{owner,repo} writes {owner,repo}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{/path}',
      expected:
        'The template https://example.com/{/path} writes {/path}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{}',
      expected:
        'The template https://example.com/{} writes {}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/search{?query*,page}',
      expected:
        'The template https://example.com/search{?query*,page} writes {?query*,page}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/feed{/*}',
      expected:
        'The template https://example.com/feed{/*} writes {/*}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/feed{?}',
      expected:
        'The template https://example.com/feed{?} writes {?}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/feed{&}',
      expected:
        'The template https://example.com/feed{&} writes {&}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{a+b}',
      expected:
        'The template https://example.com/{a+b} writes {a+b}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{+}',
      expected:
        'The template https://example.com/{+} writes {+}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/feed{#}',
      expected:
        'The template https://example.com/feed{#} writes {#}, an operator or modifier no template takes',
    },
    {
      value: 'https://example.com/{a#b}',
      expected:
        'The template https://example.com/{a#b} writes {a#b}, an operator or modifier no template takes',
    },
    {
      value: 'https://{labels*}.example.com/feed',
      expected:
        'The template https://{labels*}.example.com/feed writes {labels*}, an operator or modifier no template takes',
    },
  ]

  it.each(refusedTemplates)('should throw for $value', ({ value, expected }) => {
    const throwing = () => validateExpressions(value)

    expect(throwing).toThrow(expected)
  })

  it('should take every expression a template may write', () => {
    const value = 'https://example.com/{id}{/path*}/{+url}{?page,query*}{#section}'
    const throwing = () => validateExpressions(value)

    expect(throwing).not.toThrow()
  })
})

describe('validateAdjacentValues', () => {
  const separatedTemplates: Array<string> = [
    'https://example.com/{slug}-{id}',
    'https://example.com/{user}{/tail*}',
    'https://example.com/{section}{/tags*}',
    '{scheme}://{host}{/base*}/feed',
    '{scheme}://{host}{/base*}{/path*}.atom',
    'https://example.com/feed{?page}',
    'https://example.com/feed?alt=rss{&page}',
    'https://example.com/{page}{#section}',
  ]
  const refusedTemplates: Array<RefusedCase> = [
    {
      value: 'https://example.com/{first}{second}',
      expected:
        'The template https://example.com/{first}{second} writes {first}{second}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://{blog}{site}.example.com/feed',
      expected:
        'The template https://{blog}{site}.example.com/feed writes {blog}{site}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://example.com/search?q={first}{second}',
      expected:
        'The template https://example.com/search?q={first}{second} writes {first}{second}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://example.com/spip.php?article{id}{slug}',
      expected:
        'The template https://example.com/spip.php?article{id}{slug} writes {id}{slug}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://example.com/feed#{first}{second}',
      expected:
        'The template https://example.com/feed#{first}{second} writes {first}{second}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://example.com/{+path}{format}/feed',
      expected:
        'The template https://example.com/{+path}{format}/feed writes {+path}{format}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://example.com/{+path}{/tags*}',
      expected:
        'The template https://example.com/{+path}{/tags*} writes {+path}{/tags*}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://example.com{/sections*}{/tags*}',
      expected:
        'The template https://example.com{/sections*}{/tags*} writes {/sections*}{/tags*}, two values with no fixed text between them, so the two are split by a guess',
    },
    {
      value: 'https://example.com{/sections*}{slug}',
      expected:
        'The template https://example.com{/sections*}{slug} writes {/sections*}{slug}, two values with no fixed text between them, so the two are split by a guess',
    },
  ]

  it.each(refusedTemplates)('should throw for $value', ({ value, expected }) => {
    const throwing = () => validateAdjacentValues(value)

    expect(throwing).toThrow(expected)
  })

  it.each(separatedTemplates)('should take %p', (value) => {
    const throwing = () => validateAdjacentValues(value)

    expect(throwing).not.toThrow()
  })
})

describe('validateKeywords', () => {
  const misplacedKeywords: Array<string> = [
    'https://example.com/feed?page={base}',
    'https://example.com/{/tail*}/feed',
    'https://example.com/{/base*}',
    'https://example.com/feed{?page,tail}',
    'https://example.com/raw/{+base}',
    'https://example.com/feed{#tail}',
    '{base}://example.com/feed',
  ]
  const keywordLikeTemplates: Array<string> = [
    'https://example.com/{tails}/feed',
    'https://example.com{/basement*}/feed',
    'https://example.com/{host}/{domain}/{scheme}',
  ]

  it.each(misplacedKeywords)('should throw for a keyword in %s', (value) => {
    const throwing = () => validateKeywords(value, [value])

    expect(throwing).toThrow('but base is only {/base*} right behind the host and tail only')
  })

  it('should name the expression that writes the keyword', () => {
    const value = 'https://example.com/{tail}/feed'
    const throwing = () => validateKeywords(value, [value])

    expect(throwing).toThrow(
      'The template https://example.com/{tail}/feed writes {tail}, but base is only {/base*} right behind the host and tail only {/tail*} at the end of the path',
    )
  })

  it.each(keywordLikeTemplates)('should take %s', (value) => {
    const throwing = () => validateKeywords(value, [value])

    expect(throwing).not.toThrow()
  })

  it('should take parts left out', () => {
    const value = 'https://example.com/feed'
    const throwing = () => validateKeywords(value, [undefined, ''])

    expect(throwing).not.toThrow()
  })
})

describe('validateHostText', () => {
  it('should throw for a port', () => {
    const value = 'https://example.com:8080/{id}'
    const throwing = () => validateHostText(value, 'example.com:8080')

    expect(throwing).toThrow(
      'The template https://example.com:8080/{id} writes a port or a user in its host, which no URL reads',
    )
  })

  it('should throw for a user', () => {
    const value = 'https://alice@example.com/{id}'
    const throwing = () => validateHostText(value, 'alice@example.com')

    expect(throwing).toThrow(
      'The template https://alice@example.com/{id} writes a port or a user in its host, which no URL reads',
    )
  })

  it('should take a host of labels and placeholders', () => {
    const value = 'https://{blog}.example.com/feed'
    const throwing = () => validateHostText(value, '{blog}.example.com')

    expect(throwing).not.toThrow()
  })
})

describe('validateHostEnd', () => {
  it('should throw for a host that ends in a dot', () => {
    const value = 'https://example.com./{id}'
    const throwing = () => validateHostEnd(value, 'example.com.')

    expect(throwing).toThrow(
      'The template https://example.com./{id} writes a host that ends in a dot, which no URL reads',
    )
  })

  it('should take a host that ends in a placeholder', () => {
    const value = 'https://example.{tld}/{id}'
    const throwing = () => validateHostEnd(value, 'example.{tld}')

    expect(throwing).not.toThrow()
  })
})

describe('validateHostEntries', () => {
  it('should throw for a string entry that ends in a dot', () => {
    const value: UrlHosts = { exact: ['example.com', 'example.org.'] }
    const throwing = () => validateHostEntries(value)

    expect(throwing).toThrow('The hosts.exact entry example.org. ends in a dot, which no URL reads')
  })

  it('should take a pattern and a function beside string entries', () => {
    const value: UrlHosts = {
      exact: ['example.com', dottedHostRegex],
      tenant: [(host) => host.endsWith('.')],
    }
    const throwing = () => validateHostEntries(value)

    expect(throwing).not.toThrow()
  })
})

describe('validateHostLabels', () => {
  it('should take a fixed label outside ASCII', () => {
    const value = 'https://bücher.example/feed'
    const throwing = () => validateHostLabels(value, 'bücher.example')

    expect(throwing).not.toThrow()
  })

  it('should throw for a label with a value and text outside ASCII', () => {
    const value = 'https://{blog}-bücher.example/feed'
    const throwing = () => validateHostLabels(value, '{blog}-bücher.example')

    expect(throwing).toThrow(
      'The template https://{blog}-bücher.example/feed writes a host label with a value and text outside ASCII, which no URL reads',
    )
  })

  it('should take a value beside a fixed label outside ASCII', () => {
    const value = 'https://{blog}.bücher.example/feed'
    const throwing = () => validateHostLabels(value, '{blog}.xn--bcher-kva.example')

    expect(throwing).not.toThrow()
  })
})

describe('validateDotSegments', () => {
  it('should throw for a fixed dot segment', () => {
    const value = 'https://example.com/./{id}'
    const throwing = () => validateDotSegments(value, '/./{id}')

    expect(throwing).toThrow(
      'The template https://example.com/./{id} writes the segment ., which a URL parser resolves away',
    )
  })

  it('should throw for a fixed dot segment written escaped', () => {
    const value = 'https://example.com/x/%2E%2e/{id}'
    const throwing = () => validateDotSegments(value, '/x/%2E%2e/{id}')

    expect(throwing).toThrow(
      'The template https://example.com/x/%2E%2e/{id} writes the segment %2E%2e, which a URL parser resolves away',
    )
  })

  it('should take a segment that holds a dot beside other text', () => {
    const value = 'https://example.com/.well-known/{id}.xml'
    const throwing = () => validateDotSegments(value, '/.well-known/{id}.xml')

    expect(throwing).not.toThrow()
  })
})

describe('validateListPairs', () => {
  it('should throw for two lists with only a value between them', () => {
    const value = 'https://example.com{/sections*}/{lang}{/tags*}'
    const throwing = () => validateListPairs(value, '{/sections*}/{lang}{/tags*}')

    expect(throwing).toThrow(
      'The template https://example.com{/sections*}/{lang}{/tags*} writes {/sections*} and {/tags*} with no fixed text between them, so the two are split by a guess',
    )
  })

  it('should take two lists with fixed text between them', () => {
    const value = 'https://example.com{/project*}/tree/{branch}{/file*}'
    const throwing = () => validateListPairs(value, '{/project*}/tree/{branch}{/file*}')

    expect(throwing).not.toThrow()
  })

  it('should take the base in front of a list', () => {
    const value = '{scheme}://{host}{/base*}{/path*}/feed/'
    const throwing = () => validateListPairs(value, '{/base*}{/path*}/feed/')

    expect(throwing).not.toThrow()
  })
})

describe('validateBasePlacement', () => {
  it('should throw for a base behind a host of more than one placeholder', () => {
    const value = 'https://{blog}.{domain}{/base*}/feed'
    const throwing = () => validateBasePlacement(value, undefined, '{/base*}/feed')

    expect(throwing).toThrow(
      'The template https://{blog}.{domain}{/base*}/feed writes {/base*} behind a host other than one placeholder, where no URL reads it',
    )
  })

  it('should take a base behind a host of one placeholder', () => {
    const value = '{scheme}://{site}{/base*}/feed'
    const throwing = () => validateBasePlacement(value, 'site', '{/base*}/feed')

    expect(throwing).not.toThrow()
  })

  it('should take a list named otherwise behind a fixed host', () => {
    const value = 'https://example.com{/sections*}/feed'
    const throwing = () => validateBasePlacement(value, undefined, '{/sections*}/feed')

    expect(throwing).not.toThrow()
  })
})

describe('validateFragment', () => {
  const template = 'https://example.com/watch#{/path*}'
  const refusedFragments: Array<FragmentCase> = [
    {
      body: 'https://example.com/watch',
      fragment: '',
    },
    {
      body: 'https://example.com/watch',
      fragment: '{/path*}',
    },
    {
      body: 'https://example.com/watch',
      fragment: 'page{?page}',
    },
    {
      body: 'https://example.com/watch',
      fragment: 'top{#section}',
    },
    {
      body: 'https://example.com/watch',
      fragment: '{&end}',
    },
    {
      body: 'https://example.com/watch',
      fragment: '!/video/{id}{&end}',
    },
    {
      body: 'https://example.com/watch{',
    },
    {
      body: 'https://example.com/watch#more',
    },
  ]

  it.each(refusedFragments)('should throw for %o', ({ body, fragment }) => {
    const throwing = () => validateFragment(template, body, fragment)

    expect(throwing).toThrow('Not a URL template: https://example.com/watch#{/path*}')
  })

  it('should take a fragment of fixed text and values', () => {
    const value = 'https://example.com/watch#!/video/{id}'
    const throwing = () => validateFragment(value, 'https://example.com/watch', '!/video/{id}')

    expect(throwing).not.toThrow()
  })

  it('should take optional names behind the pairs of a fragment read as pairs', () => {
    const value = 'https://example.com/watch#t={t}{&end}'
    const throwing = () => {
      validateFragment(value, 'https://example.com/watch', 't={t}{&end}', true)
    }

    expect(throwing).not.toThrow()
  })

  it('should throw for optional names behind a fragment not read as pairs', () => {
    const value = 'https://example.com/watch#t={t}{&end}'
    const throwing = () => validateFragment(value, 'https://example.com/watch', 't={t}{&end}')

    expect(throwing).toThrow('Not a URL template: https://example.com/watch#t={t}{&end}')
  })
})

describe('validateBareNames', () => {
  const takenFragments: Array<string> = [
    't={t}&muted=',
    't={t}{&end}',
    '!/video/{id}',
    'muted',
    '!/video/{id}&autoplay=1',
    't={t}&',
    '&t={t}',
  ]

  it('should throw for a name with no = beside the pairs of a fragment', () => {
    const value = 'https://example.com/watch#t={t}&muted'
    const throwing = () => validateBareNames(value, 't={t}&muted')

    expect(throwing).toThrow('Not a URL template: https://example.com/watch#t={t}&muted')
  })

  it('should throw for a name with no = beside pairs and an empty part', () => {
    const value = 'https://example.com/watch#t={t}&&muted'
    const throwing = () => validateBareNames(value, 't={t}&&muted')

    expect(throwing).toThrow('Not a URL template: https://example.com/watch#t={t}&&muted')
  })

  it.each(takenFragments)('should take %s', (fragment) => {
    const throwing = () => validateBareNames('https://example.com/watch', fragment)

    expect(throwing).not.toThrow()
  })
})

describe('isPairFragment', () => {
  const pairFragments = [
    't={t}',
    't={t}&end={end}',
    't={t}{&end,l}',
    '!v={id}&feature=related',
    't=',
    't={t}&muted=',
    't={t}&',
    '&t={t}',
    't={t}&&end={end}',
    't={t}&{&end}',
  ]
  const otherFragments = [
    '!/video/{id}',
    'section',
    '/watch?v={id}',
    '{&end}',
    'rss',
    't={t}&muted',
    '!/video/{id}&autoplay=1',
    '&',
    '&{&end}',
    't={t}{&end}&x=1',
  ]

  it.each(pairFragments)('should return true for %s', (value) => {
    expect(isPairFragment(value)).toBe(true)
  })

  it.each(otherFragments)('should return false for %s', (value) => {
    expect(isPairFragment(value)).toBe(false)
  })
})

describe('validateTemplateMatch', () => {
  it('should throw for optional names behind a query in front of the end', () => {
    const value = 'https://example.com/feed?alt=rss{&page}/more'
    const match = wholeTextRegex.exec(value)
    const throwing = () => validateTemplateMatch(value, value, match)

    expect(throwing).toThrow('Not a URL template: https://example.com/feed?alt=rss{&page}/more')
  })

  it('should throw for a template its pattern does not match', () => {
    const value = 'example.com/feed'
    const throwing = () => validateTemplateMatch(value, value, null)

    expect(throwing).toThrow('Not a URL template: example.com/feed')
  })

  it('should throw for optional names in front of the end', () => {
    const value = 'https://example.com/feed{?page}/more'
    const match = wholeTextRegex.exec(value)
    const throwing = () => validateTemplateMatch(value, value, match)

    expect(throwing).toThrow('Not a URL template: https://example.com/feed{?page}/more')
  })

  it('should take a template its pattern matches', () => {
    const value = 'https://example.com/feed'
    const match = wholeTextRegex.exec(value)
    const throwing = () => validateTemplateMatch(value, value, match)

    expect(throwing).not.toThrow()
  })
})

describe('validateReservedPlacement', () => {
  it('should take a list in the path beside a reserved value in the fragment', () => {
    const value: ReservedPlacement = {
      template: 'https://example.com/x{/path*}#!/{+rest}',
      base: 'https://example.com/x{/path*}',
      ownText: 'httpsexample.com',
      reservedNames: [],
      besideNames: [],
    }
    const throwing = () => validateReservedPlacement(value)

    expect(throwing).not.toThrow()
  })

  it('should throw for a reserved value in the host', () => {
    const value: ReservedPlacement = {
      template: 'https://{+host}/feed',
      base: 'https://{+host}/feed',
      ownText: 'https{+host}',
      reservedNames: [],
      besideNames: [],
    }
    const throwing = () => validateReservedPlacement(value)

    expect(throwing).toThrow(
      'The template https://{+host}/feed writes {+host} outside its path, or beside a list or an open tail',
    )
  })

  it('should throw for a reserved value beside a list', () => {
    const value: ReservedPlacement = {
      template: 'https://example.com{/path*}/x/{+url}',
      base: 'https://example.com{/path*}/x/{+url}',
      ownText: 'httpsexample.com',
      reservedNames: ['url'],
      besideNames: [],
    }
    const throwing = () => validateReservedPlacement(value)

    expect(throwing).toThrow(
      'The template https://example.com{/path*}/x/{+url} writes {+url} outside its path, or beside a list or an open tail',
    )
  })

  it('should take a reserved value beside a list it may sit beside', () => {
    const value: ReservedPlacement = {
      template: 'https://example.com{/options*}/{+url}',
      base: 'https://example.com{/options*}/{+url}',
      ownText: 'httpsexample.com',
      reservedNames: ['url'],
      besideNames: ['options*'],
    }
    const throwing = () => validateReservedPlacement(value)

    expect(throwing).not.toThrow()
  })
})

describe('validateOptionalPlacement', () => {
  it('should throw for `?` names behind a query', () => {
    const value = 'https://example.com/feed?alt=rss{?page}'
    const throwing = () => validateOptionalPlacement(value, '?', '?alt=rss')

    expect(throwing).toThrow('Not a URL template: https://example.com/feed?alt=rss{?page}')
  })

  it('should throw for `&` names with no query', () => {
    const value = 'https://example.com/feed{&page}'
    const throwing = () => validateOptionalPlacement(value, '&', undefined)

    expect(throwing).toThrow('Not a URL template: https://example.com/feed{&page}')
  })

  it('should take `&` names behind a query', () => {
    const value = 'https://example.com/feed?alt=rss{&page}'
    const throwing = () => validateOptionalPlacement(value, '&', '?alt=rss')

    expect(throwing).not.toThrow()
  })
})

describe('validateQueryPlaceholders', () => {
  it('should throw for a placeholder in the name of a pair with a value', () => {
    const value = 'https://example.com/feed?{name}=1'
    const throwing = () => validateQueryPlaceholders(value, [], [['{name}', '1']], '?{name}=1')

    expect(throwing).toThrow('Not a URL template: https://example.com/feed?{name}=1')
  })

  it('should throw for a flag written escaped', () => {
    const value = 'https://example.com/spip.php?article%7Bid%7D'
    const throwing = () => {
      return validateQueryPlaceholders(value, ['article{id}'], [], '?article%7Bid%7D')
    }

    expect(throwing).toThrow('Not a URL template: https://example.com/spip.php?article%7Bid%7D')
  })

  it('should throw for an escaped placeholder beside the same placeholder', () => {
    const value = 'https://example.com/p?{id}&%7Bid%7D'
    const throwing = () => {
      return validateQueryPlaceholders(value, ['{id}', '{id}'], [], '?{id}&%7Bid%7D')
    }

    expect(throwing).toThrow('Not a URL template: https://example.com/p?{id}&%7Bid%7D')
  })

  it('should throw for an escaped placeholder in a fixed value', () => {
    const value = 'https://example.com/f?q=%7Bx%7D'
    const throwing = () => validateQueryPlaceholders(value, [], [['q', '{x}']], '?q=%7Bx%7D')

    expect(throwing).toThrow('Not a URL template: https://example.com/f?q=%7Bx%7D')
  })

  it('should throw for a list in a query value', () => {
    const value = 'https://example.com/x?q={/tags*}'
    const throwing = () => validateQueryPlaceholders(value, [], [['q', '{/tags*}']], '?q={/tags*}')

    expect(throwing).toThrow('Not a URL template: https://example.com/x?q={/tags*}')
  })

  it('should take a flag whose fixed text holds an escape', () => {
    const value = 'https://example.com/p?caf%C3%A9{id}'
    const throwing = () => validateQueryPlaceholders(value, ['café{id}'], [], '?caf%C3%A9{id}')

    expect(throwing).not.toThrow()
  })

  it('should take a placeholder in the name of a flag', () => {
    const value = 'https://example.com/spip.php?article{id}'
    const throwing = () => validateQueryPlaceholders(value, ['article{id}'], [], '?article{id}')

    expect(throwing).not.toThrow()
  })
})

describe('validateQueryValueNames', () => {
  it('should throw for a query name a placeholder also reads', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/{page}{?page}',
      queryValueNames: ['page'],
      placeholderNames: ['page'],
      reservedNames: [],
    }
    const throwing = () => validateQueryValueNames(value)

    expect(throwing).toThrow('Not a URL template: https://example.com/{page}{?page}')
  })

  it('should throw for a query name a reserved value also reads', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/{+url}{?url}',
      queryValueNames: ['url'],
      placeholderNames: [],
      reservedNames: ['url'],
    }
    const throwing = () => validateQueryValueNames(value)

    expect(throwing).toThrow('Not a URL template: https://example.com/{+url}{?url}')
  })

  it('should take query names no other part reads', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/{user}{?page}',
      queryValueNames: ['page'],
      placeholderNames: ['user'],
      reservedNames: [],
    }
    const throwing = () => validateQueryValueNames(value)

    expect(throwing).not.toThrow()
  })
})

describe('validateParamNames', () => {
  it('should throw for a parameter named twice', () => {
    const value = 'https://example.com/feed?types=page&types=post'
    const throwing = () => validateParamNames(value, ['types', 'types'])

    expect(throwing).toThrow('Not a URL template: https://example.com/feed?types=page&types=post')
  })

  it('should throw for a parameter named twice in two cases', () => {
    const value = 'https://example.com/feed{?a,A}'
    const throwing = () => validateParamNames(value, ['a', 'A'])

    expect(throwing).toThrow('Not a URL template: https://example.com/feed{?a,A}')
  })

  it('should take parameters named once', () => {
    const value = 'https://example.com/feed?types=page&format=rss'
    const throwing = () => validateParamNames(value, ['types', 'format'])

    expect(throwing).not.toThrow()
  })

  it('should take two names that read the same only in uppercase', () => {
    const value = 'https://example.com/feed{?straße,STRASSE}'
    const throwing = () => validateParamNames(value, ['straße', 'STRASSE'])

    expect(throwing).not.toThrow()
  })
})

describe('validateReservedNames', () => {
  it('should throw for a reserved value read twice', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/{+url}#{+url}',
      queryValueNames: [],
      placeholderNames: [],
      reservedNames: ['url', 'url'],
    }
    const throwing = () => validateReservedNames(value)

    expect(throwing).toThrow('Not a URL template: https://example.com/{+url}#{+url}')
  })

  it('should throw for a reserved value a placeholder also reads', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/{url}/{+url}',
      queryValueNames: [],
      placeholderNames: ['url'],
      reservedNames: ['url'],
    }
    const throwing = () => validateReservedNames(value)

    expect(throwing).toThrow('Not a URL template: https://example.com/{url}/{+url}')
  })

  it('should take a reserved value read once', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/{user}/{+url}',
      queryValueNames: [],
      placeholderNames: ['user'],
      reservedNames: ['url'],
    }
    const throwing = () => validateReservedNames(value)

    expect(throwing).not.toThrow()
  })
})

describe('validatePrototypeNames', () => {
  it('should throw for a reserved value named as a member of every object', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/go/{+constructor}',
      queryValueNames: [],
      placeholderNames: [],
      reservedNames: ['constructor'],
    }
    const throwing = () => validatePrototypeNames(value)

    expect(throwing).toThrow(
      'The template https://example.com/go/{+constructor} writes constructor, a name every object already holds',
    )
  })

  it('should throw for a placeholder named as a member of every object', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/u/{constructor}',
      queryValueNames: [],
      placeholderNames: ['constructor'],
      reservedNames: [],
    }
    const throwing = () => validatePrototypeNames(value)

    expect(throwing).toThrow(
      'The template https://example.com/u/{constructor} writes constructor, a name every object already holds',
    )
  })

  it('should throw for a query name named as a member of every object', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/u{?toString}',
      queryValueNames: ['toString'],
      placeholderNames: [],
      reservedNames: [],
    }
    const throwing = () => validatePrototypeNames(value)

    expect(throwing).toThrow(
      'The template https://example.com/u{?toString} writes toString, a name every object already holds',
    )
  })

  it('should take names no object holds', () => {
    const value: TemplateNameLists = {
      template: 'https://example.com/{user}/{+url}{?page}',
      queryValueNames: ['page'],
      placeholderNames: ['user'],
      reservedNames: ['url'],
    }
    const throwing = () => validatePrototypeNames(value)

    expect(throwing).not.toThrow()
  })
})

describe('validateCheckRegexFlags', () => {
  it.each(statefulChecks)('should throw for the stateful pattern %p', (value) => {
    const throwing = () => validateCheckRegexFlags('id', value)

    expect(throwing).toThrow(
      'The check of id is a pattern with a g or y flag, which answers differently on a second call',
    )
  })
})

describe('validateCheckRegexAnchors', () => {
  it.each(unanchoredChecks)('should throw for the unanchored pattern %p', (value) => {
    const throwing = () => validateCheckRegexAnchors('id', value)

    expect(throwing).toThrow('The check of id is a pattern without ^ at its start and $ at its end')
  })

  it('should take an anchored pattern', () => {
    const throwing = () => validateCheckRegexAnchors('id', anchoredRegex)

    expect(throwing).not.toThrow()
  })
  it('should take a pattern ending in an escaped backslash and the end anchor', () => {
    const throwing = () => validateCheckRegexAnchors('id', escapedBackslashRegex)

    expect(throwing).not.toThrow()
  })
})

describe('validatePatternGroups', () => {
  it.each(groupPatterns)('should throw for %p', (value) => {
    const throwing = () => validatePatternGroups('id', value)

    expect(throwing).toThrow(
      'The check of id is a pattern with a backreference or a named group, which points at another group once joined with other patterns',
    )
  })

  it.each(plainGroupPatterns)('should take %p', (value) => {
    const throwing = () => validatePatternGroups('id', value)

    expect(throwing).not.toThrow()
  })
})

describe('validateCheckNames', () => {
  const templates: CheckNames['templates'] = [
    {
      key: 'post',
      rowIndex: 0,
      names: ['year', 'slug'],
    },
    {
      key: 'user',
      rowIndex: 1,
      names: ['user'],
    },
  ]

  it('should throw for a value case mark of a value no template writes', () => {
    const value: CheckNames = {
      templates,
      rowCheckNames: [[], []],
      caseNames: ['locale'],
    }
    const throwing = () => validateCheckNames(value)

    expect(throwing).toThrow(
      'The valueCase mark names locale, a value no template of the table writes',
    )
  })

  it('should throw for a value case mark of a value a template reads as written', () => {
    const value: CheckNames = {
      templates: [{ key: 'raw', rowIndex: 0, names: ['path'], reservedNames: ['path'] }],
      rowCheckNames: [[]],
      caseNames: ['path'],
    }
    const throwing = () => validateCheckNames(value)

    expect(throwing).toThrow(
      'The valueCase mark names path, a value a template reads as written with {+path} or {#path}',
    )
  })

  it('should throw for a value case mark of a value one template reads as written', () => {
    const value: CheckNames = {
      templates: [
        { key: 'raw', rowIndex: 0, names: ['path'], reservedNames: ['path'] },
        { key: 'page', rowIndex: 1, names: ['path'], reservedNames: [] },
      ],
      rowCheckNames: [[], []],
      caseNames: ['path'],
    }
    const throwing = () => validateCheckNames(value)

    expect(throwing).toThrow(
      'The valueCase mark names path, a value a template reads as written with {+path} or {#path}',
    )
  })

  it('should throw for a check of a row of a value only another row writes', () => {
    const value: CheckNames = {
      templates,
      rowCheckNames: [['user'], []],
      caseNames: [],
    }
    const throwing = () => validateCheckNames(value)

    expect(throwing).toThrow('The post row checks user, a value none of its templates writes')
  })

  it('should take checks and a value case mark of values the templates write', () => {
    const value: CheckNames = {
      templates,
      rowCheckNames: [['slug'], ['user']],
      caseNames: ['slug'],
    }
    const throwing = () => validateCheckNames(value)

    expect(throwing).not.toThrow()
  })
})

describe('validateListSplit', () => {
  const listSplit: ListSplit = {
    list: 'options',
    reserved: 'url',
  }
  const splitCheckNames: Array<string> = ['options', 'url']

  it('should throw for a split with a check on neither value', () => {
    const throwing = () => validateListSplit('proxy', listSplit, ['user'])

    expect(throwing).toThrow(
      'The proxy row writes options in front of url with a check on neither, so the two are split by a guess',
    )
  })

  it.each(splitCheckNames)('should take a split with a check on %s', (value) => {
    const throwing = () => validateListSplit('proxy', listSplit, [value])

    expect(throwing).not.toThrow()
  })

  it('should take a template with no split', () => {
    const throwing = () => validateListSplit('proxy', undefined, [])

    expect(throwing).not.toThrow()
  })
})

describe('validateEntityNames', () => {
  const parsed = parseTemplate('https://example.com/feed?alt=rss&amp;page=1')

  it('should take names under the mark that start with no `amp;`', () => {
    const value = parseTemplate('https://example.com/feed?alt=rss')
    const throwing = () => validateEntityNames('feed', value, true)

    expect(throwing).not.toThrow()
  })

  it('should throw for a name that starts with `amp;` under the mark', () => {
    const throwing = () => validateEntityNames('feed', parsed, true)

    expect(throwing).toThrow(
      'The feed row sets amp;page, which the ampersand mark reads as another parameter',
    )
  })

  it('should take a name that starts with `amp;` without the mark', () => {
    const throwing = () => validateEntityNames('feed', parsed, false)

    expect(throwing).not.toThrow()
  })

  it('should throw for a flag that starts with `amp;` under the mark', () => {
    const value = parseTemplate('https://example.com/feed?alt=rss&amp;{id}')
    const throwing = () => validateEntityNames('feed', value, true)

    expect(throwing).toThrow(
      'The feed row sets amp;{id}, which the ampersand mark reads as another parameter',
    )
  })
})

describe('validateSemicolons', () => {
  it('should throw for a `;` in the query under the mark', () => {
    const options: UrlLenient = { semicolonSeparator: true }
    const throwing = () => validateSemicolons('feed', '?alt=rss;atom', options)

    expect(throwing).toThrow(
      'The feed row writes ; in its query, which semicolonSeparator reads as a separator',
    )
  })

  it('should take a `;` in the query without the mark', () => {
    const throwing = () => validateSemicolons('feed', '?alt=rss;atom', undefined)

    expect(throwing).not.toThrow()
  })
})

describe('validateTenantHost', () => {
  it('should throw for a tenant domain slot with no tenant domains', () => {
    const throwing = () => validateTenantHost('blog', 'domain', 0)

    expect(throwing).toThrow('No hosts for the blog row')
  })

  it('should take a tenant domain slot with tenant domains', () => {
    const throwing = () => validateTenantHost('blog', 'domain', 1)

    expect(throwing).not.toThrow()
  })

  it('should take a host with no tenant domain slot', () => {
    const throwing = () => validateTenantHost('blog', undefined, 0)

    expect(throwing).not.toThrow()
  })
})

describe('validateOpenTail', () => {
  it('should take a list in a template with no open tail', () => {
    const value = parseTemplate('https://example.com{/path*}/feed')
    const throwing = () => validateOpenTail('feed', value)

    expect(throwing).not.toThrow()
  })

  it('should throw for an open tail behind a list', () => {
    const value = parseTemplate('https://example.com{/path*}/feed{/tail*}')
    const throwing = () => validateOpenTail('feed', value)

    expect(throwing).toThrow(
      'The feed row writes {/tail*} in a path with path, which takes several segments, so the two are split by a guess',
    )
  })

  it('should take an open tail behind values of one segment', () => {
    const value = parseTemplate('https://example.com/{user}/feed{/tail*}')
    const throwing = () => validateOpenTail('feed', value)

    expect(throwing).not.toThrow()
  })
})

describe('validateCaseMark', () => {
  it('should take values that share a segment without the mark', () => {
    const value = parseTemplate('https://example.com/{user}-{lang}/feed')
    const throwing = () => validateCaseMark('feed', value, undefined)

    expect(throwing).not.toThrow()
  })

  it('should take values that share a segment with an empty mark', () => {
    const value = parseTemplate('https://example.com/{user}-{lang}/feed')
    const options: UrlLenient = { valueCase: [] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).not.toThrow()
  })

  it('should take values that share a segment under other lenient options', () => {
    const value = parseTemplate('https://example.com/{user}-{lang}/feed')
    const options: UrlLenient = { textCase: true, trailingSlash: true }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).not.toThrow()
  })

  it('should throw for a marked value that shares a segment beside other lenient options', () => {
    const value = parseTemplate('https://example.com/{user}-{lang}/feed')
    const options: UrlLenient = { textCase: true, valueCase: ['lang'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).toThrow(
      'The feed row marks the case of lang, which shares a part of its URL with another value',
    )
  })

  it('should take a marked value beside one list', () => {
    const value = parseTemplate('https://example.com{/path*}/{id}')
    const options: UrlLenient = { valueCase: ['id'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).not.toThrow()
  })

  it('should throw for a marked value that shares a segment', () => {
    const value = parseTemplate('https://example.com/{user}-{lang}/feed')
    const options: UrlLenient = { valueCase: ['lang'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).toThrow(
      'The feed row marks the case of lang, which shares a part of its URL with another value',
    )
  })

  it('should throw for a marked value that shares a host label', () => {
    const value = parseTemplate('https://{blog}-{user}.example.com/feed')
    const options: UrlLenient = { valueCase: ['blog'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).toThrow(
      'The feed row marks the case of blog, which shares a part of its URL with another value',
    )
  })

  it('should throw for a marked value that shares a fragment segment', () => {
    const value = parseTemplate('https://example.com/app#!/{user}-{lang}')
    const options: UrlLenient = { valueCase: ['lang'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).toThrow(
      'The feed row marks the case of lang, which shares a part of its URL with another value',
    )
  })

  it('should throw for a marked value that shares the name of a flag', () => {
    const value = parseTemplate('https://example.com/p?{user}-{id}')
    const options: UrlLenient = { valueCase: ['user'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).toThrow(
      'The feed row marks the case of user, which shares a part of its URL with another value',
    )
  })

  it('should throw for a marked value that shares a query value', () => {
    const value = parseTemplate('https://example.com/range.rss?r={from}-{to}')
    const options: UrlLenient = { valueCase: ['to'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).toThrow(
      'The feed row marks the case of to, which shares a part of its URL with another value',
    )
  })

  it('should throw for a marked value in a template with two lists', () => {
    const value = parseTemplate('https://example.com{/sections*}/in/{lang}{/tags*}')
    const options: UrlLenient = { valueCase: ['lang'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).toThrow(
      'The feed row marks the case of lang, which shares a part of its URL with another value',
    )
  })

  it('should take a marked value alone in its segment', () => {
    const value = parseTemplate('https://example.com/{user}/{lang}/feed')
    const options: UrlLenient = { valueCase: ['lang'] }
    const throwing = () => validateCaseMark('feed', value, options)

    expect(throwing).not.toThrow()
  })
})

describe('validateListNames', () => {
  it('should throw for a name one template writes as a list and another as one value', () => {
    const value: Array<NamedTemplate> = [
      {
        key: 'archive',
        names: ['path*'],
      },
      {
        key: 'post',
        names: ['path'],
      },
    ]
    const throwing = () => validateListNames(value)

    expect(throwing).toThrow(
      'The post row writes path as one value, which another template writes as a list',
    )
  })

  it('should throw for a name one template writes as a list and another as a query name', () => {
    const value: Array<NamedTemplate> = [
      {
        key: 'archive',
        names: ['path*'],
      },
      {
        key: 'search',
        names: [],
        optionalNames: ['path'],
      },
    ]
    const throwing = () => validateListNames(value)

    expect(throwing).toThrow(
      'The search row writes path as one value, which another template writes as a list',
    )
  })

  it('should throw for a name one template passes as a map and another writes as one value', () => {
    const value: Array<NamedTemplate> = [
      {
        key: 'search',
        names: [],
        passedName: 'query',
      },
      {
        key: 'page',
        names: ['query'],
      },
    ]
    const throwing = () => validateListNames(value)

    expect(throwing).toThrow(
      'The page row writes query as one value, which another template writes as a map',
    )
  })

  it('should take a name every template writes as a list', () => {
    const value: Array<NamedTemplate> = [
      {
        key: 'archive',
        names: ['path*'],
      },
      {
        key: 'post',
        names: ['path*', 'id'],
      },
    ]
    const throwing = () => validateListNames(value)

    expect(throwing).not.toThrow()
  })
})
