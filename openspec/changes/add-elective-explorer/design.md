# Design

## Context

SIGA's academic requirements report shows, per student, categories such as electives and emphasis with a course list, and the home page offers "Posibles Electivas". Both are personal views; their exact structure for a list import is unverified.

## Goals / Non-Goals

**Goals:** useful suggestions with the least personal data.

**Non-Goals:** reading or storing grades; certifying degree progress; opaque ranking.

## Decisions

### 1. Lists are curated catalog data
A creator imports a file: program, category, subject catalog codes, required credits. A supervised extraction from the requirements report can produce that file, keeping only category and codes.
- *Alternative:* import each student's report. It carries grades. Rejected.

### 2. Student context stays on the device
Program, passed codes, missing credits and interests are stored locally and sent only in the request.

### 3. Explainable ranking
Filter: in list, offered, fits, not passed. Order: theme match, then fewer extra days on campus, then credit fit. Show the reasons.

### 4. Open mode
Without a program list, recommend among all fitting subjects and say eligibility is not verified.

## Risks / Trade-offs

- [Lists go out of date] → show program, version and date.
- [Believing eligibility is guaranteed] → visible notice and prerequisite text.

## Migration Plan

Additive. Rollback by redeploying.

## Open Questions

None.
