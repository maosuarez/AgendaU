"""Subject descriptive data: prerequisite links and keyword curation.

Openspec change add-course-metadata. Prerequisites are informative only:
nothing here blocks selection or generation.
"""
from __future__ import annotations

import re
from typing import Dict, Iterable, List, Sequence

from sqlalchemy.orm import Session

from app.models.subject import SOURCE_MANUAL, SOURCE_SUGGESTED, Subject, SubjectCatalogCode, SubjectKeyword
from app.text_search import fold, subject_name_key

# "REQUIRES: A, B and C" -> drop the "REQUIRES:" label, split on separators.
_LABEL = re.compile(r"^[^:]{0,40}:\s*")
_SEPARATORS = re.compile(r"\s*(?:[,;/]|\s(?:y|e|o|u|and|or)\s)\s*", re.IGNORECASE)


def prerequisite_parts(text: str) -> List[str]:
    """Candidate subject names named by a prerequisite text."""
    text = _LABEL.sub("", text.strip(), count=1)
    return [p.strip(" .()") for p in _SEPARATORS.split(text) if p.strip(" .()")]


def _subjects_by_codes(db: Session, codes: Sequence[str]) -> Dict[str, Subject]:
    if not codes:
        return {}
    found: Dict[str, Subject] = {}
    for alias in (
        db.query(SubjectCatalogCode)
        .filter(SubjectCatalogCode.catalog_code.in_(codes))
        .all()
    ):
        if alias.subject is not None:
            found[alias.catalog_code] = alias.subject
    missing = [c for c in codes if c not in found]
    if missing:
        for s in db.query(Subject).filter(Subject.catalog_code.in_(missing)):
            found[s.catalog_code] = s
    return found


def prerequisite_links(db: Session, subject: Subject) -> List[Subject]:
    """Subjects the prerequisite names unambiguously.

    Codes given by the snapshot link directly via catalog code aliases. Otherwise
    each part of the text links when it matches a canonical subject by normalized name.
    """
    own_codes = set(subject.all_catalog_codes)
    codes = [c for c in (subject.prerequisite_codes or []) if c not in own_codes]
    if codes:
        found = _subjects_by_codes(db, codes)
        links: List[Subject] = []
        for c in codes:
            target = found.get(c)
            if target is not None and target.id != subject.id and target not in links:
                links.append(target)
        return links
    if not subject.prerequisites:
        return []
    parts = [subject_name_key(p) for p in prerequisite_parts(subject.prerequisites)]
    if not parts:
        return []
    by_name: Dict[str, Subject] = {
        (s.normalized_name or subject_name_key(s.name)): s
        for s in db.query(Subject).filter(Subject.id != subject.id)
    }
    links = []
    for part in parts:
        match = by_name.get(part)
        if match is not None and match not in links:
            links.append(match)
    return links


def normalize_keywords(keywords: Iterable[str]) -> List[str]:
    """Collapse whitespace and drop blanks and duplicates (ignoring case and accents)."""
    result: List[str] = []
    seen: set = set()
    for k in keywords:
        k = " ".join(k.split())
        if k and fold(k) not in seen:
            seen.add(fold(k))
            result.append(k)
    return result


def replace_keywords(subject: Subject, keywords: Sequence[str]) -> None:
    """Make ``keywords`` the subject's list. Kept keywords keep their source; new ones are manual."""
    wanted = normalize_keywords(keywords)
    existing = {fold(k.keyword): k for k in subject.keywords}
    kept: List[SubjectKeyword] = []
    for k in wanted:
        row = existing.get(fold(k))
        if row is None:
            row = SubjectKeyword(keyword=k, source=SOURCE_MANUAL)
        else:
            row.keyword = k
        kept.append(row)
    subject.keywords[:] = kept


KEYWORDS_MAX = 30


def apply_suggestions(db: Session, suggestions) -> dict:
    """Import suggested keywords and descriptions; never touches manual values.

    Keywords already present (ignoring case and accents) are left as they are;
    new ones are added with source ``suggested`` up to 30 per subject. A
    suggested description is set only when the subject has none.
    """
    codes = [s.catalog_code for s in suggestions]
    by_code = _subjects_by_codes(db, codes)
    report = {"subjects_updated": 0, "keywords_added": 0, "descriptions_set": 0,
              "keywords_over_limit": 0, "unknown_codes": []}
    for item in suggestions:
        subject = by_code.get(item.catalog_code)
        if subject is None:
            if item.catalog_code not in report["unknown_codes"]:
                report["unknown_codes"].append(item.catalog_code)
            continue
        changed = False
        present = {fold(k.keyword) for k in subject.keywords}
        for k in normalize_keywords(item.keywords):
            if fold(k) in present:
                continue
            if len(subject.keywords) >= KEYWORDS_MAX:
                report["keywords_over_limit"] += 1
                continue
            subject.keywords.append(SubjectKeyword(keyword=k, source=SOURCE_SUGGESTED))
            present.add(fold(k))
            report["keywords_added"] += 1
            changed = True
        text = (item.description or "").strip()
        if text and not subject.description:
            subject.description, subject.description_source = text, SOURCE_SUGGESTED
            report["descriptions_set"] += 1
            changed = True
        report["subjects_updated"] += changed
    return report
