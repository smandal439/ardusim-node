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
  CppTypes: {
    getTypePattern() {
      return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
    },
    getFullTypeRegex() {
      const p = this.getTypePattern();
      return new RegExp(`(?:const\\s+)?(?:unsigned\\s+)?(?:${p})\\s*\\*?\\s*`, 'g');
    },
  },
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

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function(
    'window',
    'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};'
  );
  return fn(global.window, global.document);
}

const {
  CircuitCanvas,
  COMPONENT_DEFS,
  COMPONENT_CATALOG,
  ComponentSvg,
  GuideManagerData,
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/passive.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/sensors.js',
  'js/components/component-svg.js',
  'js/guide.js',
  'js/canvas.js',
], ['CircuitCanvas', 'COMPONENT_DEFS', 'COMPONENT_CATALOG', 'ComponentSvg', 'GuideManagerData']);

const { ArduinoSimulator } = loadScripts([
  'js/simulator.js',
  'js/libraries/serial.js',
  'js/libraries/wire.js',
  'js/libraries/liquidcrystal.js',
  'js/libraries/liquidcrystal_i2c.js',
  'js/libraries/adafruit_ssd1306.js',
  'js/libraries/ccs811.js',
  'js/libraries/pulsesensor.js',
  'js/libraries/max3010x.js',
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

describe('Gas, Heartbeat & Oximeter Sensors', () => {
  afterEach(() => {
    if (global.window.ArduinoSim) {
      try { global.window.ArduinoSim.stop(); } catch {}
    }
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  const NEW_AND_SURFACED_IDS = [
    'mq2_gas',
    'mq3_gas',
    'mq7_gas',
    'mq135_gas',
    'ccs811',
    'pulse_sensor',
    'max30102',
    'max30100',
  ];

  it('registers all gas, heartbeat, and oximeter sensors in catalog, defs, SVG previews, and guide', () => {
    const sensorsCat = COMPONENT_CATALOG.find(g => g.category === 'Sensors');
    expect(sensorsCat).toBeDefined();

    for (const id of NEW_AND_SURFACED_IDS) {
      expect(sensorsCat.ids).toContain(id);
      expect(COMPONENT_DEFS[id], `COMPONENT_DEFS.${id}`).toBeDefined();
      const svg = ComponentSvg.getSvg(id);
      expect(svg).toContain('<svg');
      expect(svg).toContain('comp-svg-preview');
      expect(ComponentSvg.getBadge(id)).toBeTruthy();
      expect(GuideManagerData.GUIDE_COMPONENTS[id], `Guide entry for ${id}`).toBeDefined();
      expect(GuideManagerData.GUIDE_COMPONENTS[id].exampleId).toBeTruthy();
    }
  });

  it('uses standard 17px breadboard pitch across pins on new sensor modules', () => {
    const pitchSpecs = [
      { id: 'mq3_gas', xs: [8.5, 25.5, 42.5, 59.5] },
      { id: 'mq7_gas', xs: [8.5, 25.5, 42.5, 59.5] },
      { id: 'mq135_gas', xs: [8.5, 25.5, 42.5, 59.5] },
      { id: 'ccs811', xs: [8.5, 25.5, 42.5, 59.5, 76.5] },
      { id: 'pulse_sensor', xs: [17, 34, 51] },
      { id: 'max30102', xs: [8.5, 25.5, 42.5, 59.5, 76.5] },
      { id: 'max30100', xs: [8.5, 25.5, 42.5, 59.5, 76.5] },
    ];
    for (const spec of pitchSpecs) {
      const def = COMPONENT_DEFS[spec.id];
      expect(def.pins.map(p => p.x)).toEqual(spec.xs);
    }
  });

  it.each([
    { file: 'mq2_gas_sensor.json', type: 'mq2_gas', lowVal: 200, highVal: 780, expectAlertText: 'ALERT' },
    { file: 'mq3_alcohol_sensor.json', type: 'mq3_gas', lowVal: 100, highVal: 680, expectAlertText: 'ALCOHOL DETECTED' },
    { file: 'mq7_co_gas_sensor.json', type: 'mq7_gas', lowVal: 80, highVal: 720, expectAlertText: 'DANGER: CO ALERT!' },
    { file: 'mq135_air_quality_sensor.json', type: 'mq135_gas', lowVal: 120, highVal: 820, expectAlertText: 'Hazardous' },
  ])('reads analog A0 and comparator D0 outputs for $type', async (c) => {
    const { ex, cc, sim, logs } = setupRigFromExample(c.file);
    const sensor = cc.components.find(comp => comp.type === c.type);
    expect(sensor).toBeDefined();

    const compiled = await sim.compile(ex.code);
    expect(compiled.ok, `${c.file} compile failed: ${compiled.error}`).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    sim.isRunning = true;

    await sketch.setup();

    sensor.runtimeState.gasLevel = c.lowVal;
    cc.updateSimState(sim.pinStates);
    await sketch.loop();
    expect(logs.join('')).not.toContain(c.expectAlertText);

    logs.length = 0;
    sensor.runtimeState.gasLevel = c.highVal;
    cc.updateSimState(sim.pinStates);
    await sketch.loop();
    expect(logs.join('')).toContain(c.expectAlertText);
  }, 10000);

  it('runs CCS811 example and updates eCO2 / TVOC values dynamically', async () => {
    const { ex, cc, sim, logs } = setupRigFromExample('ccs811_air_quality_sensor.json');
    const ccs = cc.components.find(c => c.type === 'ccs811');
    expect(ccs).toBeDefined();

    const compiled = await sim.compile(ex.code);
    expect(compiled.ok, compiled.error).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    sim.isRunning = true;

    await sketch.setup();
    await sketch.loop();
    expect(logs.join('')).toContain('eCO2: 450 ppm | TVOC: 15 ppb');

    logs.length = 0;
    ccs.runtimeState.eco2 = 1650;
    ccs.runtimeState.tvoc = 240;
    await sketch.loop();
    expect(logs.join('')).toContain('eCO2: 1650 ppm | TVOC: 240 ppb');
  });

  it('generates realistic PPG beat waveform on pulse_sensor and detects beats in example', async () => {
    const { ex, cc, sim, logs } = setupRigFromExample('pulse_heartbeat_sensor.json');
    const ps = cc.components.find(c => c.type === 'pulse_sensor');
    expect(ps).toBeDefined();

    // Sample across one 72 BPM cycle (833.3 ms)
    const samples = [];
    for (let t = 0; t <= 840; t += 20) {
      samples.push(global.window.ArduSimSensors.computePulseSignal(ps, t).signal);
    }
    expect(Math.max(...samples)).toBeGreaterThan(800);
    expect(Math.min(...samples)).toBeLessThan(520);

    // When finger is removed, signal settles flat
    ps.runtimeState.finger = 0;
    expect(global.window.ArduSimSensors.computePulseSignal(ps, 120).beat).toBe(false);
    ps.runtimeState.finger = 1;

    const compiled = await sim.compile(ex.code);
    expect(compiled.ok, compiled.error).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    sim.isRunning = true;

    await sketch.setup();
    // Step simTime in 20ms increments over ~2 seconds so sketch detects consecutive beats
    for (let step = 0; step < 100; step++) {
      sim.simTime = step * 20;
      cc.updateSimState(sim.pinStates);
      await sketch.loop();
    }
    const text = logs.join('');
    expect(text).toContain('Beat! BPM:');
  });

  it('runs PulseSensorPlayground library sketches against placed pulse_sensor', async () => {
    const { cc, sim } = setupRigFromExample('pulse_heartbeat_sensor.json');
    const ps = cc.components.find(c => c.type === 'pulse_sensor');
    ps.runtimeState.bpm = 84;

    const code = `
      #include <PulseSensorPlayground.h>
      PulseSensorPlayground pulseSensor;
      void setup() {
        Serial.begin(115200);
        pulseSensor.analogInput(A0);
        pulseSensor.setThreshold(550);
        if (pulseSensor.begin()) Serial.println("PS_OK");
      }
      void loop() {
        Serial.println(pulseSensor.getBeatsPerMinute());
      }
    `;
    const logs = [];
    sim._serialLog = (t) => logs.push(String(t));
    const compiled = await sim.compile(code);
    expect(compiled.ok, compiled.error).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    await sketch.setup();
    await sketch.loop();
    expect(logs.join('')).toContain('PS_OK');
    expect(logs.join('')).toContain('84');
  });

  it('runs MAX30102 oximeter example with SpO2, BPM, and finger-off detection', async () => {
    const { ex, cc, sim, logs } = setupRigFromExample('max30102_oximeter_sensor.json');
    const ox = cc.components.find(c => c.type === 'max30102');
    expect(ox).toBeDefined();

    const compiled = await sim.compile(ex.code);
    expect(compiled.ok, compiled.error).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    sim.isRunning = true;

    await sketch.setup();
    await sketch.loop();
    expect(logs.join('')).toContain('BPM=75 | SpO2=98%');

    // Remove finger
    logs.length = 0;
    ox.runtimeState.finger = 0;
    await sketch.loop();
    expect(logs.join('')).toContain('No finger detected');
  });

  it('runs MAX30100 PulseOximeter example with beat callbacks, BPM, and SpO2', async () => {
    const { ex, cc, sim, logs } = setupRigFromExample('max30100_oximeter_sensor.json');
    const ox = cc.components.find(c => c.type === 'max30100');
    expect(ox).toBeDefined();

    const compiled = await sim.compile(ex.code);
    expect(compiled.ok, compiled.error).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    const sketch = fn(...vals);
    sim.isRunning = true;

    await sketch.setup();
    for (let i = 0; i < 20; i++) {
      sim.simTime = i * 50;
      await sketch.loop();
    }
    const text = logs.join('');
    expect(text).toContain('Beat!');
    expect(text).toContain('Heart rate: 72.0 bpm / SpO2: 97%');
  });
});
