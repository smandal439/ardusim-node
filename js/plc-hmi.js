/* -------------------------------------------------------
   plc-hmi.js — Floating / Dockable PLC HMI Screen Builder & Runtime
   Provides customizable Edit & Run HMI screens bound to Ardu-PLC 328
   I/O (I0.x, Q0.x, M0.x, AI0.x, AQ0.0, R0–R3, and Modbus MB:id:reg).
   ------------------------------------------------------- */

'use strict';

(function (global) {
  const WIDGET_TYPES = [
    { type: 'button', label: 'Button', icon: '🔘', w: 2, h: 2 },
    { type: 'switch', label: 'Switch', icon: '🎚️', w: 2, h: 2 },
    { type: 'lamp', label: 'Lamp', icon: '💡', w: 2, h: 2 },
    { type: 'numeric', label: 'Numeric', icon: '🔢', w: 3, h: 2 },
    { type: 'gauge', label: 'Gauge', icon: '⏱️', w: 3, h: 3 },
    { type: 'bar', label: 'Bar', icon: '📶', w: 3, h: 2 },
    { type: 'tank', label: 'Tank', icon: '🛢️', w: 3, h: 4 },
    { type: 'slider', label: 'Slider', icon: '🎛️', w: 4, h: 2 },
    { type: 'alarm', label: 'Alarm', icon: '🚨', w: 4, h: 2 },
    { type: 'label', label: 'Label', icon: '🏷️', w: 4, h: 1 },
  ];

  const COLORS = [
    { name: 'Green', value: '#2ecc71' },
    { name: 'Red', value: '#e74c3c' },
    { name: 'Amber', value: '#f39c12' },
    { name: 'Cyan', value: '#00bcd4' },
    { name: 'Blue', value: '#3498db' },
    { name: 'Purple', value: '#9b59b6' },
  ];

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function plcConst() {
    return global.PLCLadder || {
      INPUTS: ['I0_0', 'I0_1', 'I0_2', 'I0_3', 'I0_4', 'I0_5'],
      OUTPUTS: ['Q0_0', 'Q0_1', 'Q0_2', 'Q0_3', 'Q0_4'],
      MARKERS: ['M0_0', 'M0_1', 'M0_2', 'M0_3', 'M0_4', 'M0_5', 'M0_6', 'M0_7'],
      ANALOG_INPUTS: ['AI0_0', 'AI0_1', 'AI0_2', 'AI0_3'],
      ANALOG_OUTPUTS: ['AQ0_0'],
      REGISTERS: ['R0', 'R1', 'R2', 'R3'],
      INPUT_PINS: { I0_0: 2, I0_1: 3, I0_2: 4, I0_3: 5, I0_4: 7, I0_5: 12 },
      OUTPUT_PINS: { Q0_0: 8, Q0_1: 9, Q0_2: 10, Q0_3: 11, Q0_4: 13 },
      ANALOG_INPUT_PINS: { AI0_0: 14, AI0_1: 15, AI0_2: 16, AI0_3: 17 },
      ANALOG_OUTPUT_PINS: { AQ0_0: 6 },
    };
  }

  function formatTag(addr, tags) {
    if (!addr) return '';
    if (addr.startsWith('MB:')) return addr;
    const base = addr === 'AQ0_0' ? 'AQ0.0' : addr.replace('_', '.');
    const alias = tags && tags[addr];
    return alias ? `${base} (${alias})` : base;
  }

  function getTagGroups(onlyWritable = false, analogWritableOnly = false) {
    const c = plcConst();
    if (analogWritableOnly) {
      return [
        { label: 'Analog Inputs (Override)', items: c.ANALOG_INPUTS },
        { label: 'Integer Registers', items: c.REGISTERS },
      ];
    }
    if (onlyWritable) {
      return [
        { label: 'Digital Inputs (Force)', items: c.INPUTS },
        { label: 'Internal Markers', items: c.MARKERS },
      ];
    }
    return [
      { label: 'Digital Outputs', items: c.OUTPUTS },
      { label: 'Digital Inputs', items: c.INPUTS },
      { label: 'Internal Markers', items: c.MARKERS },
      { label: 'Analog Inputs', items: c.ANALOG_INPUTS },
      { label: 'Analog Outputs', items: c.ANALOG_OUTPUTS },
      { label: 'Integer Registers', items: c.REGISTERS },
    ];
  }

  function buildTagOptionsHtml(selected, tags, widgetType) {
    const onlyBoolWrite = widgetType === 'button' || widgetType === 'switch';
    const onlyNumWrite = widgetType === 'slider';
    const groups = getTagGroups(onlyBoolWrite, onlyNumWrite);
    let html = groups.map(g => {
      const opts = g.items.map(addr =>
        `<option value="${addr}"${addr === selected ? ' selected' : ''}>${esc(formatTag(addr, tags))}</option>`
      ).join('');
      return `<optgroup label="${esc(g.label)}">${opts}</optgroup>`;
    }).join('');
    if (!onlyBoolWrite && !onlyNumWrite) {
      const mbSel = typeof selected === 'string' && selected.startsWith('MB:') ? selected : 'MB:1:0';
      const isMb = typeof selected === 'string' && selected.startsWith('MB:');
      html += `<optgroup label="Modbus RTU"><option value="${esc(mbSel)}"${isMb ? ' selected' : ''}>${esc(mbSel)} (Custom MB)</option></optgroup>`;
    }
    return html;
  }

  function buildTemplates() {
    return {
      motor: {
        title: 'Motor Control Station',
        cols: 12,
        mode: 'run',
        widgets: [
          { id: 'w_lbl', type: 'label', label: 'MOTOR STARTER & DRIVE', col: 1, row: 1, w: 12, h: 1, align: 'left' },
          { id: 'w_start', type: 'button', label: 'START', tag: 'I0_0', mode: 'momentary', color: '#2ecc71', onText: 'PRESSED', offText: 'START', col: 1, row: 2, w: 3, h: 2 },
          { id: 'w_stop', type: 'button', label: 'STOP', tag: 'I0_1', mode: 'momentary', color: '#e74c3c', onText: 'STOPPING', offText: 'STOP', col: 4, row: 2, w: 3, h: 2 },
          { id: 'w_run', type: 'lamp', label: 'MOTOR RUN', tag: 'Q0_0', color: '#2ecc71', onText: 'RUNNING', offText: 'STOPPED', col: 7, row: 2, w: 3, h: 2 },
          { id: 'w_fault', type: 'lamp', label: 'FAULT / OVERLOAD', tag: 'Q0_1', color: '#e74c3c', onText: 'TRIP', offText: 'OK', col: 10, row: 2, w: 3, h: 2 },
          { id: 'w_spd', type: 'slider', label: 'SPEED REF', tag: 'AI0_0', min: 0, max: 1023, step: 16, unit: 'cnt', color: '#3498db', col: 1, row: 4, w: 6, h: 2 },
          { id: 'w_vfd', type: 'gauge', label: 'DRIVE OUTPUT', tag: 'AQ0_0', min: 0, max: 255, unit: 'PWM', color: '#00bcd4', col: 7, row: 4, w: 6, h: 3 },
        ],
      },
      tank: {
        title: 'Tank Level SCADA',
        cols: 12,
        mode: 'run',
        widgets: [
          { id: 'w_lbl', type: 'label', label: 'PROCESS VESSEL T-101', col: 1, row: 1, w: 12, h: 1, align: 'left' },
          { id: 'w_tank', type: 'tank', label: 'TANK LEVEL', tag: 'AI0_0', min: 0, max: 1023, unit: 'L', scale: 0.09775, decimals: 0, color: '#00bcd4', warnHigh: 80, critHigh: 92, col: 1, row: 2, w: 4, h: 4 },
          { id: 'w_num', type: 'numeric', label: 'LEVEL %', tag: 'AI0_0', min: 0, max: 1023, scale: 0.09775, decimals: 1, unit: '%', color: '#00bcd4', col: 5, row: 2, w: 4, h: 2 },
          { id: 'w_pump', type: 'lamp', label: 'FEED PUMP', tag: 'Q0_0', color: '#2ecc71', onText: 'ON', offText: 'OFF', col: 9, row: 2, w: 4, h: 2 },
          { id: 'w_valve', type: 'bar', label: 'VALVE OPENING', tag: 'AQ0_0', min: 0, max: 255, scale: 0.39215, decimals: 0, unit: '%', color: '#3498db', col: 5, row: 4, w: 4, h: 2 },
          { id: 'w_alarm', type: 'alarm', label: 'HIGH LEVEL ALARM', tag: 'Q0_1', alarmOp: '>=', alarmVal: 1, message: 'Tank High-High Level!', color: '#e74c3c', col: 9, row: 4, w: 4, h: 2 },
          { id: 'w_man', type: 'slider', label: 'SIM LEVEL INPUT', tag: 'AI0_0', min: 0, max: 1023, step: 16, unit: 'raw', color: '#f39c12', col: 1, row: 6, w: 12, h: 2 },
        ],
      },
      traffic: {
        title: 'Intersection Traffic HMI',
        cols: 12,
        mode: 'run',
        widgets: [
          { id: 'w_lbl', type: 'label', label: 'TRAFFIC SIGNAL CONTROLLER', col: 1, row: 1, w: 12, h: 1, align: 'left' },
          { id: 'w_ped', type: 'button', label: 'PEDESTRIAN', tag: 'I0_0', mode: 'momentary', color: '#3498db', onText: 'REQ', offText: 'WAIT', col: 1, row: 2, w: 3, h: 2 },
          { id: 'w_red', type: 'lamp', label: 'RED', tag: 'Q0_0', color: '#e74c3c', onText: 'STOP', offText: 'OFF', col: 4, row: 2, w: 3, h: 2 },
          { id: 'w_yel', type: 'lamp', label: 'AMBER', tag: 'Q0_1', color: '#f39c12', onText: 'CAUTION', offText: 'OFF', col: 7, row: 2, w: 3, h: 2 },
          { id: 'w_grn', type: 'lamp', label: 'GREEN', tag: 'Q0_2', color: '#2ecc71', onText: 'GO', offText: 'OFF', col: 10, row: 2, w: 3, h: 2 },
        ],
      },
      empty: {
        title: 'PLC Operator HMI',
        cols: 12,
        mode: 'edit',
        widgets: [],
      },
    };
  }

  function autoBuildFromProgram(program) {
    const tags = (program && program.tags) || {};
    const c = plcConst();
    const usedInputs = new Set();
    const usedOutputs = new Set();
    const usedMarkers = new Set();
    const usedAnalogIn = new Set();
    const usedAnalogOut = new Set();
    const usedRegs = new Set();

    const scanEl = el => {
      if (!el) return;
      if (el.type === 'BRANCH' && Array.isArray(el.paths)) {
        el.paths.forEach(p => p.forEach(scanEl));
        return;
      }
      [el.input, el.resetInput, el.downInput].forEach(op => {
        if (c.INPUTS.includes(op)) usedInputs.add(op);
        if (c.MARKERS.includes(op)) usedMarkers.add(op);
        if (c.OUTPUTS.includes(op)) usedOutputs.add(op);
      });
      [el.left, el.right, el.a, el.b, el.source, el.dest].forEach(op => {
        if (c.ANALOG_INPUTS.includes(op)) usedAnalogIn.add(op);
        if (c.ANALOG_OUTPUTS.includes(op)) usedAnalogOut.add(op);
        if (c.REGISTERS.includes(op)) usedRegs.add(op);
      });
    };

    if (program && program.mode === 'st' && typeof program.stCode === 'string') {
      const st = program.stCode;
      c.INPUTS.forEach(a => {
        if (st.includes(a.replace('_', '.')) || (tags[a] && st.includes(tags[a]))) usedInputs.add(a);
      });
      c.OUTPUTS.forEach(a => {
        if (st.includes(a.replace('_', '.')) || (tags[a] && st.includes(tags[a]))) usedOutputs.add(a);
      });
      c.MARKERS.forEach(a => {
        if (st.includes(a.replace('_', '.')) || (tags[a] && st.includes(tags[a]))) usedMarkers.add(a);
      });
      c.ANALOG_INPUTS.forEach(a => {
        if (st.includes(a.replace('_', '.')) || (tags[a] && st.includes(tags[a]))) usedAnalogIn.add(a);
      });
      if (st.includes('AQ0.0') || (tags.AQ0_0 && st.includes(tags.AQ0_0))) usedAnalogOut.add('AQ0_0');
      c.REGISTERS.forEach(a => {
        if (new RegExp(`\\b${a}\\b`).test(st) || (tags[a] && st.includes(tags[a]))) usedRegs.add(a);
      });
    } else if (program && Array.isArray(program.rungs)) {
      program.rungs.forEach(r => {
        (r.elements || []).forEach(scanEl);
        if (c.OUTPUTS.includes(r.output)) usedOutputs.add(r.output);
        if (c.MARKERS.includes(r.output)) usedMarkers.add(r.output);
        if (c.ANALOG_OUTPUTS.includes(r.output)) usedAnalogOut.add(r.output);
        if (c.ANALOG_INPUTS.includes(r.aoSource)) usedAnalogIn.add(r.aoSource);
        if (c.REGISTERS.includes(r.aoSource)) usedRegs.add(r.aoSource);
      });
    }

    if (!usedInputs.size && !usedOutputs.size && !usedAnalogIn.size) {
      return buildTemplates().motor;
    }

    const widgets = [];
    let col = 1;
    let row = 1;
    const place = (w, h, item) => {
      if (col + w - 1 > 12) {
        col = 1;
        row += 2;
      }
      widgets.push({ ...item, col, row, w, h });
      col += w;
    };

    let idx = 1;
    for (const addr of usedInputs) {
      place(3, 2, {
        id: `w_auto_${idx++}`,
        type: 'button',
        label: tags[addr] || addr.replace('_', '.'),
        tag: addr,
        mode: 'momentary',
        color: '#2ecc71',
      });
    }
    for (const addr of usedOutputs) {
      place(3, 2, {
        id: `w_auto_${idx++}`,
        type: 'lamp',
        label: tags[addr] || addr.replace('_', '.'),
        tag: addr,
        color: '#2ecc71',
      });
    }
    for (const addr of usedMarkers) {
      place(3, 2, {
        id: `w_auto_${idx++}`,
        type: 'lamp',
        label: tags[addr] || addr.replace('_', '.'),
        tag: addr,
        color: '#f39c12',
      });
    }
    for (const addr of usedAnalogIn) {
      place(4, 2, {
        id: `w_auto_${idx++}`,
        type: 'numeric',
        label: tags[addr] || addr.replace('_', '.'),
        tag: addr,
        min: 0,
        max: 1023,
        color: '#00bcd4',
      });
    }
    for (const addr of usedAnalogOut) {
      place(4, 2, {
        id: `w_auto_${idx++}`,
        type: 'bar',
        label: tags[addr] || 'AQ0.0',
        tag: addr,
        min: 0,
        max: 255,
        color: '#3498db',
      });
    }
    for (const addr of usedRegs) {
      place(3, 2, {
        id: `w_auto_${idx++}`,
        type: 'numeric',
        label: tags[addr] || addr,
        tag: addr,
        min: 0,
        max: 1000,
        color: '#9b59b6',
      });
    }

    return {
      title: 'PLC Operator HMI',
      cols: 12,
      mode: 'run',
      widgets,
    };
  }

  class PLCHmiManager {
    constructor() {
      this.config = buildTemplates().motor;
      this.hasCustomConfig = false;
      this.selectedId = null;
      this.acknowledgedAlarms = new Set();
      this.activePresses = new Set();
      this._modbusRegs = {};
      this._serialBuf = '';
      this._dragging = null;
      this._resizing = null;
      this._activeSliderId = null;
      this.initialized = false;
    }

    init() {
      if (this.initialized) return;
      this.initialized = true;
      this.pane = document.getElementById('pane-plc-hmi');
      if (!this.pane) return;

      this._buildShell();
      this._bindEvents();
      this.onProgramLoaded(window.App?.plcEditor?.program || null);
    }

    _buildShell() {
      this.pane.innerHTML = `
        <div class="plc-hmi-shell">
          <div class="plc-hmi-topbar">
            <div class="plc-hmi-brand">
              <span class="plc-hmi-status-dot" id="plc-hmi-run-dot"></span>
              <span class="plc-hmi-title-text" id="plc-hmi-title-text">PLC Operator HMI</span>
              <span class="plc-hmi-scan-info" id="plc-hmi-scan-info">STOPPED</span>
            </div>
            <div class="plc-hmi-topbar-actions">
              <div class="plc-hmi-mode-switch" role="group" aria-label="HMI Mode">
                <button type="button" class="plc-hmi-mode-btn active" data-hmi-mode="run">Run</button>
                <button type="button" class="plc-hmi-mode-btn" data-hmi-mode="edit">Edit</button>
              </div>
              <button type="button" class="plc-hmi-btn" id="plc-hmi-float-btn" title="Pop out HMI into floating window">⧉ Float</button>
            </div>
          </div>
          <div class="plc-hmi-editbar" id="plc-hmi-editbar" hidden>
            <div class="plc-hmi-palette">
              <span class="plc-hmi-bar-label">Add:</span>
              ${WIDGET_TYPES.map(w =>
                `<button type="button" class="plc-hmi-add-btn" data-hmi-add="${w.type}" title="Add ${w.label}">${w.icon} ${w.label}</button>`
              ).join('')}
            </div>
            <div class="plc-hmi-screen-opts">
              <label>Title <input type="text" id="plc-hmi-screen-title" maxlength="48" placeholder="Screen title"></label>
              <label>Cols
                <select id="plc-hmi-screen-cols" aria-label="Grid columns">
                  <option value="8">8</option>
                  <option value="12" selected>12</option>
                  <option value="16">16</option>
                </select>
              </label>
              <select id="plc-hmi-template-sel" aria-label="Load HMI preset">
                <option value="">Load Preset…</option>
                <option value="auto">Auto from PLC Tags</option>
                <option value="motor">Motor Control Station</option>
                <option value="tank">Tank Level SCADA</option>
                <option value="traffic">Traffic Controller</option>
                <option value="empty">Blank Screen</option>
              </select>
            </div>
          </div>
          <div class="plc-hmi-workspace">
            <div class="plc-hmi-canvas-wrap" id="plc-hmi-canvas-wrap">
              <div class="plc-hmi-grid" id="plc-hmi-grid"></div>
            </div>
            <aside class="plc-hmi-inspector" id="plc-hmi-inspector" hidden></aside>
          </div>
        </div>
      `;

      this.titleEl = document.getElementById('plc-hmi-title-text');
      this.scanEl = document.getElementById('plc-hmi-scan-info');
      this.dotEl = document.getElementById('plc-hmi-run-dot');
      this.editbarEl = document.getElementById('plc-hmi-editbar');
      this.gridEl = document.getElementById('plc-hmi-grid');
      this.canvasWrapEl = document.getElementById('plc-hmi-canvas-wrap');
      this.inspectorEl = document.getElementById('plc-hmi-inspector');
      this.floatBtn = document.getElementById('plc-hmi-float-btn');
    }

    _bindEvents() {
      this.pane.addEventListener('click', e => this._onClick(e));
      this.pane.addEventListener('change', e => this._onChange(e));
      this.pane.addEventListener('input', e => this._onInput(e));
      this.pane.addEventListener('pointerdown', e => this._onPointerDown(e));

      document.addEventListener('pointermove', e => this._onDocPointerMove(e));
      document.addEventListener('pointerup', e => this._onDocPointerUp(e));
      document.addEventListener('pointercancel', e => this._onDocPointerUp(e));
    }

    openFloating() {
      this.init();
      const app = window.App;
      if (!app) return;
      if (app._poppedInstrument?.tab === 'plc-hmi') {
        const popout = document.getElementById('instrument-popout');
        popout?.classList.remove('hidden');
        this.syncFloatButton();
        return;
      }
      if (typeof app.popoutInstrument === 'function') {
        app.popoutInstrument('plc-hmi');
        this.syncFloatButton();
      }
    }

    toggleFloating() {
      this.init();
      const app = window.App;
      if (!app) return;
      if (app._poppedInstrument?.tab === 'plc-hmi') {
        app.dockInstrument?.();
      } else {
        app.popoutInstrument?.('plc-hmi');
      }
      this.syncFloatButton();
    }

    syncFloatButton() {
      if (!this.floatBtn) return;
      const isFloating = window.App?._poppedInstrument?.tab === 'plc-hmi';
      this.floatBtn.textContent = isFloating ? '↙ Dock' : '⧉ Float';
      this.floatBtn.title = isFloating ? 'Dock HMI back to bottom panel' : 'Pop out HMI into floating window';
      const ladderBtn = document.getElementById('plc-toggle-hmi');
      const stBtn = document.getElementById('plc-st-toggle-hmi');
      ladderBtn?.classList.toggle('active', isFloating);
      stBtn?.classList.toggle('active', isFloating);
    }

    getConfig() {
      if (!this.hasCustomConfig) return null;
      const norm = global.PLCLadder?.normalizeHmi?.(this.config);
      return norm || JSON.parse(JSON.stringify(this.config));
    }

    onProgramLoaded(program) {
      this.acknowledgedAlarms.clear();
      this.selectedId = null;
      if (program && program.hmi) {
        const norm = global.PLCLadder?.normalizeHmi?.(program.hmi);
        this.config = norm || JSON.parse(JSON.stringify(program.hmi));
        this.hasCustomConfig = true;
      } else {
        this.config = autoBuildFromProgram(program);
        this.hasCustomConfig = false;
      }
      if (this.initialized) {
        this.renderScreen();
        this.renderLive();
      }
    }

    syncTags() {
      if (!this.initialized) return;
      if (!this.hasCustomConfig) {
        this.config = autoBuildFromProgram(window.App?.plcEditor?.program || null);
      }
      this.renderScreen();
      this.renderLive();
    }

    onSimStart() {
      this._modbusRegs = {};
      this._serialBuf = '';
      this.acknowledgedAlarms.clear();
      this.renderLive();
    }

    onSimStop() {
      this.activePresses.clear();
      this.renderLive();
    }

    onSerialData(text) {
      if (!text) return;
      this._serialBuf += text;
      const lines = this._serialBuf.split(/\r?\n/);
      this._serialBuf = lines.pop() || '';
      let updated = false;
      for (const line of lines) {
        const m = /MB\[id=(\d+),fc=\d+,reg=(\d+)\]=(-?\d+)/.exec(line);
        if (m) {
          this._modbusRegs[`MB:${m[1]}:${m[2]}`] = Number(m[3]);
          updated = true;
        }
      }
      if (updated) this.renderLive();
    }

    _commitChange() {
      this.hasCustomConfig = true;
      const norm = global.PLCLadder?.normalizeHmi?.(this.config);
      if (norm) this.config = norm;
      const plcEditor = window.App?.plcEditor;
      if (plcEditor && plcEditor.program) {
        plcEditor.program.hmi = this.getConfig();
        plcEditor._markChanged?.();
      }
    }

    _isEditMode() {
      return this.config.mode === 'edit';
    }

    _getSelectedWidget() {
      return (this.config.widgets || []).find(w => w.id === this.selectedId) || null;
    }

    _nextPlacement(w, h) {
      const cols = this.config.cols || 12;
      let maxRow = 1;
      for (const item of this.config.widgets || []) {
        maxRow = Math.max(maxRow, (item.row || 1) + (item.h || 2));
      }
      // Try finding first open slot row by row
      for (let r = 1; r <= maxRow + 1; r++) {
        for (let c = 1; c <= cols - w + 1; c++) {
          const overlaps = (this.config.widgets || []).some(other =>
            c < other.col + other.w &&
            c + w > other.col &&
            r < other.row + other.h &&
            r + h > other.row
          );
          if (!overlaps) return { col: c, row: r };
        }
      }
      return { col: 1, row: maxRow };
    }

    _addWidget(type) {
      const meta = WIDGET_TYPES.find(t => t.type === type);
      if (!meta || (this.config.widgets || []).length >= 64) return;
      const pos = this._nextPlacement(meta.w, meta.h);
      const id = `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const base = {
        id,
        type,
        label: type === 'label' ? 'SECTION HEADER' : meta.label.toUpperCase(),
        tag: type === 'label' ? '' : (type === 'button' || type === 'switch' ? 'I0_0' : (type === 'slider' ? 'AI0_0' : (type === 'numeric' || type === 'gauge' || type === 'bar' || type === 'tank' ? 'AI0_0' : 'Q0_0'))),
        col: pos.col,
        row: pos.row,
        w: meta.w,
        h: meta.h,
        color: type === 'alarm' ? '#e74c3c' : (type === 'tank' || type === 'numeric' ? '#00bcd4' : '#2ecc71'),
      };
      if (type === 'button') base.mode = 'momentary';
      if (type === 'slider') { base.min = 0; base.max = 1023; base.step = 16; }
      if (type === 'numeric' || type === 'gauge' || type === 'bar' || type === 'tank') {
        base.min = 0;
        base.max = 1023;
      }
      if (type === 'alarm') {
        base.tag = 'Q0_1';
        base.alarmOp = '>=';
        base.alarmVal = 1;
        base.message = 'Alarm Active';
      }
      this.config.widgets.push(base);
      this.selectedId = id;
      this._commitChange();
      this.renderScreen();
      this.renderLive();
    }

    _onClick(e) {
      if (e.target.closest('#plc-hmi-float-btn')) {
        this.toggleFloating();
        return;
      }

      const modeBtn = e.target.closest('[data-hmi-mode]');
      if (modeBtn) {
        this.config.mode = modeBtn.dataset.hmiMode === 'edit' ? 'edit' : 'run';
        if (this.config.mode === 'run') this.selectedId = null;
        this._commitChange();
        this.renderScreen();
        this.renderLive();
        return;
      }

      const addBtn = e.target.closest('[data-hmi-add]');
      if (addBtn) {
        this._addWidget(addBtn.dataset.hmiAdd);
        return;
      }

      const actionBtn = e.target.closest('[data-hmi-action]');
      if (actionBtn) {
        const action = actionBtn.dataset.hmiAction;
        const wid = actionBtn.dataset.widgetId || this.selectedId;
        const idx = (this.config.widgets || []).findIndex(w => w.id === wid);
        if (action === 'delete-widget' && idx >= 0) {
          this.config.widgets.splice(idx, 1);
          if (this.selectedId === wid) this.selectedId = null;
          this._commitChange();
          this.renderScreen();
          this.renderLive();
          return;
        }
        if (action === 'duplicate-widget' && idx >= 0 && this.config.widgets.length < 64) {
          const src = this.config.widgets[idx];
          const pos = this._nextPlacement(src.w, src.h);
          const copy = {
            ...JSON.parse(JSON.stringify(src)),
            id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            col: pos.col,
            row: pos.row,
          };
          this.config.widgets.push(copy);
          this.selectedId = copy.id;
          this._commitChange();
          this.renderScreen();
          this.renderLive();
          return;
        }
        if (action === 'ack-alarm' && wid) {
          this.acknowledgedAlarms.add(wid);
          this.renderLive();
          return;
        }
        if (action === 'release-override' && wid) {
          const w = this.config.widgets[idx];
          if (w) this._releaseAnalogOverride(w.tag);
          return;
        }
      }

      if (this._isEditMode()) {
        const card = e.target.closest('.plc-hmi-widget');
        if (card) {
          if (this.selectedId !== card.dataset.widgetId) {
            this.selectedId = card.dataset.widgetId;
            this.renderScreen();
            this.renderLive();
          }
          return;
        }
        if (e.target === this.gridEl || e.target === this.canvasWrapEl) {
          if (this.selectedId !== null) {
            this.selectedId = null;
            this.renderScreen();
            this.renderLive();
          }
        }
        return;
      }

      // Run mode: handle switch, toggle/set/reset buttons
      const switchBtn = e.target.closest('[data-hmi-switch]');
      if (switchBtn) {
        const w = (this.config.widgets || []).find(item => item.id === switchBtn.dataset.hmiSwitch);
        if (w) {
          const cur = this._readBool(w.tag);
          this._writeBool(w.tag, !cur, true);
          this.renderLive();
        }
        return;
      }

      const pushBtn = e.target.closest('[data-hmi-btn]');
      if (pushBtn) {
        const w = (this.config.widgets || []).find(item => item.id === pushBtn.dataset.hmiBtn);
        if (!w) return;
        const mode = w.mode || 'momentary';
        if (mode === 'toggle') {
          this._writeBool(w.tag, !this._readBool(w.tag), true);
          this.renderLive();
        } else if (mode === 'set') {
          this._writeBool(w.tag, true, true);
          this.renderLive();
        } else if (mode === 'reset') {
          this._writeBool(w.tag, false, true);
          this.renderLive();
        }
      }
    }

    _onPointerDown(e) {
      if (this._isEditMode()) {
        const resizeHandle = e.target.closest('.plc-hmi-resize');
        if (resizeHandle) {
          const card = resizeHandle.closest('.plc-hmi-widget');
          const w = (this.config.widgets || []).find(item => item.id === card?.dataset.widgetId);
          if (!w || !this.gridEl) return;
          e.preventDefault();
          this.selectedId = w.id;
          const rect = this.gridEl.getBoundingClientRect();
          const colW = rect.width / (this.config.cols || 12);
          this._resizing = {
            id: w.id,
            startX: e.clientX,
            startY: e.clientY,
            origW: w.w,
            origH: w.h,
            colW,
            rowH: 56,
          };
          return;
        }

        const card = e.target.closest('.plc-hmi-widget');
        if (card && !e.target.closest('button, input, select')) {
          const w = (this.config.widgets || []).find(item => item.id === card.dataset.widgetId);
          if (!w || !this.gridEl) return;
          e.preventDefault();
          if (this.selectedId !== w.id) {
            this.selectedId = w.id;
            this._renderInspector();
            this.gridEl.querySelectorAll('.plc-hmi-widget').forEach(n =>
              n.classList.toggle('is-selected', n.dataset.widgetId === w.id)
            );
          }
          const rect = this.gridEl.getBoundingClientRect();
          const colW = rect.width / (this.config.cols || 12);
          this._dragging = {
            id: w.id,
            startX: e.clientX,
            startY: e.clientY,
            origCol: w.col,
            origRow: w.row,
            colW,
            rowH: 56,
            moved: false,
          };
        }
        return;
      }

      // Run mode: momentary pushbuttons activate on pointerdown
      const pushBtn = e.target.closest('[data-hmi-btn]');
      if (pushBtn) {
        const w = (this.config.widgets || []).find(item => item.id === pushBtn.dataset.hmiBtn);
        if (w && (w.mode || 'momentary') === 'momentary') {
          this.activePresses.add(w.id);
          pushBtn.classList.add('is-pressed');
          this._writeBool(w.tag, true, true);
          this.renderLive();
        }
      }

      const slider = e.target.closest('[data-hmi-slider]');
      if (slider) {
        this._activeSliderId = slider.dataset.hmiSlider;
      }
    }

    _onDocPointerMove(e) {
      if (this._dragging) {
        const d = this._dragging;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (!d.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        d.moved = true;
        const w = (this.config.widgets || []).find(item => item.id === d.id);
        if (!w) return;
        const cols = this.config.cols || 12;
        const nextCol = Math.max(1, Math.min(cols - w.w + 1, d.origCol + Math.round(dx / d.colW)));
        const nextRow = Math.max(1, Math.min(40, d.origRow + Math.round(dy / d.rowH)));
        if (nextCol !== w.col || nextRow !== w.row) {
          w.col = nextCol;
          w.row = nextRow;
          const node = this.gridEl?.querySelector(`.plc-hmi-widget[data-widget-id="${w.id}"]`);
          if (node) {
            node.style.gridColumn = `${w.col} / span ${w.w}`;
            node.style.gridRow = `${w.row} / span ${w.h}`;
          }
        }
      } else if (this._resizing) {
        const r = this._resizing;
        const w = (this.config.widgets || []).find(item => item.id === r.id);
        if (!w) return;
        const cols = this.config.cols || 12;
        const dw = Math.round((e.clientX - r.startX) / r.colW);
        const dh = Math.round((e.clientY - r.startY) / r.rowH);
        const nextW = Math.max(1, Math.min(cols - w.col + 1, r.origW + dw));
        const nextH = Math.max(1, Math.min(8, r.origH + dh));
        if (nextW !== w.w || nextH !== w.h) {
          w.w = nextW;
          w.h = nextH;
          const node = this.gridEl?.querySelector(`.plc-hmi-widget[data-widget-id="${w.id}"]`);
          if (node) {
            node.style.gridColumn = `${w.col} / span ${w.w}`;
            node.style.gridRow = `${w.row} / span ${w.h}`;
          }
        }
      }
    }

    _onDocPointerUp() {
      if (this._dragging) {
        const moved = this._dragging.moved;
        this._dragging = null;
        if (moved) {
          this._commitChange();
          this._renderInspector();
        }
      }
      if (this._resizing) {
        this._resizing = null;
        this._commitChange();
        this.renderScreen();
        this.renderLive();
      }
      this._activeSliderId = null;

      if (this.activePresses.size > 0) {
        for (const wid of this.activePresses) {
          const w = (this.config.widgets || []).find(item => item.id === wid);
          if (w) {
            this._releaseBool(w.tag);
          }
          const btn = this.gridEl?.querySelector(`[data-hmi-btn="${wid}"]`);
          btn?.classList.remove('is-pressed');
        }
        this.activePresses.clear();
        this.renderLive();
      }
    }

    _onInput(e) {
      const slider = e.target.closest('[data-hmi-slider]');
      if (slider && !this._isEditMode()) {
        const w = (this.config.widgets || []).find(item => item.id === slider.dataset.hmiSlider);
        if (w) {
          const val = Number(slider.value);
          this._writeNumber(w.tag, val);
          const readout = this.gridEl?.querySelector(`[data-hmi-slider-val="${w.id}"]`);
          if (readout) readout.textContent = `${val}${w.unit ? ' ' + w.unit : ''}`;
          this.renderLive();
        }
        return;
      }

      if (e.target.id === 'plc-hmi-screen-title') {
        this.config.title = e.target.value.slice(0, 48);
        if (this.titleEl) this.titleEl.textContent = this.config.title || 'PLC Operator HMI';
        this._commitChange();
      }
    }

    _onChange(e) {
      if (e.target.id === 'plc-hmi-screen-cols') {
        this.config.cols = Math.max(6, Math.min(16, Number(e.target.value) || 12));
        this._commitChange();
        this.renderScreen();
        this.renderLive();
        return;
      }

      if (e.target.id === 'plc-hmi-template-sel') {
        const key = e.target.value;
        e.target.value = '';
        if (!key) return;
        const tpl = key === 'auto'
          ? autoBuildFromProgram(window.App?.plcEditor?.program || null)
          : buildTemplates()[key];
        if (tpl) {
          this.config = { ...tpl, mode: this.config.mode };
          this.selectedId = null;
          this._commitChange();
          this.renderScreen();
          this.renderLive();
        }
        return;
      }

      const propEl = e.target.closest('[data-hmi-prop]');
      if (propEl) {
        const w = this._getSelectedWidget();
        if (!w) return;
        const prop = propEl.dataset.hmiProp;
        if (prop === 'invert') {
          w.invert = propEl.checked;
        } else if (prop === 'col' || prop === 'row' || prop === 'w' || prop === 'h' || prop === 'min' || prop === 'max' || prop === 'step' || prop === 'decimals' || prop === 'scale' || prop === 'offset' || prop === 'alarmVal') {
          w[prop] = Number(propEl.value);
        } else if (prop === 'warnHigh' || prop === 'critHigh') {
          w[prop] = propEl.value === '' ? null : Number(propEl.value);
        } else if (prop === 'modbusCustom') {
          const clean = propEl.value.trim();
          if (/^MB:\d{1,3}:\d{1,5}$/.test(clean)) w.tag = clean;
        } else {
          w[prop] = propEl.value;
        }
        this._commitChange();
        this.renderScreen();
        this.renderLive();
      }
    }

    _readBool(tag) {
      const sim = window.ArduinoSim;
      const plcEditor = window.App?.plcEditor;
      if (!sim || !sim.isRunning) return false;
      if (plcEditor && typeof plcEditor._readLivePinState === 'function') {
        return plcEditor._readLivePinState(tag, sim);
      }
      return false;
    }

    _readNumber(tag) {
      const sim = window.ArduinoSim;
      const plcEditor = window.App?.plcEditor;
      if (typeof tag === 'string' && tag.startsWith('MB:')) {
        return Number(this._modbusRegs[tag] ?? 0);
      }
      if (!sim || !sim.isRunning) return 0;
      const c = plcConst();
      if (c.INPUTS.includes(tag) || c.OUTPUTS.includes(tag) || c.MARKERS.includes(tag)) {
        return this._readBool(tag) ? 1 : 0;
      }
      if (plcEditor && typeof plcEditor._readLiveAnalogValue === 'function') {
        return plcEditor._readLiveAnalogValue(tag, sim);
      }
      return 0;
    }

    _writeBool(tag, active, forceOverride = true) {
      const sim = window.ArduinoSim;
      const plcEditor = window.App?.plcEditor;
      const c = plcConst();
      if (!sim) return;
      if (!sim._hmiOverrides) sim._hmiOverrides = {};
      if (!sim.pinStates) sim.pinStates = {};

      if (c.INPUTS.includes(tag)) {
        const pin = c.INPUT_PINS[tag];
        const isSource = plcEditor?.program?.inputMode === 'source';
        const level = active ? (isSource ? 1 : 0) : (isSource ? 0 : 1);
        if (forceOverride) sim._hmiOverrides[`pin_${pin}`] = level;
        sim.pinStates[`pin_${pin}`] = level;
        sim._emitPinChange?.(`pin_${pin}`, level);
      } else if (c.MARKERS.includes(tag)) {
        sim._plcBridge?.set?.(`_plc${tag}`, Boolean(active));
        if (plcEditor?._shadowState?.markers) {
          plcEditor._shadowState.markers[tag] = Boolean(active);
        }
      }
      plcEditor?._updateLiveMonitor?.();
    }

    _releaseBool(tag) {
      const sim = window.ArduinoSim;
      const plcEditor = window.App?.plcEditor;
      const c = plcConst();
      if (!sim) return;
      if (c.INPUTS.includes(tag)) {
        const pin = c.INPUT_PINS[tag];
        const key = `pin_${pin}`;
        if (sim._hmiOverrides) delete sim._hmiOverrides[key];
        const isSource = plcEditor?.program?.inputMode === 'source';
        const forced = plcEditor?.forcedInputs?.[tag];
        const idle = forced === 'on' ? (isSource ? 1 : 0)
          : (forced === 'off' ? (isSource ? 0 : 1) : (isSource ? 0 : 1));
        if (sim.pinStates) {
          sim.pinStates[key] = idle;
          sim._emitPinChange?.(key, idle);
        }
      } else if (c.MARKERS.includes(tag)) {
        this._writeBool(tag, false, false);
      }
      plcEditor?._updateLiveMonitor?.();
    }

    _writeNumber(tag, val) {
      const sim = window.ArduinoSim;
      const plcEditor = window.App?.plcEditor;
      const c = plcConst();
      const num = Math.round(Number(val) || 0);
      if (!sim) return;
      if (!sim._hmiOverrides) sim._hmiOverrides = {};
      if (!sim.pinStates) sim.pinStates = {};

      if (c.ANALOG_INPUTS.includes(tag)) {
        const pin = c.ANALOG_INPUT_PINS[tag];
        const clamped = Math.max(0, Math.min(1023, num));
        sim._hmiOverrides[`pin_${pin}`] = clamped;
        sim.pinStates[`pin_${pin}`] = clamped;
        sim._emitPinChange?.(`pin_${pin}`, clamped);
      } else if (c.REGISTERS.includes(tag)) {
        sim._plcBridge?.set?.(`_plcReg${tag}`, num);
        if (plcEditor?._shadowState?.registers) {
          plcEditor._shadowState.registers[tag] = num;
        }
      }
      plcEditor?._updateLiveMonitor?.();
    }

    _releaseAnalogOverride(tag) {
      const sim = window.ArduinoSim;
      const c = plcConst();
      if (sim?._hmiOverrides && c.ANALOG_INPUTS.includes(tag)) {
        delete sim._hmiOverrides[`pin_${c.ANALOG_INPUT_PINS[tag]}`];
        this.renderLive();
      }
    }

    _formatValue(w, rawVal) {
      const scale = w.scale !== undefined ? Number(w.scale) : 1;
      const offset = w.offset !== undefined ? Number(w.offset) : 0;
      const scaled = (Number(rawVal) || 0) * scale + offset;
      const dec = w.decimals !== undefined ? Number(w.decimals) : 0;
      return Number.isFinite(scaled) ? scaled.toFixed(dec) : '0';
    }

    renderScreen() {
      if (!this.gridEl) return;
      const edit = this._isEditMode();
      const cols = this.config.cols || 12;
      const tags = window.App?.plcEditor?.program?.tags || {};

      if (this.titleEl) this.titleEl.textContent = this.config.title || 'PLC Operator HMI';
      const titleInput = document.getElementById('plc-hmi-screen-title');
      if (titleInput && titleInput.value !== (this.config.title || '')) {
        titleInput.value = this.config.title || '';
      }
      const colsSel = document.getElementById('plc-hmi-screen-cols');
      if (colsSel) colsSel.value = String(cols);

      this.pane.querySelectorAll('[data-hmi-mode]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.hmiMode === (edit ? 'edit' : 'run'));
      });
      if (this.editbarEl) this.editbarEl.hidden = !edit;
      this.gridEl.classList.toggle('is-editing', edit);
      this.gridEl.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;

      const widgets = this.config.widgets || [];
      if (widgets.length === 0) {
        this.gridEl.innerHTML = `<div class="plc-hmi-empty">${edit
          ? 'Use the <strong>Add</strong> palette above or choose a <strong>Preset</strong> to build your operator HMI.'
          : 'No HMI widgets yet — switch to <strong>Edit</strong> mode to design your screen.'}</div>`;
      } else {
        this.gridEl.innerHTML = widgets.map(w => this._renderWidgetCard(w, edit, tags)).join('');
      }
      this._renderInspector();
    }

    _renderWidgetCard(w, edit, tags) {
      const selected = edit && this.selectedId === w.id;
      const accent = w.color || '#2ecc71';
      const tagBadge = w.tag ? `<span class="plc-hmi-tag">${esc(formatTag(w.tag, tags))}</span>` : '';
      const editControls = edit
        ? `<div class="plc-hmi-edit-controls">
            <button type="button" class="plc-hmi-mini-del" data-hmi-action="delete-widget" data-widget-id="${esc(w.id)}" title="Delete widget">×</button>
           </div>
           <div class="plc-hmi-resize" title="Drag to resize">◢</div>`
        : '';

      let bodyHtml = '';
      if (w.type === 'label') {
        bodyHtml = `<div class="plc-hmi-label-text" style="text-align:${esc(w.align || 'left')};color:${esc(accent)}">${esc(w.label || 'SECTION')}</div>`;
      } else if (w.type === 'button') {
        const modeLabel = (w.mode || 'momentary').toUpperCase();
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <button type="button" class="plc-hmi-pushbtn" data-hmi-btn="${esc(w.id)}" style="--hmi-accent:${esc(accent)}" ${edit ? 'disabled' : ''}>
            <span class="plc-hmi-btn-state" data-hmi-text="${esc(w.id)}">${esc(w.offText || w.label || modeLabel)}</span>
            <small>${modeLabel}</small>
          </button>`;
      } else if (w.type === 'switch') {
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <button type="button" class="plc-hmi-switch" data-hmi-switch="${esc(w.id)}" style="--hmi-accent:${esc(accent)}" ${edit ? 'disabled' : ''}>
            <span class="plc-hmi-switch-track"><span class="plc-hmi-switch-thumb"></span></span>
            <span class="plc-hmi-switch-state" data-hmi-text="${esc(w.id)}">${esc(w.offText || 'OFF')}</span>
          </button>`;
      } else if (w.type === 'lamp') {
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <div class="plc-hmi-lamp-wrap" style="--hmi-accent:${esc(accent)}">
            <span class="plc-hmi-lamp-bulb" data-hmi-lamp="${esc(w.id)}"></span>
            <span class="plc-hmi-lamp-text" data-hmi-text="${esc(w.id)}">${esc(w.offText || 'OFF')}</span>
          </div>`;
      } else if (w.type === 'numeric') {
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <div class="plc-hmi-num-readout" style="--hmi-accent:${esc(accent)}">
            <span class="plc-hmi-num-val" data-hmi-val="${esc(w.id)}">0</span>
            ${w.unit ? `<span class="plc-hmi-unit">${esc(w.unit)}</span>` : ''}
          </div>`;
      } else if (w.type === 'bar') {
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <div class="plc-hmi-bar-wrap" style="--hmi-accent:${esc(accent)}">
            <div class="plc-hmi-bar-track"><div class="plc-hmi-bar-fill" data-hmi-bar="${esc(w.id)}" style="width:0%"></div></div>
            <div class="plc-hmi-bar-meta"><span data-hmi-val="${esc(w.id)}">0</span><span>${esc(w.unit || '')}</span></div>
          </div>`;
      } else if (w.type === 'gauge') {
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <div class="plc-hmi-gauge-wrap" style="--hmi-accent:${esc(accent)}">
            <svg viewBox="0 0 120 74" class="plc-hmi-gauge-svg" aria-hidden="true">
              <path d="M 14 62 A 46 46 0 0 1 106 62" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="10" stroke-linecap="round"/>
              <path d="M 14 62 A 46 46 0 0 1 106 62" fill="none" stroke="var(--hmi-accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="144.5" stroke-dashoffset="144.5" data-hmi-arc="${esc(w.id)}"/>
            </svg>
            <div class="plc-hmi-gauge-readout">
              <strong data-hmi-val="${esc(w.id)}">0</strong>
              <span>${esc(w.unit || '')}</span>
            </div>
          </div>`;
      } else if (w.type === 'tank') {
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <div class="plc-hmi-tank-wrap" style="--hmi-accent:${esc(accent)}">
            <div class="plc-hmi-tank-vessel">
              <div class="plc-hmi-tank-fill" data-hmi-tank="${esc(w.id)}" style="height:0%"></div>
              <div class="plc-hmi-tank-pct" data-hmi-pct="${esc(w.id)}">0%</div>
            </div>
            <div class="plc-hmi-tank-meta">
              <strong data-hmi-val="${esc(w.id)}">0</strong>
              <span>${esc(w.unit || '')}</span>
            </div>
          </div>`;
      } else if (w.type === 'slider') {
        const min = Number(w.min ?? 0);
        const max = Number(w.max ?? 1023);
        const step = Number(w.step ?? 1);
        const isAi = typeof w.tag === 'string' && w.tag.startsWith('AI');
        const relBtn = isAi && !edit
          ? `<button type="button" class="plc-hmi-rel-btn" data-hmi-action="release-override" data-widget-id="${esc(w.id)}" title="Release HMI override back to circuit">↺</button>`
          : '';
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <div class="plc-hmi-slider-wrap" style="--hmi-accent:${esc(accent)}">
            <input type="range" min="${min}" max="${max}" step="${step}" value="${min}" data-hmi-slider="${esc(w.id)}" ${edit ? 'disabled' : ''}>
            <div class="plc-hmi-slider-foot">
              <span data-hmi-slider-val="${esc(w.id)}">${min}${w.unit ? ' ' + esc(w.unit) : ''}</span>
              ${relBtn}
            </div>
          </div>`;
      } else if (w.type === 'alarm') {
        bodyHtml = `
          <div class="plc-hmi-head"><span>${esc(w.label)}</span>${tagBadge}</div>
          <div class="plc-hmi-alarm-box" data-hmi-alarm="${esc(w.id)}">
            <span class="plc-hmi-alarm-msg" data-hmi-text="${esc(w.id)}">NORMAL</span>
            <button type="button" class="plc-hmi-ack-btn" data-hmi-action="ack-alarm" data-widget-id="${esc(w.id)}" ${edit ? 'disabled' : ''}>ACK</button>
          </div>`;
      }

      return `<div class="plc-hmi-widget plc-hmi-type-${esc(w.type)}${selected ? ' is-selected' : ''}" data-widget-id="${esc(w.id)}" style="grid-column:${w.col} / span ${w.w};grid-row:${w.row} / span ${w.h};">
        ${editControls}
        ${bodyHtml}
      </div>`;
    }

    _renderInspector() {
      if (!this.inspectorEl) return;
      const edit = this._isEditMode();
      const w = this._getSelectedWidget();
      this.inspectorEl.hidden = !edit || !w;
      if (!edit || !w) return;

      const tags = window.App?.plcEditor?.program?.tags || {};
      const colorOpts = COLORS.map(c =>
        `<option value="${c.value}"${(w.color || '#2ecc71').toLowerCase() === c.value ? ' selected' : ''}>${c.name}</option>`
      ).join('');
      const hasNumericRange = ['numeric', 'bar', 'gauge', 'slider', 'tank'].includes(w.type);
      const isMb = typeof w.tag === 'string' && w.tag.startsWith('MB:');

      this.inspectorEl.innerHTML = `
        <div class="plc-hmi-insp-head">
          <strong>Widget Properties</strong>
          <span class="plc-hmi-insp-type">${esc(w.type.toUpperCase())}</span>
        </div>
        <div class="plc-hmi-insp-body">
          <label>Label<input type="text" maxlength="40" value="${esc(w.label)}" data-hmi-prop="label"></label>
          ${w.type !== 'label' ? `<label>PLC Tag<select data-hmi-prop="tag">${buildTagOptionsHtml(w.tag, tags, w.type)}</select></label>` : ''}
          ${isMb ? `<label>Modbus Addr (MB:id:reg)<input type="text" value="${esc(w.tag)}" data-hmi-prop="modbusCustom" placeholder="MB:1:0"></label>` : ''}
          <label>Accent Color<select data-hmi-prop="color">${colorOpts}</select></label>
          ${w.type === 'button' ? `
            <label>Button Mode
              <select data-hmi-prop="mode">
                <option value="momentary"${w.mode === 'momentary' ? ' selected' : ''}>Momentary (Hold)</option>
                <option value="toggle"${w.mode === 'toggle' ? ' selected' : ''}>Toggle (Latch)</option>
                <option value="set"${w.mode === 'set' ? ' selected' : ''}>Set ON</option>
                <option value="reset"${w.mode === 'reset' ? ' selected' : ''}>Reset OFF</option>
              </select>
            </label>
          ` : ''}
          ${(w.type === 'button' || w.type === 'switch' || w.type === 'lamp') ? `
            <div class="plc-hmi-insp-row">
              <label>ON Text<input type="text" maxlength="16" value="${esc(w.onText || '')}" data-hmi-prop="onText" placeholder="ON"></label>
              <label>OFF Text<input type="text" maxlength="16" value="${esc(w.offText || '')}" data-hmi-prop="offText" placeholder="OFF"></label>
            </div>
          ` : ''}
          ${(w.type === 'switch' || w.type === 'lamp') ? `
            <label class="plc-hmi-insp-cb"><input type="checkbox" ${w.invert ? 'checked' : ''} data-hmi-prop="invert"> Invert polarity</label>
          ` : ''}
          ${hasNumericRange ? `
            <div class="plc-hmi-insp-row">
              <label>Min<input type="number" value="${w.min ?? 0}" data-hmi-prop="min"></label>
              <label>Max<input type="number" value="${w.max ?? 1023}" data-hmi-prop="max"></label>
            </div>
            <label>Unit<input type="text" maxlength="12" value="${esc(w.unit || '')}" data-hmi-prop="unit" placeholder="%, °C, RPM"></label>
          ` : ''}
          ${w.type === 'slider' ? `
            <label>Step<input type="number" min="1" value="${w.step ?? 1}" data-hmi-prop="step"></label>
          ` : ''}
          ${['numeric', 'gauge', 'bar', 'tank'].includes(w.type) ? `
            <div class="plc-hmi-insp-row">
              <label>Scale<input type="number" step="any" value="${w.scale ?? 1}" data-hmi-prop="scale"></label>
              <label>Offset<input type="number" step="any" value="${w.offset ?? 0}" data-hmi-prop="offset"></label>
            </div>
            <div class="plc-hmi-insp-row">
              <label>Warn Hi<input type="number" step="any" value="${w.warnHigh ?? ''}" data-hmi-prop="warnHigh" placeholder="—"></label>
              <label>Crit Hi<input type="number" step="any" value="${w.critHigh ?? ''}" data-hmi-prop="critHigh" placeholder="—"></label>
            </div>
          ` : ''}
          ${w.type === 'alarm' ? `
            <div class="plc-hmi-insp-row">
              <label>Op
                <select data-hmi-prop="alarmOp">
                  ${['==', '!=', '>', '>=', '<', '<='].map(op => `<option value="${op}"${w.alarmOp === op ? ' selected' : ''}>${op}</option>`).join('')}
                </select>
              </label>
              <label>Threshold<input type="number" step="any" value="${w.alarmVal ?? 1}" data-hmi-prop="alarmVal"></label>
            </div>
            <label>Message<input type="text" maxlength="80" value="${esc(w.message || '')}" data-hmi-prop="message"></label>
          ` : ''}
          ${w.type === 'label' ? `
            <label>Align
              <select data-hmi-prop="align">
                <option value="left"${w.align === 'left' ? ' selected' : ''}>Left</option>
                <option value="center"${w.align === 'center' ? ' selected' : ''}>Center</option>
                <option value="right"${w.align === 'right' ? ' selected' : ''}>Right</option>
              </select>
            </label>
          ` : ''}
          <div class="plc-hmi-insp-row">
            <label>Col<input type="number" min="1" max="${this.config.cols || 12}" value="${w.col}" data-hmi-prop="col"></label>
            <label>Row<input type="number" min="1" max="40" value="${w.row}" data-hmi-prop="row"></label>
            <label>W<input type="number" min="1" max="${this.config.cols || 12}" value="${w.w}" data-hmi-prop="w"></label>
            <label>H<input type="number" min="1" max="8" value="${w.h}" data-hmi-prop="h"></label>
          </div>
          <div class="plc-hmi-insp-actions">
            <button type="button" class="plc-hmi-btn" data-hmi-action="duplicate-widget" data-widget-id="${esc(w.id)}">Duplicate</button>
            <button type="button" class="plc-hmi-btn is-danger" data-hmi-action="delete-widget" data-widget-id="${esc(w.id)}">Delete</button>
          </div>
        </div>
      `;
    }

    renderLive() {
      if (!this.gridEl) return;
      const sim = window.ArduinoSim;
      const running = !!sim?.isRunning;
      const edit = this._isEditMode();

      if (this.dotEl) this.dotEl.classList.toggle('is-running', running);
      if (this.scanEl) {
        this.scanEl.textContent = running
          ? `RUN · Scan #${sim._loopCount || 0} · ${(Number(sim.simTime || 0) / 1000).toFixed(1)}s`
          : 'STOPPED';
      }

      for (const w of this.config.widgets || []) {
        const card = this.gridEl.querySelector(`.plc-hmi-widget[data-widget-id="${w.id}"]`);
        if (!card) continue;

        if (w.type === 'button' || w.type === 'switch' || w.type === 'lamp') {
          let on = running && this._readBool(w.tag);
          if (w.invert) on = !on;
          card.classList.toggle('is-active', on);
          const textEl = card.querySelector(`[data-hmi-text="${w.id}"]`);
          if (textEl) {
            textEl.textContent = on ? (w.onText || (w.type === 'button' ? 'ACTIVE' : 'ON')) : (w.offText || (w.type === 'button' ? (w.label || 'OFF') : 'OFF'));
          }
          continue;
        }

        if (w.type === 'numeric' || w.type === 'bar' || w.type === 'gauge' || w.type === 'tank') {
          const raw = this._readNumber(w.tag);
          const min = Number(w.min ?? 0);
          const max = Number(w.max ?? 100);
          const pct = Math.max(0, Math.min(1, max === min ? 0 : (raw - min) / (max - min)));
          const formatted = this._formatValue(w, raw);
          const scaledNum = Number(formatted);
          const isCrit = w.critHigh !== null && w.critHigh !== undefined && scaledNum >= w.critHigh;
          const isWarn = !isCrit && w.warnHigh !== null && w.warnHigh !== undefined && scaledNum >= w.warnHigh;
          card.classList.toggle('is-crit', isCrit);
          card.classList.toggle('is-warn', isWarn);

          const valEl = card.querySelector(`[data-hmi-val="${w.id}"]`);
          if (valEl) valEl.textContent = formatted;

          if (w.type === 'bar') {
            const fill = card.querySelector(`[data-hmi-bar="${w.id}"]`);
            if (fill) fill.style.width = `${Math.round(pct * 100)}%`;
          } else if (w.type === 'gauge') {
            const arc = card.querySelector(`[data-hmi-arc="${w.id}"]`);
            if (arc) arc.setAttribute('stroke-dashoffset', (144.5 * (1 - pct)).toFixed(1));
          } else if (w.type === 'tank') {
            const fill = card.querySelector(`[data-hmi-tank="${w.id}"]`);
            const pctEl = card.querySelector(`[data-hmi-pct="${w.id}"]`);
            const pInt = Math.round(pct * 100);
            if (fill) fill.style.height = `${pInt}%`;
            if (pctEl) pctEl.textContent = `${pInt}%`;
          }
          continue;
        }

        if (w.type === 'slider') {
          const slider = card.querySelector(`[data-hmi-slider="${w.id}"]`);
          const valEl = card.querySelector(`[data-hmi-slider-val="${w.id}"]`);
          const relBtn = card.querySelector('[data-hmi-action="release-override"]');
          const c = plcConst();
          const isOverridden = c.ANALOG_INPUTS.includes(w.tag) &&
            sim?._hmiOverrides?.[`pin_${c.ANALOG_INPUT_PINS[w.tag]}`] !== undefined;
          if (relBtn) relBtn.classList.toggle('is-overridden', Boolean(isOverridden));
          if (!edit && this._activeSliderId !== w.id && slider) {
            const live = this._readNumber(w.tag);
            slider.value = String(live);
            if (valEl) valEl.textContent = `${live}${w.unit ? ' ' + w.unit : ''}`;
          }
          continue;
        }

        if (w.type === 'alarm') {
          const val = this._readNumber(w.tag);
          const thr = Number(w.alarmVal ?? 1);
          const op = w.alarmOp || '>=';
          let tripped = false;
          if (running) {
            if (op === '==') tripped = val === thr;
            else if (op === '!=') tripped = val !== thr;
            else if (op === '>') tripped = val > thr;
            else if (op === '>=') tripped = val >= thr;
            else if (op === '<') tripped = val < thr;
            else if (op === '<=') tripped = val <= thr;
          }
          if (!tripped) this.acknowledgedAlarms.delete(w.id);
          const acked = tripped && this.acknowledgedAlarms.has(w.id);
          card.classList.toggle('is-alarm', tripped && !acked);
          card.classList.toggle('is-acked', acked);
          const msgEl = card.querySelector(`[data-hmi-text="${w.id}"]`);
          if (msgEl) {
            msgEl.textContent = tripped ? (w.message || `${w.label || 'ALARM'} ACTIVE`) : 'NORMAL';
          }
        }
      }
    }
  }

  global.PLCHmi = new PLCHmiManager();
  global.PLCHmiManager = PLCHmiManager;
})(window);
