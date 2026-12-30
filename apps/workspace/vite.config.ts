import { defineConfig } from 'vite';
import solid from 'vite-plugin-solid';
export default defineConfig({
  plugins: [
    solid(),
    {
      name: 'workspace-boundary',
      apply: 'build',
      generateBundle() {
        for (const id of this.getModuleIds()) {
          if (
            /\/(evaluations|scenarios|tests|react|react-dom|uplot)\//.test(
              id.replaceAll('\\', '/'),
            )
          )
            this.error('Forbidden workspace dependency ' + id);
        }
      },
    },
  ],
  build: { sourcemap: false },
  publicDir: false,
});
