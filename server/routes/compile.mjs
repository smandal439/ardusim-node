import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { FIRMWARE_BOARDS, getFirmwareBoardConfig } from '../../shared/firmwareBoards.mjs';

const VALID_FQBN_RE = /^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+(?::[a-zA-Z0-9_=.,-]+)?$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_.-]+\.(ino|h|hpp|c|cpp)$/i;
const MAX_CACHE_ENTRIES = 64;
const COMPILE_TIMEOUT_MS = 30_000;

function defaultRunCli(bin, args, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { windowsHide: true });
    const stdoutChunks = [];
    const stderrChunks = [];
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
    }, timeoutMs);

    proc.stdout.on('data', (c) => stdoutChunks.push(c));
    proc.stderr.on('data', (c) => stderrChunks.push(c));

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      if (timedOut) {
        const err = new Error(`arduino-cli timed out after ${timeoutMs} ms`);
        err.code = 'ETIMEDOUT';
        err.stdout = stdout;
        err.stderr = stderr;
        return reject(err);
      }
      return resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function sanitizeCompileFiles(rawFiles, rawCode) {
  const out = {};
  if (rawFiles && typeof rawFiles === 'object' && !Array.isArray(rawFiles)) {
    for (const [name, content] of Object.entries(rawFiles)) {
      if (typeof name !== 'string' || typeof content !== 'string') continue;
      const clean = name.trim();
      if (!SAFE_FILENAME_RE.test(clean)) {
        throw new Error(`Invalid sketch filename: ${name}`);
      }
      if (content.length > 200_000) {
        throw new Error(`File ${clean} exceeds 200 KB limit`);
      }
      out[clean] = content;
    }
  }

  if (Object.keys(out).length === 0) {
    if (typeof rawCode !== 'string' || !rawCode.trim()) {
      throw new Error('Missing sketch code or files');
    }
    if (rawCode.length > 200_000) {
      throw new Error('Sketch exceeds 200 KB limit');
    }
    out['sketch.ino'] = rawCode;
  }

  const hasIno = Object.keys(out).some((f) => f.toLowerCase().endsWith('.ino'));
  if (!hasIno) {
    const firstKey = Object.keys(out)[0];
    out['sketch.ino'] = out[firstKey];
  }
  return out;
}

/**
 * Parse GCC / arduino-cli stderr lines into structured Monaco diagnostics.
 */
export function parseCompilerDiagnostics(stderrText, sketchDir = '') {
  const diagnostics = [];
  const lines = String(stderrText || '').split(/\r?\n/);
  const normDir = sketchDir ? path.resolve(sketchDir).toLowerCase() : '';

  for (const rawLine of lines) {
    const m = rawLine.match(/^(.+?):(\d+):(?:(\d+):)?\s*(error|fatal error|warning|note):\s*(.+)$/i);
    if (!m) continue;
    let file = m[1].trim();
    if (normDir && file.toLowerCase().startsWith(normDir)) {
      file = path.basename(file);
    } else {
      file = path.basename(file);
    }
    diagnostics.push({
      file,
      line: Math.max(1, parseInt(m[2], 10) || 1),
      column: Math.max(1, parseInt(m[3], 10) || 1),
      severity: m[4].toLowerCase().includes('error') ? 'error' : m[4].toLowerCase(),
      message: m[5].trim(),
    });
  }
  return diagnostics;
}

function parseCliJsonOutput(stdout) {
  const trimmed = String(stdout || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

/**
 * Express router for real firmware compilation via arduino-cli (/api/compile).
 */
export function createCompileRouter(options = {}) {
  const router = Router();
  const arduinoCliBin = options.arduinoCliBin || process.env.ARDUINO_CLI_PATH || 'arduino-cli';
  const runCli = options.runCli || defaultRunCli;
  const cache = new Map();

  const compileLimiter = rateLimit({
    windowMs: 60_000,
    max: options.compileRateLimitMax ?? 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'Compile rate limit exceeded. Try again shortly.' },
  });

  router.get('/status', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const ver = await runCli(arduinoCliBin, ['version', '--format', 'json'], 5000);
      if (ver.code !== 0) {
        return res.json({
          available: false,
          error: ver.stderr || 'arduino-cli exited non-zero',
          boards: FIRMWARE_BOARDS,
        });
      }
      const verJson = parseCliJsonOutput(ver.stdout);
      let cores = [];
      try {
        const coreRes = await runCli(arduinoCliBin, ['core', 'list', '--format', 'json'], 5000);
        const coreJson = parseCliJsonOutput(coreRes.stdout);
        if (Array.isArray(coreJson?.platforms)) cores = coreJson.platforms;
        else if (Array.isArray(coreJson)) cores = coreJson;
      } catch { /* ignore core list error */ }

      return res.json({
        available: true,
        version: verJson?.VersionString || ver.stdout.trim(),
        cores,
        boards: FIRMWARE_BOARDS,
      });
    } catch (err) {
      return res.json({
        available: false,
        missingToolchain: err?.code === 'ENOENT',
        error: err?.code === 'ENOENT'
          ? 'arduino-cli not found on PATH. Install arduino-cli and run `arduino-cli core install arduino:avr`.'
          : (err?.message || 'Unable to check arduino-cli'),
        boards: FIRMWARE_BOARDS,
      });
    }
  });

  router.post('/', compileLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ ok: false, error: 'Unsupported Media Type: expected application/json' });
    }

    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ ok: false, error: 'Invalid compile request body' });
    }

    const boardCfg = getFirmwareBoardConfig(body.board);
    const fqbn = typeof body.fqbn === 'string' && body.fqbn.trim()
      ? body.fqbn.trim()
      : (boardCfg ? boardCfg.fqbn : 'arduino:avr:uno');

    if (!VALID_FQBN_RE.test(fqbn)) {
      return res.status(400).json({ ok: false, error: `Invalid FQBN: ${fqbn}` });
    }

    let files;
    try {
      files = sanitizeCompileFiles(body.files, body.code);
    } catch (err) {
      return res.status(400).json({ ok: false, error: err.message });
    }

    const hash = crypto.createHash('sha256');
    hash.update(fqbn + '\n');
    for (const name of Object.keys(files).sort()) {
      hash.update(name + '\0' + files[name] + '\0');
    }
    const cacheKey = hash.digest('hex');

    if (cache.has(cacheKey)) {
      const cached = cache.get(cacheKey);
      return res.json({ ...cached, cached: true });
    }

    const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-build-'));
    const sketchDir = path.join(workRoot, 'sketch');
    const outDir = path.join(workRoot, 'out');
    fs.mkdirSync(sketchDir, { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });

    try {
      for (const [name, content] of Object.entries(files)) {
        const target = name.toLowerCase().endsWith('.ino') && name !== 'sketch.ino'
          ? 'sketch.ino'
          : name;
        fs.writeFileSync(path.join(sketchDir, target), content, 'utf8');
      }

      const cliRes = await runCli(
        arduinoCliBin,
        ['compile', '--fqbn', fqbn, '--output-dir', outDir, '--format', 'json', sketchDir],
        options.timeoutMs || COMPILE_TIMEOUT_MS,
      );

      const cliJson = parseCliJsonOutput(cliRes.stdout);
      const compilerOut = cliJson?.compiler_out || cliRes.stdout || '';
      const compilerErr = cliJson?.compiler_err || cliRes.stderr || '';
      const diagnostics = parseCompilerDiagnostics(compilerErr, sketchDir);

      if (cliRes.code !== 0 || cliJson?.success === false) {
        const firstDiag = diagnostics.find((d) => d.severity === 'error') || diagnostics[0];
        const summary = firstDiag
          ? `${firstDiag.file}:${firstDiag.line}: ${firstDiag.message}`
          : (compilerErr.trim() || cliJson?.error || 'Compilation failed');
        return res.status(400).json({
          ok: false,
          fqbn,
          error: summary,
          diagnostics,
          stdout: compilerOut,
          stderr: compilerErr,
        });
      }

      const outputs = fs.existsSync(outDir) ? fs.readdirSync(outDir) : [];
      const hexFile = outputs.find((f) => f.toLowerCase().endsWith('.ino.hex') || f.toLowerCase().endsWith('.hex'));
      const binFile = outputs.find((f) => f.toLowerCase().endsWith('.ino.bin') || f.toLowerCase().endsWith('.bin'));
      const uf2File = outputs.find((f) => f.toLowerCase().endsWith('.uf2'));

      if (!hexFile && !binFile && !uf2File) {
        return res.status(500).json({
          ok: false,
          fqbn,
          error: 'Compilation succeeded but produced no .hex/.bin/.uf2 artifact',
          stdout: compilerOut,
          stderr: compilerErr,
        });
      }

      const payload = {
        ok: true,
        cached: false,
        fqbn,
        arch: boardCfg?.arch || (fqbn.startsWith('arduino:avr:') ? 'avr' : 'unknown'),
        format: hexFile ? 'hex' : uf2File ? 'uf2' : 'bin',
        hex: hexFile ? fs.readFileSync(path.join(outDir, hexFile), 'utf8') : undefined,
        binaryBase64: !hexFile
          ? fs.readFileSync(path.join(outDir, uf2File || binFile)).toString('base64')
          : undefined,
        diagnostics,
        stdout: compilerOut,
        stderr: compilerErr,
      };

      if (cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        cache.delete(oldestKey);
      }
      cache.set(cacheKey, payload);
      return res.json(payload);
    } catch (err) {
      if (err?.code === 'ENOENT') {
        return res.status(503).json({
          ok: false,
          missingToolchain: true,
          error: 'arduino-cli not found on server PATH. Install arduino-cli (and `arduino:avr` core) or run a raw Intel HEX directly.',
        });
      }
      if (err?.code === 'ETIMEDOUT') {
        return res.status(504).json({ ok: false, error: err.message });
      }
      return res.status(500).json({ ok: false, error: err?.message || 'Compilation failed' });
    } finally {
      try { fs.rmSync(workRoot, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  });

  return router;
}
