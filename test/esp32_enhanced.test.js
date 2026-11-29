/**
 * test/esp32_enhanced.test.js — Comprehensive tests for enhanced ESP32 functionality:
 *   1. Pin safety warnings, DAC electrical output, BOOT button, touch/hall/temp sensors
 *   2. ADC resolution/attenuation, LEDC tone/note/fade/detach, custom UART/I2C pins
 *   3. EXT0/touchpad deep sleep wakeup, RTC_DATA_ATTR persistence, Preferences isolation
 *   4. Hardware timers (hw_timer_t), task WDT, LittleFS/SPIFFS, ESPmDNS, Ticker
 *   5. ESP32-S3 & ESP32-C3 board definitions, SVG previews, electrical 3.3V & runtime specs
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
};
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};');
  return fn(global.window, global.document);
}

const {
  CircuitCanvas,
  COMPONENT_DEFS,
  ComponentSvg,
  SafetyChecker,
  NetworkPacketBus,
} = loadScripts([
  'js/utils.js',
  'js/safetyChecker.js',
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/component-svg.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/passive.js',
  'js/canvas.js',
  'js/network_bus.js',
], ['CircuitCanvas', 'COMPONENT_DEFS', 'ComponentSvg', 'SafetyChecker', 'NetworkPacketBus']);

global.window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;
global.SafetyChecker = SafetyChecker;
global.window.SafetyChecker = SafetyChecker;
global.window.NetworkPacketBus = NetworkPacketBus;

const { ArduinoSimulator } = loadScripts([
  'js/libraries/cpp_types.js',
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/serial.js',
  'js/libraries/wire.js',
  'js/libraries/freertos.js',
  'js/libraries/preferences.js',
  'js/libraries/littlefs.js',
  'js/libraries/esp_mdns.js',
  'js/libraries/ticker.js',
  'js/libraries/wifi.js',
  'js/libraries/micropython.js',
], ['ArduinoSimulator']);

function makeCanvasStub() {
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
  return { canvasEl, wrapperEl };
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const waitFor = async (predicate, timeoutMs = 2500) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await sleep(15);
  }
  return predicate();
};

describe('ESP32 Enhanced Functionality', () => {
  let sim;
  let cc;

  beforeEach(() => {
    const stub = makeCanvasStub();
    cc = new CircuitCanvas(stub.canvasEl, stub.wrapperEl);
    cc.panX = 0;
    cc.panY = 0;
    cc.zoom = 1;
    sim = new ArduinoSimulator();
    sim.board = 'esp32_devkit_v1';
    sim.speed = 10;
    global.window.ArduinoSim = sim;
    global.window.CircuitCanvas = cc;
    delete global.window._mdnsRegistry;
    delete global.window._preferencesStores;
    delete global.window.App;
    delete global.window.app;
  });

  afterEach(() => {
    if (sim && sim.isRunning) sim.stop();
  });

  /* ── 1. Hardware Accuracy & Pin Safety ── */
  it('validates ESP32 input-only, flash, and DAC pin constraints via SafetyChecker', () => {
    expect(SafetyChecker.checkEsp32PinUsage('esp32_devkit_v1', 34, 'pinMode', 'OUTPUT').level).toBe('error');
    expect(SafetyChecker.checkEsp32PinUsage('esp32_devkit_v1', 35, 'pinMode', 'INPUT_PULLUP').level).toBe('warn');
    expect(SafetyChecker.checkEsp32PinUsage('esp32_devkit_v1', 6, 'pinMode', 'OUTPUT').code).toBe('FLASH_PIN');
    expect(SafetyChecker.checkEsp32PinUsage('esp32_devkit_v1', 13, 'dacWrite').code).toBe('INVALID_DAC_PIN');
    expect(SafetyChecker.checkEsp32PinUsage('esp32_devkit_v1', 25, 'dacWrite').ok).toBe(true);
    expect(SafetyChecker.checkEsp32PinUsage('esp32_s3', 25, 'dacWrite').code).toBe('NO_DAC_ON_BOARD');
  });

  it('drives ~1.65V on GPIO25 when dacWrite(25, 128) is called without pinMode(OUTPUT)', () => {
    const esp = cc.addComponent('esp32_devkit_v1', 100, 100);
    const r1 = cc.addComponent('resistor', 300, 100);
    cc.addWire(esp.id, 'D25', r1.id, 'p1');
    cc.addWire(r1.id, 'p2', esp.id, 'GND1');

    const ctx = sim.buildContext();
    ctx._a.dacWrite(25, 128);
    expect(sim.pinModes.pin_25).toBe('DAC');

    cc.engine.solve(cc);
    const net = cc.engine.pinToNet.get(`${esp.id}:D25`);
    expect(net).toBeDefined();
    expect(net.voltage).toBeCloseTo(3.3 * (128 / 255), 1);
  });

  it('supports interactive BOOT button (GPIO0 active-low) on esp32_devkit_v1', () => {
    const esp = cc.addComponent('esp32_devkit_v1', 100, 100);
    // BOOT button center is at local (140, 257)
    const wx = esp.x + 140;
    const wy = esp.y + 257;
    const hit = cc._hitTestBoardUserButton(wx, wy);
    expect(hit).not.toBeNull();
    expect(hit.boardType).toBe('esp32_devkit_v1');

    const ctx = sim.buildContext();
    expect(ctx._a.digitalRead(0)).toBe(1);
    cc._setStm32UserButtonState(esp, 1);
    esp.runtimeState._userBtnPressed = true;
    expect(ctx._a.digitalRead(0)).toBe(0);
    cc._setStm32UserButtonState(esp, 0);
    esp.runtimeState._userBtnPressed = false;
    expect(ctx._a.digitalRead(0)).toBe(1);
  });

  it('simulates capacitive touchRead, hallRead, and temperatureRead sensors', () => {
    const ctx = sim.buildContext();
    expect(ctx.T0).toBe(4);
    expect(ctx._a.touchRead(4)).toBe(72);
    sim.setTouchActive(4, true);
    expect(ctx._a.touchRead(4)).toBe(15);

    sim.setHallValue(42);
    expect(ctx._a.hallRead()).toBe(42);

    sim.setInternalTemperature(44.5);
    expect(ctx._a.temperatureRead()).toBe(44.5);
  });

  /* ── 2. ADC, LEDC, UART & I2C APIs ── */
  it('applies analogReadResolution and analogSetAttenuation in analogRead / analogReadMilliVolts', () => {
    const esp = cc.addComponent('esp32_devkit_v1', 100, 100);
    const pot = cc.addComponent('potentiometer', 300, 100);
    pot.props.value = 500; // ~50% of 3.3V = ~1614 mV
    cc.addWire(esp.id, '3V3', pot.id, 'vcc');
    cc.addWire(esp.id, 'GND1', pot.id, 'gnd');
    cc.addWire(pot.id, 'wiper', esp.id, 'D34');
    cc.engine.solve(cc);

    const ctx = sim.buildContext();
    ctx._a.analogReadResolution(10);
    const raw10 = ctx._a.analogRead(34);
    expect(raw10).toBeGreaterThan(450);
    expect(raw10).toBeLessThan(560);

    // At ADC_0db (1100mV full-scale), 1.65V saturates at 1023 (10-bit) and 1100 mV
    ctx._a.analogSetPinAttenuation(34, ctx.ADC_0db);
    expect(ctx._a.analogRead(34)).toBe(1023);
    expect(ctx._a.analogReadMilliVolts(34)).toBe(1100);
  });

  it('supports LEDC tone, note, readFreq, detach, and async fade', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const sketch = `
      void setup() {
        Serial.begin(115200);
        ledcAttach(18, 5000, 8);
        ledcWriteTone(18, 880);
        Serial.println(ledcReadFreq(18));
        ledcWriteNote(18, NOTE_A, 4);
        Serial.println(Math.round(ledcReadFreq(18)));
        ledcFade(18, 0, 255, 20);
        Serial.println(ledcRead(18));
        ledcDetach(18);
        Serial.println(ledcRead(18));
      }
      void loop() { delay(50); }
    `;
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('440'));
    await waitFor(() => logs.join('').includes('255'));
    sim.stop();
    await runPromise;

    const out = logs.join('');
    expect(out).toContain('880');
    expect(out).toContain('440');
    expect(out).toContain('255');
  });

  it('supports custom RX/TX pins on Serial2 and routes wired UART across boards', () => {
    const esp1 = cc.addComponent('esp32_devkit_v1', 50, 100);
    const esp2 = cc.addComponent('esp32_devkit_v1', 350, 100);
    const sim2 = new ArduinoSimulator();
    sim2.board = 'esp32_devkit_v1';
    sim2.boardIndex = 1;
    global.window.app = { sim2 };

    cc.addWire(esp1.id, 'D25', esp2.id, 'D26');
    cc.engine.solve(cc);

    const ctx1 = sim.buildContext();
    const ctx2 = sim2.buildContext();
    ctx1._a.serial2Begin(115200, 0x800018, 27, 25); // TX=25
    ctx2._a.serial2Begin(115200, 0x800018, 26, 27); // RX=26

    ctx1._a.serial2Println('PING');
    expect(ctx2._a.serial2Available()).toBe(5);
    expect(ctx2._a.serial2ReadLine()).toBe('PING');
  });

  it('supports custom SDA/SCL pins in Wire.begin(sda, scl)', () => {
    const ctx = sim.buildContext();
    ctx._a.wireBegin(18, 19);
    expect(sim.pinStates.pin_18).toBe(1);
    expect(sim.pinStates.pin_19).toBe(1);
  });

  /* ── 3. Deep Sleep (EXT0 / Touchpad), RTC_DATA_ATTR, & Preferences ── */
  it('persists RTC_DATA_ATTR variables across deep sleep wakes and resets on fresh run()', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const sketch = `
      #include <esp_sleep.h>
      RTC_DATA_ATTR int bootCount = 0;
      void setup() {
        Serial.begin(115200);
        bootCount++;
        Serial.print("RTC_BOOT=");
        Serial.println(bootCount);
        if (bootCount < 3) {
          esp_sleep_enable_timer_wakeup(20000);
          esp_deep_sleep_start();
        }
      }
      void loop() { delay(50); }
    `;
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('RTC_BOOT=3'));
    sim.stop();
    await runPromise;

    const out = logs.join('');
    expect(out).toContain('RTC_BOOT=1');
    expect(out).toContain('RTC_BOOT=2');
    expect(out).toContain('RTC_BOOT=3');

    // Cold re-run must reset RTC_DATA_ATTR memory back to initial value
    logs.length = 0;
    const runPromise2 = sim.run(`
      #include <esp_sleep.h>
      RTC_DATA_ATTR int bootCount = 0;
      void setup() {
        Serial.begin(115200);
        bootCount++;
        Serial.print("COLD=");
        Serial.println(bootCount);
      }
      void loop() { delay(50); }
    `);
    await waitFor(() => logs.join('').includes('COLD=1'));
    sim.stop();
    await runPromise2;
    expect(logs.join('')).toContain('COLD=1');
  });

  it('waits on EXT0 GPIO level before waking from deep sleep', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const sketch = `
      #include <esp_sleep.h>
      RTC_DATA_ATTR int wakes = 0;
      void setup() {
        Serial.begin(115200);
        wakes++;
        Serial.print("WAKE=");
        Serial.print(wakes);
        Serial.print(",CAUSE=");
        Serial.println(esp_sleep_get_wakeup_cause());
        if (wakes == 1) {
          esp_sleep_enable_ext0_wakeup(33, 1);
          esp_deep_sleep_start();
        }
      }
      void loop() { delay(50); }
    `;
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('WAKE=1,CAUSE=0'));
    await sleep(60);
    // Must STILL be sleeping because GPIO33 is not 1 yet
    expect(logs.join('')).not.toContain('WAKE=2');

    // Trigger GPIO33 HIGH
    sim.setPinState('pin_33', 1);
    await waitFor(() => logs.join('').includes('WAKE=2,CAUSE=2'));
    sim.stop();
    await runPromise;
    expect(logs.join('')).toContain('WAKE=2,CAUSE=2');
  });

  it('sleeps for the actual configured timer wakeup duration (not capped at 250ms)', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    sim.speed = 1; // 1x real-time speed
    const sketch = `
      #include <esp_sleep.h>
      RTC_DATA_ATTR int boots = 0;
      void setup() {
        Serial.begin(115200);
        boots++;
        Serial.print("BOOT=");
        Serial.println(boots);
        if (boots == 1) {
          esp_sleep_enable_timer_wakeup(450000); // 450 ms
          esp_deep_sleep_start();
        }
      }
      void loop() { delay(50); }
    `;
    const t0 = Date.now();
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('BOOT=1'));
    await sleep(300);
    // Must still be asleep after 300ms when sleeping 450ms at 1x speed
    expect(logs.join('')).not.toContain('BOOT=2');
    await waitFor(() => logs.join('').includes('BOOT=2'));
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeGreaterThanOrEqual(400);
    sim.stop();
    await runPromise;
  });

  it('isolates Preferences NVS namespaces across board instances', () => {
    const Prefs = window.ArduinoLibs.Preferences.constructor;
    sim.boardIndex = 0;
    global.window.ArduinoSim = sim;
    const p0 = new Prefs();
    p0.begin('cfg', false);
    p0.putInt('id', 101);

    const sim2 = new ArduinoSimulator();
    sim2.boardIndex = 1;
    global.window.ArduinoSim = sim2;
    const p1 = new Prefs();
    p1.begin('cfg', false);
    p1.putInt('id', 202);

    expect(p0.getInt('id', 0)).toBe(101);
    expect(p1.getInt('id', 0)).toBe(202);
  });

  /* ── 4. Hardware Timers, LittleFS, ESPmDNS, & Ticker ── */
  it('fires ESP32 hw_timer_t ISR callbacks and stops cleanly on sim.stop()', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const sketch = `
      hw_timer_t *timer = NULL;
      volatile int ticks = 0;
      void IRAM_ATTR onTimer() {
        ticks++;
        Serial.print("T=");
        Serial.println(ticks);
      }
      void setup() {
        Serial.begin(115200);
        timer = timerBegin(0, 80, true);
        timerAttachInterrupt(timer, &onTimer, true);
        timerAlarmWrite(timer, 20000, true);
        timerAlarmEnable(timer);
      }
      void loop() { delay(50); }
    `;
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('T=3'));
    sim.stop();
    await runPromise;
    expect(logs.join('')).toContain('T=1');
    expect(logs.join('')).toContain('T=3');
  });

  it('supports LittleFS file write, read, exists, rename, and remove', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const sketch = `
      #include <LittleFS.h>
      void setup() {
        Serial.begin(115200);
        LittleFS.begin(true);
        File f = LittleFS.open("/log.txt", FILE_WRITE);
        f.println("hello-lfs");
        f.close();
        LittleFS.rename("/log.txt", "/data.txt");
        Serial.println(LittleFS.exists("/data.txt") ? "EXISTS" : "NO");
        File r = LittleFS.open("/data.txt", FILE_READ);
        Serial.print("CONTENT=");
        Serial.println(r.readString());
        r.close();
      }
      void loop() { delay(50); }
    `;
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('CONTENT=hello-lfs'));
    sim.stop();
    await runPromise;
    expect(logs.join('')).toContain('EXISTS');
    expect(logs.join('')).toContain('CONTENT=hello-lfs');
  });

  it('registers mDNS hostnames and services and resolves via MDNS.queryService', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const sketch = `
      #include <ESPmDNS.h>
      void setup() {
        Serial.begin(115200);
        MDNS.begin("sensor-node");
        MDNS.addService("http", "tcp", 80);
        int n = MDNS.queryService("http", "tcp");
        Serial.print("FOUND=");
        Serial.print(n);
        Serial.print(":");
        Serial.println(MDNS.hostname(0));
      }
      void loop() { delay(50); }
    `;
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('FOUND=1:sensor-node'));
    sim.stop();
    await runPromise;
    expect(logs.join('')).toContain('FOUND=1:sensor-node');
  });

  it('runs Ticker attach_ms callbacks and stops on detach()', async () => {
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const sketch = `
      #include <Ticker.h>
      Ticker ticker;
      int count = 0;
      void onTick() {
        count++;
        Serial.print("TK=");
        Serial.println(count);
        if (count >= 2) ticker.detach();
      }
      void setup() {
        Serial.begin(115200);
        ticker.attach_ms(20, onTick);
      }
      void loop() { delay(50); }
    `;
    const runPromise = sim.run(sketch);
    await waitFor(() => logs.join('').includes('TK=2'));
    sim.stop();
    await runPromise;
    expect(logs.join('')).toContain('TK=1');
    expect(logs.join('')).toContain('TK=2');
  });

  /* ── 5. ESP32-S3 & ESP32-C3 Board Variants ── */
  it('registers ESP32-S3 and ESP32-C3 with SVG previews, 3.3V rails, and accurate ESP chip metadata', () => {
    expect(COMPONENT_DEFS.esp32_s3).toBeDefined();
    expect(COMPONENT_DEFS.esp32_c3).toBeDefined();
    expect(ComponentSvg.getSvg('esp32_s3')).toContain('S3');
    expect(ComponentSvg.getSvg('esp32_c3')).toContain('C3');

    sim.setBoard('esp32_s3');
    const s3Ctx = sim.buildContext();
    expect(s3Ctx.ESP.getChipModel()).toBe('ESP32-S3');
    expect(s3Ctx.ESP.getChipCores()).toBe(2);
    expect(s3Ctx.ESP.getCpuFreqMHz()).toBe(240);
    expect(s3Ctx.ESP.getFlashChipSize()).toBe(8388608);
    expect(s3Ctx.ESP.getPsramSize()).toBe(8388608);
    expect(s3Ctx.LED_BUILTIN).toBe(48);

    sim.setBoard('esp32_c3');
    const c3Ctx = sim.buildContext();
    expect(c3Ctx.ESP.getChipModel()).toBe('ESP32-C3');
    expect(c3Ctx.ESP.getChipCores()).toBe(1);
    expect(c3Ctx.ESP.getCpuFreqMHz()).toBe(160);
    expect(c3Ctx.ESP.getPsramSize()).toBe(0);
    expect(c3Ctx.LED_BUILTIN).toBe(8);

    // Verify 3.3V electrical solver on ESP32-S3
    const s3Board = cc.addComponent('esp32_s3', 100, 100);
    const r = cc.addComponent('resistor', 300, 100);
    cc.addWire(s3Board.id, 'D1', r.id, 'p1');
    cc.addWire(r.id, 'p2', s3Board.id, 'GND1');
    sim.setBoard('esp32_s3');
    sim.pinModes.pin_1 = 'OUTPUT';
    sim.pinStates.pin_1 = 1;
    cc.engine.solve(cc);
    expect(cc.engine.pinToNet.get(`${s3Board.id}:D1`).voltage).toBeCloseTo(3.3, 1);
  });

  it('defines LED_BUILTIN as 48 on esp32_s3 (both transpiler macro & runtime)', async () => {
    sim.setBoard('esp32_s3');
    const transpiled = sim.transpile('void setup() { pinMode(LED_BUILTIN, OUTPUT); } void loop() {}');
    expect(transpiled).toContain('48');

    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const runPromise = sim.run(`
      void setup() {
        Serial.begin(115200);
        pinMode(LED_BUILTIN, OUTPUT);
        digitalWrite(LED_BUILTIN, HIGH);
        Serial.print("PIN=");
        Serial.println(LED_BUILTIN);
      }
      void loop() { delay(50); }
    `);
    await waitFor(() => logs.join('').includes('PIN=48'));
    expect(sim.pinStates.pin_48).toBe(1);
    sim.stop();
    await runPromise;

    sim.setBoard('esp32_c3');
    expect(sim.transpile('void setup() { pinMode(LED_BUILTIN, OUTPUT); } void loop() {}')).toContain('8');
  });
});
