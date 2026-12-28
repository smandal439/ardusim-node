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
import { Hd44780Decoder, createI2cLcdDecoders } from '../src/emulators/hd44780Decoder.js';
import { isAvrFirmwareBoard, getFirmwareBoardConfig } from '../shared/firmwareBoards.mjs';
import { parseCompilerDiagnostics } from '../server/routes/compile.mjs';
import { resolveArduinoCliPath } from '../server/utils/toolchains.mjs';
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
    // Warm up V8 JIT, then verify wall-clock pacing over 900ms
    runner.stepCycles(200_000);
    const startSimTime = sim.simTime;

    let active = true;
    setTimeout(() => { active = false; }, 900);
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

describe('Arduino library manager API (/api/compile/libs*)', () => {
  it('lists, searches, installs, and uninstalls libraries while rejecting invalid input', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-lib-test-'));
    const installed = new Map([
      ['LiquidCrystal', { name: 'LiquidCrystal', version: '1.0.7', author: 'Arduino', sentence: 'HD44780 LCD driver', category: 'Display', architectures: ['*'], provides_includes: ['LiquidCrystal.h'] }],
    ]);

    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'libs.db'),
      runCli: async (_bin, args) => {
        if (args[0] === 'lib' && args[1] === 'list') {
          return {
            code: 0,
            stdout: JSON.stringify({
              installed_libraries: [...installed.values()].map((library) => ({ library })),
            }),
            stderr: '',
          };
        }
        if (args[0] === 'lib' && args[1] === 'search') {
          return {
            code: 0,
            stdout: JSON.stringify({
              libraries: [
                {
                  name: 'LiquidCrystal',
                  releases: { '1.0.7': { version: '1.0.7', author: 'Arduino', sentence: 'HD44780 LCD driver', category: 'Display', architectures: ['*'] } },
                },
                {
                  name: 'Servo',
                  releases: { '1.2.2': { version: '1.2.2', author: 'Arduino', sentence: 'Control RC servos', category: 'Device Control', architectures: ['avr'] } },
                },
              ],
            }),
            stderr: '',
          };
        }
        if (args[0] === 'lib' && args[1] === 'install') {
          const name = String(args[2] || '').split('@')[0];
          installed.set(name, { name, version: '1.2.2', author: 'Arduino', sentence: 'Installed lib', category: 'Device Control', architectures: ['*'] });
          return { code: 0, stdout: JSON.stringify({}), stderr: '' };
        }
        if (args[0] === 'lib' && args[1] === 'uninstall') {
          installed.delete(args[2]);
          return { code: 0, stdout: JSON.stringify({}), stderr: '' };
        }
        return { code: 1, stdout: '', stderr: 'unexpected command' };
      },
    });

    try {
      const base = `http://127.0.0.1:${srv.port}`;

      const list1 = await fetch(`${base}/api/compile/libs`).then((r) => r.json());
      expect(list1.ok).toBe(true);
      expect(list1.libraries.map((l) => l.name)).toEqual(['LiquidCrystal']);

      const badQuery = await fetch(`${base}/api/compile/libs/search?q=bad;cmd`);
      expect(badQuery.status).toBe(400);

      const searchRes = await fetch(`${base}/api/compile/libs/search?q=Servo`).then((r) => r.json());
      expect(searchRes.ok).toBe(true);
      expect(searchRes.libraries.find((l) => l.name === 'LiquidCrystal')?.installed).toBe(true);
      expect(searchRes.libraries.find((l) => l.name === 'Servo')?.installed).toBe(false);

      const badInstall = await fetch(`${base}/api/compile/libs/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'bad;rm -rf' }),
      });
      expect(badInstall.status).toBe(400);

      const instRes = await fetch(`${base}/api/compile/libs/install`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Servo', version: '1.2.2' }),
      }).then((r) => r.json());
      expect(instRes.ok).toBe(true);
      expect(instRes.libraries.map((l) => l.name)).toEqual(['LiquidCrystal', 'Servo']);

      const uninstRes = await fetch(`${base}/api/compile/libs/uninstall`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Servo' }),
      }).then((r) => r.json());
      expect(uninstRes.ok).toBe(true);
      expect(uninstRes.libraries.map((l) => l.name)).toEqual(['LiquidCrystal']);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('HD44780 4-bit parallel LCD decoder & AVR LiquidCrystal firmware', () => {
  it('decodes HD44780 4-bit initialization, clear, setCursor, and character writes', () => {
    const events = [];
    const dec = new Hd44780Decoder(
      { instId: 'lcd1', rs: 12, en: 11, d4: 5, d5: 4, d6: 3, d7: 2 },
      (type, data) => events.push({ type, data }),
    );
    const pulseNibble = (rs, nibble) => {
      const base = {
        rs,
        d4: (nibble >> 0) & 1,
        d5: (nibble >> 1) & 1,
        d6: (nibble >> 2) & 1,
        d7: (nibble >> 3) & 1,
      };
      dec.update({ ...base, en: 1 });
      dec.update({ ...base, en: 0 });
    };
    const sendByte = (rs, byte) => {
      pulseNibble(rs, (byte >> 4) & 0x0f);
      pulseNibble(rs, byte & 0x0f);
    };

    // Standard 4-bit init: 0x03 x3 then 0x02
    pulseNibble(0, 0x03);
    pulseNibble(0, 0x03);
    pulseNibble(0, 0x03);
    pulseNibble(0, 0x02);
    sendByte(0, 0x28); // Function set
    sendByte(0, 0x0c); // Display on
    sendByte(0, 0x01); // Clear
    sendByte(0, 0x06); // Entry mode
    sendByte(1, 'H'.charCodeAt(0));
    sendByte(1, 'I'.charCodeAt(0));
    sendByte(0, 0xc2); // setCursor(2, 1) -> DDRAM 0x42
    sendByte(1, '7'.charCodeAt(0));

    expect(events).toEqual([
      { type: 'lcd_power', data: { instId: 'lcd1', on: true } },
      { type: 'lcd_clear', data: { instId: 'lcd1' } },
      { type: 'lcd_print', data: { instId: 'lcd1', text: 'H', cursor: { row: 0, col: 0 } } },
      { type: 'lcd_print', data: { instId: 'lcd1', text: 'I', cursor: { row: 0, col: 1 } } },
      { type: 'lcd_print', data: { instId: 'lcd1', text: '7', cursor: { row: 1, col: 2 } } },
    ]);
  });

  const cliBin = resolveArduinoCliPath();
  const hasRealCli = fs.existsSync(cliBin);

  it.skipIf(!hasRealCli)('runs real compiled Arduino LiquidCrystal firmware in avr8js and renders LCD text', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-avr-lcd-'));
    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'avr-lcd.db'),
    });

    try {
      const base = `http://127.0.0.1:${srv.port}`;
      const libsRes = await fetch(`${base}/api/compile/libs`).then((r) => r.json());
      const hasLiquidCrystal = Array.isArray(libsRes.libraries)
        && libsRes.libraries.some((l) => l.name === 'LiquidCrystal');
      if (!hasLiquidCrystal) return;

      const compileRes = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'arduino_uno',
          code: `
#include <LiquidCrystal.h>
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
void setup() {
  lcd.begin(16, 2);
  lcd.print("hello, world!");
  lcd.setCursor(0, 1);
  lcd.print("AVR_OK");
}
void loop() {}
`,
        }),
      }).then((r) => r.json());

      expect(compileRes.ok).toBe(true);
      expect(compileRes.hex).toBeTruthy();

      const lines = ['', ''];
      let powered = false;
      const sim = {
        simTime: 0,
        speed: 1,
        isPaused: false,
        pinStates: {},
        pinModes: {},
        _loopCount: 0,
        _serialLog() {},
        _emitPinChange() {},
        _getLcdConnections() {
          return [{ instId: 'lcd1', rs: 12, en: 11, d4: 5, d5: 4, d6: 3, d7: 2 }];
        },
        _emitEvent(type, data) {
          if (type === 'lcd_power') powered = Boolean(data.on);
          else if (type === 'lcd_clear') { lines[0] = ''; lines[1] = ''; }
          else if (type === 'lcd_print') {
            const row = Math.max(0, Math.min(1, data.cursor?.row || 0));
            const col = Math.max(0, Math.min(15, data.cursor?.col || 0));
            const arr = lines[row].padEnd(16, ' ').slice(0, 16).split('');
            const text = String(data.text || '');
            for (let i = 0; i < text.length && col + i < 16; i++) arr[col + i] = text[i];
            lines[row] = arr.join('');
          }
        },
      };

      const runner = new AvrFirmwareRunner(compileRes.hex, sim);
      // Run ~120ms of simulated AVR time so LiquidCrystal.begin + print execute
      for (let i = 0; i < 10; i++) {
        runner.stepCycles(250_000, 100);
      }
      runner.dispose();

      expect(powered).toBe(true);
      expect(lines[0].trim()).toBe('hello, world!');
      expect(lines[1].trim()).toBe('AVR_OK');
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 150_000);

  it('decodes PCF8574 I2C LCD bytes including 20x4 DDRAM rows and backlight', () => {
    const events = [];
    const map = createI2cLcdDecoders({
      _getI2cLcdConnections: () => [{ instId: 'i2c20', addr: 0x3f, cols: 20, rows: 4, sda: 18, scl: 19 }],
      _emitEvent: (type, data) => events.push({ type, data }),
    });
    const dev = map.get(0x3f);
    expect(dev).toBeTruthy();

    const writeNibble = (rs, nib) => {
      const byte = ((nib & 0x0f) << 4) | 0x08 | (rs ? 0x01 : 0);
      dev.writePcf8574(byte | 0x04);
      dev.writePcf8574(byte);
    };
    const writeByte = (rs, b) => {
      writeNibble(rs, (b >> 4) & 0x0f);
      writeNibble(rs, b & 0x0f);
    };

    writeNibble(0, 0x03);
    writeNibble(0, 0x03);
    writeNibble(0, 0x03);
    writeNibble(0, 0x02);
    writeByte(0, 0x28);
    writeByte(0, 0x0c);
    writeByte(0, 0x01);
    writeByte(0, 0xd4); // Row 3 col 0 (0x80 | 0x54)
    writeByte(1, 'R'.charCodeAt(0));

    expect(events.some((e) => e.type === 'lcd_backlight' && e.data.addr === 0x3f && e.data.backlight === true)).toBe(true);
    expect(events.some((e) => e.type === 'lcd_print' && e.data.addr === 0x3f && e.data.text === 'R' && e.data.cursor.row === 3 && e.data.cursor.col === 0)).toBe(true);
  });

  it.skipIf(!hasRealCli)('runs real compiled Arduino LiquidCrystal_I2C firmware over AVRTWI in avr8js', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-avr-i2c-'));
    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'avr-i2c.db'),
    });

    try {
      const base = `http://127.0.0.1:${srv.port}`;
      const libsRes = await fetch(`${base}/api/compile/libs`).then((r) => r.json());
      const hasI2cLib = Array.isArray(libsRes.libraries)
        && libsRes.libraries.some((l) => l.name === 'LiquidCrystal I2C');
      if (!hasI2cLib) return;

      const compileRes = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'arduino_uno',
          code: `
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C lcd(0x27, 16, 2);
void setup() {
  lcd.init();
  lcd.backlight();
  lcd.setCursor(0, 0);
  lcd.print("Hello, ArduSim!");
  lcd.setCursor(0, 1);
  lcd.print("LCD I2C : 0x27");
}
void loop() {}
`,
        }),
      }).then((r) => r.json());

      expect(compileRes.ok).toBe(true);
      expect(compileRes.hex).toBeTruthy();

      const lines = ['', ''];
      let powered = false;
      let backlight = false;
      const sim = {
        simTime: 0,
        speed: 1,
        isPaused: false,
        pinStates: {},
        pinModes: {},
        _loopCount: 0,
        _serialLog() {},
        _emitPinChange() {},
        _getLcdConnections() { return []; },
        _getI2cLcdConnections() {
          return [{ instId: 'lcd1', addr: 0x27, cols: 16, rows: 2, sda: 18, scl: 19 }];
        },
        _emitEvent(type, data) {
          if (type === 'lcd_power') powered = Boolean(data.on);
          else if (type === 'lcd_backlight') backlight = Boolean(data.backlight);
          else if (type === 'lcd_clear') { lines[0] = ''; lines[1] = ''; }
          else if (type === 'lcd_print') {
            const row = Math.max(0, Math.min(1, data.cursor?.row || 0));
            const col = Math.max(0, Math.min(15, data.cursor?.col || 0));
            const arr = lines[row].padEnd(16, ' ').slice(0, 16).split('');
            const text = String(data.text || '');
            for (let i = 0; i < text.length && col + i < 16; i++) arr[col + i] = text[i];
            lines[row] = arr.join('');
          }
        },
      };

      const runner = new AvrFirmwareRunner(compileRes.hex, sim);
      // LiquidCrystal_I2C::begin() executes delay(50) + delay(1000) (~17M cycles at 16 MHz)
      const loopDeadline = Date.now() + 20_000;
      while (runner.cpu.cycles < 22_000_000 && Date.now() < loopDeadline) {
        runner.stepCycles(500_000, 500);
      }
      runner.dispose();

      expect(powered).toBe(true);
      expect(backlight).toBe(true);
      expect(lines[0].trim()).toBe('Hello, ArduSim!');
      expect(lines[1].trim()).toBe('LCD I2C : 0x27');
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 150_000);
});
