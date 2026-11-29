/**
 * test/lpc2148_dac_sine.test.js — LPC2148 DAC Sine Wave example & runtime integration
 * Run: node node_modules/vitest/vitest.mjs run test/lpc2148_dac_sine.test.js
 */
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  CppTypes: {
    getTypePattern() {
      return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
    },
    getFullTypeRegex() {
      const pat = this.getTypePattern();
      return new RegExp(`(?:const\\s+)?(?:unsigned\\s+)?(?:${pat})\\s*\\*?\\s*`, 'g');
    },
  },
  ArduinoComponents: { COMPONENT_DEFS: {} },
  ArduinoSim: null,
  CircuitCanvas: null,
  EXAMPLE_SKETCHES: [],
  addEventListener() {},
  removeEventListener() {},
};
global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, getContext: () => null, appendChild() {}, addEventListener() {} }),
  addEventListener() {},
  removeEventListener() {},
  body: { appendChild() {} },
  documentElement: { style: {} },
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

const {
  CircuitCanvas,
  COMPONENT_DEFS,
  ArduinoSimulator,
  _dsoFindConnectedDAC,
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/dso.js',
  'js/components/probe.js',
  'js/canvas.js',
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/lpc2148.js',
], [
  'CircuitCanvas',
  'COMPONENT_DEFS',
  'ArduinoSimulator',
  '_dsoFindConnectedDAC',
]);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

function makeCanvas(components, wires) {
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
  const cc = new CircuitCanvas(canvasEl, wrapperEl);
  cc.components = components.map(c => ({
    ...c,
    props: { ...(COMPONENT_DEFS[c.type]?.defaultProps || {}), ...(c.props || {}) },
    runtimeState: { ...(c.runtimeState || {}) },
  }));
  cc.wires = wires.map(w => ({ ...w }));
  return cc;
}

describe('LPC2148 DAC Sine Wave example & runtime', () => {
  afterEach(() => {
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  it('transpiler does not double-prefix Math.sin / Math.round / Math.PI', () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const js = sim.transpile('void setup() {} void loop() { int v = Math.round(512 + 511 * Math.sin(Math.PI)); }');
    expect(js).not.toContain('Math.Math.');
    expect(js).toContain('Math.round(');
    expect(js).toContain('Math.sin(');
    expect(js).toContain('Math.PI');
  });

  it('Examples/lpc2148_dac_sine.json has valid circuit pins and is bundled in examples-data.js', () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_dac_sine.json'));
    expect(ex.id).toBe('lpc2148_dac_sine');
    expect(ex.files['sketch.c']).toContain('DACR');
    const types = Object.fromEntries(ex.circuit.components.map(c => [c.id, c.type]));
    for (const w of ex.circuit.wires) {
      for (const end of [w.from, w.to]) {
        const def = COMPONENT_DEFS[types[end.instId]];
        expect(def).toBeTruthy();
        expect(def.pins.some(p => p.id === end.pinId), `${types[end.instId]}.${end.pinId}`).toBe(true);
      }
    }
    expect(readSrc('js/simulator.js')).toContain("'lpc2148_dac_sine'");
    expect(readSrc('js/examples-data.js')).toContain('lpc2148_dac_sine');
  });

  it('compiles and executes lpc2148_dac_sine.json producing a 0..3.3V sine wave on P0.25 and DSO', async () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_dac_sine.json'));
    const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    sim.setSpeed(100);
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const compiled = await sim.compile(ex.files['sketch.c']);
    expect(compiled.ok, compiled.error).toBe(true);

    const { vals, fn } = sim._compiledCtx;
    const ctx = fn(...vals);
    expect(typeof ctx.setup).toBe('function');
    expect(typeof ctx.loop).toBe('function');

    await ctx.setup();
    expect(sim.pinModes['pin_25']).toBe('DAC');
    expect(sim.pinModes['pin_P0_25']).toBe('DAC');

    const dso = canvas.components.find(c => c.type === 'dso_4ch');
    const board = canvas.components.find(c => c.type === 'lpc2148');
    expect(dso).toBeTruthy();
    expect(board).toBeTruthy();

    // Stub _delayPromise so loop() runs immediately without wall-clock waiting
    sim._delayPromise = () => Promise.resolve();

    const voltages = [];
    for (let i = 0; i < 45; i++) {
      await ctx.loop();
      canvas.updateSimState(sim.pinStates);
      voltages.push(sim.getPinVoltage(dso, 'ch1_in'));
      expect(canvas.engine.getVoltageAtPin(dso.id, 'ch1_in')).toBeCloseTo(voltages[voltages.length - 1], 4);
    }

    const minV = Math.min(...voltages);
    const maxV = Math.max(...voltages);
    expect(minV).toBeLessThan(0.1);
    expect(maxV).toBeGreaterThan(3.2);
    expect(maxV).toBeLessThanOrEqual(3.301);

    // DSO recognizes LPC2148 P0_25 as DAC source and receives sub-frame history
    expect(_dsoFindConnectedDAC(dso, 'ch1_in')?.inst.id).toBe(board.id);
    expect(board._dacHistory.length).toBeGreaterThan(20);

    // Stepping DSO captures the sine samples into ch1 buffer
    sim.simTime = 0;
    dso._lastSampleTime = 0;
    sim.simTime = 45;
    COMPONENT_DEFS.dso_4ch.step(dso, sim);
    expect(dso._buffers.ch1.length).toBeGreaterThan(20);
    expect(Math.max(...dso._buffers.ch1)).toBeGreaterThan(3.2);
    expect(Math.min(...dso._buffers.ch1)).toBeLessThan(0.1);

    // Canvas _tracePinNet also resolves DAC voltage on P0_25
    const net = canvas._tracePinNet(dso.id, 'ch1_in');
    expect(net.sources.length + net.grounds.length).toBeGreaterThan(0);
  });

  it('preserves DAC mode on P0.25 if IO0DIR is written after PINSEL1', () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const rt = window.ArduinoLibs['LPC2148'].runtime(sim);
    rt._regW(0xE002C004, 2 << 18); // PINSEL1 P0.25 = AOUT
    rt._regW(0xE0028008, 0);       // IO0DIR = 0
    expect(sim.pinModes['pin_25']).toBe('DAC');
    rt._regW(0xE000C500, 512 << 6); // mid-scale DAC
    expect(sim._dacVoltages['pin_25']).toBeCloseTo((512 / 1023) * 3.3, 4);
  });
});
