/**
 * SPI Library Plugin for ArduSim
 *
 * Provides SPI simulation with hardware pin-level clocking (MOSI, MISO, SCK)
 * and MCP3008 integration.
 * Supports: begin, beginTransaction, endTransaction, transfer, transfer16,
 *           setBitOrder, setDataMode, setClockDivider, end, SPISettings.
 *
 * Usage in Arduino code:
 *   #include <SPI.h>
 *   SPI.begin();
 *   SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
 *   byte rx = SPI.transfer(data);
 *   SPI.endTransaction();
 *   SPI.end();
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['SPI'] = {
  classes: [],
  includes: ['<SPI.h>'],

  transpile: [
    [/\bSPI\.beginTransaction\s*\(/g, '_a.spiBeginTransaction('],
    [/\bSPI\.endTransaction\s*\(/g, '_a.spiEndTransaction('],
    [/\bSPI\.begin\s*\(/g, '_a.spiBegin('],
    [/\bSPI\.transfer16\s*\(/g, '_a.spiTransfer16('],
    [/\bSPI\.transfer\s*\(/g, '_a.spiTransfer('],
    [/\bSPI\.setBitOrder\s*\(/g, '_a.spiSetBitOrder('],
    [/\bSPI\.setDataMode\s*\(/g, '_a.spiSetDataMode('],
    [/\bSPI\.setClockDivider\s*\(/g, '_a.spiSetClockDivider('],
    [/\bSPI\.end\s*\(/g, '_a.spiEnd('],
  ],

  runtime: function(self) {
    let _bitOrder = 1; // 1 = MSBFIRST, 0 = LSBFIRST
    let _dataMode = 0; // SPI_MODE0..3
    let _clockDiv = 4;

    function _getSpiPins() {
      const b = self && self.board;
      if (b === 'esp32_devkit_v1' || b === 'esp32_cam') return { mosi: 23, miso: 19, sck: 18 };
      if (b === 'esp32_s3') return { mosi: 11, miso: 13, sck: 12 };
      if (b === 'esp32_c3') return { mosi: 6, miso: 5, sck: 4 };
      if (b === 'pico2w') return { mosi: 19, miso: 16, sck: 18 };
      return { mosi: 11, miso: 12, sck: 13 }; // Uno / Nano / Teensy / STM32 Arduino mapping
    }

    function _setPin(pin, val) {
      if (!self || !self.pinStates) return;
      const key = 'pin_' + pin;
      const v = val ? 1 : 0;
      self.pinStates[key] = v;
      if (typeof self._emitPinChange === 'function') self._emitPinChange(key, v);
    }

    function _readMiso(pin) {
      if (!self || !self.pinStates) return 0;
      if (typeof self._readPinDigital === 'function') {
        return self._readPinDigital(pin) > 0 ? 1 : 0;
      }
      return (self.pinStates['pin_' + pin] || 0) > 0 ? 1 : 0;
    }

    function _findActiveSpiDevice(canvas, type, csPinNames = ['CS', 'cs', 'SS', 'ss']) {
      if (!canvas || !Array.isArray(canvas.components)) return null;
      const list = canvas.components.filter(c => c.type === type);
      if (list.length === 0) return null;
      if (list.length === 1) return list[0];
      // Prefer one whose CS pin is currently LOW
      for (const inst of list) {
        for (const csName of csPinNames) {
          const pn = typeof canvas._getConnectedPinNum === 'function' ? canvas._getConnectedPinNum(inst.id, csName) : null;
          if (pn !== null && self.pinStates && !self.pinStates['pin_' + pn]) return inst;
        }
      }
      return list[0];
    }

    function _findActiveMcp3008(canvas) {
      return _findActiveSpiDevice(canvas, 'ic_mcp3008', ['CS', 'cs']);
    }

    function _transferBytePins(val) {
      const pins = _getSpiPins();
      const cpol = (_dataMode >> 1) & 1;
      const cpha = _dataMode & 1;
      const lsbFirst = (_bitOrder === 0);
      const tx = Number(val) & 0xFF;
      let rx = 0;

      // Ensure clock starts at idle polarity
      _setPin(pins.sck, cpol);

      for (let i = 0; i < 8; i++) {
        const bitIdx = lsbFirst ? i : (7 - i);
        const outBit = (tx >> bitIdx) & 1;
        let inBit = 0;

        if (cpha === 0) {
          // Setup data before leading edge; sample on leading edge
          _setPin(pins.mosi, outBit);
          _setPin(pins.sck, cpol ^ 1);
          inBit = _readMiso(pins.miso);
          _setPin(pins.sck, cpol);
        } else {
          // Leading edge shifts data; sample on trailing edge
          _setPin(pins.sck, cpol ^ 1);
          _setPin(pins.mosi, outBit);
          _setPin(pins.sck, cpol);
          inBit = _readMiso(pins.miso);
        }
        rx |= (inBit << bitIdx);
      }
      return rx & 0xFF;
    }

    function _transferOneByte(val) {
      const canvas = window.CircuitCanvas;
      const mcp = _findActiveMcp3008(canvas);
      if (mcp) {
        const { getComponentClass } = window.ArduinoComponents || {};
        if (!mcp._componentInstance || mcp._componentInstance.type !== mcp.type) {
          const Cls = getComponentClass && getComponentClass('ic_mcp3008');
          if (Cls) mcp._componentInstance = new Cls(mcp);
        }
        if (mcp._componentInstance && typeof mcp._componentInstance._spiTransferByte === 'function') {
          mcp._componentInstance.canvas = canvas;
          return mcp._componentInstance._spiTransferByte(Number(val) || 0, canvas);
        }
      }
      return _transferBytePins(val);
    }

    return {
      SPISettings: function(clock, bitOrder, dataMode) {
        return {
          clock: Number(clock) || 4000000,
          bitOrder: bitOrder !== undefined ? bitOrder : 1,
          dataMode: dataMode !== undefined ? dataMode : 0,
        };
      },
      spiBegin: function() {
        const pins = _getSpiPins();
        if (self && self.pinModes) {
          self.pinModes['pin_' + pins.mosi] = 'OUTPUT';
          self.pinModes['pin_' + pins.sck] = 'OUTPUT';
          self.pinModes['pin_' + pins.miso] = 'INPUT';
        }
        _setPin(pins.sck, (_dataMode >> 1) & 1);
        self._serialLog('[SPI] begin\n', 'system');
      },
      spiBeginTransaction: function(settings) {
        if (settings && typeof settings === 'object') {
          if (settings.bitOrder !== undefined) _bitOrder = settings.bitOrder;
          if (settings.dataMode !== undefined) _dataMode = settings.dataMode;
        }
        const pins = _getSpiPins();
        _setPin(pins.sck, (_dataMode >> 1) & 1);
      },
      spiEndTransaction: function() {},
      spiSetBitOrder: function(order) { _bitOrder = Number(order) ? 1 : 0; },
      spiSetDataMode: function(mode) {
        _dataMode = Number(mode) & 3;
        _setPin(_getSpiPins().sck, (_dataMode >> 1) & 1);
      },
      spiSetClockDivider: function(div) { _clockDiv = Number(div) || 4; },
      spiTransfer: function(valOrBuf, len) {
        if (Array.isArray(valOrBuf) || ArrayBuffer.isView(valOrBuf)) {
          const count = len !== undefined ? Math.min(Number(len) || 0, valOrBuf.length) : valOrBuf.length;
          for (let i = 0; i < count; i++) {
            valOrBuf[i] = _transferOneByte(valOrBuf[i]);
          }
          return 0;
        }
        return _transferOneByte(valOrBuf);
      },
      spiTransfer16: function(val16) {
        const v = Number(val16) & 0xFFFF;
        if (_bitOrder === 0) {
          const lo = _transferOneByte(v & 0xFF);
          const hi = _transferOneByte((v >> 8) & 0xFF);
          return ((hi & 0xFF) << 8) | (lo & 0xFF);
        }
        const hi = _transferOneByte((v >> 8) & 0xFF);
        const lo = _transferOneByte(v & 0xFF);
        return ((hi & 0xFF) << 8) | (lo & 0xFF);
      },
      spiEnd: function() { void _clockDiv; },
    };
  },

  constants: {
    SPI_MODE0: 0,
    SPI_MODE1: 1,
    SPI_MODE2: 2,
    SPI_MODE3: 3,
    SPI_CLOCK_DIV2: 2,
    SPI_CLOCK_DIV4: 4,
    SPI_CLOCK_DIV8: 8,
    SPI_CLOCK_DIV16: 16,
    SPI_CLOCK_DIV32: 32,
    SPI_CLOCK_DIV64: 64,
    SPI_CLOCK_DIV128: 128,
  },
};
