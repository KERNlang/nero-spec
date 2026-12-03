#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const USAGE = 'Usage: node tasks-check.mjs <spec.md> <tasks.md>';
const AC_ID = /\bAC-(\d+(?:\.\d+)*[a-z]?)\b/;
const NONE = new Set(['', 'none', '-', '—', 'n/a']);
const FIELDS = ['ACs', 'writes', 'reads', 'after'];
const SHARED = [
  /(^|\/)index\.[cm]?[jt]sx?$/,
  /(^|\/)__init__\.py$/,
  /(^|\/)mod\.rs$/,
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|Gemfile\.lock|composer\.lock|go\.sum|flake\.lock)$/,
  /(^|\/)[^/]*\.lock$/,
  /(^|\/)(migrations?|migrate)(\/|$)/,
  /(^|\/)alembic\/versions(\/|$)/,
  /(^|\/)(generated|__generated__|dist)(\/|$)/,
  /\.(gen|generated)\.[^/]+$/,
];

function readLines(path) {
  return readFileSync(path, 'utf8').replace(/\r\n?/g, '\n').split('\n');
}

function unfenced(lines) {
  const out = [];
  let fence = null;
  for (const line of lines) {
    const m = line.match(/^\s*(`{3,}|~{3,})/);
    if (m) {
      if (!fence) fence = m[1][0];
      else if (m[1][0] === fence) fence = null;
      out.push('');
      continue;
    }
    out.push(fence ? '' : line);
  }
  return out;
}

function expandBraces(p) {
  const m = p.match(/\{([^{}]*,[^{}]*)\}/);
  if (!m) return [p];
  return m[1].split(',').flatMap((alt) => expandBraces(p.slice(0, m.index) + alt + p.slice(m.index + m[0].length)));
}

function normPath(p) {
  const t = p.trim();
  const m = t.match(/^([A-Za-z0-9_.-]+):(?!\/\/)(.*)$/);
  const rest = m ? m[2] : t;
  const n = rest.replace(/^\.\//, '').replace(/\/+$/, '');
  return (m ? `${m[1]}:` : '') + (n === '' && rest !== '' ? rest : n);
}

function repoPath(p) {
  const m = p.match(/^([A-Za-z0-9_.-]+):(?!\/\/)(.*)$/);
  return m ? m[2] : p;
}

function isBadPath(p) {
  const rest = repoPath(p);
  return /^[/\\~]/.test(rest) || rest.split(/[/\\]/).some((seg) => seg === '.' || seg === '..');
}

function splitTop(value) {
  const items = [];
  let cur = '';
  let depth = 0;
  let tick = false;
  for (const c of value) {
    if (c === '`') tick = !tick;
    else if (!tick && c === '{') depth++;
    else if (!tick && c === '}') depth = Math.max(0, depth - 1);
    if (c === ',' && !tick && depth === 0) {
      items.push(cur);
      cur = '';
    } else cur += c;
  }
  items.push(cur);
  return items;
}

function pathItems(value, pathLikeOnly) {
  return splitTop(value).flatMap((item) => {
    const ticked = [...item.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
    if (ticked.length) return ticked;
    const word = item.trim().split(/\s+/)[0].replace(/[.;:)]+$/, '');
    if (NONE.has(word.toLowerCase())) return [];
    return !pathLikeOnly || /[/.*?{]/.test(word) ? [word] : [];
  }).flatMap(expandBraces).map(normPath).filter((s) => s !== '');
}

function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') {
        re += '(?:.*/)?';
        i++;
      } else re += '.*';
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

const isGlob = (p) => /[*?]/.test(p);

function covers(pattern, path) {
  if (pattern === path || path.startsWith(`${pattern}/`)) return true;
  return isGlob(pattern) && globToRegex(pattern).test(path);
}

const staticPrefix = (p) => p.slice(0, p.search(/[*?]/));

function overlaps(a, b) {
  if (isGlob(a) && isGlob(b)) {
    const pa = staticPrefix(a);
    const pb = staticPrefix(b);
    return pa.startsWith(pb) || pb.startsWith(pa);
  }
  return covers(a, b) || covers(b, a);
}

function parseSpec(path) {
  const lines = unfenced(readLines(path));
  const acs = new Set();
  const changes = [];
  let inChanges = false;
  for (const line of lines) {
    if (/^#{1,2}\s/.test(line)) inChanges = /^##\s+(\d+\.\s*)?Changes\b/i.test(line);
    const ac = line.match(/^\s*[-*]\s+\[[ xX]\]\s+(.*)$/);
    if (ac) {
      const id = ac[1].match(AC_ID);
      if (id) acs.add(`AC-${id[1]}`);
    }
    const change = inChanges && line.match(/^\s*(?:[-*]\s+)?(?:\*\*)?(?:ADDED|MODIFIED|REMOVED)(?::\*\*|\*\*:|:)(.*)$/);
    if (change) changes.push(...pathItems(change[1].split(/\s[—–-]{1,2}\s/)[0], true));
  }
  return { acs, changes };
}

function splitList(value, paths) {
  if (paths) return pathItems(value, false);
  return value.replace(/`/g, '').split(',').map((s) => s.trim()).filter((s) => !NONE.has(s.toLowerCase()));
}

function parseTasks(path) {
  const tasks = [];
  let cur = null;
  for (const line of unfenced(readLines(path))) {
    const head = line.match(/^#{2,3}\s+(T\d+[a-z]?)\b(\s+\[P\])?/);
    if (head) {
      cur = { id: head[1], p: Boolean(head[2]), fields: {} };
      tasks.push(cur);
      continue;
    }
    if (/^#{1,6}\s/.test(line)) {
      cur = null;
      continue;
    }
    const field = cur && line.match(/^\s*(?:[-*]\s+)?(ACs|writes|reads|after):\s*(.*)$/i);
    if (field) {
      const key = FIELDS.find((f) => f.toLowerCase() === field[1].toLowerCase());
      cur.fields[key] = splitList(field[2], key === 'writes' || key === 'reads');
    }
  }
  return tasks;
}

function findCycles(tasks, byId) {
  const state = new Map();
  const cycles = [];
  const visit = (id, stack) => {
    state.set(id, 1);
    stack.push(id);
    for (const dep of byId.get(id).fields.after || []) {
      if (!byId.has(dep)) continue;
      if (state.get(dep) === 1) cycles.push([...stack.slice(stack.indexOf(dep)), dep].join(' -> '));
      else if (!state.has(dep)) visit(dep, stack);
    }
    stack.pop();
    state.set(id, 2);
  };
  for (const t of tasks) if (!state.has(t.id)) visit(t.id, []);
  return cycles;
}

function parallelGroups(tasks) {
  const groups = [];
  let cur = [];
  for (const t of tasks) {
    if (t.p) cur.push(t);
    else if (cur.length) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

function check(specPath, tasksPath) {
  const spec = parseSpec(specPath);
  const tasks = parseTasks(tasksPath);
  const fails = [];
  const fail = (kind, msg) => fails.push(`${kind} ${msg}`);
  if (!tasks.length) fail('NO-TASKS', `${tasksPath}: no "## T<n>" task headings`);

  const byId = new Map();
  for (const t of tasks) {
    if (byId.has(t.id)) fail('DUP-TASK', `${t.id} defined twice`);
    else byId.set(t.id, t);
    for (const f of FIELDS) if (!t.fields[f]) fail('FIELD-MISSING', `${t.id}: no ${f}: line`);
    if (t.fields.ACs && !t.fields.ACs.length) fail('NO-AC', `${t.id}: cites no AC`);
    for (const f of ['writes', 'reads']) {
      t.fields[f] = (t.fields[f] || []).filter((path) => {
        if (!isBadPath(path)) return true;
        fail('BAD-PATH', `${t.id}: ${path} is absolute or has a . or .. component`);
        return false;
      });
    }
  }

  const covered = new Set();
  for (const t of byId.values()) {
    for (const ac of t.fields.ACs || []) {
      if (spec.acs.has(ac)) covered.add(ac);
      else fail('AC-UNKNOWN', `${t.id}: ${ac} is not an AC in the spec`);
    }
    for (const w of t.fields.writes || []) {
      if (!spec.changes.some((c) => covers(c, w))) fail('WRITE-OUTSIDE-CHANGES', `${t.id}: ${w} is not covered by ## Changes`);
    }
    for (const dep of t.fields.after || []) {
      if (!byId.has(dep)) fail('AFTER-MISSING', `${t.id}: after ${dep}, which does not exist`);
    }
  }
  for (const ac of spec.acs) if (!covered.has(ac)) fail('AC-UNCOVERED', `${ac} has no task`);
  for (const c of findCycles([...byId.values()], byId)) fail('AFTER-CYCLE', c);

  for (const t of byId.values()) {
    if (!t.p) continue;
    for (const w of t.fields.writes || []) {
      if (SHARED.some((re) => re.test(repoPath(w)))) fail('P-SHARED', `${t.id}: [P] task writes shared file ${w}`);
    }
  }
  for (const group of parallelGroups(tasks)) {
    for (const a of group) {
      for (const b of group) {
        if (a === b) continue;
        if ((a.fields.after || []).includes(b.id)) fail('P-CONFLICT', `${a.id} is after ${b.id} in the same [P] group`);
        for (const w of a.fields.writes || []) {
          for (const x of b.fields.writes || []) {
            if (a.id < b.id && overlaps(w, x)) fail('P-CONFLICT', `${a.id} and ${b.id} both write ${w === x ? w : `${w} / ${x}`}`);
          }
          for (const r of b.fields.reads || []) {
            if (overlaps(w, r)) fail('P-CONFLICT', `${a.id} writes ${w}, which ${b.id} reads`);
          }
        }
      }
    }
  }
  return { fails, tasks: byId.size, acs: spec.acs.size };
}

function main(argv) {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log(USAGE);
    return 0;
  }
  if (argv.length !== 2) {
    console.error(USAGE);
    return 2;
  }
  let result;
  try {
    result = check(argv[0], argv[1]);
  } catch (err) {
    console.error(`tasks-check: ${err.message}`);
    return 2;
  }
  for (const f of result.fails) console.log(f);
  if (result.fails.length) {
    console.log(`tasks-check: ${result.fails.length} failure(s)`);
    return 1;
  }
  console.log(`tasks-check: ok (${result.tasks} tasks, ${result.acs} ACs)`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
