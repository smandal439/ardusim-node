import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATIC_DIRS = ['js', 'Examples', 'img', 'docs', 'circuits'];
const STATIC_FILES = ['manifest.json', 'sw.js'];

/**
 * Copy legacy classic-script folders & static data files into dist/ on build,
 * and map /remote -> /remote.html during vite dev.
 */
function ardusimAssetsPlugin() {
  return {
    name: 'ardusim-legacy-assets',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === '/remote' || req.url?.startsWith('/remote?')) {
          req.url = req.url.replace(/^\/remote/, '/remote.html');
        }
        next();
      });
    },
    closeBundle() {
      const distDir = path.resolve(__dirname, 'dist');
      if (!fs.existsSync(distDir)) return;
      for (const dir of STATIC_DIRS) {
        const src = path.resolve(__dirname, dir);
        const dest = path.join(distDir, dir);
        if (fs.existsSync(src)) {
          fs.cpSync(src, dest, { recursive: true, force: true });
        }
      }
      for (const file of STATIC_FILES) {
        const src = path.resolve(__dirname, file);
        const dest = path.join(distDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
        }
      }
    },
  };
}

export default defineConfig({
  root: __dirname,
  plugins: [ardusimAssetsPlugin()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/radio': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3000',
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        remote: path.resolve(__dirname, 'remote.html'),
      },
    },
  },
});
