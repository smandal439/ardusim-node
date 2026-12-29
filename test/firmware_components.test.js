/**
 * test/firmware_components.test.js — Verifies component protocol bridges in
 * Real Firmware Engine Mode across both AVR (avr8js) and ESP32 (QEMU).
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import net from 'node:net';
import { PassThrough } from 'node:stream';
import { WebSocket } from 'ws';

import { AvrFirmwareRunner } from '../src/emulators/avrRunner.js';
import { Esp32QemuRunner } from '../src/emulators/esp32Runner.js';
import { I2cDeviceHub } from '../src/emulators/i2cDevices.js';
import {
  DhtProtocolResponder,
  Ds18b20OneWireResponder,
  HcSr04Responder,
  Hx711ProtocolResponder,
  Max6675BitBangResponder,
  Max7219BitBangDecoder,
  SpiDeviceRouter,
  Tm1637ProtocolDecoder,
  Ws2812Decoder,
  crc8Maxim,
} from '../src/emulators/protocolDecoders.js';
import { resolveArduinoCliPath } from '../server/utils/toolchains.mjs';
import { startServer } from '../server/index.mjs';

function createMockSim(board = 'arduino_uno') {
  const events = [];
  const pinEvents = [];
  return {
    board,
    simTime: 0,
    speed: 1,
    isRunning: true,
    isPaused: false,
    pinStates: {},
    pinModes: {},
    _servoAngles: {},
    _pinFrequencies: {},
    _hmiOverrides: {},
    _events: events,
    _pinEvents: pinEvents,
    _serialChunks: [],
    _serialLog(text) { this._serialChunks.push(text); },
    _emitPinChange(pinKey, value) { pinEvents.push({ pinKey, value }); },
    _emitEvent(type, data) { events.push({ type, data }); },
    _getLcdConnections() { return []; },
    _getI2cLcdConnections() { return []; },
  };
}

describe('I2cDeviceHub (shared AVR & ESP32 I2C peripherals)', () => {
  it('decodes SSD1306 I2C OLED power & GDDRAM framebuffer writes', () => {
    const events = [];
    const comps = [{ id: 'oled1', type: 'oled_ssd1306', props: { address: '0x3C' }, runtimeState: {} }];
    const hub = new I2cDeviceHub(createMockSim(), {
      getComponents: () => comps,
      emit: (type, data) => events.push({ type, data }),
    });

    expect(hub.hasSlave(0x3c)).toBe(true);
    // Display ON (0xAF)
    hub.writeBlock(0x3c, [0x00, 0xaf]);
    expect(events.some((e) => e.type === 'oled_power' && e.data.on === true)).toBe(true);

    // Set page 0, col 0 and write 0x05 (pixels at (0,0) and (0,2))
    hub.writeBlock(0x3c, [0x00, 0x20, 0x00, 0x21, 0x00, 0x7f, 0x22, 0x00, 0x07]);
    hub.writeBlock(0x3c, [0x40, 0x05]);

    const fbEvt = events.find((e) => e.type === 'oled_draw' && e.data.op === 'framebuffer');
    expect(fbEvt).toBeTruthy();
    expect(fbEvt.data.pixels[0]).toBe(1);
    expect(fbEvt.data.pixels[128]).toBe(0);
    expect(fbEvt.data.pixels[256]).toBe(1);
  });

  it('serves BME280/BMP280 Bosch calibration & raw registers matching canvas props', () => {
    const comps = [{
      id: 'bme1',
      type: 'bme280',
      props: { temperature: 27.5, pressure: 1005.0, humidity: 64.0 },
      runtimeState: {},
    }];
    const hub = new I2cDeviceHub(createMockSim(), { getComponents: () => comps });

    expect(hub.hasSlave(0x76)).toBe(true);
    expect(hub.readBlock(0x76, 1, 0xd0)).toEqual([0x60]);

    const cal88 = hub.readBlock(0x76, 26, 0x88);
    const calE1 = hub.readBlock(0x76, 7, 0xe1);
    const raw = hub.readBlock(0x76, 8, 0xf7);
    expect(cal88.length).toBe(26);
    expect(calE1.length).toBe(7);
    expect(raw.length).toBe(8);

    const u16 = (arr, i) => arr[i] | (arr[i + 1] << 8);
    const s16 = (arr, i) => { const v = u16(arr, i); return v >= 32768 ? v - 65536 : v; };
    const digT1 = u16(cal88, 0);
    const digT2 = s16(cal88, 2);
    const digT3 = s16(cal88, 4);

    const adcT = (raw[3] << 12) | (raw[4] << 4) | (raw[5] >> 4);
    const v1 = ((adcT / 16384.0) - (digT1 / 1024.0)) * digT2;
    const d = (adcT / 131072.0) - (digT1 / 8192.0);
    const tFine = v1 + d * d * digT3;
    const tempC = tFine / 5120.0;
    expect(Math.abs(tempC - 27.5)).toBeLessThan(0.05);
  });

  it('serves MPU6050, BH1750, INA219, CCS811, MAX30102, TCS34725, VL53L0X, and MCP4725', () => {
    const comps = [
      { id: 'mpu1', type: 'mpu6050', props: { accelX: 120, accelZ: 1024 }, runtimeState: {} },
      { id: 'bh1', type: 'bh1750', props: { lux: 500 }, runtimeState: {} },
      { id: 'ina1', type: 'ina219', props: { address: '0x40', voltage: 12.0, current: 250 }, runtimeState: {} },
      { id: 'ccs1', type: 'ccs811', props: { eco2: 650, tvoc: 42 }, runtimeState: {} },
      { id: 'ox1', type: 'max30102', props: { spo2: 98, bpm: 72 }, runtimeState: {} },
      { id: 'tcs1', type: 'tcs34725', props: { red: 200, green: 100, blue: 50, clear: 400 }, runtimeState: {} },
      { id: 'vl1', type: 'vl53l0x', props: { distance: 321 }, runtimeState: {} },
      { id: 'dac1', type: 'ic_mcp4725', props: { address: '0x60', dacValue: 0 }, runtimeState: {} },
    ];
    const hub = new I2cDeviceHub(createMockSim(), { getComponents: () => comps });

    expect(hub.readBlock(0x68, 1, 0x75)).toEqual([0x68]);
    const axBytes = hub.readBlock(0x68, 2, 0x3b);
    expect((axBytes[0] << 8) | axBytes[1]).toBe(120);

    const bhBytes = hub.readBlock(0x23, 2);
    expect(((bhBytes[0] << 8) | bhBytes[1]) / 1.2).toBeCloseTo(500, 0);

    const busBytes = hub.readBlock(0x40, 2, 0x02);
    const busMv = ((((busBytes[0] << 8) | busBytes[1]) >> 3) * 4);
    expect(busMv).toBeCloseTo(12000, -1);

    expect(hub.readBlock(0x5a, 1, 0x20)).toEqual([0x81]);
    const ccsData = hub.readBlock(0x5a, 4, 0x02);
    expect((ccsData[0] << 8) | ccsData[1]).toBe(650);
    expect((ccsData[2] << 8) | ccsData[3]).toBe(42);

    expect(hub.readBlock(0x57, 1, 0xff)).toEqual([0x15]);
    expect(hub.readBlock(0x29, 1, 0x80 | 0x12)).toEqual([0x44]);

    const vlRange = hub.readBlock(0x29, 2, 0x1e);
    expect((vlRange[0] << 8) | vlRange[1]).toBe(321);

    hub.writeBlock(0x60, [0x40, 0x80, 0x00]); // 2048
    expect(comps[7].runtimeState._i2cWritten).toBe(2048);
  });
});

describe('Cycle-accurate protocol decoders & responders', () => {
  it('decodes TM1637 4-digit display commands and colon state', () => {
    const comp = { id: 'tm1', type: 'tm1637', props: {}, runtimeState: {} };
    const dec = new Tm1637ProtocolDecoder(comp, 2, 3);
    const sendByte = (b) => {
      for (let i = 0; i < 8; i++) {
        dec.update(0, (b >> i) & 1);
        dec.update(1, (b >> i) & 1);
      }
      dec.update(0, 0);
      dec.update(1, 0);
    };
    // Start
    dec.update(1, 1);
    dec.update(1, 0);
    sendByte(0xc0);
    sendByte(0x3f);
    sendByte(0x86); // digit 1 with colon bit 0x80
    dec.update(0, 0);
    dec.update(1, 0);
    dec.update(1, 1); // Stop

    expect(comp.runtimeState.digits.slice(0, 2)).toEqual([0x3f, 0x86]);
    expect(comp.runtimeState.colon).toBe(1);
  });

  it('decodes WS2812B 800 kHz GRB pulses into RGB LED array', () => {
    const frames = [];
    const ws = new Ws2812Decoder({
      pin: 6,
      clockHz: 16_000_000,
      onFrame: (f) => frames.push(f),
    });
    let cycle = 0;
    const sendBit = (bit) => {
      const high = bit ? 13 : 6;
      const low = bit ? 7 : 14;
      ws.onEdge(1, cycle);
      cycle += high;
      ws.onEdge(0, cycle);
      cycle += low;
    };
    const sendByte = (b) => {
      for (let i = 7; i >= 0; i--) sendBit((b >> i) & 1);
    };
    // GRB: G=0x10, R=0xFF, B=0x22
    sendByte(0x10);
    sendByte(0xff);
    sendByte(0x22);
    ws.pollIdle(cycle + 1000);

    expect(frames.length).toBe(1);
    expect(frames[0].leds).toEqual([{ r: 0xff, g: 0x10, b: 0x22 }]);
  });

  it('responds to DHT22 start pulse with valid 40-bit checksum waveform', () => {
    const comp = { id: 'd1', type: 'dht22', props: { temperature: 24.5, humidity: 55.2 }, runtimeState: {} };
    const dht = new DhtProtocolResponder(comp, 2, 16_000_000);
    dht.onHostPin(true, 0, 0);
    dht.onHostPin(false, 1, 16_000 * 2); // 2ms low -> release
    expect(dht.state).toBe('tx');
    expect(dht.segments.length).toBe(3 + 40 * 2 + 1);
    // Verify checksum inside built waveform
    const bytes = [0, 0, 0, 0, 0];
    for (let i = 0; i < 40; i++) {
      const hiSeg = dht.segments[3 + i * 2 + 1];
      const durUs = (hiSeg.end - hiSeg.start) / 16;
      const bit = durUs > 45 ? 1 : 0;
      bytes[i >> 3] = (bytes[i >> 3] << 1) | bit;
    }
    expect((bytes[0] + bytes[1] + bytes[2] + bytes[3]) & 0xff).toBe(bytes[4]);
    expect(((bytes[0] << 8) | bytes[1]) / 10).toBeCloseTo(55.2, 1);
    expect(((bytes[2] << 8) | bytes[3]) / 10).toBeCloseTo(24.5, 1);
  });

  it('responds to DS18B20 1-Wire Skip ROM + Read Scratchpad with valid CRC8', () => {
    const comp = { id: 'ds1', type: 'ds18b20', props: { temperature: 25.5 }, runtimeState: {} };
    const ow = new Ds18b20OneWireResponder(comp, 4, 16_000_000);
    let c = 0;
    const us = (u) => u * 16;
    // Reset 480 us
    ow.onHostPin(true, 0, c);
    c += us(480);
    ow.onHostPin(false, 1, c);
    expect(ow.samplePin(c + us(40))).toBe(0); // Presence pulse
    c += us(400);

    const writeByte = (b) => {
      for (let i = 0; i < 8; i++) {
        const bit = (b >> i) & 1;
        ow.onHostPin(true, 0, c);
        c += us(bit ? 6 : 60);
        ow.onHostPin(false, 1, c);
        c += us(bit ? 64 : 10);
      }
    };
    writeByte(0xcc); // Skip ROM
    writeByte(0xbe); // Read Scratchpad

    const sp = [];
    for (let byteIdx = 0; byteIdx < 9; byteIdx++) {
      let v = 0;
      for (let i = 0; i < 8; i++) {
        ow.onHostPin(true, 0, c);
        const bit = ow.samplePin(c + us(10));
        v |= (bit << i);
        c += us(6);
        ow.onHostPin(false, 1, c);
        c += us(60);
      }
      sp.push(v);
    }
    expect(crc8Maxim(sp.slice(0, 8))).toBe(sp[8]);
    const rawTemp = (sp[1] << 8) | sp[0];
    expect(rawTemp / 16).toBeCloseTo(25.5, 2);
  });

  it('responds to HC-SR04, HX711, MAX7219, MAX6675, and hardware SPI MCP3008', () => {
    const hcsr = new HcSr04Responder({ id: 'u1', type: 'hcsr04', props: { distance: 50 }, runtimeState: {} }, 9, 10, 16_000_000);
    hcsr.onTrigLevel(1, 0);
    hcsr.onTrigLevel(0, 160); // 10 us pulse
    expect(hcsr.sampleEcho(160 + 16 * 15)).toBe(1);
    expect(hcsr.sampleEcho(160 + 16 * (10 + 50 * 58 + 5))).toBe(0);

    const max72 = new Max7219BitBangDecoder({ id: 'm1', type: 'max7219', props: {}, runtimeState: {} }, 11, 10, 13);
    const word = 0x01a5; // row 1 = 0xA5
    max72.update(0, 0, 0);
    for (let i = 15; i >= 0; i--) {
      const bit = (word >> i) & 1;
      max72.update(bit, 0, 0);
      max72.update(bit, 0, 1);
    }
    max72.update(0, 1, 0);
    expect(max72.comp.runtimeState._spi.rows[0]).toBe(0xa5);

    const hx = new Hx711ProtocolResponder(
      { id: 'hx1', type: 'hx711', props: {}, runtimeState: {} },
      3,
      2,
      () => [{ id: 'lc1', type: 'load_cell', props: { weight: 1234 }, runtimeState: {} }],
    );
    let hxVal = 0;
    for (let i = 0; i < 24; i++) {
      hx.onSckLevel(1);
      hxVal = (hxVal << 1) | hx.sampleDt();
      hx.onSckLevel(0);
    }
    expect(hxVal).toBe(1234);

    const m6675 = new Max6675BitBangResponder({ id: 't1', type: 'max6675', props: { temperature: 100 }, runtimeState: {} }, 10, 13, 12);
    m6675.update(0, 0);
    let bits16 = m6675.sampleDo();
    for (let i = 1; i < 16; i++) {
      m6675.update(0, 1);
      m6675.update(0, 0);
      bits16 = (bits16 << 1) | m6675.sampleDo();
    }
    expect(((bits16 >> 3) & 0xfff) * 0.25).toBeCloseTo(100, 1);

    const mcp = { id: 'mcp1', type: 'ic_mcp3008', props: { ch2: 777 }, runtimeState: {} };
    const spiRouter = new SpiDeviceRouter(() => [mcp], () => 10, () => 0);
    spiRouter.transferByte(0x01);
    const b1 = spiRouter.transferByte(0xa0); // single-ended ch2
    const b2 = spiRouter.transferByte(0x00);
    expect(((b1 & 0x03) << 8) | b2).toBe(777);
  });
});

describe('Esp32QemuRunner firmware component messages & scaling', () => {
  it('handles servo, tone, SSD1306 I2C, BME280 I2C, and HC-SR04 pulse-in over /ws/esp32', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-esp32-comp-'));
    const flashDir = path.join(tmpDir, 'flash');
    const uart1Lines = [];
    const comps = [
      { id: 'bme1', type: 'bme280', props: { temperature: 22.5 }, runtimeState: {} },
      { id: 'sr1', type: 'hcsr04', props: { distance: 42 }, runtimeState: {} },
      { id: 'pot1', type: 'potentiometer', props: { value: 512 }, runtimeState: {} },
    ];

    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'esp32comp.db'),
      flashDir,
      resolveQemuBinary: () => '/mock/bin/qemu-system-xtensa',
      qemuSpawn: (_bin, args) => {
        const proc = new EventEmitter();
        proc.stdin = new PassThrough();
        proc.stdout = new PassThrough();
        proc.stderr = new PassThrough();
        proc.kill = (sig) => {
          if (sock) sock.destroy();
          setImmediate(() => proc.emit('close', null, sig || 'SIGTERM'));
        };
        const tcpArg = args.find((a) => String(a).startsWith('tcp:127.0.0.1:'));
        const port = tcpArg ? Number.parseInt(tcpArg.split(':').pop(), 10) : 0;
        let sock = null;
        if (port > 0) {
          sock = net.connect({ host: '127.0.0.1', port }, () => {
            sock.write('S:13:90\nT:12:440\nI2R:76:D0:1\n');
          });
          sock.on('data', (chunk) => uart1Lines.push(chunk.toString('utf8')));
          sock.on('error', () => {});
        }
        return proc;
      },
      runCli: async (_bin, args) => {
        if (args[0] === 'compile') {
          const outDir = args[args.indexOf('--output-dir') + 1];
          const merged = Buffer.alloc(4 * 1024 * 1024, 0xff);
          merged[0x1000] = 0xe9;
          fs.writeFileSync(path.join(outDir, 'sketch.ino.merged.bin'), merged);
          return { code: 0, stdout: JSON.stringify({ success: true }), stderr: '' };
        }
        return { code: 0, stdout: '{}', stderr: '' };
      },
    });

    try {
      const buildRes = await fetch(`http://127.0.0.1:${srv.port}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ board: 'esp32_devkit_v1', code: 'void setup(){} void loop(){}' }),
      }).then((r) => r.json());

      const sim = createMockSim('esp32_devkit_v1');
      sim.pinStates.pin_34 = 512; // 10-bit 512 -> should scale to ~2050 when canvas has components
      const runner = new Esp32QemuRunner(buildRes, sim, {
        WebSocket,
        wsUrl: `ws://127.0.0.1:${srv.port}/ws/esp32`,
        canvas: {
          components: comps,
          _getConnectedPinNum: (id, pid) => (id === 'sr1' && pid === 'echo' ? 18 : null),
        },
        getComponents: () => comps,
      });

      let active = true;
      const runPromise = runner.run(() => active);
      await new Promise((r) => setTimeout(r, 150));
      active = false;
      runner.dispose();
      await runPromise;

      expect(sim._servoAngles.pin_13).toBe(90);
      expect(sim._pinFrequencies.pin_12).toBe(440);
      const joined = uart1Lines.join('');
      expect(joined).toContain('H:18:2436\n');
      expect(joined).toContain('A:34:2050\n');
      expect(joined).toContain('R:60\n');
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Real arduino-cli compilation & avr8js execution with component libraries', () => {
  const cliBin = resolveArduinoCliPath();
  const hasRealCli = fs.existsSync(cliBin);

  it.skipIf(!hasRealCli)('runs real compiled Arduino DHT + BH1750 + Servo firmware in avr8js', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-avr-comp-real-'));
    const srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'avr-comp-real.db'),
    });

    try {
      const base = `http://127.0.0.1:${srv.port}`;
      const libsRes = await fetch(`${base}/api/compile/libs`).then((r) => r.json());
      const libNames = new Set((libsRes.libraries || []).map((l) => l.name));
      if (!libNames.has('BH1750') || !libNames.has('Servo') || !libNames.has('DHT sensor library')) return;

      const compileRes = await fetch(`${base}/api/compile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          board: 'arduino_uno',
          code: `
#include <Wire.h>
#include <BH1750.h>
#include <Servo.h>
#include <DHT.h>

BH1750 lightMeter;
Servo myservo;
DHT dht(2, DHT22);

void setup() {
  Serial.begin(115200);
  Wire.begin();
  lightMeter.begin();
  myservo.attach(9);
  myservo.write(135);
  dht.begin();
  float lux = lightMeter.readLightLevel();
  Serial.print("LUX=");
  Serial.println((int)lux);
}
void loop() {}
`,
        }),
      }).then((r) => r.json());

      expect(compileRes.ok).toBe(true);
      expect(compileRes.hex).toBeTruthy();

      const comps = [
        { id: 'bh1', type: 'bh1750', props: { lux: 650 }, runtimeState: {} },
        { id: 'dht1', type: 'dht22', props: { temperature: 23.4, humidity: 58.0 }, runtimeState: {} },
      ];
      const sim = createMockSim('arduino_uno');
      const runner = new AvrFirmwareRunner(compileRes.hex, sim, {
        canvas: {
          components: comps,
          _getConnectedPinNum: (id, pid) => (id === 'dht1' && pid === 'data' ? 2 : null),
        },
        getComponents: () => comps,
      });

      const deadline = Date.now() + 15_000;
      while (runner.cpu.cycles < 6_000_000 && Date.now() < deadline) {
        runner.stepCycles(250_000, 200);
      }
      runner.dispose();

      const serialOut = sim._serialChunks.join('');
      expect(serialOut).toContain('LUX=650');
      expect(sim._servoAngles.pin_9).toBeGreaterThanOrEqual(130);
      expect(sim._servoAngles.pin_9).toBeLessThanOrEqual(140);
    } finally {
      await srv.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 150_000);
});
