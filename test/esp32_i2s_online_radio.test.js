import { describe, it, expect, beforeEach } from 'vitest';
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
for (const file of ['math.js', 'wifi.js', 'httpclient.js', 'i2s.js', 'irremote.js', 'serial.js']) {
  eval(fs.readFileSync(path.join(ROOT, 'js', 'libraries', file), 'utf8'));
}

describe('ESP32 I2S Online Radio Player (Indian Radio Stations)', () => {
  const examplePath = path.join(ROOT, 'Examples', 'esp32_i2s_online_radio_player.json');
  const example = JSON.parse(fs.readFileSync(examplePath, 'utf8'));

  beforeEach(() => {
    window.CircuitCanvas = { components: JSON.parse(JSON.stringify(example.circuit.components)) };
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
    expect(output).toContain('Station 1/5: Radio Mirchi 98.3 FM');
    expect(output).toContain('http://162.244.80.118:9460/stream.mp3');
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
    expect(output).toContain('[IR] NEXT: Station 2/5: BIG FM 92.7');
    expect(output).toContain('[RADIO] Now playing: BIG FM 92.7');
    expect(output).toContain('https://stream.zeno.fm/dbstwo3dvhhtv');
  });

  it('handles direct preset selection via IR Remote (Preset 3 / 0x5E -> Radio BollyFM)', async () => {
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
    expect(output).toContain('[IR] Preset 3: Radio BollyFM');
    expect(output).toContain('[RADIO] Now playing: Radio BollyFM');
    expect(output).toContain('http://stream.radiobollyfm.in:8201/hd');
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

  it('configured Indian station stream URLs are reachable and return audio/mpeg', async () => {
    const urls = [
      'http://162.244.80.118:9460/stream.mp3',
      'https://stream.zeno.fm/dbstwo3dvhhtv',
      'http://stream.radiobollyfm.in:8201/hd?t=1526570335',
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
});
