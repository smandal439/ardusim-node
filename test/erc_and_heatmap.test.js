import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupEnv(drawLog = null) {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    ArduinoSim: { isRunning: false, pinStates: {}, pinModes: {} },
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
    'js/components/boards.js',
    'js/components/input.js',
    'js/components/output.js',
    'js/components/power.js',
    'js/components/passive.js',
    'js/components/logic_tag.js',
    'js/components/probe.js',
    'js/components/ics.js',
    'js/canvas.js',
  ];
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document', `${code}; return { CircuitCanvas, ElectricalEngine };`);
  const { CircuitCanvas, ElectricalEngine } = fn(global.window, global.document);

  const state = { lineWidth: 1, strokeStyle: '', fillStyle: '', globalAlpha: 1, shadowBlur: 0, shadowColor: '', font: '' };
  const baseCtx = {
    stroke() { if (drawLog) drawLog.strokes.push({ strokeStyle: state.strokeStyle, lineWidth: state.lineWidth }); },
    fill() {},
    fillText(txt) { if (drawLog) drawLog.texts.push(String(txt)); },
    measureText: (t) => ({ width: String(t || '').length * 6 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(baseCtx, {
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

  const canvasEl = {
    width: 900,
    height: 600,
    style: {},
    parentElement: null,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    focus() {},
  };
  const wrapperEl = {
    clientWidth: 900,
    clientHeight: 600,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }),
  };

  return { cc: new CircuitCanvas(canvasEl, wrapperEl), ctx, ElectricalEngine };
}

describe('Pre-Run Electrical Rule Check (ERC) & Live Current/Power Heatmap', () => {
  let cc;
  let ctx;
  let drawLog;

  beforeEach(() => {
    drawLog = { strokes: [], texts: [] };
    const env = setupEnv(drawLog);
    cc = env.cc;
    ctx = env.ctx;
    cc.zoom = 1;
  });

  it('passes cleanly (0 errors, 0 warnings) on a valid Uno + 220Ω resistor + LED circuit', () => {
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 80, y: 100, props: {}, rotation: 0 },
      { id: 'r1', type: 'resistor', x: 300, y: 120, props: { value: 220, unit: 'Ω' }, rotation: 0 },
      { id: 'led1', type: 'led', x: 400, y: 120, props: {}, rotation: 0 },
    ];
    cc.addWire('uno1', 'D13', 'r1', 'p1');
    cc.addWire('r1', 'p2', 'led1', 'anode');
    cc.addWire('led1', 'cathode', 'uno1', 'GND1');

    const report = cc.runERC('void setup(){ pinMode(13, OUTPUT); } void loop(){ digitalWrite(13, HIGH); }');
    expect(report.ok).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
  });

  it('detects direct Power-to-Ground short circuit (5V ↔ GND) and Power Rail Contention (5V ↔ 3V3)', () => {
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 80, y: 100, props: {}, rotation: 0 },
    ];
    cc.addWire('uno1', '5V', 'uno1', 'GND1');

    const shortReport = cc.runERC();
    expect(shortReport.ok).toBe(false);
    expect(shortReport.issues.some(i => i.rule === 'ERC_SHORT_POWER_GND' && i.severity === 'error')).toBe(true);

    // Replace with 5V ↔ 3V3 contention
    cc.wires = [];
    cc.addWire('uno1', '5V', 'uno1', '3V3');
    const railReport = cc.runERC();
    expect(railReport.ok).toBe(false);
    expect(railReport.issues.some(i => i.rule === 'ERC_POWER_CONTENTION' && i.severity === 'error')).toBe(true);
  });

  it('detects GPIO output contention and driven GPIO shorted to GND, while allowing INPUT_PULLUP switch', () => {
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 80, y: 100, props: {}, rotation: 0 },
    ];
    cc.addWire('uno1', 'D2', 'uno1', 'D3');
    const twoGpioReport = cc.runERC();
    expect(twoGpioReport.issues.some(i => i.rule === 'ERC_OUTPUT_CONTENTION' && i.severity === 'error')).toBe(true);

    // Driven OUTPUT pin D8 wired directly to GND1
    cc.wires = [];
    cc.addWire('uno1', 'D8', 'uno1', 'GND1');
    const outputShort = cc.runERC('void setup(){ pinMode(8, OUTPUT); } void loop(){ digitalWrite(8, HIGH); }');
    expect(outputShort.issues.some(i => i.rule === 'ERC_GPIO_RAIL_SHORT' && i.severity === 'error')).toBe(true);

    // Same D8 wired to GND1 with INPUT_PULLUP should NOT error
    const pullupOk = cc.runERC('void setup(){ pinMode(8, INPUT_PULLUP); } void loop(){}');
    expect(pullupOk.issues.some(i => i.rule === 'ERC_GPIO_RAIL_SHORT')).toBe(false);
  });

  it('warns on LED missing current-limiting resistor, reversed LED polarity, open terminal, and isolated ground domains', () => {
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 80, y: 100, props: {}, rotation: 0 },
      { id: 'ledNoRes', type: 'led', x: 300, y: 100, props: {}, rotation: 0 },
      { id: 'ledRev', type: 'led', x: 300, y: 180, props: {}, rotation: 0 },
      { id: 'ledOpen', type: 'led', x: 300, y: 260, props: {}, rotation: 0 },
    ];
    cc.addWire('uno1', 'D13', 'ledNoRes', 'anode');
    cc.addWire('ledNoRes', 'cathode', 'uno1', 'GND1');

    cc.addWire('ledRev', 'anode', 'uno1', 'GND2');
    cc.addWire('ledRev', 'cathode', 'uno1', '5V');

    cc.addWire('uno1', 'D7', 'ledOpen', 'anode');

    const report = cc.runERC();
    expect(report.issues.some(i => i.rule === 'ERC_LED_NO_RESISTOR' && i.severity === 'warning')).toBe(true);
    expect(report.issues.some(i => i.rule === 'ERC_POLARITY_REVERSED' && i.severity === 'warning')).toBe(true);
    expect(report.issues.some(i => i.rule === 'ERC_OPEN_TERMINAL' && i.severity === 'warning')).toBe(true);

    // Isolated ground domain test (Arduino Uno GND1 wired to load + separate battery GND wired without tying grounds)
    cc.components = [
      { id: 'uno1', type: 'arduino_uno', x: 80, y: 100, props: {}, rotation: 0 },
      { id: 'bat1', type: 'battery', x: 360, y: 100, props: { voltage: 5 }, rotation: 0 },
      { id: 'r1', type: 'resistor', x: 240, y: 100, props: { value: 220, unit: 'Ω' }, rotation: 0 },
      { id: 'r2', type: 'resistor', x: 460, y: 100, props: { value: 220, unit: 'Ω' }, rotation: 0 },
    ];
    cc.wires = [];
    cc.addWire('uno1', 'D13', 'r1', 'p1');
    cc.addWire('r1', 'p2', 'uno1', 'GND1');
    cc.addWire('bat1', 'pos', 'r2', 'p1');
    cc.addWire('r2', 'p2', 'bat1', 'neg');
    const gndReport = cc.runERC();
    expect(gndReport.issues.some(i => i.rule === 'ERC_FLOATING_GROUND')).toBe(true);
  });

  it('detects 3.3V board overvoltage hazard when > 4.2V supply connects to GPIO', () => {
    cc.components = [
      { id: 'esp1', type: 'esp32_devkit_v1', x: 100, y: 100, props: {}, rotation: 0 },
      { id: 'bat1', type: 'battery', x: 350, y: 100, props: { voltage: 9 }, rotation: 0 },
    ];
    cc.addWire('bat1', 'pos', 'esp1', 'D4');
    const ovReport = cc.runERC();
    expect(ovReport.ok).toBe(false);
    expect(ovReport.issues.some(i => i.rule === 'ERC_OVERVOLTAGE' && i.severity === 'error')).toBe(true);
  });

  it('computes live current (mA) & power (mW) thermal heatmap profile and renders badges + legend when active', () => {
    cc.components = [
      { id: 'pwr', type: 'power_5v', x: 50, y: 100, props: {}, rotation: 0 },
      { id: 'r1', type: 'resistor', x: 200, y: 100, props: { value: 100, unit: 'Ω' }, rotation: 0 },
    ];
    const wPos = cc.addWire('pwr', 'vcc', 'r1', 'p1');
    const wGnd = cc.addWire('r1', 'p2', 'pwr', 'gnd');

    global.window.ArduinoSim = { isRunning: true, pinStates: {}, pinModes: {} };
    cc.updateSimState({});

    const enabled = cc.toggleHeatmap(true);
    expect(enabled).toBe(true);
    expect(cc._thermalProfile).toBeTruthy();

    const rMetric = cc._thermalProfile.components.get('r1');
    // 5V / 100Ω = 50mA, Power = 250mW
    expect(rMetric.current_mA).toBeCloseTo(50, 0);
    expect(rMetric.power_mW).toBeCloseTo(250, 0);

    const wMetric = cc._thermalProfile.wires.get(wPos.id);
    expect(wMetric.current_mA).toBeCloseTo(50, 0);

    // Render full thermal overlays and verify heatmap text badges & legend are drawn
    drawLog.texts.length = 0;
    cc._drawWires(ctx);
    cc._drawThermalHeatmapBadges(ctx);
    cc._drawHeatmapLegend(ctx);
    expect(drawLog.texts.some(t => t.includes('mA'))).toBe(true);
    expect(drawLog.texts.some(t => t.startsWith('HEATMAP'))).toBe(true);
  });

  it('excludes PLC COM/24V rails from GPIO contention and passes ERC on all PLC examples', () => {
    cc.components = [
      { id: 'plc_board', type: 'industrial_plc', x: 0, y: 0, props: {}, rotation: 0 },
    ];
    cc.addWire('plc_board', 'I0_0', 'plc_board', 'COM');
    const comReport = cc.runERC();
    expect(comReport.ok).toBe(true);
    expect(comReport.issues.some(i => i.rule === 'ERC_OUTPUT_CONTENTION')).toBe(false);

    // Shorting two actual PLC inputs still triggers contention, without listing COM
    cc.addWire('plc_board', 'I0_1', 'plc_board', 'COM');
    const shortReport = cc.runERC();
    expect(shortReport.ok).toBe(false);
    const contention = shortReport.issues.find(i => i.rule === 'ERC_OUTPUT_CONTENTION');
    expect(contention).toBeTruthy();
    expect(contention.message).toContain('plc_board:I0_0');
    expect(contention.message).toContain('plc_board:I0_1');
    expect(contention.message).not.toContain('plc_board:COM');

    // All built-in PLC examples must pass ERC with 0 errors
    const plcFiles = fs.readdirSync(path.join(ROOT, 'Examples')).filter(f => f.startsWith('plc_') && f.endsWith('.json'));
    expect(plcFiles.length).toBeGreaterThan(0);
    for (const file of plcFiles) {
      const ex = JSON.parse(readSrc(path.join('Examples', file)));
      cc.components = ex.circuit.components.map(c => ({ ...c, runtimeState: {} }));
      cc.wires = ex.circuit.wires;
      const report = cc.runERC('');
      expect(report.errorCount, `${file} ERC errors: ${report.issues.map(i => i.message).join('; ')}`).toBe(0);
    }
  });
});
