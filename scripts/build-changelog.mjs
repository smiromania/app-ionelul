/**
 * Builds src/data/changelog.json from the git history of src/data/tools.js
 * and src/data/craftApps.js (the Craft apps keep their versions there):
 * each day a tool went live or had its `version` bumped. Only tool ids,
 * versions and dates go in, nothing from commit messages or branches.
 *
 *   [{ date: '2026-10-13', changes: [{ id, type: 'added' | 'updated', version, from? }] }]
 *
 * Newest day first. Runs before dev and build. Needs the full history: a
 * shallow clone (CI, Cloudflare) is deepened first; without git the previous
 * file is kept, or an empty list written.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const OUT = join(ROOT, 'src', 'data', 'changelog.json');
const SOURCES = ['src/data/tools.js', 'src/data/craftApps.js'];

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** id -> version for the live tools in one revision of tools.js. */
function versions(source) {
  const map = new Map();
  for (const line of source.split('\n')) {
    const id = line.match(/\bid: '([^']+)'/)?.[1];
    const version = line.match(/\bversion: '([^']+)'/)?.[1];
    if (id && version) map.set(id, version);
  }
  return map;
}

function history() {
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') {
    try {
      git('fetch', '--unshallow', '--quiet');
    } catch {
      console.warn('build-changelog: shallow clone could not be deepened; the changelog starts where the history does');
    }
  }
  const commits = git('log', '--first-parent', '--reverse', '--format=%H %cI', '--', ...SOURCES).trim().split('\n').filter(Boolean);
  // A file missing from a revision (craftApps.js before it existed) has no tools.
  const read = (hash, file) => {
    try {
      return git('show', `${hash}:${file}`);
    } catch {
      return '';
    }
  };

  const days = new Map();
  let previous = new Map();
  for (const commit of commits) {
    const [hash, when] = commit.split(' ');
    const current = versions(SOURCES.map((file) => read(hash, file)).join('\n'));
    const date = when.slice(0, 10);
    const day = days.get(date) ?? new Map();
    for (const [id, version] of current) {
      const before = previous.get(id);
      if (before === version) continue;
      // Several bumps on one day read as one: from the first old version to the last new one.
      const seen = day.get(id);
      if (seen) seen.version = version;
      else day.set(id, before ? { id, type: 'updated', version, from: before } : { id, type: 'added', version });
    }
    if (day.size) days.set(date, day);
    previous = current;
  }

  return [...days]
    .map(([date, changes]) => ({ date, changes: [...changes.values()].filter((c) => c.type === 'added' || c.from !== c.version) }))
    .filter((day) => day.changes.length)
    .reverse();
}

let days;
try {
  days = history();
} catch {
  console.warn('build-changelog: no git history; keeping the previous changelog');
  days = existsSync(OUT) ? null : [];
}

if (days) {
  const json = `${JSON.stringify(days, null, 2)}\n`;
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== json) writeFileSync(OUT, json);
  console.log(`build-changelog: ${days.length} days, ${days.reduce((n, d) => n + d.changes.length, 0)} changes`);
}
