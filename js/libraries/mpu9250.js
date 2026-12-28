/**
 * MPU9250 9-DOF IMU & Magnetometer Compass Library Plugin (I2C 0x68 / 0x0C)
 * Also supports HMC5883L magnetometer reads from `mpu9250` placed on canvas.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['MPU9250'] = {
  priority: 40,
  classes: ['MPU9250', 'Adafruit_MPU9250', 'HMC5883L'],
  includes: ['<MPU9250.h>', '"MPU9250.h"', '<Adafruit_MPU9250.h>', '<HMC5883L.h>'],

  transpile: [
    [/#include\s*[<"](?:Adafruit_)?MPU9250\.h[>"]/g, ''],
    [/#include\s*[<"]HMC5883L\.h[>"]/g, ''],
  ],

  constants: {
    MPU9250_ADDRESS: 0x68,
    AK8963_ADDRESS: 0x0C,
    HMC5883L_ADDRESS: 0x1E,
  },

  constructor: function () {
    function findInst() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) { return c.type === 'mpu9250'; }) || null;
    }

    function getVal(field, fallback) {
      var inst = findInst();
      if (!inst) return fallback;
      var rs = inst.runtimeState || {};
      var pr = inst.props || {};
      var v = rs[field] !== undefined ? rs[field] : pr[field];
      return Number.isFinite(Number(v)) ? Number(v) : fallback;
    }

    return {
      __customBegin: true,
      begin: function () {
        var inst = findInst();
        var sim = window.ArduinoSim;
        if (sim && typeof sim._serialLog === 'function') {
          if (inst) sim._serialLog('[MPU9250] Initialized 9-DOF IMU + Magnetometer at I2C 0x68\n', 'system');
          else sim._serialLog('[MPU9250] Warning: No MPU-9250 component found!\n', 'error');
        }
        return inst ? 1 : -1;
      },
      readSensor: function () { return findInst() ? 1 : -1; },
      update: function () { return !!findInst(); },
      getAccelX_mss: function () { return getVal('accelX', 0); },
      getAccelY_mss: function () { return getVal('accelY', 0); },
      getAccelZ_mss: function () { return getVal('accelZ', 9.81); },
      getGyroX_rads: function () { return Number(((getVal('gyroX', 0) * Math.PI) / 180).toFixed(4)); },
      getGyroY_rads: function () { return Number(((getVal('gyroY', 0) * Math.PI) / 180).toFixed(4)); },
      getGyroZ_rads: function () { return Number(((getVal('gyroZ', 0) * Math.PI) / 180).toFixed(4)); },
      getMagX_uT: function () {
        var rad = (getVal('heading', 45) * Math.PI) / 180;
        return Number((45.0 * Math.cos(rad)).toFixed(2));
      },
      getMagY_uT: function () {
        var rad = (getVal('heading', 45) * Math.PI) / 180;
        return Number((45.0 * Math.sin(rad)).toFixed(2));
      },
      getMagZ_uT: function () { return -32.0; },
      getHeadingDeg: function () { return ((getVal('heading', 45) % 360) + 360) % 360; },
      getTemperature_C: function () { return getVal('temp', 25.0); },
    };
  },

  runtime: function () { return {}; },
};
