/**
 * test/dac0808_8051.test.js — DAC0808 8-Bit DAC IC & Intel 8051 integration
 *
 * Covers:
 *   - Component registration, Analog ICs catalog, DIP-16 SVG preview & badge
 *   - Authentic 16-pin DAC0808 datasheet pinout (A1 MSB .. A8 LSB, IOUT, VREF+/-, VCC/VEE/GND)
 *   - Binary weighting, reference scaling, VCC power check, forcedInputs support
 *   - ElectricalEngine & CircuitCanvas net solving (direct IOUT + LM741 I-to-V feedback)
 *   - End-to-end Intel 8051 assembly & Keil C51 driving DAC0808 via Port 1 + DSO capture
 *   - Examples/8051_dac0808_waveform.json schema, wiring, and loader registration
 *
 * Run: node node_modules/vitest/vitest.mjs run test/dac0808_8051.test.js
 */
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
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
};
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : window['${n}']`).join(', ') + '};');
  return fn(global.window, global.document);
}

const {
  COMPONENT_CATALOG,
  COMPONENT_DEFS,
  getComponentClass,
  createComponent,
  PIN_TYPE,
  ComponentSvg,
  ElectricalEngine,
  CircuitCanvas,
  ArduinoSimulator,
  _dsoFindConnectedDAC,
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/component-svg.js',
  'js/components/boards.js',
  'js/components/power.js',
  'js/components/passive.js',
  'js/components/probe.js',
  'js/components/dso.js',
  'js/components/ics.js',
  'js/canvas.js',
  'js/simulator.js',
  'js/libraries/intel8051_emulator.js',
  'js/libraries/intel8051_assembler.js',
  'js/libraries/intel8051_c.js',
  'js/libraries/intel8051.js',
], [
  'COMPONENT_CATALOG', 'COMPONENT_DEFS', 'getComponentClass', 'createComponent',
  'PIN_TYPE', 'ComponentSvg', 'ElectricalEngine', 'CircuitCanvas', 'ArduinoSimulator',
  '_dsoFindConnectedDAC',
]);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

function pinCtx() {
  return new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 0 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({ addColorStop() {} });
      return () => {};
    },
    set: () => true,
  });
}

function makeCanvas(components, wires) {
  const canvas = Object.create(CircuitCanvas.prototype);
  canvas.components = components;
  canvas.wires = wires;
  canvas.engine = new ElectricalEngine();
  canvas.zoom = 1;
  canvas._directContacts = null;
  canvas.getBoardInst = () => components.find(c => c.type === 'intel_8051') || null;
  return canvas;
}

describe('DAC0808 registration, catalog, SVG, and datasheet pinout', () => {
  it('is listed under Analog ICs in COMPONENT_CATALOG', () => {
    const analogGroup = COMPONENT_CATALOG.find(g => g.category === 'Analog ICs');
    expect(analogGroup).toBeTruthy();
    expect(analogGroup.ids).toContain('ic_dac0808');
  });

  it('has DIP-16 badge and valid SVG preview', () => {
    expect(ComponentSvg.getBadge('ic_dac0808')).toBe('DIP-16');
    const svg = ComponentSvg.getSvg('ic_dac0808');
    expect(svg).toContain('<svg');
    expect(svg).toContain('DAC0808');
  });

  it('has authentic 16-pin DIP datasheet pinout and matching class pins', () => {
    const def = COMPONENT_DEFS.ic_dac0808;
    expect(def).toBeTruthy();
    expect(def.width).toBe(136);
    expect(def.height).toBe(50);
    expect(def.pins).toHaveLength(16);

    const Cls = getComponentClass('ic_dac0808');
    expect(Cls).toBeTruthy();
    expect(Cls.prototype.getPins().map(p => p.id)).toEqual(def.pins.map(p => p.id));

    // Bottom pins 1..8 (left to right): NC, GND, VEE, IOUT, A1, A2, A3, A4
    expect(def.pins.slice(0, 8).map(p => p.id)).toEqual(['NC', 'GND', 'VEE', 'IOUT', 'A1', 'A2', 'A3', 'A4']);
    // Top pins 16..9 (left to right): COMP, VREFN, VREFP, VCC, A8, A7, A6, A5
    expect(def.pins.slice(8, 16).map(p => p.id)).toEqual(['COMP', 'VREFN', 'VREFP', 'VCC', 'A8', 'A7', 'A6', 'A5']);

    expect(def.pins.find(p => p.id === 'VCC').type).toBe(PIN_TYPE.POWER);
    expect(def.pins.find(p => p.id === 'GND').type).toBe(PIN_TYPE.GND);
  });

  it('draw() renders without throwing in active and idle states', () => {
    const def = COMPONENT_DEFS.ic_dac0808;
    expect(() => def.draw(pinCtx(), { x: 10, y: 20, runtimeState: { code: 0x80, vOut: 2.5, vRef: 5 }, props: {}, selected: true }, { isRunning: true })).not.toThrow();
    expect(() => def.draw(pinCtx(), { x: 0, y: 0, runtimeState: {}, props: {}, selected: false }, null)).not.toThrow();
  });

  it('is covered in all IC output allow-lists across simulator, canvas, and electrical', () => {
    expect(readSrc('js/simulator.js')).toContain("ic_dac0808: ['IOUT']");
    expect(readSrc('js/electrical.js')).toContain("ic_dac0808: ['IOUT']");
    const canvasSrc = readSrc('js/canvas.js');
    expect(canvasSrc).toContain("ic_dac0808: { pins: ['IOUT'], activeLow: [] }");
    expect(canvasSrc.split("ic_dac0808: ['IOUT']").length - 1).toBe(4);
  });
});

describe('DAC0808 conversion math and electrical behavior', () => {
  afterEach(() => {
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  it('converts 8-bit digital word (A1 MSB .. A8 LSB) to Iout and Vout', () => {
    const ic = createComponent({ id: 'dac1', type: 'ic_dac0808', x: 0, y: 0, props: { vRef: 5, rRef: 2500, rLoad: 2500 } });

    const evalCode = (byteVal) => {
      ic.props.forcedInputs = {
        A1: (byteVal >> 7) & 1,
        A2: (byteVal >> 6) & 1,
        A3: (byteVal >> 5) & 1,
        A4: (byteVal >> 4) & 1,
        A5: (byteVal >> 3) & 1,
        A6: (byteVal >> 2) & 1,
        A7: (byteVal >> 1) & 1,
        A8: byteVal & 1,
      };
      ic.update(null);
      return ic.runtimeState;
    };

    expect(evalCode(0x00).vOut).toBeCloseTo(0, 5);
    expect(evalCode(0x00).iOut_mA).toBeCloseTo(0, 5);

    // Bit weights: A1 (MSB) = 1/2, A8 (LSB) = 1/256
    expect(evalCode(0x80).vOut).toBeCloseTo(2.5, 4);
    expect(evalCode(0x80).iOut_mA).toBeCloseTo(1.0, 4);
    expect(evalCode(0x01).vOut).toBeCloseTo(5.0 / 256, 4);
    expect(evalCode(0xFF).vOut).toBeCloseTo(5.0 * (255 / 256), 4);
    expect(evalCode(0xFF).iOut_mA).toBeCloseTo(2.0 * (255 / 256), 4);
  });

  it('outputs 0V when VCC is wired to GND (unpowered)', () => {
    const gnd = { id: 'gnd1', type: 'power_gnd', x: 0, y: 0, props: {}, runtimeState: {} };
    const dac = { id: 'dac1', type: 'ic_dac0808', x: 0, y: 0, props: { forcedInputs: { A1: 1 } }, runtimeState: {} };
    const canvas = makeCanvas([gnd, dac], [
      { id: 'w1', from: { instId: 'gnd1', pinId: 'gnd' }, to: { instId: 'dac1', pinId: 'VCC' } },
    ]);
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = new ArduinoSimulator();
    canvas.updateSimState(global.window.ArduinoSim.pinStates);
    expect(dac.runtimeState.powered).toBe(false);
    expect(dac.runtimeState.vOut).toBe(0);
  });

  it('drives ElectricalEngine net and LM741 I-to-V feedback stage accurately', () => {
    const p5 = { id: 'v5', type: 'power_5v', x: 0, y: 0, props: {}, runtimeState: {} };
    const gnd = { id: 'gnd1', type: 'power_gnd', x: 0, y: 0, props: {}, runtimeState: {} };
    const dac = {
      id: 'dac1',
      type: 'ic_dac0808',
      x: 0,
      y: 0,
      props: { vRef: 5, rRef: 2500, rLoad: 2500, forcedInputs: { A1: 1, A2: 1 } }, // 0xC0 = 192 -> 1.5mA
      runtimeState: {},
    };
    const opamp = { id: 'op1', type: 'lm741', x: 0, y: 0, props: {}, runtimeState: {} };
    const rf = { id: 'r_f', type: 'resistor', x: 0, y: 0, props: { value: 2.5, unit: 'kΩ' }, runtimeState: {} };

    const canvas = makeCanvas([p5, gnd, dac, opamp, rf], [
      { id: 'w1', from: { instId: 'v5', pinId: 'vcc' }, to: { instId: 'dac1', pinId: 'VCC' } },
      { id: 'w2', from: { instId: 'v5', pinId: 'vcc' }, to: { instId: 'dac1', pinId: 'VREFP' } },
      { id: 'w3', from: { instId: 'gnd1', pinId: 'gnd' }, to: { instId: 'dac1', pinId: 'GND' } },
      { id: 'w4', from: { instId: 'v5', pinId: 'vcc' }, to: { instId: 'op1', pinId: 'VCCP' } },
      { id: 'w5', from: { instId: 'gnd1', pinId: 'gnd' }, to: { instId: 'op1', pinId: 'INP' } },
      { id: 'w6', from: { instId: 'dac1', pinId: 'IOUT' }, to: { instId: 'op1', pinId: 'INN' } },
      { id: 'w7', from: { instId: 'op1', pinId: 'INN' }, to: { instId: 'r_f', pinId: 'p1' } },
      { id: 'w8', from: { instId: 'op1', pinId: 'OUT' }, to: { instId: 'r_f', pinId: 'p2' } },
    ]);
    const sim = new ArduinoSimulator();
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    canvas.updateSimState(sim.pinStates);
    expect(dac.runtimeState.code).toBe(0xC0);
    expect(dac.runtimeState.iOut_mA).toBeCloseTo(1.5, 4);
    expect(canvas.engine.getVoltageAtPin('dac1', 'IOUT')).toBeCloseTo(3.75, 3);
    expect(opamp.runtimeState.vOut).toBeCloseTo(3.75, 3);
    expect(sim.getPinVoltage(opamp, 'OUT')).toBeCloseTo(3.75, 3);
  });
});

describe('End-to-end Intel 8051 + DAC0808 integration', () => {
  afterEach(() => {
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  function wire8051ToDac(asmOrC) {
    const ex = JSON.parse(readSrc('Examples/8051_dac0808_waveform.json'));
    const comps = ex.circuit.components.map(c => ({ ...c, props: { ...(c.props || {}) }, runtimeState: {} }));
    const wires = ex.circuit.wires.map(w => ({ ...w }));
    const canvas = makeCanvas(comps, wires);
    const sim = new ArduinoSimulator();
    sim.board = 'intel_8051';
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const lib = window.ArduinoLibs['Intel8051'];
    const transpiled = lib.transpile(asmOrC);
    expect(transpiled.startsWith('//__8051_ASM_DATA__')).toBe(true);
    const data = JSON.parse(transpiled.split('\n')[1]);
    const rt = lib.runtime(sim);
    expect(rt._init8051(data.hex, data.binary)).toBe(true);

    return { canvas, sim, rt, comps, dac: comps.find(c => c.type === 'ic_dac0808'), dso: comps.find(c => c.type === 'dso_4ch') };
  }

  it('8051 assembly ramp program produces stepped 0..5V analog output on DAC0808 and DSO', () => {
    const ex = JSON.parse(readSrc('Examples/8051_dac0808_waveform.json'));
    const { canvas, sim, rt, dac, dso } = wire8051ToDac(ex.files['sketch.asm']);

    const observedVoltages = [];
    for (let batch = 0; batch < 120; batch++) {
      rt._step8051();
      canvas.updateSimState(sim.pinStates);
      observedVoltages.push(dac.runtimeState.vOut);
    }

    // Ramp should step upward across distinct analog levels (0V -> ~4.84V)
    const minV = Math.min(...observedVoltages);
    const maxV = Math.max(...observedVoltages);
    expect(minV).toBeCloseTo(0, 2);
    expect(maxV).toBeGreaterThan(4.0);
    expect(new Set(observedVoltages.map(v => v.toFixed(2))).size).toBeGreaterThan(10);

    // DSO finder recognizes DAC0808 connected to ch1_in and captures sub-frame history
    expect(_dsoFindConnectedDAC(dso, 'ch1_in')?.inst.id).toBe(dac.id);
    expect(dac._dacHistory.length).toBeGreaterThan(10);
  });

  it('8051 Keil C51 program drives DAC0808 to exact mid-scale (0x80 -> 2.50V)', () => {
    const cCode = `
      #include <reg51.h>
      void main(void) {
        P1 = 0x80;
        while (1) ;
      }
    `;
    const { canvas, sim, rt, dac } = wire8051ToDac(cCode);
    for (let i = 0; i < 5; i++) rt._step8051();
    canvas.updateSimState(sim.pinStates);
    expect(dac.runtimeState.code).toBe(0x80);
    expect(dac.runtimeState.vOut).toBeCloseTo(2.5, 3);
    expect(sim.getPinVoltage(dac, 'IOUT')).toBeCloseTo(2.5, 3);
  });

  it('Examples/8051_dac0808_waveform.json has valid pins and is registered in simulator/examples-data', () => {
    const ex = JSON.parse(readSrc('Examples/8051_dac0808_waveform.json'));
    expect(ex.id).toBe('8051_dac0808_waveform');
    const types = Object.fromEntries(ex.circuit.components.map(c => [c.id, c.type]));
    for (const w of ex.circuit.wires) {
      for (const end of [w.from, w.to]) {
        const def = COMPONENT_DEFS[types[end.instId]];
        expect(def).toBeTruthy();
        expect(def.pins.some(p => p.id === end.pinId), `${types[end.instId]}.${end.pinId}`).toBe(true);
      }
    }
    expect(readSrc('js/simulator.js')).toContain("'8051_dac0808_waveform'");
    expect(readSrc('js/examples-data.js')).toContain('8051_dac0808_waveform');
  });
});
