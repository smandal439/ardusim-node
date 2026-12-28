/**
 * test/multiboard_8led.test.js — End-to-end tests verifying that multi-board
 * 8-LED examples (ESP-NOW, CoAP, Zigbee) light up the Board 2 multi_led_array
 * LEDs via CircuitCanvas + ElectricalEngine + App.sim2.
 * Run: node node_modules/vitest/vitest.mjs run test/multiboard_8led.test.js
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: {},
  ArduinoSim: null,
  App: null,
  CircuitCanvas: null,
  OutputPanel: null,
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
  body: { appendChild() {}, removeChild() {} },
};
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function(
    'window',
    'document',
    code + '\n;return {' + names.map((n) => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};'
  );
  return fn(global.window, global.document);
}

const { CircuitCanvas, COMPONENT_DEFS } = loadScripts([
  'js/utils.js',
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/sensors.js',
  'js/components/actuators.js',
  'js/components/dso.js',
  'js/canvas.js',
], ['CircuitCanvas', 'COMPONENT_DEFS']);

global.window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

const { ArduinoSimulator } = loadScripts([
  'js/network_bus.js',
  'js/libraries/cpp_types.js',
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/serial.js',
  'js/libraries/wifi.js',
  'js/libraries/espnow.js',
  'js/libraries/coap.js',
  'js/libraries/zigbee.js',
], ['ArduinoSimulator']);

function makeCanvas(circuit) {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 40 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return () => {};
    },
    set: () => true,
  });
  const canvasEl = {
    width: 1200, height: 800, style: {}, parentElement: null,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }),
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
  };
  const wrapperEl = {
    clientWidth: 1200, clientHeight: 800,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }),
  };
  canvasEl.parentElement = wrapperEl;
  const cc = new CircuitCanvas(canvasEl, wrapperEl);
  cc.components = circuit.components.map((c) => ({
    ...c,
    width: c.width || COMPONENT_DEFS[c.type]?.width || 100,
    height: c.height || COMPONENT_DEFS[c.type]?.height || 100,
    props: { ...(COMPONENT_DEFS[c.type]?.defaultProps || {}), ...(c.props || {}) },
    runtimeState: { ...(c.runtimeState || {}) },
  }));
  cc.wires = circuit.wires.map((w) => ({ ...w }));
  cc.engine.buildGraph(cc.components, cc.wires);
  return cc;
}

const waitFor = async (predicate, timeoutMs = 4000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  return false;
};

describe('Multi-board 8-LED DIP switch examples', () => {
  let sim1;
  let sim2;

  beforeEach(() => {
    global.window._espnowBus = { boards: {} };
    global.window._coapServerState = undefined;
    global.window._zigbeeBus = { nodes: {}, panId: 0x1234, channel: 11 };

    sim1 = new ArduinoSimulator();
    sim2 = new ArduinoSimulator();
    sim1.boardIndex = 0;
    sim2.boardIndex = 1;
    sim1.setBoard('esp32_devkit_v1');
    sim2.setBoard('esp32_devkit_v1');
    sim1.speed = 100;
    sim2.speed = 100;

    global.window.ArduinoSim = sim1;
    global.window.App = { sim: sim1, sim2 };
  });

  afterEach(() => {
    sim1.stop();
    sim2.stop();
    global.window.CircuitCanvas = null;
    global.window.ArduinoSim = null;
    global.window.App = null;
  });

  for (const file of [
    'Examples/esp_now_dip_switch_to_8_led.json',
    'Examples/coap_dip_switch_to_8_led.json',
    'Examples/zigbee_8_led_control.json',
  ]) {
    it(`glows the Board 2 multi_led_array LEDs matching the DIP switch in ${file}`, async () => {
      const ex = JSON.parse(readSrc(file));
      const cc = makeCanvas(ex.circuit);
      global.window.CircuitCanvas = cc;

      const ledArr = cc.components.find((c) => c.type === 'multi_led_array');
      const dipSw = cc.components.find((c) => c.type === 'dip_switch');
      expect(ledArr).toBeDefined();
      expect(dipSw).toBeDefined();

      const errors = [];
      sim1.onError = (e) => errors.push('B1: ' + e);
      sim2.onError = (e) => errors.push('B2: ' + e);
      sim1.onPinChange = () => cc.updateSimState(sim1.pinStates);
      sim2.onPinChange = () => cc.updateSimState(sim2.pinStates);

      sim2.run(ex.board2Code).catch((e) => errors.push('B2 run: ' + e));
      sim1.run(ex.code).catch((e) => errors.push('B1 run: ' + e));

      // Initial DIP switch state = 8 (bit 3 -> l4 glowing)
      const initialOk = await waitFor(() => {
        cc.updateSimState(sim2.pinStates);
        return ledArr.runtimeState.l4 === 255 && ledArr.runtimeState.l1 === 0;
      }, 4000);
      expect(errors).toEqual([]);
      expect(initialOk, `${file} initial LED 4 glow`).toBe(true);

      // Toggle DIP switch to 0b10100101 (0xA5 -> l1, l3, l6, l8 ON)
      dipSw.runtimeState.switches = 0xA5;
      cc.updateSimState(sim1.pinStates);

      const updatedOk = await waitFor(() => {
        cc.updateSimState(sim2.pinStates);
        return (
          ledArr.runtimeState.l1 === 255 &&
          ledArr.runtimeState.l2 === 0 &&
          ledArr.runtimeState.l3 === 255 &&
          ledArr.runtimeState.l4 === 0 &&
          ledArr.runtimeState.l5 === 0 &&
          ledArr.runtimeState.l6 === 255 &&
          ledArr.runtimeState.l7 === 0 &&
          ledArr.runtimeState.l8 === 255
        );
      }, 4000);
      expect(errors).toEqual([]);
      expect(updatedOk, `${file} updated LED pattern 0xA5`).toBe(true);
    });
  }
});
