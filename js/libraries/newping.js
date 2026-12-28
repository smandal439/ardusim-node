/**
 * NewPing Library Plugin for ArduSim
 *
 * Provides HC-SR04 ultrasonic distance sensor simulation connected to triggerPin & echoPin.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['NewPing'] = {
  classes: ['NewPing'],
  includes: ['<NewPing.h>'],

  transpile: [
    [/\bNewPing\s+(\w+)\s*\(([^)]+)\)/g, 'var $1 = _a.newPingNew($2)'],
    [/\b(\w+)\.ping_cm\s*\(\s*\)/g, function(match, varName) {
      if (varName === 'Serial' || varName === 'WiFi' || varName === 'Wire' || varName === 'SPI') return match;
      return '_a.newPingCm(' + varName + ')';
    }],
    [/\b(\w+)\.ping_in\s*\(\s*\)/g, function(match, varName) {
      if (varName === 'Serial' || varName === 'WiFi' || varName === 'Wire' || varName === 'SPI') return match;
      return '_a.newPingInch(' + varName + ')';
    }],
    [/\b(\w+)\.ping_median\s*\(/g, function(match, varName) {
      if (varName === 'Serial' || varName === 'WiFi' || varName === 'Wire' || varName === 'SPI') return match;
      return '_a.newPingMedian(' + varName + ', ';
    }],
    [/\b(\w+)\.ping\s*\(\s*\)/g, function(match, varName) {
      if (varName === 'Serial' || varName === 'WiFi' || varName === 'Wire' || varName === 'SPI') return match;
      return '_a.newPingPing(' + varName + ')';
    }],
  ],

  runtime: function(self) {
    function _findSensor(p) {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      var list = canvas.components.filter(function(c) { return c.type === 'hcsr04'; });
      if (list.length === 0) return null;
      if (typeof canvas._getConnectedPinNum === 'function') {
        for (var i = 0; i < list.length; i++) {
          var inst = list[i];
          var trigPn = canvas._getConnectedPinNum(inst.id, 'trig');
          var echoPn = canvas._getConnectedPinNum(inst.id, 'echo');
          if ((trigPn === null || Number(trigPn) === Number(p.triggerPin)) &&
              (echoPn === null || Number(echoPn) === Number(p.echoPin))) {
            return inst;
          }
        }
        return null;
      }
      return list[0];
    }

    function _isPowered(inst) {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.wires) || typeof canvas._tracePinNet !== 'function') return true;
      var hasVccWire = canvas.wires.some(function(w) {
        return (w.from && w.from.instId === inst.id && w.from.pinId === 'vcc') ||
               (w.to && w.to.instId === inst.id && w.to.pinId === 'vcc');
      });
      var hasGndWire = canvas.wires.some(function(w) {
        return (w.from && w.from.instId === inst.id && w.from.pinId === 'gnd') ||
               (w.to && w.to.instId === inst.id && w.to.pinId === 'gnd');
      });
      if (!hasVccWire && !hasGndWire) return true;
      var vccOk = !hasVccWire || canvas._tracePinNet(inst.id, 'vcc').sources.some(function(s) { return s.voltage >= 3.0; });
      var gndOk = !hasGndWire || canvas._tracePinNet(inst.id, 'gnd').grounds.length > 0;
      return vccOk && gndOk;
    }

    function _measureCm(obj) {
      var p = self._pings && obj && self._pings[obj._pingId];
      if (!p) return 0;
      // Pulse triggerPin HIGH then LOW as NewPing does on hardware
      if (self.pinStates) {
        var tKey = 'pin_' + p.triggerPin;
        self.pinStates[tKey] = 1;
        if (typeof self._emitPinChange === 'function') self._emitPinChange(tKey, 1);
        self.pinStates[tKey] = 0;
        if (typeof self._emitPinChange === 'function') self._emitPinChange(tKey, 0);
      }
      var sensor = _findSensor(p);
      if (!sensor || !_isPowered(sensor)) return 0;
      var raw = sensor.runtimeState && sensor.runtimeState.distance !== undefined
        ? sensor.runtimeState.distance
        : (sensor.props && sensor.props.distance);
      var dist = Number.isFinite(Number(raw)) ? Number(raw) : 20;
      if (dist <= 0 || dist > p.maxDist) return 0;
      return dist;
    }

    var rt = {
      newPingNew: function(triggerPin, echoPin, maxDistance) {
        var id = '_ping_' + triggerPin + '_' + echoPin;
        self._pings = self._pings || {};
        self._pings[id] = {
          triggerPin: Number(triggerPin) || 0,
          echoPin: Number(echoPin) || 0,
          maxDist: Number(maxDistance) || 500,
        };
        return { _pingId: id };
      },
      newPingCm: function(obj) {
        return Math.round(_measureCm(obj));
      },
      newPingInch: function(obj) {
        var cm = _measureCm(obj);
        return cm > 0 ? Math.round(cm / 2.54) : 0;
      },
      newPingMedian: function(obj, iter) {
        var n = Math.max(1, Number(iter) || 5);
        var results = [];
        for (var i = 0; i < n; i++) results.push(rt.newPingPing(obj));
        results.sort(function(a, b) { return a - b; });
        return results[Math.floor(results.length / 2)] || 0;
      },
      newPingPing: function(obj) {
        var cm = _measureCm(obj);
        return cm > 0 ? Math.round(cm * 58) : 0;
      },
    };
    return rt;
  },

  constants: {},
  constructor: function(args) {
    return { trig: args[0] || 0, echo: args[1] || 0, maxDistance: args[2] || 200 };
  },
};
