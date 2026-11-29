import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: { COMPONENT_DEFS: {} },
  ArduinoSim: null,
  CircuitCanvas: null,
  addEventListener() {},
  removeEventListener() {},
};
global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, getContext: () => null, appendChild() {} }),
  addEventListener() {},
  removeEventListener() {},
};
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = (fn) => setTimeout(fn, 16);
global.cancelAnimationFrame = (id) => clearTimeout(id);

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};');
  return fn(global.window, global.document);
}

function makeCanvasStub() {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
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
    addEventListener() {}, removeEventListener() {},
  };
  return { canvasEl, wrapperEl, ctx };
}

describe('Breadboard-Friendly Component Pins & Actual Dimensions', () => {
  let CircuitCanvas, ElectricalEngine, COMPONENT_DEFS;

  beforeAll(() => {
    const loaded = loadScripts([
      'js/electrical.js',
      'js/components/base.js',
      'js/components/boards.js',
      'js/components/input.js',
      'js/components/passive.js',
      'js/components/sensors.js',
      'js/components/power.js',
      'js/canvas.js',
    ], ['CircuitCanvas', 'ElectricalEngine', 'COMPONENT_DEFS']);
    CircuitCanvas = loaded.CircuitCanvas;
    ElectricalEngine = loaded.ElectricalEngine;
    COMPONENT_DEFS = loaded.COMPONENT_DEFS;
  });

  describe('Arduino Nano standard 0.1" (17px) breadboard pitch and row gap', () => {
    it('has 17px pin pitch along both 15-pin headers', () => {
      const nano = COMPONENT_DEFS['arduino_nano'];
      expect(nano).toBeDefined();
      expect(nano.width).toBe(270);
      expect(nano.height).toBe(80);

      // Top row: D13 to VIN (15 pins)
      const topPins = nano.pins.filter(p => p.side === 'top');
      expect(topPins.length).toBe(15);
      for (let i = 0; i < topPins.length - 1; i++) {
        expect(topPins[i + 1].x - topPins[i].x).toBe(17);
        expect(topPins[i].y).toBe(12);
      }

      // Bottom row: TX0 to D12 (15 pins)
      const botPins = nano.pins.filter(p => p.side === 'bottom');
      expect(botPins.length).toBe(15);
      for (let i = 0; i < botPins.length - 1; i++) {
        expect(botPins[i + 1].x - botPins[i].x).toBe(17);
        expect(botPins[i].y).toBe(68);
      }

      // Row gap between top and bottom headers is 56px (straddles breadboard trough row c to row g)
      expect(botPins[0].y - topPins[0].y).toBe(56);
    });
  });

  describe('Push Button breadboard pitch and trough straddle', () => {
    it('has 34px hole span (2 * 17px) and 42px trough straddle height', () => {
      const btn = COMPONENT_DEFS['push_button'];
      expect(btn).toBeDefined();
      expect(btn.width).toBe(48);
      expect(btn.height).toBe(42);

      const p1 = btn.pins.find(p => p.id === 'p1');
      const p2 = btn.pins.find(p => p.id === 'p2');
      const p3 = btn.pins.find(p => p.id === 'p3');
      const p4 = btn.pins.find(p => p.id === 'p4');

      expect(p2.x - p1.x).toBe(34); // 2 breadboard pitches
      expect(p4.x - p3.x).toBe(34);
      expect(p3.y - p1.y).toBe(42); // row d to row g across trough
      expect(p4.y - p2.y).toBe(42);
    });
  });

  describe('DIP Switch standard 17px pitch', () => {
    it('has 17px pitch across all 8 pins', () => {
      const dip = COMPONENT_DEFS['dip_switch'];
      expect(dip).toBeDefined();
      expect(dip.width).toBe(136);
      for (let i = 1; i <= 8; i++) {
        const pin = dip.pins.find(p => p.id === `${i}`);
        expect(pin).toBeDefined();
        expect(pin.x).toBe(8.5 + (i - 1) * 17);
      }
    });
  });

  describe('Diode 1N4007 breadboard hole span', () => {
    it('has 34px lead span (2 * 17px breadboard pitch)', () => {
      const diode = COMPONENT_DEFS['diode_1n4007'];
      expect(diode).toBeDefined();
      expect(diode.width).toBe(42);
      const a = diode.pins.find(p => p.id === 'anode');
      const c = diode.pins.find(p => p.id === 'cathode');
      expect(c.x - a.x).toBe(34);
    });
  });

  describe('TO-92 Transistors (BJT, MOSFET, JFET) standard 17px inline leads', () => {
    const to92Types = ['npn_transistor', 'pnp_transistor', 'n_mosfet', 'p_mosfet', 'n_jfet', 'p_jfet'];

    to92Types.forEach(type => {
      it(`${type} has 17px pitch inline bottom leads`, () => {
        const comp = COMPONENT_DEFS[type];
        expect(comp).toBeDefined();
        expect(comp.width).toBe(51);
        expect(comp.height).toBe(50);
        expect(comp.pins.length).toBe(3);

        const xs = comp.pins.map(p => p.x);
        expect(xs).toEqual([8.5, 25.5, 42.5]);
        expect(xs[1] - xs[0]).toBe(17);
        expect(xs[2] - xs[1]).toBe(17);
        comp.pins.forEach(p => {
          expect(p.y).toBe(50);
          expect(p.side).toBe('bottom');
        });
      });
    });
  });

  describe('Sensor modules standard 17px breadboard pitch', () => {
    const sensorPitchTests = [
      { type: 'dht11', width: 68, pins: ['vcc', 'data', 'nc', 'gnd'], xs: [8.5, 25.5, 42.5, 59.5] },
      { type: 'ds18b20', width: 68, pins: ['gnd', 'data', 'vcc'], xs: [17, 34, 51] },
      { type: 'hcsr04', width: 100, pins: ['vcc', 'trig', 'echo', 'gnd'], xs: [24.5, 41.5, 58.5, 75.5] },
      { type: 'ldr', width: 50, pins: ['vcc', 'a', 'gnd'], xs: [8, 25, 42] },
      { type: 'pir', width: 56, pins: ['vcc', 'out', 'gnd'], xs: [11, 28, 45] },
      { type: 'lm35_sensor', width: 60, pins: ['VCC', 'OUT', 'GND'], xs: [13, 30, 47] },
      { type: 'mpu6050', width: 80, pins: ['VCC', 'GND', 'SCL', 'SDA'], xs: [14.5, 31.5, 48.5, 65.5] },
      { type: 'bme280', width: 68, pins: ['VCC', 'GND', 'SCL', 'SDA'], xs: [8.5, 25.5, 42.5, 59.5] },
      { type: 'vl53l0x', width: 68, pins: ['VCC', 'GND', 'SCL', 'SDA'], xs: [8.5, 25.5, 42.5, 59.5] },
      { type: 'ir_obstacle', width: 54, pins: ['VCC', 'GND', 'OUT'], xs: [10, 27, 44] },
      { type: 'ir_receiver', width: 48, pins: ['OUT', 'GND', 'VCC'], xs: [7, 24, 41] },
    ];

    sensorPitchTests.forEach(({ type, width, pins, xs }) => {
      it(`${type} has width ${width} and 17px pitch across pins`, () => {
        const comp = COMPONENT_DEFS[type];
        expect(comp).toBeDefined();
        expect(comp.width).toBe(width);
        pins.forEach((pid, i) => {
          const pin = comp.pins.find(p => p.id === pid);
          expect(pin).toBeDefined();
          expect(pin.x).toBe(xs[i]);
          if (i > 0) {
            expect(pin.x - xs[i - 1]).toBe(17);
          }
        });
      });
    });
  });

  describe('Direct breadboard physical insertion contact in ElectricalEngine', () => {
    it('connects component pins inserted into breadboard tie rows without wires', () => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const canvas = new CircuitCanvas(canvasEl, wrapperEl);

      // Place breadboard at (100, 100)
      const bb = canvas.addComponent('breadboard', 100, 100);

      // Find world coordinates of breadboard hole ut5 (upper column 5, row a)
      const bbDef = COMPONENT_DEFS['breadboard'];
      const holeUt5 = bbDef.pins.find(p => p.id === 'ut5');
      const holeUb5 = bbDef.pins.find(p => p.id === 'ub5');

      expect(holeUt5).toBeDefined();
      expect(holeUb5).toBeDefined();

      // Place transistor so base (pin 1 at x: 8.5, y: 50) directly lands on hole ub5
      const q1 = canvas.addComponent('npn_transistor', 200, 200);
      q1.x = bb.x + holeUb5.x - 8.5;
      q1.y = bb.y + holeUb5.y - 50;

      // Place 5V power source wired to ut5
      const pwr = canvas.addComponent('power_5v', 50, 50);
      canvas.wires.push({
        id: 'w1',
        from: { instId: pwr.id, pinId: 'vcc' },
        to: { instId: bb.id, pinId: 'ut5' },
      });

      // Build graph: base of q1 should be in the same net as 5V source via breadboard internal ties!
      canvas.engine.buildGraph(canvas.components, canvas.wires);

      const netBase = canvas.engine.pinToNet.get(`${q1.id}:base`);
      const netVcc = canvas.engine.pinToNet.get(`${pwr.id}:vcc`);

      expect(netBase).toBeDefined();
      expect(netVcc).toBeDefined();
      expect(netBase).toBe(netVcc); // Direct physical socketing contact!
    });
  });

  describe('Canvas _snapToBreadboard method', () => {
    it('snaps component position to cleanly align pins with breadboard holes', () => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const canvas = new CircuitCanvas(canvasEl, wrapperEl);

      const bb = canvas.addComponent('breadboard', 100, 100);
      const bbDef = COMPONENT_DEFS['breadboard'];
      const targetHole = bbDef.pins.find(p => p.id === 'um25');

      // Candidate pos roughly 1.5px away from alignment
      const candX = bb.x + targetHole.x - 8.5 + 1;
      const candY = bb.y + targetHole.y - 50 + 1;

      const snapped = canvas._snapToBreadboard({ type: 'npn_transistor', rotation: 0 }, candX, candY);

      // Snapped pos aligns pins within tolerance of breadboard holes
      const snappedBaseX = snapped.x + 8.5;
      const snappedBaseY = snapped.y + 50;

      expect(Math.abs(snappedBaseX - (bb.x + targetHole.x))).toBeLessThanOrEqual(1.5);
      expect(Math.abs(snappedBaseY - (bb.y + targetHole.y))).toBeLessThanOrEqual(1.5);
    });
  });
});
