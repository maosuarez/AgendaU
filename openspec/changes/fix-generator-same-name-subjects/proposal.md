# Proposal

## Why

The generator cannot be used for subjects that share a name with another catalog subject, or that have no professor assigned yet. In the production catalog (term 2027-1) 22 names belong to more than one catalog code (for example two "BASE DE DATOS") and 85 subjects have no professor in any group. The subject search only returns names, so the generator sends a bare name and the backend answers `'BASE DE DATOS' matches several catalog codes (…); choose one with catalog_code` with no way to choose in the interface. A subject without professors cannot even be added: `/courses/search/teachers` answers 404 and the card shows an error.

## What Changes

- `GET /courses/search/subjects` returns one entry per catalog subject, with its catalog code, so two subjects with the same name appear as two options.
- `GET /courses/search/codes` and `/courses/search/teachers` accept an optional `catalog_code` to narrow to one subject.
- `/courses/search/teachers` returns an empty list (not 404) when the subject is offered but no group has a professor; 404 stays for a subject not offered in the term.
- The generator's search shows the catalog code next to names that repeat, keeps the chosen code on the course card and sends it as `catalog_code`. Courses without professors can be added; the professor filter is just empty.

## Capabilities

### Modified Capabilities
- `courses`: typeahead/lookup search distinguishes subjects by catalog code; teachers of an offered subject without professors is an empty list.
- `schedule-generation`: the interface sends the chosen catalog code so a name shared by several codes can be generated.

## Impact

- **Code:** `backend/app/routers/courses.py`, `backend/app/schemas/course.py`, tests in `backend/tests/test_subjects.py`; `frontend/src/components/subject-search.tsx`, `frontend/src/components/schedule-generator.tsx`.
- **Data / migrations:** none.
- **Compatibility:** new response field and optional parameters only. Course cards saved in a browser draft before this change have no catalog code; an ambiguous one keeps failing with the same message until it is removed and picked again.
