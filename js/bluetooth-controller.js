/**
 * js/bluetooth-controller.js — Virtual Smartphone Bluetooth Controller
 *
 * Simulates a mobile smartphone interface running a Bluetooth Terminal / Controller app.
 * Supports multiple concurrent phone windows on the same canvas (one per HC-05 module).
 * Provides real-time bidirectional UART communication with the HC-05 Bluetooth module:
 * - Wireless pairing & connection state (toggles HC-05 on-board LED and STATE pin)
 * - Quick action buttons: "LED ON" ('1'), "LED OFF" ('0'), and "Toggle"
 * - Serial Terminal: Type custom commands, send with configurable line endings, and view responses
 * - Draggable floating phone chassis with minimizable widget pill and z-index focus stacking
 */

'use strict';

(function () {
  let _topZIndex = 1055;

  class BluetoothPhoneController {
    constructor(opts = {}) {
      const registry = BluetoothPhoneController._instances;
      const isPrimary = opts.isPrimary !== undefined ? Boolean(opts.isPrimary) : registry.length === 0;
      this.isPrimary = isPrimary;
      this.slotIndex = opts.slotIndex !== undefined ? opts.slotIndex : registry.length;

      this.targetInst = null;
      this.connected = false;
      this.ledState = false;
      this.onPayload = '1';
      this.offPayload = '0';
      this.activeTab = 'buttons'; // 'buttons' | 'terminal' | 'info'
      this.isOpen = false;
      this.isMinimized = false;
      this.history = [];
      this.autoScroll = true;

      this.wrapperEl = null;
      this.pillEl = null;
      this.logContainerEl = null;
      this.inputEl = null;

      registry.push(this);
      if (isPrimary) BluetoothPhoneController._primary = this;

      if (typeof document !== 'undefined') {
        this._initDOM();
        this._bindEvents();
        this._startClock();
      }
    }

    _bid(name) {
      return this.isPrimary ? `id="${name}" data-bid="${name}"` : `data-bid="${name}"`;
    }

    _q(name) {
      return (this.wrapperEl && typeof this.wrapperEl.querySelector === 'function'
        ? (this.wrapperEl.querySelector(`[data-bid="${name}"]`) || this.wrapperEl.querySelector(`#${name}`)) : null)
        || (this.pillEl && typeof this.pillEl.querySelector === 'function'
          ? (this.pillEl.querySelector(`[data-bid="${name}"]`) || this.pillEl.querySelector(`#${name}`)) : null)
        || (this.isPrimary && typeof document !== 'undefined' && typeof document.getElementById === 'function'
          ? document.getElementById(name) : null);
    }

    _initDOM() {
      const wrapId = this.isPrimary ? 'bt-phone-wrapper' : `bt-phone-wrapper-${this.slotIndex}`;
      const pillId = this.isPrimary ? 'bt-phone-pill' : `bt-phone-pill-${this.slotIndex}`;

      if (typeof document.getElementById === 'function' && document.getElementById(wrapId)) {
        this.wrapperEl = document.getElementById(wrapId);
        this.pillEl = document.getElementById(pillId);
        return;
      }

      // 1. Minimized floating pill
      const pill = document.createElement('div');
      pill.id = pillId;
      pill.className = 'bt-phone-pill hidden';
      pill.innerHTML = `
        <span>📱</span>
        <span ${this._bid('bt-pill-status')}>HC-05 · Disconnected</span>
      `;
      document.body.appendChild(pill);
      this.pillEl = pill;

      // 2. Main phone chassis
      const phone = document.createElement('div');
      phone.id = wrapId;
      phone.className = 'bt-phone-wrapper hidden';
      phone.setAttribute('role', 'dialog');
      phone.setAttribute('aria-label', 'Virtual Smartphone Bluetooth Controller');

      phone.innerHTML = `
        <!-- Top Bezel & Speaker -->
        <div class="bt-phone-notch-bar" ${this._bid('bt-phone-drag-handle')}>
          <div class="bt-phone-camera"></div>
          <div class="bt-phone-speaker"></div>
        </div>

        <!-- Phone Status Bar -->
        <div class="bt-phone-status-bar">
          <span ${this._bid('bt-phone-clock')}>12:00</span>
          <div class="bt-phone-status-icons">
            <span class="bt-phone-bt-icon" ${this._bid('bt-phone-bt-icon')} title="Bluetooth Status">ᚼ</span>
            <span style="font-size:10px;">📶</span>
            <span style="font-size:10px;">🔋 98%</span>
          </div>
        </div>

        <!-- App Header Bar -->
        <div class="bt-phone-app-header">
          <div class="bt-phone-app-title">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M7 7l10 10-5 5V2l5 5L7 17"></path>
            </svg>
            <span>ArduSim BT Remote</span>
          </div>
          <div class="bt-phone-actions">
            <button class="bt-phone-icon-btn" ${this._bid('bt-btn-minimize')} title="Minimize phone (—)">—</button>
            <button class="bt-phone-icon-btn" ${this._bid('bt-btn-close')} title="Close phone (✕)">✕</button>
          </div>
        </div>

        <!-- Device Connection Strip -->
        <div class="bt-phone-device-strip">
          <div class="bt-phone-device-info">
            <span class="bt-phone-device-name" ${this._bid('bt-device-name')}>HC-05 Wireless</span>
            <span class="bt-phone-device-status">
              <span class="bt-phone-status-dot" ${this._bid('bt-status-dot')}></span>
              <span ${this._bid('bt-status-text')} style="color:#94a3b8;">Disconnected</span>
            </span>
          </div>
          <button class="bt-phone-connect-btn" ${this._bid('bt-btn-connect')}>Connect</button>
        </div>

        <!-- App Navigation Tabs -->
        <div class="bt-phone-tabs">
          <button class="bt-phone-tab-btn active" data-tab="buttons" ${this._bid('bt-tab-buttons')}>
            <span>🎮</span> Buttons
          </button>
          <button class="bt-phone-tab-btn" data-tab="terminal" ${this._bid('bt-tab-terminal')}>
            <span>💬</span> Terminal
          </button>
          <button class="bt-phone-tab-btn" data-tab="info" ${this._bid('bt-tab-info')}>
            <span>ℹ️</span> Guide
          </button>
        </div>

        <!-- App Body Views -->
        <div class="bt-phone-screen-body">
          <!-- 1. CONTROLLER TAB -->
          <div class="bt-pane" ${this._bid('bt-pane-buttons')} data-pane="buttons">
            <!-- Visual LED Readout -->
            <div class="bt-led-indicator-card">
              <div class="bt-led-label-wrap">
                <span class="bt-led-label-title">Hardware Feedback</span>
                <span class="bt-led-state-text" ${this._bid('bt-led-state-text')}>LED is OFF</span>
              </div>
              <div class="bt-virtual-bulb" ${this._bid('bt-virtual-bulb')} title="Pin 13 LED State"></div>
            </div>

            <!-- Payload Configuration Header -->
            <div class="bt-cfg-header">
              <span class="bt-section-label">Action Buttons</span>
              <button type="button" class="bt-btn-cfg-toggle" ${this._bid('bt-btn-cfg-toggle')} title="Customize button payload (e.g. 1/0, H/L, ON/OFF)">
                <span>⚙️ Customize Payloads</span>
              </button>
            </div>

            <!-- Expandable Payload Config Drawer -->
            <div class="bt-config-panel hidden" ${this._bid('bt-config-panel')}>
              <div class="bt-config-row">
                <label>ON Payload:</label>
                <input type="text" class="bt-config-input" ${this._bid('bt-cfg-on-val')} value="1" maxlength="32" placeholder="e.g. 1, H, ON">
              </div>
              <div class="bt-config-row">
                <label>OFF Payload:</label>
                <input type="text" class="bt-config-input" ${this._bid('bt-cfg-off-val')} value="0" maxlength="32" placeholder="e.g. 0, L, OFF">
              </div>
              <div class="bt-config-presets">
                <span style="font-size:9px;color:#94a3b8;margin-right:2px;">Presets:</span>
                <button type="button" class="bt-preset-pill" data-on="1" data-off="0">1 / 0</button>
                <button type="button" class="bt-preset-pill" data-on="H" data-off="L">H / L</button>
                <button type="button" class="bt-preset-pill" data-on="ON" data-off="OFF">ON / OFF</button>
                <button type="button" class="bt-preset-pill" data-on="A" data-off="a">A / a</button>
              </div>
            </div>

            <!-- Big Primary Action Buttons -->
            <div class="bt-big-buttons-grid">
              <button class="bt-btn-action bt-btn-on" ${this._bid('bt-btn-led-on')} title="Transmit character '1' via Bluetooth">
                <span style="font-size:22px;">💡</span>
                <span>LED ON</span>
                <span class="bt-btn-sub">SEND '1'</span>
              </button>

              <button class="bt-btn-action bt-btn-off" ${this._bid('bt-btn-led-off')} title="Transmit character '0' via Bluetooth">
                <span style="font-size:22px;">🌑</span>
                <span>LED OFF</span>
                <span class="bt-btn-sub">SEND '0'</span>
              </button>

              <button class="bt-btn-toggle" ${this._bid('bt-btn-led-toggle')} title="Toggle current LED state">
                <span>🔄 Toggle LED State</span>
              </button>
            </div>

            <!-- Macro keypad buttons -->
            <div class="bt-macros-section">
              <span class="bt-section-label">Quick Commands</span>
              <div class="bt-macros-grid">
                <button class="bt-macro-btn" data-send="1">1 (ON)</button>
                <button class="bt-macro-btn" data-send="0">0 (OFF)</button>
                <button class="bt-macro-btn" data-send="+">+</button>
                <button class="bt-macro-btn" data-send="-">-</button>
                <button class="bt-macro-btn" data-send="F">▲ Fwd</button>
                <button class="bt-macro-btn" data-send="B">▼ Rev</button>
                <button class="bt-macro-btn" data-send="L">◀ Left</button>
                <button class="bt-macro-btn" data-send="R">▶ Right</button>
              </div>
            </div>
          </div>

          <!-- 2. SERIAL TERMINAL TAB -->
          <div class="bt-pane hidden" ${this._bid('bt-pane-terminal')} data-pane="terminal">
            <div class="bt-terminal-wrapper">
              <div class="bt-terminal-logs" ${this._bid('bt-terminal-logs')}>
                <div class="bt-log-row sys">
                  <span class="bt-badge bt-badge-sys">SYS</span>
                  <span class="bt-log-msg">HC-05 Bluetooth Terminal Ready. Pair & send data below.</span>
                </div>
              </div>

              <div class="bt-terminal-controls">
                <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
                  <input type="checkbox" ${this._bid('bt-chk-autoscroll')} checked> Auto-scroll
                </label>
                <div style="display:flex;align-items:center;gap:6px;">
                  <select ${this._bid('bt-sel-eol')} style="background:#1e293b;border:1px solid #334155;color:#cbd5e1;font-size:10px;border-radius:4px;padding:1px 4px;">
                    <option value="" selected>No Line Ending</option>
                    <option value="\n">Newline (\n)</option>
                    <option value="\r\n">Both (\r\n)</option>
                  </select>
                  <button ${this._bid('bt-btn-clear-log')} style="background:transparent;border:none;color:#94a3b8;cursor:pointer;font-size:10px;">Clear</button>
                </div>
              </div>

              <div class="bt-terminal-input-bar">
                <input type="text" class="bt-terminal-input" ${this._bid('bt-terminal-input')} placeholder="Type command..." autocomplete="off">
                <button class="bt-terminal-send-btn" ${this._bid('bt-btn-send')}>Send</button>
              </div>
            </div>
          </div>

          <!-- 3. INFO / GUIDE TAB -->
          <div class="bt-pane hidden" ${this._bid('bt-pane-info')} data-pane="info">
            <div class="bt-info-card">
              <h4>📶 HC-05 Bluetooth Module</h4>
              <p>The HC-05 is a Bluetooth Serial Port Profile (SPP) transceiver. It bridges wireless commands from your phone into UART Serial for Arduino.</p>

              <table class="bt-info-table">
                <tr><td><b>Baud Rate:</b></td><td><code>115,200 baud</code> (or 9600 for AT)</td></tr>
                <tr><td><b>TXD Pin:</b></td><td>Connects to Arduino RX (D0 or SoftSerial)</td></tr>
                <tr><td><b>RXD Pin:</b></td><td>Connects to Arduino TX (D1 or SoftSerial)</td></tr>
                <tr><td><b>STATE Pin:</b></td><td>Outputs HIGH (5V) when paired</td></tr>
              </table>
            </div>

            <div class="bt-info-card">
              <h4>💡 How To Use</h4>
              <p>1. Start the simulation by clicking <b>Run</b>.</p>
              <p>2. Tap <b>Connect</b> above — notice the HC-05 on-board LED changes to solid blue.</p>
              <p>3. Tap <b>LED ON</b> or <b>LED OFF</b> — watch the Arduino LED toggle instantly!</p>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(phone);
      this.wrapperEl = phone;
      this.logContainerEl = this._q('bt-terminal-logs');
      this.inputEl = this._q('bt-terminal-input');

      this._makeDraggable(this._q('bt-phone-drag-handle'), phone);
    }

    _bindEvents() {
      if (!this.wrapperEl || typeof this.wrapperEl.querySelectorAll !== 'function') return;

      this.wrapperEl.addEventListener('pointerdown', () => this._bringToFront());

      // Close / Minimize
      this._q('bt-btn-close')?.addEventListener('click', () => this.close());
      this._q('bt-btn-minimize')?.addEventListener('click', () => this.minimize());
      this.pillEl?.addEventListener('click', () => this.restore());

      // Connect Button
      this._q('bt-btn-connect')?.addEventListener('click', () => this.toggleConnect());

      // Tab Buttons
      const tabBtns = this.wrapperEl.querySelectorAll('.bt-phone-tab-btn');
      tabBtns.forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const tab = e.currentTarget.getAttribute('data-tab');
          this.switchTab(tab);
        });
      });

      // Payload Configuration Drawer Toggle
      const cfgToggle = this._q('bt-btn-cfg-toggle');
      const cfgPanel = this._q('bt-config-panel');
      cfgToggle?.addEventListener('click', () => {
        cfgPanel?.classList.toggle('hidden');
      });

      // Payload Configuration Inputs
      const cfgOnInput = this._q('bt-cfg-on-val');
      const cfgOffInput = this._q('bt-cfg-off-val');
      cfgOnInput?.addEventListener('input', (e) => {
        this.setPayloads(e.target.value, this.offPayload);
      });
      cfgOffInput?.addEventListener('input', (e) => {
        this.setPayloads(this.onPayload, e.target.value);
      });

      // Payload Preset Pills
      this.wrapperEl.querySelectorAll('.bt-preset-pill').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const onVal = e.currentTarget.getAttribute('data-on') || '1';
          const offVal = e.currentTarget.getAttribute('data-off') || '0';
          this.setPayloads(onVal, offVal);
        });
      });

      // Quick LED Action Buttons
      this._q('bt-btn-led-on')?.addEventListener('click', () => this.sendData(this.onPayload));
      this._q('bt-btn-led-off')?.addEventListener('click', () => this.sendData(this.offPayload));
      this._q('bt-btn-led-toggle')?.addEventListener('click', () => {
        const next = this.ledState ? this.offPayload : this.onPayload;
        this.sendData(next);
      });

      // Macro buttons
      this.wrapperEl.querySelectorAll('.bt-macro-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const val = e.currentTarget.getAttribute('data-send');
          if (val) this.sendData(val);
        });
      });

      // Terminal Send
      const sendInput = () => {
        if (!this.inputEl) return;
        const text = this.inputEl.value;
        if (!text) return;
        const eolVal = this._q('bt-sel-eol')?.value || '';
        this.sendData(text, eolVal);
        this.inputEl.value = '';
      };

      this._q('bt-btn-send')?.addEventListener('click', sendInput);
      this.inputEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') sendInput();
      });

      // Terminal Clear
      this._q('bt-btn-clear-log')?.addEventListener('click', () => {
        if (this.logContainerEl) {
          this.logContainerEl.innerHTML = '';
          this._appendLog('sys', 'Log cleared.');
        }
      });

      // Auto-scroll toggle
      const autoScrollChk = this._q('bt-chk-autoscroll');
      autoScrollChk?.addEventListener('change', (e) => {
        this.autoScroll = !!e.target.checked;
      });
    }

    _startClock() {
      const update = () => {
        const clockEl = this._q('bt-phone-clock');
        if (clockEl) {
          const now = new Date();
          const hrs = String(now.getHours()).padStart(2, '0');
          const mins = String(now.getMinutes()).padStart(2, '0');
          clockEl.textContent = `${hrs}:${mins}`;
        }
      };
      update();
      if (typeof setInterval === 'function') {
        const t = setInterval(update, 10000);
        if (t && typeof t.unref === 'function') t.unref();
      }
    }

    _makeDraggable(handle, el) {
      if (!handle || !el) return;
      let startX = 0, startY = 0, initialLeft = 0, initialTop = 0;
      let isDragging = false;

      const onPointerDown = (e) => {
        if (e.target.closest && e.target.closest('button')) return;
        this._bringToFront();
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        const rect = el.getBoundingClientRect();
        initialLeft = rect.left;
        initialTop = rect.top;

        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.left = `${initialLeft}px`;
        el.style.top = `${initialTop}px`;

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        e.preventDefault();
      };

      const onPointerMove = (e) => {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        let newX = initialLeft + dx;
        let newY = initialTop + dy;

        const maxW = window.innerWidth - (el.offsetWidth || 320) - 10;
        const maxH = window.innerHeight - (el.offsetHeight || 560) - 10;
        newX = Math.max(10, Math.min(maxW, newX));
        newY = Math.max(10, Math.min(maxH, newY));

        el.style.left = `${newX}px`;
        el.style.top = `${newY}px`;
      };

      const onPointerUp = () => {
        isDragging = false;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      handle.addEventListener('pointerdown', onPointerDown);
    }

    _bringToFront() {
      _topZIndex += 1;
      if (this.wrapperEl?.style) this.wrapperEl.style.zIndex = String(_topZIndex);
    }

    _applyDefaultSlotPosition() {
      if (!this.wrapperEl?.style) return;
      if (!this.wrapperEl.style.left) {
        const activeOpen = BluetoothPhoneController._instances.filter((c) => c !== this && c.isOpen);
        const slot = this.isPrimary ? 0 : Math.max(1, activeOpen.length);
        const rightOffset = 28 + slot * 336;
        const vw = typeof window !== 'undefined' ? (window.innerWidth || 1280) : 1280;
        if (rightOffset + 320 > vw - 20) {
          this.wrapperEl.style.right = `${28 + (slot % 2) * 44}px`;
          this.wrapperEl.style.bottom = `${40 + slot * 24}px`;
        } else {
          this.wrapperEl.style.right = `${rightOffset}px`;
          this.wrapperEl.style.bottom = '40px';
        }
      }
    }

    _positionMinimizedPills() {
      const minList = BluetoothPhoneController._instances.filter((c) => c.isMinimized && c.pillEl);
      minList.forEach((ctrl, idx) => {
        ctrl.pillEl.style.right = `${24 + idx * 215}px`;
        ctrl.pillEl.style.bottom = '68px';
      });
    }

    _getTargetInst() {
      if (this.targetInst) return this.targetInst;
      const comps = window.CircuitCanvas?.components || window.App?.canvas?.components || [];
      const found = comps.find((c) => c.type === 'hc05');
      if (found) {
        this.targetInst = found;
        return found;
      }
      return null;
    }

    _getTargetSim(target) {
      const inst = target || this._getTargetInst();
      if (inst && window.CircuitCanvas && typeof window.CircuitCanvas._getSimForInst === 'function') {
        const mapped = window.CircuitCanvas._getSimForInst(inst);
        if (mapped) return mapped;
      }
      return window.ArduinoSim || null;
    }

    _showSelf(inst) {
      this.targetInst = inst || this._getTargetInst();
      this.isOpen = true;
      this.isMinimized = false;

      if (this.targetInst) {
        const isConn = !!(this.targetInst.runtimeState?.connected ?? this.targetInst.props?.connected ?? false);
        this.connected = isConn;
        this.onPayload = String(this.targetInst.props?.onPayload ?? this.onPayload ?? '1');
        this.offPayload = String(this.targetInst.props?.offPayload ?? this.offPayload ?? '0');
      }

      this._applyDefaultSlotPosition();
      this._bringToFront();
      this._updateUIState();
      this._updateButtonSubLabels();
      this.pillEl?.classList.add('hidden');
      this.wrapperEl?.classList.remove('hidden');
      this._positionMinimizedPills();

      const sim = this._getTargetSim(this.targetInst);
      if ((!sim || !sim.isRunning) && window.App?.showToast) {
        window.App.showToast('Tip: Press Run to start the Arduino simulation', 'info');
      }
      return this;
    }

    open(inst) {
      const comps = window.CircuitCanvas?.components || window.App?.canvas?.components || [];
      const target = inst || this._getTargetInst();

      // 1. Focus & restore existing window bound to this HC-05 module
      if (target) {
        const existing = BluetoothPhoneController._instances.find(
          (c) => c.targetInst && (c.targetInst === target || (target.id && c.targetInst.id === target.id))
        );
        if (existing) {
          return existing._showSelf(target);
        }
      }

      // 2. Reuse current controller if unbound or closed
      if (!this.targetInst || (!this.isOpen && !this.isMinimized)) {
        return this._showSelf(target);
      }

      // 3. When both current and requested HC-05 exist on canvas, open a 2nd side-by-side phone
      const bothOnCanvas = Boolean(
        target && this.targetInst &&
        comps.some((c) => c.id === this.targetInst.id) &&
        comps.some((c) => c.id === target.id)
      );

      if (bothOnCanvas) {
        const idleCtrl = BluetoothPhoneController._instances.find(
          (c) => c !== this && !c.isOpen && !c.isMinimized
        );
        if (idleCtrl) {
          return idleCtrl._showSelf(target);
        }
        const secondary = new BluetoothPhoneController({
          isPrimary: false,
          slotIndex: BluetoothPhoneController._instances.length,
        });
        return secondary._showSelf(target);
      }

      // 4. Fallback: retarget current instance
      return this._showSelf(target);
    }

    close() {
      this.isOpen = false;
      this.isMinimized = false;
      this.wrapperEl?.classList.add('hidden');
      this.pillEl?.classList.add('hidden');
      this._positionMinimizedPills();
    }

    closeAll() {
      BluetoothPhoneController._instances.forEach((ctrl) => ctrl.close());
    }

    minimize() {
      this.isOpen = false;
      this.isMinimized = true;
      this.wrapperEl?.classList.add('hidden');
      this.pillEl?.classList.remove('hidden');
      this._updatePillText();
      this._positionMinimizedPills();
    }

    restore() {
      this._showSelf(this.targetInst);
    }

    getInstanceFor(inst) {
      if (!inst) return null;
      return BluetoothPhoneController._instances.find(
        (c) => c.targetInst && (c.targetInst === inst || (inst.id && c.targetInst.id === inst.id))
      ) || null;
    }

    getAllInstances() {
      return BluetoothPhoneController._instances.slice();
    }

    switchTab(tabName) {
      this.activeTab = tabName;
      if (!this.wrapperEl || typeof this.wrapperEl.querySelectorAll !== 'function') return;

      this.wrapperEl.querySelectorAll('.bt-phone-tab-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
      });

      this.wrapperEl.querySelectorAll('.bt-pane').forEach((pane) => {
        const isMatch = pane.id === `bt-pane-${tabName}` || pane.getAttribute('data-pane') === tabName;
        pane.classList.toggle('hidden', !isMatch);
      });
    }

    toggleConnect(inst) {
      if (inst && this.targetInst && inst !== this.targetInst && inst.id !== this.targetInst.id) {
        const owner = this.getInstanceFor(inst);
        if (owner) return owner.toggleConnect(inst);
      }

      const target = inst || this._getTargetInst();
      if (!target) {
        if (window.App?.showToast) {
          window.App.showToast('No HC-05 Bluetooth module found in circuit', 'warning');
        }
        return;
      }
      this.targetInst = target;

      const nextState = !this.connected;
      this.connected = nextState;

      target.props = target.props || {};
      target.props.connected = nextState;
      target.runtimeState = target.runtimeState || {};
      target.runtimeState.connected = nextState;

      const sim = this._getTargetSim(target);
      if (sim && typeof sim.setPinState === 'function') {
        sim.setPinState(`${target.id}_STATE`, nextState ? 1 : 0);
      }

      if (window.CircuitCanvas?.render) {
        window.CircuitCanvas.render();
      } else if (window.App?.canvas?.render) {
        window.App.canvas.render();
      }

      this._updateUIState();
      this._updatePillText();

      const tag = target.props?.label || target.id || 'HC-05';
      if (nextState) {
        this._appendLog('sys', `Connected to ${tag} (115200 baud, 8-N-1)`);
        if (window.App?.showToast) {
          window.App.showToast(`Bluetooth Connected to ${tag}`, 'success');
        }
      } else {
        this._appendLog('sys', `Disconnected from ${tag}`);
        if (window.App?.showToast) {
          window.App.showToast('Bluetooth Disconnected', 'info');
        }
      }
    }

    sendDataFor(inst, data, appendEol = '') {
      const owner = inst ? (this.getInstanceFor(inst) || this.open(inst)) : this;
      return owner.sendData(data, appendEol);
    }

    sendData(data, appendEol = '') {
      if (data === undefined || data === null) return;
      const text = String(data) + appendEol;
      const target = this._getTargetInst();

      const sim = this._getTargetSim(target);
      if (!sim || !sim.isRunning) {
        if (window.App?.showToast) {
          window.App.showToast('Please start the simulation (Run) first!', 'warning');
        }
        this._appendLog('sys', 'Failed: Simulation is not running.');
        return;
      }

      if (!this.connected) {
        this.toggleConnect(target);
      }

      sim.sendSerialInput(text);

      const displayPayload = String(data).replace(/\r/g, '\\r').replace(/\n/g, '\\n');
      this._appendLog('tx', displayPayload);

      const trimmed = String(data).trim();
      if (trimmed === this.onPayload || (this.onPayload === '1' && trimmed === '1')) {
        this._updateLEDIndicator(true);
      } else if (trimmed === this.offPayload || (this.offPayload === '0' && trimmed === '0')) {
        this._updateLEDIndicator(false);
      }
    }

    setPayloads(onVal, offVal) {
      if (onVal !== undefined && onVal !== null) this.onPayload = String(onVal);
      if (offVal !== undefined && offVal !== null) this.offPayload = String(offVal);

      if (this.targetInst) {
        this.targetInst.props = this.targetInst.props || {};
        this.targetInst.props.onPayload = this.onPayload;
        this.targetInst.props.offPayload = this.offPayload;
      }

      this._updateButtonSubLabels();
    }

    _updateButtonSubLabels() {
      const onBtn = this._q('bt-btn-led-on');
      const offBtn = this._q('bt-btn-led-off');
      const onSub = onBtn?.querySelector?.('.bt-btn-sub');
      const offSub = offBtn?.querySelector?.('.bt-btn-sub');

      if (onSub) onSub.textContent = `SEND '${this.onPayload}'`;
      if (offSub) offSub.textContent = `SEND '${this.offPayload}'`;
      if (onBtn) onBtn.title = `Transmit '${this.onPayload}' via Bluetooth`;
      if (offBtn) offBtn.title = `Transmit '${this.offPayload}' via Bluetooth`;

      const onIn = this._q('bt-cfg-on-val');
      const offIn = this._q('bt-cfg-off-val');
      if (onIn && onIn.value !== this.onPayload) onIn.value = this.onPayload;
      if (offIn && offIn.value !== this.offPayload) offIn.value = this.offPayload;
    }

    dispatchSerialData(text, fromSim) {
      if (!text || typeof text !== 'string') return;
      BluetoothPhoneController._instances.forEach((ctrl) => {
        if (!ctrl.connected) return;
        if (fromSim && ctrl.targetInst && window.CircuitCanvas?._getSimForInst) {
          const targetSim = window.CircuitCanvas._getSimForInst(ctrl.targetInst);
          if (targetSim && targetSim !== fromSim) return;
        }
        ctrl.onSerialData(text);
      });
    }

    dispatchSimReset() {
      BluetoothPhoneController._instances.forEach((ctrl) => ctrl.onSimReset());
    }

    onSerialData(text) {
      if (!text || typeof text !== 'string') return;
      if (!this.connected) return;

      const trimmed = text.trim();
      if (!trimmed) return;

      this._appendLog('rx', trimmed);

      if (trimmed.includes('LED ON') || trimmed === this.onPayload) {
        this._updateLEDIndicator(true);
      } else if (trimmed.includes('LED OFF') || trimmed === this.offPayload) {
        this._updateLEDIndicator(false);
      }
    }

    onSimReset() {
      this._updateLEDIndicator(false);
    }

    _updateLEDIndicator(on) {
      this.ledState = on;
      const bulb = this._q('bt-virtual-bulb');
      const text = this._q('bt-led-state-text');
      if (bulb) bulb.classList.toggle('on', on);
      if (text) {
        text.classList.toggle('on', on);
        text.textContent = on ? 'LED is ON' : 'LED is OFF';
      }
    }

    _updateUIState() {
      if (!this.wrapperEl) return;
      const isConn = this.connected;

      const connectBtn = this._q('bt-btn-connect');
      if (connectBtn) {
        connectBtn.textContent = isConn ? 'Disconnect' : 'Connect';
        connectBtn.classList.toggle('connected', isConn);
      }

      const statusDot = this._q('bt-status-dot');
      if (statusDot) {
        statusDot.className = `bt-phone-status-dot ${isConn ? 'connected' : ''}`;
      }

      const statusText = this._q('bt-status-text');
      if (statusText) {
        statusText.textContent = isConn ? 'Connected' : 'Disconnected';
        statusText.style.color = isConn ? '#34d399' : '#94a3b8';
      }

      const btIcon = this._q('bt-phone-bt-icon');
      if (btIcon) {
        btIcon.classList.toggle('connected', isConn);
      }

      const devName = this._q('bt-device-name');
      if (devName && this.targetInst) {
        const base = this.targetInst.props?.label || 'HC-05 Wireless';
        const tag = this.targetInst.id ? ` (${this.targetInst.id})` : '';
        devName.textContent = `${base}${tag}`;
      }
    }

    _updatePillText() {
      const textEl = this._q('bt-pill-status');
      if (textEl) {
        const tag = this.targetInst?.props?.label || this.targetInst?.id || 'HC-05';
        textEl.textContent = this.connected ? `${tag} · Connected 🟢` : `${tag} · Disconnected ⚪`;
      }
    }

    _appendLog(dir, msg) {
      if (!this.logContainerEl) return;
      const now = new Date();
      const timeStr = now.toTimeString().split(' ')[0];

      const row = document.createElement('div');
      row.className = `bt-log-row ${dir}`;

      let badgeClass = 'bt-badge-sys';
      let badgeText = 'SYS';
      if (dir === 'tx') { badgeClass = 'bt-badge-tx'; badgeText = 'TX'; }
      if (dir === 'rx') { badgeClass = 'bt-badge-rx'; badgeText = 'RX'; }

      row.innerHTML = `
        <span class="bt-log-time">${timeStr}</span>
        <span class="bt-badge ${badgeClass}">${badgeText}</span>
        <span class="bt-log-msg">${this._escape(msg)}</span>
      `;

      this.logContainerEl.appendChild(row);

      if (this.autoScroll) {
        this.logContainerEl.scrollTop = this.logContainerEl.scrollHeight;
      }
    }

    _escape(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
  }

  BluetoothPhoneController._instances = [];
  BluetoothPhoneController._primary = null;

  // Export class and primary modal hub
  window.BluetoothPhoneController = BluetoothPhoneController;
  window.BluetoothPhoneModal = new BluetoothPhoneController({ isPrimary: true, slotIndex: 0 });
})();
