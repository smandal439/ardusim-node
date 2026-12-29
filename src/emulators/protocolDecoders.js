/**
 * Shared protocol decoders and cycle-accurate peripheral responders
 * for Real Firmware Engine Mode (AVR avr8js & ESP32 QEMU).
 */

export function crc8Maxim(bytes) {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) {
    let inbyte = bytes[i] & 0xff;
    for (let j = 0; j < 8; j++) {
      const mix = (crc ^ inbyte) & 0x01;
      crc >>= 1;
      if (mix) crc ^= 0x8c;
      inbyte >>= 1;
    }
  }
  return crc & 0xff;
}

/**
 * TM1637 2-wire (CLK/DIO) 4-digit 7-segment display protocol decoder.
 */
export class Tm1637ProtocolDecoder {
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

export function createTm1637Decoders(canvasArg = null) {
  const cc = canvasArg || (typeof window !== 'undefined' ? window.CircuitCanvas : null);
  if (!cc || !Array.isArray(cc.components) || typeof cc._getConnectedPinNum !== 'function') return [];
  const out = [];
  for (const comp of cc.components) {
    if (!comp || comp.type !== 'tm1637') continue;
    let clk = null;
    let dio = null;
    try { clk = cc._getConnectedPinNum(comp.id, 'CLK'); } catch { clk = null; }
    try { dio = cc._getConnectedPinNum(comp.id, 'DIO'); } catch { dio = null; }
    if (Number.isInteger(clk) && Number.isInteger(dio)) {
      out.push(new Tm1637ProtocolDecoder(comp, clk, dio));
    }
  }
  return out;
}

/**
 * Cycle-accurate WS2812B NeoPixel decoder (800 kHz GRB protocol).
 */
export class Ws2812Decoder {
  constructor({ pin, clockHz = 16_000_000, onFrame }) {
    this.pin = pin;
    this.clockHz = clockHz;
    this.onFrame = onFrame;
    this.oneThresholdCycles = Math.round(clockHz * 580e-9); // ~9.3 cycles @ 16 MHz
    this.resetCycles = Math.round(clockHz * 40e-6); // ~640 cycles @ 16 MHz
    this.prevLevel = 0;
    this.riseCycle = 0;
    this.fallCycle = 0;
    this.curByte = 0;
    this.bitCount = 0;
    this.bytes = [];
  }

  onEdge(level, cycle) {
    const lvl = level ? 1 : 0;
    if (lvl === this.prevLevel) return;
    if (lvl === 1) {
      if (this.bytes.length >= 3 && (cycle - this.fallCycle) >= this.resetCycles) {
        this.flush();
      }
      this.riseCycle = cycle;
    } else {
      const highCycles = cycle - this.riseCycle;
      const bit = highCycles >= this.oneThresholdCycles ? 1 : 0;
      this.curByte = ((this.curByte << 1) | bit) & 0xff;
      this.bitCount++;
      if (this.bitCount === 8) {
        this.bytes.push(this.curByte);
        this.curByte = 0;
        this.bitCount = 0;
      }
      this.fallCycle = cycle;
    }
    this.prevLevel = lvl;
  }

  pollIdle(cycle) {
    if (this.prevLevel === 0 && this.bytes.length >= 3 && (cycle - this.fallCycle) >= this.resetCycles) {
      this.flush();
    }
  }

  flush() {
    if (this.bytes.length < 3) {
      this.bytes = [];
      this.bitCount = 0;
      this.curByte = 0;
      return;
    }
    const leds = [];
    for (let i = 0; i + 2 < this.bytes.length; i += 3) {
      // WS2812B wire order is GRB
      leds.push({ g: this.bytes[i], r: this.bytes[i + 1], b: this.bytes[i + 2] });
    }
    this.bytes = [];
    this.bitCount = 0;
    this.curByte = 0;
    if (typeof this.onFrame === 'function' && leds.length > 0) {
      this.onFrame({ pin: this.pin, leds, brightness: 255 });
    }
  }
}

/**
 * Cycle-accurate DHT11 / DHT22 single-wire responder for AVR.
 */
export class DhtProtocolResponder {
  constructor(comp, pin, clockHz = 16_000_000) {
    this.comp = comp;
    this.pin = pin;
    this.clockHz = clockHz;
    this.cyclesPerUs = clockHz / 1_000_000;
    this.state = 'idle'; // 'idle' | 'host_low' | 'tx'
    this.lowStartCycle = 0;
    this.txStartCycle = 0;
    this.segments = [];
    this.segIndex = 0;
    this.prevDrivingLow = false;
  }

  _buildWaveform() {
    const rs = this.comp?.runtimeState || {};
    const pr = this.comp?.props || {};
    const isDht22 = this.comp?.type === 'dht22';
    const temp = Number(rs.temperature ?? pr.temperature ?? 25);
    const hum = Number(rs.humidity ?? pr.humidity ?? 60);

    const data = new Uint8Array(5);
    if (isDht22) {
      const h10 = Math.max(0, Math.min(1000, Math.round(hum * 10)));
      const tAbs10 = Math.max(0, Math.min(1250, Math.round(Math.abs(temp) * 10)));
      const tRaw = temp < 0 ? (tAbs10 | 0x8000) : tAbs10;
      data[0] = (h10 >> 8) & 0xff;
      data[1] = h10 & 0xff;
      data[2] = (tRaw >> 8) & 0xff;
      data[3] = tRaw & 0xff;
    } else {
      const hInt = Math.max(0, Math.min(100, Math.round(hum)));
      const tInt = Math.max(0, Math.min(50, Math.round(temp)));
      data[0] = hInt & 0xff;
      data[1] = 0;
      data[2] = tInt & 0xff;
      data[3] = 0;
    }
    data[4] = (data[0] + data[1] + data[2] + data[3]) & 0xff;

    const us = (v) => Math.round(v * this.cyclesPerUs);
    const segs = [];
    let t = 0;
    const pushSeg = (lvl, durUs) => {
      const start = t;
      t += us(durUs);
      segs.push({ level: lvl, start, end: t });
    };

    // Wait 30us HIGH, 80us LOW, 80us HIGH
    pushSeg(1, 30);
    pushSeg(0, 80);
    pushSeg(1, 80);
    for (let byteIdx = 0; byteIdx < 5; byteIdx++) {
      const b = data[byteIdx];
      for (let bit = 7; bit >= 0; bit--) {
        pushSeg(0, 50);
        pushSeg(1, (b & (1 << bit)) ? 70 : 26);
      }
    }
    pushSeg(0, 50);
    return segs;
  }

  onHostPin(isOutput, level, cycle) {
    const drivingLow = isOutput && level === 0;
    if (drivingLow && !this.prevDrivingLow) {
      this.state = 'host_low';
      this.lowStartCycle = cycle;
    } else if (!drivingLow && this.prevDrivingLow && this.state === 'host_low') {
      const heldUs = (cycle - this.lowStartCycle) / this.cyclesPerUs;
      if (heldUs >= 750) {
        this.state = 'tx';
        this.txStartCycle = cycle;
        this.segments = this._buildWaveform();
        this.segIndex = 0;
      } else {
        this.state = 'idle';
      }
    }
    this.prevDrivingLow = drivingLow;
  }

  samplePin(cycle) {
    if (this.state !== 'tx') return 1;
    const rel = cycle - this.txStartCycle;
    while (this.segIndex < this.segments.length && rel >= this.segments[this.segIndex].end) {
      this.segIndex++;
    }
    if (this.segIndex >= this.segments.length) {
      this.state = 'idle';
      return 1;
    }
    return this.segments[this.segIndex].level;
  }
}

/**
 * Cycle-accurate Dallas DS18B20 1-Wire slave responder for AVR.
 */
export class Ds18b20OneWireResponder {
  constructor(comp, pin, clockHz = 16_000_000) {
    this.comp = comp;
    this.pin = pin;
    this.cyclesPerUs = clockHz / 1_000_000;
    this.rom = [0x28, 0xaa, 0xbb, 0xcc, 0x11, 0x22, 0x33, 0x00];
    this.rom[7] = crc8Maxim(this.rom.slice(0, 7));

    this.prevDrivingLow = false;
    this.lowStartCycle = 0;
    this.driveLowUntil = 0;

    this.mode = 'idle'; // 'idle' | 'rom_cmd' | 'func_cmd' | 'tx_bytes'
    this.rxByte = 0;
    this.rxBits = 0;
    this.txBytes = [];
    this.txByteIdx = 0;
    this.txBitIdx = 0;
    this.selected = false;
  }

  _buildScratchpad() {
    const temp = Number(this.comp?.runtimeState?.temperature ?? this.comp?.props?.temperature ?? 25);
    let raw = Math.round(temp * 16);
    if (raw < 0) raw += 65536;
    const sp = [
      raw & 0xff,
      (raw >> 8) & 0xff,
      0x4b, // TH
      0x46, // TL
      0x7f, // 12-bit config
      0xff,
      0x0c,
      0x10,
      0x00,
    ];
    sp[8] = crc8Maxim(sp.slice(0, 8));
    return sp;
  }

  onHostPin(isOutput, level, cycle) {
    const drivingLow = isOutput && level === 0;
    const us = (v) => Math.round(v * this.cyclesPerUs);

    if (drivingLow && !this.prevDrivingLow) {
      this.lowStartCycle = cycle;
      // Read slot start if we are transmitting bytes
      if (this.mode === 'tx_bytes' && this.txByteIdx < this.txBytes.length) {
        const bit = (this.txBytes[this.txByteIdx] >> this.txBitIdx) & 1;
        this.driveLowUntil = bit === 0 ? (cycle + us(35)) : 0;
        this.txBitIdx++;
        if (this.txBitIdx >= 8) {
          this.txBitIdx = 0;
          this.txByteIdx++;
          if (this.txByteIdx >= this.txBytes.length) {
            this.mode = 'idle';
          }
        }
      }
    } else if (!drivingLow && this.prevDrivingLow) {
      const heldUs = (cycle - this.lowStartCycle) / this.cyclesPerUs;
      if (heldUs >= 360) {
        // 1-Wire Reset pulse -> respond with Presence pulse (low for 120us after 25us)
        this.presenceStart = cycle + us(20);
        this.driveLowUntil = cycle + us(150);
        this.mode = 'rom_cmd';
        this.rxByte = 0;
        this.rxBits = 0;
        this.txBytes = [];
        this.selected = false;
      } else if (this.mode === 'rom_cmd' || this.mode === 'func_cmd') {
        const bit = heldUs < 22 ? 1 : 0;
        this.rxByte |= (bit << this.rxBits);
        this.rxBits++;
        if (this.rxBits === 8) {
          const cmd = this.rxByte & 0xff;
          this.rxByte = 0;
          this.rxBits = 0;
          if (this.mode === 'rom_cmd') {
            if (cmd === 0xcc) { // Skip ROM
              this.selected = true;
              this.mode = 'func_cmd';
            } else if (cmd === 0x33) { // Read ROM
              this.txBytes = this.rom.slice();
              this.txByteIdx = 0;
              this.txBitIdx = 0;
              this.mode = 'tx_bytes';
            } else if (cmd === 0x55) { // Match ROM
              this.selected = true;
              this.mode = 'match_rom';
            } else {
              this.mode = 'idle';
            }
          } else if (this.mode === 'func_cmd' && this.selected) {
            if (cmd === 0x44) { // Convert T
              this.mode = 'idle';
            } else if (cmd === 0xbe) { // Read Scratchpad
              this.txBytes = this._buildScratchpad();
              this.txByteIdx = 0;
              this.txBitIdx = 0;
              this.mode = 'tx_bytes';
            } else {
              this.mode = 'idle';
            }
          }
        }
      } else if (this.mode === 'match_rom') {
        this.rxBits++;
        if (this.rxBits >= 64) {
          this.rxBits = 0;
          this.mode = 'func_cmd';
        }
      }
    }
    this.prevDrivingLow = drivingLow;
  }

  samplePin(cycle) {
    if (this.driveLowUntil && cycle < this.driveLowUntil) {
      if (this.presenceStart && cycle < this.presenceStart) return 1;
      return 0;
    }
    this.driveLowUntil = 0;
    this.presenceStart = 0;
    return 1;
  }
}

/**
 * Cycle-accurate HC-SR04 ultrasonic responder for AVR.
 */
export class HcSr04Responder {
  constructor(comp, trigPin, echoPin, clockHz = 16_000_000) {
    this.comp = comp;
    this.trigPin = trigPin;
    this.echoPin = echoPin;
    this.cyclesPerUs = clockHz / 1_000_000;
    this.prevTrig = 0;
    this.trigRiseCycle = 0;
    this.echoStartCycle = 0;
    this.echoEndCycle = 0;
  }

  onTrigLevel(level, cycle) {
    const lvl = level ? 1 : 0;
    if (lvl === 1 && this.prevTrig === 0) {
      this.trigRiseCycle = cycle;
    } else if (lvl === 0 && this.prevTrig === 1) {
      const highUs = (cycle - this.trigRiseCycle) / this.cyclesPerUs;
      if (highUs >= 5) {
        const dist = Number(this.comp?.runtimeState?.distance ?? this.comp?.props?.distance ?? 20) || 20;
        const echoUs = Math.max(116, Math.round(dist * 58));
        this.echoStartCycle = cycle + Math.round(10 * this.cyclesPerUs);
        this.echoEndCycle = this.echoStartCycle + Math.round(echoUs * this.cyclesPerUs);
      }
    }
    this.prevTrig = lvl;
  }

  sampleEcho(cycle) {
    if (this.echoEndCycle > 0) {
      if (cycle >= this.echoStartCycle && cycle < this.echoEndCycle) return 1;
      if (cycle >= this.echoEndCycle) {
        this.echoStartCycle = 0;
        this.echoEndCycle = 0;
      }
    }
    return 0;
  }
}

/**
 * Sub-slice MAX7219 SPI bit-bang decoder for AVR.
 */
export class Max7219BitBangDecoder {
  constructor(comp, dinPin, csPin, clkPin) {
    this.comp = comp;
    this.dinPin = dinPin;
    this.csPin = csPin;
    this.clkPin = clkPin;
    this.prevClk = 0;
    this.prevCs = 1;
    this.shiftReg = 0;
    this.bitCount = 0;
  }

  update(din, cs, clk) {
    const d = din ? 1 : 0;
    const c = cs ? 1 : 0;
    const k = clk ? 1 : 0;

    if (!this.comp.runtimeState) this.comp.runtimeState = {};
    if (!this.comp.runtimeState._spi) {
      this.comp.runtimeState._spi = {
        shiftReg: 0,
        bitCount: 0,
        prevClk: 0,
        prevCs: 1,
        rows: new Uint8Array(8),
        regs: {},
      };
    }
    const spi = this.comp.runtimeState._spi;

    if (this.prevCs === 1 && c === 0) {
      this.shiftReg = 0;
      this.bitCount = 0;
    }
    if (c === 0 && this.prevClk === 0 && k === 1) {
      this.shiftReg = ((this.shiftReg << 1) | d) & 0xffff;
      this.bitCount++;
    }
    if (this.prevCs === 0 && c === 1 && this.bitCount >= 16) {
      const addr = (this.shiftReg >> 8) & 0x0f;
      const data = this.shiftReg & 0xff;
      spi.regs[addr] = data;
      if (addr >= 1 && addr <= 8) {
        spi.rows[addr - 1] = data;
      }
    }
    this.prevClk = k;
    this.prevCs = c;
  }
}

/**
 * Sub-slice HX711 24-bit ADC responder for AVR.
 */
export class Hx711ProtocolResponder {
  constructor(comp, dtPin, sckPin, getComponents) {
    this.comp = comp;
    this.dtPin = dtPin;
    this.sckPin = sckPin;
    this.getComponents = getComponents;
    this.prevSck = 0;
    this.bitIndex = 0;
    this.latchedValue = 0;
    this.dtLevel = 0;
  }

  _readRawWeight() {
    let weight = 0;
    const comps = typeof this.getComponents === 'function' ? this.getComponents() : [];
    for (const c of comps) {
      if (c && c.type === 'load_cell') {
        weight = Number(c.runtimeState?.weight ?? c.props?.weight ?? 0);
        break;
      }
    }
    if (!weight && this.comp) {
      weight = Number(this.comp.runtimeState?._netWeight ?? this.comp.runtimeState?.weight ?? this.comp.props?.weight ?? 0);
    }
    const scale = Number(this.comp?.runtimeState?._scale ?? 1);
    return Math.round(weight * scale) & 0xffffff;
  }

  onSckLevel(sck) {
    const s = sck ? 1 : 0;
    if (this.prevSck === 0 && s === 1) {
      if (this.bitIndex === 0) {
        this.latchedValue = this._readRawWeight();
      }
      if (this.bitIndex < 24) {
        this.dtLevel = (this.latchedValue >> (23 - this.bitIndex)) & 1;
        this.bitIndex++;
      } else {
        this.dtLevel = 1;
        this.bitIndex++;
        if (this.bitIndex >= 25) {
          this.bitIndex = 0;
          this.dtLevel = 0; // Ready for next conversion
        }
      }
    }
    this.prevSck = s;
  }

  sampleDt() {
    return this.dtLevel;
  }
}

/**
 * Sub-slice bit-banged MAX6675 thermocouple responder (CS/CLK/DO) for AVR.
 */
export class Max6675BitBangResponder {
  constructor(comp, csPin, clkPin, doPin) {
    this.comp = comp;
    this.csPin = csPin;
    this.clkPin = clkPin;
    this.doPin = doPin;
    this.prevCs = 1;
    this.prevClk = 0;
    this.bitIndex = 0;
    this.word16 = 0;
    this.doLevel = 0;
  }

  _latchWord() {
    const tempC = Number(this.comp?.runtimeState?.temperature ?? this.comp?.props?.temperature ?? 25);
    const raw12 = Math.max(0, Math.min(4095, Math.round(tempC * 4)));
    this.word16 = (raw12 << 3) & 0x7ff8;
  }

  update(cs, clk) {
    const c = cs ? 1 : 0;
    const k = clk ? 1 : 0;
    if (this.prevCs === 1 && c === 0) {
      this._latchWord();
      this.bitIndex = 0;
      this.doLevel = (this.word16 >> 15) & 1;
    } else if (c === 0 && this.prevClk === 1 && k === 0) {
      // Shift next bit on falling CLK edge
      this.bitIndex = Math.min(15, this.bitIndex + 1);
      this.doLevel = (this.word16 >> (15 - this.bitIndex)) & 1;
    }
    this.prevCs = c;
    this.prevClk = k;
  }

  sampleDo() {
    return this.doLevel;
  }
}

/**
 * Hardware SPI Slave Router for AVR AVRSPI (MCP3008, MAX6675, MAX7219).
 */
export class SpiDeviceRouter {
  constructor(getComponents, getConnectedPinNum, readPinBit) {
    this.getComponents = getComponents;
    this.getConnectedPinNum = getConnectedPinNum;
    this.readPinBit = readPinBit;
    this._mcpState = new Map();
    this._max7219Buf = [];
    this._max6675Idx = 0;
    this._rc522Cmd = null;
  }

  _isCsLow(comp, csPinIds) {
    if (!this.getConnectedPinNum || !this.readPinBit) return true;
    for (const pid of csPinIds) {
      const pn = this.getConnectedPinNum(comp.id, pid);
      if (Number.isInteger(pn)) {
        return this.readPinBit(pn) === 0;
      }
    }
    return false;
  }

  transferByte(txByte) {
    const comps = typeof this.getComponents === 'function' ? this.getComponents() : [];
    const tx = txByte & 0xff;

    // 1. MCP3008 10-bit SPI ADC
    for (const c of comps) {
      if (c?.type === 'ic_mcp3008' && this._isCsLow(c, ['CS', 'cs'])) {
        if (c._componentInstance && typeof c._componentInstance._spiTransferByte === 'function') {
          return c._componentInstance._spiTransferByte(tx, typeof window !== 'undefined' ? window.CircuitCanvas : null);
        }
        let st = this._mcpState.get(c.id);
        if (!st) {
          st = { phase: 0, val10: 0 };
          this._mcpState.set(c.id, st);
        }
        if (st.phase === 0) {
          if ((tx & 0x01) !== 0) { st.phase = 1; }
          return 0;
        }
        if (st.phase === 1) {
          const ch = (tx >> 4) & 0x07;
          const v = Number(c.runtimeState?.[`CH${ch}`] ?? c.props?.[`ch${ch}`] ?? 0);
          st.val10 = Math.max(0, Math.min(1023, Math.round(v)));
          st.phase = 2;
          return (st.val10 >> 8) & 0x03;
        }
        st.phase = 0;
        return st.val10 & 0xff;
      }
    }

    // 2. MAX6675 Thermocouple (2-byte read when CS is LOW)
    for (const c of comps) {
      if (c?.type === 'max6675' && this._isCsLow(c, ['CS', 'cs'])) {
        const tempC = Number(c.runtimeState?.temperature ?? c.props?.temperature ?? 25);
        const raw12 = Math.max(0, Math.min(4095, Math.round(tempC * 4)));
        const word = (raw12 << 3);
        const byte = (this._max6675Idx & 1) === 0 ? ((word >> 8) & 0xff) : (word & 0xff);
        this._max6675Idx++;
        return byte;
      }
    }
    this._max6675Idx = 0;

    // 3. MAX7219 8x8 LED Matrix (2-byte writes when CS is LOW)
    for (const c of comps) {
      if (c?.type === 'max7219' && this._isCsLow(c, ['CS', 'cs'])) {
        this._max7219Buf.push(tx);
        if (this._max7219Buf.length >= 2) {
          const addr = this._max7219Buf[0] & 0x0f;
          const data = this._max7219Buf[1] & 0xff;
          this._max7219Buf = [];
          if (!c.runtimeState) c.runtimeState = {};
          if (!c.runtimeState._spi) {
            c.runtimeState._spi = { shiftReg: 0, bitCount: 0, prevClk: 0, prevCs: 1, rows: new Uint8Array(8), regs: {} };
          }
          c.runtimeState._spi.regs[addr] = data;
          if (addr >= 1 && addr <= 8) {
            c.runtimeState._spi.rows[addr - 1] = data;
          }
        }
        return 0;
      }
    }
    this._max7219Buf = [];

    return 0xff;
  }
}
