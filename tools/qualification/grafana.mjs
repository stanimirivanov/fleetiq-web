import { realpathSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { random } from './issuer.mjs';
import { docker } from './local.mjs';

const grafana =
  'grafana/grafana@sha256:5733544633c2af3000acf7cb689848aaa9a87f8562d15e3f27b3f0f1341263a7';
const driver =
  'mcr.microsoft.com/playwright:v1.64.1-noble@sha256:47b510dd9230bf0b9bfc9b20102241e577ea7a99334ab4c3ca19f19770e9b8ea';

function cleanup(name) {
  const exists = () =>
    docker([
      'ps',
      '-a',
      '--filter',
      'name=^/' + name + '$',
      '--format',
      '{{.Names}}',
    ]) === name;
  if (exists()) docker(['rm', '-f', name]);
  if (exists()) throw Error('Grafana exercise container still present');
}

export function qualifyGrafana(layouts) {
  const board = 'web-grafana-' + random().slice(0, 16);
  const browser = board + '-browser';
  const env = { GF_SECURITY_ADMIN_PASSWORD: random() };
  const common = [
    'run',
    '--rm',
    '--pull=never',
    '--log-driver',
    'none',
    '--cap-drop',
    'ALL',
    '--security-opt=no-new-privileges',
    '-e',
    'GF_SECURITY_ADMIN_PASSWORD',
  ];
  // Use the locked client and matching browser from Web. Only the OS libraries come from the driver image.
  const path = chromium.executablePath();
  const shell = path.replace(
    /\/chromium-(\d+)\/.+$/,
    '/chromium_headless_shell-$1',
  );
  if (path === shell)
    throw Error('Expected the Linux Playwright browser cache');
  const script = fileURLToPath(
    new URL('./grafana-browser.mjs', import.meta.url),
  );
  if (!Array.isArray(layouts) || layouts.length !== 2)
    throw Error('Expected both published layouts');
  try {
    docker(
      [
        ...common,
        '--name',
        board,
        '--detach',
        '--network',
        'none',
        '--tmpfs',
        '/var/lib/grafana:uid=472,gid=0',
        '-e',
        'GF_SERVER_HTTP_ADDR=127.0.0.1',
        '-e',
        'GF_USERS_ALLOW_SIGN_UP=false',
        '-e',
        'GF_ANALYTICS_REPORTING_ENABLED=false',
        '-e',
        'GF_ANALYTICS_CHECK_FOR_UPDATES=false',
        '-e',
        'GF_PLUGINS_PREINSTALL_DISABLED=true',
        grafana,
      ],
      env,
    );
    const result = docker(
      [
        ...common,
        '--name',
        browser,
        '-i',
        '--network',
        'container:' + board,
        '--shm-size=512m',
        '--user',
        process.getuid() + ':' + process.getgid(),
        '-e',
        'PLAYWRIGHT_BROWSERS_PATH=/browser',
        '-e',
        'CAPTURE=' + (process.env.CAPTURE ? 'yes' : ''),
        '-v',
        realpathSync(shell) + ':/browser/' + basename(shell) + ':ro',
        '-v',
        realpathSync('node_modules') + ':/work/node_modules:ro',
        '-v',
        script + ':/work/test.mjs:ro',
        driver,
        'node',
        '/work/test.mjs',
      ],
      env,
      JSON.stringify(layouts),
    );
    const { version, queries, captures } = JSON.parse(result);
    if (process.env.CAPTURE)
      for (const [i, value] of captures.entries())
        writeFileSync(
          join(process.env.CAPTURE, `grafana-r${i + 1}.png`),
          Buffer.from(value, 'base64'),
        );
    console.log(
      'Grafana',
      version,
      'imported, rendered and removed two layouts. Data requests',
      queries,
    );
  } catch (error) {
    const source = error.stderr?.match(/test\.mjs:\d+:\d+/);
    if (source) console.error('Grafana browser check failed at', source[0]);
    throw error;
  } finally {
    try {
      cleanup(browser);
    } finally {
      cleanup(board);
    }
  }
  console.log('Removed isolated Grafana and driver.');
}
