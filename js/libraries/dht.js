window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['DHT'] = {
  classes: ['DHT'],
  includes: ['<DHT.h>'],
  transpile: [],
  constants: {
    DHT11: 11,
    DHT22: 22,
    DHT21: 21,
    AM2301: 22,
    AM2302: 22,
    DHT12: 12
  },
  constructor: function (pin, type) {
    var pinNum = Number(pin) || 2;
    var sensorType = Number(type) || 11;
    function findInst() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      // 1. Prefer sensor wired directly to the configured pin
      if (typeof canvas._getConnectedPinNum === 'function') {
        var byPin = canvas.components.find(function (c) {
          return (c.type === 'dht11' || c.type === 'dht22') && canvas._getConnectedPinNum(c.id, 'data') === pinNum;
        });
        if (byPin) return byPin;
      }
      // 2. Match explicit DHT22/AM2302 vs DHT11 model type
      if (sensorType === 22 || sensorType === 21) {
        return canvas.components.find(function (c) { return c.type === 'dht22'; })
          || canvas.components.find(function (c) { return c.type === 'dht11'; })
          || null;
      }
      return canvas.components.find(function (c) { return c.type === 'dht11'; })
        || canvas.components.find(function (c) { return c.type === 'dht22'; })
        || null;
    }
    return {
      __dht: true,
      _pin: pinNum,
      _type: sensorType,
      begin() { },
      readTemperature(scale) {
        var inst = findInst();
        if (!inst) return NaN;
        var t = (inst.runtimeState && inst.runtimeState.temperature !== undefined)
          ? Number(inst.runtimeState.temperature)
          : Number(inst.props && inst.props.temperature !== undefined ? inst.props.temperature : 25);
        if (scale === 'F' || scale === 1) t = t * 9.0 / 5.0 + 32;
        return inst.type === 'dht22' || sensorType === 22 ? Math.round(t * 10) / 10 : Math.round(t);
      },
      readHumidity() {
        var inst = findInst();
        if (!inst) return NaN;
        var h = (inst.runtimeState && inst.runtimeState.humidity !== undefined)
          ? Number(inst.runtimeState.humidity)
          : Number(inst.props && inst.props.humidity !== undefined ? inst.props.humidity : 60);
        return inst.type === 'dht22' || sensorType === 22 ? Math.round(h * 10) / 10 : Math.round(h);
      },
      convertCtoF(c) { return c * 9.0 / 5.0 + 32; },
      convertFtoC(f) { return (f - 32) * 5.0 / 9.0; },
      computeHeatIndex(t, h, si) { return si ? t : (t - 0.55 * (1 - h / 100) * (t - 14.5)); },
    };
  },
  runtime: function (self) {
    return {};
  },
};
