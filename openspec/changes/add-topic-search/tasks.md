# Tasks

## 1. Backend

- [x] 1.1 Build the folded per-term index and scoring on `app/text_search.py`; verify ranking, accent and multi-word tests, and existing search tests unchanged
- [x] 1.2 Add `GET /subjects/search` and `GET /areas` with bounds; verify contract, public access and 422 tests
- [x] 1.3 Measure latency with a term of 1,500 subjects with full metadata; verify under 300 ms warm (measured 2026-12-05: 10–11 ms warm, 1,500 subjects, SQLite in-memory)

## 2. Interface

- [ ] 2.1 Explore page with query, filters, areas and match reasons; verify empty, error and mobile states
- [ ] 2.2 Combine with "only what fits"; verify pages stay full

## 3. Keywords and documentation

- [ ] 3.1 Offline suggestion file format and creator import; verify source is `suggested` and manual values win
- [ ] 3.2 Update `docs/ARCHITECTURE.md`; verify tests, lint and build
