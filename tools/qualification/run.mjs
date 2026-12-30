import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { exercise } from './exercise.mjs';
import { authority, client, issuer, random } from './issuer.mjs';
import {
  database,
  docker,
  gateway,
  listen,
  port,
  run,
  trust,
} from './local.mjs';

if (!process.env.FLEETIQ_TEST_SERVER)
  throw Error(
    'Set FLEETIQ_TEST_SERVER to the local server executable. See docs/architecture/qualification.md.',
  );
const grafana = process.argv.includes('--grafana');
const capacity =
  process.argv.includes('--capacity') || process.argv.includes('--soak');
const binary = realpathSync(process.env.FLEETIQ_TEST_SERVER);
const name = `web-qualification-${random().slice(0, 16)}`;
process.umask(0o077);
const home = mkdtempSync(`${tmpdir()}/web-run-`);
const env = { HOME: home, PATH: process.env.PATH, TMPDIR: home };
let web,
  idp,
  server,
  browser,
  stage = 'setup';
function ownedContainer() {
  return (
    docker([
      'ps',
      '-a',
      '--filter',
      `name=^/${name}$`,
      '--format',
      '{{.Names}}',
    ]) === name
  );
}
function cleanup() {
  if (server && server.exitCode === null) server.kill();
  try {
    if (ownedContainer()) docker(['rm', '-f', name]);
    if (ownedContainer()) throw Error('Container still present');
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  console.log('Removed isolated database and browser trust.');
}
process.once('exit', cleanup);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => process.exit(1));

try {
  if (capacity) {
    const deadline = setTimeout(
      () => {
        console.error('Capacity exercise timed out');
        process.exit(1);
      },
      process.argv.includes('--soak') ? 25 * 3600000 : 10 * 60000,
    );
    deadline.unref();
  }
  const tls = trust(home);
  const bind = await port();
  const secret = random();
  web = gateway(tls, bind);
  const origin = `https://127.0.0.1:${await listen(web, '127.0.0.1')}`;
  idp = createServer(tls);
  const provider = `https://127.0.0.2:${await listen(idp, '127.0.0.2')}`;
  idp.on('request', issuer(provider, origin, secret, capacity));
  stage = 'database';
  const DATABASE_URL = await database(name);
  stage = 'bootstrap';
  run(binary, ['bootstrap-platform-operator'], {
    env: {
      ...env,
      DATABASE_URL,
      FLEETIQ_BOOTSTRAP_ACTOR_ID: 'installer',
      FLEETIQ_BOOTSTRAP_AUTHORITY_ID: authority,
      FLEETIQ_BOOTSTRAP_EXTERNAL_SUBJECT: 'installer',
    },
  });
  stage = 'platform';
  server = spawn(binary, ['serve'], {
    env: {
      ...env,
      DATABASE_URL,
      FLEETIQ_BIND_ADDRESS: `127.0.0.1:${bind}`,
      FLEETIQ_BROWSER_ORIGIN: origin,
      FLEETIQ_OIDC_ISSUER: provider,
      FLEETIQ_OIDC_CLIENT_ID: client,
      FLEETIQ_OIDC_CLIENT_SECRET: secret,
      FLEETIQ_OIDC_IDENTITY_AUTHORITY: authority,
      FLEETIQ_OIDC_ADDITIONAL_CA_BUNDLE: `${home}/ca.crt`,
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error('Server exited');
    const result = await fetch(
      `http://127.0.0.1:${bind}/api/v1/auth/session`,
    ).catch(() => undefined);
    if (result?.status === 401) break;
    if (i === 99) throw Error('Session handler unavailable');
    await delay(200);
  }
  stage = 'browser';
  browser = await chromium.launch({ env });
  console.log(
    'Chromium',
    browser.version(),
    'server SHA-256',
    createHash('sha256').update(readFileSync(binary)).digest('hex'),
  );
  stage = 'journey';
  const layouts = await exercise(
    browser,
    origin,
    (fixture = 'traction') => {
      if (
        ![
          'traction',
          'equipment',
          'delayed',
          'load',
          'update',
          'incident',
          'distribution',
        ].includes(fixture)
      )
        throw Error('Unknown fixture');
      stage = 'synthetic history';
      docker(
        [
          'exec',
          '-i',
          name,
          'psql',
          '-X',
          '-U',
          'postgres',
          '-v',
          'ON_ERROR_STOP=1',
        ],
        {},
        readFileSync(new URL(`./${fixture}.sql`, import.meta.url)),
      );
      stage = 'current projection';
      run(binary, ['rebuild-current'], {
        env: {
          ...env,
          DATABASE_URL,
          FLEETIQ_PROJECTION_REBUILD_TENANT: 'north',
        },
      });
      stage = 'dashboard journey';
    },
    capacity
      ? process.argv.includes('--soak')
        ? 'soak'
        : 'capacity'
      : grafana || process.argv.includes('--distribution')
        ? 'distribution'
        : process.argv.includes('--equipment')
          ? 'equipment'
          : process.argv.includes('--studio')
            ? 'studio'
            : 'viewer',
  );
  if (grafana) {
    stage = 'isolated Grafana import';
    const { qualifyGrafana } = await import('./grafana.mjs');
    qualifyGrafana(layouts);
  }
  console.log('Qualification passed');
} catch (error) {
  console.error(
    'Qualification stopped during',
    stage,
    error.code ?? error.name,
    error.status ?? '',
  );
  console.error(
    error.stack
      ?.split('\n')
      .filter((line) => line.includes('/tools/qualification/'))
      .map((line) => line.split('/tools/qualification/').at(-1))
      .join(' '),
  );
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const stopped = once(server, 'exit');
    server.kill();
    await stopped;
  }
  for (const service of [web, idp]) {
    service?.close();
    service?.closeAllConnections();
  }
}
