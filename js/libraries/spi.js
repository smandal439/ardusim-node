/**
 * SPI Library Plugin for ArduSim
 *
 * Provides SPI simulation.
 * Supports: begin, transfer, end.
 *
 * Usage in Arduino code:
 *   #include <SPI.h>
 *   SPI.begin();
 *   SPI.transfer(data);
 *   SPI.end();
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['SPI'] = {
  classes: [],
  includes: ['<SPI.h>'],

  transpile: [
    [/\bSPI\.begin\s*\(/g, '_a.spiBegin('],
    [/\bSPI\.transfer\s*\(/g, '_a.spiTransfer('],
    [/\bSPI\.end\s*\(/g, '_a.spiEnd('],
  ],

  runtime: function(self) {
    function _findActiveMcp3008(canvas) {
      if (!canvas || !Array.isArray(canvas.components)) return null;
      const list = canvas.components.filter(c => c.type === 'ic_mcp3008');
      if (list.length === 0) return null;
      if (list.length === 1) return list[0];
      // Prefer one whose CS pin is currently LOW
      for (const inst of list) {
        const pn = typeof canvas._getConnectedPinNum === 'function' ? canvas._getConnectedPinNum(inst.id, 'CS') : null;
        if (pn !== null && self.pinStates && !self.pinStates['pin_' + pn]) return inst;
      }
      return list[0];
    }

    return {
      spiBegin: function() { self._serialLog('[SPI] begin\n', 'system'); },
      spiTransfer: function(val) {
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
        return 0;
      },
      spiEnd: function() { },
    };
  },

  constants: {},
};
