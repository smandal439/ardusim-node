'use strict';

(function (global) {
  const INPUTS = ['I0_0', 'I0_1', 'I0_2', 'I0_3', 'I0_4', 'I0_5'];
  const OUTPUTS = ['Q0_0', 'Q0_1', 'Q0_2', 'Q0_3', 'Q0_4'];
  const MARKERS = ['M0_0', 'M0_1', 'M0_2', 'M0_3', 'M0_4', 'M0_5', 'M0_6', 'M0_7'];
  const ANALOG_INPUTS = ['AI0_0', 'AI0_1', 'AI0_2', 'AI0_3'];
  const ANALOG_OUTPUTS = ['AQ0_0'];
  const REGISTERS = ['R0', 'R1', 'R2', 'R3'];

  const INPUT_PINS = { I0_0: 2, I0_1: 3, I0_2: 4, I0_3: 5, I0_4: 7, I0_5: 12 };
  const OUTPUT_PINS = { Q0_0: 8, Q0_1: 9, Q0_2: 10, Q0_3: 11, Q0_4: 13 };
  const ANALOG_INPUT_PINS = { AI0_0: 14, AI0_1: 15, AI0_2: 16, AI0_3: 17 };
  const ANALOG_OUTPUT_PINS = { AQ0_0: 6 };

  const CONTACT_OPERANDS = [...INPUTS, ...OUTPUTS, ...MARKERS];
  const COIL_TARGETS = [...OUTPUTS, ...MARKERS, ...ANALOG_OUTPUTS];
  const VALUE_SOURCES = [...ANALOG_INPUTS, ...REGISTERS, ...ANALOG_OUTPUTS];
  const VALUE_DESTS = [...REGISTERS, ...ANALOG_OUTPUTS];

  const CONTACT_TYPES = new Set(['NO', 'NC', 'P', 'N']);
  const TIMER_TYPES = new Set(['TON', 'TOF', 'TP', 'RTO']);
  const COUNTER_TYPES = new Set(['CTU', 'CTD', 'CTUD']);
  const COIL_TYPES = new Set(['COIL', 'NEG', 'SET', 'RESET', 'AO']);
  const CMP_OPS = new Set(['==', '!=', '>', '>=', '<', '<=']);
  const MATH_OPS = new Set(['MOV', 'ADD', 'SUB', 'MUL', 'DIV']);
  const HMI_WIDGET_TYPES = new Set(['button', 'switch', 'lamp', 'numeric', 'bar', 'gauge', 'slider', 'tank', 'alarm', 'label']);
  const HMI_BUTTON_MODES = new Set(['momentary', 'toggle', 'set', 'reset']);
  const HMI_ALIGNMENTS = new Set(['left', 'center', 'right']);
  const HMI_TAG_SET = new Set([...INPUTS, ...OUTPUTS, ...MARKERS, ...ANALOG_INPUTS, ...ANALOG_OUTPUTS, ...REGISTERS]);

  function isValidHmiTag(tag) {
    if (typeof tag !== 'string' || !tag) return false;
    if (HMI_TAG_SET.has(tag)) return true;
    return /^MB:(\d{1,3}):(\d{1,5})$/.test(tag);
  }

  function normalizeHmi(hmi) {
    if (!hmi || typeof hmi !== 'object') return null;
    const colsRaw = Number(hmi.cols ?? 12);
    const cols = Number.isFinite(colsRaw) ? Math.max(6, Math.min(16, Math.round(colsRaw))) : 12;
    const title = typeof hmi.title === 'string' && hmi.title.trim()
      ? hmi.title.trim().slice(0, 48)
      : 'PLC Operator HMI';
    const mode = hmi.mode === 'edit' ? 'edit' : 'run';
    const rawWidgets = Array.isArray(hmi.widgets) ? hmi.widgets.slice(0, 64) : [];
    const seenIds = new Set();
    const widgets = [];
    rawWidgets.forEach((w, idx) => {
      if (!w || typeof w !== 'object' || !HMI_WIDGET_TYPES.has(w.type)) return;
      let id = typeof w.id === 'string' && w.id.trim() ? w.id.trim().slice(0, 32) : `w_${idx + 1}`;
      if (seenIds.has(id)) id = `${id}_${idx + 1}`;
      seenIds.add(id);

      const width = Math.max(1, Math.min(cols, Math.round(Number(w.w) || (w.type === 'label' ? 4 : 3))));
      const height = Math.max(1, Math.min(8, Math.round(Number(w.h) || (w.type === 'tank' || w.type === 'gauge' ? 3 : 2))));
      const col = Math.max(1, Math.min(cols - width + 1, Math.round(Number(w.col) || 1)));
      const row = Math.max(1, Math.min(40, Math.round(Number(w.row) || 1)));
      const tag = w.type === 'label'
        ? ''
        : (isValidHmiTag(w.tag) ? w.tag : (w.type === 'button' || w.type === 'switch' ? 'I0_0' : (w.type === 'slider' ? 'AI0_0' : 'Q0_0')));

      const item = {
        id,
        type: w.type,
        label: typeof w.label === 'string' ? w.label.slice(0, 40) : '',
        tag,
        col,
        row,
        w: width,
        h: height,
      };
      if (typeof w.color === 'string' && w.color.trim()) item.color = w.color.trim().slice(0, 24);
      if (w.type === 'button') {
        item.mode = HMI_BUTTON_MODES.has(w.mode) ? w.mode : 'momentary';
        if (typeof w.onText === 'string' && w.onText.trim()) item.onText = w.onText.trim().slice(0, 16);
        if (typeof w.offText === 'string' && w.offText.trim()) item.offText = w.offText.trim().slice(0, 16);
      }
      if (w.type === 'switch' || w.type === 'lamp') {
        if (w.invert) item.invert = true;
        if (typeof w.onText === 'string' && w.onText.trim()) item.onText = w.onText.trim().slice(0, 16);
        if (typeof w.offText === 'string' && w.offText.trim()) item.offText = w.offText.trim().slice(0, 16);
      }
      if (w.type === 'numeric' || w.type === 'bar' || w.type === 'gauge' || w.type === 'slider' || w.type === 'tank') {
        const min = Number(w.min ?? 0);
        const max = Number(w.max ?? (tag.startsWith('AI') ? 1023 : (tag.startsWith('AQ') ? 255 : 100)));
        item.min = Number.isFinite(min) ? min : 0;
        item.max = Number.isFinite(max) && max !== item.min ? max : item.min + 100;
        if (typeof w.unit === 'string' && w.unit.trim()) item.unit = w.unit.trim().slice(0, 12);
        if (w.type === 'slider') {
          const step = Number(w.step ?? 1);
          item.step = Number.isFinite(step) && step > 0 ? step : 1;
        }
        if (w.type === 'numeric' || w.type === 'gauge' || w.type === 'tank' || w.type === 'bar') {
          if (Number.isFinite(Number(w.decimals))) {
            item.decimals = Math.max(0, Math.min(3, Math.round(Number(w.decimals))));
          }
          if (w.scale !== undefined && Number.isFinite(Number(w.scale))) item.scale = Number(w.scale);
          if (w.offset !== undefined && Number.isFinite(Number(w.offset))) item.offset = Number(w.offset);
          if (w.warnHigh !== null && w.warnHigh !== undefined && w.warnHigh !== '' && Number.isFinite(Number(w.warnHigh))) {
            item.warnHigh = Number(w.warnHigh);
          }
          if (w.critHigh !== null && w.critHigh !== undefined && w.critHigh !== '' && Number.isFinite(Number(w.critHigh))) {
            item.critHigh = Number(w.critHigh);
          }
        }
      }
      if (w.type === 'alarm') {
        item.alarmOp = CMP_OPS.has(w.alarmOp) ? w.alarmOp : '>=';
        item.alarmVal = Number.isFinite(Number(w.alarmVal)) ? Number(w.alarmVal) : 1;
        if (typeof w.message === 'string' && w.message.trim()) item.message = w.message.trim().slice(0, 80);
      }
      if (w.type === 'label') {
        if (HMI_ALIGNMENTS.has(w.align)) item.align = w.align;
      }
      widgets.push(item);
    });
    return { title, cols, mode, widgets };
  }

  function defaultProgram() {
    return {
      mode: 'code',
      rungs: [{ elements: [{ type: 'NO', input: 'I0_0' }], output: 'Q0_0' }],
    };
  }

  function isValidOperandOrConst(val) {
    if (VALUE_SOURCES.includes(val)) return true;
    const n = Number(val);
    return val !== '' && val !== null && val !== undefined && Number.isFinite(n);
  }

  function normalizeElement(element, rungIndex, elementIndex, depth = 0) {
    if (!element || typeof element !== 'object') {
      throw new Error(`Element ${elementIndex + 1} in rung ${rungIndex + 1} is invalid.`);
    }
    if (CONTACT_TYPES.has(element.type)) {
      if (!CONTACT_OPERANDS.includes(element.input)) {
        throw new Error(`Element ${elementIndex + 1} in rung ${rungIndex + 1} has an invalid input.`);
      }
      return { type: element.type, input: element.input };
    }
    if (TIMER_TYPES.has(element.type) || COUNTER_TYPES.has(element.type)) {
      const preset = Number(element.preset);
      const presetLimit = COUNTER_TYPES.has(element.type) ? 65535 : 600000;
      if (!Number.isInteger(preset) || preset < 1 || preset > presetLimit) {
        throw new Error(`Element ${elementIndex + 1} in rung ${rungIndex + 1} needs a preset from 1 to ${presetLimit}.`);
      }
      const normalized = { type: element.type, preset };
      if (element.type === 'RTO' || COUNTER_TYPES.has(element.type)) {
        if (!CONTACT_OPERANDS.includes(element.resetInput)) {
          throw new Error(`${element.type} in rung ${rungIndex + 1} has an invalid reset input.`);
        }
        normalized.resetInput = element.resetInput;
      }
      if (element.type === 'CTUD') {
        if (!CONTACT_OPERANDS.includes(element.downInput)) {
          throw new Error(`CTUD in rung ${rungIndex + 1} has an invalid down input.`);
        }
        normalized.downInput = element.downInput;
      }
      return normalized;
    }
    if (element.type === 'CMP') {
      if (!VALUE_SOURCES.includes(element.left)) {
        throw new Error(`CMP in rung ${rungIndex + 1} has an invalid left operand.`);
      }
      const op = CMP_OPS.has(element.op) ? element.op : '>';
      if (!isValidOperandOrConst(element.right)) {
        throw new Error(`CMP in rung ${rungIndex + 1} has an invalid right operand.`);
      }
      const right = VALUE_SOURCES.includes(element.right) ? element.right : Math.round(Number(element.right));
      return { type: 'CMP', left: element.left, op, right };
    }
    if (element.type === 'SCALE') {
      if (!VALUE_SOURCES.includes(element.input)) {
        throw new Error(`SCALE in rung ${rungIndex + 1} has an invalid source.`);
      }
      if (!VALUE_DESTS.includes(element.dest)) {
        throw new Error(`SCALE in rung ${rungIndex + 1} has an invalid destination.`);
      }
      const inMin = Number(element.inMin ?? 0);
      const inMax = Number(element.inMax ?? 1023);
      const outMin = Number(element.outMin ?? 0);
      const outMax = Number(element.outMax ?? 255);
      if (![inMin, inMax, outMin, outMax].every(Number.isFinite)) {
        throw new Error(`SCALE in rung ${rungIndex + 1} requires numeric range limits.`);
      }
      return {
        type: 'SCALE',
        input: element.input,
        inMin: Math.round(inMin),
        inMax: Math.round(inMax),
        outMin: Math.round(outMin),
        outMax: Math.round(outMax),
        dest: element.dest,
      };
    }
    if (element.type === 'MATH') {
      const op = MATH_OPS.has(element.op) ? element.op : 'MOV';
      if (!isValidOperandOrConst(element.a) || (op !== 'MOV' && !isValidOperandOrConst(element.b))) {
        throw new Error(`MATH in rung ${rungIndex + 1} has an invalid operand.`);
      }
      if (!VALUE_DESTS.includes(element.dest)) {
        throw new Error(`MATH in rung ${rungIndex + 1} has an invalid destination.`);
      }
      const a = VALUE_SOURCES.includes(element.a) ? element.a : Math.round(Number(element.a));
      const out = { type: 'MATH', op, a, dest: element.dest };
      if (op !== 'MOV') {
        out.b = VALUE_SOURCES.includes(element.b) ? element.b : Math.round(Number(element.b));
      }
      return out;
    }
    if (element.type === 'BRANCH') {
      if (depth >= 3) {
        throw new Error(`Branches nested more than 3 levels deep are not supported in rung ${rungIndex + 1}.`);
      }
      if (!Array.isArray(element.paths) || element.paths.length < 2 || element.paths.length > 4) {
        throw new Error(`BRANCH in rung ${rungIndex + 1} must have 2 to 4 parallel paths.`);
      }
      const paths = element.paths.map((path, pathIdx) => {
        if (!Array.isArray(path) || path.length > 8) {
          throw new Error(`Branch path ${pathIdx + 1} in rung ${rungIndex + 1} is invalid.`);
        }
        return path.map((subEl, subIdx) => normalizeElement(subEl, rungIndex, subIdx, depth + 1));
      });
      return { type: 'BRANCH', paths };
    }
    if (element.type === 'MODBUS') {
      const slaveId = Number(element.slaveId ?? 1);
      const regAddr = Number(element.regAddr ?? 0);
      const intervalMs = Number(element.intervalMs ?? 500);
      if (!Number.isInteger(slaveId) || slaveId < 1 || slaveId > 247) {
        throw new Error(`MODBUS in rung ${rungIndex + 1} needs a slaveId from 1 to 247.`);
      }
      if (!Number.isInteger(regAddr) || regAddr < 0 || regAddr > 65535) {
        throw new Error(`MODBUS in rung ${rungIndex + 1} needs a register address from 0 to 65535.`);
      }
      if (!Number.isInteger(intervalMs) || intervalMs < 50 || intervalMs > 60000) {
        throw new Error(`MODBUS in rung ${rungIndex + 1} needs an interval from 50 to 60000 ms.`);
      }
      if (!VALUE_SOURCES.includes(element.source)) {
        throw new Error(`MODBUS in rung ${rungIndex + 1} has an invalid source.`);
      }
      return { type: 'MODBUS', slaveId, regAddr, source: element.source, intervalMs };
    }
    throw new Error(`Element ${elementIndex + 1} in rung ${rungIndex + 1} has an unsupported type.`);
  }

  function normalizeProgram(program) {
    if (!program || typeof program !== 'object' || !Array.isArray(program.rungs)) {
      throw new Error('Invalid PLC program: expected a rungs list.');
    }
    if (program.rungs.length > 100) throw new Error('A PLC program cannot contain more than 100 rungs.');

    const rungs = program.rungs.map((rung, rungIndex) => {
      if (!rung || typeof rung !== 'object' || !Array.isArray(rung.elements)) {
        throw new Error(`Rung ${rungIndex + 1} is invalid.`);
      }
      if (rung.elements.length > 16) throw new Error(`Rung ${rungIndex + 1} has more than 16 elements.`);

      const coilType = rung.coilType && COIL_TYPES.has(rung.coilType) ? rung.coilType : 'COIL';
      if (rung.coilType && !COIL_TYPES.has(rung.coilType)) {
        throw new Error(`Rung ${rungIndex + 1} has an unsupported coil type.`);
      }
      if (coilType === 'AO') {
        if (!ANALOG_OUTPUTS.includes(rung.output)) {
          throw new Error(`Rung ${rungIndex + 1} AO coil must target an analog output (AQ0.0).`);
        }
      } else if (!OUTPUTS.includes(rung.output) && !MARKERS.includes(rung.output)) {
        throw new Error(`Rung ${rungIndex + 1} has an invalid output.`);
      }

      const elements = rung.elements.map((element, elementIndex) => normalizeElement(element, rungIndex, elementIndex));
      const normalizedRung = { elements, output: rung.output };
      if (coilType !== 'COIL') normalizedRung.coilType = coilType;
      if (coilType === 'AO') {
        normalizedRung.aoSource = isValidOperandOrConst(rung.aoSource)
          ? (VALUE_SOURCES.includes(rung.aoSource) ? rung.aoSource : Math.max(0, Math.min(255, Math.round(Number(rung.aoSource)))))
          : 255;
      }
      if (typeof rung.comment === 'string' && rung.comment.trim()) {
        normalizedRung.comment = rung.comment.trim().slice(0, 120);
      }
      return normalizedRung;
    });

    const mode = program.mode === 'ladder' ? 'ladder' : (program.mode === 'st' ? 'st' : 'code');
    const result = { mode, rungs };
    if (program.inputMode === 'source') result.inputMode = 'source';
    if (program.tags && typeof program.tags === 'object' && !Array.isArray(program.tags)) {
      const cleanTags = {};
      for (const [k, v] of Object.entries(program.tags)) {
        if (typeof v === 'string' && v.trim()) cleanTags[k] = v.trim().slice(0, 24);
      }
      if (Object.keys(cleanTags).length > 0) result.tags = cleanTags;
    }
    if (typeof program.stCode === 'string' && program.stCode.length > 0) {
      result.stCode = program.stCode;
    }
    const normalizedHmi = normalizeHmi(program.hmi);
    if (normalizedHmi) {
      result.hmi = normalizedHmi;
    }
    return result;
  }

  function operandReadExpr(operand, inputMode, usedTracker) {
    if (INPUTS.includes(operand)) {
      const pin = INPUT_PINS[operand];
      const activeLevel = inputMode === 'source' ? 'HIGH' : 'LOW';
      return `(digitalRead(${pin}) == ${activeLevel})`;
    }
    if (OUTPUTS.includes(operand)) {
      const pin = OUTPUT_PINS[operand];
      usedTracker.readOutputs.add(pin);
      return `_plcImgQ${pin}`;
    }
    if (MARKERS.includes(operand)) {
      usedTracker.markers.add(operand);
      return `_plc${operand}`;
    }
    return 'false';
  }

  function valueReadExpr(operand, usedTracker) {
    if (ANALOG_INPUTS.includes(operand)) {
      const pin = ANALOG_INPUT_PINS[operand];
      usedTracker.analogInputs.add(pin);
      return `_plcAI${pin}`;
    }
    if (REGISTERS.includes(operand)) {
      usedTracker.registers.add(operand);
      return `_plcReg${operand}`;
    }
    if (ANALOG_OUTPUTS.includes(operand)) {
      const pin = ANALOG_OUTPUT_PINS[operand];
      usedTracker.analogOutputs.add(pin);
      return `_plcAQ${pin}`;
    }
    return `${Math.round(Number(operand) || 0)}`;
  }

  function destWriteLines(dest, valueExpr, usedTracker) {
    if (REGISTERS.includes(dest)) {
      usedTracker.registers.add(dest);
      return [`    _plcReg${dest} = ${valueExpr};`];
    }
    if (ANALOG_OUTPUTS.includes(dest)) {
      const pin = ANALOG_OUTPUT_PINS[dest];
      usedTracker.analogOutputs.add(pin);
      return [`    _plcAQ${pin} = constrain((int)(${valueExpr}), 0, 255);`];
    }
    return [];
  }

  function generateArduinoCode(program) {
    const normalized = normalizeProgram(program);
    const rungs = normalized.rungs;
    if (rungs.length === 0) throw new Error('Add at least one rung before running the PLC program.');

    const inputMode = normalized.inputMode === 'source' ? 'source' : 'sink';
    const declarations = [];
    const loopLines = [];
    const usedTracker = {
      readOutputs: new Set(),
      latchedOutputs: new Set(),
      markers: new Set(),
      latchedMarkers: new Set(),
      analogInputs: new Set(),
      analogOutputs: new Set(),
      registers: new Set(),
      needsClock: false,
      needsSerial: false,
    };

    const outputPins = new Set();
    const writtenMarkers = new Set();
    rungs.forEach(rung => {
      const coilType = rung.coilType || 'COIL';
      if (coilType === 'AO') {
        usedTracker.analogOutputs.add(ANALOG_OUTPUT_PINS[rung.output]);
      } else if (OUTPUTS.includes(rung.output)) {
        const pin = OUTPUT_PINS[rung.output];
        outputPins.add(pin);
        if (coilType === 'SET' || coilType === 'RESET') usedTracker.latchedOutputs.add(pin);
      } else if (MARKERS.includes(rung.output)) {
        usedTracker.markers.add(rung.output);
        writtenMarkers.add(rung.output);
        if (coilType === 'SET' || coilType === 'RESET') usedTracker.latchedMarkers.add(rung.output);
      }
    });

    let blockIndex = 0;

    function emitElement(element, rungVar) {
      if (CONTACT_TYPES.has(element.type)) {
        if (INPUTS.includes(element.input) && (element.type === 'NO' || element.type === 'NC')) {
          const pin = INPUT_PINS[element.input];
          const isActiveHigh = inputMode === 'source';
          const expectHigh = element.type === 'NO' ? isActiveHigh : !isActiveHigh;
          loopLines.push(`  ${rungVar} = ${rungVar} && (digitalRead(${pin}) == ${expectHigh ? 'HIGH' : 'LOW'});`);
          return;
        }
        const activeExpr = operandReadExpr(element.input, inputMode, usedTracker);
        if (element.type === 'NO') {
          loopLines.push(`  ${rungVar} = ${rungVar} && ${activeExpr};`);
        } else if (element.type === 'NC') {
          loopLines.push(`  ${rungVar} = ${rungVar} && !${activeExpr};`);
        } else {
          const id = blockIndex++;
          const prefix = `_plcEdge${id}`;
          declarations.push(`bool ${prefix}Prev = false;`);
          loopLines.push(`  bool ${prefix}Cur = ${activeExpr};`);
          const edgeCond = element.type === 'P'
            ? `(${prefix}Cur && !${prefix}Prev)`
            : `(!${prefix}Cur && ${prefix}Prev)`;
          loopLines.push(`  ${rungVar} = ${rungVar} && ${edgeCond};`);
          loopLines.push(`  ${prefix}Prev = ${prefix}Cur;`);
        }
        return;
      }

      if (element.type === 'BRANCH') {
        const id = blockIndex++;
        const branchVar = `_plcBranch${id}`;
        loopLines.push(`  bool ${branchVar} = false;`);
        element.paths.forEach((path, pathIdx) => {
          const pathVar = `_plcPath${id}_${pathIdx}`;
          loopLines.push(`  bool ${pathVar} = ${rungVar};`);
          path.forEach(subEl => emitElement(subEl, pathVar));
          loopLines.push(`  ${branchVar} = ${branchVar} || ${pathVar};`);
        });
        loopLines.push(`  ${rungVar} = ${branchVar};`);
        return;
      }

      if (element.type === 'CMP') {
        const left = valueReadExpr(element.left, usedTracker);
        const right = valueReadExpr(element.right, usedTracker);
        loopLines.push(`  ${rungVar} = ${rungVar} && ((${left}) ${element.op} (${right}));`);
        return;
      }

      if (element.type === 'SCALE') {
        const id = blockIndex++;
        const inExpr = valueReadExpr(element.input, usedTracker);
        const lo = Math.min(element.outMin, element.outMax);
        const hi = Math.max(element.outMin, element.outMax);
        loopLines.push(`  if (${rungVar}) {`);
        loopLines.push(`    long _plcScaleIn${id} = ${inExpr};`);
        if (element.inMax === element.inMin) {
          loopLines.push(`    long _plcScaleVal${id} = ${element.outMin};`);
        } else {
          loopLines.push(`    long _plcScaleVal${id} = ${element.outMin} + ((_plcScaleIn${id} - ${element.inMin}) * (${element.outMax - element.outMin})) / (${element.inMax - element.inMin});`);
        }
        loopLines.push(`    if (_plcScaleVal${id} < ${lo}) _plcScaleVal${id} = ${lo};`);
        loopLines.push(`    if (_plcScaleVal${id} > ${hi}) _plcScaleVal${id} = ${hi};`);
        loopLines.push(...destWriteLines(element.dest, `_plcScaleVal${id}`, usedTracker));
        loopLines.push('  }');
        return;
      }

      if (element.type === 'MATH') {
        const aExpr = valueReadExpr(element.a, usedTracker);
        let expr = aExpr;
        if (element.op === 'ADD') expr = `(${aExpr} + ${valueReadExpr(element.b, usedTracker)})`;
        else if (element.op === 'SUB') expr = `(${aExpr} - ${valueReadExpr(element.b, usedTracker)})`;
        else if (element.op === 'MUL') expr = `(${aExpr} * ${valueReadExpr(element.b, usedTracker)})`;
        else if (element.op === 'DIV') {
          const bExpr = valueReadExpr(element.b, usedTracker);
          expr = `((${bExpr}) != 0 ? (${aExpr} / (${bExpr})) : 0)`;
        }
        loopLines.push(`  if (${rungVar}) {`);
        loopLines.push(...destWriteLines(element.dest, expr, usedTracker));
        loopLines.push('  }');
        return;
      }

      if (element.type === 'MODBUS') {
        const id = blockIndex++;
        const prefix = `_plcMB${id}`;
        const srcExpr = valueReadExpr(element.source, usedTracker);
        usedTracker.needsClock = true;
        usedTracker.needsSerial = true;
        declarations.push(`unsigned long ${prefix}Last = 0;`, `bool ${prefix}Init = false;`);
        loopLines.push(`  if (${rungVar} && (!${prefix}Init || (plcNow - ${prefix}Last >= ${element.intervalMs}))) {`);
        loopLines.push(`    ${prefix}Init = true; ${prefix}Last = plcNow;`);
        loopLines.push(`    Serial.print("MB[id=${element.slaveId},fc=6,reg=${element.regAddr}]=");`);
        loopLines.push(`    Serial.println(${srcExpr});`);
        loopLines.push('  }');
        return;
      }

      const id = blockIndex++;
      const prefix = `_plc${element.type}${id}`;
      const preset = `${element.preset}`;
      if (element.type === 'TON') {
        declarations.push(`unsigned long ${prefix}Start = 0;`, `bool ${prefix}Active = false;`, `bool ${prefix}Q = false;`);
        usedTracker.needsClock = true;
        loopLines.push(`  if (${rungVar}) {`);
        loopLines.push(`    if (!${prefix}Active) { ${prefix}Active = true; ${prefix}Start = plcNow; }`);
        loopLines.push(`    ${prefix}Q = (plcNow - ${prefix}Start >= ${preset});`);
        loopLines.push(`  } else { ${prefix}Active = false; ${prefix}Q = false; }`);
        loopLines.push(`  ${rungVar} = ${prefix}Q;`);
      } else if (element.type === 'TOF') {
        declarations.push(`unsigned long ${prefix}Start = 0;`, `bool ${prefix}Q = false;`);
        usedTracker.needsClock = true;
        loopLines.push(`  if (${rungVar}) { ${prefix}Q = true; ${prefix}Start = plcNow; }`);
        loopLines.push(`  else if (${prefix}Q && (plcNow - ${prefix}Start >= ${preset})) { ${prefix}Q = false; }`);
        loopLines.push(`  ${rungVar} = ${prefix}Q;`);
      } else if (element.type === 'TP') {
        declarations.push(`unsigned long ${prefix}Start = 0;`, `bool ${prefix}Active = false;`, `bool ${prefix}Prev = false;`, `bool ${prefix}Q = false;`);
        usedTracker.needsClock = true;
        loopLines.push(`  if (!${prefix}Active && ${rungVar} && !${prefix}Prev) { ${prefix}Active = true; ${prefix}Start = plcNow; }`);
        loopLines.push(`  ${prefix}Prev = ${rungVar};`);
        loopLines.push(`  if (${prefix}Active && (plcNow - ${prefix}Start >= ${preset})) { ${prefix}Active = false; }`);
        loopLines.push(`  ${prefix}Q = ${prefix}Active;`);
        loopLines.push(`  ${rungVar} = ${prefix}Q;`);
      } else if (element.type === 'RTO') {
        const resetExpr = operandReadExpr(element.resetInput, inputMode, usedTracker);
        declarations.push(`unsigned long ${prefix}Accum = 0;`, `unsigned long ${prefix}Last = 0;`, `bool ${prefix}Running = false;`, `bool ${prefix}Q = false;`);
        usedTracker.needsClock = true;
        loopLines.push(`  if (${resetExpr}) { ${prefix}Accum = 0; ${prefix}Q = false; ${prefix}Running = false; }`);
        loopLines.push(`  else if (${rungVar}) {`);
        loopLines.push(`    if (!${prefix}Running) { ${prefix}Running = true; ${prefix}Last = plcNow; }`);
        loopLines.push(`    else { ${prefix}Accum += (plcNow - ${prefix}Last); ${prefix}Last = plcNow; }`);
        loopLines.push(`    if (${prefix}Accum >= ${preset}) { ${prefix}Accum = ${preset}; ${prefix}Q = true; }`);
        loopLines.push('  } else { ' + `${prefix}Running = false;` + ' }');
        loopLines.push(`  ${rungVar} = ${prefix}Q;`);
      } else if (element.type === 'CTU') {
        const resetExpr = operandReadExpr(element.resetInput, inputMode, usedTracker);
        declarations.push(`unsigned int ${prefix}Count = 0;`, `bool ${prefix}Previous = false;`);
        loopLines.push(`  if (${resetExpr}) { ${prefix}Count = 0; }`);
        loopLines.push(`  if (${rungVar} && !${prefix}Previous && ${prefix}Count < ${preset}) { ${prefix}Count++; }`);
        loopLines.push(`  ${prefix}Previous = ${rungVar};`);
        loopLines.push(`  ${rungVar} = ${rungVar} && (${prefix}Count >= ${preset});`);
      } else if (element.type === 'CTD') {
        const resetExpr = operandReadExpr(element.resetInput, inputMode, usedTracker);
        declarations.push(`unsigned int ${prefix}Count = ${preset};`, `bool ${prefix}Previous = false;`);
        loopLines.push(`  if (${resetExpr}) { ${prefix}Count = ${preset}; }`);
        loopLines.push(`  if (${rungVar} && !${prefix}Previous && ${prefix}Count > 0) { ${prefix}Count--; }`);
        loopLines.push(`  ${prefix}Previous = ${rungVar};`);
        loopLines.push(`  ${rungVar} = (${prefix}Count == 0);`);
      } else if (element.type === 'CTUD') {
        const resetExpr = operandReadExpr(element.resetInput, inputMode, usedTracker);
        const downExpr = operandReadExpr(element.downInput, inputMode, usedTracker);
        declarations.push(`unsigned int ${prefix}Count = 0;`, `bool ${prefix}PrevUp = false;`, `bool ${prefix}PrevDown = false;`);
        loopLines.push(`  if (${resetExpr}) { ${prefix}Count = 0; }`);
        loopLines.push(`  else {`);
        loopLines.push(`    if (${rungVar} && !${prefix}PrevUp && ${prefix}Count < 65535) { ${prefix}Count++; }`);
        loopLines.push(`    if (${downExpr} && !${prefix}PrevDown && ${prefix}Count > 0) { ${prefix}Count--; }`);
        loopLines.push(`  }`);
        loopLines.push(`  ${prefix}PrevUp = ${rungVar};`);
        loopLines.push(`  ${prefix}PrevDown = ${downExpr};`);
        loopLines.push(`  ${rungVar} = (${prefix}Count >= ${preset});`);
      }
    }

    rungs.forEach((rung, rungIndex) => {
      const rungName = `_plcRung${rungIndex}`;
      if (rung.comment) loopLines.push(`  // Rung ${rungIndex + 1}: ${rung.comment}`);
      loopLines.push(`  bool ${rungName} = true;`);
      rung.elements.forEach(element => emitElement(element, rungName));

      const coilType = rung.coilType || 'COIL';
      if (coilType === 'AO') {
        const pin = ANALOG_OUTPUT_PINS[rung.output];
        const srcExpr = valueReadExpr(rung.aoSource, usedTracker);
        loopLines.push(`  if (${rungName}) { _plcAQ${pin} = constrain((int)(${srcExpr}), 0, 255); }`);
      } else if (OUTPUTS.includes(rung.output)) {
        const pin = OUTPUT_PINS[rung.output];
        if (coilType === 'SET') loopLines.push(`  if (${rungName}) { _plcOutput${pin} = true; }`);
        else if (coilType === 'RESET') loopLines.push(`  if (${rungName}) { _plcOutput${pin} = false; }`);
        else if (coilType === 'NEG') loopLines.push(`  _plcOutput${pin} = _plcOutput${pin} || !${rungName};`);
        else loopLines.push(`  _plcOutput${pin} = _plcOutput${pin} || ${rungName};`);
      } else if (MARKERS.includes(rung.output)) {
        const mVar = `_plcNext${rung.output}`;
        if (coilType === 'SET') loopLines.push(`  if (${rungName}) { ${mVar} = true; }`);
        else if (coilType === 'RESET') loopLines.push(`  if (${rungName}) { ${mVar} = false; }`);
        else if (coilType === 'NEG') loopLines.push(`  ${mVar} = ${mVar} || !${rungName};`);
        else loopLines.push(`  ${mVar} = ${mVar} || ${rungName};`);
      }
    });

    const imageOutputPins = new Set([...usedTracker.readOutputs, ...usedTracker.latchedOutputs]);
    for (const pin of [...imageOutputPins].sort((a, b) => a - b)) {
      declarations.push(`bool _plcImgQ${pin} = false;`);
    }
    for (const m of [...usedTracker.markers].sort()) {
      declarations.push(`bool _plc${m} = false;`);
    }
    for (const r of [...usedTracker.registers].sort()) {
      declarations.push(`long _plcReg${r} = 0;`);
    }
    for (const pin of [...usedTracker.analogOutputs].sort((a, b) => a - b)) {
      declarations.push(`int _plcAQ${pin} = 0;`);
    }

    const analogReads = [...usedTracker.analogInputs].sort((a, b) => a - b)
      .map(pin => `  int _plcAI${pin} = analogRead(${pin});`);

    const outputStateDeclarations = [...outputPins].sort((a, b) => a - b)
      .map(pin => `  bool _plcOutput${pin} = ${usedTracker.latchedOutputs.has(pin) ? `_plcImgQ${pin}` : 'false'};`);
    const markerStateDeclarations = [...writtenMarkers].sort()
      .map(m => `  bool _plcNext${m} = ${usedTracker.latchedMarkers.has(m) ? `_plc${m}` : 'false'};`);

    const outputWrites = [];
    for (const pin of [...outputPins].sort((a, b) => a - b)) {
      if (imageOutputPins.has(pin)) outputWrites.push(`  _plcImgQ${pin} = _plcOutput${pin};`);
      outputWrites.push(`  digitalWrite(${pin}, _plcOutput${pin} ? HIGH : LOW);`);
    }
    for (const m of [...writtenMarkers].sort()) {
      outputWrites.push(`  _plc${m} = _plcNext${m};`);
    }
    for (const pin of [...usedTracker.analogOutputs].sort((a, b) => a - b)) {
      outputWrites.push(`  analogWrite(${pin}, _plcAQ${pin});`);
    }

    const pinModeType = inputMode === 'source' ? 'INPUT' : 'INPUT_PULLUP';
    const inputSetup = INPUTS.map(input => `  pinMode(${INPUT_PINS[input]}, ${pinModeType});`).join('\n');
    const outputSetup = [...new Set(Object.values(OUTPUT_PINS))].map(pin =>
      `  pinMode(${pin}, OUTPUT);\n  digitalWrite(${pin}, LOW);`).join('\n');
    const aoSetup = [...usedTracker.analogOutputs].sort((a, b) => a - b).map(pin =>
      `  pinMode(${pin}, OUTPUT);\n  analogWrite(${pin}, 0);`).join('\n');

    const polarityNote = inputMode === 'source'
      ? '// I0.0–I0.5 inputs are active-high (source); Q0.0–Q0.4 map to pins 8–11,13.'
      : '// I0.x inputs are active-low; Q0.x outputs map to Arduino digital pins 8-11,13.';

    return [
      '// Generated by ArduSim Ladder Diagram editor.',
      polarityNote,
      ...declarations,
      '',
      'void setup() {',
      ...(usedTracker.needsSerial ? ['  Serial.begin(9600);'] : []),
      inputSetup,
      outputSetup,
      ...(aoSetup ? [aoSetup] : []),
      '}',
      '',
      'void loop() {',
      ...(usedTracker.needsClock ? ['  const unsigned long plcNow = millis();'] : []),
      ...analogReads,
      ...outputStateDeclarations,
      ...markerStateDeclarations,
      ...loopLines,
      ...outputWrites,
      '}',
    ].join('\n');
  }

  const ST_TEMPLATES = {
    seal: [
      '(* Start / Stop Motor Seal-In Latch *)',
      'Q0.0 := (I0.0 OR Q0.0) AND NOT I0.1;',
    ].join('\n'),
    timer: [
      'VAR',
      '  delayOn : TON;',
      'END_VAR',
      '',
      'delayOn(IN := I0.0, PT := T#2s);',
      'Q0.0 := delayOn.Q;',
    ].join('\n'),
    analog: [
      '(* Analog Threshold & Proportional Output *)',
      'IF AI0.0 >= 512 THEN',
      '  Q0.0 := TRUE;',
      'ELSE',
      '  Q0.0 := FALSE;',
      'END_IF;',
      'AQ0.0 := LIMIT(0, AI0.0 / 4, 255);',
    ].join('\n'),
  };

  function defaultSTCode() {
    return ST_TEMPLATES.seal;
  }

  function parseSTTimeLiteral(raw) {
    const m = /^T#(\d+(?:\.\d+)?)(ms|s|m)$/i.exec(raw.trim());
    if (!m) return null;
    const num = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === 'ms') return String(Math.round(num));
    if (unit === 's') return String(Math.round(num * 1000));
    return String(Math.round(num * 60000));
  }

  function generateArduinoCodeFromST(stSource, options = {}) {
    const source = String(stSource || '');
    const inputMode = options.inputMode === 'source' ? 'source' : 'sink';
    const tags = options.tags && typeof options.tags === 'object' ? options.tags : {};

    // Strip (* ... *) and // ... comments
    const stripped = source
      .replace(/\(\*[\s\S]*?\*\)/g, '')
      .replace(/\/\/[^\n]*/g, '');

    if (!stripped.trim()) {
      throw new Error('Structured Text program is empty.');
    }

    const declarations = [];
    const varTypes = {};
    const fbInstances = {};
    const usedTracker = {
      outputs: new Set(),
      markers: new Set(),
      analogInputs: new Set(),
      analogOutputs: new Set(),
      registers: new Set(),
      needsClock: false,
      needsSerial: false,
    };

    // Build reverse tag alias lookup (case-sensitive / exact identifier)
    const tagToAddr = {};
    for (const [addr, alias] of Object.entries(tags)) {
      const clean = String(alias || '').trim();
      if (/^[A-Za-z_]\w*$/.test(clean)) tagToAddr[clean] = addr;
    }

    // Parse VAR ... END_VAR blocks
    let body = stripped.replace(/\bVAR\b([\s\S]*?)\bEND_VAR\b/gi, (_, block) => {
      const lines = block.split(';').map(s => s.trim()).filter(Boolean);
      for (const line of lines) {
        const m = /^([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)(?:\s*:=\s*(.+))?$/i.exec(line);
        if (!m) throw new Error(`Invalid ST variable declaration: "${line}"`);
        const [, name, rawType, initRaw] = m;
        const type = rawType.toUpperCase();
        if (type === 'BOOL') {
          varTypes[name] = 'BOOL';
          const init = initRaw ? (/^true$/i.test(initRaw.trim()) ? 'true' : 'false') : 'false';
          declarations.push(`bool _st_${name} = ${init};`);
        } else if (type === 'INT' || type === 'DINT' || type === 'WORD') {
          varTypes[name] = 'INT';
          const init = initRaw ? Math.round(Number(initRaw.trim()) || 0) : 0;
          declarations.push(`long _st_${name} = ${init};`);
        } else if (type === 'REAL') {
          varTypes[name] = 'REAL';
          const init = initRaw ? (Number(initRaw.trim()) || 0) : 0;
          declarations.push(`float _st_${name} = ${init};`);
        } else if (type === 'TON' || type === 'TOF' || type === 'TP' || type === 'CTU') {
          fbInstances[name] = type;
          if (type === 'TON' || type === 'TP') {
            usedTracker.needsClock = true;
            declarations.push(`unsigned long _st_${name}_Start = 0;`, `bool _st_${name}_Active = false;`, `bool _st_${name}_Prev = false;`, `bool _st_${name}_Q = false;`, `unsigned long _st_${name}_ET = 0;`);
          } else if (type === 'TOF') {
            usedTracker.needsClock = true;
            declarations.push(`unsigned long _st_${name}_Start = 0;`, `bool _st_${name}_Q = false;`, `unsigned long _st_${name}_ET = 0;`);
          } else {
            declarations.push(`unsigned int _st_${name}_CV = 0;`, `bool _st_${name}_Prev = false;`, `bool _st_${name}_Q = false;`);
          }
        } else {
          throw new Error(`Unsupported ST type "${rawType}" for ${name}.`);
        }
      }
      return '';
    });

    // Remove optional PROGRAM name / END_PROGRAM wrapper
    body = body.replace(/^\s*PROGRAM\s+[A-Za-z_]\w*\s*/i, '').replace(/\bEND_PROGRAM\s*;?\s*$/i, '');

    function resolveAddr(token) {
      const normalized = tagToAddr[token] || token.replace(/^AQ0\.0$/i, 'AQ0_0').replace(/\./g, '_');
      if (INPUTS.includes(normalized)) return { kind: 'I', addr: normalized };
      if (OUTPUTS.includes(normalized)) return { kind: 'Q', addr: normalized };
      if (MARKERS.includes(normalized)) return { kind: 'M', addr: normalized };
      if (ANALOG_INPUTS.includes(normalized)) return { kind: 'AI', addr: normalized };
      if (normalized === 'AQ0' || ANALOG_OUTPUTS.includes(normalized)) return { kind: 'AQ', addr: 'AQ0_0' };
      if (REGISTERS.includes(normalized)) return { kind: 'R', addr: normalized };
      return null;
    }

    function translateExpr(exprRaw) {
      let expr = exprRaw.trim();
      expr = expr.replace(/\bT#\d+(?:\.\d+)?(?:ms|s|m)\b/gi, m => parseSTTimeLiteral(m) || m);
      expr = expr.replace(/\bLIMIT\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)/gi, 'constrain($2, $1, $3)');
      expr = expr.replace(/\bSCALE\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)/gi,
        '(($3) == ($2) ? ($4) : constrain(($4) + ((($1) - ($2)) * (($5) - ($4))) / (($3) - ($2)), min($4, $5), max($4, $5)))');
      expr = expr.replace(/\bMIN\s*\(/gi, 'min(').replace(/\bMAX\s*\(/gi, 'max(').replace(/\bABS\s*\(/gi, 'abs(');
      expr = expr.replace(/<>/g, '!=');
      expr = expr.replace(/(?<![<>!:])=(?!=)/g, '==');
      expr = expr.replace(/\bAND\b/gi, '&&')
        .replace(/\bOR\b/gi, '||')
        .replace(/\bNOT\b/gi, '!')
        .replace(/\bXOR\b/gi, '^')
        .replace(/\bMOD\b/gi, '%')
        .replace(/\bTRUE\b/gi, 'true')
        .replace(/\bFALSE\b/gi, 'false');

      // Replace FB fields: t1.Q / t1.ET / c1.CV
      expr = expr.replace(/\b([A-Za-z_]\w*)\.(Q|ET|CV)\b/gi, (m, fb, field) => {
        if (!fbInstances[fb]) return m;
        return `_st_${fb}_${field.toUpperCase()}`;
      });

      // Replace PLC addresses & ST vars
      expr = expr.replace(/\b(?:[A-Za-z_]\w*(?:\.\d+)?)\b/g, token => {
        const resolved = resolveAddr(token);
        if (resolved) {
          if (resolved.kind === 'I') {
            const pin = INPUT_PINS[resolved.addr];
            return `(digitalRead(${pin}) == ${inputMode === 'source' ? 'HIGH' : 'LOW'})`;
          }
          if (resolved.kind === 'Q') {
            const pin = OUTPUT_PINS[resolved.addr];
            usedTracker.outputs.add(pin);
            return `_plcImgQ${pin}`;
          }
          if (resolved.kind === 'M') {
            usedTracker.markers.add(resolved.addr);
            return `_plc${resolved.addr}`;
          }
          if (resolved.kind === 'AI') {
            const pin = ANALOG_INPUT_PINS[resolved.addr];
            usedTracker.analogInputs.add(pin);
            return `_plcAI${pin}`;
          }
          if (resolved.kind === 'AQ') {
            const pin = ANALOG_OUTPUT_PINS[resolved.addr];
            usedTracker.analogOutputs.add(pin);
            return `_plcAQ${pin}`;
          }
          if (resolved.kind === 'R') {
            usedTracker.registers.add(resolved.addr);
            return `_plcReg${resolved.addr}`;
          }
        }
        if (varTypes[token]) return `_st_${token}`;
        return token;
      });
      return expr;
    }

    function translateTarget(targetToken) {
      const resolved = resolveAddr(targetToken.trim());
      if (resolved) {
        if (resolved.kind === 'Q') {
          const pin = OUTPUT_PINS[resolved.addr];
          usedTracker.outputs.add(pin);
          return `_plcImgQ${pin}`;
        }
        if (resolved.kind === 'M') {
          usedTracker.markers.add(resolved.addr);
          return `_plc${resolved.addr}`;
        }
        if (resolved.kind === 'AQ') {
          const pin = ANALOG_OUTPUT_PINS[resolved.addr];
          usedTracker.analogOutputs.add(pin);
          return `_plcAQ${pin}`;
        }
        if (resolved.kind === 'R') {
          usedTracker.registers.add(resolved.addr);
          return `_plcReg${resolved.addr}`;
        }
        throw new Error(`Cannot assign to read-only input "${targetToken}".`);
      }
      if (varTypes[targetToken.trim()]) return `_st_${targetToken.trim()}`;
      throw new Error(`Unknown ST target "${targetToken}".`);
    }

    // Split statements by ';' or structured keywords (IF/THEN/ELSIF/ELSE/END_IF)
    const rawStatements = body
      .replace(/\bTHEN\b/gi, ';__THEN__;')
      .replace(/\bELSE\b/gi, ';__ELSE__;')
      .replace(/\bEND_IF\b\s*;?/gi, ';__END_IF__;')
      .split(';')
      .map(s => s.trim())
      .filter(Boolean);

    const loopLines = [];
    let indent = 1;
    let ifDepth = 0;

    for (const stmt of rawStatements) {
      if (stmt === '__THEN__') continue;
      if (stmt === '__ELSE__') {
        if (ifDepth === 0) throw new Error('Unexpected ELSE without matching IF.');
        indent--;
        loopLines.push(`${'  '.repeat(indent)}} else {`);
        indent++;
        continue;
      }
      if (stmt === '__END_IF__') {
        if (ifDepth === 0) throw new Error('Unexpected END_IF without matching IF.');
        ifDepth--;
        indent--;
        loopLines.push(`${'  '.repeat(indent)}}`);
        continue;
      }
      const ifMatch = /^IF\s+([\s\S]+)$/i.exec(stmt);
      if (ifMatch) {
        loopLines.push(`${'  '.repeat(indent)}if (${translateExpr(ifMatch[1])}) {`);
        indent++;
        ifDepth++;
        continue;
      }
      const elsifMatch = /^ELSIF\s+([\s\S]+)$/i.exec(stmt);
      if (elsifMatch) {
        if (ifDepth === 0) throw new Error('Unexpected ELSIF without matching IF.');
        indent--;
        loopLines.push(`${'  '.repeat(indent)}} else if (${translateExpr(elsifMatch[1])}) {`);
        indent++;
        continue;
      }
      // Function block invocation: fbName(IN := ..., PT := ...)
      const fbCall = /^([A-Za-z_]\w*)\s*\(([\s\S]*)\)$/.exec(stmt);
      if (fbCall && fbInstances[fbCall[1]]) {
        const [, fb, argStr] = fbCall;
        const fbType = fbInstances[fb];
        const params = {};
        argStr.split(',').map(s => s.trim()).filter(Boolean).forEach(part => {
          const kv = /^([A-Za-z_]\w*)\s*:=\s*([\s\S]+)$/.exec(part);
          if (!kv) throw new Error(`Invalid parameter "${part}" in ${fb}(...).`);
          params[kv[1].toUpperCase()] = translateExpr(kv[2]);
        });
        const pad = '  '.repeat(indent);
        if (fbType === 'TON') {
          const inExpr = params.IN || 'false';
          const ptExpr = params.PT || '1000';
          loopLines.push(`${pad}if (${inExpr}) {`);
          loopLines.push(`${pad}  if (!_st_${fb}_Active) { _st_${fb}_Active = true; _st_${fb}_Start = plcNow; }`);
          loopLines.push(`${pad}  _st_${fb}_ET = plcNow - _st_${fb}_Start;`);
          loopLines.push(`${pad}  _st_${fb}_Q = (_st_${fb}_ET >= (unsigned long)(${ptExpr}));`);
          loopLines.push(`${pad}} else { _st_${fb}_Active = false; _st_${fb}_ET = 0; _st_${fb}_Q = false; }`);
        } else if (fbType === 'TOF') {
          const inExpr = params.IN || 'false';
          const ptExpr = params.PT || '1000';
          loopLines.push(`${pad}if (${inExpr}) { _st_${fb}_Q = true; _st_${fb}_Start = plcNow; _st_${fb}_ET = 0; }`);
          loopLines.push(`${pad}else if (_st_${fb}_Q) { _st_${fb}_ET = plcNow - _st_${fb}_Start; if (_st_${fb}_ET >= (unsigned long)(${ptExpr})) { _st_${fb}_Q = false; } }`);
        } else if (fbType === 'TP') {
          const inExpr = params.IN || 'false';
          const ptExpr = params.PT || '1000';
          loopLines.push(`${pad}bool _stIn_${fb} = (${inExpr});`);
          loopLines.push(`${pad}if (!_st_${fb}_Active && _stIn_${fb} && !_st_${fb}_Prev) { _st_${fb}_Active = true; _st_${fb}_Start = plcNow; }`);
          loopLines.push(`${pad}_st_${fb}_Prev = _stIn_${fb};`);
          loopLines.push(`${pad}if (_st_${fb}_Active) { _st_${fb}_ET = plcNow - _st_${fb}_Start; if (_st_${fb}_ET >= (unsigned long)(${ptExpr})) { _st_${fb}_Active = false; } } else { _st_${fb}_ET = 0; }`);
          loopLines.push(`${pad}_st_${fb}_Q = _st_${fb}_Active;`);
        } else if (fbType === 'CTU') {
          const cuExpr = params.CU || 'false';
          const rExpr = params.R || 'false';
          const pvExpr = params.PV || '1';
          loopLines.push(`${pad}if (${rExpr}) { _st_${fb}_CV = 0; }`);
          loopLines.push(`${pad}bool _stCu_${fb} = (${cuExpr});`);
          loopLines.push(`${pad}if (_stCu_${fb} && !_st_${fb}_Prev && _st_${fb}_CV < 65535) { _st_${fb}_CV++; }`);
          loopLines.push(`${pad}_st_${fb}_Prev = _stCu_${fb};`);
          loopLines.push(`${pad}_st_${fb}_Q = (_st_${fb}_CV >= (unsigned int)(${pvExpr}));`);
        }
        continue;
      }
      // Assignment: lhs := rhs
      const assign = /^([A-Za-z_]\w*(?:\.\d+)?)\s*:=\s*([\s\S]+)$/.exec(stmt);
      if (assign) {
        const lhs = translateTarget(assign[1]);
        const rhs = translateExpr(assign[2]);
        const pad = '  '.repeat(indent);
        if (lhs.startsWith('_plcAQ')) {
          loopLines.push(`${pad}${lhs} = constrain((int)(${rhs}), 0, 255);`);
        } else {
          loopLines.push(`${pad}${lhs} = ${rhs};`);
        }
        continue;
      }
      throw new Error(`Unsupported ST statement: "${stmt}"`);
    }

    if (ifDepth !== 0) {
      throw new Error('Missing END_IF in Structured Text program.');
    }

    for (const pin of [...usedTracker.outputs].sort((a, b) => a - b)) {
      declarations.push(`bool _plcImgQ${pin} = false;`);
    }
    for (const m of [...usedTracker.markers].sort()) {
      declarations.push(`bool _plc${m} = false;`);
    }
    for (const r of [...usedTracker.registers].sort()) {
      declarations.push(`long _plcReg${r} = 0;`);
    }
    for (const pin of [...usedTracker.analogOutputs].sort((a, b) => a - b)) {
      declarations.push(`int _plcAQ${pin} = 0;`);
    }

    const analogReads = [...usedTracker.analogInputs].sort((a, b) => a - b)
      .map(pin => `  int _plcAI${pin} = analogRead(${pin});`);
    const outputWrites = [...usedTracker.outputs].sort((a, b) => a - b)
      .map(pin => `  digitalWrite(${pin}, _plcImgQ${pin} ? HIGH : LOW);`);
    for (const pin of [...usedTracker.analogOutputs].sort((a, b) => a - b)) {
      outputWrites.push(`  analogWrite(${pin}, _plcAQ${pin});`);
    }

    const pinModeType = inputMode === 'source' ? 'INPUT' : 'INPUT_PULLUP';
    const inputSetup = INPUTS.map(input => `  pinMode(${INPUT_PINS[input]}, ${pinModeType});`).join('\n');
    const outputSetup = [...new Set(Object.values(OUTPUT_PINS))].map(pin =>
      `  pinMode(${pin}, OUTPUT);\n  digitalWrite(${pin}, LOW);`).join('\n');
    const aoSetup = [...usedTracker.analogOutputs].sort((a, b) => a - b).map(pin =>
      `  pinMode(${pin}, OUTPUT);\n  analogWrite(${pin}, 0);`).join('\n');

    return [
      '// Generated by ArduSim Structured Text (IEC 61131-3) editor.',
      ...declarations,
      '',
      'void setup() {',
      ...(usedTracker.needsSerial ? ['  Serial.begin(9600);'] : []),
      inputSetup,
      outputSetup,
      ...(aoSetup ? [aoSetup] : []),
      '}',
      '',
      'void loop() {',
      ...(usedTracker.needsClock ? ['  const unsigned long plcNow = millis();'] : []),
      ...analogReads,
      ...loopLines,
      ...outputWrites,
      '}',
    ].join('\n');
  }

  function escHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatAddrLabel(addr, tags) {
    const base = addr === 'AQ0_0' ? 'AQ0.0' : addr.replace('_', '.');
    const tag = tags && tags[addr];
    return tag ? `${base} (${tag})` : base;
  }

  function operandOptions(list, selected, tags) {
    return list.map(addr => `<option value="${addr}"${addr === selected ? ' selected' : ''}>${escHtml(formatAddrLabel(addr, tags))}</option>`).join('');
  }

  function contactOptions(selected, tags) {
    return operandOptions(CONTACT_OPERANDS, selected, tags);
  }

  function coilTargetOptions(coilType, selected, tags) {
    const list = coilType === 'AO' ? ANALOG_OUTPUTS : [...OUTPUTS, ...MARKERS];
    return operandOptions(list, selected, tags);
  }

  function valueSourceOptions(selected, tags) {
    return operandOptions(VALUE_SOURCES, selected, tags);
  }

  function valueDestOptions(selected, tags) {
    return operandOptions(VALUE_DESTS, selected, tags);
  }

  function contactSymbol(type) {
    if (type === 'NC') return '──|/|──';
    if (type === 'P') return '──|P|──';
    if (type === 'N') return '──|N|──';
    return '──| |──';
  }

  function coilSymbol(coilType) {
    if (coilType === 'NEG') return '──(/)──';
    if (coilType === 'SET') return '──(S)──';
    if (coilType === 'RESET') return '──(R)──';
    if (coilType === 'AO') return '──[AQ]──';
    return '──( )──';
  }

  function createDefaultElement(kind) {
    if (CONTACT_TYPES.has(kind)) return { type: kind, input: 'I0_0' };
    if (kind === 'TON' || kind === 'TOF' || kind === 'TP') return { type: kind, preset: 1000 };
    if (kind === 'RTO') return { type: 'RTO', preset: 2000, resetInput: 'I0_3' };
    if (kind === 'CTU' || kind === 'CTD') return { type: kind, preset: 3, resetInput: 'I0_3' };
    if (kind === 'CTUD') return { type: 'CTUD', preset: 5, downInput: 'I0_1', resetInput: 'I0_3' };
    if (kind === 'CMP') return { type: 'CMP', left: 'AI0_0', op: '>=', right: 512 };
    if (kind === 'SCALE') return { type: 'SCALE', input: 'AI0_0', inMin: 0, inMax: 1023, outMin: 0, outMax: 255, dest: 'R0' };
    if (kind === 'MATH') return { type: 'MATH', op: 'ADD', a: 'R0', b: 1, dest: 'R0' };
    if (kind === 'MODBUS') return { type: 'MODBUS', slaveId: 1, regAddr: 0, source: 'R0', intervalMs: 500 };
    if (kind === 'BRANCH') {
      return {
        type: 'BRANCH',
        paths: [
          [{ type: 'NO', input: 'I0_0' }],
          [{ type: 'NO', input: 'Q0_0' }],
        ],
      };
    }
    return null;
  }

  function cloneElement(el) {
    if (el.type === 'BRANCH') {
      return { type: 'BRANCH', paths: el.paths.map(path => path.map(sub => ({ ...sub }))) };
    }
    return { ...el };
  }

  class PLCLadderEditor {
    constructor() {
      this.program = defaultProgram();
      this.activeRung = 0;
      this.showTags = false;
      this.showWatch = false;
      this.forcedInputs = {};
      this.lastError = null;
      this._liveTimer = null;
      this._shadowState = null;
      this.initialized = false;
    }

    init() {
      if (this.initialized) return;
      this.initialized = true;
      this.container = document.getElementById('plc-editor');
      this.rungsEl = document.getElementById('plc-rungs');
      this.tagsPanel = document.getElementById('plc-tags-panel');
      this.watchPanel = document.getElementById('plc-watch-panel');
      this.stContainer = document.getElementById('plc-st-editor');
      this.stInput = document.getElementById('plc-st-input');
      if (!this.container || !this.rungsEl) return;

      this.container.addEventListener('click', event => this._handleClick(event));
      this.container.addEventListener('change', event => this._handleChange(event));
      if (this.stContainer) {
        this.stContainer.addEventListener('click', event => {
          const tmplBtn = event.target.closest('[data-st-template]');
          if (tmplBtn && ST_TEMPLATES[tmplBtn.dataset.stTemplate]) {
            this.program.stCode = ST_TEMPLATES[tmplBtn.dataset.stTemplate];
            if (this.stInput) this.stInput.value = this.program.stCode;
            this._renderSTPreview();
            this._markChanged();
            return;
          }
          const actionBtn = event.target.closest('[data-plc-action="export-cpp"]');
          if (actionBtn) this.exportToCpp();
        });
      }
      if (this.stInput) {
        this.stInput.addEventListener('input', () => {
          this.program.stCode = this.stInput.value;
          this._renderSTPreview();
          this._markChanged();
        });
      }
      document.getElementById('editor-mode-code')?.addEventListener('click', () => this.setMode('code'));
      document.getElementById('editor-mode-ladder')?.addEventListener('click', () => this.setMode('ladder'));
      document.getElementById('editor-mode-st')?.addEventListener('click', () => this.setMode('st'));
      this._render();
    }

    setMode(mode, { markDirty = true } = {}) {
      if (window.EditorManager?._hexMode) {
        window.EditorManager.setHexMode(false, { skipPlcReset: true });
      }
      this.program.mode = mode === 'ladder' ? 'ladder' : (mode === 'st' ? 'st' : 'code');
      const ladderMode = this.program.mode === 'ladder';
      const stMode = this.program.mode === 'st';
      const plcVisualMode = ladderMode || stMode;
      const editorBody = document.getElementById('editor-body');
      const boardTabs = document.querySelector('.board-tabs');
      const board2Area = document.getElementById('board2-editor-area');
      const ladderPanel = document.getElementById('plc-editor');
      const stPanel = document.getElementById('plc-st-editor');
      const formatButton = document.getElementById('btn-format-code');
      const codeTab = document.getElementById('editor-mode-code');
      const ladderTab = document.getElementById('editor-mode-ladder');
      const stTab = document.getElementById('editor-mode-st');
      const footerLang = document.getElementById('editor-lang');

      if (editorBody) editorBody.style.display = plcVisualMode || window.App?._activeBoard === 1 ? 'none' : '';
      if (board2Area) board2Area.style.display = !plcVisualMode && window.App?._activeBoard === 1 ? 'flex' : 'none';
      if (boardTabs) boardTabs.style.display = plcVisualMode ? 'none' : '';
      if (ladderPanel) ladderPanel.hidden = !ladderMode;
      if (stPanel) stPanel.hidden = !stMode;
      if (formatButton) formatButton.style.display = plcVisualMode ? 'none' : '';
      if (codeTab) {
        codeTab.classList.toggle('active', !plcVisualMode);
        codeTab.setAttribute('aria-selected', String(!plcVisualMode));
      }
      if (ladderTab) {
        ladderTab.classList.toggle('active', ladderMode);
        ladderTab.setAttribute('aria-selected', String(ladderMode));
      }
      if (stTab) {
        stTab.classList.toggle('active', stMode);
        stTab.setAttribute('aria-selected', String(stMode));
      }
      if (footerLang) {
        footerLang.textContent = ladderMode
          ? 'Ladder Logic · Arduino-compatible'
          : (stMode ? 'Structured Text (IEC 61131-3) · Arduino-compatible' : 'Arduino C++');
      }
      if (ladderMode) this._render();
      else if (stMode) {
        if (!this.program.stCode) this.program.stCode = defaultSTCode();
        if (this.stInput && this.stInput.value !== this.program.stCode) {
          this.stInput.value = this.program.stCode;
        }
        this._renderSTPreview();
      } else {
        window.EditorManager?.syncHexModeTab?.();
        window.EditorManager?.editor?.layout?.();
      }
      if (markDirty) this._markChanged();
    }

    exportToCpp() {
      try {
        const cpp = this.getGeneratedCode();
        window.EditorManager?.setCode?.(cpp);
        this.setMode('code');
        window.App?.showToast?.('Generated PLC C++ loaded into Code Editor', 'success');
      } catch (err) {
        window.App?.showToast?.(`PLC code export failed: ${err.message}`, 'error');
      }
    }

    _renderSTPreview() {
      const pre = document.getElementById('plc-st-generated-code');
      const status = document.getElementById('plc-st-status');
      try {
        const code = generateArduinoCodeFromST(this.program.stCode || defaultSTCode(), {
          inputMode: this.program.inputMode,
          tags: this.program.tags,
        });
        this.lastError = null;
        if (pre) pre.textContent = code;
        if (status) {
          status.textContent = 'ST syntax valid';
          status.classList.remove('is-error');
        }
      } catch (error) {
        this.lastError = error.message;
        if (pre) pre.textContent = error.message;
        if (status) {
          status.textContent = error.message;
          status.classList.add('is-error');
        }
      }
    }

    serialize() {
      try {
        if (window.PLCHmi?.getConfig) {
          const hmiCfg = window.PLCHmi.getConfig();
          if (hmiCfg) this.program.hmi = hmiCfg;
        }
        return normalizeProgram(this.program);
      } catch {
        return JSON.parse(JSON.stringify(this.program));
      }
    }

    load(program) {
      this.program = program ? normalizeProgram(program) : defaultProgram();
      this.activeRung = Math.max(0, this.program.rungs.length - 1);
      this.setMode(this.program.mode, { markDirty: false });
      this._render();
      window.PLCHmi?.onProgramLoaded?.(this.program);
    }

    reset() {
      this.load(defaultProgram());
      this._markChanged();
    }

    getGeneratedCode() {
      if (this.program.mode === 'st') {
        return generateArduinoCodeFromST(this.program.stCode || defaultSTCode(), {
          inputMode: this.program.inputMode,
          tags: this.program.tags,
        });
      }
      return generateArduinoCode(this.program);
    }

    _handleClick(event) {
      const actionButton = event.target.closest('[data-plc-action]');
      if (!actionButton || !this.container.contains(actionButton)) {
        const rungEl = event.target.closest('.plc-rung');
        if (rungEl && !event.target.closest('button, select, input')) {
          this.activeRung = Number(rungEl.dataset.rungIndex);
          this._render();
        }
        return;
      }
      const action = actionButton.dataset.plcAction;
      const rungIndex = Number(actionButton.dataset.rungIndex);
      const elementIndex = Number(actionButton.dataset.elementIndex);
      const pathIndex = actionButton.dataset.pathIndex !== undefined ? Number(actionButton.dataset.pathIndex) : null;
      const subIndex = actionButton.dataset.subIndex !== undefined ? Number(actionButton.dataset.subIndex) : null;

      if (action === 'export-cpp') {
        this.exportToCpp();
        return;
      }
      if (action === 'toggle-tags') {
        this.showTags = !this.showTags;
        this._renderTagsPanel();
        return;
      }
      if (action === 'toggle-watch') {
        this.showWatch = !this.showWatch;
        this._renderWatchPanel();
        return;
      }
      if (action === 'force-input') {
        const addr = actionButton.dataset.plcAddr;
        if (!INPUTS.includes(addr)) return;
        const cur = this.forcedInputs[addr];
        if (!cur) this.forcedInputs[addr] = 'on';
        else if (cur === 'on') this.forcedInputs[addr] = 'off';
        else delete this.forcedInputs[addr];
        this._applyForcedInputs();
        this._updateLiveMonitor();
        return;
      }
      if (action === 'add-rung') {
        this.program.rungs.push({ elements: [{ type: 'NO', input: 'I0_0' }], output: 'Q0_0' });
        this.activeRung = this.program.rungs.length - 1;
      } else if (action === 'duplicate-rung') {
        const src = this.program.rungs[rungIndex];
        if (!src || this.program.rungs.length >= 100) return;
        const copy = {
          elements: src.elements.map(cloneElement),
          output: src.output,
          ...(src.coilType ? { coilType: src.coilType } : {}),
          ...(src.aoSource !== undefined ? { aoSource: src.aoSource } : {}),
          ...(src.comment ? { comment: src.comment } : {}),
        };
        this.program.rungs.splice(rungIndex + 1, 0, copy);
        this.activeRung = rungIndex + 1;
      } else if (action === 'move-rung-up' && rungIndex > 0) {
        const [moved] = this.program.rungs.splice(rungIndex, 1);
        this.program.rungs.splice(rungIndex - 1, 0, moved);
        this.activeRung = rungIndex - 1;
      } else if (action === 'move-rung-down' && rungIndex < this.program.rungs.length - 1) {
        const [moved] = this.program.rungs.splice(rungIndex, 1);
        this.program.rungs.splice(rungIndex + 1, 0, moved);
        this.activeRung = rungIndex + 1;
      } else if (action === 'add-element') {
        const rung = this.program.rungs[this.activeRung];
        if (!rung || rung.elements.length >= 16) return;
        const created = createDefaultElement(actionButton.dataset.plcKind);
        if (created) rung.elements.push(created);
      } else if (action === 'remove-rung' && this.program.rungs.length > 1) {
        this.program.rungs.splice(rungIndex, 1);
        this.activeRung = Math.min(this.activeRung, this.program.rungs.length - 1);
      } else if (action === 'remove-element') {
        const rung = this.program.rungs[rungIndex];
        if (rung && pathIndex !== null && subIndex !== null) {
          const branch = rung.elements[elementIndex];
          if (branch?.type === 'BRANCH' && branch.paths[pathIndex]) {
            branch.paths[pathIndex].splice(subIndex, 1);
          }
        } else if (rung) {
          rung.elements.splice(elementIndex, 1);
        }
        this.activeRung = rungIndex;
      } else if (action === 'move-element-left' || action === 'move-element-right') {
        const rung = this.program.rungs[rungIndex];
        if (!rung) return;
        const delta = action === 'move-element-left' ? -1 : 1;
        const targetIdx = elementIndex + delta;
        if (targetIdx < 0 || targetIdx >= rung.elements.length) return;
        const [item] = rung.elements.splice(elementIndex, 1);
        rung.elements.splice(targetIdx, 0, item);
        this.activeRung = rungIndex;
      } else if (action === 'branch-add-path') {
        const branch = this.program.rungs[rungIndex]?.elements[elementIndex];
        if (branch?.type === 'BRANCH' && branch.paths.length < 4) {
          branch.paths.push([{ type: 'NO', input: 'I0_1' }]);
          this.activeRung = rungIndex;
        }
      } else if (action === 'branch-remove-path') {
        const branch = this.program.rungs[rungIndex]?.elements[elementIndex];
        if (branch?.type === 'BRANCH' && branch.paths.length > 2) {
          branch.paths.splice(pathIndex, 1);
          this.activeRung = rungIndex;
        }
      } else if (action === 'branch-add-el') {
        const branch = this.program.rungs[rungIndex]?.elements[elementIndex];
        const path = branch?.type === 'BRANCH' ? branch.paths[pathIndex] : null;
        if (path && path.length < 8) {
          const created = createDefaultElement(actionButton.dataset.plcKind || 'NO');
          if (created) path.push(created);
          this.activeRung = rungIndex;
        }
      } else {
        return;
      }
      this._render();
      this._markChanged();
    }

    _handleChange(event) {
      const globalCtrl = event.target.closest('[data-plc-global]');
      if (globalCtrl && this.container.contains(globalCtrl)) {
        if (globalCtrl.dataset.plcGlobal === 'inputMode') {
          this.program.inputMode = globalCtrl.value === 'source' ? 'source' : 'sink';
          this._render();
          this._markChanged();
        }
        return;
      }
      const tagCtrl = event.target.closest('[data-plc-tag]');
      if (tagCtrl && this.container.contains(tagCtrl)) {
        const addr = tagCtrl.dataset.plcTag;
        if (!this.program.tags) this.program.tags = {};
        const val = tagCtrl.value.trim().slice(0, 24);
        if (val) this.program.tags[addr] = val;
        else delete this.program.tags[addr];
        this._render();
        this._markChanged();
        return;
      }
      const control = event.target.closest('[data-plc-field]');
      if (!control || !this.container.contains(control)) return;
      const rungIndex = Number(control.dataset.rungIndex);
      const rung = this.program.rungs[rungIndex];
      if (!rung) return;
      const field = control.dataset.plcField;
      if (field === 'output') {
        rung.output = control.value;
      } else if (field === 'coilType') {
        rung.coilType = control.value;
        if (control.value === 'AO') {
          rung.output = 'AQ0_0';
          if (rung.aoSource === undefined) rung.aoSource = 'R0';
        } else if (rung.output === 'AQ0_0') {
          rung.output = 'Q0_0';
        }
      } else if (field === 'aoSource') {
        rung.aoSource = VALUE_SOURCES.includes(control.value) ? control.value : Number(control.value);
      } else if (field === 'comment') {
        rung.comment = control.value;
      } else {
        const elIndex = Number(control.dataset.elementIndex);
        let element = rung.elements[elIndex];
        if (control.dataset.pathIndex !== undefined && control.dataset.subIndex !== undefined && element?.type === 'BRANCH') {
          element = element.paths[Number(control.dataset.pathIndex)]?.[Number(control.dataset.subIndex)];
        }
        if (!element) return;
        if (field === 'preset' || field === 'inMin' || field === 'inMax' || field === 'outMin' || field === 'outMax' || field === 'slaveId' || field === 'regAddr' || field === 'intervalMs') {
          element[field] = Number(control.value);
        } else if (field === 'right' || field === 'a' || field === 'b') {
          element[field] = VALUE_SOURCES.includes(control.value) ? control.value : Number(control.value);
        } else {
          element[field] = control.value;
          if (field === 'op' && element.type === 'MATH' && element.op !== 'MOV' && element.b === undefined) {
            element.b = 1;
          }
        }
      }
      this.activeRung = rungIndex;
      this._render();
      this._markChanged();
    }

    _markChanged() {
      window.StorageManager?.markDirty?.();
      window.App?._triggerAutoSave?.();
    }

    _renderTagsPanel() {
      if (!this.tagsPanel) return;
      this.tagsPanel.hidden = !this.showTags;
      document.getElementById('plc-toggle-tags')?.classList.toggle('active', this.showTags);
      if (!this.showTags) return;
      const tags = this.program.tags || {};
      const addrs = [...INPUTS, ...OUTPUTS, ...ANALOG_INPUTS, ...ANALOG_OUTPUTS, ...MARKERS, ...REGISTERS];
      this.tagsPanel.innerHTML = `<div class="plc-tags-grid">${addrs.map(addr => {
        const label = addr === 'AQ0_0' ? 'AQ0.0' : addr.replace('_', '.');
        return `<label class="plc-tag-item"><span>${label}</span><input type="text" maxlength="24" placeholder="Alias" value="${escHtml(tags[addr] || '')}" data-plc-tag="${addr}"></label>`;
      }).join('')}</div>`;
    }

    _renderElement(element, rungIndex, elementIndex, pathIndex = null, subIndex = null) {
      const tags = this.program.tags || {};
      const isBranchChild = pathIndex !== null && subIndex !== null;
      const itemAttrs = isBranchChild
        ? `data-rung-index="${rungIndex}" data-element-index="${elementIndex}" data-path-index="${pathIndex}" data-sub-index="${subIndex}"`
        : `data-rung-index="${rungIndex}" data-element-index="${elementIndex}"`;
      const moveButtons = isBranchChild ? '' : `<button type="button" class="plc-move" data-plc-action="move-element-left" ${itemAttrs} title="Move left" aria-label="Move element left">◀</button><button type="button" class="plc-move" data-plc-action="move-element-right" ${itemAttrs} title="Move right" aria-label="Move element right">▶</button>`;
      const elemMeta = isBranchChild
        ? `data-plc-el-path="${rungIndex}:${elementIndex}:${pathIndex}:${subIndex}"`
        : `data-plc-el-path="${rungIndex}:${elementIndex}"`;

      if (CONTACT_TYPES.has(element.type)) {
        return `<div class="plc-element plc-contact" ${elemMeta}>
          <div class="plc-el-controls">${moveButtons}<button type="button" class="plc-remove" data-plc-action="remove-element" ${itemAttrs} aria-label="Remove contact">×</button></div>
          <select data-plc-field="type" ${itemAttrs} aria-label="Contact type">
            <option value="NO"${element.type === 'NO' ? ' selected' : ''}>NO</option>
            <option value="NC"${element.type === 'NC' ? ' selected' : ''}>NC</option>
            <option value="P"${element.type === 'P' ? ' selected' : ''}>P↑</option>
            <option value="N"${element.type === 'N' ? ' selected' : ''}>N↓</option>
          </select>
          <span class="plc-contact-symbol">${contactSymbol(element.type)}</span>
          <select data-plc-field="input" ${itemAttrs} aria-label="Contact input">${contactOptions(element.input, tags)}</select>
        </div>`;
      }

      if (element.type === 'BRANCH') {
        const pathsHtml = element.paths.map((path, pIdx) => {
          const inner = path.map((sub, sIdx) => this._renderElement(sub, rungIndex, elementIndex, pIdx, sIdx))
            .join('<span class="plc-series-wire" aria-hidden="true"></span>');
          const removePathBtn = element.paths.length > 2
            ? `<button type="button" class="plc-mini-btn" data-plc-action="branch-remove-path" data-rung-index="${rungIndex}" data-element-index="${elementIndex}" data-path-index="${pIdx}" title="Remove branch path">−Path</button>`
            : '';
          return `<div class="plc-branch-path" data-plc-branch-path="${rungIndex}:${elementIndex}:${pIdx}">
            <div class="plc-branch-items">${inner || '<span class="plc-empty-rung">Empty</span>'}</div>
            <div class="plc-branch-path-actions">
              <button type="button" class="plc-mini-btn" data-plc-action="branch-add-el" data-plc-kind="NO" data-rung-index="${rungIndex}" data-element-index="${elementIndex}" data-path-index="${pIdx}">+NO</button>
              <button type="button" class="plc-mini-btn" data-plc-action="branch-add-el" data-plc-kind="NC" data-rung-index="${rungIndex}" data-element-index="${elementIndex}" data-path-index="${pIdx}">+NC</button>
              ${removePathBtn}
            </div>
          </div>`;
        }).join('');
        return `<div class="plc-element plc-branch" ${elemMeta}>
          <div class="plc-el-controls">${moveButtons}<button type="button" class="plc-mini-btn" data-plc-action="branch-add-path" ${itemAttrs} title="Add parallel path">+Path</button><button type="button" class="plc-remove" data-plc-action="remove-element" ${itemAttrs} aria-label="Remove branch">×</button></div>
          <div class="plc-branch-paths">${pathsHtml}</div>
        </div>`;
      }

      if (element.type === 'CMP') {
        const isTag = VALUE_SOURCES.includes(element.right);
        return `<div class="plc-element plc-function-block" ${elemMeta}>
          <div class="plc-el-controls">${moveButtons}<button type="button" class="plc-remove" data-plc-action="remove-element" ${itemAttrs} aria-label="Remove CMP block">×</button></div>
          <strong>CMP</strong>
          <label>A <select data-plc-field="left" ${itemAttrs}>${valueSourceOptions(element.left, tags)}</select></label>
          <label>Op <select data-plc-field="op" ${itemAttrs}>${['==', '!=', '>', '>=', '<', '<='].map(op => `<option value="${op}"${element.op === op ? ' selected' : ''}>${op}</option>`).join('')}</select></label>
          <label>B <input type="text" value="${escHtml(isTag ? element.right : String(element.right))}" list="plc-value-sources" data-plc-field="right" ${itemAttrs} title="Number or AI0_0 / R0"></label>
          <span class="plc-block-output">Q</span>
        </div>`;
      }

      if (element.type === 'SCALE') {
        return `<div class="plc-element plc-function-block plc-wide-block" ${elemMeta}>
          <div class="plc-el-controls">${moveButtons}<button type="button" class="plc-remove" data-plc-action="remove-element" ${itemAttrs} aria-label="Remove SCALE block">×</button></div>
          <strong>SCALE</strong>
          <label>In <select data-plc-field="input" ${itemAttrs}>${valueSourceOptions(element.input, tags)}</select></label>
          <div class="plc-pair-inputs"><label>InMin<input type="number" value="${element.inMin}" data-plc-field="inMin" ${itemAttrs}></label><label>InMax<input type="number" value="${element.inMax}" data-plc-field="inMax" ${itemAttrs}></label></div>
          <div class="plc-pair-inputs"><label>OutMin<input type="number" value="${element.outMin}" data-plc-field="outMin" ${itemAttrs}></label><label>OutMax<input type="number" value="${element.outMax}" data-plc-field="outMax" ${itemAttrs}></label></div>
          <label>Dest <select data-plc-field="dest" ${itemAttrs}>${valueDestOptions(element.dest, tags)}</select></label>
        </div>`;
      }

      if (element.type === 'MATH') {
        return `<div class="plc-element plc-function-block" ${elemMeta}>
          <div class="plc-el-controls">${moveButtons}<button type="button" class="plc-remove" data-plc-action="remove-element" ${itemAttrs} aria-label="Remove MATH block">×</button></div>
          <strong>MATH</strong>
          <label>Op <select data-plc-field="op" ${itemAttrs}>${['MOV', 'ADD', 'SUB', 'MUL', 'DIV'].map(op => `<option value="${op}"${element.op === op ? ' selected' : ''}>${op}</option>`).join('')}</select></label>
          <label>A <input type="text" value="${escHtml(element.a)}" list="plc-value-sources" data-plc-field="a" ${itemAttrs}></label>
          ${element.op !== 'MOV' ? `<label>B <input type="text" value="${escHtml(element.b ?? 0)}" list="plc-value-sources" data-plc-field="b" ${itemAttrs}></label>` : ''}
          <label>Dest <select data-plc-field="dest" ${itemAttrs}>${valueDestOptions(element.dest, tags)}</select></label>
        </div>`;
      }

      if (element.type === 'MODBUS') {
        return `<div class="plc-element plc-function-block" ${elemMeta}>
          <div class="plc-el-controls">${moveButtons}<button type="button" class="plc-remove" data-plc-action="remove-element" ${itemAttrs} aria-label="Remove MODBUS block">×</button></div>
          <strong>MB_TX</strong>
          <div class="plc-pair-inputs"><label>ID<input type="number" min="1" max="247" value="${element.slaveId}" data-plc-field="slaveId" ${itemAttrs}></label><label>Reg<input type="number" min="0" max="65535" value="${element.regAddr}" data-plc-field="regAddr" ${itemAttrs}></label></div>
          <label>Src <select data-plc-field="source" ${itemAttrs}>${valueSourceOptions(element.source, tags)}</select></label>
          <label>ms <input type="number" min="50" max="60000" value="${element.intervalMs}" data-plc-field="intervalMs" ${itemAttrs}></label>
        </div>`;
      }

      const isCounter = COUNTER_TYPES.has(element.type);
      const presetLabel = isCounter ? 'Count' : 'ms';
      const resetControl = (element.type === 'RTO' || isCounter)
        ? `<label>Reset <select data-plc-field="resetInput" ${itemAttrs} aria-label="Reset input">${contactOptions(element.resetInput, tags)}</select></label>`
        : '';
      const downControl = element.type === 'CTUD'
        ? `<label>Down <select data-plc-field="downInput" ${itemAttrs} aria-label="Count down input">${contactOptions(element.downInput, tags)}</select></label>`
        : '';
      return `<div class="plc-element plc-function-block" ${elemMeta}>
        <div class="plc-el-controls">${moveButtons}<button type="button" class="plc-remove" data-plc-action="remove-element" ${itemAttrs} aria-label="Remove ${element.type} block">×</button></div>
        <strong>${element.type}</strong>
        <label>Preset <input type="number" min="1" max="${isCounter ? 65535 : 600000}" value="${element.preset}" data-plc-field="preset" ${itemAttrs} aria-label="${element.type} ${presetLabel} preset"></label>
        ${downControl}
        ${resetControl}
        <span class="plc-block-output" data-plc-live-block="${rungIndex}:${elementIndex}">Q</span>
      </div>`;
    }

    _render() {
      if (!this.rungsEl) return;
      const tags = this.program.tags || {};
      const inputModeSel = document.getElementById('plc-input-mode');
      if (inputModeSel) inputModeSel.value = this.program.inputMode === 'source' ? 'source' : 'sink';
      this._renderTagsPanel();

      const datalist = `<datalist id="plc-value-sources">${VALUE_SOURCES.map(s => `<option value="${s}">${escHtml(formatAddrLabel(s, tags))}</option>`).join('')}</datalist>`;
      this.rungsEl.innerHTML = datalist + this.program.rungs.map((rung, rungIndex) => {
        const coilType = rung.coilType || 'COIL';
        const elements = rung.elements.map((element, elementIndex) =>
          this._renderElement(element, rungIndex, elementIndex)
        ).join('<span class="plc-series-wire" aria-hidden="true"></span>');
        const aoControl = coilType === 'AO'
          ? `<input type="text" class="plc-ao-src" value="${escHtml(rung.aoSource ?? 'R0')}" list="plc-value-sources" data-plc-field="aoSource" data-rung-index="${rungIndex}" aria-label="Analog output source" title="0-255 or AI0_0 / R0">`
          : '';
        return `<div class="plc-rung${rungIndex === this.activeRung ? ' active' : ''}" data-rung-index="${rungIndex}">
          <div class="plc-rail" aria-hidden="true"></div>
          <div class="plc-right-rail" aria-hidden="true"></div>
          <div class="plc-rung-head">
            <span class="plc-rung-number">Rung ${rungIndex + 1}</span>
            <input type="text" class="plc-rung-comment" placeholder="Rung comment…" maxlength="120" value="${escHtml(rung.comment || '')}" data-plc-field="comment" data-rung-index="${rungIndex}" aria-label="Rung ${rungIndex + 1} comment">
            <div class="plc-rung-actions">
              <button type="button" class="plc-mini-btn" data-plc-action="move-rung-up" data-rung-index="${rungIndex}" ${rungIndex === 0 ? 'disabled' : ''} title="Move rung up">↑</button>
              <button type="button" class="plc-mini-btn" data-plc-action="move-rung-down" data-rung-index="${rungIndex}" ${rungIndex === this.program.rungs.length - 1 ? 'disabled' : ''} title="Move rung down">↓</button>
              <button type="button" class="plc-mini-btn" data-plc-action="duplicate-rung" data-rung-index="${rungIndex}" title="Duplicate rung">⧉</button>
              <button type="button" class="plc-remove-rung" data-plc-action="remove-rung" data-rung-index="${rungIndex}" aria-label="Remove rung" ${this.program.rungs.length === 1 ? 'disabled' : ''}>Remove</button>
            </div>
          </div>
          <div class="plc-rung-logic">${elements || '<span class="plc-empty-rung">Add a contact or function block</span>'}<span class="plc-series-wire" aria-hidden="true"></span>
            <div class="plc-coil">
              <select data-plc-field="coilType" data-rung-index="${rungIndex}" aria-label="Coil type">
                <option value="COIL"${coilType === 'COIL' ? ' selected' : ''}>( ) Coil</option>
                <option value="NEG"${coilType === 'NEG' ? ' selected' : ''}>(/) Neg</option>
                <option value="SET"${coilType === 'SET' ? ' selected' : ''}>(S) Set</option>
                <option value="RESET"${coilType === 'RESET' ? ' selected' : ''}>(R) Reset</option>
                <option value="AO"${coilType === 'AO' ? ' selected' : ''}>[AQ] Analog</option>
              </select>
              <span>${coilSymbol(coilType)}</span>
              <select data-plc-field="output" data-rung-index="${rungIndex}" aria-label="Output coil">${coilTargetOptions(coilType, rung.output, tags)}</select>
              ${aoControl}
            </div>
          </div>
        </div>`;
      }).join('');

      const generated = document.getElementById('plc-generated-code');
      if (generated) {
        try {
          generated.textContent = generateArduinoCode(this.program);
          this.lastError = null;
        } catch (error) {
          generated.textContent = error.message;
          this.lastError = error.message;
        }
      }
      this._renderWatchPanel();
      window.PLCHmi?.syncTags?.();
    }

    onSimStart() {
      this._shadowState = {
        markers: {},
        registers: { R0: 0, R1: 0, R2: 0, R3: 0 },
        blocks: {},
      };
      this._applyForcedInputs();
      if (this._liveTimer) clearInterval(this._liveTimer);
      this._liveTimer = setInterval(() => this._updateLiveMonitor(), 80);
      this._updateLiveMonitor();
      window.PLCHmi?.onSimStart?.();
    }

    onSimStop() {
      if (this._liveTimer) {
        clearInterval(this._liveTimer);
        this._liveTimer = null;
      }
      this._shadowState = null;
      this.rungsEl?.querySelectorAll('.is-energized').forEach(el => el.classList.remove('is-energized'));
      this.rungsEl?.querySelectorAll('[data-plc-live-block]').forEach(el => {
        el.textContent = 'Q';
      });
      const footerLang = document.getElementById('editor-lang');
      if (footerLang && this.program.mode !== 'code') {
        footerLang.textContent = this.program.mode === 'st'
          ? 'Structured Text (IEC 61131-3) · Arduino-compatible'
          : 'Ladder Logic · Arduino-compatible';
      }
      this._renderWatchPanel();
      window.PLCHmi?.onSimStop?.();
    }

    _applyForcedInputs() {
      const sim = window.ArduinoSim;
      if (!sim || !sim.pinStates) return;
      const isSource = this.program.inputMode === 'source';
      for (const [addr, mode] of Object.entries(this.forcedInputs)) {
        const pin = INPUT_PINS[addr];
        if (!pin) continue;
        if (mode === 'on') sim.pinStates[`pin_${pin}`] = isSource ? 1 : 0;
        else if (mode === 'off') sim.pinStates[`pin_${pin}`] = isSource ? 0 : 1;
      }
    }

    _readLivePinState(addr, sim) {
      const isSource = this.program.inputMode === 'source';
      if (INPUTS.includes(addr)) {
        const pinKey = `pin_${INPUT_PINS[addr]}`;
        const v = (sim?._hmiOverrides && sim._hmiOverrides[pinKey] !== undefined)
          ? sim._hmiOverrides[pinKey]
          : sim?.pinStates?.[pinKey];
        return isSource ? (v || 0) > 0 : (v ?? 1) === 0;
      }
      if (OUTPUTS.includes(addr)) {
        return (sim?.pinStates?.[`pin_${OUTPUT_PINS[addr]}`] || 0) > 0;
      }
      if (MARKERS.includes(addr)) {
        const bridge = sim?._plcBridge?.get?.();
        if (bridge && (`_plc${addr}` in bridge)) {
          return Boolean(bridge[`_plc${addr}`]);
        }
        return !!this._shadowState?.markers?.[addr];
      }
      return false;
    }

    _readLiveAnalogValue(addr, sim) {
      if (ANALOG_INPUTS.includes(addr)) {
        const pinKey = `pin_${ANALOG_INPUT_PINS[addr]}`;
        if (sim?._hmiOverrides && sim._hmiOverrides[pinKey] !== undefined) {
          return Number(sim._hmiOverrides[pinKey] || 0);
        }
        return Number(sim?.pinStates?.[pinKey] || 0);
      }
      if (ANALOG_OUTPUTS.includes(addr)) {
        return Number(sim?.pinStates?.[`pin_${ANALOG_OUTPUT_PINS[addr]}`] || 0);
      }
      if (REGISTERS.includes(addr)) {
        const bridge = sim?._plcBridge?.get?.();
        if (bridge && (`_plcReg${addr}` in bridge)) {
          return Number(bridge[`_plcReg${addr}`] || 0);
        }
        return Number(this._shadowState?.registers?.[addr] || 0);
      }
      return Number(addr) || 0;
    }

    _evalElementShadow(el, powerIn, key, sim, nowMs) {
      if (!this._shadowState) return { powerOut: false };
      const blocks = this._shadowState.blocks;
      if (CONTACT_TYPES.has(el.type)) {
        const cur = this._readLivePinState(el.input, sim);
        if (el.type === 'NO') return { powerOut: powerIn && cur };
        if (el.type === 'NC') return { powerOut: powerIn && !cur };
        const st = blocks[key] || (blocks[key] = { prev: false });
        const edge = el.type === 'P' ? (cur && !st.prev) : (!cur && st.prev);
        st.prev = cur;
        return { powerOut: powerIn && edge };
      }
      if (el.type === 'CMP') {
        const a = this._readLiveAnalogValue(el.left, sim);
        const b = this._readLiveAnalogValue(el.right, sim);
        let ok = false;
        if (el.op === '==') ok = a === b;
        else if (el.op === '!=') ok = a !== b;
        else if (el.op === '>') ok = a > b;
        else if (el.op === '>=') ok = a >= b;
        else if (el.op === '<') ok = a < b;
        else if (el.op === '<=') ok = a <= b;
        return { powerOut: powerIn && ok };
      }
      if (el.type === 'TON') {
        const st = blocks[key] || (blocks[key] = { start: nowMs, active: false, q: false, et: 0 });
        if (powerIn) {
          if (!st.active) { st.active = true; st.start = nowMs; }
          st.et = Math.max(0, nowMs - st.start);
          st.q = st.et >= el.preset;
        } else {
          st.active = false;
          st.et = 0;
          st.q = false;
        }
        return { powerOut: st.q, label: `${Math.min(st.et, el.preset)}/${el.preset}ms` };
      }
      if (el.type === 'TOF') {
        const st = blocks[key] || (blocks[key] = { start: nowMs, q: false, et: 0 });
        if (powerIn) { st.q = true; st.start = nowMs; st.et = 0; }
        else if (st.q) {
          st.et = Math.max(0, nowMs - st.start);
          if (st.et >= el.preset) st.q = false;
        }
        return { powerOut: st.q, label: `${Math.min(st.et, el.preset)}/${el.preset}ms` };
      }
      if (el.type === 'TP') {
        const st = blocks[key] || (blocks[key] = { start: nowMs, active: false, prev: false, et: 0 });
        if (!st.active && powerIn && !st.prev) { st.active = true; st.start = nowMs; }
        st.prev = powerIn;
        if (st.active) {
          st.et = Math.max(0, nowMs - st.start);
          if (st.et >= el.preset) st.active = false;
        } else st.et = 0;
        return { powerOut: st.active, label: `${Math.min(st.et, el.preset)}/${el.preset}ms` };
      }
      if (el.type === 'RTO') {
        const st = blocks[key] || (blocks[key] = { accum: 0, last: nowMs, running: false, q: false });
        if (this._readLivePinState(el.resetInput, sim)) { st.accum = 0; st.q = false; st.running = false; }
        else if (powerIn) {
          if (!st.running) { st.running = true; st.last = nowMs; }
          else { st.accum += Math.max(0, nowMs - st.last); st.last = nowMs; }
          if (st.accum >= el.preset) { st.accum = el.preset; st.q = true; }
        } else st.running = false;
        return { powerOut: st.q, label: `${st.accum}/${el.preset}ms` };
      }
      if (el.type === 'CTU' || el.type === 'CTD' || el.type === 'CTUD') {
        const initCount = el.type === 'CTD' ? el.preset : 0;
        const st = blocks[key] || (blocks[key] = { count: initCount, prevUp: false, prevDown: false });
        if (this._readLivePinState(el.resetInput, sim)) {
          st.count = initCount;
        } else {
          if (el.type === 'CTD') {
            if (powerIn && !st.prevUp && st.count > 0) st.count--;
          } else {
            if (powerIn && !st.prevUp && st.count < (el.type === 'CTU' ? el.preset : 65535)) st.count++;
            if (el.type === 'CTUD') {
              const dn = this._readLivePinState(el.downInput, sim);
              if (dn && !st.prevDown && st.count > 0) st.count--;
              st.prevDown = dn;
            }
          }
        }
        st.prevUp = powerIn;
        const q = el.type === 'CTD' ? st.count === 0 : (el.type === 'CTU' ? powerIn && st.count >= el.preset : st.count >= el.preset);
        return { powerOut: q, label: `${st.count}/${el.preset}` };
      }
      if (el.type === 'SCALE') {
        if (powerIn && REGISTERS.includes(el.dest)) {
          const v = this._readLiveAnalogValue(el.input, sim);
          const raw = el.inMax === el.inMin ? el.outMin : el.outMin + ((v - el.inMin) * (el.outMax - el.outMin)) / (el.inMax - el.inMin);
          const lo = Math.min(el.outMin, el.outMax);
          const hi = Math.max(el.outMin, el.outMax);
          this._shadowState.registers[el.dest] = Math.max(lo, Math.min(hi, Math.round(raw)));
        }
        return { powerOut: powerIn };
      }
      if (el.type === 'MATH') {
        if (powerIn && REGISTERS.includes(el.dest)) {
          const a = this._readLiveAnalogValue(el.a, sim);
          const b = el.op !== 'MOV' ? this._readLiveAnalogValue(el.b, sim) : 0;
          let res = a;
          if (el.op === 'ADD') res = a + b;
          else if (el.op === 'SUB') res = a - b;
          else if (el.op === 'MUL') res = a * b;
          else if (el.op === 'DIV') res = b !== 0 ? Math.trunc(a / b) : 0;
          this._shadowState.registers[el.dest] = res;
        }
        return { powerOut: powerIn };
      }
      return { powerOut: powerIn };
    }

    _updateLiveMonitor() {
      const sim = window.ArduinoSim;
      if (!sim || !sim.isRunning) return;
      this._applyForcedInputs();
      const nowMs = Number(sim.simTime || 0);
      if (!this._shadowState) {
        this._shadowState = { markers: {}, registers: { R0: 0, R1: 0, R2: 0, R3: 0 }, blocks: {} };
      }

      if (this.program.mode === 'ladder' && this.rungsEl) {
        const nextMarkers = {};
        this.program.rungs.forEach((rung, rIdx) => {
          let flow = true;
          rung.elements.forEach((el, eIdx) => {
            const elNode = this.rungsEl.querySelector(`[data-plc-el-path="${rIdx}:${eIdx}"]`);
            if (el.type === 'BRANCH') {
              let anyPath = false;
              el.paths.forEach((path, pIdx) => {
                let pathFlow = flow;
                path.forEach((sub, sIdx) => {
                  const res = this._evalElementShadow(sub, pathFlow, `${rIdx}:${eIdx}:${pIdx}:${sIdx}`, sim, nowMs);
                  pathFlow = res.powerOut;
                  const subNode = this.rungsEl.querySelector(`[data-plc-el-path="${rIdx}:${eIdx}:${pIdx}:${sIdx}"]`);
                  subNode?.classList.toggle('is-energized', pathFlow);
                });
                const pathNode = this.rungsEl.querySelector(`[data-plc-branch-path="${rIdx}:${eIdx}:${pIdx}"]`);
                pathNode?.classList.toggle('is-energized', pathFlow);
                if (pathFlow) anyPath = true;
              });
              flow = anyPath;
              elNode?.classList.toggle('is-energized', flow);
            } else {
              const res = this._evalElementShadow(el, flow, `${rIdx}:${eIdx}`, sim, nowMs);
              flow = res.powerOut;
              elNode?.classList.toggle('is-energized', flow);
              if (res.label) {
                const badge = this.rungsEl.querySelector(`[data-plc-live-block="${rIdx}:${eIdx}"]`);
                if (badge) badge.textContent = `Q · ${res.label}`;
              }
            }
          });

          if (MARKERS.includes(rung.output)) {
            const ct = rung.coilType || 'COIL';
            if (ct === 'SET') {
              if (flow) nextMarkers[rung.output] = true;
              else if (nextMarkers[rung.output] === undefined) nextMarkers[rung.output] = !!this._shadowState.markers[rung.output];
            } else if (ct === 'RESET') {
              if (flow) nextMarkers[rung.output] = false;
              else if (nextMarkers[rung.output] === undefined) nextMarkers[rung.output] = !!this._shadowState.markers[rung.output];
            } else if (ct === 'NEG') {
              nextMarkers[rung.output] = !!nextMarkers[rung.output] || !flow;
            } else {
              nextMarkers[rung.output] = !!nextMarkers[rung.output] || flow;
            }
          }

          const rungNode = this.rungsEl.querySelector(`.plc-rung[data-rung-index="${rIdx}"]`);
          const coilActive = OUTPUTS.includes(rung.output)
            ? this._readLivePinState(rung.output, sim)
            : (MARKERS.includes(rung.output) ? !!nextMarkers[rung.output] : flow);
          rungNode?.classList.toggle('is-energized', flow);
          rungNode?.querySelector('.plc-coil')?.classList.toggle('is-energized', coilActive);
        });
        Object.assign(this._shadowState.markers, nextMarkers);
      }

      const footerLang = document.getElementById('editor-lang');
      if (footerLang && this.program.mode !== 'code') {
        const prefix = this.program.mode === 'st' ? 'ST' : 'Ladder';
        footerLang.textContent = `${prefix} · Scan #${sim._loopCount || 0} · ${(nowMs / 1000).toFixed(2)}s`;
      }
      this._renderWatchPanel();
      window.PLCHmi?.renderLive?.();
    }

    _renderWatchPanel() {
      if (!this.watchPanel) return;
      this.watchPanel.hidden = !this.showWatch;
      document.getElementById('plc-toggle-watch')?.classList.toggle('active', this.showWatch);
      if (!this.showWatch) return;

      const sim = window.ArduinoSim;
      const tags = this.program.tags || {};
      const running = !!sim?.isRunning;

      const inputsHtml = INPUTS.map(addr => {
        const active = running && this._readLivePinState(addr, sim);
        const force = this.forcedInputs[addr] || 'auto';
        const forceLabel = force === 'on' ? 'FORCE 1' : (force === 'off' ? 'FORCE 0' : 'Auto');
        return `<div class="plc-watch-cell${active ? ' is-on' : ''}">
          <span class="plc-watch-name">${escHtml(formatAddrLabel(addr, tags))}</span>
          <span class="plc-watch-val">${active ? '1' : '0'}</span>
          <button type="button" class="plc-force-btn${force !== 'auto' ? ' is-forced' : ''}" data-plc-action="force-input" data-plc-addr="${addr}">${forceLabel}</button>
        </div>`;
      }).join('');

      const outputsHtml = [...OUTPUTS, ...ANALOG_OUTPUTS].map(addr => {
        const val = addr === 'AQ0_0'
          ? (sim?.pinStates?.[`pin_${ANALOG_OUTPUT_PINS[addr]}`] || 0)
          : (running && this._readLivePinState(addr, sim) ? 1 : 0);
        return `<div class="plc-watch-cell${val > 0 ? ' is-on' : ''}">
          <span class="plc-watch-name">${escHtml(formatAddrLabel(addr, tags))}</span>
          <span class="plc-watch-val">${val}</span>
        </div>`;
      }).join('');

      const analogHtml = ANALOG_INPUTS.map(addr => {
        const val = this._readLiveAnalogValue(addr, sim);
        return `<div class="plc-watch-cell">
          <span class="plc-watch-name">${escHtml(formatAddrLabel(addr, tags))}</span>
          <span class="plc-watch-val">${val}</span>
        </div>`;
      }).join('');

      const memHtml = [
        ...MARKERS.slice(0, 4).map(addr => {
          const val = running && this._readLivePinState(addr, sim) ? 1 : 0;
          return `<div class="plc-watch-cell${val ? ' is-on' : ''}"><span class="plc-watch-name">${escHtml(formatAddrLabel(addr, tags))}</span><span class="plc-watch-val">${val}</span></div>`;
        }),
        ...REGISTERS.map(addr => {
          const val = running ? this._readLiveAnalogValue(addr, sim) : 0;
          return `<div class="plc-watch-cell"><span class="plc-watch-name">${escHtml(formatAddrLabel(addr, tags))}</span><span class="plc-watch-val">${val}</span></div>`;
        }),
      ].join('');

      this.watchPanel.innerHTML = `
        <div class="plc-watch-group"><strong>Inputs (click Force to override)</strong><div class="plc-watch-row">${inputsHtml}</div></div>
        <div class="plc-watch-group"><strong>Outputs</strong><div class="plc-watch-row">${outputsHtml}</div></div>
        <div class="plc-watch-group"><strong>Analog Inputs</strong><div class="plc-watch-row">${analogHtml}</div></div>
        <div class="plc-watch-group"><strong>Markers & Registers</strong><div class="plc-watch-row">${memHtml}</div></div>
      `;
    }
  }

  function ladderToST(program) {
    const normalized = normalizeProgram(program);
    const varDecls = [];
    const stLines = [];
    let fbIdx = 0;

    function fmtAddr(a) {
      return String(a).replace(/_/g, '.');
    }

    function fmtOperandOrVal(v) {
      return VALUE_SOURCES.includes(v) ? fmtAddr(v) : String(v);
    }

    function buildCond(elements, preLines) {
      if (!elements || elements.length === 0) return 'TRUE';
      const parts = [];
      for (const el of elements) {
        if (el.type === 'NO') {
          parts.push(fmtAddr(el.input));
        } else if (el.type === 'NC') {
          parts.push(`NOT ${fmtAddr(el.input)}`);
        } else if (el.type === 'P' || el.type === 'N') {
          const edgeVar = `Edge_${fbIdx++}`;
          varDecls.push(`  ${edgeVar}_Prev : BOOL := FALSE;`, `  ${edgeVar}_Q : BOOL := FALSE;`);
          const sig = fmtAddr(el.input);
          preLines.push(`${edgeVar}_Q := ${el.type === 'P' ? `(${sig} AND NOT ${edgeVar}_Prev)` : `(NOT ${sig} AND ${edgeVar}_Prev)`};`);
          preLines.push(`${edgeVar}_Prev := ${sig};`);
          parts.push(`${edgeVar}_Q`);
        } else if (el.type === 'BRANCH') {
          const branchParts = el.paths.map(path => `(${buildCond(path, preLines)})`);
          parts.push(`(${branchParts.join(' OR ')})`);
        } else if (el.type === 'CMP') {
          const op = el.op === '==' ? '=' : (el.op === '!=' ? '<>' : el.op);
          parts.push(`(${fmtOperandOrVal(el.left)} ${op} ${fmtOperandOrVal(el.right)})`);
        } else if (TIMER_TYPES.has(el.type)) {
          const name = `T_${fbIdx++}`;
          const fbType = el.type === 'RTO' ? 'TON' : el.type;
          varDecls.push(`  ${name} : ${fbType};`);
          const inExpr = parts.length ? parts.join(' AND ') : 'TRUE';
          preLines.push(`${name}(IN := ${inExpr}, PT := T#${el.presetMs}ms);`);
          parts.length = 0;
          parts.push(`${name}.Q`);
        } else if (COUNTER_TYPES.has(el.type)) {
          const name = `C_${fbIdx++}`;
          varDecls.push(`  ${name} : CTU;`);
          const inExpr = parts.length ? parts.join(' AND ') : 'TRUE';
          const rstExpr = el.resetInput ? fmtAddr(el.resetInput) : 'FALSE';
          preLines.push(`${name}(CU := ${inExpr}, R := ${rstExpr}, PV := ${el.presetCount});`);
          parts.length = 0;
          parts.push(`${name}.Q`);
        } else if (el.type === 'MATH') {
          const opMap = { ADD: '+', SUB: '-', MUL: '*', DIV: '/' };
          const rhs = el.op === 'MOV'
            ? fmtOperandOrVal(el.a)
            : `(${fmtOperandOrVal(el.a)} ${opMap[el.op] || '+'} ${fmtOperandOrVal(el.b)})`;
          const condNow = parts.length ? parts.join(' AND ') : 'TRUE';
          preLines.push(`IF ${condNow} THEN`, `  ${fmtAddr(el.dest)} := ${rhs};`, `END_IF;`);
        } else if (el.type === 'SCALE') {
          const condNow = parts.length ? parts.join(' AND ') : 'TRUE';
          const spanIn = (el.inMax - el.inMin) || 1;
          const spanOut = el.outMax - el.outMin;
          preLines.push(
            `IF ${condNow} THEN`,
            `  ${fmtAddr(el.dest)} := ${el.outMin} + ((${fmtAddr(el.input)} - ${el.inMin}) * ${spanOut}) / ${spanIn};`,
            `END_IF;`
          );
        }
      }
      return parts.length ? parts.join(' AND ') : 'TRUE';
    }

    normalized.rungs.forEach((rung, idx) => {
      if (rung.comment) stLines.push(`(* Rung ${idx + 1}: ${rung.comment} *)`);
      else stLines.push(`(* Rung ${idx + 1} *)`);
      const preLines = [];
      const cond = buildCond(rung.elements, preLines);
      stLines.push(...preLines);

      const outName = fmtAddr(rung.output);
      const coilType = rung.coilType || 'COIL';
      if (coilType === 'COIL') {
        stLines.push(`${outName} := ${cond};`);
      } else if (coilType === 'NEG') {
        stLines.push(`${outName} := NOT (${cond});`);
      } else if (coilType === 'SET') {
        stLines.push(`IF ${cond} THEN`, `  ${outName} := TRUE;`, `END_IF;`);
      } else if (coilType === 'RESET') {
        stLines.push(`IF ${cond} THEN`, `  ${outName} := FALSE;`, `END_IF;`);
      } else if (coilType === 'AO') {
        stLines.push(`IF ${cond} THEN`, `  ${outName} := ${fmtOperandOrVal(rung.aoSource)};`, `END_IF;`);
      }
      stLines.push('');
    });

    const header = ['PROGRAM ArduSimPLC'];
    if (varDecls.length > 0) {
      header.push('VAR', ...varDecls, 'END_VAR');
    }
    return [...header, ...stLines, 'END_PROGRAM'].join('\n');
  }

  function exportPLCopenXML(program, projectName = 'ArduSimPLC') {
    const normalized = normalizeProgram(program);
    const stText = normalized.mode === 'st' && normalized.stCode ? normalized.stCode : ladderToST(normalized);
    const escXml = (s) => String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
    const nowIso = new Date().toISOString();
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<project xmlns="http://www.plcopen.org/xml/tc6_0201">',
      `  <fileHeader companyName="ArduSim" productName="Ardu-PLC 328" productVersion="2.0" creationDateTime="${nowIso}" />`,
      `  <contentHeader name="${escXml(projectName)}" modificationDateTime="${nowIso}" />`,
      '  <types>',
      '    <dataTypes />',
      '    <pous>',
      '      <pou name="Main" pouType="program">',
      '        <body>',
      '          <ST>',
      `            <xhtml xmlns="http://www.w3.org/1999/xhtml">${escXml(stText)}</xhtml>`,
      '          </ST>',
      '        </body>',
      '      </pou>',
      '    </pous>',
      '  </types>',
      '</project>',
    ].join('\n');
  }

  global.PLCLadder = {
    INPUTS,
    OUTPUTS,
    MARKERS,
    ANALOG_INPUTS,
    ANALOG_OUTPUTS,
    REGISTERS,
    INPUT_PINS,
    OUTPUT_PINS,
    ANALOG_INPUT_PINS,
    ANALOG_OUTPUT_PINS,
    CONTACT_OPERANDS,
    COIL_TARGETS,
    defaultProgram,
    defaultSTCode,
    normalizeHmi,
    normalizeProgram,
    generateArduinoCode,
    generateArduinoCodeFromST,
    ladderToST,
    exportPLCopenXML,
    PLCLadderEditor,
  };
})(window);
