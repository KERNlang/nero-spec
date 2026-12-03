#!/usr/bin/env bash
# Fixture checks for scripts/spec-view.mjs (CLI, parser, escaping, sidecar, determinism, speed). Skips without Node.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/spec-view.mjs"
fx="$here/fixtures/spec-view"
if ! command -v node >/dev/null 2>&1; then
  echo "SKIP test-spec-view: node not installed"
  exit 0
fi
fail=0
for f in "$here"/spec-view*.mjs; do node --check "$f" || { echo "FAIL: node --check $f"; fail=1; }; done
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

bad() { echo "FAIL: $1"; fail=1; }

jq_node() {
  node -e '
    const m = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const v = new Function("m", "return (" + process.argv[1] + ");")(m);
    process.stdout.write(typeof v === "string" ? v : JSON.stringify(v));
  ' "$1"
}

expect() {
  local label="$1" json="$2" expr="$3" want="$4" got
  got="$(printf '%s' "$json" | jq_node "$expr")"
  [ "$got" = "$want" ] || bad "$label: $expr = $got (want $want)"
}

nofence() { awk '/^[[:space:]]{0,3}(```|~~~)/{f=!f;next} !f' "$1" | tr -d '\r'; }

mkdir -p "$work/dir with space"
cp "$fx/template.md" "$work/dir with space/spec.md"
node "$script" "$work/dir with space/spec.md" >/dev/null 2>&1; code=$?
[ "$code" -eq 0 ] || bad "AC-1 path with spaces exit $code"
[ -s "$work/dir with space/spec.html" ] || bad "AC-1 default out spec.html not written beside spec"
node "$script" "$fx/template.md" --out "$work/custom.html" >/dev/null 2>&1 || bad "AC-1 --out exit non-zero"
[ -s "$work/custom.html" ] || bad "AC-1 --out file not written"

expect2() {
  local label="$1"; shift
  local text code
  text="$(node "$script" "$@" 2>&1)"; code=$?
  [ "$code" -eq 2 ] || bad "$label should exit 2, got $code"
  case "$text" in *Usage:*) ;; *) bad "$label usage text missing" ;; esac
}
expect2 "AC-1 --out into missing dir" "$fx/template.md" --out "$work/nope/x.html"
expect2 "AC-1 missing spec" "$work/missing.md"
expect2 "AC-1 no args"
expect2 "AC-1 unknown flag" "$fx/template.md" --bogus
expect2 "AC-1 --out without value" "$fx/template.md" --out
expect2 "AC-1 missing --summary file" "$fx/template.md" --summary "$work/none.md" --json
[ -e "$work/nope" ] && bad "AC-1 bad --out created a directory"

check_html() {
  node -e '
    const crypto = require("crypto");
    const html = require("fs").readFileSync(process.argv[1], "utf8");
    const allowed = new Set(("html head meta title style body header main footer nav section div span p a strong em del code pre " +
      "ul ol li input blockquote hr br table thead tbody tr th td dl dt dd details summary button script h1 h2 h3 h4 h5 h6").split(" "));
    const problems = [];
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    if (scripts.length !== 1 || scripts[0][1] !== "") problems.push("want exactly one attribute-less <script>, got " + scripts.length);
    const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
    if (!csp || !csp[1].startsWith("default-src \x27none\x27; style-src \x27unsafe-inline\x27; img-src data:; script-src \x27sha256-")) problems.push("CSP meta missing or wrong");
    if (scripts.length === 1 && csp) {
      const hash = crypto.createHash("sha256").update(scripts[0][2]).digest("base64");
      if (!csp[1].includes("\x27sha256-" + hash + "\x27")) problems.push("inline script hash does not match CSP");
    }
    const outside = html.replace(/<script>[\s\S]*?<\/script>/, "");
    const ids = [];
    for (const [, name, attrs] of outside.matchAll(/<\/?([a-zA-Z][\w-]*)([^>]*)>/g)) {
      if (!allowed.has(name.toLowerCase()) || name.toLowerCase() === "script") problems.push("tag " + name);
      if (/\son\w+\s*=/i.test(attrs)) problems.push("handler in <" + name + attrs + ">");
      if (/\ssrc\s*=/i.test(attrs)) problems.push("src attribute in <" + name + ">");
      for (const [, url] of attrs.matchAll(/\shref="([^"]*)"/gi)) {
        if (/^\s*javascript:/i.test(url) || !/^(https?:\/\/|#|\.{0,2}\/[^/]|[^:/?#]+([/?#]|$))/i.test(url)) problems.push("url " + url);
      }
      for (const [, id] of attrs.matchAll(/\sid="([^"]*)"/g)) ids.push(id);
    }
    for (const id of ids) if (!/^(s-[a-z0-9-]+|sv-[a-z-]+)$/.test(id)) problems.push("unsanitized id " + id);
    if (new Set(ids).size !== ids.length) problems.push("duplicate ids");
    const style = (/<style>([\s\S]*?)<\/style>/.exec(html) || ["", ""])[1];
    if (/@import|url\(|\/\/|http/i.test(style)) problems.push("style loads a resource");
    if (/<link\b/i.test(html)) problems.push("<link> present");
    if (problems.length) { console.log(problems.join("\n")); process.exit(1); }
  ' "$1"
}

for f in template freeform empty hostile; do
  node "$script" "$fx/$f.md" --out "$work/$f.html" >/dev/null 2>&1 || bad "AC-1 $f render failed"
  check_html "$work/$f.html" || bad "AC-1/AC-7 $f.html: external resource, live tag, handler, unsafe url or script/CSP mismatch"
done

sed 's/\r*$/\r/' "$fx/freeform.md" > "$work/crlf.md"
tr -d '\r' < "$fx/freeform.md" > "$work/lf.md"
crlf="$(node "$script" "$work/crlf.md" --json)"
lf="$(node "$script" "$work/lf.md" --json)"
[ "$(printf '%s' "$crlf" | jq_node 'm.sections')" = "$(printf '%s' "$lf" | jq_node 'm.sections')" ] || bad "AC-2 CRLF and LF outlines differ"
expect "AC-2 freeform outline order" "$crlf" 'm.sections.map(s => s.level + ":" + s.text).join("|")' \
  '1:UV sets — freeform|2:1. Executive Summary|2:2. Current State — verified touchpoints|3:2.1 There is exactly one atlas|2:10. Acceptance Criteria|3:P1 — headless|2:11. Open questions and decisions|2:10. Acceptance Criteria'
expect "AC-2 fence heading ignored" "$crlf" 'm.sections.some(s => /fake/.test(s.text))' 'false'
expect "AC-2 line counts sum to file" "$crlf" 'm.sections.reduce((a, s) => a + s.lineCount, 0) === m.lineCount' 'true'
expect "AC-2 duplicate headings get unique ids" "$crlf" 'new Set(m.sections.map(s => s.id)).size === m.sections.length' 'true'
nheads="$(nofence "$fx/template.md" | grep -cE '^#{1,3} ')"
expect "AC-2 template heading count" "$(node "$script" "$fx/template.md" --json)" 'm.sections.length' "$nheads"

expect "AC-3 multi-line bold Status" "$crlf" 'm.header.status' 'P1 SHIPPED — P2 BUILT (except P2.6). Revised across five review rounds; P2.6 was deliberately NOT built.'
expect "AC-3 plain Confidence" "$crlf" 'm.header.confidence' '0.55'
expect "AC-3 absent Depth is null" "$crlf" 'm.header.depth' 'null'
tpl="$(node "$script" "$fx/template.md" --json)"
expect "AC-3 template header" "$tpl" 'Object.values(m.header).join("|")' 'READY TO BUILD — refine passed|2026-11-02|0.88|Full|abc1234|KERN-42'
empty="$(node "$script" "$fx/empty.md" --json)"; code=$?
[ "$code" -eq 0 ] || bad "AC-3 empty spec exit $code"
expect "AC-3 empty spec header all null" "$empty" 'Object.values(m.header).every(v => v === null) && m.sections.length === 0' 'true'
[ "$(grep -o '<dd>—</dd>' "$work/empty.html" | wc -l | tr -d ' ')" = 6 ] || bad "AC-3 empty spec does not show six dashes"

expect "AC-4 freeform AC ids" "$crlf" 'm.acs.map(a => a.id + (a.checked ? "x" : "-")).join(",")' 'AC-1-,AC-2x,AC-17b-,AC-2.1x'
expect "AC-4 bold stripped from AC text" "$crlf" 'm.acs[0].text' 'AC-1 (identity). For every fixture, `TileBoard()` produces'
expect "AC-4 continuation lines attached" "$crlf" 'm.acs[3].extra.join("|")' 'Tricky inputs: zero margin, 2x2 board'
for f in freeform template; do
  want="$(nofence "$fx/$f.md" | grep -cE '^\s*- \[[ xX]\] \**AC-')"
  expect "AC-4 $f AC count matches fence-free grep" "$(node "$script" "$fx/$f.md" --json)" 'm.acs.length' "$want"
done

for f in freeform template; do
  json="$(node "$script" "$fx/$f.md" --json)"
  for tag in VERIFIED ASSUMED OPEN; do
    lower="$(printf '%s' "$tag" | tr '[:upper:]' '[:lower:]')"
    want="$(nofence "$fx/$f.md" | sed 's/`[^`]*`//g' | grep -owE "$tag" | wc -l | tr -d ' ')"
    expect "AC-5 $f $tag total matches grep" "$json" "m.tags.$lower" "$want"
    expect "AC-5 $f $tag per-section sum equals total" "$json" "m.sections.reduce((a, s) => a + s.tags.$lower, 0)" "$want"
  done
done
expect "AC-5 inline-code and lowercase tags not counted" "$tpl" 'm.sections.find(s => s.id === "s-current-state-root-cause").tags' '{"verified":1,"assumed":0,"open":2}'
expect "AC-5 flagged lines link to their section" "$tpl" 'm.flagged.map(f => f.sectionId + ":" + f.tags.join("+")).join(",")' 's-executive-summary:ASSUMED,s-current-state-root-cause:OPEN,s-current-state-root-cause:OPEN,s-open-questions:OPEN,s-open-questions:ASSUMED,s-corrections-log:OPEN'

expect "AC-6 multi-path line keeps both paths" "$tpl" 'm.changes[0].paths.map(p => p.path).join(",")' 'src/export/csv.ts,src/export/index.ts'
expect "AC-6 repo:path split" "$tpl" 'm.changes[1].paths[0]' '{"repo":"api","path":"routes/widgets.py","dir":"routes"}'
expect "AC-6 bold list REMOVED with glob" "$tpl" 'm.changes[2].kind + " " + m.changes[2].paths[0].dir' 'REMOVED src/legacy'
expect "AC-6 brace glob dir" "$tpl" 'm.changes[3].paths[0].dir' 'docs'
expect "criteria-tests table respects pipe in code" "$tpl" 'm.tables.criteriaTests[0].rows[1][1]' '`a|b` pipe in code'
expect "corrections table captured" "$tpl" 'm.tables.corrections[0].rows.length' '2'
expect "refine severities counted" "$tpl" 'm.refine.severity' '{"BLOCKER":0,"HIGH":2,"MEDIUM":1,"LOW":1}'
expect "open questions tagged" "$tpl" 'm.openQuestions.map(q => q.tag).join(",")' 'OPEN,ASSUMED,,'
expect "exceptions table captured" "$tpl" 'm.tables.exceptions[0].rows.length' '2'
expect "list exceptions keep their own line numbers" "$tpl" 'm.tables.exceptions.slice(1).map(t => t.line + ":" + t.rows.length).join(",")' '63:1,64:1'
expect "refine pass line and zero counts are not findings" "$tpl" 'm.refine.findings.map(f => f.line).join(",")' '76,77,78,79'
expect "Design Decisions is not an open-questions section" "$tpl" 'm.openQuestions.some(q => /streaming writer/.test(q.text))' 'false'
expect "AC-6 bold list ADDED keeps only paths before the description" "$tpl" 'm.changes[4].kind + " " + m.changes[4].paths.map(p => p.path).join(",")' 'ADDED src/export/stream.ts'
expect "done-when line" "$tpl" 'm.doneWhen' '`npm test` passes; AC-1..AC-3 each PASS with named test.'

node "$script" "$fx/hostile.md" --summary "$fx/hostile-summary.md" --out "$work/hostile.html" >/dev/null 2>&1 || bad "AC-7 hostile render failed"
check_html "$work/hostile.html" || bad "AC-7 hostile output with sidecar has a live tag, handler, unsafe url or bad id"
for n in 3 4 6 7 10 11 12 14 15 16 17; do
  grep -q "&lt;script&gt;alert($n)" "$work/hostile.html" || bad "AC-7 hostile payload alert($n) not shown escaped"
done
grep -q '&lt;img src=x onerror=alert(13)&gt;' "$work/hostile.html" || bad "AC-7 change description not shown escaped"
grep -q 'id="s-svg-onload-alert-1"' "$work/hostile.html" || bad "AC-7 attribute-breakout heading id not sanitized"
grep -q 'id="s-javascript-alert-1"' "$work/hostile.html" || bad "AC-7 scheme heading id not sanitized"
block() { tr '\n' ' ' < "$1" | grep -oE "<section id=\"$2\".*" | sed 's#</section>.*##'; }
decide="$(block "$work/template.html" sv-decide)"
for want in "Should exports include archived widgets?" "which column order?" "export size limit is" "csv.ts" "export has no rate limit"; do
  case "$decide" in *"$want"*) ;; *) bad "Decide now is missing: $want" ;; esac
done
for unwanted in "download a CSV" "queue is" "UTF-8 with BOM" "semicolon" "Queue state was" "quoted note" "papaparse" "route had no auth" "MEDIUM" "AC-1"; do
  case "$decide" in *"$unwanted"*) bad "Decide now must not contain: $unwanted" ;; esac
done
[ "$(printf '%s' "$decide" | grep -o '<li>' | wc -l | tr -d ' ')" = 6 ] || bad "Decide now should list exactly 6 items"
case "$decide" in *"Skipping e2e"*) ;; *) bad "Decide now is missing the open list exception" ;; esac
for unwanted in "Pass: yes" "0 BLOCKER" "stream adapter" "streaming writer"; do
  case "$decide" in *"$unwanted"*) bad "Decide now must not contain: $unwanted" ;; esac
done
printf '# Q\n\n## Background\nText.\n\n## Open Questions\n1. Should we ship on Friday?\n' > "$work/q.md"
node "$script" "$work/q.md" --out "$work/q.html" >/dev/null 2>&1
qsec="$(tr '\n' ' ' < "$work/q.html" | grep -oE '<details class="sec" id="s-open-questions"[^>]*>')"
case "$qsec" in *' open>') ;; *) bad "section with an untagged open question is not expanded by default" ;; esac
case "$(block "$work/template.html" sv-changes)" in *"wraps <code>createWriteStream</code> for big lists"*) ;; *) bad "AC-6 change description loses its backticked identifier" ;; esac
grep -q 'No explicit action items found.' "$work/empty.html" || bad "Decide now empty state missing"
grep -q 'No AI summary. Run /spec view to have the agent write view-summary.md.' "$work/template.html" || bad "AC-8 MISSING notice absent"
grep -q 'AI summary: MISSING' "$work/template.html" || bad "AC-8 MISSING chip absent"
hsha="$(node "$script" "$fx/hostile.md" --json | jq_node 'm.specSha256.slice(0, 12)')"
brief="$(block "$work/hostile.html" sv-brief)"
case "$brief" in *"<code>$hsha</code>"*"<code>000000000000</code>"*) ;; *) bad "AC-8 STALE warning lacks expected and recorded hashes" ;; esac
case "$brief" in *"<details>"*) ;; *) bad "AC-8 STALE summary is not collapsed" ;; esac
case "$brief" in *"generated by &lt;script&gt;alert(10)&lt;/script&gt; on 2026-12-03"*) ;; *) bad "AC-8 sidecar provenance not shown escaped" ;; esac

side="$work/side"; mkdir -p "$side"
cp "$fx/template.md" "$side/spec.md"
sha="$(node "$script" "$side/spec.md" --json | jq_node 'm.specSha256')"
expect "AC-8 missing sidecar is no summary" "$(node "$script" "$side/spec.md" --json)" 'm.summary' '{"present":false,"stale":false,"recordedSha256":null,"generatedBy":null,"generated":null,"markdown":""}'
printf '\nspec-sha256: %s\n# Plain words\nIt exports CSV.\n' "$sha" > "$side/view-summary.md"
expect "AC-8 matching hash is fresh" "$(node "$script" "$side/spec.md" --json)" '[m.summary.present, m.summary.stale, m.summary.markdown].join("|")' 'true|false|# Plain words
It exports CSV.'
node "$script" "$side/spec.md" >/dev/null 2>&1
grep -q 'AI summary' "$side/spec.html" || bad "AC-8 fresh summary not rendered"
grep -q 'STALE' "$side/spec.html" && bad "AC-8 fresh summary shows STALE"
grep -q 'AI summary: IN SYNC' "$side/spec.html" || bad "AC-8 in-sync chip missing"
grep -q 'Written by an AI for this exact version of spec.md. Not checked for accuracy' "$side/spec.html" || bad "AC-8 trust wording missing"
printf 'spec-sha256: %s\nOther spec.\n' "$(printf '%064d' 0)" > "$side/view-summary.md"
expect "AC-8 mismatched hash is stale" "$(node "$script" "$side/spec.md" --json)" 'm.summary.stale' 'true'
printf 'No hash line here.\n' > "$side/view-summary.md"
expect "AC-8 missing hash line is stale" "$(node "$script" "$side/spec.md" --json)" 'm.summary.stale' 'true'
node "$script" "$side/spec.md" >/dev/null 2>&1
grep -q 'STALE' "$side/spec.html" || bad "AC-8 stale summary has no STALE banner"

for variant in with without; do
  [ "$variant" = without ] && rm -f "$side/view-summary.md"
  node "$script" "$side/spec.md" --out "$work/a.html" >/dev/null 2>&1
  node "$script" "$side/spec.md" --out "$work/b.html" >/dev/null 2>&1
  cmp -s "$work/a.html" "$work/b.html" || bad "AC-9 two runs $variant sidecar differ"
done

big="$work/big.md"
node -e '
  const out = ["# Big", "**Status:** SPEC", ""];
  const cols = Array.from({ length: 300 }, (_, i) => "c" + i);
  out.push("## Wide", "| " + cols.join(" | ") + " |", "|" + cols.map(() => "---").join("|") + "|", "| " + cols.join(" | ") + " |", "");
  out.push("## Fence", "```");
  for (let i = 0; i < 2000; i += 1) out.push("## not a heading " + i);
  out.push("```");
  for (let s = 0; out.length < 5000; s += 1) {
    out.push("## Section " + s, "- [ ] AC-" + s + " VERIFIED thing `x` **bold**", "ADDED: `src/f" + s + ".ts` — file");
    for (let k = 0; k < 20; k += 1) out.push("Line " + k + " with ASSUMED and [l](https://e.org) text.");
  }
  require("fs").writeFileSync(process.argv[1], out.slice(0, 5000).join("\n") + "\n");
' "$big"
start="$(node -e 'process.stdout.write(String(Date.now()))')"
node "$script" "$big" --out "$work/big.html" >/dev/null 2>&1 || bad "AC-10 5k-line render failed"
ms=$(( $(node -e 'process.stdout.write(String(Date.now()))') - start ))
[ "$ms" -lt 2000 ] || bad "AC-10 5k-line render took ${ms}ms"
[ "$(wc -l < "$big" | tr -d ' ')" = 5000 ] || bad "AC-10 generated spec is not 5000 lines"

safe="$work/safe"; mkdir -p "$safe"
cp "$fx/template.md" "$safe/spec.md"
printf 'victim\n' > "$work/victim.txt"
ln -s "$work/victim.txt" "$safe/spec.html"
node "$script" "$safe/spec.md" >/dev/null 2>&1; code=$?
[ "$code" -eq 2 ] || bad "symlinked spec.html should exit 2, got $code"
[ "$(cat "$work/victim.txt")" = victim ] || bad "symlinked spec.html target was overwritten"
cp "$fx/template.md" "$work/self.md"
node "$script" "$work/self.md" --out "$work/self.md" >/dev/null 2>&1; code=$?
[ "$code" -eq 2 ] || bad "--out equal to the spec should exit 2, got $code"
cmp -s "$work/self.md" "$fx/template.md" || bad "--out equal to the spec overwrote the spec"
node "$script" "$fx/template.md" --out "$work/atomic.html" >/dev/null 2>&1
[ -z "$(find "$work" -maxdepth 1 -name '.*spec-view*' -print)" ] || bad "temp output file left behind"

rm -f "$safe/spec.html"
printf 'TOP-SECRET-TOKEN\n' > "$work/secret.txt"
ln -s "$work/secret.txt" "$safe/view-summary.md"
expect "symlinked implicit sidecar is ignored" "$(node "$script" "$safe/spec.md" --json 2>/dev/null)" 'm.summary.present' 'false'
node "$script" "$safe/spec.md" >/dev/null 2>&1
grep -q 'TOP-SECRET-TOKEN' "$safe/spec.html" && bad "symlinked implicit sidecar content leaked into the page"
expect "explicit --summary may be a symlink" "$(node "$script" "$safe/spec.md" --summary "$safe/view-summary.md" --json)" 'm.summary.present' 'true'

node -e '
  const html = require("fs").readFileSync(process.argv[1], "utf8");
  const code = /<script>([\s\S]*?)<\/script>/.exec(html)[1];
  const el = { hidden: true, setAttribute() {}, dataset: {} };
  const document = { querySelectorAll: () => [el], getElementById: () => null, addEventListener() {}, querySelector: () => null };
  const window = { addEventListener() {} };
  const location = { hash: "#%E0%A4%A" };
  try { new Function("document", "window", "location", code)(document, window, location); }
  catch (e) { console.log(String(e)); process.exit(1); }
' "$work/template.html" || bad "page script throws on a malformed URL hash"

SV="$script" node -e 'import(process.env.SV).then((m) => { if (typeof m.readSummary !== "function") process.exit(1); })' </dev/null >/dev/null 2>&1 \
  || bad "importing spec-view.mjs runs the CLI instead of exposing readSummary"
expect "code span closes only on an equal-length run" "$(printf '# T\n\nx ``a OPEN `````b\n' > "$work/ticks.md"; node "$script" "$work/ticks.md" --json)" 'm.tags.open' '1'

[ "$fail" -eq 0 ] && echo "PASS test-spec-view"
exit "$fail"
