import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const sourcePath = path.resolve(__dirname, '..', 'js', 'plc.js');
const context = { window: {} };
context.performance = performance;
context.setInterval = setInterval;
context.clearInterval = clearInterval;
context.setTimeout = setTimeout;
context.clearTimeout = clearTimeout;
vm.runInNewContext(fs.readFileSync(sourcePath, 'utf8'), context);
const { defaultProgram, generateArduinoCode, generateArduinoCodeFromST, normalizeProgram } = context.window.PLCLadder;
context.window.ArduinoLibs = {};
context.window.ArduinoComponents = { COMPONENT_DEFS: {} };
context.window.CppTypes = {
  getTypePattern() {
    return 'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
  },
  getFullTypeRegex() {
    const pattern = this.getTypePattern();
    return new RegExp(`(?:const\\s+)?(?:unsigned\\s+)?(?:${pattern})\\s*\\*?\\s*`, 'g');
  },
};
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '..', 'js', 'simulator.js'), 'utf8'), context);
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '..', 'js', 'plc-hmi.js'), 'utf8'), context);
const simulator = new context.window.ArduinoSimulator();
simulator.board = 'arduino_uno';

describe('PLC ladder transpiler', () => {
  it('maps NO/NC contacts and output coils to the documented PLC pins', () => {
    const code = generateArduinoCode({
      rungs: [
        { elements: [{ type: 'NO', input: 'I0_0' }], output: 'Q0_0' },
        { elements: [{ type: 'NC', input: 'I0_1' }], output: 'Q0_1' },
      ],
    });

    expect(code).toContain('pinMode(2, INPUT_PULLUP);');
    expect(code).toContain('digitalRead(2) == LOW');
    expect(code).toContain('digitalRead(3) == HIGH');
    expect(code).toContain('digitalWrite(8, _plcOutput8 ? HIGH : LOW);');
    expect(code).toContain('digitalWrite(9, _plcOutput9 ? HIGH : LOW);');
  });

  it('combines rungs driving the same coil instead of overwriting earlier rungs', () => {
    const code = generateArduinoCode({
      rungs: [
        { elements: [{ type: 'NO', input: 'I0_0' }], output: 'Q0_0' },
        { elements: [{ type: 'NO', input: 'I0_1' }], output: 'Q0_0' },
      ],
    });

    expect(code.match(/bool _plcOutput8 = false;/g)).toHaveLength(1);
    expect(code).toContain('_plcOutput8 = _plcOutput8 || _plcRung0;');
    expect(code).toContain('_plcOutput8 = _plcOutput8 || _plcRung1;');
  });

  it('generates TON, TOF, and CTU state with presets and reset input', () => {
    const code = generateArduinoCode({
      rungs: [{
        elements: [
          { type: 'TON', preset: 250 },
          { type: 'TOF', preset: 500 },
          { type: 'CTU', preset: 3, resetInput: 'I0_3' },
        ],
        output: 'Q0_3',
      }],
    });

    expect(code).toContain('const unsigned long plcNow = millis();');
    expect(code).toContain('_plcTON0Start');
    expect(code).toContain('plcNow - _plcTON0Start >= 250');
    expect(code).toContain('plcNow - _plcTOF1Start >= 500');
    expect(code).toContain('digitalRead(5) == LOW');
    expect(code).toContain('_plcCTU2Count >= 3');
  });

  it('transpiles generated timer/counter code into valid executable JavaScript', () => {
    const code = generateArduinoCode({
      rungs: [{
        elements: [
          { type: 'NO', input: 'I0_0' },
          { type: 'TON', preset: 250 },
          { type: 'TOF', preset: 500 },
          { type: 'CTU', preset: 3, resetInput: 'I0_3' },
        ],
        output: 'Q0_0',
      }],
    });

    const javascript = simulator.transpile(code);
    expect(() => new Function(javascript)).not.toThrow();
  });

  it('advances TON time while PLC scans repeatedly write unchanged outputs', async () => {
    const code = generateArduinoCode({
      mode: 'ladder',
      rungs: [{
        elements: [{ type: 'NO', input: 'I0_0' }, { type: 'TON', preset: 30 }],
        output: 'Q0_0',
      }],
    });
    simulator._loopCount = 0;
    simulator._MAX_TIGHT_ITERS = 1000;
    simulator.pinStates = {};
    simulator.pinModes = {};
    simulator.onPinChange = null;
    await simulator.compile(code);
    simulator._startExecution();

    try {
      await new Promise(resolve => setTimeout(resolve, 20));
      simulator.pinStates.pin_2 = 0;
      await new Promise(resolve => setTimeout(resolve, 100));

      expect(simulator.simTime).toBeGreaterThanOrEqual(30);
      expect(simulator.pinStates.pin_8).toBe(1);
    } finally {
      simulator.stop();
    }
  });

  it('advances simulator time for no-delay sketches that repeatedly write pins', async () => {
    simulator._loopCount = 0;
    simulator._MAX_TIGHT_ITERS = 1000;
    simulator.pinStates = {};
    simulator.pinModes = {};
    simulator.onPinChange = null;
    await simulator.compile('void setup() { pinMode(8, OUTPUT); } void loop() { digitalWrite(8, LOW); }');
    simulator._startExecution();

    try {
      await new Promise(resolve => setTimeout(resolve, 80));
      expect(simulator.simTime).toBeGreaterThan(0);
    } finally {
      simulator.stop();
    }
  });

  it('backs off unchanged loop scans and returns to a fast scan after a pin transition', () => {
    simulator._resetAdaptiveLoopState();

    for (let i = 0; i < 8; i++) {
      expect(simulator._getAdaptiveLoopDelay()).toBe(0);
    }
    expect(simulator._getAdaptiveLoopDelay()).toBe(1);

    for (let i = 0; i < 24; i++) simulator._getAdaptiveLoopDelay();
    expect(simulator._getAdaptiveLoopDelay()).toBe(4);

    for (let i = 0; i < 96; i++) simulator._getAdaptiveLoopDelay();
    expect(simulator._getAdaptiveLoopDelay()).toBe(16);

    simulator._emitPinChange('pin_8', 1);
    expect(simulator._getAdaptiveLoopDelay()).toBe(0);
    expect(simulator._getAdaptiveLoopDelay(false)).toBe(0);
    expect(simulator._getAdaptiveLoopDelay()).toBe(0);
    simulator._serialLog('loop output', 'data');
    expect(simulator._getAdaptiveLoopDelay()).toBe(0);
  });

  it('rejects invalid pins, presets, and empty runnable programs', () => {
    expect(() => normalizeProgram({
      rungs: [{ elements: [{ type: 'NO', input: 'D2' }], output: 'Q0_0' }],
    })).toThrow(/invalid input/i);
    expect(() => normalizeProgram({
      rungs: [{ elements: [{ type: 'CTU', preset: 65536, resetInput: 'I0_3' }], output: 'Q0_0' }],
    })).toThrow(/preset/i);
    expect(() => generateArduinoCode({ rungs: [] })).toThrow(/at least one rung/i);
  });

  it('provides a usable default rung and preserves its ladder mode', () => {
    const program = defaultProgram();
    program.mode = 'ladder';
    const normalized = normalizeProgram(program);
    expect(normalized.mode).toBe('ladder');
    expect(normalized.rungs[0]).toEqual({
      elements: [{ type: 'NO', input: 'I0_0' }],
      output: 'Q0_0',
    });
  });

  it('supports parallel branches for Start/Stop seal-in latches and executes on simulator', async () => {
    const code = generateArduinoCode({
      mode: 'ladder',
      rungs: [{
        elements: [
          {
            type: 'BRANCH',
            paths: [
              [{ type: 'NO', input: 'I0_0' }],
              [{ type: 'NO', input: 'Q0_0' }],
            ],
          },
          { type: 'NC', input: 'I0_1' },
        ],
        output: 'Q0_0',
      }],
    });

    expect(code).toContain('_plcImgQ8');
    expect(code).toContain('_plcBranch');
    simulator._loopCount = 0;
    simulator._MAX_TIGHT_ITERS = 1000;
    simulator.pinStates = {};
    simulator.pinModes = {};
    simulator.onPinChange = null;
    await simulator.compile(code);
    simulator._startExecution();

    try {
      await new Promise(resolve => setTimeout(resolve, 15));
      expect(simulator.pinStates.pin_8).toBe(0);

      // Pulse START (I0_0 -> pin_2 LOW) then release
      simulator.pinStates.pin_2 = 0;
      await new Promise(resolve => setTimeout(resolve, 25));
      expect(simulator.pinStates.pin_8).toBe(1);
      simulator.pinStates.pin_2 = 1;
      await new Promise(resolve => setTimeout(resolve, 25));
      expect(simulator.pinStates.pin_8).toBe(1); // Sealed in!

      // Press STOP (I0_1 -> pin_3 LOW breaks NC contact)
      simulator.pinStates.pin_3 = 0;
      await new Promise(resolve => setTimeout(resolve, 25));
      expect(simulator.pinStates.pin_8).toBe(0);
    } finally {
      simulator.stop();
    }
  });

  it('supports SET/RESET/NEG coils, internal markers, and rising/falling edges', () => {
    const code = generateArduinoCode({
      inputMode: 'source',
      rungs: [
        { elements: [{ type: 'P', input: 'I0_0' }], output: 'M0_0', coilType: 'SET' },
        { elements: [{ type: 'N', input: 'I0_1' }], output: 'M0_0', coilType: 'RESET' },
        { elements: [{ type: 'NO', input: 'M0_0' }], output: 'Q0_4', coilType: 'NEG' },
      ],
    });

    expect(code).toContain('pinMode(2, INPUT);');
    expect(code).toContain('digitalRead(2) == HIGH');
    expect(code).toContain('bool _plcM0_0 = false;');
    expect(code).toContain('if (_plcRung0) { _plcNextM0_0 = true; }');
    expect(code).toContain('if (_plcRung1) { _plcNextM0_0 = false; }');
    expect(code).toContain('_plcOutput13 = _plcOutput13 || !_plcRung2;');
    expect(() => new Function(simulator.transpile(code))).not.toThrow();
  });

  it('supports TP, RTO, CTD, CTUD, CMP, SCALE, MATH, and AO coils', () => {
    const code = generateArduinoCode({
      rungs: [
        {
          elements: [
            { type: 'NO', input: 'I0_0' },
            { type: 'TP', preset: 200 },
            { type: 'RTO', preset: 1000, resetInput: 'I0_3' },
          ],
          output: 'Q0_0',
        },
        {
          elements: [
            { type: 'NO', input: 'I0_1' },
            { type: 'CTD', preset: 5, resetInput: 'I0_3' },
            { type: 'CTUD', preset: 10, downInput: 'I0_2', resetInput: 'I0_3' },
          ],
          output: 'Q0_1',
        },
        {
          elements: [
            { type: 'CMP', left: 'AI0_0', op: '>=', right: 500 },
            { type: 'SCALE', input: 'AI0_0', inMin: 0, inMax: 1023, outMin: 0, outMax: 255, dest: 'R0' },
            { type: 'MATH', op: 'ADD', a: 'R0', b: 10, dest: 'R1' },
          ],
          output: 'AQ0_0',
          coilType: 'AO',
          aoSource: 'R1',
        },
      ],
    });

    expect(code).toContain('analogRead(14)');
    expect(code).toContain('analogWrite(6, _plcAQ6);');
    expect(code).toContain('_plcRTO');
    expect(code).toContain('_plcTP');
    expect(code).toContain('_plcCTD');
    expect(code).toContain('_plcCTUD');
    expect(() => new Function(simulator.transpile(code))).not.toThrow();
  });

  it('transpiles IEC 61131-3 Structured Text with timers, tags, and conditionals', async () => {
    const st = `
      (* Motor Start/Stop + Timer *)
      VAR
        tDelay : TON;
        stepCount : CTU;
      END_VAR
      tDelay(IN := START_PB, PT := T#30ms);
      stepCount(CU := START_PB, R := I0.3, PV := 2);
      IF tDelay.Q THEN
        MOTOR := TRUE;
      ELSE
        MOTOR := FALSE;
      END_IF;
      AQ0.0 := LIMIT(0, AI0.0 / 4, 255);
    `;
    const code = generateArduinoCodeFromST(st, {
      tags: { I0_0: 'START_PB', Q0_0: 'MOTOR' },
    });
    expect(code).toContain('_st_tDelay_Q');
    expect(code).toContain('_st_stepCount_CV');
    expect(code).toContain('analogRead(14)');
    expect(code).toContain('analogWrite(6, _plcAQ6);');
    expect(() => new Function(simulator.transpile(code))).not.toThrow();

    simulator._loopCount = 0;
    simulator._MAX_TIGHT_ITERS = 1000;
    simulator.pinStates = {};
    simulator.pinModes = {};
    await simulator.compile(code);
    simulator._startExecution();
    try {
      await new Promise(resolve => setTimeout(resolve, 15));
      expect(simulator.pinStates.pin_8).toBe(0);
      simulator.pinStates.pin_2 = 0;
      await new Promise(resolve => setTimeout(resolve, 60));
      expect(simulator.pinStates.pin_8).toBe(1);
    } finally {
      simulator.stop();
    }
  });

  it('generates Modbus RTU telemetry frames with Serial.begin and rate limiting', () => {
    const code = generateArduinoCode({
      rungs: [{
        elements: [
          { type: 'NO', input: 'I0_0' },
          { type: 'SCALE', input: 'AI0_0', inMin: 0, inMax: 1023, outMin: 0, outMax: 100, dest: 'R0' },
          { type: 'MODBUS', slaveId: 3, regAddr: 12, source: 'R0', intervalMs: 250 },
        ],
        output: 'Q0_0',
      }],
    });
    expect(code).toContain('Serial.begin(9600);');
    expect(code).toContain('MB[id=3,fc=6,reg=12]=');
    expect(code).toContain('plcNow - _plcMB');
    expect(() => new Function(simulator.transpile(code))).not.toThrow();
  });

  it('validates and transpiles all built-in PLC example circuits', () => {
    const exampleFiles = [
      'plc_simple_output_control.json',
      'plc_series_interlock.json',
      'plc_ton_delayed_start.json',
      'plc_tof_delayed_off.json',
      'plc_ctu_event_counter.json',
      'plc_motor_latch_seal_in.json',
      'plc_analog_tank_level.json',
      'plc_st_traffic_controller.json',
    ];
    for (const file of exampleFiles) {
      const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'Examples', file), 'utf8'));
      const prog = normalizeProgram(data.circuit.plcProgram);
      const code = prog.mode === 'st'
        ? generateArduinoCodeFromST(prog.stCode, { inputMode: prog.inputMode, tags: prog.tags })
        : generateArduinoCode(prog);
      const js = simulator.transpile(code);
      expect(() => new Function(js)).not.toThrow();
    }
  });

  it('normalizes and persists HMI screen layouts in plcProgram', () => {
    const prog = normalizeProgram({
      mode: 'ladder',
      rungs: [{ elements: [{ type: 'NO', input: 'I0_0' }], output: 'Q0_0' }],
      hmi: {
        title: '  Pump House HMI  ',
        cols: 12,
        mode: 'edit',
        widgets: [
          { id: 'btn1', type: 'button', label: 'START', tag: 'M0_0', mode: 'toggle', col: 1, row: 1, w: 3, h: 2 },
          { id: 'tank1', type: 'tank', label: 'LEVEL', tag: 'AI0_0', min: 0, max: 1023, warnHigh: 80, critHigh: 95, col: 4, row: 1, w: 4, h: 4 },
          { id: 'mb1', type: 'numeric', label: 'TEMP', tag: 'MB:3:12', min: 0, max: 500, decimals: 1, col: 8, row: 1, w: 3, h: 2 },
          { id: 'bad', type: 'unknown_widget', tag: 'Q0_0', col: 1, row: 1, w: 2, h: 2 },
        ],
      },
    });

    expect(prog.hmi.title).toBe('Pump House HMI');
    expect(prog.hmi.mode).toBe('edit');
    expect(prog.hmi.widgets).toHaveLength(3);
    expect(prog.hmi.widgets[0]).toMatchObject({ id: 'btn1', type: 'button', tag: 'M0_0', mode: 'toggle' });
    expect(prog.hmi.widgets[1]).toMatchObject({ id: 'tank1', type: 'tank', warnHigh: 80, critHigh: 95 });
    expect(prog.hmi.widgets[2]).toMatchObject({ id: 'mb1', type: 'numeric', tag: 'MB:3:12', decimals: 1 });
  });

  it('bridges HMI overrides and live M0.x / R0–R3 state during Ladder & ST execution', async () => {
    const st = `
      IF M0.0 THEN
        Q0.0 := TRUE;
        R1 := R0 + 10;
      ELSE
        Q0.0 := FALSE;
        R1 := 0;
      END_IF;
      AQ0.0 := LIMIT(0, AI0.0 / 4, 255);
    `;
    const code = generateArduinoCodeFromST(st);
    simulator._loopCount = 0;
    simulator._MAX_TIGHT_ITERS = 1000;
    simulator.pinStates = {};
    simulator.pinModes = {};
    simulator._hmiOverrides = {};
    await simulator.compile(code);
    simulator._startExecution();

    try {
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(simulator._plcBridge).toBeTruthy();
      expect(simulator.pinStates.pin_8).toBe(0);

      // Drive internal marker M0.0, register R0, and analog override AI0.0 from HMI
      simulator._plcBridge.set('_plcM0_0', true);
      simulator._plcBridge.set('_plcRegR0', 32);
      simulator._hmiOverrides.pin_14 = 800;

      await new Promise(resolve => setTimeout(resolve, 35));
      expect(simulator.pinStates.pin_8).toBe(1);
      expect(simulator._plcBridge.get()._plcRegR1).toBe(42);
      expect(simulator.pinStates.pin_6).toBe(200);
    } finally {
      simulator.stop();
      expect(simulator._plcBridge).toBeNull();
      expect(simulator._hmiOverrides).toEqual({});
    }
  });

  it('parses Modbus RTU serial telemetry and builds customizable HMI widgets', () => {
    const hmi = new context.window.PLCHmiManager();
    hmi.onProgramLoaded({
      mode: 'ladder',
      rungs: [{ elements: [{ type: 'NO', input: 'I0_0' }], output: 'Q0_0' }],
    });
    expect(hmi.config.widgets.length).toBeGreaterThan(0);

    hmi._addWidget('gauge');
    expect(hmi.hasCustomConfig).toBe(true);
    const added = hmi.config.widgets[hmi.config.widgets.length - 1];
    expect(added.type).toBe('gauge');
    expect(hmi.getConfig().widgets.some(w => w.id === added.id)).toBe(true);

    hmi.onSerialData('MB[id=3,fc=6,reg=12]=42\n');
    expect(hmi._readNumber('MB:3:12')).toBe(42);
  });
});
