import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

function setupEnv(monitorBaud = '115200') {
  const appendedLines = [];
  const baudSelEl = {
    value: monitorBaud,
    listeners: {},
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    removeEventListener() {},
  };
  const outputEl = {
    childElementCount: 0,
    lastElementChild: null,
    firstChild: null,
    innerHTML: '',
    scrollTop: 0,
    scrollHeight: 0,
    appendChild() {},
    removeChild() {},
    querySelectorAll() { return []; },
  };
  const lineCountEl = { textContent: '' };

  global.escapeHtml = (s) => String(s);
  global.AbortController = class {
    constructor() { this.signal = {}; }
    abort() {}
  };
  global.requestAnimationFrame = () => 1;
  global.cancelAnimationFrame = () => {};
  global.document = {
    getElementById(id) {
      if (id === 'serial-baud') return baudSelEl;
      if (id === 'serial-output') return outputEl;
      if (id === 'serial-line-count') return lineCountEl;
      return null;
    },
    createElement() {
      return { className: '', dataset: {}, classList: { add() {}, toggle() {} }, innerHTML: '' };
    },
    createTextNode(t) { return { textContent: t }; },
  };
  global.window = {
    ArduinoLibs: {},
    CppTypes: {
      getTypePattern() {
        return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
      },
      getFullTypeRegex() {
        return new RegExp(`(?:const\\s+)?(?:unsigned\\s+)?(?:${this.getTypePattern()})\\s*\\*?\\s*`, 'g');
      },
    },
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    requestAnimationFrame: global.requestAnimationFrame,
    cancelAnimationFrame: global.cancelAnimationFrame,
    escapeHtml: global.escapeHtml,
  };

  for (const rel of [
    'js/simulator.js',
    'js/serial_monitor.js',
    'js/libraries/serial.js',
    'js/libraries/stm32f746_hal.js',
    'js/libraries/lpc2148.js',
    'js/libraries/micropython.js',
  ]) {
    eval(fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8'));
  }

  const sim = new global.window.ArduinoSimulator();
  global.window.ArduinoSim = sim;
  const sm = new global.window.SerialMonitorClass();
  const origAppendLine = sm._appendLine.bind(sm);
  sm._appendLine = (text, type) => {
    appendedLines.push({ text, type });
    return origAppendLine(text, type);
  };

  return { sim, sm, baudSelEl, appendedLines };
}

describe('Serial Monitor baud rate mismatch accuracy', () => {
  let env;

  beforeEach(() => {
    env = setupEnv('115200');
  });

  it('starts with null serialBaud so unconfigured boards do not trigger a false mismatch', () => {
    const { sim, sm } = env;
    expect(sim.serialBaud).toBeNull();
    expect(sm.isBaudMismatched(sim)).toBe(false);
  });

  it('does not mismatch when Serial.begin(115200) and Serial2.begin(9600) are both called', () => {
    const { sim, sm, appendedLines } = env;
    const rt = global.window.ArduinoLibs['Serial'].runtime(sim);
    rt.serialBegin(115200);
    rt.serial2Begin(9600, 0x800018, 16, 17);

    expect(sim.serialBaud).toBe(115200);
    expect(sm.isBaudMismatched(sim)).toBe(false);

    sm.receive('hello\n', 'data', sim);
    expect(appendedLines).toEqual([{ text: 'hello', type: 'data' }]);
  });

  it('resets serialBaud between simulation runs so stale baud rates do not persist', async () => {
    const { sim, sm } = env;
    const rt = global.window.ArduinoLibs['Serial'].runtime(sim);
    rt.serialBegin(9600);
    expect(sim.serialBaud).toBe(9600);
    expect(sm.isBaudMismatched(sim)).toBe(true);

    setTimeout(() => sim.stop(), 25);
    await sim.run('void setup() {}\nvoid loop() { delay(10); }');
    expect(sim.serialBaud).toBeNull();
    expect(sm.isBaudMismatched(sim)).toBe(false);
  });

  it('reports STM32 HAL_UART_Init BaudRate to serialBaud', () => {
    const { sim, sm } = env;
    const stm = global.window.ArduinoLibs['STM32F746'].runtime(sim);
    const huart1 = { Instance: 'USART1', State: 0, Init: { BaudRate: 115200 } };
    stm._hal_uartInit(huart1);

    expect(sim.serialBaud).toBe(115200);
    expect(sm.isBaudMismatched(sim)).toBe(false);
  });

  it('reports MicroPython UART(0) baudrate to serialBaud', async () => {
    const { sim, sm } = env;
    sim.board = 'pico';
    sim.isRunning = true;
    const compiled = global.window.MicroPython.compile('from machine import UART\nu = UART(0, baudrate=115200)\n');
    expect(compiled.ok).toBe(true);
    await compiled.runtime.run(sim);

    expect(sim.serialBaud).toBe(115200);
    expect(sm.isBaudMismatched(sim)).toBe(false);
  });

  it('reports LPC2148 UART0 divisor baud rate snapped to standard baud rates', () => {
    const { sim, sm, baudSelEl } = env;
    const lpc = global.window.ArduinoLibs['LPC2148'].runtime(sim);

    // 15 MHz PCLK, 115200 baud -> divisor = 8 (raw 117187.5 Hz, ~1.7% error)
    lpc._regW(0xE000C00C, 0x83); // DLAB = 1
    lpc._regW(0xE000C000, 8);    // U0DLL = 8
    lpc._regW(0xE000C004, 0);    // U0DLM = 0
    lpc._regW(0xE000C00C, 0x03); // DLAB = 0
    expect(sim.serialBaud).toBe(115200);
    expect(sm.isBaudMismatched(sim)).toBe(false);

    // 15 MHz PCLK, 9600 baud -> divisor = 97 (raw 9664.9 Hz, ~0.68% error)
    baudSelEl.value = '9600';
    lpc._regW(0xE000C00C, 0x83);
    lpc._regW(0xE000C000, 97);
    lpc._regW(0xE000C004, 0);
    lpc._regW(0xE000C00C, 0x03);
    expect(sim.serialBaud).toBe(9600);
    expect(sm.isBaudMismatched(sim)).toBe(false);
  });

  it('checks dual-board simulators independently when passed to isBaudMismatched', () => {
    const { sim, sm, appendedLines } = env;
    const sim2 = new global.window.ArduinoSimulator();
    sim.serialBaud = 9600;
    sim2.serialBaud = 115200;

    expect(sm.isBaudMismatched(sim)).toBe(true);
    expect(sm.isBaudMismatched(sim2)).toBe(false);

    sm.receive('[Board2] ok\n', 'data', sim2);
    expect(appendedLines).toEqual([{ text: '[Board2] ok', type: 'data' }]);
  });

  it('still warns and suppresses data on an actual baud rate mismatch', () => {
    const { sim, sm, appendedLines } = env;
    const rt = global.window.ArduinoLibs['Serial'].runtime(sim);
    rt.serialBegin(9600);

    sm.receive('garbled\n', 'data', sim);
    expect(appendedLines.length).toBe(1);
    expect(appendedLines[0].type).toBe('warning');
    expect(appendedLines[0].text).toContain('9600 baud');
    expect(appendedLines[0].text).toContain('115200 baud');
  });
});
