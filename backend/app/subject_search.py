"""Topic search over the subjects of a term (openspec change add-topic-search).

Ranking runs in Python, like ``app/text_search.py``, so SQLite and PostgreSQL
behave alike without extensions. Each term's subjects are folded once into an
in-memory index; the index is rebuilt when the term's catalog, the latest
publication or the keywords change, or after ``INDEX_TTL`` seconds (a backstop
for edits made by another process).

Matching: the query is folded (case and accents) and split into words; stop
words are ignored. Every remaining word must match a word of the subject's
name, keywords, area, attributes or description: words of 4 or more
characters match as prefixes ("analit" -> "analitica"), shorter ones exactly.
Score: per query word, the best field it matched (name 8, keyword 4, area 2,
attribute 2, description 1); ties by name.
"""
from __future__ import annotations

import re
import threading
import time as clock
from dataclasses import dataclass, field
from typing import Dict, FrozenSet, Iterable, List, Optional, Sequence, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from app.models.catalog_publication import CatalogPublication
from app.models.course import Course
from app.models.subject import Subject, SubjectKeyword
from app.text_search import fold, subject_name_key

INDEX_TTL = 60  # seconds
PREFIX_MIN = 4

FIELDS = ("name", "keyword", "area", "attribute", "description")
WEIGHTS = {"name": 8, "keyword": 4, "area": 2, "attribute": 2, "description": 1}

# Spanish and English function words that carry no theme.
STOP_WORDS = frozenset("""
a al ante bajo con contra de del desde e el en entre hacia hasta la las lo los o para por segun sin
sobre su sus tras u un una unas uno unos y
an and as at by for from in into of on or the to with
""".split())

_WORD = re.compile(r"[a-z0-9]+")


def words(text: Optional[str]) -> FrozenSet[str]:
    return frozenset(_WORD.findall(fold(text))) if text else frozenset()


def query_terms(q: Optional[str]) -> List[str]:
    """Distinct folded query words, without stop words, in order."""
    seen: List[str] = []
    for w in _WORD.findall(fold(q or "")):
        if w not in STOP_WORDS and w not in seen:
            seen.append(w)
    return seen


def _matches(term: str, vocabulary: FrozenSet[str]) -> bool:
    if term in vocabulary:
        return True
    return len(term) >= PREFIX_MIN and any(w.startswith(term) for w in vocabulary)


@dataclass(frozen=True)
class SubjectDoc:
    subject_id: int
    name: str
    catalog_code: Optional[str]
    career: Optional[str]
    area_code: Optional[str]
    area_name: Optional[str]
    credits: Optional[int]
    attributes: Tuple[str, ...]
    description: Optional[str]
    group_count: int
    prerequisites: Optional[str] = None
    prerequisite_codes: Tuple[str, ...] = ()
    catalog_codes: Tuple[str, ...] = ()
    normalized_name: str = ""
    vocab: Dict[str, FrozenSet[str]] = field(hash=False, compare=False, default_factory=dict)
    folded_attributes: FrozenSet[str] = frozenset()


@dataclass(frozen=True)
class Hit:
    doc: SubjectDoc
    score: int
    reasons: Tuple[str, ...]


@dataclass
class TermIndex:
    docs: List[SubjectDoc]                  # sorted by name
    by_id: Dict[int, SubjectDoc]

    def search(
        self,
        q: Optional[str] = None,
        area: Optional[str] = None,
        attribute: Optional[str] = None,
        credits: Optional[int] = None,
        career: Optional[str] = None,
        only: Optional[Iterable[int]] = None,
        match_all: bool = True,
    ) -> List[Hit]:
        """Matching subjects, best first. Filters on unknown data exclude the subject.

        ``match_all=False`` keeps subjects matching any query word (used for a
        student's interests, where words are alternatives).
        """
        terms = query_terms(q)
        wanted_attr = fold(attribute) if attribute else None
        allowed = set(only) if only is not None else None
        hits: List[Hit] = []
        for doc in self.docs:
            if allowed is not None and doc.subject_id not in allowed:
                continue
            if area and doc.area_code != area:
                continue
            if wanted_attr and wanted_attr not in doc.folded_attributes:
                continue
            if credits is not None and doc.credits != credits:
                continue
            if career and doc.career != career:
                continue
            score, reasons = 0, set()
            for term in terms:
                best = None
                for name in FIELDS:
                    if _matches(term, doc.vocab[name]):
                        reasons.add(name)
                        if best is None:
                            best = name
                if best is None:
                    if match_all:
                        break
                    continue
                score += WEIGHTS[best]
            else:
                if match_all or score or not terms:
                    hits.append(Hit(doc, score, tuple(f for f in FIELDS if f in reasons)))
        # Stable sort keeps name order among equal scores.
        hits.sort(key=lambda h: -h.score)
        return hits


def _build(db: Session, term_id: int) -> TermIndex:
    counts = dict(
        db.query(Course.subject_id, func.count(Course.id))
        .filter(Course.term_id == term_id, Course.is_active.is_(True))
        .group_by(Course.subject_id)
        .all()
    )
    subjects = (
        db.query(Subject)
        .options(selectinload(Subject.keywords), selectinload(Subject.catalog_code_aliases))
        .filter(Subject.id.in_(counts))
        .all()
        if counts else []
    )
    docs = []
    for s in subjects:
        attributes = tuple(s.attributes or ())
        all_codes = tuple(s.all_catalog_codes)
        name_vocab = words(s.name)
        for code in all_codes:
            name_vocab = name_vocab | words(code)
        docs.append(SubjectDoc(
            subject_id=s.id, name=s.name, catalog_code=s.catalog_code, career=s.career,
            area_code=s.area_code, area_name=s.area_name, credits=s.credits,
            attributes=attributes, description=s.description, group_count=counts[s.id],
            prerequisites=s.prerequisites,
            prerequisite_codes=tuple(s.prerequisite_codes or ()),
            catalog_codes=all_codes,
            normalized_name=s.normalized_name or subject_name_key(s.name),
            vocab={
                "name": name_vocab,
                "keyword": frozenset().union(*(words(k.keyword) for k in s.keywords)),
                "area": words(s.area_name) | words(s.area_code),
                "attribute": frozenset().union(*(words(a) for a in attributes)),
                "description": words(s.description),
            },
            folded_attributes=frozenset(fold(a) for a in attributes),
        ))
    docs.sort(key=lambda d: (d.name.casefold(), d.subject_id))
    return TermIndex(docs, {d.subject_id: d for d in docs})


# --- Cache ------------------------------------------------------------------

_cache: Dict[int, Tuple[tuple, float, TermIndex]] = {}
_lock = threading.Lock()
_local_version = 0


def invalidate() -> None:
    """Call after changing subject text in this process (curation, suggestions)."""
    global _local_version
    with _lock:
        _local_version += 1
        _cache.clear()


def _fingerprint(db: Session, term_id: int) -> tuple:
    from app.routers.fit import _fingerprint as catalog_fingerprint  # same term catalog signal

    publications = db.query(
        func.coalesce(func.max(CatalogPublication.id), 0), func.count(CatalogPublication.reverted_at),
    ).one()
    keywords = db.query(func.count(SubjectKeyword.id), func.coalesce(func.max(SubjectKeyword.id), 0)).one()
    return catalog_fingerprint(db, term_id) + tuple(publications) + tuple(keywords) + (_local_version,)


def term_index(db: Session, term_id: int) -> TermIndex:
    fingerprint = _fingerprint(db, term_id)
    now = clock.monotonic()
    with _lock:
        hit = _cache.get(term_id)
        if hit and hit[0] == fingerprint and now - hit[1] < INDEX_TTL:
            return hit[2]
    index = _build(db, term_id)
    with _lock:
        _cache[term_id] = (fingerprint, now, index)
    return index


def areas(index: TermIndex) -> List[Tuple[str, Optional[str], int]]:
    """(code, label, subject count) of the term's areas, by label."""
    found: Dict[str, List] = {}
    for d in index.docs:
        if d.area_code:
            entry = found.setdefault(d.area_code, [d.area_code, d.area_name, 0])
            entry[1] = entry[1] or d.area_name
            entry[2] += 1
    return sorted((tuple(v) for v in found.values()), key=lambda a: ((a[1] or a[0]).casefold(), a[0]))


def facets(docs: Sequence[SubjectDoc]) -> Tuple[List[Tuple[str, int]], List[int]]:
    """Attributes with counts and the distinct known credit values."""
    attrs: Dict[str, List] = {}
    credits = set()
    for d in docs:
        for a in d.attributes:
            attrs.setdefault(fold(a), [a, 0])[1] += 1
        if d.credits is not None:
            credits.add(d.credits)
    return sorted(((a, n) for a, n in attrs.values()), key=lambda x: x[0].casefold()), sorted(credits)
