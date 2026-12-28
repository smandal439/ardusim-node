window.ArduinoLibs = window.ArduinoLibs || {};

window.ArduinoLibs['OneWire'] = {
  classes: ['OneWire'],
  includes: ['<OneWire.h>', '<DallasTemperature.h>'],
  transpile: [],
  constants: {
    ONEWIRE_SEARCH: 0xF0,
    ONEWIRE_READ: 0x33,
    ONEWIRE_MATCH: 0x55,
    ONEWIRE_SKIP: 0xCC,
    ONEWIRE_CONVERT_T: 0x44,
    ONEWIRE_READ_SCRATCHPAD: 0xBE,
  },
  constructor: function(pin) {
    var cursor = 0;
    var selectedIdx = 0;
    var scratchpad = [0x90, 0x01, 0x4B, 0x46, 0x7F, 0xFF, 0x0C, 0x10, 0x00];
    var readByteIdx = 0;
    var readBitIdx = 0;
    var writeBitAcc = 0;
    var writeBitCount = 0;
    var busPin = Number(pin) || 0;

    function crc8(bytes, len) {
      var crc = 0;
      for (var i = 0; i < len; i++) {
        var inbyte = bytes[i] & 0xFF;
        for (var j = 0; j < 8; j++) {
          var mix = (crc ^ inbyte) & 0x01;
          crc >>= 1;
          if (mix) crc ^= 0x8C;
          inbyte >>= 1;
        }
      }
      return crc & 0xFF;
    }

    function devices() {
      var canvas = window.CircuitCanvas;
      var components = canvas && canvas.components;
      if (!Array.isArray(components)) return [];
      var all = components.filter(function(component) { return component.type === 'ds18b20'; });
      // If canvas has wire topology, prefer sensors actually wired to this OneWire pin
      if (canvas && typeof canvas._getConnectedPinNum === 'function' && Array.isArray(canvas.wires) && canvas.wires.length > 0) {
        var wired = all.filter(function(c) {
          var pn = canvas._getConnectedPinNum(c.id, 'data');
          return pn === null || Number(pn) === busPin;
        });
        return wired;
      }
      return all;
    }

    function addressFor(index) {
      var rom = [0x28, 0xFF, 0, 0, 0, 0, (index + 1) & 0xFF];
      rom.push(crc8(rom, rom.length));
      return rom;
    }

    function latchScratchpad(index) {
      var list = devices();
      var comp = list[index] || list[0];
      var tempC = 25;
      if (comp) {
        var rs = comp.runtimeState || {};
        var pr = comp.props || {};
        var v = rs.temperature !== undefined ? rs.temperature : pr.temperature;
        if (Number.isFinite(Number(v))) tempC = Number(v);
      }
      var raw = Math.round(tempC * 16);
      if (raw < 0) raw = 0x10000 + raw;
      scratchpad = [
        raw & 0xFF,
        (raw >> 8) & 0xFF,
        0x4B,
        0x46,
        0x7F, // 12-bit resolution
        0xFF,
        0x0C,
        0x10,
        0x00,
      ];
      scratchpad[8] = crc8(scratchpad, 8);
    }

    function pulseBusPin() {
      var sim = window.ArduinoSim;
      if (!sim || !sim.pinStates) return;
      var key = 'pin_' + busPin;
      sim.pinStates[key] = 0;
      if (typeof sim._emitPinChange === 'function') sim._emitPinChange(key, 0);
      sim.pinStates[key] = 1;
      if (typeof sim._emitPinChange === 'function') sim._emitPinChange(key, 1);
    }

    return {
      pin: busPin,
      begin: function() {},
      reset: function() {
        pulseBusPin();
        readByteIdx = 0;
        readBitIdx = 0;
        writeBitAcc = 0;
        writeBitCount = 0;
        return devices().length > 0;
      },
      reset_search: function() { cursor = 0; },
      search: function(address) {
        if (cursor >= devices().length) return false;
        var rom = addressFor(cursor++);
        if (address) {
          for (var i = 0; i < rom.length; i++) address[i] = rom[i];
        }
        return true;
      },
      select: function(address) {
        var target = Array.from(address || []);
        var list = devices();
        for (var i = 0; i < list.length; i++) {
          var rom = addressFor(i);
          var match = rom.every(function(b, bi) { return target[bi] === b; });
          if (match) { selectedIdx = i; return; }
        }
        selectedIdx = 0;
      },
      skip: function() { selectedIdx = 0; },
      write: function(val) {
        var b = Number(val) & 0xFF;
        pulseBusPin();
        if (b === 0x44) { // CONVERT_T
          latchScratchpad(selectedIdx);
        } else if (b === 0xBE) { // READ_SCRATCHPAD
          latchScratchpad(selectedIdx);
          readByteIdx = 0;
          readBitIdx = 0;
        }
      },
      read: function() {
        pulseBusPin();
        if (devices().length === 0) return 0xFF;
        if (readByteIdx >= scratchpad.length) return 0xFF;
        var val = scratchpad[readByteIdx++];
        readBitIdx = 0;
        return val;
      },
      read_bit: function() {
        if (devices().length === 0) return 1;
        if (readByteIdx >= scratchpad.length) return 1;
        var bit = (scratchpad[readByteIdx] >> readBitIdx) & 1;
        readBitIdx++;
        if (readBitIdx >= 8) {
          readBitIdx = 0;
          readByteIdx++;
        }
        return bit;
      },
      write_bit: function(bit) {
        writeBitAcc |= ((bit ? 1 : 0) << writeBitCount);
        writeBitCount++;
        if (writeBitCount >= 8) {
          var byteVal = writeBitAcc;
          writeBitAcc = 0;
          writeBitCount = 0;
          this.write(byteVal);
        }
      },
      depower: function() {},
      addressFor: addressFor,
      deviceCount: function() { return devices().length; },
    };
  },
};
