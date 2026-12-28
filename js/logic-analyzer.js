/* -------------------------------------------------------
   logic-analyzer.js — Multi-channel digital Logic Analyzer
   Captures and displays digital pin states (HIGH/LOW) over time.
   Dual cursor measurement: frequency, period, duty cycle.
   ------------------------------------------------------- */

'use strict';

const LA_PIN_NAME_MAP = {
  D0: 0, D1: 1, D2: 2, D3: 3, D4: 4, D5: 5, D6: 6, D7: 7,
  D8: 8, D9: 9, D10: 10, D11: 11, D12: 12, D13: 13,
  A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19,
  GPIO0: 0, GPIO1: 1, GPIO2: 2, GPIO3: 3, GPIO4: 4, GPIO5: 5,
  GPIO6: 6, GPIO7: 7, GPIO8: 8, GPIO9: 9, GPIO10: 10, GPIO11: 11,
  GPIO12: 12, GPIO13: 13, GPIO14: 14, GPIO15: 15, GPIO16: 16,
  GPIO17: 17, GPIO18: 18, GPIO19: 19, GPIO20: 20, GPIO21: 21,
  GPIO22: 22, GPIO23: 23, GPIO24: 24, GPIO25: 25, GPIO26: 26,
  GPIO27: 27, GPIO32: 32, GPIO33: 33, GPIO34: 34, GPIO35: 35,
  GPIO36: 36, GPIO37: 37, GPIO38: 38, GPIO39: 39,
  D14: 14, D15: 15, D16: 16, D17: 17, D18: 18, D19: 19,
  D21: 21, D22: 22, D23: 23, D25: 25, D26: 26, D27: 27,
  D32: 32, D33: 33, D34: 34, D35: 35, D36: 36, D39: 39,
  'SDA': 18, 'SCL': 19, 'RX (D1)': 0, 'TX (D1)': 1,
  'SDA (GPIO21)': 21, 'SCL (GPIO22)': 22,
  'TX0 (GPIO1)': 1, 'RX0 (GPIO3)': 3,
  'PA.0': 200, 'PA.1': 201, 'PA.2': 202, 'PA.3': 203,
  'PA.4': 204, 'PA.5': 205, 'PA.6': 206, 'PA.7': 207,
  'PB.0': 210, 'PB.1': 211, 'PB.2': 212, 'PB.3': 213,
  'PB.4': 214, 'PB.5': 215, 'PB.6': 216, 'PB.7': 217,
  'PC.0': 220, 'PC.1': 221, 'PC.2': 222, 'PC.3': 223,
  'PC.4': 224, 'PC.5': 225, 'PC.6': 226, 'PC.7': 227,
  'P0.0': 200, 'P0.1': 201, 'P0.2': 202, 'P0.3': 203,
  'P0.4': 204, 'P0.5': 205, 'P0.6': 206, 'P0.7': 207,
  'P1.0': 210, 'P1.1': 211, 'P1.2': 212, 'P1.3': 213,
  'P1.4': 214, 'P1.5': 215, 'P1.6': 216, 'P1.7': 217,
  'P2.0': 220, 'P2.1': 221, 'P2.2': 222, 'P2.3': 223,
  'P2.4': 224, 'P2.5': 225, 'P2.6': 226, 'P2.7': 227,
  'P3.0': 230, 'P3.1': 231, 'P3.2': 232, 'P3.3': 233,
  'P3.4': 234, 'P3.5': 235, 'P3.6': 236, 'P3.7': 237,
};

class LogicAnalyzer {
  constructor(canvasEl) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.paused = false;

    /* Channel configuration — up to 8 digital channels */
    this.channels = [
      { pin: 'D2',  label: 'CH1', color: '#00e5ff', enabled: true },
      { pin: 'D3',  label: 'CH2', color: '#ff9800', enabled: true },
      { pin: 'D4',  label: 'CH3', color: '#4caf50', enabled: true },
      { pin: 'D5',  label: 'CH4', color: '#ff5722', enabled: true },
      { pin: 'D6',  label: 'CH5', color: '#ab47bc', enabled: true },
      { pin: 'D7',  label: 'CH6', color: '#ffee33', enabled: true },
      { pin: 'D8',  label: 'CH7', color: '#e91e63', enabled: true },
      { pin: 'D13', label: 'CH8', color: '#76ff03', enabled: true },
    ];

    /* Timing */
    this.timebase = 200; // ms per division
    this.gridDivs = 10;
    this.sampleInterval = 0; // simulation-time ms between samples (0 = every change)

    /* Data — ring buffer per channel */
    this.maxSamples = 100000;
    this.data = {};
    this.channels.forEach(ch => { this.data[ch.pin] = []; });

    /* Dual cursor measurement */
    this.cursorA = null; // Cursor A (left click) — time value in ms
    this.cursorB = null; // Cursor B (right click) — time value in ms
    this._cursorAx = null; // pixel position for rendering
    this._cursorBx = null;
    this._cursorEpoch = null; // frozen window end while cursors are active (ms)

    /* Protocol Decoder (Phase 3) */
    this.decoder = 'none'; // 'none' | 'uart_9600' | 'uart_115200' | 'i2c'

    /* Colors */
    this.BG_COLOR = '#0a0e14';
    this.GRID_COLOR = 'rgba(255,255,255,0.06)';
    this.GRID_MAJOR = 'rgba(255,255,255,0.12)';
    this.LABEL_BG = 'rgba(255,255,255,0.05)';
    this.TEXT_COLOR = 'rgba(255,255,255,0.4)';
    this.CURSOR_A_COLOR = '#ffe600';
    this.CURSOR_B_COLOR = '#00e5ff';

    /* RAF */
    this._rafId = null;
    this._resizeRaf = null;
    this._lastSimTime = 0;

    this._ro = new ResizeObserver(() => {
      if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
      this._resizeRaf = requestAnimationFrame(() => this._resize());
    });
    this._ro.observe(canvasEl.parentElement || canvasEl);
    this._resize();

    /* Drag state */
    this._dragging = null; // 'A' or 'B' or null
    this._dragOffsetX = 0;
    this._dragThreshold = 8; // px proximity to grab a cursor
    this._wasDragged = false; // suppress click after drag
    this._clickSuppressed = false; // suppress click when mousedown hit a cursor

    /* Mouse events — left click = Cursor A, right click = Cursor B, drag to reposition */
    canvasEl.addEventListener('mousedown', (e) => {
      const rect = canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const hit = this._hitTestCursor(x);
      if (hit) {
        this._dragging = hit;
        this._wasDragged = false;
        this._clickSuppressed = true;
        const cursorX = hit === 'A' ? this._cursorAx : this._cursorBx;
        this._dragOffsetX = x - (cursorX || x);
        e.preventDefault();
        canvasEl.style.cursor = 'ew-resize';
      }
    });

    canvasEl.addEventListener('mouseup', (e) => {
      if (this._dragging) {
        this._dragging = null;
        canvasEl.style.cursor = 'default';
        e.preventDefault();
        return;
      }
    });

    canvasEl.addEventListener('click', (e) => {
      if (this._clickSuppressed) { this._clickSuppressed = false; return; }
      if (this._wasDragged) { this._wasDragged = false; return; }
      const rect = canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      this._setCursorA(x);
    });
    canvasEl.addEventListener('contextmenu', (e) => {
      if (this._clickSuppressed) { this._clickSuppressed = false; e.preventDefault(); return; }
      if (this._wasDragged) { this._wasDragged = false; e.preventDefault(); return; }
      e.preventDefault();
      const rect = canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      this._setCursorB(x);
    });
    canvasEl.addEventListener('mousemove', (e) => {
      const rect = canvasEl.getBoundingClientRect();
      const x = e.clientX - rect.left;
      this._mouseX = x;

      if (this._dragging) {
        const labelW = 60;
        const plotW = canvasEl.width - labelW;
        const clampedX = Math.max(labelW, Math.min(labelW + plotW, x - this._dragOffsetX));
        const t = this._pixelToTime(clampedX);
        if (t !== null) {
          this._wasDragged = true;
          if (this._dragging === 'A') {
            this.cursorA = t;
            this._cursorAx = clampedX;
          } else {
            this.cursorB = t;
            this._cursorBx = clampedX;
          }
          // Keep A < B
          if (this.cursorA !== null && this.cursorB !== null && this.cursorA > this.cursorB) {
            [this.cursorA, this.cursorB] = [this.cursorB, this.cursorA];
            [this._cursorAx, this._cursorBx] = [this._cursorBx, this._cursorAx];
            this._dragging = this._dragging === 'A' ? 'B' : 'A';
          }
        }
        e.preventDefault();
      } else {
        canvasEl.style.cursor = this._hitTestCursor(x) ? 'ew-resize' : 'default';
      }
    });
    canvasEl.addEventListener('mouseleave', () => {
      this._mouseX = null;
      if (this._dragging) {
        this._dragging = null;
        canvasEl.style.cursor = 'default';
      }
    });

    this._startRender();
  }

  _resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth || 800;
    const h = parent.clientHeight || 150;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
  }

  _startRender() {
    const loop = () => {
      this._render();
      this._rafId = requestAnimationFrame(loop);
    };
    this._rafId = requestAnimationFrame(loop);
  }

  /* ── Cursor hit testing for drag ── */
  _hitTestCursor(x) {
    const threshold = this._dragThreshold;
    if (this._cursorAx !== null && Math.abs(x - this._cursorAx) <= threshold) return 'A';
    if (this._cursorBx !== null && Math.abs(x - this._cursorBx) <= threshold) return 'B';
    return null;
  }

  /* ── Cursor placement ── */
  _dataNow() {
    let now = 0;
    for (const ch of this.channels) {
      if (!ch.enabled) continue;
      const d = this.data[ch.pin];
      if (d.length > 0 && d[d.length - 1].t > now) now = d[d.length - 1].t;
    }
    return now;
  }

  /* Window end for display and pixel→time conversion. While any cursor is
     active the window is frozen at the placement epoch — otherwise the
     rolling window scrolls between the two clicks and ΔT picks up the scroll
     delta instead of the visual distance (e.g. 562ms for a 1ms cycle). */
  _cursorNow() {
    if (this._cursorEpoch !== null) return this._cursorEpoch;
    return this._dataNow();
  }

  _pixelToTime(x) {
    const { canvas } = this;
    const W = canvas.width;
    const labelW = 60;
    const plotW = W - labelW;
    if (x < labelW || plotW <= 0) return null;
    const windowMs = this.timebase * this.gridDivs;
    const now = this._cursorNow();
    const startT = now - windowMs;
    return startT + ((x - labelW) / plotW) * windowMs;
  }

  _timeToPixel(t, startT, windowMs, labelW, plotW) {
    return labelW + ((t - startT) / windowMs) * plotW;
  }

  _setCursorA(x) {
    const t = this._pixelToTime(x);
    if (t === null) return;
    if (this.cursorA !== null && this.cursorB !== null) {
      // Both cursors set — clicking clears both and starts fresh
      this.cursorA = null;
      this.cursorB = null;
      this._cursorAx = null;
      this._cursorBx = null;
      this._cursorEpoch = null;
    } else if (this.cursorA === null) {
      if (this._cursorEpoch === null) this._cursorEpoch = this._dataNow(); // freeze the window
      this.cursorA = t;
      this._cursorAx = x;
    } else {
      // Cursor A already set — replace it
      this.cursorA = t;
      this._cursorAx = x;
    }
  }

  _setCursorB(x) {
    const t = this._pixelToTime(x);
    if (t === null) return;
    if (this.cursorA !== null && this.cursorB !== null) {
      // Both cursors set — right-click clears both
      this.cursorA = null;
      this.cursorB = null;
      this._cursorAx = null;
      this._cursorBx = null;
      this._cursorEpoch = null;
    } else if (this.cursorB === null && this.cursorA !== null) {
      this.cursorB = t;
      this._cursorBx = x;
      // Ensure A < B
      if (this.cursorA > this.cursorB) {
        [this.cursorA, this.cursorB] = [this.cursorB, this.cursorA];
        [this._cursorAx, this._cursorBx] = [this._cursorBx, this._cursorAx];
      }
    }
  }

  /* ── Measurement calculations ── */
  _measureBetweenCursors(ch) {
    if (this.cursorA === null || this.cursorB === null) return null;
    const data = this.data[ch.pin];
    if (data.length < 2) return null;

    const tA = Math.min(this.cursorA, this.cursorB);
    const tB = Math.max(this.cursorA, this.cursorB);
    const dt = tB - tA;
    if (dt <= 0) return null;

    // Find all edges (rising and falling) across entire dataset
    const edges = [];
    for (let i = 1; i < data.length; i++) {
      const prev = data[i - 1];
      const curr = data[i];
      if (prev.v !== curr.v) {
        edges.push({ t: curr.t, type: curr.v === 1 ? 'rise' : 'fall' });
      }
    }

    // Filter edges within cursor range (with adaptive tolerance)
    const margin = dt * 0.02; // 2% of cursor range — covers a few px of placement error
    const rangeEdges = edges.filter(e => e.t >= tA - margin && e.t <= tB + margin);

    // Count rising edges in range
    const risingEdges = rangeEdges.filter(e => e.type === 'rise');

    // Calculate high time between cursors
    let highTime = 0;
    for (let i = 1; i < data.length; i++) {
      const prev = data[i - 1];
      const curr = data[i];
      const segStart = Math.max(prev.t, tA);
      const segEnd = Math.min(curr.t, tB);
      if (segEnd > segStart && prev.v === 1) {
        highTime += segEnd - segStart;
      }
    }

    // Frequency from rising edges
    let period = null;
    let frequency = null;
    if (risingEdges.length >= 2) {
      const firstT = risingEdges[0].t;
      const lastT = risingEdges[risingEdges.length - 1].t;
      period = (lastT - firstT) / (risingEdges.length - 1);
      frequency = 1000 / period; // Hz (period is in ms)
    }

    const dutyCycle = dt > 0 ? (highTime / dt) * 100 : null;

    // State at each cursor
    const stateA = this._getStateAtTime(ch, tA);
    const stateB = this._getStateAtTime(ch, tB);

    return {
      dt, period, frequency, dutyCycle,
      risingEdges: risingEdges.length, stateA, stateB,
      voltageA: stateA ? 5 : 0,
      voltageB: stateB ? 5 : 0,
    };
  }

  _getStateAtTime(ch, t) {
    const data = this.data[ch.pin];
    if (data.length === 0) return 0;
    let lastVal = data[0].v;
    for (let i = 0; i < data.length; i++) {
      if (data[i].t > t) break;
      lastVal = data[i].v;
    }
    return lastVal;
  }

  /* ── Called every simulation tick ── */
  sample(simTime, pinStates) {
    if (this.paused) return;
    /* Only deduplicate if sampleInterval > 0; otherwise record every change */
    if (this.sampleInterval > 0 && (simTime - this._lastSimTime) < this.sampleInterval) return;
    this._lastSimTime = simTime;

    const states = (pinStates && typeof pinStates === 'object') ? pinStates : {};

    for (const ch of this.channels) {
      if (!ch.enabled) continue;
      const raw = this._readChannel(ch.pin, states);
      const v = raw > 0 ? 1 : 0;
      const arr = this.data[ch.pin] || (this.data[ch.pin] = []);
      const len = arr.length;
      if (len >= 2 && arr[len - 1].v === v && arr[len - 2].v === v) {
        arr[len - 1].t = simTime;
      } else {
        arr.push({ t: simTime, v });
        if (arr.length > this.maxSamples + 512) {
          arr.splice(0, arr.length - this.maxSamples);
        }
      }
    }
  }

  _readChannel(pinName, pinStates) {
    if (!pinName || pinName === 'none') return 0;

    if (pinName.startsWith('probe:')) {
      const probeId = pinName.slice(6);
      const probe = this._findProbe(probeId);
      return probe && probe.runtimeState ? (probe.runtimeState.voltage || 0) : 0;
    }

    const pinNum = this._pinNameToNum(pinName);
    return pinNum !== null ? (pinStates[`pin_${pinNum}`] || 0) : 0;
  }

  _findProbe(probeId) {
    const canvas = window.CircuitCanvas;
    if (!canvas) return null;
    const comps = canvas.components || [];
    if (probeId.startsWith('la_probe_ch')) {
      for (let i = 0; i < comps.length; i++) {
        if (comps[i].type === probeId) return comps[i];
      }
    }
    return null;
  }

  /* Format time value with appropriate unit (µs / ms / s) */
  _formatTime(tMs) {
    if (tMs < 0.001) return (tMs * 1e6).toFixed(0) + 'ns';
    if (tMs < 1) return (tMs * 1e3).toFixed(1) + 'µs';
    if (tMs < 1000) return tMs.toFixed(1) + 'ms';
    return (tMs / 1000).toFixed(2) + 's';
  }

  getProbes() {
    const canvas = window.CircuitCanvas;
    if (!canvas) return [];
    const comps = canvas.components || [];
    const probes = [];
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i];
      if (c.type && c.type.startsWith('la_probe_ch')) {
        probes.push({ id: c.type, label: c.runtimeState?.label || c.type });
      }
    }
    return probes;
  }

  refreshProbeOptions() {
    const probes = this.getProbes();
    document.querySelectorAll('.la-ch-select').forEach(sel => {
      const prevVal = sel.value;
      const existing = sel.querySelectorAll('.probe-option');
      existing.forEach(el => el.remove());
      probes.forEach(p => {
        const opt = document.createElement('option');
        opt.value = 'probe:' + p.id;
        opt.textContent = p.label;
        opt.className = 'probe-option';
        sel.appendChild(opt);
      });
      if (prevVal && sel.querySelector(`option[value="${prevVal}"]`)) {
        sel.value = prevVal;
        const idx = parseInt(sel.dataset.ch);
        if (!isNaN(idx)) this.setChannel(idx, sel.value);
      }
    });
  }

  _isVisible() {
    if (!this.canvas) return false;
    const pane = this.canvas.closest ? this.canvas.closest('.tab-pane') : null;
    if (pane) {
      return pane.classList.contains('active') || Boolean(pane.closest('.popout-body'));
    }
    return this.canvas.offsetParent !== null || this.canvas.clientWidth > 0;
  }

  /* ── Rendering ── */
  _render() {
    if (!this._isVisible()) return;
    const { ctx, canvas } = this;
    const W = canvas.width, H = canvas.height;
    if (!W || !H) return;

    ctx.fillStyle = this.BG_COLOR;
    ctx.fillRect(0, 0, W, H);

    const activeChannels = this.channels.filter(ch => ch.enabled);
    const channelCount = activeChannels.length || 1;
    const labelW = 60;
    const plotW = W - labelW;
    const bottomPad = 10;
    const channelH = Math.floor((H - bottomPad) / channelCount);
    const windowMs = this.timebase * this.gridDivs;

    // Determine time window from data (frozen while cursors are active)
    const now = this._cursorNow();
    const startT = now - windowMs;
    const endT = now;

    // Draw grid
    this._drawGrid(ctx, labelW, plotW, H, channelCount, channelH, startT, endT);

    // Draw each channel
    activeChannels.forEach((ch, i) => {
      const y0 = i * channelH;
      const yMid = y0 + channelH / 2;
      const color = ch.color;

      // Channel separator line
      if (i > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(labelW, y0);
        ctx.lineTo(W, y0);
        ctx.stroke();
      }

      // Label background
      ctx.fillStyle = this.LABEL_BG;
      ctx.fillRect(0, y0, labelW, channelH);

      // Channel label
      ctx.fillStyle = color;
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ch.label, labelW / 2, yMid - 6);

      ctx.fillStyle = this.TEXT_COLOR;
      ctx.font = '8px JetBrains Mono, monospace';
      ctx.fillText(ch.pin, labelW / 2, yMid + 8);

      // HIGH / LOW state label
      const d = this.data[ch.pin];
      const lastVal = d.length > 0 ? d[d.length - 1].v : 0;
      ctx.fillStyle = lastVal ? color : 'rgba(255,255,255,0.2)';
      ctx.font = 'bold 7px JetBrains Mono, monospace';
      ctx.fillText(lastVal ? 'HIGH' : 'LOW', labelW / 2, yMid + 20);

      // Draw waveform
      this._drawChannelWaveform(ctx, ch, d, labelW, plotW, y0, channelH, startT, endT, color);
    });

    // Draw protocol decoder overlays (Phase 3)
    if (this.decoder && this.decoder !== 'none') {
      this._drawProtocolOverlays(ctx, labelW, plotW, H, startT, endT, windowMs, activeChannels);
    }

    // Draw cursors
    this._drawCursors(ctx, labelW, plotW, H, startT, endT, windowMs, activeChannels);

    // Bottom info bar
    this._drawInfoBar(ctx, W, H, activeChannels, startT, endT);
  }

  _drawGrid(ctx, labelW, plotW, H, channelCount, channelH, startT, endT) {
    const windowMs = endT - startT;
    if (windowMs <= 0) return;

    // Vertical time grid lines
    for (let i = 0; i <= this.gridDivs; i++) {
      const x = labelW + (i / this.gridDivs) * plotW;
      ctx.strokeStyle = i % 5 === 0 ? this.GRID_MAJOR : this.GRID_COLOR;
      ctx.lineWidth = i % 5 === 0 ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();

      // Time labels at bottom
      if (i < this.gridDivs) {
        const t = startT + (i / this.gridDivs) * windowMs;
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.font = '7px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(this._formatTime(t), x + (plotW / this.gridDivs) / 2, H - 3);
      }
    }

    // Channel HIGH/LOW reference lines
    for (let i = 0; i < channelCount; i++) {
      const y0 = i * channelH;
      const yHigh = y0 + channelH * 0.25;
      const yLow = y0 + channelH * 0.75;

      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 0.5;
      ctx.setLineDash([2, 4]);
      ctx.beginPath();
      ctx.moveTo(labelW, yLow);
      ctx.lineTo(labelW + plotW, yLow);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(labelW, yHigh);
      ctx.lineTo(labelW + plotW, yHigh);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  _drawChannelWaveform(ctx, ch, data, labelW, plotW, y0, channelH, startT, endT, color) {
    const windowMs = endT - startT;
    if (windowMs <= 0 || plotW <= 0) return;

    const yHigh = y0 + channelH * 0.25;
    const yLow = y0 + channelH * 0.75;
    const yPad = 4;

    let startVal = 0;
    if (data && data.length > 0) {
      startVal = data[0].v;
      for (let i = 0; i < data.length; i++) {
        if (data[i].t > startT) break;
        startVal = data[i].v;
      }
    }
    let currY = startVal ? (yHigh + yPad) : (yLow - yPad);

    const highIntervals = [];
    let highStart = startVal ? labelW : null;

    const pts = [{ x: labelW, y: currY }];

    if (data && data.length > 0) {
      for (let i = 0; i < data.length; i++) {
        const pt = data[i];
        if (pt.t < startT) continue;
        if (pt.t > endT) break;

        const x = Math.max(labelW, Math.min(labelW + plotW, labelW + ((pt.t - startT) / windowMs) * plotW));
        const nextY = pt.v ? (yHigh + yPad) : (yLow - yPad);

        if (nextY !== currY) {
          pts.push({ x, y: currY });
          pts.push({ x, y: nextY });

          if (pt.v) {
            highStart = x;
          } else {
            if (highStart !== null) {
              highIntervals.push([highStart, x]);
              highStart = null;
            }
          }
          currY = nextY;
        }
      }
    }

    pts.push({ x: labelW + plotW, y: currY });
    if (highStart !== null) {
      highIntervals.push([highStart, labelW + plotW]);
    }

    ctx.save();

    // 1. Soft shaded pulse background fill
    if (highIntervals.length > 0) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.08;
      const hTop = yHigh + yPad;
      const hH = (yLow - yPad) - hTop;
      for (let k = 0; k < highIntervals.length; k++) {
        const x1 = highIntervals[k][0];
        const x2 = highIntervals[k][1];
        if (x2 > x1) {
          ctx.fillRect(x1, hTop, x2 - x1, hH);
        }
      }
    }

    // 2. Smooth multi-layered glow and crisp core stroke
    ctx.strokeStyle = color;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Ambient glow layer
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 4;
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
      else ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();

    // Crisp high-contrast signal trace
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 1.8;
    ctx.shadowBlur = 0;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
      else ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();

    ctx.restore();
  }

  _drawCursors(ctx, labelW, plotW, H, startT, endT, windowMs, activeChannels) {
    if (windowMs <= 0) return;

    // Draw Cursor A
    if (this.cursorA !== null) {
      const xA = this._timeToPixel(this.cursorA, startT, windowMs, labelW, plotW);
      if (xA >= labelW && xA <= labelW + plotW) {
        this._cursorAx = xA;
        ctx.strokeStyle = this.CURSOR_A_COLOR;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(xA, 0);
        ctx.lineTo(xA, H);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cursor A label
        ctx.fillStyle = this.CURSOR_A_COLOR;
        ctx.font = 'bold 8px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('A', xA, 10);

        // Draw state dots at cursor position for each channel
        activeChannels.forEach((ch, i) => {
          const y0 = i * Math.floor(H / activeChannels.length);
          const yHigh = y0 + Math.floor(H / activeChannels.length) * 0.25 + 4;
          const yLow = y0 + Math.floor(H / activeChannels.length) * 0.75 - 4;
          const state = this._getStateAtTime(ch, this.cursorA);
          const y = state ? yHigh : yLow;
          ctx.fillStyle = ch.color;
          ctx.beginPath();
          ctx.arc(xA, y, 3, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }

    // Draw Cursor B
    if (this.cursorB !== null) {
      const xB = this._timeToPixel(this.cursorB, startT, windowMs, labelW, plotW);
      if (xB >= labelW && xB <= labelW + plotW) {
        this._cursorBx = xB;
        ctx.strokeStyle = this.CURSOR_B_COLOR;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(xB, 0);
        ctx.lineTo(xB, H);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cursor B label
        ctx.fillStyle = this.CURSOR_B_COLOR;
        ctx.font = 'bold 8px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('B', xB, 10);

        // Draw state dots at cursor position for each channel
        activeChannels.forEach((ch, i) => {
          const y0 = i * Math.floor(H / activeChannels.length);
          const yHigh = y0 + Math.floor(H / activeChannels.length) * 0.25 + 4;
          const yLow = y0 + Math.floor(H / activeChannels.length) * 0.75 - 4;
          const state = this._getStateAtTime(ch, this.cursorB);
          const y = state ? yHigh : yLow;
          ctx.fillStyle = ch.color;
          ctx.beginPath();
          ctx.arc(xB, y, 3, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    }

    // Draw measurement panel between cursors
    if (this.cursorA !== null && this.cursorB !== null) {
      const xA = this._cursorAx;
      const xB = this._cursorBx;
      if (xA != null && xB != null) {
        this._drawMeasurementPanel(ctx, xA, xB, labelW, plotW, H, activeChannels);
      }
    }

    // Single cursor readout at bottom
    if (this.cursorA !== null && this.cursorB === null) {
      const xA = this._cursorAx;
      if (xA != null && xA >= labelW) {
        ctx.fillStyle = this.CURSOR_A_COLOR;
        ctx.globalAlpha = 0.8;
        ctx.font = 'bold 8px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`A: ${this._fmtTime(this.cursorA)}`, xA, H - 2);
        ctx.globalAlpha = 1;
      }
    }
    if (this.cursorB !== null && this.cursorA === null) {
      const xB = this._cursorBx;
      if (xB != null && xB >= labelW) {
        ctx.fillStyle = this.CURSOR_B_COLOR;
        ctx.globalAlpha = 0.8;
        ctx.font = 'bold 8px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`B: ${this._fmtTime(this.cursorB)}`, xB, H - 2);
        ctx.globalAlpha = 1;
      }
    }
  }

  _drawMeasurementPanel(ctx, xA, xB, labelW, plotW, H, activeChannels) {
    const panelX = Math.min(xA, xB) + 4;
    const panelW = Math.abs(xB - xA) - 8;
    if (panelW < 60) return; // too narrow to show panel

    // Draw shaded region between cursors
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fillRect(Math.min(xA, xB), 0, Math.abs(xB - xA), H);

    // Top measurement panel
    const panelY = 2;
    const panelH = 20 + activeChannels.length * 14;
    const px = Math.min(xA, xB) + 4;

    ctx.fillStyle = 'rgba(10,14,20,0.9)';
    ctx.fillRect(px, panelY, panelW, panelH);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px, panelY, panelW, panelH);

    let y = panelY + 15;
    ctx.textAlign = 'left';

    // Delta time
    const dt = Math.abs(this.cursorB - this.cursorA);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px JetBrains Mono, monospace';
    ctx.fillText(`ΔT: ${this._fmtTime(dt)}`, px + 6, y);
    y += 14;

    // Frequency (from first active channel)
    if (activeChannels.length > 0) {
      const m = this._measureBetweenCursors(activeChannels[0]);
      if (m && m.frequency !== null) {
        ctx.fillStyle = activeChannels[0].color;
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        ctx.fillText(`f: ${this._fmtFreq(m.frequency)}`, px + 6, y);
        y += 14;
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        ctx.fillText(`f: --`, px + 6, y);
        y += 14;
      }
    }

    // Per-channel state at cursors
    activeChannels.forEach((ch) => {
      const m = this._measureBetweenCursors(ch);
      if (!m) return;
      ctx.fillStyle = ch.color;
      ctx.font = '10px JetBrains Mono, monospace';
      const stateStr = `${m.stateA ? 'HIGH' : 'LOW'} → ${m.stateB ? 'HIGH' : 'LOW'}`;
      const dutyStr = m.dutyCycle !== null ? `  Duty: ${m.dutyCycle.toFixed(1)}%` : '';
      ctx.fillText(`${ch.label}: ${stateStr}${dutyStr}`, px + 6, y);
      y += 14;
    });
  }

  _fmtTime(ms) {
    if (ms >= 1000) return (ms / 1000).toFixed(2) + 's';
    if (ms >= 1) return ms.toFixed(2) + 'ms';
    if (ms >= 0.001) return (ms * 1000).toFixed(1) + 'µs';
    return (ms * 1e6).toFixed(0) + 'ns';
  }

  _fmtFreq(hz) {
    if (hz >= 1000000) return (hz / 1000000).toFixed(2) + 'MHz';
    if (hz >= 1000) return (hz / 1000).toFixed(2) + 'kHz';
    return hz.toFixed(2) + 'Hz';
  }

  _drawInfoBar(ctx, W, H, activeChannels, startT, endT) {
    ctx.fillStyle = this.TEXT_COLOR;
    ctx.font = '8px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    const tb = this.timebase;
    const tbStr = tb < 1 ? (tb * 1000).toFixed(0) + 'µs' : tb < 1000 ? tb + 'ms' : (tb / 1000).toFixed(1) + 's';
    ctx.fillText(`${tbStr}/div · ${activeChannels.length} ch`, W - 8, 12);
    if (this._cursorEpoch !== null) {
      ctx.fillStyle = 'rgba(255,230,0,0.7)';
      ctx.fillText('HOLD', W - 8, 24);
    }

    // Measurement instructions
    if (this.cursorA === null && this.cursorB === null) {
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.textAlign = 'center';
      ctx.fillText('Click: Cursor A · Right-click: Cursor B · Drag to move · display holds while cursors set', W / 2, H - 4);
    }

    if (this.paused) {
      ctx.fillStyle = 'rgba(255,150,0,0.8)';
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', W / 2, 14);
    }
  }

  /* ── Pin name to Arduino pin number ── */
  _pinNameToNum(name) {
    return LA_PIN_NAME_MAP[name] !== undefined ? LA_PIN_NAME_MAP[name] : null;
  }

  /* ── Public API ── */
  setChannel(index, pinName) {
    if (index < 0 || index >= this.channels.length) return;
    this.channels[index].pin = pinName;
    this.data[pinName] = [];
  }

  setChannelEnabled(index, enabled) {
    if (index < 0 || index >= this.channels.length) return;
    this.channels[index].enabled = enabled;
  }

  setTimebase(ms) {
    this.timebase = parseFloat(ms) || 200;
    /* Auto-adjust max samples to fill 5 screen-worth of data */
    const windowMs = this.timebase * this.gridDivs;
    const minSamples = Math.max(1000, Math.ceil(windowMs / Math.max(this.timebase * 0.01, 0.01)) * 5);
    this.maxSamples = Math.min(200000, minSamples);
  }

  clear() {
    this.channels.forEach(ch => { this.data[ch.pin] = []; });
    this.cursorA = null;
    this.cursorB = null;
    this._cursorAx = null;
    this._cursorBx = null;
    this._cursorEpoch = null;
  }

  togglePause() {
    this.paused = !this.paused;
    return this.paused;
  }

  setPreset(name) {
    const presets = {
      i2c: { pins: ['SCL', 'SDA'], enables: [true, true] },
      uart: { pins: ['TX (D1)', 'RX (D0)'], enables: [true, true] },
      spi: { pins: ['D13', 'D11', 'D12', 'D10'], enables: [true, true, true, true] },
      onewire: { pins: ['D2'], enables: [true] },
    };
    const p = presets[name];
    if (!p) return;
    this.clear();
    this.channels.forEach((ch, i) => {
      if (i < p.pins.length && p.pins[i]) {
        ch.pin = p.pins[i];
        ch.enabled = p.enables[i];
        if (!this.data[p.pins[i]]) this.data[p.pins[i]] = [];
      } else {
        ch.enabled = false;
      }
    });
    this._syncUI();
  }

  _syncUI() {
    document.querySelectorAll('.la-ch-select').forEach(sel => {
      const idx = parseInt(sel.dataset.ch);
      if (isNaN(idx) || idx >= this.channels.length) return;
      const ch = this.channels[idx];
      if (sel.querySelector(`option[value="${ch.pin}"]`)) {
        sel.value = ch.pin;
      }
    });
  }

  destroy() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
    this._ro?.disconnect();
  }

  /* ── Export Captures (Phase 2) ── */
  _downloadFile(content, filename, mimeType = 'text/plain') {
    if (typeof window === 'undefined' || typeof document === 'undefined') return content;
    try {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (_) {}
    return content;
  }

  exportVCD() {
    const enabledChannels = this.channels.filter(ch => ch.enabled && ch.pin && ch.pin !== 'none');
    if (enabledChannels.length === 0) return '';

    const idChars = '!#$%&()*+,-./:;<=>?@[]^_`{|}~';
    const channelIds = enabledChannels.map((ch, idx) => ({
      ch,
      id: idChars[idx % idChars.length] || String.fromCharCode(33 + idx),
    }));

    const dateStr = new Date().toISOString();
    let vcd = `$date\n   ${dateStr}\n$end\n`;
    vcd += `$version\n   ArduSim v2 Logic Analyzer\n$end\n`;
    vcd += `$timescale\n   1us\n$end\n`;
    vcd += `$scope module logic_analyzer $end\n`;

    for (const { ch, id } of channelIds) {
      const label = `${ch.label}_${ch.pin}`.replace(/[^a-zA-Z0-9_]/g, '_');
      vcd += `$var wire 1 ${id} ${label} $end\n`;
    }

    vcd += `$upscope $end\n`;
    vcd += `$enddefinitions $end\n`;
    vcd += `$dumpvars\n`;

    // Initial values
    for (const { ch, id } of channelIds) {
      const samples = this.data[ch.pin] || [];
      const initVal = samples.length > 0 ? (samples[0].v ? 1 : 0) : 0;
      vcd += `${initVal}${id}\n`;
    }
    vcd += `$end\n`;

    // Group sample transitions by microsecond timestamps
    const timeMap = new Map();
    for (const { ch, id } of channelIds) {
      const samples = this.data[ch.pin] || [];
      let lastVal = null;
      for (const s of samples) {
        if (lastVal === null || s.v !== lastVal) {
          const tUs = Math.max(0, Math.round((s.t || 0) * 1000));
          if (!timeMap.has(tUs)) timeMap.set(tUs, new Map());
          timeMap.get(tUs).set(id, s.v ? 1 : 0);
          lastVal = s.v;
        }
      }
    }

    // Sort timestamps ascending
    const sortedTimes = Array.from(timeMap.keys()).sort((a, b) => a - b);
    for (const tUs of sortedTimes) {
      vcd += `#${tUs}\n`;
      const changeMap = timeMap.get(tUs);
      for (const [id, val] of changeMap.entries()) {
        vcd += `${val}${id}\n`;
      }
    }

    const filename = `logic_analyzer_${Date.now()}.vcd`;
    this._downloadFile(vcd, filename, 'text/plain');
    return vcd;
  }

  exportCSV() {
    const enabledChannels = this.channels.filter(ch => ch.enabled && ch.pin && ch.pin !== 'none');
    if (enabledChannels.length === 0) return '';

    const headers = ['Time_ms', ...enabledChannels.map(ch => `${ch.label}_${ch.pin}`)];
    let csv = headers.join(',') + '\n';

    // Collect all timestamps
    const allTimesSet = new Set();
    for (const ch of enabledChannels) {
      const samples = this.data[ch.pin] || [];
      for (const s of samples) {
        allTimesSet.add(s.t || 0);
      }
    }
    const sortedTimes = Array.from(allTimesSet).sort((a, b) => a - b);

    // Track last seen value for hold interpolation
    const lastValues = {};
    const sampleIndices = {};
    for (const ch of enabledChannels) {
      lastValues[ch.pin] = 0;
      sampleIndices[ch.pin] = 0;
    }

    for (const t of sortedTimes) {
      const row = [Number(t).toFixed(3)];
      for (const ch of enabledChannels) {
        const samples = this.data[ch.pin] || [];
        let idx = sampleIndices[ch.pin];
        while (idx < samples.length && samples[idx].t <= t) {
          lastValues[ch.pin] = samples[idx].v ? 1 : 0;
          idx++;
        }
        sampleIndices[ch.pin] = idx;
        row.push(lastValues[ch.pin]);
      }
      csv += row.join(',') + '\n';
    }

    const filename = `logic_analyzer_${Date.now()}.csv`;
    this._downloadFile(csv, filename, 'text/csv');
    return csv;
  }

  /* ── Protocol Decoders (Phase 3) ── */
  setDecoder(type) {
    this.decoder = type || 'none';
    const sel = typeof document !== 'undefined' ? document.getElementById('la-decoder') : null;
    if (sel && sel.value !== this.decoder) {
      sel.value = this.decoder;
    }
  }

  _sampleAt(samples, t, defaultVal = 1) {
    if (!samples || samples.length === 0) return defaultVal;
    let val = defaultVal;
    for (let i = 0; i < samples.length; i++) {
      if (samples[i].t > t) break;
      val = samples[i].v ? 1 : 0;
    }
    return val;
  }

  _decodeUART(samples, baudRate = 9600) {
    if (!samples || samples.length < 2) return [];
    const bitPeriod = 1000 / baudRate; // ms
    const packets = [];

    let idx = 0;
    while (idx < samples.length - 1) {
      const curr = samples[idx];
      const next = samples[idx + 1];

      // Detect falling edge from 1 to 0 (Start bit)
      if (curr.v === 1 && next.v === 0) {
        const tStart = next.t;
        // Verify start bit at center
        if (this._sampleAt(samples, tStart + bitPeriod * 0.5, 1) === 0) {
          let byteVal = 0;
          for (let b = 0; b < 8; b++) {
            const bit = this._sampleAt(samples, tStart + bitPeriod * (1.5 + b), 1);
            byteVal |= (bit << b);
          }
          const stopBit = this._sampleAt(samples, tStart + bitPeriod * 9.5, 1);
          const tEnd = tStart + bitPeriod * 10;
          const isPrintable = byteVal >= 32 && byteVal <= 126;
          const hex = '0x' + byteVal.toString(16).toUpperCase().padStart(2, '0');
          const char = isPrintable ? String.fromCharCode(byteVal) : '.';
          const label = isPrintable ? `'${char}' (${hex})` : hex;

          packets.push({
            startT: tStart,
            endT: tEnd,
            byteVal,
            char,
            hex,
            label,
            valid: stopBit === 1,
          });

          // Advance idx to samples after tEnd
          while (idx < samples.length && samples[idx].t < tEnd) {
            idx++;
          }
          continue;
        }
      }
      idx++;
    }

    return packets;
  }

  _decodeI2C(sclSamples, sdaSamples) {
    if (!sclSamples || !sdaSamples || sclSamples.length < 2 || sdaSamples.length < 2) return [];
    const packets = [];

    let byteBits = [];
    let byteStartT = 0;
    let isFirstByte = true;

    // Detect START conditions (SDA falling while SCL is HIGH)
    for (let i = 0; i < sdaSamples.length - 1; i++) {
      const sdaCurr = sdaSamples[i];
      const sdaNext = sdaSamples[i + 1];
      if (sdaCurr.v === 1 && sdaNext.v === 0) {
        const sclVal = this._sampleAt(sclSamples, sdaNext.t, 1);
        if (sclVal === 1) {
          isFirstByte = true;
          byteBits = [];
          byteStartT = sdaNext.t;
        }
      }
    }

    // Process SCL rising edges to sample SDA data bits
    for (let i = 0; i < sclSamples.length - 1; i++) {
      const sclCurr = sclSamples[i];
      const sclNext = sclSamples[i + 1];
      if (sclCurr.v === 0 && sclNext.v === 1) {
        const t = sclNext.t;
        const bit = this._sampleAt(sdaSamples, t, 1);

        if (byteBits.length === 0) byteStartT = t;
        byteBits.push(bit);

        if (byteBits.length === 9) {
          // 8 data bits + 1 ACK bit
          let byteVal = 0;
          for (let b = 0; b < 8; b++) {
            byteVal = (byteVal << 1) | byteBits[b];
          }
          const ack = byteBits[8] === 0;

          if (isFirstByte) {
            const addr = byteVal >> 1;
            const rw = (byteVal & 1) ? 'R' : 'W';
            const hex = '0x' + addr.toString(16).toUpperCase().padStart(2, '0');
            packets.push({
              startT: byteStartT,
              endT: t,
              type: 'addr',
              addr,
              rw,
              hex,
              ack,
              label: `Addr: ${hex} ${rw} [${ack ? 'ACK' : 'NACK'}]`,
            });
            isFirstByte = false;
          } else {
            const hex = '0x' + byteVal.toString(16).toUpperCase().padStart(2, '0');
            packets.push({
              startT: byteStartT,
              endT: t,
              type: 'data',
              byteVal,
              hex,
              ack,
              label: `Data: ${hex} [${ack ? 'ACK' : 'NACK'}]`,
            });
          }
          byteBits = [];
        }
      }
    }

    return packets;
  }

  _decodeSPI(sckSamples, mosiSamples, misoSamples = null, csSamples = null, mode = 0) {
    if (!sckSamples || sckSamples.length < 2 || (!mosiSamples?.length && !misoSamples?.length)) {
      return [];
    }
    const cpol = (mode >> 1) & 1;
    const cpha = mode & 1;
    // Sample on rising edge when (CPOL ^ CPHA) === 0, falling edge when 1
    const sampleRising = (cpol ^ cpha) === 0;
    const hasCs = Array.isArray(csSamples) && csSamples.length > 0;
    const packets = [];
    let mosiBits = [];
    let misoBits = [];
    let byteStartT = 0;

    for (let i = 0; i < sckSamples.length - 1; i++) {
      const prev = sckSamples[i];
      const next = sckSamples[i + 1];
      const isSampleEdge = sampleRising
        ? (prev.v === 0 && next.v === 1)
        : (prev.v === 1 && next.v === 0);
      if (!isSampleEdge) continue;

      const t = next.t;
      if (hasCs && this._sampleAt(csSamples, t, 1) === 1) {
        mosiBits = [];
        misoBits = [];
        continue;
      }

      if (mosiBits.length === 0) byteStartT = t;
      mosiBits.push(this._sampleAt(mosiSamples, t, 0));
      misoBits.push(this._sampleAt(misoSamples, t, 0));

      if (mosiBits.length === 8) {
        let mosiVal = 0;
        let misoVal = 0;
        for (let b = 0; b < 8; b++) {
          mosiVal = (mosiVal << 1) | mosiBits[b];
          misoVal = (misoVal << 1) | misoBits[b];
        }
        const mosiHex = '0x' + mosiVal.toString(16).toUpperCase().padStart(2, '0');
        const misoHex = '0x' + misoVal.toString(16).toUpperCase().padStart(2, '0');
        const hasMiso = Array.isArray(misoSamples) && misoSamples.length > 0;
        const label = hasMiso ? `TX:${mosiHex} RX:${misoHex}` : `MOSI:${mosiHex}`;
        packets.push({
          startT: byteStartT,
          endT: t,
          mosiVal,
          misoVal,
          mosiHex,
          misoHex,
          label,
        });
        mosiBits = [];
        misoBits = [];
      }
    }
    return packets;
  }

  _decodeOneWire(dqSamples) {
    if (!dqSamples || dqSamples.length < 2) return [];
    const ONEWIRE_COMMANDS = {
      0x33: 'READ_ROM',
      0x55: 'MATCH_ROM',
      0xCC: 'SKIP_ROM',
      0xF0: 'SEARCH_ROM',
      0x44: 'CONVERT_T',
      0xBE: 'READ_SCRATCH',
      0x4E: 'WRITE_SCRATCH',
    };
    const packets = [];
    let bits = [];
    let byteStartT = null;
    let i = 0;

    while (i < dqSamples.length - 1) {
      const curr = dqSamples[i];
      const next = dqSamples[i + 1];
      if (curr.v === 1 && next.v === 0) {
        const tFall = next.t;
        // Find rising edge where DQ returns HIGH
        let tRise = null;
        let j = i + 1;
        while (j < dqSamples.length) {
          if (dqSamples[j].v === 1) {
            tRise = dqSamples[j].t;
            break;
          }
          j++;
        }
        if (tRise === null) break;

        const lowDurMs = tRise - tFall;
        if (lowDurMs >= 0.35) {
          // Reset pulse (>= 350us). Look for presence pulse within 300us after release.
          let presence = false;
          for (let k = j; k < dqSamples.length - 1; k++) {
            if (dqSamples[k].t - tRise > 0.30) break;
            if (dqSamples[k].v === 1 && dqSamples[k + 1].v === 0) {
              presence = true;
              break;
            }
          }
          packets.push({
            startT: tFall,
            endT: tRise + (presence ? 0.24 : 0.05),
            type: 'reset',
            presence,
            label: presence ? 'RST [PRESENCE]' : 'RST [NO_PRES]',
          });
          bits = [];
          byteStartT = null;
          // Skip past presence window, landing on the last HIGH sample before next slot
          while (j < dqSamples.length && dqSamples[j].t < tRise + 0.30) j++;
          i = Math.max(0, j - 1);
          continue;
        } else if (lowDurMs >= 0.001) {
          // Data bit slot (LSB first): < 25us LOW = '1', >= 25us LOW = '0'
          const bit = lowDurMs < 0.025 ? 1 : 0;
          if (bits.length === 0) byteStartT = tFall;
          bits.push(bit);
          if (bits.length === 8) {
            let byteVal = 0;
            for (let b = 0; b < 8; b++) byteVal |= (bits[b] << b);
            const hex = '0x' + byteVal.toString(16).toUpperCase().padStart(2, '0');
            const cmd = ONEWIRE_COMMANDS[byteVal];
            packets.push({
              startT: byteStartT,
              endT: tRise,
              type: 'data',
              byteVal,
              hex,
              label: cmd ? `${hex} (${cmd})` : hex,
            });
            bits = [];
            byteStartT = null;
          }
          i = j;
          continue;
        }
      }
      i++;
    }
    return packets;
  }

  _drawDecodePill(ctx, labelW, plotW, y0, channelH, startT, endT, windowMs, pktStartT, pktEndT, label, fill, stroke, textColor = '#ffffff') {
    if (pktEndT < startT || pktStartT > endT) return;
    const x1 = Math.max(labelW, labelW + ((pktStartT - startT) / windowMs) * plotW);
    const x2 = Math.min(labelW + plotW, labelW + ((pktEndT - startT) / windowMs) * plotW);
    const w = Math.max(20, x2 - x1);
    const yPill = y0 + channelH * 0.12;
    const hPill = channelH * 0.28;

    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x1, yPill, w, hPill, 3);
    } else {
      ctx.rect(x1, yPill, w, hPill);
    }
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x1 + w / 2, yPill + hPill / 2);
    ctx.restore();
  }

  _drawProtocolOverlays(ctx, labelW, plotW, H, startT, endT, windowMs, activeChannels) {
    if (windowMs <= 0 || !activeChannels || activeChannels.length === 0 || this.decoder === 'none') return;

    const channelH = Math.floor(H / activeChannels.length);

    if (this.decoder.startsWith('uart')) {
      const baudMap = { uart_9600: 9600, uart_38400: 38400, uart_57600: 57600, uart_115200: 115200 };
      const baud = baudMap[this.decoder] || 9600;
      const targetCh = activeChannels.find(ch => ch.pin && (ch.pin.includes('TX') || ch.pin.includes('RX'))) || activeChannels[0];
      const chIdx = activeChannels.indexOf(targetCh);
      if (chIdx === -1) return;

      const y0 = chIdx * channelH;
      const packets = this._decodeUART(this.data[targetCh.pin] || [], baud);
      for (const pkt of packets) {
        this._drawDecodePill(
          ctx, labelW, plotW, y0, channelH, startT, endT, windowMs,
          pkt.startT, pkt.endT, pkt.label,
          pkt.valid ? 'rgba(0, 229, 255, 0.25)' : 'rgba(244, 67, 54, 0.35)',
          pkt.valid ? '#00e5ff' : '#f44336',
          pkt.valid ? '#e6edf3' : '#ffcdd2'
        );
      }
    } else if (this.decoder === 'i2c') {
      const sclCh = activeChannels.find(ch => ch.pin && ch.pin.includes('SCL')) || activeChannels[0];
      const sdaCh = activeChannels.find(ch => ch.pin && ch.pin.includes('SDA')) || activeChannels[1];
      if (!sclCh || !sdaCh) return;

      const chIdx = activeChannels.indexOf(sdaCh);
      const y0 = (chIdx !== -1 ? chIdx : 0) * channelH;
      const packets = this._decodeI2C(this.data[sclCh.pin] || [], this.data[sdaCh.pin] || []);
      for (const pkt of packets) {
        const isAddr = pkt.type === 'addr';
        this._drawDecodePill(
          ctx, labelW, plotW, y0, channelH, startT, endT, windowMs,
          pkt.startT, pkt.endT, pkt.label,
          isAddr ? 'rgba(255, 152, 0, 0.28)' : 'rgba(76, 175, 80, 0.28)',
          isAddr ? '#ff9800' : '#4caf50'
        );
      }
    } else if (this.decoder === 'spi' || this.decoder.startsWith('spi_mode')) {
      const mode = this.decoder.startsWith('spi_mode') ? (parseInt(this.decoder.slice(-1), 10) || 0) : 0;
      const sckCh = activeChannels.find(ch => ch.pin && (ch.pin.includes('SCK') || ch.pin === 'D13' || ch.pin === 'GPIO18')) || activeChannels[0];
      const mosiCh = activeChannels.find(ch => ch.pin && (ch.pin.includes('MOSI') || ch.pin === 'D11' || ch.pin === 'GPIO23')) || activeChannels[1];
      const misoCh = activeChannels.find(ch => ch.pin && (ch.pin.includes('MISO') || ch.pin === 'D12' || ch.pin === 'GPIO19')) || activeChannels[2];
      const csCh = activeChannels.find(ch => ch.pin && (ch.pin.includes('CS') || ch.pin === 'D10' || ch.pin === 'GPIO5')) || activeChannels[3];
      if (!sckCh || !mosiCh) return;

      const chIdx = activeChannels.indexOf(mosiCh);
      const y0 = (chIdx !== -1 ? chIdx : 0) * channelH;
      const packets = this._decodeSPI(
        this.data[sckCh.pin] || [],
        this.data[mosiCh.pin] || [],
        misoCh ? (this.data[misoCh.pin] || []) : null,
        csCh ? (this.data[csCh.pin] || []) : null,
        mode
      );
      for (const pkt of packets) {
        this._drawDecodePill(
          ctx, labelW, plotW, y0, channelH, startT, endT, windowMs,
          pkt.startT, pkt.endT, pkt.label,
          'rgba(171, 71, 188, 0.30)', '#ce93d8'
        );
      }
    } else if (this.decoder === 'onewire') {
      const dqCh = activeChannels[0];
      if (!dqCh) return;
      const packets = this._decodeOneWire(this.data[dqCh.pin] || []);
      for (const pkt of packets) {
        const isReset = pkt.type === 'reset';
        this._drawDecodePill(
          ctx, labelW, plotW, 0, channelH, startT, endT, windowMs,
          pkt.startT, pkt.endT, pkt.label,
          isReset ? 'rgba(255, 193, 7, 0.28)' : 'rgba(38, 166, 154, 0.30)',
          isReset ? '#ffc107' : '#26a69a'
        );
      }
    }
  }
}

window.LogicAnalyzerClass = LogicAnalyzer;
