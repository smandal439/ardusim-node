import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupEnv() {
  const serialLogs = [];
  const plotterLines = [];
  const canvasUpdates = [];
  const storageMap = new Map();

  global.localStorage = {
    getItem: (k) => storageMap.get(k) || null,
    setItem: (k, v) => storageMap.set(k, String(v)),
  };
  global.URL = {
    createObjectURL: () => 'blob:mock',
    revokeObjectURL: () => {},
  };
  global.window = {
    ArduinoComponents: {
      COMPONENT_DEFS: {
        arduino_uno: { name: 'Arduino Uno' },
        esp32_devkit_v1: { name: 'ESP32 DevKit v1' },
        resistor: { name: 'Resistor' },
        led: { name: 'Red LED' },
      },
    },
    ArduinoSim: { pinStates: {} },
    App: {
      serial: { receive: (text, type) => serialLogs.push({ text, type }), log: () => {} },
      plotter: { addSerial: (line) => plotterLines.push(line) },
      canvas: { updateSimState: (ps) => canvasUpdates.push({ ...ps }) },
      showToast: () => {},
    },
  };
  global.document = {
    body: { appendChild() {}, removeChild() {} },
    createElement: () => ({ click() {}, style: {} }),
    getElementById: () => null,
  };
  const mockNavigator = {};

  const code = readSrc('js/hardware_bridge.js') + '\n;\n' + readSrc('js/storage.js');
  const fn = new Function('window', 'document', 'localStorage', 'navigator', 'URL', `${code}; return { HardwareBridgeClass: window.HardwareBridgeClass, HardwareBridge: window.HardwareBridge, StorageManager: window.StorageManager };`);
  return {
    ...fn(global.window, global.document, global.localStorage, mockNavigator, global.URL),
    serialLogs,
    plotterLines,
    canvasUpdates,
  };
}

describe('Real Hardware Bridge (WebSerial) & Exportable Arduino IDE Packages', () => {
  let env;

  beforeEach(() => {
    env = setupEnv();
  });

  it('connects to a WebSerial port, streams RX lines to Serial & Plotter, sends TX & DTR reset, and parses Pin Sync frames', async () => {
    const writtenChunks = [];
    const signalsLog = [];
    const encoder = new TextEncoder();
    const rxChunks = [
      encoder.encode('Temp=24.5\n'),
      encoder.encode('{"pins":{"A0":612,"D13":1}}\n'),
      null,
    ];
    let rxIdx = 0;

    const mockPort = {
      async open(opts) { this.openedOpts = opts; },
      async close() { this.closed = true; },
      getInfo() { return { usbVendorId: 0x2341, usbProductId: 0x0043 }; },
      async setSignals(sig) { signalsLog.push(sig); },
      readable: {
        getReader() {
          let resolveWait = null;
          let cancelled = false;
          return {
            async read() {
              const val = rxChunks[rxIdx++];
              if (val) return { value: val, done: false };
              if (cancelled) return { value: undefined, done: true };
              await new Promise(r => { resolveWait = r; });
              return { value: undefined, done: true };
            },
            async cancel() {
              cancelled = true;
              if (resolveWait) resolveWait();
            },
            releaseLock() {},
          };
        },
      },
      writable: {
        getWriter() {
          return {
            async write(bytes) { writtenChunks.push(new TextDecoder().decode(bytes)); },
            releaseLock() {},
          };
        },
      },
    };

    const bridge = new env.HardwareBridgeClass();
    bridge.setMode('pin-sync');
    await bridge.connect({ port: mockPort, baudRate: 115200 });

    // Wait briefly for async _startReadLoop to drain mocked chunks
    await new Promise(r => setTimeout(r, 20));

    expect(env.serialLogs.some(l => l.text.includes('Temp=24.5'))).toBe(true);
    expect(env.plotterLines).toContain('Temp=24.5');
    expect(global.window.ArduinoSim.pinStates.pin_14).toBe(612);
    expect(global.window.ArduinoSim.pinStates.pin_13).toBe(1);
    expect(env.canvasUpdates.length).toBeGreaterThan(0);

    // Send outgoing command + pin sync command + DTR reset pulse while stream stays open
    await bridge.send('HELLO\n');
    await bridge.sendPinCommand('D13', 1);
    await bridge.resetBoard();

    expect(writtenChunks).toContain('HELLO\n');
    expect(writtenChunks).toContain('@SET:D13=1\n');
    expect(signalsLog.length).toBe(2);
    expect(signalsLog[0].dataTerminalReady).toBe(false);
    expect(signalsLog[1].dataTerminalReady).toBe(true);

    await bridge.disconnect();
    expect(bridge.isConnected).toBe(false);
  });

  it('builds complete Arduino IDE & PlatformIO export package with .ino, platformio.ini, BOM, wiring table, and valid ZIP bytes', () => {
    const sketchCode = `
#include <LiquidCrystal_I2C.h>
#include <DHT.h>

void setup() {
  Serial.begin(115200);
}
void loop() {}
`;
    const circuit = {
      components: [
        { id: 'esp1', type: 'esp32_devkit_v1', x: 50, y: 50, props: { label: 'Main MCU' } },
        { id: 'r1', type: 'resistor', x: 200, y: 80, props: { value: 220, unit: 'Ω' } },
        { id: 'led1', type: 'led', x: 300, y: 80, props: { colorName: 'Red' } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'esp1', pinId: 'D13' }, to: { instId: 'r1', pinId: 'p1' }, color: '#29b6f6' },
        { id: 'w2', from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'led1', pinId: 'anode' }, color: '#4ade80' },
        { id: 'w3', from: { instId: 'led1', pinId: 'cathode' }, to: { instId: 'esp1', pinId: 'GND1' }, color: '#212121' },
      ],
    };

    const pkg = env.StorageManager.buildArduinoIdePackage(
      { 'sketch.ino': sketchCode, 'config.h': '#define DEBUG 1\n' },
      circuit,
      'Smart Sensor Rig',
      { board2Code: 'void setup(){}\nvoid loop(){}\n' }
    );

    expect(pkg.folderName).toBe('Smart_Sensor_Rig');
    expect(pkg.boardSpec.fqbn).toBe('esp32:esp32:esp32');
    expect(pkg.baudRate).toBe(115200);
    expect(pkg.libraries.map(l => l.libManager)).toEqual(
      expect.arrayContaining(['LiquidCrystal I2C', 'DHT sensor library'])
    );

    const names = pkg.zipFiles.map(f => f.name);
    expect(names).toContain('Smart_Sensor_Rig/Smart_Sensor_Rig.ino');
    expect(names).toContain('Smart_Sensor_Rig/config.h');
    expect(names).toContain('Smart_Sensor_Rig/Secondary_Board/Secondary_Board.ino');
    expect(names).toContain('Smart_Sensor_Rig/platformio.ini');
    expect(names).toContain('Smart_Sensor_Rig/README.md');
    expect(names).toContain('Smart_Sensor_Rig/WIRING_BOM.csv');
    expect(names).toContain('Smart_Sensor_Rig/project.json');

    const pio = pkg.zipFiles.find(f => f.name.endsWith('platformio.ini')).data;
    expect(pio).toContain('platform = espressif32');
    expect(pio).toContain('monitor_speed = 115200');
    expect(pio).toContain('marcoschwartz/LiquidCrystal_I2C');

    const readme = pkg.zipFiles.find(f => f.name.endsWith('README.md')).data;
    expect(readme).toContain('esp32:esp32:esp32');
    expect(readme).toContain('Main MCU (D13)');
    expect(readme).toContain('220Ω');
    expect(readme).toContain('arduino-cli compile');

    const csv = pkg.zipFiles.find(f => f.name.endsWith('WIRING_BOM.csv')).data;
    expect(csv).toContain('BOM');
    expect(csv).toContain('WIRE');

    // Verify valid PKZIP central directory header builds cleanly
    const zipBlob = env.StorageManager._createZipBlob(pkg.zipFiles);
    expect(zipBlob.size).toBeGreaterThan(200);
  });

  it('wires SerialMonitor._sendInput to HardwareBridge when connected', async () => {
    const sent = [];
    global.window.HardwareBridge = {
      isConnected: true,
      send: async (msg) => { sent.push(msg); return true; },
    };
    global.document = {
      getElementById: (id) => {
        if (id === 'serial-input') return { value: 'PING', addEventListener() {} };
        if (id === 'serial-eol') return { value: '\\n', addEventListener() {} };
        return null;
      },
    };
    const fn = new Function('window', 'document', `${readSrc('js/serial_monitor.js')}; return SerialMonitor;`);
    const SM = fn(global.window, global.document);
    const mon = new SM();
    mon._sendInput();
    expect(sent).toEqual(['PING\n']);
  });
});
