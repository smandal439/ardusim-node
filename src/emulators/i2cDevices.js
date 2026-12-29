/**
 * Shared I2C (TWI) Peripheral Emulator for AVR (avr8js) and ESP32 (QEMU).
 * Bridges real compiled firmware Wire / I2C transactions to ArduSim canvas components.
 */
import { Hd44780Decoder } from './hd44780Decoder.js';

function toBcd(val) {
  const v = Math.max(0, Math.min(99, Math.floor(Number(val) || 0)));
  return ((Math.floor(v / 10) & 0x0f) << 4) | (v % 10);
}

function fromBcd(bcd) {
  return ((bcd >> 4) & 0x0f) * 10 + (bcd & 0x0f);
}

function parseCompAddr(inst, fallback) {
  const raw = inst?.runtimeState?.address ?? inst?.props?.address;
  if (raw === undefined || raw === null || raw === '') return fallback;
  const s = String(raw).trim();
  const parsed = /^0x/i.test(s) ? Number.parseInt(s, 16) : Number(s);
  return Number.isFinite(parsed) ? (parsed & 0x7f) : fallback;
}

// Bosch BME280 / BMP280 fixed calibration profile (Bosch datasheet Section 4.2.2)
const BME_CAL = {
  dig_T1: 27504,
  dig_T2: 26435,
  dig_T3: -1000,
  dig_P1: 36477,
  dig_P2: -10685,
  dig_P3: 3024,
  dig_P4: 2855,
  dig_P5: 140,
  dig_P6: -7,
  dig_P7: 15500,
  dig_P8: -14600,
  dig_P9: 6000,
  dig_H1: 75,
  dig_H2: 370,
  dig_H3: 0,
  dig_H4: 313,
  dig_H5: 50,
  dig_H6: 30,
};

function bmeCompensateTemp(adcT) {
  const var1 = ((adcT / 16384.0) - (BME_CAL.dig_T1 / 1024.0)) * BME_CAL.dig_T2;
  const d = (adcT / 131072.0) - (BME_CAL.dig_T1 / 8192.0);
  const var2 = d * d * BME_CAL.dig_T3;
  const tFine = var1 + var2;
  return { tFine, tempC: tFine / 5120.0 };
}

function bmeCompensatePress(adcP, tFine) {
  let var1 = (tFine / 2.0) - 64000.0;
  let var2 = var1 * var1 * (BME_CAL.dig_P6 / 32768.0);
  var2 = var2 + var1 * BME_CAL.dig_P5 * 2.0;
  var2 = (var2 / 4.0) + (BME_CAL.dig_P4 * 65536.0);
  var1 = ((BME_CAL.dig_P3 * var1 * var1 / 524288.0) + (BME_CAL.dig_P2 * var1)) / 524288.0;
  var1 = (1.0 + var1 / 32768.0) * BME_CAL.dig_P1;
  if (var1 === 0) return 101325.0;
  let p = 1048576.0 - adcP;
  p = (p - (var2 / 4096.0)) * 6250.0 / var1;
  var1 = BME_CAL.dig_P9 * p * p / 2147483648.0;
  var2 = p * BME_CAL.dig_P8 / 32768.0;
  return p + (var1 + var2 + BME_CAL.dig_P7) / 16.0;
}

function bmeCompensateHum(adcH, tFine) {
  let h = tFine - 76800.0;
  h = (adcH - (BME_CAL.dig_H4 * 64.0 + (BME_CAL.dig_H5 / 16384.0) * h))
    * ((BME_CAL.dig_H2 / 65536.0) * (1.0 + (BME_CAL.dig_H6 / 67108864.0) * h * (1.0 + (BME_CAL.dig_H3 / 67108864.0) * h)));
  h = h * (1.0 - BME_CAL.dig_H1 * h / 524288.0);
  return Math.max(0, Math.min(100, h));
}

function bmeSolveAdcT(targetTempC) {
  let lo = 0;
  let hi = 0xfffff;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) >> 1;
    if (bmeCompensateTemp(mid).tempC < targetTempC) lo = mid;
    else hi = mid;
  }
  return (lo + hi) >> 1;
}

function bmeSolveAdcP(targetPressPa, tFine) {
  // Pressure increases as adcP decreases
  let lo = 0;
  let hi = 0xfffff;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) >> 1;
    if (bmeCompensatePress(mid, tFine) > targetPressPa) lo = mid;
    else hi = mid;
  }
  return (lo + hi) >> 1;
}

function bmeSolveAdcH(targetHumPct, tFine) {
  let lo = 0;
  let hi = 0xffff;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) >> 1;
    if (bmeCompensateHum(mid, tFine) < targetHumPct) lo = mid;
    else hi = mid;
  }
  return (lo + hi) >> 1;
}

function buildBmeCalBytes() {
  const r88 = new Uint8Array(26);
  const putU16 = (arr, off, v) => { arr[off] = v & 0xff; arr[off + 1] = (v >> 8) & 0xff; };
  const putS16 = (arr, off, v) => { putU16(arr, off, v < 0 ? v + 65536 : v); };
  putU16(r88, 0, BME_CAL.dig_T1);
  putS16(r88, 2, BME_CAL.dig_T2);
  putS16(r88, 4, BME_CAL.dig_T3);
  putU16(r88, 6, BME_CAL.dig_P1);
  putS16(r88, 8, BME_CAL.dig_P2);
  putS16(r88, 10, BME_CAL.dig_P3);
  putS16(r88, 12, BME_CAL.dig_P4);
  putS16(r88, 14, BME_CAL.dig_P5);
  putS16(r88, 16, BME_CAL.dig_P6);
  putS16(r88, 18, BME_CAL.dig_P7);
  putS16(r88, 20, BME_CAL.dig_P8);
  putS16(r88, 22, BME_CAL.dig_P9);
  r88[25] = BME_CAL.dig_H1 & 0xff; // 0xA1

  const re1 = new Uint8Array(7);
  putS16(re1, 0, BME_CAL.dig_H2); // 0xE1..0xE2
  re1[2] = BME_CAL.dig_H3 & 0xff; // 0xE3
  re1[3] = (BME_CAL.dig_H4 >> 4) & 0xff; // 0xE4
  re1[4] = ((BME_CAL.dig_H5 & 0x0f) << 4) | (BME_CAL.dig_H4 & 0x0f); // 0xE5
  re1[5] = (BME_CAL.dig_H5 >> 4) & 0xff; // 0xE6
  re1[6] = BME_CAL.dig_H6 & 0xff; // 0xE7
  return { r88, re1 };
}

const BME_CAL_BYTES = buildBmeCalBytes();

/**
 * SSD1306 / SH1106 I2C OLED controller state machine.
 */
export class Ssd1306I2cController {
  constructor({ addr = 0x3c, eventType = 'oled', emit }) {
    this.addr = addr;
    this.eventType = eventType; // 'oled' | 'u8g2'
    this.emit = emit;
    this.gddram = new Uint8Array(128 * 8);
    this.pixels = new Uint8Array(128 * 64);
    this.reset();
  }

  reset() {
    this.gddram.fill(0);
    this.pixels.fill(0);
    this.memoryMode = 2; // 0=horiz, 1=vert, 2=page
    this.colStart = 0;
    this.colEnd = 127;
    this.pageStart = 0;
    this.pageEnd = 7;
    this.col = 0;
    this.page = 0;
    this.pendingCmdArgs = 0;
    this.pendingCmd = 0;
    this.cmdArgs = [];
    this.powered = false;
    this.inverted = false;
  }

  _flushPixels() {
    for (let p = 0; p < 8; p++) {
      const pageOff = p * 128;
      for (let x = 0; x < 128; x++) {
        const b = this.gddram[pageOff + x];
        for (let bit = 0; bit < 8; bit++) {
          const y = p * 8 + bit;
          this.pixels[y * 128 + x] = (b & (1 << bit)) ? 1 : 0;
        }
      }
    }
    const drawEv = this.eventType === 'u8g2' ? 'u8g2_draw' : 'oled_draw';
    this.emit(drawEv, {
      addr: this.addr,
      op: 'framebuffer',
      pixels: this.pixels.slice(),
    });
  }

  _processCommand(cmd) {
    if (this.pendingCmdArgs > 0) {
      this.cmdArgs.push(cmd);
      this.pendingCmdArgs--;
      if (this.pendingCmdArgs === 0) {
        if (this.pendingCmd === 0x20) {
          this.memoryMode = this.cmdArgs[0] & 0x03;
        } else if (this.pendingCmd === 0x21) {
          this.colStart = Math.min(127, this.cmdArgs[0] & 0x7f);
          this.colEnd = Math.min(127, this.cmdArgs[1] & 0x7f);
          this.col = this.colStart;
        } else if (this.pendingCmd === 0x22) {
          this.pageStart = Math.min(7, this.cmdArgs[0] & 0x07);
          this.pageEnd = Math.min(7, this.cmdArgs[1] & 0x07);
          this.page = this.pageStart;
        } else if (this.pendingCmd === 0x81) {
          const drawEv = this.eventType === 'u8g2' ? 'u8g2_draw' : 'oled_draw';
          this.emit(drawEv, { addr: this.addr, op: 'contrast', contrast: this.cmdArgs[0] });
        }
        this.pendingCmd = 0;
        this.cmdArgs = [];
      }
      return;
    }

    if (cmd === 0xae || cmd === 0xaf) {
      this.powered = cmd === 0xaf;
      const pwrEv = this.eventType === 'u8g2' ? 'u8g2_power' : 'oled_power';
      this.emit(pwrEv, { addr: this.addr, on: this.powered });
    } else if (cmd === 0xa6 || cmd === 0xa7) {
      this.inverted = cmd === 0xa7;
      const drawEv = this.eventType === 'u8g2' ? 'u8g2_draw' : 'oled_draw';
      this.emit(drawEv, { addr: this.addr, op: 'invert', invert: this.inverted });
    } else if (cmd === 0x20 || cmd === 0x81 || cmd === 0xa8 || cmd === 0xd3 || cmd === 0xd5 || cmd === 0xd9 || cmd === 0xda || cmd === 0xdb || cmd === 0x8d) {
      this.pendingCmd = cmd;
      this.pendingCmdArgs = 1;
      this.cmdArgs = [];
    } else if (cmd === 0x21 || cmd === 0x22) {
      this.pendingCmd = cmd;
      this.pendingCmdArgs = 2;
      this.cmdArgs = [];
    } else if (cmd >= 0x00 && cmd <= 0x0f) {
      this.col = (this.col & 0xf0) | (cmd & 0x0f);
      if (this.col > 127) this.col = 127;
    } else if (cmd >= 0x10 && cmd <= 0x1f) {
      this.col = (this.col & 0x0f) | ((cmd & 0x07) << 4);
      if (this.col > 127) this.col = 127;
    } else if (cmd >= 0xb0 && cmd <= 0xb7) {
      this.page = cmd & 0x07;
    }
  }

  _processData(byte) {
    const p = Math.max(0, Math.min(7, this.page));
    const c = Math.max(0, Math.min(127, this.col));
    this.gddram[p * 128 + c] = byte & 0xff;

    if (this.memoryMode === 0) {
      this.col++;
      if (this.col > this.colEnd) {
        this.col = this.colStart;
        this.page++;
        if (this.page > this.pageEnd) this.page = this.pageStart;
      }
    } else if (this.memoryMode === 1) {
      this.page++;
      if (this.page > this.pageEnd) {
        this.page = this.pageStart;
        this.col++;
        if (this.col > this.colEnd) this.col = this.colStart;
      }
    } else {
      this.col = (this.col + 1) & 0x7f;
    }
  }

  writePacket(bytes) {
    if (!bytes || bytes.length === 0) return;
    let i = 0;
    let wroteData = false;
    while (i < bytes.length) {
      const ctrl = bytes[i++];
      const cont = (ctrl & 0x80) !== 0;
      const isData = (ctrl & 0x40) !== 0;
      if (cont) {
        if (i < bytes.length) {
          if (isData) {
            this._processData(bytes[i++]);
            wroteData = true;
          } else {
            this._processCommand(bytes[i++]);
          }
        }
      } else {
        while (i < bytes.length) {
          if (isData) {
            this._processData(bytes[i++]);
            wroteData = true;
          } else {
            this._processCommand(bytes[i++]);
          }
        }
      }
    }
    if (wroteData) {
      this._flushPixels();
    }
  }
}

/**
 * Unified I2C device hub serving all ArduSim I2C components for both AVR and ESP32 firmware.
 */
export class I2cDeviceHub {
  constructor(sim, options = {}) {
    this.sim = sim;
    this.getComponents = options.getComponents || (() => {
      const cc = typeof window !== 'undefined' ? window.CircuitCanvas : null;
      return (cc && Array.isArray(cc.components)) ? cc.components : [];
    });
    this.getLcdConnections = options.getLcdConnections || (() => (
      typeof sim?._getLcdConnections === 'function' ? sim._getLcdConnections() : []
    ));
    this.getI2cLcdConnections = options.getI2cLcdConnections || (() => (
      typeof sim?._getI2cLcdConnections === 'function' ? sim._getI2cLcdConnections() : []
    ));
    this.emit = options.emit || ((type, data) => {
      if (typeof sim?._emitEvent === 'function') sim._emitEvent(type, data);
      else if (typeof sim?.onEvent === 'function') sim.onEvent(type, data);
    });

    this._i2cLcds = new Map();
    this._oleds = new Map();
    this._regPtr = new Map();
    this._ds3231Fallback = {
      second: 0, minute: 0, hour: 12, day: 1, month: 1, year: 26,
      temperature: 25.0, control: 0x1c, status: 0x00,
    };
    this._txAddr = null;
    this._txBuf = [];
    this._rxQueue = [];

    this._initLcds();
  }

  _initLcds() {
    const conns = this.getI2cLcdConnections();
    if (!Array.isArray(conns)) return;
    for (const cfg of conns) {
      const addr = Number(cfg?.addr);
      if (!Number.isFinite(addr)) continue;
      this._i2cLcds.set(addr & 0x7f, {
        addr: addr & 0x7f,
        instId: cfg.instId || null,
        lastBacklight: null,
        decoder: new Hd44780Decoder({
          instId: cfg.instId || null,
          addr: addr & 0x7f,
          cols: cfg.cols || 16,
          rows: cfg.rows || 2,
        }, this.emit),
        writePcf8574(value) {
          const bl = (value & 0x08) !== 0;
          if (this.lastBacklight !== bl) {
            this.lastBacklight = bl;
            this.decoder.onEvent('lcd_backlight', { instId: this.instId, addr: this.addr, backlight: bl });
          }
          this.decoder.update({
            rs: (value & 0x01) !== 0 ? 1 : 0,
            en: (value & 0x04) !== 0 ? 1 : 0,
            d4: (value & 0x10) !== 0 ? 1 : 0,
            d5: (value & 0x20) !== 0 ? 1 : 0,
            d6: (value & 0x40) !== 0 ? 1 : 0,
            d7: (value & 0x80) !== 0 ? 1 : 0,
          });
        },
      });
    }
  }

  _findByType(types, addr) {
    const comps = this.getComponents();
    for (const c of comps) {
      if (!c || !types.includes(c.type)) continue;
      const defaultAddr = types[0] === 'oled_ssd1306' || types[0] === 'u8g2_oled'
        ? 0x3c
        : types[0] === 'bme280' || types[0] === 'bmp280'
          ? 0x76
          : types[0] === 'bh1750'
            ? 0x23
            : types[0] === 'ina219'
              ? 0x40
              : types[0] === 'ccs811'
                ? 0x5a
                : types[0] === 'max30102' || types[0] === 'max30100'
                  ? 0x57
                  : types[0] === 'ic_mcp4725' || types[0] === 'tea5767'
                    ? 0x60
                    : types[0] === 'fm_transmitter'
                      ? 0x63
                      : types[0] === 'tcs34725' || types[0] === 'vl53l0x'
                        ? 0x29
                        : 0x68;
      const instAddr = parseCompAddr(c, defaultAddr);
      if (addr == null || instAddr === addr) return c;
    }
    return null;
  }

  _getOled(addr) {
    if (this._oleds.has(addr)) return this._oleds.get(addr);
    const ssd = this._findByType(['oled_ssd1306'], addr);
    if (ssd) {
      const ctrl = new Ssd1306I2cController({ addr, eventType: 'oled', emit: this.emit });
      this._oleds.set(addr, ctrl);
      return ctrl;
    }
    const u8 = this._findByType(['u8g2_oled'], addr);
    if (u8) {
      const ctrl = new Ssd1306I2cController({ addr, eventType: 'u8g2', emit: this.emit });
      this._oleds.set(addr, ctrl);
      return ctrl;
    }
    return null;
  }

  hasSlave(rawAddr) {
    const addr = rawAddr & 0x7f;
    if (this._i2cLcds.has(addr)) return true;
    if (this._findByType(['oled_ssd1306', 'u8g2_oled'], addr)) return true;
    if (addr === 0x68 || addr === 0x69) {
      if (this._findByType(['ds3231'], addr)) return true;
      if (this._findByType(['mpu6050', 'mpu9250'], addr)) return true;
      // Allow DS3231 fallback when canvas has no components (unit tests)
      if (addr === 0x68 && this.getComponents().length === 0) return true;
    }
    if (addr === 0x0c || addr === 0x1e) {
      if (this._findByType(['mpu9250'], null)) return true;
    }
    if (addr === 0x76 || addr === 0x77) {
      // Bosch BME280/BMP280 commonly strapped at 0x76 or 0x77
      if (this._findByType(['bme280', 'bmp280'], null)) return true;
    }
    if (addr === 0x23 || addr === 0x5c) {
      if (this._findByType(['bh1750'], addr)) return true;
    }
    if (addr === 0x40 || addr === 0x41 || addr === 0x44 || addr === 0x45) {
      if (this._findByType(['ina219'], addr)) return true;
    }
    if (addr === 0x5a || addr === 0x5b) {
      if (this._findByType(['ccs811'], addr)) return true;
    }
    if (addr === 0x57) {
      if (this._findByType(['max30102', 'max30100'], addr)) return true;
    }
    if (addr === 0x29) {
      if (this._findByType(['tcs34725', 'vl53l0x'], addr)) return true;
    }
    if (addr === 0x60 || addr === 0x61) {
      if (this._findByType(['ic_mcp4725', 'tea5767'], addr)) return true;
    }
    if (addr === 0x63 || addr === 0x11 || addr === 0x3e) {
      if (this._findByType(['fm_transmitter'], null)) return true;
    }
    return false;
  }

  writeBlock(rawAddr, bytes) {
    const addr = rawAddr & 0x7f;
    if (!bytes || bytes.length === 0) return true;

    const lcd = this._i2cLcds.get(addr);
    if (lcd) {
      for (const b of bytes) lcd.writePcf8574(b & 0xff);
      return true;
    }

    const oled = this._getOled(addr);
    if (oled) {
      oled.writePacket(bytes);
      return true;
    }

    // Track register pointer for register-addressed devices
    this._regPtr.set(addr, bytes[0] & 0xff);

    // DS3231 / MPU6050 / MPU9250 at 0x68/0x69
    if (addr === 0x68 || addr === 0x69) {
      const ds = addr === 0x68 ? this._findByType(['ds3231'], addr) : null;
      const mpu = this._findByType(['mpu6050', 'mpu9250'], addr);
      if (ds && (!mpu || bytes[0] <= 0x13)) {
        if (bytes.length > 1) this._writeDs3231(ds, bytes);
        return true;
      }
      if (mpu) {
        if (bytes[0] === 0x6b && bytes.length > 1) {
          mpu.runtimeState = mpu.runtimeState || {};
          mpu.runtimeState._pwrMgmt1 = bytes[1] & 0xff;
        }
        return true;
      }
      if (addr === 0x68 && this.getComponents().length === 0) {
        if (bytes.length > 1) this._writeDs3231(null, bytes);
        return true;
      }
    }

    if (addr === 0x40 || addr === 0x41 || addr === 0x44 || addr === 0x45) {
      const ina = this._findByType(['ina219'], addr);
      if (ina && bytes.length >= 3) {
        const reg = bytes[0] & 0xff;
        const val16 = ((bytes[1] & 0xff) << 8) | (bytes[2] & 0xff);
        ina.runtimeState = ina.runtimeState || {};
        if (reg === 0x00) {
          if (val16 & 0x8000) {
            ina.runtimeState._i2cConfigReg = 0x399f;
            ina.runtimeState.powerSave = false;
            delete ina.runtimeState._i2cCalWritten;
          } else {
            ina.runtimeState._i2cConfigReg = val16;
            ina.runtimeState.powerSave = (val16 & 0x0007) === 0;
          }
        } else if (reg === 0x05) {
          ina.runtimeState._i2cCalWritten = val16;
          ina.runtimeState.calValue = val16;
        }
      }
      return Boolean(ina);
    }

    if (addr === 0x60 || addr === 0x61) {
      const radio = addr === 0x60 ? this._findByType(['tea5767'], addr) : null;
      if (radio && bytes.length >= 5) {
        const def = typeof window !== 'undefined' ? window.ArduinoComponents?.COMPONENT_DEFS?.tea5767 : null;
        if (typeof window !== 'undefined' && (!window._tea5767Bus || !window._tea5767Bus[radio.id]) && def?.step) {
          def.step(radio, this.sim);
        }
        const bus = typeof window !== 'undefined' ? window._tea5767Bus?.[radio.id] : null;
        if (bus) {
          const [b0, b1, b2, b3] = bytes;
          bus.setBandJapan((b3 & 0x20) !== 0);
          if (b0 & 0x40) bus.seek((b2 & 0x80) !== 0);
          else {
            const pll = ((b0 & 0x3f) << 8) | b1;
            const hlsi = (b2 & 0x10) !== 0;
            const freqHz = (pll * 32768 / 4) - (hlsi ? 225000 : -225000);
            bus.setFrequency(Math.round((freqHz / 1e6) * 10) / 10);
          }
          bus.setMuted((b0 & 0x80) !== 0);
          bus.setStandby((b3 & 0x40) !== 0);
        }
        return true;
      }
      const dac = this._findByType(['ic_mcp4725'], addr) || this._findByType(['ic_mcp4725'], null);
      if (dac && bytes.length >= 2) {
        let val12 = 0;
        if (bytes.length >= 3 && ((bytes[0] & 0xe0) === 0x40 || (bytes[0] & 0xe0) === 0x60)) {
          val12 = ((bytes[1] & 0xff) << 4) | ((bytes[2] >> 4) & 0x0f);
        } else {
          val12 = ((bytes[0] & 0x0f) << 8) | (bytes[1] & 0xff);
        }
        dac.runtimeState = dac.runtimeState || {};
        dac.runtimeState._i2cWritten = val12;
        if (dac.props) dac.props.dacValue = val12;
        if (dac._componentInstance?.update) {
          dac._componentInstance.update(typeof window !== 'undefined' ? window.CircuitCanvas : null);
        }
        return true;
      }
    }

    if (addr === 0x63 || addr === 0x11 || addr === 0x3e) {
      const tx = this._findByType(['fm_transmitter'], null);
      if (tx && bytes.length >= 2) {
        const def = typeof window !== 'undefined' ? window.ArduinoComponents?.COMPONENT_DEFS?.fm_transmitter : null;
        if (typeof window !== 'undefined' && (!window._fmTransmitterBus || !window._fmTransmitterBus[tx.id]) && def?.step) {
          def.step(tx, this.sim);
        }
        const bus = typeof window !== 'undefined' ? window._fmTransmitterBus?.[tx.id] : null;
        if (bus) {
          if (addr === 0x3e) {
            const reg = bytes[0] & 0xff;
            const val = bytes[1] & 0xff;
            if (reg === 0x00) tx.runtimeState._ktReg0 = val;
            else if (reg === 0x01) {
              tx.runtimeState._ktReg1 = val;
              const chsel = (((val & 0x07) << 9) | ((tx.runtimeState._ktReg0 || 0) << 1));
              if (chsel > 0) bus.setFrequency(Math.round(chsel * 0.05 * 10) / 10);
            } else if (reg === 0x02) bus.setMuted((val & 0x08) !== 0);
          } else {
            const cmd = bytes[0] & 0xff;
            if (cmd === 0x30 && bytes.length >= 4) {
              const freq10k = ((bytes[2] & 0xff) << 8) | (bytes[3] & 0xff);
              if (freq10k >= 7600 && freq10k <= 10800) {
                bus.setFrequency(Math.round((freq10k / 100) * 10) / 10);
              }
            } else if (cmd === 0x31 && bytes.length >= 4) {
              bus.setTxPower(bytes[3] & 0xff);
            } else if (cmd === 0x35 && bytes.length >= 6) {
              const slot = bytes[1] & 0x01;
              const chunk = String.fromCharCode(bytes[2] & 0x7f, bytes[3] & 0x7f, bytes[4] & 0x7f, bytes[5] & 0x7f);
              tx.runtimeState._rdsSlots = tx.runtimeState._rdsSlots || ['    ', '    '];
              tx.runtimeState._rdsSlots[slot] = chunk;
              const full = (tx.runtimeState._rdsSlots[0] + tx.runtimeState._rdsSlots[1]).trim();
              if (full) bus.setStationName(full);
            }
          }
        }
        return true;
      }
    }

    if (addr === 0x29) {
      const tcs = this._findByType(['tcs34725'], addr);
      if (tcs && (bytes[0] & 0x80) !== 0) {
        const reg = bytes[0] & 0x1f;
        if (reg === 0x00 && bytes.length > 1) {
          tcs.runtimeState = tcs.runtimeState || {};
          tcs.runtimeState._enableReg = bytes[1] & 0xff;
        }
        return true;
      }
    }

    return this.hasSlave(addr);
  }

  _readDs3231(comp, reg, len) {
    const rs = comp?.runtimeState || {};
    const pr = comp?.props || {};
    const fb = this._ds3231Fallback;
    const sec = comp ? (rs.second ?? pr.second ?? 0) : fb.second;
    const min = comp ? (rs.minute ?? pr.minute ?? 0) : fb.minute;
    const hr = comp ? (rs.hour ?? pr.hour ?? 12) : fb.hour;
    const day = comp ? (rs.day ?? pr.day ?? 1) : fb.day;
    const mon = comp ? (rs.month ?? pr.month ?? 1) : fb.month;
    const yr = comp ? (rs.year ?? pr.year ?? 26) : fb.year;
    const tempC = comp ? (rs.temperature ?? pr.temperature ?? 25.0) : fb.temperature;
    const tempRaw = Math.round(Number(tempC) * 4) * 64;

    const regs = new Uint8Array(19);
    regs[0x00] = toBcd(sec);
    regs[0x01] = toBcd(min);
    regs[0x02] = toBcd(hr);
    regs[0x03] = 1;
    regs[0x04] = toBcd(day);
    regs[0x05] = toBcd(mon);
    regs[0x06] = toBcd(yr % 100);
    regs[0x0e] = comp ? (rs._control ?? fb.control) : fb.control;
    regs[0x0f] = comp ? (rs._status ?? fb.status) : fb.status;
    regs[0x11] = (tempRaw >> 8) & 0xff;
    regs[0x12] = tempRaw & 0xc0;

    const out = [];
    for (let i = 0; i < len; i++) {
      out.push(regs[(reg + i) % 19]);
    }
    return out;
  }

  _writeDs3231(comp, bytes) {
    let target = this._ds3231Fallback;
    if (comp) {
      if (!comp.runtimeState) comp.runtimeState = {};
      target = comp.runtimeState;
    }
    const startReg = bytes[0];
    let updatedTime = false;
    for (let i = 1; i < bytes.length; i++) {
      const r = (startReg + i - 1) & 0xff;
      const v = bytes[i];
      if (r === 0x00) { target.second = fromBcd(v & 0x7f); updatedTime = true; }
      else if (r === 0x01) { target.minute = fromBcd(v & 0x7f); updatedTime = true; }
      else if (r === 0x02) { target.hour = fromBcd(v & 0x3f); updatedTime = true; }
      else if (r === 0x04) { target.day = fromBcd(v & 0x3f); updatedTime = true; }
      else if (r === 0x05) { target.month = fromBcd(v & 0x1f); updatedTime = true; }
      else if (r === 0x06) { target.year = fromBcd(v); updatedTime = true; }
      else if (r === 0x0e) { target._control = v; target.control = v; }
      else if (r === 0x0f) { target._status = v; target.status = v; }
    }
    if (updatedTime && comp) {
      target._initialized = true;
      target._accMs = 0;
      target._lastTick = this.sim?.simTime || 0;
    }
  }

  _readMpu(comp, reg, len) {
    const rs = comp?.runtimeState || {};
    const pr = comp?.props || {};
    const is9250 = comp?.type === 'mpu9250';
    // MPU6050 default accelZ is 1024 or 16384; MPU9250 stores m/s^2 + deg/s
    let ax, ay, az, gx, gy, gz;
    if (is9250) {
      ax = Math.round((Number(rs.accelX ?? pr.accelX ?? 0) / 9.81) * 16384);
      ay = Math.round((Number(rs.accelY ?? pr.accelY ?? 0) / 9.81) * 16384);
      az = Math.round((Number(rs.accelZ ?? pr.accelZ ?? 9.81) / 9.81) * 16384);
      gx = Math.round(Number(rs.gyroX ?? pr.gyroX ?? 0) * 131);
      gy = Math.round(Number(rs.gyroY ?? pr.gyroY ?? 0) * 131);
      gz = Math.round(Number(rs.gyroZ ?? pr.gyroZ ?? 0) * 131);
    } else {
      ax = Math.round(Number(rs.accelX ?? pr.accelX ?? 0));
      ay = Math.round(Number(rs.accelY ?? pr.accelY ?? 0));
      az = Math.round(Number(rs.accelZ ?? pr.accelZ ?? 16384));
      gx = Math.round(Number(rs.gyroX ?? pr.gyroX ?? 0));
      gy = Math.round(Number(rs.gyroY ?? pr.gyroY ?? 0));
      gz = Math.round(Number(rs.gyroZ ?? pr.gyroZ ?? 0));
    }
    const tempC = Number(rs.temp ?? rs.temperature ?? pr.temp ?? pr.temperature ?? 25.0);
    const tempRaw = Math.round((tempC - 36.53) * 340);

    const regs = new Uint8Array(128);
    const put16 = (a, v) => {
      let s = Math.max(-32768, Math.min(32767, v | 0));
      if (s < 0) s += 65536;
      regs[a] = (s >> 8) & 0xff;
      regs[a + 1] = s & 0xff;
    };
    put16(0x3b, ax);
    put16(0x3d, ay);
    put16(0x3f, az);
    put16(0x41, tempRaw);
    put16(0x43, gx);
    put16(0x45, gy);
    put16(0x47, gz);
    regs[0x6b] = rs._pwrMgmt1 ?? 0x00;
    regs[0x75] = is9250 ? 0x71 : 0x68;

    const out = [];
    for (let i = 0; i < len; i++) {
      out.push(regs[(reg + i) & 0x7f]);
    }
    return out;
  }

  _readBme280(comp, reg, len) {
    const rs = comp?.runtimeState || {};
    const pr = comp?.props || {};
    const tempC = Number(rs.temperature ?? pr.temperature ?? 25.0);
    const pressHpa = Number(rs.pressure ?? pr.pressure ?? 1013.25);
    const humPct = Number(rs.humidity ?? pr.humidity ?? 50.0);

    const adcT = bmeSolveAdcT(tempC);
    const { tFine } = bmeCompensateTemp(adcT);
    const adcP = bmeSolveAdcP(pressHpa * 100.0, tFine);
    const adcH = bmeSolveAdcH(humPct, tFine);

    const regs = new Uint8Array(256);
    regs.set(BME_CAL_BYTES.r88, 0x88);
    regs.set(BME_CAL_BYTES.re1, 0xe1);
    regs[0xd0] = comp?.type === 'bmp280' ? 0x58 : 0x60; // chip ID
    regs[0xf3] = 0x00; // status (ready)
    // 0xF7..0xFE: press_msb..hum_lsb
    regs[0xf7] = (adcP >> 12) & 0xff;
    regs[0xf8] = (adcP >> 4) & 0xff;
    regs[0xf9] = (adcP & 0x0f) << 4;
    regs[0xfa] = (adcT >> 12) & 0xff;
    regs[0xfb] = (adcT >> 4) & 0xff;
    regs[0xfc] = (adcT & 0x0f) << 4;
    regs[0xfd] = (adcH >> 8) & 0xff;
    regs[0xfe] = adcH & 0xff;

    const out = [];
    for (let i = 0; i < len; i++) {
      out.push(regs[(reg + i) & 0xff]);
    }
    return out;
  }

  readBlock(rawAddr, len, explicitReg = null) {
    const addr = rawAddr & 0x7f;
    const count = Math.max(0, Math.min(64, Number(len) || 0));
    const reg = explicitReg !== null && explicitReg !== undefined
      ? (Number(explicitReg) & 0xff)
      : (this._regPtr.get(addr) ?? 0);

    // 0x68 / 0x69: DS3231 or MPU6050 / MPU9250
    if (addr === 0x68 || addr === 0x69) {
      const ds = addr === 0x68 ? this._findByType(['ds3231'], addr) : null;
      const mpu = this._findByType(['mpu6050', 'mpu9250'], addr);
      if (ds && (!mpu || reg <= 0x13)) {
        return this._readDs3231(ds, reg, count);
      }
      if (mpu) {
        return this._readMpu(mpu, reg, count);
      }
      if (addr === 0x68 && this.getComponents().length === 0) {
        return this._readDs3231(null, reg, count);
      }
      return null;
    }

    // 0x0C / 0x1E: MPU9250 AK8963 / HMC5883L magnetometer
    if (addr === 0x0c || addr === 0x1e) {
      const imu = this._findByType(['mpu9250'], null);
      if (!imu) return null;
      const rs = imu.runtimeState || {};
      const pr = imu.props || {};
      const headingRad = (Number(rs.heading ?? pr.heading ?? 45) * Math.PI) / 180;
      const mx = Math.round(300 * Math.cos(headingRad));
      const my = Math.round(300 * Math.sin(headingRad));
      const mz = -210;
      const regs = new Uint8Array(32);
      regs[0x00] = 0x48; // AK8963 WIA
      regs[0x02] = 0x01; // DRDY
      regs[0x03] = mx & 0xff; regs[0x04] = (mx >> 8) & 0xff;
      regs[0x05] = my & 0xff; regs[0x06] = (my >> 8) & 0xff;
      regs[0x07] = mz & 0xff; regs[0x08] = (mz >> 8) & 0xff;
      regs[0x09] = 0x10;
      const out = [];
      for (let i = 0; i < count; i++) out.push(regs[(reg + i) & 0x1f]);
      return out;
    }

    // 0x76 / 0x77: BME280 / BMP280
    if (addr === 0x76 || addr === 0x77) {
      const bme = this._findByType(['bme280', 'bmp280'], null);
      if (!bme) return null;
      return this._readBme280(bme, reg, count);
    }

    // 0x23 / 0x5C: BH1750
    if (addr === 0x23 || addr === 0x5c) {
      const bh = this._findByType(['bh1750'], addr);
      if (!bh) return null;
      const lux = Number(bh.runtimeState?.lux ?? bh.props?.lux ?? 400);
      const raw = Math.max(0, Math.min(65535, Math.round(lux * 1.2)));
      return [(raw >> 8) & 0xff, raw & 0xff].slice(0, count);
    }

    // 0x40..0x45: INA219
    if (addr === 0x40 || addr === 0x41 || addr === 0x44 || addr === 0x45) {
      const ina = this._findByType(['ina219'], addr);
      if (!ina) return null;
      const rs = ina.runtimeState || {};
      const pr = ina.props || {};
      const rShunt = Math.max(0.001, Number(rs.shuntResistance ?? pr.shuntResistance ?? 0.1) || 0.1);
      const powered = rs.powered !== false;
      const sleep = Boolean(rs.powerSave);
      const busV = powered ? Math.max(0, Number(rs.voltage ?? pr.voltage ?? 5.0)) : 0;
      const curMa = (powered && !sleep) ? Number(rs.current ?? pr.current ?? 100) : 0;
      const shuntMv = (powered && !sleep) ? Number(rs.shuntVoltage ?? (curMa * rShunt)) : 0;
      const pwrMw = (powered && !sleep) ? Number(rs.power ?? (busV * Math.abs(curMa))) : 0;
      const cal = Number(rs._i2cCalWritten ?? rs.calValue ?? 4096);
      const curLsbMa = cal > 0 ? (40.96 / (cal * rShunt)) : 0;
      const pwrLsbMw = 20 * curLsbMa;
      let val16 = 0;
      if (reg === 0x00) val16 = rs._i2cConfigReg !== undefined ? rs._i2cConfigReg : (sleep ? 0x3998 : 0x399f);
      else if (reg === 0x01) val16 = Math.max(-32768, Math.min(32767, Math.round(shuntMv * 100))) & 0xffff;
      else if (reg === 0x02) {
        const bd = Math.max(0, Math.min(0x1fff, Math.round((busV * 1000) / 4)));
        val16 = ((bd << 3) & 0xfff8) | 0x0002 | (rs.overflow ? 0x0001 : 0x0000);
      } else if (reg === 0x03) val16 = pwrLsbMw > 0 ? (Math.max(0, Math.min(65535, Math.round(pwrMw / pwrLsbMw))) & 0xffff) : 0;
      else if (reg === 0x04) val16 = curLsbMa > 0 ? (Math.max(-32768, Math.min(32767, Math.round(curMa / curLsbMa))) & 0xffff) : 0;
      else if (reg === 0x05) val16 = cal & 0xffff;
      return [(val16 >> 8) & 0xff, val16 & 0xff].slice(0, count);
    }

    // 0x5A / 0x5B: CCS811
    if (addr === 0x5a || addr === 0x5b) {
      const ccs = this._findByType(['ccs811'], addr);
      if (!ccs) return null;
      const eco2 = Math.round(Number(ccs.runtimeState?.eco2 ?? ccs.props?.eco2 ?? 450));
      const tvoc = Math.round(Number(ccs.runtimeState?.tvoc ?? ccs.props?.tvoc ?? 15));
      if (reg === 0x20) return [0x81].slice(0, count);
      if (reg === 0x21) return [0x12].slice(0, count);
      if (reg === 0x00) return [0x98].slice(0, count);
      if (reg === 0xe0) return [0x00].slice(0, count);
      if (reg === 0x02) {
        return [(eco2 >> 8) & 0xff, eco2 & 0xff, (tvoc >> 8) & 0xff, tvoc & 0xff, 0x98, 0x00, 0x00, 0x00].slice(0, count);
      }
      return new Array(count).fill(0);
    }

    // 0x57: MAX30102 / MAX30100
    if (addr === 0x57) {
      const ox = this._findByType(['max30102', 'max30100'], addr);
      if (!ox) return null;
      if (reg === 0xff) return [ox.type === 'max30102' ? 0x15 : 0x11].slice(0, count);
      if (reg === 0xfe) return [0x02].slice(0, count);
      if (reg === 0x00) return [0x40].slice(0, count);
      if (reg === 0x04) return [0x01].slice(0, count);
      if (reg === 0x05 || reg === 0x06) return [0x00].slice(0, count);
      const s = typeof window !== 'undefined' && window.ArduSimSensors?.computeOximeterSample
        ? window.ArduSimSensors.computeOximeterSample(ox, this.sim?.simTime || 0)
        : { ir: 60000, red: 55000 };
      if (ox.type === 'max30100') {
        return [(s.ir >> 8) & 0xff, s.ir & 0xff, (s.red >> 8) & 0xff, s.red & 0xff].slice(0, count);
      }
      return [(s.red >> 16) & 0x03, (s.red >> 8) & 0xff, s.red & 0xff, (s.ir >> 16) & 0x03, (s.ir >> 8) & 0xff, s.ir & 0xff].slice(0, count);
    }

    // 0x29: TCS34725 or VL53L0X
    if (addr === 0x29) {
      const tcs = this._findByType(['tcs34725'], addr);
      const vl = this._findByType(['vl53l0x'], addr);
      if (tcs && ((reg & 0x80) !== 0 || !vl)) {
        const rReg = reg & 0x1f;
        const rs = tcs.runtimeState || {};
        const pr = tcs.props || {};
        const r = Math.max(0, Math.min(255, Math.round(Number(rs.red ?? pr.red ?? 210)))) * 4;
        const g = Math.max(0, Math.min(255, Math.round(Number(rs.green ?? pr.green ?? 90)))) * 4;
        const b = Math.max(0, Math.min(255, Math.round(Number(rs.blue ?? pr.blue ?? 45)))) * 4;
        const c = Math.max(Number(rs.clear ?? pr.clear ?? 520) * 4, r + g + b, 1);
        const regs = new Uint8Array(32);
        regs[0x00] = rs._enableReg ?? 0x03;
        regs[0x12] = 0x44;
        regs[0x13] = 0x11;
        regs[0x14] = c & 0xff; regs[0x15] = (c >> 8) & 0xff;
        regs[0x16] = r & 0xff; regs[0x17] = (r >> 8) & 0xff;
        regs[0x18] = g & 0xff; regs[0x19] = (g >> 8) & 0xff;
        regs[0x1a] = b & 0xff; regs[0x1b] = (b >> 8) & 0xff;
        const out = [];
        for (let i = 0; i < count; i++) out.push(regs[(rReg + i) & 0x1f]);
        return out;
      }
      if (vl) {
        const distMm = Math.max(0, Math.min(8190, Math.round(Number(vl.runtimeState?.distance ?? vl.props?.distance ?? 100))));
        const regs = new Uint8Array(256);
        regs[0xc0] = 0xee;
        regs[0xc1] = 0xaa;
        regs[0xc2] = 0x10;
        regs[0x13] = 0x07;
        regs[0x14] = 0x58;
        regs[0x1e] = (distMm >> 8) & 0xff;
        regs[0x1f] = distMm & 0xff;
        const out = [];
        for (let i = 0; i < count; i++) out.push(regs[(reg + i) & 0xff]);
        return out;
      }
      return null;
    }

    // 0x60 / 0x61: TEA5767 or MCP4725
    if (addr === 0x60 || addr === 0x61) {
      const radio = addr === 0x60 ? this._findByType(['tea5767'], addr) : null;
      if (radio) {
        const rs = radio.runtimeState || {};
        const freqMHz = Number(rs.frequency ?? radio.props?.frequency ?? 98.3);
        const pll = Math.round(4 * (freqMHz * 1e6 + 225000) / 32768) & 0x3fff;
        const ready = rs.powered !== false;
        const sig = Math.max(0, Math.min(15, Number(rs.signalLevel ?? 14)));
        const stereo = Boolean(rs.stereo);
        return [
          (ready ? 0x80 : 0x00) | ((pll >> 8) & 0x3f),
          pll & 0xff,
          (stereo ? 0x80 : 0x00) | (sig >= 8 ? 0x36 : 0x18),
          ((sig & 0x0f) << 4) | 0x02,
          0x00,
        ].slice(0, count);
      }
      const dac = this._findByType(['ic_mcp4725'], addr) || this._findByType(['ic_mcp4725'], null);
      if (dac) {
        const code = Math.max(0, Math.min(4095, Number(dac.runtimeState?.code ?? dac.props?.dacValue ?? 0)));
        const hi = (code >> 4) & 0xff;
        const lo = (code & 0x0f) << 4;
        return [0x80, hi, lo, hi, lo].slice(0, count);
      }
      return null;
    }

    // 0x63 / 0x11 / 0x3E: FM Transmitter
    if (addr === 0x63 || addr === 0x11 || addr === 0x3e) {
      const tx = this._findByType(['fm_transmitter'], null);
      if (!tx) return null;
      const rs = tx.runtimeState || {};
      const freq10k = Math.round(Number(rs.frequency ?? tx.props?.frequency ?? 96.0) * 100);
      if (addr === 0x3e) return [rs._ktReg0 || 0, rs._ktReg1 || 0].slice(0, count);
      const dbuv = Number(rs.txPower ?? tx.props?.txPower ?? 115) & 0xff;
      return [0x80, 0x00, (freq10k >> 8) & 0xff, freq10k & 0xff, 0x00, 0x01, 0x02, dbuv].slice(0, count);
    }

    return null;
  }

  /**
   * Bind directly to an avr8js AVRTWI instance.
   */
  attachAvrTwi(twi) {
    const flushPendingTx = () => {
      if (this._txAddr !== null && this._txBuf.length > 0) {
        this.writeBlock(this._txAddr, this._txBuf);
      }
      this._txAddr = null;
      this._txBuf = [];
    };

    twi.eventHandler = {
      start: () => {
        flushPendingTx();
        twi.completeStart();
      },
      stop: () => {
        flushPendingTx();
        this._rxQueue = [];
        twi.completeStop();
      },
      connectToSlave: (addr, write) => {
        const cleanAddr = addr & 0x7f;
        const ok = this.hasSlave(cleanAddr);
        if (ok) {
          if (write) {
            this._txAddr = cleanAddr;
            this._txBuf = [];
          } else {
            this._rxQueue = this.readBlock(cleanAddr, 64) || [];
          }
        } else {
          this._txAddr = null;
          this._txBuf = [];
          this._rxQueue = [];
        }
        twi.completeConnect(ok);
      },
      writeByte: (value) => {
        if (this._txAddr !== null) {
          this._txBuf.push(value & 0xff);
          twi.completeWrite(true);
        } else {
          twi.completeWrite(false);
        }
      },
      readByte: () => {
        const next = this._rxQueue.length > 0 ? this._rxQueue.shift() : 0xff;
        twi.completeRead(next & 0xff);
      },
    };
  }
}
