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

    function _probeI2CDevice(addr) {
      const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
      const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
      if (comps.length === 0) return true; // Keep canvas-less unit tests permissive
      const defaultAddrs = {
        oled_ssd1306: [0x3C, 0x3D],
        lcd16x2_i2c: [0x27, 0x3F],
        lcd20x4_i2c: [0x27, 0x3F],
        mpu6050: [0x68, 0x69],
        mpu9250: [0x68, 0x69],
        ds3231: [0x68],
        bme280: [0x76, 0x77],
        bmp280: [0x76, 0x77],
        bh1750: [0x23, 0x5C],
        ccs811: [0x5A, 0x5B],
        max30100: [0x57],
        max30102: [0x57],
        tcs34725: [0x29],
        vl53l0x: [0x29],
        ina219: [0x40, 0x41, 0x44, 0x45],
        ic_mcp4725: [0x60, 0x61],
        tea5767: [0x60],
        fm_transmitter: [0x63, 0x11, 0x3E],
      };
      const matches = comps.filter((c) => {
        const list = defaultAddrs[c.type];
        if (!list) return false;
        const propAddr = c.runtimeState?.address ?? c.props?.address;
        if (propAddr !== undefined && propAddr !== null && propAddr !== '') {
          const parsed = typeof propAddr === 'string' ? parseInt(propAddr, propAddr.startsWith('0x') ? 16 : 10) : Number(propAddr);
          if (Number.isFinite(parsed)) return parsed === addr;
        }
        return list.includes(addr);
      });
      if (matches.length === 0) return false;

      // If electrical nets exist and the board has wired SDA/SCL pins, verify bus connectivity
      const eng = canvas?.engine;
      const pins = _i2cPins();
      if (eng && typeof eng.getNetForPin === 'function' && Array.isArray(canvas.wires) && canvas.wires.length > 0) {
        const boardComp = comps.find(c => /^(arduino_|esp32|stm32|pico|teensy|lpc2148)/.test(c.type));
        if (boardComp) {
          const sdaNet = eng.getNetForPin(boardComp.id, 'D' + pins.sda)
            || eng.getNetForPin(boardComp.id, 'A' + (pins.sda - 14))
            || eng.getNetForPin(boardComp.id, 'SDA');
          const sclNet = eng.getNetForPin(boardComp.id, 'D' + pins.scl)
            || eng.getNetForPin(boardComp.id, 'A' + (pins.scl - 14))
            || eng.getNetForPin(boardComp.id, 'SCL');
          if (sdaNet && sclNet) {
            return matches.some((m) => {
              const mSda = eng.getNetForPin(m.id, 'sda') || eng.getNetForPin(m.id, 'SDA');
              const mScl = eng.getNetForPin(m.id, 'scl') || eng.getNetForPin(m.id, 'SCL');
              // If component is wired to any SDA/SCL net, require it to match the board's nets
              if (mSda || mScl) {
                return (!mSda || mSda === sdaNet) && (!mScl || mScl === sclNet);
              }
              return true;
            });
          }
        }
      }
      return true;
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
        } else if (self._wireTxAddr === 0x40 || self._wireTxAddr === 0x41 || self._wireTxAddr === 0x44 || self._wireTxAddr === 0x45) {
          if (!self._wireTxBuf || self._wireTxBuf.length === 0) self._wireRegPtr = b;
        }
        if (self._wireTxBuf) self._wireTxBuf.push(b);
        _i2cByte(b);
        return 1;
      },
      wireEndTransmission: function() {
        const addr = self._wireTxAddr;
        const buf = self._wireTxBuf || [];
        if ((addr === 0x40 || addr === 0x41 || addr === 0x44 || addr === 0x45) && buf.length >= 3) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const ina = comps.find(c => c.type === 'ina219' && Number(c.runtimeState?.address ?? c.props?.address ?? 0x40) === addr);
          if (ina) {
            const reg = buf[0] & 0xFF;
            const val16 = ((buf[1] & 0xFF) << 8) | (buf[2] & 0xFF);
            ina.runtimeState = ina.runtimeState || {};
            if (reg === 0x00) {
              if (val16 & 0x8000) {
                ina.runtimeState._i2cConfigReg = 0x399F;
                ina.runtimeState.powerSave = false;
                delete ina.runtimeState._i2cCalWritten;
              } else {
                ina.runtimeState._i2cConfigReg = val16;
                ina.runtimeState.powerSave = ((val16 & 0x0007) === 0);
              }
            } else if (reg === 0x05) {
              ina.runtimeState._i2cCalWritten = val16;
              ina.runtimeState.calValue = val16;
            }
          }
        } else if ((addr === 0x60 || addr === 0x61) && buf.length >= 2) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const radio = addr === 0x60 ? comps.find(c => c.type === 'tea5767') : null;
          if (radio && buf.length >= 5) {
            const def = window.ArduinoComponents?.COMPONENT_DEFS?.tea5767;
            if ((!window._tea5767Bus || !window._tea5767Bus[radio.id]) && def && typeof def.step === 'function') {
              def.step(radio, self);
            }
            const bus = window._tea5767Bus && window._tea5767Bus[radio.id];
            if (bus) {
              const b0 = buf[0] & 0xFF;
              const b1 = buf[1] & 0xFF;
              const b2 = buf[2] & 0xFF;
              const b3 = buf[3] & 0xFF;
              const mute = (b0 & 0x80) !== 0;
              const search = (b0 & 0x40) !== 0;
              const standby = (b3 & 0x40) !== 0;
              const japanBand = (b3 & 0x20) !== 0;
              bus.setBandJapan(japanBand);
              if (search) {
                bus.seek((b2 & 0x80) !== 0);
              } else {
                const pll = ((b0 & 0x3F) << 8) | b1;
                const hlsi = (b2 & 0x10) !== 0;
                const freqHz = (pll * 32768 / 4) - (hlsi ? 225000 : -225000);
                const freqMHz = Math.round((freqHz / 1e6) * 10) / 10;
                bus.setFrequency(freqMHz);
              }
              bus.setMuted(mute);
              bus.setStandby(standby);
            }
          } else {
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
        } else if ((addr === 0x63 || addr === 0x11 || addr === 0x3E) && buf.length >= 2) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const tx = comps.find(c => c.type === 'fm_transmitter');
          if (tx) {
            const def = window.ArduinoComponents?.COMPONENT_DEFS?.fm_transmitter;
            if ((!window._fmTransmitterBus || !window._fmTransmitterBus[tx.id]) && def && typeof def.step === 'function') {
              def.step(tx, self);
            }
            const bus = window._fmTransmitterBus && window._fmTransmitterBus[tx.id];
            if (bus) {
              if (addr === 0x3E) {
                // KT0803L register write: reg 0x00/0x01 = CHSEL (50kHz steps), reg 0x02 bit3 = MUTE
                const reg = buf[0] & 0xFF;
                const val = buf[1] & 0xFF;
                if (reg === 0x00) {
                  tx.runtimeState._ktReg0 = val;
                } else if (reg === 0x01) {
                  tx.runtimeState._ktReg1 = val;
                  const chsel = (((val & 0x07) << 9) | ((tx.runtimeState._ktReg0 || 0) << 1));
                  if (chsel > 0) bus.setFrequency(Math.round((chsel * 0.05) * 10) / 10);
                } else if (reg === 0x02) {
                  bus.setMuted((val & 0x08) !== 0);
                }
              } else {
                // Si4713 I2C command protocol (0x63 / 0x11)
                const cmd = buf[0] & 0xFF;
                if (cmd === 0x30 && buf.length >= 4) {
                  // TX_TUNE_FREQ: [0x30, 0x00, hi, lo] in 10kHz units
                  const freq10k = ((buf[2] & 0xFF) << 8) | (buf[3] & 0xFF);
                  if (freq10k >= 7600 && freq10k <= 10800) {
                    bus.setFrequency(Math.round((freq10k / 100) * 10) / 10);
                  }
                } else if (cmd === 0x31 && buf.length >= 4) {
                  // TX_TUNE_POWER: [0x31, 0x00, 0x00, dbuv, ...]
                  bus.setTxPower(buf[3] & 0xFF);
                } else if (cmd === 0x35 && buf.length >= 6) {
                  // TX_RDS_PS: [0x35, slot, c0, c1, c2, c3]
                  const slot = buf[1] & 0x01;
                  const chunk = String.fromCharCode(buf[2] & 0x7F, buf[3] & 0x7F, buf[4] & 0x7F, buf[5] & 0x7F);
                  tx.runtimeState._rdsSlots = tx.runtimeState._rdsSlots || ['    ', '    '];
                  tx.runtimeState._rdsSlots[slot] = chunk;
                  const full = (tx.runtimeState._rdsSlots[0] + tx.runtimeState._rdsSlots[1]).trim();
                  if (full) bus.setStationName(full);
                }
              }
            }
          }
        }
        _i2cStop();
        const acked = _probeI2CDevice(addr);
        self._wireTxAddr = null;
        self._wireTxBuf = null;
        _setSda(1); _setScl(1);
        return acked ? 0 : 2;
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
        } else if (addrNum === 0x40 || addrNum === 0x41 || addrNum === 0x44 || addrNum === 0x45) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const ina = comps.find(c => c.type === 'ina219' && Number(c.runtimeState?.address ?? c.props?.address ?? 0x40) === addrNum);
          if (ina) {
            const rs = ina.runtimeState || {};
            const pr = ina.props || {};
            const rShunt = Math.max(0.001, Number(rs.shuntResistance ?? pr.shuntResistance ?? 0.1) || 0.1);
            const powered = rs.powered !== false;
            const sleep = Boolean(rs.powerSave);
            const busV = powered ? Math.max(0, Number(rs.voltage !== undefined ? rs.voltage : (pr.voltage ?? 5.0))) : 0;
            const curMa = (powered && !sleep) ? Number(rs.current !== undefined ? rs.current : (pr.current ?? 100)) : 0;
            const shuntMv = (powered && !sleep)
              ? Number(rs.shuntVoltage !== undefined ? rs.shuntVoltage : (curMa * rShunt))
              : 0;
            const pwrMw = (powered && !sleep)
              ? Number(rs.power !== undefined ? rs.power : (busV * Math.abs(curMa)))
              : 0;
            const cal = Number(rs._i2cCalWritten ?? rs.calValue ?? 4096);
            const curLsbMa = cal > 0 ? (40.96 / (cal * rShunt)) : 0;
            const pwrLsbMw = 20 * curLsbMa;
            const reg = self._wireRegPtr ?? 0x02;
            let val16 = 0;
            if (reg === 0x00) {
              val16 = rs._i2cConfigReg !== undefined ? rs._i2cConfigReg : (sleep ? 0x3998 : 0x399F);
            } else if (reg === 0x01) {
              val16 = Math.max(-32768, Math.min(32767, Math.round(shuntMv * 100))) & 0xFFFF;
            } else if (reg === 0x02) {
              const bd = Math.max(0, Math.min(0x1FFF, Math.round((busV * 1000) / 4)));
              val16 = ((bd << 3) & 0xFFF8) | 0x0002 | (rs.overflow ? 0x0001 : 0x0000);
            } else if (reg === 0x03) {
              val16 = pwrLsbMw > 0 ? (Math.max(0, Math.min(65535, Math.round(pwrMw / pwrLsbMw))) & 0xFFFF) : 0;
            } else if (reg === 0x04) {
              val16 = curLsbMa > 0 ? (Math.max(-32768, Math.min(32767, Math.round(curMa / curLsbMa))) & 0xFFFF) : 0;
            } else if (reg === 0x05) {
              val16 = cal & 0xFFFF;
            }
            self._wireRxQueue = [(val16 >> 8) & 0xFF, val16 & 0xFF].slice(0, qty);
          } else {
            self._wireRxQueue = [];
          }
        } else if (addrNum === 0x60 || addrNum === 0x61) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const radio = addrNum === 0x60 ? comps.find(c => c.type === 'tea5767') : null;
          if (radio) {
            const def = window.ArduinoComponents?.COMPONENT_DEFS?.tea5767;
            if ((!window._tea5767Bus || !window._tea5767Bus[radio.id]) && def && typeof def.step === 'function') {
              def.step(radio, self);
            }
            const rs = radio.runtimeState || {};
            const freqMHz = Number(rs.frequency ?? radio.props?.frequency ?? 98.3);
            const pll = Math.round(4 * (freqMHz * 1e6 + 225000) / 32768) & 0x3FFF;
            const ready = rs.powered !== false;
            const sig = Math.max(0, Math.min(15, Number(rs.signalLevel ?? 14)));
            const stereo = Boolean(rs.stereo);
            const b0 = (ready ? 0x80 : 0x00) | ((pll >> 8) & 0x3F);
            const b1 = pll & 0xFF;
            const b2 = (stereo ? 0x80 : 0x00) | (sig >= 8 ? 0x36 : 0x18);
            const b3 = ((sig & 0x0F) << 4) | 0x02;
            self._wireRxQueue = [b0, b1, b2, b3, 0x00].slice(0, qty);
          } else {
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
          }
        } else if (addrNum === 0x63 || addrNum === 0x11 || addrNum === 0x3E) {
          const canvas = window.CircuitCanvas;
          const comps = (canvas && Array.isArray(canvas.components)) ? canvas.components : [];
          const tx = comps.find(c => c.type === 'fm_transmitter');
          if (tx) {
            const rs = tx.runtimeState || {};
            const freq10k = Math.round(Number(rs.frequency ?? tx.props?.frequency ?? 96.0) * 100);
            if (addrNum === 0x3E) {
              self._wireRxQueue = [rs._ktReg0 || 0, rs._ktReg1 || 0].slice(0, qty);
            } else {
              // Si4713 status: [CTS=0x80, 0x00, freqHi, freqLo, 0x00, 0x01, 0x02, dbuv]
              const dbuv = Number(rs.txPower ?? tx.props?.txPower ?? 115) & 0xFF;
              self._wireRxQueue = [0x80, 0x00, (freq10k >> 8) & 0xFF, freq10k & 0xFF, 0x00, 0x01, 0x02, dbuv].slice(0, qty);
            }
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
