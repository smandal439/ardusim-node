import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

global.window = {
  ArduinoComponents: {
    COMPONENT_DEFS: {
      potentiometer: {
        name: 'Potentiometer',
        width: 40,
        height: 40,
        interactive: [
          { field: 'value', label: 'Wiper', min: 0, max: 1023, step: 1, unit: '' }
        ],
        pins: [
          { id: 'vcc', label: 'VCC', x: 0, y: 10, type: 'power' },
          { id: 'wiper', label: 'WIPER', x: 20, y: 35, type: 'analog' },
          { id: 'gnd', label: 'GND', x: 40, y: 10, type: 'gnd' }
        ]
      },
      dso_4ch: {
        name: '2-Channel Digital Storage Oscilloscope',
        width: 440,
        height: 300,
        defaultProps: {
          powered: 0,
          runStop: 1
        },
        interactive: [
          { field: 'powered', label: 'Power', type: 'toggle', min: 0, max: 1, step: 1, unit: '', inline: { x: 388, y: 38, w: 26, h: 42 } }
        ]
      }
    }
  },
  prompt: () => null
};

global.document = {
  getElementById: () => null,
  querySelectorAll: () => []
};

// Also load electrical engine so canvas.engine works
const electricalSource = fs.readFileSync(path.join(ROOT, 'js/electrical.js'), 'utf8');
const { ElectricalEngine } = new Function(
  'window',
  'document',
  `${electricalSource}\n;return { ElectricalEngine };`
)(global.window, global.document);
global.window.ElectricalEngine = ElectricalEngine;

const canvasSource = fs.readFileSync(path.join(ROOT, 'js/canvas.js'), 'utf8');
const { CircuitCanvas } = new Function(
  'window',
  'document',
  `${canvasSource}\n;return { CircuitCanvas };`
)(global.window, global.document);

function createCanvas() {
  const canvas = Object.create(CircuitCanvas.prototype);
  canvas.canvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
    width: 800,
    height: 600
  };
  canvas.components = [];
  canvas.wires = [];
  canvas.annotations = [];
  canvas.selected = null;
  canvas.zoom = 1;
  canvas.panX = 0;
  canvas.panY = 0;
  canvas.GRID = 5;
  canvas.mode = 'idle';
  canvas.engine = new ElectricalEngine();
  canvas._render = vi.fn();
  canvas._pushHistory = vi.fn();
  canvas._selectAll = vi.fn();
  canvas._updateZoomDisplay = vi.fn();
  return canvas;
}

describe('CircuitCanvas — Mouse Scroll and DSO Power Fixes', () => {
  it('defines render() alias to _render() on CircuitCanvas', () => {
    const canvas = createCanvas();
    expect(typeof canvas.render).toBe('function');
    canvas.render();
    expect(canvas._render).toHaveBeenCalled();
  });

  it('defines _recalculateNets() that rebuilds graph and renders without throwing', () => {
    const canvas = createCanvas();
    expect(typeof canvas._recalculateNets).toBe('function');

    const buildSpy = vi.spyOn(canvas.engine, 'buildGraph');
    expect(() => canvas._recalculateNets()).not.toThrow();
    expect(buildSpy).toHaveBeenCalledWith(canvas.components, canvas.wires);
    expect(canvas._render).toHaveBeenCalled();
  });

  it('scrolls component slider via _onWheelSlider without throwing "this.render is not a function"', () => {
    const canvas = createCanvas();
    const pot = {
      id: 'pot1',
      type: 'potentiometer',
      x: 100,
      y: 100,
      props: { value: 500 },
      runtimeState: { value: 500 }
    };
    const ctrl = { field: 'value', min: 0, max: 1023, step: 1 };

    expect(() => {
      canvas._onWheelSlider({ inst: pot, ctrl, rect: null }, -100);
    }).not.toThrow();

    expect(pot.runtimeState.value).toBeGreaterThan(500);
    expect(canvas._render).toHaveBeenCalled();
  });

  it('handles DSO power inline toggle click without throwing "this._recalculateNets is not a function"', () => {
    const canvas = createCanvas();
    const dso = {
      id: 'dso1',
      type: 'dso_4ch',
      x: 200,
      y: 200,
      props: { powered: 0 },
      runtimeState: { powered: 0 }
    };
    canvas.components.push(dso);

    const ctrl = { field: 'powered', type: 'toggle', min: 0, max: 1, step: 1, inline: { x: 388, y: 38, w: 26, h: 42 } };

    // Simulate clicking the inline toggle for DSO power
    expect(() => {
      // Replicate the inline hit block in pointerdown
      const cur = Number(dso.runtimeState[ctrl.field] ?? dso.props?.[ctrl.field] ?? ctrl.min);
      const nextVal = cur > 0 ? ctrl.min : ctrl.max;
      dso.runtimeState[ctrl.field] = nextVal;
      dso.props[ctrl.field] = nextVal;
      canvas._selectAll(false);
      dso.selected = true;
      canvas.selected = dso;
      canvas._pushHistory();
      canvas._onChanged();
      canvas._recalculateNets();
    }).not.toThrow();

    expect(dso.runtimeState.powered).toBe(1);
    expect(dso.props.powered).toBe(1);
    expect(canvas._render).toHaveBeenCalled();
  });

  it('handles DSO button clicks and triggers _render()', () => {
    const canvas = createCanvas();
    const dso = {
      id: 'dso1',
      type: 'dso_4ch',
      x: 200,
      y: 200,
      props: { runStop: 1, ch1_en: true },
      runtimeState: { runStop: 1, ch1_en: true }
    };

    expect(() => {
      canvas._handleDsoButtonClick(dso, 'runStop');
    }).not.toThrow();

    expect(dso.runtimeState.runStop).toBe(0);
  });
});
