import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { get, createServer as https } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gateway, listen, trust } from '../qualification/local.mjs';
import { products, verify } from './bundle.mjs';

function release(dir, workspace, studio) {
  const pair = {
    workspace: verify(join(dir, 'workspace'), 'workspace', workspace),
    studio: verify(join(dir, 'studio'), 'studio', studio),
  };
  for (const key of ['source', 'platform', 'contract'])
    assert.equal(pair.workspace.manifest[key], pair.studio.manifest[key]);
  return pair;
}
const old = release(...process.argv.slice(2, 5));
const next = release(...process.argv.slice(5, 8));
assert.notEqual(old.workspace.manifest.source, next.workspace.manifest.source);
assert.equal(old.workspace.manifest.contract, next.workspace.manifest.contract);
for (const app of products)
  assert(
    !old[app].files.get('index.html').equals(next[app].files.get('index.html')),
  );

const active = { ...old };
const home = mkdtempSync(join(tmpdir(), 'fleetiq-routing-'));
const servers = [];
async function serve(server, host = '127.0.0.1') {
  servers.push(server);
  return { host, port: await listen(server, host) };
}
try {
  const tls = trust(home);
  const ca = readFileSync(join(home, 'ca.crt'));
  const original = await serve(
    https(tls, (req, res) => {
      if (req.url === '/') res.end('existing landing');
      else res.writeHead(404).end();
    }),
    '127.0.0.2',
  );
  const api = await serve(
    createServer((req, res) => {
      if (req.url === '/api/v1/auth/session')
        res.writeHead(401).end('session required');
      else res.writeHead(404).end();
    }),
  );
  const site = await serve(
    gateway(tls, api.port, (app, key) => active[app].files.get(key)),
  );
  async function read(origin, path, status) {
    const { headers, body, code } = await new Promise((resolve, reject) => {
      get({ ...origin, ca, path, agent: false, timeout: 5000 }, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            headers: res.headers,
            code: res.statusCode,
            body: Buffer.concat(chunks),
          }),
        );
        res.on('error', reject);
      })
        .on('error', reject)
        .on('timeout', function () {
          this.destroy(Error('timeout'));
        });
    });
    assert.equal(code, status, path);
    if (origin === site && status === 200) {
      assert.match(
        headers['content-security-policy'],
        /frame-ancestors 'none'/,
      );
      assert.equal(headers['x-content-type-options'], 'nosniff');
      assert.equal(headers['x-frame-options'], 'DENY');
      assert.equal(headers['referrer-policy'], 'no-referrer');
      assert.equal(headers['cache-control'], 'no-store');
    }
    return body;
  }
  async function check(workspace, studio) {
    for (const artifact of [workspace, studio]) {
      const root = artifact.manifest.path;
      for (const [key, bytes] of artifact.files) {
        const url = root + (key === 'index.html' ? '' : key);
        assert((await read(site, url, 200)).equals(bytes), url);
      }
    }
    assert.equal(String(await read(original, '/', 200)), 'existing landing');
    await read(original, '/studio/', 404);
    await read(original, '/api/v1/auth/session', 404);
    assert.equal(
      String(await read(site, '/api/v1/auth/session', 401)),
      'session required',
    );
    for (const path of [
      '/studio/api/v1/auth/session',
      '/unknown',
      '/assets/../index.html',
      '/studio/manifest.json',
      '/api/v1/unknown',
    ])
      await read(site, path, 404);
  }
  await check(old.workspace, old.studio);
  active.workspace = next.workspace;
  await check(next.workspace, old.studio);
  active.studio = next.studio;
  await check(next.workspace, next.studio);
  active.workspace = old.workspace;
  await check(old.workspace, next.studio);
  active.studio = old.studio;
  await check(old.workspace, old.studio);
  console.log(
    'Verified five HTTPS selections, API separation, headers and restoration',
    old.workspace.manifest.source,
    next.workspace.manifest.source,
  );
} finally {
  for (const server of servers) server.close();
  rmSync(home, { recursive: true, force: true });
}
