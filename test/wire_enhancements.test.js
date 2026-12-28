import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupEnv(strokeLog) {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    ArduinoSim: null,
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
    'js/components/boards.js',
    'js/components/input.js',
    'js/components/output.js',
    'js/components/power.js',
    'js/components/logic_tag.js',
    'js/components/probe.js',
    'js/components/ics.js',
    'js/canvas.js',
  ];
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document', `${code}; return { CircuitCanvas };`);
  const { CircuitCanvas } = fn(global.window, global.document);

  const state = { lineWidth: 1, strokeStyle: '', fillStyle: '', globalAlpha: 1, shadowBlur: 0, shadowColor: '', lineCap: '', lineJoin: '', lineDashOffset: 0 };
  const baseCtx = {
    stroke() {
      if (strokeLog) strokeLog.push({ lineWidth: state.lineWidth, strokeStyle: state.strokeStyle });
    },
    measureText: () => ({ width: 0 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(baseCtx, {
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

  const canvasEl = {
    width: 900,
    height: 600,
    style: {},
    parentElement: null,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    focus() {},
  };
  const wrapperEl = {
    clientWidth: 900,
    clientHeight: 600,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
  };

  return { cc: new CircuitCanvas(canvasEl, wrapperEl), ctx };
}

describe('Wire Thickness & Auto Colorful Enhancements', () => {
  let strokeLog;
  let cc;
  let ctx;

  beforeEach(() => {
    strokeLog = [];
    const env = setupEnv(strokeLog);
    cc = env.cc;
    ctx = env.ctx;
    cc.zoom = 1;
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 100, y: 100, props: {}, rotation: 0 },
      { id: 'led1', type: 'led', x: 350, y: 100, props: {}, rotation: 0 },
      { id: 'led2', type: 'led', x: 350, y: 180, props: {}, rotation: 0 },
      { id: 'led3', type: 'led', x: 350, y: 260, props: {}, rotation: 0 },
      { id: 'led4', type: 'led', x: 350, y: 340, props: {}, rotation: 0 },
    ];
  });

  it('auto-assigns distinct vivid colors to consecutive signal wires and semantic colors for power/gnd/i2c', () => {
    const wGnd = cc.addWire('uno1', 'GND1', 'led1', 'cathode');
    const w5v = cc.addWire('uno1', '5V', 'led2', 'anode');
    const w3v3 = cc.addWire('uno1', '3V3', 'led3', 'anode');
    const wSda = cc.addWire('uno1', 'A4', 'led4', 'anode');

    expect(wGnd.color).toBe('#212121');
    expect(w5v.color).toBe('#e53935');
    expect(w3v3.color).toBe('#fb8c00');
    expect(wSda.color).toBeTruthy();

    // Multiple digital signal wires (including active-low cathode sink) receive varied distinct colors automatically
    const sig1 = cc.addWire('uno1', 'D2', 'led1', 'anode');
    const sig2 = cc.addWire('uno1', 'D3', 'led2', 'anode');
    const sig3 = cc.addWire('uno1', 'D4', 'led3', 'anode');
    const sig4 = cc.addWire('uno1', 'D5', 'led4', 'cathode');

    const signalColors = [sig1.color, sig2.color, sig3.color, sig4.color];
    expect(signalColors.every(c => typeof c === 'string' && c.startsWith('#'))).toBe(true);
    expect(signalColors.every(c => c !== '#212121' && c !== '#e53935')).toBe(true);
    expect(new Set(signalColors).size).toBe(4);
  });

  it('preserves explicitly passed custom wire colors', () => {
    const w = cc.addWire('uno1', 'D13', 'led1', 'anode', '#1e88e5');
    expect(w.color).toBe('#1e88e5');
  });

  it('re-colors all uncolored or uniform wires cleanly via autoColorWires() with undo support', () => {
    const w1 = cc.addWire('uno1', 'D2', 'led1', 'anode', '#2266aa');
    const w2 = cc.addWire('uno1', 'D3', 'led2', 'anode', '#2266aa');
    const w3 = cc.addWire('uno1', 'GND1', 'led1', 'cathode', '#2266aa');

    const updated = cc.autoColorWires();
    expect(updated).toBe(3);
    expect(w1.color).not.toBe(w2.color);
    expect(w3.color).toBe('#212121');

    cc.undo();
    expect(cc.wires.every(w => w.color === '#2266aa')).toBe(true);
  });

  it('renders wires thicker (>= 3.0 normal, >= 3.8 hovered, >= 4.2 selected) with outer contrast casing', () => {
    const w = cc.addWire('uno1', 'D7', 'led1', 'anode', '#4ade80');

    // Normal state
    strokeLog.length = 0;
    cc._drawWires(ctx);
    const mainNormal = strokeLog.find(s => s.strokeStyle === '#4ade80');
    const casingNormal = strokeLog.find(s => s.strokeStyle === 'rgba(9,13,20,0.72)');
    expect(mainNormal).toBeDefined();
    expect(mainNormal.lineWidth).toBeGreaterThanOrEqual(3.0);
    expect(casingNormal).toBeDefined();
    expect(casingNormal.lineWidth).toBeGreaterThan(mainNormal.lineWidth);

    // Hovered state
    strokeLog.length = 0;
    cc.hoveredWire = w;
    cc._drawWires(ctx);
    const mainHovered = strokeLog.filter(s => s.strokeStyle === '#4ade80').map(s => s.lineWidth);
    expect(mainHovered.some(lw => lw >= 3.8 && lw < 5)).toBe(true);

    // Selected state preserves wire color core inside a cyan selection rim
    strokeLog.length = 0;
    cc.hoveredWire = null;
    cc.selectedWire = w;
    cc._drawWires(ctx);
    const mainSelected = strokeLog.find(s => s.strokeStyle === '#4ade80');
    const cyanOutline = strokeLog.find(s => s.strokeStyle === '#00e5ff');
    expect(mainSelected).toBeDefined();
    expect(mainSelected.lineWidth).toBeGreaterThanOrEqual(4.2);
    expect(cyanOutline).toBeDefined();
    expect(cyanOutline.lineWidth).toBeGreaterThan(mainSelected.lineWidth);
  });
});
