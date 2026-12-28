/**
 * Frontend runner for real ESP32 / S3 / C3 firmware executing inside server-side QEMU (/ws/esp32).
 */
import { createLcdDecoders } from './hd44780Decoder.js';

export function mapEsp32PinMode(modeNum) {
  const mode = Number(modeNum) || 0;
  if ((mode & 0x02) !== 0) return 'OUTPUT';
  if (mode === 0x05) return 'INPUT_PULLUP';
  if (mode === 0x09) return 'INPUT_PULLDOWN';
  return 'INPUT';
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
    this._pinLevels = new Map();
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
        const pinKey = `pin_${msg.pin}`;
        if (sim?.pinModes) {
          sim.pinModes[pinKey] = mapEsp32PinMode(msg.mode);
        }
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
