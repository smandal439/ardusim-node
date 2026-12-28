/* -------------------------------------------------------
   subcircuits.js — Reusable Custom Subcircuits / Black-Box Modules
   ------------------------------------------------------- */

'use strict';

(function () {
  const LS_KEY = 'ardusim_custom_subcircuits_v1';

  const MODULE_COLORS = [
    '#0f766e', '#1d4ed8', '#6d28d9', '#b45309', '#be185d', '#047857', '#4338ca',
  ];

  const BUILTIN_SUBCIRCUITS = [
    {
      id: 'subckt_level_shifter_5v_3v3',
      name: '5V->3.3V Divider',
      color: '#0f766e',
      builtIn: true,
      desc: 'Passive 1kΩ/2kΩ voltage divider (Vout = 3.33V at 5V input) for safely interfacing 5V TX/MOSI/SCK signals to 3.3V logic',
      search: 'level shifter 5v 3.3v divider logic voltage step down',
      ports: [
        { id: 'VIN', label: 'VIN', type: 'power', targetInstId: 'r_top', targetPinId: 'p1', side: 'left' },
        { id: 'GND', label: 'GND', type: 'gnd', targetInstId: 'r_bot', targetPinId: 'p2', side: 'left' },
        { id: 'VOUT', label: 'VOUT', type: 'signal', targetInstId: 'r_top', targetPinId: 'p2', side: 'right' },
      ],
      components: [
        { id: 'r_top', type: 'resistor', x: 0, y: 0, rotation: 0, props: { value: 1, unit: 'kΩ' } },
        { id: 'r_bot', type: 'resistor', x: 0, y: 80, rotation: 0, props: { value: 2, unit: 'kΩ' } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'r_top', pinId: 'p2' }, to: { instId: 'r_bot', pinId: 'p1' } },
      ],
    },
    {
      id: 'subckt_r2r_dac_4bit',
      name: '4-Bit R-2R DAC',
      color: '#1d4ed8',
      builtIn: true,
      desc: '8-resistor R-2R ladder (10kΩ/20kΩ) converting 4 digital bits (B0-B3) into 16 analog voltage levels (0V to 4.69V)',
      search: 'dac r2r ladder 4bit analog converter digital resistors',
      ports: [
        { id: 'B0', label: 'B0', type: 'signal', targetInstId: 'r_b0', targetPinId: 'p1', side: 'left' },
        { id: 'B1', label: 'B1', type: 'signal', targetInstId: 'r_b1', targetPinId: 'p1', side: 'left' },
        { id: 'B2', label: 'B2', type: 'signal', targetInstId: 'r_b2', targetPinId: 'p1', side: 'left' },
        { id: 'B3', label: 'B3', type: 'signal', targetInstId: 'r_b3', targetPinId: 'p1', side: 'left' },
        { id: 'GND', label: 'GND', type: 'gnd', targetInstId: 'r_gnd', targetPinId: 'p2', side: 'left' },
        { id: 'VOUT', label: 'VOUT', type: 'signal', targetInstId: 'r_b3', targetPinId: 'p2', side: 'right' },
      ],
      components: [
        { id: 'r_gnd', type: 'resistor', x: 0, y: 0, rotation: 0, props: { value: 20, unit: 'kΩ' } },
        { id: 'r_b0', type: 'resistor', x: 0, y: 70, rotation: 0, props: { value: 20, unit: 'kΩ' } },
        { id: 'r_s01', type: 'resistor', x: 90, y: 35, rotation: 0, props: { value: 10, unit: 'kΩ' } },
        { id: 'r_b1', type: 'resistor', x: 90, y: 110, rotation: 0, props: { value: 20, unit: 'kΩ' } },
        { id: 'r_s12', type: 'resistor', x: 180, y: 35, rotation: 0, props: { value: 10, unit: 'kΩ' } },
        { id: 'r_b2', type: 'resistor', x: 180, y: 110, rotation: 0, props: { value: 20, unit: 'kΩ' } },
        { id: 'r_s23', type: 'resistor', x: 270, y: 35, rotation: 0, props: { value: 10, unit: 'kΩ' } },
        { id: 'r_b3', type: 'resistor', x: 270, y: 110, rotation: 0, props: { value: 20, unit: 'kΩ' } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'r_gnd', pinId: 'p1' }, to: { instId: 'r_b0', pinId: 'p2' } },
        { id: 'w2', from: { instId: 'r_b0', pinId: 'p2' }, to: { instId: 'r_s01', pinId: 'p1' } },
        { id: 'w3', from: { instId: 'r_s01', pinId: 'p2' }, to: { instId: 'r_b1', pinId: 'p2' } },
        { id: 'w4', from: { instId: 'r_b1', pinId: 'p2' }, to: { instId: 'r_s12', pinId: 'p1' } },
        { id: 'w5', from: { instId: 'r_s12', pinId: 'p2' }, to: { instId: 'r_b2', pinId: 'p2' } },
        { id: 'w6', from: { instId: 'r_b2', pinId: 'p2' }, to: { instId: 'r_s23', pinId: 'p1' } },
        { id: 'w7', from: { instId: 'r_s23', pinId: 'p2' }, to: { instId: 'r_b3', pinId: 'p2' } },
      ],
    },
    {
      id: 'subckt_npn_driver',
      name: 'NPN Load Driver',
      color: '#b45309',
      builtIn: true,
      desc: 'Low-side 2N2222 NPN switch with 1kΩ base resistor, 1N4007 flyback diode, and live green input LED',
      search: 'npn transistor driver relay motor switch flyback diode 2n2222',
      ports: [
        { id: 'IN', label: 'IN', type: 'signal', targetInstId: 'r_base', targetPinId: 'p1', side: 'left' },
        { id: 'GND', label: 'GND', type: 'gnd', targetInstId: 'q1', targetPinId: 'emitter', side: 'left' },
        { id: 'VCC', label: 'VCC', type: 'power', targetInstId: 'd_fly', targetPinId: 'cathode', side: 'right' },
        { id: 'LOAD-', label: 'LOAD-', type: 'signal', targetInstId: 'q1', targetPinId: 'collector', side: 'right' },
      ],
      components: [
        { id: 'r_base', type: 'resistor', x: 0, y: 40, rotation: 0, props: { value: 1, unit: 'kΩ' } },
        { id: 'r_led', type: 'resistor', x: 0, y: 120, rotation: 0, props: { value: 220, unit: 'Ω' } },
        { id: 'led_ind', type: 'led_green', x: 90, y: 110, rotation: 0, props: { color: '#33ff66', colorName: 'Green' } },
        { id: 'q1', type: 'npn_transistor', x: 90, y: 20, rotation: 0, props: { model: '2N2222', beta: 160, vbe_on: 0.65, vce_sat: 0.20, early_voltage: 100 } },
        { id: 'd_fly', type: 'diode_1n4007', x: 180, y: 30, rotation: 0, props: {} },
      ],
      wires: [
        { id: 'w1', from: { instId: 'r_base', pinId: 'p2' }, to: { instId: 'q1', pinId: 'base' } },
        { id: 'w2', from: { instId: 'r_base', pinId: 'p1' }, to: { instId: 'r_led', pinId: 'p1' } },
        { id: 'w3', from: { instId: 'r_led', pinId: 'p2' }, to: { instId: 'led_ind', pinId: 'anode' } },
        { id: 'w4', from: { instId: 'led_ind', pinId: 'cathode' }, to: { instId: 'q1', pinId: 'emitter' } },
        { id: 'w5', from: { instId: 'q1', pinId: 'collector' }, to: { instId: 'd_fly', pinId: 'anode' } },
      ],
    },
    {
      id: 'subckt_mosfet_driver',
      name: 'MOSFET Power Drv',
      color: '#be185d',
      builtIn: true,
      desc: 'High-current IRF540N N-MOSFET low-side PWM driver with 100Ω gate resistor, 10kΩ pull-down, 1N4007 flyback, and status LED',
      search: 'mosfet irf540n pwm power driver switch flyback motor heater',
      ports: [
        { id: 'GATE', label: 'GATE', type: 'signal', targetInstId: 'r_gate', targetPinId: 'p1', side: 'left' },
        { id: 'GND', label: 'GND', type: 'gnd', targetInstId: 'm1', targetPinId: 'source', side: 'left' },
        { id: 'VCC', label: 'VCC', type: 'power', targetInstId: 'd_fly', targetPinId: 'cathode', side: 'right' },
        { id: 'LOAD-', label: 'LOAD-', type: 'signal', targetInstId: 'm1', targetPinId: 'drain', side: 'right' },
      ],
      components: [
        { id: 'r_gate', type: 'resistor', x: 0, y: 30, rotation: 0, props: { value: 100, unit: 'Ω' } },
        { id: 'r_pd', type: 'resistor', x: 80, y: 110, rotation: 0, props: { value: 10, unit: 'kΩ' } },
        { id: 'r_led', type: 'resistor', x: 0, y: 120, rotation: 0, props: { value: 220, unit: 'Ω' } },
        { id: 'led_ind', type: 'led_yellow', x: 0, y: 190, rotation: 0, props: { color: '#ffee33', colorName: 'Yellow' } },
        { id: 'm1', type: 'n_mosfet', x: 110, y: 20, rotation: 0, props: { model: 'IRF540N', vth: 3.0, rds_on: 0.044, kn: 5.0, lambda: 0.005 } },
        { id: 'd_fly', type: 'diode_1n4007', x: 200, y: 30, rotation: 0, props: {} },
      ],
      wires: [
        { id: 'w1', from: { instId: 'r_gate', pinId: 'p2' }, to: { instId: 'm1', pinId: 'gate' } },
        { id: 'w2', from: { instId: 'r_gate', pinId: 'p2' }, to: { instId: 'r_pd', pinId: 'p1' } },
        { id: 'w3', from: { instId: 'r_pd', pinId: 'p2' }, to: { instId: 'm1', pinId: 'source' } },
        { id: 'w4', from: { instId: 'r_gate', pinId: 'p1' }, to: { instId: 'r_led', pinId: 'p1' } },
        { id: 'w5', from: { instId: 'r_led', pinId: 'p2' }, to: { instId: 'led_ind', pinId: 'anode' } },
        { id: 'w6', from: { instId: 'led_ind', pinId: 'cathode' }, to: { instId: 'm1', pinId: 'source' } },
        { id: 'w7', from: { instId: 'm1', pinId: 'drain' }, to: { instId: 'd_fly', pinId: 'anode' } },
      ],
    },
    {
      id: 'subckt_bridge_psu',
      name: 'Bridge Rect PSU',
      color: '#6d28d9',
      builtIn: true,
      desc: 'RS804 full-wave bridge rectifier with 470µF smoothing capacitor, 10kΩ bleeder, and live DC power LED',
      search: 'bridge rectifier ac dc psu power supply filter capacitor',
      ports: [
        { id: 'AC1', label: 'AC1', type: 'signal', targetInstId: 'br1', targetPinId: 'ac1', side: 'left' },
        { id: 'AC2', label: 'AC2', type: 'signal', targetInstId: 'br1', targetPinId: 'ac2', side: 'left' },
        { id: 'DC+', label: 'DC+', type: 'power', targetInstId: 'br1', targetPinId: 'pos', side: 'right' },
        { id: 'DC-', label: 'DC-', type: 'gnd', targetInstId: 'br1', targetPinId: 'neg', side: 'right' },
      ],
      components: [
        { id: 'br1', type: 'bridge_rectifier', x: 0, y: 40, rotation: 0, props: { model: 'RS804' } },
        { id: 'c_filt', type: 'capacitor', x: 100, y: 30, rotation: 0, props: { value: 470, unit: 'µF' } },
        { id: 'r_bleed', type: 'resistor', x: 160, y: 30, rotation: 0, props: { value: 10, unit: 'kΩ' } },
        { id: 'r_led', type: 'resistor', x: 230, y: 0, rotation: 0, props: { value: 330, unit: 'Ω' } },
        { id: 'led_pwr', type: 'led_green', x: 230, y: 70, rotation: 0, props: { color: '#33ff66', colorName: 'Green' } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'br1', pinId: 'pos' }, to: { instId: 'c_filt', pinId: 'pos' } },
        { id: 'w2', from: { instId: 'c_filt', pinId: 'pos' }, to: { instId: 'r_bleed', pinId: 'p1' } },
        { id: 'w3', from: { instId: 'r_bleed', pinId: 'p1' }, to: { instId: 'r_led', pinId: 'p1' } },
        { id: 'w4', from: { instId: 'r_led', pinId: 'p2' }, to: { instId: 'led_pwr', pinId: 'anode' } },
        { id: 'w5', from: { instId: 'br1', pinId: 'neg' }, to: { instId: 'c_filt', pinId: 'neg' } },
        { id: 'w6', from: { instId: 'c_filt', pinId: 'neg' }, to: { instId: 'r_bleed', pinId: 'p2' } },
        { id: 'w7', from: { instId: 'r_bleed', pinId: 'p2' }, to: { instId: 'led_pwr', pinId: 'cathode' } },
      ],
    },
    {
      id: 'subckt_status_led_3ch',
      name: '3-LED Status Mod',
      color: '#047857',
      builtIn: true,
      desc: 'Triple Red/Yellow/Green status LED indicator bank with built-in 220Ω series resistors and common GND',
      search: 'traffic light status led bank red yellow green indicator module',
      ports: [
        { id: 'R_IN', label: 'R_IN', type: 'signal', targetInstId: 'r_red', targetPinId: 'p1', side: 'left' },
        { id: 'Y_IN', label: 'Y_IN', type: 'signal', targetInstId: 'r_yel', targetPinId: 'p1', side: 'left' },
        { id: 'G_IN', label: 'G_IN', type: 'signal', targetInstId: 'r_grn', targetPinId: 'p1', side: 'left' },
        { id: 'GND', label: 'GND', type: 'gnd', targetInstId: 'led_g', targetPinId: 'cathode', side: 'right' },
      ],
      components: [
        { id: 'r_red', type: 'resistor', x: 0, y: 0, rotation: 0, props: { value: 220, unit: 'Ω' } },
        { id: 'led_r', type: 'led', x: 90, y: 0, rotation: 0, props: { color: '#ff3333', colorName: 'Red' } },
        { id: 'r_yel', type: 'resistor', x: 0, y: 80, rotation: 0, props: { value: 220, unit: 'Ω' } },
        { id: 'led_y', type: 'led_yellow', x: 90, y: 80, rotation: 0, props: { color: '#ffee33', colorName: 'Yellow' } },
        { id: 'r_grn', type: 'resistor', x: 0, y: 160, rotation: 0, props: { value: 220, unit: 'Ω' } },
        { id: 'led_g', type: 'led_green', x: 90, y: 160, rotation: 0, props: { color: '#33ff66', colorName: 'Green' } },
      ],
      wires: [
        { id: 'w1', from: { instId: 'r_red', pinId: 'p2' }, to: { instId: 'led_r', pinId: 'anode' } },
        { id: 'w2', from: { instId: 'r_yel', pinId: 'p2' }, to: { instId: 'led_y', pinId: 'anode' } },
        { id: 'w3', from: { instId: 'r_grn', pinId: 'p2' }, to: { instId: 'led_g', pinId: 'anode' } },
        { id: 'w4', from: { instId: 'led_r', pinId: 'cathode' }, to: { instId: 'led_y', pinId: 'cathode' } },
        { id: 'w5', from: { instId: 'led_y', pinId: 'cathode' }, to: { instId: 'led_g', pinId: 'cathode' } },
      ],
    },
  ];

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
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

  const SubcircuitManager = {
    _modules: new Map(),
    _listeners: new Set(),

    init() {
      this.registerDefaults({ notify: false });
      this._loadFromStorage();
    },

    registerDefaults(opts = {}) {
      for (const mod of BUILTIN_SUBCIRCUITS) {
        if (!this._modules.has(mod.id)) {
          this.register(mod, { persist: false, notify: false });
        }
      }
      if (opts.notify) this._emitChange();
    },

    getBuiltins() {
      return BUILTIN_SUBCIRCUITS.map(m => JSON.parse(JSON.stringify(m)));
    },

    onChange(fn) {
      if (typeof fn === 'function') this._listeners.add(fn);
      return () => this._listeners.delete(fn);
    },

    _emitChange() {
      for (const fn of this._listeners) {
        try { fn(this.list()); } catch (_) {}
      }
    },

    list() {
      return Array.from(this._modules.values());
    },

    get(id) {
      return this._modules.get(id) || null;
    },

    isSubcircuitType(type) {
      return typeof type === 'string' && (type.startsWith('subckt_') || this._modules.has(type));
    },

    _loadFromStorage() {
      try {
        if (typeof localStorage === 'undefined') return;
        const raw = localStorage.getItem(LS_KEY);
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          for (const mod of arr) {
            if (mod && mod.id) this.register(mod, { persist: false, notify: false });
          }
        }
      } catch (_) { /* ignore corrupt storage */ }
    },

    _saveToStorage() {
      try {
        if (typeof localStorage === 'undefined') return;
        const customOnly = this.list().filter(m => !m.builtIn);
        localStorage.setItem(LS_KEY, JSON.stringify(customOnly));
      } catch (_) {}
    },

    /**
     * Compute package dimensions and left/right pin coordinates from exposed ports.
     */
    _layoutPackage(ports) {
      const safePorts = Array.isArray(ports) ? ports : [];
      const leftPorts = [];
      const rightPorts = [];
      safePorts.forEach((p, idx) => {
        if (p.side === 'right') rightPorts.push(p);
        else if (p.side === 'left') leftPorts.push(p);
        else if (/^(gnd|out|q\d*|cathode|neg)/i.test(p.label || p.id)) rightPorts.push(p);
        else if (leftPorts.length <= rightPorts.length) leftPorts.push(p);
        else rightPorts.push(p);
      });

      const maxRows = Math.max(1, leftPorts.length, rightPorts.length);
      const pinPitch = 22;
      const topPad = 30;
      const width = 136;
      const height = Math.max(64, topPad + maxRows * pinPitch + 12);

      const pins = [];
      leftPorts.forEach((p, i) => {
        const y = topPad + i * pinPitch;
        p.side = 'left';
        p.x = 0;
        p.y = y;
        pins.push({ id: p.id, label: p.label || p.id, type: p.type || 'signal', x: 0, y, side: 'left' });
      });
      rightPorts.forEach((p, i) => {
        const y = topPad + i * pinPitch;
        p.side = 'right';
        p.x = width;
        p.y = y;
        pins.push({ id: p.id, label: p.label || p.id, type: p.type || 'signal', x: width, y, side: 'right' });
      });

      return { width, height, pins };
    },

    /**
     * Build a COMPONENT_DEFS entry for a subcircuit definition so Canvas, Search, and Engine treat it natively.
     */
    register(modDef, opts = {}) {
      if (!modDef || !modDef.id) return null;
      const clean = JSON.parse(JSON.stringify(modDef));
      const layout = this._layoutPackage(clean.ports || []);
      clean.width = layout.width;
      clean.height = layout.height;
      clean.color = clean.color || MODULE_COLORS[this._modules.size % MODULE_COLORS.length];

      this._modules.set(clean.id, clean);

      const AC = typeof window !== 'undefined' ? window.ArduinoComponents : null;
      if (AC && AC.COMPONENT_DEFS) {
        const compDef = {
          id: clean.id,
          name: clean.name || 'Custom Subcircuit',
          category: 'Custom Modules',
          icon: '📦',
          desc: clean.desc || `${(clean.components || []).length} parts, ${(clean.ports || []).length} pins — Custom Black-Box Module`,
          search: `${clean.search || ''} subcircuit custom module blackbox ${clean.name || ''}`.trim().toLowerCase(),
          width: layout.width,
          height: layout.height,
          pins: layout.pins,
          defaultProps: {
            label: clean.name || 'Module',
            subcircuitDef: clean,
          },
          properties: [
            { key: 'label', label: 'Module Label', type: 'text' },
          ],
          draw: (ctx, inst, sim) => this.drawModule(ctx, inst, sim, clean),
        };
        AC.COMPONENT_DEFS[clean.id] = compDef;

        if (Array.isArray(AC.COMPONENT_CATALOG)) {
          let group = AC.COMPONENT_CATALOG.find(g => g.category === 'Custom Modules');
          if (!group) {
            group = { category: 'Custom Modules', ids: [] };
            AC.COMPONENT_CATALOG.push(group);
          }
          if (!group.ids.includes(clean.id)) {
            group.ids.push(clean.id);
          }
        }
      }

      if (opts.persist !== false) this._saveToStorage();
      if (opts.notify !== false) this._emitChange();
      return clean;
    },

    remove(id) {
      if (!this._modules.has(id)) return false;
      this._modules.delete(id);
      const AC = typeof window !== 'undefined' ? window.ArduinoComponents : null;
      if (AC) {
        if (AC.COMPONENT_DEFS) delete AC.COMPONENT_DEFS[id];
        if (Array.isArray(AC.COMPONENT_CATALOG)) {
          const group = AC.COMPONENT_CATALOG.find(g => g.category === 'Custom Modules');
          if (group) group.ids = group.ids.filter(x => x !== id);
        }
      }
      this._saveToStorage();
      this._emitChange();
      return true;
    },

    /**
     * Inspect selected components + wires on canvas to extract internal topology and candidate external ports.
     */
    analyzeSelection(components, wires) {
      const selected = (components || []).filter(c => c.selected);
      if (selected.length === 0) return null;

      const selIds = new Set(selected.map(c => c.id));
      const internalComps = JSON.parse(JSON.stringify(selected, (k, v) => (k === '_componentInstance' || k === 'selected' ? undefined : v)));

      // Normalize coordinates around (0, 0) bounding box
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const defs = (typeof window !== 'undefined' && window.ArduinoComponents?.COMPONENT_DEFS) || {};
      for (const c of internalComps) {
        const d = defs[c.type];
        minX = Math.min(minX, c.x);
        minY = Math.min(minY, c.y);
        maxX = Math.max(maxX, c.x + (d ? d.width : (c.width || 40)));
        maxY = Math.max(maxY, c.y + (d ? d.height : (c.height || 40)));
      }
      for (const c of internalComps) {
        c.x = Math.round(c.x - minX);
        c.y = Math.round(c.y - minY);
      }

      const internalWires = [];
      const boundaryWires = [];
      const boundaryPinKeys = new Set();

      for (const w of (wires || [])) {
        const fromIn = selIds.has(w.from.instId);
        const toIn = selIds.has(w.to.instId);
        if (fromIn && toIn) {
          const cloned = JSON.parse(JSON.stringify(w));
          if (Array.isArray(cloned.waypoints)) {
            cloned.waypoints = cloned.waypoints.map(p => ({ x: Math.round(p.x - minX), y: Math.round(p.y - minY) }));
          }
          internalWires.push(cloned);
        } else if (fromIn || toIn) {
          boundaryWires.push(w);
          const innerEp = fromIn ? w.from : w.to;
          boundaryPinKeys.add(`${innerEp.instId}:${innerEp.pinId}`);
        }
      }

      // Build candidate port list: boundary-wired pins first (auto-checked), then open internal pins
      const candidatePorts = [];
      const usedLabels = new Set();
      const makePortLabel = (comp, pin) => {
        const baseRaw = String(pin.label || pin.id || 'PIN').replace(/[^A-Za-z0-9_+−-]/g, '') || pin.id;
        let cand = baseRaw;
        let idx = 2;
        while (usedLabels.has(cand.toUpperCase())) {
          cand = `${baseRaw}_${idx++}`;
        }
        usedLabels.add(cand.toUpperCase());
        return cand;
      };

      for (const c of selected) {
        const def = defs[c.type];
        if (!def || !Array.isArray(def.pins)) continue;
        for (const pin of def.pins) {
          const pk = `${c.id}:${pin.id}`;
          const isBoundary = boundaryPinKeys.has(pk);
          const hasInternalWire = internalWires.some(w =>
            (w.from.instId === c.id && w.from.pinId === pin.id) ||
            (w.to.instId === c.id && w.to.pinId === pin.id)
          );
          // Skip pins that are exclusively wired internally unless boundary-connected
          if (hasInternalWire && !isBoundary) continue;

          const label = makePortLabel(c, pin);
          candidatePorts.push({
            key: pk,
            id: label,
            label,
            type: pin.type || 'signal',
            targetInstId: c.id,
            targetPinId: pin.id,
            compLabel: c.props?.label || def.name || c.id,
            pinLabel: pin.label || pin.id,
            isBoundary,
            selected: isBoundary || !hasInternalWire,
          });
        }
      }

      return {
        centerX: (minX + maxX) / 2,
        centerY: (minY + maxY) / 2,
        components: internalComps,
        wires: internalWires,
        boundaryWires,
        candidatePorts,
      };
    },

    /**
     * Create and register a new Subcircuit module definition from analyzed selection & chosen ports.
     */
    createModule({ name, color, analysis, selectedPorts }) {
      const cleanName = String(name || 'Custom Module').trim() || 'Custom Module';
      const slug = cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'module';
      const id = `subckt_${slug}_${Date.now().toString(36).slice(-4)}`;

      // Ensure unique port IDs
      const seenPortIds = new Set();
      const ports = (selectedPorts || []).map((p, idx) => {
        let pid = String(p.label || p.id || `P${idx + 1}`).trim() || `P${idx + 1}`;
        let uniq = pid;
        let n = 2;
        while (seenPortIds.has(uniq)) uniq = `${pid}_${n++}`;
        seenPortIds.add(uniq);
        return {
          id: uniq,
          label: uniq,
          type: p.type || 'signal',
          targetInstId: p.targetInstId,
          targetPinId: p.targetPinId,
          side: p.side || undefined,
        };
      });

      const modDef = {
        id,
        name: cleanName,
        color: color || MODULE_COLORS[this._modules.size % MODULE_COLORS.length],
        createdAt: Date.now(),
        ports,
        components: analysis.components,
        wires: analysis.wires,
      };

      return this.register(modDef, { persist: true, notify: true });
    },

    /**
     * Draw a placed Black-Box IC / Subcircuit package on canvas.
     */
    drawModule(ctx, inst, sim, fallbackDef = null) {
      const modDef = inst.props?.subcircuitDef || this.get(inst.type) || fallbackDef;
      if (!modDef) return;
      const w = modDef.width || 136;
      const h = modDef.height || 72;
      const accent = modDef.color || '#0f766e';
      const { x, y } = inst;

      ctx.save();
      ctx.translate(x, y);

      // Lead legs
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      for (const p of (modDef.ports || [])) {
        if (p.side === 'left') {
          ctx.beginPath(); ctx.moveTo(0, p.y); ctx.lineTo(10, p.y); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.moveTo(w - 10, p.y); ctx.lineTo(w, p.y); ctx.stroke();
        }
      }

      // DIP/IC Body
      ctx.fillStyle = '#181c24';
      roundRectPath(ctx, 10, 2, w - 20, h - 4, 6);
      ctx.fill();
      ctx.strokeStyle = inst.selected ? '#00e5ff' : accent;
      ctx.lineWidth = inst.selected ? 2 : 1.5;
      ctx.stroke();

      // Header Accent Strip + IC Notch
      ctx.fillStyle = accent;
      roundRectPath(ctx, 10, 2, w - 20, 18, 5);
      ctx.fill();
      ctx.fillStyle = '#0d1117';
      ctx.beginPath();
      ctx.arc(w / 2, 2, 5, 0, Math.PI);
      ctx.fill();

      // Title
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const title = String(inst.props?.label || modDef.name || 'Module').slice(0, 16);
      ctx.fillText(title, w / 2, 11);

      // Mini status indicator dots (reflect live inner LED/active state if available)
      const activeLeds = inst.runtimeState?.innerLeds || [];
      if (activeLeds.length > 0) {
        activeLeds.slice(0, 4).forEach((led, idx) => {
          const lx = w - 22 - idx * 8;
          ctx.beginPath();
          ctx.arc(lx, h - 10, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = led.lit ? (led.color || '#4ade80') : '#334155';
          ctx.fill();
        });
      }

      // Port Labels
      ctx.font = "600 8.5px 'JetBrains Mono', Consolas, monospace";
      ctx.textBaseline = 'middle';
      for (const p of (modDef.ports || [])) {
        ctx.fillStyle = p.type === 'gnd' ? '#9ca3af' : (p.type === 'power' ? '#fca5a5' : '#e2e8f0');
        if (p.side === 'left') {
          ctx.textAlign = 'left';
          ctx.fillText(p.label || p.id, 15, p.y);
        } else {
          ctx.textAlign = 'right';
          ctx.fillText(p.label || p.id, w - 15, p.y);
        }
      }

      // Subtitle / part count at bottom
      ctx.fillStyle = '#64748b';
      ctx.font = '600 7.5px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${(modDef.components || []).length} parts`, 15, h - 10);

      ctx.restore();
    },

    /**
     * Restore embedded subcircuit definitions from deserialized components/project JSON.
     */
    hydrateFromCircuit(circuitData) {
      if (!circuitData) return;
      if (Array.isArray(circuitData.subcircuits)) {
        for (const sc of circuitData.subcircuits) {
          this.register(sc, { persist: false, notify: false });
        }
      }
      if (Array.isArray(circuitData.components)) {
        for (const c of circuitData.components) {
          if (c?.props?.subcircuitDef && !this.get(c.type)) {
            this.register(c.props.subcircuitDef, { persist: false, notify: false });
          }
        }
      }
      this._emitChange();
    },
  };

  SubcircuitManager.init();
  window.SubcircuitManager = SubcircuitManager;
})();
