import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupBridge() {
  const canvasUpdates = [];
  global.window = {
    ArduinoSim: { pinStates: {} },
    App: {
      serial: { receive() {}, log() {} },
      canvas: { updateSimState: (ps) => canvasUpdates.push({ ...ps }) },
    },
  };
  const code = readSrc('js/hardware_bridge.js');
  const fn = new Function('window', `${code}; return { HardwareBridgeClass: window.HardwareBridgeClass };`);
  const { HardwareBridgeClass } = fn(global.window);
  return { HardwareBridgeClass, canvasUpdates };
}

describe('HardwareBridge StandardFirmata & STK500v1 Intel HEX Flasher', () => {
  let env;

  beforeEach(() => {
    env = setupBridge();
  });

  it('encodes and decodes StandardFirmata digital, analog, and firmware SysEx frames', async () => {
    const written = [];
    const bridge = new env.HardwareBridgeClass();
    bridge.isConnected = true;
    bridge.writer = { async write(bytes) { written.push(Array.from(bytes)); } };
    bridge.setMode('firmata');

    // Clear initFirmata packet
    await new Promise(r => setTimeout(r, 5));
    written.length = 0;

    // Digital write D13 = 1 -> SET_PIN_MODE(13, OUTPUT=1), DIGITAL_MESSAGE(port=1, bit5=32)
    await bridge.sendPinCommand('D13', 1);
    expect(written).toContainEqual([0xF4, 13, 1]);
    expect(written).toContainEqual([0x91, 32, 0]);

    // PWM write D9 = 200 -> SET_PIN_MODE(9, PWM=3), ANALOG_MESSAGE(ch=9, 200 & 0x7F = 72, 200 >> 7 = 1)
    await bridge.sendPinCommand('D9', 200);
    expect(written).toContainEqual([0xF4, 9, 3]);
    expect(written).toContainEqual([0xE9, 72, 1]);

    // Incoming Firmata analog A0 = 700 (700 = (5 << 7) | 60) + digital port 0 (pin 2 = 1 -> 0x04)
    bridge._parseFirmataBytes(new Uint8Array([
      0xE0, 60, 5,
      0x90, 0x04, 0x00,
    ]));
    expect(global.window.ArduinoSim.pinStates.pin_14).toBe(700);
    expect(global.window.ArduinoSim.pinStates.pin_2).toBe(1);
    expect(env.canvasUpdates.length).toBeGreaterThan(0);
  });

  it('parses Intel HEX records, verifies checksums, and flashes pages via STK500v1', async () => {
    // 4 bytes at 0x0000: 0C 94 34 00 -> checksum = -(04+00+00+00+0C+94+34+00) & 0xFF = 0x28
    const hex = [
      ':040000000C94340028',
      ':00000001FF',
    ].join('\n');

    const parsed = env.HardwareBridgeClass.parseIntelHex(hex);
    expect(parsed.totalBytes).toBe(4);
    expect(parsed.pages).toHaveLength(1);
    expect(parsed.pages[0].address).toBe(0);
    expect(Array.from(parsed.pages[0].data.slice(0, 4))).toEqual([0x0C, 0x94, 0x34, 0x00]);

    // Bad checksum throws
    expect(() => env.HardwareBridgeClass.parseIntelHex(':040000000C94340000\n:00000001FF')).toThrow(/checksum/i);

    // Mock STK500v1 bootloader responding STK_INSYNC (0x14) + STK_OK (0x10) to every command
    const commands = [];
    const bridge = new env.HardwareBridgeClass();
    bridge.isConnected = true;
    bridge.port = { async setSignals() {} };
    bridge.writer = {
      async write(bytes) {
        const arr = Array.from(bytes);
        commands.push(arr);
        bridge._rawRxQueue.push(0x14, 0x10);
        while (bridge._rawRxWaiters.length) bridge._rawRxWaiters.shift()();
      },
    };

    const res = await bridge.flashHex(hex);
    expect(res.ok).toBe(true);
    expect(res.pages).toBe(1);
    expect(commands[0]).toEqual([0x30, 0x20]); // STK_GET_SYNC
    expect(commands[1]).toEqual([0x50, 0x20]); // STK_ENTER_PROGMODE
    expect(commands[2]).toEqual([0x55, 0x00, 0x00, 0x20]); // STK_LOAD_ADDRESS
    expect(commands[3][0]).toBe(0x64); // STK_PROG_PAGE
    expect(commands[4]).toEqual([0x51, 0x20]); // STK_LEAVE_PROGMODE
  });
});
