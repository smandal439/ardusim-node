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
  const fn = new Function('window', 'document', 'localStorage', `${code}; return { CircuitCanvas, SubcircuitManager: window.SubcircuitManager, ArduinoComponents: window.ArduinoComponents };`);
  const { CircuitCanvas, SubcircuitManager, ArduinoComponents } = fn(global.window, global.document, global.localStorage);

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

  return { cc: makeCanvas(), makeCanvas, SubcircuitManager, ArduinoComponents, ctx, ls };
}

describe('Reusable Custom Subcircuits / Black-Box Modules', () => {
  let env;

  beforeEach(() => {
    env = setupEnv();
  });

  it('packs a selected Voltage Divider into a black-box module, rewires boundary nets, and solves exact internal nodal voltage (2.5V)', () => {
    const { cc, SubcircuitManager, ArduinoComponents } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 100, props: {}, rotation: 0, selected: false },
      { id: 'r1', type: 'resistor', x: 200, y: 80, props: { value: 1, unit: 'kΩ' }, rotation: 0, selected: true },
      { id: 'r2', type: 'resistor', x: 200, y: 160, props: { value: 1, unit: 'kΩ' }, rotation: 0, selected: true },
    ];
    // External power into R1:p1, internal node R1:p2 <-> R2:p1, ground on R2:p2
    cc.addWire('pwr', 'vcc', 'r1', 'p1');
    cc.addWire('r1', 'p2', 'r2', 'p1');
    cc.addWire('r2', 'p2', 'pwr', 'gnd');

    const analysis = SubcircuitManager.analyzeSelection(cc.components, cc.wires);
    expect(analysis.components.length).toBe(2);
    expect(analysis.wires.length).toBe(1);
    expect(analysis.boundaryWires.length).toBe(2);

    // Expose VIN (r1:p1), VOUT (r2:p1 middle tap), and GND (r2:p2)
    const ports = [
      { label: 'VIN', id: 'VIN', type: 'power', targetInstId: 'r1', targetPinId: 'p1', side: 'left' },
      { label: 'VOUT', id: 'VOUT', type: 'signal', targetInstId: 'r2', targetPinId: 'p1', side: 'right' },
      { label: 'GND', id: 'GND', type: 'gnd', targetInstId: 'r2', targetPinId: 'p2', side: 'right' },
    ];

    const packed = cc.packSelectionAsSubcircuit({ name: 'Half Divider', color: '#1d4ed8', selectedPorts: ports });
    expect(packed).toBeTruthy();
    expect(cc.components.length).toBe(2); // pwr + boxInst
    expect(cc.wires.length).toBe(2); // pwr:vcc -> box:VIN and box:GND -> pwr:gnd

    // Registered in COMPONENT_DEFS and Custom Modules catalog
    expect(ArduinoComponents.COMPONENT_DEFS[packed.modDef.id]).toBeDefined();
    const cat = ArduinoComponents.COMPONENT_CATALOG.find(g => g.category === 'Custom Modules');
    expect(cat.ids).toContain(packed.modDef.id);

    // Solve electrical network & check 2.50V at Black-Box VOUT port and thermal power rollup
    cc.updateSimState({});
    const vOut = cc.engine.getVoltageAtPin(packed.boxInst.id, 'VOUT');
    expect(vOut).toBeCloseTo(2.5, 2);

    const therm = cc.engine.computeThermalProfile(cc);
    const boxMetrics = therm.components.get(packed.boxInst.id);
    // 5V across 2kΩ = 2.5mA, total power = 5V * 2.5mA = 12.5mW
    expect(boxMetrics.current_mA).toBeCloseTo(2.5, 1);
    expect(boxMetrics.power_mW).toBeCloseTo(12.5, 1);
  });

  it('tracks live internal LED state on placed black-box modules and cleanly unpacks (explodeSubcircuit) preserving external wires', () => {
    const { cc, ctx } = env;
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 40, y: 100, props: {}, rotation: 0, selected: false },
      { id: 'r1', type: 'resistor', x: 200, y: 100, props: { value: 220, unit: 'Ω' }, rotation: 0, selected: true },
      { id: 'led1', type: 'led', x: 300, y: 100, props: { color: '#ff3333' }, rotation: 0, selected: true },
    ];
    cc.addWire('pwr', 'vcc', 'r1', 'p1');
    cc.addWire('r1', 'p2', 'led1', 'anode');
    cc.addWire('led1', 'cathode', 'pwr', 'gnd');

    const { modDef, boxInst } = cc.packSelectionAsSubcircuit({
      name: 'LED Stage',
      selectedPorts: [
        { label: 'IN', type: 'signal', targetInstId: 'r1', targetPinId: 'p1', side: 'left' },
        { label: 'GND', type: 'gnd', targetInstId: 'led1', targetPinId: 'cathode', side: 'right' },
      ],
    });

    cc.updateSimState({});
    expect(boxInst.runtimeState.innerLeds.length).toBe(1);
    expect(boxInst.runtimeState.innerLeds[0].lit).toBe(true);

    // Draws cleanly on canvas
    env.SubcircuitManager.drawModule(ctx, boxInst, null, modDef);

    // Explode back to discrete parts + wires
    const restored = cc.explodeSubcircuit(boxInst.id);
    expect(restored.length).toBe(2);
    expect(cc.components.some(c => c.id === boxInst.id)).toBe(false);
    expect(cc.components.length).toBe(3); // pwr + r1 + led1
    expect(cc.wires.length).toBe(3); // external VCC->r1, internal r1->led, external led->GND
  });

  it('serializes embedded subcircuit definitions and rehydrates them on a fresh canvas after storage clear', () => {
    const { cc, makeCanvas, SubcircuitManager, ls } = env;
    cc.components = [
      { id: 'r1', type: 'resistor', x: 100, y: 100, props: { value: 330, unit: 'Ω' }, selected: true },
    ];
    const { modDef, boxInst } = cc.packSelectionAsSubcircuit({
      name: 'Portable 330R',
      selectedPorts: [
        { label: 'A', targetInstId: 'r1', targetPinId: 'p1', side: 'left' },
        { label: 'B', targetInstId: 'r1', targetPinId: 'p2', side: 'right' },
      ],
    });

    const snapshot = cc.serialize();
    expect(snapshot.subcircuits.length).toBe(1);

    // Simulate opening project on a different browser with empty subcircuit registry
    SubcircuitManager.remove(modDef.id);
    ls.clear();
    expect(SubcircuitManager.get(modDef.id)).toBeNull();

    const freshCanvas = makeCanvas();
    freshCanvas.deserialize(snapshot);
    expect(freshCanvas.components.length).toBe(1);
    expect(freshCanvas.components[0].id).toBe(boxInst.id);
    expect(SubcircuitManager.get(modDef.id)).toBeTruthy();
  });

  it('selects multiple components with Shift+Drag marquee box selection', () => {
    const { cc } = env;
    cc.components = [
      { id: 'c1', type: 'resistor', x: 100, y: 100, width: 60, height: 30, props: {}, selected: false },
      { id: 'c2', type: 'led', x: 200, y: 100, width: 30, height: 60, props: {}, selected: false },
      { id: 'c3', type: 'resistor', x: 600, y: 500, width: 60, height: 30, props: {}, selected: false },
    ];
    cc.zoom = 1;
    cc.panX = 0;
    cc.panY = 0;

    cc._onMouseDown({ button: 0, offsetX: 40, offsetY: 40, clientX: 40, clientY: 40, shiftKey: true });
    expect(cc.mode).toBe('marquee');
    cc._onMouseMove({ offsetX: 250, offsetY: 180, clientX: 250, clientY: 180 });
    cc._onMouseUp({ button: 0 });

    expect(cc.components.find(c => c.id === 'c1').selected).toBe(true);
    expect(cc.components.find(c => c.id === 'c2').selected).toBe(true);
    expect(cc.components.find(c => c.id === 'c3').selected).toBe(false);
  });
});
