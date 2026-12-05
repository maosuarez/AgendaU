"""Accent- and case-insensitive text matching for the typeahead search endpoints.

Matching runs in Python (not SQL) so it behaves the same on SQLite (dev/tests)
and PostgreSQL without a DB extension such as `unaccent`. The catalog is small
(hundreds of subjects/teachers/rooms), so loading the distinct values is cheap.
"""
import re
import unicodedata


_ROMAN_RE = re.compile(r"^(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)$", re.IGNORECASE)
_ACRONYMS = {
    "CAD": "CAD",
    "IA": "IA",
    "TI": "TI",
    "TIC": "TIC",
    "TICS": "TIC",
    "SIG": "SIG",
    "SIGA": "SIGA",
    "POO": "POO",
    "SQL": "SQL",
    "UML": "UML",
    "ERP": "ERP",
    "API": "API",
    "UX": "UX",
    "UI": "UI",
    "IOT": "IOT",
    "BIM": "BIM",
    "BPM": "BPM",
    "HTML": "HTML",
    "CSS": "CSS",
    "BD": "BD",
}


def fold(text: str) -> str:
    """Lowercase and strip diacritics: "Cálculo Ñandú" -> "calculo nandu"."""
    decomposed = unicodedata.normalize("NFD", text)
    without_marks = "".join(c for c in decomposed if not unicodedata.combining(c))
    return without_marks.casefold().strip()


def subject_name_key(name: str) -> str:
    """Normalized key for deduplicating subject names across case, accents, and spaces."""
    return " ".join(fold(name).split())


def _is_mixed_case(text: str) -> bool:
    has_upper = any(c.isupper() for c in text)
    has_lower = any(c.islower() for c in text)
    return has_upper and has_lower


def _has_diacritics(text: str) -> bool:
    return any(unicodedata.combining(c) for c in unicodedata.normalize("NFD", text))


def normalize_subject_name(name: str) -> str:
    """Normalize ALL-CAPS or all-lowercase subject names to readable Spanish sentence case.

    Mixed-case names (e.g. "Cálculo diferencial") preserve their spelling with
    collapsed whitespace. Roman numerals and common technical acronyms stay uppercase.
    """
    cleaned = " ".join(name.split())
    if not cleaned or _is_mixed_case(cleaned):
        return cleaned

    tokens = re.split(r"(\s+)", cleaned)
    out: list[str] = []
    cap_next = True
    for tok in tokens:
        if not tok or tok.isspace():
            out.append(tok)
            continue
        # Separate leading/trailing punctuation so acronyms/Roman numerals inside parens work
        m = re.match(r"^([^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]*)(.*?)([^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]*)$", tok)
        prefix, core, suffix = m.groups() if m else ("", tok, "")
        upper_core = core.upper()
        if not core:
            out.append(tok)
        elif _ROMAN_RE.match(core):
            out.append(f"{prefix}{upper_core}{suffix}")
            cap_next = False
        elif upper_core in _ACRONYMS:
            out.append(f"{prefix}{_ACRONYMS[upper_core]}{suffix}")
            cap_next = False
        else:
            lowered = core.lower()
            if cap_next:
                lowered = lowered[0].upper() + lowered[1:]
                cap_next = False
            out.append(f"{prefix}{lowered}{suffix}")
        if tok.endswith((":", "-", "–")):
            cap_next = True
    return "".join(out)


def prefer_subject_name(a: str, b: str) -> str:
    """Choose the cleaner display spelling between two equivalent subject names."""
    ca, cb = " ".join(a.split()), " ".join(b.split())
    score_a = (_is_mixed_case(ca), _has_diacritics(ca), len(ca))
    score_b = (_is_mixed_case(cb), _has_diacritics(cb), len(cb))
    winner = ca if score_a >= score_b else cb
    return normalize_subject_name(winner)


def matches(value: str, query: str, *, prefix: bool) -> bool:
    """True if `query` matches `value` ignoring case and accents."""
    folded_value, folded_query = fold(value), fold(query)
    if prefix:
        return folded_value.startswith(folded_query)
    return folded_query in folded_value
