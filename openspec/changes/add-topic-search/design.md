# Design

## Context

`app/text_search.py` folds case and accents in Python so SQLite and PostgreSQL behave alike. A term's catalog is on the order of 1,000–1,500 subjects. Descriptive data (area, attributes, credits, description, keywords) comes from `add-course-metadata` and may be partial.

## Goals / Non-Goals

**Goals:** useful ranking without new infrastructure.

**Non-Goals:** semantic or embedding search; calling a language model at request time.

## Decisions

### 1. In-process ranking
Cache folded fields per term, tokenize the query, require every token somewhere, and score name > keyword > area or attribute > description.
- *Alternative:* PostgreSQL `tsvector`, `unaccent`, `pg_trgm`. Better at scale but diverges from SQLite and needs extensions. Revisit if latency exceeds 300 ms.
- *Alternative:* `pgvector`. Only if keyword search proves insufficient.

### 2. Spanish word forms
Ignore stop words and match word prefixes of at least 4 characters. No stemmer.

### 3. Keyword suggestions
Any offline process (a script, a person, a model run outside the application) may write a reviewable suggestion file: `{"schema_version": 1, "suggestions": [{"catalog_code", "keywords": [...], "description"?}]}`. A creator imports it; keywords are added with source `suggested` unless already present, a description is set only when the subject has none, and nothing with source `manual` changes. Unknown codes are reported.

### 4. Combining with "only what fits"
`POST /catalog/fit` accepts the same search parameters; it ranks with the topic search, filters by fit, then paginates, so pages stay full. Each subject carries its match reasons.

## Risks / Trade-offs

- [Thin metadata gives weak results] → show match reasons and let creators curate.
- [Cache stale after publication or curation] → the cache key includes the term's catalog fingerprint, the latest publication id and the keyword table, with a 60 s lifetime as a backstop for edits made in another process.

## Migration Plan

Additive. Rollback by redeploying.

## Open Questions

None.
