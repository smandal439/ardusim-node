/**
 * test/sensors_pack_8.test.js — tests for the 8 new sensors, libraries, and examples:
 *   1. tds_sensor       (TDS / Water Quality Sensor)
 *   2. sound_sensor     (Sound / Microphone KY-037 / MAX4466)
 *   3. tcs34725         (TCS34725 RGB Color Sensor I2C)
 *   4. hall_sensor      (Hall Effect Magnetic Sensor A3144 / KY-003)
 *   5. ttp223_touch     (Capacitive Touch Sensor TTP223)
 *   6. acs712           (ACS712 Hall Current Sensor 5A / 20A / 30A)
 *   7. vibration_sensor (SW-420 Vibration & Tilt Sensor)
 *   8. mpu9250          (MPU-9250 9-DOF IMU & Magnetometer)
 */
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: { COMPONENT_DEFS: {} },
  ArduinoSim: null,
  CircuitCanvas: null,
  OutputPanel: null,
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
  const fn = new Function(
    'window',
    'document',
    `${code}\n;return {${names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ')}};`
  );
  return fn(global.window, global.document);
}

const {
  CircuitCanvas,
  COMPONENT_DEFS,
  COMPONENT_CATALOG,
  ComponentSvg,
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/power.js',
  'js/components/passive.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/sensors.js',
  'js/components/component-svg.js',
  'js/canvas.js',
], ['CircuitCanvas', 'COMPONENT_DEFS', 'COMPONENT_CATALOG', 'ComponentSvg']);

const { ArduinoSimulator } = loadScripts([
  'js/simulator.js',
  'js/libraries/serial.js',
  'js/libraries/wire.js',
  'js/libraries/adafruit_tcs34725.js',
  'js/libraries/mpu9250.js',
], ['ArduinoSimulator']);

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
    width: 900, height: 600, style: {}, parentElement: null,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
  };
  const wrapperEl = {
    clientWidth: 900, clientHeight: 600,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
  };
  return { canvasEl, wrapperEl, ctx };
}

function setupRigFromExample(exampleFile) {
  const ex = JSON.parse(readSrc(path.join('Examples', exampleFile)));
  const { canvasEl, wrapperEl, ctx } = makeCanvasStub();
  const cc = new CircuitCanvas(canvasEl, wrapperEl);
  cc.deserialize(ex.circuit);
  const sim = new ArduinoSimulator();
  const logs = [];
  sim._serialLog = (txt) => logs.push(String(txt));
  global.window.ArduinoSim = sim;
  global.window.CircuitCanvas = cc;
  return { ex, cc, sim, ctx, logs };
}

describe('8 New Sensors Pack, Libraries, and Examples', () => {
  afterEach(() => {
    if (global.window.ArduinoSim) {
      try { global.window.ArduinoSim.stop(); } catch (_) {}
    }
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  const SENSOR_IDS = [
    'tds_sensor',
    'sound_sensor',
    'tcs34725',
    'hall_sensor',
    'ttp223_touch',
    'acs712',
    'vibration_sensor',
    'mpu9250',
  ];

  const EXAMPLE_FILES = [
    'tds_water_quality_sensor.json',
    'sound_clap_switch_ky037.json',
    'tcs34725_rgb_color_sensor.json',
    'hall_magnetic_sensor.json',
    'ttp223_capacitive_touch.json',
    'acs712_current_sensor.json',
    'sw420_vibration_alarm.json',
    'mpu9250_9dof_compass.json',
  ];

  it('registers all 8 sensors in COMPONENT_DEFS, COMPONENT_CATALOG, and ComponentSvg', () => {
    const sensorCat = COMPONENT_CATALOG.find(c => c.category === 'Sensors');
    expect(sensorCat).toBeDefined();

    for (const id of SENSOR_IDS) {
      expect(COMPONENT_DEFS[id]).toBeDefined();
      expect(sensorCat.ids).toContain(id);
      const svg = ComponentSvg.getSvg(id);
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');
      expect(ComponentSvg.getBadge(id)).toBeTruthy();
    }
  });

  it('validates all 8 example circuits have valid pinIds and draw cleanly', () => {
    for (const file of EXAMPLE_FILES) {
      const { ex, cc, ctx } = setupRigFromExample(file);
      expect(ex.id).toBeTruthy();
      expect(ex.code).toContain('void setup()');
      expect(ex.code).toContain('void loop()');

      for (const comp of cc.components) {
        const def = COMPONENT_DEFS[comp.type];
        expect(def, `Missing def for ${comp.type} in ${file}`).toBeDefined();
        def.draw(ctx, comp, { isRunning: true, pinStates: {} });
      }
      for (const w of cc.wires) {
        const c1 = cc.components.find(c => c.id === w.from.instId);
        const c2 = cc.components.find(c => c.id === w.to.instId);
        expect(c1, `Missing wire from ${w.from.instId} in ${file}`).toBeDefined();
        expect(c2, `Missing wire to ${w.to.instId} in ${file}`).toBeDefined();
        const pins1 = COMPONENT_DEFS[c1.type].pins.map(p => p.id);
        const pins2 = COMPONENT_DEFS[c2.type].pins.map(p => p.id);
        expect(pins1, `Bad pin ${w.from.pinId} on ${c1.type} in ${file}`).toContain(w.from.pinId);
        expect(pins2, `Bad pin ${w.to.pinId} on ${c2.type} in ${file}`).toContain(w.to.pinId);
      }
    }
  });

  async function runCompiledSketch(cc, sim, code) {
    const compiled = await sim.compile(code);
    expect(compiled.ok, `compile failed: ${compiled.error}`).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    sim.isRunning = true;
    await sketch.setup();
    cc.updateSimState(sim.pinStates);
    await sketch.loop();
    return sketch;
  }

  it('simulates TDS analog conversion accurately with temperature compensation', async () => {
    const { cc, ex, sim, logs } = setupRigFromExample('tds_water_quality_sensor.json');
    const s1 = cc.components.find(c => c.type === 'tds_sensor');
    s1.props.tds = 750;
    s1.runtimeState = { tds: 750, waterTemp: 25 };

    cc.updateSimState();
    const rawAdc = cc._readAnalogInput('b1', 'A0');
    expect(rawAdc).toBeGreaterThan(280);
    expect(rawAdc).toBeLessThan(450);

    await runCompiledSketch(cc, sim, ex.code);
    const out = logs.join('');
    expect(out).toContain('TDS:');
    expect(out).toContain('POOR');
  });

  it('reads KY-037 sound sensor analog A0 and comparator D0 across threshold', async () => {
    const { cc, ex, sim, logs } = setupRigFromExample('sound_clap_switch_ky037.json');
    const s1 = cc.components.find(c => c.type === 'sound_sensor');
    s1.runtimeState = { soundLevel: 200, threshold: 550 };
    expect(cc._readAnalogInput('b1', 'A0')).toBe(200);
    expect(cc._readDigitalInput('b1', 'D2')).toBe(0);

    s1.runtimeState = { soundLevel: 760, threshold: 550 };
    expect(cc._readAnalogInput('b1', 'A0')).toBe(760);
    expect(cc._readDigitalInput('b1', 'D2')).toBe(1);

    await runCompiledSketch(cc, sim, ex.code);
    expect(logs.join('')).toContain('CLAP DETECTED!');
  });

  it('compiles and runs Adafruit_TCS34725 I2C getRawData/getRGB color sketch', async () => {
    const { cc, ex, sim, logs } = setupRigFromExample('tcs34725_rgb_color_sensor.json');
    const s1 = cc.components.find(c => c.type === 'tcs34725');
    s1.runtimeState = { red: 200, green: 100, blue: 50, clear: 400 };

    await runCompiledSketch(cc, sim, ex.code);
    const out = logs.join('');
    expect(out).toContain('RGB: (200, 100, 50)');
  });

  it('reads Hall magnetic sensor and SW-420 vibration sensor digital outputs', async () => {
    const hallRig = setupRigFromExample('hall_magnetic_sensor.json');
    const hs = hallRig.cc.components.find(c => c.type === 'hall_sensor');
    hs.runtimeState = { gauss: 0, threshold: 120, magnet: 0 };
    expect(hallRig.cc._readDigitalInput('b1', 'D2')).toBe(0);
    hs.runtimeState = { gauss: 220, threshold: 120, magnet: 0 };
    expect(hallRig.cc._readDigitalInput('b1', 'D2')).toBe(1);
    await runCompiledSketch(hallRig.cc, hallRig.sim, hallRig.ex.code);
    expect(hallRig.logs.join('')).toContain('MAGNET DETECTED!');

    const vibRig = setupRigFromExample('sw420_vibration_alarm.json');
    const vs = vibRig.cc.components.find(c => c.type === 'vibration_sensor');
    vs.runtimeState = { vibration: 10, threshold: 40 };
    expect(vibRig.cc._readDigitalInput('b1', 'D2')).toBe(0);
    vs.runtimeState = { vibration: 75, threshold: 40 };
    expect(vibRig.cc._readDigitalInput('b1', 'D2')).toBe(1);
    await runCompiledSketch(vibRig.cc, vibRig.sim, vibRig.ex.code);
    expect(vibRig.logs.join('')).toContain('VIBRATION ALERT!');
  });

  it('supports TTP223 capacitive touch digital read and latching state', async () => {
    const { cc, ex, sim, logs } = setupRigFromExample('ttp223_capacitive_touch.json');
    const tp = cc.components.find(c => c.type === 'ttp223_touch');
    tp.runtimeState = { touched: 0, latchMode: 0 };
    expect(cc._readDigitalInput('b1', 'D2')).toBe(0);

    tp.runtimeState.touched = 1;
    expect(cc._readDigitalInput('b1', 'D2')).toBe(1);

    await runCompiledSketch(cc, sim, ex.code);
    expect(logs.join('')).toContain('Lamp: ON');
  });

  it('measures real 1.20A series current through ACS712 IP+/IP- and computes proportional ADC', async () => {
    const { cc, ex, sim, logs } = setupRigFromExample('acs712_current_sensor.json');
    const acs = cc.components.find(c => c.type === 'acs712');
    cc.engine?.solve?.();
    cc.updateSimState();

    // 12V / 10 ohm = 1.20 A -> OUT = 2.5 + 1.2 * 0.185 = 2.722 V -> ADC ~557
    expect(acs.runtimeState.measuredCurrentA).toBeCloseTo(1.2, 1);
    const adc = cc._readAnalogInput('b1', 'A0');
    expect(adc).toBeGreaterThan(550);
    expect(adc).toBeLessThan(565);

    await runCompiledSketch(cc, sim, ex.code);
    expect(logs.join('')).toContain('1.2');
  });

  it('compiles and runs MPU9250 9-DOF IMU & Magnetometer compass heading sketch', async () => {
    const { cc, ex, sim, logs } = setupRigFromExample('mpu9250_9dof_compass.json');
    const imu = cc.components.find(c => c.type === 'mpu9250');
    imu.runtimeState = { heading: 5, accelX: 0.25, accelY: 0, accelZ: 9.81, gyroZ: 12 };

    await runCompiledSketch(cc, sim, ex.code);
    const out = logs.join('');
    expect(out).toContain('Heading: 5.0 deg');
    expect(sim.pinStates?.pin_9).toBeGreaterThan(0);
  });
});
