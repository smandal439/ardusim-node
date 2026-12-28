/**
 * HD44780 4-bit parallel LCD bus decoder for real microcontroller firmware (avr8js / ESP32 QEMU).
 * Decodes falling-edge Enable (EN: 1 -> 0) transactions across (RS, EN, D4..D7) into
 * ArduSim lcd_power / lcd_clear / lcd_print events.
 */

export class Hd44780Decoder {
  constructor(pins, onEvent) {
    this.pins = pins || {};
    this.instId = pins?.instId || null;
    this.addr = pins?.addr != null ? Number(pins.addr) : null;
    this.cols = Number(pins?.cols) || 16;
    this.rows = Number(pins?.rows) || 2;
    this.onEvent = onEvent;
    this.reset();
  }

  reset() {
    this.prevEn = 0;
    this.mode4Bit = false;
    this.nibbleHigh = null;
    this.cursorAddr = 0;
    this.increment = 1;
    this.powered = false;
  }

  _emit(type, data) {
    if (typeof this.onEvent !== 'function') return;
    const payload = { ...data };
    if (this.instId) payload.instId = this.instId;
    if (this.addr !== null && Number.isFinite(this.addr)) payload.addr = this.addr;
    this.onEvent(type, payload);
  }

  _addrToCursor(addr) {
    const a = addr & 0x7f;
    if (this.rows >= 4) {
      if (a >= 0x54) return { row: 3, col: a - 0x54 };
      if (a >= 0x40) return { row: 1, col: a - 0x40 };
      if (a >= 0x14) return { row: 2, col: a - 0x14 };
      return { row: 0, col: a };
    }
    if (a >= 0x40) {
      return { row: 1, col: Math.max(0, a - 0x40) };
    }
    return { row: 0, col: Math.max(0, a) };
  }

  _handleCommand(cmd) {
    if (cmd === 0x01) {
      this.cursorAddr = 0;
      this._emit('lcd_clear', {});
      return;
    }
    if ((cmd & 0xfe) === 0x02) {
      this.cursorAddr = 0;
      return;
    }
    if ((cmd & 0xfc) === 0x04) {
      this.increment = (cmd & 0x02) !== 0 ? 1 : -1;
      return;
    }
    if ((cmd & 0xf8) === 0x08) {
      this.powered = (cmd & 0x04) !== 0;
      this._emit('lcd_power', { on: this.powered });
      return;
    }
    if ((cmd & 0xe0) === 0x20) {
      this.mode4Bit = (cmd & 0x10) === 0;
      this.nibbleHigh = null;
      return;
    }
    if ((cmd & 0x80) === 0x80) {
      this.cursorAddr = cmd & 0x7f;
    }
  }

  _handleData(byte) {
    const cursor = this._addrToCursor(this.cursorAddr);
    this._emit('lcd_print', {
      text: String.fromCharCode(byte),
      cursor,
    });
    if (!this.powered) {
      this.powered = true;
      this._emit('lcd_power', { on: true });
    }
    let next = (this.cursorAddr + this.increment) & 0x7f;
    if (this.increment > 0 && this.cursorAddr < 0x40 && next >= 0x28) {
      next = 0x40;
    } else if (this.increment > 0 && next >= 0x68) {
      next = 0x00;
    }
    this.cursorAddr = next;
  }

  update({ rs, en, d4, d5, d6, d7 }) {
    const enBit = en ? 1 : 0;
    const fallingEdge = this.prevEn === 1 && enBit === 0;
    this.prevEn = enBit;
    if (!fallingEdge) return;

    const rsBit = rs ? 1 : 0;
    const nibble = ((d7 ? 1 : 0) << 3) | ((d6 ? 1 : 0) << 2) | ((d5 ? 1 : 0) << 1) | (d4 ? 1 : 0);

    // Before 4-bit initialization finishes, HD44780 receives single-nibble commands (0x03 x3 -> 0x02)
    if (!this.mode4Bit) {
      if (rsBit === 0 && nibble === 0x02) {
        this.mode4Bit = true;
        this.nibbleHigh = null;
      }
      return;
    }

    if (this.nibbleHigh === null) {
      this.nibbleHigh = nibble;
      return;
    }

    const byte = ((this.nibbleHigh & 0x0f) << 4) | (nibble & 0x0f);
    this.nibbleHigh = null;

    if (rsBit === 0) {
      this._handleCommand(byte);
    } else {
      this._handleData(byte);
    }
  }
}

export function createLcdDecoders(sim) {
  const conns = typeof sim?._getLcdConnections === 'function' ? sim._getLcdConnections() : [];
  if (!Array.isArray(conns) || conns.length === 0) return [];
  const emit = (type, data) => {
    if (typeof sim?._emitEvent === 'function') sim._emitEvent(type, data);
    else if (typeof sim?.onEvent === 'function') sim.onEvent(type, data);
  };
  return conns
    .filter((c) => c && [c.rs, c.en, c.d4, c.d5, c.d6, c.d7].every((p) => Number.isInteger(p)))
    .map((pins) => {
      const watchedPins = new Set([pins.rs, pins.en, pins.d4, pins.d5, pins.d6, pins.d7]);
      return {
        pins,
        watchedPins,
        decoder: new Hd44780Decoder(pins, emit),
      };
    });
}

export function createI2cLcdDecoders(sim) {
  const conns = typeof sim?._getI2cLcdConnections === 'function' ? sim._getI2cLcdConnections() : [];
  if (!Array.isArray(conns) || conns.length === 0) return new Map();
  const emit = (type, data) => {
    if (typeof sim?._emitEvent === 'function') sim._emitEvent(type, data);
    else if (typeof sim?.onEvent === 'function') sim.onEvent(type, data);
  };
  const map = new Map();
  for (const cfg of conns) {
    const addr = Number(cfg?.addr);
    if (!Number.isFinite(addr)) continue;
    const item = {
      addr,
      instId: cfg.instId || null,
      lastBacklight: null,
      decoder: new Hd44780Decoder({
        instId: cfg.instId || null,
        addr,
        cols: cfg.cols || 16,
        rows: cfg.rows || 2,
      }, emit),
      writePcf8574(value) {
        const bl = (value & 0x08) !== 0;
        if (this.lastBacklight !== bl) {
          this.lastBacklight = bl;
          emit('lcd_backlight', { instId: this.instId, addr: this.addr, backlight: bl });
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
    };
    map.set(addr, item);
  }
  return map;
}
