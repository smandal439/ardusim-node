/**
 * test/adc_dac_ics.test.js — ADC0804, MCP3008, and MCP4725 IC & MCU integration
 *
 * Covers:
 *   - Analog ICs catalog, SVG previews, badges, DIP/module pinouts, allow-list parity
 *   - ADC0804: conversion math, free-running mode, /WR+/RD+/INTR handshake, end-to-end 8051 read
 *   - MCP3008: 10-bit 8-channel conversion, <SPI.h> SPI.transfer() protocol, bit-banged SPI, Arduino example
 *   - MCP4725: 12-bit DAC math, A0 address selection (0x60/0x61), <Wire.h> fast/register writes + readback,
 *              <Adafruit_MCP4725.h>, ElectricalEngine + DSO integration, Arduino example
 *
 * Run: node node_modules/vitest/vitest.mjs run test/adc_dac_ics.test.js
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
  'js/components/input.js',
  'js/components/output.js',
  'js/components/probe.js',
  'js/components/dso.js',
  'js/components/ics.js',
  'js/canvas.js',
  'js/simulator.js',
  'js/libraries/serial.js',
  'js/libraries/math.js',
  'js/libraries/wire.js',
  'js/libraries/spi.js',
  'js/libraries/mcp4725.js',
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
  canvas.getBoardInst = () => components.find(c => ['intel_8051', 'arduino_uno'].includes(c.type)) || null;
  canvas.getBoardInstByIndex = () => canvas.getBoardInst();
  return canvas;
}

afterEach(() => {
  global.window.ArduinoSim = null;
  global.window.CircuitCanvas = null;
});

describe('ADC0804, MCP3008, MCP4725 registration & previews', () => {
  const NEW_IDS = ['ic_adc0804', 'ic_mcp3008', 'ic_mcp4725'];

  it('lists all three new ICs under Analog ICs in COMPONENT_CATALOG', () => {
    const analogGroup = COMPONENT_CATALOG.find(g => g.category === 'Analog ICs');
    expect(analogGroup).toBeTruthy();
    for (const id of NEW_IDS) expect(analogGroup.ids).toContain(id);
  });

  it('has valid SVG previews, badges, classes, and draw()', () => {
    expect(ComponentSvg.getBadge('ic_adc0804')).toBe('DIP-20');
    expect(ComponentSvg.getBadge('ic_mcp3008')).toBe('DIP-16');
    expect(ComponentSvg.getBadge('ic_mcp4725')).toBe('I2C DAC');

    for (const id of NEW_IDS) {
      const def = COMPONENT_DEFS[id];
      expect(def).toBeTruthy();
      const Cls = getComponentClass(id);
      expect(Cls).toBeTruthy();
      expect(Cls.prototype.getPins().map(p => p.id)).toEqual(def.pins.map(p => p.id));
      expect(ComponentSvg.getSvg(id)).toContain('<svg');
      expect(() => def.draw(pinCtx(), { x: 0, y: 0, width: def.width, height: def.height, props: { ...def.defaultProps }, runtimeState: {}, selected: true }, { isRunning: true })).not.toThrow();
    }
  });

  it('matches authentic pin counts and key datasheet pins', () => {
    expect(COMPONENT_DEFS.ic_adc0804.pins).toHaveLength(20);
    expect(COMPONENT_DEFS.ic_adc0804.pins.slice(0, 10).map(p => p.id)).toEqual([
      'CS', 'RD', 'WR', 'CLKIN', 'INTR', 'VINP', 'VINN', 'AGND', 'VREF2', 'DGND',
    ]);
    expect(COMPONENT_DEFS.ic_mcp3008.pins).toHaveLength(16);
    expect(COMPONENT_DEFS.ic_mcp3008.pins.slice(0, 8).map(p => p.id)).toEqual([
      'CH0', 'CH1', 'CH2', 'CH3', 'CH4', 'CH5', 'CH6', 'CH7',
    ]);
    expect(COMPONENT_DEFS.ic_mcp4725.pins.map(p => p.id)).toEqual(['VCC', 'GND', 'SCL', 'SDA', 'A0', 'VOUT']);
    expect(COMPONENT_DEFS.ic_mcp4725.pins.find(p => p.id === 'VCC').type).toBe(PIN_TYPE.POWER);
  });
});

describe('ADC0804 conversion & 8051 handshake', () => {
  it('converts Vin+ in free-running mode to 8-bit DB0..DB7', () => {
    const ic = createComponent({ id: 'adc1', type: 'ic_adc0804', x: 0, y: 0, props: { mode: 'free', vIn: 2.5 } });
    ic.update(null);
    expect(ic.runtimeState.code).toBe(128);
    expect(ic.runtimeState.DB7).toBe(255);
    expect(ic.runtimeState.DB0).toBe(0);
    expect(ic.runtimeState.INTR).toBe(0);

    ic.props.vIn = 5.0;
    ic.update(null);
    expect(ic.runtimeState.code).toBe(255);
  });

  it('performs /WR start -> /INTR LOW -> /RD read handshake with Intel 8051', () => {
    const ex = JSON.parse(readSrc('Examples/8051_adc0804_voltmeter.json'));
    const comps = ex.circuit.components.map(c => ({ ...c, props: { ...(c.props || {}) }, runtimeState: {} }));
    const wires = ex.circuit.wires.map(w => ({ ...w }));
    const pot = comps.find(c => c.type === 'potentiometer');
    pot.props.value = 768; // ~3.75V -> ~191 (0xBF)
    const canvas = makeCanvas(comps, wires);
    const sim = new ArduinoSimulator();
    sim.board = 'intel_8051';
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const lib = window.ArduinoLibs['Intel8051'];
    const transpiled = lib.transpile(ex.files['sketch.asm']);
    const data = JSON.parse(transpiled.split('\n')[1]);
    const rt = lib.runtime(sim);
    expect(rt._init8051(data.hex, data.binary)).toBe(true);

    // Run enough cycles for one full /WR -> /INTR -> /RD -> MOV P2, A cycle
    canvas.updateSimState(sim.pinStates);
    for (let i = 0; i < 40; i++) {
      rt._pinMonitor();
      rt._step8051();
      canvas.updateSimState(sim.pinStates);
    }

    const adc = comps.find(c => c.type === 'ic_adc0804');
    const regs = rt._8051_getRegisters();
    expect(adc.runtimeState.code).toBeGreaterThanOrEqual(188);
    expect(adc.runtimeState.code).toBeLessThanOrEqual(195);
    expect(regs.P2).toBe(adc.runtimeState.code);
  });
});

describe('MCP3008 10-bit SPI ADC', () => {
  it('reads 10-bit channel values via <SPI.h> SPI.transfer()', async () => {
    const ex = JSON.parse(readSrc('Examples/arduino_mcp3008_spi_adc.json'));
    const comps = ex.circuit.components.map(c => ({ ...c, props: { ...(c.props || {}) }, runtimeState: {} }));
    const wires = ex.circuit.wires.map(w => ({ ...w }));
    const canvas = makeCanvas(comps, wires);
    const sim = new ArduinoSimulator();
    sim.board = 'arduino_uno';
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    canvas.updateSimState(sim.pinStates);
    const logs = [];
    sim.onSerial = (t, type) => { if (type === 'data') logs.push(t); };

    const compiled = await sim.compile(ex.code);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    sim.isRunning = true;
    await ctx.loop();

    const adc = comps.find(c => c.type === 'ic_mcp3008');
    expect(adc.runtimeState.channels[0]).toBeGreaterThanOrEqual(508);
    expect(adc.runtimeState.channels[0]).toBeLessThanOrEqual(516);
    expect(adc.runtimeState.channels[1]).toBeGreaterThanOrEqual(764);
    expect(adc.runtimeState.channels[1]).toBeLessThanOrEqual(772);
    const out = logs.join('');
    expect(out).toContain('CH0=');
    expect(out).toContain('CH1=');
  });

  it('shifts out 10-bit reading via bit-banged CS/CLK/DIN/DOUT', () => {
    const p5 = { id: 'v5', type: 'power_5v', x: 0, y: 0, props: {}, runtimeState: {} };
    const pot = { id: 'pot', type: 'potentiometer', x: 0, y: 0, props: { value: 512, maxValue: 1023 }, runtimeState: {} };
    const gnd = { id: 'gnd', type: 'power_gnd', x: 0, y: 0, props: {}, runtimeState: {} };
    const adc = { id: 'mcp', type: 'ic_mcp3008', x: 0, y: 0, props: { vRef: 5, forcedInputs: { CS: 1, CLK: 0, DIN: 0 } }, runtimeState: {} };
    const canvas = makeCanvas([p5, gnd, pot, adc], [
      { id: 'w1', from: { instId: 'v5', pinId: 'vcc' }, to: { instId: 'pot', pinId: 'vcc' } },
      { id: 'w2', from: { instId: 'gnd', pinId: 'gnd' }, to: { instId: 'pot', pinId: 'gnd' } },
      { id: 'w3', from: { instId: 'pot', pinId: 'wiper' }, to: { instId: 'mcp', pinId: 'CH0' } },
    ]);
    const sim = new ArduinoSimulator();
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const clockBit = (din) => {
      adc.props.forcedInputs.DIN = din;
      adc.props.forcedInputs.CLK = 0;
      canvas.updateSimState(sim.pinStates);
      adc.props.forcedInputs.CLK = 1;
      canvas.updateSimState(sim.pinStates);
      adc.props.forcedInputs.CLK = 0;
      canvas.updateSimState(sim.pinStates);
      return adc.runtimeState.DOUT ? 1 : 0;
    };

    // Start bit-banged frame: CS=0, Start=1, SGL=1, D2=0, D1=0, D0=0, Null
    adc.props.forcedInputs.CS = 0;
    canvas.updateSimState(sim.pinStates);
    for (const b of [1, 1, 0, 0, 0, 0]) clockBit(b);

    let val10 = 0;
    for (let i = 0; i < 10; i++) {
      val10 = (val10 << 1) | clockBit(0);
    }
    expect(val10).toBeGreaterThanOrEqual(508);
    expect(val10).toBeLessThanOrEqual(516);
  });
});

describe('MCP4725 12-bit I2C DAC', () => {
  it('responds to Wire.h writes (0x60 & 0x61), Wire.requestFrom(), and Adafruit_MCP4725', async () => {
    const ex = JSON.parse(readSrc('Examples/arduino_mcp4725_i2c_dac.json'));
    const comps = ex.circuit.components.map(c => ({ ...c, props: { ...(c.props || {}) }, runtimeState: {} }));
    const wires = ex.circuit.wires.map(w => ({ ...w }));
    const canvas = makeCanvas(comps, wires);
    const sim = new ArduinoSimulator();
    sim.board = 'arduino_uno';
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;
    canvas.updateSimState(sim.pinStates);

    const compiled = await sim.compile(ex.code);
    expect(compiled.ok).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await ctx.setup();
    sim.isRunning = true;

    const dac = comps.find(c => c.type === 'ic_mcp4725');
    const dso = comps.find(c => c.type === 'dso_4ch');
    const samples = [];
    for (let i = 0; i < 18; i++) {
      await ctx.loop();
      canvas.updateSimState(sim.pinStates);
      samples.push(dac.runtimeState.vOut);
    }
    expect(Math.max(...samples)).toBeGreaterThan(4.5);
    expect(_dsoFindConnectedDAC(dso, 'ch1_in')?.inst.id).toBe(dac.id);
    expect(sim.getPinVoltage(dac, 'VOUT')).toBeCloseTo(dac.runtimeState.vOut, 3);

    // Verify Wire.requestFrom readback matches current code
    const rt = sim._compiledCtx.vals[0]; // _a
    rt.wireRequestFrom(0x60, 5);
    expect(rt.wireAvailable()).toBe(5);
    rt.wireRead(); // status
    const hi = rt.wireRead();
    const lo = rt.wireRead();
    expect(((hi << 4) | (lo >> 4)) & 0xFFF).toBe(dac.runtimeState.code);

    // Verify <Adafruit_MCP4725.h> plugin compiles and sets exact code (2048 -> 2.50V)
    const adaComp = await sim.compile('#include <Adafruit_MCP4725.h>\nAdafruit_MCP4725 adaDac;\nvoid setup() { adaDac.begin(0x60); adaDac.setVoltage(2048, false); }\nvoid loop() {}');
    expect(adaComp.ok).toBe(true);
    const adaCtx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    await adaCtx.setup();
    expect(dac.runtimeState.code).toBe(2048);
    expect(dac.runtimeState.vOut).toBeCloseTo(2.5, 3);
  });

  it('all three new examples have valid pins and are registered in simulator & examples-data', () => {
    for (const id of ['8051_adc0804_voltmeter', 'arduino_mcp3008_spi_adc', 'arduino_mcp4725_i2c_dac']) {
      const ex = JSON.parse(readSrc(`Examples/${id}.json`));
      expect(ex.id).toBe(id);
      const types = Object.fromEntries(ex.circuit.components.map(c => [c.id, c.type]));
      for (const w of ex.circuit.wires) {
        for (const end of [w.from, w.to]) {
          const def = COMPONENT_DEFS[types[end.instId]];
          expect(def, `${id}: ${end.instId}`).toBeTruthy();
          expect(def.pins.some(p => p.id === end.pinId), `${id}: ${types[end.instId]}.${end.pinId}`).toBe(true);
        }
      }
      expect(readSrc('js/simulator.js')).toContain(`'${id}'`);
      expect(readSrc('js/examples-data.js')).toContain(id);
    }
  });
});
