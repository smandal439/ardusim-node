/**
 * test/transpiler.test.js — Unit tests for the Arduino C++ → JS transpiler
 * Run: npx vitest run test/transpiler.test.js
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

/* ── Minimal browser-like globals for the transpiler ── */
global.window = {
  ArduinoLibs: {},
  CppTypes: {
    getTypePattern() {
      return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
    },
    getFullTypeRegex() {
      const pat = this.getTypePattern();
      return new RegExp(`(?:const\\s+)?(?:unsigned\\s+)?(?:${pat})\\s*\\*?\\s*`, 'g');
    },
  },
  ArduinoComponents: { COMPONENT_DEFS: {} },
  CircuitCanvas: null,
};

/* ── Load the transpiler source ── */
import fs from 'node:fs';
import path from 'node:path';

const srcPath = path.resolve(__dirname, '..', 'js', 'simulator.js');
const src = fs.readFileSync(srcPath, 'utf8');

// Extract the ArduinoSimulator class by evaluating it in the global scope
// We need to evaluate the class definition so it's available for testing
eval(src);

// Load core library plugins the transpiler relies on (Serial, Wire, etc.)
const libsDir = path.resolve(__dirname, '..', 'js', 'libraries');
for (const libFile of [
  'serial.js', 'wire.js', 'mfrc522.js', 'softwareserial.js',
  'dfplayer.js', 'irremote.js',
]) {
  const libPath = path.join(libsDir, libFile);
  if (fs.existsSync(libPath)) eval(fs.readFileSync(libPath, 'utf8'));
}

const sim = new window.ArduinoSimulator();

beforeEach(() => {
  window.CircuitCanvas = null;
});

describe('transpile() — basic transformations', () => {
  it('removes #include directives', () => {
    const result = sim.transpile('#include <Wire.h>\nvoid setup() {}');
    expect(result).not.toContain('#include');
    expect(result).toContain('async function setup');
  });

  it('removes #define and substitutes values', () => {
    const result = sim.transpile('#define LED 13\nvoid loop() { int x = LED; }');
    // Active #define directives are removed (kept only as // or /* */ comments)
    expect(result).not.toMatch(/^\s*#define\s/m);
    expect(result).toContain('13');
    expect(result).toContain('let x = 13');
  });

  it('converts void function declarations to async', () => {
    const result = sim.transpile('void setup() { }');
    expect(result).toContain('async function setup()');
  });

  it('keeps pure int helper functions synchronous (no unnecessary async)', () => {
    const result = sim.transpile('int add(int a, int b) { return a + b; }');
    expect(result).toContain('function add(a, b)');
    expect(result).not.toContain('async function add');
  });

  it('keeps functions async when they call delay()', () => {
    const result = sim.transpile('void blink() { delay(100); } void helper() { blink(); }');
    expect(result).toContain('async function blink()');
    expect(result).toContain('async function helper()');
    expect(result).toContain('await blink()');
  });

  it('strips type annotations from variable declarations', () => {
    const result = sim.transpile('void loop() { int x = 5; float y = 3.14; }');
    expect(result).toContain('let x = 5');
    expect(result).toContain('let y = 3.14');
  });

  it('handles unsigned int declarations', () => {
    const result = sim.transpile('void loop() { unsigned int val = 100; }');
    expect(result).toContain('let val = 100');
  });
});

describe('transpile() — Arduino-specific patterns', () => {
  it('converts Servo declarations to new Servo()', () => {
    const result = sim.transpile('#include <Servo.h>\nServo myServo;\nvoid setup() {}');
    expect(result).toContain('new Servo()');
  });

  it('converts Servo with arguments', () => {
    const result = sim.transpile('LiquidCrystal lcd(12, 11, 5, 4, 3, 2);\nvoid setup() {}');
    expect(result).toContain('new LiquidCrystal(12, 11, 5, 4, 3, 2)');
  });

  it('converts Wire.begin() to _a.wireBegin()', () => {
    // Wire plugin only activates when <Wire.h> is included
    const result = sim.transpile('#include <Wire.h>\nvoid setup() { Wire.begin(); }');
    expect(result).toContain('wireBegin');
  });

  it('converts Serial.begin() to _a.serialBegin()', () => {
    const result = sim.transpile('void setup() { Serial.begin(9600); }');
    expect(result).toContain('serialBegin');
  });

  it('converts pinMode to _a.pinMode()', () => {
    const result = sim.transpile('void setup() { pinMode(13, OUTPUT); }');
    expect(result).toContain('pinMode');
  });

  it('converts digitalWrite to _a.digitalWrite()', () => {
    const result = sim.transpile('void loop() { digitalWrite(13, HIGH); }');
    expect(result).toContain('digitalWrite');
  });

  it('converts digitalRead to _a.digitalRead()', () => {
    const result = sim.transpile('void loop() { int val = digitalRead(13); }');
    expect(result).toContain('digitalRead');
  });

  it('converts analogRead to _a.analogRead()', () => {
    const result = sim.transpile('void loop() { int val = analogRead(A0); }');
    expect(result).toContain('analogRead');
  });

  it('converts delay() to _a.delay()', () => {
    const result = sim.transpile('void loop() { delay(1000); }');
    expect(result).toContain('_a.delay');
  });

  it('converts Serial.println() to _a.serialPrintln()', () => {
    const result = sim.transpile('void loop() { Serial.println("hello"); }');
    expect(result).toContain('serialPrintln');
  });

  it('converts math functions to Math.*', () => {
    const result = sim.transpile('void loop() { float x = sqrt(4.0); float y = abs(-1); }');
    expect(result).toContain('Math.sqrt');
    expect(result).toContain('Math.abs');
  });
});

describe('transpile() — library plugins', () => {
  it('transpiles the MQTT LED control example client ID correctly', () => {
    const examplePath = path.resolve(__dirname, '..', 'Examples', 'mqtt_led_control.json');
    const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    const result = sim.transpile(example.files['sketch.ino']);

    expect(example.files['sketch.ino']).toContain('mqtt_server = "broker.emqx.io"');
    expect(example.files['sketch.ino']).toContain('mqtt_port = 1883');
    expect(result).toContain('client.connect(clientId)');
    expect(result).toContain('_toChar(payload[i])');
    expect(result).not.toContain('c0_str');
    expect(() => new Function(result)).not.toThrow();
  });

  it('handles (char) casts on both string elements (payload[i]) and numeric byte codes', async () => {
    const examplePath = path.resolve(__dirname, '..', 'Examples', 'mqtt_led_control.json');
    const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    const transpiled = sim.transpile(example.files['sketch.ino']);

    const ctx = sim.buildContext();
    expect(ctx._toChar(65)).toBe('A');
    expect(ctx._toChar(247)).toBe(String.fromCharCode(247));
    expect(ctx._toChar('o')).toBe('o');
    expect(ctx._toChar('1')).toBe('1');

    // Execute the transpiled callback and verify digitalWrite toggles GPIO 2 on "on"/"off"
    const writes = [];
    ctx._a.digitalWrite = (pin, val) => writes.push({ pin, val });
    const keys = Object.keys(ctx);
    const fn = new Function(...keys, `${transpiled}\nreturn { callback };`);
    const { callback } = fn(...keys.map(k => ctx[k]));

    await callback('emqx/esp32/led', 'on', 2);
    await callback('emqx/esp32/led', 'off', 3);
    expect(writes).toEqual([
      { pin: 2, val: 1 },
      { pin: 2, val: 0 },
    ]);
  });

  it('logs the actual session-namespaced subscribed topic for MQTTX', () => {
    const originalWindowValues = {
      mqtt: window.mqtt,
      WebSocket: window.WebSocket,
      location: window.location,
    };
    const logs = [];
    const origLog = sim._serialLog;
    sim._serialLog = (msg) => logs.push(msg);

    vi.useFakeTimers();
    try {
      window.WebSocket = function WebSocket() {};
      window.location = { protocol: 'http:' };

      const handlers = {};
      const subscribed = [];
      const connection = {
        on(event, handler) {
          handlers[event] = handler;
          return this;
        },
        subscribe(topic) {
          subscribed.push(topic);
        },
        end() {},
      };
      const mqtt = vi.fn();
      mqtt.connect = vi.fn(() => connection);
      window.mqtt = mqtt;

      sim.sessionId = 'abc123session';
      const client = sim.buildContext().PubSubClient();
      client.setServer('broker.emqx.io', 1883);
      client.connect('ESP32Client-1');
      client.subscribe('emqx/esp32/led');
      handlers.connect();

      expect(subscribed).toEqual(['emqx/esp32/led/abc123session']);
      const allLogs = logs.join('');
      expect(allLogs).toContain('emqx/esp32/led/abc123session');
      expect(allLogs).not.toContain('ardusim/temp');

      client.disconnect();
      sim._mqttOpen = [];

      // Also verify when live broker connects before subscribe() is called
      logs.length = 0;
      subscribed.length = 0;
      const client2 = sim.buildContext().PubSubClient();
      client2.setServer('broker.emqx.io', 1883);
      client2.connect('ESP32Client-2');
      handlers.connect();
      client2.subscribe('emqx/esp32/led');

      expect(subscribed).toEqual(['emqx/esp32/led/abc123session']);
      const logs2 = logs.join('');
      expect(logs2).toContain('/abc123session');
      expect(logs2).toContain('emqx/esp32/led/abc123session');
      expect(logs2).not.toContain('ardusim/temp');

      client2.disconnect();
      sim._mqttOpen = [];
      vi.clearAllTimers();
    } finally {
      vi.useRealTimers();
      sim._serialLog = origLog;
      for (const [key, value] of Object.entries(originalWindowValues)) {
        if (value === undefined) delete window[key];
        else window[key] = value;
      }
    }
  });

  it('uses the correct WebSocket endpoint for EMQX without changing HiveMQ endpoints', () => {
    const originalWindowValues = {
      mqtt: window.mqtt,
      WebSocket: window.WebSocket,
      location: window.location,
    };
    const cases = [
      ['broker.emqx.io', 1883, 'http:', 'ws://broker.emqx.io:8083/mqtt'],
      ['broker.emqx.io', 1883, 'https:', 'wss://broker.emqx.io:8084/mqtt'],
      ['broker.hivemq.com', 1883, 'http:', 'ws://broker.hivemq.com:8000/mqtt'],
      ['broker.hivemq.com', 1883, 'https:', 'wss://broker.hivemq.com:8884/mqtt'],
    ];

    vi.useFakeTimers();
    try {
      window.WebSocket = function WebSocket() {};
      window.location = { protocol: '' };

      for (const [host, port, protocol, expectedUrl] of cases) {
        const handlers = {};
        const connection = {
          on(event, handler) {
            handlers[event] = handler;
            return this;
          },
          end() {},
        };
        const connect = vi.fn(() => connection);
        const mqtt = vi.fn();
        mqtt.connect = connect;
        window.mqtt = mqtt;
        window.location.protocol = protocol;

        const client = sim.buildContext().PubSubClient();
        client.setServer(host, port);
        client.connect('test-client');
        handlers.connect();

        expect(connect).toHaveBeenCalledWith(expectedUrl, expect.any(Object));
        client.disconnect();
        sim._mqttOpen = [];
      }

      vi.clearAllTimers();
    } finally {
      vi.useRealTimers();
      for (const [key, value] of Object.entries(originalWindowValues)) {
        if (value === undefined) delete window[key];
        else window[key] = value;
      }
    }
  });

  it('produces valid JavaScript for the RFID inventory tracker example', () => {
    const examplePath = path.resolve(__dirname, '..', 'Examples', 'rfid_inventory_tracker.json');
    const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    const code = example.code || (example.files && Object.values(example.files)[0]) || '';
    const result = sim.transpile(code);

    expect(() => new Function(result)).not.toThrow();
    expect(result).toContain('_a.rfidInit(mfrc522)');
    expect(result).toContain('_a.rfidIsNewCard(mfrc522)');
  });

  it('reads a nearby simulated RFID card once until it leaves the reader range', () => {
    const readerComponent = {
      id: 'reader',
      type: 'rc522',
      x: 0,
      y: 0,
      width: 60,
      height: 80,
      props: { tagPresent: false },
      runtimeState: {},
    };
    const cardComponent = {
      id: 'card',
      type: 'rfid_card',
      x: 70,
      y: 10,
      width: 96,
      height: 62,
      props: { uid: 'A1:B2:C3:D4' },
      runtimeState: {},
    };
    window.CircuitCanvas = { components: [readerComponent, cardComponent] };
    const api = window.ArduinoLibs.MFRC522.runtime({ _serialLog() {} });
    const instance = api.rfidNewV2(api.rfidDriverSPI(api.rfidDriverPin(10)));
    api.rfidInit(instance);

    expect(api.rfidIsNewCard(instance)).toBe(true);
    expect(api.rfidReadCard(instance)).toBe(true);
    expect(api.rfidUidBytes(instance)).toEqual([0xA1, 0xB2, 0xC3, 0xD4]);
    expect(api.rfidIsNewCard(instance)).toBe(false);

    cardComponent.x = 300;
    expect(api.rfidIsNewCard(instance)).toBe(false);
    cardComponent.x = 70;
    expect(api.rfidIsNewCard(instance)).toBe(true);
  });

  it('prints live MPU6050 axis values from the accelerometer example', async () => {
    const examplePath = path.resolve(__dirname, '..', 'Examples', 'mpu6050_accelerometer.json');
    const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    const sensor = example.circuit.components.find(component => component.type === 'mpu6050');
    window.CircuitCanvas = { components: [sensor] };
    const logs = [];
    sim.onSerial = text => logs.push(text);

    const compiled = await sim.compile(example.files['sketch.ino']);
    expect(compiled.ok).toBe(true);
    const sketch = sim._compiledFn(...sim._compiledCtx.vals);
    await sketch.setup();
    await sketch.loop();

    expect(logs.join('')).toContain('X: 20  Y: 0  Z: 1020');
  });

  it('starts the IR Remote MP3 Player example and plays a track on remote input', async () => {
    const examplePath = path.resolve(__dirname, '..', 'Examples', 'ir_dfplayer_remote.json');
    const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
    const code = example.code || (example.files && Object.values(example.files)[0]) || '';
    const result = sim.transpile(code);

    expect(() => new Function(result)).not.toThrow();
    expect(result).toContain('_a.softSerialBegin(dfSerial, 9600)');
    expect(result).toContain('_a.dfplayerBegin(dfPlayer, dfSerial)');
    expect(result).not.toContain('_a.dfplayerBegin(dfSerial, 9600)');
    expect(result).toContain('_a.irrecvNew(IR_PIN)');

    const receiver = { type: 'ir_receiver', runtimeState: {} };
    window.CircuitCanvas = { components: [receiver] };
    const logs = [];
    const events = [];
    sim.onSerial = text => logs.push(text);
    sim.onEvent = (type, data) => events.push({ type, data });

    const compiled = await sim.compile(code);
    expect(compiled.ok).toBe(true);
    const sketch = sim._compiledFn(...sim._compiledCtx.vals);
    await sketch.setup();
    expect(logs.join('')).toContain('Ready! Press a button');

    receiver.runtimeState = { decoding: true, code: 0x43 };
    await sketch.loop();
    expect(events).toContainEqual({ type: 'dfplayer', data: { cmd: 0x03, param: 1 } });
  });

  it('registers and transpiles BME280 plugin', () => {
    window.ArduinoLibs['BME280'] = {
      classes: ['SimpleBME280'],
      includes: ['<SimpleBME280.h>'],
      transpile: [
        [/\b(\w+)\.begin\s*\(\s*\)\s*;/g, (m, v) => {
          if (/^(bme|sensor|bmp|SimpleBME280)/i.test(v)) return '_a.bme280Begin(' + v + ');';
          return m;
        }],
      ],
      constructor: function() {
        return { __class: 'SimpleBME280', begin() {} };
      },
      runtime: function() { return {}; },
    };
    // Plugin only activates when its #include header is present
    const result = sim.transpile('#include <SimpleBME280.h>\nSimpleBME280 bme;\nvoid setup() { bme.begin(); }');
    expect(result).toContain('new SimpleBME280');
    expect(result).toContain('bme280Begin');
  });
});

describe('transpile() — edge cases', () => {
  it('handles empty code', () => {
    expect(sim.transpile('')).toBe('');
    expect(sim.transpile(null)).toBe('');
    expect(sim.transpile(undefined)).toBe('');
  });

  it('handles code with no functions', () => {
    const result = sim.transpile('int x = 5;');
    expect(result).toContain('let x = 5');
  });

  it('handles struct declarations', () => {
    const result = sim.transpile('struct Point { int x; int y; };\nPoint p;');
    expect(result).toContain('var p');
  });

  it('handles array declarations', () => {
    const result = sim.transpile('int arr[10];');
    expect(result).toContain('new Array(10).fill(0)');
  });

  it('handles const arrays with initializers', () => {
    const result = sim.transpile('int arr[] = {1, 2, 3};');
    expect(result).toContain('[1, 2, 3]');
  });

  it('strips C-style casts', () => {
    const result = sim.transpile('void loop() { int x = (int)3.14; }');
    expect(result).not.toContain('(int)');
  });

  it('handles pointer types', () => {
    const result = sim.transpile('void loop() { char *ptr; }');
    expect(result).toContain('let ptr');
    expect(result).not.toContain('char *ptr');
  });
});

describe('transpile() — integer division (_idiv)', () => {
  it('does not wrap float-literal division with _idiv', () => {
    const result = sim.transpile('void loop() { float voltage = raw * (3.3 / 1023.0); }');
    expect(result).not.toContain('_idiv');
    expect(result).toContain('raw * (3.3 / 1023.0)');
  });

  it('wraps int-typed variable division with _idiv', () => {
    const result = sim.transpile('void loop() { int raw = analogRead(26); int half = raw / 2; }');
    expect(result).toContain('_idiv(raw, 2)');
  });

  it('does not wrap mixed int/float-literal division with _idiv', () => {
    const result = sim.transpile('void loop() { int raw = analogRead(26); float v = (raw / 1023.0); }');
    expect(result).not.toContain('_idiv');
    expect(result).toContain('raw / 1023.0');
  });
});

describe('C string helpers, nullptr, and Serial.printf', () => {
  it('supports strlen(), nullptr default args, snprintf() char[] stringification, and Serial.printf %%', async () => {
    const localSim = new window.ArduinoSimulator();
    const logs = [];
    localSim._serialLog = (m) => logs.push(String(m));
    const res = await localSim.compile(`
      void report(const char* msg = nullptr) {
        if (msg && strlen(msg) > 0) {
          Serial.printf("MSG:%s(%d%%)\\n", msg, 90);
        } else {
          Serial.println("NONE");
        }
      }
      void setup() {
        Serial.begin(115200);
        report();
        report("OK");
        char errBuf[16];
        snprintf(errBuf, sizeof(errBuf), "ERR %d", 404);
        Serial.println(strlen(errBuf));
        report(errBuf);
      }
      void loop() {}
    `);
    expect(res.ok).toBe(true);
    const { vals, fn } = localSim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();
    const out = logs.join('');
    expect(out).toContain('NONE\n');
    expect(out).toContain('MSG:OK(90%)\n');
    expect(out).toContain('7\n');
    expect(out).toContain('MSG:ERR 404(90%)\n');
  });
});

describe('Tier 1 robustness: suffixes, _idiv float promotion, refs, sync ISRs, edge scheduler', () => {
  it('strips C/C++ integer and float literal suffixes without touching strings', () => {
    const result = sim.transpile('void loop() { unsigned long m = 4294967295UL; int h = 0xFFU; float f = 1.5f; Serial.println("100UL"); }');
    expect(result).toContain('4294967295');
    expect(result).not.toContain('4294967295UL');
    expect(result).toContain('0xFF');
    expect(result).not.toContain('0xFFU');
    expect(result).toContain('1.5');
    expect(result).not.toContain('1.5f');
    expect(result).toContain('"100UL"');
  });

  it('does not wrap mixed int/float-variable division with _idiv', () => {
    const result = sim.transpile('void loop() { unsigned long timeDiff = 5000; float period = 20000.0; float phase = (timeDiff / period) * 360.0; }');
    expect(result).not.toContain('_idiv');
    expect(result).toContain('(timeDiff / period)');
  });

  it('does not wrap float/float variable division with _idiv even when an int exists', () => {
    const result = sim.transpile('void loop() { int count = 1; float a = 5.0; float b = 2.0; float c = (a / b); }');
    expect(result).not.toContain('_idiv');
    expect(result).toContain('(a / b)');
  });

  it('still wraps parenthesized int/int variable division with _idiv', () => {
    const result = sim.transpile('void loop() { int a = 7; int b = 2; float c = (a / b); }');
    expect(result).toContain('_idiv(a, b)');
  });

  it('supports scalar pass-by-reference parameters mutating caller globals', async () => {
    const localSim = new window.ArduinoSimulator();
    const logs = [];
    localSim._serialLog = (m) => logs.push(String(m));
    const res = await localSim.compile(`
      volatile bool flag = false;
      volatile unsigned long val = 10;
      void resetPair(volatile bool &f, volatile unsigned long &v) {
        if (f) {
          v = v + 5;
          f = false;
        }
      }
      void setup() {
        Serial.begin(115200);
        flag = true;
        resetPair(flag, val);
        Serial.println(flag ? "T" : "F");
        Serial.println(val);
      }
      void loop() {}
    `);
    expect(res.ok).toBe(true);
    const { vals, fn } = localSim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();
    expect(logs.join('')).toContain('F\n15\n');
  });

  it('queues interrupts during noInterrupts() and flushes them on interrupts()', () => {
    const localSim = new window.ArduinoSimulator();
    localSim._activePlugins = {};
    const api = localSim.buildContext()._a;
    const events = [];
    localSim._interrupts[19] = {
      mode: 'RISING',
      fn: () => events.push(api.micros()),
    };
    localSim._prevPinValues['pin_19'] = 0;

    api.noInterrupts();
    localSim._emitPinChange('pin_19', 1, 20.0);
    expect(events).toEqual([]);

    api.interrupts();
    expect(events).toEqual([20000]);
  });

  it('runs the unmodified 3-phase detection sketch at 50 Hz via analytic edge scheduling', async () => {
    const localSim = new window.ArduinoSimulator();
    localSim.board = 'esp32_devkit_v1';
    localSim.isRunning = true;
    const logs = [];
    localSim._serialLog = (m) => logs.push(String(m));

    const makeFg = (id, ch2Phase) => ({
      id,
      type: 'func_gen',
      props: {
        powered: 1,
        ch1_en: 1, ch1_wave: 'square', ch1_freq: 50, ch1_amp: 3.3, ch1_offset: 1.65, ch1_phase: 0, ch1_duty: 50, ch1_mod: 'none',
        ch2_en: 1, ch2_wave: 'square', ch2_freq: 50, ch2_amp: 3.3, ch2_offset: 1.65, ch2_phase: ch2Phase, ch2_duty: 50, ch2_mod: 'none',
        ch_sync: 'phase_sync', load_imp: 'highz',
      },
      runtimeState: {},
    });

    const board = { id: 'esp32_1', type: 'esp32_devkit_v1', props: {}, runtimeState: {} };
    const fg1 = makeFg('fg1', 120); // CH2 leads CH1 by 120° -> -120.0°
    const fg2 = makeFg('fg2', 240); // CH2 lags CH1 by 120°  -> +120.0°
    const fg3 = makeFg('fg3', 270); // CH2 lags CH1 by 90°   -> +90.0°

    const makeNet = (bPin, fg, fgPin) => ({
      pins: new Map([
        [`${board.id}:${bPin}`, { instId: board.id, pinId: bPin }],
        [`${fg.id}:${fgPin}`, { instId: fg.id, pinId: fgPin }],
      ]),
    });

    const pinToNet = new Map([
      [`${board.id}:D19`, makeNet('D19', fg1, 'ch1_out')],
      [`${board.id}:D17`, makeNet('D17', fg1, 'ch2_out')],
      [`${board.id}:D18`, makeNet('D18', fg2, 'ch1_out')],
      [`${board.id}:D5`,  makeNet('D5',  fg2, 'ch2_out')],
      [`${board.id}:D4`,  makeNet('D4',  fg3, 'ch1_out')],
      [`${board.id}:D2`,  makeNet('D2',  fg3, 'ch2_out')],
    ]);

    const prevCanvas = global.window.CircuitCanvas;
    global.window.CircuitCanvas = {
      components: [board, fg1, fg2, fg3],
      engine: { pinToNet },
      _getSimForInst: (inst) => (inst === board ? localSim : null),
      _pinToNumber: (pinId) => Number(String(pinId).replace(/^D/, '')),
    };

    try {
      const res = await localSim.compile(`
        volatile unsigned long timePulse17 = 0;
        volatile unsigned long timePulse19 = 0;
        volatile bool pulse17Detected = false;
        volatile bool pulse19Detected = false;
        volatile unsigned long lastPulseTime19_1 = 0;
        volatile float frequency1 = 0;

        volatile unsigned long timePulse18 = 0;
        volatile unsigned long timePulse5 = 0;
        volatile bool pulse18Detected = false;
        volatile bool pulse5Detected = false;
        volatile unsigned long lastPulseTime18 = 0;
        volatile float frequency2 = 0;

        volatile unsigned long timePulse4 = 0;
        volatile unsigned long timePulse2 = 0;
        volatile bool pulse4Detected = false;
        volatile bool pulse2Detected = false;
        volatile unsigned long lastPulseTime4 = 0;
        volatile float frequency3 = 0;

        const int pin17 = 17;
        const int pin19 = 19;
        const int pin18 = 18;
        const int pin5 = 5;
        const int pin4 = 4;
        const int pin2 = 2;

        void setup() {
          Serial.begin(115200);
          pinMode(pin17, INPUT);
          pinMode(pin19, INPUT);
          pinMode(pin18, INPUT);
          pinMode(pin5, INPUT);
          pinMode(pin4, INPUT);
          pinMode(pin2, INPUT);
          attachInterrupt(digitalPinToInterrupt(pin17), pulse17ISR, RISING);
          attachInterrupt(digitalPinToInterrupt(pin19), pulse19ISR, RISING);
          attachInterrupt(digitalPinToInterrupt(pin18), pulse18ISR, RISING);
          attachInterrupt(digitalPinToInterrupt(pin5), pulse5ISR, RISING);
          attachInterrupt(digitalPinToInterrupt(pin4), pulse4ISR, RISING);
          attachInterrupt(digitalPinToInterrupt(pin2), pulse2ISR, RISING);
        }

        void loop() {
          processSignalPair(17, 19, timePulse17, timePulse19, pulse17Detected, pulse19Detected, frequency1, "Set1: Pin17 vs Pin19");
          processSignalPair(5, 18, timePulse5, timePulse18, pulse5Detected, pulse18Detected, frequency2, "Set2: Pin5 vs Pin18");
          processSignalPair(2, 4, timePulse2, timePulse4, pulse2Detected, pulse4Detected, frequency3, "Set3: Pin2 vs Pin4");
          delay(10);
        }

        void processSignalPair(int signalPin, int referencePin,
                              volatile unsigned long &timeSignal, volatile unsigned long &timeReference,
                              volatile bool &detectedSignal, volatile bool &detectedReference,
                              volatile float &frequency, const char* label) {
          if (detectedSignal && detectedReference) {
            noInterrupts();
            unsigned long tSignal = timeSignal;
            unsigned long tReference = timeReference;
            float freq = frequency;
            interrupts();
            float phaseDegrees = calculatePhaseDifference(tSignal, tReference, freq, signalPin, referencePin);
            Serial.print(label);
            Serial.print(" | Phase: ");
            Serial.print(phaseDegrees, 1);
            Serial.print("° | Freq: ");
            Serial.print(freq, 1);
            Serial.println(" Hz");
            noInterrupts();
            detectedSignal = false;
            detectedReference = false;
            interrupts();
          }
        }

        float calculatePhaseDifference(unsigned long tSignal, unsigned long tReference, float freq, int signalPin, int referencePin) {
          float phaseDegrees = 0.0;
          if (freq > 0) {
            float period = 1000000.0 / freq;
            if (tSignal >= tReference) {
              unsigned long timeDiff = tSignal - tReference;
              phaseDegrees = (timeDiff / period) * 360.0;
            } else {
              unsigned long timeDiff = tReference - tSignal;
              phaseDegrees = -(timeDiff / period) * 360.0;
            }
            while (phaseDegrees > 180.0) phaseDegrees -= 360.0;
            while (phaseDegrees <= -180.0) phaseDegrees += 360.0;
          }
          return phaseDegrees;
        }

        void pulse17ISR() { timePulse17 = micros(); pulse17Detected = true; }
        void pulse19ISR() {
          unsigned long currentTime = micros();
          timePulse19 = currentTime;
          pulse19Detected = true;
          if (lastPulseTime19_1 > 0) {
            unsigned long period = calculatePeriod(lastPulseTime19_1, currentTime);
            if (period > 0 && period < 1000000) frequency1 = 1000000.0 / period;
          }
          lastPulseTime19_1 = currentTime;
        }
        void pulse18ISR() {
          unsigned long currentTime = micros();
          timePulse18 = currentTime;
          pulse18Detected = true;
          if (lastPulseTime18 > 0) {
            unsigned long period = calculatePeriod(lastPulseTime18, currentTime);
            if (period > 0 && period < 1000000) frequency2 = 1000000.0 / period;
          }
          lastPulseTime18 = currentTime;
        }
        void pulse5ISR() { timePulse5 = micros(); pulse5Detected = true; }
        void pulse4ISR() {
          unsigned long currentTime = micros();
          timePulse4 = currentTime;
          pulse4Detected = true;
          if (lastPulseTime4 > 0) {
            unsigned long period = calculatePeriod(lastPulseTime4, currentTime);
            if (period > 0 && period < 1000000) frequency3 = 1000000.0 / period;
          }
          lastPulseTime4 = currentTime;
        }
        void pulse2ISR() { timePulse2 = micros(); pulse2Detected = true; }
        unsigned long calculatePeriod(unsigned long previousTime, unsigned long currentTime) {
          if (currentTime >= previousTime) return currentTime - previousTime;
          return (4294967295UL - previousTime) + currentTime + 1;
        }
      `);
      expect(res.ok).toBe(true);
      const { vals, fn } = localSim._compiledCtx;
      const sketch = fn(...vals);
      localSim._delayPromise = async () => {};
      await sketch.setup();
      // Step through several 10ms loop iterations (~80ms = 4 cycles of 50Hz)
      for (let i = 0; i < 8; i++) await sketch.loop();
      const out = logs.join('');
      expect(out).toContain('Set1: Pin17 vs Pin19 | Phase: -120.0° | Freq: 50.0 Hz');
      expect(out).toContain('Set2: Pin5 vs Pin18 | Phase: 120.0° | Freq: 50.0 Hz');
      expect(out).toContain('Set3: Pin2 vs Pin4 | Phase: 90.0° | Freq: 50.0 Hz');
    } finally {
      global.window.CircuitCanvas = prevCanvas;
    }
  });
});
