/**
 * js/gsm-controller.js — Virtual Cellular Smartphone & GSM Controller
 *
 * Simulates a mobile smartphone interface running a cellular GSM/LTE/5G terminal & communicator.
 * Supports multiple concurrent phone windows on the same canvas (one per GSM module instance).
 * Provides real-time bidirectional cellular interaction with GSM modules (SIM800L, EC25, SARA-R5):
 *   - SMS Messenger: View inbox/outbox, compose & send SMS, quick response templates.
 *   - Phone Dialer: Interactive numeric keypad, voice call status, call timer, answer/hangup, incoming call simulation.
 *   - AT Command Terminal: Execute 40+ AT commands with history and quick preset dropdown.
 *   - SIM & Network Settings: Toggle SIM card presence, PIN lock, RSSI signal slider, Carrier operator.
 *   - Draggable phone chassis with minimizable floating widget pill and z-index focus stacking.
 */

'use strict';

(function () {
  let _topZIndex = 1055;

  class GSMPhoneController {
    constructor(opts = {}) {
      const registry = GSMPhoneController._instances;
      const isPrimary = opts.isPrimary !== undefined ? Boolean(opts.isPrimary) : registry.length === 0;
      this.isPrimary = isPrimary;
      this.slotIndex = opts.slotIndex !== undefined ? opts.slotIndex : registry.length;

      this.targetInst = null;
      this.activeTab = 'sms'; // 'sms' | 'dialer' | 'terminal' | 'settings'
      this.isOpen = false;
      this.isMinimized = false;
      this.dialNumber = '';
      this.callState = 'idle'; // 'idle' | 'calling' | 'ringing' | 'active'
      this.callParty = '';
      this.callTimer = null;
      this.callSeconds = 0;
      this.atHistory = [];
      this.atHistoryIdx = -1;

      this.wrapperEl = null;
      this.pillEl = null;

      registry.push(this);
      if (isPrimary) GSMPhoneController._primary = this;

      if (typeof document !== 'undefined') {
        this._initDOM();
        this._bindEvents();
        this._startClock();
      }
    }

    _gid(name) {
      return this.isPrimary ? `id="${name}" data-gid="${name}"` : `data-gid="${name}"`;
    }

    _q(name) {
      return (this.wrapperEl && typeof this.wrapperEl.querySelector === 'function'
        ? this.wrapperEl.querySelector(`[data-gid="${name}"]`) : null)
        || (this.pillEl && typeof this.pillEl.querySelector === 'function'
          ? this.pillEl.querySelector(`[data-gid="${name}"]`) : null)
        || (this.isPrimary && typeof document !== 'undefined' ? document.getElementById(name) : null);
    }

    _initDOM() {
      const wrapId = this.isPrimary ? 'gsm-phone-wrapper' : `gsm-phone-wrapper-${this.slotIndex}`;
      const pillId = this.isPrimary ? 'gsm-phone-pill' : `gsm-phone-pill-${this.slotIndex}`;

      if (document.getElementById(wrapId)) {
        this.wrapperEl = document.getElementById(wrapId);
        this.pillEl = document.getElementById(pillId);
        return;
      }

      // 1. Minimized floating pill
      const pill = document.createElement('div');
      pill.id = pillId;
      pill.className = 'gsm-phone-pill hidden';
      pill.innerHTML = `
        <span>📱</span>
        <span ${this._gid('gsm-pill-status')}>Cellular · Ready</span>
      `;
      document.body.appendChild(pill);
      this.pillEl = pill;

      // 2. Main phone chassis
      const phone = document.createElement('div');
      phone.id = wrapId;
      phone.className = 'gsm-phone-wrapper hidden';
      phone.setAttribute('role', 'dialog');
      phone.setAttribute('aria-label', 'Virtual Cellular Smartphone Controller');

      phone.innerHTML = `
        <!-- Notch / Drag Handle -->
        <div class="gsm-phone-notch-bar" ${this._gid('gsm-phone-drag-handle')}>
          <div class="gsm-phone-camera"></div>
          <div class="gsm-phone-speaker"></div>
        </div>

        <!-- Phone Status Bar -->
        <div class="gsm-phone-status-bar">
          <div class="gsm-phone-status-left">
            <span ${this._gid('gsm-phone-clock')}>12:00</span>
            <span ${this._gid('gsm-phone-carrier')} style="font-weight:bold;color:#f1f5f9;">ArduSim</span>
            <span class="gsm-tech-badge" ${this._gid('gsm-phone-tech')}>2G</span>
          </div>
          <div class="gsm-phone-status-right">
            <span class="gsm-signal-bars" ${this._gid('gsm-phone-signal')} title="Signal Strength">▮▮▮▮▯</span>
            <span style="font-size:10px;">📶</span>
            <span ${this._gid('gsm-phone-bat')} style="font-size:10px;">🔋 85%</span>
          </div>
        </div>

        <!-- App Header Bar -->
        <div class="gsm-phone-app-header">
          <div class="gsm-phone-app-title">
            <span>📡</span>
            <span ${this._gid('gsm-app-title-text')}>Cellular Controller</span>
          </div>
          <div class="gsm-phone-actions">
            <button class="gsm-phone-icon-btn" ${this._gid('gsm-btn-minimize')} title="Minimize phone (—)">—</button>
            <button class="gsm-phone-icon-btn" ${this._gid('gsm-btn-close')} title="Close phone (✕)">✕</button>
          </div>
        </div>

        <!-- Target Module Strip -->
        <div class="gsm-phone-device-strip">
          <div class="gsm-phone-device-info">
            <span class="gsm-phone-device-name" ${this._gid('gsm-device-name')}>GSM 2G (SIM800L)</span>
            <span class="gsm-phone-device-status">
              <span class="gsm-phone-status-dot" ${this._gid('gsm-status-dot')}></span>
              <span ${this._gid('gsm-status-text')}>Registered · Online</span>
            </span>
          </div>
          <div style="font-size:10px;color:#94a3b8;" ${this._gid('gsm-my-number')}>+1234567890</div>
        </div>

        <!-- Scrollable Content Pane -->
        <div class="gsm-phone-content">
          <!-- TAB 1: SMS MESSENGER -->
          <div class="gsm-tab-pane" ${this._gid('gsm-pane-sms')} data-pane="sms">
            <div class="gsm-sms-list" ${this._gid('gsm-sms-list')}>
              <div class="gsm-sms-empty">No messages yet. Send an SMS below or trigger a simulation.</div>
            </div>

            <div class="gsm-sms-composer">
              <div class="gsm-input-row">
                <input type="text" class="gsm-input" ${this._gid('gsm-sms-to')} placeholder="To: +1234567891" style="flex:1;" />
                <button class="gsm-pill-btn" ${this._gid('gsm-btn-sim-in-sms')} title="Deliver simulated incoming SMS">📥 Sim In</button>
              </div>
              <textarea class="gsm-input gsm-textarea" ${this._gid('gsm-sms-body')} placeholder="Type SMS message..."></textarea>
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:9.5px;color:#64748b;" ${this._gid('gsm-sms-charcount')}>0 / 160 chars</span>
                <button class="gsm-btn-primary" ${this._gid('gsm-btn-send-sms')}>✉️ Send SMS</button>
              </div>
              <div class="gsm-quick-pills">
                <button class="gsm-pill-btn" data-template="Temp Alert: 45C Threshold Exceeded">Temp Alert</button>
                <button class="gsm-pill-btn" data-template="CMD: LED ON">LED ON</button>
                <button class="gsm-pill-btn" data-template="CMD: LED OFF">LED OFF</button>
                <button class="gsm-pill-btn" data-template="CMD: STATUS">Status</button>
                <button class="gsm-pill-btn" data-template="PING">Ping</button>
              </div>
            </div>
          </div>

          <!-- TAB 2: PHONE DIALER -->
          <div class="gsm-tab-pane hidden" ${this._gid('gsm-pane-dialer')} data-pane="dialer">
            <div class="gsm-dialer-screen">
              <div class="gsm-dialer-status" ${this._gid('gsm-call-status-label')}>Ready to call</div>
              <div class="gsm-dialer-number" ${this._gid('gsm-dialer-display')}></div>
            </div>

            <div class="gsm-dialpad-grid">
              <button class="gsm-dial-btn" data-digit="1"><span class="gsm-dial-num">1</span><span class="gsm-dial-sub">&nbsp;</span></button>
              <button class="gsm-dial-btn" data-digit="2"><span class="gsm-dial-num">2</span><span class="gsm-dial-sub">ABC</span></button>
              <button class="gsm-dial-btn" data-digit="3"><span class="gsm-dial-num">3</span><span class="gsm-dial-sub">DEF</span></button>
              <button class="gsm-dial-btn" data-digit="4"><span class="gsm-dial-num">4</span><span class="gsm-dial-sub">GHI</span></button>
              <button class="gsm-dial-btn" data-digit="5"><span class="gsm-dial-num">5</span><span class="gsm-dial-sub">JKL</span></button>
              <button class="gsm-dial-btn" data-digit="6"><span class="gsm-dial-num">6</span><span class="gsm-dial-sub">MNO</span></button>
              <button class="gsm-dial-btn" data-digit="7"><span class="gsm-dial-num">7</span><span class="gsm-dial-sub">PQRS</span></button>
              <button class="gsm-dial-btn" data-digit="8"><span class="gsm-dial-num">8</span><span class="gsm-dial-sub">TUV</span></button>
              <button class="gsm-dial-btn" data-digit="9"><span class="gsm-dial-num">9</span><span class="gsm-dial-sub">WXYZ</span></button>
              <button class="gsm-dial-btn" data-digit="*"><span class="gsm-dial-num">*</span><span class="gsm-dial-sub">&nbsp;</span></button>
              <button class="gsm-dial-btn" data-digit="0"><span class="gsm-dial-num">0</span><span class="gsm-dial-sub">+</span></button>
              <button class="gsm-dial-btn" data-digit="#"><span class="gsm-dial-num">#</span><span class="gsm-dial-sub">&nbsp;</span></button>
            </div>

            <div class="gsm-call-actions">
              <button class="gsm-action-circle-btn call" ${this._gid('gsm-btn-call')} title="Call">📞</button>
              <button class="gsm-action-circle-btn answer hidden" ${this._gid('gsm-btn-answer')} title="Answer Incoming Call">📲</button>
              <button class="gsm-action-circle-btn hangup" ${this._gid('gsm-btn-hangup')} title="Hang Up">🛑</button>
              <button class="gsm-pill-btn" ${this._gid('gsm-btn-backspace')} style="align-self:center;" title="Backspace">⌫</button>
              <button class="gsm-pill-btn" ${this._gid('gsm-btn-sim-in-call')} style="align-self:center;" title="Simulate incoming ring">📲 Sim Ring</button>
            </div>
          </div>

          <!-- TAB 3: AT COMMAND CONSOLE -->
          <div class="gsm-tab-pane hidden" ${this._gid('gsm-pane-terminal')} data-pane="terminal">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <select class="gsm-input" ${this._gid('gsm-select-at-preset')} style="padding:3px 6px;font-size:10.5px;max-width:210px;">
                <option value="">Quick AT Commands...</option>
                <option value="AT">AT (Ping / Handshake)</option>
                <option value="AT+CSQ">AT+CSQ (Signal Quality)</option>
                <option value="AT+CREG?">AT+CREG? (Registration)</option>
                <option value="AT+COPS?">AT+COPS? (Operator)</option>
                <option value="AT+CPIN?">AT+CPIN? (SIM PIN Status)</option>
                <option value="AT+CBC">AT+CBC (Battery Level)</option>
                <option value="AT+CCLK?">AT+CCLK? (Real Time Clock)</option>
                <option value="AT+GSN">AT+GSN (Read IMEI)</option>
                <option value="AT+CMGF=1">AT+CMGF=1 (SMS Text Mode)</option>
                <option value="AT+CMGL=&quot;ALL&quot;">AT+CMGL="ALL" (List SMS)</option>
                <option value="AT+CUSD=1,&quot;*100#&quot;">AT+CUSD=1,"*100#" (Check Balance)</option>
                <option value="AT+CIPGSMLOC=1,1">AT+CIPGSMLOC=1,1 (LBS Location)</option>
                <option value="AT+HTTPINIT">AT+HTTPINIT (Init HTTP)</option>
                <option value="AT+HTTPACTION=0">AT+HTTPACTION=0 (HTTP GET)</option>
              </select>
              <button class="gsm-pill-btn" ${this._gid('gsm-btn-clear-term')} title="Clear console">Clear</button>
            </div>

            <div class="gsm-terminal-screen" ${this._gid('gsm-terminal-screen')}>
              <div class="gsm-terminal-line" style="color:#64748b;">// Cellular UART AT Terminal Ready</div>
            </div>

            <div class="gsm-terminal-footer">
              <div class="gsm-input-row">
                <input type="text" class="gsm-input" ${this._gid('gsm-term-input')} placeholder="Type AT command (e.g. AT+CSQ)..." style="flex:1;font-family:monospace;" />
                <button class="gsm-btn-primary" ${this._gid('gsm-btn-send-at')}>Send</button>
              </div>
            </div>
          </div>

          <!-- TAB 4: SIM & NETWORK SETTINGS -->
          <div class="gsm-tab-pane hidden" ${this._gid('gsm-pane-settings')} data-pane="settings">
            <div class="gsm-settings-list">
              <div class="gsm-setting-group">
                <span class="gsm-setting-title">SIM Card Configuration</span>
                <div class="gsm-setting-row">
                  <span>SIM Card Present</span>
                  <label class="gsm-switch">
                    <input type="checkbox" ${this._gid('gsm-set-sim-inserted')} checked />
                    <span class="gsm-slider-toggle"></span>
                  </label>
                </div>
                <div class="gsm-setting-row">
                  <span>SIM PIN Lock</span>
                  <input type="text" class="gsm-input" ${this._gid('gsm-set-sim-pin')} placeholder="None or 1234" style="width:110px;" />
                </div>
                <div class="gsm-setting-row">
                  <span>My Phone Number</span>
                  <input type="text" class="gsm-input" ${this._gid('gsm-set-sim-number')} value="+1234567890" style="width:130px;" />
                </div>
              </div>

              <div class="gsm-setting-group">
                <span class="gsm-setting-title">Radio & Network</span>
                <div class="gsm-setting-row">
                  <span>Registration</span>
                  <select class="gsm-input" ${this._gid('gsm-set-net-state')} style="width:140px;">
                    <option value="home">Home (Registered)</option>
                    <option value="roaming">Roaming</option>
                    <option value="searching">Searching...</option>
                    <option value="denied">Registration Denied</option>
                    <option value="unregistered">Unregistered</option>
                  </select>
                </div>
                <div class="gsm-setting-row">
                  <span>Network Carrier</span>
                  <input type="text" class="gsm-input" ${this._gid('gsm-set-operator')} value="Home Network" style="width:130px;" />
                </div>
                <div class="gsm-setting-row">
                  <span>APN Gateway</span>
                  <input type="text" class="gsm-input" ${this._gid('gsm-set-apn')} value="internet" style="width:130px;" />
                </div>
                <div class="gsm-setting-row" style="flex-direction:column;align-items:flex-start;gap:4px;">
                  <div style="display:flex;justify-content:space-between;width:100%;">
                    <span>Signal Strength (CSQ)</span>
                    <span ${this._gid('gsm-csq-val-display')} style="color:#e67e22;font-weight:bold;">24 (Good, -65 dBm)</span>
                  </div>
                  <input type="range" ${this._gid('gsm-set-csq')} min="0" max="31" value="24" style="width:100%;accent-color:#e67e22;" />
                </div>
              </div>

              <div class="gsm-setting-group">
                <span class="gsm-setting-title">Quick USSD Service</span>
                <div style="display:flex;gap:6px;">
                  <button class="gsm-pill-btn" ${this._gid('gsm-btn-ussd-100')} style="flex:1;">Balance (*100#)</button>
                  <button class="gsm-pill-btn" ${this._gid('gsm-btn-ussd-101')} style="flex:1;">Data (*101#)</button>
                  <button class="gsm-pill-btn" ${this._gid('gsm-btn-ussd-102')} style="flex:1;">Info (*102#)</button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Tab Bar Navigation (Bottom) -->
        <div class="gsm-phone-tab-bar">
          <button class="gsm-phone-tab-btn active" data-tab="sms">
            <span class="tab-icon">💬</span>
            <span>SMS</span>
          </button>
          <button class="gsm-phone-tab-btn" data-tab="dialer">
            <span class="tab-icon">📞</span>
            <span>Dialer</span>
          </button>
          <button class="gsm-phone-tab-btn" data-tab="terminal">
            <span class="tab-icon">💻</span>
            <span>AT Console</span>
          </button>
          <button class="gsm-phone-tab-btn" data-tab="settings">
            <span class="tab-icon">⚙️</span>
            <span>Settings</span>
          </button>
        </div>
      `;

      document.body.appendChild(phone);
      this.wrapperEl = phone;
    }

    _bindEvents() {
      if (!this.wrapperEl || typeof this.wrapperEl.querySelectorAll !== 'function') return;

      // Bring window to front when interacted with
      this.wrapperEl.addEventListener('mousedown', () => this._bringToFront());

      // Close & Minimize
      this._q('gsm-btn-close')?.addEventListener('click', () => this.close());
      this._q('gsm-btn-minimize')?.addEventListener('click', () => this.minimize());
      this.pillEl?.addEventListener('click', () => this.restore());

      // Draggable handle
      this._makeDraggable(this._q('gsm-phone-drag-handle'), this.wrapperEl);

      // Tab switching
      const tabBtns = this.wrapperEl.querySelectorAll('.gsm-phone-tab-btn');
      tabBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          this.switchTab(btn.dataset.tab);
        });
      });

      // SMS Composer
      const smsBody = this._q('gsm-sms-body');
      const charCount = this._q('gsm-sms-charcount');
      smsBody?.addEventListener('input', () => {
        if (charCount) charCount.textContent = `${smsBody.value.length} / 160 chars`;
      });

      this._q('gsm-btn-send-sms')?.addEventListener('click', () => {
        const toInput = this._q('gsm-sms-to');
        let to = toInput?.value.trim() || '';
        if (!to) {
          // If left blank, fall back to the first peer GSM module's SIM number if available
          const comps = (typeof window !== 'undefined' && window.CircuitCanvas?.components) || [];
          const peer = comps.find((c) => c && this.targetInst && c.id !== this.targetInst.id && c.type && c.type.startsWith('gsm_module_'));
          const peerNum = peer?.runtimeState?.simNumber || peer?.props?.simNumber || '';
          if (peerNum) {
            to = peerNum;
            if (toInput) toInput.value = peerNum;
          }
        }
        const text = smsBody?.value.trim();
        if (!to) {
          window.App?.showToast?.('Enter a recipient phone number in To:', 'warn');
          toInput?.focus();
          return;
        }
        if (text) {
          this.sendSMS(to, text);
          if (smsBody) smsBody.value = '';
          if (charCount) charCount.textContent = '0 / 160 chars';
        }
      });

      // Quick SMS template pills
      this.wrapperEl.querySelectorAll('.gsm-quick-pills .gsm-pill-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (smsBody) {
            smsBody.value = btn.dataset.template;
            if (charCount) charCount.textContent = `${smsBody.value.length} / 160 chars`;
          }
        });
      });

      // Simulate Incoming SMS
      this._q('gsm-btn-sim-in-sms')?.addEventListener('click', () => {
        const text = prompt('Enter incoming SMS text:', 'Sensor threshold warning: Temp = 45.2C');
        if (text) {
          const from = prompt('From phone number:', '+1987654321') || '+1987654321';
          this.simulateIncomingSMS(from, text);
        }
      });

      // Dialer Buttons
      const dialDisplay = this._q('gsm-dialer-display');
      this.wrapperEl.querySelectorAll('.gsm-dial-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.dialNumber += btn.dataset.digit;
          if (dialDisplay) dialDisplay.textContent = this.dialNumber;
        });
      });

      this._q('gsm-btn-backspace')?.addEventListener('click', () => {
        if (this.dialNumber.length > 0) {
          this.dialNumber = this.dialNumber.slice(0, -1);
          if (dialDisplay) dialDisplay.textContent = this.dialNumber;
        }
      });

      // Call, Answer & Hangup
      this._q('gsm-btn-call')?.addEventListener('click', () => {
        if (this.dialNumber) {
          this.makeCall(this.dialNumber);
        }
      });

      this._q('gsm-btn-answer')?.addEventListener('click', () => {
        this.answerCall();
      });

      this._q('gsm-btn-hangup')?.addEventListener('click', () => {
        this.hangup();
      });

      this._q('gsm-btn-sim-in-call')?.addEventListener('click', () => {
        const caller = prompt('Simulate Incoming Call From:', '+1987654321') || '+1987654321';
        this.simulateIncomingCall(caller);
      });

      // AT Console
      const atInput = this._q('gsm-term-input');
      const atPreset = this._q('gsm-select-at-preset');

      atPreset?.addEventListener('change', () => {
        if (atPreset.value && atInput) {
          atInput.value = atPreset.value;
          atInput.focus();
        }
      });

      this._q('gsm-btn-send-at')?.addEventListener('click', () => {
        if (atInput?.value.trim()) {
          this.sendAT(atInput.value.trim());
          atInput.value = '';
        }
      });

      atInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (atInput.value.trim()) {
            this.sendAT(atInput.value.trim());
            atInput.value = '';
          }
        } else if (e.key === 'ArrowUp') {
          if (this.atHistory.length > 0) {
            this.atHistoryIdx = Math.max(0, this.atHistoryIdx <= -1 ? this.atHistory.length - 1 : this.atHistoryIdx - 1);
            atInput.value = this.atHistory[this.atHistoryIdx] || '';
          }
        } else if (e.key === 'ArrowDown') {
          if (this.atHistory.length > 0 && this.atHistoryIdx >= 0) {
            this.atHistoryIdx = Math.min(this.atHistory.length, this.atHistoryIdx + 1);
            atInput.value = this.atHistory[this.atHistoryIdx] || '';
          }
        }
      });

      this._q('gsm-btn-clear-term')?.addEventListener('click', () => {
        const screen = this._q('gsm-terminal-screen');
        if (screen) screen.innerHTML = '<div class="gsm-terminal-line" style="color:#64748b;">// Console Cleared</div>';
      });

      // Settings synchronization
      const simInsertedCb = this._q('gsm-set-sim-inserted');
      simInsertedCb?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.simInserted = simInsertedCb.checked;
          if (this.targetInst.props) this.targetInst.props.simInserted = simInsertedCb.checked;
          this._syncSettingsUI();
          if (window.CircuitCanvas?.requestRender) window.CircuitCanvas.requestRender();
        }
      });

      const simPinInp = this._q('gsm-set-sim-pin');
      simPinInp?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.simPin = simPinInp.value.trim();
          if (this.targetInst.props) this.targetInst.props.simPin = simPinInp.value.trim();
        }
      });

      const simNumInp = this._q('gsm-set-sim-number');
      simNumInp?.addEventListener('change', () => {
        if (this.targetInst) {
          const newNum = simNumInp.value.trim();
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.simNumber = newNum;
          if (this.targetInst.props) this.targetInst.props.simNumber = newNum;
          const node = window._gsmBus?.nodes?.[this.targetInst.id];
          if (node) node.simNumber = newNum;
          const myNumEl = this._q('gsm-my-number');
          if (myNumEl) myNumEl.textContent = newNum;
        }
      });

      const netStateSel = this._q('gsm-set-net-state');
      netStateSel?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.networkState = netStateSel.value;
          if (this.targetInst.props) this.targetInst.props.networkState = netStateSel.value;
          this._syncSettingsUI();
        }
      });

      const operatorInp = this._q('gsm-set-operator');
      operatorInp?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.operator = operatorInp.value.trim();
          if (this.targetInst.props) this.targetInst.props.operator = operatorInp.value.trim();
          const carr = this._q('gsm-phone-carrier');
          if (carr) carr.textContent = operatorInp.value.trim();
        }
      });

      const apnInp = this._q('gsm-set-apn');
      apnInp?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.apn = apnInp.value.trim();
          if (this.targetInst.props) this.targetInst.props.apn = apnInp.value.trim();
        }
      });

      const csqSlider = this._q('gsm-set-csq');
      const csqDisp = this._q('gsm-csq-val-display');
      csqSlider?.addEventListener('input', () => {
        const val = Number(csqSlider.value);
        const dBm = -113 + val * 2;
        const quality = val >= 20 ? 'Excellent' : val >= 15 ? 'Good' : val >= 10 ? 'Fair' : 'Poor';
        if (csqDisp) csqDisp.textContent = `${val} (${quality}, ${dBm} dBm)`;
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.signalStrength = val;
          if (this.targetInst.props) this.targetInst.props.signalStrength = val;
          const sigEl = this._q('gsm-phone-signal');
          const bars = Math.min(5, Math.max(0, Math.round(val / 6)));
          if (sigEl) sigEl.textContent = '▮'.repeat(bars) + '▯'.repeat(5 - bars);
          if (window.CircuitCanvas?.requestRender) window.CircuitCanvas.requestRender();
        }
      });

      // Quick USSD buttons
      this._q('gsm-btn-ussd-100')?.addEventListener('click', () => this.sendAT('AT+CUSD=1,"*100#"'));
      this._q('gsm-btn-ussd-101')?.addEventListener('click', () => this.sendAT('AT+CUSD=1,"*101#"'));
      this._q('gsm-btn-ussd-102')?.addEventListener('click', () => this.sendAT('AT+CUSD=1,"*102#"'));
    }

    switchTab(tabName) {
      this.activeTab = tabName;
      if (!this.wrapperEl || typeof this.wrapperEl.querySelectorAll !== 'function') return;
      const tabBtns = this.wrapperEl.querySelectorAll('.gsm-phone-tab-btn');
      tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
      const panes = this.wrapperEl.querySelectorAll('.gsm-tab-pane');
      panes.forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== tabName));
    }

    _startClock() {
      const clockEl = this._q('gsm-phone-clock');
      if (!clockEl) return;
      const update = () => {
        const now = new Date();
        clockEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      };
      update();
      if (typeof setInterval === 'function') {
        const timer = setInterval(update, 10000);
        if (timer && typeof timer.unref === 'function') timer.unref();
      }
    }

    _makeDraggable(handle, el) {
      if (!handle || !el) return;
      let isDragging = false;
      let startX, startY, origX, origY;

      handle.addEventListener('mousedown', (e) => {
        if (e.target.tagName === 'BUTTON') return;
        this._bringToFront();
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        const rect = el.getBoundingClientRect();
        origX = rect.left;
        origY = rect.top;
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });

      const onMouseMove = (e) => {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const vw = typeof window !== 'undefined' ? (window.innerWidth || 1280) : 1280;
        const vh = typeof window !== 'undefined' ? (window.innerHeight || 720) : 720;
        el.style.left = `${Math.max(10, Math.min(vw - 360, origX + dx))}px`;
        el.style.top = `${Math.max(10, Math.min(vh - 620, origY + dy))}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
      };

      const onMouseUp = () => {
        isDragging = false;
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };
    }

    _bringToFront() {
      _topZIndex += 1;
      if (this.wrapperEl?.style) this.wrapperEl.style.zIndex = String(_topZIndex);
    }

    _applyDefaultSlotPosition() {
      if (!this.wrapperEl?.style) return;
      // Only auto-position if the user has not manually dragged the window
      if (!this.wrapperEl.style.left) {
        const activeOpen = GSMPhoneController._instances.filter((c) => c !== this && c.isOpen);
        const slot = this.isPrimary ? 0 : Math.max(1, activeOpen.length);
        const rightOffset = 28 + slot * 356;
        const vw = typeof window !== 'undefined' ? (window.innerWidth || 1280) : 1280;
        if (rightOffset + 340 > vw - 20) {
          // Wrap slightly offset if viewport is narrow
          this.wrapperEl.style.right = `${28 + (slot % 2) * 44}px`;
          this.wrapperEl.style.bottom = `${40 + slot * 24}px`;
        } else {
          this.wrapperEl.style.right = `${rightOffset}px`;
          this.wrapperEl.style.bottom = '40px';
        }
      }
    }

    _positionMinimizedPills() {
      const minList = GSMPhoneController._instances.filter((c) => c.isMinimized && c.pillEl);
      minList.forEach((ctrl, idx) => {
        ctrl.pillEl.style.right = `${24 + idx * 195}px`;
        ctrl.pillEl.style.bottom = '24px';
      });
    }

    _ensureUniqueSimNumber(inst) {
      if (!inst) return;
      const comps = (typeof window !== 'undefined' && window.CircuitCanvas?.components) || [];
      const gsmComps = comps.filter((c) => c && c.type && c.type.startsWith('gsm_module_'));
      if (gsmComps.length <= 1) return;

      const curNum = inst.runtimeState?.simNumber || inst.props?.simNumber || '+1234567890';
      const idx = gsmComps.indexOf(inst);
      if (idx <= 0) return;

      // Only auto-number if this component still has the default number shared by an earlier module
      const duplicateWithEarlier = gsmComps.slice(0, idx).some(
        (other) => (other.runtimeState?.simNumber || other.props?.simNumber || '+1234567890') === curNum
      );
      if (duplicateWithEarlier && curNum === '+1234567890') {
        const assigned = `+123456789${idx}`;
        inst.props = inst.props || {};
        inst.props.simNumber = assigned;
        inst.runtimeState = inst.runtimeState || {};
        inst.runtimeState.simNumber = assigned;
        if (window._gsmBus?.nodes?.[inst.id]) {
          window._gsmBus.nodes[inst.id].simNumber = assigned;
        }
      }
    }

    _showSelf(inst) {
      this.targetInst = inst || this._findAnyGSMInst();
      this._ensureUniqueSimNumber(this.targetInst);
      this.isOpen = true;
      this.isMinimized = false;
      this._applyDefaultSlotPosition();
      this._bringToFront();
      this.wrapperEl?.classList.remove('hidden');
      this.pillEl?.classList.add('hidden');
      this._positionMinimizedPills();
      this._syncSettingsUI();
      // Refresh sibling phones so their To: recipient field auto-updates with this phone's SIM number
      GSMPhoneController._instances.forEach((ctrl) => {
        if (ctrl !== this && (ctrl.isOpen || ctrl.isMinimized)) {
          ctrl._syncSettingsUI();
        }
      });
      return this;
    }

    open(inst) {
      const comps = (typeof window !== 'undefined' && window.CircuitCanvas?.components) || [];
      const target = inst || this._findAnyGSMInst();

      // 1. Focus & restore existing controller already bound to this GSM module
      if (target) {
        const existing = GSMPhoneController._instances.find(
          (c) => c.targetInst && (c.targetInst === target || (target.id && c.targetInst.id === target.id))
        );
        if (existing) {
          return existing._showSelf(target);
        }
      }

      // 2. Reuse primary/current instance if unbound or currently closed
      if (!this.targetInst || (!this.isOpen && !this.isMinimized)) {
        return this._showSelf(target);
      }

      // 3. When both current and requested GSM modules exist on canvas, spawn or reuse a 2nd window
      const bothOnCanvas = Boolean(
        target && this.targetInst &&
        comps.some((c) => c.id === this.targetInst.id) &&
        comps.some((c) => c.id === target.id)
      );

      if (bothOnCanvas) {
        const idleCtrl = GSMPhoneController._instances.find(
          (c) => c !== this && !c.isOpen && !c.isMinimized
        );
        if (idleCtrl) {
          return idleCtrl._showSelf(target);
        }
        const secondary = new GSMPhoneController({
          isPrimary: false,
          slotIndex: GSMPhoneController._instances.length,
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
      GSMPhoneController._instances.forEach((ctrl) => ctrl.close());
    }

    minimize() {
      this.isOpen = false;
      this.isMinimized = true;
      this.wrapperEl?.classList.add('hidden');
      this.pillEl?.classList.remove('hidden');
      const label = this.targetInst?.props?.label || this.targetInst?.id || '';
      const op = this.targetInst?.runtimeState?.operator || this.targetInst?.props?.operator || 'Cellular';
      const pillStatus = this._q('gsm-pill-status');
      if (pillStatus) pillStatus.textContent = label ? `${label} · Online` : `${op} · Online`;
      this._positionMinimizedPills();
    }

    restore() {
      this._showSelf(this.targetInst);
    }

    getInstanceFor(inst) {
      if (!inst) return null;
      return GSMPhoneController._instances.find(
        (c) => c.targetInst && (c.targetInst === inst || (inst.id && c.targetInst.id === inst.id))
      ) || null;
    }

    getAllInstances() {
      return GSMPhoneController._instances.slice();
    }

    dispatchIncomingSMS(targetInst, entry) {
      if (!targetInst) return;
      const ctrl = this.getInstanceFor(targetInst);
      if (ctrl) {
        if (entry && typeof entry === 'object') {
          if (!entry._notifiedInstIds) entry._notifiedInstIds = new Set();
          if (targetInst.id) entry._notifiedInstIds.add(targetInst.id);
        }
        ctrl.onIncomingSMS?.(entry);
      }
    }

    dispatchVoiceEvent(targetInst, action, caller) {
      if (!targetInst) return;
      const ctrl = this.getInstanceFor(targetInst);
      if (ctrl) ctrl.onVoiceEvent?.(action, caller);
    }

    _findAnyGSMInst() {
      if (typeof window !== 'undefined' && window.CircuitCanvas?.components) {
        return window.CircuitCanvas.components.find((c) => c && c.type && c.type.startsWith('gsm_module_')) || null;
      }
      return null;
    }

    _syncSettingsUI() {
      if (!this.targetInst) return;
      const props = this.targetInst.props || {};
      const rs = this.targetInst.runtimeState || {};

      const nameEl = this._q('gsm-device-name');
      const techEl = this._q('gsm-phone-tech');
      const carrierEl = this._q('gsm-phone-carrier');
      const myNumEl = this._q('gsm-my-number');
      const sigEl = this._q('gsm-phone-signal');

      const tech = this.targetInst.type === 'gsm_module_5g' ? '5G' : this.targetInst.type === 'gsm_module_4g' ? '4G' : '2G';
      const instLabel = props.label || this.targetInst.name || `GSM ${tech}`;
      const idTag = this.targetInst.id ? ` (${this.targetInst.id})` : '';
      if (nameEl) nameEl.textContent = `${instLabel}${idTag}`;
      if (techEl) {
        techEl.textContent = tech;
        techEl.className = `gsm-tech-badge ${tech === '5G' ? 'nr' : tech === '4G' ? 'lte' : ''}`;
      }

      const operator = rs.operator || props.operator || 'Home Network';
      if (carrierEl) carrierEl.textContent = operator;

      const simNum = rs.simNumber || props.simNumber || '+1234567890';
      if (myNumEl) myNumEl.textContent = simNum;

      const csq = Number(rs.signalStrength ?? props.signalStrength ?? 24);
      const bars = Math.min(5, Math.max(0, Math.round(csq / 6)));
      if (sigEl) sigEl.textContent = '▮'.repeat(bars) + '▯'.repeat(5 - bars);

      const simInserted = rs.simInserted !== undefined ? rs.simInserted : (props.simInserted !== false);
      const simInsertedCb = this._q('gsm-set-sim-inserted');
      if (simInsertedCb) simInsertedCb.checked = simInserted;

      const simNumInp = this._q('gsm-set-sim-number');
      if (simNumInp) simNumInp.value = simNum;

      const operatorInp = this._q('gsm-set-operator');
      if (operatorInp) operatorInp.value = operator;

      const csqSlider = this._q('gsm-set-csq');
      if (csqSlider) csqSlider.value = csq;

      // Auto-populate peer SIM number in SMS composer when another GSM module is on canvas
      const smsToInp = this._q('gsm-sms-to');
      if (smsToInp) {
        const comps = (typeof window !== 'undefined' && window.CircuitCanvas?.components) || [];
        const peer = comps.find((c) => c && c.id !== this.targetInst.id && c.type && c.type.startsWith('gsm_module_'));
        if (peer) {
          this._ensureUniqueSimNumber(peer);
          const peerNum = peer.runtimeState?.simNumber || peer.props?.simNumber;
          if (peerNum) {
            smsToInp.placeholder = `To: ${peerNum}`;
            if (!smsToInp.value || smsToInp.value === simNum) {
              smsToInp.value = peerNum;
            }
          }
        }
      }
    }

    sendSMS(to, text) {
      const senderNum = this.targetInst?.runtimeState?.simNumber || this.targetInst?.props?.simNumber || '+1234567890';
      this._appendSMSBubble(text, 'outgoing', to);

      const notifiedInstIds = new Set();
      if (window._gsmBus?.deliverSMS) {
        const id = this.targetInst ? this.targetInst.id : 'controller';
        window._gsmBus.deliverSMS(id, to, text, senderNum, { notifiedInstIds });
      }

      // Also deliver directly to any matching open GSM phone window that wasn't already notified by _gsmBus
      // (covers stopped/paused simulations, unpowered/unstarted 2nd boards, or UI-only dual-phone testing)
      const normTo = String(to || '').replace(/[\s\-()]/g, '');
      const peers = GSMPhoneController._instances.filter((ctrl) => ctrl !== this && ctrl.targetInst);
      peers.forEach((ctrl) => {
        if (ctrl.targetInst.id && notifiedInstIds.has(ctrl.targetInst.id)) return;
        const peerNum = String(ctrl.targetInst.runtimeState?.simNumber || ctrl.targetInst.props?.simNumber || '').replace(/[\s\-()]/g, '');
        const match = !normTo || normTo === peerNum || String(ctrl.targetInst.id) === normTo || (peers.length === 1 && !normTo);
        if (match) {
          if (ctrl.targetInst.id) notifiedInstIds.add(ctrl.targetInst.id);
          const entry = { id: Date.now(), from: senderNum, to: normTo || peerNum, text, time: Date.now(), read: false };
          if (ctrl.targetInst._state) {
            ctrl.targetInst._state.rxCount = (ctrl.targetInst._state.rxCount || 0) + 1;
            ctrl.targetInst._state.lastRxTime = Date.now();
            ctrl.targetInst._state.smsInbox = ctrl.targetInst._state.smsInbox || [];
            ctrl.targetInst._state.smsInbox.push(entry);
          }
          ctrl.onIncomingSMS(entry);
        }
      });
    }

    simulateIncomingSMS(from, text) {
      const to = this.targetInst?.runtimeState?.simNumber || this.targetInst?.props?.simNumber || '+1234567890';
      this._appendSMSBubble(text, 'incoming', from);

      if (window._gsmBus?.deliverSMS) {
        window._gsmBus.deliverSMS('simulated_phone', to, text, from);
      }
    }

    onIncomingSMS(entry) {
      this._appendSMSBubble(entry.text, 'incoming', entry.from);
      this._appendTerminalLine(`+CMTI: "SM",${entry.id}`, 'urc');
    }

    _appendSMSBubble(text, direction, party) {
      const list = this._q('gsm-sms-list');
      if (!list) return;

      const empty = list.querySelector('.gsm-sms-empty');
      if (empty) empty.remove();

      const bubble = document.createElement('div');
      bubble.className = `gsm-sms-bubble ${direction}`;
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

      bubble.innerHTML = `
        <div>${this._escapeHtml(text)}</div>
        <div class="gsm-sms-meta">
          <span>${direction === 'incoming' ? 'From: ' : 'To: '}${this._escapeHtml(party)}</span>
          <span>${timeStr}</span>
        </div>
      `;

      list.appendChild(bubble);
      list.scrollTop = list.scrollHeight;
    }

    makeCall(number) {
      const statusLabel = this._q('gsm-call-status-label');
      if (statusLabel) statusLabel.textContent = `Calling ${number}...`;
      this.callState = 'calling';
      this.callParty = number;

      const callerId = this.targetInst?.runtimeState?.simNumber || this.targetInst?.props?.simNumber || '+1234567890';
      if (window._gsmBus?.deliverVoice) {
        window._gsmBus.deliverVoice(this.targetInst ? this.targetInst.id : 'controller', number, 'call', callerId);
      }

      // Notify peer open GSM phone if simulation isn't running
      const normTo = String(number || '').replace(/[\s\-()]/g, '');
      GSMPhoneController._instances.forEach((ctrl) => {
        if (ctrl === this || !ctrl.targetInst) return;
        const peerNum = String(ctrl.targetInst.runtimeState?.simNumber || ctrl.targetInst.props?.simNumber || '').replace(/[\s\-()]/g, '');
        if ((!normTo || normTo === peerNum || String(ctrl.targetInst.id) === normTo) && ctrl.callState === 'idle') {
          ctrl.onVoiceEvent('call', callerId);
        }
      });

      setTimeout(() => {
        if (this.callState === 'calling') {
          this.callState = 'active';
          if (statusLabel) statusLabel.textContent = `Connected (${number})`;
          this._startCallTimer();
        }
      }, 1500);
    }

    answerCall() {
      if (this.callState !== 'ringing') return;
      this.callState = 'active';
      this._q('gsm-btn-answer')?.classList.add('hidden');
      const statusLabel = this._q('gsm-call-status-label');
      if (statusLabel) statusLabel.textContent = `In Call (${this.callParty || 'Connected'})`;
      this._startCallTimer();

      const myNum = this.targetInst?.runtimeState?.simNumber || this.targetInst?.props?.simNumber || '+1234567890';
      if (window._gsmBus?.deliverVoice) {
        window._gsmBus.deliverVoice(this.targetInst ? this.targetInst.id : 'controller', this.callParty, 'answer', myNum);
      }
    }

    hangup() {
      const prevParty = this.callParty || this.dialNumber;
      this.callState = 'idle';
      this.callParty = '';
      this._stopCallTimer();
      this._q('gsm-btn-answer')?.classList.add('hidden');
      const statusLabel = this._q('gsm-call-status-label');
      if (statusLabel) statusLabel.textContent = 'Call Ended';
      setTimeout(() => {
        if (this.callState === 'idle' && statusLabel) statusLabel.textContent = 'Ready to call';
      }, 2000);

      if (window._gsmBus?.deliverVoice) {
        window._gsmBus.deliverVoice(this.targetInst ? this.targetInst.id : 'controller', prevParty, 'hangup');
      }

      GSMPhoneController._instances.forEach((ctrl) => {
        if (ctrl !== this && ctrl.callState !== 'idle') {
          ctrl.onVoiceEvent('hangup', '');
        }
      });
    }

    simulateIncomingCall(caller) {
      this.callState = 'ringing';
      this.callParty = caller;
      this._q('gsm-btn-answer')?.classList.remove('hidden');
      const statusLabel = this._q('gsm-call-status-label');
      if (statusLabel) statusLabel.textContent = `Incoming Call From: ${caller}`;
      const dialDisplay = this._q('gsm-dialer-display');
      if (dialDisplay) dialDisplay.textContent = caller;

      if (window._gsmBus?.deliverVoice) {
        const dest = this.targetInst?.runtimeState?.simNumber || this.targetInst?.props?.simNumber || '+1234567890';
        window._gsmBus.deliverVoice('simulated_caller', dest, 'call', caller);
      }
    }

    onVoiceEvent(action, caller) {
      const statusLabel = this._q('gsm-call-status-label');
      if (action === 'call') {
        this.callState = 'ringing';
        this.callParty = caller;
        this._q('gsm-btn-answer')?.classList.remove('hidden');
        if (statusLabel) statusLabel.textContent = `Incoming Call: ${caller}`;
        const dialDisplay = this._q('gsm-dialer-display');
        if (dialDisplay && caller) dialDisplay.textContent = caller;
      } else if (action === 'answer') {
        this.callState = 'active';
        this._q('gsm-btn-answer')?.classList.add('hidden');
        this._startCallTimer();
      } else if (action === 'hangup') {
        this.callState = 'idle';
        this.callParty = '';
        this._stopCallTimer();
        this._q('gsm-btn-answer')?.classList.add('hidden');
        if (statusLabel) statusLabel.textContent = 'Call Ended';
      }
    }

    _startCallTimer() {
      this._stopCallTimer();
      this.callSeconds = 0;
      const statusLabel = this._q('gsm-call-status-label');
      this.callTimer = setInterval(() => {
        this.callSeconds++;
        const mins = String(Math.floor(this.callSeconds / 60)).padStart(2, '0');
        const secs = String(this.callSeconds % 60).padStart(2, '0');
        if (statusLabel) statusLabel.textContent = `In Call (${mins}:${secs})`;
      }, 1000);
    }

    _stopCallTimer() {
      if (this.callTimer) {
        clearInterval(this.callTimer);
        this.callTimer = null;
      }
    }

    sendAT(cmd) {
      this.atHistory.push(cmd);
      this.atHistoryIdx = this.atHistory.length;
      this._appendTerminalLine(`> ${cmd}`, 'tx');

      let response = 'OK';
      if (this.targetInst?._atParser?.handleAT) {
        response = this.targetInst._atParser.handleAT(cmd);
      } else if (window.ArduinoLibs?.['GSM']?.runtime) {
        const parser = window.ArduinoLibs['GSM'].runtime({
          boardIndex: 0,
          _serialLog: () => {},
        });
        response = parser.handleAT(cmd);
      }

      if (response) {
        const lines = response.split('\r\n');
        lines.forEach((line) => {
          if (line.trim()) {
            const isErr = line.includes('ERROR');
            this._appendTerminalLine(line, isErr ? 'rx-err' : 'rx-ok');
          }
        });
      }
    }

    _appendTerminalLine(text, type) {
      const screen = this._q('gsm-terminal-screen');
      if (!screen) return;

      const line = document.createElement('div');
      line.className = `gsm-terminal-line gsm-term-${type}`;
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      line.innerHTML = `<span style="color:#475569;font-size:9.5px;">[${timeStr}]</span> ${this._escapeHtml(text)}`;

      screen.appendChild(line);
      screen.scrollTop = screen.scrollHeight;
    }

    _escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
  }

  GSMPhoneController._instances = [];
  GSMPhoneController._primary = null;

  // Export class and primary modal hub
  window.GSMPhoneController = GSMPhoneController;
  window.GSMPhoneModal = new GSMPhoneController({ isPrimary: true, slotIndex: 0 });
})();
