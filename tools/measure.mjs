import { readdirSync, readFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const names = ['react', 'solid'];
const servers = [];
const browser = await chromium.launch();
const viewport = { width: 1366, height: 768 };
async function trial(name, url, steps) {
  const page = await browser.newPage({ viewport });
  try {
    const cdp = await page.context().newCDPSession(page);
    const heap = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      return Math.round(
        (await cdp.send('Runtime.getHeapUsage')).usedSize / 1024,
      );
    };
    await page.goto(url);
    const ready = await page.evaluate(async () => {
      if (
        document.querySelectorAll('canvas').length !== 20 ||
        document.querySelectorAll('dd').length !== 100
      )
        throw Error('Missing panels');
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      return Math.round(performance.now());
    });
    const before = await heap();
    const samples = await page.evaluate(async (count) => {
      const next = [...document.querySelectorAll('button')].find(
        (b) => b.textContent === 'Next second',
      );
      const result = [];
      for (let i = 0; i < count; i++) {
        const start = performance.now();
        next.click();
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        if (
          document.querySelectorAll(`article[data-time="${60 + i}"]`).length !==
            20 ||
          document.querySelectorAll('dd').length !== 100
        )
          throw Error('Incomplete step');
        result.push(performance.now() - start);
      }
      return result.sort((a, b) => a - b);
    }, steps);
    const after = await heap();
    const p = (f) => Math.round(samples[Math.ceil(f * steps) - 1] * 10) / 10;
    return { name, ready, p50: p(0.5), p95: p(0.95), before, after };
  } finally {
    await page.close();
  }
}
try {
  console.log(browser.version(), process.version, cpus()[0]?.model, viewport);
  for (const name of names) {
    const root = 'evaluations/' + name;
    const assets = root + '/dist/assets/';
    const js = readdirSync(assets)
      .filter((s) => s.endsWith('.js'))
      .map((file) => readFileSync(assets + file));
    console.log(
      name,
      'JS bytes',
      js.reduce((n, b) => n + b.length, 0),
      'gzip',
      js.reduce((n, b) => n + gzipSync(b).length, 0),
    );
    const server = await preview({
      root,
      preview: {
        host: '127.0.0.1',
        port: 45280 + servers.length,
        strictPort: true,
      },
    });
    servers.push(server);
    await trial(name, server.resolvedUrls.local[0], 5);
  }
  for (let i = 0; i < 6; i++)
    for (const j of [i % 2, 1 - (i % 2)]) {
      console.log(
        JSON.stringify(
          await trial(names[j], servers[j].resolvedUrls.local[0], 60),
        ),
      );
    }
} finally {
  await browser.close();
  await Promise.all(servers.map((s) => s.close()));
}
