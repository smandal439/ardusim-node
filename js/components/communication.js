'use strict';

defComp({
  id: 'wifi_module',
  name: 'Wi-Fi Hotspot',
  category: 'Communication',
  icon: '\u{1f4f6}',
  desc: 'Simulated Wi-Fi Access Point with RSSI calculation, client tracking, and real-time status indicators.',
  search: 'wifi hotspot wireless router access point internet network',
  width: 80,
  height: 80,

  defaultProps: {
    ssid: 'ArduSim_Network',
    password: 'password123',
    channel: 6,
    ipAddress: '192.168.4.1',
    txPower: 20, // dBm
    security: 'WPA2-PSK',
    hidden: false,
  },

  interactive: [
    { field: 'ssid', label: 'Wi-Fi SSID', type: 'text' },
    { field: 'password', label: 'Password', type: 'text' },
    { field: 'channel', label: 'Channel', type: 'number', min: 1, max: 13, step: 1 },
    { field: 'security', label: 'Security', type: 'select', options: [{ value: 'WPA2-PSK', label: 'WPA2-PSK' }, { value: 'OPEN', label: 'OPEN' }] },
    { field: 'ipAddress', label: 'Gateway IP', type: 'text' },
    { field: 'txPower', label: 'TX Power dBm', type: 'number', min: 0, max: 20, step: 1 },
    { field: 'hidden', label: 'Hide SSID', type: 'boolean' },
  ],

  pins: [
    { id: 'WAN', label: 'WAN', type: 'signal', x: 40, y: 80, side: 'bottom' },
  ],

  step(inst, sim) {
    if (!window._wifiBus) {
      window._wifiBus = {
        hotspots: {},
        // Calculates signal strength (RSSI in dBm) based on physical distance on canvas
        getSignalStrength(hotspotId, clientX, clientY) {
          const ap = this.hotspots[hotspotId];
          if (!ap || !ap.active) return -100;
          const dx = (ap.x + ap.width / 2) - clientX;
          const dy = (ap.y + ap.height / 2) - clientY;
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
          const p0 = (ap.txPower <= 0 ? ap.txPower : ap.txPower - 50);
          const rssi = p0 - (20 * Math.log10(dist / 10)); // Log-distance path loss
          return Math.max(-95, Math.min(-30, Math.round(rssi)));
        }
      };
    }

    const isRunning = !!(sim && sim.isRunning);

    if (isRunning) {
      if (!inst._state) {
        inst._state = {
          clients: new Map(),
          lastTxTime: 0,
        };
      }

      window._wifiBus.hotspots[inst.id] = {
        id: inst.id,
        ssid: inst.props.ssid || 'ArduSim_Network',
        password: inst.props.password || '',
        channel: inst.props.channel || 6,
        security: inst.props.security || 'WPA2-PSK',
        ipAddress: inst.props.ipAddress || '192.168.4.1',
        txPower: inst.props.txPower ?? 20,
        hidden: !!inst.props.hidden,
        active: true,
        x: inst.x,
        y: inst.y,
        width: inst.width || 80,
        height: inst.height || 80,
        clients: inst._state.clients,
        // Call this when data packets are transmitted to trigger flash animation
        triggerTx() {
          if (inst._state) inst._state.lastTxTime = Date.now();
        },
        simulator: sim,
      };
    } else {
      delete window._wifiBus.hotspots[inst.id];
      if (inst._state) inst._state.clients.clear();
    }
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const w = inst.width || 80;
    const h = inst.height || 80;
    const ssid = inst.props.ssid || 'ArduSim_Network';
    const isRunning = !!(sim && sim.isRunning);
    const state = inst._state || { clients: new Map(), lastTxTime: 0 };
    const clientCount = state.clients ? state.clients.size : 0;
    const isTxActive = isRunning && (Date.now() - state.lastTxTime < 150);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // --- Drop Shadow ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    drawRR(4, 6, w - 2, h - 2, 8);
    ctx.fill();

    // --- Main Housing Gradient ---
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#232b38');
    bgGrad.addColorStop(0.4, '#18202c');
    bgGrad.addColorStop(1, '#0f141d');
    ctx.fillStyle = bgGrad;
    drawRR(2, 4, w - 4, h - 6, 8);
    ctx.fill();

    // Outer Bezel Ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    drawRR(2, 4, w - 4, h - 6, 8);
    ctx.stroke();

    // --- OLED Screen Glass ---
    ctx.fillStyle = '#0a0d14';
    drawRR(8, 26, w - 16, 32, 4);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0, 210, 255, 0.25)' : 'rgba(255, 255, 255, 0.05)';
    ctx.stroke();

    // --- Dual Tilted Antennas ---
    const drawAntenna = (ax, ay, angle) => {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.strokeStyle = '#3a4659';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -14);
      ctx.stroke();
      ctx.fillStyle = '#607088';
      ctx.beginPath();
      ctx.arc(0, -14, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    drawAntenna(18, 10, -0.2);
    drawAntenna(w - 18, 10, 0.2);

    // --- Animated Wi-Fi Signal Waves ---
    if (isRunning) {
      const now = Date.now();
      const wavePhase = (now % 1200) / 1200;

      ctx.lineWidth = 1.8;
      for (let i = 0; i < 3; i++) {
        const opacity = Math.max(0, 1 - ((wavePhase + i * 0.33) % 1));
        const radius = 4 + (((wavePhase + i * 0.33) % 1) * 12);

        ctx.strokeStyle = `rgba(0, 212, 255, ${opacity * 0.85})`;
        ctx.beginPath();
        ctx.arc(w / 2, 10, radius, -Math.PI * 0.75, -Math.PI * 0.25);
        ctx.stroke();
      }
    }

    // --- LED Status Lights (PWR, LINK, TX) ---
    // Power LED (Green)
    ctx.fillStyle = isRunning ? '#2ecc71' : '#333a42';
    ctx.beginPath(); ctx.arc(14, 18, 2, 0, Math.PI * 2); ctx.fill();

    // Link/Wi-Fi LED (Cyan)
    ctx.fillStyle = isRunning ? '#00d2ff' : '#333a42';
    ctx.beginPath(); ctx.arc(22, 18, 2, 0, Math.PI * 2); ctx.fill();

    // Activity/TX LED (Amber)
    ctx.fillStyle = isTxActive ? '#f39c12' : '#333a42';
    ctx.beginPath(); ctx.arc(30, 18, 2, 0, Math.PI * 2); ctx.fill();

    if (isRunning) {
      ctx.fillStyle = 'rgba(0, 210, 255, 0.3)';
      ctx.beginPath(); ctx.arc(22, 18, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    // --- Client Count / Status Badge ---
    if (isRunning && clientCount > 0) {
      ctx.fillStyle = '#2ecc71';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${clientCount} dev`, w - 10, 20);
    } else if (inst.props.hidden) {
      ctx.fillStyle = '#e74c3c';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('HIDDEN', w - 10, 20);
    }

    // --- OLED Screen Display Content ---
    // SSID
    if (inst.props.hidden && !isRunning) {
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022', w / 2, 40);
    } else {
      ctx.fillStyle = isRunning ? '#00d2ff' : 'rgba(255,255,255,0.3)';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      const displaySsid = ssid.length > 10 ? ssid.slice(0, 9) + '\u2026' : ssid;
      ctx.fillText(displaySsid, w / 2, 40);
    }

    // IP Address / Status
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = '8px monospace';
    const subtext = isRunning ? (inst.props.ipAddress || '192.168.4.1') : 'OFFLINE';
    ctx.fillText(subtext, w / 2, 51);

    // --- Bottom Channel & Security Spec ---
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.font = '7px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`CH:${inst.props.channel || 6} \u2022 ${inst.props.security || 'WPA2'}`, w / 2, 68);

    ctx.restore();
  },
});


// LoRa Module Component — RFM95W / SX1276 based LoRa transceiver

defComp({
  id: 'lora_module',
  name: 'LoRa Module',
  category: 'Communication',
  icon: '\u{1F4E1}',
  desc: 'SX1276 / RFM95W LoRa long-range wireless transceiver. Simulates RF parameter matching, Time-on-Air (ToA) calculation, RSSI/SNR path-loss, and SPI bus interface.',
  search: 'lora rfm95 sx1276 long range wireless radio frequency spi',
  width: 80,
  height: 98,

  defaultProps: {
    frequency: 868000000,
    spreadingFactor: 7,
    bandwidth: 125000,
    codingRate: 5, // 5 = 4/5, 6 = 4/6, 7 = 4/7, 8 = 4/8
    txPower: 14,
    syncWord: 0x12,
    crcEnabled: true,
    preambleLen: 8,
    payloadLen: 16,
  },

  interactive: [
    {
      field: 'frequency', label: 'Frequency Band', type: 'select',
      options: [
        { value: 433000000, label: '433 MHz (Asia/EU)' },
        { value: 868000000, label: '868 MHz (Europe)' },
        { value: 915000000, label: '915 MHz (US/AU)' },
        { value: 923000000, label: '923 MHz (Asia)' },
      ],
    },
    {
      field: 'spreadingFactor', label: 'Spreading Factor', type: 'select',
      options: [
        { value: 6, label: 'SF6  (Fast, Short Range)' },
        { value: 7, label: 'SF7  (Default)' },
        { value: 8, label: 'SF8' },
        { value: 9, label: 'SF9' },
        { value: 10, label: 'SF10' },
        { value: 11, label: 'SF11' },
        { value: 12, label: 'SF12 (Slow, Max Range)' },
      ],
    },
    {
      field: 'bandwidth', label: 'Bandwidth', type: 'select',
      options: [
        { value: 7800, label: '7.8 kHz' },
        { value: 15600, label: '15.6 kHz' },
        { value: 31250, label: '31.25 kHz' },
        { value: 62500, label: '62.5 kHz' },
        { value: 125000, label: '125 kHz (Default)' },
        { value: 250000, label: '250 kHz' },
        { value: 500000, label: '500 kHz' },
      ],
    },
    {
      field: 'codingRate', label: 'Coding Rate', type: 'select',
      options: [
        { value: 5, label: '4/5 (Min Overhead)' },
        { value: 6, label: '4/6' },
        { value: 7, label: '4/7' },
        { value: 8, label: '4/8 (Max Redundancy)' },
      ],
    },
    { field: 'txPower', label: 'TX Power (dBm)', type: 'number', min: 2, max: 20, step: 1 },
    { field: 'syncWord', label: 'Sync Word (0x)', type: 'number', min: 0, max: 255, step: 1 },
    { field: 'payloadLen', label: 'Simulated Payload (Bytes)', type: 'number', min: 1, max: 255, step: 1 },
    { field: 'crcEnabled', label: 'CRC Enabled', type: 'boolean' },
  ],

  // Hardware Interface Header Pins along the bottom edge
  pins: [
    { id: '3V3', label: '3V3', type: 'power', x: 8, y: 98, side: 'bottom' },
    { id: 'GND', label: 'GND', type: 'gnd', x: 18, y: 98, side: 'bottom' },
    { id: 'SCK', label: 'SCK', type: 'signal', x: 28, y: 98, side: 'bottom' },
    { id: 'MISO', label: 'MISO', type: 'signal', x: 38, y: 98, side: 'bottom' },
    { id: 'MOSI', label: 'MOSI', type: 'signal', x: 48, y: 98, side: 'bottom' },
    { id: 'NSS', label: 'NSS', type: 'signal', x: 58, y: 98, side: 'bottom' },
    { id: 'DIO0', label: 'DIO0', type: 'digital', x: 68, y: 98, side: 'bottom' },
    { id: 'RST', label: 'RST', type: 'signal', x: 78, y: 98, side: 'bottom' },
  ],

  step(inst, sim) {
    if (!window._loraBus) {
      window._loraBus = { nodes: {} };
    }

    // Ensure transmitPacket is always available on the bus (library may have
    // created the bus first without it).
    if (!window._loraBus.transmitPacket) {
      window._loraBus.transmitPacket = function (senderId, payloadHex) {
        const sender = this.nodes[senderId];
        if (!sender || !sender.active) return;

        sender.lastTxTime = Date.now();
        sender.txCount = (sender.txCount || 0) + 1;

        Object.values(this.nodes).forEach((target) => {
          if (target.id === senderId || !target.active) return;

          const freqMatch = Math.abs(target.frequency - sender.frequency) < 100000;
          const sfMatch = target.spreadingFactor === sender.spreadingFactor;
          const bwMatch = target.bandwidth === sender.bandwidth;
          const syncMatch = target.syncWord === sender.syncWord;

          if (freqMatch && sfMatch && bwMatch && syncMatch) {
            const dx = sender.x - target.x;
            const dy = sender.y - target.y;
            const distMeters = Math.max(1, Math.sqrt(dx * dx + dy * dy) * 0.5);
            const freqMHz = sender.frequency / 1e6;
            const fspl = 20 * Math.log10(distMeters) + 20 * Math.log10(freqMHz) - 27.55;
            const rssi = Math.max(-130, Math.min(-30, Math.round(sender.txPower - fspl)));
            const snr = Math.max(-20, Math.min(15, parseFloat(((rssi + 110) / 4).toFixed(1))));

            target.lastRxTime = Date.now();
            target.rxCount = (target.rxCount || 0) + 1;
            target.lastRxMeta = {
              from: senderId,
              payload: payloadHex || 'HELLO LORA',
              rssi,
              snr,
              toa: sender.airtimeMs,
            };

            if (typeof payloadHex === 'string') {
              var bytes = [];
              for (var k = 0; k < payloadHex.length; k++) {
                bytes.push(payloadHex.charCodeAt(k) & 0xFF);
              }
              target._rxBuffer = bytes;
            } else if (payloadHex instanceof Uint8Array || Array.isArray(payloadHex)) {
              target._rxBuffer = Array.from(payloadHex);
            } else {
              target._rxBuffer = [];
            }
            target._lastPacketRssi = rssi;
            target._lastPacketSnr = snr;

            if (target.inst && target.inst.setPin) {
              target.inst.setPin('DIO0', 1);
            }
          }
        });
      };
    }

    const isRunning = !!(sim && sim.isRunning);

    if (isRunning) {
      if (!inst._state) {
        inst._state = {
          lastTxTime: 0,
          lastRxTime: 0,
          txCount: 0,
          rxCount: 0,
          lastRxMeta: null,
        };
      }

      // Exact LoRa Time-on-Air (ToA) calculation in milliseconds
      const sf = Number(inst.props.spreadingFactor) || 7;
      const bw = Number(inst.props.bandwidth) || 125000;
      const cr = Number(inst.props.codingRate) || 5;
      const payloadLen = Number(inst.props.payloadLen) || 16;
      const preambleLen = Number(inst.props.preambleLen) || 8;
      const crc = inst.props.crcEnabled !== false ? 1 : 0;

      const tSymbol = (Math.pow(2, sf) / bw) * 1000; // ms per symbol
      const tPreamble = (preambleLen + 4.25 + 0.25) * tSymbol;

      const de = sf >= 11 ? 1 : 0; // low data rate optimize
      const payloadNumerator = 8 * payloadLen - 4 * sf + 28 + 16 * crc + (4 * (sf - 2 * de)) / sf;
      const bitsPerSymbol = 4 * (sf - 2 * de);
      const payloadSymbols = 8 + Math.max(0, Math.ceil(payloadNumerator / bitsPerSymbol)) * cr;
      const airtimeMs = Math.round(tPreamble + (payloadSymbols * tSymbol));

      // Determine attached board index via NSS/SCK wire or nodeIndex prop
      let bIdx = inst.props && inst.props.nodeIndex != null ? Number(inst.props.nodeIndex) : 0;
      if (window.CircuitCanvas && window.CircuitCanvas._getWireTarget) {
        const nssTarget = window.CircuitCanvas._getWireTarget(inst.id, 'NSS');
        if (nssTarget && nssTarget.instId && window.CircuitCanvas.getBoardIndex) {
          const foundIdx = window.CircuitCanvas.getBoardIndex(nssTarget.instId);
          if (foundIdx != null && foundIdx >= 0) bIdx = foundIdx;
        }
      }

      // Register / update node on the central bus
      window._loraBus.nodes[inst.id] = {
        id: inst.id,
        inst,
        boardIndex: bIdx,
        frequency: Number(inst.props.frequency) || 868000000,
        spreadingFactor: sf,
        bandwidth: bw,
        codingRate: cr,
        txPower: Number(inst.props.txPower) || 14,
        syncWord: Number(inst.props.syncWord) ?? 0x12,
        airtimeMs,
        active: true,
        x: inst.x + (inst.width || 80) / 2,
        y: inst.y + (inst.height || 98) / 2,
        lastTxTime: inst._state.lastTxTime,
        lastRxTime: inst._state.lastRxTime,
        lastRxMeta: inst._state.lastRxMeta,
        txCount: inst._state.txCount,
        rxCount: inst._state.rxCount,
        send: (payload) => window._loraBus.transmitPacket(inst.id, payload),
      };
    } else {
      window._loraBus?.nodes && delete window._loraBus.nodes[inst.id];
      if (inst._state) {
        inst._state.lastRxMeta = null;
      }
    }
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const w = inst.width || 80;
    const h = inst.height || 98;
    const isRunning = !!(sim && sim.isRunning);
    const busNode = window._loraBus?.nodes[inst.id];
    const state = inst._state || { lastTxTime: 0, lastRxTime: 0, txCount: 0, rxCount: 0 };

    const lastTxTime = busNode ? busNode.lastTxTime : state.lastTxTime;
    const lastRxTime = busNode ? busNode.lastRxTime : state.lastRxTime;
    const airtime = busNode ? busNode.airtimeMs : 36;
    const lastRxMeta = busNode ? busNode.lastRxMeta : null;

    const isTxActive = isRunning && (Date.now() - lastTxTime < Math.max(250, airtime));
    const isRxActive = isRunning && (Date.now() - lastRxTime < Math.max(250, airtime));

    const freq = Number(inst.props.frequency) || 868000000;
    const sf = Number(inst.props.spreadingFactor) || 7;
    const bw = Number(inst.props.bandwidth) || 125000;
    const cr = Number(inst.props.codingRate) || 5;

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // --- Drop Shadow ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    drawRR(3, 5, w - 2, h - 10, 6);
    ctx.fill();

    // --- PCB Base (Dark Emerald Green) ---
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h - 8);
    bgGrad.addColorStop(0, '#153828');
    bgGrad.addColorStop(0.5, '#0b2419');
    bgGrad.addColorStop(1, '#061710');
    ctx.fillStyle = bgGrad;
    drawRR(0, 0, w, h - 8, 6);
    ctx.fill();

    ctx.strokeStyle = 'rgba(46, 204, 113, 0.25)';
    ctx.lineWidth = 1;
    drawRR(0, 0, w, h - 8, 6);
    ctx.stroke();

    // --- Helical Spring Antenna ---
    const antX = w / 2;
    const antBaseY = 4;
    const antTopY = -14;

    // Brass antenna mount socket
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(antX - 4, antBaseY - 2, 8, 4);

    // Copper helical coil
    ctx.strokeStyle = '#e67e22';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const coils = 5;
    const coilH = antBaseY - antTopY;
    for (let i = 0; i <= coils * 16; i++) {
      const t = i / (coils * 16);
      const cy = antBaseY - 2 - t * coilH;
      const cx = antX + Math.sin(t * coils * Math.PI * 2) * 3.5;
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();

    ctx.fillStyle = '#f39c12';
    ctx.beginPath();
    ctx.arc(antX, antTopY, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // --- RF Wave Signal Animation ---
    if (isTxActive || isRxActive) {
      const waveColor = isTxActive ? '231, 76, 60' : '52, 152, 219';
      const now = Date.now();
      const wavePhase = (now % 700) / 700;
      ctx.lineWidth = 1.5;

      for (let i = 0; i < 3; i++) {
        const opacity = Math.max(0, 1 - ((wavePhase + i * 0.33) % 1));
        const radius = 4 + (((wavePhase + i * 0.33) % 1) * 16);
        ctx.strokeStyle = `rgba(${waveColor}, ${opacity * 0.8})`;
        ctx.beginPath();
        ctx.arc(antX, antTopY, radius, -Math.PI * 0.8, -Math.PI * 0.2);
        ctx.stroke();
      }
    }

    // --- Metal IC Shielding Housing (SX1276) ---
    const chipX = 10;
    const chipY = 18;
    const chipW = w - 20;
    const chipH = 26;

    ctx.fillStyle = '#222831';
    drawRR(chipX, chipY, chipW, chipH, 3);
    ctx.fill();
    ctx.strokeStyle = '#393e46';
    ctx.lineWidth = 1;
    drawRR(chipX, chipY, chipW, chipH, 3);
    ctx.stroke();

    // Gold castellated solder pads on IC sides
    ctx.fillStyle = '#d4af37';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(chipX - 2, chipY + 4 + i * 5, 2.5, 3);
      ctx.fillRect(chipX + chipW - 0.5, chipY + 4 + i * 5, 2.5, 3);
    }

    // Laser-etched text on IC shield
    ctx.fillStyle = isRunning ? '#2ecc71' : '#7f8c8d';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SEMTECH', chipX + chipW / 2, chipY + 10);
    ctx.font = 'bold 8px monospace';
    ctx.fillStyle = '#ecf0f1';
    ctx.fillText('SX1276', chipX + chipW / 2, chipY + 19);

    // --- Diagnostic Status LEDs ---
    const ledY = 50;
    const drawLED = (lx, active, colorHex, glowColor, label) => {
      ctx.fillStyle = active ? colorHex : '#1a2228';
      ctx.beginPath(); ctx.arc(lx, ledY, 2.5, 0, Math.PI * 2); ctx.fill();
      if (active) {
        ctx.fillStyle = glowColor;
        ctx.beginPath(); ctx.arc(lx, ledY, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = '5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, lx, ledY + 8);
    };

    drawLED(18, isRunning, '#2ecc71', 'rgba(46, 204, 113, 0.35)', 'PWR');
    drawLED(40, isTxActive, '#e74c3c', 'rgba(231, 76, 60, 0.4)', 'TX');
    drawLED(62, isRxActive, '#3498db', 'rgba(52, 152, 219, 0.4)', 'RX');

    // --- Monochrome OLED Screen Glass ---
    const oledX = 6;
    const oledY = 62;
    const oledW = w - 12;
    const oledH = 24;

    ctx.fillStyle = '#080d12';
    drawRR(oledX, oledY, oledW, oledH, 3);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(46, 204, 113, 0.3)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.8;
    drawRR(oledX, oledY, oledW, oledH, 3);
    ctx.stroke();

    if (isRunning) {
      // Line 1: Freq & SF
      ctx.fillStyle = '#2ecc71';
      ctx.font = 'bold 7.5px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${(freq / 1e6).toFixed(1)}M`, oledX + 4, oledY + 8);

      ctx.textAlign = 'right';
      ctx.fillText(`SF${sf} CR4/${cr}`, oledX + oledW - 4, oledY + 8);

      // Line 2: BW & Calculated Airtime
      ctx.fillStyle = '#3498db';
      ctx.font = '6.5px monospace';
      ctx.textAlign = 'left';
      const bwStr = bw >= 1000 ? `${bw / 1000}kHz` : `${bw}Hz`;
      ctx.fillText(bwStr, oledX + 4, oledY + 16);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#f39c12';
      ctx.fillText(`${airtime}ms`, oledX + oledW - 4, oledY + 16);

      // Line 3: Live telemetry (RSSI / Packet counters)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.font = '6px monospace';
      ctx.textAlign = 'center';

      if (lastRxMeta && (Date.now() - lastRxTime < 3000)) {
        ctx.fillText(`RSSI:${lastRxMeta.rssi} SNR:${lastRxMeta.snr}`, oledX + oledW / 2, oledY + 22);
      } else {
        const txC = busNode?.txCount || 0;
        const rxC = busNode?.rxCount || 0;
        ctx.fillText(`TX:${txC}  RX:${rxC}  PWR:${inst.props.txPower || 14}dBm`, oledX + oledW / 2, oledY + 22);
      }
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.font = 'bold 7px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('DISCONNECTED', oledX + oledW / 2, oledY + 14);
    }

    // --- Bottom Gold Connector Pins ---
    const pinNames = ['3V3', 'GND', 'SCK', 'MISO', 'MOSI', 'NSS', 'DIO0', 'RST'];
    pinNames.forEach((pName, idx) => {
      const px = 8 + idx * 10;
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 2.5, h - 8, 5, 8);
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(px, h - 4, 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Pin text
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pName, px, h - 9);
    });

    ctx.restore();
  },
});

/*----------------SD Card Module (SPI)-----------------*/

// defComp({
//   id: 'sd_card',
//   name: 'SD Card Module',
//   category: 'Communication',
//   icon: '💾',
//   desc: 'SD card reader/writer module (SPI interface). Supports FAT16/FAT32, micro SD up to 32GB.',
//   width: 56,
//   height: 72,
//   defaultProps: {},
//   interactive: [],
//   pins: [
//     { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 72, side: 'bottom' },
//     { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 72, side: 'bottom' },
//     { id: 'MISO', label: 'MISO', type: PIN_TYPE.DIGITAL, x: 34, y: 72, side: 'bottom' },
//     { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 46, y: 72, side: 'bottom' },
//     { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 16, y: 0, side: 'top' },
//     { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 40, y: 0, side: 'top' },
//   ],
//   draw(ctx, inst, sim) {
//     const { x, y } = inst;
//     const isRunning = !!(sim && sim.isRunning);

//     ctx.save();
//     ctx.translate(x, y);

//     const drawRR = (rx, ry, rw, rh, rad) => {
//       ctx.beginPath();
//       if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
//       else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
//       else ctx.rect(rx, ry, rw, rh);
//     };

//     // 1. Dark blue PCB
//     const pcbGrad = ctx.createLinearGradient(0, 0, 56, 56);
//     pcbGrad.addColorStop(0, '#0c1a3a');
//     pcbGrad.addColorStop(1, '#0a1530');
//     ctx.fillStyle = pcbGrad;
//     drawRR(0, 0, 56, 56, 3);
//     ctx.fill();
//     ctx.strokeStyle = '#1e3d6e'; ctx.lineWidth = 0.8; ctx.stroke();

//     // 2. SD card slot (metallic)
//     const slotGrad = ctx.createLinearGradient(6, 6, 50, 30);
//     slotGrad.addColorStop(0, '#b0bec5');
//     slotGrad.addColorStop(0.3, '#eceff1');
//     slotGrad.addColorStop(0.7, '#cfd8dc');
//     slotGrad.addColorStop(1, '#90a4ae');
//     ctx.fillStyle = slotGrad;
//     drawRR(6, 6, 44, 22, 3);
//     ctx.fill();
//     ctx.strokeStyle = '#78909c'; ctx.lineWidth = 0.8; ctx.stroke();

//     // SD card insertion slot
//     ctx.fillStyle = '#333';
//     drawRR(10, 10, 36, 14, 2);
//     ctx.fill();

//     // 3. Voltage regulator (3.3V)
//     ctx.fillStyle = '#1a1a1a';
//     drawRR(6, 32, 8, 5, 1);
//     ctx.fill();
//     ctx.fillStyle = '#888';
//     ctx.font = '2px monospace';
//     ctx.textAlign = 'center';
//     ctx.fillText('3.3V', 10, 35);

//     // 4. Status LEDs
//     ctx.fillStyle = isRunning ? '#00ff44' : '#223322';
//     ctx.beginPath(); ctx.arc(48, 34, 1.5, 0, Math.PI * 2); ctx.fill();
//     if (isRunning) { ctx.shadowColor = '#00ff44'; ctx.shadowBlur = 3; ctx.fill(); ctx.shadowBlur = 0; }

//     // 5. Label
//     ctx.fillStyle = '#fff';
//     ctx.font = 'bold 4px "JetBrains Mono", monospace';
//     ctx.textAlign = 'center';
//     ctx.fillText('SD CARD', 28, 40);

//     ctx.fillStyle = 'rgba(255,255,255,0.4)';
//     ctx.font = '2.5px monospace';
//     ctx.fillText('SPI MODULE', 28, 46);

//     // 6. Pin labels & leads
//     ctx.fillStyle = '#fff'; ctx.font = 'bold 2.8px monospace'; ctx.textAlign = 'center';
//     ['VCC', 'GND', 'MISO', 'MOSI'].forEach((lbl, i) => ctx.fillText(lbl, 10 + i * 12, 58));

//     ctx.fillStyle = '#111'; drawRR(4, 58, 48, 3, 1); ctx.fill();
//     [10, 22, 34, 46].forEach(px => {
//       ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.5, 59, 3, 2);
//       const g = ctx.createLinearGradient(px - 0.8, 61, px + 0.8, 61);
//       g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
//       ctx.fillStyle = g; ctx.fillRect(px - 0.8, 61, 1.6, 11);
//     });

//     // Top pins (SCK, CS)
//     ctx.fillStyle = '#fff'; ctx.font = 'bold 2.8px monospace'; ctx.textAlign = 'center';
//     ctx.fillText('SCK', 16, -4);
//     ctx.fillText('CS', 40, -4);

//     ctx.fillStyle = '#111'; drawRR(8, -6, 40, 3, 1); ctx.fill();
//     [16, 40].forEach(px => {
//       ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.5, -6, 3, 2);
//       const g = ctx.createLinearGradient(px - 0.8, -4, px + 0.8, -4);
//       g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
//       ctx.fillStyle = g; ctx.fillRect(px - 0.8, -4, 1.6, 6);
//     });

//     if (inst.selected) drawSelectionRect(ctx, -8, -8, 72, 88);
//     ctx.restore();
//   }
// });

// class SDCardComponent extends Component {
//   getPins() {
//     return [
//       { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 72, side: 'bottom' },
//       { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 72, side: 'bottom' },
//       { id: 'MISO', label: 'MISO', type: PIN_TYPE.DIGITAL, x: 34, y: 72, side: 'bottom' },
//       { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 46, y: 72, side: 'bottom' },
//       { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 16, y: 0, side: 'top' },
//       { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 40, y: 0, side: 'top' },
//     ];
//   }
//   update() {}
// }
// registerComponent('sd_card', SDCardComponent);


// Helper for rounded rectangles with fallback
function drawRoundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.rect(x, y, width, height);
  }
}

defComp({
  id: 'sd_card',
  name: 'Micro SD Card Module',
  category: 'Communication',
  icon: '💾',
  desc: 'MicroSD card adapter module with SPI interface & onboard 3.3V level conversion. Right-click to upload files to the virtual SD card.',
  width: 60,
  height: 72,
  defaultProps: {
    cardInserted: true
  },
  runtimeState: {
    uploadedFiles: {}
  },
  interactive: [
    {
      id: 'toggle_card',
      type: 'click',
      bounds: { x: 10, y: 4, width: 40, height: 26 },
      action(inst) {
        inst.props.cardInserted = !inst.props.cardInserted;
      }
    }
  ],
  contextMenu: [
    {
      label: 'Upload files to SD card',
      icon: '📁',
      action(inst) {
        var input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.style.display = 'none';
        input.onchange = function (e) {
          var files = e.target.files;
          if (!files || files.length === 0) return;
          if (!inst.runtimeState) inst.runtimeState = {};
          if (!inst.runtimeState.uploadedFiles) inst.runtimeState.uploadedFiles = {};
          var pending = files.length;
          for (var i = 0; i < files.length; i++) {
            (function (file) {
              var reader = new FileReader();
              reader.onload = function (ev) {
                var data = new Uint8Array(ev.target.result);
                inst.runtimeState.uploadedFiles[file.name] = data;
                pending--;
                if (pending === 0) {
                  if (window.CircuitCanvas && window.CircuitCanvas.render) {
                    window.CircuitCanvas.render();
                  }
                }
              };
              reader.readAsArrayBuffer(file);
            })(files[i]);
          }
        };
        document.body.appendChild(input);
        input.click();
        document.body.removeChild(input);
      }
    },
    {
      label: 'View loaded files',
      icon: '📋',
      action(inst) {
        var uploaded = (inst.runtimeState && inst.runtimeState.uploadedFiles) || {};
        var names = Object.keys(uploaded);
        if (names.length === 0) {
          if (window._serialLog) window._serialLog('[SD Card] No files loaded. Right-click > "Upload files to SD card" to add files.\n', 'system');
          if (window.App && typeof window.App.showToast === 'function') {
            window.App.showToast('SD Card: No files loaded', 'info');
          }
          return;
        }
        if (window._serialLog) {
          window._serialLog('[SD Card] Loaded files (' + names.length + '):\n', 'system');
          names.forEach(function (name) {
            var size = uploaded[name] ? (uploaded[name].length || uploaded[name].byteLength || 0) : 0;
            window._serialLog('  ' + name + ' (' + size + ' bytes)\n', 'system');
          });
        }
        if (window.App && typeof window.App.showToast === 'function') {
          window.App.showToast('SD Card: ' + names.length + ' file(s) loaded (see Serial Monitor)', 'success');
        }
      }
    },
    {
      label: 'Clear all files',
      icon: '🗑️',
      action(inst) {
        if (inst.runtimeState) inst.runtimeState.uploadedFiles = {};
        if (window.CircuitCanvas && window.CircuitCanvas.render) {
          window.CircuitCanvas.render();
        }
        if (window._serialLog) window._serialLog('[SD Card] All files cleared.\n', 'system');
        if (window.App && typeof window.App.showToast === 'function') {
          window.App.showToast('SD Card files cleared', 'info');
        }
      }
    }
  ],
  pins: [
    { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 10, y: 72, side: 'bottom' },
    { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 18, y: 72, side: 'bottom' },
    { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 26, y: 72, side: 'bottom' },
    { id: 'MISO', label: 'MISO', type: PIN_TYPE.DIGITAL, x: 34, y: 72, side: 'bottom' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 42, y: 72, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 50, y: 72, side: 'bottom' }
  ],
  draw(ctx, inst, sim) {
    const { x, y, props = {} } = inst;
    const isRunning = !!(sim && sim.isRunning);
    const cardInserted = props.cardInserted !== false;

    ctx.save();
    ctx.translate(x, y);

    // 1. PCB Base Board
    const pcbGrad = ctx.createLinearGradient(0, 0, 60, 72);
    pcbGrad.addColorStop(0, '#0d1f3d');
    pcbGrad.addColorStop(1, '#081326');
    ctx.fillStyle = pcbGrad;
    drawRoundedRect(ctx, 0, 0, 60, 66, 4);
    ctx.fill();
    ctx.strokeStyle = '#1e3d6e';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Corner Mounting Holes
    ctx.fillStyle = '#050a14';
    ctx.strokeStyle = '#2c5282';
    ctx.lineWidth = 0.6;
    [[4, 4], [56, 4], [4, 62], [56, 62]].forEach(([hx, hy]) => {
      ctx.beginPath();
      ctx.arc(hx, hy, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // 2. MicroSD Metal Socket
    const slotGrad = ctx.createLinearGradient(10, 6, 50, 32);
    slotGrad.addColorStop(0, '#cfd8dc');
    slotGrad.addColorStop(0.5, '#eceff1');
    slotGrad.addColorStop(1, '#90a4ae');
    ctx.fillStyle = slotGrad;
    drawRoundedRect(ctx, 10, 6, 40, 24, 2);
    ctx.fill();
    ctx.strokeStyle = '#607d8b';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Internal Slot cavity or Inserted Card
    if (cardInserted) {
      // MicroSD Card Body
      ctx.fillStyle = '#1c1c1c';
      drawRoundedRect(ctx, 13, 2, 34, 25, 2);
      ctx.fill();

      // Card Label Notch & Text
      ctx.fillStyle = '#d32f2f';
      ctx.fillRect(15, 4, 30, 8);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('32GB SD', 30, 10);
      ctx.fillStyle = '#aaaaaa';
      ctx.font = '2px monospace';
      ctx.fillText('MicroSD HC', 30, 20);
    } else {
      // Ejected / Empty Slot Interior
      ctx.fillStyle = '#111111';
      drawRoundedRect(ctx, 14, 8, 32, 20, 1);
      ctx.fill();

      // Gold Pin Contacts inside empty slot
      ctx.fillStyle = '#d4af37';
      for (let i = 0; i < 8; i++) {
        ctx.fillRect(17 + i * 3.2, 10, 1.8, 8);
      }
    }

    // 3. Level Shifter IC (74LVC125A)
    ctx.fillStyle = '#151515';
    drawRoundedRect(ctx, 20, 34, 20, 10, 1);
    ctx.fill();
    ctx.fillStyle = '#888888';
    ctx.font = '2.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LVC125A', 30, 40);

    // IC Pins
    ctx.fillStyle = '#b0bec5';
    for (let i = 0; i < 7; i++) {
      ctx.fillRect(21 + i * 2.5, 32.5, 1.2, 1.5);
      ctx.fillRect(21 + i * 2.5, 44, 1.2, 1.5);
    }

    // 4. 3.3V LDO Voltage Regulator (AMS1117 SOT-223)
    ctx.fillStyle = '#1a1a1a';
    drawRoundedRect(ctx, 6, 34, 8, 8, 1);
    ctx.fill();
    ctx.fillStyle = '#cfd8dc';
    ctx.fillRect(8, 32.5, 4, 1.5); // Large tab

    // 5. Indicator LEDs
    // Power LED (Red)
    ctx.fillStyle = isRunning ? '#ff2222' : '#441111';
    ctx.beginPath(); ctx.arc(8, 48, 1.5, 0, Math.PI * 2); ctx.fill();
    if (isRunning) {
      ctx.shadowColor = '#ff0000'; ctx.shadowBlur = 4; ctx.fill(); ctx.shadowBlur = 0;
    }

    // Activity LED (Green)
    const active = isRunning && cardInserted;
    ctx.fillStyle = active ? '#00ff44' : '#113311';
    ctx.beginPath(); ctx.arc(52, 48, 1.5, 0, Math.PI * 2); ctx.fill();
    if (active) {
      ctx.shadowColor = '#00ff44'; ctx.shadowBlur = 4; ctx.fill(); ctx.shadowBlur = 0;
    }

    ctx.fillStyle = '#888888';
    ctx.font = '2px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PWR', 8, 52);
    ctx.fillText('ACT', 52, 52);

    // 6. Header Pin Labels & Gold Headers
    const pinXCoords = [10, 18, 26, 34, 42, 50];
    const pinLabels = ['CS', 'SCK', 'MOSI', 'MISO', 'VCC', 'GND'];

    // Header Strip Base
    ctx.fillStyle = '#111111';
    drawRoundedRect(ctx, 6, 58, 48, 6, 1);
    ctx.fill();

    pinXCoords.forEach((px, i) => {
      // Pin Label on PCB
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 2.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pinLabels[i], px, 56);

      // Gold Pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 59, 3, 4);

      // Metal Pin Lead extending down
      const leadGrad = ctx.createLinearGradient(px - 0.8, 63, px + 0.8, 63);
      leadGrad.addColorStop(0, '#90a4ae');
      leadGrad.addColorStop(0.5, '#ffffff');
      leadGrad.addColorStop(1, '#607d8b');
      ctx.fillStyle = leadGrad;
      ctx.fillRect(px - 0.8, 63, 1.6, 9);
    });

    // File count badge
    var uploaded = (inst.runtimeState && inst.runtimeState.uploadedFiles) || {};
    var fileCount = Object.keys(uploaded).length;
    if (fileCount > 0) {
      ctx.fillStyle = '#1a73e8';
      ctx.beginPath();
      ctx.arc(54, 4, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 6px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(fileCount), 54, 4);
      ctx.textBaseline = 'alphabetic';

      // Tooltip on hover
      if (inst.runtimeState && inst.runtimeState._hovered) {
        var tooltipY = -10;
        ctx.fillStyle = 'rgba(0,0,0,0.85)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(0, tooltipY - 4, 60, fileCount * 8 + 8, 3);
        else ctx.rect(0, tooltipY - 4, 60, fileCount * 8 + 8);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '6px monospace';
        ctx.textAlign = 'left';
        var fileNames = Object.keys(uploaded);
        for (var fi = 0; fi < Math.min(fileNames.length, 8); fi++) {
          var fname = fileNames[fi];
          var fsize = uploaded[fname] ? uploaded[fname].length : 0;
          ctx.fillText(fname.substring(0, 12) + ' (' + fsize + ')', 4, tooltipY + 4 + fi * 8);
        }
        if (fileNames.length > 8) {
          ctx.fillText('...+' + (fileNames.length - 8) + ' more', 4, tooltipY + 4 + 8 * 8);
        }
      }
    }

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, 64, 76);
    }

    ctx.restore();
  }
});

class SDCardComponent extends Component {
  getPins() {
    return [
      { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 10, y: 72, side: 'bottom' },
      { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 18, y: 72, side: 'bottom' },
      { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 26, y: 72, side: 'bottom' },
      { id: 'MISO', label: 'MISO', type: PIN_TYPE.DIGITAL, x: 34, y: 72, side: 'bottom' },
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 42, y: 72, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 50, y: 72, side: 'bottom' }
    ];
  }

  update(sim) {
    // Optional: Simulates SPI activity or presence checks
  }
}

registerComponent('sd_card', SDCardComponent);

/* 
   GSM / 4G LTE / 5G NR Modules — AT-command cellular transceivers
   Variants: 2G (SIM800/SIM900), 4G LTE (Quectel EC25/BG96), 5G NR (u-blox SARA-R5)
   Shared bus: window._gsmBus  (cross-board SMS / voice / USSD / TCP / HTTP delivery)
*/
const GSM_VARIANTS = {
  '2g': {
    id: 'gsm_module_2g',
    name: 'GSM 2G Module (SIM800/SIM900)',
    icon: '\u{1F4DF}',
    color: '#e67e22',
    glow: 'rgba(230, 126, 34, 0.35)',
    desc: 'SIM800/SIM900 quad-band GSM module (850/900/1800/1900 MHz). SMS, voice calls, USSD and GPRS via AT commands.',
    bands: [
      { value: 850, label: 'GSM 850 MHz' },
      { value: 900, label: 'GSM 900 MHz' },
      { value: 1800, label: 'GSM 1800 MHz' },
      { value: 1900, label: 'GSM 1900 MHz' },
    ],
    tech: '2G',
    maxRate: '14.4 kbps',
    defaultBand: 900,
  },
  '4g': {
    id: 'gsm_module_4g',
    name: 'GSM 4G LTE Module (Quectel EC25/BG96)',
    icon: '\u{1F4F6}',
    color: '#3498db',
    glow: 'rgba(52, 152, 219, 0.35)',
    desc: 'Quectel EC25/BG96 LTE CAT-4 module. FDD/TDD bands, SMS, voice (VoLTE), USSD and TCP/HTTP client via AT commands.',
    bands: [
      { value: 1, label: 'LTE B1 (2100 MHz)' },
      { value: 3, label: 'LTE B3 (1800 MHz)' },
      { value: 5, label: 'LTE B5 (850 MHz)' },
      { value: 7, label: 'LTE B7 (2600 MHz)' },
      { value: 8, label: 'LTE B8 (900 MHz)' },
      { value: 20, label: 'LTE B20 (800 MHz)' },
      { value: 28, label: 'LTE B28 (700 MHz)' },
      { value: 38, label: 'LTE B38 (2600 MHz TDD)' },
      { value: 40, label: 'LTE B40 (2300 MHz TDD)' },
      { value: 41, label: 'LTE B41 (2500 MHz TDD)' },
    ],
    tech: '4G LTE',
    maxRate: '150 Mbps',
    defaultBand: 3,
  },
  '5g': {
    id: 'gsm_module_5g',
    name: 'GSM 5G NR Module (u-blox SARA-R5)',
    icon: '\u{1F4FD}',
    color: '#9b59b6',
    glow: 'rgba(155, 89, 182, 0.35)',
    desc: 'u-blox SARA-R5 5G NR module with LTE fallback. NR bands, SMS, voice (VoNR), USSD and TCP/HTTP client via AT commands.',
    bands: [
      { value: 1, label: 'NR n1 (2100 MHz)' },
      { value: 3, label: 'NR n3 (1800 MHz)' },
      { value: 5, label: 'NR n5 (850 MHz)' },
      { value: 7, label: 'NR n7 (2600 MHz)' },
      { value: 8, label: 'NR n8 (900 MHz)' },
      { value: 20, label: 'NR n20 (800 MHz)' },
      { value: 28, label: 'NR n28 (700 MHz)' },
      { value: 41, label: 'NR n41 (2500 MHz)' },
      { value: 77, label: 'NR n77 (3700 MHz)' },
      { value: 78, label: 'NR n78 (3500 MHz)' },
    ],
    tech: '5G NR',
    maxRate: '1 Gbps',
    defaultBand: 78,
  },
};

function gsmModuleDef(v) {
  const g = GSM_VARIANTS[v];
  const bandOpts = g.bands.map(b => ({ value: b.value, label: b.label }));
  const pins = [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8, y: 98, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 20, y: 98, side: 'bottom' },
    { id: 'TX', label: 'TX', type: PIN_TYPE.SIGNAL, x: 32, y: 98, side: 'bottom' },
    { id: 'RX', label: 'RX', type: PIN_TYPE.SIGNAL, x: 44, y: 98, side: 'bottom' },
    { id: 'PWR', label: 'PWR', type: PIN_TYPE.DIGITAL, x: 56, y: 98, side: 'bottom' },
    { id: 'RST', label: 'RST', type: PIN_TYPE.DIGITAL, x: 68, y: 98, side: 'bottom' },
    { id: 'NET', label: 'NET', type: PIN_TYPE.DIGITAL, x: 80, y: 98, side: 'bottom' },
    { id: 'STS', label: 'STS', type: PIN_TYPE.DIGITAL, x: 92, y: 98, side: 'bottom' },
  ];

  return {
    id: g.id,
    name: g.name,
    category: 'Communication',
    icon: g.icon,
    desc: g.desc,
    search: `gsm ${g.tech} cellular sim ${g.name.toLowerCase()} at sms call ussd tcp http`,
    width: 104,
    height: 110,

    defaultProps: {
      band: g.defaultBand,
      operator: 'Home Network',
      imei: '',
      apn: 'internet',
      simNumber: '+1234567890',
      simInserted: true,
      simPin: '',
      signalStrength: 24,
      networkState: 'home', // 'home' | 'roaming' | 'searching' | 'denied' | 'unregistered'
      smsNumber: '+1234567891',
      ussdCode: '*100#',
      httpUrl: 'http://example.com',
      batteryVoltage: 4.0,
    },

    interactive: [
      { field: 'simInserted', label: 'SIM Present', type: 'boolean' },
      { field: 'signalStrength', label: 'Signal (CSQ)', min: 0, max: 31, step: 1, unit: '' },
      {
        field: 'networkState',
        label: 'Network State',
        type: 'select',
        options: [
          { value: 'home', label: 'Home Network (Registered)' },
          { value: 'roaming', label: 'Roaming' },
          { value: 'searching', label: 'Searching...' },
          { value: 'denied', label: 'Registration Denied' },
          { value: 'unregistered', label: 'Not Registered' },
        ],
      },
      { field: 'operator', label: 'Operator', type: 'text' },
      { field: 'simNumber', label: 'My Phone #', type: 'text' },
      { field: 'simPin', label: 'SIM PIN', type: 'text' },
      { field: 'band', label: 'Band', type: 'select', options: bandOpts },
      { field: 'apn', label: 'APN', type: 'text' },
      { field: 'imei', label: 'IMEI', type: 'text' },
      { field: 'smsNumber', label: 'SMS To', type: 'text' },
      { field: 'ussdCode', label: 'USSD Code', type: 'text' },
      { field: 'httpUrl', label: 'HTTP URL', type: 'text' },
      { field: 'batteryVoltage', label: 'Battery (V)', min: 3.2, max: 4.5, step: 0.1, unit: 'V' },
    ],

    contextMenu: [
      {
        label: 'Open Virtual Cellular Phone',
        icon: '📱',
        action: (inst) => {
          if (window.GSMPhoneModal) {
            window.GSMPhoneModal.open(inst);
          } else if (window.App?.openGSMPhoneModal) {
            window.App.openGSMPhoneModal(inst);
          }
        },
      },
      {
        label: 'Simulate Incoming SMS',
        icon: '✉️',
        action: (inst) => {
          const text = prompt('Enter simulated SMS text:', 'Sensor Alert: Temperature 42.5C exceeded threshold!');
          if (text) {
            const sender = prompt('From Phone Number:', '+1987654321') || '+1987654321';
            const dest = inst.props?.simNumber || '+1234567890';
            window._gsmBus?.deliverSMS('simulator', dest, text, sender);
          }
        },
      },
      {
        label: 'Simulate Incoming Voice Call',
        icon: '📞',
        action: (inst) => {
          const caller = prompt('Incoming Call Caller ID:', '+1987654321') || '+1987654321';
          const dest = inst.props?.simNumber || '+1234567890';
          window._gsmBus?.deliverVoice('simulator', dest, 'call', caller);
        },
      },
      {
        label: 'Toggle SIM Card Present',
        icon: '💳',
        action: (inst) => {
          const cur = inst.runtimeState?.simInserted ?? inst.props?.simInserted ?? true;
          if (inst.runtimeState) inst.runtimeState.simInserted = !cur;
          if (inst.props) inst.props.simInserted = !cur;
          if (window.CircuitCanvas) window.CircuitCanvas.requestRender();
        },
      },
      {
        label: 'Quick Balance Check (USSD *100#)',
        icon: '💰',
        action: (inst) => {
          window._gsmBus?.deliverUSSD(inst.id, '*100#', 'OK');
        },
      },
      {
        label: 'Component Properties...',
        icon: '⚙️',
        action: (inst) => {
          window.App?.openPropsModal(inst);
        },
      },
    ],

    pins,

    step(inst, sim) {
      if (!window._gsmBus) {
        window._gsmBus = {
          nodes: {},
          deliverSMS(senderId, to, text, senderNumber) {
            Object.values(this.nodes).forEach((target) => {
              if (target.id === senderId || !target.active) return;
              target.rxCount = (target.rxCount || 0) + 1;
              target.lastRxTime = Date.now();
              target.smsInbox = target.smsInbox || [];
              const entry = { id: target.smsInbox.length + 1, from: senderNumber || senderId, to, text, time: Date.now(), read: false };
              target.smsInbox.push(entry);
              target.lastRxMeta = { type: 'sms', from: entry.from, to, text, time: Date.now() };
              if (target.inst?._state) {
                target.inst._state.rxCount = target.rxCount;
                target.inst._state.lastRxTime = target.lastRxTime;
                target.inst._state.lastRxMeta = target.lastRxMeta;
                target.inst._state.netLed = true;
              }
              if (target.inst?.setPin) target.inst.setPin('NET', 1);
            });
          },
          deliverVoice(senderId, to, action, callerNumber) {
            Object.values(this.nodes).forEach((target) => {
              if (target.id === senderId || !target.active) return;
              target.rxCount = (target.rxCount || 0) + 1;
              target.lastRxTime = Date.now();
              target.lastRxMeta = { type: 'voice', from: callerNumber || senderId, to, action, time: Date.now() };
              if (target.inst?._state) {
                target.inst._state.rxCount = target.rxCount;
                target.inst._state.lastRxTime = target.lastRxTime;
                target.inst._state.lastRxMeta = target.lastRxMeta;
                target.inst._state.netLed = true;
              }
              if (target.inst?.setPin) target.inst.setPin('NET', 1);
            });
          },
          deliverUSSD(senderId, code, result) {
            Object.values(this.nodes).forEach((target) => {
              if (target.id === senderId || !target.active) return;
              target.rxCount = (target.rxCount || 0) + 1;
              target.lastRxMeta = { type: 'ussd', from: senderId, code, result: result || 'OK', time: Date.now() };
              if (target.inst?._state) {
                target.inst._state.lastRxMeta = target.lastRxMeta;
                target.inst._state.netLed = true;
              }
              if (target.inst?.setPin) target.inst.setPin('NET', 1);
            });
          },
          deliverHTTP(senderId, url, method, status, body) {
            Object.values(this.nodes).forEach((target) => {
              if (target.id === senderId || !target.active) return;
              target.httpResponse = { url, method: method || 'GET', status: status || 200, body: body || 'OK', time: Date.now() };
              target.rxCount = (target.rxCount || 0) + 1;
              target.lastRxMeta = { type: 'http', from: senderId, url, method, status, body, time: Date.now() };
              if (target.inst?._state) {
                target.inst._state.rxCount = target.rxCount;
                target.inst._state.lastRxMeta = target.lastRxMeta;
                target.inst._state.netLed = true;
              }
              if (target.inst?.setPin) target.inst.setPin('NET', 1);
            });
          },
          deliverMQTT(senderId, topic, payload, qos) {
            Object.values(this.nodes).forEach((target) => {
              if (target.id === senderId || !target.active) return;
              const subs = target.mqttSubscriptions || [];
              if (!subs.some((s) => s === topic || s === '#')) return;
              target.mqttInbox = target.mqttInbox || [];
              target.mqttInbox.push({ from: senderId, topic, payload, qos: qos || 0, time: Date.now(), read: false });
              target.rxCount = (target.rxCount || 0) + 1;
              target.lastRxMeta = { type: 'mqtt', from: senderId, topic, payload, qos: qos || 0, time: Date.now() };
              if (target.inst?._state) {
                target.inst._state.rxCount = target.rxCount;
                target.inst._state.lastRxMeta = target.lastRxMeta;
                target.inst._state.netLed = true;
              }
              if (target.inst?.setPin) target.inst.setPin('NET', 1);
            });
          },
        };
      }

      const isRunning = !!(sim && sim.isRunning);

      try {
        if (isRunning) {
          if (!inst._state) {
            inst._state = {
              powered: true,
              inReset: false,
              registered: false,
              signalBars: 4,
              lastTxTime: 0,
              lastRxTime: 0,
              txCount: 0,
              rxCount: 0,
              lastRxMeta: null,
              netLed: false,
              callState: 'idle',
              smsInbox: [],
            };
            inst.runtimeState = inst.runtimeState || {};
            inst._uartRxBuffer = inst._uartRxBuffer || [];
          }

          const state = inst._state;
          const rs = inst.runtimeState;
          const props = inst.props || {};

          // Sync interactive property changes
          if (rs.band !== undefined) props.band = rs.band;
          if (rs.operator !== undefined) props.operator = rs.operator;
          if (rs.imei !== undefined) props.imei = rs.imei;
          if (rs.apn !== undefined) props.apn = rs.apn;
          if (rs.simNumber !== undefined) props.simNumber = rs.simNumber;
          if (rs.simInserted !== undefined) props.simInserted = rs.simInserted;
          if (rs.simPin !== undefined) props.simPin = rs.simPin;
          if (rs.signalStrength !== undefined) props.signalStrength = rs.signalStrength;
          if (rs.networkState !== undefined) props.networkState = rs.networkState;
          if (rs.ussdCode !== undefined) props.ussdCode = rs.ussdCode;
          if (rs.httpUrl !== undefined) props.httpUrl = rs.httpUrl;
          if (rs.batteryVoltage !== undefined) props.batteryVoltage = rs.batteryVoltage;

          const effBand = Number(rs.band ?? props.band) || g.defaultBand;
          const effOperator = rs.operator ?? (props.operator || 'Home Network');
          const effImei = rs.imei ?? (props.imei || ('35' + String(inst.id).replace(/\D/g, '').padEnd(13, '0')));
          const effApn = rs.apn ?? (props.apn || 'internet');
          let effSimNumber = rs.simNumber ?? (props.simNumber || '+1234567890');
          if (effSimNumber === '+1234567890' && window.CircuitCanvas?.components) {
            const gsmList = window.CircuitCanvas.components.filter((c) => c && c.type && c.type.startsWith('gsm_module_'));
            const gIdx = gsmList.indexOf(inst);
            if (gIdx > 0 && gsmList.slice(0, gIdx).some((o) => (o.runtimeState?.simNumber || o.props?.simNumber || '+1234567890') === '+1234567890')) {
              effSimNumber = `+123456789${gIdx}`;
              props.simNumber = effSimNumber;
              rs.simNumber = effSimNumber;
            }
          }
          const effSimInserted = rs.simInserted ?? (props.simInserted !== false);
          const effNetState = rs.networkState ?? (props.networkState || 'home');
          const effSignal = Number(rs.signalStrength ?? props.signalStrength ?? 24);
          const isRegistered = effNetState !== 'unregistered' && effNetState !== 'denied';

          state.registered = isRegistered;
          state.signalBars = Math.min(5, Math.max(0, Math.round(effSignal / 6)));

          if (!inst._gsmNodeRegistered) {
            inst._gsmNodeRegistered = true;
            inst._gsmNodeId = inst.id;
            const existingNode = window._gsmBus.nodes[inst.id];
            if (existingNode) {
              existingNode.inst = inst;
              existingNode.tech = existingNode.tech || g.tech;
              existingNode.band = effBand;
              existingNode.operator = effOperator;
              existingNode.imei = effImei;
              existingNode.apn = effApn;
              existingNode.simNumber = effSimNumber;
              existingNode.simInserted = effSimInserted;
              existingNode.active = true;
              existingNode.x = inst.x + (inst.width || 104) / 2;
              existingNode.y = inst.y + (inst.height || 110) / 2;
            } else {
              window._gsmBus.nodes[inst.id] = {
                id: inst.id,
                inst,
                tech: g.tech,
                band: effBand,
                operator: effOperator,
                imei: effImei,
                apn: effApn,
                simNumber: effSimNumber,
                simInserted: effSimInserted,
                active: true,
                smsInbox: state.smsInbox,
                x: inst.x + (inst.width || 104) / 2,
                y: inst.y + (inst.height || 110) / 2,
                sendSMS: (to, text) => {
                  state.lastTxTime = Date.now();
                  state.txCount = (state.txCount || 0) + 1;
                  window._gsmBus.deliverSMS(inst.id, to, text, effSimNumber);
                },
                makeCall: (to) => {
                  state.lastTxTime = Date.now();
                  state.txCount = (state.txCount || 0) + 1;
                  window._gsmBus.deliverVoice(inst.id, to, 'call', effSimNumber);
                },
                hangup: () => {
                  window._gsmBus.deliverVoice(inst.id, null, 'hangup', effSimNumber);
                },
                sendUSSD: (code) => {
                  state.lastTxTime = Date.now();
                  state.txCount = (state.txCount || 0) + 1;
                  window._gsmBus.deliverUSSD(inst.id, code, 'OK');
                },
                httpGet: (url) => {
                  state.lastTxTime = Date.now();
                  state.txCount = (state.txCount || 0) + 1;
                  window._gsmBus.deliverHTTP(inst.id, url, 'GET', 200, 'OK');
                },
              };
            }
          }

          const now = Date.now();
          const txActive = now - state.lastTxTime < 600;
          const rxActive = now - state.lastRxTime < 600;

          // NETLIGHT pulse pattern:
          // Searching: 64ms ON / 800ms OFF
          // Registered: 64ms ON / 3000ms OFF
          // Data / Traffic active: 64ms ON / 300ms OFF
          let netBlink = false;
          if (txActive || rxActive) {
            netBlink = (now % 364) < 64;
          } else if (isRegistered) {
            netBlink = (now % 3064) < 64;
          } else {
            netBlink = (now % 864) < 64;
          }
          state.netLed = netBlink;

          // Drive hardware pins
          if (sim && typeof sim.setPinState === 'function') {
            sim.setPinState(`${inst.id}_STS`, state.powered && !state.inReset ? 1 : 0);
            sim.setPinState(`${inst.id}_NET`, state.netLed ? 1 : 0);
          }
          if (inst.setPin) {
            inst.setPin('STS', state.powered && !state.inReset ? 1 : 0);
            inst.setPin('NET', state.netLed ? 1 : 0);
          }

          // Process UART characters arriving on RX pin
          if (Array.isArray(inst._uartRxBuffer) && inst._uartRxBuffer.length > 0) {
            const rawChars = inst._uartRxBuffer.splice(0, inst._uartRxBuffer.length).join('');
            if (!inst._atParser && window.ArduinoLibs?.['GSM']?.runtime) {
              inst._atParser = window.ArduinoLibs['GSM'].runtime({
                boardIndex: 0,
                _serialLog: (txt) => {
                  if (typeof sim?.sendSerialInput === 'function') {
                    sim.sendSerialInput(txt);
                  }
                },
              });
            }
            if (inst._atParser?.processStream) {
              const resp = inst._atParser.processStream(rawChars);
              if (resp && typeof sim?.sendSerialInput === 'function') {
                sim.sendSerialInput(resp);
              }
            }
          }

          // Keep node record in sync
          const node = window._gsmBus.nodes[inst.id];
          if (node) {
            node.x = inst.x + (inst.width || 104) / 2;
            node.y = inst.y + (inst.height || 110) / 2;
            node.signalBars = state.signalBars;
            node.operator = effOperator;
            node.apn = effApn;
            node.simNumber = effSimNumber;
            node.simInserted = effSimInserted;
            node.lastTxTime = state.lastTxTime;
            node.lastRxTime = state.lastRxTime;
            node.txCount = state.txCount;
            node.rxCount = state.rxCount;
            node.lastRxMeta = state.lastRxMeta;
          }
        } else {
          if (window._gsmBus?.nodes) delete window._gsmBus.nodes[inst.id];
          if (inst._state) {
            inst._state.registered = false;
            inst._gsmNodeRegistered = false;
          }
        }
      } catch (e) {
        console.warn('[GSM] step() error:', e.message);
      }
    },

    draw(ctx, inst, sim) {
      try {
        const { x, y } = inst;
        const w = inst.width || 104;
        const h = inst.height || 110;
        const isRunning = !!(sim && sim.isRunning);
        const busNode = window._gsmBus?.nodes[inst.id];
        const state = inst._state || { registered: false, signalBars: 4, txCount: 0, rxCount: 0, lastRxMeta: null, netLed: false };
        const color = g.color;
        const glow = g.glow;

        const lastRxMeta = busNode ? busNode.lastRxMeta : state.lastRxMeta;
        const txCount = busNode ? busNode.txCount : state.txCount;
        const rxCount = busNode ? busNode.rxCount : state.rxCount;
        const simInserted = inst.runtimeState?.simInserted ?? inst.props?.simInserted ?? true;
        const operatorName = inst.runtimeState?.operator || inst.props?.operator || 'Home Network';
        const netState = inst.runtimeState?.networkState || inst.props?.networkState || 'home';
        const sigBars = state.signalBars ?? 4;

        ctx.save();
        ctx.translate(x, y);

        const drawRR = (rx, ry, rw, rh, rad) => {
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
          else ctx.rect(rx, ry, rw, rh);
        };

        // Drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        drawRR(3, 5, w - 2, h - 10, 6);
        ctx.fill();

        // Main PCB body
        const bgGrad = ctx.createLinearGradient(0, 0, 0, h - 8);
        bgGrad.addColorStop(0, '#1a1f29');
        bgGrad.addColorStop(0.5, '#121721');
        bgGrad.addColorStop(1, '#0c1018');
        ctx.fillStyle = bgGrad;
        drawRR(0, 0, w, h - 8, 6);
        ctx.fill();

        // PCB border
        ctx.strokeStyle = isRunning ? color : 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 1.2;
        drawRR(0, 0, w, h - 8, 6);
        ctx.stroke();

        // Mounting holes
        const drawHole = (hx, hy) => {
          ctx.fillStyle = '#090d13';
          ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#d4af37';
          ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, Math.PI * 2); ctx.stroke();
        };
        drawHole(6, 6);
        drawHole(w - 6, 6);

        // Gold Antenna Connector + Antenna Rod
        const antX = w / 2;
        ctx.fillStyle = '#d4af37';
        ctx.fillRect(antX - 3, 3, 6, 3);
        ctx.strokeStyle = '#b8860b';
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(antX, 3);
        ctx.lineTo(antX, -10);
        ctx.stroke();
        ctx.fillStyle = '#f1c40f';
        ctx.beginPath();
        ctx.arc(antX, -10, 1.8, 0, Math.PI * 2);
        ctx.fill();

        // Animated Radio Waves when active
        if (isRunning && state.registered) {
          const now = Date.now();
          const txActive = now - (state.lastTxTime || 0) < 600;
          const rxActive = now - (state.lastRxTime || 0) < 600;
          const speed = txActive || rxActive ? 400 : 900;
          const phase = (now % speed) / speed;
          ctx.lineWidth = 1.2;
          for (let i = 0; i < 3; i++) {
            const opacity = Math.max(0, 1 - ((phase + i * 0.33) % 1));
            const radius = 3 + ((phase + i * 0.33) % 1) * 14;
            const waveCol = txActive ? 'rgba(243, 156, 18,' : rxActive ? 'rgba(52, 152, 219,' : `rgba(${parseInt(color.slice(1, 3), 16)}, ${parseInt(color.slice(3, 5), 16)}, ${parseInt(color.slice(5, 7), 16)},`;
            ctx.strokeStyle = `${waveCol} ${opacity * 0.8})`;
            ctx.beginPath();
            ctx.arc(antX, -10, radius, -Math.PI * 0.8, -Math.PI * 0.2);
            ctx.stroke();
          }
        }

        // Metal Shield / Cellular Transceiver Chip
        const chipX = 8;
        const chipY = 14;
        const chipW = w - 16;
        const chipH = 30;
        ctx.fillStyle = '#262c35';
        drawRR(chipX, chipY, chipW, chipH, 3);
        ctx.fill();
        ctx.strokeStyle = '#4a5568';
        ctx.lineWidth = 1;
        drawRR(chipX, chipY, chipW, chipH, 3);
        ctx.stroke();

        // Chip text
        ctx.fillStyle = '#ecf0f1';
        ctx.font = 'bold 7px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(g.tech, chipX + 5, chipY + 10);

        ctx.font = '6px monospace';
        ctx.fillStyle = color;
        ctx.fillText(v === '2g' ? 'SIM800L / SIM900' : v === '4g' ? 'Quectel EC25' : 'u-blox SARA-R5', chipX + 5, chipY + 20);

        // SIM Card Slot graphic on right side of chip
        const simSlotX = chipX + chipW - 22;
        const simSlotY = chipY + 4;
        const simSlotW = 18;
        const simSlotH = 22;
        ctx.fillStyle = '#1a202c';
        drawRR(simSlotX, simSlotY, simSlotW, simSlotH, 2);
        ctx.fill();
        ctx.strokeStyle = simInserted ? '#d4af37' : '#e74c3c';
        ctx.lineWidth = 0.8;
        drawRR(simSlotX, simSlotY, simSlotW, simSlotH, 2);
        ctx.stroke();

        // SIM card contact / badge
        ctx.fillStyle = simInserted ? '#f1c40f' : '#e74c3c';
        ctx.font = 'bold 5.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(simInserted ? 'SIM' : 'NO', simSlotX + simSlotW / 2, simSlotY + 10);
        ctx.fillText(simInserted ? 'OK' : 'SIM', simSlotX + simSlotW / 2, simSlotY + 17);

        // Status LEDs
        const ledY = 50;
        const drawLED = (lx, active, col, ledGlow, label) => {
          ctx.fillStyle = active ? col : '#161c24';
          ctx.beginPath(); ctx.arc(lx, ledY, 2.5, 0, Math.PI * 2); ctx.fill();
          if (active) {
            ctx.fillStyle = ledGlow;
            ctx.beginPath(); ctx.arc(lx, ledY, 4.5, 0, Math.PI * 2); ctx.fill();
          }
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.font = '5px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(label, lx, ledY + 8);
        };

        const txActiveNow = isRunning && (Date.now() - (state.lastTxTime || 0) < 300);
        const rxActiveNow = isRunning && (Date.now() - (state.lastRxTime || 0) < 300);

        drawLED(16, isRunning, '#2ecc71', 'rgba(46, 204, 113, 0.4)', 'PWR');
        drawLED(36, isRunning && state.registered && state.netLed, color, glow, 'NET');
        drawLED(56, txActiveNow, '#f39c12', 'rgba(243, 156, 18, 0.45)', 'TX');
        drawLED(74, rxActiveNow, '#3498db', 'rgba(52, 152, 219, 0.4)', 'RX');
        drawLED(90, isRunning && state.registered, '#1abc9c', 'rgba(26, 188, 156, 0.35)', 'STS');

        // OLED Status Display
        const oledX = 6;
        const oledY = 62;
        const oledW = w - 12;
        const oledH = 28;
        ctx.fillStyle = '#080d14';
        drawRR(oledX, oledY, oledW, oledH, 3);
        ctx.fill();
        ctx.strokeStyle = isRunning ? `rgba(${parseInt(color.slice(1, 3), 16)}, ${parseInt(color.slice(3, 5), 16)}, ${parseInt(color.slice(5, 7), 16)}, 0.35)` : 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 0.8;
        drawRR(oledX, oledY, oledW, oledH, 3);
        ctx.stroke();

        if (isRunning) {
          // Line 1: Tech & Signal Bars
          ctx.fillStyle = color;
          ctx.font = 'bold 7px monospace';
          ctx.textAlign = 'left';
          ctx.fillText(g.tech, oledX + 4, oledY + 8);

          ctx.textAlign = 'right';
          const barsStr = '▮'.repeat(Math.max(0, Math.min(5, sigBars))) + '▯'.repeat(Math.max(0, 5 - sigBars));
          ctx.fillText(barsStr, oledX + oledW - 4, oledY + 8);

          // Line 2: Operator & Net State
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          ctx.font = '6px monospace';
          ctx.textAlign = 'left';
          const opDisp = (operatorName.length > 10 ? operatorName.slice(0, 9) + '..' : operatorName).toUpperCase();
          ctx.fillText(opDisp, oledX + 4, oledY + 16);

          ctx.textAlign = 'right';
          const stateBadge = netState === 'home' ? 'HOME' : netState === 'roaming' ? 'ROAM' : netState === 'searching' ? 'SRCH' : 'OFF';
          ctx.fillStyle = netState === 'home' ? '#2ecc71' : netState === 'roaming' ? '#f39c12' : '#e74c3c';
          ctx.fillText(stateBadge, oledX + oledW - 4, oledY + 16);

          // Line 3: Traffic / Live Notification Banner
          ctx.textAlign = 'center';
          if (lastRxMeta && (Date.now() - lastRxMeta.time < 5000)) {
            ctx.fillStyle = '#f1c40f';
            let line = '';
            if (lastRxMeta.type === 'sms') line = `SMS: "${lastRxMeta.text ? (lastRxMeta.text.length > 14 ? lastRxMeta.text.slice(0, 13) + '..' : lastRxMeta.text) : ''}"`;
            else if (lastRxMeta.type === 'voice') line = `Voice ${lastRxMeta.action || 'Call'}`;
            else if (lastRxMeta.type === 'ussd') line = `USSD: ${lastRxMeta.result ? lastRxMeta.result.slice(0, 15) : 'OK'}`;
            else if (lastRxMeta.type === 'http') line = `HTTP ${lastRxMeta.status || 200}`;
            else if (lastRxMeta.type === 'mqtt') line = `MQTT [${lastRxMeta.topic || ''}]`;
            ctx.fillText(line, oledX + oledW / 2, oledY + 24);
          } else {
            ctx.fillStyle = 'rgba(255,255,255,0.5)';
            ctx.fillText(`TX:${txCount} RX:${rxCount} · ${simInserted ? 'SIM OK' : 'NO SIM'}`, oledX + oledW / 2, oledY + 24);
          }
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.2)';
          ctx.font = 'bold 7px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('POWER OFF', oledX + oledW / 2, oledY + 16);
        }

        // Header Pins
        const pinY = h - 6;
        ctx.fillStyle = '#111';
        drawRR(4, pinY - 3, w - 8, 3, 1);
        ctx.fill();
        pins.forEach((p) => {
          ctx.fillStyle = p.type === PIN_TYPE.POWER ? '#f1c40f' : p.type === PIN_TYPE.GND ? '#e74c3c' : '#d4af37';
          ctx.fillRect(p.x - 1.5, pinY, 3, 6);
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.font = '4.5px monospace';
          ctx.textAlign = 'center';
          ctx.fillText(p.label, p.x, pinY - 3);
        });

        if (inst.selected && typeof drawSelectionRect === 'function') {
          drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
        }

        ctx.restore();
      } catch (e) {
        try { ctx.restore(); } catch (_) { }
        console.warn('[GSM] draw() error:', e.message);
      }
    },
  };
}

defComp(gsmModuleDef('2g'));
defComp(gsmModuleDef('4g'));
defComp(gsmModuleDef('5g'));

/* ──────────────────── W5500 ETHERNET MODULE ──────────────────── */
defComp({
  id: 'w5500_module',
  name: 'W5500 Ethernet Module',
  category: 'Communication',
  icon: '🌐',
  desc: 'WIZnet W5500 SPI Ethernet module with integrated RJ45 MagJack, Link (Green) & Activity (Amber) LEDs, and hardware TCP/IP stack.',
  search: 'ethernet w5500 w5100 network rj45 lan web server tcp udp wiznet socket internet',
  width: 116,
  height: 84,

  defaultProps: {
    label: 'W5500 Ethernet',
    ipAddress: '192.168.1.177',
    gateway: '192.168.1.1',
    subnet: '255.255.255.0',
    dns: '192.168.1.1',
    mac: 'DE:AD:BE:EF:FE:ED',
    cableConnected: true,
  },

  interactive: [
    {
      id: 'toggle_cable',
      type: 'click',
      bounds: { x: 6, y: 10, width: 40, height: 50 },
      action(inst) {
        inst.props.cableConnected = !inst.props.cableConnected;
        if (window.CircuitCanvas && window.CircuitCanvas.render) {
          window.CircuitCanvas.render();
        }
      }
    },
    { field: 'label', label: 'Label', type: 'text' },
    { field: 'cableConnected', label: 'Ethernet Cable Connected', type: 'boolean' },
    { field: 'ipAddress', label: 'IP Address', type: 'text' },
    { field: 'gateway', label: 'Default Gateway', type: 'text' },
    { field: 'subnet', label: 'Subnet Mask', type: 'text' },
    { field: 'dns', label: 'DNS Server', type: 'text' },
    { field: 'mac', label: 'MAC Address', type: 'text' },
  ],

  contextMenu: [
    {
      label: 'Toggle Cable Connection',
      icon: '🔌',
      action(inst) {
        inst.props.cableConnected = !inst.props.cableConnected;
        if (window.CircuitCanvas && window.CircuitCanvas.render) {
          window.CircuitCanvas.render();
        }
      }
    },
    {
      label: 'Show Network Info',
      icon: 'ℹ️',
      action(inst) {
        var isConnected = inst.props && inst.props.cableConnected !== false;
        var ip = (inst.props && inst.props.ipAddress) || '192.168.1.177';
        if (window.ArduinoSim && window.ArduinoSim._ethernet && window.ArduinoSim._ethernet.initialized) {
          var eth = window.ArduinoSim._ethernet;
          if (eth.ip) ip = eth.ip.toString();
        }
        if (window._serialLog) {
          window._serialLog(
            '[W5500 Ethernet Module]\n' +
            '  IP:      ' + ip + '\n' +
            '  Gateway: ' + ((inst.props && inst.props.gateway) || '192.168.1.1') + '\n' +
            '  Subnet:  ' + ((inst.props && inst.props.subnet) || '255.255.255.0') + '\n' +
            '  MAC:     ' + ((inst.props && inst.props.mac) || 'DE:AD:BE:EF:FE:ED') + '\n' +
            '  Cable:   ' + (isConnected ? 'Connected (Link UP)' : 'Unplugged (Link DOWN)') + '\n',
            'system'
          );
        }
        if (window.App && typeof window.App.showToast === 'function') {
          window.App.showToast('W5500 IP: ' + ip + (isConnected ? ' (Link UP)' : ' (Link DOWN)'), 'info');
        }
      }
    }
  ],

  pins: [
    { id: 'VCC',  label: 'VCC',  type: PIN_TYPE.POWER,   x: 16, y: 84, side: 'bottom' },
    { id: 'GND',  label: 'GND',  type: PIN_TYPE.GND,     x: 28, y: 84, side: 'bottom' },
    { id: 'CS',   label: 'CS',   type: PIN_TYPE.DIGITAL, x: 40, y: 84, side: 'bottom' },
    { id: 'SCK',  label: 'SCK',  type: PIN_TYPE.DIGITAL, x: 52, y: 84, side: 'bottom' },
    { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 64, y: 84, side: 'bottom' },
    { id: 'MISO', label: 'MISO', type: PIN_TYPE.DIGITAL, x: 76, y: 84, side: 'bottom' },
    { id: 'RST',  label: 'RST',  type: PIN_TYPE.DIGITAL, x: 88, y: 84, side: 'bottom' },
    { id: 'INT',  label: 'INT',  type: PIN_TYPE.DIGITAL, x: 100, y: 84, side: 'bottom' },
  ],

  step(inst, sim) {
    if (!window._ethernetBus) {
      window._ethernetBus = {
        devices: {},
        pulseActivity(id) {
          if (id && this.devices[id]) {
            this.devices[id].lastActivity = Date.now();
          } else {
            for (var k in this.devices) {
              this.devices[k].lastActivity = Date.now();
            }
          }
        }
      };
    }

    var isRunning = !!(sim && sim.isRunning);
    var isPowered = true;
    var cc = window.CircuitCanvas;
    if (isRunning && cc && Array.isArray(cc.wires) && typeof cc._tracePinNet === 'function') {
      var vccNet = cc._tracePinNet(inst.id, 'VCC');
      var gndNet = cc._tracePinNet(inst.id, 'GND');
      var vccOk = !!(vccNet && Array.isArray(vccNet.sources) && vccNet.sources.some(function(s) { return s.voltage >= 3.0; }));
      var gndOk = !!(gndNet && Array.isArray(gndNet.grounds) && gndNet.grounds.some(function(g) { return g.type === 'gnd'; }));
      isPowered = vccOk && gndOk;
    }
    inst._isPowered = isPowered;

    if (isRunning && isPowered) {
      window._ethernetBus.devices[inst.id] = {
        id: inst.id,
        ipAddress: inst.props.ipAddress || '192.168.1.177',
        mac: inst.props.mac || 'DE:AD:BE:EF:FE:ED',
        gateway: inst.props.gateway || '192.168.1.1',
        subnet: inst.props.subnet || '255.255.255.0',
        cableConnected: inst.props.cableConnected !== false,
        lastActivity: inst._lastActivity || 0,
        triggerTxRx: function() {
          inst._lastActivity = Date.now();
          window._ethernetBus.pulseActivity(inst.id);
        }
      };
    } else {
      delete window._ethernetBus.devices[inst.id];
    }
  },

  draw(ctx, inst, sim) {
    var x = inst.x, y = inst.y;
    var w = inst.width || 116, h = inst.height || 84;
    var props = inst.props || {};
    var isRunning = !!(sim && sim.isRunning);
    var isPowered = inst._isPowered !== false;
    var cableConnected = props.cableConnected !== false;
    var lastActivity = inst._lastActivity || (window._ethernetBus && window._ethernetBus.devices[inst.id] && window._ethernetBus.devices[inst.id].lastActivity) || 0;
    var isActActive = isRunning && isPowered && (Date.now() - lastActivity < 200);

    ctx.save();
    ctx.translate(x, y);

    // ── 1. Blue PCB Base ──
    var pcbGrad = ctx.createLinearGradient(0, 0, w, h);
    pcbGrad.addColorStop(0, '#0c2e5a');
    pcbGrad.addColorStop(1, '#06172d');
    ctx.fillStyle = pcbGrad;
    drawRoundedRect(ctx, 0, 0, w, h - 8, 4);
    ctx.fill();
    ctx.strokeStyle = '#1b4a84';
    ctx.lineWidth = 1;
    ctx.stroke();

    // ── 2. Corner Mounting Holes with Annular Rings ──
    var holes = [[5, 5], [w - 5, 5], [5, h - 13], [w - 5, h - 13]];
    for (var i = 0; i < holes.length; i++) {
      ctx.fillStyle = 'rgba(212, 175, 55, 0.4)';
      ctx.beginPath();
      ctx.arc(holes[i][0], holes[i][1], 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#06172d';
      ctx.beginPath();
      ctx.arc(holes[i][0], holes[i][1], 1.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── 3. Silkscreen Labels ──
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 6.5px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('W5500 ETHERNET', 50, 13);
    ctx.fillStyle = '#68a0dc';
    ctx.font = '5px monospace';
    ctx.fillText('SPI TCP/IP', 50, 21);

    // Mini IP address silkscreen / label
    var ipStr = props.ipAddress || '192.168.1.177';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    drawRoundedRect(ctx, 49, 25, 62, 11, 2);
    ctx.fill();
    ctx.fillStyle = cableConnected ? '#00e5ff' : '#888888';
    ctx.font = 'bold 5px monospace';
    ctx.fillText(ipStr, 52, 33);

    // ── 4. W5500 IC (QFN) ──
    var chipX = 56, chipY = 41, chipS = 18;
    // QFN Silver Lead Pins
    ctx.fillStyle = '#b0b8c4';
    for (var p = 0; p < 4; p++) {
      var po = chipX + 2 + p * 4;
      ctx.fillRect(po, chipY - 1.5, 2, 1.5);
      ctx.fillRect(po, chipY + chipS, 2, 1.5);
      var py = chipY + 2 + p * 4;
      ctx.fillRect(chipX - 1.5, py, 1.5, 2);
      ctx.fillRect(chipX + chipS, py, 1.5, 2);
    }
    // Chip Body
    ctx.fillStyle = '#1e2229';
    drawRoundedRect(ctx, chipX, chipY, chipS, chipS, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#323842';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // Pin 1 Dot
    ctx.fillStyle = '#838e9c';
    ctx.beginPath();
    ctx.arc(chipX + 3, chipY + 3, 0.8, 0, Math.PI * 2);
    ctx.fill();
    // Chip Silkscreen
    ctx.fillStyle = '#ced4da';
    ctx.font = 'bold 3.8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('WIZnet', chipX + chipS / 2, chipY + 8);
    ctx.fillText('W5500', chipX + chipS / 2, chipY + 13);

    // ── 5. Crystal Oscillator (25.000 MHz) ──
    var oscX = 84, oscY = 44;
    var oscGrad = ctx.createLinearGradient(oscX, oscY, oscX + 16, oscY + 8);
    oscGrad.addColorStop(0, '#e0e4e8');
    oscGrad.addColorStop(0.5, '#adb5bd');
    oscGrad.addColorStop(1, '#868e96');
    ctx.fillStyle = oscGrad;
    drawRoundedRect(ctx, oscX, oscY, 16, 8, 3);
    ctx.fill();
    ctx.fillStyle = '#333333';
    ctx.font = '3.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('25.000', oscX + 8, oscY + 5.5);

    // ── 6. RJ45 MagJack Connector (Left Side) ──
    var rjX = 6, rjY = 10, rjW = 38, rjH = 48;
    // Metallic Shield Shadow & Body
    var metalGrad = ctx.createLinearGradient(rjX, rjY, rjX + rjW, rjY + rjH);
    metalGrad.addColorStop(0, '#d1d5db');
    metalGrad.addColorStop(0.3, '#9ca3af');
    metalGrad.addColorStop(0.7, '#6b7280');
    metalGrad.addColorStop(1, '#4b5563');
    ctx.fillStyle = metalGrad;
    drawRoundedRect(ctx, rjX, rjY, rjW, rjH, 3);
    ctx.fill();
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Shielding Tabs & Bevels
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 0.6;
    ctx.strokeRect(rjX + 2, rjY + 2, rjW - 4, rjH - 4);

    // Inner Cavity (Receptacle Slot)
    ctx.fillStyle = '#111827';
    drawRoundedRect(ctx, rjX + 6, rjY + 11, rjW - 12, rjH - 16, 2);
    ctx.fill();

    // 8 Gold Wire Contacts
    ctx.fillStyle = '#d4af37';
    for (var g = 0; g < 8; g++) {
      ctx.fillRect(rjX + 9 + g * 2.4, rjY + 13, 1.2, 7);
    }

    // Ethernet Cable Plug / Status Overlay
    if (cableConnected) {
      // Cable boot plug entering the jack
      ctx.fillStyle = '#2563eb';
      drawRoundedRect(ctx, rjX + 9, rjY + 23, rjW - 18, 16, 2);
      ctx.fill();
      // Cable latch tab
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(rjX + 15, rjY + 26, 8, 10);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 4.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CAT5e', rjX + 19, rjY + 34);
    } else {
      ctx.fillStyle = '#ef4444';
      ctx.font = 'bold 4.2px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('NO CABLE', rjX + 19, rjY + 31);
    }

    // ── 7. Integrated MagJack LEDs ──
    // Left: Green Link LED
    var linkLedX = rjX + 5, linkLedY = rjY + 4.5;
    var linkOn = isRunning && isPowered && cableConnected;
    ctx.fillStyle = linkOn ? '#10b981' : '#064e3b';
    if (linkOn) {
      ctx.shadowColor = '#10b981';
      ctx.shadowBlur = 6;
    }
    drawRoundedRect(ctx, linkLedX, linkLedY, 5, 3.5, 1);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Right: Amber Activity LED
    var actLedX = rjX + rjW - 10, actLedY = rjY + 4.5;
    var actOn = isRunning && isActActive;
    ctx.fillStyle = actOn ? '#f59e0b' : '#78350f';
    if (actOn) {
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 6;
    }
    drawRoundedRect(ctx, actLedX, actLedY, 5, 3.5, 1);
    ctx.fill();
    ctx.shadowBlur = 0;

    // MagJack LED Silkscreen
    ctx.font = 'bold 3.5px monospace';
    ctx.fillStyle = '#111827';
    ctx.textAlign = 'center';
    ctx.fillText('LNK', linkLedX + 2.5, linkLedY - 1);
    ctx.fillText('ACT', actLedX + 2.5, actLedY - 1);

    // ── 8. Pin Header Strip & Pin Labels (Bottom) ──
    var pins = inst.pins || this.pins || [];
    var pinY = h - 8;

    // Black Header Plastic Block
    ctx.fillStyle = '#111827';
    drawRoundedRect(ctx, 8, pinY - 4, w - 16, 6, 1);
    ctx.fill();
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    for (var k = 0; k < pins.length; k++) {
      var p = pins[k];
      // Gold pad
      ctx.fillStyle = '#d4af37';
      ctx.beginPath();
      ctx.arc(p.x, pinY - 1, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // Hole
      ctx.fillStyle = '#0b0f19';
      ctx.beginPath();
      ctx.arc(p.x, pinY - 1, 1.1, 0, Math.PI * 2);
      ctx.fill();

      // Pin Label
      var isPwr = p.type === PIN_TYPE.POWER;
      var isGnd = p.type === PIN_TYPE.GND;
      ctx.fillStyle = isPwr ? '#f87171' : isGnd ? '#9ca3af' : '#60a5fa';
      ctx.font = 'bold 4.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, pinY - 6);
    }

    // ── 9. Selection Outline ──
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
    }

    ctx.restore();
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * MCP2515 Stand-Alone CAN Controller with TJA1050 CAN Transceiver
 * ───────────────────────────────────────────────────────────────────────────── */
defComp({
  id: 'mcp2515_can',
  name: 'MCP2515 CAN Bus Module',
  category: 'Communication',
  icon: '🚘',
  desc: 'MCP2515 Stand-Alone CAN Controller with TJA1050 High-Speed CAN Transceiver. SPI interface up to 10 MHz, standard (11-bit) and extended (29-bit) CAN 2.0B frames with on-board 120Ω termination.',
  search: 'can bus mcp2515 tja1050 automotive obd controller transceiver spi',
  width: 104,
  height: 74,

  defaultProps: {
    baudRate: 500000,
    oscFreq: 8,
    termination: true,
    nodeIndex: 0,
  },

  interactive: [
    {
      field: 'baudRate', label: 'Baud Rate', type: 'select',
      options: [
        { value: 125000, label: '125 kbps' },
        { value: 250000, label: '250 kbps' },
        { value: 500000, label: '500 kbps (Default)' },
        { value: 1000000, label: '1 Mbps' }
      ]
    },
    {
      field: 'oscFreq', label: 'Crystal Oscillator', type: 'select',
      options: [
        { value: 8, label: '8 MHz (Standard)' },
        { value: 16, label: '16 MHz' }
      ]
    },
    { field: 'termination', label: '120Ω Termination (J1)', type: 'boolean' },
    { field: 'nodeIndex', label: 'Board Node (0=B1, 1=B2)', type: 'number', min: 0, max: 7, step: 1 }
  ],

  pins: [
    { id: 'VCC',   label: 'VCC',   type: PIN_TYPE.POWER,   x: 12, y: 74, side: 'bottom' },
    { id: 'GND',   label: 'GND',   type: PIN_TYPE.GND,     x: 24, y: 74, side: 'bottom' },
    { id: 'CS',    label: 'CS',    type: PIN_TYPE.DIGITAL, x: 36, y: 74, side: 'bottom' },
    { id: 'SO',    label: 'SO',    type: PIN_TYPE.DIGITAL, x: 48, y: 74, side: 'bottom' },
    { id: 'SI',    label: 'SI',    type: PIN_TYPE.DIGITAL, x: 60, y: 74, side: 'bottom' },
    { id: 'SCK',   label: 'SCK',   type: PIN_TYPE.DIGITAL, x: 72, y: 74, side: 'bottom' },
    { id: 'INT',   label: 'INT',   type: PIN_TYPE.DIGITAL, x: 84, y: 74, side: 'bottom' },
    { id: 'CAN_H', label: 'CAN_H', type: PIN_TYPE.SIGNAL,  x: 104, y: 22, side: 'right' },
    { id: 'CAN_L', label: 'CAN_L', type: PIN_TYPE.SIGNAL,  x: 104, y: 50, side: 'right' },
  ],

  step(inst, sim) {
    if (!window._canBus) {
      window._canBus = { nodes: {}, modules: {} };
    }
    if (!window._canBus.modules) {
      window._canBus.modules = {};
    }

    if (!inst._state) {
      inst._state = {
        lastTxTime: 0,
        lastRxTime: 0,
        intActive: false
      };
    }

    var isRunning = !!(sim && sim.isRunning);
    if (isRunning) {
      // Determine board index from CS pin wiring or prop
      var bIdx = inst.props && inst.props.nodeIndex != null ? Number(inst.props.nodeIndex) : 0;
      if (window.CircuitCanvas && window.CircuitCanvas.wires) {
        var csTarget = window.CircuitCanvas._getWireTarget ? window.CircuitCanvas._getWireTarget(inst.id, 'CS') : null;
        if (csTarget && csTarget.instId) {
          var targetComp = window.CircuitCanvas.components.find(function(c) { return c.id === csTarget.instId; });
          if (targetComp && targetComp.id) {
            var bIndex = window.CircuitCanvas.getBoardIndex ? window.CircuitCanvas.getBoardIndex(targetComp.id) : null;
            if (bIndex != null && bIndex >= 0) bIdx = bIndex;
          }
        }
      }

      window._canBus.modules[inst.id] = {
        id: inst.id,
        inst: inst,
        boardIndex: bIdx,
        props: inst.props || {},
        lastTxTime: inst._state.lastTxTime,
        lastRxTime: inst._state.lastRxTime
      };

      // Check if node has unread messages in its queue
      var node = window._canBus.nodes && window._canBus.nodes[bIdx];
      var hasMsg = node && node.rxQueue && node.rxQueue.length > 0;
      if (hasMsg) {
        inst._state.intActive = true;
        if (inst.setPin) inst.setPin('INT', 0); // Active-low interrupt
      } else {
        inst._state.intActive = false;
        if (inst.setPin) inst.setPin('INT', 1);
      }
    } else {
      delete window._canBus.modules[inst.id];
      if (inst._state) {
        inst._state.intActive = false;
      }
    }
  },

  draw(ctx, inst, sim) {
    var x = inst.x, y = inst.y;
    var w = inst.width || 104, h = inst.height || 74;
    var props = inst.props || {};
    var isRunning = !!(sim && sim.isRunning);
    var state = inst._state || { lastTxTime: 0, lastRxTime: 0 };

    var isTxActive = isRunning && (Date.now() - state.lastTxTime < 150);
    var isRxActive = isRunning && (Date.now() - state.lastRxTime < 150);

    ctx.save();
    ctx.translate(x, y);

    // ── 1. Deep Blue PCB Base ──
    var pcbGrad = ctx.createLinearGradient(0, 0, w, h);
    pcbGrad.addColorStop(0, '#0c2d59');
    pcbGrad.addColorStop(1, '#051833');
    ctx.fillStyle = pcbGrad;
    drawRoundedRect(ctx, 0, 0, w, h, 4);
    ctx.fill();
    ctx.strokeStyle = '#1b4a85';
    ctx.lineWidth = 1;
    ctx.stroke();

    // ── 2. Gold Mounting Holes ──
    var holes = [[5, 5], [w - 5, 5], [5, h - 5], [w - 5, h - 5]];
    for (var i = 0; i < holes.length; i++) {
      ctx.fillStyle = 'rgba(212, 175, 55, 0.4)';
      ctx.beginPath();
      ctx.arc(holes[i][0], holes[i][1], 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#051833';
      ctx.beginPath();
      ctx.arc(holes[i][0], holes[i][1], 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // ── 3. Silkscreen Labels ──
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('MCP2515 CAN BUS', 10, 13);
    ctx.fillStyle = '#63b3ed';
    ctx.font = '5px monospace';
    ctx.fillText('TJA1050 SPI 10MHz', 10, 21);

    // ── 4. MCP2515 Stand-Alone Controller IC (SO-18) ──
    var chipX = 14, chipY = 28, chipW = 28, chipH = 18;
    ctx.fillStyle = '#1e2430';
    ctx.fillRect(chipX, chipY, chipW, chipH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(chipX, chipY, chipW, chipH);
    // IC Pin Notch & Label
    ctx.fillStyle = '#0b0f19';
    ctx.beginPath();
    ctx.arc(chipX, chipY + chipH / 2, 2, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 4.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MCP2515', chipX + chipW / 2, chipY + chipH / 2 + 1.5);

    // IC Silver Leads (Top & Bottom)
    ctx.fillStyle = '#94a3b8';
    for (var lp = 0; lp < 5; lp++) {
      ctx.fillRect(chipX + 3 + lp * 5, chipY - 1.5, 2, 1.5);
      ctx.fillRect(chipX + 3 + lp * 5, chipY + chipH, 2, 1.5);
    }

    // ── 5. TJA1050 Transceiver IC (SO-8) ──
    var tjaX = 50, tjaY = 29, tjaW = 16, tjaH = 16;
    ctx.fillStyle = '#1e2430';
    ctx.fillRect(tjaX, tjaY, tjaW, tjaH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(tjaX, tjaY, tjaW, tjaH);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 4px monospace';
    ctx.fillText('TJA', tjaX + tjaW / 2, tjaY + 7);
    ctx.fillText('1050', tjaX + tjaW / 2, tjaY + 13);

    // ── 6. Crystal Oscillator (HC-49S Metallic Oval Can) ──
    var xtalX = 72, xtalY = 16;
    ctx.fillStyle = '#cbd5e1';
    drawRoundedRect(ctx, xtalX, xtalY, 15, 8, 3.5);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.6;
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 3.5px monospace';
    ctx.fillText((props.oscFreq || 8) + '.000', xtalX + 7.5, xtalY + 5.5);

    // ── 7. Termination Jumper J1 (120Ω) ──
    var j1X = 72, j1Y = 32;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(j1X, j1Y, 14, 10);
    ctx.strokeStyle = '#334155';
    ctx.strokeRect(j1X, j1Y, 14, 10);
    ctx.fillStyle = props.termination !== false ? '#eab308' : '#475569';
    ctx.fillRect(j1X + 2, j1Y + 2, 10, 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 4px monospace';
    ctx.fillText('120R', j1X + 7, j1Y + 16);

    // ── 8. Status LEDs: PWR, TX, RX ──
    var ledY = 50;
    // PWR (Red)
    ctx.fillStyle = isRunning ? '#ef4444' : '#450a0a';
    ctx.beginPath();
    ctx.arc(15, ledY, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '3.5px monospace';
    ctx.fillText('PWR', 15, ledY + 6);

    // TX (Amber)
    ctx.fillStyle = isTxActive ? '#f59e0b' : '#451a03';
    ctx.beginPath();
    ctx.arc(28, ledY, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('TX', 28, ledY + 6);

    // RX (Green)
    ctx.fillStyle = isRxActive ? '#10b981' : '#022c22';
    ctx.beginPath();
    ctx.arc(41, ledY, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('RX', 41, ledY + 6);

    // ── 9. Screw Terminal Block (CAN_H, CAN_L) on Right Edge ──
    var termX = w - 16, termY = 12, termW = 16, termH = 48;
    ctx.fillStyle = '#1e40af'; // Blue terminal block body
    drawRoundedRect(ctx, termX, termY, termW, termH, 2);
    ctx.fill();
    ctx.strokeStyle = '#1d4ed8';
    ctx.stroke();

    // Two terminal cells
    var screwPos = [22, 50];
    var labels = ['CAN_H', 'CAN_L'];
    for (var s = 0; s < screwPos.length; s++) {
      var sy = screwPos[s];
      // Circular terminal entry
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(termX + 8, sy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      // Silver screw top with slotted head
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(termX + 8, sy, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(termX + 5.5, sy - 2.5);
      ctx.lineTo(termX + 10.5, sy + 2.5);
      ctx.stroke();

      // Silkscreen text
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 4.5px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(labels[s], termX - 2, sy + 1.5);
    }

    // ── 10. Bottom SPI Pin Header ──
    var pins = [
      { label: 'VCC', x: 12, pwr: true },
      { label: 'GND', x: 24, gnd: true },
      { label: 'CS',  x: 36 },
      { label: 'SO',  x: 48 },
      { label: 'SI',  x: 60 },
      { label: 'SCK', x: 72 },
      { label: 'INT', x: 84 },
    ];
    for (var p = 0; p < pins.length; p++) {
      var pin = pins[p];
      // Gold pad
      ctx.fillStyle = '#d4af37';
      ctx.beginPath();
      ctx.arc(pin.x, h - 1, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // Hole
      ctx.fillStyle = '#051833';
      ctx.beginPath();
      ctx.arc(pin.x, h - 1, 1.1, 0, Math.PI * 2);
      ctx.fill();

      // Pin label
      ctx.fillStyle = pin.pwr ? '#f87171' : pin.gnd ? '#9ca3af' : '#60a5fa';
      ctx.font = 'bold 4.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pin.label, pin.x, h - 5.5);
    }

    // ── 11. Selection Outline ──
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
    }

    ctx.restore();
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * Shared Network Hardware Drawing Helpers (RJ45 Ports, Chassis, Status LEDs)
 * ───────────────────────────────────────────────────────────────────────────── */
function _drawNetworkChassis(ctx, w, h, accentColor, powered) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  drawRoundedRect(ctx, 3, 4, w - 2, h - 2, 6);
  ctx.fill();

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#273244');
  grad.addColorStop(0.5, '#1a2230');
  grad.addColorStop(1, '#101620');
  ctx.fillStyle = grad;
  drawRoundedRect(ctx, 0, 0, w, h, 6);
  ctx.fill();

  ctx.strokeStyle = powered ? (accentColor || '#38bdf8') : '#334155';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Top accent strip
  ctx.fillStyle = powered ? (accentColor || '#38bdf8') : '#475569';
  drawRoundedRect(ctx, 8, 2, w - 16, 2.2, 1);
  ctx.fill();
}

function _drawRj45PortArray(ctx, inst, pins, chassisH, powered) {
  const topo = (typeof window !== 'undefined' && window.NetworkTopology) ? window.NetworkTopology : null;
  const st = topo ? topo.getState(inst.id) : null;
  const now = Date.now();

  for (let i = 0; i < pins.length; i++) {
    const p = pins[i];
    const portState = st && st.ports && st.ports[p.id];
    const isUp = !!(powered && portState && portState.up);
    const isActive = !!(isUp && portState && (now - portState.lastActivity < 280));
    const px = p.x - 9;
    const py = chassisH - 18;

    // Metallic RJ45 housing
    ctx.fillStyle = '#334155';
    drawRoundedRect(ctx, px, py, 18, 15, 2);
    ctx.fill();
    ctx.strokeStyle = isUp ? '#64748b' : '#1e293b';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Inner jack cavity
    ctx.fillStyle = '#090d16';
    drawRoundedRect(ctx, px + 3, py + 4, 12, 9, 1.5);
    ctx.fill();

    // Gold pins inside cavity
    ctx.fillStyle = '#eab308';
    for (let g = 0; g < 4; g++) {
      ctx.fillRect(px + 4.8 + g * 2.5, py + 5, 1, 3.5);
    }

    // Left Link LED (Green) & Right Activity LED (Amber)
    ctx.fillStyle = isUp ? '#10b981' : '#064e3b';
    ctx.fillRect(px + 2, py + 1.5, 4, 2);
    ctx.fillStyle = isActive ? '#f59e0b' : '#451a03';
    ctx.fillRect(px + 12, py + 1.5, 4, 2);

    // Port label
    ctx.fillStyle = p.id === 'WAN' ? '#fbbf24' : (p.id === 'UPLINK' ? '#38bdf8' : '#cbd5e1');
    ctx.font = 'bold 5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, p.x, py - 2.5);
  }
}

/* ─────────────────────────────────────────────────────────────────────────────
 * 1. Ethernet Hub (Layer 1 Multi-Port Repeater)
 * ───────────────────────────────────────────────────────────────────────────── */
defComp({
  id: 'network_hub',
  name: 'Ethernet Hub (L1)',
  category: 'Communication',
  icon: '🔌',
  desc: '4-port Layer-1 Ethernet repeater hub. Floods every incoming frame to all other active ports (shared collision domain).',
  search: 'hub ethernet repeater lan network layer1 collision port',
  width: 120,
  height: 68,

  defaultProps: {
    label: '4-Port Hub',
    powered: true,
  },

  interactive: [
    { field: 'label', label: 'Label', type: 'text' },
    { field: 'powered', label: 'Power On', type: 'boolean' },
  ],

  contextMenu: [
    {
      label: 'Inspect Hub Ports & Traffic',
      icon: '🔍',
      action(inst) {
        if (window.NetworkDeviceModal) window.NetworkDeviceModal.open(inst);
      }
    },
    {
      label: 'Toggle Power',
      icon: '⚡',
      action(inst) {
        inst.props = inst.props || {};
        inst.props.powered = inst.props.powered === false;
        window.NetworkTopology?.rebuildLinks();
        window.CircuitCanvas?.render?.();
      }
    },
    {
      label: 'Reset Traffic Counters',
      icon: '🧹',
      action(inst) {
        const st = window.NetworkTopology?.ensureState(inst);
        if (st) {
          st.rxPackets = 0;
          st.txPackets = 0;
          st.floodCount = 0;
          st.logs = [];
        }
        window.CircuitCanvas?.render?.();
      }
    },
  ],

  pins: [
    { id: 'PORT1', label: 'P1', type: PIN_TYPE.SIGNAL, x: 24, y: 68, side: 'bottom' },
    { id: 'PORT2', label: 'P2', type: PIN_TYPE.SIGNAL, x: 48, y: 68, side: 'bottom' },
    { id: 'PORT3', label: 'P3', type: PIN_TYPE.SIGNAL, x: 72, y: 68, side: 'bottom' },
    { id: 'PORT4', label: 'P4', type: PIN_TYPE.SIGNAL, x: 96, y: 68, side: 'bottom' },
  ],

  step(inst) {
    if (window.NetworkTopology) {
      window.NetworkTopology.ensureState(inst);
      window.NetworkTopology.rebuildLinks();
    }
  },

  draw(ctx, inst) {
    const { x, y } = inst;
    const w = inst.width || 120;
    const h = inst.height || 68;
    const powered = inst.props?.powered !== false;
    const st = window.NetworkTopology?.getState(inst.id);
    const isBusy = !!(powered && st && (Date.now() - st.lastActivity < 280));

    ctx.save();
    ctx.translate(x, y);

    _drawNetworkChassis(ctx, w, h, '#f59e0b', powered);

    // Header badge
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ETHERNET HUB (L1)', 8, 15);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '5.5px monospace';
    ctx.fillText('10BASE-T REPEATER · FLOODS ALL', 8, 24);

    // Status LEDs (PWR & COL/ACT)
    ctx.fillStyle = powered ? '#10b981' : '#334155';
    ctx.beginPath();
    ctx.arc(w - 22, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isBusy ? '#f59e0b' : '#451a03';
    ctx.beginPath();
    ctx.arc(w - 11, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#64748b';
    ctx.font = '4.2px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PWR', w - 22, 20);
    ctx.fillText('ACT', w - 11, 20);

    // Flood counter bar
    ctx.fillStyle = '#090d16';
    drawRoundedRect(ctx, 8, 29, w - 16, 11, 2);
    ctx.fill();
    ctx.fillStyle = powered ? '#fbbf24' : '#64748b';
    ctx.font = '5.5px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`FLOOD:${st ? st.floodCount : 0} RX:${st ? st.rxPackets : 0} TX:${st ? st.txPackets : 0}`, 12, 36.5);

    _drawRj45PortArray(ctx, inst, inst.pins || this.pins, h, powered);

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
    }
    ctx.restore();
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * 2. Network Switch (Layer 2 Learning Switch with MAC Table)
 * ───────────────────────────────────────────────────────────────────────────── */
defComp({
  id: 'network_switch',
  name: 'Network Switch (L2)',
  category: 'Communication',
  icon: '🔀',
  desc: '5-port Layer-2 Ethernet switch with dynamic MAC address learning, unicast forwarding, and broadcast flooding.',
  search: 'switch ethernet layer2 mac table lan uplink network',
  width: 146,
  height: 74,

  defaultProps: {
    label: 'L2 Switch',
    powered: true,
  },

  interactive: [
    { field: 'label', label: 'Label', type: 'text' },
    { field: 'powered', label: 'Power On', type: 'boolean' },
  ],

  contextMenu: [
    {
      label: 'View MAC Address Table & Ports',
      icon: '📋',
      action(inst) {
        if (window.NetworkDeviceModal) window.NetworkDeviceModal.open(inst);
      }
    },
    {
      label: 'Clear MAC Address Table',
      icon: '🧹',
      action(inst) {
        const st = window.NetworkTopology?.ensureState(inst);
        if (st) {
          st.macTable = {};
          window.NetworkTopology?._pushLog(inst, 'MAC address table cleared');
        }
        window.CircuitCanvas?.render?.();
      }
    },
    {
      label: 'Toggle Power',
      icon: '⚡',
      action(inst) {
        inst.props = inst.props || {};
        inst.props.powered = inst.props.powered === false;
        window.NetworkTopology?.rebuildLinks();
        window.CircuitCanvas?.render?.();
      }
    },
  ],

  pins: [
    { id: 'PORT1',  label: 'P1',  type: PIN_TYPE.SIGNAL, x: 23,  y: 74, side: 'bottom' },
    { id: 'PORT2',  label: 'P2',  type: PIN_TYPE.SIGNAL, x: 48,  y: 74, side: 'bottom' },
    { id: 'PORT3',  label: 'P3',  type: PIN_TYPE.SIGNAL, x: 73,  y: 74, side: 'bottom' },
    { id: 'PORT4',  label: 'P4',  type: PIN_TYPE.SIGNAL, x: 98,  y: 74, side: 'bottom' },
    { id: 'UPLINK', label: 'UP',  type: PIN_TYPE.SIGNAL, x: 123, y: 74, side: 'bottom' },
  ],

  step(inst) {
    if (window.NetworkTopology) {
      window.NetworkTopology.ensureState(inst);
      window.NetworkTopology.rebuildLinks();
    }
  },

  draw(ctx, inst) {
    const { x, y } = inst;
    const w = inst.width || 146;
    const h = inst.height || 74;
    const powered = inst.props?.powered !== false;
    const st = window.NetworkTopology?.getState(inst.id);
    const macCount = st && st.macTable ? Object.keys(st.macTable).length : 0;

    ctx.save();
    ctx.translate(x, y);

    _drawNetworkChassis(ctx, w, h, '#06b6d4', powered);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7.2px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('GIGABIT SWITCH (L2)', 8, 15);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '5.5px monospace';
    ctx.fillText('STORE & FORWARD · MAC LEARNING', 8, 24);

    // Mini status OLED
    ctx.fillStyle = '#090d16';
    drawRoundedRect(ctx, 8, 29, w - 16, 13, 2);
    ctx.fill();
    ctx.fillStyle = powered ? '#22d3ee' : '#64748b';
    ctx.font = '5.5px monospace';
    ctx.fillText(`MACs:${macCount}  RX:${st ? st.rxPackets : 0}  TX:${st ? st.txPackets : 0}`, 12, 37.5);

    // PWR LED
    ctx.fillStyle = powered ? '#10b981' : '#334155';
    ctx.beginPath();
    ctx.arc(w - 12, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();

    _drawRj45PortArray(ctx, inst, inst.pins || this.pins, h, powered);

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
    }
    ctx.restore();
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * 3. Network Router (Layer 3 WAN/LAN Gateway + DHCP + NAT)
 * ───────────────────────────────────────────────────────────────────────────── */
defComp({
  id: 'network_router',
  name: 'Network Router (L3)',
  category: 'Communication',
  icon: '📡',
  desc: 'Layer-3 Router with 1 WAN + 4 LAN ports, subnet routing, NAT, ARP table, and built-in DHCP server.',
  search: 'router gateway wan lan dhcp nat layer3 subnet ip network',
  width: 152,
  height: 86,

  defaultProps: {
    label: 'L3 Router',
    lanIp: '192.168.1.1',
    lanSubnet: '255.255.255.0',
    wanIp: '10.0.0.2',
    wanSubnet: '255.255.255.0',
    wanGateway: '10.0.0.1',
    dhcpEnabled: true,
    dhcpStart: '192.168.1.100',
    dhcpEnd: '192.168.1.200',
    natEnabled: true,
    mac: '02:00:52:00:00:01',
    powered: true,
  },

  interactive: [
    { field: 'label', label: 'Label', type: 'text' },
    { field: 'lanIp', label: 'LAN IP', type: 'text' },
    { field: 'lanSubnet', label: 'LAN Subnet', type: 'text' },
    { field: 'wanIp', label: 'WAN IP', type: 'text' },
    { field: 'wanGateway', label: 'WAN Gateway', type: 'text' },
    { field: 'dhcpEnabled', label: 'DHCP Server', type: 'boolean' },
    { field: 'dhcpStart', label: 'DHCP Start', type: 'text' },
    { field: 'dhcpEnd', label: 'DHCP End', type: 'text' },
    { field: 'natEnabled', label: 'Enable NAT', type: 'boolean' },
    { field: 'powered', label: 'Power On', type: 'boolean' },
  ],

  contextMenu: [
    {
      label: 'Open Router Console (DHCP / ARP / Routes)',
      icon: '📡',
      action(inst) {
        if (window.NetworkDeviceModal) window.NetworkDeviceModal.open(inst);
      }
    },
    {
      label: 'Release All DHCP Leases',
      icon: '🧹',
      action(inst) {
        const st = window.NetworkTopology?.ensureState(inst);
        if (st) {
          st.dhcpLeases = {};
          window.NetworkTopology?._pushLog(inst, 'Released all DHCP leases');
        }
        window.CircuitCanvas?.render?.();
      }
    },
    {
      label: 'Toggle Power',
      icon: '⚡',
      action(inst) {
        inst.props = inst.props || {};
        inst.props.powered = inst.props.powered === false;
        window.NetworkTopology?.rebuildLinks();
        window.CircuitCanvas?.render?.();
      }
    },
  ],

  pins: [
    { id: 'WAN',  label: 'WAN',  type: PIN_TYPE.SIGNAL, x: 24,  y: 86, side: 'bottom' },
    { id: 'LAN1', label: 'L1',   type: PIN_TYPE.SIGNAL, x: 52,  y: 86, side: 'bottom' },
    { id: 'LAN2', label: 'L2',   type: PIN_TYPE.SIGNAL, x: 77,  y: 86, side: 'bottom' },
    { id: 'LAN3', label: 'L3',   type: PIN_TYPE.SIGNAL, x: 102, y: 86, side: 'bottom' },
    { id: 'LAN4', label: 'L4',   type: PIN_TYPE.SIGNAL, x: 127, y: 86, side: 'bottom' },
  ],

  step(inst) {
    if (window.NetworkTopology) {
      window.NetworkTopology.ensureState(inst);
      window.NetworkTopology.rebuildLinks();
    }
  },

  draw(ctx, inst) {
    const { x, y } = inst;
    const w = inst.width || 152;
    const h = inst.height || 86;
    const p = inst.props || {};
    const powered = p.powered !== false;
    const st = window.NetworkTopology?.getState(inst.id);
    const leases = st && st.dhcpLeases ? Object.keys(st.dhcpLeases).length : 0;

    ctx.save();
    ctx.translate(x, y);

    // Side antennas
    const drawAnt = (ax) => {
      ctx.fillStyle = '#334155';
      drawRoundedRect(ctx, ax, -10, 5, 13, 2);
      ctx.fill();
      ctx.fillStyle = powered ? '#38bdf8' : '#475569';
      ctx.fillRect(ax + 1, -10, 3, 3);
    };
    drawAnt(10);
    drawAnt(w - 15);

    _drawNetworkChassis(ctx, w, h, '#8b5cf6', powered);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 7.2px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ROUTER (L3 GATEWAY)', 8, 15);

    // Status OLED box
    ctx.fillStyle = '#090d16';
    drawRoundedRect(ctx, 8, 21, w - 16, 33, 3);
    ctx.fill();
    ctx.strokeStyle = powered ? 'rgba(139,92,246,0.45)' : '#1e293b';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    ctx.font = '5.5px monospace';
    ctx.fillStyle = powered ? '#38bdf8' : '#64748b';
    ctx.fillText(`LAN: ${p.lanIp || '192.168.1.1'}`, 12, 30);
    ctx.fillStyle = powered ? '#fbbf24' : '#64748b';
    ctx.fillText(`WAN: ${p.wanIp || '10.0.0.2'}`, 12, 39);
    ctx.fillStyle = powered ? '#34d399' : '#64748b';
    ctx.fillText(`DHCP:${p.dhcpEnabled !== false ? 'ON' : 'OFF'}(${leases}) NAT:${p.natEnabled !== false ? 'ON' : 'OFF'}`, 12, 48);

    // Power LED
    ctx.fillStyle = powered ? '#10b981' : '#334155';
    ctx.beginPath();
    ctx.arc(w - 12, 12, 2.5, 0, Math.PI * 2);
    ctx.fill();

    _drawRj45PortArray(ctx, inst, inst.pins || this.pins, h, powered);

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
    }
    ctx.restore();
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * 4. Standalone Network Server (HTTP / JSON API / Echo Server)
 * ───────────────────────────────────────────────────────────────────────────── */
defComp({
  id: 'network_server',
  name: 'Network Server',
  category: 'Communication',
  icon: '🖥️',
  desc: 'Standalone HTTP / JSON API / Echo / MQTT Local Broker server node. Serves web pages, REST endpoints, and MQTT pub/sub topics to MCU boards, PC, and Web Browser.',
  search: 'server http web api mqtt broker host backend rack tcp udp network',
  width: 112,
  height: 88,

  defaultProps: {
    label: 'Web Server',
    hostname: 'server1.lan',
    ipAddress: '192.168.1.10',
    subnet: '255.255.255.0',
    gateway: '192.168.1.1',
    port: 80,
    serverMode: 'HTTP',
    responseBody: 'Hello from ArduSim Network Server!',
    mac: '02:00:53:00:00:10',
    powered: true,
  },

  interactive: [
    { field: 'label', label: 'Label', type: 'text' },
    { field: 'hostname', label: 'Hostname', type: 'text' },
    { field: 'ipAddress', label: 'IP Address', type: 'text' },
    { field: 'subnet', label: 'Subnet Mask', type: 'text' },
    { field: 'gateway', label: 'Default Gateway', type: 'text' },
    { field: 'port', label: 'Listen Port', type: 'number', min: 1, max: 65535, step: 1 },
    { field: 'serverMode', label: 'Mode', type: 'select', options: [
      { value: 'HTTP', label: 'HTTP Web Server' },
      { value: 'JSON_API', label: 'JSON REST API' },
      { value: 'ECHO', label: 'Echo Server' },
      { value: 'MQTT_BROKER', label: 'MQTT Local Broker (1883)' },
    ] },
    { field: 'responseBody', label: 'Response Body', type: 'text' },
    { field: 'powered', label: 'Power On', type: 'boolean' },
  ],

  contextMenu: [
    {
      label: 'Open Server Dashboard & Editor',
      icon: '🖥️',
      action(inst) {
        if (window.NetworkDeviceModal) window.NetworkDeviceModal.open(inst);
      }
    },
    {
      label: 'Open in Web Browser',
      icon: '🌐',
      action(inst) {
        const topo = window.NetworkTopology;
        if (!topo) return;
        const ip = topo.getDeviceIp(inst);
        const port = inst.props?.port || 80;
        const resp = topo.handleServerHttp(inst, { method: 'GET', path: '/', clientIp: 'WebBrowser' });
        if (window.App?.webBrowser?.showPage) {
          window.App.webBrowser.showPage({
            code: resp.code,
            type: resp.type,
            content: resp.content,
            url: `http://${ip}:${port}/`,
          });
          window.App.switchBottomTab?.('webbrowser');
        }
      }
    },
    {
      label: 'Toggle Power',
      icon: '⚡',
      action(inst) {
        inst.props = inst.props || {};
        inst.props.powered = inst.props.powered === false;
        window.NetworkTopology?.rebuildLinks();
        window.CircuitCanvas?.render?.();
      }
    },
  ],

  pins: [
    { id: 'ETH0', label: 'ETH0', type: PIN_TYPE.SIGNAL, x: 56, y: 88, side: 'bottom' },
  ],

  step(inst, sim) {
    if (window.NetworkTopology) {
      window.NetworkTopology.ensureState(inst);
      window.NetworkTopology.rebuildLinks();
      window.NetworkTopology.registerServerOnBus(inst, sim || { isRunning: true });
    }
  },

  draw(ctx, inst) {
    const { x, y } = inst;
    const w = inst.width || 112;
    const h = inst.height || 88;
    const p = inst.props || {};
    const powered = p.powered !== false;
    const st = window.NetworkTopology?.getState(inst.id);
    const reqs = st ? st.requestCount : 0;

    ctx.save();
    ctx.translate(x, y);

    const isMqtt = p.serverMode === 'MQTT_BROKER';
    const effPort = window.NetworkTopology?.getEffectiveServerPort
      ? window.NetworkTopology.getEffectiveServerPort(inst)
      : (isMqtt && (!p.port || p.port === 80) ? 1883 : (p.port || 80));

    _drawNetworkChassis(ctx, w, h, isMqtt ? '#ec4899' : '#10b981', powered);

    // Server rack vent slits
    ctx.fillStyle = '#090d16';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(8 + i * 7, 10, 4, 5);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 6.8px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(isMqtt ? 'MQTT BRK' : 'SERVER', w - 18, 14.5);

    // Status LED
    ctx.fillStyle = powered ? (isMqtt ? '#ec4899' : '#10b981') : '#334155';
    ctx.beginPath();
    ctx.arc(w - 10, 12.5, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // OLED Display
    ctx.fillStyle = '#090d16';
    drawRoundedRect(ctx, 8, 20, w - 16, 36, 3);
    ctx.fill();
    ctx.strokeStyle = powered ? (isMqtt ? 'rgba(236,72,153,0.45)' : 'rgba(16,185,129,0.45)') : '#1e293b';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = 'bold 5.5px monospace';
    ctx.fillStyle = powered ? (isMqtt ? '#f472b6' : '#34d399') : '#64748b';
    ctx.fillText(String(p.hostname || 'server1.lan').slice(0, 17), 12, 29);

    ctx.font = '5.5px monospace';
    ctx.fillStyle = powered ? '#38bdf8' : '#64748b';
    ctx.fillText(`${p.ipAddress || '192.168.1.10'}:${effPort}`, 12, 38.5);

    ctx.fillStyle = powered ? '#cbd5e1' : '#64748b';
    if (isMqtt && st && st.mqtt) {
      ctx.fillText(`CLI:${st.mqtt.clients.size} MSG:${st.mqtt.msgCount}`, 12, 48);
    } else {
      ctx.fillText(`${p.serverMode || 'HTTP'} · REQ:${reqs}`, 12, 48);
    }

    _drawRj45PortArray(ctx, inst, inst.pins || this.pins, h, powered);

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
    }
    ctx.restore();
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
 * 5. Workstation / Client PC (Ping, HTTP Client, DHCP Client)
 * ───────────────────────────────────────────────────────────────────────────── */
defComp({
  id: 'network_pc',
  name: 'Workstation PC',
  category: 'Communication',
  icon: '💻',
  desc: 'Interactive network client workstation with Ping, HTTP GET, and DHCP client tools for testing Hub/Switch/Router/Server topologies.',
  search: 'pc computer client workstation ping dhcp http host network',
  width: 108,
  height: 88,

  defaultProps: {
    label: 'PC-1',
    hostname: 'PC-1',
    ipAddress: '192.168.1.50',
    subnet: '255.255.255.0',
    gateway: '192.168.1.1',
    targetIp: '192.168.1.10',
    targetPort: 80,
    targetPath: '/',
    mac: '02:00:50:00:00:50',
    powered: true,
  },

  interactive: [
    { field: 'label', label: 'Label', type: 'text' },
    { field: 'hostname', label: 'Hostname', type: 'text' },
    { field: 'ipAddress', label: 'IP Address', type: 'text' },
    { field: 'subnet', label: 'Subnet Mask', type: 'text' },
    { field: 'gateway', label: 'Gateway', type: 'text' },
    { field: 'targetIp', label: 'Target IP / Host', type: 'text' },
    { field: 'targetPort', label: 'Target Port', type: 'number', min: 1, max: 65535, step: 1 },
    { field: 'powered', label: 'Power On', type: 'boolean' },
  ],

  contextMenu: [
    {
      label: 'Open Network Terminal (Ping / HTTP / DHCP)',
      icon: '💻',
      action(inst) {
        if (window.NetworkDeviceModal) window.NetworkDeviceModal.open(inst);
      }
    },
    {
      label: 'Ping Target Now',
      icon: '📶',
      action(inst) {
        const res = window.NetworkTopology?.ping(inst, inst.props?.targetIp || '192.168.1.10');
        if (window.App?.showToast) {
          window.App.showToast(res?.ok ? `Ping OK (${res.rttMs}ms)` : `Ping Failed: ${res?.error || 'Unreachable'}`, res?.ok ? 'success' : 'error');
        }
      }
    },
    {
      label: 'Request DHCP IP from Router',
      icon: '🔄',
      action(inst) {
        const res = window.NetworkTopology?.requestDhcpLease(inst);
        if (window.App?.showToast) {
          window.App.showToast(res?.ok ? `DHCP IP: ${res.ip}` : `DHCP Failed: ${res?.error || 'No Router'}`, res?.ok ? 'success' : 'error');
        }
        window.CircuitCanvas?.render?.();
      }
    },
  ],

  pins: [
    { id: 'ETH0', label: 'ETH0', type: PIN_TYPE.SIGNAL, x: 54, y: 88, side: 'bottom' },
  ],

  step(inst) {
    if (window.NetworkTopology) {
      window.NetworkTopology.ensureState(inst);
      window.NetworkTopology.rebuildLinks();
    }
  },

  draw(ctx, inst) {
    const { x, y } = inst;
    const w = inst.width || 108;
    const h = inst.height || 88;
    const p = inst.props || {};
    const powered = p.powered !== false;
    const st = window.NetworkTopology?.getState(inst.id);
    const up = !!(powered && st && st.ports && st.ports.ETH0 && st.ports.ETH0.up);

    ctx.save();
    ctx.translate(x, y);

    _drawNetworkChassis(ctx, w, h, '#3b82f6', powered);

    // Monitor bezel & screen
    ctx.fillStyle = '#090d16';
    drawRoundedRect(ctx, 8, 9, w - 16, 45, 3);
    ctx.fill();
    ctx.strokeStyle = powered ? '#38bdf8' : '#334155';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = 'bold 6px monospace';
    ctx.fillStyle = powered ? '#60a5fa' : '#64748b';
    ctx.fillText(String(p.hostname || p.label || 'PC-1').slice(0, 15), 12, 20);

    ctx.font = '5.5px monospace';
    ctx.fillStyle = powered ? '#e2e8f0' : '#64748b';
    ctx.fillText(`IP: ${p.ipAddress || '192.168.1.50'}`, 12, 31);

    ctx.fillStyle = up ? '#34d399' : '#f87171';
    ctx.fillText(`LINK: ${up ? 'UP 1Gbps' : 'DOWN'}`, 12, 42);

    _drawRj45PortArray(ctx, inst, inst.pins || this.pins, h, powered);

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, w + 4, h + 4);
    }
    ctx.restore();
  }
});



