/* 
   components/base.js — Shared utilities for all components
   Load this file FIRST before any component files.
*/

'use strict';

const GRID = 1;

/* --------------- Pin types -------------- */
const PIN_TYPE = {
  DIGITAL: 'digital',
  ANALOG: 'analog',
  POWER: 'power',
  GND: 'gnd',
  PWM: 'pwm',
  SIGNAL: 'signal',
};

/* -------- Color map for components -------- */
const C = {
  BOARD: '#1a5c1a',
  BOARD_D: '#12401a',
  PCB: '#1d6b2e',
  PIN_HDR: '#c8a84b',
  CHIP: '#2a2a2a',
  CHIP_TXT: '#cccccc',
  WHITE: '#f0f0f0',
  GRAY: '#888',
  LGRAY: '#aaa',
  DGRAY: '#444',
  RED_LED: '#ff3333',
  GRN_LED: '#33ff66',
  BLU_LED: '#3399ff',
  YLW_LED: '#ffee33',
  ORG_LED: '#ff8833',
  WHT_LED: '#ffffff',
  WIRE_H: '#ff5555',
  WIRE_L: '#4488cc',
};

/* 
  COMPONENT BASE CLASS & REGISTRY   
*/

/**
 * Component — base class for all circuit components.
 *
 * Every component type should extend this class and override
 * the standard lifecycle methods. This replaces the giant
 * switch/case in canvas.js with a clean, maintainable pattern.
 *
 * Lifecycle:
 *   1. constructor(props)  — initial state
 *   2. getPins()           — pin definitions
 *   3. update(canvas)      — electrical simulation (called each frame)
 *   4. render(ctx, sim)    — visual rendering (called each frame)
 *   5. serialize()         — save state to JSON
 *   6. deserialize(state)  — restore state from JSON
 */
class Component {
  /**
   * @param {Object} instance — the circuit instance { id, type, x, y, props, runtimeState }
   */
  constructor(instance) {
    this.inst = instance;
    this.id = instance.id;
    this.type = instance.type;
    this.props = instance.props || {};
    this.runtimeState = instance.runtimeState || {};
    /** @type {CircuitCanvas} Set by the canvas before update/render */
    this.canvas = null;
  }

  /*------------- Standard interface (override in subclasses) ---------- */

  /** Return pin definitions: [{ id, label, type, x, y, side }] */
  getPins() { return []; }

  /**
   * Electrical simulation — called each frame while running.
   * @param {CircuitCanvas} canvas — access to wires, _tracePinNet, _getConnectedPinNum, etc.
   */
  update(canvas) { }

  // No default render() — subclasses that need custom drawing override this.
  // Components without render() fall back to def.draw() in the renderer.

  /** Serialize current state for project save */
  serialize() {
    return {
      id: this.id,
      type: this.type,
      x: this.inst.x,
      y: this.inst.y,
      rotation: this.inst.rotation || 0,
      props: { ...this.props },
      runtimeState: { ...this.runtimeState },
    };
  }

  /** Restore state from serialized data */
  deserialize(state) {
    if (state.props) this.props = state.props;
    if (state.runtimeState) this.runtimeState = state.runtimeState;
    if (state.x !== undefined) this.inst.x = state.x;
    if (state.y !== undefined) this.inst.y = state.y;
    if (state.rotation !== undefined) this.inst.rotation = state.rotation;
  }

  /*------------- Convenience helpers for subclasses ------------- */

  /** Get the electrical engine instance. */
  get engine() {
    return this.canvas?.engine || window.CircuitCanvas?.engine || null;
  }

  /** Get the net for a specific pin of this component. */
  getNet(pinId) {
    return this.engine?.getNetForPin(this.id, pinId) || null;
  }

  /** Get voltage at a pin of this component. */
  getVoltage(pinId) {
    return this.engine?.getVoltageAtPin(this.id, pinId) || 0;
  }

  /** Get the best voltage source at a pin. */
  getSource(pinId) {
    return this.engine?.getSourceAtPin(this.id, pinId) || null;
  }

  /** Check if a pin has a ground path. */
  hasGround(pinId) {
    return this.engine?.hasGroundAtPin(this.id, pinId) || false;
  }

  /** Read a connected Arduino pin number. Returns null if not connected. */
  getConnectedPinNum(pinId) {
    if (window.CircuitCanvas && typeof window.CircuitCanvas._getConnectedPinNum === 'function') {
      return window.CircuitCanvas._getConnectedPinNum(this.id, pinId);
    }
    return null;
  }

  /** Trace a pin's net to find voltage sources and ground paths. */
  tracePinNet(pinId, excludeTypes) {
    if (window.CircuitCanvas && typeof window.CircuitCanvas._tracePinNet === 'function') {
      return window.CircuitCanvas._tracePinNet(this.id, pinId, excludeTypes);
    }
    return { sources: [], grounds: [] };
  }

  /** Forced logic level (0/1) from the properties-panel input tag, or null when not forced. */
  getForcedLevel(pinId) {
    const fi = this.props && this.props.forcedInputs;
    if (!fi || fi[pinId] === undefined) return null;
    return fi[pinId] ? 1 : 0;
  }

  /** Resolve the simulator instance connected to this component (supports dual-board). */
  getSim(canvas = null) {
    const cv = canvas || this.canvas || (typeof window !== 'undefined' ? window.CircuitCanvas : null);
    if (cv && typeof cv._getSimForInst === 'function' && this.inst) {
      const s = cv._getSimForInst(this.inst);
      if (s) return s;
    }
    return typeof window !== 'undefined' ? window.ArduinoSim : null;
  }

  /** Read pin state from the simulator. */
  readPin(pinId) {
    const pinNum = this.getConnectedPinNum(pinId);
    if (pinNum === null) return 0;
    const sim = this.getSim();
    if (!sim || !sim.pinStates) return 0;
    return sim.pinStates[`pin_${pinNum}`] || 0;
  }

  /** Write a value to a connected Arduino pin. */
  writePin(pinId, value) {
    const pinNum = this.getConnectedPinNum(pinId);
    if (pinNum === null) return;
    const sim = this.getSim();
    if (sim && sim.pinStates) {
      sim.pinStates[`pin_${pinNum}`] = value;
    }
  }

  /** Find components wired to a specific pin of this component. */
  findConnected(pinId, type) {
    const results = [];
    if (!window.CircuitCanvas) return results;
    const canvas = window.CircuitCanvas;
    for (const w of canvas.wires) {
      let otherInstId;
      if (w.from.instId === this.id && w.from.pinId === pinId) {
        otherInstId = w.to.instId;
      } else if (w.to.instId === this.id && w.to.pinId === pinId) {
        otherInstId = w.from.instId;
      } else {
        continue;
      }
      const comp = canvas.components.find(c => c.id === otherInstId);
      if (comp && (!type || comp.type === type)) results.push(comp);
    }
    return results;
  }
}

/* ------------- COMPONENT REGISTRY — maps type → class ------------- */
const COMPONENT_DEFS = {};
const COMPONENT_CLASSES = {};

function defComp(def) {
  COMPONENT_DEFS[def.id] = def;
}

/** Register a Component subclass for a given type id. */
function registerComponent(typeId, ComponentClass) {
  COMPONENT_CLASSES[typeId] = ComponentClass;
}

/** Get the Component class for a type id, or null. */
function getComponentClass(typeId) {
  return COMPONENT_CLASSES[typeId] || null;
}

/** Create a Component instance from a circuit instance object. */
function createComponent(inst) {
  const Cls = COMPONENT_CLASSES[inst.type];
  if (Cls) return new Cls(inst);
  return null;
}

/* ------------- HELPER DRAWING FUNCTIONS ------------- */

function drawHeaderStrip(ctx, hx, hy, hw, holes, pinY) {
  ctx.fillStyle = '#141416';
  roundRect(ctx, hx, hy, hw, 12, 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#c8b06a';
  for (const cx of holes) {
    ctx.beginPath();
    ctx.arc(cx, pinY, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#0b0b0d';
  for (const cx of holes) {
    ctx.beginPath();
    ctx.arc(cx, pinY, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawSelectionRect(ctx, x, y, w, h) {
  ctx.save();
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 3]);
  ctx.shadowColor = '#00e5ff';
  ctx.shadowBlur = 6;
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawLED_on_board(ctx, cx, cy, color, r) {
  const isLit = color !== '#555' && color !== '#333' && color !== '#444';
  if (isLit) {
    const pulse = 1 + Math.sin(Date.now() / 250) * 0.08;
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, (r * 3.5) * pulse);
    glow.addColorStop(0, color);
    glow.addColorStop(0.35, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, (r * 3.5) * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12 * pulse;
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  if (isLit) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.25, cy - r * 0.25, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
}

function hexToRgba(hex, alpha) {
  if (!hex || !hex.startsWith('#')) return `rgba(255,50,50,${alpha})`;
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = parseInt(h.slice(0, 2), 16) || 0;
  const g = parseInt(h.slice(2, 4), 16) || 0;
  const b = parseInt(h.slice(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${alpha})`;
}

function getInstPinState(inst, pinId, sim) {
  if (inst && inst.runtimeState && inst.runtimeState.val !== undefined) {
    return inst.runtimeState.val;
  }
  if (inst && inst.runtimeState && inst.runtimeState.lit !== undefined) {
    return inst.runtimeState.lit ? 1 : 0;
  }
  if (!sim || !sim.pinStates) return 0;
  if (window.CircuitCanvas && typeof window.CircuitCanvas._getConnectedPinNum === 'function') {
    const pinNum = window.CircuitCanvas._getConnectedPinNum(inst.id, pinId);
    if (pinNum !== null) return sim.pinStates[`pin_${pinNum}`] || 0;
  }
  return sim.pinStates[`${inst.id}_${pinId}`] || 0;
}

function getInstPinPWM(inst, pinId, sim) {
  if (inst && inst.runtimeState && inst.runtimeState[pinId] !== undefined) {
    return inst.runtimeState[pinId];
  }
  if (!sim || !sim.pinStates) return 0;
  if (window.CircuitCanvas && typeof window.CircuitCanvas._getConnectedPinNum === 'function') {
    const pinNum = window.CircuitCanvas._getConnectedPinNum(inst.id, pinId);
    if (pinNum !== null) return sim.pinStates[`pin_${pinNum}`] || 0;
  }
  return sim.pinStates[`${inst.id}_${pinId}`] || 0;
}

/* Resistor color bands */
function resistorBands(val) {
  const COLORS = ['#000', '#884400', '#ff0000', '#ff8800', '#ffff00', '#00aa00', '#0000ff', '#aa00aa', '#888888', '#ffffff'];
  const digits = String(Math.round(val)).replace(/0+$/, '');
  const significant = digits.padStart(2, '0');
  const multiplier = Math.floor(Math.log10(val)) - 1;
  return [
    COLORS[parseInt(significant[0])] || '#000',
    COLORS[parseInt(significant[1])] || '#000',
    COLORS[Math.max(0, multiplier)] || '#000',
  ];
}

function formatResistance(val, unit) {
  if (unit) return val + unit;
  if (val >= 1000000) return (val / 1000000).toFixed(1) + 'M\u03A9';
  if (val >= 1000) return (val / 1000).toFixed(1) + 'k\u03A9';
  return val + '\u03A9';
}

/* Get all world-space pin positions for a component instance */
function getComponentPins(inst) {
  const def = COMPONENT_DEFS[inst.type];
  if (!def) return [];
  return def.pins.map(pin => ({
    ...pin,
    worldX: inst.x + pin.x,
    worldY: inst.y + pin.y,
    instId: inst.id,
  }));
}

/* ------------- COMPONENT CATALOG (for UI display) ------------- */
const COMPONENT_CATALOG = [
  { category: 'Boards', ids: ['arduino_uno', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'arduino_nano', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc'] },
  {
    category: 'Output', ids: ['multi_led_array', 'rgb_led', 'buzzer', 'seg7', 'tm1637', 'lcd1602', 'lcd1602_i2c', 'lcd2004_i2c', 'oled_ssd1306', 'neopixel', 'neopixel_strip', 'neopixel_ring', 'neopixel_8x8_matrix', 'bulb_12v', 'max7219', 'ili9341', 'u8g2_oled', 'tft_display', 'ir_led'],
    dropdown: {
      id: 'led', label: 'LED', icon: '💡', desc: 'Light Emitting Diode',
      variants: [
        { id: 'led', name: 'Red LED', color: '#ff3333', icon: '🔴' },
        { id: 'led_green', name: 'Green LED', color: '#33ff33', icon: '🟢' },
        { id: 'led_blue', name: 'Blue LED', color: '#3366ff', icon: '🔵' },
        { id: 'led_yellow', name: 'Yellow LED', color: '#ffff33', icon: '🟡' },
        { id: 'led_orange', name: 'Orange LED', color: '#ff9933', icon: '🟠' },
        { id: 'led_white', name: 'White LED', color: '#ffffff', icon: '⚪' },
      ]
    }
  },
  { category: 'Input', ids: ['push_button', 'potentiometer', 'joystick', 'keypad_4x4', 'rotary_encoder', 'dip_switch', 'slide_switch', 'ir_remote', 'ir_receiver'] },
  { category: 'Logic', ids: ['logic_level_in', 'logic_level_out'] },
  { category: 'Actuators', ids: ['servo', 'dc_motor', 'dc_water_pump', 'solenoid_valve', 'relay', 'ssr_8ch', 'stepper_28byj', 'l298n', 'servo_continuous', 'tb6600', 'nema17'] },
  { category: 'Audio', ids: ['max98357a', 'speaker_4ohm', 'dfplayer_mini', 'tea5767', 'fm_transmitter'] },
  { category: 'Sensors', ids: ['dht11', 'dht22', 'soil_moisture', 'tds_sensor', 'sound_sensor', 'tcs34725', 'hall_sensor', 'ttp223_touch', 'acs712', 'vibration_sensor', 'mpu9250', 'ds18b20', 'hcsr04', 'ldr', 'pir', 'mpu6050', 'ds3231', 'ir_obstacle', 'flex_sensor', 'thermistor', 'lm35_sensor', 'bme280', 'vl53l0x', 'hx711', 'water_flow_sensor', 'load_cell', 'bh1750', 'ina219', 'max6675', 'mq2_gas', 'mq3_gas', 'mq7_gas', 'mq135_gas', 'ccs811', 'pulse_sensor', 'max30102', 'max30100', 'v_to_i_420ma', 'i_to_v_420ma'] },
  { category: 'Passive', ids: ['resistor', 'capacitor', 'inductor', 'transformer', 'breadboard', 'breadboard_small', 'diode_1n4007', 'bridge_rectifier', 'npn_transistor', 'pnp_transistor', 'n_mosfet', 'p_mosfet', 'n_jfet', 'p_jfet'] },
  { category: 'Power', ids: ['power_5v', 'power_gnd', 'battery', 'mb102_power', 'bench_power_supply'] },
  {
    category: 'Digital ICs',
    ids: ['ic_555', 'ic_74hc00', 'ic_74hc02', 'ic_74hc04', 'ic_74hc08', 'ic_74hc14', 'ic_74hc32', 'ic_74hc86',
      'ic_74hc74', 'ic_74hc76', 'ic_74hc47', 'ic_74hc85', 'ic_74hc138', 'ic_74hc139', 'ic_74hc148',
      'ic_74hc151', 'ic_74hc153', 'ic_74hc164', 'ic_74hc165', 'ic_74hc193', 'ic_74hc245', 'ic_74hc283',
      'ic_74hc595', 'ic_74hc4017', 'ic_8255', 'lm741']
  },
  {
    category: 'Analog ICs',
    ids: ['lm358', 'lm324', 'lm393', 'cd4066', 'lm741', 'ic_dac0808', 'ic_adc0804', 'ic_mcp3008', 'ic_mcp4725']
  },
  { category: 'Communication', ids: ['wifi_module', 'mcp2515_can', 'w5500_module', 'network_server', 'network_router', 'network_switch', 'network_hub', 'network_pc', 'lora_module', 'sd_card', 'hc05', 'gps_neo6m', 'rc522', 'rfid_card', 'gsm_module_2g', 'gsm_module_4g', 'gsm_module_5g'] },
  {
    category: 'Instruments',
    ids: ['multimeter', 'func_gen', 'dso_4ch'],
    dropdown: {
      id: 'probe', label: 'Probes', icon: '🔍', desc: 'Oscilloscope, DSO & Logic Analyzer Probes',
      variants: [
        { id: 'osc_probe_ch1', name: 'OSC CH1', icon: '🟢', color: '#73ff00' },
        { id: 'osc_probe_ch2', name: 'OSC CH2', icon: '🟠', color: '#ff9800' },
        { id: 'dso_probe_ch1', name: 'DSO CH1', icon: '🟡', color: '#ffe600' },
        { id: 'dso_probe_ch2', name: 'DSO CH2', icon: '🔵', color: '#00e5ff' },
        { id: 'dso_probe_ch3', name: 'DSO CH3', icon: '🟣', color: '#ff3090' },
        { id: 'dso_probe_ch4', name: 'DSO CH4', icon: '🟢', color: '#30ff60' },
        { id: 'la_probe_ch1', name: 'LA CH1', icon: '🔵', color: '#00e5ff' },
        { id: 'la_probe_ch2', name: 'LA CH2', icon: '🟠', color: '#ff9800' },
        { id: 'la_probe_ch3', name: 'LA CH3', icon: '🟢', color: '#4caf50' },
        { id: 'la_probe_ch4', name: 'LA CH4', icon: '🔴', color: '#ff5722' },
        { id: 'la_probe_ch5', name: 'LA CH5', icon: '🟣', color: '#ab47bc' },
        { id: 'la_probe_ch6', name: 'LA CH6', icon: '🟡', color: '#ffee33' },
        { id: 'la_probe_ch7', name: 'LA CH7', icon: '🩷', color: '#e91e63' },
        { id: 'la_probe_ch8', name: 'LA CH8', icon: '💚', color: '#76ff03' },
      ]
    }
  },
];

/**
 * Clamp one property value against the limits declared by its interactive
 * control (min / max / step).
 *
 * Every surface that can write a property — the properties panel, the on-canvas
 * sliders, the fullscreen control panel — should funnel typed numbers through
 * here so they all agree on what a legal value is. The sliders already enforced
 * their own range while dragging; the free-text number fields did not, which is
 * how things like Time/Div = 0 (a divisor) or V/Div = 0 reached the renderer and
 * blanked the display with Infinity/NaN geometry.
 *
 * Returns the value unchanged when there is no matching control, when the value
 * is not a number, or when it is non-finite (the caller decides what to
 * substitute for a NaN).
 *
 * @param {object|undefined} def  COMPONENT_DEFS entry for the component.
 * @param {string} key            Property name.
 * @param {number} value          Proposed value.
 * @returns {*}                   The bounded value.
 */
function clampPropValue(def, key, value) {
  if (typeof value !== 'number') return value;
  if (!def || !Array.isArray(def.interactive)) return value;
  const ctrl = def.interactive.find(c => c && c.field === key);
  if (!ctrl) return value;

  let v = value;
  if (typeof ctrl.min === 'number') v = Math.max(ctrl.min, v);
  if (typeof ctrl.max === 'number') v = Math.min(ctrl.max, v);
  if (typeof ctrl.step === 'number' && ctrl.step > 0) {
    v = Math.round(v / ctrl.step) * ctrl.step;
    // Re-apply the bounds after snapping — rounding can step over an edge.
    if (typeof ctrl.min === 'number') v = Math.max(ctrl.min, v);
    if (typeof ctrl.max === 'number') v = Math.min(ctrl.max, v);
    // Snap leaves float dust (0.1 / 0.0001 style artefacts); strip it.
    v = Number(v.toPrecision(12));
  }
  return v;
}

/**
 * Draw an RGB24 TFT framebuffer (`tftBuf.pixels`) onto `ctx` using a cached
 * offscreen canvas + ImageData so static or slow-changing screens don't emit
 * 76k-130k fillRect calls on every animation frame.
 */
function drawTftFramebuffer(ctx, tftBuf, fbW, fbH, screenX, screenY, screenW, screenH) {
  if (!tftBuf || !tftBuf.pixels || fbW <= 0 || fbH <= 0) return;
  const px = tftBuf.pixels;
  const expectedLen = fbW * fbH * 3;
  if (px.length < expectedLen) return;

  if (typeof document !== 'undefined' && typeof ctx.drawImage === 'function') {
    let off = tftBuf._offCanvas;
    let offCtx = tftBuf._offCtx;
    if (!off || off.width !== fbW || off.height !== fbH || !offCtx) {
      off = document.createElement('canvas');
      if (off && typeof off.getContext === 'function') {
        off.width = fbW;
        off.height = fbH;
        offCtx = off.getContext('2d');
      } else {
        off = null;
        offCtx = null;
      }
      if (off && offCtx && typeof offCtx.createImageData === 'function' && typeof offCtx.putImageData === 'function') {
        tftBuf._offCanvas = off;
        tftBuf._offCtx = offCtx;
        tftBuf._imgData = offCtx.createImageData(fbW, fbH);
        tftBuf._renderedVersion = -1;
      } else {
        off = null;
        offCtx = null;
      }
    }

    if (off && offCtx && tftBuf._imgData) {
      const version = tftBuf._version;
      const needsUpload = version === undefined || tftBuf._renderedVersion !== version;
      if (needsUpload) {
        const rgba = tftBuf._imgData.data;
        const totalPx = fbW * fbH;
        for (let p = 0, s = 0, d = 0; p < totalPx; p++, s += 3, d += 4) {
          const r = px[s] || 0;
          const g = px[s + 1] || 0;
          const b = px[s + 2] || 0;
          rgba[d] = r;
          rgba[d + 1] = g;
          rgba[d + 2] = b;
          rgba[d + 3] = (r === 0 && g === 0 && b === 0) ? 0 : 255;
        }
        offCtx.putImageData(tftBuf._imgData, 0, 0);
        if (version !== undefined) tftBuf._renderedVersion = version;
      }
      ctx.drawImage(off, screenX, screenY, screenW, screenH);
      return;
    }
  }

  // Fallback for headless/mock canvases without offscreen 2D ImageData:
  // batch horizontal runs of identical non-black pixels into single fillRects.
  const scaleX = screenW / fbW;
  const scaleY = screenH / fbH;
  const h = Math.ceil(scaleY);
  for (let fy = 0; fy < fbH; fy++) {
    let fx = 0;
    while (fx < fbW) {
      const idx = (fy * fbW + fx) * 3;
      const r = px[idx] || 0;
      const g = px[idx + 1] || 0;
      const b = px[idx + 2] || 0;
      if (r === 0 && g === 0 && b === 0) {
        fx++;
        continue;
      }
      let end = fx + 1;
      while (end < fbW) {
        const nIdx = (fy * fbW + end) * 3;
        if ((px[nIdx] || 0) !== r || (px[nIdx + 1] || 0) !== g || (px[nIdx + 2] || 0) !== b) break;
        end++;
      }
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(screenX + fx * scaleX, screenY + fy * scaleY, Math.ceil((end - fx) * scaleX), h);
      fx = end;
    }
  }
}

/* Standard Adafruit_GFX / HD44780 5x7 pixel font (ASCII 32..126, 5 column bytes per glyph) */
const OLED_FONT_5X7 = [
  0x00,0x00,0x00,0x00,0x00, 0x00,0x00,0x5F,0x00,0x00,
  0x00,0x07,0x00,0x07,0x00, 0x14,0x7F,0x14,0x7F,0x14,
  0x24,0x2A,0x7F,0x2A,0x12, 0x23,0x13,0x08,0x64,0x62,
  0x36,0x49,0x56,0x20,0x50, 0x00,0x08,0x07,0x03,0x00,
  0x00,0x1C,0x22,0x41,0x00, 0x00,0x41,0x22,0x1C,0x00,
  0x2A,0x1C,0x7F,0x1C,0x2A, 0x08,0x08,0x3E,0x08,0x08,
  0x00,0x80,0x70,0x30,0x00, 0x08,0x08,0x08,0x08,0x08,
  0x00,0x00,0x60,0x60,0x00, 0x20,0x10,0x08,0x04,0x02,
  0x3E,0x51,0x49,0x45,0x3E, 0x00,0x42,0x7F,0x40,0x00,
  0x72,0x49,0x49,0x49,0x46, 0x21,0x41,0x49,0x4D,0x33,
  0x18,0x14,0x12,0x7F,0x10, 0x27,0x45,0x45,0x45,0x39,
  0x3C,0x4A,0x49,0x49,0x31, 0x41,0x21,0x11,0x09,0x07,
  0x36,0x49,0x49,0x49,0x36, 0x46,0x49,0x49,0x29,0x1E,
  0x00,0x00,0x14,0x00,0x00, 0x00,0x40,0x34,0x00,0x00,
  0x00,0x08,0x14,0x22,0x41, 0x14,0x14,0x14,0x14,0x14,
  0x00,0x41,0x22,0x14,0x08, 0x02,0x01,0x59,0x09,0x06,
  0x3E,0x41,0x5D,0x59,0x4E, 0x7C,0x12,0x11,0x12,0x7C,
  0x7F,0x49,0x49,0x49,0x36, 0x3E,0x41,0x41,0x41,0x22,
  0x7F,0x41,0x41,0x41,0x3E, 0x7F,0x49,0x49,0x49,0x41,
  0x7F,0x09,0x09,0x09,0x01, 0x3E,0x41,0x41,0x51,0x73,
  0x7F,0x08,0x08,0x08,0x7F, 0x00,0x41,0x7F,0x41,0x00,
  0x20,0x40,0x41,0x3F,0x01, 0x7F,0x08,0x14,0x22,0x41,
  0x7F,0x40,0x40,0x40,0x40, 0x7F,0x02,0x1C,0x02,0x7F,
  0x7F,0x04,0x08,0x10,0x7F, 0x3E,0x41,0x41,0x41,0x3E,
  0x7F,0x09,0x09,0x09,0x06, 0x3E,0x41,0x51,0x21,0x5E,
  0x7F,0x09,0x19,0x29,0x46, 0x26,0x49,0x49,0x49,0x32,
  0x03,0x01,0x7F,0x01,0x03, 0x3F,0x40,0x40,0x40,0x3F,
  0x1F,0x20,0x40,0x20,0x1F, 0x3F,0x40,0x38,0x40,0x3F,
  0x63,0x14,0x08,0x14,0x63, 0x03,0x04,0x78,0x04,0x03,
  0x61,0x59,0x49,0x4D,0x43, 0x00,0x7F,0x41,0x41,0x41,
  0x02,0x04,0x08,0x10,0x20, 0x00,0x41,0x41,0x41,0x7F,
  0x04,0x02,0x01,0x02,0x04, 0x40,0x40,0x40,0x40,0x40,
  0x00,0x03,0x07,0x08,0x00, 0x20,0x54,0x54,0x78,0x40,
  0x7F,0x28,0x44,0x44,0x38, 0x38,0x44,0x44,0x44,0x28,
  0x38,0x44,0x44,0x28,0x7F, 0x38,0x54,0x54,0x54,0x18,
  0x00,0x08,0x7E,0x09,0x02, 0x18,0xA4,0xA4,0x9C,0x78,
  0x7F,0x08,0x04,0x04,0x78, 0x00,0x44,0x7D,0x40,0x00,
  0x20,0x40,0x40,0x3D,0x00, 0x7F,0x10,0x28,0x44,0x00,
  0x00,0x41,0x7F,0x40,0x00, 0x7C,0x04,0x78,0x04,0x78,
  0x7C,0x08,0x04,0x04,0x78, 0x38,0x44,0x44,0x44,0x38,
  0xFC,0x18,0x24,0x24,0x18, 0x18,0x24,0x24,0x18,0xFC,
  0x7C,0x08,0x04,0x04,0x08, 0x48,0x54,0x54,0x54,0x24,
  0x04,0x04,0x3F,0x44,0x24, 0x3C,0x40,0x40,0x20,0x7C,
  0x1C,0x20,0x40,0x20,0x1C, 0x3C,0x40,0x30,0x40,0x3C,
  0x44,0x28,0x10,0x28,0x44, 0x4C,0x90,0x90,0x90,0x7C,
  0x44,0x64,0x54,0x4C,0x44, 0x00,0x08,0x36,0x41,0x00,
  0x00,0x00,0x77,0x00,0x00, 0x00,0x41,0x36,0x08,0x00,
  0x02,0x01,0x02,0x04,0x02
];

const OLED_EXTRA_GLYPHS = {
  0xB0: [0x06, 0x09, 0x09, 0x06, 0x00], // Degree °
  247:  [0x06, 0x09, 0x09, 0x06, 0x00], // CP437 degree (char)247
  248:  [0x06, 0x09, 0x09, 0x06, 0x00], // CP437 degree (char)248
  0xB5: [0x7C, 0x20, 0x20, 0x3C, 0x20], // Micro µ
};

function getOledGlyph(ch) {
  const code = ch.charCodeAt(0);
  if (code >= 32 && code <= 126) {
    const idx = (code - 32) * 5;
    return [
      OLED_FONT_5X7[idx],
      OLED_FONT_5X7[idx + 1],
      OLED_FONT_5X7[idx + 2],
      OLED_FONT_5X7[idx + 3],
      OLED_FONT_5X7[idx + 4],
    ];
  }
  return OLED_EXTRA_GLYPHS[code] || OLED_EXTRA_GLYPHS[0x3F] || [0x00, 0x00, 0x00, 0x00, 0x00];
}

/**
 * Rasterize 5x7 bitmap text into a 1-bit monochrome pixel buffer (`Uint8Array`),
 * strictly clamped to [0, w) x [0, h) so text never overflows display bounds.
 */
function rasterizeOledText(pixels, w, h, startX, startY, text, size = 1, fg = 1, bg = undefined) {
  if (!pixels || !text) return;
  const sz = Math.max(1, Math.round(Number(size) || 1));
  const str = String(text);
  const fgBit = fg === 0 ? 0 : 1;
  const hasBg = bg !== undefined && bg !== null && (bg ? 1 : 0) !== fgBit;
  const bgBit = hasBg ? (bg ? 1 : 0) : 0;

  let cx = Math.round(Number(startX) || 0);
  let cy = Math.round(Number(startY) || 0);
  const originX = cx;

  const setBit = (px, py, bit) => {
    if (px >= 0 && px < w && py >= 0 && py < h) {
      pixels[py * w + px] = bit;
    }
  };

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\r') continue;
    if (ch === '\n') {
      cx = originX;
      cy += 8 * sz;
      continue;
    }
    const glyph = getOledGlyph(ch);
    if (hasBg) {
      for (let py = 0; py < 8 * sz; py++) {
        for (let px = 0; px < 6 * sz; px++) {
          setBit(cx + px, cy + py, bgBit);
        }
      }
    }
    for (let col = 0; col < 5; col++) {
      const bits = glyph[col] || 0;
      for (let row = 0; row < 7; row++) {
        if (bits & (1 << row)) {
          for (let dy = 0; dy < sz; dy++) {
            for (let dx = 0; dx < sz; dx++) {
              setBit(cx + col * sz + dx, cy + row * sz + dy, fgBit);
            }
          }
        }
      }
    }
    cx += 6 * sz;
  }
}

const OLED_PALETTES = {
  cyan:        { top: [56, 189, 248],  main: [56, 189, 248],  css: '#38bdf8', glow: 'rgba(56, 189, 248, 0.35)' },
  yellow_blue: { top: [251, 191, 36],  main: [56, 189, 248],  css: '#38bdf8', glow: 'rgba(56, 189, 248, 0.30)' },
  white:       { top: [241, 245, 249], main: [241, 245, 249], css: '#f1f5f9', glow: 'rgba(241, 245, 249, 0.30)' },
  green:       { top: [74, 222, 128],  main: [74, 222, 128],  css: '#4ade80', glow: 'rgba(74, 222, 128, 0.32)' },
};

/**
 * Render a 128x64 monochrome OLED state (pixels + any unrasterized texts) onto
 * `ctx` strictly clipped to (screenX, screenY, screenW, screenH).
 */
function drawOledFramebuffer(ctx, o, screenX, screenY, screenW, screenH, colorKey = 'cyan') {
  if (!o) return;
  const W = 128;
  const H = 64;
  const pal = OLED_PALETTES[colorKey] || OLED_PALETTES.cyan;
  const inv = !!o.invert;
  const contrastFactor = o.contrast !== undefined ? Math.max(0.25, Math.min(1, 0.25 + (Number(o.contrast) / 255) * 0.75)) : 1;
  const dimFactor = o.dimmed ? 0.5 : 1;
  const alpha = Math.max(0.2, contrastFactor * dimFactor);

  // Merge pixels + any unrasterized text entries into a scratch 128x64 buffer
  let buf = o.pixels;
  const pendingTexts = Array.isArray(o.texts) ? o.texts.filter(t => !t._rasterized) : [];
  if (pendingTexts.length > 0) {
    buf = buf ? new Uint8Array(buf) : new Uint8Array(W * H);
    for (const t of pendingTexts) {
      rasterizeOledText(buf, W, H, t.x, t.y, t.text, t.size || 1, t.color === 0 ? 0 : 1, t.bg);
    }
  }
  if (!buf) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(screenX, screenY, screenW, screenH);
  ctx.clip();

  // Fast offscreen ImageData rendering in browser
  if (typeof document !== 'undefined' && typeof ctx.drawImage === 'function') {
    let off = o._offCanvas;
    let offCtx = o._offCtx;
    if (!off || off.width !== W || off.height !== H || !offCtx) {
      off = document.createElement('canvas');
      if (off && typeof off.getContext === 'function') {
        off.width = W;
        off.height = H;
        offCtx = off.getContext('2d');
      } else {
        off = null;
        offCtx = null;
      }
      if (off && offCtx && typeof offCtx.createImageData === 'function' && typeof offCtx.putImageData === 'function') {
        o._offCanvas = off;
        o._offCtx = offCtx;
        o._imgData = offCtx.createImageData(W, H);
        o._renderedSig = '';
      } else {
        off = null;
        offCtx = null;
      }
    }

    if (off && offCtx && o._imgData) {
      const sig = `${o._version || 0}|${inv ? 1 : 0}|${colorKey}|${pendingTexts.length}`;
      if (o._renderedSig !== sig || pendingTexts.length > 0) {
        const rgba = o._imgData.data;
        const bgR = 1, bgG = 3, bgB = 6;
        for (let py = 0; py < H; py++) {
          const litRGB = py < 16 ? pal.top : pal.main;
          for (let px = 0; px < W; px++) {
            const idx = py * W + px;
            const d = idx * 4;
            const on = (buf[idx] ? 1 : 0) ^ (inv ? 1 : 0);
            if (on) {
              rgba[d] = litRGB[0];
              rgba[d + 1] = litRGB[1];
              rgba[d + 2] = litRGB[2];
              rgba[d + 3] = 255;
            } else {
              rgba[d] = bgR;
              rgba[d + 1] = bgG;
              rgba[d + 2] = bgB;
              rgba[d + 3] = 255;
            }
          }
        }
        offCtx.putImageData(o._imgData, 0, 0);
        o._renderedSig = sig;
      }

      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = alpha;
      // Subtle single-pass OLED phosphor bloom when powered
      if (o.power && pal.glow) {
        ctx.shadowColor = pal.glow;
        ctx.shadowBlur = 3.5;
      }
      ctx.drawImage(off, screenX, screenY, screenW, screenH);
      ctx.shadowBlur = 0;
      ctx.imageSmoothingEnabled = prevSmooth;
      ctx.restore();
      return;
    }
  }

  // Fallback for headless/mock canvases (row-run batched fillRect)
  const scaleX = screenW / W;
  const scaleY = screenH / H;
  const cellH = Math.ceil(scaleY);
  ctx.globalAlpha = alpha;
  if (inv) {
    ctx.fillStyle = pal.css;
    ctx.fillRect(screenX, screenY, screenW, screenH);
  }
  for (let py = 0; py < H; py++) {
    const litRGB = py < 16 ? pal.top : pal.main;
    const litHex = inv ? '#010306' : `rgb(${litRGB[0]},${litRGB[1]},${litRGB[2]})`;
    let px = 0;
    while (px < W) {
      const bit = buf[py * W + px] ? 1 : 0;
      const isLit = inv ? bit === 0 : bit === 1;
      if (!isLit) {
        px++;
        continue;
      }
      let end = px + 1;
      while (end < W) {
        const nextBit = buf[py * W + end] ? 1 : 0;
        if ((inv ? nextBit === 0 : nextBit === 1) !== true) break;
        end++;
      }
      ctx.fillStyle = litHex;
      ctx.fillRect(screenX + px * scaleX, screenY + py * scaleY, Math.ceil((end - px) * scaleX), cellH);
      px = end;
    }
  }
  ctx.restore();
}

/* Export */
window.ArduinoComponents = {
  Component,
  COMPONENT_DEFS,
  COMPONENT_CLASSES,
  COMPONENT_CATALOG,
  GRID,
  PIN_TYPE,
  roundRect,
  drawSelectionRect,
  getComponentPins,
  hexToRgba,
  resistorBands,
  formatResistance,
  registerComponent,
  getComponentClass,
  createComponent,
  clampPropValue,
  drawTftFramebuffer,
  OLED_FONT_5X7,
  rasterizeOledText,
  drawOledFramebuffer,
};
