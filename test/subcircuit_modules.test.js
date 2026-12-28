import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupEnv() {
  const ls = new Map();
  global.localStorage = {
    getItem: (k) => ls.get(k) || null,
    setItem: (k, v) => ls.set(k, String(v)),
    removeItem: (k) => ls.delete(k),
  };
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    ArduinoSim: { isRunning: true, pinStates: {}, pinModes: {} },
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

  const files = [
    'js/electrical.js',
    'js/components/base.js',
    'js/subcircuits.js',
    'js/components/component-svg.js',
    'js/components/boards.js',
    'js/components/input.js',
    'js/components/output.js',
    'js/components/power.js',
    'js/components/passive.js',
    'js/components/logic_tag.js',
    'js/components/probe.js',
    'js/components/ics.js',
    'js/canvas.js',
  ];
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document', 'localStorage', `${code}; return { CircuitCanvas, SubcircuitManager: window.SubcircuitManager, ArduinoComponents: window.ArduinoComponents, ComponentSvg: window.ComponentSvg };`);
  const { CircuitCanvas, SubcircuitManager, ArduinoComponents, ComponentSvg } = fn(global.window, global.document, global.localStorage);

  const state = { lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '', textBaseline: '', globalAlpha: 1 };
  const ctx = new Proxy({
    measureText: (t) => ({ width: String(t || '').length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop in state) return state[prop];
      return () => {};
    },
    set(_, prop, val) {
      state[prop] = val;
      return true;
    },
  });

  const makeCanvas = () => new CircuitCanvas(
    {
      width: 900, height: 600, style: {}, parentElement: null,
      getContext: () => ctx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
      addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
    },
    {
      clientWidth: 900, clientHeight: 600, appendChild() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    }
  );

  return { cc: makeCanvas(), makeCanvas, SubcircuitManager, ArduinoComponents, ComponentSvg, ctx, ls };
}

describe('Built-in Useful Black-Box Subcircuit Modules', () => {
  let env;

  beforeEach(() => {
    env = setupEnv();
  });

  it('registers all 6 built-in black-box modules under Custom Modules without polluting localStorage', () => {
    const { SubcircuitManager, ArduinoComponents, ComponentSvg, ls } = env;
    const expectedIds = [
      'subckt_level_shifter_5v_3v3',
      'subckt_r2r_dac_4bit',
      'subckt_npn_driver',
      'subckt_mosfet_driver',
      'subckt_bridge_psu',
      'subckt_status_led_3ch',
    ];

    const cat = ArduinoComponents.COMPONENT_CATALOG.find(g => g.category === 'Custom Modules');
    expect(cat).toBeDefined();

    for (const id of expectedIds) {
      expect(SubcircuitManager.get(id)).toBeTruthy();
      expect(ArduinoComponents.COMPONENT_DEFS[id]).toBeDefined();
      expect(cat.ids).toContain(id);
      const svg = ComponentSvg.getSvg(id, ArduinoComponents.COMPONENT_DEFS[id]);
      expect(svg).toContain('<svg');
      expect(ComponentSvg.getBadge(id, ArduinoComponents.COMPONENT_DEFS[id])).toBe('MOD');
    }

    // Built-ins stay lean in memory and are not persisted as redundant user saves
    expect(ls.get('ardusim_custom_subcircuits_v1')).toBeUndefined();
  });

  it('simulates 5V->3.3V Level Divider accuracy (3.33V) across pins', () => {
    const { cc } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 80, props: {}, rotation: 0 },
      { id: 'gnd', type: 'power_gnd', x: 40, y: 160, props: {}, rotation: 0 },
      { id: 'lvl', type: 'subckt_level_shifter_5v_3v3', x: 200, y: 100, props: {}, rotation: 0 },
    ];
    cc.addWire('pwr', 'vcc', 'lvl', 'VIN');
    cc.addWire('gnd', 'gnd', 'lvl', 'GND');

    cc.updateSimState({});
    const vOut = cc.engine.getVoltageAtPin('lvl', 'VOUT');
    expect(vOut).toBeCloseTo(5 * (2 / 3), 2);
  });

  it('simulates 4-Bit R-2R Ladder DAC across binary codes (0001, 1000, 1111)', () => {
    const { cc } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 60, props: {}, rotation: 0 },
      { id: 'gnd', type: 'power_gnd', x: 40, y: 220, props: {}, rotation: 0 },
      { id: 'dac', type: 'subckt_r2r_dac_4bit', x: 220, y: 80, props: {}, rotation: 0 },
    ];

    // Test 1000 (MSB = 5V, others = GND) -> 2.500V
    cc.addWire('gnd', 'gnd', 'dac', 'GND');
    cc.addWire('gnd', 'gnd', 'dac', 'B0');
    cc.addWire('gnd', 'gnd', 'dac', 'B1');
    cc.addWire('gnd', 'gnd', 'dac', 'B2');
    cc.addWire('pwr', 'vcc', 'dac', 'B3');
    cc.updateSimState({});
    expect(cc.engine.getVoltageAtPin('dac', 'VOUT')).toBeCloseTo(2.5, 2);

    // Test 1111 (all bits = 5V) -> 4.6875V
    cc.wires = [];
    cc.addWire('gnd', 'gnd', 'dac', 'GND');
    cc.addWire('pwr', 'vcc', 'dac', 'B0');
    cc.addWire('pwr', 'vcc', 'dac', 'B1');
    cc.addWire('pwr', 'vcc', 'dac', 'B2');
    cc.addWire('pwr', 'vcc', 'dac', 'B3');
    cc.updateSimState({});
    expect(cc.engine.getVoltageAtPin('dac', 'VOUT')).toBeCloseTo(5 * (15 / 16), 2);

    // Test 0001 (LSB = 5V, others = GND) -> 0.3125V
    cc.wires = [];
    cc.addWire('gnd', 'gnd', 'dac', 'GND');
    cc.addWire('pwr', 'vcc', 'dac', 'B0');
    cc.addWire('gnd', 'gnd', 'dac', 'B1');
    cc.addWire('gnd', 'gnd', 'dac', 'B2');
    cc.addWire('gnd', 'gnd', 'dac', 'B3');
    cc.updateSimState({});
    expect(cc.engine.getVoltageAtPin('dac', 'VOUT')).toBeCloseTo(5 * (1 / 16), 2);
  });

  it('switches low-side load in NPN Load Driver and illuminates inner green LED', () => {
    const { cc } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 60, props: {}, rotation: 0 },
      { id: 'gnd', type: 'power_gnd', x: 40, y: 200, props: {}, rotation: 0 },
      { id: 'drv', type: 'subckt_npn_driver', x: 200, y: 80, props: {}, rotation: 0 },
      { id: 'rload', type: 'resistor', x: 420, y: 80, props: { value: 100, unit: 'Ω' }, rotation: 0 },
    ];
    cc.addWire('gnd', 'gnd', 'drv', 'GND');
    cc.addWire('pwr', 'vcc', 'drv', 'VCC');
    cc.addWire('pwr', 'vcc', 'rload', 'p1');
    cc.addWire('rload', 'p2', 'drv', 'LOAD-');
    // Drive IN HIGH (5V)
    cc.addWire('pwr', 'vcc', 'drv', 'IN');
    cc.updateSimState({});

    const vLoadOn = cc.engine.getVoltageAtPin('drv', 'LOAD-');
    expect(vLoadOn).toBeLessThan(1.0); // transistor conducts to GND
    const drvBox = cc.components.find(c => c.id === 'drv');
    expect(drvBox.runtimeState.innerLeds.length).toBe(1);
    expect(drvBox.runtimeState.innerLeds[0].lit).toBe(true);

    // Drive IN LOW (GND)
    cc.wires = cc.wires.filter(w => !(w.to.instId === 'drv' && w.to.pinId === 'IN'));
    cc.addWire('gnd', 'gnd', 'drv', 'IN');
    cc.updateSimState({});

    const vLoadOff = cc.engine.getVoltageAtPin('drv', 'LOAD-');
    expect(vLoadOff).toBeGreaterThan(4.5); // transistor cuts off -> load pulls to VCC
    expect(drvBox.runtimeState.innerLeds[0].lit).toBe(false);
  });

  it('switches low-side load in MOSFET Power Driver and respects gate pull-down', () => {
    const { cc } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 60, props: {}, rotation: 0 },
      { id: 'gnd', type: 'power_gnd', x: 40, y: 200, props: {}, rotation: 0 },
      { id: 'mos', type: 'subckt_mosfet_driver', x: 200, y: 80, props: {}, rotation: 0 },
      { id: 'rload', type: 'resistor', x: 420, y: 80, props: { value: 47, unit: 'Ω' }, rotation: 0 },
    ];
    cc.addWire('gnd', 'gnd', 'mos', 'GND');
    cc.addWire('pwr', 'vcc', 'mos', 'VCC');
    cc.addWire('pwr', 'vcc', 'rload', 'p1');
    cc.addWire('rload', 'p2', 'mos', 'LOAD-');

    // Unconnected GATE floats low via internal 10k pull-down
    cc.updateSimState({});
    expect(cc.engine.getVoltageAtPin('mos', 'LOAD-')).toBeGreaterThan(4.5);

    // GATE = 5V (> IRF540N Vth=3.0V) -> MOSFET turns ON
    cc.addWire('pwr', 'vcc', 'mos', 'GATE');
    cc.updateSimState({});
    expect(cc.engine.getVoltageAtPin('mos', 'LOAD-')).toBeLessThan(1.0);
    expect(cc.components.find(c => c.id === 'mos').runtimeState.innerLeds[0].lit).toBe(true);
  });

  it('rectifies differential voltage in Bridge Rectifier PSU and illuminates power LED', () => {
    const { cc } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 60, props: {}, rotation: 0 },
      { id: 'gnd', type: 'power_gnd', x: 40, y: 160, props: {}, rotation: 0 },
      { id: 'psu', type: 'subckt_bridge_psu', x: 200, y: 80, props: {}, rotation: 0 },
      { id: 'gref', type: 'power_gnd', x: 400, y: 180, props: {}, rotation: 0 },
    ];
    cc.addWire('pwr', 'vcc', 'psu', 'AC1');
    cc.addWire('gnd', 'gnd', 'psu', 'AC2');
    cc.addWire('gref', 'gnd', 'psu', 'DC-');
    cc.updateSimState({});

    const vDcPos = cc.engine.getVoltageAtPin('psu', 'DC+');
    expect(vDcPos).toBeGreaterThan(3.0);
    const psuBox = cc.components.find(c => c.id === 'psu');
    expect(psuBox.runtimeState.innerLeds[0].lit).toBe(true);
  });

  it('updates 3-LED Status Module innerLeds independently and cleanly explodes into 6 discrete parts', () => {
    const { cc } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 60, props: {}, rotation: 0 },
      { id: 'gnd', type: 'power_gnd', x: 40, y: 180, props: {}, rotation: 0 },
      { id: 'bank', type: 'subckt_status_led_3ch', x: 220, y: 90, props: {}, rotation: 0 },
    ];
    cc.addWire('gnd', 'gnd', 'bank', 'GND');
    cc.addWire('pwr', 'vcc', 'bank', 'R_IN');
    cc.addWire('gnd', 'gnd', 'bank', 'Y_IN');
    cc.addWire('pwr', 'vcc', 'bank', 'G_IN');
    cc.updateSimState({});

    const bankBox = cc.components.find(c => c.id === 'bank');
    expect(bankBox.runtimeState.innerLeds.map(l => l.lit)).toEqual([true, false, true]);

    const restored = cc.explodeSubcircuit('bank');
    expect(restored.length).toBe(6);
    expect(cc.components.some(c => c.id === 'bank')).toBe(false);
  });

  it('loads and solves both shipped Black-Box Subcircuit Example JSON circuits cleanly', () => {
    const ex1 = JSON.parse(readSrc('Examples/subcircuit_r2r_dac_waveform.json'));
    const ex2 = JSON.parse(readSrc('Examples/subcircuit_npn_driver_and_divider.json'));

    for (const ex of [ex1, ex2]) {
      const fresh = env.makeCanvas();
      fresh.deserialize(ex.circuit);
      expect(fresh.components.length).toBe(ex.circuit.components.length);
      expect(fresh.wires.length).toBe(ex.circuit.wires.length);
      expect(() => fresh.updateSimState({})).not.toThrow();
    }
  });
});
