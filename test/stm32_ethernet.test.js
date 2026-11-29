/**
 * test/stm32_ethernet.test.js — Comprehensive unit & integration tests for STM32 Ethernet facility.
 *
 * Tests:
 *   1. Board component definition (stm32f746_disco) defaultProps, interactive RJ45 inline toggle & context menu
 *   2. RJ45 jack canvas drawing & Link / Activity LED state rendering
 *   3. STM32Cube HAL Ethernet driver (_hal_ethInit, _hal_ethReadPHYRegister, LAN8742A link status, DMA frame TX/RX)
 *   4. Arduino <STM32Ethernet.h> and <Ethernet.h> library compatibility & hardware detection on STM32
 *   5. End-to-end execution of stm32f746_ethernet_web_server.json example (HTTP server, LD1 toggle, LCD events)
 *   6. Cross-board / NetworkPacketBus packet logging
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

const { ArduinoSimulator, NetworkPacketBus } = loadScripts([
  'js/network_bus.js',
  'js/libraries/cpp_types.js',
  'js/simulator.js',
  'js/libraries/serial.js',
  'js/libraries/wire.js',
  'js/libraries/spi.js',
  'js/libraries/ethernet.js',
  'js/libraries/stm32f746_hal.js',
], ['ArduinoSimulator', 'NetworkPacketBus']);

function makeCanvasStub() {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 40 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return () => {};
    }
  });

  return {
    ctx,
    components: [],
    wires: [],
    findComponent(id) { return this.components.find(c => c.id === id); },
    getBoardInst() { return this.components.find(c => c.type === 'stm32f746_disco'); },
    getAllBoardInsts() { return this.components.filter(c => c.type === 'stm32f746_disco'); },
    render() {},
  };
}

const waitFor = async (predicate, timeoutMs = 3000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise(r => setTimeout(r, 20));
  }
  return predicate();
};

describe('STM32 Board Ethernet Facility', () => {
  let sim;
  let canvas;

  beforeEach(() => {
    canvas = makeCanvasStub();
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSimulator = ArduinoSimulator;
    global.window._ethernetBus = { devices: {}, servers: {} };
    sim = new ArduinoSimulator();
    sim.board = 'stm32f746_disco';
    global.window.ArduinoSim = sim;
  });

  afterEach(() => {
    if (sim && sim.isRunning) sim.stop();
  });

  /* ────────────────────────────────────────────────────────────────
   * 1. Board Definition & Properties
   * ──────────────────────────────────────────────────────────────── */
  describe('Board Definition & Network Properties', () => {
    it('defines stm32f746_disco with default Ethernet configuration and ST OUI MAC', () => {
      const def = COMPONENT_DEFS['stm32f746_disco'];
      expect(def).toBeDefined();
      expect(def.name).toBe('STM32F746G-DISCO');

      // Verify default Ethernet properties
      expect(def.defaultProps).toBeDefined();
      expect(def.defaultProps.cableConnected).toBe(1);
      expect(def.defaultProps.ipAddress).toBe('192.168.1.178');
      expect(def.defaultProps.gateway).toBe('192.168.1.1');
      expect(def.defaultProps.subnet).toBe('255.255.255.0');
      expect(def.defaultProps.dns).toBe('192.168.1.1');
      expect(def.defaultProps.mac).toBe('00:80:E1:00:00:01');
    });

    it('has interactive inline toggle for the RJ45 jack and property controls', () => {
      const def = COMPONENT_DEFS['stm32f746_disco'];
      expect(Array.isArray(def.interactive)).toBe(true);

      const cableToggle = def.interactive.find(f => f.field === 'cableConnected');
      expect(cableToggle).toBeDefined();
      expect(cableToggle.type).toBe('toggle');
      expect(cableToggle.inline).toBeDefined();
      expect(cableToggle.inline.x).toBeGreaterThan(0);
      expect(cableToggle.inline.y).toBeGreaterThan(0);

      const ipProp = def.interactive.find(f => f.field === 'ipAddress');
      expect(ipProp).toBeDefined();
      const macProp = def.interactive.find(f => f.field === 'mac');
      expect(macProp).toBeDefined();
    });

    it('provides context menu actions for toggling cable and viewing network info', () => {
      const def = COMPONENT_DEFS['stm32f746_disco'];
      expect(Array.isArray(def.contextMenu)).toBe(true);

      const toggleAction = def.contextMenu.find(item => item.label && item.label.includes('Toggle Ethernet Cable'));
      expect(toggleAction).toBeDefined();

      const infoAction = def.contextMenu.find(item => item.label && item.label.includes('Show Network Info'));
      expect(infoAction).toBeDefined();

      const inst = {
        id: 'stm1',
        type: 'stm32f746_disco',
        props: { ...def.defaultProps },
        runtimeState: {}
      };

      // Test cable toggle action
      toggleAction.action(inst);
      expect(inst.props.cableConnected).toBe(0);

      toggleAction.action(inst);
      expect(inst.props.cableConnected).toBe(1);

      // Test network info action
      let logMsg = '';
      global.window._serialLog = (msg) => { logMsg += msg; };
      infoAction.action(inst);
      expect(logMsg).toContain('[STM32F746G-DISCO 10/100 Ethernet (LAN8742A)]');
      expect(logMsg).toContain('192.168.1.178');
      expect(logMsg).toContain('00:80:E1:00:00:01');
      expect(logMsg).toContain('Link UP');
    });

    it('renders the RJ45 jack without throwing errors', () => {
      const def = COMPONENT_DEFS['stm32f746_disco'];
      const inst = {
        id: 'stm1',
        type: 'stm32f746_disco',
        x: 100,
        y: 100,
        width: 480,
        height: 320,
        props: { ...def.defaultProps },
        runtimeState: {}
      };

      expect(() => {
        def.draw(canvas.ctx, inst, sim);
      }).not.toThrow();

      // Test with unplugged cable
      inst.props.cableConnected = 0;
      expect(() => {
        def.draw(canvas.ctx, inst, sim);
      }).not.toThrow();

      // Test with recent activity
      inst._lastEthActivity = Date.now();
      expect(() => {
        def.draw(canvas.ctx, inst, sim);
      }).not.toThrow();
    });
  });

  /* ────────────────────────────────────────────────────────────────
   * 2. STM32Cube HAL Ethernet Driver
   * ──────────────────────────────────────────────────────────────── */
  describe('STM32Cube HAL Ethernet Driver', () => {
    it('registers HAL Ethernet constants and driver functions in ArduinoLibs["STM32F746"]', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      expect(halLib).toBeDefined();

      expect(halLib.constants.ETH_BASE).toBe(0x40028000);
      expect(halLib.constants.PHY_LAN8742A_ADDRESS).toBe(0x00);
      expect(halLib.constants.PHY_BSR).toBe(0x01);
      expect(halLib.constants.PHY_LINKED_STATUS).toBe(0x0004);
      expect(halLib.constants.HAL_ETH_STATE_READY).toBe(0x01);
      expect(halLib.constants.HAL_ETH_STATE_BUSY).toBe(0x02);

      const runtimeFns = halLib.runtime(sim);
      expect(typeof runtimeFns._hal_ethInit).toBe('function');
      expect(typeof runtimeFns._hal_ethStart).toBe('function');
      expect(typeof runtimeFns._hal_ethStop).toBe('function');
      expect(typeof runtimeFns._hal_ethReadPHYRegister).toBe('function');
      expect(typeof runtimeFns._hal_ethWritePHYRegister).toBe('function');
      expect(typeof runtimeFns._hal_ethTransmitFrame).toBe('function');
      expect(typeof runtimeFns._hal_ethGetReceivedFrame).toBe('function');
      expect(typeof runtimeFns._hal_ethGetState).toBe('function');
    });

    it('initializes Ethernet MAC and registers on _ethernetBus via _hal_ethInit', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const boardInst = {
        id: 'stm32_board_1',
        type: 'stm32f746_disco',
        props: {
          label: 'STM32F746-DISCO',
          cableConnected: 1,
          ipAddress: '192.168.1.178',
          mac: '00:80:E1:00:00:01',
        }
      };
      canvas.components.push(boardInst);

      const runtimeFns = halLib.runtime(sim);
      const heth = { Instance: 'ETH', State: 0, Init: {} };

      const res = runtimeFns._hal_ethInit(heth);
      expect(res).toBe(0); // HAL_OK
      expect(heth.State).toBe(1); // HAL_ETH_STATE_READY
      expect(sim._ethernet).toBeDefined();
      expect(sim._ethernet.initialized).toBe(true);
      expect(global.window._ethernetBus.devices['stm32_board_1']).toBeDefined();
      expect(global.window._ethernetBus.devices['stm32_board_1'].ip).toBe('192.168.1.178');
    });

    it('reads LAN8742A PHY status register reporting link UP when cable is connected and DOWN when unplugged', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const boardInst = {
        id: 'stm32_board_1',
        type: 'stm32f746_disco',
        props: { cableConnected: 1 }
      };
      canvas.components.push(boardInst);

      const runtimeFns = halLib.runtime(sim);
      const heth = { Instance: 'ETH', State: 1 };
      const regOut = { value: 0 };

      // Cable connected
      let bsr = runtimeFns._hal_ethReadPHYRegister(heth, 0x01, regOut);
      expect(bsr & 0x0004).toBe(0x0004); // PHY_LINKED_STATUS
      expect(bsr & 0x0020).toBe(0x0020); // PHY_AUTONEGO_COMPLETE
      expect(regOut.value).toBe(bsr);

      // Unplug cable
      boardInst.props.cableConnected = 0;
      bsr = runtimeFns._hal_ethReadPHYRegister(heth, 0x01, regOut);
      expect(bsr & 0x0004).toBe(0); // Link down
    });

    it('transmits Ethernet frame and logs packet to NetworkPacketBus', () => {
      const halLib = global.window.ArduinoLibs['STM32F746'];
      const boardInst = {
        id: 'stm32_board_1',
        type: 'stm32f746_disco',
        props: { label: 'STM32-Main', cableConnected: 1 }
      };
      canvas.components.push(boardInst);

      const runtimeFns = halLib.runtime(sim);
      const heth = { Instance: 'ETH', State: 1 };

      const initialPackets = NetworkPacketBus.getPackets('ethernet').length;
      const res = runtimeFns._hal_ethTransmitFrame(heth, 128);
      expect(res).toBe(0); // HAL_OK
      expect(boardInst._lastEthActivity).toBeGreaterThan(0);

      const packets = NetworkPacketBus.getPackets('ethernet');
      expect(packets.length).toBe(initialPackets + 1);
      const lastPkt = packets[packets.length - 1];
      expect(lastPkt.from).toBe('STM32-Main');
      expect(lastPkt.len).toBe(128);
      expect(lastPkt.protocol).toBe('ethernet');
    });
  });

  /* ────────────────────────────────────────────────────────────────
   * 3. Arduino <STM32Ethernet.h> & <Ethernet.h> on STM32
   * ──────────────────────────────────────────────────────────────── */
  describe('Arduino & STM32Ethernet Compatibility on STM32', () => {
    it('supports #include <STM32Ethernet.h> and initializes interface with STM32 board props', async () => {
      const boardInst = {
        id: 'b1',
        type: 'stm32f746_disco',
        props: {
          label: 'STM32F746',
          cableConnected: 1,
          ipAddress: '192.168.1.178',
          mac: '00:80:E1:00:00:01',
          gateway: '192.168.1.1',
          subnet: '255.255.255.0'
        }
      };
      canvas.components.push(boardInst);

      const code = `
        #include <STM32Ethernet.h>

        byte mac[] = { 0x00, 0x80, 0xE1, 0x00, 0x00, 0x01 };
        IPAddress ip(192, 168, 1, 178);

        void setup() {
          Serial.begin(115200);
          int ok = Ethernet.begin(mac, ip);
          Serial.println(ok);
          Serial.println(Ethernet.hardwareStatus());
          Serial.println(Ethernet.linkStatus());
          Serial.println(Ethernet.localIP());
          Serial.println(Ethernet.localMAC());
        }

        void loop() {
          delay(100);
        }
      `;

      const logs = [];
      sim.onSerial = (msg) => logs.push(String(msg));
      sim._serialLog = (msg) => logs.push(String(msg));

      const runPromise = sim.run(code);
      runPromise.catch(console.error);

      try {
        expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
        expect(await waitFor(() => logs.some(l => l.includes('192.168.1.178')), 3000)).toBe(true);
        expect(await waitFor(() => logs.some(l => l.includes('00:80:E1:00:00:01')), 3000)).toBe(true);
        expect(await waitFor(() => logs.some(l => l.includes('STM32F746G-DISCO 10/100 Ethernet')), 3000)).toBe(true);
      } finally {
        sim.stop();
      }
    });

    it('reports LinkOFF when Ethernet cable is unplugged on STM32', async () => {
      const boardInst = {
        id: 'b1',
        type: 'stm32f746_disco',
        props: {
          label: 'STM32F746',
          cableConnected: 0, // Unplugged!
          ipAddress: '192.168.1.178',
          mac: '00:80:E1:00:00:01'
        }
      };
      canvas.components.push(boardInst);

      const code = `
        #include <Ethernet.h>

        byte mac[] = { 0x00, 0x80, 0xE1, 0x00, 0x00, 0x01 };
        IPAddress ip(192, 168, 1, 178);

        void setup() {
          Serial.begin(115200);
          Ethernet.begin(mac, ip);
          Serial.print("LINK=");
          Serial.println(Ethernet.linkStatus());
        }

        void loop() {
          delay(100);
        }
      `;

      const logs = [];
      sim.onSerial = (msg) => logs.push(String(msg));
      sim._serialLog = (msg) => logs.push(String(msg));

      const runPromise = sim.run(code);
      runPromise.catch(console.error);

      try {
        expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);
        expect(await waitFor(() => logs.some(l => l.includes('Link OFF') || l.includes('LINK=2')), 3000)).toBe(true);
      } finally {
        sim.stop();
      }
    });
  });

  /* ────────────────────────────────────────────────────────────────
   * 4. End-to-End Example Execution (Web Server & Web Browser)
   * ──────────────────────────────────────────────────────────────── */
  describe('End-to-End STM32 Web Server Execution', () => {
    it('runs stm32f746_ethernet_web_server.json, serves HTTP page, and toggles LD1 on web navigation', async () => {
      const exampleRaw = readSrc('Examples/stm32f746_ethernet_web_server.json');
      const example = JSON.parse(exampleRaw);

      canvas.components = example.circuit.components.map(c => ({
        ...c,
        runtimeState: {}
      }));

      const logs = [];
      sim.onSerial = (msg) => logs.push(String(msg));
      sim._serialLog = (msg) => logs.push(String(msg));

      const emittedEvents = [];
      sim._emitEvent = (type, data) => { emittedEvents.push({ type, data }); };

      const emittedPages = [];
      sim._emitWebPage = (page) => emittedPages.push(page);

      const runPromise = sim.run(example.code);
      runPromise.catch(console.error);

      try {
        expect(await waitFor(() => sim.isRunning, 3000)).toBe(true);

        // Verify startup banner
        expect(await waitFor(() => logs.some(l => l.includes('STM32F746G-DISCO Native 10/100 Ethernet')), 3000)).toBe(true);
        expect(await waitFor(() => logs.some(l => l.includes('Ethernet Cable: CONNECTED')), 3000)).toBe(true);
        expect(await waitFor(() => logs.join('').includes('http://192.168.1.178'), 3000)).toBe(true);

        // Verify TFT LCD was updated on startup
        expect(await waitFor(() => emittedEvents.some(e => e.type === 'tft_draw' && e.data.text && e.data.text.includes('STM32F746G-DISCO')), 3000)).toBe(true);
        expect(await waitFor(() => emittedEvents.some(e => e.type === 'tft_draw' && e.data.text && e.data.text.includes('192.168.1.178')), 3000)).toBe(true);

        // Verify web server is listening
        expect(sim._ethernet).toBeDefined();
        expect(sim._ethernet.server).toBeDefined();

        // Trigger Web Browser navigation: GET /led/on
        sim._ethernet._handleWebNavigate('/led/on');

        // Let loop process client request and verify LD1 (PI1 / pin_13) turned ON
        expect(await waitFor(() => sim.pinStates['pin_13'] === 1, 3000)).toBe(true);
        expect(await waitFor(() => emittedEvents.some(e => e.type === 'tft_draw' && e.data.text && e.data.text.includes('LED Turned ON')), 3000)).toBe(true);

        // Trigger Web Browser navigation: GET /led/off
        sim._ethernet._handleWebNavigate('/led/off');

        // Verify LD1 turned OFF
        expect(await waitFor(() => sim.pinStates['pin_13'] === 0, 3000)).toBe(true);
        expect(await waitFor(() => emittedEvents.some(e => e.type === 'tft_draw' && e.data.text && e.data.text.includes('LED Turned OFF')), 3000)).toBe(true);
      } finally {
        sim.stop();
      }
    });
  });
});
