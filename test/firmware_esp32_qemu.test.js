import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';

import {
  FIRMWARE_BOARDS,
  getFirmwareBoardConfig,
  isAvrFirmwareBoard,
  isEsp32FirmwareBoard,
  isFirmwareSupportedBoard,
} from '../shared/firmwareBoards.mjs';
import { resolveArduinoCliPath, resolveQemuBinary } from '../server/utils/toolchains.mjs';
import { parseCompilerDiagnostics } from '../server/routes/compile.mjs';
import { startServer } from '../server/index.mjs';
import { Esp32QemuRunner, mapEsp32PinMode } from '../src/emulators/esp32Runner.js';

function createMockSim(board = 'esp32_devkit_v1') {
  const pinEvents = [];
  const serialChunks = [];
  return {
    board,
    simTime: 0,
    speed: 1,
    isPaused: false,
    _loopCount: 0,
    pinStates: {},
    pinModes: {},
    _hmiOverrides: {},
    _serialChunks: serialChunks,
    _pinEvents: pinEvents,
    _serialLog(text) {
      serialChunks.push(text);
    },
    _emitPinChange(pinKey, value) {
      pinEvents.push({ pinKey, value });
    },
  };
}

function createFakeQemuSpawn(logSink) {
  return (bin, args) => {
    logSink.calls.push({ bin, args });
    const proc = new EventEmitter();
    proc.stdin = new PassThrough();
    proc.stdout = new PassThrough();
    proc.stderr = new PassThrough();
    proc.killed = false;
    proc.kill = (sig) => {
      proc.killed = true;
      logSink.killedSignals.push(sig || 'SIGTERM');
      if (uart1Sock) uart1Sock.destroy();
      setImmediate(() => proc.emit('close', null, sig || 'SIGTERM'));
    };

    const tcpArg = args.find((a) => String(a).startsWith('tcp:127.0.0.1:'));
    const port = tcpArg ? Number.parseInt(tcpArg.split(':').pop(), 10) : 0;

    let stdinBuf = '';
    proc.stdin.on('data', (chunk) => {
      stdinBuf += chunk.toString('utf8');
      logSink.uart0Rx = stdinBuf;
    });

    let uart1Sock = null;
    if (port > 0) {
      uart1Sock = net.connect({ host: '127.0.0.1', port }, () => {
        uart1Sock.write('M:2:3\nP:2:1\nW:5:128\nP:2:0\n');
      });
      uart1Sock.on('data', (chunk) => {
        logSink.uart1Rx += chunk.toString('utf8');
      });
      uart1Sock.on('error', () => { /* ignore */ });
    }

    setTimeout(() => {
      if (!proc.killed) {
        proc.stdout.write('ESP32_QEMU_FAKE_BOOT\r\n');
      }
    }, 20);

    return proc;
  };
}

describe('ESP32 firmware boards & toolchain discovery', () => {
  it('enables ESP32/S3/C3/CAM with QEMU-compatible DIO flash FQBNs', () => {
    expect(isEsp32FirmwareBoard('esp32_devkit_v1')).toBe(true);
    expect(isEsp32FirmwareBoard('esp32_s3')).toBe(true);
    expect(isEsp32FirmwareBoard('esp32_c3')).toBe(true);
    expect(isEsp32FirmwareBoard('esp32_cam')).toBe(true);
    expect(isEsp32FirmwareBoard('arduino_uno')).toBe(false);
    expect(isAvrFirmwareBoard('esp32_devkit_v1')).toBe(false);
    expect(isFirmwareSupportedBoard('esp32_devkit_v1')).toBe(true);
    expect(isFirmwareSupportedBoard('arduino_uno')).toBe(true);

    expect(FIRMWARE_BOARDS.esp32_devkit_v1.emulatorSupported).toBe(true);
    expect(FIRMWARE_BOARDS.esp32_devkit_v1.qemuMachine).toBe('esp32');
    expect(getFirmwareBoardConfig('esp32_devkit_v1').fqbn).toContain('FlashMode=dio');
    expect(getFirmwareBoardConfig('esp32_c3').qemuMachine).toBe('esp32c3');
  });

  it('resolves explicit paths and pinMode bitmasks accurately', () => {
    expect(resolveArduinoCliPath('custom-cli')).toBe('custom-cli');
    expect(resolveQemuBinary('xtensa-esp32', 'custom-qemu')).toBe('custom-qemu');

    expect(mapEsp32PinMode(0x03)).toBe('OUTPUT');
    expect(mapEsp32PinMode(0x02)).toBe('OUTPUT');
    expect(mapEsp32PinMode(0x01)).toBe('INPUT');
    expect(mapEsp32PinMode(0x05)).toBe('INPUT_PULLUP');
    expect(mapEsp32PinMode(0x09)).toBe('INPUT_PULLDOWN');
  });
});

describe('POST /api/compile for ESP32 & /ws/esp32 QEMU bridge', () => {
  it('injects --wrap bridge, builds merged flash, caches flashId, and bridges UART0+UART1 over /ws/esp32', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-esp32-test-'));
    const flashDir = path.join(tmpDir, 'flash');
    let compileCalls = 0;
    let lastCompileArgs = null;
    let sawBridgeFile = false;
    const qemuLog = { calls: [], killedSignals: [], uart0Rx: '', uart1Rx: '' };

    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'esp32.db'),
      flashDir,
      qemuXtensaBin: '/mock/bin/qemu-system-xtensa',
      qemuRiscv32Bin: '/mock/bin/qemu-system-riscv32',
      resolveQemuBinary: (arch) => (arch === 'riscv32-esp32c3' ? '/mock/bin/qemu-system-riscv32' : '/mock/bin/qemu-system-xtensa'),
      qemuSpawn: createFakeQemuSpawn(qemuLog),
      runCli: async (_bin, args) => {
        if (args[0] === 'version') {
          return { code: 0, stdout: JSON.stringify({ VersionString: '1.1.1' }), stderr: '' };
        }
        if (args[0] === 'core') {
          return { code: 0, stdout: JSON.stringify({ platforms: [{ id: 'esp32:esp32' }] }), stderr: '' };
        }
        if (args[0] === 'compile') {
          compileCalls++;
          lastCompileArgs = args;
          const outDir = args[args.indexOf('--output-dir') + 1];
          const sketchDir = args[args.length - 1];
          sawBridgeFile = fs.existsSync(path.join(sketchDir, 'ardusim_qemu_bridge.cpp'));

          if (args.includes('esp32:esp32:esp32c3:FlashMode=dio')) {
            // Exercise fallback merging from bootloader + partitions + app
            fs.writeFileSync(path.join(outDir, 'sketch.ino.bootloader.bin'), Buffer.from([0xaa, 0xbb]));
            fs.writeFileSync(path.join(outDir, 'sketch.ino.partitions.bin'), Buffer.from([0xcc, 0xdd]));
            fs.writeFileSync(path.join(outDir, 'sketch.ino.bin'), Buffer.from([0xee, 0xff]));
          } else {
            const merged = Buffer.alloc(4 * 1024 * 1024, 0xff);
            merged[0x1000] = 0xe9;
            fs.writeFileSync(path.join(outDir, 'sketch.ino.merged.bin'), merged);
          }

          return {
            code: 0,
            stdout: JSON.stringify({ success: true, compiler_out: 'ESP32 build ok' }),
            stderr: '',
          };
        }
        return { code: 1, stdout: '', stderr: 'unknown' };
      },
    });

    try {
      const base = `http://127.0.0.1:${srv.port}`;

      const statusRes = await fetch(`${base}/api/compile/status`).then((r) => r.json());
      expect(statusRes.available).toBe(true);
      expect(statusRes.qemu).toEqual({ xtensa: true, riscv32: true });

      const buildRes = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'esp32_devkit_v1',
          code: 'void setup(){ pinMode(2, OUTPUT); Serial.begin(115200); } void loop(){ digitalWrite(2, HIGH); delay(500); }',
        }),
      }).then((r) => r.json());

      expect(buildRes.ok).toBe(true);
      expect(buildRes.format).toBe('esp32-flash');
      expect(buildRes.qemuMachine).toBe('esp32');
      expect(buildRes.flashBytes).toBe(4 * 1024 * 1024);
      expect(buildRes.flashId).toMatch(/^[a-f0-9]{64}$/);
      expect(sawBridgeFile).toBe(true);
      expect(lastCompileArgs.join(' ')).toContain('--wrap=pinMode');
      expect(lastCompileArgs.join(' ')).toContain('--wrap=digitalWrite');
      expect(lastCompileArgs.join(' ')).toContain('--wrap=analogRead');
      expect(compileCalls).toBe(1);

      // Cached compile reuses flashId without invoking CLI again
      const cachedRes = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'esp32_devkit_v1',
          code: 'void setup(){ pinMode(2, OUTPUT); Serial.begin(115200); } void loop(){ digitalWrite(2, HIGH); delay(500); }',
        }),
      }).then((r) => r.json());
      expect(cachedRes.cached).toBe(true);
      expect(cachedRes.flashId).toBe(buildRes.flashId);
      expect(compileCalls).toBe(1);

      // Fallback 4 MB image assembly on esp32_c3
      const c3Res = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'esp32_c3', code: 'void setup(){} void loop(){}' }),
      }).then((r) => r.json());
      expect(c3Res.ok).toBe(true);
      expect(c3Res.qemuMachine).toBe('esp32c3');
      expect(c3Res.flashBytes).toBe(4 * 1024 * 1024);

      // Boot via Esp32QemuRunner over /ws/esp32
      const sim = createMockSim('esp32_devkit_v1');
      sim.pinStates.pin_4 = 1;
      sim.pinStates.pin_34 = 2048;

      const runner = new Esp32QemuRunner(buildRes, sim, {
        WebSocket,
        wsUrl: `ws://127.0.0.1:${srv.port}/ws/esp32`,
      });

      let active = true;
      const runPromise = runner.run(() => active);

      await new Promise((r) => setTimeout(r, 140));
      runner.sendSerial('PING\n');
      await new Promise((r) => setTimeout(r, 60));
      active = false;
      runner.dispose();
      await runPromise;

      const killDeadline = Date.now() + 500;
      while (qemuLog.killedSignals.length === 0 && Date.now() < killDeadline) {
        await new Promise((r) => setTimeout(r, 20));
      }

      expect(qemuLog.calls.length).toBe(1);
      expect(qemuLog.calls[0].args).toContain('esp32');
      expect(qemuLog.calls[0].args.some((a) => a.includes('snapshot=on'))).toBe(true);

      expect(sim.pinModes.pin_2).toBe('OUTPUT');
      expect(sim._pinEvents).toEqual([
        { pinKey: 'pin_2', value: 1 },
        { pinKey: 'pin_5', value: 128 },
        { pinKey: 'pin_2', value: 0 },
      ]);
      expect(sim._serialChunks.join('')).toContain('ESP32_QEMU_FAKE_BOOT');
      expect(sim.simTime).toBeGreaterThan(0);
      expect(qemuLog.uart1Rx).toContain('I:4:1\n');
      expect(qemuLog.uart1Rx).toContain('A:34:2048\n');
      expect(qemuLog.uart0Rx).toContain('PING\n');
      expect(qemuLog.killedSignals.length).toBeGreaterThan(0);

      // Keep compile diagnostic helper coverage intact
      expect(parseCompilerDiagnostics('', '/tmp').length).toBe(0);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('persists ESP32 artifacts and --build-path across server restarts', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-esp32-persist-'));
    const code = 'void setup(){ Serial.begin(115200); } void loop(){ delay(100); }';
    let srv1CliCalls = 0;
    let sawBuildPath = false;
    let sawParallelJobs = false;

    const makeMockCli = (onCompile) => async (_bin, args) => {
      if (args[0] === 'version') return { code: 0, stdout: JSON.stringify({ VersionString: '1.1.1' }), stderr: '' };
      if (args[0] === 'core') return { code: 0, stdout: JSON.stringify({ platforms: [{ id: 'esp32:esp32' }] }), stderr: '' };
      if (args[0] === 'compile') {
        onCompile(args);
        const outDir = args[args.indexOf('--output-dir') + 1];
        const merged = Buffer.alloc(4 * 1024 * 1024, 0xff);
        merged[0x1000] = 0xe9;
        fs.writeFileSync(path.join(outDir, 'sketch.ino.merged.bin'), merged);
        return { code: 0, stdout: JSON.stringify({ success: true }), stderr: '' };
      }
      return { code: 1, stdout: '', stderr: 'unknown' };
    };

    const srv1 = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'persist.db'),
      runCli: makeMockCli((args) => {
        srv1CliCalls++;
        sawBuildPath = args.includes('--build-path');
        const jIdx = args.indexOf('-j');
        sawParallelJobs = jIdx !== -1 && args[jIdx + 1] === '0';
      }),
    });

    let flashId1;
    try {
      const r1 = await fetch(`http://127.0.0.1:${srv1.port}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'esp32_devkit_v1', code }),
      }).then((r) => r.json());
      expect(r1.ok).toBe(true);
      expect(r1.cached).toBe(false);
      expect(srv1CliCalls).toBe(1);
      expect(sawBuildPath).toBe(true);
      expect(sawParallelJobs).toBe(true);
      flashId1 = r1.flashId;
    } finally {
      await srv1.close();
    }

    // Second server instance with the same dataDir should hit disk cache with 0 CLI calls
    let srv2CliCalls = 0;
    const qemuLog = { calls: [], killedSignals: [], uart0Rx: '', uart1Rx: '' };
    const srv2 = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'persist.db'),
      resolveQemuBinary: () => '/mock/bin/qemu-system-xtensa',
      qemuSpawn: createFakeQemuSpawn(qemuLog),
      runCli: makeMockCli(() => { srv2CliCalls++; }),
    });

    try {
      const r2 = await fetch(`http://127.0.0.1:${srv2.port}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'esp32_devkit_v1', code }),
      }).then((r) => r.json());
      expect(r2.ok).toBe(true);
      expect(r2.cached).toBe(true);
      expect(r2.flashId).toBe(flashId1);
      expect(srv2CliCalls).toBe(0);

      // Verify /ws/esp32 finds the persisted flash image on disk
      const sim = createMockSim('esp32_devkit_v1');
      const runner = new Esp32QemuRunner(r2, sim, {
        WebSocket,
        wsUrl: `ws://127.0.0.1:${srv2.port}/ws/esp32`,
      });
      let active = true;
      const runPromise = runner.run(() => active);
      await new Promise((r) => setTimeout(r, 80));
      active = false;
      runner.dispose();
      await runPromise;
      expect(sim._serialChunks.join('')).toContain('ESP32_QEMU_FAKE_BOOT');
    } finally {
      await srv2.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('injects ardusim_compat.h with ntpEpoch() when a sketch calls ntpEpoch()', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-ntp-compat-'));
    let compatContent = '';
    let inoContent = '';

    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'ntp.db'),
      runCli: async (_bin, args) => {
        if (args[0] === 'compile') {
          const outDir = args[args.indexOf('--output-dir') + 1];
          const sketchDir = args[args.length - 1];
          const compatPath = path.join(sketchDir, 'ardusim_compat.h');
          if (fs.existsSync(compatPath)) {
            compatContent = fs.readFileSync(compatPath, 'utf8');
          }
          inoContent = fs.readFileSync(path.join(sketchDir, 'sketch.ino'), 'utf8');
          const merged = Buffer.alloc(4 * 1024 * 1024, 0xff);
          merged[0x1000] = 0xe9;
          fs.writeFileSync(path.join(outDir, 'sketch.ino.merged.bin'), merged);
          return { code: 0, stdout: JSON.stringify({ success: true }), stderr: '' };
        }
        return { code: 0, stdout: '{}', stderr: '' };
      },
    });

    try {
      const res = await fetch(`http://127.0.0.1:${srv.port}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'esp32_devkit_v1',
          code: 'void setup() { unsigned long t = ntpEpoch(); (void)t; } void loop() {}',
        }),
      }).then((r) => r.json());

      expect(res.ok).toBe(true);
      expect(compatContent).toContain('static inline unsigned long ntpEpoch()');
      expect(inoContent.startsWith('#include "ardusim_compat.h"')).toBe(true);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('handles /api/compile/warmup and merges esp32_s3 images with 0x0 bootloader and boot_app0.bin', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-s3-merge-'));
    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 's3.db'),
      runCli: async (_bin, args) => {
        if (args[0] === 'compile') {
          const outDir = args[args.indexOf('--output-dir') + 1];
          fs.writeFileSync(path.join(outDir, 'boot_app0.bin'), Buffer.from([0x11, 0x22]));
          fs.writeFileSync(path.join(outDir, 'sketch.ino.bootloader.bin'), Buffer.from([0x33, 0x44]));
          fs.writeFileSync(path.join(outDir, 'sketch.ino.partitions.bin'), Buffer.from([0x55, 0x66]));
          fs.writeFileSync(path.join(outDir, 'sketch.ino.bin'), Buffer.from([0x77, 0x88]));
          return { code: 0, stdout: JSON.stringify({ success: true }), stderr: '' };
        }
        return { code: 0, stdout: '{}', stderr: '' };
      },
    });

    try {
      const base = `http://127.0.0.1:${srv.port}`;
      const warmRes = await fetch(`${base}/api/compile/warmup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'esp32_s3' }),
      }).then((r) => r.json());
      expect(warmRes.ok).toBe(true);
      expect(warmRes.status).toBe('skipped');

      const s3Res = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'esp32_s3',
          includeBinary: true,
          code: 'void setup() {} void loop() {}',
        }),
      }).then((r) => r.json());
      expect(s3Res.ok).toBe(true);
      expect(s3Res.qemuMachine).toBe('esp32s3');
      const img = Buffer.from(s3Res.binaryBase64, 'base64');
      expect(img.length).toBe(4 * 1024 * 1024);
      expect(img[0x0]).toBe(0x33);
      expect(img[0x8000]).toBe(0x55);
      expect(img[0xe000]).toBe(0x11);
      expect(img[0x10000]).toBe(0x77);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

const realCli = resolveArduinoCliPath();
const realQemuXtensa = resolveQemuBinary('xtensa-esp32');
const hasRealToolchain = fs.existsSync(realCli) && Boolean(realQemuXtensa);

describe.skipIf(!hasRealToolchain)('Real ESP32 arduino-cli + QEMU smoke test', () => {
  it('compiles ardusim_qemu_bridge.cpp with ESP32 core and streams real Serial + GPIO from QEMU', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-esp32-real-'));
    const flashDir = path.join(tmpDir, 'flash');
    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'real.db'),
      flashDir,
    });

    try {
      const base = `http://127.0.0.1:${srv.port}`;
      const status = await fetch(`${base}/api/compile/status`).then((r) => r.json());
      const hasEsp32Core = Array.isArray(status.cores) && status.cores.some((c) => c.id === 'esp32:esp32');
      if (!hasEsp32Core) return;

      const buildRes = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'esp32_devkit_v1',
          code: `
void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);
  delay(20);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("ARDUSIM_REAL_ESP32_OK");
}
void loop() { delay(100); }
`,
        }),
      }).then((r) => r.json());

      expect(buildRes.ok).toBe(true);
      expect(buildRes.flashBytes).toBe(4 * 1024 * 1024);

      const sim = createMockSim('esp32_devkit_v1');
      const runner = new Esp32QemuRunner(buildRes, sim, {
        WebSocket,
        wsUrl: `ws://127.0.0.1:${srv.port}/ws/esp32`,
      });

      let active = true;
      const runPromise = runner.run(() => active);

      const deadline = Date.now() + 25_000;
      while (Date.now() < deadline) {
        const serialOut = sim._serialChunks.join('');
        if (serialOut.includes('ARDUSIM_REAL_ESP32_OK') && sim._pinEvents.some((e) => e.pinKey === 'pin_2' && e.value === 0)) {
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }

      active = false;
      runner.dispose();
      await runPromise;

      expect(sim._serialChunks.join('')).toContain('ARDUSIM_REAL_ESP32_OK');
      expect(sim.pinModes.pin_2).toBe('OUTPUT');
      expect(sim._pinEvents.some((e) => e.pinKey === 'pin_2' && e.value === 1)).toBe(true);
      expect(sim._pinEvents.some((e) => e.pinKey === 'pin_2' && e.value === 0)).toBe(true);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 240_000);
});
