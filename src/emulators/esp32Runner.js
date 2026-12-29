/**
 * Frontend runner for real ESP32 / S3 / C3 firmware executing inside server-side QEMU (/ws/esp32).
 */
import { createI2cLcdDecoders, createLcdDecoders } from './hd44780Decoder.js';

export function mapEsp32PinMode(modeNum) {
  const mode = Number(modeNum) || 0;
  if ((mode & 0x02) !== 0) return 'OUTPUT';
  if (mode === 0x05) return 'INPUT_PULLUP';
  if (mode === 0x09) return 'INPUT_PULLDOWN';
  return 'INPUT';
}

function toBcd(val) {
  const v = Math.max(0, Math.min(99, Math.floor(Number(val) || 0)));
  return ((Math.floor(v / 10) & 0x0f) << 4) | (v % 10);
}

function fromBcd(bcd) {
  return ((bcd >> 4) & 0x0f) * 10 + (bcd & 0x0f);
}

function parseHexBytes(hexStr) {
  const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '');
  const out = [];
  for (let i = 0; i + 1 < clean.length; i += 2) {
    out.push(Number.parseInt(clean.slice(i, i + 2), 16));
  }
  return out;
}

class Tm1637ProtocolDecoder {
  constructor(comp, clkPin, dioPin) {
    this.comp = comp;
    this.clkPin = clkPin;
    this.dioPin = dioPin;
    this.prevClk = 1;
    this.prevDio = 1;
    this.active = false;
    this.bitCount = 0;
    this.curByte = 0;
    this.bytes = [];
    this.digits = [0, 0, 0, 0];
    this.colon = 0;
    this.brightness = 7;
    this.on = true;
  }

  _pushState() {
    if (!this.comp) return;
    if (!this.comp.runtimeState) this.comp.runtimeState = {};
    this.comp.runtimeState.digits = this.digits.slice();
    this.comp.runtimeState.colon = this.colon;
    this.comp.runtimeState.brightness = this.brightness;
    this.comp.runtimeState.on = this.on;
  }

  _commitFrame() {
    if (this.bytes.length === 0) return;
    const cmd = this.bytes[0];
    if ((cmd & 0xc0) === 0xc0) {
      const startAddr = cmd & 0x03;
      for (let i = 1; i < this.bytes.length; i++) {
        this.digits[(startAddr + i - 1) & 0x03] = this.bytes[i] & 0xff;
      }
      this.colon = (this.digits[1] & 0x80) !== 0 ? 1 : 0;
      this._pushState();
    } else if ((cmd & 0x80) === 0x80) {
      this.on = (cmd & 0x08) !== 0;
      this.brightness = cmd & 0x07;
      this._pushState();
    }
  }

  update(clk, dio) {
    const c = clk ? 1 : 0;
    const d = dio ? 1 : 0;
    if (c === 1 && this.prevClk === 1 && this.prevDio === 1 && d === 0) {
      this.active = true;
      this.bitCount = 0;
      this.curByte = 0;
      this.bytes = [];
    } else if (c === 1 && this.prevClk === 1 && this.prevDio === 0 && d === 1) {
      if (this.active) this._commitFrame();
      this.active = false;
    } else if (this.active && this.prevClk === 0 && c === 1) {
      if (this.bitCount < 8) {
        if (d) this.curByte |= (1 << this.bitCount);
        this.bitCount++;
      } else {
        this.bytes.push(this.curByte & 0xff);
        this.curByte = 0;
        this.bitCount = 0;
      }
    }
    this.prevClk = c;
    this.prevDio = d;
  }
}

function createTm1637Decoders() {
  const cc = typeof window !== 'undefined' ? window.CircuitCanvas : null;
  if (!cc || !Array.isArray(cc.components) || typeof cc._getConnectedPinNum !== 'function') return [];
  const out = [];
  for (const comp of cc.components) {
    if (!comp || comp.type !== 'tm1637') continue;
    let clk = null;
    let dio = null;
    try { clk = Number(cc._getConnectedPinNum(comp.id, 'CLK')); } catch { clk = null; }
    try { dio = Number(cc._getConnectedPinNum(comp.id, 'DIO')); } catch { dio = null; }
    if (Number.isInteger(clk) && Number.isInteger(dio)) {
      out.push(new Tm1637ProtocolDecoder(comp, clk, dio));
    }
  }
  return out;
}

export class Esp32QemuRunner {
  constructor(firmwareInfo, sim, options = {}) {
    this.firmwareInfo = firmwareInfo || {};
    this.flashId = this.firmwareInfo.flashId || null;
    this.flashBase64 = this.firmwareInfo.flashBase64 || null;
    this.board = this.firmwareInfo.board || sim?.board || 'esp32_devkit_v1';
    this.flashBytes = this.firmwareInfo.flashBytes || 4 * 1024 * 1024;
    this.sim = sim;
    this.wsFactory = options.WebSocket || globalThis.WebSocket;
    this.wsUrl = options.wsUrl || this._defaultWsUrl();

    this._ws = null;
    this._disposed = false;
    this._doneResolve = null;
    this._doneReject = null;
    this._syncTimer = null;
    this._lastSentDigital = new Map();
    this._lastSentAdc = new Map();
    this._lcdDecoders = createLcdDecoders(sim);
    this._i2cLcds = createI2cLcdDecoders(sim);
    this._tm1637Decoders = createTm1637Decoders();
    this._pinLevels = new Map();
    this._pinOutputModes = new Map();
    this._ds3231Fallback = {
      second: 0, minute: 0, hour: 12, day: 1, month: 1, year: 26,
      temperature: 25.0, control: 0x1c, status: 0x00,
    };
  }

  _findDs3231() {
    const cc = typeof window !== 'undefined' ? window.CircuitCanvas : null;
    if (!cc || !Array.isArray(cc.components)) return null;
    return cc.components.find((c) => c && c.type === 'ds3231') || null;
  }

  _readDs3231Registers(reg, len) {
    const comp = this._findDs3231();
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
    const tempQ = Math.round(Number(tempC) * 4);
    const tempRaw = tempQ * 64;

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

    let hex = '';
    for (let i = 0; i < len; i++) {
      const idx = (reg + i) % 19;
      hex += regs[idx].toString(16).padStart(2, '0').toUpperCase();
    }
    return hex;
  }

  _writeDs3231Registers(bytes) {
    if (!bytes || bytes.length <= 1) return;
    const comp = this._findDs3231();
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

  _getOpenDrainLevel(pinNum) {
    const isOut = this._pinOutputModes.get(pinNum);
    if (isOut) return this._pinLevels.get(pinNum) ?? 0;
    return 1;
  }

  _updateTm1637Pin(pinNum) {
    if (!this._tm1637Decoders || this._tm1637Decoders.length === 0) return;
    for (const dec of this._tm1637Decoders) {
      if (pinNum !== dec.clkPin && pinNum !== dec.dioPin) continue;
      dec.update(this._getOpenDrainLevel(dec.clkPin), this._getOpenDrainLevel(dec.dioPin));
    }
  }

  _defaultWsUrl() {
    if (typeof window !== 'undefined' && window.location && window.location.host) {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}/ws/esp32`;
    }
    return 'ws://localhost/ws/esp32';
  }

  sendSerial(text) {
    if (typeof text !== 'string' || !text) return;
    if (this._ws && this._ws.readyState === 1) {
      this._ws.send(JSON.stringify({ type: 'serial-in', text }));
    }
  }

  _syncInputsFromSim() {
    const sim = this.sim;
    if (!sim || !this._ws || this._ws.readyState !== 1) return;

    for (let pin = 0; pin < 49; pin++) {
      const pinKey = `pin_${pin}`;
      const mode = sim.pinModes?.[pinKey];
      if (mode === 'OUTPUT') continue;

      const override = sim._hmiOverrides?.[pinKey];
      const raw = override !== undefined ? override : sim.pinStates?.[pinKey];
      if (raw === undefined || raw === null) continue;

      const num = Number(raw);
      if (!Number.isFinite(num)) continue;

      const digitalVal = num > 0 ? 1 : 0;
      if (this._lastSentDigital.get(pin) !== digitalVal) {
        this._lastSentDigital.set(pin, digitalVal);
        this._ws.send(JSON.stringify({ type: 'pin-in', pin, value: digitalVal }));
      }

      const adcVal = Math.max(0, Math.min(4095, Math.round(num)));
      if (this._lastSentAdc.get(pin) !== adcVal) {
        this._lastSentAdc.set(pin, adcVal);
        this._ws.send(JSON.stringify({ type: 'adc-in', pin, value: adcVal }));
      }
    }
  }

  _handleMessage(rawData) {
    let msg;
    try {
      msg = JSON.parse(typeof rawData === 'string' ? rawData : String(rawData));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const sim = this.sim;

    switch (msg.type) {
      case 'serial':
        if (typeof msg.text === 'string' && sim?._serialLog) {
          sim._serialLog(msg.text, 'output');
        }
        break;
      case 'pinMode': {
        const pinNum = Number(msg.pin);
        const pinKey = `pin_${msg.pin}`;
        const isOut = (Number(msg.mode) & 0x02) !== 0;
        this._pinOutputModes.set(pinNum, isOut);
        if (sim?.pinModes) {
          sim.pinModes[pinKey] = mapEsp32PinMode(msg.mode);
        }
        this._updateTm1637Pin(pinNum);
        break;
      }
      case 'pin': {
        const pinNum = Number(msg.pin);
        const pinKey = `pin_${msg.pin}`;
        const val = msg.value ? 1 : 0;
        this._pinLevels.set(pinNum, val);
        if (sim?.pinStates) {
          sim.pinStates[pinKey] = val;
          sim._emitPinChange?.(pinKey, val);
        }
        for (const item of this._lcdDecoders) {
          if (!item.watchedPins.has(pinNum)) continue;
          const p = item.pins;
          item.decoder.update({
            rs: this._pinLevels.get(p.rs) || 0,
            en: this._pinLevels.get(p.en) || 0,
            d4: this._pinLevels.get(p.d4) || 0,
            d5: this._pinLevels.get(p.d5) || 0,
            d6: this._pinLevels.get(p.d6) || 0,
            d7: this._pinLevels.get(p.d7) || 0,
          });
        }
        this._updateTm1637Pin(pinNum);
        break;
      }
      case 'i2c-write': {
        const addr = Number(msg.addr);
        const bytes = parseHexBytes(msg.data);
        const lcdItem = this._i2cLcds?.get(addr);
        if (lcdItem) {
          for (const b of bytes) lcdItem.writePcf8574(b);
        } else if (addr === 0x68) {
          this._writeDs3231Registers(bytes);
        }
        break;
      }
      case 'i2c-read': {
        const addr = Number(msg.addr);
        const reg = Number(msg.reg) || 0;
        const len = Math.max(0, Math.min(64, Number(msg.len) || 0));
        if (this._ws && this._ws.readyState === 1) {
          if (addr === 0x68 && len > 0) {
            const cc = typeof window !== 'undefined' ? window.CircuitCanvas : null;
            const hasCanvasComps = Boolean(cc && Array.isArray(cc.components) && cc.components.length > 0);
            if (!hasCanvasComps || this._findDs3231()) {
              this._ws.send(JSON.stringify({
                type: 'i2c-read-res',
                data: this._readDs3231Registers(reg, len),
              }));
              break;
            }
          }
          this._ws.send(JSON.stringify({ type: 'i2c-read-res', error: true }));
        }
        break;
      }
      case 'pwm': {
        const pinKey = `pin_${msg.pin}`;
        const val = Math.max(0, Math.min(255, Number(msg.value) || 0));
        if (sim?.pinStates) {
          sim.pinStates[pinKey] = val;
          sim._emitPinChange?.(pinKey, val);
        }
        break;
      }
      case 'stopped':
        this._finish();
        break;
      case 'exit':
        if (!this._disposed && msg.error) {
          this._finish(new Error(msg.error));
        } else {
          this._finish();
        }
        break;
      case 'error':
        this._finish(new Error(msg.error || 'ESP32 QEMU execution error'));
        break;
      default:
        break;
    }
  }

  _finish(err) {
    if (this._syncTimer) {
      clearInterval(this._syncTimer);
      this._syncTimer = null;
    }
    const resolve = this._doneResolve;
    const reject = this._doneReject;
    this._doneResolve = null;
    this._doneReject = null;
    if (err && !this._disposed && reject) {
      reject(err);
    } else if (resolve) {
      resolve();
    }
  }

  run(isActiveFn = () => true) {
    if (this._disposed || !isActiveFn()) return Promise.resolve();
    if (typeof this.wsFactory !== 'function') {
      return Promise.reject(new Error('WebSocket client unavailable in this environment'));
    }

    return new Promise((resolve, reject) => {
      this._doneResolve = resolve;
      this._doneReject = reject;

      let ws;
      try {
        ws = new this.wsFactory(this.wsUrl);
      } catch (err) {
        this._finish(err);
        return;
      }
      this._ws = ws;

      let lastTickMs = performance.now();

      const onOpen = () => {
        if (this._disposed || !isActiveFn()) {
          this.dispose();
          return;
        }
        ws.send(JSON.stringify({
          type: 'start',
          board: this.board,
          flashId: this.flashId,
          flashBase64: this.flashBase64,
        }));
        lastTickMs = performance.now();
        this._syncTimer = setInterval(() => {
          if (this._disposed || !isActiveFn()) {
            this.dispose();
            return;
          }
          const now = performance.now();
          const dt = Math.max(0, now - lastTickMs);
          lastTickMs = now;
          if (this.sim && !this.sim.isPaused) {
            this.sim.simTime += dt;
            this.sim._loopCount++;
          }
          this._syncInputsFromSim();
        }, 40);
      };

      const onMessage = (evt) => {
        this._handleMessage(evt?.data ?? evt);
      };

      const onError = () => {
        if (!this._disposed) {
          this._finish(new Error('Lost connection to /ws/esp32 QEMU bridge'));
        }
      };

      const onClose = () => {
        this._finish();
      };

      if (typeof ws.addEventListener === 'function') {
        ws.addEventListener('open', onOpen);
        ws.addEventListener('message', onMessage);
        ws.addEventListener('error', onError);
        ws.addEventListener('close', onClose);
      } else {
        ws.onopen = onOpen;
        ws.onmessage = onMessage;
        ws.onerror = onError;
        ws.onclose = onClose;
      }
    });
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._syncTimer) {
      clearInterval(this._syncTimer);
      this._syncTimer = null;
    }
    const ws = this._ws;
    this._ws = null;
    if (ws) {
      try {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'stop' }));
        }
      } catch { /* ignore */ }
      try { ws.close(); } catch { /* ignore */ }
    }
    this._finish();
  }
}
