import { defineConfig } from 'vite';
import workspace from '../workspace/vite.config.ts';
export default defineConfig({ ...workspace, base: '/studio/' });
