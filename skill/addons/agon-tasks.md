# Addon: agon-tasks

An advisory `tasks.md` sidecar that orders the work of a goal/conquer spec and marks what may run in parallel. Hook: core step 8, next to `agon-oracle`; re-checked after every refine round.

## When to use

- The spec feeds an `agon goal` or `agon conquer` launch.
- Only when effective agon is on (SKILL.md Step 0). Otherwise this addon is not loaded.
- Advisory: the runtime may re-plan. The spec stays the contract; `tasks.md` never adds a requirement.

## What it adds

`tasks.md` beside `spec.md`:

```markdown
# Tasks — <spec title>
Spec: `spec.md` · Checked: `tasks-check.mjs` 2026-01-31

## T1 Parse the header
ACs: AC-1, AC-3
writes: `src/parse.ts`
reads: `src/types.ts`
after: none

## T2 [P] Render the outline
ACs: AC-2
writes: `src/render/outline.ts`
reads: `src/parse.ts`
after: T1

## T3 [P] Render the AC list
ACs: AC-4
writes: `src/render/acs.ts`
reads: `src/parse.ts`
after: T1
```

- One `## T<n>` heading per task, ids unique. Every task has all four fields; an empty one is `none`.
- `ACs:` — the spec AC ids it delivers (`AC-1, AC-2`, no ranges); never `none`. Every spec AC has at least one task.
- `writes:` / `reads:` — repo-relative paths or globs (`repo:path` for other repos), backticked; never absolute, never `.` or `..` components. Every write lies inside `## Changes` (same path, a directory prefix, or a glob that covers it).
- `after:` — task ids that must finish first. No missing ids, no cycles (a task after itself is a cycle).
- Order is sequential by default: a task without `[P]` runs alone, in file order.

## Parallel groups

- `[P]` after the task id; consecutive `[P]` tasks form one group. A group of one is legal.
- Legal only when no task's `writes:` overlaps another group member's `writes:` or `reads:` (same path, directory prefix or glob; two globs overlap when one's literal prefix starts the other's), and no member is `after:` another member.
- **Never `[P]`**: a task writing a shared index or barrel file (`index.*`, `__init__.py`, `mod.rs`), a lockfile, a migration, or a generated output (`generated/`, `dist/`, `*.gen.*`, `*.generated.*`).
- A type file written by one task and read by its consumer → sequential (`after:`), not `[P]`.
- Two tasks appending to the same file (a table row in `SKILL.md`) → sequential.

## Check

```sh
node <skill dir>/scripts/tasks-check.mjs <spec.md> <tasks.md>
```

Exit 0 = valid; exit 1 names each failure (`AC-UNCOVERED`, `AC-UNKNOWN`, `NO-AC`, `BAD-PATH`, `WRITE-OUTSIDE-CHANGES`, `AFTER-MISSING`, `AFTER-CYCLE`, `P-CONFLICT`, `P-SHARED`, `FIELD-MISSING`, `DUP-TASK`, `NO-TASKS`); exit 2 = usage or unreadable file. Fix `tasks.md`, or the spec when the failure shows a real gap, and re-run until 0 before launch.

## Rules

- New requirements found while splitting go back into `spec.md` (an AC, a Changes line), then `tasks.md` is re-checked. Never only in `tasks.md`.
- After every refine round that touched ACs or Changes → re-run the check.
- Holdout fixtures (`agon-oracle`) never appear in `tasks.md`.

## Anti-patterns

- `[P]` on tasks that share a type, schema or index file "because they edit different lines".
- Tasks that cite no AC ("cleanup", "polish") — scope creep the spec never approved.
- Treating `tasks.md` as the plan of record after the runtime re-planned.
