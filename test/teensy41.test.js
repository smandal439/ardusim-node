/**
 * test/teensy41.test.js — Comprehensive unit & integration tests for Teensy 4.1 board.
 *
 * Tests:
 *   1. Board definition and 48-pin outer header configuration
 *   2. Catalog registration & ComponentSvg visual preview
 *   3. Transpiler constants & analog pin mappings (LED_BUILTIN -> 13, A0-A17)
 *   4. Electrical engine solving (3.3V logic level, supply rails, GNDs)
 *   5. Simulation execution of Teensy 4.1 Blink, Button, Fade Pot, and Benchmark examples
 *   6. Reset/Program button hit-testing
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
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

const { CircuitCanvas, COMPONENT_DEFS, COMPONENT_CATALOG, ComponentSvg, ElectricalEngine } = loadScripts([
  'js/utils.js',
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/component-svg.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/passive.js',
  'js/canvas.js',
], ['CircuitCanvas', 'COMPONENT_DEFS', 'COMPONENT_CATALOG', 'ComponentSvg', 'ElectricalEngine']);

global.window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

const { ArduinoSimulator } = loadScripts([
  'js/libraries/cpp_types.js',
  'js/simulator.js',
  'js/libraries/serial.js',
  'js/libraries/wire.js',
  'js/libraries/spi.js',
  'js/libraries/sd.js',
  'js/libraries/ethernet.js',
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

function buildRig(example) {
  const { canvasEl, wrapperEl } = makeCanvasStub();
  const cc = new CircuitCanvas(canvasEl, wrapperEl);
  cc.components = JSON.parse(JSON.stringify(example.circuit.components));
  cc.wires = JSON.parse(JSON.stringify(example.circuit.wires));

  const sim = new ArduinoSimulator();
  sim.board = 'teensy41';
  global.window.ArduinoSim = sim;
  global.window.CircuitCanvas = cc;
  return { cc, sim };
}

const waitFor = async (predicate, timeoutMs = 3000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise(r => setTimeout(r, 20));
  }
  return predicate();
};

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

describe('Teensy 4.1 Board Integration', () => {
  it('defines teensy41 in COMPONENT_DEFS with accurate specs', () => {
    const def = COMPONENT_DEFS['teensy41'];
    expect(def).toBeDefined();
    expect(def.name).toBe('Teensy 4.1');
    expect(def.category).toBe('Boards');
    expect(def.width).toBe(140);
    expect(def.height).toBe(350);
    expect(def.pins).toHaveLength(48);

    const leftPins = def.pins.filter(p => p.side === 'left');
    const rightPins = def.pins.filter(p => p.side === 'right');
    expect(leftPins).toHaveLength(24);
    expect(rightPins).toHaveLength(24);

    // Pin 13 is present and is on the right side
    const p13 = def.pins.find(p => p.id === '13');
    expect(p13).toBeDefined();
    expect(p13.side).toBe('right');
    expect(p13.label).toContain('13');

    // Power and Ground pins
    expect(def.pins.find(p => p.id === 'VIN')).toBeDefined();
    expect(def.pins.find(p => p.id === '3V3_1')).toBeDefined();
    expect(def.pins.find(p => p.id === '3V3_2')).toBeDefined();
    expect(def.pins.find(p => p.id === 'GND1')).toBeDefined();
    expect(def.pins.find(p => p.id === 'GND2')).toBeDefined();
    expect(def.pins.find(p => p.id === 'GND3')).toBeDefined();
  });

  it('includes teensy41 in COMPONENT_CATALOG and ComponentSvg', () => {
    const boardsCategory = COMPONENT_CATALOG.find(c => c.category === 'Boards');
    expect(boardsCategory).toBeDefined();
    expect(boardsCategory.ids).toContain('teensy41');

    const svg = ComponentSvg.getSvg('teensy41');
    expect(svg).toBeDefined();
    expect(svg).toContain('<svg');
    expect(svg).toContain('class="comp-svg-preview"');
    expect(svg).toContain('viewBox="0 0 36 36"');
    expect(svg).toContain('T4.1');
    expect(svg).toContain('</svg>');
  });

  it('transpiles Arduino constants and analog pins for Teensy 4.1', async () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('teensy41');
    expect(sim.board).toBe('teensy41');

    const code = `
      void setup() {
        pinMode(LED_BUILTIN, OUTPUT);
        int v0 = analogRead(A0);
        int v9 = analogRead(A9);
        int v10 = analogRead(A10);
        int v17 = analogRead(A17);
      }
      void loop() {}
    `;
    const transpiled = sim.transpile(code);
    expect(transpiled).toContain('pinMode(13, "OUTPUT")');
    expect(transpiled).toContain('analogRead(14)'); // A0 -> 14
    expect(transpiled).toContain('analogRead(23)'); // A9 -> 23
    expect(transpiled).toContain('analogRead(24)'); // A10 -> 24
    expect(transpiled).toContain('analogRead(41)'); // A17 -> 41
  });

  it('solves electrical graph for Teensy 4.1 with 3.3V logic level', () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const cc = new CircuitCanvas(canvasEl, wrapperEl);
    cc.addComponent('teensy41', 200, 100);
    const board = cc.components[0];
    board.id = 't1';

    const sim = new ArduinoSimulator();
    sim.setBoard('teensy41');
    sim.pinStates['pin_13'] = 255; // HIGH
    sim.pinStates['pin_2'] = 0;   // LOW
    global.window.ArduinoSim = sim;

    const net13 = cc._tracePinNet('t1', '13');
    expect(net13.sources.length).toBeGreaterThan(0);
    expect(net13.sources[0].voltage).toBeCloseTo(3.3, 1); // 3.3V logic

    const net3v3 = cc._tracePinNet('t1', '3V3_1');
    expect(net3v3.sources.length).toBeGreaterThan(0);
    expect(net3v3.sources[0].voltage).toBe(3.3);

    const netVin = cc._tracePinNet('t1', 'VIN');
    expect(netVin.sources.length).toBeGreaterThan(0);
    expect(netVin.sources[0].voltage).toBe(5.0);

    expect(cc._isGroundPin(board, 'GND1')).toBe(true);
    expect(cc._isGroundPin(board, 'GND2')).toBe(true);
    expect(cc._isGroundPin(board, 'GND3')).toBe(true);
  });

  it('runs Teensy 4.1 Blink example successfully', async () => {
    const exampleRaw = readSrc('Examples/teensy41_blink.json');
    const example = JSON.parse(exampleRaw);
    const { cc, sim } = buildRig(example);

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    const runPromise = sim.run(example.code);
    runPromise.catch((err) => console.error('SIM RUN ERROR:', err));

    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('Teensy 4.1')), 3000)).toBe(true);
      expect(await waitFor(() => sim.pinStates['pin_13'] === 1, 3000)).toBe(true);
    } finally {
      sim.stop();
    }
  }, 10000);

  it('runs Teensy 4.1 Button example with state toggle', async () => {
    const exampleRaw = readSrc('Examples/teensy41_button.json');
    const example = JSON.parse(exampleRaw);
    const { cc, sim } = buildRig(example);
    const btn = cc.components.find(c => c.id === 'btn1');

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    sim.onPinChange = () => cc.updateSimState(sim.pinStates);
    const frame = setInterval(() => cc.updateSimState(sim.pinStates), 16);

    const runPromise = sim.run(example.code);
    runPromise.catch((err) => console.error('SIM RUN ERROR:', err));

    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => sim.pinModes['pin_2'] === 'INPUT_PULLUP', 3000)).toBe(true);
      expect(await waitFor(() => sim.pinModes['pin_14'] === 'OUTPUT', 3000)).toBe(true);

      // Press button
      btn.runtimeState.pressed = true;
      cc.updateSimState(sim.pinStates);
      expect(await waitFor(() => sim.pinStates['pin_14'] === 1, 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('LED ON'), 3000)).toBe(true);

      // Release button
      btn.runtimeState.pressed = false;
      cc.updateSimState(sim.pinStates);
      expect(await waitFor(() => sim.pinStates['pin_2'] === 1, 2000)).toBe(true);
      await sleep(250);

      // Second press toggles off
      btn.runtimeState.pressed = true;
      cc.updateSimState(sim.pinStates);
      expect(await waitFor(() => sim.pinStates['pin_14'] === 0, 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('LED OFF'), 3000)).toBe(true);
    } finally {
      clearInterval(frame);
      sim.stop();
    }
  }, 10000);

  it('runs Teensy 4.1 Potentiometer & PWM Fade example and fades LED', async () => {
    const exampleRaw = readSrc('Examples/teensy41_fade_pot.json');
    const example = JSON.parse(exampleRaw);
    const { cc, sim } = buildRig(example);
    const led = cc.components.find(c => c.id === 'led1');
    const pot = cc.components.find(c => c.id === 'pot1');

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    sim.onPinChange = () => cc.updateSimState(sim.pinStates);
    const frame = setInterval(() => cc.updateSimState(sim.pinStates), 16);

    const runPromise = sim.run(example.code);
    runPromise.catch((err) => console.error('SIM RUN ERROR:', err));

    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('PWM')), 3000)).toBe(true);

      // Default pot value is 512 -> PWM should be ~127-128
      expect(await waitFor(() => sim.pinStates['pin_3'] >= 120, 3000)).toBe(true);
      cc.updateSimState(sim.pinStates);
      expect(led.runtimeState.lit).toBe(true);
      expect(led.runtimeState.brightness).toBeGreaterThan(0.5);

      // Adjust pot to 1023 (max)
      pot.props.value = 1023;
      pot.runtimeState.value = 1023;
      cc.engine.solve(cc);
      expect(await waitFor(() => sim.pinStates['pin_3'] === 255, 3000)).toBe(true);
      cc.updateSimState(sim.pinStates);
      expect(led.runtimeState.lit).toBe(true);
      expect(led.runtimeState.brightness).toBe(1);

      // Adjust pot to 0 (min)
      pot.props.value = 0;
      pot.runtimeState.value = 0;
      cc.engine.solve(cc);
      expect(await waitFor(() => sim.pinStates['pin_3'] === 0, 3000)).toBe(true);
      cc.updateSimState(sim.pinStates);
      expect(led.runtimeState.lit).toBe(false);
      expect(led.runtimeState.brightness).toBe(0);
    } finally {
      clearInterval(frame);
      sim.stop();
    }
  }, 10000);

  it('runs Teensy 4.1 Benchmark example and reports 600 MHz Cortex-M7 stats', async () => {
    const exampleRaw = readSrc('Examples/teensy41_benchmark.json');
    const example = JSON.parse(exampleRaw);
    const { cc, sim } = buildRig(example);

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    const runPromise = sim.run(example.code);
    runPromise.catch((err) => console.error('SIM RUN ERROR:', err));

    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('600 MHz')), 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('Teensy 4.1 #')), 3000)).toBe(true);
    } finally {
      sim.stop();
    }
  }, 10000);

  it('detects Program pushbutton click during reset hit-testing', () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const cc = new CircuitCanvas(canvasEl, wrapperEl);
    const board = cc.addComponent('teensy41', 100, 100);
    board.id = 't41';
    board.x = 100;
    board.y = 100;

    // Button center on Teensy 4.1 is at local x=70, y=48 -> world (170, 148)
    const hit = cc._hitTestBoardReset(170, 148);
    expect(hit).toBeDefined();
    expect(hit?.boardType).toBe('teensy41');
    expect(hit?.inst?.id).toBe('t41');

    // Outside the button
    const miss = cc._hitTestBoardReset(100, 100);
    expect(miss).toBeNull();
  });

  it('handles onboard MicroSD card initialization, datalogging, and ejection state', async () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const cc = new CircuitCanvas(canvasEl, wrapperEl);
    const board = cc.addComponent('teensy41', 200, 100);
    board.id = 't41';
    board.props.cardInserted = 1;
    board.runtimeState.uploadedFiles = {};

    const sim = new ArduinoSimulator();
    sim.board = 'teensy41';
    global.window.ArduinoSim = sim;
    global.window.CircuitCanvas = cc;

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    const code = `
      #include <SD.h>
      #include <SPI.h>

      void setup() {
        Serial.begin(115200);
        bool ok = SD.begin(BUILTIN_SDCARD);
        Serial.println(ok ? "SD_INIT_OK" : "SD_INIT_FAIL");
        File f = SD.open("datalog.txt", FILE_WRITE);
        if (f) {
          f.println("sensor_1=42");
          f.close();
        }
        File r = SD.open("datalog.txt", FILE_READ);
        if (r) {
          while (r.available()) {
            Serial.write(r.read());
          }
          r.close();
        }
      }
      void loop() {}
    `;

    const runPromise = sim.run(code);
    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('SD_INIT_OK'), 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('sensor_1=42'), 3000)).toBe(true);
      expect(board.runtimeState.uploadedFiles['datalog.txt']).toContain('sensor_1=42');
    } finally {
      sim.stop();
    }

    // Now test card ejection
    board.props.cardInserted = 0;
    const ejectLogs = [];
    sim.onSerial = (s) => ejectLogs.push(String(s));
    const failPromise = sim.run(code);
    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => ejectLogs.join('').includes('SD_INIT_FAIL'), 3000)).toBe(true);
    } finally {
      sim.stop();
    }
  }, 10000);

  it('runs Teensy 4.1 Onboard MicroSD Datalogger example end-to-end', async () => {
    const exampleRaw = readSrc('Examples/teensy41_sd_datalogger.json');
    const example = JSON.parse(exampleRaw);
    const { cc, sim } = buildRig(example);

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    const runPromise = sim.run(example.code);
    runPromise.catch((err) => console.error('SIM RUN ERROR:', err));

    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('Teensy 4.1 Onboard MicroSD Datalogger')), 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('Card initialized successfully!')), 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('Datalogging complete')), 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('timestamp_ms,sensor_raw,voltage_v'), 3000)).toBe(true);

      const board = cc.components.find(c => c.type === 'teensy41');
      expect(board.runtimeState.uploadedFiles['datalog.txt']).toBeDefined();
    } finally {
      sim.stop();
    }
  }, 10000);

  it('handles onboard NativeEthernet link status, cable unplug, and static IP configuration', async () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const cc = new CircuitCanvas(canvasEl, wrapperEl);
    const board = cc.addComponent('teensy41', 200, 100);
    board.id = 't41';
    board.props.cableConnected = 1;
    board.props.ipAddress = '192.168.1.177';
    board.props.mac = '04:E9:E5:11:22:33';

    const sim = new ArduinoSimulator();
    sim.board = 'teensy41';
    global.window.ArduinoSim = sim;
    global.window.CircuitCanvas = cc;

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    const code = `
      #include <NativeEthernet.h>

      byte mac[] = { 0x04, 0xE9, 0xE5, 0x11, 0x22, 0x33 };
      IPAddress ip(192, 168, 1, 177);

      void setup() {
        Serial.begin(115200);
        int ok = Ethernet.begin(mac, ip);
        Serial.print("ETH_BEGIN:");
        Serial.println(ok);
        Serial.print("HW_STATUS:");
        Serial.println(Ethernet.hardwareStatus());
        Serial.print("LINK_STATUS:");
        Serial.println(Ethernet.linkStatus());
        Serial.print("LOCAL_IP:");
        Serial.println(Ethernet.localIP());
      }
      void loop() {}
    `;

    const runPromise = sim.run(code);
    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('ETH_BEGIN:1'), 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('LINK_STATUS:1'), 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('LOCAL_IP:192.168.1.177'), 3000)).toBe(true);
    } finally {
      sim.stop();
    }

    // Now test unplugged cable
    board.props.cableConnected = 0;
    const unplugLogs = [];
    sim.onSerial = (s) => unplugLogs.push(String(s));
    const unplugPromise = sim.run(code);
    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => unplugLogs.join('').includes('ETH_BEGIN:0'), 3000)).toBe(true);
      expect(await waitFor(() => unplugLogs.join('').includes('LINK_STATUS:2'), 3000)).toBe(true);
    } finally {
      sim.stop();
    }
  }, 10000);

  it('runs Teensy 4.1 Native Ethernet Web Server example end-to-end and controls LEDs via web requests', async () => {
    const exampleRaw = readSrc('Examples/teensy41_ethernet_web_server.json');
    const example = JSON.parse(exampleRaw);
    const { cc, sim } = buildRig(example);

    const logs = [];
    sim.onSerial = (s) => logs.push(String(s));

    const emittedPages = [];
    sim._emitWebPage = (page) => emittedPages.push(page);

    const runPromise = sim.run(example.code);
    runPromise.catch((err) => console.error('SIM RUN ERROR:', err));

    try {
      expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('PJRC Teensy 4.1 Native 10/100 Ethernet Server')), 3000)).toBe(true);
      expect(await waitFor(() => logs.some(l => l.includes('Ethernet Cable: CONNECTED')), 3000)).toBe(true);
      expect(await waitFor(() => logs.join('').includes('HTTP Server listening on http://192.168.1.177'), 3000)).toBe(true);
      expect(await waitFor(() => emittedPages.length > 0, 5000)).toBe(true);
      expect(emittedPages[0].content).toContain('PJRC Teensy 4.1 Native Ethernet');
      expect(emittedPages[0].content).toContain('ARM Cortex-M7 @ 600 MHz');

      // Initial LED states should be LOW (0)
      expect(sim.pinStates['pin_14']).toBe(0);
      expect(sim.pinStates['pin_13']).toBe(0);

      // Simulate clicking "Turn LED ON" (/led/on)
      const prevCount = emittedPages.length;
      sim._ethernet._handleWebNavigate('/led/on');
      expect(await waitFor(() => emittedPages.length > prevCount, 3000)).toBe(true);
      expect(sim.pinStates['pin_14']).toBe(1);
      expect(sim.pinStates['pin_13']).toBe(1);
      const onPage = emittedPages[emittedPages.length - 1];
      expect(onPage.content).toContain('ACTIVE (ON)');

      // Simulate clicking "Turn LED OFF" (/led/off)
      const prevOffCount = emittedPages.length;
      sim._ethernet._handleWebNavigate('/led/off');
      expect(await waitFor(() => emittedPages.length > prevOffCount, 3000)).toBe(true);
      expect(sim.pinStates['pin_14']).toBe(0);
      expect(sim.pinStates['pin_13']).toBe(0);
      const offPage = emittedPages[emittedPages.length - 1];
      expect(offPage.content).toContain("badge-off'>OFF");
    } finally {
      sim.stop();
    }
  }, 10000);

  it('runs dual-board Ethernet test (ethernet_test_teensy.json) with client-to-server communication', async () => {
    const exampleRaw = readSrc('Examples/ethernet_test_teensy.json');
    const example = JSON.parse(exampleRaw);

    const serverCode = example.code || (example.files && example.files['sketch.ino']);
    const clientCode = example.board2Code;

    const sim1 = new ArduinoSimulator();
    sim1.board = 'teensy41';
    sim1.boardIndex = 0;

    const sim2 = new ArduinoSimulator();
    sim2.board = 'teensy41';
    sim2.boardIndex = 1;

    global.window.App = {
      sim: sim1,
      sim2: sim2,
      _board2Code: clientCode,
    };

    const serverLogs = [];
    sim1.onSerial = (s) => serverLogs.push(String(s));

    const clientLogs = [];
    sim2.onSerial = (s) => clientLogs.push(String(s));

    const p1 = sim1.run(serverCode);
    p1.catch(e => console.error(e));

    try {
      expect(await waitFor(() => sim1.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => serverLogs.some(l => l.includes('Server started at IP')), 3000)).toBe(true);

      const p2 = sim2.run(clientCode);
      p2.catch(e => console.error(e));

      expect(await waitFor(() => sim2.isRunning, 3000)).toBe(true);
      expect(await waitFor(() => clientLogs.some(l => l.includes('Connected! Sending ON command')), 3000)).toBe(true);
      expect(await waitFor(() => serverLogs.some(l => l.includes('LED ON')), 3000)).toBe(true);
      expect(sim1.pinStates['pin_13']).toBe(1);
    } finally {
      sim1.stop();
      sim2.stop();
    }
  }, 10000);

  it('supports inline click toggling and context menu actions for MicroSD and Ethernet', () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const cc = new CircuitCanvas(canvasEl, wrapperEl);
    const board = cc.addComponent('teensy41', 100, 100);
    board.x = 100;
    board.y = 100;
    board.props.cardInserted = 1;
    board.props.cableConnected = 1;

    const def = COMPONENT_DEFS['teensy41'];
    expect(def.interactive).toBeDefined();
    expect(Array.isArray(def.interactive)).toBe(true);

    const sdCtrl = def.interactive.find(c => c.field === 'cardInserted');
    expect(sdCtrl).toBeDefined();
    expect(sdCtrl.inline).toEqual({ x: 45, y: 248, w: 50, h: 54 });

    const ethCtrl = def.interactive.find(c => c.field === 'cableConnected');
    expect(ethCtrl).toBeDefined();
    expect(ethCtrl.inline).toEqual({ x: 45, y: 310, w: 50, h: 32 });

    // Test CircuitCanvas inline hit testing:
    // SD slot at world (100 + 45 + 5 = 150, 100 + 248 + 10 = 358)
    const sdHit = cc._hitTestInlineToggle(150, 358);
    expect(sdHit).toBeDefined();
    expect(sdHit?.ctrl.field).toBe('cardInserted');

    // Ethernet at world (100 + 45 + 5 = 150, 100 + 310 + 10 = 420)
    const ethHit = cc._hitTestInlineToggle(150, 420);
    expect(ethHit).toBeDefined();
    expect(ethHit?.ctrl.field).toBe('cableConnected');

    // Context menu actions
    expect(def.contextMenu).toBeDefined();
    const sdToggleAction = def.contextMenu.find(item => item.label && item.label.includes('MicroSD Card'));
    expect(sdToggleAction).toBeDefined();
    sdToggleAction.action(board);
    expect(board.props.cardInserted).toBe(0);

    const ethToggleAction = def.contextMenu.find(item => item.label && item.label.includes('Ethernet Cable'));
    expect(ethToggleAction).toBeDefined();
    ethToggleAction.action(board);
    expect(board.props.cableConnected).toBe(0);
  });

  it('correctly executes "View loaded MicroSD files" and "Show Network Info" context menu actions on Teensy 4.1', () => {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const cc = new CircuitCanvas(canvasEl, wrapperEl);
    const board = cc.addComponent('teensy41', 100, 100);
    const def = COMPONENT_DEFS['teensy41'];

    // Track serial logs
    const logs = [];
    const origSerialLog = global.window._serialLog;
    global.window._serialLog = (msg, type) => logs.push({ msg: String(msg), type });

    const toastMsgs = [];
    global.window.App = {
      showToast: (msg, type) => toastMsgs.push({ msg, type }),
    };

    try {
      // 1. View loaded MicroSD files when slot is empty
      const viewFilesAction = def.contextMenu.find(item => item.label === 'View loaded MicroSD files');
      expect(viewFilesAction).toBeDefined();

      board.runtimeState = { uploadedFiles: {} };
      viewFilesAction.action(board);

      expect(logs.some(l => l.msg.includes('[Teensy 4.1 MicroSD] No files loaded'))).toBe(true);
      expect(toastMsgs.some(t => t.msg.includes('No files loaded'))).toBe(true);

      // 2. View loaded MicroSD files when files exist
      logs.length = 0;
      toastMsgs.length = 0;
      board.runtimeState.uploadedFiles = {
        'datalog.txt': new Uint8Array([1, 2, 3, 4, 5]),
        'config.ini': 'version=1.0\r\n',
      };
      viewFilesAction.action(board);

      expect(logs.some(l => l.msg.includes('[Teensy 4.1 MicroSD] Loaded files (2)'))).toBe(true);
      expect(logs.some(l => l.msg.includes('datalog.txt') && l.msg.includes('5 bytes'))).toBe(true);
      expect(logs.some(l => l.msg.includes('config.ini') && l.msg.includes('13 bytes'))).toBe(true);
      expect(toastMsgs.some(t => t.msg.includes('2 file(s) loaded'))).toBe(true);

      // 3. Clear MicroSD files
      logs.length = 0;
      toastMsgs.length = 0;
      const clearFilesAction = def.contextMenu.find(item => item.label === 'Clear MicroSD files');
      expect(clearFilesAction).toBeDefined();
      clearFilesAction.action(board);

      expect(Object.keys(board.runtimeState.uploadedFiles).length).toBe(0);
      expect(logs.some(l => l.msg.includes('[Teensy 4.1 MicroSD] All files cleared'))).toBe(true);
      expect(toastMsgs.some(t => t.msg.includes('MicroSD files cleared'))).toBe(true);

      // 4. Show Network Info — Connected
      logs.length = 0;
      toastMsgs.length = 0;
      board.props.cableConnected = 1;
      board.props.ipAddress = '192.168.1.177';
      board.props.gateway = '192.168.1.1';
      board.props.subnet = '255.255.255.0';
      board.props.mac = '04:E9:E5:11:22:33';

      const showNetAction = def.contextMenu.find(item => item.label === 'Show Network Info');
      expect(showNetAction).toBeDefined();
      showNetAction.action(board);

      expect(logs.length).toBeGreaterThan(0);
      const netLog = logs[0].msg;
      expect(netLog).toContain('[Teensy 4.1 10/100 Ethernet]');
      expect(netLog).toContain('IP:      192.168.1.177');
      expect(netLog).toContain('Gateway: 192.168.1.1');
      expect(netLog).toContain('Subnet:  255.255.255.0');
      expect(netLog).toContain('MAC:     04:E9:E5:11:22:33');
      expect(netLog).toContain('Connected (Link UP - 100 Mbps)');
      expect(toastMsgs.some(t => t.msg.includes('192.168.1.177') && t.msg.includes('Link UP'))).toBe(true);

      // 5. Show Network Info — Unplugged / Link Down
      logs.length = 0;
      toastMsgs.length = 0;
      board.props.cableConnected = 0;
      showNetAction.action(board);

      expect(logs[0].msg).toContain('Unplugged (Link DOWN)');
      expect(toastMsgs.some(t => t.msg.includes('Link DOWN'))).toBe(true);
    } finally {
      global.window._serialLog = origSerialLog;
    }
  });
});
