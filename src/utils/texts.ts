export type MapText = (text: string) => string

const asciiUpperCaseRegex = /[A-Z]+/g

// A text in lowercase with its spaces kept, as URL text is compared in any case: a server keeps
// the spaces, so `alt ` from `alt+` is never `alt`, nor `/forum%20` the folder `/forum`.
export const toLowerCaseText: MapText = (text) => {
  return text.toLowerCase()
}

export const isCaseBlindMatch = (left: string, right: string): boolean => {
  return toLowerCaseText(left) === toLowerCaseText(right)
}

// A text with its ASCII letters in lowercase, as the value case mark lowercases a value whose other
// letters are percent escapes.
export const toAsciiLowerCaseText = (text: string): string => {
  return text.replace(asciiUpperCaseRegex, (letters) => letters.toLowerCase())
}
