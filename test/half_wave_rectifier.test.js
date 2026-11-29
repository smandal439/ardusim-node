import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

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

const { COMPONENT_DEFS, ElectricalEngine, ArduinoSimulator, _dsoFindConnectedFG } = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/passive.js',
  'js/components/function_generator.js',
  'js/components/dso.js',
  'js/simulator.js',
  'js/canvas.js',
], ['COMPONENT_DEFS', 'ElectricalEngine', 'ArduinoSimulator', '_dsoFindConnectedFG']);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

describe('Half Wave Rectifier DSO test', () => {
  it('correctly displays half-wave rectified waveform on CH1 and sine wave on CH2', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'Examples/half_wave_rectifier.json'), 'utf8'));
    const circuit = raw.circuit;
    const sim = new ArduinoSimulator();
    sim.isRunning = true;
    sim.simTime = 0;
    window.ArduinoSim = sim;

    const engine = new ElectricalEngine();
    const canvas = {
      components: circuit.components,
      wires: circuit.wires,
      engine: engine,
      _getWireTarget(instId, pinId) {
        for (const w of circuit.wires) {
          if (w.from?.instId === instId && w.from?.pinId === pinId) {
            const target = circuit.components.find(c => c.id === w.to?.instId);
            return target ? { inst: target, pinId: w.to?.pinId } : null;
          }
          if (w.to?.instId === instId && w.to?.pinId === pinId) {
            const target = circuit.components.find(c => c.id === w.from?.instId);
            return target ? { inst: target, pinId: w.from?.pinId } : null;
          }
        }
        return null;
      },
      updateSimState(_pinStates) {
        engine.buildGraph(this.components, this.wires);
        engine.solve(this);
      }
    };
    window.CircuitCanvas = canvas;

    const fgInst = circuit.components.find(c => c.type === 'func_gen');
    const dsoInst = circuit.components.find(c => c.type === 'dso_4ch');

    // Check _dsoFindConnectedFG on both channels
    const fg1 = _dsoFindConnectedFG(dsoInst, 'ch1_in');
    const fg2 = _dsoFindConnectedFG(dsoInst, 'ch2_in');

    expect(fg1).toBeTruthy();
    expect(fg1.inst).toBe(fgInst);
    expect(typeof fg1.transform).toBe('function');

    expect(fg2).toBeTruthy();
    expect(fg2.inst).toBe(fgInst);

    // Initial tick at simTime = 0
    sim.simTime = 0;
    COMPONENT_DEFS.func_gen.step(fgInst, sim);
    canvas.updateSimState(sim.pinStates);
    COMPONENT_DEFS.dso_4ch.step(dsoInst, sim);

    // Advance 16ms
    sim.simTime = 16;
    COMPONENT_DEFS.func_gen.step(fgInst, sim);
    canvas.updateSimState(sim.pinStates);
    COMPONENT_DEFS.dso_4ch.step(dsoInst, sim);

    // Advance to 32ms
    sim.simTime = 32;
    COMPONENT_DEFS.func_gen.step(fgInst, sim);
    canvas.updateSimState(sim.pinStates);
    COMPONENT_DEFS.dso_4ch.step(dsoInst, sim);

    const buf = dsoInst._buffers;
    expect(buf.t.length).toBeGreaterThan(100);

    const maxCh1 = Math.max(...buf.ch1);
    const minCh1 = Math.min(...buf.ch1);
    const maxCh2 = Math.max(...buf.ch2);
    const minCh2 = Math.min(...buf.ch2);

    console.log('Results:');
    console.log('CH2 (AC Input) min/max:', minCh2, maxCh2);
    console.log('CH1 (Rectified) min/max:', minCh1, maxCh1);

    // CH2 must be full sine wave (-3.5V to +3.5V)
    expect(maxCh2).toBeCloseTo(3.5, 1);
    expect(minCh2).toBeCloseTo(-3.5, 1);

    // CH1 must be rectified: min = 0V, max = ~2.73V (3.5V minus diode drop)
    expect(minCh1).toBeCloseTo(0, 2);
    expect(maxCh1).toBeGreaterThan(2.5);
    expect(maxCh1).toBeLessThan(3.0);
  });
});
