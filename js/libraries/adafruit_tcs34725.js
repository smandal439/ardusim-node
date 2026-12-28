/**
 * Adafruit_TCS34725 RGB Color Sensor Library Plugin for ArduSim
 * Supports I2C address 0x29 on placed `tcs34725` components.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['Adafruit_TCS34725'] = {
  priority: 40,
  classes: ['Adafruit_TCS34725'],
  includes: ['<Adafruit_TCS34725.h>', '"Adafruit_TCS34725.h"'],

  transpile: [
    [/#include\s*[<"]Adafruit_TCS34725\.h[>"]/g, ''],
    [/([\w.]+)\.getRawData\s*\(\s*&(\w+)\s*,\s*&(\w+)\s*,\s*&(\w+)\s*,\s*&(\w+)\s*\)\s*;/g, '{ const _tcsD = $1.getRawData(); $2 = _tcsD.r; $3 = _tcsD.g; $4 = _tcsD.b; $5 = _tcsD.c; }'],
    [/([\w.]+)\.getRGB\s*\(\s*&(\w+)\s*,\s*&(\w+)\s*,\s*&(\w+)\s*\)\s*;/g, '{ const _tcsRgb = $1._getRGBObj(); $2 = _tcsRgb.r; $3 = _tcsRgb.g; $4 = _tcsRgb.b; }'],
  ],

  constants: {
    TCS34725_ADDRESS: 0x29,
    TCS34725_INTEGRATIONTIME_2_4MS: 0xFF,
    TCS34725_INTEGRATIONTIME_24MS: 0xF6,
    TCS34725_INTEGRATIONTIME_50MS: 0xEB,
    TCS34725_INTEGRATIONTIME_101MS: 0xD5,
    TCS34725_INTEGRATIONTIME_154MS: 0xC0,
    TCS34725_INTEGRATIONTIME_614MS: 0x00,
    TCS34725_INTEGRATIONTIME_700MS: 0x00,
    TCS34725_GAIN_1X: 0x00,
    TCS34725_GAIN_4X: 0x01,
    TCS34725_GAIN_16X: 0x02,
    TCS34725_GAIN_60X: 0x03,
  },

  constructor: function () {
    function findInst() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) { return c.type === 'tcs34725'; }) || null;
    }

    return {
      __customBegin: true,
      begin: function (addr) {
        var inst = findInst();
        var sim = window.ArduinoSim;
        if (sim && typeof sim._serialLog === 'function') {
          if (inst) sim._serialLog('[TCS34725] Initialized RGB color sensor at I2C 0x' + (Number(addr) || 0x29).toString(16) + '\n', 'system');
          else sim._serialLog('[TCS34725] Warning: No TCS34725 component found!\n', 'error');
        }
        return !!inst;
      },
      setInterrupt: function (flag) {
        var inst = findInst();
        if (inst) {
          inst.runtimeState = inst.runtimeState || {};
          inst.runtimeState.ledOn = flag ? 0 : 1;
        }
      },
      getRawData: function (rRef, gRef, bRef, cRef) {
        var inst = findInst();
        var pr = inst?.props || {};
        var rs = inst?.runtimeState || {};
        var r = Math.max(0, Math.min(255, Math.round(Number(rs.red !== undefined ? rs.red : (pr.red ?? 210)))));
        var g = Math.max(0, Math.min(255, Math.round(Number(rs.green !== undefined ? rs.green : (pr.green ?? 90)))));
        var b = Math.max(0, Math.min(255, Math.round(Number(rs.blue !== undefined ? rs.blue : (pr.blue ?? 45)))));
        var cRaw = Number(rs.clear !== undefined ? rs.clear : (pr.clear ?? 520));
        var scale = 4;
        var outR = r * scale;
        var outG = g * scale;
        var outB = b * scale;
        var outC = Math.max(cRaw * scale, outR + outG + outB, 1);

        if (rRef && typeof rRef === 'object' && 'value' in rRef) rRef.value = outR;
        if (gRef && typeof gRef === 'object' && 'value' in gRef) gRef.value = outG;
        if (bRef && typeof bRef === 'object' && 'value' in bRef) bRef.value = outB;
        if (cRef && typeof cRef === 'object' && 'value' in cRef) cRef.value = outC;
        return { r: outR, g: outG, b: outB, c: outC };
      },
      _getRGBObj: function () {
        var inst = findInst();
        var pr = inst?.props || {};
        var rs = inst?.runtimeState || {};
        return {
          r: Number(rs.red !== undefined ? rs.red : (pr.red ?? 210)),
          g: Number(rs.green !== undefined ? rs.green : (pr.green ?? 90)),
          b: Number(rs.blue !== undefined ? rs.blue : (pr.blue ?? 45)),
        };
      },
      getRGB: function (rRef, gRef, bRef) {
        var inst = findInst();
        var pr = inst?.props || {};
        var rs = inst?.runtimeState || {};
        var r = Number(rs.red !== undefined ? rs.red : (pr.red ?? 210));
        var g = Number(rs.green !== undefined ? rs.green : (pr.green ?? 90));
        var b = Number(rs.blue !== undefined ? rs.blue : (pr.blue ?? 45));
        if (rRef && typeof rRef === 'object' && 'value' in rRef) rRef.value = r;
        if (gRef && typeof gRef === 'object' && 'value' in gRef) gRef.value = g;
        if (bRef && typeof bRef === 'object' && 'value' in bRef) bRef.value = b;
      },
      calculateColorTemperature: function (r, g, b) {
        var X = (-0.14282 * r) + (1.54924 * g) + (-0.95641 * b);
        var Y = (-0.32466 * r) + (1.57837 * g) + (-0.73191 * b);
        var Z = (-0.68202 * r) + (0.77073 * g) + (0.56332 * b);
        var sum = X + Y + Z;
        if (!sum) return 0;
        var xc = X / sum;
        var yc = Y / sum;
        var n = (xc - 0.3320) / (0.1858 - yc);
        return Math.max(1000, Math.round(449 * n * n * n + 3525 * n * n + 6823.3 * n + 5520.33));
      },
      calculateColorTemperature_dn40: function (r, g, b) {
        return this.calculateColorTemperature(r, g, b);
      },
      calculateLux: function (r, g, b) {
        return Math.max(0, Math.round((-0.32466 * r) + (1.57837 * g) + (-0.73191 * b)));
      },
    };
  },

  runtime: function () {
    return {};
  },
};
