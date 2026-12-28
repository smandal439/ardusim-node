/**
 * test/shift_out_74hc595.test.js — End-to-end verification of:
 *   - shiftOut() in js/libraries/math.js (LSBFIRST & MSBFIRST)
 *   - Edge-triggered 74HC595 shift & latch registers during shiftOut()
 *   - multi_led_array voltage/state resolution when driven by an IC (74HC595)
 *   - Examples/74hc_595_shift_resister.json full sketch + circuit integration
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
  'js/components/input.js',
  'js/components/output.js',
  'js/components/power.js',
  'js/components/logic_tag.js',
  'js/components/ics.js',
  'js/canvas.js',
], ['CircuitCanvas']);

const { ArduinoSimulator } = loadScripts([
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/serial.js',
], ['ArduinoSimulator']);

function makeCanvasStub() {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 0 });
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
  };
  return { canvasEl, wrapperEl };
}

describe('74HC595 Shift Register & shiftOut()', () => {
  let canvas;
  let sim;

  beforeEach(() => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    canvas = new CircuitCanvas(canvasEl, wrapperEl);
    sim = new ArduinoSimulator();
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

  it('shiftOut() toggles data & clock pins for both LSBFIRST and MSBFIRST', () => {
    const js = sim.transpile(`
      void setup() {
        pinMode(2, OUTPUT);
        pinMode(3, OUTPUT);
      }
      void loop() {}
    `);
    const ctx = sim.buildContext();
    new Function('_ctx', 'with(_ctx){ ' + js + ' }')(ctx);

    const edges = [];
    sim.onPinChange = (key, val) => {
      if (key === 'pin_3' && val === 1) {
        edges.push(sim.pinStates.pin_2);
      }
    };

    // 0b10110010 = 0xB2: LSB-first is 0,1,0,0,1,1,0,1
    ctx._a.shiftOut(2, 3, 0, 0xB2);
    expect(edges).toEqual([0, 1, 0, 0, 1, 1, 0, 1]);

    edges.length = 0;
    // MSB-first is 1,0,1,1,0,0,1,0
    ctx._a.shiftOut(2, 3, 1, 0xB2);
    expect(edges).toEqual([1, 0, 1, 1, 0, 0, 1, 0]);
  });

  it('runs Examples/74hc_595_shift_resister.json and lights multi_led_array', async () => {
    const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'Examples', '74hc_595_shift_resister.json'), 'utf8'));
    canvas.deserialize(ex.circuit);

    const ic = canvas.components.find(c => c.type === 'ic_74hc595');
    const leds = canvas.components.find(c => c.type === 'multi_led_array');
    expect(ic).toBeTruthy();
    expect(leds).toBeTruthy();

    const code = ex.files['sketch.ino'];
    const js = sim.transpile(code);
    const ctx = sim.buildContext();

    // Stub delay so loop steps immediately without waiting 1000ms real time,
    // and capture each latched value right when delay(1000) is reached.
    const snapshots = [];
    ctx._a.delay = async () => {
      canvas.updateSimState(sim.pinStates);
      snapshots.push({
        bits: ic.runtimeState.bits,
        leds: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8'].map(p => leds.runtimeState[p]),
      });
      if (snapshots.length >= 6) {
        sim.isRunning = false;
        throw new Error('__STOP_TEST__');
      }
    };

    sim.isRunning = true;
    const runner = new Function('_ctx', `
      with (_ctx) {
        ${js}
        return (async () => {
          await setup();
          while (sim.isRunning) {
            await loop();
          }
        })();
      }
    `);
    ctx.sim = sim;
    try {
      await runner(ctx);
    } catch (e) {
      if (e.message !== '__STOP_TEST__') throw e;
    }

    // i = 0 -> LSBFIRST -> 0x00 -> all LEDs off
    expect(snapshots[0].bits).toBe(0x00);
    expect(snapshots[0].leds).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);

    // i = 1 -> LSBFIRST sends 1 first -> ends up in QH (bit 7 = 0x80) -> LED l8 lit
    expect(snapshots[1].bits).toBe(0x80);
    expect(snapshots[1].leds).toEqual([0, 0, 0, 0, 0, 0, 0, 255]);

    // i = 2 -> LSBFIRST sends 0,1,0... -> ends up in QG (bit 6 = 0x40) -> LED l7 lit
    expect(snapshots[2].bits).toBe(0x40);
    expect(snapshots[2].leds).toEqual([0, 0, 0, 0, 0, 0, 255, 0]);

    // i = 3 -> LSBFIRST sends 1,1,0... -> QH & QG (0xC0) -> LEDs l7 & l8 lit
    expect(snapshots[3].bits).toBe(0xC0);
    expect(snapshots[3].leds).toEqual([0, 0, 0, 0, 0, 0, 255, 255]);

    // i = 5 (0b101) -> LSBFIRST sends 1,0,1,0... -> QH & QF (0xA0) -> LEDs l6 & l8 lit
    expect(snapshots[5].bits).toBe(0xA0);
    expect(snapshots[5].leds).toEqual([0, 0, 0, 0, 0, 255, 0, 255]);

    // draw() should also render without throwing
    expect(() => canvas._render()).not.toThrow();
  });

  it('keeps multi_led_array dark if its GND pin is wired to a floating net', () => {
    const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'Examples', '74hc_595_shift_resister.json'), 'utf8'));
    // Remove ground wire from multi_led_array (leaving gnd wired to nothing, or wire to an unconnected resistor)
    const leds = ex.circuit.components.find(c => c.type === 'multi_led_array');
    ex.circuit.components.push({ id: 'float_r', type: 'resistor', x: 0, y: 0, props: { value: 220 } });
    ex.circuit.wires = ex.circuit.wires.filter(w =>
      !(w.from.instId === leds.id && w.from.pinId === 'gnd') &&
      !(w.to.instId === leds.id && w.to.pinId === 'gnd'));
    ex.circuit.wires.push({ id: 'w_float', from: { instId: leds.id, pinId: 'gnd' }, to: { instId: 'float_r', pinId: 'p1' } });
    canvas.deserialize(ex.circuit);

    const ic = canvas.components.find(c => c.type === 'ic_74hc595');
    const ledsInst = canvas.components.find(c => c.type === 'multi_led_array');
    const js = sim.transpile(ex.files['sketch.ino']);
    const ctx = sim.buildContext();
    new Function('_ctx', 'with(_ctx){ ' + js + ' }')(ctx);

    ctx._a.digitalWrite(4, 0);
    ctx._a.shiftOut(2, 3, 1, 0xFF);
    ctx._a.digitalWrite(4, 1);
    canvas.updateSimState(sim.pinStates);

    expect(ic.runtimeState.bits).toBe(0xFF);
    expect(['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8'].map(p => ledsInst.runtimeState[p]))
      .toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('74HC595 QHn (pin 9) outputs non-inverted bit 7 of shift register for cascading', () => {
    const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'Examples', '74hc_595_shift_resister.json'), 'utf8'));
    canvas.deserialize(ex.circuit);
    const ic = canvas.components.find(c => c.type === 'ic_74hc595');
    const js = sim.transpile(ex.files['sketch.ino']);
    const ctx = sim.buildContext();
    new Function('_ctx', 'with(_ctx){ ' + js + ' }')(ctx);

    // MSBFIRST 0x80 puts 1 in bit 7 (_shiftReg = 0x80)
    ctx._a.shiftOut(2, 3, 1, 0x80);
    expect(ic.runtimeState._shiftReg).toBe(0x80);
    expect(ic.runtimeState.QHn).toBe(255);

    // MSBFIRST 0x7F puts 0 in bit 7 (_shiftReg = 0x7F)
    ctx._a.shiftOut(2, 3, 1, 0x7F);
    expect(ic.runtimeState._shiftReg).toBe(0x7F);
    expect(ic.runtimeState.QHn).toBe(0);
  });
});
