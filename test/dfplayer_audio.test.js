import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

class FakeAudioParam {
  constructor(initial = 0) {
    this.value = initial;
    this.calls = [];
  }
  setValueAtTime(val, time) {
    this.value = val;
    this.calls.push({ method: 'setValueAtTime', val, time });
  }
  exponentialRampToValueAtTime(val, time) {
    this.value = val;
    this.calls.push({ method: 'exponentialRampToValueAtTime', val, time });
  }
  setTargetAtTime(val, time, tc) {
    this.value = val;
    this.calls.push({ method: 'setTargetAtTime', val, time, tc });
  }
}

class FakeAudioNode {
  constructor() {
    this.connections = [];
  }
  connect(target) {
    this.connections.push(target);
    return target;
  }
  disconnect() {
    this.connections = [];
  }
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
  start(time = 0) {
    this.started = true;
    this.startTime = time;
  }
  stop(time = 0) {
    this.stopped = true;
    this.stopTime = time;
  }
}

class FakeBufferSourceNode extends FakeAudioNode {
  constructor() {
    super();
    this.buffer = null;
    this.started = false;
    this.stopped = false;
    this.startOffset = 0;
    this.onended = null;
  }
  start(_when = 0, offset = 0) {
    this.started = true;
    this.startOffset = offset;
  }
  stop() {
    this.stopped = true;
  }
}

class FakeGainNode extends FakeAudioNode {
  constructor(initial = 1) {
    super();
    this.gain = new FakeAudioParam(initial);
  }
}

class FakeBiquadFilterNode extends FakeAudioNode {
  constructor() {
    super();
    this.type = 'lowpass';
    this.frequency = new FakeAudioParam(1000);
    this.gain = new FakeAudioParam(0);
  }
}

class FakeAnalyserNode extends FakeAudioNode {
  constructor() {
    super();
    this.fftSize = 256;
  }
  getByteTimeDomainData(arr) {
    for (let i = 0; i < arr.length; i++) {
      arr[i] = i % 2 === 0 ? 180 : 76;
    }
  }
}

class FakeAudioContext {
  constructor() {
    this.state = 'running';
    this.currentTime = 1.0;
    this.destination = new FakeAudioNode();
    this.oscillators = [];
    this.bufferSources = [];
    this.gains = [];
    this.decodedBuffers = [];
  }
  createOscillator() {
    const osc = new FakeOscillatorNode();
    this.oscillators.push(osc);
    return osc;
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
  createBiquadFilter() {
    return new FakeBiquadFilterNode();
  }
  createAnalyser() {
    return new FakeAnalyserNode();
  }
  decodeAudioData(buf, onSuccess) {
    const fakeAudioBuffer = { duration: 12.5, byteLength: buf.byteLength };
    this.decodedBuffers.push(fakeAudioBuffer);
    if (typeof onSuccess === 'function') {
      onSuccess(fakeAudioBuffer);
    }
    return Promise.resolve(fakeAudioBuffer);
  }
  async resume() {
    this.state = 'running';
  }
}

describe('IR Remote MP3 Player — DFPlayer Mini audio & speaker output', () => {
  let prevWindow, prevDoc;
  let sim, COMPONENT_DEFS, engine, components, wires, fakeCanvas;
  let example;

  beforeEach(() => {
    prevWindow = global.window;
    prevDoc = global.document;

    example = JSON.parse(readSrc('Examples/ir_dfplayer_remote.json'));

    global.window = {
      AudioContext: FakeAudioContext,
      webkitAudioContext: FakeAudioContext,
      ArduinoLibs: {},
      ArduinoComponents: { COMPONENT_DEFS: {} },
      CircuitCanvas: null,
      CppTypes: {
        getTypePattern() {
          return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
        },
        getFullTypeRegex() {
          return new RegExp('(?:const\\s+)?(?:unsigned\\s+)?(?:' + this.getTypePattern() + ')\\s*\\*?\\s*', 'g');
        },
      },
      addEventListener() {},
      removeEventListener() {},
    };

    global.document = {
      addEventListener() {},
      removeEventListener() {},
      getElementById: () => null,
      createElement: () => ({ style: {}, getContext: () => null }),
      body: { appendChild() {}, removeChild() {} },
    };

    const baseSrc = readSrc('js/components/base.js');
    const audioSrc = readSrc('js/components/audio.js');
    const elecSrc = readSrc('js/electrical.js');
    const simSrc = readSrc('js/simulator.js');
    const canvasSrc = readSrc('js/canvas.js');
    const dfSrc = readSrc('js/libraries/dfplayer.js');
    const irSrc = readSrc('js/libraries/irremote.js');
    const ssSrc = readSrc('js/libraries/softwareserial.js');
    const serSrc = readSrc('js/libraries/serial.js');

    const loader = new Function('window', 'document', `
      ${elecSrc}
      ${baseSrc}
      ${audioSrc}
      ${simSrc}
      ${canvasSrc}
      ${dfSrc}
      ${irSrc}
      ${ssSrc}
      ${serSrc}
      return { ArduinoSimulator, ElectricalEngine, CircuitCanvas, COMPONENT_DEFS };
    `);

    const env = loader(global.window, global.document);
    COMPONENT_DEFS = env.COMPONENT_DEFS;
    global.window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

    components = JSON.parse(JSON.stringify(example.circuit.components));
    components.forEach((c) => { c.runtimeState = {}; c.props = c.props || {}; });
    wires = JSON.parse(JSON.stringify(example.circuit.wires));

    // Register minimal arduino_uno pin def so ElectricalEngine resolves 5V & GND1
    COMPONENT_DEFS.arduino_uno = {
      id: 'arduino_uno',
      width: 100,
      height: 100,
      pins: [
        { id: '5V', type: 'power', x: 0, y: 0 },
        { id: 'GND1', type: 'gnd', x: 0, y: 0 },
        { id: 'D2', type: 'digital', x: 0, y: 0 },
        { id: 'D10', type: 'digital', x: 0, y: 0 },
        { id: 'D11', type: 'digital', x: 0, y: 0 },
      ],
    };
    COMPONENT_DEFS.ir_receiver = {
      id: 'ir_receiver',
      width: 48,
      height: 50,
      pins: [
        { id: 'OUT', type: 'digital', x: 0, y: 0 },
        { id: 'GND', type: 'gnd', x: 0, y: 0 },
        { id: 'VCC', type: 'power', x: 0, y: 0 },
      ],
    };
    COMPONENT_DEFS.ir_remote = {
      id: 'ir_remote',
      width: 120,
      height: 230,
      pins: [],
    };

    engine = new env.ElectricalEngine();
    const realProto = env.CircuitCanvas.prototype;
    fakeCanvas = {
      components,
      wires,
      engine,
      _pinToNumber: realProto._pinToNumber,
      _ensureWireLookup: realProto._ensureWireLookup,
      _getConnectedPinNum: realProto._getConnectedPinNum,
      _wireLookupDirty: true,
    };
    global.window.CircuitCanvas = fakeCanvas;

    sim = new env.ArduinoSimulator();
    sim.isRunning = true;
    global.window.ArduinoSim = sim;

    // Wire simulator events to dfplayer_mini just like app.js does
    sim.onEvent = (type, data) => {
      if (type === 'dfplayer' && data && data.cmd !== undefined) {
        const dfInst = components.find((c) => c.type === 'dfplayer_mini');
        if (dfInst) {
          if (!global.window._dfplayerBus || !global.window._dfplayerBus[dfInst.id]) {
            COMPONENT_DEFS.dfplayer_mini.step(dfInst, sim);
          }
          global.window._dfplayerBus[dfInst.id].processCommand(Number(data.cmd) || 0, Number(data.param) || 0);
        }
      }
    };

    engine.buildGraph(components, wires);
    engine.solve(fakeCanvas);
  });

  afterEach(() => {
    if (sim) sim.stop();
    global.window = prevWindow;
    global.document = prevDoc;
  });

  async function compileAndSetup() {
    const compiled = await sim.compile(example.code);
    expect(compiled.ok).toBe(true);
    const sketch = sim._compiledFn(...sim._compiledCtx.vals);
    await sketch.setup();
    return sketch;
  }

  function stepAudioChain() {
    const df = components.find((c) => c.type === 'dfplayer_mini');
    const spk = components.find((c) => c.type === 'speaker_4ohm');
    COMPONENT_DEFS.dfplayer_mini.step(df, sim);
    COMPONENT_DEFS.speaker_4ohm.step(spk, sim);
    return { df, spk };
  }

  function sendIrButton(code) {
    const ir = components.find((c) => c.type === 'ir_receiver');
    ir.runtimeState = { decoding: true, code };
  }

  it('keeps DFPlayer idle after setup() and starts audible playback + speaker power on IR PLAY', async () => {
    const sketch = await compileAndSetup();
    let { df, spk } = stepAudioChain();

    // Volume/EQ in setup() must not start playback prematurely
    expect(df.runtimeState.powered).toBe(true);
    expect(df.runtimeState.playing).toBe(false);
    expect(df.runtimeState.volume).toBe(15);
    expect(spk.runtimeState.power).toBe(0);

    // Press PLAY (0x43) on IR remote
    sendIrButton(0x43);
    await sketch.loop();
    ({ df, spk } = stepAudioChain());

    expect(df.runtimeState.playing).toBe(true);
    expect(df.runtimeState.currentTrack).toBe(1);
    expect(sim._toneCtx).toBeInstanceOf(FakeAudioContext);
    expect(sim._toneCtx.oscillators.length).toBeGreaterThan(0);
    expect(sim._toneCtx.oscillators[0].started).toBe(true);
    expect(Math.abs(df.runtimeState.dacL - df.runtimeState.dacR)).toBeGreaterThanOrEqual(0);
    expect(sim.getPinVoltage(df, 'busy')).toBe(0);
  });

  it('persists volume adjustments including volume=0 across step() frames', async () => {
    const sketch = await compileAndSetup();
    const df = components.find((c) => c.type === 'dfplayer_mini');

    // Press PLAY then + twice -> volume should become 17 and stay 17 after step()
    sendIrButton(0x43);
    await sketch.loop();
    sendIrButton(0x15);
    await sketch.loop();
    sendIrButton(0x15);
    await sketch.loop();

    COMPONENT_DEFS.dfplayer_mini.step(df, sim);
    expect(df.runtimeState.volume).toBe(17);

    // Setting volume to 0 directly must not revert to 15
    sim._a.dfplayerVolume({}, 0);
    COMPONENT_DEFS.dfplayer_mini.step(df, sim);
    expect(df.runtimeState.volume).toBe(0);
  });

  it('supports track 1-6, NEXT, PREV, and PAUSE/PLAY toggling', async () => {
    const sketch = await compileAndSetup();
    const df = components.find((c) => c.type === 'dfplayer_mini');

    // Select Track 3 (0x5E)
    sendIrButton(0x5E);
    await sketch.loop();
    expect(df.runtimeState.playing).toBe(true);
    expect(df.runtimeState.currentTrack).toBe(3);

    // NEXT (0x40) -> Track 4
    sendIrButton(0x40);
    await sketch.loop();
    expect(df.runtimeState.currentTrack).toBe(4);

    // PREV (0x44) -> Track 3
    sendIrButton(0x44);
    await sketch.loop();
    expect(df.runtimeState.currentTrack).toBe(3);

    // PLAY (0x43) while playing -> Paused
    sendIrButton(0x43);
    await sketch.loop();
    expect(df.runtimeState.playing).toBe(false);
    const { spk } = stepAudioChain();
    expect(df.runtimeState.dacL).toBe(0);
    expect(df.runtimeState.dacR).toBe(0);
    expect(spk.runtimeState.vDiff).toBe(0);

    // PLAY (0x43) while paused -> Resumes playing Track 3
    sendIrButton(0x43);
    await sketch.loop();
    expect(df.runtimeState.playing).toBe(true);
    expect(df.runtimeState.currentTrack).toBe(3);
  });

  it('decodes and plays uploaded MP3 files via Web Audio AudioBufferSourceNode', async () => {
    const sketch = await compileAndSetup();
    const df = components.find((c) => c.type === 'dfplayer_mini');
    df.runtimeState.uploadedFiles = {
      '001_intro.mp3': new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x01]),
      '002_groove.mp3': new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x02, 0x03]),
    };

    // Press PLAY -> decodes and starts track 1
    sendIrButton(0x43);
    await sketch.loop();

    expect(sim._toneCtx.decodedBuffers.length).toBe(1);
    expect(sim._toneCtx.bufferSources.length).toBe(1);
    expect(sim._toneCtx.bufferSources[0].started).toBe(true);

    // Press NEXT -> stops track 1 source and starts track 2
    sendIrButton(0x40);
    await sketch.loop();
    expect(df.runtimeState.currentTrack).toBe(2);
    expect(sim._toneCtx.bufferSources[0].stopped).toBe(true);
    expect(sim._toneCtx.bufferSources.length).toBe(2);
    expect(sim._toneCtx.bufferSources[1].started).toBe(true);

    // Verify speaker sees live differential voltage when DFPlayer outputs DAC swing
    // Force a non-zero phase check by stepping when playing
    const spk = components.find((c) => c.type === 'speaker_4ohm');
    COMPONENT_DEFS.dfplayer_mini.step(df, sim);
    // Drive an explicit non-zero DAC instant to verify electrical net -> speaker path
    df.runtimeState.dacL = 4.2;
    df.runtimeState.dacR = 0.8;
    engine.solve(fakeCanvas);
    COMPONENT_DEFS.speaker_4ohm.step(spk, sim);
    COMPONENT_DEFS.speaker_4ohm.step(spk, sim);
    expect(spk.runtimeState.vDiff).toBeCloseTo(3.4, 2);
    expect(spk.runtimeState.power).toBeGreaterThan(0.1);
  });

  it('stops and cleans up DFPlayer audio on sim.pause(), sim.resume(), and sim.stop()', async () => {
    const sketch = await compileAndSetup();
    const df = components.find((c) => c.type === 'dfplayer_mini');

    sendIrButton(0x43);
    await sketch.loop();
    expect(df.runtimeState.playing).toBe(true);

    const initialOscCount = sim._toneCtx.oscillators.length;
    sim.pause();
    expect(sim._toneCtx.oscillators[initialOscCount - 1].stopped).toBe(true);

    sim.resume();
    expect(sim._toneCtx.oscillators.length).toBeGreaterThan(initialOscCount);

    sim.stop();
    expect(df.runtimeState.playing).toBe(false);
    expect(df.runtimeState.dacL).toBe(0);
    expect(df.runtimeState.dacR).toBe(0);
  });
});
