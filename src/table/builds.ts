import { isPresent, isString, setKey, t } from 'trousse'
import locales from '../locales.json' with { type: 'json' }
import type { UrlBuildOptions, UrlHiddenRow, UrlRow, UrlValue, UrlValues } from '../types.js'
import { isMultiSegment, toBareName } from '../utils/placeholders.js'
import { copyRow } from '../utils/rows.js'
import { readTableUrl, type SiteOrigin, toShape } from '../utils/urls.js'
import type { RowTemplate, TableContext } from './context.js'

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

export const createBuilds = <Row extends UrlRow>(context: TableContext<Row>): TableBuilds<Row> => {
  type Key = Row['key']
  type Select = (row: Row) => boolean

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

  // The URLs each row of the key builds, each listed once, or undefined where a template refuses a
  // value for the key. Every template is asked, so a value a template refuses never builds another
  // template with no place for it, as the home feed for a page that fails its check.
  const buildRowUrls = (
    key: string,
    params: UrlValues | undefined,
    buildOptions: UrlBuildOptions<Row> | undefined,
    site?: SiteOrigin,
  ): Array<Array<string>> | undefined => {
    const rowUrls: Array<Array<string>> = []

    for (const templates of getRowTemplates(key, buildOptions?.select)) {
      const builds = templates.map((candidate) => {
        const build = candidate.getUrl(
          params,
          buildOptions?.encoding,
          site,
          buildOptions?.rawValues,
        )

        // A URL another key reads by a template of another shape names something else, as a page
        // `feed` beside a fixed `/feed` row, so it is left out. Keys of one shape share its URLs,
        // a row of the same key reads the same feed in another spelling, a build-only row writes
        // URLs other rows read by design, and a URL no row reads, as on a host only an any-host
        // read takes, still builds. Another template of the row reads it as the same values, so an
        // alias whose URL a main `/{+raw}` read first as `legacy/…` builds nothing.
        const found =
          build.url === undefined || context.rows[candidate.rowIndex].isBuildOnly
            ? undefined
            : context.readTemplate(build.url)
        const isOtherKey = (template: RowTemplate): boolean => {
          return (
            context.rows[template.rowIndex].key !== key &&
            toShape(template.text) !== toShape(candidate.text)
          )
        }
        const isReadOtherwise = (template: RowTemplate, readParams: Record<string, UrlValue>) => {
          return candidate.names.map(toBareName).some((name) => {
            const value = params?.[name]

            return (
              value !== undefined && !context.isSameRead(template, name, readParams[name], value)
            )
          })
        }
        const isOtherFeed =
          found !== undefined &&
          found.template !== candidate &&
          (found.template.rowIndex === candidate.rowIndex
            ? isReadOtherwise(found.template, found.params)
            : isOtherKey(found.template))

        if (isOtherFeed) {
          return {}
        }

        return build
      })

      if (builds.some((build) => build.refusal === 'table')) {
        return
      }

      const urls = builds.some((build) => build.refusal === 'row')
        ? []
        : builds.map((build) => build.url)

      rowUrls.push([...new Set(urls.filter(isPresent))])
    }

    return rowUrls
  }

  // A key with several shapes builds the first one whose placeholders the values fill.
  const buildUrl = (
    key: Key,
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ): string | undefined => {
    return buildRowUrls(key, params, buildOptions, site)?.flat()[0]
  }

  // Every URL the values fill of the first row of the key that builds one.
  const buildUrls = (
    key: Key,
    params?: UrlValues,
    buildOptions?: UrlBuildOptions<Row>,
    site?: SiteOrigin,
  ): Array<string> => {
    return buildRowUrls(key, params, buildOptions, site)?.find((urls) => urls.length > 0) ?? []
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

    const toText = (template: RowTemplate): string => {
      const { main, aliases = [] } = context.rows[template.rowIndex]

      return [main, ...aliases][context.compiledRows[template.rowIndex].indexOf(template)]
    }

    return hiddenReads.map(({ refusing, hidden, url }) => {
      return {
        key: context.rows[refusing.rowIndex].key,
        row: copyRow(context.rows[refusing.rowIndex]),
        template: toText(refusing),
        hiddenRow: copyRow(context.rows[hidden.rowIndex]),
        hiddenTemplate: toText(hidden),
        url,
      }
    })
  }

  return { buildUrl, buildUrls, findHiddenRows }
}
