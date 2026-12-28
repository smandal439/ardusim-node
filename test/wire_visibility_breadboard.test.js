/**
 * test/wire_visibility_breadboard.test.js — verifies:
 *   1. Circuit render layer order: Breadboards -> Components -> Wires ON TOP.
 *   2. Breadboard jumper wires route cleanly straight into slots without looping around the board.
 *   3. Hovering wires positioned over breadboards / component PCBs still highlights the wire.
 *   4. Selected/hovered wires render terminal endpoint pin callouts.
 */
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
  OutputPanel: null,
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

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function(
    'window',
    'document',
    `${code}\n;return {${names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ')}};`
  );
  return fn(global.window, global.document);
}

const { CircuitCanvas, COMPONENT_DEFS } = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/passive.js',
  'js/components/output.js',
  'js/canvas.js',
], ['CircuitCanvas', 'COMPONENT_DEFS']);

function makeCanvas() {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 24 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return () => {};
    },
    set: () => true,
  });
  const canvasEl = {
    width: 1000, height: 700, style: {}, parentElement: null,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 700 }),
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
  };
  const wrapperEl = {
    clientWidth: 1000, clientHeight: 700,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 700 }),
  };
  return { cc: new CircuitCanvas(canvasEl, wrapperEl), ctx };
}

describe('Wire Visibility Over Components & Breadboard Slots', () => {
  let cc, ctx;

  beforeEach(() => {
    ({ cc, ctx } = makeCanvas());
  });

  it('draws Breadboards first, then Components, then Wires ON TOP of both', () => {
    const order = [];
    const origBbDraw = COMPONENT_DEFS.breadboard.draw;
    const origUnoDraw = COMPONENT_DEFS.arduino_uno.draw;
    const origDrawWires = cc._drawWires.bind(cc);

    COMPONENT_DEFS.breadboard.draw = (...args) => {
      order.push('breadboard');
      return origBbDraw(...args);
    };
    COMPONENT_DEFS.arduino_uno.draw = (...args) => {
      order.push('arduino_uno');
      return origUnoDraw(...args);
    };
    cc._drawWires = (...args) => {
      order.push('wires');
      return origDrawWires(...args);
    };

    try {
      // Deliberately add uno first and breadboard second to test Z-order independence
      cc.components.push(
        { id: 'uno1', type: 'arduino_uno', x: 60, y: 100, rotation: 0, props: { label: 'UNO' } },
        { id: 'bb1', type: 'breadboard', x: 350, y: 120, rotation: 0, props: {} }
      );
      cc.wires.push({
        id: 'w1',
        from: { instId: 'uno1', pinId: 'D8' },
        to: { instId: 'bb1', pinId: 'a5' },
        color: '#ff6600',
        waypoints: [],
        routeStyle: 'orthogonal',
        bezierCtrl: null,
      });

      cc._drawCircuitLayers(ctx, false);
      expect(order).toEqual(['breadboard', 'arduino_uno', 'wires']);
    } finally {
      COMPONENT_DEFS.breadboard.draw = origBbDraw;
      COMPONENT_DEFS.arduino_uno.draw = origUnoDraw;
    }
  });

  it('routes breadboard slot jumper wires compactly inside breadboard bounds without overshoot stubs', () => {
    const bb = { id: 'bb1', type: 'breadboard', x: 100, y: 100, rotation: 0, props: {} };
    cc.components.push(bb);

    expect(cc._getPinExitDir('bb1', 'ut5')).toEqual({ x: 0, y: 0 });
    expect(cc._getPinExitDir('bb1', 'lb5')).toEqual({ x: 0, y: 0 });

    const wire = {
      id: 'w_bb',
      from: { instId: 'bb1', pinId: 'ut5' },
      to: { instId: 'bb1', pinId: 'lb12' },
      color: '#22c55e',
      waypoints: [],
      routeStyle: 'orthogonal',
      bezierCtrl: null,
    };
    cc.wires.push(wire);

    const pathData = cc._wirePath(wire);
    expect(pathData.type).toBe('orthogonal');
    expect(pathData.pts.length).toBeGreaterThanOrEqual(2);

    const bbDef = COMPONENT_DEFS.breadboard;
    for (const pt of pathData.pts) {
      expect(pt.x).toBeGreaterThanOrEqual(bb.x);
      expect(pt.x).toBeLessThanOrEqual(bb.x + bbDef.width);
      expect(pt.y).toBeGreaterThanOrEqual(bb.y);
      expect(pt.y).toBeLessThanOrEqual(bb.y + bbDef.height);
    }
  });

  it('highlights and detects wire hover even when wire crosses directly over a breadboard', () => {
    const bb = { id: 'bb1', type: 'breadboard', x: 100, y: 100, rotation: 0, props: {} };
    cc.components.push(bb);

    const wire = {
      id: 'w_bb_hover',
      from: { instId: 'bb1', pinId: 'ut2' },
      to: { instId: 'bb1', pinId: 'lb10' },
      color: '#3b82f6',
      waypoints: [],
      routeStyle: 'orthogonal',
      bezierCtrl: null,
    };
    cc.wires.push(wire);

    const pathData = cc._wirePath(wire);
    // Pick midpoint of the vertical segment crossing the empty central DIP trough
    let midX = null, midY = bb.y + 115;
    for (let i = 0; i < pathData.pts.length - 1; i++) {
      const a = pathData.pts[i], b = pathData.pts[i + 1];
      if (Math.min(a.y, b.y) <= midY && Math.max(a.y, b.y) >= midY) {
        midX = (a.x + b.x) / 2;
        break;
      }
    }
    expect(midX).not.toBeNull();

    // Confirm midpoint sits over the breadboard body AND hits the wire
    expect(cc._hitTestComp(midX, midY)?.id).toBe('bb1');
    expect(cc._hitTestWireDetails(midX, midY)?.wire?.id).toBe('w_bb_hover');

    // Simulate mousemove over the midpoint of that breadboard wire (in screen coordinates)
    const sx = midX * cc.zoom + cc.panX;
    const sy = midY * cc.zoom + cc.panY;
    cc._onMouseMove({ offsetX: sx, offsetY: sy, clientX: sx, clientY: sy });
    expect(cc.hoveredWire?.id).toBe('w_bb_hover');
  });

  it('draws endpoint pin callout labels when a wire is selected or hovered', () => {
    const texts = [];
    const spyingCtx = new Proxy(ctx, {
      get(target, prop) {
        if (prop === 'fillText') return (txt, ...rest) => texts.push(String(txt));
        return target[prop];
      },
    });

    cc.components.push(
      { id: 'uno1', type: 'arduino_uno', x: 60, y: 100, rotation: 0, props: { label: 'UNO' } },
      { id: 'bb1', type: 'breadboard', x: 350, y: 120, rotation: 0, props: {} }
    );
    const wire = {
      id: 'w_callout',
      from: { instId: 'uno1', pinId: 'D8' },
      to: { instId: 'bb1', pinId: 'um25' },
      color: '#f59e0b',
      waypoints: [],
      routeStyle: 'orthogonal',
      bezierCtrl: null,
    };
    cc.wires.push(wire);
    cc.selectedWire = wire;

    cc._drawWires(spyingCtx);
    expect(texts).toContain('UNO:8');
    expect(texts).toContain('5c');
  });
});
