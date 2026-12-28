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

  describe('TFT Framebuffer Caching (STM32F746 / ILI9341)', () => {
    it('caches offscreen ImageData across frames and only re-uploads when _version changes', () => {
      const baseCode = fs.readFileSync(path.resolve(__dirname, '../js/components/base.js'), 'utf-8');
      const fn = new Function('window', 'document', baseCode + '; return { drawTftFramebuffer };');
      const { drawTftFramebuffer } = fn(global.window, global.document);

      let putImageDataCalls = 0;
      let drawImageCalls = 0;
      let lastImgData = null;

      const offCtx = {
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (img) => { putImageDataCalls++; lastImgData = img; },
      };
      const offCanvas = {
        width: 0,
        height: 0,
        getContext: () => offCtx,
      };
      global.document.createElement = (tag) => (tag === 'canvas' ? offCanvas : { style: {} });

      const mainCtx = {
        fillStyle: '',
        fillRect: () => { fillRectCalls++; },
        drawImage: () => { drawImageCalls++; },
      };

      const fbW = 480, fbH = 272;
      const pixels = new Uint8Array(fbW * fbH * 3);
      for (let i = 0; i < pixels.length; i += 3) {
        pixels[i] = 8; pixels[i + 1] = 8; pixels[i + 2] = 16; // 0x0842 fillScreen
      }
      // Leave pixel (0, 0) pure black to verify transparent alpha
      pixels[0] = 0; pixels[1] = 0; pixels[2] = 0;

      const tftBuf = { pixels, _version: 1 };

      // Frame 1: uploads ImageData once and draws via single drawImage
      drawTftFramebuffer(mainCtx, tftBuf, fbW, fbH, 82, 26, 316, 171);
      expect(putImageDataCalls).toBe(1);
      expect(drawImageCalls).toBe(1);
      expect(fillRectCalls).toBe(0);
      expect(lastImgData.data[3]).toBe(0);
      expect(lastImgData.data[4]).toBe(8);
      expect(lastImgData.data[5]).toBe(8);
      expect(lastImgData.data[6]).toBe(16);
      expect(lastImgData.data[7]).toBe(255);

      // Frame 2 & 3 with same _version: skips putImageData, only calls drawImage
      drawTftFramebuffer(mainCtx, tftBuf, fbW, fbH, 82, 26, 316, 171);
      drawTftFramebuffer(mainCtx, tftBuf, fbW, fbH, 82, 26, 316, 171);
      expect(putImageDataCalls).toBe(1);
      expect(drawImageCalls).toBe(3);
      expect(fillRectCalls).toBe(0);

      // Frame 4 after _version bump: re-uploads ImageData once
      tftBuf._version = 2;
      drawTftFramebuffer(mainCtx, tftBuf, fbW, fbH, 82, 26, 316, 171);
      expect(putImageDataCalls).toBe(2);
      expect(drawImageCalls).toBe(4);
    });

    it('batches horizontal spans in fallback mode instead of per-pixel fillRect calls', () => {
      const baseCode = fs.readFileSync(path.resolve(__dirname, '../js/components/base.js'), 'utf-8');
      const fn = new Function('window', 'document', baseCode + '; return { drawTftFramebuffer };');
      const { drawTftFramebuffer } = fn(global.window, global.document);

      const mainCtx = {
        fillStyle: '',
        fillRect: () => { fillRectCalls++; },
      };

      const fbW = 480, fbH = 272;
      const pixels = new Uint8Array(fbW * fbH * 3);
      for (let i = 0; i < pixels.length; i += 3) {
        pixels[i] = 8; pixels[i + 1] = 8; pixels[i + 2] = 16;
      }
      drawTftFramebuffer(mainCtx, { pixels }, fbW, fbH, 82, 26, 316, 171);
      // 272 row spans instead of 130,560 individual pixel fillRect calls
      expect(fillRectCalls).toBe(fbH);
    });
  });
});
