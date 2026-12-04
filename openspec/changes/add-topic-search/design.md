# Design

## Context

`app/text_search.py` folds case and accents in Python so SQLite and PostgreSQL behave alike. The catalog is about 1,200 subjects per term.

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
An optional offline script may propose keywords into a reviewable file; a creator imports them with source `suggested`.

## Risks / Trade-offs

- [Thin metadata gives weak results] → show match reasons and let creators curate.
- [Cache stale after publication] → invalidate by publication id.

## Migration Plan

Additive. Rollback by redeploying.

## Open Questions

None.
