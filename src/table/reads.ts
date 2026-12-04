import { decodePath, isAnyOf, omit } from 'trousse'
import type { ParsedTemplate } from '../templates.js'
import { parseTemplate } from '../templates.js'
import type { UrlKeyMatch, UrlLenient, UrlMatch, UrlReadOptions, UrlRow } from '../types.js'
import { lowercaseMarked } from '../utils/checks.js'
import { dropWww, hasHostWwwMark } from '../utils/hosts.js'
import { toSegments } from '../utils/paths.js'
import { basePlaceholder, openTailName, placeholderRegex } from '../utils/placeholders.js'
import { isEntityText } from '../utils/queries.js'
import { copyRow } from '../utils/rows.js'
import {
  readQuery,
  readRootedUrl,
  readTableUrl,
  standInOrigin,
  type TableUrl,
  toStandInUrl,
} from '../utils/urls.js'
import { isSameValue, toCheckParams } from '../utils/values.js'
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
  isBaseNeeded: boolean
  takesTemplate: (parsed: ParsedTemplate) => boolean
}

const takenVerdicts: Array<GateVerdict> = ['taken', 'markTaken']

const fixedPathTextRegex = /[^/]/

// Whether the path behind the base holds fixed text, as `viewtopic.php`, which shows where the
// base ends. A path of values alone fits behind a base of any length.
const hasFixedPath = (parsed: ParsedTemplate): boolean => {
  return fixedPathTextRegex.test(parsed.path.replace(placeholderRegex, ''))
}

// The reads of a table: the template a URL is read by, its raw values, and the reads of its own
// rows and of the rows on any host.
export type TableReads<Row extends UrlRow> = {
  readHost: (url: string) => string | undefined
  readTemplate: TableContext<Row>['readTemplate']
  readTableTemplate: TableContext<Row>['readTableTemplate']
  readRawParams: (found: FoundTemplate, isTailTaken?: boolean) => RawRead | undefined
  readOwn: (url: string, origin?: ReadOrigin) => UrlMatch<Row['key'], Row> | undefined
  readRooted: (url: string, readOptions: UrlReadOptions) => UrlMatch<Row['key'], Row> | undefined
}

export const createReads = <Row extends UrlRow>(
  context: Omit<TableContext<Row>, 'readTemplate' | 'readTableTemplate' | 'isSameRead'>,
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
      const bareHost = dropWww(host)

      if (bareHost === host) {
        return false
      }

      host = bareHost
    }

    return true
  }
  const rewriteContext: RewriteContext = { ...context, canTakeHost }
  const gateContext = createGateContext(context)
  // A row's own marks over the table's.
  const rowLenients: Array<UrlLenient> = context.rows.map((row) => {
    return {
      ...context.lenient,
      trailingSlash: row.lenient?.trailingSlash ?? context.lenient.trailingSlash,
      pipeEscape: row.lenient?.pipeEscape ?? context.lenient.pipeEscape,
      slashRun: row.lenient?.slashRun ?? context.lenient.slashRun,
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
      const params = lowercaseMarked(
        pipedParams,
        context.lenient.valueCase,
        context.checks,
        context.rowChecks[template.rowIndex],
      )
      // A marked value whose copies the URL writes in two cases, as `alice` and `Alice`, is
      // lowercased in every copy, where no check refuses it in lowercase.
      const isCopyLowercased = read.isCaseBlind && params !== pipedParams
      const lowercaseNames = Object.keys(params).filter((name) => {
        return (
          (isCopyLowercased && (context.lenient.valueCase ?? []).includes(name)) ||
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
            (isWwwOptional && !template.asGivenRegex.test(tableUrl.hostPath)) ||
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
        const checkParams = toCheckParams(params)
        const rowChecks = context.rowChecks[template.rowIndex]

        checkRefused = template
        refusedNames = Object.keys(checkParams).filter((name) => {
          return (
            !(context.checks[name]?.(checkParams[name]) ?? true) ||
            !(rowChecks[name]?.(checkParams[name], checkParams) ?? true)
          )
        })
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

    return slashRead ?? (refused && { ...refused, checkRefused })
  }

  // A URL read in its own spelling. With `isTailTaken` the read also takes a URL behind an open
  // tail, for its raw values alone, since such a URL has no main URL.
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

  // The template a URL is read by, after the rewrites of its host and query.
  const readTemplate = (url: string, origin?: ReadOrigin): FoundTemplate | undefined => {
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
  type RootTables = Record<'all' | 'fixed' | 'based' | 'basedFixed', RootTable>

  // The rows whose host is one placeholder as rows on one fixed host, which stands for whatever
  // host and base a URL is read under. Every other part of a read is the one a table on a fixed
  // host does.
  const defineRootUrls = ({ isBaseNeeded, takesTemplate }: RootUrlsOptions): RootTable => {
    const rootRows: Array<RootRow> = []
    const rootNames: Array<Array<OriginNames>> = []

    for (const [rootRowIndex, row] of context.rows.entries()) {
      const standIns: Array<string> = []
      const standInNames: Array<OriginNames> = []
      let isMainRead = false

      for (const [index, parsed] of context.parsedRows[rootRowIndex].entries()) {
        const { schemeName, hostName } = parsed.jobs

        if (hostName === undefined) {
          continue
        }

        // Everything behind the host as written, the query names of `{?url}` and `{&q}` included.
        const rest = parsed.text.slice(`${parsed.scheme}://${parsed.host}`.length)
        const hasBase = rest.startsWith(basePlaceholder)
        const standInRest = hasBase ? rest.slice(basePlaceholder.length) : rest
        const standIn = parseTemplate(`${standInOrigin}${standInRest}`)

        if ((isBaseNeeded && !hasBase) || !takesTemplate(standIn)) {
          continue
        }

        standIns.push(standIn.text)
        standInNames.push({ schemeName, hostName })

        if (index === 0) {
          isMainRead = true
        }
      }

      const [main, ...aliases] = standIns

      if (main !== undefined) {
        rootRows.push({ ...row, key: row.key, main, aliases, rootRowIndex, isMainRead })
        rootNames.push(standInNames)
      }
    }

    return context.createTable({
      rows: rootRows,
      options: { ...context.options, hosts: undefined },
      originNames: rootNames,
    })
  }

  // Defined on the first any-host read, so a table never read that way compiles no pattern.
  let rootTables: RootTables | undefined

  const getRootTables = (): RootTables => {
    if (!rootTables) {
      rootTables = {
        all: defineRootUrls({ isBaseNeeded: false, takesTemplate: () => true }),
        fixed: defineRootUrls({ isBaseNeeded: false, takesTemplate: hasFixedPath }),
        based: defineRootUrls({ isBaseNeeded: true, takesTemplate: () => true }),
        basedFixed: defineRootUrls({ isBaseNeeded: true, takesTemplate: hasFixedPath }),
      }
    }

    return rootTables
  }

  // A URL read only by the rows whose host is one placeholder, whatever its host: under the base
  // given, or under the base its own path shows. A row without `{/base*}` reads only an empty base.
  const readRooted = (url: string, readOptions: UrlReadOptions): UrlMatch<Key, Row> | undefined => {
    const rootedUrl = readRootedUrl(url)

    if (!rootedUrl) {
      return
    }

    const { parsedUrl, segments } = rootedUrl
    const isSlashRun = context.lenient.slashRun === true
    const baseLengths = isSlashRun ? rootedUrl.runBaseLengths : rootedUrl.baseLengths
    const tables = getRootTables()
    // A base is the first segments of the path, with the empty one in front of its first slash,
    // and without the empty ones of a run of slashes.
    const readBehind = (isFixed: boolean, baseLength: number) => {
      const base = rootedUrl.bases.slice(1, baseLength).filter((segment) => segment)
      const writtenBase = segments.slice(1, baseLength).filter((segment) => segment)
      const table =
        baseLength > 1
          ? tables[isFixed ? 'basedFixed' : 'based']
          : tables[isFixed ? 'fixed' : 'all']

      const origin: ReadOrigin = {
        scheme: parsedUrl.protocol.slice(0, -1),
        host: parsedUrl.host,
        base: base.length > 0 ? base : undefined,
        writtenBase: base.length > 0 ? writtenBase : undefined,
      }

      // The values read hold the scheme and host under the names the row gives them, and the
      // base, a marked base in lowercase.
      return table.readStandIn(toStandInUrl(rootedUrl, baseLength), origin)
    }
    const readUnder = (baseLength: number): UrlMatch<Key, Row> | undefined => {
      const match = readBehind(false, baseLength)

      if (!match) {
        return
      }

      const row = context.rows[match.row.rootRowIndex]
      // A row's slash run mark covers only the path its template writes, not the base.
      const isRunInBase = segments.slice(1, baseLength).includes('')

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

      return readUnder(baseLength)
    }

    // A row of values alone reads `/forum/viewtopic.php` with no base, as a user in a group, so
    // the bases a row with fixed text reads the URL under go first, each list shortest first.
    for (const baseLength of baseLengths) {
      const match = readBehind(true, baseLength) ? readUnder(baseLength) : undefined

      if (match) {
        return match
      }
    }

    for (const baseLength of baseLengths) {
      const match = readUnder(baseLength)

      if (match) {
        return match
      }
    }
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
    readRawParams,
    readOwn,
    readRooted,
  }
}
