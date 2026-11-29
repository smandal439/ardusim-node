/**
 * Wire (I2C) Library Plugin for ArduSim
 *
 * Provides I2C simulation with MPU6050 (0x68) and DS3231 (0x68) register emulation.
 * Supports: begin, requestFrom, beginTransmission, endTransmission, write, read, available.
 *
 * Usage in Arduino code:
 *   #include <Wire.h>
 *   Wire.begin();
 *   Wire.beginTransmission(0x68);
 *   Wire.write(0x00);
 *   Wire.endTransmission();
 *   Wire.requestFrom(0x68, 2);
 *   while (Wire.available()) {
 *     byte b = Wire.read();
 *   }
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['Wire'] = {
  classes: [],
  includes: ['<Wire.h>'],
  transpile: [
    [/\bWire\.begin\s*\(/g, '_a.wireBegin('],
    [/\bWire\.setClock\s*\(/g, '_a.wireSetClock('],
    [/\bWire\.end\s*\(/g, '_a.wireEnd('],
    [/\bWire\.requestFrom\s*\(/g, '_a.wireRequestFrom('],
    [/\bWire\.beginTransmission\s*\(/g, '_a.wireBeginTransmission('],
    [/\bWire\.endTransmission\s*\(/g, '_a.wireEndTransmission('],
    [/\bWire\.write\s*\(/g, '_a.wireWrite('],
    [/\bWire\.read\s*\(/g, '_a.wireRead('],
    [/\bWire\.available\s*\(/g, '_a.wireAvailable('],
    [/\bWire1\.begin\s*\(/g, '_a.wire1Begin('],
    [/\bWire1\.setClock\s*\(/g, '_a.wireSetClock('],
    [/\bWire1\.end\s*\(/g, '_a.wireEnd('],
    [/\bWire1\.requestFrom\s*\(/g, '_a.wireRequestFrom('],
    [/\bWire1\.beginTransmission\s*\(/g, '_a.wireBeginTransmission('],
    [/\bWire1\.endTransmission\s*\(/g, '_a.wireEndTransmission('],
    [/\bWire1\.write\s*\(/g, '_a.wireWrite('],
    [/\bWire1\.read\s*\(/g, '_a.wireRead('],
    [/\bWire1\.available\s*\(/g, '_a.wireAvailable('],
  ],

  runtime: function(self) {
    /* ── I2C bus pin helpers ── */
    function _i2cPins() {
      if (self._wireCustomPins) return self._wireCustomPins;
      if (self.board === 'esp32_devkit_v1') return { sda: 21, scl: 22 };
      if (self.board === 'esp32_s3') return { sda: 8, scl: 9 };
      if (self.board === 'esp32_c3') return { sda: 8, scl: 9 };
      if (self.board === 'stm32f746_disco') return { sda: 18, scl: 19 };
      return { sda: 18, scl: 19 }; /* Arduino Uno / Nano: A4=18, A5=19 */
    }
    function _setSda(v) {
      const k = 'pin_' + _i2cPins().sda;
      if (self.pinStates[k] !== v) { self.pinStates[k] = v; self._emitPinChange(k, v); }
    }
    function _setScl(v) {
      const k = 'pin_' + _i2cPins().scl;
      if (self.pinStates[k] !== v) { self.pinStates[k] = v; self._emitPinChange(k, v); }
    }
    function _i2cStart() { _setScl(1); _setSda(1); _setSda(0); _setScl(0); }
    function _i2cStop()  { _setScl(0); _setSda(0); _setScl(1); _setSda(1); }
    function _i2cByte(b) {
      for (var i = 7; i >= 0; i--) { _setScl(0); _setSda((b >> i) & 1); _setScl(1); }
      _setScl(0); _setSda(1); _setScl(1); _setScl(0);
    }

    return {
      wireBegin: function(sda, scl, freq) {
        if (sda !== undefined && scl !== undefined && Number(sda) >= 0 && Number(scl) >= 0) {
          self._wireCustomPins = { sda: Number(sda), scl: Number(scl) };
        } else {
          self._wireCustomPins = null;
        }
        if (freq !== undefined && Number(freq) > 0) {
          self._wireClockHz = Number(freq);
        }
        var pins = _i2cPins();
        self._serialLog('[Wire] I2C begin (SDA=' + pins.sda + ', SCL=' + pins.scl + ')\n', 'system');
        _setSda(1); _setScl(1);
        return true;
      },
      wire1Begin: function(sda, scl, freq) {
        var s = (sda !== undefined && Number(sda) >= 0) ? Number(sda) : 25;
        var c = (scl !== undefined && Number(scl) >= 0) ? Number(scl) : 26;
        self._wireCustomPins = { sda: s, scl: c };
        if (freq !== undefined && Number(freq) > 0) self._wireClockHz = Number(freq);
        self._serialLog('[Wire1] I2C begin (SDA=' + s + ', SCL=' + c + ')\n', 'system');
        _setSda(1); _setScl(1);
        return true;
      },
      wireSetClock: function(freq) {
        if (Number(freq) > 0) self._wireClockHz = Number(freq);
        return true;
      },
      wireEnd: function() {
        self._wireCustomPins = null;
        return true;
      },
      wireBeginTransmission: function(addr) {
        self._wireTxAddr = Number(addr) || 0;
        self._wireTxBuf = [];
        _i2cStart();
        _i2cByte((self._wireTxAddr << 1) | 0);
      },
      wireWrite: function(val) {
        const b = Number(val) & 0xFF;
        if (self._wireTxAddr === 0x68 || self._wireTxAddr === 0x5A || self._wireTxAddr === 0x57) {
          self._wireRegPtr = b;
        }
        if (self._wireTxBuf) self._wireTxBuf.push(b);
        _i2cByte(b);
        return 1;
      },
      wireEndTransmission: function() {
        const addr = self._wireTxAddr;
        const buf = self._wireTxBuf || [];
        if ((addr === 0x60 || addr === 0x61) && buf.length >= 2) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const dac = comps.find(c => c.type === 'ic_mcp4725' && ((c.runtimeState?.address ?? 0x60) === addr))
            || comps.find(c => c.type === 'ic_mcp4725');
          if (dac) {
            let val12 = 0;
            if (buf.length >= 3 && ((buf[0] & 0xE0) === 0x40 || (buf[0] & 0xE0) === 0x60)) {
              val12 = ((buf[1] & 0xFF) << 4) | ((buf[2] >> 4) & 0x0F);
            } else {
              val12 = ((buf[0] & 0x0F) << 8) | (buf[1] & 0xFF);
            }
            dac.runtimeState = dac.runtimeState || {};
            dac.runtimeState._i2cWritten = val12;
            if (dac.props) dac.props.dacValue = val12;
            const { getComponentClass } = window.ArduinoComponents || {};
            if (!dac._componentInstance || dac._componentInstance.type !== dac.type) {
              const Cls = getComponentClass && getComponentClass('ic_mcp4725');
              if (Cls) dac._componentInstance = new Cls(dac);
            }
            if (dac._componentInstance && typeof dac._componentInstance.update === 'function') {
              dac._componentInstance.canvas = canvas;
              dac._componentInstance.update(canvas);
            }
          }
        }
        _i2cStop();
        self._wireTxAddr = null;
        self._wireTxBuf = null;
        _setSda(1); _setScl(1);
        return 0;
      },
      wireRequestFrom: function(addr, qty) {
        qty = Number(qty) || 0;
        const addrNum = Number(addr) || 0;
        _i2cStart();
        _i2cByte((addrNum << 1) | 1);
        if (addrNum === 0x68) {
          const canvas = window.CircuitCanvas;
          const components = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const hasMpu   = components.some(c => c.type === 'mpu6050');
          const hasDs3231 = components.some(c => c.type === 'ds3231');
          if (hasMpu && !hasDs3231) {
            self._wireRxQueue = self._mpuReadRegs(self._wireRegPtr ?? 0x3B, qty);
          } else if (hasDs3231 && !hasMpu) {
            self._wireRxQueue = self._ds3231ReadRegs(self._wireRegPtr ?? 0x00, qty);
          } else if (hasMpu && hasDs3231) {
            if (self._wireRegPtr >= 0x00 && self._wireRegPtr <= 0x13) {
              self._wireRxQueue = self._ds3231ReadRegs(self._wireRegPtr, qty);
            } else {
              self._wireRxQueue = self._mpuReadRegs(self._wireRegPtr ?? 0x3B, qty);
            }
          } else {
            self._wireRxQueue = [];
          }
        } else if (addrNum === 0x5A) {
          const canvas = window.CircuitCanvas;
          const ccs = canvas && Array.isArray(canvas.components) ? canvas.components.find(c => c.type === 'ccs811') : null;
          if (ccs && self._wireRegPtr === 0x02) {
            const eco2 = Math.round(Number(ccs.runtimeState?.eco2 ?? ccs.props?.eco2 ?? 450));
            const tvoc = Math.round(Number(ccs.runtimeState?.tvoc ?? ccs.props?.tvoc ?? 15));
            self._wireRxQueue = [(eco2 >> 8) & 0xFF, eco2 & 0xFF, (tvoc >> 8) & 0xFF, tvoc & 0xFF, 0x90, 0x00].slice(0, qty);
          } else if (ccs && self._wireRegPtr === 0x20) {
            self._wireRxQueue = [0x81]; // CCS811 HW_ID
          } else {
            self._wireRxQueue = [];
          }
        } else if (addrNum === 0x57) {
          const canvas = window.CircuitCanvas;
          const ox = canvas && Array.isArray(canvas.components)
            ? canvas.components.find(c => c.type === 'max30102' || c.type === 'max30100') : null;
          if (ox && self._wireRegPtr === 0xFF) {
            self._wireRxQueue = [ox.type === 'max30102' ? 0x15 : 0x11]; // PART_ID
          } else if (ox) {
            const s = window.ArduSimSensors?.computeOximeterSample
              ? window.ArduSimSensors.computeOximeterSample(ox, self.simTime || 0)
              : { ir: 60000, red: 55000 };
            self._wireRxQueue = [(s.red >> 16) & 0x03, (s.red >> 8) & 0xFF, s.red & 0xFF, (s.ir >> 16) & 0x03, (s.ir >> 8) & 0xFF, s.ir & 0xFF].slice(0, qty);
          } else {
            self._wireRxQueue = [];
          }
        } else if (addrNum === 0x60 || addrNum === 0x61) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const dac = comps.find(c => c.type === 'ic_mcp4725' && ((c.runtimeState?.address ?? 0x60) === addrNum))
            || comps.find(c => c.type === 'ic_mcp4725');
          if (dac) {
            const code = Math.max(0, Math.min(4095, Number(dac.runtimeState?.code ?? dac.props?.dacValue ?? 0)));
            const hi = (code >> 4) & 0xFF;
            const lo = (code & 0x0F) << 4;
            self._wireRxQueue = [0x80, hi, lo, hi, lo].slice(0, qty);
          } else {
            self._wireRxQueue = [];
          }
        } else {
          self._wireRxQueue = [];
        }
        for (var i = 0; i < qty; i++) {
          var byte = (self._wireRxQueue && i < self._wireRxQueue.length) ? self._wireRxQueue[i] : 0;
          _i2cByte(byte);
        }
        _i2cStop();
        _setSda(1); _setScl(1);
        return qty;
      },
      wireRead: function() {
        return (self._wireRxQueue && self._wireRxQueue.length) ? self._wireRxQueue.shift() : 0;
      },
      wireAvailable: function() { return (self._wireRxQueue && self._wireRxQueue.length) || 0; },
    };
  },

  constants: {},
};
