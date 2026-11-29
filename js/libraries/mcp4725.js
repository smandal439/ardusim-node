// js/libraries/mcp4725.js — Adafruit_MCP4725 12-Bit I2C DAC plugin
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['Adafruit_MCP4725'] = {
  classes: ['Adafruit_MCP4725'],
  includes: ['<Adafruit_MCP4725.h>'],
  priority: 50,

  transpile: [
    [/(\w+)\.begin\s*\(/g, function(m, v) {
      if (/^(Serial|Wire|Wire1|SPI|WiFi|client|http|stream|server|SoftwareSerial|Serial1|Serial2)$/i.test(v)) return m;
      return '_a.mcp4725Begin(' + v + ', ';
    }],
    [/(\w+)\.setVoltage\s*\(/g, function(m, v) {
      if (/^(Serial|Wire|Wire1|SPI)$/i.test(v)) return m;
      return '_a.mcp4725SetVoltage(' + v + ', ';
    }],
  ],

  constructor: function() {
    return {
      __mcp4725: true,
      addr: 0x60,
      begin: function() {},
      setVoltage: function() {},
    };
  },

  runtime: function(self) {
    function findInst(addr) {
      const canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(c => c.type === 'ic_mcp4725' && ((c.runtimeState?.address ?? 0x60) === addr))
        || canvas.components.find(c => c.type === 'ic_mcp4725')
        || null;
    }

    return {
      mcp4725Begin: function(obj, addr) {
        const a = addr !== undefined ? (Number(addr) || 0x60) : 0x60;
        if (obj) obj.addr = a;
        self._serialLog('[MCP4725] Initialized at I2C 0x' + a.toString(16).toUpperCase() + '\n', 'system');
        return true;
      },
      mcp4725SetVoltage: function(obj, output, _writeEEPROM) {
        const addr = (obj && obj.addr) || 0x60;
        const val12 = Math.max(0, Math.min(4095, Math.round(Number(output) || 0)));
        const dac = findInst(addr);
        if (!dac) return false;
        dac.runtimeState = dac.runtimeState || {};
        dac.runtimeState._i2cWritten = val12;
        if (dac.props) dac.props.dacValue = val12;
        const canvas = window.CircuitCanvas;
        const { getComponentClass } = window.ArduinoComponents || {};
        if (!dac._componentInstance || dac._componentInstance.type !== dac.type) {
          const Cls = getComponentClass && getComponentClass('ic_mcp4725');
          if (Cls) dac._componentInstance = new Cls(dac);
        }
        if (dac._componentInstance && typeof dac._componentInstance.update === 'function') {
          dac._componentInstance.canvas = canvas;
          dac._componentInstance.update(canvas);
        }
        return true;
      },
    };
  },

  constants: {},
};
