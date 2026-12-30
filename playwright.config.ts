import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: { viewport: { width: 1366, height: 768 } },
  webServer: ['react', 'solid'].map((name, i) => ({
    command: `pnpm exec vite preview evaluations/${name} --host 127.0.0.1 --port ${45260 + i} --strictPort`,
    url: `http://127.0.0.1:${45260 + i}`,
  })),
});
