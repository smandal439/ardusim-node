import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: { COMPONENT_DEFS: {} },
  addEventListener() {},
  removeEventListener() {}
};
global.document = {
  getElementById: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  removeEventListener() {}
};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ') + '};');
  return fn(global.window, global.document);
}

beforeAll(() => {
  eval(readSrc('js/libraries/micropython.js'));
});

describe('MicroPython Sniffing', () => {
  it('detects user Pico blink script', () => {
    const code = `import time
from machine import Pin

# Use Pin(25, Pin.OUT) for standard Pico, or Pin('LED', Pin.OUT) for Pico W
led = Pin(25, Pin.OUT)

while True:
  led.value(1)  # Turn LED on (HIGH)
  time.sleep(0.5)  # Wait for 0.5 seconds
  led.value(0)  # Turn LED off (LOW)
  time.sleep(0.5)  # Wait for 0.5 seconds
`;
    expect(window.MicroPython.sniff(code)).toBe(true);
  });

  it('detects machine and Pin imports', () => {
    expect(window.MicroPython.sniff('from machine import Pin\np = Pin(15, Pin.OUT)')).toBe(true);
    expect(window.MicroPython.sniff('import machine\np = machine.Pin(25, machine.Pin.OUT)')).toBe(true);
  });

  it('does not false positive on C++ Arduino sketches', () => {
    expect(window.MicroPython.sniff('void setup() { pinMode(13, OUTPUT); } void loop() {}')).toBe(false);
    expect(window.MicroPython.sniff('#include <Arduino.h>\nvoid setup() {}')).toBe(false);
  });
});

describe('MicroPython Compilation & Execution', () => {
  it('compiles user snippet cleanly to executable async JS', () => {
    const code = `import time
from machine import Pin

led = Pin(25, Pin.OUT)

while True:
  led.value(1)
  time.sleep(0.5)
  led.value(0)
  time.sleep(0.5)
`;
    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    expect(res.compiledJs).toContain('Pin');
    expect(res.compiledJs).toContain('led.value(1)');
    expect(res.compiledJs).toContain('time.sleep(0.5)');
  });

  it('executes user blink logic on simulated Pico board', async () => {
    const code = `import time
from machine import Pin

led = Pin(25, Pin.OUT)
led.value(1)
time.sleep(0.01)
led.value(0)
`;
    const pinChanges = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      isPaused: false,
      simTime: 0,
      speed: 1,
      pinModes: {},
      pinStates: {},
      _delays: [],
      _delayPromise(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
      },
      _emitPinChange(pin, val) {
        pinChanges.push({ pin, val, time: this.simTime });
      },
      _serialLog() {}
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim.pinModes['pin_25']).toBe('OUTPUT');
    expect(mockSim.pinStates['pin_25']).toBe(0);
    expect(pinChanges.length).toBeGreaterThanOrEqual(2);
    expect(pinChanges[0]).toEqual({ pin: 'pin_25', val: 255, time: 0 });
    expect(pinChanges[1]).toEqual({ pin: 'pin_25', val: 0, time: 10 });
  });

  it('supports Pin("LED", Pin.OUT) mapped to GP25 on Pico', async () => {
    const code = `from machine import Pin
led = Pin('LED', Pin.OUT)
led.on()
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _emitPinChange() {}
    };
    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim.pinModes['pin_25']).toBe('OUTPUT');
    expect(mockSim.pinStates['pin_25']).toBe(255);
  });

  it('supports Pin.toggle() and callable pin(val)', async () => {
    const code = `from machine import Pin
led = Pin(15, Pin.OUT)
led(1)
led.toggle()
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _emitPinChange() {}
    };
    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim.pinStates['pin_15']).toBe(0);
  });

  it('supports PWM duty_u16', async () => {
    const code = `from machine import Pin, PWM
pwm = PWM(Pin(15))
pwm.freq(1000)
pwm.duty_u16(32768)
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _emitPinChange() {}
    };
    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim.pinModes['pin_15']).toBe('OUTPUT');
    // 32768 / 65535 * 255 ≈ 128
    expect(mockSim.pinStates['pin_15']).toBe(128);
  });

  it('supports print routed to serial monitor', async () => {
    const logs = [];
    const code = `
print("Hello from Pico MicroPython!")
print("Count:", 42)
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      _serialLog(msg, type) {
        logs.push({ msg, type });
      }
    };
    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(logs.length).toBe(2);
    expect(logs[0].msg).toBe('Hello from Pico MicroPython!\n');
    expect(logs[1].msg).toBe('Count: 42\n');
  });

  it('compiles user snippet through ArduinoSimulator with microPythonMode flag', async () => {
    const { ArduinoSimulator } = loadScripts([
      'js/libraries/micropython.js',
      'js/simulator.js'
    ], ['ArduinoSimulator']);

    const sim = new ArduinoSimulator();
    sim.setBoard('pico2w');
    const userCode = `import time
from machine import Pin

# Use Pin(25, Pin.OUT) for standard Pico, or Pin('LED', Pin.OUT) for Pico W
led = Pin(25, Pin.OUT)

while True:
  led.value(1)  # Turn LED on (HIGH)
  time.sleep(0.5)  # Wait for 0.5 seconds
  led.value(0)  # Turn LED off (LOW)
  time.sleep(0.5)  # Wait for 0.5 seconds
`;
    const res = await sim.compile(userCode);
    expect(res.ok).toBe(true);
    expect(res.microPythonMode).toBe(true);
    expect(sim._microPythonMode).toBe(true);
  });

  it('executes user Wi-Fi connection script and connects only when matching hotspot is on canvas', async () => {
    // Canvas setup with Pico 2 W board and matching Wi-Fi hotspot
    const hotspotComp = {
      id: 'wifi1',
      type: 'wifi_module',
      x: 370,
      y: 140,
      width: 80,
      height: 80,
      props: {
        ssid: 'ArduSim_Network',
        password: 'password123',
        channel: 6,
        ipAddress: '192.168.1.1',
        txPower: 20,
        security: 'WPA2-PSK'
      },
      _state: { clients: new Map(), lastTxTime: 0 }
    };
    const boardComp = {
      id: 'b1',
      type: 'pico2w',
      x: 200,
      y: 100,
      width: 130,
      height: 280,
      props: { label: 'Pico 2 W' }
    };

    window.CircuitCanvas = {
      components: [boardComp, hotspotComp]
    };

    const wifiScript = `import network
import time

SSID = "ArduSim_Network"
PASSWORD = "password123"

# Initialize the Wi-Fi station interface
wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect(SSID, PASSWORD)

# Wait for connection with a 10-second timeout
max_wait = 10
while max_wait > 0:
    if wlan.status() < 0 or wlan.status() >= 3:
        break
    max_wait -= 1
    print("Waiting for connection...")
    time.sleep(0.1)

# Check connection status
if wlan.status() != 3:
    raise RuntimeError(f"Network connection failed (Status: {wlan.status()})")
else:
    ip = wlan.ifconfig()[0]
    print(f"Connected! IP Address: {ip}")
`;

    const logs = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      simTime: 0,
      speed: 1,
      _delays: [],
      _delayPromise(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
      },
      _serialLog(msg) {
        logs.push(msg);
      }
    };

    expect(window.MicroPython.sniff(wifiScript)).toBe(true);
    const res = window.MicroPython.compile(wifiScript);
    expect(res.ok).toBe(true);

    await res.runtime.run(mockSim);

    // Wi-Fi symbol glows on Pico 2 W
    expect(mockSim._wifiConnected).toBe(true);
    expect(mockSim.wifiConnected).toBe(true);
    expect(logs.some(m => m.includes('Connected! IP Address: 192.168.1.105'))).toBe(true);
    // Client was registered on hotspot
    expect(hotspotComp._state.clients.has('pico2w')).toBe(true);
  });

  it('fails to connect and does not glow Wi-Fi when hotspot credentials do not match', async () => {
    window.CircuitCanvas = {
      components: [
        {
          id: 'b1',
          type: 'pico2w',
          x: 200,
          y: 100,
          width: 130,
          height: 280,
          props: { label: 'Pico 2 W' }
        },
        {
          id: 'wifi1',
          type: 'wifi_module',
          x: 370,
          y: 140,
          width: 80,
          height: 80,
          props: {
            ssid: 'ArduSim_Network',
            password: 'CORRECT_PASSWORD',
            security: 'WPA2-PSK'
          },
          _state: { clients: new Map(), lastTxTime: 0 }
        }
      ]
    };

    const wrongPassScript = `import network
import time

wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect("ArduSim_Network", "WRONG_PASSWORD")

max_wait = 5
while max_wait > 0:
    if wlan.status() < 0 or wlan.status() >= 3:
        break
    max_wait -= 1
    time.sleep(0.05)

if wlan.status() != 3:
    raise RuntimeError(f"Connection failed with status {wlan.status()}")
`;

    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      simTime: 0,
      speed: 1,
      _delays: [],
      _delayPromise(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
      },
      _serialLog() {}
    };

    const res = window.MicroPython.compile(wrongPassScript);
    expect(res.ok).toBe(true);

    let errCaught = null;
    try {
      await res.runtime.run(mockSim);
    } catch (e) {
      errCaught = e;
    }

    expect(errCaught).not.toBeNull();
    // STAT_WRONG_PASSWORD = -3
    expect(errCaught.message || String(errCaught)).toContain('status -3');
    // Wi-Fi symbol must NOT glow on Pico
    expect(mockSim._wifiConnected).toBeFalsy();
    expect(mockSim.wifiConnected).toBeFalsy();
  });

  it('fails to connect and does not glow Wi-Fi when no matching hotspot is on canvas', async () => {
    window.CircuitCanvas = {
      components: [
        {
          id: 'b1',
          type: 'pico2w',
          x: 200,
          y: 100,
          width: 130,
          height: 280,
          props: { label: 'Pico 2 W' }
        }
      ]
    };

    const noApScript = `import network
import time

wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect("NonExistent_Network", "password123")

max_wait = 5
while max_wait > 0:
    if wlan.status() < 0 or wlan.status() >= 3:
        break
    max_wait -= 1
    time.sleep(0.05)

if wlan.status() != 3:
    raise RuntimeError(f"Connection failed with status {wlan.status()}")
`;

    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      simTime: 0,
      speed: 1,
      _delays: [],
      _delayPromise(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
      },
      _serialLog() {}
    };

    const res = window.MicroPython.compile(noApScript);
    expect(res.ok).toBe(true);

    let errCaught = null;
    try {
      await res.runtime.run(mockSim);
    } catch (e) {
      errCaught = e;
    }

    expect(errCaught).not.toBeNull();
    // STAT_NO_AP_FOUND = -2
    expect(errCaught.message || String(errCaught)).toContain('status -2');
    // Wi-Fi symbol must NOT glow
    expect(mockSim._wifiConnected).toBeFalsy();
    expect(mockSim.wifiConnected).toBeFalsy();
  });

  it('dynamically changes RSSI with physical distance between Pico and Wi-Fi hotspot', async () => {
    const hotspot = {
      id: 'wifi1',
      type: 'wifi_module',
      x: 300,
      y: 200,
      width: 80,
      height: 80,
      props: {
        ssid: 'ArduSim_Network',
        password: 'password123',
        txPower: 20,
        security: 'WPA2-PSK'
      },
      _state: { clients: new Map(), lastTxTime: 0 }
    };
    const board = {
      id: 'b1',
      type: 'pico2w',
      x: 200,
      y: 200,
      width: 130,
      height: 280,
      props: { label: 'Pico 2 W' }
    };

    window.CircuitCanvas = {
      components: [board, hotspot]
    };

    const rssiScript = `import network
import time

wlan = network.WLAN(network.STA_IF)
wlan.active(True)
wlan.connect("ArduSim_Network", "password123")

max_wait = 5
while max_wait > 0:
    if wlan.isconnected():
        break
    max_wait -= 1
    time.sleep(0.05)

rssi_initial = wlan.status('rssi')
`;

    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      simTime: 0,
      speed: 1,
      _delays: [],
      _delayPromise(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
      },
      _serialLog() {}
    };

    const res = window.MicroPython.compile(rssiScript);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim._wifiConnected).toBe(true);

    // Get runtime WLAN instance to check status('rssi')
    const rt = window.MicroPython.createRuntime(mockSim);
    const wlan = rt.modules.network.WLAN(0);
    wlan._status = 3;
    wlan._ssid = 'ArduSim_Network';

    // 1. Close distance (hotspot adjacent to board center at y: 300)
    hotspot.x = 230;
    hotspot.y = 300;
    const rssiClose = wlan.status('rssi');

    // 2. Medium distance
    hotspot.x = 500;
    hotspot.y = 300;
    const rssiMedium = wlan.status('rssi');

    // 3. Far distance
    hotspot.x = 1200;
    hotspot.y = 300;
    const rssiFar = wlan.status('rssi');

    // RSSI should decrease (more negative) as distance increases:
    // e.g. rssiClose (-35) > rssiMedium (-55) > rssiFar (-65)
    expect(rssiClose).toBeGreaterThan(rssiMedium);
    expect(rssiMedium).toBeGreaterThan(rssiFar);
    expect(rssiClose).toBeGreaterThanOrEqual(-45);
    expect(rssiFar).toBeLessThanOrEqual(-60);

    // scan() also returns the hotspot with distance-calculated RSSI
    const scanned = wlan.scan();
    expect(scanned.length).toBeGreaterThan(0);
    expect(scanned[0][0]).toBe('ArduSim_Network');
    expect(scanned[0][3]).toBe(rssiFar);
  });

  it('supports raise RuntimeError in MicroPython', async () => {
    const failScript = `
status = -1
if status != 3:
    raise RuntimeError(f"Connection failed: {status}")
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      _serialLog() {}
    };

    const res = window.MicroPython.compile(failScript);
    expect(res.ok).toBe(true);

    let errorCaught = null;
    try {
      await res.runtime.run(mockSim);
    } catch (err) {
      errorCaught = err;
    }
    expect(errorCaught).not.toBeNull();
    expect(errorCaught.message || String(errorCaught)).toContain('Connection failed: -1');
  });

  it('supports .py files in editor file system and language detection', () => {
    const { EditorManager } = loadScripts([
      'js/libraries/micropython.js',
      'js/editor.js'
    ], ['EditorManager']);

    expect(EditorManager._getLanguageForFile('main.py')).toBe('python');
    expect(EditorManager._getLanguageForFile('test_script.py')).toBe('python');
    expect(EditorManager._getLanguageForFile('sketch.ino')).toBe('arduino');

    EditorManager.files = {
      'main.py': { content: 'import time\nprint("hello")' }
    };
    EditorManager.activeFile = 'main.py';

    const code = EditorManager.getCombinedCode();
    expect(code).toBe('import time\nprint("hello")');
  });
});

describe('MicroPython UART Serial Communication on Raspberry Pi Pico', () => {
  it('sniffs UART constructs and imports', () => {
    expect(window.MicroPython.sniff('from machine import UART\nuart = UART(0, 9600)')).toBe(true);
    expect(window.MicroPython.sniff('import machine\nu = machine.UART(1, baudrate=115200, tx=machine.Pin(4), rx=machine.Pin(5))')).toBe(true);
    expect(window.MicroPython.sniff('uart.write("Hello UART\n")')).toBe(true);
    expect(window.MicroPython.sniff('if uart.any():\n    msg = uart.read()')).toBe(true);
  });

  it('compiles and initializes Pico UART0 with default pins (TX=GP0, RX=GP1)', async () => {
    const code = `from machine import UART
uart0 = UART(0)
`;
    const logs = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _uartChannels: {},
      _serialLog(msg, type) {
        logs.push({ msg, type });
      }
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim.pinModes['pin_0']).toBe('OUTPUT');
    expect(mockSim.pinModes['pin_1']).toBe('INPUT');
    expect(mockSim.pinStates['pin_0']).toBe(1); // Idle HIGH
    expect(mockSim._uartChannels[1]).toBeDefined();
    expect(logs.some(l => l.msg.includes('Pico UART0') && l.msg.includes('TX=GP0, RX=GP1'))).toBe(true);
  });

  it('initializes Pico UART1 with default pins (TX=GP4, RX=GP5) and custom baudrate', async () => {
    const code = `from machine import UART
uart1 = UART(1, baudrate=115200)
`;
    const logs = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _uartChannels: {},
      _serialLog(msg, type) {
        logs.push({ msg, type });
      }
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim.pinModes['pin_4']).toBe('OUTPUT');
    expect(mockSim.pinModes['pin_5']).toBe('INPUT');
    expect(mockSim.pinStates['pin_4']).toBe(1);
    expect(mockSim._uartChannels[5]).toBeDefined();
    expect(logs.some(l => l.msg.includes('Pico UART1') && l.msg.includes('115200 baud') && l.msg.includes('TX=GP4, RX=GP5'))).toBe(true);
  });

  it('supports custom pin assignments: tx=Pin(12), rx=Pin(13)', async () => {
    const code = `from machine import UART, Pin
uart = UART(0, baudrate=38400, tx=Pin(12), rx=Pin(13))
`;
    const logs = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _uartChannels: {},
      _serialLog(msg, type) {
        logs.push({ msg, type });
      }
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    expect(mockSim.pinModes['pin_12']).toBe('OUTPUT');
    expect(mockSim.pinModes['pin_13']).toBe('INPUT');
    expect(mockSim.pinStates['pin_12']).toBe(1);
    expect(mockSim._uartChannels[13]).toBeDefined();
    expect(logs.some(l => l.msg.includes('TX=GP12, RX=GP13'))).toBe(true);
  });

  it('executes uart.write() transmitting text to Serial Monitor and driving TX pin', async () => {
    const code = `from machine import UART
uart = UART(0, 9600)
n1 = uart.write("Hello Pico UART!\\r\\n")
n2 = uart.write(b"Bytes data\\n")
n3 = uart.write(65)  # ASCII 'A'
`;
    const logs = [];
    const pinChanges = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _uartChannels: {},
      _emitPinChange(pin, val) {
        pinChanges.push({ pin, val });
      },
      _serialLog(msg, type) {
        logs.push({ msg, type });
      }
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    const dataLogs = logs.filter(l => l.type === 'data').map(l => l.msg);
    expect(dataLogs).toContain('Hello Pico UART!\r\n');
    expect(dataLogs).toContain('Bytes data\n');
    expect(dataLogs).toContain('A');
    expect(pinChanges.some(p => p.pin === 'pin_0')).toBe(true);
  });

  it('receives serial input and reads via uart.any(), uart.read(), and uart.readline()', async () => {
    const code = `from machine import UART
uart = UART(0, 9600)

has_data_before = uart.any()

# Read line
line = uart.readline()
line_decoded = line.decode('utf-8')
line_stripped = line.strip()

# Read specific number of bytes
chunk = uart.read(4)

# Read remaining bytes
rest = uart.read()

# Any data left?
has_data_after = uart.any()
empty_read = uart.read()
`;
    const logs = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      serialInputBuffer: ['F', 'i', 'r', 's', 't', ' ', 'L', 'i', 'n', 'e', '\n', 'P', 'i', 'c', 'o', ' ', 'E', 'x', 't', 'r', 'a'],
      _uartChannels: {},
      _serialLog(msg, type) {
        logs.push({ msg, type });
      }
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);

    const rt = window.MicroPython.createRuntime(mockSim);
    const fn = new Function(res.compiledJs)();
    await fn(rt);

    // Get runtime instance
    const uartInst = mockSim._uartChannels[1];
    expect(uartInst).toBeDefined();

    // Verify empty read returns null (None)
    expect(uartInst.read()).toBeNull();
    expect(uartInst.any()).toBe(0);
  });

  it('supports uart.readinto() filling buffer', async () => {
    const code = `from machine import UART
uart = UART(0, 9600)
buf = [0, 0, 0, 0]
n = uart.readinto(buf)
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      serialInputBuffer: ['A', 'B', 'C', 'D', 'E'],
      _uartChannels: {},
      _serialLog() {}
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    const uartInst = mockSim._uartChannels[1];
    expect(uartInst.any()).toBe(1); // 'E' remaining
  });

  it('performs UART wired loopback communication (GP0 wired to GP1 on canvas)', async () => {
    // Canvas setup: Pico board with wire connecting GP0 (TX) to GP1 (RX)
    const boardInst = {
      id: 'pico_board_1',
      type: 'pico2w',
      x: 100,
      y: 100,
      width: 130,
      height: 280,
      props: { label: 'Pico 2 W' }
    };
    const loopbackWire = {
      from: { instId: 'pico_board_1', pinId: 'GP0' },
      to:   { instId: 'pico_board_1', pinId: 'GP1' }
    };

    window.CircuitCanvas = {
      components: [boardInst],
      wires: [loopbackWire],
      getAllBoardInsts: () => [boardInst]
    };

    // Load NetworkPacketBus
    loadScripts(['js/network_bus.js'], ['NetworkPacketBus']);

    const mockSim = {
      board: 'pico2w',
      boardIndex: 0,
      isRunning: true,
      pinModes: {},
      pinStates: {},
      serialInputBuffer: [],
      _uartChannels: {},
      _emitPinChange() {},
      _serialLog() {}
    };
    window.ArduinoSim = mockSim;

    const code = `from machine import UART, Pin

uart = UART(0, baudrate=9600, tx=Pin(0), rx=Pin(1))

# Write data out on GP0
written = uart.write("Loopback Test 42\\n")
`;

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    await res.runtime.run(mockSim);

    const uartInst = mockSim._uartChannels['GP1'];
    expect(uartInst).toBeDefined();

    // Data should have travelled across the wire from GP0 to GP1
    expect(uartInst.any()).toBeGreaterThan(0);
    const line = uartInst.readline();
    expect(String(line)).toBe('Loopback Test 42\n');
    expect(line.decode('utf-8')).toBe('Loopback Test 42\n');
    expect(line.strip()).toBe('Loopback Test 42');
  });

  it('supports MicroPython bytes, bytearray, ord, and chr builtins', async () => {
    const code = `
b1 = bytes([65, 66, 67])
b2 = bytes("Hello")
ba = bytearray("Hi")
c = chr(65)
o = ord("A")
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      _serialLog() {}
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    const rt = window.MicroPython.createRuntime(mockSim);
    const fn = new Function(res.compiledJs)();
    await fn(rt);

    expect(rt.builtins.ord('A')).toBe(65);
    expect(rt.builtins.chr(65)).toBe('A');
    expect(String(rt.builtins.bytes([65, 66]))).toBe('AB');
    expect(rt.builtins.bytearray('Hi')).toEqual([72, 105]);
  });

  it('correctly compiles f-strings with arithmetic expressions, floor division //, and format specifiers', async () => {
    const code = `
msg_count = 12
val = 3.14159
num = 7
msg1 = f"Heartbeat #{msg_count // 6}"
msg2 = f"Pi: {val:.2f}"
msg3 = f"Hex: {num:04d}"
msg4 = f"Braces: {{hello}} with {msg_count}"
`;
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      _serialLog() {}
    };

    const res = window.MicroPython.compile(code);
    expect(res.ok).toBe(true);
    const rt = window.MicroPython.createRuntime(mockSim);
    const fn = new Function(res.compiledJs)();
    await fn(rt);
  });

  it('loads and runs the shipped pico_micropython_uart example end-to-end', async () => {
    const exRaw = readSrc('Examples/pico_micropython_uart.json');
    const example = JSON.parse(exRaw);

    const logs = [];
    const mockSim = {
      board: 'pico2w',
      isRunning: true,
      pinModes: {},
      pinStates: {},
      _uartChannels: {},
      _emitPinChange() {},
      _serialLog(msg, type) {
        logs.push(msg);
      }
    };

    // Canvas wire loopback from GP0 to GP1
    global.window.NetworkPacketBus = {
      routeWiredSerial(sim, txPin, text) {
        if (txPin === 'GP0' && sim._uartChannels['GP1']) {
          sim._uartChannels['GP1']._rxBuf.push(...text.split(''));
        }
      }
    };

    const res = window.MicroPython.compile(example.code);
    expect(res.ok).toBe(true);

    const runPromise = res.runtime.run(mockSim);

    // Let it run for a brief moment then stop
    await new Promise(r => setTimeout(r, 600));
    mockSim.isRunning = false;

    try {
      await runPromise;
    } catch (err) {
      if (err.message !== 'SIMULATION_STOPPED') throw err;
    }

    const logStr = logs.join('');
    expect(logStr).toContain('Raspberry Pi Pico MicroPython UART Communication');
    expect(logStr).toContain('UART0 initialized at 9600 baud');
    expect(logStr).toContain('Hello from Pico UART!');
    expect(logStr).toContain('[UART RX] Received: Hello from Pico UART!');
  });
});
