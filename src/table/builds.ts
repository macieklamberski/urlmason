import { isString, setKey, t } from 'trousse'
import locales from '../locales.json' with { type: 'json' }
import type {
  UrlBuildOptions,
  UrlHiddenRow,
  UrlRow,
  UrlTable,
  UrlValue,
  UrlValues,
} from '../types.js'
import { isMultiSegment, toBareName } from '../utils/placeholders.js'
import { copyRow } from '../utils/rows.js'
import { readTableUrl, type SiteOrigin } from '../utils/urls.js'
import { isSameValue } from '../utils/values.js'
import type { BuiltUrl, FoundTemplate, RowTemplate, TableContext } from './context.js'

// A URL one template's check refuses and another template reads, by a template of each.
type HiddenRead = {
  refusing: RowTemplate
  hidden: RowTemplate
  url: string
}

// The values a template builds a URL from to find the rows a check refusal hides, of each kind the
// first one the checks pass: a value, a reserved value with slashes and a scheme, and a list.
const sampleValues = ['1', 'a', 'en']
const sampleReservedValues = ['https://example.com/a/b', 'a/b']
const sampleLists = [['a', 'b'], ['1']]

// The URLs a table builds, and the rows a check refusal hides in it.
export type TableBuilds<Row extends UrlRow> = {
  buildUrl: (
    key: Row['key'],
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ) => string | undefined
  buildUrls: (
    key: Row['key'],
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ) => Array<string>
  findHiddenRows: () => Array<UrlHiddenRow<Row>>
}

export const createBuilds = <Row extends UrlRow>(
  context: TableContext<Row> & Pick<UrlTable<Row['key'], Row>, 'getMainUrl'>,
): TableBuilds<Row> => {
  type Key = Row['key']
  type Select = (row: Row) => boolean
  type SourceMain = { url: string; read: FoundTemplate }

  // The main URL of the URL the values were read from, and its read.
  const readSourceMain = (
    buildOptions: UrlBuildOptions<Row> | undefined,
  ): SourceMain | undefined => {
    if (buildOptions?.sourceUrl === undefined) {
      return
    }

    const url = context.getMainUrl(buildOptions.sourceUrl, { encoding: buildOptions.encoding })
    const read = url === undefined ? undefined : context.readTemplate(url)

    if (!url || !read) {
      return
    }

    return { url, read }
  }

  // The source's main URL where the built URL reads as it does, by one template as the same
  // values, so the build keeps what the main URL keeps beyond them.
  const toSourceMainUrl = (url: string, sourceMain: SourceMain | undefined): string => {
    const builtRead = sourceMain && context.readTemplate(url)

    if (!sourceMain || builtRead?.template !== sourceMain.read.template) {
      return url
    }

    const mainParams = sourceMain.read.params
    const builtParams = builtRead.params
    const names = new Set([...Object.keys(mainParams), ...Object.keys(builtParams)])
    const isSameRead = [...names].every((name) => {
      return isSameValue(mainParams[name], builtParams[name], (left, right) => left === right)
    })

    return isSameRead ? sourceMain.url : url
  }

  // The templates of the key's rows in the order written, each row's main URL before its aliases.
  const getRowTemplates = (key: string, select?: Select): Array<Array<RowTemplate>> => {
    if (!context.rows.some((row) => row.key === key)) {
      throw new Error(t(locales.errors.unknownKey, { key }))
    }

    return context.compiledRows.filter((_templates, rowIndex) => {
      return (
        context.rows[rowIndex].key === key && (select?.(copyRow(context.rows[rowIndex])) ?? true)
      )
    })
  }

  // A template of another key and another shape, whose URLs name something else.
  const isOtherKey = (template: RowTemplate, candidate: RowTemplate): boolean => {
    return (
      context.rows[template.rowIndex].key !== context.rows[candidate.rowIndex].key &&
      template.shape !== candidate.shape
    )
  }

  // The templates whose read of a URL the candidate built leaves it out: another of its row, and
  // one of another key and another shape. Found on the first build by the candidate.
  const otherFeedTemplates = new Map<RowTemplate, Array<RowTemplate>>()
  const getOtherFeedTemplates = (candidate: RowTemplate): Array<RowTemplate> => {
    const known = otherFeedTemplates.get(candidate)

    if (known) {
      return known
    }

    const templates = context.inReadOrder.filter((template) => {
      return (
        template !== candidate &&
        (template.rowIndex === candidate.rowIndex || isOtherKey(template, candidate))
      )
    })

    otherFeedTemplates.set(candidate, templates)

    return templates
  }

  // A URL another key reads by a template of another shape names something else, as a page `feed`
  // beside a fixed `/feed` row, so it is left out. Keys of one shape share its URLs, a row of the
  // same key reads the same feed in another spelling, a build-only row writes URLs other rows read
  // by design, and a URL no row reads, as on a host only an any-host read takes, still builds.
  // Another template of the row reads it as the same values, so an alias whose URL a main
  // `/{+raw}` read first as `legacy/…` builds nothing.
  const isOtherFeedUrl = (
    candidate: RowTemplate,
    url: string,
    params: UrlValues | undefined,
  ): boolean => {
    if (
      context.rows[candidate.rowIndex].isBuildOnly ||
      context.isReadByNone(url, getOtherFeedTemplates(candidate))
    ) {
      return false
    }

    const found = context.readTemplate(url)

    if (found === undefined || found.template === candidate) {
      return false
    }

    if (found.template.rowIndex !== candidate.rowIndex) {
      return isOtherKey(found.template, candidate)
    }

    return candidate.names.map(toBareName).some((name) => {
      const value = params?.[name]

      return (
        value !== undefined && !context.isSameRead(found.template, name, found.params[name], value)
      )
    })
  }

  // The URLs of the first row of the key that builds one, each once, or none where any template
  // refuses a value, so a page that fails its check never builds the home feed. Only the URLs a
  // caller takes are read back, the first one for a single build.
  const buildFirstRowUrls = (
    key: string,
    params: UrlValues | undefined,
    buildOptions: UrlBuildOptions<Row> | undefined,
    site: SiteOrigin | undefined,
    isFirstUrlOnly: boolean,
  ): Array<string> => {
    const rowBuilds: Array<Array<{ candidate: RowTemplate; build: BuiltUrl }>> = []

    for (const templates of getRowTemplates(key, buildOptions?.select)) {
      const builds = templates.map((candidate) => {
        const build = candidate.getUrl(
          params,
          buildOptions?.encoding,
          site,
          buildOptions?.rawValues,
        )

        return { candidate, build }
      })

      // A value one template refuses builds nothing, so the later rows need not be built.
      if (builds.some(({ build }) => build.refusal === 'table')) {
        return []
      }

      rowBuilds.push(builds)
    }

    const sourceMain = readSourceMain(buildOptions)

    for (const builds of rowBuilds) {
      if (builds.some(({ build }) => build.refusal === 'row')) {
        continue
      }

      const urls: Array<string> = []

      for (const { candidate, build } of builds) {
        if (build.url === undefined || isOtherFeedUrl(candidate, build.url, params)) {
          continue
        }

        const url = toSourceMainUrl(build.url, sourceMain)

        if (urls.includes(url)) {
          continue
        }

        urls.push(url)

        if (isFirstUrlOnly) {
          return urls
        }
      }

      if (urls.length > 0) {
        return urls
      }
    }

    return []
  }

  // A key with several shapes builds the first one whose placeholders the values fill.
  const buildUrl = (
    key: Key,
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ): string | undefined => {
    return buildFirstRowUrls(key, params, buildOptions, site, true)[0]
  }

  // Every URL the values fill of the first row of the key that builds one.
  const buildUrls = (
    key: Key,
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ): Array<string> => {
    return buildFirstRowUrls(key, params, buildOptions, site, false)
  }

  // The template's URL built from the sample values, the first of each kind its checks pass, with
  // the base empty and every query name it may leave out left out.
  const buildSampleUrl = (template: RowTemplate): string | undefined => {
    const parsed =
      context.parsedRows[template.rowIndex][
        context.compiledRows[template.rowIndex].indexOf(template)
      ]
    const toSamples = (placeholder: string): Array<UrlValue> => {
      const name = toBareName(placeholder)

      if (name === parsed.jobs.schemeName) {
        return ['https']
      }

      if (name === parsed.jobs.hostName) {
        return template.hostHint?.names ?? []
      }

      if (name === parsed.jobs.parentName) {
        return (context.options.hosts?.tenant ?? []).filter(isString)
      }

      if (isMultiSegment(placeholder)) {
        return sampleLists
      }

      return parsed.reservedNames.includes(name) ? sampleReservedValues : sampleValues
    }
    const values: Record<string, UrlValue> = {}

    for (const placeholder of template.names) {
      if (placeholder === 'base*') {
        continue
      }

      const name = toBareName(placeholder)
      const sample = toSamples(placeholder).find((candidate) => {
        return template.toRefusal({ ...values, [name]: candidate }) === undefined
      })

      if (sample === undefined) {
        return
      }

      setKey(values, name, sample)
    }

    return template.fillUrl(values)
  }

  // The template whose check refuses the sample URL of another, and the template of another shape
  // that reads it once a URL a check refuses passes on.
  const findHiddenRead = (template: RowTemplate): HiddenRead | undefined => {
    const url = buildSampleUrl(template)
    const tableUrl = url === undefined ? undefined : readTableUrl(url)
    const refusing = tableUrl && context.readTableTemplate(tableUrl)?.checkRefused
    const hidden = tableUrl && refusing && context.readTableTemplate(tableUrl, undefined, true)

    if (!url || !refusing || !hidden?.params) {
      return
    }

    return { refusing, hidden: hidden.template, url }
  }

  // Each pair of rows where a check refusal hides the second, once, with the first URL found.
  const findHiddenRows = (): Array<UrlHiddenRow<Row>> => {
    const hiddenReads: Array<HiddenRead> = []
    const hasCheck = [context.checks, ...context.rowChecks].some(
      (functions) => Object.keys(functions).length > 0,
    )
    const shapes = new Set(context.claimed.map((template) => template.shape))

    // A table without a check refuses no URL, and one of one shape passes a refused URL on to all.
    if (context.options.isFallThrough || !hasCheck || shapes.size < 2) {
      return []
    }

    for (const template of context.claimed) {
      let hiddenRead: HiddenRead | undefined

      // A check may throw on a sample value no URL it reads holds, as a value left out.
      try {
        hiddenRead = findHiddenRead(template)
      } catch {}

      const isListed = hiddenReads.some((listed) => {
        return (
          listed.refusing.rowIndex === hiddenRead?.refusing.rowIndex &&
          listed.hidden.rowIndex === hiddenRead.hidden.rowIndex
        )
      })

      if (hiddenRead && !isListed) {
        hiddenReads.push(hiddenRead)
      }
    }

    return hiddenReads.map(({ refusing, hidden, url }) => {
      return {
        key: context.rows[refusing.rowIndex].key,
        row: copyRow(context.rows[refusing.rowIndex]),
        template: refusing.text,
        hiddenRow: copyRow(context.rows[hidden.rowIndex]),
        hiddenTemplate: hidden.text,
        url,
      }
    })
  }

  return { buildUrl, buildUrls, findHiddenRows }
}
