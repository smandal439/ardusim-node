/**
 * test/ina219.test.js — Enhanced INA219 Current/Power Monitor Test Suite
 * Tests:
 *   1. Component definition, pins (VIN+, VIN-, VCC, GND, SCL, SDA), interactive controls, contextMenu
 *   2. Standalone slider physics (bidirectional current, shunt voltage, power, energy/charge integration)
 *   3. Real wired circuit sensing via ElectricalEngine + CircuitCanvas (forward, reverse polarity, LED+resistor, bulb)
 *   4. Calibration profiles (32V_2A, 32V_1A, 16V_400mA), overflow flag (OVF), success(), powerSave()
 *   5. Multi-device I2C address isolation (0x40, 0x41, 0x44, 0x45)
 *   6. Transpilation & execution of Adafruit_INA219 sketches and backward-compatible ina219_solar_tracker.json
 *   7. Raw Wire.h I2C 16-bit big-endian register read/write protocol (0x00..0x05)
 *   8. STM32 HAL I2C register emulation for INA219
 */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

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
  return { canvasEl, wrapperEl };
}

describe('INA219 Enhanced Current & Power Monitor', () => {
  let COMPONENT_DEFS;
  let CircuitCanvas;
  let sim;

  beforeEach(() => {
    global.window = {
      ArduinoLibs: {},
      ArduinoComponents: { COMPONENT_DEFS: {} },
      ArduinoSim: null,
      CircuitCanvas: null,
      EXAMPLE_SKETCHES: [],
      addEventListener() {},
      removeEventListener() {},
    };
    global.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({
        style: {},
        classList: { add() {}, remove() {}, contains: () => false },
        dataset: {},
        getContext: () => null,
        appendChild() {},
        addEventListener() {},
        setAttribute() {},
      }),
      addEventListener() {},
      removeEventListener() {},
    };
    global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    global.requestAnimationFrame = () => 0;
    global.cancelAnimationFrame = () => {};

    const scripts = [
      'js/libraries/cpp_types.js',
      'js/electrical.js',
      'js/components/base.js',
      'js/components/passive.js',
      'js/components/power.js',
      'js/components/output.js',
      'js/components/sensors.js',
      'js/canvas.js',
      'js/libraries/wire.js',
      'js/libraries/ina219.js',
      'js/libraries/adafruit_gfx.js',
      'js/libraries/adafruit_ssd1306.js',
      'js/libraries/servo.js',
      'js/libraries/stm32f746_hal.js',
      'js/simulator.js',
    ];

    const loader = new Function(
      'window',
      'document',
      scripts.map(readSrc).join('\n;\n') +
        '\n;return { COMPONENT_DEFS: window.ArduinoComponents.COMPONENT_DEFS, CircuitCanvas: window.CircuitCanvasClass || CircuitCanvas };',
    );
    const loaded = loader(global.window, global.document);
    COMPONENT_DEFS = loaded.COMPONENT_DEFS;
    CircuitCanvas = loaded.CircuitCanvas;

    sim = new global.window.ArduinoSimulator();
    global.window.ArduinoSim = sim;
  });

  function buildCanvas(components, wires = []) {
    const { canvasEl, wrapperEl } = makeCanvasStub();
    const cc = new CircuitCanvas(canvasEl, wrapperEl);
    cc.components = JSON.parse(JSON.stringify(components));
    cc.wires = JSON.parse(JSON.stringify(wires));
    global.window.CircuitCanvas = cc;
    cc._updateSimStateInner();
    return cc;
  }

  it('registers ina219 with VIN+/VIN- top terminals, I2C header pins, select options, and contextMenu', () => {
    const def = COMPONENT_DEFS.ina219;
    expect(def).toBeDefined();
    expect(def.pins.map((p) => p.id)).toEqual(['VIN+', 'VIN-', 'VCC', 'GND', 'SCL', 'SDA']);
    expect(def.defaultProps.address).toBe(0x40);
    expect(def.defaultProps.shuntResistance).toBe(0.1);
    expect(def.defaultProps.calibration).toBe('32V_2A');

    const fields = def.interactive.map((c) => c.field);
    expect(fields).toContain('voltage');
    expect(fields).toContain('current');
    expect(fields).toContain('shuntResistance');
    expect(fields).toContain('address');
    expect(fields).toContain('calibration');
    expect(Array.isArray(def.contextMenu)).toBe(true);
    expect(def.contextMenu.length).toBeGreaterThanOrEqual(4);
  });

  it('computes shunt voltage, load voltage, power, and mWh/mAh counters in standalone mode', () => {
    sim.isRunning = true;
    sim.isPaused = false;
    sim.simTime = 0;

    const cc = buildCanvas([
      {
        id: 'ina1',
        type: 'ina219',
        x: 100,
        y: 100,
        props: { voltage: 12.0, current: -500, shuntResistance: 0.1, address: 0x40, calibration: '32V_2A' },
        runtimeState: {},
      },
    ]);

    const ina = cc.components[0];
    expect(ina.runtimeState.wiredSense).toBe(false);
    expect(ina.runtimeState.busVoltage).toBeCloseTo(12.0, 4);
    expect(ina.runtimeState.current_mA).toBeCloseTo(-500, 4);
    expect(ina.runtimeState.shuntVoltage).toBeCloseTo(-50.0, 4);
    expect(ina.runtimeState.loadVoltage).toBeCloseTo(11.95, 4);
    expect(ina.runtimeState.power_mW).toBeCloseTo(6000, 2);
    expect(ina.runtimeState.overflow).toBe(false);

    // Advance simulation time by 1 hour (3600000 ms) -> should integrate 6000 mWh and 500 mAh
    sim.simTime = 3600000;
    cc._updateSimStateInner();
    expect(ina.runtimeState.energy_mWh).toBeCloseTo(6000, 2);
    expect(ina.runtimeState.charge_mAh).toBeCloseTo(500, 2);
  });

  it('measures real forward and reverse DC circuit current through VIN+ and VIN-', () => {
    // 10V Battery -> VIN+ -> VIN- -> 200Ω Resistor -> GND (I = 10 / 200 = 50 mA)
    const ccForward = buildCanvas(
      [
        { id: 'bat1', type: 'battery', x: 0, y: 0, props: { voltage: 10.0 }, runtimeState: {} },
        { id: 'ina1', type: 'ina219', x: 100, y: 0, props: { shuntResistance: 0.1 }, runtimeState: {} },
        { id: 'r1', type: 'resistor', x: 200, y: 0, props: { value: 200, unit: 'Ω' }, runtimeState: {} },
        { id: 'gnd1', type: 'power_gnd', x: 300, y: 0, props: {}, runtimeState: {} },
      ],
      [
        { from: { instId: 'bat1', pinId: 'pos' }, to: { instId: 'ina1', pinId: 'VIN+' } },
        { from: { instId: 'bat1', pinId: 'neg' }, to: { instId: 'gnd1', pinId: 'gnd' } },
        { from: { instId: 'ina1', pinId: 'VIN-' }, to: { instId: 'r1', pinId: 'p1' } },
        { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'gnd1', pinId: 'gnd' } },
      ],
    );

    const inaFwd = ccForward.components.find((c) => c.id === 'ina1');
    expect(inaFwd.runtimeState.wiredSense).toBe(true);
    expect(inaFwd.runtimeState.current_mA).toBeCloseTo(50.0, 2);
    expect(inaFwd.runtimeState.shuntVoltage).toBeCloseTo(5.0, 3);
    expect(inaFwd.runtimeState.busVoltage).toBeCloseTo(9.995, 3);
    expect(inaFwd.runtimeState.power_mW).toBeCloseTo(499.75, 1);

    // Reverse wiring: Battery (+) -> VIN-, VIN+ -> 200Ω Resistor -> GND => -50 mA
    const ccReverse = buildCanvas(
      [
        { id: 'bat1', type: 'battery', x: 0, y: 0, props: { voltage: 10.0 }, runtimeState: {} },
        { id: 'ina1', type: 'ina219', x: 100, y: 0, props: { shuntResistance: 0.1 }, runtimeState: {} },
        { id: 'r1', type: 'resistor', x: 200, y: 0, props: { value: 200, unit: 'Ω' }, runtimeState: {} },
        { id: 'gnd1', type: 'power_gnd', x: 300, y: 0, props: {}, runtimeState: {} },
      ],
      [
        { from: { instId: 'bat1', pinId: 'pos' }, to: { instId: 'ina1', pinId: 'VIN-' } },
        { from: { instId: 'bat1', pinId: 'neg' }, to: { instId: 'gnd1', pinId: 'gnd' } },
        { from: { instId: 'ina1', pinId: 'VIN+' }, to: { instId: 'r1', pinId: 'p1' } },
        { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'gnd1', pinId: 'gnd' } },
      ],
    );

    const inaRev = ccReverse.components.find((c) => c.id === 'ina1');
    expect(inaRev.runtimeState.current_mA).toBeCloseTo(-50.0, 2);
    expect(inaRev.runtimeState.shuntVoltage).toBeCloseTo(-5.0, 3);
    expect(inaRev.runtimeState.busVoltage).toBeCloseTo(10.0, 2);
  });

  it('measures series current through an LED + limiting resistor load', () => {
    const cc = buildCanvas(
      [
        { id: 'pwr', type: 'power_5v', x: 0, y: 0, props: {}, runtimeState: {} },
        { id: 'ina1', type: 'ina219', x: 80, y: 0, props: { shuntResistance: 0.1 }, runtimeState: {} },
        { id: 'r1', type: 'resistor', x: 160, y: 0, props: { value: 220, unit: 'Ω' }, runtimeState: {} },
        { id: 'led1', type: 'led', x: 240, y: 0, props: {}, runtimeState: {} },
        { id: 'gnd', type: 'power_gnd', x: 320, y: 0, props: {}, runtimeState: {} },
      ],
      [
        { from: { instId: 'pwr', pinId: 'vcc' }, to: { instId: 'ina1', pinId: 'VIN+' } },
        { from: { instId: 'ina1', pinId: 'VIN-' }, to: { instId: 'r1', pinId: 'p1' } },
        { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'led1', pinId: 'anode' } },
        { from: { instId: 'led1', pinId: 'cathode' }, to: { instId: 'gnd', pinId: 'gnd' } },
      ],
    );

    // Trigger second pass after LED solved current_mA
    cc._updateSimStateInner();
    const ina = cc.components.find((c) => c.id === 'ina1');
    const led = cc.components.find((c) => c.id === 'led1');
    expect(led.runtimeState.lit).toBe(true);
    expect(ina.runtimeState.current_mA).toBeCloseTo(led.runtimeState.current_mA, 2);
  });

  it('enforces calibration profiles, overflow flags, powerSave(), and multi-address lookup', () => {
    buildCanvas([
      { id: 'inaA', type: 'ina219', x: 0, y: 0, props: { voltage: 18.0, current: 500, address: 0x40, shuntResistance: 0.1 }, runtimeState: {} },
      { id: 'inaB', type: 'ina219', x: 100, y: 0, props: { voltage: 5.0, current: 250, address: 0x41, shuntResistance: 0.1 }, runtimeState: {} },
    ]);

    const lib = global.window.ArduinoLibs['Adafruit_INA219'];
    const rt = lib.runtime(sim);
    const objA = lib.constructor(0x40);
    const objB = lib.constructor(0x41);

    expect(rt.ina219Begin(objA)).toBe(true);
    expect(rt.ina219Begin(objB)).toBe(true);

    expect(rt.ina219GetBusVoltage(objA)).toBeCloseTo(18.0, 2);
    expect(rt.ina219GetCurrent(objA)).toBeCloseTo(500, 2);
    expect(rt.ina219GetBusVoltage(objB)).toBeCloseTo(5.0, 2);
    expect(rt.ina219GetCurrent(objB)).toBeCloseTo(250, 2);

    // 16V_400mA calibration on objA (18V and 50mV shunt > 16V / 40mV limits -> overflow!)
    rt.ina219SetCalibration16V400mA(objA);
    expect(rt.ina219GetOverflow(objA)).toBe(true);
    expect(rt.ina219Success(objA)).toBe(false);

    // 32V_2A clears overflow on 18V/500mA
    rt.ina219SetCalibration32V2A(objA);
    expect(rt.ina219GetOverflow(objA)).toBe(false);
    expect(rt.ina219Success(objA)).toBe(true);

    // Power-save zeroes active current & power measurements
    rt.ina219PowerSave(objB, true);
    expect(rt.ina219GetCurrent(objB)).toBe(0);
    expect(rt.ina219GetPower(objB)).toBe(0);
    rt.ina219PowerSave(objB, false);
    expect(rt.ina219GetCurrent(objB)).toBeCloseTo(250, 2);
  });

  it('transpiles Adafruit_INA219 sketches including custom address and does not collide with oled.begin()', () => {
    const sketch = `
      #include <Wire.h>
      #include <Adafruit_INA219.h>
      #include <Adafruit_SSD1306.h>

      Adafruit_INA219 inaA;
      Adafruit_INA219 inaB(0x41);
      Adafruit_SSD1306 oled(128, 64, &Wire, -1);

      void setup() {
        inaA.begin();
        inaB.begin(&Wire);
        inaB.setCalibration_32V_1A();
        oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
      }

      void loop() {
        float v = inaA.getBusVoltage_V();
        float s = inaB.getShuntVoltage_mV();
        float i = inaB.getCurrent_mA();
        float p = inaB.getPower_mW();
        bool ok = inaB.success();
        inaB.powerSave(true);
      }
    `;

    const js = sim.transpile(sketch);
    expect(js).toContain('new Adafruit_INA219()');
    expect(js).toContain('new Adafruit_INA219(0x41)');
    expect(js).toContain('_a.ina219Begin(inaA)');
    expect(js).toContain('_a.ina219Begin(inaB)');
    expect(js).toContain('_a.ina219SetCalibration32V1A(inaB)');
    expect(js).toContain('_a.ina219GetBusVoltage(inaA)');
    expect(js).toContain('_a.ina219GetShuntVoltage(inaB)');
    expect(js).toContain('_a.ina219GetCurrent(inaB)');
    expect(js).toContain('_a.ina219GetPower(inaB)');
    expect(js).toContain('_a.ina219Success(inaB)');
    expect(js).toContain('_a.ina219PowerSave(inaB, true)');
    // oled.begin must NOT be hijacked by ina219Begin!
    expect(js).not.toContain('_a.ina219Begin(oled)');
  });

  it('supports raw Wire.h I2C 16-bit big-endian register read/write on 0x40..0x45', () => {
    buildCanvas([
      {
        id: 'ina1',
        type: 'ina219',
        x: 0,
        y: 0,
        props: { voltage: 12.0, current: 350, shuntResistance: 0.1, address: 0x44 },
        runtimeState: {},
      },
    ]);

    const wireRt = global.window.ArduinoLibs['Wire'].runtime(sim);
    wireRt.wireBegin();

    // Helper to read 16-bit register from 0x44
    const readReg16 = (reg) => {
      wireRt.wireBeginTransmission(0x44);
      wireRt.wireWrite(reg);
      wireRt.wireEndTransmission();
      wireRt.wireRequestFrom(0x44, 2);
      const hi = wireRt.wireRead();
      const lo = wireRt.wireRead();
      return (hi << 8) | lo;
    };

    // Write Calibration register 0x05 = 4096 (0x1000 -> 0.1mA/bit)
    wireRt.wireBeginTransmission(0x44);
    wireRt.wireWrite(0x05);
    wireRt.wireWrite(0x10);
    wireRt.wireWrite(0x00);
    wireRt.wireEndTransmission();

    expect(readReg16(0x05)).toBe(4096);

    // Shunt Voltage (0x01): 350mA * 0.1Ω = 35.0mV => 3500 (10uV LSB)
    expect(readReg16(0x01)).toBe(3500);

    // Bus Voltage (0x02): 12V = 12000mV / 4 = 3000 << 3 | CNVR(0x02)
    const busRaw = readReg16(0x02);
    expect(((busRaw >> 3) * 4) / 1000).toBeCloseTo(12.0, 2);

    // Current (0x04): 350mA / 0.1mA = 3500
    expect(readReg16(0x04)).toBe(3500);

    // Power (0x03): 4200mW / 2mW = 2100
    expect(readReg16(0x03)).toBe(2100);
  });

  it('supports STM32F746 HAL_I2C_IsDeviceReady and HAL_I2C_Mem_Read for INA219', () => {
    buildCanvas([
      {
        id: 'ina1',
        type: 'ina219',
        x: 0,
        y: 0,
        props: { voltage: 8.4, current: 200, shuntResistance: 0.1, address: 0x41 },
        runtimeState: {},
      },
    ]);

    const hal = global.window.ArduinoLibs['STM32F746'].runtime(sim);
    const hi2c = {};
    // STM32 8-bit shifted address: 0x41 << 1 = 0x82, 0x40 << 1 = 0x80
    expect(hal._hal_i2cIsDeviceReady(hi2c, 0x41 << 1, 1, 100)).toBe(0);
    expect(hal._hal_i2cIsDeviceReady(hi2c, 0x40 << 1, 1, 100)).toBe(1); // NACK

    const buf = [];
    hal._hal_i2cMemRead(hi2c, 0x41 << 1, 0x02, 1, buf, 2, 100);
    const busRaw = (buf[0] << 8) | buf[1];
    expect(((busRaw >> 3) * 4) / 1000).toBeCloseTo(8.4, 2);
  });

  it('maintains 100% backward compatibility with Examples/ina219_solar_tracker.json', () => {
    const example = JSON.parse(readSrc('Examples/ina219_solar_tracker.json'));
    const inaComp = example.circuit.components.find((c) => c.type === 'ina219');
    expect(inaComp).toBeDefined();
    const defPins = new Set(COMPONENT_DEFS.ina219.pins.map((p) => p.id));
    const inaWires = example.circuit.wires.filter(
      (w) => w.from.instId === inaComp.id || w.to.instId === inaComp.id,
    );
    expect(inaWires.length).toBeGreaterThan(0);
    for (const w of inaWires) {
      const pin = w.from.instId === inaComp.id ? w.from.pinId : w.to.pinId;
      expect(defPins.has(pin)).toBe(true);
    }

    const compiled = sim.transpile(example.code);
    expect(compiled).toContain('new Adafruit_INA219()');
    expect(compiled).toContain('_a.ina219Begin(ina219)');
    expect(compiled).toContain('_a.ina219GetBusVoltage(ina219)');
    expect(compiled).toContain('_a.ina219GetCurrent(ina219)');
    expect(compiled).toContain('_a.ina219GetPower(ina219)');
    expect(compiled).not.toContain('_a.ina219Begin(oled)');
  });

  it('renders live telemetry, direction arrows, address badge, and OVF/SLEEP indicators in draw()', () => {
    const texts = [];
    const ctx = new Proxy({}, {
      get(_, prop) {
        if (prop === 'fillText') return (t) => texts.push(String(t));
        if (prop === 'measureText') return () => ({ width: 0 });
        if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
          return () => ({ addColorStop() {} });
        }
        return () => {};
      },
      set: () => true,
    });

    const def = COMPONENT_DEFS.ina219;
    def.draw(
      ctx,
      {
        x: 0,
        y: 0,
        selected: true,
        props: { voltage: 18.0, current: -450, address: 0x41, shuntResistance: 0.1 },
        runtimeState: { voltage: 18.0, current: -450, shuntVoltage: -45, power: 8100, address: 0x41, overflow: true, wiredSense: true, powered: true },
      },
      { isRunning: true },
    );

    expect(texts).toContain('0x41');
    expect(texts).toContain('LIVE');
    expect(texts).toContain('OVF!');
    expect(texts.some((t) => t.startsWith('←-450'))).toBe(true);
  });

  it('handles Benchtop PSU 12V direct short across VIN+/VIN- vs proper series load', () => {
    // 1. Direct short: Bench PSU +V (12V, 2.5A limit) -> VIN+ -> VIN- -> PSU GND
    const ccShort = buildCanvas(
      [
        { id: 'psu1', type: 'bench_power_supply', x: 0, y: 0, props: { powered: 1, outputEnabled: 1, voltageSet: 12.0, currentLimit: 2.5 }, runtimeState: {} },
        { id: 'ina1', type: 'ina219', x: 400, y: 0, props: { shuntResistance: 0.1 }, runtimeState: {} },
      ],
      [
        { from: { instId: 'psu1', pinId: 'POS' }, to: { instId: 'ina1', pinId: 'VIN+' } },
        { from: { instId: 'ina1', pinId: 'VIN-' }, to: { instId: 'psu1', pinId: 'GND' } },
      ],
    );

    const inaShort = ccShort.components.find((c) => c.id === 'ina1');
    expect(inaShort.runtimeState.shortCircuit).toBe(true);
    expect(inaShort.runtimeState.current_mA).toBeCloseTo(2500, 1);
    expect(inaShort.runtimeState.shuntVoltage).toBeCloseTo(250, 1);

    // 2. Proper series load: Bench PSU +V (12V) -> VIN+ -> VIN- -> 100Ω -> PSU GND
    const ccLoad = buildCanvas(
      [
        { id: 'psu1', type: 'bench_power_supply', x: 0, y: 0, props: { powered: 1, outputEnabled: 1, voltageSet: 12.0, currentLimit: 2.5 }, runtimeState: {} },
        { id: 'ina1', type: 'ina219', x: 400, y: 0, props: { shuntResistance: 0.1 }, runtimeState: {} },
        { id: 'r1', type: 'resistor', x: 500, y: 0, props: { value: 100, unit: 'Ω' }, runtimeState: {} },
      ],
      [
        { from: { instId: 'psu1', pinId: 'POS' }, to: { instId: 'ina1', pinId: 'VIN+' } },
        { from: { instId: 'ina1', pinId: 'VIN-' }, to: { instId: 'r1', pinId: 'p1' } },
        { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'psu1', pinId: 'GND' } },
      ],
    );

    const inaLoad = ccLoad.components.find((c) => c.id === 'ina1');
    expect(inaLoad.runtimeState.shortCircuit).toBe(false);
    expect(inaLoad.runtimeState.current_mA).toBeCloseTo(120, 2);
    expect(inaLoad.runtimeState.busVoltage).toBeCloseTo(11.988, 2);
  });
});
