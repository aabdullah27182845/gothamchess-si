import { defineConfig } from 'vite';
export default defineConfig({
  appType: 'mpa',
  build: { chunkSizeWarningLimit: 900, rollupOptions: { input: ['index.html', 'takeover/index.html', 'system-card/index.html', 'handover/index.html', '404.html'] } },
});
