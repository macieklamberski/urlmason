import { isAnyOf, isPlainObject, isString, setKey, t, trimArray } from 'trousse'
import locales from './locales.json' with { type: 'json' }
import { type ListSplit, type ParsedTemplate, toValueParts } from './templates.js'
import type { UrlHosts, UrlLenient, UrlValues } from './types.js'
import { nonAsciiLabelRegex } from './utils/hosts.js'
import { dotSegmentRegex } from './utils/paths.js'
import {
  basePlaceholder,
  isMultiSegment,
  openTailName,
  openTailSuffix,
  placeholderRegex,
  splitPath,
  toBareName,
  toPlaceholderNames,
} from './utils/placeholders.js'
import { isEntityText } from './utils/queries.js'
import { endAnchorRegex, groupReferenceRegex } from './utils/regexes.js'
import { isTypedValue } from './utils/values.js'

const defaultSchemes = ['http', 'https']

type ValidateTemplateMatch = (
  template: string,
  base: string,
  match: RegExpExecArray | null,
) => asserts match is RegExpExecArray

// The parts of a template that tell whether a reserved value sits in its place.
export type ReservedPlacement = {
  template: string
  base: string
  // The scheme, the host and the query as written, where no reserved value sits.
  ownText: string
  reservedNames: Array<string>
  // The lists a reserved value may sit beside: the base and a list right in front of it.
  besideNames: Array<string>
}

// The names a template reads from the query, and the ones its other parts read.
export type TemplateNameLists = {
  template: string
  queryValueNames: Array<string>
  placeholderNames: Array<string>
  reservedNames: Array<string>
}

// The values each template of a table writes, and the names its row checks and value case mark
// give.
export type CheckNames = {
  // Each template's names, with the ones it reads as written, `{+name}` and `{#name}`.
  templates: Array<NamedTemplate & { rowIndex: number; reservedNames?: Array<string> }>
  rowCheckNames: Array<Array<string>>
  caseNames: Array<string>
}

// A template whose names every other template of the table must write in the same shape: its
// placeholders, a list as `name*`, the query names a URL may carry and the passed query.
export type NamedTemplate = {
  key: string
  names: Array<string>
  optionalNames?: Array<string>
  passedName?: string
}

type NameShape = keyof typeof locales.nameShapes

// The names of the folder behind the host and of the tail at the end of the path.
const keywords = ['base', 'tail']

const expressionRegex = /\{([^{}]*)\}/g
const braceRegex = /[{}]/
// An old spelling of a list and of the open tail, with the slash in front of the brace: `/{name*}`
// and `/{*}`. The slashes after the scheme are no path.
const oldListRegex = /(?<!\/)\/\{([\w-]*)\*\}/
// A value, and a list with its slash. A name may hold a hyphen, as `{node-id}`.
const plainExpressionRegex = /^(?:[\w-]+|\/[\w-]+\*)$/
// Query names a URL may carry, as `{?max-results,q}`, and behind a fixed query `{&q}`. A name may
// hold a hyphen, as the platforms write them. The last may be a passed query, as `{?page,query*}`.
const optionalQueryExpressionRegex = /^[?&][\w-]+(?:,[\w-]+)*\*?$/
// A reserved value, as `{+url}`.
const reservedExpressionRegex = /^\+[\w-]+$/
const reservedAnywhereRegex = /\{\+[^{}]*\}/
// The whole fragment as one value, which ends a template: `{#section}`.
const fragmentExpressionRegex = /^#[\w-]+$/
// A list and query names are no part of a fragment, but for `{&a,b}` behind pairs.
const fragmentRefusedRegex = /\{[/?&#]/
// A pair of a fragment, as `t={t}`, a name with no `=` beside one, as `muted`, and the optional
// names that end a fragment of pairs, as `{&end}`. A name holds no slash or `?`, so `/watch?v={id}`
// stays fixed text.
const fragmentPairRegex = /^[^=&{}#/?]+=(?:[^&{}#]|\{[\w-]+\})*$/
const bareNameRegex = /^[^=&{}#/?]+$/
const fragmentOptionalRegex = /\{&[\w-]+(?:,[\w-]+)*\}$/
// An expression with the next one right behind it, as `{first}` of `{first}{second}`.
const adjacentExpressionRegex = /\{(?<body>[^{}]*)\}(?=\{(?<next>[^{}]*)\})/g
// An expression a URL part ends at, the query and the fragment.
const partExpressionRegex = /^[?&#]/
// The operator in front of an expression's names, as `?` of `{?a,b}`.
const operatorRegex = /^[/+#?&]/
// A port or a user in a host.
const hostTextRegex = /[:@]/

// The old spellings of the open tail anywhere else and of a passed query.
const oldTail = '{*}'
const oldQuery = '?{query}'

const throwInvalidTemplate = (template: string): never => {
  throw new Error(t(locales.errors.invalidTemplate, { template }))
}

const throwOldSpelling = (template: string, expression: string, spelling: string): never => {
  throw new Error(t(locales.errors.oldTemplateSpelling, { template, expression, spelling }))
}

// An old spelling of a list or a passed query is refused with the one that replaces it.
export const validateOldSpellings = (template: string): void => {
  const oldList = oldListRegex.exec(template)

  if (oldList) {
    throwOldSpelling(template, oldList[0], `{/${oldList[1] || openTailName}*}`)
  }

  if (template.includes(oldQuery)) {
    throwOldSpelling(template, oldQuery, '{?query*}')
  }
}

// A brace left once every expression is taken out opens or closes nothing, as `{/id*`.
export const validateBraces = (template: string): void => {
  if (braceRegex.test(template.replace(expressionRegex, ''))) {
    throw new Error(t(locales.errors.unbalancedBrace, { template }))
  }
}

// Any operator or modifier but a list with its slash is refused, and the old open tail with the
// spelling that replaces it.
export const validateExpressions = (template: string): void => {
  for (const [expression, body] of template.matchAll(expressionRegex)) {
    if (expression === oldTail) {
      throwOldSpelling(template, oldTail, openTailSuffix)
    }

    if (plainExpressionRegex.test(body) || optionalQueryExpressionRegex.test(body)) {
      continue
    }

    if (reservedExpressionRegex.test(body) || fragmentExpressionRegex.test(body)) {
      continue
    }

    throw new Error(t(locales.errors.unsupportedTemplateExpression, { template, expression }))
  }
}

// The parts of a fragment between its `&`, in front of its optional names. An empty part, as of
// `t={t}&`, is left out, as the query leaves it out.
const toFragmentParts = (fragment: string): Array<string> => {
  return trimArray(fragment.replace(fragmentOptionalRegex, '').split('&')) ?? []
}

// Whether a fragment is read as a query is, by name and in any order: every part is a pair.
export const isPairFragment = (fragment: string): boolean => {
  const parts = toFragmentParts(fragment)

  return parts.length > 0 && parts.every((part) => fragmentPairRegex.test(part))
}

// A fragment holds no list or query names but behind its pairs under the fragment pairs mark, and
// a `#` inside an expression cuts it in two, as `{#section}` in front of more of the template.
export const validateFragment = (
  template: string,
  body: string,
  fragment: string | undefined,
  isPairs = false,
): void => {
  const isFragmentRefused =
    fragment !== undefined && (!fragment || (fragmentRefusedRegex.test(fragment) && !isPairs))
  const isCutExpression = braceRegex.test(body.replace(expressionRegex, ''))

  if (isFragmentRefused || isCutExpression || body.includes('#')) {
    throwInvalidTemplate(template)
  }
}

// A fragment that would be pairs but for a name with no `=`, as `t={t}&muted`, would read as fixed
// text under the fragment pairs mark. One with other text, as `!/video/{id}&autoplay=1`, is fixed
// text.
export const validateBareNames = (template: string, fragment: string | undefined): void => {
  const parts = fragment === undefined ? [] : toFragmentParts(fragment)
  const bareParts = parts.filter((part) => bareNameRegex.test(part))

  if (
    bareParts.length > 0 &&
    bareParts.length < parts.length &&
    parts.every((part) => bareNameRegex.test(part) || fragmentPairRegex.test(part))
  ) {
    throwInvalidTemplate(template)
  }
}

// Two values with no fixed text between them, as `{first}{second}`, are split by a guess no check
// settles. A list behind a value that takes no slash starts at a slash, and the base at any list.
export const validateAdjacentValues = (template: string): void => {
  for (const match of template.matchAll(adjacentExpressionRegex)) {
    const [expression] = match
    const { body, next } = match.groups ?? {}

    if (partExpressionRegex.test(next)) {
      continue
    }

    const isSlashTaken = body.startsWith('+') || body.startsWith('/')

    if (next.startsWith('/') && (!isSlashTaken || expression === basePlaceholder)) {
      continue
    }

    throw new Error(
      t(locales.errors.adjacentValues, { template, expression: `${expression}{${next}}` }),
    )
  }
}

// `base` and `tail` are read as the folder and the tail wherever they sit, so the parts of a
// template outside those two places name neither.
export const validateKeywords = (template: string, parts: Array<string | undefined>): void => {
  for (const [expression, body] of parts.join('').matchAll(expressionRegex)) {
    const names = body.replace(operatorRegex, '').split(',')

    if (names.some((name) => keywords.includes(toBareName(name)))) {
      throw new Error(t(locales.errors.misplacedKeyword, { template, expression }))
    }
  }
}

// The base is read only on a host of one placeholder, so behind any other no URL reads it.
export const validateBasePlacement = (
  template: string,
  hostName: string | undefined,
  path: string,
): void => {
  if (path.startsWith(basePlaceholder) && hostName === undefined) {
    throw new Error(t(locales.errors.misplacedBase, { template }))
  }
}

// A port or a user in a template's host is read by no row and built into URLs no row reads.
export const validateHostText = (template: string, host: string): void => {
  if (hostTextRegex.test(host)) {
    throw new Error(t(locales.errors.hostPortOrUser, { template }))
  }
}

// Every URL is read with no dot at the end of its host, so a host that ends in one reads no URL.
export const validateHostEnd = (template: string, host: string): void => {
  if (host.endsWith('.')) {
    throw new Error(t(locales.errors.hostEndDot, { template }))
  }
}

// A string entry is matched against a host read with no dot at its end, so one ending in a dot
// matches none.
export const validateHostEntries = (hosts: UrlHosts | undefined): void => {
  for (const [list, entries] of Object.entries(hosts ?? {})) {
    const host = entries?.filter(isString).find((entry) => entry.endsWith('.'))

    if (host !== undefined) {
      throw new Error(t(locales.errors.hostEntryEndDot, { list, host }))
    }
  }
}

// A default a build could never write throws when the table is defined. A name no template writes
// passes, as one set of defaults may serve many tables.
export const validateDefaults = (
  defaults: UrlValues | undefined,
  templates: Array<ParsedTemplate>,
): void => {
  if (defaults === undefined) {
    return
  }

  if (!isPlainObject(defaults)) {
    throw new Error(locales.errors.invalidDefaults)
  }

  const schemeNames = templates.map((parsed) => parsed.jobs.schemeName)

  for (const [name, value] of Object.entries(defaults)) {
    if (!isTypedValue(value)) {
      throw new Error(t(locales.errors.untypedDefault, { name }))
    }

    if (schemeNames.includes(name) && !(isString(value) && isAnyOf(value, defaultSchemes))) {
      throw new Error(t(locales.errors.defaultScheme, { name }))
    }
  }
}

// Punycode encodes a label outside ASCII whole, so a label that also holds a value has no form a
// parsed URL spells.
export const validateHostLabels = (template: string, host: string): void => {
  const isUnspelled = host.split('.').some((label) => {
    return label.includes('{') && nonAsciiLabelRegex.test(label)
  })

  if (isUnspelled) {
    throw new Error(t(locales.errors.nonAsciiValueLabel, { template }))
  }
}

// A parser resolves a `.` or `..` segment away, so a URL that writes one is read as another path.
export const validateDotSegments = (template: string, path: string): void => {
  const segment = splitPath(path).find((segment) => dotSegmentRegex.test(segment))

  if (segment !== undefined) {
    throw new Error(t(locales.errors.dotSegment, { template, segment }))
  }
}

// Two lists with only values between them, as `{/a*}/{v}{/b*}`, are split by a guess no check
// settles. The base is read apart from the rest of the path, so it may sit in front of a list.
export const validateListPairs = (template: string, path: string): void => {
  let previous: string | undefined
  let text = ''

  for (const [index, piece] of path.split(placeholderRegex).entries()) {
    if (index % 2 === 0) {
      text += piece

      continue
    }

    if (!isMultiSegment(piece) || `{/${piece}}` === basePlaceholder) {
      continue
    }

    if (previous !== undefined && !text.replaceAll('/', '')) {
      const first = `{/${previous}}`
      const second = `{/${piece}}`

      throw new Error(t(locales.errors.adjacentLists, { template, first, second }))
    }

    previous = piece
    text = ''
  }
}

// A template is a scheme, a host and a path with its query, and its optional names close it.
export const validateTemplateMatch: ValidateTemplateMatch = (template, base, match) => {
  if (!match || base.includes('{?') || base.includes('{&')) {
    throwInvalidTemplate(template)
  }
}

// A reserved value sits in the path or the fragment: a host takes no slash, and a query value
// reads whole. A list or an open tail shares the path with one by a guess, so only the lists
// beside it may.
export const validateReservedPlacement = (placement: ReservedPlacement): void => {
  const hasListBeside = toPlaceholderNames(placement.base).some((name) => {
    return isMultiSegment(name) && !placement.besideNames.includes(name)
  })
  const hasSharedPath = placement.reservedNames.length > 0 && hasListBeside
  const searchedText = hasSharedPath ? placement.template : placement.ownText
  const misplaced = reservedAnywhereRegex.exec(searchedText)

  if (misplaced) {
    const expression = misplaced[0]

    throw new Error(
      t(locales.errors.misplacedReserved, { template: placement.template, expression }),
    )
  }
}

// `{?a,b}` reads a template with no query, and `{&a,b}` one with a query.
export const validateOptionalPlacement = (
  template: string,
  operator: string | undefined,
  search: string | undefined,
): void => {
  if (operator !== undefined && (operator === '?') === Boolean(search)) {
    throwInvalidTemplate(template)
  }
}

// A placeholder names a parameter only in a flag, as `?article{id}`, and never one with a value,
// as `?{name}=1`. A flag never writes one escaped, as `?%7Bname%7D`, which a value holds as fixed
// text. A list in the query is built joined by commas and read back as one value.
export const validateQueryPlaceholders = (
  template: string,
  nameFlags: Array<string>,
  valueEntries: Array<[string, string]>,
  search: string | undefined,
): void => {
  const countPlaceholders = (text: string): number => {
    return toPlaceholderNames(text).length
  }
  const decodedTexts = [...nameFlags, ...valueEntries.flat()]
  const decodedCount = decodedTexts.reduce((count, text) => count + countPlaceholders(text), 0)
  // An escaped brace in a name decodes to a placeholder the template does not write, as `%7Bid%7D`.
  const isEscapedPlaceholder = decodedCount !== countPlaceholders(search ?? '')

  const hasNamedValue = valueEntries.some(([name]) => name.includes('{'))

  if (isEscapedPlaceholder || hasNamedValue || search?.includes('{/')) {
    throwInvalidTemplate(template)
  }
}

// A name read from the query and a placeholder of the same name would give one value two sources.
export const validateQueryValueNames = (names: TemplateNameLists): void => {
  const otherNames = new Set([...names.placeholderNames, ...names.reservedNames])

  if (names.queryValueNames.some((name) => otherNames.has(name))) {
    throwInvalidTemplate(names.template)
  }
}

// A parameter the template names twice, as `types=page&types=post`, has no one value to read.
export const validateParamNames = (template: string, paramNames: Array<string>): void => {
  // Query names match in any case, so `a` and `A` name one parameter.
  const names = paramNames.map((name) => name.toLowerCase())

  if (new Set(names).size !== names.length) {
    throwInvalidTemplate(template)
  }
}

// A name `Object.prototype` holds, as `constructor`, is found on every object of values, so a read
// never takes it and a build given no value writes the member the object inherits.
export const validatePrototypeNames = (names: TemplateNameLists): void => {
  const name = [...names.placeholderNames, ...names.reservedNames, ...names.queryValueNames].find(
    (name) => Object.hasOwn(Object.prototype, name),
  )

  if (name !== undefined) {
    throw new Error(t(locales.errors.prototypeName, { template: names.template, name }))
  }
}

// A name read as written and decoded, or as written twice, would give one value two sources.
export const validateReservedNames = (names: TemplateNameLists): void => {
  const placeholderNames = new Set(names.placeholderNames)
  const isRepeated =
    new Set(names.reservedNames).size !== names.reservedNames.length ||
    names.reservedNames.some((name) => placeholderNames.has(name))

  if (isRepeated) {
    throwInvalidTemplate(names.template)
  }
}

// A pattern with a `g` or `y` flag answers differently on a second call.
export const validateCheckRegexFlags = (name: string, check: RegExp): void => {
  if (check.global || check.sticky) {
    throw new Error(t(locales.errors.statefulCheckRegex, { name }))
  }
}

// A pattern without both anchors takes a value that only holds a match.
export const validateCheckRegexAnchors = (name: string, check: RegExp): void => {
  if (!check.source.startsWith('^') || !endAnchorRegex.test(check.source)) {
    throw new Error(t(locales.errors.unanchoredCheckRegex, { name }))
  }
}

// A pattern joined with the others reads its groups by number among theirs, and a name may appear
// once in a pattern, so a backreference or a named group would point at another one.
export const validatePatternGroups = (name: string, pattern: RegExp): void => {
  if (groupReferenceRegex.test(pattern.source)) {
    throw new Error(t(locales.errors.checkRegexGroup, { name }))
  }
}

// A value case mark or a check of a row for a name no template writes would never run. A check of
// the table may name more, so one set of checks serves several tables.
export const validateCheckNames = (names: CheckNames): void => {
  const tableNames = new Set(names.templates.flatMap((template) => template.names))
  const caseName = names.caseNames.find((name) => !tableNames.has(name))

  if (caseName !== undefined) {
    throw new Error(t(locales.errors.unknownCaseName, { name: caseName }))
  }

  // A reserved value is read and built as the URL writes it, so its case is never the mark's.
  const reservedCaseName = names.caseNames.find((name) => {
    return names.templates.some((template) => template.reservedNames?.includes(name))
  })

  if (reservedCaseName !== undefined) {
    throw new Error(t(locales.errors.reservedCaseName, { name: reservedCaseName }))
  }

  const templatesByRow = Map.groupBy(names.templates, (template) => template.rowIndex)

  for (const [rowIndex, rowCheckNames] of names.rowCheckNames.entries()) {
    const rowTemplates = templatesByRow.get(rowIndex) ?? []
    const rowNames = rowTemplates.flatMap((template) => template.names)
    const rowName = rowCheckNames.find((name) => !rowNames.includes(name))

    if (rowName !== undefined) {
      const key = rowTemplates[0]?.key ?? ''

      throw new Error(t(locales.errors.unknownRowCheckName, { key, name: rowName }))
    }
  }
}

// A list in front of a reserved value shares its segments with it, and only a check tells where
// one ends.
export const validateListSplit = (
  key: string,
  listSplit: ListSplit | undefined,
  checkNames: Array<string>,
): void => {
  if (!listSplit) {
    return
  }

  if (!checkNames.includes(listSplit.list) && !checkNames.includes(listSplit.reserved)) {
    throw new Error(t(locales.errors.uncheckedListSplit, { key, ...listSplit }))
  }
}

// Behind another pair a name that starts with `amp;` is written `&amp;`, which a table under the
// mark reads as `&`.
export const validateEntityNames = (
  key: string,
  parsed: ParsedTemplate,
  isMarked: boolean,
): void => {
  if (!isMarked) {
    return
  }

  const names = [...parsed.params.map((param) => param.name), ...parsed.nameFlags]
  const name = names.find(isEntityText)

  if (name !== undefined) {
    throw new Error(t(locales.errors.ampersandEntityName, { key, name }))
  }
}

// A `;` the row writes in its own query or fragment pairs is a separator to a table under the
// mark.
export const validateSemicolons = (
  key: string,
  search: string | undefined,
  lenient: UrlLenient | undefined,
  isFragment = false,
): void => {
  if (lenient?.semicolonSeparator === true && search?.includes(';')) {
    const message = isFragment
      ? locales.errors.semicolonInFragment
      : locales.errors.semicolonInQuery

    throw new Error(t(message, { key }))
  }
}

// A host of several labels that ends in a placeholder reads only the tenant domains there, so a
// table without them reads none.
export const validateTenantHost = (
  key: string,
  parentName: string | undefined,
  tenantCount: number,
): void => {
  if (parentName !== undefined && tenantCount === 0) {
    throw new Error(t(locales.errors.missingHosts, { key }))
  }
}

// A list takes every segment it can, so the tail behind it starts at a guess.
export const validateOpenTail = (key: string, parsed: ParsedTemplate): void => {
  if (!parsed.isOpen) {
    return
  }

  const pathNames = toPlaceholderNames(parsed.path)
  const multiSegmentName = pathNames.find(isMultiSegment)

  if (multiSegmentName !== undefined) {
    const name = toBareName(multiSegmentName)

    throw new Error(t(locales.errors.openTailBesideMultiSegment, { key, name }))
  }
}

// Two values in one host label, path segment, query value, flag name or fragment segment are split
// by a guess, and a lowercase can move the split to another place. So are two lists in one
// template.
export const validateCaseMark = (
  key: string,
  parsed: ParsedTemplate,
  lenient: UrlLenient | undefined,
): void => {
  if (!lenient?.valueCase?.length) {
    return
  }

  const hasTwoMultiSegment = parsed.names.filter(isMultiSegment).length > 1
  const sharedPieces = hasTwoMultiSegment ? [parsed.text] : toValueParts(parsed)
  const name = sharedPieces
    .map((piece) => toPlaceholderNames(piece).map(toBareName))
    .filter((pieceNames) => pieceNames.length > 1)
    .flat()
    .find((name) => lenient?.valueCase?.includes(name))

  if (name !== undefined) {
    throw new Error(t(locales.errors.sharedCaseMark, { key, name }))
  }
}

// A name written as a list or a map in one template and as one value in another builds the list
// joined in the one-value slot, as `/events,RSS/RSS` from values read beside the list.
export const validateListNames = (templates: Array<NamedTemplate>): void => {
  const shapes: Record<string, NameShape> = {}

  for (const template of templates) {
    const namedShapes = [
      ...template.names.map((name): [string, NameShape] => {
        return [toBareName(name), isMultiSegment(name) ? 'list' : 'value']
      }),
      ...(template.optionalNames ?? []).map((name): [string, NameShape] => [name, 'value']),
    ]

    if (template.passedName !== undefined) {
      namedShapes.push([template.passedName, 'map'])
    }

    for (const [name, shape] of namedShapes) {
      const otherShape = shapes[name]

      if (otherShape === undefined) {
        setKey(shapes, name, shape)

        continue
      }

      if (otherShape !== shape) {
        throw new Error(
          t(locales.errors.mixedListName, {
            key: template.key,
            name,
            shape: locales.nameShapes[shape],
            otherShape: locales.nameShapes[otherShape],
          }),
        )
      }
    }
  }
}
