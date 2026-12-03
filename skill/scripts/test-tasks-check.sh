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
  out="$(node "$script" "$fx/spec.md" "$fx/$tasks" 2>&1)"; code=$?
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
