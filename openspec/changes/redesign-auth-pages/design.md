## Context

See proposal.md. The design reference is artboard "A · Drop into your week" on the Artifact canvas "AgendaU — Login & Signup concepts" (revised so blocks show only a check and a fixed label). The landing hero (`components/landing/schedule-drop.tsx`) already sets the visual language: a 6-column week grid, blocks tinted with `color-mix(… var(--chart-N) …, var(--card))` and a colored left border, a mono status pill.

## Decisions

**1. Theme tokens, not prototype hex values.** The prototype used fixed light-theme colors. The implementation uses `--primary`, `--chart-1..5`, `--destructive`, `--card`, `--border` so light, dark and high-contrast themes keep working.

**2. Two routes, one shared layout.** `/login` and `/signup` stay separate routes (existing links and redirects keep working). `AuthLayout` renders the navbar, the two-column grid and the `WeekPreview`; the "Log in / Sign up" switch is a pair of `<Link>`s with `aria-current="page"`.

**3. Blocks carry no user data.** Each block is a check icon plus a fixed word. Typed values only appear in the left column's heading ("Nice to meet you, Mao."), where text can wrap. This was a direct owner request after seeing long emails truncate.

**4. Account is created at the end.** The wizard keeps all values in component state and calls `signup()` once, on finish or skip. On "Email is already registered" it returns to step 2 with the error; other errors stay on the last step.

**5. Validation mirrors `ProfileCreate`.** The "Next" button is disabled until the current step is valid; the password step lists its three rules live. The backend stays the authority.

**6. Motion.** Blocks drop in with a CSS keyframe; the clash block shakes (reusing `landing-shake`). Both are disabled by the global `prefers-reduced-motion` rule. The week preview is `aria-hidden`; a visually hidden live region announces step progress.

## Risks / Trade-offs

- [Two-column layout is cramped on phones] → Below `lg` the week preview is hidden; the wizard step dots carry progress.
- [Losing typed data on reload mid-wizard] → Acceptable: four short fields. Not persisted (the password must never be stored).
