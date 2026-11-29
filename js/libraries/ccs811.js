/**
 * CCS811 CO2 & TVOC Digital Gas Sensor Library Plugin for ArduSim
 *
 * Supports Adafruit_CCS811 and CCS811 Arduino libraries (I2C @ 0x5A).
 * Reads live eCO2 (ppm) and TVOC (ppb) from placed `ccs811` components.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['Adafruit_CCS811'] = {
  priority: 40,
  classes: ['Adafruit_CCS811', 'CCS811'],
  includes: ['<Adafruit_CCS811.h>', '"Adafruit_CCS811.h"', '<CCS811.h>', '"CCS811.h"'],

  transpile: [
    [/#include\s*[<"](?:Adafruit_CCS811|CCS811)\.h[>"]/g, ''],
  ],

  constants: {
    CCS811_ADDRESS: 0x5A,
    CCS811_DRIVE_MODE_IDLE: 0x00,
    CCS811_DRIVE_MODE_1SEC: 0x01,
    CCS811_DRIVE_MODE_10SEC: 0x02,
    CCS811_DRIVE_MODE_60SEC: 0x03,
    CCS811_DRIVE_MODE_250MS: 0x04,
  },

  constructor: function () {
    function findInst() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) { return c.type === 'ccs811'; }) || null;
    }

    var _eco2 = 450;
    var _tvoc = 15;
    var _initialized = false;

    return {
      __customBegin: true,
      __ccs811: true,
      begin: function (addr) {
        var inst = findInst();
        _initialized = !!inst;
        var sim = window.ArduinoSim;
        if (sim && typeof sim._serialLog === 'function') {
          if (inst) sim._serialLog('[CCS811] Initialized at I2C 0x' + (Number(addr) || 0x5A).toString(16) + '\n', 'system');
          else sim._serialLog('[CCS811] Warning: No CCS811 component placed on canvas!\n', 'error');
        }
        return _initialized;
      },
      available: function () {
        return !!findInst();
      },
      readData: function () {
        var inst = findInst();
        if (!inst) return true; // non-zero = error in Adafruit_CCS811::readData()
        var rs = inst.runtimeState || {};
        var pr = inst.props || {};
        _eco2 = Math.round(Number(rs.eco2 !== undefined ? rs.eco2 : (pr.eco2 ?? 450)));
        _tvoc = Math.round(Number(rs.tvoc !== undefined ? rs.tvoc : (pr.tvoc ?? 15)));
        return false; // 0 (false) = success in Adafruit_CCS811::readData()
      },
      geteCO2: function () { return _eco2; },
      getTVOC: function () { return _tvoc; },
      setDriveMode: function () {},
      setEnvironmentalData: function () {},
      calculateTemperature: function () { return 25.0; },
      checkError: function () { return !findInst(); },
      SWReset: function () {},
    };
  },

  runtime: function () {
    return {};
  },
};
