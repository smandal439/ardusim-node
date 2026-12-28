/**
 * test/espnow.test.js — Regression & integration tests for ESP-NOW transpilation & multi-board runtime
 * Run: node node_modules/vitest/vitest.mjs run test/espnow.test.js
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: { COMPONENT_DEFS: {} },
  CircuitCanvas: null,
};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function(
    'window',
    code + '\n;return {' + names.map((n) => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};'
  );
  return fn(global.window);
}

const { ArduinoSimulator } = loadScripts([
  'js/network_bus.js',
  'js/libraries/cpp_types.js',
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/serial.js',
  'js/libraries/wifi.js',
  'js/libraries/espnow.js',
  'js/libraries/liquidcrystal_i2c.js',
  'js/libraries/stm32f746_hal.js',
  'js/libraries/lpc2148.js',
], ['ArduinoSimulator']);

const waitFor = async (predicate, timeoutMs = 3000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  return false;
};

describe('ESP-NOW transpiler & plugin scoping', () => {
  let sim;

  beforeEach(() => {
    sim = new ArduinoSimulator();
    sim.setBoard('esp32_devkit_v1');
    global.window.CircuitCanvas = null;
    global.window._espnowBus = { boards: {} };
  });

  afterEach(() => {
    sim.stop();
  });

  it('does not activate STM32F746 or LPC2148 plugins on ESP32 or Uno boards', () => {
    const sketch = '#include <esp_now.h>\n#include <WiFi.h>\nvoid setup() {}\nvoid loop() {}';
    sim.setBoard('esp32_devkit_v1');
    const espPlugins = sim._getActivePlugins(sketch);
    expect(espPlugins['ESP-NOW']).toBeDefined();
    expect(espPlugins['STM32F746']).toBeUndefined();
    expect(espPlugins['LPC2148']).toBeUndefined();

    sim.setBoard('arduino_uno');
    const unoPlugins = sim._getActivePlugins('void setup() {}\nvoid loop() {}');
    expect(unoPlugins['STM32F746']).toBeUndefined();
    expect(unoPlugins['LPC2148']).toBeUndefined();

    sim.setBoard('stm32f746_disco');
    expect(sim._getActivePlugins('void main() {}')['STM32F746']).toBeDefined();

    sim.setBoard('lpc2148');
    expect(sim._getActivePlugins('void main() {}')['LPC2148']).toBeDefined();
  });

  it('transpiles all ESP-NOW examples cleanly without leaving raw esp_now_* calls', async () => {
    const files = [
      'Examples/esp_now_dip_switch_to_8_led.json',
      'Examples/espnow_led_control.json',
      'Examples/espnow_sender.json',
      'Examples/espnow_receiver.json',
      'Examples/esp_now_sender_with_receiver.json',
    ];
    for (const file of files) {
      const ex = JSON.parse(readSrc(file));
      const js1 = sim.transpile(ex.code);
      const js2 = sim.transpile(ex.board2Code);
      expect(js1, `${file} board1`).not.toMatch(/\besp_now_/);
      expect(js2, `${file} board2`).not.toMatch(/\besp_now_/);
      const c1 = await sim.compile(ex.code);
      const c2 = await sim.compile(ex.board2Code);
      expect(c1.ok, `${file} board1 compile: ${c1.error}`).toBe(true);
      expect(c2.ok, `${file} board2 compile: ${c2.error}`).toBe(true);
    }
  });

  it('transpiles common esp_now_send variants', () => {
    const code = `
      #include <esp_now.h>
      #include <WiFi.h>
      uint8_t peer[] = {0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x02};
      esp_now_peer_info_t peerInfo = {};
      void setup() { esp_now_init(); esp_now_add_peer(&peerInfo); }
      void loop() {
        uint8_t val = 1;
        esp_now_send(peer, (uint8_t *)&val, sizeof(val));
        esp_now_send(peer, (const uint8_t *)&val, sizeof(uint8_t));
        esp_now_send(peer, &val, sizeof(val));
        esp_now_send(peer, buf, strlen(buf));
      }
    `;
    const js = sim.transpile(code);
    expect(js).not.toMatch(/\besp_now_/);
    const sendMatches = js.match(/_a\.espnowSend\(/g) || [];
    expect(sendMatches.length).toBe(4);
  });

  it('runs esp_now_dip_switch_to_8_led.json across two boards without esp_now_send ReferenceError', async () => {
    const ex = JSON.parse(readSrc('Examples/esp_now_dip_switch_to_8_led.json'));
    const sim1 = new ArduinoSimulator();
    const sim2 = new ArduinoSimulator();
    sim1.boardIndex = 0;
    sim2.boardIndex = 1;
    sim1.setBoard('esp32_devkit_v1');
    sim2.setBoard('esp32_devkit_v1');
    sim1.speed = 100;
    sim2.speed = 100;

    const logs1 = [];
    const logs2 = [];
    const errors = [];
    sim1.onSerial = (t) => logs1.push(t);
    sim2.onSerial = (t) => logs2.push(t);
    sim1.onError = (e) => errors.push('B1: ' + e);
    sim2.onError = (e) => errors.push('B2: ' + e);

    try {
      sim2.run(ex.board2Code).catch((e) => errors.push('B2 run: ' + e));
      sim1.run(ex.code).catch((e) => errors.push('B1 run: ' + e));

      const ok = await waitFor(() => logs1.join('').includes('Sent: 0x') && logs2.join('').includes('[Board2] Received: 0x'), 4000);
      expect(errors).toEqual([]);
      expect(ok).toBe(true);
    } finally {
      sim1.stop();
      sim2.stop();
    }
  });
});
