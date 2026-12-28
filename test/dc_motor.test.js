/**
 * test/dc_motor.test.js — DC motor blade animation & drive logic
 * Run: npx vitest run test/dc_motor.test.js
 */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: { COMPONENT_DEFS: {} },
  CircuitCanvas: null,
  EXAMPLE_SKETCHES: [],
  addEventListener() {},
  removeEventListener() {},
};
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

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ') + '};');
  return fn(global.window, global.document);
}

const { DCMotorComponent, L298NComponent, COMPONENT_DEFS } = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/sensors.js',
  'js/components/actuators.js',
], ['DCMotorComponent', 'L298NComponent', 'COMPONENT_DEFS']);

const DEF = COMPONENT_DEFS.dc_motor;

function motor(id = 'm1', overrides = {}) {
  return {
    id,
    type: 'dc_motor',
    x: 0,
    y: 0,
    props: { ...DEF.defaultProps },
    runtimeState: {},
    selected: false,
    ...overrides,
  };
}

function fakeCanvas({ components = [], wires = [], pinMap = {}, sources = {}, grounds = {} } = {}) {
  const engine = {
    getSourceAtPin(instId, pinId) {
      return sources[`${instId}:${pinId}`] || null;
    },
    hasGroundAtPin(instId, pinId) {
      return Boolean(grounds[`${instId}:${pinId}`]);
    },
  };
  return {
    components,
    wires,
    engine,
    _hasStandalonePower: false,
    _getConnectedPinNum(instId, pinId) {
      const key = `${instId}:${pinId}`;
      return key in pinMap ? pinMap[key] : null;
    },
    _getWireTarget(instId, pinId) {
      for (const w of wires) {
        if (w.from.instId === instId && w.from.pinId === pinId) {
          const inst = components.find(c => c.id === w.to.instId);
          return inst ? { inst, pinId: w.to.pinId } : null;
        }
        if (w.to.instId === instId && w.to.pinId === pinId) {
          const inst = components.find(c => c.id === w.from.instId);
          return inst ? { inst, pinId: w.from.pinId } : null;
        }
      }
      return null;
    },
  };
}

function mockCtx() {
  const calls = { fillText: [], arcs: [], rotates: [], bezierCount: 0 };
  const grad = { addColorStop() {} };
  return {
    calls,
    globalAlpha: 1,
    lineCap: 'butt',
    lineWidth: 1,
    fillStyle: '',
    strokeStyle: '',
    font: '',
    textAlign: 'left',
    save() {},
    restore() {},
    translate() {},
    rotate(a) { calls.rotates.push(a); },
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    bezierCurveTo() { calls.bezierCount++; },
    quadraticCurveTo() {},
    arc(x, y, r, s, e, ccw = false) { calls.arcs.push({ x, y, r, s, e, ccw }); },
    rect() {},
    roundRect() {},
    fill() {},
    stroke() {},
    clip() {},
    fillRect() {},
    strokeRect() {},
    setLineDash() {},
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    fillText(t, ...rest) { calls.fillText.push([t, ...rest]); },
    strokeText() {},
  };
}

beforeEach(() => {
  global.window.ArduinoSim = {
    isRunning: true,
    isPaused: false,
    simTime: 0,
    pinStates: {},
    pinModes: {},
  };
  global.window.CircuitCanvas = null;
});

describe('DCMotorComponent — drive & direction logic', () => {
  it('reads PWM duty cycle and digital HIGH from MCU/PLC pins', () => {
    const inst = motor('dc1');
    const cv = fakeCanvas({ components: [inst], pinMap: { 'dc1:in': 9 } });
    global.window.CircuitCanvas = cv;
    const comp = new DCMotorComponent(inst);

    global.window.ArduinoSim.pinModes.pin_9 = 'PWM';
    global.window.ArduinoSim.pinStates.pin_9 = 128;
    comp.update(cv);
    expect(inst.runtimeState.speed).toBeCloseTo(128 / 255, 5);
    expect(inst.runtimeState.rpm).toBe(Math.round((128 / 255) * 3000));
    expect(inst.runtimeState._driveSource).toBe('sim');

    // digitalWrite(9, HIGH) / PLC Q0_0 stores 1 in pinStates
    global.window.ArduinoSim.pinModes.pin_9 = 'OUTPUT';
    global.window.ArduinoSim.pinStates.pin_9 = 1;
    comp.update(cv);
    expect(inst.runtimeState.speed).toBe(1);
    expect(inst.runtimeState.rpm).toBe(3000);
  });

  it('preserves forward and reverse direction from L298N H-bridge', () => {
    const l298 = { id: 'drv', type: 'l298n', runtimeState: {} };
    const dcA = motor('dcA');
    const dcB = motor('dcB');
    const wires = [
      { id: 'w1', from: { instId: 'drv', pinId: 'OUT1' }, to: { instId: 'dcA', pinId: 'in' } },
      { id: 'w2', from: { instId: 'drv', pinId: 'OUT2' }, to: { instId: 'dcA', pinId: 'gnd' } },
      { id: 'w3', from: { instId: 'drv', pinId: 'OUT3' }, to: { instId: 'dcB', pinId: 'in' } },
      { id: 'w4', from: { instId: 'drv', pinId: 'OUT4' }, to: { instId: 'dcB', pinId: 'gnd' } },
    ];
    const cv = fakeCanvas({
      components: [l298, dcA, dcB],
      wires,
      pinMap: {
        'drv:IN1': 8, 'drv:IN2': 9, 'drv:ENA': 10,
        'drv:IN3': 12, 'drv:IN4': 13, 'drv:ENB': 11,
      },
    });
    global.window.CircuitCanvas = cv;
    global.window.ArduinoSim.pinStates = {
      pin_8: 1, pin_9: 0, pin_10: 200,   // Motor A forward
      pin_12: 0, pin_13: 1, pin_11: 150, // Motor B reverse
    };

    new L298NComponent(l298).update(cv);
    new DCMotorComponent(dcA).update(cv);
    new DCMotorComponent(dcB).update(cv);

    expect(dcA.runtimeState.speed).toBeCloseTo(200 / 255, 5);
    expect(dcB.runtimeState.speed).toBeCloseTo(-150 / 255, 5);
    expect(dcA.runtimeState._driveSource).toBe('l298n');
    expect(dcB.runtimeState._driveSource).toBe('l298n');
  });

  it('supports standalone DC supply forward and reversed polarity', () => {
    const inst = motor('dc_bat');
    const cvFwd = fakeCanvas({
      components: [inst],
      sources: { 'dc_bat:in': { type: 'battery', voltage: 9 } },
      grounds: { 'dc_bat:gnd': true },
    });
    const comp = new DCMotorComponent(inst);
    comp.update(cvFwd);
    expect(inst.runtimeState.speed).toBeCloseTo(0.75, 5);
    expect(inst.runtimeState._driveSource).toBe('power');

    const cvRev = fakeCanvas({
      components: [inst],
      sources: { 'dc_bat:gnd': { type: 'battery', voltage: 6 } },
      grounds: { 'dc_bat:in': true },
    });
    comp.update(cvRev);
    expect(inst.runtimeState.speed).toBeCloseTo(-0.5, 5);
    expect(inst.runtimeState._driveSource).toBe('power');
  });

  it('zeroes L298N and sim-driven speed when simulation is stopped', () => {
    const l298 = { id: 'drv', type: 'l298n', runtimeState: { motorA: 0.8 } };
    const dcA = motor('dcA');
    const cv = fakeCanvas({
      components: [l298, dcA],
      wires: [{ id: 'w1', from: { instId: 'drv', pinId: 'OUT1' }, to: { instId: 'dcA', pinId: 'in' } }],
    });
    global.window.ArduinoSim.isRunning = false;

    new L298NComponent(l298).update(cv);
    new DCMotorComponent(dcA).update(cv);

    expect(l298.runtimeState.motorA).toBe(0);
    expect(dcA.runtimeState.speed).toBe(0);
  });
});

describe('dc_motor draw() — blade animation & physics', () => {
  it('renders cleanly at rest with 0 RPM and no direction arrow', () => {
    const inst = motor('m1');
    const ctx = mockCtx();
    expect(() => DEF.draw(ctx, inst, null)).not.toThrow();

    const texts = ctx.calls.fillText.map(t => String(t[0]));
    expect(texts).toContain('0 RPM');
  });

  it('integrates blade angle continuously in forward and reverse without jumping on speed change', () => {
    const inst = motor('m1', { runtimeState: { speed: 0.8, _driveSource: 'sim' } });
    const sim = { isRunning: true, isPaused: false, simTime: 0 };
    const ctx = mockCtx();

    DEF.draw(ctx, inst, sim);
    const a0 = inst.runtimeState._animAngle;

    sim.simTime = 30;
    DEF.draw(ctx, inst, sim);
    const a1 = inst.runtimeState._animAngle;
    expect(a1).toBeGreaterThan(a0);

    // Reverse direction: slows smoothly and eventually reverses angle progression
    inst.runtimeState.speed = -0.8;
    for (let t = 60; t <= 600; t += 30) {
      sim.simTime = t;
      DEF.draw(ctx, inst, sim);
    }
    expect(inst.runtimeState._animSpeed).toBeLessThan(0);
    const beforeRev = inst.runtimeState._animAngle;
    sim.simTime = 630;
    DEF.draw(ctx, inst, sim);
    expect(inst.runtimeState._animAngle).toBeLessThan(beforeRev);

    const texts = ctx.calls.fillText.map(t => String(t[0]));
    expect(texts.some(t => t.startsWith('↺ '))).toBe(true);
  });

  it('spools up from 0 and coasts down smoothly when simulation stops', () => {
    const inst = motor('m1', { runtimeState: { speed: 0, _animSpeed: 0, _driveSource: 'sim' } });
    const sim = { isRunning: true, isPaused: false, simTime: 0 };
    const ctx = mockCtx();

    DEF.draw(ctx, inst, sim);
    expect(inst.runtimeState._animSpeed).toBe(0);

    // Command full speed -> should ramp smoothly rather than snapping to 1.0 in one 30ms frame
    inst.runtimeState.speed = 1.0;
    sim.simTime = 30;
    DEF.draw(ctx, inst, sim);
    expect(inst.runtimeState._animSpeed).toBeGreaterThan(0);
    expect(inst.runtimeState._animSpeed).toBeLessThan(1.0);

    // Settle near 1.0
    for (let t = 60; t <= 900; t += 30) {
      sim.simTime = t;
      DEF.draw(ctx, inst, sim);
    }
    expect(inst.runtimeState._animSpeed).toBeGreaterThan(0.95);

    // Stop simulation (sim === null, _driveSource === 'sim') -> coasts down smoothly
    const preStopSpeed = inst.runtimeState._animSpeed;
    // Advance clock via _lastAnimMs shift to simulate 40ms frame while sim === null
    inst.runtimeState._lastAnimMs -= 40;
    DEF.draw(ctx, inst, null);
    expect(inst.runtimeState._animSpeed).toBeLessThan(preStopSpeed);
    expect(inst.runtimeState._animSpeed).toBeGreaterThan(0);
  });

  it('freezes blade rotation while simulation is paused', () => {
    const inst = motor('m1', { runtimeState: { speed: 0.9, _driveSource: 'sim' } });
    const sim = { isRunning: true, isPaused: false, simTime: 0 };
    const ctx = mockCtx();

    DEF.draw(ctx, inst, sim);
    sim.simTime = 30;
    DEF.draw(ctx, inst, sim);
    const angleBeforePause = inst.runtimeState._animAngle;

    sim.isPaused = true;
    sim.simTime = 200;
    inst.runtimeState._lastAnimMs -= 50;
    DEF.draw(ctx, inst, sim);
    expect(inst.runtimeState._animAngle).toBe(angleBeforePause);
  });

  it('adds swept blur disc and directional tip-vortex arcs at high speed', () => {
    const instLow = motor('mLow', { runtimeState: { speed: 0.1, _animSpeed: 0.1 } });
    const ctxLow = mockCtx();
    DEF.draw(ctxLow, instLow, { isRunning: true, simTime: 0 });
    const tipArcsLow = ctxLow.calls.arcs.filter(a => Math.abs(a.r - 26.2) < 0.05);
    expect(tipArcsLow.length).toBe(0);

    const instHigh = motor('mHigh', { runtimeState: { speed: 0.95, _animSpeed: 0.95 } });
    const ctxHigh = mockCtx();
    DEF.draw(ctxHigh, instHigh, { isRunning: true, simTime: 0 });
    const tipArcsHigh = ctxHigh.calls.arcs.filter(a => Math.abs(a.r - 26.2) < 0.05);
    expect(tipArcsHigh.length).toBe(3);
    expect(tipArcsHigh.every(a => a.ccw === true)).toBe(true); // CW spin -> CCW trailing wake

    const instRev = motor('mRev', { runtimeState: { speed: -0.95, _animSpeed: -0.95 } });
    const ctxRev = mockCtx();
    DEF.draw(ctxRev, instRev, { isRunning: true, simTime: 0 });
    const tipArcsRev = ctxRev.calls.arcs.filter(a => Math.abs(a.r - 26.2) < 0.05);
    expect(tipArcsRev.length).toBe(3);
    expect(tipArcsRev.every(a => a.ccw === false)).toBe(true); // CCW spin -> CW trailing wake
  });
});
