import { createHash } from 'node:crypto';
import { escapeHtml as esc } from './spec-view-md.mjs';
import { auditBlock, briefBlock, buildIndex, changesBlock, criteriaBlock, decideBlock, explorerBlock, inline,
  mapBlock, tagPills } from './spec-view-blocks.mjs';

export const SPEC_VIEW_VERSION = '1';

const CSS = `
:root{--bg:#fbfaf8;--fg:#1f2328;--muted:#5d6570;--card:#ffffff;--border:#d9dde3;--accent:#1d5fbf;--code:#f0f1f3;
--v:#17663a;--v-bg:#dcf2e3;--a:#7a4a00;--a-bg:#fcebc7;--o:#a4161a;--o-bg:#fbe0df;--warn-bg:#fff3cd;--warn:#664d03;
--bar-h:0px;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--bg:#15171a;--fg:#e6e8eb;--muted:#a3abb5;--card:#1d2024;--border:#353a41;--accent:#7cb1ff;
--code:#262a30;--v:#8fe0aa;--v-bg:#173823;--a:#ffd27a;--a-bg:#3d2c06;--o:#ffaaa6;--o-bg:#4a1416;--warn-bg:#3d2f00;--warn:#ffe08a;color-scheme:dark}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;overflow-wrap:anywhere}
a{color:var(--accent)}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:3px}
code,pre{font:0.88em/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--code);border-radius:4px}
code{padding:.05em .3em}
pre{padding:.75em;overflow-x:auto;max-width:100%}
pre code{background:none;padding:0}
main,.bar-in,footer{max-width:1100px;margin:0 auto;padding:0 16px}
h1,h2,h3{line-height:1.3}
.muted,.hint{color:var(--muted)}
.hint{margin-top:-.4em;font-size:.92em}
.bar{background:var(--bg);border-bottom:1px solid var(--border);z-index:10}
.bar-in{padding-top:.6em;padding-bottom:.6em}
.bar-title{display:flex;flex-wrap:wrap;gap:.2em .6em;align-items:baseline}
.bar-title strong{font-size:1.15em}
.bar-meta{display:flex;flex-wrap:wrap;gap:.3em .9em;align-items:center;font-size:.9em;margin-top:.3em}
.meta-status{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-width:46em}
.jumps{display:flex;flex-wrap:wrap;gap:.2em 1em;margin-top:.35em;font-size:.92em}
@media (min-width:760px){.bar{position:sticky;top:0}:root{--bar-h:10rem}.meta-status{-webkit-line-clamp:1}}
[id]{scroll-margin-top:calc(var(--bar-h) + 8px)}
.pill,.chip,.tag,.kind,.kind-badge,.sev,.state,.ac-id,.count{display:inline-block;border-radius:999px;padding:0 .55em;font-size:.78em;font-weight:600;line-height:1.7;white-space:nowrap;border:1px solid transparent}
.pill-v,.tag-v{background:var(--v-bg);color:var(--v)}
.pill-a,.tag-a{background:var(--a-bg);color:var(--a)}
.pill-o,.tag-o{background:var(--o-bg);color:var(--o)}
.tag{font-size:.72em;padding:0 .4em;border-radius:4px}
.chip{border-color:var(--border)}
.chip-sync{background:var(--v-bg);color:var(--v)}
.chip-stale{background:var(--warn-bg);color:var(--warn)}
.chip-missing{color:var(--muted)}
.facts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:.15em 1em;margin:1.2em 0;font-size:.95em}
.facts dt{color:var(--muted)}
.facts dd{margin:0}
.block{margin:2.2em 0;padding-top:.2em}
.block>h2{border-bottom:2px solid var(--border);padding-bottom:.2em}
.count{background:var(--code);font-size:.6em;vertical-align:middle}
.neutral,.notice{color:var(--muted);font-style:italic}
.notice{background:var(--card);border:1px dashed var(--border);padding:.6em .9em;border-radius:6px;font-style:normal}
.warn{background:var(--warn-bg);color:var(--warn);border-left:4px solid currentColor;padding:.7em 1em;border-radius:4px;margin-bottom:.8em}
.trust{font-size:.92em;color:var(--muted);border-left:3px solid var(--border);padding-left:.7em}
.brief{background:var(--card);border:1px solid var(--border);border-radius:8px;padding:.2em 1.1em}
ol.decide{padding-left:1.4em}
ol.decide li{margin:.7em 0;padding:.5em .7em;background:var(--card);border:1px solid var(--border);border-radius:6px}
.kind{background:var(--code);color:var(--fg);margin-right:.3em}
.k-q{background:var(--o-bg);color:var(--o)}
.k-f{background:var(--a-bg);color:var(--a)}
.cell{display:inline-block;margin-right:.8em}
.cell-h{color:var(--muted);font-size:.9em}
.src{font-size:.82em;color:var(--muted);white-space:normal}
.src:hover{color:var(--accent)}
.tools{display:flex;flex-wrap:wrap;gap:.4em;align-items:center;margin:.6em 0}
button{font:inherit;font-size:.88em;padding:.25em .8em;border-radius:6px;border:1px solid var(--border);background:var(--card);color:var(--fg);cursor:pointer}
button[aria-pressed="true"]{background:var(--accent);color:var(--bg);border-color:var(--accent)}
.table-wrap{overflow-x:auto;max-width:100%;margin:.8em 0}
table{border-collapse:collapse;font-size:.92em}
th,td{border:1px solid var(--border);padding:.3em .55em;text-align:left;vertical-align:top}
th{background:var(--code)}
table.map{width:100%}
.map{overflow-wrap:normal}
.map td.n{text-align:right;font-variant-numeric:tabular-nums;width:2.6em}
.map .sec-name{min-width:12em}
.map .hit-a{background:var(--a-bg);color:var(--a);font-weight:600}
.map .hit-o{background:var(--o-bg);color:var(--o);font-weight:600}
.map tr.child .sec-name{padding-left:1.6em;font-size:.95em}
.map tr.lvl-1 .sec-name,.map tr.lvl-2 .sec-name{font-weight:600}
.map .size{width:8em;min-width:5em;position:relative}
.map .size-bar{display:block;height:.45em;background:var(--accent);opacity:.55;border-radius:3px;border:0}
.size-n{font-size:.85em;color:var(--muted)}
.fold{font-size:.72em;padding:0 .5em;margin-left:.4em}
.progress{height:.7em;background:var(--code);border-radius:999px;overflow:hidden;max-width:32em}
.progress span{display:block;height:100%;background:var(--v)}
.progress-label{margin-bottom:.3em;font-weight:600}
ol.acs{list-style:none;padding:0}
.ac{background:var(--card);border:1px solid var(--border);border-radius:6px;padding:.5em .8em;margin:.5em 0}
.ac-head{display:flex;flex-wrap:wrap;gap:.3em .6em;align-items:center}
.ac-id{background:var(--code);color:var(--fg);font-family:ui-monospace,Menlo,monospace}
.state{border-color:var(--border);color:var(--muted)}
.state-done{background:var(--v-bg);color:var(--v)}
.extra{font-size:.86em;color:var(--muted);margin:.3em 0 0;padding-left:1.2em}
.kind-badge{font-size:.7em}
.kb-added{background:var(--v-bg);color:var(--v)}
.kb-modified{background:var(--a-bg);color:var(--a)}
.kb-removed{background:var(--o-bg);color:var(--o)}
.repo h3{margin-bottom:.3em}
details.dir{border:1px solid var(--border);border-radius:6px;margin:.4em 0;padding:.3em .7em;background:var(--card)}
ul.paths{padding-left:1.1em}
ul.paths li{margin:.3em 0}
summary{cursor:pointer}
summary h2,summary h3{display:inline;margin:0}
.explorer{display:block}
.rail-wide{display:none}
.rail-narrow{border:1px solid var(--border);border-radius:6px;padding:.4em .8em;margin:.8em 0;background:var(--card)}
.rail-list,.rail-list ul{list-style:none;padding-left:0;margin:.3em 0}
.rail-list ul{padding-left:.9em}
.rail-list a{display:block;text-decoration:none;color:var(--fg);padding:.12em .3em;border-radius:4px;font-size:.88em;line-height:1.35}
.rail-list li.r3 a{color:var(--muted);font-size:.84em}
.rail-list a[aria-current="true"]{background:var(--code);color:var(--accent)}
.r-meta{color:var(--muted);font-size:.8em;white-space:nowrap}
.r-meta .pill{font-size:.85em;padding:0 .35em}
@media (max-width:599px){.map{font-size:.85em}.map .size{width:auto;min-width:3em}.map .size-bar{display:none}.map .sec-name{min-width:8.5em}}
@media (min-width:1000px){.explorer{display:grid;grid-template-columns:270px minmax(0,1fr);gap:28px}
.rail-wide{display:block;position:sticky;top:calc(var(--bar-h) + 8px);max-height:calc(100vh - var(--bar-h) - 24px);overflow:auto;padding-right:6px}
.rail-narrow{display:none}}
.content{min-width:0}
details.sec{border-top:1px solid var(--border);padding:.5em 0}
details.sec>summary{padding:.3em 0}
.sec-title{font-size:1.25em}
.sec-meta{font-size:.8em;color:var(--muted);margin-left:.4em}
.sec-body{padding:0 0 .6em .2em}
section.sub{margin-top:1.2em}
.preamble{background:var(--card);border:1px solid var(--border);border-radius:8px;padding:.2em 1em;margin-bottom:1em}
blockquote{margin:.6em 0;padding:.1em 1em;border-left:4px solid var(--border);color:var(--muted)}
.sev{background:var(--code);color:var(--fg)}
.sev-blocker,.sev-high{background:var(--o-bg);color:var(--o)}
.sev-medium{background:var(--a-bg);color:var(--a)}
ul.findings li{margin:.4em 0}
footer{color:var(--muted);font-size:.85em;border-top:1px solid var(--border);padding-top:1em;padding-bottom:3em;margin-top:3em}
footer code{word-break:break-all}
img{max-width:100%}
[hidden]{display:none!important}
`;

const SCRIPT = `(() => {
  const all = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  all('[data-js]').forEach((el) => { el.hidden = false; });
  const openTo = (id) => {
    const el = id && document.getElementById(id);
    for (let d = el; d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true;
    return el;
  };
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const fromHash = () => { const el = openTo(decode(location.hash.slice(1))); if (el) el.scrollIntoView(); };
  window.addEventListener('hashchange', fromHash);
  fromHash();
  const press = (btn) => all('button', btn.parentElement).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (link) openTo(decode(link.getAttribute('href').slice(1)));
    const btn = event.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'expand' || act === 'collapse') all('#sv-spec details.sec').forEach((d) => { d.open = act === 'expand'; });
    if (act === 'ac-filter') {
      press(btn);
      all('#sv-criteria .ac-group').forEach((g) => { g.hidden = btn.dataset.v !== 'all' && g.dataset.checked !== btn.dataset.v; });
    }
    if (act === 'fold') {
      const open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      all('#sv-map tbody tr').filter((r) => r.dataset.parent === btn.dataset.g).forEach((r) => { r.hidden = open; });
    }
    if (act === 'sort') {
      press(btn);
      const body = document.querySelector('#sv-map tbody');
      const key = btn.dataset.key;
      const rows = all('tr', body);
      rows.forEach((r) => { r.hidden = false; });
      all('#sv-map .fold').forEach((f) => { f.setAttribute('aria-expanded', 'true'); f.hidden = key !== 'order'; });
      rows.sort((a, b) => key === 'order' ? a.dataset.order - b.dataset.order
        : (b.dataset[key] - a.dataset[key]) || (a.dataset.order - b.dataset.order));
      rows.forEach((r) => body.appendChild(r));
    }
  });
  if ('IntersectionObserver' in window) {
    const links = all('.rail-wide a[data-rail]');
    const observer = new IntersectionObserver((entries) => {
      const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (!hit) return;
      links.forEach((a) => a.setAttribute('aria-current', String(a.dataset.rail === hit.target.id)));
    }, { rootMargin: '-15% 0px -70% 0px' });
    all('#sv-spec details.sec, #sv-spec section.sub').forEach((el) => observer.observe(el));
  }
})();`;

const SCRIPT_HASH = createHash('sha256').update(SCRIPT).digest('base64');
export const CSP = `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'sha256-${SCRIPT_HASH}'`;

const dash = (v) => (v === null || v === undefined || v === '' ? '—' : v);

function summaryChip(summary) {
  if (!summary.present) return '<span class="chip chip-missing">AI summary: MISSING</span>';
  return summary.stale
    ? '<span class="chip chip-stale">AI summary: STALE</span>'
    : '<span class="chip chip-sync">AI summary: IN SYNC</span>';
}

function identityBar(model) {
  const h = model.header;
  const title = model.title ?? model.source;
  return `<header class="bar"><div class="bar-in">
<div class="bar-title"><strong>${inline(title)}</strong> <span class="muted">${esc(model.source)}</span></div>
<div class="bar-meta"><span class="meta-status" title="${esc(dash(h.status))}">Status: ${esc(dash(h.status))}</span>
<span>Confidence: ${esc(dash(h.confidence))}</span>
<span>${model.lineCount} lines · ${model.sections.length} sections</span>
<span>${tagPills(model.tags)}</span>
${summaryChip(model.summary)}</div>
<nav class="jumps" aria-label="Page sections"><a href="#sv-decide">Decide now</a><a href="#sv-map">Map</a><a href="#sv-criteria">Criteria</a><a href="#sv-changes">Changes</a><a href="#sv-spec">Full spec</a></nav>
</div></header>`;
}

function facts(model) {
  const h = model.header;
  const rows = [['Status', h.status], ['Date', h.date], ['Confidence', h.confidence], ['Depth', h.depth],
    ['Verified at', h.verifiedAt], ['Issue', h.issue]];
  return `<dl class="facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v ? inline(v) : '—'}</dd>`).join('')}</dl>`;
}

function footer(model) {
  const recorded = model.summary.present
    ? `<br>AI summary recorded hash: <code>${esc(model.summary.recordedSha256 ?? 'none')}</code>` : '';
  return `<footer>Generated by spec-view v${SPEC_VIEW_VERSION} from ${esc(model.source)}.<br>
spec sha256: <code>${esc(model.specSha256)}</code>${recorded}<br>
Read-only view; spec.md is authoritative.</footer>`;
}

/** @param {import('./spec-view-parse.mjs').SpecModel & {source: string, specSha256: string,
 *   summary: {present: boolean, stale: boolean, recordedSha256: string|null, generatedBy: string|null,
 *   generated: string|null, markdown: string}}} model */
export function render(model) {
  const index = buildIndex(model);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="spec-view v${SPEC_VIEW_VERSION}">
<title>${esc(model.title ?? model.source)}</title>
<style>${CSS}</style>
</head>
<body>
${identityBar(model)}
<main>
${facts(model)}
${decideBlock(model, index)}
${briefBlock(model)}
${mapBlock(model, index)}
${criteriaBlock(model, index)}
${changesBlock(model, index)}
${explorerBlock(model, index)}
${auditBlock(model, index)}
</main>
${footer(model)}
<script>${SCRIPT}</script>
</body>
</html>
`;
}
