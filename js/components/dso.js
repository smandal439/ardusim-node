'use strict';

/* Numeric props that are used as divisors (V/Div, Time/Div) or as pixel
   multipliers (Position, Trigger Level) while the trace is drawn. A legacy
   project or a hand-typed value of 0 / NaN / Infinity turns the geometry into
   NaN and silently blanks the screen, so they are clamped at read time.
   Every call site keeps going through the component's P() helper, which means
   this covers the draw, the trigger line, the OSD and the measurements. */
const _DSO_BOUNDS = {
  timebase:   [0.00001, 0.1],
  ch1_vdiv:   [0.05, 20],
  ch2_vdiv:   [0.05, 20],
  ch1_pos:    [-4, 4],
  ch2_pos:    [-4, 4],
  trig_level: [-10, 10],
};

function _dsoProp(rs, props, field, def) {
  const v = rs[field] !== undefined ? rs[field] : (props[field] ?? def);
  const lim = _DSO_BOUNDS[field];
  if (!lim) return v;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(lim[1], Math.max(lim[0], n)) : def;
}

function _dsoBool(value) {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['', '0', 'false', 'off', 'no'].includes(normalized)) return false;
    if (['1', 'true', 'on', 'yes'].includes(normalized)) return true;
  }
  return Boolean(value);
}

defComp({
  id: 'dso_4ch',
  name: '2-Channel Digital Storage Oscilloscope',
  category: 'Instruments',
  icon: '∿',
  desc: '2-Channel DSO with phosphor display, AC/DC coupling, trigger, measurements, cursors, math channel, and fullscreen mode.',

  width: 440,
  height: 300,

  defaultProps: {
    powered: 1,
    runStop: 1,
    singleTrigger: 0,
    autoSet: 0,
    timebase: 0.001,
    trig_source: 'ch1',
    trig_level: 0.0,
    trig_mode: 'auto',
    trig_slope: 'rising',
    ch1_en: true,  ch1_vdiv: 1.0,  ch1_pos: 2.0,  ch1_coupling: 'dc', ch1_probe: 1,
    ch2_en: true,  ch2_vdiv: 2.0,  ch2_pos: 0.0,  ch2_coupling: 'dc', ch2_probe: 1,
    math_op: 'off',
    dsoMode: 'scope',
  },

  interactive: [
    { field: 'powered',     label: 'Power',      type: 'toggle', min: 0, max: 1, step: 1, unit: '', inline: { x: 388, y: 38, w: 26, h: 42 } },
    { field: 'runStop',     label: 'Run/Stop',   type: 'toggle', min: 0, max: 1, step: 1, unit: '', inline: { x: 316, y: 185, w: 38, h: 18 } },
    { field: 'singleTrigger', label: 'Single',   type: 'toggle', min: 0, max: 1, step: 1, unit: '', inline: { x: 358, y: 185, w: 38, h: 18 } },
    { field: 'autoSet',     label: 'Auto Set',    type: 'toggle', min: 0, max: 1, step: 1, unit: '', inline: { x: 316, y: 209, w: 38, h: 16 } },
    { field: 'timebase',    label: 'Time/Div',     min: 0.00001, max: 0.1, scale: 'log', unit: 's' },
    { field: 'trig_source', label: 'Trig Source',  type: 'select', options: [
      { value: 'ch1', label: 'CH1' }, { value: 'ch2', label: 'CH2' }
    ]},
    { field: 'trig_level',  label: 'Trig Level',   min: -10, max: 10, step: 0.1, unit: 'V' },
    { field: 'trig_slope',  label: 'Trig Slope',   type: 'select', options: [
      { value: 'rising', label: 'Rising' }, { value: 'falling', label: 'Falling' }
    ]},
    { field: 'ch1_en',       label: 'CH1 Enable',   type: 'checkbox' },
    { field: 'ch1_vdiv',     label: 'CH1 V/Div',    min: 0.05, max: 20, step: 0.05, scale: 'log', unit: 'V' },
    { field: 'ch1_pos',      label: 'CH1 Position',  min: -4, max: 4, step: 0.1, unit: 'div' },
    { field: 'ch1_coupling', label: 'CH1 Coupling',  type: 'select', options: [
      { value: 'dc', label: 'DC' }, { value: 'ac', label: 'AC' }, { value: 'gnd', label: 'GND' }
    ]},
    { field: 'ch2_en',       label: 'CH2 Enable',   type: 'checkbox' },
    { field: 'ch2_vdiv',     label: 'CH2 V/Div',    min: 0.05, max: 20, step: 0.05, scale: 'log', unit: 'V' },
    { field: 'ch2_pos',      label: 'CH2 Position',  min: -4, max: 4, step: 0.1, unit: 'div' },
    { field: 'ch2_coupling', label: 'CH2 Coupling',  type: 'select', options: [
      { value: 'dc', label: 'DC' }, { value: 'ac', label: 'AC' }, { value: 'gnd', label: 'GND' }
    ]},
    { field: 'dsoMode', label: 'Display Mode', type: 'select', options: [
      { value: 'scope', label: 'Scope' }, { value: 'spectrum', label: 'Spectrum' }, { value: 'xy', label: 'XY' }
    ]},
  ],

  pins: [
    { id: 'ch1_in', label: 'CH1', type: PIN_TYPE.SIGNAL, x: 50,  y: 300, side: 'bottom' },
    { id: 'ch2_in', label: 'CH2', type: PIN_TYPE.SIGNAL, x: 120, y: 300, side: 'bottom' },
    { id: 'gnd',    label: 'GND', type: PIN_TYPE.GND,    x: 350, y: 300, side: 'bottom' },
  ],

  step(inst, sim) {
    const isPowered = _dsoBool(inst.runtimeState?.powered ?? inst.props?.powered ?? 1);
    if (!isPowered) return;

    const rs = inst.runtimeState || {};
    const P = _dsoProp;
    const isRunning = _dsoBool(rs.runStop !== undefined ? rs.runStop : (inst.props?.runStop ?? 1));
    const isSingleArmed = _dsoBool(rs.singleTrigger !== undefined ? rs.singleTrigger : (inst.props?.singleTrigger ?? 0));
    const isPaused = _dsoBool(rs.paused);

    if (!inst._buffers) {
      inst._buffers = { ch1: [], ch2: [], ch3: [], ch4: [], t: [] };
      inst._triggered = false;
    }

    const isAutoSet = _dsoBool(rs.autoSet !== undefined ? rs.autoSet : (inst.props.autoSet ?? 0));
    if (isAutoSet) {
      _dsoAutoSet(inst, rs, inst._buffers, P);
      rs.autoSet = 0;
      inst.props.autoSet = 0;
    }

    const t = sim && typeof sim.simTime === 'number' ? sim.simTime / 1000 : performance.now() / 1000;
    inst._lastSimTime = t;
    const avSim = window.ArduinoSim;
    const readV = (pin) => {
      if (sim && typeof sim.getPinVoltage === 'function') return sim.getPinVoltage(inst, pin);
      if (avSim && typeof avSim.getPinVoltage === 'function') return avSim.getPinVoltage(inst, pin);
      return 0;
    };
    const readChannel = (pin, probeType) => {
      const wireV = readV(pin);
      if (Math.abs(wireV) > 0.001) return wireV;
      const probe = _dsoFindProbe(probeType);
      return probe && probe.runtimeState ? (probe.runtimeState.voltage || 0) : 0;
    };

    const buf = inst._buffers;
    const divsX = 12;
    const scrW = 280;
    const timebase = P(rs, inst.props, 'timebase', 0.001);
    const totalTime = timebase * divsX;
    const measurementTime = buf.t.length > 1 ? Math.max(buf.t[buf.t.length - 1] - buf.t[0], 1e-9) : totalTime;

    if (!isRunning && !isSingleArmed) {
      inst._computeMeas = inst._computeMeas || {};
      ['ch1', 'ch2', 'ch3', 'ch4'].forEach((chId, i) => {
        const probeFactor = P(rs, inst.props, chId + '_probe', 1);
        const rawSamples = buf[chId] && buf[chId].length > 0 ? buf[chId] : null;
        inst._computeMeas[chId] = dsoComputeMeasurements(rawSamples, measurementTime, probeFactor);
      });
      return;
    }

    const probeFactor1 = P(rs, inst.props, 'ch1_probe', 1);
    const probeFactor2 = P(rs, inst.props, 'ch2_probe', 1);
    const probeFactor3 = P(rs, inst.props, 'ch3_probe', 1);
    const probeFactor4 = P(rs, inst.props, 'ch4_probe', 1);

    // Cache raw (un-probed) voltages so trigger and measurement can access them
    const v1 = readChannel('ch1_in', 'dso_probe_ch1');
    const v2 = readChannel('ch2_in', 'dso_probe_ch2');
    const v3 = readChannel('ch3_in', 'dso_probe_ch3');
    const v4 = readChannel('ch4_in', 'dso_probe_ch4');

    // Store previous voltages for sub-frame interpolation, then update
    const prevV = inst._lastRawV || [v1, v2, v3, v4];
    inst._lastRawV = [v1, v2, v3, v4];

    // Pause: skip sampling but keep last buffer
    if (isPaused) {
      inst._computeMeas = inst._computeMeas || {};
      ['ch1', 'ch2', 'ch3', 'ch4'].forEach((chId) => {
        const probeFactor = P(rs, inst.props, chId + '_probe', 1);
        const rawSamples = buf[chId] && buf[chId].length > 0 ? buf[chId] : null;
        inst._computeMeas[chId] = dsoComputeMeasurements(rawSamples, measurementTime, probeFactor);
      });
      return;
    }

    // Detect connected function generators for sub-frame analytical sampling
    const _calcWaveAnalytical = (fgConn, maybePinOrTime, maybeTime) => {
      if (!fgConn) return null;
      const fgInst = fgConn.inst || fgConn;
      const pinId = typeof maybePinOrTime === 'string' ? maybePinOrTime : (fgConn.pinId || 'ch1_out');
      const sampleT = typeof maybePinOrTime === 'number' ? maybePinOrTime : maybeTime;
      const ch = pinId === 'ch2_out' ? 'ch2' : 'ch1';
      const fgDef = (window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS && window.ArduinoComponents.COMPONENT_DEFS.func_gen)
        || (typeof COMPONENT_DEFS !== 'undefined' && COMPONENT_DEFS.func_gen);
      const evalRawAtTime = (tQuery) => {
        if (fgDef && typeof fgDef.evaluateChannel === 'function') {
          return Math.min(10, Math.max(-10, fgDef.evaluateChannel(fgInst, ch, tQuery)));
        }
        const fgProps = fgInst.props || {};
        const fgRs = fgInst.runtimeState || {};
        const Pfg = (f, def) => (fgRs[f] !== undefined ? fgRs[f] : (fgProps[f] ?? def));
        const isCh1 = ch === 'ch1';
        const wave = Pfg(isCh1 ? 'ch1_wave' : 'ch2_wave', 'sine');
        const freq = Number(Pfg(isCh1 ? 'ch1_freq' : 'ch2_freq', 440));
        const amp = Number(Pfg(isCh1 ? 'ch1_amp' : 'ch2_amp', 5));
        const offset = Number(Pfg(isCh1 ? 'ch1_offset' : 'ch2_offset', 0));
        const phaseDeg = Number(Pfg(isCh1 ? 'ch1_phase' : 'ch2_phase', 0));
        const duty = Number(Pfg(isCh1 ? 'ch1_duty' : 'ch2_duty', 50));
        const phaseRad = phaseDeg * Math.PI / 180;
        const tau = ((tQuery * freq + phaseRad / (2 * Math.PI)) % 1 + 1) % 1;
        const dutyFrac = duty / 100;
        let v = 0;
        switch (wave) {
          case 'square':   v = tau < dutyFrac ? 1 : -1; break;
          case 'triangle': v = tau < dutyFrac ? -1 + 2 * (tau / dutyFrac) : 1 - 2 * ((tau - dutyFrac) / (1 - dutyFrac)); break;
          case 'sawtooth': v = 2 * tau - 1; break;
          case 'ramp_down': v = 1 - 2 * tau; break;
          case 'staircase': v = Math.floor(tau * 8.0) / 3.5 - 1.0; break;
          case 'pattern': {
            const pat = String(Pfg(isCh1 ? 'ch1_pattern' : 'ch2_pattern', '1110010')).match(/[01]/g) || ['1', '1', '1', '0', '0', '1', '0'];
            const bIdx = Math.min(pat.length - 1, Math.max(0, Math.floor(tau * pat.length)));
            v = pat[bIdx] === '1' ? 1 : -1;
            break;
          }
          case 'noise':    v = Math.sin(tQuery * freq * 137.5) * 0.7 + Math.sin(tQuery * freq * 239.1) * 0.3; break;
          case 'dc':       v = 0; break;
          default:         v = Math.sin(2 * Math.PI * tau); break;
        }
        const loadMode = Pfg('load_imp', 'highz');
        const loadScale = String(loadMode).toLowerCase().includes('50') ? 0.5 : 1.0;
        const out = (offset + v * (amp / 2.0)) * loadScale;
        return Number.isFinite(out) ? Math.min(10, Math.max(-10, out)) : 0;
      };
      const clamped = evalRawAtTime(sampleT);
      if (typeof fgConn.transform === 'function') {
        return fgConn.transform(clamped, sampleT, evalRawAtTime);
      }
      return clamped;
    };

    const fg1 = _dsoFindConnectedFG(inst, 'ch1_in');
    const fg2 = _dsoFindConnectedFG(inst, 'ch2_in');
    const fg3 = _dsoFindConnectedFG(inst, 'ch3_in');
    const fg4 = _dsoFindConnectedFG(inst, 'ch4_in');
    const t555_1 = _dsoFindConnected555(inst, 'ch1_in');
    const t555_2 = _dsoFindConnected555(inst, 'ch2_in');
    const t555_3 = _dsoFindConnected555(inst, 'ch3_in');
    const t555_4 = _dsoFindConnected555(inst, 'ch4_in');
    const hasAnalytical = Boolean(fg1 || fg2 || fg3 || fg4 || t555_1 || t555_2 || t555_3 || t555_4);
    const hasFG = hasAnalytical;

    const _evalAnalyticalSample = (fg, t555, chPin, prevVal, currVal, frac, sampleT, probeFactor) => {
      let val;
      if (fg) {
        val = _calcWaveAnalytical(fg, fg.pinId, sampleT);
      } else if (t555) {
        val = _calc555WaveAnalytical(t555, sampleT);
      } else {
        val = prevVal + (currVal - prevVal) * frac;
      }
      return val * probeFactor;
    };
    const _evalLiveSample = (fg, t555, chPin, currVal, sampleT, probeFactor) => {
      let val;
      if (fg) {
        val = _calcWaveAnalytical(fg, fg.pinId, sampleT);
      } else if (t555) {
        val = _calc555WaveAnalytical(t555, sampleT);
      } else {
        val = currVal;
      }
      return val * probeFactor;
    };

    // Sub-frame analytical sampling when function generators are connected
    // Keep enough analytical samples for the complete screen window without
    // trying to simulate an impossible 1 GHz capture rate.
    const TARGET_RATE = 1000000;
    const MAX_SAMPLES = 200000;
    const MAX_PER_FRAME = 50000;
    const maxSamples = Math.max(1024, Math.min(MAX_SAMPLES, Math.ceil(TARGET_RATE * totalTime)));
    const lastT = inst._lastSampleTime;
    const dt = (lastT !== undefined && Number.isFinite(lastT)) ? t - lastT : 0;
    let subFramePushed = false;

    // Detect time discontinuity (e.g. simulation start/stop, simTime reset, or large gap)
    if (dt < 0 || dt > 10.0 || lastT === undefined || !Number.isFinite(lastT)) {
      buf.ch1.length = 0;
      buf.ch2.length = 0;
      buf.ch3.length = 0;
      buf.ch4.length = 0;
      buf.t.length = 0;
      inst._lastSampleTime = t;
      inst._filterStates = {};
    } else if (hasFG && dt > 0) {
      const numSamples = Math.max(2, Math.min(Math.ceil(dt * TARGET_RATE), maxSamples, MAX_PER_FRAME));
      for (let i = 0; i < numSamples; i++) {
        const frac = (i + 1) / numSamples;
        const sampleT = lastT + dt * frac;
        buf.t.push(sampleT);
        buf.ch1.push(_evalAnalyticalSample(fg1, t555_1, 'ch1_in', prevV[0], v1, frac, sampleT, probeFactor1));
        buf.ch2.push(_evalAnalyticalSample(fg2, t555_2, 'ch2_in', prevV[1], v2, frac, sampleT, probeFactor2));
        buf.ch3.push(_evalAnalyticalSample(fg3, t555_3, 'ch3_in', prevV[2], v3, frac, sampleT, probeFactor3));
        buf.ch4.push(_evalAnalyticalSample(fg4, t555_4, 'ch4_in', prevV[3], v4, frac, sampleT, probeFactor4));
      }
      subFramePushed = true;
      inst._lastSampleTime = t;
    }

    // Push live sample (skip if sub-frame already covered this step)
    if (!subFramePushed) {
      const dac1 = _dsoFindConnectedDAC(inst, 'ch1_in');
      const dac2 = _dsoFindConnectedDAC(inst, 'ch2_in');
      const dac3 = _dsoFindConnectedDAC(inst, 'ch3_in');
      const dac4 = _dsoFindConnectedDAC(inst, 'ch4_in');
      const dacConns = [dac1, dac2, dac3, dac4];
      const primaryDac = dacConns.find(Boolean);
      const hist = primaryDac && primaryDac.inst && Array.isArray(primaryDac.inst._dacHistory)
        ? primaryDac.inst._dacHistory : null;
      const newDacPts = [];
      if (hist && dt > 0 && hist.length > 0) {
        let startIdx = hist.length;
        while (startIdx > 0 && hist[startIdx - 1].t > lastT) startIdx--;
        for (let hi = startIdx; hi < hist.length; hi++) {
          const pt = hist[hi];
          if (pt.t > lastT && pt.t <= t) newDacPts.push(pt);
        }
      }
      if (newDacPts.length >= 1) {
        const makeDacCursor = (conn, fallbackV) => {
          if (!conn || !conn.inst) return null;
          if (conn === primaryDac) {
            const scale = conn.scale || 1;
            return (pt) => pt.v * scale;
          }
          const h = conn.inst._dacHistory || [];
          const scale = conn.scale || 1;
          let idx = 0;
          return (pt) => {
            while (idx + 1 < h.length && h[idx + 1].t <= pt.t) idx++;
            const v = (h.length > 0 && h[idx].t <= pt.t) ? h[idx].v : fallbackV;
            return v * scale;
          };
        };
        const evalDac1 = makeDacCursor(dac1, v1);
        const evalDac2 = makeDacCursor(dac2, v2);
        const evalDac3 = makeDacCursor(dac3, v3);
        const evalDac4 = makeDacCursor(dac4, v4);
        const capped = newDacPts.length > MAX_PER_FRAME
          ? newDacPts.slice(newDacPts.length - MAX_PER_FRAME) : newDacPts;
        let lastCh1 = prevV[0] * probeFactor1;
        let lastCh2 = prevV[1] * probeFactor2;
        let lastCh3 = prevV[2] * probeFactor3;
        let lastCh4 = prevV[3] * probeFactor4;
        for (let i = 0; i < capped.length; i++) {
          const pt = capped[i];
          const frac = dt > 0 ? Math.max(0, Math.min(1, (pt.t - lastT) / dt)) : 1;
          const nextV1 = (evalDac1 ? evalDac1(pt) : (prevV[0] + (v1 - prevV[0]) * frac)) * probeFactor1;
          const nextV2 = (evalDac2 ? evalDac2(pt) : (prevV[1] + (v2 - prevV[1]) * frac)) * probeFactor2;
          const nextV3 = (evalDac3 ? evalDac3(pt) : (prevV[2] + (v3 - prevV[2]) * frac)) * probeFactor3;
          const nextV4 = (evalDac4 ? evalDac4(pt) : (prevV[3] + (v4 - prevV[3]) * frac)) * probeFactor4;
          const lastIdx = buf.t.length - 1;
          // Preserve sharp vertical edges (Zero-Order Hold) for large DAC step transitions (e.g. square/sawtooth reset)
          if (lastIdx >= 0 && pt.t - buf.t[lastIdx] > 2e-7) {
            const p1 = buf.ch1[lastIdx], p2 = buf.ch2[lastIdx], p3 = buf.ch3[lastIdx], p4 = buf.ch4[lastIdx];
            if ((dac1 && Math.abs(nextV1 - p1) > 1.0) ||
                (dac2 && Math.abs(nextV2 - p2) > 1.0) ||
                (dac3 && Math.abs(nextV3 - p3) > 1.0) ||
                (dac4 && Math.abs(nextV4 - p4) > 1.0)) {
              buf.t.push(pt.t - 1e-7);
              buf.ch1.push(p1);
              buf.ch2.push(p2);
              buf.ch3.push(p3);
              buf.ch4.push(p4);
            }
          }
          buf.t.push(pt.t);
          buf.ch1.push(nextV1);
          buf.ch2.push(nextV2);
          buf.ch3.push(nextV3);
          buf.ch4.push(nextV4);
          lastCh1 = nextV1;
          lastCh2 = nextV2;
          lastCh3 = nextV3;
          lastCh4 = nextV4;
        }
        // Extend hold level to current frame time t so sparse step signals (e.g. square waves) stay flat up to t
        if (buf.t.length > 0 && t - buf.t[buf.t.length - 1] > 1e-7) {
          buf.t.push(t);
          buf.ch1.push(lastCh1);
          buf.ch2.push(lastCh2);
          buf.ch3.push(lastCh3);
          buf.ch4.push(lastCh4);
        }
        subFramePushed = true;
        inst._lastSampleTime = t;
      } else if (primaryDac && dt > 0 && buf.t.length > 0) {
        const latestDac = (conn, fallback) => {
          const h = conn && conn.inst && conn.inst._dacHistory;
          if (Array.isArray(h) && h.length > 0) return h[h.length - 1].v * (conn.scale || 1);
          return fallback;
        };
        buf.t.push(t);
        buf.ch1.push((dac1 ? latestDac(dac1, v1) : v1) * probeFactor1);
        buf.ch2.push((dac2 ? latestDac(dac2, v2) : v2) * probeFactor2);
        buf.ch3.push((dac3 ? latestDac(dac3, v3) : v3) * probeFactor3);
        buf.ch4.push((dac4 ? latestDac(dac4, v4) : v4) * probeFactor4);
        subFramePushed = true;
        inst._lastSampleTime = t;
      }
    }
    if (!subFramePushed) {
      const s1 = _evalLiveSample(fg1, t555_1, 'ch1_in', v1, t, probeFactor1);
      const s2 = _evalLiveSample(fg2, t555_2, 'ch2_in', v2, t, probeFactor2);
      const s3 = _evalLiveSample(fg3, t555_3, 'ch3_in', v3, t, probeFactor3);
      const s4 = _evalLiveSample(fg4, t555_4, 'ch4_in', v4, t, probeFactor4);
      buf.ch1.push(s1);
      buf.ch2.push(s2);
      buf.ch3.push(s3);
      buf.ch4.push(s4);
      buf.t.push(t);
      inst._lastSampleTime = t;
    }
    inst._lastSampleTime = t;

    // Trim buffer
    if (buf.t.length > maxSamples) {
      const excess = buf.t.length - maxSamples;
      buf.ch1.splice(0, excess); buf.ch2.splice(0, excess);
      buf.ch3.splice(0, excess); buf.ch4.splice(0, excess);
      buf.t.splice(0, excess);
    }

    const capturedTime = buf.t.length > 1 ? Math.max(buf.t[buf.t.length - 1] - buf.t[0], 1e-9) : totalTime;

    // Single trigger logic
    if (isSingleArmed && !inst._triggered) {
      const trigSource = P(rs, inst.props, 'trig_source', 'ch1');
      const trigLevel = P(rs, inst.props, 'trig_level', 0);
      const trigSlope = P(rs, inst.props, 'trig_slope', 'rising');
      const chSamples = buf[trigSource];
      if (chSamples && chSamples.length >= 2) {
        const prev = chSamples[chSamples.length - 2];
        const curr = chSamples[chSamples.length - 1];
        const triggered = trigSlope === 'rising'
          ? (prev < trigLevel && curr >= trigLevel)
          : (prev > trigLevel && curr <= trigLevel);
        if (triggered) {
          inst._triggered = true;
          rs.singleTrigger = 0;
          rs.runStop = 0;
        }
      }
    }

    // Compute measurements for each enabled channel
    inst._computeMeas = inst._computeMeas || {};
    ['ch1', 'ch2', 'ch3', 'ch4'].forEach((chId) => {
      const probeFactor = P(rs, inst.props, chId + '_probe', 1);
      const rawSamples = buf[chId] && buf[chId].length > 0 ? buf[chId] : null;
      inst._computeMeas[chId] = dsoComputeMeasurements(rawSamples, capturedTime, probeFactor);
    });

  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const props = inst.props || {};
    const rs = inst.runtimeState || {};
    const W = 440, H = 300;
    const t = (inst._lastSimTime !== undefined && Number.isFinite(inst._lastSimTime))
      ? inst._lastSimTime
      : (sim && typeof sim.simTime === 'number' ? sim.simTime / 1000 : performance.now() / 1000);
    const isPowered = _dsoBool(inst.runtimeState?.powered ?? inst.props?.powered ?? 1);
    const isRunning = _dsoBool(rs.runStop !== undefined ? rs.runStop : (inst.props?.runStop ?? 1));
    const isSingleArmed = _dsoBool(rs.singleTrigger !== undefined ? rs.singleTrigger : (inst.props?.singleTrigger ?? 0));

    const P = (field, def) => _dsoProp(rs, props, field, def);

    const _rr = (c, rx, ry, rw, rh, rad) => {
      if (typeof roundRect === 'function') { roundRect(c, rx, ry, rw, rh, rad); return; }
      c.beginPath(); c.moveTo(rx + rad, ry);
      c.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      c.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      c.arcTo(rx, ry + rh, rx, ry, rad);
      c.arcTo(rx, ry, rx + rw, ry, rad); c.closePath();
    };

    ctx.save();
    ctx.translate(x, y);

    // ── Chassis Body ──
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a2e38'); bg.addColorStop(0.5, '#22262f'); bg.addColorStop(1, '#181b22');
    ctx.fillStyle = bg;
    _rr(ctx, 0, 0, W, H - 40, 10); ctx.fill();
    ctx.strokeStyle = '#0c0e12'; ctx.lineWidth = 3; ctx.stroke();

    // ── Bezel Screws ──
    const _screw = (sx, sy) => {
      ctx.fillStyle = '#3a3f4a';
      ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1a1d22'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.strokeStyle = '#4a4f5a'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(sx - 2.5, sy); ctx.lineTo(sx + 2.5, sy); ctx.stroke();
    };
    _screw(12, 12); _screw(W - 12, 12); _screw(12, H - 52); _screw(W - 12, H - 52);

    // ── Top Bar ──
    ctx.fillStyle = '#1a1d24';
    ctx.fillRect(10, 6, W - 20, 20);

    // Brand Logo
    ctx.fillStyle = isPowered ? '#00d4e6' : '#1a2a30';
    ctx.font = 'bold 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('DSO-4100', 18, 20);

    ctx.fillStyle = isPowered ? '#606878' : '#2a2e38';
    ctx.font = '7px sans-serif';
    ctx.fillText('2-CH DIGITAL STORAGE OSCILLOSCOPE', 82, 20);

    // Run/Stop status
    if (isPowered) {
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'right';
      if (!isRunning) {
        ctx.fillStyle = '#ff3366';
        ctx.fillText('STOP', W - 80, 20);
      } else if (isSingleArmed) {
        ctx.fillStyle = '#ffaa00';
        ctx.fillText('READY', W - 80, 20);
      } else {
        ctx.fillStyle = '#00ff66';
        ctx.fillText('TRIG\'D', W - 80, 20);
      }
    }

    // Power LED
    ctx.fillStyle = isPowered ? '#00e676' : '#1b3a24';
    ctx.beginPath(); ctx.arc(W - 18, 15, 3, 0, Math.PI * 2); ctx.fill();
    if (isPowered) {
      ctx.fillStyle = 'rgba(0,230,118,0.3)';
      ctx.beginPath(); ctx.arc(W - 18, 15, 6, 0, Math.PI * 2); ctx.fill();
    }

    // ── Screen Panel ──
    const scrX = 12, scrY = 32, scrW = 280, scrH = 170;
    ctx.fillStyle = '#020406';
    _rr(ctx, scrX - 2, scrY - 2, scrW + 4, scrH + 4, 5); ctx.fill();
    ctx.fillStyle = '#010204';
    _rr(ctx, scrX, scrY, scrW, scrH, 3); ctx.fill();
    ctx.strokeStyle = '#2a3040'; ctx.lineWidth = 1; ctx.stroke();

    // ── Phosphor Screen Clip ──
    ctx.save();
    _rr(ctx, scrX, scrY, scrW, scrH, 3);
    ctx.clip();

    // Screen Background Gradient
    const scrGrad = ctx.createRadialGradient(scrX + scrW / 2, scrY + scrH / 2, 20, scrX + scrW / 2, scrY + scrH / 2, scrW * 0.6);
    scrGrad.addColorStop(0, '#060a10');
    scrGrad.addColorStop(1, '#020306');
    ctx.fillStyle = scrGrad;
    ctx.fillRect(scrX, scrY, scrW, scrH);

    // ── Grid Graticule ──
    const divsX = 12, divsY = 8;
    const dW = scrW / divsX, dH = scrH / divsY;
    const cy = scrY + scrH / 2;
    const cx = scrX + scrW / 2;

    ctx.strokeStyle = '#0c1420';
    ctx.lineWidth = 0.6;
    for (let i = 1; i < divsX; i++) {
      const px = scrX + dW * i;
      ctx.beginPath(); ctx.moveTo(px, scrY); ctx.lineTo(px, scrY + scrH); ctx.stroke();
    }
    for (let i = 1; i < divsY; i++) {
      const py = scrY + dH * i;
      ctx.beginPath(); ctx.moveTo(scrX, py); ctx.lineTo(scrX + scrW, py); ctx.stroke();
    }

    // Center crosshair
    ctx.strokeStyle = '#182838';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(scrX, cy); ctx.lineTo(scrX + scrW, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, scrY); ctx.lineTo(cx, scrY + scrH); ctx.stroke();

    // Sub-tick marks
    ctx.fillStyle = '#203040';
    for (let i = 0; i <= divsX * 4; i++) {
      const tx = scrX + (scrW / (divsX * 4)) * i;
      ctx.fillRect(tx, cy - 1, 0.5, 2);
    }
    for (let i = 0; i <= divsY * 4; i++) {
      const ty = scrY + (scrH / (divsY * 4)) * i;
      ctx.fillRect(cx - 1, ty, 2, 0.5);
    }

    // ── Waveform Rendering ──
    const channels = [
      { id: 'ch1', en: _dsoBool(P('ch1_en', true)), col: '#ffe600', glow: '#ffe600', vdiv: P('ch1_vdiv', 1), pos: P('ch1_pos', 2), coup: P('ch1_coupling', 'dc') },
      { id: 'ch2', en: _dsoBool(P('ch2_en', true)), col: '#00e5ff', glow: '#00e5ff', vdiv: P('ch2_vdiv', 2), pos: P('ch2_pos', 0), coup: P('ch2_coupling', 'dc') },
    ];

    const buf = inst._buffers;
    const totalTime = P('timebase', 0.001) * divsX;

    // Binary search: find index i where tS[i] <= target < tS[i+1]
    const _dsoBinSearch = (tS, target) => {
      let lo = 0, hi = tS.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (tS[mid] <= target) lo = mid; else hi = mid - 1;
      }
      return lo;
    };

    // Smooth monotonic cubic Hermite interpolation (PCHIP-like)
    // Eliminates polygon kinks/facets on continuous signals while preventing overshoot/ringing on square pulses
    const _dsoSmoothSample = (samples, tS, target) => {
      const n = samples.length;
      if (n === 0) return 0;
      if (n === 1) return samples[0];
      if (target <= tS[0]) return samples[0];
      if (target >= tS[n - 1]) return samples[n - 1];

      const idx = _dsoBinSearch(tS, target);
      if (idx >= n - 1) return samples[n - 1];

      const t0 = tS[idx], t1 = tS[idx + 1];
      const dt = t1 - t0;
      if (dt <= 0) return samples[idx];

      const u = Math.max(0, Math.min(1, (target - t0) / dt));

      const y1 = samples[idx];
      const y2 = samples[idx + 1];
      const y0 = idx > 0 ? samples[idx - 1] : y1 - (y2 - y1);
      const y3 = idx + 2 < n ? samples[idx + 2] : y2 + (y2 - y1);

      const d01 = y1 - y0;
      const d12 = y2 - y1;
      const d23 = y3 - y2;

      let m1 = 0;
      if ((d01 > 0 && d12 > 0) || (d01 < 0 && d12 < 0)) {
        m1 = (2 * d01 * d12) / (d01 + d12);
      }

      let m2 = 0;
      if ((d12 > 0 && d23 > 0) || (d12 < 0 && d23 < 0)) {
        m2 = (2 * d12 * d23) / (d12 + d23);
      }

      const u2 = u * u;
      const u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1;
      const h10 = u3 - 2 * u2 + u;
      const h01 = -2 * u3 + 3 * u2;
      const h11 = u3 - u2;

      return h00 * y1 + h10 * m1 + h01 * y2 + h11 * m2;
    };

    // ── Trigger stabilization ──
    // Lock the horizontal phase to a trigger crossing so periodic signals remain stationary
    const trigSource = P('trig_source', 'ch1');
    const trigLevel = P('trig_level', 0);
    const trigSlope = P('trig_slope', 'rising');
    const trigSamples = buf && buf[trigSource] && buf[trigSource].length > 1 ? buf[trigSource] : null;
    const tS_all = buf && buf.t && buf.t.length > 1 ? buf.t : null;

    let triggerT = null;
    let refPx = scrW / 2;
    if (trigSamples && tS_all && trigSamples.length > 1) {
      const tEnd = tS_all[tS_all.length - 1];
      let latestT = null;
      for (let i = trigSamples.length - 1; i >= 1; i--) {
        const vPrev = trigSamples[i - 1];
        const vCurr = trigSamples[i];
        const isCrossing = trigSlope === 'rising'
          ? (vPrev < trigLevel && vCurr >= trigLevel)
          : (vPrev > trigLevel && vCurr <= trigLevel);
        if (isCrossing) {
          const frac = (trigLevel - vPrev) / (vCurr - vPrev || 1e-9);
          const tCross = tS_all[i - 1] + (tS_all[i] - tS_all[i - 1]) * Math.max(0, Math.min(1, frac));
          if (latestT === null) latestT = tCross;
          if (tCross <= tEnd - totalTime * 0.4) {
            triggerT = tCross;
            break;
          }
        }
      }
      if (triggerT === null && latestT !== null) {
        triggerT = latestT;
      }
      if (triggerT !== null) {
        const availRightPx = (tEnd - triggerT) / (totalTime / scrW);
        refPx = Math.max(0, Math.min(scrW / 2, scrW - availRightPx));
      }
    }

    if (isPowered) {

    channels.forEach((ch) => {
      if (!ch.en) return;
      const samples = buf && buf[ch.id] && buf[ch.id].length > 0 ? buf[ch.id] : null;
      const tS = buf && buf.t && buf.t.length > 0 ? buf.t : null;

      let meanV = 0;
      if (ch.coup === 'ac' && samples) {
        meanV = samples.reduce((a, b) => a + b, 0) / samples.length;
      }

        const pts = [];
        for (let px = 0; px < scrW; px++) {
          let v = 0;
          if (ch.coup === 'gnd') {
            v = 0;
          } else if (samples && tS && samples.length > 1) {
            const target = triggerT !== null
              ? triggerT + (px - refPx) * (totalTime / scrW)
              : t - totalTime * (1 - px / scrW);
            v = _dsoSmoothSample(samples, tS, target);
            if (ch.coup === 'ac') v -= meanV;
          }
        pts.push({ px: scrX + px, py: cy - (v * (dH / ch.vdiv)) - (ch.pos * dH) });
      }

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Glow layer
      ctx.strokeStyle = ch.glow;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 4;
      ctx.shadowColor = ch.glow;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
      ctx.stroke();

      // Main trace
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.6;
      ctx.shadowBlur = 4;
      ctx.beginPath();
      pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
      ctx.stroke();

      // Bright core
      ctx.globalAlpha = 1;
      ctx.lineWidth = 0.8;
      ctx.shadowBlur = 2;
      ctx.beginPath();
      pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;

      // Ground reference marker
      const baseY = cy - (ch.pos * dH);
      if (baseY >= scrY && baseY <= scrY + scrH) {
        ctx.fillStyle = ch.col;
        ctx.beginPath();
        ctx.moveTo(scrX, baseY);
        ctx.lineTo(scrX + 6, baseY - 3);
        ctx.lineTo(scrX + 6, baseY + 3);
        ctx.closePath(); ctx.fill();
      }
    });

    // ── Math Channel ──
    const mathOp = P('math_op', 'off');
    const tS = buf && buf.t && buf.t.length > 0 ? buf.t : null;
    if (mathOp !== 'off' && buf && buf.ch1 && buf.ch1.length > 1 && tS) {
      const ch1Samples = buf.ch1;
      const ch2Samples = buf.ch2 || [];
      const mathPts = [];
      const pf1 = P('ch1_probe', 1);
      const pf2 = P('ch2_probe', 1);
      const vdiv = P('ch1_vdiv', 1);
      const pos = 0;
      for (let px = 0; px < scrW; px++) {
        const target = triggerT !== null
          ? triggerT + (px - refPx) * (totalTime / scrW)
          : t - totalTime * (1 - px / scrW);
        const v1 = (ch1Samples && tS ? _dsoSmoothSample(ch1Samples, tS, target) : 0) * pf1;
        const v2 = (ch2Samples && tS ? _dsoSmoothSample(ch2Samples, tS, target) : 0) * pf2;
        let vm = 0;
        if (mathOp === 'add') vm = v1 + v2;
        else if (mathOp === 'sub') vm = v1 - v2;
        else if (mathOp === 'abs') vm = Math.abs(v1 - v2);
        else if (mathOp === 'mul') vm = v1 * v2;
        mathPts.push({ px: scrX + px, py: cy - (vm * (dH / vdiv)) - (pos * dH) });
      }
        // Math trace (magenta)
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#ff00ff';
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = 3;
        ctx.shadowColor = '#ff00ff';
        ctx.shadowBlur = 6;
        ctx.beginPath();
        mathPts.forEach((p, i) => i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
        ctx.stroke();
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.4;
        ctx.shadowBlur = 3;
        ctx.beginPath();
        mathPts.forEach((p, i) => i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py));
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
    }

    // ── Spectrum Analyzer Mode ──
    if (P('dsoMode', 'scope') === 'spectrum' && typeof DSP !== 'undefined') {
      const specChannels = channels.filter(c => c.en);
      specChannels.forEach((ch) => {
        const samples = buf && buf[ch.id] && buf[ch.id].length > 0 ? buf[ch.id] : null;
        const tS = buf && buf.t && buf.t.length > 0 ? buf.t : null;
        if (!samples || samples.length < 64 || !tS || tS.length < 2) return;

        const totalTimeBuf = tS[tS.length - 1] - tS[0];
        const sampleRate = totalTimeBuf > 0 ? samples.length / totalTimeBuf : 0;
        if (sampleRate <= 0) return;

        const fftResult = DSP.computeFFT(samples, sampleRate);
        const mag = fftResult.magnitude;
        const fAxis = fftResult.freqAxis;
        const maxFreq = sampleRate / 2;
        const dbMin = -80, dbMax = 10;

        ctx.strokeStyle = ch.col;
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = 3;
        ctx.shadowColor = ch.col;
        ctx.shadowBlur = 6;
        ctx.beginPath();
        for (let px = 0; px < scrW; px++) {
          const freq = (px / scrW) * maxFreq;
          let binIdx = 0;
          for (let k = 0; k < fAxis.length; k++) { if (fAxis[k] >= freq) { binIdx = k; break; } }
          const db = Math.max(dbMin, Math.min(dbMax, mag[binIdx]));
          const py = scrY + scrH - ((db - dbMin) / (dbMax - dbMin)) * scrH;
          if (px === 0) ctx.moveTo(scrX + px, py); else ctx.lineTo(scrX + px, py);
        }
        ctx.stroke();
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 1.2;
        ctx.shadowBlur = 3;
        ctx.beginPath();
        for (let px = 0; px < scrW; px++) {
          const freq = (px / scrW) * maxFreq;
          let binIdx = 0;
          for (let k = 0; k < fAxis.length; k++) { if (fAxis[k] >= freq) { binIdx = k; break; } }
          const db = Math.max(dbMin, Math.min(dbMax, mag[binIdx]));
          const py = scrY + scrH - ((db - dbMin) / (dbMax - dbMin)) * scrH;
          if (px === 0) ctx.moveTo(scrX + px, py); else ctx.lineTo(scrX + px, py);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      });
    }

    // ── XY Mode ──
    if (P('dsoMode', 'scope') === 'xy' && buf && buf.ch1 && buf.ch2 && buf.ch1.length > 1) {
      const ch1Samples = buf.ch1;
      const ch2Samples = buf.ch2;
      const len = Math.min(ch1Samples.length, ch2Samples.length);
      const pf1 = P('ch1_probe', 1);
      const pf2 = P('ch2_probe', 1);

      let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
      for (let i = 0; i < len; i++) {
        const vx = ch1Samples[i] * pf1;
        const vy = ch2Samples[i] * pf2;
        if (vx < xmin) xmin = vx; if (vx > xmax) xmax = vx;
        if (vy < ymin) ymin = vy; if (vy > ymax) ymax = vy;
      }
      const xRange = Math.max(Math.abs(xmin), Math.abs(xmax), 0.1);
      const yRange = Math.max(Math.abs(ymin), Math.abs(ymax), 0.1);

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#ffe600';
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = 3;
      ctx.shadowColor = '#ffe600';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const px = cx + (ch1Samples[i] * pf1 / xRange) * (scrW / 2) * 0.8;
        const py = cy - (ch2Samples[i] * pf2 / yRange) * (scrH / 2) * 0.8;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.2;
      ctx.shadowBlur = 3;
      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const px = cx + (ch1Samples[i] * pf1 / xRange) * (scrW / 2) * 0.8;
        const py = cy - (ch2Samples[i] * pf2 / yRange) * (scrH / 2) * 0.8;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }

    // ── Trigger Level Line ──
    const trigV = P('trig_level', 0);
    const trigCh = channels.find(c => c.id === (P('trig_source', 'ch1')));
    if (trigCh && P('dsoMode', 'scope') === 'scope') {
      const trigY = cy - (trigV * (dH / trigCh.vdiv)) - (trigCh.pos * dH);
      if (trigY >= scrY && trigY <= scrY + scrH) {
        ctx.strokeStyle = 'rgba(255, 170, 0, 0.5)';
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(scrX, trigY); ctx.lineTo(scrX + scrW, trigY); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#ffaa00';
        ctx.beginPath();
        ctx.moveTo(scrX + scrW, trigY);
        ctx.lineTo(scrX + scrW - 6, trigY - 3);
        ctx.lineTo(scrX + scrW - 6, trigY + 3);
        ctx.closePath(); ctx.fill();
      }
    }

    // Scan line effect
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let sy = scrY; sy < scrY + scrH; sy += 2) {
      ctx.fillRect(scrX, sy, scrW, 1);
    }
    } else {
      ctx.fillStyle = '#111418';
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('\u2014 STANDBY \u2014', scrX + scrW / 2, scrY + scrH / 2 + 4);
    }

    ctx.restore(); // End screen clip

    // ── Top OSD Bar ──
    const osdY = scrY + 4;
    ctx.fillStyle = 'rgba(2, 4, 8, 0.75)';
    _rr(ctx, scrX + 2, osdY, scrW - 4, 14, 2); ctx.fill();

    const _osd = (ox, txt, col, en) => {
      ctx.fillStyle = en ? col : '#303848';
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(txt, ox, osdY + 10);
    };
    _osd(scrX + 8, '1:' + _fmtV(P('ch1_vdiv', 1)) + (P('ch1_coupling', 'dc') === 'ac' ? '~' : '='), '#ffe600', _dsoBool(P('ch1_en', true)));
    _osd(scrX + 72, '2:' + _fmtV(P('ch2_vdiv', 2)) + (P('ch2_coupling', 'dc') === 'ac' ? '~' : '='), '#00e5ff', _dsoBool(P('ch2_en', true)));

    // Timebase on right
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'right';
    const modeLabel = P('dsoMode', 'scope') === 'spectrum' ? ' | FFT' : P('dsoMode', 'scope') === 'xy' ? ' | XY' : '';
    ctx.fillText(_fmtT(P('timebase', 0.001)) + '/div' + modeLabel, scrX + scrW - 8, osdY + 10);

    // Math channel label
    if (P('math_op', 'off') !== 'off') {
      ctx.fillStyle = '#ff00ff';
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'left';
      const mathOp = P('math_op', 'off');
      const mathLabel = mathOp === 'add' ? 'M:CH1+CH2' : mathOp === 'sub' ? 'M:CH1-CH2' : mathOp === 'mul' ? 'M:CH1*CH2' : 'M:|CH1-CH2|';
      ctx.fillText(mathLabel, scrX + 8, osdY + 22);
    }

    // Paused overlay
    const isPaused = _dsoBool(P('paused', false));
    if (isPaused) {
      ctx.fillStyle = 'rgba(255, 170, 0, 0.12)';
      ctx.fillRect(scrX, scrY, scrW, scrH);
      ctx.fillStyle = '#ffaa00';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('\u23F8 PAUSED', scrX + scrW / 2, scrY + scrH / 2 + 4);
    }

    // ── Bottom OSD Bar ──
    const osdBotY = scrY + scrH - 16;
    ctx.fillStyle = 'rgba(2, 4, 8, 0.75)';
    _rr(ctx, scrX + 2, osdBotY, scrW - 4, 14, 2); ctx.fill();

    ctx.fillStyle = '#ffaa00';
    ctx.font = '7px monospace';
    ctx.textAlign = 'left';
    const trigSrc = (P('trig_source', 'ch1')).toUpperCase();
    const trigSlopeSym = P('trig_slope', 'rising') === 'falling' ? '\\' : '/';
    ctx.fillText('T:' + trigSrc + ' ' + trigSlopeSym + ' ' + _fmtV(P('trig_level', 0)), scrX + 8, osdBotY + 10);

    ctx.fillStyle = '#7a889b';
    ctx.textAlign = 'right';
    ctx.fillText(P('trig_mode', 'auto') === 'norm' ? 'NORM' : P('trig_mode', 'auto') === 'single' ? 'SINGLE' : 'AUTO', scrX + scrW - 8, osdBotY + 10);

    // Sample rate
    if (buf && buf.t && buf.t.length > 1) {
      const totalTimeBuf = buf.t[buf.t.length - 1] - buf.t[0];
      const sampleRate = totalTimeBuf > 0 ? buf.t.length / totalTimeBuf : 0;
      if (sampleRate > 0) {
        ctx.fillStyle = '#4a5264';
        ctx.font = '6px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(_fmtRate(sampleRate), scrX + scrW / 2, osdBotY + 10);
      }
    }

    // ── Measurement Display (below screen) ──
    const measY = scrY + scrH + 4;
    const meas = inst._computeMeas || {};
    const measCh = channels.find(c => c.en) || channels[0];
    const m = meas[measCh.id];
    if (m && isPowered) {
      const mode = P('dsoMode', 'scope');
      ctx.fillStyle = 'rgba(2, 4, 8, 0.6)';
      _rr(ctx, scrX, measY, scrW, mode === 'spectrum' ? 28 : 16, 2); ctx.fill();
      ctx.font = '6.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = measCh.col;
      const freqStr = m.frequency > 0 ? ' f=' + _fmtFreq(m.frequency) : '';
      const vppStr = ' Vpp=' + _fmtV(m.vpp);
      const vrmsStr = ' Vrms=' + _fmtV(m.vrms);
      const dutyStr = m.dutyCycle > 0 ? ' D=' + m.dutyCycle.toFixed(1) + '%' : '';
      ctx.fillText(vppStr + vrmsStr + freqStr + dutyStr, scrX + 4, measY + 11);
      if (mode === 'spectrum') {
        ctx.fillStyle = '#ff00ff';
        ctx.fillText('FFT: ' + measCh.id.toUpperCase() + '  |  Hann Window  |  Radix-2', scrX + 4, measY + 23);
      }
    }

    // ── Right Panel Controls ──
    const panX = 306;

    ctx.fillStyle = isPowered ? '#1a1d24' : '#13151a';
    _rr(ctx, panX - 4, 32, W - panX + 4, scrH + 20, 6); ctx.fill();
    ctx.strokeStyle = '#2a2e38'; ctx.lineWidth = 0.8; ctx.stroke();

    ctx.fillStyle = isPowered ? '#4a5264' : '#2a2e38';
    ctx.font = 'bold 6px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CONTROLS', panX + 52, 42);

    // Store button rects for hit testing
    if (!inst._btnRects) inst._btnRects = {};

    // ── Rotary Knobs ──
    const _knob = (kx, ky, r, label, col) => {
      const kg = ctx.createRadialGradient(kx - 1.5, ky - 1.5, 0.5, kx, ky, r);
      kg.addColorStop(0, '#4a5060'); kg.addColorStop(0.6, '#282d38'); kg.addColorStop(1, '#14171e');
      ctx.fillStyle = kg;
      ctx.beginPath(); ctx.arc(kx, ky, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0a0c10'; ctx.lineWidth = 1.5; ctx.stroke();

      ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 0.4;
      for (let a = 0; a < Math.PI * 2; a += 0.3) {
        ctx.beginPath();
        ctx.moveTo(kx + Math.cos(a) * (r - 2), ky + Math.sin(a) * (r - 2));
        ctx.lineTo(kx + Math.cos(a) * (r - 0.5), ky + Math.sin(a) * (r - 0.5));
        ctx.stroke();
      }

      ctx.strokeStyle = col; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(kx, ky);
      ctx.lineTo(kx, ky - r + 3);
      ctx.stroke();

      ctx.fillStyle = '#5a6070';
      ctx.beginPath(); ctx.arc(kx, ky, 2, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = '#6a7488';
      ctx.font = '5.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, kx, ky + r + 9);
    };

    _knob(panX + 20, 68, 16, 'SEC/DIV', isPowered ? '#a0b0c0' : '#3a4050');
    _knob(panX + 60, 68, 16, 'VOLTS/DIV', isPowered ? '#a0b0c0' : '#3a4050');
    _knob(panX + 40, 120, 13, 'TRIG LVL', isPowered ? '#ffaa00' : '#3a3a2a');

    // ── Channel Buttons ──
    const _chBtn = (bx, by, bw, lbl, col, active) => {
      const cbg = ctx.createLinearGradient(bx, by, bx, by + 14);
      cbg.addColorStop(0, active ? col : '#222830');
      cbg.addColorStop(1, active ? _darken(col, 0.3) : '#181c22');
      ctx.fillStyle = cbg;
      _rr(ctx, bx, by, bw, 14, 3); ctx.fill();
      ctx.strokeStyle = active ? '#0a0c10' : '#1a1e28'; ctx.lineWidth = 1; ctx.stroke();

      ctx.fillStyle = active ? col : '#2a3040';
      ctx.beginPath(); ctx.arc(bx + bw / 2, by - 3, 2, 0, Math.PI * 2); ctx.fill();
      if (active) { ctx.shadowColor = col; ctx.shadowBlur = 3; ctx.beginPath(); ctx.arc(bx + bw / 2, by - 3, 2, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0; }

      ctx.fillStyle = active ? '#000000' : '#6a7488';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, bx + bw / 2, by + 10);
    };

    const btnY = 136;
    const chBtnW = 21;
    const chBtnGap = 1;
    _chBtn(panX + 4,              btnY, chBtnW, 'CH1', '#ffe600', isPowered && _dsoBool(P('ch1_en', true)));
    _chBtn(panX + 4 + chBtnW + chBtnGap, btnY, chBtnW, 'CH2', '#00e5ff', isPowered && _dsoBool(P('ch2_en', true)));

    inst._btnRects.ch1 = { x: panX + 4,              y: btnY, w: chBtnW, h: 14, field: 'ch1_en' };
    inst._btnRects.ch2 = { x: panX + 4 + chBtnW + chBtnGap, y: btnY, w: chBtnW, h: 14, field: 'ch2_en' };

    // ── Small Control Button Helper ──
    const _ctrlBtn = (bx, by, bw, bh, lbl, col, active) => {
      const bg = ctx.createLinearGradient(bx, by, bx, by + bh);
      if (active) { bg.addColorStop(0, col); bg.addColorStop(1, _darken(col, 0.3)); }
      else { bg.addColorStop(0, '#222830'); bg.addColorStop(1, '#181c22'); }
      ctx.fillStyle = bg;
      _rr(ctx, bx, by, bw, bh, 3); ctx.fill();
      ctx.strokeStyle = active ? '#0a0c10' : '#1a1e28'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = active ? '#ffffff' : '#6a7488';
      ctx.font = 'bold 5.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, bx + bw / 2, by + bh / 2 + 2);
    };

    // ── Trigger Source + Slope ──
    const trigSrcY = btnY + 16;
    const trigBtnW = 44;
    const trigSrcBtn = P('trig_source', 'ch1').toUpperCase();
    _ctrlBtn(panX + 4, trigSrcY, trigBtnW, 12, 'TRG:' + trigSrcBtn, '#ffaa00', isPowered);
    inst._btnRects.trigSrc = { x: panX + 4, y: trigSrcY, w: trigBtnW, h: 12, field: 'trig_source' };

    const trigSlopeBtn = P('trig_slope', 'rising');
    const slopeLabel = trigSlopeBtn === 'rising' ? '/ RISE' : '\\ FALL';
    _ctrlBtn(panX + 52, trigSrcY, trigBtnW, 12, slopeLabel, '#ffaa00', isPowered);
    inst._btnRects.trigSlope = { x: panX + 52, y: trigSrcY, w: trigBtnW, h: 12, field: 'trig_slope' };

    // ── Run/Stop + Single ──
    const rsY = trigSrcY + 14;
    const rsW = 42;
    const rsBg = ctx.createLinearGradient(panX + 4, rsY, panX + 4, rsY + 14);
    if (isRunning) { rsBg.addColorStop(0, '#1a3520'); rsBg.addColorStop(1, '#0e2210'); }
    else { rsBg.addColorStop(0, '#351a1a'); rsBg.addColorStop(1, '#220e0e'); }
    ctx.fillStyle = rsBg;
    _rr(ctx, panX + 4, rsY, rsW, 14, 3); ctx.fill();
    ctx.strokeStyle = '#0a0c10'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = isRunning ? '#00ff66' : '#ff3366';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isRunning ? 'RUN' : 'STOP', panX + 4 + rsW / 2, rsY + 10);
    inst._btnRects.runStop = { x: panX + 4, y: rsY, w: rsW, h: 14, field: 'runStop' };

    const sglBg = ctx.createLinearGradient(panX + 52, rsY, panX + 52, rsY + 14);
    if (isSingleArmed) { sglBg.addColorStop(0, '#35351a'); sglBg.addColorStop(1, '#22220e'); }
    else { sglBg.addColorStop(0, '#222830'); sglBg.addColorStop(1, '#181c22'); }
    ctx.fillStyle = sglBg;
    _rr(ctx, panX + 52, rsY, rsW, 14, 3); ctx.fill();
    ctx.strokeStyle = '#0a0c10'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = isSingleArmed ? '#ffaa00' : '#6a7488';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SINGLE', panX + 52 + rsW / 2, rsY + 10);
    inst._btnRects.single = { x: panX + 52, y: rsY, w: rsW, h: 14, field: 'singleTrigger' };

    // Pause button
    const pauBg = ctx.createLinearGradient(panX + 100, rsY, panX + 100, rsY + 14);
    if (isPaused) { pauBg.addColorStop(0, '#352515'); pauBg.addColorStop(1, '#221a0e'); }
    else { pauBg.addColorStop(0, '#222830'); pauBg.addColorStop(1, '#181c22'); }
    ctx.fillStyle = pauBg;
    _rr(ctx, panX + 100, rsY, 30, 14, 3); ctx.fill();
    ctx.strokeStyle = '#0a0c10'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = isPaused ? '#ffaa00' : '#6a7488';
    ctx.font = 'bold 6px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOLD', panX + 115, rsY + 10);
    inst._btnRects.pause = { x: panX + 100, y: rsY, w: 30, h: 14, field: 'paused' };

    // ── Auto Set + Fullscreen ──
    const autoY = rsY + 15;
    const autoBg = ctx.createLinearGradient(panX + 4, autoY, panX + 4, autoY + 14);
    autoBg.addColorStop(0, '#1a2550');
    autoBg.addColorStop(1, '#0e1a30');
    ctx.fillStyle = autoBg;
    _rr(ctx, panX + 4, autoY, rsW, 14, 3); ctx.fill();
    ctx.strokeStyle = isPowered ? '#3070a0' : '#2a2e38'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.fillStyle = isPowered ? '#40a0ff' : '#4a5264';
    ctx.font = 'bold 6px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('AUTO', panX + 4 + rsW / 2, autoY + 10);
    inst._btnRects.autoSet = { x: panX + 4, y: autoY, w: rsW, h: 14, field: 'autoSet' };

    ctx.fillStyle = isPowered ? '#1a2550' : '#181c22';
    _rr(ctx, panX + 52, autoY, rsW, 14, 3); ctx.fill();
    ctx.strokeStyle = isPowered ? '#00979c' : '#2a2e38'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.fillStyle = isPowered ? '#00d4e6' : '#4a5264';
    ctx.font = 'bold 5.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('\u26F6 FULL', panX + 52 + rsW / 2, autoY + 10);
    inst._btnRects.fullscreen = { x: panX + 52, y: autoY, w: rsW, h: 14, field: '_fullscreen' };

    // ── Display Mode + Math ──
    const modeY = autoY + 15;
    const modeW = 44;
    const dsoMode = P('dsoMode', 'scope');
    const modeLabels = { scope: 'SCOPE', spectrum: 'SPECTRUM', xy: 'XY' };
    const modeColors = { scope: '#00d4e6', spectrum: '#ff00ff', xy: '#ffe600' };
    _ctrlBtn(panX + 4, modeY, modeW, 12, modeLabels[dsoMode] || 'SCOPE', modeColors[dsoMode] || '#00d4e6', isPowered);
    inst._btnRects.dsoMode = { x: panX + 4, y: modeY, w: modeW, h: 12, field: 'dsoMode' };

    const mathOp = P('math_op', 'off');
    const mathLabels = { off: 'MATH:OFF', add: 'CH1+CH2', sub: 'CH1-CH2', mul: 'CH1*CH2', abs: '|CH1-CH2|' };
    _ctrlBtn(panX + 52, modeY, modeW, 12, mathLabels[mathOp] || 'MATH', mathOp !== 'off' ? '#ff00ff' : '#4a5264', isPowered && mathOp !== 'off');
    inst._btnRects.mathOp = { x: panX + 52, y: modeY, w: modeW, h: 12, field: 'math_op' };

    // ── Coupling Buttons (CH1 & CH2) ──
    const coupY = modeY + 14;
    const ch1Coup = P('ch1_coupling', 'dc').toUpperCase();
    _ctrlBtn(panX + 4, coupY, modeW, 12, 'CH1:' + ch1Coup, '#ffe600', isPowered && _dsoBool(P('ch1_en', true)));
    inst._btnRects.ch1Coupling = { x: panX + 4, y: coupY, w: modeW, h: 12, field: 'ch1_coupling' };

    const ch2Coup = P('ch2_coupling', 'dc').toUpperCase();
    _ctrlBtn(panX + 52, coupY, modeW, 12, 'CH2:' + ch2Coup, '#00e5ff', isPowered && _dsoBool(P('ch2_en', true)));
    inst._btnRects.ch2Coupling = { x: panX + 52, y: coupY, w: modeW, h: 12, field: 'ch2_coupling' };

    // ── Power toggle switch ──
    function drawToggleSwitch(tx, ty, tw, th, isOn, label) {
      ctx.fillStyle = '#0e1114';
      roundRect(ctx, tx, ty, tw, th, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(80,90,100,0.4)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      const trackW = tw * 0.7;
      const trackH = 8;
      const trackX = tx + (tw - trackW) / 2;
      const trackY = ty + th / 2 - 2;
      ctx.fillStyle = '#080a0c';
      roundRect(ctx, trackX, trackY, trackW, trackH, trackH / 2);
      ctx.fill();

      if (isOn) {
        const grad = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
        grad.addColorStop(0, 'rgba(0,230,118,0.2)');
        grad.addColorStop(1, 'rgba(0,230,118,0.65)');
        ctx.fillStyle = grad;
        roundRect(ctx, trackX, trackY, trackW, trackH, trackH / 2);
        ctx.fill();
      }

      const thumbR = 5;
      const thumbX = isOn ? trackX + trackW - thumbR - 1 : trackX + thumbR + 1;
      const thumbY = trackY + trackH / 2;
      if (isFinite(thumbX) && isFinite(thumbY)) {
        const thumbGrad = ctx.createRadialGradient(thumbX - 1, thumbY - 1, 0.5, thumbX, thumbY, thumbR);
        thumbGrad.addColorStop(0, isOn ? '#c8e6c9' : '#b0bec5');
        thumbGrad.addColorStop(1, isOn ? '#2e7d32' : '#546e7a');
        ctx.fillStyle = thumbGrad;
        ctx.beginPath();
        ctx.arc(thumbX, thumbY, thumbR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }

      const ledX = tx + tw / 2;
      const ledY = ty + 5;
      ctx.fillStyle = isOn ? '#00e676' : '#1b3a24';
      ctx.beginPath(); ctx.arc(ledX, ledY, 2, 0, Math.PI * 2); ctx.fill();
      if (isOn) {
        ctx.fillStyle = 'rgba(0,230,118,0.3)';
        ctx.beginPath(); ctx.arc(ledX, ledY, 4.5, 0, Math.PI * 2); ctx.fill();
      }

      ctx.fillStyle = isOn ? '#eceff1' : '#78909c';
      ctx.font = 'bold 5.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, tx + tw / 2, ty + th - 3);
    }

    drawToggleSwitch(388, 38, 26, 42, isPowered, 'POWER');

    // ── BNC Connectors ──
    const _bnc = (bx, by, lbl, col) => {
      ctx.fillStyle = '#2a2e38';
      ctx.beginPath(); ctx.arc(bx, by, 12, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a4050';
      ctx.beginPath(); ctx.arc(bx, by, 10, 0, Math.PI * 2); ctx.fill();
      const mg = ctx.createLinearGradient(bx - 7, by - 7, bx + 7, by + 7);
      mg.addColorStop(0, '#c8d0da'); mg.addColorStop(0.4, '#8090a0');
      mg.addColorStop(0.6, '#606878'); mg.addColorStop(1, '#3a4050');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0c0e12';
      ctx.beginPath(); ctx.arc(bx, by, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(bx, by, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.4;
      ctx.beginPath(); ctx.arc(bx, by, 10.5, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, bx, by + 18);
    };

    const bncY = 248;
    if (isPowered) {
      _bnc(50,  bncY, 'CH1', '#ffe600');
      _bnc(120, bncY, 'CH2', '#00e5ff');
      _bnc(350, bncY, 'GND', '#7a889b');
    } else {
      _bnc(50,  bncY, 'CH1', '#3a4050');
      _bnc(120, bncY, 'CH2', '#3a4050');
      _bnc(350, bncY, 'GND', '#3a4050');
    }

    // ── Bottom Edge Label ──
    ctx.fillStyle = '#2a2e38';
    ctx.fillRect(10, H - 38, W - 20, 1);
    ctx.fillStyle = isPowered ? '#3a4050' : '#22262f';
    ctx.font = '5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('2-CH DSO  |  100MHz  |  1 MSa/s  |  FFT  |  XY', W / 2, H - 28);

    // ── Selection ──
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -4, -4, W + 8, H + 8);
    }

    ctx.restore();
  }
});

/* ── Measurement Engine ── */
function dsoComputeMeasurements(samples, measurementTime, scale = 1) {
  if (!samples || samples.length < 2) return { vmax: 0, vmin: 0, vpp: 0, vrms: 0, mean: 0, frequency: 0, period: 0, dutyCycle: 0 };
  let vmax = -Infinity, vmin = Infinity, sum = 0, sumSq = 0;
  let highCount = 0, firstRisingCrossing = -1, lastRisingCrossing = -1, crossingCount = 0;
  let previous = samples[0] * scale;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i] * scale;
    if (v > vmax) vmax = v;
    if (v < vmin) vmin = v;
    sum += v;
    sumSq += v * v;
    if (v > 0) highCount++;
    if (i > 0 && previous < 0 && v >= 0) {
      if (firstRisingCrossing < 0) firstRisingCrossing = i;
      lastRisingCrossing = i;
      crossingCount++;
    }
    previous = v;
  }
  if (!isFinite(vmax)) vmax = 0;
  if (!isFinite(vmin)) vmin = 0;
  const vpp = vmax - vmin;
  const mean = samples.length > 0 ? sum / samples.length : 0;
  const vrms = samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0;

  let frequency = 0;
  if (crossingCount > 1 && measurementTime > 0) {
    const sampleRate = (samples.length - 1) / measurementTime;
    const averagePeriodSamples = (lastRisingCrossing - firstRisingCrossing) / (crossingCount - 1);
    frequency = averagePeriodSamples > 0 ? sampleRate / averagePeriodSamples : 0;
  }
  const period = frequency > 0 ? 1 / frequency : 0;

  const dutyCycle = samples.length > 0 ? (highCount / samples.length) * 100 : 0;

  return { vmax, vmin, vpp, vrms, mean, frequency, period, dutyCycle };
}

/* ── Auto-Set Engine ── */
function _dsoAutoSet(inst, rs, buf, P) {
  const chIds = ['ch1', 'ch2', 'ch3', 'ch4'];
  for (const chId of chIds) {
    if (!P(rs, inst.props, chId + '_en', chId === 'ch1' || chId === 'ch2')) continue;
    const samples = buf && buf[chId] && buf[chId].length > 10 ? buf[chId] : null;
    if (!samples) continue;

    let vmin = Infinity, vmax = -Infinity;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i] < vmin) vmin = samples[i];
      if (samples[i] > vmax) vmax = samples[i];
    }
    if (!isFinite(vmin) || !isFinite(vmax)) continue;

    const vpp = vmax - vmin;
    const vCenter = (vmax + vmin) / 2;

    const targetVdiv = vpp / 6;
    const vdivSteps = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
    let autoVdiv = vdivSteps[0];
    for (const s of vdivSteps) { if (s >= targetVdiv) { autoVdiv = s; break; } }
    rs[chId + '_vdiv'] = autoVdiv;
    inst.props[chId + '_vdiv'] = autoVdiv;

    const autoPos = -(vCenter / autoVdiv) * 4;
    rs[chId + '_pos'] = Math.max(-4, Math.min(4, autoPos));
    inst.props[chId + '_pos'] = rs[chId + '_pos'];

    rs.trig_level = vCenter;
    inst.props.trig_level = vCenter;
    rs.trig_source = chId;
    inst.props.trig_source = chId;

    const risingCrossings = [];
    for (let i = 1; i < samples.length; i++) {
      if (samples[i - 1] <= vCenter && samples[i] > vCenter) risingCrossings.push(i);
    }
    const totalT = buf.t && buf.t.length > 1 ? buf.t[buf.t.length - 1] - buf.t[0] : 1;
    const sampleRate = totalT > 0 ? (samples.length - 1) / totalT : 0;
    const periodSamples = risingCrossings.length > 1
      ? (risingCrossings[risingCrossings.length - 1] - risingCrossings[0]) / (risingCrossings.length - 1)
      : 0;
    let freq = periodSamples > 0 ? sampleRate / periodSamples : 0;
    if (freq <= 0) {
      const fgConn = _dsoFindConnectedFG(inst, chId + '_in');
      if (fgConn && fgConn.inst) {
        const fgInst = fgConn.inst;
        const fgCh = (fgConn.pinId === 'ch2_out') ? 'ch2' : 'ch1';
        const fgFreq = Number(fgInst.runtimeState?.[fgCh + '_freq'] ?? fgInst.props?.[fgCh + '_freq'] ?? (fgCh === 'ch1' ? 440 : 880));
        if (fgFreq > 0) freq = fgFreq;
      } else {
        const t555 = _dsoFindConnected555(inst, chId + '_in');
        if (t555 && t555.inst) {
          const rs = t555.inst.runtimeState || {};
          let tHigh = rs.tHigh, tLow = rs.tLow;
          if ((!tHigh || !tLow) && window.CircuitCanvas?._resolve555RC) {
            const rc = window.CircuitCanvas._resolve555RC(t555.inst);
            if (rc.r1 && rc.r2 && rc.capC) {
              tHigh = 0.693 * (rc.r1 + rc.r2) * rc.capC;
              tLow = 0.693 * rc.r2 * rc.capC;
            }
          }
          if (tHigh && tLow && (tHigh + tLow) > 0) {
            freq = 1 / (tHigh + tLow);
          }
        }
      }
    }
    if (freq > 0) {
      const period = 1 / freq;
      const targetTimebase = (period * 3) / 12;
      const timebaseSteps = [0.00001, 0.00002, 0.00005, 0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1];
      const autoTimebase = timebaseSteps.find(s => s >= targetTimebase) || timebaseSteps[timebaseSteps.length - 1];
      rs.timebase = autoTimebase;
      inst.props.timebase = autoTimebase;
    }
    break;
  }
}

/* ── Probe Finder ── */
function _dsoFindProbe(probeType) {
  const canvas = window.CircuitCanvas;
  if (!canvas) return null;
  const comps = canvas.components || [];
  for (let i = 0; i < comps.length; i++) {
    if (comps[i].type === probeType) return comps[i];
  }
  return null;
}

/* ── Connected Function Generator Finder ── */
function _dsoFindConnectedFG(dsoInst, pinId) {
  if (!dsoInst) return null;
  const cc = window.CircuitCanvas;
  if (!cc) return null;

  let probeType = null;
  if (pinId === 'ch1_in') probeType = 'dso_probe_ch1';
  else if (pinId === 'ch2_in') probeType = 'dso_probe_ch2';
  else if (pinId === 'ch3_in') probeType = 'dso_probe_ch3';
  else if (pinId === 'ch4_in') probeType = 'dso_probe_ch4';

  const probe = probeType ? _dsoFindProbe(probeType) : null;
  const isDirectWired = cc.wires?.some(w =>
    (w.from?.instId === dsoInst.id && w.from?.pinId === pinId) ||
    (w.to?.instId === dsoInst.id && w.to?.pinId === pinId)
  );

  const startInstId = (!isDirectWired && probe) ? probe.id : dsoInst.id;
  const startPinId = (!isDirectWired && probe) ? 'tip' : pinId;

  // 1. Direct or wire target
  if (typeof cc._getWireTarget === 'function') {
    const target = cc._getWireTarget(startInstId, startPinId);
    if (target && target.inst && target.inst.type === 'func_gen') {
      return { inst: target.inst, pinId: target.pinId };
    }
  }

  // Helper to find all wires connected to a specific endpoint
  const findWires = (instId, pId) => {
    const res = [];
    for (const w of (cc.wires || [])) {
      if (w.from?.instId === instId && w.from?.pinId === pId) {
        res.push({ instId: w.to?.instId, pinId: w.to?.pinId });
      } else if (w.to?.instId === instId && w.to?.pinId === pId) {
        res.push({ instId: w.from?.instId, pinId: w.from?.pinId });
      }
    }
    return res;
  };

  // Helper to find all endpoints sharing the same node (via engine or wire traversal)
  const getNodeEndpoints = (instId, pId) => {
    if (cc.engine && typeof cc.engine.getNetForPin === 'function') {
      const net = cc.engine.getNetForPin(instId, pId);
      if (net && net.pins) {
        return Array.from(net.pins.values()).map(p => ({ instId: p.instId, pinId: p.pinId }));
      }
    }
    const queue = [{ instId, pinId: pId }];
    const seen = new Set([`${instId}:${pId}`]);
    let q = 0;
    while (q < queue.length) {
      const curr = queue[q++];
      for (const conn of findWires(curr.instId, curr.pinId)) {
        const k = `${conn.instId}:${conn.pinId}`;
        if (!seen.has(k)) {
          seen.add(k);
          queue.push(conn);
        }
      }
    }
    return queue;
  };

  const nodeEndpoints = getNodeEndpoints(startInstId, startPinId);

  const isReturnNode = (endpoints, rectComp = null) => {
    for (const ep of endpoints) {
      if (rectComp && ep.instId === rectComp.id && ep.pinId === 'neg') return true;
      const c = cc.components?.find(x => x.id === ep.instId);
      if (!c) continue;
      if (c.type === 'power_gnd') return true;
      if (c.type === 'dso_4ch' && ep.pinId === 'gnd') return true;
      if (c.type === 'func_gen' && (ep.pinId === 'ch1_gnd' || ep.pinId === 'ch2_gnd')) return true;
      if (c.type === 'battery' && ep.pinId === 'neg') return true;
      if (c.type === 'mb102_power' && (ep.pinId === 'gnd_t' || ep.pinId === 'gnd_b' || ep.pinId === 'aux_gnd')) return true;
      if (c.type === 'bench_power_supply' && (ep.pinId === 'GND' || ep.pinId === 'GND_5V')) return true;
    }
    return false;
  };

  const getCapacitanceF = (cap) => {
    const val = Math.max(0, Number(cap.props?.value ?? 100));
    const unit = cap.props?.unit || 'µF';
    const mult = unit === 'mF' ? 1e-3 : unit === 'nF' ? 1e-9 : unit === 'pF' ? 1e-12 : 1e-6;
    return val * mult;
  };

  const getInductanceH = (ind) => {
    const val = Math.max(0, Number(ind.props?.value ?? 10));
    const unit = ind.props?.unit || 'mH';
    const mult = unit === 'H' ? 1 : unit === 'mH' ? 1e-3 : unit === 'µH' ? 1e-6 : 1e-9;
    return Math.max(1e-12, val * mult);
  };

  const getResistorOhms = (rComp) => {
    const val = Number(rComp.props?.value) || 220;
    const mult = rComp.props?.unit === 'kΩ' ? 1e3 : rComp.props?.unit === 'MΩ' ? 1e6 : 1;
    return Math.max(0.01, val * mult);
  };

  const findShuntCapacitance = (endpoints, rectComp = null) => {
    const seenCapIds = new Set();
    let totalC = 0;
    for (const ep of endpoints) {
      const cap = cc.components?.find(x => x.id === ep.instId);
      if (!cap || cap.type !== 'capacitor' || seenCapIds.has(cap.id)) continue;
      if (ep.pinId !== 'pos' && ep.pinId !== 'neg' && ep.pinId !== 'p1' && ep.pinId !== 'p2') continue;
      seenCapIds.add(cap.id);
      const otherPin = ep.pinId === 'pos' ? 'neg' : ep.pinId === 'neg' ? 'pos' : ep.pinId === 'p1' ? 'p2' : 'p1';
      const otherEps = getNodeEndpoints(cap.id, otherPin);
      // Ignore shorted capacitor (both pins on same node)
      if (otherEps.some(o => o.instId === cap.id && o.pinId === ep.pinId)) continue;
      if (isReturnNode(otherEps, rectComp)) {
        totalC += getCapacitanceF(cap);
      }
    }
    return totalC;
  };

  const findLoadResistor = (endpoints, rectComp = null) => {
    let invR = 0;
    const seenR = new Set();
    for (const lep of endpoints) {
      const rComp = cc.components?.find(x => x.id === lep.instId);
      if (!rComp || rComp.type !== 'resistor' || seenR.has(rComp.id)) continue;
      if (lep.pinId !== 'p1' && lep.pinId !== 'p2') continue;
      seenR.add(rComp.id);
      const otherPin = lep.pinId === 'p1' ? 'p2' : 'p1';
      const otherEps = getNodeEndpoints(rComp.id, otherPin);
      if (otherEps.some(o => o.instId === rComp.id && o.pinId === lep.pinId)) continue;
      if (!rectComp || isReturnNode(otherEps, rectComp)) {
        invR += 1 / getResistorOhms(rComp);
      }
    }
    if (invR > 0) return 1 / invR;
    // Fallback: if rectComp was supplied and resistor's other side had no explicit return match,
    // still detect any resistor on the node unless it's clearly a series element feeding something else.
    if (rectComp) {
      for (const lep of endpoints) {
        const rComp = cc.components?.find(x => x.id === lep.instId);
        if (rComp?.type === 'resistor') {
          const otherPin = lep.pinId === 'p1' ? 'p2' : 'p1';
          const otherEps = getNodeEndpoints(rComp.id, otherPin);
          if (otherEps.length <= 1) continue;
          if (isReturnNode(otherEps, rectComp)) return getResistorOhms(rComp);
        }
      }
    }
    return null;
  };

  const getChannelFilterState = (topoKey) => {
    dsoInst._filterStates = dsoInst._filterStates || {};
    let st = dsoInst._filterStates[pinId];
    if (!st || st.topoKey !== topoKey) {
      st = { topoKey, lastT: undefined, vPre: 0, vOut: 0, iL: 0 };
      dsoInst._filterStates[pinId] = st;
    }
    return st;
  };

  const resolveAcSourceOnNode = (endpoints, allowLoadDivider = true, visitedOpamps = new Set()) => {
    // 1. Direct Function Generator on this node
    for (const ep of endpoints) {
      const c = cc.components?.find(x => x.id === ep.instId);
      if (c?.type === 'func_gen' && (ep.pinId === 'ch1_out' || ep.pinId === 'ch2_out')) {
        return { inst: c, pinId: ep.pinId };
      }
    }

    // 2. Transformer secondary (s1 or s2) coupled to Function Generator on primary (p1/p2)
    for (const ep of endpoints) {
      const xf = cc.components?.find(x => x.id === ep.instId);
      if (!xf || xf.type !== 'transformer' || (ep.pinId !== 's1' && ep.pinId !== 's2')) continue;

      const secSign = ep.pinId === 's1' ? 1 : -1;
      const phaseSign = xf.props?.phase === 'inverted' ? -1 : 1;
      const np = Math.max(1, Number(xf.props?.primary_turns ?? 200));
      const ns = Math.max(1, Number(xf.props?.secondary_turns ?? 100));
      const k = Math.max(0.1, Math.min(1.0, Number(xf.props?.coupling ?? 1.0)));
      const rSec = Math.max(0.05, Number(xf.props?.winding_r ?? 2.0) || 2.0);
      const rLoad = allowLoadDivider ? findLoadResistor(endpoints) : null;
      const loadScale = rLoad != null ? (rLoad / (rLoad + rSec)) : 1.0;

      for (const priPin of ['p1', 'p2']) {
        const priSign = priPin === 'p1' ? 1 : -1;
        const priEndpoints = getNodeEndpoints(xf.id, priPin);
        for (const pep of priEndpoints) {
          const fg = cc.components?.find(x => x.id === pep.instId);
          if (fg?.type === 'func_gen' && (pep.pinId === 'ch1_out' || pep.pinId === 'ch2_out')) {
            const ch = pep.pinId === 'ch2_out' ? 'ch2' : 'ch1';
            const fgRs = fg.runtimeState || {};
            const fgProps = fg.props || {};
            const wave = fgRs[ch + '_wave'] ?? fgProps[ch + '_wave'] ?? 'sine';
            if (wave === 'dc') {
              return { inst: fg, pinId: pep.pinId, transform: () => 0 };
            }
            const offset = Number(fgRs[ch + '_offset'] ?? fgProps[ch + '_offset'] ?? 0);
            const fgLoad = fgRs.load_imp ?? fgProps.load_imp ?? 'highz';
            const fgLoadScale = String(fgLoad).toLowerCase().includes('50') ? 0.5 : 1.0;
            const dcBias = offset * fgLoadScale;
            const totalGain = (ns / np) * k * priSign * secSign * phaseSign * loadScale;
            return {
              inst: fg,
              pinId: pep.pinId,
              transform: (vin) => (vin - dcBias) * totalGain,
            };
          }
        }
      }
    }

    // 3. Inductor in series with Function Generator (RL / LC filter or pass-through)
    for (const ep of endpoints) {
      const ind = cc.components?.find(x => x.id === ep.instId);
      if (!ind || ind.type !== 'inductor' || (ep.pinId !== 'p1' && ep.pinId !== 'p2')) continue;

      const otherPin = ep.pinId === 'p1' ? 'p2' : 'p1';
      const otherEndpoints = getNodeEndpoints(ind.id, otherPin);
      for (const oep of otherEndpoints) {
        const fg = cc.components?.find(x => x.id === oep.instId);
        if (fg?.type === 'func_gen' && (oep.pinId === 'ch1_out' || oep.pinId === 'ch2_out')) {
          const cShunt = allowLoadDivider ? findShuntCapacitance(endpoints) : 0;
          const rLoad = allowLoadDivider ? findLoadResistor(endpoints) : null;
          const L = getInductanceH(ind);
          const rDc = Math.max(0.01, Number(ind.props?.dcr ?? 1.0) || 1.0);

          if (cShunt > 0) {
            const rEff = rLoad ?? 1e6;
            const st = getChannelFilterState(`lc_fg:${ind.id}:${L}:${rDc}:${cShunt}:${rEff}`);
            return {
              inst: fg,
              pinId: oep.pinId,
              transform: (vin, sampleT) => {
                if (!Number.isFinite(sampleT)) return vin;
                if (st.lastT === undefined || sampleT < st.lastT - 1e-9) {
                  st.lastT = sampleT;
                  st.vOut = 0;
                  st.iL = 0;
                  return 0;
                }
                const dtStep = sampleT - st.lastT;
                if (dtStep <= 0) return st.vOut;
                st.lastT = sampleT;
                const subSteps = dtStep > 2e-4 ? Math.min(64, Math.ceil(dtStep / 2e-4)) : 1;
                const h = dtStep / subSteps;
                for (let s = 0; s < subSteps; s++) {
                  const a = 1 + (h / L) * rDc;
                  const b = h / L;
                  const c = h / cShunt;
                  const d = 1 + h / (rEff * cShunt);
                  const iNext = (d * (st.iL + b * vin) - b * st.vOut) / (a * d + b * c);
                  st.iL = iNext;
                  st.vOut = (st.vOut + c * iNext) / d;
                }
                return st.vOut;
              },
            };
          }

          if (rLoad == null) {
            return { inst: fg, pinId: oep.pinId };
          }
          const ch = oep.pinId === 'ch2_out' ? 'ch2' : 'ch1';
          const fgRs = fg.runtimeState || {};
          const fgProps = fg.props || {};
          const wave = fgRs[ch + '_wave'] ?? fgProps[ch + '_wave'] ?? 'sine';
          const freq = Math.max(0, Number(fgRs[ch + '_freq'] ?? fgProps[ch + '_freq'] ?? 440));
          const xL = wave === 'dc' ? 0 : (2 * Math.PI * freq * L);
          const gain = rLoad / Math.hypot(rLoad + rDc, xL);
          const lagTime = (wave === 'sine' && freq > 0) ? (Math.atan2(xL, rLoad + rDc) / (2 * Math.PI * freq)) : 0;
          return {
            inst: fg,
            pinId: oep.pinId,
            transform: (vin, sampleT, evalRawAtTime) => {
              const vSrc = (lagTime > 0 && typeof evalRawAtTime === 'function')
                ? evalRawAtTime(sampleT - lagTime)
                : vin;
              return vSrc * gain;
            },
          };
        }
      }
    }

    // 4. Op-Amp (LM741, LM358, LM324) in inverting, non-inverting, unity-gain, or open-loop mode
    const opampPinMap = (comp, pin) => {
      if (comp.type === 'lm741' && pin === 'OUT') {
        return { inpPin: 'INP', innPin: 'INN', outPin: 'OUT', vccpPin: 'VCCP', vccnPin: 'VCCN' };
      }
      if (comp.type === 'lm358' && (pin === '1OUT' || pin === '2OUT')) {
        const ch = pin[0];
        return { inpPin: `${ch}IN+`, innPin: `${ch}IN-`, outPin: pin, vccpPin: 'VCC', vccnPin: 'GND' };
      }
      if (comp.type === 'lm324' && /^[1-4]OUT$/.test(pin)) {
        const ch = pin[0];
        return { inpPin: `${ch}IN+`, innPin: `${ch}IN-`, outPin: pin, vccpPin: 'VCC', vccnPin: 'GND' };
      }
      return null;
    };

    const resolveOpAmpRails = (opamp, vccpPin, vccnPin) => {
      const rs = opamp.runtimeState || {};
      if (Number.isFinite(rs._vMin) && Number.isFinite(rs._vMax)) {
        return { vMin: rs._vMin, vMax: rs._vMax };
      }
      if (cc.engine && cc.engine._solved) {
        const vccpNet = cc.engine.getNetForPin(opamp.id, vccpPin);
        const vccnNet = cc.engine.getNetForPin(opamp.id, vccnPin);
        const vMax = vccpNet && (vccpNet.sources.length > 0 || vccpNet.voltage > 0.5) ? vccpNet.voltage : 5.0;
        const vMin = vccnNet && vccnNet.sources.length > 0 ? vccnNet.voltage : 0;
        return { vMin, vMax };
      }
      let vMax = 5.0;
      let vMin = 0;
      for (const pep of getNodeEndpoints(opamp.id, vccpPin)) {
        const sc = cc.components?.find(x => x.id === pep.instId);
        if (sc?.type === 'bench_power_supply' && pep.pinId === 'POS') {
          vMax = Number(sc.runtimeState?.voltageSet ?? sc.props?.voltageSet ?? 12);
        } else if (sc?.type === 'battery' && pep.pinId === 'pos') {
          vMax = Number(sc.runtimeState?.voltage ?? sc.props?.voltage ?? 3.7);
        }
      }
      for (const nep of getNodeEndpoints(opamp.id, vccnPin)) {
        const sc = cc.components?.find(x => x.id === nep.instId);
        if (sc?.type === 'bench_power_supply' && nep.pinId === 'NEG') {
          vMin = -Number(sc.runtimeState?.voltageSet ?? sc.props?.voltageSet ?? 12);
        }
      }
      return { vMin, vMax };
    };

    for (const ep of endpoints) {
      const opamp = cc.components?.find(x => x.id === ep.instId);
      if (!opamp) continue;
      const pins = opampPinMap(opamp, ep.pinId);
      if (!pins) continue;
      const opKey = `${opamp.id}:${pins.outPin}`;
      if (visitedOpamps.has(opKey)) continue;
      const nextVisited = new Set(visitedOpamps);
      nextVisited.add(opKey);

      const { vMin, vMax } = resolveOpAmpRails(opamp, pins.vccpPin, pins.vccnPin);
      if (vMax <= vMin) continue;
      const clampRail = (v) => Math.max(vMin, Math.min(vMax, v));

      const outEndpoints = getNodeEndpoints(opamp.id, pins.outPin);
      const inpEndpoints = getNodeEndpoints(opamp.id, pins.inpPin);
      const innEndpoints = getNodeEndpoints(opamp.id, pins.innPin);
      const directFeedback = innEndpoints.some(e => e.instId === opamp.id && e.pinId === pins.outPin);

      let gF = 0;
      let gGnd = 0;
      let invAc = null;
      let gInv = 0;
      const seenR = new Set();

      if (!directFeedback) {
        for (const iep of innEndpoints) {
          const rComp = cc.components?.find(x => x.id === iep.instId);
          if (!rComp || rComp.type !== 'resistor' || seenR.has(rComp.id)) continue;
          if (iep.pinId !== 'p1' && iep.pinId !== 'p2') continue;
          seenR.add(rComp.id);
          const otherPin = iep.pinId === 'p1' ? 'p2' : 'p1';
          const otherEps = getNodeEndpoints(rComp.id, otherPin);
          const rOhms = getResistorOhms(rComp);
          const isFeedback = otherEps.some(e => e.instId === opamp.id && e.pinId === pins.outPin)
            || otherEps.some(e => outEndpoints.some(oe => oe.instId === e.instId && oe.pinId === e.pinId));
          if (isFeedback) {
            gF += 1 / rOhms;
          } else {
            const ac = resolveAcSourceOnNode(otherEps, false, nextVisited);
            if (ac && !invAc) {
              invAc = ac;
              gInv += 1 / rOhms;
            } else if (isReturnNode(otherEps)) {
              gGnd += 1 / rOhms;
            }
          }
        }
      }

      const inpAc = resolveAcSourceOnNode(inpEndpoints, false, nextVisited);

      // Unity-gain voltage follower (OUT -> INN direct or pure series feedback Rf)
      if ((directFeedback || (gF > 0 && !invAc && gGnd === 0)) && inpAc) {
        return {
          inst: inpAc.inst,
          pinId: inpAc.pinId,
          transform: (vin, sampleT, evalRawAtTime) => {
            const vIn = inpAc.transform ? inpAc.transform(vin, sampleT, evalRawAtTime) : vin;
            return clampRail(vIn);
          },
        };
      }

      // Non-inverting amplifier: Vout = Vin * (1 + Rf / R1) = Vin * (1 + gGnd / gF)
      if (gF > 0 && !invAc && inpAc) {
        const gain = 1 + gGnd / gF;
        return {
          inst: inpAc.inst,
          pinId: inpAc.pinId,
          transform: (vin, sampleT, evalRawAtTime) => {
            const vIn = inpAc.transform ? inpAc.transform(vin, sampleT, evalRawAtTime) : vin;
            return clampRail(vIn * gain);
          },
        };
      }

      // Inverting amplifier: Vout = Vref - (Rf / Rin) * (Vin - Vref)
      if (gF > 0 && invAc && gInv > 0) {
        const vRef = (cc.engine && cc.engine._solved)
          ? (cc.engine.getVoltageAtPin(opamp.id, pins.inpPin) || 0)
          : 0;
        const gain = gInv / gF; // Rf / Rin
        return {
          inst: invAc.inst,
          pinId: invAc.pinId,
          transform: (vin, sampleT, evalRawAtTime) => {
            const vIn = invAc.transform ? invAc.transform(vin, sampleT, evalRawAtTime) : vin;
            return clampRail(vRef - gain * (vIn - vRef));
          },
        };
      }

      // Open-loop comparator driven by FG on IN+
      if (gF === 0 && !directFeedback && inpAc) {
        const vRef = (cc.engine && cc.engine._solved)
          ? (cc.engine.getVoltageAtPin(opamp.id, pins.innPin) || 0)
          : 0;
        return {
          inst: inpAc.inst,
          pinId: inpAc.pinId,
          transform: (vin, sampleT, evalRawAtTime) => {
            const vIn = inpAc.transform ? inpAc.transform(vin, sampleT, evalRawAtTime) : vin;
            return clampRail((vIn - vRef) * 100000);
          },
        };
      }
    }

    return null;
  };

  const resolveRectifierAtEndpoints = (endpoints) => {
    for (const ep of endpoints) {
      const comp = cc.components?.find(x => x.id === ep.instId);
      if (!comp) continue;

      if (comp.type === 'diode_1n4007') {
        if (ep.pinId === 'cathode') {
          const acConn = resolveAcSourceOnNode(getNodeEndpoints(comp.id, 'anode'), false);
          if (acConn) {
            return { rectComp: comp, kind: 'half_wave', polarity: 1, rd: 10, vDrop: 0.65, acConn };
          }
        } else if (ep.pinId === 'anode') {
          const acConn = resolveAcSourceOnNode(getNodeEndpoints(comp.id, 'cathode'), false);
          if (acConn) {
            return { rectComp: comp, kind: 'half_wave', polarity: -1, rd: 10, vDrop: 0.65, acConn };
          }
        }
      } else if (comp.type === 'bridge_rectifier' || comp.type === 'bridge_rectifier_rs804' || comp.type === 'rs804') {
        if (ep.pinId === 'pos' || ep.pinId === 'neg') {
          const acConn = resolveAcSourceOnNode(getNodeEndpoints(comp.id, 'ac1'), false)
            || resolveAcSourceOnNode(getNodeEndpoints(comp.id, 'ac2'), false);
          if (acConn) {
            return {
              rectComp: comp,
              kind: 'full_wave',
              polarity: ep.pinId === 'pos' ? 1 : -1,
              rd: 20,
              vDrop: 1.30,
              acConn,
            };
          }
        }
      }
    }
    return null;
  };

  const buildFilteredRectifierConn = (rectInfo, cPre, indComp, cOut, rLoad) => {
    const { rectComp, kind, polarity, rd, vDrop, acConn } = rectInfo;
    const L = indComp ? getInductanceH(indComp) : 0;
    const rDc = indComp ? Math.max(0.01, Number(indComp.props?.dcr ?? 1.0) || 1.0) : 0;
    const hasFilter = cPre > 0 || L > 0 || cOut > 0;
    const effRLoad = rLoad ?? (hasFilter ? 1e6 : 220);

    // Unfiltered rectifier: clear any stale filter state and use fast analytical formula
    if (!hasFilter) {
      if (dsoInst._filterStates) delete dsoInst._filterStates[pinId];
      const scale = effRLoad / (effRLoad + rd);
      return {
        inst: acConn.inst,
        pinId: acConn.pinId,
        transform: (vin, sampleT, evalRawAtTime) => {
          const vIn = acConn.transform ? acConn.transform(vin, sampleT, evalRawAtTime) : vin;
          if (kind === 'full_wave') {
            return Math.abs(vIn) > vDrop ? polarity * (Math.abs(vIn) - vDrop) * scale : 0;
          }
          const vMag = polarity > 0 ? (vIn - vDrop) : ((-vIn) - vDrop);
          return vMag > 0 ? polarity * vMag * scale : 0;
        },
      };
    }

    // Filtered rectifier (Capacitor shunt, Inductor series choke, LC, or CLC Pi filter)
    const topoKey = `rect:${rectComp.id}:${kind}:${polarity}:${cPre > 0 ? 1 : 0}:${indComp ? indComp.id : 'noL'}:${cOut > 0 ? 1 : 0}`;
    const st = getChannelFilterState(topoKey);

    return {
      inst: acConn.inst,
      pinId: acConn.pinId,
      transform: (vin, sampleT, evalRawAtTime) => {
        const vIn = acConn.transform ? acConn.transform(vin, sampleT, evalRawAtTime) : vin;
        const vSrcMag = kind === 'full_wave'
          ? (Math.abs(vIn) - vDrop)
          : ((polarity > 0 ? vIn : -vIn) - vDrop);

        if (!Number.isFinite(sampleT)) {
          return polarity * st.vOut;
        }
        if (st.lastT === undefined || sampleT < st.lastT - 1e-9) {
          st.lastT = sampleT;
          st.vPre = 0;
          st.vOut = 0;
          st.iL = 0;
          return 0;
        }
        const dtStep = sampleT - st.lastT;
        if (dtStep <= 0) return polarity * st.vOut;
        st.lastT = sampleT;

        const subSteps = dtStep > 2e-4 ? Math.min(64, Math.ceil(dtStep / 2e-4)) : 1;
        const h = dtStep / subSteps;

        for (let s = 0; s < subSteps; s++) {
          if (L <= 0) {
            // Shunt capacitor filter directly across rectifier output
            const cap = cOut > 0 ? cOut : cPre;
            if (vSrcMag > st.vOut) {
              const denom = 1 + (h / cap) * (1 / rd + 1 / effRLoad);
              st.vOut = (st.vOut + (h / (cap * rd)) * vSrcMag) / denom;
            } else {
              st.vOut = st.vOut * Math.exp(-h / (effRLoad * cap));
            }
          } else {
            // Stage 1 (optional pre-filter capacitor before inductor, i.e. CLC Pi filter)
            let vDrive;
            let rSeries;
            if (cPre > 0) {
              if (vSrcMag > st.vPre) {
                const denomPre = 1 + h / (cPre * rd);
                st.vPre = Math.max(0, (st.vPre + h * (vSrcMag / (cPre * rd) - st.iL / cPre)) / denomPre);
              } else {
                st.vPre = Math.max(0, st.vPre - (h / cPre) * st.iL);
              }
              vDrive = st.vPre;
              rSeries = rDc;
            } else {
              vDrive = Math.max(0, vSrcMag);
              rSeries = rd + rDc;
            }

            // Stage 2: Series inductor + optional output shunt capacitor + load resistor
            if (cOut > 0) {
              const a = 1 + (h / L) * rSeries;
              const b = h / L;
              const c = h / cOut;
              const d = 1 + h / (effRLoad * cOut);
              const iNext = (d * (st.iL + b * vDrive) - b * st.vOut) / (a * d + b * c);
              if (cPre <= 0 && iNext < 0) {
                st.iL = 0;
                st.vOut = st.vOut * Math.exp(-h / (effRLoad * cOut));
              } else {
                st.iL = iNext;
                st.vOut = Math.max(0, (st.vOut + c * iNext) / d);
              }
            } else {
              const denomL = 1 + (h / L) * (rSeries + effRLoad);
              st.iL = Math.max(0, (st.iL + (h / L) * vDrive) / denomL);
              st.vOut = st.iL * effRLoad;
            }
          }
        }
        return polarity * st.vOut;
      },
    };
  };

  // Check if a rectifier (bridge or diode) sits directly on this probed node
  const directRect = resolveRectifierAtEndpoints(nodeEndpoints);
  if (directRect) {
    const cOut = findShuntCapacitance(nodeEndpoints, directRect.rectComp);
    const rLoad = findLoadResistor(nodeEndpoints, directRect.rectComp);
    return buildFilteredRectifierConn(directRect, 0, null, cOut, rLoad);
  }

  // Check if an inductor sits on this probed node and is fed by a rectifier on its other terminal
  for (const ep of nodeEndpoints) {
    const ind = cc.components?.find(x => x.id === ep.instId);
    if (!ind || ind.type !== 'inductor' || (ep.pinId !== 'p1' && ep.pinId !== 'p2')) continue;
    const otherPin = ep.pinId === 'p1' ? 'p2' : 'p1';
    const upstreamEndpoints = getNodeEndpoints(ind.id, otherPin);
    const upRect = resolveRectifierAtEndpoints(upstreamEndpoints);
    if (upRect) {
      const cPre = findShuntCapacitance(upstreamEndpoints, upRect.rectComp);
      const cOut = findShuntCapacitance(nodeEndpoints, upRect.rectComp);
      const rLoad = findLoadResistor(nodeEndpoints, upRect.rectComp);
      return buildFilteredRectifierConn(upRect, cPre, ind, cOut, rLoad);
    }
  }

  // Check direct AC source (Function Generator, Transformer, or FG+Inductor)
  const directAc = resolveAcSourceOnNode(nodeEndpoints, true);
  if (directAc) return directAc;

  return null;
}


/* ── Connected 555 Timer Finder ── */
function _dsoFindConnected555(dsoInst, pinId) {
  if (!dsoInst) return null;
  const cc = window.CircuitCanvas;
  if (!cc) return null;

  let probeType = null;
  if (pinId === 'ch1_in') probeType = 'dso_probe_ch1';
  else if (pinId === 'ch2_in') probeType = 'dso_probe_ch2';
  else if (pinId === 'ch3_in') probeType = 'dso_probe_ch3';
  else if (pinId === 'ch4_in') probeType = 'dso_probe_ch4';

  const probe = probeType ? _dsoFindProbe(probeType) : null;
  const isDirectWired = cc.wires?.some(w =>
    (w.from?.instId === dsoInst.id && w.from?.pinId === pinId) ||
    (w.to?.instId === dsoInst.id && w.to?.pinId === pinId)
  );

  const startInstId = (!isDirectWired && probe) ? probe.id : dsoInst.id;
  const startPinId = (!isDirectWired && probe) ? 'tip' : pinId;

  const checkPin = (comp, pId) => {
    if (!comp) return null;
    if (comp.type === 'ic_555') return { inst: comp, pinId: pId };
    if (comp.type === 'capacitor' && (pId === 'pos' || pId === 'p1')) {
      for (const w of (cc.wires || [])) {
        let otherInst = null, otherPin = null;
        if (w.from?.instId === comp.id && (w.from?.pinId === 'pos' || w.from?.pinId === 'p1')) {
          otherInst = cc.components?.find(c => c.id === w.to?.instId);
          otherPin = w.to?.pinId;
        } else if (w.to?.instId === comp.id && (w.to?.pinId === 'pos' || w.to?.pinId === 'p1')) {
          otherInst = cc.components?.find(c => c.id === w.from?.instId);
          otherPin = w.from?.pinId;
        }
        if (otherInst?.type === 'ic_555') return { inst: otherInst, pinId: otherPin };
      }
    }
    return null;
  };

  if (cc.engine && typeof cc.engine.getNetForPin === 'function') {
    const net = cc.engine.getNetForPin(startInstId, startPinId);
    if (net && net.pins) {
      for (const p of net.pins.values()) {
        const c = cc.components?.find(x => x.id === p.instId);
        const res = checkPin(c, p.pinId);
        if (res) return res;
      }
    }
  }

  for (const w of (cc.wires || [])) {
    if (w.from?.instId === startInstId && w.from?.pinId === startPinId) {
      const other = cc.components?.find(c => c.id === w.to?.instId);
      const res = checkPin(other, w.to?.pinId);
      if (res) return res;
    } else if (w.to?.instId === startInstId && w.to?.pinId === startPinId) {
      const other = cc.components?.find(c => c.id === w.from?.instId);
      const res = checkPin(other, w.from?.pinId);
      if (res) return res;
    }
  }
  return null;
}

/* ── 555 Analytical Waveform Evaluator ── */
function _calc555WaveAnalytical(timerConn, sampleT) {
  if (!timerConn || !timerConn.inst) return null;
  const ic = timerConn.inst;
  const pinId = timerConn.pinId;
  const cc = window.CircuitCanvas;
  const rs = ic.runtimeState || {};

  let tHigh = rs.tHigh;
  let tLow = rs.tLow;
  if (!tHigh || !tLow) {
    if (cc && typeof cc._resolve555RC === 'function') {
      const { r1, r2, capC } = cc._resolve555RC(ic);
      if (r1 && r2 && capC) {
        tHigh = 0.693 * (r1 + r2) * capC;
        tLow = 0.693 * r2 * capC;
      }
    }
  }
  if (!tHigh || !tLow) {
    const freq = ic.props?.frequency || 1000;
    const duty = (ic.props?.dutyCycle || 50) / 100;
    const period = 1 / freq;
    tHigh = period * duty;
    tLow = period * (1 - duty);
  }
  if (ic.runtimeState) {
    ic.runtimeState.tHigh = tHigh;
    ic.runtimeState.tLow = tLow;
  }

  const vcc = 5.0;
  const period = tHigh + tLow;
  if (period <= 0) return 0;

  const tau = ((sampleT % period) + period) % period;

  if (tau < tHigh) {
    const u = tau / tHigh;
    const vCap = vcc * (1.0 - (2 / 3) * Math.pow(2, -u));
    if (pinId === 'OUT') return vcc;
    if (pinId === 'DIS') return (vcc + vCap) / 2;
    return vCap;
  } else {
    const u = (tau - tHigh) / tLow;
    const vCap = vcc * (2 / 3) * Math.pow(2, -u);
    if (pinId === 'OUT') return 0;
    if (pinId === 'DIS') return 0;
    return vCap;
  }
}

/* ── Connected DAC0808 Finder (direct, via probe, or via LM741 I-to-V) ── */
function _dsoFindConnectedDAC(dsoInst, pinId) {
  if (!dsoInst) return null;
  const cc = window.CircuitCanvas;
  if (!cc) return null;

  let probeType = null;
  if (pinId === 'ch1_in') probeType = 'dso_probe_ch1';
  else if (pinId === 'ch2_in') probeType = 'dso_probe_ch2';
  else if (pinId === 'ch3_in') probeType = 'dso_probe_ch3';
  else if (pinId === 'ch4_in') probeType = 'dso_probe_ch4';

  const probe = probeType ? _dsoFindProbe(probeType) : null;
  const isDirectWired = cc.wires?.some(w =>
    (w.from?.instId === dsoInst.id && w.from?.pinId === pinId) ||
    (w.to?.instId === dsoInst.id && w.to?.pinId === pinId)
  );
  const startInstId = (!isDirectWired && probe) ? probe.id : dsoInst.id;
  const startPinId = (!isDirectWired && probe) ? 'tip' : pinId;

  const checkNet = (instId, pId) => {
    const net = cc.engine?.getNetForPin?.(instId, pId);
    if (net && net.pins) {
      for (const p of net.pins.values()) {
        const c = cc.components?.find(x => x.id === p.instId);
        if (c?.type === 'ic_dac0808' && p.pinId === 'IOUT') return { inst: c, pinId: 'IOUT', scale: 1 };
        if (c?.type === 'ic_mcp4725' && p.pinId === 'VOUT') return { inst: c, pinId: 'VOUT', scale: 1 };
        if (c?.type === 'lpc2148' && p.pinId === 'P0_25') return { inst: c, pinId: 'P0_25', scale: 1 };
        if (c?.type === 'stm32f746_disco' && (p.pinId === 'A1' || p.pinId === 'A2')) return { inst: c, pinId: p.pinId, scale: 1 };
        if (c?.type === 'lm741' && p.pinId === 'OUT') {
          const innNet = cc.engine.getNetForPin(c.id, 'INN');
          if (innNet && innNet.pins) {
            for (const ip of innNet.pins.values()) {
              const dc = cc.components?.find(x => x.id === ip.instId);
              if (dc?.type === 'ic_dac0808' && ip.pinId === 'IOUT') {
                const rLoad = Number(dc.runtimeState?.rLoad || dc.props?.rLoad || 2500);
                let rf = rLoad;
                for (const rComp of (cc.components || [])) {
                  if (rComp.type !== 'resistor') continue;
                  const n1 = cc.engine.getNetForPin(rComp.id, 'p1');
                  const n2 = cc.engine.getNetForPin(rComp.id, 'p2');
                  if ((n1 === innNet && n2 === net) || (n2 === innNet && n1 === net)) {
                    rf = (Number(rComp.props?.value) || 220) *
                      (rComp.props?.unit === 'MΩ' ? 1e6 : rComp.props?.unit === 'kΩ' ? 1e3 : 1);
                    break;
                  }
                }
                return { inst: dc, pinId: 'IOUT', scale: rf / Math.max(1, rLoad) };
              }
            }
          }
        }
      }
    }
    return null;
  };

  const viaNet = checkNet(startInstId, startPinId);
  if (viaNet) return viaNet;

  for (const w of (cc.wires || [])) {
    if (w.from?.instId === startInstId && w.from?.pinId === startPinId) {
      const other = cc.components?.find(c => c.id === w.to?.instId);
      if (other?.type === 'ic_dac0808' && w.to?.pinId === 'IOUT') return { inst: other, pinId: 'IOUT', scale: 1 };
      if (other?.type === 'ic_mcp4725' && w.to?.pinId === 'VOUT') return { inst: other, pinId: 'VOUT', scale: 1 };
      if (other?.type === 'lpc2148' && w.to?.pinId === 'P0_25') return { inst: other, pinId: 'P0_25', scale: 1 };
      if (other?.type === 'stm32f746_disco' && (w.to?.pinId === 'A1' || w.to?.pinId === 'A2')) return { inst: other, pinId: w.to?.pinId, scale: 1 };
    } else if (w.to?.instId === startInstId && w.to?.pinId === startPinId) {
      const other = cc.components?.find(c => c.id === w.from?.instId);
      if (other?.type === 'ic_dac0808' && w.from?.pinId === 'IOUT') return { inst: other, pinId: 'IOUT', scale: 1 };
      if (other?.type === 'ic_mcp4725' && w.from?.pinId === 'VOUT') return { inst: other, pinId: 'VOUT', scale: 1 };
      if (other?.type === 'lpc2148' && w.from?.pinId === 'P0_25') return { inst: other, pinId: 'P0_25', scale: 1 };
      if (other?.type === 'stm32f746_disco' && (w.from?.pinId === 'A1' || w.from?.pinId === 'A2')) return { inst: other, pinId: w.from?.pinId, scale: 1 };
    }
  }
  return null;
}

/* ── Helpers ── */
function _darken(hex, amt) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${Math.round(r * (1 - amt))},${Math.round(g * (1 - amt))},${Math.round(b * (1 - amt))})`;
}

function _fmtT(s) {
  if (s >= 1) return s.toFixed(1) + 's';
  if (s >= 1e-3) return (s * 1e3).toFixed(0) + 'ms';
  if (s >= 1e-6) return (s * 1e6).toFixed(0) + 'us';
  return (s * 1e9).toFixed(0) + 'ns';
}

function _fmtV(v) {
  if (Math.abs(v) >= 1) return v.toFixed(v % 1 === 0 ? 0 : 1) + 'V';
  return (v * 1000).toFixed(0) + 'mV';
}

function _fmtFreq(f) {
  if (f >= 1e6) return (f / 1e6).toFixed(2) + 'MHz';
  if (f >= 1e3) return (f / 1e3).toFixed(2) + 'kHz';
  return f.toFixed(1) + 'Hz';
}

function _fmtRate(r) {
  if (r >= 1e9) return (r / 1e9).toFixed(1) + 'GSa/s';
  if (r >= 1e6) return (r / 1e6).toFixed(1) + 'MSa/s';
  if (r >= 1e3) return (r / 1e3).toFixed(1) + 'KSa/s';
  return r.toFixed(0) + 'Sa/s';
}
