// js/libraries/ina219.js — INA219 Current/Power Monitor plugin
//
// Supports: Adafruit_INA219 bidirectional current/power sensor (I2C addr 0x40..0x45)
// Usage:
//   Adafruit_INA219 ina219;         // default 0x40
//   Adafruit_INA219 ina219(0x41);   // custom A0/A1 address
//   ina219.begin();
//   ina219.setCalibration_32V_2A(); // or 32V_1A / 16V_400mA
//   float busVoltage = ina219.getBusVoltage_V();
//   float shuntVoltage = ina219.getShuntVoltage_mV();
//   float current = ina219.getCurrent_mA();
//   float power = ina219.getPower_mW();
window.ArduinoLibs = window.ArduinoLibs || {};

(function () {
  var CAL_PROFILES = {
    '32V_2A':    { maxV: 32, maxShuntMv: 320, calVal: 4096 },
    '32V_1A':    { maxV: 32, maxShuntMv: 320, calVal: 10240 },
    '16V_400mA': { maxV: 16, maxShuntMv: 40,  calVal: 8192 },
  };

  function parseAddr(raw) {
    if (typeof raw === 'string') {
      var s = raw.trim();
      var p = (s.indexOf('0x') === 0 || s.indexOf('0X') === 0) ? parseInt(s, 16) : Number(s);
      if (isFinite(p)) return p;
    }
    var n = Number(raw);
    return isFinite(n) ? n : 0x40;
  }

  function findInstByAddr(addr) {
    var canvas = window.CircuitCanvas;
    if (!canvas || !Array.isArray(canvas.components)) return null;
    var target = parseAddr(addr !== undefined ? addr : 0x40);
    var inas = canvas.components.filter(function (c) { return c.type === 'ina219'; });
    if (inas.length === 0) return null;
    var exact = inas.find(function (c) {
      var ca = c.runtimeState && c.runtimeState.address !== undefined
        ? c.runtimeState.address
        : (c.props && c.props.address !== undefined ? c.props.address : 0x40);
      return parseAddr(ca) === target;
    });
    return exact || null;
  }

  function readLiveMetrics(obj, inst) {
    var calName = (obj && obj.calibration) ||
      (inst && inst.runtimeState && inst.runtimeState.calibration) ||
      (inst && inst.props && inst.props.calibration) || '32V_2A';
    var profile = CAL_PROFILES[calName] || CAL_PROFILES['32V_2A'];

    if (!inst) {
      var defV = 5.0;
      var defI = (obj && obj.powerSaveMode) ? 0 : 100;
      var defR = 0.1;
      var defShunt = defI * defR;
      return {
        busV: defV,
        shuntMv: defShunt,
        currentMa: defI,
        powerMw: defV * Math.abs(defI),
        overflow: (defV > profile.maxV) || (Math.abs(defShunt) > profile.maxShuntMv),
        powered: true,
        energyMwh: 0,
        chargeMah: 0,
      };
    }

    var rs = inst.runtimeState || {};
    var pr = inst.props || {};
    var powered = rs.powered !== false;
    var powerSave = Boolean((obj && obj.powerSaveMode) || rs.powerSave);
    var rShunt = Math.max(0.001, Number(rs.shuntResistance !== undefined ? rs.shuntResistance : (pr.shuntResistance !== undefined ? pr.shuntResistance : 0.1)) || 0.1);
    var busV = Math.max(0, Number(rs.voltage !== undefined ? rs.voltage : (pr.voltage !== undefined ? pr.voltage : 5.0)));
    var rawCurrent = Number(rs.current !== undefined ? rs.current : (pr.current !== undefined ? pr.current : 100));
    var currentMa = (!powered || powerSave) ? 0 : rawCurrent;
    var shuntMv = rs.shuntVoltage !== undefined && !powerSave && powered
      ? Number(rs.shuntVoltage)
      : (currentMa * rShunt);
    var powerMw = (!powered || powerSave) ? 0 : (busV * Math.abs(currentMa));
    var overflow = powered && ((busV > profile.maxV + 1e-6) || (Math.abs(rawCurrent * rShunt) > profile.maxShuntMv + 1e-6));

    return {
      busV: powered ? busV : 0,
      shuntMv: shuntMv,
      currentMa: currentMa,
      powerMw: powerMw,
      overflow: overflow,
      powered: powered,
      energyMwh: Number(rs.energy_mWh || 0),
      chargeMah: Number(rs.charge_mAh || 0),
    };
  }

  var _nonInaGuard = /^(Serial|Wire|Wire1|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial1|Serial2|oled|display|lcd|tft|mpu|dht|bme|bmp|rtc)$/i;

  window.ArduinoLibs['Adafruit_INA219'] = {
    priority: 60,
    classes: ['Adafruit_INA219'],
    includes: ['<Adafruit_INA219.h>'],

    transpile: [
      // ina219.begin() or ina219.begin(&Wire)
      [/(\w+)\.begin\s*\(\s*(?:&?\s*Wire\d?)?\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219Begin(' + v + ')';
      }],
      // ina219.getBusVoltage_V()
      [/(\w+)\.getBusVoltage_V\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219GetBusVoltage(' + v + ')';
      }],
      // ina219.getShuntVoltage_mV()
      [/(\w+)\.getShuntVoltage_mV\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219GetShuntVoltage(' + v + ')';
      }],
      // ina219.getCurrent_mA()
      [/(\w+)\.getCurrent_mA\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219GetCurrent(' + v + ')';
      }],
      // ina219.getPower_mW()
      [/(\w+)\.getPower_mW\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219GetPower(' + v + ')';
      }],
      // ina219.setCalibration_32V_2A()
      [/(\w+)\.setCalibration_32V_2A\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219SetCalibration32V2A(' + v + ')';
      }],
      // ina219.setCalibration_32V_1A()
      [/(\w+)\.setCalibration_32V_1A\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219SetCalibration32V1A(' + v + ')';
      }],
      // ina219.setCalibration_16V_400mA()
      [/(\w+)\.setCalibration_16V_400mA\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219SetCalibration16V400mA(' + v + ')';
      }],
      // ina219.powerSave(on)
      [/(\w+)\.powerSave\s*\(([^)]*)\)/g, function (m, v, a) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219PowerSave(' + v + ', ' + (a.trim() || 'true') + ')';
      }],
      // ina219.success()
      [/(\w+)\.success\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219Success(' + v + ')';
      }],
      // ina219.getOverflow()
      [/(\w+)\.getOverflow\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219GetOverflow(' + v + ')';
      }],
      // ina219.getEnergy_mWh()
      [/(\w+)\.getEnergy_mWh\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219GetEnergy(' + v + ')';
      }],
      // ina219.getCharge_mAh()
      [/(\w+)\.getCharge_mAh\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219GetCharge(' + v + ')';
      }],
      // ina219.resetCounters()
      [/(\w+)\.resetCounters\s*\(\s*\)/g, function (m, v) {
        if (_nonInaGuard.test(v)) return m;
        return '_a.ina219ResetCounters(' + v + ')';
      }],
    ],

    constants: {
      INA219_I2CADDR_DEFAULT: 0x40,
      INA219_READ: 0x01,
      INA219_REG_CONFIG: 0x00,
      INA219_REG_SHUNTVOLTAGE: 0x01,
      INA219_REG_BUSVOLTAGE: 0x02,
      INA219_REG_POWER: 0x03,
      INA219_REG_CURRENT: 0x04,
      INA219_REG_CALIBRATION: 0x05,
      INA219_CONFIG_RESET: 0x8000,
      INA219_CONFIG_BVOLTRANGE_MASK: 0x2000,
      INA219_CONFIG_BVOLTRANGE_16V: 0x0000,
      INA219_CONFIG_BVOLTRANGE_32V: 0x2000,
      INA219_CONFIG_GAIN_MASK: 0x1800,
      INA219_CONFIG_GAIN_1_40MV: 0x0000,
      INA219_CONFIG_GAIN_2_80MV: 0x0800,
      INA219_CONFIG_GAIN_4_160MV: 0x1000,
      INA219_CONFIG_GAIN_8_320MV: 0x1800,
      INA219_CONFIG_BADCRES_MASK: 0x0780,
      INA219_CONFIG_BADCRES_9BIT: 0x0000,
      INA219_CONFIG_BADCRES_10BIT: 0x0080,
      INA219_CONFIG_BADCRES_11BIT: 0x0100,
      INA219_CONFIG_BADCRES_12BIT: 0x0180,
      INA219_CONFIG_BADCRES_12BIT_1S: 0x0180,
      INA219_CONFIG_BADCRES_12BIT_2S: 0x0190,
      INA219_CONFIG_BADCRES_12BIT_4S: 0x01A0,
      INA219_CONFIG_BADCRES_12BIT_8S: 0x01B0,
      INA219_CONFIG_BADCRES_12BIT_16S: 0x01C0,
      INA219_CONFIG_BADCRES_12BIT_32S: 0x01D0,
      INA219_CONFIG_BADCRES_12BIT_64S: 0x01E0,
      INA219_CONFIG_BADCRES_12BIT_128S: 0x01F0,
      INA219_CONFIG_SADCRES_MASK: 0x0078,
      INA219_CONFIG_SADCRES_9BIT_1S_84US: 0x0000,
      INA219_CONFIG_SADCRES_10BIT_1S_148US: 0x0008,
      INA219_CONFIG_SADCRES_11BIT_1S_276US: 0x0010,
      INA219_CONFIG_SADCRES_12BIT_1S_532US: 0x0018,
      INA219_CONFIG_SADCRES_12BIT: 0x0018,
      INA219_CONFIG_MODE_MASK: 0x0007,
      INA219_CONFIG_MODE_POWERDOWN: 0x0000,
      INA219_CONFIG_MODE_SVOLT_TRIGGERED: 0x0001,
      INA219_CONFIG_MODE_BVOLT_TRIGGERED: 0x0002,
      INA219_CONFIG_MODE_SANDBVOLT_TRIGGERED: 0x0003,
      INA219_CONFIG_MODE_ADCOFF: 0x0004,
      INA219_CONFIG_MODE_SVOLT_CONTINUOUS: 0x0005,
      INA219_CONFIG_MODE_BVOLT_CONTINUOUS: 0x0006,
      INA219_CONFIG_MODE_SANDBVOLT_CONTINUOUS: 0x0007,
      INA219_CONFIG_MODE_CONT_SHUNT_BUS: 0x0007,
    },

    constructor: function (addr) {
      var instance = {
        __ina219: true,
        addr: parseAddr(addr !== undefined ? addr : 0x40),
        calibration: '32V_2A',
        powerSaveMode: false,
        initialized: false,
        lastOverflow: false,
        begin: function () {
          var inst = findInstByAddr(instance.addr);
          instance.initialized = true;
          return true;
        },
        getBusVoltage_V: function () {
          return readLiveMetrics(instance, findInstByAddr(instance.addr)).busV;
        },
        getShuntVoltage_mV: function () {
          return readLiveMetrics(instance, findInstByAddr(instance.addr)).shuntMv;
        },
        getCurrent_mA: function () {
          return readLiveMetrics(instance, findInstByAddr(instance.addr)).currentMa;
        },
        getPower_mW: function () {
          return readLiveMetrics(instance, findInstByAddr(instance.addr)).powerMw;
        },
        setCalibration_32V_2A: function () { instance.calibration = '32V_2A'; },
        setCalibration_32V_1A: function () { instance.calibration = '32V_1A'; },
        setCalibration_16V_400mA: function () { instance.calibration = '16V_400mA'; },
        powerSave: function (on) { instance.powerSaveMode = Boolean(on); },
        getOverflow: function () {
          var m = readLiveMetrics(instance, findInstByAddr(instance.addr));
          instance.lastOverflow = m.overflow;
          return m.overflow;
        },
        success: function () {
          var m = readLiveMetrics(instance, findInstByAddr(instance.addr));
          instance.lastOverflow = m.overflow;
          return m.powered && !m.overflow;
        },
        getEnergy_mWh: function () {
          return readLiveMetrics(instance, findInstByAddr(instance.addr)).energyMwh;
        },
        getCharge_mAh: function () {
          return readLiveMetrics(instance, findInstByAddr(instance.addr)).chargeMah;
        },
        resetCounters: function () {
          var inst = findInstByAddr(instance.addr);
          if (inst && inst.runtimeState) {
            inst.runtimeState.energy_mWh = 0;
            inst.runtimeState.charge_mAh = 0;
          }
        },
      };
      return instance;
    },

    runtime: function (self) {
      function setCal(obj, calName) {
        if (obj && obj.__ina219) obj.calibration = calName;
        var addr = (obj && obj.addr !== undefined) ? obj.addr : 0x40;
        var inst = findInstByAddr(addr);
        if (inst) {
          inst.props = inst.props || {};
          inst.props.calibration = calName;
          inst.runtimeState = inst.runtimeState || {};
          inst.runtimeState.calibration = calName;
          delete inst.runtimeState._i2cCalWritten;
          var prof = CAL_PROFILES[calName];
          if (prof) inst.runtimeState.calValue = prof.calVal;
        }
      }

      return {
        ina219Begin: function (obj) {
          if (obj && !obj.__ina219 && typeof obj.begin === 'function') {
            return obj.begin();
          }
          var addr = (obj && obj.addr !== undefined) ? parseAddr(obj.addr) : 0x40;
          if (obj) obj.initialized = true;
          var canvas = window.CircuitCanvas;
          var hasCanvasComps = canvas && Array.isArray(canvas.components) && canvas.components.length > 0;
          var inst = findInstByAddr(addr);
          if (hasCanvasComps && !inst) {
            self._serialLog('[INA219] Warning: No INA219 at 0x' + addr.toString(16).toUpperCase() + ' found on canvas\n', 'error');
            return false;
          }
          if (inst) {
            inst.runtimeState = inst.runtimeState || {};
            inst.runtimeState.powerSave = false;
          }
          self._serialLog('[INA219] Initialized at I2C address 0x' + addr.toString(16).toUpperCase() + '\n', 'system');
          return true;
        },
        ina219GetBusVoltage: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          var m = readLiveMetrics(obj, inst);
          if (obj) obj.lastOverflow = m.overflow;
          return m.busV;
        },
        ina219GetShuntVoltage: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          var m = readLiveMetrics(obj, inst);
          if (obj) obj.lastOverflow = m.overflow;
          return m.shuntMv;
        },
        ina219GetCurrent: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          var m = readLiveMetrics(obj, inst);
          if (obj) obj.lastOverflow = m.overflow;
          return m.currentMa;
        },
        ina219GetPower: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          var m = readLiveMetrics(obj, inst);
          if (obj) obj.lastOverflow = m.overflow;
          return m.powerMw;
        },
        ina219SetCalibration32V2A: function (obj) { setCal(obj, '32V_2A'); },
        ina219SetCalibration32V1A: function (obj) { setCal(obj, '32V_1A'); },
        ina219SetCalibration16V400mA: function (obj) { setCal(obj, '16V_400mA'); },
        ina219PowerSave: function (obj, on) {
          var flag = Boolean(on);
          if (obj && obj.__ina219) obj.powerSaveMode = flag;
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          if (inst) {
            inst.runtimeState = inst.runtimeState || {};
            inst.runtimeState.powerSave = flag;
          }
        },
        ina219GetOverflow: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          var m = readLiveMetrics(obj, inst);
          if (obj) obj.lastOverflow = m.overflow;
          return m.overflow;
        },
        ina219Success: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          var m = readLiveMetrics(obj, inst);
          if (obj) obj.lastOverflow = m.overflow;
          return m.powered && !m.overflow;
        },
        ina219GetEnergy: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          return readLiveMetrics(obj, inst).energyMwh;
        },
        ina219GetCharge: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          return readLiveMetrics(obj, inst).chargeMah;
        },
        ina219ResetCounters: function (obj) {
          var inst = findInstByAddr(obj && obj.addr !== undefined ? obj.addr : 0x40);
          if (inst && inst.runtimeState) {
            inst.runtimeState.energy_mWh = 0;
            inst.runtimeState.charge_mAh = 0;
          }
        },
      };
    },
  };
})();
