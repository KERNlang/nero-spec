import { fenceOpen, fenceCloses, isTableStart, readTable } from './spec-view-md.mjs';

/**
 * Line numbers are 1-based; sectionId is null for text before the first heading.
 * @typedef {{verified: number, assumed: number, open: number}} TagCounts
 * @typedef {{id: string, level: number, text: string, startLine: number, lineCount: number,
 *   parentId: string|null, tags: TagCounts, markdown: string}} Section
 *   markdown = the section body without its heading line, up to the next #/##/### heading.
 * @typedef {{line: number, sectionId: string|null, tags: Array<'ASSUMED'|'OPEN'>, text: string}} FlaggedLine
 * @typedef {{id: string, checked: boolean, text: string, line: number, sectionId: string|null,
 *   extra: string[]}} AcceptanceCriterion
 *   extra = continuation lines (e.g. "Tricky inputs: ..."), trimmed.
 * @typedef {{repo: string|null, path: string, dir: string}} ChangePath
 * @typedef {{kind: 'ADDED'|'MODIFIED'|'REMOVED', line: number, sectionId: string|null, text: string,
 *   paths: ChangePath[]}} Change
 *   text = the line after the kind prefix, markdown kept.
 * @typedef {{sectionId: string, line: number, headers: string[], rows: string[][]}} Table
 * @typedef {{line: number, endLine: number, sectionId: string, tag: 'VERIFIED'|'ASSUMED'|'OPEN'|null,
 *   text: string}} OpenQuestion
 * @typedef {{line: number, sectionId: string, severity: 'BLOCKER'|'HIGH'|'MEDIUM'|'LOW', text: string}} RefineFinding
 * @typedef {{
 *   title: string|null,
 *   lineCount: number,
 *   header: {status: string|null, date: string|null, confidence: string|null, depth: string|null,
 *     verifiedAt: string|null, issue: string|null},
 *   preamble: string,
 *   sections: Section[],
 *   tags: TagCounts,
 *   flagged: FlaggedLine[],
 *   acs: AcceptanceCriterion[],
 *   changes: Change[],
 *   tables: {corrections: Table[], criteriaTests: Table[], refine: Table[], exceptions: Table[]},
 *     exceptions also holds top-level list items of an Exceptions section as one-column tables.
 *   openQuestions: OpenQuestion[],
 *   refine: {sectionIds: string[], severity: {BLOCKER: number, HIGH: number, MEDIUM: number, LOW: number},
 *     findings: RefineFinding[]},
 *   doneWhen: string|null
 * }} SpecModel
 */

const HEADING = /^(#{1,3})\s+(.*?)\s*#*\s*$/;
const AC_LINE = /^\s*- \[([ xX])\]\s*\**\s*(AC-[\w.]+(?:-[\w.]+)*)/;
const CHANGE_LINE = /^\s*(?:[-*+]\s+)?(?:\*\*)?(ADDED|MODIFIED|REMOVED)(?:\*\*)?\s*:(?:\*\*)?\s*(.*)$/;
const LIST_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const HEADER_KEYS = { status: 'status', date: 'date', confidence: 'confidence', depth: 'depth',
  'verified at': 'verifiedAt', issue: 'issue', ticket: 'issue' };
const HEADER_LINE = /^\s*(?:[-*]\s+)?\*{0,2}(Status|Date|Confidence|Depth|Verified at|Issue|Ticket)\s*(?::\s*\*{0,2}|\*{2}\s*:)\s*(.*)$/i;
const ANY_KEY_LINE = /^\s*(?:\*\*|[A-Z][\w ]{0,30}:)/;
const TAG_RE = /\b(VERIFIED|ASSUMED|OPEN)\b/g;
const SEVERITY_RE = /\b(BLOCKER|HIGH|MEDIUM|LOW)\b/g;
const CATEGORY = {
  corrections: /corrections/i,
  criteriaTests: /criteria\s*↔\s*tests|criteria.*tests/i,
  refine: /refine/i,
  openQuestions: /open questions|decision/i,
  exceptions: /exceptions/i,
};

export function stripInlineCode(s) {
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] !== '`') {
      out += s[i];
      i += 1;
      continue;
    }
    let run = 1;
    while (s[i + run] === '`') run += 1;
    const ticks = '`'.repeat(run);
    let close = s.indexOf(ticks, i + run);
    while (close !== -1 && s[close + run] === '`') close = s.indexOf(ticks, close + run + 1);
    if (close === -1) {
      out += ticks;
      i += run;
    } else {
      out += ' ';
      i = close + run;
    }
  }
  return out;
}

export function plainText(s) {
  return String(s)
    .replace(/`+([^`]*)`+/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~)/g, '')
    .replace(/(^|[^\w])[*_](?=\S)([^*_]+?)[*_](?=[^\w]|$)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

const stripBold = (s) => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();

function slugify(text, used) {
  const base = plainText(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'section';
  let id = `s-${base}`;
  for (let n = 2; used.has(id); n += 1) id = `s-${base}-${n}`;
  used.add(id);
  return id;
}

function countMatches(re, text) {
  const counts = {};
  for (const m of text.matchAll(re)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
  return counts;
}

function splitPath(raw) {
  const p = raw.trim();
  const m = /^([A-Za-z0-9_.-]+):(?!\/\/)(.+)$/.exec(p);
  const repo = m ? m[1] : null;
  const path = m ? m[2] : p;
  const slash = path.lastIndexOf('/');
  return { repo, path, dir: slash > 0 ? path.slice(0, slash) : slash === 0 ? '/' : '.' };
}

function maskFences(lines) {
  const inFence = new Array(lines.length).fill(false);
  let fence = null;
  for (let i = 0; i < lines.length; i += 1) {
    if (fence) {
      inFence[i] = true;
      if (fenceCloses(lines[i], fence)) fence = null;
    } else {
      fence = fenceOpen(lines[i]);
      if (fence) inFence[i] = true;
    }
  }
  return inFence;
}

function parseHeader(lines, inFence, limit) {
  const header = { status: null, date: null, confidence: null, depth: null, verifiedAt: null, issue: null };
  for (let i = 0; i < limit; i += 1) {
    if (inFence[i]) continue;
    const m = HEADER_LINE.exec(lines[i]);
    if (!m) continue;
    const key = HEADER_KEYS[m[1].toLowerCase()];
    const parts = [m[2]];
    let j = i + 1;
    while (j < limit && !inFence[j] && lines[j].trim() !== '' && !ANY_KEY_LINE.test(lines[j])
      && !HEADING.test(lines[j]) && !/^\s*[>|]/.test(lines[j])) {
      parts.push(lines[j]);
      j += 1;
    }
    if (header[key] === null) header[key] = stripBold(parts.join(' ')) || null;
    i = j - 1;
  }
  return header;
}

function continuation(lines, inFence, start, end) {
  const baseIndent = lines[start].match(/^\s*/)[0].length;
  const extra = [];
  for (let j = start + 1; j < end; j += 1) {
    const line = lines[j];
    if (inFence[j] || line.trim() === '' || HEADING.test(line)) break;
    const li = LIST_ITEM.exec(line);
    if (li && li[1].length <= baseIndent) break;
    if (AC_LINE.test(line)) break;
    const indent = line.match(/^\s*/)[0].length;
    if (extra.length && indent <= baseIndent && lines[j - 1].match(/^\s*/)[0].length > baseIndent) break;
    extra.push(line.trim());
  }
  return extra;
}

/** @returns {SpecModel} */
export function parseSpec(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = src === '' ? [] : src.replace(/\n$/, '').split('\n');
  const inFence = maskFences(lines);
  const used = new Set();
  const sections = [];
  const stack = [];
  const sectionOf = new Array(lines.length).fill(null);
  let current = null;

  for (let i = 0; i < lines.length; i += 1) {
    const h = inFence[i] ? null : HEADING.exec(lines[i]);
    if (h) {
      const level = h[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      current = { id: slugify(h[2], used), level, text: plainText(h[2]), startLine: i + 1, lineCount: 0,
        parentId: stack.length ? stack[stack.length - 1].id : null,
        tags: { verified: 0, assumed: 0, open: 0 }, markdown: '', raw: h[2] };
      stack.push(current);
      sections.push(current);
    }
    sectionOf[i] = current;
  }
  sections.forEach((s, k) => {
    const end = k + 1 < sections.length ? sections[k + 1].startLine - 1 : lines.length;
    s.lineCount = end - s.startLine + 1;
    s.markdown = lines.slice(s.startLine, end).join('\n');
  });
  const byId = new Map(sections.map((s) => [s.id, s]));
  const inCategory = (sec, re) => {
    for (let s = sec; s; s = s.parentId ? byId.get(s.parentId) : null) if (re.test(s.text)) return true;
    return false;
  };

  const firstH2 = sections.find((s) => s.level >= 2);
  const headerLimit = Math.min(lines.length, firstH2 ? firstH2.startLine - 1 : lines.length, 80);
  const titleSection = sections.find((s) => s.level === 1);

  const tags = { verified: 0, assumed: 0, open: 0 };
  const flagged = [];
  const acs = [];
  const changes = [];
  const tables = { corrections: [], criteriaTests: [], refine: [], exceptions: [] };
  const openQuestions = [];
  const refine = { sectionIds: [], severity: { BLOCKER: 0, HIGH: 0, MEDIUM: 0, LOW: 0 }, findings: [] };
  let doneWhen = null;

  for (const s of sections) if (inCategory(s, CATEGORY.refine)) refine.sectionIds.push(s.id);

  for (let i = 0; i < lines.length; i += 1) {
    if (inFence[i]) continue;
    const line = lines[i];
    const sec = sectionOf[i];
    const sectionId = sec ? sec.id : null;
    const isHeading = sec && sec.startLine === i + 1;
    const bare = stripInlineCode(line);

    const found = countMatches(TAG_RE, bare);
    for (const [tag, n] of Object.entries(found)) {
      tags[tag.toLowerCase()] += n;
      if (sec) sec.tags[tag.toLowerCase()] += n;
    }
    const lineTags = ['ASSUMED', 'OPEN'].filter((t) => found[t]);
    if (lineTags.length) flagged.push({ line: i + 1, sectionId, tags: lineTags, text: line.trim() });

    if (isHeading) continue;

    const ac = AC_LINE.exec(line);
    if (ac) {
      acs.push({ id: ac[2].replace(/\.+$/, ''), checked: ac[1] !== ' ',
        text: stripBold(line.replace(/^\s*- \[[ xX]\]\s*/, '')), line: i + 1, sectionId,
        extra: continuation(lines, inFence, i, lines.length) });
    }

    const ch = CHANGE_LINE.exec(line);
    if (ch) {
      const paths = [...ch[2].matchAll(/`([^`]+)`/g)].map((m) => splitPath(m[1]));
      changes.push({ kind: ch[1], line: i + 1, sectionId, text: ch[2].trim(), paths });
    }

    if (doneWhen === null) {
      const dw = /^\s*(?:[-*]\s+)?\**Done when\**\s*:\s*\**\s*(.*)$/i.exec(line);
      if (dw) doneWhen = stripBold(dw[1]);
    }

    if (sec && isTableStart(lines, i) && (i === 0 || !lines[i - 1].includes('|') || lines[i - 1].trim() === '')) {
      for (const key of ['corrections', 'criteriaTests', 'refine', 'exceptions']) {
        if (inCategory(sec, CATEGORY[key])) {
          const t = readTable(lines, i);
          tables[key].push({ sectionId, line: i + 1, headers: t.headers, rows: t.rows });
        }
      }
    }

    if (sec && inCategory(sec, CATEGORY.openQuestions)) {
      const li = LIST_ITEM.exec(line);
      if (li && li[1].length === 0) {
        const more = continuation(lines, inFence, i, lines.length);
        const full = [li[3], ...more].join(' ');
        const tag = /\b(VERIFIED|ASSUMED|OPEN)\b/.exec(stripInlineCode(full));
        openQuestions.push({ line: i + 1, endLine: i + 1 + more.length, sectionId, tag: tag ? tag[1] : null,
          text: full.trim() });
      }
    }

    if (sec && inCategory(sec, CATEGORY.exceptions)) {
      const li = LIST_ITEM.exec(line);
      if (li && li[1].length === 0) {
        const text = [li[3], ...continuation(lines, inFence, i, lines.length)].join(' ').trim();
        const last = tables.exceptions[tables.exceptions.length - 1];
        if (last && last.sectionId === sectionId && last.headers.length === 1 && last.headers[0] === 'Exception') {
          last.rows.push([text]);
        } else {
          tables.exceptions.push({ sectionId, line: i + 1, headers: ['Exception'], rows: [[text]] });
        }
      }
    }

    if (sec && refine.sectionIds.includes(sec.id)) {
      const sev = countMatches(SEVERITY_RE, bare);
      for (const [k, n] of Object.entries(sev)) refine.severity[k] += n;
      const first = /\b(BLOCKER|HIGH|MEDIUM|LOW)\b/.exec(bare);
      if (first) refine.findings.push({ line: i + 1, sectionId, severity: first[1], text: line.trim() });
    }
  }

  for (const s of sections) delete s.raw;
  return {
    title: titleSection ? titleSection.text : null,
    lineCount: lines.length,
    header: parseHeader(lines, inFence, headerLimit),
    preamble: lines.slice(0, sections.length ? sections[0].startLine - 1 : lines.length).join('\n'),
    sections,
    tags,
    flagged,
    acs,
    changes,
    tables,
    openQuestions,
    refine,
    doneWhen,
  };
}
