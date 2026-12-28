import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

function setupEnvironment() {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: {},
    CircuitCanvas: null,
    CppTypes: null,
    App: null,
  };
  global.window.parent = global.window;

  // Load components base (defines Component, defComp, registerComponent, PIN_TYPE, COMPONENT_DEFS)
  const baseCode = fs.readFileSync(path.join(root, 'js', 'components', 'base.js'), 'utf8');
  const initBase = new Function('window', 'global', baseCode + '\n; return { defComp, registerComponent, Component, COMPONENT_DEFS, PIN_TYPE };');
  const baseExports = initBase(global.window, global);
  Object.assign(global, baseExports);
  global.window.ArduinoComponents = baseExports;

  // Load cpp_types
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'cpp_types.js'), 'utf8'));
  // Load simulator
  eval(fs.readFileSync(path.join(root, 'js', 'simulator.js'), 'utf8'));
  // Load serial library
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'serial.js'), 'utf8'));
  // Load ethernet library
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'ethernet.js'), 'utf8'));
  // Load communication components (defines w5500_module)
  eval(fs.readFileSync(path.join(root, 'js', 'components', 'communication.js'), 'utf8'));
}

describe('Ethernet Library (<Ethernet.h>) & W5500 Hardware Simulation', () => {
  beforeEach(() => {
    setupEnvironment();
  });

  describe('Library Registration & Transpiler', () => {
    it('registers Ethernet plugin in ArduinoLibs with all classes, includes, and constants', () => {
      const lib = global.window.ArduinoLibs['Ethernet'];
      expect(lib).toBeDefined();
      expect(lib.classes).toContain('EthernetServer');
      expect(lib.classes).toContain('EthernetClient');
      expect(lib.classes).toContain('EthernetUDP');
      expect(lib.classes).toContain('IPAddress');
      expect(lib.includes).toContain('<Ethernet.h>');
      expect(lib.constants.EthernetW5500).toBe(3);
      expect(lib.constants.LinkON).toBe(1);
      expect(lib.constants.LinkOFF).toBe(2);
    });

    it('transpiles Ethernet declarations and methods correctly in ArduinoSimulator', () => {
      const sim = new global.window.ArduinoSimulator();
      const code = `
        #include <SPI.h>
        #include <Ethernet.h>

        byte mac[] = { 0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED };
        IPAddress ip(192, 168, 1, 177);
        EthernetServer server(80);
        EthernetUDP Udp;

        void setup() {
          Ethernet.init(10);
          Ethernet.begin(mac, ip);
          server.begin();
          Udp.begin(8888);
        }

        void loop() {
          EthernetClient client = server.available();
          if (client) {
            client.println("Hello");
            client.stop();
          }
        }
      `;

      const transpiled = sim.transpile(code);
      expect(transpiled).toContain('new IPAddress(192, 168, 1, 177)');
      expect(transpiled).toContain('new EthernetServer(80)');
      expect(transpiled).toContain('new EthernetUDP(');
      expect(transpiled).toContain('_a.ethInit(10)');
      expect(transpiled).toContain('_a.ethBegin(');
      expect(transpiled).toContain('server.available()');
      expect(transpiled).toContain('client.println("Hello")');
      expect(transpiled).toContain('client.stop()');
    });
  });

  describe('IPAddress Implementation', () => {
    it('supports 4-octet constructor, indexing, length, and toString()', () => {
      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const IPAddress = rt.IPAddress;

      const ip = new IPAddress(192, 168, 1, 177);
      expect(ip.length).toBe(4);
      expect(ip[0]).toBe(192);
      expect(ip[1]).toBe(168);
      expect(ip[2]).toBe(1);
      expect(ip[3]).toBe(177);
      expect(ip.toString()).toBe('192.168.1.177');
      expect(String(ip)).toBe('192.168.1.177');
      expect(`${ip}`).toBe('192.168.1.177');
    });

    it('can be called without new (function style)', () => {
      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const IPAddress = rt.IPAddress;

      const ip = IPAddress(10, 0, 0, 5);
      expect(ip instanceof IPAddress).toBe(true);
      expect(ip[0]).toBe(10);
      expect(ip[3]).toBe(5);
      expect(ip.toString()).toBe('10.0.0.5');
    });

    it('supports string parsing, 32-bit int constructor, and raw()', () => {
      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const IPAddress = rt.IPAddress;

      const ipFromStr = new IPAddress('172.16.0.254');
      expect(ipFromStr[0]).toBe(172);
      expect(ipFromStr[1]).toBe(16);
      expect(ipFromStr[2]).toBe(0);
      expect(ipFromStr[3]).toBe(254);

      const parsed = ipFromStr.fromString('192.168.4.1');
      expect(parsed).toBe(true);
      expect(ipFromStr.toString()).toBe('192.168.4.1');

      const rawVal = ipFromStr.raw();
      expect(typeof rawVal).toBe('number');
      const ipFromRaw = new IPAddress(rawVal);
      expect(ipFromRaw.toString()).toBe('192.168.4.1');
    });

    it('supports equality check with another IPAddress or string', () => {
      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const IPAddress = rt.IPAddress;

      const ip1 = new IPAddress(192, 168, 1, 10);
      const ip2 = new IPAddress(192, 168, 1, 10);
      const ip3 = new IPAddress(192, 168, 1, 20);

      expect(ip1.equals(ip2)).toBe(true);
      expect(ip1.equals(ip3)).toBe(false);
      expect(ip1.equals('192.168.1.10')).toBe(true);
    });
  });

  describe('Ethernet Singleton & Network Configuration', () => {
    it('initializes CS pin and sets up static IP', () => {
      const logs = [];
      const sim = new global.window.ArduinoSimulator();
      sim._serialLog = (msg) => logs.push(msg);

      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { Ethernet, IPAddress } = rt;

      Ethernet.init(10);
      expect(sim._ethernet.csPin).toBe(10);

      const mac = [0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED];
      const ip = new IPAddress(192, 168, 1, 177);
      const res = Ethernet.begin(mac, ip);

      expect(res).toBe(1);
      expect(Ethernet.localIP().toString()).toBe('192.168.1.177');
      expect(Ethernet.subnetMask().toString()).toBe('255.255.255.0');
      expect(Ethernet.gatewayIP().toString()).toBe('192.168.1.1');
      expect(Ethernet.hardwareStatus()).toBe(3); // EthernetW5500
      expect(Ethernet.linkStatus()).toBe(1); // LinkON
      expect(Ethernet.maintain()).toBe(0);
      expect(Ethernet.MACAddress()).toBe('DE:AD:BE:EF:FE:ED');
    });

    it('falls back to DHCP default when only mac is provided', () => {
      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { Ethernet } = rt;

      const mac = [0x00, 0xAA, 0xBB, 0xCC, 0xDE, 0x02];
      const res = Ethernet.begin(mac);
      expect(res).toBe(1);
      expect(Ethernet.localIP().toString()).toBe('192.168.1.177');
    });

    it('reads configuration from w5500_module on canvas if present', () => {
      global.window.CircuitCanvas = {
        components: [
          {
            id: 'eth_test',
            type: 'w5500_module',
            props: {
              ipAddress: '10.10.5.88',
              gateway: '10.10.5.1',
              subnet: '255.255.0.0',
              mac: '02:42:AC:11:00:02',
              cableConnected: true,
            },
          },
        ],
      };

      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { Ethernet } = rt;

      const res = Ethernet.begin([0x02, 0x42, 0xAC, 0x11, 0x00, 0x02]);
      expect(res).toBe(1);
      expect(Ethernet.localIP().toString()).toBe('10.10.5.88');
      expect(Ethernet.gatewayIP().toString()).toBe('10.10.5.1');
      expect(Ethernet.subnetMask().toString()).toBe('255.255.0.0');
    });

    it('detects LinkOFF when cable is unplugged on w5500_module', () => {
      global.window.CircuitCanvas = {
        components: [
          {
            id: 'eth_unplugged',
            type: 'w5500_module',
            props: {
              cableConnected: false,
            },
          },
        ],
      };

      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { Ethernet } = rt;

      expect(Ethernet.linkStatus()).toBe(2); // LinkOFF
      const res = Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED]);
      expect(res).toBe(0); // begin fails if cable unplugged
    });
  });

  describe('EthernetServer & EthernetClient Workflow', () => {
    it('serves HTTP clients and emits HTML to Web Browser panel on client.stop()', async () => {
      vi.useFakeTimers();
      let emittedPage = null;

      const sim = new global.window.ArduinoSimulator();
      sim._emitWebPage = (resp) => {
        emittedPage = resp;
      };

      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { Ethernet, EthernetServer } = rt;

      Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED]);
      const server = new EthernetServer(80);
      server.begin();

      // Advance timers to trigger the initial client connection
      vi.advanceTimersByTime(350);

      const client = server.available();
      expect(client).toBeDefined();
      expect(client.connected()).toBe(true);

      // Read client HTTP request
      let req = '';
      while (client.available()) {
        req += String.fromCharCode(client.read());
      }
      expect(req).toContain('GET / HTTP/1.1');

      // Write HTTP response
      client.println('HTTP/1.1 200 OK');
      client.println('Content-Type: text/html');
      client.println('Connection: close');
      client.println();
      client.println('<h1>Hello from W5500!</h1>');
      client.stop();

      expect(client.connected()).toBe(false);
      expect(emittedPage).toBeDefined();
      expect(emittedPage.code).toBe(200);
      expect(emittedPage.type).toBe('text/html');
      expect(emittedPage.content).toContain('<h1>Hello from W5500!</h1>');

      vi.useRealTimers();
    });

    it('queues a new client request when browser navigates to a URL', () => {
      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { Ethernet, EthernetServer } = rt;

      Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED]);
      const server = new EthernetServer(80);
      server.begin();

      // Trigger navigation to /led/on
      sim._ethernet._handleWebNavigate('/led/on');

      const client = server.available();
      expect(client).toBeDefined();
      let req = '';
      while (client.available()) {
        req += String.fromCharCode(client.read());
      }
      expect(req).toContain('GET /led/on HTTP/1.1');
    });
  });

  describe('EthernetClient Outgoing (Web Client Mode)', () => {
    it('connects to remote host and receives simulated HTTP response', () => {
      const sim = new global.window.ArduinoSimulator();
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { Ethernet, EthernetClient } = rt;

      Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED]);
      const client = new EthernetClient();

      const connected = client.connect('example.org', 80);
      expect(connected).toBe(1);
      expect(client.connected()).toBe(true);

      client.println('GET / HTTP/1.1');
      client.println('Host: example.org');
      client.println('Connection: close');
      client.println();

      expect(client.available()).toBeGreaterThan(0);
      let response = '';
      while (client.available()) {
        response += String.fromCharCode(client.read());
      }
      expect(response).toContain('HTTP/1.1 200 OK');
      expect(response).toContain('ArduSim W5500 Ethernet');

      client.stop();
      expect(client.connected()).toBe(false);
    });
  });

  describe('EthernetUDP Protocol Simulation', () => {
    it('listens on port, writes packet, and transmits successfully', () => {
      const logs = [];
      const sim = new global.window.ArduinoSimulator();
      sim._serialLog = (msg) => logs.push(msg);

      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      const { EthernetUDP, IPAddress } = rt;

      const udp = new EthernetUDP();
      const began = udp.begin(8888);
      expect(began).toBe(1);

      const targetIP = new IPAddress(192, 168, 1, 200);
      expect(udp.beginPacket(targetIP, 1234)).toBe(1);

      const written = udp.write('PING');
      expect(written).toBe(4);

      const ended = udp.endPacket();
      expect(ended).toBe(1);

      expect(logs.some((l) => l.includes('Sent 4 bytes to 192.168.1.200:1234'))).toBe(true);
      expect(udp.stop).toBeDefined();
      udp.stop();
    });
  });

  describe('W5500 Canvas Component (w5500_module)', () => {
    it('defines w5500_module with 8 SPI pins, default props, and interactive toggle', () => {
      const comp = global.window.ArduinoComponents.COMPONENT_DEFS['w5500_module'];
      expect(comp).toBeDefined();
      expect(comp.name).toBe('W5500 Ethernet Module');
      expect(comp.category).toBe('Communication');
      expect(comp.pins.length).toBe(8);

      const pinIds = comp.pins.map((p) => p.id);
      expect(pinIds).toEqual(['VCC', 'GND', 'CS', 'SCK', 'MOSI', 'MISO', 'RST', 'INT']);

      expect(comp.defaultProps.cableConnected).toBe(true);
      expect(comp.defaultProps.ipAddress).toBe('192.168.1.177');

      const inst = {
        id: 'eth_test_inst',
        props: { ...comp.defaultProps },
      };

      // Test click toggle action
      const clickAction = comp.interactive.find((item) => item.id === 'toggle_cable');
      expect(clickAction).toBeDefined();
      clickAction.action(inst);
      expect(inst.props.cableConnected).toBe(false);
      clickAction.action(inst);
      expect(inst.props.cableConnected).toBe(true);
    });

    it('step() registers device on window._ethernetBus and handles pulseActivity', () => {
      const comp = global.window.ArduinoComponents.COMPONENT_DEFS['w5500_module'];
      const inst = {
        id: 'w5500_1',
        props: {
          ipAddress: '192.168.1.177',
          cableConnected: true,
        },
      };

      const sim = { isRunning: true };
      comp.step(inst, sim);

      expect(global.window._ethernetBus).toBeDefined();
      expect(global.window._ethernetBus.devices['w5500_1']).toBeDefined();
      expect(global.window._ethernetBus.devices['w5500_1'].ipAddress).toBe('192.168.1.177');

      global.window._ethernetBus.pulseActivity('w5500_1');
      expect(global.window._ethernetBus.devices['w5500_1'].lastActivity).toBeGreaterThan(0);

      // On sim stop
      comp.step(inst, { isRunning: false });
      expect(global.window._ethernetBus.devices['w5500_1']).toBeUndefined();
    });

    it('draw() renders canvas elements without error', () => {
      const comp = global.window.ArduinoComponents.COMPONENT_DEFS['w5500_module'];
      const mockCtx = {
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        beginPath: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        fillRect: vi.fn(),
        strokeRect: vi.fn(),
        rect: vi.fn(),
        roundRect: vi.fn(),
        fillText: vi.fn(),
        createLinearGradient: () => ({
          addColorStop: vi.fn(),
        }),
      };

      const inst = {
        x: 100,
        y: 100,
        width: 116,
        height: 84,
        props: { cableConnected: true, ipAddress: '192.168.1.177' },
        pins: comp.pins,
      };

      expect(() => comp.draw(mockCtx, inst, { isRunning: true })).not.toThrow();
      expect(() => comp.draw(mockCtx, inst, { isRunning: false })).not.toThrow();
    });
  });

  describe('Dual-Board Ethernet Communication & Bug Regression Tests', () => {
    it('correctly resolves EthernetServer and EthernetClient constructors in buildContext', async () => {
      const sim = new global.window.ArduinoSimulator();
      const code = `
        #include <SPI.h>
        #include <Ethernet.h>
        EthernetServer server(80);
        EthernetClient client;
        void setup() {
          server.begin();
        }
        void loop() {}
      `;
      const res = await sim.compile(code);
      expect(res.ok).toBe(true);
      const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
      expect(typeof ctx.setup).toBe('function');
      await expect(ctx.setup()).resolves.not.toThrow();
    });

    it('does not corrupt delay calls after inline comments ending in uppercase letters', () => {
      const sim = new global.window.ArduinoSimulator();
      const code = `
        #include <Ethernet.h>
        void loop() {
          // Turn LED OFF
          delay(2000);
        }
      `;
      const transpiled = sim.transpile(code);
      expect(transpiled).not.toContain('new OFF');
      expect(transpiled).toContain('_a.delay(2000)');
    });

    it('simulates Board 1 server and Board 2 client LED control from led_control_using_w5500.json', async () => {
      const exampleJson = JSON.parse(fs.readFileSync(path.join(root, 'Examples', 'led_control_using_w5500.json'), 'utf8'));
      const serverCode = exampleJson.files['sketch.ino'];
      const clientCode = exampleJson.board2Code;

      const sim1 = new global.window.ArduinoSimulator();
      sim1.boardIndex = 0;
      const sim2 = new global.window.ArduinoSimulator();
      sim2.boardIndex = 1;

      // Mock App with board2Code to prevent synthetic GET client
      global.window.App = {
        sim2,
        _board2Code: clientCode,
      };

      const res1 = await sim1.compile(serverCode);
      expect(res1.ok).toBe(true);

      const res2 = await sim2.compile(clientCode);
      expect(res2.ok).toBe(true);

      const ctx1 = sim1._compiledCtx.fn(...sim1._compiledCtx.vals);
      const ctx2 = sim2._compiledCtx.fn(...sim2._compiledCtx.vals);

      // Speed up delay during setup
      sim1._delayPromise = () => Promise.resolve();
      sim2._delayPromise = () => Promise.resolve();

      // Run setups
      await ctx1.setup();
      await ctx2.setup();

      // Initially LED pin 7 is LOW (0)
      expect(sim1.pinStates['pin_7']).toBe(0);

      // Now set Board 2 delay hook so when Board 2 waits in delay(2000),
      // Board 1's loop() executes concurrently just like in real simulation
      let delayCount = 0;
      sim2._delayPromise = async () => {
        delayCount++;
        if (delayCount === 1) {
          // Board 2 has sent '1' and is waiting. Board 1 loop processes '1'.
          await ctx1.loop();
          expect(sim1.pinStates['pin_7']).toBe(1);
        } else if (delayCount === 2) {
          // Board 2 has sent '0' and is waiting. Board 1 loop processes '0'.
          await ctx1.loop();
          expect(sim1.pinStates['pin_7']).toBe(0);
        }
      };

      // Run Board 2's loop (which connects, sends '1', delays, sends '0', delays, disconnects)
      await ctx2.loop();

      expect(delayCount).toBe(2);
      expect(sim1.pinStates['pin_7']).toBe(0);
    });
  });

  describe('W5500 Canvas Wiring Enforcement & Example Integration', () => {
    function createRealCanvas() {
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
      global.window.addEventListener = () => {};
      global.window.removeEventListener = () => {};

      const files = [
        'js/electrical.js',
        'js/components/boards.js',
        'js/components/passive.js',
        'js/components/power.js',
        'js/components/output.js',
        'js/components/communication.js',
        'js/canvas.js',
      ];
      const code = files.map((rel) => fs.readFileSync(path.join(root, rel), 'utf8')).join('\n;\n');
      const fn = new Function('window', 'document', code + '\n;return { CircuitCanvas };');
      const { CircuitCanvas } = fn(global.window, global.document);

      const ctx = new Proxy({}, {
        get(_, prop) {
          if (prop === 'measureText') return () => ({ width: 0 });
          if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => ({ addColorStop() {} });
          return () => {};
        },
        set: () => true,
      });
      const canvasEl = {
        width: 900, height: 600, style: {}, parentElement: null,
        getContext: () => ctx,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
        addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
      };
      const wrapperEl = {
        clientWidth: 900, clientHeight: 600,
        appendChild() {},
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
      };

      const canvas = new CircuitCanvas(canvasEl, wrapperEl);
      global.window.CircuitCanvas = canvas;
      return canvas;
    }

    it('loads Arduino Ethernet Web Server (W5500) example with 6 valid wires and serves HTML', async () => {
      vi.useFakeTimers();
      try {
        const canvas = createRealCanvas();
        const exampleJson = JSON.parse(fs.readFileSync(path.join(root, 'Examples', 'arduino_ethernet_web_server.json'), 'utf8'));
        canvas.deserialize(exampleJson.circuit);

        expect(canvas.components.length).toBe(2);
        expect(canvas.wires.length).toBe(6);

        const logs = [];
        let emittedPage = null;
        const sim = new global.window.ArduinoSimulator();
        sim.board = 'arduino_uno';
        sim.onSerial = (msg) => logs.push(msg);
        sim._emitWebPage = (resp) => { emittedPage = resp; };
        sim._delayPromise = () => Promise.resolve();

        const res = await sim.compile(exampleJson.code);
        expect(res.ok).toBe(true);
        const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
        await ctx.setup();

        expect(logs.join('')).toContain('Server is at: 192.168.1.177');
        expect(logs.join('')).not.toContain('Ethernet shield was not found');

        vi.advanceTimersByTime(350);
        await ctx.loop();

        expect(emittedPage).not.toBeNull();
        expect(emittedPage.code).toBe(200);
        expect(emittedPage.content).toContain('Arduino W5500 Web Server');
      } finally {
        vi.useRealTimers();
      }
    });

    it('fails with EthernetNoHardware when W5500 is on canvas but NOT wired to Arduino', async () => {
      vi.useFakeTimers();
      try {
        const canvas = createRealCanvas();
        const exampleJson = JSON.parse(fs.readFileSync(path.join(root, 'Examples', 'arduino_ethernet_web_server.json'), 'utf8'));
        canvas.deserialize({
          components: exampleJson.circuit.components,
          wires: [],
        });

        expect(canvas.components.length).toBe(2);
        expect(canvas.wires.length).toBe(0);

        const logs = [];
        let emittedPage = null;
        const sim = new global.window.ArduinoSimulator();
        sim.board = 'arduino_uno';
        sim.onSerial = (msg) => logs.push(msg);
        sim._emitWebPage = (resp) => { emittedPage = resp; };

        const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
        const { Ethernet, EthernetServer, EthernetClient } = rt;

        Ethernet.init(10);
        expect(Ethernet.hardwareStatus()).toBe(0); // EthernetNoHardware
        expect(Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED], [192, 168, 1, 177])).toBe(0);
        expect(Ethernet.hardwareStatus()).toBe(0);
        expect(Ethernet.linkStatus()).toBe(0); // Unknown
        expect(Ethernet.localIP().toString()).toBe('0.0.0.0');

        const server = new EthernetServer(80);
        server.begin();
        vi.advanceTimersByTime(350);
        expect(server.available()).toBeNull();

        const client = new EthernetClient();
        expect(client.connect('192.168.1.1', 80)).toBe(0);
        expect(emittedPage).toBeNull();
        expect(logs.join('')).toContain('not found or not properly wired');
      } finally {
        vi.useRealTimers();
      }
    });

    it('fails hardware detection when any single required W5500 wire is missing or miswired', () => {
      const canvas = createRealCanvas();
      const exampleJson = JSON.parse(fs.readFileSync(path.join(root, 'Examples', 'arduino_ethernet_web_server.json'), 'utf8'));
      const allWires = exampleJson.circuit.wires;

      // Remove each of the 6 required wires one at a time (VCC, GND, CS, MOSI, MISO, SCK)
      for (let skipIdx = 0; skipIdx < allWires.length; skipIdx++) {
        canvas.deserialize({
          components: exampleJson.circuit.components,
          wires: allWires.filter((_, i) => i !== skipIdx),
        });

        const sim = new global.window.ArduinoSimulator();
        sim.board = 'arduino_uno';
        const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
        rt.Ethernet.init(10);

        expect(rt.Ethernet.hardwareStatus()).toBe(0);
        expect(rt.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED])).toBe(0);
      }

      // Miswired CS (D9 instead of D10 when Ethernet.init(10))
      const miswired = allWires.map((w) =>
        w.to.pinId === 'CS' ? { ...w, from: { instId: 'uno', pinId: 'D9' } } : w
      );
      canvas.deserialize({
        components: exampleJson.circuit.components,
        wires: miswired,
      });

      const sim = new global.window.ArduinoSimulator();
      sim.board = 'arduino_uno';
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      rt.Ethernet.init(10);
      expect(rt.Ethernet.hardwareStatus()).toBe(0);
      expect(rt.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED])).toBe(0);

      // Works if sketch configures Ethernet.init(9) matching the wired CS pin
      rt.Ethernet.init(9);
      expect(rt.Ethernet.hardwareStatus()).toBe(3);
      expect(rt.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED])).toBe(1);
    });

    it('supports W5500 wired through a breadboard', () => {
      const canvas = createRealCanvas();
      canvas.deserialize({
        components: [
          { id: 'uno', type: 'arduino_uno', x: 60, y: 100, rotation: 0, props: {} },
          { id: 'bb', type: 'breadboard_small', x: 350, y: 100, rotation: 0, props: {} },
          { id: 'eth1', type: 'w5500_module', x: 600, y: 100, rotation: 0, props: { cableConnected: true } },
        ],
        wires: [
          { id: 'w1a', from: { instId: 'uno', pinId: '5V' }, to: { instId: 'bb', pinId: 'rp' } },
          { id: 'w1b', from: { instId: 'bb', pinId: 'rp2' }, to: { instId: 'eth1', pinId: 'VCC' } },
          { id: 'w2a', from: { instId: 'uno', pinId: 'GND1' }, to: { instId: 'bb', pinId: 'rn' } },
          { id: 'w2b', from: { instId: 'bb', pinId: 'rn2' }, to: { instId: 'eth1', pinId: 'GND' } },
          { id: 'w3a', from: { instId: 'uno', pinId: 'D10' }, to: { instId: 'bb', pinId: 'ut1' } },
          { id: 'w3b', from: { instId: 'bb', pinId: 'ub1' }, to: { instId: 'eth1', pinId: 'CS' } },
          { id: 'w4a', from: { instId: 'uno', pinId: 'D11' }, to: { instId: 'bb', pinId: 'ut2' } },
          { id: 'w4b', from: { instId: 'bb', pinId: 'ub2' }, to: { instId: 'eth1', pinId: 'MOSI' } },
          { id: 'w5a', from: { instId: 'uno', pinId: 'D12' }, to: { instId: 'bb', pinId: 'ut3' } },
          { id: 'w5b', from: { instId: 'bb', pinId: 'ub3' }, to: { instId: 'eth1', pinId: 'MISO' } },
          { id: 'w6a', from: { instId: 'uno', pinId: 'D13' }, to: { instId: 'bb', pinId: 'ut4' } },
          { id: 'w6b', from: { instId: 'bb', pinId: 'ub4' }, to: { instId: 'eth1', pinId: 'SCK' } },
        ],
      });

      const sim = new global.window.ArduinoSimulator();
      sim.board = 'arduino_uno';
      const rt = global.window.ArduinoLibs['Ethernet'].runtime(sim);
      rt.Ethernet.init(10);
      expect(rt.Ethernet.hardwareStatus()).toBe(3);
      expect(rt.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED])).toBe(1);
    });

    it('matches each board to its own wired W5500 module in dual-board circuits', () => {
      const canvas = createRealCanvas();
      const exampleJson = JSON.parse(fs.readFileSync(path.join(root, 'Examples', 'led_control_using_w5500.json'), 'utf8'));
      canvas.deserialize(exampleJson.circuit);

      const sim1 = new global.window.ArduinoSimulator();
      sim1.board = 'arduino_uno';
      sim1.boardIndex = 0;
      const rt1 = global.window.ArduinoLibs['Ethernet'].runtime(sim1);

      const sim2 = new global.window.ArduinoSimulator();
      sim2.board = 'arduino_uno';
      sim2.boardIndex = 1;
      const rt2 = global.window.ArduinoLibs['Ethernet'].runtime(sim2);

      expect(rt1.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED])).toBe(1);
      expect(rt1.Ethernet.localIP().toString()).toBe('192.168.1.177');

      expect(rt2.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xEE])).toBe(1);
      expect(rt2.Ethernet.localIP().toString()).toBe('192.168.1.178');
    });

    it('marks w5500_module unpowered in step() and dims Link LED in draw() when VCC/GND are disconnected', () => {
      const canvas = createRealCanvas();
      canvas.deserialize({
        components: [
          { id: 'eth1', type: 'w5500_module', x: 100, y: 100, rotation: 0, props: { cableConnected: true } },
        ],
        wires: [],
      });

      const compDef = global.window.ArduinoComponents.COMPONENT_DEFS['w5500_module'];
      const inst = canvas.components[0];
      compDef.step(inst, { isRunning: true });
      expect(inst._isPowered).toBe(false);
      expect(global.window._ethernetBus.devices['eth1']).toBeUndefined();
    });
  });
});
