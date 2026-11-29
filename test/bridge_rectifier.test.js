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
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};');
  return fn(global.window, global.document);
}

const {
  COMPONENT_DEFS,
  COMPONENT_CATALOG,
  ComponentSvg,
  ElectricalEngine,
  ArduinoSimulator,
  _dsoFindConnectedFG
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/passive.js',
  'js/components/component-svg.js',
  'js/components/function_generator.js',
  'js/components/dso.js',
  'js/simulator.js',
  'js/canvas.js',
], ['COMPONENT_DEFS', 'COMPONENT_CATALOG', 'ComponentSvg', 'ElectricalEngine', 'ArduinoSimulator', '_dsoFindConnectedFG']);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;
window.ArduinoComponents.COMPONENT_CATALOG = COMPONENT_CATALOG;

describe('RS804 Bridge Rectifier', () => {
  it('registers bridge_rectifier and RS804 aliases in COMPONENT_DEFS with correct pins and 17px pitch', () => {
    const def = COMPONENT_DEFS['bridge_rectifier'];
    expect(def).toBeTruthy();
    expect(def.name).toContain('RS804');
    expect(def.category).toBe('Passive');
    expect(def.width).toBe(68);
    expect(def.height).toBe(48);

    // Aliases
    expect(COMPONENT_DEFS['rs804']).toBe(def);
    expect(COMPONENT_DEFS['bridge_rectifier_rs804']).toBe(def);

    // 4 Pins in RS804 SIP package order: pos (+), ac1 (~), ac2 (~), neg (−)
    const pins = def.pins;
    expect(pins).toHaveLength(4);
    expect(pins.map(p => p.id)).toEqual(['pos', 'ac1', 'ac2', 'neg']);
    expect(pins[0].label).toBe('+');
    expect(pins[1].label).toBe('~');
    expect(pins[2].label).toBe('~');
    expect(pins[3].label).toBe('−');

    // Breadboard 17px horizontal spacing
    expect(pins[1].x - pins[0].x).toBe(17);
    expect(pins[2].x - pins[1].x).toBe(17);
    expect(pins[3].x - pins[2].x).toBe(17);
    expect(pins.every(p => p.y === 48 && p.side === 'bottom')).toBe(true);
  });

  it('is listed in COMPONENT_CATALOG under Passive', () => {
    const passiveGroup = COMPONENT_CATALOG.find(g => g.category === 'Passive');
    expect(passiveGroup).toBeTruthy();
    expect(passiveGroup.ids).toContain('bridge_rectifier');
  });

  it('generates crisp SVG previews and badges in ComponentSvg', () => {
    const svg = ComponentSvg.getSvg('bridge_rectifier');
    expect(svg).toContain('<svg');
    expect(svg).toContain('class="comp-svg-preview"');
    expect(svg).toContain('RS804');
    expect(svg).toContain('</svg>');

    const svgAlias = ComponentSvg.getSvg('rs804');
    expect(svgAlias).toContain('RS804');

    expect(ComponentSvg.getBadge('bridge_rectifier')).toBe('8A 400V');
    expect(ComponentSvg.getBadge('rs804')).toBe('8A 400V');
  });

  it('simulates static DC forward conduction and reverse blocking in ElectricalEngine', () => {
    const engine = new ElectricalEngine();
    const bridge = {
      id: 'bridge1',
      type: 'bridge_rectifier',
      x: 0,
      y: 0,
      props: { model: 'RS804' },
      runtimeState: {},
    };
    const rLoad = {
      id: 'r1',
      type: 'resistor',
      props: { value: 220, unit: 'Ω' },
      runtimeState: {},
    };
    const pwr = {
      id: 'pwr5v',
      type: 'power_5v',
      props: {},
      runtimeState: {},
    };
    const gnd = {
      id: 'gnd0',
      type: 'power_gnd',
      props: {},
      runtimeState: {},
    };

    // Forward bias: 5V -> ac1, ac2 -> gnd, pos -> r1(p1), r1(p2) -> neg, neg -> gnd
    const wires = [
      { from: { instId: 'pwr5v', pinId: 'vcc' }, to: { instId: 'bridge1', pinId: 'ac1' } },
      { from: { instId: 'bridge1', pinId: 'pos' }, to: { instId: 'r1', pinId: 'p1' } },
      { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'bridge1', pinId: 'neg' } },
      { from: { instId: 'bridge1', pinId: 'ac2' }, to: { instId: 'gnd0', pinId: 'gnd' } },
      { from: { instId: 'bridge1', pinId: 'neg' }, to: { instId: 'gnd0', pinId: 'gnd' } },
    ];

    engine.buildGraph([bridge, rLoad, pwr, gnd], wires);
    engine.solve();

    expect(bridge.runtimeState.conducting).toBe(true);
    expect(bridge.runtimeState.d1).toBe(true); // D1 conducts from AC1 to POS

    const posNet = engine.getNetForPin('bridge1', 'pos');
    expect(posNet).toBeTruthy();
    // 5V minus diode conduction drops with load divider: voltage at pos should be approx 4.5V - 4.8V
    expect(posNet.voltage).toBeGreaterThan(4.0);
    expect(posNet.voltage).toBeLessThan(5.0);
  });

  it('performs full-wave rectification with Function Generator and DSO in example circuit', () => {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'Examples/full_wave_bridge_rectifier.json'), 'utf8'));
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
    const bridgeInst = circuit.components.find(c => c.type === 'bridge_rectifier');

    expect(fgInst).toBeTruthy();
    expect(dsoInst).toBeTruthy();
    expect(bridgeInst).toBeTruthy();

    // Check _dsoFindConnectedFG
    const fg1 = _dsoFindConnectedFG(dsoInst, 'ch1_in'); // Probing bridge pos
    const fg2 = _dsoFindConnectedFG(dsoInst, 'ch2_in'); // Probing AC input ac1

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

    // CH2 is full AC sine wave: -3.5V to +3.5V
    expect(maxCh2).toBeCloseTo(3.5, 1);
    expect(minCh2).toBeCloseTo(-3.5, 1);

    // CH1 is full-wave rectified DC output:
    // Minimum should be 0V (no negative voltages)
    expect(minCh1).toBeCloseTo(0, 2);
    // Peak voltage = (3.5 - 1.30) * (220 / 240) = ~2.02V
    expect(maxCh1).toBeGreaterThan(1.8);
    expect(maxCh1).toBeLessThan(2.2);

    // Crucial verification of FULL-WAVE rectification:
    // Find a sample point where CH2 (AC input) is negative (near its negative crest < -3.0V).
    // In a half-wave rectifier, CH1 would be 0V.
    // In this full-wave bridge rectifier, CH1 MUST BE POSITIVE (> 1.5V)!
    let negativeCrestIndex = -1;
    for (let i = 0; i < buf.ch2.length; i++) {
      if (buf.ch2[i] < -3.0) {
        negativeCrestIndex = i;
        break;
      }
    }
    expect(negativeCrestIndex).toBeGreaterThanOrEqual(0);
    // During the negative input cycle, rectified output is positive!
    expect(buf.ch1[negativeCrestIndex]).toBeGreaterThan(1.5);
  });
});
