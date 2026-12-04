# Tasks

## 1. Backend

- [x] 1.1 Implement group and subject verdicts on `app/scheduling/`; verify unit tests share fixtures with the generator and agree with it
- [x] 1.2 Add `POST /catalog/fit` with auth and bounds; verify contract, auth and 422 tests
- [x] 1.3 Filter before paginating and cache term meetings; verify a full-term evaluation under 1 s with the real snapshot size

## 2. Frontend

- [x] 2.1 "My week" selection persisted per term; verify it survives reload and flags withdrawn groups
- [x] 2.2 Verdict badges with the clash reason and the "only what fits" switch; verify keyboard use and mobile width
- [x] 2.3 Send the selection to the generator as fixed groups; verify results always contain them

## 3. Documentation

- [x] 3.1 Describe the endpoint and selection in `docs/ARCHITECTURE.md`; verify tests, lint and build pass
