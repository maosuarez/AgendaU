## 1. Shared building blocks
- [x] 1.1 `AppDialog` (bottom sheet / centered card, scrollable body)
- [x] 1.2 `Panel` and `PageHeader`: descriptions hidden below `sm`, `min-w-0` on text containers, smaller mobile title
- [x] 1.3 Navbar: drawer below `lg`, closes on navigation, outside tap and Esc

## 2. Subject details in a dialog
- [x] 2.1 Extract `SubjectDetailView` from `/subjects/[id]`; page reuses it
- [x] 2.2 `SubjectDialog` with prerequisite history and "Open page" link
- [x] 2.3 Explore (subjects, electives, bundles) and catalog open the dialog instead of navigating

## 3. Views
- [x] 3.1 Generator: grid width fix, one-line course cards, compact mobile bar and last-results chip
- [x] 3.2 Explore: collapsible filters on mobile, compact rows
- [x] 3.3 Catalog: width fix, section detail and form in a dialog below `lg`
- [x] 3.4 Results, saved, shared, profile, settings, users, auth pages: width and copy audit fixes

## 4. Verify
- [x] 4.1 Playwright audit at 360/375/414px: no element wider than the viewport on any route
- [x] 4.2 `npm run lint` and `npm run build`
