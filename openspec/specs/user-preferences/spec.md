# user-preferences Specification

## Purpose

Per-device appearance and accessibility preferences (theme, accent color, font size, interface density, motion and contrast): how they are stored in the browser, applied before first paint, and made to take effect across every page of the frontend.

## Requirements

### Requirement: Preferences Persist On The Device And Apply Before First Paint
The frontend SHALL store the user's appearance preferences (theme, accent color, font size, density, animations, reduced motion, high contrast) in `localStorage` under `userSettings` on every change, and SHALL apply them to the document before the first paint so a returning user never sees a flash of the default theme or accent.

#### Scenario: Returning dark user
- **WHEN** a user who chose Dark and Emerald reloads any page
- **THEN** the first painted frame already uses the dark surfaces and the emerald accent

#### Scenario: Reset
- **WHEN** the user presses Reset
- **THEN** all preferences return to their defaults, are persisted, and apply immediately

#### Scenario: No misleading save action
- **WHEN** the user opens the Settings page
- **THEN** there is no Save button, and the page states that changes are saved automatically on this device

### Requirement: Theme Follows The Choice Or The System
The theme SHALL be Light, Dark or System. System SHALL follow `prefers-color-scheme` and update live when the OS setting changes.

#### Scenario: OS switches to dark
- **WHEN** the theme is System and the OS changes to dark
- **THEN** the app switches to dark without a reload

### Requirement: Accent Color Applies App-Wide With Readable Text
The accent color (Indigo, Emerald, Amber, Rose, Sky, Violet) SHALL recolor primary buttons, links, focus rings, selected and hover surfaces, toggles and badges on every page, in light and dark themes. The text color on the accent SHALL reach WCAG AA contrast (4.5:1).

#### Scenario: Change accent
- **WHEN** the user selects Rose
- **THEN** primary buttons, selected states and focus rings turn rose on landing and internal pages

### Requirement: Font Size Scales All Text
Font size Small, Medium or Large SHALL scale all text in the app (14, 16 and 18 px root size), including text sized with arbitrary utilities.

#### Scenario: Large text
- **WHEN** the user selects Large
- **THEN** body text, labels, badges and schedule-grid labels all grow

### Requirement: Density Changes Spacing App-Wide
Interface density Compact, Comfortable or Spacious SHALL visibly change paddings, gaps and row heights across cards, tables, lists, the schedule grid and forms.

#### Scenario: Compact
- **WHEN** the user selects Compact
- **THEN** spacing shrinks on every page compared to Comfortable

### Requirement: Motion Preferences
Turning Animations off, or turning Reduced motion on, SHALL disable all CSS transitions and animations. Reduced motion SHALL take priority. The OS `prefers-reduced-motion: reduce` setting SHALL always disable them as well.

#### Scenario: Reduced motion over animations
- **WHEN** Animations is on and Reduced motion is on
- **THEN** no transition or animation runs

### Requirement: High Contrast
High contrast SHALL strengthen text, muted text, borders and focus outlines in both the light and dark themes while keeping the chosen accent.

#### Scenario: High contrast in light theme
- **WHEN** the theme is Light and High contrast is on
- **THEN** the background is white, text is black, borders are black, and focus outlines are thicker
