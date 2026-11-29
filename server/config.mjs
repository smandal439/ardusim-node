import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = path.resolve(__dirname, '..');

/**
 * Resolve runtime configuration from environment variables and optional overrides.
 */
export function getConfig(overrides = {}) {
  const root = overrides.root || DEFAULT_ROOT;
  const dataDir = overrides.dataDir || path.join(root, 'data');
  return {
    root,
    distDir: overrides.distDir || path.join(root, 'dist'),
    dataDir,
    dbFile: overrides.dbFile || path.join(dataDir, 'ardusim.db'),
    examplesDir: overrides.examplesDir || path.join(root, 'Examples'),
    radioDir: overrides.radioDir || path.join(root, 'radio'),
    certFile: overrides.certFile || path.join(dataDir, 'ardusim-cert.pem'),
    keyFile: overrides.keyFile || path.join(dataDir, 'ardusim-key.pem'),
    port: overrides.port !== undefined ? Number(overrides.port) : (Number(process.env.PORT) || 3000),
    httpsPort: overrides.httpsPort !== undefined ? Number(overrides.httpsPort) : (Number(process.env.HTTPS_PORT) || 3443),
    host: overrides.host || process.env.HOST || '0.0.0.0',
    enableHttps: overrides.enableHttps !== undefined ? overrides.enableHttps : process.env.ENABLE_HTTPS !== 'false',
  };
}
