'use strict';

/**
 * js/network_bus.js — Multi-Board Network & Serial Packet Bus for ArduSim
 *
 * Provides:
 *  - Unified live packet capture & logging for UART, ESP-NOW, LoRa, Zigbee, Ethernet, CAN, MQTT, and HTTP
 *  - Real-time cross-board wired UART bridge routing TX pins to connected RX pins
 *  - Visual radio wave propagation triggers on CircuitCanvas
 *  - Wireshark-inspired Protocol Sniffer with deep layer dissection & Hex+ASCII inspection
 *  - Standard libpcap (.pcap) binary export for native analysis in desktop Wireshark
 */

var NetworkPacketBus = (function(global) {
  class NetworkPacketBus {
    constructor() {
      this.packets = [];
      this.maxPackets = 1000;
      this.listeners = new Set();
      this._seq = 0;
      this._filterProtocol = 'all';
      this._searchFilter = '';
      this._autoscroll = true;
      this._showInspector = true;
      this.selectedPacketId = null;
      this._uiInitialized = false;
    }

    reset() {
      this.packets = [];
      this._seq = 0;
      this.selectedPacketId = null;
      this._renderUI();
    }

    subscribe(fn) {
      if (typeof fn === 'function') {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
      }
      return () => {};
    }

    getPackets(filter, search) {
      const f = filter || this._filterProtocol;
      const s = (search != null ? search : this._searchFilter).trim().toLowerCase();

      return this.packets.filter(p => {
        if (f && f !== 'all' && p.protocol !== f) return false;
        if (s) {
          const matchPayload = String(p.payload || '').toLowerCase().includes(s);
          const matchFrom = String(p.from || '').toLowerCase().includes(s);
          const matchTo = String(p.to || '').toLowerCase().includes(s);
          const matchProto = String(p.protocol || '').toLowerCase().includes(s);
          const matchMeta = JSON.stringify(p.meta || '').toLowerCase().includes(s);
          if (!matchPayload && !matchFrom && !matchTo && !matchProto && !matchMeta) return false;
        }
        return true;
      });
    }

    /**
     * Log a network packet
     * @param {Object} pkt
     */
    logPacket(pkt) {
      if (!pkt) return;
      const id = ++this._seq;
      const sim = global.ArduinoSim;
      const simTime = (sim && typeof sim.simTime === 'number') ? sim.simTime : 0;

      let payloadStr = '';
      if (typeof pkt.payload === 'string') {
        payloadStr = pkt.payload;
      } else if (typeof pkt.payload === 'number') {
        payloadStr = String(pkt.payload);
      } else if (pkt.payload && typeof pkt.payload === 'object') {
        try { payloadStr = JSON.stringify(pkt.payload); } catch { payloadStr = '[Object]'; }
      }

      // Extract or compute raw byte array
      let rawBytes = [];
      if (pkt.meta && Array.isArray(pkt.meta.data)) {
        rawBytes = pkt.meta.data.map(b => Number(b) & 0xFF);
      } else if (pkt.rawBytes && Array.isArray(pkt.rawBytes)) {
        rawBytes = pkt.rawBytes.map(b => Number(b) & 0xFF);
      } else if (payloadStr) {
        try {
          rawBytes = Array.from(new TextEncoder().encode(payloadStr));
        } catch {
          rawBytes = [];
          for (let i = 0; i < payloadStr.length; i++) rawBytes.push(payloadStr.charCodeAt(i) & 0xFF);
        }
      }

      const entry = {
        id,
        timestamp: pkt.timestamp || Date.now(),
        simTime: pkt.simTime ?? simTime,
        protocol: String(pkt.protocol || 'uart').toLowerCase(),
        from: pkt.from || 'Node0',
        to: pkt.to || 'Broadcast',
        fromBoard: pkt.fromBoard != null ? pkt.fromBoard : 0,
        toBoard: pkt.toBoard != null ? pkt.toBoard : 'all',
        len: pkt.len != null ? pkt.len : rawBytes.length,
        payload: payloadStr,
        rawBytes: rawBytes,
        status: pkt.status || 'OK',
        meta: pkt.meta || {},
      };

      this.packets.push(entry);
      if (this.packets.length > this.maxPackets) {
        this.packets.shift();
      }

      // Notify subscribers
      this.listeners.forEach(fn => {
        try { fn(entry); } catch { }
      });

      // Trigger canvas visual pulse and flying packet
      const canvas = global.CircuitCanvas;
      if (canvas && typeof canvas.triggerWirelessPulse === 'function') {
        canvas.triggerWirelessPulse(entry.fromBoard, entry.protocol, entry.toBoard);
      }

      // Append to live UI if active
      this._appendPacketToUI(entry);

      // If no packet selected yet, select the first packet
      if (this.selectedPacketId === null) {
        this.selectPacket(entry.id);
      }
    }

    /**
     * Cross-board wired UART bridge
     * Routes bytes written to a microcontroller's TX pin to any wired RX pin(s).
     */
    routeWiredSerial(fromSim, fromPinOrChannel, data) {
      const canvas = global.CircuitCanvas;
      if (!canvas || data === undefined || data === null) return false;

      const boards = typeof canvas.getAllBoardInsts === 'function' ? canvas.getAllBoardInsts() : [];
      if (boards.length === 0) return false;

      const fromBoardIdx = (fromSim && fromSim.boardIndex != null) ? fromSim.boardIndex : 0;
      const fromBoardInst = boards[fromBoardIdx] || boards[0];
      if (!fromBoardInst) return false;

      // Determine pinId on the board
      let txPinId = null;
      if (typeof fromPinOrChannel === 'number') {
        txPinId = `D${fromPinOrChannel}`;
      } else if (typeof fromPinOrChannel === 'string') {
        txPinId = fromPinOrChannel.startsWith('D') || fromPinOrChannel.startsWith('GP') ? fromPinOrChannel : `D${fromPinOrChannel}`;
      } else {
        txPinId = 'D1'; // default hardware TX
      }

      // Find all pins connected to this TX pin
      let targetPins = [];
      if (canvas.engine && canvas.engine.pinToNet) {
        const net = canvas.engine.pinToNet.get(`${fromBoardInst.id}:${txPinId}`) ||
                    canvas.engine.pinToNet.get(`${fromBoardInst.id}:${fromPinOrChannel}`);
        if (net && net.pins) {
          targetPins = Array.from(net.pins.values());
        }
      }
      if (targetPins.length === 0 && Array.isArray(canvas.wires)) {
        for (const w of canvas.wires) {
          if (!w.from || !w.to) continue;
          if (w.from.instId === fromBoardInst.id && (w.from.pinId === txPinId || w.from.pinId === String(fromPinOrChannel))) {
            targetPins.push(w.to);
          } else if (w.to.instId === fromBoardInst.id && (w.to.pinId === txPinId || w.to.pinId === String(fromPinOrChannel))) {
            targetPins.push(w.from);
          }
        }
      }

      if (targetPins.length === 0) return false;

      // Route to receiving board/channel
      let routed = false;
      const strData = (typeof data === 'number') ? String.fromCharCode(data) : String(data);
      const chars = strData.split('');

      for (const target of targetPins) {
        if (target.instId === fromBoardInst.id && target.pinId === txPinId) continue;
        const targetInst = (canvas.components || []).find(c => c.id === target.instId);
        if (!targetInst) continue;

        const targetBoardIdx = boards.indexOf(targetInst);
        let targetSim = null;
        if (targetBoardIdx === 0) {
          targetSim = global.ArduinoSim;
        } else if (targetBoardIdx === 1) {
          targetSim = (global.App && global.App.sim2) ||
                      (global.app && global.app.sim2) ||
                      (global.ArduinoSim && global.ArduinoSim.boardIndex === 1 ? global.ArduinoSim : null);
        } else if (targetBoardIdx >= 2) {
          targetSim = (global.App && global.App.sims && global.App.sims[targetBoardIdx]) ||
                      (global.ArduinoSim && global.ArduinoSim.boardIndex === targetBoardIdx ? global.ArduinoSim : null);
        }

        if (targetSim) {
          const pinId = String(target.pinId).toUpperCase();
          const rxPinNum = canvas._pinToNumber ? canvas._pinToNumber(target.pinId) : parseInt(pinId.replace(/\D/g, ''), 10);
          const customRx1 = targetSim._hwSerialRxPins && targetSim._hwSerialRxPins[1];
          const customRx2 = targetSim._hwSerialRxPins && targetSim._hwSerialRxPins[2];
          const isHardwareRx = pinId === 'D0' || pinId === 'RX' || pinId === 'RX0' || pinId === '3' ||
                               pinId === 'GP1' || pinId === 'GP5' || pinId === 'GP13' || pinId === 'GP17';
          const isSerial1Rx = customRx1 != null && Number.isFinite(rxPinNum) && rxPinNum === customRx1;
          const isSerial2Rx = (customRx2 != null && Number.isFinite(rxPinNum) && rxPinNum === customRx2) ||
                              (customRx2 == null && (pinId === 'D16' || pinId === 'RX2' || pinId === '16' || pinId === 'D17'));

          if (isSerial1Rx) {
            if (!targetSim._serial1RxBuf) targetSim._serial1RxBuf = [];
            targetSim._serial1RxBuf.push(...chars);
            if (typeof targetSim._markLoopActivity === 'function') targetSim._markLoopActivity();
            routed = true;
          } else if (isSerial2Rx) {
            if (!targetSim._serial2RxBuf) targetSim._serial2RxBuf = [];
            targetSim._serial2RxBuf.push(...chars);
            if (typeof targetSim._markLoopActivity === 'function') targetSim._markLoopActivity();
            routed = true;
          } else if (isHardwareRx) {
            if (!targetSim.serialInputBuffer) targetSim.serialInputBuffer = [];
            targetSim.serialInputBuffer.push(...chars);
            if (typeof targetSim._markLoopActivity === 'function') targetSim._markLoopActivity();
            routed = true;
          }

          // Check MicroPython UART channels on target simulator
          if (targetSim._uartChannels) {
            const rxNum = target.pinId.replace(/\D/g, '');
            for (const key in targetSim._uartChannels) {
              const u = targetSim._uartChannels[key];
              if (u && Array.isArray(u._rxBuf)) {
                if (key === target.pinId || key === pinId || String(u._rxPin) === rxNum || String(u._rxPin) === target.pinId) {
                  u._rxBuf.push(...chars);
                  if (u._rxBuf.length > 4096) u._rxBuf.splice(0, u._rxBuf.length - 4096);
                  if (typeof targetSim._markLoopActivity === 'function') targetSim._markLoopActivity();
                  routed = true;
                }
              }
            }
          }

          // Check SoftwareSerial channels on target simulator
          if (targetSim._softSerial) {
            const rxNum = canvas._pinToNumber ? canvas._pinToNumber(target.pinId) : parseInt(target.pinId.replace(/\D/g, ''), 10);
            for (const chKey in targetSim._softSerial) {
              const ch = targetSim._softSerial[chKey];
              if (ch && ch.rxPin === rxNum) {
                ch.buf.push(...chars);
                if (typeof targetSim._markLoopActivity === 'function') targetSim._markLoopActivity();
                routed = true;
              }
            }
          }

          if (routed) {
            this.logPacket({
              protocol: 'uart',
              from: `Board ${fromBoardIdx + 1} (${txPinId})`,
              to: `Board ${targetBoardIdx >= 0 ? targetBoardIdx + 1 : '?'} (${target.pinId})`,
              fromBoard: fromBoardIdx,
              toBoard: targetBoardIdx >= 0 ? targetBoardIdx : 0,
              len: strData.length,
              payload: strData,
              status: 'OK',
              meta: { txPin: txPinId, rxPin: target.pinId }
            });
          }
        } else if (targetInst.type && targetInst.type.indexOf('gsm_module_') === 0) {
          // Cellular GSM/4G/5G Module attached to this UART pin
          targetInst._uartRxBuffer = targetInst._uartRxBuffer || [];
          targetInst._uartRxBuffer.push(...chars);
          routed = true;

          if (strData.includes('\n') || strData.includes('\r') || strData.includes('\x1A')) {
            if (!targetInst._atParser && global.ArduinoLibs && global.ArduinoLibs['GSM'] && global.ArduinoLibs['GSM'].runtime) {
              const simCtx = fromSim && typeof fromSim._serialLog === 'function'
                ? fromSim
                : Object.assign({ _serialLog: function() {} }, fromSim || {});
              targetInst._atParser = global.ArduinoLibs['GSM'].runtime(simCtx);
            }
            if (targetInst._atParser && targetInst._atParser.processStream) {
              const buffered = targetInst._uartRxBuffer.splice(0, targetInst._uartRxBuffer.length).join('');
              const resp = targetInst._atParser.processStream(buffered);
              if (resp && fromSim) {
                let ssDelivered = false;
                if (fromSim._softSerial) {
                  for (const chKey in fromSim._softSerial) {
                    const ch = fromSim._softSerial[chKey];
                    if (ch && ch.listening) {
                      for (let k = 0; k < resp.length; k++) ch.buf.push(resp.charCodeAt(k));
                      ssDelivered = true;
                    }
                  }
                }
                if (!ssDelivered) {
                  if (!fromSim.serialInputBuffer) fromSim.serialInputBuffer = [];
                  for (let k = 0; k < resp.length; k++) fromSim.serialInputBuffer.push(resp[k]);
                }
                if (typeof fromSim._markLoopActivity === 'function') fromSim._markLoopActivity();
              }
            }
          }

          this.logPacket({
            protocol: 'uart',
            from: `Board ${fromBoardIdx + 1} (${txPinId})`,
            to: `${targetInst.name || 'GSM Module'} (RX)`,
            fromBoard: fromBoardIdx,
            toBoard: targetInst.id,
            len: strData.length,
            payload: strData,
            status: 'OK',
            meta: { txPin: txPinId, rxPin: 'RX' }
          });
        }
      }

      return routed;
    }

    /**
     * Select packet and update Dissector + Hex views
     */
    selectPacket(id) {
      this.selectedPacketId = id;
      const pkt = this.packets.find(p => p.id === id);

      if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        const rows = document.querySelectorAll('.packet-row');
        if (rows && rows.forEach) {
          rows.forEach(r => {
            if (r.dataset && r.dataset.id === String(id)) {
              if (r.classList && r.classList.add) r.classList.add('selected');
            } else {
              if (r.classList && r.classList.remove) r.classList.remove('selected');
            }
          });
        }
      }

      this.renderInspector(pkt);
    }

    /**
     * Render the Wireshark-style Dissector Tree and Hex Dump
     */
    renderInspector(pkt) {
      if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
      const treeContainer = document.getElementById('packet-dissector-tree');
      const hexContainer = document.getElementById('packet-hex-dump');
      if (!treeContainer || !hexContainer) return;

      if (!pkt) {
        treeContainer.innerHTML = '<div style="color:var(--text-muted);font-style:italic;">Select a packet above to inspect protocol layers & fields</div>';
        hexContainer.innerHTML = '<div style="color:var(--text-muted);font-style:italic;">Hex dump preview</div>';
        return;
      }

      const meta = pkt.meta || {};
      const proto = pkt.protocol;

      // Determine Physical Medium & Protocol Labels
      let mediumName = 'Unknown';
      if (proto === 'lora') mediumName = `Sub-1GHz LoRa RF (${meta.frequency ? (meta.frequency / 1e6).toFixed(1) + ' MHz' : '868.0 MHz'})`;
      else if (proto === 'espnow') mediumName = '2.4 GHz 802.11 Wi-Fi Direct (ESP-NOW)';
      else if (proto === 'zigbee') mediumName = '2.4 GHz IEEE 802.15.4 Mesh (Zigbee)';
      else if (proto === 'can') mediumName = `CAN 2.0B ISO 11898-2 Differential Bus (${meta.baudRate ? Math.round(meta.baudRate / 1000) + ' kbps' : '500 kbps'})`;
      else if (proto === 'ethernet') mediumName = meta.medium || 'IEEE 802.3 Ethernet (100BASE-TX / 1000BASE-T)';
      else if (proto === 'mqtt') mediumName = 'MQTT v3.1.1 over TCP / WebSocket';
      else if (proto === 'http') mediumName = 'HTTP/1.1 over TCP';
      else if (proto === 'coap') mediumName = 'CoAP (RFC 7252) over UDP (Port ' + (meta.port || 5683) + ')';
      else if (proto === 'ws') mediumName = 'WebSocket RFC 6455 over TCP (Port ' + (meta.port || 81) + ')';
      else if (proto === 'ble') mediumName = 'Bluetooth 5.0 Low Energy (2.4 GHz GFSK)';
      else if (proto === 'gsm') mediumName = 'Cellular Radio (2G GSM / 4G LTE / 5G NR)';
      else if (proto === 'uart') mediumName = meta.medium || 'Asynchronous Serial TTL (UART 8-N-1)';

      // 1. Build Dissector Tree HTML
      let treeHtml = '';

      // Layer 1: Frame Summary
      treeHtml += `
        <details class="packet-tree-section" open>
          <summary>Frame #${pkt.id}: ${pkt.len} bytes (${pkt.len * 8} bits) on wire</summary>
          <div class="packet-tree-body">
            <div class="packet-tree-field"><span class="packet-tree-key">Simulated Time:</span><span class="packet-tree-val">+${(pkt.simTime / 1000).toFixed(3)}s</span></div>
            <div class="packet-tree-field"><span class="packet-tree-key">Arrival Time:</span><span class="packet-tree-val">${new Date(pkt.timestamp).toLocaleTimeString()}.${String(pkt.timestamp % 1000).padStart(3, '0')}</span></div>
            <div class="packet-tree-field"><span class="packet-tree-key">Physical Layer:</span><span class="packet-tree-val">${mediumName}</span></div>
            <div class="packet-tree-field"><span class="packet-tree-key">Frame Status:</span><span class="packet-tree-val" style="color:${pkt.status === 'OK' ? '#4caf50' : '#f44336'};">${pkt.status}</span></div>
          </div>
        </details>
      `;

      // Layer 2: Protocol Layer
      let protoDetails = '';
      if (proto === 'lora') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">Spreading Factor:</span><span class="packet-tree-val">SF${meta.sf || 7} (Chip rate: ${1 << (meta.sf || 7)} chips/symbol)</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Bandwidth:</span><span class="packet-tree-val">${meta.bw ? (meta.bw / 1000) + ' kHz' : '125 kHz'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Coding Rate:</span><span class="packet-tree-val">4/${meta.cr || 5}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">RSSI:</span><span class="packet-tree-val">${meta.rssi != null ? meta.rssi : -65} dBm</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">SNR:</span><span class="packet-tree-val">${meta.snr != null ? '+' + meta.snr + ' dB' : '+9.2 dB'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">CRC Check:</span><span class="packet-tree-val" style="color:#4caf50;">VALID</span></div>
        `;
      } else if (proto === 'can') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">CAN Identifier:</span><span class="packet-tree-val">${meta.idHex || ('0x' + (meta.id || 0).toString(16).toUpperCase())} (${meta.id != null ? meta.id : 0})</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Frame Format:</span><span class="packet-tree-val">${meta.ext ? 'Extended (29-bit ID)' : 'Standard (11-bit ID)'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">DLC (Data Length):</span><span class="packet-tree-val">${meta.len != null ? meta.len : pkt.len} bytes</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">RTR:</span><span class="packet-tree-val">${meta.rtr ? 'Remote Transmission Request' : 'Data Frame'}</span></div>
        `;
      } else if (proto === 'espnow') {
        const ch = Number(meta.channel) || 1;
        const freqMhz = 2407 + ch * 5;
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">Transmitter MAC:</span><span class="packet-tree-val">${pkt.from}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Destination MAC:</span><span class="packet-tree-val">${pkt.to}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Frame Type:</span><span class="packet-tree-val">${pkt.to === 'FF:FF:FF:FF:FF:FF' ? 'Broadcast Action Frame' : 'Unicast Management Action Frame'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Channel:</span><span class="packet-tree-val">${ch} (${(freqMhz / 1000).toFixed(3)} GHz)</span></div>
        `;
      } else if (proto === 'zigbee') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">PAN Identifier:</span><span class="packet-tree-val">${meta.panId != null ? '0x' + Number(meta.panId).toString(16).toUpperCase() : '0x1234'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Source Node:</span><span class="packet-tree-val">${pkt.from}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Destination Node:</span><span class="packet-tree-val">${pkt.to}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">802.15.4 Channel:</span><span class="packet-tree-val">${meta.channel || 11} (${(2405 + ((Number(meta.channel) || 11) - 11) * 5) / 1000} GHz)</span></div>
        `;
      } else if (proto === 'ethernet') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">Source Host:</span><span class="packet-tree-val">${pkt.from}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Destination Host:</span><span class="packet-tree-val">${pkt.to}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Transport:</span><span class="packet-tree-val">${meta.method || 'TCP/IP'}</span></div>
          ${meta.path ? `<div class="packet-tree-field"><span class="packet-tree-key">HTTP Request:</span><span class="packet-tree-val">${meta.method || 'GET'} ${meta.path}</span></div>` : ''}
        `;
      } else if (proto === 'mqtt') {
        const qosVal = meta.qos != null ? Number(meta.qos) : 0;
        const qosLabel = qosVal === 2 ? '2 (Exactly once)' : qosVal === 1 ? '1 (At least once)' : '0 (At most once delivery)';
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">Message Type:</span><span class="packet-tree-val">${meta.type || 'PUBLISH'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Topic Name:</span><span class="packet-tree-val" style="color:#00e5ff;">${meta.topic || 'unknown'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">QoS Level:</span><span class="packet-tree-val">${qosLabel}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Retain:</span><span class="packet-tree-val">${meta.retain ? 'true' : 'false'}</span></div>
        `;
      } else if (proto === 'coap') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">CoAP Method:</span><span class="packet-tree-val">${meta.method || 'GET'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">URI Path:</span><span class="packet-tree-val" style="color:#00e5ff;">${meta.path || '/'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Response Code:</span><span class="packet-tree-val">${meta.code != null ? meta.code : 69}</span></div>
        `;
      } else if (proto === 'http') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">HTTP Method:</span><span class="packet-tree-val">${meta.method || 'GET'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Request URI:</span><span class="packet-tree-val">${meta.path || meta.url || '/'}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Response Code:</span><span class="packet-tree-val">${meta.code || meta.status || 200}</span></div>
        `;
      } else if (proto === 'ws') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">WebSocket Port:</span><span class="packet-tree-val">${meta.port || 81}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Client Index:</span><span class="packet-tree-val">#${meta.clientNum ?? 0}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Opcode / Type:</span><span class="packet-tree-val">TEXT (0x1)</span></div>
        `;
      } else if (proto === 'ble') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">Event Type:</span><span class="packet-tree-val">${meta.type || 'ADV_IND'}</span></div>
          ${meta.uuid ? `<div class="packet-tree-field"><span class="packet-tree-key">UUID:</span><span class="packet-tree-val" style="color:#00e5ff;">${meta.uuid}</span></div>` : ''}
          ${meta.deviceName ? `<div class="packet-tree-field"><span class="packet-tree-key">Device Name:</span><span class="packet-tree-val">${meta.deviceName}</span></div>` : ''}
        `;
      } else if (proto === 'gsm') {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">Cellular Service:</span><span class="packet-tree-val" style="color:#e67e22;font-weight:bold;">${(meta.type || 'DATA').toUpperCase()}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Originating Station:</span><span class="packet-tree-val">${pkt.from}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Destination Station:</span><span class="packet-tree-val">${pkt.to}</span></div>
          ${meta.recipient ? `<div class="packet-tree-field"><span class="packet-tree-key">Recipient Phone:</span><span class="packet-tree-val" style="color:#00e5ff;">${meta.recipient}</span></div>` : ''}
          ${meta.text ? `<div class="packet-tree-field"><span class="packet-tree-key">SMS Content:</span><span class="packet-tree-val">"${meta.text}"</span></div>` : ''}
          ${meta.code ? `<div class="packet-tree-field"><span class="packet-tree-key">USSD Code:</span><span class="packet-tree-val" style="color:#f1c40f;">${meta.code}</span></div>` : ''}
          ${meta.action ? `<div class="packet-tree-field"><span class="packet-tree-key">Voice Action:</span><span class="packet-tree-val">${String(meta.action).toUpperCase()}</span></div>` : ''}
          ${meta.topic ? `<div class="packet-tree-field"><span class="packet-tree-key">MQTT Topic:</span><span class="packet-tree-val" style="color:#00e5ff;">${meta.topic}</span></div>` : ''}
          ${meta.url ? `<div class="packet-tree-field"><span class="packet-tree-key">HTTP URL:</span><span class="packet-tree-val">${meta.url}</span></div>` : ''}
          <div class="packet-tree-field"><span class="packet-tree-key">Network Status:</span><span class="packet-tree-val" style="color:#4caf50;">REGISTERED</span></div>
        `;
      } else {
        protoDetails = `
          <div class="packet-tree-field"><span class="packet-tree-key">Source Pin:</span><span class="packet-tree-val">${pkt.from}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Destination Pin:</span><span class="packet-tree-val">${pkt.to}</span></div>
          <div class="packet-tree-field"><span class="packet-tree-key">Baud Rate:</span><span class="packet-tree-val">${meta.baudRate || 115200} bps</span></div>
        `;
      }

      treeHtml += `
        <details class="packet-tree-section" open>
          <summary>${proto.toUpperCase()} Protocol Header & Addressing</summary>
          <div class="packet-tree-body">
            <div class="packet-tree-field"><span class="packet-tree-key">Source:</span><span class="packet-tree-val">${this._escapeHtml(pkt.from)}</span></div>
            <div class="packet-tree-field"><span class="packet-tree-key">Destination:</span><span class="packet-tree-val">${this._escapeHtml(pkt.to)}</span></div>
            ${protoDetails}
          </div>
        </details>
      `;

      // Layer 3: Payload & Data
      treeHtml += `
        <details class="packet-tree-section" open>
          <summary>Data / Payload (${pkt.len} bytes)</summary>
          <div class="packet-tree-body">
            <div class="packet-tree-field"><span class="packet-tree-key">Data Length:</span><span class="packet-tree-val">${pkt.len} bytes</span></div>
            <div class="packet-tree-field"><span class="packet-tree-key">Text Content:</span><span class="packet-tree-val" style="color:#7ee787;">${this._escapeHtml(pkt.payload || '<empty>')}</span></div>
          </div>
        </details>
      `;

      treeContainer.innerHTML = treeHtml;

      // 2. Build Hex Dump HTML
      const bytes = Array.isArray(pkt.rawBytes) ? pkt.rawBytes : [];
      if (bytes.length === 0) {
        hexContainer.innerHTML = '<div style="color:var(--text-muted);font-style:italic;">No payload bytes in packet</div>';
        return;
      }

      let hexHtml = '<div style="color:var(--text-muted);margin-bottom:6px;font-size:10px;text-transform:uppercase;letter-spacing:0.5px;">Offset   00 01 02 03 04 05 06 07  08 09 0A 0B 0C 0D 0E 0F   ASCII</div>';
      for (let i = 0; i < bytes.length; i += 16) {
        const chunk = bytes.slice(i, i + 16);
        const offsetHex = i.toString(16).toUpperCase().padStart(4, '0');

        let hexParts = [];
        let asciiParts = [];

        for (let j = 0; j < 16; j++) {
          if (j < chunk.length) {
            const b = chunk[j];
            hexParts.push(b.toString(16).toUpperCase().padStart(2, '0'));
            // printable ASCII?
            if (b >= 32 && b <= 126) asciiParts.push(String.fromCharCode(b));
            else asciiParts.push('·');
          } else {
            hexParts.push('  ');
          }
          if (j === 7) hexParts.push(' ');
        }

        hexHtml += `
          <div class="hex-dump-line">
            <span class="hex-dump-offset">${offsetHex}</span>
            <span class="hex-dump-bytes">${hexParts.join(' ')}</span>
            <span class="hex-dump-ascii">${this._escapeHtml(asciiParts.join(''))}</span>
          </div>
        `;
      }

      hexContainer.innerHTML = hexHtml;
    }

    /**
     * Export all captured packets into a standard binary libpcap (.pcap) file
     * Opens natively in Wireshark with Ethernet/IP/UDP encapsulation and exact timestamps!
     */
    exportPCAP() {
      if (!this.packets.length) {
        if (typeof alert === 'function') alert('No packets captured to export.');
        return;
      }

      const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
      const pcapPackets = [];
      let totalDataBytes = 0;

      for (const pkt of this.packets) {
        // Extract raw payload bytes
        let payloadBytes = [];
        if (pkt.rawBytes && Array.isArray(pkt.rawBytes)) {
          payloadBytes = pkt.rawBytes;
        } else if (encoder && typeof pkt.payload === 'string') {
          payloadBytes = Array.from(encoder.encode(pkt.payload));
        } else {
          const str = String(pkt.payload || '');
          for (let i = 0; i < str.length; i++) payloadBytes.push(str.charCodeAt(i) & 0xFF);
        }

        // Ethernet MAC & IPv4 host mapping (handles both numeric board indexes and string device IDs)
        const _hostOctet = (ref) => {
          if (ref === null || ref === undefined || ref === 'all') return 0xFF;
          if (typeof ref === 'number' && Number.isFinite(ref)) return Math.max(1, (ref + 1) & 0xFF);
          const s = String(ref).trim();
          if (/^\d+$/.test(s)) return Math.max(1, (Number(s) + 1) & 0xFF);
          let h = 0;
          for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) & 0xFFFF;
          return 10 + (h % 240);
        };
        const fromOctet = _hostOctet(pkt.fromBoard);
        const isBroadcast = pkt.toBoard === 'all' || pkt.toBoard === 0xFF || pkt.to === 'Broadcast' || pkt.to === 'all';
        const toOctet = isBroadcast ? 0xFF : _hostOctet(pkt.toBoard);

        const srcMac = [0x02, 0x00, 0x00, 0x00, 0x00, fromOctet & 0xFF];
        const dstMac = isBroadcast
          ? [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]
          : [0x02, 0x00, 0x00, 0x00, 0x00, toOctet & 0xFF];

        // IPv4 Header configuration
        const srcIp = [192, 168, 4, fromOctet & 0xFF];
        const dstIp = isBroadcast
          ? [255, 255, 255, 255]
          : [192, 168, 4, toOctet & 0xFF];

        // Port mapping for native Wireshark dissection
        let srcPort = 19800;
        let dstPort = 19800;
        const proto = String(pkt.protocol || 'uart').toLowerCase();
        if (proto === 'mqtt') { srcPort = 1883; dstPort = 1883; }
        else if (proto === 'http') { srcPort = 80; dstPort = 80; }
        else if (proto === 'ws') { srcPort = 81; dstPort = 81; }
        else if (proto === 'ble') { srcPort = 9999; dstPort = 9999; }
        else if (proto === 'coap') { srcPort = 5683; dstPort = 5683; }
        else if (proto === 'can') { srcPort = 29536; dstPort = 29536; }
        else if (proto === 'lora') { srcPort = 1700; dstPort = 1700; }
        else if (proto === 'espnow') { srcPort = 1888; dstPort = 1888; }
        else if (proto === 'zigbee') { srcPort = 17754; dstPort = 17754; }

        const udpLen = 8 + payloadBytes.length;
        const ipTotalLen = 20 + udpLen;

        // IPv4 Header (20 bytes)
        const ipHdr = [
          0x45, 0x00,                                 // Version 4, IHL 5, ToS 0
          (ipTotalLen >> 8) & 0xFF, ipTotalLen & 0xFF,// Total length
          (pkt.id >> 8) & 0xFF, pkt.id & 0xFF,       // Identification
          0x00, 0x00,                                 // Flags & Fragment offset
          64, 17,                                     // TTL 64, Protocol 17 (UDP)
          0x00, 0x00,                                 // Checksum (calculated below)
          srcIp[0], srcIp[1], srcIp[2], srcIp[3],     // Source IP
          dstIp[0], dstIp[1], dstIp[2], dstIp[3]      // Destination IP
        ];

        // Compute 16-bit one's complement IPv4 header checksum
        let sum = 0;
        for (let i = 0; i < 20; i += 2) {
          sum += (ipHdr[i] << 8) + ipHdr[i + 1];
        }
        while (sum >> 16) {
          sum = (sum & 0xFFFF) + (sum >> 16);
        }
        const chk = (~sum) & 0xFFFF;
        ipHdr[10] = (chk >> 8) & 0xFF;
        ipHdr[11] = chk & 0xFF;

        // UDP Header (8 bytes)
        const udpHdr = [
          (srcPort >> 8) & 0xFF, srcPort & 0xFF,
          (dstPort >> 8) & 0xFF, dstPort & 0xFF,
          (udpLen >> 8) & 0xFF, udpLen & 0xFF,
          0x00, 0x00 // Checksum optional
        ];

        // Complete Ethernet Frame = 14 (Ethernet) + 20 (IP) + 8 (UDP) + payload
        const frame = [
          ...dstMac, ...srcMac, 0x08, 0x00,
          ...ipHdr,
          ...udpHdr,
          ...payloadBytes
        ];

        const ts = pkt.timestamp || Date.now();
        const tsSec = Math.floor(ts / 1000);
        const tsUsec = ((ts % 1000) * 1000) + (pkt.id % 1000);

        pcapPackets.push({
          sec: tsSec,
          usec: tsUsec,
          len: frame.length,
          data: frame,
        });
        totalDataBytes += (16 + frame.length);
      }

      // Build PCAP binary
      const globalHeaderLen = 24;
      const buffer = new ArrayBuffer(globalHeaderLen + totalDataBytes);
      const view = new DataView(buffer);

      // Global Header: magic 0xa1b2c3d4, v2.4, snaplen 65535, LINKTYPE_ETHERNET = 1
      view.setUint32(0, 0xa1b2c3d4, true);
      view.setUint16(4, 2, true);
      view.setUint16(6, 4, true);
      view.setInt32(8, 0, true);
      view.setUint32(12, 0, true);
      view.setUint32(16, 65535, true);
      view.setUint32(20, 1, true); // Ethernet

      // Write Packet Records
      let offset = globalHeaderLen;
      for (const p of pcapPackets) {
        view.setUint32(offset, p.sec, true);
        view.setUint32(offset + 4, p.usec, true);
        view.setUint32(offset + 8, p.len, true);
        view.setUint32(offset + 12, p.len, true);
        offset += 16;

        const u8 = new Uint8Array(buffer, offset, p.len);
        u8.set(p.data);
        offset += p.len;
      }

      const blob = new Blob([buffer], { type: 'application/vnd.tcpdump.pcap' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ardusim_network_capture_${Date.now()}.pcap`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    /**
     * Bind UI event handlers for the Packet Monitor bottom pane
     */
    initUI() {
      if (this._uiInitialized || typeof document === 'undefined') return;
      this._uiInitialized = true;

      const protoSelect = document.getElementById('packet-filter-protocol');
      const searchInput = document.getElementById('packet-filter-search');
      const clearBtn = document.getElementById('btn-clear-packets');
      const exportJsonBtn = document.getElementById('btn-export-packets');
      const exportPcapBtn = document.getElementById('btn-export-pcap');
      const autoscrollCb = document.getElementById('packet-autoscroll');
      const inspectorBtn = document.getElementById('btn-toggle-inspector');

      if (protoSelect) {
        protoSelect.addEventListener('change', (e) => {
          this._filterProtocol = e.target.value;
          this._renderUI();
        });
      }

      if (searchInput) {
        searchInput.addEventListener('input', (e) => {
          this._searchFilter = e.target.value;
          this._renderUI();
        });
      }

      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          this.reset();
        });
      }

      if (exportJsonBtn) {
        exportJsonBtn.addEventListener('click', () => {
          this.exportJSON();
        });
      }

      if (exportPcapBtn) {
        exportPcapBtn.addEventListener('click', () => {
          this.exportPCAP();
        });
      }

      if (autoscrollCb) {
        autoscrollCb.addEventListener('change', (e) => {
          this._autoscroll = e.target.checked;
        });
      }

      if (inspectorBtn) {
        inspectorBtn.addEventListener('click', () => {
          this.toggleInspector();
        });
      }

      // Keyboard navigation (ArrowUp / ArrowDown) across packets
      const container = document.getElementById('packet-log-container');
      if (container) {
        container.setAttribute('tabindex', '0');
        container.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const filtered = this.getPackets();
            if (!filtered.length) return;

            let idx = filtered.findIndex(p => p.id === this.selectedPacketId);
            if (e.key === 'ArrowDown') {
              idx = idx < filtered.length - 1 ? idx + 1 : 0;
            } else {
              idx = idx > 0 ? idx - 1 : filtered.length - 1;
            }
            this.selectPacket(filtered[idx].id);

            const row = container.querySelector(`[data-id="${filtered[idx].id}"]`);
            if (row && typeof row.scrollIntoView === 'function') {
              row.scrollIntoView({ block: 'nearest' });
            }
          }
        });
      }
    }

    toggleInspector() {
      this._showInspector = !this._showInspector;
      const pane = document.getElementById('packet-inspector-pane');
      const btn = document.getElementById('btn-toggle-inspector');
      if (pane) {
        pane.style.display = this._showInspector ? 'flex' : 'none';
      }
      if (btn) {
        btn.textContent = `Inspector: ${this._showInspector ? 'ON' : 'OFF'}`;
      }
    }

    _formatTime(ms) {
      const s = (ms / 1000).toFixed(2);
      return `+${s}s`;
    }

    _escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    _appendPacketToUI(entry) {
      if (typeof document === 'undefined') return;
      const container = document.getElementById('packet-log-container');
      const badge = document.getElementById('packet-count-badge');
      if (badge) badge.textContent = `${this.packets.length} pkts`;
      if (!container) return;

      const f = this._filterProtocol;
      if (f !== 'all' && entry.protocol !== f) return;

      if (this._searchFilter) {
        const s = this._searchFilter.trim().toLowerCase();
        const pStr = String(entry.payload || '').toLowerCase();
        const fromStr = String(entry.from || '').toLowerCase();
        const toStr = String(entry.to || '').toLowerCase();
        const protoStr = String(entry.protocol || '').toLowerCase();
        if (!pStr.includes(s) && !fromStr.includes(s) && !toStr.includes(s) && !protoStr.includes(s)) return;
      }

      // If placeholder text exists, remove it
      if (container.children.length === 1 && container.children[0].textContent.includes('Listening on multi-board')) {
        container.innerHTML = '';
      }

      const row = document.createElement('div');
      row.className = 'packet-row';
      row.dataset.id = String(entry.id);
      if (this.selectedPacketId === entry.id) {
        row.classList.add('selected');
      }

      const protoColors = {
        uart: '#00e676',
        espnow: '#00e5ff',
        lora: '#ffa726',
        zigbee: '#b388ff',
        ethernet: '#00b0ff',
        can: '#ff9100',
        mqtt: '#ff4081',
        http: '#7c4dff',
        coap: '#00bfa5',
        ws: '#00b4d8',
        ble: '#2979ff',
        gsm: '#e67e22',
      };
      const color = protoColors[entry.protocol] || '#888';

      row.innerHTML = `
        <span style="color:var(--text-muted);width:38px;padding-left:6px;font-size:10px;">#${entry.id}</span>
        <span style="color:var(--text-muted);width:62px;">${this._formatTime(entry.simTime)}</span>
        <span style="width:72px;"><span class="packet-proto-badge" style="background:${color}22;color:${color};border:1px solid ${color}66;">${entry.protocol}</span></span>
        <span style="color:var(--text);font-weight:600;width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${this._escapeHtml(entry.from)}">${this._escapeHtml(entry.from)}</span>
        <span style="color:var(--text);font-weight:600;width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${this._escapeHtml(entry.to)}">${this._escapeHtml(entry.to)}</span>
        <span style="color:var(--text-muted);width:48px;font-size:10px;">${entry.len}B</span>
        <span style="color:var(--text);flex:1;min-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${this._escapeHtml(entry.payload)}">${this._escapeHtml(entry.payload)}</span>
        <span style="width:55px;text-align:right;padding-right:8px;color:${entry.status === 'OK' ? '#4caf50' : '#f44336'};font-size:10px;font-weight:bold;">${entry.status}</span>
      `;

      row.addEventListener('click', () => {
        this.selectPacket(entry.id);
      });

      container.appendChild(row);

      if (this._autoscroll) {
        container.scrollTop = container.scrollHeight;
      }
    }

    _renderUI() {
      if (typeof document === 'undefined') return;
      const container = document.getElementById('packet-log-container');
      const badge = document.getElementById('packet-count-badge');
      if (badge) badge.textContent = `${this.packets.length} pkts`;
      if (!container) return;

      container.innerHTML = '';
      const filtered = this.getPackets();
      if (filtered.length === 0) {
        container.innerHTML = '<div style="color:var(--text-muted);font-style:italic;padding:12px;">No packets matching filter (Listening on multi-board bus)...</div>';
        this.renderInspector(null);
        return;
      }

      filtered.forEach(p => this._appendPacketToUI(p));

      // Re-render inspector for selected packet
      const selected = this.packets.find(p => p.id === this.selectedPacketId) || filtered[filtered.length - 1];
      if (selected) {
        this.selectPacket(selected.id);
      }
    }

    exportJSON() {
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(this.packets, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', `ardusim_network_packets_${Date.now()}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    }
  }

  const singleton = new NetworkPacketBus();

  function NetworkPacketBusWrapper() {
    return singleton;
  }
  NetworkPacketBusWrapper.prototype = NetworkPacketBus.prototype;
  Object.setPrototypeOf(NetworkPacketBusWrapper, singleton);

  for (const key of Object.getOwnPropertyNames(NetworkPacketBus.prototype)) {
    if (key !== 'constructor' && typeof singleton[key] === 'function') {
      NetworkPacketBusWrapper[key] = singleton[key].bind(singleton);
    }
  }

  Object.defineProperty(NetworkPacketBusWrapper, 'packets', {
    get() { return singleton.packets; },
    set(v) { singleton.packets = v; }
  });
  Object.defineProperty(NetworkPacketBusWrapper, 'maxPackets', {
    get() { return singleton.maxPackets; },
    set(v) { singleton.maxPackets = v; }
  });
  Object.defineProperty(NetworkPacketBusWrapper, 'selectedPacketId', {
    get() { return singleton.selectedPacketId; },
    set(v) { singleton.selectedPacketId = v; }
  });

  if (global) global.NetworkPacketBus = NetworkPacketBusWrapper;
  return NetworkPacketBusWrapper;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
