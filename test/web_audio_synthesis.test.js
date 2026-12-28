import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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
  linearRampToValueAtTime(val, time) {
    this.value = val;
    this.calls.push({ method: 'linearRampToValueAtTime', val, time });
  }
  setTargetAtTime(val, time, timeConstant) {
    this.value = val;
    this.calls.push({ method: 'setTargetAtTime', val, time, timeConstant });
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
  disconnect(target) {
    if (target) {
      const idx = this.connections.indexOf(target);
      if (idx !== -1) this.connections.splice(idx, 1);
    } else {
      this.connections = [];
    }
  }
}

class FakeOscillatorNode extends FakeAudioNode {
  constructor() {
    super();
    this.type = 'sine';
    this.frequency = new FakeAudioParam(440);
    this.started = false;
    this.stopped = false;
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

class FakeGainNode extends FakeAudioNode {
  constructor(initial = 1) {
    super();
    this.gain = new FakeAudioParam(initial);
  }
}

class FakeAudioContext {
  constructor() {
    this.state = 'suspended';
    this.currentTime = 0.5;
    this.destination = new FakeAudioNode();
    this.oscillators = [];
    this.gains = [];
  }
  createOscillator() {
    const osc = new FakeOscillatorNode();
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    const gain = new FakeGainNode(1);
    this.gains.push(gain);
    return gain;
  }
  async resume() {
    this.state = 'running';
  }
}

describe('Web Audio Synthesis & Buzzer Real-Time Output', () => {
  let prevWindow, prevDoc, prevLocalStorage;
  let ArduinoSimulator, COMPONENT_DEFS;

  beforeEach(() => {
    prevWindow = global.window;
    prevDoc = global.document;
    prevLocalStorage = global.localStorage;

    const storage = {};
    global.localStorage = {
      getItem: (k) => storage[k] ?? null,
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: (k) => { delete storage[k]; },
      clear: () => { Object.keys(storage).forEach(k => delete storage[k]); },
    };

    const listeners = {};
    global.window = {
      AudioContext: FakeAudioContext,
      webkitAudioContext: FakeAudioContext,
      localStorage: global.localStorage,
      addEventListener(type, fn, opts) {
        listeners[type] = listeners[type] || [];
        listeners[type].push({ fn, opts });
      },
      removeEventListener(type, fn) {
        if (!listeners[type]) return;
        listeners[type] = listeners[type].filter(item => item.fn !== fn);
      },
      _emitWindow(type, ev) {
        (listeners[type] || []).forEach(item => item.fn(ev));
      },
      CircuitCanvas: null,
      ArduinoComponents: { COMPONENT_DEFS: {} },
    };

    global.document = {
      addEventListener: global.window.addEventListener.bind(global.window),
      removeEventListener: global.window.removeEventListener.bind(global.window),
      getElementById: () => null,
      createElement: () => ({ style: {}, getContext: () => null }),
    };

    const simSrc = readSrc('js/simulator.js');
    const elecSrc = readSrc('js/electrical.js');
    const baseSrc = readSrc('js/components/base.js');
    const outSrc = readSrc('js/components/output.js');

    const envFn = new Function('window', 'document', 'localStorage', `
      ${elecSrc}
      ${baseSrc}
      ${outSrc}
      ${simSrc}
      return { ArduinoSimulator, ElectricalEngine, COMPONENT_DEFS, getComponentClass };
    `);

    const result = envFn(global.window, global.document, global.localStorage);
    ArduinoSimulator = result.ArduinoSimulator;
    COMPONENT_DEFS = result.COMPONENT_DEFS;
    global.window._testElectricalEngine = result.ElectricalEngine;
    global.window._testGetComponentClass = result.getComponentClass;
  });

  afterEach(() => {
    global.window = prevWindow;
    global.document = prevDoc;
    global.localStorage = prevLocalStorage;
  });

  it('initializes simulator audio state with volume, mute and master gain', () => {
    const sim = new ArduinoSimulator();
    expect(sim.audioVolume).toBe(0.3);
    expect(sim.audioMuted).toBe(false);

    sim._initAudio();
    expect(sim._toneCtx).toBeInstanceOf(FakeAudioContext);
    expect(sim._masterGainNode).toBeInstanceOf(FakeGainNode);
    expect(sim._masterGainNode.connections).toContain(sim._toneCtx.destination);
    expect(sim._masterGainNode.gain.value).toBe(0.3);
  });

  it('resumes suspended AudioContext on user interaction unlock', async () => {
    const sim = new ArduinoSimulator();
    sim._initAudio();
    expect(sim._toneCtx.state).toBe('suspended');

    global.window._emitWindow('click', { type: 'click' });
    // allow microtask
    await Promise.resolve();
    expect(sim._toneCtx.state).toBe('running');
  });

  it('adjusts audio volume and master gain smoothly with clamping', () => {
    const sim = new ArduinoSimulator();
    sim._initAudio();

    sim.setAudioVolume(0.75);
    expect(sim.audioVolume).toBe(0.75);
    expect(global.localStorage.getItem('ardusim_audio_volume')).toBe('0.75');

    const lastCall = sim._masterGainNode.gain.calls.slice(-1)[0];
    expect(lastCall.method).toBe('setTargetAtTime');
    expect(lastCall.val).toBe(0.75);

    // Clamping checks
    sim.setAudioVolume(1.8);
    expect(sim.audioVolume).toBe(1.0);
    sim.setAudioVolume(-0.5);
    expect(sim.audioVolume).toBe(0.0);
  });

  it('toggles audio mute and updates master gain to 0 without losing volume setting', () => {
    const sim = new ArduinoSimulator();
    sim._initAudio();
    sim.setAudioVolume(0.6);

    const isMuted = sim.toggleAudioMute();
    expect(isMuted).toBe(true);
    expect(sim.audioMuted).toBe(true);
    expect(sim.audioVolume).toBe(0.6); // volume preserved
    expect(global.localStorage.getItem('ardusim_audio_muted')).toBe('1');

    let lastCall = sim._masterGainNode.gain.calls.slice(-1)[0];
    expect(lastCall.val).toBe(0);

    // Unmute restores volume
    sim.toggleAudioMute();
    expect(sim.audioMuted).toBe(false);
    lastCall = sim._masterGainNode.gain.calls.slice(-1)[0];
    expect(lastCall.val).toBe(0.6);
  });

  it('plays square-wave tone with soft attack and decay envelope ramping', () => {
    const sim = new ArduinoSimulator();
    sim._initAudio();

    sim._startTone('pin_8', 880);
    expect(sim.isToneActive('pin_8')).toBe(true);
    expect(sim.getActiveToneFreq('pin_8')).toBe(880);

    const oscEntry = sim._toneOscillators['pin_8'];
    expect(oscEntry).toBeDefined();
    expect(oscEntry.osc.type).toBe('square');
    expect(oscEntry.osc.frequency.value).toBe(880);
    expect(oscEntry.osc.started).toBe(true);
    expect(oscEntry.gain.connections).toContain(sim._masterGainNode);

    // Check soft attack ramp
    const attackCalls = oscEntry.gain.gain.calls;
    expect(attackCalls.some(c => c.method === 'exponentialRampToValueAtTime')).toBe(true);

    // Stop tone triggers soft decay ramp
    sim._stopTone('pin_8');
    expect(sim.isToneActive('pin_8')).toBe(false);
    expect(sim.getActiveToneFreq('pin_8')).toBe(0);
    expect(oscEntry.osc.stopped).toBe(true);
  });

  it('cleans up all oscillators, timers, and active tones on sim stop and reset', () => {
    const sim = new ArduinoSimulator();
    sim._initAudio();

    sim._startTone('pin_8', 440);
    sim._startTone('pin_9', 523);
    sim._toneTimers['pin_8'] = setTimeout(() => {}, 5000);

    expect(sim.isToneActive(8)).toBe(true);
    expect(sim.isToneActive(9)).toBe(true);

    sim._stopAllTones();
    expect(sim.isToneActive(8)).toBe(false);
    expect(sim.isToneActive(9)).toBe(false);
    expect(Object.keys(sim._toneOscillators).length).toBe(0);
    expect(Object.keys(sim._activeTones).length).toBe(0);
    expect(Object.keys(sim._toneTimers).length).toBe(0);
  });

  it('buzzer component definition supports auto, active, and passive modes and renders acoustic waves', () => {
    const buzzerDef = COMPONENT_DEFS['buzzer'];
    expect(buzzerDef).toBeDefined();
    expect(buzzerDef.defaultProps.frequency).toBe(2300);
    expect(buzzerDef.defaultProps.mode).toBe('auto');

    const modeProp = buzzerDef.interactive.find(p => p.field === 'mode');
    expect(modeProp).toBeDefined();
    expect(modeProp.options.some(o => o.value === 'active')).toBe(true);
    expect(modeProp.options.some(o => o.value === 'passive')).toBe(true);

    // Test draw routine with simulated canvas context
    const arcCalls = [];
    const textCalls = [];
    const fakeCtx = {
      save() {},
      restore() {},
      translate() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      fill() {},
      arc(x, y, r, s, e) { arcCalls.push({ x, y, r, s, e }); },
      fillText(text, x, y) { textCalls.push({ text, x, y }); },
      set strokeStyle(v) {},
      set fillStyle(v) {},
      set lineWidth(v) {},
      set font(v) {},
      set textAlign(v) {},
    };

    const inst = {
      id: 'buzzer_1',
      x: 100,
      y: 100,
      runtimeState: { active: true, frequency: 1760 },
      props: { frequency: 1760, mode: 'auto' },
    };

    buzzerDef.draw(fakeCtx, inst, { simTime: 1200 });

    // Verify acoustic ripple arcs and frequency badge were drawn
    expect(arcCalls.length).toBeGreaterThan(4);
    expect(textCalls.some(t => t.text === '1.8k' || t.text === '1760')).toBe(true);
  });

  it('produces Web Audio sound when DC is applied to buzzer in auto/active mode and stays silent in passive mode', () => {
    const sim = new ArduinoSimulator();
    global.window.ArduinoSim = sim;

    const ElectricalEngine = global.window._testElectricalEngine;
    const getComponentClass = global.window._testGetComponentClass;
    const BuzzerClass = getComponentClass('buzzer');
    expect(BuzzerClass).toBeDefined();

    const pwr = { id: 'pwr_1', type: 'power_5v', props: {}, runtimeState: {} };
    const buz = { id: 'buz_1', type: 'buzzer', props: { frequency: 3650, mode: 'auto' }, runtimeState: {} };
    const components = [pwr, buz];
    const wires = [
      { id: 'w1', from: { instId: 'pwr_1', pinId: 'vcc' }, to: { instId: 'buz_1', pinId: 'vcc' } },
      { id: 'w2', from: { instId: 'pwr_1', pinId: 'gnd' }, to: { instId: 'buz_1', pinId: 'gnd' } },
    ];

    const engine = new ElectricalEngine();
    const fakeCanvas = { components, wires, engine, _pinToNumber: () => null };
    global.window.CircuitCanvas = fakeCanvas;

    engine.buildGraph(components, wires);
    engine.solve(fakeCanvas);

    const comp = new BuzzerClass(buz);
    comp.canvas = fakeCanvas;
    comp.update(fakeCanvas);

    expect(buz.runtimeState.active).toBe(true);
    expect(buz.runtimeState.frequency).toBe(3650);
    expect(sim._toneOscillators['comp_buz_1']).toBeDefined();
    expect(sim._toneOscillators['comp_buz_1'].freq).toBe(3650);

    // Switching to passive mode stops DC audio output
    buz.props.mode = 'passive';
    comp.update(fakeCanvas);
    expect(buz.runtimeState.frequency).toBe(0);
    expect(sim._toneOscillators['comp_buz_1']).toBeUndefined();

    // Switching to active mode resumes DC audio output
    buz.props.mode = 'active';
    comp.update(fakeCanvas);
    expect(buz.runtimeState.frequency).toBe(3650);
    expect(sim._toneOscillators['comp_buz_1']).toBeDefined();
  });

  it('sounds buzzer on MCU GPIO DC HIGH while running and silences on sim.stop()', () => {
    const sim = new ArduinoSimulator();
    sim.isRunning = true;
    sim.pinModes['pin_12'] = 'OUTPUT';
    sim.pinStates['pin_12'] = 1;
    global.window.ArduinoSim = sim;

    const ElectricalEngine = global.window._testElectricalEngine;
    const BuzzerClass = global.window._testGetComponentClass('buzzer');

    const esp = { id: 'esp_1', type: 'esp32_devkit_v1', props: {}, runtimeState: {} };
    const buz = { id: 'buz_1', type: 'buzzer', props: { frequency: 3650, mode: 'auto' }, runtimeState: {} };
    const components = [esp, buz];
    const wires = [
      { id: 'w1', from: { instId: 'esp_1', pinId: 'D12' }, to: { instId: 'buz_1', pinId: 'vcc' } },
      { id: 'w2', from: { instId: 'esp_1', pinId: 'GND1' }, to: { instId: 'buz_1', pinId: 'gnd' } },
    ];

    const engine = new ElectricalEngine();
    const fakeCanvas = {
      components,
      wires,
      engine,
      _pinToNumber: (id) => (id === 'D12' ? 12 : null),
    };
    global.window.CircuitCanvas = fakeCanvas;

    engine.buildGraph(components, wires);
    engine.solve(fakeCanvas);

    const comp = new BuzzerClass(buz);
    comp.canvas = fakeCanvas;
    comp.update(fakeCanvas);

    expect(buz.runtimeState.active).toBe(true);
    expect(buz.runtimeState.frequency).toBe(3650);
    expect(sim._toneOscillators['comp_buz_1']).toBeDefined();

    // Stopping simulation stops audio and prevents re-triggering from latched pinStates
    sim.stop();
    expect(sim._toneOscillators['comp_buz_1']).toBeUndefined();
    engine.solve(fakeCanvas);
    comp.update(fakeCanvas);
    expect(sim._toneOscillators['comp_buz_1']).toBeUndefined();
  });

  it('tracks MCU tone() frequency without starting a duplicate component oscillator', () => {
    const sim = new ArduinoSimulator();
    sim.isRunning = true;
    sim.pinModes['pin_8'] = 'OUTPUT';
    global.window.ArduinoSim = sim;

    const ElectricalEngine = global.window._testElectricalEngine;
    const BuzzerClass = global.window._testGetComponentClass('buzzer');

    const uno = { id: 'uno_1', type: 'arduino_uno', props: {}, runtimeState: {} };
    const buz = { id: 'buz_1', type: 'buzzer', props: { frequency: 2300, mode: 'passive' }, runtimeState: {} };
    const components = [uno, buz];
    const wires = [
      { id: 'w1', from: { instId: 'uno_1', pinId: 'D8' }, to: { instId: 'buz_1', pinId: 'vcc' } },
      { id: 'w2', from: { instId: 'uno_1', pinId: 'GND' }, to: { instId: 'buz_1', pinId: 'gnd' } },
    ];

    const engine = new ElectricalEngine();
    const fakeCanvas = {
      components,
      wires,
      engine,
      _pinToNumber: (id) => (id === 'D8' ? 8 : null),
    };
    global.window.CircuitCanvas = fakeCanvas;

    sim._startTone('pin_8', 440);
    engine.buildGraph(components, wires);
    engine.solve(fakeCanvas);

    const comp = new BuzzerClass(buz);
    comp.canvas = fakeCanvas;
    comp.update(fakeCanvas);

    expect(buz.runtimeState.active).toBe(true);
    expect(buz.runtimeState.frequency).toBe(440);
    expect(sim._toneOscillators['pin_8']).toBeDefined();
    expect(sim._toneOscillators['comp_buz_1']).toBeUndefined();
  });
});
