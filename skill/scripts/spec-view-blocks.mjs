import { escapeHtml, renderInline, renderMarkdown, splitTableRow } from './spec-view-md.mjs';

const esc = escapeHtml;
const RESOLVED = /\b(decided|answered|resolved|closed|done|fixed)\b|✓|~~/i;
const AUDIT_SECTION = /corrections|refine/i;
const DECIDE_SEVERITY = new Set(['BLOCKER', 'HIGH']);

export function badgeTags(html) {
  let inCode = 0;
  return html.split(/(<[^>]*>)/).map((part) => {
    if (part.startsWith('<')) {
      if (/^<(code|pre)[\s>]/i.test(part)) inCode += 1;
      else if (/^<\/(code|pre)>/i.test(part)) inCode = Math.max(0, inCode - 1);
      return part;
    }
    if (inCode) return part;
    return part.replace(/\b(VERIFIED|ASSUMED|OPEN)\b/g, (w) => `<span class="tag tag-${w[0].toLowerCase()}">${w}</span>`);
  }).join('');
}

export const md = (text) => badgeTags(renderMarkdown(text));
export const inline = (text) => badgeTags(renderInline(text));
export const isResolved = (text) => RESOLVED.test(text);

export function lineText(raw) {
  let t = raw.replace(/^>\s?/, '').replace(/^#{1,6}\s+/, '').replace(/^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?/, '');
  if (t.startsWith('|')) t = splitTableRow(t).filter((c) => c !== '').join(' · ');
  if ((t.match(/\*\*/g) ?? []).length % 2 === 1) t = t.replace(/\*\*/g, '');
  return t;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function tagPills(t, { compact = false, hideZero = false } = {}) {
  return [['v', 'VERIFIED', t.verified], ['a', 'ASSUMED', t.assumed], ['o', 'OPEN', t.open]]
    .filter(([, , n]) => !hideZero || n > 0)
    .map(([k, word, n]) => `<span class="pill pill-${k}" title="${word}">${compact ? word[0] : word} ${n}</span>`)
    .join(' ');
}

export function questionIsOpen(q) {
  const plain = q.text.replace(/[*_`]/g, '').trim();
  const lead = plain.replace(/^[\w.-]{1,8}\s*[·:.)-]\s*/, '');
  if (/^(decided|none)\b/i.test(plain) || /^(decided|none)\b/i.test(lead)) return false;
  return q.tag === 'OPEN' || (q.tag === null && !isResolved(q.text));
}

export function buildIndex(model) {
  const byId = new Map(model.sections.map((s) => [s.id, s]));
  const count = (items, key = (x) => x.sectionId) => {
    const m = new Map();
    for (const it of items) m.set(key(it), (m.get(key(it)) ?? 0) + 1);
    return m;
  };
  const unresolved = model.refine.findings.filter((f) => DECIDE_SEVERITY.has(f.severity) && !isResolved(f.text));
  const corrections = new Map();
  for (const t of model.tables.corrections) corrections.set(t.sectionId, (corrections.get(t.sectionId) ?? 0) + t.rows.length);
  const groups = [];
  for (const s of model.sections) {
    if (s.level <= 2 || groups.length === 0) groups.push({ head: s, children: [] });
    else groups[groups.length - 1].children.push(s);
  }
  const attention = new Set([
    ...model.flagged.filter((f) => f.tags.includes('OPEN')).map((f) => f.sectionId),
    ...unresolved.map((f) => f.sectionId),
    ...model.tables.exceptions.map((t) => t.sectionId),
    ...model.acs.filter((a) => !a.checked).map((a) => a.sectionId),
    ...model.openQuestions.filter(questionIsOpen).map((q) => q.sectionId),
  ]);
  return {
    byId,
    groups,
    unresolved,
    attention,
    acs: count(model.acs),
    findings: count(model.refine.findings),
    corrections,
  };
}

export function sourceLink(index, sectionId, line) {
  const s = sectionId ? index.byId.get(sectionId) : null;
  const label = s ? s.text : 'Preamble';
  const href = s ? `#${esc(s.id)}` : '#sv-preamble';
  return `<a class="src" href="${href}">§ ${esc(label)} · line ${line}</a>`;
}

export function decideItems(model, index) {
  const items = [];
  const inAudit = (sectionId) => {
    for (let s = index.byId.get(sectionId); s; s = s.parentId ? index.byId.get(s.parentId) : null) {
      if (AUDIT_SECTION.test(s.text)) return true;
    }
    return false;
  };
  for (const q of model.openQuestions) {
    if (!questionIsOpen(q)) continue;
    items.push({ kind: 'Open question', cls: 'k-q', html: inline(q.text), sectionId: q.sectionId, line: q.line });
  }
  const inQuestion = (line) => model.openQuestions.some((q) => line >= q.line && line <= q.endLine);
  for (const f of model.flagged) {
    if (!f.tags.includes('OPEN') || inQuestion(f.line) || f.text.startsWith('>') || inAudit(f.sectionId)) continue;
    items.push({ kind: 'OPEN claim', cls: 'k-o', html: inline(lineText(f.text)), sectionId: f.sectionId, line: f.line });
  }
  for (const f of index.unresolved) {
    items.push({ kind: `Review finding · ${f.severity}`, cls: 'k-f', html: inline(lineText(f.text)), sectionId: f.sectionId, line: f.line });
  }
  for (const t of model.tables.exceptions) {
    const single = t.headers.length === 1 && t.headers[0] === 'Exception';
    const statusCols = single ? [0] : t.headers.map((h, k) => (/status|revisit|confirmed/i.test(h) ? k : -1)).filter((k) => k >= 0);
    t.rows.forEach((row, r) => {
      if (statusCols.some((k) => isResolved(row[k] ?? ''))) return;
      const html = single ? inline(row[0] ?? '') : row.map((cell, k) =>
        `<span class="cell"><span class="cell-h">${esc(t.headers[k] ?? '')}:</span> ${inline(cell)}</span>`).join(' ');
      items.push({ kind: 'Exception', cls: 'k-e', html, sectionId: t.sectionId, line: t.line + (single ? 0 : 2 + r) });
    });
  }
  return items.sort((a, b) => a.line - b.line);
}

export function decideBlock(model, index) {
  const items = decideItems(model, index);
  const body = items.length === 0
    ? '<p class="neutral">No explicit action items found.</p>'
    : `<ol class="decide">\n${items.map((it) => `<li><span class="kind ${it.cls}">${esc(it.kind)}</span> <span class="decide-text">${it.html}</span> ${sourceLink(index, it.sectionId, it.line)}</li>`).join('\n')}\n</ol>`;
  return `<section id="sv-decide" class="block"><h2>Decide now <span class="count">${items.length}</span></h2>
<p class="hint">Open questions, OPEN claims, unresolved BLOCKER/HIGH review findings and exceptions, in document order.</p>
${body}</section>`;
}

export function briefBlock(model) {
  const s = model.summary;
  if (!s.present) {
    return '<section id="sv-brief" class="block"><p class="notice">No AI summary. Run /spec view to have the agent write view-summary.md.</p></section>';
  }
  const prov = [s.generatedBy && `generated by ${esc(s.generatedBy)}`, s.generated && `on ${esc(s.generated)}`].filter(Boolean).join(' ');
  const content = `${prov ? `<p class="muted provenance">Summary ${prov}.</p>` : ''}<div class="brief">${md(s.markdown)}</div>`;
  if (!s.stale) {
    return `<section id="sv-brief" class="block brief-sync"><h2>AI summary — not the spec</h2>
<p class="trust">Written by an AI for this exact version of spec.md. Not checked for accuracy — spec.md is authoritative.</p>
${content}</section>`;
  }
  const recorded = s.recordedSha256 ? s.recordedSha256.slice(0, 12) : 'none';
  return `<section id="sv-brief" class="block"><h2>AI summary — not the spec</h2>
<div class="warn" role="note"><strong>STALE:</strong> this summary was written for a different version of the spec.
Expected hash <code>${esc(model.specSha256.slice(0, 12))}</code>, recorded <code>${esc(recorded)}</code>. Trust the spec, not this text.</div>
<details><summary>Show the stale summary anyway</summary>\n${content}</details></section>`;
}

export function mapBlock(model, index) {
  if (model.sections.length === 0) {
    return '<section id="sv-map" class="block"><h2>Spec map</h2><p class="neutral">No headings found.</p></section>';
  }
  const max = Math.max(...model.sections.map((s) => s.lineCount), 1);
  let order = 0;
  const rows = index.groups.flatMap((g) => [g.head, ...g.children].map((s) => {
    order += 1;
    const child = s !== g.head;
    const fold = !child && g.children.length
      ? ` <button type="button" class="fold" data-act="fold" data-g="${esc(g.head.id)}" aria-expanded="true" hidden data-js>${g.children.length} sub</button>`
      : '';
    const width = Math.max(2, Math.round((s.lineCount / max) * 100));
    const cf = (index.corrections.get(s.id) ?? 0) + (index.findings.get(s.id) ?? 0);
    const num = (n, k) => `<td class="n${n ? ` hit-${k}` : ''}">${n}</td>`;
    return `<tr class="lvl-${s.level}${child ? ' child' : ''}" data-order="${order}" data-lines="${s.lineCount}" data-risk="${s.tags.assumed + s.tags.open}"${child ? ` data-parent="${esc(g.head.id)}"` : ''}>
<td class="sec-name"><a href="#${esc(s.id)}">${esc(s.text)}</a>${fold}</td><td class="size"><span class="size-bar" style="width:${width}%"></span><span class="size-n">${s.lineCount}</span></td>${num(s.tags.verified, 'v')}${num(s.tags.assumed, 'a')}${num(s.tags.open, 'o')}${num(index.acs.get(s.id) ?? 0, 'ac')}${num(cf, 'f')}</tr>`;
  })).join('\n');
  return `<section id="sv-map" class="block"><h2>Spec map</h2>
<p class="hint">Every heading in document order. Size is in lines. V / A / O = VERIFIED / ASSUMED / OPEN claim tags.</p>
<div class="tools" hidden data-js><span>Sort:</span> <button type="button" data-act="sort" data-key="order" aria-pressed="true">Document order</button> <button type="button" data-act="sort" data-key="lines" aria-pressed="false">Largest</button> <button type="button" data-act="sort" data-key="risk" aria-pressed="false">Most ASSUMED+OPEN</button></div>
<div class="table-wrap"><table class="map"><thead><tr><th>Section</th><th>Lines</th><th title="VERIFIED">V</th><th title="ASSUMED">A</th><th title="OPEN">O</th><th>ACs</th><th title="Corrections and review findings">Corr./find.</th></tr></thead>
<tbody>
${rows}
</tbody></table></div></section>`;
}

function acItem(index, a) {
  let text = a.text.startsWith(a.id) ? a.text.slice(a.id.length) : a.text;
  text = text.replace(/^\s*[.:—-]?\s*/, '');
  const extra = a.extra.length ? `<ul class="extra">${a.extra.map((e) => `<li>${inline(e)}</li>`).join('')}</ul>` : '';
  const state = a.checked ? '<span class="state state-done">checked</span>' : '<span class="state">unchecked</span>';
  return `<li class="ac"><div class="ac-head"><span class="ac-id">${esc(a.id)}</span> ${state} ${sourceLink(index, a.sectionId, a.line)}</div><div class="ac-text">${inline(text)}</div>${extra}</li>`;
}

export function criteriaBlock(model, index) {
  const total = model.acs.length;
  if (total === 0) {
    return '<section id="sv-criteria" class="block"><h2>Acceptance criteria</h2><p class="neutral">No acceptance-criteria checklist lines (<code>- [ ] AC-…</code>) found.</p></section>';
  }
  const done = model.acs.filter((a) => a.checked);
  const open = model.acs.filter((a) => !a.checked);
  const pct = Math.round((done.length / total) * 100);
  const group = (list, value, title) => list.length === 0 ? '' : `<div class="ac-group" data-checked="${value}"><h3>${title} (${list.length})</h3><ol class="acs">\n${list.map((a) => acItem(index, a)).join('\n')}\n</ol></div>`;
  return `<section id="sv-criteria" class="block"><h2>Acceptance criteria</h2>
<p class="progress-label">${done.length} of ${total} checked</p>
<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done.length}" aria-label="${done.length} of ${total} checked"><span style="width:${pct}%"></span></div>
<div class="tools" hidden data-js><span>Show:</span> <button type="button" data-act="ac-filter" data-v="all" aria-pressed="true">All</button> <button type="button" data-act="ac-filter" data-v="0" aria-pressed="false">Unchecked</button> <button type="button" data-act="ac-filter" data-v="1" aria-pressed="false">Checked</button></div>
${group(open, '0', 'Unchecked')}
${group(done, '1', 'Checked')}</section>`;
}

const KINDS = ['ADDED', 'MODIFIED', 'REMOVED'];
const kindBadge = (k) => `<span class="kind-badge kb-${k.toLowerCase()}">${k}</span>`;
const kindCounts = (entries) => KINDS.map((k) => [k, entries.filter((e) => e.kind === k).length])
  .filter(([, n]) => n > 0).map(([k, n]) => `${kindBadge(k)} ${n}`).join(' ');

export function changesBlock(model, index) {
  if (model.changes.length === 0) {
    return '<section id="sv-changes" class="block"><h2>Change footprint</h2><p class="neutral">No ADDED/MODIFIED/REMOVED lines in this spec.</p></section>';
  }
  const repos = new Map();
  for (const c of model.changes) {
    const sep = c.text.search(/\s[—–]\s/);
    const desc = (sep >= 0 ? c.text.slice(sep) : c.text.replace(/^.*`/, '')).replace(/^\s*[—–:-]\s*/, '').trim();
    const paths = c.paths.length ? c.paths : [{ repo: null, path: '', dir: '(no path given)' }];
    for (const p of paths) {
      const repo = p.repo ?? '(this repo)';
      if (!repos.has(repo)) repos.set(repo, new Map());
      const dirs = repos.get(repo);
      if (!dirs.has(p.dir)) dirs.set(p.dir, []);
      dirs.get(p.dir).push({ kind: c.kind, path: p.path, desc: c.paths.length ? desc : c.text, sectionId: c.sectionId, line: c.line });
    }
  }
  const all = [...repos.values()].flatMap((d) => [...d.values()].flat());
  const html = [...repos].map(([repo, dirs]) => {
    const entries = [...dirs.values()].flat();
    const dirHtml = [...dirs].map(([dir, list]) => `<details class="dir"><summary><code>${esc(dir)}</code> <span class="muted">${plural(list.length, 'path')}</span> ${kindCounts(list)}</summary>
<ul class="paths">${list.map((e) => `<li>${kindBadge(e.kind)} ${e.path ? `<code>${esc(e.path)}</code>` : ''} <span class="desc">${inline(e.desc)}</span> ${sourceLink(index, e.sectionId, e.line)}</li>`).join('\n')}</ul></details>`).join('\n');
    return `<div class="repo"><h3>${esc(repo)} <span class="muted">${plural(entries.length, 'path')} in ${plural(dirs.size, 'directory').replace('directorys', 'directories')}</span></h3>\n${dirHtml}</div>`;
  }).join('\n');
  return `<section id="sv-changes" class="block"><h2>Change footprint</h2>
<p class="totals">${kindCounts(all)}</p>
${html}</section>`;
}

function railList(model, index) {
  return index.groups.map((g) => {
    const item = (s) => `<li class="r${s.level}"><a href="#${esc(s.id)}" data-rail="${esc(s.id)}"><span class="r-text">${esc(s.text)}</span> <span class="r-meta">${s.lineCount} ln ${tagPills(s.tags, { compact: true, hideZero: true })}</span></a></li>`;
    const kids = g.children.length ? `<ul>${g.children.map(item).join('')}</ul>` : '';
    return item(g.head).replace(/<\/li>$/, `${kids}</li>`);
  }).join('\n');
}

export function explorerBlock(model, index) {
  const rail = `<ul class="rail-list">\n${railList(model, index)}\n</ul>`;
  const preamble = model.preamble.trim() ? `<div id="sv-preamble" class="preamble">${md(model.preamble)}</div>` : '';
  const sec = (s, tag) => `<section id="${esc(s.id)}" class="sub"><${tag}>${inline(s.text)}</${tag}>\n${md(s.markdown)}</section>`;
  const groups = index.groups.map((g, k) => {
    const ids = [g.head, ...g.children].map((s) => s.id);
    const open = k === 0 && g.head.level === 1 || ids.some((id) => index.attention.has(id));
    const lines = [g.head, ...g.children].reduce((n, s) => n + s.lineCount, 0);
    const tags = { verified: 0, assumed: 0, open: 0 };
    for (const s of [g.head, ...g.children]) for (const t of Object.keys(tags)) tags[t] += s.tags[t];
    return `<details class="sec" id="${esc(g.head.id)}"${open ? ' open' : ''}><summary><h2 class="sec-title">${inline(g.head.text)}</h2> <span class="sec-meta">${lines} lines ${tagPills(tags, { compact: true, hideZero: true })}</span></summary>
<div class="sec-body">${md(g.head.markdown)}
${g.children.map((c) => sec(c, 'h3')).join('\n')}</div></details>`;
  }).join('\n');
  return `<section id="sv-spec" class="block"><h2>Full spec</h2>
<p class="hint">The complete spec text. Sections with OPEN items, open questions, unresolved findings, exceptions or unchecked criteria start open.</p>
<div class="tools" hidden data-js><button type="button" data-act="expand">Expand all</button> <button type="button" data-act="collapse">Collapse all</button></div>
<details class="rail-narrow"><summary>Outline (${plural(model.sections.length, 'section')})</summary>${rail}</details>
<div class="explorer"><nav class="rail-wide" aria-label="Spec outline">${rail}</nav>
<div class="content">${preamble}
${groups}</div></div></section>`;
}

const renderTable = (t) => `<div class="table-wrap"><table><thead><tr>${t.headers.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${t.headers.map((_, k) => `<td>${inline(r[k] ?? '')}</td>`).join('')}</tr>`).join('\n')}</tbody></table></div>`;

export function auditBlock(model, index) {
  const corr = model.tables.corrections.map((t) => `<h3>${esc(index.byId.get(t.sectionId)?.text ?? '')} ${sourceLink(index, t.sectionId, t.line)}</h3>${renderTable(t)}`).join('\n');
  const findings = model.refine.findings.map((f) => `<li><span class="sev sev-${f.severity.toLowerCase()}">${f.severity}</span>${isResolved(f.text) ? ' <span class="state state-done">resolved</span>' : ''} ${inline(lineText(f.text))} ${sourceLink(index, f.sectionId, f.line)}</li>`).join('\n');
  const rows = model.tables.corrections.reduce((n, t) => n + t.rows.length, 0);
  return `<section id="sv-audit" class="block"><details><summary><h2>Audit trail</h2> <span class="muted">${plural(rows, 'correction')}, ${plural(model.refine.findings.length, 'review finding')}</span></summary>
<h3>Corrections</h3>${corr || '<p class="neutral">No corrections table.</p>'}
<h3>Review findings (including resolved)</h3>${findings ? `<ul class="findings">${findings}</ul>` : '<p class="neutral">No severity-tagged lines in Refine sections.</p>'}
</details></section>`;
}
