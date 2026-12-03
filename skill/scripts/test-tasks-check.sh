#!/usr/bin/env bash
# Fixture tests for scripts/tasks-check.mjs. Skips without Node.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/tasks-check.mjs"
fx="$here/fixtures/tasks-check"
if ! command -v node >/dev/null 2>&1; then
  echo "SKIP test-tasks-check: node not installed"
  exit 0
fi
fail=0
node --check "$script" || fail=1

run() {
  local label="$1" tasks="$2" want_code="$3"; shift 3
  local out code needle
  out="$(node "$script" "$fx/${spec_fx:-spec.md}" "$fx/$tasks" 2>&1)"; code=$?
  [ "$code" -eq "$want_code" ] || { echo "FAIL: $label: exit $code, want $want_code"; echo "$out"; fail=1; return; }
  for needle in "$@"; do
    case "$out" in *"$needle"*) ;; *) echo "FAIL: $label: missing '$needle' in: $out"; fail=1 ;; esac
  done
}

run "valid: glob, braces, dir prefix, single [P] group, sequential lockfile" valid.md 0 "tasks-check: ok (6 tasks, 3 ACs)"
run "AC without a task" uncovered.md 1 "AC-UNCOVERED AC-2"
run "task cites a missing AC, fenced AC ignored" unknown-ac.md 1 "AC-UNKNOWN T1: AC-9"
run "write outside Changes" outside.md 1 "WRITE-OUTSIDE-CHANGES T1: src/render/table.ts"
run "after: self is a cycle" self-cycle.md 1 "AFTER-CYCLE T1 -> T1"
run "three-task cycle" cycle.md 1 "AFTER-CYCLE T1 -> T3 -> T2 -> T1"
run "after: unknown task" after-missing.md 1 "AFTER-MISSING T1: after T7"
run "[P] type file written and read" p-write-read.md 1 "P-CONFLICT T1 writes src/types.ts, which T2 reads"
run "[P] both write one file via brace glob" p-write-write.md 1 "P-CONFLICT T1 and T2 both write docs/guide.md"
run "[P] write read through a glob" p-glob-read.md 1 "P-CONFLICT T1 writes fixtures/cases/outline.md, which T2 reads"
run "[P] member after another member" p-after.md 1 "P-CONFLICT T2 is after T1"
run "[P] index and lockfile" p-shared.md 1 "P-SHARED T1: [P] task writes shared file src/index.ts" "P-SHARED T2: [P] task writes shared file package-lock.json"
run "missing reads: field" missing-field.md 1 "FIELD-MISSING T1: no reads: line"
run "no tasks" empty.md 1 "NO-TASKS" "AC-UNCOVERED AC-1"

spec_fx=spec-paths.md
run "Changes forms: subheading, bold, mixed and unticked paths, braces, repo:path, globstar" paths-valid.md 0 "tasks-check: ok (1 tasks, 1 ACs)"
run "path named only in a Changes description" paths-desc.md 1 "WRITE-OUTSIDE-CHANGES T1: docs/other.md" "tasks-check: 1 failure(s)"
run "globstar does not match a name suffix" paths-globstar.md 1 "WRITE-OUTSIDE-CHANGES T1: lib/xutil.ts" "tasks-check: 1 failure(s)"
run "absolute and dot-component paths" paths-bad.md 1 "BAD-PATH T1: src/../../outside.ts" "BAD-PATH T1: /etc/passwd" "BAD-PATH T1: src/./a.ts" "BAD-PATH T2: /" "BAD-PATH T2: ./" "BAD-PATH T2: api:/" "tasks-check: 6 failure(s)"
run "[P] shared dirs without trailing slash and repo:path" p-shared-dirs.md 1 "P-SHARED T1: [P] task writes shared file db/migrations" "P-SHARED T2: [P] task writes shared file dist" "P-SHARED T3: [P] task writes shared file out/generated" "P-SHARED T4: [P] task writes shared file api:migrations/001.sql" "tasks-check: 4 failure(s)"
run "[P] glob against glob" p-glob-glob.md 1 "P-CONFLICT T1 and T2 both write src/a* / src/*.ts" "P-CONFLICT T4 writes src/x/**, which T5 reads" "tasks-check: 2 failure(s)"
run "task without an AC" no-ac.md 1 "NO-AC T1" "tasks-check: 1 failure(s)"
unset spec_fx

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
awk '{ printf "%s\r\n", $0 }' "$fx/spec.md" > "$work/spec crlf.md"
out="$(node "$script" "$work/spec crlf.md" "$fx/valid.md" 2>&1)"; code=$?
[ "$code" -eq 0 ] || { echo "FAIL: CRLF spec with a space in its path: exit $code: $out"; fail=1; }

node "$script" "$fx/spec.md" >/dev/null 2>&1; code=$?
[ "$code" -eq 2 ] || { echo "FAIL: one argument should exit 2, got $code"; fail=1; }
node "$script" "$fx/spec.md" "$work/nope.md" >/dev/null 2>&1; code=$?
[ "$code" -eq 2 ] || { echo "FAIL: unreadable tasks.md should exit 2, got $code"; fail=1; }

[ "$fail" -eq 0 ] && echo "PASS test-tasks-check"
exit "$fail"
