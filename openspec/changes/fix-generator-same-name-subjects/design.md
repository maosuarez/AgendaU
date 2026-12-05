# Design

- Subject search groups active groups of the term by `(subject name, subject_id)` and joins `subjects` for the catalog code; the 20-result limit applies to these entries. Order: name, then catalog code.
- `catalog_code` on `codes`/`teachers` filters through `Course.subject_ref`. Without it, behaviour is unchanged (all groups with that name).
- Teachers: the endpoint first checks the subject is offered (404 otherwise), then returns distinct primary teachers, possibly none.
- Frontend: `SubjectSearch` calls `onSelectSubject(name, catalogCode)`; the code is shown next to every option whose name appears more than once in the results, and on the card. Generation preferences stay keyed by name (request shape unchanged), so two subjects with the same name cannot be in one generation; picking the second one says it is already added. This is accepted: same-name subjects are different programs' versions and are rarely taken together.
