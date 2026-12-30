import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { createServer as socket } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { random } from './issuer.mjs';

export const image =
  'postgres@sha256:1a0c23d53c1ad77468c8653fa6eed4f4105cfbef9e6f027bc1dfeb16949a8c29';
export function run(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    timeout: 60000,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  }).trim();
}
export function trust(home) {
  const output = (...args) => run('openssl', args, { cwd: home });
  output(
    'req',
    '-new',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-x509',
    '-days',
    '1',
    '-subj',
    '/CN=Temporary Web CA',
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-keyout',
    'root.key',
    '-out',
    'ca.crt',
  );
  output(
    'req',
    '-new',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-subj',
    '/CN=local',
    '-keyout',
    'server.key',
    '-out',
    'server.csr',
  );
  writeFileSync(
    `${home}/ext`,
    'subjectAltName=IP:127.0.0.1,IP:127.0.0.2\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n',
  );
  output(
    'x509',
    '-req',
    '-in',
    'server.csr',
    '-CA',
    'ca.crt',
    '-CAkey',
    'root.key',
    '-CAcreateserial',
    '-days',
    '1',
    '-extfile',
    'ext',
    '-out',
    'server.crt',
  );
  const db = `${home}/.pki/nssdb`;
  mkdirSync(db, { recursive: true });
  run('certutil', ['-N', '--empty-password', '-d', `sql:${db}`]);
  run('certutil', [
    '-A',
    '-d',
    `sql:${db}`,
    '-n',
    'Temporary Web CA',
    '-t',
    'C,,',
    '-i',
    `${home}/ca.crt`,
  ]);
  return {
    key: readFileSync(`${home}/server.key`),
    cert: readFileSync(`${home}/server.crt`),
  };
}
export function docker(args, env = {}, input) {
  return run('docker', ['--host', 'unix:///var/run/docker.sock', ...args], {
    env: { PATH: process.env.PATH, ...env },
    ...(input ? { input, stdio: 'pipe' } : {}),
  });
}
export async function database(name) {
  const password = random();
  docker(
    [
      'run',
      '--rm',
      '--detach',
      '--pull=never',
      '--name',
      name,
      '--env',
      'POSTGRES_PASSWORD',
      '--tmpfs',
      '/var/lib/postgresql:rw',
      '--publish',
      '127.0.0.1::5432',
      image,
    ],
    { POSTGRES_PASSWORD: password },
  );
  const address = docker(['port', name, '5432/tcp']);
  if (!/^127\.0\.0\.1:\d+$/.test(address))
    throw Error('Database was not isolated');
  for (let i = 0; i < 60; i++) {
    try {
      docker(['exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']);
      return `postgres://postgres:${password}@${address}/postgres`;
    } catch {
      await delay(250);
    }
  }
  throw Error('Database startup timed out');
}
export async function listen(server, host) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}
export async function port() {
  const s = socket();
  const value = await listen(s, '127.0.0.1');
  await new Promise((resolve) => s.close(resolve));
  return value;
}
export function gateway(tls, backend, assets) {
  return createServer(tls, (req, res) => {
    if (req.url.startsWith('/api/v1/')) {
      const upstream = request(
        {
          hostname: '127.0.0.1',
          port: backend,
          path: req.url,
          headers: req.headers,
          method: req.method,
        },
        (reply) => {
          res.writeHead(reply.statusCode, reply.headers);
          reply.pipe(res);
        },
      );
      upstream.on('error', () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      req.pipe(upstream);
      return;
    }
    const studio = req.url.startsWith('/studio/');
    const app = studio ? 'studio' : 'workspace';
    const resource = studio ? req.url.slice('/studio'.length) : req.url;
    if (resource !== '/' && !/^\/assets\/[\w.-]+\.(js|css|svg)$/.test(resource))
      return res.writeHead(404).end();
    const path = resource === '/' ? '/index.html' : resource;
    const mime = {
      html: 'text/html',
      css: 'text/css',
      js: 'text/javascript',
      svg: 'image/svg+xml',
    };
    try {
      const contents = assets
        ? assets(app, path.slice(1))
        : readFileSync(`apps/${app}/dist${path}`);
      if (!contents) return res.writeHead(404).end();
      res.writeHead(200, {
        'Content-Type': mime[path.split('.').at(-1)],
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Frame-Options': 'DENY',
      });
      res.end(contents);
    } catch {
      res.writeHead(404).end();
    }
  });
}
