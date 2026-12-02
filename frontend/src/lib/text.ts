// Lowercase and strip accents so "calculo" matches "Cálculo".
// Mirrors backend/app/text_search.py::fold.
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim()
}

// Accent- and case-insensitive substring match
export function includesFolded(value: string, query: string): boolean {
  return foldText(value).includes(foldText(query))
}
