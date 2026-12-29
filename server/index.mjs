import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import helmet from 'helmet';

import { getConfig } from './config.mjs';
import { createProjectStore } from './db.mjs';
import { createCompileRouter } from './routes/compile.mjs';
import { createExamplesRouter } from './routes/examples.mjs';
import { createHttpProxyRouter } from './routes/httpProxy.mjs';
import { createProjectsRouter } from './routes/projects.mjs';
import { createRadioRouter } from './routes/radio.mjs';
import { ensureTLSCert } from './tls.mjs';
import { createEsp32QemuHub } from './ws/esp32Qemu.mjs';
import { createRemoteWebSocketHub } from './ws/remote.mjs';
import { PROJECT_LIMITS } from '../shared/projectSchema.mjs';

const BLOCKED_PREFIXES = [
  '/server',
  '/shared',
  '/src',
  '/node_modules',
  '/data',
  '/.git',
  '/radio',
  '/package.json',
  '/package-lock.json',
  '/vite.config.mjs',
  '/eslint.config.js',
  '/server.js',
  '/.env',
];

export function getLanIp() {
  try {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) return net.address;
      }
    }
  } catch {
    // Fallback below
  }
  return '127.0.0.1';
}

function isBlockedPath(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return true;
  }
  const lower = decoded.toLowerCase();
  return BLOCKED_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(prefix + '/'));
}

/**
 * Create the configured Express app and backing SQLite store.
 */
export function createApp(overrides = {}) {
  const config = getConfig(overrides);
  const store = createProjectStore(config.dbFile);
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
    }),
  );

  app.use((req, res, next) => {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  // Parse JSON bodies (2 MB limit matching PROJECT_LIMITS)
  app.use(express.json({ limit: PROJECT_LIMITS.maxBodyBytes, strict: false }));

  // Handle malformed JSON / oversized body errors cleanly
  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request body too large' });
    }
    return next(err);
  });

  // Health & host discovery
  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      name: 'ardusim',
      runtime: 'node-express-vite',
      uptime: process.uptime(),
      time: new Date().toISOString(),
    });
  });

  app.get('/api/host', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({
      ip: getLanIp(),
      port: config.port,
      httpsPort: config.enableHttps ? config.httpsPort : null,
      wsPath: '/ws/remote',
    });
  });

  // API routes
  app.use('/api/projects', createProjectsRouter(store, { writeRateLimitMax: overrides.writeRateLimitMax }));
  app.use('/api/examples', createExamplesRouter(config.examplesDir));
  const compileCacheDir = overrides.compileCacheDir || path.join(config.dataDir, 'compile-cache');
  const compileRouter = createCompileRouter({
    arduinoCliBin: overrides.arduinoCliBin,
    runCli: overrides.runCli,
    compileRateLimitMax: overrides.compileRateLimitMax,
    cacheDir: compileCacheDir,
    flashDir: overrides.flashDir,
    qemuXtensaBin: overrides.qemuXtensaBin,
    qemuRiscv32Bin: overrides.qemuRiscv32Bin,
  });
  app.use('/api/compile', compileRouter);
  app.use('/api/http-proxy', createHttpProxyRouter({ proxyRateLimitMax: overrides.proxyRateLimitMax }));

  // Radio streaming routes (Node.js replacement for Python radio_server.py)
  const radioRouter = createRadioRouter(config.radioDir);
  app.use('/api/radio', radioRouter);
  app.use('/radio', radioRouter);

  // Unknown /api route
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Unknown API route' });
  });

  // Block sensitive internal paths regardless of casing
  app.use((req, res, next) => {
    if (isBlockedPath(req.path)) {
      return res.status(404).json({ error: 'Not found' });
    }
    return next();
  });

  // Prefer built Vite output (dist/) when available, else serve project root
  const hasDist = fs.existsSync(path.join(config.distDir, 'index.html'));
  const staticRoot = hasDist ? config.distDir : config.root;

  app.get('/remote', (_req, res) => {
    const remoteHtml = path.join(staticRoot, 'remote.html');
    if (!fs.existsSync(remoteHtml)) {
      return res.status(404).json({ error: 'Not found' });
    }
    return res.sendFile(remoteHtml);
  });

  app.use(
    express.static(staticRoot, {
      etag: true,
      lastModified: true,
      setHeaders(res, filePath) {
        if (filePath.endsWith('.html') || filePath.endsWith('.json')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return { app, config, store, flashStore: compileRouter.flashStore };
}

/**
 * Start HTTP (+ optional HTTPS) server with the WebSocket remote & ESP32 QEMU hubs attached.
 */
export async function startServer(overrides = {}) {
  const { app, config, store, flashStore } = createApp(overrides);
  const wsHub = createRemoteWebSocketHub();
  const esp32Hub = createEsp32QemuHub({
    flashStore,
    resolveQemuBinary: overrides.resolveQemuBinary,
    spawn: overrides.qemuSpawn,
  });

  const httpServer = http.createServer(app);
  httpServer.requestTimeout = 600_000;
  wsHub.attachServer(httpServer);
  esp32Hub.attachServer(httpServer);

  await new Promise((resolve) => {
    httpServer.listen(config.port, config.host, resolve);
  });

  const actualPort = httpServer.address().port;
  const lanIp = getLanIp();

  let httpsServer = null;
  if (config.enableHttps) {
    try {
      const tlsCert = ensureTLSCert(config.certFile, config.keyFile);
      httpsServer = https.createServer(tlsCert, app);
      wsHub.attachServer(httpsServer);
      esp32Hub.attachServer(httpsServer);
      await new Promise((resolve, reject) => {
        httpsServer.once('error', reject);
        httpsServer.listen(config.httpsPort, config.host, resolve);
      });
    } catch (err) {
      httpsServer = null;
      if (!overrides.quiet) {
        console.log(`  [TLS] HTTPS unavailable: ${err.message}`);
      }
    }
  }

  if (!overrides.quiet) {
    console.log(`\n  ArduSim Node.js Server (Express + Vite + WS)`);
    console.log(`  Local:   http://localhost:${actualPort}`);
    console.log(`  Network: http://${lanIp}:${actualPort}`);
    if (httpsServer) {
      const actualHttpsPort = httpsServer.address().port;
      console.log(`  HTTPS:   https://${lanIp}:${actualHttpsPort}`);
    }
    console.log(`  WS Hub:  ws://localhost:${actualPort}/ws/remote`);
    console.log(`  ESP32:   ws://localhost:${actualPort}/ws/esp32`);
    console.log(`  Radio:   http://localhost:${actualPort}/radio\n`);
  }

  async function close() {
    wsHub.close();
    esp32Hub.close();
    flashStore?.cleanup();
    await new Promise((resolve) => httpServer.close(resolve));
    if (httpsServer) {
      await new Promise((resolve) => httpsServer.close(resolve));
    }
    store.close();
  }

  return { app, config, store, httpServer, httpsServer, wsHub, esp32Hub, port: actualPort, close };
}

// Only auto-start when executed directly (not when imported by tests)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
