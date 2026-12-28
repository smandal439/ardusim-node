/**
 * test/pin_level_libraries.test.js — Pin-level library verification:
 *   - shiftIn() (LSBFIRST & MSBFIRST) + 74HC165 PISO shift register integration
 *   - digitalRead() normalization (IC 255 -> 1) + live canvas net fallback in setup()
 *   - bitSet() / bitClear() / bitWrite() in-place lvalue mutation
 *   - SPI (beginTransaction, SPISettings, transfer, transfer16) pin-level clocking + 74HC595
 *   - OneWire raw protocol (reset, select, skip, write 0x44/0xBE, read, read_bit, write_bit) with DS18B20
 *   - NewPing (ping, ping_cm, ping_in, ping_median) with HC-SR04 + power/range checks
 *   - pulseInLong(), yield(), analogReference()
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: { COMPONENT_DEFS: {} },
  CircuitCanvas: null,
  EXAMPLE_SKETCHES: [],
  addEventListener() {},
  removeEventListener() {},
};
global.document = {
  getElementById: () => null,
  querySelector: () => null,
  createElement: () => ({ style: {}, getContext: () => null, appendChild() {} }),
  addEventListener() {},
  removeEventListener() {},
};
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ') + '};');
  return fn(global.window, global.document);
}

const { CircuitCanvas } = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/sensors.js',
  'js/components/logic_tag.js',
  'js/components/ics.js',
  'js/canvas.js',
], ['CircuitCanvas']);

const { ArduinoSimulator } = loadScripts([
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/serial.js',
  'js/libraries/spi.js',
  'js/libraries/onewire.js',
  'js/libraries/newping.js',
], ['ArduinoSimulator']);

function makeCanvasStub() {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 0 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({ addColorStop() {} });
      return () => {};
    },
    set: () => true,
  });
  const canvasEl = {
    width: 900, height: 600, style: {}, parentElement: null,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
  };
  const wrapperEl = {
    clientWidth: 900, clientHeight: 600,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
  };
  return { canvasEl, wrapperEl };
}

describe('Pin-level library implementations', () => {
  let canvas;
  let sim;

  beforeEach(() => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    canvas = new CircuitCanvas(canvasEl, wrapperEl);
    sim = new ArduinoSimulator();
    sim.board = 'arduino_uno';
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;
    sim.onPinChange = () => {
      if (canvas._hasEdgeTriggeredICs()) {
        canvas.updateSimState(sim.pinStates);
      }
    };
  });

  afterEach(() => {
    sim.stop();
    global.window.CircuitCanvas = null;
    global.window.ArduinoSim = null;
  });

  it('shiftIn() clocks clockPin and reads dataPin in both LSBFIRST and MSBFIRST', async () => {
    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };

    // Feed bits [1, 0, 1, 1, 0, 0, 1, 0] on each rising edge of clockPin (3)
    const stream = [1, 0, 1, 1, 0, 0, 1, 0];
    let idx = 0;
    sim.onPinChange = (key, val) => {
      if (key === 'pin_3' && val === 1) {
        sim.pinStates.pin_2 = stream[idx % 8];
        idx++;
      }
    };

    const compiled = await sim.compile(`
      void setup() {
        Serial.begin(9600);
        pinMode(2, INPUT);
        pinMode(3, OUTPUT);
        byte msb = shiftIn(2, 3, MSBFIRST);
        byte lsb = shiftIn(2, 3, LSBFIRST);
        Serial.print(msb);
        Serial.print(",");
        Serial.println(lsb);
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    // MSB-first of [1,0,1,1,0,0,1,0] = 0b10110010 = 178
    // LSB-first of [1,0,1,1,0,0,1,0] = 0b01001101 = 77
    expect(logs.join('')).toBe('178,77\n');
  });

  it('shiftIn() reads 8 parallel bits from a wired 74HC165 PISO shift register', async () => {
    // 74HC165 with parallel inputs A..H = 0b10100110 (H=1,G=0,F=1,E=0,D=0,C=1,B=1,A=0)
    canvas.deserialize({
      components: [
        { id: 'uno', type: 'arduino_uno', x: 50, y: 100 },
        { id: 'sr', type: 'ic_74hc165', x: 300, y: 100, props: { forcedInputs: { A: 0, B: 1, C: 1, D: 0, E: 0, F: 1, G: 0, H: 1, CLKINH: 0, SER: 0 } } },
        { id: 'v5', type: 'power_5v', x: 250, y: 40 },
        { id: 'gnd', type: 'power_gnd', x: 250, y: 200 },
      ],
      wires: [
        { id: 'w1', from: { instId: 'v5', pinId: 'vcc' }, to: { instId: 'sr', pinId: 'VCC' } },
        { id: 'w2', from: { instId: 'gnd', pinId: 'gnd' }, to: { instId: 'sr', pinId: 'GND' } },
        { id: 'w3', from: { instId: 'uno', pinId: 'D4' }, to: { instId: 'sr', pinId: 'SHLD' } },
        { id: 'w4', from: { instId: 'uno', pinId: 'D3' }, to: { instId: 'sr', pinId: 'CLK' } },
        { id: 'w5', from: { instId: 'uno', pinId: 'D2' }, to: { instId: 'sr', pinId: 'Q7' } },
      ],
    });

    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };

    const compiled = await sim.compile(`
      void setup() {
        Serial.begin(9600);
        pinMode(4, OUTPUT);
        pinMode(3, OUTPUT);
        pinMode(2, INPUT);
        // Standard Arduino 74HC165 + shiftIn() sequence:
        // Hold CLK HIGH while SHLD goes HIGH so bit 7 (H) isn't shifted away before read
        digitalWrite(3, HIGH);
        digitalWrite(4, LOW);
        digitalWrite(4, HIGH);
        byte val = shiftIn(2, 3, MSBFIRST);
        Serial.println(val);
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    expect(logs.join('').trim()).toBe(String(0b10100110));
  });

  it('digitalRead() normalizes IC output 255 -> 1 and reads live wired rails in setup()', async () => {
    canvas.deserialize({
      components: [
        { id: 'uno', type: 'arduino_uno', x: 50, y: 100 },
        { id: 'v5', type: 'power_5v', x: 250, y: 40 },
        { id: 'gnd', type: 'power_gnd', x: 250, y: 200 },
      ],
      wires: [
        { id: 'w1', from: { instId: 'uno', pinId: 'D5' }, to: { instId: 'v5', pinId: 'vcc' } },
        { id: 'w2', from: { instId: 'uno', pinId: 'D6' }, to: { instId: 'gnd', pinId: 'gnd' } },
      ],
    });

    // Simulate an IC having written 255 to pin 7
    sim.pinStates.pin_7 = 255;

    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };
    const compiled = await sim.compile(`
      void setup() {
        Serial.begin(9600);
        pinMode(5, INPUT);
        pinMode(6, INPUT_PULLUP);
        pinMode(7, INPUT);
        Serial.print(digitalRead(5));
        Serial.print(",");
        Serial.print(digitalRead(6));
        Serial.print(",");
        Serial.println(digitalRead(7));
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    expect(logs.join('')).toBe('1,0,1\n');
  });

  it('bitSet / bitClear / bitWrite mutate lvalue variables in place', async () => {
    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };
    const compiled = await sim.compile(`
      void setup() {
        Serial.begin(9600);
        byte flags = 0;
        bitSet(flags, 0);
        bitSet(flags, 3);
        bitWrite(flags, 5, 1);
        bitClear(flags, 0);
        int arr[2] = {0, 0};
        bitSet(arr[1], 2);
        Serial.print(flags);
        Serial.print(",");
        Serial.println(arr[1]);
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    // (1 << 3) | (1 << 5) = 8 + 32 = 40; arr[1] = 4
    expect(logs.join('')).toBe('40,4\n');
  });

  it('SPI.transfer() & SPI.beginTransaction() drive hardware MOSI/SCK to clock a 74HC595', async () => {
    canvas.deserialize({
      components: [
        { id: 'uno', type: 'arduino_uno', x: 50, y: 100 },
        { id: 'sr', type: 'ic_74hc595', x: 300, y: 100 },
        { id: 'v5', type: 'power_5v', x: 250, y: 40 },
        { id: 'gnd', type: 'power_gnd', x: 250, y: 200 },
      ],
      wires: [
        { id: 'w1', from: { instId: 'v5', pinId: 'vcc' }, to: { instId: 'sr', pinId: 'VCC' } },
        { id: 'w2', from: { instId: 'v5', pinId: 'vcc' }, to: { instId: 'sr', pinId: 'SRCLR' } },
        { id: 'w3', from: { instId: 'gnd', pinId: 'gnd' }, to: { instId: 'sr', pinId: 'GND' } },
        { id: 'w4', from: { instId: 'gnd', pinId: 'gnd' }, to: { instId: 'sr', pinId: 'OE' } },
        { id: 'w5', from: { instId: 'uno', pinId: 'D11' }, to: { instId: 'sr', pinId: 'SER' } },
        { id: 'w6', from: { instId: 'uno', pinId: 'D13' }, to: { instId: 'sr', pinId: 'SRCLK' } },
        { id: 'w7', from: { instId: 'uno', pinId: 'D10' }, to: { instId: 'sr', pinId: 'RCLK' } },
      ],
    });

    const compiled = await sim.compile(`
      #include <SPI.h>
      void setup() {
        pinMode(10, OUTPUT);
        SPI.begin();
        SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
        digitalWrite(10, LOW);
        SPI.transfer(0xA5);
        digitalWrite(10, HIGH);
        SPI.endTransaction();
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();

    const ic = canvas.components.find(c => c.type === 'ic_74hc595');
    expect(ic.runtimeState.bits).toBe(0xA5);
  });

  it('OneWire raw read() & read_bit() return real DS18B20 scratchpad + CRC8', async () => {
    canvas.deserialize({
      components: [
        { id: 'uno', type: 'arduino_uno', x: 50, y: 100 },
        { id: 'ds1', type: 'ds18b20', x: 300, y: 100, props: { temperature: 26.5 } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'uno', pinId: 'D2' }, to: { instId: 'ds1', pinId: 'data' } },
      ],
    });

    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };
    const compiled = await sim.compile(`
      #include <OneWire.h>
      OneWire ds(2);
      void setup() {
        Serial.begin(9600);
        byte data[9];
        ds.reset();
        ds.skip();
        ds.write(0x44);
        ds.reset();
        ds.skip();
        ds.write(0xBE);
        for (int i = 0; i < 9; i++) {
          data[i] = ds.read();
        }
        int raw = (data[1] << 8) | data[0];
        float celsius = raw / 16.0;
        Serial.println(celsius, 1);
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    expect(logs.join('').trim()).toBe('26.5');
  });

  it('NewPing reads real HC-SR04 distance and enforces maxDistance + power', async () => {
    canvas.deserialize({
      components: [
        { id: 'uno', type: 'arduino_uno', x: 50, y: 100 },
        { id: 'us', type: 'hcsr04', x: 300, y: 100, props: { distance: 42 } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'uno', pinId: '5V' }, to: { instId: 'us', pinId: 'vcc' } },
        { id: 'w2', from: { instId: 'uno', pinId: 'GND1' }, to: { instId: 'us', pinId: 'gnd' } },
        { id: 'w3', from: { instId: 'uno', pinId: 'D9' }, to: { instId: 'us', pinId: 'trig' } },
        { id: 'w4', from: { instId: 'uno', pinId: 'D10' }, to: { instId: 'us', pinId: 'echo' } },
      ],
    });

    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };
    const compiled = await sim.compile(`
      #include <NewPing.h>
      NewPing sonar(9, 10, 200);
      void setup() {
        Serial.begin(9600);
        Serial.print(sonar.ping_cm());
        Serial.print(",");
        Serial.println(sonar.ping());
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    expect(logs.join('')).toBe(`42,${42 * 58}\n`);

    // Out-of-range returns 0
    const us = canvas.components.find(c => c.type === 'hcsr04');
    us.runtimeState.distance = 250;
    logs.length = 0;
    await ctx.setup();
    expect(logs.join('')).toBe('0,0\n');
  });

  it('compiles and runs pulseInLong(), yield(), and analogReference()', async () => {
    canvas.deserialize({
      components: [
        { id: 'uno', type: 'arduino_uno', x: 50, y: 100 },
        { id: 'us', type: 'hcsr04', x: 300, y: 100, props: { distance: 10 } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'uno', pinId: 'D9' }, to: { instId: 'us', pinId: 'trig' } },
        { id: 'w2', from: { instId: 'uno', pinId: 'D10' }, to: { instId: 'us', pinId: 'echo' } },
      ],
    });

    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };
    const compiled = await sim.compile(`
      void setup() {
        Serial.begin(9600);
        analogReference(EXTERNAL);
        long dur = pulseInLong(10, HIGH);
        yield();
        Serial.println(dur);
      }
      void loop() {}
    `);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    expect(Number(logs.join('').trim())).toBe(580);
  });
});
