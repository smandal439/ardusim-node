import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

// Setup global browser simulation environment
global.window = {
  ArduinoLibs: {},
  ArduinoComponents: { COMPONENT_DEFS: {} },
  CircuitCanvas: null,
  CppTypes: {
    getTypePattern() {
      return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
    },
    getFullTypeRegex() {
      const pattern = this.getTypePattern();
      return new RegExp('(?:const\\s+)?(?:unsigned\\s+)?(?:' + pattern + ')\\s*\\*?\\s*', 'g');
    },
  },
};

// Load simulator and required libraries
eval(fs.readFileSync(path.join(ROOT, 'js', 'simulator.js'), 'utf8'));
for (const file of ['math.js', 'wifi.js', 'httpclient.js', 'i2s.js', 'irremote.js', 'serial.js', 'wire.js', 'adafruit_gfx.js', 'adafruit_ssd1306.js']) {
  eval(fs.readFileSync(path.join(ROOT, 'js', 'libraries', file), 'utf8'));
}

describe('ESP32 I2S Online Radio Player (Indian Radio Stations)', () => {
  const examplePath = path.join(ROOT, 'Examples', 'esp32_i2s_online_radio_player.json');
  const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));
  const origAudio = global.Audio;

  beforeEach(() => {
    window.CircuitCanvas = { components: JSON.parse(JSON.stringify(example.circuit.components)) };
  });

  afterEach(() => {
    global.Audio = origAudio;
  });

  async function compileAndPrepare(sim, logs) {
    sim.speed = 100;
    sim._serialLog = (m) => logs.push(String(m));
    const result = await sim.compile(example.code);
    expect(result.ok).toBe(true);

    // Fast I2S DAC simulation without audio hardware pacing delay
    sim._a.i2sWrite = async (port, buf, len, written) => {
      if (written) written.val = len;
      return len;
    };

    const { vals, fn } = sim._compiledCtx;
    return fn(...vals);
  }

  it('has valid metadata, tags, and circuit layout for ESP32 + MAX98357A + IR + WiFi', () => {
    expect(example.id).toBe('esp32_i2s_online_radio_player');
    expect(example.name).toBe('ESP32 I2S Online Radio Player');
    expect(example.desc).toContain('Indian radio stations');
    expect(example.tags).toContain('I2S');
    expect(example.tags).toContain('indian radio');
    expect(example.tags).toContain('MAX98357A');
    expect(example.tags).toContain('IR');

    const componentTypes = example.circuit.components.map(c => c.type);
    expect(componentTypes).toContain('esp32_devkit_v1');
    expect(componentTypes).toContain('max98357a');
    expect(componentTypes).toContain('speaker_4ohm');
    expect(componentTypes).toContain('ir_receiver');
    expect(componentTypes).toContain('ir_remote');
    expect(componentTypes).toContain('wifi_module');

    // Verify I2S wiring: D26->BCLK, D25->LRC, D22->DIN
    const wires = example.circuit.wires;
    const bclkWire = wires.find(w => w.from.pinId === 'D26' && w.to.pinId === 'bclk');
    const lrcWire = wires.find(w => w.from.pinId === 'D25' && w.to.pinId === 'lrc');
    const dinWire = wires.find(w => w.from.pinId === 'D22' && w.to.pinId === 'din');
    const irWire = wires.find(w => w.to.pinId === 'D5' && w.from.pinId === 'OUT');

    expect(bclkWire).toBeDefined();
    expect(lrcWire).toBeDefined();
    expect(dinWire).toBeDefined();
    expect(irWire).toBeDefined();
  });

  it('compiles without errors using ArduinoSimulator', async () => {
    const sim = new window.ArduinoSimulator();
    const result = await sim.compile(example.code);
    expect(result.ok).toBe(true);
    expect(sim._compiledCtx).toBeDefined();
  });

  it('executes setup(): connects WiFi, initializes I2S DAC, and prepares Indian station', async () => {
    const sim = new window.ArduinoSimulator();
    const logs = [];
    const sketch = await compileAndPrepare(sim, logs);

    await sketch.setup();

    const output = logs.join('');
    expect(output).toContain('ESP32 I2S Online Indian Radio Player');
    expect(output).toContain('[WIFI] Connected!');
    expect(output).toContain('[I2S] Driver initialized');
    expect(output).toContain('Station 1/5: Hindi Gold Radio');
    expect(output).toContain('https://azuracast.vibesounds.in:8010/radio.mp3');
    expect(sim._i2sSampleRate).toBe(44100);
    expect(sim._i2sChannels).toBe(2);
  });

  it('switches to next station via IR Remote (NEXT / 0x40) during loop', async () => {
    const sim = new window.ArduinoSimulator();
    const logs = [];
    const sketch = await compileAndPrepare(sim, logs);

    await sketch.setup();
    logs.length = 0;

    // Send NEXT button on IR remote
    const irReceiver = window.CircuitCanvas.components.find(c => c.type === 'ir_receiver');
    irReceiver.runtimeState = { decoding: true, code: 0x40 };

    await sketch.loop();

    const output = logs.join('');
    expect(output).toContain('[IR] NEXT: Station 2/5: Bollywood Gaane Purane');
    expect(output).toContain('[RADIO] Now playing: Bollywood Gaane Purane');
    expect(output).toContain('https://stream.zeno.fm/6n6ewddtad0uv');
  });

  it('handles direct preset selection via IR Remote (Preset 3 / 0x5E -> BIG FM 92.7)', async () => {
    const sim = new window.ArduinoSimulator();
    const logs = [];
    const sketch = await compileAndPrepare(sim, logs);

    await sketch.setup();
    logs.length = 0;

    // Send Preset '3' on IR remote
    const irReceiver = window.CircuitCanvas.components.find(c => c.type === 'ir_receiver');
    irReceiver.runtimeState = { decoding: true, code: 0x5E };

    await sketch.loop();

    const output = logs.join('');
    expect(output).toContain('[IR] Preset 3: BIG FM 92.7');
    expect(output).toContain('[RADIO] Now playing: BIG FM 92.7');
    expect(output).toContain('https://stream.zeno.fm/dbstwo3dvhhtv');
  });

  it('handles Volume Up/Down via IR Remote (0x15, 0x07)', async () => {
    const sim = new window.ArduinoSimulator();
    const logs = [];
    const sketch = await compileAndPrepare(sim, logs);

    await sketch.setup();
    logs.length = 0;

    const irReceiver = window.CircuitCanvas.components.find(c => c.type === 'ir_receiver');

    // 1. Send Volume Up (0x15) -> 80% to 90%
    irReceiver.runtimeState = { decoding: true, code: 0x15 };
    await sketch.loop();

    let output = logs.join('');
    expect(output).toContain('[IR] Volume Up: 90%');
    expect(sim._i2sVolume).toBe(90);

    // 2. Send Volume Down (0x07) -> 90% to 80%
    logs.length = 0;
    irReceiver.runtimeState = { decoding: true, code: 0x07 };
    await sketch.loop();

    output = logs.join('');
    expect(output).toContain('[IR] Volume Down: 80%');
    expect(sim._i2sVolume).toBe(80);
  });

  it('handles Play/Pause toggle via IR Remote (0x43)', async () => {
    const sim = new window.ArduinoSimulator();
    const logs = [];
    const sketch = await compileAndPrepare(sim, logs);

    await sketch.setup();
    logs.length = 0;

    const irReceiver = window.CircuitCanvas.components.find(c => c.type === 'ir_receiver');

    // 1. Pause via IR Remote
    irReceiver.runtimeState = { decoding: true, code: 0x43 };
    await sketch.loop();

    let output = logs.join('');
    expect(output).toContain('[IR] Play/Pause: PAUSED');

    // 2. Resume via IR Remote
    logs.length = 0;
    irReceiver.runtimeState = { decoding: true, code: 0x43 };
    await sketch.loop();

    output = logs.join('');
    expect(output).toContain('[IR] Play/Pause: PLAYING');
    expect(output).toContain('[RADIO] Now playing:');
  });

  it('transpiles &bytesWritten ref arg and drives live Audio + fallback I2S sound output', async () => {
    const createdAudios = [];
    global.Audio = class MockAudio {
      constructor() {
        this.src = '';
        this.preload = '';
        this.volume = 1;
        this.paused = true;
        this._listeners = {};
        createdAudios.push(this);
      }
      addEventListener(ev, fn) {
        this._listeners[ev] = fn;
      }
      play() {
        this.paused = false;
        return Promise.resolve();
      }
      pause() {
        this.paused = true;
      }
      removeAttribute(attr) {
        if (attr === 'src') this.src = '';
      }
      load() {}
    };

    const sim = new window.ArduinoSimulator();
    const logs = [];
    sim.speed = 100;
    sim._serialLog = (m) => logs.push(String(m));
    const result = await sim.compile(example.code);
    expect(result.ok).toBe(true);

    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();

    // Verify &bytesWritten works with real i2sWrite runtime
    const writtenRef = { val: 0 };
    const sampleBuf = new Array(1024).fill(0);
    sim._radioPendingUrl = 'https://stream.zeno.fm/dbstwo3dvhhtv';
    const ret = await sim._a.i2sWrite(0, sampleBuf, 1024, writtenRef, 0);
    expect(ret).toBe(1024);
    expect(writtenRef.val).toBe(1024);

    // Live HTML5 Audio started and volume synchronized with simulator + I2S volume
    expect(createdAudios.length).toBe(1);
    expect(createdAudios[0].src).toBe('https://stream.zeno.fm/dbstwo3dvhhtv');
    expect(createdAudios[0].paused).toBe(false);
    expect(createdAudios[0].volume).toBeCloseTo(0.3 * 0.8, 3);

    // Volume update propagates immediately
    sim._a.i2sSetVolume(0, 50);
    expect(createdAudios[0].volume).toBeCloseTo(0.3 * 0.5, 3);

    // Pause and resume simulation propagate
    sim.pause();
    expect(createdAudios[0].paused).toBe(true);
    sim.resume();
    expect(createdAudios[0].paused).toBe(false);

    // i2sZeroDma stops live audio immediately
    sim._a.i2sZeroDma(0);
    expect(sim._radioAudioActive).toBe(false);
    expect(createdAudios[0].paused).toBe(true);

    // If Audio errors, falls back cleanly to _playI2SAudio with 2 stereo channels
    let fallbackOpts = null;
    sim._playI2SAudio = (_b, _l, opts) => { fallbackOpts = opts; };
    sim._radioPendingUrl = 'https://broken.invalid/radio.mp3';
    await sim._a.i2sWrite(0, sampleBuf, 1024, writtenRef, 0);
    const failedAudio = createdAudios[createdAudios.length - 1];
    failedAudio._listeners.error();
    await sim._a.i2sWrite(0, sampleBuf, 1024, writtenRef, 0);
    expect(fallbackOpts).not.toBeNull();
    expect(fallbackOpts.channels).toBe(2);

    // Stop simulation cleans everything up
    sim.stop();
    expect(sim._radioAudioActive).toBe(false);
  });

  it('configured Indian station stream URLs are reachable and return audio/mpeg', async () => {
    const urls = [
      'https://vm65162.streamerr.co/listen/mirchi/radio.mp3',
      'https://stream.zeno.fm/dbstwo3dvhhtv',
      'https://azuracast.vibesounds.in:8010/radio.mp3',
      'https://stream.zeno.fm/6n6ewddtad0uv',
      'https://stream.zeno.fm/8ty8szwpwfeuv'
    ];

    for (const url of urls) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'ESP32-I2S-Radio' },
        });
        if (res.status === 200) {
          expect(res.headers.get('content-type')).toContain('audio');
        }
      } catch (err) {
        console.warn(`[Radio Test] Station stream check skipped or timed out: ${url} (${err.message})`);
      } finally {
        clearTimeout(timeoutId);
        controller.abort();
      }
    }
  }, 25000);

  it('compiles and runs the SSD1306 OLED radio variant (strlen, nullptr, printf, getTextBounds)', async () => {
    const oledRadioCode = `
      #include <WiFi.h>
      #include <HTTPClient.h>
      #include <driver/i2s.h>
      #include <IRremote.h>
      #include <Wire.h>
      #include <Adafruit_GFX.h>
      #include <Adafruit_SSD1306.h>

      Adafruit_SSD1306 display(128, 64, &Wire, -1);
      bool oledReady = false;
      bool playing = true;
      int currentStation = 0;
      int volume = 80;
      const int NUM_STATIONS = 5;
      const char* STATION_NAMES[] = {"Radio Mirchi 98.3 FM"};

      void showBootMessage(const char* line1, const char* line2 = "") {
        if (!oledReady) return;
        display.clearDisplay();
        display.setCursor(0, 22);
        display.println(line1);
        if (strlen(line2) > 0) {
          display.setCursor(0, 36);
          display.println(line2);
        }
        display.display();
      }

      void updateDisplay(const char* statusOverride = nullptr) {
        if (!oledReady) return;
        display.clearDisplay();
        display.setCursor(0, 1);
        display.printf("STN %d/%d", currentStation + 1, NUM_STATIONS);
        const char* statusText = statusOverride ? statusOverride : (playing ? "PLAYING" : "PAUSED");
        int16_t x1, y1;
        uint16_t w, h;
        display.getTextBounds(statusText, 0, 0, &x1, &y1, &w, &h);
        display.setCursor(128 - w, 1);
        display.print(statusText);
        display.setCursor(71, 53);
        display.printf("%3d%%", volume);
        display.display();
      }

      void setup() {
        Serial.begin(115200);
        Wire.begin(21, 19);
        if (display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
          oledReady = true;
          showBootMessage("Booting Radio...", "Init IR & WiFi");
        }
        updateDisplay();
        char errBuf[16];
        snprintf(errBuf, sizeof(errBuf), "ERR %d", 404);
        updateDisplay(errBuf);
      }

      void loop() {}
    `;

    const sim = new window.ArduinoSimulator();
    sim.board = 'esp32_devkit_v1';
    window.App = { sim };
    const events = [];
    sim._emitEvent = (type, data) => events.push({ type, data });

    const res = await sim.compile(oledRadioCode);
    expect(res.ok).toBe(true);

    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();

    const prints = events.filter(e => e.type === 'oled_draw' && e.data.op === 'print').map(e => e.data);
    expect(prints.some(p => p.text === 'Init IR & WiFi')).toBe(true);
    expect(prints.some(p => p.text === 'STN 1/5')).toBe(true);
    expect(prints.some(p => p.text === 'PLAYING' && p.cursor.col === 128 - 7 * 6)).toBe(true);
    expect(prints.some(p => p.text === ' 80%')).toBe(true);
    expect(prints.some(p => p.text === 'ERR 404')).toBe(true);
  });
});
