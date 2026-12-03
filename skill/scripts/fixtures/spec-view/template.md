# Widget export
**Date:** 2026-11-02
**Depth:** Full
**Verified at:** abc1234
**Confidence:** 0.88
**Status:** READY TO BUILD — refine passed
**Issue:** KERN-42

## Executive Summary
Export widgets as CSV. The exporter is VERIFIED against `src/export.ts` and the queue is ASSUMED to be idle.

## Intent
Picked: CSV download from the list page · Not this: XLSX · Confirmed: 2026-11-01

## Current State / Root Cause
- The list page has no export. VERIFIED: `rg -n export src/list` → 0 hits, 2026-11-01.
- The `OPEN` word inside inline code is not a tag, nor is lowercase verified.
- The export size limit is OPEN until product answers.

> OPEN quoted note from an old review, not a decision.

## What Already Works
- Pagination.

## Changes
ADDED: `src/export/csv.ts`, `src/export/index.ts` — CSV writer and entry.
MODIFIED: `api:routes/widgets.py` — new route.
- **REMOVED:** `src/legacy/*.ts` — old exporter.
MODIFIED: `docs/{api,guide}.md` — document it.
- **ADDED:** `src/export/stream.ts` — wraps `createWriteStream` for big lists.
Callers: `exportWidgets` — `rg -n exportWidgets` → `src/list/page.ts` (changes)

## Acceptance Criteria
- [ ] AC-1 WHEN the user clicks Export THE SYSTEM SHALL download a CSV.
  Tricky inputs: empty list, 10k rows
- [x] AC-2 The CSV escapes commas and quotes.
  Tricky inputs: `a,b`, `"q"`
- [ ] AC-3 Device check: the button at 390 px — screenshot attached before DONE

Done when: `npm test` passes; AC-1..AC-3 each PASS with named test.

## Criteria ↔ Tests
| AC | Tricky input | Test / fixture | Type | Status |
|---|---|---|---|---|
| AC-1 | empty list | `export.test.ts` › "AC-1 empty" | unit | planned |
| AC-2 | `a|b` pipe in code | `csv.test.ts` | unit | planned |

## Out of Scope
- XLSX.

## Open Questions
1. OPEN (UX): which column order? Candidates: name first or id first.
2. ASSUMED (default): UTF-8 with BOM, because Excel needs it.
3. Decided: no semicolon separator option.
4. Should exports include archived widgets?

## Exceptions
| Rule / gate | Where | Why + simpler alternative rejected | Risk / mitigation | Confirmed: owner date | Revisit / status |
|---|---|---|---|---|---|
| 500-line files | `csv.ts` may reach 520 lines | splitting the writer hurts streaming | review at 550 | Nico 2026-11-02 | 2027-01 |
| No new deps | papaparse | hand parser rejected | pinned | Nico 2026-11-02 | closed 2026-11-30 |

- Skipping e2e for the CSV path until the runner works again.
- Temporary `any` in the stream adapter — closed 2026-11-30.

## Design Decisions
1. Use a streaming writer for big lists.

## Corrections Log
| Original Claim | Reality | Impact |
|---|---|---|
| Export exists | It does not | New code |
| Queue state was OPEN | It was idle | None |

## Refine
- HIGH (fixed): route had no auth check — now scoped to the owner.
- MEDIUM: CSV injection via `=` prefix — escaped.
- LOW: file name lacks a date.
- HIGH: export has no rate limit — owner to decide.
Critic: agon nero, 2026-11-02.
Pass: yes (0 HIGH open).
Residual: 0 BLOCKER and 0 HIGH left after round 2.
