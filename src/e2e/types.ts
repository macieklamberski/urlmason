import type { UrlRow, UrlTable, UrlTableOptions, UrlValues } from '../types.js'

export type HostPart =
  | { kind: 'fixed'; host: string }
  | { kind: 'exact'; entry: 'string' | 'pattern' | 'function' }
  | { kind: 'tenant' }
  | { kind: 'subdomain' }

export type PathPart =
  | { kind: 'fixed'; text: string }
  | { kind: 'value' }
  | { kind: 'list' }
  | { kind: 'reserved' }
  | { kind: 'pair' }

export type QueryPart = 'none' | 'fixed' | 'value' | 'flag' | 'flagValue' | 'names' | 'map'

export type FragmentPart = 'none' | 'fixed' | 'value'

export type RowSpec = {
  key: string
  scheme: 'https' | 'http'
  host: HostPart
  path: Array<PathPart>
  isSlashEnded: boolean
  query: QueryPart
  fragment: FragmentPart
  hasAlias: boolean
}

export type Configuration = {
  textCase: boolean
  valueCase: boolean
  trailingSlash: boolean
  semicolonSeparator: boolean
  questionMarkSeparator: boolean
  ampersandEntity: boolean
  pipeEscape: boolean
  hostWww: boolean
  tenantWww: boolean
  slashRun: boolean
  isFallThrough: boolean
  isQueryKept: boolean
  isFragmentKept: boolean
  isWwwTenant: boolean
}

export type PropertyRow = UrlRow & { id: string }

export type PropertyTable = UrlTable<string, PropertyRow>

export type TableCase = {
  specs: Array<RowSpec>
  configuration: Configuration
  rows: Array<PropertyRow>
  options: UrlTableOptions
  table: PropertyTable
}

export type BuildCase = TableCase & {
  index: number
  values: UrlValues
}

export type UrlCase = BuildCase & {
  url: string
}
