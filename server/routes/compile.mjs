import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  FIRMWARE_BOARDS,
  getFirmwareBoardConfig,
  isEsp32FirmwareBoard,
} from '../../shared/firmwareBoards.mjs';
import { resolveArduinoCliPath, resolveQemuBinary } from '../utils/toolchains.mjs';

const VALID_FQBN_RE = /^[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+:[a-zA-Z0-9_.-]+(?::[a-zA-Z0-9_=.,-]+)?$/;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_.-]+\.(ino|h|hpp|c|cpp)$/i;
const VALID_FLASH_ID_RE = /^[a-f0-9]{16,64}$/;
const VALID_LIB_QUERY_RE = /^[a-zA-Z0-9 _.-]{1,80}$/;
const VALID_LIB_NAME_RE = /^[a-zA-Z0-9 _.+()/-]{1,100}$/;
const VALID_LIB_VER_RE = /^[a-zA-Z0-9._+-]{1,32}$/;
const MAX_CACHE_ENTRIES = 64;
const MAX_DISK_ARTIFACTS = 128;
const MAX_FLASH_ENTRIES = 64;
const COMPILE_TIMEOUT_MS = 120_000;
const ESP32_COMPILE_TIMEOUT_MS = 240_000;
const LIB_OP_TIMEOUT_MS = 120_000;
const ESP32_FLASH_SIZE_BYTES = 4 * 1024 * 1024;
const ESP32_WRAP_FLAGS = [
  '-Wl,--wrap=pinMode',
  '-Wl,--wrap=digitalWrite',
  '-Wl,--wrap=digitalRead',
  '-Wl,--wrap=analogWrite',
  '-Wl,--wrap=analogRead',
].join(' ');

const ARDUSIM_QEMU_BRIDGE_CPP = `#include <Arduino.h>
#include "driver/uart.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(__XTENSA__)
#include "esp_freertos_hooks.h"
extern "C" uint32_t esp_rom_get_cpu_ticks_per_us();

// Under QEMU without icount, CCOUNT can advance past CCOMPARE0 during boot,
// stalling FreeRTOS ticks for a full 32-bit wrap (~17.9s @ 240 MHz) on first delay().
static bool IRAM_ATTR qemuSyncTickTimer() {
  uint32_t ticksPerUs = esp_rom_get_cpu_ticks_per_us();
  if (ticksPerUs == 0) ticksPerUs = 240;
  uint32_t tickCycles = (ticksPerUs * 1000000U) / configTICK_RATE_HZ;
  uint32_t maxAhead = tickCycles * 4U;
  uint32_t ps = portSET_INTERRUPT_MASK_FROM_ISR();
  uint32_t cc = 0;
  uint32_t cmp0 = 0;
  asm volatile("rsr %0, ccount" : "=a"(cc));
  asm volatile("rsr %0, ccompare0" : "=a"(cmp0));
  if ((uint32_t)(cmp0 - cc) > maxAhead) {
    uint32_t next = cc + tickCycles;
    asm volatile("wsr %0, ccompare0; esync" :: "a"(next));
  }
  portCLEAR_INTERRUPT_MASK_FROM_ISR(ps);
  return true;
}

__attribute__((constructor)) static void registerQemuTickFix() {
  for (UBaseType_t cpu = 0; cpu < portNUM_PROCESSORS; cpu++) {
    esp_register_freertos_idle_hook_for_cpu(qemuSyncTickTimer, cpu);
  }
}
#endif

extern "C" {
  void __real_pinMode(uint8_t pin, uint8_t mode);
  void __real_digitalWrite(uint8_t pin, uint8_t val);
  int __real_digitalRead(uint8_t pin);
  void __real_analogWrite(uint8_t pin, int value);
  int __real_analogRead(uint8_t pin);
}

static volatile bool g_uart1Ready = false;
static volatile int8_t g_lastDigitalOut[64];
static volatile bool g_pinIsOutput[64];
static volatile int8_t g_virtPinState[64];
static volatile bool g_hasVirtPinState[64];
static volatile int16_t g_virtAdcValue[64];
static volatile bool g_hasVirtAdcValue[64];
static char g_rxBuf[64];
static int g_rxLen = 0;

static void ensureUart1() {
  if (g_uart1Ready) return;
  for (int i = 0; i < 64; i++) {
    g_lastDigitalOut[i] = -1;
  }
  uart_config_t cfg = {};
  cfg.baud_rate = 115200;
  cfg.data_bits = UART_DATA_8_BITS;
  cfg.parity = UART_PARITY_DISABLE;
  cfg.stop_bits = UART_STOP_BITS_1;
  cfg.flow_ctrl = UART_HW_FLOWCTRL_DISABLE;
  uart_param_config(UART_NUM_1, &cfg);
  if (uart_driver_install(UART_NUM_1, 512, 0, 0, NULL, 0) == ESP_OK) {
    g_uart1Ready = true;
  }
}

static void sendTelemetry(const char *msg) {
  if (!msg || xPortInIsrContext()) return;
  ensureUart1();
  if (!g_uart1Ready) return;
  uart_write_bytes(UART_NUM_1, msg, strlen(msg));
}

static void handleUart1Line(const char *line) {
  if (!line || !line[0] || line[1] != ':') return;
  const char kind = line[0];
  if (kind != 'I' && kind != 'A') return;
  const char *sep = strchr(line + 2, ':');
  if (!sep) return;
  int pin = atoi(line + 2);
  int val = atoi(sep + 1);
  if (pin < 0 || pin >= 64) return;
  if (kind == 'I') {
    g_virtPinState[pin] = val ? 1 : 0;
    g_hasVirtPinState[pin] = true;
  } else {
    if (val < 0) val = 0;
    if (val > 4095) val = 4095;
    g_virtAdcValue[pin] = (int16_t)val;
    g_hasVirtAdcValue[pin] = true;
  }
}

static void pollUart1() {
  if (xPortInIsrContext()) return;
  ensureUart1();
  if (!g_uart1Ready) return;
  uint8_t ch = 0;
  while (uart_read_bytes(UART_NUM_1, &ch, 1, 0) > 0) {
    if (ch == '\\n' || ch == '\\r') {
      if (g_rxLen > 0) {
        g_rxBuf[g_rxLen] = '\\0';
        handleUart1Line(g_rxBuf);
        g_rxLen = 0;
      }
    } else if (g_rxLen < (int)sizeof(g_rxBuf) - 1) {
      g_rxBuf[g_rxLen++] = (char)ch;
    } else {
      g_rxLen = 0;
    }
  }
}

extern "C" void __wrap_pinMode(uint8_t pin, uint8_t mode) {
  if (pin < 64) {
    g_lastDigitalOut[pin] = -1;
    g_pinIsOutput[pin] = (mode & 0x02) != 0;
  }
  char buf[32];
  snprintf(buf, sizeof(buf), "M:%u:%u\\n", (unsigned)pin, (unsigned)mode);
  sendTelemetry(buf);
  __real_pinMode(pin, mode);
}

extern "C" void __wrap_digitalWrite(uint8_t pin, uint8_t val) {
  int b = val ? 1 : 0;
  if (pin >= 64 || g_lastDigitalOut[pin] != b) {
    if (pin < 64) g_lastDigitalOut[pin] = (int8_t)b;
    char buf[32];
    snprintf(buf, sizeof(buf), "P:%u:%d\\n", (unsigned)pin, b);
    sendTelemetry(buf);
  }
  __real_digitalWrite(pin, val);
}

extern "C" int __wrap_digitalRead(uint8_t pin) {
  pollUart1();
  int realVal = __real_digitalRead(pin);
  if (pin < 64) {
    if (g_hasVirtPinState[pin]) return g_virtPinState[pin];
    if (g_pinIsOutput[pin] && g_lastDigitalOut[pin] >= 0) return g_lastDigitalOut[pin];
  }
  return realVal;
}

extern "C" void __wrap_analogWrite(uint8_t pin, int value) {
  int clamped = value < 0 ? 0 : (value > 255 ? 255 : value);
  if (pin < 64) g_lastDigitalOut[pin] = -1;
  char buf[32];
  snprintf(buf, sizeof(buf), "W:%u:%d\\n", (unsigned)pin, clamped);
  sendTelemetry(buf);
  __real_analogWrite(pin, value);
}

extern "C" int __wrap_analogRead(uint8_t pin) {
  pollUart1();
  if (pin < 64 && g_hasVirtAdcValue[pin]) {
    return g_virtAdcValue[pin];
  }
  return __real_analogRead(pin);
}
`;

export function createEsp32FlashStore(options = {}) {
  const persistent = Boolean(options.persistent);
  const maxEntries = options.maxEntries || MAX_FLASH_ENTRIES;
  const baseDir = options.flashDir
    || path.join(os.tmpdir(), `ardusim-esp32-flash-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  const entries = new Map();

  function put(flashId, buffer) {
    if (!VALID_FLASH_ID_RE.test(flashId)) {
      throw new Error('Invalid flashId');
    }
    fs.mkdirSync(baseDir, { recursive: true });
    if (entries.size >= maxEntries && !entries.has(flashId)) {
      const oldestId = entries.keys().next().value;
      const oldest = entries.get(oldestId);
      entries.delete(oldestId);
      if (oldest?.filePath) {
        try { fs.rmSync(oldest.filePath, { force: true }); } catch { /* ignore */ }
      }
    }
    const filePath = path.join(baseDir, `${flashId}.merged.bin`);
    fs.writeFileSync(filePath, buffer);
    entries.set(flashId, { filePath, size: buffer.length });
    return filePath;
  }

  function getFlashPath(flashId) {
    if (typeof flashId !== 'string' || !VALID_FLASH_ID_RE.test(flashId)) return null;
    const item = entries.get(flashId);
    if (item && fs.existsSync(item.filePath)) return item.filePath;
    if (persistent) {
      const diskPath = path.join(baseDir, `${flashId}.merged.bin`);
      if (fs.existsSync(diskPath)) {
        try {
          const stat = fs.statSync(diskPath);
          entries.set(flashId, { filePath: diskPath, size: stat.size });
        } catch {
          return null;
        }
        return diskPath;
      }
    }
    return null;
  }

  function clear() {
    entries.clear();
    if (fs.existsSync(baseDir)) {
      try {
        for (const name of fs.readdirSync(baseDir)) {
          if (name.endsWith('.merged.bin')) {
            fs.rmSync(path.join(baseDir, name), { force: true });
          }
        }
      } catch { /* ignore */ }
    }
  }

  function cleanup() {
    entries.clear();
    if (!persistent) {
      try { fs.rmSync(baseDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  return { baseDir, persistent, put, getFlashPath, clear, cleanup };
}

function inferEsp32Machine(fqbn) {
  const lower = String(fqbn || '').toLowerCase();
  if (lower.includes('esp32s3')) return 'esp32s3';
  if (lower.includes('esp32c3')) return 'esp32c3';
  return 'esp32';
}

function buildMergedEsp32Flash(outDir, outputs) {
  const mergedName = outputs.find((f) => f.toLowerCase().endsWith('.merged.bin'));
  if (mergedName) {
    return fs.readFileSync(path.join(outDir, mergedName));
  }

  const bootloaderName = outputs.find((f) => f.toLowerCase().endsWith('.bootloader.bin'));
  const partitionsName = outputs.find((f) => f.toLowerCase().endsWith('.partitions.bin'));
  const appName = outputs.find((f) => {
    const low = f.toLowerCase();
    return low.endsWith('.bin') && !low.includes('bootloader') && !low.includes('partitions') && !low.includes('merged');
  });
  if (!appName) return null;

  const image = Buffer.alloc(ESP32_FLASH_SIZE_BYTES, 0xff);
  const copySection = (fileName, offset) => {
    if (!fileName) return;
    const data = fs.readFileSync(path.join(outDir, fileName));
    data.copy(image, offset, 0, Math.min(data.length, image.length - offset));
  };
  copySection(bootloaderName, 0x1000);
  copySection(partitionsName, 0x8000);
  copySection(appName, 0x10000);
  return image;
}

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
  const arduinoCliBin = resolveArduinoCliPath(options.arduinoCliBin);
  const runCli = options.runCli || defaultRunCli;
  const cacheDir = options.cacheDir || null;
  const artifactsDir = cacheDir ? path.join(cacheDir, 'artifacts') : null;
  const buildCacheRoot = cacheDir ? path.join(cacheDir, 'build') : null;
  const flashStore = options.flashStore || createEsp32FlashStore({
    flashDir: options.flashDir || (cacheDir ? path.join(cacheDir, 'esp32-flash') : undefined),
    persistent: Boolean(cacheDir),
  });
  const cache = new Map();
  const fqbnLocks = new Map();
  router.flashStore = flashStore;

  const setMemoryCache = (key, value) => {
    if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(key)) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
    cache.set(key, value);
  };

  const isPayloadReady = (entry) => {
    if (!entry || entry.ok !== true) return false;
    return entry.format !== 'esp32-flash' || Boolean(flashStore.getFlashPath(entry.flashId));
  };

  const readDiskArtifact = (key) => {
    if (!artifactsDir) return null;
    const filePath = path.join(artifactsDir, `${key}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (!isPayloadReady(parsed)) {
        try { fs.rmSync(filePath, { force: true }); } catch { /* ignore */ }
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  };

  const writeDiskArtifact = (key, payload) => {
    if (!artifactsDir || !payload || payload.ok !== true) return;
    try {
      fs.mkdirSync(artifactsDir, { recursive: true });
      const toStore = payload.format === 'esp32-flash'
        ? { ...payload, binaryBase64: undefined }
        : payload;
      fs.writeFileSync(path.join(artifactsDir, `${key}.json`), JSON.stringify(toStore), 'utf8');
      const files = fs.readdirSync(artifactsDir).filter((f) => f.endsWith('.json'));
      if (files.length > MAX_DISK_ARTIFACTS) {
        const sorted = files
          .map((name) => {
            const p = path.join(artifactsDir, name);
            return { p, mtime: fs.statSync(p).mtimeMs };
          })
          .sort((a, b) => a.mtime - b.mtime);
        const excess = sorted.length - MAX_DISK_ARTIFACTS;
        for (let i = 0; i < excess; i++) {
          try { fs.rmSync(sorted[i].p, { force: true }); } catch { /* ignore */ }
        }
      }
    } catch { /* ignore disk cache write errors */ }
  };

  const clearAllCaches = () => {
    cache.clear();
    flashStore.clear?.();
    if (artifactsDir) {
      try { fs.rmSync(artifactsDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    if (buildCacheRoot) {
      try { fs.rmSync(buildCacheRoot, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  };

  const withFqbnLock = (lockKey, fn) => {
    const prev = fqbnLocks.get(lockKey) || Promise.resolve();
    const run = prev.then(fn, fn);
    const tail = run.catch(() => {});
    fqbnLocks.set(lockKey, tail);
    tail.finally(() => {
      if (fqbnLocks.get(lockKey) === tail) {
        fqbnLocks.delete(lockKey);
      }
    });
    return run;
  };

  const compileLimiter = rateLimit({
    windowMs: 60_000,
    max: options.compileRateLimitMax ?? 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'Compile rate limit exceeded. Try again shortly.' },
  });

  const libLimiter = rateLimit({
    windowMs: 60_000,
    max: options.libRateLimitMax ?? 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { ok: false, error: 'Library manager rate limit exceeded. Try again shortly.' },
  });

  const normalizeInstalledLibs = (json) => {
    const raw = Array.isArray(json?.installed_libraries) ? json.installed_libraries : [];
    return raw
      .map((entry) => {
        const lib = entry?.library || entry || {};
        return {
          name: String(lib.name || ''),
          version: String(lib.version || ''),
          author: String(lib.author || ''),
          sentence: String(lib.sentence || ''),
          category: String(lib.category || ''),
          architectures: Array.isArray(lib.architectures) ? lib.architectures : [],
          providesIncludes: Array.isArray(lib.provides_includes) ? lib.provides_includes : [],
          installed: true,
        };
      })
      .filter((lib) => lib.name)
      .sort((a, b) => a.name.localeCompare(b.name));
  };

  const normalizeSearchLibs = (json, installedNames = new Set(), query = '') => {
    const qLow = String(query || '').trim().toLowerCase();
    const raw = Array.isArray(json?.libraries) ? json.libraries : [];
    const rank = (name) => {
      const n = name.toLowerCase();
      if (!qLow) return 3;
      if (n === qLow) return 0;
      if (n.startsWith(qLow)) return 1;
      if (n.includes(qLow)) return 2;
      return 3;
    };
    return raw
      .map((item) => {
        const relValues = item?.releases && typeof item.releases === 'object' ? Object.values(item.releases) : [];
        const latest = item?.latest || relValues[relValues.length - 1] || {};
        const name = String(item?.name || '');
        return {
          name,
          version: String(latest.version || ''),
          author: String(latest.author || ''),
          sentence: String(latest.sentence || ''),
          category: String(latest.category || ''),
          architectures: Array.isArray(latest.architectures) ? latest.architectures : [],
          installed: installedNames.has(name),
        };
      })
      .filter((lib) => lib.name)
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
      .slice(0, 40);
  };

  const listInstalledSafe = async () => {
    const listRes = await runCli(arduinoCliBin, ['lib', 'list', '--format', 'json'], 30_000);
    if (listRes.code !== 0) {
      throw new Error(listRes.stderr || 'Failed to list installed libraries');
    }
    const listJson = parseCliJsonOutput(listRes.stdout) || {};
    return normalizeInstalledLibs(listJson);
  };

  const handleLibError = (res, err, fallbackMsg) => {
    if (err?.code === 'ENOENT') {
      return res.status(503).json({
        ok: false,
        missingToolchain: true,
        error: 'arduino-cli not found on server PATH.',
      });
    }
    if (err?.code === 'ETIMEDOUT') {
      return res.status(504).json({ ok: false, error: err.message });
    }
    return res.status(500).json({ ok: false, error: err?.message || fallbackMsg });
  };

  const getQemuAvailability = () => ({
    xtensa: Boolean(resolveQemuBinary('xtensa-esp32', options.qemuXtensaBin)),
    riscv32: Boolean(resolveQemuBinary('riscv32-esp32c3', options.qemuRiscv32Bin)),
  });

  router.get('/status', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    const qemu = getQemuAvailability();
    try {
      const ver = await runCli(arduinoCliBin, ['version', '--format', 'json'], 5000);
      if (ver.code !== 0) {
        return res.json({
          available: false,
          error: ver.stderr || 'arduino-cli exited non-zero',
          boards: FIRMWARE_BOARDS,
          qemu,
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
        qemu,
      });
    } catch (err) {
      return res.json({
        available: false,
        missingToolchain: err?.code === 'ENOENT',
        error: err?.code === 'ENOENT'
          ? 'arduino-cli not found on PATH. Install arduino-cli and run `arduino-cli core install arduino:avr`.'
          : (err?.message || 'Unable to check arduino-cli'),
        boards: FIRMWARE_BOARDS,
        qemu,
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

    const isEsp32 = isEsp32FirmwareBoard(body.board) || fqbn.startsWith('esp32:');
    const useQemuBridge = isEsp32 && body.qemuBridge !== false;
    const defaultLedPin = boardCfg?.id === 'esp32_cam'
      ? 4
      : boardCfg?.id === 'esp32_s3'
        ? 48
        : boardCfg?.id === 'esp32_c3'
          ? 8
          : 2;
    const needsLedCompat = isEsp32 && Object.values(files).some(
      (src) => /\b(?:LED_BUILTIN|BUILTIN_LED)\b/.test(src) && !/#\s*define\s+(?:LED_BUILTIN|BUILTIN_LED)\b/.test(src),
    );
    const needsNtpCompat = Object.values(files).some(
      (src) => /\bntpEpoch\s*\(/.test(src) && !/\bntpEpoch\s*\([^)]*\)\s*\{/.test(src),
    );
    const needsCompatHeader = needsLedCompat || needsNtpCompat;

    const hash = crypto.createHash('sha256');
    hash.update(
      fqbn + '\n'
      + (useQemuBridge ? 'qemu-bridge-v2\n' : '')
      + (needsLedCompat ? `led-${defaultLedPin}\n` : '')
      + (needsNtpCompat ? 'ntp-compat-v1\n' : ''),
    );
    for (const name of Object.keys(files).sort()) {
      hash.update(name + '\0' + files[name] + '\0');
    }
    const cacheKey = hash.digest('hex');

    const respondCached = (entry) => {
      let binaryBase64 = entry.binaryBase64;
      if (body.includeBinary === true && entry.format === 'esp32-flash' && !binaryBase64) {
        const flashPath = flashStore.getFlashPath(entry.flashId);
        if (flashPath) {
          binaryBase64 = fs.readFileSync(flashPath).toString('base64');
        }
      }
      return res.json({ ...entry, binaryBase64, cached: true });
    };

    const getCachedEntry = () => {
      if (cache.has(cacheKey)) {
        const cached = cache.get(cacheKey);
        if (isPayloadReady(cached)) return cached;
        cache.delete(cacheKey);
      }
      const diskCached = readDiskArtifact(cacheKey);
      if (diskCached) {
        setMemoryCache(cacheKey, diskCached);
        return diskCached;
      }
      return null;
    };

    const hit = getCachedEntry();
    if (hit) {
      return respondCached(hit);
    }

    const fqbnHash = crypto
      .createHash('sha1')
      .update(`${fqbn}|${useQemuBridge ? 'qemu' : 'std'}`)
      .digest('hex')
      .slice(0, 16);

    return withFqbnLock(fqbnHash, async () => {
      const hitAfterWait = getCachedEntry();
      if (hitAfterWait) {
        return respondCached(hitAfterWait);
      }

      const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-build-'));
      const usePersistentBuild = Boolean(buildCacheRoot);
      const fqbnDir = usePersistentBuild ? path.join(buildCacheRoot, fqbnHash) : null;
      const sketchDir = usePersistentBuild ? path.join(fqbnDir, 'sketch') : path.join(workRoot, 'sketch');
      const buildPath = usePersistentBuild ? path.join(fqbnDir, 'build') : null;
      const outDir = path.join(workRoot, 'out');
      if (usePersistentBuild) {
        try { fs.rmSync(sketchDir, { recursive: true, force: true }); } catch { /* ignore */ }
        fs.mkdirSync(buildPath, { recursive: true });
      }
      fs.mkdirSync(sketchDir, { recursive: true });
      fs.mkdirSync(outDir, { recursive: true });

      try {
        if (needsCompatHeader && !Object.prototype.hasOwnProperty.call(files, 'ardusim_compat.h')) {
          const compatLines = [
            '#pragma once',
            '#include <Arduino.h>',
          ];
          if (needsLedCompat) {
            compatLines.push(
              '#ifndef LED_BUILTIN',
              `#define LED_BUILTIN ${defaultLedPin}`,
              '#define BUILTIN_LED LED_BUILTIN',
              '#endif',
            );
          }
          if (needsNtpCompat) {
            const compileEpoch = Math.floor(Date.now() / 1000);
            compatLines.push(
              '#if defined(ESP32) || defined(ARDUINO_ARCH_ESP32)',
              '#include <time.h>',
              '#endif',
              'static inline unsigned long ntpEpoch() {',
              '#if defined(ESP32) || defined(ARDUINO_ARCH_ESP32)',
              '  time_t now = time(nullptr);',
              '  if (now > 1000000000L) return (unsigned long)now;',
              '#endif',
              `  return (unsigned long)(${compileEpoch}UL + (millis() / 1000UL));`,
              '}',
            );
          }
          compatLines.push('');
          fs.writeFileSync(path.join(sketchDir, 'ardusim_compat.h'), compatLines.join('\n'), 'utf8');
        }

        for (const [name, content] of Object.entries(files)) {
          const target = name.toLowerCase().endsWith('.ino') && name !== 'sketch.ino'
            ? 'sketch.ino'
            : name;
          const shouldPrependCompat = needsCompatHeader
            && target.toLowerCase().endsWith('.ino')
            && !content.includes('ardusim_compat.h');
          const finalContent = shouldPrependCompat
            ? `#include "ardusim_compat.h"\n#line 1 "${target}"\n${content}`
            : content;
          fs.writeFileSync(path.join(sketchDir, target), finalContent, 'utf8');
        }

        if (useQemuBridge && !Object.prototype.hasOwnProperty.call(files, 'ardusim_qemu_bridge.cpp')) {
          fs.writeFileSync(path.join(sketchDir, 'ardusim_qemu_bridge.cpp'), ARDUSIM_QEMU_BRIDGE_CPP, 'utf8');
        }

        const cliArgs = ['compile', '--fqbn', fqbn, '--output-dir', outDir, '--format', 'json', '-j', '0'];
        if (buildPath) {
          cliArgs.push('--build-path', buildPath);
        }
        if (useQemuBridge) {
          cliArgs.push('--build-property', `compiler.c.elf.extra_flags=${ESP32_WRAP_FLAGS}`);
        }
        cliArgs.push(sketchDir);

        const cliRes = await runCli(
          arduinoCliBin,
          cliArgs,
          options.timeoutMs || (isEsp32 ? ESP32_COMPILE_TIMEOUT_MS : COMPILE_TIMEOUT_MS),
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

        if (isEsp32) {
          const mergedFlash = buildMergedEsp32Flash(outDir, outputs);
          if (!mergedFlash) {
            return res.status(500).json({
              ok: false,
              fqbn,
              error: 'Compilation succeeded but produced no merged ESP32 flash image',
              stdout: compilerOut,
              stderr: compilerErr,
            });
          }
          flashStore.put(cacheKey, mergedFlash);
          const qemuMachine = boardCfg?.qemuMachine || inferEsp32Machine(fqbn);
          const payload = {
            ok: true,
            cached: false,
            fqbn,
            arch: boardCfg?.arch || (qemuMachine === 'esp32c3' ? 'riscv32-esp32c3' : `xtensa-${qemuMachine}`),
            qemuMachine,
            format: 'esp32-flash',
            flashId: cacheKey,
            flashBytes: mergedFlash.length,
            binaryBase64: body.includeBinary === true ? mergedFlash.toString('base64') : undefined,
            diagnostics,
            stdout: compilerOut,
            stderr: compilerErr,
          };
          setMemoryCache(cacheKey, { ...payload, binaryBase64: undefined });
          writeDiskArtifact(cacheKey, payload);
          return res.json(payload);
        }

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

        setMemoryCache(cacheKey, payload);
        writeDiskArtifact(cacheKey, payload);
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
  });

  router.get('/libs', libLimiter, async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const libraries = await listInstalledSafe();
      return res.json({ ok: true, libraries });
    } catch (err) {
      return handleLibError(res, err, 'Failed to list libraries');
    }
  });

  router.get('/libs/search', libLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!VALID_LIB_QUERY_RE.test(q)) {
      return res.status(400).json({ ok: false, error: 'Enter a valid library search query (1-80 alphanumeric/space/._- chars).' });
    }
    try {
      let installed = [];
      try { installed = await listInstalledSafe(); } catch { /* ignore */ }
      const installedNames = new Set(installed.map((l) => l.name));

      let searchRes = await runCli(
        arduinoCliBin,
        ['lib', 'search', q, '--omit-releases-details', '--format', 'json'],
        90_000,
      );
      if (searchRes.code !== 0) {
        await runCli(arduinoCliBin, ['lib', 'update-index'], 90_000).catch(() => null);
        searchRes = await runCli(
          arduinoCliBin,
          ['lib', 'search', q, '--omit-releases-details', '--format', 'json'],
          90_000,
        );
      }
      if (searchRes.code !== 0) {
        return res.status(400).json({
          ok: false,
          error: (searchRes.stderr || 'Library search failed').trim(),
        });
      }
      const json = parseCliJsonOutput(searchRes.stdout) || {};
      return res.json({ ok: true, query: q, libraries: normalizeSearchLibs(json, installedNames, q) });
    } catch (err) {
      return handleLibError(res, err, 'Library search failed');
    }
  });

  router.post('/libs/install', libLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ ok: false, error: 'Unsupported Media Type: expected application/json' });
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const version = typeof req.body?.version === 'string' ? req.body.version.trim() : '';
    if (!VALID_LIB_NAME_RE.test(name)) {
      return res.status(400).json({ ok: false, error: 'Invalid library name' });
    }
    if (version && !VALID_LIB_VER_RE.test(version)) {
      return res.status(400).json({ ok: false, error: 'Invalid library version' });
    }
    const spec = version ? `${name}@${version}` : name;
    try {
      let instRes = await runCli(arduinoCliBin, ['lib', 'install', spec, '--format', 'json'], LIB_OP_TIMEOUT_MS);
      if (instRes.code !== 0 && /index|not found|refresh/i.test(`${instRes.stderr} ${instRes.stdout}`)) {
        await runCli(arduinoCliBin, ['lib', 'update-index'], 60_000).catch(() => null);
        instRes = await runCli(arduinoCliBin, ['lib', 'install', spec, '--format', 'json'], LIB_OP_TIMEOUT_MS);
      }
      if (instRes.code !== 0) {
        const parsedErr = parseCliJsonOutput(instRes.stdout);
        return res.status(400).json({
          ok: false,
          error: (parsedErr?.error || instRes.stderr || `Failed to install ${spec}`).trim(),
        });
      }
      clearAllCaches();
      const libraries = await listInstalledSafe().catch(() => []);
      return res.json({ ok: true, name, version: version || undefined, libraries });
    } catch (err) {
      return handleLibError(res, err, `Failed to install ${spec}`);
    }
  });

  router.post('/libs/uninstall', libLimiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ ok: false, error: 'Unsupported Media Type: expected application/json' });
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!VALID_LIB_NAME_RE.test(name)) {
      return res.status(400).json({ ok: false, error: 'Invalid library name' });
    }
    try {
      const remRes = await runCli(arduinoCliBin, ['lib', 'uninstall', name, '--format', 'json'], 30_000);
      if (remRes.code !== 0) {
        return res.status(400).json({
          ok: false,
          error: (remRes.stderr || `Failed to uninstall ${name}`).trim(),
        });
      }
      clearAllCaches();
      const libraries = await listInstalledSafe().catch(() => []);
      return res.json({ ok: true, name, libraries });
    } catch (err) {
      return handleLibError(res, err, `Failed to uninstall ${name}`);
    }
  });

  return router;
}
