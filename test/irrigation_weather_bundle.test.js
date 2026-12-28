import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupEnv() {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    ArduinoSim: { isRunning: true, pinStates: {}, pinModes: {} },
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

  const files = [
    'js/electrical.js',
    'js/components/base.js',
    'js/components/component-svg.js',
    'js/components/boards.js',
    'js/components/input.js',
    'js/components/output.js',
    'js/components/power.js',
    'js/components/passive.js',
    'js/components/sensors.js',
    'js/components/actuators.js',
    'js/components/logic_tag.js',
    'js/components/probe.js',
    'js/components/ics.js',
    'js/libraries/dht.js',
    'js/canvas.js',
  ];
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document', `${code}; return { CircuitCanvas, ArduinoComponents: window.ArduinoComponents, ComponentSvg: window.ComponentSvg, ArduinoLibs: window.ArduinoLibs };`);
  const { CircuitCanvas, ArduinoComponents, ComponentSvg, ArduinoLibs } = fn(global.window, global.document);

  const state = { lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '', textBaseline: '', globalAlpha: 1 };
  const ctx = new Proxy({
    measureText: (t) => ({ width: String(t || '').length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop in state) return state[prop];
      return () => {};
    },
    set(_, prop, val) {
      state[prop] = val;
      return true;
    },
  });

  const cc = new CircuitCanvas(
    {
      width: 900, height: 600, style: {}, parentElement: null,
      getContext: () => ctx,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
      addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
    },
    {
      clientWidth: 900, clientHeight: 600, appendChild() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    }
  );
  global.window.CircuitCanvas = cc;

  return { cc, ctx, ArduinoComponents, ComponentSvg, ArduinoLibs };
}

describe('Smart Irrigation & Weather Bundle (DHT22, Soil Moisture, DC Water Pump, Solenoid Valve)', () => {
  let env;

  beforeEach(() => {
    env = setupEnv();
  });

  it('registers all 4 bundle parts in COMPONENT_DEFS, COMPONENT_CATALOG, ComponentSvg and draws without error', () => {
    const { cc, ctx, ArduinoComponents, ComponentSvg } = env;
    const { COMPONENT_DEFS, COMPONENT_CATALOG } = ArduinoComponents;

    const sensorCat = COMPONENT_CATALOG.find(c => c.category === 'Sensors');
    const actuatorCat = COMPONENT_CATALOG.find(c => c.category === 'Actuators');

    expect(sensorCat.ids).toEqual(expect.arrayContaining(['dht22', 'soil_moisture']));
    expect(actuatorCat.ids).toEqual(expect.arrayContaining(['dc_water_pump', 'solenoid_valve']));

    for (const id of ['dht22', 'soil_moisture', 'dc_water_pump', 'solenoid_valve']) {
      expect(COMPONENT_DEFS[id]).toBeDefined();
      expect(ComponentSvg.getSvg(id, COMPONENT_DEFS[id])).toContain('<svg');
      expect(ComponentSvg.getBadge(id, COMPONENT_DEFS[id])).toBeTruthy();

      const inst = {
        id: `test_${id}`,
        type: id,
        x: 100,
        y: 100,
        props: { ...(COMPONENT_DEFS[id].defaultProps || {}) },
        runtimeState: { active: true, open: true, flowRateLPM: 1.8, moisture: 20 },
        selected: true,
      };
      COMPONENT_DEFS[id].draw(ctx, inst, global.window.ArduinoSim);
    }
  });

  it('reads high-precision decimal temperature and humidity from DHT22 via DHT library matched by wired pin', () => {
    const { cc, ArduinoLibs } = env;
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 50, y: 100, props: {}, rotation: 0 },
      { id: 'dht11_1', type: 'dht11', x: 250, y: 80, props: { temperature: 22, humidity: 50 }, rotation: 0 },
      { id: 'dht22_1', type: 'dht22', x: 350, y: 80, props: { temperature: 26.7, humidity: 73.4 }, rotation: 0 },
    ];
    cc.addWire('dht11_1', 'data', 'uno1', 'D2');
    cc.addWire('dht22_1', 'data', 'uno1', 'D4');

    const DHTCtor = ArduinoLibs.DHT.constructor;
    const sensor22 = DHTCtor(4, ArduinoLibs.DHT.constants.DHT22);
    expect(sensor22.readTemperature()).toBeCloseTo(26.7, 1);
    expect(sensor22.readHumidity()).toBeCloseTo(73.4, 1);
    expect(sensor22.readTemperature('F')).toBeCloseTo(80.1, 1);
  });

  it('drives Soil Moisture AOUT analog ADC and DOUT dry alert comparator accurately', () => {
    const { cc } = env;
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 50, y: 100, props: {}, rotation: 0 },
      { id: 'soil1', type: 'soil_moisture', x: 300, y: 100, props: { moisture: 20, dryThreshold: 35 }, runtimeState: {}, rotation: 0 },
    ];
    cc.addWire('uno1', 'A0', 'soil1', 'aout');
    cc.addWire('uno1', 'D7', 'soil1', 'dout');

    cc.updateSimState({});
    // Moisture 20% < threshold 35% -> dry alert DOUT = 1, AOUT = 850 - 0.2 * 570 = 736
    expect(global.window.ArduinoSim.pinStates.pin_14).toBe(736);
    expect(global.window.ArduinoSim.pinStates.pin_7).toBe(1);
    expect(cc._readDigitalInput('uno1', 'D7')).toBe(1);
    expect(cc._readAnalogInput('uno1', 'A0')).toBe(736);
    expect(cc._hasDigitalInputSource('uno1', 'D7')).toBe(true);

    // Increase moisture to 80% (>= 35% wet) -> DOUT = 0, AOUT = 850 - 0.8 * 570 = 394
    cc.components[1].props.moisture = 80;
    cc.updateSimState({});
    expect(global.window.ArduinoSim.pinStates.pin_14).toBe(394);
    expect(global.window.ArduinoSim.pinStates.pin_7).toBe(0);
  });

  it('drives DC Water Pump and Solenoid Valve via Relay/MCU/Supply and computes live thermal current telemetry', () => {
    const { cc } = env;
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 40, y: 100, props: {}, rotation: 0 },
      { id: 'pwr', type: 'power_5v', x: 40, y: 300, props: {}, rotation: 0 },
      { id: 'relay1', type: 'relay', x: 240, y: 150, props: {}, runtimeState: {}, rotation: 0 },
      { id: 'pump1', type: 'dc_water_pump', x: 420, y: 100, props: { ratedVoltage: 5 }, runtimeState: {}, rotation: 0 },
      { id: 'valve1', type: 'solenoid_valve', x: 420, y: 260, props: { coilOhms: 25 }, runtimeState: {}, rotation: 0 },
    ];
    // Arduino D8 triggers relay -> relay NO feeds pump; D9 triggers solenoid directly
    cc.addWire('uno1', 'D8', 'relay1', 'sig');
    cc.addWire('pwr', 'vcc', 'relay1', 'com');
    cc.addWire('relay1', 'no', 'pump1', 'in');
    cc.addWire('pump1', 'gnd', 'pwr', 'gnd');
    cc.addWire('uno1', 'D9', 'valve1', 'pos');
    cc.addWire('valve1', 'neg', 'uno1', 'GND1');

    // OFF state
    global.window.ArduinoSim.pinStates = { pin_8: 0, pin_9: 0 };
    cc.updateSimState(global.window.ArduinoSim.pinStates);
    expect(cc.components[3].runtimeState.active).toBe(false);
    expect(cc.components[3].runtimeState.flowRateLPM).toBe(0);
    expect(cc.components[4].runtimeState.open).toBe(false);

    // Energize both pump relay and solenoid valve
    global.window.ArduinoSim.pinStates = { pin_8: 1, pin_9: 1 };
    cc.updateSimState(global.window.ArduinoSim.pinStates);
    expect(cc.components[2].runtimeState.active).toBe(true);
    expect(cc.components[3].runtimeState.active).toBe(true);
    expect(cc.components[3].runtimeState.flowRateLPM).toBeGreaterThan(2.0);
    expect(cc.components[4].runtimeState.open).toBe(true);
    expect(cc.components[4].runtimeState.current_mA).toBeGreaterThan(150);

    // Thermal heatmap captures pump & solenoid power cleanly
    const therm = cc.engine.computeThermalProfile(cc);
    expect(therm.components.get('pump1').current_mA).toBeGreaterThan(150);
    expect(therm.components.get('valve1').power_mW).toBeGreaterThan(500);
  });
});
