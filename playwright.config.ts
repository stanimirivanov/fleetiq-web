import { defineConfig } from '@playwright/test';

const labs = process.env.LABS === '1';
const matrix = !labs && process.env.MATRIX === '1';
const targets = labs
  ? ['evaluations/react', 'evaluations/solid']
  : ['apps/workspace', 'apps/studio'];
export default defineConfig({
  testDir: './tests/browser',
  testMatch: labs
    ? 'compare.spec.ts'
    : '{workspace,session,catalogue,traction,studio}.spec.ts',
  ...(matrix
    ? {
        grep: /release matrix/,
        projects: [
          { name: 'chromium', use: { browserName: 'chromium' as const } },
          { name: 'firefox', use: { browserName: 'firefox' as const } },
          { name: 'webkit', use: { browserName: 'webkit' as const } },
        ],
      }
    : {}),
  workers: 1,
  use: {
    viewport: { width: 1366, height: 768 },
    baseURL: 'http://127.0.0.1:45262',
  },
  webServer: targets.map((root, i) => {
    const port = labs ? 45260 + i : 45262 + i;
    return {
      command: `pnpm exec vite preview ${root} --host 127.0.0.1 --port ${port} --strictPort`,
      url: `http://127.0.0.1:${port}${root === 'apps/studio' ? '/studio/' : '/'}`,
    };
  }),
});
