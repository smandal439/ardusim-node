/**
 * js/gsm-controller.js — Virtual Cellular Smartphone & GSM Controller
 *
 * Simulates a mobile smartphone interface running a cellular GSM/LTE/5G terminal & communicator.
 * Provides real-time bidirectional cellular interaction with GSM modules (SIM800L, EC25, SARA-R5):
 *   - SMS Messenger: View inbox/outbox, compose & send SMS, quick response templates.
 *   - Phone Dialer: Interactive numeric keypad, voice call status, call timer, incoming call simulation.
 *   - AT Command Terminal: Execute 40+ AT commands with history and quick preset dropdown.
 *   - SIM & Network Settings: Toggle SIM card presence, PIN lock, RSSI signal slider, Carrier operator.
 *   - Draggable phone chassis with floating minimizable widget pill.
 */

'use strict';

(function () {
  class GSMPhoneController {
    constructor() {
      this.targetInst = null;
      this.activeTab = 'sms'; // 'sms' | 'dialer' | 'terminal' | 'settings'
      this.isOpen = false;
      this.isMinimized = false;
      this.dialNumber = '';
      this.callState = 'idle'; // 'idle' | 'calling' | 'ringing' | 'active'
      this.callTimer = null;
      this.callSeconds = 0;
      this.atHistory = [];
      this.atHistoryIdx = -1;

      this.wrapperEl = null;
      this.pillEl = null;

      if (typeof document !== 'undefined') {
        this._initDOM();
        this._bindEvents();
        this._startClock();
      }
    }

    _initDOM() {
      if (document.getElementById('gsm-phone-wrapper')) {
        this.wrapperEl = document.getElementById('gsm-phone-wrapper');
        this.pillEl = document.getElementById('gsm-phone-pill');
        return;
      }

      // 1. Minimized floating pill
      const pill = document.createElement('div');
      pill.id = 'gsm-phone-pill';
      pill.className = 'gsm-phone-pill hidden';
      pill.innerHTML = `
        <span>📱</span>
        <span id="gsm-pill-status">Cellular · Ready</span>
      `;
      document.body.appendChild(pill);
      this.pillEl = pill;

      // 2. Main phone chassis
      const phone = document.createElement('div');
      phone.id = 'gsm-phone-wrapper';
      phone.className = 'gsm-phone-wrapper hidden';
      phone.setAttribute('role', 'dialog');
      phone.setAttribute('aria-label', 'Virtual Cellular Smartphone Controller');

      phone.innerHTML = `
        <!-- Notch / Drag Handle -->
        <div class="gsm-phone-notch-bar" id="gsm-phone-drag-handle">
          <div class="gsm-phone-camera"></div>
          <div class="gsm-phone-speaker"></div>
        </div>

        <!-- Phone Status Bar -->
        <div class="gsm-phone-status-bar">
          <div class="gsm-phone-status-left">
            <span id="gsm-phone-clock">12:00</span>
            <span id="gsm-phone-carrier" style="font-weight:bold;color:#f1f5f9;">ArduSim</span>
            <span class="gsm-tech-badge" id="gsm-phone-tech">2G</span>
          </div>
          <div class="gsm-phone-status-right">
            <span class="gsm-signal-bars" id="gsm-phone-signal" title="Signal Strength">▮▮▮▮▯</span>
            <span style="font-size:10px;">📶</span>
            <span id="gsm-phone-bat" style="font-size:10px;">🔋 85%</span>
          </div>
        </div>

        <!-- App Header Bar -->
        <div class="gsm-phone-app-header">
          <div class="gsm-phone-app-title">
            <span>📡</span>
            <span id="gsm-app-title-text">Cellular Controller</span>
          </div>
          <div class="gsm-phone-actions">
            <button class="gsm-phone-icon-btn" id="gsm-btn-minimize" title="Minimize phone (—)">—</button>
            <button class="gsm-phone-icon-btn" id="gsm-btn-close" title="Close phone (✕)">✕</button>
          </div>
        </div>

        <!-- Target Module Strip -->
        <div class="gsm-phone-device-strip">
          <div class="gsm-phone-device-info">
            <span class="gsm-phone-device-name" id="gsm-device-name">GSM 2G (SIM800L)</span>
            <span class="gsm-phone-device-status">
              <span class="gsm-phone-status-dot" id="gsm-status-dot"></span>
              <span id="gsm-status-text">Registered · Online</span>
            </span>
          </div>
          <div style="font-size:10px;color:#94a3b8;" id="gsm-my-number">+1234567890</div>
        </div>

        <!-- Scrollable Content Pane -->
        <div class="gsm-phone-content">
          <!-- TAB 1: SMS MESSENGER -->
          <div class="gsm-tab-pane" id="gsm-pane-sms">
            <div class="gsm-sms-list" id="gsm-sms-list">
              <div class="gsm-sms-empty">No messages yet. Send an SMS below or trigger a simulation.</div>
            </div>

            <div class="gsm-sms-composer">
              <div class="gsm-input-row">
                <input type="text" class="gsm-input" id="gsm-sms-to" placeholder="To: +1234567891" style="flex:1;" />
                <button class="gsm-pill-btn" id="gsm-btn-sim-in-sms" title="Deliver simulated incoming SMS">📥 Sim In</button>
              </div>
              <textarea class="gsm-input gsm-textarea" id="gsm-sms-body" placeholder="Type SMS message..."></textarea>
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span style="font-size:9.5px;color:#64748b;" id="gsm-sms-charcount">0 / 160 chars</span>
                <button class="gsm-btn-primary" id="gsm-btn-send-sms">✉️ Send SMS</button>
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
          <div class="gsm-tab-pane hidden" id="gsm-pane-dialer">
            <div class="gsm-dialer-screen">
              <div class="gsm-dialer-status" id="gsm-call-status-label">Ready to call</div>
              <div class="gsm-dialer-number" id="gsm-dialer-display"></div>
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
              <button class="gsm-action-circle-btn call" id="gsm-btn-call" title="Call">📞</button>
              <button class="gsm-action-circle-btn hangup" id="gsm-btn-hangup" title="Hang Up">🛑</button>
              <button class="gsm-pill-btn" id="gsm-btn-sim-in-call" style="align-self:center;" title="Simulate incoming ring">📲 Sim Ring</button>
            </div>
          </div>

          <!-- TAB 3: AT COMMAND CONSOLE -->
          <div class="gsm-tab-pane hidden" id="gsm-pane-terminal">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <select class="gsm-input" id="gsm-select-at-preset" style="padding:3px 6px;font-size:10.5px;max-width:210px;">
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
              <button class="gsm-pill-btn" id="gsm-btn-clear-term" title="Clear console">Clear</button>
            </div>

            <div class="gsm-terminal-screen" id="gsm-terminal-screen">
              <div class="gsm-terminal-line" style="color:#64748b;">// Cellular UART AT Terminal Ready</div>
            </div>

            <div class="gsm-terminal-footer">
              <div class="gsm-input-row">
                <input type="text" class="gsm-input" id="gsm-term-input" placeholder="Type AT command (e.g. AT+CSQ)..." style="flex:1;font-family:monospace;" />
                <button class="gsm-btn-primary" id="gsm-btn-send-at">Send</button>
              </div>
            </div>
          </div>

          <!-- TAB 4: SIM & NETWORK SETTINGS -->
          <div class="gsm-tab-pane hidden" id="gsm-pane-settings">
            <div class="gsm-settings-list">
              <div class="gsm-setting-group">
                <span class="gsm-setting-title">SIM Card Configuration</span>
                <div class="gsm-setting-row">
                  <span>SIM Card Present</span>
                  <label class="gsm-switch">
                    <input type="checkbox" id="gsm-set-sim-inserted" checked />
                    <span class="gsm-slider-toggle"></span>
                  </label>
                </div>
                <div class="gsm-setting-row">
                  <span>SIM PIN Lock</span>
                  <input type="text" class="gsm-input" id="gsm-set-sim-pin" placeholder="None or 1234" style="width:110px;" />
                </div>
                <div class="gsm-setting-row">
                  <span>My Phone Number</span>
                  <input type="text" class="gsm-input" id="gsm-set-sim-number" value="+1234567890" style="width:130px;" />
                </div>
              </div>

              <div class="gsm-setting-group">
                <span class="gsm-setting-title">Radio & Network</span>
                <div class="gsm-setting-row">
                  <span>Registration</span>
                  <select class="gsm-input" id="gsm-set-net-state" style="width:140px;">
                    <option value="home">Home (Registered)</option>
                    <option value="roaming">Roaming</option>
                    <option value="searching">Searching...</option>
                    <option value="denied">Registration Denied</option>
                    <option value="unregistered">Unregistered</option>
                  </select>
                </div>
                <div class="gsm-setting-row">
                  <span>Network Carrier</span>
                  <input type="text" class="gsm-input" id="gsm-set-operator" value="Home Network" style="width:130px;" />
                </div>
                <div class="gsm-setting-row">
                  <span>APN Gateway</span>
                  <input type="text" class="gsm-input" id="gsm-set-apn" value="internet" style="width:130px;" />
                </div>
                <div class="gsm-setting-row" style="flex-direction:column;align-items:flex-start;gap:4px;">
                  <div style="display:flex;justify-content:space-between;width:100%;">
                    <span>Signal Strength (CSQ)</span>
                    <span id="gsm-csq-val-display" style="color:#e67e22;font-weight:bold;">24 (Good, -65 dBm)</span>
                  </div>
                  <input type="range" id="gsm-set-csq" min="0" max="31" value="24" style="width:100%;accent-color:#e67e22;" />
                </div>
              </div>

              <div class="gsm-setting-group">
                <span class="gsm-setting-title">Quick USSD Service</span>
                <div style="display:flex;gap:6px;">
                  <button class="gsm-pill-btn" id="gsm-btn-ussd-100" style="flex:1;">Balance (*100#)</button>
                  <button class="gsm-pill-btn" id="gsm-btn-ussd-101" style="flex:1;">Data (*101#)</button>
                  <button class="gsm-pill-btn" id="gsm-btn-ussd-102" style="flex:1;">Info (*102#)</button>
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

      // Close & Minimize
      document.getElementById('gsm-btn-close')?.addEventListener('click', () => this.close());
      document.getElementById('gsm-btn-minimize')?.addEventListener('click', () => this.minimize());
      this.pillEl?.addEventListener('click', () => this.restore());

      // Draggable handle
      this._makeDraggable(document.getElementById('gsm-phone-drag-handle'), this.wrapperEl);

      // Tab switching
      const tabBtns = this.wrapperEl.querySelectorAll('.gsm-phone-tab-btn');
      tabBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          tabBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const tabName = btn.dataset.tab;
          this.activeTab = tabName;

          const panes = this.wrapperEl.querySelectorAll('.gsm-tab-pane');
          panes.forEach((p) => p.classList.add('hidden'));
          const targetPane = document.getElementById(`gsm-pane-${tabName}`);
          if (targetPane) targetPane.classList.remove('hidden');
        });
      });

      // SMS Composer
      const smsBody = document.getElementById('gsm-sms-body');
      const charCount = document.getElementById('gsm-sms-charcount');
      smsBody?.addEventListener('input', () => {
        if (charCount) charCount.textContent = `${smsBody.value.length} / 160 chars`;
      });

      document.getElementById('gsm-btn-send-sms')?.addEventListener('click', () => {
        const to = document.getElementById('gsm-sms-to')?.value.trim();
        const text = smsBody?.value.trim();
        if (to && text) {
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
      document.getElementById('gsm-btn-sim-in-sms')?.addEventListener('click', () => {
        const text = prompt('Enter incoming SMS text:', 'Sensor threshold warning: Temp = 45.2C');
        if (text) {
          const from = prompt('From phone number:', '+1987654321') || '+1987654321';
          this.simulateIncomingSMS(from, text);
        }
      });

      // Dialer Buttons
      const dialDisplay = document.getElementById('gsm-dialer-display');
      this.wrapperEl.querySelectorAll('.gsm-dial-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.dialNumber += btn.dataset.digit;
          if (dialDisplay) dialDisplay.textContent = this.dialNumber;
        });
      });

      // Call & Hangup
      document.getElementById('gsm-btn-call')?.addEventListener('click', () => {
        if (this.dialNumber) {
          this.makeCall(this.dialNumber);
        }
      });

      document.getElementById('gsm-btn-hangup')?.addEventListener('click', () => {
        this.hangup();
      });

      document.getElementById('gsm-btn-sim-in-call')?.addEventListener('click', () => {
        const caller = prompt('Simulate Incoming Call From:', '+1987654321') || '+1987654321';
        this.simulateIncomingCall(caller);
      });

      // AT Console
      const atInput = document.getElementById('gsm-term-input');
      const atPreset = document.getElementById('gsm-select-at-preset');

      atPreset?.addEventListener('change', () => {
        if (atPreset.value && atInput) {
          atInput.value = atPreset.value;
          atInput.focus();
        }
      });

      document.getElementById('gsm-btn-send-at')?.addEventListener('click', () => {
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

      document.getElementById('gsm-btn-clear-term')?.addEventListener('click', () => {
        const screen = document.getElementById('gsm-terminal-screen');
        if (screen) screen.innerHTML = '<div class="gsm-terminal-line" style="color:#64748b;">// Console Cleared</div>';
      });

      // Settings synchronization
      const simInsertedCb = document.getElementById('gsm-set-sim-inserted');
      simInsertedCb?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.simInserted = simInsertedCb.checked;
          if (this.targetInst.props) this.targetInst.props.simInserted = simInsertedCb.checked;
          this._syncSettingsUI();
          if (window.CircuitCanvas) window.CircuitCanvas.requestRender();
        }
      });

      const simPinInp = document.getElementById('gsm-set-sim-pin');
      simPinInp?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.simPin = simPinInp.value.trim();
          if (this.targetInst.props) this.targetInst.props.simPin = simPinInp.value.trim();
        }
      });

      const simNumInp = document.getElementById('gsm-set-sim-number');
      simNumInp?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.simNumber = simNumInp.value.trim();
          if (this.targetInst.props) this.targetInst.props.simNumber = simNumInp.value.trim();
          const myNumEl = document.getElementById('gsm-my-number');
          if (myNumEl) myNumEl.textContent = simNumInp.value.trim();
        }
      });

      const netStateSel = document.getElementById('gsm-set-net-state');
      netStateSel?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.networkState = netStateSel.value;
          if (this.targetInst.props) this.targetInst.props.networkState = netStateSel.value;
          this._syncSettingsUI();
        }
      });

      const operatorInp = document.getElementById('gsm-set-operator');
      operatorInp?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.operator = operatorInp.value.trim();
          if (this.targetInst.props) this.targetInst.props.operator = operatorInp.value.trim();
          const carr = document.getElementById('gsm-phone-carrier');
          if (carr) carr.textContent = operatorInp.value.trim();
        }
      });

      const apnInp = document.getElementById('gsm-set-apn');
      apnInp?.addEventListener('change', () => {
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.apn = apnInp.value.trim();
          if (this.targetInst.props) this.targetInst.props.apn = apnInp.value.trim();
        }
      });

      const csqSlider = document.getElementById('gsm-set-csq');
      const csqDisp = document.getElementById('gsm-csq-val-display');
      csqSlider?.addEventListener('input', () => {
        const val = Number(csqSlider.value);
        const dBm = -113 + val * 2;
        const quality = val >= 20 ? 'Excellent' : val >= 15 ? 'Good' : val >= 10 ? 'Fair' : 'Poor';
        if (csqDisp) csqDisp.textContent = `${val} (${quality}, ${dBm} dBm)`;
        if (this.targetInst) {
          this.targetInst.runtimeState = this.targetInst.runtimeState || {};
          this.targetInst.runtimeState.signalStrength = val;
          if (this.targetInst.props) this.targetInst.props.signalStrength = val;
          const sigEl = document.getElementById('gsm-phone-signal');
          const bars = Math.min(5, Math.max(0, Math.round(val / 6)));
          if (sigEl) sigEl.textContent = '▮'.repeat(bars) + '▯'.repeat(5 - bars);
          if (window.CircuitCanvas) window.CircuitCanvas.requestRender();
        }
      });

      // Quick USSD buttons
      document.getElementById('gsm-btn-ussd-100')?.addEventListener('click', () => {
        this.sendAT('AT+CUSD=1,"*100#"');
      });
      document.getElementById('gsm-btn-ussd-101')?.addEventListener('click', () => {
        this.sendAT('AT+CUSD=1,"*101#"');
      });
      document.getElementById('gsm-btn-ussd-102')?.addEventListener('click', () => {
        this.sendAT('AT+CUSD=1,"*102#"');
      });
    }

    _startClock() {
      const clockEl = document.getElementById('gsm-phone-clock');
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
        el.style.left = `${Math.max(10, Math.min(window.innerWidth - 360, origX + dx))}px`;
        el.style.top = `${Math.max(10, Math.min(window.innerHeight - 620, origY + dy))}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
      };

      const onMouseUp = () => {
        isDragging = false;
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };
    }

    open(inst) {
      this.targetInst = inst || this._findAnyGSMInst();
      this.isOpen = true;
      this.isMinimized = false;
      this.wrapperEl?.classList.remove('hidden');
      this.pillEl?.classList.add('hidden');
      this._syncSettingsUI();
    }

    close() {
      this.isOpen = false;
      this.wrapperEl?.classList.add('hidden');
      this.pillEl?.classList.add('hidden');
    }

    minimize() {
      this.isMinimized = true;
      this.wrapperEl?.classList.add('hidden');
      this.pillEl?.classList.remove('hidden');
      const op = this.targetInst?.runtimeState?.operator || this.targetInst?.props?.operator || 'Cellular';
      const pillStatus = document.getElementById('gsm-pill-status');
      if (pillStatus) pillStatus.textContent = `${op} · Online`;
    }

    restore() {
      this.isMinimized = false;
      this.pillEl?.classList.add('hidden');
      this.wrapperEl?.classList.remove('hidden');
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

      const nameEl = document.getElementById('gsm-device-name');
      const techEl = document.getElementById('gsm-phone-tech');
      const carrierEl = document.getElementById('gsm-phone-carrier');
      const myNumEl = document.getElementById('gsm-my-number');
      const sigEl = document.getElementById('gsm-phone-signal');

      const tech = this.targetInst.type === 'gsm_module_5g' ? '5G' : this.targetInst.type === 'gsm_module_4g' ? '4G' : '2G';
      if (nameEl) nameEl.textContent = this.targetInst.name || `GSM ${tech} Module`;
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
      const simInsertedCb = document.getElementById('gsm-set-sim-inserted');
      if (simInsertedCb) simInsertedCb.checked = simInserted;

      const simNumInp = document.getElementById('gsm-set-sim-number');
      if (simNumInp) simNumInp.value = simNum;

      const operatorInp = document.getElementById('gsm-set-operator');
      if (operatorInp) operatorInp.value = operator;

      const csqSlider = document.getElementById('gsm-set-csq');
      if (csqSlider) csqSlider.value = csq;
    }

    sendSMS(to, text) {
      const senderNum = this.targetInst?.runtimeState?.simNumber || this.targetInst?.props?.simNumber || '+1234567890';
      this._appendSMSBubble(text, 'outgoing', to);

      if (window._gsmBus?.deliverSMS) {
        const id = this.targetInst ? this.targetInst.id : 'controller';
        window._gsmBus.deliverSMS(id, to, text, senderNum);
      }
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
      const list = document.getElementById('gsm-sms-list');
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
      const statusLabel = document.getElementById('gsm-call-status-label');
      if (statusLabel) statusLabel.textContent = `Calling ${number}...`;
      this.callState = 'calling';

      const callerId = this.targetInst?.runtimeState?.simNumber || '+1234567890';
      if (window._gsmBus?.deliverVoice) {
        window._gsmBus.deliverVoice(this.targetInst ? this.targetInst.id : 'controller', number, 'call', callerId);
      }

      setTimeout(() => {
        if (this.callState === 'calling') {
          this.callState = 'active';
          if (statusLabel) statusLabel.textContent = `Connected (${number})`;
          this._startCallTimer();
        }
      }, 1500);
    }

    hangup() {
      this.callState = 'idle';
      this._stopCallTimer();
      const statusLabel = document.getElementById('gsm-call-status-label');
      if (statusLabel) statusLabel.textContent = 'Call Ended';
      setTimeout(() => {
        if (this.callState === 'idle' && statusLabel) statusLabel.textContent = 'Ready to call';
      }, 2000);

      if (window._gsmBus?.deliverVoice) {
        window._gsmBus.deliverVoice(this.targetInst ? this.targetInst.id : 'controller', this.dialNumber, 'hangup');
      }
    }

    simulateIncomingCall(caller) {
      this.callState = 'ringing';
      const statusLabel = document.getElementById('gsm-call-status-label');
      if (statusLabel) statusLabel.textContent = `Incoming Call From: ${caller}`;
      const dialDisplay = document.getElementById('gsm-dialer-display');
      if (dialDisplay) dialDisplay.textContent = caller;

      if (window._gsmBus?.deliverVoice) {
        const dest = this.targetInst?.runtimeState?.simNumber || '+1234567890';
        window._gsmBus.deliverVoice('simulated_caller', dest, 'call', caller);
      }
    }

    onVoiceEvent(action, caller) {
      const statusLabel = document.getElementById('gsm-call-status-label');
      if (action === 'call') {
        if (statusLabel) statusLabel.textContent = `Incoming Call: ${caller}`;
      } else if (action === 'hangup') {
        this.callState = 'idle';
        this._stopCallTimer();
        if (statusLabel) statusLabel.textContent = 'Call Ended';
      }
    }

    _startCallTimer() {
      this._stopCallTimer();
      this.callSeconds = 0;
      const statusLabel = document.getElementById('gsm-call-status-label');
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
      const screen = document.getElementById('gsm-terminal-screen');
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

  // Export singleton instance
  window.GSMPhoneController = GSMPhoneController;
  window.GSMPhoneModal = new GSMPhoneController();
})();
