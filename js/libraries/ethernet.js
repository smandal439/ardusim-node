/**
 * Ethernet Library Plugin for ArduSim (Arduino / W5100 / W5500)
 *
 * Implements the official Arduino Ethernet library API:
 *   - Ethernet: init, begin, localIP, subnetMask, gatewayIP, dnsServerIP, MACAddress,
 *               hardwareStatus, linkStatus, maintain, setLocalIP, setSubnetMask,
 *               setGatewayIP, setDnsServerIP, setMACAddress
 *   - IPAddress: full IP address class with index access [0..3], length, toString(), fromString()
 *   - EthernetServer: begin, available, accept, write, print, println
 *   - EthernetClient: connect, connected, available, read, peek, write, print, println, flush, stop, remoteIP, remotePort
 *   - EthernetUDP: begin, stop, beginPacket, write, endPacket, parsePacket, available, read, peek, flush, remoteIP, remotePort
 *
 * Hardware canvas integration:
 *   - Detects 'w5500_module' on CircuitCanvas
 *   - Reads IP, MAC, Gateway, Subnet, and cableConnected properties
 *   - Visual Link (Green) and Activity (Amber) LED blinking during TX/RX
 *   - Server responses are emitted to self._emitWebPage for live ArduSim Web Browser preview!
 */
(function() {
  'use strict';

  window.ArduinoLibs = window.ArduinoLibs || {};

  if (typeof window !== 'undefined') {
    if (!window._ethernetBus) {
      window._ethernetBus = {
        devices: {},
        servers: {},
        pulseActivity: function(id) {
          if (id && this.devices && this.devices[id]) {
            this.devices[id].lastActivity = Date.now();
          } else if (this.devices) {
            for (var k in this.devices) {
              this.devices[k].lastActivity = Date.now();
            }
          }
        }
      };
    }
    if (!window._ethernetBus.servers) {
      window._ethernetBus.servers = {};
    }
    if (!window._udpBus) {
      window._udpBus = { sockets: [] };
    }
  }

  /* ──────────────────────── IPAddress Class ──────────────────────── */
  function IPAddress(a, b, c, d) {
    if (!(this instanceof IPAddress)) {
      return new IPAddress(a, b, c, d);
    }

    var octets = [0, 0, 0, 0];
    if (a instanceof IPAddress) {
      octets = [a[0], a[1], a[2], a[3]];
    } else if (Array.isArray(a)) {
      octets = [a[0] || 0, a[1] || 0, a[2] || 0, a[3] || 0];
    } else if (typeof a === 'string') {
      var parts = a.trim().split('.');
      for (var i = 0; i < 4; i++) {
        octets[i] = parseInt(parts[i], 10) || 0;
      }
    } else if (typeof a === 'number' && b === undefined) {
      // 32-bit integer constructor
      var raw = a >>> 0;
      octets = [raw & 0xFF, (raw >> 8) & 0xFF, (raw >> 16) & 0xFF, (raw >> 24) & 0xFF];
    } else {
      octets = [
        (a !== undefined ? a : 0) & 0xFF,
        (b !== undefined ? b : 0) & 0xFF,
        (c !== undefined ? c : 0) & 0xFF,
        (d !== undefined ? d : 0) & 0xFF
      ];
    }

    this[0] = octets[0];
    this[1] = octets[1];
    this[2] = octets[2];
    this[3] = octets[3];
    this.length = 4;
  }

  IPAddress.prototype.toString = function() {
    return this[0] + '.' + this[1] + '.' + this[2] + '.' + this[3];
  };

  IPAddress.prototype.valueOf = function() {
    return this.toString();
  };

  if (typeof Symbol !== 'undefined' && Symbol.toPrimitive) {
    IPAddress.prototype[Symbol.toPrimitive] = function(hint) {
      if (hint === 'number') return this.raw();
      return this.toString();
    };
  }

  IPAddress.prototype.fromString = function(str) {
    if (!str || typeof str !== 'string') return false;
    var parts = str.trim().split('.');
    if (parts.length !== 4) return false;
    for (var i = 0; i < 4; i++) {
      var n = parseInt(parts[i], 10);
      if (isNaN(n) || n < 0 || n > 255) return false;
      this[i] = n;
    }
    return true;
  };

  IPAddress.prototype.raw = function() {
    return ((this[0] & 0xFF) |
           ((this[1] & 0xFF) << 8) |
           ((this[2] & 0xFF) << 16) |
           ((this[3] & 0xFF) << 24)) >>> 0;
  };

  IPAddress.prototype.equals = function(other) {
    if (!other) return false;
    if (typeof other === 'string') return this.toString() === other.trim();
    return this[0] === other[0] &&
           this[1] === other[1] &&
           this[2] === other[2] &&
           this[3] === other[3];
  };

  /* ──────────────────────── Ethernet Library Definition ──────────────────────── */
  window.ArduinoLibs['Ethernet'] = {
    classes: ['Ethernet', 'EthernetServer', 'EthernetClient', 'EthernetUDP', 'IPAddress', 'NativeEthernetServer', 'NativeEthernetClient', 'NativeEthernetUDP', 'STM32Ethernet', 'STM32Server', 'STM32Client', 'STM32UDP'],
    includes: [
      '<Ethernet.h>',
      '<EthernetClient.h>',
      '<EthernetServer.h>',
      '<EthernetUdp.h>',
      '<utility/w5100.h>',
      '<Dhcp.h>',
      '<NativeEthernet.h>',
      '<NativeEthernetClient.h>',
      '<NativeEthernetServer.h>',
      '<NativeEthernetUdp.h>',
      '<QNEthernet.h>',
      '<STM32Ethernet.h>',
      '<STM32EthernetServer.h>',
      '<STM32EthernetClient.h>',
      '<STM32EthernetUdp.h>',
      '<LwIP.h>',
      '"stm32f7xx_hal_eth.h"',
      '<stm32f7xx_hal_eth.h>'
    ],

    constants: {
      EthernetNoHardware: 0,
      EthernetW5100: 1,
      EthernetW5200: 2,
      EthernetW5500: 3,
      LinkON: 1,
      LinkOFF: 2,
      Unknown: 0,
      UDP_TX_PACKET_MAX_SIZE: 24,
    },

    transpile: [
      // NativeEthernet & QNEthernet aliases for Teensy 4.1
      [/\bNativeEthernet\./g, 'Ethernet.'],
      [/\bNativeEthernetServer\b/g, 'EthernetServer'],
      [/\bNativeEthernetClient\b/g, 'EthernetClient'],
      [/\bNativeEthernetUDP\b/g, 'EthernetUDP'],
      [/\bqn::Ethernet\b/g, 'Ethernet'],
      [/\bqn::EthernetServer\b/g, 'EthernetServer'],
      [/\bqn::EthernetClient\b/g, 'EthernetClient'],

      // STM32Ethernet & LwIP aliases for STM32F746
      [/\bSTM32Ethernet\./g, 'Ethernet.'],
      [/\bSTM32Ethernet\b/g, 'Ethernet'],
      [/\bSTM32Server\b/g, 'EthernetServer'],
      [/\bSTM32Client\b/g, 'EthernetClient'],
      [/\bSTM32UDP\b/g, 'EthernetUDP'],

      // Ethernet.init(csPin) → _a.ethInit(csPin)
      [/\bEthernet\.init\s*\(/g, '_a.ethInit('],
      [/\bEthernet\.init\s*\(/g, '_a.ethInit('],
      // Ethernet.begin(...) → _a.ethBegin(...)
      [/\bEthernet\.begin\s*\(/g, '_a.ethBegin('],
      // Ethernet.localIP() → _a.ethLocalIP()
      [/\bEthernet\.localIP\s*\(/g, '_a.ethLocalIP('],
      // Ethernet.subnetMask() → _a.ethSubnetMask()
      [/\bEthernet\.subnetMask\s*\(/g, '_a.ethSubnetMask('],
      // Ethernet.gatewayIP() → _a.ethGatewayIP()
      [/\bEthernet\.gatewayIP\s*\(/g, '_a.ethGatewayIP('],
      // Ethernet.dnsServerIP() → _a.ethDnsServerIP()
      [/\bEthernet\.dnsServerIP\s*\(/g, '_a.ethDnsServerIP('],
      // Ethernet.MACAddress(...) → _a.ethMACAddress('],
      [/\bEthernet\.MACAddress\s*\(/g, '_a.ethMACAddress('],
      [/\bEthernet\.localMAC\s*\(/g, '_a.ethLocalMAC('],
      [/\bEthernet\.macAddress\s*\(/g, '_a.ethMacAddress('],
      // Ethernet.hardwareStatus() → _a.ethHardwareStatus()
      [/\bEthernet\.hardwareStatus\s*\(/g, '_a.ethHardwareStatus('],
      // Ethernet.linkStatus() → _a.ethLinkStatus()
      [/\bEthernet\.linkStatus\s*\(/g, '_a.ethLinkStatus('],
      // Ethernet.maintain() → _a.ethMaintain()
      [/\bEthernet\.maintain\s*\(/g, '_a.ethMaintain('],
      // Ethernet.setLocalIP(...) → _a.ethSetLocalIP(...)
      [/\bEthernet\.setLocalIP\s*\(/g, '_a.ethSetLocalIP('],
      // Ethernet.setSubnetMask(...) → _a.ethSetSubnetMask(...)
      [/\bEthernet\.setSubnetMask\s*\(/g, '_a.ethSetSubnetMask('],
      // Ethernet.setGatewayIP(...) → _a.ethSetGatewayIP(...)
      [/\bEthernet\.setGatewayIP\s*\(/g, '_a.ethSetGatewayIP('],
      // Ethernet.setDnsServerIP(...) → _a.ethSetDnsServerIP(...)
      [/\bEthernet\.setDnsServerIP\s*\(/g, '_a.ethSetDnsServerIP('],
      // Ethernet.setMACAddress(...) → _a.ethSetMACAddress(...)
      [/\bEthernet\.setMACAddress\s*\(/g, '_a.ethSetMACAddress('],
    ],

    runtime: function(self) {
      var ethState = null;

      function _hasCanvasWires() {
        var canvas = window.CircuitCanvas;
        return !!(canvas && Array.isArray(canvas.components) && Array.isArray(canvas.wires));
      }

      function _getMyBoard(canvas) {
        if (!canvas || !Array.isArray(canvas.components)) return null;
        if (typeof canvas.getAllBoardInsts === 'function') {
          var boards = canvas.getAllBoardInsts();
          return boards[self.boardIndex || 0] || null;
        }
        var boardTypes = {
          arduino_uno: 1, arduino_nano: 1, esp32_devkit_v1: 1, esp32_s3: 1,
          esp32_c3: 1, esp32_cam: 1, lpc2148: 1, stm32f746_disco: 1,
          pico2w: 1, teensy41: 1, intel_8085: 1, intel_8051: 1, industrial_plc: 1
        };
        var list = [];
        for (var i = 0; i < canvas.components.length; i++) {
          var c = canvas.components[i];
          if (c && boardTypes[c.type]) list.push(c);
        }
        return list[self.boardIndex || 0] || null;
      }

      function _getExpectedSpiPins(boardType) {
        if (boardType === 'esp32_devkit_v1' || boardType === 'esp32_cam') {
          return { mosi: 23, miso: 19, sck: 18 };
        }
        if (boardType === 'esp32_s3') {
          return { mosi: 11, miso: 13, sck: 12 };
        }
        if (boardType === 'esp32_c3') {
          return { mosi: 6, miso: 5, sck: 4 };
        }
        if (boardType === 'pico2w') {
          return { mosi: 19, miso: 16, sck: 18 };
        }
        return { mosi: 11, miso: 12, sck: 13 };
      }

      function _pinIdToNum(canvas, pinId) {
        if (canvas && typeof canvas._pinToNumber === 'function') {
          return canvas._pinToNumber(pinId);
        }
        var s = String(pinId || '');
        if (/^D\d+$/.test(s)) return parseInt(s.slice(1), 10);
        if (/^\d+$/.test(s)) return parseInt(s, 10);
        var aMap = { A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19 };
        return (s in aMap) ? aMap[s] : null;
      }

      function _getConnectedBoardPins(canvas, startInstId, startPinId, targetBoardId) {
        var found = [];
        if (!canvas || !Array.isArray(canvas.wires)) return found;
        var compById = {};
        for (var i = 0; i < canvas.components.length; i++) {
          var comp = canvas.components[i];
          if (comp && comp.id) compById[comp.id] = comp;
        }
        var visited = {};
        var queue = [{ instId: startInstId, pinId: startPinId }];
        var defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
        var directContacts = (typeof canvas._getDirectContacts === 'function')
          ? (canvas._directContacts || canvas._getDirectContacts())
          : canvas._directContacts;

        while (queue.length > 0) {
          var cur = queue.shift();
          var key = cur.instId + ':' + cur.pinId;
          if (visited[key]) continue;
          visited[key] = true;

          if (cur.instId === targetBoardId) {
            var pn = _pinIdToNum(canvas, cur.pinId);
            if (pn !== null && pn !== undefined && found.indexOf(pn) === -1) {
              found.push(pn);
            }
            continue;
          }

          var curInst = compById[cur.instId];
          if (curInst && (curInst.type === 'breadboard' || curInst.type === 'breadboard_small') &&
              typeof window._breadboardGetGroup === 'function' && defs && defs[curInst.type]) {
            var grp = window._breadboardGetGroup(cur.pinId);
            if (grp) {
              var bbPins = defs[curInst.type].pins || [];
              for (var p = 0; p < bbPins.length; p++) {
                if (bbPins[p].id !== cur.pinId && window._breadboardGetGroup(bbPins[p].id) === grp) {
                  queue.push({ instId: curInst.id, pinId: bbPins[p].id });
                }
              }
            }
          }

          for (var wIdx = 0; wIdx < canvas.wires.length; wIdx++) {
            var w = canvas.wires[wIdx];
            if (!w || !w.from || !w.to) continue;
            if (w.from.instId === cur.instId && w.from.pinId === cur.pinId) {
              queue.push({ instId: w.to.instId, pinId: w.to.pinId });
            } else if (w.to.instId === cur.instId && w.to.pinId === cur.pinId) {
              queue.push({ instId: w.from.instId, pinId: w.from.pinId });
            }
          }

          if (directContacts && typeof directContacts.get === 'function') {
            var contacts = directContacts.get(key);
            if (contacts) {
              for (var ci = 0; ci < contacts.length; ci++) {
                queue.push({ instId: contacts[ci].instId, pinId: contacts[ci].pinId });
              }
            }
          }
        }
        return found;
      }

      function _hasPowerOrGroundWireFallback(canvas, instId, pinId, isPower) {
        var re = isPower ? /^(5V\d*|3V3.*|3\.3V|VCC|VIN|IOREF|pos)$/i : /^(GND\d*|GND_D|AGND|gnd|neg)$/i;
        for (var i = 0; i < canvas.wires.length; i++) {
          var w = canvas.wires[i];
          if (!w || !w.from || !w.to) continue;
          if (w.from.instId === instId && w.from.pinId === pinId && re.test(w.to.pinId)) return true;
          if (w.to.instId === instId && w.to.pinId === pinId && re.test(w.from.pinId)) return true;
        }
        return false;
      }

      function _isW5500WiredToBoard(canvas, w5500Inst, boardInst, csPin) {
        if (!canvas || !w5500Inst || !boardInst) return false;

        // 1. Power (VCC) and Ground (GND)
        if (typeof canvas._tracePinNet === 'function') {
          var vccNet = canvas._tracePinNet(w5500Inst.id, 'VCC');
          var vccOk = !!(vccNet && Array.isArray(vccNet.sources) && vccNet.sources.some(function(s) {
            return s.voltage >= 3.0;
          }));
          if (!vccOk) return false;

          var gndNet = canvas._tracePinNet(w5500Inst.id, 'GND');
          var gndOk = !!(gndNet && Array.isArray(gndNet.grounds) && gndNet.grounds.some(function(g) {
            return g.type === 'gnd';
          }));
          if (!gndOk) return false;
        } else {
          if (!_hasPowerOrGroundWireFallback(canvas, w5500Inst.id, 'VCC', true)) return false;
          if (!_hasPowerOrGroundWireFallback(canvas, w5500Inst.id, 'GND', false)) return false;
        }

        // 2. SPI signals (CS, SCK, MOSI, MISO) wired to this board
        var expected = _getExpectedSpiPins(boardInst.type);
        var expectedCs = (csPin !== undefined && csPin !== null) ? Number(csPin) : 10;

        if (_getConnectedBoardPins(canvas, w5500Inst.id, 'CS', boardInst.id).indexOf(expectedCs) === -1) return false;
        if (_getConnectedBoardPins(canvas, w5500Inst.id, 'SCK', boardInst.id).indexOf(expected.sck) === -1) return false;
        if (_getConnectedBoardPins(canvas, w5500Inst.id, 'MOSI', boardInst.id).indexOf(expected.mosi) === -1) return false;
        if (_getConnectedBoardPins(canvas, w5500Inst.id, 'MISO', boardInst.id).indexOf(expected.miso) === -1) return false;

        return true;
      }

      // Find Ethernet hardware (W5500 module wired to this board, or onboard Teensy 4.1 / STM32F746)
      function _findEthernetDevice(csPin) {
        var canvas = window.CircuitCanvas;
        if (!canvas || !Array.isArray(canvas.components)) return null;

        var myBoard = _getMyBoard(canvas);
        var boardType = (myBoard && myBoard.type) || (self && self.board) || null;

        // Boards with onboard Ethernet MAC/PHY do not require external W5500 SPI wiring
        if (boardType === 'teensy41' || boardType === 'stm32f746_disco') {
          if (myBoard && (myBoard.type === 'teensy41' || myBoard.type === 'stm32f746_disco')) {
            return myBoard;
          }
          for (var b = 0; b < canvas.components.length; b++) {
            var bc = canvas.components[b];
            if (bc && (bc.type === 'teensy41' || bc.type === 'stm32f746_disco')) {
              return bc;
            }
          }
        }

        // When canvas wire topology is active, require a W5500 wired to this board
        if (Array.isArray(canvas.wires)) {
          if (!myBoard) return null;
          var targetCs = (csPin !== undefined && csPin !== null) ? csPin : (ethState ? ethState.csPin : 10);
          for (var i = 0; i < canvas.components.length; i++) {
            var c = canvas.components[i];
            if (c && c.type === 'w5500_module' && _isW5500WiredToBoard(canvas, c, myBoard, targetCs)) {
              return c;
            }
          }
          return null;
        }

        // Fallback for minimal mock canvases in isolated unit tests (no wires array)
        for (var j = 0; j < canvas.components.length; j++) {
          var mc = canvas.components[j];
          if (mc && (mc.type === 'w5500_module' || mc.type === 'teensy41' || mc.type === 'stm32f746_disco')) {
            return mc;
          }
        }
        return null;
      }

      function _isHardwareAvailable() {
        if (_hasCanvasWires()) {
          return !!_findEthernetDevice();
        }
        return true;
      }

      function _pulseEthActivity() {
        var mod = _findEthernetDevice();
        if (mod) {
          mod._lastActivity = Date.now();
          mod._lastEthActivity = Date.now();
        }
        if (window._ethernetBus && typeof window._ethernetBus.pulseActivity === 'function') {
          window._ethernetBus.pulseActivity(mod ? mod.id : null);
        }
      }

      function _formatMac(mac) {
        if (!mac) return 'DE:AD:BE:EF:FE:ED';
        if (typeof mac === 'string') return mac;
        if (Array.isArray(mac) || (typeof mac === 'object' && 'length' in mac)) {
          var hex = [];
          for (var i = 0; i < 6; i++) {
            var b = mac[i] !== undefined ? mac[i] : 0;
            hex.push((b < 16 ? '0' : '') + Number(b).toString(16).toUpperCase());
          }
          return hex.join(':');
        }
        return 'DE:AD:BE:EF:FE:ED';
      }

      // Initialize simulator ethernet context
      var _initDev = _findEthernetDevice();
      var _hasHwAtInit = _initDev || !_hasCanvasWires();
      var _defaultMac = (_initDev && _initDev.type === 'stm32f746_disco') ? [0x00, 0x80, 0xE1, 0x00, 0x00, 0x01] :
                        (_initDev && _initDev.type === 'teensy41') ? [0x04, 0xE9, 0xE5, 0x11, 0x22, 0x33] :
                        [0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED];
      var _defaultMacStr = (_initDev && _initDev.props && _initDev.props.mac) || _formatMac(_defaultMac);
      var _defaultIpStr = !_hasHwAtInit ? '0.0.0.0' :
                          ((_initDev && _initDev.props && _initDev.props.ipAddress) ||
                          ((_initDev && _initDev.type === 'stm32f746_disco') ? '192.168.1.178' : '192.168.1.177'));

      ethState = self._ethernet = self._ethernet || {
        csPin: 10,
        mac: _defaultMac,
        macStr: _defaultMacStr,
        ip: new IPAddress(_defaultIpStr),
        dns: new IPAddress(192, 168, 1, 1),
        gateway: new IPAddress(192, 168, 1, 1),
        subnet: new IPAddress(255, 255, 255, 0),
        initialized: false,
        hardwareType: _hasHwAtInit ? 3 : 0, // EthernetW5500 : EthernetNoHardware
        server: null,
        pendingClients: [],
        activeSockets: {},
      };

      // Handler for Web Browser navigation (e.g. clicking /led/on in ArduSim Web Browser)
      ethState._handleWebNavigate = function(urlPath) {
        if (!ethState.server || !ethState.initialized || !_isHardwareAvailable()) return;
        var reqPath = urlPath || '/';
        var client = new EthernetClient();
        client._isServerClient = true;
        client._reqUrl = reqPath;
        client._inBuffer = 'GET ' + reqPath + ' HTTP/1.1\r\n' +
                           'Host: ' + ethState.ip.toString() + '\r\n' +
                           'User-Agent: ArduSimBrowser/1.0\r\n' +
                           'Accept: text/html,application/xhtml+xml\r\n' +
                           'Connection: close\r\n\r\n';
        client._inPos = 0;
        client._connected = true;
        ethState.pendingClients.push(client);
        _pulseEthActivity();

        if (typeof window !== 'undefined' && window.NetworkPacketBus) {
          window.NetworkPacketBus.logPacket({
            protocol: 'ethernet',
            from: 'WebBrowser (192.168.1.100:54321)',
            to: ethState.ip.toString() + ':' + (ethState.server ? ethState.server.port : 80),
            payload: 'GET ' + reqPath + ' HTTP/1.1',
            len: client._inBuffer.length,
            status: 'OK',
            fromBoard: self.boardIndex || 0,
            meta: { method: 'GET', path: reqPath }
          });
        }
      };

      /* ──────────────────────── EthernetClient Class ──────────────────────── */
      function EthernetClient(sock) {
        if (!(this instanceof EthernetClient)) {
          return new EthernetClient(sock);
        }
        this._sock = sock !== undefined ? sock : 0;
        this._connected = false;
        this._isServerClient = false;
        this._inBuffer = '';
        this._inPos = 0;
        this._outBuffer = '';
        this._remoteIP = new IPAddress(192, 168, 1, 100);
        this._remotePort = 54321;
        this._reqUrl = '/';
      }

      EthernetClient.prototype.connect = function(host, port) {
        if (!_isHardwareAvailable() || !ethState.initialized) {
          self._serialLog('[EthernetClient] Connect failed: Ethernet hardware not found or not initialized\n', 'system');
          return 0;
        }
        var mod = _findEthernetDevice();
        if (mod && mod.props && (mod.props.cableConnected === false || mod.props.cableConnected === 0)) {
          self._serialLog('[EthernetClient] Connect failed: Cable disconnected (Link OFF)\n', 'system');
          return 0;
        }

        var hostStr = typeof host === 'object' && host.toString ? host.toString() : String(host);
        var targetPort = port || 80;
        self._serialLog('[EthernetClient] Connecting to ' + hostStr + ':' + targetPort + '...\n', 'system');

        this._connected = true;
        this._remotePort = targetPort;
        this._remoteIP = (host instanceof IPAddress) ? host : new IPAddress(hostStr);
        this._inBuffer = '';
        this._inPos = 0;
        this._outBuffer = '';

        // Check if there is an active server on the shared Ethernet bus
        var bus = window._ethernetBus;
        var srvKey1 = hostStr + ':' + targetPort;
        var srvKey2 = ':' + targetPort;
        var targetEntry = (bus && bus.servers) ? (bus.servers[srvKey1] || bus.servers[srvKey2] || bus.servers[String(targetPort)]) : null;
        if (targetEntry && typeof targetEntry.onConnect === 'function') {
          self._serialLog('[EthernetClient] Connected to bus server at ' + hostStr + ':' + targetPort + '\n', 'system');
          this._serverEntry = targetEntry;
          targetEntry.onConnect(this);
          _pulseEthActivity();
          if (typeof window !== 'undefined' && window.NetworkPacketBus) {
            window.NetworkPacketBus.logPacket({
              protocol: 'ethernet',
              from: (ethState.ip ? ethState.ip.toString() : 'Node') + ':' + (this._sock ? (50000 + this._sock) : 54321),
              to: hostStr + ':' + targetPort,
              payload: 'TCP [SYN -> ESTABLISHED]',
              len: 0,
              status: 'OK',
              fromBoard: self.boardIndex || 0,
              meta: { tcp: 'CONNECT', host: hostStr, port: targetPort }
            });
          }
          return 1;
        }

        _pulseEthActivity();
        if (typeof window !== 'undefined' && window.NetworkPacketBus) {
          window.NetworkPacketBus.logPacket({
            protocol: 'ethernet',
            from: (ethState.ip ? ethState.ip.toString() : 'Node') + ':' + (this._sock ? (50000 + this._sock) : 54321),
            to: hostStr + ':' + targetPort,
            payload: 'TCP [SYN -> ESTABLISHED]',
            len: 0,
            status: 'OK',
            fromBoard: self.boardIndex || 0,
            meta: { tcp: 'CONNECT', host: hostStr, port: targetPort }
          });
        }
        return 1;
      };

      EthernetClient.prototype.connected = function() {
        if (!this._connected) return false;
        if (this._isServerClient) {
          if (this._inPos >= this._inBuffer.length) {
            return false;
          }
        }
        return true;
      };

      EthernetClient.prototype.available = function() {
        if (!this._connected && this._inPos >= this._inBuffer.length) return 0;
        return Math.max(0, this._inBuffer.length - this._inPos);
      };

      EthernetClient.prototype.read = function(buf, size) {
        if (this._inPos >= this._inBuffer.length) {
          return -1;
        }

        if (buf && (Array.isArray(buf) || (typeof buf === 'object' && 'length' in buf))) {
          var maxRead = Math.min(size || buf.length, this._inBuffer.length - this._inPos);
          for (var i = 0; i < maxRead; i++) {
            buf[i] = this._inBuffer.charCodeAt(this._inPos++);
          }
          return maxRead;
        }

        return this._inBuffer.charCodeAt(this._inPos++);
      };

      EthernetClient.prototype.peek = function() {
        if (this._inPos >= this._inBuffer.length) return -1;
        return this._inBuffer.charCodeAt(this._inPos);
      };

      EthernetClient.prototype.write = function(val, size) {
        if (!this._connected) return 0;
        _pulseEthActivity();

        var str = '';
        if (typeof val === 'number') {
          str = String.fromCharCode(val & 0xFF);
        } else if (typeof val === 'string') {
          str = val;
        } else if (val && (Array.isArray(val) || (typeof val === 'object' && 'length' in val))) {
          var count = size !== undefined ? Math.min(size, val.length) : val.length;
          for (var i = 0; i < count; i++) {
            str += String.fromCharCode(val[i] & 0xFF);
          }
        }

        if (this._peer) {
          this._peer._inBuffer += str;
          this._peer._connected = true;
          if (this._peer._ethState && this._peer._ethState.pendingClients.indexOf(this._peer) === -1) {
            this._peer._ethState.pendingClients.push(this._peer);
          }
        }

        this._outBuffer += str;
        this._checkOutgoingHttpRequest(str);
        return str.length;
      };

      EthernetClient.prototype.print = function(val) {
        var str = (val !== null && val !== undefined) ? String(val) : '';
        return this.write(str);
      };

      EthernetClient.prototype.println = function(val) {
        var str = (val !== null && val !== undefined) ? String(val) : '';
        return this.write(str + '\r\n');
      };

      EthernetClient.prototype.flush = function() {
        // In Arduino Ethernet, flush discards unread RX data or flushes TX
      };

      EthernetClient.prototype.stop = function() {
        this._connected = false;
        _pulseEthActivity();

        // If this was a client served by EthernetServer and it wrote an HTTP response:
        if (this._isServerClient && this._outBuffer && self._emitWebPage) {
          var content = this._outBuffer;
          var headBody = content.split(/\r?\n\r?\n/);
          var body = headBody.length > 1 ? headBody.slice(1).join('\n') : content;
          var isHtml = /<html|<!DOCTYPE/i.test(body) || /content-type:\s*text\/html/i.test(content);

          self._emitWebPage({
            code: 200,
            type: isHtml ? 'text/html' : 'text/plain',
            content: body || content,
            url: this._reqUrl || '/',
            method: 'GET'
          });
          self._serialLog('[EthernetServer] HTTP response delivered to Web Browser\n', 'system');
        }

        this._outBuffer = '';
      };

      EthernetClient.prototype.remoteIP = function() {
        return this._remoteIP;
      };

      EthernetClient.prototype.remotePort = function() {
        return this._remotePort;
      };

      // Internal: when outgoing client sends HTTP GET, provide a simulated or server-routed HTTP response
      EthernetClient.prototype._checkOutgoingHttpRequest = function(chunk) {
        if (this._isServerClient) return;
        if (/GET\s+|POST\s+|HEAD\s+/i.test(this._outBuffer) &&
            (/\r?\n\r?\n/.test(this._outBuffer) || this._outBuffer.length > 256)) {
          if (!this._simulatedResponseSent) {
            this._simulatedResponseSent = true;
            if (this._serverEntry && this._serverEntry.isNetworkServer && typeof this._serverEntry.handleHttp === 'function') {
              var firstLine = (this._outBuffer.split(/\r?\n/)[0] || 'GET / HTTP/1.1');
              var parts = firstLine.split(/\s+/);
              var sResp = this._serverEntry.handleHttp(parts[0] || 'GET', parts[1] || '/', '', ethState.ip ? ethState.ip.toString() : 'W5500');
              this._inBuffer =
                'HTTP/1.1 ' + (sResp.code || 200) + ' OK\r\n' +
                'Content-Type: ' + (sResp.type || 'text/html') + '\r\n' +
                'Server: ArduSim-Server\r\n' +
                'Connection: close\r\n\r\n' +
                (sResp.content || '');
              this._inPos = 0;
              _pulseEthActivity();
              return;
            }
            this._inBuffer =
              'HTTP/1.1 200 OK\r\n' +
              'Content-Type: text/plain\r\n' +
              'Server: ArduSim/2.0\r\n' +
              'Connection: close\r\n\r\n' +
              '[ArduSim W5500 Ethernet Connected]\n' +
              '    ___             __       _____ _           \n' +
              '   /   |  _________/ /_  __ / ___/(_)___ ___  \n' +
              '  / /| | / ___/ __  / / / / \\__ \\/ / __ `__ \\ \n' +
              ' / ___ |/ /  / /_/ / /_/ / ___/ / / / / / / / \n' +
              '/_/  |_/_/   \\__,_/\\__,_/ /____/_/_/ /_/ /_/  \n';
            this._inPos = 0;
            _pulseEthActivity();
          }
        }
      };

      /* ──────────────────────── EthernetServer Class ──────────────────────── */
      function EthernetServer(port) {
        if (!(this instanceof EthernetServer)) {
          return new EthernetServer(port);
        }
        this.port = port || 80;
        this._hasQueuedInitialClient = false;
      }

      EthernetServer.prototype.begin = function() {
        if (!_isHardwareAvailable() || !ethState.initialized) {
          self._serialLog('[EthernetServer] Cannot start server: Ethernet hardware not connected or not initialized\n', 'system');
          return;
        }
        ethState.server = this;
        self._serialLog('[EthernetServer] Listening on port ' + this.port + '\n', 'system');
        _pulseEthActivity();

        var bus = window._ethernetBus;
        if (!bus) {
          bus = window._ethernetBus = { devices: {}, servers: {} };
        }
        if (!bus.servers) bus.servers = {};

        var myIpStr = ethState.ip.toString();
        var serverEntry = {
          server: this,
          ip: myIpStr,
          port: this.port,
          onConnect: function(fromClient) {
            var srvClient = new EthernetClient();
            srvClient._isServerClient = true;
            srvClient._connected = true;
            srvClient._peer = fromClient;
            srvClient._ethState = ethState;
            srvClient._remoteIP = (fromClient && fromClient._remoteIP) ? fromClient._remoteIP : ethState.ip;
            srvClient._remotePort = (fromClient && fromClient._sock) ? fromClient._sock : 54321;
            fromClient._peer = srvClient;
            fromClient._serverClient = srvClient;
            ethState.pendingClients.push(srvClient);
            _pulseEthActivity();
          }
        };

        bus.servers[myIpStr + ':' + this.port] = serverEntry;
        bus.servers[':' + this.port] = serverEntry;
        bus.servers[String(this.port)] = serverEntry;

        var hasOtherBoard = !!(window.App && window.App.sim2 && window.App._board2Code && window.App._board2Code.trim().length > 20);

        // Queue an initial client request for single-board web server sketches
        if (!hasOtherBoard && !this._hasQueuedInitialClient) {
          this._hasQueuedInitialClient = true;
          setTimeout(function() {
            if (ethState.pendingClients.length > 0) return;
            var initialClient = new EthernetClient();
            initialClient._isServerClient = true;
            initialClient._reqUrl = '/';
            initialClient._inBuffer =
              'GET / HTTP/1.1\r\n' +
              'Host: ' + ethState.ip.toString() + '\r\n' +
              'User-Agent: ArduSimBrowser/1.0\r\n' +
              'Accept: text/html,*/*\r\n' +
              'Connection: close\r\n\r\n';
            initialClient._inPos = 0;
            initialClient._connected = true;
            ethState.pendingClients.push(initialClient);
            _pulseEthActivity();
          }, 300);
        }
      };

      EthernetServer.prototype.available = function() {
        if (!_isHardwareAvailable() || !ethState.initialized) {
          return null;
        }
        if (ethState.pendingClients.length > 0) {
          var client = ethState.pendingClients.shift();
          _pulseEthActivity();
          return client;
        }
        return null;
      };

      EthernetServer.prototype.accept = function() {
        return this.available();
      };

      EthernetServer.prototype.write = function(val) {
        _pulseEthActivity();
        return 1;
      };

      EthernetServer.prototype.print = function(val) {
        return this.write(val);
      };

      EthernetServer.prototype.println = function(val) {
        return this.write(val);
      };

      /* ──────────────────────── EthernetUDP Class ──────────────────────── */
      function EthernetUDP() {
        if (!(this instanceof EthernetUDP)) {
          return new EthernetUDP();
        }
        this._port = 0;
        this._listening = false;
        this._txIP = new IPAddress(0, 0, 0, 0);
        this._txPort = 0;
        this._txBuffer = [];
        this._rxPackets = [];
        this._currentRxPacket = null;
        this._rxPos = 0;
      }

      EthernetUDP.prototype.begin = function(port) {
        if (!_isHardwareAvailable()) {
          self._serialLog('[EthernetUDP] Begin failed: Ethernet hardware not connected\n', 'system');
          return 0;
        }
        this._port = Number(port) || 8888;
        this._listening = true;
        var udpBus = (typeof window !== 'undefined') ? (window._udpBus = window._udpBus || { sockets: [] }) : null;
        if (udpBus && Array.isArray(udpBus.sockets)) {
          var exists = udpBus.sockets.some(function(s) { return s.sock === this; }.bind(this));
          if (!exists) {
            udpBus.sockets.push({
              sock: this,
              sim: self,
              port: this._port,
              getIp: function() { return ethState.ip ? ethState.ip.toString() : '0.0.0.0'; },
              deliver: function(pkt) { this._rxPackets.push(pkt); }.bind(this),
            });
          }
        }
        self._serialLog('[EthernetUDP] Listening on local port ' + this._port + '\n', 'system');
        _pulseEthActivity();
        return 1;
      };

      EthernetUDP.prototype.stop = function() {
        this._listening = false;
        var udpBus = (typeof window !== 'undefined') ? window._udpBus : null;
        if (udpBus && Array.isArray(udpBus.sockets)) {
          var me = this;
          udpBus.sockets = udpBus.sockets.filter(function(s) { return s.sock !== me; });
        }
        self._serialLog('[EthernetUDP] Stopped\n', 'system');
        _pulseEthActivity();
      };

      EthernetUDP.prototype.beginPacket = function(host, port) {
        if (!this._listening) return 0;
        this._txIP = host instanceof IPAddress ? host : new IPAddress(host);
        this._txPort = port;
        this._txBuffer = [];
        return 1;
      };

      EthernetUDP.prototype.write = function(buf, size) {
        if (!this._listening) return 0;
        if (typeof buf === 'number') {
          this._txBuffer.push(buf & 0xFF);
          return 1;
        }
        if (typeof buf === 'string') {
          for (var i = 0; i < buf.length; i++) {
            this._txBuffer.push(buf.charCodeAt(i) & 0xFF);
          }
          return buf.length;
        }
        if (buf && (Array.isArray(buf) || (typeof buf === 'object' && 'length' in buf))) {
          var len = size !== undefined ? Math.min(size, buf.length) : buf.length;
          for (var j = 0; j < len; j++) {
            this._txBuffer.push(buf[j] & 0xFF);
          }
          return len;
        }
        return 0;
      };

      EthernetUDP.prototype.endPacket = function() {
        if (!this._listening) return 0;
        _pulseEthActivity();
        var payload = this._txBuffer.slice();
        var targetIp = this._txIP.toString();
        var srcIp = ethState.ip ? ethState.ip.toString() : '0.0.0.0';
        var isBroadcast = targetIp === '255.255.255.255' || targetIp.endsWith('.255') || targetIp === '0.0.0.0';
        var udpBus = (typeof window !== 'undefined') ? window._udpBus : null;
        var delivered = 0;
        if (udpBus && Array.isArray(udpBus.sockets)) {
          for (var i = 0; i < udpBus.sockets.length; i++) {
            var entry = udpBus.sockets[i];
            if (!entry || entry.sock === this) continue;
            if (Number(entry.port) !== Number(this._txPort)) continue;
            var peerIp = entry.getIp ? entry.getIp() : '';
            if (isBroadcast || !peerIp || peerIp === '0.0.0.0' || peerIp === targetIp) {
              entry.deliver({
                remoteIP: new IPAddress(srcIp),
                remotePort: this._port,
                data: payload.slice(),
              });
              delivered++;
            }
          }
        }
        if (typeof window !== 'undefined' && window.NetworkPacketBus && typeof window.NetworkPacketBus.logPacket === 'function') {
          window.NetworkPacketBus.logPacket({
            protocol: 'ethernet',
            from: srcIp + ':' + this._port,
            to: targetIp + ':' + this._txPort,
            fromBoard: self.boardIndex || 0,
            toBoard: isBroadcast ? 'all' : 0,
            len: payload.length,
            payload: payload.map(function(b) { return (b >= 32 && b <= 126) ? String.fromCharCode(b) : '.'; }).join(''),
            rawBytes: payload,
            status: 'OK',
            meta: { method: 'UDP', port: this._txPort, delivered: delivered }
          });
        }
        self._serialLog('[EthernetUDP] Sent ' + payload.length + ' bytes to ' +
                        targetIp + ':' + this._txPort + '\n', 'system');
        this._txBuffer = [];
        return 1;
      };

      EthernetUDP.prototype.parsePacket = function() {
        if (!this._listening) return 0;
        if (this._rxPackets.length > 0) {
          this._currentRxPacket = this._rxPackets.shift();
          this._rxPos = 0;
          return this._currentRxPacket.data.length;
        }
        return 0;
      };

      EthernetUDP.prototype.available = function() {
        if (!this._currentRxPacket) return 0;
        return Math.max(0, this._currentRxPacket.data.length - this._rxPos);
      };

      EthernetUDP.prototype.read = function(buf, size) {
        if (!this._currentRxPacket || this._rxPos >= this._currentRxPacket.data.length) {
          return -1;
        }
        if (buf && (Array.isArray(buf) || (typeof buf === 'object' && 'length' in buf))) {
          var count = Math.min(size || buf.length, this._currentRxPacket.data.length - this._rxPos);
          for (var i = 0; i < count; i++) {
            buf[i] = this._currentRxPacket.data[this._rxPos++];
          }
          return count;
        }
        return this._currentRxPacket.data[this._rxPos++];
      };

      EthernetUDP.prototype.peek = function() {
        if (!this._currentRxPacket || this._rxPos >= this._currentRxPacket.data.length) {
          return -1;
        }
        return this._currentRxPacket.data[this._rxPos];
      };

      EthernetUDP.prototype.flush = function() {
        this._currentRxPacket = null;
        this._rxPos = 0;
      };

      EthernetUDP.prototype.remoteIP = function() {
        return this._currentRxPacket ? this._currentRxPacket.remoteIP : new IPAddress(0, 0, 0, 0);
      };

      EthernetUDP.prototype.remotePort = function() {
        return this._currentRxPacket ? this._currentRxPacket.remotePort : 0;
      };

      /* ──────────────────────── Ethernet Singleton Object ──────────────────────── */
      var Ethernet = {
        init: function(csPin) {
          ethState.csPin = csPin !== undefined ? csPin : 10;
          self._serialLog('[Ethernet] CS Pin initialized to pin ' + ethState.csPin + '\n', 'system');
        },

        begin: function(mac, ip, dns, gateway, subnet) {
          var mod = _findEthernetDevice();
          ethState.macStr = _formatMac(mac);
          if (Array.isArray(mac)) ethState.mac = mac.slice(0, 6);

          if (_hasCanvasWires() && !mod) {
            ethState.initialized = false;
            ethState.hardwareType = 0; // EthernetNoHardware
            ethState.ip = new IPAddress(0, 0, 0, 0);
            self._serialLog('[Ethernet] Begin failed: W5500 module not found or not properly wired (check VCC, GND, CS, SCK, MOSI, MISO)\n', 'system');
            return 0;
          }

          ethState.hardwareType = 3; // EthernetW5500

          // Check physical cable link status
          if (mod && mod.props && (mod.props.cableConnected === false || mod.props.cableConnected === 0)) {
            ethState.initialized = false;
            self._serialLog('[Ethernet] Begin failed: Ethernet cable not plugged in (Link OFF)!\n', 'system');
            return 0;
          }

          if (ip !== undefined) {
            // Static IP Configuration
            ethState.ip = ip instanceof IPAddress ? ip : new IPAddress(ip);
            ethState.dns = dns ? (dns instanceof IPAddress ? dns : new IPAddress(dns)) : new IPAddress(ethState.ip[0], ethState.ip[1], ethState.ip[2], 1);
            ethState.gateway = gateway ? (gateway instanceof IPAddress ? gateway : new IPAddress(gateway)) : new IPAddress(ethState.ip[0], ethState.ip[1], ethState.ip[2], 1);
            ethState.subnet = subnet ? (subnet instanceof IPAddress ? subnet : new IPAddress(subnet)) : new IPAddress(255, 255, 255, 0);
          } else {
            // DHCP Configuration: check NetworkTopology Router first if present and no explicit custom static IP on module
            var dhcpLease = null;
            if (typeof window !== 'undefined' && window.NetworkTopology && typeof window.NetworkTopology.requestDhcpLease === 'function') {
              var hasCustomIp = mod && mod.props && mod.props.ipAddress && mod.props.ipAddress !== '192.168.1.177';
              if (!hasCustomIp) {
                var leaseTarget = mod || { id: 'w5500_virtual_' + (self.boardIndex || 0), type: 'w5500_module', props: { mac: ethState.macStr, label: 'W5500' } };
                var resLease = window.NetworkTopology.requestDhcpLease(leaseTarget);
                if (resLease && resLease.ok) dhcpLease = resLease;
              }
            }
            if (dhcpLease) {
              ethState.ip = new IPAddress(dhcpLease.ip);
              ethState.gateway = new IPAddress(dhcpLease.gateway);
              ethState.subnet = new IPAddress(dhcpLease.subnet);
              ethState.dns = new IPAddress(dhcpLease.dns);
            } else if (mod && mod.props && mod.props.ipAddress) {
              ethState.ip = new IPAddress(mod.props.ipAddress);
              ethState.gateway = new IPAddress(mod.props.gateway || '192.168.1.1');
              ethState.subnet = new IPAddress(mod.props.subnet || '255.255.255.0');
              ethState.dns = new IPAddress(mod.props.dns || '192.168.1.1');
            } else {
              ethState.ip = new IPAddress(192, 168, 1, 177);
              ethState.gateway = new IPAddress(192, 168, 1, 1);
              ethState.subnet = new IPAddress(255, 255, 255, 0);
              ethState.dns = new IPAddress(192, 168, 1, 1);
            }
          }

          ethState.pendingClients = [];
          ethState.initialized = true;
          _pulseEthActivity();

          if (mod && mod.props) {
            mod.props.ipAddress = ethState.ip.toString();
            mod.props.gateway = ethState.gateway.toString();
            mod.props.subnet = ethState.subnet.toString();
            mod.props.mac = ethState.macStr;
          }

          var devName = (mod && mod.type === 'teensy41') ? 'Teensy 4.1 Native 10/100 Ethernet' :
                        (mod && mod.type === 'stm32f746_disco') ? 'STM32F746G-DISCO 10/100 Ethernet (LAN8742A)' : 'W5500';
          self._serialLog('[Ethernet] Initialized (' + devName + ')\n', 'system');
          self._serialLog('  IP:      ' + ethState.ip.toString() + '\n', 'system');
          self._serialLog('  Subnet:  ' + ethState.subnet.toString() + '\n', 'system');
          self._serialLog('  Gateway: ' + ethState.gateway.toString() + '\n', 'system');
          self._serialLog('  MAC:     ' + ethState.macStr + '\n', 'system');

          return 1;
        },

        localIP: function() {
          return ethState.ip;
        },

        subnetMask: function() {
          return ethState.subnet;
        },

        gatewayIP: function() {
          return ethState.gateway;
        },

        dnsServerIP: function() {
          return ethState.dns;
        },

        MACAddress: function(macOut) {
          if (macOut && (Array.isArray(macOut) || typeof macOut === 'object')) {
            for (var i = 0; i < 6; i++) {
              macOut[i] = ethState.mac[i] || 0;
            }
          }
          return ethState.macStr;
        },

        localMAC: function() {
          return ethState.macStr;
        },

        macAddress: function() {
          return ethState.macStr;
        },

        hardwareStatus: function() {
          var mod = _findEthernetDevice();
          if (mod) return 3; // EthernetW5500 / Hardware Present
          if (_hasCanvasWires()) return 0; // EthernetNoHardware
          return ethState.initialized ? 3 : 0; // EthernetNoHardware
        },

        linkStatus: function() {
          var mod = _findEthernetDevice();
          if (_hasCanvasWires() && !mod) {
            return 0; // Unknown (no hardware connected)
          }
          if (mod && mod.props && (mod.props.cableConnected === false || mod.props.cableConnected === 0)) {
            return 2; // LinkOFF
          }
          return 1; // LinkON
        },

        maintain: function() {
          // DHCP Lease maintenance — returns 0 (DHCP_CHECK_NONE)
          return 0;
        },

        setLocalIP: function(ip) {
          ethState.ip = ip instanceof IPAddress ? ip : new IPAddress(ip);
        },

        setSubnetMask: function(mask) {
          ethState.subnet = mask instanceof IPAddress ? mask : new IPAddress(mask);
        },

        setGatewayIP: function(gw) {
          ethState.gateway = gw instanceof IPAddress ? gw : new IPAddress(gw);
        },

        setDnsServerIP: function(dns) {
          ethState.dns = dns instanceof IPAddress ? dns : new IPAddress(dns);
        },

        setMACAddress: function(mac) {
          ethState.macStr = _formatMac(mac);
          if (Array.isArray(mac)) ethState.mac = mac.slice(0, 6);
        }
      };

      /* ──────────────────────── Return Runtime Plugin Methods & Classes ──────────────────────── */
      return {
        // Classes exported to global sandbox
        IPAddress: IPAddress,
        Ethernet: Ethernet,
        EthernetServer: EthernetServer,
        EthernetClient: EthernetClient,
        EthernetUDP: EthernetUDP,

        // Transpiled helper functions
        ethInit: function(cs) { return Ethernet.init(cs); },
        ethBegin: function(mac, ip, dns, gw, sub) { return Ethernet.begin(mac, ip, dns, gw, sub); },
        ethLocalIP: function() { return Ethernet.localIP(); },
        ethSubnetMask: function() { return Ethernet.subnetMask(); },
        ethGatewayIP: function() { return Ethernet.gatewayIP(); },
        ethDnsServerIP: function() { return Ethernet.dnsServerIP(); },
        ethMACAddress: function(mac) { return Ethernet.MACAddress(mac); },
        ethLocalMAC: function() { return Ethernet.localMAC(); },
        ethMacAddress: function() { return Ethernet.macAddress(); },
        ethHardwareStatus: function() { return Ethernet.hardwareStatus(); },
        ethLinkStatus: function() { return Ethernet.linkStatus(); },
        ethMaintain: function() { return Ethernet.maintain(); },
        ethSetLocalIP: function(ip) { return Ethernet.setLocalIP(ip); },
        ethSetSubnetMask: function(mask) { return Ethernet.setSubnetMask(mask); },
        ethSetGatewayIP: function(gw) { return Ethernet.setGatewayIP(gw); },
        ethSetDnsServerIP: function(dns) { return Ethernet.setDnsServerIP(dns); },
        ethSetMACAddress: function(mac) { return Ethernet.setMACAddress(mac); }
      };
    }
  };
})();
