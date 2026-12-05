## MODIFIED Requirements

### Requirement: The Profile Page Shows the Study Plan
The Profile page SHALL display the Study Plan section alongside Account Details, Password/Security, My Comments, and Account Deletion in a full-width, full-scroll layout without hiding sections behind a tab selector, allowing users to choose a plan, view it by semester with credits, credit limits, prerequisites and requirement text, mark items passed and see passed credits per semester and overall.

#### Scenario: Progress
- **WHEN** the user marks items worth 12 of the plan's 160 credits as passed and saves
- **THEN** the Study Plan section shows 12 / 160 credits and the semester totals, also after reloading on another device

#### Scenario: Full-page visibility
- **WHEN** the user visits `/profile`
- **THEN** Account Details, Study Plan, My Comments, and (when authentication is enabled) Password and Account Deletion sections are all visible on the scrollable page without switching tabs
