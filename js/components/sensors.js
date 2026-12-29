'use strict';
/* components/sensors.js — Sensor component definitions */


/* -------------- DHT11 Sensor with High-Contrast On-Body Live Data Display ------------------ */
defComp({
  id: 'dht11',
  name: 'DHT11 Sensor',
  category: 'Sensors',
  icon: '🌡️',
  desc: 'Digital temperature and humidity sensor with real-time on-body readout (standard 17px breadboard pitch)',
  width: 68,
  height: 88,
  defaultProps: { temperature: 25, humidity: 60 },
  interactive: [
    { field: 'temperature', label: 'Temp', min: 0, max: 50, step: 1, unit: '°C' },
    { field: 'humidity', label: 'Hum', min: 0, max: 100, step: 1, unit: '%' },
  ],
  pins: [
    { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 88, side: 'bottom' },
    { id: 'data', label: 'DAT', type: PIN_TYPE.DIGITAL, x: 25.5, y: 88, side: 'bottom' },
    { id: 'nc', label: 'NC', type: PIN_TYPE.SIGNAL, x: 42.5, y: 88, side: 'bottom' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 59.5, y: 88, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;

    // Resolve current runtime state or fallback to props
    const temp = (inst.runtimeState && inst.runtimeState.temperature !== undefined)
      ? inst.runtimeState.temperature
      : (inst.props.temperature ?? 25);

    const hum = (inst.runtimeState && inst.runtimeState.humidity !== undefined)
      ? inst.runtimeState.humidity
      : (inst.props.humidity ?? 60);

    ctx.save();
    ctx.translate(x, y);

    // 1. Outer Housing Casing
    ctx.fillStyle = '#0e4194';
    roundRect(ctx, 3, 2, 62, 68, 5);
    ctx.fill();

    // 2. Main Blue Textured Plastic Body
    const bodyGrad = ctx.createLinearGradient(3, 2, 65, 70);
    bodyGrad.addColorStop(0, '#2b7cf8');
    bodyGrad.addColorStop(0.5, '#1964d8');
    bodyGrad.addColorStop(1, '#0e4cae');
    ctx.fillStyle = bodyGrad;
    roundRect(ctx, 4, 3, 60, 66, 4);
    ctx.fill();

    // Top Rim Highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(8, 4);
    ctx.lineTo(60, 4);
    ctx.stroke();

    // 3. Sensor Vent Lattice (Top Half)
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        const vx = 9 + col * 13;
        const vy = 8 + row * 8;

        // Dark Interior Cavity
        ctx.fillStyle = '#081a3e';
        roundRect(ctx, vx, vy, 9, 5.5, 1);
        ctx.fill();

        // Mesh Texture
        ctx.fillStyle = '#10306b';
        ctx.fillRect(vx + 1.5, vy + 1, 6, 3.5);
      }
    }

    // 4. Silkscreen Sensor ID
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = 'bold 7px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DHT11 SENSOR', 34, 29);

    // 5. High-Contrast Live Data Display Window
    // Display Screen Bezel & Background
    ctx.fillStyle = '#060f1e';
    roundRect(ctx, 8, 33, 52, 26, 3);
    ctx.fill();

    ctx.strokeStyle = '#00c6ff';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Temperature Badge (Row 1)
    ctx.fillStyle = '#ff9800';
    ctx.font = 'bold 5.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('T:', 12, 43);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${temp}°C`, 56, 44);

    // Subtle Divider Line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(12, 47);
    ctx.lineTo(56, 47);
    ctx.stroke();

    // Humidity Badge (Row 2)
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 5.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('H:', 12, 55);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${hum}%`, 56, 56);

    // 6. Base Transition Molding & Silkscreen Pin Labels
    ctx.fillStyle = '#0d367c';
    ctx.fillRect(4, 65, 60, 4);

    const pinDefs = [
      { id: 'vcc', label: 'VCC', x: 8.5 },
      { id: 'data', label: 'DAT', x: 25.5 },
      { id: 'nc', label: 'NC', x: 42.5 },
      { id: 'gnd', label: 'GND', x: 59.5 },
    ];

    pinDefs.forEach(p => {
      // Pin Label Silkscreen
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.font = 'bold 4.5px "JetBrains Mono", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, 64);

      // Pin Header Socket Collar
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(p.x - 2, 69, 4, 3);

      // Metallic Pin Lead
      const pinGrad = ctx.createLinearGradient(p.x - 1, 72, p.x + 1, 72);
      pinGrad.addColorStop(0, '#cfd8dc');
      pinGrad.addColorStop(0.5, '#ffffff');
      pinGrad.addColorStop(1, '#90a4ae');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(p.x - 1.2, 72, 2.4, 16);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 74, 94);
    ctx.restore();
  }
});

defComp({
  id: 'ds18b20',
  name: 'DS18B20 Temperature Sensor',
  category: 'Sensors',
  icon: '🌡️',
  desc: 'OneWire digital temperature sensor for DallasTemperature sketches (standard 17px breadboard pitch)',
  width: 68,
  height: 72,
  defaultProps: { temperature: 25 },
  interactive: [
    { field: 'temperature', label: 'Temp', min: -55, max: 125, step: 0.1, unit: '°C' },
  ],
  pins: [
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 17, y: 72, side: 'bottom' },
    { id: 'data', label: 'DQ', type: PIN_TYPE.DIGITAL, x: 34, y: 72, side: 'bottom' },
    { id: 'vcc', label: 'VDD', type: PIN_TYPE.POWER, x: 51, y: 72, side: 'bottom' },
  ],
  draw(ctx, inst) {
    const temp = inst.runtimeState?.temperature ?? inst.props?.temperature ?? 25;
    ctx.save();
    ctx.translate(inst.x, inst.y);
    ctx.fillStyle = '#263238';
    roundRect(ctx, 8, 4, 52, 50, 5);
    ctx.fill();
    ctx.strokeStyle = '#90a4ae';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#e0f2f1';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DS18B20', 34, 20);
    ctx.fillStyle = '#80cbc4';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.fillText(`${Number(temp).toFixed(1)}°C`, 34, 38);
    const pins = [
      { x: 17, label: 'GND' },
      { x: 34, label: 'DQ' },
      { x: 51, label: 'VDD' },
    ];
    pins.forEach(pin => {
      ctx.fillStyle = '#cfd8dc';
      ctx.fillRect(pin.x - 2, 54, 4, 12);
      ctx.fillStyle = '#263238';
      ctx.font = '5px "JetBrains Mono", monospace';
      ctx.fillText(pin.label, pin.x, 51);
    });
    if (inst.selected) drawSelectionRect(ctx, 4, 0, 60, 76);
    ctx.restore();
  },
});

/* ----------------------------Ultrasonic Sensor HC-SR04 -------------------------------- */
defComp({
  id: 'hcsr04',
  name: 'HC-SR04 Ultrasonic Sensor',
  category: 'Sensors',
  icon: '📡',
  desc: 'Authentic HC-SR04 Ultrasonic Ranging Module. Measures distance from 2cm to 400cm with real-time sonar wave visualization and high-precision transducer geometry.',
  width: 100,
  height: 85,
  defaultProps: { distance: 20 },
  interactive: [
    { field: 'distance', label: 'Distance', min: 2, max: 400, step: 1, unit: ' cm' },
  ],
  pins: [
    { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 24.5, y: 0, side: 'top' },
    { id: 'trig', label: 'TRIG', type: PIN_TYPE.DIGITAL, x: 41.5, y: 0, side: 'top' },
    { id: 'echo', label: 'ECHO', type: PIN_TYPE.DIGITAL, x: 58.5, y: 0, side: 'top' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 75.5, y: 0, side: 'top' },
  ],
  step(inst, sim) {
    if (!sim || !sim.isRunning) return;
    const canvas = window.CircuitCanvas;
    if (!canvas || !canvas._getConnectedPinNum) return;

    const trigPin = canvas._getConnectedPinNum(inst.id, 'trig');
    const echoPin = canvas._getConnectedPinNum(inst.id, 'echo');
    if (trigPin === null || echoPin === null) return;

    const trigKey = `pin_${trigPin}`;
    const echoKey = `pin_${echoPin}`;
    const trigHigh = !!sim.pinStates[trigKey];
    const prevTrigHigh = !!(inst.runtimeState && inst.runtimeState._prevTrig);
    const distance = Number(
      inst.runtimeState && inst.runtimeState.distance !== undefined
        ? inst.runtimeState.distance
        : inst.props.distance
    ) || 20;
    const simMs = sim.simTime || 0;

    // Trigger pulse detection (10µs trigger pulse falling edge)
    if (prevTrigHigh && !trigHigh) {
      const echoDurationUs = Math.max(116, Math.round(distance * 58)); // 58 µs per cm
      inst.runtimeState._echoEndMs = simMs + (echoDurationUs / 1000);
      inst.runtimeState._lastTrigTime = simMs;
      sim.pinStates[echoKey] = 1;
      sim._emitPinChange(echoKey, 1);
    }

    // Terminate echo pulse
    if (inst.runtimeState._echoEndMs && simMs >= inst.runtimeState._echoEndMs) {
      sim.pinStates[echoKey] = 0;
      sim._emitPinChange(echoKey, 0);
      inst.runtimeState._echoEndMs = null;
    }

    if (!inst.runtimeState) inst.runtimeState = {};
    inst.runtimeState._prevTrig = trigHigh;
  },
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const dist = (inst.runtimeState && inst.runtimeState.distance !== undefined)
      ? inst.runtimeState.distance
      : ((inst.props && inst.props.distance) || 20);
    const pct = Math.max(0, Math.min(1, (dist - 2) / 398));
    const isRunning = !!(sim && sim.isRunning);
    const simMs = sim ? (sim.simTime || 0) : 0;

    ctx.save();
    ctx.translate(x, y);

    // --- Helper Routine for Rounded Rectangles ---
    const drawRR = (rx, ry, rw, rh, rad = 3) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') {
        roundRect(ctx, rx, ry, rw, rh, rad);
      } else if (ctx.roundRect) {
        ctx.roundRect(rx, ry, rw, rh, rad);
      } else {
        ctx.rect(rx, ry, rw, rh);
      }
    };

    // --- 1. PCB Drop Shadow & Blue Substrate ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    drawRR(2, 8, 96, 36, 4);
    ctx.fill();

    // Classic Blue HC-SR04 PCB Gradient
    const pcbGrad = ctx.createLinearGradient(0, 6, 100, 42);
    pcbGrad.addColorStop(0, '#1a56a6');
    pcbGrad.addColorStop(0.5, '#124182');
    pcbGrad.addColorStop(1, '#0b2b57');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 6, 100, 36, 4);
    ctx.fill();

    // Copper Edge Chamfer & Silkscreen Border Line
    ctx.strokeStyle = '#081d3d';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 0.7;
    drawRR(2, 8, 96, 32, 2);
    ctx.stroke();

    // Gold Corner Mounting Holes
    [[5, 11], [95, 11], [5, 37], [95, 37]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#d4af37';
      ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#081d3d';
      ctx.beginPath(); ctx.arc(hx, hy, 1.4, 0, Math.PI * 2); ctx.fill();
    });

    // --- 2. SMD Components & Crystal Oscillator ---
    // 8MHz Crystal Oscillator (HC-49S Silver Oval Package)
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    drawRR(45, 18, 10, 6, 3); ctx.fill();
    const xtalGrad = ctx.createLinearGradient(45, 17, 55, 23);
    xtalGrad.addColorStop(0, '#e6e6e6');
    xtalGrad.addColorStop(0.5, '#ffffff');
    xtalGrad.addColorStop(1, '#999999');
    ctx.fillStyle = xtalGrad;
    drawRR(45, 17, 10, 6, 3); ctx.fill();
    ctx.strokeStyle = '#666666'; ctx.lineWidth = 0.5; ctx.stroke();

    // SMD Microcontroller IC (Max232 / LM324 Sub-circuit)
    ctx.fillStyle = '#181818';
    drawRR(43, 27, 14, 8, 1); ctx.fill();
    ctx.fillStyle = '#444444';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(44 + i * 3, 25.5, 1.5, 1.5); // Top leads
      ctx.fillRect(44 + i * 3, 35, 1.5, 1.5);   // Bottom leads
    }
    // IC Pin 1 Dot
    ctx.fillStyle = '#666';
    ctx.beginPath(); ctx.arc(45, 29, 0.8, 0, Math.PI * 2); ctx.fill();

    // Passives (Resistors & Capacitors)
    ctx.fillStyle = '#222';
    [[11, 28], [11, 33], [86, 28], [86, 33]].forEach(([rx, ry]) => {
      ctx.fillRect(rx, ry, 3, 1.8);
      ctx.fillStyle = '#aaa';
      ctx.fillRect(rx, ry, 0.6, 1.8);
      ctx.fillRect(rx + 2.4, ry, 0.6, 1.8);
      ctx.fillStyle = '#222';
    });

    // --- 3. Ultrasonic Transducer Cans (T & R) ---
    const drawTransducer = (cx, cy, label) => {
      // Outer Casing Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.arc(cx + 1, cy + 1, 15, 0, Math.PI * 2); ctx.fill();

      // Metallic Aluminum Can Outer Bezel
      const canGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 15);
      canGrad.addColorStop(0, '#ffffff');
      canGrad.addColorStop(0.4, '#d0d5dd');
      canGrad.addColorStop(0.8, '#858e99');
      canGrad.addColorStop(1, '#4b525a');
      ctx.fillStyle = canGrad;
      ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.fill();

      // Inner Dark Chamber Recess
      const innerGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 11);
      innerGrad.addColorStop(0, '#111317');
      innerGrad.addColorStop(0.8, '#23272e');
      innerGrad.addColorStop(1, '#515861');
      ctx.fillStyle = innerGrad;
      ctx.beginPath(); ctx.arc(cx, cy, 11.5, 0, Math.PI * 2); ctx.fill();

      // Mesh Screen Pattern (Diagonal Metallic Mesh Grille)
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = 'rgba(200, 210, 220, 0.35)';
      ctx.lineWidth = 0.6;
      for (let i = -12; i <= 12; i += 3) {
        ctx.beginPath(); ctx.moveTo(cx + i - 12, cy - 12); ctx.lineTo(cx + i + 12, cy + 12); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + i + 12, cy - 12); ctx.lineTo(cx + i - 12, cy + 12); ctx.stroke();
      }

      // Central Piezoceramic Element Core
      const piezoGrad = ctx.createRadialGradient(cx - 1, cy - 1, 0, cx, cy, 4.5);
      piezoGrad.addColorStop(0, '#4a5059');
      piezoGrad.addColorStop(0.7, '#1a1d21');
      piezoGrad.addColorStop(1, '#0d0e10');
      ctx.fillStyle = piezoGrad;
      ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#606873'; ctx.lineWidth = 0.5; ctx.stroke();

      ctx.restore();

      // Silkscreen Label under/near Transducers
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 7px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, cy + 20);
    };

    // Draw Left (Transmitter 'T') & Right (Receiver 'R') Cans
    drawTransducer(26, 22, 'T');
    drawTransducer(74, 22, 'R');

    // --- 4. Ultrasonic Pulse Wave Animation ---
    if (isRunning) {
      const activePulse = inst.runtimeState && inst.runtimeState._lastTrigTime && (simMs - inst.runtimeState._lastTrigTime < 150);
      const waveAlpha = activePulse ? 0.85 : 0.35;
      const waveOffset = (simMs / 15) % 12;

      ctx.save();
      ctx.strokeStyle = `rgba(0, 229, 255, ${waveAlpha})`;
      ctx.lineWidth = 1.2;
      for (let r = 16 + waveOffset; r <= 36; r += 8) {
        const alphaArc = Math.max(0, 1 - (r / 38)) * waveAlpha;
        ctx.strokeStyle = `rgba(0, 229, 255, ${alphaArc})`;
        ctx.beginPath();
        ctx.arc(26, 22, r, -Math.PI / 4, Math.PI / 4);
        ctx.stroke();
      }
      ctx.restore();
    }

    // --- 5. Pin Headers & Silkscreen Markings ---
    // Black Header Base Shroud
    ctx.fillStyle = '#111111';
    drawRR(18, 3.5, 64, 5, 1); ctx.fill();

    // Standard Pin Positions [24.5, 41.5, 58.5, 75.5] (17px breadboard pitch)
    const pinXList = [24.5, 41.5, 58.5, 75.5];
    pinXList.forEach(px => {
      // Gold Square Contact Pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 4, 3, 4);

      // Metallic Header Pin Lead
      const pinGrad = ctx.createLinearGradient(px - 1, 0, px + 1, 0);
      pinGrad.addColorStop(0, '#999999');
      pinGrad.addColorStop(0.5, '#ffffff');
      pinGrad.addColorStop(1, '#666666');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 0.8, 0, 1.6, 6);
    });

    // PCB Silkscreen Model Name & Pin Labels
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 5.5px "Arial", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HC-SR04', 50, 14);

    ctx.font = 'bold 4px "Courier New", monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillText('VCC', 24.5, 11);
    ctx.fillText('TRIG', 41.5, 11);
    ctx.fillText('ECHO', 58.5, 11);
    ctx.fillText('GND', 75.5, 11);

    // --- 6. Lower Distance HUD Panel ---
    const hudY = 46;
    ctx.fillStyle = '#080c14';
    drawRR(-2, hudY, 104, 38, 5);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0, 229, 255, 0.4)' : 'rgba(60, 70, 85, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // HUD Header Label
    ctx.fillStyle = isRunning ? '#80deea' : '#546e7a';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('TARGET DISTANCE', 4, hudY + 11);

    // Numeric Distance Readout
    ctx.fillStyle = isRunning ? '#00e5ff' : '#607d8b';
    ctx.font = 'bold 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(dist)}`, 76, hudY + 15);

    // Unit Label
    ctx.fillStyle = isRunning ? 'rgba(0, 229, 255, 0.75)' : '#455a64';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('cm', 79, hudY + 15);

    // Interactive Track Bar (2cm - 400cm)
    const barX = 4, barY = hudY + 20, barW = 92, barH = 5;
    ctx.fillStyle = '#121924';
    drawRR(barX, barY, barW, barH, barH / 2);
    ctx.fill();

    if (pct > 0.005) {
      const fillGrad = ctx.createLinearGradient(barX, 0, barX + pct * barW, 0);
      fillGrad.addColorStop(0, isRunning ? '#00838f' : '#37474f');
      fillGrad.addColorStop(1, isRunning ? '#00e5ff' : '#78909c');
      ctx.fillStyle = fillGrad;
      drawRR(barX, barY, Math.max(barH, pct * barW), barH, barH / 2);
      ctx.fill();
    }

    // Slider Knob / Indicator
    const thumbX = barX + pct * barW;
    ctx.fillStyle = isRunning ? '#e0f7fa' : '#cfd8dc';
    ctx.beginPath(); ctx.arc(thumbX, barY + barH / 2, 3.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = isRunning ? '#00e5ff' : '#78909c';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Scale Min / Max Labels
    ctx.fillStyle = 'rgba(140, 160, 180, 0.6)';
    ctx.font = '5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('2cm', barX, barY + barH + 7);
    ctx.textAlign = 'right';
    ctx.fillText('400cm', barX + barW, barY + barH + 7);

    // Selection Box Overlay
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -4, 0, 108, 86);
    }

    ctx.restore();
  }
});

// defComp({
//   id: 'hcsr04',
//   name: 'HC-SR04 Ultrasonic',
//   category: 'Sensors',
//   icon: '📡',
//   desc: 'Ultrasonic distance sensor — measures 2cm to 400cm range. Drag the slider to set distance.',
//   width: 90,
//   height: 85,
//   defaultProps: { distance: 20 },
//   interactive: [
//     { field: 'distance', label: 'Distance', min: 2, max: 400, step: 1, unit: ' cm' },
//   ],
//   pins: [
//     { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 0, side: 'top' },
//     { id: 'trig', label: 'TRIG', type: PIN_TYPE.DIGITAL, x: 30, y: 0, side: 'top' },
//     { id: 'echo', label: 'ECHO', type: PIN_TYPE.DIGITAL, x: 54, y: 0, side: 'top' },
//     { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 74, y: 0, side: 'top' },
//   ],
//   step(inst, sim) {
//     if (!sim || !sim.isRunning) return;
//     const canvas = window.CircuitCanvas;
//     if (!canvas || !canvas._getConnectedPinNum) return;

//     const trigPin = canvas._getConnectedPinNum(inst.id, 'trig');
//     const echoPin = canvas._getConnectedPinNum(inst.id, 'echo');
//     if (trigPin === null || echoPin === null) return;

//     const trigKey = `pin_${trigPin}`;
//     const echoKey = `pin_${echoPin}`;
//     const trigHigh = !!sim.pinStates[trigKey];
//     const prevTrigHigh = !!inst.runtimeState._prevTrig;
//     const distance = Number(inst.runtimeState && inst.runtimeState.distance !== undefined ? inst.runtimeState.distance : inst.props.distance) || 20;
//     const simMs = sim.simTime || 0;

//     // Detect falling edge of trigger (end of 10 µs pulse)
//     if (prevTrigHigh && !trigHigh) {
//       const echoDurationUs = Math.max(100, Math.round(distance * 58));
//       inst.runtimeState._echoEndMs = simMs + (echoDurationUs / 1000);
//       sim.pinStates[echoKey] = 1;
//       sim._emitPinChange(echoKey, 1);
//     }

//     // End echo pulse when time expires
//     if (inst.runtimeState._echoEndMs && simMs >= inst.runtimeState._echoEndMs) {
//       sim.pinStates[echoKey] = 0;
//       sim._emitPinChange(echoKey, 0);
//       inst.runtimeState._echoEndMs = null;
//     }

//     inst.runtimeState._prevTrig = trigHigh;
//   },
//   draw(ctx, inst, sim) {
//     const { x, y } = inst;
//     const dist = (inst.runtimeState && inst.runtimeState.distance !== undefined)
//       ? inst.runtimeState.distance : ((inst.props && inst.props.distance) || 20);
//     const pct = Math.max(0, Math.min(1, (dist - 2) / 398));
//     const isRunning = !!(sim && sim.isRunning);

//     ctx.save();
//     ctx.translate(x, y);

//     // PCB shadow
//     ctx.fillStyle = 'rgba(0,0,0,0.18)';
//     roundRect(ctx, 2, 10, 90, 34, 5);
//     ctx.fill();

//     // PCB
//     ctx.fillStyle = '#0d3d0d';
//     roundRect(ctx, 0, 8, 90, 34, 5);
//     ctx.fill();
//     ctx.strokeStyle = '#2d8c2d';
//     ctx.lineWidth = 1;
//     ctx.stroke();

//     // Transducer circles (eyes)
//     [20, 62].forEach(cx => {
//       ctx.fillStyle = '#999';
//       ctx.beginPath(); ctx.arc(cx, 24, 13, 0, Math.PI * 2); ctx.fill();
//       ctx.strokeStyle = '#bbb'; ctx.lineWidth = 1; ctx.stroke();
//       ctx.fillStyle = '#444';
//       ctx.beginPath(); ctx.arc(cx, 24, 9, 0, Math.PI * 2); ctx.fill();
//       ctx.fillStyle = '#666';
//       ctx.beginPath(); ctx.arc(cx, 24, 5.5, 0, Math.PI * 2); ctx.fill();
//       // Inner highlight
//       ctx.fillStyle = 'rgba(255,255,255,0.08)';
//       ctx.beginPath(); ctx.arc(cx - 2, 22, 3, 0, Math.PI * 2); ctx.fill();
//     });

//     // HC-SR04 label
//     ctx.fillStyle = '#b0b0b0';
//     ctx.font = 'bold 6.5px sans-serif';
//     ctx.textAlign = 'center';
//     ctx.fillText('HC-SR04', 45, 37);

//     // Pin leads
//     ctx.strokeStyle = '#c8a84b';
//     ctx.lineWidth = 1.5;
//     [10, 30, 54, 74].forEach(px => {
//       ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, 8); ctx.stroke();
//     });

//     // ── Distance display panel below the PCB ──
//     // Background
//     ctx.fillStyle = '#0a0e13';
//     roundRect(ctx, -2, 44, 94, 38, 4);
//     ctx.fill();
//     ctx.strokeStyle = isRunning ? 'rgba(0,229,255,0.35)' : 'rgba(60,65,75,0.5)';
//     ctx.lineWidth = 1;
//     ctx.stroke();

//     // "DISTANCE" label
//     ctx.fillStyle = isRunning ? 'rgba(200,220,240,0.7)' : 'rgba(130,140,150,0.6)';
//     ctx.font = `bold ${6}px "JetBrains Mono", monospace`;
//     ctx.textAlign = 'left';
//     ctx.fillText('DISTANCE', 4, 55);

//     // Distance value (large)
//     ctx.fillStyle = isRunning ? '#00e5ff' : '#546e7a';
//     ctx.font = `bold ${14}px "JetBrains Mono", monospace`;
//     ctx.textAlign = 'right';
//     ctx.fillText(`${Math.round(dist)}`, 72, 58);

//     // Unit
//     ctx.fillStyle = isRunning ? 'rgba(0,229,255,0.7)' : 'rgba(100,120,130,0.6)';
//     ctx.font = `bold ${8}px "JetBrains Mono", monospace`;
//     ctx.textAlign = 'left';
//     ctx.fillText('cm', 75, 58);

//     // Range bar (2–400 cm)
//     const barX = 4, barY = 63, barW = 82, barH = 5;
//     ctx.fillStyle = '#1a2230';
//     roundRect(ctx, barX, barY, barW, barH, barH / 2);
//     ctx.fill();
//     if (pct > 0.01) {
//       const grad = ctx.createLinearGradient(barX, 0, barX + pct * barW, 0);
//       grad.addColorStop(0, isRunning ? 'rgba(0,200,255,0.4)' : 'rgba(80,100,110,0.3)');
//       grad.addColorStop(1, isRunning ? '#00e5ff' : '#546e7a');
//       ctx.fillStyle = grad;
//       roundRect(ctx, barX, barY, Math.max(barH, pct * barW), barH, barH / 2);
//       ctx.fill();
//     }
//     // Thumb dot
//     const thumbX = barX + pct * barW;
//     ctx.fillStyle = isRunning ? '#b2ebf2' : '#90a4ae';
//     ctx.beginPath(); ctx.arc(thumbX, barY + barH / 2, 3.5, 0, Math.PI * 2); ctx.fill();
//     ctx.strokeStyle = 'rgba(255,255,255,0.5)';
//     ctx.lineWidth = 0.7;
//     ctx.stroke();

//     // Min/Max labels
//     ctx.fillStyle = 'rgba(140,160,170,0.5)';
//     ctx.font = `${5}px "JetBrains Mono", monospace`;
//     ctx.textAlign = 'left';
//     ctx.fillText('2', barX, barY + barH + 7);
//     ctx.textAlign = 'right';
//     ctx.fillText('400 cm', barX + barW, barY + barH + 7);

//     if (inst.selected) drawSelectionRect(ctx, -5, 5, 100, 80);
//     ctx.restore();
//   }
// });

/*---------------------------LDR Photoresistor ------------------------------------------ */
defComp({
  id: 'ldr',
  name: 'LDR Photoresistor Module',
  category: 'Sensors',
  icon: '💡',
  desc: 'Authentic Cadmium Sulfide (CdS) Photoresistor Module with voltage divider sub-circuit, dynamic light level aura, and real-time lux readout.',
  width: 50,
  height: 60,
  defaultProps: { light: 512 },
  interactive: [
    { field: 'light', label: 'Light Level', min: 0, max: 1023, step: 1, unit: ' lx' },
  ],
  pins: [
    { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 8, y: 60, side: 'bottom' },
    { id: 'a', label: 'AO', type: PIN_TYPE.ANALOG, x: 25, y: 60, side: 'bottom' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 42, y: 60, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const light = (inst.runtimeState && inst.runtimeState.light !== undefined)
      ? inst.runtimeState.light
      : ((inst.props && inst.props.light) || 512);
    const pct = Math.max(0, Math.min(1, light / 1023));
    const isRunning = !!(sim && sim.isRunning);

    ctx.save();
    ctx.translate(x, y);

    // --- Safe Rounded Rect Helper ---
    const drawRR = (rx, ry, rw, rh, rad = 3) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') {
        roundRect(ctx, rx, ry, rw, rh, rad);
      } else if (ctx.roundRect) {
        ctx.roundRect(rx, ry, rw, rh, rad);
      } else {
        ctx.rect(rx, ry, rw, rh);
      }
    };

    // --- 1. PCB Substrate & Shadow ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    drawRR(2, 4, 46, 52, 4);
    ctx.fill();

    // Dark Matte Sensor Module PCB Gradient
    const pcbGrad = ctx.createLinearGradient(0, 2, 50, 54);
    pcbGrad.addColorStop(0, '#1c2430');
    pcbGrad.addColorStop(0.5, '#121822');
    pcbGrad.addColorStop(1, '#0a0d14');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 2, 50, 52, 4);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 0.8;
    drawRR(1.5, 3.5, 47, 49, 3);
    ctx.stroke();

    // Corner Gold Mounting Hole Rings
    [[5, 7], [45, 7]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#d4af37';
      ctx.beginPath(); ctx.arc(hx, hy, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0a0d14';
      ctx.beginPath(); ctx.arc(hx, hy, 1, 0, Math.PI * 2); ctx.fill();
    });

    // --- 2. Ambient Light Dynamic Rays & Photonic Aura ---
    const centerX = 25, centerY = 20;

    if (pct > 0.02) {
      ctx.save();
      const auraGlow = ctx.createRadialGradient(centerX, centerY, 4, centerX, centerY, 22);
      auraGlow.addColorStop(0, `rgba(255, 235, 120, ${pct * 0.55})`);
      auraGlow.addColorStop(0.6, `rgba(255, 200, 50, ${pct * 0.25})`);
      auraGlow.addColorStop(1, 'rgba(255, 200, 50, 0)');
      ctx.fillStyle = auraGlow;
      ctx.beginPath(); ctx.arc(centerX, centerY, 22, 0, Math.PI * 2); ctx.fill();

      // Incoming Light Rays
      ctx.strokeStyle = `rgba(255, 240, 150, ${Math.min(0.9, pct * 0.85)})`;
      ctx.lineWidth = 1;
      if (pct > 0.4) { ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 4; }

      [[-10, -8], [0, -12], [10, -8]].forEach(([dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(centerX + dx * 1.5, centerY + dy * 1.5);
        ctx.lineTo(centerX + dx * 0.6, centerY + dy * 0.6);
        ctx.stroke();
      });
      ctx.restore();
    }

    // --- 3. Cadmium Sulfide (CdS) Sensor Cell ---
    // Ceramic Base Disc
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath(); ctx.arc(centerX + 0.8, centerY + 0.8, 12, 0, Math.PI * 2); ctx.fill();

    const ceramicGrad = ctx.createRadialGradient(centerX - 2, centerY - 2, 1, centerX, centerY, 12);
    ceramicGrad.addColorStop(0, '#f2ece1');
    ceramicGrad.addColorStop(0.7, '#dcd3c3');
    ceramicGrad.addColorStop(1, '#b0a593');
    ctx.fillStyle = ceramicGrad;
    ctx.beginPath(); ctx.arc(centerX, centerY, 12, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8c806f'; ctx.lineWidth = 0.8; ctx.stroke();

    // Interlocking Metallic Electrodes (Comb pattern)
    ctx.strokeStyle = '#9ca5b0';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(centerX - 8, centerY - 4); ctx.lineTo(centerX + 3, centerY - 4);
    ctx.moveTo(centerX - 3, centerY); ctx.lineTo(centerX + 8, centerY);
    ctx.moveTo(centerX - 8, centerY + 4); ctx.lineTo(centerX + 3, centerY + 4);
    ctx.stroke();

    // Wavy Reddish-Orange Cadmium Sulfide (CdS) Zig-Zag Track
    ctx.strokeStyle = '#d35400';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(centerX - 8, centerY - 6);
    ctx.lineTo(centerX + 7, centerY - 6);
    ctx.lineTo(centerX + 7, centerY - 2);
    ctx.lineTo(centerX - 7, centerY - 2);
    ctx.lineTo(centerX - 7, centerY + 2);
    ctx.lineTo(centerX + 7, centerY + 2);
    ctx.lineTo(centerX + 7, centerY + 6);
    ctx.lineTo(centerX - 8, centerY + 6);
    ctx.stroke();

    // Translucent Resin Glass Epoxy Dome Highlight
    const domeGrad = ctx.createRadialGradient(centerX - 3, centerY - 4, 1, centerX, centerY, 11);
    domeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    domeGrad.addColorStop(0.4, 'rgba(255, 255, 255, 0.1)');
    domeGrad.addColorStop(1, 'rgba(0, 0, 0, 0.15)');
    ctx.fillStyle = domeGrad;
    ctx.beginPath(); ctx.arc(centerX, centerY, 11.5, 0, Math.PI * 2); ctx.fill();

    // --- 4. Voltage Divider Resistor & Sub-components ---
    // SMD 10k Divider Resistor
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(8, 36, 5, 2.5);
    ctx.fillStyle = '#b0b0b0';
    ctx.fillRect(8, 36, 1, 2.5);
    ctx.fillRect(12, 36, 1, 2.5);

    // Power Indicator LED
    ctx.fillStyle = isRunning ? '#ff3333' : '#441111';
    if (isRunning) { ctx.shadowColor = '#ff0000'; ctx.shadowBlur = 4; }
    ctx.beginPath(); ctx.arc(42, 37, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;

    // --- 5. Pin Header Block (Bottom - Pins: 10, 25, 40) ---
    ctx.fillStyle = '#111111';
    drawRR(4, 50, 42, 4, 1); ctx.fill();

    const pinXList = [8, 25, 42];
    pinXList.forEach(px => {
      // Gold Contact Pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 50, 3, 3);

      // Silver Terminal Lead
      const leadGrad = ctx.createLinearGradient(px - 0.8, 52, px + 0.8, 60);
      leadGrad.addColorStop(0, '#cccccc');
      leadGrad.addColorStop(0.5, '#ffffff');
      leadGrad.addColorStop(1, '#888888');
      ctx.fillStyle = leadGrad;
      ctx.fillRect(px - 0.8, 53, 1.6, 7);
    });

    // --- 6. Silkscreen Labels & Mini Lux HUD ---
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3.2px monospace';
    ctx.textAlign = 'center';

    ctx.fillText('VCC', 8, 48);
    ctx.fillText('AO', 25, 48);
    ctx.fillText('GND', 42, 48);

    // Mini Lux Display Panel
    ctx.fillStyle = '#080c14';
    drawRR(12, 40, 26, 6, 1.5);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0, 229, 255, 0.4)' : 'rgba(60, 70, 85, 0.4)';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    ctx.fillStyle = isRunning ? '#00e5ff' : '#607d8b';
    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(light)}lx`, 25, 44.5);

    // Selection Outline Overlay
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, 0, 54, 62);
    }

    ctx.restore();
  }
});

// defComp({
//   id: 'ldr',
//   name: 'LDR Photoresistor',
//   category: 'Sensors',
//   icon: '💡',
//   desc: 'Light-dependent resistor — outputs analog light level from 0 to 1023',
//   width: 40,
//   height: 40,
//   defaultProps: { light: 512 },
//   interactive: [
//     { field: 'light', label: 'Light', min: 0, max: 1023, step: 1, unit: ' lx' },
//   ],
//   pins: [
//     { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 8, y: 40, side: 'bottom' },
//     { id: 'a', label: 'A', type: PIN_TYPE.ANALOG, x: 20, y: 40, side: 'bottom' },
//     { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 32, y: 40, side: 'bottom' },
//   ],
//   draw(ctx, inst, sim) {
//     const { x, y } = inst;
//     const light = inst.runtimeState && inst.runtimeState.light !== undefined ? inst.runtimeState.light : (inst.props.light || 512);
//     const pct = light / 1023;

//     ctx.save();
//     ctx.translate(x, y);

//     // Leads
//     ctx.strokeStyle = '#c8a84b';
//     ctx.lineWidth = 1.5;
//     [[8, 40], [20, 40], [32, 40]].forEach(([px, py]) => {
//       ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, 34); ctx.stroke();
//     });

//     // Body
//     ctx.fillStyle = '#2a2a2a';
//     roundRect(ctx, 2, 3, 36, 31, 4);
//     ctx.fill();
//     ctx.strokeStyle = '#555';
//     ctx.lineWidth = 1;
//     ctx.stroke();

//     // Wavy resistive track
//     ctx.strokeStyle = '#c8b06a';
//     ctx.lineWidth = 1.5;
//     ctx.beginPath();
//     ctx.moveTo(8, 18);
//     ctx.lineTo(14, 12); ctx.lineTo(18, 24); ctx.lineTo(22, 12); ctx.lineTo(26, 24); ctx.lineTo(31, 18);
//     ctx.stroke();

//     // Light rays (animated with brightness)
//     const rayOn = pct > 0.05;
//     ctx.strokeStyle = rayOn ? '#ffee88' : '#666';
//     ctx.lineWidth = 1;
//     if (rayOn) { ctx.shadowColor = '#ffee88'; ctx.shadowBlur = 5; }
//     [[-2, 4], [14, -2], [30, 4]].forEach(([rx, ry]) => {
//       ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 3, ry - 5); ctx.stroke();
//     });
//     ctx.shadowBlur = 0;

//     ctx.fillStyle = '#aaa';
//     ctx.font = 'bold 6px sans-serif';
//     ctx.textAlign = 'center';
//     ctx.fillText('LDR', 20, 30);

//     if (inst.selected) drawSelectionRect(ctx, -3, 0, 46, 46);
//     ctx.restore();
//   }
// });

/* ------------------------------------PIR Motion Sensor --------------------------------- */
// defComp({
//   id: 'pir',
//   name: 'PIR Motion Sensor',
//   category: 'Sensors',
//   icon: '🚶',
//   desc: 'Passive infrared motion sensor — outputs HIGH when movement detected',
//   width: 50,
//   height: 40,
//   defaultProps: { motion: 0 },
//   interactive: [
//     { field: 'motion', label: 'Motion', min: 0, max: 1, step: 1, unit: '' },
//   ],
//   pins: [
//     { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 12, y: 40, side: 'bottom' },
//     { id: 'out', label: 'OUT', type: PIN_TYPE.DIGITAL, x: 25, y: 40, side: 'bottom' },
//     { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 38, y: 40, side: 'bottom' },
//   ],
//   draw(ctx, inst, sim) {
//     const { x, y } = inst;
//     const motion = inst.runtimeState && inst.runtimeState.motion !== undefined ? !!inst.runtimeState.motion : !!(inst.props.motion || 0);

//     ctx.save();
//     ctx.translate(x, y);

//     // Leads
//     ctx.strokeStyle = '#c8a84b';
//     ctx.lineWidth = 1.5;
//     [[12, 40], [25, 40], [38, 40]].forEach(([px, py]) => {
//       ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, 36); ctx.stroke();
//     });

//     // Board
//     ctx.fillStyle = '#1a5c1a';
//     roundRect(ctx, 2, 12, 46, 24, 3);
//     ctx.fill();
//     ctx.strokeStyle = '#2d8c2d';
//     ctx.lineWidth = 1;
//     ctx.stroke();

//     // Sensor dome
//     ctx.fillStyle = motion ? '#e8f4ff' : '#cfd8e0';
//     ctx.beginPath();
//     ctx.arc(25, 12, 13, Math.PI, 0);
//     ctx.fill();
//     ctx.strokeStyle = '#aab4c0';
//     ctx.stroke();
//     ctx.fillStyle = motion ? '#3399ff' : '#77828e';
//     ctx.beginPath();
//     ctx.arc(25, 12, 7, Math.PI, 0);
//     ctx.fill();

//     // Indicator LED
//     ctx.fillStyle = motion ? '#ff5555' : '#442222';
//     ctx.beginPath(); ctx.arc(12, 22, 2.5, 0, Math.PI * 2); ctx.fill();
//     if (motion) { ctx.shadowColor = '#ff5555'; ctx.shadowBlur = 5; }
//     ctx.beginPath(); ctx.arc(12, 22, 2.5, 0, Math.PI * 2); ctx.fill();
//     ctx.shadowBlur = 0;

//     ctx.fillStyle = '#c8c8c8';
//     ctx.font = 'bold 6px sans-serif';
//     ctx.textAlign = 'center';
//     ctx.fillText(motion ? 'MOTION' : 'IDLE', 33, 28);

//     if (inst.selected) drawSelectionRect(ctx, -3, -3, 56, 46);
//     ctx.restore();
//   }
// });


defComp({
  id: 'pir',
  name: 'PIR Motion Sensor',
  category: 'Sensors',
  icon: '🚶',
  desc: 'Passive infrared motion sensor (HC-SR501) — outputs HIGH when movement detected',
  width: 56,
  height: 62,
  defaultProps: { motion: 0 },
  interactive: [
    { field: 'motion', label: 'Motion', min: 0, max: 1, step: 1, unit: '' },
  ],
  pins: [
    { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER,   x: 11, y: 62, side: 'bottom' },
    { id: 'out', label: 'OUT', type: PIN_TYPE.DIGITAL, x: 28, y: 62, side: 'bottom' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND,     x: 45, y: 62, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const motion = inst.runtimeState && inst.runtimeState.motion !== undefined 
      ? !!inst.runtimeState.motion 
      : !!(inst.props.motion || 0);

    ctx.save();
    ctx.translate(x, y);

    // Canvas helper for rounded rectangles
    const drawRoundRect = (cx, cy, w, h, r) => {
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(cx, cy, w, h, r);
      } else {
        ctx.moveTo(cx + r, cy);
        ctx.lineTo(cx + w - r, cy);
        ctx.quadraticCurveTo(cx + w, cy, cx + w, cy + r);
        ctx.lineTo(cx + w, cy + h - r);
        ctx.quadraticCurveTo(cx + w, cy + h, cx + w - r, cy + h);
        ctx.lineTo(cx + r, cy + h);
        ctx.quadraticCurveTo(cx, cy + h, cx, cy + h - r);
        ctx.lineTo(cx, cy + r);
        ctx.quadraticCurveTo(cx, cy, cx + r, cy);
      }
      ctx.closePath();
    };

    // ----------------------------------------------------
    // 1. GREEN PCB BASE
    // ----------------------------------------------------
    const pcbGrad = ctx.createLinearGradient(0, 0, 56, 0);
    pcbGrad.addColorStop(0, '#0c3814');
    pcbGrad.addColorStop(0.5, '#165c24');
    pcbGrad.addColorStop(1, '#0a2f10');
    ctx.fillStyle = pcbGrad;
    drawRoundRect(0, 0, 56, 48, 3);
    ctx.fill();

    // PCB Edge Chamfer Highlight
    ctx.strokeStyle = '#278037';
    ctx.lineWidth = 0.8;
    drawRoundRect(0.5, 0.5, 55, 47, 2.5);
    ctx.stroke();

    // Corner Mounting Holes with Copper Rings
    [[4, 4], [52, 4], [4, 44], [52, 44]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#061a0a';
      ctx.beginPath(); ctx.arc(hx, hy, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059'; // Gold ring
      ctx.lineWidth = 0.7;
      ctx.stroke();
    });

    // ----------------------------------------------------
    // 2. PCB COMPONENTS (Trimpots, BISS0001 IC, Jumper)
    // ----------------------------------------------------
    // BISS0001 PIR Controller IC (SOP-16 Package)
    ctx.fillStyle = '#1c1d21';
    drawRoundRect(19, 3, 18, 8, 1);
    ctx.fill();
    ctx.fillStyle = '#61656c';
    ctx.font = '2.2px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BISS0001', 28, 8);

    // Sensitivity & Delay Adjustment Trimpots (Orange Ceramic)
    const drawTrimpot = (cx, cy, label) => {
      // Base
      ctx.fillStyle = '#d4920b';
      drawRoundRect(cx - 3, cy - 3, 6, 6, 1);
      ctx.fill();
      // Metallic dial center
      ctx.fillStyle = '#e8e8e8';
      ctx.beginPath(); ctx.arc(cx, cy, 1.8, 0, Math.PI * 2); ctx.fill();
      // Screw slot
      ctx.strokeStyle = '#444';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(cx - 1.2, cy - 0.8); ctx.lineTo(cx + 1.2, cy + 0.8);
      ctx.moveTo(cx - 1.2, cy + 0.8); ctx.lineTo(cx + 1.2, cy - 0.8);
      ctx.stroke();
      // Silkscreen Label
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 2.3px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, cx, cy + 5.5);
    };

    drawTrimpot(8, 38, 'SENS');
    drawTrimpot(48, 38, 'TIME');

    // Trigger Mode Jumper Block (L / H)
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(44, 12, 8, 4); // Header housing
    // Gold pins
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(45.5, 13, 1, 2);
    ctx.fillRect(47.5, 13, 1, 2);
    ctx.fillRect(49.5, 13, 1, 2);
    // Yellow Jumper Cap (Set to H - Repeat Trigger)
    ctx.fillStyle = '#f5c518';
    drawRoundRect(47, 12, 3.5, 4, 0.8);
    ctx.fill();

    // ----------------------------------------------------
    // 3. MOTION INDICATOR LED
    // ----------------------------------------------------
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(8, 14, 2, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = motion ? '#ff3333' : '#441111';
    ctx.beginPath(); ctx.arc(8, 14, 1.5, 0, Math.PI * 2); ctx.fill();

    if (motion) {
      ctx.save();
      ctx.shadowColor = '#ff3333';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(8, 14, 1, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // ----------------------------------------------------
    // 4. FRESNEL LENS DOME (Translucent White Multi-Faceted)
    // ----------------------------------------------------
    const domeX = 28;
    const domeY = 24;
    const domeR = 15;

    // Translucent White Spherical Gradient
    const domeGrad = ctx.createRadialGradient(
      domeX - 4, domeY - 5, 2,
      domeX, domeY, domeR
    );
    if (motion) {
      // Subtle warm/reddish IR glow pass-through when motion detected
      domeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      domeGrad.addColorStop(0.5, 'rgba(255, 220, 200, 0.9)');
      domeGrad.addColorStop(1, 'rgba(210, 220, 230, 0.85)');
    } else {
      domeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      domeGrad.addColorStop(0.6, 'rgba(230, 238, 245, 0.9)');
      domeGrad.addColorStop(1, 'rgba(180, 195, 210, 0.85)');
    }

    ctx.fillStyle = domeGrad;
    ctx.beginPath(); ctx.arc(domeX, domeY, domeR, 0, Math.PI * 2); ctx.fill();

    // Dome Edge Shadow & Outline
    ctx.strokeStyle = 'rgba(120, 140, 160, 0.6)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Fresnel Lens Facet Grid Lines (Micro-lens Array Pattern)
    ctx.strokeStyle = 'rgba(150, 170, 190, 0.35)';
    ctx.lineWidth = 0.6;

    // Concentric Ring Rings
    [4, 8, 12].forEach((r) => {
      ctx.beginPath(); ctx.arc(domeX, domeY, r, 0, Math.PI * 2); ctx.stroke();
    });

    // Radial Facet Lines
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
      ctx.beginPath();
      ctx.moveTo(domeX + Math.cos(angle) * 4, domeY + Math.sin(angle) * 4);
      ctx.lineTo(domeX + Math.cos(angle) * 14.5, domeY + Math.sin(angle) * 14.5);
      ctx.stroke();
    }

    // Specular Highlight Arc
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(domeX, domeY, domeR - 2, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.stroke();

    // ----------------------------------------------------
    // 5. SILKSCREEN LABELS
    // ----------------------------------------------------
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HC-SR501', 28, 45);

    // Pin Labels
    ctx.font = 'bold 2.8px monospace';
    ctx.fillText('VCC', 11, 46);
    ctx.fillText('OUT', 28, 46);
    ctx.fillText('GND', 45, 46);

    // ----------------------------------------------------
    // 6. HEADER PINS & MALE LEADS (17px breadboard pitch)
    // ----------------------------------------------------
    const pinX = [11, 28, 45];

    // Black plastic pin header base
    ctx.fillStyle = '#111111';
    drawRoundRect(7, 47.5, 42, 4, 1);
    ctx.fill();

    pinX.forEach((px) => {
      // Golden Square Pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.8, 48.5, 3.6, 2);

      // Metallic Extension Pins
      const pinGrad = ctx.createLinearGradient(px - 0.8, 50, px + 0.8, 50);
      pinGrad.addColorStop(0, '#888');
      pinGrad.addColorStop(0.5, '#fff');
      pinGrad.addColorStop(1, '#666');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 0.8, 50, 1.6, 12);
    });

    // Selection Halo
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, 60, 66);
    }

    ctx.restore();
  }
});

/* -------------- LM35 Precision Centigrade Temperature Sensor (TO-92) ------------------ */
defComp({
  id: 'lm35_sensor',
  name: 'LM35 Temp Sensor',
  category: 'Sensors',
  icon: '🌡️',
  desc: 'Precision centigrade temperature sensor producing 10mV/°C linear analog output voltage (250mV at 25°C)',
  width: 60,
  height: 80,
  defaultProps: { temp: 25 },
  interactive: [
    { field: 'temp', label: 'Temperature', min: -40, max: 125, step: 1, unit: '°C' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC (+5V)', type: PIN_TYPE.POWER, x: 13, y: 80, side: 'bottom' },
    { id: 'OUT', label: 'VOUT', type: PIN_TYPE.ANALOG, x: 30, y: 80, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 47, y: 80, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const temp = Number(inst.runtimeState?.temp ?? inst.props.temp ?? 25);

    // Voltage scale factor: 10 mV / °C (0.01 V / °C)
    const vOut = temp * 0.01;

    ctx.save();
    ctx.translate(x, y);

    // 1. TO-92 Metallic Lead Pins (17px breadboard pitch)
    const pinXs = [13, 30, 47];
    pinXs.forEach(px => {
      const pinGrad = ctx.createLinearGradient(px - 1.2, 38, px + 1.2, 38);
      pinGrad.addColorStop(0, '#90a4ae');
      pinGrad.addColorStop(0.5, '#ffffff');
      pinGrad.addColorStop(1, '#607d8b');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 1.2, 38, 2.4, 42);
    });

    // 2. TO-92 Molded Plastic Body
    const bodyGrad = ctx.createLinearGradient(0, 5, 0, 40);
    bodyGrad.addColorStop(0, '#455a64');
    bodyGrad.addColorStop(0.3, '#263238');
    bodyGrad.addColorStop(1, '#101214');
    ctx.fillStyle = bodyGrad;

    ctx.beginPath();
    ctx.moveTo(8, 38);
    ctx.lineTo(52, 38);
    ctx.arcTo(56, 38, 56, 5, 4);
    ctx.arcTo(56, 5, 4, 5, 18);
    ctx.arcTo(4, 5, 4, 38, 4);
    ctx.arcTo(4, 38, 8, 38, 4);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#546e7a';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Flat Front Face Bevel Line
    ctx.fillStyle = '#1c2024';
    roundRect(ctx, 10, 32, 40, 6, 1);
    ctx.fill();

    // 3. Temperature Thermal Color Indicator LED
    // Normalizes -40°C (Blue) to 125°C (Red)
    const tRatio = Math.min(1, Math.max(0, (temp + 40) / 165));
    const r = Math.round(tRatio * 255);
    const b = Math.round((1 - tRatio) * 255);
    ctx.fillStyle = `rgb(${r}, 40, ${b})`;
    ctx.beginPath();
    ctx.arc(30, 15, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // 4. Laser-Etched Silkscreen Markings
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.font = 'bold 5.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LM35', 30, 23);
    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    ctx.fillText('DZ', 30, 29);

    // 5. Real-Time Telemetry Readout
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.fillText(`${temp}°C`, 30, 47);

    ctx.fillStyle = '#ffc107';
    ctx.font = 'bold 5px "JetBrains Mono", monospace';
    ctx.fillText(`${(vOut * 1000).toFixed(0)}mV`, 30, 55);

    if (inst.selected) drawSelectionRect(ctx, 0, 0, 60, 80);
    ctx.restore();
  }
});


/*-----------------------MPU6050 6-axis Accelerometer + Gyroscope (I2C @ 0x68)------------------------ */
defComp({
  id: 'mpu6050',
  name: 'MPU6050 6-Axis IMU Module',
  category: 'Sensors',
  icon: '🧭',
  desc: 'Authentic GY-521 MPU-6050 MotionTracking Module (3-axis Gyroscope + 3-axis Accelerometer with DMP). Features live 3D orientation vector visualization, I2C pull-ups, and onboard 3.3V LDO regulator.',
  width: 80,
  height: 85,
  defaultProps: { accelX: 0, accelY: 0, accelZ: 1024, gyroX: 0, gyroY: 0, gyroZ: 0 },
  interactive: [
    { field: 'accelX', label: 'Accel X', min: -2048, max: 2047, step: 10, unit: '' },
    { field: 'accelY', label: 'Accel Y', min: -2048, max: 2047, step: 10, unit: '' },
    { field: 'accelZ', label: 'Accel Z', min: -2048, max: 2047, step: 10, unit: '' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 14.5, y: 85, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 31.5, y: 85, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 48.5, y: 85, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 65.5, y: 85, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const isRunning = !!(sim && sim.isRunning);

    // Extract Accelerometer Values
    const ax = inst.runtimeState && inst.runtimeState.accelX !== undefined ? inst.runtimeState.accelX : (inst.props.accelX ?? 0);
    const ay = inst.runtimeState && inst.runtimeState.accelY !== undefined ? inst.runtimeState.accelY : (inst.props.accelY ?? 0);
    const az = inst.runtimeState && inst.runtimeState.accelZ !== undefined ? inst.runtimeState.accelZ : (inst.props.accelZ ?? 1024);

    ctx.save();
    ctx.translate(x, y);

    // --- Helper: Safe Rounded Rectangles ---
    const drawRR = (rx, ry, rw, rh, rad = 3) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') {
        roundRect(ctx, rx, ry, rw, rh, rad);
      } else if (ctx.roundRect) {
        ctx.roundRect(rx, ry, rw, rh, rad);
      } else {
        ctx.rect(rx, ry, rw, rh);
      }
    };

    // --- 1. PCB Ground Shadow & Substrate ---
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    drawRR(2, 4, 76, 46, 4);
    ctx.fill();

    // Deep Cyan/Teal GY-521 PCB Gradient
    const pcbGrad = ctx.createLinearGradient(0, 2, 80, 48);
    pcbGrad.addColorStop(0, '#005b66');
    pcbGrad.addColorStop(0.5, '#00424b');
    pcbGrad.addColorStop(1, '#002930');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 2, 80, 46, 4);
    ctx.fill();

    // PCB Edge Chamfer & Silkscreen Outer Border Line
    ctx.strokeStyle = '#001a1f';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 0.7;
    drawRR(2, 4, 76, 42, 2.5);
    ctx.stroke();

    // Gold Corner Mounting Holes with Copper Rings
    [[5, 7], [75, 7], [5, 41], [75, 41]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#d4af37';
      ctx.beginPath(); ctx.arc(hx, hy, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#001a1f';
      ctx.beginPath(); ctx.arc(hx, hy, 1.3, 0, Math.PI * 2); ctx.fill();
    });

    // --- 2. Onboard Sub-components (Regulator, Resistors, Capacitors) ---
    // KB33 / 662K LDO 3.3V Voltage Regulator (SOT-23 Package)
    ctx.fillStyle = '#181818';
    drawRR(12, 10, 6, 4, 0.8); ctx.fill();
    ctx.fillStyle = '#555';
    ctx.fillRect(11, 11, 1, 0.8);
    ctx.fillRect(11, 12.2, 1, 0.8);
    ctx.fillRect(18, 11.6, 1, 0.8);

    // SMD I2C Pull-Up Resistor Packs (472 / 4.7k)
    ctx.fillStyle = '#222';
    [[12, 18], [12, 22], [12, 26]].forEach(([rx, ry]) => {
      ctx.fillRect(rx, ry, 4, 2);
      ctx.fillStyle = '#b0b0b0';
      ctx.fillRect(rx, ry, 0.8, 2);
      ctx.fillRect(rx + 3.2, ry, 0.8, 2);
      ctx.fillStyle = '#222';
    });

    // SMD Decoupling Capacitors (0603 Brown/Tan Body)
    ctx.fillStyle = '#b8860b';
    [[64, 10], [64, 15], [64, 20]].forEach(([cx, cy]) => {
      ctx.fillRect(cx, cy, 4, 2);
      ctx.fillStyle = '#b0b0b0';
      ctx.fillRect(cx, cy, 0.8, 2);
      ctx.fillRect(cx + 3.2, cy, 0.8, 2);
      ctx.fillStyle = '#b8860b';
    });

    // Power Indicator LED (Red)
    ctx.fillStyle = isRunning ? '#ff3333' : '#441111';
    if (isRunning) { ctx.shadowColor = '#ff0000'; ctx.shadowBlur = 5; }
    ctx.beginPath(); ctx.arc(66, 28, 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;

    // --- 3. MPU-6050 Main QFN-24 IC Chip ---
    const icX = 28, icY = 10, icW = 24, icH = 24;

    // IC Body Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    drawRR(icX + 1, icY + 1, icW, icH, 1.5); ctx.fill();

    // Matte Black Epoxy Package
    const icGrad = ctx.createLinearGradient(icX, icY, icX + icW, icY + icH);
    icGrad.addColorStop(0, '#2c2c2c');
    icGrad.addColorStop(0.5, '#1a1a1a');
    icGrad.addColorStop(1, '#111111');
    ctx.fillStyle = icGrad;
    drawRR(icX, icY, icW, icH, 1.5); ctx.fill();
    ctx.strokeStyle = '#050505'; ctx.lineWidth = 0.5; ctx.stroke();

    // QFN Metallic Pins around perimeter
    ctx.fillStyle = '#cccccc';
    for (let p = 0; p < 5; p++) {
      ctx.fillRect(icX + 3 + p * 4, icY - 0.8, 2, 0.8);       // Top
      ctx.fillRect(icX + 3 + p * 4, icY + icH, 2, 0.8);      // Bottom
      ctx.fillRect(icX - 0.8, icY + 3 + p * 4, 0.8, 2);       // Left
      ctx.fillRect(icX + icW, icY + 3 + p * 4, 0.8, 2);       // Right
    }

    // Pin 1 Alignment Indentation Dot
    ctx.fillStyle = '#444444';
    ctx.beginPath(); ctx.arc(icX + 3.5, icY + 3.5, 1, 0, Math.PI * 2); ctx.fill();

    // Laser-Etched Chip Markings
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.font = 'bold 3.8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MPU-6050', icX + 12, icY + 12);
    ctx.font = '3px monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillText('INVEN SENSE', icX + 12, icY + 17);

    // --- 4. Silkscreen Text & Axis Vectors (X / Y / Z) ---
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GY-521', 40, 41);

    // Silkscreen Coordinate Axes Diagram (Left side)
    const axX = 21, axY = 35;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.8;
    // X-Axis
    ctx.beginPath(); ctx.moveTo(axX, axY); ctx.lineTo(axX + 7, axY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(axX + 5, axY - 1.5); ctx.lineTo(axX + 7, axY); ctx.lineTo(axX + 5, axY + 1.5); ctx.fill();
    // Y-Axis
    ctx.beginPath(); ctx.moveTo(axX, axY); ctx.lineTo(axX, axY - 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(axX - 1.5, axY - 5); ctx.lineTo(axX, axY - 7); ctx.lineTo(axX + 1.5, axY - 5); ctx.fill();

    ctx.font = 'bold 3.5px sans-serif';
    ctx.fillText('X', axX + 9, axY + 1);
    ctx.fillText('Y', axX - 3, axY - 5);

    // --- 5. Pin Header Strip (Bottom - Pins at 17px breadboard pitch) ---
    ctx.fillStyle = '#151515';
    drawRR(7, 44, 66, 5, 1); ctx.fill();

    const pinXList = [14.5, 31.5, 48.5, 65.5];
    pinXList.forEach(px => {
      // Gold Contact Square Pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 45, 3, 3);

      // Silver Terminal Pins
      const pinGrad = ctx.createLinearGradient(px - 1, 48, px + 1, 85);
      pinGrad.addColorStop(0, '#aaaaaa');
      pinGrad.addColorStop(0.5, '#ffffff');
      pinGrad.addColorStop(1, '#666666');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 0.9, 48, 1.8, 37);
    });

    // Pin Silkscreen Labels
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3.8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('VCC', 14.5, 43);
    ctx.fillText('GND', 31.5, 43);
    ctx.fillText('SCL', 48.5, 43);
    ctx.fillText('SDA', 65.5, 43);

    // --- 6. Lower HUD 3D Orientation / Accel Data Panel ---
    const hudY = 51;
    ctx.fillStyle = '#060a12';
    drawRR(-2, hudY, 84, 32, 4);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0, 229, 255, 0.4)' : 'rgba(50, 60, 75, 0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Normalized acceleration vector components
    const normX = Math.max(-1, Math.min(1, ax / 1024));
    const normY = Math.max(-1, Math.min(1, ay / 1024));
    const normZ = Math.max(-1, Math.min(1, az / 1024));

    // Dynamic Artificial Horizon / Crosshair Bubble
    const bubbleCenterX = 18, bubbleCenterY = hudY + 16;
    ctx.fillStyle = '#101726';
    ctx.beginPath(); ctx.arc(bubbleCenterX, bubbleCenterY, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.25)'; ctx.lineWidth = 0.8; ctx.stroke();

    // Crosshair Lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath(); ctx.moveTo(bubbleCenterX - 9, bubbleCenterY); ctx.lineTo(bubbleCenterX + 9, bubbleCenterY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bubbleCenterX, bubbleCenterY - 9); ctx.lineTo(bubbleCenterX, bubbleCenterY + 9); ctx.stroke();

    // Moving Tilt Target
    const targetX = bubbleCenterX + normX * 7;
    const targetY = bubbleCenterY - normY * 7;
    ctx.fillStyle = isRunning ? '#00e5ff' : '#546e7a';
    if (isRunning) { ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 4; }
    ctx.beginPath(); ctx.arc(targetX, targetY, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;

    // Numeric G-Force Readouts
    ctx.fillStyle = isRunning ? '#80deea' : '#546e7a';
    ctx.font = 'bold 5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ACCELERATION', 33, hudY + 9);

    ctx.font = 'bold 4.5px "JetBrains Mono", monospace';
    ctx.fillStyle = isRunning ? '#00e5ff' : '#607d8b';
    ctx.fillText(`X:${normX >= 0 ? '+' : ''}${normX.toFixed(2)}g`, 33, hudY + 16);
    ctx.fillText(`Y:${normY >= 0 ? '+' : ''}${normY.toFixed(2)}g`, 33, hudY + 22);
    ctx.fillText(`Z:${normZ >= 0 ? '+' : ''}${normZ.toFixed(2)}g`, 33, hudY + 28);

    // Selection Box Overlay
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -4, 0, 88, 86);
    }

    ctx.restore();
  }
});

// defComp({
//   id: 'mpu6050',
//   name: 'MPU6050 IMU',
//   category: 'Sensors',
//   icon: '🧭',
//   desc: '6-axis Accelerometer + Gyroscope (I2C @ 0x68). Provides accel X/Y/Z ±2g and gyro X/Y/Z ±250°/s',
//   width: 72,   // Scaled from 36 to 72 (2x)
//   height: 64,  // Scaled from 32 to 64 (2x)
//   defaultProps: { accelX: 0, accelY: 0, accelZ: 1024, gyroX: 0, gyroY: 0, gyroZ: 0 },
//   interactive: [
//     { field: 'accelX', label: 'AccelX', min: -2048, max: 2047, step: 10, unit: '' },
//     { field: 'accelY', label: 'AccelY', min: -2048, max: 2047, step: 10, unit: '' },
//     { field: 'accelZ', label: 'AccelZ', min: -2048, max: 2047, step: 10, unit: '' },
//   ],
//   pins: [
//     { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 12, y: 64, side: 'bottom' },
//     { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 26, y: 64, side: 'bottom' },
//     { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 44, y: 64, side: 'bottom' },
//     { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 58, y: 64, side: 'bottom' },
//   ],

//   draw(ctx, inst, sim) {
//     const { x, y } = inst;
//     const scale = 2; // Scale factor

//     ctx.save();
//     ctx.translate(x, y);
//     ctx.scale(scale, scale); // Scales all vector drawing, fonts, and borders

//     // PCB body
//     ctx.fillStyle = '#1a1a2e';
//     roundRect(ctx, 0, 0, 36, 28, 3);
//     ctx.fill();
//     ctx.strokeStyle = '#333355';
//     ctx.lineWidth = 1;
//     roundRect(ctx, 0, 0, 36, 28, 3);
//     ctx.stroke();

//     // MPU6050 chip
//     ctx.fillStyle = '#111';
//     roundRect(ctx, 8, 4, 20, 16, 2);
//     ctx.fill();

//     // Chip marking
//     ctx.fillStyle = '#666';
//     ctx.font = 'bold 4px monospace';
//     ctx.textAlign = 'center';
//     ctx.fillText('MPU', 18, 11);
//     ctx.fillText('6050', 18, 16);

//     // I2C address label
//     ctx.fillStyle = '#00979c';
//     ctx.font = '4px monospace';
//     ctx.fillText('0x68', 18, 24);

//     // Pin leads
//     const pinXs = [6, 13, 22, 29];
//     ctx.strokeStyle = '#a0a0a0';
//     ctx.lineWidth = 1.5;
//     for (const px of pinXs) {
//       ctx.beginPath();
//       ctx.moveTo(px, 28);
//       ctx.lineTo(px, 32);
//       ctx.stroke();
//     }

//     if (inst.selected) drawSelectionRect(ctx, 0, 0, 36, 32);
//     ctx.restore();
//   }
// });


/* -------------- IR Obstacle Avoidance Sensor Module (Enlarged) ------------------ */
defComp({
  id: 'ir_obstacle',
  name: 'IR Obstacle Sensor',
  category: 'Sensors',
  icon: '🚧',
  desc: 'Infrared obstacle detection sensor module with LM393 comparator (Digital OUT: LOW when obstacle detected, 2—30cm range)',
  width: 54,
  height: 92,
  defaultProps: { detected: 0 },
  interactive: [
    { field: 'detected', label: 'Object', min: 0, max: 1, step: 1, unit: '' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 92, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 27, y: 92, side: 'bottom' },
    { id: 'OUT', label: 'OUT', type: PIN_TYPE.DIGITAL, x: 44, y: 92, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const detected = Boolean(inst.runtimeState?.detected ?? inst.props.detected ?? 0);

    ctx.save();
    ctx.translate(x, y);

    // 1. Dual IR Optoelectronic Diodes (Protruding from Top)
    // --- IR Emitter (Clear/Blue-tinted 5mm LED, Left) ---
    // Metal Leads
    ctx.strokeStyle = '#cfd8dc';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(13, 20); ctx.lineTo(13, 15);
    ctx.moveTo(17, 20); ctx.lineTo(17, 15);
    ctx.stroke();

    // Emitter Bulb Base & Rim
    ctx.fillStyle = '#b0bec5';
    ctx.fillRect(10.5, 14, 9, 2);

    // Emitter Dome
    const emitGrad = ctx.createRadialGradient(15, 8, 1, 15, 9, 6);
    emitGrad.addColorStop(0, detected ? '#ff8a80' : '#e1f5fe');
    emitGrad.addColorStop(0.6, detected ? '#ff1744' : '#81d4fa');
    emitGrad.addColorStop(1, detected ? '#b71c1c' : '#29b6f6');
    ctx.fillStyle = emitGrad;
    ctx.beginPath();
    ctx.arc(15, 9, 5, Math.PI, 0, false);
    ctx.lineTo(20, 14);
    ctx.lineTo(10, 14);
    ctx.closePath();
    ctx.fill();

    if (detected) {
      // Infrared Emission Glow Halo
      ctx.fillStyle = 'rgba(255, 23, 68, 0.35)';
      ctx.beginPath();
      ctx.arc(15, 9, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // --- IR Photodiode Receiver (Dark Tinted 5mm Lens, Right) ---
    // Metal Leads
    ctx.strokeStyle = '#cfd8dc';
    ctx.beginPath();
    ctx.moveTo(37, 20); ctx.lineTo(37, 15);
    ctx.moveTo(41, 20); ctx.lineTo(41, 15);
    ctx.stroke();

    // Receiver Bulb Base
    ctx.fillStyle = '#263238';
    ctx.fillRect(34.5, 14, 9, 2);

    // Dark Glossy Filter Dome
    const recvGrad = ctx.createRadialGradient(37.5, 7, 1, 39, 9, 6);
    recvGrad.addColorStop(0, '#546e7a');
    recvGrad.addColorStop(0.5, '#212121');
    recvGrad.addColorStop(1, '#0a0a0a');
    ctx.fillStyle = recvGrad;
    ctx.beginPath();
    ctx.arc(39, 9, 5, Math.PI, 0, false);
    ctx.lineTo(44, 14);
    ctx.lineTo(34, 14);
    ctx.closePath();
    ctx.fill();

    // 2. FR4 Sensor PCB Body
    ctx.fillStyle = '#0a3820';
    roundRect(ctx, 3, 18, 48, 56, 3.5);
    ctx.fill();

    ctx.strokeStyle = '#185934';
    ctx.lineWidth = 1;
    ctx.stroke();

    // PCB Mounting Hole
    ctx.fillStyle = '#c8a452';
    ctx.beginPath(); ctx.arc(27, 26, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#05180f';
    ctx.beginPath(); ctx.arc(27, 26, 1.8, 0, Math.PI * 2); ctx.fill();

    // 3. Sensitivity Trimpot (Blue Cermet Potentiometer)
    ctx.fillStyle = '#1565c0';
    roundRect(ctx, 29, 34, 18, 16, 2);
    ctx.fill();

    // Metal Adjustment Screw Rotor
    ctx.fillStyle = '#d4af37';
    ctx.beginPath(); ctx.arc(38, 42, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#614800';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(35, 42); ctx.lineTo(41, 42);
    ctx.moveTo(38, 39); ctx.lineTo(38, 45);
    ctx.stroke();

    // 4. LM393 Voltage Comparator IC
    ctx.fillStyle = '#1e2224';
    roundRect(ctx, 7, 34, 16, 16, 1.5);
    ctx.fill();

    // IC Pin 1 Notch & Leads
    ctx.fillStyle = '#101010';
    ctx.beginPath(); ctx.arc(10, 36.5, 1, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#9e9e9e';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(5.5, 36 + i * 3.5, 1.5, 1.2);
      ctx.fillRect(23, 36 + i * 3.5, 1.5, 1.2);
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.font = 'bold 3.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LM393', 15, 43.5);

    // 5. Onboard SMD Indicator LEDs
    // Power Indicator LED (PWR - Red)
    ctx.fillStyle = '#263238';
    ctx.fillRect(8, 54, 5, 3.5);
    ctx.fillStyle = '#ff1744';
    ctx.fillRect(9, 54.8, 3, 1.9);

    // Obstacle Detection LED (D-OUT - Green)
    ctx.fillStyle = '#263238';
    ctx.fillRect(41, 54, 5, 3.5);
    if (detected) {
      ctx.fillStyle = '#00e676';
      ctx.fillRect(42, 54.8, 3, 1.9);
      ctx.fillStyle = 'rgba(0, 230, 118, 0.45)';
      ctx.beginPath(); ctx.arc(43.5, 55.7, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#1b5e20';
      ctx.fillRect(42, 54.8, 3, 1.9);
    }

    // 6. Silkscreen Labels & Status Display
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = 'bold 5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(detected ? 'DETECT' : 'CLEAR', 27, 56.5);

    // Pin Names Silkscreen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.font = 'bold 4.5px "JetBrains Mono", sans-serif';
    ctx.fillText('VCC', 10, 68);
    ctx.fillText('GND', 27, 68);
    ctx.fillText('OUT', 44, 68);

    // 7. Male Header Socket Strip & Terminal Pins
    ctx.fillStyle = '#1c1c1c';
    roundRect(ctx, 4, 73, 46, 4.5, 1);
    ctx.fill();

    const pins = [10, 27, 44];
    pins.forEach(px => {
      // Solder Pad on PCB
      ctx.fillStyle = '#c8a452';
      ctx.beginPath(); ctx.arc(px, 71.5, 1.5, 0, Math.PI * 2); ctx.fill();

      // Silver Lead Terminal
      const pinGrad = ctx.createLinearGradient(px - 1, 77, px + 1, 77);
      pinGrad.addColorStop(0, '#cfd8dc');
      pinGrad.addColorStop(0.5, '#ffffff');
      pinGrad.addColorStop(1, '#90a4ae');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 1.2, 77.5, 2.4, 14.5);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 60, 98);
    ctx.restore();
  }
});

/*---------------------Analog flex/bend sensor----------------------*/

defComp({
  id: 'flex_sensor',
  name: 'Flex Sensor',
  category: 'Sensors',
  icon: '',
  desc: 'Analog flex/bend sensor. Resistance increases when bent. Reads 0-1023 on analog pin',
  width: 50,
  height: 20,
  defaultProps: { bend: 0 },
  interactive: [
    { field: 'bend', label: 'Bend', min: 0, max: 1023, step: 1, unit: '' },
  ],
  pins: [
    { id: 'SIG', label: 'SIG', type: PIN_TYPE.ANALOG, x: 6, y: 20, side: 'bottom' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 25, y: 20, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 44, y: 20, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const bend = inst.runtimeState?.bend ?? inst.props.bend ?? 0;
    const bendFrac = bend / 1023;
    ctx.save();
    ctx.translate(x, y);

    // Flex strip body
    ctx.fillStyle = '#e8d5a3';
    roundRect(ctx, 2, 2, 46, 12, 2);
    ctx.fill();
    ctx.strokeStyle = '#c4a96a';
    ctx.lineWidth = 1;
    roundRect(ctx, 2, 2, 46, 12, 2);
    ctx.stroke();

    // Resistance track (changes with bend)
    ctx.strokeStyle = bendFrac > 0.5 ? '#cc3333' : '#333';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(6, 8);
    ctx.lineTo(44, 8);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bend indicator arc
    ctx.strokeStyle = '#00979c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const arcRadius = 20 - bendFrac * 15;
    ctx.arc(25, 25, Math.max(5, arcRadius), Math.PI, Math.PI + Math.PI * bendFrac);
    ctx.stroke();

    // Value label
    ctx.fillStyle = '#333';
    ctx.font = 'bold 5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${bend}`, 25, 12);

    // Pin leads
    ctx.strokeStyle = '#a0a0a0';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(6, 14); ctx.lineTo(6, 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(25, 14); ctx.lineTo(25, 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(44, 14); ctx.lineTo(44, 20); ctx.stroke();

    if (inst.selected) drawSelectionRect(ctx, 0, 0, 50, 20);
    ctx.restore();
  }
});

/*--------NTC Thermistor 10k ohms NTC thermistor. Resistance decreases with temperature------------- */
defComp({
  id: 'thermistor',
  name: 'NTC Thermistor',
  category: 'Sensors',
  icon: '🌡',
  desc: '10kΩ NTC thermistor. Resistance decreases with temperature. Reads 0-1023 on analog pin',
  width: 24,
  height: 30,
  defaultProps: { temperature: 25 },
  interactive: [
    { field: 'temperature', label: 'Temp', min: -10, max: 80, step: 1, unit: '°C' },
  ],
  pins: [
    { id: 'p1', label: 'T1', type: PIN_TYPE.ANALOG, x: 8, y: 30, side: 'bottom' },
    { id: 'p2', label: 'T2', type: PIN_TYPE.ANALOG, x: 16, y: 30, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const temp = inst.runtimeState?.temperature ?? inst.props.temperature ?? 25;
    ctx.save();
    ctx.translate(x, y);

    // Thermistor bead body
    const tempColor = temp > 50 ? '#cc3333' : temp > 25 ? '#cc8833' : '#3366cc';
    ctx.fillStyle = tempColor;
    ctx.beginPath();
    ctx.arc(12, 12, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Marking
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NTC', 12, 10);
    ctx.font = '4px monospace';
    ctx.fillText('10k', 12, 15);

    // Temperature readout
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 5px monospace';
    ctx.fillText(`${temp}°C`, 12, 26);

    // Wire leads
    ctx.strokeStyle = '#a0a0a0';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(8, 20); ctx.lineTo(8, 30); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(16, 20); ctx.lineTo(16, 30); ctx.stroke();

    if (inst.selected) drawSelectionRect(ctx, 0, 0, 24, 30);
    ctx.restore();
  }
});

/* ---------------BME280 / BMP280  Precision Environment Sensor (I2C @ 0x76)-------------------*/

defComp({
  id: 'bme280',
  name: 'BME280 Sensor',
  category: 'Sensors',
  icon: '🎈',
  desc: 'BME280 precision barometric pressure, temperature, and humidity sensor (I2C @ 0x76)',
  width: 68,
  height: 76,
  defaultProps: { temperature: 25, humidity: 50, pressure: 1013 },
  interactive: [
    { field: 'temperature', label: 'Temp', min: -40, max: 85, step: 0.1, unit: '°C' },
    { field: 'humidity', label: 'Hum', min: 0, max: 100, step: 1, unit: '%' },
    { field: 'pressure', label: 'Press', min: 300, max: 1100, step: 1, unit: 'hPa' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 76, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 25.5, y: 76, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 42.5, y: 76, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 59.5, y: 76, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const temp = inst.runtimeState?.temperature ?? inst.props.temperature ?? 25;
    const hum = inst.runtimeState?.humidity ?? inst.props.humidity ?? 50;
    const pres = inst.runtimeState?.pressure ?? inst.props.pressure ?? 1013;
    const isPowered = sim?.isRunning ? (inst.runtimeState?.powered ?? true) : false;

    ctx.save();
    ctx.translate(x, y);

    // 1. Purple PCB Body (Classic GY-BME280 Breakout)
    ctx.fillStyle = '#2d1448';
    roundRect(ctx, 0, 0, 68, 64, 5);
    ctx.fill();
    ctx.strokeStyle = '#c5a059'; // Gold edge trim
    ctx.lineWidth = 1;
    ctx.stroke();

    // 2. Mounting Hole
    ctx.fillStyle = '#12071f';
    ctx.beginPath();
    ctx.arc(34, 7, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c5a059';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 3. Metallic BME280 Sensor Package
    const sensorGrad = ctx.createLinearGradient(24, 14, 44, 28);
    sensorGrad.addColorStop(0, '#e0e0e0');
    sensorGrad.addColorStop(0.5, '#9e9e9e');
    sensorGrad.addColorStop(1, '#616161');
    ctx.fillStyle = sensorGrad;
    roundRect(ctx, 24, 14, 20, 14, 2);
    ctx.fill();
    ctx.strokeStyle = '#424242';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Sensor Vent Hole
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(28, 18, 1.2, 0, Math.PI * 2);
    ctx.fill();

    // 4. Power LED Indicator
    ctx.fillStyle = isPowered ? '#00ff66' : '#225533';
    ctx.beginPath();
    ctx.arc(12, 14, 1.5, 0, Math.PI * 2);
    ctx.fill();
    if (isPowered) {
      ctx.shadowColor = '#00ff66';
      ctx.shadowBlur = 4;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // 5. Digital Readout Display Screen
    ctx.fillStyle = '#050b14';
    roundRect(ctx, 6, 31, 56, 20, 3);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Live Readout Text (T, H, P)
    ctx.textAlign = 'left';

    // Temp
    ctx.fillStyle = '#ff9800';
    ctx.font = 'bold 4px monospace';
    ctx.fillText('T:', 10, 37);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${temp.toFixed(1)}°C`, 18, 37);

    // Humidity
    ctx.fillStyle = '#00e5ff';
    ctx.font = 'bold 4px monospace';
    ctx.fillText('H:', 10, 43);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.round(hum)}%`, 18, 43);

    // Pressure
    ctx.fillStyle = '#b388ff';
    ctx.font = 'bold 4px monospace';
    ctx.fillText('P:', 10, 49);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${Math.round(pres)}hPa`, 18, 49);

    // 6. Silkscreen Pin Labels
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 4.5px sans-serif';
    ctx.textAlign = 'center';
    const pinLabels = ['VCC', 'GND', 'SCL', 'SDA'];
    const pinXs = [8.5, 25.5, 42.5, 59.5];

    pinXs.forEach((px, idx) => {
      ctx.fillText(pinLabels[idx], px, 58);

      // Gold Solder Pads
      ctx.fillStyle = '#d4af37';
      ctx.beginPath();
      ctx.arc(px, 62, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Hole
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(px, 62, 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Pin Leads extending to 76
      ctx.strokeStyle = '#d4d4d4';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 64);
      ctx.lineTo(px, 76);
      ctx.stroke();

      // Pin Header Metallic Highlight
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(px - 0.5, 64);
      ctx.lineTo(px - 0.5, 76);
      ctx.stroke();
    });

    // Selection Highlight Box
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, 72, 80);
    }

    ctx.restore();
  }
});

/*----------------------VL53L0X  Time-of-Flight Laser Distance Sensor (I2C)--------------*/

defComp({
  id: 'vl53l0x',
  name: 'VL53L0X ToF Sensor',
  category: 'Sensors',
  icon: '📏',
  desc: 'VL53L0X laser Time-of-Flight distance sensor (I2C @ 0x29). Millimetre accuracy, 200cm range',
  width: 68,
  height: 60,
  defaultProps: { distance: 100 },
  interactive: [
    { field: 'distance', label: 'Dist', min: 0, max: 2000, step: 1, unit: 'mm' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER,   x: 8.5,  y: 60, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND,     x: 25.5, y: 60, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 42.5, y: 60, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 59.5, y: 60, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const dist = inst.runtimeState?.distance ?? inst.props.distance ?? 100;

    ctx.save();
    ctx.translate(x, y);

    // Canvas helper for rounded rectangles
    const drawRoundRect = (cx, cy, w, h, r) => {
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(cx, cy, w, h, r);
      } else {
        ctx.moveTo(cx + r, cy);
        ctx.lineTo(cx + w - r, cy);
        ctx.quadraticCurveTo(cx + w, cy, cx + w, cy + r);
        ctx.lineTo(cx + w, cy + h - r);
        ctx.quadraticCurveTo(cx + w, cy + h, cx + w - r, cy + h);
        ctx.lineTo(cx + r, cy + h);
        ctx.quadraticCurveTo(cx, cy + h, cx, cy + h - r);
        ctx.lineTo(cx, cy + r);
        ctx.quadraticCurveTo(cx, cy, cx + r, cy);
      }
      ctx.closePath();
    };

    // ----------------------------------------------------
    // 1. PURPLE PCB BASE (GY-530 Style)
    // ----------------------------------------------------
    const pcbGrad = ctx.createLinearGradient(0, 0, 68, 0);
    pcbGrad.addColorStop(0, '#2d114d');
    pcbGrad.addColorStop(0.5, '#431973');
    pcbGrad.addColorStop(1, '#230b3e');
    ctx.fillStyle = pcbGrad;
    drawRoundRect(0, 0, 68, 48, 3.5);
    ctx.fill();

    // PCB Gold Chamfer Border & Traces
    ctx.strokeStyle = '#c5a059';
    ctx.lineWidth = 0.6;
    drawRoundRect(0.6, 0.6, 66.8, 46.8, 3);
    ctx.stroke();

    // Corner Mounting Holes with Gold Rings
    [[4, 4], [64, 4]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#120521';
      ctx.beginPath(); ctx.arc(hx, hy, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });

    // ----------------------------------------------------
    // 2. SMD COMPONENTS (Regulator, Resistors, Caps)
    // ----------------------------------------------------
    // SOT-23 Voltage Regulator (3.3V LDO)
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(5, 23, 5, 6);
    // Regulator Leads
    ctx.fillStyle = '#ccc';
    ctx.fillRect(4, 24, 1, 1.2);
    ctx.fillRect(4, 26.8, 1, 1.2);
    ctx.fillRect(10, 25.4, 1, 1.2);

    // SMD 0603 Resistors & Capacitors Helper
    const drawSMD = (cx, cy, color, code) => {
      ctx.fillStyle = '#bbb'; // End caps
      ctx.fillRect(cx - 2.2, cy - 1, 4.4, 2);
      ctx.fillStyle = color; // Body
      ctx.fillRect(cx - 1.5, cy - 1, 3, 2);
      if (code) {
        ctx.fillStyle = '#fff';
        ctx.font = '1.8px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(code, cx, cy + 0.6);
      }
    };

    drawSMD(52, 23, '#222', '103');
    drawSMD(58, 23, '#222', '472');
    drawSMD(52, 27, '#a88254'); // Brown ceramic capacitor
    drawSMD(58, 27, '#a88254');

    // Onboard Power LED
    ctx.fillStyle = '#222';
    ctx.fillRect(5, 14, 3, 2);
    ctx.fillStyle = '#33ff77';
    ctx.fillRect(5.5, 14.3, 2, 1.4);

    // ----------------------------------------------------
    // 3. VL53L0X OPTICAL SENSOR PACKAGE
    // ----------------------------------------------------
    const sensorX = 22;
    const sensorY = 7;
    const sensorW = 24;
    const sensorH = 13;

    // Metallic Sensor Casing Gradient
    const metalGrad = ctx.createLinearGradient(sensorX, sensorY, sensorX, sensorY + sensorH);
    metalGrad.addColorStop(0, '#d6d6d6');
    metalGrad.addColorStop(0.3, '#999999');
    metalGrad.addColorStop(0.7, '#cccccc');
    metalGrad.addColorStop(1, '#777777');
    ctx.fillStyle = metalGrad;
    drawRoundRect(sensorX, sensorY, sensorW, sensorH, 1.5);
    ctx.fill();

    // Dark Glass Optical Aperture Window
    ctx.fillStyle = '#0a0a10';
    drawRoundRect(sensorX + 2, sensorY + 2, sensorW - 4, sensorH - 4, 1);
    ctx.fill();
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // --- Left Aperture: VCSEL 940nm Infrared Laser Emitter ---
    ctx.fillStyle = '#181824';
    ctx.beginPath(); ctx.arc(28, 13.5, 3.2, 0, Math.PI * 2); ctx.fill();

    const isRanging = dist > 0;
    // VCSEL Iris & IR Glow Effect
    ctx.fillStyle = isRanging ? '#ff2255' : '#33111b';
    ctx.beginPath(); ctx.arc(28, 13.5, 1.8, 0, Math.PI * 2); ctx.fill();

    if (isRanging) {
      ctx.save();
      ctx.shadowColor = '#ff0055';
      ctx.shadowBlur = dist < 300 ? 10 : 5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(28, 13.5, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // --- Right Aperture: SPAD Receiver Array ---
    ctx.fillStyle = '#181824';
    ctx.beginPath(); ctx.arc(40, 13.5, 3.2, 0, Math.PI * 2); ctx.fill();
    // Silicon Photodiode Grid Pattern
    ctx.fillStyle = '#112233';
    ctx.fillRect(38.8, 12.3, 2.4, 2.4);
    ctx.strokeStyle = '#225588';
    ctx.lineWidth = 0.4;
    ctx.strokeRect(38.8, 12.3, 2.4, 2.4);

    // Optical Glass Reflection Highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(sensorX + 3, sensorY + 3);
    ctx.lineTo(sensorX + 8, sensorY + 3);
    ctx.stroke();

    // ----------------------------------------------------
    // 4. DIGITAL DISTANCE READOUT DISPLAY
    // ----------------------------------------------------
    ctx.fillStyle = '#050a12';
    drawRoundRect(15, 32, 38, 10, 2);
    ctx.fill();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Glowing Matrix Text
    ctx.fillStyle = '#00f0ff';
    ctx.shadowColor = '#00f0ff';
    ctx.shadowBlur = 4;
    ctx.font = 'bold 6.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${dist}mm`, 34, 39.5);
    ctx.shadowBlur = 0; // Reset glow

    // ----------------------------------------------------
    // 5. SILKSCREEN & PIN LABELS
    // ----------------------------------------------------
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('VL53L0X', 34, 25);
    ctx.font = '2px sans-serif';
    ctx.fillText('GY-530', 34, 28);

    // Pin Silkscreen Above Header
    ctx.font = 'bold 2.5px monospace';
    ctx.fillText('VCC', 8.5, 45.5);
    ctx.fillText('GND', 25.5, 45.5);
    ctx.fillText('SCL', 42.5, 45.5);
    ctx.fillText('SDA', 59.5, 45.5);

    // ----------------------------------------------------
    // 6. HEADER PINS & MALE TERMINALS
    // ----------------------------------------------------
    const pinX = [8.5, 25.5, 42.5, 59.5];

    // Black plastic pin header block
    ctx.fillStyle = '#111111';
    drawRoundRect(3, 47, 62, 4, 1);
    ctx.fill();

    pinX.forEach((px) => {
      // Gold Solder Contacts
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.8, 47.8, 3.6, 2.2);

      // Metallic Header Pins
      const pinGrad = ctx.createLinearGradient(px - 0.8, 50, px + 0.8, 50);
      pinGrad.addColorStop(0, '#777');
      pinGrad.addColorStop(0.5, '#fff');
      pinGrad.addColorStop(1, '#555');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 0.8, 50, 1.6, 10);
    });

    // Selection Halo
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, 72, 64);
    }

    ctx.restore();
  }
});


/* --------------------------RC522  13.56MHz RFID Reader (SPI)------------------*/

defComp({
  id: 'rc522',
  name: 'RC522 RFID Reader',
  category: 'Communication',
  icon: '💳',
  desc: 'RC522 13.56MHz RFID tag reader (SPI). For access control and security gate simulations',
  width: 60,
  height: 80,
  defaultProps: { tagPresent: false, uid: '00:00:00:00' },
  interactive: [
    { field: 'tagPresent', label: 'Tag', min: 0, max: 1, step: 1, unit: '' },
  ],
  pins: [
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 6, y: 80, side: 'bottom' },
    { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 16, y: 80, side: 'bottom' },
    { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 26, y: 80, side: 'bottom' },
    { id: 'MISO', label: 'MISO', type: PIN_TYPE.DIGITAL, x: 36, y: 80, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 46, y: 80, side: 'bottom' },
    { id: 'RST', label: 'RST', type: PIN_TYPE.DIGITAL, x: 8, y: 0, side: 'top' },
    { id: '3V3', label: '3V3', type: PIN_TYPE.POWER, x: 24, y: 0, side: 'top' },
    { id: 'IRQ', label: 'IRQ', type: PIN_TYPE.DIGITAL, x: 40, y: 0, side: 'top' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const tagPresent = inst.runtimeState?._rfidCardPresent
      ?? inst.runtimeState?.tagPresent
      ?? inst.props.tagPresent
      ?? false;

    ctx.save();
    ctx.translate(x, y);

    // PCB body
    ctx.fillStyle = '#0a2463';
    roundRect(ctx, 0, 8, 60, 64, 4);
    ctx.fill();
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Antenna coil (circular traces)
    ctx.strokeStyle = '#c8a452';
    ctx.lineWidth = 1.5;
    for (let r = 12; r <= 26; r += 4) {
      ctx.beginPath();
      ctx.arc(30, 36, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // RC522 chip
    ctx.fillStyle = '#111';
    roundRect(ctx, 18, 28, 24, 16, 2);
    ctx.fill();
    ctx.fillStyle = '#666';
    ctx.font = 'bold 4px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RC522', 30, 38);

    // Status LED
    ctx.fillStyle = tagPresent ? '#00ff00' : '#003300';
    ctx.beginPath();
    ctx.arc(50, 16, 3, 0, Math.PI * 2);
    ctx.fill();
    if (tagPresent) {
      ctx.shadowColor = '#00ff00';
      ctx.shadowBlur = 6;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Tag indicator
    ctx.fillStyle = '#0a0a1a';
    roundRect(ctx, 8, 52, 44, 10, 2);
    ctx.fill();
    ctx.fillStyle = tagPresent ? '#00ff88' : '#666';
    ctx.font = 'bold 5px monospace';
    ctx.fillText(tagPresent ? 'TAG DETECTED' : 'NO TAG', 30, 59);

    // Pin leads
    ctx.strokeStyle = '#a0a0a0';
    ctx.lineWidth = 1.5;
    [6, 16, 26, 36, 46].forEach(px => {
      ctx.beginPath(); ctx.moveTo(px, 72); ctx.lineTo(px, 80); ctx.stroke();
    });
    [8, 24, 40].forEach(px => {
      ctx.beginPath(); ctx.moveTo(px, 8); ctx.lineTo(px, 0); ctx.stroke();
    });

    if (inst.selected) drawSelectionRect(ctx, -2, -4, 64, 88);
    ctx.restore();
  }
});

defComp({
  id: 'rfid_card',
  name: 'RFID Tag Card',
  category: 'Communication',
  icon: '💳',
  desc: 'A draggable simulated RFID card. Move it close to an RC522 reader to scan its UID.',
  width: 96,
  height: 62,
  defaultProps: { label: 'RFID Card', uid: 'A1:B2:C3:D4' },
  pins: [],
  draw(ctx, inst) {
    const { x, y, width = 96, height = 62 } = inst;
    const uid = String(inst.props?.uid || '');
    const label = String(inst.props?.label || 'RFID Card');

    ctx.save();
    ctx.translate(x, y);

    const cardGrad = ctx.createLinearGradient(0, 0, width, height);
    cardGrad.addColorStop(0, '#263b73');
    cardGrad.addColorStop(1, '#101a38');
    ctx.fillStyle = cardGrad;
    roundRect(ctx, 0, 0, width, height, 7);
    ctx.fill();
    ctx.strokeStyle = '#7c9ce8';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(147, 197, 253, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(width - 22, 24, 8, -Math.PI / 2, Math.PI / 2);
    ctx.arc(width - 22, 24, 13, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();

    ctx.fillStyle = '#dbeafe';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label.slice(0, 17), 9, 19);
    ctx.fillStyle = '#a9c4ff';
    ctx.font = '6px monospace';
    ctx.fillText(uid.slice(0, 17), 9, 48);

    if (inst.selected) drawSelectionRect(ctx, -2, -2, width + 4, height + 4);
    ctx.restore();
  }
});

/* ---------------------TSOP4838 IR Receiver (38kHz NEC/RC5)----------*/
  
defComp({
  id: 'ir_receiver',
  name: 'IR Receiver TSOP4838',
  category: 'Input',
  icon: '📲',
  desc: 'TSOP4838 38kHz IR receiver module. Decodes NEC/RC5 infrared remote control signals',
  width: 48,
  height: 50,
  defaultProps: { code: 0, decoding: false },
  pins: [
    { id: 'OUT', label: 'OUT', type: PIN_TYPE.DIGITAL, x: 7, y: 50, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 24, y: 50, side: 'bottom' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 41, y: 50, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const decoding = inst.runtimeState?.decoding ?? inst.props.decoding ?? false;
    const code = inst.runtimeState?.code ?? inst.props.code ?? 0;

    ctx.save();
    ctx.translate(x, y);

    // Body
    ctx.fillStyle = '#1a1a1a';
    roundRect(ctx, 4, 4, 40, 36, 3);
    ctx.fill();

    // IR lens
    const lensGrad = ctx.createRadialGradient(24, 16, 2, 24, 16, 10);
    lensGrad.addColorStop(0, '#333');
    lensGrad.addColorStop(1, '#111');
    ctx.fillStyle = lensGrad;
    ctx.beginPath();
    ctx.arc(24, 16, 10, 0, Math.PI * 2);
    ctx.fill();

    // Receiving element
    ctx.fillStyle = decoding ? '#ff0000' : '#440000';
    ctx.beginPath();
    ctx.arc(24, 16, 4, 0, Math.PI * 2);
    ctx.fill();
    if (decoding) {
      ctx.shadowColor = '#ff0000';
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Label
    ctx.fillStyle = '#888';
    ctx.font = 'bold 4px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TSOP', 24, 32);
    ctx.fillText('4838', 24, 37);

    // Code display
    if (code > 0) {
      ctx.fillStyle = '#0a0a1a';
      roundRect(ctx, 4, 42, 40, 6, 1);
      ctx.fill();
      ctx.fillStyle = '#00ff88';
      ctx.font = 'bold 4px monospace';
      ctx.fillText(`0x${code.toString(16).toUpperCase().padStart(4, '0')}`, 24, 47);
    }

    // Pin leads
    ctx.strokeStyle = '#a0a0a0';
    ctx.lineWidth = 1.5;
    [7, 24, 41].forEach(px => {
      ctx.beginPath(); ctx.moveTo(px, 40); ctx.lineTo(px, 50); ctx.stroke();
    });

    if (inst.selected) drawSelectionRect(ctx, 0, 0, 48, 52);
    ctx.restore();
  }
});

/*--------------------------  HC-05 Bluetooth Module (UART)  -----------------*/

defComp({
  id: 'hc05',
  name: 'HC-05 Bluetooth',
  category: 'Communication',
  icon: 'ᚼᛒ',
  desc: 'HC-05 serial-to-Bluetooth transceiver module (ZS-040 breakout). For mobile app communication',
  width: 54,
  height: 85,
  defaultProps: { connected: false, rxData: '', onPayload: '1', offPayload: '0' },
  interactive: [
    { field: 'connected', label: 'Conn', min: 0, max: 1, step: 1, unit: '' },
    { field: 'onPayload', label: 'ON Msg', type: 'text' },
    { field: 'offPayload', label: 'OFF Msg', type: 'text' },
    { field: 'rxData', label: 'RX Data', type: 'text' },
  ],
  contextMenu: [
    {
      label: 'Open Virtual Smartphone Controller',
      icon: '📱',
      action: (inst) => {
        if (window.BluetoothPhoneModal) {
          window.BluetoothPhoneModal.open(inst);
        } else if (window.App?.openBluetoothPhoneModal) {
          window.App.openBluetoothPhoneModal(inst);
        }
      },
    },
    {
      label: 'Connect / Disconnect Bluetooth',
      icon: '📶',
      action: (inst) => {
        window.BluetoothPhoneModal?.toggleConnect(inst);
      },
    },
    {
      label: "Send '1' (Turn LED ON)",
      icon: '💡',
      action: (inst) => {
        if (window.BluetoothPhoneModal?.sendDataFor) {
          window.BluetoothPhoneModal.sendDataFor(inst, '1');
        } else {
          window.BluetoothPhoneModal?.sendData('1');
        }
      },
    },
    {
      label: "Send '0' (Turn LED OFF)",
      icon: '🌑',
      action: (inst) => {
        if (window.BluetoothPhoneModal?.sendDataFor) {
          window.BluetoothPhoneModal.sendDataFor(inst, '0');
        } else {
          window.BluetoothPhoneModal?.sendData('0');
        }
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
  pins: [
    { id: 'STATE', label: 'STATE', type: PIN_TYPE.DIGITAL, x: 7,  y: 85, side: 'bottom' },
    { id: 'RXD',   label: 'RXD',   type: PIN_TYPE.DIGITAL, x: 15, y: 85, side: 'bottom' },
    { id: 'TXD',   label: 'TXD',   type: PIN_TYPE.DIGITAL, x: 23, y: 85, side: 'bottom' },
    { id: 'GND',   label: 'GND',   type: PIN_TYPE.GND,     x: 31, y: 85, side: 'bottom' },
    { id: 'VCC',   label: 'VCC',   type: PIN_TYPE.POWER,   x: 39, y: 85, side: 'bottom' },
    { id: 'EN',    label: 'EN',    type: PIN_TYPE.DIGITAL, x: 47, y: 85, side: 'bottom' },
  ],
  step(inst, sim) {
    if (!sim || !sim.isRunning) return;
    const connected = inst.runtimeState?.connected ?? inst.props?.connected ?? false;
    sim.setPinState(`${inst.id}_STATE`, connected ? 1 : 0);
    if (!connected) return;
    const rxData = inst.runtimeState?.rxData ?? inst.props?.rxData ?? '';
    if (typeof rxData === 'string' && rxData.length > 0) {
      sim.sendSerialInput(rxData);
      if (inst.runtimeState) inst.runtimeState.rxData = '';
      else inst.props.rxData = '';
    }
  },
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const connected = inst.runtimeState?.connected ?? inst.props.connected ?? false;
    const isRunning = sim && sim.isRunning;
    const time = Date.now();

    ctx.save();
    ctx.translate(x, y);

    // Canvas helper for rounded rectangles
    const drawRoundRect = (cx, cy, w, h, r) => {
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(cx, cy, w, h, r);
      } else {
        ctx.moveTo(cx + r, cy);
        ctx.lineTo(cx + w - r, cy);
        ctx.quadraticCurveTo(cx + w, cy, cx + w, cy + r);
        ctx.lineTo(cx + w, cy + h - r);
        ctx.quadraticCurveTo(cx + w, cy + h, cx + w - r, cy + h);
        ctx.lineTo(cx + r, cy + h);
        ctx.quadraticCurveTo(cx, cy + h, cx, cy + h - r);
        ctx.lineTo(cx, cy + r);
        ctx.quadraticCurveTo(cx, cy, cx + r, cy);
      }
      ctx.closePath();
    };

    // ----------------------------------------------------
    // 1. BASE BREAKOUT PCB (ZS-040 Blue Board)
    // ----------------------------------------------------
    const pcbGrad = ctx.createLinearGradient(0, 0, 54, 0);
    pcbGrad.addColorStop(0, '#0c2340');
    pcbGrad.addColorStop(0.5, '#133863');
    pcbGrad.addColorStop(1, '#0b1d36');
    ctx.fillStyle = pcbGrad;
    drawRoundRect(0, 0, 54, 72, 3);
    ctx.fill();

    // PCB Edge Chamfer Highlight
    ctx.strokeStyle = '#2d588c';
    ctx.lineWidth = 0.8;
    drawRoundRect(0.5, 0.5, 53, 71, 2.5);
    ctx.stroke();

    // Corner Mounting Holes
    [ [4, 4], [50, 4] ].forEach(([hx, hy]) => {
      ctx.fillStyle = '#060f1c';
      ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059'; // Gold copper ring
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });

    // ----------------------------------------------------
    // 2. GREEN CASTELLATED SUB-MODULE BOARD
    // ----------------------------------------------------
    const subGrad = ctx.createLinearGradient(5, 6, 49, 6);
    subGrad.addColorStop(0, '#0d4218');
    subGrad.addColorStop(0.5, '#165c24');
    subGrad.addColorStop(1, '#0b3814');
    ctx.fillStyle = subGrad;
    drawRoundRect(5, 6, 44, 48, 2);
    ctx.fill();

    // Gold Castellated Soldering Pads (Edges of sub-module)
    ctx.fillStyle = '#d4af37';
    for (let py = 14; py <= 48; py += 4) {
      ctx.fillRect(4.2, py, 2, 1.6);  // Left pads
      ctx.fillRect(47.8, py, 2, 1.6); // Right pads
    }
    for (let px = 10; px <= 42; px += 4) {
      ctx.fillRect(px, 52.8, 1.6, 2); // Bottom pads
    }

    // ----------------------------------------------------
    // 3. MEANDER PCB ANTENNA (Gold Traces)
    // ----------------------------------------------------
    ctx.strokeStyle = '#e5c158';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(9, 18);
    ctx.lineTo(9, 9);
    ctx.lineTo(13, 9);
    ctx.lineTo(13, 16);
    ctx.lineTo(17, 16);
    ctx.lineTo(17, 9);
    ctx.lineTo(21, 9);
    ctx.lineTo(21, 16);
    ctx.lineTo(25, 16);
    ctx.lineTo(25, 9);
    ctx.stroke();

    // ----------------------------------------------------
    // 4. IC CHIPS & COMPONENTS ON SUB-MODULE
    // ----------------------------------------------------
    // CSR BC417 Main Controller Chip (QFN Package)
    ctx.fillStyle = '#1c1d21';
    drawRoundRect(14, 22, 18, 18, 1);
    ctx.fill();

    // QFN Metallic Pins
    ctx.fillStyle = '#a0a0a0';
    for (let p = 16; p <= 28; p += 3) {
      ctx.fillRect(12.8, p, 1.2, 1); // Left
      ctx.fillRect(32, p, 1.2, 1);   // Right
      ctx.fillRect(p, 20.8, 1, 1.2); // Top
      ctx.fillRect(p, 40, 1, 1.2);   // Bottom
    }

    // CSR Chip Markings
    ctx.fillStyle = '#7a7e85';
    ctx.font = 'bold 3.2px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CSR', 23, 29);
    ctx.font = '2.5px monospace';
    ctx.fillText('BC417', 23, 33);
    // Pin 1 Index Dot
    ctx.beginPath(); ctx.arc(16, 24, 0.6, 0, Math.PI * 2); ctx.fill();

    // 8Mbit External Flash Memory IC
    ctx.fillStyle = '#151618';
    drawRoundRect(35, 30, 10, 12, 1);
    ctx.fill();
    ctx.fillStyle = '#61656c';
    ctx.font = '2.2px monospace';
    ctx.fillText('4256', 40, 37);

    // 26MHz Quartz Crystal Oscillator (Silver Metal Can)
    const xtalGrad = ctx.createLinearGradient(35, 20, 45, 25);
    xtalGrad.addColorStop(0, '#c0c0c0');
    xtalGrad.addColorStop(0.5, '#f0f0f0');
    xtalGrad.addColorStop(1, '#8a8a8a');
    ctx.fillStyle = xtalGrad;
    drawRoundRect(35, 20, 10, 6, 1.5);
    ctx.fill();
    ctx.fillStyle = '#444';
    ctx.font = 'bold 2px sans-serif';
    ctx.fillText('26.0', 40, 24);

    // SMD Passives (0603 Resistors & Capacitors)
    const drawSMD = (cx, cy, isCap = false) => {
      ctx.fillStyle = isCap ? '#a87948' : '#222'; // Cap brown vs Resistor black
      ctx.fillRect(cx, cy, 3, 1.6);
      ctx.fillStyle = '#c0c0c0'; // Silver end caps
      ctx.fillRect(cx, cy, 0.6, 1.6);
      ctx.fillRect(cx + 2.4, cy, 0.6, 1.6);
    };
    drawSMD(10, 44, true);
    drawSMD(15, 44, false);
    drawSMD(20, 44, false);
    drawSMD(36, 45, true);

    // ----------------------------------------------------
    // 5. BREAKOUT COMPONENTS (Button, Regulator, LED)
    // ----------------------------------------------------
    // KEY / EN Tactile Push Button (Top Right)
    ctx.fillStyle = '#a0a0a0';
    ctx.fillRect(44, 56, 5, 5); // Metal case
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(46.5, 58.5, 1.5, 0, Math.PI * 2); ctx.fill(); // Button actuator

    // 3.3V LDO Voltage Regulator (SOT-23 Package)
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(8, 56, 6, 4);
    ctx.fillStyle = '#a0a0a0';
    ctx.fillRect(7, 57, 1, 0.8);
    ctx.fillRect(7, 59, 1, 0.8);
    ctx.fillRect(14, 58, 1, 1);

    // ----------------------------------------------------
    // 6. REALISTIC STATE LED (Blinking / Solid Animation)
    // ----------------------------------------------------
    // LED State: Fast Blink when pairing (5Hz), Solid/Glow when connected
    let ledOn = false;
    if (isRunning) {
      if (connected) {
        ledOn = true;
      } else {
        ledOn = Math.floor(time / 200) % 2 === 0; // 5Hz Pairing Blink
      }
    }

    // Status LED Body
    ctx.fillStyle = '#222';
    drawRoundRect(24, 56, 6, 4, 1);
    ctx.fill();

    // LED Diode Glow
    ctx.fillStyle = ledOn ? '#00f0ff' : '#003344';
    ctx.beginPath(); ctx.arc(27, 58, 1.5, 0, Math.PI * 2); ctx.fill();

    if (ledOn) {
      ctx.save();
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = connected ? 10 : 6;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(27, 58, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // ----------------------------------------------------
    // 7. SILKSCREEN TEXT & LABELS
    // ----------------------------------------------------
    ctx.fillStyle = '#f0f4f8';
    ctx.font = 'bold 5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HC-05', 27, 66);

    ctx.font = '3px sans-serif';
    ctx.fillText('KEY', 46.5, 64);

    // Pin Labels silkscreen at bottom of board
    ctx.font = 'bold 3px monospace';
    const pinLabels = ['STATE', 'RXD', 'TXD', 'GND', 'VCC', 'EN'];
    const pinX = [7, 15, 23, 31, 39, 47];
    pinX.forEach((px, idx) => {
      ctx.fillText(pinLabels[idx], px, 70);
    });

    // ----------------------------------------------------
    // 8. HEADER PINS & PADS
    // ----------------------------------------------------
    pinX.forEach((px) => {
      // Golden Square Pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 2.2, 70.5, 4.4, 2);

      // Pin Hole
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(px, 71.5, 0.9, 0, Math.PI * 2); ctx.fill();

      // Pin Extension Metallic Shafts
      const pinGrad = ctx.createLinearGradient(px - 1, 72, px + 1, 72);
      pinGrad.addColorStop(0, '#888');
      pinGrad.addColorStop(0.5, '#fff');
      pinGrad.addColorStop(1, '#666');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 1, 72, 2, 13);
    });

    // Selection Halo
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, 58, 89);
    }

    ctx.restore();
  }
});

/* ══════════════ CLASS-BASED SENSOR COMPONENTS ══════════════ */

class LDRComponent extends Component {
  getPins() {
    return [
      { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 60, side: 'bottom' },
      { id: 'a', label: 'AO', type: PIN_TYPE.ANALOG, x: 25, y: 60, side: 'bottom' },
      { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 40, y: 60, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    const aPin = this.getConnectedPinNum('a');
    if (aPin !== null && sim && sim.pinStates) {
      const val = this.runtimeState.light !== undefined ? this.runtimeState.light : (this.props.light || 512);
      sim.pinStates[`pin_${aPin}`] = val;
    }
  }
}

class PIRComponent extends Component {
  getPins() {
    return [
      { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 16, y: 62, side: 'bottom' },
      { id: 'out', label: 'OUT', type: PIN_TYPE.DIGITAL, x: 28, y: 62, side: 'bottom' },
      { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 40, y: 62, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    const outPin = this.getConnectedPinNum('out');
    if (outPin !== null && sim && sim.pinStates) {
      const motion = this.runtimeState.motion !== undefined ? !!this.runtimeState.motion : !!(this.props.motion || 0);
      sim.pinStates[`pin_${outPin}`] = motion ? 1 : 0;
    }
  }
}

class LM35SensorComponent extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC (+5V)', type: PIN_TYPE.POWER, x: 15, y: 80, side: 'bottom' },
      { id: 'OUT', label: 'VOUT', type: PIN_TYPE.ANALOG, x: 30, y: 80, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 45, y: 80, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    const outPin = this.getConnectedPinNum('OUT');
    if (outPin !== null && sim && sim.pinStates) {
      const temp = this.runtimeState.temp !== undefined
        ? this.runtimeState.temp
        : (this.props.temp ?? 25);
      const vRef = (canvas && typeof canvas._resolveAnalogVRef === 'function')
        ? canvas._resolveAnalogVRef(this.id, 'OUT')
        : 5.0;
      const voltage = Math.max(0, temp * 0.01);
      const adcVal = Math.max(0, Math.min(1023, Math.round((voltage / vRef) * 1023)));
      sim.pinStates[`pin_${outPin}`] = adcVal;
    }
  }
}

class IRObstacleComponent extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 15, y: 92, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 27, y: 92, side: 'bottom' },
      { id: 'OUT', label: 'OUT', type: PIN_TYPE.DIGITAL, x: 39, y: 92, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    if (!sim || !sim.pinStates) return;
    const detected = this.runtimeState?.detected ?? this.props.detected ?? 0;
    this.runtimeState.detected = detected;
    this.runtimeState.OUT = detected ? 0 : 1;
    const outPn = this.getConnectedPinNum('OUT');
    if (outPn !== null) sim.pinStates[`pin_${outPn}`] = detected ? 0 : 1;
  }
}

class FlexSensorComponent extends Component {
  getPins() {
    return [
      { id: 'SIG', label: 'SIG', type: PIN_TYPE.ANALOG, x: 15, y: 70, side: 'bottom' },
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 30, y: 70, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    if (!sim || !sim.pinStates) return;
    const bend = this.runtimeState?.bend ?? this.props.bend ?? 0;
    this.runtimeState.bend = bend;
    const sigPn = this.getConnectedPinNum('SIG');
    if (sigPn !== null) sim.pinStates[`pin_${sigPn}`] = bend;
  }
}

class ThermistorComponent extends Component {
  getPins() {
    return [
      { id: 'p1', label: '1', type: PIN_TYPE.ANALOG, x: 10, y: 50, side: 'bottom' },
      { id: 'p2', label: '2', type: PIN_TYPE.GND, x: 30, y: 50, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    if (!sim || !sim.pinStates) return;
    const temp = this.runtimeState?.temperature ?? this.props.temperature ?? 25;
    this.runtimeState.temperature = temp;
    const analogVal = Math.round(((temp + 10) / 90) * 1023);
    const p1Pn = this.getConnectedPinNum('p1');
    if (p1Pn !== null) sim.pinStates[`pin_${p1Pn}`] = Math.max(0, Math.min(1023, analogVal));
  }
}

class MPU6050Component extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 15, y: 70, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 30, y: 70, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 45, y: 70, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 60, y: 70, side: 'bottom' },
    ];
  }
  update(canvas) {
    const defaults = {
      accelX: 0,
      accelY: 0,
      accelZ: 1024,
      gyroX: 0,
      gyroY: 0,
      gyroZ: 0,
    };
    for (const [key, fallback] of Object.entries(defaults)) {
      if (this.runtimeState[key] === undefined) {
        this.runtimeState[key] = this.props[key] ?? fallback;
      }
    }
  }
}

registerComponent('ldr', LDRComponent);
registerComponent('pir', PIRComponent);
registerComponent('lm35_sensor', LM35SensorComponent);
registerComponent('ir_obstacle', IRObstacleComponent);
registerComponent('flex_sensor', FlexSensorComponent);
registerComponent('thermistor', ThermistorComponent);
registerComponent('mpu6050', MPU6050Component);

class MQ2GasComponent extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 90, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 24, y: 90, side: 'bottom' },
      { id: 'D0', label: 'D0', type: PIN_TYPE.DIGITAL, x: 44, y: 90, side: 'bottom' },
      { id: 'A0', label: 'A0', type: PIN_TYPE.ANALOG, x: 58, y: 90, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    if (!sim || !sim.pinStates) return;
    const gasLevel = Number(this.runtimeState?.gasLevel ?? this.props.gasLevel ?? 0);
    const threshold = Number(this.props.threshold ?? 500);
    this.runtimeState.gasLevel = gasLevel;
    this.runtimeState.d0High = gasLevel > threshold ? 1 : 0;

    const a0Pin = this.getConnectedPinNum('A0');
    if (a0Pin !== null) sim.pinStates[`pin_${a0Pin}`] = gasLevel;

    const d0Pin = this.getConnectedPinNum('D0');
    if (d0Pin !== null) sim.pinStates[`pin_${d0Pin}`] = gasLevel > threshold ? 1 : 0;
  }
}

registerComponent('mq2_gas', MQ2GasComponent);

/* ═══════════════════════ DS3231 RTC Class ═══════════════════════ */

class DS3231Component extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 14, y: 82, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 30, y: 82, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 46, y: 82, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 62, y: 82, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = window.ArduinoSim;
    if (!sim || !sim.pinStates) return;
    const rs = this.runtimeState;
    const pr = this.props || {};
    if (!rs._initialized) {
      rs._initialized = true;
      rs.hour = pr.hour ?? 12;
      rs.minute = pr.minute ?? 0;
      rs.second = pr.second ?? 0;
      rs.day = pr.day ?? 1;
      rs.month = pr.month ?? 1;
      rs.year = pr.year ?? 26;
      rs.temperature = pr.temperature ?? 25.0;
      rs._lastTick = sim.simTime ?? 0;
    }
    rs.temperature = pr.temperature ?? 25.0;
  }
}

registerComponent('ds3231', DS3231Component);

/* ═══════════════════════ DS3231 RTC Module (I2C @ 0x68) ═══════════════════════ */

defComp({
  id: 'ds3231',
  name: 'DS3231 RTC Module',
  category: 'Sensors',
  icon: '🕐',
  desc: 'DS3231 high-precision RTC module with battery backup — I2C @ 0x68. Provides real-time clock with date, temperature, and two alarms',
  width: 76,
  height: 82,
  defaultProps: {
    hour: 12, minute: 0, second: 0,
    day: 1, month: 1, year: 26,
    alarm1Hour: 0, alarm1Minute: 0, alarm1Second: 0,
    alarm2Hour: 0, alarm2Minute: 0,
    temperature: 25.0,
  },
  // interactive: [
  //   { field: 'hour', label: 'Hour', min: 0, max: 23, step: 1, unit: 'h' },
  //   { field: 'minute', label: 'Min', min: 0, max: 59, step: 1, unit: 'm' },
  //   { field: 'second', label: 'Sec', min: 0, max: 59, step: 1, unit: 's' },
  //   { field: 'day', label: 'Day', min: 1, max: 31, step: 1, unit: '' },
  //   { field: 'month', label: 'Month', min: 1, max: 12, step: 1, unit: '' },
  //   { field: 'year', label: 'Year', min: 0, max: 99, step: 1, unit: '' },
  //   { field: 'temperature', label: 'Temp', min: -40, max: 85, step: 0.25, unit: '°C' },
  // ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 14, y: 82, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 30, y: 82, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 46, y: 82, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 62, y: 82, side: 'bottom' },
  ],
  step(inst, sim) {
    if (!sim?.isRunning) return;
    if (!inst.runtimeState) inst.runtimeState = {};

    const rs = inst.runtimeState;
    const pr = inst.props || {};

    /* On first tick, seed the RTC from the interactive props or system clock */
    if (!rs._initialized) {
      rs._initialized = true;
      rs.hour = pr.hour ?? 12;
      rs.minute = pr.minute ?? 0;
      rs.second = pr.second ?? 0;
      rs.day = pr.day ?? 1;
      rs.month = pr.month ?? 1;
      rs.year = pr.year ?? 26;
      rs.temperature = pr.temperature ?? 25.0;
      rs._lastTick = sim.simTime ?? 0;
      rs.alarm1Enabled = false;
      rs.alarm2Enabled = false;
      rs.alarm1Flag = false;
      rs.alarm2Flag = false;
      rs.osf = false;
    }

    /* Advance clock by elapsed sim-time */
    const now = sim.simTime ?? 0;
    const elapsed = now - (rs._lastTick || 0);
    rs._lastTick = now;
    if (elapsed > 0) {
      rs._accMs = (rs._accMs || 0) + elapsed;
      var secToAdd = (rs._accMs / 1000) | 0;
      if (secToAdd > 0) {
        rs._accMs -= secToAdd * 1000;
        rs.second += secToAdd;
      }
      while (rs.second >= 60) { rs.second -= 60; rs.minute++; }
      while (rs.second < 0)  { rs.second += 60; rs.minute--; }
      while (rs.minute >= 60) { rs.minute -= 60; rs.hour++; }
      while (rs.minute < 0)  { rs.minute += 60; rs.hour--; }
      while (rs.hour >= 24)  { rs.hour -= 24; rs.day++; }
      while (rs.hour < 0)    { rs.hour += 24; rs.day--; }
      const daysInMonth = [31, (rs.year % 4 === 0 ? 29 : 28), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      const maxDay = daysInMonth[(rs.month - 1)] || 31;
      while (rs.day > maxDay) { rs.day -= maxDay; rs.month++; }
      while (rs.day < 1)      { rs.month--; rs.day += (daysInMonth[(rs.month - 1)] || 31); }
      while (rs.month > 12) { rs.month -= 12; rs.year++; }
      while (rs.month < 1)  { rs.month += 12; rs.year--; }
    }

    /* Check alarm1 (seconds match) */
    if (rs.alarm1Enabled && !rs.alarm1Flag) {
      if (rs.second === (pr.alarm1Second ?? 0) &&
          rs.minute === (pr.alarm1Minute ?? 0) &&
          rs.hour   === (pr.alarm1Hour ?? 0)) {
        rs.alarm1Flag = true;
        const sim2 = window.ArduinoSim;
        if (sim2 && sim2._serialLog) sim2._serialLog('[DS3231] Alarm 1 triggered!\n', 'system');
      }
    }
    /* Check alarm2 (minutes match) */
    if (rs.alarm2Enabled && !rs.alarm2Flag) {
      if (rs.minute === (pr.alarm2Minute ?? 0) &&
          rs.hour   === (pr.alarm2Hour ?? 0)) {
        rs.alarm2Flag = true;
        const sim3 = window.ArduinoSim;
        if (sim3 && sim3._serialLog) sim3._serialLog('[DS3231] Alarm 2 triggered!\n', 'system');
      }
    }
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const isRunning = !!(sim && sim.isRunning);

    const rs = inst.runtimeState || {};
    const pr = inst.props || {};
    const hour   = rs.hour   ?? pr.hour   ?? 12;
    const minute = rs.minute ?? pr.minute ?? 0;
    const second = rs.second ?? pr.second ?? 0;
    const day    = rs.day    ?? pr.day    ?? 1;
    const month  = rs.month  ?? pr.month  ?? 1;
    const year   = rs.year   ?? pr.year   ?? 26;
    const temp   = rs.temperature ?? pr.temperature ?? 25.0;

    ctx.save();
    ctx.translate(x, y);

    /* Helper */
    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    /* ── 1. PCB Body (blue DS3231 breakout board) ── */
    ctx.fillStyle = '#0a2240';
    drawRR(0, 0, 76, 68, 4);
    ctx.fill();
    ctx.strokeStyle = '#1a4a7a';
    ctx.lineWidth = 1;
    ctx.stroke();

    /* Inner border line */
    ctx.strokeStyle = 'rgba(100, 180, 255, 0.15)';
    ctx.lineWidth = 0.5;
    drawRR(2, 2, 72, 64, 3);
    ctx.stroke();

    /* ── 2. DS3231 IC Chip ── */
    const icX = 22, icY = 6, icW = 32, icH = 16;
    ctx.fillStyle = '#181818';
    drawRR(icX, icY, icW, icH, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 0.4;
    ctx.stroke();

    /* Pin 1 dot */
    ctx.fillStyle = '#555';
    ctx.beginPath(); ctx.arc(icX + 3, icY + 3, 0.8, 0, Math.PI * 2); ctx.fill();

    /* Chip marking */
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = 'bold 3.8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DS3231', icX + 16, icY + 9);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '2.8px monospace';
    ctx.fillText('MAXIM', icX + 16, icY + 13);

    /* IC pins (SMD pads) */
    ctx.fillStyle = '#b0b0b0';
    for (let p = 0; p < 8; p++) {
      ctx.fillRect(icX + 3 + p * 3.5, icY - 1, 2, 1.5);  // top
      ctx.fillRect(icX + 3 + p * 3.5, icY + icH - 0.5, 2, 1.5); // bottom
    }

    /* ── 3. Battery holder (CR2032) ── */
    ctx.fillStyle = '#888';
    ctx.beginPath(); ctx.arc(64, 14, 8, 0, Math.PI * 2); ctx.fill();
    const battGrad = ctx.createRadialGradient(64, 14, 2, 64, 14, 8);
    battGrad.addColorStop(0, '#ccc');
    battGrad.addColorStop(0.6, '#999');
    battGrad.addColorStop(1, '#666');
    ctx.fillStyle = battGrad;
    ctx.beginPath(); ctx.arc(64, 14, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#aaa';
    ctx.font = 'bold 3px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CR2032', 64, 15);

    /* ── 4. Crystal / oscillator ── */
    ctx.fillStyle = '#c0c0c0';
    drawRR(6, 6, 10, 5, 1);
    ctx.fill();
    ctx.fillStyle = '#666';
    ctx.font = '2.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('32.768', 11, 10);

    /* ── 5. SMD passive components ── */
    ctx.fillStyle = '#222';
    [[6, 16], [6, 22], [18, 22], [42, 22]].forEach(([rx, ry]) => {
      ctx.fillRect(rx, ry, 5, 2.5);
      ctx.fillStyle = '#999';
      ctx.fillRect(rx, ry, 0.7, 2.5);
      ctx.fillRect(rx + 4.3, ry, 0.7, 2.5);
      ctx.fillStyle = '#222';
    });

    /* ── 6. Power indicator LED (green) ── */
    ctx.fillStyle = isRunning ? '#00ff44' : '#223322';
    ctx.beginPath(); ctx.arc(6, 30, 1.5, 0, Math.PI * 2); ctx.fill();
    if (isRunning) {
      ctx.shadowColor = '#00ff44'; ctx.shadowBlur = 4;
      ctx.fill(); ctx.shadowBlur = 0;
    }

    /* ── 7. Silkscreen label ── */
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 4.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DS3231', 38, 40);
    ctx.fillStyle = 'rgba(100,180,255,0.6)';
    ctx.font = '3px monospace';
    ctx.fillText('I2C 0x68', 38, 45);

    /* ── 8. Live Time Display Screen ── */
    ctx.fillStyle = '#050e1a';
    drawRR(4, 50, 68, 14, 2);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0,200,255,0.4)' : 'rgba(40,60,90,0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    const pad2 = (n) => String(Math.floor(n)).padStart(2, '0');
    const timeStr = `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
    ctx.textAlign = 'center';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.fillStyle = isRunning ? '#00e5ff' : '#546e7a';
    if (isRunning) { ctx.shadowColor = '#00e5ff'; ctx.shadowBlur = 3; }
    ctx.fillText(timeStr, 38, 60);
    ctx.shadowBlur = 0;

    const months = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
    const dateStr = `${pad2(day)} ${months[(month - 1)] || '???'} 20${pad2(year)}`;
    ctx.font = '3px "JetBrains Mono", monospace';
    ctx.fillStyle = isRunning ? '#80cbc4' : '#455a64';
    ctx.fillText(dateStr, 38, 64);

    /* Temperature readout */
    ctx.textAlign = 'right';
    ctx.font = 'bold 3px "JetBrains Mono", monospace';
    ctx.fillStyle = isRunning ? '#ffab40' : '#455a64';
    ctx.fillText(`${temp.toFixed(1)}°C`, 70, 56);

    /* ── 9. Pin Headers (bottom) ── */
    ctx.fillStyle = '#111';
    drawRR(6, 68, 64, 5, 1); ctx.fill();

    const pinXs = [14, 30, 46, 62];
    const pinLabels = ['VCC', 'GND', 'SCL', 'SDA'];
    pinXs.forEach((px, i) => {
      /* Gold pad */
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 68.5, 3, 3);
      /* Silver pin lead */
      const pinGrad = ctx.createLinearGradient(px - 1, 71, px + 1, 82);
      pinGrad.addColorStop(0, '#aaa');
      pinGrad.addColorStop(0.5, '#fff');
      pinGrad.addColorStop(1, '#666');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 0.9, 71, 1.8, 11);
    });

    /* Pin labels */
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3.5px monospace';
    ctx.textAlign = 'center';
    pinXs.forEach((px, i) => ctx.fillText(pinLabels[i], px, 67));

    /* ── 10. Selection highlight ── */
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -3, -2, 82, 86);
    }

    ctx.restore();
  }
});

/* ═══════════════════════ GPS NEO-6M/8M Module ═══════════════════════ */

function gpsNmeaChecksum(body) {
  let checksum = 0;
  for (let i = 0; i < body.length; i++) checksum ^= body.charCodeAt(i);
  return `$${body}*${checksum.toString(16).toUpperCase().padStart(2, '0')}\r\n`;
}

function gpsNmeaCoordinate(value, isLatitude) {
  let degrees = Math.floor(Math.abs(value));
  let minuteUnits = Math.round((Math.abs(value) - degrees) * 60 * 10000);
  if (minuteUnits >= 600000) {
    degrees++;
    minuteUnits = 0;
  }
  const minutes = (minuteUnits / 10000).toFixed(4).padStart(7, '0');
  return `${String(degrees).padStart(isLatitude ? 2 : 3, '0')}${minutes}`;
}

function gpsMovePosition(latitude, longitude, speedKmph, courseDeg, elapsedMs) {
  const distanceKm = speedKmph * elapsedMs / 3600000;
  if (distanceKm <= 0) return { latitude, longitude };

  const earthRadiusKm = 6371.0088;
  const angularDistance = distanceKm / earthRadiusKm;
  const bearing = courseDeg * Math.PI / 180;
  const lat1 = latitude * Math.PI / 180;
  const lon1 = longitude * Math.PI / 180;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDistance) +
    Math.cos(lat1) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(lat1),
    Math.cos(angularDistance) - Math.sin(lat1) * Math.sin(lat2),
  );
  return {
    latitude: lat2 * 180 / Math.PI,
    longitude: ((lon2 * 180 / Math.PI + 540) % 360) - 180,
  };
}

defComp({
  id: 'gps_neo6m',
  name: 'GPS NEO-6M/8M',
  category: 'Communication',
  icon: '🛰️',
  desc: 'NEO-6M/8M GPS module with GGA/RMC NMEA output, simulated movement, fix acquisition, and TinyGPS++ support',
  width: 64,
  height: 80,
  defaultProps: {
    latitude: 28.6139,
    longitude: 77.2090,
    altitude: 215,
    satellites: 8,
    speedKmph: 0,
    courseDeg: 0,
    powered: true,
    hdop: 1.0,
    baudRate: 9600,
  },
  interactive: [
    { field: 'latitude', label: 'Lat', min: -90, max: 90, step: 0.0001, unit: '°' },
    { field: 'longitude', label: 'Lng', min: -180, max: 180, step: 0.0001, unit: '°' },
    { field: 'altitude', label: 'Alt', min: -500, max: 9000, step: 1, unit: 'm' },
    { field: 'satellites', label: 'Sats', min: 0, max: 20, step: 1, unit: '' },
    { field: 'speedKmph', label: 'Speed', min: 0, max: 300, step: 1, unit: 'km/h' },
    { field: 'courseDeg', label: 'Course', min: 0, max: 359, step: 1, unit: '°' },
    { field: 'powered', label: 'Power', type: 'toggle', min: 0, max: 1 },
    { field: 'baudRate', label: 'Baud', min: 4800, max: 115200, step: 4800, unit: 'bps' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 12, y: 80, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 26, y: 80, side: 'bottom' },
    { id: 'TX', label: 'TX', type: PIN_TYPE.DIGITAL, x: 40, y: 80, side: 'bottom' },
    { id: 'RX', label: 'RX', type: PIN_TYPE.DIGITAL, x: 54, y: 80, side: 'bottom' },
  ],

  step(inst, sim) {
    if (!sim?.isRunning) return;

    inst.runtimeState = inst.runtimeState || {};
    const state = inst.runtimeState;
    const props = inst.props || {};
    if (state.latitude === undefined) state.latitude = props.latitude ?? 28.6139;
    if (state.longitude === undefined) state.longitude = props.longitude ?? 77.2090;
    if (state.altitude === undefined) state.altitude = props.altitude ?? 215;
    if (state.satellites === undefined) state.satellites = props.satellites ?? 8;
    if (state.speedKmph === undefined) state.speedKmph = props.speedKmph ?? 0;
    if (state.courseDeg === undefined) state.courseDeg = props.courseDeg ?? 0;
    if (state.powered === undefined) state.powered = props.powered ?? true;
    if (state.lastNmeaTime === undefined) state.lastNmeaTime = null;
    if (state.lastMovementTime === undefined) state.lastMovementTime = null;
    if (state.fixCandidateSince === undefined) state.fixCandidateSince = null;
    if (state.utcStartMs === undefined) state.utcStartMs = null;

    const now = Number.isFinite(sim.simTime) ? sim.simTime : 0;
    if (state.lastMovementTime !== null && now >= state.lastMovementTime &&
        state.powered && state.hasFix) {
      const moved = gpsMovePosition(
        Number(state.latitude),
        Number(state.longitude),
        Math.max(0, Number(state.speedKmph) || 0),
        ((Number(state.courseDeg) || 0) % 360 + 360) % 360,
        now - state.lastMovementTime,
      );
      state.latitude = moved.latitude;
      state.longitude = moved.longitude;
    }
    state.lastMovementTime = now;

    const hasFixConditions = state.powered && Number(state.satellites) >= 4;
    if (!hasFixConditions) {
      state.fixCandidateSince = null;
      state.hasFix = false;
    } else if (state.fixCandidateSince === null || now < state.fixCandidateSince) {
      state.fixCandidateSince = now;
      state.hasFix = false;
    } else {
      state.hasFix = now - state.fixCandidateSince >= 3000;
    }

    if (!state.powered) {
      state.nmeaBuffer = '';
      state.lastNmeaTime = null;
      state.utcStartMs = null;
      return;
    }

    if (state.utcStartMs === null || state.lastNmeaTime !== null && now < state.lastNmeaTime) {
      state.utcStartMs = Date.now() - now;
    }

    if (state.lastNmeaTime === null || now - state.lastNmeaTime >= 1000) {
      state.lastNmeaTime = now;
      const fix = state.hasFix;
      const lat = Number(state.latitude);
      const lng = Number(state.longitude);
      const sats = Math.max(0, Math.min(99, Math.floor(Number(state.satellites) || 0)));
      const gpsTime = new Date(state.utcStartMs + now);
      const timeStr = `${String(gpsTime.getUTCHours()).padStart(2, '0')}${String(gpsTime.getUTCMinutes()).padStart(2, '0')}${String(gpsTime.getUTCSeconds()).padStart(2, '0')}.${String(Math.floor(gpsTime.getUTCMilliseconds() / 10)).padStart(2, '0')}`;
      const dateStr = `${String(gpsTime.getUTCDate()).padStart(2, '0')}${String(gpsTime.getUTCMonth() + 1).padStart(2, '0')}${String(gpsTime.getUTCFullYear() % 100).padStart(2, '0')}`;
      const latCoord = fix ? gpsNmeaCoordinate(lat, true) : '';
      const lngCoord = fix ? gpsNmeaCoordinate(lng, false) : '';
      const latHemisphere = fix ? (lat >= 0 ? 'N' : 'S') : '';
      const lngHemisphere = fix ? (lng >= 0 ? 'E' : 'W') : '';
      const altitude = fix ? (Number(state.altitude) || 0).toFixed(1) : '';
      const hdop = fix ? (Number(props.hdop) || 1).toFixed(1) : '';
      const speedKmph = Math.max(0, Number(state.speedKmph) || 0);
      const speedKnots = fix ? (speedKmph / 1.852).toFixed(2) : '';
      const course = fix ? (((Number(state.courseDeg) || 0) % 360 + 360) % 360).toFixed(1) : '';
      const gga = gpsNmeaChecksum(
        `GPGGA,${timeStr},${latCoord},${latHemisphere},${lngCoord},${lngHemisphere},${fix ? 1 : 0},${sats},${hdop},${altitude},M,0.0,M,,`,
      );
      const rmc = gpsNmeaChecksum(
        `GPRMC,${timeStr},${fix ? 'A' : 'V'},${latCoord},${latHemisphere},${lngCoord},${lngHemisphere},${speedKnots},${course},${dateStr},,,${fix ? 'A' : 'N'}`,
      );
      state.nmeaBuffer = `${gga}${rmc}`;
      if (typeof sim.sendSerialInput === 'function') sim.sendSerialInput(state.nmeaBuffer);
    }
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const lat = inst.runtimeState?.latitude ?? inst.props.latitude ?? 28.6139;
    const lng = inst.runtimeState?.longitude ?? inst.props.longitude ?? 77.2090;
    const alt = inst.runtimeState?.altitude ?? inst.props.altitude ?? 215;
    const sats = inst.runtimeState?.satellites ?? inst.props.satellites ?? 8;
    const isPowered = sim?.isRunning ? (inst.runtimeState?.powered ?? inst.props.powered ?? true) : false;
    const hasFix = isPowered && (inst.runtimeState?.hasFix ?? false);

    ctx.save();
    ctx.translate(x, y);

    // 1. Blue PCB Body (NEO-6M breakout board)
    ctx.fillStyle = '#1a3a6e';
    roundRect(ctx, 0, 0, 64, 68, 4);
    ctx.fill();
    ctx.strokeStyle = '#4a7ab5';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 2. GPS Antenna (ceramic patch — top portion) with subtle operational glow when fixed
    if (hasFix) {
      ctx.shadowColor = '#00ccff';
      ctx.shadowBlur = 6;
    }
    const antGrad = ctx.createLinearGradient(6, 3, 58, 25);
    antGrad.addColorStop(0, '#8a8a8a');
    antGrad.addColorStop(0.3, '#b0b0b0');
    antGrad.addColorStop(0.7, '#9a9a9a');
    antGrad.addColorStop(1, '#7a7a7a');
    ctx.fillStyle = antGrad;
    roundRect(ctx, 6, 3, 52, 22, 2);
    ctx.fill();
    ctx.shadowBlur = 0; // Reset shadow
    
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Antenna center feed point
    ctx.fillStyle = '#666';
    ctx.beginPath();
    ctx.arc(32, 14, 3, 0, Math.PI * 2);
    ctx.fill();

    // Antenna label
    ctx.fillStyle = '#333';
    ctx.font = 'bold 4px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GPS', 32, 15);

    // 3. NEO-6M Chip (black IC)
    const chipGrad = ctx.createLinearGradient(18, 28, 46, 42);
    chipGrad.addColorStop(0, '#2a2a2a');
    chipGrad.addColorStop(0.5, '#1a1a1a');
    chipGrad.addColorStop(1, '#111');
    ctx.fillStyle = chipGrad;
    roundRect(ctx, 18, 28, 28, 14, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#444';
    ctx.lineWidth = 0.3;
    ctx.stroke();

    // Chip label
    ctx.fillStyle = '#aaa';
    ctx.font = 'bold 3.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NEO-6M', 32, 36);

    // 4. Power LED
    ctx.fillStyle = isPowered ? '#00ff44' : '#223322';
    ctx.beginPath();
    ctx.arc(8, 30, 1.5, 0, Math.PI * 2);
    ctx.fill();
    if (isPowered) {
      ctx.shadowColor = '#00ff44';
      ctx.shadowBlur = 4;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // 5. Fix LED (blinks when satellite fix acquired)
    const blinkOn = hasFix && ((sim?.time ?? Date.now()) % 1000 < 500);
    ctx.fillStyle = blinkOn ? '#00ccff' : '#112233';
    ctx.beginPath();
    ctx.arc(56, 30, 1.5, 0, Math.PI * 2);
    ctx.fill();
    if (blinkOn) {
      ctx.shadowColor = '#00ccff';
      ctx.shadowBlur = 5;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // 6. Live Data Display Screen
    ctx.fillStyle = '#0a1628';
    roundRect(ctx, 4, 46, 56, 16, 2);
    ctx.fill();
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // Lat/Lng readout
    ctx.textAlign = 'left';
    ctx.font = 'bold 4px monospace';

    ctx.fillStyle = '#00e5ff';
    ctx.fillText('LAT', 6, 52);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lat.toFixed(4), 20, 52);

    ctx.fillStyle = '#00e5ff';
    ctx.fillText('LNG', 6, 58);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(lng.toFixed(4), 20, 58);

    // Satellites count
    ctx.fillStyle = '#ffab00';
    ctx.font = 'bold 4px monospace';
    ctx.fillText('SAT', 44, 52);
    ctx.fillStyle = hasFix ? '#00ff88' : '#ff4444';
    ctx.fillText(String(sats), 56, 52);

    // Altitude
    ctx.fillStyle = '#b388ff';
    ctx.fillText('ALT', 44, 58);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(alt + 'm', 56, 58);

    // 7. Silkscreen Pin Labels & Headers
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 4.5px sans-serif';
    ctx.textAlign = 'center';
    const pinLabels = ['VCC', 'GND', 'TX', 'RX'];
    const pinXs = [12, 26, 40, 54];

    pinXs.forEach((px, idx) => {
      ctx.fillText(pinLabels[idx], px, 68);

      // Gold Solder Pads
      ctx.fillStyle = '#d4af37';
      ctx.beginPath();
      ctx.arc(px, 72, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Hole
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(px, 72, 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Pin Leads extending to 80
      ctx.strokeStyle = '#d4d4d4';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 74);
      ctx.lineTo(px, 80);
      ctx.stroke();

      // Pin Header Metallic Highlight
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(px - 0.5, 74);
      ctx.lineTo(px - 0.5, 80);
      ctx.stroke();
    });

    // Selection Highlight
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, 68, 84);
    }

    ctx.restore();
  }
});

// defComp({
//   id: 'gps_neo6m',
//   name: 'GPS NEO-6M/8M',
//   category: 'Sensors',
//   icon: '🛰️',
//   desc: 'NEO-6M/8M GPS module with TinyGPS++ — provides latitude, longitude, altitude, satellites, speed, and time via UART',
//   width: 64,
//   height: 80,
//   defaultProps: { latitude: 28.6139, longitude: 77.2090, altitude: 215, satellites: 8 },
//   interactive: [
//     { field: 'latitude', label: 'Lat', min: -90, max: 90, step: 0.0001, unit: '°' },
//     { field: 'longitude', label: 'Lng', min: -180, max: 180, step: 0.0001, unit: '°' },
//     { field: 'altitude', label: 'Alt', min: -500, max: 9000, step: 1, unit: 'm' },
//     { field: 'satellites', label: 'Sats', min: 0, max: 20, step: 1, unit: '' },
//   ],
//   pins: [
//     { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 12, y: 80, side: 'bottom' },
//     { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 26, y: 80, side: 'bottom' },
//     { id: 'TX', label: 'TX', type: PIN_TYPE.DIGITAL, x: 40, y: 80, side: 'bottom' },
//     { id: 'RX', label: 'RX', type: PIN_TYPE.DIGITAL, x: 54, y: 80, side: 'bottom' },
//   ],
//   draw(ctx, inst, sim) {
//     const { x, y } = inst;
//     const lat = inst.runtimeState?.latitude ?? inst.props.latitude ?? 28.6139;
//     const lng = inst.runtimeState?.longitude ?? inst.props.longitude ?? 77.2090;
//     const alt = inst.runtimeState?.altitude ?? inst.props.altitude ?? 215;
//     const sats = inst.runtimeState?.satellites ?? inst.props.satellites ?? 8;
//     const isPowered = sim?.isRunning ? (inst.runtimeState?.powered ?? true) : false;
//     const hasFix = isPowered && sats > 0;

//     ctx.save();
//     ctx.translate(x, y);

//     // 1. Blue PCB Body (NEO-6M breakout board)
//     ctx.fillStyle = '#1a3a6e';
//     roundRect(ctx, 0, 0, 64, 68, 4);
//     ctx.fill();
//     ctx.strokeStyle = '#4a7ab5';
//     ctx.lineWidth = 1;
//     ctx.stroke();

//     // 2. GPS Antenna (ceramic patch — top portion)
//     const antGrad = ctx.createLinearGradient(6, 3, 58, 25);
//     antGrad.addColorStop(0, '#8a8a8a');
//     antGrad.addColorStop(0.3, '#b0b0b0');
//     antGrad.addColorStop(0.7, '#9a9a9a');
//     antGrad.addColorStop(1, '#7a7a7a');
//     ctx.fillStyle = antGrad;
//     roundRect(ctx, 6, 3, 52, 22, 2);
//     ctx.fill();
//     ctx.strokeStyle = '#555';
//     ctx.lineWidth = 0.5;
//     ctx.stroke();

//     // Antenna center dot
//     ctx.fillStyle = '#666';
//     ctx.beginPath();
//     ctx.arc(32, 14, 3, 0, Math.PI * 2);
//     ctx.fill();

//     // Antenna label
//     ctx.fillStyle = '#333';
//     ctx.font = 'bold 4px sans-serif';
//     ctx.textAlign = 'center';
//     ctx.fillText('GPS', 32, 15);

//     // 3. NEO-6M Chip (black IC)
//     const chipGrad = ctx.createLinearGradient(18, 28, 46, 42);
//     chipGrad.addColorStop(0, '#2a2a2a');
//     chipGrad.addColorStop(0.5, '#1a1a1a');
//     chipGrad.addColorStop(1, '#111');
//     ctx.fillStyle = chipGrad;
//     roundRect(ctx, 18, 28, 28, 14, 1.5);
//     ctx.fill();
//     ctx.strokeStyle = '#444';
//     ctx.lineWidth = 0.3;
//     ctx.stroke();

//     // Chip label
//     ctx.fillStyle = '#aaa';
//     ctx.font = 'bold 3.5px monospace';
//     ctx.textAlign = 'center';
//     ctx.fillText('NEO-6M', 32, 36);

//     // 4. Power LED
//     ctx.fillStyle = isPowered ? '#00ff44' : '#223322';
//     ctx.beginPath();
//     ctx.arc(8, 30, 1.5, 0, Math.PI * 2);
//     ctx.fill();
//     if (isPowered) {
//       ctx.shadowColor = '#00ff44';
//       ctx.shadowBlur = 4;
//       ctx.fill();
//       ctx.shadowBlur = 0;
//     }

//     // 5. Fix LED (blinks when satellite fix acquired)
//     const blinkOn = hasFix && (Date.now() % 1000 < 500);
//     ctx.fillStyle = blinkOn ? '#00ccff' : '#112233';
//     ctx.beginPath();
//     ctx.arc(56, 30, 1.5, 0, Math.PI * 2);
//     ctx.fill();
//     if (blinkOn) {
//       ctx.shadowColor = '#00ccff';
//       ctx.shadowBlur = 5;
//       ctx.fill();
//       ctx.shadowBlur = 0;
//     }

//     // 6. Live Data Display
//     ctx.fillStyle = '#0a1628';
//     roundRect(ctx, 4, 46, 56, 16, 2);
//     ctx.fill();
//     ctx.strokeStyle = '#1e3a5f';
//     ctx.lineWidth = 0.5;
//     ctx.stroke();

//     // Lat/Lng readout
//     ctx.textAlign = 'left';
//     ctx.font = 'bold 4px monospace';

//     ctx.fillStyle = '#00e5ff';
//     ctx.fillText('LAT', 6, 52);
//     ctx.fillStyle = '#ffffff';
//     ctx.fillText(lat.toFixed(4), 20, 52);

//     ctx.fillStyle = '#00e5ff';
//     ctx.fillText('LNG', 6, 58);
//     ctx.fillStyle = '#ffffff';
//     ctx.fillText(lng.toFixed(4), 20, 58);

//     // Satellites count
//     ctx.fillStyle = '#ffab00';
//     ctx.font = 'bold 4px monospace';
//     ctx.fillText('SAT', 44, 52);
//     ctx.fillStyle = hasFix ? '#00ff88' : '#ff4444';
//     ctx.fillText(String(sats), 56, 52);

//     // Altitude
//     ctx.fillStyle = '#b388ff';
//     ctx.fillText('ALT', 44, 58);
//     ctx.fillStyle = '#ffffff';
//     ctx.fillText(alt + 'm', 56, 58);

//     // 7. Silkscreen Pin Labels
//     ctx.fillStyle = '#ffffff';
//     ctx.font = 'bold 4.5px sans-serif';
//     ctx.textAlign = 'center';
//     const pinLabels = ['VCC', 'GND', 'TX', 'RX'];
//     const pinXs = [12, 26, 40, 54];

//     pinXs.forEach((px, idx) => {
//       ctx.fillText(pinLabels[idx], px, 68);

//       // Gold Solder Pads
//       ctx.fillStyle = '#d4af37';
//       ctx.beginPath();
//       ctx.arc(px, 72, 2.5, 0, Math.PI * 2);
//       ctx.fill();

//       // Hole
//       ctx.fillStyle = '#1a1a1a';
//       ctx.beginPath();
//       ctx.arc(px, 72, 1.2, 0, Math.PI * 2);
//       ctx.fill();

//       // Pin Leads extending to 80
//       ctx.strokeStyle = '#d4d4d4';
//       ctx.lineWidth = 1.5;
//       ctx.beginPath();
//       ctx.moveTo(px, 74);
//       ctx.lineTo(px, 80);
//       ctx.stroke();

//       // Pin Header Metallic Highlight
//       ctx.strokeStyle = '#ffffff';
//       ctx.lineWidth = 0.5;
//       ctx.beginPath();
//       ctx.moveTo(px - 0.5, 74);
//       ctx.lineTo(px - 0.5, 80);
//       ctx.stroke();
//     });

//     // Selection Highlight
//     if (inst.selected && typeof drawSelectionRect === 'function') {
//       drawSelectionRect(ctx, -2, -2, 68, 84);
//     }

//     ctx.restore();
//   }
// });

/* ═══════════════════════ MQ-2 Gas/Smoke Sensor Module ═══════════════════════ */

defComp({
  id: 'mq2_gas',
  name: 'MQ-2 Gas Sensor',
  category: 'Sensors',
  icon: '💨',
  desc: 'MQ-2 combustible gas & smoke sensor module - detects LPG, propane, hydrogen, methane, alcohol, CO, and smoke. Analog (A0) + Digital (D0) output with LM393 comparator',
  width: 68,
  height: 90,
  defaultProps: { gasLevel: 0, threshold: 500 },
  interactive: [
    { field: 'gasLevel', label: 'Gas', min: 0, max: 1023, step: 1, unit: '' },
    { field: 'threshold', label: 'Thresh', min: 0, max: 1023, step: 1, unit: '' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 90, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 24, y: 90, side: 'bottom' },
    { id: 'D0', label: 'D0', type: PIN_TYPE.DIGITAL, x: 44, y: 90, side: 'bottom' },
    { id: 'A0', label: 'A0', type: PIN_TYPE.ANALOG, x: 58, y: 90, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const gasLevel = (inst.runtimeState && inst.runtimeState.gasLevel !== undefined)
      ? inst.runtimeState.gasLevel
      : (inst.props.gasLevel ?? 0);
    const threshold = inst.props.threshold ?? 500;
    const isAboveThreshold = gasLevel > threshold;
    const isRunning = !!(sim && sim.isRunning);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. Dark Blue PCB Body
    const pcbGrad = ctx.createLinearGradient(0, 0, 68, 74);
    pcbGrad.addColorStop(0, '#0c1a3a');
    pcbGrad.addColorStop(0.5, '#122850');
    pcbGrad.addColorStop(1, '#0a1530');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 68, 74, 4);
    ctx.fill();
    ctx.strokeStyle = '#1e3d6e';
    ctx.lineWidth = 1;
    ctx.stroke();

    // PCB inner border
    ctx.strokeStyle = 'rgba(100, 180, 255, 0.1)';
    ctx.lineWidth = 0.5;
    drawRR(2, 2, 64, 70, 3);
    ctx.stroke();

    // Corner mounting holes
    [[5, 5], [63, 5]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#060e1c';
      ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });

    // 2. MQ-2 Gas Sensing Element (Metal Can with Mesh)
    const sensorCX = 34, sensorCY = 22;

    // Sensor can outer shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.arc(sensorCX + 1, sensorCY + 1, 16, 0, Math.PI * 2); ctx.fill();

    // Metallic can body
    const canGrad = ctx.createRadialGradient(sensorCX - 4, sensorCY - 4, 2, sensorCX, sensorCY, 16);
    canGrad.addColorStop(0, '#e0e0e0');
    canGrad.addColorStop(0.3, '#c0c0c0');
    canGrad.addColorStop(0.7, '#999999');
    canGrad.addColorStop(1, '#666666');
    ctx.fillStyle = canGrad;
    ctx.beginPath(); ctx.arc(sensorCX, sensorCY, 14, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mesh grille pattern (cross-hatch)
    ctx.save();
    ctx.beginPath(); ctx.arc(sensorCX, sensorCY, 11, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(180, 190, 200, 0.4)';
    ctx.lineWidth = 0.5;
    for (let i = -14; i <= 14; i += 3) {
      ctx.beginPath(); ctx.moveTo(sensorCX + i - 14, sensorCY - 14); ctx.lineTo(sensorCX + i + 14, sensorCY + 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sensorCX + i + 14, sensorCY - 14); ctx.lineTo(sensorCX + i - 14, sensorCY + 14); ctx.stroke();
    }

    // Central SnO2 sensing core
    const coreGrad = ctx.createRadialGradient(sensorCX - 1, sensorCY - 1, 0, sensorCX, sensorCY, 5);
    coreGrad.addColorStop(0, isAboveThreshold ? '#ff8a65' : '#8d6e63');
    coreGrad.addColorStop(1, isAboveThreshold ? '#bf360c' : '#4e342e');
    ctx.fillStyle = coreGrad;
    ctx.beginPath(); ctx.arc(sensorCX, sensorCY, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.restore();

    // Gas detection glow when above threshold
    if (isAboveThreshold && isRunning) {
      ctx.save();
      ctx.shadowColor = '#ff5722';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = 'rgba(255, 87, 34, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sensorCX, sensorCY, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }

    // Sensor label
    ctx.fillStyle = '#888';
    ctx.font = 'bold 3.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MQ-2', sensorCX, sensorCY + 1);

    // 3. LM393 Comparator IC
    ctx.fillStyle = '#1a1a1a';
    drawRR(6, 38, 16, 8, 1);
    ctx.fill();
    ctx.fillStyle = '#555';
    ctx.font = '2.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LM393', 14, 43);

    // IC pins
    ctx.fillStyle = '#b0b0b0';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(7 + i * 3, 36, 1.5, 1.5);
      ctx.fillRect(7 + i * 3, 46, 1.5, 1.5);
    }

    // 4. Power LED (green)
    ctx.fillStyle = isRunning ? '#00ff44' : '#223322';
    ctx.beginPath(); ctx.arc(52, 38, 2, 0, Math.PI * 2); ctx.fill();
    if (isRunning) {
      ctx.save();
      ctx.shadowColor = '#00ff44'; ctx.shadowBlur = 4;
      ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '2px sans-serif';
    ctx.fillText('PWR', 52, 44);

    // 5. D0 Status LED (red when gas exceeds threshold)
    ctx.fillStyle = isAboveThreshold ? '#ff3333' : '#441111';
    ctx.beginPath(); ctx.arc(52, 50, 2, 0, Math.PI * 2); ctx.fill();
    if (isAboveThreshold) {
      ctx.save();
      ctx.shadowColor = '#ff3333'; ctx.shadowBlur = 5;
      ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '2px sans-serif';
    ctx.fillText('D0', 52, 56);

    // 6. SMD passive components
    ctx.fillStyle = '#222';
    [[6, 48], [28, 38], [28, 44]].forEach(([rx, ry]) => {
      ctx.fillRect(rx, ry, 4, 2);
      ctx.fillStyle = '#aaa';
      ctx.fillRect(rx, ry, 0.6, 2);
      ctx.fillRect(rx + 3.4, ry, 0.6, 2);
      ctx.fillStyle = '#222';
    });

    // 7. Silkscreen labels
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 4px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MQ-2 GAS SENSOR', 34, 44);

    // Gas type labels
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '2.5px monospace';
    ctx.fillText('LPG CO CH4 SMOKE', 34, 50);

    // 8. Gas Level HUD Panel
    ctx.fillStyle = '#050e1a';
    drawRR(4, 56, 60, 12, 2);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0, 200, 255, 0.3)' : 'rgba(40, 60, 90, 0.5)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Gas level bar
    const barX = 8, barY = 60, barW = 48, barH = 4;
    ctx.fillStyle = '#1a2a3a';
    drawRR(barX, barY, barW, barH, barH / 2);
    ctx.fill();

    const pct = Math.min(1, gasLevel / 1023);
    if (pct > 0.01) {
      const barColor = pct > 0.6 ? '#ff5722' : pct > 0.3 ? '#ff9800' : '#4caf50';
      const grad = ctx.createLinearGradient(barX, 0, barX + pct * barW, 0);
      grad.addColorStop(0, barColor + '88');
      grad.addColorStop(1, barColor);
      ctx.fillStyle = grad;
      drawRR(barX, barY, Math.max(barH, pct * barW), barH, barH / 2);
      ctx.fill();
    }

    // Thumb dot
    const thumbX = barX + pct * barW;
    ctx.fillStyle = '#e0e0e0';
    ctx.beginPath(); ctx.arc(thumbX, barY + barH / 2, 2.5, 0, Math.PI * 2); ctx.fill();

    // Value readout
    ctx.fillStyle = isRunning ? '#00e5ff' : '#546e7a';
    ctx.font = 'bold 5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(gasLevel, 8, 68);

    ctx.fillStyle = isRunning ? 'rgba(0,229,255,0.6)' : '#455a64';
    ctx.font = '3px "JetBrains Mono", monospace';
    ctx.fillText('ppm', 32, 68);

    // Threshold indicator
    ctx.fillStyle = isAboveThreshold ? '#ff5722' : '#607d8b';
    ctx.font = '3px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(isAboveThreshold ? 'ALERT!' : 'SAFE', 60, 68);

    // 9. Pin Header Labels & Leads
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3.5px monospace';
    ctx.textAlign = 'center';
    const pinLabels = ['VCC', 'GND', 'D0', 'A0'];
    const pinXs = [10, 24, 44, 58];

    // Black pin header base
    ctx.fillStyle = '#111';
    drawRR(4, 74, 60, 4, 1);
    ctx.fill();

    pinXs.forEach((px, i) => {
      ctx.fillText(pinLabels[i], px, 73);

      // Gold pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 74.5, 3, 2.5);

      // Metallic pin lead
      const pinGrad = ctx.createLinearGradient(px - 0.8, 77, px + 0.8, 77);
      pinGrad.addColorStop(0, '#aaa');
      pinGrad.addColorStop(0.5, '#fff');
      pinGrad.addColorStop(1, '#666');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 0.8, 77, 1.6, 13);
    });

    // Selection highlight
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -4, -4, 76, 98);
    }

    ctx.restore();
  }
});

/* ═══════════════════════ HX711 Load Cell Amplifier ═══════════════════════ */

class HX711Component extends Component {
  getPins() {
    return [
      { id: 'E+', label: 'E+', type: PIN_TYPE.POWER, x: 8, y: 44, side: 'left' },
      { id: 'E-', label: 'E-', type: PIN_TYPE.GND, x: 8, y: 54, side: 'left' },
      { id: 'A+', label: 'A+', type: PIN_TYPE.ANALOG, x: 8, y: 64, side: 'left' },
      { id: 'A-', label: 'A-', type: PIN_TYPE.ANALOG, x: 8, y: 74, side: 'left' },
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 98, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 24, y: 98, side: 'bottom' },
      { id: 'DT', label: 'DT', type: PIN_TYPE.DIGITAL, x: 44, y: 98, side: 'bottom' },
      { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 58, y: 98, side: 'bottom' },
    ];
  }

  update(canvas) {
    const sim = window.ArduinoSim;
    if (!sim || !sim.pinStates) return;
    const rs = this.runtimeState;
    if (!rs._initialized) {
      rs._initialized = true;
      rs._sckPrev = 0;
      rs._bitCount = 0;
      rs._rawValue = 0;
      rs._dtReady = false;
      rs._readingDone = true;
      rs._lastReadTime = 0;
    }
    rs._netWeight = rs._netWeight ?? 0;
  }

}

registerComponent('hx711', HX711Component);

defComp({
  id: 'hx711',
  name: 'HX711 Load Cell Amplifier',
  category: 'Sensors',
  icon: '⚖️',
  desc: 'HX711 24-bit ADC amplifier for load cells — bit-bang serial protocol (DT/SCK). Connect load cell to E+/E-/A+/A- inputs. Compatible with standard Arduino HX711 libraries',
  width: 72,
  height: 98,
  defaultProps: {},
  interactive: [],
  pins: [
    { id: 'E+', label: 'E+', type: PIN_TYPE.POWER, x: 8, y: 44, side: 'left' },
    { id: 'E-', label: 'E-', type: PIN_TYPE.GND, x: 8, y: 54, side: 'left' },
    { id: 'A+', label: 'A+', type: PIN_TYPE.ANALOG, x: 8, y: 64, side: 'left' },
    { id: 'A-', label: 'A-', type: PIN_TYPE.ANALOG, x: 8, y: 74, side: 'left' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 98, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 24, y: 98, side: 'bottom' },
    { id: 'DT', label: 'DT', type: PIN_TYPE.DIGITAL, x: 44, y: 98, side: 'bottom' },
    { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 58, y: 98, side: 'bottom' },
  ],
  step(inst, sim) {
    const canvas = window.CircuitCanvas;
    if (!canvas) return;

    const rs = inst.runtimeState;
    if (!rs._initialized) {
      rs._initialized = true;
      rs._sckPrev = 0;
      rs._bitCount = 0;
      rs._rawValue = 0;
      rs._dtReady = false;
      rs._readingDone = true;
      rs._lastReadTime = 0;
      rs._netWeight = 0;
      rs._weight = 0;
    }

    var weight = 0;
    var canvas2 = window.CircuitCanvas;
    if (canvas2) {
      var comps = canvas2.components || [];
      for (var i = 0; i < comps.length; i++) {
        if (comps[i].type === 'load_cell') {
          weight = Number(comps[i].runtimeState?.weight ?? comps[i].props?.weight ?? 0);
          break;
        }
      }
    }
    rs._weight = weight;
    var scale = rs._scale || 1;
    rs._netWeight = Math.max(0, weight * scale);

    if (!sim || !sim.isRunning) return;

    var sckPin = canvas._getConnectedPinNum(inst.id, 'SCK');
    var dtPin = canvas._getConnectedPinNum(inst.id, 'DT');
    if (sckPin === null || dtPin === null) return;

    var sckKey = 'pin_' + sckPin;
    var dtKey = 'pin_' + dtPin;

    var sckNow = !!sim.pinStates[sckKey];
    var sckPrev = rs._sckPrev;

    var rawValue = Math.round(rs._netWeight) & 0xFFFFFF;

    if (rs._readingDone) {
      var now = sim.simTime || 0;
      if (now - rs._lastReadTime > 0.1) {
        rs._readingDone = false;
        rs._bitCount = 0;
        rs._rawValue = rawValue;
        rs._dtReady = true;
        sim.pinStates[dtKey] = 0;
        sim._emitPinChange(dtKey, 0);
      }
    }

    if (!rs._readingDone && !sckPrev && sckNow) {
      var bitIndex = rs._bitCount;
      if (bitIndex < 24) {
        var bit = (rs._rawValue >> (23 - bitIndex)) & 1;
        sim.pinStates[dtKey] = bit;
        sim._emitPinChange(dtKey, bit);
        rs._bitCount++;
      } else if (bitIndex === 24) {
        rs._readingDone = true;
        rs._dtReady = false;
        rs._lastReadTime = sim.simTime || 0;
        sim.pinStates[dtKey] = 1;
        sim._emitPinChange(dtKey, 1);
        rs._bitCount = 0;
      }
    }

    rs._sckPrev = sckNow;
  },
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const weight = inst.runtimeState?._weight ?? 0;
    const isRunning = !!(sim && sim.isRunning);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. Dark Green PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, 72, 80);
    pcbGrad.addColorStop(0, '#0a3d0a');
    pcbGrad.addColorStop(0.5, '#0d5a0d');
    pcbGrad.addColorStop(1, '#082e08');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 72, 80, 4);
    ctx.fill();
    ctx.strokeStyle = '#1a6b1a';
    ctx.lineWidth = 1;
    ctx.stroke();

    // PCB inner border
    ctx.strokeStyle = 'rgba(100, 200, 100, 0.12)';
    ctx.lineWidth = 0.5;
    drawRR(2, 2, 68, 76, 3);
    ctx.stroke();

    // Corner mounting holes
    [[5, 5], [67, 5]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#041a04';
      ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    });

    // 2. HX711 Chip (SOP-16)
    const chipX = 22, chipY = 12, chipW = 36, chipH = 22;
    ctx.fillStyle = '#1a1a1a';
    drawRR(chipX, chipY, chipW, chipH, 2);
    ctx.fill();
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Chip orientation dot
    ctx.fillStyle = '#555';
    ctx.beginPath(); ctx.arc(chipX + 4, chipY + 4, 1.5, 0, Math.PI * 2); ctx.fill();

    // Chip label
    ctx.fillStyle = '#e0e0e0';
    ctx.font = 'bold 5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HX711', chipX + chipW / 2, chipY + chipH / 2 + 2);

    // Chip pin pads (left and right)
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = '#c0a040';
      ctx.fillRect(chipX - 3, chipY + 3 + i * 2.5, 3, 1.5);
      ctx.fillRect(chipX + chipW, chipY + 3 + i * 2.5, 3, 1.5);
    }

    // 3. Screw terminal block (load cell connector) — right side
    const termX = 52, termY = 14;
    ctx.fillStyle = '#1565c0';
    drawRR(termX, termY, 16, 18, 2);
    ctx.fill();
    ctx.strokeStyle = '#0d47a1';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ['E+', 'E-', 'A-', 'A+'].forEach((label, i) => {
      const sy = termY + 3 + i * 4;
      ctx.fillStyle = '#888';
      ctx.beginPath(); ctx.arc(termX + 8, sy + 1, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '3px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(label, termX + 5, sy + 2.5);
    });

    // 4. Passive components
    [[12, 38], [18, 38]].forEach(([cx, cy]) => {
      ctx.fillStyle = '#5d4037';
      ctx.fillRect(cx, cy, 4, 2.5);
      ctx.strokeStyle = '#8d6e63';
      ctx.lineWidth = 0.3;
      ctx.strokeRect(cx, cy, 4, 2.5);
    });

    [[28, 38], [34, 38]].forEach(([rx, ry]) => {
      ctx.fillStyle = '#222';
      ctx.fillRect(rx, ry, 5, 2);
      ctx.fillStyle = '#888';
      ctx.font = '2px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('1002', rx + 2.5, ry + 1.5);
    });

    // 5. LED indicator
    const ledX = 12, ledY = 50;
    ctx.fillStyle = isRunning ? '#4caf50' : '#1b5e20';
    ctx.beginPath(); ctx.arc(ledX, ledY, 2.5, 0, Math.PI * 2); ctx.fill();
    if (isRunning) {
      ctx.fillStyle = 'rgba(76, 175, 80, 0.3)';
      ctx.beginPath(); ctx.arc(ledX, ledY, 5, 0, Math.PI * 2); ctx.fill();
    }

    // 6. Weight readout display
    ctx.fillStyle = '#000';
    drawRR(6, 56, 60, 14, 2);
    ctx.fill();
    ctx.strokeStyle = '#1a6b1a';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    ctx.fillStyle = isRunning ? '#00e676' : '#2e7d32';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(weight.toFixed(1), 62, 66);

    ctx.fillStyle = isRunning ? 'rgba(0,230,118,0.6)' : '#1b5e20';
    ctx.font = '4px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('kg', 64, 66);

    // 7. Load cell input pin labels (left side)
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3.5px monospace';
    ctx.textAlign = 'right';
    const lcLabels = ['E+', 'E-', 'A+', 'A-'];
    const lcYs = [44, 54, 64, 74];
    lcLabels.forEach((label, i) => {
      ctx.fillText(label, 14, lcYs[i] + 1);
      // Gold pad
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(3, lcYs[i] - 1.5, 3, 3);
      // Trace line to pad
      ctx.strokeStyle = '#1a6b1a';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(6, lcYs[i]);
      ctx.lineTo(18, lcYs[i]);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
    });

    // 8. Arduino pin header labels & leads (bottom)
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 3.5px monospace';
    ctx.textAlign = 'center';
    const pinLabels = ['VCC', 'GND', 'DT', 'SCK'];
    const pinXs = [10, 24, 44, 58];

    ctx.fillStyle = '#111';
    drawRR(4, 82, 60, 4, 1);
    ctx.fill();

    pinXs.forEach((px, i) => {
      ctx.fillText(pinLabels[i], px, 81);

      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 82.5, 3, 2.5);

      const pinGrad = ctx.createLinearGradient(px - 0.8, 85, px + 0.8, 85);
      pinGrad.addColorStop(0, '#aaa');
      pinGrad.addColorStop(0.5, '#fff');
      pinGrad.addColorStop(1, '#666');
      ctx.fillStyle = pinGrad;
      ctx.fillRect(px - 0.8, 85, 1.6, 13);
    });

    // 9. Silkscreen text
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '3px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('HX711 24-Bit ADC', 20, 40);
    ctx.fillText('Load Cell Amp', 20, 44);

    // Selection highlight
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -4, -4, 80, 106);
    }

    ctx.restore();
  }
});


/* ──────────────────────── YF-S201 Water Flow Sensor ──────────────────────── */
defComp({
  id: 'water_flow_sensor',
  name: 'YF-S201 Water Flow',
  category: 'Sensors',
  icon: '💧',
  desc: 'YF-S201 Hall-effect water flow sensor. Outputs ~450 pulses per litre proportional to flow rate. Operating range 1-30 L/min, 5-12 V.',
  width: 70,
  height: 100,
  defaultProps: { flowRate: 5 },
  interactive: [
    { field: 'flowRate', label: 'Flow Rate', min: 0, max: 30, step: 0.1, unit: ' L/min' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 20, y: 100, side: 'bottom' },
    { id: 'SIG', label: 'SIG', type: PIN_TYPE.DIGITAL, x: 35, y: 100, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 50, y: 100, side: 'bottom' },
  ],

  /* The renderer only ever calls `def.step(inst, sim)` (canvas.js
     `_drawComponents`) — there is no `def.update` hook, so the generator has
     to live here or it never runs at all. */
  step(inst, sim) {
    if (!sim || !sim.isRunning) return;
    if (!inst.runtimeState) inst.runtimeState = {};
    const state = inst.runtimeState;
    const now = Number(sim.simTime) || 0;

    // First call: latch the clock so the next one has a valid delta, and start
    // at the beginning of the low half-cycle (phase 0.5 → level 0).
    if (state._lastMs === undefined) {
      state._lastMs = now;
      state._phase = 0.5;
      state.pulses = 0;
      state.pulseHigh = false;
      this._writeSig(inst, sim, 0);
      return;
    }
    const dt = now - state._lastMs;
    state._lastMs = now;
    if (!(dt > 0)) return;

    // YF-S201: ~450 pulses per litre → F(Hz) = Q(L/min) × 7.5
    //   → cycles per ms = flowRate * 450 / 60000
    const flowRate = Number(inst.props.flowRate ?? 5);
    const cyclesPerMs = flowRate > 0 ? (flowRate * 450) / 60000 : 0;
    if (cyclesPerMs <= 0) {
      state.pulseHigh = false;
      this._writeSig(inst, sim, 0);
      return;
    }

    /* The pulse train is quantised to half-cycles: even half index = HIGH.
       Walk every half-cycle boundary crossed since the previous frame instead
       of just sampling the level — delay() jumps simTime forward in one go, so
       a plain sample would skip most of the pulses. */
    const from = Math.floor(state._phase * 2);
    let total = state._phase + dt * cyclesPerMs;
    const to = Math.floor(total * 2);
    for (let h = from + 1; h <= to; h++) {
      const level = h % 2 === 0 ? 1 : 0;
      if (this._writeSig(inst, sim, level) && level === 1) {
        state.pulses = (state.pulses || 0) + 1;
      }
    }
    // Keep the accumulator small; dropping a whole number of cycles preserves
    // half-cycle parity, so the walk above stays continuous across frames.
    if (total > 1e6) total -= Math.floor(total);
    state._phase = total;
    state.pulseHigh = (total - Math.floor(total)) < 0.5;
    this._writeSig(inst, sim, state.pulseHigh ? 1 : 0);
  },

  /** Drive the wired SIG pin; returns true when a low→high edge was emitted. */
  _writeSig(inst, sim, level) {
    const canvas = window.CircuitCanvas;
    if (!canvas || !canvas._getConnectedPinNum) return false;
    const pin = canvas._getConnectedPinNum(inst.id, 'SIG');
    if (pin === null) return false;
    const key = `pin_${pin}`;
    const prev = sim.pinStates[key];
    if (prev === level) return false;
    sim.pinStates[key] = level;
    sim._emitPinChange(key, level);
    return level === 1 && prev !== 1;
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const flowRate = Number(inst.props.flowRate ?? 5);
    const isPowered = sim && sim.isRunning;
    const pulseHigh = isPowered && (inst.runtimeState?.pulseHigh ?? false);

    ctx.save();
    ctx.translate(x, y);

    // 1. Lead wires
    const pinXs = [20, 35, 50];
    const wireColors = ['#e53935', '#1e88e5', '#212121'];
    pinXs.forEach((px, i) => {
      ctx.strokeStyle = wireColors[i];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 80);
      ctx.lineTo(px, 100);
      ctx.stroke();
    });

    // 2. Hose barb body (cylindrical shape)
    const bodyGrad = ctx.createLinearGradient(10, 0, 60, 0);
    bodyGrad.addColorStop(0, '#b0bec5');
    bodyGrad.addColorStop(0.3, '#eceff1');
    bodyGrad.addColorStop(0.5, '#cfd8dc');
    bodyGrad.addColorStop(0.7, '#eceff1');
    bodyGrad.addColorStop(1, '#90a4ae');
    ctx.fillStyle = bodyGrad;
    roundRect(ctx, 10, 30, 50, 48, 4);
    ctx.fill();
    ctx.strokeStyle = '#78909c';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 3. Inlet / outlet hose barbs
    [[10, 44, 'left'], [60, 44, 'right']].forEach(([bx, by, side]) => {
      const barbGrad = ctx.createLinearGradient(bx - 8, by - 6, bx - 8, by + 6);
      barbGrad.addColorStop(0, '#b0bec5');
      barbGrad.addColorStop(0.5, '#eceff1');
      barbGrad.addColorStop(1, '#90a4ae');
      ctx.fillStyle = barbGrad;
      roundRect(ctx, bx - 8, by - 6, 10, 12, 2);
      ctx.fill();
      ctx.strokeStyle = '#78909c';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      // Barb ridges
      for (let r = 0; r < 3; r++) {
        const ry = by - 4 + r * 4;
        ctx.strokeStyle = '#90a4ae';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(bx - 7, ry);
        ctx.lineTo(bx + 0, ry);
        ctx.stroke();
      }
    });

    // 4. Water flow visualization
    if (isPowered && flowRate > 0) {
      const flowAlpha = Math.min(1, flowRate / 20);
      const waterGrad = ctx.createLinearGradient(12, 44, 58, 44);
      waterGrad.addColorStop(0, `rgba(33,150,243,${flowAlpha * 0.3})`);
      waterGrad.addColorStop(0.5, `rgba(33,150,243,${flowAlpha * 0.6})`);
      waterGrad.addColorStop(1, `rgba(33,150,243,${flowAlpha * 0.3})`);
      ctx.fillStyle = waterGrad;
      roundRect(ctx, 12, 38, 46, 12, 2);
      ctx.fill();

      // Animated bubbles
      const now = sim.time || Date.now();
      for (let i = 0; i < 4; i++) {
        const bx = 16 + ((now * 0.03 * flowRate + i * 11) % 40);
        const by = 41 + Math.sin(now * 0.01 + i) * 2;
        ctx.fillStyle = `rgba(255,255,255,${flowAlpha * 0.5})`;
        ctx.beginPath();
        ctx.arc(bx, by, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. Hall sensor chip
    ctx.fillStyle = '#263238';
    roundRect(ctx, 22, 55, 26, 14, 2);
    ctx.fill();
    ctx.strokeStyle = '#455a64';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    // 6. Pulse indicator LED
    ctx.fillStyle = pulseHigh ? '#00e676' : '#1b5e20';
    ctx.beginPath();
    ctx.arc(50, 62, 3, 0, Math.PI * 2);
    ctx.fill();
    if (pulseHigh) {
      ctx.fillStyle = 'rgba(0,230,118,0.25)';
      ctx.beginPath();
      ctx.arc(50, 62, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Label silkscreen
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = 'bold 4.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('YF-S201', 35, 64);

    // 8. Flow rate readout
    ctx.fillStyle = pulseHigh ? '#00e5ff' : '#546e7a';
    ctx.font = 'bold 5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${flowRate.toFixed(1)} L/min`, 35, 26);

    // Pulse frequency
    const freq = (flowRate * 450 / 60).toFixed(0);
    ctx.fillStyle = '#ffc107';
    ctx.font = '4px monospace';
    ctx.fillText(`${freq} Hz`, 35, 19);

    if (inst.selected) drawSelectionRect(ctx, 0, 0, 70, 100);
    ctx.restore();
  }
});

registerComponent('water_flow_sensor', class extends Component {});


/* ──────────────────────── Load Cell (Strain Gauge) ──────────────────────── */
defComp({
  id: 'load_cell',
  name: 'Load Cell Sensor',
  category: 'Sensors',
  icon: '⚖️',
  desc: 'Strain-gauge load cell (bar type) for weight measurement. Connects to HX711 amplifier. Outputs differential mV signal proportional to applied force.',
  width: 100,
  height: 50,
  defaultProps: { weight: 0, capacity: 5, r0: 1000, sensitivity: 2 },
  interactive: [
    { field: 'weight', label: 'Weight', min: 0, max: 50, step: 0.1, unit: ' kg' },
  ],
  pins: [
    { id: 'E+', label: 'E+', type: PIN_TYPE.POWER, x: 15, y: 50, side: 'bottom' },
    { id: 'E-', label: 'E-', type: PIN_TYPE.GND, x: 35, y: 50, side: 'bottom' },
    { id: 'A+', label: 'A+', type: PIN_TYPE.ANALOG, x: 65, y: 50, side: 'bottom' },
    { id: 'A-', label: 'A-', type: PIN_TYPE.ANALOG, x: 85, y: 50, side: 'bottom' },
  ],

  step(inst) {},

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const weight = Number(inst.runtimeState?.weight ?? inst.props?.weight ?? 0);
    const capacity = Number(inst.props.capacity ?? 5);
    const signalMV = inst.runtimeState?.signalMV ?? 0;
    const isPowered = sim && sim.isRunning;
    const fillRatio = capacity > 0 ? Math.min(weight / capacity, 1) : 0;

    ctx.save();
    ctx.translate(x, y);

    // 1. Metal mounting tabs
    ctx.fillStyle = '#b0bec5';
    roundRect(ctx, 0, 18, 100, 14, 2);
    ctx.fill();
    ctx.strokeStyle = '#78909c';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 2. Aluminum beam body
    const beamGrad = ctx.createLinearGradient(0, 0, 0, 50);
    beamGrad.addColorStop(0, '#cfd8dc');
    beamGrad.addColorStop(0.3, '#eceff1');
    beamGrad.addColorStop(0.6, '#b0bec5');
    beamGrad.addColorStop(1, '#90a4ae');
    ctx.fillStyle = beamGrad;
    roundRect(ctx, 12, 5, 76, 40, 3);
    ctx.fill();
    ctx.strokeStyle = '#78909c';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 3. Central strain gauge area
    ctx.fillStyle = '#e8eaf6';
    roundRect(ctx, 32, 12, 36, 26, 2);
    ctx.fill();
    ctx.strokeStyle = '#9fa8da';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // Strain gauge grid pattern
    ctx.strokeStyle = '#5c6bc0';
    ctx.lineWidth = 0.4;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(35 + i * 5.5, 14);
      ctx.lineTo(35 + i * 5.5, 36);
      ctx.stroke();
    }
    for (let j = 0; j < 5; j++) {
      ctx.beginPath();
      ctx.moveTo(34, 16 + j * 5);
      ctx.lineTo(66, 16 + j * 5);
      ctx.stroke();
    }

    // 4. Load indicator (red fill proportional to weight)
    if (weight > 0) {
      ctx.fillStyle = `rgba(244,67,54,${fillRatio * 0.6})`;
      roundRect(ctx, 33, 13, 34 * fillRatio, 24, 1);
      ctx.fill();
    }

    // 5. Wire leads (4-wire)
    const wirePositions = [
      { px: 15, color: '#e53935' },   // E+ red
      { px: 35, color: '#000000' },   // E- black
      { px: 65, color: '#1565c0' },   // A+ blue
      { px: 85, color: '#ffffff' },   // A- white
    ];
    wirePositions.forEach(({ px, color }) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 45);
      ctx.lineTo(px, 50);
      ctx.stroke();
    });

    // 6. Silkscreen text
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.font = 'bold 4px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LOAD CELL', 50, 30);
    ctx.font = '3.5px monospace';
    ctx.fillText(`${capacity}kg`, 50, 36);

    // 7. Live readout
    ctx.fillStyle = isPowered ? '#00e5ff' : '#546e7a';
    ctx.font = 'bold 5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${weight.toFixed(1)} kg`, 50, 3);

    ctx.fillStyle = '#ffc107';
    ctx.font = '4px monospace';
    ctx.fillText(`${signalMV.toFixed(2)} mV`, 50, 48);

    if (inst.selected) drawSelectionRect(ctx, 0, 0, 100, 50);
    ctx.restore();
  }
});

registerComponent('load_cell', class extends Component {});

/* ═══════════════════════ BH1750 Light Intensity Sensor (I2C @ 0x23) ═══════════════════════ */

defComp({
  id: 'bh1750',
  name: 'BH1750 Light Sensor',
  category: 'Sensors',
  icon: '☀️',
  desc: 'BH1750 ambient light intensity sensor module (I2C @ 0x23). Digital output in lux, range 1-65535 lx.',
  width: 54,
  height: 72,
  defaultProps: { lux: 400 },
  interactive: [
    { field: 'lux', label: 'Lux', min: 0, max: 65535, step: 10, unit: ' lx' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 72, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 72, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 34, y: 72, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 46, y: 72, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const lux = (inst.runtimeState && inst.runtimeState.lux !== undefined) ? inst.runtimeState.lux : (inst.props.lux ?? 400);
    const isRunning = !!(sim && sim.isRunning);
    const pct = Math.min(1, lux / 65535);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. Dark blue PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, 54, 56);
    pcbGrad.addColorStop(0, '#0c1a3a');
    pcbGrad.addColorStop(0.5, '#122850');
    pcbGrad.addColorStop(1, '#0a1530');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 54, 56, 3);
    ctx.fill();
    ctx.strokeStyle = '#1e3d6e';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Corner holes
    [[4, 4], [50, 4]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#060e1c';
      ctx.beginPath(); ctx.arc(hx, hy, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059'; ctx.lineWidth = 0.6; ctx.stroke();
    });

    // 2. BH1750 IC chip (SOP-5)
    ctx.fillStyle = '#1a1a1a';
    drawRR(16, 6, 22, 12, 1);
    ctx.fill();
    ctx.fillStyle = '#aaa';
    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BH1750', 27, 14);

    // 3. Photodiode sensor window (golden circle)
    const sensorGrad = ctx.createRadialGradient(27, 30, 1, 27, 30, 10);
    sensorGrad.addColorStop(0, isRunning ? `rgba(255,235,120,${0.3 + pct * 0.7})` : '#555');
    sensorGrad.addColorStop(1, '#222');
    ctx.fillStyle = sensorGrad;
    ctx.beginPath(); ctx.arc(27, 30, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 0.8; ctx.stroke();

    // Light rays when running
    if (pct > 0.05 && isRunning) {
      ctx.strokeStyle = `rgba(255,240,150,${Math.min(0.9, pct)})`;
      ctx.lineWidth = 0.8;
      [[-6, -6], [0, -8], [6, -6]].forEach(([dx, dy]) => {
        ctx.beginPath(); ctx.moveTo(27 + dx, 30 + dy); ctx.lineTo(27 + dx * 0.4, 30 + dy * 0.4); ctx.stroke();
      });
    }

    // 4. I2C pull-up resistors
    ctx.fillStyle = '#222';
    [[8, 22], [8, 28]].forEach(([rx, ry]) => {
      ctx.fillRect(rx, ry, 4, 2);
      ctx.fillStyle = '#aaa'; ctx.fillRect(rx, ry, 0.7, 2); ctx.fillRect(rx + 3.3, ry, 0.7, 2); ctx.fillStyle = '#222';
    });

    // 5. Lux readout
    ctx.fillStyle = '#050e1a';
    drawRR(4, 40, 46, 10, 2);
    ctx.fill();
    ctx.fillStyle = isRunning ? '#00e5ff' : '#546e7a';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${lux} lx`, 27, 48);

    // 6. Pin labels
    ctx.fillStyle = '#fff'; ctx.font = 'bold 3px monospace'; ctx.textAlign = 'center';
    ['VCC', 'GND', 'SCL', 'SDA'].forEach((lbl, i) => ctx.fillText(lbl, 10 + i * 12, 58));

    // Pin leads
    ctx.fillStyle = '#111'; drawRR(4, 58, 46, 3, 1); ctx.fill();
    [10, 22, 34, 46].forEach(px => {
      ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.5, 59, 3, 2);
      const g = ctx.createLinearGradient(px - 0.8, 61, px + 0.8, 61);
      g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
      ctx.fillStyle = g; ctx.fillRect(px - 0.8, 61, 1.6, 11);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 60, 78);
    ctx.restore();
  }
});

class BH1750Component extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 72, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 72, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 34, y: 72, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 46, y: 72, side: 'bottom' },
    ];
  }
  update() {
    this.runtimeState.lux = this.runtimeState.lux ?? this.props.lux ?? 400;
  }
}
registerComponent('bh1750', BH1750Component);

/* ═══════════════════════ INA219 Current/Power Monitor (I2C @ 0x40..0x45) ═══════════════════════ */

const INA219_CAL_PROFILES = {
  '32V_2A':    { maxV: 32, maxShuntMv: 320, calVal: 4096,  currentLsbMa: 0.1,  powerLsbMw: 2.0 },
  '32V_1A':    { maxV: 32, maxShuntMv: 320, calVal: 10240, currentLsbMa: 0.04, powerLsbMw: 0.8 },
  '16V_400mA': { maxV: 16, maxShuntMv: 40,  calVal: 8192,  currentLsbMa: 0.05, powerLsbMw: 1.0 },
};

function _ina219ParseAddr(raw) {
  if (typeof raw === 'string') {
    const s = raw.trim();
    const parsed = s.startsWith('0x') || s.startsWith('0X') ? parseInt(s, 16) : Number(s);
    if ([0x40, 0x41, 0x44, 0x45].includes(parsed)) return parsed;
  }
  const n = Number(raw);
  return [0x40, 0x41, 0x44, 0x45].includes(n) ? n : 0x40;
}

defComp({
  id: 'ina219',
  name: 'INA219 Power Monitor',
  category: 'Sensors',
  icon: '⚡',
  desc: 'INA219 high-side bidirectional current/power monitor (I2C 0x40–0x45). Wire VIN+/VIN− in series with a load or adjust sliders manually.',
  width: 60,
  height: 78,
  defaultProps: {
    voltage: 5.0,
    current: 100,
    shuntResistance: 0.1,
    address: 0x40,
    calibration: '32V_2A',
  },
  interactive: [
    { field: 'voltage', label: 'Bus Voltage', min: 0, max: 32, step: 0.1, unit: ' V' },
    { field: 'current', label: 'Current', min: -3200, max: 3200, step: 5, unit: ' mA' },
    { field: 'shuntResistance', label: 'Shunt R', type: 'number', min: 0.01, max: 1.0, step: 0.01, unit: ' Ω' },
    {
      field: 'address',
      label: 'I2C Address',
      type: 'select',
      options: [
        { value: 0x40, label: '0x40 (Default)' },
        { value: 0x41, label: '0x41 (A0 Bridged)' },
        { value: 0x44, label: '0x44 (A1 Bridged)' },
        { value: 0x45, label: '0x45 (A0+A1 Bridged)' },
      ],
    },
    {
      field: 'calibration',
      label: 'Calibration',
      type: 'select',
      options: [
        { value: '32V_2A', label: '32V / 2A (3.2A Max)' },
        { value: '32V_1A', label: '32V / 1A (High-Res)' },
        { value: '16V_400mA', label: '16V / 400mA (Precision)' },
      ],
    },
  ],
  pins: [
    { id: 'VIN+', label: 'VIN+', type: PIN_TYPE.SIGNAL, x: 18, y: 0, side: 'top' },
    { id: 'VIN-', label: 'VIN-', type: PIN_TYPE.SIGNAL, x: 42, y: 0, side: 'top' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 78, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 78, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 34, y: 78, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 46, y: 78, side: 'bottom' },
  ],
  contextMenu: [
    {
      label: 'Cycle I2C Address (0x40..0x45)',
      icon: '🔀',
      action: (inst) => {
        const order = [0x40, 0x41, 0x44, 0x45];
        const cur = _ina219ParseAddr(inst.props?.address);
        const next = order[(order.indexOf(cur) + 1) % order.length];
        inst.props = inst.props || {};
        inst.props.address = next;
        if (inst.runtimeState) inst.runtimeState.address = next;
        window.CircuitCanvas?._onChanged?.();
        window.App?.showToast?.(`INA219 I2C Address: 0x${next.toString(16).toUpperCase()}`, 'info');
      },
    },
    {
      label: 'Cycle Calibration (32V_2A / 32V_1A / 16V_400mA)',
      icon: '🎚️',
      action: (inst) => {
        const order = ['32V_2A', '32V_1A', '16V_400mA'];
        const cur = inst.props?.calibration || '32V_2A';
        const next = order[(order.indexOf(cur) + 1) % order.length];
        inst.props = inst.props || {};
        inst.props.calibration = next;
        if (inst.runtimeState) inst.runtimeState.calibration = next;
        window.CircuitCanvas?._onChanged?.();
        window.App?.showToast?.(`INA219 Calibration: ${next}`, 'info');
      },
    },
    {
      label: 'Reverse Current Polarity (+/−)',
      icon: '🔁',
      action: (inst) => {
        inst.props = inst.props || {};
        const cur = Number(inst.runtimeState?.current ?? inst.props.current ?? 100);
        inst.props.current = -cur;
        if (inst.runtimeState) inst.runtimeState.current = -cur;
        window.CircuitCanvas?._onChanged?.();
      },
    },
    {
      label: 'Reset Energy & Charge Counters',
      icon: '🔄',
      action: (inst) => {
        if (inst.runtimeState) {
          inst.runtimeState.energy_mWh = 0;
          inst.runtimeState.charge_mAh = 0;
        }
        window.CircuitCanvas?._render?.();
        window.App?.showToast?.('INA219 Energy/Charge counters cleared', 'info');
      },
    },
    {
      label: 'Component Properties...',
      icon: '⚙️',
      action: (inst) => window.App?._openPropsModal?.(inst),
    },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const rs = inst.runtimeState || {};
    const pr = inst.props || {};
    const voltage = Number(rs.voltage !== undefined ? rs.voltage : (pr.voltage ?? 5.0));
    const current = Number(rs.current !== undefined ? rs.current : (pr.current ?? 100));
    const shuntR = Math.max(0.001, Number(rs.shuntResistance ?? pr.shuntResistance ?? 0.1) || 0.1);
    const shuntMv = rs.shuntVoltage !== undefined ? Number(rs.shuntVoltage) : (current * shuntR);
    const power = rs.power !== undefined ? Number(rs.power) : (voltage * Math.abs(current));
    const addr = _ina219ParseAddr(rs.address !== undefined ? rs.address : pr.address);
    const overflow = Boolean(rs.overflow);
    const powerSave = Boolean(rs.powerSave);
    const powered = rs.powered !== false;
    const wiredSense = Boolean(rs.wiredSense);
    const isRunning = !!(sim && sim.isRunning);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. Blue PCB
    const pcbGrad = ctx.createLinearGradient(0, 4, 60, 64);
    pcbGrad.addColorStop(0, '#0c2340');
    pcbGrad.addColorStop(0.5, '#133863');
    pcbGrad.addColorStop(1, '#0b1d36');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 4, 60, 60, 3);
    ctx.fill();
    ctx.strokeStyle = '#2d588c'; ctx.lineWidth = 0.8; ctx.stroke();

    // Mounting holes (bottom corners)
    [[4, 8], [56, 8]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#060f1c';
      ctx.beginPath(); ctx.arc(hx, hy, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059'; ctx.lineWidth = 0.6; ctx.stroke();
    });

    // 2. Top Screw Terminal Block (VIN+ / VIN-)
    ctx.fillStyle = '#1565c0';
    drawRR(10, 0, 40, 11, 1.5);
    ctx.fill();
    ctx.strokeStyle = '#0d47a1'; ctx.lineWidth = 0.6; ctx.stroke();
    [18, 42].forEach((sx, idx) => {
      ctx.fillStyle = '#b0bec5';
      ctx.beginPath(); ctx.arc(sx, 5, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 0.5; ctx.stroke();
      ctx.strokeStyle = '#455a64'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(sx - 2, 3.8); ctx.lineTo(sx + 2, 6.2); ctx.stroke();
      ctx.fillStyle = '#e3f2fd'; ctx.font = 'bold 3px monospace'; ctx.textAlign = 'center';
      ctx.fillText(idx === 0 ? 'IN+' : 'IN-', sx, 14.5);
    });

    // 3. Precision Shunt Resistor (R100) + INA219 IC (SOIC-8)
    ctx.fillStyle = '#263238';
    drawRR(7, 17, 21, 9, 1);
    ctx.fill();
    ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 0.5; ctx.stroke();
    ctx.fillStyle = '#e0f7fa';
    ctx.font = 'bold 3.2px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(shuntR === 0.1 ? 'R100' : `${shuntR}Ω`, 17.5, 22.7);

    // INA219 IC
    ctx.fillStyle = '#1a1a1a';
    drawRR(32, 17, 19, 10, 1);
    ctx.fill();
    ctx.fillStyle = '#bbb';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(34 + i * 4.2, 15.5, 1.8, 1.5);
      ctx.fillRect(34 + i * 4.2, 27, 1.8, 1.5);
    }
    ctx.fillStyle = '#ccc';
    ctx.font = 'bold 3.2px "JetBrains Mono", monospace';
    ctx.fillText('INA219', 41.5, 23.2);

    // 4. A0 / A1 Address Jumpers + Power/Status LED
    const a0Set = Boolean((addr - 0x40) & 0x01);
    const a1Set = Boolean((addr - 0x40) & 0x04);
    const drawJumper = (jx, jy, lbl, bridged) => {
      ctx.fillStyle = '#cfd8dc'; ctx.font = '2.6px monospace'; ctx.textAlign = 'center';
      ctx.fillText(lbl, jx + 2.5, jy - 1);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(jx, jy, 2, 2.5);
      ctx.fillRect(jx + 3, jy, 2, 2.5);
      if (bridged) {
        ctx.fillStyle = '#e0e0e0';
        ctx.fillRect(jx + 1.2, jy + 0.3, 2.6, 1.9);
      }
    };
    drawJumper(7, 32, 'A0', a0Set);
    drawJumper(15, 32, 'A1', a1Set);

    // I2C Address & Mode Tag
    ctx.fillStyle = '#90caf9';
    ctx.font = 'bold 3.4px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`0x${addr.toString(16).toUpperCase()}`, 33, 34);
    if (wiredSense) {
      ctx.fillStyle = '#80cbc4';
      ctx.font = 'bold 2.8px monospace';
      ctx.fillText('LIVE', 46, 34);
    }

    // Status LED
    const shortCircuit = Boolean(rs.shortCircuit);
    let ledColor = '#223322';
    if (isRunning && powered) {
      ledColor = (overflow || shortCircuit) ? '#ff1744' : (powerSave ? '#ffab00' : '#00ff44');
    }
    ctx.fillStyle = ledColor;
    ctx.beginPath(); ctx.arc(54.5, 32.5, 1.6, 0, Math.PI * 2); ctx.fill();
    if (isRunning && powered) {
      ctx.shadowColor = ledColor; ctx.shadowBlur = 4; ctx.fill(); ctx.shadowBlur = 0;
    }

    // 5. OLED Telemetry Readout Box
    ctx.fillStyle = '#050e1a';
    drawRR(3.5, 38, 53, 21, 2);
    ctx.fill();
    ctx.strokeStyle = (overflow || shortCircuit) ? '#ff5252' : (isRunning && powered ? 'rgba(0,200,255,0.4)' : 'rgba(40,60,90,0.5)');
    ctx.lineWidth = (overflow || shortCircuit) ? 0.8 : 0.5; ctx.stroke();

    const active = isRunning && powered && !powerSave;
    const dirArrow = current > 0.5 ? '→' : (current < -0.5 ? '←' : '');
    const curAbs = Math.abs(current);
    const curStr = curAbs >= 1000 ? `${(current / 1000).toFixed(2)}A` : `${current.toFixed(curAbs < 10 ? 1 : 0)}mA`;
    const pwrStr = power >= 1000 ? `${(power / 1000).toFixed(2)}W` : `${power.toFixed(0)}mW`;

    ctx.font = 'bold 4.2px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = active ? '#ffab40' : '#546e7a';
    ctx.fillText(`${voltage.toFixed(2)}V`, 5.5, 45.5);

    ctx.textAlign = 'right';
    if (shortCircuit && isRunning) {
      ctx.fillStyle = '#ff5252';
      ctx.fillText('SHORT!', 54.5, 45.5);
    } else if (overflow && isRunning) {
      ctx.fillStyle = '#ff5252';
      ctx.fillText('OVF!', 54.5, 45.5);
    } else if (powerSave && isRunning) {
      ctx.fillStyle = '#ffca28';
      ctx.fillText('SLEEP', 54.5, 45.5);
    } else {
      ctx.fillStyle = active ? '#69f0ae' : '#546e7a';
      ctx.fillText(pwrStr, 54.5, 45.5);
    }

    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = active ? (current < -0.5 ? '#ff80ab' : '#00e5ff') : '#546e7a';
    ctx.fillText(`${dirArrow}${curStr}`, 5.5, 55);

    ctx.textAlign = 'right';
    ctx.font = '3.2px "JetBrains Mono", monospace';
    ctx.fillStyle = active ? '#b0bec5' : '#455a64';
    ctx.fillText(`${shuntMv.toFixed(1)}mV`, 54.5, 55);

    // 6. Bottom Pin Labels & Header Leads
    ctx.fillStyle = '#fff'; ctx.font = 'bold 3px monospace'; ctx.textAlign = 'center';
    ['VCC', 'GND', 'SCL', 'SDA'].forEach((lbl, i) => ctx.fillText(lbl, 10 + i * 12, 63));

    ctx.fillStyle = '#111'; drawRR(4, 64, 52, 3, 1); ctx.fill();
    [10, 22, 34, 46].forEach(px => {
      ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.5, 65, 3, 2);
      const g = ctx.createLinearGradient(px - 0.8, 67, px + 0.8, 67);
      g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
      ctx.fillStyle = g; ctx.fillRect(px - 0.8, 67, 1.6, 11);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 66, 84);
    ctx.restore();
  }
});

class INA219Component extends Component {
  getPins() {
    return [
      { id: 'VIN+', label: 'VIN+', type: PIN_TYPE.SIGNAL, x: 18, y: 0, side: 'top' },
      { id: 'VIN-', label: 'VIN-', type: PIN_TYPE.SIGNAL, x: 42, y: 0, side: 'top' },
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 78, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 78, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 34, y: 78, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 46, y: 78, side: 'bottom' },
    ];
  }

  _hasWire(pinId, canvas) {
    const wires = (canvas && canvas.wires) || (window.CircuitCanvas && window.CircuitCanvas.wires) || [];
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      if ((w.from.instId === this.id && w.from.pinId === pinId) ||
          (w.to.instId === this.id && w.to.pinId === pinId)) {
        return true;
      }
    }
    return false;
  }

  update(canvas) {
    const rs = this.runtimeState;
    const pr = this.props || {};
    const addr = _ina219ParseAddr(rs.address !== undefined ? rs.address : pr.address);
    const calName = (rs._i2cCalWritten !== undefined) ? (rs.calibration || 'CUSTOM') : (rs.calibration || pr.calibration || '32V_2A');
    const profile = INA219_CAL_PROFILES[calName] || INA219_CAL_PROFILES['32V_2A'];
    const rShunt = Math.max(0.001, Number(rs.shuntResistance ?? pr.shuntResistance ?? 0.1) || 0.1);

    // Power check: if neither VCC nor GND is wired, treat as standalone powered for quick sketches
    const vccWired = this._hasWire('VCC', canvas);
    const gndWired = this._hasWire('GND', canvas);
    let powered = true;
    if (vccWired || gndWired) {
      const vccV = this.getVoltage('VCC');
      const gndOk = gndWired ? this.hasGround('GND') : true;
      powered = (vccV >= 2.7) && gndOk;
    }

    const vinPlusWired = this._hasWire('VIN+', canvas);
    const vinMinusWired = this._hasWire('VIN-', canvas);
    const wiredSense = vinPlusWired || vinMinusWired;

    let busV, currentMa, shuntMv;
    if (wiredSense && this.engine) {
      const vMinus = Number(this.getVoltage('VIN-')) || 0;
      const vPlus = Number(this.getVoltage('VIN+')) || 0;
      const amps = (canvas && typeof canvas._measureIna219Current === 'function')
        ? canvas._measureIna219Current(this.inst)
        : 0;
      currentMa = amps * 1000;
      shuntMv = currentMa * rShunt;
      if (rs.shortCircuit) {
        // Direct short across shunt: grounded terminal is 0V, supply collapses to I_short * R_shunt
        busV = rs._shortGroundedSide === 'VIN+' ? Math.abs(shuntMv / 1000) : 0;
      } else {
        // Load side voltage is VIN-; if VIN+ is source and VIN- is load, account for IR shunt drop
        const baseV = vinMinusWired ? vMinus : vPlus;
        busV = shuntMv > 0 ? Math.max(0, baseV - (shuntMv / 1000)) : Math.max(0, baseV);
      }
      rs.wiredSense = true;
      rs._lastMeasuredV = busV;
      rs._lastMeasuredI = currentMa;
    } else {
      rs.shortCircuit = false;
      busV = Math.max(0, Number(rs.voltage !== undefined ? rs.voltage : (pr.voltage ?? 5.0)));
      currentMa = Number(rs.current !== undefined ? rs.current : (pr.current ?? 100));
      shuntMv = currentMa * rShunt;
      rs.wiredSense = false;
    }

    const loadV = Math.max(0, busV + (shuntMv / 1000));
    const powerMw = busV * Math.abs(currentMa);
    const overflow = (busV > profile.maxV + 1e-6) || (Math.abs(shuntMv) > profile.maxShuntMv + 1e-6);

    // Energy (mWh) and Charge (mAh) integration over simulation time
    const sim = window.ArduinoSim;
    const nowSimMs = (sim && typeof sim.simTime === 'number') ? sim.simTime : null;
    if (sim && sim.isRunning && !sim.isPaused && powered && !rs.powerSave && nowSimMs !== null) {
      if (rs._lastAccSimMs !== undefined && nowSimMs > rs._lastAccSimMs) {
        const dtHr = (nowSimMs - rs._lastAccSimMs) / 3600000;
        rs.energy_mWh = (rs.energy_mWh || 0) + powerMw * dtHr;
        rs.charge_mAh = (rs.charge_mAh || 0) + Math.abs(currentMa) * dtHr;
      }
      rs._lastAccSimMs = nowSimMs;
    } else if (nowSimMs === null || !sim?.isRunning) {
      rs._lastAccSimMs = undefined;
    }

    rs.address = addr;
    rs.calibration = calName;
    rs.calValue = rs._i2cCalWritten !== undefined ? rs._i2cCalWritten : profile.calVal;
    rs.shuntResistance = rShunt;
    rs.voltage = busV;
    rs.busVoltage = busV;
    rs.loadVoltage = loadV;
    rs.shuntVoltage = shuntMv;
    rs.current = currentMa;
    rs.current_mA = currentMa;
    rs.power = powerMw;
    rs.power_mW = powerMw;
    rs.overflow = overflow;
    rs.powered = powered;
    rs.powerSave = Boolean(rs.powerSave);
    if (rs.energy_mWh === undefined) rs.energy_mWh = 0;
    if (rs.charge_mAh === undefined) rs.charge_mAh = 0;
  }
}
registerComponent('ina219', INA219Component);

/* ═══════════════════════ MAX6675 Thermocouple Amplifier (SPI) ═══════════════════════ */

defComp({
  id: 'max6675',
  name: 'MAX6675 Thermocouple',
  category: 'Sensors',
  icon: '🔥',
  desc: 'MAX6675 K-type thermocouple-to-digital converter (SPI). Range 0-1024°C, resolution 0.25°C.',
  width: 64,
  height: 80,
  defaultProps: { temperature: 25 },
  interactive: [
    { field: 'temperature', label: 'Temp', min: 0, max: 1024, step: 0.25, unit: '°C' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 80, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 80, side: 'bottom' },
    { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 34, y: 80, side: 'bottom' },
    { id: 'CLK', label: 'CLK', type: PIN_TYPE.DIGITAL, x: 46, y: 80, side: 'bottom' },
    { id: 'DO', label: 'DO', type: PIN_TYPE.DIGITAL, x: 56, y: 80, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const temp = (inst.runtimeState && inst.runtimeState.temperature !== undefined) ? inst.runtimeState.temperature : (inst.props.temperature ?? 25);
    const isRunning = !!(sim && sim.isRunning);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. Dark green PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, 64, 64);
    pcbGrad.addColorStop(0, '#0a3d0a');
    pcbGrad.addColorStop(1, '#082e08');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 64, 64, 3);
    ctx.fill();
    ctx.strokeStyle = '#1a6b1a'; ctx.lineWidth = 0.8; ctx.stroke();

    // 2. MAX6675 IC (SOIC-8)
    ctx.fillStyle = '#1a1a1a';
    drawRR(18, 6, 28, 14, 1.5);
    ctx.fill();
    ctx.fillStyle = '#ccc';
    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MAX6675', 32, 15);

    // 3. Screw terminal block (for thermocouple)
    ctx.fillStyle = '#1565c0';
    drawRR(6, 24, 20, 16, 2);
    ctx.fill();
    ctx.fillStyle = '#888';
    ctx.font = '3px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TC+', 12, 33);
    ctx.fillText('TC-', 24, 33);

    // 4. Temperature readout
    ctx.fillStyle = '#000';
    drawRR(4, 46, 56, 14, 2);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(255,100,0,0.4)' : 'rgba(40,60,40,0.5)';
    ctx.lineWidth = 0.5; ctx.stroke();

    // Temperature color: blue (cold) to red (hot)
    const tRatio = Math.min(1, temp / 500);
    const r = Math.round(tRatio * 255);
    const b = Math.round((1 - tRatio) * 255);

    ctx.fillStyle = isRunning ? `rgb(${r}, 80, ${b})` : '#546e7a';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${temp.toFixed(1)}°C`, 32, 56);

    // 5. Passive components
    ctx.fillStyle = '#222';
    [[40, 24], [48, 24]].forEach(([rx, ry]) => {
      ctx.fillRect(rx, ry, 4, 2);
      ctx.fillStyle = '#aaa'; ctx.fillRect(rx, ry, 0.7, 2); ctx.fillRect(rx + 3.3, ry, 0.7, 2); ctx.fillStyle = '#222';
    });

    // 6. Power LED
    ctx.fillStyle = isRunning ? '#ff4444' : '#441111';
    ctx.beginPath(); ctx.arc(56, 30, 1.5, 0, Math.PI * 2); ctx.fill();
    if (isRunning) { ctx.shadowColor = '#ff4444'; ctx.shadowBlur = 4; ctx.fill(); ctx.shadowBlur = 0; }

    // 7. Pin labels & leads
    ctx.fillStyle = '#fff'; ctx.font = 'bold 2.8px monospace'; ctx.textAlign = 'center';
    ['VCC', 'GND', 'CS', 'CLK', 'DO'].forEach((lbl, i) => ctx.fillText(lbl, 10 + i * 12, 66));

    ctx.fillStyle = '#111'; drawRR(4, 66, 56, 3, 1); ctx.fill();
    [10, 22, 34, 46, 56].forEach(px => {
      ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.5, 67, 3, 2);
      const g = ctx.createLinearGradient(px - 0.8, 69, px + 0.8, 69);
      g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
      ctx.fillStyle = g; ctx.fillRect(px - 0.8, 69, 1.6, 11);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 70, 86);
    ctx.restore();
  }
});

class MAX6675Component extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 80, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 80, side: 'bottom' },
      { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 34, y: 80, side: 'bottom' },
      { id: 'CLK', label: 'CLK', type: PIN_TYPE.DIGITAL, x: 46, y: 80, side: 'bottom' },
      { id: 'DO', label: 'DO', type: PIN_TYPE.DIGITAL, x: 56, y: 80, side: 'bottom' },
    ];
  }
  update() {
    this.runtimeState.temperature = this.runtimeState.temperature ?? this.props.temperature ?? 25;
  }
}
registerComponent('max6675', MAX6675Component);

/* ═══════════════════════ U8g2 OLED Display (I2C) ═══════════════════════ */

defComp({
  id: 'u8g2_oled',
  name: 'U8g2 OLED Display',
  category: 'Output',
  icon: '🖥️',
  desc: 'Monochrome OLED display (128x64 SSD1306/SH1106) via U8g2 library. I2C or SPI interface.',
  width: 64,
  height: 50,
  defaultProps: {},
  interactive: [],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 50, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 50, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 34, y: 50, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 46, y: 50, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const isRunning = !!(sim && sim.isRunning);
    const u = inst.runtimeState && inst.runtimeState.u8g2;
    const powered = Boolean((u && u.power) || isRunning);
    const hasContent = Boolean(u && (u._version > 0 || (u.texts && u.texts.length)));

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. OLED module PCB (dark blue)
    const pcbGrad = ctx.createLinearGradient(0, 0, 64, 39);
    pcbGrad.addColorStop(0, '#0c1a3a');
    pcbGrad.addColorStop(1, '#0a1530');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 64, 39, 3);
    ctx.fill();
    ctx.strokeStyle = '#1e3d6e'; ctx.lineWidth = 0.8; ctx.stroke();

    // 2. OLED display bezel & screen (exact 2:1 128x64 aspect ratio)
    const glassX = 3, glassY = 2, glassW = 58, glassH = 30;
    ctx.fillStyle = '#05080f';
    drawRR(glassX, glassY, glassW, glassH, 1.5);
    ctx.fill();
    ctx.strokeStyle = powered ? 'rgba(56, 189, 248, 0.35)' : '#283548';
    ctx.lineWidth = 0.6; ctx.stroke();

    const screenX = 4, screenY = 3, screenW = 56, screenH = 28;
    ctx.fillStyle = powered ? '#010306' : '#0a0e14';
    ctx.fillRect(screenX, screenY, screenW, screenH);

    // 3. Display content area (strictly clipped to screen boundary)
    if (hasContent && typeof drawOledFramebuffer === 'function') {
      drawOledFramebuffer(ctx, u, screenX, screenY, screenW, screenH, 'cyan');
    } else if (powered) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(screenX, screenY, screenW, screenH);
      ctx.clip();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.font = 'bold 5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('U8G2 OLED', screenX + screenW / 2, screenY + 10);
      ctx.font = '4.5px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(74, 222, 128, 0.65)';
      ctx.fillText('READY', screenX + screenW / 2, screenY + 19);
      ctx.restore();
    }

    // 3. I2C address label (clipped inside PCB width)
    ctx.save();
    ctx.beginPath();
    ctx.rect(2, 32, 60, 6);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '4px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SSD1306 0x3C', 32, 35);
    ctx.restore();

    // 4. Pin leads
    ctx.fillStyle = '#111'; drawRR(4, 38, 56, 4, 1); ctx.fill();
    [10, 22, 34, 46].forEach(px => {
      ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.5, 39, 3, 2);
      const g = ctx.createLinearGradient(px - 0.8, 41, px + 0.8, 41);
      g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
      ctx.fillStyle = g; ctx.fillRect(px - 0.8, 41, 1.6, 9);
    });

    ctx.fillStyle = '#fff'; ctx.font = 'bold 3.2px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ['VCC', 'GND', 'SCL', 'SDA'].forEach((lbl, i) => ctx.fillText(lbl, 10 + i * 12, 40));

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 70, 56);
    ctx.restore();
  }
});

class U8g2Component extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 50, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 50, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 34, y: 50, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 46, y: 50, side: 'bottom' },
    ];
  }
  update() {}
}
registerComponent('u8g2_oled', U8g2Component);

/* ═══════════════════════ TFT_eSPI Display (SPI) ═══════════════════════ */

defComp({
  id: 'tft_display',
  name: 'TFT_eSPI Display',
  category: 'Output',
  icon: '🖥️',
  desc: 'Color TFT display (ILI9341/ST7789, 240x320) via TFT_eSPI library. SPI interface with touch support.',
  width: 72,
  height: 60,
  defaultProps: {},
  interactive: [],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 60, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 60, side: 'bottom' },
    { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 34, y: 60, side: 'bottom' },
    { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 46, y: 60, side: 'bottom' },
    { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 58, y: 60, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const isRunning = !!(sim && sim.isRunning);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. Module PCB (green)
    const pcbGrad = ctx.createLinearGradient(0, 0, 72, 48);
    pcbGrad.addColorStop(0, '#0d4218');
    pcbGrad.addColorStop(1, '#0b3814');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 72, 48, 3);
    ctx.fill();
    ctx.strokeStyle = '#1a6b1a'; ctx.lineWidth = 0.8; ctx.stroke();

    // 2. TFT display screen (color gradient simulation)
    const screenGrad = ctx.createLinearGradient(6, 3, 66, 33);
    if (isRunning) {
      screenGrad.addColorStop(0, '#1a237e');
      screenGrad.addColorStop(0.3, '#0d47a1');
      screenGrad.addColorStop(0.6, '#00695c');
      screenGrad.addColorStop(1, '#1b5e20');
    } else {
      screenGrad.addColorStop(0, '#111');
      screenGrad.addColorStop(1, '#1a1a1a');
    }
    ctx.fillStyle = screenGrad;
    drawRR(4, 2, 64, 32, 2);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0,200,255,0.3)' : '#333';
    ctx.lineWidth = 0.5; ctx.stroke();

    if (isRunning) {
      // Simulated display content
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TFT_eSPI', 36, 12);
      ctx.font = '3.5px monospace';
      ctx.fillText('240x320 ILI9341', 36, 18);

      // Color bars
      const colors = ['#f44336', '#ff9800', '#ffeb3b', '#4caf50', '#2196f3', '#9c27b0'];
      colors.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(6 + i * 10, 22, 9, 8);
      });
    }

    // 3. Module label
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = '3px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TFT 2.4" ILI9341', 36, 42);

    // 4. Pin leads
    ctx.fillStyle = '#111'; drawRR(4, 48, 64, 3, 1); ctx.fill();
    [10, 22, 34, 46, 58].forEach(px => {
      ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.5, 49, 3, 2);
      const g = ctx.createLinearGradient(px - 0.8, 51, px + 0.8, 51);
      g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
      ctx.fillStyle = g; ctx.fillRect(px - 0.8, 51, 1.6, 9);
    });

    ctx.fillStyle = '#fff'; ctx.font = 'bold 2.8px monospace'; ctx.textAlign = 'center';
    ['VCC', 'GND', 'SCK', 'MOSI', 'CS'].forEach((lbl, i) => ctx.fillText(lbl, 10 + i * 12, 49));

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 78, 66);
    ctx.restore();
  }
});

class TFTDisplayComponent extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 60, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 22, y: 60, side: 'bottom' },
      { id: 'SCK', label: 'SCK', type: PIN_TYPE.DIGITAL, x: 34, y: 60, side: 'bottom' },
      { id: 'MOSI', label: 'MOSI', type: PIN_TYPE.DIGITAL, x: 46, y: 60, side: 'bottom' },
      { id: 'CS', label: 'CS', type: PIN_TYPE.DIGITAL, x: 58, y: 60, side: 'bottom' },
    ];
  }
  update() {}
}
registerComponent('tft_display', TFTDisplayComponent);


/* ═══════════════════════════════════════════════════════════════
   IR LED — standalone infrared transmitter
   ═══════════════════════════════════════════════════════════════ */

defComp({
  id: 'ir_led',
  name: 'IR LED',
  category: 'Output',
  icon: '🔴',
  desc: 'Infrared LED transmitter — emits IR light when driven HIGH. Pairs with the IR Receiver TSOP4838.',
  width: 30,
  height: 50,
  defaultProps: { on: 0 },
  interactive: [
    { field: 'on', label: 'State', min: 0, max: 1, step: 1, unit: '' },
  ],
  pins: [
    { id: 'anode', label: '+', type: PIN_TYPE.DIGITAL, x: 10, y: 50, side: 'bottom' },
    { id: 'cathode', label: '−', type: PIN_TYPE.GND, x: 22, y: 50, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const isOn = !!(inst.runtimeState?.on ?? inst.props.on);
    ctx.save();
    ctx.translate(x, y);

    // LED body
    ctx.fillStyle = isOn ? '#ff2222' : '#660000';
    ctx.beginPath();
    ctx.arc(15, 18, 10, 0, Math.PI * 2);
    ctx.fill();
    if (isOn) {
      ctx.shadowColor = '#ff0000';
      ctx.shadowBlur = 14;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // IR rays
    if (isOn) {
      ctx.strokeStyle = 'rgba(255,60,60,0.35)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(15, 18, 14 + i * 4, -0.5, 0.5);
        ctx.stroke();
      }
    }

    // Label
    ctx.fillStyle = '#aaa';
    ctx.font = 'bold 4px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('IR', 15, 34);

    // Leads
    ctx.strokeStyle = '#a0a0a0';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(10, 28); ctx.lineTo(10, 50); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(22, 28); ctx.lineTo(22, 50); ctx.stroke();

    if (inst.selected) drawSelectionRect(ctx, 0, 0, 30, 52);
    ctx.restore();
  },
});

class IRLEDComponent extends Component {
  getPins() {
    return [
      { id: 'anode', label: '+', type: PIN_TYPE.DIGITAL, x: 10, y: 50, side: 'bottom' },
      { id: 'cathode', label: '−', type: PIN_TYPE.GND, x: 22, y: 50, side: 'bottom' },
    ];
  }
  update(sim) {
    const anodeState = this.getPin('anode', sim)?.state ?? 0;
    this.inst.runtimeState = this.inst.runtimeState || {};
    this.inst.runtimeState.on = anodeState ? 1 : 0;
  }
}
registerComponent('ir_led', IRLEDComponent);


/* ═══════════════════════════════════════════════════════════════
   IR REMOTE — handheld remote control with buttons (battery-powered)
   ═══════════════════════════════════════════════════════════════ */

function _irHexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : { r: 0, g: 0, b: 0 };
}
function lightenColor(hex, amt) {
  const c = _irHexToRgb(hex);
  const r = Math.min(255, c.r + amt), g = Math.min(255, c.g + amt), b = Math.min(255, c.b + amt);
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}
function darkenColor(hex, amt) {
  const c = _irHexToRgb(hex);
  const r = Math.max(0, c.r - amt), g = Math.max(0, c.g - amt), b = Math.max(0, c.b - amt);
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

// defComp({
//   id: 'ir_remote',
//   name: 'IR Remote Control',
//   category: 'Input',
//   icon: '🎮',
//   desc: 'Battery-powered infrared remote control. Click any button to send its NEC code to all IR Receivers on the canvas.',
//   width: 70,
//   height: 130,
//   defaultProps: { lastButton: '', code: 0 },
//   pins: [],
//   draw(ctx, inst, sim) {
//     const { x, y } = inst;
//     const lastBtn = inst.runtimeState?.lastButton ?? inst.props.lastButton ?? '';
//     ctx.save();
//     ctx.translate(x, y);

//     // Remote body — dark plastic with subtle texture
//     const bodyGrad = ctx.createLinearGradient(0, 0, 0, 130);
//     bodyGrad.addColorStop(0, '#2c2c2c');
//     bodyGrad.addColorStop(0.3, '#1a1a1a');
//     bodyGrad.addColorStop(1, '#111');
//     ctx.fillStyle = bodyGrad;
//     roundRect(ctx, 0, 0, 70, 130, 8);
//     ctx.fill();
//     ctx.strokeStyle = '#3a3a3a';
//     ctx.lineWidth = 1;
//     ctx.stroke();

//     // Top edge bevel
//     ctx.strokeStyle = '#555';
//     ctx.lineWidth = 0.5;
//     ctx.beginPath();
//     ctx.moveTo(8, 1);
//     ctx.lineTo(62, 1);
//     ctx.stroke();

//     // IR window at top — dark red lens
//     const irGrad = ctx.createRadialGradient(35, 8, 2, 35, 8, 14);
//     irGrad.addColorStop(0, '#440000');
//     irGrad.addColorStop(1, '#1a0000');
//     ctx.fillStyle = irGrad;
//     roundRect(ctx, 20, 3, 30, 10, 4);
//     ctx.fill();
//     ctx.strokeStyle = '#330000';
//     ctx.lineWidth = 0.5;
//     ctx.stroke();

//     // Brand text
//     ctx.fillStyle = '#666';
//     ctx.font = 'bold 3.5px sans-serif';
//     ctx.textAlign = 'center';
//     ctx.fillText('ArduSim', 35, 18);

//     // Button layout — 7 rows x 3 cols
//     const buttons = [
//       { label: 'CH\u2212', code: 0x45, row: 0, col: 0, color: '#c62828' },
//       { label: 'CH',  code: 0x46, row: 0, col: 1, color: '#c62828' },
//       { label: 'CH+', code: 0x47, row: 0, col: 2, color: '#c62828' },
//       { label: 'PREV', code: 0x44, row: 1, col: 0, color: '#1565c0' },
//       { label: 'NEXT', code: 0x40, row: 1, col: 1, color: '#1565c0' },
//       { label: 'PLAY', code: 0x43, row: 1, col: 2, color: '#1565c0' },
//       { label: '\u2212',   code: 0x07, row: 2, col: 0, color: '#2e7d32' },
//       { label: '+',   code: 0x15, row: 2, col: 1, color: '#2e7d32' },
//       { label: 'EQ',  code: 0x09, row: 2, col: 2, color: '#2e7d32' },
//       { label: '0',   code: 0x16, row: 3, col: 1, color: '#424242' },
//       { label: '1',   code: 0x0C, row: 4, col: 0, color: '#424242' },
//       { label: '2',   code: 0x18, row: 4, col: 1, color: '#424242' },
//       { label: '3',   code: 0x5E, row: 4, col: 2, color: '#424242' },
//       { label: '4',   code: 0x08, row: 5, col: 0, color: '#424242' },
//       { label: '5',   code: 0x1C, row: 5, col: 1, color: '#424242' },
//       { label: '6',   code: 0x5A, row: 5, col: 2, color: '#424242' },
//       { label: '7',   code: 0x42, row: 6, col: 0, color: '#424242' },
//       { label: '8',   code: 0x52, row: 6, col: 1, color: '#424242' },
//       { label: '9',   code: 0x4A, row: 6, col: 2, color: '#424242' },
//     ];

//     const btnW = 18, btnH = 13, gapX = 3, gapY = 2;
//     const startX = 5, startY = 22;

//     buttons.forEach(btn => {
//       const bx = startX + btn.col * (btnW + gapX);
//       const by = startY + btn.row * (btnH + gapY);
//       const isActive = lastBtn === btn.label;

//       // 3D button effect — pressed looks indented
//       if (isActive) {
//         // Shadow inset (pressed down)
//         ctx.fillStyle = 'rgba(0,0,0,0.4)';
//         roundRect(ctx, bx + 1, by + 1, btnW, btnH, 3);
//         ctx.fill();
//         // Button surface — recessed
//         ctx.fillStyle = btn.color;
//         roundRect(ctx, bx + 1, by + 1, btnW - 1, btnH - 1, 3);
//         ctx.fill();
//         ctx.strokeStyle = '#000';
//         ctx.lineWidth = 0.8;
//         ctx.stroke();
//       } else {
//         // Normal raised button
//         const btnGrad = ctx.createLinearGradient(bx, by, bx, by + btnH);
//         btnGrad.addColorStop(0, lightenColor(btn.color, 30));
//         btnGrad.addColorStop(0.5, btn.color);
//         btnGrad.addColorStop(1, darkenColor(btn.color, 30));
//         ctx.fillStyle = btnGrad;
//         roundRect(ctx, bx, by, btnW, btnH, 3);
//         ctx.fill();
//         // Top highlight edge
//         ctx.strokeStyle = lightenColor(btn.color, 50);
//         ctx.lineWidth = 0.5;
//         ctx.beginPath();
//         ctx.moveTo(bx + 3, by + 1);
//         ctx.lineTo(bx + btnW - 3, by + 1);
//         ctx.stroke();
//         // Bottom shadow edge
//         ctx.strokeStyle = darkenColor(btn.color, 50);
//         ctx.beginPath();
//         ctx.moveTo(bx + 3, by + btnH - 1);
//         ctx.lineTo(bx + btnW - 3, by + btnH - 1);
//         ctx.stroke();
//       }

//       // Button label
//       ctx.fillStyle = isActive ? '#fff' : '#e0e0e0';
//       ctx.font = 'bold 4px sans-serif';
//       ctx.textAlign = 'center';
//       ctx.fillText(btn.label, bx + btnW / 2, by + btnH / 2 + 1.5);
//     });

//     // Bottom battery compartment indicator
//     ctx.fillStyle = '#1a1a1a';
//     roundRect(ctx, 15, 118, 40, 8, 2);
//     ctx.fill();
//     ctx.strokeStyle = '#333';
//     ctx.lineWidth = 0.5;
//     ctx.stroke();
//     ctx.fillStyle = '#555';
//     ctx.font = '3px monospace';
//     ctx.fillText('3V CR2025', 35, 123);

//     if (inst.selected) drawSelectionRect(ctx, 0, 0, 70, 130);
//     ctx.restore();
//   },
// });

defComp({
  id: 'ir_remote',
  name: 'IR Remote Control',
  category: 'Input',
  icon: '🎮',
  desc: 'Battery-powered NEC infrared remote control. Emits IR signals to all canvas IR receivers on button click.',
  width: 120,
  height: 230,
  defaultProps: { lastButton: '', code: 0 },
  pins: [],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const lastBtn = inst.runtimeState?.lastButton ?? inst.props.lastButton ?? '';
    const isTransmitting = Boolean(lastBtn);
    const isHovered = Boolean(inst.runtimeState?._hovered);

    // Safe roundRect helper fallback
    const drawRoundRect = (c, rx, ry, rw, rh, rad) => {
      if (c.roundRect) {
        c.beginPath();
        c.roundRect(rx, ry, rw, rh, rad);
      } else {
        c.beginPath();
        c.moveTo(rx + rad, ry);
        c.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
        c.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
        c.arcTo(rx, ry + rh, rx, ry, rad);
        c.arcTo(rx, ry, rx + rw, ry, rad);
        c.closePath();
      }
    };

    ctx.save();
    ctx.translate(x, y);

    // --- 1. IR Signal Blast Wave (Active State) ---
    if (isTransmitting) {
      ctx.save();
      ctx.lineWidth = 2.5;
      for (let r = 14; r <= 37; r += 12) {
        ctx.strokeStyle = `rgba(255, 40, 80, ${0.8 - r / 50})`;
        ctx.beginPath();
        ctx.arc(60, 0, r, Math.PI * 1.25, Math.PI * 1.75);
        ctx.stroke();
      }
      ctx.restore();
    }

    // --- 2. Body Outer Shadow ---
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 7;
    ctx.fillStyle = '#111';
    drawRoundRect(ctx, 0, 0, 120, 230, 17);
    ctx.fill();
    ctx.restore();

    // --- 3. Main Body Plastic Gradient ---
    const bodyGrad = ctx.createLinearGradient(0, 0, 120, 230);
    bodyGrad.addColorStop(0, '#323232');
    bodyGrad.addColorStop(0.15, '#222222');
    bodyGrad.addColorStop(0.85, '#181818');
    bodyGrad.addColorStop(1, '#0d0d0d');
    ctx.fillStyle = bodyGrad;
    drawRoundRect(ctx, 0, 0, 120, 230, 17);
    ctx.fill();

    // Outer edge highlight border
    ctx.strokeStyle = isHovered ? '#6a8fff' : '#444';
    ctx.lineWidth = isHovered ? 2 : 1.4;
    ctx.stroke();

    // Hover glow effect
    if (isHovered && !isTransmitting) {
      ctx.save();
      ctx.shadowColor = '#4488ff';
      ctx.shadowBlur = 17;
      ctx.strokeStyle = 'rgba(68, 136, 255, 0.3)';
      ctx.lineWidth = 3;
      drawRoundRect(ctx, -2, -2, 124, 234, 19);
      ctx.stroke();
      ctx.restore();
    }

    // Inner subtle chamfer groove
    drawRoundRect(ctx, 3, 3, 114, 224, 14);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // --- 4. Top IR Window (Dark Red Acrylic Lens) ---
    const irGlow = isTransmitting;
    const irGrad = ctx.createRadialGradient(60, 10, 2, 60, 10, 24);
    irGrad.addColorStop(0, irGlow ? '#ff3366' : '#550000');
    irGrad.addColorStop(0.6, irGlow ? '#aa0022' : '#2a0000');
    irGrad.addColorStop(1, '#100000');
    ctx.fillStyle = irGrad;
    drawRoundRect(ctx, 37, 3, 44, 14, 5);
    ctx.fill();
    ctx.strokeStyle = irGlow ? '#ff6688' : '#3d0000';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // --- 5. Status Indicator LED ---
    ctx.fillStyle = isTransmitting ? '#ff1744' : '#222';
    ctx.beginPath();
    ctx.arc(20, 27, 2.5, 0, Math.PI * 2);
    ctx.fill();
    if (isTransmitting) {
      ctx.shadowColor = '#ff1744';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // --- 6. Brand Header ---
    ctx.fillStyle = '#888';
    ctx.font = 'bold 6px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ArduSim', 60, 29);

    // --- 7. Button Layout (7 rows x 3 cols) ---
    const buttons = [
      { label: 'CH\u2212', code: 0x45, row: 0, col: 0, color: '#d32f2f' },
      { label: 'CH',      code: 0x46, row: 0, col: 1, color: '#d32f2f' },
      { label: 'CH+',     code: 0x47, row: 0, col: 2, color: '#d32f2f' },
      { label: 'PREV',    code: 0x44, row: 1, col: 0, color: '#1976d2' },
      { label: 'NEXT',    code: 0x40, row: 1, col: 1, color: '#1976d2' },
      { label: 'PLAY',    code: 0x43, row: 1, col: 2, color: '#1976d2' },
      { label: '\u2212',  code: 0x07, row: 2, col: 0, color: '#388e3c' },
      { label: '+',       code: 0x15, row: 2, col: 1, color: '#388e3c' },
      { label: 'EQ',      code: 0x09, row: 2, col: 2, color: '#388e3c' },
      { label: '0',       code: 0x16, row: 3, col: 0, color: '#424242' },
      { label: '100+',    code: 0x19, row: 3, col: 1, color: '#e65100' },
      { label: '200+',    code: 0x0D, row: 3, col: 2, color: '#e65100' },
      { label: '1',       code: 0x0C, row: 4, col: 0, color: '#424242' },
      { label: '2',       code: 0x18, row: 4, col: 1, color: '#424242' },
      { label: '3',       code: 0x5E, row: 4, col: 2, color: '#424242' },
      { label: '4',       code: 0x08, row: 5, col: 0, color: '#424242' },
      { label: '5',       code: 0x1C, row: 5, col: 1, color: '#424242' },
      { label: '6',       code: 0x5A, row: 5, col: 2, color: '#424242' },
      { label: '7',       code: 0x42, row: 6, col: 0, color: '#424242' },
      { label: '8',       code: 0x52, row: 6, col: 1, color: '#424242' },
      { label: '9',       code: 0x4A, row: 6, col: 2, color: '#424242' },
    ];

    const btnW = 29, btnH = 20, gapX = 6, gapY = 4.5;
    const startX = 10, startY = 38;

    buttons.forEach((btn) => {
      const bx = startX + btn.col * (btnW + gapX);
      const by = startY + btn.row * (btnH + gapY);
      const isActive = lastBtn === btn.label;

      if (isActive) {
        // Pressed / Active state recessed effect
        ctx.fillStyle = '#0a0a0a';
        drawRoundRect(ctx, bx, by, btnW, btnH, 3);
        ctx.fill();

        ctx.fillStyle = btn.color;
        drawRoundRect(ctx, bx + 0.5, by + 0.5, btnW - 1, btnH - 1, 2.5);
        ctx.fill();

        // Glow ring around active button
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else {
        // Normal raised button
        const btnGrad = ctx.createLinearGradient(bx, by, bx, by + btnH);
        btnGrad.addColorStop(0, lightenColor ? lightenColor(btn.color, 25) : btn.color);
        btnGrad.addColorStop(0.6, btn.color);
        btnGrad.addColorStop(1, darkenColor ? darkenColor(btn.color, 35) : '#111');
        
        ctx.fillStyle = btnGrad;
        drawRoundRect(ctx, bx, by, btnW, btnH, 3);
        ctx.fill();

        // Top edge reflection line
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(bx + 2, by + 1);
        ctx.lineTo(bx + btnW - 2, by + 1);
        ctx.stroke();

        // Bottom shadow border line
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.beginPath();
        ctx.moveTo(bx + 2, by + btnH - 0.5);
        ctx.lineTo(bx + btnW - 2, by + btnH - 0.5);
        ctx.stroke();
      }

      // Button Label Text
      ctx.fillStyle = isActive ? '#ffffff' : '#f0f0f0';
      ctx.font = 'bold 6.5px sans-serif';
      ctx.textAlign = 'center';
      const textOffset = isActive ? 1 : 0.5;
      ctx.fillText(btn.label, bx + btnW / 2, by + btnH / 2 + textOffset);
    });

    // --- 8. Bottom Battery Compartment Hatch & Branding ---
    ctx.fillStyle = '#141414';
    drawRoundRect(ctx, 24, 207, 72, 15, 3);
    ctx.fill();
    ctx.strokeStyle = '#282828';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Grip texture lines on battery door
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.8;
    for (let lx = 30; lx <= 90; lx += 7) {
      ctx.beginPath();
      ctx.moveTo(lx, 210);
      ctx.lineTo(lx, 218);
      ctx.stroke();
    }

    ctx.fillStyle = '#666';
    ctx.font = '5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CR2025 3V', 60, 216);

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, 0, 0, 120, 230);
    }
    
    ctx.restore();
  },
});

class IRRemoteComponent extends Component {
  getPins() {
    return [];
  }
  update() {}
}
registerComponent('ir_remote', IRRemoteComponent);

/* ═══════════════════════ 0-5V → 4-20mA Current Transmitter ═══════════════════════ */

defComp({
  id: 'v_to_i_420ma',
  name: '0-5V to 4-20mA Transmitter',
  category: 'Sensors',
  icon: '📤',
  desc: 'Voltage-to-current module: converts a 0-5V analog input into a 4-20mA industrial current loop (I = 4 + Vin/5 × 16 mA).',
  search: 'voltage to current module v to i transmitter 0-5v 4-20ma current loop industrial signal conditioner analog input',
  width: 120,
  height: 76,
  defaultProps: { vin: 0 },
  interactive: [
    { field: 'vin', label: 'Input Voltage', min: 0, max: 5, step: 0.1, unit: ' V' },
  ],
  pins: [
    { id: 'VIN', label: 'VIN', type: PIN_TYPE.ANALOG, x: 0, y: 40, side: 'left' },
    { id: 'OUT+', label: 'OUT+', type: PIN_TYPE.SIGNAL, x: 120, y: 32, side: 'right' },
    { id: 'OUT-', label: 'OUT-', type: PIN_TYPE.SIGNAL, x: 120, y: 52, side: 'right' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 44, y: 76, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 68, y: 76, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const vin = Math.max(0, Math.min(5, Number(inst.runtimeState?.vin ?? inst.props?.vin ?? 0)));
    const mA = 4 + (vin / 5) * 16;
    const isRunning = !!(sim && sim.isRunning);
    const eng = window.CircuitCanvas && window.CircuitCanvas.engine;
    const vccV = (eng && typeof eng.getVoltageAtPin === 'function') ? (eng.getVoltageAtPin(inst.id, 'VCC') || 0) : 0;
    const powered = vccV > 0.5;

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };
    const screwAt = (sx, sy) => {
      ctx.fillStyle = '#b0bec5';
      ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#78909c'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = '#eceff1';
      ctx.beginPath(); ctx.arc(sx, sy, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#607d8b'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx - 2, sy - 1.2); ctx.lineTo(sx + 2, sy + 1.2); ctx.stroke();
    };
    const trimmer = (tx, ty, label) => {
      ctx.fillStyle = '#1565c0';
      ctx.beginPath(); ctx.arc(tx, ty, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfd8dc';
      ctx.beginPath(); ctx.arc(tx, ty, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#607d8b'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(tx - 2.6, ty); ctx.lineTo(tx + 2.6, ty); ctx.stroke();
      ctx.fillStyle = '#9fb6cc'; ctx.font = '3px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
      ctx.fillText(label, tx, ty + 10);
    };

    // 1. Blue PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, 120, 76);
    pcbGrad.addColorStop(0, '#0c2340');
    pcbGrad.addColorStop(0.5, '#133863');
    pcbGrad.addColorStop(1, '#0b1d36');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 120, 76, 4);
    ctx.fill();
    ctx.strokeStyle = '#2d588c'; ctx.lineWidth = 0.8; ctx.stroke();

    // Corner mounting holes
    [[6, 6], [114, 6], [6, 70], [114, 70]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#060f1c'; ctx.beginPath(); ctx.arc(hx, hy, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059'; ctx.lineWidth = 0.6; ctx.stroke();
    });

    // 2. Silkscreen
    ctx.fillStyle = '#e8f1ff'; ctx.font = 'bold 5px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
    ctx.fillText('V→I TRANSMITTER', 24, 11);
    ctx.fillStyle = '#7fb2ff'; ctx.font = '4px "JetBrains Mono", monospace'; ctx.textAlign = 'right';
    ctx.fillText('4-20mA', 96, 11);

    // 3. V→I converter IC
    ctx.fillStyle = '#1a1a1a';
    drawRR(36, 14, 30, 17, 1.5);
    ctx.fill();
    ctx.fillStyle = '#aaa';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(33, 17 + i * 3.5, 3, 1.6);
      ctx.fillRect(66, 17 + i * 3.5, 3, 1.6);
    }
    ctx.fillStyle = '#ccc'; ctx.font = 'bold 5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('V→I', 51, 23);
    ctx.fillStyle = '#78909c'; ctx.font = '3px "JetBrains Mono", monospace';
    ctx.fillText('4-20mA', 51, 29);

    // 4. ZERO / SPAN trimmers
    trimmer(74, 22, 'ZERO');
    trimmer(87, 22, 'SPAN');

    // 5. Input screw terminal (VIN)
    ctx.fillStyle = '#1f7a3d';
    drawRR(0, 28, 20, 28, 2);
    ctx.fill();
    ctx.strokeStyle = '#0d4a22'; ctx.lineWidth = 0.8; ctx.stroke();
    screwAt(10, 40);
    ctx.fillStyle = '#dfe8f0'; ctx.font = 'bold 4px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('VIN', 10, 33);

    // 6. Loop screw terminals (OUT+ / OUT-)
    ctx.fillStyle = '#1f7a3d';
    drawRR(100, 14, 20, 48, 2);
    ctx.fill();
    ctx.strokeStyle = '#0d4a22'; ctx.lineWidth = 0.8; ctx.stroke();
    screwAt(110, 32);
    screwAt(110, 52);
    ctx.fillStyle = '#dfe8f0'; ctx.font = 'bold 4px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('OUT+', 110, 24);
    ctx.fillText('OUT-', 110, 44);

    // 7. Live readout
    ctx.fillStyle = '#050e1a';
    drawRR(26, 34, 68, 17, 2);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0,200,255,0.35)' : 'rgba(40,60,90,0.5)';
    ctx.lineWidth = 0.5; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = isRunning ? '#ffab40' : '#546e7a';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.fillText(`${vin.toFixed(2)}V`, 30, 46);
    ctx.fillStyle = isRunning ? '#607d8b' : '#3d5060';
    ctx.font = 'bold 5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('→', 57, 46);
    ctx.fillStyle = isRunning ? '#00e5ff' : '#546e7a';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${mA.toFixed(1)}mA`, 91, 46);

    // 8. Power LED
    ctx.fillStyle = powered ? '#00ff44' : '#1e3320';
    ctx.beginPath(); ctx.arc(8, 62, 2.4, 0, Math.PI * 2); ctx.fill();
    if (powered) {
      ctx.shadowColor = '#00ff44'; ctx.shadowBlur = 5; ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(7.2, 61.2, 0.9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = powered ? '#8be9a8' : '#5c7a66';
    ctx.font = '3px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
    ctx.fillText('PWR', 14, 63);

    // 9. Bottom power header (VCC / GND)
    ctx.fillStyle = '#141416';
    drawRR(36, 58, 40, 5, 1.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.fillStyle = '#9fb6cc'; ctx.font = 'bold 4px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('VCC', 44, 56);
    ctx.fillText('GND', 68, 56);
    [44, 68].forEach(px => {
      ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.8, 60, 3.6, 3);
      const g = ctx.createLinearGradient(px - 0.9, 63, px + 0.9, 63);
      g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
      ctx.fillStyle = g; ctx.fillRect(px - 0.9, 63, 1.8, 13);
    });

    if (inst.selected) drawSelectionRect(ctx, -4, -4, 128, 84);
    ctx.restore();
  }
});

class VtoI420maComponent extends Component {
  getPins() {
    return [
      { id: 'VIN', label: 'VIN', type: PIN_TYPE.ANALOG, x: 0, y: 40, side: 'left' },
      { id: 'OUT+', label: 'OUT+', type: PIN_TYPE.SIGNAL, x: 120, y: 32, side: 'right' },
      { id: 'OUT-', label: 'OUT-', type: PIN_TYPE.SIGNAL, x: 120, y: 52, side: 'right' },
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 44, y: 76, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 68, y: 76, side: 'bottom' },
    ];
  }

  update(canvas) {
    const rs = this.runtimeState;
    const net = this.getNet('VIN');
    const wired = !!(net && net.pins && net.pins.size > 1);
    let vin;

    if (wired && canvas && typeof canvas._readAnalogInput === 'function') {
      // Input comes from the circuit — mirror it onto the slider as a live gauge.
      vin = (Number(canvas._readAnalogInput(this.id, 'VIN')) || 0) / 1023 * 5;
      vin = Math.max(0, Math.min(5, vin));
      rs.vin = vin;
    } else {
      // Unconnected input — the "Input Voltage" slider is the signal source.
      vin = Math.max(0, Math.min(5, Number(rs.vin !== undefined ? rs.vin : (this.props.vin ?? 0))));
    }

    rs.inputV = vin;
    rs.current = 4 + (vin / 5) * 16;
  }
}
registerComponent('v_to_i_420ma', VtoI420maComponent);

/* ═══════════════════════ 4-20mA to 5V Converter ═══════════════════════ */

defComp({
  id: 'i_to_v_420ma',
  name: '4-20mA to 5V Converter',
  category: 'Sensors',
  icon: '📥',
  desc: 'Industrial 4-20mA receiver board for Arduino: converts a current loop into a 0-5V analog output (1-5V across an internal 250Ω shunt).',
  search: '4-20ma to 5v converter current to voltage receiver industrial sensor interface board loop analog output arduino',
  width: 120,
  height: 76,
  defaultProps: { loopCurrent: 12 },
  interactive: [
    { field: 'loopCurrent', label: 'Loop Current', min: 4, max: 20, step: 0.5, unit: ' mA' },
  ],
  pins: [
    { id: 'IIN+', label: 'IN+', type: PIN_TYPE.SIGNAL, x: 0, y: 32, side: 'left' },
    { id: 'IIN-', label: 'IN-', type: PIN_TYPE.SIGNAL, x: 0, y: 52, side: 'left' },
    { id: 'VOUT', label: 'VOUT', type: PIN_TYPE.ANALOG, x: 120, y: 42, side: 'right' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 44, y: 76, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 68, y: 76, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const rs = inst.runtimeState || {};
    const mA = Math.max(0, Math.min(30, Number(rs.loopMa ?? rs.loopCurrent ?? inst.props?.loopCurrent ?? 12)));
    const vOut = Math.max(0, Math.min(5, (mA - 4) * 5 / 16));
    const isRunning = !!(sim && sim.isRunning);
    const eng = window.CircuitCanvas && window.CircuitCanvas.engine;
    const vccV = (eng && typeof eng.getVoltageAtPin === 'function') ? (eng.getVoltageAtPin(inst.id, 'VCC') || 0) : 0;
    const powered = vccV > 0.5;

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };
    const screwAt = (sx, sy) => {
      ctx.fillStyle = '#b0bec5';
      ctx.beginPath(); ctx.arc(sx, sy, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#78909c'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = '#eceff1';
      ctx.beginPath(); ctx.arc(sx, sy, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#607d8b'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx - 2, sy - 1.2); ctx.lineTo(sx + 2, sy + 1.2); ctx.stroke();
    };
    const trimmer = (tx, ty, label) => {
      ctx.fillStyle = '#6a1b9a';
      ctx.beginPath(); ctx.arc(tx, ty, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cfd8dc';
      ctx.beginPath(); ctx.arc(tx, ty, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#607d8b'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(tx - 2.6, ty); ctx.lineTo(tx + 2.6, ty); ctx.stroke();
      ctx.fillStyle = '#a5d6a7'; ctx.font = '3px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
      ctx.fillText(label, tx, ty + 10);
    };

    // 1. Green PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, 120, 76);
    pcbGrad.addColorStop(0, '#0a3d1b');
    pcbGrad.addColorStop(0.5, '#0f5226');
    pcbGrad.addColorStop(1, '#083015');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 120, 76, 4);
    ctx.fill();
    ctx.strokeStyle = '#1e7a3c'; ctx.lineWidth = 0.8; ctx.stroke();

    // Corner mounting holes
    [[6, 6], [114, 6], [6, 70], [114, 70]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#04160a'; ctx.beginPath(); ctx.arc(hx, hy, 2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c5a059'; ctx.lineWidth = 0.6; ctx.stroke();
    });

    // 2. Silkscreen
    ctx.fillStyle = '#e8ffe8'; ctx.font = 'bold 5px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
    ctx.fillText('I→V RECEIVER', 24, 11);
    ctx.fillStyle = '#8ce8a8'; ctx.font = '4px "JetBrains Mono", monospace'; ctx.textAlign = 'right';
    ctx.fillText('0-5V', 96, 11);

    // 3. I→V converter IC
    ctx.fillStyle = '#1a1a1a';
    drawRR(36, 14, 30, 17, 1.5);
    ctx.fill();
    ctx.fillStyle = '#aaa';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(33, 17 + i * 3.5, 3, 1.6);
      ctx.fillRect(66, 17 + i * 3.5, 3, 1.6);
    }
    ctx.fillStyle = '#ccc'; ctx.font = 'bold 5px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('I→V', 51, 23);
    ctx.fillStyle = '#78909c'; ctx.font = '3px "JetBrains Mono", monospace';
    ctx.fillText('250Ω', 51, 29);

    // 4. ZERO / SPAN trimmers
    trimmer(74, 22, 'ZERO');
    trimmer(87, 22, 'SPAN');

    // 5. Loop input screw terminals (IN+ / IN-)
    ctx.fillStyle = '#1f7a3d';
    drawRR(0, 14, 20, 48, 2);
    ctx.fill();
    ctx.strokeStyle = '#0d4a22'; ctx.lineWidth = 0.8; ctx.stroke();
    screwAt(10, 32);
    screwAt(10, 52);
    ctx.fillStyle = '#dfe8f0'; ctx.font = 'bold 4px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('IN+', 10, 24);
    ctx.fillText('IN-', 10, 44);

    // 6. Analog output screw terminal (VOUT)
    ctx.fillStyle = '#1f7a3d';
    drawRR(100, 28, 20, 28, 2);
    ctx.fill();
    ctx.strokeStyle = '#0d4a22'; ctx.lineWidth = 0.8; ctx.stroke();
    screwAt(110, 42);
    ctx.fillStyle = '#dfe8f0'; ctx.font = 'bold 4px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('VOUT', 110, 35);

    // 7. Live readout
    ctx.fillStyle = '#050e1a';
    drawRR(26, 34, 68, 17, 2);
    ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0,255,140,0.3)' : 'rgba(40,80,50,0.5)';
    ctx.lineWidth = 0.5; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = isRunning ? '#ffab40' : '#546e7a';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.fillText(`${mA.toFixed(1)}mA`, 30, 46);
    ctx.fillStyle = isRunning ? '#607d8b' : '#3d5060';
    ctx.font = 'bold 5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('→', 62, 46);
    ctx.fillStyle = isRunning ? '#69f0ae' : '#546e7a';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${vOut.toFixed(2)}V`, 91, 46);

    // 8. Power LED
    ctx.fillStyle = powered ? '#00ff44' : '#1e3320';
    ctx.beginPath(); ctx.arc(8, 62, 2.4, 0, Math.PI * 2); ctx.fill();
    if (powered) {
      ctx.shadowColor = '#00ff44'; ctx.shadowBlur = 5; ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(7.2, 61.2, 0.9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = powered ? '#8be9a8' : '#5c7a66';
    ctx.font = '3px "JetBrains Mono", monospace'; ctx.textAlign = 'left';
    ctx.fillText('PWR', 14, 63);

    // 9. Bottom power header (VCC / GND)
    ctx.fillStyle = '#141416';
    drawRR(36, 58, 40, 5, 1.5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.fillStyle = '#a5d6a7'; ctx.font = 'bold 4px "JetBrains Mono", monospace'; ctx.textAlign = 'center';
    ctx.fillText('VCC', 44, 56);
    ctx.fillText('GND', 68, 56);
    [44, 68].forEach(px => {
      ctx.fillStyle = '#d4af37'; ctx.fillRect(px - 1.8, 60, 3.6, 3);
      const g = ctx.createLinearGradient(px - 0.9, 63, px + 0.9, 63);
      g.addColorStop(0, '#aaa'); g.addColorStop(0.5, '#fff'); g.addColorStop(1, '#666');
      ctx.fillStyle = g; ctx.fillRect(px - 0.9, 63, 1.8, 13);
    });

    if (inst.selected) drawSelectionRect(ctx, -4, -4, 128, 84);
    ctx.restore();
  }
});

class ItoV420maComponent extends Component {
  getPins() {
    return [
      { id: 'IIN+', label: 'IN+', type: PIN_TYPE.SIGNAL, x: 0, y: 32, side: 'left' },
      { id: 'IIN-', label: 'IN-', type: PIN_TYPE.SIGNAL, x: 0, y: 52, side: 'left' },
      { id: 'VOUT', label: 'VOUT', type: PIN_TYPE.ANALOG, x: 120, y: 42, side: 'right' },
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 44, y: 76, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 68, y: 76, side: 'bottom' },
    ];
  }

  update(canvas) {
    const rs = this.runtimeState;
    let mA = null;

    // 1. A transmitter wired onto the loop pins drives the current directly
    const tx = this._findTransmitter(canvas);
    if (tx) {
      mA = Number(tx.runtimeState && tx.runtimeState.current !== undefined ? tx.runtimeState.current : 12);
    }

    // 2. Loop voltage across the internal 250Ω shunt: 1V = 4mA … 5V = 20mA
    if (mA === null && this.engine && typeof this.engine.getVoltageAtPin === 'function') {
      const vIn = Number(this.engine.getVoltageAtPin(this.id, 'IIN+')) || 0;
      const vRet = Number(this.engine.getVoltageAtPin(this.id, 'IIN-')) || 0;
      const vLoop = vIn - vRet;
      if (vLoop > 0.05) mA = vLoop * 4;
    }

    // 3. Nothing drives the loop — the "Loop Current" slider is the source
    if (mA === null) {
      mA = Number(rs.loopCurrent !== undefined ? rs.loopCurrent : (this.props.loopCurrent ?? 12));
    } else {
      // Mirror the measured loop current onto the slider as a live gauge
      rs.loopCurrent = mA;
    }

    mA = Math.max(0, Math.min(30, mA));
    rs.loopMa = mA;
    rs.vOut = Math.max(0, Math.min(5, (mA - 4) * 5 / 16));
  }

  _findTransmitter(canvas) {
    const eng = this.engine;
    const comps = (canvas && canvas.components)
      || (window.CircuitCanvas && window.CircuitCanvas.components)
      || [];
    if (eng && typeof eng.getNetForPin === 'function') {
      const inNet = eng.getNetForPin(this.id, 'IIN+');
      if (inNet) {
        for (const c of comps) {
          if (c.type !== 'v_to_i_420ma') continue;
          const outNet = eng.getNetForPin(c.id, 'OUT+');
          if (outNet && outNet.id === inNet.id) return c;
        }
      }
    }
    for (const pinId of ['IIN+', 'IIN-']) {
      const hits = this.findConnected(pinId, 'v_to_i_420ma');
      if (hits.length) return hits[0];
    }
    return null;
  }
}
registerComponent('i_to_v_420ma', ItoV420maComponent);

/* ═══════════════════════ Shared Biometric Waveform Helpers ═══════════════════════ */

/**
 * Compute instantaneous photoplethysmogram (PPG) signal for pulse_sensor at simTimeMs.
 * Returns { signal (0..1023 ADC), beat (boolean), phase (0..1), bpm }.
 */
function computePulseSignal(inst, simTimeMs) {
  const rs = inst?.runtimeState || {};
  const pr = inst?.props || {};
  const finger = (rs.finger !== undefined ? rs.finger : (pr.finger ?? 1)) ? 1 : 0;
  const bpm = Math.max(30, Math.min(220, Number(rs.bpm !== undefined ? rs.bpm : (pr.bpm ?? 72)) || 72));
  if (!finger) {
    return { signal: 512, beat: false, phase: 0, bpm: 0, finger: 0 };
  }
  const periodMs = 60000 / bpm;
  const t = Number(simTimeMs) || 0;
  const phase = (((t % periodMs) + periodMs) % periodMs) / periodMs;
  const preDip = -65 * Math.exp(-Math.pow((phase - 0.06) / 0.032, 2));
  const systolic = 385 * Math.exp(-Math.pow((phase - 0.14) / 0.042, 2));
  const diastolic = 120 * Math.exp(-Math.pow((phase - 0.30) / 0.065, 2));
  const signal = Math.max(0, Math.min(1023, Math.round(505 + preDip + systolic + diastolic)));
  const beat = phase >= 0.09 && phase <= 0.21;
  return { signal, beat, phase, bpm, finger: 1 };
}

/**
 * Compute instantaneous Red & IR optical samples for MAX30100 / MAX30102 at simTimeMs.
 * Returns { ir, red, bpm, spo2, beat, finger, phase }.
 */
function computeOximeterSample(inst, simTimeMs) {
  const rs = inst?.runtimeState || {};
  const pr = inst?.props || {};
  const finger = (rs.finger !== undefined ? rs.finger : (pr.finger ?? 1)) ? 1 : 0;
  const bpm = Math.max(30, Math.min(220, Number(rs.bpm !== undefined ? rs.bpm : (pr.bpm ?? 75)) || 75));
  const spo2 = Math.max(50, Math.min(100, Number(rs.spo2 !== undefined ? rs.spo2 : (pr.spo2 ?? 98)) || 98));
  if (!finger) {
    return { ir: 1200, red: 1000, bpm: 0, spo2: 0, beat: false, finger: 0, phase: 0 };
  }
  const periodMs = 60000 / bpm;
  const t = Number(simTimeMs) || 0;
  const phase = (((t % periodMs) + periodMs) % periodMs) / periodMs;
  const systolic = Math.exp(-Math.pow((phase - 0.15) / 0.045, 2));
  const diastolic = 0.32 * Math.exp(-Math.pow((phase - 0.32) / 0.07, 2));
  const pulseNorm = systolic + diastolic;
  const irDc = 58000;
  const redDc = 54000;
  const irAc = 11500 * pulseNorm;
  // Beer-Lambert calibration: R = (110 - SpO2) / 25
  const rRatio = Math.max(0.4, (110 - spo2) / 25);
  const redAc = (redDc / irDc) * rRatio * irAc;
  const ir = Math.round(irDc + irAc);
  const red = Math.round(redDc + redAc);
  const beat = phase >= 0.10 && phase <= 0.22;
  return { ir, red, bpm, spo2, beat, finger: 1, phase };
}

window.ArduSimSensors = Object.assign(window.ArduSimSensors || {}, {
  computePulseSignal,
  computeOximeterSample,
});

/* ═══════════════════════ MQ-Series Gas Sensors (MQ-3, MQ-7, MQ-135) ═══════════════════════ */

class MQGasComponent extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 90, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 25.5, y: 90, side: 'bottom' },
      { id: 'D0', label: 'D0', type: PIN_TYPE.DIGITAL, x: 42.5, y: 90, side: 'bottom' },
      { id: 'A0', label: 'A0', type: PIN_TYPE.ANALOG, x: 59.5, y: 90, side: 'bottom' },
    ];
  }
  update() {
    const sim = window.ArduinoSim;
    const gasLevel = Number(this.runtimeState?.gasLevel ?? this.props?.gasLevel ?? 0);
    const threshold = Number(this.runtimeState?.threshold ?? this.props?.threshold ?? 500);
    this.runtimeState.gasLevel = gasLevel;
    this.runtimeState.d0High = gasLevel > threshold ? 1 : 0;
    if (!sim || !sim.pinStates) return;

    const a0Pin = this.getConnectedPinNum('A0');
    if (a0Pin !== null) sim.pinStates[`pin_${a0Pin}`] = gasLevel;

    const d0Pin = this.getConnectedPinNum('D0');
    if (d0Pin !== null) sim.pinStates[`pin_${d0Pin}`] = gasLevel > threshold ? 1 : 0;
  }
}

/**
 * Register an MQ-series gas sensor module sharing standard 17px pitch & LM393 comparator visuals.
 */
function defineMQGasSensor(cfg) {
  const {
    id,
    name,
    icon,
    desc,
    shortLabel,
    subtitle,
    gasesLabel,
    unitLabel,
    formatValue,
    defaultGas = 100,
    defaultThreshold = 450,
    pcbStops,
    pcbStroke,
    coreColor = '#8d6e63',
    coreActive = '#ff7043',
  } = cfg;

  defComp({
    id,
    name,
    category: 'Sensors',
    icon,
    desc,
    width: 68,
    height: 90,
    defaultProps: { gasLevel: defaultGas, threshold: defaultThreshold },
    interactive: [
      { field: 'gasLevel', label: 'Gas', min: 0, max: 1023, step: 1, unit: '' },
      { field: 'threshold', label: 'Thresh', min: 0, max: 1023, step: 1, unit: '' },
    ],
    pins: [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 90, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 25.5, y: 90, side: 'bottom' },
      { id: 'D0', label: 'D0', type: PIN_TYPE.DIGITAL, x: 42.5, y: 90, side: 'bottom' },
      { id: 'A0', label: 'A0', type: PIN_TYPE.ANALOG, x: 59.5, y: 90, side: 'bottom' },
    ],
    draw(ctx, inst, sim) {
      const { x, y } = inst;
      const gasLevel = Number(inst.runtimeState?.gasLevel ?? inst.props?.gasLevel ?? defaultGas);
      const threshold = Number(inst.runtimeState?.threshold ?? inst.props?.threshold ?? defaultThreshold);
      const isAbove = gasLevel > threshold;
      const isRunning = !!(sim && sim.isRunning);

      ctx.save();
      ctx.translate(x, y);

      const drawRR = (rx, ry, rw, rh, rad) => {
        ctx.beginPath();
        if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
        else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
        else ctx.rect(rx, ry, rw, rh);
      };

      // 1. PCB Body
      const pcbGrad = ctx.createLinearGradient(0, 0, 68, 74);
      pcbGrad.addColorStop(0, pcbStops[0]);
      pcbGrad.addColorStop(0.5, pcbStops[1]);
      pcbGrad.addColorStop(1, pcbStops[2]);
      ctx.fillStyle = pcbGrad;
      drawRR(0, 0, 68, 74, 4);
      ctx.fill();
      ctx.strokeStyle = pcbStroke;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.lineWidth = 0.5;
      drawRR(2, 2, 64, 70, 3);
      ctx.stroke();

      // Corner mounting holes
      [[5, 5], [63, 5]].forEach(([hx, hy]) => {
        ctx.fillStyle = '#060e1c';
        ctx.beginPath(); ctx.arc(hx, hy, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#c5a059'; ctx.lineWidth = 0.8; ctx.stroke();
      });

      // 2. Sensing Metal Mesh Can
      const cx = 34, cy = 20;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.arc(cx + 1, cy + 1, 15, 0, Math.PI * 2); ctx.fill();

      const canGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 15);
      canGrad.addColorStop(0, '#eceff1');
      canGrad.addColorStop(0.4, '#cfd8dc');
      canGrad.addColorStop(0.8, '#90a4ae');
      canGrad.addColorStop(1, '#546e7a');
      ctx.fillStyle = canGrad;
      ctx.beginPath(); ctx.arc(cx, cy, 13.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#455a64'; ctx.lineWidth = 0.9; ctx.stroke();

      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, 10.5, 0, Math.PI * 2); ctx.clip();
      ctx.strokeStyle = 'rgba(180, 195, 210, 0.45)';
      ctx.lineWidth = 0.5;
      for (let i = -12; i <= 12; i += 3) {
        ctx.beginPath(); ctx.moveTo(cx + i - 12, cy - 12); ctx.lineTo(cx + i + 12, cy + 12); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(cx + i + 12, cy - 12); ctx.lineTo(cx + i - 12, cy + 12); ctx.stroke();
      }
      ctx.fillStyle = isAbove ? coreActive : coreColor;
      ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      if (isAbove && isRunning) {
        ctx.save();
        ctx.shadowColor = coreActive;
        ctx.shadowBlur = 9;
        ctx.strokeStyle = coreActive;
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 4px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(shortLabel, cx, cy + 1.5);

      // 3. LM393 Comparator & LEDs
      ctx.fillStyle = '#181818';
      drawRR(6, 37, 16, 8, 1); ctx.fill();
      ctx.fillStyle = '#777';
      ctx.font = '2.5px monospace';
      ctx.fillText('LM393', 14, 42);

      // PWR LED + D0 LED
      ctx.fillStyle = isRunning ? '#00ff66' : '#1b3a24';
      ctx.beginPath(); ctx.arc(54, 38, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isAbove ? '#ff3333' : '#441111';
      ctx.beginPath(); ctx.arc(54, 46, 2, 0, Math.PI * 2); ctx.fill();

      // 4. Silkscreen Labels
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 4.2px "JetBrains Mono", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(subtitle, 34, 42);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '2.8px monospace';
      ctx.fillText(gasesLabel, 34, 49);

      // 5. Gas Level HUD
      ctx.fillStyle = '#050e1a';
      drawRR(4, 53, 60, 14, 2); ctx.fill();
      ctx.strokeStyle = isRunning ? 'rgba(0, 229, 255, 0.35)' : 'rgba(60, 80, 100, 0.5)';
      ctx.lineWidth = 0.6; ctx.stroke();

      const barX = 8, barY = 56, barW = 52, barH = 3.5;
      ctx.fillStyle = '#152232';
      drawRR(barX, barY, barW, barH, barH / 2); ctx.fill();
      const pct = Math.max(0, Math.min(1, gasLevel / 1023));
      if (pct > 0.01) {
        ctx.fillStyle = pct > 0.6 ? '#ff5722' : pct > 0.3 ? '#ff9800' : '#4caf50';
        drawRR(barX, barY, Math.max(barH, pct * barW), barH, barH / 2); ctx.fill();
      }

      const dispVal = typeof formatValue === 'function' ? formatValue(gasLevel) : String(gasLevel);
      ctx.fillStyle = isRunning ? '#00e5ff' : '#78909c';
      ctx.font = 'bold 4.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${dispVal} ${unitLabel}`, 7, 65);

      ctx.fillStyle = isAbove ? '#ff5722' : '#66bb6a';
      ctx.textAlign = 'right';
      ctx.fillText(isAbove ? 'ALERT' : 'SAFE', 61, 65);

      // 6. 17px Pitch Pin Headers
      const pinXs = [8.5, 25.5, 42.5, 59.5];
      const pinLabels = ['VCC', 'GND', 'D0', 'A0'];
      ctx.fillStyle = '#111';
      drawRR(3, 74, 62, 4, 1); ctx.fill();
      pinXs.forEach((px, i) => {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 3.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pinLabels[i], px, 72);
        ctx.fillStyle = '#d4af37';
        ctx.fillRect(px - 1.5, 74.5, 3, 2.5);
        ctx.fillStyle = '#cfd8dc';
        ctx.fillRect(px - 0.9, 77, 1.8, 13);
      });

      if (inst.selected && typeof drawSelectionRect === 'function') {
        drawSelectionRect(ctx, -4, -4, 76, 98);
      }
      ctx.restore();
    },
  });

  registerComponent(id, MQGasComponent);
}

defineMQGasSensor({
  id: 'mq3_gas',
  name: 'MQ-3 Alcohol Gas Sensor',
  icon: '🧪',
  desc: 'MQ-3 alcohol, ethanol, and benzene vapor sensor module with analog (A0) and LM393 comparator digital (D0) output.',
  shortLabel: 'MQ-3',
  subtitle: 'MQ-3 ALCOHOL',
  gasesLabel: 'EtOH BENZENE VAPOR',
  unitLabel: 'mg/L',
  formatValue: (raw) => ((raw / 1023) * 10.0).toFixed(2),
  defaultGas: 120,
  defaultThreshold: 450,
  pcbStops: ['#4a0e1a', '#6b1426', '#330812'],
  pcbStroke: '#9c243c',
  coreColor: '#8d6e63',
  coreActive: '#ff4081',
});

defineMQGasSensor({
  id: 'mq7_gas',
  name: 'MQ-7 CO Gas Sensor',
  icon: '⚠️',
  desc: 'MQ-7 Carbon Monoxide (CO) gas sensor module (20–2000 ppm) with analog (A0) and LM393 comparator digital (D0) output.',
  shortLabel: 'MQ-7',
  subtitle: 'MQ-7 CO SENSOR',
  gasesLabel: 'CARBON MONOXIDE',
  unitLabel: 'ppm',
  formatValue: (raw) => String(Math.round(20 + (raw / 1023) * 1980)),
  defaultGas: 80,
  defaultThreshold: 400,
  pcbStops: ['#3d2308', '#5c360c', '#291704'],
  pcbStroke: '#a66316',
  coreColor: '#8d6e63',
  coreActive: '#ffab00',
});

defineMQGasSensor({
  id: 'mq135_gas',
  name: 'MQ-135 Air Quality Sensor',
  icon: '🌬️',
  desc: 'MQ-135 hazardous gas and air quality sensor (NH3, NOx, CO2, benzene, smoke) with analog (A0) and digital (D0) output.',
  shortLabel: 'MQ-135',
  subtitle: 'MQ-135 AIR QUAL',
  gasesLabel: 'NH3 NOx CO2 SMOKE',
  unitLabel: 'AQI',
  formatValue: (raw) => String(Math.round((raw / 1023) * 500)),
  defaultGas: 150,
  defaultThreshold: 500,
  pcbStops: ['#07332c', '#0d4f44', '#04211c'],
  pcbStroke: '#1a8573',
  coreColor: '#8d6e63',
  coreActive: '#00e5ff',
});

/* ═══════════════════════ CCS811 Digital I2C Gas Sensor (0x5A) ═══════════════════════ */

defComp({
  id: 'ccs811',
  name: 'CCS811 Air Quality Gas Sensor',
  category: 'Sensors',
  icon: '🫧',
  desc: 'CCS811 digital I2C (0x5A) metal-oxide gas sensor measuring equivalent CO2 (400–8192 ppm) and TVOC (0–1187 ppb).',
  width: 85,
  height: 78,
  defaultProps: { eco2: 450, tvoc: 15 },
  interactive: [
    { field: 'eco2', label: 'eCO2', min: 400, max: 8192, step: 10, unit: ' ppm' },
    { field: 'tvoc', label: 'TVOC', min: 0, max: 1187, step: 5, unit: ' ppb' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 78, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 25.5, y: 78, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 42.5, y: 78, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 59.5, y: 78, side: 'bottom' },
    { id: 'WAK', label: 'WAK', type: PIN_TYPE.DIGITAL, x: 76.5, y: 78, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const eco2 = Math.round(Number(inst.runtimeState?.eco2 ?? inst.props?.eco2 ?? 450));
    const tvoc = Math.round(Number(inst.runtimeState?.tvoc ?? inst.props?.tvoc ?? 15));
    const isRunning = !!(sim && sim.isRunning);

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    const pcbGrad = ctx.createLinearGradient(0, 0, 85, 62);
    pcbGrad.addColorStop(0, '#3a1464');
    pcbGrad.addColorStop(0.5, '#4e1d85');
    pcbGrad.addColorStop(1, '#280d47');
    ctx.fillStyle = pcbGrad;
    drawRR(0, 0, 85, 62, 4);
    ctx.fill();
    ctx.strokeStyle = '#7e43c2';
    ctx.lineWidth = 1;
    ctx.stroke();

    [[5, 5], [80, 5]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#0a0812';
      ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 0.7; ctx.stroke();
    });

    // CCS811 metallic LGA-10 package with gas aperture
    ctx.fillStyle = '#cfd8dc';
    drawRR(30, 8, 25, 18, 2); ctx.fill();
    ctx.strokeStyle = '#90a4ae'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.fillStyle = '#263238';
    drawRR(37, 13, 11, 5, 1); ctx.fill();
    ctx.fillStyle = '#455a64';
    ctx.font = 'bold 4.2px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CCS811', 42.5, 24);

    // Status LED
    ctx.fillStyle = isRunning ? '#00e676' : '#1b3b28';
    ctx.beginPath(); ctx.arc(72, 16, 2, 0, Math.PI * 2); ctx.fill();

    // Live eCO2 / TVOC HUD
    ctx.fillStyle = '#080c16';
    drawRR(5, 30, 75, 22, 2.5); ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(0, 229, 255, 0.4)' : 'rgba(80, 90, 110, 0.4)';
    ctx.lineWidth = 0.7; ctx.stroke();

    const co2Color = eco2 > 2000 ? '#ff5252' : eco2 > 1000 ? '#ffab40' : '#69f0ae';
    ctx.fillStyle = isRunning ? co2Color : '#78909c';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`CO2: ${eco2} ppm`, 9, 40);

    ctx.fillStyle = isRunning ? '#00e5ff' : '#607d8b';
    ctx.font = 'bold 5.5px "JetBrains Mono", monospace';
    ctx.fillText(`TVOC: ${tvoc} ppb`, 9, 49);

    // Pins (17px pitch)
    const pinXs = [8.5, 25.5, 42.5, 59.5, 76.5];
    const pinLabels = ['VCC', 'GND', 'SCL', 'SDA', 'WAK'];
    ctx.fillStyle = '#111';
    drawRR(3, 62, 79, 4, 1); ctx.fill();
    pinXs.forEach((px, i) => {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 3.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pinLabels[i], px, 60);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 62.5, 3, 2.5);
      ctx.fillStyle = '#cfd8dc';
      ctx.fillRect(px - 0.9, 65, 1.8, 13);
    });

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -4, -4, 93, 86);
    }
    ctx.restore();
  },
});

class CCS811Component extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 78, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 25.5, y: 78, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 42.5, y: 78, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 59.5, y: 78, side: 'bottom' },
      { id: 'WAK', label: 'WAK', type: PIN_TYPE.DIGITAL, x: 76.5, y: 78, side: 'bottom' },
    ];
  }
  update() {
    this.runtimeState.eco2 = Number(this.runtimeState.eco2 ?? this.props.eco2 ?? 450);
    this.runtimeState.tvoc = Number(this.runtimeState.tvoc ?? this.props.tvoc ?? 15);
  }
}
registerComponent('ccs811', CCS811Component);

/* ═══════════════════════ Heart Beat / Pulse Sensor (PPG) ═══════════════════════ */

defComp({
  id: 'pulse_sensor',
  name: 'Heartbeat / Pulse Sensor',
  category: 'Sensors',
  icon: '💓',
  desc: 'Optical PPG heartbeat sensor module (PulseSensor). Outputs a real-time analog pulse waveform on SIG synced to BPM.',
  width: 68,
  height: 88,
  defaultProps: { bpm: 72, finger: 1 },
  interactive: [
    { field: 'bpm', label: 'Heart Rate', min: 40, max: 200, step: 1, unit: ' BPM' },
    { field: 'finger', label: 'Finger', type: 'toggle', min: 0, max: 1, step: 1 },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 17, y: 88, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 34, y: 88, side: 'bottom' },
    { id: 'SIG', label: 'SIG', type: PIN_TYPE.ANALOG, x: 51, y: 88, side: 'bottom' },
  ],
  step(inst, sim) {
    const t = sim ? (sim.simTime || 0) : 0;
    const sample = computePulseSignal(inst, t);
    if (!inst.runtimeState) inst.runtimeState = {};
    inst.runtimeState.signal = sample.signal;
    inst.runtimeState.beat = sample.beat;
    inst.runtimeState.phase = sample.phase;
    if (sim && sim.isRunning && sim.pinStates) {
      const canvas = window.CircuitCanvas;
      const sigPin = canvas && canvas._getConnectedPinNum ? canvas._getConnectedPinNum(inst.id, 'SIG') : null;
      if (sigPin !== null) sim.pinStates[`pin_${sigPin}`] = sample.signal;
    }
  },
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const isRunning = !!(sim && sim.isRunning);
    const sample = computePulseSignal(inst, isRunning ? (sim.simTime || 0) : 0);
    const finger = sample.finger === 1;
    const beat = isRunning && finger && sample.beat;

    ctx.save();
    ctx.translate(x, y);

    const drawRR = (rx, ry, rw, rh, rad) => {
      ctx.beginPath();
      if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
      else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
      else ctx.rect(rx, ry, rw, rh);
    };

    // 1. Carrier PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, 68, 72);
    pcbGrad.addColorStop(0, '#1c1f2b');
    pcbGrad.addColorStop(1, '#0e1017');
    ctx.fillStyle = pcbGrad;
    drawRR(2, 2, 64, 70, 6);
    ctx.fill();
    ctx.strokeStyle = '#3a4258';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 2. Circular PulseSensor Disc
    const cx = 34, cy = 24;
    ctx.fillStyle = '#0b0d12';
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = beat ? '#ff4081' : '#546e7a';
    ctx.lineWidth = beat ? 1.5 : 0.9;
    ctx.stroke();

    // Heart silkscreen + optical LED
    ctx.fillStyle = beat ? '#ff4081' : (finger ? '#d81b60' : '#4a1428');
    ctx.beginPath();
    ctx.moveTo(cx, cy + 7);
    ctx.bezierCurveTo(cx - 10, cy, cx - 10, cy - 8, cx, cy - 3);
    ctx.bezierCurveTo(cx + 10, cy - 8, cx + 10, cy, cx, cy + 7);
    ctx.fill();

    // Green optical LED window
    ctx.fillStyle = isRunning ? (beat ? '#69f0ae' : '#00c853') : '#1b5e20';
    ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fill();
    if (isRunning && beat) {
      ctx.save();
      ctx.shadowColor = '#00e676';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.restore();
    }

    // 3. BPM & Waveform HUD
    ctx.fillStyle = '#050912';
    drawRR(5, 45, 58, 20, 2.5); ctx.fill();
    ctx.strokeStyle = isRunning ? 'rgba(255, 64, 129, 0.45)' : 'rgba(60, 70, 90, 0.4)';
    ctx.lineWidth = 0.7; ctx.stroke();

    // Mini PPG waveform trace
    ctx.strokeStyle = isRunning && finger ? '#00e676' : '#37474f';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i <= 26; i++) {
      const px = 7 + i;
      const p = ((i / 26) + (sample.phase || 0)) % 1;
      const sy = Math.exp(-Math.pow((p - 0.5) / 0.09, 2)) * 7;
      const py = 61 - (finger ? sy : 0);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    ctx.fillStyle = isRunning && finger ? '#ff4081' : '#78909c';
    ctx.font = 'bold 6.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(finger ? `${sample.bpm} BPM` : 'NO FGR', 60, 56);

    // 4. 17px Pitch Pin Headers
    const pinXs = [17, 34, 51];
    const pinLabels = ['VCC', 'GND', 'SIG'];
    ctx.fillStyle = '#111';
    drawRR(10, 72, 48, 4, 1); ctx.fill();
    pinXs.forEach((px, i) => {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 3.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pinLabels[i], px, 70);
      ctx.fillStyle = '#d4af37';
      ctx.fillRect(px - 1.5, 72.5, 3, 2.5);
      ctx.fillStyle = '#cfd8dc';
      ctx.fillRect(px - 0.9, 75, 1.8, 13);
    });

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -2, -2, 72, 92);
    }
    ctx.restore();
  },
});

class PulseSensorComponent extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 17, y: 88, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 34, y: 88, side: 'bottom' },
      { id: 'SIG', label: 'SIG', type: PIN_TYPE.ANALOG, x: 51, y: 88, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    const sample = computePulseSignal(this.inst, sim ? (sim.simTime || 0) : 0);
    this.runtimeState.signal = sample.signal;
    this.runtimeState.beat = sample.beat;
    if (!sim || !sim.pinStates) return;
    const sigPin = this.getConnectedPinNum('SIG');
    if (sigPin !== null) sim.pinStates[`pin_${sigPin}`] = sample.signal;
  }
}
registerComponent('pulse_sensor', PulseSensorComponent);

/* ═══════════════════════ Oximeter Sensors (MAX30102 & MAX30100) ═══════════════════════ */

class OximeterComponent extends Component {
  getPins() {
    return [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 84, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 25.5, y: 84, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 42.5, y: 84, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 59.5, y: 84, side: 'bottom' },
      { id: 'INT', label: 'INT', type: PIN_TYPE.DIGITAL, x: 76.5, y: 84, side: 'bottom' },
    ];
  }
  update(canvas) {
    const sim = this.getSim(canvas);
    const sample = computeOximeterSample(this.inst, sim ? (sim.simTime || 0) : 0);
    this.runtimeState.ir = sample.ir;
    this.runtimeState.red = sample.red;
    this.runtimeState.beat = sample.beat;
    if (!sim || !sim.pinStates) return;
    const intPin = this.getConnectedPinNum('INT');
    if (intPin !== null) sim.pinStates[`pin_${intPin}`] = sample.beat ? 0 : 1; // active-low INT
  }
}

/**
 * Register a MAX3010x I2C Pulse Oximeter & Heart Rate sensor component.
 */
function defineOximeterSensor(cfg) {
  const { id, name, desc, chipLabel, defaultSpo2, defaultBpm, pcbStops, pcbStroke } = cfg;

  defComp({
    id,
    name,
    category: 'Sensors',
    icon: '🩸',
    desc,
    width: 85,
    height: 84,
    defaultProps: { spo2: defaultSpo2, bpm: defaultBpm, finger: 1 },
    interactive: [
      { field: 'spo2', label: 'SpO2', min: 70, max: 100, step: 1, unit: '%' },
      { field: 'bpm', label: 'BPM', min: 40, max: 200, step: 1, unit: ' BPM' },
      { field: 'finger', label: 'Finger', type: 'toggle', min: 0, max: 1, step: 1 },
    ],
    pins: [
      { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 84, side: 'bottom' },
      { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 25.5, y: 84, side: 'bottom' },
      { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 42.5, y: 84, side: 'bottom' },
      { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 59.5, y: 84, side: 'bottom' },
      { id: 'INT', label: 'INT', type: PIN_TYPE.DIGITAL, x: 76.5, y: 84, side: 'bottom' },
    ],
    step(inst, sim) {
      const sample = computeOximeterSample(inst, sim ? (sim.simTime || 0) : 0);
      if (!inst.runtimeState) inst.runtimeState = {};
      inst.runtimeState.ir = sample.ir;
      inst.runtimeState.red = sample.red;
      inst.runtimeState.beat = sample.beat;
    },
    draw(ctx, inst, sim) {
      const { x, y } = inst;
      const isRunning = !!(sim && sim.isRunning);
      const sample = computeOximeterSample(inst, isRunning ? (sim.simTime || 0) : 0);
      const finger = sample.finger === 1;
      const beat = isRunning && finger && sample.beat;

      ctx.save();
      ctx.translate(x, y);

      const drawRR = (rx, ry, rw, rh, rad) => {
        ctx.beginPath();
        if (typeof roundRect === 'function') roundRect(ctx, rx, ry, rw, rh, rad);
        else if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, rad);
        else ctx.rect(rx, ry, rw, rh);
      };

      // 1. Breakout PCB
      const pcbGrad = ctx.createLinearGradient(0, 0, 85, 68);
      pcbGrad.addColorStop(0, pcbStops[0]);
      pcbGrad.addColorStop(0.5, pcbStops[1]);
      pcbGrad.addColorStop(1, pcbStops[2]);
      ctx.fillStyle = pcbGrad;
      drawRR(0, 0, 85, 68, 4);
      ctx.fill();
      ctx.strokeStyle = pcbStroke;
      ctx.lineWidth = 1;
      ctx.stroke();

      [[5, 5], [80, 5]].forEach(([hx, hy]) => {
        ctx.fillStyle = '#08080c';
        ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 0.7; ctx.stroke();
      });

      // 2. Optical Oximeter IC (Glass Window + Dual Red/IR LEDs)
      ctx.fillStyle = '#14161c';
      drawRR(26, 6, 33, 20, 2); ctx.fill();
      ctx.strokeStyle = '#546e7a'; ctx.lineWidth = 0.8; ctx.stroke();

      // Photodiode + Red/IR LED emitter cavities
      ctx.fillStyle = '#263238';
      drawRR(29, 9, 12, 14, 1); ctx.fill(); // Photodiode
      ctx.fillStyle = isRunning ? (beat ? '#ff1744' : '#c62828') : '#4a1218';
      drawRR(44, 9, 12, 14, 1); ctx.fill(); // Red + IR Emitter
      if (isRunning && finger) {
        ctx.save();
        ctx.shadowColor = '#ff1744';
        ctx.shadowBlur = beat ? 10 : 4;
        ctx.fillStyle = beat ? '#ff8a80' : '#ff5252';
        ctx.beginPath(); ctx.arc(50, 16, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 4.2px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(chipLabel, 42.5, 33);

      // 3. SpO2 & HR Telemetry HUD
      ctx.fillStyle = '#050a14';
      drawRR(5, 36, 75, 22, 2.5); ctx.fill();
      ctx.strokeStyle = isRunning ? 'rgba(255, 82, 82, 0.45)' : 'rgba(60, 70, 90, 0.4)';
      ctx.lineWidth = 0.7; ctx.stroke();

      if (finger) {
        ctx.fillStyle = isRunning ? '#00e5ff' : '#78909c';
        ctx.font = 'bold 6px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`SpO2: ${sample.spo2}%`, 9, 46);
        ctx.fillStyle = isRunning ? '#ff5252' : '#78909c';
        ctx.fillText(`HR:   ${sample.bpm} BPM`, 9, 55);
      } else {
        ctx.fillStyle = '#ff9800';
        ctx.font = 'bold 6px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('NO FINGER', 42.5, 50);
      }

      // 4. 17px Pitch Pin Headers
      const pinXs = [8.5, 25.5, 42.5, 59.5, 76.5];
      const pinLabels = ['VCC', 'GND', 'SCL', 'SDA', 'INT'];
      ctx.fillStyle = '#111';
      drawRR(3, 68, 79, 4, 1); ctx.fill();
      pinXs.forEach((px, i) => {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 3.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pinLabels[i], px, 66);
        ctx.fillStyle = '#d4af37';
        ctx.fillRect(px - 1.5, 68.5, 3, 2.5);
        ctx.fillStyle = '#cfd8dc';
        ctx.fillRect(px - 0.9, 71, 1.8, 13);
      });

      if (inst.selected && typeof drawSelectionRect === 'function') {
        drawSelectionRect(ctx, -4, -4, 93, 92);
      }
      ctx.restore();
    },
  });

  registerComponent(id, OximeterComponent);
}

defineOximeterSensor({
  id: 'max30102',
  name: 'MAX30102 Pulse Oximeter',
  desc: 'MAX30102 I2C (0x57) pulse oximeter and heart-rate sensor with Red/IR optical LEDs and FIFO/SpO2 algorithm support.',
  chipLabel: 'MAX30102',
  defaultSpo2: 98,
  defaultBpm: 75,
  pcbStops: ['#6d0d1a', '#8e1425', '#420710'],
  pcbStroke: '#c62828',
});

defineOximeterSensor({
  id: 'max30100',
  name: 'MAX30100 Pulse Oximeter',
  desc: 'MAX30100 I2C (0x57) integrated pulse oximetry and heart-rate monitor sensor module.',
  chipLabel: 'MAX30100',
  defaultSpo2: 97,
  defaultBpm: 72,
  pcbStops: ['#2c1559', '#3f207d', '#1c0c3b'],
  pcbStroke: '#7e57c2',
});

/* ═══════════════════════ DHT22 / AM2302 Precision Temp & Humidity Sensor ═══════════════════════ */
defComp({
  id: 'dht22',
  name: 'DHT22 Sensor (AM2302)',
  category: 'Sensors',
  icon: '🌡️',
  desc: 'High-precision digital temperature (-40°C..80°C) and humidity (0–100%) sensor with 0.1 resolution',
  width: 68,
  height: 88,
  defaultProps: { temperature: 24.5, humidity: 62.0 },
  interactive: [
    { field: 'temperature', label: 'Temp', min: -40, max: 80, step: 0.5, unit: '°C' },
    { field: 'humidity', label: 'Hum', min: 0, max: 100, step: 0.5, unit: '%' },
  ],
  pins: [
    { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 8.5, y: 88, side: 'bottom' },
    { id: 'data', label: 'DAT', type: PIN_TYPE.DIGITAL, x: 25.5, y: 88, side: 'bottom' },
    { id: 'nc', label: 'NC', type: PIN_TYPE.SIGNAL, x: 42.5, y: 88, side: 'bottom' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 59.5, y: 88, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const rawT = (inst.runtimeState && inst.runtimeState.temperature !== undefined)
      ? inst.runtimeState.temperature : (inst.props?.temperature ?? 24.5);
    const rawH = (inst.runtimeState && inst.runtimeState.humidity !== undefined)
      ? inst.runtimeState.humidity : (inst.props?.humidity ?? 62.0);
    const temp = Number(rawT).toFixed(1);
    const hum = Number(rawH).toFixed(1);

    ctx.save();
    ctx.translate(x, y);

    // Outer white AM2302 casing
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 3, 2, 62, 68, 5);
    ctx.fill();

    const bodyGrad = ctx.createLinearGradient(3, 2, 65, 70);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.6, '#f1f5f9');
    bodyGrad.addColorStop(1, '#dbeafe');
    ctx.fillStyle = bodyGrad;
    roundRect(ctx, 4, 3, 60, 66, 4);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Mounting screw hole at top
    ctx.fillStyle = '#64748b';
    ctx.beginPath(); ctx.arc(34, 7.5, 2.2, 0, Math.PI * 2); ctx.fill();

    // White lattice vents
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 4; col++) {
        const vx = 9 + col * 13;
        const vy = 12 + row * 7;
        ctx.fillStyle = '#94a3b8';
        roundRect(ctx, vx, vy, 9, 4.5, 1);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 6.5px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DHT22 AM2302', 34, 31);

    // Live contrast display window
    ctx.fillStyle = '#09111e';
    roundRect(ctx, 7, 34, 54, 26, 3);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = '#fb923c';
    ctx.font = 'bold 5.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('T:', 11, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${temp}°C`, 57, 44.5);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(11, 47.5); ctx.lineTo(57, 47.5); ctx.stroke();

    ctx.fillStyle = '#22d3ee';
    ctx.font = 'bold 5.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('H:', 11, 56);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${hum}%`, 57, 56.5);

    const pinDefs = [
      { id: 'vcc', label: 'VCC', x: 8.5 },
      { id: 'data', label: 'DAT', x: 25.5 },
      { id: 'nc', label: 'NC', x: 42.5 },
      { id: 'gnd', label: 'GND', x: 59.5 },
    ];
    ctx.fillStyle = '#334155';
    ctx.fillRect(4, 65, 60, 4);
    pinDefs.forEach(p => {
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 4.2px "JetBrains Mono", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, 68.5);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(p.x - 2, 69, 4, 3);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(p.x - 1.2, 72, 2.4, 16);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 74, 94);
    ctx.restore();
  }
});

/* ═══════════════════════ Capacitive Soil Moisture Sensor v1.2 ═══════════════════════ */
defComp({
  id: 'soil_moisture',
  name: 'Soil Moisture Sensor',
  category: 'Sensors',
  icon: '🌱',
  desc: 'Capacitive Soil Moisture Sensor v1.2 with analog moisture readout (AOUT) and comparator alert (DOUT)',
  width: 64,
  height: 100,
  defaultProps: { moisture: 42, dryThreshold: 30 },
  interactive: [
    { field: 'moisture', label: 'Moisture', min: 0, max: 100, step: 1, unit: '%' },
    { field: 'dryThreshold', label: 'Dry Alert', min: 5, max: 95, step: 5, unit: '%' },
  ],
  pins: [
    { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 10, y: 0, side: 'top' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 24, y: 0, side: 'top' },
    { id: 'aout', label: 'AOUT', type: PIN_TYPE.ANALOG, x: 39, y: 0, side: 'top' },
    { id: 'dout', label: 'DOUT', type: PIN_TYPE.DIGITAL, x: 54, y: 0, side: 'top' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const moisture = Math.max(0, Math.min(100, Number(inst.runtimeState?.moisture ?? inst.props?.moisture ?? 42)));
    const dryThreshold = Math.max(5, Math.min(95, Number(inst.runtimeState?.dryThreshold ?? inst.props?.dryThreshold ?? 30)));
    const isDry = moisture < dryThreshold;
    const isRunning = !!(sim && sim.isRunning !== false);

    ctx.save();
    ctx.translate(x, y);

    // Metallic top header pins
    const pinDefs = [
      { label: 'VCC', x: 10 },
      { label: 'GND', x: 24 },
      { label: 'AO', x: 39 },
      { label: 'DO', x: 54 },
    ];
    pinDefs.forEach(p => {
      ctx.fillStyle = '#cfd8dc';
      ctx.fillRect(p.x - 1, 0, 2, 10);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(p.x - 2, 9, 4, 3);
    });

    // Top electronics PCB head
    const headGrad = ctx.createLinearGradient(2, 12, 62, 48);
    headGrad.addColorStop(0, '#18222f');
    headGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = headGrad;
    roundRect(ctx, 2, 12, 60, 36, 4);
    ctx.fill();
    ctx.strokeStyle = isDry ? '#f59e0b' : '#22c55e';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Pin silkscreen
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    pinDefs.forEach(p => ctx.fillText(p.label, p.x, 18));

    // SMT 555 / Comparator IC & status LEDs
    ctx.fillStyle = '#090d14';
    ctx.fillRect(22, 22, 14, 10);
    ctx.fillStyle = isRunning ? '#22c55e' : '#14532d';
    ctx.beginPath(); ctx.arc(11, 27, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isDry ? '#ef4444' : '#450a0a';
    ctx.beginPath(); ctx.arc(51, 27, 2.2, 0, Math.PI * 2); ctx.fill();

    // Moisture telemetry window
    ctx.fillStyle = '#060c14';
    roundRect(ctx, 6, 34, 52, 12, 2);
    ctx.fill();
    ctx.fillStyle = isDry ? '#fbbf24' : '#38bdf8';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(moisture)}% ${isDry ? 'DRY' : 'WET'}`, 32, 42.5);

    // Capacitive probe prongs / blade pointing down
    ctx.fillStyle = '#111827';
    roundRect(ctx, 14, 48, 36, 48, 6);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Gold capacitive sense strips + live water moisture column
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(19, 52, 3, 38);
    ctx.fillRect(42, 52, 3, 38);

    const fillH = Math.round((moisture / 100) * 38);
    if (fillH > 0) {
      const waterGrad = ctx.createLinearGradient(0, 90 - fillH, 0, 90);
      waterGrad.addColorStop(0, '#38bdf8');
      waterGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = waterGrad;
      roundRect(ctx, 25, 90 - fillH, 14, fillH, 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 4.5px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SOIL v1.2', 32, 95);

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 70, 106);
    ctx.restore();
  }
});

/* ═══════════════════════ 1. TDS / Water Quality Sensor Probe ═══════════════════════ */
defComp({
  id: 'tds_sensor',
  name: 'TDS Water Quality Sensor',
  category: 'Sensors',
  icon: '💧',
  desc: 'Total Dissolved Solids (TDS) water quality meter probe (0–1000 ppm) with analog output (AOUT) and temperature compensation',
  width: 72,
  height: 100,
  defaultProps: { tds: 280, waterTemp: 25 },
  interactive: [
    { field: 'tds', label: 'TDS', min: 0, max: 1000, step: 10, unit: 'ppm' },
    { field: 'waterTemp', label: 'Temp', min: 0, max: 60, step: 1, unit: '°C' },
  ],
  pins: [
    { id: 'vcc', label: 'VCC', type: PIN_TYPE.POWER, x: 14, y: 0, side: 'top' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 36, y: 0, side: 'top' },
    { id: 'aout', label: 'AOUT', type: PIN_TYPE.ANALOG, x: 58, y: 0, side: 'top' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const tds = Math.max(0, Math.min(1000, Number(inst.runtimeState?.tds ?? inst.props?.tds ?? 280)));
    const wTemp = Number(inst.runtimeState?.waterTemp ?? inst.props?.waterTemp ?? 25);
    const isRunning = !!(sim && sim.isRunning !== false);
    const qualityCol = tds < 300 ? '#22c55e' : (tds < 600 ? '#fbbf24' : '#ef4444');
    const qualityTxt = tds < 300 ? 'PURE' : (tds < 600 ? 'FAIR' : 'HARD');

    ctx.save();
    ctx.translate(x, y);

    // Top 3-pin header
    const pinDefs = [{ label: 'VCC', x: 14 }, { label: 'GND', x: 36 }, { label: 'AO', x: 58 }];
    pinDefs.forEach(p => {
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(p.x - 1, 0, 2, 10);
      ctx.fillStyle = '#1e293b'; ctx.fillRect(p.x - 2, 9, 4, 3);
    });

    // Dark emerald/teal interface board
    const pcbGrad = ctx.createLinearGradient(2, 12, 70, 56);
    pcbGrad.addColorStop(0, '#0f3f3c');
    pcbGrad.addColorStop(1, '#082524');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 2, 12, 68, 44, 4);
    ctx.fill();
    ctx.strokeStyle = qualityCol;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    pinDefs.forEach(p => ctx.fillText(p.label, p.x, 18));

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 5.5px "JetBrains Mono", sans-serif';
    ctx.fillText('TDS METER', 36, 26);

    // Telemetry window
    ctx.fillStyle = '#050b14';
    roundRect(ctx, 6, 29, 60, 22, 2.5);
    ctx.fill();
    ctx.fillStyle = isRunning ? qualityCol : '#94a3b8';
    ctx.font = 'bold 8.5px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(tds)} ppm`, 36, 40);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 5.5px "JetBrains Mono", monospace';
    ctx.fillText(`${qualityTxt} · ${Math.round(wTemp)}°C`, 36, 48);

    // Twin waterproof stainless probe rods
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 20, 56, 32, 12, 3);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 25, 68, 5, 29, 2);
    ctx.fill();
    roundRect(ctx, 42, 68, 5, 29, 2);
    ctx.fill();

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 78, 106);
    ctx.restore();
  }
});

/* ═══════════════════════ 2. Sound / Microphone Sensor (KY-037 / MAX4466) ═══════════════════════ */
defComp({
  id: 'sound_sensor',
  name: 'Sound / Microphone Sensor (KY-037)',
  category: 'Sensors',
  icon: '🎙️',
  desc: 'High-sensitivity condenser microphone module with analog audio envelope (A0) and threshold trigger (D0)',
  width: 72,
  height: 88,
  defaultProps: { soundLevel: 320, threshold: 550 },
  interactive: [
    { field: 'soundLevel', label: 'Sound', min: 0, max: 1023, step: 10, unit: '' },
    { field: 'threshold', label: 'Thresh', min: 50, max: 950, step: 25, unit: '' },
  ],
  pins: [
    { id: 'A0', label: 'A0', type: PIN_TYPE.ANALOG, x: 10.5, y: 88, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 27.5, y: 88, side: 'bottom' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 44.5, y: 88, side: 'bottom' },
    { id: 'D0', label: 'D0', type: PIN_TYPE.DIGITAL, x: 61.5, y: 88, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const soundLevel = Math.max(0, Math.min(1023, Number(inst.runtimeState?.soundLevel ?? inst.props?.soundLevel ?? 320)));
    const threshold = Math.max(50, Math.min(950, Number(inst.runtimeState?.threshold ?? inst.props?.threshold ?? 550)));
    const triggered = soundLevel > threshold;
    const isRunning = !!(sim && sim.isRunning !== false);

    ctx.save();
    ctx.translate(x, y);

    // Classic Red KY-037 PCB
    const pcbGrad = ctx.createLinearGradient(2, 16, 70, 74);
    pcbGrad.addColorStop(0, '#991b1b');
    pcbGrad.addColorStop(1, '#450a0a');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 2, 16, 68, 58, 4);
    ctx.fill();
    ctx.strokeStyle = triggered ? '#fbbf24' : '#dc2626';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Electret condenser mic capsule at top
    ctx.fillStyle = '#cbd5e1';
    roundRect(ctx, 24, 2, 24, 16, 3);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath(); ctx.arc(36, 9, 5, 0, Math.PI * 2); ctx.fill();

    // Blue trimpot + LEDs
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 8, 22, 14, 14, 2);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath(); ctx.arc(15, 29, 4, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = isRunning ? '#22c55e' : '#14532d';
    ctx.beginPath(); ctx.arc(54, 25, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = triggered ? '#fbbf24' : '#422006';
    ctx.beginPath(); ctx.arc(62, 25, 2.3, 0, Math.PI * 2); ctx.fill();

    // Sound level meter + dB estimate
    const db = Math.round(35 + (soundLevel / 1023) * 65);
    ctx.fillStyle = '#070b12';
    roundRect(ctx, 6, 40, 60, 22, 2.5);
    ctx.fill();

    const fillW = Math.round((soundLevel / 1023) * 52);
    ctx.fillStyle = triggered ? '#f97316' : '#38bdf8';
    ctx.fillRect(10, 44, fillW, 4);

    ctx.fillStyle = triggered ? '#fcd34d' : '#f1f5f9';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${db} dB (${Math.round(soundLevel)})`, 36, 58);

    // Bottom 17px pitch header pins
    const pinDefs = [{ label: 'A0', x: 10.5 }, { label: 'G', x: 27.5 }, { label: '+', x: 44.5 }, { label: 'D0', x: 61.5 }];
    ctx.fillStyle = '#111827';
    ctx.fillRect(6, 72, 60, 3);
    ctx.font = 'bold 4px "JetBrains Mono", monospace';
    pinDefs.forEach(p => {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(p.label, p.x, 70);
      ctx.fillStyle = '#cfd8dc';
      ctx.fillRect(p.x - 1, 75, 2, 13);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 78, 94);
    ctx.restore();
  }
});

/* ═══════════════════════ 3. TCS34725 RGB Color Sensor (I2C 0x29) ═══════════════════════ */
defComp({
  id: 'tcs34725',
  name: 'TCS34725 RGB Color Sensor (I2C)',
  category: 'Sensors',
  icon: '🎨',
  desc: 'Digital I2C (0x29) RGBC color & lux sensor with IR filter, warm white illuminator LED, and live color swatch',
  width: 90,
  height: 84,
  defaultProps: { red: 210, green: 90, blue: 45, clear: 520, ledOn: 1 },
  interactive: [
    { field: 'red', label: 'Red', min: 0, max: 255, step: 5, unit: '' },
    { field: 'green', label: 'Green', min: 0, max: 255, step: 5, unit: '' },
    { field: 'blue', label: 'Blue', min: 0, max: 255, step: 5, unit: '' },
    { field: 'ledOn', label: 'Illum LED', min: 0, max: 1, step: 1, unit: '' },
  ],
  pins: [
    { id: 'VIN', label: 'VIN', type: PIN_TYPE.POWER, x: 11, y: 84, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 28, y: 84, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 45, y: 84, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 62, y: 84, side: 'bottom' },
    { id: 'LED', label: 'LED', type: PIN_TYPE.DIGITAL, x: 79, y: 84, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const r = Math.max(0, Math.min(255, Math.round(Number(inst.runtimeState?.red ?? inst.props?.red ?? 210))));
    const g = Math.max(0, Math.min(255, Math.round(Number(inst.runtimeState?.green ?? inst.props?.green ?? 90))));
    const b = Math.max(0, Math.min(255, Math.round(Number(inst.runtimeState?.blue ?? inst.props?.blue ?? 45))));
    const ledOn = Boolean(inst.runtimeState?.ledOn ?? inst.props?.ledOn ?? 1);
    const isRunning = !!(sim && sim.isRunning !== false);

    ctx.save();
    ctx.translate(x, y);

    // Classic purple/violet breakout PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, 90, 68);
    pcbGrad.addColorStop(0, '#311b92');
    pcbGrad.addColorStop(0.6, '#4527a0');
    pcbGrad.addColorStop(1, '#1a237e');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 2, 2, 86, 66, 4);
    ctx.fill();
    ctx.strokeStyle = '#7c4dff';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Mounting holes
    [[7, 7], [83, 7]].forEach(([hx, hy]) => {
      ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(hx, hy, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 0.7; ctx.stroke();
    });

    // Optical RGB photodiode IC + Warm White Illuminator LED
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 22, 8, 22, 16, 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 0.7; ctx.stroke();
    // Tiny R/G/B/C sub-cells inside optical window
    ctx.fillStyle = '#ef4444'; ctx.fillRect(25, 11, 4, 4);
    ctx.fillStyle = '#22c55e'; ctx.fillRect(30, 11, 4, 4);
    ctx.fillStyle = '#3b82f6'; ctx.fillRect(35, 11, 4, 4);
    ctx.fillStyle = '#e2e8f0'; ctx.fillRect(25, 16, 14, 4);

    // Warm white LED
    if (isRunning && ledOn) {
      ctx.save();
      ctx.shadowColor = '#fff8dc';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath(); ctx.arc(58, 16, 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#fef08a';
      ctx.beginPath(); ctx.arc(58, 16, 3.5, 0, Math.PI * 2); ctx.fill();
    }

    // Silkscreen & Live Color Sample Swatch
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 5.5px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TCS34725 RGB', 45, 33);

    ctx.fillStyle = '#070b12';
    roundRect(ctx, 7, 36, 76, 20, 3);
    ctx.fill();
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    roundRect(ctx, 10, 39, 14, 14, 2.5);
    ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.6; ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 6.8px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`R:${r} G:${g}`, 28, 45);
    ctx.fillText(`B:${b}`, 28, 53);

    // Pins at 17px pitch
    const pinDefs = [
      { label: 'VIN', x: 11 }, { label: 'GND', x: 28 }, { label: 'SCL', x: 45 },
      { label: 'SDA', x: 62 }, { label: 'LED', x: 79 },
    ];
    ctx.fillStyle = '#111827'; ctx.fillRect(5, 68, 80, 3);
    ctx.font = 'bold 3.8px monospace'; ctx.textAlign = 'center';
    pinDefs.forEach(p => {
      ctx.fillStyle = '#f1f5f9'; ctx.fillText(p.label, p.x, 65.5);
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(p.x - 1, 71, 2, 13);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 96, 90);
    ctx.restore();
  }
});

/* ═══════════════════════ 4. Hall Effect Magnetic Sensor (A3144 / KY-003) ═══════════════════════ */
defComp({
  id: 'hall_sensor',
  name: 'Hall Effect Magnetic Sensor',
  category: 'Sensors',
  icon: '🧲',
  desc: 'A3144 / KY-003 digital magnetic proximity Hall-effect switch module with Gauss sensitivity threshold',
  width: 70,
  height: 84,
  defaultProps: { gauss: 0, threshold: 120, magnet: 0 },
  interactive: [
    { field: 'magnet', label: 'Magnet', min: 0, max: 1, step: 1, unit: '' },
    { field: 'gauss', label: 'Field', min: -500, max: 500, step: 25, unit: 'G' },
    { field: 'threshold', label: 'Thresh', min: 50, max: 400, step: 25, unit: 'G' },
  ],
  pins: [
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 15, y: 84, side: 'bottom' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 35, y: 84, side: 'bottom' },
    { id: 'DO', label: 'DO', type: PIN_TYPE.DIGITAL, x: 55, y: 84, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const gauss = Number(inst.runtimeState?.gauss ?? inst.props?.gauss ?? 0);
    const threshold = Number(inst.runtimeState?.threshold ?? inst.props?.threshold ?? 120);
    const magnetFlag = Boolean(inst.runtimeState?.magnet ?? inst.props?.magnet ?? 0);
    const detected = magnetFlag || Math.abs(gauss) >= threshold;
    const isRunning = !!(sim && sim.isRunning !== false);

    ctx.save();
    ctx.translate(x, y);

    // Matte black KY-003 PCB
    ctx.fillStyle = '#18181b';
    roundRect(ctx, 4, 14, 62, 56, 4);
    ctx.fill();
    ctx.strokeStyle = detected ? '#38bdf8' : '#3f3f46';
    ctx.lineWidth = detected ? 1.4 : 1;
    ctx.stroke();

    // TO-92 Hall sensor element sticking out top
    ctx.fillStyle = '#71717a';
    ctx.fillRect(26, 9, 2, 7);
    ctx.fillRect(34, 9, 2, 7);
    ctx.fillRect(42, 9, 2, 7);
    ctx.fillStyle = '#09090b';
    roundRect(ctx, 23, 2, 24, 9, 2);
    ctx.fill();

    // Animated magnetic field flux arcs when active
    if (detected) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(35, 6, 12, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(35, 6, 16, Math.PI, 0); ctx.stroke();
    }

    // Status LEDs
    ctx.fillStyle = isRunning ? '#22c55e' : '#14532d';
    ctx.beginPath(); ctx.arc(14, 24, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = detected ? '#38bdf8' : '#1e293b';
    ctx.beginPath(); ctx.arc(56, 24, 2.5, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#e4e4e7';
    ctx.font = 'bold 5.5px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('A3144 HALL', 35, 32);

    ctx.fillStyle = '#09090b';
    roundRect(ctx, 8, 37, 54, 19, 2.5);
    ctx.fill();
    ctx.fillStyle = detected ? '#38bdf8' : '#9ca3af';
    ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
    ctx.fillText(detected ? 'MAGNET!' : `${Math.round(gauss)} G`, 35, 49.5);

    // Pins
    const pinDefs = [{ label: '−', x: 15 }, { label: '+', x: 35 }, { label: 'S', x: 55 }];
    ctx.fillStyle = '#09090b'; ctx.fillRect(10, 68, 50, 3);
    ctx.font = 'bold 4.5px monospace';
    pinDefs.forEach(p => {
      ctx.fillStyle = '#e2e8f0'; ctx.fillText(p.label, p.x, 65.5);
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(p.x - 1, 71, 2, 13);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 76, 90);
    ctx.restore();
  }
});

/* ═══════════════════════ 5. Capacitive Touch Sensor (TTP223) ═══════════════════════ */
defComp({
  id: 'ttp223_touch',
  name: 'Capacitive Touch Sensor (TTP223)',
  category: 'Sensors',
  icon: '👆',
  desc: 'TTP223 capacitive finger-touch pad module — click pad or toggle slider with momentary/latch modes',
  width: 70,
  height: 84,
  defaultProps: { touched: 0, latchMode: 0 },
  interactive: [
    { field: 'touched', label: 'Touch', min: 0, max: 1, step: 1, unit: '' },
    { field: 'latchMode', label: 'Latch', min: 0, max: 1, step: 1, unit: '' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 15, y: 84, side: 'bottom' },
    { id: 'SIG', label: 'I/O', type: PIN_TYPE.DIGITAL, x: 35, y: 84, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 55, y: 84, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const touched = Boolean(inst.runtimeState?.touched ?? inst.props?.touched ?? 0);
    const latch = Boolean(inst.runtimeState?.latchMode ?? inst.props?.latchMode ?? 0);

    ctx.save();
    ctx.translate(x, y);

    // Classic Red/Blue TTP223 PCB
    const pcbGrad = ctx.createLinearGradient(4, 4, 66, 70);
    pcbGrad.addColorStop(0, '#b91c1c');
    pcbGrad.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 4, 4, 62, 66, 4);
    ctx.fill();
    ctx.strokeStyle = touched ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = touched ? 1.5 : 1;
    ctx.stroke();

    // Touch indicator LED
    if (touched) {
      ctx.save();
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#ff8a80';
      ctx.beginPath(); ctx.arc(57, 12, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = '#450a0a';
      ctx.beginPath(); ctx.arc(57, 12, 2.5, 0, Math.PI * 2); ctx.fill();
    }

    // Concentric capacitive touch bullseye pad
    ctx.fillStyle = touched ? 'rgba(56, 189, 248, 0.25)' : 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.arc(35, 32, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = touched ? '#38bdf8' : '#fca5a5';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(35, 32, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(35, 32, 10, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(35, 32, 4, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 5.5px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(touched ? 'TOUCHED' : (latch ? 'TTP223 (LATCH)' : 'TTP223 TOUCH'), 35, 58);

    // Pins
    const pinDefs = [{ label: 'VCC', x: 15 }, { label: 'I/O', x: 35 }, { label: 'GND', x: 55 }];
    ctx.fillStyle = '#111827'; ctx.fillRect(10, 68, 50, 3);
    ctx.font = 'bold 4px monospace';
    pinDefs.forEach(p => {
      ctx.fillStyle = '#f1f5f9'; ctx.fillText(p.label, p.x, 65.5);
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(p.x - 1, 71, 2, 13);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 76, 90);
    ctx.restore();
  }
});

/* ═══════════════════════ 6. ACS712 Hall Current Sensor (5A / 20A / 30A) ═══════════════════════ */
defComp({
  id: 'acs712',
  name: 'ACS712 Hall Current Sensor',
  category: 'Sensors',
  icon: '⚡',
  desc: 'Bi-directional Hall-effect series current sensor (5A / 20A / 30A) outputting 2.5V zero-midpoint proportional voltage on OUT',
  width: 82,
  height: 90,
  defaultProps: { rangeAmps: 5, currentA: 0, sensitivityMvA: 185 },
  interactive: [
    { field: 'currentA', label: 'Current', min: -30, max: 30, step: 0.1, unit: 'A' },
  ],
  properties: [
    { key: 'rangeAmps', label: 'Model Rating (5 / 20 / 30 A)', type: 'select', options: ['5', '20', '30'] },
    { key: 'currentA', label: 'Override Test Current (A)', type: 'number', min: -30, max: 30, step: 0.1 },
  ],
  pins: [
    { id: 'IP+', label: 'IP+', type: PIN_TYPE.SIGNAL, x: 24, y: 0, side: 'top' },
    { id: 'IP-', label: 'IP-', type: PIN_TYPE.SIGNAL, x: 58, y: 0, side: 'top' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 19, y: 90, side: 'bottom' },
    { id: 'OUT', label: 'OUT', type: PIN_TYPE.ANALOG, x: 41, y: 90, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 63, y: 90, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const range = Number(inst.props?.rangeAmps || 5);
    const rs = inst.runtimeState || {};
    const amps = rs.measuredCurrentA !== undefined
      ? Number(rs.measuredCurrentA)
      : Number(rs.currentA ?? inst.props?.currentA ?? 0);
    const sens = range === 30 ? 0.066 : (range === 20 ? 0.100 : 0.185);
    const vOut = Math.max(0, Math.min(5.0, 2.5 + amps * sens));
    const active = Math.abs(amps) > 0.02;

    ctx.save();
    ctx.translate(x, y);

    // Classic Sky-Blue ACS712 PCB
    const pcbGrad = ctx.createLinearGradient(2, 12, 80, 74);
    pcbGrad.addColorStop(0, '#0369a1');
    pcbGrad.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 2, 12, 78, 62, 4);
    ctx.fill();
    ctx.strokeStyle = active ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Top 2-pin green heavy-current screw terminal (IP+ / IP-)
    ctx.fillStyle = '#15803d';
    roundRect(ctx, 14, 2, 54, 16, 2);
    ctx.fill();
    ctx.strokeStyle = '#166534'; ctx.lineWidth = 0.8; ctx.stroke();
    [24, 58].forEach(px => {
      ctx.fillStyle = '#cfd8dc';
      ctx.beginPath(); ctx.arc(px, 8, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#64748b'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(px - 2.5, 8); ctx.lineTo(px + 2.5, 8); ctx.stroke();
    });

    // SOIC-8 Hall IC chip
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 30, 24, 22, 12, 1.5);
    ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 4.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`ACS712-${range}A`, 41, 21.5);

    // Live readout
    ctx.fillStyle = '#050b14';
    roundRect(ctx, 7, 39, 68, 22, 2.5);
    ctx.fill();
    ctx.fillStyle = active ? '#facc15' : '#cbd5e1';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.fillText(`${amps >= 0 ? '+' : ''}${amps.toFixed(2)} A`, 41, 49);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.fillText(`OUT: ${vOut.toFixed(2)}V`, 41, 58);

    // Bottom 3-pin header
    const pinDefs = [{ label: 'VCC', x: 19 }, { label: 'OUT', x: 41 }, { label: 'GND', x: 63 }];
    ctx.fillStyle = '#111827'; ctx.fillRect(12, 72, 58, 3);
    ctx.font = 'bold 4px monospace';
    pinDefs.forEach(p => {
      ctx.fillStyle = '#f1f5f9'; ctx.fillText(p.label, p.x, 70);
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(p.x - 1, 75, 2, 15);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 88, 96);
    ctx.restore();
  }
});

/* ═══════════════════════ 7. SW-420 Vibration & Tilt Sensor ═══════════════════════ */
defComp({
  id: 'vibration_sensor',
  name: 'SW-420 Vibration & Tilt Sensor',
  category: 'Sensors',
  icon: '📳',
  desc: 'SW-420 normally-closed vibration/shock comparator module with adjustable trigger sensitivity on DO',
  width: 70,
  height: 84,
  defaultProps: { vibration: 0, threshold: 40 },
  interactive: [
    { field: 'vibration', label: 'Shake', min: 0, max: 100, step: 5, unit: '%' },
    { field: 'threshold', label: 'Thresh', min: 10, max: 95, step: 5, unit: '%' },
  ],
  pins: [
    { id: 'DO', label: 'DO', type: PIN_TYPE.DIGITAL, x: 15, y: 84, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 35, y: 84, side: 'bottom' },
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 55, y: 84, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const vib = Math.max(0, Math.min(100, Number(inst.runtimeState?.vibration ?? inst.props?.vibration ?? 0)));
    const thresh = Math.max(10, Math.min(95, Number(inst.runtimeState?.threshold ?? inst.props?.threshold ?? 40)));
    const active = vib >= thresh;
    const isRunning = !!(sim && sim.isRunning !== false);

    ctx.save();
    ctx.translate(x, y);

    // Classic SW-420 Blue PCB
    const pcbGrad = ctx.createLinearGradient(4, 10, 66, 70);
    pcbGrad.addColorStop(0, '#1e40af');
    pcbGrad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 4, 12, 62, 58, 4);
    ctx.fill();
    ctx.strokeStyle = active ? '#f97316' : '#3b82f6';
    ctx.lineWidth = active ? 1.5 : 1;
    ctx.stroke();

    // Vibration capsule at top
    const jitter = active ? Math.sin(Date.now() * 0.05) * 1.5 : 0;
    ctx.fillStyle = '#0f172a';
    roundRect(ctx, 18 + jitter, 3, 34, 12, 4);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Blue trimpot + LEDs
    ctx.fillStyle = '#0284c7';
    roundRect(ctx, 10, 20, 13, 13, 2);
    ctx.fill();
    ctx.fillStyle = isRunning ? '#22c55e' : '#14532d';
    ctx.beginPath(); ctx.arc(54, 24, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = active ? '#ef4444' : '#450a0a';
    ctx.beginPath(); ctx.arc(60, 24, 2.3, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 5.5px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SW-420 VIB', 35, 39);

    ctx.fillStyle = '#070b12';
    roundRect(ctx, 8, 43, 54, 17, 2.5);
    ctx.fill();
    ctx.fillStyle = active ? '#fb923c' : '#94a3b8';
    ctx.font = 'bold 7px "JetBrains Mono", monospace';
    ctx.fillText(active ? `SHAKE ${Math.round(vib)}%` : `IDLE ${Math.round(vib)}%`, 35, 54.5);

    const pinDefs = [{ label: 'DO', x: 15 }, { label: 'GND', x: 35 }, { label: 'VCC', x: 55 }];
    ctx.fillStyle = '#111827'; ctx.fillRect(10, 68, 50, 3);
    ctx.font = 'bold 4px monospace';
    pinDefs.forEach(p => {
      ctx.fillStyle = '#f1f5f9'; ctx.fillText(p.label, p.x, 65.5);
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(p.x - 1, 71, 2, 13);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 76, 90);
    ctx.restore();
  }
});

/* ═══════════════════════ 8. 9-DOF IMU & Magnetometer (MPU-9250 / HMC5883L I2C) ═══════════════════════ */
defComp({
  id: 'mpu9250',
  name: 'MPU-9250 9-DOF IMU & Compass',
  category: 'Sensors',
  icon: '🧭',
  desc: '9-Axis I2C (0x68/0x0C) Accelerometer + Gyroscope + AK8963 Magnetometer compass heading sensor',
  width: 90,
  height: 88,
  defaultProps: { heading: 45, accelX: 0, accelY: 0, accelZ: 9.81, gyroZ: 0 },
  interactive: [
    { field: 'heading', label: 'Heading', min: 0, max: 359, step: 5, unit: '°' },
    { field: 'accelX', label: 'AccelX', min: -20, max: 20, step: 0.5, unit: 'm/s²' },
    { field: 'accelY', label: 'AccelY', min: -20, max: 20, step: 0.5, unit: 'm/s²' },
    { field: 'gyroZ', label: 'Yaw', min: -250, max: 250, step: 10, unit: '°/s' },
  ],
  pins: [
    { id: 'VCC', label: 'VCC', type: PIN_TYPE.POWER, x: 11, y: 88, side: 'bottom' },
    { id: 'GND', label: 'GND', type: PIN_TYPE.GND, x: 28, y: 88, side: 'bottom' },
    { id: 'SCL', label: 'SCL', type: PIN_TYPE.DIGITAL, x: 45, y: 88, side: 'bottom' },
    { id: 'SDA', label: 'SDA', type: PIN_TYPE.DIGITAL, x: 62, y: 88, side: 'bottom' },
    { id: 'INT', label: 'INT', type: PIN_TYPE.DIGITAL, x: 79, y: 88, side: 'bottom' },
  ],
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const heading = ((Number(inst.runtimeState?.heading ?? inst.props?.heading ?? 45) % 360) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirLabel = dirs[Math.round(heading / 45) % 8];

    ctx.save();
    ctx.translate(x, y);

    const pcbGrad = ctx.createLinearGradient(0, 0, 90, 72);
    pcbGrad.addColorStop(0, '#0f172a');
    pcbGrad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = pcbGrad;
    roundRect(ctx, 2, 2, 86, 70, 4);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Live Compass Dial on left
    ctx.fillStyle = '#050b14';
    ctx.beginPath(); ctx.arc(25, 29, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1; ctx.stroke();

    ctx.save();
    ctx.translate(25, 29);
    ctx.rotate((heading * Math.PI) / 180);
    // North Red tip
    ctx.fillStyle = '#ef4444';
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(-3.5, 0); ctx.lineTo(3.5, 0); ctx.closePath(); ctx.fill();
    // South Silver tail
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath(); ctx.moveTo(0, 13); ctx.lineTo(-3.5, 0); ctx.lineTo(3.5, 0); ctx.closePath(); ctx.fill();
    ctx.restore();

    // Right-side IMU readout
    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 5.5px "JetBrains Mono", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('MPU-9250', 47, 15);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 4.8px "JetBrains Mono", monospace';
    ctx.fillText('9-DOF IMU', 47, 23);

    ctx.fillStyle = '#050b14';
    roundRect(ctx, 46, 27, 38, 22, 2.5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(heading)}°`, 65, 37);
    ctx.fillStyle = '#4ade80';
    ctx.font = 'bold 6px "JetBrains Mono", monospace';
    ctx.fillText(dirLabel, 65, 46);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 4.5px "JetBrains Mono", monospace';
    ctx.fillText('MAG + ACC + GYR', 45, 58);

    const pinDefs = [
      { label: 'VCC', x: 11 }, { label: 'GND', x: 28 }, { label: 'SCL', x: 45 },
      { label: 'SDA', x: 62 }, { label: 'INT', x: 79 },
    ];
    ctx.fillStyle = '#111827'; ctx.fillRect(5, 71, 80, 3);
    ctx.font = 'bold 3.8px monospace';
    pinDefs.forEach(p => {
      ctx.fillStyle = '#f1f5f9'; ctx.fillText(p.label, p.x, 68.5);
      ctx.fillStyle = '#cfd8dc'; ctx.fillRect(p.x - 1, 74, 2, 14);
    });

    if (inst.selected) drawSelectionRect(ctx, -3, -3, 96, 94);
    ctx.restore();
  }
});
