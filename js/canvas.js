/* -------------------------------------------------------
   canvas.js — Circuit Canvas (HTML5 Canvas, drag/drop, wiring, pan/zoom)
  ------------------------------------------------------- */

'use strict'; 

function _canvasSliderProgress(value, min, max, scale) {
  const n = Number(value);
  const bounded = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min;
  if (scale === 'log' && min > 0 && max > min) {
    return (Math.log(bounded) - Math.log(min)) / (Math.log(max) - Math.log(min));
  }
  return (bounded - min) / (max - min || 1);
}

function _canvasSliderValue(progress, min, max, scale) {
  const n = Number(progress);
  const pct = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
  if (pct === 0) return min;
  if (pct === 1) return max;
  if (scale === 'log' && min > 0 && max > min) {
    return Math.exp(Math.log(min) + pct * (Math.log(max) - Math.log(min)));
  }
  return min + pct * (max - min);
}

/* ---- Hoisted IC output-pin tables (used by _readDigitalInput / _readAnalogInput) ---- */
const IC_OUTPUT_MAP = {
  ic_555: { pins: ['OUT'], activeLow: [] },
  ic_74hc00: { pins: ['Y1', 'Y2', 'Y3', 'Y4'], activeLow: [] },
  ic_74hc04: { pins: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'], activeLow: [] },
  ic_74hc08: { pins: ['Y1', 'Y2', 'Y3', 'Y4'], activeLow: [] },
  ic_74hc32: { pins: ['Y1', 'Y2', 'Y3', 'Y4'], activeLow: [] },
  ic_74hc595: { pins: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHn'], activeLow: [] },
  ic_74hc138: { pins: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'], activeLow: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'] },
  ic_74hc245: { pins: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'], activeLow: [] },
  ic_74hc74: { pins: ['Q1', 'Q1n', 'Q2', 'Q2n'], activeLow: ['Q1n', 'Q2n'] },
  ic_74hc165: { pins: ['Q7', 'Q7n'], activeLow: ['Q7n'] },
  ic_74hc193: { pins: ['Q0', 'Q1', 'Q2', 'Q3', 'TCU', 'TCD'], activeLow: ['TCU', 'TCD'] },
  ic_74hc47: { pins: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], activeLow: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] },
  ic_74hc148: { pins: ['A0', 'A1', 'A2', 'GS', 'EO'], activeLow: ['A0', 'A1', 'A2', 'GS', 'EO'] },
  ic_74hc02: { pins: ['Y1', 'Y2', 'Y3', 'Y4'], activeLow: [] },
  ic_74hc86: { pins: ['Y1', 'Y2', 'Y3', 'Y4'], activeLow: [] },
  ic_74hc139: {
    pins: ['Y0_1', 'Y1_1', 'Y2_1', 'Y3_1', 'Y0_2', 'Y1_2', 'Y2_2', 'Y3_2'],
    activeLow: ['Y0_1', 'Y1_1', 'Y2_1', 'Y3_1', 'Y0_2', 'Y1_2', 'Y2_2', 'Y3_2'],
  },
  ic_74hc153: { pins: ['Y1', 'Y2'], activeLow: [] },
  ic_74hc164: { pins: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'], activeLow: [] },
  ic_74hc4017: {
    pins: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q59'],
    activeLow: [],
  },
  lm741: { pins: ['OUT'], activeLow: [] },
  lm358: { pins: ['1OUT', '2OUT'], activeLow: [] },
  lm393: { pins: ['1OUT', '2OUT'], activeLow: [] },
  lm324: { pins: ['1OUT', '2OUT', '3OUT', '4OUT'], activeLow: [] },
  cd4066: { pins: ['SIG1B', 'SIG2B', 'SIG3B', 'SIG4B'], activeLow: [] },
  ic_74hc14: { pins: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'], activeLow: [] },
  ic_74hc283: { pins: ['S1', 'S2', 'S3', 'S4', 'C4'], activeLow: [] },
  ic_74hc85: { pins: ['QA_GT_B', 'QA_EQ_B', 'QA_LT_B'], activeLow: [] },
  ic_74hc151: { pins: ['Y', 'W'], activeLow: ['W'] },
  ic_74hc76: { pins: ['1Q', '1Qn', '2Q', '2Qn'], activeLow: ['1Qn', '2Qn'] },
  ic_8255: {
    pins: ['PA0','PA1','PA2','PA3','PA4','PA5','PA6','PA7',
           'PB0','PB1','PB2','PB3','PB4','PB5','PB6','PB7',
           'PC0','PC1','PC2','PC3','PC4','PC5','PC6','PC7'],
    activeLow: [],
  },
  ic_dac0808: { pins: ['IOUT'], activeLow: [] },
  ic_adc0804: { pins: ['DB0', 'DB1', 'DB2', 'DB3', 'DB4', 'DB5', 'DB6', 'DB7', 'INTR'], activeLow: ['INTR'] },
  ic_mcp3008: { pins: ['DOUT'], activeLow: [] },
  ic_mcp4725: { pins: ['VOUT'], activeLow: [] },
};
const IC_OUTPUT_PIN_LIST = {
  ic_555: ['OUT'],
  potentiometer: ['wiper'],
  ic_74hc00: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc04: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
  ic_74hc08: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc32: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc595: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHn'],
  ic_74hc138: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'],
  ic_74hc245: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'],
  ic_74hc74: ['Q1', 'Q1n', 'Q2', 'Q2n'],
  ic_74hc165: ['Q7', 'Q7n'],
  ic_74hc193: ['Q0', 'Q1', 'Q2', 'Q3', 'TCU', 'TCD'],
  ic_74hc47: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  ic_74hc148: ['A0', 'A1', 'A2', 'GS', 'EO'],
  ic_74hc02: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc86: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc139: ['Y0_1', 'Y1_1', 'Y2_1', 'Y3_1', 'Y0_2', 'Y1_2', 'Y2_2', 'Y3_2'],
  ic_74hc153: ['Y1', 'Y2'],
  ic_74hc164: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'],
  ic_74hc4017: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q59'],
  lm741: ['OUT'],
  lm358: ['1OUT', '2OUT'],
  lm393: ['1OUT', '2OUT'],
  lm324: ['1OUT', '2OUT', '3OUT', '4OUT'],
  cd4066: ['SIG1B', 'SIG2B', 'SIG3B', 'SIG4B'],
  ic_74hc14: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
  ic_74hc283: ['S1', 'S2', 'S3', 'S4', 'C4'],
  ic_74hc85: ['QA_GT_B', 'QA_EQ_B', 'QA_LT_B'],
  ic_74hc151: ['Y', 'W'],
  ic_74hc76: ['1Q', '1Qn', '2Q', '2Qn'],
  ic_8255: ['PA0','PA1','PA2','PA3','PA4','PA5','PA6','PA7',
            'PB0','PB1','PB2','PB3','PB4','PB5','PB6','PB7',
            'PC0','PC1','PC2','PC3','PC4','PC5','PC6','PC7'],
  ic_dac0808: ['IOUT'],
  ic_adc0804: ['DB0', 'DB1', 'DB2', 'DB3', 'DB4', 'DB5', 'DB6', 'DB7', 'INTR'],
  ic_mcp3008: ['DOUT'],
  ic_mcp4725: ['VOUT'],
};

/* Classify an IC's pins into logic-level tag groups for the properties panel.
   Returns { inputs, outputs } (digital pins only) or null when the type has no
   IC output table / nothing taggable. Inputs are only forceable when the IC has
   a class-based update() that honours props.forcedInputs. */
function classifyICTags(type, pins) {
  const spec = typeof IC_OUTPUT_MAP !== 'undefined' ? IC_OUTPUT_MAP[type] : null;
  if (!spec) return null;
  const ac = window.ArduinoComponents;
  const hasClass = !!(ac && typeof ac.getComponentClass === 'function' && ac.getComponentClass(type));
  const outSet = new Set(spec.pins);
  const inputs = [];
  const outputs = [];
  for (const p of (pins || [])) {
    if (p.type !== 'digital') continue;
    if (outSet.has(p.id)) outputs.push(p.id);
    else if (hasClass) inputs.push(p.id);
  }
  if (!inputs.length && !outputs.length) return null;
  return { inputs, outputs };
}
window.classifyICTags = classifyICTags;

const _BOARD_TYPES_SET = new Set([
  'arduino_uno', 'arduino_nano', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3',
  'esp32_cam', 'lpc2148', 'stm32f746_disco', 'pico2w', 'teensy41', 'intel_8085',
  'intel_8051', 'industrial_plc'
]);

const _EDGE_TRIGGERED_IC_TYPES = new Set([
  'ic_74hc595', 'ic_74hc74', 'ic_74hc165', 'ic_74hc193',
  'ic_74hc164', 'ic_74hc4017', 'ic_74hc76',
  'hx711', 'max6675', 'sd_card', 'u8g2_oled', 'tft_display'
]);

const _WRITE_DIGITAL_IC_OUT = {
  ic_555: ['OUT'],
  ic_74hc00: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc04: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
  ic_74hc08: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc32: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc595: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHn'],
  ic_74hc138: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'],
  ic_74hc245: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'],
  ic_74hc74: ['Q1', 'Q1n', 'Q2', 'Q2n'],
  ic_74hc165: ['Q7', 'Q7n'],
  ic_74hc193: ['Q0', 'Q1', 'Q2', 'Q3', 'TCU', 'TCD'],
  ic_74hc47: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  ic_74hc148: ['A0', 'A1', 'A2', 'GS', 'EO'],
  ic_74hc02: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc86: ['Y1', 'Y2', 'Y3', 'Y4'],
  ic_74hc139: ['Y0_1', 'Y1_1', 'Y2_1', 'Y3_1', 'Y0_2', 'Y1_2', 'Y2_2', 'Y3_2'],
  ic_74hc153: ['Y1', 'Y2'],
  ic_74hc164: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'],
  ic_74hc4017: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q59'],
  lm741: ['OUT'],
  lm358: ['1OUT', '2OUT'],
  lm393: ['1OUT', '2OUT'],
  lm324: ['1OUT', '2OUT', '3OUT', '4OUT'],
  cd4066: ['SIG1B', 'SIG2B', 'SIG3B', 'SIG4B'],
  ic_74hc14: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
  ic_74hc283: ['S1', 'S2', 'S3', 'S4', 'C4'],
  ic_74hc85: ['QA_GT_B', 'QA_EQ_B', 'QA_LT_B'],
  ic_74hc151: ['Y', 'W'],
  ic_74hc76: ['1Q', '1Qn', '2Q', '2Qn'],
  ic_8255: ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7',
            'PA0','PA1','PA2','PA3','PA4','PA5','PA6','PA7',
            'PB0','PB1','PB2','PB3','PB4','PB5','PB6','PB7',
            'PC0','PC1','PC2','PC3','PC4','PC5','PC6','PC7'],
  ic_dac0808: ['IOUT'],
  ic_adc0804: ['DB0', 'DB1', 'DB2', 'DB3', 'DB4', 'DB5', 'DB6', 'DB7', 'INTR'],
  ic_mcp3008: ['DOUT'],
  ic_mcp4725: ['VOUT'],
};

const AUTO_WIRE_SIGNAL_PALETTE = [
  '#29b6f6', // Sky Blue
  '#4ade80', // Emerald Green
  '#fbbf24', // Amber Gold
  '#fb923c', // Tangerine Orange
  '#c084fc', // Lavender Purple
  '#f472b6', // Rose Pink
  '#2dd4bf', // Mint Teal
  '#a3e635', // Lime Green
  '#60a5fa', // Cobalt Blue
  '#facc15', // Vivid Yellow
];

class CircuitCanvas {
  constructor(canvasEl, wrapperEl) {
    this.canvas = canvasEl;
    this.wrapper = wrapperEl;
    this.ctx = canvasEl.getContext('2d');

    /* State */
    this.components = [];  // { id, type, x, y, props, runtimeState, selected, rotation }
    this.wires = [];  // { id, from:{instId,pinId}, to:{instId,pinId}, color, waypoints:[], routeStyle:'orthogonal'|'bezier', bezierCtrl:{c1:{x,y},c2:{x,y}} }
    this.annotations = [];
    this.selected = null;
    this.selectedPin = null; // { inst, pin } for canvas keyboard navigation
    this.selectedWire = null;
    this.hoveredWire = null;
    this.hoveredPin = null;
    this.selectedAnnotation = null;
    this.selectedComponentLabel = null;
    this.wireJumpArcs = true; // CAD-style bridge arcs for crossing orthogonal wires
    this.wireTooltipEl = null;
    this.quickControlsEl = null;
    this._hasStandalonePower = false;

    /* Electrical engine */
    this.engine = new ElectricalEngine();

    /* Viewport */
    this.panX = 0;
    this.panY = 0;
    this.zoom = 1;
    this.GRID = 5;

    /* Interaction state machine */
    this.mode = 'idle';   // idle | dragging | annotationDragging | componentLabelDragging | panning | wiring | placing | placingText | wiredrag
    this.dragging = null;     // { inst, offsetX, offsetY }
    this.draggingAnnotation = null;
    this.draggingComponentLabel = null;
    this._touchActive = false;
    this.wiringFrom = null;     // { inst, pin, wx, wy }
    this.wireMouse = null;     // { x, y } world coords
    this.placingType = null;
    this._wireOffsets = {};       // wireId -> {hx, hy} routing hint for wire reshape
    this.draggingWire = null;     // { wireId, segIdx } — which wire segment is being dragged
    this.placingMouse = null;

    /* History */
    this.history = [];
    this.historyIdx = -1;

    /* Resize */
    this._resizeRaf = null;
    this._ro = new ResizeObserver(() => {
      if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
      this._resizeRaf = requestAnimationFrame(() => this._resize());
    });
    this._ro.observe(this.wrapper);
    this._resize();

    /* Events */
    this._bindEvents();
    this._rafId = requestAnimationFrame(() => this._render());

    /* Callbacks */
    this.onWireChanged = null;
    this.onCompChanged = null;
    this.onPinClick = null;  // (inst, pin) when user clicks a pin
    this.onContextMenu = null;

    /* Pin tooltip */
    this.tooltipEl = null;
    this._tipKey = null;

    /* Mini-Map & Pin Cross-Probing (Phase 2) */
    this.minimapVisible = false;
    this.minimapCanvas = null;
    this.minimapContainer = null;
    this.minimapDragging = false;
    this._minimapTransform = null;
    this.highlightedPin = null;

    /* Animated Current / Signal Flow (Phase 3) */
    this.animatedCurrentFlow = false;
    this.heatmapMode = false;
    this._thermalProfile = null;
    this.ercReport = null;
    this.showErcMarkers = false;
    this._ercFocusedItem = null;

    /* Wireless RF / Network propagation ripples & mesh topology */
    this._wirelessPulses = [];
    this._flyingPackets = [];
    this.showNetworkTopology = false;

    /* Performance caching flags */
    this._graphDirty = true;
    this._wireLookupDirty = true;
    this._wireCrossingsCache = null;
    this._minimapDirty = true;
    this._lastMinimapRender = 0;

    this._initMinimap();
  }

  markGraphDirty() {
    this._graphDirty = true;
    this._invalidateWirePaths();
  }

  _invalidateWirePaths() {
    this._wireLookupDirty = true;
    this._wireCrossingsCache = null;
    this._minimapDirty = true;
    if (this.wires) {
      for (let i = 0; i < this.wires.length; i++) {
        this.wires[i]._cachedPath = null;
      }
    }
  }

  /* -------------- RESIZE -------------- */
  _resize() {
    const w = this.wrapper.clientWidth;
    const h = this.wrapper.clientHeight;
    if (w === 0 || h === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this._viewportWidth = w;
    this._viewportHeight = h;
    this._dpr = dpr;
    const pixelWidth = Math.round(w * dpr);
    const pixelHeight = Math.round(h * dpr);
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.panX === 0 && this.panY === 0) {
      this.panX = w / 2 - 200;
      this.panY = h / 2 - 150;
    }
  }

  /* -------------- RENDER -------------- */
  render() {
    this._render();
  }

  _render() {
    const { ctx, canvas, zoom, panX, panY } = this;
    if (!ctx || typeof ctx.setTransform !== 'function') return;
    const dpr = this._dpr || 1;
    const width = this._viewportWidth || canvas.width;
    const height = this._viewportHeight || canvas.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Refresh active simulation states for live glowing & component updates
    const sim = window.ArduinoSim;
    const sim2 = (window.App && window.App.sim2) || window.ArduinoSim2 || null;
    if ((sim && sim.isRunning && sim.pinStates) || (sim2 && sim2.isRunning && sim2.pinStates)) {
      this.updateSimState((sim && sim.pinStates) || {});
    } else if (this._hasStandalonePower) {
      // Without a running sketch, update components that provide their own
      // voltage (bench power supply, MB102, power_5v, function generator, etc.)
      this.updateSimState({});
    }

    // Sample oscilloscope and logic analyzer from probe components — always,
    // so probe-based channels work during both running and stopped states.
    // Use simulation time (emulated ms) whenever available so probe samples,
    // pin-change samples and tick samples share one time axis; fall back to
    // the wall clock only before the first run.
    const app = window.App;
    if (app) {
      const sampleT = (sim && (sim.isRunning || sim.simTime > 0)) ? sim.simTime : performance.now();
      if (app.osc && !app.osc.paused) {
        app.osc.sample(sampleT, {});
      }
      if (app.la && !app.la.paused) {
        app.la.sample(sampleT, {});
      }
    }

    ctx.save();
    ctx.translate(panX, panY);
    ctx.scale(zoom, zoom);

    this._drawGrid(ctx);
    if (this.heatmapMode) this._drawHeatmapComponentAuras(ctx);
    this._drawCircuitLayers(ctx, true);
    this._drawLvlTags(ctx);
    try { this._drawInteractives(ctx); } catch (_e) { /* guard interactive rendering */ }
    this._drawOverlays(ctx);
    if (this.mode === 'marquee' && this._marquee) {
      ctx.save();
      const mx = Math.min(this._marquee.x1, this._marquee.x2);
      const my = Math.min(this._marquee.y1, this._marquee.y2);
      const mw = Math.abs(this._marquee.x2 - this._marquee.x1);
      const mh = Math.abs(this._marquee.y2 - this._marquee.y1);
      ctx.fillStyle = 'rgba(0, 229, 255, 0.1)';
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 1.5 / this.zoom;
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4 / this.zoom, 3 / this.zoom]);
      ctx.fillRect(mx, my, mw, mh);
      ctx.strokeRect(mx, my, mw, mh);
      ctx.restore();
    }
    if (this.heatmapMode) this._drawThermalHeatmapBadges(ctx);
    if (this.showErcMarkers && this.ercReport?.issues?.length) this._drawERCMarkers(ctx);
    this._drawNetworkTopology(ctx);
    this._drawWirelessPulses(ctx);
    this._drawFlyingPackets(ctx);
    this._drawPinHighlight(ctx);

    ctx.restore();
    if (this.heatmapMode) this._drawHeatmapLegend(ctx);
    this._renderMinimap();
    this._rafId = requestAnimationFrame(() => this._render());
  }

  _drawGrid(ctx) {
    const G = this.GRID;
    const invZ = 1 / this.zoom;
    const startX = Math.floor(-this.panX * invZ / G) * G;
    const startY = Math.floor(-this.panY * invZ / G) * G;
    const endX = startX + ((this._viewportWidth || this.canvas.width) * invZ) + G;
    const endY = startY + ((this._viewportHeight || this.canvas.height) * invZ) + G;

    if (this.zoom >= 0.5) {
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 0.5 / this.zoom;

      for (let x = startX; x <= endX; x += G) {
        ctx.beginPath();
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
        ctx.stroke();
      }
      for (let y = startY; y <= endY; y += G) {
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
        ctx.stroke();
      }
    }

    // Major grid
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1 / this.zoom;
    const MG = G * 5;
    const msX = Math.floor(-this.panX * invZ / MG) * MG;
    const msY = Math.floor(-this.panY * invZ / MG) * MG;
    for (let x = msX; x <= endX; x += MG) {
      ctx.beginPath(); ctx.moveTo(x, startY); ctx.lineTo(x, endY); ctx.stroke();
    }
    for (let y = msY; y <= endY; y += MG) {
      ctx.beginPath(); ctx.moveTo(startX, y); ctx.lineTo(endX, y); ctx.stroke();
    }

    // Origin marker
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5 / this.zoom;
    ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke();
  }

  _getSimForInst(inst) {
    const sim1 = window.ArduinoSim;
    const sim2 = (window.App && window.App.sim2) || window.ArduinoSim2 || null;
    if (!sim2) return sim1;
    const boards = this.getAllBoardInsts();
    if (boards.length < 2) return sim1;
    const boardTypes = ['arduino_uno', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'arduino_nano', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'];
    if (boardTypes.includes(inst.type)) {
      const idx = boards.indexOf(inst);
      return idx === 1 ? sim2 : sim1;
    }
    for (const wire of this.wires) {
      let otherInstId;
      if (wire.from.instId === inst.id) otherInstId = wire.to.instId;
      else if (wire.to.instId === inst.id) otherInstId = wire.from.instId;
      else continue;
      const other = this.components.find(c => c.id === otherInstId);
      if (!other || !boardTypes.includes(other.type)) continue;
      const idx = boards.indexOf(other);
      return idx === 1 ? sim2 : sim1;
    }
    return sim1;
  }

  _isBreadboardType(type) {
    return type === 'breadboard' || type === 'breadboard_small';
  }

  _drawCircuitLayers(ctx, includeGhost = false) {
    // Layer 1: Breadboards form the carrier baseplate beneath mounted parts & jumpers
    this._drawComponents(ctx, (inst) => this._isBreadboardType(inst.type), false);
    // Layer 2: Boards, ICs, sensors, actuators, and passives (plus pin headers)
    this._drawComponents(ctx, (inst) => !this._isBreadboardType(inst.type), includeGhost);
    // Layer 3: Wires always render ON TOP of breadboards and component bodies
    // so every jumper across a breadboard or component pin remains visible
    this._drawWires(ctx);
  }

  _drawComponents(ctx, filterFn = null, includeGhost = true) {
    const { COMPONENT_DEFS, getComponentClass } = window.ArduinoComponents;
    const sim1 = window.ArduinoSim;
    const sim2 = window.App && window.App.sim2;
    let simByComponentId = null;
    if (sim2) {
      const boards = this.getAllBoardInsts();
      if (boards.length >= 2) {
        simByComponentId = new Map();
        const boardIndexById = new Map();
        boards.forEach((board, index) => {
          boardIndexById.set(board.id, index);
          simByComponentId.set(board.id, index === 1 ? sim2 : sim1);
        });
        for (const wire of this.wires) {
          if (!wire.from || !wire.to) continue;
          const fromBoard = boardIndexById.get(wire.from.instId);
          const toBoard = boardIndexById.get(wire.to.instId);
          if (fromBoard !== undefined && toBoard === undefined && !simByComponentId.has(wire.to.instId)) {
            simByComponentId.set(wire.to.instId, fromBoard === 1 ? sim2 : sim1);
          }
          if (toBoard !== undefined && fromBoard === undefined && !simByComponentId.has(wire.from.instId)) {
            simByComponentId.set(wire.from.instId, toBoard === 1 ? sim2 : sim1);
          }
        }
      }
    }

    let wiredPins;
    if (this.zoom >= 0.5) {
      wiredPins = new Map();
      for (const wire of this.wires) {
        for (const endpoint of [wire.from, wire.to]) {
          if (!endpoint) continue;
          let pins = wiredPins.get(endpoint.instId);
          if (!pins) {
            pins = new Set();
            wiredPins.set(endpoint.instId, pins);
          }
          pins.add(endpoint.pinId);
        }
      }
    }

    for (const inst of this.components) {
      if (filterFn && !filterFn(inst)) continue;
      const def = COMPONENT_DEFS[inst.type];
      if (!def) continue;

      const instSim = simByComponentId
        ? (simByComponentId.get(inst.id) || sim1)
        : this._getSimForInst(inst);

      if (typeof def.step === 'function') {
        def.step(inst, instSim?.isRunning ? instSim : null);
      }

      ctx.save();
      if (inst.rotation) {
        const cx = inst.x + def.width / 2;
        const cy = inst.y + def.height / 2;
        ctx.translate(cx, cy);
        ctx.rotate(inst.rotation * Math.PI / 2);
        ctx.translate(-cx, -cy);
      }

      // Prefer class-based render() over def.draw()
      const CompClass = getComponentClass(inst.type);
      if (CompClass && typeof inst._componentInstance === 'object' && typeof inst._componentInstance.render === 'function') {
        inst._componentInstance.render(ctx, instSim?.isRunning ? instSim : null);
      } else {
        def.draw(ctx, { ...inst }, instSim?.isRunning ? instSim : null);
      }

      // Draw pins
      if (this.zoom >= 0.5) {
        this._drawPins(ctx, inst, def, instSim, wiredPins);
      }

      ctx.restore();
    }

    // Draw placing ghost
    if (includeGhost && this.mode === 'placing' && this.placingMouse && this.placingType) {
      const def = COMPONENT_DEFS[this.placingType];
      if (def) {
        const rawX = this._snap(this.placingMouse.x - def.width / 2);
        const rawY = this._snap(this.placingMouse.y - def.height / 2);
        const snapped = this._snapToBreadboard(this.placingType, rawX, rawY);
        const gx = snapped.x;
        const gy = snapped.y;
        ctx.save();
        ctx.globalAlpha = 0.5;
        def.draw(ctx, { id: '__ghost__', type: this.placingType, x: gx, y: gy, width: def.width, height: def.height, props: def.defaultProps || {}, selected: false }, null);
        ctx.restore();
      }
    }
  }

  _drawPins(ctx, inst, def, instSim, wiredPins) {
    const sim = instSim || this._getSimForInst(inst);
    const isBreadboard = this._isBreadboardType(inst.type);
    const activeWire = this.selectedWire || this.hoveredWire;
    const hoveredBbGroup = (isBreadboard && this.hoveredPin && this.hoveredPin.inst?.id === inst.id && this.engine?._breadboardGroup)
      ? this.engine._breadboardGroup(this.hoveredPin.pin.id)
      : (isBreadboard && this.wiringFrom && this.wiringFrom.inst?.id === inst.id && this.engine?._breadboardGroup)
        ? this.engine._breadboardGroup(this.wiringFrom.pin.id)
        : null;

    for (const pin of def.pins) {
      const wx = inst.x + pin.x;
      const wy = inst.y + pin.y;

      // Check if wired or directly socketed into breadboard hole
      const isSocketed = Boolean(this._directContacts && this._directContacts.has(`${inst.id}:${pin.id}`));
      const isWired = isSocketed || (wiredPins
        ? Boolean(wiredPins.get(inst.id)?.has(pin.id))
        : this.wires.some(w =>
          (w.from.instId === inst.id && w.from.pinId === pin.id) ||
          (w.to.instId === inst.id && w.to.pinId === pin.id)
        ));

      // Wiring / hover highlight
      const isWiringFrom = this.wiringFrom && this.wiringFrom.inst.id === inst.id && this.wiringFrom.pin.id === pin.id;
      const isWiringTarget = this.mode === 'wiring';
      const isHoveredPin = this.hoveredPin && this.hoveredPin.inst?.id === inst.id && this.hoveredPin.pin?.id === pin.id;
      const isActiveWireEnd = activeWire && (
        (activeWire.from?.instId === inst.id && activeWire.from?.pinId === pin.id) ||
        (activeWire.to?.instId === inst.id && activeWire.to?.pinId === pin.id)
      );
      const isSelectedPin = this.selectedPin && this.selectedPin.inst.id === inst.id && this.selectedPin.pin.id === pin.id;
      const sameHoveredBbGroup = Boolean(
        hoveredBbGroup && !isHoveredPin && this.engine?._breadboardGroup &&
        this.engine._breadboardGroup(pin.id) === hoveredBbGroup
      );

      // For breadboards, keep unused tie holes crisp (do not paint opaque grey dots over all 400 holes)
      if (isBreadboard && !isWired && !isWiringFrom && !isHoveredPin && !isSelectedPin && !isActiveWireEnd && !sameHoveredBbGroup) {
        continue;
      }

      // Get pin state
      const pinKey = `pin_${this._pinToNumber(pin.id)}`;
      const val = (sim && sim.isRunning) ? (sim.pinStates[pinKey] || 0) : 0;

      // Pin color
      let pinColor;
      if (pin.type === 'gnd') pinColor = '#666';
      else if (pin.type === 'power') pinColor = '#cc3333';
      else if (pin.type === 'pwm') pinColor = val > 0 ? `rgba(188,140,255,${0.4 + val / 255 * 0.6})` : '#555';
      else if (pin.type === 'analog') pinColor = '#e8c840';
      else pinColor = val > 0 ? '#ff5555' : '#3388cc';

      // Draw pin or breadboard tie highlight
      if (isBreadboard) {
        ctx.beginPath();
        ctx.arc(wx, wy, (isHoveredPin || isWiringFrom || isActiveWireEnd) ? 5.2 : 4.2, 0, Math.PI * 2);
        if (isWiringFrom || isHoveredPin || isActiveWireEnd) {
          ctx.fillStyle = 'rgba(0, 229, 255, 0.35)';
          ctx.fill();
          ctx.strokeStyle = '#00e5ff';
          ctx.lineWidth = 1.6 / this.zoom;
          ctx.stroke();
        } else if (sameHoveredBbGroup) {
          ctx.fillStyle = 'rgba(0, 230, 118, 0.22)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(0, 230, 118, 0.8)';
          ctx.lineWidth = 1.2 / this.zoom;
          ctx.stroke();
        } else {
          ctx.fillStyle = isSocketed ? '#00e676' : pinColor;
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.2 / this.zoom;
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.arc(wx, wy, isWired ? 5 : 4, 0, Math.PI * 2);
        ctx.fillStyle = isWiringFrom ? '#00e5ff' : (isSocketed ? '#00e676' : (isWired ? pinColor : '#3a3a3a'));
        ctx.fill();
        ctx.strokeStyle = isWiringTarget ? 'rgba(0,229,255,0.5)' : (isSocketed ? '#00c853' : (isWired ? pinColor : '#555'));
        ctx.lineWidth = 1.5 / this.zoom;
        ctx.stroke();

        if (isHoveredPin || isActiveWireEnd) {
          ctx.beginPath();
          ctx.arc(wx, wy, 7.5 / Math.max(0.75, this.zoom), 0, Math.PI * 2);
          ctx.strokeStyle = '#00e5ff';
          ctx.lineWidth = 1.8 / this.zoom;
          ctx.stroke();
        }
      }

      // Selected Pin highlight (Canvas Keyboard Navigation)
      if (isSelectedPin) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(wx, wy, 9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 229, 255, 0.3)';
        ctx.fill();
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 2 / this.zoom;
        ctx.stroke();

        // Pin badge bubble for keyboard navigation
        ctx.fillStyle = 'rgba(13, 18, 24, 0.92)';
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 1 / this.zoom;
        const pinText = `${inst.props?.label || inst.id} : ${pin.label || pin.id} [${pin.type || 'pin'}]`;
        ctx.font = `bold ${Math.max(9, 10 / this.zoom)}px 'JetBrains Mono', Consolas, monospace`;
        const textW = ctx.measureText(pinText).width;
        const padX = 6 / this.zoom;
        const boxW = textW + padX * 2;
        const boxH = 18 / this.zoom;
        const boxX = wx - boxW / 2;
        const boxY = wy - 16 / this.zoom - boxH;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, 4 / this.zoom);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(boxX, boxY, boxW, boxH);
          ctx.strokeRect(boxX, boxY, boxW, boxH);
        }
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pinText, wx, boxY + boxH / 2);
        ctx.restore();
      }

      // Hover ring
      if (isWiringTarget && !isWiringFrom) {
        ctx.beginPath();
        ctx.arc(wx, wy, 8, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(0,229,255,0.3)';
        ctx.lineWidth = 1 / this.zoom;
        ctx.stroke();
      }

      // Pin label (only when zoomed in enough) — boards have baked-in labels
      const isBoard = inst.type === 'arduino_uno' || inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam' || inst.type === 'arduino_nano' || inst.type === 'stm32f746_disco' || inst.type === 'lpc2148' || inst.type === 'pico2w' || inst.type === 'teensy41' || inst.type === 'intel_8085' || inst.type === 'intel_8051' || inst.type === 'industrial_plc';
      if (this.zoom >= 1 && !isBoard && !def.hidePinLabels) {
        ctx.fillStyle = '#888';
        ctx.font = `${8 / this.zoom}px Inter, sans-serif`;
        ctx.textAlign = pin.side === 'top' ? 'center' : 'center';
        const lx = wx;
        const ly = pin.side === 'top' ? wy - 8 / this.zoom : wy + 12 / this.zoom;
        ctx.fillText(pin.label, lx, ly);
      }
    }
  }

  // â”€â”€â”€ Wire routing (Wokwi / Tinkercad style orthogonal traces) â”€â”€â”€
  // A wire exits each pin straight out from the component side, then runs
  // horizontally/vertically with right-angle bends, avoiding component bodies.

  // Rotate a pin's local (pin.x, pin.y) offset around the component centre
  // by inst.rotation Ã— 90° CW and return the world position.
  _pinWorldPos(inst, pin) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    const def = defs && defs[inst.type];
    const cx = (def ? def.width : 40) / 2;
    const cy = (def ? def.height : 40) / 2;
    let dx = pin.x - cx;
    let dy = pin.y - cy;
    const rot = (inst.rotation || 0) % 4;
    for (let i = 0; i < rot; i++) { const t = dx; dx = -dy; dy = t; }
    return { x: inst.x + cx + dx, y: inst.y + cy + dy };
  }

  _getPinExitDir(instId, pinId) {
    const inst = this.components.find(c => c.id === instId);
    if (!inst) return { x: 0, y: 1 };
    // Breadboard sockets are interior surface tie-holes: enter/exit cleanly without a 24px overshoot stub
    if (this._isBreadboardType(inst.type)) return { x: 0, y: 0 };
    const def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS[inst.type];
    if (!def) return { x: 0, y: 1 };
    const pin = def.pins.find(p => p.id === pinId);
    if (!pin) return { x: 0, y: 1 };
    let side = pin.side;
    if (!side) {
      const w = def.width || 40, h = def.height || 40;
      side = pin.y < h * 0.5 ? 'top' : (pin.y > h * 0.5 ? 'bottom' : (pin.x < w * 0.5 ? 'left' : 'right'));
    }
    const dirs = { top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
    let d = dirs[side] || { x: 0, y: 1 };
    const rot = (inst.rotation || 0) % 4;
    for (let i = 0; i < rot; i++) d = { x: -d.y, y: d.x }; // rotate 90° clockwise
    return d;
  }

  _componentRects(ignoreInstIds = null) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    const rects = [];
    for (const c of this.components) {
      if (ignoreInstIds && ignoreInstIds.has(c.id)) continue;
      // Do not route wires miles around a breadboard baseplate when wires plug onto it
      if (this._isBreadboardType(c.type)) continue;
      const def = defs && defs[c.type];
      if (!def) continue;
      rects.push({ x: c.x - 6, y: c.y - 6, w: (def.width || 40) + 12, h: (def.height || 40) + 12 });
    }
    return rects;
  }

  // Liang—Barsky: does segment (a←b) intersect axis-aligned rect r?
  _segHitsRect(ax, ay, bx, by, r) {
    const l = r.x, t = r.y, ri = r.x + r.w, b = r.y + r.h;
    if ((ax < l && bx < l) || (ax > ri && bx > ri) || (ay < t && by < t) || (ay > b && by > b)) return false;
    let tmin = 0, tmax = 1;
    const dx = bx - ax, dy = by - ay;
    const p = [-dx, dx, -dy, dy];
    const q = [ax - l, ri - ax, ay - t, b - ay];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const r0 = q[i] / p[i];
        if (p[i] < 0) { if (r0 > tmax) return false; if (r0 > tmin) tmin = r0; }
        else { if (r0 < tmin) return false; if (r0 < tmax) tmax = r0; }
      }
    }
    return tmin <= tmax;
  }

  _scorePath(pts, ignoreInstIds = null) {
    const rects = this._componentRects(ignoreInstIds);
    let penalty = 0, len = 0;
    // Exclude stub segments only when real directional stubs exist
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      len += Math.hypot(b.x - a.x, b.y - a.y);
      if (i > 0 && i < pts.length - 2) {
        for (const r of rects) {
          if (this._segHitsRect(a.x, a.y, b.x, b.y, r)) penalty++;
        }
      }
    }
    // Penalize wire-to-wire crossings using cached segments (no recursion)
    if (this._wireSegCache) {
      for (const wSegs of this._wireSegCache) {
        if (!wSegs || wSegs.length < 2) continue;
        for (let i = 1; i < pts.length - 1; i++) {
          for (let j = 0; j < wSegs.length - 1; j++) {
            if (this._segHitsSeg(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y, wSegs[j].x, wSegs[j].y, wSegs[j + 1].x, wSegs[j + 1].y)) {
              penalty += 0.5;
            }
          }
        }
      }
    }
    return { penalty, bends: pts.length - 2, len };
  }

  _buildWireSegCache() {
    this._wireSegCache = [];
    for (const w of this.wires) {
      const p1 = this._getPinWorldPos(w.from.instId, w.from.pinId);
      const p2 = this._getPinWorldPos(w.to.instId, w.to.pinId);
      if (!p1 || !p2) continue;
      if (w.waypoints && w.waypoints.length > 0) {
        this._wireSegCache.push([p1, ...w.waypoints.map(wp => ({ x: wp.x, y: wp.y })), p2]);
      } else if (w.routeStyle === 'bezier' && w.bezierCtrl) {
        this._wireSegCache.push(this._sampleBezier(p1, w.bezierCtrl.c1, w.bezierCtrl.c2, p2, 16));
      } else {
        const d1 = this._getPinExitDir(w.from.instId, w.from.pinId);
        const d2 = this._getPinExitDir(w.to.instId, w.to.pinId);
        const STUB = 24;
        const s1 = { x: p1.x + d1.x * STUB, y: p1.y + d1.y * STUB };
        const s2 = d2 && (d2.x || d2.y) ? { x: p2.x + d2.x * STUB, y: p2.y + d2.y * STUB } : { x: p2.x, y: p2.y };
        this._wireSegCache.push([p1, s1, s2, p2]);
      }
    }
  }

  _segHitsSeg(ax, ay, bx, by, cx, cy, dx, dy) {
    const denom = (dx - cx) * (by - ay) - (bx - ax) * (dy - cy);
    if (Math.abs(denom) < 0.001) return false;
    const t = ((cx - ax) * (by - ay) - (bx - ax) * (cy - ay)) / denom;
    const u = ((cx - ax) * (dy - cy) - (dx - cx) * (cy - ay)) / denom;
    return t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99;
  }

  _laneCandidates(a, b, hint) {
    const push = (arr, v) => { if (arr.every(e => Math.abs(e - v) > 1)) arr.push(v); };
    const xLanes = [], yLanes = [];
    push(xLanes, (a.x + b.x) / 2); push(xLanes, a.x - 30); push(xLanes, a.x + 30);
    push(xLanes, b.x - 30); push(xLanes, b.x + 30);
    push(xLanes, a.x - 60); push(xLanes, a.x + 60);
    push(xLanes, b.x - 60); push(xLanes, b.x + 60);
    push(yLanes, (a.y + b.y) / 2); push(yLanes, a.y - 30); push(yLanes, a.y + 30);
    push(yLanes, b.y - 30); push(yLanes, b.y + 30);
    push(yLanes, a.y - 60); push(yLanes, a.y + 60);
    push(yLanes, b.y - 60); push(yLanes, b.y + 60);
    if (hint) { push(xLanes, hint.x); push(yLanes, hint.y); }
    return { xLanes, yLanes };
  }

  // Build an orthogonal polyline from pin1 (p1, exiting along d1) to pin2 (p2, exiting d2).
  _routePath(p1, d1, p2, d2, hint, ignoreInstIds = null) {
    this._buildWireSegCache();
    const STUB = 24;
    const hasD1 = Boolean(d1 && (d1.x || d1.y));
    const hasD2 = Boolean(d2 && (d2.x || d2.y));
    const s1 = hasD1 ? { x: p1.x + d1.x * STUB, y: p1.y + d1.y * STUB } : { x: p1.x, y: p1.y };
    const s2 = hasD2 ? { x: p2.x + d2.x * STUB, y: p2.y + d2.y * STUB } : { x: p2.x, y: p2.y };
    const a = s1, b = s2;

    const candidates = [];
    const mk = (...pts) => candidates.push([a, ...pts, b]);

    if (hint) {
      // Dragging: force the route through the cursor (orthogonal bends around it)
      mk({ x: hint.x, y: a.y }, { x: hint.x, y: b.y });
      mk({ x: a.x, y: hint.y }, { x: b.x, y: hint.y });
      mk({ x: hint.x, y: a.y }, { x: hint.x, y: hint.y }, { x: b.x, y: hint.y });
      mk({ x: a.x, y: hint.y }, { x: hint.x, y: hint.y }, { x: hint.x, y: b.y });
    } else {
      // Two L shapes
      mk({ x: b.x, y: a.y });          // horizontal then vertical
      mk({ x: a.x, y: b.y });          // vertical then horizontal

      // Z shapes through lanes
      const { xLanes, yLanes } = this._laneCandidates(a, b, hint);
      for (const lane of xLanes) mk({ x: lane, y: a.y }, { x: lane, y: b.y });
      for (const lane of yLanes) mk({ x: a.x, y: lane }, { x: b.x, y: lane });
    }

    // Pick the best candidate: least body crossings, then fewest bends, then shortest
    let best = null, bestScore = null;
    for (const cand of candidates) {
      const sc = this._scorePath(cand, ignoreInstIds);
      if (!bestScore ||
        sc.penalty < bestScore.penalty ||
        (sc.penalty === bestScore.penalty && sc.bends < bestScore.bends) ||
        (sc.penalty === bestScore.penalty && sc.bends === bestScore.bends && sc.len < bestScore.len)) {
        best = cand;
        bestScore = sc;
      }
    }
    const core = best || [a, b];
    return [...(hasD1 ? [p1] : []), ...core, ...(hasD2 ? [p2] : [])];
  }

  _wirePath(wire) {
    if (wire._cachedPath) return wire._cachedPath;
    const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
    const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
    if (!p1 || !p2) return null;

    let pathData;
    if (wire.routeStyle === 'bezier') {
      const d1 = this._getPinExitDir(wire.from.instId, wire.from.pinId);
      const d2 = this._getPinExitDir(wire.to.instId, wire.to.pinId);
      const ctrl = wire.bezierCtrl || this._autoBezierCtrl(p1, d1, p2, d2);
      pathData = { type: 'bezier', p1, c1: ctrl.c1, c2: ctrl.c2, p2 };
    } else if (wire.waypoints && Array.isArray(wire.waypoints) && wire.waypoints.length > 0) {
      pathData = { type: 'orthogonal', pts: [p1, ...wire.waypoints.map(wp => ({ x: wp.x, y: wp.y })), p2] };
    } else {
      const d1 = this._getPinExitDir(wire.from.instId, wire.from.pinId);
      const d2 = this._getPinExitDir(wire.to.instId, wire.to.pinId);
      const off = this._wireOffsets && this._wireOffsets[wire.id];
      const hint = off && Number.isFinite(off.hx) ? { x: off.hx, y: off.hy } : null;
      const ignoreInstIds = new Set([wire.from.instId, wire.to.instId]);
      pathData = { type: 'orthogonal', pts: this._routePath(p1, d1, p2, d2, hint, ignoreInstIds) };
    }
    wire._cachedPath = pathData;
    return pathData;
  }

  _autoBezierCtrl(p1, d1, p2, d2) {
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const scale = Math.max(40, dist * 0.4);
    return {
      c1: { x: p1.x + d1.x * scale, y: p1.y + d1.y * scale },
      c2: { x: p2.x + d2.x * scale, y: p2.y + d2.y * scale }
    };
  }

  _sampleBezier(p1, c1, c2, p2, steps) {
    steps = steps || 20;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      pts.push({
        x: u * u * u * p1.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p2.x,
        y: u * u * u * p1.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p2.y
      });
    }
    return pts;
  }

  _distToBezier(px, py, p1, c1, c2, p2) {
    const samples = this._sampleBezier(p1, c1, c2, p2, 24);
    let minDist = Infinity;
    for (let i = 0; i < samples.length - 1; i++) {
      const d = this._distToSegment(px, py, samples[i].x, samples[i].y, samples[i + 1].x, samples[i + 1].y);
      if (d < minDist) minDist = d;
    }
    return minDist;
  }

  _drawWires(ctx) {
    let fallbackSignalIdx = 0;

    for (const wire of this.wires) {
      const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
      const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
      if (!p1 || !p2) continue;

      const isSelected = this.selectedWire && this.selectedWire.id === wire.id;
      const isHovered = !isSelected && this.hoveredWire && this.hoveredWire.id === wire.id;

      // Determine color: explicit/assigned color takes priority, otherwise deterministic semantic/colorful auto-color
      let color;
      if (wire.color) {
        color = wire.color;
      } else {
        color = this._getSemanticWireColor(wire.from.instId, wire.from.pinId, wire.to.instId, wire.to.pinId);
        if (!color) {
          color = AUTO_WIRE_SIGNAL_PALETTE[fallbackSignalIdx % AUTO_WIRE_SIGNAL_PALETTE.length];
          fallbackSignalIdx++;
        }
      }

      const pathData = this._wirePath(wire);
      if (pathData) this._drawWire(ctx, pathData, color, isSelected, wire, isHovered);
    }

    // Active wire preview (always orthogonal during wiring)
    if (this.mode === 'wiring' && this.wiringFrom && this.wireMouse) {
      const fromInstId = this.wiringFrom.inst?.id || this.wiringFrom.instId;
      const fromPinId = this.wiringFrom.pin?.id || this.wiringFrom.pinId;
      const p1 = { x: this.wiringFrom.wx, y: this.wiringFrom.wy };
      const d1 = this._getPinExitDir(fromInstId, fromPinId);
      const pts = this._routePath(p1, d1, this.wireMouse, null, this.wireMouse);
      const previewColor = this._pickAutoWireColor(fromInstId, fromPinId, null, null);
      this._drawWire(ctx, { type: 'orthogonal', pts }, previewColor, true, null, false);
    }
  }

  _drawWire(ctx, pathData, color, highlighted, wire, hovered = false) {
    if (!pathData) return;
    ctx.save();

    if (pathData.type === 'bezier') {
      this._drawBezierWire(ctx, pathData, color, highlighted, wire, hovered);
    } else {
      this._drawOrthogonalWire(ctx, pathData.pts, color, highlighted, wire, hovered);
    }

    ctx.restore();
  }

  _buildOrthogonalPath(ctx, pts, wire) {
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);

    if (!this.wireJumpArcs || !wire || pts.length < 2) {
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      return;
    }

    const arcRadius = 5;
    const minMargin = 8;

    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];

      // Only horizontal segments jump over vertical segments
      const isHorizontal = Math.abs(p1.y - p2.y) < 0.5 && Math.abs(p1.x - p2.x) >= 16;
      if (!isHorizontal) {
        ctx.lineTo(p2.x, p2.y);
        continue;
      }

      const y = p1.y;
      const xMin = Math.min(p1.x, p2.x);
      const xMax = Math.max(p1.x, p2.x);
      const movingRight = p2.x > p1.x;

      let filtered = null;
      if (this._wireCrossingsCache && this._wireCrossingsCache.has(wire.id)) {
        filtered = this._wireCrossingsCache.get(wire.id)[i];
      }

      if (!filtered) {
        // Find all vertical crossings with other wires
        const crossings = [];
        for (const otherWire of this.wires) {
          if (!otherWire || otherWire.id === wire.id) continue;
          // Don't jump over wires sharing a terminal pin (common net junction)
          if (otherWire.from?.instId === wire.from?.instId && otherWire.from?.pinId === wire.from?.pinId) continue;
          if (otherWire.from?.instId === wire.to?.instId && otherWire.from?.pinId === wire.to?.pinId) continue;
          if (otherWire.to?.instId === wire.from?.instId && otherWire.to?.pinId === wire.from?.pinId) continue;
          if (otherWire.to?.instId === wire.to?.instId && otherWire.to?.pinId === wire.to?.pinId) continue;

          const otherPath = this._wirePath(otherWire);
          if (!otherPath || otherPath.type !== 'orthogonal' || !otherPath.pts) continue;
          const opts = otherPath.pts;

          for (let j = 0; j < opts.length - 1; j++) {
            const o1 = opts[j];
            const o2 = opts[j + 1];
            // Check if other segment is vertical
            if (Math.abs(o1.x - o2.x) < 0.5) {
              const vx = o1.x;
              const vyMin = Math.min(o1.y, o2.y);
              const vyMax = Math.max(o1.y, o2.y);

              if (vx >= xMin + minMargin && vx <= xMax - minMargin &&
                  y >= vyMin + minMargin && y <= vyMax - minMargin) {
                crossings.push(vx);
              }
            }
          }
        }

        // Sort crossings in travel direction
        if (movingRight) {
          crossings.sort((a, b) => a - b);
        } else {
          crossings.sort((a, b) => b - a);
        }

        // Deduplicate crossings that are too close
        filtered = [];
        for (const cx of crossings) {
          if (filtered.length === 0 || Math.abs(cx - filtered[filtered.length - 1]) >= arcRadius * 2.2) {
            filtered.push(cx);
          }
        }

        if (!this._wireCrossingsCache) this._wireCrossingsCache = new Map();
        if (!this._wireCrossingsCache.has(wire.id)) this._wireCrossingsCache.set(wire.id, {});
        this._wireCrossingsCache.get(wire.id)[i] = filtered;
      }

      if (filtered.length === 0) {
        ctx.lineTo(p2.x, p2.y);
        continue;
      }

      for (const cx of filtered) {
        if (movingRight) {
          ctx.lineTo(cx - arcRadius, y);
          ctx.arc(cx, y, arcRadius, Math.PI, 0, false);
        } else {
          ctx.lineTo(cx + arcRadius, y);
          ctx.arc(cx, y, arcRadius, 0, Math.PI, true);
        }
      }

      ctx.lineTo(p2.x, p2.y);
    }
  }

  _isDarkWireColor(color) {
    if (!color || typeof color !== 'string') return false;
    const c = color.trim().toLowerCase();
    if (c === 'black') return true;
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(c);
    if (!m) return false;
    let hex = m[1];
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 88;
  }

  _strokeWireGeometry(ctx, buildPathFn, startPt, endPt, color, highlighted, hovered, wire) {
    const isHovered = !!hovered && !highlighted;
    const baseWidth = highlighted ? (4.2 / this.zoom) : (isHovered ? (3.8 / this.zoom) : (3.0 / this.zoom));
    const isDark = this._isDarkWireColor(color);

    // Selection or hover halo behind wire
    if (highlighted) {
      ctx.save();
      ctx.strokeStyle = 'rgba(0,229,255,0.32)';
      ctx.lineWidth = 10 / this.zoom;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      buildPathFn();
      ctx.stroke();
      ctx.restore();

      // Crisp cyan selection outline ring around the colored wire
      ctx.save();
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = baseWidth + (2.4 / this.zoom);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 7;
      buildPathFn();
      ctx.stroke();
      ctx.restore();
    } else if (isHovered) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 8.5 / this.zoom;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      buildPathFn();
      ctx.stroke();
      ctx.restore();
    }

    // Outer insulation contrast casing so dark & bright wires stay distinct on crossings
    if (!highlighted) {
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.52)' : 'rgba(9,13,20,0.72)';
      ctx.lineWidth = baseWidth + (1.8 / this.zoom);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      buildPathFn();
      ctx.stroke();
      ctx.restore();
    }

    // Main insulated wire stroke (keeps true color even when selected/hovered)
    ctx.strokeStyle = color;
    ctx.lineWidth = baseWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    buildPathFn();
    ctx.stroke();

    // Subtle specular sheen along top edge for 3D cable depth
    if (!isDark) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = Math.max(0.75 / this.zoom, baseWidth * 0.26);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      buildPathFn();
      ctx.stroke();
      ctx.restore();
    }

    // Animated marching current / signal flow (Phase 3)
    const wireMetric = (this.heatmapMode && wire && this._thermalProfile?.wires)
      ? this._thermalProfile.wires.get(wire.id)
      : null;

    if (wireMetric && (wireMetric.current_mA > 0.05 || wireMetric.overloaded)) {
      const heatCol = this._heatmapColor(wireMetric.current_mA, wireMetric.overloaded);
      ctx.save();
      ctx.strokeStyle = heatCol;
      ctx.globalAlpha = wireMetric.overloaded ? 0.55 : Math.min(0.48, 0.22 + (wireMetric.heatLevel || 0) * 0.2);
      ctx.lineWidth = (wireMetric.overloaded ? 11.5 : 8.5) / this.zoom;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = heatCol;
      ctx.shadowBlur = (wireMetric.overloaded ? 14 : 9) / this.zoom;
      buildPathFn();
      ctx.stroke();
      ctx.restore();
    }

    if (this._isWireConducting(wire)) {
      ctx.save();
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const speed = 0.035;
      const dash = 5 / this.zoom;
      const gap = 7 / this.zoom;
      const period = dash + gap;
      const offset = -((now * speed) % period);

      ctx.strokeStyle = '#fff59d';
      ctx.lineWidth = Math.max(1.5, 2.2 / this.zoom);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#ffee58';
      ctx.shadowBlur = 4 / this.zoom;
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([dash, gap]);
        ctx.lineDashOffset = offset;
      }
      buildPathFn();
      ctx.stroke();
      ctx.restore();
    }

    // Terminal junction dots with contrast ring at pin sockets
    const dotRadius = (highlighted || isHovered) ? (4.6 / this.zoom) : (3.6 / this.zoom);
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.strokeStyle = (highlighted || isHovered) ? '#00e5ff' : (isDark ? 'rgba(148,163,184,0.7)' : 'rgba(9,13,20,0.82)');
    ctx.lineWidth = ((highlighted || isHovered) ? 1.8 : 1.1) / this.zoom;
    ctx.beginPath(); ctx.arc(startPt.x, startPt.y, dotRadius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(endPt.x, endPt.y, dotRadius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    // When hovered or selected, display crisp endpoint pin callouts so connections are unmistakable
    if ((highlighted || isHovered) && wire) {
      const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
      const formatEnd = (ep) => {
        if (!ep) return '';
        const comp = (this.components || []).find(c => c.id === ep.instId);
        const def = comp && defs[comp.type];
        const pinObj = def?.pins?.find(p => p.id === ep.pinId);
        const shortPin = pinObj?.label || ep.pinId || '';
        const shortComp = comp?.props?.label || '';
        return shortComp ? `${shortComp}:${shortPin}` : shortPin;
      };
      const drawBadge = (pt, text) => {
        if (!text || typeof ctx.measureText !== 'function') return;
        const fontSize = Math.max(8, 10 / this.zoom);
        ctx.font = `bold ${fontSize}px 'JetBrains Mono', monospace`;
        const tw = ctx.measureText(text).width;
        const px = 5 / this.zoom;
        const bh = 15 / this.zoom;
        const bw = tw + px * 2;
        const bx = pt.x - bw / 2;
        const by = pt.y - 11 / this.zoom - bh;
        ctx.fillStyle = 'rgba(10, 15, 24, 0.92)';
        ctx.strokeStyle = highlighted ? '#00e5ff' : color;
        ctx.lineWidth = 1.1 / this.zoom;
        if (typeof ctx.roundRect === 'function') {
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 3.5 / this.zoom);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeRect(bx, by, bw, bh);
        }
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, pt.x, by + bh / 2);
      };
      drawBadge(startPt, formatEnd(wire.from));
      drawBadge(endPt, formatEnd(wire.to));
    }
    ctx.restore();
  }

  _drawOrthogonalWire(ctx, pts, color, highlighted, wire, hovered = false) {
    if (!pts || pts.length < 2) return;

    this._strokeWireGeometry(
      ctx,
      () => this._buildOrthogonalPath(ctx, pts, wire),
      pts[0],
      pts[pts.length - 1],
      color,
      highlighted,
      hovered,
      wire
    );

    // Draw bend-point handles on selected wire
    if (highlighted && wire && Array.isArray(wire.waypoints) && wire.waypoints.length > 0) {
      ctx.fillStyle = '#00e5ff';
      ctx.strokeStyle = '#0d1117';
      ctx.lineWidth = 1.5 / this.zoom;
      for (const wp of wire.waypoints) {
        const sz = 4 / this.zoom;
        ctx.fillRect(wp.x - sz, wp.y - sz, sz * 2, sz * 2);
        ctx.strokeRect(wp.x - sz, wp.y - sz, sz * 2, sz * 2);
      }
    }
  }

  _drawBezierWire(ctx, data, color, highlighted, wire, hovered = false) {
    const { p1, c1, c2, p2 } = data;
    const drawCurve = () => {
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p2.x, p2.y);
    };

    this._strokeWireGeometry(ctx, drawCurve, p1, p2, color, highlighted, hovered, wire);

    // Draw control point handles on selected bezier wire
    if (highlighted && wire) {
      const sz = 4 / this.zoom;

      // Control arm lines
      ctx.strokeStyle = 'rgba(0,229,255,0.4)';
      ctx.lineWidth = 1 / this.zoom;
      ctx.setLineDash([4 / this.zoom, 4 / this.zoom]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(c1.x, c1.y);
      ctx.moveTo(p2.x, p2.y); ctx.lineTo(c2.x, c2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Control point handles
      ctx.fillStyle = '#00e5ff';
      ctx.strokeStyle = '#0d1117';
      ctx.lineWidth = 1.5 / this.zoom;
      ctx.beginPath(); ctx.arc(c1.x, c1.y, sz, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(c2.x, c2.y, sz, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  // â”€â”€â”€ Interactive on-canvas controls (sliders for sensors / potentiometer) â”€â”€â”€
  _drawInteractives(ctx) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs || this.zoom < 0.4) return;
    for (const inst of this.components) {
      const def = defs[inst.type];
      if (!def || !Array.isArray(def.interactive) || def.interactive.length === 0) continue;
      const rects = this._getInteractiveRects(inst);
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        // Skip inline toggles — they're drawn by the component's own draw()
        if (r.ctrl.type === 'toggle' && r.ctrl.inline) continue;
        this._drawSlider(ctx, inst, r.ctrl, r);
      }
    }
  }

  _getInteractiveRects(inst) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    const def = defs && defs[inst.type];
    if (!def || !Array.isArray(def.interactive)) return [];
    const w = Math.max(60, def.width || 60);
    const h = def.height || 40;
    const allCtrls = def.interactive.filter(c => (!c.type || c.type === 'range' || c.type === 'toggle') && c.type !== 'select' && c.type !== 'checkbox');
    const result = [];
    let yOff = 16;

    for (const ctrl of allCtrls) {
      if (ctrl.type === 'toggle' && ctrl.inline) {
        result.push({
          x: inst.x + ctrl.inline.x,
          y: inst.y + ctrl.inline.y,
          width: ctrl.inline.w,
          height: ctrl.inline.h,
          ctrl,
        });
      } else {
        const rh = 12;
        result.push({
          x: inst.x,
          y: inst.y + h + yOff,
          width: w,
          height: rh,
          ctrl,
        });
        yOff += rh + 5;
      }
    }
    return result;
  }

  _getInteractiveValue(inst, ctrl) {
    const rs = inst.runtimeState || {};
    if (rs[ctrl.field] !== undefined) return rs[ctrl.field];
    const props = inst.props || {};
    if (props[ctrl.field] !== undefined) return props[ctrl.field];
    return ctrl.min;
  }

  _formatSliderValue(value, ctrl, inst) {
    const v = Number(value);
    if (inst && inst.type === 'potentiometer') {
      if (ctrl.field === 'value') {
        const rawRes = Number(inst.props?.resistance ?? inst.props?.value_res ?? 10000);
        const unitMult = inst.props?.unit === 'MΩ' ? 1e6 : (inst.props?.unit === 'kΩ' ? 1e3 : 1);
        const rTotal = Math.max(1, rawRes * (inst.props?.unit ? unitMult : (rawRes < 100 ? 1e3 : 1)));
        const maxVal = Math.max(1, Number(inst.props?.maxValue) || 1023);
        const ratio = Math.max(0, Math.min(1, v / maxVal));
        const rW2 = ratio * rTotal;
        const fmtR = rW2 >= 1e6 ? (rW2 / 1e6).toFixed(1) + 'MΩ' : (rW2 >= 1e3 ? (rW2 / 1e3).toFixed(1) + 'kΩ' : Math.round(rW2) + 'Ω');
        return `${Math.round(ratio * 100)}% (${fmtR})`;
      }
      if (ctrl.field === 'resistance') {
        const unit = inst.props?.unit || 'kΩ';
        return `${v} ${unit}`;
      }
    }
    if (ctrl.field === 'timebase' && Number.isFinite(v)) return String(Number(v.toPrecision(3)));
    if (Number.isInteger(ctrl.step)) return String(Math.round(v));
    return String(Math.round(v * 10) / 10);
  }

  _drawSlider(ctx, inst, ctrl, rect) {
    if (ctrl.type === 'toggle') return this._drawToggle(ctx, inst, ctrl, rect);
    // Default: range slider
    const value = this._getInteractiveValue(inst, ctrl);
    const pct = _canvasSliderProgress(value, ctrl.min, ctrl.max, ctrl.scale);
    const active = !!(window.ArduinoSim && window.ArduinoSim.isRunning);
    const invZ = 1 / this.zoom;

    ctx.save();

    // Label
    ctx.fillStyle = active ? 'rgba(220,240,255,0.95)' : 'rgba(160,165,175,0.8)';
    ctx.font = `bold ${7.5 * invZ}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(ctrl.label, rect.x, rect.y - 2 * invZ);

    // Value badge
    ctx.textAlign = 'right';
    ctx.fillStyle = active ? '#00e5ff' : '#78909c';
    ctx.fillText(this._formatSliderValue(value, ctrl, inst) + (ctrl.unit || ''), rect.x + rect.width, rect.y - 2 * invZ);

    // Track background
    ctx.fillStyle = '#0d1114';
    ctx.strokeStyle = active ? 'rgba(0,151,156,0.5)' : 'rgba(100,100,110,0.4)';
    ctx.lineWidth = 1;
    roundRect(ctx, rect.x, rect.y, rect.width, rect.height, rect.height / 2);
    ctx.fill();
    ctx.stroke();

    // Fill bar
    if (pct > 0.01) {
      const grad = ctx.createLinearGradient(rect.x, 0, rect.x + pct * rect.width, 0);
      grad.addColorStop(0, active ? 'rgba(0,151,156,0.3)' : 'rgba(100,100,120,0.3)');
      grad.addColorStop(1, active ? 'rgba(0,151,156,0.85)' : 'rgba(100,100,120,0.6)');
      ctx.fillStyle = grad;
      roundRect(ctx, rect.x, rect.y, Math.max(rect.height, pct * rect.width), rect.height, rect.height / 2);
      ctx.fill();
    }

    // Thumb
    const tx = rect.x + pct * rect.width;
    const thumbY = rect.y + rect.height / 2;
    if (isFinite(tx) && isFinite(thumbY)) {
      const thumbGrad = ctx.createRadialGradient(tx - 1, thumbY - 1, 1, tx, thumbY, 5);
      thumbGrad.addColorStop(0, active ? '#b2ebf2' : '#cfd8dc');
      thumbGrad.addColorStop(1, active ? '#00bcd4' : '#78909c');
      ctx.fillStyle = thumbGrad;
      ctx.beginPath();
      ctx.arc(tx, thumbY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawToggle(ctx, inst, ctrl, rect) {
    const value = this._getInteractiveValue(inst, ctrl);
    const isOn = Number(value) > 0;
    const active = !!(window.ArduinoSim && window.ArduinoSim.isRunning);
    const invZ = 1 / this.zoom;
    const cx = rect.x + 22;
    const cy = rect.y + rect.height / 2;
    const trackW = 36;
    const trackH = 10;

    ctx.save();

    // Label
    ctx.fillStyle = active ? 'rgba(220,240,255,0.95)' : 'rgba(160,165,175,0.8)';
    ctx.font = `bold ${7.5 * invZ}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(ctrl.label, rect.x, rect.y - 1 * invZ);

    // Status badge
    ctx.textAlign = 'right';
    ctx.fillStyle = isOn ? (active ? '#00e676' : '#4caf50') : (active ? '#ff5252' : '#b71c1c');
    ctx.font = `bold ${7 * invZ}px "JetBrains Mono", monospace`;
    ctx.fillText(isOn ? 'ON' : 'OFF', rect.x + rect.width, rect.y - 1 * invZ);

    // Track groove
    ctx.fillStyle = '#0d1114';
    ctx.strokeStyle = 'rgba(80,90,100,0.5)';
    ctx.lineWidth = 1;
    roundRect(ctx, cx - trackW / 2, cy - trackH / 2, trackW, trackH, trackH / 2);
    ctx.fill();
    ctx.stroke();

    // Fill arc when ON
    if (isOn) {
      const grad = ctx.createLinearGradient(cx - trackW / 2, 0, cx + trackW / 2, 0);
      grad.addColorStop(0, 'rgba(0,230,118,0.25)');
      grad.addColorStop(1, 'rgba(0,230,118,0.7)');
      ctx.fillStyle = grad;
      roundRect(ctx, cx - trackW / 2, cy - trackH / 2, trackW, trackH, trackH / 2);
      ctx.fill();
    }

    // Thumb
    const thumbX = isOn ? cx + trackW / 2 - 6 : cx - trackW / 2 + 6;
    if (isFinite(thumbX) && isFinite(cy)) {
      const thumbGrad = ctx.createRadialGradient(thumbX - 1, cy - 1, 1, thumbX, cy, 6);
      thumbGrad.addColorStop(0, isOn ? '#b9f6ca' : '#cfd8dc');
      thumbGrad.addColorStop(1, isOn ? '#00c853' : '#78909c');
      ctx.fillStyle = thumbGrad;
      ctx.beginPath();
      ctx.arc(thumbX, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    ctx.restore();
  }

  _hitTestSlider(wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs) return null;
    for (const inst of this.components) {
      const def = defs[inst.type];
      if (!def || !Array.isArray(def.interactive) || def.interactive.length === 0) continue;
      const rects = this._getInteractiveRects(inst);
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        // Skip inline toggles — they are handled by _hitTestInlineToggle
        if (r.ctrl.type === 'toggle' && r.ctrl.inline) continue;
        if (wx >= r.x - 6 && wx <= r.x + r.width + 6 && wy >= r.y - 8 && wy <= r.y + r.height + 8) {
          return { inst, ctrl: r.ctrl, rect: r };
        }
      }
    }
    return null;
  }

  _hitTestInlineToggle(wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs) return null;
    for (const inst of this.components) {
      const def = defs[inst.type];
      if (!def || !Array.isArray(def.interactive)) continue;
      for (const ctrl of def.interactive) {
        if (ctrl.type !== 'toggle' || !ctrl.inline) continue;
        const rx = inst.x + ctrl.inline.x;
        const ry = inst.y + ctrl.inline.y;
        const rw = ctrl.inline.w;
        const rh = ctrl.inline.h;
        if (wx >= rx && wx <= rx + rw && wy >= ry && wy <= ry + rh) {
          return { inst, ctrl };
        }
      }
    }
    return null;
  }

  _hitTestMb102Jumper(wx, wy) {
    for (const inst of this.components) {
      if (inst.type !== 'mb102_power') continue;
      const lx = wx - inst.x;
      const ly = wy - inst.y;

      // Top Jumper: x in [93, 117], y in [13, 29]
      if (lx >= 93 && lx <= 117 && ly >= 13 && ly <= 29) {
        let targetVoltage = null;
        if (lx <= 101) targetVoltage = '5V';
        else if (lx >= 109) targetVoltage = '3.3V';
        return { inst, rail: 'top', targetVoltage };
      }

      // Bottom Jumper: x in [93, 117], y in [66, 82]
      if (lx >= 93 && lx <= 117 && ly >= 66 && ly <= 82) {
        let targetVoltage = null;
        if (lx <= 101) targetVoltage = '5V';
        else if (lx >= 109) targetVoltage = '3.3V';
        return { inst, rail: 'bottom', targetVoltage };
      }
    }
    return null;
  }

  _hitTestDsoButton(wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs) return null;
    for (const inst of this.components) {
      if (inst.type !== 'dso_4ch') continue;
      const btnRects = inst._btnRects;
      if (!btnRects) continue;
      const lx = wx - inst.x;
      const ly = wy - inst.y;
      for (const [key, rect] of Object.entries(btnRects)) {
        if (lx >= rect.x && lx <= rect.x + rect.w && ly >= rect.y && ly <= rect.y + rect.h) {
          return { inst, key, rect };
        }
      }
    }
    return null;
  }

  _handleDsoButtonClick(inst, key) {
    const rs = inst.runtimeState || {};
    const props = inst.props || {};

    const cycleOptions = (field, options) => {
      const cur = rs[field] !== undefined ? rs[field] : (props[field] ?? options[0]);
      const idx = options.indexOf(cur);
      const next = options[(idx + 1) % options.length];
      rs[field] = next;
      props[field] = next;
    };

    switch (key) {
      case 'ch1':
      case 'ch2':
      case 'ch3':
      case 'ch4': {
        const field = key + '_en';
        const defVal = (key === 'ch1' || key === 'ch2');
        const cur = rs[field] !== undefined ? rs[field] : (props[field] ?? defVal);
        rs[field] = !cur;
        props[field] = !cur;
        break;
      }
      case 'runStop': {
        const cur = rs.runStop !== undefined ? rs.runStop : (props.runStop ?? 1);
        rs.runStop = cur ? 0 : 1;
        props.runStop = rs.runStop;
        break;
      }
      case 'pause': {
        const cur = rs.paused !== undefined ? rs.paused : (props.paused ?? 0);
        rs.paused = cur ? 0 : 1;
        props.paused = rs.paused;
        break;
      }
      case 'single': {
        const cur = rs.singleTrigger !== undefined ? rs.singleTrigger : (props.singleTrigger ?? 0);
        rs.singleTrigger = cur ? 0 : 1;
        props.singleTrigger = rs.singleTrigger;
        break;
      }
      case 'autoSet': {
        rs.autoSet = 1;
        props.autoSet = 1;
        break;
      }
      case 'fullscreen': {
        if (window.App) window.App.openDSOFullscreen(inst);
        break;
      }
      case 'trigSrc': {
        cycleOptions('trig_source', ['ch1', 'ch2', 'ch3', 'ch4']);
        break;
      }
      case 'trigSlope': {
        cycleOptions('trig_slope', ['rising', 'falling']);
        break;
      }
      case 'dsoMode': {
        cycleOptions('dsoMode', ['scope', 'spectrum', 'xy']);
        break;
      }
      case 'mathOp': {
        cycleOptions('math_op', ['off', 'add', 'sub', 'abs', 'mul']);
        break;
      }
      case 'ch1Coupling': {
        cycleOptions('ch1_coupling', ['dc', 'ac', 'gnd']);
        break;
      }
      case 'ch2Coupling': {
        cycleOptions('ch2_coupling', ['dc', 'ac', 'gnd']);
        break;
      }
      case 'pause': {
        rs.paused = !rs.paused;
        break;
      }
    }
  }

  _hitTestFuncGenButton(wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs) return null;
    for (const inst of this.components) {
      if (inst.type !== 'func_gen') continue;
      const btnRects = inst._btnRects;
      if (!btnRects) continue;
      const lx = wx - inst.x;
      const ly = wy - inst.y;
      for (const [key, rect] of Object.entries(btnRects)) {
        if (lx >= rect.x && lx <= rect.x + rect.w && ly >= rect.y && ly <= rect.y + rect.h) {
          return { inst, key, rect };
        }
      }
    }
    return null;
  }

  _handleFuncGenButtonClick(inst, key) {
    const rs = inst.runtimeState || {};
    const props = inst.props || {};
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;

    const cycleOptions = (field, options) => {
      const cur = rs[field] !== undefined ? rs[field] : (props[field] ?? options[0]);
      const idx = options.indexOf(cur);
      const next = options[(idx + 1) % options.length];
      rs[field] = next;
      props[field] = next;
    };

    const waveOpts = (defs && defs.func_gen && defs.func_gen._waveIds) ||
      ['sine', 'square', 'triangle', 'sawtooth', 'ramp_down', 'pulse', 'exp_rise', 'ecg', 'staircase', 'noise', 'dc', 'pattern'];

    const freqSteps = [1, 10, 100, 1000, 10000, 100000, 1000000];
    const shiftFreq = (field, dir) => {
      const rawCur = rs[field] !== undefined ? rs[field] : (props[field] ?? 440);
      const cur = Number.isFinite(Number(rawCur)) ? Number(rawCur) : 440;
      let step = 1;
      for (const s of freqSteps) { if (cur >= s) step = s; }
      // Clamp through the component's own declared limits rather than a
      // hard-coded floor: the old Math.max(1, …) made "freq down" *raise* the
      // frequency whenever a project ran below 1 Hz (the bundled examples run
      // at 0.5 Hz), and nothing stopped the buttons reaching 1e999.
      const AC = window.ArduinoComponents || {};
      const def = AC.COMPONENT_DEFS && AC.COMPONENT_DEFS.func_gen;
      const bounded = typeof AC.clampPropValue === 'function'
        ? AC.clampPropValue(def, field, cur + dir * step)
        : cur + dir * step;
      const newVal = Number.isFinite(bounded) ? bounded : 0;
      rs[field] = newVal;
      props[field] = newVal;
    };

    switch (key) {
      case 'ch1Out': {
        const cur = rs.ch1_en !== undefined ? rs.ch1_en : (props.ch1_en ?? 1);
        const next = (cur === 0 || cur === '0' || cur === false) ? 1 : 0;
        rs.ch1_en = next;
        props.ch1_en = next;
        break;
      }
      case 'ch2Out': {
        const cur = rs.ch2_en !== undefined ? rs.ch2_en : (props.ch2_en ?? 1);
        const next = (cur === 0 || cur === '0' || cur === false) ? 1 : 0;
        rs.ch2_en = next;
        props.ch2_en = next;
        break;
      }
      case 'chSync': {
        const syncOpts = ['off', 'freq_track', 'phase_sync'];
        cycleOptions('ch_sync', syncOpts);
        break;
      }
      case 'ch1Mod': {
        const modOpts = ['none', 'am', 'fm', 'sweep'];
        cycleOptions('ch1_mod', modOpts);
        break;
      }
      case 'ch2Mod': {
        const modOpts = ['none', 'am', 'fm', 'sweep'];
        cycleOptions('ch2_mod', modOpts);
        break;
      }
      case 'ch1Wave': {
        cycleOptions('ch1_wave', waveOpts);
        break;
      }
      case 'ch2Wave': {
        cycleOptions('ch2_wave', waveOpts);
        break;
      }
      case 'ch1FreqUp': {
        shiftFreq('ch1_freq', 1);
        break;
      }
      case 'ch1FreqDown': {
        shiftFreq('ch1_freq', -1);
        break;
      }
      case 'ch2FreqUp': {
        shiftFreq('ch2_freq', 1);
        break;
      }
      case 'ch2FreqDown': {
        shiftFreq('ch2_freq', -1);
        break;
      }
    }
  }

  _hitTestDipSwitch(wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs) return null;
    for (const inst of this.components) {
      if (inst.type !== 'dip_switch') continue;
      const def = defs[inst.type];
      if (!def) continue;
      const lx = wx - inst.x;
      const ly = wy - inst.y;
      for (let i = 0; i < 8; i++) {
        const sx = 12 + i * 16;
        if (lx >= sx - 8 && lx <= sx + 12 && ly >= 6 && ly <= 42) {
          return { inst, bit: i };
        }
      }
    }
    return null;
  }

  _hitTestKeypadButton(wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs) return null;
    const keyMap = [
      ['1', '2', '3', 'A'],
      ['4', '5', '6', 'B'],
      ['7', '8', '9', 'C'],
      ['*', '0', '#', 'D']
    ];
    const btnW = 24, btnH = 20, startX = 14, startY = 14, gapX = 6, gapY = 6;
    for (const inst of this.components) {
      if (inst.type !== 'keypad_4x4') continue;
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const kx = inst.x + startX + col * (btnW + gapX);
          const ky = inst.y + startY + row * (btnH + gapY);
          if (wx >= kx && wx <= kx + btnW && wy >= ky && wy <= ky + btnH) {
            return { inst, key: keyMap[row][col] };
          }
        }
      }
    }
    return null;
  }

  _hitTestIrRemoteButton(wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    if (!defs) return null;
    const buttons = [
      { label: 'CH\u2212', code: 0x45, row: 0, col: 0 },
      { label: 'CH', code: 0x46, row: 0, col: 1 },
      { label: 'CH+', code: 0x47, row: 0, col: 2 },
      { label: 'PREV', code: 0x44, row: 1, col: 0 },
      { label: 'NEXT', code: 0x40, row: 1, col: 1 },
      { label: 'PLAY', code: 0x43, row: 1, col: 2 },
      { label: '\u2212', code: 0x07, row: 2, col: 0 },
      { label: '+', code: 0x15, row: 2, col: 1 },
      { label: 'EQ', code: 0x09, row: 2, col: 2 },
      { label: '0', code: 0x16, row: 3, col: 0 },
      { label: '100+', code: 0x19, row: 3, col: 1 },
      { label: '200+', code: 0x0D, row: 3, col: 2 },
      { label: '1', code: 0x0C, row: 4, col: 0 },
      { label: '2', code: 0x18, row: 4, col: 1 },
      { label: '3', code: 0x5E, row: 4, col: 2 },
      { label: '4', code: 0x08, row: 5, col: 0 },
      { label: '5', code: 0x1C, row: 5, col: 1 },
      { label: '6', code: 0x5A, row: 5, col: 2 },
      { label: '7', code: 0x42, row: 6, col: 0 },
      { label: '8', code: 0x52, row: 6, col: 1 },
      { label: '9', code: 0x4A, row: 6, col: 2 },
    ];
    const btnW = 29, btnH = 20, gapX = 6, gapY = 4.5;
    const startX = 10, startY = 38;
    for (const inst of this.components) {
      if (inst.type !== 'ir_remote') continue;
      for (const btn of buttons) {
        const bx = inst.x + startX + btn.col * (btnW + gapX);
        const by = inst.y + startY + btn.row * (btnH + gapY);
        if (wx >= bx && wx <= bx + btnW && wy >= by && wy <= by + btnH) {
          return { inst, btn };
        }
      }
    }
    return null;
  }

  _hitTestIrRemoteHover(wx, wy) {
    const result = this._hitTestIrRemoteButton(wx, wy);
    return result ? result.inst : null;
  }

  _getLocalCoords(inst, wx, wy) {
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    const def = defs && defs[inst.type];
    const w = def ? def.width : (inst.width || 40);
    const h = def ? def.height : (inst.height || 40);
    const cx = inst.x + w / 2;
    const cy = inst.y + h / 2;
    let dx = wx - cx;
    let dy = wy - cy;
    const rot = ((inst.rotation || 0) % 4 + 4) % 4;
    for (let i = 0; i < rot; i++) {
      const t = dx;
      dx = dy;
      dy = -t;
    }
    return { lx: dx + w / 2, ly: dy + h / 2 };
  }

  _hitTestBoardReset(wx, wy) {
    if (!this.components) return null;
    for (const inst of this.components) {
      if (inst.type === 'arduino_uno') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        // Uno Reset button switch body is at x: 9..21, y: 19..29, actuator center at (15, 24)
        if (lx >= 7 && lx <= 23 && ly >= 16 && ly <= 32) {
          return { inst, boardType: 'arduino_uno' };
        }
      } else if (inst.type === 'arduino_nano') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        // Nano Reset button at x: 28..40, y: 33..47, center at (34, 40)
        if (lx >= 26 && lx <= 42 && ly >= 31 && ly <= 49) {
          return { inst, boardType: 'arduino_nano' };
        }
      } else if (inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        const h = inst.height || 272;
        if (lx >= 18 && lx <= 38 && ly >= h - 34 && ly <= h - 6) {
          return { inst, boardType: inst.type };
        }
      } else if (inst.type === 'teensy41') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        // Teensy 4.1 Program button at x: 61..79, y: 39..57, center at (70, 48)
        if (lx >= 59 && lx <= 81 && ly >= 37 && ly <= 59) {
          return { inst, boardType: 'teensy41' };
        }
      } else if (inst.type === 'stm32f746_disco') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        // STM32F746 B2 Reset button at x: 246..270, y: 288..303
        if (lx >= 244 && lx <= 272 && ly >= 286 && ly <= 305) {
          return { inst, boardType: 'stm32f746_disco' };
        }
      } else if (inst.type === 'lpc2148') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        const h = inst.height || 320;
        // LPC2148 Reset button at x: 115..137, y: H-36..H-21
        if (lx >= 113 && lx <= 139 && ly >= h - 38 && ly <= h - 19) {
          return { inst, boardType: 'lpc2148' };
        }
      }
    }
    return null;
  }

  _hitTestBoardUserButton(wx, wy) {
    if (!this.components) return null;
    for (const inst of this.components) {
      if (inst.type === 'stm32f746_disco') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        // STM32F746 B1 User button at x: 210..234, y: 288..303
        if (lx >= 208 && lx <= 236 && ly >= 286 && ly <= 305) {
          return { inst, boardType: 'stm32f746_disco' };
        }
      } else if (inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        const w = inst.width || 170;
        const h = inst.height || 272;
        if (lx >= w - 38 && lx <= w - 18 && ly >= h - 24 && ly <= h - 6) {
          return { inst, boardType: inst.type };
        }
      }
    }
    return null;
  }

  _hitTestBoardTouchscreen(wx, wy) {
    if (!this.components) return null;
    for (const inst of this.components) {
      if (inst.type === 'stm32f746_disco') {
        const { lx, ly } = this._getLocalCoords(inst, wx, wy);
        const LCD_W = 320, LCD_H = 175;
        const LCD_X = (inst.width - LCD_W) / 2;
        const LCD_Y = 24;
        if (lx >= LCD_X && lx <= LCD_X + LCD_W && ly >= LCD_Y && ly <= LCD_Y + LCD_H) {
          const touchX = Math.max(0, Math.min(479, Math.round(((lx - LCD_X) / LCD_W) * 480)));
          const touchY = Math.max(0, Math.min(271, Math.round(((ly - LCD_Y) / LCD_H) * 272)));
          return { inst, touchX, touchY, localX: lx, localY: ly };
        }
      }
    }
    return null;
  }

  _setStm32UserButtonState(inst, state) {
    const sim = this._getSimForInst ? this._getSimForInst(inst) : (window.ArduinoSim || null);
    if (!sim) return;
    sim.pinStates = sim.pinStates || {};
    if (inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3') {
      const bootPin = inst.type === 'esp32_c3' ? 9 : 0;
      const bootKey = 'pin_' + bootPin;
      const level = state ? 0 : 1;
      sim.pinStates[bootKey] = level;
      if (typeof sim.setPinState === 'function') {
        sim.setPinState(bootKey, level);
      }
      if (typeof sim._emitPinChange === 'function') {
        sim._emitPinChange(bootKey, level);
      }
      return;
    }
    sim.pinStates['pin_PI11'] = state;
    sim.pinStates['pin_USER_BTN'] = state;
    if (typeof sim.setPinState === 'function') {
      sim.setPinState('pin_PI11', state);
      sim.setPinState('pin_USER_BTN', state);
    }
    if (typeof sim._emitPinChange === 'function') {
      sim._emitPinChange('pin_PI11', state);
    }
  }

  _handleBoardResetClick(inst) {
    if (window.App && typeof window.App.resetBoard === 'function') {
      window.App.resetBoard(inst);
    } else {
      const sim = this._getSimForInst ? this._getSimForInst(inst) : (window.ArduinoSim || null);
      if (sim && typeof sim.reset === 'function') {
        sim.reset();
      }
    }
  }

  _updateSliderValue(drag, wx, wy) {
    const { inst, ctrl, rect } = drag;

    // Toggle: click anywhere to flip
    if (ctrl.type === 'toggle') {
      inst.runtimeState = inst.runtimeState || {};
      const cur = Number(inst.runtimeState[ctrl.field] ?? inst.props?.[ctrl.field] ?? ctrl.min);
      const val = cur > 0 ? ctrl.min : ctrl.max;
      inst.runtimeState[ctrl.field] = val;
      inst.props = inst.props || {};
      inst.props[ctrl.field] = val;
      if (typeof this._onInteractiveInputChanged === 'function') {
        this._onInteractiveInputChanged(inst, ctrl.field, val);
      }
      return;
    }

    // Knob or range slider: drag horizontally
    const pct = Math.max(0, Math.min(1, (wx - rect.x) / rect.width));
    let value = _canvasSliderValue(pct, ctrl.min, ctrl.max, ctrl.scale);
    if (ctrl.step) value = Math.round(value / ctrl.step) * ctrl.step;
    value = Math.max(ctrl.min, Math.min(ctrl.max, value));
    if (!ctrl.step || Number.isInteger(ctrl.step)) value = Math.round(value);
    inst.runtimeState = inst.runtimeState || {};
    inst.runtimeState[ctrl.field] = value;
    inst.props = inst.props || {};
    inst.props[ctrl.field] = value;
    if (inst.type === 'battery' && ctrl.field === 'voltage' && typeof window.batterySeedSoc === 'function') {
      window.batterySeedSoc(inst);
    }
    if (typeof this._onInteractiveInputChanged === 'function') {
      this._onInteractiveInputChanged(inst, ctrl.field, value);
    }
  }

  _onWheelSlider(sliderHit, deltaY) {
    const { inst, ctrl } = sliderHit;
    if (!inst || !ctrl) return;
    const min = Number(ctrl.min ?? 0);
    const max = Number(ctrl.max ?? 1023);
    const range = max - min;
    const defaultStep = range > 500 ? 25 : (range > 100 ? 5 : (range > 10 ? 1 : 0.1));
    const step = ctrl.step ? Math.max(ctrl.step, defaultStep) : defaultStep;
    const dir = deltaY < 0 ? 1 : -1;

    inst.runtimeState = inst.runtimeState || {};
    const curVal = Number(inst.runtimeState[ctrl.field] ?? inst.props?.[ctrl.field] ?? min);
    let nextVal = curVal + dir * step;
    if (ctrl.step) {
      nextVal = Math.round(nextVal / ctrl.step) * ctrl.step;
    }
    nextVal = Math.max(min, Math.min(max, nextVal));
    if (!ctrl.step || Number.isInteger(ctrl.step)) {
      nextVal = Math.round(nextVal);
    }

    inst.runtimeState[ctrl.field] = nextVal;
    inst.props = inst.props || {};
    inst.props[ctrl.field] = nextVal;

    if (inst.type === 'battery' && ctrl.field === 'voltage' && typeof window.batterySeedSoc === 'function') {
      window.batterySeedSoc(inst);
    }

    if (typeof this._onInteractiveInputChanged === 'function') {
      this._onInteractiveInputChanged(inst, ctrl.field, nextVal);
    }
    this._render();
  }

  _onInteractiveInputChanged(inst, field, val) {
    const sim = window.ArduinoSim || (window.App && window.App.sim);
    if (sim && typeof sim._onInteractiveInputChanged === 'function') {
      sim._onInteractiveInputChanged(inst, field, val);
    }
    if (window.App && typeof window.App._onInteractiveInputChanged === 'function') {
      window.App._onInteractiveInputChanged(inst, field, val);
    }
    if (typeof this.onInputChanged === 'function') {
      this.onInputChanged(inst, field, val);
    }
  }

  _getComponentLabelPos(inst, zoom = this.zoom) {
    const def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS
      ? window.ArduinoComponents.COMPONENT_DEFS[inst.type]
      : null;
    if (!def) return null;
    const invZ = 1 / zoom;
    const baseX = inst.x + def.width / 2;
    const baseY = inst.y - 8 * invZ;
    const offsetX = Number(inst.props?.labelOffsetX) || 0;
    const offsetY = Number(inst.props?.labelOffsetY) || 0;
    return {
      x: baseX + offsetX,
      y: baseY + offsetY,
      baseX,
      baseY,
      hasOffset: (offsetX !== 0 || offsetY !== 0),
    };
  }

  _componentLabelBounds(inst, ctx = this.ctx, zoom = this.zoom) {
    const def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS
      ? window.ArduinoComponents.COMPONENT_DEFS[inst.type]
      : null;
    const labelText = inst.props?.label || '';
    if (!def || (def.hideLabel && !labelText)) return null;
    const displayText = labelText || def.name;
    const pos = this._getComponentLabelPos(inst, zoom);
    if (!pos) return null;

    const invZ = 1 / zoom;
    const fontSize = 12 * invZ;
    const prevFont = ctx ? ctx.font : '';
    if (ctx && typeof ctx.measureText === 'function') {
      ctx.font = `600 ${fontSize}px Inter, sans-serif`;
    }
    const width = (ctx && typeof ctx.measureText === 'function')
      ? ctx.measureText(displayText).width
      : displayText.length * 7 * invZ;
    if (ctx) ctx.font = prevFont;

    const padX = 4 * invZ;
    const padY = 2 * invZ;
    const boxW = width + padX * 2;
    const boxH = 14 * invZ + padY * 2;
    const boxX = pos.x - boxW / 2;
    const boxY = pos.y - 11 * invZ - padY;

    return {
      x: boxX,
      y: boxY,
      width: boxW,
      height: boxH,
      labelX: pos.x,
      labelY: pos.y,
      baseX: pos.baseX,
      baseY: pos.baseY,
      hasOffset: pos.hasOffset,
      displayText,
      inst,
    };
  }

  _hitTestComponentLabel(wx, wy) {
    if (this.zoom < 0.7) return null;
    const invZ = 1 / this.zoom;
    const pad = 3 * invZ;
    for (const inst of [...this.components].reverse()) {
      const bounds = this._componentLabelBounds(inst, this.ctx, this.zoom);
      if (!bounds) continue;
      if (wx >= bounds.x - pad && wx <= bounds.x + bounds.width + pad &&
          wy >= bounds.y - pad && wy <= bounds.y + bounds.height + pad) {
        return { inst, bounds };
      }
    }
    return null;
  }

  _drawOverlays(ctx, zoom = this.zoom, includeComponentLabels = false) {
    if (zoom >= 0.7 || includeComponentLabels) {
      for (const inst of this.components) {
        const def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS
          ? window.ArduinoComponents.COMPONENT_DEFS[inst.type]
          : null;
        const labelText = inst.props?.label || '';
        if (!def || (def.hideLabel && !labelText)) continue;
        const displayText = labelText || def.name;
        const pos = this._getComponentLabelPos(inst, zoom);
        if (!pos) continue;

        ctx.save();
        const labelColor = inst.props?.labelColor || '#ffffff';
        ctx.fillStyle = labelColor;
        ctx.strokeStyle = '#0d1117';
        ctx.lineWidth = 3 / zoom;
        ctx.font = `600 ${12 / zoom}px Inter, sans-serif`;
        ctx.textAlign = 'center';

        // Draw leader line if label is offset from component
        if (pos.hasOffset) {
          ctx.save();
          if (typeof ctx.beginPath === 'function') {
            ctx.beginPath();
            if (typeof ctx.setLineDash === 'function') ctx.setLineDash([3 / zoom, 3 / zoom]);
            ctx.strokeStyle = labelColor;
            ctx.globalAlpha = 0.45;
            ctx.lineWidth = 1 / zoom;
            if (typeof ctx.moveTo === 'function') ctx.moveTo(pos.baseX, pos.baseY + 4 / zoom);
            if (typeof ctx.lineTo === 'function') ctx.lineTo(pos.x, pos.y - 2 / zoom);
            if (typeof ctx.stroke === 'function') ctx.stroke();
          }
          ctx.restore();
        }

        ctx.strokeText(displayText, pos.x, pos.y);
        ctx.fillText(displayText, pos.x, pos.y);

        // Highlight selection border if component or its label is selected
        if (inst.selected || this.selectedComponentLabel === inst) {
          const bounds = this._componentLabelBounds(inst, ctx, zoom);
          if (bounds && typeof ctx.strokeRect === 'function') {
            ctx.save();
            ctx.strokeStyle = '#58a6ff';
            ctx.lineWidth = 1 / zoom;
            if (typeof ctx.setLineDash === 'function') ctx.setLineDash([2 / zoom, 2 / zoom]);
            ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
            ctx.restore();
          }
        }
        ctx.restore();
      }
    }

    for (const annotation of this.annotations || []) {
      const bounds = this._annotationBounds(annotation, ctx);
      ctx.save();
      ctx.font = '600 16px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const annColor = annotation.color || '#ffffff';
      ctx.fillStyle = annColor;
      ctx.strokeStyle = '#0d1117';
      ctx.lineWidth = 3;
      annotation.text.split(/\r?\n/).forEach((line, index) => {
        ctx.strokeText(line, annotation.x, annotation.y + index * 20);
        ctx.fillText(line, annotation.x, annotation.y + index * 20);
      });
      if (annotation.selected) {
        ctx.strokeStyle = '#58a6ff';
        ctx.lineWidth = 1 / zoom;
        ctx.strokeRect(annotation.x - 4, annotation.y - 4, bounds.width + 8, bounds.height + 8);
      }
      ctx.restore();
    }

    if (this.mode === 'placingText' && this.placingMouse) {
      ctx.save();
      ctx.font = '600 16px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.strokeStyle = '#0d1117';
      ctx.lineWidth = 3;
      ctx.strokeText('Text', this.placingMouse.x, this.placingMouse.y);
      ctx.fillText('Text', this.placingMouse.x, this.placingMouse.y);
      ctx.restore();
    }
  }

  _annotationBounds(annotation, ctx = this.ctx) {
    const lines = String(annotation.text || '').split(/\r?\n/);
    const previousFont = ctx.font;
    ctx.font = '600 16px Inter, sans-serif';
    const width = Math.max(8, ...lines.map(line =>
      typeof ctx.measureText === 'function' ? ctx.measureText(line).width : line.length * 8));
    ctx.font = previousFont;
    return { x: annotation.x, y: annotation.y, width, height: Math.max(20, lines.length * 20) };
  }

  _hitTestAnnotation(wx, wy) {
    for (const annotation of [...(this.annotations || [])].reverse()) {
      const bounds = this._annotationBounds(annotation);
      if (wx >= bounds.x - 4 && wx <= bounds.x + bounds.width + 4 &&
        wy >= bounds.y - 4 && wy <= bounds.y + bounds.height + 4) {
        return annotation;
      }
    }
    return null;
  }

  /* -------------- ON-CANVAS LOGIC TAGS -------------- */
  // Position sync (attached tags follow their pin), dotted connector and
  // hit-test rects. Runs at the start of each frame so pills, clicks and
  // cursor feedback all use fresh positions.
  _drawLvlTags(ctx) {
    this._lvlTagRects = [];
    const defs = (window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS) || {};
    for (const inst of this.components) {
      if (inst.type !== 'logic_level_in' && inst.type !== 'logic_level_out') continue;
      const def = defs[inst.type];
      if (!def) continue;
      const a = inst.props && inst.props.attach;
      if (a) {
        const target = this.components.find(c => c.id === a.instId);
        const tdef = target && defs[target.type];
        const pin = tdef && (tdef.pins || []).find(p => p.id === a.pinId);
        if (target && pin) {
          const wp = this._pinWorldPos(target, pin);
          const cx = target.x + tdef.width / 2;
          const cy = target.y + tdef.height / 2;
          let dx = wp.x - cx;
          let dy = wp.y - cy;
          const len = Math.hypot(dx, dy) || 1;
          dx /= len;
          dy /= len;
          const ax = wp.x + dx * 20 - def.width / 2;
          const ay = wp.y + dy * 20 - def.height / 2;
          const beingDragged = this.mode === 'dragging' && this.dragging && this.dragging.inst === inst;
          if (!beingDragged) {
            inst.x = ax;
            inst.y = ay;
          }
          ctx.save();
          ctx.strokeStyle = 'rgba(245,185,66,0.6)';
          ctx.lineWidth = 1 / this.zoom;
          ctx.setLineDash([3 / this.zoom, 3 / this.zoom]);
          ctx.beginPath();
          ctx.moveTo(wp.x, wp.y);
          ctx.lineTo(inst.x + def.width / 2, inst.y + def.height / 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        } else {
          delete inst.props.attach; // stale target — detach
        }
      }
      this._lvlTagRects.push({ inst, x: inst.x, y: inst.y, w: def.width, h: def.height });
    }
  }

  _hitTestTag(wx, wy) {
    const rects = this._lvlTagRects;
    if (!rects || !rects.length) return null;
    for (let i = rects.length - 1; i >= 0; i--) {
      const r = rects[i];
      const touchScale = Math.max(this.zoom, 0.01);
      const touchPadX = this._touchActive && r.inst.type === 'logic_level_in'
        ? Math.max(0, (44 / touchScale - r.w) / 2)
        : 0;
      const touchPadY = this._touchActive && r.inst.type === 'logic_level_in'
        ? Math.max(0, (44 / touchScale - r.h) / 2)
        : 0;
      if (wx >= r.x - touchPadX && wx <= r.x + r.w + touchPadX
        && wy >= r.y - touchPadY && wy <= r.y + r.h + touchPadY) return r;
    }
    return null;
  }

  // Snap a logic tag to the nearest classified IC pin within the attach
  // threshold. Nearest pin wins — the tag only links when that pin's kind
  // matches (input tag → input pin, output tag → output pin); otherwise
  // the tag stays free / wireable.
  _tryAttachTag(inst) {
    if (!inst || (inst.type !== 'logic_level_in' && inst.type !== 'logic_level_out')) return;
    const defs = (window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS) || {};
    const def = defs[inst.type];
    if (!def) return;
    const isInput = inst.type === 'logic_level_in';
    const cx = inst.x + def.width / 2;
    const cy = inst.y + def.height / 2;
    let best = null;
    let bestKind = null;
    let bestD = 24;
    for (const t of this.components) {
      if (t.id === inst.id) continue;
      const tdef = defs[t.type];
      if (!tdef || !Array.isArray(tdef.pins) || !tdef.pins.length) continue;
      const tags = window.classifyICTags ? window.classifyICTags(t.type, tdef.pins) : null;
      if (!tags) continue;
      const inSet = new Set(tags.inputs || []);
      const outSet = new Set(tags.outputs || []);
      if (!inSet.size && !outSet.size) continue;
      for (const p of tdef.pins) {
        const kind = inSet.has(p.id) ? 'in' : (outSet.has(p.id) ? 'out' : null);
        if (!kind) continue;
        const wp = this._pinWorldPos(t, p);
        const d = Math.hypot(wp.x - cx, wp.y - cy);
        if (d < bestD) {
          bestD = d;
          best = { instId: t.id, pinId: p.id };
          bestKind = kind;
        }
      }
    }
    if (!inst.props) inst.props = {};
    const matches = best && ((isInput && bestKind === 'in') || (!isInput && bestKind === 'out'));
    if (matches) inst.props.attach = best;
    else delete inst.props.attach;
  }

  // Click (mouse-up without moving) on an input tag:
  //  - attached: flip the forced level on the target IC pin
  //  - free:     flip the tag's own source level
  _toggleLogicTag(inst) {
    if (!inst || inst.type !== 'logic_level_in') return;
    if (!inst.props) inst.props = {};
    const a = inst.props.attach;
    if (a) {
      const target = this.components.find(c => c.id === a.instId);
      if (target) {
        let cur = this._getForcedLevel(a.instId, a.pinId);
        if (cur === null) cur = this._readDigitalInput(a.instId, a.pinId) ? 1 : 0;
        if (!target.props) target.props = {};
        if (!target.props.forcedInputs) target.props.forcedInputs = {};
        target.props.forcedInputs[a.pinId] = cur ? 0 : 1;
        this._onChanged();
        return;
      }
      delete inst.props.attach;
    }
    inst.props.level = inst.props.level ? 0 : 1;
    this._onChanged();
  }

  // Slide an SPDT slide switch to the opposite throw (COM ↔ A ⇄ COM ↔ B).
  // Only the throw index changes — the engine does the rest of the work.
  _toggleSlideSwitch(inst) {
    if (!inst || inst.type !== 'slide_switch') return;
    const onA = typeof window._slideSwitchThrow === 'function'
      ? window._slideSwitchThrow(inst) === 'a' : !(inst.runtimeState?.position ?? inst.props?.position);
    inst.runtimeState = inst.runtimeState || {};
    inst.runtimeState.position = onA ? 1 : 0;
    this._onChanged();
  }

  /* ---- Push button: momentary vs latching ---------------------------- */
  // A momentary (tactile) button is closed only while the pointer — or
  // Space/Enter — is physically held down. A latching one stays closed after a
  // click until the next click. Default is 'latching' so every existing
  // circuit keeps behaving exactly as it did before the property existed.
  _isMomentaryButton(inst) {
    if (!inst || inst.type !== 'push_button') return false;
    const mode = inst.props?.mode ?? inst.runtimeState?.mode;
    return mode === 'momentary';
  }

  _setPushButton(inst, pressed) {
    if (!inst || inst.type !== 'push_button') return;
    inst.runtimeState = inst.runtimeState || {};
    inst.runtimeState.pressed = !!pressed;
  }

  // Opens every button that the pointer is holding down. Called on document
  // mouseup so a button can't stay stuck closed when the pointer is released
  // outside the canvas element (the canvas never sees that mouseup).
  _releasePointerHeldButton() {
    if (this._pointerHeldButton) {
      if (this._pointerHeldButton.type === 'ttp223_touch') {
        this._pointerHeldButton.runtimeState = this._pointerHeldButton.runtimeState || {};
        this._pointerHeldButton.runtimeState.touched = 0;
        if (this._pointerHeldButton.props) this._pointerHeldButton.props.touched = 0;
      } else {
        this._setPushButton(this._pointerHeldButton, false);
      }
      this._pointerHeldButton = null;
    }
    if (this._activeUserButton) {
      const inst = this._activeUserButton;
      if (inst.runtimeState) inst.runtimeState._userBtnPressed = false;
      this._setStm32UserButtonState(inst, 0);
      this._activeUserButton = null;
      this._render();
    }
    if (this.mode === 'touchdrag') {
      if (this.touchDrag && this.touchDrag.inst) {
        const inst = this.touchDrag.inst;
        if (inst.runtimeState && inst.runtimeState.touchState) {
          inst.runtimeState.touchState.touched = false;
          inst.runtimeState.touchState.touchDetected = 0;
        }
      }
      this.mode = 'idle';
      this.touchDrag = null;
      this._render();
    }
  }

  // Right-click release: clears the forced level on an attached input tag.
  // Returns true when a force was released (caller should skip its menu).
  _releaseLogicTag(inst) {
    if (!inst || inst.type !== 'logic_level_in' || !inst.props) return false;
    const a = inst.props.attach;
    if (!a) return false;
    if (this._getForcedLevel(a.instId, a.pinId) === null) return false;
    const target = this.components.find(c => c.id === a.instId);
    if (target && target.props && target.props.forcedInputs) {
      delete target.props.forcedInputs[a.pinId];
      this._onChanged();
    }
    return true;
  }

  /* -------------- COMPONENT MANAGEMENT -------------- */
  addComponent(type, worldX, worldY) {
    const def = window.ArduinoComponents.COMPONENT_DEFS[type];
    if (!def) return null;
    const wx = Number.isFinite(Number(worldX)) ? Number(worldX) : 0;
    const wy = Number.isFinite(Number(worldY)) ? Number(worldY) : 0;

    const props = { ...(def.defaultProps || {}) };
    if (type === 'esp32_devkit_v1' || type === 'esp32_s3' || type === 'esp32_c3' || type === 'esp32_cam') {
      const existingEsp32 = this.components.filter(c => c.type === 'esp32_devkit_v1' || c.type === 'esp32_s3' || c.type === 'esp32_c3' || c.type === 'esp32_cam');
      if (existingEsp32.length > 0) {
        props.mac = '24:0A:C4:11:22:' + (0x33 + existingEsp32.length).toString(16).toUpperCase().padStart(2, '0');
      }
    }

    const rawX = this._snap(wx - def.width / 2);
    const rawY = this._snap(wy - def.height / 2);
    const snapped = this._snapToBreadboard(type, rawX, rawY);

    const inst = {
      id: `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      type,
      x: snapped.x,
      y: snapped.y,
      width: def.width,
      height: def.height,
      props,
      runtimeState: {},
      selected: false,
      rotation: 0,
    };

    this._pushHistory();
    this.components.push(inst);
    this._onChanged();
    return inst;
  }

  removeComponent(id) {
    this._pushHistory();
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    if (sim && typeof sim._stopTone === 'function') {
      sim._stopTone(`comp_${id}`);
    }
    if (typeof window !== 'undefined' && window._dfplayerBus && window._dfplayerBus[id]) {
      try { window._dfplayerBus[id].stopAudio?.(); } catch (e) { }
    }
    if (typeof window !== 'undefined' && window._tea5767Bus && window._tea5767Bus[id]) {
      try { window._tea5767Bus[id].stopAudio?.(); } catch (e) { }
      delete window._tea5767Bus[id];
    }
    if (typeof window !== 'undefined' && window._fmTransmitterBus && window._fmTransmitterBus[id]) {
      try { window._fmTransmitterBus[id].stopTx?.(); } catch (e) { }
      delete window._fmTransmitterBus[id];
    }
    this.wires = this.wires.filter(w => w.from.instId !== id && w.to.instId !== id);
    this.components = this.components.filter(c => c.id !== id);
    if (this.selected && this.selected.id === id) this.selected = null;
    this._onChanged();
  }

  _getSemanticWireColor(fromInstId, fromPinId, toInstId, toPinId) {
    const endpoints = [
      { instId: fromInstId, pinId: fromPinId },
      { instId: toInstId, pinId: toPinId },
    ].filter(e => e.instId && e.pinId);

    const isGpioOrSignalPin = (ep) => {
      const t = this._getPinType(ep.instId, ep.pinId);
      const id = String(ep.pinId || '').trim();
      return (
        t === 'digital' || t === 'analog' || t === 'pwm' ||
        /^(d\d+|a\d+|io\d+|gpio\d+|p[0-9a-c][._]?\d+)$/i.test(id)
      );
    };

    const hasSignalPin = endpoints.some(isGpioOrSignalPin);

    for (const ep of endpoints) {
      const pType = this._getPinType(ep.instId, ep.pinId);
      const pid = String(ep.pinId || '').trim();
      if (/^(gnd\d*|vss|neg)$/i.test(pid) || (pType === 'gnd' && !hasSignalPin)) {
        return '#212121';
      }
    }
    for (const ep of endpoints) {
      const pid = String(ep.pinId || '').trim();
      if (/^(3v3|3\.3v|v3v3)/i.test(pid)) {
        return '#fb8c00';
      }
    }
    for (const ep of endpoints) {
      const pType = this._getPinType(ep.instId, ep.pinId);
      const pid = String(ep.pinId || '').trim();
      if (/^(5v|vcc|vin|vbat|vbus|vsys|24v|12v|vs|vdd|pos)$/i.test(pid) || (pType === 'power' && !hasSignalPin)) {
        return '#e53935';
      }
    }
    for (const ep of endpoints) {
      const pid = String(ep.pinId || '').trim();
      if (/^sda$/i.test(pid)) return '#ab47bc';
      if (/^scl$/i.test(pid)) return '#26c6da';
      if (/^tx\d*$/i.test(pid)) return '#fb923c';
      if (/^rx\d*$/i.test(pid)) return '#4ade80';
    }
    return null;
  }

  _pickAutoWireColor(fromInstId, fromPinId, toInstId, toPinId, existingWires = null) {
    const semantic = this._getSemanticWireColor(fromInstId, fromPinId, toInstId, toPinId);
    if (semantic) return semantic;

    const wires = Array.isArray(existingWires) ? existingWires : this.wires;
    const counts = new Map();
    for (const col of AUTO_WIRE_SIGNAL_PALETTE) counts.set(col, 0);

    const adjacentColors = new Set();
    let lastSignalColor = null;

    for (const w of wires) {
      const wc = w?.color ? String(w.color).toLowerCase() : null;
      if (!wc) continue;
      for (const palCol of AUTO_WIRE_SIGNAL_PALETTE) {
        if (palCol.toLowerCase() === wc) {
          counts.set(palCol, (counts.get(palCol) || 0) + 1);
          lastSignalColor = palCol;
        }
      }
      if (
        (fromInstId && (w.from?.instId === fromInstId || w.to?.instId === fromInstId)) ||
        (toInstId && (w.from?.instId === toInstId || w.to?.instId === toInstId))
      ) {
        adjacentColors.add(wc);
      }
    }

    let bestCol = AUTO_WIRE_SIGNAL_PALETTE[0];
    let bestScore = Infinity;
    const offset = wires.length % AUTO_WIRE_SIGNAL_PALETTE.length;

    for (let i = 0; i < AUTO_WIRE_SIGNAL_PALETTE.length; i++) {
      const col = AUTO_WIRE_SIGNAL_PALETTE[(offset + i) % AUTO_WIRE_SIGNAL_PALETTE.length];
      const count = counts.get(col) || 0;
      const isLast = lastSignalColor && col.toLowerCase() === lastSignalColor.toLowerCase() ? 1 : 0;
      const isAdj = adjacentColors.has(col.toLowerCase()) ? 1 : 0;
      const score = count * 100 + isLast * 50 + isAdj * 10;
      if (score < bestScore) {
        bestScore = score;
        bestCol = col;
      }
    }
    return bestCol;
  }

  autoColorWires() {
    if (!this.wires.length) return 0;
    this._pushHistory();
    const assigned = [];
    for (const w of this.wires) {
      w.color = this._pickAutoWireColor(w.from.instId, w.from.pinId, w.to.instId, w.to.pinId, assigned);
      assigned.push(w);
    }
    this._onChanged();
    this._render();
    return this.wires.length;
  }

  addWire(fromInstId, fromPinId, toInstId, toPinId, color = null, waypoints = [], opts = {}) {
    // Never allow a pin to be wired to itself
    if (fromInstId === toInstId && fromPinId === toPinId) return null;

    // Avoid duplicate wires
    const exists = this.wires.some(w =>
      (w.from.instId === fromInstId && w.from.pinId === fromPinId && w.to.instId === toInstId && w.to.pinId === toPinId) ||
      (w.from.instId === toInstId && w.from.pinId === toPinId && w.to.instId === fromInstId && w.to.pinId === fromPinId)
    );
    if (exists) return null;

    this._pushHistory();
    const resolvedColor = color || this._pickAutoWireColor(fromInstId, fromPinId, toInstId, toPinId);
    const wire = {
      id: `wire_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      from: { instId: fromInstId, pinId: fromPinId },
      to: { instId: toInstId, pinId: toPinId },
      color: resolvedColor,
      waypoints: Array.isArray(waypoints) ? waypoints.map(wp => ({ x: wp.x, y: wp.y })) : [],
      routeStyle: opts.routeStyle || 'orthogonal',
      bezierCtrl: opts.bezierCtrl || null,
    };
    this.wires.push(wire);
    this._onChanged();
    return wire;
  }

  setWireColor(wireId, color) {
    const wire = this.wires.find(w => w.id === wireId);
    if (!wire) return;
    this._pushHistory();
    wire.color = color || null;
    this._onChanged();
  }

  setWireStyle(wireId, style) {
    const wire = this.wires.find(w => w.id === wireId);
    if (!wire || wire.routeStyle === style) return;
    this._pushHistory();
    wire.routeStyle = style;
    if (style === 'bezier' && !wire.bezierCtrl) {
      const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
      const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
      const d1 = this._getPinExitDir(wire.from.instId, wire.from.pinId);
      const d2 = this._getPinExitDir(wire.to.instId, wire.to.pinId);
      if (p1 && p2) wire.bezierCtrl = this._autoBezierCtrl(p1, d1, p2, d2);
    }
    if (style === 'orthogonal') {
      wire.waypoints = [];
    }
    this._onChanged();
  }

  resetWireRoute(wireId) {
    const wire = this.wires.find(w => w.id === wireId);
    if (!wire) return;
    this._pushHistory();
    wire.waypoints = [];
    wire.bezierCtrl = null;
    this._onChanged();
  }

  _simplifyWaypoints(wire) {
    if (!wire || !wire.waypoints || wire.waypoints.length === 0) return;
    const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
    const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
    if (!p1 || !p2) return;

    let pts = [p1, ...wire.waypoints, p2];
    let simplified = [pts[0]];

    for (let i = 1; i < pts.length - 1; i++) {
      const prev = simplified[simplified.length - 1];
      const curr = pts[i];
      const next = pts[i + 1];

      // Skip duplicate consecutive points
      if (Math.abs(curr.x - prev.x) < 0.5 && Math.abs(curr.y - prev.y) < 0.5) continue;

      // Skip redundant collinear points on straight line
      const isCollinearX = Math.abs(prev.x - curr.x) < 0.5 && Math.abs(curr.x - next.x) < 0.5;
      const isCollinearY = Math.abs(prev.y - curr.y) < 0.5 && Math.abs(curr.y - next.y) < 0.5;
      if (isCollinearX || isCollinearY) continue;

      simplified.push(curr);
    }
    simplified.push(p2);

    wire.waypoints = simplified.slice(1, -1).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  }

  removeWire(id) {
    this._pushHistory();
    this.wires = this.wires.filter(w => w.id !== id);
    if (this.selectedWire && this.selectedWire.id === id) this.selectedWire = null;
    if (this.hoveredWire && this.hoveredWire.id === id) this.hoveredWire = null;
    this._onChanged();
  }

  clearCanvas() {
    this._pushHistory();
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    if (sim && typeof sim._stopTone === 'function') {
      for (const c of this.components) {
        if (c && c.runtimeState && c.runtimeState._activeToneStarted) {
          sim._stopTone(`comp_${c.id}`);
        }
        if (c && c.type === 'dfplayer_mini' && window._dfplayerBus && window._dfplayerBus[c.id]) {
          try { window._dfplayerBus[c.id].stopAudio?.(); } catch (e) { }
        }
        if (c && c.type === 'tea5767' && window._tea5767Bus && window._tea5767Bus[c.id]) {
          try { window._tea5767Bus[c.id].stopAudio?.(); } catch (e) { }
        }
        if (c && c.type === 'fm_transmitter' && window._fmTransmitterBus && window._fmTransmitterBus[c.id]) {
          try { window._fmTransmitterBus[c.id].stopTx?.(); } catch (e) { }
        }
      }
    }
    this.components = [];
    this.wires = [];
    this.annotations = [];
    this.selected = null;
    this.selectedWire = null;
    this.selectedAnnotation = null;
    this._onChanged();
    this._notifySelectionChange();
  }

  deselectAll() {
    this._selectAll(false);
    this.selected = null;
    this.selectedWire = null;
    this.selectedAnnotation = null;
    this._render();
    this._notifySelectionChange();
  }

  rotateSelected() {
    const selComps = this.components.filter(c => c.selected);
    if (selComps.length === 0 && this.selected) selComps.push(this.selected);
    if (selComps.length === 0) return;
    this._pushHistory();
    for (const c of selComps) {
      c.rotation = ((c.rotation || 0) + 1) % 4;
    }
    this._onChanged();
    this._notifySelectionChange();
  }

  deleteSelected() {
    if (this.selectedAnnotation) {
      this._pushHistory();
      this.annotations = this.annotations.filter(a => a.id !== this.selectedAnnotation.id);
      this.selectedAnnotation = null;
      this._pushHistory();
      this._onChanged();
      this._notifySelectionChange();
      return;
    }
    const selComps = this.components.filter(c => c.selected);
    if (selComps.length > 0) {
      this._pushHistory();
      const ids = new Set(selComps.map(c => c.id));
      this.wires = this.wires.filter(w => !ids.has(w.from.instId) && !ids.has(w.to.instId));
      this.components = this.components.filter(c => !ids.has(c.id));
      this.selected = null;
      this.selectedPin = null;
      this.selectedWire = null;
      this.selectedAnnotation = null;
      this._onChanged();
      this._notifySelectionChange();
      return;
    }
    if (this.selectedWire) {
      this.removeWire(this.selectedWire.id);
      this._notifySelectionChange();
    }
  }

  selectAll() {
    this.components.forEach(c => c.selected = true);
    this.selected = this.components[this.components.length - 1] || null;
    (this.annotations || []).forEach(a => a.selected = false);
    this.selectedAnnotation = null;
    this._notifySelectionChange();
  }

  duplicateSelected() {
    // Collect all selected components
    let selComps = this.components.filter(c => c.selected);
    if (selComps.length === 0 && this.selected) selComps = [this.selected];
    if (selComps.length === 0) return null;

    this._pushHistory();
    this._selectAll(false);

    const selIds = new Set(selComps.map(c => c.id));
    const selWires = this.wires.filter(w => selIds.has(w.from.instId) && selIds.has(w.to.instId));
    const offset = this.GRID * 2;
    const idMap = {};
    const dupes = [];

    for (const orig of selComps) {
      const def = window.ArduinoComponents.COMPONENT_DEFS[orig.type];
      const newId = `${orig.type}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      idMap[orig.id] = newId;
      const copy = {
        id: newId,
        type: orig.type,
        x: orig.x + offset,
        y: orig.y + offset,
        width: def ? def.width : orig.width,
        height: def ? def.height : orig.height,
        props: JSON.parse(JSON.stringify(orig.props || (def ? def.defaultProps : {}))),
        runtimeState: {},
        selected: true,
        rotation: orig.rotation || 0,
      };
      this.components.push(copy);
      dupes.push(copy);
    }

    for (const w of selWires) {
      const nf = idMap[w.from.instId], nt = idMap[w.to.instId];
      if (nf && nt) this.addWire(nf, w.from.pinId, nt, w.to.pinId, w.color, w.waypoints, { routeStyle: w.routeStyle, bezierCtrl: w.bezierCtrl });
    }

    this.selected = dupes[dupes.length - 1] || null;
    this.selectedWire = null;
    this._onChanged();
    this._notifySelectionChange();
    return this.selected;
  }

  copySelected() {
    // Collect all components where selected === true
    let selComps = this.components.filter(c => c.selected);
    // Fall back to single selected component
    if (selComps.length === 0 && this.selected) selComps = [this.selected];
    if (selComps.length === 0) return;

    const selIds = new Set(selComps.map(c => c.id));
    // Only copy wires where BOTH endpoints are in the selected set
    const selWires = this.wires.filter(w =>
      selIds.has(w.from.instId) && selIds.has(w.to.instId)
    );

    this._clipboard = {
      components: JSON.parse(JSON.stringify(selComps, (k, v) => k === '_componentInstance' ? undefined : v)),
      wires: JSON.parse(JSON.stringify(selWires)),
    };
  }

  paste() {
    if (!this._clipboard) return;
    const { components: origComps, wires: origWires } = this._clipboard;
    if (!origComps || origComps.length === 0) return;

    this._pushHistory();
    this._selectAll(false);

    // Compute bounding box of clipboard components for offset
    let minX = Infinity, minY = Infinity;
    for (const c of origComps) {
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
    }

    const offset = this.GRID * 4;
    const idMap = {}; // oldId ← newId
    const pastedComps = [];

    for (const orig of origComps) {
      const def = window.ArduinoComponents.COMPONENT_DEFS[orig.type];
      const newId = `${orig.type}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      idMap[orig.id] = newId;
      const copy = {
        id: newId,
        type: orig.type,
        x: orig.x + offset,
        y: orig.y + offset,
        width: def ? def.width : orig.width,
        height: def ? def.height : orig.height,
        props: JSON.parse(JSON.stringify(orig.props || {})),
        runtimeState: {},
        selected: true,
        rotation: orig.rotation || 0,
      };
      this.components.push(copy);
      pastedComps.push(copy);
    }

    // Remap and add wires
    for (const origWire of (origWires || [])) {
      const newFromId = idMap[origWire.from.instId];
      const newToId = idMap[origWire.to.instId];
      if (!newFromId || !newToId) continue;
      this.addWire(newFromId, origWire.from.pinId, newToId, origWire.to.pinId, origWire.color, origWire.waypoints, { routeStyle: origWire.routeStyle, bezierCtrl: origWire.bezierCtrl });
    }

    this.selected = pastedComps[pastedComps.length - 1] || null;
    this.selectedWire = null;

    // Update clipboard positions for sequential pastes
    for (const c of this._clipboard.components) {
      c.x += offset;
      c.y += offset;
    }

    this._onChanged();
  }

  startPlacing(type) {
    this.mode = 'placing';
    this.placingType = type;
    this.placingMouse = null;
    this.canvas.style.cursor = 'crosshair';
    const textButton = document.getElementById('btn-add-canvas-text');
    textButton?.classList.remove('active');
    textButton?.setAttribute('aria-pressed', 'false');
    // Show hint
    const hint = document.getElementById('placing-hint');
    const nameEl = document.getElementById('placing-name');
    if (hint && nameEl) {
      const def = window.ArduinoComponents.COMPONENT_DEFS[type];
      nameEl.textContent = def ? def.name : type;
      hint.classList.remove('hidden');
    }
    // Notify app that placing mode started
    if (this.onPlacingChanged) this.onPlacingChanged(true, type);
    this._notifySelectionChange();
  }

  startTextPlacement() {
    if (this.mode === 'placingText') {
      this.cancelPlacing();
      return;
    }
    if (this.mode === 'placing') this.cancelPlacing();
    this.mode = 'placingText';
    this.placingType = null;
    this.placingMouse = null;
    this.canvas.style.cursor = 'crosshair';
    const button = document.getElementById('btn-add-canvas-text');
    button?.classList.add('active');
    button?.setAttribute('aria-pressed', 'true');
    const hint = document.getElementById('placing-hint');
    const nameEl = document.getElementById('placing-name');
    if (hint && nameEl) {
      nameEl.textContent = 'Text annotation';
      hint.classList.remove('hidden');
    }
    if (this.onPlacingChanged) this.onPlacingChanged(true, null);
    this._notifySelectionChange();
  }

  addTextAnnotation(text, worldX, worldY, color = null) {
    const value = String(text || '');
    if (!value.trim()) return null;
    const annotation = {
      id: `text_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      text: value,
      x: this._snap(Number.isFinite(Number(worldX)) ? Number(worldX) : 0),
      y: this._snap(Number.isFinite(Number(worldY)) ? Number(worldY) : 0),
      selected: false,
    };
    if (typeof color === 'string' && color.trim()) {
      annotation.color = color.trim();
    }
    this._pushHistory();
    this.annotations.push(annotation);
    this._selectAll(false);
    annotation.selected = true;
    this.selectedAnnotation = annotation;
    this._pushHistory();
    this._onChanged();
    return annotation;
  }

  setComponentLabel(instId, label) {
    const comp = this.components.find(c => c.id === instId);
    if (!comp) return;
    this._pushHistory();
    comp.props = comp.props || {};
    comp.props.label = String(label ?? '').trim();
    this._pushHistory();
    this._onChanged();
    this._render();
  }

  setComponentLabelColor(instId, color) {
    const comp = this.components.find(c => c.id === instId);
    if (!comp) return;
    this._pushHistory();
    comp.props = comp.props || {};
    comp.props.labelColor = (typeof color === 'string' && color.trim()) ? color.trim() : null;
    this._pushHistory();
    this._onChanged();
    this._render();
  }

  setComponentLabelOffset(instId, offsetX, offsetY) {
    const comp = this.components.find(c => c.id === instId);
    if (!comp) return;
    this._pushHistory();
    comp.props = comp.props || {};
    comp.props.labelOffsetX = Number(offsetX) || 0;
    comp.props.labelOffsetY = Number(offsetY) || 0;
    this._pushHistory();
    this._onChanged();
    this._render();
  }

  resetComponentLabelOffset(instId) {
    const comp = this.components.find(c => c.id === instId);
    if (!comp) return;
    this._pushHistory();
    comp.props = comp.props || {};
    delete comp.props.labelOffsetX;
    delete comp.props.labelOffsetY;
    this._pushHistory();
    this._onChanged();
    this._render();
  }

  setAnnotationColor(annotationId, color) {
    const ann = (this.annotations || []).find(a => a.id === annotationId);
    if (!ann) return;
    this._pushHistory();
    ann.color = (typeof color === 'string' && color.trim()) ? color.trim() : null;
    this._pushHistory();
    this._onChanged();
    this._render();
  }

  setAnnotationText(annotationId, text) {
    const ann = (this.annotations || []).find(a => a.id === annotationId);
    if (!ann) return;
    this._pushHistory();
    ann.text = String(text ?? '');
    this._pushHistory();
    this._onChanged();
    this._render();
  }

  _placeTextAnnotation(world) {
    const text = window.prompt('Enter annotation text:');
    if (text !== null) this.addTextAnnotation(text, world.x, world.y);
  }

  cancelPlacing() {
    this.mode = 'idle';
    this.placingType = null;
    this.placingMouse = null;
    this.canvas.style.cursor = '';
    const button = document.getElementById('btn-add-canvas-text');
    button?.classList.remove('active');
    button?.setAttribute('aria-pressed', 'false');
    const hint = document.getElementById('placing-hint');
    if (hint) hint.classList.add('hidden');
    const nameEl = document.getElementById('placing-name');
    if (nameEl) nameEl.textContent = 'Component';
    // Remove active class from sidebar
    document.querySelectorAll('.comp-item').forEach(el => el.classList.remove('placing'));
    // Notify app that placing mode ended
    if (this.onPlacingChanged) this.onPlacingChanged(false);
    this._notifySelectionChange();
  }

  /* -------------- EVENT HANDLING -------------- */
  _bindEvents() {
    const canvas = this.canvas;

    window.addEventListener('resize', () => this._resize());
    canvas.addEventListener('mousedown', e => this._onMouseDown(e));
    canvas.addEventListener('mousemove', e => this._onMouseMove(e));
    canvas.addEventListener('mouseup', e => this._onMouseUp(e));
    canvas.addEventListener('wheel', e => this._onWheel(e), { passive: false });
    canvas.addEventListener('dblclick', e => this._onDblClick(e));
    canvas.addEventListener('contextmenu', e => this._onContextMenu(e));
    canvas.addEventListener('mouseleave', () => {
      this._hidePinTooltip();
      this._hideWireTooltip();
    });

    // Touch events for mobile
    canvas.addEventListener('touchstart', e => this._onTouchStart(e), { passive: false });
    canvas.addEventListener('touchmove', e => this._onTouchMove(e), { passive: false });
    canvas.addEventListener('touchend', e => this._onTouchEnd(e), { passive: false });

    document.addEventListener('keydown', e => this._onKeyDown(e));
    document.addEventListener('keyup', e => this._onKeyUp(e));
    document.addEventListener('mouseup', () => {
      if (this.mode === 'panning') this.mode = 'idle';
      this._releasePointerHeldButton();
    });
  }

  /* --------------- TOUCH HANDLERS --------------- */
  _onTouchStart(e) {
    if (e.touches.length === 2) {
      e.preventDefault();
      clearTimeout(this._longPressTimer);
      this._touchActive = false;
      this._pinchStart = this._getTouchDist(e.touches);
      this._pinchCenter = this._getTouchCenter(e.touches);
      this._isPinching = true;
      return;
    }
    if (e.touches.length === 1) {
      e.preventDefault();
      this._touchActive = true;
      const touch = e.touches[0];
      const rect = this.canvas.getBoundingClientRect();
      const offsetX = touch.clientX - rect.left;
      const offsetY = touch.clientY - rect.top;

      // Double-tap detection
      const now = Date.now();
      if (this._lastTapTime && (now - this._lastTapTime < 350) && this._lastTapPos) {
        const tapDist = Math.hypot(touch.clientX - this._lastTapPos.x, touch.clientY - this._lastTapPos.y);
        if (tapDist < 30) {
          clearTimeout(this._longPressTimer);
          this._lastTapTime = 0;
          this._lastTapPos = null;
          this._onDblClick({ offsetX, offsetY, clientX: touch.clientX, clientY: touch.clientY });
          return;
        }
      }
      this._lastTapTime = now;
      this._lastTapPos = { x: touch.clientX, y: touch.clientY };

      this._longPressTimer = setTimeout(() => {
        this._onLongPress(offsetX, offsetY);
      }, 500);
      this._touchStartPos = { x: touch.clientX, y: touch.clientY };
      // Simulate mouse event for single tap
      this._onMouseDown({ button: 0, offsetX, offsetY, clientX: touch.clientX, clientY: touch.clientY, altKey: false });
    }
  }

  _onTouchMove(e) {
    if (this._isPinching && e.touches.length === 2) {
      e.preventDefault();
      const dist = this._getTouchDist(e.touches);
      const center = this._getTouchCenter(e.touches);
      const factor = dist / (this._pinchStart || dist);
      const rect = this.canvas.getBoundingClientRect();
      const mx = center.x - rect.left;
      const my = center.y - rect.top;

      // Two-finger pan: move canvas with gesture center
      if (this._pinchCenter) {
        this.panX += (center.x - this._pinchCenter.x);
        this.panY += (center.y - this._pinchCenter.y);
      }

      if (Math.abs(factor - 1) > 0.005) {
        this.panX -= (mx - this.panX) * (factor - 1);
        this.panY -= (my - this.panY) * (factor - 1);
        this.zoom = Math.max(0.1, Math.min(4, this.zoom * factor));
      }
      this._pinchStart = dist;
      this._pinchCenter = center;
      this._updateZoomDisplay();
      this._render();
      return;
    }
    if (e.touches.length === 1 && !this._isPinching) {
      const touch = e.touches[0];
      const rect = this.canvas.getBoundingClientRect();
      const offsetX = touch.clientX - rect.left;
      const offsetY = touch.clientY - rect.top;
      // Cancel long press if moved too far
      if (this._touchStartPos) {
        const dx = touch.clientX - this._touchStartPos.x;
        const dy = touch.clientY - this._touchStartPos.y;
        const touchDistance = Math.sqrt(dx * dx + dy * dy);
        if (touchDistance > 10) {
          clearTimeout(this._longPressTimer);
        }
        if (this._touchActive && this.mode === 'dragging'
          && this.dragging?.inst.type === 'logic_level_in'
          && !this.dragging.moved && touchDistance <= 10) {
          return;
        }
      }
      this._onMouseMove({ offsetX, offsetY, clientX: touch.clientX, clientY: touch.clientY, button: 0 });
    }
  }

  _onTouchEnd(e) {
    clearTimeout(this._longPressTimer);
    if (this._isPinching) {
      if (e.touches.length === 0) {
        this._isPinching = false;
        this._touchActive = false;
      }
      this._render();
      return;
    }
    if (e.changedTouches.length === 1) {
      const touch = e.changedTouches[0];
      const rect = this.canvas.getBoundingClientRect();
      const offsetX = touch.clientX - rect.left;
      const offsetY = touch.clientY - rect.top;
      this._onMouseUp({ offsetX, offsetY, clientX: touch.clientX, clientY: touch.clientY, button: 0 });
    }
    this._touchActive = false;
  }

  _getTouchDist(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  _getTouchCenter(touches) {
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    };
  }

  _onLongPress(offsetX, offsetY) {
    const world = this._toWorld(offsetX, offsetY);
    const comp = this._hitTestComp(world.x, world.y);
    if (comp) {
      this._selectAll(false);
      comp.selected = true;
      this.selected = comp;
      this._notifySelectionChange();
      if (window.App) window.App._showContextMenu(comp, offsetX + this.canvas.getBoundingClientRect().left, offsetY + this.canvas.getBoundingClientRect().top);
    }
  }

  _onMouseDown(e) {
    this._hideWireTooltip();
    this._hidePinTooltip();
    const world = this._toWorld(e.offsetX, e.offsetY);
    this._lastMouse = { x: e.clientX, y: e.clientY };

    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      // Middle/Alt+left = pan
      this.mode = 'panning';
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button === 0) {
      if (this.mode === 'placingText') {
        this._placeTextAnnotation(world);
        return;
      }
      if (this.mode === 'placing') {
        this._placeComponent(world);
        return;
      }

      // On-canvas logic tags take priority over the pins beneath them
      if (this.mode !== 'wiring') {
        const tagHit = this._hitTestTag(world.x, world.y);
        if (tagHit) {
          const t = tagHit.inst;
          if (!e.shiftKey) this._selectAll(false);
          t.selected = true;
          this.selected = t;
          this.selectedWire = null;
          this.mode = 'dragging';
          this.dragging = {
            inst: t,
            offsetX: world.x - t.x,
            offsetY: world.y - t.y,
            startX: t.x,
            startY: t.y,
            moved: false,
          };
          return;
        }
      }

      const annotationHit = this._hitTestAnnotation(world.x, world.y);
      if (annotationHit) {
        this._selectAll(false);
        annotationHit.selected = true;
        this.selectedAnnotation = annotationHit;
        this.selected = null;
        this.selectedWire = null;
        this.selectedComponentLabel = null;
        this.mode = 'annotationDragging';
        this.draggingAnnotation = {
          annotation: annotationHit,
          offsetX: world.x - annotationHit.x,
          offsetY: world.y - annotationHit.y,
          moved: false,
          historyPushed: false,
        };
        return;
      }

      const compLabelHit = this._hitTestComponentLabel(world.x, world.y);
      if (compLabelHit) {
        if (!e.shiftKey) this._selectAll(false);
        compLabelHit.inst.selected = true;
        this.selected = compLabelHit.inst;
        this.selectedWire = null;
        this.selectedAnnotation = null;
        this.selectedComponentLabel = compLabelHit.inst;
        this.mode = 'componentLabelDragging';
        this.draggingComponentLabel = {
          inst: compLabelHit.inst,
          startOffsetX: Number(compLabelHit.inst.props?.labelOffsetX) || 0,
          startOffsetY: Number(compLabelHit.inst.props?.labelOffsetY) || 0,
          startMouseX: world.x,
          startMouseY: world.y,
          moved: false,
          historyPushed: false,
        };
        this.canvas.style.cursor = 'move';
        this._notifySelectionChange();
        this._render();
        return;
      }

      // Check pin click first (start wiring)
      const pinHit = this._hitTestPin(world.x, world.y);
      if (pinHit) {
        this.selectedPin = { inst: pinHit.inst, pin: pinHit.pin };
        if (this.mode === 'wiring') {
          // Complete wire if compatible pin
          if (pinHit.inst.id !== this.wiringFrom.inst.id) {
            this.addWire(this.wiringFrom.inst.id, this.wiringFrom.pin.id, pinHit.inst.id, pinHit.pin.id);
          }
          this._endWiring();
        } else {
          // Start wiring
          this._startWiring(pinHit.inst, pinHit.pin, pinHit.worldX, pinHit.worldY);
        }
        return;
      }

      if (this.mode === 'wiring') {
        this._endWiring();
        return;
      }

      // Board reset button click (e.g. Arduino Uno / Nano / ESP32 on-board tactile reset button)
      const boardResetHit = this._hitTestBoardReset(world.x, world.y);
      if (boardResetHit) {
        const { inst } = boardResetHit;
        inst.runtimeState = inst.runtimeState || {};
        if (inst.runtimeState._resetReleaseTimer) {
          clearTimeout(inst.runtimeState._resetReleaseTimer);
        }
        inst.runtimeState._resetPressed = true;
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._notifySelectionChange();
        this._render();

        // Auto-release visual button press after 160ms
        inst.runtimeState._resetReleaseTimer = setTimeout(() => {
          inst.runtimeState._resetPressed = false;
          inst.runtimeState._resetReleaseTimer = null;
          this._render();
        }, 160);

        this._handleBoardResetClick(inst);
        return;
      }

      // STM32 on-board User Button (B1)
      const userBtnHit = this._hitTestBoardUserButton(world.x, world.y);
      if (userBtnHit) {
        const { inst } = userBtnHit;
        inst.runtimeState = inst.runtimeState || {};
        inst.runtimeState._userBtnPressed = true;
        this._activeUserButton = inst;
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._notifySelectionChange();
        this._setStm32UserButtonState(inst, 1);
        this._render();
        return;
      }

      // STM32 on-board Capacitive Touchscreen (FT5336 on 4.3" LCD)
      const tsHit = this._hitTestBoardTouchscreen(world.x, world.y);
      if (tsHit) {
        const { inst, touchX, touchY } = tsHit;
        inst.runtimeState = inst.runtimeState || {};
        inst.runtimeState.touchState = {
          touched: true,
          touchDetected: 1,
          x: touchX,
          y: touchY,
          time: Date.now()
        };
        this.mode = 'touchdrag';
        this.touchDrag = { inst, touchX, touchY };
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._notifySelectionChange();
        this._render();
        return;
      }

      // Interactive on-canvas slider (potentiometer / sensor value)
      const sliderHit = this._hitTestSlider(world.x, world.y);
      if (sliderHit) {
        this._selectAll(false);
        this.selected = null;
        this.selectedWire = null;
        this.selectedAnnotation = null;
        this.mode = 'sliderdrag';
        this.sliderDrag = sliderHit;
        this._updateSliderValue(sliderHit, world.x, world.y);
        return;
      }

      // Inline toggle inside a component (Power/Output switches on bench supply, MB102 power button)
      const inlineHit = this._hitTestInlineToggle(world.x, world.y);
      if (inlineHit) {
        const { inst, ctrl } = inlineHit;
        inst.runtimeState = inst.runtimeState || {};
        const cur = Number(inst.runtimeState[ctrl.field] ?? inst.props?.[ctrl.field] ?? ctrl.min);
        const nextVal = cur > 0 ? ctrl.min : ctrl.max;
        inst.runtimeState[ctrl.field] = nextVal;
        inst.props = inst.props || {};
        inst.props[ctrl.field] = nextVal;
        if (typeof this._onInteractiveInputChanged === 'function') {
          this._onInteractiveInputChanged(inst, ctrl.field, nextVal);
        }
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._pushHistory();
        this._onChanged();
        this._recalculateNets();
        return;
      }

      // MB102 Jumper click (switch top or bottom rail voltage directly on board)
      const mbJumperHit = this._hitTestMb102Jumper(world.x, world.y);
      if (mbJumperHit) {
        const { inst, rail, targetVoltage } = mbJumperHit;
        const propField = rail === 'top' ? 'topVoltage' : 'bottomVoltage';
        const curVal = String(inst.runtimeState?.[propField] ?? inst.props?.[propField] ?? (rail === 'top' ? '5V' : '3.3V'));
        let nextVal = targetVoltage;
        if (!nextVal || nextVal === curVal) {
          // Cycle: 5V -> 3.3V -> OFF -> 5V
          if (curVal === '5V') nextVal = '3.3V';
          else if (curVal === '3.3V') nextVal = 'OFF';
          else nextVal = '5V';
        }
        inst.props = inst.props || {};
        inst.runtimeState = inst.runtimeState || {};
        inst.props[propField] = nextVal;
        inst.runtimeState[propField] = nextVal;
        if (typeof this._onInteractiveInputChanged === 'function') {
          this._onInteractiveInputChanged(inst, propField, nextVal);
        }
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._pushHistory();
        this._onChanged();
        this._recalculateNets();
        return;
      }

      // DSO button clicks (channel toggles, trigger, mode, etc.)
      const dsoHit = this._hitTestDsoButton(world.x, world.y);
      if (dsoHit) {
        const { inst, key } = dsoHit;
        inst.runtimeState = inst.runtimeState || {};
        this._handleDsoButtonClick(inst, key);
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._render();
        return;
      }

      // Function Generator button clicks (wave selectors)
      const funcGenHit = this._hitTestFuncGenButton(world.x, world.y);
      if (funcGenHit) {
        const { inst, key } = funcGenHit;
        inst.runtimeState = inst.runtimeState || {};
        this._handleFuncGenButtonClick(inst, key);
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        return;
      }

      // DIP switch individual toggle
      const dipHit = this._hitTestDipSwitch(world.x, world.y);
      if (dipHit) {
        const { inst, bit } = dipHit;
        inst.runtimeState = inst.runtimeState || {};
        const cur = inst.runtimeState.switches ?? inst.props.switches ?? 0;
        inst.runtimeState.switches = cur ^ (1 << bit);
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        const dipSim = this._getSimForInst(inst);
        if (dipSim && dipSim.isRunning && dipSim.pinStates) {
          this.updateSimState(dipSim.pinStates);
        }
        this._render();
        return;
      }

      // Keypad button click — press on click, auto-release after 150ms
      const keypadHit = this._hitTestKeypadButton(world.x, world.y);
      if (keypadHit) {
        const { inst, key } = keypadHit;
        inst.runtimeState = inst.runtimeState || {};
        // Clear any pending release timer
        if (inst.runtimeState._keyReleaseTimer) clearTimeout(inst.runtimeState._keyReleaseTimer);
        inst.runtimeState.pressedKey = key;
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._render();
        // Auto-release after 150ms
        inst.runtimeState._keyReleaseTimer = setTimeout(() => {
          inst.runtimeState.pressedKey = null;
          this._render();
        }, 150);
        return;
      }

      // IR Remote button click — press on click, send code to all ir_receiver instances
      const irRemoteHit = this._hitTestIrRemoteButton(world.x, world.y);
      if (irRemoteHit) {
        if (window.ArduinoSim && typeof window.ArduinoSim._resumeAudio === 'function') {
          window.ArduinoSim._resumeAudio();
        }
        const { inst, btn } = irRemoteHit;
        inst.runtimeState = inst.runtimeState || {};
        if (inst.runtimeState._irReleaseTimer) clearTimeout(inst.runtimeState._irReleaseTimer);
        inst.runtimeState.lastButton = btn.label;
        inst.runtimeState.code = btn.code;
        inst.props.code = btn.code;
        // Send code to all ir_receiver instances on canvas
        for (const other of this.components) {
          if (other.type === 'ir_receiver') {
            other.runtimeState = other.runtimeState || {};
            other.runtimeState.code = btn.code;
            other.runtimeState.decoding = true;
            other.props.code = btn.code;
          }
        }
        this._selectAll(false);
        inst.selected = true;
        this.selected = inst;
        this._render();
        // Auto-release button highlight after 200ms
        inst.runtimeState._irReleaseTimer = setTimeout(() => {
          inst.runtimeState.lastButton = '';
          this._render();
        }, 200);
        return;
      }

      // Check wire click (select and/or start dragging segment/handle)
      const wireDetail = this._hitTestWireDetails(world.x, world.y);
      if (wireDetail) {
        this._selectAll(false);
        this.selectedWire = wireDetail.wire;
        this.selected = null;
        this._notifySelectionChange();

        const wire = wireDetail.wire;

        // Bezier control point drag
        if (wireDetail.bezierCtrl >= 0 && wire.routeStyle === 'bezier') {
          this.mode = 'wiredrag';
          this.draggingWire = {
            wireId: wire.id,
            bezierCtrl: wireDetail.bezierCtrl,
            handleIdx: -1,
            segIdx: -1,
            startWorld: { x: world.x, y: world.y },
            initialBezierCtrl: wire.bezierCtrl ? {
              c1: { x: wire.bezierCtrl.c1.x, y: wire.bezierCtrl.c1.y },
              c2: { x: wire.bezierCtrl.c2.x, y: wire.bezierCtrl.c2.y }
            } : null,
            moved: false
          };
          this.canvas.style.cursor = 'grabbing';
          return;
        }

        // If orthogonal wire doesn't have waypoints yet, initialize them from current polyline
        if (wire.routeStyle !== 'bezier' && (!wire.waypoints || wire.waypoints.length === 0) && wireDetail.pathData && wireDetail.pathData.pts && wireDetail.pathData.pts.length > 2) {
          wire.waypoints = wireDetail.pathData.pts.slice(1, -1).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
        }

        const pathData = this._wirePath(wire);
        const currentPts = pathData ? (pathData.type === 'bezier' ? [pathData.p1, pathData.c1, pathData.c2, pathData.p2] : pathData.pts) : (wireDetail.pathData ? wireDetail.pathData.pts : null);

        this.mode = 'wiredrag';
        this.draggingWire = {
          wireId: wire.id,
          handleIdx: wireDetail.handleIdx,
          segIdx: wireDetail.segIdx,
          bezierCtrl: -1,
          startWorld: { x: world.x, y: world.y },
          initialWaypoints: (wire.waypoints || []).map(p => ({ x: p.x, y: p.y })),
          initialBezierCtrl: wire.bezierCtrl ? {
            c1: { x: wire.bezierCtrl.c1.x, y: wire.bezierCtrl.c1.y },
            c2: { x: wire.bezierCtrl.c2.x, y: wire.bezierCtrl.c2.y }
          } : null,
          pts: currentPts ? currentPts.map(p => ({ x: p.x, y: p.y })) : [],
          moved: false
        };
        this.canvas.style.cursor = 'grabbing';
        return;
      }

      // Check component click
      const compHit = this._hitTestComp(world.x, world.y);
      if (compHit) {
        if (!e.shiftKey) this._selectAll(false);
        else {
          (this.annotations || []).forEach(a => a.selected = false);
          this.selectedAnnotation = null;
        }
        compHit.selected = true;
        this.selected = compHit;
        this.selectedWire = null;
        this._notifySelectionChange();

        // --- push_button / ttp223_touch interactive pad ---
        if (compHit.type === 'push_button') {
          compHit.runtimeState = compHit.runtimeState || {};
          if (this._isMomentaryButton(compHit)) {
            compHit.runtimeState.pressed = true;
            this._pointerHeldButton = compHit;
          } else {
            compHit.runtimeState.pressed = !compHit.runtimeState.pressed;
          }
        } else if (compHit.type === 'ttp223_touch') {
          compHit.runtimeState = compHit.runtimeState || {};
          const latch = Boolean(compHit.runtimeState.latchMode ?? compHit.props?.latchMode ?? 0);
          if (latch) {
            const nextVal = compHit.runtimeState.touched ? 0 : 1;
            compHit.runtimeState.touched = nextVal;
            if (compHit.props) compHit.props.touched = nextVal;
          } else {
            compHit.runtimeState.touched = 1;
            if (compHit.props) compHit.props.touched = 1;
            this._pointerHeldButton = compHit;
          }
        }
        // ------------------------------------------------

        this.mode = 'dragging';
        this.dragging = {
          inst: compHit,
          offsetX: world.x - compHit.x,
          offsetY: world.y - compHit.y,
          startX: compHit.x,
          startY: compHit.y,
          moved: false,
        };
        return;
      }

      // Click on empty space — Shift+Drag marquee box selection, otherwise pan
      if (e.shiftKey) {
        this.mode = 'marquee';
        this._marquee = { x1: world.x, y1: world.y, x2: world.x, y2: world.y };
        this.canvas.style.cursor = 'crosshair';
        return;
      }

      this._selectAll(false);
      this.selected = null;
      this.selectedWire = null;
      this._notifySelectionChange();

      // Start pan
      this.mode = 'panning';
      this.canvas.style.cursor = 'grabbing';
    }
  }

  _onMouseMove(e) {
    const world = this._toWorld(e.offsetX, e.offsetY);
    this._updateCoords(e.offsetX, e.offsetY, world);

    if (this.mode === 'marquee' && this._marquee) {
      this._marquee.x2 = world.x;
      this._marquee.y2 = world.y;
      return;
    }

    if (this.mode === 'panning') {
      const dx = e.clientX - this._lastMouse.x;
      const dy = e.clientY - this._lastMouse.y;
      this.panX += dx;
      this.panY += dy;
      this._lastMouse = { x: e.clientX, y: e.clientY };
      this._hidePinTooltip();
      this._hideWireTooltip();
      this._positionQuickControls(this.selected);
      return;
    }

    if (this.mode === 'annotationDragging' && this.draggingAnnotation) {
      const { annotation } = this.draggingAnnotation;
      const newX = this._snap(world.x - this.draggingAnnotation.offsetX);
      const newY = this._snap(world.y - this.draggingAnnotation.offsetY);
      if (newX !== annotation.x || newY !== annotation.y) {
        if (!this.draggingAnnotation.historyPushed) {
          this._pushHistory();
          this.draggingAnnotation.historyPushed = true;
        }
        annotation.x = newX;
        annotation.y = newY;
        this.draggingAnnotation.moved = true;
      }
      this._lastMouse = { x: e.clientX, y: e.clientY };
      this._hidePinTooltip();
      return;
    }

    if (this.mode === 'componentLabelDragging' && this.draggingComponentLabel) {
      const dx = world.x - this.draggingComponentLabel.startMouseX;
      const dy = world.y - this.draggingComponentLabel.startMouseY;
      const newOffsetX = this._snap(this.draggingComponentLabel.startOffsetX + dx);
      const newOffsetY = this._snap(this.draggingComponentLabel.startOffsetY + dy);
      const inst = this.draggingComponentLabel.inst;
      inst.props = inst.props || {};
      if (newOffsetX !== (inst.props.labelOffsetX || 0) || newOffsetY !== (inst.props.labelOffsetY || 0)) {
        if (!this.draggingComponentLabel.historyPushed) {
          this._pushHistory();
          this.draggingComponentLabel.historyPushed = true;
        }
        inst.props.labelOffsetX = newOffsetX;
        inst.props.labelOffsetY = newOffsetY;
        this.draggingComponentLabel.moved = true;
      }
      this._lastMouse = { x: e.clientX, y: e.clientY };
      this._hidePinTooltip();
      return;
    }

    if (this.mode === 'dragging' && this.dragging) {
      const rawX = this._snap(world.x - this.dragging.offsetX);
      const rawY = this._snap(world.y - this.dragging.offsetY);
      const snapped = this._snapToBreadboard(this.dragging.inst, rawX, rawY);
      this.dragging.inst.x = snapped.x;
      this.dragging.inst.y = snapped.y;
      this.dragging.moved = true;
      this._lastMouse = { x: e.clientX, y: e.clientY };
      this._hidePinTooltip();
      this._hideWireTooltip();
      this._positionQuickControls(this.dragging.inst);
      this._directContacts = null;
      return;
    }

    if (this.mode === 'sliderdrag' && this.sliderDrag) {
      this._updateSliderValue(this.sliderDrag, world.x, world.y);
      return;
    }

    if (this.mode === 'marquee' && this._marquee) {
      const x1 = Math.min(this._marquee.x1, this._marquee.x2);
      const y1 = Math.min(this._marquee.y1, this._marquee.y2);
      const x2 = Math.max(this._marquee.x1, this._marquee.x2);
      const y2 = Math.max(this._marquee.y1, this._marquee.y2);
      const defs = (typeof window !== 'undefined' && window.ArduinoComponents?.COMPONENT_DEFS) || {};
      this._selectAll(false);
      let lastSel = null;
      for (const c of this.components) {
        const d = defs[c.type];
        const cw = d ? d.width : (c.width || 40);
        const ch = d ? d.height : (c.height || 40);
        if (c.x + cw >= x1 && c.x <= x2 && c.y + ch >= y1 && c.y <= y2) {
          c.selected = true;
          lastSel = c;
        }
      }
      this.selected = lastSel;
      this.mode = 'idle';
      this._marquee = null;
      this.canvas.style.cursor = '';
      this._notifySelectionChange();
      this._render();
      return;
    }
    if (this.mode === 'wiredrag' && this.draggingWire) {
      const wire = this.wires.find(w => w.id === this.draggingWire.wireId);
      if (!wire) return;

      this.draggingWire.moved = true;
      const snapX = this._snap(world.x);
      const snapY = this._snap(world.y);

      // Case 0: Dragging a bezier control point
      if (this.draggingWire.bezierCtrl >= 0 && wire.routeStyle === 'bezier') {
        if (!wire.bezierCtrl) {
          const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
          const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
          const d1 = this._getPinExitDir(wire.from.instId, wire.from.pinId);
          const d2 = this._getPinExitDir(wire.to.instId, wire.to.pinId);
          wire.bezierCtrl = this._autoBezierCtrl(p1, d1, p2, d2);
        }
        const ctrlIdx = this.draggingWire.bezierCtrl;
        if (ctrlIdx === 0) {
          wire.bezierCtrl.c1.x = snapX;
          wire.bezierCtrl.c1.y = snapY;
        } else {
          wire.bezierCtrl.c2.x = snapX;
          wire.bezierCtrl.c2.y = snapY;
        }
        this._render();
        return;
      }

      const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
      const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
      if (!p1 || !p2) return;

      // Case 0b: Dragging a bezier wire segment (not a control point)
      if (wire.routeStyle === 'bezier' && this.draggingWire.handleIdx < 0 && this.draggingWire.bezierCtrl < 0) {
        if (!wire.bezierCtrl) {
          const d1 = this._getPinExitDir(wire.from.instId, wire.from.pinId);
          const d2 = this._getPinExitDir(wire.to.instId, wire.to.pinId);
          wire.bezierCtrl = this._autoBezierCtrl(p1, d1, p2, d2);
        }
        const dx = snapX - this.draggingWire.startWorld.x;
        const dy = snapY - this.draggingWire.startWorld.y;
        if (this.draggingWire.initialBezierCtrl) {
          wire.bezierCtrl.c1.x = this.draggingWire.initialBezierCtrl.c1.x + dx;
          wire.bezierCtrl.c1.y = this.draggingWire.initialBezierCtrl.c1.y + dy;
          wire.bezierCtrl.c2.x = this.draggingWire.initialBezierCtrl.c2.x + dx;
          wire.bezierCtrl.c2.y = this.draggingWire.initialBezierCtrl.c2.y + dy;
        }
        this._render();
        return;
      }

      // Case 1: Dragging an existing waypoint handle directly
      if (this.draggingWire.handleIdx >= 0 && wire.waypoints && wire.waypoints[this.draggingWire.handleIdx]) {
        wire.waypoints[this.draggingWire.handleIdx].x = snapX;
        wire.waypoints[this.draggingWire.handleIdx].y = snapY;
        this._render();
        return;
      }

      // Case 2: Dragging a segment
      const initPts = [p1, ...this.draggingWire.initialWaypoints.map(p => ({ x: p.x, y: p.y })), p2];
      const segIdx = this.draggingWire.segIdx;

      if (segIdx >= 0 && segIdx < initPts.length - 1) {
        const a = initPts[segIdx];
        const b = initPts[segIdx + 1];
        const isHoriz = Math.abs(a.y - b.y) <= 2;
        const isVert = Math.abs(a.x - b.x) <= 2;

        if (isHoriz) {
          if (initPts.length === 2) {
            wire.waypoints = [
              { x: a.x, y: snapY },
              { x: b.x, y: snapY }
            ];
          } else if (segIdx === 0) {
            const nextWp = initPts[1];
            wire.waypoints = [
              { x: a.x, y: snapY },
              { x: nextWp.x, y: snapY },
              ...initPts.slice(2, -1)
            ];
          } else if (segIdx === initPts.length - 2) {
            const prevWp = initPts[initPts.length - 2];
            wire.waypoints = [
              ...initPts.slice(1, -2),
              { x: prevWp.x, y: snapY },
              { x: b.x, y: snapY }
            ];
          } else {
            const wps = this.draggingWire.initialWaypoints.map(p => ({ ...p }));
            const wpAIdx = segIdx - 1;
            const wpBIdx = segIdx;
            if (wps[wpAIdx]) wps[wpAIdx].y = snapY;
            if (wps[wpBIdx]) wps[wpBIdx].y = snapY;
            wire.waypoints = wps;
          }
        } else if (isVert) {
          if (initPts.length === 2) {
            wire.waypoints = [
              { x: snapX, y: a.y },
              { x: snapX, y: b.y }
            ];
          } else if (segIdx === 0) {
            const nextWp = initPts[1];
            wire.waypoints = [
              { x: snapX, y: a.y },
              { x: snapX, y: nextWp.y },
              ...initPts.slice(2, -1)
            ];
          } else if (segIdx === initPts.length - 2) {
            const prevWp = initPts[initPts.length - 2];
            wire.waypoints = [
              ...initPts.slice(1, -2),
              { x: snapX, y: prevWp.y },
              { x: snapX, y: b.y }
            ];
          } else {
            const wps = this.draggingWire.initialWaypoints.map(p => ({ ...p }));
            const wpAIdx = segIdx - 1;
            const wpBIdx = segIdx;
            if (wps[wpAIdx]) wps[wpAIdx].x = snapX;
            if (wps[wpBIdx]) wps[wpBIdx].x = snapX;
            wire.waypoints = wps;
          }
        } else {
          if (segIdx === 0) {
            wire.waypoints = [{ x: snapX, y: snapY }, ...initPts.slice(2, -1)];
          } else {
            const wps = this.draggingWire.initialWaypoints.map(p => ({ ...p }));
            if (wps[segIdx - 1]) {
              wps[segIdx - 1].x = snapX;
              wps[segIdx - 1].y = snapY;
            }
            wire.waypoints = wps;
          }
        }
      }

      this._render();
      return;
    }

    if (this.mode === 'touchdrag' && this.touchDrag) {
      const { inst } = this.touchDrag;
      const { lx, ly } = this._getLocalCoords(inst, world.x, world.y);
      const LCD_W = 320, LCD_H = 175;
      const LCD_X = (inst.width - LCD_W) / 2;
      const LCD_Y = 24;
      const touchX = Math.max(0, Math.min(479, Math.round(((lx - LCD_X) / LCD_W) * 480)));
      const touchY = Math.max(0, Math.min(271, Math.round(((ly - LCD_Y) / LCD_H) * 272)));
      inst.runtimeState = inst.runtimeState || {};
      inst.runtimeState.touchState = {
        touched: true,
        touchDetected: 1,
        x: touchX,
        y: touchY,
        time: Date.now()
      };
      this._render();
      return;
    }

    if (this.mode === 'wiring') {
      this.wireMouse = world;
      const hoverPin = this._hitTestPin(world.x, world.y);
      this.hoveredPin = hoverPin ? { inst: hoverPin.inst, pin: hoverPin.pin } : null;
      this._hidePinTooltip();
      this._hideWireTooltip();
      return;
    }

    if (this.mode === 'placing') {
      this.placingMouse = world;
      this._hidePinTooltip();
      this._hideWireTooltip();
      return;
    }
    if (this.mode === 'placingText') {
      this.placingMouse = world;
      this._hidePinTooltip();
      this._hideWireTooltip();
      return;
    }

    // Hover cursor + pin tooltip
    const tagHover = this._hitTestTag(world.x, world.y);
    const pin = tagHover ? null : this._hitTestPin(world.x, world.y);
    const boardResetHover = this._hitTestBoardReset(world.x, world.y);
    const boardUserBtnHover = this._hitTestBoardUserButton(world.x, world.y);
    const boardTouchHover = this._hitTestBoardTouchscreen(world.x, world.y);
    const comp = this._hitTestComp(world.x, world.y);
    const wireDetail = this._hitTestWireDetails(world.x, world.y);
    const irRemoteHover = this._hitTestIrRemoteHover(world.x, world.y);

    const nextHoveredPin = pin ? { inst: pin.inst, pin: pin.pin } : null;
    const prevPinKey = this.hoveredPin ? `${this.hoveredPin.inst?.id}:${this.hoveredPin.pin?.id}` : null;
    const nextPinKey = nextHoveredPin ? `${nextHoveredPin.inst?.id}:${nextHoveredPin.pin?.id}` : null;
    if (prevPinKey !== nextPinKey) {
      this.hoveredPin = nextHoveredPin;
      this._render();
    }

    const nextHoveredWire = (!tagHover && !pin && !boardResetHover && !boardUserBtnHover && !boardTouchHover && !irRemoteHover && wireDetail)
      ? wireDetail.wire
      : null;
    if ((this.hoveredWire ? this.hoveredWire.id : null) !== (nextHoveredWire ? nextHoveredWire.id : null)) {
      this.hoveredWire = nextHoveredWire;
      this._render();
    }

    // Update IR Remote hover state
    for (const inst of this.components) {
      if (inst.type === 'ir_remote') {
        const wasHovered = inst.runtimeState?._hovered;
        inst.runtimeState = inst.runtimeState || {};
        inst.runtimeState._hovered = (irRemoteHover === inst);
        if (wasHovered !== inst.runtimeState._hovered) this._render();
      }
      if (inst.type === 'sd_card') {
        const wasHovered = inst.runtimeState?._hovered;
        inst.runtimeState = inst.runtimeState || {};
        inst.runtimeState._hovered = (comp === inst);
        if (wasHovered !== inst.runtimeState._hovered) this._render();
      }
    }

    if (tagHover) {
      this.canvas.style.cursor = 'pointer';
      this._hidePinTooltip();
      this._hideWireTooltip();
    } else if (pin) {
      this.canvas.style.cursor = 'crosshair';
      this._hideWireTooltip();
      this._showPinTooltip(pin, e);
    } else if (boardResetHover || boardUserBtnHover) {
      this.canvas.style.cursor = 'pointer';
      this._hidePinTooltip();
      this._hideWireTooltip();
    } else if (boardTouchHover) {
      this.canvas.style.cursor = 'crosshair';
      this._hidePinTooltip();
      this._hideWireTooltip();
    } else if (irRemoteHover || this._hitTestInlineToggle(world.x, world.y) || this._hitTestMb102Jumper(world.x, world.y)) {
      this.canvas.style.cursor = 'pointer';
      this._hidePinTooltip();
      this._hideWireTooltip();
    } else {
      this._hidePinTooltip();
      if (this._hitTestAnnotation(world.x, world.y)) {
        this.canvas.style.cursor = 'move';
        this._hideWireTooltip();
      } else if (this._hitTestComponentLabel(world.x, world.y)) {
        this.canvas.style.cursor = 'move';
        this._hideWireTooltip();
      } else if (wireDetail) {
        this.canvas.style.cursor = 'grab';
        this._showWireTooltip(wireDetail.wire, e);
      } else if (comp) {
        this.canvas.style.cursor = 'move';
        this._hideWireTooltip();
      } else {
        this.canvas.style.cursor = '';
        this._hideWireTooltip();
      }
    }
  }

  _onMouseUp(e) {
    if (this.mode === 'annotationDragging' && this.draggingAnnotation) {
      if (this.draggingAnnotation.moved) this._onChanged();
      if (this.draggingAnnotation.moved) this._pushHistory();
      this.mode = 'idle';
      this.draggingAnnotation = null;
      this.canvas.style.cursor = '';
    }
    if (this.mode === 'componentLabelDragging' && this.draggingComponentLabel) {
      if (this.draggingComponentLabel.moved) this._onChanged();
      if (this.draggingComponentLabel.moved) this._pushHistory();
      this.mode = 'idle';
      this.draggingComponentLabel = null;
      this.canvas.style.cursor = '';
    }
    if (this.mode === 'dragging' && this.dragging) {
      const dragged = this.dragging.inst;
      // A momentary button opens the instant the pointer comes back up.
      if (dragged && dragged.type === 'push_button' && this._isMomentaryButton(dragged)) {
        this._setPushButton(dragged, false);
      } else if (dragged && dragged.type === 'ttp223_touch') {
        const latch = Boolean(dragged.runtimeState?.latchMode ?? dragged.props?.latchMode ?? 0);
        if (!latch) {
          dragged.runtimeState = dragged.runtimeState || {};
          dragged.runtimeState.touched = 0;
          if (dragged.props) dragged.props.touched = 0;
        }
      }
      this._pointerHeldButton = null;
      if (this.dragging.moved) {
        if (dragged && (dragged.type === 'logic_level_in' || dragged.type === 'logic_level_out')) {
          this._tryAttachTag(dragged);
        }
        this._pushHistory();
        this._onChanged();
      } else if (dragged && dragged.type === 'logic_level_in') {
        // Click without moving — toggle the input tag's level
        this._toggleLogicTag(dragged);
      } else if (dragged && dragged.type === 'slide_switch') {
        // Click without moving — slide the actuator to the other throw
        this._toggleSlideSwitch(dragged);
      }
      this.mode = 'idle';
      this.dragging = null;
    }
    if (this.mode === 'panning') {
      this.mode = 'idle';
      this.canvas.style.cursor = '';
    }
    if (this.mode === 'sliderdrag') {
      this.mode = 'idle';
      this.sliderDrag = null;
    }
    if (this.mode === 'touchdrag') {
      if (this.touchDrag && this.touchDrag.inst) {
        const inst = this.touchDrag.inst;
        if (inst.runtimeState && inst.runtimeState.touchState) {
          inst.runtimeState.touchState.touched = false;
          inst.runtimeState.touchState.touchDetected = 0;
        }
      }
      this.mode = 'idle';
      this.touchDrag = null;
      this._render();
    }
    if (this._activeUserButton) {
      const inst = this._activeUserButton;
      if (inst.runtimeState) inst.runtimeState._userBtnPressed = false;
      this._setStm32UserButtonState(inst, 0);
      this._activeUserButton = null;
      this._render();
    }
    // Release any held board reset button if needed
    if (this.components) {
      for (const c of this.components) {
        if (c.runtimeState && c.runtimeState._resetPressed && !c.runtimeState._resetReleaseTimer) {
          c.runtimeState._resetPressed = false;
          this._render();
        }
      }
    }
    if (this.mode === 'marquee' && this._marquee) {
      const x1 = Math.min(this._marquee.x1, this._marquee.x2);
      const y1 = Math.min(this._marquee.y1, this._marquee.y2);
      const x2 = Math.max(this._marquee.x1, this._marquee.x2);
      const y2 = Math.max(this._marquee.y1, this._marquee.y2);
      const defs = (typeof window !== 'undefined' && window.ArduinoComponents?.COMPONENT_DEFS) || {};
      this._selectAll(false);
      let lastSel = null;
      for (const c of this.components) {
        const d = defs[c.type];
        const cw = d ? d.width : (c.width || 40);
        const ch = d ? d.height : (c.height || 40);
        if (c.x + cw >= x1 && c.x <= x2 && c.y + ch >= y1 && c.y <= y2) {
          c.selected = true;
          lastSel = c;
        }
      }
      this.selected = lastSel;
      this.mode = 'idle';
      this._marquee = null;
      this.canvas.style.cursor = '';
      this._notifySelectionChange();
      this._render();
      return;
    }
    if (this.mode === 'wiredrag' && this.draggingWire) {
      const wire = this.wires.find(w => w.id === this.draggingWire.wireId);
      if (wire) {
        this._simplifyWaypoints(wire);
      }
      if (this.draggingWire.moved) {
        this._pushHistory();
        this._onChanged();
      }
      this.mode = 'idle';
      this.draggingWire = null;
      this.canvas.style.cursor = '';
    }
    this._notifySelectionChange();
  }

  _onWheel(e) {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const world = this._toWorld(mx, my);

    // 1. Check if hovering over an interactive slider
    const sliderHit = this._hitTestSlider(world.x, world.y);
    if (sliderHit) {
      this._onWheelSlider(sliderHit, e.deltaY);
      return;
    }

    // 2. Check if hovering over a component body that has an interactive value (e.g. potentiometer dial)
    const comp = this._hitTestComp(world.x, world.y);
    if (comp) {
      const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
      const def = defs && defs[comp.type];
      if (def && Array.isArray(def.interactive) && def.interactive.length > 0) {
        const ctrl = def.interactive.find(c => (!c.type || c.type === 'range') && c.field === 'value')
          || def.interactive.find(c => (!c.type || c.type === 'range'));
        if (ctrl) {
          this._onWheelSlider({ inst: comp, ctrl, rect: null }, e.deltaY);
          return;
        }
      }
    }

    // Default: zoom around mouse position
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    this.panX -= (mx - this.panX) * (factor - 1);
    this.panY -= (my - this.panY) * (factor - 1);
    this.zoom = Math.max(0.1, Math.min(4, this.zoom * factor));

    this._updateZoomDisplay();
  }

  _onDblClick(e) {
    const world = this._toWorld(e.offsetX, e.offsetY);
    const annotation = this._hitTestAnnotation(world.x, world.y);
    if (annotation) {
      const text = window.prompt('Edit annotation text:', annotation.text);
      if (text !== null && text.trim() && text !== annotation.text) {
        this._pushHistory();
        annotation.text = text;
        this._pushHistory();
        this._onChanged();
      }
      return;
    }
    const compLabelHit = this._hitTestComponentLabel(world.x, world.y);
    if (compLabelHit) {
      const inst = compLabelHit.inst;
      const def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS
        ? window.ArduinoComponents.COMPONENT_DEFS[inst.type]
        : null;
      const curText = inst.props?.label || (def ? def.name : inst.type);
      const newText = window.prompt('Edit component label:', curText);
      if (newText !== null) {
        const trimmed = newText.trim();
        inst.props = inst.props || {};
        if (trimmed !== (inst.props.label || '')) {
          this._pushHistory();
          inst.props.label = trimmed;
          this._pushHistory();
          this._onChanged();
          this._render();
        }
      }
      return;
    }
    const comp = this._hitTestComp(world.x, world.y);
    if (comp && window.App) {
      if (comp.type === 'dso_4ch') {
        window.App.openDSOFullscreen(comp);
        return;
      }
      if (comp.type === 'hc05') {
        if (window.BluetoothPhoneModal) {
          window.BluetoothPhoneModal.open(comp);
        } else if (window.App.openBluetoothPhoneModal) {
          window.App.openBluetoothPhoneModal(comp);
        }
        return;
      }
      if (comp.type === 'gsm_module_2g' || comp.type === 'gsm_module_4g' || comp.type === 'gsm_module_5g') {
        if (window.GSMPhoneModal) {
          window.GSMPhoneModal.open(comp);
        } else if (window.App?.openGSMPhoneModal) {
          window.App.openGSMPhoneModal(comp);
        }
        return;
      }
      if (comp.type === 'network_hub' || comp.type === 'network_switch' || comp.type === 'network_router' || comp.type === 'network_server' || comp.type === 'network_pc') {
        if (window.NetworkDeviceModal) {
          window.NetworkDeviceModal.open(comp);
          return;
        }
      }
      window.App.openPropsModal(comp);
    }
  }

  _onContextMenu(e) {
    e.preventDefault();
    const world = this._toWorld(e.offsetX, e.offsetY);
    // Right-click on a forced input tag releases its force (no menu)
    const tagHit = this._hitTestTag(world.x, world.y);
    if (tagHit && this._releaseLogicTag(tagHit.inst)) return;
    const annotation = this._hitTestAnnotation(world.x, world.y);
    if (annotation) {
      this._selectAll(false);
      annotation.selected = true;
      this.selectedAnnotation = annotation;
      this.selected = null;
      this.selectedWire = null;
      this.selectedComponentLabel = null;
      if (this.onContextMenu) {
        this.onContextMenu({ type: 'annotation', id: annotation.id, annotation }, e.clientX, e.clientY);
      }
      return;
    }
    const compLabelHit = this._hitTestComponentLabel(world.x, world.y);
    if (compLabelHit) {
      this._selectAll(false);
      compLabelHit.inst.selected = true;
      this.selected = compLabelHit.inst;
      this.selectedWire = null;
      this.selectedAnnotation = null;
      this.selectedComponentLabel = compLabelHit.inst;
      if (this.onContextMenu) {
        this.onContextMenu(compLabelHit.inst, e.clientX, e.clientY);
      }
      return;
    }
    const comp = this._hitTestComp(world.x, world.y);
    const wire = this._hitTestWire(world.x, world.y);
    if (comp) {
      this._selectAll(false);
      comp.selected = true;
      this.selected = comp;
      this.selectedWire = null;
      this.selectedComponentLabel = null;
    } else if (wire) {
      this._selectAll(false);
      this.selectedWire = wire;
      this.selected = null;
      this.selectedComponentLabel = null;
    }
    if (this.onContextMenu) {
      this.onContextMenu(comp || (wire ? { type: 'wire', id: wire.id, wire } : null), e.clientX, e.clientY);
    }
  }

  // Release whatever a momentary push button the keyboard is holding. Key repeat
  // is irrelevant here — only the first keyup of Space/Enter after a press counts.
  _onKeyUp(e) {
    const t = e.target;
    if (t && typeof t.closest === 'function' && t.closest('#editor-container')) return;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (this._keyHeldButton) {
      this._setPushButton(this._keyHeldButton, false);
      this._keyHeldButton = null;
    }
  }

  _onKeyDown(e) {
    // Only handle when canvas is in focus (not in editor)
    const t = e.target;
    if (t && typeof t.closest === 'function' && t.closest('#editor-container')) return;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;

    // Ignore canvas shortcuts when modal or command palette is open
    const overlay = document.getElementById('modal-overlay');
    if (overlay && !overlay.classList.contains('hidden')) return;
    const cmdPalette = document.getElementById('command-palette-backdrop');
    if (cmdPalette && !cmdPalette.classList.contains('hidden')) return;

    const isArrow = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key);

    // Prevent repeated actions when key is held down (allow held arrow nudging)
    if (e.repeat && !e.ctrlKey && !e.metaKey && !isArrow) return;

    // Arrow keys nudge selected components (Shift: 10px snap step, without Shift: fine 2px)
    if (isArrow && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      let dx = 0, dy = 0;
      if (e.key === 'ArrowUp') dy = -1;
      else if (e.key === 'ArrowDown') dy = 1;
      else if (e.key === 'ArrowLeft') dx = -1;
      else if (e.key === 'ArrowRight') dx = 1;
      this.nudgeSelected(dx, dy, e.shiftKey);
      return;
    }

    // Tab / Shift+Tab cycling between components and pins
    if (e.key === 'Tab') {
      e.preventDefault();
      this.cycleSelection(e.shiftKey);
      return;
    }

    // [ and ] direct component-only cycling (bracket navigation)
    if ((e.key === '[' || e.key === ']') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.cycleComponentOnly(e.key === '[');
      return;
    }

    // W hotkey for wiring
    if ((e.key === 'w' || e.key === 'W') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.startWiringFromSelectedPin();
      return;
    }

    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.deleteSelected(); }
    if (e.key === 'r' || e.key === 'R') { this.rotateSelected(); }
    if ((e.key === ' ' || e.key === 'Enter') && this.selected && this.selected.type === 'push_button') {
      e.preventDefault();
      if (this._isMomentaryButton(this.selected)) {
        this._setPushButton(this.selected, true);
        this._keyHeldButton = this.selected;
      } else {
        this._setPushButton(this.selected, !this.selected.runtimeState?.pressed);
      }
    }
    if ((e.key === ' ' || e.key === 'Enter') && this.selected && this.selected.type === 'slide_switch') {
      e.preventDefault();
      this._toggleSlideSwitch(this.selected);
    }
    if (e.key === 'Escape') {
      if (this.mode === 'placing' || this.mode === 'placingText') this.cancelPlacing();
      if (this.mode === 'wiring') this._endWiring();
      this._selectAll(false);
      this.selected = null;
      this.selectedPin = null;
      this.selectedWire = null;
      this.selectedAnnotation = null;
      this._render();
    }
    if (e.key === 'f' || e.key === 'F') { this.fitView(); }
    if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) { this.toggleMinimap(); }
    if (e.altKey && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); this.toggleCurrentAnimation(); }
    if (e.altKey && (e.key === 'h' || e.key === 'H')) { e.preventDefault(); this.toggleHeatmap(); }
    if (e.altKey && (e.key === 'e' || e.key === 'E')) { e.preventDefault(); window.App?.openERCCheck?.(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'c') { this.copySelected(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'v') { this.paste(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'd') { e.preventDefault(); this.duplicateSelected(); }
    if (e.ctrlKey && e.key === 'z') { e.preventDefault(); this.undo(); }
    if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); this.redo(); }
    if (e.ctrlKey && e.key === 'a') { e.preventDefault(); this.selectAll(); }
  }

  /* -------------- KEYBOARD NAVIGATION -------------- */
  _getNavigationTargets() {
    const { COMPONENT_DEFS } = window.ArduinoComponents || {};
    const targets = [];
    for (const inst of this.components) {
      targets.push({ type: 'component', inst, pin: null });
      const def = COMPONENT_DEFS ? COMPONENT_DEFS[inst.type] : null;
      if (def && Array.isArray(def.pins)) {
        for (const pin of def.pins) {
          targets.push({ type: 'pin', inst, pin });
        }
      }
    }
    return targets;
  }

  cycleSelection(reverse = false) {
    let targets = this._getNavigationTargets();
    if (this.mode === 'wiring') {
      targets = targets.filter(t => t.type === 'pin');
    }
    if (targets.length === 0) return;

    let currentIndex = -1;
    if (this.selectedPin) {
      currentIndex = targets.findIndex(t => t.type === 'pin' && t.inst.id === this.selectedPin.inst.id && t.pin.id === this.selectedPin.pin.id);
    } else if (this.selected) {
      currentIndex = targets.findIndex(t => t.type === 'component' && t.inst.id === this.selected.id);
    }

    let nextIndex;
    if (currentIndex === -1) {
      nextIndex = reverse ? targets.length - 1 : 0;
    } else {
      nextIndex = reverse ? (currentIndex - 1 + targets.length) % targets.length : (currentIndex + 1) % targets.length;
    }

    const target = targets[nextIndex];
    this._selectAll(false);
    this.selected = target.inst;
    target.inst.selected = true;
    this.selectedWire = null;
    this.selectedAnnotation = null;

    if (target.type === 'pin') {
      this.selectedPin = { inst: target.inst, pin: target.pin };
      if (this.mode === 'wiring') {
        const wp = this._pinWorldPos(target.inst, target.pin);
        this.wireMouse = { x: wp.x, y: wp.y };
      }
      this._ensureVisible(target.inst, target.pin);
    } else {
      this.selectedPin = null;
      this._ensureVisible(target.inst);
    }

    this._notifySelectionChange();
    this._render();
  }

  cycleComponentOnly(reverse = false) {
    if (!this.components || this.components.length === 0) return;
    let currentIndex = -1;
    if (this.selected) {
      currentIndex = this.components.findIndex(c => c.id === this.selected.id);
    } else if (this.selectedPin) {
      currentIndex = this.components.findIndex(c => c.id === this.selectedPin.inst.id);
    }

    let nextIndex;
    if (currentIndex === -1) {
      nextIndex = reverse ? this.components.length - 1 : 0;
    } else {
      nextIndex = reverse ? (currentIndex - 1 + this.components.length) % this.components.length : (currentIndex + 1) % this.components.length;
    }

    const nextComp = this.components[nextIndex];
    this._selectAll(false);
    nextComp.selected = true;
    this.selected = nextComp;
    this.selectedPin = null;
    this.selectedWire = null;
    this.selectedAnnotation = null;

    this._ensureVisible(nextComp);
    this._notifySelectionChange();
    this._render();
  }

  nudgeSelected(dx, dy, isSnap = false) {
    const selComps = this.components.filter(c => c.selected);
    if (selComps.length === 0 && this.selected) selComps.push(this.selected);
    if (selComps.length === 0) return;

    if (!this._nudgeHistoryPushed) {
      this._pushHistory();
      this._nudgeHistoryPushed = true;
    }
    if (this._nudgeTimer) clearTimeout(this._nudgeTimer);
    this._nudgeTimer = setTimeout(() => {
      this._nudgeHistoryPushed = false;
      this._onChanged();
    }, 250);

    const step = isSnap ? 10 : 2;
    for (const comp of selComps) {
      if (isSnap) {
        if (dx !== 0) comp.x = Math.round((comp.x + dx * step) / step) * step;
        if (dy !== 0) comp.y = Math.round((comp.y + dy * step) / step) * step;
      } else {
        comp.x += dx * step;
        comp.y += dy * step;
      }
    }

    this._positionQuickControls(this.selected);
    this._render();
  }

  startWiringFromSelectedPin() {
    if (this.mode === 'wiring') {
      if (this.selectedPin && this.wiringFrom && this.selectedPin.inst.id !== this.wiringFrom.inst.id) {
        this.addWire(this.wiringFrom.inst.id, this.wiringFrom.pin.id, this.selectedPin.inst.id, this.selectedPin.pin.id);
        this._endWiring();
        this._render();
        return;
      }
      this._endWiring();
      this._render();
      return;
    }

    if (!this.selectedPin && this.selected) {
      const { COMPONENT_DEFS } = window.ArduinoComponents || {};
      const def = COMPONENT_DEFS ? COMPONENT_DEFS[this.selected.type] : null;
      if (def && Array.isArray(def.pins) && def.pins.length > 0) {
        this.selectedPin = { inst: this.selected, pin: def.pins[0] };
      }
    }

    if (!this.selectedPin) return;

    const wp = this._pinWorldPos(this.selectedPin.inst, this.selectedPin.pin);
    this._startWiring(this.selectedPin.inst, this.selectedPin.pin, wp.x, wp.y);
    this._render();
  }

  _ensureVisible(inst, pin = null) {
    if (!this.canvas) return false;
    const target = pin ? this._pinWorldPos(inst, pin) : { x: inst.x, y: inst.y };
    if (!target) return false;
    const cw = this.canvas.width || 800;
    const ch = this.canvas.height || 600;
    const sx = target.x * this.zoom + this.panX;
    const sy = target.y * this.zoom + this.panY;
    const margin = 80;

    let panChanged = false;
    if (sx < margin) {
      this.panX += (margin - sx);
      panChanged = true;
    } else if (sx > cw - margin) {
      this.panX -= (sx - (cw - margin));
      panChanged = true;
    }
    if (sy < margin) {
      this.panY += (margin - sy);
      panChanged = true;
    } else if (sy > ch - margin) {
      this.panY -= (sy - (ch - margin));
      panChanged = true;
    }
    return panChanged;
  }

  /* -------------- WIRING -------------- */
  _startWiring(inst, pin, wx, wy) {
    this.mode = 'wiring';
    this.wiringFrom = { inst, pin, wx, wy };
    this.wireMouse = { x: wx, y: wy };
    const hint = document.getElementById('wiring-hint');
    if (hint) hint.classList.remove('hidden');
    this.canvas.style.cursor = 'crosshair';
    this._notifySelectionChange();
  }

  _endWiring() {
    this.mode = 'idle';
    this.wiringFrom = null;
    this.wireMouse = null;
    this.canvas.style.cursor = '';
    const hint = document.getElementById('wiring-hint');
    if (hint) hint.classList.add('hidden');
    this._notifySelectionChange();
  }

  _notifySelectionChange() {
    this._updateQuickControls();
    if (typeof this.onSelectionChange === 'function') {
      try {
        this.onSelectionChange({
          selected: this.selected,
          selectedWire: this.selectedWire,
          selectedAnnotation: this.selectedAnnotation,
          mode: this.mode,
          placingType: this.placingType,
          wiringFrom: this.wiringFrom
        });
      } catch (_) {}
    }
  }

  /* -------------- HIT TESTING -------------- */
  _hitTestPin(wx, wy) {
    const { COMPONENT_DEFS } = window.ArduinoComponents;
    const isTouch = this._touchActive || (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);
    const baseRadius = isTouch ? Math.max(16, 22 / this.zoom) : Math.max(8, 10 / this.zoom);
    const bbRadius = isTouch ? Math.max(9, 12 / this.zoom) : Math.max(4.5, 5.5 / this.zoom);

    for (const inst of [...this.components].reverse()) {
      const def = COMPONENT_DEFS[inst.type];
      if (!def) continue;
      const radius = this._isBreadboardType(inst.type) ? bbRadius : baseRadius;
      let nearest = null;
      let nearestDistance = radius;
      for (const pin of def.pins) {
        const wp = this._pinWorldPos(inst, pin);
        const px = wp.x;
        const py = wp.y;
        const dist = Math.sqrt((wx - px) ** 2 + (wy - py) ** 2);
        if (dist <= radius && (!nearest || dist < nearestDistance)) {
          nearest = { inst, pin, worldX: px, worldY: py };
          nearestDistance = dist;
        }
      }
      if (nearest) return nearest;
    }
    return null;
  }

  /* -------------- PIN TOOLTIP -------------- */
  _pinTypeLabel(type) {
    const map = {
      digital: 'Digital I/O',
      pwm: 'PWM (Digital)',
      analog: 'Analog In (A/D)',
      power: 'Power',
      gnd: 'Ground',
      signal: 'Signal',
    };
    return map[type] || type;
  }

  _showPinTooltip(hit, e) {
    if (this.mode !== 'idle') return;
    if (!this.tooltipEl) this.tooltipEl = document.getElementById('pin-tooltip');
    const el = this.tooltipEl;
    if (!el) return;

    const { inst, pin } = hit;
    const key = `${inst.id}|${pin.id}`;
    const def = window.ArduinoComponents.COMPONENT_DEFS[inst.type];
    const typeLabel = this._pinTypeLabel(pin.type);
    const pinNum = this._pinToNumber(pin.id);
    const sim = window.ArduinoSim;
    const running = !!(sim && sim.isRunning);

    // Rebuild content only when hovering a different pin
    if (key !== this._tipKey) {
      this._tipKey = key;
      el.innerHTML = '';
      const frag = document.createDocumentFragment();

      const compName = (inst.props && inst.props.label)
        ? inst.props.label
        : ((def && def.name) || inst.type);
      const title = document.createElement('div');
      title.className = 'pin-tip-title';
      title.textContent = `${compName} · ${pin.label}`;
      frag.appendChild(title);

      const addRow = (k, v, cls) => {
        const row = document.createElement('div');
        row.className = 'pin-tip-row';
        const kEl = document.createElement('span');
        kEl.textContent = k;
        const vEl = document.createElement('b');
        vEl.textContent = v;
        if (cls) vEl.className = cls;
        row.appendChild(kEl);
        row.appendChild(vEl);
        frag.appendChild(row);
      };

      addRow('Type', typeLabel);
      // Pin function description from the guide reference
      const pinDoc = window.GuidePinDescs && window.GuidePinDescs[inst.type];
      if (pinDoc) {
        if (pinDoc[pin.id] && pinDoc[pin.id].desc) {
          addRow('Function', pinDoc[pin.id].desc);
        } else {
          // Board-style grouped pins (e.g. D0—D13, VP / VN): find a matching group
          const match = Object.entries(pinDoc).find(([k, v]) =>
            v.label && this._pinMatchesGroup(pin.id, v.label));
          if (match && match[1].desc) addRow('Function', match[1].desc);
        }
      }
      if (inst.type === 'esp32_devkit_v1') {
        const espAliases = { VP: 36, VN: 39, TX0: 1, RX0: 3 };
        if (pinNum !== null && (pin.id in espAliases || /^D\d+$/.test(pin.id))) {
          addRow('GPIO', pinNum);
        }
      } else if ((inst.type === 'arduino_uno' || inst.type === 'arduino_nano') && pinNum !== null && /^[AD]\d+$/.test(pin.id)) {
        addRow('Arduino Pin', pinNum);
      } else if (inst.type === 'npn_transistor' || inst.type === 'pnp_transistor') {
        const rs = inst.runtimeState || {};
        const reg = (rs.region || (rs.conducting ? 'active' : 'cutoff')).toUpperCase();
        const regCls = reg === 'SATURATION' ? 'pin-tip-high' : (reg === 'ACTIVE' ? 'pin-tip-high' : 'pin-tip-low');
        addRow('Operating Region', reg, regCls);
        const engine = this.engine;
        if (engine) {
          const v = engine.getVoltageAtPin(inst.id, pin.id);
          if (v != null) addRow('Pin Voltage', v.toFixed(3) + ' V');
        }
        if (pin.id === 'base') {
          const ib = rs.ib || 0;
          addRow('Base Current Ib', ib >= 1e-3 ? (ib * 1e3).toFixed(2) + ' mA' : (ib * 1e6).toFixed(1) + ' µA');
        } else if (pin.id === 'collector') {
          const ic = rs.ic || 0;
          addRow('Collector Current Ic', ic >= 1 ? ic.toFixed(2) + ' A' : (ic * 1e3).toFixed(2) + ' mA');
        } else if (pin.id === 'emitter') {
          const ie = rs.ie || 0;
          addRow('Emitter Current Ie', ie >= 1 ? ie.toFixed(2) + ' A' : (ie * 1e3).toFixed(2) + ' mA');
        }
      } else if (inst.type === 'n_mosfet' || inst.type === 'p_mosfet' || inst.type === 'n_channel_mosfet' || inst.type === 'p_channel_mosfet'
        || inst.type === 'n_jfet' || inst.type === 'p_jfet' || inst.type === 'n_channel_jfet' || inst.type === 'p_channel_jfet') {
        const rs = inst.runtimeState || {};
        const reg = (rs.region || (rs.conducting ? 'linear' : 'cutoff')).toUpperCase();
        const regCls = (reg === 'LINEAR' || reg === 'OHMIC' || reg === 'SATURATION') ? 'pin-tip-high' : 'pin-tip-low';
        addRow('Operating Region', reg, regCls);
        const engine = this.engine;
        if (engine) {
          const v = engine.getVoltageAtPin(inst.id, pin.id);
          if (v != null) addRow('Pin Voltage', v.toFixed(3) + ' V');
        }
        if (rs.vgs != null) addRow('Vgs', rs.vgs.toFixed(3) + ' V');
        if (rs.vds != null) addRow('Vds', rs.vds.toFixed(3) + ' V');
        if (pin.id === 'gate') {
          const ig = rs.ig || 0;
          addRow('Gate Current Ig', Math.abs(ig) >= 1e-3 ? (ig * 1e3).toFixed(2) + ' mA' : (ig * 1e6).toFixed(1) + ' µA');
        } else if (pin.id === 'drain') {
          const id = rs.id || 0;
          addRow('Drain Current Id', id >= 1 ? id.toFixed(2) + ' A' : (id * 1e3).toFixed(2) + ' mA');
        } else if (pin.id === 'source') {
          const isCurr = rs.is_current ?? rs.id ?? 0;
          addRow('Source Current Is', isCurr >= 1 ? isCurr.toFixed(2) + ' A' : (isCurr * 1e3).toFixed(2) + ' mA');
        }
      } else if (inst.type === 'potentiometer') {
        const rs = inst.runtimeState || {};
        const maxVal = Math.max(1, Number(inst.props?.maxValue) || 1023);
        const rawVal = Number(rs.value ?? inst.props?.value ?? 512);
        const pct = Math.round((rawVal / maxVal) * 100);
        const rTotal = rs.r_total || 10000;
        const r1W = rs.r_1w || (rTotal * (1 - rawVal / maxVal));
        const rW2 = rs.r_w2 || (rTotal * (rawVal / maxVal));

        const fmtR = (r) => r >= 1e6 ? (r / 1e6).toFixed(1) + ' MΩ' : (r >= 1e3 ? (r / 1e3).toFixed(1) + ' kΩ' : Math.round(r) + ' Ω');

        addRow('Track Resistance', fmtR(rTotal));
        addRow('Wiper Position', `${pct}% (${rawVal}/${maxVal})`);
        if (pin.id === 'vcc' || pin.id === 'p1' || pin.id === 'cw' || pin.id === 't1') {
          addRow('Terminal', 'Pin 1 (Track Start)');
          addRow('R(Pin 1 - Wiper)', fmtR(r1W));
        } else if (pin.id === 'wiper' || pin.id === 'p2' || pin.id === 'out' || pin.id === 'w') {
          addRow('Terminal', 'Wiper');
          addRow('R(Wiper - Pin 2)', fmtR(rW2));
          addRow('R(Pin 1 - Wiper)', fmtR(r1W));
        } else if (pin.id === 'gnd' || pin.id === 'p3' || pin.id === 'ccw' || pin.id === 't2') {
          addRow('Terminal', 'Pin 2 (Track End)');
          addRow('R(Wiper - Pin 2)', fmtR(rW2));
        }
        if (this.engine) {
          const v = this.engine.getVoltageAtPin(inst.id, pin.id);
          if (v != null) addRow('Pin Voltage', v.toFixed(3) + ' V');
        }
      } else if (inst.type === 'inductor') {
        const rs = inst.runtimeState || {};
        const val = Number(inst.props?.value ?? 10);
        const unit = inst.props?.unit || 'mH';
        const dcr = Math.max(0.01, Number(inst.props?.dcr ?? 1.0) || 1.0);
        addRow('Inductance', `${val} ${unit}`);
        addRow('DC Resistance', `${dcr} Ω`);
        const cur = rs.current || 0;
        addRow('Current', Math.abs(cur) >= 1 ? `${cur.toFixed(3)} A` : `${(cur * 1e3).toFixed(2)} mA`);
      } else if (inst.type === 'transformer') {
        const rs = inst.runtimeState || {};
        const np = Math.max(1, Number(inst.props?.primary_turns ?? 200));
        const ns = Math.max(1, Number(inst.props?.secondary_turns ?? 100));
        const isPri = pin.id === 'p1' || pin.id === 'p2';
        addRow('Winding', isPri ? `Primary (${np}T)` : `Secondary (${ns}T)`);
        addRow('Turns Ratio', `${np}:${ns} (${(ns / np).toFixed(2)}×)`);
        if (rs.dcBlocked) {
          addRow('Coupling', 'DC Blocked (0 V induced)', 'pin-tip-low');
        } else if (rs.isAc) {
          addRow('Secondary EMF', `${(rs.emf ?? 0).toFixed(3)} V`, 'pin-tip-high');
        }
      }
      if (running) {
        const val = sim.pinStates ? (sim.pinStates[`pin_${pinNum}`] || 0) : 0;
        if (pin.type === 'gnd') addRow('State', '0V', 'pin-tip-low');
        else if (pin.type === 'power') addRow('State', pin.label, 'pin-tip-high');
        else if (pin.type === 'pwm' && val > 0) addRow('State', `PWM ${val}`, 'pin-tip-high');
        else addRow('State', val > 0 ? 'HIGH' : 'LOW', val > 0 ? 'pin-tip-high' : 'pin-tip-low');
      } else {
        addRow('State', 'Idle');
      }

      // Active sketch reference count (Phase 2 Cross-Probing)
      const editorCode = (window.App?.editor?.getValue && typeof window.App.editor.getValue === 'function')
        ? window.App.editor.getValue()
        : (window.ArduinoSim?.sketch || '');
      if (editorCode) {
        const pinIdStr = pin.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const numStr = (pinNum !== null && Number.isFinite(pinNum)) ? String(pinNum) : '';
        const aliases = [pinIdStr];
        if (numStr && numStr !== pinIdStr) aliases.push(numStr);
        const ledBuiltinPin = inst.type === 'esp32_s3' ? 48 : inst.type === 'esp32_c3' ? 8 : inst.type === 'esp32_cam' ? 4 : inst.type === 'esp32_devkit_v1' ? 2 : inst.type === 'pico2w' ? 25 : 13;
        if (pin.id === 'D13' || pinNum === ledBuiltinPin) aliases.push('LED_BUILTIN');
        const pattern = new RegExp(`\\b(${aliases.join('|')})\\b`, 'g');
        const matches = editorCode.match(pattern);
        const count = matches ? matches.length : 0;
        if (count > 0) {
          addRow('Sketch References', `${count} occurrence${count === 1 ? '' : 's'}`);
        }
      }

      if (this.engine) {
        const probeV = this.engine.getVoltageAtPin(inst.id, pin.id);
        if (probeV != null && inst.type !== 'potentiometer' && !inst.type.includes('transistor') && !inst.type.includes('fet')) {
          addRow('Live Voltage', probeV.toFixed(3) + ' V', probeV >= 2.5 ? 'pin-tip-high' : (probeV > 0.5 ? 'pin-tip-med' : 'pin-tip-low'));
        }
      }

      el.appendChild(frag);
    }

    // Follow cursor and clamp to viewport
    const pad = 14;
    el.classList.remove('hidden');
    el.style.left = `${e.clientX + pad}px`;
    el.style.top = `${e.clientY + pad}px`;
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 8) el.style.left = `${Math.max(8, e.clientX - r.width - pad)}px`;
    if (r.bottom > window.innerHeight - 8) el.style.top = `${Math.max(8, e.clientY - r.height - pad)}px`;
  }

  _hidePinTooltip() {
    this._tipKey = null;
    if (this.tooltipEl) this.tooltipEl.classList.add('hidden');
  }

  _showWireTooltip(wire, e) {
    if (this.mode !== 'idle' || !wire) return;
    if (!this.wireTooltipEl) this.wireTooltipEl = document.getElementById('wire-tooltip');
    const el = this.wireTooltipEl;
    if (!el) return;

    const fromComp = this.components.find(c => c.id === wire.from?.instId);
    const toComp = this.components.find(c => c.id === wire.to?.instId);
    const fromDef = fromComp && window.ArduinoComponents?.COMPONENT_DEFS?.[fromComp.type];
    const toDef = toComp && window.ArduinoComponents?.COMPONENT_DEFS?.[toComp.type];
    const fromName = fromComp?.props?.label || fromDef?.name || wire.from?.instId || 'Net';
    const toName = toComp?.props?.label || toDef?.name || wire.to?.instId || 'Net';

    // Voltage telemetry
    let v = null;
    if (this.engine) {
      const vf = this.engine.getVoltageAtPin(wire.from?.instId, wire.from?.pinId);
      const vt = this.engine.getVoltageAtPin(wire.to?.instId, wire.to?.pinId);
      v = (vf != null) ? vf : vt;
    }

    const sim = window.ArduinoSim;
    let logicState = null;
    if (sim && sim.isRunning) {
      const pinNumFrom = this._pinToNumber(wire.from?.pinId);
      const pinNumTo = this._pinToNumber(wire.to?.pinId);
      const num = (pinNumFrom != null) ? pinNumFrom : pinNumTo;
      if (num != null && sim.pinStates) {
        const raw = sim.pinStates[`pin_${num}`];
        if (raw !== undefined) {
          if (raw === 0) logicState = 'LOW (0V)';
          else if (raw === 1 || raw === 255) logicState = 'HIGH (5V)';
          else logicState = `PWM (${raw}/255)`;
          if (v == null) {
            v = raw === 0 ? 0 : (raw === 1 ? 5 : (raw / 255 * 5));
          }
        }
      }
    }

    if (v == null) {
      const fromType = this._getPinType(wire.from?.instId, wire.from?.pinId);
      const toType = this._getPinType(wire.to?.instId, wire.to?.pinId);
      if (fromType === 'gnd' || toType === 'gnd') v = 0;
      else if (fromType === 'power' || toType === 'power') {
        if (wire.from?.pinId === '3V3' || wire.to?.pinId === '3V3') v = 3.3;
        else v = 5.0;
      }
    }

    const conducting = this._isWireConducting(wire);

    // Determine badge style
    let badgeCls = 'v-signal';
    let badgeText = 'SIGNAL';
    if (v != null) {
      if (v >= 3.0) {
        badgeCls = 'v-high';
        badgeText = `${v.toFixed(1)}V`;
      } else if (v > 0.5) {
        badgeCls = 'v-med';
        badgeText = `${v.toFixed(1)}V`;
      } else {
        badgeCls = 'v-low';
        badgeText = `${v.toFixed(1)}V`;
      }
    }

    el.innerHTML = `
      <div class="wire-tip-header">
        <span class="wire-tip-title">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
          Wire Probe
        </span>
        <span class="wire-tip-badge ${badgeCls}">${badgeText}</span>
      </div>
      <div class="pin-tip-row">
        <span>From</span><b>${fromName} · ${wire.from?.pinId || ''}</b>
      </div>
      <div class="pin-tip-row">
        <span>To</span><b>${toName} · ${wire.to?.pinId || ''}</b>
      </div>
      <div class="pin-tip-row">
        <span>Voltage</span><b>${v != null ? (v >= 0 ? v.toFixed(3) + ' V' : '0.000 V') : 'Floating'}</b>
      </div>
      ${logicState ? `<div class="pin-tip-row"><span>Logic</span><b>${logicState}</b></div>` : ''}
      <div class="pin-tip-row">
        <span>Current Flow</span><b style="color:${conducting ? '#00e676' : '#8b949e'}">${conducting ? 'Conducting (Live)' : 'Static / Low'}</b>
      </div>
      ${wire.color ? `<div class="pin-tip-row"><span>Color</span><b style="color:${wire.color}">● ${wire.color}</b></div>` : ''}
    `;

    const pad = 14;
    el.classList.remove('hidden');
    el.style.left = `${e.clientX + pad}px`;
    el.style.top = `${e.clientY + pad}px`;
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 8) el.style.left = `${Math.max(8, e.clientX - r.width - pad)}px`;
    if (r.bottom > window.innerHeight - 8) el.style.top = `${Math.max(8, e.clientY - r.height - pad)}px`;
  }

  _hideWireTooltip() {
    if (this.wireTooltipEl) this.wireTooltipEl.classList.add('hidden');
  }

  _findInteractiveControl(inst) {
    if (!inst) return null;
    const def = window.ArduinoComponents?.COMPONENT_DEFS?.[inst.type];
    if (!def || !Array.isArray(def.interactive) || def.interactive.length === 0) return null;
    const slider = def.interactive.find(c => c.field && (c.min !== undefined && c.max !== undefined) && c.type !== 'toggle');
    if (slider) return slider;
    return def.interactive[0] || null;
  }

  _updateQuickControls() {
    if (!this.selected || this.selectedPin || this.selectedWire || this.selectedAnnotation) {
      this._hideQuickControls();
      return;
    }
    if (this._qcDismissedFor === this.selected.id) {
      return;
    }
    const ctrl = this._findInteractiveControl(this.selected);
    if (ctrl) {
      this._showQuickControls(this.selected, ctrl);
    } else {
      this._hideQuickControls();
    }
  }

  _showQuickControls(inst, ctrl) {
    if (!this.quickControlsEl) {
      this.quickControlsEl = document.getElementById('canvas-quick-controls');
    }
    const el = this.quickControlsEl;
    if (!el || !inst || !ctrl) return;

    this._qcTargetInst = inst;
    this._qcTargetCtrl = ctrl;

    const def = window.ArduinoComponents?.COMPONENT_DEFS?.[inst.type];
    const compLabel = inst.props?.label || def?.name || inst.type;
    const curVal = (inst.props && inst.props[ctrl.field] !== undefined)
      ? inst.props[ctrl.field]
      : (inst.runtimeState && inst.runtimeState[ctrl.field] !== undefined ? inst.runtimeState[ctrl.field] : (ctrl.min ?? 0));

    el.innerHTML = '';

    const iconSpan = document.createElement('span');
    iconSpan.className = 'qc-icon';
    iconSpan.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
    el.appendChild(iconSpan);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'qc-name';
    nameSpan.textContent = ctrl.label || compLabel;
    nameSpan.title = compLabel;
    el.appendChild(nameSpan);

    const valSpan = document.createElement('span');
    valSpan.className = 'qc-val';
    const unit = ctrl.unit ? ` ${ctrl.unit}` : '';
    valSpan.textContent = `${curVal}${unit}`;

    if (ctrl.min !== undefined && ctrl.max !== undefined && ctrl.type !== 'toggle') {
      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'qc-slider';
      slider.min = ctrl.min;
      slider.max = ctrl.max;
      slider.step = ctrl.step || 1;
      slider.value = curVal;

      slider.addEventListener('mousedown', (e) => e.stopPropagation());
      slider.addEventListener('pointerdown', (e) => e.stopPropagation());
      slider.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        if (!inst.props) inst.props = {};
        inst.props[ctrl.field] = val;
        if (!inst.runtimeState) inst.runtimeState = {};
        inst.runtimeState[ctrl.field] = val;
        valSpan.textContent = `${val}${unit}`;
        if (typeof this._onInteractiveInputChanged === 'function') {
          this._onInteractiveInputChanged(inst, ctrl.field, val);
        }
        this._onChanged();
        const propInput = document.querySelector(`.prop-input[name="${ctrl.field}"]`);
        if (propInput) {
          propInput.value = val;
        }
      });
      el.appendChild(slider);
    } else if (ctrl.type === 'toggle' || ctrl.type === 'button') {
      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'btn-xs';
      toggleBtn.style.padding = '2px 8px';
      toggleBtn.style.fontSize = '10px';
      toggleBtn.textContent = curVal ? 'ON' : 'OFF';
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = curVal ? 0 : 1;
        if (!inst.props) inst.props = {};
        inst.props[ctrl.field] = next;
        if (!inst.runtimeState) inst.runtimeState = {};
        inst.runtimeState[ctrl.field] = next;
        toggleBtn.textContent = next ? 'ON' : 'OFF';
        valSpan.textContent = next ? 'ON' : 'OFF';
        if (typeof this._onInteractiveInputChanged === 'function') {
          this._onInteractiveInputChanged(inst, ctrl.field, next);
        }
        this._onChanged();
      });
      el.appendChild(toggleBtn);
    }

    el.appendChild(valSpan);

    if (inst.type === 'hc05') {
      const phoneBtn = document.createElement('button');
      phoneBtn.className = 'btn-xs';
      phoneBtn.style.padding = '2px 8px';
      phoneBtn.style.fontSize = '10px';
      phoneBtn.style.marginLeft = '4px';
      phoneBtn.innerHTML = '📱 Phone';
      phoneBtn.title = 'Open Virtual Smartphone Controller';
      phoneBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.BluetoothPhoneModal?.open(inst);
      });
      el.appendChild(phoneBtn);
    }

    if (inst.type === 'gsm_module_2g' || inst.type === 'gsm_module_4g' || inst.type === 'gsm_module_5g') {
      const gsmBtn = document.createElement('button');
      gsmBtn.className = 'btn-xs';
      gsmBtn.style.padding = '2px 8px';
      gsmBtn.style.fontSize = '10px';
      gsmBtn.style.marginLeft = '4px';
      gsmBtn.innerHTML = '📱 Cellular';
      gsmBtn.title = 'Open Virtual Cellular Phone & AT Console';
      gsmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.GSMPhoneModal?.open(inst);
      });
      el.appendChild(gsmBtn);
    }

    const closeBtn = document.createElement('span');
    closeBtn.className = 'qc-close';
    closeBtn.innerHTML = '✕';
    closeBtn.title = 'Dismiss quick controls';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._hideQuickControls();
      this._qcDismissedFor = inst.id;
    });
    el.appendChild(closeBtn);

    el.classList.remove('hidden');
    this._positionQuickControls(inst);
  }

  _positionQuickControls(inst = this._qcTargetInst) {
    if (!this.quickControlsEl || this.quickControlsEl.classList.contains('hidden') || !inst) return;
    const def = window.ArduinoComponents?.COMPONENT_DEFS?.[inst.type];
    const w = def?.width || 40;
    const worldX = inst.x + w / 2;
    const worldY = inst.y;

    const screenX = worldX * this.zoom + this.panX;
    const screenY = worldY * this.zoom + this.panY;

    this.quickControlsEl.style.left = `${screenX}px`;
    this.quickControlsEl.style.top = `${screenY}px`;
  }

  _hideQuickControls() {
    this._qcTargetInst = null;
    this._qcTargetCtrl = null;
    if (this.quickControlsEl) {
      this.quickControlsEl.classList.add('hidden');
    }
  }

  _hitTestComp(wx, wy) {
    const { COMPONENT_DEFS } = window.ArduinoComponents;
    for (const inst of [...this.components].reverse()) {
      const def = COMPONENT_DEFS[inst.type];
      if (!def) continue;
      if (wx >= inst.x && wx <= inst.x + def.width &&
        wy >= inst.y && wy <= inst.y + def.height) {
        return inst;
      }
    }
    return null;
  }

  _hitTestWire(wx, wy) {
    const detail = this._hitTestWireDetails(wx, wy);
    return detail ? detail.wire : null;
  }

  _hitTestWireDetails(wx, wy) {
    const isTouch = this._touchActive || (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);
    const threshold = isTouch ? Math.max(12, 16 / this.zoom) : Math.max(6, 8 / this.zoom);
    let best = null;

    for (const wire of [...this.wires].reverse()) {
      const pathData = this._wirePath(wire);
      if (!pathData) continue;

      if (pathData.type === 'bezier') {
        const { p1, c1, c2, p2 } = pathData;

        // Check control point handles on selected bezier wire
        if (this.selectedWire && this.selectedWire.id === wire.id) {
          const distC1 = Math.hypot(wx - c1.x, wy - c1.y);
          if (distC1 <= threshold + 4) {
            return { wire, pathData, segIdx: -1, handleIdx: -1, bezierCtrl: 0, dist: distC1 };
          }
          const distC2 = Math.hypot(wx - c2.x, wy - c2.y);
          if (distC2 <= threshold + 4) {
            return { wire, pathData, segIdx: -1, handleIdx: -1, bezierCtrl: 1, dist: distC2 };
          }
        }

        // Check distance to bezier curve
        const d = this._distToBezier(wx, wy, p1, c1, c2, p2);
        if (d <= threshold) {
          if (!best || d < best.dist) {
            best = { wire, pathData, segIdx: 0, handleIdx: -1, bezierCtrl: -1, dist: d };
          }
        }
      } else {
        const pts = pathData.pts;
        if (!pts || pts.length < 2) continue;

        // Check waypoint handles if wire has waypoints
        if (wire.waypoints && Array.isArray(wire.waypoints)) {
          for (let j = 0; j < wire.waypoints.length; j++) {
            const wp = wire.waypoints[j];
            const dist = Math.hypot(wx - wp.x, wy - wp.y);
            if (dist <= threshold + 4) {
              return { wire, pathData, segIdx: -1, handleIdx: j, bezierCtrl: -1, dist };
            }
          }
        }

        // Check segments
        for (let i = 0; i < pts.length - 1; i++) {
          const d = this._distToSegment(wx, wy, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
          if (d <= threshold) {
            if (!best || d < best.dist) {
              best = { wire, pathData, segIdx: i, handleIdx: -1, bezierCtrl: -1, dist: d };
            }
          }
        }
      }
    }
    return best;
  }

  _distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
    const nx = x1 + t * dx, ny = y1 + t * dy;
    return Math.sqrt((px - nx) ** 2 + (py - ny) ** 2);
  }

  /* -------------- UTILITIES -------------- */
  _toWorld(sx, sy) {
    return {
      x: (sx - this.panX) / this.zoom,
      y: (sy - this.panY) / this.zoom,
    };
  }

  _snap(v) { return Math.round(v / this.GRID) * this.GRID; }

  _snapToBreadboard(inst, candX, candY) {
    if (!inst) return { x: candX, y: candY };
    const type = typeof inst === 'string' ? inst : inst.type;
    if (type === 'breadboard' || type === 'breadboard_small') {
      return { x: candX, y: candY };
    }
    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
    const def = defs[type];
    if (!def || !def.pins || def.pins.length === 0) {
      return { x: candX, y: candY };
    }

    const breadboards = (this.components || []).filter(c => (c.type === 'breadboard' || c.type === 'breadboard_small') && c !== inst);
    if (breadboards.length === 0) {
      if (typeof inst === 'object' && inst) inst.socketedToBb = null;
      return { x: candX, y: candY };
    }

    const rot = typeof inst === 'object' ? (inst.rotation || 0) : 0;
    const tempInst = { type, x: candX, y: candY, rotation: rot };

    let bestDistSq = Infinity;
    let bestDeltaX = 0;
    let bestDeltaY = 0;
    let matchedBb = null;
    const SNAP_RADIUS = 18;
    const SNAP_RADIUS_SQ = SNAP_RADIUS * SNAP_RADIUS;

    for (const bb of breadboards) {
      const bbDef = defs[bb.type];
      if (!bbDef || !bbDef.pins) continue;

      const w = def.width || 40;
      const h = def.height || 40;
      const bbW = bbDef.width || 580;
      const bbH = bbDef.height || 220;
      if (candX + w < bb.x - SNAP_RADIUS || candX > bb.x + bbW + SNAP_RADIUS ||
          candY + h < bb.y - SNAP_RADIUS || candY > bb.y + bbH + SNAP_RADIUS) {
        continue;
      }

      for (const pin of def.pins) {
        const pinPos = this._pinWorldPos(tempInst, pin);
        for (const bbPin of bbDef.pins) {
          const bbPos = this._pinWorldPos(bb, bbPin);
          const dx = bbPos.x - pinPos.x;
          const dy = bbPos.y - pinPos.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < bestDistSq && distSq <= SNAP_RADIUS_SQ) {
            bestDistSq = distSq;
            bestDeltaX = dx;
            bestDeltaY = dy;
            matchedBb = bb;
          }
        }
      }
    }

    if (bestDistSq <= SNAP_RADIUS_SQ && matchedBb) {
      if (typeof inst === 'object' && inst) inst.socketedToBb = matchedBb.id;
      return {
        x: Math.round((candX + bestDeltaX) * 2) / 2,
        y: Math.round((candY + bestDeltaY) * 2) / 2
      };
    }

    if (typeof inst === 'object' && inst) inst.socketedToBb = null;
    return { x: candX, y: candY };
  }

  _getDirectContacts() {
    const contacts = new Map();
    const addContact = (k1, i2, p2) => {
      let arr = contacts.get(k1);
      if (!arr) { arr = []; contacts.set(k1, arr); }
      arr.push({ instId: i2, pinId: p2 });
    };

    const breadboards = (this.components || []).filter(c => c.type === 'breadboard' || c.type === 'breadboard_small');
    if (breadboards.length === 0) return contacts;

    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};

    for (const bb of breadboards) {
      const bbDef = defs[bb.type];
      if (!bbDef || !bbDef.pins) continue;

      const bbHoles = bbDef.pins.map(p => ({
        id: p.id,
        pos: this._pinWorldPos(bb, p)
      }));

      for (const inst of this.components) {
        if (inst === bb || inst.type === 'breadboard' || inst.type === 'breadboard_small') continue;
        if (inst.x === 0 && inst.y === 0 && bb.x === 0 && bb.y === 0 && !inst.socketedToBb) continue;
        const def = defs[inst.type];
        if (!def || !def.pins) continue;

        for (const pin of def.pins) {
          const pPos = this._pinWorldPos(inst, pin);
          for (const hole of bbHoles) {
            const dx = pPos.x - hole.pos.x;
            const dy = pPos.y - hole.pos.y;
            if (dx * dx + dy * dy <= 4) { // within 2px
              addContact(`${inst.id}:${pin.id}`, bb.id, hole.id);
              addContact(`${bb.id}:${hole.id}`, inst.id, pin.id);
              break;
            }
          }
        }
      }
    }
    return contacts;
  }

  _selectAll(sel) {
    this.components.forEach(c => c.selected = sel);
    (this.annotations || []).forEach(a => a.selected = false);
    this.selectedAnnotation = null;
    this.selectedComponentLabel = null;
    if (!sel) this.selectedPin = null;
  }

  _getPinWorldPos(instId, pinId) {
    const inst = this.components.find(c => c.id === instId);
    if (!inst) return null;
    const def = window.ArduinoComponents.COMPONENT_DEFS[inst.type];
    if (!def) return null;
    const pin = def.pins.find(p => p.id === pinId);
    if (!pin) return null;
    return this._pinWorldPos(inst, pin);
  }

  _getPinKey(instId, pinId) {
    const inst = this.components.find(c => c.id === instId);
    if (!inst) return null;
    return `pin_${this._pinToNumber(pinId)}`;
  }

  _getPinType(instId, pinId) {
    const inst = this.components.find(c => c.id === instId);
    if (!inst) return 'digital';
    const def = window.ArduinoComponents.COMPONENT_DEFS[inst.type];
    if (!def) return 'digital';
    const pin = def.pins.find(p => p.id === pinId);
    return pin ? pin.type : 'digital';
  }

  _pinToNumber(pinId) {
    const upper = String(pinId || '').toUpperCase();
    if (/^(5V\d*|3V3.*|3\.3V|24V|COM|VCC|VIN|VSYS|VBUS|VUSB|IOREF|AREF|ADCREF|GND\d*|GND_D|AGND|RST\d*|RESET|BOOT\d*|PROGRAM|RUN|EN)$/.test(upper)) {
      return null;
    }
    const plcMap = {
      I0_0: 2, I0_1: 3, I0_2: 4, I0_3: 5, I0_4: 7, I0_5: 12,
      Q0_0: 8, Q0_1: 9, Q0_2: 10, Q0_3: 11, Q0_4: 13, AQ0_0: 6,
      AI0_0: 14, AI0_1: 15, AI0_2: 16, AI0_3: 17,
      RX: 0, TX: 1,
    };
    if (pinId in plcMap) return plcMap[pinId];
    const analogMap = {
      A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, A6: 20, A7: 21,
      A8: 22, A9: 23, A10: 24, A11: 25, A12: 26, A13: 27,
      A14: 38, A15: 39, A16: 40, A17: 41,
      SDA: 18, SCL: 19
    };
    if (pinId in analogMap) return analogMap[pinId];
    // ESP32 DevKit V1 pin aliases
    const esp32Map = { VP: 36, VN: 39, TX0: 1, RX0: 3 };
    // LPC2148 pin aliases
    const lpcMap = { P0_0: 0, P0_1: 1, P0_2: 2, P0_3: 3, P0_4: 4, P0_5: 5, P0_6: 6, P0_7: 7, P0_8: 8, P0_9: 9, P0_10: 10, P0_11: 11, P0_12: 12, P0_13: 13, P0_14: 14, P0_15: 15, P0_16: 16, P0_17: 17, P0_18: 18, P0_19: 19, P0_20: 20, P0_21: 21, P0_22: 22, P0_23: 23, P0_25: 25, P0_26: 26, P0_27: 27, P0_28: 28 };
    if (pinId in lpcMap) return lpcMap[pinId];
    if (pinId in esp32Map) return esp32Map[pinId];
    // STM32F746G-DISCO: use Arduino D-number directly (D0-D15 ← 0-15)
    if (/^D\d+$/.test(pinId)) return parseInt(pinId.slice(1));
    // Intel 8085: PA.0-7 → 200-207, PB.0-7 → 210-217, PC.0-7 → 220-227
    // Intel 8051: P0.0-7 → 200-207, P1.0-7 → 210-217, P2.0-7 → 220-227, P3.0-7 → 230-237
    const i8085Match = /^P([ABC])\.(\d)$/.exec(pinId);
    if (i8085Match) {
      const portIdx = { A: 0, B: 1, C: 2 }[i8085Match[1]];
      return 200 + portIdx * 10 + parseInt(i8085Match[2]);
    }
    const i8051Match = /^P(\d)\.(\d)$/.exec(pinId);
    if (i8051Match) {
      return 200 + parseInt(i8051Match[1]) * 10 + parseInt(i8051Match[2]);
    }
    const n = parseInt(String(pinId).replace(/[^0-9]/g, ''), 10);
    return Number.isNaN(n) ? null : n;
  }

  /* Match a pin like D7/A3/VP against a group label like "D0—D13",
     "A0—A5", "VP / VN" or "D34 / D35". */
  _pinMatchesGroup(pinId, groupLabel) {
    const label = String(groupLabel || '').trim();
    // Range form: "D0—D13"
    if (label.includes('—') || label.includes('-')) {
      const parts = label.split(/[—-]/);
      if (parts.length !== 2) return false;
      const m = /^([AD])(\d+)$/.exec(pinId);
      if (!m) return false;
      const letter = m[1];
      const num = parseInt(m[2], 10);
      const start = /^([AD])(\d+)$/.exec(parts[0].trim());
      const end = /^([AD])(\d+)$/.exec(parts[1].trim());
      if (!start || !end || start[1] !== letter || end[1] !== letter) return false;
      return num >= parseInt(start[2], 10) && num <= parseInt(end[2], 10);
    }
    // List form: "VP / VN" — match if pinId appears on either side
    return label.split('/').map(s => s.trim()).includes(pinId);
  }

  _placeComponent(world) {
    if (!this.placingType) return;
    const inst = this.addComponent(this.placingType, world.x, world.y);
    if (inst) this._tryAttachTag(inst);
    // Don't cancel placing — allow multiple placement
    // Press ESC to stop
    return inst;
  }

  _updateCoords(sx, sy, world) {
    const el = document.getElementById('canvas-coords');
    if (el) el.textContent = `X: ${Math.round(world.x)}  Y: ${Math.round(world.y)}`;
  }

  _updateZoomDisplay() {
    const el = document.getElementById('zoom-display');
    if (el) el.textContent = `${Math.round(this.zoom * 100)}%`;
    this._positionQuickControls(this.selected);
  }

  _onChanged() {
    this._invalidateWirePaths();
    const compEl = document.getElementById('canvas-comp-count');
    const wireEl = document.getElementById('canvas-wire-count');
    if (compEl) compEl.textContent = `${this.components.length} component${this.components.length !== 1 ? 's' : ''}`;
    if (wireEl) wireEl.textContent = `${this.wires.length} wire${this.wires.length !== 1 ? 's' : ''}`;
    // Detect standalone power sources so DMM/function-gen update without running Arduino sketch
    const standaloneTypes = new Set(['power_5v', 'power_gnd', 'battery', 'mb102_power', 'bench_power_supply', 'func_gen', 'v_to_i_420ma', 'i_to_v_420ma', 'logic_level_in']);
    this._hasStandalonePower = this.components.some(c => standaloneTypes.has(c.type));
    // Rebuild electrical graph
    this.engine.buildGraph(this.components, this.wires);
    this._graphDirty = false;
    if (this.onCompChanged) this.onCompChanged();
  }

  _recalculateNets() {
    this._directContacts = null;
    const standaloneTypes = new Set(['power_5v', 'power_gnd', 'battery', 'mb102_power', 'bench_power_supply', 'func_gen', 'v_to_i_420ma', 'i_to_v_420ma', 'logic_level_in']);
    this._hasStandalonePower = this.components.some(c => standaloneTypes.has(c.type));
    if (this.engine) {
      this.engine.buildGraph(this.components, this.wires);
    }
    this._render();
  }

  /* -------------- VIEWPORT -------------- */
  fitView() {
    if (this.components.length === 0 && (!this.annotations || this.annotations.length === 0)) {
      this.panX = (this._viewportWidth || this.canvas.width) / 2 - 200;
      this.panY = (this._viewportHeight || this.canvas.height) / 2 - 100;
      this.zoom = 1;
      this._updateZoomDisplay();
      return;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const inst of this.components) {
      const def = window.ArduinoComponents.COMPONENT_DEFS[inst.type];
      if (!def) continue;
      minX = Math.min(minX, inst.x - 20);
      minY = Math.min(minY, inst.y - 30);
      maxX = Math.max(maxX, inst.x + def.width + 20);
      maxY = Math.max(maxY, inst.y + def.height + 20);
    }
    for (const annotation of this.annotations || []) {
      const bounds = this._annotationBounds(annotation);
      minX = Math.min(minX, bounds.x - 20);
      minY = Math.min(minY, bounds.y - 20);
      maxX = Math.max(maxX, bounds.x + bounds.width + 20);
      maxY = Math.max(maxY, bounds.y + bounds.height + 20);
    }

    const w = this._viewportWidth || this.canvas.width;
    const h = this._viewportHeight || this.canvas.height;
    const cw = maxX - minX, ch = maxY - minY;
    const safeCw = cw > 0 && Number.isFinite(cw) ? cw : 1;
    const safeCh = ch > 0 && Number.isFinite(ch) ? ch : 1;
    this.zoom = Math.min(4, Math.max(0.2, Math.min(w / safeCw, h / safeCh) * 0.9));
    this.panX = (w - safeCw * this.zoom) / 2 - minX * this.zoom;
    this.panY = (h - safeCh * this.zoom) / 2 - minY * this.zoom;
    this._updateZoomDisplay();
  }

  zoomIn() { this.zoom = Math.min(4, this.zoom * 1.2); this._updateZoomDisplay(); }
  zoomOut() { this.zoom = Math.max(0.1, this.zoom / 1.2); this._updateZoomDisplay(); }

  /* -------------- PHASE 2: MINI-MAP NAVIGATOR -------------- */
  _initMinimap() {
    if (typeof document === 'undefined') return;
    this.minimapContainer = document.getElementById('canvas-minimap');
    this.minimapCanvas = document.getElementById('minimap-canvas');

    if (this.minimapContainer) {
      this.minimapContainer.classList.toggle('hidden', !this.minimapVisible);
    }
    const toggleBtn = document.getElementById('btn-toggle-minimap');
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', this.minimapVisible);
      toggleBtn.setAttribute('aria-pressed', this.minimapVisible ? 'true' : 'false');
    }
    const flowBtn = document.getElementById('btn-toggle-current-flow');
    if (flowBtn) {
      flowBtn.classList.toggle('active', this.animatedCurrentFlow);
      flowBtn.setAttribute('aria-pressed', this.animatedCurrentFlow ? 'true' : 'false');
    }

    const closeBtn = document.getElementById('btn-close-minimap');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleMinimap(false);
      });
    }

    if (toggleBtn && !toggleBtn._minimapBound) {
      toggleBtn._minimapBound = true;
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleMinimap();
      });
    }

    if (this.minimapCanvas) {
      this.minimapCanvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.minimapDragging = true;
        try { this.minimapCanvas.setPointerCapture(e.pointerId); } catch (_) {}
        this._panFromMinimap(e);
      });

      this.minimapCanvas.addEventListener('pointermove', (e) => {
        if (!this.minimapDragging) return;
        e.preventDefault();
        e.stopPropagation();
        this._panFromMinimap(e);
      });

      const endDrag = (e) => {
        if (!this.minimapDragging) return;
        this.minimapDragging = false;
        try { this.minimapCanvas.releasePointerCapture(e.pointerId); } catch (_) {}
      };
      this.minimapCanvas.addEventListener('pointerup', endDrag);
      this.minimapCanvas.addEventListener('pointercancel', endDrag);
    }
  }

  toggleMinimap(force) {
    if (typeof force === 'boolean') {
      this.minimapVisible = force;
    } else {
      this.minimapVisible = !this.minimapVisible;
    }

    if (!this.minimapContainer && typeof document !== 'undefined') {
      this.minimapContainer = document.getElementById('canvas-minimap');
    }
    if (this.minimapContainer) {
      this.minimapContainer.classList.toggle('hidden', !this.minimapVisible);
    }

    const toggleBtn = typeof document !== 'undefined' ? document.getElementById('btn-toggle-minimap') : null;
    if (toggleBtn) {
      toggleBtn.classList.toggle('active', this.minimapVisible);
      toggleBtn.setAttribute('aria-pressed', this.minimapVisible ? 'true' : 'false');
    }

    if (this.minimapVisible) {
      this._renderMinimap();
    }
    return this.minimapVisible;
  }

  _panFromMinimap(e) {
    if (!this.minimapCanvas || !this._minimapTransform) return;
    const rect = this.minimapCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const { worldMinX, worldMinY, offX, offY, mmScale } = this._minimapTransform;
    if (!mmScale || mmScale <= 0) return;

    const targetWx = worldMinX + (mx - offX) / mmScale;
    const targetWy = worldMinY + (my - offY) / mmScale;

    const vw = this._viewportWidth || this.canvas.width;
    const vh = this._viewportHeight || this.canvas.height;

    this.panX = (vw / 2) - (targetWx * this.zoom);
    this.panY = (vh / 2) - (targetWy * this.zoom);
  }

  _renderMinimap(force = false) {
    if (!this.minimapVisible || !this.minimapCanvas) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (!force && !this._minimapDirty && (now - (this._lastMinimapRender || 0)) < 60) {
      return;
    }
    this._lastMinimapRender = now;
    this._minimapDirty = false;
    const mm = this.minimapCanvas;
    const mmCtx = mm.getContext('2d');
    if (!mmCtx) return;

    const mmW = mm.width || 180;
    const mmH = mm.height || 110;

    const vw = this._viewportWidth || this.canvas.width;
    const vh = this._viewportHeight || this.canvas.height;
    const viewMinX = -this.panX / this.zoom;
    const viewMinY = -this.panY / this.zoom;
    const viewMaxX = viewMinX + (vw / this.zoom);
    const viewMaxY = viewMinY + (vh / this.zoom);

    let minX = viewMinX;
    let minY = viewMinY;
    let maxX = viewMaxX;
    let maxY = viewMaxY;

    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    for (const inst of this.components) {
      const def = defs && defs[inst.type];
      const w = (def && def.width) || 40;
      const h = (def && def.height) || 40;
      minX = Math.min(minX, inst.x);
      minY = Math.min(minY, inst.y);
      maxX = Math.max(maxX, inst.x + w);
      maxY = Math.max(maxY, inst.y + h);
    }

    for (const annotation of this.annotations || []) {
      const b = this._annotationBounds(annotation);
      if (b) {
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.width);
        maxY = Math.max(maxY, b.y + b.height);
      }
    }

    const pad = 60;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;

    const worldW = Math.max(100, maxX - minX);
    const worldH = Math.max(100, maxY - minY);

    const targetW = mmW - 12;
    const targetH = mmH - 12;
    const mmScale = Math.min(targetW / worldW, targetH / worldH);
    const offX = 6 + (targetW - worldW * mmScale) / 2;
    const offY = 6 + (targetH - worldH * mmScale) / 2;

    this._minimapTransform = { worldMinX: minX, worldMinY: minY, offX, offY, mmScale };

    mmCtx.clearRect(0, 0, mmW, mmH);

    // Background
    mmCtx.fillStyle = '#11141c';
    mmCtx.fillRect(0, 0, mmW, mmH);

    // Mini grid dots
    mmCtx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let gx = offX; gx < offX + worldW * mmScale; gx += 18) {
      for (let gy = offY; gy < offY + worldH * mmScale; gy += 18) {
        mmCtx.fillRect(gx, gy, 1, 1);
      }
    }

    // Wires
    mmCtx.lineWidth = 1;
    for (const wire of this.wires) {
      const p1 = this._getPinWorldPos(wire.from.instId, wire.from.pinId);
      const p2 = this._getPinWorldPos(wire.to.instId, wire.to.pinId);
      if (!p1 || !p2) continue;
      const x1 = offX + (p1.x - minX) * mmScale;
      const y1 = offY + (p1.y - minY) * mmScale;
      const x2 = offX + (p2.x - minX) * mmScale;
      const y2 = offY + (p2.y - minY) * mmScale;
      mmCtx.strokeStyle = wire.color || '#4caf50';
      mmCtx.beginPath();
      mmCtx.moveTo(x1, y1);
      mmCtx.lineTo(x2, y2);
      mmCtx.stroke();
    }

    // Components
    const boardTypes = ['arduino_uno', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'arduino_nano', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'];
    for (const inst of this.components) {
      const def = defs && defs[inst.type];
      const w = Math.max(3, ((def && def.width) || 40) * mmScale);
      const h = Math.max(3, ((def && def.height) || 40) * mmScale);
      const x = offX + (inst.x - minX) * mmScale;
      const y = offY + (inst.y - minY) * mmScale;

      const isBoard = boardTypes.includes(inst.type);
      mmCtx.fillStyle = inst.selected ? '#00e5ff' : (isBoard ? '#1976d2' : '#374151');
      mmCtx.fillRect(x, y, w, h);
      mmCtx.strokeStyle = inst.selected ? '#ffffff' : (isBoard ? '#64b5f6' : 'rgba(255, 255, 255, 0.2)');
      mmCtx.lineWidth = 0.8;
      mmCtx.strokeRect(x, y, w, h);
    }

    // Viewport Illuminated Rectangle
    const vpX = offX + (viewMinX - minX) * mmScale;
    const vpY = offY + (viewMinY - minY) * mmScale;
    const vpW = (viewMaxX - viewMinX) * mmScale;
    const vpH = (viewMaxY - viewMinY) * mmScale;

    mmCtx.fillStyle = 'rgba(0, 229, 255, 0.12)';
    mmCtx.fillRect(vpX, vpY, vpW, vpH);
    mmCtx.strokeStyle = '#00e5ff';
    mmCtx.lineWidth = 1.5;
    mmCtx.strokeRect(vpX, vpY, vpW, vpH);
  }

  /* -------------- PHASE 2: PIN CROSS-PROBING -------------- */
  _matchPinIdentifier(pin, identifier) {
    if (!pin || !identifier) return false;
    const id = String(pin.id).toLowerCase();
    const lbl = String(pin.label || '').toLowerCase();
    const query = String(identifier).toLowerCase();

    if (id === query || lbl === query) return true;
    if (query === 'led_builtin' && (id === 'd13' || id === '13' || lbl === '13')) return true;
    if (/^\d+$/.test(query)) {
      if (id === `d${query}` || lbl === `d${query}` || lbl === query) return true;
      if (this._pinToNumber(pin.id) === Number(query)) return true;
    }
    if (/^d\d+$/i.test(query)) {
      const num = query.slice(1);
      if (id === num || lbl === num) return true;
    }
    if (/^a\d+$/i.test(query)) {
      if (id === query || lbl === query) return true;
    }
    return false;
  }

  highlightPin(pinIdentifier, instId = null) {
    if (!pinIdentifier) {
      this.clearPinHighlight();
      return null;
    }

    const normPin = String(pinIdentifier).trim();
    const boardTypes = ['arduino_uno', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'arduino_nano', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'];
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;

    // 1. Identify target component (MCU board if not specified)
    let targetInst = null;
    if (instId) {
      targetInst = this.components.find(c => c.id === instId);
    } else {
      // Find MCU board first
      targetInst = this.components.find(c => boardTypes.includes(c.type));
      if (!targetInst && this.components.length > 0) {
        // Fallback: look for any component having this pin
        for (const comp of this.components) {
          const def = defs && defs[comp.type];
          if (def && Array.isArray(def.pins) && def.pins.some(p => this._matchPinIdentifier(p, normPin))) {
            targetInst = comp;
            break;
          }
        }
      }
    }
    if (!targetInst) return null;

    const def = defs && defs[targetInst.type];
    if (!def || !Array.isArray(def.pins)) return null;

    // 2. Find matching pin on target component
    const matchedPin = def.pins.find(p => this._matchPinIdentifier(p, normPin));
    if (!matchedPin) return null;

    // 3. Find connected wires and target counterpart components
    const connectedWires = [];
    const connectedComponents = [];

    for (const wire of this.wires) {
      let otherInstId = null;
      let otherPinId = null;

      if (wire.from.instId === targetInst.id && wire.from.pinId === matchedPin.id) {
        otherInstId = wire.to.instId;
        otherPinId = wire.to.pinId;
      } else if (wire.to.instId === targetInst.id && wire.to.pinId === matchedPin.id) {
        otherInstId = wire.from.instId;
        otherPinId = wire.from.pinId;
      }

      if (otherInstId) {
        connectedWires.push(wire);
        const otherComp = this.components.find(c => c.id === otherInstId);
        if (otherComp) {
          const otherDef = defs && defs[otherComp.type];
          const otherPin = otherDef?.pins?.find(p => p.id === otherPinId);
          connectedComponents.push({
            inst: otherComp,
            pin: otherPin || { id: otherPinId, label: otherPinId },
            wire,
          });
        }
      }
    }

    this.highlightedPin = {
      inst: targetInst,
      pin: matchedPin,
      wires: connectedWires,
      connections: connectedComponents,
    };

    return this.highlightedPin;
  }

  clearPinHighlight() {
    if (this.highlightedPin) {
      this.highlightedPin = null;
    }
  }

  getPinConnections(pinIdentifier, instId = null) {
    const hl = this.highlightPin(pinIdentifier, instId);
    if (!hl) return null;

    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    const boardDef = defs && defs[hl.inst.type];
    const sim = window.ArduinoSim;
    const pinNum = this._pinToNumber(hl.pin.id);

    let pinMode = 'INPUT';
    if (sim && sim.pinModes && pinNum !== null && sim.pinModes[pinNum]) {
      pinMode = sim.pinModes[pinNum];
    }

    const connectedDetails = hl.connections.map(c => {
      const cDef = defs && defs[c.inst.type];
      const name = c.inst.props?.label || cDef?.name || c.inst.type;
      return {
        name,
        type: c.inst.type,
        pinLabel: c.pin.label || c.pin.id,
        wireColor: c.wire?.color || '#4caf50',
      };
    });

    return {
      boardName: hl.inst.props?.label || boardDef?.name || hl.inst.type,
      pinId: hl.pin.id,
      pinLabel: hl.pin.label || hl.pin.id,
      pinNumber: pinNum,
      pinType: hl.pin.type || 'digital',
      pinMode,
      connectedComponents: connectedDetails,
    };
  }

  _drawPinHighlight(ctx) {
    if (!this.highlightedPin) return;
    const { inst, pin, wires, connections } = this.highlightedPin;
    if (!inst || !pin) return;
    const pos = this._getPinWorldPos(inst.id, pin.id);

    ctx.save();

    // 1. Highlight connected wires with cyan glow
    for (const wire of wires || []) {
      const pathData = this._wirePath(wire);
      if (pathData) {
        ctx.save();
        ctx.strokeStyle = '#00e5ff';
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur = 14 / this.zoom;
        ctx.lineWidth = Math.max(3.5, 4.5 / this.zoom);
        if (pathData.type === 'bezier') {
          this._drawBezierWire(ctx, pathData, '#00e5ff', true, wire);
        } else {
          this._drawOrthogonalWire(ctx, pathData.pts, '#00e5ff', true, wire);
        }
        ctx.restore();
      }
    }

    // 2. Highlight connected components
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
    for (const conn of connections || []) {
      const c = conn.inst;
      if (!c) continue;
      const def = defs && defs[c.type];
      const cw = (def && def.width) || 40;
      const ch = (def && def.height) || 40;

      ctx.save();
      ctx.strokeStyle = '#00e5ff';
      ctx.fillStyle = 'rgba(0, 229, 255, 0.08)';
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 10 / this.zoom;
      ctx.lineWidth = 2 / this.zoom;
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([4 / this.zoom, 3 / this.zoom]);
      ctx.strokeRect(c.x - 4, c.y - 4, cw + 8, ch + 8);
      ctx.fillRect(c.x - 4, c.y - 4, cw + 8, ch + 8);
      ctx.restore();
    }

    // 3. Highlight pin with glowing halo
    if (pos) {
      ctx.save();
      ctx.fillStyle = 'rgba(0, 229, 255, 0.45)';
      ctx.strokeStyle = '#00e5ff';
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 12 / this.zoom;
      ctx.lineWidth = 3 / this.zoom;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 8 / this.zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  /* -------------- PHASE 3: CURRENT FLOW ANIMATION -------------- */
  _isWireConducting(wire) {
    if (!wire || !this.animatedCurrentFlow) return false;
    const sim = window.ArduinoSim;
    const isRunning = !!(sim && sim.isRunning);
    const t1 = this._getPinType(wire.from?.instId, wire.from?.pinId);
    const t2 = this._getPinType(wire.to?.instId, wire.to?.pinId);

    if (!isRunning) {
      if (this._hasStandalonePower) {
        return t1 === 'power' || t2 === 'power';
      }
      return false;
    }

    const k1 = this._getPinKey(wire.from?.instId, wire.from?.pinId);
    const k2 = this._getPinKey(wire.to?.instId, wire.to?.pinId);
    const v1 = sim.pinStates ? (sim.pinStates[k1] || 0) : 0;
    const v2 = sim.pinStates ? (sim.pinStates[k2] || 0) : 0;

    if (t1 === 'power' || t2 === 'power' || v1 > 0 || v2 > 0) return true;
    if (this.engine) {
      const p1V = this.engine.getVoltageAtPin(wire.from?.instId, wire.from?.pinId);
      const p2V = this.engine.getVoltageAtPin(wire.to?.instId, wire.to?.pinId);
      if (Math.abs((p1V || 0) - (p2V || 0)) > 0.05 || (p1V && p1V > 0.5) || (p2V && p2V > 0.5)) return true;
    }
    return false;
  }

  toggleCurrentAnimation(force) {
    if (typeof force === 'boolean') {
      this.animatedCurrentFlow = force;
    } else {
      this.animatedCurrentFlow = !this.animatedCurrentFlow;
    }
    const btn = typeof document !== 'undefined' ? document.getElementById('btn-toggle-current-flow') : null;
    if (btn) {
      btn.classList.toggle('active', this.animatedCurrentFlow);
      btn.setAttribute('aria-pressed', this.animatedCurrentFlow ? 'true' : 'false');
    }
    return this.animatedCurrentFlow;
  }

  /* -------------- LIVE CURRENT & POWER HEATMAP + ERC OVERLAYS -------------- */
  _heatmapColor(current_mA, overloaded = false) {
    if (overloaded || current_mA >= 250) return '#ff1744';
    if (current_mA >= 60) return '#f97316';
    if (current_mA >= 20) return '#facc15';
    if (current_mA >= 2) return '#4ade80';
    if (current_mA > 0.05) return '#22d3ee';
    return '#60a5fa';
  }

  refreshThermalProfile() {
    if (!this.engine || typeof this.engine.computeThermalProfile !== 'function') return null;
    if (!this.engine.nets || this.engine.nets.size === 0) {
      this.engine.buildGraph(this.components, this.wires);
      this.engine.solve(this);
    }
    this._thermalProfile = this.engine.computeThermalProfile(this);
    return this._thermalProfile;
  }

  toggleHeatmap(force) {
    this.heatmapMode = typeof force === 'boolean' ? force : !this.heatmapMode;
    const btn = typeof document !== 'undefined' ? document.getElementById('btn-toggle-heatmap') : null;
    if (btn) {
      btn.classList.toggle('active', this.heatmapMode);
      btn.setAttribute('aria-pressed', this.heatmapMode ? 'true' : 'false');
    }
    if (this.heatmapMode) {
      this.refreshThermalProfile();
    }
    this._render();
    return this.heatmapMode;
  }

  runERC(code = '') {
    if (!this.engine || typeof this.engine.runERC !== 'function') {
      return { ok: true, errorCount: 0, warningCount: 0, infoCount: 0, issues: [] };
    }
    this.ercReport = this.engine.runERC({
      components: this.components,
      wires: this.wires,
      code,
      canvas: this,
    });
    this.showErcMarkers = this.ercReport.issues.length > 0;
    this._render();
    return this.ercReport;
  }

  clearERCMarkers() {
    this.showErcMarkers = false;
    this._ercFocusedItem = null;
    this._render();
  }

  focusERCItem(issue) {
    if (!issue) return;
    this.showErcMarkers = true;
    this._ercFocusedItem = issue.id || null;
    this._selectAll(false);
    const compId = issue.componentIds?.[0];
    const inst = compId ? this.components.find(c => c.id === compId) : null;
    if (inst) {
      inst.selected = true;
      this.selected = inst;
      this.selectedWire = null;
      const def = window.ArduinoComponents?.COMPONENT_DEFS?.[inst.type];
      const cx = inst.x + (def ? def.width : 60) / 2;
      const cy = inst.y + (def ? def.height : 60) / 2;
      const w = this._viewportWidth || this.canvas?.width || 800;
      const h = this._viewportHeight || this.canvas?.height || 600;
      this.panX = w / 2 - cx * this.zoom;
      this.panY = h / 2 - cy * this.zoom;
      this._notifySelectionChange();
    } else if (issue.wireIds?.length) {
      const wObj = this.wires.find(w => w.id === issue.wireIds[0]);
      if (wObj) {
        this.selectedWire = wObj;
        this.selected = null;
        this._notifySelectionChange();
      }
    }
    this._render();
  }

  _drawPill(ctx, x, y, text, bg, border, fg = '#ffffff', fontSize = 10) {
    ctx.save();
    ctx.font = `700 ${fontSize}px 'JetBrains Mono', Consolas, monospace`;
    const padX = fontSize * 0.55;
    const w = ctx.measureText(text).width + padX * 2;
    const h = fontSize * 1.55;
    const rx = x - w / 2;
    const ry = y - h / 2;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.2 / Math.max(0.5, this.zoom);
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(rx, ry, w, h, h * 0.45);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(rx, ry, w, h);
      ctx.strokeRect(rx, ry, w, h);
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  _drawHeatmapComponentAuras(ctx) {
    if (!this._thermalProfile) this.refreshThermalProfile();
    const prof = this._thermalProfile;
    if (!prof || !prof.components) return;
    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};

    for (const inst of this.components) {
      const m = prof.components.get(inst.id);
      if (!m || (m.current_mA < 0.1 && m.power_mW < 0.2 && !m.overloaded)) continue;
      const def = defs[inst.type];
      const w = def ? def.width : 50;
      const h = def ? def.height : 50;
      const cx = inst.x + w / 2;
      const cy = inst.y + h / 2;
      const r = Math.max(w, h) * 0.72 + 12;
      const col = this._heatmapColor(m.current_mA, m.overloaded);

      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
      grad.addColorStop(0, col);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = m.overloaded ? 0.48 : Math.min(0.36, 0.14 + (m.stressRatio || 0) * 0.22);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawThermalHeatmapBadges(ctx) {
    const prof = this._thermalProfile;
    if (!prof) return;
    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
    const fontSize = Math.max(8, 10 / this.zoom);

    for (const inst of this.components) {
      const m = prof.components.get(inst.id);
      if (!m || (m.current_mA < 0.2 && m.power_mW < 0.5 && !m.overloaded)) continue;
      const def = defs[inst.type];
      const w = def ? def.width : 50;
      const cx = inst.x + w / 2;
      const topY = inst.y - 11 / this.zoom;
      const iStr = m.current_mA >= 1000 ? `${(m.current_mA / 1000).toFixed(2)}A` : `${m.current_mA.toFixed(m.current_mA >= 10 ? 0 : 1)}mA`;
      const pStr = m.power_mW >= 1000 ? `${(m.power_mW / 1000).toFixed(2)}W` : `${m.power_mW.toFixed(m.power_mW >= 10 ? 0 : 1)}mW`;
      const label = m.overloaded ? `HOT ${iStr} · ${pStr}` : `${iStr} · ${pStr}`;
      const col = this._heatmapColor(m.current_mA, m.overloaded);
      this._drawPill(ctx, cx, topY, label, 'rgba(13, 17, 23, 0.9)', col, m.overloaded ? '#ff8a80' : '#f1f5f9', fontSize);
    }

    // Wire midpoint current tags for significant branch flows
    if (this.zoom >= 0.7) {
      for (const w of this.wires) {
        const wm = prof.wires.get(w.id);
        if (!wm || (wm.current_mA < 1 && !wm.overloaded)) continue;
        const path = this._wirePath(w);
        let mid = null;
        if (path?.type === 'orthogonal' && path.pts?.length >= 2) {
          const idx = Math.floor((path.pts.length - 1) / 2);
          mid = {
            x: (path.pts[idx].x + path.pts[idx + 1].x) / 2,
            y: (path.pts[idx].y + path.pts[idx + 1].y) / 2,
          };
        } else if (path?.type === 'bezier') {
          mid = {
            x: 0.125 * path.p1.x + 0.375 * path.c1.x + 0.375 * path.c2.x + 0.125 * path.p2.x,
            y: 0.125 * path.p1.y + 0.375 * path.c1.y + 0.375 * path.c2.y + 0.125 * path.p2.y,
          };
        }
        if (!mid) continue;
        const col = this._heatmapColor(wm.current_mA, wm.overloaded);
        const tag = wm.overloaded ? `SHORT ${Math.round(wm.current_mA)}mA` : `${wm.current_mA.toFixed(wm.current_mA >= 10 ? 0 : 1)}mA`;
        this._drawPill(ctx, mid.x, mid.y, tag, 'rgba(13, 17, 23, 0.88)', col, '#e2e8f0', Math.max(7.5, 9 / this.zoom));
      }
    }
  }

  _drawHeatmapLegend(ctx) {
    const summary = this._thermalProfile?.summary || { totalPower_mW: 0, maxCurrent_mA: 0, overloadedCount: 0 };
    const cw = this._viewportWidth || this.canvas?.width || 800;
    const ch = this._viewportHeight || this.canvas?.height || 600;
    const pTotal = summary.totalPower_mW >= 1000
      ? `${(summary.totalPower_mW / 1000).toFixed(2)} W`
      : `${summary.totalPower_mW.toFixed(1)} mW`;
    const iPeak = summary.maxCurrent_mA >= 1000
      ? `${(summary.maxCurrent_mA / 1000).toFixed(2)} A`
      : `${summary.maxCurrent_mA.toFixed(1)} mA`;

    const text = `HEATMAP  Load: ${pTotal}  Peak: ${iPeak}${summary.overloadedCount ? `  ⚠ ${summary.overloadedCount} Overloaded` : ''}`;
    ctx.save();
    ctx.font = `600 11px 'JetBrains Mono', Consolas, monospace`;
    const boxW = Math.min(cw - 24, ctx.measureText(text).width + 92);
    const boxH = 26;
    const x = 12;
    const y = Math.max(12, ch - 38);

    ctx.fillStyle = 'rgba(13, 17, 23, 0.88)';
    ctx.strokeStyle = summary.overloadedCount ? '#ef4444' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1;
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(x, y, boxW, boxH);
      ctx.strokeRect(x, y, boxW, boxH);
    }

    // Mini thermal gradient swatch bar
    const grad = ctx.createLinearGradient(x + 8, 0, x + 68, 0);
    grad.addColorStop(0, '#22d3ee');
    grad.addColorStop(0.35, '#4ade80');
    grad.addColorStop(0.65, '#facc15');
    grad.addColorStop(1, '#ff1744');
    ctx.fillStyle = grad;
    ctx.fillRect(x + 8, y + 9, 58, 8);

    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 74, y + boxH / 2);
    ctx.restore();
  }

  _drawERCMarkers(ctx) {
    if (!this.ercReport || !Array.isArray(this.ercReport.issues)) return;
    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
    const flaggedComps = new Map();
    const flaggedWires = new Map();

    for (const issue of this.ercReport.issues) {
      const rank = issue.severity === 'error' ? 2 : 1;
      for (const cid of (issue.componentIds || [])) {
        if ((flaggedComps.get(cid)?.rank || 0) < rank) {
          flaggedComps.set(cid, { rank, issue });
        }
      }
      for (const wid of (issue.wireIds || [])) {
        if ((flaggedWires.get(wid)?.rank || 0) < rank) {
          flaggedWires.set(wid, { rank, issue });
        }
      }
    }

    for (const [wid, entry] of flaggedWires) {
      const wire = this.wires.find(w => w.id === wid);
      if (!wire) continue;
      const path = this._wirePath(wire);
      if (!path) continue;
      const col = entry.rank === 2 ? '#ef4444' : '#f59e0b';
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 9 / this.zoom;
      ctx.lineCap = 'round';
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([6 / this.zoom, 4 / this.zoom]);
      if (path.type === 'bezier') {
        ctx.beginPath();
        ctx.moveTo(path.p1.x, path.p1.y);
        ctx.bezierCurveTo(path.c1.x, path.c1.y, path.c2.x, path.c2.y, path.p2.x, path.p2.y);
      } else {
        this._buildOrthogonalPath(ctx, path.pts, wire);
      }
      ctx.stroke();
      ctx.restore();
    }

    for (const [cid, entry] of flaggedComps) {
      const inst = this.components.find(c => c.id === cid);
      if (!inst) continue;
      const def = defs[inst.type];
      const w = def ? def.width : 50;
      const h = def ? def.height : 50;
      const isErr = entry.rank === 2;
      const col = isErr ? '#ef4444' : '#f59e0b';
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2 / this.zoom;
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([5 / this.zoom, 4 / this.zoom]);
      ctx.strokeRect(inst.x - 5, inst.y - 5, w + 10, h + 10);
      ctx.restore();
      this._drawPill(
        ctx,
        inst.x + w,
        inst.y - 4,
        isErr ? '! ERR' : '! WARN',
        col,
        '#0d1117',
        '#ffffff',
        Math.max(8, 9.5 / this.zoom)
      );
    }
  }

  toggleNetworkTopology(force) {
    if (typeof force === 'boolean') {
      this.showNetworkTopology = force;
    } else {
      this.showNetworkTopology = !this.showNetworkTopology;
    }
    const btn = typeof document !== 'undefined' ? document.getElementById('btn-toggle-mesh-topology') : null;
    if (btn) {
      btn.classList.toggle('active', this.showNetworkTopology);
      btn.setAttribute('aria-pressed', this.showNetworkTopology ? 'true' : 'false');
    }
    return this.showNetworkTopology;
  }

  /* -------------- HISTORY -------------- */
  _serializeState() {
    return JSON.stringify({ components: this.components, wires: this.wires, annotations: this.annotations }, (key, val) => {
      if (key === '_componentInstance') return undefined;
      return val;
    });
  }

  _pushHistory() {
    const state = this._serializeState();
    this.history = this.history.slice(0, this.historyIdx + 1);
    this.history.push(state);
    if (this.history.length > 50) this.history.shift();
    this.historyIdx = this.history.length - 1;
  }

  undo() {
    if (this.historyIdx <= 0) return;
    this.historyIdx--;
    this._restoreState(this.history[this.historyIdx]);
  }

  redo() {
    if (this.historyIdx >= this.history.length - 1) return;
    this.historyIdx++;
    this._restoreState(this.history[this.historyIdx]);
  }

  _restoreState(json) {
    try {
      const { components, wires, annotations } = JSON.parse(json);
      this.components = components;
      this.annotations = Array.isArray(annotations)
        ? annotations.map(a => ({ ...a, selected: false }))
        : [];
      this.wires = (Array.isArray(wires) ? wires : []).map(w => ({
        ...w,
        color: (typeof w.color === 'string' && w.color.length > 0) ? w.color : null,
        waypoints: Array.isArray(w.waypoints)
          ? w.waypoints.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({ x: Number(p.x), y: Number(p.y) }))
          : [],
        routeStyle: (w.routeStyle === 'bezier') ? 'bezier' : 'orthogonal',
        bezierCtrl: (w.bezierCtrl && w.bezierCtrl.c1 && w.bezierCtrl.c2) ? {
          c1: { x: Number(w.bezierCtrl.c1.x) || 0, y: Number(w.bezierCtrl.c1.y) || 0 },
          c2: { x: Number(w.bezierCtrl.c2.x) || 0, y: Number(w.bezierCtrl.c2.y) || 0 }
        } : null,
      }));
      this.selected = null;
      this.selectedPin = null;
      this.selectedWire = null;
      this.selectedAnnotation = null;
      this._onChanged();
    } catch (e) { }
  }

  /* -------------- SUBCIRCUITS / BLACK-BOX MODULES -------------- */
  _syncSubcircuitRuntimeStates() {
    const mgr = (typeof window !== 'undefined' && window.SubcircuitManager) ? window.SubcircuitManager : null;
    for (const inst of this.components) {
      const subDef = inst.props?.subcircuitDef || (mgr ? mgr.get(inst.type) : null);
      if (!subDef || !Array.isArray(subDef.components)) continue;
      inst.runtimeState = inst.runtimeState || {};
      const leds = [];
      for (const ic of subDef.components) {
        if (ic.type && ic.type.startsWith('led')) {
          const innerId = `${inst.id}__${ic.id}`;
          const vA = this.engine ? (this.engine.getVoltageAtPin(innerId, 'anode') || 0) : 0;
          const vC = this.engine ? (this.engine.getVoltageAtPin(innerId, 'cathode') || 0) : 0;
          leds.push({ id: ic.id, lit: (vA - vC) >= 1.5, color: ic.props?.color || '#4ade80' });
        }
      }
      inst.runtimeState.innerLeds = leds;
    }
  }

  packSelectionAsSubcircuit({ name, color, selectedPorts } = {}) {
    const mgr = (typeof window !== 'undefined' && window.SubcircuitManager) ? window.SubcircuitManager : null;
    if (!mgr) return null;
    const analysis = mgr.analyzeSelection(this.components, this.wires);
    if (!analysis || analysis.components.length === 0) return null;

    const chosenPorts = Array.isArray(selectedPorts) && selectedPorts.length > 0
      ? selectedPorts
      : analysis.candidatePorts.filter(p => p.selected);

    const modDef = mgr.createModule({ name, color, analysis, selectedPorts: chosenPorts });
    if (!modDef) return null;

    const selIds = new Set(this.components.filter(c => c.selected).map(c => c.id));
    this._pushHistory();

    // Place black-box module at center of packed components
    const bx = this._snap(analysis.centerX - (modDef.width || 136) / 2);
    const by = this._snap(analysis.centerY - (modDef.height || 72) / 2);
    const boxInst = {
      id: `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      type: modDef.id,
      x: bx,
      y: by,
      width: modDef.width,
      height: modDef.height,
      props: { label: modDef.name, subcircuitDef: modDef },
      runtimeState: {},
      selected: true,
      rotation: 0,
    };

    // Map old internal endpoint -> new black-box port id
    const portMap = new Map();
    for (const p of (modDef.ports || [])) {
      portMap.set(`${p.targetInstId}:${p.targetPinId}`, p.id);
    }

    // Update wires: drop internal wires, rewire boundary wires to black-box ports
    const nextWires = [];
    for (const w of this.wires) {
      const fromIn = selIds.has(w.from.instId);
      const toIn = selIds.has(w.to.instId);
      if (fromIn && toIn) continue; // now internal to box
      if (fromIn) {
        const portId = portMap.get(`${w.from.instId}:${w.from.pinId}`);
        if (portId) nextWires.push({ ...w, from: { instId: boxInst.id, pinId: portId } });
      } else if (toIn) {
        const portId = portMap.get(`${w.to.instId}:${w.to.pinId}`);
        if (portId) nextWires.push({ ...w, to: { instId: boxInst.id, pinId: portId } });
      } else {
        nextWires.push(w);
      }
    }

    this.components = this.components.filter(c => !selIds.has(c.id));
    this.components.push(boxInst);
    this.wires = nextWires;
    this.selected = boxInst;
    this.selectedWire = null;
    this._onChanged();
    this._notifySelectionChange();
    this._render();
    return { modDef, boxInst };
  }

  explodeSubcircuit(instId) {
    const idx = this.components.findIndex(c => c.id === instId);
    if (idx < 0) return null;
    const boxInst = this.components[idx];
    const mgr = (typeof window !== 'undefined' && window.SubcircuitManager) ? window.SubcircuitManager : null;
    const subDef = boxInst.props?.subcircuitDef || (mgr ? mgr.get(boxInst.type) : null);
    if (!subDef || !Array.isArray(subDef.components)) return null;

    const defs = (typeof window !== 'undefined' && window.ArduinoComponents?.COMPONENT_DEFS) || {};
    this._pushHistory();
    this._selectAll(false);

    const idMap = new Map();
    const restored = [];
    for (const ic of subDef.components) {
      const newId = `comp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      idMap.set(ic.id, newId);
      const def = defs[ic.type];
      const comp = {
        id: newId,
        type: ic.type,
        x: Math.round(boxInst.x + (ic.x || 0)),
        y: Math.round(boxInst.y + (ic.y || 0)),
        width: def ? def.width : (ic.width || 40),
        height: def ? def.height : (ic.height || 40),
        props: JSON.parse(JSON.stringify(ic.props || (def ? def.defaultProps : {}))),
        runtimeState: {},
        selected: true,
        rotation: ic.rotation || 0,
      };
      restored.push(comp);
    }

    // Reconnect external wires from box ports to restored internal pins
    const portLookup = new Map((subDef.ports || []).map(p => [p.id, p]));
    const nextWires = [];
    for (const w of this.wires) {
      const updated = { ...w, from: { ...w.from }, to: { ...w.to } };
      let valid = true;
      if (updated.from.instId === boxInst.id) {
        const port = portLookup.get(updated.from.pinId);
        const mappedId = port ? idMap.get(port.targetInstId) : null;
        if (mappedId) { updated.from = { instId: mappedId, pinId: port.targetPinId }; }
        else valid = false;
      }
      if (updated.to.instId === boxInst.id) {
        const port = portLookup.get(updated.to.pinId);
        const mappedId = port ? idMap.get(port.targetInstId) : null;
        if (mappedId) { updated.to = { instId: mappedId, pinId: port.targetPinId }; }
        else valid = false;
      }
      if (valid) nextWires.push(updated);
    }

    // Restore internal wires
    for (const iw of (subDef.wires || [])) {
      const fromId = idMap.get(iw.from.instId);
      const toId = idMap.get(iw.to.instId);
      if (fromId && toId) {
        nextWires.push({
          id: `wire_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          from: { instId: fromId, pinId: iw.from.pinId },
          to: { instId: toId, pinId: iw.to.pinId },
          color: iw.color || null,
          waypoints: Array.isArray(iw.waypoints)
            ? iw.waypoints.map(p => ({ x: Math.round(boxInst.x + p.x), y: Math.round(boxInst.y + p.y) }))
            : [],
          routeStyle: iw.routeStyle || 'orthogonal',
          bezierCtrl: iw.bezierCtrl || null,
        });
      }
    }

    this.components.splice(idx, 1, ...restored);
    this.wires = nextWires;
    this.selected = restored[restored.length - 1] || null;
    this.selectedWire = null;
    this._onChanged();
    this._notifySelectionChange();
    this._render();
    return restored;
  }

  /* -------------- SERIALIZE -------------- */
  serialize() {
    const mgr = (typeof window !== 'undefined' && window.SubcircuitManager) ? window.SubcircuitManager : null;
    const subcircuitsMap = new Map();
    for (const c of this.components) {
      const sd = c.props?.subcircuitDef || (mgr ? mgr.get(c.type) : null);
      if (sd && sd.id) subcircuitsMap.set(sd.id, sd);
    }
    const out = {
      components: this.components.map(c => ({
        id: c.id,
        type: c.type,
        x: c.x,
        y: c.y,
        rotation: c.rotation,
        props: c.props,
      })),
      wires: this.wires.map(w => ({
        id: w.id,
        from: w.from,
        to: w.to,
        color: w.color || null,
        waypoints: w.waypoints || [],
        routeStyle: w.routeStyle || 'orthogonal',
        bezierCtrl: w.bezierCtrl || null,
      })),
      annotations: (this.annotations || []).map(a => {
        const item = {
          id: a.id,
          text: a.text,
          x: a.x,
          y: a.y,
        };
        if (a.color) item.color = a.color;
        return item;
      }),
    };
    if (subcircuitsMap.size > 0) {
      out.subcircuits = Array.from(subcircuitsMap.values());
    }
    return out;
  }

  deserialize(data) {
    if (!data || typeof data !== 'object') return;
    window.SubcircuitManager?.hydrateFromCircuit?.(data);
    const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS
      ? window.ArduinoComponents.COMPONENT_DEFS : {};

    // Sanitize components: keep only known types with valid ids/positions
    const seenIds = new Set();
    let esp32Count = 0;
    const components = (Array.isArray(data.components) ? data.components : [])
      .filter(c => c && typeof c === 'object' && c.type && defs[c.type] && c.id)
      .map(c => {
        const def = defs[c.type];
        const x = Number(c.x);
        const y = Number(c.y);
        const rot = Number(c.rotation);
        const compProps = (c.props && typeof c.props === 'object') ? c.props : {};
        const props = Object.assign({}, def.defaultProps || {}, compProps);
        if (c.type === 'esp32_devkit_v1') {
          if (!compProps.mac) {
            props.mac = '24:0A:C4:11:22:' + (0x33 + esp32Count).toString(16).toUpperCase().padStart(2, '0');
          }
          esp32Count++;
        }
        return {
          id: String(c.id),
          type: c.type,
          x: Number.isFinite(x) ? Math.round(x / this.GRID) * this.GRID : 0,
          y: Number.isFinite(y) ? Math.round(y / this.GRID) * this.GRID : 0,
          width: def.width,
          height: def.height,
          props: props,
          runtimeState: {},
          selected: false,
          rotation: Number.isFinite(rot) ? ((Math.round(rot) % 4) + 4) % 4 : 0,
        };
      })
      .filter(c => {
        if (seenIds.has(c.id)) return false;
        seenIds.add(c.id);
        return true;
      });

    const annotations = (Array.isArray(data.annotations) ? data.annotations : [])
      .filter(a => a && typeof a === 'object' && typeof a.text === 'string' && a.text.trim())
      .map((a, index) => {
        const x = Number(a.x);
        const y = Number(a.y);
        const ann = {
          id: String(a.id || `text_${index}_${Date.now()}`),
          text: a.text,
          x: Number.isFinite(x) ? x : 0,
          y: Number.isFinite(y) ? y : 0,
          selected: false,
        };
        if (typeof a.color === 'string' && a.color.trim()) {
          ann.color = a.color.trim();
        }
        return ann;
      });

    const idSet = new Set(components.map(c => c.id));
    const seenWires = new Set();
    const wires = (Array.isArray(data.wires) ? data.wires : [])
      .filter(w => w && w.from && w.to && idSet.has(w.from.instId) && idSet.has(w.to.instId))
      .map(w => ({
        id: String(w.id || `wire_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
        from: { instId: String(w.from.instId), pinId: String(w.from.pinId) },
        to: { instId: String(w.to.instId), pinId: String(w.to.pinId) },
        color: (typeof w.color === 'string' && w.color.length > 0) ? w.color : null,
        waypoints: Array.isArray(w.waypoints)
          ? w.waypoints.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({ x: Number(p.x), y: Number(p.y) }))
          : [],
        routeStyle: (w.routeStyle === 'bezier') ? 'bezier' : 'orthogonal',
        bezierCtrl: (w.bezierCtrl && w.bezierCtrl.c1 && w.bezierCtrl.c2) ? {
          c1: { x: Number(w.bezierCtrl.c1.x) || 0, y: Number(w.bezierCtrl.c1.y) || 0 },
          c2: { x: Number(w.bezierCtrl.c2.x) || 0, y: Number(w.bezierCtrl.c2.y) || 0 }
        } : null,
      }))
      .filter(w => {
        if (w.from.instId === w.to.instId && w.from.pinId === w.to.pinId) return false;
        const a = `${w.from.instId}:${w.from.pinId}:${w.to.instId}:${w.to.pinId}`;
        const b = `${w.to.instId}:${w.to.pinId}:${w.from.instId}:${w.from.pinId}`;
        if (seenWires.has(a) || seenWires.has(b)) return false;
        seenWires.add(a);
        seenWires.add(b);
        return true;
      });

    this.components = components;
    this.wires = wires;
    this.annotations = annotations;
    this.selected = null;
    this.selectedWire = null;
    this.selectedAnnotation = null;

    // Reset history so undo can't roll back into a blank/empty state
    this.history = [this._serializeState()];
    this.historyIdx = 0;

    this._onChanged();
    setTimeout(() => this.fitView(), 100);
  }

  exportPNG() {
    try {
      const SCALE = 3;
      const PADDING = 40;

      // Compute bounding box of all components
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const inst of this.components) {
        const def = window.ArduinoComponents?.COMPONENT_DEFS?.[inst.type];
        if (!def) continue;
        minX = Math.min(minX, inst.x - 20);
        minY = Math.min(minY, inst.y - 30);
        maxX = Math.max(maxX, inst.x + (def.width || 120) + 20);
        maxY = Math.max(maxY, inst.y + (def.height || 80) + 20);
      }
      for (const annotation of this.annotations || []) {
        const bounds = this._annotationBounds(annotation);
        minX = Math.min(minX, bounds.x - 20);
        minY = Math.min(minY, bounds.y - 20);
        maxX = Math.max(maxX, bounds.x + bounds.width + 20);
        maxY = Math.max(maxY, bounds.y + bounds.height + 20);
      }
      if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 400; maxY = 300; }

      const cw = maxX - minX;
      const ch = maxY - minY;
      const outW = Math.ceil((cw + PADDING * 2) * SCALE);
      const outH = Math.ceil((ch + PADDING * 2) * SCALE);

      const tmp = document.createElement('canvas');
      tmp.width = outW;
      tmp.height = outH;
      const tc = tmp.getContext('2d');

      // Dark background
      tc.fillStyle = '#0d1117';
      tc.fillRect(0, 0, outW, outH);

      // Compute zoom to fit circuit
      const fitZoom = Math.min(outW / (cw + PADDING * 2), outH / (ch + PADDING * 2)) / SCALE;
      const tx = (outW - cw * fitZoom * SCALE) / 2 - minX * fitZoom * SCALE;
      const ty = (outH - ch * fitZoom * SCALE) / 2 - minY * fitZoom * SCALE;

      tc.save();
      tc.scale(SCALE, SCALE);
      tc.translate(tx / SCALE, ty / SCALE);
      tc.scale(fitZoom, fitZoom);

      // Draw grid
      const G = this.GRID;
      const invZ = 1 / fitZoom;
      const gsX = Math.floor((-tx / SCALE) * invZ / G) * G;
      const gsY = Math.floor((-ty / SCALE) * invZ / G) * G;
      const geX = gsX + (outW / SCALE * invZ) + G;
      const geY = gsY + (outH / SCALE * invZ) + G;
      tc.strokeStyle = 'rgba(255,255,255,0.04)';
      tc.lineWidth = 0.5;
      for (let x = gsX; x <= geX; x += G) {
        tc.beginPath(); tc.moveTo(x, gsY); tc.lineTo(x, geY); tc.stroke();
      }
      for (let y = gsY; y <= geY; y += G) {
        tc.beginPath(); tc.moveTo(gsX, y); tc.lineTo(geX, y); tc.stroke();
      }

      // Draw breadboards, components, then wires ON TOP so wires over slots/pins remain visible
      this._drawCircuitLayers(tc, false);

      try { this._drawLvlTags(tc); } catch (_e) { /* guard */ }

      try { this._drawInteractives(tc); } catch (_e) { /* guard */ }
      this._drawOverlays(tc, fitZoom, true);

      tc.restore();

      const a = document.createElement('a');
      a.href = tmp.toDataURL('image/png');
      a.download = 'circuit.png';
      a.click();
    } catch (e) {
      console.error('[ArduSim] Export PNG failed:', e);
      if (window.App && window.App.showToast) window.App.showToast('Could not export image', 'error');
    }
  }

  /* -------------- SIM HELPERS -------------- */
  // Get Arduino Uno instance (first one found)
  getArduinoInst() {
    return this.components.find(c => c.type === 'arduino_uno' || c.type === 'industrial_plc') || null;
  }

  // Get whichever microcontroller board instance is placed (first one found)
  getBoardInst() {
    return this.components.find(c => c.type === 'arduino_uno' || c.type === 'esp32_devkit_v1' || c.type === 'esp32_s3' || c.type === 'esp32_c3' || c.type === 'esp32_cam' || c.type === 'arduino_nano' || c.type === 'stm32f746_disco' || c.type === 'lpc2148' || c.type === 'pico2w' || c.type === 'teensy41' || c.type === 'intel_8085' || c.type === 'intel_8051' || c.type === 'industrial_plc') || null;
  }

  // Get all board instances on the canvas
  getAllBoardInsts() {
    return this.components.filter(c => c.type === 'arduino_uno' || c.type === 'esp32_devkit_v1' || c.type === 'esp32_s3' || c.type === 'esp32_c3' || c.type === 'esp32_cam' || c.type === 'arduino_nano' || c.type === 'stm32f746_disco' || c.type === 'lpc2148' || c.type === 'pico2w' || c.type === 'teensy41' || c.type === 'intel_8085' || c.type === 'intel_8051' || c.type === 'industrial_plc');
  }

  // Get board instance by index (0-based)
  getBoardInstByIndex(idx) {
    const boards = this.getAllBoardInsts();
    return boards[idx] || null;
  }

  // Trigger on-canvas animated radio wave ripples and flying packet tokens
  triggerWirelessPulse(boardIdxOrId, protocol, toBoardIdxOrId) {
    let board = null;
    if (typeof boardIdxOrId === 'string') {
      board = this.components.find(c => c.id === boardIdxOrId) || null;
    } else if (boardIdxOrId && typeof boardIdxOrId === 'object') {
      board = boardIdxOrId;
    }
    if (!board && protocol === 'ethernet') {
      board = this.components.find(c => c.type === 'w5500_module' || c.type === 'w5500');
    }
    if (!board) {
      if (typeof boardIdxOrId === 'number') {
        board = this.getBoardInstByIndex(boardIdxOrId);
      } else if (typeof boardIdxOrId === 'string') {
        board = this.getBoardInstByIndex(parseInt(boardIdxOrId.replace(/\D/g, '') || '1', 10) - 1) ||
                this.getBoardInstByIndex(0);
      }
    }
    if (!board) {
      board = this.getBoardInst();
    }
    if (!board) return;

    const def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS
      ? window.ArduinoComponents.COMPONENT_DEFS[board.type]
      : null;
    const w = (def && def.width) || 160;
    const h = (def && def.height) || 120;
    const cx = board.x + w / 2;
    const cy = board.y + h / 2;

    const protoColors = {
      espnow: '#00e5ff',
      lora: '#ffa726',
      zigbee: '#b388ff',
      uart: '#00e676',
      ethernet: '#00b0ff',
      can: '#ff9100',
      mqtt: '#ff4081',
      http: '#7c4dff',
    };
    const col = protoColors[String(protocol).toLowerCase()] || '#00e5ff';
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());

    if (!this._wirelessPulses) this._wirelessPulses = [];
    this._wirelessPulses.push({
      x: cx,
      y: cy,
      startTime: now,
      duration: 1200,
      color: col,
      protocol: protocol || 'rf',
    });

    // Spawn flying packet to target if specified
    if (toBoardIdxOrId != null && toBoardIdxOrId !== 'all') {
      let targetBoard = null;
      if (typeof toBoardIdxOrId === 'number') {
        targetBoard = this.getBoardInstByIndex(toBoardIdxOrId);
      } else if (typeof toBoardIdxOrId === 'string') {
        targetBoard = this.components.find(c => c.id === toBoardIdxOrId) ||
                      this.getBoardInstByIndex(parseInt(toBoardIdxOrId.replace(/\D/g, '') || '1', 10) - 1);
      }
      if (targetBoard && targetBoard !== board) {
        const tDef = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS
          ? window.ArduinoComponents.COMPONENT_DEFS[targetBoard.type]
          : null;
        const tw = (tDef && tDef.width) || 160;
        const th = (tDef && tDef.height) || 120;
        const tcx = targetBoard.x + tw / 2;
        const tcy = targetBoard.y + th / 2;

        if (!this._flyingPackets) this._flyingPackets = [];
        this._flyingPackets.push({
          fromX: cx,
          fromY: cy,
          toX: tcx,
          toY: tcy,
          startTime: now,
          duration: 650,
          color: col,
          protocol: protocol || 'rf',
        });
      }
    }
  }

  _drawFlyingPackets(ctx) {
    if (!ctx || !this._flyingPackets || this._flyingPackets.length === 0) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this._flyingPackets = this._flyingPackets.filter(p => (now - p.startTime) < p.duration);
    if (this._flyingPackets.length === 0) return;

    ctx.save();
    for (const p of this._flyingPackets) {
      const t = Math.min(1, Math.max(0, (now - p.startTime) / p.duration));
      const curX = p.fromX + (p.toX - p.fromX) * t;
      const curY = p.fromY + (p.toY - p.fromY) * t;

      // Draw trailing tail
      const tailLen = 0.3;
      const tailT = Math.max(0, t - tailLen);
      const tailX = p.fromX + (p.toX - p.fromX) * tailT;
      const tailY = p.fromY + (p.toY - p.fromY) * tailT;

      ctx.strokeStyle = p.color || '#00e5ff';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(curX, curY);
      ctx.stroke();

      // Glowing packet orb
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(curX, curY, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawNetworkTopology(ctx) {
    if (!ctx || !this.showNetworkTopology || !Array.isArray(this.components)) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const dashOffset = -(now / 45) % 16;

    ctx.save();

    const getCenter = (comp) => {
      const def = window.ArduinoComponents?.COMPONENT_DEFS?.[comp.type];
      const w = comp.width || def?.width || 120;
      const h = comp.height || def?.height || 80;
      return { cx: comp.x + w / 2, cy: comp.y + h / 2, w, h };
    };

    const drawBadge = (text, x, y, bgCol, textCol) => {
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const textWidth = ctx.measureText ? ctx.measureText(text).width : text.length * 6;
      const padX = 6;
      const padY = 3;
      const rw = textWidth + padX * 2;
      const rh = 16;
      const rx = x - rw / 2;
      const ry = y - rh / 2;

      ctx.fillStyle = bgCol || 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = textCol || '#00e5ff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, 4);
      else if (ctx.rect) ctx.rect(rx, ry, rw, rh);
      if (ctx.fill) ctx.fill();
      if (ctx.stroke) ctx.stroke();

      ctx.fillStyle = textCol || '#00e5ff';
      if (ctx.fillText) ctx.fillText(text, x, y + 1);
    };

    // A. Wi-Fi Coverage Heatmaps & Client Beams
    const hotspots = this.components.filter(c => c.type === 'wifi_module');
    for (const ap of hotspots) {
      const { cx, cy } = getCenter(ap);
      const ssid = ap.props?.ssid || 'ArduSim_Network';
      const ch = ap.props?.channel || 6;

      const rings = [
        { r: 90, col: 'rgba(0, 230, 118, 0.10)', stroke: 'rgba(0, 230, 118, 0.35)', dash: [] },
        { r: 190, col: 'rgba(0, 229, 255, 0.06)', stroke: 'rgba(0, 229, 255, 0.25)', dash: [] },
        { r: 300, col: 'rgba(255, 179, 0, 0.04)', stroke: 'rgba(255, 179, 0, 0.20)', dash: [6, 4] },
        { r: 420, col: 'rgba(244, 67, 54, 0.02)', stroke: 'rgba(244, 67, 54, 0.12)', dash: [4, 6] },
      ];

      for (const ring of rings) {
        ctx.fillStyle = ring.col;
        ctx.strokeStyle = ring.stroke;
        ctx.lineWidth = 1;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash(ring.dash);
        if (typeof ctx.beginPath === 'function') {
          ctx.beginPath();
          if (ctx.arc) ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
          if (ctx.fill) ctx.fill();
          if (ctx.stroke) ctx.stroke();
        }
      }

      drawBadge(`Wi-Fi AP: "${ssid}" (Ch ${ch})`, cx, ap.y - 12, 'rgba(10, 20, 30, 0.88)', '#00e5ff');

      // Connect boards within range
      const boards = this.getAllBoardInsts ? this.getAllBoardInsts() : [];
      for (const b of boards) {
        const { cx: bx, cy: by } = getCenter(b);
        const dist = Math.hypot(bx - cx, by - cy);
        if (dist > 440) continue;

        const rssi = window._wifiBus?.getSignalStrength ? window._wifiBus.getSignalStrength(ap.id, bx, by) : -65;
        const rssiCol = rssi > -60 ? '#00e676' : (rssi > -75 ? '#00e5ff' : (rssi > -85 ? '#ffb300' : '#f44336'));

        ctx.strokeStyle = rssiCol;
        ctx.lineWidth = 1.5;
        if (typeof ctx.setLineDash === 'function') {
          ctx.setLineDash([5, 5]);
          ctx.lineDashOffset = dashOffset;
        }
        if (typeof ctx.beginPath === 'function') {
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }

        const midX = (cx + bx) / 2;
        const midY = (cy + by) / 2;
        drawBadge(`${rssi} dBm`, midX, midY, 'rgba(15, 23, 42, 0.85)', rssiCol);
      }
    }

    // B. Zigbee Mesh Overlay
    if (window._zigbeeBus && window._zigbeeBus.nodes) {
      const zNodes = window._zigbeeBus.nodes;
      const allBoards = this.getAllBoardInsts ? this.getAllBoardInsts() : [];
      const nodeEntries = Object.entries(zNodes);

      let coordCenter = null;
      for (const [nid, node] of nodeEntries) {
        const b = allBoards[node.nodeId] || allBoards[0];
        if (!b) continue;
        const { cx, cy } = getCenter(b);
        const isCoord = (node.shortAddr === 0x0000 || node.nodeId === 0);
        if (isCoord) coordCenter = { cx, cy };

        const roleName = isCoord ? 'Coordinator (0x0000)' : `End Device (${node.shortAddr != null ? '0x' + node.shortAddr.toString(16).padStart(4, '0') : 'Node' + nid})`;
        drawBadge(`Zigbee: ${roleName}`, cx, b.y - 12, 'rgba(25, 10, 40, 0.88)', '#b388ff');
      }

      if (coordCenter && nodeEntries.length > 1) {
        for (const [nid, node] of nodeEntries) {
          if (node.shortAddr === 0x0000 || node.nodeId === 0) continue;
          const b = allBoards[node.nodeId];
          if (!b) continue;
          const { cx, cy } = getCenter(b);

          ctx.strokeStyle = '#b388ff';
          ctx.lineWidth = 2;
          if (typeof ctx.setLineDash === 'function') {
            ctx.setLineDash([6, 4]);
            ctx.lineDashOffset = dashOffset;
          }
          if (typeof ctx.beginPath === 'function') {
            ctx.beginPath();
            ctx.moveTo(coordCenter.cx, coordCenter.cy);
            ctx.lineTo(cx, cy);
            ctx.stroke();
          }
        }
      }
    }

    // C. ESP-NOW Peer Connections
    if (window._espnowBus && window._espnowBus.boards) {
      const espBoards = window._espnowBus.boards;
      const allBoards = this.getAllBoardInsts ? this.getAllBoardInsts() : [];
      const bids = Object.keys(espBoards);

      if (bids.length >= 2) {
        const centers = bids.map(bid => {
          const b = allBoards[bid];
          return b ? getCenter(b) : null;
        }).filter(Boolean);

        for (let i = 0; i < centers.length - 1; i++) {
          for (let j = i + 1; j < centers.length; j++) {
            ctx.strokeStyle = '#00e5ff';
            ctx.lineWidth = 1.8;
            if (typeof ctx.setLineDash === 'function') {
              ctx.setLineDash([4, 4]);
              ctx.lineDashOffset = dashOffset;
            }
            if (typeof ctx.beginPath === 'function') {
              ctx.beginPath();
              ctx.moveTo(centers[i].cx, centers[i].cy);
              ctx.lineTo(centers[j].cx, centers[j].cy);
              ctx.stroke();
            }

            const midX = (centers[i].cx + centers[j].cx) / 2;
            const midY = (centers[i].cy + centers[j].cy) / 2;
            drawBadge('ESP-NOW Peer Link', midX, midY, 'rgba(10, 25, 35, 0.88)', '#00e5ff');
          }
        }
      }
    }

    // D. CAN Bus Twisted-Pair Trunk
    const canModules = this.components.filter(c => c.type === 'mcp2515_can');
    if (canModules.length >= 2) {
      canModules.sort((a, b) => a.x - b.x);
      for (let i = 0; i < canModules.length - 1; i++) {
        const m1 = getCenter(canModules[i]);
        const m2 = getCenter(canModules[i + 1]);

        ctx.lineWidth = 2;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

        ctx.strokeStyle = '#ffd54f';
        if (typeof ctx.beginPath === 'function') {
          ctx.beginPath();
          ctx.moveTo(m1.cx, m1.cy - 3);
          ctx.lineTo(m2.cx, m2.cy - 3);
          ctx.stroke();
        }

        ctx.strokeStyle = '#81c784';
        if (typeof ctx.beginPath === 'function') {
          ctx.beginPath();
          ctx.moveTo(m1.cx, m1.cy + 3);
          ctx.lineTo(m2.cx, m2.cy + 3);
          ctx.stroke();
        }

        const midX = (m1.cx + m2.cx) / 2;
        const midY = (m1.cy + m2.cy) / 2;
        drawBadge('CAN Bus Trunk (CAN_H / CAN_L)', midX, midY - 14, 'rgba(30, 25, 10, 0.88)', '#ffd54f');
      }
    }

    // E. Wired LAN / Router / Switch / Hub / Server Topology Badges
    const netNodes = this.components.filter(c =>
      c.type === 'network_hub' || c.type === 'network_switch' ||
      c.type === 'network_router' || c.type === 'network_server' || c.type === 'network_pc'
    );
    for (const nd of netNodes) {
      const { cx } = getCenter(nd);
      let badgeTxt = nd.props?.label || nd.type;
      let col = '#38bdf8';
      if (nd.type === 'network_router') {
        badgeTxt = `GW ${nd.props?.lanIp || '192.168.1.1'}`;
        col = '#a78bfa';
      } else if (nd.type === 'network_server') {
        badgeTxt = `${nd.props?.ipAddress || '192.168.1.10'}:${nd.props?.port || 80}`;
        col = '#34d399';
      } else if (nd.type === 'network_pc') {
        badgeTxt = `${nd.props?.hostname || 'PC'} (${nd.props?.ipAddress || '192.168.1.50'})`;
        col = '#60a5fa';
      } else if (nd.type === 'network_switch') {
        const st = window.NetworkTopology?.getState(nd.id);
        badgeTxt = `L2 Switch (${st ? Object.keys(st.macTable || {}).length : 0} MACs)`;
        col = '#22d3ee';
      } else if (nd.type === 'network_hub') {
        badgeTxt = 'L1 Hub (Broadcast)';
        col = '#fbbf24';
      }
      drawBadge(badgeTxt, cx, nd.y - 12, 'rgba(15, 23, 42, 0.90)', col);
    }

    ctx.restore();
  }

  _drawWirelessPulses(ctx) {
    if (!ctx || !this._wirelessPulses || this._wirelessPulses.length === 0) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this._wirelessPulses = this._wirelessPulses.filter(p => (now - p.startTime) < p.duration);
    if (this._wirelessPulses.length === 0) return;

    ctx.save();
    for (const p of this._wirelessPulses) {
      const progress = Math.min(1, Math.max(0, (now - p.startTime) / p.duration));
      const maxR = 130;
      const r1 = progress * maxR;
      const a1 = (1 - progress) * 0.8;

      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.5 * (1 - progress * 0.4);
      ctx.globalAlpha = a1;
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([6, 4]);
      }
      if (typeof ctx.beginPath === 'function') {
        ctx.beginPath();
        if (typeof ctx.arc === 'function') ctx.arc(p.x, p.y, r1, 0, Math.PI * 2);
        if (typeof ctx.stroke === 'function') ctx.stroke();
      }

      // Secondary echo ripple
      if (progress > 0.25) {
        const p2 = (progress - 0.25) / 0.75;
        const r2 = p2 * maxR;
        const a2 = (1 - p2) * 0.5;
        ctx.globalAlpha = a2;
        if (typeof ctx.beginPath === 'function') {
          ctx.beginPath();
          if (typeof ctx.arc === 'function') ctx.arc(p.x, p.y, r2, 0, Math.PI * 2);
          if (typeof ctx.stroke === 'function') ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // Update component display based on simulation state and circuit electrical paths
  updateSimState(pinStates) {
    if (this._updatingSimState) return;
    this._updatingSimState = true;
    try {
      this._updateSimStateInner(pinStates);
      if (typeof this._syncSubcircuitRuntimeStates === 'function') {
        this._syncSubcircuitRuntimeStates();
      }
      if (this.heatmapMode && typeof this.refreshThermalProfile === 'function') {
        this.refreshThermalProfile();
      }
    } finally {
      this._updatingSimState = false;
    }
  }

  _updateSimStateInner(pinStates) {
    const { getComponentClass } = window.ArduinoComponents;

    // Pre-update relay / SSR state so buildGraph uses latest active flag
    for (const inst of this.components) {
      if (inst.type === 'relay' || inst.type === 'ssr_8ch') {
        const CompClass = getComponentClass(inst.type);
        if (CompClass) {
          if (!inst._componentInstance || inst._componentInstance.type !== inst.type) {
            inst._componentInstance = new CompClass(inst);
          }
          inst._componentInstance.canvas = this;
          inst._componentInstance.update(this);
        }
      }
    }

    // Rebuild electrical graph with current relay states
    this.engine.buildGraph(this.components, this.wires);
    // Pre-update DAC0808 / MCP4725 / Function Generator so their output voltages are solved into downstream nets in this pass
    for (const inst of this.components) {
      if (inst.type === 'func_gen') {
        const def = window.ArduinoComponents?.COMPONENT_DEFS?.func_gen;
        if (def && typeof def.step === 'function') {
          def.step(inst, window.ArduinoSim);
        }
        continue;
      }
      if (inst.type === 'ic_dac0808' || inst.type === 'ic_mcp4725') {
        const CompClass = getComponentClass(inst.type);
        if (CompClass) {
          if (!inst._componentInstance || inst._componentInstance.type !== inst.type) {
            inst._componentInstance = new CompClass(inst);
          }
          inst._componentInstance.canvas = this;
          inst._componentInstance.update(this);
        }
      }
    }
    // Solve electrical graph
    this.engine.solve(this);

    // Check external RST / EN pin reset (falling edge to GND)
    for (const inst of this.components) {
      if (inst.type !== 'arduino_uno' && inst.type !== 'arduino_nano' && inst.type !== 'esp32_devkit_v1' && inst.type !== 'lpc2148') continue;
      const rstPinIds = inst.type === 'arduino_nano' ? ['RST1', 'RST2'] : (inst.type === 'esp32_devkit_v1' ? ['EN'] : ['RST']);
      let isGrounded = false;
      for (const rstId of rstPinIds) {
        const net = this.engine?.pinToNet?.get(`${inst.id}:${rstId}`);
        if (net && net.grounds && net.grounds.length > 0 && (net.voltage === 0 || net.voltage < 1.0)) {
          isGrounded = true;
          break;
        }
      }
      inst.runtimeState = inst.runtimeState || {};
      const wasGrounded = !!inst.runtimeState._extRstGnd;
      inst.runtimeState._extRstGnd = isGrounded;
      if (isGrounded && !wasGrounded) {
        inst.runtimeState._resetPressed = true;
        this._render();
        if (inst.runtimeState._resetReleaseTimer) clearTimeout(inst.runtimeState._resetReleaseTimer);
        inst.runtimeState._resetReleaseTimer = setTimeout(() => {
          inst.runtimeState._resetPressed = false;
          inst.runtimeState._resetReleaseTimer = null;
          this._render();
        }, 160);
        this._handleBoardResetClick(inst);
      }
    }

    // Feed back solved voltages for Arduino input pins so external signals
    // (func_gen, sensors, etc.) propagate to pinStates ← _emitPinChange ← interrupts
    const sim = window.ArduinoSim;
    if (this.engine.pinToNet) {
      const arduinoTypes = ['arduino_uno', 'arduino_nano', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'];
      for (const inst of this.components) {
        if (!arduinoTypes.includes(inst.type)) continue;
        const boardSim = this._getSimForInst(inst);
        if (!boardSim) continue;
        const maxV = (inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam' || inst.type === 'stm32f746_disco' || inst.type === 'lpc2148' || inst.type === 'pico2w' || inst.type === 'teensy41') ? 3.3 : 5.0;
        const managedEdgePins = (typeof boardSim._pumpExternalEdges === 'function' && boardSim.isRunning)
          ? boardSim._pumpExternalEdges(boardSim._lastCanvasEdgeMs ?? 0, boardSim.simTime || 0)
          : null;
        if (boardSim.isRunning) boardSim._lastCanvasEdgeMs = boardSim.simTime || 0;
        for (const [pinKey, net] of this.engine.pinToNet) {
          if (!pinKey.startsWith(inst.id + ':')) continue;
          const pinId = pinKey.slice(inst.id.length + 1);
          const pinNum = this._pinToNumber(pinId);
          if (pinNum == null) continue;
          const mode = boardSim.pinModes?.[`pin_${pinNum}`];
          if (mode !== 'INPUT' && mode !== 'INPUT_PULLUP' && mode !== 'INPUT_PULLDOWN') continue;

          const key = `pin_${pinNum}`;
          if (managedEdgePins && managedEdgePins.has(key)) continue;
          let voltage = net.voltage || 0;
          if (mode === 'INPUT_PULLUP'
            && (!net.sources || net.sources.length === 0)
            && (!net.grounds || net.grounds.length === 0)) {
            voltage = maxV;
          }
          const digitalVal = voltage >= maxV / 2 ? 1 : 0;
          const currentVal = boardSim.pinStates?.[key];
          if (currentVal > 1 && (!net.sources || net.sources.length === 0) && (!net.grounds || net.grounds.length === 0)) {
            continue;
          }
          const defaultVal = mode === 'INPUT_PULLUP' ? 1 : 0;
          if (digitalVal !== (currentVal ?? defaultVal)) {
            boardSim.setPinState(key, digitalVal);
          }
        }
      }
    }

    for (const inst of this.components) {
      // â”€â”€ Class-based component: delegate to update() â”€â”€
      const CompClass = getComponentClass(inst.type);
      if (CompClass) {
        if (!inst._componentInstance || inst._componentInstance.type !== inst.type) {
          inst._componentInstance = new CompClass(inst);
        }
        inst._componentInstance.canvas = this;
        inst._componentInstance.update(this);
        continue; // skip legacy switch/case
      }

      // â”€â”€ Legacy defComp() fallback â”€â”€
      switch (inst.type) {
        case 'led':
        case 'led_green':
        case 'led_blue':
        case 'led_yellow':
        case 'led_orange':
        case 'led_white':
          {
            // 1. Trace Anode (+) to voltage sources & series resistance
            const anodeNet = this._tracePinNet(inst.id, 'anode');
            // 2. Trace Cathode (-) to Ground paths & series resistance
            const cathodeNet = this._tracePinNet(inst.id, 'cathode');

            const hasGround = cathodeNet.grounds.length > 0;
            const bestSource = anodeNet.sources.sort((a, b) => b.voltage - a.voltage)[0] || null;

            if (!hasGround || !bestSource || bestSource.voltage <= 0) {
              // No complete circuit: missing ground or missing voltage source -> OFF
              inst.runtimeState.val = 0;
              inst.runtimeState.lit = false;
              inst.runtimeState.brightness = 0;
              inst.runtimeState.current_mA = 0;
              inst.runtimeState.overload = false;
              inst.runtimeState.blown = false;
              inst.runtimeState._warnedBlown = false;
            } else {
              // Complete circuit! Calculate total resistance (anode path + cathode path + Arduino pin resistance)
              const bestGround = cathodeNet.grounds.sort((a, b) => a.resistance - b.resistance)[0];
              const rTotal = Math.max(10, (bestSource.resistance || 0) + (bestGround.resistance || 0) + 25);
              const vSource = bestSource.voltage; // e.g. 5.0V or PWM duty cycle
              const vf = 2.0; // typical LED forward voltage drop (V)
              const rawVal = bestSource.rawVal;

              // PWM (analogWrite, value 2—254 on a digital pin): brightness follows the
              // duty cycle directly so fades are clearly visible, even below Vf.
              const isPWM = bestSource.type === 'digital' && rawVal > 1 && rawVal < 255;

              if (isPWM) {
                const frac = rawVal / 255;
                // Slight perceptual ease so the eye sees a smooth ramp
                const normBrightness = Math.max(0, Math.min(1.0, Math.pow(frac, 0.8)));
                inst.runtimeState.val = rawVal;
                inst.runtimeState.lit = normBrightness > 0.02;
                inst.runtimeState.brightness = normBrightness;
                inst.runtimeState.current_mA = vSource >= vf ? ((vSource - vf) / rTotal) * 1000 : 0;
              } else if (vSource < vf) {
                inst.runtimeState.val = 0;
                inst.runtimeState.lit = false;
                inst.runtimeState.brightness = 0;
                inst.runtimeState.current_mA = 0;
              } else {
                // Current in mA: I = (V_source - Vf) / R_total * 1000
                const i_mA = ((vSource - vf) / rTotal) * 1000;
                inst.runtimeState.current_mA = i_mA;

                // LED nominal full brightness is ~15mA (standard 220 ohm resistor gives ~12.2mA -> ~0.93)
                // Human perceptual brightness response: (I / 14mA)^0.55
                const normBrightness = Math.max(0, Math.min(1.0, Math.pow(i_mA / 14.0, 0.55)));

                inst.runtimeState.val = rawVal;
                inst.runtimeState.lit = normBrightness > 0.02;
                inst.runtimeState.brightness = normBrightness;
              }

              // â”€â”€ Overload / failure detection â”€â”€
              // A standard LED is rated for ~20 mA. Above 20 mA it's stressed (warning),
              // above 40 mA (e.g. connected straight to 5V without a resistor) it "blows".
              const iLed = inst.runtimeState.current_mA || 0;
              inst.runtimeState.overload = iLed > 20;
              inst.runtimeState.blown = iLed > 40;

              if (inst.runtimeState.blown) {
                inst.runtimeState.lit = false;
                inst.runtimeState.brightness = 0;
                inst.runtimeState.val = 0;
                if (!inst.runtimeState._warnedBlown) {
                  inst.runtimeState._warnedBlown = true;
                  if (window.OutputPanel) {
                    window.OutputPanel.log(
                      `LED (${inst.id}) is over-current (~${Math.round(iLed)} mA) without a current-limiting resistor and has blown! Add a 220Ω resistor in series.`,
                      'warn'
                    );
                  }
                }
              } else {
                inst.runtimeState._warnedBlown = false;
              }
            }
            break;
          }
        case 'bulb_12v': {
          const anodeHasWire = this.wires.some(w =>
            (w.from.instId === inst.id && w.from.pinId === 'anode') ||
            (w.to.instId === inst.id && w.to.pinId === 'anode')
          );
          const cathodeHasWire = this.wires.some(w =>
            (w.from.instId === inst.id && w.from.pinId === 'cathode') ||
            (w.to.instId === inst.id && w.to.pinId === 'cathode')
          );
          if (!anodeHasWire || !cathodeHasWire) {
            inst.runtimeState.brightness = 0;
            inst.runtimeState.blown = false;
            inst.runtimeState._warnedBlown = false;
            break;
          }

          const anodeNet = this._tracePinNet(inst.id, 'anode', ['bulb_12v']);
          const cathodeNet = this._tracePinNet(inst.id, 'cathode', ['bulb_12v']);

          // Incandescent filament is non-polar: it lights when a source sits on
          // either pin AND a ground on the opposite pin (both orientations).
          const driveFrom = (srcNet, gndNet) => {
            if (srcNet.sources.length === 0 || gndNet.grounds.length === 0) return null;
            return {
              source: srcNet.sources.slice().sort((a, b) => b.voltage - a.voltage)[0],
              ground: gndNet.grounds.slice().sort((a, b) => a.resistance - b.resistance)[0],
            };
          };
          let drive = driveFrom(anodeNet, cathodeNet);
          const reverseDrive = driveFrom(cathodeNet, anodeNet);
          if (reverseDrive && (!drive || reverseDrive.source.voltage > drive.source.voltage)) {
            drive = reverseDrive;
          }
          const bestSource = drive ? drive.source : null;
          const bestGround = drive ? drive.ground : null;
          const hasGround = !!bestGround;

          if (!hasGround || !bestSource || bestSource.voltage <= 0) {
            inst.runtimeState.brightness = 0;
            inst.runtimeState.blown = false;
            inst.runtimeState._warnedBlown = false;
          } else {
            const rTotal = Math.max(1, (bestSource.resistance || 0) + (bestGround.resistance || 0));
            const vSource = bestSource.voltage;

            // 12V incandescent: brightness scales linearly with voltage up to 12V
            const normBrightness = Math.max(0, Math.min(1.0, vSource / 12.0));
            inst.runtimeState.brightness = normBrightness;

            // Blow if voltage exceeds 16V (over-voltage)
            if (vSource > 16) {
              inst.runtimeState.blown = true;
              inst.runtimeState.brightness = 0;
              if (!inst.runtimeState._warnedBlown) {
                inst.runtimeState._warnedBlown = true;
                if (window.OutputPanel) {
                  window.OutputPanel.log(
                    `12V Bulb (${inst.id}) has blown! Applied voltage: ${vSource.toFixed(1)}V exceeds maximum rating.`,
                    'warn'
                  );
                }
              }
            } else {
              inst.runtimeState.blown = false;
              inst.runtimeState._warnedBlown = false;
            }
          }
          break;
        }
        case 'rgb_led': {
          // Cathode must be connected to GND
          const cathodeNet = this._tracePinNet(inst.id, 'gnd');
          const hasGround = cathodeNet.grounds.length > 0;

          if (!hasGround) {
            inst.runtimeState.red = 0;
            inst.runtimeState.green = 0;
            inst.runtimeState.blue = 0;
            inst.runtimeState.r = 0;
            inst.runtimeState.g = 0;
            inst.runtimeState.b = 0;
          } else {
            const bestGround = cathodeNet.grounds.sort((a, b) => a.resistance - b.resistance)[0];
            const gndR = bestGround.resistance || 0;

            const traceChannel = (pinId, vf) => {
              const net = this._tracePinNet(inst.id, pinId);
              const source = net.sources.sort((a, b) => b.voltage - a.voltage)[0] || null;
              if (!source || source.voltage < vf) return 0;
              const rTotal = Math.max(10, (source.resistance || 0) + gndR + 25);
              const i_mA = ((source.voltage - vf) / rTotal) * 1000;
              const norm = Math.max(0, Math.min(1.0, Math.pow(i_mA / 14.0, 0.55)));
              return Math.round(norm * 255);
            };

            inst.runtimeState.r = traceChannel('red', 1.8);
            inst.runtimeState.g = traceChannel('green', 2.2);
            inst.runtimeState.b = traceChannel('blue', 2.8);
            inst.runtimeState.red = inst.runtimeState.r;
            inst.runtimeState.green = inst.runtimeState.g;
            inst.runtimeState.blue = inst.runtimeState.b;
          }
          break;
        }
        case 'bench_power_supply': {
          const bsPowered = Boolean(inst.runtimeState?.powered ?? inst.props?.powered ?? 1);
          const bsOutOn = bsPowered && Boolean(inst.runtimeState?.outputEnabled ?? inst.props?.outputEnabled ?? 1);
          const vSet = Number(inst.runtimeState?.voltageSet ?? inst.props?.voltageSet ?? 12.0);
          const iLim = Number(inst.runtimeState?.currentLimit ?? inst.props?.currentLimit ?? 2.5);

          inst.runtimeState.actualCurrentPos = 0;
          inst.runtimeState.actualCurrentNeg = 0;
          inst.runtimeState.actualCurrent5V = 0;
          inst.runtimeState.mode = 'CV';

          if (bsOutOn && vSet > 0) {
            const posNet = this._tracePinNet(inst.id, 'POS');
            const posGrounds = posNet.grounds;
            const posSources = posNet.sources;

            if (posGrounds.length > 0) {
              let invRSum = 0;
              for (const g of posGrounds) {
                const r = Math.max(0.1, g.resistance || 0.1);
                invRSum += 1 / r;
              }
              const loadR = invRSum > 0 ? 1 / invRSum : 999999;
              let iAct = vSet / Math.max(0.1, loadR);
              if (iAct > iLim) { iAct = iLim; inst.runtimeState.mode = 'CC'; }
              inst.runtimeState.actualCurrentPos = Math.round(iAct * 1000) / 1000;
            } else if (posSources.length <= 1) {
              inst.runtimeState.actualCurrentPos = 0;
            }

            const negNet = this._tracePinNet(inst.id, 'NEG');
            const negGrounds = negNet.grounds;
            const negSources = negNet.sources;

            if (negGrounds.length > 0) {
              let invRSumN = 0;
              for (const g of negGrounds) {
                const r = Math.max(0.1, g.resistance || 0.1);
                invRSumN += 1 / r;
              }
              const loadRN = invRSumN > 0 ? 1 / invRSumN : 999999;
              let iActN = vSet / Math.max(0.1, loadRN);
              if (iActN > iLim) { iActN = iLim; inst.runtimeState.mode = 'CC'; }
              inst.runtimeState.actualCurrentNeg = Math.round(iActN * 1000) / 1000;
            } else if (negSources.length <= 1) {
              inst.runtimeState.actualCurrentNeg = 0;
            }
          }

          if (bsPowered) {
            const vcc5vNet = this._tracePinNet(inst.id, 'VCC_5V');
            const gnd5vNet = this._tracePinNet(inst.id, 'GND_5V');
            const gnd5vGrounds = gnd5vNet.grounds;
            const gnd5vSources = gnd5vNet.sources;

            if (gnd5vGrounds.length > 0) {
              let invRSum5V = 0;
              for (const g of gnd5vGrounds) {
                const r = Math.max(0.1, g.resistance || 0.1);
                invRSum5V += 1 / r;
              }
              const loadR5V = invRSum5V > 0 ? 1 / invRSum5V : 999999;
              let iAct5V = 5.0 / Math.max(0.1, loadR5V);
              if (iAct5V > 5.0) iAct5V = 5.0;
              inst.runtimeState.actualCurrent5V = Math.round(iAct5V * 1000) / 1000;
            } else if (gnd5vSources.length <= 1) {
              inst.runtimeState.actualCurrent5V = 0;
            }
          }
          break;
        }
        case 'mb102_power': {
          const mbPowered = Boolean(inst.runtimeState?.powered ?? inst.props?.powered ?? 1);
          inst.runtimeState = inst.runtimeState || {};
          if (!mbPowered) {
            inst.runtimeState.actualCurrent_mA = 0;
            inst.runtimeState.iTop_mA = 0;
            inst.runtimeState.iBot_mA = 0;
            inst.runtimeState.iAux_mA = 0;
            inst.runtimeState.overload = false;
            inst.runtimeState.mode = 'OFF';
            break;
          }

          const topV = String(inst.runtimeState?.topVoltage ?? inst.props?.topVoltage ?? '5V');
          const botV = String(inst.runtimeState?.bottomVoltage ?? inst.props?.bottomVoltage ?? '3.3V');
          const voltageMap = { '5V': 5.0, '3.3V': 3.3, 'OFF': 0 };

          let totalCurrentA = 0;
          let iTopA = 0;
          let iBotA = 0;
          let iAuxA = 0;

          // Top rail current draw
          if (voltageMap[topV] > 0) {
            const net = this._tracePinNet(inst.id, 'vcc_t');
            if (net.grounds.length > 0) {
              let invRSum = 0;
              for (const g of net.grounds) {
                invRSum += 1 / Math.max(0.1, g.resistance || 0.1);
              }
              const loadR = invRSum > 0 ? 1 / invRSum : 999999;
              iTopA = voltageMap[topV] / Math.max(0.1, loadR);
              totalCurrentA += iTopA;
            }
          }

          // Bottom rail current draw
          if (voltageMap[botV] > 0) {
            const net = this._tracePinNet(inst.id, 'vcc_b');
            if (net.grounds.length > 0) {
              let invRSum = 0;
              for (const g of net.grounds) {
                invRSum += 1 / Math.max(0.1, g.resistance || 0.1);
              }
              const loadR = invRSum > 0 ? 1 / invRSum : 999999;
              iBotA = voltageMap[botV] / Math.max(0.1, loadR);
              totalCurrentA += iBotA;
            }
          }

          // Aux 5V current draw
          const netAux5 = this._tracePinNet(inst.id, 'aux_5v');
          if (netAux5.grounds.length > 0) {
            let invRSum = 0;
            for (const g of netAux5.grounds) {
              invRSum += 1 / Math.max(0.1, g.resistance || 0.1);
            }
            const loadR = invRSum > 0 ? 1 / invRSum : 999999;
            const iAux5 = 5.0 / Math.max(0.1, loadR);
            iAuxA += iAux5;
            totalCurrentA += iAux5;
          }

          // Aux 3.3V current draw
          const netAux3 = this._tracePinNet(inst.id, 'aux_3v3');
          if (netAux3.grounds.length > 0) {
            let invRSum = 0;
            for (const g of netAux3.grounds) {
              invRSum += 1 / Math.max(0.1, g.resistance || 0.1);
            }
            const loadR = invRSum > 0 ? 1 / invRSum : 999999;
            const iAux3 = 3.3 / Math.max(0.1, loadR);
            iAuxA += iAux3;
            totalCurrentA += iAux3;
          }

          const totalCurrent_mA = totalCurrentA * 1000;
          const isOverload = totalCurrent_mA > 800;
          inst.runtimeState.overload = isOverload;
          inst.runtimeState.mode = isOverload ? 'OVERLOAD' : 'CV';
          inst.runtimeState.actualCurrent_mA = Math.round(totalCurrent_mA * 10) / 10;
          inst.runtimeState.iTop_mA = Math.round(iTopA * 1000 * 10) / 10;
          inst.runtimeState.iBot_mA = Math.round(iBotA * 1000 * 10) / 10;
          inst.runtimeState.iAux_mA = Math.round(iAuxA * 1000 * 10) / 10;
          break;
        }
        case 'tm1637': {
          const hasVccWire = this.wires.some(w =>
            (w.from && w.from.instId === inst.id && w.from.pinId === 'VCC') ||
            (w.to && w.to.instId === inst.id && w.to.pinId === 'VCC')
          );
          const hasGndWire = this.wires.some(w =>
            (w.from && w.from.instId === inst.id && w.from.pinId === 'GND') ||
            (w.to && w.to.instId === inst.id && w.to.pinId === 'GND')
          );
          let powered = false;
          if (hasVccWire && hasGndWire) {
            const vccNet = this._tracePinNet(inst.id, 'VCC');
            const gndNet = this._tracePinNet(inst.id, 'GND');
            const hasVcc = vccNet.sources && vccNet.sources.some(s => s.voltage >= 2.0);
            const hasGnd = gndNet.grounds && gndNet.grounds.length > 0;
            powered = Boolean(hasVcc && hasGnd);
          }
          if (!inst.runtimeState) inst.runtimeState = {};
          inst.runtimeState.powered = powered;
          if (!powered) {
            inst.runtimeState.digits = [0, 0, 0, 0];
            inst.runtimeState.colon = 0;
          }
          break;
        }
        case 'seg7': {
          const segPins = ['segA', 'segB', 'segC', 'segD', 'segE', 'segF', 'segG', 'dp'];
          const segKeys = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'DP'];
          const commonAnode = !!inst.props.commonAnode;
          // Real display: COM must complete the circuit — common-cathode needs a
          // path to ground, common-anode to a supply. If COM isn't wired at all
          // we assume it's hooked up, so simple demo circuits keep working.
          const comWired = this.wires.some(w =>
            (w.from.instId === inst.id && w.from.pinId === 'com') ||
            (w.to.instId === inst.id && w.to.pinId === 'com'));
          let powered = true;
          if (comWired) {
            const comNet = this._tracePinNet(inst.id, 'com');
            powered = commonAnode ? comNet.sources.length > 0 : comNet.grounds.length > 0;
          }
          const segSim = this._getSimForInst(inst);
          const segments = {};
          segPins.forEach((pinId, i) => {
            let bright = 0;
            const pinNum = this._getConnectedPinNum(inst.id, pinId);
            if (powered && pinNum !== null && segSim && segSim.pinStates) {
              const raw = segSim.pinStates[`pin_${pinNum}`];
              const mode = segSim.pinModes ? segSim.pinModes[`pin_${pinNum}`] : undefined;
              const isInput = mode === 'INPUT' || mode === 'INPUT_PULLUP';
              if (raw !== undefined && raw !== null) {
                if (commonAnode) {
                  // Common anode: segment lights when its pin SINKS (LOW). A
                  // high-Z input can't sink current, so it stays dark even
                  // though canvas feedback may have written a 0 into the pin.
                  if (!isInput) bright = raw === 0 ? 1 : (raw <= 1 ? 0 : 1 - Math.min(raw / 255, 1));
                } else if (raw > 0) {
                  // Common cathode: lit when the pin SOURCES voltage. raw 1 =
                  // digital HIGH (full), 2..255 = PWM duty -> brightness.
                  bright = raw <= 1 ? 1 : Math.min(raw / 255, 1);
                }
              }
            } else if (powered && pinNum === null && segSim && typeof segSim.getPinVoltage === 'function'
              && this.wires.some(w =>
                (w.from.instId === inst.id && w.from.pinId === pinId) ||
                (w.to.instId === inst.id && w.to.pinId === pinId))) {
              // No Arduino pin on this net — resolve the far end (IC output,
              // sensor, power rail) through the wire-graph voltage walk and
              // map 0–5 V onto the 0–255 raw scale used above.
              const volts = Number(segSim.getPinVoltage(inst, pinId)) || 0;
              const raw = Math.max(0, Math.min(255, Math.round(volts * 51)));
              if (commonAnode) bright = raw === 0 ? 1 : 1 - Math.min(raw / 255, 1);
              else if (raw > 0) bright = Math.min(raw / 255, 1);
            }
            segments[segKeys[i]] = bright;
          });
          inst.runtimeState.segments = segments;
          break;
        }
        case 'multi_led_array': {
          inst.runtimeState = inst.runtimeState || {};
          const ledSim = this._getSimForInst(inst);
          const gndWired = this.wires.some(w =>
            (w.from.instId === inst.id && w.from.pinId === 'gnd') ||
            (w.to.instId === inst.id && w.to.pinId === 'gnd'));
          let powered = true;
          if (gndWired) {
            const gndNet = this._tracePinNet(inst.id, 'gnd');
            powered = gndNet.grounds.length > 0;
          }
          const ledPins = ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8'];
          for (const pinId of ledPins) {
            let val = 0;
            if (powered) {
              const pinNum = this._getConnectedPinNum(inst.id, pinId);
              if (pinNum !== null && ledSim && ledSim.pinStates) {
                const raw = ledSim.pinStates[`pin_${pinNum}`];
                const mode = ledSim.pinModes ? ledSim.pinModes[`pin_${pinNum}`] : undefined;
                const isInput = mode === 'INPUT' || mode === 'INPUT_PULLUP';
                if (!isInput && raw > 0) {
                  val = raw <= 1 ? 255 : Math.min(255, Number(raw) || 0);
                }
              } else {
                const net = this._tracePinNet(inst.id, pinId);
                const bestSource = net.sources.sort((a, b) => b.voltage - a.voltage)[0] || null;
                if (bestSource && bestSource.voltage >= 1.8) {
                  val = bestSource.rawVal > 1
                    ? Math.min(255, bestSource.rawVal)
                    : Math.min(255, Math.round((bestSource.voltage / 5.0) * 255));
                }
              }
            }
            inst.runtimeState[pinId] = val;
          }
          break;
        }
        case 'potentiometer': {
          const val = inst.runtimeState.value !== undefined ? inst.runtimeState.value : (inst.props.value || 512);
          const maxVal = Math.max(1, Number(inst.props.maxValue) || 1023);
          const ratio = Math.max(0, Math.min(1, val / maxVal));

          const rawRes = Number(inst.props?.resistance ?? inst.props?.value_res ?? 10000);
          const unitMult = inst.props?.unit === 'MΩ' ? 1e6 : (inst.props?.unit === 'kΩ' ? 1e3 : 1);
          const rTotal = Math.max(1, rawRes * (inst.props?.unit ? unitMult : (rawRes < 100 ? 1e3 : 1)));
          const r1W = Math.max(0.01, (1 - ratio) * rTotal);
          const rW2 = Math.max(0.01, ratio * rTotal);

          inst.runtimeState.r_total = rTotal;
          inst.runtimeState.r_1w = r1W;
          inst.runtimeState.r_w2 = rW2;
          inst.runtimeState.ratio = ratio;

          const wiperPin = this._getConnectedPinNum(inst.id, 'wiper')
            ?? this._getConnectedPinNum(inst.id, 'p2')
            ?? this._getConnectedPinNum(inst.id, 'out')
            ?? this._getConnectedPinNum(inst.id, 'w');

          let vWiper = null;
          if (this.engine) {
            vWiper = this.engine.getVoltageAtPin(inst.id, 'wiper')
              ?? this.engine.getVoltageAtPin(inst.id, 'p2')
              ?? this.engine.getVoltageAtPin(inst.id, 'out')
              ?? this.engine.getVoltageAtPin(inst.id, 'w');
          }

          if (vWiper != null) {
            inst.runtimeState.voltage = vWiper;
            const adcVal = Math.max(0, Math.min(1023, Math.round((vWiper / 5.0) * 1023)));
            inst.runtimeState.wiper = adcVal;
            if (wiperPin !== null && window.ArduinoSim && window.ArduinoSim.pinStates) {
              window.ArduinoSim.pinStates[`pin_${wiperPin}`] = adcVal;
            }
          } else {
            const vccNet = this._tracePinNet(inst.id, 'vcc');
            const gndNet = this._tracePinNet(inst.id, 'gnd');
            const hasGnd = gndNet.grounds.length > 0;
            if (vccNet.sources.length > 0 && hasGnd) {
              const src = vccNet.sources[0];
              const outVoltage = src.voltage * ratio;
              const adcVal = Math.round((outVoltage / 5.0) * 1023);
              inst.runtimeState.voltage = outVoltage;
              inst.runtimeState.wiper = adcVal;
              if (wiperPin !== null && window.ArduinoSim && window.ArduinoSim.pinStates) {
                window.ArduinoSim.pinStates[`pin_${wiperPin}`] = adcVal;
              }
            }
          }
          break;
        }
        case 'push_button': {
          const btnSim = this._getSimForInst(inst);
          const pressed = inst.runtimeState.pressed;
          const p1 = this._getConnectedPinNum(inst.id, 'p1');
          const p3 = this._getConnectedPinNum(inst.id, 'p3');
          if (p1 !== null && btnSim) {
            const newVal = pressed ? 0 : 1;
            const curVal = btnSim.pinStates ? (btnSim.pinStates[`pin_${p1}`] ?? (btnSim.pinModes?.[`pin_${p1}`] === 'INPUT_PULLUP' ? 1 : 0)) : 0;
            if (curVal !== newVal) btnSim.setPinState(`pin_${p1}`, newVal);
          }
          break;
        }
        case 'servo': {
          if (inst.runtimeState._servoDriven) break;
          const srvSim = this._getSimForInst(inst);
          const sigPin = this._getConnectedPinNum(inst.id, 'signal');
          let pwm = 0;
          if (sigPin !== null && srvSim && srvSim.pinStates) {
            pwm = srvSim.pinStates[`pin_${sigPin}`] || 0;
          }
          inst.runtimeState.angle = Math.round((pwm / 255) * 180);
          break;
        }
        case 'servo_continuous': {
          const srvSim = this._getSimForInst(inst);
          const sigPin = this._getConnectedPinNum(inst.id, 'signal');
          let pwm = 0;
          if (sigPin !== null && srvSim && srvSim.pinStates) {
            pwm = srvSim.pinStates[`pin_${sigPin}`] || 0;
          }
          const center = 127;
          const speed = Math.max(-100, Math.min(100, Math.round(((pwm - center) / center) * 100)));
          inst.runtimeState.speed = speed;
          break;
        }
        case 'dip_switch': {
          const dipSim = this._getSimForInst(inst);
          if (!dipSim || !dipSim.pinStates) break;
          const switches = inst.runtimeState?.switches ?? inst.props.switches ?? 0;
          for (let i = 0; i < 8; i++) {
            const pinNum = this._getConnectedPinNum(inst.id, String(i + 1));
            if (pinNum !== null) {
              dipSim.pinStates[`pin_${pinNum}`] = (switches >> i) & 1 ? 1 : 0;
            }
          }
          break;
        }
        case 'rotary_encoder': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const position = inst.runtimeState?.position ?? inst.props.position ?? 0;
          const pressed = inst.runtimeState?.pressed ?? inst.props.pressed ?? false;
          const aPin = this._getConnectedPinNum(inst.id, 'A');
          const bPin = this._getConnectedPinNum(inst.id, 'B');
          const swPin = this._getConnectedPinNum(inst.id, 'SW');
          if (aPin !== null) sim.pinStates[`pin_${aPin}`] = Math.abs(position) % 2;
          if (bPin !== null) sim.pinStates[`pin_${bPin}`] = Math.abs(Math.floor(position / 2)) % 2;
          if (swPin !== null) sim.pinStates[`pin_${swPin}`] = pressed ? 0 : 1;
          break;
        }
        case 'relay': {
          const sigPin = this._getConnectedPinNum(inst.id, 'sig');
          const sigOn = sigPin !== null && window.ArduinoSim && window.ArduinoSim.pinStates
            ? !!window.ArduinoSim.pinStates[`pin_${sigPin}`] : false;
          const wasActive = inst.runtimeState.active;
          inst.runtimeState.active = sigOn;
          // Tick sound on state change
          if (wasActive !== undefined && wasActive !== sigOn) {
            try {
              const ctx = new (window.AudioContext || window.webkitAudioContext)();
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = 'square';
              osc.frequency.value = 1200;
              gain.gain.value = 0.15;
              gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start();
              osc.stop(ctx.currentTime + 0.05);
            } catch (e) { }
          }
          break;
        }
        case 'dc_motor': {
          const sim = window.ArduinoSim;
          const simRunning = !!(sim && sim.isRunning !== false && sim.pinStates);
          let speed = 0;
          let driveSource = 'none';

          // 1. Try Arduino / PLC pin
          if (simRunning) {
            const inPin = this._getConnectedPinNum(inst.id, 'in');
            if (inPin !== null) {
              const key = `pin_${inPin}`;
              const raw = Number(sim.pinStates[key] || 0);
              if (raw > 0) {
                speed = (raw === 1 && sim.pinModes?.[key] !== 'PWM') ? 1 : Math.min(1, raw / 255);
                driveSource = 'sim';
              }
            }
          }

          // 2. Try L298N motor driver output (preserving direction)
          if (speed === 0 && simRunning) {
            const target = this._getWireTarget(inst.id, 'in');
            if (target && target.inst.type === 'l298n') {
              const l298 = target.inst;
              const pinId = target.pinId;
              if (pinId === 'OUT1') speed = Number(l298.runtimeState?.motorA || 0);
              else if (pinId === 'OUT2') speed = -Number(l298.runtimeState?.motorA || 0);
              else if (pinId === 'OUT3') speed = Number(l298.runtimeState?.motorB || 0);
              else if (pinId === 'OUT4') speed = -Number(l298.runtimeState?.motorB || 0);
              if (speed !== 0) driveSource = 'l298n';
            }
          }

          // 3. Direct DC power (bench supply, power_5v, battery, etc.)
          if (speed === 0) {
            const inNet = this._tracePinNet(inst.id, 'in');
            const gndNet = this._tracePinNet(inst.id, 'gnd');
            const hasGnd = gndNet.grounds.length > 0;
            if (hasGnd && inNet.sources.length > 0) {
              const bestSource = inNet.sources.sort((a, b) => b.voltage - a.voltage)[0];
              if (bestSource && bestSource.voltage > 0) {
                speed = Math.min(1, bestSource.voltage / 12);
                driveSource = 'power';
              }
            }
          }

          inst.runtimeState.speed = Math.max(-1, Math.min(1, speed));
          inst.runtimeState.rpm = Math.round(Math.abs(inst.runtimeState.speed) * 3000);
          inst.runtimeState._driveSource = driveSource;
          break;
        }
        case 'l298n': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const readPin = (pid) => {
            const pn = this._getConnectedPinNum(inst.id, pid);
            return pn !== null ? (sim.pinStates[`pin_${pn}`] || 0) : 0;
          };
          const in1 = readPin('IN1'), in2 = readPin('IN2');
          const in3 = readPin('IN3'), in4 = readPin('IN4');
          const ena = readPin('ENA'), enb = readPin('ENB');
          let motorA = 0;
          if (in1 && !in2) motorA = ena / 255;
          else if (!in1 && in2) motorA = -(ena / 255);
          let motorB = 0;
          if (in3 && !in4) motorB = enb / 255;
          else if (!in3 && in4) motorB = -(enb / 255);
          inst.runtimeState.motorA = motorA;
          inst.runtimeState.motorB = motorB;
          break;
        }
        case 'ldr': {
          const aPin = this._getConnectedPinNum(inst.id, 'a');
          if (aPin !== null) {
            const val = inst.runtimeState.light !== undefined ? inst.runtimeState.light : (inst.props.light || 512);
            if (window.ArduinoSim && window.ArduinoSim.pinStates) {
              window.ArduinoSim.pinStates[`pin_${aPin}`] = val;
            }
          }
          break;
        }
        case 'soil_moisture': {
          const moisture = Math.max(0, Math.min(100, Number(inst.runtimeState.moisture ?? inst.props?.moisture ?? 42)));
          const dryThreshold = Math.max(5, Math.min(95, Number(inst.runtimeState.dryThreshold ?? inst.props?.dryThreshold ?? 30)));
          const adcVal = Math.max(0, Math.min(1023, Math.round(850 - (moisture / 100) * 570)));
          const dryAlert = moisture < dryThreshold ? 1 : 0;
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const aPin = this._getConnectedPinNum(inst.id, 'aout');
            const dPin = this._getConnectedPinNum(inst.id, 'dout');
            if (aPin !== null) window.ArduinoSim.pinStates[`pin_${aPin}`] = adcVal;
            if (dPin !== null) window.ArduinoSim.pinStates[`pin_${dPin}`] = dryAlert;
          }
          break;
        }
        case 'tds_sensor': {
          const tds = Math.max(0, Math.min(2000, Number(inst.runtimeState.tds ?? inst.props?.tds ?? 280)));
          const waterTemp = Math.max(0, Math.min(50, Number(inst.runtimeState.waterTemp ?? inst.props?.waterTemp ?? 25)));
          const adcVal = this._tdsToAdc(tds, waterTemp, inst.id, 'aout');
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const aPin = this._getConnectedPinNum(inst.id, 'aout');
            if (aPin !== null) window.ArduinoSim.pinStates[`pin_${aPin}`] = adcVal;
          }
          break;
        }
        case 'sound_sensor': {
          const soundLevel = Math.max(0, Math.min(1023, Number(inst.runtimeState.soundLevel ?? inst.props?.soundLevel ?? 320)));
          const threshold = Math.max(0, Math.min(1023, Number(inst.runtimeState.threshold ?? inst.props?.threshold ?? 550)));
          const triggered = soundLevel >= threshold ? 1 : 0;
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const aPin = this._getConnectedPinNum(inst.id, 'A0');
            const dPin = this._getConnectedPinNum(inst.id, 'D0');
            if (aPin !== null) window.ArduinoSim.pinStates[`pin_${aPin}`] = Math.round(soundLevel);
            if (dPin !== null) window.ArduinoSim.pinStates[`pin_${dPin}`] = triggered;
          }
          break;
        }
        case 'hall_sensor': {
          const gauss = Number(inst.runtimeState.gauss ?? inst.props?.gauss ?? 0);
          const threshold = Number(inst.runtimeState.threshold ?? inst.props?.threshold ?? 120);
          const magnetFlag = Boolean(inst.runtimeState.magnet ?? inst.props?.magnet ?? 0);
          const detected = (magnetFlag || Math.abs(gauss) >= threshold) ? 1 : 0;
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const dPin = this._getConnectedPinNum(inst.id, 'DO');
            if (dPin !== null) window.ArduinoSim.pinStates[`pin_${dPin}`] = detected;
          }
          break;
        }
        case 'ttp223_touch': {
          const touched = Boolean(inst.runtimeState.touched ?? inst.props?.touched ?? 0) ? 1 : 0;
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const dPin = this._getConnectedPinNum(inst.id, 'SIG');
            if (dPin !== null) window.ArduinoSim.pinStates[`pin_${dPin}`] = touched;
          }
          break;
        }
        case 'acs712': {
          const circI = this._measureShuntCurrent(inst, 'IP+', 'IP-', 0.002);
          const hasIpWires = (this.wires || []).some(w =>
            (w.from?.instId === inst.id && (w.from.pinId === 'IP+' || w.from.pinId === 'IP-')) ||
            (w.to?.instId === inst.id && (w.to.pinId === 'IP+' || w.to.pinId === 'IP-'))
          );
          if (hasIpWires && Math.abs(circI) > 1e-4) {
            inst.runtimeState.measuredCurrentA = circI;
            inst.runtimeState.current_mA = Math.abs(circI) * 1000;
          } else {
            delete inst.runtimeState.measuredCurrentA;
            inst.runtimeState.current_mA = Math.abs(Number(inst.runtimeState.currentA ?? inst.props?.currentA ?? 0)) * 1000;
          }
          const adcVal = this._acs712ToAdc(inst);
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const aPin = this._getConnectedPinNum(inst.id, 'OUT');
            if (aPin !== null) window.ArduinoSim.pinStates[`pin_${aPin}`] = adcVal;
          }
          break;
        }
        case 'vibration_sensor': {
          const vib = Math.max(0, Math.min(100, Number(inst.runtimeState.vibration ?? inst.props?.vibration ?? 0)));
          const thresh = Math.max(5, Math.min(95, Number(inst.runtimeState.threshold ?? inst.props?.threshold ?? 40)));
          const active = vib >= thresh ? 1 : 0;
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const dPin = this._getConnectedPinNum(inst.id, 'DO');
            if (dPin !== null) window.ArduinoSim.pinStates[`pin_${dPin}`] = active;
          }
          break;
        }
        case 'pir': {
          const outPin = this._getConnectedPinNum(inst.id, 'out');
          if (outPin !== null && window.ArduinoSim && window.ArduinoSim.pinStates) {
            const motion = inst.runtimeState.motion !== undefined ? !!inst.runtimeState.motion : !!(inst.props.motion || 0);
            window.ArduinoSim.pinStates[`pin_${outPin}`] = motion ? 1 : 0;
          }
          break;
        }
        case 'joystick': {
          if (window.ArduinoSim && window.ArduinoSim.pinStates) {
            const xPin = this._getConnectedPinNum(inst.id, 'x');
            const yPin = this._getConnectedPinNum(inst.id, 'y');
            const swPin = this._getConnectedPinNum(inst.id, 'sw');
            const xv = inst.runtimeState.x !== undefined ? inst.runtimeState.x : (inst.props.x || 512);
            const yv = inst.runtimeState.y !== undefined ? inst.runtimeState.y : (inst.props.y || 512);
            const swPressed = inst.runtimeState.sw !== undefined ? !!inst.runtimeState.sw : !!(inst.props.sw || 0);
            if (xPin !== null) window.ArduinoSim.pinStates[`pin_${xPin}`] = xv;
            if (yPin !== null) window.ArduinoSim.pinStates[`pin_${yPin}`] = yv;
            if (swPin !== null) window.ArduinoSim.pinStates[`pin_${swPin}`] = swPressed ? 0 : 1; // INPUT_PULLUP
          }
          break;
        }

        case 'ic_555':
          this._updateIc555(inst);
          break;

        case 'ic_74hc00': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const gates = [['A1', 'B1', 'Y1'], ['A2', 'B2', 'Y2'], ['A3', 'B3', 'Y3'], ['A4', 'B4', 'Y4']];
          for (const [a, b, y] of gates) {
            const outVal = (read(a) & read(b)) ? 0 : 1;
            inst.runtimeState[y] = outVal ? 255 : 0;
            const pn = this._getConnectedPinNum(inst.id, y);
            if (pn !== null) ps[`pin_${pn}`] = outVal ? 255 : 0;
          }
          break;
        }

        case 'ic_74hc04': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const gates = [
            ['A1', 'Y1'], ['A2', 'Y2'], ['A3', 'Y3'], ['A4', 'Y4'], ['A5', 'Y5'], ['A6', 'Y6']
          ];
          for (const [a, y] of gates) {
            const outVal = read(a) ? 0 : 1;
            inst.runtimeState[y] = outVal ? 255 : 0;
            const pn = this._getConnectedPinNum(inst.id, y);
            if (pn !== null) ps[`pin_${pn}`] = outVal ? 255 : 0;
          }
          break;
        }

        case 'ic_74hc08': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const gates = [['A1', 'B1', 'Y1'], ['A2', 'B2', 'Y2'], ['A3', 'B3', 'Y3'], ['A4', 'B4', 'Y4']];
          for (const [a, b, y] of gates) {
            const outVal = read(a) & read(b);
            inst.runtimeState[y] = outVal ? 255 : 0;
            const pn = this._getConnectedPinNum(inst.id, y);
            if (pn !== null) ps[`pin_${pn}`] = outVal ? 255 : 0;
          }
          break;
        }

        case 'ic_74hc32': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const gates = [['A1', 'B1', 'Y1'], ['A2', 'B2', 'Y2'], ['A3', 'B3', 'Y3'], ['A4', 'B4', 'Y4']];
          for (const [a, b, y] of gates) {
            const outVal = read(a) | read(b);
            inst.runtimeState[y] = outVal ? 255 : 0;
            const pn = this._getConnectedPinNum(inst.id, y);
            if (pn !== null) ps[`pin_${pn}`] = outVal ? 255 : 0;
          }
          break;
        }

        case 'ic_74hc595': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val ? 255 : 0;
          };

          if (inst.runtimeState._shiftReg === undefined) inst.runtimeState._shiftReg = 0;
          if (inst.runtimeState._latchReg === undefined) inst.runtimeState._latchReg = 0;
          if (inst.runtimeState._lastSRCLK === undefined) inst.runtimeState._lastSRCLK = 0;
          if (inst.runtimeState._lastRCLK === undefined) inst.runtimeState._lastRCLK = 0;

          const srclk = read('SRCLK');
          const rclk = read('RCLK');
          const oe = read('OE');
          const srclr = read('SRCLR');

          if (srclr === 0) {
            inst.runtimeState._shiftReg = 0;
            inst.runtimeState._lastSRCLK = srclk;
            inst.runtimeState._lastRCLK = rclk;
            break;
          }

          if (srclk === 1 && inst.runtimeState._lastSRCLK === 0) {
            const ser = read('SER');
            inst.runtimeState._shiftReg = ((inst.runtimeState._shiftReg << 1) | ser) & 0xFF;
          }
          inst.runtimeState._lastSRCLK = srclk;

          if (rclk === 1 && inst.runtimeState._lastRCLK === 0) {
            inst.runtimeState._latchReg = inst.runtimeState._shiftReg;
          }
          inst.runtimeState._lastRCLK = rclk;

          const outputActive = oe === 0;
          const output = outputActive ? inst.runtimeState._latchReg : 0;
          inst.runtimeState.bits = output;

          ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'].forEach((pinId, i) => {
            const bitVal = (output >> i) & 1;
            inst.runtimeState[pinId] = bitVal ? 255 : 0;
            write(pinId, bitVal);
          });
          const q7nVal = (inst.runtimeState._shiftReg >> 7) & 1;
          inst.runtimeState.QHn = q7nVal ? 255 : 0;
          write('QHn', q7nVal);
          break;
        }

        case 'ic_74hc138': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val ? 255 : 0;
          };

          const a0 = read('A0');
          const a1 = read('A1');
          const a2 = read('A2');
          const g1 = read('G1');
          const g2a = read('G2A');
          const g2b = read('G2B');

          const enabled = g1 === 1 && g2a === 0 && g2b === 0;
          const addr = (a2 << 2) | (a1 << 1) | a0;

          for (let i = 0; i < 8; i++) {
            const outVal = (enabled && i === addr) ? 0 : 1;
            inst.runtimeState[`Y${i}`] = outVal ? 255 : 0;
            write(`Y${i}`, outVal);
          }
          inst.runtimeState.activeOutput = enabled ? addr : -1;
          break;
        }

        case 'ic_74hc245': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const readVal = (id) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            return pn !== null ? (ps[`pin_${pn}`] || 0) : 0;
          };
          const writeVal = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val;
          };

          const dir = read('DIR');
          const oe = read('OE');

          inst.runtimeState.direction = dir;

          if (oe === 1) {
            for (let i = 1; i <= 8; i++) {
              inst.runtimeState[`A${i}`] = 0;
              inst.runtimeState[`B${i}`] = 0;
              writeVal(`A${i}`, 0);
              writeVal(`B${i}`, 0);
            }
          } else if (dir === 1) {
            for (let i = 1; i <= 8; i++) {
              const val = readVal(`A${i}`);
              inst.runtimeState[`B${i}`] = val;
              writeVal(`B${i}`, val);
            }
          } else {
            for (let i = 1; i <= 8; i++) {
              const val = readVal(`B${i}`);
              inst.runtimeState[`A${i}`] = val;
              writeVal(`A${i}`, val);
            }
          }
          break;
        }

        case 'ic_74hc74': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val ? 255 : 0;
          };
          // Initialize edge detectors
          if (inst.runtimeState._lastCLK1 === undefined) inst.runtimeState._lastCLK1 = 0;
          if (inst.runtimeState._lastCLK2 === undefined) inst.runtimeState._lastCLK2 = 0;
          if (inst.runtimeState.Q1 === undefined) inst.runtimeState.Q1 = 0;
          if (inst.runtimeState.Q2 === undefined) inst.runtimeState.Q2 = 0;
          // Flip-flop 1: CLR1, PRE1 are active-LOW
          const clr1 = read('CLR1');
          const pre1 = read('PRE1');
          const clk1 = read('CLK1');
          const d1 = read('D1');
          if (clr1 === 0) {
            inst.runtimeState.Q1 = 0;
          } else if (pre1 === 0) {
            inst.runtimeState.Q1 = 1;
          } else if (clk1 === 1 && inst.runtimeState._lastCLK1 === 0) {
            inst.runtimeState.Q1 = d1;
          }
          inst.runtimeState._lastCLK1 = clk1;
          write('Q1', inst.runtimeState.Q1);
          write('Q1n', inst.runtimeState.Q1 ? 0 : 1);
          // Flip-flop 2
          const clr2 = read('CLR2');
          const pre2 = read('PRE2');
          const clk2 = read('CLK2');
          const d2 = read('D2');
          if (clr2 === 0) {
            inst.runtimeState.Q2 = 0;
          } else if (pre2 === 0) {
            inst.runtimeState.Q2 = 1;
          } else if (clk2 === 1 && inst.runtimeState._lastCLK2 === 0) {
            inst.runtimeState.Q2 = d2;
          }
          inst.runtimeState._lastCLK2 = clk2;
          write('Q2', inst.runtimeState.Q2);
          write('Q2n', inst.runtimeState.Q2 ? 0 : 1);
          break;
        }

        case 'ic_74hc165': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val ? 255 : 0;
          };
          if (inst.runtimeState._lastCLK165 === undefined) inst.runtimeState._lastCLK165 = 0;
          if (inst.runtimeState.bits === undefined) inst.runtimeState.bits = 0;
          const shld = read('SHLD'); // active LOW = parallel load
          const clk = read('CLK');
          const clkInh = read('CLKINH');
          if (shld === 0) {
            // Parallel load A-H
            let val = 0;
            for (let i = 0; i < 8; i++) {
              const pinId = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'][i];
              if (read(pinId)) val |= (1 << i);
            }
            inst.runtimeState.bits = val;
          } else if (clk === 1 && inst.runtimeState._lastCLK165 === 0 && clkInh === 0) {
            // Shift left, insert SER at LSB
            const ser = read('SER');
            inst.runtimeState.bits = ((inst.runtimeState.bits << 1) | ser) & 0xFF;
          }
          inst.runtimeState._lastCLK165 = clk;
          // Q7 = MSB, Q7n = !MSB
          write('Q7', (inst.runtimeState.bits >> 7) & 1);
          write('Q7n', (inst.runtimeState.bits >> 7) & 1 ? 0 : 1);
          break;
        }

        case 'ic_74hc193': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val ? 255 : 0;
          };
          if (inst.runtimeState.count === undefined) inst.runtimeState.count = 0;
          if (inst.runtimeState._lastCPU === undefined) inst.runtimeState._lastCPU = 0;
          if (inst.runtimeState._lastCPD === undefined) inst.runtimeState._lastCPD = 0;
          const mr = read('MR'); // Master Reset (active HIGH)
          const pl = read('PL'); // Parallel Load (active LOW)
          const cpu = read('CPU');
          const cpd = read('CPD');
          if (mr) {
            inst.runtimeState.count = 0;
          } else if (pl === 0) {
            // Parallel load from D0-D3 inputs
            let val = 0;
            if (read('D0')) val |= 1;
            if (read('D1')) val |= 2;
            if (read('D2')) val |= 4;
            if (read('D3')) val |= 8;
            inst.runtimeState.count = val & 0xF;
          } else {
            if (cpu === 1 && inst.runtimeState._lastCPU === 0) {
              inst.runtimeState.count = (inst.runtimeState.count + 1) & 0xF;
            }
            if (cpd === 1 && inst.runtimeState._lastCPD === 0) {
              inst.runtimeState.count = (inst.runtimeState.count - 1) & 0xF;
            }
          }
          inst.runtimeState._lastCPU = cpu;
          inst.runtimeState._lastCPD = cpd;
          const c = inst.runtimeState.count;
          inst.runtimeState.Q0 = c & 1;
          inst.runtimeState.Q1 = (c >> 1) & 1;
          inst.runtimeState.Q2 = (c >> 2) & 1;
          inst.runtimeState.Q3 = (c >> 3) & 1;
          inst.runtimeState.TCU = (c === 0xF) ? 0 : 1;
          inst.runtimeState.TCD = (c === 0x0) ? 0 : 1;
          write('Q0', c & 1); write('Q1', (c >> 1) & 1);
          write('Q2', (c >> 2) & 1); write('Q3', (c >> 3) & 1);
          write('TCU', (c === 0xF) ? 0 : 1);  // carry: LOW at count=15
          write('TCD', (c === 0x0) ? 0 : 1);  // borrow: LOW at count=0
          break;
        }

        case 'ic_74hc47': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val ? 255 : 0;
          };
          // BCD input
          let bcd = 0;
          if (read('A')) bcd |= 1;
          if (read('B')) bcd |= 2;
          if (read('C')) bcd |= 4;
          if (read('D')) bcd |= 8;
          // 7-segment decode table (active LOW: 0=on, 1=off) — segments a-g
          const segTable = [0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F, 0x77, 0x7C, 0x39, 0x5E, 0x79, 0x71];
          const lt = read('LT');
          const bi = read('BI');
          let segments;
          if (bi === 0) {
            segments = 0x00; // blanking
          } else if (lt === 0) {
            segments = 0x7F; // lamp test: all on
          } else {
            segments = segTable[bcd] || 0x7F;
          }
          inst.runtimeState.segments = segments;
          // Active LOW outputs: write inverted segments
          write('a', (segments & 0x01) ? 0 : 1);
          write('b', (segments & 0x02) ? 0 : 1);
          write('c', (segments & 0x04) ? 0 : 1);
          write('d', (segments & 0x08) ? 0 : 1);
          write('e', (segments & 0x10) ? 0 : 1);
          write('f', (segments & 0x20) ? 0 : 1);
          write('g', (segments & 0x40) ? 0 : 1);
          break;
        }

        case 'ic_74hc148': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) ps[`pin_${pn}`] = val ? 255 : 0;
          };
          const ei = read('EI'); // active LOW enable
          // Read inputs I0-I7 (active LOW: 0 = active)
          const inputs = [0, 1, 2, 3, 4, 5, 6, 7].map(i => !read(`I${i}`));
          let activeIdx = -1;
          for (let i = 7; i >= 0; i--) {
            if (inputs[i]) { activeIdx = i; break; }
          }
          const anyActive = activeIdx >= 0;
          if (ei === 1) {
            // Disabled: all outputs HIGH
            write('A0', 0); write('A1', 0); write('A2', 0);
            write('GS', 0); write('EO', 0);
            inst.runtimeState.code = null;
          } else {
            if (anyActive) {
              write('A0', activeIdx & 1);
              write('A1', (activeIdx >> 1) & 1);
              write('A2', (activeIdx >> 2) & 1);
              write('GS', 1); // group select active
              write('EO', 0);
            } else {
              write('A0', 1); write('A1', 1); write('A2', 1);
              write('GS', 0);
              write('EO', 1); // no input active
            }
            inst.runtimeState.code = anyActive ? activeIdx : null;
          }
          break;
        }

        case 'lm741': {
          const sim = window.ArduinoSim;
          const ps = (sim && sim.pinStates) || {};
          if (this.engine && this.engine._solved) {
            const vOut = inst.runtimeState?.vOut ?? 0;
            const pn = this._getConnectedPinNum(inst.id, 'OUT');
            if (pn !== null) ps[`pin_${pn}`] = Math.max(0, Math.min(1023, Math.round((vOut / 5.0) * 1023)));
            break;
          }
          // Fallback when ElectricalEngine has not solved
          const readAnalog = (id) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            if (pn !== null) return (ps[`pin_${pn}`] || 0) * 5.0 / 1023.0;
            const wireTarget = this._getWireTarget(inst.id, id);
            if (wireTarget) {
              const other = wireTarget.inst;
              if (other.type === 'potentiometer' && (wireTarget.pinId === 'wiper' || wireTarget.pinId === 'p2' || wireTarget.pinId === 'out' || wireTarget.pinId === 'w')) {
                return other.runtimeState?.voltage ?? ((other.runtimeState?.wiper || 0) * 5.0 / 1023.0);
              }
              if (other.type === 'lm741' && wireTarget.pinId === 'OUT') {
                return other.runtimeState?.vOut || 0;
              }
            }
            return 0;
          };
          const vInp = readAnalog('INP');
          const vInn = readAnalog('INN');
          const diff = vInp - vInn;
          const vOut = Math.max(0, Math.min(5.0, diff * 100000));
          inst.runtimeState.vOut = vOut;
          const pn = this._getConnectedPinNum(inst.id, 'OUT');
          if (pn !== null) ps[`pin_${pn}`] = Math.round((vOut / 5.0) * 1023);
          break;
        }

        case 'lm358': {
          const sim = window.ArduinoSim;
          const ps = (sim && sim.pinStates) || {};
          const readV = (pid) => {
            const pn = this._getConnectedPinNum(inst.id, pid);
            if (pn !== null) return ((ps[`pin_${pn}`] || 0) / 1023.0) * 5.0;
            const target = this._getWireTarget(inst.id, pid);
            if (target) {
              const o = target.inst;
              if (o.type === 'potentiometer' && (target.pinId === 'wiper' || target.pinId === 'p2' || target.pinId === 'out' || target.pinId === 'w')) {
                return o.runtimeState?.voltage ?? (((o.runtimeState?.wiper || 0) / 1023) * 5.0);
              }
              if (o.type === 'power_5v') return 5.0;
              if (o.type === 'power_gnd') return 0;
              if (o.runtimeState?.[target.pinId] != null) return o.runtimeState[target.pinId];
            }
            return 0;
          };
          inst.runtimeState = inst.runtimeState || {};
          const diff1 = readV('1IN+') - readV('1IN-');
          const v1 = Math.max(0, Math.min(5.0, diff1 * 100000));
          inst.runtimeState['1OUT'] = v1;
          const p1 = this._getConnectedPinNum(inst.id, '1OUT');
          if (p1 !== null) ps[`pin_${p1}`] = Math.round((v1 / 5.0) * 1023);

          const diff2 = readV('2IN+') - readV('2IN-');
          const v2 = Math.max(0, Math.min(5.0, diff2 * 100000));
          inst.runtimeState['2OUT'] = v2;
          const p2 = this._getConnectedPinNum(inst.id, '2OUT');
          if (p2 !== null) ps[`pin_${p2}`] = Math.round((v2 / 5.0) * 1023);
          break;
        }

        case 'lm393': {
          const sim = window.ArduinoSim;
          const ps = (sim && sim.pinStates) || {};
          const readV = (pid) => {
            const pn = this._getConnectedPinNum(inst.id, pid);
            if (pn !== null) return ((ps[`pin_${pn}`] || 0) / 1023.0) * 5.0;
            const target = this._getWireTarget(inst.id, pid);
            if (target) {
              const o = target.inst;
              if (o.type === 'potentiometer' && (target.pinId === 'wiper' || target.pinId === 'p2' || target.pinId === 'out' || target.pinId === 'w')) {
                return o.runtimeState?.voltage ?? (((o.runtimeState?.wiper || 0) / 1023) * 5.0);
              }
              if (o.type === 'power_5v') return 5.0;
              if (o.type === 'power_gnd') return 0;
              if (o.runtimeState?.[target.pinId] != null) return o.runtimeState[target.pinId];
            }
            return 0;
          };
          inst.runtimeState = inst.runtimeState || {};
          const out1 = readV('1IN+') > readV('1IN-') ? 255 : 0;
          inst.runtimeState['1OUT'] = out1;
          const p1 = this._getConnectedPinNum(inst.id, '1OUT');
          if (p1 !== null) ps[`pin_${p1}`] = out1;

          const out2 = readV('2IN+') > readV('2IN-') ? 255 : 0;
          inst.runtimeState['2OUT'] = out2;
          const p2 = this._getConnectedPinNum(inst.id, '2OUT');
          if (p2 !== null) ps[`pin_${p2}`] = out2;
          break;
        }

        case 'lm324': {
          const sim = window.ArduinoSim;
          const ps = (sim && sim.pinStates) || {};
          const readV = (pid) => {
            const pn = this._getConnectedPinNum(inst.id, pid);
            if (pn !== null) return ((ps[`pin_${pn}`] || 0) / 1023.0) * 5.0;
            const target = this._getWireTarget(inst.id, pid);
            if (target) {
              const o = target.inst;
              if (o.type === 'potentiometer' && (target.pinId === 'wiper' || target.pinId === 'p2' || target.pinId === 'out' || target.pinId === 'w')) {
                return o.runtimeState?.voltage ?? (((o.runtimeState?.wiper || 0) / 1023) * 5.0);
              }
              if (o.type === 'power_5v') return 5.0;
              if (o.type === 'power_gnd') return 0;
              if (o.runtimeState?.[target.pinId] != null) return o.runtimeState[target.pinId];
            }
            return 0;
          };
          inst.runtimeState = inst.runtimeState || {};
          const pairs = [
            ['1IN+', '1IN-', '1OUT'],
            ['2IN+', '2IN-', '2OUT'],
            ['3IN+', '3IN-', '3OUT'],
            ['4IN+', '4IN-', '4OUT']
          ];
          for (const [inp, inn, out] of pairs) {
            const diff = readV(inp) - readV(inn);
            const v = Math.max(0, Math.min(5.0, diff * 100000));
            inst.runtimeState[out] = v;
            const pn = this._getConnectedPinNum(inst.id, out);
            if (pn !== null) ps[`pin_${pn}`] = Math.round((v / 5.0) * 1023);
          }
          break;
        }

        case 'cd4066': {
          const sim = window.ArduinoSim;
          const ps = (sim && sim.pinStates) || {};
          const readSig = (pid) => {
            const pn = this._getConnectedPinNum(inst.id, pid);
            if (pn !== null) return (ps[`pin_${pn}`] || 0);
            const target = this._getWireTarget(inst.id, pid);
            if (target) {
              const o = target.inst;
              if (o.type === 'power_5v') return 255;
              if (o.type === 'power_gnd') return 0;
              if (o.runtimeState?.[target.pinId] != null) return o.runtimeState[target.pinId];
            }
            return 0;
          };
          inst.runtimeState = inst.runtimeState || {};
          const switches = [
            ['CTL1', 'SIG1A', 'SIG1B'],
            ['CTL2', 'SIG2A', 'SIG2B'],
            ['CTL3', 'SIG3A', 'SIG3B'],
            ['CTL4', 'SIG4A', 'SIG4B']
          ];
          for (const [ctl, sigA, sigB] of switches) {
            const ctlVal = this._readDigitalInput(inst.id, ctl);
            const val = ctlVal ? readSig(sigA) : 0;
            inst.runtimeState[sigB] = val;
            const pn = this._getConnectedPinNum(inst.id, sigB);
            if (pn !== null) ps[`pin_${pn}`] = val;
          }
          break;
        }

        case 'ic_74hc14': {
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => this._writeDigitalOutput(inst.id, id, val);
          inst.runtimeState = inst.runtimeState || {};
          const gates = [['A1', 'Y1'], ['A2', 'Y2'], ['A3', 'Y3'], ['A4', 'Y4'], ['A5', 'Y5'], ['A6', 'Y6']];
          for (const [inPin, outPin] of gates) {
            const outVal = read(inPin) ? 0 : 1;
            write(outPin, outVal);
            inst.runtimeState[outPin] = outVal ? 255 : 0;
          }
          break;
        }

        case 'ic_74hc283': {
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => this._writeDigitalOutput(inst.id, id, val);
          inst.runtimeState = inst.runtimeState || {};
          const a = (read('A1') ? 1 : 0) | ((read('A2') ? 1 : 0) << 1) | ((read('A3') ? 1 : 0) << 2) | ((read('A4') ? 1 : 0) << 3);
          const b = (read('B1') ? 1 : 0) | ((read('B2') ? 1 : 0) << 1) | ((read('B3') ? 1 : 0) << 2) | ((read('B4') ? 1 : 0) << 3);
          const c0 = read('C0') ? 1 : 0;
          const sum = a + b + c0;
          const s1 = sum & 1;
          const s2 = (sum >> 1) & 1;
          const s3 = (sum >> 2) & 1;
          const s4 = (sum >> 3) & 1;
          const c4 = (sum >> 4) & 1;
          write('S1', s1); inst.runtimeState['S1'] = s1 ? 255 : 0;
          write('S2', s2); inst.runtimeState['S2'] = s2 ? 255 : 0;
          write('S3', s3); inst.runtimeState['S3'] = s3 ? 255 : 0;
          write('S4', s4); inst.runtimeState['S4'] = s4 ? 255 : 0;
          write('C4', c4); inst.runtimeState['C4'] = c4 ? 255 : 0;
          inst.runtimeState.sum = sum & 0x0F;
          break;
        }

        case 'ic_74hc85': {
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => this._writeDigitalOutput(inst.id, id, val);
          inst.runtimeState = inst.runtimeState || {};
          const a = (read('A0') ? 1 : 0) | ((read('A1') ? 1 : 0) << 1) | ((read('A2') ? 1 : 0) << 2) | ((read('A3') ? 1 : 0) << 3);
          const b = (read('B0') ? 1 : 0) | ((read('B1') ? 1 : 0) << 1) | ((read('B2') ? 1 : 0) << 2) | ((read('B3') ? 1 : 0) << 3);
          const iG = read('I_AGT_B');
          const iL = read('I_ALT_B');
          const iE = read('I_AEQ_B');
          let oG = 0, oL = 0, oE = 0;
          if (a > b) {
            oG = 1;
          } else if (a < b) {
            oL = 1;
          } else {
            // Cascaded
            if (iE || (!iG && !iL)) oE = 1;
            else if (iG && !iL) oG = 1;
            else if (iL && !iG) oL = 1;
          }
          write('QA_GT_B', oG); inst.runtimeState['QA_GT_B'] = oG ? 255 : 0;
          write('QA_EQ_B', oE); inst.runtimeState['QA_EQ_B'] = oE ? 255 : 0;
          write('QA_LT_B', oL); inst.runtimeState['QA_LT_B'] = oL ? 255 : 0;
          break;
        }

        case 'ic_74hc151': {
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => this._writeDigitalOutput(inst.id, id, val);
          inst.runtimeState = inst.runtimeState || {};
          const g = read('G'); // active LOW strobe
          if (g) {
            write('Y', 0); inst.runtimeState['Y'] = 0;
            write('W', 1); inst.runtimeState['W'] = 255;
          } else {
            const s = (read('A') ? 1 : 0) | ((read('B') ? 1 : 0) << 1) | ((read('C') ? 1 : 0) << 2);
            const d = read(`D${s}`) ? 1 : 0;
            write('Y', d); inst.runtimeState['Y'] = d ? 255 : 0;
            write('W', d ? 0 : 1); inst.runtimeState['W'] = d ? 0 : 255;
          }
          break;
        }

        case 'ic_74hc76': {
          const read = (id) => this._readDigitalInput(inst.id, id);
          const write = (id, val) => this._writeDigitalOutput(inst.id, id, val);
          inst.runtimeState = inst.runtimeState || {};
          const rs = inst.runtimeState;
          if (rs.q1 === undefined) rs.q1 = 0;
          if (rs.q2 === undefined) rs.q2 = 0;

          // Channel 1
          const pre1 = read('1PRE'); // active LOW
          const clr1 = read('1CLR'); // active LOW
          const clk1 = read('1CLK');
          const prevClk1 = rs.prevClk1 ?? 1;
          rs.prevClk1 = clk1;

          if (!pre1 && clr1) rs.q1 = 1;
          else if (pre1 && !clr1) rs.q1 = 0;
          else if (!pre1 && !clr1) rs.q1 = 1;
          else if (prevClk1 === 1 && clk1 === 0) { // falling edge
            const j1 = read('1J') ? 1 : 0;
            const k1 = read('1K') ? 1 : 0;
            if (j1 && !k1) rs.q1 = 1;
            else if (!j1 && k1) rs.q1 = 0;
            else if (j1 && k1) rs.q1 = rs.q1 ? 0 : 1;
          }
          write('1Q', rs.q1); inst.runtimeState['1Q'] = rs.q1 ? 255 : 0;
          write('1Qn', rs.q1 ? 0 : 1); inst.runtimeState['1Qn'] = rs.q1 ? 0 : 255;

          // Channel 2
          const pre2 = read('2PRE');
          const clr2 = read('2CLR');
          const clk2 = read('2CLK');
          const prevClk2 = rs.prevClk2 ?? 1;
          rs.prevClk2 = clk2;

          if (!pre2 && clr2) rs.q2 = 1;
          else if (pre2 && !clr2) rs.q2 = 0;
          else if (!pre2 && !clr2) rs.q2 = 1;
          else if (prevClk2 === 1 && clk2 === 0) { // falling edge
            const j2 = read('2J') ? 1 : 0;
            const k2 = read('2K') ? 1 : 0;
            if (j2 && !k2) rs.q2 = 1;
            else if (!j2 && k2) rs.q2 = 0;
            else if (j2 && k2) rs.q2 = rs.q2 ? 0 : 1;
          }
          write('2Q', rs.q2); inst.runtimeState['2Q'] = rs.q2 ? 255 : 0;
          write('2Qn', rs.q2 ? 0 : 1); inst.runtimeState['2Qn'] = rs.q2 ? 0 : 255;
          break;
        }

        /* â”€â”€ MPU6050 IMU (I2C sensor — writes accel values to pin states) â”€â”€ */
        case 'mpu6050': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const defaults = { accelX: 0, accelY: 0, accelZ: 1024, gyroX: 0, gyroY: 0, gyroZ: 0 };
          for (const [key, fallback] of Object.entries(defaults)) {
            if (inst.runtimeState[key] === undefined) {
              inst.runtimeState[key] = inst.props[key] ?? fallback;
            }
          }
          break;
        }

        /* â”€â”€ DS3231 RTC (I2C sensor — provides time/date via registers) â”€â”€ */
        case 'ds3231': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          if (!inst.runtimeState) inst.runtimeState = {};
          const rs = inst.runtimeState;
          const pr = inst.props || {};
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
          }
          /* Advance clock by elapsed sim-time */
          const now = sim.simTime ?? 0;
          const elapsed = now - (rs._lastTick || 0);
          rs._lastTick = now;
          if (elapsed > 0) {
            rs.second += Math.floor(elapsed / 1000);
            while (rs.second >= 60) { rs.second -= 60; rs.minute++; }
            while (rs.second < 0) { rs.second += 60; rs.minute--; }
            while (rs.minute >= 60) { rs.minute -= 60; rs.hour++; }
            while (rs.minute < 0) { rs.minute += 60; rs.hour--; }
            while (rs.hour >= 24) { rs.hour -= 24; rs.day++; }
            while (rs.hour < 0) { rs.hour += 24; rs.day--; }
            const daysInMonth = [31, (rs.year % 4 === 0 ? 29 : 28), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
            const maxDay = daysInMonth[(rs.month - 1)] || 31;
            while (rs.day > maxDay) { rs.day -= maxDay; rs.month++; }
            while (rs.day < 1) { rs.month--; rs.day += (daysInMonth[(rs.month - 1)] || 31); }
            while (rs.month > 12) { rs.month -= 12; rs.year++; }
            while (rs.month < 1) { rs.month += 12; rs.year--; }
          }
          break;
        }

        /* â”€â”€ 28BYJ-48 Stepper Motor (reads 4 digital pins, computes angle) â”€â”€ */
        case 'stepper_28byj': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const ps = sim.pinStates;
          const readBit = (id) => {
            const pn = this._getConnectedPinNum(inst.id, id);
            return pn !== null ? ((ps[`pin_${pn}`] || 0) > 0 ? 1 : 0) : 0;
          };
          const in1 = readBit('IN1'), in2 = readBit('IN2');
          const in3 = readBit('IN3'), in4 = readBit('IN4');
          // Half-step sequence lookup: pattern ← step delta
          const pattern = (in1) | (in2 << 1) | (in3 << 2) | (in4 << 3);
          const prev = inst.runtimeState._lastPattern ?? 0;
          const stepAngle = 5.625 / 64;

          // Preferred: track the Stepper library object's position so CW/CCW
          // and multi-step frames are rendered exactly (delta carries sign).
          let matched = null;
          const pinNums = ['IN1', 'IN2', 'IN3', 'IN4']
            .map(id => this._getConnectedPinNum(inst.id, id));
          if (sim._steppers && pinNums.every(p => p !== null)) {
            const want = [...new Set(pinNums)].sort((a, b) => a - b).join(',');
            for (const k in sim._steppers) {
              const s = sim._steppers[k];
              const have = [...new Set([s.pin1, s.pin2, s.pin3, s.pin4].filter(p => p != null))]
                .sort((a, b) => a - b).join(',');
              if (have === want) { matched = s; break; }
            }
          }
          if (matched) {
            if (inst.runtimeState._lastPos !== undefined) {
              const delta = matched.pos - inst.runtimeState._lastPos;
              if (delta) inst.runtimeState.angle = (inst.runtimeState.angle ?? 0) + delta * stepAngle;
            }
            inst.runtimeState._lastPos = matched.pos;
          } else if (pattern !== 0 && pattern !== prev) {
            // Fallback: no Stepper object — any coil change = one step forward
            inst.runtimeState.angle = (inst.runtimeState.angle ?? 0) + stepAngle;
          }
          inst.runtimeState._lastPattern = pattern;
          inst.runtimeState.active = pattern !== 0 || (!!matched && matched.pos !== matched.target);
          break;
        }

        /* â”€â”€ WS2812B NeoPixel (single LED — reads color from props/runtimeState) â”€â”€ */
        case 'neopixel': {
          if (inst.runtimeState.r === undefined) inst.runtimeState.r = inst.props.r ?? 0;
          if (inst.runtimeState.g === undefined) inst.runtimeState.g = inst.props.g ?? 0;
          if (inst.runtimeState.b === undefined) inst.runtimeState.b = inst.props.b ?? 0;
          if (inst.runtimeState.brightness === undefined) inst.runtimeState.brightness = inst.props.brightness ?? 255;
          break;
        }

        /* â”€â”€ WS2812B NeoPixel Strip (8-pixel — reads pixel array from runtimeState) â”€â”€ */
        case 'neopixel_strip': {
          const npStripBri = inst.props.brightness ?? 255;
          if (inst.runtimeState.brightness === undefined) inst.runtimeState.brightness = npStripBri;
          if (!Array.isArray(inst.runtimeState.pixels)) {
            const numPx = inst.props.numPixels || 8;
            inst.runtimeState.pixels = Array(numPx).fill({ r: inst.props.r ?? 0, g: inst.props.g ?? 0, b: inst.props.b ?? 0 });
          }
          break;
        }

        /* â”€â”€ WS2812B NeoPixel Ring (12-pixel — reads pixel array from runtimeState) â”€â”€ */
        case 'neopixel_ring': {
          const npRingBri = inst.props.brightness ?? 255;
          if (inst.runtimeState.brightness === undefined) inst.runtimeState.brightness = npRingBri;
          if (!Array.isArray(inst.runtimeState.pixels)) {
            const numPx = inst.props.numPixels || 12;
            inst.runtimeState.pixels = Array(numPx).fill({ r: inst.props.r ?? 0, g: inst.props.g ?? 0, b: inst.props.b ?? 0 });
          }
          break;
        }

        /* â”€â”€ WS2812B NeoPixel 8x8 Matrix (64-pixel — reads pixel array from runtimeState) â”€â”€ */
        case 'neopixel_8x8_matrix': {
          const npRingBri = inst.props.brightness ?? 255;
          if (inst.runtimeState.brightness === undefined) inst.runtimeState.brightness = npRingBri;
          if (!Array.isArray(inst.runtimeState.pixels)) {
            const numPx = inst.props.numPixels || 64;
            inst.runtimeState.pixels = Array(numPx).fill({ r: inst.props.r ?? 0, g: inst.props.g ?? 0, b: inst.props.b ?? 0 });
          }
          break;
        }

        /* â”€â”€ IR Obstacle Sensor (writes digital to connected pin) â”€â”€ */
        case 'ir_obstacle': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const detected = inst.runtimeState?.detected ?? inst.props.detected ?? 0;
          inst.runtimeState.detected = detected;
          inst.runtimeState.OUT = detected ? 0 : 1;
          const outPn = this._getConnectedPinNum(inst.id, 'OUT');
          if (outPn !== null) sim.pinStates[`pin_${outPn}`] = detected ? 0 : 1;
          break;
        }

        /* â”€â”€ Flex Sensor (writes analog value to connected pin) â”€â”€ */
        case 'flex_sensor': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const bend = inst.runtimeState?.bend ?? inst.props.bend ?? 0;
          inst.runtimeState.bend = bend;
          const sigPn = this._getConnectedPinNum(inst.id, 'SIG');
          if (sigPn !== null) sim.pinStates[`pin_${sigPn}`] = bend;
          break;
        }

        /* â”€â”€ NTC Thermistor (writes analog value to connected pin) â”€â”€ */
        case 'thermistor': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;
          const temp = inst.runtimeState?.temperature ?? inst.props.temperature ?? 25;
          inst.runtimeState.temperature = temp;
          // Convert temperature to analog value (simplified: 0-1023 maps to -10-80°C)
          const analogVal = Math.round(((temp + 10) / 90) * 1023);
          const p1Pn = this._getConnectedPinNum(inst.id, 'p1');
          if (p1Pn !== null) sim.pinStates[`pin_${p1Pn}`] = Math.max(0, Math.min(1023, analogVal));
          break;
        }

        /* ── 1N4007 Diode (pass-through with forward voltage drop) ── */
        case 'diode_1n4007': {
          const anodeVoltage = this.engine.getVoltageAtPin(inst.id, 'anode');
          const cathodeVoltage = this.engine.getVoltageAtPin(inst.id, 'cathode');
          inst.runtimeState.conducting = anodeVoltage - cathodeVoltage >= 0.65;
          break;
        }

        /* ── RS804 Bridge Rectifier ── */
        case 'bridge_rectifier':
        case 'bridge_rectifier_rs804':
        case 'rs804': {
          const vPos = this.engine.getVoltageAtPin(inst.id, 'pos');
          const vAc1 = this.engine.getVoltageAtPin(inst.id, 'ac1');
          const vAc2 = this.engine.getVoltageAtPin(inst.id, 'ac2');
          const vNeg = this.engine.getVoltageAtPin(inst.id, 'neg');
          const vDrop = 0.65;
          const d1 = (vAc1 - vPos) >= vDrop;
          const d2 = (vAc2 - vPos) >= vDrop;
          const d3 = (vNeg - vAc1) >= vDrop;
          const d4 = (vNeg - vAc2) >= vDrop;
          inst.runtimeState.d1 = d1;
          inst.runtimeState.d2 = d2;
          inst.runtimeState.d3 = d3;
          inst.runtimeState.d4 = d4;
          inst.runtimeState.conducting = d1 || d2 || d3 || d4;
          break;
        }

        /* â”€â”€ Digital Multimeter — measures voltage / resistance / continuity â”€â”€ */
        case 'multimeter': {
          // props.mode is the source of truth — runtimeState.mode is only a
          // mirror, otherwise a mode switch after the first tick is ignored.
          const mode = inst.props?.mode || inst.runtimeState?.mode || 'V_DC';

          // Use ElectricalEngine's solved voltages for accurate readings
          // (accounts for voltage division through resistors)
          const vRed = this.engine.getVoltageAtPin(inst.id, 'probe_red');
          const vCom = this.engine.getVoltageAtPin(inst.id, 'probe_com');

          let displayText = '0.000';
          let displayUnit = 'V';
          let displayMode = 'DC';
          let displayBeep = false;

          switch (mode) {
            case 'V_DC': {
              const diff = vRed - vCom;
              const absV = Math.abs(diff);
              const sign = diff < 0 ? '-' : '';
              let disp = absV;
              let pfx = '';
              if (absV >= 1e6) { disp = absV / 1e6; pfx = 'M'; }
              else if (absV >= 1e3) { disp = absV / 1e3; pfx = 'k'; }
              else if (absV > 0 && absV < 0.001) { disp = absV * 1e6; pfx = 'µ'; }
              else if (absV > 0 && absV < 1) { disp = absV * 1e3; pfx = 'm'; }
              const decimals = disp >= 100 ? 1 : 3;
              displayText = sign + disp.toFixed(decimals);
              displayUnit = pfx + 'V';
              displayMode = 'DC';
              break;
            }
            case 'V_AC': {
              const rms = Math.abs(vRed - vCom);
              let disp = rms;
              let pfx = '';
              if (rms >= 1e6) { disp = rms / 1e6; pfx = 'M'; }
              else if (rms >= 1e3) { disp = rms / 1e3; pfx = 'k'; }
              else if (rms > 0 && rms < 1) { disp = rms * 1e3; pfx = 'm'; }
              const decimals = disp >= 100 ? 1 : 3;
              displayText = disp.toFixed(decimals);
              displayUnit = pfx + 'V';
              displayMode = 'AC';
              break;
            }
            case 'A_DC': {
              // The three jacks are shorted inside the meter, so branch currents
              // are recovered with KCL over the wire group attached to each jack.
              // The largest group sum is the shunt current — this works for any
              // wiring style (V/Ω+COM, 10A+COM, either polarity).
              const absA = Math.abs(this._mmMeasureCurrent(inst));
              let disp, pfx;
              if (absA >= 1) { disp = absA; pfx = 'A'; }
              else if (absA >= 0.001) { disp = absA * 1000; pfx = 'mA'; }
              else { disp = absA * 1e6; pfx = 'µA'; }
              const decimals = disp >= 100 ? 1 : 3;
              displayText = disp.toFixed(decimals);
              displayUnit = pfx;
              displayMode = 'DC';
              inst.runtimeState.amps = absA;
              break;
            }
            case 'RES': {
              const redNet = this._tracePinNet(inst.id, 'probe_red');
              const comNet = this._tracePinNet(inst.id, 'probe_com');
              const redHasSrc = redNet.sources.length > 0;
              const comHasSrc = comNet.sources.length > 0;

              if (redHasSrc && comHasSrc) {
                displayText = 'Err';
                displayUnit = '';
                displayMode = 'Ω';
              } else {
                let totalR = this._measureResistanceBetween(inst.id, 'probe_red', inst.id, 'probe_com');
                if ((!Number.isFinite(totalR) || totalR <= 0) && this.engine && typeof this.engine.measureResistance === 'function') {
                  totalR = this.engine.measureResistance(inst.id, 'probe_red', inst.id, 'probe_com');
                }
                if (totalR < Infinity && totalR > 0) {
                  let disp = totalR;
                  let pfx = '';
                  if (totalR >= 1e6) { disp = totalR / 1e6; pfx = 'M'; }
                  else if (totalR >= 1e3) { disp = totalR / 1e3; pfx = 'k'; }
                  const decimals = disp >= 100 ? 1 : 2;
                  displayText = disp.toFixed(decimals);
                  displayUnit = pfx + 'Ω';
                  displayMode = 'AUTO';
                } else {
                  displayText = 'O.L';
                  displayUnit = 'MΩ';
                  displayMode = 'AUTO';
                }
              }
              break;
            }
            case 'CONT': {
              let totalR = this._measureResistanceBetween(inst.id, 'probe_red', inst.id, 'probe_com');
              if ((!Number.isFinite(totalR) || totalR <= 0) && this.engine && typeof this.engine.measureResistance === 'function') {
                totalR = this.engine.measureResistance(inst.id, 'probe_red', inst.id, 'probe_com');
              }
              const threshold = 40;
              if (totalR <= threshold && totalR > 0) {
                displayText = totalR.toFixed(1);
                displayUnit = 'Ω';
                displayBeep = true;
              } else {
                displayText = 'O.L';
                displayUnit = 'Ω';
                displayBeep = false;
              }
              displayMode = 'CONT';
              break;
            }
            case 'MV_DC': {
              const diff = (vRed - vCom) * 1000;
              const sign = diff < 0 ? '-' : '';
              displayText = sign + Math.abs(diff).toFixed(1);
              displayUnit = 'mV';
              displayMode = 'DC';
              break;
            }
            case 'DIODE': {
              const diff = vRed - vCom;
              if (diff > 0.05 && diff < 3.0) {
                displayText = diff.toFixed(3);
              } else {
                displayText = 'O.L';
              }
              displayUnit = 'V';
              displayMode = 'DIODE';
              break;
            }
            case 'A_AC': {
              const absA = Math.abs(this._mmMeasureCurrent(inst));
              let disp, pfx;
              if (absA >= 1) { disp = absA; pfx = 'A'; }
              else if (absA >= 0.001) { disp = absA * 1000; pfx = 'mA'; }
              else { disp = absA * 1e6; pfx = 'µA'; }
              const decimals = disp >= 100 ? 1 : 3;
              displayText = disp.toFixed(decimals);
              displayUnit = pfx;
              displayMode = 'AC';
              inst.runtimeState.amps = absA;
              break;
            }
          }

          inst.runtimeState.displayText = displayText;
          inst.runtimeState.displayUnit = displayUnit;
          inst.runtimeState.displayMode = displayMode;
          inst.runtimeState.displayBeep = displayBeep;
          inst.runtimeState.mode = mode;
          break;
        }

        /* ------ Dual Channel Function Generator — outputs voltage waveforms ------ */
        case 'func_gen': {
          const def = window.ArduinoComponents?.COMPONENT_DEFS?.func_gen;
          if (def && typeof def.step === 'function') {
            def.step(inst, window.ArduinoSim);
          }
          break;
        }

        case 'lm35_sensor': {
          const outPin = this._getConnectedPinNum(inst.id, 'OUT');
          if (outPin !== null && window.ArduinoSim && window.ArduinoSim.pinStates) {
            // Temperature in °C (default 25°C)
            const temp = inst.runtimeState.temp !== undefined
              ? inst.runtimeState.temp
              : (inst.props.temp ?? 25);

            // LM35 outputs 10mV/°C (0.01V/°C). Map to 10-bit ADC (0-1023) based on a 5.0V VREF:
            const voltage = Math.max(0, temp * 0.01);
            const adcVal = Math.max(0, Math.min(1023, Math.round((voltage / 5.0) * 1023)));

            window.ArduinoSim.pinStates[`pin_${outPin}`] = adcVal;
          }
          break;
        }

        case 'keypad_4x4': {
          // Keypad column state is computed live in digitalRead() — no cached update needed.
          break;
        }

        /* ------ MAX7219 — SPI bit-bang decoder ------ */
        case 'max7219': {
          const sim = window.ArduinoSim;
          if (!sim || !sim.pinStates) break;

          const dinPn = this._getConnectedPinNum(inst.id, 'DIN');
          const csPn = this._getConnectedPinNum(inst.id, 'CS');
          const clkPn = this._getConnectedPinNum(inst.id, 'CLK');

          const dinVal = dinPn !== null ? (sim.pinStates[`pin_${dinPn}`] ? 1 : 0) : this._readDigitalInput(inst.id, 'DIN');
          const csVal = csPn !== null ? (sim.pinStates[`pin_${csPn}`] ? 1 : 0) : this._readDigitalInput(inst.id, 'CS');
          const clkVal = clkPn !== null ? (sim.pinStates[`pin_${clkPn}`] ? 1 : 0) : this._readDigitalInput(inst.id, 'CLK');

          if (!inst.runtimeState._spi) {
            inst.runtimeState._spi = {
              shiftReg: 0,
              bitCount: 0,
              prevClk: 0,
              prevCs: 1,
              rows: new Uint8Array(8),
              regs: {},
            };
          }
          const spi = inst.runtimeState._spi;
          const prevCs = spi.prevCs;
          const prevClk = spi.prevClk;

          if (prevCs === 1 && csVal === 0) {
            spi.shiftReg = 0;
            spi.bitCount = 0;
          }

          if (csVal === 0 && prevClk === 0 && clkVal === 1) {
            spi.shiftReg = ((spi.shiftReg << 1) | dinVal) & 0xFFFF;
            spi.bitCount++;
          }

          if (prevCs === 0 && csVal === 1 && spi.bitCount >= 16) {
            const addr = (spi.shiftReg >> 8) & 0x0F;
            const data = spi.shiftReg & 0xFF;
            spi.regs[addr] = data;

            if (addr >= 1 && addr <= 8) {
              spi.rows[addr - 1] = data;
            }
          }

          spi.prevClk = clkVal;
          spi.prevCs = csVal;
          break;
        }
      }
    }
  }

  // Electrical graph network tracer: traverses wires and series components to discover sources & ground nodes
  /**
   * Current through the DMM shunt (amps), for A_DC / A_AC modes.
   * In current mode the meter internally commons all three jacks, so the
   * branch currents are recovered with KCL over the wire group attached to
   * each jack (wires only — never through the meter's internal short).
   * Returns the largest group sum, which makes the reading independent of
   * which jacks the circuit uses (V/Ω + COM, 10A + COM) and of polarity.
   */
  /**
   * Collect all component pins reachable from `inst.id:pinId` via wires (and breadboard strips),
   * without crossing `inst`'s own internal shunt/short.
   */
  _collectWireGroup(inst, pinId) {
    const group = new Set();
    const queue = [`${inst.id}:${pinId}`];
    const compMap = new Map();
    for (const c of this.components) compMap.set(c.id, c);

    while (queue.length > 0) {
      const key = queue.shift();
      if (group.has(key)) continue;
      group.add(key);
      const sep = key.indexOf(':');
      const cInstId = key.slice(0, sep);
      const cPinId = key.slice(sep + 1);
      for (const w of this.wires) {
        let ni, np;
        if (w.from.instId === cInstId && w.from.pinId === cPinId) { ni = w.to.instId; np = w.to.pinId; }
        else if (w.to.instId === cInstId && w.to.pinId === cPinId) { ni = w.from.instId; np = w.from.pinId; }
        else continue;
        queue.push(`${ni}:${np}`);
      }
      // Also follow breadboard row/rail continuity if connected to a breadboard
      const comp = compMap.get(cInstId);
      if (comp && (comp.type === 'breadboard' || comp.type === 'breadboard_small') && this.engine?._breadboardGroup) {
        const grp = this.engine._breadboardGroup(cPinId);
        if (grp) {
          const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
          const bbPins = defs[comp.type]?.pins || [];
          for (const p of bbPins) {
            if (p.id !== cPinId && this.engine._breadboardGroup(p.id) === grp) {
              queue.push(`${cInstId}:${p.id}`);
            }
          }
        }
      }
    }
    return group;
  }

  /**
   * Compute net current (amps) leaving `pinId` of a series instrument/shunt into external branches.
   * Positive return value means current flows OUT of `pinId` into the circuit.
   */
  _measurePinGroupCurrent(inst, refNet, pinId, precomputedGroup = null) {
    const engine = this.engine;
    if (!engine || !refNet) return 0;
    const vNet = refNet.voltage;

    const branchResistance = (comp) => {
      switch (comp.type) {
        case 'resistor':
          return (Number(comp.props?.value) || 220)
            * (comp.props?.unit === 'kΩ' ? 1e3 : comp.props?.unit === 'MΩ' ? 1e6 : 1);
        case 'inductor':
          return Math.max(0.01, Number(comp.props?.dcr ?? 1.0) || 1.0);
        case 'bulb_12v': return 12;
        case 'led': case 'led_green': case 'led_blue':
        case 'led_yellow': case 'led_orange': case 'led_white': return 20;
        case 'diode_1n4007': return 10;
        case 'bridge_rectifier': case 'bridge_rectifier_rs804': case 'rs804': return 20;
        default: return null;
      }
    };

    const group = precomputedGroup || this._collectWireGroup(inst, pinId);

    const defs = window.ArduinoComponents?.COMPONENT_DEFS || {};
    let sum = 0;
    for (const comp of this.components) {
      if (comp.type === 'npn_transistor' || comp.type === 'pnp_transistor') {
        const rs = comp.runtimeState || {};
        const cIn = group.has(`${comp.id}:collector`);
        const bIn = group.has(`${comp.id}:base`);
        const eIn = group.has(`${comp.id}:emitter`);
        if (cIn && !bIn && !eIn) sum += (rs.ic || 0);
        else if (bIn && !cIn && !eIn) sum += (rs.ib || 0);
        else if (eIn && !cIn && !bIn) sum += (rs.ie || 0);
        continue;
      }
      if (comp.type === 'n_mosfet' || comp.type === 'p_mosfet' || comp.type === 'n_channel_mosfet' || comp.type === 'p_channel_mosfet'
        || comp.type === 'n_jfet' || comp.type === 'p_jfet' || comp.type === 'n_channel_jfet' || comp.type === 'p_channel_jfet') {
        const rs = comp.runtimeState || {};
        const dIn = group.has(`${comp.id}:drain`);
        const sIn = group.has(`${comp.id}:source`);
        const gIn = group.has(`${comp.id}:gate`);
        if (dIn && !sIn && !gIn) sum += (rs.id || 0);
        else if (sIn && !dIn && !gIn) sum += (rs.is_current ?? rs.id ?? 0);
        else if (gIn && !dIn && !sIn) sum += (rs.ig || 0);
        continue;
      }
      if (comp.type === 'dc_motor') {
        const inPin = group.has(`${comp.id}:in`);
        const gndPin = group.has(`${comp.id}:gnd`);
        if (inPin !== gndPin) {
          const speed = Number(comp.runtimeState?.speed || 0);
          if (Math.abs(speed) > 0) {
            const motorAmps = Math.abs(speed) * 0.25;
            sum += inPin ? motorAmps : -motorAmps;
          }
        }
        continue;
      }
      if (comp.type === 'potentiometer') {
        const rs = comp.runtimeState || {};
        const r1W = rs.r_1w || 5000;
        const rW2 = rs.r_w2 || 5000;
        const in1 = group.has(`${comp.id}:vcc`) || group.has(`${comp.id}:p1`) || group.has(`${comp.id}:cw`) || group.has(`${comp.id}:t1`);
        const inW = group.has(`${comp.id}:wiper`) || group.has(`${comp.id}:p2`) || group.has(`${comp.id}:out`) || group.has(`${comp.id}:w`);
        const in2 = group.has(`${comp.id}:gnd`) || group.has(`${comp.id}:p3`) || group.has(`${comp.id}:ccw`) || group.has(`${comp.id}:t2`);

        const net1 = engine.getNetForPin(comp.id, 'vcc');
        const netW = engine.getNetForPin(comp.id, 'wiper');
        const net2 = engine.getNetForPin(comp.id, 'gnd');

        if (in1 !== inW && net1 && netW) {
          const outNet = in1 ? netW : net1;
          sum += (vNet - outNet.voltage) / r1W;
        }
        if (inW !== in2 && netW && net2) {
          const outNet = inW ? net2 : netW;
          sum += (vNet - outNet.voltage) / rW2;
        }
        if (!netW && in1 !== in2 && net1 && net2) {
          const rTot = rs.r_total || (r1W + rW2);
          const outNet = in1 ? net2 : net1;
          sum += (vNet - outNet.voltage) / rTot;
        }
        continue;
      }
      if (comp.type === 'transformer') {
        const rs = comp.runtimeState || {};
        const rWinding = Math.max(0.05, Number(comp.props?.winding_r ?? 2.0) || 2.0);
        const p1In = group.has(`${comp.id}:p1`);
        const p2In = group.has(`${comp.id}:p2`);
        if (p1In !== p2In) {
          const netP1 = engine.getNetForPin(comp.id, 'p1');
          const netP2 = engine.getNetForPin(comp.id, 'p2');
          if (netP1 && netP2) {
            const outNet = p1In ? netP2 : netP1;
            sum += (vNet - outNet.voltage) / rWinding;
          }
        }
        const s1In = group.has(`${comp.id}:s1`);
        const s2In = group.has(`${comp.id}:s2`);
        if (s1In !== s2In) {
          const netS1 = engine.getNetForPin(comp.id, 's1');
          const netS2 = engine.getNetForPin(comp.id, 's2');
          if (netS1 && netS2) {
            const emf = Number(rs.emf || 0);
            if (s1In) sum += (vNet - (netS2.voltage + emf)) / rWinding;
            else sum += (vNet - (netS1.voltage - emf)) / rWinding;
          }
        }
        continue;
      }
      const r = branchResistance(comp);
      if (r == null || r <= 0) continue;
      const pins = defs[comp.type]?.pins;
      if (!pins || pins.length !== 2) continue;
      const key1 = `${comp.id}:${pins[0].id}`;
      const key2 = `${comp.id}:${pins[1].id}`;
      const in1 = group.has(key1);
      const in2 = group.has(key2);
      if (in1 === in2) continue; // both sides inside or outside
      const net1 = engine.getNetForPin(comp.id, pins[0].id);
      const net2 = engine.getNetForPin(comp.id, pins[1].id);
      if (!net1 || !net2) continue;
      const outsideNet = in1 ? net2 : net1;
      // If a resistor feeds an LED (no solve() edge on LED), use the LED's solved branch current
      if (comp.type === 'resistor' && Math.abs(vNet - outsideNet.voltage) < 1e-4
        && outsideNet.grounds.length === 0 && outsideNet.sources.length === 0) {
        let ledFound = false;
        for (const c2 of this.components) {
          if (!/^led/.test(c2.type) || !c2.runtimeState?.lit) continue;
          if (outsideNet.hasPin && (outsideNet.hasPin(c2.id, 'anode') || outsideNet.hasPin(c2.id, 'cathode'))) {
            const sign = outsideNet.hasPin(c2.id, 'anode') ? 1 : -1;
            sum += sign * ((c2.runtimeState.current_mA || 0) / 1000);
            ledFound = true;
            break;
          }
        }
        if (ledFound) continue;
      }
      sum += (vNet - outsideNet.voltage) / r;
    }
    return sum;
  }

  _mmMeasureCurrent(inst) {
    const engine = this.engine;
    const meterNet = engine.getNetForPin(inst.id, 'probe_red')
      || engine.getNetForPin(inst.id, 'probe_com');
    if (!meterNet) return 0;

    let best = 0;
    for (const pinId of ['probe_com', 'probe_red', 'probe_amp']) {
      const amps = Math.abs(this._measurePinGroupCurrent(inst, meterNet, pinId));
      if (amps > best) best = amps;
    }
    return best;
  }

  _tdsToAdc(tdsPpm, waterTempC, instId, pinId) {
    const compCoeff = 1.0 + 0.02 * (Number(waterTempC ?? 25) - 25.0);
    const tds25 = Math.max(0, Number(tdsPpm || 0) / Math.max(0.2, compCoeff));
    // Invert DFRobot TDS formula: TDS = (133.42*V^3 - 255.86*V^2 + 857.39*V) * 0.5
    let lo = 0, hi = 2.6;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) * 0.5;
      const calc = (133.42 * mid * mid * mid - 255.86 * mid * mid + 857.39 * mid) * 0.5;
      if (calc < tds25) lo = mid;
      else hi = mid;
    }
    const vOut = Math.max(0, Math.min(2.6, (lo + hi) * 0.5));
    const vRef = this._resolveAnalogVRef(instId, pinId);
    return Math.max(0, Math.min(1023, Math.round((vOut / vRef) * 1023)));
  }

  _acs712ToAdc(inst, boardInstId = null) {
    const range = Number(inst.props?.rangeAmps || 5);
    const rs = inst.runtimeState || {};
    const amps = rs.measuredCurrentA !== undefined
      ? Number(rs.measuredCurrentA)
      : Number(rs.currentA ?? inst.props?.currentA ?? 0);
    const sens = range === 30 ? 0.066 : (range === 20 ? 0.100 : 0.185);
    const vOut = Math.max(0, Math.min(5.0, 2.5 + amps * sens));
    const vRef = boardInstId
      ? this._getBoardAnalogRef(boardInstId)
      : this._resolveAnalogVRef(inst.id, 'OUT');
    return Math.max(0, Math.min(1023, Math.round((vOut / vRef) * 1023)));
  }

  _getBoardAnalogRef(boardInstId) {
    const src = (this.components || []).find(c => c.id === boardInstId);
    return (src && (src.type === 'esp32_devkit_v1' || src.type === 'esp32_s3' || src.type === 'esp32_c3'
      || src.type === 'stm32f746_disco' || src.type === 'lpc2148' || src.type === 'pico2w' || src.type === 'teensy41'))
      ? 3.3 : 5.0;
  }

  _resolveAnalogVRef(sensorInstId, sensorPinId) {
    const wt = this._getWireTarget(sensorInstId, sensorPinId);
    if (wt && wt.inst) return this._getBoardAnalogRef(wt.inst.id);
    return 5.0;
  }

  /**
   * Signed current (amps, positive = pinPlus → pinMinus) through a series shunt (INA219 / ACS712).
   * Also detects direct supply-to-ground shorts across the terminals (clamped by Bench PSU CC limit).
   */
  _measureIna219Current(inst) {
    return this._measureShuntCurrent(inst, 'VIN+', 'VIN-', Math.max(0.001, Number(inst.props?.shuntResistance ?? 0.1) || 0.1));
  }

  _measureShuntCurrent(inst, pinPlus = 'VIN+', pinMinus = 'VIN-', rShuntDefault = 0.1) {
    const engine = this.engine;
    if (!engine) return 0;
    const netInM = engine.getNetForPin(inst.id, pinMinus);
    const netInP = engine.getNetForPin(inst.id, pinPlus);
    const refNet = netInM || netInP;
    if (!refNet) return 0;

    const groupMinus = this._collectWireGroup(inst, pinMinus);
    const groupPlus = this._collectWireGroup(inst, pinPlus);
    if (inst.runtimeState) inst.runtimeState.shortCircuit = false;

    const iOutMinus = this._measurePinGroupCurrent(inst, refNet, pinMinus, groupMinus);
    const iOutPlus = this._measurePinGroupCurrent(inst, refNet, pinPlus, groupPlus);
    if (Math.abs(iOutMinus) > 1e-6 || Math.abs(iOutPlus) > 1e-6) {
      return Math.abs(iOutMinus) >= Math.abs(iOutPlus) ? iOutMinus : -iOutPlus;
    }

    // Check for a direct short across the shunt (voltage source on one terminal, 0Ω ground on the other)
    const inspectDirectPower = (grp) => {
      let bestSourceV = null;
      let currentLimitA = null;
      let hasDirectGnd = false;
      for (const comp of this.components) {
        if (comp.type === 'bench_power_supply') {
          const powered = Boolean(comp.runtimeState?.powered ?? comp.props?.powered ?? 1);
          const outOn = powered && Boolean(comp.runtimeState?.outputEnabled ?? comp.props?.outputEnabled ?? 1);
          const vSet = Number(comp.runtimeState?.voltageSet ?? comp.props?.voltageSet ?? 12.0);
          const iLim = Number(comp.runtimeState?.currentLimit ?? comp.props?.currentLimit ?? 2.5);
          if (outOn && grp.has(`${comp.id}:POS`) && vSet > 0) {
            bestSourceV = Math.max(bestSourceV ?? -Infinity, vSet);
            currentLimitA = currentLimitA === null ? iLim : Math.min(currentLimitA, iLim);
          }
          if (outOn && grp.has(`${comp.id}:NEG`) && vSet > 0) {
            bestSourceV = Math.max(bestSourceV ?? -Infinity, -vSet);
            currentLimitA = currentLimitA === null ? iLim : Math.min(currentLimitA, iLim);
          }
          if (powered && grp.has(`${comp.id}:VCC_5V`)) {
            bestSourceV = Math.max(bestSourceV ?? -Infinity, 5.0);
            currentLimitA = currentLimitA === null ? 5.0 : Math.min(currentLimitA, 5.0);
          }
          if (grp.has(`${comp.id}:GND`) || grp.has(`${comp.id}:GND_5V`)) hasDirectGnd = true;
        } else if (comp.type === 'battery') {
          if (grp.has(`${comp.id}:pos`)) {
            const v = Number(comp.runtimeState?.voltage ?? comp.props?.voltage ?? 3.7);
            bestSourceV = Math.max(bestSourceV ?? -Infinity, v);
          }
          if (grp.has(`${comp.id}:neg`)) hasDirectGnd = true;
        } else if (comp.type === 'power_5v') {
          if (grp.has(`${comp.id}:vcc`)) bestSourceV = Math.max(bestSourceV ?? -Infinity, 5.0);
        } else if (comp.type === 'power_gnd') {
          if (grp.has(`${comp.id}:gnd`)) hasDirectGnd = true;
        } else if (comp.type === 'mb102_power') {
          const powered = Boolean(comp.runtimeState?.powered ?? comp.props?.powered ?? 1);
          if (powered && (grp.has(`${comp.id}:aux_5v`) || grp.has(`${comp.id}:vcc_t`) || grp.has(`${comp.id}:vcc_b`))) {
            bestSourceV = Math.max(bestSourceV ?? -Infinity, 5.0);
          }
          if (grp.has(`${comp.id}:aux_gnd`) || grp.has(`${comp.id}:gnd_t`) || grp.has(`${comp.id}:gnd_b`)) {
            hasDirectGnd = true;
          }
        }
      }
      return { bestSourceV, currentLimitA, hasDirectGnd };
    };

    const pInfo = inspectDirectPower(groupPlus);
    const mInfo = inspectDirectPower(groupMinus);
    const rShunt = rShuntDefault;

    if (pInfo.bestSourceV !== null && mInfo.hasDirectGnd) {
      const rawA = Math.abs(pInfo.bestSourceV) / rShunt;
      const limitedA = pInfo.currentLimitA !== null ? Math.min(rawA, pInfo.currentLimitA) : rawA;
      if (inst.runtimeState) {
        inst.runtimeState.shortCircuit = true;
        inst.runtimeState._shortGroundedSide = pinMinus;
      }
      return pInfo.bestSourceV >= 0 ? limitedA : -limitedA;
    }
    if (mInfo.bestSourceV !== null && pInfo.hasDirectGnd) {
      const rawA = Math.abs(mInfo.bestSourceV) / rShunt;
      const limitedA = mInfo.currentLimitA !== null ? Math.min(rawA, mInfo.currentLimitA) : rawA;
      if (inst.runtimeState) {
        inst.runtimeState.shortCircuit = true;
        inst.runtimeState._shortGroundedSide = pinPlus;
      }
      return mInfo.bestSourceV >= 0 ? -limitedA : limitedA;
    }

    return 0;
  }

  /* ── 555 timer ──────────────────────────────────────────────────
     Driven from _updateSimStateInner. `now` is injectable so tests can
     step time deterministically instead of waiting on Date.now(). */
  _updateIc555(inst, now = Date.now()) {
    const sim = window.ArduinoSim;
    const rs = inst.runtimeState;
    if (!sim || !sim.pinStates) return;

    const outPin = this._getConnectedPinNum(inst.id, 'OUT');
    const disPin = this._getConnectedPinNum(inst.id, 'DIS');
    const thrPin = this._getConnectedPinNum(inst.id, 'THR');
    const trigPin = this._getConnectedPinNum(inst.id, 'TRIG');

    const write = (pin, val) => { if (pin !== null) sim.pinStates[`pin_${pin}`] = val; };

    // Power sanity: no supply or no return path -> output parks low
    const hasVcc = this._tracePinNet(inst.id, 'VCC').sources.some(s => s.voltage >= 4.5);
    const hasGnd = this._tracePinNet(inst.id, 'GND').grounds.length > 0;
    if (!hasVcc || !hasGnd) {
      rs.outHigh = false;
      rs.OUT = 0;
      rs.DIS = 255;
      rs.pulseProgress = 0;
      write(outPin, 0);
      write(disPin, 255);
      return;
    }

    // RST is active-low: an explicit ground (or a board pin driven LOW) resets.
    // Floating / tied to VCC leaves the timer running.
    const resetActive = this._tracePinNet(inst.id, 'RST').grounds.length === 0;
    if (!resetActive) {
      rs.outHigh = false;
      rs.OUT = 0;
      rs.DIS = 0;
      rs._mState = 'idle';
      rs._capVoltage = 0;
      rs.pulseProgress = 0;
      write(outPin, 0);
      write(disPin, 0);
      return;
    }

    const mode = inst.props?.mode === 'monostable' ? 'monostable' : 'astable';
    if (rs._mode !== mode) {
      rs._mode = mode;
      rs._capVoltage = 0;
      rs._mState = 'idle';
      rs.outHigh = false;
      rs.pulseProgress = 0;
      delete rs.tPulse;
      delete rs._pulseT0;
    }

    if (rs._lastTime == null) rs._lastTime = now;
    if (rs._capVoltage === undefined) rs._capVoltage = 0;
    const dt = Math.max(0, (now - rs._lastTime) / 1000);
    rs._lastTime = now;

    const { r1, r2, capC } = this._resolve555RC(inst);

    if (mode === 'monostable') {
      this._step555Monostable(inst, now, r1, capC);
    } else {
      this._step555Astable(inst, dt, r1, r2, capC);
    }

    const outVal = rs.outHigh ? 255 : 0;
    // DIS is released while the timing cap charges and pulled to GND to
    // discharge it — it must never read as a ground during the charge phase.
    const disVal = rs.outHigh ? 255 : 0;
    rs.OUT = outVal;
    rs.DIS = disVal;
    write(outPin, outVal);
    write(disPin, disVal);

    const vccNet = this._tracePinNet(inst.id, 'VCC');
    const vccSource = vccNet.sources.sort((a, b) => b.voltage - a.voltage)[0];
    const vccVoltage = (vccSource && vccSource.voltage > 0) ? vccSource.voltage : 5.0;

    const capVolts = (rs._capVoltage || 0) * vccVoltage;
    rs.TRIG = capVolts;
    rs.THR = capVolts;
    rs.capVoltage = capVolts;

    const capScaled = Math.round(rs._capVoltage * 255);
    write(thrPin, capScaled);
    write(trigPin, capScaled);

    if (sim.pinStates) {
      sim.pinStates[`${inst.id}_TRIG`] = capVolts;
      sim.pinStates[`${inst.id}_THR`] = capVolts;
      sim.pinStates[`${inst.id}_OUT`] = rs.outHigh ? vccVoltage : 0;
      sim.pinStates[`${inst.id}_DIS`] = rs.outHigh ? vccVoltage : 0;
      sim.pinStates[`${inst.id}_CV`] = vccVoltage * (2 / 3);
    }

    if (this.components) {
      for (const pid of ['THR', 'TRIG']) {
        for (const link of this._linksOnPin(inst, pid)) {
          const cap = this.components.find(c => c.id === link.instId);
          if (cap && cap.type === 'capacitor') {
            if (!cap.runtimeState) cap.runtimeState = {};
            cap.runtimeState.voltage = capVolts;
            if (sim.pinStates) sim.pinStates[`${cap.id}_pos`] = capVolts;
          }
        }
      }
    }
  }

  /* Monostable (one-shot): a TRIG pulse at/below 1/3 VCC asserts OUT for
     t = 1.1 · R · C, then the cap reaches 2/3 VCC and OUT drops again.
     The trigger is level-sensitive, exactly as in the datasheet: holding
     TRIG low keeps OUT asserted and holds the cap discharged. */
  _step555Monostable(inst, now, rTiming, capC) {
    const rs = inst.runtimeState;

    // 1.1·R·C when the timing network resolves, else the pulseTime prop
    let tPulse = (rTiming && capC) ? 1.1 * rTiming * capC : 0;
    if (!(tPulse > 0)) tPulse = Math.max(0.01, Number(inst.props.pulseTime) || 1);
    rs.tPulse = tPulse;

    const trigLow = this._tracePinNet(inst.id, 'TRIG').grounds.length > 0;

    if (trigLow) {
      rs._mState = 'timing';
      rs._pulseT0 = now;
      rs.outHigh = true;
      rs._capVoltage = 0;
      rs.pulseProgress = 0;
      return;
    }

    if (rs._mState !== 'timing') {
      rs.outHigh = false;
      rs._capVoltage = 0;
      rs.pulseProgress = 0;
      return;
    }

    const frac = Math.min(1, (now - rs._pulseT0) / 1000 / tPulse);
    rs.pulseProgress = frac;
    rs._capVoltage = frac * (2 / 3); // ramp toward the 2/3·VCC threshold
    if (frac >= 1) {
      rs._mState = 'idle';
      rs.outHigh = false;
      rs._capVoltage = 0;
      rs.pulseProgress = 0;
    }
  }

  /* Astable: free-running oscillator, charging toward 2/3·VCC and
     discharging toward 1/3·VCC through R1/R2/C. */
  _step555Astable(inst, dt, r1, r2, capC) {
    const rs = inst.runtimeState;

    let tHigh, tLow;
    if (r1 != null && r2 != null && capC != null && capC > 0 && r1 > 0 && r2 > 0) {
      // Real 555 astable formulas
      tHigh = 0.693 * (r1 + r2) * capC;
      tLow = 0.693 * r2 * capC;
    } else {
      // Fallback to props when components not resolved
      const freq = inst.props.frequency || 1000;
      const duty = (inst.props.dutyCycle || 50) / 100;
      const period = 1 / freq;
      tHigh = period * duty;
      tLow = period * (1 - duty);
    }
    rs.tHigh = tHigh;
    rs.tLow = tLow;

    const vThresh = 2 / 3;
    const vTrig = 1 / 3;

    // Slew durations matching the 0.8 / tHalf rate
    const chargeDuration = (1 / 3) / 0.8 * tHigh;
    const dischargeDuration = (1 / 3) / 0.8 * tLow;

    if (rs._capVoltage === undefined) rs._capVoltage = 0;
    if (rs.outHigh === undefined || rs._capVoltage <= vTrig) {
      rs.outHigh = true;
    }
    if (rs._phaseElapsed == null) rs._phaseElapsed = 0;

    let cv = rs._capVoltage;
    if (rs.outHigh) {
      if (rs._phaseState !== 'charge') {
        rs._phaseState = 'charge';
        rs._phaseElapsed = 0;
      }
      rs._phaseElapsed += dt;
      const frac = Math.min(1.0, rs._phaseElapsed / chargeDuration);
      // Exponential capacitor charging curve from 1/3 to 2/3:
      cv = 1.0 - (2 / 3) * Math.pow(2, -frac);
      if (frac >= 1.0 || cv >= vThresh) {
        rs.outHigh = false;
        rs._phaseState = 'discharge';
        rs._phaseElapsed = 0;
        cv = vThresh;
      }
    } else {
      if (rs._phaseState !== 'discharge') {
        rs._phaseState = 'discharge';
        rs._phaseElapsed = 0;
      }
      rs._phaseElapsed += dt;
      const frac = Math.min(1.0, rs._phaseElapsed / dischargeDuration);
      // Exponential capacitor discharging curve from 2/3 to 1/3:
      cv = (2 / 3) * Math.pow(2, -frac);
      if (frac >= 1.0 || cv <= vTrig) {
        rs.outHigh = true;
        rs._phaseState = 'charge';
        rs._phaseElapsed = 0;
        cv = vTrig;
      }
    }
    rs._capVoltage = cv;
  }

  /* One wire endpoint of `ic`'s pin, as { instId, pinId }. */
  _linksOnPin(ic, pinId) {
    const out = [];
    for (const w of this.wires) {
      if (w.from.instId === ic.id && w.from.pinId === pinId) out.push({ instId: w.to.instId, pinId: w.to.pinId });
      else if (w.to.instId === ic.id && w.to.pinId === pinId) out.push({ instId: w.from.instId, pinId: w.from.pinId });
    }
    return out;
  }

  _compsOnPin(ic, pinId, type) {
    const out = [];
    for (const link of this._linksOnPin(ic, pinId)) {
      const c = this.components.find(x => x.id === link.instId);
      if (c && c.type === type) out.push(c);
    }
    return out;
  }

  _ohmsOf(c) {
    let v = c.runtimeState?.value ?? c.props?.value ?? 0;
    const u = c.runtimeState?.unit || c.props?.unit || 'Ω';
    if (u === 'kΩ') v *= 1e3;
    else if (u === 'MΩ') v *= 1e6;
    return v;
  }

  _faradsOf(c) {
    let v = c.runtimeState?.value ?? c.props?.value ?? 0;
    const u = c.runtimeState?.unit || c.props?.unit || 'F';
    if (u === 'µF') v *= 1e-6;
    else if (u === 'nF') v *= 1e-9;
    else if (u === 'pF') v *= 1e-12;
    else if (u === 'mF') v *= 1e-3;
    return v;
  }

  /* Resolve R1, R2 and the timing cap of a 555 from its wiring.
       R1 : VCC -> DIS/THR   (or a 5 V rail -> DIS/THR)
       R2 : DIS <-> THR
       C  : THR/TRIG -> ground
     Resistors that only touch TRIG (trigger pull-ups), CV or OUT are not
     timing components and are deliberately ignored. */
  _resolve555RC(ic) {
    let r1 = null, r2 = null, capC = null;

    const resistors = new Map();
    for (const pid of ['VCC', 'DIS', 'THR', 'TRIG']) {
      for (const c of this._compsOnPin(ic, pid, 'resistor')) resistors.set(c.id, c);
    }

    for (const [, r] of resistors) {
      const icPins = [];
      const far = [];
      for (const w of this.wires) {
        if (w.from.instId !== r.id && w.to.instId !== r.id) continue;
        const other = w.from.instId === r.id ? w.to : w.from;
        if (other.instId === ic.id) icPins.push(other.pinId);
        else far.push(other);
      }
      const touchesDis = icPins.includes('DIS');
      const touchesThr = icPins.includes('THR');
      const ohms = this._ohmsOf(r);

      if (icPins.includes('VCC') && (touchesDis || touchesThr)) {
        if (r1 == null) r1 = ohms;
      } else if (touchesDis && touchesThr) {
        if (r2 == null) r2 = ohms;
      } else if (r1 == null && (touchesDis || touchesThr)
        && far.some(f => this._tracePinNet(f.instId, f.pinId).sources.some(s => s.voltage >= 4.5))) {
        r1 = ohms;
      }
    }

    const defs = (window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS) || {};
    const capPinIds = ((defs.capacitor && defs.capacitor.pins) || []).map(p => p.id);
    for (const pid of ['THR', 'TRIG']) {
      for (const link of this._linksOnPin(ic, pid)) {
        const cap = this.components.find(c => c.id === link.instId);
        if (!cap || cap.type !== 'capacitor') continue;
        const farPin = capPinIds.find(id => id !== link.pinId);
        if (!farPin) continue;
        if (this._tracePinNet(cap.id, farPin).grounds.length > 0) {
          capC = this._faradsOf(cap);
          break;
        }
      }
      if (capC != null) break;
    }

    return { r1, r2, capC };
  }

  _tracePinNet(startInstId, startPinId, skipInternalTypes) {
    if (!this._directContacts) {
      this._directContacts = this._getDirectContacts();
    }
    const queue = [{ instId: startInstId, pinId: startPinId, resistance: 0 }];
    const visited = new Set();
    const sources = [];
    const grounds = [];
    skipInternalTypes = skipInternalTypes || [];

    while (queue.length > 0) {
      const current = queue.shift();
      const nodeKey = `${current.instId}:${current.pinId}`;

      const inst = this.components.find(c => c.id === current.instId);
      if (!inst) continue;

      // Allow ground pins to be re-visited (for parallel path resistance calculation)
      // but don't trace further from them
      const isGroundPin = this._isGroundPin(inst, current.pinId);
      if (isGroundPin) {
        grounds.push({ type: 'gnd', instId: inst.id, pinId: current.pinId, resistance: current.resistance });
        continue;
      }

      if (visited.has(nodeKey)) {
        // Parallel path discovery: follow wires-only from visited node to find ground/source pins
        const wq = [{ iid: current.instId, pid: current.pinId, d: 0 }];
        const wv = new Set();
        while (wq.length > 0) {
          const wn = wq.shift();
          const wk = wn.iid + ':' + wn.pid;
          if (wv.has(wk) || wn.d > 10) continue;
          wv.add(wk);
          for (const w of this.wires) {
            let ni, np;
            if (w.from.instId === wn.iid && w.from.pinId === wn.pid) { ni = w.to.instId; np = w.to.pinId; }
            else if (w.to.instId === wn.iid && w.to.pinId === wn.pid) { ni = w.from.instId; np = w.from.pinId; }
            else continue;
            const ninst = this.components.find(c => c.id === ni);
            if (!ninst) continue;
            if (this._isGroundPin(ninst, np)) {
              grounds.push({ type: 'gnd', instId: ni, pinId: np, resistance: current.resistance });
            } else {
              wq.push({ iid: ni, pid: np, d: wn.d + 1 });
            }
          }
        }
        continue;
      }
      visited.add(nodeKey);

      // 1. Arduino Uno / Nano Pins
      if (inst.type === 'arduino_uno' || inst.type === 'arduino_nano') {
        const pinId = current.pinId;
        if (pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND_D' || pinId === 'GND' || pinId === 'GND3') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId, resistance: current.resistance });
        } else if (pinId === '5V' || pinId === 'VIN' || pinId === '5V2' || pinId === 'IOREF') {
          sources.push({ type: '5v', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        } else if (pinId === '3V3') {
          sources.push({ type: '3v3', voltage: 3.3, rawVal: 168, resistance: current.resistance });
        } else if (pinId === 'RST' || pinId === 'RST1' || pinId === 'RST2') {
          sources.push({ type: 'pullup', voltage: 5.0, rawVal: 255, resistance: current.resistance + 10000 });
        } else {
          // Digital or Analog pin (D0—D13, A0—A5)
          const pinNum = this._pinToNumber(pinId);
          const pinKey = `pin_${pinNum}`;
          const sim = this._getSimForInst(inst);
          const rawVal = sim && sim.pinStates ? (sim.pinStates[pinKey] || 0) : 0;
          const isTone = Boolean(sim && typeof sim.isToneActive === 'function' && sim.isToneActive(pinKey));

          if (rawVal > 0 || isTone) {
            const voltage = isTone ? 2.5 : (5.0 * (rawVal > 1 ? (rawVal / 255) : 1.0));
            sources.push({ type: 'digital', pinNum, pinKey, voltage, rawVal: isTone ? 128 : rawVal, isTone, resistance: current.resistance });
          } else {
            // Pin is LOW (0V) -> can act as current sink (GND)
            grounds.push({ type: 'digital_low', pinNum, pinKey, resistance: current.resistance });
          }
        }
        continue;
      }

      // 1b. ESP32 Family Pins (DevKit V1 / S3 / C3 / CAM)
      if (inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam') {
        const pinId = current.pinId;
        if (pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND3' || pinId === 'GND') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId, resistance: current.resistance });
        } else if (pinId === 'VIN' || pinId === '5V' || pinId === 'VCC') {
          sources.push({ type: '5v', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        } else if (pinId === '3V3') {
          sources.push({ type: '3v3', voltage: 3.3, rawVal: 168, resistance: current.resistance });
        } else if (pinId === 'EN') {
          // Reset line — not a usable GPIO
        } else {
          // GPIO (D0—D35), analog ADC pins (VP/VN/D32—D35), UART (TX0/RX0)
          const pinNum = this._pinToNumber(pinId);
          const pinKey = `pin_${pinNum}`;
          const sim = this._getSimForInst(inst);
          const rawVal = sim && sim.pinStates ? (sim.pinStates[pinKey] || 0) : 0;
          const isTone = Boolean(sim && typeof sim.isToneActive === 'function' && sim.isToneActive(pinKey));

          if (rawVal > 0 || isTone) {
            const voltage = isTone ? 1.65 : (3.3 * (rawVal > 1 ? (rawVal / 255) : 1.0));
            sources.push({ type: 'digital', pinNum, pinKey, voltage, rawVal: isTone ? 128 : rawVal, isTone, resistance: current.resistance });
          } else {
            grounds.push({ type: 'digital_low', pinNum, pinKey, resistance: current.resistance });
          }
        }
        continue;
      }

      // 1d. Raspberry Pi Pico 2 W Pins (3.3V logic)
      if (inst.type === 'pico2w') {
        const pinId = current.pinId;
        if (pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND3' || pinId === 'GND4' || pinId === 'GND5' || pinId === 'GND6' || pinId === 'GND7' || pinId === 'AGND') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId, resistance: current.resistance });
        } else if (pinId === 'VBUS') {
          sources.push({ type: '5v', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        } else if (pinId === '3V3OUT' || pinId === '3V3') {
          sources.push({ type: '3v3', voltage: 3.3, rawVal: 168, resistance: current.resistance });
        } else if (pinId === 'VSYS' || pinId === '3V3EN' || pinId === 'RUN' || pinId === 'ADCREF') {
          // System pins — not user GPIOs
        } else {
          // GPIO (GP0—GP28)
          const pinNum = this._pinToNumber(pinId);
          const pinKey = `pin_${pinNum}`;
          const sim = this._getSimForInst(inst);
          const rawVal = sim && sim.pinStates ? (sim.pinStates[pinKey] || 0) : 0;
          const isTone = Boolean(sim && typeof sim.isToneActive === 'function' && sim.isToneActive(pinKey));

          if (rawVal > 0 || isTone) {
            const voltage = isTone ? 1.65 : (3.3 * (rawVal > 1 ? (rawVal / 255) : 1.0));
            sources.push({ type: 'digital', pinNum, pinKey, voltage, rawVal: isTone ? 128 : rawVal, isTone, resistance: current.resistance });
          } else {
            grounds.push({ type: 'digital_low', pinNum, pinKey, resistance: current.resistance });
          }
        }
        continue;
      }

      // 1e. Teensy 4.1 Pins (3.3V logic)
      if (inst.type === 'teensy41') {
        const pinId = current.pinId;
        if (pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND3' || pinId === 'GND' || pinId === 'AGND') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId, resistance: current.resistance });
        } else if (pinId === 'VIN' || pinId === '5V') {
          sources.push({ type: '5v', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        } else if (pinId === '3V3_1' || pinId === '3V3_2' || pinId === '3V3' || pinId === '3.3V') {
          sources.push({ type: '3v3', voltage: 3.3, rawVal: 168, resistance: current.resistance });
        } else if (pinId === 'PROGRAM') {
          // Program button line
        } else {
          // GPIO (0—41 / A0—A17)
          const pinNum = this._pinToNumber(pinId);
          const pinKey = `pin_${pinNum}`;
          const sim = this._getSimForInst(inst);
          const rawVal = sim && sim.pinStates ? (sim.pinStates[pinKey] || 0) : 0;
          const isTone = Boolean(sim && typeof sim.isToneActive === 'function' && sim.isToneActive(pinKey));

          if (rawVal > 0 || isTone) {
            const voltage = isTone ? 1.65 : (3.3 * (rawVal > 1 ? (rawVal / 255) : 1.0));
            sources.push({ type: 'digital', pinNum, pinKey, voltage, rawVal: isTone ? 128 : rawVal, isTone, resistance: current.resistance });
          } else {
            grounds.push({ type: 'digital_low', pinNum, pinKey, resistance: current.resistance });
          }
        }
        continue;
      }

      // 1f. LPC2148 SmartX Board Pins (3.3V logic + 10-bit DAC on P0.25)
      if (inst.type === 'lpc2148') {
        const pinId = current.pinId;
        if (pinId === 'GND1' || pinId === 'GND2') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId, resistance: current.resistance });
        } else if (pinId === 'VCC') {
          sources.push({ type: '3v3', voltage: 3.3, rawVal: 168, resistance: current.resistance });
        } else if (pinId === 'VBUS') {
          sources.push({ type: '5v', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        } else if (pinId === 'RST') {
          sources.push({ type: 'pullup', voltage: 3.3, rawVal: 168, resistance: current.resistance + 10000 });
        } else {
          const pinNum = this._pinToNumber(pinId);
          const pinKey = `pin_${pinNum}`;
          const sim = this._getSimForInst(inst);
          const dacV = sim?._dacVoltages?.[pinKey];
          if (dacV !== undefined) {
            if (dacV > 0) {
              sources.push({ type: 'dac', pinNum, pinKey, voltage: dacV, rawVal: Math.round((dacV / 3.3) * 255), resistance: current.resistance });
            } else {
              grounds.push({ type: 'dac_low', pinNum, pinKey, resistance: current.resistance });
            }
          } else {
            const rawVal = sim && sim.pinStates ? (sim.pinStates[pinKey] || 0) : 0;
            if (rawVal > 0) {
              const voltage = 3.3 * (rawVal > 1 ? (rawVal / 255) : 1.0);
              sources.push({ type: 'digital', pinNum, pinKey, voltage, rawVal, resistance: current.resistance });
            } else {
              grounds.push({ type: 'digital_low', pinNum, pinKey, resistance: current.resistance });
            }
          }
        }
        continue;
      }

      // 1c. Intel 8085 / 8051 Pins
      if (inst.type === 'intel_8085' || inst.type === 'intel_8051') {
        const pinId = current.pinId;
        if (pinId === 'GND' || pinId === 'GND1' || pinId === 'GND2') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId, resistance: current.resistance });
        } else if (pinId === 'VCC' || pinId === 'VCC2' || pinId === 'VCC5') {
          sources.push({ type: '5v', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        } else {
          const pinNum = this._pinToNumber(pinId);
          const pinKey = `pin_${pinNum}`;
          const sim = this._getSimForInst(inst);
          const rawVal = sim && sim.pinStates ? (sim.pinStates[pinKey] || 0) : 0;
          if (rawVal > 0) {
            const voltage = 5.0 * (rawVal > 1 ? (rawVal / 255) : 1.0);
            sources.push({ type: 'digital', pinNum, pinKey, voltage, rawVal, resistance: current.resistance });
          } else {
            grounds.push({ type: 'digital_low', pinNum, pinKey, resistance: current.resistance });
          }
        }
        continue;
      }

      // 1c2. Industrial PLC Pins (5V Arduino-backed I/O + 24V/COM rails)
      if (inst.type === 'industrial_plc') {
        const pinId = current.pinId;
        if (pinId === 'COM') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId, resistance: current.resistance });
        } else if (pinId === '24V') {
          sources.push({ type: '24v', voltage: 24.0, rawVal: 255, resistance: current.resistance });
        } else if (!/^I0_\d+$/.test(pinId) && !/^AI0_\d+$/.test(pinId)) {
          const pinNum = this._pinToNumber(pinId);
          if (pinNum != null) {
            const pinKey = `pin_${pinNum}`;
            const sim = this._getSimForInst(inst);
            const rawVal = sim && sim.pinStates ? (sim.pinStates[pinKey] || 0) : 0;
            if (rawVal > 0) {
              const voltage = 5.0 * (rawVal > 1 ? (rawVal / 255) : 1.0);
              sources.push({ type: 'digital', pinNum, pinKey, voltage, rawVal, resistance: current.resistance });
            } else {
              grounds.push({ type: 'digital_low', pinNum, pinKey, resistance: current.resistance });
            }
          }
        }
        continue;
      }

      // 2. Power and Ground components
      if (inst.type === 'power_5v') {
        sources.push({ type: '5v', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        continue;
      }
      if (inst.type === 'power_gnd') {
        grounds.push({ type: 'gnd', instId: inst.id, pinId: 'gnd', resistance: current.resistance });
        continue;
      }

      if (inst.type === 'battery') {
        const battV = this._getBatteryPosVoltage(inst);
        if (current.pinId === 'pos' && battV > 0) {
          sources.push({ type: 'battery', voltage: battV, rawVal: 255, resistance: current.resistance, instId: inst.id, pinId: 'pos' });
        }
        // Only the bottom cell of a series stack is a true ground;
        // intermediate NEG pins sit at elevated potential.
        if (current.pinId === 'neg' && !this._batteryNegIsIntermediate(inst)) {
          grounds.push({ type: 'gnd', instId: inst.id, pinId: 'neg', resistance: current.resistance });
        }
        continue;
      }

      // 2b. MB102 Breadboard Power Supply
      if (inst.type === 'mb102_power') {
        const mbPowered = Boolean(inst.runtimeState?.powered ?? inst.props?.powered ?? 1);
        const topV = inst.runtimeState?.topVoltage ?? inst.props?.topVoltage ?? '5V';
        const botV = inst.runtimeState?.bottomVoltage ?? inst.props?.bottomVoltage ?? '3.3V';
        const voltageMap = { '5V': 5.0, '3.3V': 3.3, 'OFF': 0 };

        if (mbPowered) {
          if (current.pinId === 'vcc_t' && voltageMap[topV] > 0) {
            sources.push({ type: topV, voltage: voltageMap[topV], rawVal: 255, resistance: current.resistance, instId: inst.id, pinId: 'vcc_t' });
          }
          if (current.pinId === 'vcc_b' && voltageMap[botV] > 0) {
            sources.push({ type: botV, voltage: voltageMap[botV], rawVal: 168, resistance: current.resistance, instId: inst.id, pinId: 'vcc_b' });
          }
          if (current.pinId === 'aux_5v') {
            sources.push({ type: '5V', voltage: 5.0, rawVal: 255, resistance: current.resistance, instId: inst.id, pinId: 'aux_5v' });
          }
          if (current.pinId === 'aux_3v3') {
            sources.push({ type: '3.3V', voltage: 3.3, rawVal: 168, resistance: current.resistance, instId: inst.id, pinId: 'aux_3v3' });
          }
        }
        if (current.pinId === 'gnd_t' || current.pinId === 'gnd_b' || current.pinId === 'aux_gnd') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId: current.pinId, resistance: current.resistance });
        }
        // Do NOT continue — let wire-following at bottom of loop execute
        // so the trace can leave the mb102_power through connected wires
      }

      // 2c. Benchtop DC Power Supply (split-rail: +V, -V, GND, 5V)
      if (inst.type === 'bench_power_supply') {
        const bsPowered = Boolean(inst.runtimeState?.powered ?? inst.props?.powered ?? 1);
        const bsOutOn = bsPowered && Boolean(inst.runtimeState?.outputEnabled ?? inst.props?.outputEnabled ?? 1);
        const vSet = Number(inst.runtimeState?.voltageSet ?? inst.props?.voltageSet ?? 12.0);

        if (current.pinId === 'POS' && bsOutOn && vSet > 0) {
          sources.push({ type: 'bench_v+', voltage: vSet, rawVal: 255, resistance: current.resistance });
        }
        if (current.pinId === 'NEG' && bsOutOn && vSet > 0) {
          sources.push({ type: 'bench_v-', voltage: -vSet, rawVal: 0, resistance: current.resistance });
        }
        if (current.pinId === 'GND') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId: current.pinId, resistance: current.resistance });
        }

        if (bsPowered && current.pinId === 'VCC_5V') {
          sources.push({ type: '5V_fixed', voltage: 5.0, rawVal: 255, resistance: current.resistance });
        }
        if (bsPowered && current.pinId === 'GND_5V') {
          grounds.push({ type: 'gnd', instId: inst.id, pinId: current.pinId, resistance: current.resistance });
        }
        // Do NOT continue — let wire-following at bottom of loop execute
        // so the trace can leave the bench_supply through connected wires
      }

      // 3. Resistor & Inductor internal pass-through (p1 <-> p2)
      if (inst.type === 'resistor') {
        const rVal = (Number(inst.props.value) || 220) * (inst.props.unit === 'kΩ' ? 1e3 : inst.props.unit === 'MΩ' ? 1e6 : 1);
        const otherPin = current.pinId === 'p1' ? 'p2' : 'p1';
        queue.push({
          instId: inst.id,
          pinId: otherPin,
          resistance: current.resistance + rVal,
        });
      }
      if (inst.type === 'inductor') {
        const rDc = Math.max(0.01, Number(inst.props?.dcr ?? 1.0) || 1.0);
        const otherPin = current.pinId === 'p1' ? 'p2' : 'p1';
        queue.push({
          instId: inst.id,
          pinId: otherPin,
          resistance: current.resistance + rDc,
        });
      }

      // 3b. 12V Bulb internal pass-through (anode ↔ cathode, ~12Ω nominal)
      // Non-polar filament: trace through it in either direction
      // (reverse-orientation bulbs must not hide the circuit behind them)
      if (inst.type === 'bulb_12v' && !skipInternalTypes.includes('bulb_12v')) {
        if (current.pinId === 'anode') {
          queue.push({
            instId: inst.id,
            pinId: 'cathode',
            resistance: current.resistance + 12,
          });
        } else if (current.pinId === 'cathode') {
          queue.push({
            instId: inst.id,
            pinId: 'anode',
            resistance: current.resistance + 12,
          });
        }
      }

      // 4. Push Button internal pass-through
      if (inst.type === 'push_button') {
        const isPressed = inst.runtimeState && inst.runtimeState.pressed;
        if (current.pinId === 'p1') queue.push({ instId: inst.id, pinId: 'p2', resistance: current.resistance });
        if (current.pinId === 'p2') queue.push({ instId: inst.id, pinId: 'p1', resistance: current.resistance });
        if (current.pinId === 'p3') queue.push({ instId: inst.id, pinId: 'p4', resistance: current.resistance });
        if (current.pinId === 'p4') queue.push({ instId: inst.id, pinId: 'p3', resistance: current.resistance });

        if (isPressed) {
          if (current.pinId === 'p1' || current.pinId === 'p2') {
            queue.push({ instId: inst.id, pinId: 'p3', resistance: current.resistance });
            queue.push({ instId: inst.id, pinId: 'p4', resistance: current.resistance });
          } else {
            queue.push({ instId: inst.id, pinId: 'p1', resistance: current.resistance });
            queue.push({ instId: inst.id, pinId: 'p2', resistance: current.resistance });
          }
        }
      }

      // 4b. Relay internal pass-through (COM ↔ NO when active, COM ↔ NC when inactive)
      if (inst.type === 'relay') {
        const relayOn = !!(inst.runtimeState && inst.runtimeState.active);
        if (current.pinId === 'com') {
          queue.push({ instId: inst.id, pinId: relayOn ? 'no' : 'nc', resistance: current.resistance });
        } else if (current.pinId === 'no' && relayOn) {
          queue.push({ instId: inst.id, pinId: 'com', resistance: current.resistance });
        } else if (current.pinId === 'nc' && !relayOn) {
          queue.push({ instId: inst.id, pinId: 'com', resistance: current.resistance });
        }
      }

      // 4b1. Slide switch internal pass-through (COM ↔ selected throw)
      if (inst.type === 'slide_switch') {
        const sel = typeof window._slideSwitchThrow === 'function'
          ? window._slideSwitchThrow(inst) : 'a';
        if (current.pinId === 'com') {
          queue.push({ instId: inst.id, pinId: sel, resistance: current.resistance });
        } else if (current.pinId === sel) {
          queue.push({ instId: inst.id, pinId: 'com', resistance: current.resistance });
        }
      }

      // 4b2. SSR channel pass-through (outNa ↔ outNb when channel N is on)
      if (inst.type === 'ssr_8ch') {
        const m = /^out(\d)([ab])$/.exec(current.pinId);
        if (m) {
          const chList = (inst.runtimeState && inst.runtimeState.channels) || [];
          const chOn = !!chList[Number(m[1]) - 1];
          if (chOn) {
            queue.push({
              instId: inst.id,
              pinId: `out${m[1]}${m[2] === 'a' ? 'b' : 'a'}`,
              resistance: current.resistance,
            });
          }
        }
      }

      // 4b0. Multimeter pass-through in current mode (jacks commoned, 0Ω)
      if (inst.type === 'multimeter') {
        const mmMode = inst.props?.mode || inst.runtimeState?.mode || 'V_DC';
        if (mmMode === 'A_DC' || mmMode === 'A_AC') {
          if (current.pinId === 'probe_red' || current.pinId === 'probe_amp') {
            queue.push({ instId: inst.id, pinId: 'probe_com', resistance: current.resistance });
          } else if (current.pinId === 'probe_com') {
            queue.push({ instId: inst.id, pinId: 'probe_red', resistance: current.resistance });
            queue.push({ instId: inst.id, pinId: 'probe_amp', resistance: current.resistance });
          }
        }
      }

      // 4b0b. INA219 / ACS712 series shunt pass-through
      if (inst.type === 'ina219') {
        const rShunt = Math.max(0.001, Number(inst.props?.shuntResistance ?? 0.1) || 0.1);
        if (current.pinId === 'VIN+') {
          queue.push({ instId: inst.id, pinId: 'VIN-', resistance: current.resistance + rShunt });
        } else if (current.pinId === 'VIN-') {
          queue.push({ instId: inst.id, pinId: 'VIN+', resistance: current.resistance + rShunt });
        }
      } else if (inst.type === 'acs712') {
        const rShunt = 0.002;
        if (current.pinId === 'IP+') {
          queue.push({ instId: inst.id, pinId: 'IP-', resistance: current.resistance + rShunt });
        } else if (current.pinId === 'IP-') {
          queue.push({ instId: inst.id, pinId: 'IP+', resistance: current.resistance + rShunt });
        }
      }

      // 4b1. Digital IC output pins act as voltage sources
      if (inst.type === 'ic_555') {
        const rs = inst.runtimeState || {};
        if (current.pinId === 'OUT') {
          const rawVal = rs.OUT != null ? rs.OUT : (rs.outHigh ? 255 : 0);
          if (rawVal > 0) {
            sources.push({ type: 'ic_out', voltage: 5.0, rawVal: 255, resistance: current.resistance });
          } else {
            grounds.push({ type: 'ic_out_low', resistance: current.resistance });
          }
        } else if (current.pinId === 'DIS') {
          if (!rs.outHigh && rs.DIS === 0) {
            grounds.push({ type: 'ic_out_low', resistance: current.resistance });
          }
        } else if (current.pinId === 'TRIG' || current.pinId === 'THR') {
          const v = rs.capVoltage != null ? rs.capVoltage : ((rs._capVoltage || 0) * 5.0);
          sources.push({ type: 'ic_555_cap', voltage: v, rawVal: Math.round(v * 51), resistance: current.resistance });
        }
      }
      const IC_OUTPUT_PINS = {
        ic_555: ['OUT'],
        ic_74hc04: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
        ic_74hc00: ['Y1', 'Y2', 'Y3', 'Y4'],
        ic_74hc08: ['Y1', 'Y2', 'Y3', 'Y4'],
        ic_74hc32: ['Y1', 'Y2', 'Y3', 'Y4'],
        ic_74hc595: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHn'],
        ic_74hc138: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'],
        ic_74hc245: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'],
        ic_74hc74: ['Q1', 'Q1n', 'Q2', 'Q2n'],
        ic_74hc165: ['Q7', 'Q7n'],
        ic_74hc193: ['Q0', 'Q1', 'Q2', 'Q3', 'TCU', 'TCD'],
        ic_74hc47: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
        ic_74hc148: ['A0', 'A1', 'A2', 'GS', 'EO'],
        ic_74hc02: ['Y1', 'Y2', 'Y3', 'Y4'],
        ic_74hc86: ['Y1', 'Y2', 'Y3', 'Y4'],
        ic_74hc139: ['Y0_1', 'Y1_1', 'Y2_1', 'Y3_1', 'Y0_2', 'Y1_2', 'Y2_2', 'Y3_2'],
        ic_74hc153: ['Y1', 'Y2'],
        ic_74hc164: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'],
        ic_74hc4017: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q59'],
        lm741: ['OUT'],
        lm358: ['1OUT', '2OUT'],
        lm393: ['1OUT', '2OUT'],
        lm324: ['1OUT', '2OUT', '3OUT', '4OUT'],
        cd4066: ['SIG1B', 'SIG2B', 'SIG3B', 'SIG4B'],
        ic_74hc14: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
        ic_74hc283: ['S1', 'S2', 'S3', 'S4', 'C4'],
        ic_74hc85: ['QA_GT_B', 'QA_EQ_B', 'QA_LT_B'],
        ic_74hc151: ['Y', 'W'],
        ic_74hc76: ['1Q', '1Qn', '2Q', '2Qn'],
        ic_8255: ['PA0','PA1','PA2','PA3','PA4','PA5','PA6','PA7',
                  'PB0','PB1','PB2','PB3','PB4','PB5','PB6','PB7',
                  'PC0','PC1','PC2','PC3','PC4','PC5','PC6','PC7'],
        ic_dac0808: ['IOUT'],
        ic_adc0804: ['DB0', 'DB1', 'DB2', 'DB3', 'DB4', 'DB5', 'DB6', 'DB7', 'INTR'],
        ic_mcp3008: ['DOUT'],
        ic_mcp4725: ['VOUT'],
      };
      if (IC_OUTPUT_PINS[inst.type] && IC_OUTPUT_PINS[inst.type].includes(current.pinId)) {
        if (inst.type === 'ic_dac0808' || inst.type === 'ic_mcp4725') {
          const vOut = Number(inst.runtimeState?.vOut ?? 0);
          if (vOut > 0) {
            const rawVal = Math.max(0, Math.min(255, Math.round((vOut / 5.0) * 255)));
            sources.push({ type: 'ic_out', voltage: vOut, rawVal, resistance: current.resistance });
          } else {
            grounds.push({ type: 'ic_out_low', resistance: current.resistance });
          }
        } else {
        if (inst.type === 'lm741' || inst.type === 'lm358' || inst.type === 'lm324') {
          const vOut = inst.type === 'lm741'
            ? (inst.runtimeState?.vOut ?? 0)
            : (inst.runtimeState?.[current.pinId] ?? 0);
          if (vOut > 0) {
            const rawVal = Math.max(0, Math.min(255, Math.round((vOut / 5.0) * 255)));
            sources.push({ type: 'ic_out', voltage: vOut, rawVal, resistance: current.resistance });
          } else if (vOut < 0) {
            sources.push({ type: 'ic_out', voltage: vOut, rawVal: 0, resistance: current.resistance });
          } else {
            grounds.push({ type: 'ic_out_low', resistance: current.resistance });
          }
        } else {
          const rawVal = inst.runtimeState && inst.runtimeState[current.pinId] != null
            ? inst.runtimeState[current.pinId] : 0;
          if (rawVal > 0) {
            const voltage = 5.0 * (rawVal > 1 ? (rawVal / 255) : 1.0);
            sources.push({ type: 'ic_out', voltage, rawVal, resistance: current.resistance });
          } else {
            grounds.push({ type: 'ic_out_low', resistance: current.resistance });
          }
        }
        }
      }

      // 4b2. Function generator output pins act as voltage sources
      if (inst.type === 'func_gen') {
        const rs = inst.runtimeState || {};
        if (current.pinId === 'ch1_out') {
          const v = rs.ch1_voltage != null ? rs.ch1_voltage : 0;
          if (v > 0) {
            sources.push({ type: 'func_gen', voltage: v, resistance: current.resistance });
          } else {
            grounds.push({ type: 'func_gen_low', resistance: current.resistance });
          }
        } else if (current.pinId === 'ch2_out') {
          const v = rs.ch2_voltage != null ? rs.ch2_voltage : 0;
          if (v > 0) {
            sources.push({ type: 'func_gen', voltage: v, resistance: current.resistance });
          } else {
            grounds.push({ type: 'func_gen_low', resistance: current.resistance });
          }
        }
      }

      // 4c. Breadboard internal connectivity
      if (inst.type === 'breadboard' || inst.type === 'breadboard_small') {
        const defs = window.ArduinoComponents?.COMPONENT_DEFS;
        const def = defs && defs[inst.type];
        if (def) {
          const myGroup = window._breadboardGetGroup(current.pinId);
          if (myGroup) {
            for (const otherPin of def.pins) {
              if (otherPin.id === current.pinId) continue;
              const otherGroup = window._breadboardGetGroup(otherPin.id);
              if (otherGroup === myGroup) {
                queue.push({ instId: inst.id, pinId: otherPin.id, resistance: current.resistance });
              }
            }
          }
        }
      }

      // 5. Traverse connected wires
      for (const wire of this.wires) {
        if (wire.from.instId === current.instId && wire.from.pinId === current.pinId) {
          queue.push({
            instId: wire.to.instId,
            pinId: wire.to.pinId,
            resistance: current.resistance,
          });
        } else if (wire.to.instId === current.instId && wire.to.pinId === current.pinId) {
          queue.push({
            instId: wire.from.instId,
            pinId: wire.from.pinId,
            resistance: current.resistance,
          });
        }
      }

      // 5b. Traverse direct breadboard socket contacts
      if (this._directContacts) {
        const contacts = this._directContacts.get(`${current.instId}:${current.pinId}`);
        if (contacts) {
          for (const target of contacts) {
            queue.push({
              instId: target.instId,
              pinId: target.pinId,
              resistance: current.resistance,
            });
          }
        }
      }
    }

    return { sources, grounds };
  }

  /**
   * Effective voltage at a battery's POS terminal.
   * For series-cascaded batteries (POS of one wired to NEG of another) the
   * voltages add up, so walk down to the bottom of the stack and sum.
   */
  _getBatteryPosVoltage(inst) {
    const ownV = () => Number(inst.runtimeState?.voltage ?? inst.props?.voltage ?? 3.7);
    const batteries = (this.components || []).filter(c => c.type === 'battery');
    if (batteries.length <= 1) return ownV();

    // belowMap: batteryId → battery it sits on top of (NEG wired to that POS)
    const belowMap = new Map();
    for (const b of batteries) {
      for (const w of this.wires || []) {
        let otherId = null;
        if (w.from.instId === b.id && w.from.pinId === 'neg' && w.to.pinId === 'pos') {
          otherId = w.to.instId;
        } else if (w.to.instId === b.id && w.to.pinId === 'neg' && w.from.pinId === 'pos') {
          otherId = w.from.instId;
        }
        if (otherId && batteries.some(x => x.id === otherId)) {
          belowMap.set(b.id, otherId);
          break;
        }
      }
    }
    if (belowMap.size === 0) return ownV();

    // Walk down to the bottom of this battery's stack
    const chain = [];
    let current = inst;
    const visited = new Set();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      chain.unshift(current);
      const belowId = belowMap.get(current.id);
      current = belowId ? batteries.find(b => b.id === belowId) : null;
    }

    // Sum voltages from the bottom up through this battery
    let total = 0;
    for (const b of chain) {
      total += Number(b.runtimeState?.voltage ?? b.props?.voltage ?? 3.7);
    }
    return total;
  }

  /** True if this battery's NEG is wired to a lower battery's POS (series mid-cell). */
  _batteryNegIsIntermediate(inst) {
    for (const w of this.wires || []) {
      if (w.from.instId === inst.id && w.from.pinId === 'neg' && w.to.pinId === 'pos') return true;
      if (w.to.instId === inst.id && w.to.pinId === 'neg' && w.from.pinId === 'pos') return true;
    }
    return false;
  }

  // Quick check if a pin is a ground-type pin (for parallel path re-visiting)
  _isGroundPin(inst, pinId) {
    if (inst.type === 'industrial_plc') return pinId === 'COM';
    if (inst.type === 'arduino_uno' || inst.type === 'arduino_nano') {
      return pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND_D' || pinId === 'GND' || pinId === 'GND3';
    }
    if (inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam') {
      return pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND3' || pinId === 'GND';
    }
    if (inst.type === 'pico2w') {
      return pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND3' || pinId === 'GND4' || pinId === 'GND5' || pinId === 'GND6' || pinId === 'GND7' || pinId === 'AGND';
    }
    if (inst.type === 'teensy41') {
      return pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND3' || pinId === 'GND' || pinId === 'AGND';
    }
    if (inst.type === 'lpc2148') {
      return pinId === 'GND1' || pinId === 'GND2';
    }
    if (inst.type === 'intel_8085' || inst.type === 'intel_8051') {
      return pinId === 'GND' || pinId === 'GND1' || pinId === 'GND2';
    }
    if (inst.type === 'power_gnd') return true;
    if (inst.type === 'bench_power_supply') return pinId === 'GND' || pinId === 'GND_5V';
    if (inst.type === 'mb102_power') return pinId === 'gnd_t' || pinId === 'gnd_b' || pinId === 'aux_gnd';
    if (inst.type === 'battery') return pinId === 'neg';
    // Arduino / LPC2148 digital pin LOW acts as ground
    if (inst.type === 'arduino_uno' || inst.type === 'arduino_nano' || inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam' || inst.type === 'lpc2148' || inst.type === 'pico2w' || inst.type === 'teensy41' || inst.type === 'intel_8085' || inst.type === 'intel_8051' || inst.type === 'industrial_plc') {
      const pinNum = this._pinToNumber(pinId);
      if (pinNum != null) {
        const sim = window.ArduinoSim;
        const rawVal = sim && sim.pinStates ? (sim.pinStates[`pin_${pinNum}`] || 0) : 0;
        if (rawVal === 0) return true;
      }
    }
    // IC output LOW acts as ground
    const IC_OUTPUT_PINS = {
      ic_555: ['OUT'],
      ic_74hc04: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
      ic_74hc00: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc08: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc32: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc595: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHn'],
      ic_74hc138: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'],
      ic_74hc245: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'],
      ic_74hc74: ['Q1', 'Q1n', 'Q2', 'Q2n'],
      ic_74hc165: ['Q7', 'Q7n'],
      ic_74hc193: ['Q0', 'Q1', 'Q2', 'Q3', 'TCU', 'TCD'],
      ic_74hc47: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      ic_74hc148: ['A0', 'A1', 'A2', 'GS', 'EO'],
      ic_74hc02: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc86: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc139: ['Y0_1', 'Y1_1', 'Y2_1', 'Y3_1', 'Y0_2', 'Y1_2', 'Y2_2', 'Y3_2'],
      ic_74hc153: ['Y1', 'Y2'],
      ic_74hc164: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'],
      ic_74hc4017: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q59'],
      lm741: ['OUT'],
      lm358: ['1OUT', '2OUT'],
      lm393: ['1OUT', '2OUT'],
      lm324: ['1OUT', '2OUT', '3OUT', '4OUT'],
      cd4066: ['SIG1B', 'SIG2B', 'SIG3B', 'SIG4B'],
      ic_74hc14: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
      ic_74hc283: ['S1', 'S2', 'S3', 'S4', 'C4'],
      ic_74hc85: ['QA_GT_B', 'QA_EQ_B', 'QA_LT_B'],
      ic_74hc151: ['Y', 'W'],
      ic_74hc76: ['1Q', '1Qn', '2Q', '2Qn'],
      ic_8255: ['PA0','PA1','PA2','PA3','PA4','PA5','PA6','PA7',
                'PB0','PB1','PB2','PB3','PB4','PB5','PB6','PB7',
                'PC0','PC1','PC2','PC3','PC4','PC5','PC6','PC7'],
      ic_dac0808: ['IOUT'],
      ic_adc0804: ['DB0', 'DB1', 'DB2', 'DB3', 'DB4', 'DB5', 'DB6', 'DB7', 'INTR'],
      ic_mcp3008: ['DOUT'],
      ic_mcp4725: ['VOUT'],
    };
    if (IC_OUTPUT_PINS[inst.type] && IC_OUTPUT_PINS[inst.type].includes(pinId)) {
      const rawVal = inst.runtimeState && inst.runtimeState[pinId] != null ? inst.runtimeState[pinId] : 0;
      if (rawVal === 0) return true;
    }
    return false;
  }

  // Measure equivalent resistance between two pins, handling parallel paths correctly
  _measureResistanceBetween(startInstId, startPinId, targetInstId, targetPinId) {
    // Helper: get resistance value for a component
    const getResistance = (inst) => {
      if (inst.type === 'resistor') {
        return (Number(inst.props && inst.props.value) || 220)
          * (inst.props.unit === 'kΩ' ? 1e3 : inst.props.unit === 'MΩ' ? 1e6 : 1);
      }
      if (inst.type === 'diode_1n4007') return 0.7;
      if (inst.type === 'bridge_rectifier' || inst.type === 'bridge_rectifier_rs804' || inst.type === 'rs804') return 1.4;
      if (inst.type === 'bulb_12v') return 12;
      return 0;
    };

    // Build adjacency list: pinKey ← [{ pinKey, resistance }]
    const adj = new Map();
    const addEdge = (a, b, r) => {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push({ key: b, r });
      adj.get(b).push({ key: a, r });
    };

    // Register all component pins
    for (const inst of this.components) {
      const { COMPONENT_DEFS } = window.ArduinoComponents || {};
      const def = COMPONENT_DEFS && COMPONENT_DEFS[inst.type];
      if (!def || !def.pins) continue;
      for (const pin of def.pins) {
        adj.set(`${inst.id}:${pin.id}`, []);
      }
    }

    // Wire edges (zero resistance)
    for (const w of this.wires) {
      addEdge(`${w.from.instId}:${w.from.pinId}`, `${w.to.instId}:${w.to.pinId}`, 0);
    }

    // Internal pass-through for non-resistor components (zero resistance)
    for (const inst of this.components) {
      if (inst.type === 'resistor') continue; // handled separately
      const key = (pin) => `${inst.id}:${pin}`;
      if (inst.type === 'push_button') {
        const pressed = inst.runtimeState && inst.runtimeState.pressed;
        if (pressed) { addEdge(key('p1'), key('p3'), 0); addEdge(key('p2'), key('p4'), 0); }
        else { addEdge(key('p1'), key('p2'), 0); addEdge(key('p3'), key('p4'), 0); }
      } else if (inst.type === 'relay') {
        const on = inst.runtimeState && inst.runtimeState.active;
        addEdge(key('com'), key(on ? 'no' : 'nc'), 0);
      } else if (inst.type === 'slide_switch') {
        const throwPin = typeof window._slideSwitchThrow === 'function'
          ? window._slideSwitchThrow(inst) : 'a';
        addEdge(key('com'), key(throwPin), 0);
      } else if (inst.type === 'ssr_8ch') {
        const channels = (inst.runtimeState && inst.runtimeState.channels) || [];
        for (let i = 1; i <= 8; i++) {
          if (channels[i - 1]) addEdge(key(`out${i}a`), key(`out${i}b`), 0);
        }
      } else if (inst.type === 'breadboard' || inst.type === 'breadboard_small') {
        const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
        const def = defs && defs[inst.type];
        if (def) {
          const groups = {};
          for (const pin of def.pins) {
            const g = window._breadboardGetGroup && window._breadboardGetGroup(pin.id);
            if (g) { if (!groups[g]) groups[g] = []; groups[g].push(pin.id); }
          }
          for (const pinIds of Object.values(groups)) {
            for (let i = 1; i < pinIds.length; i++) addEdge(key(pinIds[0]), key(pinIds[i]), 0);
          }
        }
      } else if (inst.type === 'led' || inst.type === 'led_green' || inst.type === 'led_blue'
        || inst.type === 'led_yellow' || inst.type === 'led_orange' || inst.type === 'led_white') {
        addEdge(key('anode'), key('cathode'), 20);
      } else if (inst.type === 'bulb_12v') {
        addEdge(key('anode'), key('cathode'), 12);
      } else if (inst.type === 'diode_1n4007') {
        addEdge(key('anode'), key('cathode'), 0.7);
      } else if (inst.type === 'bridge_rectifier' || inst.type === 'bridge_rectifier_rs804' || inst.type === 'rs804') {
        addEdge(key('ac1'), key('pos'), 0.7);
        addEdge(key('ac2'), key('pos'), 0.7);
        addEdge(key('neg'), key('ac1'), 0.7);
        addEdge(key('neg'), key('ac2'), 0.7);
      } else if (inst.type === 'inductor') {
        const rDc = Math.max(0.01, Number(inst.props?.dcr ?? 1.0) || 1.0);
        addEdge(key('p1'), key('p2'), rDc);
      } else if (inst.type === 'transformer') {
        const rWinding = Math.max(0.05, Number(inst.props?.winding_r ?? 2.0) || 2.0);
        addEdge(key('p1'), key('p2'), rWinding);
        addEdge(key('s1'), key('s2'), rWinding);
      } else if (inst.type === 'potentiometer') {
        const rawRes = Number(inst.props?.resistance ?? inst.props?.value_res ?? 10000);
        const unitMult = inst.props?.unit === 'MΩ' ? 1e6 : (inst.props?.unit === 'kΩ' ? 1e3 : 1);
        const rTotal = Math.max(1, rawRes * (inst.props?.unit ? unitMult : (rawRes < 100 ? 1e3 : 1)));
        const maxVal = Math.max(1, Number(inst.props?.maxValue) || 1023);
        const rawVal = Number(inst.runtimeState?.value ?? inst.props?.value ?? 512);
        const ratio = Math.max(0, Math.min(1, rawVal / maxVal));

        const r1W = Math.max(0.01, (1 - ratio) * rTotal);
        const rW2 = Math.max(0.01, ratio * rTotal);

        addEdge(key('p1'), key('vcc'), 0);
        addEdge(key('cw'), key('vcc'), 0);
        addEdge(key('t1'), key('vcc'), 0);
        addEdge(key('p2'), key('wiper'), 0);
        addEdge(key('out'), key('wiper'), 0);
        addEdge(key('w'), key('wiper'), 0);
        addEdge(key('p3'), key('gnd'), 0);
        addEdge(key('ccw'), key('gnd'), 0);
        addEdge(key('t2'), key('gnd'), 0);

        addEdge(key('vcc'), key('wiper'), r1W);
        addEdge(key('wiper'), key('gnd'), rW2);
      }
    }

    // Resistor edges (with resistance value)
    for (const inst of this.components) {
      if (inst.type !== 'resistor') continue;
      const r = getResistance(inst);
      addEdge(`${inst.id}:p1`, `${inst.id}:p2`, Math.max(r, 0.01));
    }

    const startKey = `${startInstId}:${startPinId}`;
    const targetKey = `${targetInstId}:${targetPinId}`;

    if (!adj.has(startKey) || !adj.has(targetKey)) return Infinity;

    // Find all simple paths from start to target using DFS, collect path resistances
    const pathResistances = [];
    const maxPaths = 200; // safety limit

    const dfs = (currentKey, visited, totalR) => {
      if (pathResistances.length >= maxPaths) return;
      if (currentKey === targetKey) {
        pathResistances.push(totalR);
        return;
      }
      const neighbors = adj.get(currentKey);
      if (!neighbors) return;
      for (const { key: nextKey, r } of neighbors) {
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        dfs(nextKey, visited, totalR + r);
        visited.delete(nextKey);
      }
    };

    const visited = new Set([startKey]);
    dfs(startKey, visited, 0);

    if (pathResistances.length === 0) return Infinity;

    // Combine all path resistances using parallel formula
    let totalConductance = 0;
    for (const r of pathResistances) {
      if (r > 0) totalConductance += 1 / r;
    }
    return totalConductance > 0 ? 1 / totalConductance : Infinity;
  }

  /** Rebuild O(1) wire endpoint and component lookup caches when topology changes. */
  _ensureWireLookup() {
    const wires = this.wires || [];
    const comps = this.components || [];
    if (!this._wireLookupDirty
      && this._wireLookupWiresRef === wires
      && this._wireLookupWiresLen === wires.length
      && this._wireLookupCompsRef === comps
      && this._wireLookupCompsLen === comps.length) {
      return;
    }
    const compById = new Map();
    const dacList = [];
    let hasEdgeICs = false;
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i];
      compById.set(c.id, c);
      if (c.type === 'ic_dac0808') dacList.push(c);
      if (!hasEdgeICs && _EDGE_TRIGGERED_IC_TYPES.has(c.type)) hasEdgeICs = true;
    }
    const wireTargetMap = new Map();
    const connectedPinMap = new Map();
    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      if (!w || !w.from || !w.to) continue;
      const fromInst = compById.get(w.from.instId);
      const toInst = compById.get(w.to.instId);
      const fromKey = `${w.from.instId}:${w.from.pinId}`;
      const toKey = `${w.to.instId}:${w.to.pinId}`;
      if (toInst && !wireTargetMap.has(fromKey)) {
        wireTargetMap.set(fromKey, { inst: toInst, pinId: w.to.pinId });
      }
      if (fromInst && !wireTargetMap.has(toKey)) {
        wireTargetMap.set(toKey, { inst: fromInst, pinId: w.from.pinId });
      }
      if (toInst && _BOARD_TYPES_SET.has(toInst.type) && !connectedPinMap.has(fromKey)) {
        const pn = this._pinToNumber(w.to.pinId);
        if (pn !== null && pn >= 0) connectedPinMap.set(fromKey, pn);
      }
      if (fromInst && _BOARD_TYPES_SET.has(fromInst.type) && !connectedPinMap.has(toKey)) {
        const pn = this._pinToNumber(w.from.pinId);
        if (pn !== null && pn >= 0) connectedPinMap.set(toKey, pn);
      }
    }
    this._compByIdCache = compById;
    this._wireTargetMapCache = wireTargetMap;
    this._connectedPinMapCache = connectedPinMap;
    this._dac0808List = dacList;
    this._hasDac0808 = dacList.length > 0;
    this._hasEdgeICsCache = hasEdgeICs;
    this._wireLookupWiresRef = wires;
    this._wireLookupWiresLen = wires.length;
    this._wireLookupCompsRef = comps;
    this._wireLookupCompsLen = comps.length;
    this._wireLookupDirty = false;
  }

  _hasEdgeTriggeredICs() {
    this._ensureWireLookup();
    return this._hasEdgeICsCache;
  }

  _getWireTarget(instId, pinId) {
    this._ensureWireLookup();
    const direct = this._wireTargetMapCache.get(`${instId}:${pinId}`);
    if (direct) return direct;
    // Check aliases if board is Teensy 4.1 (e.g. 14 <-> A0, 13 <-> D13, 3V3_1 <-> 3V3)
    const inst = this._compByIdCache.get(instId);
    if (inst && inst.type === 'teensy41') {
      const aliases = this._getTeensyPinAliases(pinId);
      for (const alias of aliases) {
        const hit = this._wireTargetMapCache.get(`${instId}:${alias}`);
        if (hit) return hit;
      }
    }
    return null;
  }

  _getTeensyPinAliases(pinId) {
    const s = String(pinId).toUpperCase();
    const map = {
      '14': ['A0', 'D14'], 'A0': ['14', 'D14'], 'D14': ['14', 'A0'],
      '15': ['A1', 'D15'], 'A1': ['15', 'D15'], 'D15': ['15', 'A1'],
      '16': ['A2', 'D16'], 'A2': ['16', 'D16'], 'D16': ['16', 'A2'],
      '17': ['A3', 'D17'], 'A3': ['17', 'D17'], 'D17': ['17', 'A3'],
      '18': ['A4', 'D18', 'SDA', 'SDA0'], 'A4': ['18', 'D18', 'SDA', 'SDA0'], 'SDA': ['18', 'A4'],
      '19': ['A5', 'D19', 'SCL', 'SCL0'], 'A5': ['19', 'D19', 'SCL', 'SCL0'], 'SCL': ['19', 'A5'],
      '20': ['A6', 'D20'], 'A6': ['20', 'D20'], 'D20': ['20', 'A6'],
      '21': ['A7', 'D21'], 'A7': ['21', 'D21'], 'D21': ['21', 'A7'],
      '22': ['A8', 'D22'], 'A8': ['22', 'D22'], 'D22': ['22', 'A8'],
      '23': ['A9', 'D23'], 'A9': ['23', 'D23'], 'D23': ['23', 'A9'],
      '24': ['A10', 'D24'], 'A10': ['24', 'D24'], 'D24': ['24', 'A10'],
      '25': ['A11', 'D25'], 'A11': ['25', 'D25'], 'D25': ['25', 'A11'],
      '26': ['A12', 'D26'], 'A12': ['26', 'D26'], 'D26': ['26', 'A12'],
      '27': ['A13', 'D27'], 'A13': ['27', 'D27'], 'D27': ['27', 'A13'],
      '38': ['A14', 'D38'], 'A14': ['38', 'D38'], 'D38': ['38', 'A14'],
      '39': ['A15', 'D39'], 'A15': ['39', 'D39'], 'D39': ['39', 'A15'],
      '40': ['A16', 'D40'], 'A16': ['40', 'D40'], 'D40': ['40', 'A16'],
      '41': ['A17', 'D41'], 'A17': ['41', 'D41'], 'D41': ['41', 'A17'],
      '13': ['D13', 'LED', 'SCK'], 'D13': ['13', 'LED', 'SCK'],
      'GND': ['GND1', 'GND2', 'GND3'], 'GND1': ['GND'], 'GND2': ['GND'], 'GND3': ['GND'],
      '3V3': ['3V3_1', '3V3_2', '3.3V'], '3V3_1': ['3V3', '3.3V'], '3V3_2': ['3V3', '3.3V'], '3.3V': ['3V3', '3V3_1', '3V3_2'],
      'VIN': ['5V', 'VUSB'], '5V': ['VIN', 'VUSB']
    };
    if (/^D\d+$/.test(s)) {
      const num = s.slice(1);
      return map[num] ? [num, ...map[num]] : [num];
    }
    if (/^\d+$/.test(s)) {
      const d = `D${s}`;
      return map[s] ? [d, ...map[s]] : [d];
    }
    return map[s] || [];
  }

  _getConnectedPinNum(instId, pinId) {
    this._ensureWireLookup();
    const inst = this._compByIdCache.get(instId);
    if (inst && _BOARD_TYPES_SET.has(inst.type)) {
      return this._pinToNumber(pinId);
    }
    const cached = this._connectedPinMapCache.get(`${instId}:${pinId}`);
    return cached !== undefined ? cached : null;
  }

  // _readDigitalInput(fromInstId, pinId) {
  //   const wireTarget = this._getWireTarget(fromInstId, pinId);
  //   if (!wireTarget) return 0;
  //   const other = wireTarget.inst;
  //   if (other.type === 'power_5v') return 1;
  //   if (other.type === 'power_gnd') return 0;
  //   if (other.type === 'push_button') {
  //     const pressed = other.runtimeState && other.runtimeState.pressed;
  //     const tp = wireTarget.pinId;
  //     if (pressed) {
  //       if (tp === 'p1' || tp === 'p2') return this._readDigitalInput(other.id, 'p3');
  //       return this._readDigitalInput(other.id, 'p1');
  //     }
  //     if (tp === 'p1') return this._readDigitalInput(other.id, 'p2');
  //     if (tp === 'p2') return this._readDigitalInput(other.id, 'p1');
  //     if (tp === 'p3') return this._readDigitalInput(other.id, 'p4');
  //     if (tp === 'p4') return this._readDigitalInput(other.id, 'p3');
  //     return 0;
  //   }
  //   if (other.type === 'func_gen') {
  //     const rs = other.runtimeState || {};
  //     const v = wireTarget.pinId === 'ch1_out' ? (rs.ch1_voltage || 0)
  //       : wireTarget.pinId === 'ch2_out' ? (rs.ch2_voltage || 0) : 0;
  //     return v > 0 ? 1 : 0;
  //   }
  //   const pn = this._getConnectedPinNum(fromInstId, pinId);
  //   if (pn !== null) {
  //     const sim = window.ArduinoSim;
  //     return (sim && sim.pinStates && (sim.pinStates[`pin_${pn}`] || 0) > 0) ? 1 : 0;
  //   }
  //   const IC_OUT = {
  //     ic_555: ['OUT'],
  //     potentiometer: ['wiper'],
  //     ic_74hc00: ['Y1', 'Y2', 'Y3', 'Y4'],
  //     ic_74hc04: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
  //     ic_74hc08: ['Y1', 'Y2', 'Y3', 'Y4'],
  //     ic_74hc32: ['Y1', 'Y2', 'Y3', 'Y4'],
  //     ic_74hc595: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHn'],
  //     ic_74hc138: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'],
  //     ic_74hc245: ['A1','A2','A3','A4','A5','A6','A7','A8','B1','B2','B3','B4','B5','B6','B7','B8'],
  //     ic_74hc74: ['Q1', 'Q1n', 'Q2', 'Q2n'],
  //     ic_74hc165: ['Q7', 'Q7n'],
  //     ic_74hc193: ['Q0', 'Q1', 'Q2', 'Q3', 'TCU', 'TCD'],
  //     ic_74hc47: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  //     ic_74hc148: ['A0', 'A1', 'A2', 'GS', 'EO'],
  //     lm741: ['OUT'],
  //   };
  //   if (IC_OUT[other.type] && IC_OUT[other.type].includes(wireTarget.pinId)) {
  //     const raw = other.runtimeState && other.runtimeState[wireTarget.pinId] != null
  //       ? other.runtimeState[wireTarget.pinId] : 0;
  //     return raw > 0 ? 1 : 0;
  //   }
  //   return 0;
  // }
  /* Forced logic level set by the properties-panel input tag (props.forcedInputs). */
  _getForcedLevel(instId, pinId) {
    const c = this.components.find(x => x.id === instId);
    const fi = c && c.props && c.props.forcedInputs;
    if (!fi || fi[pinId] === undefined) return null;
    return fi[pinId] ? 1 : 0;
  }

  _readDigitalInput(fromInstId, pinId, visited = new Set()) {
    // Prevent infinite recursion loops across connected components
    const visitKey = `${fromInstId}:${pinId}`;
    if (visited.has(visitKey)) return 0;
    visited.add(visitKey);

    // Panel input tag force overrides any wiring
    const forced = this._getForcedLevel(fromInstId, pinId);
    if (forced !== null) return forced;

    const wireTarget = this._getWireTarget(fromInstId, pinId);
    if (!wireTarget) return 0;

    const other = wireTarget.inst;
    const targetPin = wireTarget.pinId;

    // 1. Power rails
    if (other.type === 'power_5v') return 1;
    if (other.type === 'power_gnd') return 0;

    // 1a. Logic input tag acting as a wired constant source
    if (other.type === 'logic_level_in') return (other.props && other.props.level) ? 1 : 0;

    // 1b. Breadboard: every hole on the same internal node reads as one signal
    if (other.type === 'breadboard' || other.type === 'breadboard_small') {
      const bg = window._breadboardGetGroup;
      const grp = bg && bg(targetPin);
      if (grp) {
        const def = (window.ArduinoComponents?.COMPONENT_DEFS || {})[other.type];
        for (const p of (def?.pins || [])) {
          if (bg(p.id) !== grp) continue;
          if (this._readDigitalInput(other.id, p.id, visited) === 1) return 1;
        }
      }
      return 0;
    }

    // 2. Pass-through components (Resistors)
    if (other.type === 'resistor') {
      const otherPin = targetPin === 'p1' ? 'p2' : 'p1';
      return this._readDigitalInput(other.id, otherPin, visited);
    }

    // 3. Push buttons
    if (other.type === 'push_button') {
      const pressed = other.runtimeState && other.runtimeState.pressed;
      if (pressed) {
        const nextPin = (targetPin === 'p1' || targetPin === 'p2') ? 'p3' : 'p1';
        return this._readDigitalInput(other.id, nextPin, visited);
      }
      // Unpressed: pass through adjacent terminal pairs (p1-p2 or p3-p4)
      const pairMap = { p1: 'p2', p2: 'p1', p3: 'p4', p4: 'p3' };
      return pairMap[targetPin] ? this._readDigitalInput(other.id, pairMap[targetPin], visited) : 0;
    }

    // 3b. Slide switch — only the selected throw conducts through to COM
    if (other.type === 'slide_switch') {
      const sel = typeof window._slideSwitchThrow === 'function'
        ? window._slideSwitchThrow(other) : 'a';
      if (targetPin === 'com') return this._readDigitalInput(other.id, sel, visited);
      if (targetPin === sel) return this._readDigitalInput(other.id, 'com', visited);
      return 0; // the other throw is open
    }

    // 4. Analog signal sources (with 2.5V CMOS digital thresholding)
    if (other.type === 'func_gen') {
      const rs = other.runtimeState || {};
      const v = targetPin === 'ch1_out' ? (rs.ch1_voltage || 0)
        : targetPin === 'ch2_out' ? (rs.ch2_voltage || 0) : 0;
      return v >= 2.5 ? 1 : 0;
    }

    if (other.type === 'potentiometer' && (targetPin === 'wiper' || targetPin === 'p2' || targetPin === 'out' || targetPin === 'w')) {
      const v = (other.runtimeState && (other.runtimeState.voltage ?? ((other.runtimeState.wiper || 0) / 1023 * 5.0))) || 0;
      return v >= 2.5 ? 1 : 0;
    }

    if ((other.type === 'mq2_gas' || other.type === 'mq3_gas' || other.type === 'mq7_gas' || other.type === 'mq135_gas') && targetPin === 'D0') {
      const gasLevel = Number(other.runtimeState?.gasLevel ?? other.props?.gasLevel ?? 0);
      const threshold = Number(other.runtimeState?.threshold ?? other.props?.threshold ?? 500);
      return gasLevel > threshold ? 1 : 0;
    }

    if (other.type === 'soil_moisture' && targetPin === 'dout') {
      const moisture = Number(other.runtimeState?.moisture ?? other.props?.moisture ?? 42);
      const dryThreshold = Number(other.runtimeState?.dryThreshold ?? other.props?.dryThreshold ?? 30);
      return moisture < dryThreshold ? 1 : 0;
    }

    if (other.type === 'sound_sensor' && targetPin === 'D0') {
      const soundLevel = Number(other.runtimeState?.soundLevel ?? other.props?.soundLevel ?? 320);
      const threshold = Number(other.runtimeState?.threshold ?? other.props?.threshold ?? 550);
      return soundLevel >= threshold ? 1 : 0;
    }

    if (other.type === 'hall_sensor' && targetPin === 'DO') {
      const gauss = Number(other.runtimeState?.gauss ?? other.props?.gauss ?? 0);
      const threshold = Number(other.runtimeState?.threshold ?? other.props?.threshold ?? 120);
      const magnet = Boolean(other.runtimeState?.magnet ?? other.props?.magnet ?? 0);
      return (magnet || Math.abs(gauss) >= threshold) ? 1 : 0;
    }

    if (other.type === 'ttp223_touch' && targetPin === 'SIG') {
      return Boolean(other.runtimeState?.touched ?? other.props?.touched ?? 0) ? 1 : 0;
    }

    if (other.type === 'vibration_sensor' && targetPin === 'DO') {
      const vib = Number(other.runtimeState?.vibration ?? other.props?.vibration ?? 0);
      const thresh = Number(other.runtimeState?.threshold ?? other.props?.threshold ?? 40);
      return vib >= thresh ? 1 : 0;
    }

    if ((other.type === 'max30102' || other.type === 'max30100') && targetPin === 'INT') {
      return (other.runtimeState && other.runtimeState.beat) ? 0 : 1;
    }

    // 5. Arduino Pin state bridge
    const pn = this._getConnectedPinNum(fromInstId, pinId);
    if (pn !== null) {
      const sim = window.ArduinoSim;
      return (sim && sim.pinStates && (sim.pinStates[`pin_${pn}`] || 0) > 0) ? 1 : 0;
    }

    // 6. Integrated Circuits with Active-LOW default handling
    const icSpec = IC_OUTPUT_MAP[other.type];
    if (icSpec && icSpec.pins.includes(targetPin)) {
      const rs = other.runtimeState || {};
      if (rs[targetPin] !== undefined) {
        return rs[targetPin] > 0 ? 1 : 0;
      }
      // Default fallback: Active-LOW pins default to 1, others to 0
      return icSpec.activeLow.includes(targetPin) ? 1 : 0;
    }

    return 0;
  }

  _hasDigitalInputSource(fromInstId, pinId, visited = new Set()) {
    const visitKey = `${fromInstId}:${pinId}`;
    if (visited.has(visitKey)) return false;
    visited.add(visitKey);
    if (this._getForcedLevel(fromInstId, pinId) !== null) return true;
    const wireTarget = this._getWireTarget(fromInstId, pinId);
    if (!wireTarget) return false;
    const other = wireTarget.inst;
    const targetPin = wireTarget.pinId;
    if (other.type === 'power_5v' || other.type === 'power_gnd') return true;
    if (other.type === 'logic_level_in') return true;
    if (other.type === 'breadboard' || other.type === 'breadboard_small') {
      const bg = window._breadboardGetGroup;
      const grp = bg && bg(targetPin);
      if (grp) {
        const def = (window.ArduinoComponents?.COMPONENT_DEFS || {})[other.type];
        for (const p of (def?.pins || [])) {
          if (bg(p.id) !== grp) continue;
          if (this._hasDigitalInputSource(other.id, p.id, visited)) return true;
        }
      }
      return false;
    }
    if (other.type === 'resistor') {
      const otherPin = targetPin === 'p1' ? 'p2' : 'p1';
      return this._hasDigitalInputSource(other.id, otherPin, visited);
    }
    if (other.type === 'push_button') {
      const nextPin = (targetPin === 'p1' || targetPin === 'p2')
        ? (targetPin === 'p1' ? 'p2' : 'p1')
        : (targetPin === 'p3' ? 'p4' : 'p3');
      return this._hasDigitalInputSource(other.id, nextPin, visited);
    }
    if (other.type === 'slide_switch') {
      const sel = typeof window._slideSwitchThrow === 'function'
        ? window._slideSwitchThrow(other) : 'a';
      if (targetPin === 'com') return this._hasDigitalInputSource(other.id, sel, visited);
      if (targetPin === sel) return this._hasDigitalInputSource(other.id, 'com', visited);
      return false;
    }
    if (other.type === 'func_gen') return true;
    if (other.type === 'potentiometer' && (targetPin === 'wiper' || targetPin === 'p2' || targetPin === 'out' || targetPin === 'w')) return true;
    if ((other.type === 'mq2_gas' || other.type === 'mq3_gas' || other.type === 'mq7_gas' || other.type === 'mq135_gas') && targetPin === 'D0') return true;
    if (other.type === 'soil_moisture' && targetPin === 'dout') return true;
    if (other.type === 'sound_sensor' && targetPin === 'D0') return true;
    if (other.type === 'hall_sensor' && targetPin === 'DO') return true;
    if (other.type === 'ttp223_touch' && targetPin === 'SIG') return true;
    if (other.type === 'vibration_sensor' && targetPin === 'DO') return true;
    if ((other.type === 'max30102' || other.type === 'max30100') && targetPin === 'INT') return true;
    const pn = this._getConnectedPinNum(fromInstId, pinId);
    if (pn !== null) return true;
    const icSpec = IC_OUTPUT_MAP[other.type];
    if (icSpec && icSpec.pins.includes(targetPin)) return true;
    return false;
  }

  _readAnalogInput(fromInstId, pinId) {
    const wireTarget = this._getWireTarget(fromInstId, pinId);
    if (!wireTarget) {
      // No wire on this pin — an interactive value (e.g. a remote slider)
      // may already sit in pinStates for board pins.
      const from = this.components.find(c => c.id === fromInstId);
      const boardTypes = ['arduino_uno', 'arduino_nano', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'lpc2148', 'stm32f746_disco', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'];
      if (from && boardTypes.includes(from.type)) {
        const pn = this._pinToNumber(pinId);
        const sim = window.ArduinoSim;
        return (sim && sim.pinStates) ? (sim.pinStates[`pin_${pn}`] || 0) : 0;
      }
      return 0;
    }
    const other = wireTarget.inst;
    if (other.type === 'power_5v') return 1023;
    if (other.type === 'power_gnd') return 0;
    if (other.type === 'func_gen') {
      const rs = other.runtimeState || {};
      const tp = wireTarget.pinId;
      const v = tp === 'ch1_out' ? (rs.ch1_voltage != null ? rs.ch1_voltage : 0)
        : tp === 'ch2_out' ? (rs.ch2_voltage != null ? rs.ch2_voltage : 0) : 0;
      const src = this.components.find(c => c.id === fromInstId);
      const vRef = (src && (src.type === 'esp32_devkit_v1' || src.type === 'esp32_s3' || src.type === 'esp32_c3' || src.type === 'esp32_cam' || src.type === 'stm32f746_disco'
        || src.type === 'lpc2148' || src.type === 'pico2w' || src.type === 'teensy41')) ? 3.3 : 5.0;
      const clampedV = Math.max(0, Math.min(vRef, v));
      return Math.max(0, Math.min(1023, Math.round((clampedV / vRef) * 1023)));
    }
    if (other.type === 'push_button') {
      const pressed = other.runtimeState && other.runtimeState.pressed;
      const tp = wireTarget.pinId;
      if (pressed) {
        if (tp === 'p1' || tp === 'p2') return this._readAnalogInput(other.id, 'p3');
        return this._readAnalogInput(other.id, 'p1');
      }
      if (tp === 'p1') return this._readAnalogInput(other.id, 'p2');
      if (tp === 'p2') return this._readAnalogInput(other.id, 'p1');
      if (tp === 'p3') return this._readAnalogInput(other.id, 'p4');
      if (tp === 'p4') return this._readAnalogInput(other.id, 'p3');
      return 0;
    }
    // Slide switch — follow COM onto the selected throw (the open throw reads 0
    // instead of leaving a stale ADC value from the previous position).
    if (other.type === 'slide_switch') {
      const sel = typeof window._slideSwitchThrow === 'function'
        ? window._slideSwitchThrow(other) : 'a';
      const tp = wireTarget.pinId;
      if (tp === 'com') return this._readAnalogInput(other.id, sel);
      if (tp === sel) return this._readAnalogInput(other.id, 'com');
      return 0;
    }
    // For a potentiometer wiper, return the component's live value directly.
    // Do this before resolving the Arduino pin number; otherwise analogRead()
    // can simply read the previous cached pinState value.
    if (other.type === 'potentiometer' && (wireTarget.pinId === 'wiper' || wireTarget.pinId === 'p2' || wireTarget.pinId === 'out' || wireTarget.pinId === 'w')) {
      if (this.engine && typeof this.engine.getVoltageAtPin === 'function') {
        const v = this.engine.getVoltageAtPin(other.id, wireTarget.pinId)
          ?? this.engine.getVoltageAtPin(other.id, 'wiper')
          ?? this.engine.getVoltageAtPin(other.id, 'p2');
        if (Number.isFinite(v)) {
          const src = this.components.find(c => c.id === fromInstId);
          const vRef = (src && (src.type === 'esp32_devkit_v1' || src.type === 'stm32f746_disco'
            || src.type === 'lpc2148' || src.type === 'pico2w' || src.type === 'teensy41')) ? 3.3 : 5.0;
          return Math.max(0, Math.min(1023, Math.round((v / vRef) * 1023)));
        }
      }
      const value = other.runtimeState?.value ?? other.props?.value ?? 512;
      const maxValue = Number(other.props?.maxValue ?? 1023);
      return Math.max(0, Math.min(1023, Math.round((Number(value) / maxValue) * 1023)));
    }

    if ((other.type === 'mq2_gas' || other.type === 'mq3_gas' || other.type === 'mq7_gas' || other.type === 'mq135_gas') && wireTarget.pinId === 'A0') {
      const gasLevel = Number(other.runtimeState?.gasLevel ?? other.props?.gasLevel ?? 0);
      return Math.max(0, Math.min(1023, Math.round(gasLevel)));
    }

    if (other.type === 'soil_moisture' && wireTarget.pinId === 'aout') {
      const moisture = Math.max(0, Math.min(100, Number(other.runtimeState?.moisture ?? other.props?.moisture ?? 42)));
      return Math.max(0, Math.min(1023, Math.round(850 - (moisture / 100) * 570)));
    }

    if (other.type === 'tds_sensor' && wireTarget.pinId === 'aout') {
      const tds = Math.max(0, Math.min(2000, Number(other.runtimeState?.tds ?? other.props?.tds ?? 280)));
      const waterTemp = Math.max(0, Math.min(50, Number(other.runtimeState?.waterTemp ?? other.props?.waterTemp ?? 25)));
      return this._tdsToAdc(tds, waterTemp, fromInstId, pinId);
    }

    if (other.type === 'sound_sensor' && wireTarget.pinId === 'A0') {
      const soundLevel = Number(other.runtimeState?.soundLevel ?? other.props?.soundLevel ?? 320);
      return Math.max(0, Math.min(1023, Math.round(soundLevel)));
    }

    if (other.type === 'acs712' && wireTarget.pinId === 'OUT') {
      return this._acs712ToAdc(other, fromInstId);
    }

    if (other.type === 'pulse_sensor' && wireTarget.pinId === 'SIG') {
      const sim = window.ArduinoSim;
      const sample = window.ArduSimSensors?.computePulseSignal
        ? window.ArduSimSensors.computePulseSignal(other, sim ? (sim.simTime || 0) : 0)
        : { signal: Number(other.runtimeState?.signal ?? 512) };
      if (!other.runtimeState) other.runtimeState = {};
      other.runtimeState.signal = sample.signal;
      other.runtimeState.beat = sample.beat;
      return sample.signal;
    }

    // Passive networks (voltage dividers fed by a battery, regulator rails…)
    // aren't tracked in pinStates — read the solved nodal voltage instead.
    if (this.engine && typeof this.engine.getVoltageAtPin === 'function') {
      const v = this.engine.getVoltageAtPin(fromInstId, pinId);
      if (Number.isFinite(v) && v > 0) {
        const src = this.components.find(c => c.id === fromInstId);
        const vRef = (src && (src.type === 'esp32_devkit_v1' || src.type === 'stm32f746_disco'
          || src.type === 'lpc2148' || src.type === 'pico2w' || src.type === 'teensy41')) ? 3.3 : 5.0;
        return Math.max(0, Math.min(1023, Math.round((v / vRef) * 1023)));
      }
    }

    const pn = this._getConnectedPinNum(fromInstId, pinId);
    if (pn !== null) {
      const sim = window.ArduinoSim;
      return (sim && sim.pinStates) ? (sim.pinStates[`pin_${pn}`] || 0) : 0;
    }
    // If the source is a board but the wire target is a sensor (not a board),
    // read from pinStates directly — sensors like LM35 write ADC values there.
    const fromInst = this.components.find(c => c.id === fromInstId);
    if (fromInst && (fromInst.type === 'arduino_uno' || fromInst.type === 'arduino_nano' || fromInst.type === 'esp32_devkit_v1' || fromInst.type === 'lpc2148' || fromInst.type === 'pico2w' || fromInst.type === 'teensy41' || fromInst.type === 'stm32f746_disco' || fromInst.type === 'intel_8085' || fromInst.type === 'intel_8051' || fromInst.type === 'industrial_plc')) {
      const boardPn = this._pinToNumber(pinId);
      const sim = window.ArduinoSim;
      return (sim && sim.pinStates) ? (sim.pinStates[`pin_${boardPn}`] || 0) : 0;
    }
    if (IC_OUTPUT_PIN_LIST[other.type] && IC_OUTPUT_PIN_LIST[other.type].includes(wireTarget.pinId)) {
      const raw = other.runtimeState && other.runtimeState[wireTarget.pinId] != null
        ? other.runtimeState[wireTarget.pinId] : 0;
      return Math.round((raw / 255) * 1023);
    }
    return 0;
  }

  /** Run lightweight sub-frame DAC0808 computation without rebuilding the circuit graph. */
  _updateSubframeDAC(inst) {
    if (!inst || inst.type !== 'ic_dac0808') return;
    const { getComponentClass } = window.ArduinoComponents || {};
    if (!inst._componentInstance || inst._componentInstance.type !== 'ic_dac0808') {
      const Cls = getComponentClass && getComponentClass('ic_dac0808');
      if (Cls) inst._componentInstance = new Cls(inst);
    }
    if (inst._componentInstance && typeof inst._componentInstance._updateSubframe === 'function') {
      inst._componentInstance.canvas = this;
      inst._componentInstance._updateSubframe(this);
    }
  }

  /** Flush any DAC0808 instances dirtied during a multi-bit port write. */
  _flushSubframeDACs() {
    this._ensureWireLookup();
    if (!this._hasDac0808) return;
    const dacs = this._dac0808List;
    for (let i = 0; i < dacs.length; i++) {
      const dac = dacs[i];
      if (dac._dacSubframeDirty) {
        dac._dacSubframeDirty = false;
        this._updateSubframeDAC(dac);
      }
    }
  }

  _writeDigitalOutput(fromInstId, pinId, val) {
    const sim = window.ArduinoSim;
    const ps = sim ? sim.pinStates : null;
    const pn = this._getConnectedPinNum(fromInstId, pinId);
    if (pn !== null && ps) ps[`pin_${pn}`] = val ? 255 : 0;
    const wireTarget = this._getWireTarget(fromInstId, pinId);
    if (!wireTarget) return;
    const other = wireTarget.inst;
    // 8255: latch bus changes immediately. A microprocessor can issue and
    // retract a WR̄ pulse many thousands of times between two rendered
    // frames, so waiting for the per-frame step() would miss every write.
    if (other.type === 'ic_8255') {
      const defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
      const d8255 = defs && defs.ic_8255;
      if (d8255 && typeof d8255._onBusPin === 'function') d8255._onBusPin(other, wireTarget.pinId, val);
    }
    if (other.type === 'ic_adc0804' || other.type === 'ic_mcp3008') {
      const { getComponentClass } = window.ArduinoComponents || {};
      if (!other._componentInstance || other._componentInstance.type !== other.type) {
        const Cls = getComponentClass && getComponentClass(other.type);
        if (Cls) other._componentInstance = new Cls(other);
      }
      if (other._componentInstance && typeof other._componentInstance._onBusPin === 'function') {
        other._componentInstance.canvas = this;
        other._componentInstance._onBusPin(wireTarget.pinId, val, this);
      }
    }
    if (other.type === 'ic_dac0808') {
      other.runtimeState = other.runtimeState || {};
      other.runtimeState[wireTarget.pinId] = val ? 255 : 0;
      if (this._batchPortSync) {
        other._dacSubframeDirty = true;
      } else {
        this._updateSubframeDAC(other);
      }
    } else if ((other.type === 'breadboard' || other.type === 'breadboard_small') && this._hasDac0808) {
      const dacs = this._dac0808List;
      for (let i = 0; i < dacs.length; i++) dacs[i]._dacSubframeDirty = true;
      if (!this._batchPortSync) this._flushSubframeDACs();
    }
    const outPins = _WRITE_DIGITAL_IC_OUT[other.type];
    if (outPins && outPins.includes(wireTarget.pinId)) {
      other.runtimeState[wireTarget.pinId] = val ? 255 : 0;
    }
  }
}

/* Export */
window.CircuitCanvas = null; // Will be set in app.js
window.CircuitCanvasClass = CircuitCanvas;
