'use strict';

/**
 * js/libraries/websockets.js — WebSockets Library Plugin for ArduSim (ESP8266 & ESP32)
 *
 * Implements the standard Markus Sattler WebSockets library API:
 *   - WebSocketsServer: begin, onEvent, sendTXT, broadcastTXT, loop, disconnect, isConnected
 *   - WebSocketsClient: begin, onEvent, sendTXT, loop, isConnected
 *   - Full event dispatch: WStype_CONNECTED, WStype_DISCONNECTED, WStype_TEXT, WStype_BIN
 *   - Shared WebSocket bus (window._wsBus) for multi-board and in-page browser communications
 *   - Live packet capture logged to ArduSim Protocol Sniffer (window.NetworkPacketBus)
 */

window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['WebSockets'] = {
  priority: 52,
  classes: ['WebSocketsServer', 'WebSocketsClient'],
  includes: ['<WebSocketsServer.h>', '<WebSocketsClient.h>', '<WebSockets.h>'],

  constructor: function(port) {
    return { __websocketServer: true, port: Number(port) || 81 };
  },

  transpile: [
    // Strip WebSockets-specific parameter types & pointer casts
    [/\bWStype_t\s+/g, ''],
    [/\(\s*(?:const\s+)?(?:char|uint8_t|byte)\s*\*\s*\)\s*/g, ''],

    // WebSocketsServer server = WebSocketsServer(81); / WebSocketsServer server(81); / WebSocketsServer server;
    [/\bWebSocketsServer\s+(\w+)\s*=\s*WebSocketsServer\s*\(\s*(\d+)\s*\)\s*;/g, 'var $1 = _a.wsServerNew($2);'],
    [/\bWebSocketsServer\s+(\w+)\s*\(\s*(\d+)\s*\)\s*;/g, 'var $1 = _a.wsServerNew($2);'],
    [/\bWebSocketsServer\s+(\w+)\s*;/g, 'var $1 = _a.wsServerNew(81);'],

    // WebSocketsClient client = WebSocketsClient(); / WebSocketsClient client;
    [/\bWebSocketsClient\s+(\w+)\s*=\s*WebSocketsClient\s*\(\s*\)\s*;/g, 'var $1 = _a.wsClientNew();'],
    [/\bWebSocketsClient\s+(\w+)\s*;/g, 'var $1 = _a.wsClientNew();'],

    // server.begin() or client.begin(host, port, url) -> _a.wsBegin(...)
    [/\b(\w+)\.begin\s*\(\s*\)/g, '_a.wsBegin($1)'],
    [/\b(\w+)\.begin\s*\(([^)]+)\)/g, '_a.wsBegin($1, $2)'],

    // server.onEvent(callback) -> _a.wsOnEvent(server, callback)
    [/\b(\w+)\.onEvent\s*\(\s*(\w+)\s*\)/g, '_a.wsOnEvent($1, $2)'],

    // server.sendTXT(num, text) or client.sendTXT(text) -> _a.wsSendTXT(...)
    [/\b(\w+)\.sendTXT\s*\(/g, '_a.wsSendTXT($1, '],

    // server.broadcastTXT(text) -> _a.wsBroadcastTXT(server, text)
    [/\b(\w+)\.broadcastTXT\s*\(/g, '_a.wsBroadcastTXT($1, '],

    // server.loop() -> _a.wsLoop(server)
    [/\b(\w+)\.loop\s*\(\s*\)/g, '_a.wsLoop($1)'],

    // server.disconnect(num) -> _a.wsDisconnect(server, num)
    [/\b(\w+)\.disconnect\s*\(/g, '_a.wsDisconnect($1, '],

    // server.isConnected(num) -> _a.wsIsConnected(server, num)
    [/\b(\w+)\.isConnected\s*\(/g, '_a.wsIsConnected($1, '],
  ],

  constants: {
    WStype_ERROR: 0,
    WStype_DISCONNECTED: 1,
    WStype_CONNECTED: 2,
    WStype_TEXT: 3,
    WStype_BIN: 4,
    WStype_FRAGMENT_TEXT_START: 5,
    WStype_FRAGMENT_BIN_START: 6,
    WStype_FRAGMENT: 7,
    WStype_FRAGMENT_FIN: 8,
    WStype_PING: 9,
    WStype_PONG: 10,
  },

  runtime: function(self) {
    if (typeof window !== 'undefined') {
      window._wsBus = window._wsBus || {
        servers: {},
        clients: new Map(),
        browserSockets: new Set(),
      };
      if (!window._wsBus.browserSockets) window._wsBus.browserSockets = new Set();
    }

    const bus = (typeof window !== 'undefined'
      ? window._wsBus
      : { servers: {}, clients: new Map(), browserSockets: new Set() });
    const boardIdx = self.boardIndex || 0;

    function _invokeCb(cb, args) {
      if (typeof cb !== 'function') return;
      try {
        const res = cb.apply(null, args);
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch (e) {}
    }

    function _deliverToServer(server, num, type, payloadStr) {
      if (!server || !server.onEventCb) return;
      _invokeCb(server.onEventCb, [num, type, payloadStr, payloadStr.length]);
    }

    function _deliverToClients(server, targetNum, payloadStr) {
      const port = (server && server.port) || 81;
      // Deliver to virtual browser WebSockets connected to this port
      if (bus.browserSockets) {
        bus.browserSockets.forEach((sock) => {
          if (sock && sock.port === port && sock.readyState === 1) {
            if (targetNum === null || sock.clientNum === targetNum) {
              try { sock._receive(payloadStr); } catch (e) {}
            }
          }
        });
      }
      // Deliver to simulated WebSocketsClient instances connected to this server
      if (server && Array.isArray(server.clients)) {
        server.clients.forEach((c) => {
          if (c && c.active && c._clientInst && c._clientInst.onEventCb) {
            if (targetNum === null || c.id === targetNum) {
              _invokeCb(c._clientInst.onEventCb, [3 /* WStype_TEXT */, payloadStr, payloadStr.length]);
            }
          }
        });
      }
    }

    function _connectClientToServer(clientInst) {
      const server = bus.servers[clientInst.port];
      if (!server) return false;
      if (!Array.isArray(server.clients)) server.clients = [];
      let slot = server.clients.find((c) => c._clientInst === clientInst);
      if (!slot) {
        const nextId = server.clients.length ? Math.max(...server.clients.map((c) => c.id)) + 1 : 0;
        slot = { id: nextId, active: true, ip: '192.168.4.101', _clientInst: clientInst };
        server.clients.push(slot);
      } else {
        slot.active = true;
      }
      clientInst.connected = true;
      clientInst._server = server;
      clientInst._clientNum = slot.id;
      bus.clients.set(clientInst, server);
      _invokeCb(clientInst.onEventCb, [2 /* WStype_CONNECTED */, 'Connected', 9]);
      _deliverToServer(server, slot.id, 2 /* WStype_CONNECTED */, `Connected: Board_${boardIdx}`);
      return true;
    }

    const wsBegin = function(inst, host, port, url) {
      if (!inst) return;
      if (inst.__wsServer) {
        inst._sim = self;
        inst.browserClients = inst.browserClients || new Set();
        bus.servers[inst.port] = inst;
        self._serialLog(`[WebSocket] Server listening on port ${inst.port}\n`, 'system');

        // Trigger simulated initial connection if no real browser/board client connected within 500ms
        setTimeout(() => {
          const hasRealClient = (inst.browserClients && inst.browserClients.size > 0) ||
            (Array.isArray(inst.clients) && inst.clients.some((c) => c._clientInst));
          if (!hasRealClient && bus.servers[inst.port] === inst && inst.onEventCb) {
            _deliverToServer(inst, 0, 2 /* WStype_CONNECTED */, 'Connected: Browser Client');
          }
        }, 500);
      } else if (inst.__wsClient) {
        inst._sim = self;
        inst.host = host != null ? String(host) : '192.168.4.1';
        inst.port = Number(port) || 81;
        inst.url = url != null ? String(url) : '/';
        if (!_connectClientToServer(inst)) {
          inst.connected = true;
          self._serialLog(`[WebSocket] Client connecting to ${inst.host}:${inst.port}${inst.url}\n`, 'system');
          setTimeout(() => {
            if (!_connectClientToServer(inst) && inst.onEventCb) {
              _invokeCb(inst.onEventCb, [2 /* WStype_CONNECTED */, 'Connected', 9]);
            }
          }, 250);
        } else {
          self._serialLog(`[WebSocket] Client connected to ${inst.host}:${inst.port}${inst.url}\n`, 'system');
        }
      }
    };

    self._wsBegin = wsBegin;
    self._hasActiveWebSocketClient = function() {
      if (!bus.browserSockets) return false;
      for (const sock of bus.browserSockets) {
        if (sock && sock.readyState === 1 && bus.servers[sock.port] && bus.servers[sock.port]._sim === self) {
          return true;
        }
      }
      return false;
    };

    return {
      wsServerNew: function(port) {
        const p = Number(port) || 81;
        return {
          __wsServer: true,
          _sim: self,
          port: p,
          onEventCb: null,
          browserClients: new Set(),
          clients: [
            { id: 0, active: true, ip: '192.168.4.100' } // Virtual in-page browser client
          ],
        };
      },

      wsClientNew: function() {
        return {
          __wsClient: true,
          _sim: self,
          onEventCb: null,
          connected: false,
          port: 81,
          host: '192.168.4.1',
          url: '/',
        };
      },

      wsBegin: wsBegin,

      wsOnEvent: function(inst, cb) {
        if (inst) inst.onEventCb = cb;
      },

      wsSendTXT: function(inst, arg1, arg2) {
        const isClientCall = (inst && inst.__wsClient) || arg2 === undefined;
        const num = isClientCall ? 0 : (Number(arg1) || 0);
        const payloadStr = String((isClientCall ? arg1 : arg2) ?? '');

        if (inst && inst.__wsClient) {
          self._serialLog(`[WebSocket Client TX] ${payloadStr}\n`, 'system');
          const server = inst._server || bus.servers[inst.port];
          if (typeof window !== 'undefined' && window.NetworkPacketBus) {
            window.NetworkPacketBus.logPacket({
              protocol: 'ws',
              from: `ESP32_${boardIdx}`,
              to: `Server (:${inst.port || 81})`,
              fromBoard: boardIdx,
              toBoard: server && server._sim ? (server._sim.boardIndex || 0) : 0,
              payload: payloadStr,
              len: payloadStr.length,
              status: 'OK',
              meta: { port: inst.port || 81, clientNum: inst._clientNum || 0, type: 'TEXT' }
            });
          }
          if (server) {
            _deliverToServer(server, inst._clientNum || 0, 3 /* WStype_TEXT */, payloadStr);
          }
          return true;
        }

        self._serialLog(`[WebSocket TX -> #${num}] ${payloadStr}\n`, 'system');
        if (typeof window !== 'undefined' && window.NetworkPacketBus) {
          window.NetworkPacketBus.logPacket({
            protocol: 'ws',
            from: `ESP32_${boardIdx} (:${inst?.port || 81})`,
            to: `Client_${num}`,
            fromBoard: boardIdx,
            toBoard: 'browser',
            payload: payloadStr,
            len: payloadStr.length,
            status: 'OK',
            meta: { port: inst?.port || 81, clientNum: num, type: 'TEXT' }
          });
        }
        _deliverToClients(inst, num, payloadStr);
        return true;
      },

      wsBroadcastTXT: function(inst, text) {
        const payloadStr = String(text != null ? text : '');
        self._serialLog(`[WebSocket BCAST] ${payloadStr}\n`, 'system');

        if (typeof window !== 'undefined' && window.NetworkPacketBus) {
          window.NetworkPacketBus.logPacket({
            protocol: 'ws',
            from: `ESP32_${boardIdx} (:${inst?.port || 81})`,
            to: 'All WebSocket Clients',
            fromBoard: boardIdx,
            toBoard: 'all',
            payload: payloadStr,
            len: payloadStr.length,
            status: 'OK',
            meta: { port: inst?.port || 81, broadcast: true, type: 'TEXT' }
          });
        }
        _deliverToClients(inst, null, payloadStr);
        return true;
      },

      wsLoop: function(inst) {
        if (inst && inst.__wsClient && !inst._server && bus.servers[inst.port]) {
          _connectClientToServer(inst);
        }
        return true;
      },

      wsDisconnect: function(inst, num) {
        const clientId = Number(num) || 0;
        self._serialLog(`[WebSocket] Client #${clientId} disconnected\n`, 'system');
        if (inst && inst.__wsServer && bus.browserSockets) {
          bus.browserSockets.forEach((sock) => {
            if (sock && sock.port === inst.port && sock.clientNum === clientId) {
              sock.close();
            }
          });
        }
        if (inst && inst.onEventCb) {
          _invokeCb(inst.onEventCb, [clientId, 1 /* WStype_DISCONNECTED */, '', 0]);
        }
      },

      wsIsConnected: function(inst, num) {
        if (inst && inst.__wsClient) return inst.connected ? 1 : 0;
        return inst && inst.clients && inst.clients[num] && inst.clients[num].active ? 1 : 0;
      },
    };
  },
};
