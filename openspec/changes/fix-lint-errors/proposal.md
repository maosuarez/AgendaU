## Why

`npm run lint` was broken (missing `eslint`/`eslint-config-next` dependencies, so it failed with "eslint: not found") until a recent change added those dependencies. Running lint for real now surfaces 32 pre-existing errors and 11 warnings across 12 frontend files — mostly `@typescript-eslint/no-explicit-any`, the React Compiler's `react-hooks/set-state-in-effect` and "variable accessed before it is declared" diagnostics, and a handful of `react-hooks/exhaustive-deps`/`no-unused-vars` warnings. CI's "Frontend Lint" job needs these fixed to go green, and several of the flagged patterns (setState synchronously inside effects, use-before-declare closures) are real footguns the React Compiler is warning about, not just style nitpicks.

## What Changes

- Fix all 32 ESLint errors and 11 warnings currently reported by `npm run lint` in `frontend/`, without changing any observable application behavior (same data, same UI, same API calls — only how it's typed/structured internally).
- Replace `any` types (`@typescript-eslint/no-explicit-any`, ~13 occurrences) with concrete types drawn from the existing API response shapes (`openspec/specs/*/spec.md` document the exact response fields per endpoint).
- Restructure the `react-hooks/set-state-in-effect` occurrences (~10, in `schedule-generator.tsx`, `subject-search.tsx`, `admin/users/page.tsx`, `profile/page.tsx`, `saved-schedules/page.tsx`, `shared-schedules/page.tsx`, `autocomplete-input.tsx`) so state isn't set synchronously inside a bare effect body, per the design decision below.
- Fix the "variable accessed before it is declared" errors (`auth-context.tsx`, `courses/page.tsx`, `settings-context.tsx`, `comment-section.tsx`) by reordering declarations so the referenced function is declared before use.
- Address the remaining warnings (`react-hooks/exhaustive-deps` missing dependencies, `@typescript-eslint/no-unused-vars` unused variables) file by file.
- Out of scope: any behavior change, redesign, or refactor beyond what's needed to satisfy the linter. If a fix would change observable behavior, stop and flag it rather than applying it silently (see `tasks.md`).

## Capabilities

### New Capabilities
- None.

### Modified Capabilities
- None. This is a pure code-quality/tooling fix with no intended change to any documented requirement in `openspec/specs/`. `.openspec.yaml` sets `skip_specs: true`.

## Impact

- **Frontend only**: `frontend/src/app/admin/users/page.tsx`, `auth-context.tsx`, `courses/page.tsx`, `layout.tsx`, `profile/page.tsx`, `settings-context.tsx`, `settings/page.tsx`, `shared-schedules/page.tsx`, `saved-schedules/page.tsx`; `frontend/src/components/autocomplete-input.tsx`, `comment-section.tsx`, `schedule-generator.tsx`, `subject-search.tsx`.
- **CI**: the "Frontend Lint (Next.js/TypeScript)" job in `.github/workflows/tests.yml` should go from failing to passing.
- **No backend, no database, no API contract changes.**
