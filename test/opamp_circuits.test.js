/**
 * test/opamp_circuits.test.js — Verification of Inverting, Non-Inverting, and
 * Unity-Gain (Voltage Follower) Op-Amp Circuits (DC, AC/DSO, DMM, LED, Multi-Rail).
 *
 * Run: node node_modules/vitest/vitest.mjs run test/opamp_circuits.test.js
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
  OutputPanel: null,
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
  COMPONENT_DEFS,
  ElectricalEngine,
  CircuitCanvas,
  ArduinoSimulator,
  _dsoFindConnectedFG,
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/power.js',
  'js/components/passive.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/probe.js',
  'js/components/function_generator.js',
  'js/components/multimeter.js',
  'js/components/dso.js',
  'js/components/ics.js',
  'js/canvas.js',
  'js/simulator.js',
], [
  'COMPONENT_DEFS',
  'ElectricalEngine',
  'CircuitCanvas',
  'ArduinoSimulator',
  '_dsoFindConnectedFG',
]);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

function makeCanvas(components, wires) {
  const canvas = Object.create(CircuitCanvas.prototype);
  canvas.components = components.map(c => ({
    ...c,
    props: { ...(c.props || {}) },
    runtimeState: { ...(c.runtimeState || {}) },
  }));
  canvas.wires = wires.map(w => ({ ...w }));
  canvas.engine = new ElectricalEngine();
  canvas.zoom = 1;
  canvas.panX = 0;
  canvas.panY = 0;
  canvas._updatingSimState = false;
  canvas._directContacts = new Map();
  return canvas;
}

function validateExamplePins(example) {
  const byId = new Map(example.circuit.components.map(c => [c.id, c]));
  for (const c of example.circuit.components) {
    expect(COMPONENT_DEFS[c.type], `component def for ${c.type}`).toBeTruthy();
  }
  for (const w of example.circuit.wires) {
    const fromComp = byId.get(w.from.instId);
    const toComp = byId.get(w.to.instId);
    expect(fromComp, `wire ${w.id} from inst ${w.from.instId}`).toBeTruthy();
    expect(toComp, `wire ${w.id} to inst ${w.to.instId}`).toBeTruthy();
    const fromPins = COMPONENT_DEFS[fromComp.type].pins.map(p => p.id);
    const toPins = COMPONENT_DEFS[toComp.type].pins.map(p => p.id);
    expect(fromPins, `${fromComp.type} has pin ${w.from.pinId}`).toContain(w.from.pinId);
    expect(toPins, `${toComp.type} has pin ${w.to.pinId}`).toContain(w.to.pinId);
  }
}

describe('Op-Amp Circuits: Inverting, Non-Inverting, and Unity Gain', () => {
  afterEach(() => {
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  describe('1. Inverting Amplifier', () => {
    it('Examples/inverting_amplifier.json inverts ±2.5V sine wave with gain -1 on ±12V rails', () => {
      const ex = JSON.parse(readSrc('Examples/inverting_amplifier.json'));
      validateExamplePins(ex);

      const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
      const sim = new ArduinoSimulator();
      sim.isRunning = true;
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const opamp = canvas.components.find(c => c.type === 'lm741');
      const fg = canvas.components.find(c => c.type === 'func_gen');
      const dso = canvas.components.find(c => c.type === 'dso_4ch');

      // t = 0ms -> sin(0) = 0V -> Vout = 0V
      sim.simTime = 0;
      canvas.updateSimState(sim.pinStates);
      expect(opamp.runtimeState.vOut).toBeCloseTo(0, 3);

      // t = 125ms (1/4 period of 2Hz) -> Vin = +2.5V -> Vout = -2.5V
      sim.simTime = 125;
      canvas.updateSimState(sim.pinStates);
      expect(fg.runtimeState.ch1_voltage).toBeCloseTo(2.5, 3);
      expect(opamp.runtimeState.vOut).toBeCloseTo(-2.5, 3);
      expect(canvas.engine.getVoltageAtPin(opamp.id, 'INN')).toBeCloseTo(0, 3);
      expect(canvas.engine.getVoltageAtPin(opamp.id, 'OUT')).toBeCloseTo(-2.5, 3);
      expect(sim.getPinVoltage(dso, 'ch1_in')).toBeCloseTo(-2.5, 3);

      // t = 375ms (3/4 period of 2Hz) -> Vin = -2.5V -> Vout = +2.5V
      sim.simTime = 375;
      canvas.updateSimState(sim.pinStates);
      expect(fg.runtimeState.ch1_voltage).toBeCloseTo(-2.5, 3);
      expect(opamp.runtimeState.vOut).toBeCloseTo(2.5, 3);
      expect(canvas.engine.getVoltageAtPin(opamp.id, 'OUT')).toBeCloseTo(2.5, 3);
      expect(sim.getPinVoltage(dso, 'ch1_in')).toBeCloseTo(2.5, 3);

      // Verify DSO analytical FG trace through inverting op-amp
      const fgConn = _dsoFindConnectedFG(dso, 'ch1_in');
      expect(fgConn).toBeTruthy();
      expect(fgConn.inst.id).toBe(fg.id);
      expect(typeof fgConn.transform).toBe('function');
      expect(fgConn.transform(2.5, 0.125)).toBeCloseTo(-2.5, 3);
      expect(fgConn.transform(-2.5, 0.375)).toBeCloseTo(2.5, 3);
    });

    it('scales gain -Rf/Rin = -5, clips at ±12V rails, and reads accurately on DMM', () => {
      const comps = [
        { id: 'psu', type: 'bench_power_supply', x: 0, y: 0, props: { powered: 1, outputEnabled: 1, voltageSet: 12 } },
        { id: 'fg', type: 'func_gen', x: 100, y: 0, props: { powered: 1, ch1_en: true, ch1_wave: 'dc', ch1_amp: 0, ch1_offset: 2.0 } },
        { id: 'rin', type: 'resistor', x: 200, y: 0, props: { value: 1, unit: 'kΩ' } },
        { id: 'rf', type: 'resistor', x: 300, y: 0, props: { value: 5, unit: 'kΩ' } },
        { id: 'u1', type: 'lm741', x: 400, y: 0 },
        { id: 'dmm', type: 'multimeter', x: 500, y: 0, props: { mode: 'V_DC' } },
      ];
      const wires = [
        { id: 'w1', from: { instId: 'psu', pinId: 'POS' }, to: { instId: 'u1', pinId: 'VCCP' } },
        { id: 'w2', from: { instId: 'psu', pinId: 'NEG' }, to: { instId: 'u1', pinId: 'VCCN' } },
        { id: 'w3', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'u1', pinId: 'INP' } },
        { id: 'w4', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'fg', pinId: 'ch1_gnd' } },
        { id: 'w5', from: { instId: 'fg', pinId: 'ch1_out' }, to: { instId: 'rin', pinId: 'p1' } },
        { id: 'w6', from: { instId: 'rin', pinId: 'p2' }, to: { instId: 'u1', pinId: 'INN' } },
        { id: 'w7', from: { instId: 'u1', pinId: 'INN' }, to: { instId: 'rf', pinId: 'p1' } },
        { id: 'w8', from: { instId: 'rf', pinId: 'p2' }, to: { instId: 'u1', pinId: 'OUT' } },
        { id: 'w9', from: { instId: 'u1', pinId: 'OUT' }, to: { instId: 'dmm', pinId: 'probe_red' } },
        { id: 'w10', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'dmm', pinId: 'probe_com' } },
      ];
      const canvas = makeCanvas(comps, wires);
      const sim = new ArduinoSimulator();
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const fg = canvas.components.find(c => c.id === 'fg');
      const u1 = canvas.components.find(c => c.id === 'u1');
      const dmm = canvas.components.find(c => c.id === 'dmm');

      // Vin = +2.0V -> Vout = -5 * 2.0 = -10.0V (within finite A_OL = 1e5 -> -9.9994V)
      canvas.updateSimState(sim.pinStates);
      expect(u1.runtimeState.vOut).toBeCloseTo(-10.0, 2);
      expect(parseFloat(dmm.runtimeState.displayText)).toBeCloseTo(-10.0, 2);
      expect(dmm.runtimeState.displayUnit).toBe('V');

      // Vin = +3.5V -> ideal -17.5V -> clamped at -12.0V rail
      fg.props.ch1_offset = 3.5;
      canvas.updateSimState(sim.pinStates);
      expect(u1.runtimeState.vOut).toBeCloseTo(-12.0, 3);
      expect(parseFloat(dmm.runtimeState.displayText)).toBeCloseTo(-12.0, 2);

      // Vin = -1.2V -> Vout = +6.0V
      fg.props.ch1_offset = -1.2;
      canvas.updateSimState(sim.pinStates);
      expect(u1.runtimeState.vOut).toBeCloseTo(6.0, 2);
      expect(parseFloat(dmm.runtimeState.displayText)).toBeCloseTo(6.0, 2);
    });
  });

  describe('2. Non-Inverting Amplifier', () => {
    it('Examples/opamp_741_non_inverting.json amplifies with gain (1 + R2/R1) = 2 and drives LED', () => {
      const ex = JSON.parse(readSrc('Examples/opamp_741_non_inverting.json'));
      validateExamplePins(ex);

      const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
      const sim = new ArduinoSimulator();
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const pot = canvas.components.find(c => c.id === 'pot1');
      const u1 = canvas.components.find(c => c.id === 'u1');
      const led = canvas.components.find(c => c.id === 'led1');
      const dso = canvas.components.find(c => c.id === 'dso');

      // Default pot value 300/1023 * 5V = 1.4663V -> Vout = 2.9326V -> LED lit
      canvas.updateSimState(sim.pinStates);
      const vInDefault = (300 / 1023) * 5;
      expect(canvas.engine.getVoltageAtPin(u1.id, 'INP')).toBeCloseTo(vInDefault, 3);
      expect(u1.runtimeState.vOut).toBeCloseTo(2 * vInDefault, 3);
      expect(sim.getPinVoltage(dso, 'ch1_in')).toBeCloseTo(2 * vInDefault, 3);
      expect(led.runtimeState.lit).toBe(true);

      // Low pot value 100/1023 * 5V = 0.4888V -> Vout = 0.9775V (< 2.0V Vf) -> LED off
      pot.runtimeState.value = 100;
      canvas.updateSimState(sim.pinStates);
      const vInLow = (100 / 1023) * 5;
      expect(u1.runtimeState.vOut).toBeCloseTo(2 * vInLow, 3);
      expect(led.runtimeState.lit).toBe(false);

      // High pot value 800/1023 * 5V = 3.91V -> ideal 7.82V -> clamped at +5.0V rail
      pot.runtimeState.value = 800;
      canvas.updateSimState(sim.pinStates);
      expect(u1.runtimeState.vOut).toBeCloseTo(5.0, 3);
      expect(led.runtimeState.lit).toBe(true);
    });

    it('amplifies AC waveform on DSO with gain 3 (R1=1kΩ, R2=2kΩ) and ±12V rails', () => {
      const comps = [
        { id: 'psu', type: 'bench_power_supply', x: 0, y: 0, props: { powered: 1, outputEnabled: 1, voltageSet: 12 } },
        { id: 'fg', type: 'func_gen', x: 100, y: 0, props: { powered: 1, ch1_en: true, ch1_wave: 'sine', ch1_freq: 50, ch1_amp: 2.0, ch1_offset: 0 } },
        { id: 'r1', type: 'resistor', x: 200, y: 0, props: { value: 1, unit: 'kΩ' } },
        { id: 'r2', type: 'resistor', x: 300, y: 0, props: { value: 2, unit: 'kΩ' } },
        { id: 'u1', type: 'lm741', x: 400, y: 0 },
        { id: 'dso', type: 'dso_4ch', x: 500, y: 0, props: { timebase: 0.005 } },
      ];
      const wires = [
        { id: 'w1', from: { instId: 'psu', pinId: 'POS' }, to: { instId: 'u1', pinId: 'VCCP' } },
        { id: 'w2', from: { instId: 'psu', pinId: 'NEG' }, to: { instId: 'u1', pinId: 'VCCN' } },
        { id: 'w3', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'fg', pinId: 'ch1_gnd' } },
        { id: 'w4', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'dso', pinId: 'gnd' } },
        { id: 'w5', from: { instId: 'fg', pinId: 'ch1_out' }, to: { instId: 'u1', pinId: 'INP' } },
        { id: 'w6', from: { instId: 'u1', pinId: 'INN' }, to: { instId: 'r1', pinId: 'p1' } },
        { id: 'w7', from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'psu', pinId: 'GND' } },
        { id: 'w8', from: { instId: 'u1', pinId: 'OUT' }, to: { instId: 'r2', pinId: 'p1' } },
        { id: 'w9', from: { instId: 'r2', pinId: 'p2' }, to: { instId: 'u1', pinId: 'INN' } },
        { id: 'w10', from: { instId: 'fg', pinId: 'ch1_out' }, to: { instId: 'dso', pinId: 'ch1_in' } },
        { id: 'w11', from: { instId: 'u1', pinId: 'OUT' }, to: { instId: 'dso', pinId: 'ch2_in' } },
      ];
      const canvas = makeCanvas(comps, wires);
      const sim = new ArduinoSimulator();
      sim.isRunning = true;
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const dso = canvas.components.find(c => c.id === 'dso');
      const u1 = canvas.components.find(c => c.id === 'u1');

      // Run 2 steps over 20ms (one full 50Hz cycle)
      sim.simTime = 0;
      canvas.updateSimState(sim.pinStates);
      COMPONENT_DEFS.dso_4ch.step(dso, sim);

      sim.simTime = 20;
      canvas.updateSimState(sim.pinStates);
      COMPONENT_DEFS.dso_4ch.step(dso, sim);

      // Peak of 2.0Vpp = ±1.0V -> amplified by 3 = ±3.0V
      const maxIn = Math.max(...dso._buffers.ch1);
      const minIn = Math.min(...dso._buffers.ch1);
      const maxOut = Math.max(...dso._buffers.ch2);
      const minOut = Math.min(...dso._buffers.ch2);
      expect(maxIn).toBeCloseTo(1.0, 2);
      expect(minIn).toBeCloseTo(-1.0, 2);
      expect(maxOut).toBeCloseTo(3.0, 2);
      expect(minOut).toBeCloseTo(-3.0, 2);

      // Also check instantaneous point at 5ms (+1.0V in -> +3.0V out)
      sim.simTime = 5;
      canvas.updateSimState(sim.pinStates);
      expect(u1.runtimeState.vOut).toBeCloseTo(3.0, 2);
    });
  });

  describe('3. Unity-Gain Buffer (Voltage Follower)', () => {
    it('Examples/opamp_741_unity_gain.json is registered and tracks Vin = Vout with gain = 1', () => {
      const ex = JSON.parse(readSrc('Examples/opamp_741_unity_gain.json'));
      validateExamplePins(ex);
      expect(readSrc('js/simulator.js')).toContain("'opamp_741_unity_gain'");
      expect(readSrc('js/examples-data.js')).toContain('"opamp_741_unity_gain"');

      const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
      const sim = new ArduinoSimulator();
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const pot = canvas.components.find(c => c.id === 'pot1');
      const u1 = canvas.components.find(c => c.id === 'u1');
      const led = canvas.components.find(c => c.id === 'led1');
      const dso = canvas.components.find(c => c.id === 'dso');

      for (const potVal of [0, 200, 600, 900, 1023]) {
        pot.runtimeState.value = potVal;
        canvas.updateSimState(sim.pinStates);
        const expectedV = (potVal / 1023) * 5.0;
        expect(canvas.engine.getVoltageAtPin(u1.id, 'INP')).toBeCloseTo(expectedV, 3);
        expect(u1.runtimeState.vOut).toBeCloseTo(expectedV, 3);
        expect(sim.getPinVoltage(dso, 'ch1_in')).toBeCloseTo(expectedV, 3);
        expect(sim.getPinVoltage(dso, 'ch2_in')).toBeCloseTo(expectedV, 3);
        expect(led.runtimeState.lit).toBe(expectedV >= 2.0);
      }
    });

    it('buffers AC sine wave with 1.000x gain on DSO CH1 vs CH2', () => {
      const comps = [
        { id: 'psu', type: 'bench_power_supply', x: 0, y: 0, props: { powered: 1, outputEnabled: 1, voltageSet: 12 } },
        { id: 'fg', type: 'func_gen', x: 100, y: 0, props: { powered: 1, ch1_en: true, ch1_wave: 'sine', ch1_freq: 100, ch1_amp: 4.0, ch1_offset: 0 } },
        { id: 'u1', type: 'lm741', x: 300, y: 0 },
        { id: 'dso', type: 'dso_4ch', x: 500, y: 0, props: { timebase: 0.002 } },
      ];
      const wires = [
        { id: 'w1', from: { instId: 'psu', pinId: 'POS' }, to: { instId: 'u1', pinId: 'VCCP' } },
        { id: 'w2', from: { instId: 'psu', pinId: 'NEG' }, to: { instId: 'u1', pinId: 'VCCN' } },
        { id: 'w3', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'fg', pinId: 'ch1_gnd' } },
        { id: 'w4', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'dso', pinId: 'gnd' } },
        { id: 'w5', from: { instId: 'fg', pinId: 'ch1_out' }, to: { instId: 'u1', pinId: 'INP' } },
        { id: 'w6', from: { instId: 'u1', pinId: 'OUT' }, to: { instId: 'u1', pinId: 'INN' } },
        { id: 'w7', from: { instId: 'fg', pinId: 'ch1_out' }, to: { instId: 'dso', pinId: 'ch1_in' } },
        { id: 'w8', from: { instId: 'u1', pinId: 'OUT' }, to: { instId: 'dso', pinId: 'ch2_in' } },
      ];
      const canvas = makeCanvas(comps, wires);
      const sim = new ArduinoSimulator();
      sim.isRunning = true;
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const dso = canvas.components.find(c => c.id === 'dso');

      sim.simTime = 0;
      canvas.updateSimState(sim.pinStates);
      COMPONENT_DEFS.dso_4ch.step(dso, sim);

      sim.simTime = 10;
      canvas.updateSimState(sim.pinStates);
      COMPONENT_DEFS.dso_4ch.step(dso, sim);

      expect(dso._buffers.ch1.length).toBeGreaterThan(100);
      expect(dso._buffers.ch2.length).toBe(dso._buffers.ch1.length);
      for (let i = 0; i < dso._buffers.ch1.length; i++) {
        expect(dso._buffers.ch2[i]).toBeCloseTo(dso._buffers.ch1[i], 3);
      }
      expect(Math.max(...dso._buffers.ch2)).toBeCloseTo(2.0, 2);
      expect(Math.min(...dso._buffers.ch2)).toBeCloseTo(-2.0, 2);
    });
  });

  describe('4. Multi-channel Op-Amps (LM358 & LM324) Closed-Loop & Cascade', () => {
    it('cascades LM358 ch1 (unity-gain follower) into ch2 (inverting gain -2) on ±12V rails', () => {
      const comps = [
        { id: 'psu', type: 'bench_power_supply', x: 0, y: 0, props: { powered: 1, outputEnabled: 1, voltageSet: 12 } },
        { id: 'pot', type: 'potentiometer', x: 100, y: 0, props: { value: 512, maxValue: 1023 } }, // ~2.502V
        { id: 'rin', type: 'resistor', x: 200, y: 0, props: { value: 1, unit: 'kΩ' } },
        { id: 'rf', type: 'resistor', x: 300, y: 0, props: { value: 2, unit: 'kΩ' } },
        { id: 'u1', type: 'lm358', x: 400, y: 0 },
      ];
      const wires = [
        { id: 'w1', from: { instId: 'psu', pinId: 'POS' }, to: { instId: 'u1', pinId: 'VCC' } },
        { id: 'w2', from: { instId: 'psu', pinId: 'NEG' }, to: { instId: 'u1', pinId: 'GND' } },
        { id: 'w3', from: { instId: 'psu', pinId: 'VCC_5V' }, to: { instId: 'pot', pinId: 'vcc' } },
        { id: 'w4', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'pot', pinId: 'gnd' } },
        // Channel 1: unity-gain buffer
        { id: 'w5', from: { instId: 'pot', pinId: 'wiper' }, to: { instId: 'u1', pinId: '1IN+' } },
        { id: 'w6', from: { instId: 'u1', pinId: '1OUT' }, to: { instId: 'u1', pinId: '1IN-' } },
        // Channel 2: inverting amplifier driven by ch1 output, gain = -2
        { id: 'w7', from: { instId: 'psu', pinId: 'GND' }, to: { instId: 'u1', pinId: '2IN+' } },
        { id: 'w8', from: { instId: 'u1', pinId: '1OUT' }, to: { instId: 'rin', pinId: 'p1' } },
        { id: 'w9', from: { instId: 'rin', pinId: 'p2' }, to: { instId: 'u1', pinId: '2IN-' } },
        { id: 'w10', from: { instId: 'u1', pinId: '2IN-' }, to: { instId: 'rf', pinId: 'p1' } },
        { id: 'w11', from: { instId: 'rf', pinId: 'p2' }, to: { instId: 'u1', pinId: '2OUT' } },
      ];
      const canvas = makeCanvas(comps, wires);
      const sim = new ArduinoSimulator();
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const u1 = canvas.components.find(c => c.id === 'u1');
      canvas.updateSimState(sim.pinStates);

      const vIn = (512 / 1023) * 5.0;
      expect(u1.runtimeState['1OUT']).toBeCloseTo(vIn, 2);
      expect(u1.runtimeState['2OUT']).toBeCloseTo(-2 * vIn, 2);
    });

    it('LM324 ch1 solves non-inverting gain 3 while ch2 operates as open-loop comparator', () => {
      const comps = [
        { id: 'p5', type: 'power_5v', x: 0, y: 0 },
        { id: 'gnd', type: 'power_gnd', x: 0, y: 100 },
        { id: 'pot1', type: 'potentiometer', x: 100, y: 0, props: { value: 205, maxValue: 1023 } }, // ~1.002V
        { id: 'r1', type: 'resistor', x: 200, y: 0, props: { value: 1, unit: 'kΩ' } },
        { id: 'r2', type: 'resistor', x: 300, y: 0, props: { value: 2, unit: 'kΩ' } },
        { id: 'u1', type: 'lm324', x: 400, y: 0 },
      ];
      const wires = [
        { id: 'w1', from: { instId: 'p5', pinId: 'vcc' }, to: { instId: 'u1', pinId: 'VCC' } },
        { id: 'w2', from: { instId: 'gnd', pinId: 'gnd' }, to: { instId: 'u1', pinId: 'GND' } },
        { id: 'w3', from: { instId: 'p5', pinId: 'vcc' }, to: { instId: 'pot1', pinId: 'vcc' } },
        { id: 'w4', from: { instId: 'gnd', pinId: 'gnd' }, to: { instId: 'pot1', pinId: 'gnd' } },
        // Ch1: non-inverting gain = 3 -> ~3.006V
        { id: 'w5', from: { instId: 'pot1', pinId: 'wiper' }, to: { instId: 'u1', pinId: '1IN+' } },
        { id: 'w6', from: { instId: 'u1', pinId: '1IN-' }, to: { instId: 'r1', pinId: 'p1' } },
        { id: 'w7', from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'gnd', pinId: 'gnd' } },
        { id: 'w8', from: { instId: 'u1', pinId: '1OUT' }, to: { instId: 'r2', pinId: 'p1' } },
        { id: 'w9', from: { instId: 'r2', pinId: 'p2' }, to: { instId: 'u1', pinId: '1IN-' } },
        // Ch2: open-loop comparator (2IN+ = 5V > 2IN- = 0V -> 5.0V)
        { id: 'w10', from: { instId: 'p5', pinId: 'vcc' }, to: { instId: 'u1', pinId: '2IN+' } },
        { id: 'w11', from: { instId: 'gnd', pinId: 'gnd' }, to: { instId: 'u1', pinId: '2IN-' } },
      ];
      const canvas = makeCanvas(comps, wires);
      const sim = new ArduinoSimulator();
      global.window.CircuitCanvas = canvas;
      global.window.ArduinoSim = sim;

      const u1 = canvas.components.find(c => c.id === 'u1');
      canvas.updateSimState(sim.pinStates);

      const vIn = (205 / 1023) * 5.0;
      expect(u1.runtimeState['1OUT']).toBeCloseTo(3 * vIn, 2);
      expect(u1.runtimeState['2OUT']).toBeCloseTo(5.0, 3);
    });
  });
});
