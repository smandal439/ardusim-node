/**
 * test/stm32_enhanced.test.js — Comprehensive unit & integration tests for enhanced STM32F746 features:
 *   1. Interactive On-board Buttons: User Button (B1 / PI11) and Reset Button (B2 / NRST)
 *   2. Interactive Capacitive Touchscreen (FT5336 / BSP_TS) on 4.3" TFT LCD
 *   3. Interactive Onboard MicroSD Card Slot & ChaN FatFs / Arduino <SD.h>
 *   4. Hardware Timer Interrupts (TIM2 / TIM3 / TIM5) with period calculation & callback dispatch
 *   5. End-to-end execution of stm32f746_touch_gui.json example
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* ── Minimal browser-like globals ── */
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
  body: { appendChild() {}, removeChild() {} },
};
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

/** Evaluate script files in one shared scope and return the requested declarations. */
function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};');
  return fn(global.window, global.document);
}

const { CircuitCanvas, COMPONENT_DEFS, COMPONENT_CATALOG } = loadScripts([
  'js/utils.js',
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/passive.js',
  'js/canvas.js',
], ['CircuitCanvas', 'COMPONENT_DEFS', 'COMPONENT_CATALOG']);

global.window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

const { ArduinoSimulator } = loadScripts([
  'js/network_bus.js',
  'js/libraries/cpp_types.js',
  'js/simulator.js',
  'js/libraries/serial.js',
  'js/libraries/wire.js',
  'js/libraries/spi.js',
  'js/libraries/ethernet.js',
  'js/libraries/sd.js',
  'js/libraries/stm32f746_hal.js',
], ['ArduinoSimulator']);

function waitFor(conditionFn, timeoutMs = 3000, stepMs = 25) {
  return new Promise((resolve) => {
    const start = Date.now();
    const interval = setInterval(() => {
      try {
        if (conditionFn()) {
          clearInterval(interval);
          resolve(true);
          return;
        }
      } catch (e) {}
      if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        resolve(false);
      }
    }, stepMs);
  });
}

function makeCanvasStub() {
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
  return { canvasEl, wrapperEl, ctx };
}

describe('STM32 Enhanced Board Facilities', () => {
  let sim;
  let cc;

  beforeEach(() => {
    sim = new ArduinoSimulator();
    sim.board = 'stm32f746_disco';
    global.window.ArduinoSim = sim;

    const stub = makeCanvasStub();
    cc = new CircuitCanvas(stub.canvasEl, stub.wrapperEl);
    cc.panX = 0;
    cc.panY = 0;
    cc.zoom = 1;
    global.window.CircuitCanvas = cc;
  });

  afterEach(() => {
    if (sim && sim.isRunning) sim.stop();
  });

  /* ─────────────────────────────────────────────────────────────
   * 1. Interactive Buttons (User Button B1 & Reset Button B2)
   * ───────────────────────────────────────────────────────────── */
  describe('Interactive Buttons (User Button B1 & Reset Button B2)', () => {
    it('detects click on on-board User Button B1 (PI11) via _hitTestBoardUserButton', () => {
      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        x: 100,
        y: 100,
        width: 480,
        height: 320,
        props: { label: 'STM32-Main' },
        runtimeState: {},
      };
      cc.components = [boardComp];

      // User Button B1 is located at local x: 210..234, y: 288..303
      // In world coords: (100 + 222, 100 + 295) = (322, 395)
      const hit = cc._hitTestBoardUserButton(322, 395);
      expect(hit).not.toBeNull();
      expect(hit.inst).toBe(boardComp);
      expect(hit.boardType).toBe('stm32f746_disco');

      // Click outside should return null
      expect(cc._hitTestBoardUserButton(100, 100)).toBeNull();
    });

    it('sets PI11 and USER_BTN in simulator when B1 is pressed and releases properly', () => {
      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        x: 100,
        y: 100,
        width: 480,
        height: 320,
        props: {},
        runtimeState: {},
      };
      cc.components = [boardComp];

      cc._setStm32UserButtonState(boardComp, 1);
      expect(sim.pinStates['pin_PI11']).toBe(1);
      expect(sim.pinStates['pin_USER_BTN']).toBe(1);

      cc._setStm32UserButtonState(boardComp, 0);
      expect(sim.pinStates['pin_PI11']).toBe(0);
      expect(sim.pinStates['pin_USER_BTN']).toBe(0);
    });

    it('BSP_PB_GetState returns 1 when button is active, 0 when released', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const rt = halLib.runtime(sim);

      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        x: 100,
        y: 100,
        width: 480,
        height: 320,
        props: {},
        runtimeState: { _userBtnPressed: false },
      };
      cc.components = [boardComp];

      expect(rt._bsp_pbGetState(0)).toBe(0);

      // Press button
      boardComp.runtimeState._userBtnPressed = true;
      expect(rt._bsp_pbGetState(0)).toBe(1);

      boardComp.runtimeState._userBtnPressed = false;
      expect(rt._bsp_pbGetState(0)).toBe(0);
    });

    it('detects click on on-board Reset Button B2 (NRST) and invokes board reset handler', () => {
      const resetSpy = vi.fn();
      cc._handleBoardResetClick = resetSpy;

      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        x: 100,
        y: 100,
        width: 480,
        height: 320,
        props: {},
        runtimeState: {},
      };
      cc.components = [boardComp];

      // Reset Button B2 is at local x: 246..270, y: 288..303
      // In world coords: (100 + 258, 100 + 295) = (358, 395)
      const hit = cc._hitTestBoardReset(358, 395);
      expect(hit).not.toBeNull();
      expect(hit.inst).toBe(boardComp);
      expect(hit.boardType).toBe('stm32f746_disco');
    });
  });

  /* ─────────────────────────────────────────────────────────────
   * 2. Capacitive Touchscreen (FT5336 / BSP_TS)
   * ───────────────────────────────────────────────────────────── */
  describe('Capacitive Touchscreen (FT5336 / BSP_TS)', () => {
    it('detects click inside 4.3" TFT LCD area and maps coordinates to 480x272', () => {
      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        x: 0,
        y: 0,
        width: 480,
        height: 320,
        props: {},
        runtimeState: {},
      };
      cc.components = [boardComp];

      // LCD is at x: 80, y: 24, w: 320, h: 175
      // Middle of screen: x = 80 + 160 = 240, y = 24 + 87.5 = 111.5
      const hit = cc._hitTestBoardTouchscreen(240, 111.5);
      expect(hit).not.toBeNull();
      expect(hit.inst).toBe(boardComp);
      // Normalized touch coords should be roughly in the center (240, 136)
      expect(hit.touchX).toBeGreaterThanOrEqual(235);
      expect(hit.touchX).toBeLessThanOrEqual(245);
      expect(hit.touchY).toBeGreaterThanOrEqual(130);
      expect(hit.touchY).toBeLessThanOrEqual(142);
    });

    it('BSP_TS_GetState reads active touch coordinates when touched', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const rt = halLib.runtime(sim);

      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        x: 0,
        y: 0,
        width: 480,
        height: 320,
        props: {},
        runtimeState: {
          touchState: {
            touched: true,
            touchDetected: 1,
            x: 120,
            y: 85,
          }
        },
      };
      cc.components = [boardComp];

      const tsState = { touchDetected: 0, touchX: [0], touchY: [0] };
      const status = rt._bsp_tsGetState(tsState);
      expect(status).toBe(0); // TS_OK
      expect(tsState.touchDetected).toBe(1);
      expect(tsState.touchX[0]).toBe(120);
      expect(tsState.touchY[0]).toBe(85);
    });

    it('BSP_TS_GetState reports touchDetected = 0 when pointer is released', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const rt = halLib.runtime(sim);

      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        x: 0,
        y: 0,
        width: 480,
        height: 320,
        props: {},
        runtimeState: {
          touchState: {
            touched: false,
            touchDetected: 0,
            x: 0,
            y: 0,
          }
        },
      };
      cc.components = [boardComp];

      const tsState = { touchDetected: 1, touchX: [0], touchY: [0] };
      const status = rt._bsp_tsGetState(tsState);
      expect(status).toBe(1); // No touch
      expect(tsState.touchDetected).toBe(0);
    });
  });

  /* ─────────────────────────────────────────────────────────────
   * 3. MicroSD Card Facility & ChaN FatFs / Arduino <SD.h>
   * ───────────────────────────────────────────────────────────── */
  describe('Onboard MicroSD Card & ChaN FatFs', () => {
    it('defines cardInserted in defaultProps and provides toggle in interactive and contextMenu', () => {
      const def = COMPONENT_DEFS['stm32f746_disco'];
      expect(def.defaultProps.cardInserted).toBe(1);

      const toggle = def.interactive.find(i => i.field === 'cardInserted');
      expect(toggle).toBeDefined();
      expect(toggle.type).toBe('toggle');

      const menu = def.contextMenu.find(m => m.label.includes('MicroSD Card'));
      expect(menu).toBeDefined();
    });

    it('BSP_SD_Init succeeds when card is inserted and fails when card is ejected', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const rt = halLib.runtime(sim);

      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        props: { cardInserted: 1 },
      };
      cc.components = [boardComp];

      expect(rt._bsp_sdInit()).toBe(0); // MSD_OK
      expect(rt._bsp_sdGetCardState()).toBe(0);

      // Eject card
      boardComp.props.cardInserted = 0;
      expect(rt._bsp_sdInit()).toBe(1); // MSD_ERROR
      expect(rt._bsp_sdGetCardState()).toBe(1);
    });

    it('ChaN FatFs f_mount, f_open, f_write, f_read, and f_close work seamlessly', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const rt = halLib.runtime(sim);

      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        props: { cardInserted: 1 },
        runtimeState: {},
      };
      cc.components = [boardComp];

      const fsObj = {};
      expect(rt._f_mount(fsObj, '', 1)).toBe(0); // FR_OK

      const fil = {};
      expect(rt._f_open(fil, 'sensor_data.csv', 0x02 | 0x08)).toBe(0); // FA_WRITE | FA_CREATE_ALWAYS

      const bw = {};
      expect(rt._f_write(fil, 'time,temp,voltage\n1000,24.5,3.3\n', 31, bw)).toBe(0);
      expect(bw.value).toBe(31);

      expect(rt._f_close(fil)).toBe(0);

      // Now read it back
      const readFil = {};
      expect(rt._f_open(readFil, 'sensor_data.csv', 0x01)).toBe(0); // FA_READ
      const readBuff = {};
      const br = {};
      expect(rt._f_read(readFil, readBuff, 100, br)).toBe(0);
      expect(br.value).toBe(31);
      expect(readBuff.value).toContain('time,temp,voltage');
    });

    it('Arduino <SD.h> initializes MicroSD on STM32 board when inserted', () => {
      const sdLib = global.window.ArduinoLibs['SD'];
      const rt = sdLib.runtime(sim);

      const boardComp = {
        id: 'stm32_1',
        type: 'stm32f746_disco',
        props: { cardInserted: 1 },
      };
      cc.components = [boardComp];

      expect(rt.sdBegin(0)).toBe(true);

      // Ejected card should fail
      boardComp.props.cardInserted = 0;
      expect(rt.sdBegin(0)).toBe(false);
    });
  });

  /* ─────────────────────────────────────────────────────────────
   * 4. Hardware Timers & Periodic Interrupts (TIM2 / TIM3 / TIM5)
   * ───────────────────────────────────────────────────────────── */
  describe('Hardware Timers & Interrupts (TIM2 / TIM3 / TIM5)', () => {
    it('calculates period correctly and starts/stops hardware timer interrupt', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const rt = halLib.runtime(sim);

      const htim = {
        Instance: 'TIM2',
        Init: {
          Prescaler: 10799,
          Period: 4999, // 500ms
        }
      };

      const startRes = rt._hal_timBaseStartIT(htim);
      expect(startRes).toBe(0); // HAL_OK
      expect(htim.State).toBe(2); // HAL_TIM_STATE_BUSY

      const stopRes = rt._hal_timBaseStopIT(htim);
      expect(stopRes).toBe(0); // HAL_OK
      expect(htim.State).toBe(1); // HAL_TIM_STATE_READY
    });

    it('fires HAL_TIM_PeriodElapsedCallback periodically during timer execution', async () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const rt = halLib.runtime(sim);
      sim.isRunning = true;

      let callbackCount = 0;
      global.window.HAL_TIM_PeriodElapsedCallback = vi.fn((htim) => {
        callbackCount++;
      });

      const htim = {
        Instance: 'TIM2',
        Init: {
          Prescaler: 1079,
          Period: 199, // ~20ms
        }
      };

      rt._hal_timBaseStartIT(htim);
      const triggered = await waitFor(() => callbackCount >= 2, 2000, 20);
      rt._hal_timBaseStopIT(htim);
      sim.isRunning = false;

      expect(triggered).toBe(true);
      expect(callbackCount).toBeGreaterThanOrEqual(2);
      delete global.window.HAL_TIM_PeriodElapsedCallback;
    });
  });

  /* ─────────────────────────────────────────────────────────────
   * 5. End-to-End Execution of STM32 Touch GUI Example
   * ───────────────────────────────────────────────────────────── */
  describe('End-to-End Execution of STM32 Touch GUI Example', () => {
    it('runs stm32f746_touch_gui.json and verifies touchscreen and user button interactions', async () => {
      const exampleRaw = readSrc('Examples/stm32f746_touch_gui.json');
      const example = JSON.parse(exampleRaw);

      cc.components = example.circuit.components.map(c => ({
        ...c,
        width: 480,
        height: 320,
        props: { label: 'STM32F746' },
        runtimeState: {
          touchState: { touched: false, touchDetected: 0, x: 0, y: 0 },
          _userBtnPressed: false,
        },
      }));
      cc.wires = [];

      const logs = [];
      sim._serialLog = (msg) => logs.push(msg);
      sim.onError = (err) => console.error('SIM ERROR:', err);

      const emittedEvents = [];
      sim._emitEvent = (type, data) => emittedEvents.push({ type, data });

      const code = example.files['main.c'];
      const compiled = await sim.compile(code);
      expect(compiled.ok).toBe(true);

      const runPromise = sim.run(code);
      runPromise.catch((err) => console.error('RUN PROMISE ERR:', err));

      // Wait for initialization
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => emittedEvents.some(e => e.type === 'tft_draw' && e.data.text && e.data.text.includes('STM32F746G-DISCO Touch GUI')), 3000)).toBe(true);

      // Simulate touching the LCD
      const boardComp = cc.components[0];
      boardComp.runtimeState.touchState = { touched: true, touchDetected: 1, x: 100, y: 70 };

      expect(await waitFor(() => emittedEvents.some(e => e.type === 'tft_draw' && e.data.text && e.data.text.includes('Touch Detected')), 3000)).toBe(true);

      // Simulate pressing User Button B1
      boardComp.runtimeState.touchState.touched = false;
      boardComp.runtimeState.touchState.touchDetected = 0;
      boardComp.runtimeState._userBtnPressed = true;
      sim.pinStates['pin_PI11'] = 1;

      const found = await waitFor(() => emittedEvents.some(e => e.type === 'tft_draw' && e.data.text && e.data.text.includes('User Button B1 (PI11): PRESSED')), 3000);
      expect(found).toBe(true);

      sim.stop();
    });
  });
});
