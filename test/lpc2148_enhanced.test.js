/**
 * test/lpc2148_enhanced.test.js — Comprehensive tests for enhanced LPC2148 peripherals,
 * transpiler fixes, UI Pin Monitor / Register Viewer / Reset, and all LPC2148 examples.
 * Run: node node_modules/vitest/vitest.mjs run test/lpc2148_enhanced.test.js
 */
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  CppTypes: {
    getTypePattern() {
      return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
    },
    getFullTypeRegex() {
      const pat = this.getTypePattern();
      return new RegExp(`(?:const\\s+)?(?:unsigned\\s+)?(?:${pat})\\s*\\*?\\s*`, 'g');
    },
  },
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
  createElement: () => ({ style: {}, getContext: () => null, appendChild() {}, addEventListener() {} }),
  addEventListener() {},
  removeEventListener() {},
  body: { appendChild() {} },
  documentElement: { style: {} },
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

const {
  CircuitCanvas,
  COMPONENT_DEFS,
  ArduinoSimulator,
} = loadScripts([
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/sensors.js',
  'js/components/actuators.js',
  'js/components/dso.js',
  'js/canvas.js',
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/lpc2148.js',
], [
  'CircuitCanvas',
  'COMPONENT_DEFS',
  'ArduinoSimulator',
]);

window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

function makeCanvas(components, wires) {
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
  const cc = new CircuitCanvas(canvasEl, wrapperEl);
  cc.components = components.map(c => ({
    ...c,
    props: { ...(COMPONENT_DEFS[c.type]?.defaultProps || {}), ...(c.props || {}) },
    runtimeState: { ...(c.runtimeState || {}) },
  }));
  cc.wires = wires.map(w => ({ ...w }));
  return cc;
}

describe('LPC2148 Enhanced Peripherals & Transpiler', () => {
  afterEach(() => {
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  it('does not corrupt == comparisons on register names in transpile()', () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const js = sim.transpile('#include <LPC214x.h>\nint main(void) { while(1) { if (T0IR == 1) { T0IR = 1; } } }');
    expect(js).toContain('_regR(0xe0004000) == 1');
    expect(js).toContain('_regW(0xe0004000, (1))');
  });

  it('reads 3.3V-scaled potentiometer voltage accurately via AD0CR bitmask channel select', () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_pot_adc.json'));
    const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const pot = canvas.components.find(c => c.type === 'potentiometer');
    pot.props.value = 512;
    pot.runtimeState.value = 512;
    canvas.updateSimState(sim.pinStates);

    const rt = window.ArduinoLibs['LPC2148'].runtime(sim);
    // PDN=1 (bit 21) | START (bit 24) | SEL=ch0 (bit 0)
    rt._regW(0xE0034000, (1 << 21) | (1 << 24) | (1 << 0));
    const gdr = rt._regR(0xE0034004);
    expect((gdr >>> 31) & 1).toBe(1); // DONE bit
    const adcVal = (gdr >> 6) & 0x3FF;
    expect(adcVal).toBeGreaterThan(490);
    expect(adcVal).toBeLessThan(535);

    // Channel 1 bitmask (1 << 1 = 2) selects P0_27 without crashing or reading ch2
    rt._regW(0xE0034000, (1 << 21) | (1 << 24) | (1 << 1));
    const gdr1 = rt._regR(0xE0034004);
    expect((gdr1 >> 24) & 0x07).toBe(1);
  });

  it('advances Timer0 with simTime + prescaler, clears T0IR on write-1, and runs Timer0 LED example', async () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_timer0_led.json'));
    const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const compiled = await sim.compile(ex.files['sketch.c']);
    expect(compiled.ok, compiled.error).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    sim._delayPromise = () => Promise.resolve();

    await ctx.setup();
    // Simulate 500ms passing
    sim.simTime += 500;
    await ctx.loop();
    expect(sim.pinStates['pin_P0_12']).toBe(1);

    // Next 500ms toggles LED1 OFF
    sim.simTime += 500;
    await ctx.loop();
    expect(sim.pinStates['pin_P0_12']).toBe(0);
  });

  it('supports Fast GPIO (FIO0DIR/FIO0SET/FIO0CLR/FIO0MASK) and P0.25..P0.28 in IO0PIN', () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const rt = window.ArduinoLibs['LPC2148'].runtime(sim);
    rt._regW(0x3FFFC000, (1 << 12) | (1 << 13)); // FIO0DIR
    rt._regW(0x3FFFC010, (1 << 13));            // FIO0MASK masks bit 13
    rt._regW(0x3FFFC018, (1 << 12) | (1 << 13)); // FIO0SET
    expect(sim.pinStates['pin_P0_12']).toBe(1);
    expect(sim.pinStates['pin_P0_13']).toBeUndefined();

    // External input on P0.28 readable via IO0PIN
    sim.pinStates['pin_P0_28'] = 1;
    expect((rt._regR(0xE0028000) >>> 28) & 1).toBe(1);
  });

  it('sets LSR_DR on UART0 and UART1 when RX buffer has data', () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const rt = window.ArduinoLibs['LPC2148'].runtime(sim);
    expect(rt._regR(0xE000C014) & 0x01).toBe(0);
    expect(rt._regR(0xE0010014) & 0x01).toBe(0);
    sim.serialInputBuffer.push('A');
    expect(rt._regR(0xE000C014) & 0x01).toBe(1);
    expect(rt._regR(0xE000C000)).toBe('A'.charCodeAt(0));
    expect(rt._regR(0xE000C014) & 0x01).toBe(0);
  });

  it('drives Hardware PWM1..6 outputs and sweeps Servo in lpc2148_pwm_servo.json', async () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_pwm_servo.json'));
    const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const compiled = await sim.compile(ex.files['sketch.c']);
    expect(compiled.ok, compiled.error).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    sim._delayPromise = () => Promise.resolve();
    await ctx.setup();

    for (let i = 0; i < 20; i++) await ctx.loop();
    canvas.updateSimState(sim.pinStates);
    const srv = canvas.components.find(c => c.type === 'servo');
    expect(sim.pinModes['pin_0']).toBe('PWM');
    expect(sim.pinStates['pin_0']).toBeGreaterThan(100);
    expect(srv.runtimeState.angle).toBeGreaterThan(70);
  });

  it('clocks SPI0 bytes to MAX7219 and sets SPIF in lpc2148_spi_max7219.json', async () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_spi_max7219.json'));
    const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    sim.onPinChange = () => canvas.updateSimState(sim.pinStates);
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const compiled = await sim.compile(ex.files['sketch.c']);
    expect(compiled.ok, compiled.error).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    const m1 = canvas.components.find(c => c.type === 'max7219');
    let snapshotRows = null;
    sim._delayPromise = () => {
      if (!snapshotRows && m1.runtimeState._spi) {
        snapshotRows = Array.from(m1.runtimeState._spi.rows);
      }
      return Promise.resolve();
    };
    await ctx.setup();
    await ctx.loop();

    expect(snapshotRows[0]).toBe(0x18);
    expect(snapshotRows[3]).toBe(0xFF);
  });

  it('reads MPU6050 accelerometer via I2C0 master state machine in lpc2148_i2c_mpu6050.json', async () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_i2c_mpu6050.json'));
    const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const mpu = canvas.components.find(c => c.type === 'mpu6050');
    mpu.props.accelX = 1234;
    mpu.runtimeState.accelX = 1234;

    const compiled = await sim.compile(ex.files['sketch.c']);
    expect(compiled.ok, compiled.error).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    sim._delayPromise = () => Promise.resolve();
    await ctx.setup();
    await ctx.loop();

    const out = logs.join('');
    expect(out).toContain('AX=1234');
  });

  it('runs RTC clock and dispatches VIC Timer0 __irq ISR in lpc2148_rtc_clock.json', async () => {
    const ex = JSON.parse(readSrc('Examples/lpc2148_rtc_clock.json'));
    const canvas = makeCanvas(ex.circuit.components, ex.circuit.wires);
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    global.window.CircuitCanvas = canvas;
    global.window.ArduinoSim = sim;

    const compiled = await sim.compile(ex.files['sketch.c']);
    expect(compiled.ok, compiled.error).toBe(true);
    const ctx = sim._compiledCtx.fn(...sim._compiledCtx.vals);
    sim._delayPromise = () => Promise.resolve();
    await ctx.setup();

    // Advance 500ms -> Timer0 ISR fires and turns LED1 ON
    sim.simTime = 500;
    await ctx.loop();
    expect(sim.pinStates['pin_P0_12']).toBe(1);

    // Advance another 1000ms -> RTC advances to 12:00:01
    sim.simTime = 1500;
    await ctx.loop();
    expect(logs.join('')).toContain('12:00:01');
  });

  it('supports PLL/VPBDIV clock scaling, Watchdog reset, and LPC2148 reset button hit-testing', () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const rt = window.ArduinoLibs['LPC2148'].runtime(sim);

    // Switch VPBDIV to 1 (CCLK = PCLK = 60MHz)
    rt._regW(0xE01FC100, 1);
    rt._regW(0xE0004004, 1); // Enable Timer0
    sim.simTime = 1; // 1ms @ 60MHz = 60,000 ticks
    expect(rt._regR(0xE0004008)).toBe(60000);

    // Watchdog timeout triggers reset
    let resetCalled = false;
    sim.reset = () => { resetCalled = true; };
    rt._regW(0xE0000004, 100); // WDTC = 100
    rt._regW(0xE0000000, 0x03); // WDEN + WDRESET
    rt._regW(0xE0000008, 0xAA);
    rt._regW(0xE0000008, 0x55);
    expect(rt._regR(0xE000000C)).toBe(100);
    sim.simTime = 2; // >100 WDT ticks at 15MHz
    rt._regR(0xE000000C);
    expect(resetCalled).toBe(true);

    // Canvas reset hit-test hits LPC2148 RST button
    const canvas = makeCanvas([{ id: 'b1', type: 'lpc2148', x: 100, y: 100, width: 380, height: 320 }], []);
    expect(canvas._hitTestBoardReset(100 + 125, 100 + 320 - 30)?.boardType).toBe('lpc2148');
    expect(canvas._hitTestBoardReset(100 + 10, 100 + 10)).toBeNull();
  });

  it('exposes live LPC2148 Register Viewer snapshot and Pin Monitor / DAC states', () => {
    const sim = new ArduinoSimulator();
    sim.setBoard('lpc2148');
    const rt = window.ArduinoLibs['LPC2148'].runtime(sim);

    rt._regW(0xE0028008, (1 << 12)); // IO0DIR: P0.12 output
    rt._regW(0xE0028004, (1 << 12)); // IO0SET: P0.12 HIGH
    rt._regW(0xE002C004, (2 << 18)); // PINSEL1: P0.25 DAC
    rt._regW(0xE000C500, (512 << 6)); // DACR mid-scale

    expect(sim.pinModes['pin_P0_12']).toBe('OUTPUT');
    expect(sim.pinStates['pin_P0_12']).toBe(1);
    expect(sim.pinModes['pin_P0_25']).toBe('DAC');
    expect(sim._dacVoltages['pin_P0_25']).toBeCloseTo(1.65, 1);

    const regs = sim._lpc2148_getRegisters();
    expect(regs.IO0DIR >>> 0).toBe((1 << 12) >>> 0);
    expect((regs.IO0PIN >>> 12) & 1).toBe(1);
    expect(regs.DACR >>> 0).toBe((512 << 6) >>> 0);
    expect(regs).toHaveProperty('PINSEL0');
    expect(regs).toHaveProperty('PINSEL1');
    expect(regs).toHaveProperty('T0TC');
    expect(regs).toHaveProperty('VICIRQStatus');
  });

  it('validates all LPC2148 examples have valid wiring and are registered in simulator & bundle', () => {
    const simSrc = readSrc('js/simulator.js');
    const bundleSrc = readSrc('js/examples-data.js');
    const lpcFiles = fs.readdirSync(path.join(ROOT, 'Examples')).filter(f => f.startsWith('lpc2148_') && f.endsWith('.json'));
    expect(lpcFiles.length).toBeGreaterThanOrEqual(15);
    for (const file of lpcFiles) {
      const id = file.replace('.json', '');
      const ex = JSON.parse(readSrc(path.join('Examples', file)));
      expect(ex.id).toBe(id);
      const types = Object.fromEntries(ex.circuit.components.map(c => [c.id, c.type]));
      for (const w of ex.circuit.wires) {
        for (const end of [w.from, w.to]) {
          const def = COMPONENT_DEFS[types[end.instId]];
          expect(def, `${file}: ${types[end.instId]}`).toBeTruthy();
          expect(def.pins.some(p => p.id === end.pinId), `${file}: ${types[end.instId]}.${end.pinId}`).toBe(true);
        }
      }
      expect(simSrc, `${id} in simulator.js`).toContain(`'${id}'`);
      expect(bundleSrc, `${id} in examples-data.js`).toContain(`"${id}"`);
    }
  });
});
