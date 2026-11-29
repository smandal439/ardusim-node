/**
 * MAX3010x Pulse Oximeter & Heart Rate Library Plugin for ArduSim
 *
 * Supports:
 *   - SparkFun MAX3010x (`MAX30105.h`, `heartRate.h`, `spo2_algorithm.h`)
 *   - OXullo MAX30100 (`MAX30100_PulseOximeter.h`, `MAX30100.h`)
 *
 * Reads live SpO2, BPM, finger presence, and Red/IR PPG samples from
 * placed `max30102` and `max30100` components.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['MAX3010x'] = {
  priority: 40,
  classes: ['MAX30105', 'MAX30100', 'PulseOximeter'],
  includes: [
    '<MAX30105.h>', '"MAX30105.h"',
    '<heartRate.h>', '"heartRate.h"',
    '<spo2_algorithm.h>', '"spo2_algorithm.h"',
    '<MAX30100_PulseOximeter.h>', '"MAX30100_PulseOximeter.h"',
    '<MAX30100.h>', '"MAX30100.h"',
  ],

  transpile: [
    [/#include\s*[<"](?:MAX30105|heartRate|spo2_algorithm|MAX30100_PulseOximeter|MAX30100)\.h[>"]/g, ''],
    [/\bcheckForBeat\s*\(/g, '_a.max3010xCheckForBeat('],
    [
      /\bmaxim_heart_rate_and_oxygen_saturation\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*&?\s*(\w+)\s*,\s*&?\s*(\w+)\s*,\s*&?\s*(\w+)\s*,\s*&?\s*(\w+)\s*\)/g,
      function (_m, irBuf, bufLen, redBuf, spo2Var, validSpo2Var, hrVar, validHrVar) {
        return '(function(){var _r=_a.maximSpO2(' + irBuf + ',' + bufLen + ',' + redBuf + ');' +
          spo2Var + '=_r.spo2;' + validSpo2Var + '=_r.validSpo2;' +
          hrVar + '=_r.heartRate;' + validHrVar + '=_r.validHeartRate;})()';
      },
    ],
    [
      /(\w+)\.getRawValues\s*\(\s*&?\s*(\w+)\s*,\s*&?\s*(\w+)\s*\)/g,
      function (_m, obj, irVar, redVar) {
        return '(function(){var _r=' + obj + '._getRaw();' + irVar + '=_r.ir;' + redVar + '=_r.red;})()';
      },
    ],
  ],

  constants: {
    I2C_SPEED_STANDARD: 100000,
    I2C_SPEED_FAST: 400000,
    MAX30105_ADDRESS: 0x57,
    MAX30100_LED_CURR_7_6MA: 0x02,
    MAX30100_LED_CURR_11MA: 0x03,
    MAX30100_LED_CURR_24MA: 0x07,
    MAX30100_LED_CURR_50MA: 0x0F,
    MAX30100_SAMPRATE_100HZ: 0x03,
    MAX30100_SPC_PW_1600US_16BITS: 0x03,
    MAX30100_MODE_SPO2_HR: 0x03,
  },

  constructor: function () {
    function findOximeter() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) {
        return c.type === 'max30102' || c.type === 'max30100';
      }) || null;
    }

    function readSample() {
      var inst = findOximeter();
      if (!inst) return { ir: 0, red: 0, bpm: 0, spo2: 0, beat: false, finger: 0 };
      var sim = window.ArduinoSim;
      var t = sim ? (sim.simTime || 0) : 0;
      if (window.ArduSimSensors && typeof window.ArduSimSensors.computeOximeterSample === 'function') {
        return window.ArduSimSensors.computeOximeterSample(inst, t);
      }
      var finger = (inst.runtimeState?.finger ?? inst.props?.finger ?? 1) ? 1 : 0;
      return {
        ir: finger ? 60000 : 1200,
        red: finger ? 55000 : 1000,
        bpm: finger ? Number(inst.runtimeState?.bpm ?? inst.props?.bpm ?? 75) : 0,
        spo2: finger ? Number(inst.runtimeState?.spo2 ?? inst.props?.spo2 ?? 98) : 0,
        beat: false,
        finger: finger,
      };
    }

    var _onBeatCb = null;
    var _prevBeat = false;
    var _availableCount = 0;

    return {
      __customBegin: true,
      __max3010x: true,

      // Shared begin() for MAX30105, MAX30100, and PulseOximeter
      begin: function () {
        var inst = findOximeter();
        var sim = window.ArduinoSim;
        if (sim && typeof sim._serialLog === 'function') {
          if (inst) sim._serialLog('[' + inst.type.toUpperCase() + '] Initialized at I2C 0x57\n', 'system');
          else sim._serialLog('[MAX3010x] Warning: No MAX30102/MAX30100 placed on canvas!\n', 'error');
        }
        return !!inst;
      },

      // SparkFun MAX30105 API
      setup: function () {},
      softReset: function () {},
      setPulseAmplitudeRed: function () {},
      setPulseAmplitudeIR: function () {},
      setPulseAmplitudeGreen: function () {},
      setPulseAmplitudeProximity: function () {},
      setFIFOAverage: function () {},
      enableFIFORollover: function () {},
      clearFIFO: function () { _availableCount = 0; },
      check: function () {
        _availableCount = findOximeter() ? 1 : 0;
        return _availableCount;
      },
      available: function () { return _availableCount; },
      nextSample: function () { if (_availableCount > 0) _availableCount--; },
      getIR: function () { return readSample().ir; },
      getRed: function () { return readSample().red; },
      getGreen: function () { return readSample().ir; },
      getFIFOIR: function () { return readSample().ir; },
      getFIFORed: function () { return readSample().red; },
      readTemperature: function () { return 36.5; },
      readTemperatureF: function () { return 97.7; },

      // MAX30100_PulseOximeter API
      update: function () {
        var s = readSample();
        var inst = findOximeter();
        if (inst) {
          inst.runtimeState = inst.runtimeState || {};
          inst.runtimeState.ir = s.ir;
          inst.runtimeState.red = s.red;
          inst.runtimeState.beat = s.beat;
        }
        if (s.finger && s.beat && !_prevBeat && typeof _onBeatCb === 'function') {
          try { Promise.resolve(_onBeatCb()); } catch { /* ignore user callback errors */ }
        }
        _prevBeat = !!(s.finger && s.beat);
      },
      getHeartRate: function () { return readSample().bpm; },
      getSpO2: function () { return readSample().spo2; },
      setIRLedCurrent: function () {},
      setOnBeatDetectedCallback: function (cb) { _onBeatCb = cb; },

      // Raw MAX30100 API
      setMode: function () {},
      setLedsPulseWidth: function () {},
      setSamplingRate: function () {},
      setLedsCurrent: function () {},
      _getRaw: function () {
        var s = readSample();
        return { ir: s.ir, red: s.red };
      },
    };
  },

  runtime: function () {
    var _prevBeat = false;
    function findOximeter() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) {
        return c.type === 'max30102' || c.type === 'max30100';
      }) || null;
    }

    return {
      max3010xCheckForBeat: function (irValue) {
        var v = Number(irValue) || 0;
        var isPeak = v >= 64000;
        var detected = isPeak && !_prevBeat;
        _prevBeat = isPeak;
        return detected;
      },
      maximSpO2: function (irBuf) {
        var inst = findOximeter();
        if (!inst) {
          return { spo2: 0, validSpo2: 0, heartRate: 0, validHeartRate: 0 };
        }
        var finger = (inst.runtimeState?.finger ?? inst.props?.finger ?? 1) ? 1 : 0;
        if (!finger) {
          return { spo2: 0, validSpo2: 0, heartRate: 0, validHeartRate: 0 };
        }
        var spo2 = Math.round(Number(inst.runtimeState?.spo2 ?? inst.props?.spo2 ?? 98));
        var bpm = Math.round(Number(inst.runtimeState?.bpm ?? inst.props?.bpm ?? 75));
        // If caller passed a buffer where all IR values are < 50000, reflect no finger
        if (Array.isArray(irBuf) && irBuf.length > 0 && Math.max.apply(null, irBuf) < 5000) {
          return { spo2: 0, validSpo2: 0, heartRate: 0, validHeartRate: 0 };
        }
        return { spo2: spo2, validSpo2: 1, heartRate: bpm, validHeartRate: 1 };
      },
    };
  },
};
