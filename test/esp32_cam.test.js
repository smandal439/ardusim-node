/**
 * test/esp32_cam.test.js — Tests for ESP32-CAM board, esp_camera.h plugin
 * (webcam + test-pattern fallback), WebServer JPEG/stream support, WebBrowser
 * media rendering, and the bundled esp32_cam_webserver example.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupEnv() {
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
  global.window.parent = global.window;
  global.document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => ({ style: {}, getContext: () => null, appendChild() {} }),
    addEventListener() {},
    removeEventListener() {},
  };
  global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  global.requestAnimationFrame = () => 0;
  global.cancelAnimationFrame = () => {};

  const loadScripts = (files, names) => {
    const code = files.map(readSrc).join('\n;\n');
    const fn = new Function(
      'window',
      'document',
      code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};'
    );
    return fn(global.window, global.document);
  };

  const base = loadScripts([
    'js/utils.js',
    'js/safetyChecker.js',
    'js/electrical.js',
    'js/components/base.js',
    'js/components/boards.js',
    'js/components/communication.js',
    'js/components/component-svg.js',
    'js/canvas.js',
    'js/network_bus.js',
  ], ['CircuitCanvas', 'COMPONENT_DEFS', 'COMPONENT_CATALOG', 'ComponentSvg', 'SafetyChecker', 'NetworkPacketBus']);

  global.window.ArduinoComponents.COMPONENT_DEFS = base.COMPONENT_DEFS;
  global.SafetyChecker = base.SafetyChecker;
  global.window.SafetyChecker = base.SafetyChecker;
  global.window.NetworkPacketBus = base.NetworkPacketBus;

  const simMod = loadScripts([
    'js/libraries/cpp_types.js',
    'js/simulator.js',
    'js/libraries/serial.js',
    'js/libraries/wifi.js',
    'js/libraries/webserver.js',
    'js/libraries/esp_camera.js',
  ], ['ArduinoSimulator', 'EspCamMedia']);

  return { ...base, ...simMod };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (pred, timeoutMs = 2500) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (pred()) return true;
    await sleep(15);
  }
  return pred();
};

function makeCanvas(env) {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 0 });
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
  const canvas = new env.CircuitCanvas(canvasEl, wrapperEl);
  global.window.CircuitCanvas = canvas;
  return canvas;
}

describe('ESP32-CAM Board, Camera Plugin & WebServer Integration', () => {
  let env;
  let sim;

  beforeEach(() => {
    env = setupEnv();
    sim = new env.ArduinoSimulator();
    global.window.ArduinoSim = sim;
  });

  afterEach(() => {
    if (sim && sim.isRunning) sim.stop();
    if (env && env.EspCamMedia) env.EspCamMedia.stop();
    vi.unstubAllGlobals();
  });

  it('registers esp32_cam board definition, component panel catalog, SVG preview, pin safety & 4MB PSRAM specs', () => {
    const boardsGroup = env.COMPONENT_CATALOG.find(g => g.category === 'Boards');
    expect(boardsGroup).toBeDefined();
    expect(boardsGroup.ids).toContain('esp32_cam');

    const def = env.COMPONENT_DEFS.esp32_cam;
    expect(def).toBeDefined();
    expect(def.name).toBe('ESP32-CAM');
    expect(def.category).toBe('Boards');
    expect(def.pins.some(p => p.id === 'D4' && p.gpio === 4)).toBe(true);
    expect(def.pins.some(p => p.id === '5V')).toBe(true);
    expect(def.pins.some(p => p.id === '3V3')).toBe(true);
    expect(def.pins.some(p => p.id === 'GND1')).toBe(true);

    expect(typeof env.ComponentSvg.getSvg('esp32_cam')).toBe('string');
    expect(env.ComponentSvg.getBadge('esp32_cam')).toBe('OV2640 CAM');

    const flashPinWarn = env.SafetyChecker.checkEsp32PinUsage('esp32_cam', 6, 'digitalWrite');
    expect(flashPinWarn.ok).toBe(false);
    expect(flashPinWarn.code).toBe('FLASH_PIN');

    sim.setBoard('esp32_cam');
    expect(sim.board).toBe('esp32_cam');
    expect(sim._isEsp32Family()).toBe(true);
    const transpiled = sim.transpile('void setup() { pinMode(LED_BUILTIN, OUTPUT); } void loop() {}');
    expect(transpiled).toContain('pinMode(4, "OUTPUT")');
  });

  it('initializes esp_camera.h with synthetic test-pattern fallback and captures valid JPEG frames', async () => {
    const canvas = makeCanvas(env);
    canvas.addComponent('esp32_cam', 250, 200);
    sim.setBoard('esp32_cam');

    const logs = [];
    sim.onSerial = (msg) => logs.push(msg);

    const sketch = `
      #include "esp_camera.h"
      void setup() {
        Serial.begin(115200);
        camera_config_t config;
        config.frame_size = FRAMESIZE_QVGA;
        config.pixel_format = PIXFORMAT_JPEG;
        config.jpeg_quality = 12;
        esp_err_t err = esp_camera_init(&config);
        Serial.println(err == ESP_OK ? "CAM_OK" : "CAM_FAIL");
        Serial.println(psramFound() ? "PSRAM_OK" : "NO_PSRAM");

        sensor_t * s = esp_camera_sensor_get();
        s->set_framesize(s, FRAMESIZE_VGA);

        camera_fb_t * fb = esp_camera_fb_get();
        if (fb) {
          Serial.print("FRAME:");
          Serial.print(fb->width);
          Serial.print("x");
          Serial.print(fb->height);
          Serial.print(":");
          Serial.println(fb->len);
          Serial.println(fb->buf[0] == 0xFF && fb->buf[1] == 0xD8 ? "JPEG_SOI_OK" : "BAD_SOI");
          esp_camera_fb_return(fb);
        }
      }
      void loop() { delay(100); }
    `;

    const errors = [];
    sim.onError = (e) => errors.push(String(e));

    const runPromise = sim.run(sketch);
    const done = await waitFor(() => logs.join('').includes('JPEG_SOI_OK') || errors.length > 0);
    expect(errors).toEqual([]);
    expect(done).toBe(true);
    const out = logs.join('');
    expect(out).toContain('CAM_OK');
    expect(out).toContain('PSRAM_OK');
    expect(out).toContain('FRAME:640x480:');
    expect(out).toContain('JPEG_SOI_OK');
    sim.stop();
    await runPromise;
  });

  it('uses laptop/PC webcam via getUserMedia when available and stops tracks on sim.stop()', async () => {
    const canvas = makeCanvas(env);
    canvas.addComponent('esp32_cam', 250, 200);
    sim.setBoard('esp32_cam');

    const stopTrack = vi.fn();
    const fakeStream = {
      getVideoTracks: () => [{ readyState: 'live', stop: stopTrack }],
      getTracks: () => [{ readyState: 'live', stop: stopTrack }],
    };
    const getUserMedia = vi.fn(async () => fakeStream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });

    const logs = [];
    sim.onSerial = (msg) => logs.push(msg);

    const runPromise = sim.run(`
      #include <esp_camera.h>
      void setup() {
        camera_config_t config;
        config.frame_size = FRAMESIZE_QVGA;
        esp_camera_init(&config);
      }
      void loop() { delay(50); }
    `);

    const connected = await waitFor(() => env.EspCamMedia._mode === 'webcam' && env.EspCamMedia._active);
    expect(connected).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    sim.stop();
    await runPromise;
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(env.EspCamMedia._active).toBe(false);
  });

  it('runs esp32_cam_webserver example, serves /capture JPEG via send_P, toggles Flash GPIO4, and renders in WebBrowser', async () => {
    const example = JSON.parse(readSrc('Examples/esp32_cam_webserver.json'));
    const canvas = makeCanvas(env);
    for (const c of example.circuit.components) {
      canvas.addComponent(c.type, c.x, c.y, c.props);
    }
    sim.setBoard('esp32_cam');

    const emittedPages = [];
    sim.onWebPage = (page) => emittedPages.push(page);

    const runPromise = sim.run(example.files['sketch.ino']);
    const started = await waitFor(() => sim._web && sim._web._started && emittedPages.length > 0);
    expect(started).toBe(true);
    expect(emittedPages[0].url).toBe('/');
    expect(emittedPages[0].content).toContain('src="/stream"');

    // Trigger /capture and verify binary JPEG response via onResponse
    const captureResp = await new Promise((resolve) => {
      sim._web._triggerRoute('/capture', { raw: true, onResponse: resolve });
    });
    expect(captureResp.code).toBe(200);
    expect(captureResp.type).toBe('image/jpeg');
    expect(captureResp.bytes).toBeInstanceOf(Uint8Array);
    expect(captureResp.bytes[0]).toBe(0xff);
    expect(captureResp.bytes[1]).toBe(0xd8);
    expect(captureResp.dataUrl).toMatch(/^data:image\//);

    // Toggle flash ON via /flash?state=1
    await new Promise((resolve) => {
      sim._web._triggerRoute('/flash?state=1', { ajax: true, onResponse: resolve });
    });
    expect(sim.pinStates.pin_4).toBe(1);

    // Verify WebBrowser renders direct image/jpeg responses cleanly
    const iframeDoc = { open: vi.fn(), write: vi.fn(), close: vi.fn(), addEventListener: vi.fn(), querySelectorAll: () => [] };
    const mockIframe = { contentDocument: iframeDoc, contentWindow: { document: iframeDoc } };
    const mockAddrBar = { value: '', addEventListener: vi.fn() };
    const mockStatusEl = { textContent: '', style: {} };
    const origGetById = global.document.getElementById;
    global.document.getElementById = (id) => {
      if (id === 'webbrowser-iframe') return mockIframe;
      if (id === 'webbrowser-url') return mockAddrBar;
      if (id === 'webbrowser-status') return mockStatusEl;
      return origGetById(id);
    };
    const wbScript = readSrc('js/web-browser.js');
    new Function('window', 'document', wbScript)(global.window, global.document);
    const browser = new global.window.WebBrowserClass();
    browser.render({
      code: captureResp.code,
      type: captureResp.type,
      bytes: captureResp.bytes,
      dataUrl: captureResp.dataUrl,
      url: '/capture',
    });
    expect(mockStatusEl.textContent).toBe('200 image/jpeg');
    expect(iframeDoc.write).toHaveBeenCalled();
    const written = iframeDoc.write.mock.calls[0][0];
    expect(written).toContain('ESP32-CAM Snapshot');
    expect(written).toContain(captureResp.dataUrl);
    browser.stopTimers();
    sim.stop();
    await runPromise;
  });
});
