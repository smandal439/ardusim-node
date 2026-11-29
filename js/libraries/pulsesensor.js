/**
 * PulseSensorPlayground Heartbeat Sensor Library Plugin for ArduSim
 *
 * Supports PulseSensorPlayground sketches alongside direct analogRead() sketches.
 * Reads live BPM and PPG waveform from placed `pulse_sensor` components.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['PulseSensorPlayground'] = {
  priority: 40,
  classes: ['PulseSensorPlayground'],
  includes: ['<PulseSensorPlayground.h>', '"PulseSensorPlayground.h"'],

  transpile: [
    [/#include\s*[<"]PulseSensorPlayground\.h[>"]/g, ''],
  ],

  constants: {
    USE_ARDUINO_INTERRUPTS: 1,
  },

  constructor: function () {
    function findInst() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) { return c.type === 'pulse_sensor'; }) || null;
    }

    var _blinkPin = -1;
    var _threshold = 550;
    var _lastBeat = false;

    function getSample() {
      var inst = findInst();
      if (!inst) return { signal: 512, beat: false, bpm: 0, finger: 0 };
      var sim = window.ArduinoSim;
      var t = sim ? (sim.simTime || 0) : 0;
      if (window.ArduSimSensors && typeof window.ArduSimSensors.computePulseSignal === 'function') {
        return window.ArduSimSensors.computePulseSignal(inst, t);
      }
      var bpm = Number(inst.runtimeState?.bpm ?? inst.props?.bpm ?? 72);
      return { signal: 512, beat: false, bpm: bpm, finger: 1 };
    }

    function syncBlinkPin(active) {
      if (_blinkPin < 0) return;
      var sim = window.ArduinoSim;
      if (sim && sim.pinStates) {
        var key = 'pin_' + _blinkPin;
        var val = active ? 1 : 0;
        if (sim.pinStates[key] !== val) {
          sim.pinStates[key] = val;
          if (typeof sim._emitPinChange === 'function') sim._emitPinChange(key, val);
        }
      }
    }

    return {
      __customBegin: true,
      __pulseSensor: true,
      analogInput: function () {},
      blinkOnPulse: function (pin) { _blinkPin = Number(pin); },
      fadeOnPulse: function () {},
      setThreshold: function (th) { _threshold = Number(th) || 550; },
      begin: function () { return !!findInst(); },
      getLatestSample: function () {
        var s = getSample();
        syncBlinkPin(s.signal >= _threshold);
        return s.signal;
      },
      getBeatsPerMinute: function () {
        var s = getSample();
        return s.finger ? Math.round(s.bpm) : 0;
      },
      getInterBeatIntervalMs: function () {
        var s = getSample();
        return (s.finger && s.bpm > 0) ? Math.round(60000 / s.bpm) : 0;
      },
      sawStartOfBeat: function () {
        var s = getSample();
        var inside = s.signal >= _threshold;
        syncBlinkPin(inside);
        var rising = inside && !_lastBeat;
        _lastBeat = inside;
        return rising;
      },
      sawNewSample: function () { return !!findInst(); },
      isInsideBeat: function () {
        var s = getSample();
        return s.signal >= _threshold;
      },
    };
  },

  runtime: function () {
    return {};
  },
};
