#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseSpec } from './spec-view-parse.mjs';

const USAGE = 'Usage: node spec-view.mjs <spec.md> [--out <file>] [--json] [--summary <file>]';

function fail(message) {
  console.error(message ? `spec-view: ${message}\n${USAGE}` : USAGE);
  process.exit(2);
}

function parseArgs(argv) {
  const positional = [];
  const opts = { out: null, json: false, summary: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--out' || arg === '--summary') {
      const value = argv[i + 1];
      if (!value || value.startsWith('-')) fail(`${arg} needs a file path`);
      opts[arg.slice(2)] = value;
      i += 1;
    } else if (arg.startsWith('-') && arg !== '-') {
      fail(`unknown flag ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) fail(positional.length ? `unexpected argument ${positional[1]}` : 'missing <spec.md>');
  return { spec: positional[0], ...opts };
}

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();
const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };

export function readSummary(path, specSha256) {
  if (!path || !isFile(path)) {
    return { present: false, stale: false, recordedSha256: null, generatedBy: null, generated: null, markdown: '' };
  }
  const lines = readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const first = lines.findIndex((l) => l.trim() !== '');
  const m = first === -1 ? null : /^\s*spec-sha256:\s*([0-9a-fA-F]{64})\s*$/.exec(lines[first]);
  const body = m ? lines.slice(first + 1) : lines;
  const meta = { generatedBy: null, generated: null };
  while (m && body.length) {
    const p = /^\s*(generated-by|generated):\s*(.*?)\s*$/i.exec(body[0]);
    if (!p) break;
    if (p[1].toLowerCase() === 'generated-by') meta.generatedBy = p[2] || null;
    else meta.generated = /^\d{4}-\d{2}-\d{2}$/.test(p[2]) ? p[2] : null;
    body.shift();
  }
  const recordedSha256 = m ? m[1].toLowerCase() : null;
  return { present: true, stale: recordedSha256 !== specSha256, recordedSha256, ...meta, markdown: body.join('\n').trim() };
}

function writeAtomic(outPath, html) {
  const tmp = join(dirname(outPath), `.${basename(outPath)}.spec-view-${process.pid}.tmp`);
  try {
    writeFileSync(tmp, html, { flag: 'wx' });
    renameSync(tmp, outPath);
  } finally {
    rmSync(tmp, { force: true });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const specPath = resolve(opts.spec);
  if (!isFile(specPath)) fail(`spec not found: ${opts.spec}`);
  const specDir = dirname(specPath);
  if (opts.summary && !isFile(resolve(opts.summary))) fail(`summary not found: ${opts.summary}`);
  const outPath = resolve(opts.out ?? join(specDir, 'spec.html'));
  if (!opts.json) {
    if (!isDir(dirname(outPath))) fail(`output directory does not exist: ${dirname(outPath)}`);
    if (isLink(outPath)) fail(`refusing to write through a symlink: ${outPath}`);
    if (existsSync(outPath) && (!isFile(outPath) || realpathSync(outPath) === realpathSync(specPath))) {
      fail(`refusing to overwrite ${outPath}: it is the spec or not a regular file`);
    }
  }

  const bytes = readFileSync(specPath);
  const specSha256 = createHash('sha256').update(bytes).digest('hex');
  let summaryPath = opts.summary ? resolve(opts.summary) : join(specDir, 'view-summary.md');
  if (!opts.summary && isLink(summaryPath)) {
    console.error(`spec-view: ignoring symlinked ${summaryPath}; pass it with --summary to use it`);
    summaryPath = null;
  }
  const summary = readSummary(summaryPath, specSha256);
  const model = { ...parseSpec(bytes.toString('utf8')), source: basename(specPath), specSha256, summary };

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(model, null, 2)}\n`);
  } else {
    const { render } = await import('./spec-view-render.mjs');
    writeAtomic(outPath, render(model));
    console.log(outPath);
  }
}

const invoked = process.argv[1] ? pathToFileURL(realpathSync(resolve(process.argv[1]))).href : '';
if (import.meta.url === invoked) await main();
