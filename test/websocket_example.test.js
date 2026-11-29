import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

function setupEnv() {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: {
      COMPONENT_DEFS: {
        potentiometer: {
          id: 'potentiometer',
          interactive: [{ field: 'value', label: 'Wiper', min: 0, max: 1023, step: 1 }],
          defaultProps: { value: 512, maxValue: 1023 },
        },
        esp32_devkit_v1: {
          id: 'esp32_devkit_v1',
          pins: [
            { id: 'D13', type: 'digital' },
            { id: 'VP', type: 'analog' },
            { id: 'GND1', type: 'gnd' },
          ],
        },
      },
    },
    CircuitCanvas: null,
    CppTypes: {
      getTypePattern() {
        return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
      },
      getFullTypeRegex() {
        const pattern = this.getTypePattern();
        return new RegExp(`(?:const\\s+)?(?:unsigned\\s+)?(?:${pattern})\\s*\\*?\\s*`, 'g');
      },
    },
    App: null,
  };
  global.window.parent = global.window;

  eval(fs.readFileSync(path.join(root, 'js', 'network_bus.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'simulator.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'serial.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'wifi.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'webserver.js'), 'utf8'));
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'websockets.js'), 'utf8'));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('ESP32 WebSocket Live Dashboard example', () => {
  beforeEach(() => {
    setupEnv();
  });

  afterEach(() => {
    if (global.window && global.window.ArduinoSim) {
      global.window.ArduinoSim.stop();
    }
    delete global.document;
  });

  it('transpiles, starts WebServer + WebSocketsServer, and handles bidirectional WebSocket messages via WebBrowser', async () => {
    const example = JSON.parse(
      fs.readFileSync(path.join(root, 'Examples', 'esp32_websocket_server.json'), 'utf8')
    );

    const potInst = example.circuit.components.find((c) => c.id === 'pot1');
    const boardInst = example.circuit.components.find((c) => c.type === 'esp32_devkit_v1');

    window.CircuitCanvas = {
      components: example.circuit.components,
      wires: example.circuit.wires,
      getBoardInst: () => boardInst,
      getBoardInstByIndex: () => boardInst,
      _getWireTarget(instId, pinId) {
        for (const wire of example.circuit.wires) {
          if (wire.from.instId === instId && wire.from.pinId === pinId) {
            const inst = example.circuit.components.find((c) => c.id === wire.to.instId);
            return inst ? { inst, pinId: wire.to.pinId } : null;
          }
          if (wire.to.instId === instId && wire.to.pinId === pinId) {
            const inst = example.circuit.components.find((c) => c.id === wire.from.instId);
            return inst ? { inst, pinId: wire.from.pinId } : null;
          }
        }
        return null;
      },
      _readAnalogInput(fromInstId, pinId) {
        const target = this._getWireTarget(fromInstId, pinId);
        if (target && target.inst.type === 'potentiometer' && target.pinId === 'wiper') {
          const val = target.inst.runtimeState?.value ?? target.inst.props?.value ?? 512;
          const maxVal = Number(target.inst.props?.maxValue ?? 1023);
          return Math.max(0, Math.min(1023, Math.round((Number(val) / maxVal) * 1023)));
        }
        return 0;
      },
    };

    const sim = new window.ArduinoSimulator();
    sim.setBoard('esp32_devkit_v1');
    sim.speed = 10000;
    window.ArduinoSim = sim;

    const emittedPages = [];
    sim.onWebPage = (resp) => emittedPages.push(resp);

    const code = example.files['sketch.ino'];
    const transpiled = sim.transpile(code);
    expect(transpiled).toContain('ws.send(cmd)');
    expect(transpiled).not.toContain('_a.serverSend(ws');
    expect(transpiled).toContain("Math.round((d.raw / 4095) * 100) + '%'");
    expect(transpiled).not.toContain('Math.Math.round');

    const compiled = await sim.compile(code);
    expect(compiled.ok).toBe(true);

    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();

    // Verify both WebServer and WebSocketsServer started without .begin() collision
    expect(sim._web._started).toBe(true);
    expect(window._wsBus.servers[81]).toBeDefined();

    // Trigger initial root HTML page via loop()
    await sketch.loop();
    await sleep(30);
    expect(emittedPages.length).toBeGreaterThan(0);

    // Mount WebBrowser shim with mocked iframe window
    const iframeDoc = {
      open: vi.fn(),
      write: vi.fn(),
      close: vi.fn(),
      addEventListener: vi.fn(),
    };
    const iframeWin = { document: iframeDoc };
    const mockIframe = { contentDocument: iframeDoc, contentWindow: iframeWin };
    const mockAddrBar = { value: '', addEventListener: vi.fn() };
    const mockStatusEl = { textContent: '', style: {} };

    global.document = {
      getElementById(id) {
        if (id === 'webbrowser-iframe') return mockIframe;
        if (id === 'webbrowser-url') return mockAddrBar;
        if (id === 'webbrowser-status') return mockStatusEl;
        return null;
      },
    };

    eval(fs.readFileSync(path.join(root, 'js', 'web-browser.js'), 'utf8'));
    const browser = new window.WebBrowserClass();
    browser.render(emittedPages[emittedPages.length - 1]);
    expect(iframeWin.WebSocket).toBeTypeOf('function');

    // Connect from the simulated WebBrowser page to ws://192.168.1.105:81/
    window.NetworkPacketBus.reset();
    const received = [];
    let opened = false;
    const ws = new iframeWin.WebSocket('ws://192.168.1.105:81/');
    ws.onopen = () => {
      opened = true;
    };
    ws.onmessage = (evt) => {
      received.push(JSON.parse(evt.data));
    };

    await sleep(40);
    expect(opened).toBe(true);
    expect(ws.readyState).toBe(1);
    expect(received.length).toBeGreaterThan(0);
    expect(received[received.length - 1]).toMatchObject({ led: false, temp: 25 });

    // Send "ON" from browser WebSocket -> turns GPIO13 HIGH and broadcasts updated state
    ws.send('ON');
    await sleep(20);
    expect(sim.pinStates.pin_13).toBe(1);
    expect(received[received.length - 1].led).toBe(true);

    // Send "TOGGLE" -> turns GPIO13 LOW
    ws.send('TOGGLE');
    await sleep(20);
    expect(sim.pinStates.pin_13).toBe(0);
    expect(received[received.length - 1].led).toBe(false);

    // Change potentiometer to max -> loop() broadcasts live telemetry over WebSocket
    potInst.runtimeState = { value: 1023 };
    potInst.props.value = 1023;
    await sketch.loop();
    await sleep(20);
    expect(received[received.length - 1].temp).toBe(35);

    // Interactive pot change does not clobber live WebSocket DOM via HTTP reload
    const pageCountBefore = emittedPages.length;
    sim._onInteractiveInputChanged(potInst, 'value', 1023);
    await sleep(120);
    expect(emittedPages.length).toBe(pageCountBefore);

    // Protocol sniffer recorded ws packets in both directions
    const wsPkts = window.NetworkPacketBus.getPackets('ws');
    expect(wsPkts.length).toBeGreaterThanOrEqual(4);

    // Verify the actual served HTML <script> runs cleanly and its sendCmd() drives GPIO13
    const servedHtml = emittedPages[emittedPages.length - 1].content;
    const scriptMatch = servedHtml.match(/<script>([\s\S]*?)<\/script>/);
    expect(scriptMatch).toBeTruthy();

    const els = {
      status: { textContent: '', className: '' },
      ledVal: { textContent: 'OFF', style: {} },
      tempVal: { innerHTML: '' },
      rawVal: { textContent: '' },
      bar: { style: { width: '' } },
      log: { innerHTML: '' },
    };
    const fakeDoc = {
      readyState: 'complete',
      getElementById: (id) => els[id] || { textContent: '', innerHTML: '', style: {} },
    };
    const fakeWin = {
      WebSocket: iframeWin.WebSocket,
      location: { hostname: '192.168.1.105' },
      addEventListener: () => {},
    };
    const runPageScript = new Function(
      'window',
      'document',
      'location',
      'WebSocket',
      scriptMatch[1] + '\nreturn { sendCmd };'
    );
    const pageApi = runPageScript(fakeWin, fakeDoc, fakeWin.location, fakeWin.WebSocket);
    await sleep(40);
    expect(els.status.textContent).toBe('WebSocket Connected (:81)');

    pageApi.sendCmd('ON');
    await sleep(20);
    expect(sim.pinStates.pin_13).toBe(1);
    expect(els.ledVal.textContent).toBe('ON');

    pageApi.sendCmd('OFF');
    await sleep(20);
    expect(sim.pinStates.pin_13).toBe(0);
    expect(els.ledVal.textContent).toBe('OFF');

    // Cleanup on stop()
    sim.stop();
    expect(window._wsBus.servers[81]).toBeUndefined();
    expect(ws.readyState).toBe(3);
  });

  it('connects a WebSocketsClient board to a WebSocketsServer board over _wsBus', async () => {
    const serverSim = new window.ArduinoSimulator();
    serverSim.setBoard('esp32_devkit_v1');
    serverSim.boardIndex = 0;

    const clientSim = new window.ArduinoSimulator();
    clientSim.setBoard('esp32_devkit_v1');
    clientSim.boardIndex = 1;

    const serverCode = `
      #include <WebSocketsServer.h>
      WebSocketsServer ws(81);
      String lastMsg = "";
      void onWsEvent(uint8_t num, WStype_t type, uint8_t * payload, size_t length) {
        if (type == WStype_TEXT) {
          lastMsg = String((char *)payload);
          ws.sendTXT(num, "echo:" + lastMsg);
        }
      }
      void setup() {
        ws.begin();
        ws.onEvent(onWsEvent);
      }
      void loop() { ws.loop(); }
    `;

    const clientCode = `
      #include <WebSocketsClient.h>
      WebSocketsClient client;
      String reply = "";
      void onClientEvent(WStype_t type, uint8_t * payload, size_t length) {
        if (type == WStype_TEXT) {
          reply = String((char *)payload);
        }
      }
      void setup() {
        client.onEvent(onClientEvent);
        client.begin("192.168.4.1", 81, "/");
        client.sendTXT("ping");
      }
      void loop() { client.loop(); }
    `;

    const sComp = await serverSim.compile(serverCode);
    const cComp = await clientSim.compile(clientCode);
    expect(sComp.ok).toBe(true);
    expect(cComp.ok).toBe(true);

    const sSketch = serverSim._compiledCtx.fn(...serverSim._compiledCtx.vals);
    const cSketch = clientSim._compiledCtx.fn(...clientSim._compiledCtx.vals);

    await sSketch.setup();
    await cSketch.setup();
    await sleep(30);

    expect(sSketch._getVar ? undefined : true).toBe(true);
    const wsPkts = window.NetworkPacketBus.getPackets('ws');
    expect(wsPkts.some((p) => p.payload === 'ping')).toBe(true);
    expect(wsPkts.some((p) => p.payload === 'echo:ping')).toBe(true);

    clientSim.stop();
    serverSim.stop();
  });
});
