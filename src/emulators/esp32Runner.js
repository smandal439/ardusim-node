/**
 * Frontend runner for real ESP32 / S3 / C3 firmware executing inside server-side QEMU (/ws/esp32).
 */
import { createLcdDecoders } from './hd44780Decoder.js';
import { I2cDeviceHub } from './i2cDevices.js';
import { createTm1637Decoders } from './protocolDecoders.js';

export function mapEsp32PinMode(modeNum) {
  const mode = Number(modeNum) || 0;
  if ((mode & 0x02) !== 0) return 'OUTPUT';
  if (mode === 0x05) return 'INPUT_PULLUP';
  if (mode === 0x09) return 'INPUT_PULLDOWN';
  return 'INPUT';
}

function parseHexBytes(hexStr) {
  const clean = String(hexStr || '').replace(/[^0-9a-fA-F]/g, '');
  const out = [];
  for (let i = 0; i + 1 < clean.length; i += 2) {
    out.push(Number.parseInt(clean.slice(i, i + 2), 16));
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
    this.canvas = options.canvas || (typeof window !== 'undefined' ? window.CircuitCanvas : null);
    this.wsFactory = options.WebSocket || globalThis.WebSocket;
    this.wsUrl = options.wsUrl || this._defaultWsUrl();

    this._ws = null;
    this._disposed = false;
    this._doneResolve = null;
    this._doneReject = null;
    this._syncTimer = null;
    this._lastSentDigital = new Map();
    this._lastSentAdc = new Map();
    this._lastSentPulse = new Map();
    this._lcdDecoders = createLcdDecoders(sim);
    this._tm1637Decoders = createTm1637Decoders(this.canvas);
    this._i2cHub = new I2cDeviceHub(sim, {
      getComponents: options.getComponents,
      getLcdConnections: options.getLcdConnections,
      getI2cLcdConnections: options.getI2cLcdConnections,
      emit: options.emit,
    });
    this._pinLevels = new Map();
    this._pinOutputModes = new Map();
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

    const cc = this.canvas || (typeof window !== 'undefined' ? window.CircuitCanvas : null);
    const hasCanvasComps = Boolean(cc && Array.isArray(cc.components) && cc.components.length > 0);

    // Sync HC-SR04 echo durations for wrapped pulseIn()
    if (hasCanvasComps && typeof cc._getConnectedPinNum === 'function') {
      for (const comp of cc.components) {
        if (!comp || comp.type !== 'hcsr04') continue;
        const echoPin = cc._getConnectedPinNum(comp.id, 'echo');
        if (!Number.isInteger(echoPin) || echoPin < 0 || echoPin >= 49) continue;
        const dist = Number(comp.runtimeState?.distance ?? comp.props?.distance ?? 20) || 20;
        const echoUs = Math.max(116, Math.round(dist * 58));
        if (this._lastSentPulse.get(echoPin) !== echoUs) {
          this._lastSentPulse.set(echoPin, echoUs);
          this._ws.send(JSON.stringify({ type: 'pulse-in', pin: echoPin, us: echoUs }));
        }
      }
    }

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

      // Canvas analog components write 10-bit 0..1023; scale up to ESP32 12-bit 0..4095
      const scaled = (hasCanvasComps && num >= 0 && num <= 1023)
        ? Math.round((num / 1023) * 4095)
        : Math.round(num);
      const adcVal = Math.max(0, Math.min(4095, scaled));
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
        this._i2cHub.writeBlock(addr, bytes);
        break;
      }
      case 'i2c-read': {
        const addr = Number(msg.addr);
        const reg = Number(msg.reg);
        const len = Math.max(0, Math.min(64, Number(msg.len) || 0));
        if (this._ws && this._ws.readyState === 1) {
          const bytes = len > 0 ? this._i2cHub.readBlock(addr, len, Number.isFinite(reg) ? reg : null) : null;
          if (Array.isArray(bytes) && bytes.length > 0) {
            const hex = bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0').toUpperCase()).join('');
            this._ws.send(JSON.stringify({ type: 'i2c-read-res', data: hex }));
          } else {
            this._ws.send(JSON.stringify({ type: 'i2c-read-res', error: true }));
          }
        }
        break;
      }
      case 'pwm': {
        const pinKey = `pin_${msg.pin}`;
        const val = Math.max(0, Math.min(255, Number(msg.value) || 0));
        if (sim?.pinModes) sim.pinModes[pinKey] = 'PWM';
        if (sim?.pinStates) {
          sim.pinStates[pinKey] = val;
          sim._emitPinChange?.(pinKey, val);
        }
        break;
      }
      case 'servo': {
        const pinKey = `pin_${msg.pin}`;
        const angle = Math.max(0, Math.min(180, Math.round(Number(msg.angle) || 0)));
        const pwmEquiv = Math.round((angle / 180) * 255);
        if (sim) {
          sim._servoAngles = sim._servoAngles || {};
          sim._servoAngles[pinKey] = angle;
          if (sim.pinModes) sim.pinModes[pinKey] = 'PWM';
          if (sim.pinStates) {
            sim.pinStates[pinKey] = pwmEquiv;
            sim._emitPinChange?.(pinKey, pwmEquiv);
          }
        }
        break;
      }
      case 'tone': {
        const pinKey = `pin_${msg.pin}`;
        const freq = Math.max(0, Math.round(Number(msg.freq) || 0));
        if (sim) {
          sim._pinFrequencies = sim._pinFrequencies || {};
          sim._pinFrequencies[pinKey] = freq;
          if (sim.pinModes) sim.pinModes[pinKey] = freq > 0 ? 'PWM' : 'OUTPUT';
          const val = freq > 0 ? 128 : 0;
          if (sim.pinStates) {
            sim.pinStates[pinKey] = val;
            sim._emitPinChange?.(pinKey, val);
          }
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
        this._syncInputsFromSim();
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
