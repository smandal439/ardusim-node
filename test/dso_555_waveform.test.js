import { describe, it, expect, beforeEach } from 'vitest';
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

const { CircuitCanvas, COMPONENT_DEFS, ArduinoSimulator, _dsoFindConnected555, _calc555WaveAnalytical } = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/sensors.js',
  'js/components/actuators.js',
  'js/components/audio.js',
  'js/components/ics.js',
  'js/components/dso.js',
  'js/components/probe.js',
  'js/canvas.js',
  'js/simulator.js',
], ['CircuitCanvas', 'COMPONENT_DEFS', 'ArduinoSimulator', '_dsoFindConnected555', '_calc555WaveAnalytical']);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;
const dsoDef = COMPONENT_DEFS.dso_4ch;

describe('555 Timer Astable LED Blinker — PIN 2 Capacitor Waveform on DSO', () => {
  beforeEach(() => {
    global.window.ArduinoSim = { pinStates: {}, pinModes: {}, getPinVoltage: () => 0 };
  });

  it('correctly calculates the analytical capacitor charging and discharging curve on PIN 2', () => {
    const ic555 = {
      id: 'ic1',
      type: 'ic_555',
      props: { mode: 'astable', frequency: 1000, dutyCycle: 50 },
      runtimeState: {
        tHigh: 1.386,
        tLow: 0.693,
        outHigh: true,
      },
    };

    const timerConnTrig = { inst: ic555, pinId: 'TRIG' };
    const timerConnOut = { inst: ic555, pinId: 'OUT' };

    // At sampleT = 0 (beginning of charging):
    // Capacitor should be 1/3 VCC = 1.667 V
    const vCapStart = _calc555WaveAnalytical(timerConnTrig, 0);
    expect(vCapStart).toBeCloseTo(5.0 * (1 / 3), 3);

    // At sampleT = tHigh (peak of charging, ready to switch):
    // Capacitor should reach 2/3 VCC = 3.333 V
    const vCapPeak = _calc555WaveAnalytical(timerConnTrig, 1.386);
    expect(vCapPeak).toBeCloseTo(5.0 * (2 / 3), 3);

    // Midway during charging (sampleT = 0.693):
    // Capacitor voltage must be between 1/3 and 2/3 VCC, strictly curved (not a square wave!)
    const vCapMid = _calc555WaveAnalytical(timerConnTrig, 0.693);
    expect(vCapMid).toBeGreaterThan(1.67);
    expect(vCapMid).toBeLessThan(3.33);
    // At midway (u = 0.5), vCap = 5 * (1 - 2/3 * 2^-0.5) ≈ 2.643 V
    expect(vCapMid).toBeCloseTo(5.0 * (1 - (2 / 3) * Math.pow(2, -0.5)), 3);

    // Midway during discharging (sampleT = 1.386 + 0.3465):
    // At midway (u = 0.5), vCap = 5 * (2/3 * 2^-0.5) ≈ 2.357 V
    const vCapDisMid = _calc555WaveAnalytical(timerConnTrig, 1.386 + 0.3465);
    expect(vCapDisMid).toBeGreaterThan(1.67);
    expect(vCapDisMid).toBeLessThan(3.33);
    expect(vCapDisMid).toBeCloseTo(5.0 * (2 / 3) * Math.pow(2, -0.5), 3);

    // Meanwhile OUT pin must be a square wave:
    // 5.0 V during charging (sampleT < 1.386)
    expect(_calc555WaveAnalytical(timerConnOut, 0)).toBe(5.0);
    expect(_calc555WaveAnalytical(timerConnOut, 0.693)).toBe(5.0);
    // 0.0 V during discharging (sampleT > 1.386)
    expect(_calc555WaveAnalytical(timerConnOut, 1.386 + 0.1)).toBe(0.0);
    expect(_calc555WaveAnalytical(timerConnOut, 1.386 + 0.5)).toBe(0.0);
  });

  it('DSO detects connected 555 timer on PIN 2 and samples charging/discharging curve', () => {
    const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'Examples', '555_timer_astable_led_blinker.json'), 'utf8'));
    const cv = Object.create(CircuitCanvas.prototype);
    cv.components = ex.circuit.components.map(c => ({
      ...c,
      props: { ...(COMPONENT_DEFS[c.type]?.defaultProps || {}), ...(c.props || {}) },
      runtimeState: {},
      selected: false,
    }));
    cv.wires = ex.circuit.wires.map(w => ({ ...w }));

    // Add DSO connected to PIN 2 (TRIG) on CH1 and PIN 3 (OUT) on CH2
    const dsoInst = {
      id: 'dso1',
      type: 'dso_4ch',
      x: 580,
      y: 200,
      props: { ...dsoDef.defaultProps, timebase: 0.1, ch1_en: true, ch2_en: true },
      runtimeState: {},
    };
    cv.components.push(dsoInst);

    cv.wires.push({
      id: 'w_dso_ch1',
      from: { instId: 'ic1', pinId: 'TRIG' },
      to: { instId: 'dso1', pinId: 'ch1_in' },
    });
    cv.wires.push({
      id: 'w_dso_ch2',
      from: { instId: 'ic1', pinId: 'OUT' },
      to: { instId: 'dso1', pinId: 'ch2_in' },
    });
    cv.wires.push({
      id: 'w_dso_gnd',
      from: { instId: 'gnd1', pinId: 'gnd' },
      to: { instId: 'dso1', pinId: 'gnd' },
    });

    global.window.CircuitCanvas = cv;

    // Verify _dsoFindConnected555 finds the 555 and pins
    const t555_ch1 = _dsoFindConnected555(dsoInst, 'ch1_in');
    expect(t555_ch1).toBeTruthy();
    expect(t555_ch1.inst.id).toBe('ic1');
    expect(t555_ch1.pinId).toBe('TRIG');

    const t555_ch2 = _dsoFindConnected555(dsoInst, 'ch2_in');
    expect(t555_ch2).toBeTruthy();
    expect(t555_ch2.inst.id).toBe('ic1');
    expect(t555_ch2.pinId).toBe('OUT');

    // Simulate stepping DSO across time
    const sim = {
      isRunning: true,
      simTime: 0,
      getPinVoltage: (_inst, _pin) => 0,
      setPinVoltage: () => {},
    };

    // Step 1: simTime = 0
    dsoDef.step(dsoInst, sim);

    // Step 2: advance simulation by 100ms
    sim.simTime = 100;
    dsoDef.step(dsoInst, sim);

    // Step 3: advance simulation by 300ms
    sim.simTime = 400;
    dsoDef.step(dsoInst, sim);

    const buf = dsoInst._buffers;
    expect(buf.ch1.length).toBeGreaterThan(10);
    expect(buf.ch2.length).toBeGreaterThan(10);

    // CH1 (PIN 2) must have values between 1.67V and 3.33V showing smooth progression
    const minCh1 = Math.min(...buf.ch1);
    const maxCh1 = Math.max(...buf.ch1);
    expect(minCh1).toBeGreaterThanOrEqual(1.6);
    expect(maxCh1).toBeLessThanOrEqual(3.4);
    // It is NOT a flat 0V or 5V square wave!
    expect(minCh1).not.toBe(0);
    expect(maxCh1).not.toBe(5);

    // CH2 (PIN 3) is the square wave output at 5V
    expect(buf.ch2[0]).toBe(5.0);
  });

  it('electrical engine solves PIN 2 with the dynamic capacitor voltage, not 0V/5V square wave', () => {
    const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'Examples', '555_timer_astable_led_blinker.json'), 'utf8'));
    const cv = Object.create(CircuitCanvas.prototype);
    cv.engine = new (loadScripts(['js/electrical.js'], ['ElectricalEngine']).ElectricalEngine)();
    cv.components = ex.circuit.components.map(c => ({
      ...c,
      props: { ...(COMPONENT_DEFS[c.type]?.defaultProps || {}), ...(c.props || {}) },
      runtimeState: {},
      selected: false,
    }));
    cv.wires = ex.circuit.wires.map(w => ({ ...w }));
    global.window.CircuitCanvas = cv;

    const ic = cv.components.find(c => c.type === 'ic_555');

    // Simulate at midpoint of charging where capVoltage is 2.5V
    ic.runtimeState = {
      outHigh: true,
      OUT: 255,
      DIS: 255,
      _capVoltage: 0.5,
      capVoltage: 2.5,
    };

    cv.engine.buildGraph(cv.components, cv.wires);
    cv.engine.solve(cv);

    const trigVoltage = cv.engine.getVoltageAtPin(ic.id, 'TRIG');
    const thrVoltage = cv.engine.getVoltageAtPin(ic.id, 'THR');
    const capPosVoltage = cv.engine.getVoltageAtPin('c1', 'pos');

    expect(trigVoltage).toBeCloseTo(2.5, 2);
    expect(thrVoltage).toBeCloseTo(2.5, 2);
    expect(capPosVoltage).toBeCloseTo(2.5, 2);

    // Simulator getPinVoltage also returns 2.5V
    const sim = new ArduinoSimulator();
    sim.pinStates = {};
    const v = sim.getPinVoltage(ic, 'TRIG');
    expect(v).toBeCloseTo(2.5, 2);
  });
});
