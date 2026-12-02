"""Accent- and case-insensitive text matching for the typeahead search endpoints.

Matching runs in Python (not SQL) so it behaves the same on SQLite (dev/tests)
and PostgreSQL without a DB extension such as `unaccent`. The catalog is small
(hundreds of subjects/teachers/rooms), so loading the distinct values is cheap.
"""
import unicodedata


def fold(text: str) -> str:
    """Lowercase and strip diacritics: "Cálculo Ñandú" -> "calculo nandu"."""
    decomposed = unicodedata.normalize("NFD", text)
    without_marks = "".join(c for c in decomposed if not unicodedata.combining(c))
    return without_marks.casefold().strip()


def matches(value: str, query: str, *, prefix: bool) -> bool:
    """True if `query` matches `value` ignoring case and accents."""
    folded_value, folded_query = fold(value), fold(query)
    if prefix:
        return folded_value.startswith(folded_query)
    return folded_query in folded_value
