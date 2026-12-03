# Fixture spec for tasks-check
**Date:** 2026-01-31
**Status:** SPEC

## Changes
ADDED: `src/types.ts` — shared types
ADDED: `src/parse.ts`, `src/render/outline.ts` — parser and outline
MODIFIED: `src/render/acs.ts` — AC list
MODIFIED: `docs/{guide,faq}.md` — docs
ADDED: `fixtures/cases/*.md` — fixtures
ADDED: `src/gen/` — generated client
ADDED: `src/index.ts`, `package-lock.json` — exports and lockfile
Callers: `parse` — `rg -n 'parse\('` → `src/other.ts` (same)

## Acceptance Criteria
- [ ] AC-1 header parsed
  Tricky inputs: empty file, CRLF
- [x] **AC-2 (outline).** outline rendered
- [ ] AC-3 docs updated

```markdown
- [ ] AC-9 example inside a fence, never a real AC
```

## Out of Scope
- AC-7 mentioned in prose, not a checklist item
