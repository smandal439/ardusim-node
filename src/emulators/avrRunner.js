/**
 * ATmega328P (Arduino Uno / Nano / Ardu-PLC) firmware runner powered by avr8js.
 */
import {
  AVRADC,
  AVREEPROM,
  AVRIOPort,
  AVRSPI,
  AVRTimer,
  AVRTWI,
  AVRUSART,
  CPU,
  EEPROMMemoryBackend,
  PinState,
  adcConfig,
  avrInstruction,
  eepromConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
} from 'avr8js';
import { createLcdDecoders } from './hd44780Decoder.js';
import { I2cDeviceHub } from './i2cDevices.js';
import { parseIntelHex } from './intelHex.js';
import {
  DhtProtocolResponder,
  Ds18b20OneWireResponder,
  HcSr04Responder,
  Hx711ProtocolResponder,
  Max6675BitBangResponder,
  Max7219BitBangDecoder,
  SpiDeviceRouter,
  Ws2812Decoder,
  createTm1637Decoders,
} from './protocolDecoders.js';

export const AVR_CLOCK_HZ = 16_000_000;
const FLASH_BYTES = 0x8000; // 32 KB ATmega328P flash
const STANDARD_BAUDS = [
  300, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 38400, 57600, 115200, 230400, 250000, 500000, 1000000,
];

export function snapStandardBaud(rawBaud) {
  if (!Number.isFinite(rawBaud) || rawBaud <= 0) return null;
  for (const std of STANDARD_BAUDS) {
    if (Math.abs(rawBaud - std) / std <= 0.035) {
      return std;
    }
  }
  return Math.round(rawBaud);
}

let _sharedYieldQueue = null;
let _sharedYieldChannel = null;

function yieldMacrotask() {
  if (typeof globalThis.setImmediate === 'function') {
    return new Promise((resolve) => globalThis.setImmediate(resolve));
  }
  if (typeof MessageChannel !== 'undefined') {
    if (!_sharedYieldChannel) {
      _sharedYieldQueue = [];
      _sharedYieldChannel = new MessageChannel();
      _sharedYieldChannel.port1.onmessage = () => {
        const q = _sharedYieldQueue.splice(0);
        for (const fn of q) fn();
      };
      if (typeof _sharedYieldChannel.port1.unref === 'function') {
        _sharedYieldChannel.port1.unref();
      }
      if (typeof _sharedYieldChannel.port2.unref === 'function') {
        _sharedYieldChannel.port2.unref();
      }
    }
    return new Promise((resolve) => {
      _sharedYieldQueue.push(resolve);
      _sharedYieldChannel.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function yieldFrame() {
  if (typeof requestAnimationFrame === 'function') {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }
  return new Promise((resolve) => setTimeout(resolve, 4));
}

const PORT_DEFS = [
  // Port D: bits 0..7 -> D0..D7
  { key: 'D', config: portDConfig, basePin: 0, maxBit: 7 },
  // Port B: bits 0..5 -> D8..D13
  { key: 'B', config: portBConfig, basePin: 8, maxBit: 5 },
  // Port C: bits 0..5 -> A0..A5 (pin_14..pin_19)
  { key: 'C', config: portCConfig, basePin: 14, maxBit: 5 },
];

function getPortBitForPin(pinNum) {
  if (pinNum >= 0 && pinNum <= 7) return { portKey: 'D', bit: pinNum };
  if (pinNum >= 8 && pinNum <= 13) return { portKey: 'B', bit: pinNum - 8 };
  if (pinNum >= 14 && pinNum <= 19) return { portKey: 'C', bit: pinNum - 14 };
  return null;
}

export class AvrFirmwareRunner {
  constructor(hexText, sim, options = {}) {
    const { progMem, byteCount } = parseIntelHex(hexText, FLASH_BYTES);
    this.byteCount = byteCount;
    this.sim = sim;
    this.clockHz = options.clockHz || AVR_CLOCK_HZ;
    this.canvas = options.canvas || (typeof window !== 'undefined' ? window.CircuitCanvas : null);

    this.cpu = new CPU(progMem);
    this.portD = new AVRIOPort(this.cpu, portDConfig);
    this.portB = new AVRIOPort(this.cpu, portBConfig);
    this.portC = new AVRIOPort(this.cpu, portCConfig);
    this.ports = { D: this.portD, B: this.portB, C: this.portC };

    this.timer0 = new AVRTimer(this.cpu, timer0Config);
    this.timer1 = new AVRTimer(this.cpu, timer1Config);
    this.timer2 = new AVRTimer(this.cpu, timer2Config);
    this.usart = new AVRUSART(this.cpu, usart0Config, this.clockHz);
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.twi = new AVRTWI(this.cpu, twiConfig, this.clockHz);
    this.spi = new AVRSPI(this.cpu, spiConfig, this.clockHz);
    this.eeprom = new AVREEPROM(this.cpu, new EEPROMMemoryBackend(1024), eepromConfig);

    this._serialRxQueue = [];
    this._pinModeCache = new Map();
    this._pinTrack = new Map(); // pinKey -> { highCycles, lastCycle, currentBit, transitions, riseCycle, lastServoAngle, lastServoCycle }
    this._lcdDecoders = createLcdDecoders(sim);
    this._tm1637Decoders = createTm1637Decoders(this.canvas);
    this._i2cHub = new I2cDeviceHub(sim, {
      getComponents: options.getComponents,
      getLcdConnections: options.getLcdConnections,
      getI2cLcdConnections: options.getI2cLcdConnections,
      emit: options.emit,
    });
    this._disposed = false;

    this._dhtResponders = [];
    this._ds18b20Responders = [];
    this._hcsr04Responders = [];
    this._ws2812Decoders = [];
    this._max7219Decoders = [];
    this._hx711Responders = [];
    this._max6675Responders = [];
    this._hasActiveTimedResponders = false;
    this._managedInputPins = new Set();

    this._initCanvasPeripherals(options);
    this._bindPeripherals();
  }

  _getComponents() {
    if (Array.isArray(this._customComponents)) return this._customComponents;
    return (this.canvas && Array.isArray(this.canvas.components)) ? this.canvas.components : [];
  }

  _getConnectedPinNum(instId, pinId) {
    if (this.canvas && typeof this.canvas._getConnectedPinNum === 'function') {
      return this.canvas._getConnectedPinNum(instId, pinId);
    }
    return null;
  }

  _initCanvasPeripherals(options) {
    if (Array.isArray(options.components)) {
      this._customComponents = options.components;
    }
    const emitEvent = (type, data) => {
      if (typeof options.emit === 'function') options.emit(type, data);
      else if (typeof this.sim?._emitEvent === 'function') this.sim._emitEvent(type, data);
      else if (typeof this.sim?.onEvent === 'function') this.sim.onEvent(type, data);
    };

    this.spiRouter = new SpiDeviceRouter(
      () => this._getComponents(),
      (id, pid) => this._getConnectedPinNum(id, pid),
      (pn) => this._readPinBit(pn),
    );

    const comps = this._getComponents();
    for (const comp of comps) {
      if (!comp) continue;
      if (comp.type === 'dht11' || comp.type === 'dht22') {
        const pin = this._getConnectedPinNum(comp.id, 'data');
        if (Number.isInteger(pin)) {
          this._dhtResponders.push(new DhtProtocolResponder(comp, pin, this.clockHz));
          this._managedInputPins.add(pin);
        }
      } else if (comp.type === 'ds18b20') {
        const pin = this._getConnectedPinNum(comp.id, 'data');
        if (Number.isInteger(pin)) {
          this._ds18b20Responders.push(new Ds18b20OneWireResponder(comp, pin, this.clockHz));
          this._managedInputPins.add(pin);
        }
      } else if (comp.type === 'hcsr04') {
        const trig = this._getConnectedPinNum(comp.id, 'trig');
        const echo = this._getConnectedPinNum(comp.id, 'echo');
        if (Number.isInteger(trig) && Number.isInteger(echo)) {
          this._hcsr04Responders.push(new HcSr04Responder(comp, trig, echo, this.clockHz));
          this._managedInputPins.add(echo);
        }
      } else if (comp.type === 'neopixel' || comp.type === 'neopixel_strip' || comp.type === 'neopixel_ring' || comp.type === 'neopixel_8x8_matrix') {
        const pinId = comp.type === 'neopixel' ? 'DOUT' : 'DIN';
        const pin = this._getConnectedPinNum(comp.id, pinId);
        if (Number.isInteger(pin)) {
          this._ws2812Decoders.push(new Ws2812Decoder({
            pin,
            clockHz: this.clockHz,
            onFrame: ({ leds, brightness }) => emitEvent('fastled_show', { leds, brightness }),
          }));
        }
      } else if (comp.type === 'max7219') {
        const din = this._getConnectedPinNum(comp.id, 'DIN');
        const cs = this._getConnectedPinNum(comp.id, 'CS');
        const clk = this._getConnectedPinNum(comp.id, 'CLK');
        if (Number.isInteger(din) && Number.isInteger(cs) && Number.isInteger(clk)) {
          this._max7219Decoders.push(new Max7219BitBangDecoder(comp, din, cs, clk));
        }
      } else if (comp.type === 'hx711') {
        const dt = this._getConnectedPinNum(comp.id, 'DT');
        const sck = this._getConnectedPinNum(comp.id, 'SCK');
        if (Number.isInteger(dt) && Number.isInteger(sck)) {
          this._hx711Responders.push(new Hx711ProtocolResponder(comp, dt, sck, () => this._getComponents()));
          this._managedInputPins.add(dt);
        }
      } else if (comp.type === 'max6675') {
        const cs = this._getConnectedPinNum(comp.id, 'CS');
        const clk = this._getConnectedPinNum(comp.id, 'CLK');
        const doPin = this._getConnectedPinNum(comp.id, 'DO');
        if (Number.isInteger(cs) && Number.isInteger(clk) && Number.isInteger(doPin)) {
          this._max6675Responders.push(new Max6675BitBangResponder(comp, cs, clk, doPin));
          this._managedInputPins.add(doPin);
        }
      }
    }

    this._hasActiveTimedResponders = (
      this._dhtResponders.length > 0 ||
      this._ds18b20Responders.length > 0 ||
      this._hcsr04Responders.length > 0
    );
  }

  _readPinBit(pinNum) {
    if (pinNum >= 0 && pinNum <= 7) {
      return this.portD.pinState(pinNum) === PinState.High ? 1 : 0;
    }
    if (pinNum >= 8 && pinNum <= 13) {
      return this.portB.pinState(pinNum - 8) === PinState.High ? 1 : 0;
    }
    if (pinNum >= 14 && pinNum <= 19) {
      return this.portC.pinState(pinNum - 14) === PinState.High ? 1 : 0;
    }
    return 0;
  }

  _setExternalInputPin(pinNum, level) {
    const loc = getPortBitForPin(pinNum);
    if (!loc) return;
    const port = this.ports[loc.portKey];
    const st = port.pinState(loc.bit);
    if (st === PinState.Input || st === PinState.InputPullUp) {
      port.setPin(loc.bit, Boolean(level));
    }
  }

  _pollActiveResponders() {
    const nowCycle = this.cpu.cycles;
    for (const dht of this._dhtResponders) {
      this._setExternalInputPin(dht.pin, dht.samplePin(nowCycle));
    }
    for (const ow of this._ds18b20Responders) {
      this._setExternalInputPin(ow.pin, ow.samplePin(nowCycle));
    }
    for (const sr of this._hcsr04Responders) {
      this._setExternalInputPin(sr.echoPin, sr.sampleEcho(nowCycle));
    }
    for (const ws of this._ws2812Decoders) {
      ws.pollIdle(nowCycle);
    }
  }

  _pollLcdDecoders() {
    if (!this._lcdDecoders || this._lcdDecoders.length === 0) return;
    for (const item of this._lcdDecoders) {
      const p = item.pins;
      item.decoder.update({
        rs: this._readPinBit(p.rs),
        en: this._readPinBit(p.en),
        d4: this._readPinBit(p.d4),
        d5: this._readPinBit(p.d5),
        d6: this._readPinBit(p.d6),
        d7: this._readPinBit(p.d7),
      });
    }
  }

  _pollTm1637Decoders() {
    if (!this._tm1637Decoders || this._tm1637Decoders.length === 0) return;
    for (const dec of this._tm1637Decoders) {
      const cLoc = getPortBitForPin(dec.clkPin);
      const dLoc = getPortBitForPin(dec.dioPin);
      const cState = cLoc ? this.ports[cLoc.portKey].pinState(cLoc.bit) : PinState.Input;
      const dState = dLoc ? this.ports[dLoc.portKey].pinState(dLoc.bit) : PinState.Input;
      const clk = (cState === PinState.Low) ? 0 : 1;
      const dio = (dState === PinState.Low) ? 0 : 1;
      dec.update(clk, dio);
    }
  }

  _syncSerialBaud() {
    if (!this.sim) return;
    if (this.usart.txEnable || this.usart.rxEnable) {
      const snapped = snapStandardBaud(this.usart.baudRate);
      if (snapped) this.sim.serialBaud = snapped;
    }
  }

  _bindPeripherals() {
    const sim = this.sim;

    this.usart.onConfigurationChange = () => {
      this._syncSerialBaud();
    };

    this.usart.onByteTransmit = (byte) => {
      this._syncSerialBaud();
      const ch = String.fromCharCode(byte);
      if (sim && typeof sim._serialLog === 'function') {
        sim._serialLog(ch, 'data');
      }
    };

    this._i2cHub.attachAvrTwi(this.twi);

    this.spi.onByte = (value) => {
      const rx = this.spiRouter.transferByte(value);
      this.cpu.addClockEvent(() => this.spi.completeTransfer(rx), this.spi.transferCycles);
    };

    const cyclesPerUs = this.clockHz / 1_000_000;

    for (const def of PORT_DEFS) {
      const port = this.ports[def.key];
      port.addListener(() => {
        const nowCycle = this.cpu.cycles;
        for (let bit = 0; bit <= def.maxBit; bit++) {
          const pinNum = def.basePin + bit;
          const pinKey = `pin_${pinNum}`;
          const state = port.pinState(bit);
          const isOut = state === PinState.High || state === PinState.Low;
          const modeStr = isOut ? 'OUTPUT' : (state === PinState.InputPullUp ? 'INPUT_PULLUP' : 'INPUT');

          if (sim && this._pinModeCache.get(pinKey) !== modeStr) {
            this._pinModeCache.set(pinKey, modeStr);
            sim.pinModes[pinKey] = modeStr;
          }

          const bitVal = state === PinState.High ? 1 : 0;

          if (isOut) {
            let tr = this._pinTrack.get(pinKey);
            if (!tr) {
              tr = {
                highCycles: 0,
                lastCycle: nowCycle,
                currentBit: bitVal,
                transitions: 0,
                riseCycle: bitVal === 1 ? nowCycle : -1,
                prevRiseCycle: -1,
                lastServoAngle: null,
                lastServoCycle: -1,
              };
              this._pinTrack.set(pinKey, tr);
            } else if (tr.currentBit !== bitVal) {
              if (tr.currentBit === 1) {
                const highDur = Math.max(0, nowCycle - tr.lastCycle);
                tr.highCycles += highDur;
                const pulseDur = tr.riseCycle >= 0 ? Math.max(0, nowCycle - tr.riseCycle) : highDur;
                const highUs = pulseDur / cyclesPerUs;
                const periodUs = tr.prevRiseCycle >= 0 ? (tr.riseCycle - tr.prevRiseCycle) / cyclesPerUs : 0;
                if (highUs >= 450 && highUs <= 2600 && (periodUs === 0 || (periodUs >= 10_000 && periodUs <= 35_000))) {
                  if (periodUs >= 10_000) {
                    const angle = Math.max(0, Math.min(180, Math.round(((highUs - 544) / (2400 - 544)) * 180)));
                    tr.lastServoAngle = angle;
                    tr.lastServoCycle = nowCycle;
                    if (sim) {
                      sim._servoAngles = sim._servoAngles || {};
                      sim._servoAngles[pinKey] = angle;
                    }
                  }
                }
              } else {
                tr.prevRiseCycle = tr.riseCycle;
                tr.riseCycle = nowCycle;
              }
              tr.currentBit = bitVal;
              tr.lastCycle = nowCycle;
              tr.transitions++;
              if (sim && tr.transitions <= 2 && typeof sim._emitPinChange === 'function') {
                sim.pinStates[pinKey] = bitVal;
                sim._emitPinChange(pinKey, bitVal);
              }
            }
          }

          // Cycle-accurate responders/decoders watching specific pins
          for (const ws of this._ws2812Decoders) {
            if (ws.pin === pinNum) ws.onEdge(bitVal, nowCycle);
          }
          for (const dht of this._dhtResponders) {
            if (dht.pin === pinNum) {
              dht.onHostPin(isOut, bitVal, nowCycle);
              if (!isOut) this._setExternalInputPin(pinNum, dht.samplePin(nowCycle));
            }
          }
          for (const ow of this._ds18b20Responders) {
            if (ow.pin === pinNum) {
              ow.onHostPin(isOut, bitVal, nowCycle);
              if (!isOut) this._setExternalInputPin(pinNum, ow.samplePin(nowCycle));
            }
          }
          for (const sr of this._hcsr04Responders) {
            if (sr.trigPin === pinNum) sr.onTrigLevel(bitVal, nowCycle);
          }
          for (const hx of this._hx711Responders) {
            if (hx.sckPin === pinNum) {
              hx.onSckLevel(bitVal);
              this._setExternalInputPin(hx.dtPin, hx.sampleDt());
            }
          }
          for (const m6 of this._max6675Responders) {
            if (m6.csPin === pinNum || m6.clkPin === pinNum) {
              m6.update(this._readPinBit(m6.csPin), this._readPinBit(m6.clkPin));
              this._setExternalInputPin(m6.doPin, m6.sampleDo());
            }
          }
        }

        if (this._max7219Decoders.length > 0) {
          for (const m72 of this._max7219Decoders) {
            m72.update(
              this._readPinBit(m72.dinPin),
              this._readPinBit(m72.csPin),
              this._readPinBit(m72.clkPin),
            );
          }
        }

        this._pollLcdDecoders();
        this._pollTm1637Decoders();
      });
    }
  }

  sendSerial(text) {
    if (typeof text !== 'string') return;
    for (let i = 0; i < text.length; i++) {
      this._serialRxQueue.push(text.charCodeAt(i) & 0xff);
    }
  }

  _pumpSerialRx() {
    if (this._serialRxQueue.length > 0 && !this.usart.rxBusy) {
      const nextByte = this._serialRxQueue.shift();
      this.usart.writeByte(nextByte);
    }
  }

  syncInputsFromSim() {
    const sim = this.sim;
    if (!sim) return;

    for (const def of PORT_DEFS) {
      const port = this.ports[def.key];
      for (let bit = 0; bit <= def.maxBit; bit++) {
        const pinNum = def.basePin + bit;
        if (this._managedInputPins.has(pinNum)) continue;
        const pinKey = `pin_${pinNum}`;
        const state = port.pinState(bit);
        if (state === PinState.Input || state === PinState.InputPullUp) {
          const override = sim._hmiOverrides?.[pinKey];
          const raw = override !== undefined ? override : sim.pinStates?.[pinKey];
          if (raw !== undefined) {
            port.setPin(bit, Number(raw) > 0);
          } else {
            port.setPin(bit, state === PinState.InputPullUp);
          }
        }
      }
    }

    // Feed analog pins A0..A7 (pin_14..pin_21) into AVRADC channelValues (0..5 V)
    for (let ch = 0; ch < 8; ch++) {
      const pinKey = `pin_${14 + ch}`;
      const override = sim._hmiOverrides?.[pinKey];
      const raw = override !== undefined ? override : sim.pinStates?.[pinKey];
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        const clamped = Math.max(0, Math.min(1023, raw));
        this.adc.channelValues[ch] = (clamped / 1023) * 5.0;
      }
    }
  }

  _beginSlice() {
    const nowCycle = this.cpu.cycles;
    for (const tr of this._pinTrack.values()) {
      tr.highCycles = 0;
      tr.lastCycle = nowCycle;
      tr.transitions = 0;
    }
  }

  _finishSlice(sliceStartCycle) {
    const sim = this.sim;
    if (!sim) return;
    const endCycle = this.cpu.cycles;
    const totalCycles = Math.max(1, endCycle - sliceStartCycle);
    const sliceSec = totalCycles / this.clockHz;

    for (const def of PORT_DEFS) {
      const port = this.ports[def.key];
      for (let bit = 0; bit <= def.maxBit; bit++) {
        const pinKey = `pin_${def.basePin + bit}`;
        const state = port.pinState(bit);
        if (state !== PinState.High && state !== PinState.Low) {
          if (sim._pinFrequencies) sim._pinFrequencies[pinKey] = 0;
          continue;
        }

        const tr = this._pinTrack.get(pinKey);
        if (!tr) {
          const bitVal = state === PinState.High ? 1 : 0;
          if (sim.pinStates[pinKey] !== bitVal) {
            sim.pinStates[pinKey] = bitVal;
            sim._emitPinChange?.(pinKey, bitVal);
          }
          continue;
        }

        if (tr.currentBit === 1) {
          tr.highCycles += Math.max(0, endCycle - tr.lastCycle);
          tr.lastCycle = endCycle;
        }

        const isRecentServo = tr.lastServoAngle !== null && (endCycle - tr.lastServoCycle) <= (this.clockHz * 0.1);
        if (isRecentServo) {
          const pwmEquiv = Math.round((tr.lastServoAngle / 180) * 255);
          sim.pinModes[pinKey] = 'PWM';
          if (sim.pinStates[pinKey] !== pwmEquiv) {
            sim.pinStates[pinKey] = pwmEquiv;
            sim._emitPinChange?.(pinKey, pwmEquiv);
          }
          if (sim._pinFrequencies) sim._pinFrequencies[pinKey] = 0;
        } else if (tr.transitions > 1) {
          const ratio = tr.highCycles / totalCycles;
          const duty = Math.round(ratio * 255);
          const pwmVal = duty <= 0 ? 0 : (duty >= 255 ? 1 : Math.max(2, duty));
          sim.pinModes[pinKey] = 'PWM';
          if (sim.pinStates[pinKey] !== pwmVal) {
            sim.pinStates[pinKey] = pwmVal;
            sim._emitPinChange?.(pinKey, pwmVal);
          }
          if (tr.transitions >= 4 && ratio >= 0.25 && ratio <= 0.75 && sliceSec > 0) {
            sim._pinFrequencies = sim._pinFrequencies || {};
            sim._pinFrequencies[pinKey] = Math.round((tr.transitions / 2) / sliceSec);
          } else if (sim._pinFrequencies) {
            sim._pinFrequencies[pinKey] = 0;
          }
        } else {
          const bitVal = state === PinState.High ? 1 : 0;
          if (sim._pinFrequencies) sim._pinFrequencies[pinKey] = 0;
          if (sim.pinStates[pinKey] !== bitVal) {
            sim.pinStates[pinKey] = bitVal;
            sim._emitPinChange?.(pinKey, bitVal);
          }
        }
      }
    }

    for (const ws of this._ws2812Decoders) {
      ws.pollIdle(endCycle);
    }

    sim.simTime = Math.floor(endCycle / (this.clockHz / 1000));
  }

  /**
   * Execute a fixed number of AVR clock cycles synchronously.
   */
  stepCycles(cyclesToRun, maxWallMs = Infinity) {
    if (this._disposed || cyclesToRun <= 0) return 0;
    this.syncInputsFromSim();
    const startCycle = this.cpu.cycles;
    const targetCycle = startCycle + cyclesToRun;
    this._beginSlice();

    const startWall = maxWallMs < Infinity ? performance.now() : 0;
    let iter = 0;
    const hasTimed = this._hasActiveTimedResponders;

    while (this.cpu.cycles < targetCycle && !this._disposed) {
      avrInstruction(this.cpu);
      this.cpu.tick();
      iter++;
      if (hasTimed && (iter & 0x3f) === 0) {
        this._pollActiveResponders();
      }
      if ((iter & 0xfff) === 0) {
        this._pumpSerialRx();
        if (maxWallMs < Infinity && (performance.now() - startWall) >= maxWallMs) {
          break;
        }
      }
    }

    this._pumpSerialRx();
    this._finishSlice(startCycle);
    return this.cpu.cycles - startCycle;
  }

  /**
   * Real-time wall-clock paced execution loop.
   * Anchors target AVR cycles to wall time so delay(1000) runs at 1.0x real time.
   */
  async run(isActiveFn) {
    const cyclesPerMs = this.clockHz / 1000;
    let wallAnchor = performance.now();
    let cycleAnchor = this.cpu.cycles;
    let lastSpeed = Math.max(0.25, Math.min(10, Number(this.sim?.speed) || 1));

    while (!this._disposed && isActiveFn()) {
      if (this.sim?.isPaused) {
        await new Promise((resolve) => {
          if (this.sim) this.sim._resumeResolve = resolve;
          else setTimeout(resolve, 20);
        });
        wallAnchor = performance.now();
        cycleAnchor = this.cpu.cycles;
        continue;
      }

      const now = performance.now();
      const speed = Math.max(0.25, Math.min(10, Number(this.sim?.speed) || 1));
      if (speed !== lastSpeed) {
        wallAnchor = now;
        cycleAnchor = this.cpu.cycles;
        lastSpeed = speed;
      }

      const targetCycle = cycleAnchor + Math.floor(Math.max(0, now - wallAnchor) * cyclesPerMs * speed);
      let behindCycles = targetCycle - this.cpu.cycles;

      // Prevent massive catch-up bursts after long tab backgrounding
      const maxLagCycles = cyclesPerMs * 1000 * speed;
      if (behindCycles > maxLagCycles) {
        cycleAnchor = this.cpu.cycles;
        wallAnchor = now;
        behindCycles = cyclesPerMs * 16 * speed;
      }

      if (behindCycles >= 1000) {
        this.stepCycles(behindCycles, 14);
        if (this.sim) this.sim._loopCount++;
      }

      const postNow = performance.now();
      const postTarget = cycleAnchor + Math.floor(Math.max(0, postNow - wallAnchor) * cyclesPerMs * speed);
      const remaining = postTarget - this.cpu.cycles;

      if (remaining > cyclesPerMs * 2) {
        // Still catching up to wall clock: yield 1 zero-delay macrotask so UI/canvas stays responsive
        await yieldMacrotask();
      } else {
        // Caught up to real time: wait for next animation frame (or short timer in Node)
        await yieldFrame();
      }
    }
  }

  reset() {
    this._serialRxQueue = [];
    this._pinModeCache.clear();
    this._pinTrack.clear();
    this.cpu.reset();
  }

  dispose() {
    this._disposed = true;
    this._serialRxQueue = [];
  }
}
