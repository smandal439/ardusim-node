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
  EXAMPLE_SKETCHES: [],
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
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};');
  return fn(global.window, global.document);
}

const {
  COMPONENT_DEFS,
  COMPONENT_CATALOG,
  ComponentSvg,
  ElectricalEngine,
  CircuitCanvas,
  ArduinoSimulator,
  GuideManagerData,
  _dsoFindConnectedFG,
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/output.js',
  'js/components/multimeter.js',
  'js/components/function_generator.js',
  'js/components/dso.js',
  'js/components/component-svg.js',
  'js/guide.js',
  'js/simulator.js',
  'js/canvas.js',
], [
  'COMPONENT_DEFS',
  'COMPONENT_CATALOG',
  'ComponentSvg',
  'ElectricalEngine',
  'CircuitCanvas',
  'ArduinoSimulator',
  'GuideManagerData',
  '_dsoFindConnectedFG',
]);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;
window.ArduinoComponents.COMPONENT_CATALOG = COMPONENT_CATALOG;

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

function wire(a, aPin, b, bPin) {
  return { from: { instId: a, pinId: aPin }, to: { instId: b, pinId: bPin } };
}

describe('Inductor and Transformer Components', () => {
  it('registers inductor and transformer in COMPONENT_DEFS, COMPONENT_CATALOG, ComponentSvg, and Guide', () => {
    const ind = COMPONENT_DEFS.inductor;
    const xf = COMPONENT_DEFS.transformer;
    expect(ind).toBeTruthy();
    expect(xf).toBeTruthy();
    expect(ind.category).toBe('Passive');
    expect(xf.category).toBe('Passive');

    expect(ind.pins.map(p => p.id)).toEqual(['p1', 'p2']);
    expect(xf.pins.map(p => p.id)).toEqual(['p1', 'p2', 's1', 's2']);

    // Transformer 34px (2x 17px breadboard pitch) spacing on both sides
    expect(xf.pins[1].y - xf.pins[0].y).toBe(34);
    expect(xf.pins[3].y - xf.pins[2].y).toBe(34);

    const passiveIds = COMPONENT_CATALOG.find(g => g.category === 'Passive')?.ids || [];
    expect(passiveIds).toContain('inductor');
    expect(passiveIds).toContain('transformer');

    expect(ComponentSvg.getSvg('inductor')).toContain('<svg');
    expect(ComponentSvg.getSvg('transformer')).toContain('<svg');
    expect(ComponentSvg.getBadge('inductor')).toBe('Inductor');
    expect(ComponentSvg.getBadge('transformer')).toBe('AC Xfmr');

    expect(GuideManagerData.GUIDE_COMPONENTS.inductor).toBeTruthy();
    expect(GuideManagerData.GUIDE_COMPONENTS.transformer).toBeTruthy();
  });

  it('draws inductor and transformer without error across states', () => {
    const { ctx } = makeCanvasStub();
    COMPONENT_DEFS.inductor.draw(ctx, {
      id: 'ind1', type: 'inductor', x: 10, y: 20, selected: true,
      props: { value: 47, unit: 'µH', dcr: 0.5, core: 'ferrite' },
      runtimeState: { current: 0.25 },
    });
    COMPONENT_DEFS.transformer.draw(ctx, {
      id: 'xf1', type: 'transformer', x: 50, y: 50, selected: true,
      props: { primary_turns: 200, secondary_turns: 100, core: 'iron', phase: 'inverted' },
      runtimeState: { isAc: true, vSec: 2.5 },
    });
    COMPONENT_DEFS.transformer.draw(ctx, {
      id: 'xf2', type: 'transformer', x: 50, y: 50, selected: false,
      props: { primary_turns: 100, secondary_turns: 400, core: 'air', phase: 'in_phase' },
      runtimeState: { isAc: false, dcBlocked: true },
    });
  });

  describe('Inductor electrical simulation', () => {
    it('conducts steady DC through DCR and computes stored magnetic energy', () => {
      const components = [
        { id: 'vcc', type: 'power_5v', props: {}, runtimeState: {} },
        { id: 'gnd', type: 'power_gnd', props: {}, runtimeState: {} },
        { id: 'ind1', type: 'inductor', props: { value: 10, unit: 'mH', dcr: 2.0 }, runtimeState: {} },
        { id: 'r1', type: 'resistor', props: { value: 98, unit: 'Ω' }, runtimeState: {} },
      ];
      const wires = [
        wire('vcc', 'vcc', 'ind1', 'p1'),
        wire('ind1', 'p2', 'r1', 'p1'),
        wire('r1', 'p2', 'gnd', 'gnd'),
      ];
      const engine = new ElectricalEngine();
      engine.buildGraph(components, wires);
      engine.solve();

      // Divider: 5V * (98 / (98 + 2)) = 4.9V
      const vLoad = engine.getVoltageAtPin('r1', 'p1');
      expect(vLoad).toBeCloseTo(4.9, 3);
      expect(engine.measureResistance('ind1', 'p1', 'ind1', 'p2')).toBeCloseTo(2.0, 3);

      const rs = components.find(c => c.id === 'ind1').runtimeState;
      expect(rs.current).toBeCloseTo(0.05, 3); // 5V / 100Ω = 50mA
      expect(rs.inductanceH).toBeCloseTo(0.01, 6);
      expect(rs.energy).toBeCloseTo(0.5 * 0.01 * 0.05 * 0.05, 7);
    });

    it('lights an LED in series with an inductor and resistor', () => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const cc = new CircuitCanvas(canvasEl, wrapperEl);
      cc.components = [
        { id: 'vcc', type: 'power_5v', props: {}, runtimeState: {} },
        { id: 'gnd', type: 'power_gnd', props: {}, runtimeState: {} },
        { id: 'ind1', type: 'inductor', props: { value: 10, unit: 'mH', dcr: 1.0 }, runtimeState: {} },
        { id: 'r1', type: 'resistor', props: { value: 220, unit: 'Ω' }, runtimeState: {} },
        { id: 'led1', type: 'led', props: {}, runtimeState: {} },
      ];
      cc.wires = [
        wire('vcc', 'vcc', 'ind1', 'p1'),
        wire('ind1', 'p2', 'r1', 'p1'),
        wire('r1', 'p2', 'led1', 'anode'),
        wire('led1', 'cathode', 'gnd', 'gnd'),
      ];
      cc.updateSimState({});
      expect(cc.components.find(c => c.id === 'led1').runtimeState.lit).toBe(true);
    });

    it('attenuates high-frequency AC in an RL low-pass filter on the DSO', () => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const cc = new CircuitCanvas(canvasEl, wrapperEl);
      const sim = new ArduinoSimulator();
      sim.isRunning = true;
      window.ArduinoSim = sim;
      window.CircuitCanvas = cc;

      // 1 kHz, 10 Vpp sine wave (±5V) -> 100 mH inductor (XL ≈ 628.3Ω) -> 220 Ω resistor -> GND
      const fg = {
        id: 'fg1', type: 'func_gen', x: 0, y: 0,
        props: { ...COMPONENT_DEFS.func_gen.defaultProps, ch1_freq: 1000, ch1_amp: 10, ch1_wave: 'sine' },
        runtimeState: {},
      };
      const ind = {
        id: 'ind1', type: 'inductor', x: 100, y: 0,
        props: { value: 100, unit: 'mH', dcr: 1.0, core: 'iron' },
        runtimeState: {},
      };
      const rLoad = {
        id: 'r1', type: 'resistor', x: 150, y: 0,
        props: { value: 220, unit: 'Ω' },
        runtimeState: {},
      };
      const gnd = { id: 'gnd0', type: 'power_gnd', x: 200, y: 0, props: {}, runtimeState: {} };
      const dso = {
        id: 'dso1', type: 'dso_4ch', x: 300, y: 0,
        props: { ...COMPONENT_DEFS.dso_4ch.defaultProps, timebase: 0.0005 },
        runtimeState: {},
      };

      cc.components = [fg, ind, rLoad, gnd, dso];
      cc.wires = [
        wire('fg1', 'ch1_out', 'ind1', 'p1'),
        wire('fg1', 'ch1_gnd', 'gnd0', 'gnd'),
        wire('ind1', 'p2', 'r1', 'p1'),
        wire('r1', 'p2', 'gnd0', 'gnd'),
        wire('dso1', 'ch1_in', 'fg1', 'ch1_out'),
        wire('dso1', 'ch2_in', 'ind1', 'p2'),
        wire('dso1', 'gnd', 'gnd0', 'gnd'),
      ];

      for (const ms of [0, 1, 2, 3]) {
        sim.simTime = ms;
        COMPONENT_DEFS.func_gen.step(fg, sim);
        cc.updateSimState(sim.pinStates);
        COMPONENT_DEFS.dso_4ch.step(dso, sim);
      }

      const maxIn = Math.max(...dso._buffers.ch1);
      const maxOut = Math.max(...dso._buffers.ch2);
      const xL = 2 * Math.PI * 1000 * 0.1; // 628.32Ω
      const expectedGain = 220 / Math.hypot(221, xL); // ≈ 0.330

      expect(maxIn).toBeCloseTo(5.0, 1);
      expect(maxOut).toBeCloseTo(5.0 * expectedGain, 1);
    });
  });

  describe('Transformer electrical simulation', () => {
    it('maintains galvanic isolation between primary and secondary windings', () => {
      const components = [
        { id: 'xf1', type: 'transformer', props: { primary_turns: 200, secondary_turns: 100, winding_r: 3.5 }, runtimeState: {} },
      ];
      const engine = new ElectricalEngine();
      engine.buildGraph(components, []);

      expect(engine.measureResistance('xf1', 'p1', 'xf1', 'p2')).toBeCloseTo(3.5, 4);
      expect(engine.measureResistance('xf1', 's1', 'xf1', 's2')).toBeCloseTo(3.5, 4);
      expect(engine.measureResistance('xf1', 'p1', 'xf1', 's1')).toBe(Infinity);
      expect(engine.measureResistance('xf1', 'p2', 'xf1', 's2')).toBe(Infinity);
    });

    it('blocks steady DC on the primary winding (0 V induced on secondary)', () => {
      const components = [
        { id: 'vcc', type: 'power_5v', props: {}, runtimeState: {} },
        { id: 'gnd', type: 'power_gnd', props: {}, runtimeState: {} },
        { id: 'xf1', type: 'transformer', props: { primary_turns: 100, secondary_turns: 200, winding_r: 2.0 }, runtimeState: {} },
        { id: 'rLoad', type: 'resistor', props: { value: 1, unit: 'kΩ' }, runtimeState: {} },
      ];
      const wires = [
        wire('vcc', 'vcc', 'xf1', 'p1'),
        wire('xf1', 'p2', 'gnd', 'gnd'),
        wire('xf1', 's1', 'rLoad', 'p1'),
        wire('xf1', 's2', 'gnd', 'gnd'),
        wire('rLoad', 'p2', 'gnd', 'gnd'),
      ];
      const engine = new ElectricalEngine();
      engine.buildGraph(components, wires);
      engine.solve();

      const xf = components.find(c => c.id === 'xf1');
      expect(xf.runtimeState.dcBlocked).toBe(true);
      expect(xf.runtimeState.isAc).toBe(false);
      expect(engine.getVoltageAtPin('xf1', 's1')).toBeCloseTo(0, 4);
    });

    it('steps AC voltage down and up according to turns ratio, coupling, and phase inversion', () => {
      const makeAcTest = (props, fgWave = 'sine', fgVoltage = 4.0, fgOffset = 0) => {
        const components = [
          {
            id: 'fg1', type: 'func_gen',
            props: { ch1_wave: fgWave, ch1_offset: fgOffset, powered: 1, ch1_en: 1, load_imp: 'highz' },
            runtimeState: { ch1_voltage: fgVoltage, ch1_wave: fgWave, ch1_offset: fgOffset, powered: 1, ch1_en: 1 },
          },
          { id: 'gnd', type: 'power_gnd', props: {}, runtimeState: {} },
          { id: 'xf1', type: 'transformer', props, runtimeState: {} },
          { id: 'rLoad', type: 'resistor', props: { value: 10, unit: 'kΩ' }, runtimeState: {} },
        ];
        const wires = [
          wire('fg1', 'ch1_out', 'xf1', 'p1'),
          wire('fg1', 'ch1_gnd', 'gnd', 'gnd'),
          wire('xf1', 's1', 'rLoad', 'p1'),
          wire('rLoad', 'p2', 'xf1', 's2'),
          wire('xf1', 'p2', 'gnd', 'gnd'),
          wire('xf1', 's2', 'gnd', 'gnd'),
        ];
        const engine = new ElectricalEngine();
        engine.buildGraph(components, wires);
        engine.solve();
        return { vSec: engine.getVoltageAtPin('xf1', 's1'), xf: components[2] };
      };

      // 2:1 Step-down (4V -> 2V)
      const stepDown = makeAcTest({ primary_turns: 200, secondary_turns: 100, coupling: 1.0, winding_r: 2.0, phase: 'in_phase' });
      expect(stepDown.vSec).toBeCloseTo(2.0, 2);
      expect(stepDown.xf.runtimeState.isAc).toBe(true);

      // 1:3 Step-up (4V -> 12V)
      const stepUp = makeAcTest({ primary_turns: 100, secondary_turns: 300, coupling: 1.0, winding_r: 2.0, phase: 'in_phase' });
      expect(stepUp.vSec).toBeCloseTo(12.0, 2);

      // Coupling k=0.8 (4V * 1 * 0.8 = 3.2V)
      const coupled = makeAcTest({ primary_turns: 100, secondary_turns: 100, coupling: 0.8, winding_r: 2.0, phase: 'in_phase' });
      expect(coupled.vSec).toBeCloseTo(3.2, 2);

      // 180° inverted phase (4V * 0.5 * -1 = -2V)
      const inverted = makeAcTest({ primary_turns: 200, secondary_turns: 100, coupling: 1.0, winding_r: 2.0, phase: 'inverted' });
      expect(inverted.vSec).toBeCloseTo(-2.0, 2);

      // DC offset stripping on AC waveform (ch1_voltage=6V with offset=2V -> AC=4V -> 2:1 gives 2V)
      const offsetAc = makeAcTest({ primary_turns: 200, secondary_turns: 100, coupling: 1.0, winding_r: 2.0, phase: 'in_phase' }, 'sine', 6.0, 2.0);
      expect(offsetAc.vSec).toBeCloseTo(2.0, 2);
    });

    it('feeds an RS804 bridge rectifier and DSO through a step-down transformer', () => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const cc = new CircuitCanvas(canvasEl, wrapperEl);
      const sim = new ArduinoSimulator();
      sim.isRunning = true;
      window.ArduinoSim = sim;
      window.CircuitCanvas = cc;

      const fg = {
        id: 'fg1', type: 'func_gen', x: 0, y: 0,
        props: { ...COMPONENT_DEFS.func_gen.defaultProps, ch1_freq: 60, ch1_amp: 10, ch1_wave: 'sine' },
        runtimeState: {},
      };
      const xf = {
        id: 'xf1', type: 'transformer', x: 120, y: 0,
        props: { primary_turns: 200, secondary_turns: 100, coupling: 1.0, winding_r: 2.0, core: 'iron', phase: 'in_phase' },
        runtimeState: {},
      };
      const bridge = {
        id: 'br1', type: 'bridge_rectifier', x: 240, y: 0,
        props: { model: 'RS804' }, runtimeState: {},
      };
      const rLoad = {
        id: 'r1', type: 'resistor', x: 340, y: 0,
        props: { value: 220, unit: 'Ω' }, runtimeState: {},
      };
      const gnd = { id: 'gnd0', type: 'power_gnd', x: 340, y: 80, props: {}, runtimeState: {} };
      const dso = {
        id: 'dso1', type: 'dso_4ch', x: 420, y: 0,
        props: { ...COMPONENT_DEFS.dso_4ch.defaultProps, timebase: 0.005 },
        runtimeState: {},
      };

      cc.components = [fg, xf, bridge, rLoad, gnd, dso];
      cc.wires = [
        wire('fg1', 'ch1_out', 'xf1', 'p1'),
        wire('fg1', 'ch1_gnd', 'xf1', 'p2'),
        wire('xf1', 'p2', 'gnd0', 'gnd'),
        wire('xf1', 's1', 'br1', 'ac1'),
        wire('xf1', 's2', 'br1', 'ac2'),
        wire('br1', 'pos', 'r1', 'p1'),
        wire('r1', 'p2', 'gnd0', 'gnd'),
        wire('br1', 'neg', 'gnd0', 'gnd'),
        wire('dso1', 'ch1_in', 'br1', 'pos'),
        wire('dso1', 'ch2_in', 'xf1', 's1'),
        wire('dso1', 'gnd', 'gnd0', 'gnd'),
      ];

      const connRect = _dsoFindConnectedFG(dso, 'ch1_in');
      const connSec = _dsoFindConnectedFG(dso, 'ch2_in');
      expect(connRect).toBeTruthy();
      expect(connSec).toBeTruthy();

      for (const ms of [0, 10, 20, 30]) {
        sim.simTime = ms;
        COMPONENT_DEFS.func_gen.step(fg, sim);
        cc.updateSimState(sim.pinStates);
        COMPONENT_DEFS.dso_4ch.step(dso, sim);
      }

      const maxRect = Math.max(...dso._buffers.ch1);
      const minRect = Math.min(...dso._buffers.ch1);
      const maxSec = Math.max(...dso._buffers.ch2);

      // 10Vpp (±5V) stepped down 2:1 -> ±2.5V secondary
      expect(maxSec).toBeCloseTo(2.5, 1);
      // Rectified peak ≈ (2.5 - 1.30) * (220 / 240) ≈ 1.10V, min = 0V
      expect(minRect).toBeCloseTo(0, 2);
      expect(maxRect).toBeGreaterThan(0.95);
      expect(maxRect).toBeLessThan(1.25);
    });

    it('reads winding resistance and galvanic isolation on Digital Multimeter (RES/CONT)', () => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const cc = new CircuitCanvas(canvasEl, wrapperEl);

      const xf = {
        id: 'xf1', type: 'transformer',
        props: { primary_turns: 200, secondary_turns: 100, winding_r: 4.2 },
        runtimeState: {},
      };
      const dmmPri = { id: 'mm1', type: 'multimeter', props: { mode: 'RES' }, runtimeState: {} };
      const dmmIso = { id: 'mm2', type: 'multimeter', props: { mode: 'RES' }, runtimeState: {} };

      cc.components = [xf, dmmPri, dmmIso];
      cc.wires = [
        wire('mm1', 'probe_red', 'xf1', 'p1'),
        wire('mm1', 'probe_com', 'xf1', 'p2'),
        wire('mm2', 'probe_red', 'xf1', 'p1'),
        wire('mm2', 'probe_com', 'xf1', 's1'),
      ];

      cc.updateSimState({});
      expect(dmmPri.runtimeState.displayText).toBe('4.20');
      expect(dmmPri.runtimeState.displayUnit).toBe('Ω');
      expect(dmmIso.runtimeState.displayText).toBe('O.L');
    });
  });

  describe('Rectifier filtration with capacitor and inductor', () => {
    const runFullWaveRectifierCircuit = (extraComps, extraWires, probeTarget) => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const cc = new CircuitCanvas(canvasEl, wrapperEl);
      const sim = new ArduinoSimulator();
      sim.isRunning = true;
      window.ArduinoSim = sim;
      window.CircuitCanvas = cc;

      // 50Hz, 10Vpp (±5V) sine wave -> RS804 bridge rectifier -> filter -> 220Ω load
      const fg = {
        id: 'fg1', type: 'func_gen', x: 0, y: 0,
        props: { ...COMPONENT_DEFS.func_gen.defaultProps, ch1_freq: 50, ch1_amp: 10, ch1_wave: 'sine' },
        runtimeState: {},
      };
      const bridge = {
        id: 'br1', type: 'bridge_rectifier', x: 120, y: 0,
        props: { model: 'RS804' }, runtimeState: {},
      };
      const rLoad = {
        id: 'r1', type: 'resistor', x: 240, y: 0,
        props: { value: 220, unit: 'Ω' }, runtimeState: {},
      };
      const dso = {
        id: 'dso1', type: 'dso_4ch', x: 340, y: 0,
        props: { ...COMPONENT_DEFS.dso_4ch.defaultProps, timebase: 0.008 },
        runtimeState: {},
      };

      cc.components = [fg, bridge, rLoad, dso, ...extraComps];
      cc.wires = [
        wire('fg1', 'ch1_out', 'br1', 'ac1'),
        wire('fg1', 'ch1_gnd', 'br1', 'ac2'),
        wire('r1', 'p2', 'br1', 'neg'),
        wire('dso1', 'ch1_in', probeTarget.instId, probeTarget.pinId),
        wire('dso1', 'gnd', 'br1', 'neg'),
        ...extraWires,
      ];

      for (let ms = 0; ms <= 240; ms += 16) {
        sim.simTime = ms;
        COMPONENT_DEFS.func_gen.step(fg, sim);
        cc.updateSimState(sim.pinStates);
        COMPONENT_DEFS.dso_4ch.step(dso, sim);
      }

      // Inspect steady-state tail (last 25% of captured buffer, after initial charge-up)
      const ch1 = dso._buffers.ch1;
      const tail = ch1.slice(Math.floor(ch1.length * 0.75));
      return {
        minTail: Math.min(...tail),
        maxTail: Math.max(...tail),
        ripple: Math.max(...tail) - Math.min(...tail),
        avgTail: tail.reduce((s, v) => s + v, 0) / tail.length,
      };
    };

    it('filters full-wave rectifier ripple when a shunt capacitor is connected', () => {
      const unfiltered = runFullWaveRectifierCircuit(
        [],
        [wire('br1', 'pos', 'r1', 'p1')],
        { instId: 'br1', pinId: 'pos' }
      );
      expect(unfiltered.minTail).toBeCloseTo(0, 2);
      expect(unfiltered.ripple).toBeGreaterThan(3.0);

      // 100 µF capacitor across pos & neg
      const cap100 = runFullWaveRectifierCircuit(
        [{ id: 'c1', type: 'capacitor', props: { value: 100, unit: 'µF' }, runtimeState: {} }],
        [
          wire('br1', 'pos', 'r1', 'p1'),
          wire('br1', 'pos', 'c1', 'pos'),
          wire('c1', 'neg', 'br1', 'neg'),
        ],
        { instId: 'br1', pinId: 'pos' }
      );
      expect(cap100.minTail).toBeGreaterThan(2.0);
      expect(cap100.ripple).toBeLessThan(1.4);

      // 1000 µF capacitor across pos & neg -> very low ripple DC near peak
      const cap1000 = runFullWaveRectifierCircuit(
        [{ id: 'c1', type: 'capacitor', props: { value: 1000, unit: 'µF' }, runtimeState: {} }],
        [
          wire('br1', 'pos', 'r1', 'p1'),
          wire('br1', 'pos', 'c1', 'pos'),
          wire('c1', 'neg', 'br1', 'neg'),
        ],
        { instId: 'br1', pinId: 'pos' }
      );
      expect(cap1000.minTail).toBeGreaterThan(2.5);
      expect(cap1000.ripple).toBeLessThan(0.3);
      expect(cap1000.ripple).toBeLessThan(cap100.ripple);
    });

    it('filters full-wave rectifier ripple when a series inductor choke is connected', () => {
      // 1 H series inductor choke between bridge.pos and R_load
      const ind1H = runFullWaveRectifierCircuit(
        [{ id: 'ind1', type: 'inductor', props: { value: 1, unit: 'H', dcr: 1.0, core: 'iron' }, runtimeState: {} }],
        [
          wire('br1', 'pos', 'ind1', 'p1'),
          wire('ind1', 'p2', 'r1', 'p1'),
        ],
        { instId: 'r1', pinId: 'p1' }
      );
      expect(ind1H.minTail).toBeGreaterThan(0.2);
      expect(ind1H.ripple).toBeLessThan(2.0);

      // 10 H series inductor choke -> smoothed around DC average (~1.8V)
      const ind10H = runFullWaveRectifierCircuit(
        [{ id: 'ind1', type: 'inductor', props: { value: 10, unit: 'H', dcr: 1.0, core: 'iron' }, runtimeState: {} }],
        [
          wire('br1', 'pos', 'ind1', 'p1'),
          wire('ind1', 'p2', 'r1', 'p1'),
        ],
        { instId: 'r1', pinId: 'p1' }
      );
      expect(ind10H.minTail).toBeGreaterThan(1.5);
      expect(ind10H.ripple).toBeLessThan(0.35);
      expect(ind10H.ripple).toBeLessThan(ind1H.ripple);
    });

    it('filters full-wave rectifier with LC and CLC Pi (inductor + capacitor) stages', () => {
      // LC L-section filter: 1 H inductor + 100 µF capacitor (choke-input settles to DC average ~1.8V)
      const lc = runFullWaveRectifierCircuit(
        [
          { id: 'ind1', type: 'inductor', props: { value: 1, unit: 'H', dcr: 1.0, core: 'iron' }, runtimeState: {} },
          { id: 'c1', type: 'capacitor', props: { value: 100, unit: 'µF' }, runtimeState: {} },
        ],
        [
          wire('br1', 'pos', 'ind1', 'p1'),
          wire('ind1', 'p2', 'r1', 'p1'),
          wire('ind1', 'p2', 'c1', 'pos'),
          wire('c1', 'neg', 'br1', 'neg'),
        ],
        { instId: 'r1', pinId: 'p1' }
      );
      expect(lc.minTail).toBeGreaterThan(1.6);
      expect(lc.ripple).toBeLessThan(0.15);

      // CLC Pi filter: 100 µF pre-cap + 1 H inductor + 100 µF output cap
      const clc = runFullWaveRectifierCircuit(
        [
          { id: 'cPre', type: 'capacitor', props: { value: 100, unit: 'µF' }, runtimeState: {} },
          { id: 'ind1', type: 'inductor', props: { value: 1, unit: 'H', dcr: 1.0, core: 'iron' }, runtimeState: {} },
          { id: 'cOut', type: 'capacitor', props: { value: 100, unit: 'µF' }, runtimeState: {} },
        ],
        [
          wire('br1', 'pos', 'cPre', 'pos'),
          wire('cPre', 'neg', 'br1', 'neg'),
          wire('br1', 'pos', 'ind1', 'p1'),
          wire('ind1', 'p2', 'r1', 'p1'),
          wire('ind1', 'p2', 'cOut', 'pos'),
          wire('cOut', 'neg', 'br1', 'neg'),
        ],
        { instId: 'r1', pinId: 'p1' }
      );
      expect(clc.avgTail).toBeGreaterThan(2.5);
      expect(clc.ripple).toBeLessThan(0.05);
    });

    it('filters half-wave diode rectifier when a shunt capacitor is connected', () => {
      const { canvasEl, wrapperEl } = makeCanvasStub();
      const cc = new CircuitCanvas(canvasEl, wrapperEl);
      const sim = new ArduinoSimulator();
      sim.isRunning = true;
      window.ArduinoSim = sim;
      window.CircuitCanvas = cc;

      const fg = {
        id: 'fg1', type: 'func_gen', x: 0, y: 0,
        props: { ...COMPONENT_DEFS.func_gen.defaultProps, ch1_freq: 50, ch1_amp: 10, ch1_wave: 'sine' },
        runtimeState: {},
      };
      const diode = { id: 'd1', type: 'diode_1n4007', props: {}, runtimeState: {} };
      const cap = { id: 'c1', type: 'capacitor', props: { value: 470, unit: 'µF' }, runtimeState: {} };
      const rLoad = { id: 'r1', type: 'resistor', props: { value: 220, unit: 'Ω' }, runtimeState: {} };
      const gnd = { id: 'gnd0', type: 'power_gnd', props: {}, runtimeState: {} };
      const dso = {
        id: 'dso1', type: 'dso_4ch', x: 340, y: 0,
        props: { ...COMPONENT_DEFS.dso_4ch.defaultProps, timebase: 0.008 },
        runtimeState: {},
      };

      cc.components = [fg, diode, cap, rLoad, gnd, dso];
      cc.wires = [
        wire('fg1', 'ch1_out', 'd1', 'anode'),
        wire('fg1', 'ch1_gnd', 'gnd0', 'gnd'),
        wire('d1', 'cathode', 'r1', 'p1'),
        wire('d1', 'cathode', 'c1', 'pos'),
        wire('c1', 'neg', 'gnd0', 'gnd'),
        wire('r1', 'p2', 'gnd0', 'gnd'),
        wire('dso1', 'ch1_in', 'd1', 'cathode'),
        wire('dso1', 'gnd', 'gnd0', 'gnd'),
      ];

      for (const ms of [0, 16, 32, 48, 64]) {
        sim.simTime = ms;
        COMPONENT_DEFS.func_gen.step(fg, sim);
        cc.updateSimState(sim.pinStates);
        COMPONENT_DEFS.dso_4ch.step(dso, sim);
      }

      const ch1 = dso._buffers.ch1;
      const tail = ch1.slice(Math.floor(ch1.length * 0.75));
      const minTail = Math.min(...tail);
      const maxTail = Math.max(...tail);
      expect(minTail).toBeGreaterThan(2.8);
      expect(maxTail - minTail).toBeLessThan(1.0);
    });
  });
});
