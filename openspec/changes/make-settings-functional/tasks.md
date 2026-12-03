# Tasks

## 1. Apply pipeline

- [x] 1.1 Add `frontend/src/lib/apply-settings.ts` (self-contained `applySettings`): theme class, accent tokens, root font size, `--spacing`, `.no-motion`, `.high-contrast`.
- [x] 1.2 `SettingsProvider` uses `applySettings` (also on OS color-scheme change); remove the dead `--spacing-unit` / `--base-font-size` / `--animation-duration` variables.
- [x] 1.3 Pre-paint inline script in `app/layout.tsx` + `suppressHydrationWarning` on `<html>`.

## 2. Styles

- [x] 2.1 `globals.css`: derive `secondary`, `accent`, `sidebar-primary` from `--primary`; `.no-motion` rule; light and dark high-contrast layers with 3px focus outline.
- [x] 2.2 `color-schemes.ts`: Emerald and Sky light primaries to AA with white text.
- [x] 2.3 Convert `text-[Npx]` utilities to `rem` so Font size scales them.

## 3. Settings page

- [x] 3.1 Remove the Save button (changes persist immediately); keep "Reset to defaults"; description says changes are saved automatically.

## 4. Verify

- [x] 4.1 `npm run lint` and `npm run build` pass; `openspec validate make-settings-functional` is valid.
- [x] 4.2 Pre-paint script from the built HTML executed in Node with a stored dark/rose/large/compact/high-contrast/reduced-motion profile sets the expected classes and tokens.
