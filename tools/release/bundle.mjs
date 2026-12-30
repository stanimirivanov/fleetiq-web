import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export const products = ['workspace', 'studio'];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
function names(dir) {
  assert(lstatSync(dir).isDirectory());
  return readdirSync(dir).sort();
}
function read(file) {
  assert(lstatSync(file).isFile());
  return readFileSync(file);
}

// Keep only validated bytes in memory. Serving never reopens a path supplied
// by a manifest or request.
function inspect(root, product, { source, platform, contract }) {
  assert(products.includes(product));
  for (const id of [source, platform]) assert.match(id, /^[a-f0-9]{40}$/);
  assert.match(contract, /^[a-f0-9]{64}$/);
  const path = product === 'studio' ? '/studio/' : '/';
  assert.deepEqual(names(root), ['assets', 'index.html']);
  const files = new Map([['index.html', read(join(root, 'index.html'))]]);
  const assets = names(join(root, 'assets'));
  assert.equal(assets.length, 2);
  for (const ext of ['css', 'js']) {
    const name = assets.find((n) => n.endsWith('.' + ext));
    assert.match(name, /^index-[\w-]+\.(js|css)$/);
    const key = 'assets/' + name;
    files.set(key, read(join(root, key)));
  }
  const links = [
    ...files
      .get('index.html')
      .toString()
      .matchAll(/(?:src|href)="([^"]+)"/g),
  ]
    .map((m) => m[1])
    .sort();
  assert.deepEqual(
    links,
    assets.map((name) => path + 'assets/' + name),
  );
  const entries = Array.from(files, ([file, bytes]) => {
    assert(bytes.length > 0);
    return { file, size: bytes.length, sha256: hash(bytes) };
  });
  return {
    files,
    manifest: { product, path, source, platform, contract, entries },
  };
}
export function stage(input, dir, product, pin) {
  const { files, manifest } = inspect(input, product, pin);
  mkdirSync(dir);
  mkdirSync(join(dir, 'files/assets'), { recursive: true });
  for (const [key, bytes] of files)
    writeFileSync(join(dir, 'files', key), bytes, { flag: 'wx' });
  const json = JSON.stringify(manifest, null, 2) + '\n';
  writeFileSync(join(dir, 'manifest.json'), json, { flag: 'wx' });
  const digest = hash(json);
  verify(dir, product, digest);
  return digest;
}
export function verify(dir, product, digest) {
  assert.deepEqual(names(dir), ['files', 'manifest.json']);
  const bytes = read(join(dir, 'manifest.json'));
  assert.equal(hash(bytes), digest, 'untrusted manifest');
  const manifest = JSON.parse(bytes);
  const result = inspect(join(dir, 'files'), product, manifest);
  assert.deepEqual(result.manifest, manifest);
  return result;
}
