export type MapText = (text: string) => string

const asciiUpperCaseRegex = /[A-Z]+/g

// A text in lowercase with its spaces kept, as a query name or value is compared in any case: a
// server keeps the spaces, so `alt ` from `alt+` is never `alt`.
export const toLowerCaseText: MapText = (text) => {
  return text.toLowerCase()
}

// A text with its ASCII letters in lowercase, as the value case mark lowercases a value whose other
// letters are percent escapes.
export const toAsciiLowerCaseText = (text: string): string => {
  return text.replace(asciiUpperCaseRegex, (letters) => letters.toLowerCase())
}
