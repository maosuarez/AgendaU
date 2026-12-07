## Context

The internal views were laid out desktop-first in `refactor-internal-views-ui`; `improve-mobile-week-views` fixed only the week grids. Tailwind v4, Radix dialog primitives and `useMediaQuery` are already in the project.

## Decisions

1. **Fix the cause, not the symptom.** No global `overflow-x: hidden` on `body`/`main`: it would hide content off-screen instead of fitting it. Grids get explicit `grid-cols-1`; text containers inside flex rows get `min-w-0`. The audit script is the check.
2. **One dialog component.** `components/app/app-dialog.tsx` composes `@radix-ui/react-dialog` directly (the shadcn `ui/` files stay untouched): below `sm` it is a bottom sheet (`max-h-[90dvh]`, full width, rounded top), from `sm` a centered card (`max-h-[85dvh]`). Header and footer fixed, body scrolls.
3. **Subject detail = component + two hosts.** `SubjectDetailView` loads and renders a subject (overview, description, keywords, prerequisites, creator curation). The page hosts it with a back link; `SubjectDialog` hosts it with an internal history stack so a prerequisite link replaces the content and "Back" returns. The URL does not change while the dialog is open: closing returns to the exact place.
4. **Catalog detail on mobile** uses `useMediaQuery("(min-width: 1024px)")`: on `lg+` the right panel as today; below, the same content in `AppDialog`. The empty "Pick a section" panel is desktop-only.
5. **Navbar breakpoint `lg`**: six links + account menu need ~900px.
6. **Descriptions hidden below `sm`** at the component level (`Panel`, `PageHeader`) so every view benefits; a view that must show one on mobile passes it as content instead.

## Risks / Trade-offs

- Hiding descriptions on phones removes some guidance; the important ones (e.g. "prerequisites never block") stay in body content.
- The subject dialog does not update the URL, so it cannot be shared from inside the dialog; the "Open page" link covers that.
