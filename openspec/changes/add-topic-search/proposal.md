# Proposal

## Why

Search only matches the start of a subject name, so a student looking for a theme ("data", "environment", "negotiation") finds nothing unless they already know the name.

## What Changes

- Search subjects by words found in name, keywords, area, attributes and description, ignoring case and accents, ranked by relevance.
- Filter by area, attribute, credits and career, and browse areas.
- Show why each result matched.

## Capabilities

### New Capabilities
- `topic-search`: finding subjects by theme, area and attributes.

### Modified Capabilities

None. The existing typeahead endpoints keep their behavior.

## Impact

- **Order:** after `add-course-metadata`; name and area search already work with partial metadata.
- **Code:** new `GET /subjects/search` and `GET /areas`; `app/text_search.py`; explore page.
