import type { UrlRow } from '../types.js'

// A row the table keeps to itself, so an edit of a row given, returned or selected changes no read.
export const copyRow = <Row extends UrlRow>(row: Row): Row => {
  const copy = { ...row }

  if (row.checks) {
    copy.checks = { ...row.checks }
  }

  if (row.lenient) {
    copy.lenient = { ...row.lenient }
  }

  if (row.aliases) {
    copy.aliases = [...row.aliases]
  }

  return copy
}
