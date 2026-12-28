import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

class FakeAudioParam {
  constructor(initial = 0) {
    this.value = initial;
  }
  setValueAtTime(val) { this.value = val; }
  exponentialRampToValueAtTime(val) { this.value = val; }
  setTargetAtTime(val) { this.value = val; }
}

class FakeAudioNode {
  constructor() { this.connections = []; }
  connect(target) { this.connections.push(target); return target; }
  disconnect() { this.connections = []; }
}

class FakeOscillatorNode extends FakeAudioNode {
  constructor() {
    super();
    this.type = 'sine';
    this.frequency = new FakeAudioParam(440);
    this.started = false;
    this.stopped = false;
    this.onended = null;
  }
  start() { this.started = true; }
  stop() { this.stopped = true; }
}

class FakeBufferSourceNode extends FakeAudioNode {
  constructor() {
    super();
    this.buffer = null;
    this.loop = false;
    this.started = false;
    this.stopped = false;
  }
  start() { this.started = true; }
  stop() { this.stopped = true; }
}

class FakeGainNode extends FakeAudioNode {
  constructor(initial = 1) {
    super();
    this.gain = new FakeAudioParam(initial);
  }
}

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.currentTime = 1.0;
    this.sampleRate = 44100;
    this.destination = new FakeAudioNode();
    this.oscillators = [];
    this.bufferSources = [];
    this.gains = [];
  }
  createOscillator() {
    const osc = new FakeOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }
  createBuffer(channels, length) {
    return { getChannelData: () => new Float32Array(length) };
  }
  createBufferSource() {
    const src = new FakeBufferSourceNode();
    this.bufferSources.push(src);
    return src;
  }
  createGain() {
    const g = new FakeGainNode(1);
    this.gains.push(g);
    return g;
  }
  async resume() { this.state = 'running'; }
}

function loadScripts(files, names, winObj, docObj) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function(
    'window',
    'document',
    `${code}\n;return {${names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ')}};`
  );
  return fn(winObj, docObj);
}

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
  return { canvasEl, wrapperEl, ctx };
}

describe('ESP32 Indian FM Radio Player (TEA5767)', () => {
  let prevWindow, prevDoc, prevResize, prevRaf, prevCaf;
  let sim, cc, ctx, COMPONENT_DEFS, COMPONENT_CATALOG, ComponentSvg;
  let logs, events;

  beforeEach(() => {
    prevWindow = global.window;
    prevDoc = global.document;
    prevResize = global.ResizeObserver;
    prevRaf = global.requestAnimationFrame;
    prevCaf = global.cancelAnimationFrame;

    global.window = {
      AudioContext: FakeAudioContext,
      ArduinoLibs: {},
      ArduinoComponents: { COMPONENT_DEFS: {} },
      ArduinoSim: null,
      CircuitCanvas: null,
      OutputPanel: null,
      EXAMPLE_SKETCHES: [],
      App: null,
      addEventListener() {},
      removeEventListener() {},
    };
    global.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ style: {}, getContext: () => null, appendChild() {} }),
      addEventListener() {},
      removeEventListener() {},
    };
    global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    global.requestAnimationFrame = () => 0;
    global.cancelAnimationFrame = () => {};

    const loadedUI = loadScripts([
      'js/electrical.js',
      'js/components/base.js',
      'js/components/boards.js',
      'js/components/power.js',
      'js/components/passive.js',
      'js/components/input.js',
      'js/components/output.js',
      'js/components/audio.js',
      'js/components/component-svg.js',
      'js/canvas.js',
    ], ['CircuitCanvas', 'COMPONENT_DEFS', 'COMPONENT_CATALOG', 'ComponentSvg'], global.window, global.document);

    COMPONENT_DEFS = loadedUI.COMPONENT_DEFS;
    COMPONENT_CATALOG = loadedUI.COMPONENT_CATALOG;
    ComponentSvg = loadedUI.ComponentSvg;

    const loadedSim = loadScripts([
      'js/simulator.js',
      'js/libraries/serial.js',
      'js/libraries/wire.js',
      'js/libraries/adafruit_ssd1306.js',
      'js/libraries/adafruit_gfx.js',
      'js/libraries/tea5767.js',
      'js/libraries/fm_transmitter.js',
    ], ['ArduinoSimulator'], global.window, global.document);

    const stub = makeCanvasStub();
    ctx = stub.ctx;
    cc = new loadedUI.CircuitCanvas(stub.canvasEl, stub.wrapperEl);
    sim = new loadedSim.ArduinoSimulator();
    logs = [];
    events = [];
    sim._serialLog = (txt) => logs.push(String(txt));
    sim.onEvent = (type, data) => events.push({ type, data });
    global.window.ArduinoSim = sim;
    global.window.CircuitCanvas = cc;
    global.window.App = { sim };
  });

  afterEach(() => {
    try { sim?.stop(); } catch (e) { void e; }
    global.window = prevWindow;
    global.document = prevDoc;
    global.ResizeObserver = prevResize;
    global.requestAnimationFrame = prevRaf;
    global.cancelAnimationFrame = prevCaf;
  });

  function stepComponentsAndPhysics() {
    cc.updateSimState(sim.pinStates);
    for (const inst of cc.components) {
      const def = COMPONENT_DEFS[inst.type];
      if (def && typeof def.step === 'function') {
        def.step(inst, sim);
      }
    }
    cc.updateSimState(sim.pinStates);
    for (const inst of cc.components) {
      const def = COMPONENT_DEFS[inst.type];
      if (def && typeof def.step === 'function') {
        def.step(inst, sim);
      }
    }
  }

  it('registers tea5767 in COMPONENT_DEFS, Audio catalog, and ComponentSvg', () => {
    expect(COMPONENT_DEFS.tea5767).toBeDefined();
    expect(COMPONENT_DEFS.tea5767.name).toContain('TEA5767');
    const audioCat = COMPONENT_CATALOG.find(c => c.category === 'Audio');
    expect(audioCat).toBeDefined();
    expect(audioCat.ids).toContain('tea5767');
    expect(ComponentSvg.getSvg('tea5767')).toContain('<svg');
    expect(ComponentSvg.getBadge('tea5767')).toBe('FM I2C');
  });

  it('validates esp32_tea5767_indian_fm_radio example circuit pins and rendering', () => {
    const ex = JSON.parse(readSrc('Examples/esp32_tea5767_indian_fm_radio.json'));
    expect(ex.id).toBe('esp32_tea5767_indian_fm_radio');
    cc.deserialize(ex.circuit);

    for (const wire of ex.circuit.wires) {
      const fromComp = ex.circuit.components.find(c => c.id === wire.from.instId);
      const toComp = ex.circuit.components.find(c => c.id === wire.to.instId);
      expect(fromComp).toBeDefined();
      expect(toComp).toBeDefined();
      const fromPins = COMPONENT_DEFS[fromComp.type].pins.map(p => p.id);
      const toPins = COMPONENT_DEFS[toComp.type].pins.map(p => p.id);
      expect(fromPins).toContain(wire.from.pinId);
      expect(toPins).toContain(wire.to.pinId);
    }

    for (const inst of cc.components) {
      const def = COMPONENT_DEFS[inst.type];
      expect(() => def.draw(ctx, inst, sim)).not.toThrow();
    }
  });

  it('runs the ESP32 Indian FM Radio sketch end-to-end: tunes stations, updates OLED, drives speaker & Web Audio, and responds to buttons/Serial', async () => {
    const ex = JSON.parse(readSrc('Examples/esp32_tea5767_indian_fm_radio.json'));
    cc.deserialize(ex.circuit);

    sim.board = 'esp32_devkit_v1';
    const compiled = await sim.compile(ex.code);
    expect(compiled.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);

    sim.isRunning = true;
    sim.isPaused = false;
    await sketch.setup();

    // Must already read 15/15 STEREO inside setup() before the first canvas frame
    expect(logs.join('')).toContain('98.3 MHz - Radio Mirchi 98.3 | Signal: 15/15 | STEREO');

    stepComponentsAndPhysics();

    const fm = cc.components.find(c => c.type === 'tea5767');
    const spk = cc.components.find(c => c.type === 'speaker_4ohm');
    expect(fm.runtimeState.powered).toBe(true);
    expect(fm.runtimeState.frequency).toBe(98.3);
    expect(fm.runtimeState.stationName).toBe('Radio Mirchi 98.3');
    expect(fm.runtimeState.signalLevel).toBeGreaterThanOrEqual(12);
    expect(fm.runtimeState.stereo).toBe(true);

    // Speaker receives analog audio output from L_OUT
    expect(spk.runtimeState.power).toBeGreaterThan(0);

    // Web Audio started synthesizing the station motif
    expect(sim._toneCtx).toBeTruthy();
    expect(sim._toneCtx.oscillators.length).toBeGreaterThan(0);

    // Serial & OLED outputs updated
    const serialText = logs.join('');
    expect(serialText).toContain('98.3 MHz - Radio Mirchi 98.3');
    expect(events.some(e => e.type === 'oled_power')).toBe(true);
    expect(events.some(e => e.type === 'oled_draw' && e.data?.text === 'INDIAN FM RADIO')).toBe(true);
    expect(events.some(e => e.type === 'oled_draw' && e.data?.text === 'Radio Mirchi 98.3')).toBe(true);

    // Press NEXT button (D14) -> tunes to 100.1 MHz AIR FM Gold
    const btnNext = cc.components.find(c => c.id === 'btn_next');
    sim.simTime = 500;
    btnNext.runtimeState.pressed = true;
    stepComponentsAndPhysics();
    await sketch.loop();
    btnNext.runtimeState.pressed = false;
    stepComponentsAndPhysics();
    await sketch.loop();

    expect(fm.runtimeState.frequency).toBe(100.1);
    expect(fm.runtimeState.stationName).toBe('AIR FM Gold');
    expect(logs.join('')).toContain('100.1 MHz - AIR FM Gold');

    // Press PREV button (D27) -> back to 98.3 MHz Radio Mirchi
    const btnPrev = cc.components.find(c => c.id === 'btn_prev');
    sim.simTime = 900;
    btnPrev.runtimeState.pressed = true;
    stepComponentsAndPhysics();
    await sketch.loop();
    btnPrev.runtimeState.pressed = false;
    stepComponentsAndPhysics();
    await sketch.loop();
    expect(fm.runtimeState.frequency).toBe(98.3);

    // Serial command: tune directly to 93.5 MHz Red FM
    sim.serialInputBuffer.push(...'93.5\n'.split(''));
    await sketch.loop();
    stepComponentsAndPhysics();
    expect(fm.runtimeState.frequency).toBe(93.5);
    expect(fm.runtimeState.stationName).toBe('Red FM 93.5');

    // Press SEEK button (D26) -> seeks up to 94.3 MHz Radio One 94.3
    const btnSeek = cc.components.find(c => c.id === 'btn_seek');
    sim.simTime = 1150;
    btnSeek.runtimeState.pressed = true;
    stepComponentsAndPhysics();
    await sketch.loop();
    btnSeek.runtimeState.pressed = false;
    stepComponentsAndPhysics();
    await sketch.loop();
    expect(fm.runtimeState.frequency).toBe(94.3);
    expect(fm.runtimeState.stationName).toBe('Radio One 94.3');

    // Press MUTE button (D25) -> mutes audio and drops speaker power
    const btnMute = cc.components.find(c => c.id === 'btn_mute');
    sim.simTime = 1400;
    btnMute.runtimeState.pressed = true;
    stepComponentsAndPhysics();
    await sketch.loop();
    btnMute.runtimeState.pressed = false;
    stepComponentsAndPhysics();
    await sketch.loop();
    expect(fm.runtimeState.muted).toBe(true);
    expect(fm.runtimeState.lOut).toBe(0);

    // Pause / resume / stop lifecycle
    sim.pause();
    expect(sim.isPaused).toBe(true);
    sim.resume();
    expect(sim.isPaused).toBe(false);
    sim.stop();
    expect(fm.runtimeState.lOut).toBe(0);
  });

  it('supports raw Wire I2C 5-byte PLL write and 5-byte status read at 0x60', async () => {
    cc.deserialize({
      components: [
        { id: 'esp', type: 'esp32_devkit_v1', x: 100, y: 100 },
        { id: 'fm1', type: 'tea5767', x: 350, y: 100, props: { frequency: 98.3 } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'esp', pinId: '3V3' }, to: { instId: 'fm1', pinId: 'VCC' } },
        { id: 'w2', from: { instId: 'esp', pinId: 'GND2' }, to: { instId: 'fm1', pinId: 'GND' } },
        { id: 'w3', from: { instId: 'esp', pinId: 'D21' }, to: { instId: 'fm1', pinId: 'SDA' } },
        { id: 'w4', from: { instId: 'esp', pinId: 'D22' }, to: { instId: 'fm1', pinId: 'SCL' } },
      ],
    });

    const sketch = `
      #include <Wire.h>
      void setup() {
        Serial.begin(115200);
        Wire.begin(21, 22);
        // Tune 93.5 MHz using standard TEA5767 high-side PLL formula
        unsigned int pll = 4 * (93500000 + 225000) / 32768;
        Wire.beginTransmission(0x60);
        Wire.write((pll >> 8) & 0x3F);
        Wire.write(pll & 0xFF);
        Wire.write(0xB0); // HLSI = 1
        Wire.write(0x10); // XTAL = 32.768kHz
        Wire.write(0x00);
        Wire.endTransmission();

        Wire.requestFrom(0x60, 5);
        byte b0 = Wire.read();
        byte b1 = Wire.read();
        byte b2 = Wire.read();
        byte b3 = Wire.read();
        byte b4 = Wire.read();
        Serial.print("READY=");
        Serial.print((b0 & 0x80) ? 1 : 0);
        Serial.print(",STEREO=");
        Serial.print((b2 & 0x80) ? 1 : 0);
        Serial.print(",RSSI=");
        Serial.println((b3 >> 4) & 0x0F);
      }
      void loop() {}
    `;

    sim.board = 'esp32_devkit_v1';
    const compiled = await sim.compile(sketch);
    expect(compiled.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const prog = fn(...vals);
    sim.isRunning = true;
    stepComponentsAndPhysics();
    await prog.setup();
    stepComponentsAndPhysics();

    const fm = cc.components.find(c => c.type === 'tea5767');
    expect(fm.runtimeState.frequency).toBe(93.5);
    expect(fm.runtimeState.stationName).toBe('Red FM 93.5');
    expect(logs.join('')).toContain('READY=1,STEREO=1,RSSI=15');
  });

  it('registers fm_transmitter in COMPONENT_DEFS, Audio catalog, and ComponentSvg and validates paired example', () => {
    expect(COMPONENT_DEFS.fm_transmitter).toBeDefined();
    expect(COMPONENT_DEFS.fm_transmitter.name).toContain('FM Transmitter');
    const audioCat = COMPONENT_CATALOG.find(c => c.category === 'Audio');
    expect(audioCat.ids).toContain('fm_transmitter');
    expect(ComponentSvg.getSvg('fm_transmitter')).toContain('<svg');
    expect(ComponentSvg.getBadge('fm_transmitter')).toBe('FM TX');

    const ex = JSON.parse(readSrc('Examples/esp32_fm_transmitter_and_tea5767_receiver.json'));
    cc.deserialize(ex.circuit);
    for (const wire of ex.circuit.wires) {
      const fromComp = ex.circuit.components.find(c => c.id === wire.from.instId);
      const toComp = ex.circuit.components.find(c => c.id === wire.to.instId);
      expect(fromComp).toBeDefined();
      expect(toComp).toBeDefined();
      expect(COMPONENT_DEFS[fromComp.type].pins.map(p => p.id)).toContain(wire.from.pinId);
      expect(COMPONENT_DEFS[toComp.type].pins.map(p => p.id)).toContain(wire.to.pinId);
    }
    for (const inst of cc.components) {
      expect(() => COMPONENT_DEFS[inst.type].draw(ctx, inst, sim)).not.toThrow();
    }
  });

  it('broadcasts live from FM Transmitter (Si4713) to TEA5767 receiver with RDS, channel switching, and RF toggle', async () => {
    const ex = JSON.parse(readSrc('Examples/esp32_fm_transmitter_and_tea5767_receiver.json'));
    cc.deserialize(ex.circuit);

    sim.board = 'esp32_devkit_v1';
    const compiled = await sim.compile(ex.code);
    expect(compiled.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);

    sim.isRunning = true;
    sim.isPaused = false;
    await sketch.setup();
    stepComponentsAndPhysics();

    const tx = cc.components.find(c => c.type === 'fm_transmitter');
    const rx = cc.components.find(c => c.type === 'tea5767');
    const spk = cc.components.find(c => c.type === 'speaker_4ohm');

    expect(tx.runtimeState.powered).toBe(true);
    expect(tx.runtimeState.txEnabled).toBe(true);
    expect(tx.runtimeState.frequency).toBe(96.0);
    expect(rx.runtimeState.frequency).toBe(96.0);
    expect(rx.runtimeState.stationName).toBe('Campus FM 96.0');
    expect(rx.runtimeState.signalLevel).toBe(15);
    expect(rx.runtimeState.stereo).toBe(true);
    expect(spk.runtimeState.power).toBeGreaterThan(0);
    expect(logs.join('')).toContain('96.0 MHz | RDS: Campus FM 96.0 | RX Signal: 15/15 | STEREO');

    // Switch broadcast channel via D14 button -> 99.5 MHz Hostel Beats
    const btnFreq = cc.components.find(c => c.id === 'btn_freq');
    sim.simTime = 400;
    btnFreq.runtimeState.pressed = true;
    stepComponentsAndPhysics();
    await sketch.loop();
    btnFreq.runtimeState.pressed = false;
    stepComponentsAndPhysics();
    await sketch.loop();

    expect(tx.runtimeState.frequency).toBe(99.5);
    expect(rx.runtimeState.frequency).toBe(99.5);
    expect(rx.runtimeState.stationName).toBe('Hostel Beats');
    expect(rx.runtimeState.signalLevel).toBe(15);

    // Toggle RF OFF via D27 button -> TEA5767 drops to FM Static (2/15 MONO)
    const btnRf = cc.components.find(c => c.id === 'btn_rf');
    sim.simTime = 800;
    btnRf.runtimeState.pressed = true;
    stepComponentsAndPhysics();
    await sketch.loop();
    btnRf.runtimeState.pressed = false;
    stepComponentsAndPhysics();
    await sketch.loop();

    expect(tx.runtimeState.txEnabled).toBe(false);
    expect(rx.runtimeState.stationName).toBe('FM Static');
    expect(rx.runtimeState.signalLevel).toBe(2);
    expect(rx.runtimeState.stereo).toBe(false);

    // Toggle RF back ON -> TEA5767 re-locks onto Hostel Beats
    sim.simTime = 1200;
    btnRf.runtimeState.pressed = true;
    stepComponentsAndPhysics();
    await sketch.loop();
    btnRf.runtimeState.pressed = false;
    stepComponentsAndPhysics();

    expect(tx.runtimeState.txEnabled).toBe(true);
    expect(rx.runtimeState.stationName).toBe('Hostel Beats');
    expect(rx.runtimeState.signalLevel).toBe(15);
  });

  it('transmits live tone() audio wired to L_IN and supports raw Wire I2C at 0x63', async () => {
    cc.deserialize({
      components: [
        { id: 'esp', type: 'esp32_devkit_v1', x: 100, y: 100 },
        { id: 'tx1', type: 'fm_transmitter', x: 350, y: 60, props: { frequency: 96.0, stationName: 'ToneFM' } },
        { id: 'rx1', type: 'tea5767', x: 350, y: 220, props: { frequency: 96.0 } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'esp', pinId: '3V3' }, to: { instId: 'tx1', pinId: 'VCC' } },
        { id: 'w2', from: { instId: 'esp', pinId: 'GND2' }, to: { instId: 'tx1', pinId: 'GND' } },
        { id: 'w3', from: { instId: 'esp', pinId: 'D21' }, to: { instId: 'tx1', pinId: 'SDA' } },
        { id: 'w4', from: { instId: 'esp', pinId: 'D22' }, to: { instId: 'tx1', pinId: 'SCL' } },
        { id: 'w5', from: { instId: 'esp', pinId: 'D13' }, to: { instId: 'tx1', pinId: 'L_IN' } },
        { id: 'w6', from: { instId: 'esp', pinId: '3V3' }, to: { instId: 'rx1', pinId: 'VCC' } },
        { id: 'w7', from: { instId: 'esp', pinId: 'GND2' }, to: { instId: 'rx1', pinId: 'GND' } },
      ],
    });

    const sketch = `
      #include <Wire.h>
      void setup() {
        Serial.begin(115200);
        Wire.begin(21, 22);
        // Si4713 TX_TUNE_FREQ command to 105.2 MHz (10520 = 0x2918)
        Wire.beginTransmission(0x63);
        Wire.write(0x30);
        Wire.write(0x00);
        Wire.write(0x29);
        Wire.write(0x18);
        Wire.endTransmission();

        Wire.requestFrom(0x63, 4);
        byte cts = Wire.read();
        Serial.print("CTS=");
        Serial.println(cts, HEX);

        tone(13, 660);
      }
      void loop() {}
    `;

    sim.board = 'esp32_devkit_v1';
    const compiled = await sim.compile(sketch);
    expect(compiled.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const prog = fn(...vals);
    sim.isRunning = true;
    sim.isPaused = false;
    await prog.setup();

    const tx = cc.components.find(c => c.id === 'tx1');
    const rx = cc.components.find(c => c.id === 'rx1');
    rx.props.frequency = 105.2;
    stepComponentsAndPhysics();

    expect(tx.runtimeState.frequency).toBe(105.2);
    expect(tx.runtimeState.audioSource).toBe('tone');
    expect(tx.runtimeState.audioFreq).toBe(660);
    expect(rx.runtimeState.stationName).toBe('ToneFM');
    expect(logs.join('')).toContain('CTS=80');
    expect(sim._toneCtx.oscillators.some(o => o.frequency.value === 660)).toBe(true);
  });
});
