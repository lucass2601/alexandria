import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react()],
    resolve: {
      // Vendored, unchanged copy of foliate-js (vendor/foliate-js/README.md).
      alias: { 'foliate-js': resolve('vendor/foliate-js') },
    },
  },
});
