export type MapText = (text: string) => string

const asciiUpperCaseRegex = /[A-Z]+/g

// A text with its ASCII letters in lowercase, as the value case mark lowercases a value whose other
// letters are percent escapes.
export const toAsciiLowerCaseText = (text: string): string => {
  return text.replace(asciiUpperCaseRegex, (letters) => letters.toLowerCase())
}
