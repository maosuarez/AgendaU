## Context

See `proposal.md` for the full list of files/rules. The three error categories need three different fix patterns, decided here once so the executing agent applies them consistently instead of ad-hoc per file:

1. `@typescript-eslint/no-explicit-any` — needs real types, not a blanket `// eslint-disable` or `unknown`.
2. `react-hooks/set-state-in-effect` — the React Compiler's linter flags `setState(...)` called synchronously in an effect body as a cascading-render risk.
3. "Variable accessed before it is declared" — a function declared with `const fn = () => {}` is used (e.g. inside another `useEffect`'s dependency array or body) above its own declaration in source order; because `const` isn't hoisted the way `function` declarations are, the compiler's linter treats this as fragile even where it happens to work today.

## Goals / Non-Goals

**Goals:**
- `npm run lint` exits 0 with zero errors.
- No observable behavior changes — every page/component does the same thing after the fix as before.

**Non-Goals:**
- Not eliminating every warning if a warning's fix would meaningfully risk behavior (judgment call left to the executing agent per-warning; document any warning left in place and why).
- Not a broader refactor of these components beyond what the specific lint rule requires.

## Decisions

**`no-explicit-any` fix: type from the known API shape, not `unknown` + casts.** Each flagged `any` is almost certainly a fetch response or event handler payload whose shape is already documented in the relevant `openspec/specs/*/spec.md` (e.g. `schedule-generator.tsx`'s `any`s are very likely `ScheduleResponse`/`CourseInfo` from `openspec/specs/schedule-generation/spec.md`; `admin/users/page.tsx`'s are likely `Profile` from `openspec/specs/auth/spec.md`). Prefer adding/reusing a `types/*.ts` interface matching that spec's documented response shape over sprinkling inline object-literal types. Rejected `unknown` — it would just push a cast down one level and doesn't communicate the actual shape to future readers.

**`set-state-in-effect` fix: prefer restructuring over suppression.** For each occurrence, check whether the effect is:
  (a) *Reading from `localStorage`/deriving initial state on mount* (this matches `schedule-generator.tsx`'s two occurrences and `saved-schedules-banner`-style patterns) → replace with a lazy `useState(() => { /* read localStorage */ })` initializer instead of `useState(default)` + a mount effect that calls `setState`. This removes the effect entirely and is usually the cleanest fix for this codebase's pattern of "hydrate state from localStorage on mount."
  (b) *Resetting/clearing state in response to a changing input* (e.g. `subject-search.tsx`'s effect clearing suggestions when `searchTerm` is empty) → this is a legitimate "synchronize with an external system" case per React's own guidance; consider whether the state can instead be derived directly in render (e.g. compute `suggestions` from `searchTerm` without storing an intermediate empty-state) rather than fixing it by adding it to a dependency array trick.
  (c) *Fetching data and setting the result* → keep the effect (that's the correct use), but make sure the actual `setState` call happens after an `await`/inside a `.then()`, not synchronously in the effect body's first lines — the lint rule is specifically about the *synchronous* case.
Do not blanket-suppress this rule with `// eslint-disable-next-line` — each occurrence should get one of the three treatments above, or an explicit inline comment explaining why suppression is the correct call in that specific spot (should be rare).

**"Variable accessed before declared" fix: reorder, don't convert to `function` declarations.** Move the referenced `const fn = useCallback(...)` (or plain function) above the code that references it (typically another `useEffect`'s dependency array or body). Keep the existing `const ... = () => {}` / `useCallback` style for consistency with the rest of the codebase rather than switching to hoisted `function` declarations, which would fix the ordering issue too but is an unrelated style change.

**Fix order**: file by file, cheapest/lowest-risk first — `no-explicit-any` and `no-unused-vars` (task 1), then "variable before declared" reordering (task 2), then `set-state-in-effect` restructuring (task 3, highest behavior risk, needs the most careful manual verification), then remaining `exhaustive-deps` warnings (task 4, lowest priority — some are legitimately intentional and may be suppressed with a comment rather than "fixed").

## Risks / Trade-offs

- **[Risk] `set-state-in-effect` restructuring subtly changes when state updates, causing a visible flicker or stale-data flash.** → Mitigation: after each fix, manually exercise that specific page/flow (not just run the linter) before moving to the next file; the affected pages are all covered in `tasks.md`'s verification checklist.
- **[Risk] Reordering declarations to fix "before declared" errors accidentally changes a closure's captured value** if the moved code references something defined between the old and new position. → Mitigation: read the surrounding ~20 lines before moving anything, not just cut-and-paste blindly.
- **[Trade-off] Some `exhaustive-deps` warnings may be intentionally incomplete** (e.g. an effect that should only run once on mount even though it reads a value that changes). → Where that's the case, prefer an explicit `// eslint-disable-next-line react-hooks/exhaustive-deps` with a one-line reason over silently adding a dependency that would change behavior (e.g. re-running a fetch on every render).
