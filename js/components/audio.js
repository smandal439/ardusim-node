'use strict';

defComp({
  id: 'max98357a',
  name: 'MAX98357A I2S Class-D Amp',
  category: 'audio',
  icon: '🔊',
  desc: '3.2W Monaural Class-D I2S Audio Amplifier with digital input, flexible gain control, dynamic BTL differential output, and shutdown mode.',

  width: 90,
  height: 110,

  defaultProps: {
    label: 'MAX98357A',
    gain: '12dB',           // '3dB', '6dB', '9dB', '12dB', '15dB'
    channel_mode: 'stereo_mix', // 'left', 'right', 'stereo_mix'
  },

  interactive: [
    {
      field: 'gain',
      label: 'Gain Select',
      type: 'select',
      options: [
        { value: '3dB', label: '3 dB' },
        { value: '6dB', label: '6 dB' },
        { value: '9dB', label: '9 dB' },
        { value: '12dB', label: '12 dB (Default)' },
        { value: '15dB', label: '15 dB' },
      ],
    },
    {
      field: 'channel_mode',
      label: 'Channel Mode',
      type: 'select',
      options: [
        { value: 'left', label: 'Left Channel' },
        { value: 'right', label: 'Right Channel' },
        { value: 'stereo_mix', label: 'Stereo Mix (L+R)/2' },
      ],
    },
  ],

  pins: [
    // Speaker Output Terminals (Top)
    { id: 'out_p', label: 'OUT+', type: PIN_TYPE.SIGNAL, x: 30, y: 0, side: 'top' },
    { id: 'out_n', label: 'OUT-', type: PIN_TYPE.SIGNAL, x: 60, y: 0, side: 'top' },

    // Digital & Power Header Pins (Bottom)
    { id: 'lrc', label: 'LRC', type: PIN_TYPE.SIGNAL, x: 12, y: 110, side: 'bottom' },
    { id: 'bclk', label: 'BCLK', type: PIN_TYPE.SIGNAL, x: 24, y: 110, side: 'bottom' },
    { id: 'din', label: 'DIN', type: PIN_TYPE.SIGNAL, x: 36, y: 110, side: 'bottom' },
    { id: 'gain', label: 'GAIN', type: PIN_TYPE.SIGNAL, x: 48, y: 110, side: 'bottom' },
    { id: 'sd', label: 'SD', type: PIN_TYPE.SIGNAL, x: 60, y: 110, side: 'bottom' },
    { id: 'gnd', label: 'GND', type: PIN_TYPE.GND, x: 72, y: 110, side: 'bottom' },
    { id: 'vin', label: 'VIN', type: PIN_TYPE.POWER, x: 84, y: 110, side: 'bottom' },
  ],

  /**
   * Internal Signal & Class-D Amplifier Engine
   */
  step(inst, sim) {
    if (!inst.runtimeState) {
      inst.runtimeState = { powered: false, active: false, outputV: 0, gainFactor: 4.0 };
    }

    const props = inst.props || {};
    const vVin = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'vin') : 0;
    const vGnd = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'gnd') : 0;
    const vSd = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'sd') : 0;
    const vDin = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'din') : 0;

    const vSupply = vVin - vGnd;
    const isPowered = vSupply >= 2.5 && vSupply <= 5.5;

    // SD mode: >1.4V enables amp, <0.16V disables/shutdown
    const isActive = isPowered && (vSd > 0.8 || vSd === 0);

    // Gain lookup
    const gainMap = { '3dB': 1.41, '6dB': 2.0, '9dB': 2.82, '12dB': 4.0, '15dB': 5.62 };
    const gainFactor = gainMap[props.gain] || 4.0;

    let outP = 0;
    let outN = 0;

    if (isActive) {
      // BTL Output centered around VDD / 2
      const centerV = vSupply / 2;
      const audioSignal = (vDin - 1.65);
      const amplified = Math.min(Math.max(audioSignal * (gainFactor / 4.0), -centerV), centerV);

      outP = centerV + amplified;
      outN = centerV - amplified;
    }

    inst.runtimeState.powered = isPowered;
    inst.runtimeState.active = isActive;
    inst.runtimeState.outputV = Math.abs(outP - outN);
    inst.runtimeState.gainFactor = gainFactor;

    if (sim && typeof sim.setPinVoltage === 'function') {
      sim.setPinVoltage(inst, 'out_p', outP);
      sim.setPinVoltage(inst, 'out_n', outN);
    }
  },

  /**
   * Component Render Pipeline
   */
  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const props = inst.props || {};
    const state = inst.runtimeState || { powered: false, active: false, outputV: 0 };
    const W = 90, H = 110;

    const drawRRect = (c, rx, ry, rw, rh, rad) => {
      if (typeof roundRect === 'function') { roundRect(c, rx, ry, rw, rh, rad); return; }
      c.beginPath();
      c.moveTo(rx + rad, ry);
      c.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      c.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      c.arcTo(rx, ry + rh, rx, ry, rad);
      c.arcTo(rx, ry, rx + rw, ry, rad);
      c.closePath();
    };

    ctx.save();
    ctx.translate(x, y);

    // ── 1. Breakout PCB (Purple Board Style) ──
    const pcbGrad = ctx.createLinearGradient(0, 0, W, H);
    pcbGrad.addColorStop(0, '#3b1d5a');
    pcbGrad.addColorStop(1, '#230f38');
    ctx.fillStyle = pcbGrad;
    drawRRect(ctx, 0, 0, W, H, 6);
    ctx.fill();

    // Silk Screen Outline
    ctx.strokeStyle = '#5c338e';
    ctx.lineWidth = 1.5;
    drawRRect(ctx, 2, 2, W - 4, H - 4, 5);
    ctx.stroke();

    // Plated Mounting Holes
    ctx.fillStyle = '#180a26';
    ctx.strokeStyle = '#c5a059';
    ctx.lineWidth = 1;
    [[6, 8], [W - 6, 8], [6, H - 18], [W - 6, H - 18]].forEach(([hx, hy]) => {
      ctx.beginPath(); ctx.arc(hx, hy, 3.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });

    // ── 2. Top Screw Terminal Block (Speaker Out) ──
    ctx.fillStyle = '#2d3748';
    drawRRect(ctx, 18, 2, 54, 20, 3);
    ctx.fill();

    // Screw Terminal Slots
    ctx.fillStyle = '#1a202c';
    ctx.fillRect(24, 6, 12, 12);
    ctx.fillRect(54, 6, 12, 12);

    // Gold Screws
    ctx.fillStyle = '#d4af37';
    ctx.beginPath(); ctx.arc(30, 12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(60, 12, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a6d1c'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(28, 12); ctx.lineTo(32, 12); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(58, 12); ctx.lineTo(62, 12); ctx.stroke();

    // Terminal Silk Labels
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('OUT+', 30, 30);
    ctx.fillText('OUT-', 60, 30);

    // ── 3. Central MAX98357A QFN IC Chip ──
    const chipX = 33, chipY = 44, chipS = 24;
    ctx.fillStyle = '#121316';
    drawRRect(ctx, chipX, chipY, chipS, chipS, 2);
    ctx.fill();
    ctx.strokeStyle = '#2c313a';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Pin 1 Dot
    ctx.fillStyle = '#666';
    ctx.beginPath(); ctx.arc(chipX + 4, chipY + 4, 1.2, 0, Math.PI * 2); ctx.fill();

    // Chip Markings
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '6px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MAX', chipX + 12, chipY + 11);
    ctx.fillText('98357', chipX + 12, chipY + 18);

    // QFN Side Pads
    ctx.fillStyle = '#cbd5e1';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(chipX - 2, chipY + 4 + i * 5, 2, 2.5);
      ctx.fillRect(chipX + chipS, chipY + 4 + i * 5, 2, 2.5);
      ctx.fillRect(chipX + 4 + i * 5, chipY - 2, 2.5, 2);
      ctx.fillRect(chipX + 4 + i * 5, chipY + chipS, 2.5, 2);
    }

    // ── 4. SMD Passive Components ──
    // Ferrite Beads
    ctx.fillStyle = '#334155';
    drawRRect(ctx, 22, 34, 6, 10, 1); ctx.fill();
    drawRRect(ctx, 62, 34, 6, 10, 1); ctx.fill();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(22, 34, 6, 2); ctx.fillRect(22, 42, 6, 2);
    ctx.fillRect(62, 34, 6, 2); ctx.fillRect(62, 42, 6, 2);

    // Capacitors
    ctx.fillStyle = '#b45309';
    drawRRect(ctx, 16, 52, 8, 4, 1); ctx.fill();
    drawRRect(ctx, 66, 52, 8, 4, 1); ctx.fill();

    // Power Indicator LED
    const isLit = state.powered && state.active;
    ctx.fillStyle = isLit ? '#22c55e' : '#334155';
    ctx.beginPath(); ctx.arc(14, 38, 2.5, 0, Math.PI * 2); ctx.fill();
    if (isLit) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.4)';
      ctx.beginPath(); ctx.arc(14, 38, 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '6px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('PWR', 20, 40);

    // ── 5. Silk Screen Branding ──
    ctx.fillStyle = '#e9d5ff';
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MAX98357A I2S', W / 2, 76);

    ctx.fillStyle = '#c084fc';
    ctx.font = '7px monospace';
    ctx.fillText(`GAIN: ${props.gain || '12dB'}`, W / 2, 86);

    // ── 6. Bottom Pins & Labels ──
    const pins = [
      { x: 12, label: 'LRC' },
      { x: 24, label: 'BCLK' },
      { x: 36, label: 'DIN' },
      { x: 48, label: 'GAIN' },
      { x: 60, label: 'SD' },
      { x: 72, label: 'GND' },
      { x: 84, label: 'VIN' },
    ];

    pins.forEach((p) => {
      ctx.fillStyle = '#180a26';
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, H - 10, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 6.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, H - 18);
    });

    // Selection Halo
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -3, -3, W + 6, H + 6);
    }

    ctx.restore();
  }
});

defComp({
  id: 'speaker_4ohm',
  name: 'Dynamic Loudspeaker',
  category: 'audio',
  icon: '🔊',
  desc: 'Dynamic electrodynamic speaker with differential BTL inputs, real-time physical cone excursion, RMS power calculation, and animated acoustic wave emission.',

  width: 100,
  height: 100,

  defaultProps: {
    label: 'SPEAKER',
    impedance: 4,      // 4Ω, 8Ω, or 16Ω
    power_rating: 3.0, // Maximum Rated Wattage (W)
  },

  pins: [
    { id: 'pos', label: '+', type: PIN_TYPE.SIGNAL, x: 35, y: 100, side: 'bottom' },
    { id: 'neg', label: '-', type: PIN_TYPE.SIGNAL, x: 65, y: 100, side: 'bottom' },
  ],

  step(inst, sim) {
    if (!inst.runtimeState) {
      inst.runtimeState = { vDiff: 0, vRms: 0, power: 0, excursion: 0 };
    }

    const props = inst.props || {};
    const R = Number(props.impedance) || 4;

    const vPos = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'pos') : 0;
    const vNeg = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'neg') : 0;

    const vDiff = vPos - vNeg;
    const absV = Math.abs(vDiff);

    const prevRms = inst.runtimeState.vRms || 0;
    const targetRms = absV / Math.SQRT2;
    const vRms = prevRms + (targetRms - prevRms) * 0.25;

    const power = (vRms * vRms) / R;

    inst.runtimeState.vDiff = vDiff;
    inst.runtimeState.vRms = vRms;
    inst.runtimeState.power = power;
    inst.runtimeState.excursion = Math.min(Math.max(vDiff / 5.0, -1.0), 1.0);
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const props = inst.props || {};
    const state = inst.runtimeState || { vDiff: 0, vRms: 0, power: 0, excursion: 0 };
    const t = sim && typeof sim.time === 'number' ? sim.time : performance.now() / 1000;
    const W = 100, H = 100;

    const drawRRect = (c, rx, ry, rw, rh, rad) => {
      if (typeof roundRect === 'function') { roundRect(c, rx, ry, rw, rh, rad); return; }
      c.beginPath();
      c.moveTo(rx + rad, ry);
      c.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      c.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      c.arcTo(rx, ry + rh, rx, ry, rad);
      c.arcTo(rx, ry, rx + rw, ry, rad);
      c.closePath();
    };

    ctx.save();
    ctx.translate(x, y);

    const cx = 50, cy = 42;
    const outerR = 36;
    const exc = state.excursion || 0;
    const powerW = state.power || 0;
    const isActive = powerW > 0.005 || Math.abs(state.vDiff) > 0.02;

    // ── 1. Acoustic Sound Waves (Expanding Ripple Effect) ──
    if (isActive) {
      const wavePhase = (t * 7) % 1;
      const numWaves = 3;

      for (let i = 0; i < numWaves; i++) {
        const waveProgress = (wavePhase + i / numWaves) % 1;
        const rWave = outerR + waveProgress * 20;
        const alpha = (1 - waveProgress) * Math.min(powerW * 1.8, 0.75);

        ctx.strokeStyle = `rgba(0, 240, 255, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, rWave, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // ── 2. Metallic Chassis Basket Outer Rim ──
    const frameGrad = ctx.createRadialGradient(cx - 5, cy - 5, outerR - 10, cx, cy, outerR + 4);
    frameGrad.addColorStop(0, '#3a3f4d');
    frameGrad.addColorStop(0.7, '#1f232c');
    frameGrad.addColorStop(1, '#111318');

    ctx.fillStyle = frameGrad;
    ctx.beginPath(); ctx.arc(cx, cy, outerR + 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0b0c0f'; ctx.lineWidth = 2; ctx.stroke();

    // Screw Mounting Holes
    ctx.fillStyle = '#08090c';
    const holeDist = outerR + 1;
    [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].forEach(ang => {
      const hx = cx + Math.cos(ang) * holeDist;
      const hy = cy + Math.sin(ang) * holeDist;
      ctx.beginPath(); ctx.arc(hx, hy, 2, 0, Math.PI * 2); ctx.fill();
    });

    // ── 3. Flexible Rubber Surround Ring ──
    const surroundR = outerR - 2;
    const surroundGrad = ctx.createRadialGradient(cx, cy, surroundR - 8, cx, cy, surroundR);
    surroundGrad.addColorStop(0, '#1c1f26');
    surroundGrad.addColorStop(0.5, '#343a47');
    surroundGrad.addColorStop(1, '#15171d');

    ctx.fillStyle = surroundGrad;
    ctx.beginPath(); ctx.arc(cx, cy, surroundR, 0, Math.PI * 2); ctx.fill();

    // ── 4. Polypropylene Cone (Excursion Motion Scaling) ──
    const coneRadius = Math.max(surroundR - 7 + exc * 1.5, 12);
    const coneGrad = ctx.createRadialGradient(cx + exc * 2, cy + exc * 2, 4, cx, cy, coneRadius);
    coneGrad.addColorStop(0, '#2d3340');
    coneGrad.addColorStop(0.8, '#181b22');
    coneGrad.addColorStop(1, '#0e1014');

    ctx.fillStyle = coneGrad;
    ctx.beginPath(); ctx.arc(cx, cy, coneRadius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#282e3a'; ctx.lineWidth = 1; ctx.stroke();

    // Concentric Texture Ridges
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(cx, cy, coneRadius * 0.7, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, coneRadius * 0.45, 0, Math.PI * 2); ctx.stroke();

    // ── 5. Dust Cap (Center Dome) ──
    const capR = Math.max(10 + exc * 0.8, 6);
    const capGrad = ctx.createRadialGradient(cx - capR * 0.3, cy - capR * 0.3, 1, cx, cy, capR);
    capGrad.addColorStop(0, '#4a5366');
    capGrad.addColorStop(0.6, '#1a1d26');
    capGrad.addColorStop(1, '#090a0d');

    ctx.fillStyle = capGrad;
    ctx.beginPath(); ctx.arc(cx, cy, capR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#12141a'; ctx.lineWidth = 0.8; ctx.stroke();

    // ── 6. Bottom Terminal Block & Flexible Lead Wires ──
    ctx.fillStyle = '#1c2029';
    drawRRect(ctx, 20, 82, 60, 12, 3);
    ctx.fill();
    ctx.strokeStyle = '#2e3545'; ctx.lineWidth = 1; ctx.stroke();

    // Braided Tinsel Wires
    ctx.strokeStyle = '#a0aab8';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(35, 82); ctx.quadraticCurveTo(38, 68, cx - 12, cy + 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(65, 82); ctx.quadraticCurveTo(62, 68, cx + 12, cy + 18); ctx.stroke();

    // Solder Terminal Labels
    ctx.fillStyle = '#ff5555';
    ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('+', 35, 91);
    ctx.fillStyle = '#8a99ad';
    ctx.fillText('-', 65, 91);

    // ── 7. Telemetry & Specs Display ──
    const imp = props.impedance || 4;
    ctx.fillStyle = isActive ? '#00f0ff' : '#64748b';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';

    if (isActive) {
      const pDisp = powerW >= 1 ? `${powerW.toFixed(1)}W` : `${(powerW * 1000).toFixed(0)}mW`;
      ctx.fillText(`${imp}Ω | ${pDisp}`, cx, 12);
    } else {
      ctx.fillText(`${imp}Ω / ${props.power_rating || 3}W`, cx, 12);
    }

    // Selection Halo
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -3, -3, W + 6, H + 6);
    }

    ctx.restore();
  }
});

const _dfplayerPlayers = new Map();

const _DFPLAYER_DEMO_MELODIES = [
  // Track 1: Upbeat Major Arpeggio
  {
    wave: 'triangle',
    notes: [
      [523.25, 180], [659.25, 180], [783.99, 180], [1046.5, 260],
      [783.99, 180], [659.25, 180], [698.46, 180], [880.0, 260],
      [783.99, 180], [659.25, 180], [587.33, 180], [783.99, 260],
      [659.25, 180], [587.33, 180], [523.25, 360], [0, 120],
    ],
  },
  // Track 2: Warm A-Minor Progression
  {
    wave: 'sine',
    notes: [
      [440.0, 220], [523.25, 220], [659.25, 220], [880.0, 320],
      [783.99, 220], [659.25, 220], [587.33, 220], [659.25, 320],
      [349.23, 220], [440.0, 220], [523.25, 220], [698.46, 320],
      [659.25, 220], [587.33, 220], [493.88, 340], [0, 140],
    ],
  },
  // Track 3: Pentatonic Chimes
  {
    wave: 'sine',
    notes: [
      [587.33, 200], [659.25, 200], [783.99, 200], [880.0, 280],
      [987.77, 200], [1174.66, 320], [987.77, 200], [880.0, 280],
      [783.99, 200], [659.25, 200], [587.33, 280], [783.99, 200],
      [659.25, 200], [587.33, 360], [0, 140],
    ],
  },
  // Track 4: Retro 8-Bit Chiptune
  {
    wave: 'square',
    notes: [
      [659.25, 130], [659.25, 130], [0, 110], [659.25, 130],
      [0, 110], [523.25, 130], [659.25, 220], [783.99, 260],
      [0, 140], [392.0, 260], [0, 140], [523.25, 200],
      [392.0, 200], [329.63, 220], [440.0, 180], [493.88, 180],
      [466.16, 140], [440.0, 240],
    ],
  },
  // Track 5: Calm Ambient Bell Loop
  {
    wave: 'triangle',
    notes: [
      [349.23, 280], [440.0, 280], [523.25, 280], [659.25, 380],
      [587.33, 280], [440.0, 280], [392.0, 280], [523.25, 380],
      [349.23, 280], [523.25, 280], [493.88, 280], [440.0, 420],
      [0, 160],
    ],
  },
  // Track 6: Energetic Groove Riff
  {
    wave: 'sawtooth',
    notes: [
      [261.63, 160], [392.0, 160], [466.16, 160], [523.25, 220],
      [622.25, 180], [523.25, 160], [466.16, 160], [392.0, 220],
      [349.23, 160], [440.0, 160], [523.25, 160], [622.25, 220],
      [587.33, 180], [466.16, 180], [392.0, 300], [0, 100],
    ],
  },
];

function _getDFPlayerAudioPlayer(inst) {
  let player = _dfplayerPlayers.get(inst.id);
  if (!player) {
    player = {
      id: inst.id,
      playToken: 0,
      ctx: null,
      gainNode: null,
      eqNode: null,
      analyser: null,
      analyserBuf: null,
      bufferSource: null,
      htmlAudio: null,
      blobUrl: null,
      synthTimer: null,
      synthOscs: new Set(),
      synthNoteAmp: 0,
      synthStep: 0,
      decodedCache: new Map(),
      pausedOffset: 0,
      pausedTrack: 0,
      startTime: 0,
      currentDuration: 0,
      simPaused: false,
      demoNotified: false,
    };
    _dfplayerPlayers.set(inst.id, player);
  }
  return player;
}

function _ensureDFPlayerAudioGraph(player, volume, eq) {
  const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
  if (sim && typeof sim._resumeAudio === 'function') {
    sim._resumeAudio();
  }
  let ctx = (sim && sim._toneCtx) || player.ctx;
  if (!ctx && typeof window !== 'undefined') {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try { ctx = new AudioCtx(); } catch (e) { ctx = null; }
    }
  }
  if (!ctx) return null;

  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    try { ctx.resume().catch(() => {}); } catch (e) {}
  }

  // Rebuild audio nodes if AudioContext changed
  if (player.ctx !== ctx || !player.gainNode) {
    player.ctx = ctx;
    player.eqNode = null;
    player.analyser = null;
    player.analyserBuf = null;
    try {
      player.gainNode = ctx.createGain();
      let tail = player.gainNode;
      if (typeof ctx.createBiquadFilter === 'function') {
        player.eqNode = ctx.createBiquadFilter();
        player.gainNode.connect(player.eqNode);
        tail = player.eqNode;
      }
      if (typeof ctx.createAnalyser === 'function') {
        player.analyser = ctx.createAnalyser();
        player.analyser.fftSize = 256;
        player.analyserBuf = new Uint8Array(player.analyser.fftSize);
        tail.connect(player.analyser);
        tail = player.analyser;
      }
      const masterDest = (sim && sim._toneCtx === ctx && sim._masterGainNode)
        ? sim._masterGainNode
        : ctx.destination;
      if (masterDest) {
        tail.connect(masterDest);
      }
    } catch (e) {
      player.gainNode = null;
      return null;
    }
  }

  _applyDFPlayerAudioSettings(player, volume, eq);
  return player.ctx;
}

function _applyDFPlayerAudioSettings(player, volume, eq) {
  const volNorm = Math.max(0, Math.min(30, Number.isFinite(Number(volume)) ? Number(volume) : 15)) / 30;
  const gainVal = volNorm * 0.85;
  const ctx = player.ctx;
  if (player.gainNode && player.gainNode.gain && ctx) {
    const now = ctx.currentTime || 0;
    if (typeof player.gainNode.gain.setTargetAtTime === 'function') {
      player.gainNode.gain.setTargetAtTime(gainVal, now, 0.02);
    } else if (typeof player.gainNode.gain.setValueAtTime === 'function') {
      player.gainNode.gain.setValueAtTime(gainVal, now);
    } else {
      player.gainNode.gain.value = gainVal;
    }
  }
  if (player.htmlAudio) {
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    const masterGain = sim ? (sim.audioMuted ? 0 : (Number.isFinite(Number(sim.audioVolume)) ? Number(sim.audioVolume) : 0.3)) : 0.3;
    player.htmlAudio.volume = Math.max(0, Math.min(1, volNorm * masterGain));
  }
  if (player.eqNode) {
    const eqMode = Number(eq) || 0;
    const configs = [
      { type: 'allpass', freq: 1000, gain: 0 },     // 0: Normal
      { type: 'peaking', freq: 2500, gain: 4 },     // 1: Pop
      { type: 'lowshelf', freq: 200, gain: 5 },     // 2: Rock
      { type: 'peaking', freq: 1000, gain: 3.5 },   // 3: Jazz
      { type: 'highshelf', freq: 3000, gain: 4 },   // 4: Classic
      { type: 'lowshelf', freq: 180, gain: 8 },     // 5: Bass
    ];
    const cfg = configs[eqMode] || configs[0];
    try {
      player.eqNode.type = cfg.type;
      if (player.eqNode.frequency) player.eqNode.frequency.value = cfg.freq;
      if (player.eqNode.gain) player.eqNode.gain.value = cfg.gain;
    } catch (e) {}
  }
}

function _stopDFPlayerActiveAudio(player, preservePauseOffset) {
  player.playToken++;
  if (player.synthTimer) {
    clearTimeout(player.synthTimer);
    player.synthTimer = null;
  }
  for (const osc of player.synthOscs) {
    try { osc.stop(); } catch (e) {}
    try { osc.disconnect(); } catch (e) {}
  }
  player.synthOscs.clear();
  player.synthNoteAmp = 0;

  if (player.bufferSource) {
    const src = player.bufferSource;
    player.bufferSource = null;
    if (preservePauseOffset && player.ctx && player.currentDuration > 0) {
      const elapsed = Math.max(0, (player.ctx.currentTime || 0) - (player.startTime || 0));
      player.pausedOffset = elapsed % player.currentDuration;
    } else if (!preservePauseOffset) {
      player.pausedOffset = 0;
    }
    try { src.onended = null; } catch (e) {}
    try { src.stop(); } catch (e) {}
    try { src.disconnect(); } catch (e) {}
  } else if (!preservePauseOffset) {
    player.pausedOffset = 0;
  }

  if (player.htmlAudio) {
    try {
      if (preservePauseOffset) {
        player.htmlAudio.pause();
      } else {
        player.htmlAudio.pause();
        player.htmlAudio.onended = null;
        player.htmlAudio.src = '';
        player.htmlAudio = null;
        if (player.blobUrl) {
          URL.revokeObjectURL(player.blobUrl);
          player.blobUrl = null;
        }
      }
    } catch (e) {}
  }
}

function _scheduleDFPlayerSynthTrack(inst, player, trackNum, token) {
  const state = inst.runtimeState;
  if (!state || !state.playing || !state.powered || player.simPaused || token !== player.playToken) return;

  const ctx = _ensureDFPlayerAudioGraph(player, state.volume, state.eq);
  if (!ctx || !player.gainNode) return;

  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    player.synthNoteAmp = 0.45;
    ctx.resume().then(() => {
      if (token === player.playToken && state.playing && state.powered && !player.simPaused && !player.synthTimer && !player.bufferSource) {
        _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack, token);
      }
    }).catch(() => {});
    return;
  }

  const melodyIdx = (Math.max(1, trackNum) - 1) % _DFPLAYER_DEMO_MELODIES.length;
  const octaveShift = 1 + (Math.floor((Math.max(1, trackNum) - 1) / _DFPLAYER_DEMO_MELODIES.length) % 3) * 0.06;
  const melody = _DFPLAYER_DEMO_MELODIES[melodyIdx];

  const stepNote = () => {
    if (token !== player.playToken || !state.playing || !state.powered || player.simPaused) return;
    if (player.synthStep >= melody.notes.length) {
      player.synthStep = 0;
      const loopMode = state.loopMode ?? 0;
      if (loopMode === 4) {
        // No repeat: stop after one phrase
        state.playing = false;
        state.busy = false;
        player.synthNoteAmp = 0;
        return;
      }
      if (loopMode === 0 || loopMode === 2) {
        // Repeat all / folder: advance to next demo track
        state.currentTrack = (Math.max(1, state.currentTrack) % _DFPLAYER_DEMO_MELODIES.length) + 1;
        _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack, token);
        return;
      }
      if (loopMode === 3) {
        // Random
        state.currentTrack = 1 + Math.floor(Math.random() * _DFPLAYER_DEMO_MELODIES.length);
        _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack, token);
        return;
      }
    }

    const [rawFreq, durMs] = melody.notes[player.synthStep++];
    if (rawFreq > 0 && typeof ctx.createOscillator === 'function') {
      try {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const now = ctx.currentTime || 0;
        const durSec = Math.max(0.05, durMs / 1000);
        osc.type = melody.wave || 'triangle';
        const freq = rawFreq * octaveShift;
        if (osc.frequency && typeof osc.frequency.setValueAtTime === 'function') {
          osc.frequency.setValueAtTime(freq, now);
        } else if (osc.frequency) {
          osc.frequency.value = freq;
        }

        const peak = melody.wave === 'square' || melody.wave === 'sawtooth' ? 0.14 : 0.24;
        if (env.gain && typeof env.gain.setValueAtTime === 'function' && typeof env.gain.exponentialRampToValueAtTime === 'function') {
          env.gain.setValueAtTime(0.0001, now);
          env.gain.exponentialRampToValueAtTime(peak, now + 0.015);
          env.gain.exponentialRampToValueAtTime(0.0001, now + durSec * 0.92);
        } else if (env.gain) {
          env.gain.value = peak;
        }

        osc.connect(env);
        env.connect(player.gainNode);
        if (typeof osc.start === 'function') osc.start(now);
        if (typeof osc.stop === 'function') osc.stop(now + durSec);
        player.synthOscs.add(osc);
        player.synthNoteAmp = 0.75;
        osc.onended = () => {
          player.synthOscs.delete(osc);
          try { osc.disconnect(); } catch (e) {}
          try { env.disconnect(); } catch (e) {}
        };
      } catch (e) {}
    } else {
      player.synthNoteAmp = 0.08;
    }

    player.synthTimer = setTimeout(stepNote, durMs);
  };

  stepNote();
}

function _startDFPlayerBuffer(inst, player, audioBuffer, offset, token) {
  const state = inst.runtimeState;
  if (!state || !state.playing || !state.powered || player.simPaused || token !== player.playToken) return;
  const ctx = player.ctx;
  if (!ctx || typeof ctx.createBufferSource !== 'function' || !player.gainNode) {
    _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack || 1, token);
    return;
  }

  try {
    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(player.gainNode);
    const startOffset = Math.max(0, Math.min(offset || 0, Math.max(0, audioBuffer.duration - 0.01)));
    player.bufferSource = src;
    player.currentDuration = audioBuffer.duration || 0;
    player.startTime = (ctx.currentTime || 0) - startOffset;
    player.pausedOffset = 0;

    src.onended = () => {
      if (player.bufferSource !== src) return;
      player.bufferSource = null;
      if (token !== player.playToken || !state.playing || player.simPaused) return;
      _handleDFPlayerTrackEnded(inst, player);
    };

    src.start(0, startOffset);
  } catch (e) {
    _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack || 1, token);
  }
}

function _handleDFPlayerTrackEnded(inst, player) {
  const state = inst.runtimeState;
  if (!state) return;
  const uploaded = state.uploadedFiles || {};
  const names = Object.keys(uploaded);
  const maxTracks = names.length > 0 ? names.length : _DFPLAYER_DEMO_MELODIES.length;
  const loopMode = state.loopMode ?? 0;

  if (loopMode === 4) {
    state.playing = false;
    state.busy = false;
    player.pausedOffset = 0;
    return;
  }
  if (loopMode === 1) {
    _startDFPlayerTrack(inst, player, state.currentTrack || 1, 0);
    return;
  }
  if (loopMode === 3) {
    const nextRand = 1 + Math.floor(Math.random() * maxTracks);
    state.currentTrack = nextRand;
    _startDFPlayerTrack(inst, player, nextRand, 0);
    return;
  }
  // Default (0 = repeat all, 2 = repeat folder)
  const nextTrack = ((Math.max(1, state.currentTrack || 1)) % maxTracks) + 1;
  state.currentTrack = nextTrack;
  _startDFPlayerTrack(inst, player, nextTrack, 0);
}

function _startDFPlayerTrack(inst, player, trackNum, resumeOffset) {
  const state = inst.runtimeState;
  if (!state || !state.powered) return;

  _stopDFPlayerActiveAudio(player, false);
  const token = player.playToken;
  const ctx = _ensureDFPlayerAudioGraph(player, state.volume, state.eq);
  if (!ctx) return;

  state.playing = true;
  state.busy = true;
  state.currentTrack = Math.max(1, Math.min(3000, Number(trackNum) || 1));

  const uploaded = state.uploadedFiles || {};
  const fileNames = Object.keys(uploaded);

  if (fileNames.length === 0) {
    player.synthStep = 0;
    if (!player.demoNotified && typeof window !== 'undefined' && typeof window._serialLog === 'function') {
      player.demoNotified = true;
      window._serialLog('[DFPlayer] Playing built-in demo Track ' + state.currentTrack + ' (right-click DFPlayer > Upload MP3 files to SD card for custom audio)\n', 'system');
    }
    _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack, token);
    return;
  }

  const trackIdx = (state.currentTrack - 1) % fileNames.length;
  const trackName = fileNames[trackIdx];
  const bytes = uploaded[trackName];
  if (!bytes || !bytes.byteLength) {
    _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack, token);
    return;
  }

  const cacheKey = trackName + ':' + bytes.byteLength;
  const cached = player.decodedCache.get(cacheKey);
  if (cached) {
    _startDFPlayerBuffer(inst, player, cached, resumeOffset || 0, token);
    return;
  }

  const copyBuf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  if (typeof ctx.decodeAudioData === 'function') {
    try {
      const decodePromise = ctx.decodeAudioData(copyBuf, (decoded) => {
        if (decoded) {
          player.decodedCache.set(cacheKey, decoded);
          if (token === player.playToken && state.playing && state.powered && !player.simPaused) {
            _startDFPlayerBuffer(inst, player, decoded, resumeOffset || 0, token);
          }
        }
      }, () => {
        if (token === player.playToken && state.playing && state.powered && !player.simPaused) {
          _playDFPlayerHtmlFallback(inst, player, bytes, resumeOffset || 0, token);
        }
      });
      if (decodePromise && typeof decodePromise.catch === 'function') {
        decodePromise.catch(() => {
          if (token === player.playToken && state.playing && state.powered && !player.simPaused) {
            _playDFPlayerHtmlFallback(inst, player, bytes, resumeOffset || 0, token);
          }
        });
      }
      return;
    } catch (e) {}
  }

  _playDFPlayerHtmlFallback(inst, player, bytes, resumeOffset || 0, token);
}

function _playDFPlayerHtmlFallback(inst, player, bytes, resumeOffset, token) {
  const state = inst.runtimeState;
  if (typeof Audio === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const blob = new Blob([bytes]);
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      player.blobUrl = url;
      player.htmlAudio = audio;
      _applyDFPlayerAudioSettings(player, state.volume, state.eq);
      if (resumeOffset > 0) {
        try { audio.currentTime = resumeOffset; } catch (e) {}
      }
      audio.onended = () => {
        if (token !== player.playToken || !state.playing || player.simPaused) return;
        _handleDFPlayerTrackEnded(inst, player);
      };
      const playRes = audio.play();
      if (playRes && typeof playRes.catch === 'function') {
        playRes.catch(() => {
          if (token === player.playToken && state.playing && state.powered && !player.simPaused) {
            _stopDFPlayerActiveAudio(player, false);
            _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack, player.playToken);
          }
        });
      }
      return;
    } catch (e) {}
  }
  _scheduleDFPlayerSynthTrack(inst, player, state.currentTrack, token);
}

function _computeDFPlayerAudioLevel(player, state) {
  if (!state.powered || !state.playing || player.simPaused || (Number(state.volume) || 0) <= 0) {
    return 0;
  }
  if (player.analyser && player.analyserBuf && typeof player.analyser.getByteTimeDomainData === 'function') {
    try {
      player.analyser.getByteTimeDomainData(player.analyserBuf);
      let sumSq = 0;
      for (let i = 0; i < player.analyserBuf.length; i++) {
        const s = (player.analyserBuf[i] - 128) / 128;
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / player.analyserBuf.length);
      if (rms > 0.005) return Math.min(1, rms * 2.8);
    } catch (e) {}
  }
  // Fallback / synth modulation level
  return player.synthNoteAmp > 0.05 ? player.synthNoteAmp : 0.45;
}

function _ensureDFPlayerBusEntry(inst, sim) {
  if (!window._dfplayerBus) {
    window._dfplayerBus = {};
  }
  if (!inst.runtimeState) {
    inst.runtimeState = {};
  }
  const state = inst.runtimeState;
  if (state.powered === undefined) state.powered = false;
  if (state.playing === undefined) state.playing = false;
  if (!state.currentTrack) state.currentTrack = 1;
  if (state.busy === undefined) state.busy = false;
  if (!state.rxBuf) state.rxBuf = [];
  if (!state.uploadedFiles) state.uploadedFiles = {};
  if (state.dacL === undefined) state.dacL = 0;
  if (state.dacR === undefined) state.dacR = 0;

  const props = inst.props || (inst.props = {});
  const eqMap = { normal: 0, pop: 1, rock: 2, jazz: 3, classic: 4, bass: 5 };
  const srcMap = { sd: 1, usb: 2, aux: 3, sleep: 4, flash: 5 };
  const loopMap = { repeat: 0, single: 1, folder: 2, random: 3, none: 4 };
  const eqRev = ['normal', 'pop', 'rock', 'jazz', 'classic', 'bass'];
  const srcRev = [null, 'sd', 'usb', 'aux', 'sleep', 'flash'];
  const loopRev = ['repeat', 'single', 'folder', 'random', 'none'];

  // Sync from props ONLY when the user actually changed a property in the UI,
  // so Arduino commands (volume, EQ, etc.) are not overwritten every frame.
  if (!state._syncedProps) {
    const initVol = props.volume != null && Number.isFinite(Number(props.volume)) ? Number(props.volume) : 15;
    state.volume = Math.max(0, Math.min(30, initVol));
    state.eq = eqMap[props.eq] ?? 0;
    state.source = srcMap[props.source] ?? 1;
    state.loopMode = loopMap[props.loopMode] ?? 0;
    state._syncedProps = {
      volume: props.volume,
      eq: props.eq,
      source: props.source,
      loopMode: props.loopMode,
    };
  } else {
    if (props.volume !== state._syncedProps.volume) {
      const v = Number(props.volume);
      if (Number.isFinite(v)) state.volume = Math.max(0, Math.min(30, v));
      state._syncedProps.volume = props.volume;
    }
    if (props.eq !== state._syncedProps.eq) {
      state.eq = eqMap[props.eq] ?? 0;
      state._syncedProps.eq = props.eq;
    }
    if (props.source !== state._syncedProps.source) {
      state.source = srcMap[props.source] ?? 1;
      state._syncedProps.source = props.source;
    }
    if (props.loopMode !== state._syncedProps.loopMode) {
      state.loopMode = loopMap[props.loopMode] ?? 0;
      state._syncedProps.loopMode = props.loopMode;
    }
  }

  const vVcc = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'vcc') : 0;
  const vGnd = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'gnd') : 0;
  const vSupply = vVcc - vGnd;
  const isPowered = vSupply >= 3.2 && vSupply <= 5.5;
  state.powered = isPowered;

  const player = _getDFPlayerAudioPlayer(inst);

  // Stop audio immediately if power is removed
  if (!isPowered && (state.playing || player.bufferSource || player.synthTimer || player.htmlAudio)) {
    state.playing = false;
    state.busy = false;
    _stopDFPlayerActiveAudio(player, false);
  }

  // Handle simulation pause / resume
  if (sim && sim.isPaused && !player.simPaused) {
    player.simPaused = true;
    if (state.playing) {
      player.pausedTrack = state.currentTrack || 1;
      _stopDFPlayerActiveAudio(player, true);
    }
  } else if ((!sim || !sim.isPaused) && player.simPaused) {
    player.simPaused = false;
    if (state.playing && isPowered) {
      _startDFPlayerTrack(inst, player, state.currentTrack || 1, player.pausedOffset || 0);
    }
  }

  // Update live gain/EQ while playing
  if (state.playing && isPowered && !player.simPaused) {
    _applyDFPlayerAudioSettings(player, state.volume, state.eq);
  }

  // Compute live differential DAC output for connected speakers
  let dacL = 0;
  let dacR = 0;
  if (isPowered && state.playing && !player.simPaused) {
    const level = _computeDFPlayerAudioLevel(player, state);
    const volScale = Math.max(0, Math.min(30, Number(state.volume) || 0)) / 30;
    const t = typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
    const carrier = Math.sin(t * 2 * Math.PI * 3.5);
    const swing = level * volScale * 2.2;
    dacL = 2.5 + swing * carrier;
    dacR = 2.5 - swing * carrier;
  }
  state.dacL = dacL;
  state.dacR = dacR;

  if (sim && typeof sim.setPinVoltage === 'function') {
    sim.setPinVoltage(inst, 'busy', state.playing && isPowered ? 0 : vSupply);
    sim.setPinVoltage(inst, 'dac_l', dacL);
    sim.setPinVoltage(inst, 'dac_r', dacR);
  }

  // Push live DAC voltages into the electrical engine nets so speaker_4ohm sees 60fps excursion
  const engine = typeof window !== 'undefined' ? window.CircuitCanvas?.engine : null;
  if (engine && typeof engine.getNetForPin === 'function') {
    const netL = engine.getNetForPin(inst.id, 'dac_l');
    if (netL && !netL.sources.some(s => s.type === '5v' || s.type === '3v3' || s.type === 'battery')) {
      netL.voltage = dacL;
    }
    const netR = engine.getNetForPin(inst.id, 'dac_r');
    if (netR && !netR.sources.some(s => s.type === '5v' || s.type === '3v3' || s.type === 'battery')) {
      netR.voltage = dacR;
    }
  }

  const syncVolumeProp = (vol) => {
    state.volume = vol;
    props.volume = vol;
    if (state._syncedProps) state._syncedProps.volume = vol;
    _applyDFPlayerAudioSettings(player, vol, state.eq);
  };

  window._dfplayerBus[inst.id] = {
    id: inst.id,
    inst,
    powered: isPowered,
    playing: state.playing,
    volume: state.volume,
    currentTrack: state.currentTrack,
    processCommand(cmd, param) {
      if (!state.powered) return;
      state.lastCmdTime = Date.now();
      const uploadedCount = Object.keys(state.uploadedFiles || {}).length;
      const maxTracks = uploadedCount > 0 ? uploadedCount : 3000;

      switch (cmd) {
        case 0x01: // Next
          state.currentTrack = state.currentTrack >= maxTracks ? 1 : (state.currentTrack || 1) + 1;
          _startDFPlayerTrack(inst, player, state.currentTrack, 0);
          break;
        case 0x02: // Previous
          state.currentTrack = (state.currentTrack || 1) <= 1 ? maxTracks : state.currentTrack - 1;
          _startDFPlayerTrack(inst, player, state.currentTrack, 0);
          break;
        case 0x03: // Play specific track
          state.currentTrack = Math.max(1, Math.min(3000, Number(param) || 1));
          _startDFPlayerTrack(inst, player, state.currentTrack, 0);
          break;
        case 0x04: // Volume +
          syncVolumeProp(Math.min(30, state.volume + 1));
          break;
        case 0x05: // Volume -
          syncVolumeProp(Math.max(0, state.volume - 1));
          break;
        case 0x06: // Set Volume
        case 0x10: {
          const v = Number(param);
          syncVolumeProp(Math.max(0, Math.min(30, Number.isFinite(v) ? v : state.volume)));
          break;
        }
        case 0x07: { // Set EQ
          const e = Number(param);
          state.eq = Math.max(0, Math.min(5, Number.isFinite(e) ? e : 0));
          props.eq = eqRev[state.eq] || 'normal';
          if (state._syncedProps) state._syncedProps.eq = props.eq;
          _applyDFPlayerAudioSettings(player, state.volume, state.eq);
          break;
        }
        case 0x08: { // Loop mode
          const lm = Number(param);
          state.loopMode = Math.max(0, Math.min(4, Number.isFinite(lm) ? lm : 0));
          props.loopMode = loopRev[state.loopMode] || 'repeat';
          if (state._syncedProps) state._syncedProps.loopMode = props.loopMode;
          break;
        }
        case 0x09: { // Playback source
          const s = Number(param);
          state.source = Math.max(1, Math.min(5, Number.isFinite(s) ? s : 1));
          props.source = srcRev[state.source] || 'sd';
          if (state._syncedProps) state._syncedProps.source = props.source;
          break;
        }
        case 0x0A: // Sleep
        case 0x0B:
          state.playing = false;
          state.busy = false;
          _stopDFPlayerActiveAudio(player, false);
          break;
        case 0x0C: // Reset
          syncVolumeProp(15);
          state.eq = 0;
          props.eq = 'normal';
          if (state._syncedProps) state._syncedProps.eq = 'normal';
          state.currentTrack = 1;
          state.playing = false;
          state.busy = false;
          player.demoNotified = false;
          _stopDFPlayerActiveAudio(player, false);
          break;
        case 0x0D: { // Resume / Start
          const targetTrack = player.pausedTrack || state.currentTrack || 1;
          const resumeAt = (player.pausedTrack === targetTrack) ? (player.pausedOffset || 0) : 0;
          _startDFPlayerTrack(inst, player, targetTrack, resumeAt);
          break;
        }
        case 0x0E: // Pause / Stop
          state.playing = false;
          state.busy = false;
          player.pausedTrack = state.currentTrack || 1;
          _stopDFPlayerActiveAudio(player, true);
          break;
        case 0x11: // Repeat play
          if ((Number(param) || 0) === 0) {
            state.loopMode = 1;
            props.loopMode = 'single';
          } else {
            state.loopMode = 4;
            props.loopMode = 'none';
          }
          if (state._syncedProps) state._syncedProps.loopMode = props.loopMode;
          break;
        case 0x12: // Play folder
          _startDFPlayerTrack(inst, player, state.currentTrack || 1, 0);
          break;
      }
      this.playing = state.playing;
      this.volume = state.volume;
      this.currentTrack = state.currentTrack;
    },
    stopAudio() {
      state.playing = false;
      state.busy = false;
      state.dacL = 0;
      state.dacR = 0;
      player.simPaused = false;
      player.demoNotified = false;
      _stopDFPlayerActiveAudio(player, false);
      this.playing = false;
    },
    pauseAudio() {
      player.simPaused = true;
      if (state.playing) {
        player.pausedTrack = state.currentTrack || 1;
        _stopDFPlayerActiveAudio(player, true);
      }
    },
    resumeAudio() {
      player.simPaused = false;
      if (state.playing && state.powered) {
        _startDFPlayerTrack(inst, player, state.currentTrack || 1, player.pausedOffset || 0);
      }
    },
    getState() {
      return {
        volume: state.volume,
        eq: state.eq,
        source: state.source,
        currentTrack: state.currentTrack,
        playing: state.playing,
        busy: state.busy,
      };
    },
  };
}

defComp({
  id: 'dfplayer_mini',
  name: 'DFPlayer Mini MP3',
  category: 'Audio',
  icon: '🎶',
  desc: 'DFPlayer Mini MP3 module with UART serial control, micro SD card playback, volume/EQ control, and real-time status display.',
  search: 'dfplayer mp3 audio player uart serial sd card music',
  width: 80,
  height: 100,

  defaultProps: {
    label: 'DFPlayer',
    volume: 15,
    eq: 'normal',
    source: 'sd',
    loopMode: 'single',
  },

  interactive: [
    {
      field: 'volume',
      label: 'Volume',
      type: 'number',
      min: 0,
      max: 30,
      step: 1,
    },
    {
      field: 'eq',
      label: 'EQ Mode',
      type: 'select',
      options: [
        { value: 'normal', label: 'Normal' },
        { value: 'pop', label: 'Pop' },
        { value: 'rock', label: 'Rock' },
        { value: 'jazz', label: 'Jazz' },
        { value: 'classic', label: 'Classic' },
        { value: 'bass', label: 'Bass Boost' },
      ],
    },
    {
      field: 'source',
      label: 'Play Source',
      type: 'select',
      options: [
        { value: 'sd', label: 'Micro SD Card' },
        { value: 'usb', label: 'USB Disk' },
        { value: 'aux', label: 'AUX' },
        { value: 'sleep', label: 'Sleep Mode' },
        { value: 'flash', label: 'Flash Memory' },
      ],
    },
    {
      field: 'loopMode',
      label: 'Loop Mode',
      type: 'select',
      options: [
        { value: 'repeat', label: 'Repeat All' },
        { value: 'single', label: 'Repeat Single' },
        { value: 'folder', label: 'Repeat Folder' },
        { value: 'random', label: 'Random' },
        { value: 'none', label: 'No Repeat' },
      ],
    },
  ],

  pins: [
    { id: 'vcc',   label: 'VCC',   type: PIN_TYPE.POWER,   x: 10, y: 100, side: 'bottom' },
    { id: 'gnd',   label: 'GND',   type: PIN_TYPE.GND,     x: 22, y: 100, side: 'bottom' },
    { id: 'rx',    label: 'RX',    type: PIN_TYPE.SIGNAL,  x: 34, y: 100, side: 'bottom' },
    { id: 'tx',    label: 'TX',    type: PIN_TYPE.SIGNAL,  x: 46, y: 100, side: 'bottom' },
    { id: 'busy',  label: 'BUSY',  type: PIN_TYPE.DIGITAL, x: 58, y: 100, side: 'bottom' },
    { id: 'dac_r', label: 'DAC_R', type: PIN_TYPE.SIGNAL,  x: 10, y: 0, side: 'top' },
    { id: 'dac_l', label: 'DAC_L', type: PIN_TYPE.SIGNAL,  x: 22, y: 0, side: 'top' },
    { id: 'adkey1', label: 'ADK1', type: PIN_TYPE.DIGITAL, x: 34, y: 0, side: 'top' },
    { id: 'adkey2', label: 'ADK2', type: PIN_TYPE.DIGITAL, x: 46, y: 0, side: 'top' },
  ],

  runtimeState: {
    uploadedFiles: {},
  },

  contextMenu: [
    {
      label: 'Upload MP3 files to SD card',
      icon: '📁',
      action(inst) {
        var input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = '.mp3,.wav,.ogg,.aac,.wma';
        input.style.display = 'none';
        input.onchange = function(e) {
          var files = e.target.files;
          if (!files || files.length === 0) return;
          if (!inst.runtimeState) inst.runtimeState = {};
          if (!inst.runtimeState.uploadedFiles) inst.runtimeState.uploadedFiles = {};
          var pending = files.length;
          for (var i = 0; i < files.length; i++) {
            (function(file) {
              var reader = new FileReader();
              reader.onload = function(ev) {
                var data = new Uint8Array(ev.target.result);
                inst.runtimeState.uploadedFiles[file.name] = data;
                var player = _dfplayerPlayers.get(inst.id);
                if (player) player.decodedCache.clear();
                pending--;
                if (pending === 0) {
                  if (window.CircuitCanvas && window.CircuitCanvas.render) {
                    window.CircuitCanvas.render();
                  }
                  window._serialLog && window._serialLog('[DFPlayer] SD card loaded with ' + Object.keys(inst.runtimeState.uploadedFiles).length + ' file(s)\n', 'system');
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
      label: 'View loaded tracks',
      icon: '📋',
      action(inst) {
        var uploaded = (inst.runtimeState && inst.runtimeState.uploadedFiles) || {};
        var names = Object.keys(uploaded);
        if (names.length === 0) {
          if (window._serialLog) window._serialLog('[DFPlayer] No tracks loaded. Right-click > "Upload MP3 files to SD card" to add files.\n', 'system');
          if (window.App && typeof window.App.showToast === 'function') {
            window.App.showToast('DFPlayer: No tracks loaded', 'info');
          }
          return;
        }
        if (window._serialLog) {
          window._serialLog('[DFPlayer] Loaded tracks (' + names.length + '):\n', 'system');
          names.forEach(function(name, idx) {
            var size = uploaded[name] ? (uploaded[name].length || uploaded[name].byteLength || 0) : 0;
            var sizeStr = size >= 1048576 ? (size / 1048576).toFixed(1) + 'MB'
              : size >= 1024 ? (size / 1024).toFixed(1) + 'KB'
              : size + 'B';
            window._serialLog('  ' + (idx + 1) + '. ' + name + ' (' + sizeStr + ')\n', 'system');
          });
        }
        if (window.App && typeof window.App.showToast === 'function') {
          window.App.showToast('DFPlayer: ' + names.length + ' track(s) loaded (see Serial Monitor)', 'success');
        }
      }
    },
    {
      label: 'Clear all tracks',
      icon: '🗑️',
      action(inst) {
        if (inst.runtimeState) inst.runtimeState.uploadedFiles = {};
        var player = _dfplayerPlayers.get(inst.id);
        if (player) {
          player.decodedCache.clear();
          _stopDFPlayerActiveAudio(player, false);
        }
        if (inst.runtimeState) {
          inst.runtimeState.playing = false;
          inst.runtimeState.busy = false;
        }
        if (window.CircuitCanvas && window.CircuitCanvas.render) {
          window.CircuitCanvas.render();
        }
        if (window._serialLog) window._serialLog('[DFPlayer] All tracks cleared.\n', 'system');
        if (window.App && typeof window.App.showToast === 'function') {
          window.App.showToast('DFPlayer tracks cleared', 'info');
        }
      }
    }
  ],

  step(inst, sim) {
    _ensureDFPlayerBusEntry(inst, sim);
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const props = inst.props || {};
    const state = inst.runtimeState || {};
    const W = 80, H = 100;

    const drawRRect = (c, rx, ry, rw, rh, rad) => {
      if (typeof roundRect === 'function') { roundRect(c, rx, ry, rw, rh, rad); return; }
      c.beginPath();
      c.moveTo(rx + rad, ry);
      c.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      c.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      c.arcTo(rx, ry + rh, rx, ry, rad);
      c.arcTo(rx, ry, rx + rw, ry, rad);
      c.closePath();
    };

    ctx.save();
    ctx.translate(x, y);

    const isPowered = state.powered || false;
    const isPlaying = state.playing || false;
    const volume = state.volume != null ? state.volume : (props.volume != null ? props.volume : 15);

    // ── 1. Dark Blue PCB ──
    const pcbGrad = ctx.createLinearGradient(0, 0, W, H);
    pcbGrad.addColorStop(0, '#0d2137');
    pcbGrad.addColorStop(1, '#081520');
    ctx.fillStyle = pcbGrad;
    drawRRect(ctx, 0, 0, W, H, 4);
    ctx.fill();
    ctx.strokeStyle = '#1a4a6e';
    ctx.lineWidth = 1;
    drawRRect(ctx, 1, 1, W - 2, H - 2, 3);
    ctx.stroke();

    // Corner Mounting Holes
    ctx.fillStyle = '#040a10';
    ctx.strokeStyle = '#1a4a6e';
    ctx.lineWidth = 0.8;
    [[5, 5], [W - 5, 5], [5, H - 15], [W - 5, H - 15]].forEach(([hx, hy]) => {
      ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });

    // ── 2. DFPlayer Mini IC Chip ──
    const chipX = 14, chipY = 20, chipW = 52, chipH = 30;
    ctx.fillStyle = '#1a1a1a';
    drawRRect(ctx, chipX, chipY, chipW, chipH, 2);
    ctx.fill();
    ctx.strokeStyle = '#2c3e50';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Chip Markings
    ctx.fillStyle = '#aabbcc';
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DFPlayer', chipX + chipW / 2, chipY + 12);
    ctx.font = '5px monospace';
    ctx.fillStyle = '#778899';
    ctx.fillText('Mini MP3', chipX + chipW / 2, chipY + 20);
    ctx.fillText('V1.0', chipX + chipW / 2, chipY + 26);

    // QFN Pad row (top & bottom)
    ctx.fillStyle = '#8899aa';
    for (let i = 0; i < 10; i++) {
      ctx.fillRect(chipX + 4 + i * 4.5, chipY - 2, 2.5, 2);
      ctx.fillRect(chipX + 4 + i * 4.5, chipY + chipH, 2.5, 2);
    }
    // Side pads
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(chipX - 2, chipY + 4 + i * 5, 2, 2.5);
      ctx.fillRect(chipX + chipW, chipY + 4 + i * 5, 2, 2.5);
    }

    // Pin 1 Dot
    ctx.fillStyle = '#555';
    ctx.beginPath(); ctx.arc(chipX + 5, chipY + 5, 1.2, 0, Math.PI * 2); ctx.fill();

    // ── 3. Micro SD Card Slot ──
    const slotX = 20, slotY = 56, slotW = 40, slotH = 16;
    const slotGrad = ctx.createLinearGradient(slotX, slotY, slotX, slotY + slotH);
    slotGrad.addColorStop(0, '#b0bec5');
    slotGrad.addColorStop(0.5, '#eceff1');
    slotGrad.addColorStop(1, '#90a4ae');
    ctx.fillStyle = slotGrad;
    drawRRect(ctx, slotX, slotY, slotW, slotH, 2);
    ctx.fill();
    ctx.strokeStyle = '#78909c';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // SD Card Inserted
    ctx.fillStyle = '#1c1c1c';
    drawRRect(ctx, slotX + 3, slotY + 2, slotW - 6, slotH - 4, 1);
    ctx.fill();
    ctx.fillStyle = '#d32f2f';
    ctx.fillRect(slotX + 5, slotY + 3, slotW - 10, 5);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 3px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SD', slotX + slotW / 2, slotY + 7);

    // ── 4. SMD Passive Components ──
    ctx.fillStyle = '#b45309';
    drawRRect(ctx, 6, 24, 6, 4, 1); ctx.fill();
    drawRRect(ctx, 68, 24, 6, 4, 1); ctx.fill();
    ctx.fillStyle = '#1a1a1a';
    drawRRect(ctx, 6, 34, 5, 3, 0.5); ctx.fill();
    drawRRect(ctx, 69, 34, 5, 3, 0.5); ctx.fill();

    // ── 5. Status LEDs ──
    ctx.fillStyle = isPowered ? '#22c55e' : '#223322';
    ctx.beginPath(); ctx.arc(68, 58, 2, 0, Math.PI * 2); ctx.fill();
    if (isPowered) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
      ctx.beginPath(); ctx.arc(68, 58, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = isPlaying ? '#ff4444' : '#331111';
    ctx.beginPath(); ctx.arc(68, 66, 2, 0, Math.PI * 2); ctx.fill();
    if (isPlaying) {
      ctx.fillStyle = 'rgba(255, 68, 68, 0.35)';
      ctx.beginPath(); ctx.arc(68, 66, 4.5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = '#778899';
    ctx.font = '4px monospace';
    ctx.textAlign = 'right';
    ctx.fillText('PWR', 64, 59);
    ctx.fillText('BUSY', 64, 67);

    // ── 5b. SD Card File Count Badge ──
    var uploaded = (inst.runtimeState && inst.runtimeState.uploadedFiles) || {};
    var fileCount = Object.keys(uploaded).length;
    if (fileCount > 0) {
      ctx.fillStyle = '#1a73e8';
      ctx.beginPath();
      ctx.arc(W - 8, 56, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 6px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(fileCount), W - 8, 56);
      ctx.textBaseline = 'alphabetic';

      // Tooltip on hover
      if (inst.runtimeState && inst.runtimeState._hovered) {
        var tooltipY = 46;
        ctx.fillStyle = 'rgba(0,0,0,0.85)';
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(slotX - 4, tooltipY - 4, slotW + 8, Math.min(fileCount, 5) * 8 + 12, 3);
        else ctx.rect(slotX - 4, tooltipY - 4, slotW + 8, Math.min(fileCount, 5) * 8 + 12);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '6px monospace';
        ctx.textAlign = 'left';
        var fileNames = Object.keys(uploaded);
        for (var fi = 0; fi < Math.min(fileNames.length, 5); fi++) {
          var fname = fileNames[fi];
          var fsize = uploaded[fname] ? uploaded[fname].length : 0;
          var fsizeStr = fsize >= 1048576 ? (fsize / 1048576).toFixed(1) + 'M'
            : fsize >= 1024 ? (fsize / 1024).toFixed(0) + 'K'
            : fsize + 'B';
          ctx.fillText(fname.substring(0, 10) + ' ' + fsizeStr, slotX - 2, tooltipY + 4 + fi * 8);
        }
        if (fileNames.length > 5) {
          ctx.fillText('...+' + (fileNames.length - 5) + ' more', slotX - 2, tooltipY + 4 + 5 * 8);
        }
      }
    }

    // ── 6. Status Display ──
    const dispY = 76;
    const allFileNames = Object.keys(uploaded);
    const trackNum = state.currentTrack || 1;

    ctx.fillStyle = isPowered ? '#00e5ff' : '#2a3a4a';
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';

    if (isPlaying && allFileNames.length > 0) {
      var trackIdx = ((trackNum - 1) % allFileNames.length);
      var trackName = allFileNames[trackIdx] || 'Track ' + trackNum;
      var displayName = trackName.replace(/\.[^.]+$/, '');
      if (displayName.length > 12) displayName = displayName.substring(0, 11) + '..';
      ctx.fillText(displayName, W / 2, dispY);
    } else if (isPlaying) {
      ctx.fillText('Track: ' + trackNum, W / 2, dispY);
    } else {
      ctx.fillText('DFPlayer Mini', W / 2, dispY);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '5.5px monospace';
    const eqNames = ['NRM', 'POP', 'ROK', 'JAZ', 'CLS', 'BAS'];
    const eqLabel = eqNames[state.eq || 0] || 'NRM';
    ctx.fillText(`Vol:${volume}  EQ:${eqLabel}`, W / 2, dispY + 10);

    // ── 7. Branding ──
    ctx.fillStyle = '#4a6a8a';
    ctx.font = 'bold 6px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DFPlayer Mini', W / 2, 12);

    // ── 8. Bottom Pin Labels ──
    const bottomPins = [
      { x: 10, label: 'VCC' },
      { x: 22, label: 'GND' },
      { x: 34, label: 'RX' },
      { x: 46, label: 'TX' },
      { x: 58, label: 'BUSY' },
    ];

    bottomPins.forEach((p) => {
      ctx.fillStyle = '#0a1520';
      ctx.strokeStyle = '#c8a84b';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, H - 10, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#aabbcc';
      ctx.font = 'bold 5.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, H - 17);
    });

    // ── 9. Top Pin Labels ──
    const topPins = [
      { x: 10, label: 'DAC_R' },
      { x: 22, label: 'DAC_L' },
      { x: 34, label: 'ADK1' },
      { x: 46, label: 'ADK2' },
    ];

    topPins.forEach((p) => {
      ctx.fillStyle = '#0a1520';
      ctx.strokeStyle = '#c8a84b';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, 10, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#aabbcc';
      ctx.font = 'bold 5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, 20);
    });

    // Selection Halo
    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -3, -3, W + 6, H + 6);
    }

    ctx.restore();
  },
});

class DFPlayerMiniComponent extends Component {
  getPins() {
    return [
      { id: 'vcc',    label: 'VCC',   type: PIN_TYPE.POWER,   x: 10, y: 100, side: 'bottom' },
      { id: 'gnd',    label: 'GND',   type: PIN_TYPE.GND,     x: 22, y: 100, side: 'bottom' },
      { id: 'rx',     label: 'RX',    type: PIN_TYPE.SIGNAL,  x: 34, y: 100, side: 'bottom' },
      { id: 'tx',     label: 'TX',    type: PIN_TYPE.SIGNAL,  x: 46, y: 100, side: 'bottom' },
      { id: 'busy',   label: 'BUSY',  type: PIN_TYPE.DIGITAL, x: 58, y: 100, side: 'bottom' },
      { id: 'dac_r',  label: 'DAC_R', type: PIN_TYPE.SIGNAL,  x: 10, y: 0, side: 'top' },
      { id: 'dac_l',  label: 'DAC_L', type: PIN_TYPE.SIGNAL,  x: 22, y: 0, side: 'top' },
      { id: 'adkey1', label: 'ADK1',  type: PIN_TYPE.DIGITAL, x: 34, y: 0, side: 'top' },
      { id: 'adkey2', label: 'ADK2',  type: PIN_TYPE.DIGITAL, x: 46, y: 0, side: 'top' },
    ];
  }

  update(canvas) {
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    if (sim && sim.isRunning) {
      _ensureDFPlayerBusEntry(this.inst, sim);
      return;
    }
    const vVcc = this.getVoltage('vcc');
    const vGnd = this.getVoltage('gnd');
    const vSupply = vVcc - vGnd;
    const isPowered = vSupply >= 3.2 && vSupply <= 5.5;

    this.runtimeState.powered = isPowered;

    if (window._dfplayerBus && window._dfplayerBus[this.id]) {
      window._dfplayerBus[this.id].powered = isPowered;
    }
  }
}

registerComponent('dfplayer_mini', DFPlayerMiniComponent);

/* ═══════════════════════════════════════════════════════
   TEA5767 FM Stereo Radio Module (I2C 0x60) + Indian FM Band
   ═══════════════════════════════════════════════════════ */

const _TEA5767_INDIAN_STATIONS = [
  { freq: 91.1,  name: 'Radio City 91.1',     city: 'Mumbai/Delhi',    signal: 14, stereo: true, tempo: 190, wave: 'triangle', notes: [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 0] },
  { freq: 91.9,  name: 'Radio Nasha 91.9',    city: 'Delhi/Mumbai',    signal: 13, stereo: true, tempo: 240, wave: 'sine',     notes: [440.00, 493.88, 523.25, 659.25, 587.33, 523.25, 440.00, 0] },
  { freq: 92.7,  name: 'BIG FM 92.7',         city: 'Pan India',       signal: 14, stereo: true, tempo: 210, wave: 'triangle', notes: [392.00, 440.00, 493.88, 587.33, 659.25, 587.33, 493.88, 440.00] },
  { freq: 93.5,  name: 'Red FM 93.5',         city: 'Pan India',       signal: 15, stereo: true, tempo: 165, wave: 'sawtooth', notes: [329.63, 392.00, 440.00, 523.25, 587.33, 523.25, 440.00, 392.00] },
  { freq: 94.3,  name: 'Radio One 94.3',      city: 'Metro',           signal: 13, stereo: true, tempo: 200, wave: 'triangle', notes: [349.23, 440.00, 523.25, 659.25, 587.33, 523.25, 440.00, 0] },
  { freq: 95.0,  name: 'Hit 95 FM',           city: 'Delhi NCR',       signal: 12, stereo: true, tempo: 180, wave: 'triangle', notes: [440.00, 523.25, 587.33, 659.25, 783.99, 659.25, 523.25, 0] },
  { freq: 98.3,  name: 'Radio Mirchi 98.3',   city: 'Pan India',       signal: 15, stereo: true, tempo: 175, wave: 'triangle', notes: [523.25, 659.25, 783.99, 880.00, 783.99, 659.25, 587.33, 523.25] },
  { freq: 100.1, name: 'AIR FM Gold',         city: 'All India Radio', signal: 14, stereo: true, tempo: 250, wave: 'sine',     notes: [392.00, 523.25, 659.25, 523.25, 440.00, 392.00, 329.63, 0] },
  { freq: 101.3, name: 'AIR Vividh Bharati',  city: 'All India Radio', signal: 14, stereo: true, tempo: 260, wave: 'sine',     notes: [329.63, 392.00, 493.88, 523.25, 493.88, 392.00, 329.63, 0] },
  { freq: 102.6, name: 'AIR FM Rainbow',      city: 'All India Radio', signal: 13, stereo: true, tempo: 220, wave: 'triangle', notes: [440.00, 493.88, 587.33, 659.25, 587.33, 493.88, 440.00, 0] },
  { freq: 104.0, name: 'Fever 104 FM',        city: 'Metro',           signal: 14, stereo: true, tempo: 185, wave: 'triangle', notes: [493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 493.88, 0] },
  { freq: 104.8, name: 'Ishq 104.8 FM',       city: 'Metro',           signal: 12, stereo: true, tempo: 245, wave: 'sine',     notes: [349.23, 440.00, 523.25, 587.33, 523.25, 440.00, 349.23, 0] },
  { freq: 106.4, name: 'Radio Indigo',        city: 'Bengaluru/Goa',   signal: 12, stereo: true, tempo: 195, wave: 'triangle', notes: [392.00, 466.16, 587.33, 698.46, 587.33, 466.16, 392.00, 0] },
  { freq: 107.2, name: 'Radio Tarang',        city: 'Regional',        signal: 11, stereo: true, tempo: 230, wave: 'sine',     notes: [329.63, 440.00, 493.88, 659.25, 493.88, 440.00, 329.63, 0] },
];

if (typeof window !== 'undefined') {
  window.TEA5767_INDIAN_STATIONS = _TEA5767_INDIAN_STATIONS;
}

const _tea5767AudioPlayers = new Map();

function _clampTEA5767Freq(freq, band) {
  const minF = band === 'japan' ? 76.0 : 87.5;
  const maxF = band === 'japan' ? 90.0 : 108.0;
  const f = Number(freq);
  if (!Number.isFinite(f)) return 98.3;
  return Math.round(Math.max(minF, Math.min(maxF, f)) * 10) / 10;
}

function _lookupLiveFMTransmitter(freqMHz) {
  const f = Number(freqMHz);
  if (!Number.isFinite(f)) return null;
  const candidates = [];
  const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
  if (canvas && Array.isArray(canvas.components)) {
    for (const c of canvas.components) {
      if (c && c.type === 'fm_transmitter') {
        const rs = c.runtimeState || {};
        const pr = c.props || {};
        const powered = !!rs.powered;
        const txEnabled = rs.txEnabled !== undefined ? !!rs.txEnabled : (Number(pr.txEnabled ?? 1) !== 0);
        const muted = !!rs.muted;
        const txPower = Number(rs.txPower ?? pr.txPower ?? 115);
        const txFreq = Number(rs.frequency ?? pr.frequency ?? 96.0);
        if (powered && txEnabled && !muted && txPower >= 88 && Math.abs(txFreq - f) <= 0.151) {
          candidates.push({
            id: c.id,
            freq: txFreq,
            name: String(rs.stationName ?? pr.stationName ?? 'Local FM TX') || 'Local FM TX',
            txPower,
            stereo: rs.stereo !== false,
            audioSource: rs.audioSource || 'melody',
            audioFreq: Number(rs.audioFreq) || 0,
            notes: rs.notes || [440.0, 554.37, 659.25, 880.0, 659.25, 554.37, 440.0, 0],
            wave: rs.wave || 'triangle',
            tempo: Number(rs.tempo) || 210,
          });
        }
      }
    }
  } else if (typeof window !== 'undefined' && window._fmTransmitterBus) {
    for (const entry of Object.values(window._fmTransmitterBus)) {
      const st = entry && entry.getState ? entry.getState() : null;
      if (st && st.powered && st.txEnabled && !st.muted && st.txPower >= 88 && Math.abs(st.frequency - f) <= 0.151) {
        candidates.push({
          id: entry.id,
          freq: st.frequency,
          name: st.stationName || 'Local FM TX',
          txPower: st.txPower,
          stereo: st.stereo !== false,
          audioSource: st.audioSource || 'melody',
          audioFreq: Number(st.audioFreq) || 0,
          notes: [440.0, 554.37, 659.25, 880.0, 659.25, 554.37, 440.0, 0],
          wave: 'triangle',
          tempo: 210,
        });
      }
    }
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => Math.abs(a.freq - f) - Math.abs(b.freq - f) || b.txPower - a.txPower);
  return candidates[0];
}

function _lookupTEA5767Station(freqMHz) {
  const f = Number(freqMHz);
  if (!Number.isFinite(f)) return { station: null, signalLevel: 2, stereo: false };

  const liveTx = _lookupLiveFMTransmitter(f);
  if (liveTx) {
    const diff = Math.abs(liveTx.freq - f);
    const pwrScale = Math.max(0, Math.min(3, Math.round((115 - liveTx.txPower) / 9)));
    const penalty = (diff > 0.05 ? 3 : 0) + pwrScale;
    const signalLevel = Math.max(9, Math.min(15, 15 - penalty));
    return {
      station: {
        freq: liveTx.freq,
        name: liveTx.name,
        city: 'Live FM TX',
        signal: signalLevel,
        stereo: liveTx.stereo && diff <= 0.06,
        isLiveTx: true,
        txAudioSource: liveTx.audioSource,
        txAudioFreq: liveTx.audioFreq,
        notes: liveTx.notes,
        wave: liveTx.wave,
        tempo: liveTx.tempo,
      },
      signalLevel,
      stereo: liveTx.stereo && diff <= 0.06,
    };
  }

  let best = null;
  let bestDiff = Infinity;
  for (const st of _TEA5767_INDIAN_STATIONS) {
    const diff = Math.abs(st.freq - f);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = st;
    }
  }
  if (best && bestDiff <= 0.151) {
    const penalty = bestDiff > 0.05 ? 3 : 0;
    const signalLevel = Math.max(8, best.signal - penalty);
    return { station: best, signalLevel, stereo: best.stereo && bestDiff <= 0.06 };
  }
  return { station: null, signalLevel: 2, stereo: false };
}

function _getTEA5767Player(inst) {
  let player = _tea5767AudioPlayers.get(inst.id);
  if (!player) {
    player = {
      id: inst.id,
      ctx: null,
      gainNode: null,
      synthTimer: null,
      synthOscs: new Set(),
      noiseSource: null,
      stepIdx: 0,
      playToken: 0,
      activeFreq: null,
      activeSignature: null,
      playing: false,
      simPaused: false,
      noteAmp: 0,
    };
    _tea5767AudioPlayers.set(inst.id, player);
  }
  return player;
}

function _ensureTEA5767AudioGraph(player) {
  const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
  if (sim && typeof sim._resumeAudio === 'function') {
    sim._resumeAudio();
  }
  let ctx = (sim && sim._toneCtx) || player.ctx;
  if (!ctx && typeof window !== 'undefined') {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try { ctx = new AudioCtx(); } catch (e) { ctx = null; }
    }
  }
  if (!ctx) return null;

  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    try { ctx.resume().catch(() => {}); } catch (e) {}
  }

  if (player.ctx !== ctx || !player.gainNode) {
    player.ctx = ctx;
    try {
      player.gainNode = ctx.createGain();
      if (player.gainNode.gain) player.gainNode.gain.value = 0.25;
      const masterDest = (sim && sim._toneCtx === ctx && sim._masterGainNode)
        ? sim._masterGainNode
        : ctx.destination;
      if (masterDest) {
        player.gainNode.connect(masterDest);
      }
    } catch (e) {
      player.gainNode = null;
      return null;
    }
  }
  return player.ctx;
}

function _stopTEA5767Audio(player) {
  player.playToken++;
  player.playing = false;
  player.activeFreq = null;
  player.activeSignature = null;
  player.noteAmp = 0;
  if (player.synthTimer) {
    clearTimeout(player.synthTimer);
    player.synthTimer = null;
  }
  for (const osc of player.synthOscs) {
    try { osc.stop(); } catch (e) {}
    try { osc.disconnect(); } catch (e) {}
  }
  player.synthOscs.clear();
  if (player.noiseSource) {
    try { player.noiseSource.stop(); } catch (e) {}
    try { player.noiseSource.disconnect(); } catch (e) {}
    player.noiseSource = null;
  }
}

function _startTEA5767Audio(inst, player) {
  const state = inst.runtimeState;
  const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
  if (!state || !state.powered || state.muted || state.standby || !sim || !sim.isRunning || sim.isPaused || player.simPaused) {
    _stopTEA5767Audio(player);
    return;
  }

  const freq = Number(state.frequency) || 98.3;
  const { station } = _lookupTEA5767Station(freq);
  const sig = station
    ? `${freq}|${station.isLiveTx ? 'TX' : 'ST'}|${station.name}|${station.txAudioSource || ''}|${station.txAudioFreq || 0}`
    : `${freq}|STATIC`;
  if (player.playing && player.activeSignature === sig) return;

  _stopTEA5767Audio(player);
  const token = player.playToken;
  const ctx = _ensureTEA5767AudioGraph(player);
  if (!ctx || !player.gainNode) return;

  player.playing = true;
  player.activeFreq = freq;
  player.activeSignature = sig;
  player.stepIdx = 0;

  if (!station) {
    // Soft FM static hiss between stations
    player.noteAmp = 0.14;
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      try {
        const sr = ctx.sampleRate || 44100;
        const buf = ctx.createBuffer(1, sr, sr);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < ch.length; i++) {
          ch[i] = (Math.random() * 2 - 1) * 0.04;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(player.gainNode);
        src.start(0);
        player.noiseSource = src;
      } catch (e) {}
    }
    return;
  }

  if (station && station.isLiveTx && station.txAudioSource === 'silent') {
    player.noteAmp = 0.05;
    return;
  }

  if (station && station.isLiveTx && station.txAudioSource === 'tone' && station.txAudioFreq > 0) {
    if (typeof ctx.createOscillator === 'function') {
      try {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const now = ctx.currentTime || 0;
        osc.type = 'sine';
        if (osc.frequency && typeof osc.frequency.setValueAtTime === 'function') {
          osc.frequency.setValueAtTime(station.txAudioFreq, now);
        } else if (osc.frequency) {
          osc.frequency.value = station.txAudioFreq;
        }
        if (env.gain && typeof env.gain.setValueAtTime === 'function') {
          env.gain.setValueAtTime(0.16, now);
        } else if (env.gain) {
          env.gain.value = 0.16;
        }
        osc.connect(env);
        env.connect(player.gainNode);
        if (typeof osc.start === 'function') osc.start(now);
        player.synthOscs.add(osc);
        player.noteAmp = 0.68;
      } catch (e) {}
    }
    return;
  }

  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    player.noteAmp = 0.45;
    ctx.resume().then(() => {
      if (token === player.playToken && !player.simPaused) {
        player.playing = false;
        player.activeFreq = null;
        _startTEA5767Audio(inst, player);
      }
    }).catch(() => {});
    return;
  }

  const stepNote = () => {
    const sNow = typeof window !== 'undefined' ? window.ArduinoSim : null;
    if (token !== player.playToken || !state.powered || state.muted || state.standby || !sNow || !sNow.isRunning || sNow.isPaused || player.simPaused) {
      return;
    }
    const notes = station.notes || [523.25, 659.25, 783.99, 659.25];
    const freqHz = notes[player.stepIdx % notes.length];
    player.stepIdx = (player.stepIdx + 1) % notes.length;
    const durMs = station.tempo || 200;

    if (freqHz > 0 && typeof ctx.createOscillator === 'function') {
      try {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        const now = ctx.currentTime || 0;
        const durSec = Math.max(0.06, durMs / 1000);
        osc.type = station.wave || 'triangle';
        if (osc.frequency && typeof osc.frequency.setValueAtTime === 'function') {
          osc.frequency.setValueAtTime(freqHz, now);
        } else if (osc.frequency) {
          osc.frequency.value = freqHz;
        }
        const peak = station.wave === 'sawtooth' ? 0.10 : 0.18;
        if (env.gain && typeof env.gain.setValueAtTime === 'function' && typeof env.gain.exponentialRampToValueAtTime === 'function') {
          env.gain.setValueAtTime(0.0001, now);
          env.gain.exponentialRampToValueAtTime(peak, now + 0.015);
          env.gain.exponentialRampToValueAtTime(0.0001, now + durSec * 0.92);
        } else if (env.gain) {
          env.gain.value = peak;
        }
        osc.connect(env);
        env.connect(player.gainNode);
        if (typeof osc.start === 'function') osc.start(now);
        if (typeof osc.stop === 'function') osc.stop(now + durSec);
        player.synthOscs.add(osc);
        player.noteAmp = 0.72;
        osc.onended = () => {
          player.synthOscs.delete(osc);
          try { osc.disconnect(); } catch (e) {}
          try { env.disconnect(); } catch (e) {}
        };
      } catch (e) {}
    } else {
      player.noteAmp = 0.12;
    }
    player.synthTimer = setTimeout(stepNote, durMs);
  };

  stepNote();
}

function _ensureTEA5767BusEntry(inst, sim) {
  if (!window._tea5767Bus) {
    window._tea5767Bus = {};
  }
  if (!inst.runtimeState) {
    inst.runtimeState = {};
  }
  const state = inst.runtimeState;
  const props = inst.props || (inst.props = {});

  if (!state._syncedProps) {
    const band = props.band === 'japan' ? 'japan' : 'india_eu';
    state.band = band;
    state.frequency = _clampTEA5767Freq(props.frequency ?? 98.3, band);
    state.muted = Boolean(Number(props.mute || 0));
    state.standby = Boolean(Number(props.standby || 0));
    state.stereoNoiseCancelling = true;
    state.highCutControl = true;
    state.softMute = false;
    state._syncedProps = {
      frequency: props.frequency,
      mute: props.mute,
      standby: props.standby,
      band: props.band,
    };
  } else {
    if (props.band !== state._syncedProps.band) {
      state.band = props.band === 'japan' ? 'japan' : 'india_eu';
      state._syncedProps.band = props.band;
      state.frequency = _clampTEA5767Freq(state.frequency, state.band);
    }
    if (props.frequency !== state._syncedProps.frequency) {
      state.frequency = _clampTEA5767Freq(props.frequency, state.band);
      state._syncedProps.frequency = props.frequency;
    }
    if (props.mute !== state._syncedProps.mute) {
      state.muted = Boolean(Number(props.mute || 0));
      state._syncedProps.mute = props.mute;
    }
    if (props.standby !== state._syncedProps.standby) {
      state.standby = Boolean(Number(props.standby || 0));
      state._syncedProps.standby = props.standby;
    }
  }

  const vVcc = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'VCC') : 0;
  const vGnd = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'GND') : 0;
  const vSupply = vVcc - vGnd;
  const isPowered = vSupply >= 2.5 && vSupply <= 5.5;
  state.powered = isPowered;

  const info = _lookupTEA5767Station(state.frequency);
  state.stationName = info.station ? info.station.name : 'FM Static';
  state.stationCity = info.station ? info.station.city : '';
  state.signalLevel = isPowered && !state.standby ? info.signalLevel : 0;
  state.stereo = isPowered && !state.standby && !state.muted ? info.stereo : false;

  const player = _getTEA5767Player(inst);
  const simRunning = !!(sim && sim.isRunning && !sim.isPaused);

  if (!isPowered || state.muted || state.standby || !simRunning) {
    _stopTEA5767Audio(player);
  } else {
    _startTEA5767Audio(inst, player);
  }

  // Compute analog audio output for L_OUT / R_OUT pins
  let lOut = 0;
  let rOut = 0;
  if (isPowered && !state.muted && !state.standby && simRunning) {
    const level = info.station ? (player.noteAmp > 0.05 ? player.noteAmp : 0.55) : 0.14;
    const t = typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
    const carrier = Math.sin(t * 2 * Math.PI * 3.5);
    const swing = level * 1.65;
    lOut = 1.65 + swing * carrier;
    rOut = 1.65 + swing * (state.stereo ? -carrier : carrier);
  }
  state.lOut = lOut;
  state.rOut = rOut;

  if (sim && typeof sim.setPinVoltage === 'function') {
    sim.setPinVoltage(inst, 'L_OUT', lOut);
    sim.setPinVoltage(inst, 'R_OUT', rOut);
  }

  const engine = typeof window !== 'undefined' ? window.CircuitCanvas?.engine : null;
  if (engine && typeof engine.getNetForPin === 'function') {
    for (const [pinId, val] of [['L_OUT', lOut], ['R_OUT', rOut]]) {
      const net = engine.getNetForPin(inst.id, pinId);
      if (net && !net.sources.some(s => s.type === '5v' || s.type === '3v3' || s.type === 'battery')) {
        net.voltage = val;
      }
    }
  }

  const syncFreq = (freqMHz) => {
    const f = _clampTEA5767Freq(freqMHz, state.band);
    state.frequency = f;
    props.frequency = f;
    if (state._syncedProps) state._syncedProps.frequency = f;
    const stInfo = _lookupTEA5767Station(f);
    state.stationName = stInfo.station ? stInfo.station.name : 'FM Static';
    state.stationCity = stInfo.station ? stInfo.station.city : '';
    state.signalLevel = state.powered && !state.standby ? stInfo.signalLevel : 0;
    state.stereo = state.powered && !state.standby && !state.muted ? stInfo.stereo : false;
    if (state.powered && !state.muted && !state.standby && sim?.isRunning && !sim?.isPaused) {
      _startTEA5767Audio(inst, player);
    }
    return f;
  };

  window._tea5767Bus[inst.id] = {
    id: inst.id,
    inst,
    setFrequency(freqMHz) {
      return syncFreq(freqMHz);
    },
    getFrequency() {
      return state.frequency;
    },
    setMuted(muted) {
      const m = !!muted;
      state.muted = m;
      props.mute = m ? 1 : 0;
      if (state._syncedProps) state._syncedProps.mute = props.mute;
      if (m) _stopTEA5767Audio(player);
      else if (state.powered && !state.standby && sim?.isRunning && !sim?.isPaused) _startTEA5767Audio(inst, player);
    },
    setStandby(standby) {
      const sb = !!standby;
      state.standby = sb;
      props.standby = sb ? 1 : 0;
      if (state._syncedProps) state._syncedProps.standby = props.standby;
      if (sb) _stopTEA5767Audio(player);
      else if (state.powered && !state.muted && sim?.isRunning && !sim?.isPaused) _startTEA5767Audio(inst, player);
    },
    setBandJapan(isJapan) {
      state.band = isJapan ? 'japan' : 'india_eu';
      props.band = state.band;
      if (state._syncedProps) state._syncedProps.band = props.band;
      syncFreq(state.frequency);
    },
    seek(dirUp) {
      const minF = state.band === 'japan' ? 76.0 : 87.5;
      const maxF = state.band === 'japan' ? 90.0 : 108.0;
      const stationSet = new Set(
        _TEA5767_INDIAN_STATIONS
          .map(s => s.freq)
          .filter(f => f >= minF && f <= maxF)
      );
      const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
      if (canvas && Array.isArray(canvas.components)) {
        for (const c of canvas.components) {
          if (c && c.type === 'fm_transmitter' && c.runtimeState?.powered && c.runtimeState?.txEnabled !== false && !c.runtimeState?.muted) {
            const tf = _clampTEA5767Freq(c.runtimeState.frequency ?? c.props?.frequency ?? 96.0, state.band);
            if (tf >= minF && tf <= maxF) stationSet.add(tf);
          }
        }
      }
      const stations = Array.from(stationSet).sort((a, b) => a - b);
      if (stations.length === 0) return state.frequency;
      const cur = Number(state.frequency) || minF;
      let next = cur;
      if (dirUp !== false) {
        const found = stations.find(f => f > cur + 0.05);
        next = found !== undefined ? found : stations[0];
      } else {
        const rev = [...stations].reverse().find(f => f < cur - 0.05);
        next = rev !== undefined ? rev : stations[stations.length - 1];
      }
      return syncFreq(next);
    },
    getState() {
      return {
        powered: state.powered,
        frequency: state.frequency,
        muted: state.muted,
        standby: state.standby,
        stereo: state.stereo,
        signalLevel: state.signalLevel,
        stationName: state.stationName,
        stationCity: state.stationCity,
      };
    },
    pauseAudio() {
      player.simPaused = true;
      _stopTEA5767Audio(player);
    },
    resumeAudio() {
      player.simPaused = false;
      if (state.powered && !state.muted && !state.standby) {
        _startTEA5767Audio(inst, player);
      }
    },
    stopAudio() {
      player.simPaused = false;
      state.lOut = 0;
      state.rOut = 0;
      _stopTEA5767Audio(player);
    },
  };
}

defComp({
  id: 'tea5767',
  name: 'TEA5767 FM Radio',
  category: 'Audio',
  icon: '📻',
  desc: 'I2C FM Stereo Radio Tuner Module (76–108 MHz, Address 0x60) with Indian FM station presets and stereo audio output.',
  search: 'tea5767 fm radio tuner i2c stereo indian stations audio receiver',
  width: 96,
  height: 108,

  defaultProps: {
    label: 'TEA5767 FM',
    frequency: 98.3,
    mute: 0,
    standby: 0,
    band: 'india_eu',
  },

  interactive: [
    {
      field: 'frequency',
      label: 'Freq (MHz)',
      type: 'number',
      min: 76.0,
      max: 108.0,
      step: 0.1,
    },
    {
      field: 'mute',
      label: 'Mute',
      type: 'select',
      options: [
        { value: 0, label: 'Unmuted' },
        { value: 1, label: 'Muted' },
      ],
    },
    {
      field: 'band',
      label: 'FM Band',
      type: 'select',
      options: [
        { value: 'india_eu', label: 'India / EU (87.5-108 MHz)' },
        { value: 'japan', label: 'Japan (76-90 MHz)' },
      ],
    },
  ],

  pins: [
    { id: 'L_OUT', label: 'L_OUT', type: PIN_TYPE.SIGNAL,  x: 22, y: 0,   side: 'top' },
    { id: 'R_OUT', label: 'R_OUT', type: PIN_TYPE.SIGNAL,  x: 48, y: 0,   side: 'top' },
    { id: 'ANT',   label: 'ANT',   type: PIN_TYPE.SIGNAL,  x: 74, y: 0,   side: 'top' },
    { id: 'VCC',   label: 'VCC',   type: PIN_TYPE.POWER,   x: 18, y: 108, side: 'bottom' },
    { id: 'GND',   label: 'GND',   type: PIN_TYPE.GND,     x: 38, y: 108, side: 'bottom' },
    { id: 'SDA',   label: 'SDA',   type: PIN_TYPE.DIGITAL, x: 58, y: 108, side: 'bottom' },
    { id: 'SCL',   label: 'SCL',   type: PIN_TYPE.DIGITAL, x: 78, y: 108, side: 'bottom' },
  ],

  step(inst, sim) {
    _ensureTEA5767BusEntry(inst, sim);
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const props = inst.props || {};
    const state = inst.runtimeState || {};
    const W = 96, H = 108;
    const t = sim && typeof sim.time === 'number' ? sim.time : (typeof performance !== 'undefined' ? performance.now() / 1000 : 0);

    const drawRRect = (c, rx, ry, rw, rh, rad) => {
      if (typeof roundRect === 'function') { roundRect(c, rx, ry, rw, rh, rad); return; }
      c.beginPath();
      c.moveTo(rx + rad, ry);
      c.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      c.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      c.arcTo(rx, ry + rh, rx, ry, rad);
      c.arcTo(rx, ry, rx + rw, ry, rad);
      c.closePath();
    };

    const isPowered = !!state.powered;
    const isMuted = !!state.muted || !!Number(props.mute || 0);
    const isStandby = !!state.standby;
    const freq = Number(state.frequency ?? props.frequency ?? 98.3);
    const stInfo = _lookupTEA5767Station(freq);
    const stationName = state.stationName || (stInfo.station ? stInfo.station.name : 'FM Static');
    const rssi = isPowered && !isStandby ? (state.signalLevel ?? stInfo.signalLevel) : 0;
    const isStereo = isPowered && !isStandby && !isMuted && (state.stereo ?? stInfo.stereo);

    ctx.save();
    ctx.translate(x, y);

    // 1. Telescopic antenna rod & animated RF waves when receiving a station
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(74, 10);
    ctx.lineTo(74, -14);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(74, -15, 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (isPowered && !isStandby && stInfo.station) {
      const phase = (t * 2.5) % 1;
      for (let i = 0; i < 2; i++) {
        const p = (phase + i * 0.5) % 1;
        const r = 4 + p * 11;
        const alpha = (1 - p) * 0.65;
        ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(74, -15, r, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
      }
    }

    // 2. Classic Emerald Green PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, W, H);
    pcbGrad.addColorStop(0, '#0f4c3a');
    pcbGrad.addColorStop(1, '#082c22');
    ctx.fillStyle = pcbGrad;
    drawRRect(ctx, 0, 0, W, H, 4);
    ctx.fill();
    ctx.strokeStyle = '#1f7a5c';
    ctx.lineWidth = 1;
    drawRRect(ctx, 1, 1, W - 2, H - 2, 3);
    ctx.stroke();

    // 3. 3.5mm Audio Jack block (top-left) + top pins
    ctx.fillStyle = '#1e293b';
    drawRRect(ctx, 12, 4, 42, 14, 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    const topPins = [
      { x: 22, label: 'L' },
      { x: 48, label: 'R' },
      { x: 74, label: 'ANT' },
    ];
    topPins.forEach((p) => {
      ctx.fillStyle = '#072219';
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, 9, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, 22);
    });

    // 4. TEA5767HN QFN IC + 32.768kHz Crystal
    ctx.fillStyle = '#18181b';
    drawRRect(ctx, 14, 28, 28, 22, 2);
    ctx.fill();
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#e4e4e7';
    ctx.font = 'bold 5.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TEA', 28, 37);
    ctx.fillText('5767', 28, 45);

    // 32.768 kHz silver crystal cylinder
    const xtalGrad = ctx.createLinearGradient(48, 30, 62, 30);
    xtalGrad.addColorStop(0, '#94a3b8');
    xtalGrad.addColorStop(0.5, '#e2e8f0');
    xtalGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = xtalGrad;
    drawRRect(ctx, 48, 30, 14, 7, 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.font = '4.5px monospace';
    ctx.fillText('32.768', 55, 35.5);

    // PWR & STEREO LEDs
    ctx.fillStyle = isPowered ? '#22c55e' : '#143322';
    ctx.beginPath(); ctx.arc(72, 34, 2.2, 0, Math.PI * 2); ctx.fill();
    if (isPowered) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
      ctx.beginPath(); ctx.arc(72, 34, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '4.5px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('PWR', 76, 35.5);

    ctx.fillStyle = isStereo ? '#22d3ee' : '#163038';
    ctx.beginPath(); ctx.arc(72, 43, 2.2, 0, Math.PI * 2); ctx.fill();
    if (isStereo) {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.beginPath(); ctx.arc(72, 43, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('ST', 76, 44.5);

    // 5. Mini Digital Readout Window
    ctx.fillStyle = '#04120e';
    drawRRect(ctx, 8, 55, W - 16, 30, 2.5);
    ctx.fill();
    ctx.strokeStyle = isPowered ? '#14b8a6' : '#134e4a';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = isPowered ? '#2dd4bf' : '#1f4d45';
    ctx.font = 'bold 8.5px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${freq.toFixed(1)} MHz`, 12, 66);

    // Signal bars (top-right inside display)
    const bars = Math.max(0, Math.min(5, Math.ceil(rssi / 3)));
    for (let b = 0; b < 5; b++) {
      ctx.fillStyle = (isPowered && b < bars) ? '#22d3ee' : '#133a33';
      const bh = 2 + b * 1.4;
      ctx.fillRect(70 + b * 3, 66 - bh, 2, bh);
    }

    ctx.fillStyle = isMuted ? '#f87171' : (isPowered ? '#e2e8f0' : '#2a4a42');
    ctx.font = '6px monospace';
    const shortName = isMuted ? 'MUTED' : (isStandby ? 'STANDBY' : stationName);
    ctx.fillText(shortName.slice(0, 14), 12, 79);

    // 6. Bottom I2C & Power Header Pins
    const bottomPins = [
      { x: 18, label: 'VCC' },
      { x: 38, label: 'GND' },
      { x: 58, label: 'SDA' },
      { x: 78, label: 'SCL' },
    ];
    bottomPins.forEach((p) => {
      ctx.fillStyle = '#072219';
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, H - 10, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 5.5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, H - 17);
    });

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -3, -3, W + 6, H + 6);
    }

    ctx.restore();
  },
});

class TEA5767Component extends Component {
  getPins() {
    return [
      { id: 'L_OUT', label: 'L_OUT', type: PIN_TYPE.SIGNAL,  x: 22, y: 0,   side: 'top' },
      { id: 'R_OUT', label: 'R_OUT', type: PIN_TYPE.SIGNAL,  x: 48, y: 0,   side: 'top' },
      { id: 'ANT',   label: 'ANT',   type: PIN_TYPE.SIGNAL,  x: 74, y: 0,   side: 'top' },
      { id: 'VCC',   label: 'VCC',   type: PIN_TYPE.POWER,   x: 18, y: 108, side: 'bottom' },
      { id: 'GND',   label: 'GND',   type: PIN_TYPE.GND,     x: 38, y: 108, side: 'bottom' },
      { id: 'SDA',   label: 'SDA',   type: PIN_TYPE.DIGITAL, x: 58, y: 108, side: 'bottom' },
      { id: 'SCL',   label: 'SCL',   type: PIN_TYPE.DIGITAL, x: 78, y: 108, side: 'bottom' },
    ];
  }

  update(canvas) {
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    if (sim && sim.isRunning) {
      _ensureTEA5767BusEntry(this.inst, sim);
      return;
    }
    const vVcc = this.getVoltage('VCC');
    const vGnd = this.getVoltage('GND');
    const vSupply = vVcc - vGnd;
    const isPowered = vSupply >= 2.5 && vSupply <= 5.5;
    this.runtimeState.powered = isPowered;
    if (window._tea5767Bus && window._tea5767Bus[this.id]) {
      window._tea5767Bus[this.id].stopAudio?.();
    }
  }
}

registerComponent('tea5767', TEA5767Component);

/* ═══════════════════════════════════════════════════════
   FM Transmitter Module (Si4713 / KT0803L, I2C 0x63 / 0x3E)
   ═══════════════════════════════════════════════════════ */

function _detectFMTransmitterAudioInput(inst, sim) {
  const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
  if (!canvas || !Array.isArray(canvas.wires)) {
    return { wired: false, active: false, freq: 0, source: 'none' };
  }
  const hasWire = canvas.wires.some(w =>
    (w.from?.instId === inst.id && (w.from.pinId === 'L_IN' || w.from.pinId === 'R_IN')) ||
    (w.to?.instId === inst.id && (w.to.pinId === 'L_IN' || w.to.pinId === 'R_IN'))
  );
  if (!hasWire) return { wired: false, active: false, freq: 0, source: 'none' };

  // Check if wired to an Arduino/ESP32 pin running tone()
  for (const pinId of ['L_IN', 'R_IN']) {
    if (typeof canvas._getConnectedPinNum === 'function') {
      const pinNum = canvas._getConnectedPinNum(inst.id, pinId);
      if (pinNum !== null && sim) {
        if (typeof sim.getActiveToneFreq === 'function') {
          const tf = sim.getActiveToneFreq(pinNum);
          if (tf > 0) return { wired: true, active: true, freq: tf, source: 'tone' };
        }
        const raw = sim.pinStates ? (sim.pinStates[`pin_${pinNum}`] || 0) : 0;
        if (raw > 1) return { wired: true, active: true, freq: Math.max(180, Math.min(1800, 220 + raw * 4)), source: 'tone' };
      }
    }
    // Check if wired to Function Generator or DFPlayer
    const wire = canvas.wires.find(w =>
      (w.from?.instId === inst.id && w.from.pinId === pinId) ||
      (w.to?.instId === inst.id && w.to.pinId === pinId)
    );
    if (wire) {
      const far = (wire.from.instId === inst.id && wire.from.pinId === pinId) ? wire.to : wire.from;
      const other = (canvas.components || []).find(c => c.id === far.instId);
      if (other && other.type === 'func_gen') {
        const powered = other.props?.powered ?? 1;
        const fgFreq = Number(other.runtimeState?.ch1_freq ?? other.props?.ch1_freq ?? 440);
        if (powered && fgFreq > 0) return { wired: true, active: true, freq: fgFreq, source: 'tone' };
      }
      if (other && other.type === 'dfplayer_mini' && other.runtimeState?.playing) {
        return { wired: true, active: true, freq: 0, source: 'melody' };
      }
    }
  }
  return { wired: true, active: false, freq: 0, source: 'silent' };
}

function _ensureFMTransmitterBusEntry(inst, sim) {
  if (!window._fmTransmitterBus) {
    window._fmTransmitterBus = {};
  }
  if (!inst.runtimeState) {
    inst.runtimeState = {};
  }
  const state = inst.runtimeState;
  const props = inst.props || (inst.props = {});

  if (!state._syncedProps) {
    state.frequency = _clampTEA5767Freq(props.frequency ?? 96.0, 'india_eu');
    state.stationName = String(props.stationName ?? 'Local FM 96.0');
    state.rdsText = String(props.rdsText ?? 'ArduSim Live FM Broadcast');
    state.txPower = Math.max(0, Math.min(115, Number(props.txPower ?? 115)));
    state.txEnabled = Number(props.txEnabled ?? 1) !== 0;
    state.audioMode = props.audioMode || 'auto';
    state.muted = false;
    state.stereo = true;
    state._syncedProps = {
      frequency: props.frequency,
      stationName: props.stationName,
      txPower: props.txPower,
      txEnabled: props.txEnabled,
      audioMode: props.audioMode,
    };
  } else {
    if (props.frequency !== state._syncedProps.frequency) {
      state.frequency = _clampTEA5767Freq(props.frequency, 'india_eu');
      state._syncedProps.frequency = props.frequency;
    }
    if (props.stationName !== state._syncedProps.stationName) {
      state.stationName = String(props.stationName ?? 'Local FM');
      state._syncedProps.stationName = props.stationName;
    }
    if (props.txPower !== state._syncedProps.txPower) {
      const p = Number(props.txPower);
      if (Number.isFinite(p)) state.txPower = Math.max(0, Math.min(115, p));
      state._syncedProps.txPower = props.txPower;
    }
    if (props.txEnabled !== state._syncedProps.txEnabled) {
      state.txEnabled = Number(props.txEnabled ?? 1) !== 0;
      state._syncedProps.txEnabled = props.txEnabled;
    }
    if (props.audioMode !== state._syncedProps.audioMode) {
      state.audioMode = props.audioMode || 'auto';
      state._syncedProps.audioMode = props.audioMode;
    }
  }

  const vVcc = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'VCC') : 0;
  const vGnd = (sim && typeof sim.getPinVoltage === 'function') ? sim.getPinVoltage(inst, 'GND') : 0;
  const vSupply = vVcc - vGnd;
  const isPowered = vSupply >= 2.5 && vSupply <= 5.5;
  state.powered = isPowered;

  const inputInfo = _detectFMTransmitterAudioInput(inst, sim);
  let audioSource = 'melody';
  let audioFreq = 0;
  if (state.audioMode === 'melody') {
    audioSource = 'melody';
  } else if (state.audioMode === 'input') {
    if (inputInfo.source === 'tone') {
      audioSource = 'tone';
      audioFreq = inputInfo.freq;
    } else if (inputInfo.source === 'melody') {
      audioSource = 'melody';
    } else {
      audioSource = 'silent';
    }
  } else {
    // 'auto': prefer live wired audio if present & active; otherwise play demo broadcast
    if (inputInfo.wired) {
      if (inputInfo.source === 'tone') {
        audioSource = 'tone';
        audioFreq = inputInfo.freq;
      } else if (inputInfo.source === 'melody') {
        audioSource = 'melody';
      } else {
        audioSource = 'silent';
      }
    } else {
      audioSource = 'melody';
    }
  }
  state.audioSource = audioSource;
  state.audioFreq = audioFreq;
  state.audioActive = isPowered && state.txEnabled && !state.muted && (audioSource === 'melody' || audioSource === 'tone');

  const syncFreq = (freqMHz) => {
    const f = _clampTEA5767Freq(freqMHz, 'india_eu');
    state.frequency = f;
    props.frequency = f;
    if (state._syncedProps) state._syncedProps.frequency = f;
    return f;
  };

  window._fmTransmitterBus[inst.id] = {
    id: inst.id,
    inst,
    setFrequency: syncFreq,
    getFrequency() { return state.frequency; },
    setStationName(name) {
      const s = String(name || 'Local FM').slice(0, 16);
      state.stationName = s;
      props.stationName = s;
      if (state._syncedProps) state._syncedProps.stationName = s;
    },
    setRdsText(txt) {
      state.rdsText = String(txt || '').slice(0, 64);
    },
    setTxPower(dbuv) {
      const p = Math.max(0, Math.min(115, Math.round(Number(dbuv) || 0)));
      state.txPower = p;
      state.txEnabled = p >= 88;
      props.txPower = p;
      props.txEnabled = state.txEnabled ? 1 : 0;
      if (state._syncedProps) {
        state._syncedProps.txPower = p;
        state._syncedProps.txEnabled = props.txEnabled;
      }
    },
    setTxEnabled(enabled) {
      state.txEnabled = !!enabled;
      props.txEnabled = state.txEnabled ? 1 : 0;
      if (state._syncedProps) state._syncedProps.txEnabled = props.txEnabled;
    },
    setMuted(muted) {
      state.muted = !!muted;
    },
    getState() {
      return {
        powered: state.powered,
        txEnabled: state.txEnabled,
        frequency: state.frequency,
        stationName: state.stationName,
        rdsText: state.rdsText,
        txPower: state.txPower,
        muted: state.muted,
        stereo: state.stereo,
        audioSource: state.audioSource,
        audioFreq: state.audioFreq,
        audioActive: state.audioActive,
      };
    },
    stopTx() {
      state.audioActive = false;
    },
  };
}

defComp({
  id: 'fm_transmitter',
  name: 'FM Transmitter (Si4713)',
  category: 'Audio',
  icon: '📡',
  desc: 'I2C Stereo FM Radio Transmitter with RDS (76–108 MHz, I2C 0x63 / 0x3E). Broadcasts L_IN/R_IN audio or demo music over the air to nearby TEA5767 receivers.',
  search: 'fm transmitter si4713 kt0803l qn8027 rds radio broadcast i2c audio',
  width: 96,
  height: 108,

  defaultProps: {
    label: 'FM TX',
    frequency: 96.0,
    stationName: 'Local FM 96.0',
    txPower: 115,
    txEnabled: 1,
    audioMode: 'auto',
  },

  interactive: [
    {
      field: 'frequency',
      label: 'TX Freq (MHz)',
      type: 'number',
      min: 76.0,
      max: 108.0,
      step: 0.1,
    },
    {
      field: 'stationName',
      label: 'RDS Name',
      type: 'text',
    },
    {
      field: 'txPower',
      label: 'Power (dBuV)',
      type: 'number',
      min: 88,
      max: 115,
      step: 1,
    },
    {
      field: 'txEnabled',
      label: 'RF Output',
      type: 'select',
      options: [
        { value: 1, label: 'On Air (TX)' },
        { value: 0, label: 'RF Off' },
      ],
    },
    {
      field: 'audioMode',
      label: 'Audio Src',
      type: 'select',
      options: [
        { value: 'auto', label: 'Auto (IN / Demo)' },
        { value: 'input', label: 'Audio In Only' },
        { value: 'melody', label: 'Demo Broadcast' },
      ],
    },
  ],

  pins: [
    { id: 'L_IN', label: 'L_IN', type: PIN_TYPE.SIGNAL,  x: 22, y: 0,   side: 'top' },
    { id: 'R_IN', label: 'R_IN', type: PIN_TYPE.SIGNAL,  x: 48, y: 0,   side: 'top' },
    { id: 'ANT',  label: 'ANT',  type: PIN_TYPE.SIGNAL,  x: 74, y: 0,   side: 'top' },
    { id: 'VCC',  label: 'VCC',  type: PIN_TYPE.POWER,   x: 16, y: 108, side: 'bottom' },
    { id: 'GND',  label: 'GND',  type: PIN_TYPE.GND,     x: 34, y: 108, side: 'bottom' },
    { id: 'SDA',  label: 'SDA',  type: PIN_TYPE.DIGITAL, x: 52, y: 108, side: 'bottom' },
    { id: 'SCL',  label: 'SCL',  type: PIN_TYPE.DIGITAL, x: 70, y: 108, side: 'bottom' },
    { id: 'RST',  label: 'RST',  type: PIN_TYPE.DIGITAL, x: 86, y: 108, side: 'bottom' },
  ],

  step(inst, sim) {
    _ensureFMTransmitterBusEntry(inst, sim);
  },

  draw(ctx, inst, sim) {
    const { x, y } = inst;
    const props = inst.props || {};
    const state = inst.runtimeState || {};
    const W = 96, H = 108;
    const t = sim && typeof sim.time === 'number' ? sim.time : (typeof performance !== 'undefined' ? performance.now() / 1000 : 0);

    const drawRRect = (c, rx, ry, rw, rh, rad) => {
      if (typeof roundRect === 'function') { roundRect(c, rx, ry, rw, rh, rad); return; }
      c.beginPath();
      c.moveTo(rx + rad, ry);
      c.arcTo(rx + rw, ry, rx + rw, ry + rh, rad);
      c.arcTo(rx + rw, ry + rh, rx, ry + rh, rad);
      c.arcTo(rx, ry + rh, rx, ry, rad);
      c.arcTo(rx, ry, rx + rw, ry, rad);
      c.closePath();
    };

    const isPowered = !!state.powered;
    const txOn = isPowered && (state.txEnabled !== undefined ? !!state.txEnabled : Number(props.txEnabled ?? 1) !== 0) && !state.muted && Number(state.txPower ?? props.txPower ?? 115) >= 88;
    const freq = Number(state.frequency ?? props.frequency ?? 96.0);
    const stationName = String(state.stationName ?? props.stationName ?? 'Local FM 96.0');
    const txPower = Number(state.txPower ?? props.txPower ?? 115);

    ctx.save();
    ctx.translate(x, y);

    // 1. Transmitting Whip Antenna & animated amber RF waves when ON AIR
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(74, 10);
    ctx.lineTo(74, -15);
    ctx.stroke();
    ctx.fillStyle = txOn ? '#f59e0b' : '#94a3b8';
    ctx.beginPath();
    ctx.arc(74, -16, 2.7, 0, Math.PI * 2);
    ctx.fill();

    if (txOn) {
      const phase = (t * 2.8) % 1;
      for (let i = 0; i < 3; i++) {
        const p = (phase + i / 3) % 1;
        const r = 4 + p * 14;
        const alpha = (1 - p) * 0.75;
        ctx.strokeStyle = `rgba(245, 158, 11, ${alpha.toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(74, -16, r, -Math.PI * 0.9, -Math.PI * 0.1);
        ctx.stroke();
      }
    }

    // 2. Deep Cobalt/Indigo RF PCB
    const pcbGrad = ctx.createLinearGradient(0, 0, W, H);
    pcbGrad.addColorStop(0, '#1e3a8a');
    pcbGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = pcbGrad;
    drawRRect(ctx, 0, 0, W, H, 4);
    ctx.fill();
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 1;
    drawRRect(ctx, 1, 1, W - 2, H - 2, 3);
    ctx.stroke();

    // 3. Audio Line-In Block & Top Pins
    ctx.fillStyle = '#1e293b';
    drawRRect(ctx, 12, 4, 42, 14, 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    [
      { x: 22, label: 'L_IN' },
      { x: 48, label: 'R_IN' },
      { x: 74, label: 'ANT' },
    ].forEach((p) => {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, 9, 3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 4.8px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, 22);
    });

    // 4. Si4713 QFN Chip & RF Shield Indicator
    ctx.fillStyle = '#18181b';
    drawRRect(ctx, 14, 28, 30, 22, 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 5.5px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Si4713', 29, 38);
    ctx.font = '4.5px monospace';
    ctx.fillStyle = '#93c5fd';
    ctx.fillText('FM TX', 29, 46);

    // PWR & ON-AIR LEDs
    ctx.fillStyle = isPowered ? '#22c55e' : '#143322';
    ctx.beginPath(); ctx.arc(54, 34, 2.2, 0, Math.PI * 2); ctx.fill();
    if (isPowered) {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.35)';
      ctx.beginPath(); ctx.arc(54, 34, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = '4.5px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('PWR', 59, 35.5);

    ctx.fillStyle = txOn ? '#f59e0b' : '#332410';
    ctx.beginPath(); ctx.arc(54, 43, 2.2, 0, Math.PI * 2); ctx.fill();
    if (txOn) {
      ctx.fillStyle = 'rgba(245, 158, 11, 0.4)';
      ctx.beginPath(); ctx.arc(54, 43, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = txOn ? '#fbbf24' : '#94a3b8';
    ctx.fillText('ON AIR', 59, 44.5);

    // 5. Mini Broadcast Telemetry Display
    ctx.fillStyle = '#060c1f';
    drawRRect(ctx, 8, 55, W - 16, 30, 2.5);
    ctx.fill();
    ctx.strokeStyle = txOn ? '#f59e0b' : (isPowered ? '#3b82f6' : '#1e293b');
    ctx.lineWidth = 0.8;
    ctx.stroke();

    ctx.fillStyle = txOn ? '#fbbf24' : (isPowered ? '#93c5fd' : '#334155');
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${freq.toFixed(1)} MHz`, 12, 66);

    ctx.fillStyle = txOn ? '#ef4444' : '#334155';
    ctx.font = 'bold 5.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(txOn ? `${txPower}dB` : 'OFF', W - 11, 66);

    ctx.fillStyle = isPowered ? '#e2e8f0' : '#334155';
    ctx.font = '6px monospace';
    ctx.textAlign = 'left';
    ctx.fillText((stationName || 'FM TX').slice(0, 14), 12, 79);

    // 6. Bottom Header Pins
    [
      { x: 16, label: 'VCC' },
      { x: 34, label: 'GND' },
      { x: 52, label: 'SDA' },
      { x: 70, label: 'SCL' },
      { x: 86, label: 'RST' },
    ].forEach((p) => {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#d4af37';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, H - 10, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 5px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(p.label, p.x, H - 17);
    });

    if (inst.selected && typeof drawSelectionRect === 'function') {
      drawSelectionRect(ctx, -3, -3, W + 6, H + 6);
    }

    ctx.restore();
  },
});

class FMTransmitterComponent extends Component {
  getPins() {
    return [
      { id: 'L_IN', label: 'L_IN', type: PIN_TYPE.SIGNAL,  x: 22, y: 0,   side: 'top' },
      { id: 'R_IN', label: 'R_IN', type: PIN_TYPE.SIGNAL,  x: 48, y: 0,   side: 'top' },
      { id: 'ANT',  label: 'ANT',  type: PIN_TYPE.SIGNAL,  x: 74, y: 0,   side: 'top' },
      { id: 'VCC',  label: 'VCC',  type: PIN_TYPE.POWER,   x: 16, y: 108, side: 'bottom' },
      { id: 'GND',  label: 'GND',  type: PIN_TYPE.GND,     x: 34, y: 108, side: 'bottom' },
      { id: 'SDA',  label: 'SDA',  type: PIN_TYPE.DIGITAL, x: 52, y: 108, side: 'bottom' },
      { id: 'SCL',  label: 'SCL',  type: PIN_TYPE.DIGITAL, x: 70, y: 108, side: 'bottom' },
      { id: 'RST',  label: 'RST',  type: PIN_TYPE.DIGITAL, x: 86, y: 108, side: 'bottom' },
    ];
  }

  update(canvas) {
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    if (sim && sim.isRunning) {
      _ensureFMTransmitterBusEntry(this.inst, sim);
      return;
    }
    const vVcc = this.getVoltage('VCC');
    const vGnd = this.getVoltage('GND');
    const vSupply = vVcc - vGnd;
    this.runtimeState.powered = vSupply >= 2.5 && vSupply <= 5.5;
    if (window._fmTransmitterBus && window._fmTransmitterBus[this.id]) {
      window._fmTransmitterBus[this.id].stopTx?.();
    }
  }
}

registerComponent('fm_transmitter', FMTransmitterComponent);

