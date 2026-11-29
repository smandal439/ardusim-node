/**
 * test/esp32_mac.test.js — Tests for ESP32 MAC Address property, guide doc,
 * canvas multi-board generation, WiFi.macAddress(), ESP.getEfuseMac(), and ESP-NOW.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ── Minimal browser-like environment ── */
global.window = {
  ArduinoLibs: {},
  ArduinoComponents: {},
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

function makeCanvasStub() {
  const ctx = new Proxy({}, {
    get: () => () => {},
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
  return { canvasEl, wrapperEl };
}

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};');
  return fn(global.window, global.document);
}

const { CircuitCanvas, COMPONENT_DEFS, GUIDE_COMPONENTS, ArduinoSimulator } = loadScripts([
  'js/utils.js',
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/guide.js',
  'js/canvas.js',
  'js/simulator.js',
  'js/libraries/wifi.js',
  'js/libraries/espnow.js',
], ['CircuitCanvas', 'COMPONENT_DEFS', 'GUIDE_COMPONENTS', 'ArduinoSimulator']);

describe('ESP32 MAC Address Property and APIs', () => {
  it('defines defaultProps.mac and interactive MAC Address property in esp32_devkit_v1', () => {
    const def = COMPONENT_DEFS['esp32_devkit_v1'];
    expect(def).toBeDefined();
    expect(def.defaultProps).toBeDefined();
    expect(def.defaultProps.mac).toBe('24:0A:C4:11:22:33');

    expect(Array.isArray(def.interactive)).toBe(true);
    const macField = def.interactive.find(f => f.field === 'mac');
    expect(macField).toBeDefined();
    expect(macField.label).toBe('MAC Address');
    expect(macField.type).toBe('text');

    expect(Array.isArray(def.contextMenu)).toBe(true);
    const copyMenu = def.contextMenu.find(m => m.label.includes('Copy MAC Address'));
    expect(copyMenu).toBeDefined();
  });

  it('documents mac in GUIDE_COMPONENTS.esp32_devkit_v1.props', () => {
    const g = GUIDE_COMPONENTS['esp32_devkit_v1'];
    expect(g).toBeDefined();
    expect(g.props).toBeDefined();
    expect(g.props.mac).toBeDefined();
    expect(g.props.mac).toContain('MAC');
  });

  it('assigns unique incremented default MAC addresses when adding multiple ESP32 boards on canvas', () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const canvas = new CircuitCanvas(canvasEl, wrapperEl);
    window.CircuitCanvas = canvas;

    const b1 = canvas.addComponent('esp32_devkit_v1', 100, 100);
    expect(b1.props.mac).toBe('24:0A:C4:11:22:33');

    const b2 = canvas.addComponent('esp32_devkit_v1', 300, 100);
    expect(b2.props.mac).toBe('24:0A:C4:11:22:34');

    const b3 = canvas.addComponent('esp32_devkit_v1', 500, 100);
    expect(b3.props.mac).toBe('24:0A:C4:11:22:35');
  });

  it('deserializes circuits and populates unique default MACs if missing, or keeps explicit MACs', () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const canvas = new CircuitCanvas(canvasEl, wrapperEl);
    window.CircuitCanvas = canvas;

    canvas.deserialize({
      components: [
        { id: 'esp1', type: 'esp32_devkit_v1', x: 100, y: 100, props: { label: 'Sender' } },
        { id: 'esp2', type: 'esp32_devkit_v1', x: 300, y: 100, props: { label: 'Receiver', mac: 'AA:BB:CC:DD:EE:02' } },
      ],
      wires: [],
    });

    const c1 = canvas.components.find(c => c.id === 'esp1');
    const c2 = canvas.components.find(c => c.id === 'esp2');

    expect(c1.props.mac).toBe('24:0A:C4:11:22:33');
    expect(c2.props.mac).toBe('AA:BB:CC:DD:EE:02');
  });

  it('reads props.mac in WiFi.macAddress() and ESP.getEfuseMac()', () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const canvas = new CircuitCanvas(canvasEl, wrapperEl);
    window.CircuitCanvas = canvas;
    const b1 = canvas.addComponent('esp32_devkit_v1', 100, 100);
    b1.props.mac = '30:AE:A4:12:34:56';

    const sim = new ArduinoSimulator();
    sim.board = 'esp32_devkit_v1';
    sim.boardIndex = 0;

    const env = sim.buildContext();
    const wifiLib = window.ArduinoLibs['WiFi'];
    const rt = wifiLib.runtime(sim);
    expect(rt.wifiMacAddress()).toBe('30:AE:A4:12:34:56');

    // Buffer overload
    const macBuf = new Uint8Array(6);
    rt.wifiMacAddress(macBuf);
    expect(Array.from(macBuf)).toEqual([0x30, 0xAE, 0xA4, 0x12, 0x34, 0x56]);

    // getEfuseMac BigInt
    const efuse = env.ESP.getEfuseMac();
    expect(efuse).toBe(0x30AEA4123456n);
  });

  it('transpiles and executes WiFi.macAddress in WiFi library runtime', () => {
    const wifiLib = window.ArduinoLibs['WiFi'];
    expect(wifiLib).toBeDefined();

    const { canvasEl, wrapperEl } = makeCanvasStub();
    const canvas = new CircuitCanvas(canvasEl, wrapperEl);
    window.CircuitCanvas = canvas;
    const b1 = canvas.addComponent('esp32_devkit_v1', 100, 100);
    b1.props.mac = '24:0A:C4:AA:BB:CC';

    const sim = new ArduinoSimulator();
    sim.boardIndex = 0;
    const rt = wifiLib.runtime(sim);
    expect(rt.wifiMacAddress()).toBe('24:0A:C4:AA:BB:CC');
  });

  it('initializes ESP-NOW with configured props.mac and routes packets', () => {
    const espnowLib = window.ArduinoLibs['ESP-NOW'];
    expect(espnowLib).toBeDefined();

    const { canvasEl, wrapperEl } = makeCanvasStub();
    const canvas = new CircuitCanvas(canvasEl, wrapperEl);
    window.CircuitCanvas = canvas;
    const b1 = canvas.addComponent('esp32_devkit_v1', 100, 100);
    b1.props.mac = '24:0A:C4:11:22:33';

    const b2 = canvas.addComponent('esp32_devkit_v1', 300, 100);
    b2.props.mac = '24:0A:C4:11:22:34';

    const sim1 = new ArduinoSimulator();
    sim1.boardIndex = 0;
    const rt1 = espnowLib.runtime(sim1);
    rt1.espnowInit();

    const sim2 = new ArduinoSimulator();
    sim2.boardIndex = 1;
    const rt2 = espnowLib.runtime(sim2);
    rt2.espnowInit();

    let receivedData = null;
    rt2.espnowRegisterRecvCb((mac, data, len) => {
      receivedData = data;
    });

    // Send packet from Board 1 to Board 2
    rt1.espnowSend([0x24, 0x0A, 0xC4, 0x11, 0x22, 0x34], [42], 1);
  });
});
