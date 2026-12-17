import type { CheckNames } from '../rules.js'
import type {
  CompiledTemplate,
  ParsedTemplate,
  ReadMatches,
  TemplateJobs,
  TemplatePart,
  TemplateRead,
} from '../templates.js'
import type {
  UrlEncoding,
  UrlHiddenRow,
  UrlLenient,
  UrlMatch,
  UrlRawValues,
  UrlRow,
  UrlTable,
  UrlTableOptions,
  UrlValue,
  UrlValues,
  UrlWriteOptions,
} from '../types.js'
import type { CheckFunction, RowCheckFunction } from '../utils/checks.js'
import type { QueryPair } from '../utils/queries.js'
import type { SiteOrigin, TableUrl } from '../utils/urls.js'

// One URL of a row: its main one or an alias.
export type RowTemplate = Pick<
  ParsedTemplate,
  'names' | 'optionalNames' | 'takenNames' | 'restName' | 'passedName'
> &
  Pick<CompiledTemplate, 'orderPairs'> & {
    rowIndex: number
    isAlias: boolean
    // The template as the row writes it.
    text: string
    // The query parameters the template sets itself.
    ownNames: Array<string>
    // The placeholders of the host, which a URL reads in any case.
    hostNames: Array<string>
    // The parameters the template sets to a fixed value, as `alt=rss`, and the ones it reads a
    // value from, as `id={id}`.
    fixedQuery: Array<[name: string, value: string]>
    valueNames: Array<string>
    // The values the template reads from a pair it sets itself or a flag of it, or undefined where
    // the pair holds another value than the template takes or spells the name in another case or
    // escapes it otherwise.
    readOwnPair: (
      pair: QueryPair,
      values: Record<string, UrlValue>,
    ) => Array<[name: string, value: string]> | undefined
    // The host and path a URL the template takes matches, as given and with an optional `www`.
    asGivenRegex: RegExp
    getOptionalWwwRegex: () => RegExp
    hostHint?: HostHint
    // Whether the template reads a URL on a host, as a read gates the host.
    takesHost: (hostname: string, isWwwOptional?: boolean) => boolean
    // Whether the host is one a row writes or `hosts` lists, fixed text or one placeholder, not a
    // tenant's label, which only the tenant `www` mark reads `www` in front of.
    isNamedHost: boolean
    // The values of a URL the template takes, read as given or with an optional `www`, and with the
    // other trailing slash where its mark covers the template. A row read on the stand-in host gets
    // the scheme, host and base the URL is read under.
    readParams: (
      tableUrl: TableUrl,
      isWwwOptional: boolean,
      isSlashLoose: boolean,
      origin?: ReadOrigin,
    ) => TemplateRead | undefined
    // The values of a URL as it spells them, sliced at the offsets of the decoded read's matches,
    // read only from a URL written as the template is, or in a spelling a mark covers, then written
    // in the template's spelling. A respelled read also takes the other trailing slash and a run of
    // slashes where the marks cover them, and a case-free one fixed text in any case. A loose read
    // takes the URL as the decoded read took it: each escape in its pretty spelling and a pair
    // given twice with one value. A flag-folded read takes an escaped letter past ASCII in another
    // case too, as a decoded read with the `i` flag does.
    readRawParams: (
      tableUrl: TableUrl,
      matches: ReadMatches,
      params: Record<string, UrlValue>,
      lowercaseNames: Array<string>,
      isRespelled: boolean,
      isCaseFree: boolean,
      isLoose: boolean,
      isTailTaken?: boolean,
      isFlagFolded?: boolean,
    ) => RawRead | undefined
    // Whether a value the URL spells holds an escape no UTF-8 character holds, as `caf%E9`, which
    // reads as the value of `caf%25E9` too. A reserved value keeps its escapes as written.
    hasNonUtf8Value: (rawRead: RawRead) => boolean
    // Whether the trailing slash mark covers the template.
    isSlashFree: boolean
    // Whether the slash run mark covers the template.
    isSlashRun: boolean
    // The reserved values of the path and the fragment the pipe escape mark covers.
    pipeNames: Array<string>
    // The names the template reads as written, `{+name}` and `{#name}`.
    reservedValueNames: Array<string>
    // The template's URL with values written as they were read, and the pairs no row names kept.
    getRawUrl: (rawRead: RawRead, keptPairs: Array<QueryPair>) => RawUrl | undefined
    // Whether a value of the URL holds an escape a pretty main URL writes raw, as `Hello%21`.
    hasPrettierValue: (rawParams: RawParams) => boolean
    // Each value as the URL spells it: a list as its segments, a passed query as a map, and the
    // scheme, host and base of an any-host read as the origin gives them.
    toRawValues: (rawRead: RawRead, origin?: ReadOrigin) => UrlRawValues
    // Whether a fixed name of the URL is spelled otherwise than a pretty build writes it, as the
    // template's own `a%41b` for `aAb`.
    hasOtherName: (pairs: Array<QueryPair>) => boolean
    // A pair as a URL spells it, in the spelling a build of the row writes.
    spellUrlPair: CompiledTemplate['spellUrlPair']
    // The names the template holds its scheme, host and tenant domain under, its own and those of
    // the template a stand-in row was made from.
    originValueNames: Array<string>
    // The origin of a template that writes `https` itself, with the host values as the URL has them.
    getHttpsOrigin: (rawParams: RawParams) => string | undefined
    // Whether the template writes `https` itself, which its main URL writes for an `http` URL.
    isHttpsWritten: boolean
    // The checks that refuse the values, the table's before the row's, or none where they pass.
    toRefusal: (params: Record<string, UrlValue>) => BuiltUrl['refusal']
    // The names whose values a check refuses, the table's or the row's.
    toRefusedNames: (params: Record<string, UrlValue>) => Array<string>
    // The path without its trailing slash and the own parameter names, with every value left out,
    // and whether the path has an open tail. Two templates of one shape differ only in their values
    // and host, as two rows for two values of `format`.
    shape: string
    // The length of the text a URL the template takes holds outside its values, the trailing slash
    // of the path left out.
    fixedTextLength: number
    // The path segments in front of an open tail or a reserved value, and infinity for a template
    // without one.
    openDepth: number
    // Whether the template writes a fragment, which a URL it takes has to carry.
    hasFragment: boolean
    // The flags whose name holds a value, as `?article{id}`, and whether a pair is one of them.
    nameFlagCount: number
    isFlagPair: (pair: QueryPair, values: Record<string, UrlValue>) => boolean
    // Every value the template writes, the names a check or a value case mark may give.
    checkNames: Array<string>
    // A page's origin fills the slots that hold the scheme, the host and the tenant domain.
    getUrl: (
      params?: UrlValues,
      encoding?: UrlEncoding,
      site?: SiteOrigin,
      rawValues?: UrlRawValues,
      defaults?: UrlValues,
      // Whether the defaults may fill a placeholder the template needs, or only one it can leave out.
      isDefaultPick?: boolean,
    ) => BuiltUrl
    // The template's URL for the values, neither checked nor read back.
    fillUrl: (params: UrlValues) => string | undefined
  }

// A template's URL for the values, or why the values build none. A value the types or a table
// check refuse, or one the URL would not read back, builds no URL of the key, and one a row check
// refuses none of the row. Without either, the values leave a placeholder of the template empty.
export type BuiltUrl = {
  url?: string
  refusal?: 'table' | 'row'
}

// The hosts a template can take, as whole hosts and as endings.
export type HostHint = {
  names: Array<string>
  suffixes: Array<string>
}

// A value as the URL spells it, with the part of the URL it was read from.
export type RawParams = Record<string, { value: string; part: TemplatePart }>

// A URL read in its own spelling: its values, and its path and pairs as the template writes them.
export type RawRead = {
  params: RawParams
  // The values read, in lowercase where a value case mark covers them.
  values: Record<string, UrlValue>
  pathname: string
  pairs: Array<QueryPair>
  // The fragment of a template that writes one, with its `#`.
  hash?: string
  // The query and the fragment as written behind the value that ends the template, which holds
  // them.
  rest?: string
  // Whether the URL has the other trailing slash or fixed text in another case, which a main URL
  // writes as the template does.
  isRespelled: boolean
  // Whether only a loose read took the URL, which is then not written as the row writes it, and
  // which a main URL writes as the template does.
  isLoose: boolean
}

// A URL a template writes from raw values, before its query, with its pairs in the template order.
export type RawUrl = {
  base: string
  pairs: Array<QueryPair>
  // The fragment of a template that writes one, with its `#`.
  hash?: string
}

// The scheme, host and base an any-host read takes a URL under.
export type ReadOrigin = SiteOrigin & {
  base?: Array<string>
  // The base as the URL spells it.
  writtenBase?: Array<string>
}

// A template that takes a URL, without values where it refuses the URL.
export type TakenTemplate = {
  template: RowTemplate
  params?: Record<string, UrlValue>
  // The decoded matches the values were read from.
  matches?: ReadMatches
  // The values the value case mark lowercased, which the URL spells otherwise.
  lowercaseNames: Array<string>
  tableUrl: TableUrl
  isWwwOptional: boolean
  // Whether a mark was needed for the URL to read: the other trailing slash, `;` or `&amp;`
  // read as `&`, `%7C` read as `|`, or copies of a case-marked name in two cases.
  isMarkNeeded: boolean
  // The template whose check refused the URL, which passes it on only to its own shape and to a
  // template of its row that names every refused value.
  checkRefused?: RowTemplate
}
export type FoundTemplate = Required<Omit<TakenTemplate, 'checkRefused'>>

// The names the template a stand-in row was made from gives its scheme and its host.
export type OriginNames = Pick<TemplateJobs, 'schemeName' | 'hostName'>

// A table, and the read its any-host reads use: on the stand-in host, under the scheme, host and
// base the URL is read under.
export type TableParts<Key extends string, Row> = {
  table: Omit<UrlTable<Key, Row>, 'hosts'>
  readStandIn: (url: string, origin: ReadOrigin) => UrlMatch<Key, Row> | undefined
  // The main URL on the stand-in host of a URL read under the origin.
  getStandInMainUrl: (
    url: string,
    options: UrlWriteOptions | undefined,
    origin: ReadOrigin,
  ) => string | undefined
  // The names the row checks and the value case mark give, checked on the table given, not a
  // stand-in.
  checkNames: CheckNames
  findHiddenRows: () => Array<UrlHiddenRow<Row>>
}

export type TableInput<Row> = {
  rows: Array<Row>
  options?: UrlTableOptions
  // The names of each row's templates a stand-in table was made from, by row and template.
  originNames?: Array<Array<OriginNames>>
  // The rows' templates, parsed already, by row and template.
  parsedRows?: Array<Array<ParsedTemplate>>
  // Templates another table compiled already, by parsed template, which a template compiled here
  // joins. That table has the same options, checks and host names.
  compiledTemplates?: Map<ParsedTemplate, RowTemplate>
}

// A table's rows, templates and checks, and the reads of it its builds use.
export type TableContext<Row extends UrlRow> = {
  rows: Array<Row>
  parsedRows: Array<Array<ParsedTemplate>>
  compiledRows: Array<Array<RowTemplate>>
  compiled: Array<RowTemplate>
  claimed: Array<RowTemplate>
  inReadOrder: Array<RowTemplate>
  options: UrlTableOptions
  lenient: UrlLenient
  checks: Record<string, CheckFunction>
  rowChecks: Array<Record<string, RowCheckFunction>>
  hostNames: Set<string>
  hostSuffixes: Array<string>
  isAnyHostTaken: boolean
  // The host and path any template takes, as given and with an optional `www`.
  getAsGivenRegex: () => RegExp
  getOptionalWwwRegex: () => RegExp
  createTable: <TableRow extends UrlRow>(
    input: TableInput<TableRow>,
  ) => TableParts<TableRow['key'], TableRow>
  readTemplate: (url: string, origin?: ReadOrigin) => FoundTemplate | undefined
  readTableTemplate: (
    tableUrl: TableUrl,
    origin?: ReadOrigin,
    isPassedOn?: boolean,
  ) => TakenTemplate | undefined
  // Whether none of the templates reads the URL, so no read finds one of them for it.
  isReadByNone: (url: string, templates: Array<RowTemplate>) => boolean
  isSameRead: (
    template: RowTemplate,
    name: string,
    value: UrlValue | undefined,
    sourceValue: UrlValue | undefined,
  ) => boolean
}
