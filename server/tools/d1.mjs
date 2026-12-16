// Talking to the D1 database from a script, through wrangler.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wrangler = (args) =>
  execFileSync(process.execPath, [path.join(server, 'node_modules/wrangler/bin/wrangler.js'), ...args], {
    cwd: server, encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', WRANGLER_HIDE_BANNER: 'true', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' },
  });
export const place = (local) => (local ? '--local' : '--remote');

export function query(sql, local) {
  const out = wrangler(['d1', 'execute', 'jetski', place(local), '--json', '--command', sql]);
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
}

// run a list of statements from a file, which is deleted afterwards (it can
// hold players' details, so it goes in dir, never in the repo)
export function runAll(statements, dir, local) {
  const f = path.join(dir, 'import-' + process.pid + '.sql');
  fs.writeFileSync(f, statements.join('\n') + '\n');
  try {
    wrangler(['d1', 'execute', 'jetski', place(local), '--yes', '--file', f]);
  } catch (e) {
    throw new Error('D1 turned it down: ' + String(e.stdout || e.stderr || '').replace(/'[^']*'/g, "'…'").slice(-600));
  } finally {
    fs.unlinkSync(f);
  }
}

export const lit = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
