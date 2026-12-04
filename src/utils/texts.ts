export type MapText = (text: string) => string

const asciiUpperCaseRegex = /[A-Z]+/g

// A text with its ASCII letters in lowercase, as the value case mark lowercases a value whose other
// letters are percent escapes.
export const toAsciiLowerCaseText = (text: string): string => {
  return text.replace(asciiUpperCaseRegex, (letters) => letters.toLowerCase())
}

// A character as the `i` flag without `u` compares it: in uppercase, unless that is two characters,
// as for `ß`, or turns a character past ASCII into an ASCII one, as `ſ` into `S`.
export const toFoldedCharacter = (character: string): string => {
  const upper = character.toUpperCase()
  const isAsciiMade = character.charCodeAt(0) > 127 && upper.charCodeAt(0) <= 127

  return upper.length !== 1 || isAsciiMade ? character : upper
}
