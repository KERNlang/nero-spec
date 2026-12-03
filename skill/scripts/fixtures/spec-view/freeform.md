# UV sets — freeform

**Status:** **P1 SHIPPED** — P2 BUILT (except P2.6). Revised across five
review rounds; P2.6 was deliberately NOT built.
**Date:** 2026-08-12
Confidence: 0.55

Intro paragraph with a VERIFIED claim.

## 1. Executive Summary
Short. One OPEN item and one ASSUMED default.

## 2. Current `State` — **verified** touchpoints
### 2.1 There is exactly one atlas
Text with `VERIFIED` in code (not counted) and verified lowercase (not counted).

```python
## fake heading inside fence
- [ ] AC-99 not an AC
VERIFIED inside fence
```

## 10. Acceptance Criteria
### P1 — headless
- [ ] **AC-1 (identity).** For every fixture, `TileBoard()` produces
  byte-identical output.
- [x] **AC-2.** `tile_of` round-trips.
- [ ] AC-17b Tile names are stable.
- [X] **AC-2.1** Margin applies at every border.
  Tricky inputs: zero margin, 2x2 board
- [ ] Not an AC line
* [ ] AC-50 star bullet is not counted by the grep either

## 11. Open questions and decisions
1. **D-1** OPEN: which naming? ASSUMED default is `uv_set`.
2. **D-2** decided, VERIFIED.

## 10. Acceptance Criteria
Duplicate heading text gets a unique id.
