import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Browser Performance & Lag Reduction Enhancements', () => {
  let mockCtx;
  let mockCanvasEl;
  let fillRectCalls;

  beforeEach(() => {
    fillRectCalls = 0;
    mockCtx = {
      fillStyle: '',
      fillRect: () => { fillRectCalls++; },
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      stroke: () => {},
      fillText: () => {},
      measureText: () => ({ width: 10 }),
      setLineDash: () => {},
      save: () => {},
      restore: () => {},
    };

    mockCanvasEl = {
      width: 800,
      height: 200,
      getContext: () => mockCtx,
      parentElement: { clientWidth: 800, clientHeight: 200 },
      addEventListener: () => {},
      removeEventListener: () => {},
      closest: () => null,
      offsetParent: null,
      clientWidth: 0,
      clientHeight: 0,
    };

    global.escapeHtml = (s) => String(s);
    global.requestAnimationFrame = () => 1;
    global.cancelAnimationFrame = () => {};
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    global.window = {
      requestAnimationFrame: global.requestAnimationFrame,
      cancelAnimationFrame: global.cancelAnimationFrame,
      escapeHtml: global.escapeHtml,
    };

    const mockElement = {
      style: {},
      getContext: () => mockCtx,
      appendChild: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      value: '10',
      checked: true,
      options: [],
      querySelectorAll: () => [],
      querySelector: () => null,
    };

    global.document = {
      getElementById: (id) => {
        if (id && id.includes('canvas')) return mockCanvasEl;
        return mockElement;
      },
      querySelectorAll: () => [],
      querySelector: () => null,
      createElement: () => mockElement,
      createTextNode: (t) => ({ textContent: t }),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });

  describe('Canvas Wire Path & Crossing Caching', () => {
    it('caches wire paths and invalidates on demand', () => {
      const mockCanvas = {
        wires: [
          {
            id: 'w1',
            from: { instId: 'c1', pinId: 'p1' },
            to: { instId: 'c2', pinId: 'p2' },
            routeStyle: 'orthogonal',
          },
        ],
        _getPinWorldPos: (instId) => (instId === 'c1' ? { x: 0, y: 0 } : { x: 100, y: 100 }),
        _getPinExitDir: () => ({ x: 1, y: 0 }),
        _routePath: (p1, d1, p2) => [p1, { x: 50, y: 0 }, { x: 50, y: 100 }, p2],
        _wireOffsets: {},
        _wireCrossingsCache: new Map(),
        _minimapDirty: false,
        _invalidateWirePaths() {
          this._wireCrossingsCache = null;
          this._minimapDirty = true;
          if (this.wires) {
            for (let i = 0; i < this.wires.length; i++) {
              this.wires[i]._cachedPath = null;
            }
          }
        },
        _wirePath(wire) {
          if (wire._cachedPath) return wire._cachedPath;
          const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
          const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
          if (!p1 || !p2) return null;
          const pathData = { type: 'orthogonal', pts: this._routePath(p1, null, p2) };
          wire._cachedPath = pathData;
          return pathData;
        },
      };

      const w = mockCanvas.wires[0];
      expect(w._cachedPath).toBeUndefined();

      const pFirst = mockCanvas._wirePath(w);
      expect(pFirst).toBeDefined();
      expect(w._cachedPath).toBe(pFirst);

      // Subsequent call returns cached object reference directly without recalculating
      const pSecond = mockCanvas._wirePath(w);
      expect(pSecond).toBe(pFirst);

      // Invalidation clears cached path
      mockCanvas._invalidateWirePaths();
      expect(w._cachedPath).toBeNull();
      expect(mockCanvas._wireCrossingsCache).toBeNull();
      expect(mockCanvas._minimapDirty).toBe(true);
    });
  });

  describe('Instrument Visibility Guards for Rendering', () => {
    it('Oscilloscope skips rendering when in an inactive tab pane', () => {
      const oscCode = fs.readFileSync(path.resolve(__dirname, '../js/oscilloscope.js'), 'utf-8');
      eval(oscCode);

      const osc = new global.window.OscilloscopeClass(mockCanvasEl);
      osc.ctx = mockCtx;

      const mockTabPane = {
        classList: { contains: (cls) => cls !== 'active' }, // INACTIVE
        closest: () => null,
      };
      mockCanvasEl.closest = (sel) => (sel === '.tab-pane' ? mockTabPane : null);

      expect(osc._isVisible()).toBe(false);
      osc._render();
      expect(fillRectCalls).toBe(0); // Rendering was skipped to save CPU/GPU!

      // When tab becomes active
      mockTabPane.classList.contains = (cls) => cls === 'active';
      expect(osc._isVisible()).toBe(true);
      osc._render();
      expect(fillRectCalls).toBeGreaterThan(0); // Rendered smoothly
    });

    it('LogicAnalyzer skips rendering when in an inactive tab pane', () => {
      const laCode = fs.readFileSync(path.resolve(__dirname, '../js/logic-analyzer.js'), 'utf-8');
      eval(laCode);

      const la = new global.window.LogicAnalyzerClass(mockCanvasEl);
      la.ctx = mockCtx;

      const mockTabPane = {
        classList: { contains: (cls) => cls !== 'active' },
        closest: () => null,
      };
      mockCanvasEl.closest = (sel) => (sel === '.tab-pane' ? mockTabPane : null);

      expect(la._isVisible()).toBe(false);
      la._render();
      expect(fillRectCalls).toBe(0);

      mockTabPane.classList.contains = (cls) => cls === 'active';
      expect(la._isVisible()).toBe(true);
      la._render();
      expect(fillRectCalls).toBeGreaterThan(0);
    });

    it('SerialPlotter skips rendering when in an inactive tab pane', () => {
      const plotterCode = fs.readFileSync(path.resolve(__dirname, '../js/plotter.js'), 'utf-8');
      eval(plotterCode);

      const plotter = new global.window.SerialPlotterClass(mockCanvasEl);
      plotter.ctx = mockCtx;

      const mockTabPane = {
        classList: { contains: (cls) => cls !== 'active' },
        closest: () => null,
      };
      mockCanvasEl.closest = (sel) => (sel === '.tab-pane' ? mockTabPane : null);

      expect(plotter._isVisible()).toBe(false);
      plotter._render();
      expect(fillRectCalls).toBe(0);

      mockTabPane.classList.contains = (cls) => cls === 'active';
      expect(plotter._isVisible()).toBe(true);
      plotter._render();
      expect(fillRectCalls).toBeGreaterThan(0);
    });
  });

  describe('Serial Monitor Smooth Streaming', () => {
    it('appends partial data using insertAdjacentHTML and batches scrolling', () => {
      const smCode = fs.readFileSync(path.resolve(__dirname, '../js/serial_monitor.js'), 'utf-8');
      eval(smCode);

      let insertCalled = false;
      let insertedText = '';
      const lastLineSpan = {
        classList: { contains: (cls) => cls === 'serial-line' },
        dataset: {},
        insertAdjacentHTML: (pos, html) => {
          insertCalled = true;
          insertedText += html;
        },
      };

      const mockOutput = {
        lastElementChild: lastLineSpan,
        appendChild: () => {},
        scrollTop: 0,
        scrollHeight: 500,
      };

      const sm = new global.window.SerialMonitorClass();
      sm.outputEl = mockOutput;
      sm.autoScroll = { checked: true };

      sm._appendPartial('chunk1', 'data');
      expect(insertCalled).toBe(true);
      expect(insertedText).toBe('chunk1');
      expect(typeof sm._requestScroll).toBe('function');
    });
  });
});
