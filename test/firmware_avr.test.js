/**
 * test/firmware_avr.test.js — Tests for Intel HEX parsing, avr8js ATmega328P execution,
 * GPIO/USART/Input pin bridging, and the /api/compile Express route.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { parseIntelHex, isIntelHexText } from '../src/emulators/intelHex.js';
import { AvrFirmwareRunner, snapStandardBaud } from '../src/emulators/avrRunner.js';
import { isAvrFirmwareBoard, getFirmwareBoardConfig } from '../shared/firmwareBoards.mjs';
import { parseCompilerDiagnostics } from '../server/routes/compile.mjs';
import { startServer } from '../server/index.mjs';

function encodeIntelHex(words) {
  const bytes = [];
  for (const w of words) {
    bytes.push(w & 0xff, (w >> 8) & 0xff);
  }
  const lines = [];
  for (let offset = 0; offset < bytes.length; offset += 16) {
    const chunk = bytes.slice(offset, offset + 16);
    const len = chunk.length;
    const hi = (offset >> 8) & 0xff;
    const lo = offset & 0xff;
    let sum = len + hi + lo + 0x00;
    let hex = '';
    for (const b of chunk) {
      sum += b;
      hex += b.toString(16).padStart(2, '0').toUpperCase();
    }
    const cksum = ((~sum + 1) & 0xff).toString(16).padStart(2, '0').toUpperCase();
    lines.push(
      `:${len.toString(16).padStart(2, '0').toUpperCase()}${offset.toString(16).padStart(4, '0').toUpperCase()}00${hex}${cksum}`,
    );
  }
  lines.push(':00000001FF');
  return lines.join('\n');
}

function createMockSim() {
  const events = [];
  const serialChunks = [];
  return {
    simTime: 0,
    speed: 1,
    isRunning: true,
    isPaused: false,
    serialBaud: null,
    pinStates: {},
    pinModes: {},
    _loopCount: 0,
    _hmiOverrides: {},
    _events: events,
    _serialChunks: serialChunks,
    _emitPinChange(key, val) {
      events.push({ key, val });
    },
    _serialLog(text) {
      serialChunks.push(text);
    },
  };
}

describe('shared/firmwareBoards.mjs & Intel HEX parser', () => {
  it('identifies AVR firmware-supported boards', () => {
    expect(isAvrFirmwareBoard('arduino_uno')).toBe(true);
    expect(isAvrFirmwareBoard('arduino_nano')).toBe(true);
    expect(isAvrFirmwareBoard('industrial_plc')).toBe(true);
    expect(isAvrFirmwareBoard('esp32_devkit_v1')).toBe(false);
    expect(getFirmwareBoardConfig('arduino_uno')?.fqbn).toBe('arduino:avr:uno');
  });

  it('parses valid Intel HEX and rejects bad checksums', () => {
    const hex = encodeIntelHex([0xe200, 0xb904, 0xb905, 0xcfff]);
    expect(isIntelHexText(hex)).toBe(true);
    const { progMem, byteCount } = parseIntelHex(hex);
    expect(byteCount).toBe(8);
    expect(progMem[0]).toBe(0xe200);
    expect(progMem[1]).toBe(0xb904);

    expect(() => parseIntelHex(':0200000000E200\n:00000001FF')).toThrow(/checksum/i);
  });
});

describe('AvrFirmwareRunner (avr8js ATmega328P)', () => {
  it('executes AVR machine code to drive pin_13 (PORTB bit 5) HIGH and emit pin events', () => {
    // LDI r16, 0x20 (0xE200) | OUT DDRB(0x04), r16 (0xB904) | OUT PORTB(0x05), r16 (0xB905) | RJMP -1 (0xCFFF)
    const hex = encodeIntelHex([0xe200, 0xb904, 0xb905, 0xcfff]);
    const sim = createMockSim();
    const runner = new AvrFirmwareRunner(hex, sim);

    runner.stepCycles(200);

    expect(sim.pinModes.pin_13).toBe('OUTPUT');
    expect(sim.pinStates.pin_13).toBe(1);
    expect(sim._events.some((e) => e.key === 'pin_13' && e.val === 1)).toBe(true);
    expect(sim.simTime).toBeGreaterThanOrEqual(0);
    runner.dispose();
  });

  it('mirrors external input pin_2 (PIND bit 2) onto output pin_13 (PORTB bit 5)', () => {
    // 0: LDI r16, 0x20     (0xE200)  ; PB5 output mask
    // 1: OUT DDRB, r16     (0xB904)
    // 2: LDI r17, 0x00     (0xE010)  ; LOW value
    // 3: IN r18, PIND(0x09)(0xB129)  ; loop: read PIND
    // 4: SBRC r18, 2       (0xFD22)  ; skip next if PD2 == 0
    // 5: RJMP +2           (0xC002)  ; jump to set HIGH (idx 8)
    // 6: OUT PORTB, r17    (0xB915)  ; set PB5 LOW
    // 7: RJMP -5           (0xCFFB)  ; back to idx 3
    // 8: OUT PORTB, r16    (0xB905)  ; set PB5 HIGH
    // 9: RJMP -7           (0xCFF9)  ; back to idx 3
    const hex = encodeIntelHex([
      0xe200, 0xb904, 0xe010,
      0xb129, 0xfd22, 0xc002,
      0xb915, 0xcffb, 0xb905, 0xcff9,
    ]);
    const sim = createMockSim();
    const runner = new AvrFirmwareRunner(hex, sim);

    sim.pinStates.pin_2 = 0;
    runner.stepCycles(200);
    expect(sim.pinStates.pin_13).toBe(0);

    sim.pinStates.pin_2 = 1;
    runner.stepCycles(200);
    expect(sim.pinStates.pin_13).toBe(1);
    runner.dispose();
  });

  it('transmits bytes via ATmega328P USART0 to sim._serialLog', () => {
    // Enable USART0 TX (UCSR0B @ 0xC1 = 0x08) and write 'A' (0x41) to UDR0 (@ 0xC6)
    // LDI r16, 0x08 (0xE008) | STS 0x00C1, r16 (0x9300, 0x00C1)
    // LDI r16, 0x41 (0xE401) | STS 0x00C6, r16 (0x9300, 0x00C6) | RJMP -1 (0xCFFF)
    const hex = encodeIntelHex([
      0xe008, 0x9300, 0x00c1,
      0xe401, 0x9300, 0x00c6,
      0xcfff,
    ]);
    const sim = createMockSim();
    const runner = new AvrFirmwareRunner(hex, sim);

    // Default UBRR=0 runs fast enough within a single slice
    runner.stepCycles(5000);
    expect(sim._serialChunks.join('')).toContain('A');
    runner.dispose();
  });

  it('snaps 16 MHz ATmega328P UBRR=16 (117647 baud) to 115200 and paces near real time', async () => {
    expect(snapStandardBaud(117647)).toBe(115200);
    expect(snapStandardBaud(9600)).toBe(9600);
    expect(snapStandardBaud(19200)).toBe(19200);

    // Enable U2X0=1 (UCSR0A @ 0xC0 = 0x02), UBRR0L=16 (@ 0xC4 = 0x10), TXEN0=1 (UCSR0B @ 0xC1 = 0x08),
    // then transmit 'H' (0x48) and loop RJMP -1.
    const hex = encodeIntelHex([
      0xe002, 0x9300, 0x00c0,
      0xe100, 0x9300, 0x00c4,
      0xe008, 0x9300, 0x00c1,
      0xe408, 0x9300, 0x00c6,
      0xcfff,
    ]);
    const sim = createMockSim();
    const runner = new AvrFirmwareRunner(hex, sim);
    // Warm up V8 JIT, then verify wall-clock pacing over 400ms
    runner.stepCycles(200_000);
    const startSimTime = sim.simTime;

    let active = true;
    setTimeout(() => { active = false; }, 400);
    await runner.run(() => active);

    expect(sim.serialBaud).toBe(115200);
    expect(sim._serialChunks.join('')).toContain('H');
    expect(sim.simTime - startSimTime).toBeGreaterThanOrEqual(120);
    runner.dispose();
  });
});

describe('POST /api/compile & diagnostics', () => {
  it('parses GCC compiler diagnostics cleanly', () => {
    const diags = parseCompilerDiagnostics(
      '/tmp/build/sketch/sketch.ino:4:12: error: expected \';\' before \'}\' token\n/tmp/build/sketch/sketch.ino:2:7: warning: unused variable \'x\'',
      '/tmp/build/sketch',
    );
    expect(diags).toEqual([
      {
        file: 'sketch.ino',
        line: 4,
        column: 12,
        severity: 'error',
        message: "expected ';' before '}' token",
      },
      {
        file: 'sketch.ino',
        line: 2,
        column: 7,
        severity: 'warning',
        message: "unused variable 'x'",
      },
    ]);
  });

  it('compiles sketches via injected arduino-cli runner, caches artifacts, and rejects invalid requests', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-compile-test-'));
    const sampleHex = encodeIntelHex([0xe200, 0xb904, 0xb905, 0xcfff]);
    let cliCalls = 0;

    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'compile.db'),
      runCli: async (_bin, args) => {
        if (args[0] === 'version') {
          return { code: 0, stdout: JSON.stringify({ VersionString: '1.1.1' }), stderr: '' };
        }
        if (args[0] === 'core') {
          return { code: 0, stdout: JSON.stringify({ platforms: [{ id: 'arduino:avr' }] }), stderr: '' };
        }
        if (args[0] === 'compile') {
          cliCalls++;
          const outIdx = args.indexOf('--output-dir');
          const outDir = args[outIdx + 1];
          const sketchDir = args[args.length - 1];
          const ino = fs.readFileSync(path.join(sketchDir, 'sketch.ino'), 'utf8');
          if (ino.includes('BROKEN_SYNTAX')) {
            const errText = `${path.join(sketchDir, 'sketch.ino')}:3:5: error: 'BROKEN_SYNTAX' was not declared in this scope`;
            return {
              code: 1,
              stdout: JSON.stringify({ success: false, compiler_err: errText }),
              stderr: errText,
            };
          }
          fs.writeFileSync(path.join(outDir, 'sketch.ino.hex'), sampleHex, 'utf8');
          return {
            code: 0,
            stdout: JSON.stringify({ success: true, compiler_out: 'Sketch uses 444 bytes.' }),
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
      expect(statusRes.version).toBe('1.1.1');

      // Invalid FQBN -> 400
      const badFqbn = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fqbn: 'bad;rm -rf', code: 'void setup(){}' }),
      });
      expect(badFqbn.status).toBe(400);

      // Path traversal filename -> 400
      const badFile = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'arduino_uno', files: { '../evil.ino': 'void setup(){}' } }),
      });
      expect(badFile.status).toBe(400);

      // Compile error returns structured diagnostics -> 400
      const errRes = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'arduino_uno', code: 'void setup() {\n  BROKEN_SYNTAX\n}' }),
      });
      expect(errRes.status).toBe(400);
      const errBody = await errRes.json();
      expect(errBody.ok).toBe(false);
      expect(errBody.diagnostics[0].line).toBe(3);

      // Valid compile succeeds and second call hits cache
      const ok1 = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'arduino_uno', code: 'void setup() { pinMode(13, OUTPUT); } void loop() {}' }),
      }).then((r) => r.json());
      expect(ok1.ok).toBe(true);
      expect(ok1.cached).toBe(false);
      expect(ok1.hex).toBe(sampleHex);
      expect(cliCalls).toBe(2);

      const ok2 = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'arduino_uno', code: 'void setup() { pinMode(13, OUTPUT); } void loop() {}' }),
      }).then((r) => r.json());
      expect(ok2.ok).toBe(true);
      expect(ok2.cached).toBe(true);
      expect(cliCalls).toBe(2);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
