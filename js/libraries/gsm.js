// js/libraries/gsm.js — GSM / 4G LTE / 5G NR Library & AT Command Engine
//
// Simulates cellular GSM/LTE/5G modules (SIM800/SIM900 2G, Quectel EC25/BG96 4G LTE,
// u-blox SARA-R5 5G NR) using standard 3GPP AT commands over UART.
// Cross-board SMS, Voice, USSD, TCP, HTTP, and MQTT delivery via shared bus
// (window._gsmBus), integrated with ArduSim Network Packet Sniffer.
//
// Supports:
//   - Official Arduino GSM.h classes: GSM, GSM_SMS, GSMVoiceCall, GSMClient, GPRS, GSMScanner
//   - Unified GSM gsm wrapper API (gsm.begin, gsm.sendSMS, gsm.readSMS, gsm.makeCall, etc.)
//   - 40+ standard 3GPP AT commands over Serial & SoftwareSerial streams
//   - Multi-line AT command prompt ("> ") and Ctrl+Z (0x1A) SMS termination
//   - Unsolicited result codes (+CMTI: "SM",<idx>, RING, +CLIP: ..., +HTTPACTION: ...)
//   - SIM card presence, PIN lock/unlock (+CPIN), battery (+CBC), and RTC clock (+CCLK)
//   - Protocol Sniffer logging (window.NetworkPacketBus.logPacket)
//

(function(global) {
  'use strict';

  global.ArduinoLibs = global.ArduinoLibs || {};

  // ──────────────────────── GLOBAL GSM BUS ────────────────────────
  function ensureGsmBus() {
    if (!global._gsmBus) {
      global._gsmBus = {
        nodes: {},

        registerNode(node) {
          if (!node || !node.id) return;
          this.nodes[node.id] = node;
        },

        unregisterNode(id) {
          delete this.nodes[id];
        },

        deliverSMS(senderId, to, text, senderNumber, options) {
          options = options || {};
          var normTo = String(to || '').replace(/[\s\-()]/g, '');
          var delivered = false;
          var seenTargets = [];
          var uniqueNodes = [];
          Object.values(this.nodes).forEach(function(n) {
            if (!n || seenTargets.indexOf(n) >= 0) return;
            seenTargets.push(n);
            uniqueNodes.push(n);
          });

          uniqueNodes.forEach(function(target) {
            if (target.id === senderId || (target.inst && target.inst.id === senderId) || !target.active) return;
            var targetNum = String(target.simNumber || (target.inst && target.inst.props && target.inst.props.simNumber) || '').replace(/[\s\-()]/g, '');
            var match = !normTo || normTo === targetNum || String(target.id) === normTo || (target.simulator && String(target.simulator.boardIndex) === normTo);
            if (!match && uniqueNodes.length > 2 && normTo) return;

            delivered = true;
            target.rxCount = (target.rxCount || 0) + 1;
            target.lastRxTime = Date.now();
            target.smsInbox = target.smsInbox || [];

            var smsEntry = {
              id: target.smsInbox.length + 1,
              from: senderNumber || String(senderId),
              to: normTo || targetNum,
              text: String(text),
              time: Date.now(),
              read: false,
            };
            target.smsInbox.push(smsEntry);
            target.lastRxMeta = {
              type: 'sms',
              from: smsEntry.from,
              to: smsEntry.to,
              text: smsEntry.text,
              time: Date.now(),
            };

            // Canvas component state update
            if (target.inst && target.inst._state) {
              target.inst._state.rxCount = target.rxCount;
              target.inst._state.lastRxTime = target.lastRxTime;
              target.inst._state.lastRxMeta = target.lastRxMeta;
              target.inst._state.netLed = true;
            }

            // URC: +CMTI: "SM",<index>
            var urc = '\r\n+CMTI: "SM",' + smsEntry.id + '\r\n';
            if (target.simulator && typeof target.simulator.sendSerialInput === 'function') {
              target.simulator.sendSerialInput(urc);
            }
            if (target.onIncomingURC) {
              target.onIncomingURC(urc);
            }

            // Notify GSM Phone modal(s) if open for this instance
            if (global.GSMPhoneModal) {
              if (typeof global.GSMPhoneModal.dispatchIncomingSMS === 'function') {
                global.GSMPhoneModal.dispatchIncomingSMS(target.inst, smsEntry);
                if (options.notifiedInstIds && target.inst && target.inst.id) {
                  options.notifiedInstIds.add(target.inst.id);
                }
              } else if (target.inst && global.GSMPhoneModal.targetInst === target.inst) {
                global.GSMPhoneModal.onIncomingSMS?.(smsEntry);
                if (options.notifiedInstIds && target.inst.id) {
                  options.notifiedInstIds.add(target.inst.id);
                }
              }
            }
          });

          // Log to Network / Protocol Sniffer
          if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
            global.NetworkPacketBus.logPacket({
              protocol: 'gsm',
              from: senderNumber || ('Node_' + senderId),
              to: normTo || 'Cellular Broadcast',
              payload: 'SMS: "' + String(text) + '"',
              len: String(text).length,
              status: delivered ? 'OK' : 'DELIVERED',
              meta: {
                type: 'sms',
                senderId: senderId,
                recipient: normTo,
                text: String(text),
              },
            });
          }

          return delivered;
        },

        deliverVoice(senderId, to, action, callerNumber) {
          var normTo = String(to || '').replace(/[\s\-()]/g, '');
          var nodes = Object.values(this.nodes);

          nodes.forEach(function(target) {
            if (target.id === senderId || !target.active) return;
            var targetNum = String(target.simNumber || (target.inst && target.inst.props && target.inst.props.simNumber) || '').replace(/[\s\-()]/g, '');
            var match = !normTo || normTo === targetNum || String(target.id) === normTo;
            if (!match && nodes.length > 2 && normTo) return;

            target.rxCount = (target.rxCount || 0) + 1;
            target.lastRxTime = Date.now();
            target.lastRxMeta = { type: 'voice', from: callerNumber || senderId, to: to, action: action, time: Date.now() };

            if (action === 'call') {
              target.callState = 'ringing';
              target.callingNumber = callerNumber || String(senderId);
              var ringUrc = '\r\nRING\r\n\r\n+CLIP: "' + target.callingNumber + '",145,"",0,"",0\r\n';
              if (target.simulator && typeof target.simulator.sendSerialInput === 'function') {
                target.simulator.sendSerialInput(ringUrc);
              }
              if (target.onIncomingURC) target.onIncomingURC(ringUrc);
            } else if (action === 'hangup') {
              target.callState = 'idle';
              var hangUrc = '\r\nNO CARRIER\r\n';
              if (target.simulator && typeof target.simulator.sendSerialInput === 'function') {
                target.simulator.sendSerialInput(hangUrc);
              }
              if (target.onIncomingURC) target.onIncomingURC(hangUrc);
            } else if (action === 'answer') {
              target.callState = 'active';
            }

            if (target.inst && target.inst._state) {
              target.inst._state.rxCount = target.rxCount;
              target.inst._state.lastRxTime = target.lastRxTime;
              target.inst._state.lastRxMeta = target.lastRxMeta;
              target.inst._state.netLed = true;
            }

            if (global.GSMPhoneModal) {
              if (typeof global.GSMPhoneModal.dispatchVoiceEvent === 'function') {
                global.GSMPhoneModal.dispatchVoiceEvent(target.inst, action, callerNumber || senderId);
              } else if (target.inst && global.GSMPhoneModal.targetInst === target.inst) {
                global.GSMPhoneModal.onVoiceEvent?.(action, callerNumber || senderId);
              }
            }
          });

          if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
            global.NetworkPacketBus.logPacket({
              protocol: 'gsm',
              from: callerNumber || ('Node_' + senderId),
              to: normTo || 'Cellular Core',
              payload: 'Voice ' + String(action).toUpperCase() + (normTo ? (' -> ' + normTo) : ''),
              len: 8,
              status: 'OK',
              meta: { type: 'voice', action: action, caller: callerNumber || senderId, to: normTo },
            });
          }
        },

        deliverUSSD(senderId, code, result) {
          var responseText = result;
          if (!responseText || responseText === 'OK') {
            if (code === '*100#') {
              responseText = 'Your main balance is $24.50. Valid until 31-Dec-2026. Dial *101# for 4G/5G data.';
            } else if (code === '*101#') {
              responseText = 'Data Balance: 4.8 GB of 10 GB 4G/5G LTE high-speed data remaining. Renews in 14 days.';
            } else if (code === '*102#') {
              responseText = 'SIM Services: Active. Phone: +1234567890. Plan: Unlimited IoT SIM.';
            } else {
              responseText = 'USSD ' + code + ': Request processed successfully by network.';
            }
          }

          var sender = this.nodes[senderId];
          if (sender) {
            sender.ussdResult = responseText;
            if (sender.inst && sender.inst._state) {
              sender.inst._state.lastRxMeta = { type: 'ussd', from: 'Network', code: code, result: responseText, time: Date.now() };
            }
          }

          if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
            global.NetworkPacketBus.logPacket({
              protocol: 'gsm',
              from: 'Node_' + senderId,
              to: 'Cellular HLR/VLR (*USSD)',
              payload: 'USSD ' + code + ' -> "' + responseText + '"',
              len: responseText.length,
              status: 'OK',
              meta: { type: 'ussd', code: code, response: responseText },
            });
          }

          return responseText;
        },

        deliverHTTP(senderId, url, method, status, body) {
          method = method || 'GET';
          status = status || 200;
          var respBody = body;
          if (!respBody || respBody === 'OK' || respBody === 'HTTP response body') {
            if (String(url).indexOf('api/data') >= 0 || String(url).indexOf('json') >= 0) {
              respBody = JSON.stringify({ status: 'ok', serverTime: new Date().toISOString(), simTime: Date.now(), received: true });
            } else {
              respBody = 'HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 12\r\n\r\nHello World!';
            }
          }

          var sender = this.nodes[senderId];
          if (sender) {
            sender.httpResponse = { url: url, method: method, status: status, body: respBody, time: Date.now() };
            if (sender.inst && sender.inst._state) {
              sender.inst._state.lastRxMeta = { type: 'http', from: url, method: method, status: status, body: respBody, time: Date.now() };
            }
          }

          if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
            global.NetworkPacketBus.logPacket({
              protocol: 'gsm',
              from: 'GSM_' + senderId,
              to: String(url),
              payload: 'HTTP ' + method + ' ' + url + ' [' + status + ']',
              len: respBody.length,
              status: status === 200 ? 'OK' : 'ERR',
              meta: { type: 'http', method: method, url: url, status: status, body: respBody },
            });
          }

          return respBody;
        },

        deliverMQTT(senderId, topic, payload, qos) {
          qos = qos || 0;
          var count = 0;
          Object.values(this.nodes).forEach(function(target) {
            if (!target.active) return;
            var subs = target.mqttSubscriptions || [];
            var matches = subs.some(function(s) {
              return s === topic || s === '#' || (s.endsWith('/#') && topic.startsWith(s.slice(0, -2)));
            });
            if (!matches) return;

            count++;
            target.mqttInbox = target.mqttInbox || [];
            var msg = { from: senderId, topic: topic, payload: String(payload), qos: qos, time: Date.now(), read: false };
            target.mqttInbox.push(msg);
            target.rxCount = (target.rxCount || 0) + 1;
            target.lastRxTime = Date.now();
            target.lastRxMeta = { type: 'mqtt', from: senderId, topic: topic, payload: String(payload), qos: qos, time: Date.now() };

            if (target.inst && target.inst._state) {
              target.inst._state.rxCount = target.rxCount;
              target.inst._state.lastRxTime = target.lastRxTime;
              target.inst._state.lastRxMeta = target.lastRxMeta;
              target.inst._state.netLed = true;
            }
          });

          if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
            global.NetworkPacketBus.logPacket({
              protocol: 'gsm',
              from: 'GSM_' + senderId,
              to: 'MQTT Broker (' + topic + ')',
              payload: 'MQTT Pub [' + topic + ']: ' + payload,
              len: String(payload).length,
              status: 'OK',
              meta: { type: 'mqtt', topic: topic, payload: payload, qos: qos },
            });
          }
        },

        deliverTCP(senderId, host, port, data) {
          if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
            global.NetworkPacketBus.logPacket({
              protocol: 'gsm',
              from: 'GSM_' + senderId,
              to: host + ':' + port,
              payload: 'TCP Data: ' + String(data),
              len: String(data).length,
              status: 'OK',
              meta: { type: 'tcp', host: host, port: port },
            });
          }
        },
      };
    }
    return global._gsmBus;
  }

  ensureGsmBus();

  // ──────────────────────── ARDUINO LIBS PLUGIN ────────────────────────
  global.ArduinoLibs['GSM'] = {
    priority: 40,
    classes: ['GSM', 'GSM_SMS', 'GSMVoiceCall', 'GSMClient', 'GPRS', 'GSMScanner'],
    includes: ['<GSM.h>'],

    transpile: [
      // Standard Arduino GSM.h class instantiations:
      [/\bGSM\s+gsmAccess\s*;/g, 'var gsmAccess = _a.gsmAccessNew();'],
      [/\bGSM\s+(\w+)\s*;/g, 'var $1 = _a.gsmNew();'],
      [/\bGSM_SMS\s+(\w+)\s*;/g, 'var $1 = _a.gsmSmsNew();'],
      [/\bGSMVoiceCall\s+(\w+)\s*;/g, 'var $1 = _a.gsmVoiceCallNew();'],
      [/\bGSMClient\s+(\w+)\s*;/g, 'var $1 = _a.gsmClientNew();'],
      [/\bGPRS\s+(\w+)\s*;/g, 'var $1 = _a.gsmGprsNew();'],
      [/\bGSMScanner\s+(\w+)\s*;/g, 'var $1 = _a.gsmScannerNew();'],

      // Object method transpilation
      [/\b(\w+)\.begin\s*\(\s*([^)]*)\s*\)/g, function(match, obj, args) {
        if (obj === 'gsm' || obj === 'gsmAccess') return '_a.gsmBegin(' + (args || '') + ')';
        if (obj === 'scanner') return '_a.gsmScannerBegin()';
        return match;
      }],

      [/\bgsm\.setBand\s*\(\s*(\d+)\s*\)/g, '_a.gsmSetBand($1)'],
      [/\bgsm\.sendSMS\s*\(\s*([^,]+)\s*,\s*([^)]+)\)/g, '_a.gsmSendSMS($1, $2)'],
      [/\bgsm\.readSMS\s*\(\s*\)/g, '_a.gsmReadSMS()'],
      [/\bgsm\.makeCall\s*\(\s*([^)]+)\)/g, '_a.gsmMakeCall($1)'],
      [/\bgsm\.answerCall\s*\(\s*\)/g, '_a.gsmAnswerCall()'],
      [/\bgsm\.hangup\s*\(\s*\)/g, '_a.gsmHangup()'],
      [/\bgsm\.sendUSSD\s*\(\s*([^)]+)\)/g, '_a.gsmSendUSSD($1)'],
      [/\bgsm\.httpGet\s*\(\s*([^)]+)\)/g, '_a.gsmHttpGet($1)'],
      [/\bgsm\.httpPost\s*\(\s*([^,]+)\s*,\s*([^)]+)\)/g, '_a.gsmHttpPost($1, $2)'],
      [/\bgsm\.httpRead\s*\(\s*\)/g, '_a.gsmHttpRead()'],
      [/\bgsm\.tcpConnect\s*\(\s*([^,]+)\s*,\s*([^)]+)\)/g, '_a.gsmTcpConnect($1, $2)'],
      [/\bgsm\.tcpSend\s*\(\s*([^)]+)\)/g, '_a.gsmTcpSend($1)'],
      [/\bgsm\.tcpClose\s*\(\s*\)/g, '_a.gsmTcpClose()'],
      [/\bgsm\.signalQuality\s*\(\s*\)/g, '_a.gsmSignalQuality()'],
      [/\bgsm\.getIMEI\s*\(\s*\)/g, '_a.gsmGetIMEI()'],
      [/\bgsm\.mqttConnect\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\)/g, '_a.gsmMqttConnect($1, $2, $3)'],
      [/\bgsm\.mqttPublish\s*\(\s*([^,]+)\s*,\s*([^)]+)\)/g, '_a.gsmMqttPublish($1, $2)'],
      [/\bgsm\.mqttSubscribe\s*\(\s*([^)]+)\)/g, '_a.gsmMqttSubscribe($1)'],
      [/\bgsm\.mqttLoop\s*\(\s*\)/g, '_a.gsmMqttLoop()'],
      [/\bgsm\.mqttConnected\s*\(\s*\)/g, '_a.gsmMqttConnected()'],
    ],

    constants: {
      GSM_READY: 1,
      GSM_OFF: 0,
      ERROR: 0,
      IDLE_CALL: 0,
      CALLING: 1,
      RECEIVINGCALL: 2,
      TALKING: 3,
      GPRS_READY: 1,

      // Network registration
      GSM_REG_NOT_REGISTERED: 0,
      GSM_REG_HOME: 1,
      GSM_REG_SEARCHING: 2,
      GSM_REG_DENIED: 3,
      GSM_REG_UNKNOWN: 4,
      GSM_REG_ROAMING: 5,

      // SMS
      GSM_SMS_TEXT_MODE: 1,
      GSM_SMS_PDU_MODE: 0,

      // USSD
      GSM_USSD_NOTIFY: 0,
      GSM_USSD_REQUEST: 1,
      GSM_USSD_REQUEST_NOTIFY: 2,

      // HTTP methods
      HTTP_GET: 0,
      HTTP_POST: 1,
      HTTP_HEAD: 2,

      // MQTT QoS
      MQTT_QOS_0: 0,
      MQTT_QOS_1: 1,
      MQTT_QOS_2: 2,

      // Band presets (2G / 4G / 5G)
      GSM_BAND_850: 850,
      GSM_BAND_900: 900,
      GSM_BAND_1800: 1800,
      GSM_BAND_1900: 1900,
      LTE_B1: 1, LTE_B3: 3, LTE_B5: 5, LTE_B7: 7, LTE_B8: 8,
      LTE_B20: 20, LTE_B28: 28, LTE_B38: 38, LTE_B40: 40, LTE_B41: 41,
      NR_N1: 1, NR_N3: 3, NR_N5: 5, NR_N7: 7, NR_N8: 8,
      NR_N20: 20, NR_N28: 28, NR_N41: 41, NR_N77: 77, NR_N78: 78,
    },

    runtime: function(self) {
      var bus = ensureGsmBus();

      // Find wired or associated GSM component instance on canvas
      function _findMyComponent() {
        if (typeof window !== 'undefined' && window.CircuitCanvas) {
          var canvas = window.CircuitCanvas;
          var comps = (canvas.components || []).filter(function(c) {
            return c && c.type && c.type.indexOf('gsm_module_') === 0;
          });
          var boards = typeof canvas.getAllBoardInsts === 'function' ? canvas.getAllBoardInsts() : [];
          var myBoard = boards[self.boardIndex || 0];

          if (myBoard && Array.isArray(canvas.wires)) {
            for (var i = 0; i < canvas.wires.length; i++) {
              var w = canvas.wires[i];
              if (!w.from || !w.to) continue;
              if (w.from.instId === myBoard.id) {
                var m1 = comps.find(function(c) { return c.id === w.to.instId; });
                if (m1) return m1;
              } else if (w.to.instId === myBoard.id) {
                var m2 = comps.find(function(c) { return c.id === w.from.instId; });
                if (m2) return m2;
              }
            }
          }
          if (comps[self.boardIndex || 0]) return comps[self.boardIndex || 0];
          if (comps.length > 0) return comps[0];
        }
        return null;
      }

      var _comp = _findMyComponent();
      var _compProps = (_comp && _comp.props) || {};
      var _compRs = (_comp && _comp.runtimeState) || {};

      var _myNodeId = _comp ? _comp.id : (self.boardIndex || 0);
      var _initialized = false;
      var _registered = (_compRs.networkState || _compProps.networkState) !== 'unregistered' && (_compRs.networkState || _compProps.networkState) !== 'denied';
      var _band = Number(_compRs.band || _compProps.band || 900);
      var _tech = (_comp && _comp.type === 'gsm_module_5g') ? '5G NR' : (_comp && _comp.type === 'gsm_module_4g') ? '4G LTE' : '2G GSM';
      var _operator = _compRs.operator || _compProps.operator || 'Home Network';
      var _imei = _compRs.imei || _compProps.imei || ('35' + String(self.boardIndex || 0).padStart(2, '0') + String(Date.now()).slice(-12));
      var _apn = _compRs.apn || _compProps.apn || 'internet';
      var _simNumber = _compRs.simNumber || _compProps.simNumber || '+1234567890';
      var _simInserted = (_compRs.simInserted !== undefined) ? _compRs.simInserted : ((_compProps.simInserted !== undefined) ? _compProps.simInserted : true);
      var _simPin = _compRs.simPin || _compProps.simPin || '';
      var _pinUnlocked = !_simPin;
      var _signalBars = Number(_compRs.signalStrength || _compProps.signalStrength || 24);
      var _echo = true;

      // SMS state
      var _smsTextMode = true;
      var _smsInbox = [];
      var _smsOutbox = [];
      var _smsComposeMode = false;
      var _smsPendingNumber = null;
      var _smsPendingBody = '';
      var _currentReadMsg = null;
      var _currentReadIdx = 0;

      // Voice state
      var _callState = 'idle'; // 'idle' | 'calling' | 'ringing' | 'active'
      var _callNumber = null;
      var _callDirection = null;

      // USSD state
      var _ussdResult = null;

      // HTTP state
      var _httpInit = false;
      var _httpUrl = _compProps.httpUrl || 'http://example.com';
      var _httpResponse = null;

      // TCP state
      var _tcpConnected = false;
      var _tcpHost = null;
      var _tcpPort = null;
      var _tcpRxBuf = [];

      // MQTT state
      var _mqttConnected = false;
      var _mqttBroker = null;
      var _mqttPort = 1883;
      var _mqttClientId = null;
      var _mqttSubscriptions = [];
      var _mqttInbox = [];

      // Streaming UART buffer
      var _streamBuf = '';

      function _getMyNode() {
        return bus.nodes[_myNodeId] || null;
      }

      function _syncComponentState() {
        if (_comp && _comp._state) {
          _comp._state.registered = _registered;
          _comp._state.signalBars = Math.min(5, Math.max(0, Math.round(_signalBars / 6)));
          _comp._state.operator = _operator;
          _comp._state.apn = _apn;
        }
      }

      var nodeObj = {
        id: _myNodeId,
        inst: _comp,
        tech: _tech,
        band: _band,
        operator: _operator,
        imei: _imei,
        apn: _apn,
        simNumber: _simNumber,
        active: true,
        callState: 'idle',
        callingNumber: '',
        simulator: self,
        smsInbox: _smsInbox,
        smsOutbox: _smsOutbox,
        mqttSubscriptions: _mqttSubscriptions,
        mqttInbox: _mqttInbox,
        onIncomingURC: function(text) {
          self._serialLog(text, 'data');
        },
      };
      bus.nodes[_myNodeId] = nodeObj;
      if (_comp) bus.nodes[_comp.id] = nodeObj;

      var api = {
        // ── High-Level Unified API ──
        gsmBegin: function(pin) {
          _initialized = true;
          _registered = true;
          if (pin && String(pin).trim() === _simPin) {
            _pinUnlocked = true;
          }
          nodeObj.active = true;
          nodeObj.registered = true;
          _syncComponentState();

          self._serialLog('[GSM] Initialized — IMEI: ' + _imei + '\n', 'system');
          self._serialLog('[GSM] Tech: ' + _tech + '  Band: ' + _band + ' MHz  Signal: ' + Math.min(5, Math.round(_signalBars / 6)) + '/5\n', 'system');
          self._serialLog('[GSM] Registered on network: ' + (_operator || 'Home Network') + '\n', 'system');
          self._serialLog('[GSM] Ready for AT commands\n', 'system');
          return 1;
        },

        gsmShutdown: function() {
          _initialized = false;
          _registered = false;
          nodeObj.active = false;
          _syncComponentState();
          self._serialLog('[GSM] Power Down\n', 'system');
          return 1;
        },

        gsmReady: function() {
          return _initialized && _registered ? 1 : 0;
        },

        gsmSetBand: function(band) {
          _band = Number(band);
          nodeObj.band = _band;
          self._serialLog('[GSM] Band set to ' + _band + ' MHz\n', 'system');
        },

        gsmSendSMS: function(number, text) {
          if (!_initialized) {
            self._serialLog('[GSM] Error: call gsm.begin() first\n', 'system');
            return 0;
          }
          if (!_simInserted) {
            self._serialLog('[GSM] +CME ERROR: SIM not inserted\n', 'system');
            return 0;
          }
          var to = String(number).replace(/["\s\-()]/g, '');
          _smsOutbox.push({ to: to, text: String(text), time: Date.now() });
          var ref = _smsOutbox.length;
          bus.deliverSMS(_myNodeId, to, String(text), _simNumber);

          if (_comp && _comp._state) {
            _comp._state.txCount = (_comp._state.txCount || 0) + 1;
            _comp._state.lastTxTime = Date.now();
            _comp._state.netLed = true;
          }

          self._serialLog('[GSM] SMS sent to ' + to + ': "' + String(text) + '"\n', 'system');
          self._serialLog('[GSM] CMGS: OK (ref ' + ref + ')\n', 'system');
          return 1;
        },

        gsmReadSMS: function() {
          var unread = _smsInbox.filter(function(m) { return !m.read; });
          if (unread.length === 0) {
            self._serialLog('[GSM] No unread SMS\n', 'system');
            return '';
          }
          var first = unread[0];
          first.read = true;
          self._serialLog('[GSM] SMS from ' + first.from + ': "' + first.text + '"\n', 'system');
          return first.text;
        },

        gsmMakeCall: function(number) {
          if (!_initialized) return 0;
          _callState = 'calling';
          if (nodeObj) nodeObj.callState = 'calling';
          _callNumber = String(number).replace(/["\s\-()]/g, '');
          _callDirection = 'outgoing';
          bus.deliverVoice(_myNodeId, _callNumber, 'call', _simNumber);
          self._serialLog('[GSM] Calling ' + _callNumber + '...\n', 'system');
          self._serialLog('[GSM] Call connected\n', 'system');
          _callState = 'active';
          if (nodeObj) nodeObj.callState = 'active';
          return 1;
        },

        gsmAnswerCall: function() {
          var cs = (nodeObj && nodeObj.callState) || _callState;
          if (cs === 'ringing') {
            _callState = 'active';
            if (nodeObj) nodeObj.callState = 'active';
            bus.deliverVoice(_myNodeId, _callNumber, 'answer', _simNumber);
            self._serialLog('[GSM] Call answered\n', 'system');
            return 1;
          }
          return 0;
        },

        gsmHangup: function() {
          var cs = (nodeObj && nodeObj.callState) || _callState;
          if (cs !== 'idle') {
            _callState = 'idle';
            if (nodeObj) nodeObj.callState = 'idle';
            bus.deliverVoice(_myNodeId, _callNumber, 'hangup', _simNumber);
            self._serialLog('[GSM] Call ended\n', 'system');
            return 1;
          }
          return 0;
        },

        gsmCallStatus: function() {
          var cs = (nodeObj && nodeObj.callState) || _callState;
          if (cs === 'calling') return 1;
          if (cs === 'ringing') return 2;
          if (cs === 'active') return 3;
          return 0;
        },

        gsmSendUSSD: function(code) {
          if (!_initialized) return '';
          var c = String(code).replace(/"/g, '');
          _ussdResult = bus.deliverUSSD(_myNodeId, c);
          self._serialLog('[GSM] USSD ' + c + ' → ' + _ussdResult + '\n', 'system');
          return _ussdResult;
        },

        gsmHttpGet: function(url) {
          if (!_initialized) return 0;
          _httpUrl = String(url);
          _httpInit = true;
          bus.deliverHTTP(_myNodeId, _httpUrl, 'GET');
          self._serialLog('[GSM] HTTP GET ' + _httpUrl + '\n', 'system');
          self._serialLog('[GSM] +HTTPACTION: 0,200,12\n', 'system');
          return 1;
        },

        gsmHttpPost: function(url, body) {
          if (!_initialized) return 0;
          _httpUrl = String(url);
          _httpInit = true;
          bus.deliverHTTP(_myNodeId, _httpUrl, 'POST', 200, String(body));
          self._serialLog('[GSM] HTTP POST ' + _httpUrl + '\n', 'system');
          self._serialLog('[GSM] +HTTPACTION: 1,200,' + String(body).length + '\n', 'system');
          return 1;
        },

        gsmHttpRead: function() {
          if (!_httpInit) return '';
          var resp = nodeObj.httpResponse;
          if (resp && resp.body) {
            self._serialLog('[GSM] HTTPREAD: ' + resp.body + '\n', 'system');
            return resp.body;
          }
          return '';
        },

        gsmTcpConnect: function(host, port) {
          if (!_initialized) return 0;
          _tcpHost = String(host);
          _tcpPort = Number(port) || 80;
          _tcpConnected = true;
          bus.deliverTCP(_myNodeId, _tcpHost, _tcpPort, 'CONNECT');
          self._serialLog('[GSM] TCP connected to ' + _tcpHost + ':' + _tcpPort + '\n', 'system');
          self._serialLog('[GSM] CONNECT OK\n', 'system');
          return 1;
        },

        gsmTcpSend: function(data) {
          if (!_tcpConnected) return 0;
          bus.deliverTCP(_myNodeId, _tcpHost, _tcpPort, String(data));
          self._serialLog('[GSM] TCP SENT: ' + String(data) + '\n', 'system');
          self._serialLog('[GSM] SEND OK\n', 'system');
          return 1;
        },

        gsmTcpClose: function() {
          _tcpConnected = false;
          self._serialLog('[GSM] TCP CLOSED\n', 'system');
          return 1;
        },

        gsmSignalQuality: function() {
          return Math.min(5, Math.max(0, Math.round(_signalBars / 6)));
        },

        gsmGetIMEI: function() {
          return _imei;
        },

        gsmAttachGPRS: function(apn, user, pass) {
          _apn = apn || _apn;
          self._serialLog('[GSM] GPRS Attached to APN: ' + _apn + '\n', 'system');
          return 1;
        },

        gsmScannerBegin: function() {
          return 1;
        },

        gsmScannerCarrier: function() {
          return _operator || 'Home Network';
        },

        // ── MQTT over GSM ──
        gsmMqttConnect: function(broker, port, clientId) {
          if (!_initialized) {
            self._serialLog('[GSM] Error: call gsm.begin() first\n', 'system');
            return 0;
          }
          _mqttBroker = String(broker);
          _mqttPort = Number(port) || 1883;
          _mqttClientId = String(clientId || ('ardusim_' + _myNodeId));
          _mqttConnected = true;
          _mqttInbox = [];
          bus.deliverMQTT(_myNodeId, '$SYS/broker/connect', _mqttClientId + ' connected', 0);
          self._serialLog('[GSM] MQTT connected to ' + _mqttBroker + ':' + _mqttPort + ' as ' + _mqttClientId + '\n', 'system');
          return 1;
        },

        gsmMqttPublish: function(topic, payload) {
          if (!_initialized || !_mqttConnected) return 0;
          bus.deliverMQTT(_myNodeId, String(topic), String(payload), 0);
          self._serialLog('[GSM] MQTT publish → ' + topic + ': ' + payload + '\n', 'system');
          return 1;
        },

        gsmMqttSubscribe: function(topic) {
          if (!_initialized || !_mqttConnected) return 0;
          if (_mqttSubscriptions.indexOf(String(topic)) < 0) {
            _mqttSubscriptions.push(String(topic));
          }
          self._serialLog('[GSM] MQTT subscribed to ' + topic + '\n', 'system');
          return 1;
        },

        gsmMqttLoop: function() {
          if (!_initialized || !_mqttConnected) return 0;
          var unread = _mqttInbox.filter(function(m) { return !m.read; });
          unread.forEach(function(m) {
            m.read = true;
            self._serialLog('[GSM] MQTT msg [' + m.topic + ']: ' + m.payload + '\n', 'system');
          });
          return unread.length;
        },

        gsmMqttConnected: function() {
          return _mqttConnected ? 1 : 0;
        },

        // ── Official Arduino GSM.h Class Factory Instantiations ──
        gsmAccessNew: function() {
          return api.gsmNew();
        },
        gsmNew: function() {
          return {
            begin: function(pin) { return api.gsmBegin(pin); },
            shutdown: function() { return api.gsmShutdown(); },
            ready: function() { return api.gsmReady(); },
            setBand: function(b) { return api.gsmSetBand(b); },
            sendSMS: function(num, txt) { return api.gsmSendSMS(num, txt); },
            readSMS: function() { return api.gsmReadSMS(); },
            makeCall: function(num) { return api.gsmMakeCall(num); },
            answerCall: function() { return api.gsmAnswerCall(); },
            hangup: function() { return api.gsmHangup(); },
            sendUSSD: function(c) { return api.gsmSendUSSD(c); },
            httpGet: function(u) { return api.gsmHttpGet(u); },
            httpPost: function(u, b) { return api.gsmHttpPost(u, b); },
            httpRead: function() { return api.gsmHttpRead(); },
            tcpConnect: function(h, p) { return api.gsmTcpConnect(h, p); },
            tcpSend: function(d) { return api.gsmTcpSend(d); },
            tcpClose: function() { return api.gsmTcpClose(); },
            signalQuality: function() { return api.gsmSignalQuality(); },
            getIMEI: function() { return api.gsmGetIMEI(); },
            mqttConnect: function(b, p, c) { return api.gsmMqttConnect(b, p, c); },
            mqttPublish: function(t, p) { return api.gsmMqttPublish(t, p); },
            mqttSubscribe: function(t) { return api.gsmMqttSubscribe(t); },
            mqttLoop: function() { return api.gsmMqttLoop(); },
            mqttConnected: function() { return api.gsmMqttConnected(); },
          };
        },

        gsmSmsNew: function() {
          var composeTo = null;
          var composeBuf = '';
          return {
            beginSMS: function(num) {
              composeTo = String(num).replace(/["\s\-()]/g, '');
              composeBuf = '';
              return 1;
            },
            print: function(txt) {
              composeBuf += String(txt);
              return String(txt).length;
            },
            println: function(txt) {
              composeBuf += (txt !== undefined ? String(txt) : '') + '\n';
              return (txt !== undefined ? String(txt).length : 0) + 1;
            },
            write: function(val) {
              composeBuf += typeof val === 'number' ? String.fromCharCode(val) : String(val);
              return 1;
            },
            endSMS: function() {
              if (!composeTo) return 0;
              return api.gsmSendSMS(composeTo, composeBuf);
            },
            available: function() {
              var unread = _smsInbox.filter(function(m) { return !m.read; });
              if (unread.length === 0) return 0;
              if (!_currentReadMsg) {
                _currentReadMsg = unread[0];
                _currentReadIdx = 0;
              }
              return _currentReadMsg.text.length - _currentReadIdx;
            },
            remoteNumber: function(buf, size) {
              var unread = _smsInbox.filter(function(m) { return !m.read; });
              if (unread.length > 0) return unread[0].from;
              return '';
            },
            read: function() {
              if (!_currentReadMsg && api.gsmSmsNew().available() === 0) return -1;
              if (_currentReadIdx >= _currentReadMsg.text.length) {
                _currentReadMsg.read = true;
                _currentReadMsg = null;
                _currentReadIdx = 0;
                return -1;
              }
              return _currentReadMsg.text.charCodeAt(_currentReadIdx++);
            },
            peek: function() {
              if (!_currentReadMsg) return -1;
              return _currentReadMsg.text.charCodeAt(_currentReadIdx);
            },
            flush: function() {
              if (_currentReadMsg) {
                _currentReadMsg.read = true;
                _currentReadMsg = null;
                _currentReadIdx = 0;
              }
            },
          };
        },

        gsmVoiceCallNew: function() {
          return {
            voiceCall: function(num) { return api.gsmMakeCall(num); },
            getvoiceCallStatus: function() { return api.gsmCallStatus(); },
            answerCall: function() { return api.gsmAnswerCall(); },
            hangCall: function() { return api.gsmHangup(); },
            retrieveCallingNumber: function() { return _callNumber || ''; },
          };
        },

        gsmClientNew: function() {
          return {
            connect: function(h, p) { return api.gsmTcpConnect(h, p); },
            connected: function() { return _tcpConnected ? 1 : 0; },
            write: function(d) { return api.gsmTcpSend(d); },
            print: function(d) { return api.gsmTcpSend(d); },
            println: function(d) { return api.gsmTcpSend((d || '') + '\n'); },
            available: function() { return _tcpRxBuf.length; },
            read: function() { return _tcpRxBuf.length ? _tcpRxBuf.shift() : -1; },
            stop: function() { return api.gsmTcpClose(); },
          };
        },

        gsmGprsNew: function() {
          return {
            attachGPRS: function(apn, user, pass) { return api.gsmAttachGPRS(apn, user, pass); },
          };
        },

        gsmScannerNew: function() {
          return {
            begin: function() { return api.gsmScannerBegin(); },
            getCurrentCarrier: function() { return api.gsmScannerCarrier(); },
            getSignalStrength: function() { return api.gsmSignalQuality(); },
          };
        },

        // ── Raw 3GPP AT Command Processor ──
        handleAT: function(cmd) {
          var raw = String(cmd || '').trim();
          if (!raw) return '';
          if (_echo) self._serialLog(raw + '\r\n', 'data');

          var c = raw.toUpperCase();
          if (c.indexOf('AT') !== 0) return 'ERROR';

          // Helper for logging and returning AT responses
          function respond(res, type) {
            type = type || 'data';
            self._serialLog(res + '\r\n', type);
            return res;
          }

          // 1. Basic AT commands
          if (c === 'AT') return respond('OK');
          if (c === 'ATE0') { _echo = false; return respond('OK'); }
          if (c === 'ATE1') { _echo = true; return respond('OK'); }
          if (c === 'ATI' || c === 'AT+GSN' || c === 'AT+CGSN') {
            return respond(_tech + '\r\n' + _imei + '\r\n\r\nOK');
          }
          if (c === 'AT+GMM' || c === 'AT+CGMM') {
            return respond('+GMM: ' + (_tech === '5G NR' ? 'u-blox_SARA-R5' : _tech === '4G LTE' ? 'Quectel_EC25' : 'SIMCOM_SIM800') + '\r\n\r\nOK');
          }
          if (c === 'AT+GMR' || c === 'AT+CGMR') {
            return respond('+GMR: Revision: 1418B04SIM800M32_BT\r\n\r\nOK');
          }
          if (c === 'AT+CFUN?') return respond('+CFUN: 1\r\n\r\nOK');
          if (c.indexOf('AT+CFUN=') === 0) return respond('OK');
          if (c.indexOf('AT+CMEE') === 0) return respond('OK');
          if (c.indexOf('AT+CSCLK') === 0) return respond('OK');

          // Battery status: +CBC: 0,<percent>,<voltage_mv>
          if (c === 'AT+CBC') {
            var vBat = _compProps.batteryVoltage || 4.0;
            var pct = Math.max(0, Math.min(100, Math.round((vBat - 3.4) / (4.2 - 3.4) * 100)));
            var mv = Math.round(vBat * 1000);
            return respond('+CBC: 0,' + pct + ',' + mv + '\r\n\r\nOK');
          }

          // Real-time Clock RTC: +CCLK: "yy/mm/dd,hh:mm:ss±zz"
          if (c === 'AT+CCLK?') {
            var now = new Date();
            var yy = String(now.getFullYear()).slice(-2);
            var mm = String(now.getMonth() + 1).padStart(2, '0');
            var dd = String(now.getDate()).padStart(2, '0');
            var hh = String(now.getHours()).padStart(2, '0');
            var mi = String(now.getMinutes()).padStart(2, '0');
            var ss = String(now.getSeconds()).padStart(2, '0');
            return respond('+CCLK: "' + yy + '/' + mm + '/' + dd + ',' + hh + ':' + mi + ':' + ss + '+22"\r\n\r\nOK');
          }

          // 2. SIM Card and Security
          if (c === 'AT+CPIN?') {
            if (!_simInserted) return respond('+CME ERROR: SIM not inserted');
            if (!_pinUnlocked) return respond('+CPIN: SIM PIN\r\n\r\nOK');
            return respond('+CPIN: READY\r\n\r\nOK');
          }

          var mPin = raw.match(/^AT\+CPIN\s*=\s*"([^"]+)"/i);
          if (mPin) {
            if (mPin[1] === _simPin) {
              _pinUnlocked = true;
              return respond('OK');
            }
            return respond('+CME ERROR: incorrect password');
          }

          if (c === 'AT+CCID' || c === 'AT+QCCID') {
            return respond('89014103211118510720\r\n\r\nOK');
          }

          if (c === 'AT+CNUM') {
            return respond('+CNUM: "My Number","' + _simNumber + '",145\r\n\r\nOK');
          }

          // 3. Network Registration & Signal
          if (c === 'AT+CSQ') {
            return respond('+CSQ: ' + _signalBars + ',99\r\n\r\nOK');
          }

          if (c === 'AT+CREG?' || c === 'AT+CGREG?' || c === 'AT+CEREG?') {
            var regCode = _registered ? 1 : 0;
            var prefix = c.substring(3, 8).replace('?', '');
            return respond('+' + prefix + ': 0,' + regCode + '\r\n\r\nOK');
          }

          if (c === 'AT+COPS?') {
            var act = (_tech === '5G NR') ? 7 : (_tech === '4G LTE') ? 6 : 0;
            return respond('+COPS: 0,0,"' + (_operator || 'Home Network') + '",' + act + '\r\n\r\nOK');
          }

          if (c === 'AT+COPS=?') {
            return respond('+COPS: (1,"' + (_operator || 'Home Network') + '","' + (_operator || 'Home Network') + '","310410",0),,(0-4),(0-2)\r\n\r\nOK');
          }

          // 4. SMS AT Commands
          if (c.indexOf('AT+CMGF=') === 0) {
            var mGf = c.match(/AT\+CMGF\s*=\s*(\d+)/);
            if (mGf) _smsTextMode = Number(mGf[1]) === 1;
            return respond('OK');
          }

          if (c === 'AT+CMGF?') {
            return respond('+CMGF: ' + (_smsTextMode ? 1 : 0) + '\r\n\r\nOK');
          }

          if (c.indexOf('AT+CSCS') === 0) return respond('OK');
          if (c.indexOf('AT+CNMI') === 0) return respond('OK');

          if (c.indexOf('AT+CPMS') === 0) {
            var count = _smsInbox.length;
            return respond('+CPMS: "SM",' + count + ',50,"SM",' + count + ',50,"SM",' + count + ',50\r\n\r\nOK');
          }

          // AT+CMGS="<number>"
          var mCmgs = raw.match(/^AT\+CMGS\s*=\s*"([^"]*)"/i);
          if (mCmgs) {
            if (!_simInserted) return respond('+CME ERROR: SIM not inserted');
            _smsPendingNumber = mCmgs[1];
            _smsComposeMode = true;
            _smsPendingBody = '';
            self._serialLog('> ', 'data');
            return '> ';
          }

          // AT+CMGR=<index> (read SMS)
          var mCmgr = c.match(/^AT\+CMGR\s*=\s*(\d+)/);
          if (mCmgr) {
            var idx = Number(mCmgr[1]) - 1;
            if (idx >= 0 && idx < _smsInbox.length) {
              var msg = _smsInbox[idx];
              msg.read = true;
              return respond('+CMGR: "REC READ","' + msg.from + '","","26/11/24,17:30:00+22"\r\n' + msg.text + '\r\n\r\nOK');
            }
            return respond('OK');
          }

          // AT+CMGL="<stat>" (list SMS)
          var mCmgl = raw.match(/^AT\+CMGL\s*=\s*"?([^"]*)"?/i);
          if (mCmgl) {
            var lines = [];
            _smsInbox.forEach(function(m, i) {
              var stat = m.read ? 'REC READ' : 'REC UNREAD';
              lines.push('+CMGL: ' + (i + 1) + ',"' + stat + '","' + m.from + '","","26/11/24,17:30:00+22"\r\n' + m.text);
            });
            lines.push('OK');
            return respond(lines.join('\r\n'));
          }

          // AT+CMGD=<index> (delete SMS)
          var mCmgd = c.match(/^AT\+CMGD\s*=\s*(\d+)/);
          if (mCmgd) {
            var dIdx = Number(mCmgd[1]) - 1;
            if (dIdx >= 0 && dIdx < _smsInbox.length) _smsInbox.splice(dIdx, 1);
            return respond('OK');
          }

          // 5. Voice Calls
          var mDial = raw.match(/^ATD"?([^";]+)"?;?/i);
          if (mDial) {
            var dialNum = mDial[1];
            _callState = 'calling';
            if (nodeObj) nodeObj.callState = 'calling';
            _callNumber = dialNum;
            bus.deliverVoice(_myNodeId, dialNum, 'call', _simNumber);
            _callState = 'active';
            if (nodeObj) nodeObj.callState = 'active';
            return respond('OK\r\n[GSM] Connected to ' + dialNum, 'system');
          }

          if (c === 'ATH' || c === 'AT+CHUP') {
            _callState = 'idle';
            if (nodeObj) nodeObj.callState = 'idle';
            bus.deliverVoice(_myNodeId, _callNumber, 'hangup', _simNumber);
            return respond('OK');
          }

          if (c === 'ATA') {
            var cs = (nodeObj && nodeObj.callState) || _callState;
            if (cs === 'ringing') {
              _callState = 'active';
              if (nodeObj) nodeObj.callState = 'active';
              bus.deliverVoice(_myNodeId, _callNumber, 'answer', _simNumber);
              return respond('OK');
            }
            return respond('NO CARRIER');
          }

          if (c === 'AT+CLCC') {
            var cs = (nodeObj && nodeObj.callState) || _callState;
            if (cs === 'active' || cs === 'calling') {
              return respond('+CLCC: 1,0,0,0,0,"' + (_callNumber || '100') + '",145\r\n\r\nOK');
            }
            return respond('OK');
          }

          // 6. USSD
          var mUssd = raw.match(/^AT\+CUSD\s*=\s*\d+\s*,\s*"([^"]+)"/i);
          if (mUssd) {
            var uCode = mUssd[1];
            var uResp = bus.deliverUSSD(_myNodeId, uCode);
            return respond('OK\r\n+CUSD: 0,"' + uResp + '",15');
          }

          // 7. GPRS / PDP / TCP / IP
          if (c.indexOf('AT+CGATT') === 0) return respond('OK');
          if (c.indexOf('AT+CGDCONT') === 0) return respond('OK');
          if (c.indexOf('AT+CGACT') === 0) return respond('OK');
          if (c === 'AT+CIFSR') return respond('10.42.0.15');
          if (c === 'AT+CIPSTATUS') return respond('OK\r\nSTATE: IP STATUS');
          if (c === 'AT+CIPSHUT') return respond('SHUT OK');

          var mTcp = raw.match(/^AT\+CIPSTART\s*=\s*"TCP"\s*,\s*"([^"]+)"\s*,\s*(\d+)/i);
          if (mTcp) {
            _tcpHost = mTcp[1];
            _tcpPort = Number(mTcp[2]);
            _tcpConnected = true;
            bus.deliverTCP(_myNodeId, _tcpHost, _tcpPort, 'CONNECT');
            return respond('OK\r\nCONNECT OK');
          }

          if (c === 'AT+CIPSEND') return respond('>\r\nSEND OK');
          if (c === 'AT+CIPCLOSE') { _tcpConnected = false; return respond('CLOSE OK'); }

          // 8. HTTP AT Commands
          if (c === 'AT+HTTPINIT') { _httpInit = true; return respond('OK'); }
          if (c === 'AT+HTTPTERM') { _httpInit = false; return respond('OK'); }

          var mPara = raw.match(/^AT\+HTTPPARA\s*=\s*"URL"\s*,\s*"([^"]+)"/i);
          if (mPara) { _httpUrl = mPara[1]; return respond('OK'); }
          if (c.indexOf('AT+HTTPPARA') === 0) return respond('OK');
          if (c.indexOf('AT+HTTPDATA') === 0) return respond('DOWNLOAD\r\nOK');

          var mAction = c.match(/^AT\+HTTPACTION\s*=\s*(\d+)/);
          if (mAction) {
            var mIdx = Number(mAction[1]);
            var method = ['GET', 'POST', 'HEAD'][mIdx] || 'GET';
            var hBody = bus.deliverHTTP(_myNodeId, _httpUrl, method);
            return respond('OK\r\n+HTTPACTION: ' + mIdx + ',200,' + hBody.length);
          }

          if (c === 'AT+HTTPREAD') {
            var rBody = (nodeObj.httpResponse && nodeObj.httpResponse.body) || 'OK';
            return respond('+HTTPREAD: ' + rBody.length + '\r\n' + rBody + '\r\n\r\nOK');
          }

          // 9. MQTT AT Commands
          if (c === 'AT+CMQTTSTART' || c.indexOf('AT+CMQTTACCQ') === 0) return respond('OK');
          var mMqtt = raw.match(/^AT\+CMQTTCONNECT\s*=\s*0\s*,\s*"tcp:\/\/([^":]+):?(\d*)"/i) || raw.match(/^AT\+CMQTT\s*=\s*"([^"]+)"\s*,\s*(\d+)\s*,\s*"([^"]+)"/i);
          if (mMqtt) {
            _mqttBroker = mMqtt[1];
            _mqttPort = Number(mMqtt[2]) || 1883;
            _mqttConnected = true;
            bus.deliverMQTT(_myNodeId, '$SYS/broker/connect', (_mqttClientId || 'GSM_Device') + ' connected', 0);
            return respond('OK');
          }

          var mSub = raw.match(/^AT\+CMQTTSUB\s*=\s*\d+\s*,\s*\d+\s*,\s*\d+\r?\n?([^\r\n]+)/i) || raw.match(/^AT\+CMQTTSUB\s*=\s*"([^"]+)"/i);
          if (mSub) {
            var subTopic = mSub[1].trim();
            if (_mqttSubscriptions.indexOf(subTopic) < 0) _mqttSubscriptions.push(subTopic);
            return respond('OK');
          }

          var mPub = raw.match(/^AT\+CMQTTPUB\s*=\s*"([^"]+)"\s*,\s*"([^"]+)"/i);
          if (mPub) {
            bus.deliverMQTT(_myNodeId, mPub[1], mPub[2], 0);
            return respond('OK');
          }

          if (c === 'AT+CMQTTLOOP') {
            var mUnread = _mqttInbox.filter(function(m) { return !m.read; });
            var out = [];
            mUnread.forEach(function(m) {
              m.read = true;
              out.push('+CMQTTMSG: "' + m.topic + '","' + m.payload + '"');
            });
            out.push('OK');
            return respond(out.join('\r\n'));
          }

          if (c === 'AT+CMQTTCONN?') {
            return respond('+CMQTTCONN: ' + (_mqttConnected ? 1 : 0) + '\r\n\r\nOK');
          }

          // 10. LBS Cell Location
          if (c.indexOf('AT+CIPGSMLOC') === 0) {
            return respond('+CIPGSMLOC: 0,77.209000,28.613900,2026/11/24,12:00:00\r\n\r\nOK');
          }

          // Fallback unknown
          return respond('ERROR');
        },

        // ── Character Stream Ingestion (SoftwareSerial / UART) ──
        processChar: function(ch) {
          var code = typeof ch === 'number' ? ch : ch.charCodeAt(0);

          // Handle SMS compose mode Ctrl+Z (0x1A) or Esc (0x1B)
          if (_smsComposeMode) {
            if (code === 0x1A) { // Ctrl+Z: Send SMS
              _smsComposeMode = false;
              var targetNum = _smsPendingNumber;
              var body = _smsPendingBody;
              _smsPendingNumber = null;
              _smsPendingBody = '';
              api.gsmSendSMS(targetNum, body);
              return '\r\n+CMGS: ' + _smsOutbox.length + '\r\n\r\nOK\r\n';
            }
            if (code === 0x1B) { // Esc: Cancel
              _smsComposeMode = false;
              _smsPendingNumber = null;
              _smsPendingBody = '';
              return '\r\nOK\r\n';
            }
            _smsPendingBody += String.fromCharCode(code);
            return '';
          }

          // Line buffering
          if (code === 0x0D || code === 0x0A) { // \r or \n
            if (_streamBuf.trim().length > 0) {
              var cmd = _streamBuf.trim();
              _streamBuf = '';
              var res = api.handleAT(cmd);
              return res ? ('\r\n' + res + '\r\n') : '';
            }
            return '';
          }

          _streamBuf += String.fromCharCode(code);
          return '';
        },

        processStream: function(str) {
          var out = '';
          for (var i = 0; i < str.length; i++) {
            out += api.processChar(str[i]);
          }
          return out;
        },
      };

      return api;
    },

    constructor: null,
  };

  // Preset band constants
  global.GSM_VARIANTS_BAND = 900;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
