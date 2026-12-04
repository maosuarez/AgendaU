# Design

## Context

Findings from the 2026-12-04 extraction:

- SIGA is Oracle PeopleSoft. Content lives in the iframe `#ptifrmtgtframe`.
- "Search > Class Search" needs two criteria besides institution and term. Subject plus catalog number `>= 0` (plus career `PREG`) returns a whole area.
- 111 subject areas for 2027-1; 86 had undergraduate offer.
- Over 50 results, a confirmation page appears (`#ICSave`, `#ICCancel`).
- After a search without results the error text stays on screen. Reading right after the next search returned the previous state and produced false empties and one area recorded under another.
- Each result page states how many class sections it found.
- Days are concatenated ("LunMartMiérc"), times use AM/PM, dates are `MM/DD/YYYY`, blocks can be "Por Determinar", several instructors are comma-continued lines, one group had `00:00-00:00`.

Element ids observed: term `CLASS_SRCH_WRK2_STRM$35$`, subject `SSR_CLSRCH_WRK_SUBJECT_SRCH$1`, career `SSR_CLSRCH_WRK_ACAD_CAREER$4`, number operator `SSR_CLSRCH_WRK_SSR_EXACT_MATCH1$2`, number `SSR_CLSRCH_WRK_CATALOG_NBR$2`, search `CLASS_SRCH_WRK2_SSR_PB_CLASS_SRCH`, new search `CLASS_SRCH_WRK2_SSR_PB_NEW_SEARCH`, clear `CLASS_SRCH_WRK2_SSR_PB_CLEAR`, error `DERIVED_CLSMSG_ERROR_TEXT`, group `win1divSSR_CLSRSLT_WRK_GROUPBOX2$k`, rows `MTG_CLASS_NBR$i`, `MTG_CLASSNAME$i`, `MTG_DAYTIME$i`, `MTG_ROOM$i`, `MTG_INSTR$i`, `MTG_TOPIC$i`, status image inside `win1divDERIVED_CLSRCH_SSR_STATUS_LONG$i`. The numeric suffixes can change; match by prefix and verify.

## Goals / Non-Goals

**Goals:** one command per stage; resumable; every publication reviewable and reversible.

**Non-Goals:** scheduled or headless runs; enrollment, cart or planner actions; grades or any student record; posgraduate careers in the first version (the career is a parameter).

## Decisions

### 1. Two programs joined by a file
`tools/siga` extracts and writes a versioned JSON snapshot. `python -m app.catalog_publish` validates and publishes it with the backend's own models. Either side can be tested alone.
- *Alternative:* the scraper writes to the database. It would need production credentials next to a browser. Rejected.

### 2. Playwright, headed, persistent only in memory
The tool refuses to run without an interactive terminal and always shows the browser. The operator signs in and presses Enter. A browser context is discarded on exit.
- *Alternative:* replaying PeopleSoft requests. Faster but tied to server state tokens. Rejected.
- *Alternative:* n8n or CI. They imply stored credentials and unattended runs. Rejected by requirement.

### 3. Page objects and strict waits
All selectors live in one module. A search is complete only when every result title starts with the requested area, or a no-results message appears after the previous one was cleared. The count shown by SIGA must equal the rows parsed.

### 4. Politeness
One tab, sequential, a configurable pause (default 1 s). Stop after three consecutive failures and ask the operator.

### 5. Publication
Validate, then diff by `(term, code)`: new, changed, unchanged, missing. Apply in one transaction. Missing groups become inactive, never deleted. Existing ids are kept. A drop of more than 20 % in group count needs an extra typed confirmation. Each publication stores a run record and the previous state of changed groups so it can be reverted.

### 6. Names
SIGA names are upper case and mostly without accents. Existing manual accented spellings of subjects and teachers are kept when the folded text matches; otherwise the SIGA text is stored as received.

### 7. First publication
A converter turns `siga.sections` and `siga.meetings` into a snapshot, so it follows the same path. The 47 existing groups match by class number and weekly pattern and keep their ids. The `siga` schema is dropped later, by hand, after verification.

## Risks / Trade-offs

- [SIGA changes its markup] → selectors in one place, sanitized HTML fixtures, clear failure instead of partial output.
- [Session expires midway] → checkpoint per area; the tool pauses for a new sign-in and resumes.
- [Personal data in saved pages] → fixtures are sanitized and a test fails on the student name header.
- [Component links are not visible in search results] → task 2.5 inspects class detail pages and records links only if found.

## Migration Plan

Release the publisher, dump the database, run a dry run of the first publication, review, publish. Rollback with the revert command or the dump.

## Open Questions

None.
