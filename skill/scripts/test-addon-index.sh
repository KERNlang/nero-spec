#!/usr/bin/env bash
# Addon index check: skill/addons/*.md, the SKILL.md and docs/REFERENCE.md addon tables,
# and every preset `addons:` list must name the same addons. Self-tests on temp copies.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"

table_names() {
  awk -v heading="$2" '
    { sub(/\r$/, "") }
    /^[[:space:]]*(```|~~~)/ { fence = !fence; next }
    fence { next }
    /^## / { in_sec = ($0 == heading); next }
    in_sec && /^\|/ {
      split($0, cell, "|")
      first = cell[2]
      if (first ~ /^[[:space:]]*:?-+/) next
      while (match(first, /`[^`]+`/)) {
        print substr(first, RSTART + 1, RLENGTH - 2)
        first = substr(first, RSTART + RLENGTH)
      }
    }
  ' "$1" | sort -u
}

preset_names() {
  awk '
    { sub(/\r$/, "") }
    NR == 1 && $0 == "---" { fm = 1; next }
    fm && $0 == "---" { exit }
    fm && /^addons:/ {
      sub(/^addons:[[:space:]]*/, "")
      n = split($0, item, ",")
      for (i = 1; i <= n; i++) { gsub(/^[[:space:]]+|[[:space:]]+$/, "", item[i]); if (item[i] != "") print item[i] }
    }
  ' "$1"
}

check_index() {
  local root="$1" bad=0 files list name p
  files="$(cd "$root/skill/addons" && for f in *.md; do printf '%s\n' "${f%.md}"; done | sort -u)"
  for list in "skill/SKILL.md|## Addons" "docs/REFERENCE.md|## Add-ons"; do
    local path="${list%%|*}" heading="${list#*|}" names
    [ -f "$root/$path" ] || { echo "MISSING $path"; bad=1; continue; }
    names="$(table_names "$root/$path" "$heading")"
    while IFS= read -r name; do
      [ -n "$name" ] && { echo "NOT-IN-TABLE $path: $name"; bad=1; }
    done <<EOF
$(comm -23 <(printf '%s\n' "$files") <(printf '%s\n' "$names"))
EOF
    while IFS= read -r name; do
      [ -n "$name" ] && { echo "NO-ADDON-FILE $path: $name"; bad=1; }
    done <<EOF
$(comm -13 <(printf '%s\n' "$files") <(printf '%s\n' "$names"))
EOF
  done
  for p in "$root"/skill/presets/*.md; do
    while IFS= read -r name; do
      [ -z "$name" ] && continue
      printf '%s\n' "$files" | grep -qxF -- "$name" || { echo "NO-ADDON-FILE skill/presets/${p##*/}: $name"; bad=1; }
    done <<EOF
$(preset_names "$p")
EOF
  done
  return "$bad"
}

if [ "${1:-}" = "--check" ]; then
  check_index "${2:-$repo}"
  exit $?
fi

fail=0
out="$(check_index "$repo")" || { echo "FAIL: addon index out of sync:"; echo "$out"; fail=1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fresh() {
  rm -rf "$work/t"
  mkdir -p "$work/t/skill" "$work/t/docs"
  cp -R "$repo/skill/addons" "$repo/skill/presets" "$repo/skill/SKILL.md" "$work/t/skill/"
  cp "$repo/docs/REFERENCE.md" "$work/t/docs/"
}
edit() { sed "$2" "$1" > "$1.tmp" && mv "$1.tmp" "$1"; }
expect() {
  local label="$1" want_code="$2" needle="${3:-}" got code
  got="$(check_index "$work/t")"; code=$?
  [ "$code" -eq "$want_code" ] || { echo "FAIL: $label: exit $code, want $want_code: $got"; fail=1; return; }
  [ -z "$needle" ] && return
  case "$got" in *"$needle"*) ;; *) echo "FAIL: $label: missing '$needle' in: $got"; fail=1 ;; esac
}

fresh; edit "$work/t/skill/SKILL.md" 's/^| `tier-1-surgical` |/| `tier-1` |/'
expect "prefix name in SKILL.md" 1 "NO-ADDON-FILE skill/SKILL.md: tier-1"
expect "prefix name leaves the real addon unlisted" 1 "NOT-IN-TABLE skill/SKILL.md: tier-1-surgical"

fresh; printf '\n```markdown\n| `ghost` | 4 | example row |\n```\n' >> "$work/t/skill/SKILL.md"
expect "row inside a fenced example is ignored" 0

fresh; edit "$work/t/skill/presets/personal.md" '3s/refine/refnie/'
expect "preset typo" 1 "NO-ADDON-FILE skill/presets/personal.md: refnie"

fresh; printf '# Addon: ghost\n' > "$work/t/skill/addons/ghost.md"
expect "addon file without rows" 1 "NOT-IN-TABLE docs/REFERENCE.md: ghost"

fresh; edit "$work/t/docs/REFERENCE.md" '/^| `refine` |/d'
expect "row missing from REFERENCE.md" 1 "NOT-IN-TABLE docs/REFERENCE.md: refine"

fresh
for f in "$work/t/skill/SKILL.md" "$work/t/docs/REFERENCE.md" "$work/t/skill/presets/personal.md"; do
  awk '{ printf "%s\r\n", $0 }' "$f" > "$f.tmp" && mv "$f.tmp" "$f"
done
expect "CRLF tables and preset frontmatter" 0
edit "$work/t/skill/presets/personal.md" '3s/refine/refnie/'
expect "preset typo in a CRLF preset" 1 "NO-ADDON-FILE skill/presets/personal.md: refnie"

[ "$fail" -eq 0 ] && echo "PASS test-addon-index"
exit "$fail"
