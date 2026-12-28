/**
 * js/libraries/mcp_can.js — MCP2515 CAN Bus Library Plugin for ArduSim
 *
 * Implements:
 *  - MCP_CAN library API (Cory Fowler / Seeed-Studio standard CAN bus library)
 *  - Sandeep Mistry CAN.h API compatibility
 *  - Shared global bus (window._canBus) with multi-board frame delivery
 *  - Live integration with ArduSim Protocol Sniffer (window.NetworkPacketBus)
 *  - Hardware canvas component pairing (mcp2515_can) with visual TX/RX LEDs and INT pin
 */

(function(global) {
  'use strict';

  global.ArduinoLibs = global.ArduinoLibs || {};

  // ── Global CAN Bus ──
  if (!global._canBus) {
    global._canBus = {
      nodes: {},       // boardIndex or nodeId -> node registration
      modules: {},     // instId -> canvas component instance
      listeners: new Set(),

      /**
       * Deliver a CAN frame from a sender to the bus
       */
      transmitFrame: function(fromBoardIdx, frame) {
        if (!frame) return false;
        var canId = Number(frame.id) || 0;
        var ext = !!frame.ext;
        var rtr = !!frame.rtr;
        var data = frame.data || [];
        var len = Math.min(8, Number(frame.len != null ? frame.len : data.length) || 0);

        var payloadBytes = [];
        for (var i = 0; i < len; i++) {
          payloadBytes.push((data[i] != null ? Number(data[i]) : 0) & 0xFF);
        }

        var hexBytes = payloadBytes.map(function(b) {
          return b.toString(16).toUpperCase().padStart(2, '0');
        }).join(' ');

        var idHex = '0x' + canId.toString(16).toUpperCase().padStart(ext ? 8 : 3, '0');

        // Pulse TX LED on sender's canvas module
        for (var mid in this.modules) {
          var mod = this.modules[mid];
          if (mod && (mod.boardIndex === fromBoardIdx || mod.props.nodeIndex === fromBoardIdx)) {
            mod.lastTxTime = Date.now();
            if (mod.inst && mod.inst._state) mod.inst._state.lastTxTime = Date.now();
          }
        }

        var deliveredCount = 0;

        // Deliver frame to all OTHER nodes registered on the bus
        for (var nid in this.nodes) {
          var node = this.nodes[nid];
          if (!node || node.boardIndex === fromBoardIdx) continue;

          // Check if receiver has filter/mask configured
          if (node.acceptsFrame && !node.acceptsFrame(canId, ext)) {
            continue;
          }

          // Push to node's receive FIFO (limit to 64 frames)
          if (node.rxQueue.length < 64) {
            node.rxQueue.push({
              id: canId,
              ext: ext,
              rtr: rtr,
              len: len,
              data: payloadBytes.slice(),
              timestamp: Date.now()
            });
          }

          // Pulse RX LED on receiver's canvas module and assert INT pin LOW
          for (var rMid in this.modules) {
            var rMod = this.modules[rMid];
            if (rMod && (rMod.boardIndex === node.boardIndex || rMod.props.nodeIndex === node.boardIndex)) {
              rMod.lastRxTime = Date.now();
              if (rMod.inst && rMod.inst._state) rMod.inst._state.lastRxTime = Date.now();
              if (rMod.inst && rMod.inst.setPin) {
                rMod.inst.setPin('INT', 0); // Active-low interrupt
              }
            }
          }

          // Trigger onReceive callback if registered (Sandeep Mistry CAN.h style)
          if (typeof node.onReceiveCb === 'function') {
            (function(n, pLen) {
              setTimeout(function() {
                try { n.onReceiveCb(pLen); } catch (e) {}
              }, 1);
            })(node, len);
          }

          deliveredCount++;
        }

        // Log to Network / Protocol Sniffer
        if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
          global.NetworkPacketBus.logPacket({
            protocol: 'can',
            from: 'Node' + fromBoardIdx + ' (' + idHex + ')',
            to: 'CAN Bus',
            fromBoard: fromBoardIdx,
            len: len,
            payload: 'ID: ' + idHex + (ext ? ' [EXT]' : ' [STD]') + (rtr ? ' [RTR]' : '') + ' DLC: ' + len + (len > 0 ? ' DATA: ' + hexBytes : ''),
            status: 'OK',
            meta: {
              id: canId,
              idHex: idHex,
              ext: ext,
              rtr: rtr,
              len: len,
              data: payloadBytes
            }
          });
        }

        return true;
      }
    };
  }

  // ── MCP_CAN JavaScript Class ──
  function MCP_CAN(csPin) {
    this.csPin = csPin != null ? Number(csPin) : 10;
    this.mode = 0; // MCP_NORMAL
    this.speed = 15; // CAN_500KBPS
    this.clock = 2; // MCP_8MHZ
    this.rxQueue = [];
    this.lastRxId = 0;
    this.lastRxExt = 0;
    this.lastRxRtr = 0;
    this.lastRxLen = 0;
    this.lastRxData = [0, 0, 0, 0, 0, 0, 0, 0];
    this.boardIndex = 0;
    this.onReceiveCb = null;

    // Filters and masks (up to 2 masks and 6 filters on MCP2515)
    this.masks = [0, 0];
    this.filters = [0, 0, 0, 0, 0, 0];

    // Packet builder state for Sandeep Mistry CAN.h API
    this._txPacket = null;
    this._rxPacketPos = 0;

    // Register node on the shared CAN bus
    var self = this;
    this._registerOnBus = function(bIdx) {
      self.boardIndex = bIdx != null ? bIdx : (self._sim ? (self._sim.boardIndex || 0) : 0);
      global._canBus.nodes[self.boardIndex] = self;
    };
  }

  MCP_CAN.prototype.acceptsFrame = function(canId, ext) {
    // If no filters configured, accept all frames
    var hasActiveFilter = this.filters.some(function(f) { return f !== 0; });
    if (!hasActiveFilter) return true;

    // Check filter match against mask
    for (var i = 0; i < this.filters.length; i++) {
      var mask = i < 2 ? this.masks[0] : this.masks[1];
      var filt = this.filters[i];
      if (filt === 0 && mask === 0) continue;
      if (mask === 0) {
        if (canId === filt) return true;
      } else {
        if ((canId & mask) === (filt & mask)) return true;
      }
    }
    return false;
  };

  MCP_CAN.prototype.begin = function(mode, speed, clock) {
    // Handle both begin(mode, speed, clock) and begin(speed)
    if (typeof mode === 'number' && speed === undefined) {
      this.speed = mode;
      this.mode = 0; // MCP_NORMAL
    } else {
      this.mode = mode != null ? Number(mode) : 0;
      this.speed = speed != null ? Number(speed) : 15;
      this.clock = clock != null ? Number(clock) : 2;
    }

    this._registerOnBus(this._sim ? this._sim.boardIndex : 0);

    if (this._sim && typeof this._sim._serialLog === 'function') {
      var speedKbps = 500;
      if (this.speed === 15) speedKbps = 500;
      else if (this.speed === 14) speedKbps = 250;
      else if (this.speed === 12) speedKbps = 125;
      else if (this.speed === 16) speedKbps = 1000;
      else if (this.speed > 1000) speedKbps = Math.round(this.speed / 1000);
      this._sim._serialLog('[CAN] MCP2515 initialized: CS=' + this.csPin + ' @ ' + speedKbps + ' kbps\n', 'system');
    }

    return 0; // CAN_OK
  };

  MCP_CAN.prototype.init_CS = function(csPin) {
    this.csPin = Number(csPin) || 10;
  };

  MCP_CAN.prototype.setMode = function(mode) {
    this.mode = Number(mode) || 0;
    return 0; // CAN_OK
  };

  MCP_CAN.prototype.sendMsgBuf = function(id, ext, len, data) {
    // Handle 3 arguments: sendMsgBuf(id, len, data) where ext defaults to 0
    if (data === undefined && Array.isArray(len)) {
      data = len;
      len = ext;
      ext = 0;
    }

    var canId = Number(id) || 0;
    var isExt = ext === 1 || ext === true;
    var length = Number(len) || (data ? data.length : 0);

    var bytes = [];
    if (Array.isArray(data) || (data && typeof data.length === 'number')) {
      for (var i = 0; i < length; i++) {
        bytes.push(Number(data[i]) & 0xFF);
      }
    } else if (typeof data === 'number') {
      bytes.push(data & 0xFF);
    }

    var frame = {
      id: canId,
      ext: isExt,
      rtr: false,
      len: bytes.length,
      data: bytes
    };

    var bIdx = this._sim ? (this._sim.boardIndex || 0) : this.boardIndex;
    global._canBus.transmitFrame(bIdx, frame);

    if (this._sim && typeof this._sim._serialLog === 'function') {
      var hex = bytes.map(function(b) { return b.toString(16).toUpperCase().padStart(2, '0'); }).join(' ');
      var idStr = '0x' + canId.toString(16).toUpperCase().padStart(isExt ? 8 : 3, '0');
      this._sim._serialLog('[CAN TX] ID: ' + idStr + ' [' + bytes.length + '] ' + hex + '\n', 'system');
    }

    return 0; // CAN_OK
  };

  MCP_CAN.prototype.checkReceive = function() {
    return (this.rxQueue && this.rxQueue.length > 0) ? 0 : 1; // 0 = CAN_MSGAVAIL, 1 = CAN_NOMSG
  };

  MCP_CAN.prototype._readMsgInternal = function() {
    if (!this.rxQueue || this.rxQueue.length === 0) return null;
    var pkt = this.rxQueue.shift();

    this.lastRxId = pkt.id;
    this.lastRxExt = pkt.ext ? 1 : 0;
    this.lastRxRtr = pkt.rtr ? 1 : 0;
    this.lastRxLen = pkt.len;
    this.lastRxData = pkt.data.slice();

    // If queue is now empty, reset INT pin back HIGH on corresponding module
    if (this.rxQueue.length === 0) {
      for (var mid in global._canBus.modules) {
        var mod = global._canBus.modules[mid];
        if (mod && (mod.boardIndex === this.boardIndex || mod.props.nodeIndex === this.boardIndex)) {
          if (mod.inst && mod.inst.setPin) {
            mod.inst.setPin('INT', 1);
          }
        }
      }
    }

    if (this._sim && typeof this._sim._serialLog === 'function') {
      var hex = pkt.data.map(function(b) { return b.toString(16).toUpperCase().padStart(2, '0'); }).join(' ');
      var idStr = '0x' + pkt.id.toString(16).toUpperCase().padStart(pkt.ext ? 8 : 3, '0');
      this._sim._serialLog('[CAN RX] ID: ' + idStr + ' [' + pkt.len + '] ' + hex + '\n', 'system');
    }

    return pkt;
  };

  MCP_CAN.prototype.readMsgBuf = function(rxId, len, buf) {
    var pkt = this._readMsgInternal();
    if (!pkt) return 1; // CAN_NOMSG
    if (buf && Array.isArray(buf)) {
      for (var i = 0; i < pkt.len; i++) {
        buf[i] = pkt.data[i];
      }
    }
    return 0; // CAN_OK
  };

  MCP_CAN.prototype.getCanId = function() {
    return this.lastRxId;
  };

  MCP_CAN.prototype.isExtendedFrame = function() {
    return this.lastRxExt;
  };

  MCP_CAN.prototype.isRemoteRequest = function() {
    return this.lastRxRtr;
  };

  MCP_CAN.prototype.init_Mask = function(num, ext, ulData) {
    if (num >= 0 && num < 2) {
      this.masks[num] = Number(ulData) || 0;
    }
    return 0;
  };

  MCP_CAN.prototype.init_Filt = function(num, ext, ulData) {
    if (num >= 0 && num < 6) {
      this.filters[num] = Number(ulData) || 0;
    }
    return 0;
  };

  MCP_CAN.prototype.checkError = function() {
    return 0; // CAN_OK
  };

  // ── Sandeep Mistry CAN.h Compatibility Methods ──
  MCP_CAN.prototype.beginPacket = function(id, dlc, rtr) {
    this._txPacket = {
      id: Number(id) || 0,
      ext: id > 0x7FF,
      rtr: !!rtr,
      len: dlc != null ? Number(dlc) : 0,
      data: []
    };
    return 1;
  };

  MCP_CAN.prototype.write = function(val) {
    if (!this._txPacket) return 0;
    if (Array.isArray(val) || (val && typeof val.length === 'number')) {
      for (var i = 0; i < val.length; i++) {
        if (this._txPacket.data.length < 8) {
          this._txPacket.data.push(Number(val[i]) & 0xFF);
        }
      }
      return val.length;
    } else {
      if (this._txPacket.data.length < 8) {
        this._txPacket.data.push(Number(val) & 0xFF);
        return 1;
      }
    }
    return 0;
  };

  MCP_CAN.prototype.endPacket = function() {
    if (!this._txPacket) return 0;
    this._txPacket.len = this._txPacket.data.length;
    var bIdx = this._sim ? (this._sim.boardIndex || 0) : this.boardIndex;
    global._canBus.transmitFrame(bIdx, this._txPacket);
    this._txPacket = null;
    return 1;
  };

  MCP_CAN.prototype.parsePacket = function() {
    var pkt = this._readMsgInternal();
    if (!pkt) return 0;
    this._activeRxPacket = pkt;
    this._rxPacketPos = 0;
    return pkt.len;
  };

  MCP_CAN.prototype.packetId = function() {
    return this._activeRxPacket ? this._activeRxPacket.id : this.lastRxId;
  };

  MCP_CAN.prototype.packetExtended = function() {
    return this._activeRxPacket ? this._activeRxPacket.ext : (this.lastRxExt === 1);
  };

  MCP_CAN.prototype.packetRtr = function() {
    return this._activeRxPacket ? this._activeRxPacket.rtr : (this.lastRxRtr === 1);
  };

  MCP_CAN.prototype.packetDlc = function() {
    return this._activeRxPacket ? this._activeRxPacket.len : this.lastRxLen;
  };

  MCP_CAN.prototype.available = function() {
    if (!this._activeRxPacket) return 0;
    return Math.max(0, this._activeRxPacket.len - this._rxPacketPos);
  };

  MCP_CAN.prototype.read = function() {
    if (!this._activeRxPacket || this._rxPacketPos >= this._activeRxPacket.len) return -1;
    return this._activeRxPacket.data[this._rxPacketPos++];
  };

  MCP_CAN.prototype.peek = function() {
    if (!this._activeRxPacket || this._rxPacketPos >= this._activeRxPacket.len) return -1;
    return this._activeRxPacket.data[this._rxPacketPos];
  };

  MCP_CAN.prototype.filter = function(id, mask) {
    this.masks[0] = mask != null ? Number(mask) : 0x7FF;
    this.filters[0] = id != null ? Number(id) : 0;
    return 1;
  };

  MCP_CAN.prototype.onReceive = function(cb) {
    this.onReceiveCb = cb;
  };

  // ── Register Library Plugin ──
  global.ArduinoLibs['MCP_CAN'] = {
    priority: 25,
    classes: ['MCP_CAN', 'mcp_can'],
    includes: [
      '<mcp_can.h>', 'mcp_can.h',
      '<mcp_can_dfs.h>', 'mcp_can_dfs.h',
      '<CAN.h>', 'CAN.h',
      '<CANBus.h>', 'CANBus.h'
    ],

    constants: {
      CAN_OK: 0,
      CAN_FAILINIT: 1,
      CAN_FAILTX: 2,
      CAN_MSGAVAIL: 0,
      CAN_NOMSG: 1,
      CAN_CTRLERROR: 3,
      CAN_GETTXBFTIMEDOUT: 4,
      CAN_SENDMSGTIMEOUT: 5,
      CAN_FAIL: 0xFF,

      // Clock speeds
      MCP_16MHZ: 1,
      MCP_8MHZ: 2,

      // Modes
      MCP_ANY: 3,
      MCP_STD: 0,
      MCP_EXT: 1,
      MCP_STDEXT: 2,

      MCP_NORMAL: 0x00,
      MCP_SLEEP: 0x20,
      MCP_LOOPBACK: 0x40,
      MCP_LISTENONLY: 0x60,
      MCP_CONFIG: 0x80,

      // Baud rates
      CAN_5KBPS: 1,
      CAN_10KBPS: 2,
      CAN_20KBPS: 3,
      CAN_31K25BPS: 4,
      CAN_33K3BPS: 5,
      CAN_40KBPS: 6,
      CAN_50KBPS: 7,
      CAN_80KBPS: 8,
      CAN_83K3BPS: 9,
      CAN_95KBPS: 10,
      CAN_100KBPS: 11,
      CAN_125KBPS: 12,
      CAN_200KBPS: 13,
      CAN_250KBPS: 14,
      CAN_500KBPS: 15,
      CAN_1000KBPS: 16,
    },

    transpile: [
      // Compound C++ types common in MCP2515 examples: long unsigned int rxId; -> let rxId;
      [/\b(?:long\s+unsigned\s+int|unsigned\s+long\s+int)\s+(\w+)\b/g, 'let $1'],

      // Strip C/C++ pointer casting on sendMsgBuf: CAN.sendMsgBuf(id, ext, len, (byte*)&buf) -> CAN.sendMsgBuf(id, ext, len, buf)
      [/\b(\w+)\.sendMsgBuf\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*\((?:byte|uint8_t|char|unsigned\s+char)\s*\*\)\s*&?(\w+)\s*\)/g, '$1.sendMsgBuf($2, $3, $4, $5)'],

      // 4-arg readMsgBuf: CAN.readMsgBuf(&rxId, &ext, &len, rxBuf)
      [/\b(\w+)\.readMsgBuf\s*\(\s*&?(\w+)\s*,\s*&?(\w+)\s*,\s*&?(\w+)\s*,\s*(\w+)\s*\)/g, function(m, inst, rxId, ext, len, buf) {
        if (/^(Serial|Wire|SPI|WiFi|SD|Ethernet|Zigbee)$/i.test(inst)) return m;
        return '((()=>{ var _r = ' + inst + '._readMsgInternal(); if (_r) { ' + rxId + ' = _r.id; ' + ext + ' = _r.ext ? 1 : 0; ' + len + ' = _r.len; for (var _i = 0; _i < _r.len; _i++) { ' + buf + '[_i] = _r.data[_i]; } return 0; } return 1; })())';
      }],

      // 3-arg readMsgBuf: CAN.readMsgBuf(&rxId, &len, rxBuf)
      [/\b(\w+)\.readMsgBuf\s*\(\s*&?(\w+)\s*,\s*&?(\w+)\s*,\s*(\w+)\s*\)/g, function(m, inst, rxId, len, buf) {
        if (/^(Serial|Wire|SPI|WiFi|SD|Ethernet|Zigbee)$/i.test(inst)) return m;
        return '((()=>{ var _r = ' + inst + '._readMsgInternal(); if (_r) { ' + rxId + ' = _r.id; ' + len + ' = _r.len; for (var _i = 0; _i < _r.len; _i++) { ' + buf + '[_i] = _r.data[_i]; } return 0; } return 1; })())';
      }],

      // readMsgBufID with out-params: CAN.readMsgBufID(&rxId, &len, rxBuf)
      [/\b(\w+)\.readMsgBufID\s*\(\s*&?(\w+)\s*,\s*&?(\w+)\s*,\s*(\w+)\s*\)/g, function(m, inst, rxId, len, buf) {
        if (/^(Serial|Wire|SPI|WiFi|SD|Ethernet|Zigbee)$/i.test(inst)) return m;
        return '((()=>{ var _r = ' + inst + '._readMsgInternal(); if (_r) { ' + rxId + ' = _r.id; ' + len + ' = _r.len; for (var _i = 0; _i < _r.len; _i++) { ' + buf + '[_i] = _r.data[_i]; } return 0; } return 1; })())';
      }],

      // Sandeep Mistry CAN.onReceive(cb)
      [/\bCAN\.onReceive\s*\(\s*(\w+)\s*\)/g, 'CAN.onReceive($1)'],
    ],

    runtime: function(self) {
      function BoardMCP_CAN(csPin) {
        var inst = new MCP_CAN(csPin);
        inst._sim = self;
        inst.boardIndex = self.boardIndex || 0;
        inst._registerOnBus(self.boardIndex || 0);
        return inst;
      }
      BoardMCP_CAN.prototype = MCP_CAN.prototype;

      // Create a default singleton CAN instance for sketches that do #include <CAN.h> without declaring MCP_CAN
      var defaultCan = new MCP_CAN(10);
      defaultCan._sim = self;
      defaultCan.boardIndex = self.boardIndex || 0;
      defaultCan._registerOnBus(self.boardIndex || 0);

      return {
        CAN: defaultCan,
        MCP_CAN: BoardMCP_CAN,
        mcp_can: BoardMCP_CAN
      };
    }
  };

})(typeof window !== 'undefined' ? window : globalThis);
