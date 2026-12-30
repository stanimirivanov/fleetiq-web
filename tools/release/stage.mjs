import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { products, stage } from './bundle.mjs';

const [source, destination] = process.argv.slice(2);
assert.match(source, /^[a-f0-9]{40}$/);
const out = resolve(destination);
const temp = mkdtempSync(join(tmpdir(), 'fleetiq-build-'));
try {
  const archive = execFileSync('git', ['archive', '--format=tar', source], {
    maxBuffer: 32 * 1024 * 1024,
  });
  execFileSync('tar', ['-x', '-C', temp], { input: archive });
  const pin = readFileSync(join(temp, 'tools/check-contract.mjs'), 'utf8');
  const platform = pin.match(
    /fleetiq-platform ([a-f0-9]{40}) contracts\//,
  )?.[1];
  const contract = pin.match(/'([a-f0-9]{64})'/)?.[1];
  for (const args of [['install', '--frozen-lockfile'], ['build']]) {
    execFileSync('pnpm', args, { cwd: temp, stdio: ['ignore', 2, 2] });
  }
  mkdirSync(out);
  const result = {};
  for (const app of products) {
    result[app] = stage(join(temp, 'apps', app, 'dist'), join(out, app), app, {
      source,
      platform,
      contract,
    });
  }
  console.log(JSON.stringify(result));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
