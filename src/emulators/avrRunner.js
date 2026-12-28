/**
 * ATmega328P (Arduino Uno / Nano / Ardu-PLC) firmware runner powered by avr8js.
 */
import {
  AVRADC,
  AVREEPROM,
  AVRIOPort,
  AVRTimer,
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
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
} from 'avr8js';
import { parseIntelHex } from './intelHex.js';

export const AVR_CLOCK_HZ = 16_000_000;
const FLASH_BYTES = 0x8000; // 32 KB ATmega328P flash

const PORT_DEFS = [
  // Port D: bits 0..7 -> D0..D7
  { key: 'D', config: portDConfig, basePin: 0, maxBit: 7 },
  // Port B: bits 0..5 -> D8..D13
  { key: 'B', config: portBConfig, basePin: 8, maxBit: 5 },
  // Port C: bits 0..5 -> A0..A5 (pin_14..pin_19)
  { key: 'C', config: portCConfig, basePin: 14, maxBit: 5 },
];

export class AvrFirmwareRunner {
  constructor(hexText, sim, options = {}) {
    const { progMem, byteCount } = parseIntelHex(hexText, FLASH_BYTES);
    this.byteCount = byteCount;
    this.sim = sim;
    this.clockHz = options.clockHz || AVR_CLOCK_HZ;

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
    this.eeprom = new AVREEPROM(this.cpu, new EEPROMMemoryBackend(1024), eepromConfig);

    this._serialRxQueue = [];
    this._pinModeCache = new Map();
    this._pinTrack = new Map(); // pinKey -> { highCycles, lastCycle, currentBit, transitions }
    this._disposed = false;

    this._bindPeripherals();
  }

  _bindPeripherals() {
    const sim = this.sim;

    this.usart.onConfigurationChange = () => {
      if (sim) sim.serialBaud = this.usart.baudRate;
    };

    this.usart.onByteTransmit = (byte) => {
      const ch = String.fromCharCode(byte);
      if (sim && typeof sim._serialLog === 'function') {
        sim._serialLog(ch, 'data');
      }
    };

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

          if (isOut) {
            const bitVal = state === PinState.High ? 1 : 0;
            let tr = this._pinTrack.get(pinKey);
            if (!tr) {
              tr = { highCycles: 0, lastCycle: nowCycle, currentBit: bitVal, transitions: 0 };
              this._pinTrack.set(pinKey, tr);
            } else if (tr.currentBit !== bitVal) {
              if (tr.currentBit === 1) {
                tr.highCycles += Math.max(0, nowCycle - tr.lastCycle);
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
        }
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

    // Feed analog pins A0..A5 (pin_14..pin_19) into AVRADC channelValues (0..5 V)
    for (let ch = 0; ch < 6; ch++) {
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

    for (const def of PORT_DEFS) {
      const port = this.ports[def.key];
      for (let bit = 0; bit <= def.maxBit; bit++) {
        const pinKey = `pin_${def.basePin + bit}`;
        const state = port.pinState(bit);
        if (state !== PinState.High && state !== PinState.Low) continue;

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

        if (tr.transitions > 1) {
          // Pin is actively PWM-toggling inside this frame
          const duty = Math.round((tr.highCycles / totalCycles) * 255);
          const pwmVal = duty <= 0 ? 0 : (duty >= 255 ? 1 : Math.max(2, duty));
          sim.pinModes[pinKey] = 'PWM';
          if (sim.pinStates[pinKey] !== pwmVal) {
            sim.pinStates[pinKey] = pwmVal;
            sim._emitPinChange?.(pinKey, pwmVal);
          }
        } else {
          const bitVal = state === PinState.High ? 1 : 0;
          if (sim.pinStates[pinKey] !== bitVal) {
            sim.pinStates[pinKey] = bitVal;
            sim._emitPinChange?.(pinKey, bitVal);
          }
        }
      }
    }

    sim.simTime = Math.floor(endCycle / (this.clockHz / 1000));
  }

  /**
   * Execute a fixed number of AVR clock cycles synchronously (useful for tests and slices).
   */
  stepCycles(cyclesToRun, maxWallMs = Infinity) {
    if (this._disposed) return 0;
    this.syncInputsFromSim();
    const startCycle = this.cpu.cycles;
    const targetCycle = startCycle + cyclesToRun;
    this._beginSlice();

    const startWall = maxWallMs < Infinity ? performance.now() : 0;
    let iter = 0;

    while (this.cpu.cycles < targetCycle && !this._disposed) {
      avrInstruction(this.cpu);
      this.cpu.tick();
      if ((++iter & 0xff) === 0) {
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

  async run(isActiveFn) {
    const cyclesPerFrame = Math.round((this.clockHz / 1000) * 16);
    while (!this._disposed && isActiveFn()) {
      if (this.sim?.isPaused) {
        await new Promise((resolve) => {
          if (this.sim) this.sim._resumeResolve = resolve;
          else setTimeout(resolve, 20);
        });
        continue;
      }

      const speed = Math.max(0.25, Math.min(10, Number(this.sim?.speed) || 1));
      const targetCycles = Math.round(cyclesPerFrame * speed);
      this.stepCycles(targetCycles, 12);
      if (this.sim) this.sim._loopCount++;

      await new Promise((resolve) => setTimeout(resolve, 16));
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
