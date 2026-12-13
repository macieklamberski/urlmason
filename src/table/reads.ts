import { decodePath, isAnyOf, isPresent, omit, parseUrl } from 'trousse'
import type { ParsedTemplate } from '../templates.js'
import { parseTemplate } from '../templates.js'
import type {
  UrlKeyMatch,
  UrlLenient,
  UrlMainOptions,
  UrlMatch,
  UrlReadOptions,
  UrlRow,
} from '../types.js'
import { lowercaseMarked } from '../utils/checks.js'
import { hasHostWwwMark } from '../utils/hosts.js'
import { toSegments } from '../utils/paths.js'
import { basePlaceholder, openTailName, placeholderRegex } from '../utils/placeholders.js'
import { isEntityText } from '../utils/queries.js'
import { copyRow } from '../utils/rows.js'
import {
  type RootedUrl,
  readQuery,
  readRootedUrl,
  readTableUrl,
  standInOrigin,
  type TableUrl,
  toBaseOrigin,
  toStandInUrl,
} from '../utils/urls.js'
import { isSameValue } from '../utils/values.js'
import type {
  FoundTemplate,
  OriginNames,
  RawRead,
  ReadOrigin,
  RowTemplate,
  TableContext,
  TableParts,
  TakenTemplate,
} from './context.js'
import { createGateContext, type GateRead, readGates } from './gates.js'
import { hostRewrites, queryRewriteMarks, type RewriteContext, urlRewrites } from './rewrites.js'
import { type GateVerdict, runGates, runSteps } from './steps.js'
import { type ValueContext, valueSteps } from './values.js'

// The rows a stand-in table reads: with a base only, or every one, and of those the ones a
// template takes.
type RootUrlsOptions = {
  rowStandIns: Array<Array<StandIn>>
  isBaseNeeded: boolean
  takesTemplate: (parsed: ParsedTemplate) => boolean
  compiledByHostNames: Map<string, Map<ParsedTemplate, RowTemplate>>
}

// A template whose host is one placeholder, on the stand-in origin, and the names of the
// template it was made from.
type StandIn = {
  parsed: ParsedTemplate
  names: OriginNames
  hasBase: boolean
  isMain: boolean
}

const takenVerdicts: Array<GateVerdict> = ['taken', 'markTaken']

const fixedPathTextRegex = /[^/]/
const pathTextSplitRegex = /\{[^}]*\}|\//

// Whether the path behind the base holds fixed text, as `viewtopic.php`, which shows where the
// base ends. A path of values alone fits behind a base of any length.
const hasFixedPath = (parsed: ParsedTemplate): boolean => {
  return fixedPathTextRegex.test(parsed.path.replace(placeholderRegex, ''))
}

// The longest run of fixed text between the slashes and placeholders of a path, in lowercase, which
// every URL the template reads holds. None where the path holds no fixed text or the run holds a
// percent escape.
const toFixedPathText = (parsed: ParsedTemplate): string | undefined => {
  let longest = ''

  for (const text of parsed.path.split(pathTextSplitRegex)) {
    if (text.length > longest.length) {
      longest = text
    }
  }

  if (!longest || longest.includes('%')) {
    return
  }

  return longest.toLowerCase()
}

// The reads of a table: the template a URL is read by, its raw values, and the reads of its own
// rows and of the rows on any host.
export type TableReads<Row extends UrlRow> = {
  readHost: (url: string) => string | undefined
  readTemplate: TableContext<Row>['readTemplate']
  readTableTemplate: TableContext<Row>['readTableTemplate']
  isReadByNone: TableContext<Row>['isReadByNone']
  readRawParams: (found: FoundTemplate, isTailTaken?: boolean) => RawRead | undefined
  readOwn: (url: string, origin?: ReadOrigin) => UrlMatch<Row['key'], Row> | undefined
  readRooted: (url: string, readOptions: UrlReadOptions) => UrlMatch<Row['key'], Row> | undefined
  getRootedMainUrl: (url: string, mainOptions: UrlMainOptions) => string | undefined
}

export const createReads = <Row extends UrlRow>(
  context: Omit<
    TableContext<Row>,
    'readTemplate' | 'readTableTemplate' | 'isReadByNone' | 'isSameRead'
  >,
): TableReads<Row> => {
  type Key = Row['key']

  const hasAmpersandMark = context.lenient.ampersandEntity === true
  const hasTextCaseMark = context.lenient.textCase === true
  const canTakeHost = (hostname: string): boolean => {
    if (context.isAnyHostTaken || context.hostNames.has(hostname)) {
      return true
    }

    // A parsed host is lowercase and every suffix was lowercased when the table was defined.
    return context.hostSuffixes.some((suffix) => hostname.endsWith(suffix))
  }
  // A rewrite only drops a `www` label in front, so a host no row takes, with or without one, is
  // none of the rows, and its URL is never rewritten.
  const canTakeRewrittenHost = (hostname: string): boolean => {
    let host = hostname

    while (!canTakeHost(host)) {
      if (!host.startsWith('www.')) {
        return false
      }

      host = host.slice('www.'.length)
    }

    return true
  }
  const rewriteContext: RewriteContext = { ...context, canTakeHost }
  const gateContext = createGateContext(context)
  // A row's own pipe escape mark over the table's, the one mark the value steps read.
  const rowLenients: Array<UrlLenient> = context.rows.map((row) => {
    return {
      ...context.lenient,
      pipeEscape: row.lenient?.pipeEscape ?? context.lenient.pipeEscape,
    }
  })

  // The first template that takes the URL decides. A value a check refuses passes the URL on only
  // to a template of the same shape, as a row for another value of `format`, and to a template of
  // the same row that names every refused value, so its check runs on them again. A parameter that
  // names a feed the template doesn't know passes it to every later one. Under `isFallThrough` both
  // do.
  // A template the trailing slash mark lets read the URL decides unless a template of its shape
  // takes the URL with the slash as written, as `/p{id}/` does `/p1/` behind `/p{id}`.
  const findTemplate = (
    tableUrl: TableUrl,
    isWwwOptional: boolean,
    origin?: ReadOrigin,
    isPassedOn = context.options.isFallThrough === true,
  ): TakenTemplate | undefined => {
    let refused: TakenTemplate | undefined
    let slashRead: TakenTemplate | undefined
    let checkRefused: RowTemplate | undefined
    let refusedNames: Array<string> = []

    for (const template of context.inReadOrder) {
      const isRechecked =
        checkRefused?.rowIndex === template.rowIndex &&
        refusedNames.every((name) => template.checkNames.includes(name))

      if (checkRefused && checkRefused.shape !== template.shape && !isRechecked) {
        continue
      }

      if (slashRead && slashRead.template.shape !== template.shape) {
        continue
      }

      const spelledRead = template.readParams(tableUrl, isWwwOptional, false, origin)
      let read = spelledRead

      if (!read && template.isSlashFree && !slashRead) {
        read = template.readParams(tableUrl, isWwwOptional, true, origin)
      }

      if (!read) {
        continue
      }

      const valueContext: ValueContext = { lenient: rowLenients[template.rowIndex], template }
      const valueRun = runSteps(valueSteps, read.values, valueContext)
      const pipedParams = valueRun.value
      // The checks and everything that reads the values later see a marked value in lowercase.
      const lowercaseRead = lowercaseMarked(
        pipedParams,
        context.lenient.valueCase,
        context.checks,
        context.rowChecks[template.rowIndex],
      )
      const params = lowercaseRead.values
      // A marked value whose copies the URL writes in two cases, as `alice` and `Alice`, is
      // lowercased in every copy, where no check refuses it in lowercase.
      const lowercaseNames = Object.keys(params).filter((name) => {
        return (
          (read.isCaseBlind && lowercaseRead.names.includes(name)) ||
          !isSameValue(params[name], pipedParams[name], (left, right) => left === right)
        )
      })
      const gateRead: GateRead = {
        template,
        tableUrl,
        isWwwOptional,
        matches: read.matches,
        params,
        lowercaseNames,
      }
      const verdict = runGates(readGates, gateRead, gateContext)

      if (verdict === 'skipped') {
        continue
      }

      if (takenVerdicts.includes(verdict)) {
        const taken: TakenTemplate = {
          template,
          params,
          matches: read.matches,
          lowercaseNames,
          tableUrl,
          isWwwOptional,
          isMarkNeeded:
            (isWwwOptional &&
              (!template.asGivenRegex.test(tableUrl.hostPath) ||
                !template.takesHost(tableUrl.hostname, false))) ||
            valueRun.marks.length > 0 ||
            read.isCaseBlind ||
            !spelledRead ||
            verdict === 'markTaken',
        }

        if (spelledRead) {
          return taken
        }

        slashRead = taken
        continue
      }

      if (verdict === 'checkRefused' && !isPassedOn && !checkRefused) {
        checkRefused = template
        refusedNames = template.toRefusedNames(params)
      }

      if (!refused) {
        refused = {
          template,
          lowercaseNames: [],
          tableUrl,
          isWwwOptional,
          isMarkNeeded: false,
        }
      }
    }

    if (slashRead) {
      return slashRead
    }

    if (!refused) {
      return
    }

    return { ...refused, checkRefused }
  }

  // A URL read in its own spelling. With `isTailTaken` the read also takes a URL behind an open
  // tail, which has no main URL but where an alias's tail is one its main URL drops.
  const readRawParams = (
    { template, matches, params, lowercaseNames, tableUrl }: FoundTemplate,
    isTailTaken = false,
  ): RawRead | undefined => {
    // A first pair that starts with `amp;` or `%23038;` keeps it, since no pair sits in front of
    // it, and is written back behind `&` as `&amp;`, which the mark reads as another query.
    const hasEntityLeft =
      hasAmpersandMark && readQuery(tableUrl).pairs.some((pair) => isEntityText(pair.text))

    if (hasEntityLeft) {
      return
    }

    const readAs = (isRespelled: boolean, isCaseFree: boolean, isLoose: boolean) => {
      return template.readRawParams(
        tableUrl,
        matches,
        params,
        lowercaseNames,
        isRespelled,
        isCaseFree,
        isLoose,
        isTailTaken,
      )
    }
    // Every URL the decoded read takes is read loosely, so it has a main URL, and is not exact.
    const rawRead = readAs(false, false, false) ?? readAs(false, false, true)

    if (rawRead || !(template.isSlashFree || template.isSlashRun || hasTextCaseMark)) {
      return rawRead
    }

    return readAs(true, hasTextCaseMark, true)
  }

  const readTableTemplate = (
    tableUrl: TableUrl,
    origin?: ReadOrigin,
    isPassedOn?: boolean,
  ): TakenTemplate | undefined => {
    // Without the `www` mark a host reads only as a row writes it.
    if (!hasHostWwwMark(context.options)) {
      if (!context.getAsGivenRegex().test(tableUrl.hostPath)) {
        return
      }

      return findTemplate(tableUrl, false, origin, isPassedOn)
    }

    // With `www` a tenant, a host as given wins, so `www.example.com` is the tenant `www`.
    const asGiven =
      context.options.isWwwTenant && context.getAsGivenRegex().test(tableUrl.hostPath)
        ? findTemplate(tableUrl, false, origin, isPassedOn)
        : undefined

    if (asGiven) {
      return asGiven
    }

    if (context.getOptionalWwwRegex().test(tableUrl.hostPath)) {
      return findTemplate(tableUrl, true, origin, isPassedOn)
    }
  }

  // The host a read takes a URL on, after the rewrites of its host, where some row can take it.
  const readHost = (url: string): string | undefined => {
    const givenUrl = readTableUrl(url)

    if (!givenUrl || !canTakeRewrittenHost(givenUrl.hostname)) {
      return
    }

    const { hostname } = runSteps(hostRewrites, givenUrl, rewriteContext).value

    if (!canTakeHost(hostname)) {
      return
    }

    return hostname
  }

  // The URL a read takes after the rewrites of its host and query, where some row can take its host.
  const rewriteUrl = (url: string, origin?: ReadOrigin) => {
    const givenUrl = readTableUrl(url)

    // A stand-in read, the only one with an origin, is on a host every row takes, so it skips the
    // host gate.
    if (!givenUrl || (!origin && !canTakeRewrittenHost(givenUrl.hostname))) {
      return
    }

    const rewrite = runSteps(urlRewrites, givenUrl, rewriteContext)

    if (!canTakeHost(rewrite.value.hostname)) {
      return
    }

    return rewrite
  }

  // Whether none of the templates reads the URL, so no read finds one of them for it. Each is
  // asked with and without `www` and the other trailing slash, every way a read may ask it.
  const isReadByNone = (url: string, templates: Array<RowTemplate>): boolean => {
    if (templates.length === 0) {
      return true
    }

    const tableUrl = rewriteUrl(url)?.value

    if (!tableUrl) {
      return true
    }

    const wwwReads = hasHostWwwMark(context.options) ? [false, true] : [false]

    return !templates.some((template) => {
      return wwwReads.some((isWwwOptional) => {
        return (
          template.readParams(tableUrl, isWwwOptional, false) !== undefined ||
          (template.isSlashFree && template.readParams(tableUrl, isWwwOptional, true) !== undefined)
        )
      })
    })
  }

  // The template a URL is read by, after the rewrites of its host and query.
  const readTemplate = (url: string, origin?: ReadOrigin): FoundTemplate | undefined => {
    const rewrite = rewriteUrl(url, origin)

    if (!rewrite) {
      return
    }

    const found = readTableTemplate(rewrite.value, origin)

    if (!found?.params || !found.matches) {
      return
    }

    const isWwwDropped = rewrite.marks.some((mark) => !queryRewriteMarks.includes(mark))
    // A rest value reads the query as the URL spells it, so a mark's rewrite of it read nothing.
    const isRewriteRead =
      rewrite.marks.some((mark) => queryRewriteMarks.includes(mark)) &&
      found.template.restName === undefined
    const isMarkNeeded = found.isMarkNeeded || isRewriteRead || isWwwDropped

    return { ...found, params: found.params, matches: found.matches, isMarkNeeded }
  }

  // The values of a read are typed from the key it read, which a read here holds as any key.
  const toMatch = (
    match: UrlKeyMatch<string, UrlRow> & { key: Key; row: Row },
  ): UrlMatch<Key, Row> => {
    return match as UrlMatch<Key, Row>
  }

  type RootRow = UrlRow<Key> & { rootRowIndex: number; isMainRead: boolean }
  type RootTable = TableParts<Key, RootRow>
  // A kind of row the table has none of gets no table, and a read skips it.
  type RootTables = Record<'all' | 'fixed' | 'based' | 'basedFixed', RootTable | undefined>

  // Each row's templates whose host is one placeholder, parsed once for the four stand-in tables.
  const toRowStandIns = (): Array<Array<StandIn>> => {
    return context.parsedRows.map((parsedTemplates) => {
      const standIns: Array<StandIn> = []

      for (const [index, parsed] of parsedTemplates.entries()) {
        const { schemeName, hostName } = parsed.jobs

        if (hostName === undefined) {
          continue
        }

        // Everything behind the host as written, the query names of `{?url}` and `{&q}` included.
        const rest = parsed.text.slice(`${parsed.scheme}://${parsed.host}`.length)
        const hasBase = rest.startsWith(basePlaceholder)
        const standInRest = hasBase ? rest.slice(basePlaceholder.length) : rest

        standIns.push({
          parsed: parseTemplate(`${standInOrigin}${standInRest}`),
          names: { schemeName, hostName },
          hasBase,
          isMain: index === 0,
        })
      }

      return standIns
    })
  }

  // The rows whose host is one placeholder as rows on one fixed host, which stands for whatever
  // host and base a URL is read under. Every other part of a read is the one a table on a fixed
  // host does.
  const defineRootUrls = ({
    rowStandIns,
    isBaseNeeded,
    takesTemplate,
    compiledByHostNames,
  }: RootUrlsOptions): RootTable | undefined => {
    const rootRows: Array<RootRow> = []
    const rootNames: Array<Array<OriginNames>> = []
    const rootParsedRows: Array<Array<ParsedTemplate>> = []

    for (const [rootRowIndex, row] of context.rows.entries()) {
      const standIns = rowStandIns[rootRowIndex].filter((standIn) => {
        return (!isBaseNeeded || standIn.hasBase) && takesTemplate(standIn.parsed)
      })
      const [main, ...aliases] = standIns.map((standIn) => standIn.parsed.text)

      if (main === undefined) {
        continue
      }

      const isMainRead = standIns[0].isMain

      rootRows.push({ ...row, key: row.key, main, aliases, rootRowIndex, isMainRead })
      rootNames.push(standIns.map((standIn) => standIn.names))
      rootParsedRows.push(standIns.map((standIn) => standIn.parsed))
    }

    if (rootRows.length === 0) {
      return
    }

    // The host names pick the checks that drop a port, which a template reads values with, so
    // only the stand-in tables with the same ones share templates.
    const hostNames = new Set(rootNames.flat().map((names) => names.hostName))
    const hostNamesKey = JSON.stringify([...hostNames])
    let compiledTemplates = compiledByHostNames.get(hostNamesKey)

    if (!compiledTemplates) {
      compiledTemplates = new Map()
      compiledByHostNames.set(hostNamesKey, compiledTemplates)
    }

    return context.createTable({
      rows: rootRows,
      options: { ...context.options, hosts: undefined },
      originNames: rootNames,
      parsedRows: rootParsedRows,
      compiledTemplates,
    })
  }

  // Defined on the first any-host read, so a table never read that way compiles no pattern.
  let rootTables: RootTables | undefined
  // The fixed path text of every stand-in template, one of which a URL holds where any reads it.
  // Undefined where a template has none, so every URL is read.
  let fixedPathTexts: Array<string> | undefined

  const getRootTables = (): RootTables => {
    if (!rootTables) {
      const rowStandIns = toRowStandIns()
      const texts = rowStandIns.flat().map((standIn) => toFixedPathText(standIn.parsed))

      fixedPathTexts = texts.every(isPresent) ? [...new Set(texts)] : undefined
      // The four tables take one stand-in template alike, so it is compiled once.
      const compiledByHostNames = new Map<string, Map<ParsedTemplate, RowTemplate>>()

      rootTables = {
        all: defineRootUrls({
          rowStandIns,
          isBaseNeeded: false,
          takesTemplate: () => true,
          compiledByHostNames,
        }),
        fixed: defineRootUrls({
          rowStandIns,
          isBaseNeeded: false,
          takesTemplate: hasFixedPath,
          compiledByHostNames,
        }),
        based: defineRootUrls({
          rowStandIns,
          isBaseNeeded: true,
          takesTemplate: () => true,
          compiledByHostNames,
        }),
        basedFixed: defineRootUrls({
          rowStandIns,
          isBaseNeeded: true,
          takesTemplate: hasFixedPath,
          compiledByHostNames,
        }),
      }
    }

    return rootTables
  }

  // A URL read on the stand-in table of the base it is read under, with that base's stand-in URL
  // and origin.
  type RootedRead = {
    match: UrlMatch<Key, RootRow>
    table: RootTable
    rootedUrl: RootedUrl
    standInUrl: string
    origin: ReadOrigin
    baseLength: number
  }

  // The read of a URL by the rows whose host is one placeholder, whatever its host: under the base
  // given, or under the base its own path shows. A row without `{/base*}` reads only an empty base.
  const findRooted = (url: string, readOptions: UrlReadOptions): RootedRead | undefined => {
    const rootedUrl = readRootedUrl(url)

    if (!rootedUrl) {
      return
    }

    const { segments, foldedPath } = rootedUrl
    const isSlashRun = context.lenient.slashRun === true
    const baseLengths = isSlashRun ? rootedUrl.runBaseLengths : rootedUrl.baseLengths
    const tables = getRootTables()

    if (foldedPath !== undefined && fixedPathTexts?.every((text) => !foldedPath.includes(text))) {
      return
    }

    const readBehind = (isFixed: boolean, baseLength: number): RootedRead | undefined => {
      const table =
        baseLength > 1
          ? tables[isFixed ? 'basedFixed' : 'based']
          : tables[isFixed ? 'fixed' : 'all']

      if (!table) {
        return
      }

      const standInUrl = toStandInUrl(rootedUrl, baseLength)
      const origin = toBaseOrigin(rootedUrl, baseLength)
      // The values read hold the scheme and host under the names the row gives them, and the
      // base, a marked base in lowercase.
      const match = table.readStandIn(standInUrl, origin)

      if (!match) {
        return
      }

      return { match, table, rootedUrl, standInUrl, origin, baseLength }
    }

    if (readOptions.base !== undefined) {
      const basePath = toSegments(readOptions.base)
      let baseLength = basePath.length + 1

      // Under the slash run mark the base given can hold a run of slashes in the URL, so it ends
      // behind as many segments as it has, the empty ones skipped.
      if (isSlashRun && basePath.length > 0) {
        let count = 0

        for (let index = 1; index < segments.length; index++) {
          if (segments[index]) {
            count += 1
          }

          if (count === basePath.length) {
            baseLength = index + 1

            break
          }
        }
      }

      // Whole segments are compared, so the base `/forum` is no base of `/forums`.
      const urlBase = toSegments(segments.slice(1, baseLength))
      const isUnder =
        urlBase.length === basePath.length &&
        urlBase.every((segment, index) => {
          return isAnyOf(decodePath(segment), decodePath(basePath[index]), (text) =>
            text.toLowerCase(),
          )
        })

      if (!isUnder) {
        return
      }

      return readBehind(false, baseLength)
    }

    // A row of values alone reads `/forum/viewtopic.php` with no base, as a user in a group, so
    // the bases a row with fixed text reads the URL under go first, each list shortest first.
    for (const baseLength of baseLengths) {
      const rooted = readBehind(true, baseLength) ? readBehind(false, baseLength) : undefined

      if (rooted) {
        return rooted
      }
    }

    for (const baseLength of baseLengths) {
      const rooted = readBehind(false, baseLength)

      if (rooted) {
        return rooted
      }
    }
  }

  const readRooted = (url: string, readOptions: UrlReadOptions): UrlMatch<Key, Row> | undefined => {
    const rooted = findRooted(url, readOptions)

    if (!rooted) {
      return
    }

    const { match, rootedUrl, baseLength } = rooted
    const row = context.rows[match.row.rootRowIndex]
    // A row's slash run mark covers only the path its template writes, not the base.
    const isRunInBase = rootedUrl.segments.slice(1, baseLength).includes('')

    return toMatch({
      key: row.key,
      values: match.values,
      row: copyRow(row),
      isAliasMatch: match.isAliasMatch || !match.row.isMainRead,
      isExactMatch: false,
      isLenientMatch: match.isLenientMatch || isRunInBase,
      rawValues: match.rawValues,
    })
  }

  // The main URL of a URL read on any host, on the URL's host, port and base as it spells them, and
  // on its scheme where the main URL writes `{scheme}`. A main URL never leaves the URL's host, so
  // a row whose main URL writes a host of its own, or no base where the URL has one, gives none.
  const getRootedMainUrl = (url: string, mainOptions: UrlMainOptions): string | undefined => {
    const rooted = findRooted(url, mainOptions)

    if (!rooted) {
      return
    }

    const { match, origin } = rooted
    const { parsedUrl } = rooted.rootedUrl

    if (parsedUrl.username || parsedUrl.password || !match.row.isMainRead) {
      return
    }

    const standInMainUrl = rooted.table.getStandInMainUrl(rooted.standInUrl, mainOptions, origin)

    if (!standInMainUrl) {
      return
    }

    const [main] = context.parsedRows[match.row.rootRowIndex]
    const scheme = main.jobs.schemeName === undefined ? main.scheme.toLowerCase() : origin.scheme

    // An `https` URL is never written down to `http`.
    if (origin.scheme === 'https' && scheme === 'http') {
      return
    }

    const base = origin.writtenBase ? `/${origin.writtenBase.join('/')}` : ''
    const rest = standInMainUrl.slice(standInOrigin.length)
    const mainUrl = parseUrl(`${scheme}://${origin.host}${base}${rest}`)?.href

    if (!mainUrl) {
      return
    }

    // The main URL reads under the same row and base, so the main URL of a main URL is itself.
    const readBack = findRooted(mainUrl, mainOptions)
    const isSameRooted =
      readBack?.match.row.rootRowIndex === match.row.rootRowIndex &&
      readBack.origin.writtenBase?.join('/') === origin.writtenBase?.join('/')

    if (!isSameRooted) {
      return
    }

    return mainUrl
  }

  // A URL read by the table's own rows. A row on the stand-in host gets the scheme, host and base
  // the URL is read under.
  const readOwn = (url: string, origin?: ReadOrigin): UrlMatch<Key, Row> | undefined => {
    const found = readTemplate(url, origin)

    if (!found) {
      return
    }

    const row = context.rows[found.template.rowIndex]
    // The tail is read for the checks alone: no feed is built from it.
    const values = omit(found.params, [openTailName])
    const rawRead = readRawParams(found)
    // A URL with no main URL, as one behind an open tail, still has raw values.
    const valuesRead = rawRead ?? readRawParams(found, true)
    // A value the value case mark lowercased needed the mark, and one already in lowercase did not.
    const isLenientMatch =
      found.isMarkNeeded || found.lowercaseNames.length > 0 || valuesRead?.isRespelled === true
    const isSchemeRewritten =
      found.template.isHttpsWritten && found.tableUrl.url.protocol === 'http:'
    const rawValues = valuesRead && found.template.toRawValues(valuesRead, origin)

    return toMatch({
      key: row.key,
      values,
      row: copyRow(row),
      isAliasMatch: found.template.isAlias,
      isExactMatch:
        rawRead !== undefined && !rawRead.isLoose && !isLenientMatch && !isSchemeRewritten,
      isLenientMatch,
      rawValues,
    })
  }

  return {
    readHost,
    readTemplate,
    readTableTemplate,
    isReadByNone,
    readRawParams,
    readOwn,
    readRooted,
    getRootedMainUrl,
  }
}
