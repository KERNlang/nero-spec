const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const LINK = /\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))*)(?:\s+"[^"]*")?\)/g;

export function fenceOpen(line) {
  const m = FENCE_OPEN.exec(line);
  if (!m || (m[1][0] === '`' && m[2].includes('`'))) return null;
  return { char: m[1][0], len: m[1].length, info: m[2].trim() };
}

export function fenceCloses(line, fence) {
  const m = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(line);
  return Boolean(m && m[1][0] === fence.char && m[1].length >= fence.len);
}

export function codeSpanClose(s, from, run) {
  let j = s.indexOf('`', from);
  while (j !== -1) {
    let k = j;
    while (s[k] === '`') k += 1;
    if (k - j === run) return j;
    j = s.indexOf('`', k);
  }
  return -1;
}

export function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  const cells = [];
  let cur = '';
  let tick = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (c === '`') {
      let run = 1;
      while (s[i + run] === '`') run += 1;
      if (tick === 0) tick = run;
      else if (tick === run) tick = 0;
      cur += '`'.repeat(run);
      i += run - 1;
    } else if (c === '|' && tick === 0) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  if (cur.trim() !== '' || !s.trimEnd().endsWith('|')) cells.push(cur.trim());
  return cells;
}

export function isTableStart(lines, i) {
  return lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_SEP.test(lines[i + 1]);
}

export function readTable(lines, i) {
  const headers = splitTableRow(lines[i]);
  const rows = [];
  let j = i + 2;
  while (j < lines.length && lines[j].trim() !== '' && lines[j].includes('|')) {
    rows.push(splitTableRow(lines[j]));
    j += 1;
  }
  return { headers, rows, end: j };
}

export function isSafeUrl(url) {
  if (!url || /[\s\x00-\x1f\x7f\\]/.test(url) || url.startsWith('//')) return false;
  if (/^https?:\/\//i.test(url) || url.startsWith('#')) return true;
  return !/^[^/?#]*:/.test(url);
}

function emphasis(escaped) {
  return escaped
    .replace(/\*\*(?=\S)([\s\S]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w])__(?=\S)([\s\S]+?)__(?=[^\w]|$)/g, '$1<strong>$2</strong>')
    .replace(/~~(?=\S)([\s\S]+?)~~/g, '<del>$1</del>')
    .replace(/(^|[^*\w])\*(?=[^\s*])([^*]+?)\*(?![*\w])/g, '$1<em>$2</em>')
    .replace(/(^|[^\w])_(?=[^\s_])([^_]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>');
}

const SLOT = /\u0000(\d+)\u0000/g;

function textWithLinks(raw, hold) {
  let out = '';
  let last = 0;
  for (const m of raw.matchAll(LINK)) {
    out += escapeHtml(raw.slice(last, m.index));
    const label = emphasis(escapeHtml(m[1]));
    out += hold(isSafeUrl(m[2]) ? `<a href="${escapeHtml(m[2])}" rel="noopener noreferrer">${label}</a>` : label);
    last = m.index + m[0].length;
  }
  return out + escapeHtml(raw.slice(last));
}

export function renderInline(raw) {
  const s = String(raw ?? '').replace(/\u0000/g, '');
  const slots = [];
  const hold = (html) => `\u0000${slots.push(html) - 1}\u0000`;
  let out = '';
  let text = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '`') {
      text += s[i];
      i += 1;
      continue;
    }
    let run = 1;
    while (s[i + run] === '`') run += 1;
    const ticks = '`'.repeat(run);
    const close = codeSpanClose(s, i + run, run);
    if (close === -1) {
      text += ticks;
      i += run;
      continue;
    }
    out += textWithLinks(text, hold);
    text = '';
    let code = s.slice(i + run, close);
    if (/^ .* $/.test(code) && code.trim() !== '') code = code.slice(1, -1);
    out += hold(`<code>${escapeHtml(code)}</code>`);
    i = close + run;
  }
  out += textWithLinks(text, hold);
  return emphasis(out).replace(SLOT, (_, n) => slots[Number(n)]);
}

function renderTable(headers, rows) {
  const width = Math.max(headers.length, ...rows.map((r) => r.length));
  const cell = (tag, v) => `<${tag}>${renderInline(v ?? '')}</${tag}>`;
  const head = Array.from({ length: width }, (_, k) => cell('th', headers[k])).join('');
  const body = rows.map((r) => `<tr>${Array.from({ length: width }, (_, k) => cell('td', r[k])).join('')}</tr>`).join('\n');
  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>\n${body}\n</tbody></table></div>`;
}

const indentOf = (line) => line.match(/^\s*/)[0].replace(/\t/g, '    ').length;

function listItemBody(first) {
  const box = /^\[([ xX])\]\s+(.*)$/.exec(first);
  if (!box) return { checkbox: '', text: first };
  const checked = box[1] !== ' ' ? ' checked' : '';
  return { checkbox: `<input type="checkbox" disabled${checked}> `, text: box[2] };
}

function renderList(lines, start) {
  const first = LIST_ITEM.exec(lines[start]);
  const base = indentOf(first[1]);
  const ordered = /\d/.test(first[2]);
  const items = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i];
    const m = LIST_ITEM.exec(line);
    if (m && indentOf(m[1]) === base && /\d/.test(m[2]) === ordered) {
      items.push({ first: m[3], rest: [] });
      i += 1;
      continue;
    }
    if (line.trim() === '') {
      let k = i + 1;
      while (k < lines.length && lines[k].trim() === '') k += 1;
      if (k >= lines.length) break;
      const nm = LIST_ITEM.exec(lines[k]);
      const sameList = nm && indentOf(nm[1]) === base && /\d/.test(nm[2]) === ordered;
      if (!sameList && indentOf(lines[k]) <= base) break;
      if (!sameList) items[items.length - 1].rest.push('');
      i += 1;
      continue;
    }
    if (indentOf(line) > base) {
      items[items.length - 1].rest.push(line);
      i += 1;
      continue;
    }
    if (!m && !HEADING.test(line) && !fenceOpen(line) && !line.trimStart().startsWith('|') && items[items.length - 1].rest.length === 0) {
      items[items.length - 1].first += `\n${line.trim()}`;
      i += 1;
      continue;
    }
    break;
  }
  const tag = ordered ? 'ol' : 'ul';
  const startNum = ordered ? parseInt(first[2], 10) : 1;
  const startAttr = ordered && startNum !== 1 ? ` start="${startNum}"` : '';
  const html = items.map(({ first: f, rest }) => {
    const { checkbox, text } = listItemBody(f);
    const minIndent = Math.min(...rest.filter((l) => l.trim() !== '').map(indentOf), Infinity);
    const nested = rest.map((l) => l.replace(/\t/g, '    ').slice(Number.isFinite(minIndent) ? minIndent : 0));
    const inner = nested.some((l) => l.trim() !== '') ? `\n${renderMarkdown(nested.join('\n'))}` : '';
    return `<li>${checkbox}${renderInline(text)}${inner}</li>`;
  }).join('\n');
  return { html: `<${tag}${startAttr}>\n${html}\n</${tag}>`, end: i };
}

export function renderMarkdown(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    const fence = fenceOpen(line);
    if (fence) {
      const body = [];
      i += 1;
      while (i < lines.length && !fenceCloses(lines[i], fence)) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1;
      const lang = fence.info ? ` data-lang="${escapeHtml(fence.info.split(/\s/)[0])}"` : '';
      out.push(`<pre${lang}><code>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      i += 1;
      continue;
    }
    if (HR.test(line) && !LIST_ITEM.test(line.replace(/\s+$/, ''))) {
      out.push('<hr>');
      i += 1;
      continue;
    }
    if (isTableStart(lines, i)) {
      const t = readTable(lines, i);
      out.push(renderTable(t.headers, t.rows));
      i = t.end;
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      const quoted = [];
      while (i < lines.length && (/^\s{0,3}>/.test(lines[i]) || (lines[i].trim() !== '' && !fenceOpen(lines[i])
        && !HEADING.test(lines[i]) && !LIST_ITEM.test(lines[i]) && !isTableStart(lines, i)))) {
        quoted.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote>\n${renderMarkdown(quoted.join('\n'))}\n</blockquote>`);
      continue;
    }
    if (LIST_ITEM.test(line)) {
      const list = renderList(lines, i);
      out.push(list.html);
      i = list.end;
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() !== '' && !fenceOpen(lines[i]) && !HEADING.test(lines[i])
      && !LIST_ITEM.test(lines[i]) && !isTableStart(lines, i) && !/^\s{0,3}>/.test(lines[i])) {
      para.push(lines[i].trim());
      i += 1;
    }
    if (para.length === 0) {
      para.push(line.trim());
      i += 1;
    }
    out.push(`<p>${renderInline(para.join('\n'))}</p>`);
  }
  return out.join('\n');
}
