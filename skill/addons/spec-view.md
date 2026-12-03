# Addon: spec-view

A readable, offline HTML page of one spec, for the author and reviewers. Hooks: core step 8 (at approval), core step 9 (at converge), and `/spec view [spec]`. The spec stays authoritative; the page is a derived view.

## When to use

- Core step 8 and step 9: automatic only when the spec has more than 150 lines (`wc -l < spec.md`); shorter specs only on `/spec view`.
- `/spec view [path]`: any spec, including old freeform ones. No path → the spec of the current task, else the most recently changed spec under `specs.path`; several candidates → ask.
- Opt out per repo with `addons: -spec-view` in `.spec`: no HTML is written, `/spec view` says it is off.

## Steps

1. **Summary sidecar** — write or refresh `view-summary.md` beside the spec BEFORE rendering (format below). Skip only when its `spec-sha256` already matches the spec.
2. **Render**:
   ```sh
   node <skill dir>/scripts/spec-view.mjs <spec.md>
   ```
   Writes `spec.html` beside the spec (`--out <file>` elsewhere). No Node → say so in one line and stop; never hand-write the page.
3. **Report** the path in one line: `View: <dir>/spec.html (summary IN SYNC)`.

## Sidecar `view-summary.md`

```markdown
spec-sha256: <sha256 of the spec.md bytes>
generated-by: <agent/model>
generated: YYYY-MM-DD
## What changes
## Why it matters
## Out of scope
## Biggest risks
```

- First line `spec-sha256:` from `shasum -a 256 spec.md` (or `sha256sum spec.md`), taken after the last spec edit. `generated-by:` and `generated:` are optional.
- Exactly the four `##` slots, in that order, plain language for a non-expert, ≤ 25 lines in total.
- Every statement comes from the spec: no new claims, no new numbers, no claim tag upgraded (an `ASSUMED` or `OPEN` item never reads as settled). Nothing to say for a slot → `None in the spec.`
- The page shows it as "AI summary — not the spec" with a chip: IN SYNC (hash matches; still not checked for accuracy), STALE (spec changed since) or MISSING. A STALE summary is rewritten, never re-hashed without re-reading the spec.

## What the page shows

Script-extracted facts only: status, confidence, decide-now items, outline with section sizes, claim-tag counts, ACs with checked state, changed files, open questions, corrections and refine findings, plus the full spec text. At step 9 the page reflects the AC states written in the spec.

## Rules

- The page is local. Never publish, upload or attach it unless the user asks, and never for a repo whose effective agon is off.
- Specs live in a gitignored folder; never commit `spec.html` or `view-summary.md` unless the spec itself is committed and the user asks.
- The page never replaces reading the spec for approval or review; decisions cite `spec.md`.

## Anti-patterns

- Re-hashing an old summary so the chip turns IN SYNC.
- A summary that resolves an `OPEN` question or adds a risk the spec never named.
- Editing `spec.html` by hand; fix the spec and re-render.
