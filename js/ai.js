/* ══════════════════════════════════════════════════════════════════
   ai.js — ArduSim Free AI Assistant (Zero-Config via Puter.js)
   ══════════════════════════════════════════════════════════════════ */

'use strict';

class ArduSimAI {
  constructor() {
    this.provider = 'puter'; // Default zero-config free AI ('puter' | 'openai' | 'gemini' | 'ollama')
    this.model = 'gpt-4o-mini';
    this.apiKey = '';
    this.endpoint = '';
    this.messages = [];
    this.isOpen = false;
    this.isGenerating = false;
    this._forceCircuitBuildMode = false;
    this._loadProviderSettings();
    this._initElements();
    this._bindEvents();
  }

  _loadProviderSettings() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('ardusim_ai_settings_v1') : null;
      if (!raw) return;
      const cfg = JSON.parse(raw);
      if (cfg && typeof cfg === 'object') {
        if (['puter', 'openai', 'gemini', 'ollama'].includes(cfg.provider)) this.provider = cfg.provider;
        if (typeof cfg.model === 'string' && cfg.model.trim()) this.model = cfg.model.trim();
        if (typeof cfg.apiKey === 'string') this.apiKey = cfg.apiKey;
        if (typeof cfg.endpoint === 'string') this.endpoint = cfg.endpoint.trim();
      }
    } catch (_) {}
  }

  setProviderConfig({ provider, model, apiKey, endpoint } = {}) {
    if (['puter', 'openai', 'gemini', 'ollama'].includes(provider)) this.provider = provider;
    if (typeof model === 'string' && model.trim()) this.model = model.trim();
    if (typeof apiKey === 'string') this.apiKey = apiKey.trim();
    if (typeof endpoint === 'string') this.endpoint = endpoint.trim();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('ardusim_ai_settings_v1', JSON.stringify({
          provider: this.provider,
          model: this.model,
          apiKey: this.apiKey,
          endpoint: this.endpoint,
        }));
      }
    } catch (_) {}
    this._syncProviderUI();
  }

  _syncProviderUI() {
    if (this.providerSelect) this.providerSelect.value = this.provider;
    if (this.modelInput) this.modelInput.value = this.model;
    if (this.apiKeyInput) this.apiKeyInput.value = this.apiKey;
    if (this.endpointInput) this.endpointInput.value = this.endpoint;
    const needsKey = this.provider === 'openai' || this.provider === 'gemini';
    const needsEndpoint = this.provider === 'openai' || this.provider === 'ollama';
    if (this.apiKeyWrap) this.apiKeyWrap.classList.toggle('hidden', !needsKey);
    if (this.endpointWrap) this.endpointWrap.classList.toggle('hidden', !needsEndpoint);
    if (this.providerBadge) {
      const labels = {
        puter: 'Free AI • Zero-Config',
        openai: `OpenAI • ${this.model}`,
        gemini: `Gemini • ${this.model}`,
        ollama: `Ollama • ${this.model}`,
      };
      this.providerBadge.innerHTML = `<span class="ai-status-dot"></span> ${this._escapeHtml(labels[this.provider] || labels.puter)}`;
    }
  }

  _initElements() {
    this.modal = document.getElementById('modal-ai');
    this.chatContainer = document.getElementById('ai-chat-messages');
    this.userInput = document.getElementById('ai-user-input');
    this.sendBtn = document.getElementById('btn-ai-send');
    this.clearBtn = document.getElementById('btn-ai-clear');
    this.chipsBar = document.getElementById('ai-chips-bar');
    this.openBtn = document.getElementById('btn-ai-assistant');
    this.settingsBtn = document.getElementById('btn-ai-settings');
    this.settingsPanel = document.getElementById('ai-settings-panel');
    this.providerSelect = document.getElementById('ai-provider-select');
    this.modelInput = document.getElementById('ai-model-input');
    this.endpointInput = document.getElementById('ai-endpoint-input');
    this.endpointWrap = document.getElementById('ai-endpoint-wrap');
    this.apiKeyInput = document.getElementById('ai-apikey-input');
    this.apiKeyWrap = document.getElementById('ai-apikey-wrap');
    this.saveSettingsBtn = document.getElementById('btn-ai-settings-save');
    this.providerBadge = document.getElementById('ai-provider-badge');
    this._syncProviderUI();
  }

  _bindEvents() {
    // Navbar button
    this.openBtn?.addEventListener('click', () => this.open());

    // Send button
    this.sendBtn?.addEventListener('click', () => this.sendMessage());

    // Clear chat
    this.clearBtn?.addEventListener('click', () => this.clearChat());

    // Provider settings toggle & save
    this.settingsBtn?.addEventListener('click', () => {
      this.settingsPanel?.classList.toggle('hidden');
      this._syncProviderUI();
    });
    this.providerSelect?.addEventListener('change', () => {
      const p = this.providerSelect.value;
      const defaultModels = {
        puter: 'gpt-4o-mini',
        openai: 'gpt-4o-mini',
        gemini: 'gemini-2.5-flash',
        ollama: 'llama3.1',
      };
      if (this.modelInput) this.modelInput.value = defaultModels[p] || 'gpt-4o-mini';
      if (this.endpointInput && p === 'ollama' && !this.endpointInput.value) {
        this.endpointInput.value = 'http://localhost:11434';
      }
      const needsKey = p === 'openai' || p === 'gemini';
      const needsEndpoint = p === 'openai' || p === 'ollama';
      this.apiKeyWrap?.classList.toggle('hidden', !needsKey);
      this.endpointWrap?.classList.toggle('hidden', !needsEndpoint);
    });
    this.saveSettingsBtn?.addEventListener('click', () => {
      this.setProviderConfig({
        provider: this.providerSelect?.value,
        model: this.modelInput?.value,
        apiKey: this.apiKeyInput?.value,
        endpoint: this.endpointInput?.value,
      });
      this.settingsPanel?.classList.add('hidden');
      window.App?.showToast?.(`AI provider set to ${this.provider} (${this.model})`, 'success');
    });

    // Enter to send (Shift+Enter for newline)
    this.userInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.sendMessage();
      }
    });

    // Auto-resize textarea
    this.userInput?.addEventListener('input', () => {
      if (!this.userInput) return;
      this.userInput.style.height = 'auto';
      this.userInput.style.height = Math.min(this.userInput.scrollHeight, 120) + 'px';
    });

    // Suggestion chips
    this.chipsBar?.addEventListener('click', (e) => {
      const chip = e.target.closest('.ai-chip');
      if (!chip) return;
      const promptType = chip.dataset.aiPrompt;
      this.handleChipPrompt(promptType);
    });

    // Global keyboard shortcut: Ctrl+I or Cmd+I
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && (e.key === 'i' || e.key === 'I')) {
          const target = e.target;
          const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.classList?.contains('inputarea'));
          if (!isInput || target === this.userInput) {
            e.preventDefault();
            this.toggle();
          }
        }
      });
    }
  }

  open() {
    if (!window.App) return;
    window.App._showModal('modal-ai');
    this.isOpen = true;
    setTimeout(() => {
      this.userInput?.focus();
      this.scrollToBottom();
    }, 100);
  }

  close() {
    if (window.App) {
      window.App._closeModal();
    }
    this.isOpen = false;
  }

  toggle() {
    if (this.isOpen && this.modal?.classList.contains('active')) {
      this.close();
    } else {
      this.open();
    }
  }

  clearChat() {
    this.messages = [];
    if (this.chatContainer) {
      this.chatContainer.innerHTML = `
        <div class="ai-message ai-msg-bot">
          <div class="ai-msg-avatar">🤖</div>
          <div class="ai-msg-bubble">
            <p>Chat cleared! How can I help you with your Arduino circuit or sketch today?</p>
          </div>
        </div>
      `;
    }
  }

  getCircuitContext() {
    let board = 'Arduino Uno';
    if (window.App?.board) {
      board = window.App.board;
    } else if (typeof document !== 'undefined' && document.getElementById('board-select')) {
      board = document.getElementById('board-select').value || board;
    }

    let componentsList = [];
    if (window.App?.canvas?.components) {
      componentsList = window.App.canvas.components.map(c => {
        const label = c.props?.label || c.name || c.type;
        return `${c.type} ("${label}")`;
      });
    }

    let wiresCount = window.App?.canvas?.wires?.length || 0;

    let sketchCode = '';
    if (window.App?.editor) {
      sketchCode = window.App.editor.getCode() || '';
    }

    let lastError = '';
    if (window.OutputPanel && window.OutputPanel._allLines) {
      const errs = window.OutputPanel._allLines.filter(l => l.type === 'error');
      if (errs.length > 0) {
        lastError = errs[errs.length - 1].text;
      }
    }

    return {
      board,
      components: componentsList,
      wiresCount,
      code: sketchCode,
      lastError
    };
  }

  getAvailableComponentCatalog({ includePins = false } = {}) {
    const defs = window.ArduinoComponents?.COMPONENT_DEFS || null;
    const catalog = Array.isArray(window.ArduinoComponents?.COMPONENT_CATALOG)
      ? window.ArduinoComponents.COMPONENT_CATALOG
      : null;

    const formatEntry = (id) => {
      const def = defs?.[id];
      const name = def?.name || id;
      let pins = null;
      if (includePins) {
        if (id === 'breadboard' || id === 'breadboard_small') {
          pins = ['breadboard_tie_points'];
        } else if (Array.isArray(def?.pins)) {
          pins = def.pins.map(p => p.id);
        } else {
          pins = this._getDefaultCatalogPins()[id] || [];
        }
      }
      return includePins ? { id, name, pins } : { id, name };
    };

    if (catalog && defs) {
      const seen = new Set();
      const groups = [];
      for (const group of catalog) {
        const items = [];
        for (const id of (group.ids || [])) {
          if (!defs[id] || seen.has(id)) continue;
          seen.add(id);
          items.push(formatEntry(id));
        }
        if (group.dropdown?.variants) {
          for (const v of group.dropdown.variants) {
            if (!defs[v.id] || seen.has(v.id)) continue;
            seen.add(v.id);
            items.push(formatEntry(v.id));
          }
        }
        if (items.length > 0) {
          groups.push({ category: group.category || 'Other', items });
        }
      }
      // Include any extra defs not explicitly listed in COMPONENT_CATALOG
      const extra = [];
      for (const id of Object.keys(defs)) {
        if (!seen.has(id)) {
          seen.add(id);
          extra.push(formatEntry(id));
        }
      }
      if (extra.length > 0) groups.push({ category: 'More', items: extra });
      return groups;
    }

    // Fallback when running without canvas component scripts loaded
    const fallback = this._getDefaultCatalogPins();
    return [{
      category: 'Components',
      items: Object.keys(fallback).map(id => formatEntry(id)),
    }];
  }

  _formatCatalogForPrompt({ includePins = false } = {}) {
    const groups = this.getAvailableComponentCatalog({ includePins });
    return groups.map(g => {
      if (includePins) {
        const list = g.items.map(it => `${it.id}[${(it.pins || []).join(',')}]`).join('; ');
        return `- ${g.category}: ${list}`;
      }
      const list = g.items.map(it => it.name !== it.id ? `${it.id} (${it.name})` : it.id).join(', ');
      return `- ${g.category}: ${list}`;
    }).join('\n');
  }

  _buildSystemPrompt() {
    const ctx = this.getCircuitContext();
    const availableCatalog = this._formatCatalogForPrompt({ includePins: false });
    const basePrompt = `You are ArduSim AI, an expert embedded systems and Arduino assistant integrated into the ArduSim circuit simulator.

TARGET CIRCUIT CONTEXT:
- Board: ${ctx.board}
- Components placed: ${ctx.components.length > 0 ? ctx.components.join(', ') : 'None'}
- Total wires: ${ctx.wiresCount}
- Active Sketch code length: ${ctx.code.length} characters

AVAILABLE ARDUINO/SIMULATOR COMPONENT LIBRARY:
${availableCatalog}

GUIDELINES:
1. Provide concise, clean, working Arduino C++ code enclosed in \`\`\`cpp ... \`\`\` blocks.
2. Tailor pin numbers and libraries to the selected board (${ctx.board}) and placed components.
3. When fixing errors, point out the exact bug first, then provide the full updated sketch.
4. Only recommend components that exist in the available library list above.
5. Keep non-code explanations short, structured, and easy to read.`;

    const lastUserMsg = [...this.messages].reverse().find(m => m.role === 'user')?.content || '';
    if (this._forceCircuitBuildMode || this._isCircuitBuildIntent(lastUserMsg)) {
      return `${basePrompt}\n\n${this._buildCircuitSchemaPrompt()}`;
    }
    return basePrompt;
  }

  _isCircuitBuildIntent(text) {
    if (!text || typeof text !== 'string') return false;
    const t = text.trim();
    if (/^(please\s+)?(explain|optimize|fix|debug|review|what does|how should i wire)\b/i.test(t) &&
        !/\b(build|create|generate|design|make)\s+(a\s+|an\s+|me\s+)?(new\s+)?(full\s+)?circuit\b/i.test(t)) {
      return false;
    }
    return /\b(build|create|design|construct|generate|make|assemble)\b[\s\S]{0,50}\b(circuit|schematic|project|prototype|radar|alarm|traffic light|weather station|monitor|controller|robot|car|system|blink|sensor|oled|lcd|servo|buzzer)\b/i.test(t) ||
      /\bprompt[-\s]?to[-\s]?circuit\b/i.test(t) ||
      /\bwith\s+wiring\s+and\s+code\b/i.test(t);
  }

  _buildCircuitSchemaPrompt() {
    const detailedCatalog = this._formatCatalogForPrompt({ includePins: true });
    return `PROMPT-TO-CIRCUIT MODE:
The user wants you to design a COMPLETE ready-to-run ArduSim circuit AND sketch.
Respond with:
1. A brief 2-4 bullet summary of components and wiring connections.
2. One \`\`\`ardusim-circuit fenced JSON block using ONLY exact ArduSim component types and pin IDs from the live catalog below:
\`\`\`ardusim-circuit
{
  "board": "arduino_uno",
  "title": "Short Project Title",
  "components": [
    { "id": "board1", "type": "arduino_uno", "x": 140, "y": 140, "props": {} },
    { "id": "r1", "type": "resistor", "x": 420, "y": 140, "props": { "value": 220, "unit": "Ω" } },
    { "id": "led1", "type": "led", "x": 540, "y": 140, "props": {} }
  ],
  "wires": [
    { "from": { "instId": "board1", "pinId": "D13" }, "to": { "instId": "r1", "pinId": "p1" }, "color": "#ff8833" },
    { "from": { "instId": "r1", "pinId": "p2" }, "to": { "instId": "led1", "pinId": "anode" }, "color": "#e53935" },
    { "from": { "instId": "led1", "pinId": "cathode" }, "to": { "instId": "board1", "pinId": "GND1" }, "color": "#212121" }
  ]
}
\`\`\`
3. The complete matching sketch enclosed in \`\`\`cpp ... \`\`\` whose pin numbers exactly match the wired board pins.

LIVE ARDUINO/SIMULATOR COMPONENT CATALOG (type[exact,pin,ids]):
${detailedCatalog}

NOTES & RULES:
- ESP32 DevKit V1 hardware I2C uses D21 (SDA) and D22 (SCL); Arduino Uno hardware I2C uses A4/SDA and A5/SCL.
- Always include a series 220Ω resistor (\`resistor\`, p1/p2) when wiring LEDs (\`led\`, \`led_green\`, \`led_blue\`, etc.) to GPIO pins.
- Every wire MUST use exact existing component ids and exact pinId names shown in brackets above.
- Place board near (140, 140) and peripherals spaced cleanly at x >= 400 so nothing overlaps.`;
  }

  handleChipPrompt(type) {
    const ctx = this.getCircuitContext();
    switch (type) {
      case 'build-circuit': {
        const typed = this.userInput?.value?.trim();
        if (typed) {
          this.userInput.value = '';
          this.userInput.style.height = 'auto';
          this.buildCircuitFromPrompt(typed);
        } else {
          this._showBuildCircuitStarter();
        }
        break;
      }
      case 'fix-error':
        if (ctx.lastError) {
          this.openWithFixPrompt(ctx.lastError);
        } else {
          this.sendPrompt(`Please review my current Arduino sketch and check for any syntax errors or logic bugs:\n\`\`\`cpp\n${ctx.code || '// (Empty sketch)'}\n\`\`\``);
        }
        break;
      case 'explain-code':
        this.sendPrompt(`Please explain what this Arduino sketch does and how it interacts with the circuit:\n\`\`\`cpp\n${ctx.code || '// (Empty sketch)'}\n\`\`\``);
        break;
      case 'generate-sketch':
        this.sendPrompt(`Please write a clean, well-commented starter sketch for a ${ctx.board} using the components in this circuit.`);
        break;
      case 'optimize':
        this.sendPrompt(`Please optimize this Arduino sketch for better speed, lower RAM usage, and non-blocking timing (e.g. replacing delay() with millis()):\n\`\`\`cpp\n${ctx.code || '// (Empty sketch)'}\n\`\`\``);
        break;
      case 'wiring':
        this.sendPrompt(`How should I wire the placed components (${ctx.components.join(', ') || 'None placed yet'}) to the ${ctx.board}? Explain pins, power, and resistors needed.`);
        break;
    }
  }

  openWithFixPrompt(errorMessage) {
    this.open();
    const ctx = this.getCircuitContext();
    const prompt = `The compiler reported this error:\n"${errorMessage}"\n\nHere is my current sketch code:\n\`\`\`cpp\n${ctx.code || ''}\n\`\`\`\n\nPlease explain what went wrong and provide the corrected code.`;
    this.sendPrompt(prompt);
  }

  async buildCircuitFromPrompt(text) {
    if (!text || !text.trim() || this.isGenerating) return;
    this._forceCircuitBuildMode = true;
    try {
      await this.sendPrompt(text.trim());
    } finally {
      this._forceCircuitBuildMode = false;
    }
  }

  _showBuildCircuitStarter() {
    if (this.userInput) {
      this.userInput.placeholder = 'Describe circuit + behavior (e.g., "Build ESP32 ultrasonic sensor with OLED & buzzer")';
      this.userInput.focus();
    }
    if (!this.chatContainer) return;
    const msgDiv = document.createElement('div');
    msgDiv.className = 'ai-message ai-msg-bot';
    msgDiv.innerHTML = `
      <div class="ai-msg-avatar">🤖</div>
      <div class="ai-msg-bubble">
        <p><strong>✨ Prompt-to-Circuit AI</strong> — Describe what you want to build (board, sensors, displays, behavior) or pick a quick prompt below:</p>
        <div class="ai-builder-presets">
          <button type="button" class="ai-preset-btn" data-prompt="Build an Arduino Uno traffic light with red, yellow, and green LEDs (each with a 220 ohm resistor) controlled by a pushbutton.">🚦 Traffic Light + Button</button>
          <button type="button" class="ai-preset-btn" data-prompt="Build an ESP32 ultrasonic distance alarm using an HC-SR04 sensor, I2C OLED SSD1306 display, and buzzer that beeps faster when objects are closer than 25cm.">📏 Ultrasonic + OLED + Buzzer</button>
          <button type="button" class="ai-preset-btn" data-prompt="Build an Arduino Uno smart temperature and humidity monitor using a DHT11 sensor and a 16x2 I2C LCD display.">🌡️ Weather Station + LCD</button>
          <button type="button" class="ai-preset-btn" data-prompt="Build an Arduino Uno gas leak alarm with an MQ-2 gas sensor, red warning LED with 220 ohm resistor, and buzzer.">🔥 Gas Detector Alarm</button>
        </div>
      </div>
    `;
    msgDiv.querySelectorAll('.ai-preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const prompt = btn.dataset.prompt;
        if (prompt) this.buildCircuitFromPrompt(prompt);
      });
    });
    this.chatContainer.appendChild(msgDiv);
    this.scrollToBottom();
  }

  async sendPrompt(text) {
    if (!text || !text.trim() || this.isGenerating) return;
    this.appendMessage('user', text);
    if (this.userInput) this.userInput.value = '';

    await this._generateAIResponse(text);
  }

  async sendMessage() {
    if (!this.userInput) return;
    const text = this.userInput.value.trim();
    if (!text || this.isGenerating) return;
    this.userInput.value = '';
    this.userInput.style.height = 'auto';
    this.appendMessage('user', text);

    await this._generateAIResponse(text);
  }

  appendMessage(role, content) {
    if (!this.chatContainer) return;
    const isBot = role === 'assistant' || role === 'bot';
    const msgDiv = document.createElement('div');
    msgDiv.className = `ai-message ${isBot ? 'ai-msg-bot' : 'ai-msg-user'}`;

    const avatar = document.createElement('div');
    avatar.className = 'ai-msg-avatar';
    avatar.textContent = isBot ? '🤖' : '👤';

    const bubble = document.createElement('div');
    bubble.className = 'ai-msg-bubble';

    if (isBot) {
      bubble.innerHTML = this.renderMarkdown(content);
      this._attachCodeBlockActions(bubble);
    } else {
      bubble.textContent = content;
    }

    msgDiv.appendChild(avatar);
    msgDiv.appendChild(bubble);
    this.chatContainer.appendChild(msgDiv);
    this.scrollToBottom();

    this.messages.push({ role: isBot ? 'assistant' : 'user', content });
    return bubble;
  }

  appendTypingIndicator() {
    if (!this.chatContainer) return null;
    const msgDiv = document.createElement('div');
    msgDiv.className = 'ai-message ai-msg-bot ai-typing';
    msgDiv.id = 'ai-typing-indicator';
    msgDiv.innerHTML = `
      <div class="ai-msg-avatar">🤖</div>
      <div class="ai-msg-bubble">
        <span class="ai-dot"></span>
        <span class="ai-dot"></span>
        <span class="ai-dot"></span>
        <span class="ai-typing-text">AI is thinking…</span>
      </div>
    `;
    this.chatContainer.appendChild(msgDiv);
    this.scrollToBottom();
    return msgDiv;
  }

  removeTypingIndicator() {
    const el = document.getElementById('ai-typing-indicator');
    if (el) el.remove();
  }

  async _ensurePuter() {
    if (window.puter?.ai?.chat) return window.puter;
    return new Promise((resolve, reject) => {
      if (window.puter?.ai?.chat) return resolve(window.puter);
      if (typeof document === 'undefined') {
        return reject(new Error('Document not available'));
      }
      const script = document.createElement('script');
      script.src = 'https://js.puter.com/v2/';
      script.async = true;
      script.onload = () => {
        if (window.puter?.ai?.chat) {
          resolve(window.puter);
        } else {
          reject(new Error('Puter AI not available'));
        }
      };
      script.onerror = () => reject(new Error('Failed to load Puter.js SDK from CDN'));
      document.head.appendChild(script);
    });
  }

  async _callProvider(chatMessages) {
    if (this.provider === 'openai') {
      if (!this.apiKey) throw new Error('OpenAI API key is required. Click ⚙️ Provider to configure.');
      const base = (this.endpoint || 'https://api.openai.com/v1').replace(/\/+$/, '');
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({ model: this.model || 'gpt-4o-mini', messages: chatMessages }),
      });
      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const data = await res.json();
      return data?.choices?.[0]?.message?.content || '';
    }

    if (this.provider === 'gemini') {
      if (!this.apiKey) throw new Error('Gemini API key is required. Click ⚙️ Provider to configure.');
      const sysMsg = chatMessages.find(m => m.role === 'system')?.content || '';
      const contents = chatMessages
        .filter(m => m.role !== 'system')
        .map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(m.content || '') }],
        }));
      const modelId = encodeURIComponent(this.model || 'gemini-2.5-flash');
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: sysMsg ? { parts: [{ text: sysMsg }] } : undefined,
          contents,
        }),
      });
      if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
    }

    if (this.provider === 'ollama') {
      const base = (this.endpoint || 'http://localhost:11434').replace(/\/+$/, '');
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model || 'llama3.1', messages: chatMessages, stream: false }),
      });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const data = await res.json();
      return data?.message?.content || '';
    }

    const puter = await this._ensurePuter();
    const response = await puter.ai.chat(chatMessages, { model: this.model });
    if (typeof response === 'string') return response;
    if (response?.message?.content) {
      return typeof response.message.content === 'string'
        ? response.message.content
        : response.message.content.map(p => p.text || '').join('');
    }
    if (response?.text) return response.text;
    return JSON.stringify(response);
  }

  async _generateAIResponse(_promptText) {
    this.isGenerating = true;
    if (this.sendBtn) this.sendBtn.disabled = true;
    this.appendTypingIndicator();

    try {
      const systemPrompt = this._buildSystemPrompt();

      // Build conversation payload
      const chatMessages = [
        { role: 'system', content: systemPrompt },
        ...this.messages.slice(-8) // Send recent history for context
      ];

      const replyText = await this._callProvider(chatMessages);
      this.removeTypingIndicator();
      this.appendMessage('assistant', replyText);
    } catch (err) {
      this.removeTypingIndicator();
      console.warn('[ArduSim AI] Error generating response:', err);
      const errMsg = err?.message || 'Network error or service unavailable';
      this.appendMessage('assistant', `⚠️ **Could not connect to AI service (${this._escapeHtml(this.provider)}):** ${this._escapeHtml(errMsg)}\n\nCheck your provider settings, API key, or network connection.`);
    } finally {
      this.isGenerating = false;
      if (this.sendBtn) this.sendBtn.disabled = false;
    }
  }

  _getDefaultCatalogPins() {
    return {
      arduino_uno: ['SCL', 'SDA', 'AREF', 'GND_D', 'D13', 'D12', 'D11', 'D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1', 'D0', 'RST', '3V3', '5V', 'GND1', 'GND2', 'VIN', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', '5V2', 'GND3'],
      arduino_nano: ['D13', '3V3', 'REF', 'A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', '5V', 'RST1', 'GND1', 'VIN', 'TX0', 'RX0', 'RST2', 'GND2', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12'],
      esp32_devkit_v1: ['EN', 'VP', 'VN', 'D34', 'D35', 'D32', 'D33', 'D25', 'D26', 'D27', 'D14', 'D12', 'D13', 'GND1', 'VIN', 'D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'D17', 'D16', 'D4', 'D2', 'D15', 'GND2', '3V3'],
      esp32_s3: ['3V3', 'EN', 'D4', 'D5', 'D6', 'D7', 'D15', 'D16', 'D17', 'D18', 'D8', 'D9', 'D10', 'D11', '5V', 'GND1', 'GND2', 'D43', 'D44', 'D1', 'D2', 'D42', 'D41', 'D40', 'D39', 'D38', 'D37', 'D36', 'D35', 'D0', 'D48', 'GND3'],
      esp32_c3: ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', '5V', 'GND1', '3V3', 'D8', 'D9', 'D10', 'D20', 'D21'],
      esp32_cam: ['5V', 'GND1', 'D12', 'D13', 'D15', 'D14', 'D2', 'D4', '3V3', 'D16', 'D0', 'GND2', 'VCC', 'RX0', 'TX0', 'GND3'],
      stm32f746_disco: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'GND1', 'D7', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'D14', 'D15', 'VIN', '5V', '3V3', 'GND2', 'NRST', 'PB6', 'PB7', 'PA9', 'PA10', 'PI11'],
      pico2w: ['GP0', 'GP1', 'GND1', 'GP2', 'GP3', 'GP4', 'GP5', 'GND2', 'GP6', 'GP7', 'GP8', 'GP9', 'GND3', 'GP10', 'GP11', 'GP12', 'GP13', 'GND4', 'GP14', 'GP15', 'GP16', 'GP17', 'GND5', 'GP18', 'GP19', 'GP20', 'GP21', 'GND6', 'GP22', 'RUN', 'GP26', 'GP27', 'AGND', 'GP28', 'ADCREF', '3V3OUT', '3V3EN', 'GND7', 'VSYS', 'VBUS'],
      teensy41: ['GND1', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '3V3_1', '24', '25', '26', '27', '28', '29', '30', '31', '32', 'VIN', 'GND2', '3V3_2', '23', '22', '21', '20', '19', '18', '17', '16', '15', '14', '13', 'GND3', '41', '40', '39', '38', '37', '36', '35', '34', '33'],
      resistor: ['p1', 'p2'],
      capacitor: ['pos', 'neg'],
      inductor: ['p1', 'p2'],
      led: ['anode', 'cathode'],
      led_green: ['anode', 'cathode'],
      led_blue: ['anode', 'cathode'],
      led_yellow: ['anode', 'cathode'],
      led_orange: ['anode', 'cathode'],
      led_white: ['anode', 'cathode'],
      rgb_led: ['red', 'green', 'blue', 'gnd'],
      push_button: ['p1', 'p2', 'p3', 'p4'],
      potentiometer: ['vcc', 'wiper', 'gnd'],
      slide_switch: ['a', 'com', 'b'],
      buzzer: ['vcc', 'gnd'],
      lcd1602: ['gnd', 'vcc', 'vo', 'rs', 'rw', 'en', 'd4', 'd5', 'd6', 'd7'],
      lcd1602_i2c: ['gnd', 'vcc', 'sda', 'scl'],
      lcd2004_i2c: ['gnd', 'vcc', 'sda', 'scl'],
      oled_ssd1306: ['gnd', 'vcc', 'scl', 'sda'],
      neopixel: ['VCC', 'DOUT', 'GND'],
      neopixel_strip: ['VCC', 'DIN', 'GND', 'DOUT'],
      neopixel_ring: ['VCC', 'DIN', 'DOUT', 'GND'],
      tm1637: ['GND', 'VCC', 'DIO', 'CLK'],
      dht11: ['vcc', 'data', 'nc', 'gnd'],
      dht22: ['vcc', 'data', 'nc', 'gnd'],
      soil_moisture: ['vcc', 'gnd', 'aout', 'dout'],
      tds_sensor: ['vcc', 'gnd', 'aout'],
      sound_sensor: ['A0', 'GND', 'VCC', 'D0'],
      tcs34725: ['VIN', 'GND', 'SCL', 'SDA', 'LED'],
      hall_sensor: ['GND', 'VCC', 'DO'],
      ttp223_touch: ['VCC', 'SIG', 'GND'],
      acs712: ['IP+', 'IP-', 'VCC', 'OUT', 'GND'],
      vibration_sensor: ['DO', 'GND', 'VCC'],
      mpu9250: ['VCC', 'GND', 'SCL', 'SDA', 'INT'],
      ds18b20: ['gnd', 'data', 'vcc'],
      hcsr04: ['vcc', 'trig', 'echo', 'gnd'],
      ldr: ['vcc', 'a', 'gnd'],
      pir: ['vcc', 'out', 'gnd'],
      lm35_sensor: ['VCC', 'OUT', 'GND'],
      mpu6050: ['VCC', 'GND', 'SCL', 'SDA'],
      bme280: ['VCC', 'GND', 'SCL', 'SDA'],
      bh1750: ['VCC', 'GND', 'SCL', 'SDA'],
      mq2_gas: ['VCC', 'GND', 'D0', 'A0'],
      mq135_gas: ['VCC', 'GND', 'D0', 'A0'],
      servo: ['signal', 'vcc', 'gnd'],
      relay: ['vcc', 'gnd', 'sig', 'com', 'no', 'nc'],
      dc_motor: ['in', 'gnd'],
      dc_water_pump: ['in', 'gnd'],
      solenoid_valve: ['pos', 'neg'],
      l298n: ['IN1', 'IN2', 'IN3', 'GND', 'IN4', 'ENA', 'ENB', 'OUT1', 'OUT2', 'VS', 'OUT3', 'OUT4'],
      sd_card: ['CS', 'SCK', 'MOSI', 'MISO', 'VCC', 'GND'],
      tea5767: ['L_OUT', 'R_OUT', 'ANT', 'VCC', 'GND', 'SDA', 'SCL'],
      fm_transmitter: ['L_IN', 'R_IN', 'ANT', 'VCC', 'GND', 'SDA', 'SCL', 'RST'],
      wifi_module: [],
    };
  }

  _getValidPinIds(compType) {
    const liveDef = window.ArduinoComponents?.COMPONENT_DEFS?.[compType];
    if (liveDef && Array.isArray(liveDef.pins)) {
      return liveDef.pins.map(p => p.id);
    }
    const fallback = this._getDefaultCatalogPins();
    return Array.isArray(fallback[compType]) ? fallback[compType] : null;
  }

  _resolveComponentType(rawType) {
    const raw = String(rawType || '').trim();
    const key = raw.toLowerCase().replace(/[\s-]+/g, '_');
    const aliases = {
      uno: 'arduino_uno',
      arduino: 'arduino_uno',
      arduino_uno_r3: 'arduino_uno',
      nano: 'arduino_nano',
      arduino_nano_r3: 'arduino_nano',
      esp32: 'esp32_devkit_v1',
      esp32_devkit: 'esp32_devkit_v1',
      esp32_s3_devkitc: 'esp32_s3',
      esp32_c3_supermini: 'esp32_c3',
      pico: 'pico2w',
      raspberry_pi_pico: 'pico2w',
      raspberry_pi_pico_2_w: 'pico2w',
      led_red: 'led',
      red_led: 'led',
      green_led: 'led_green',
      blue_led: 'led_blue',
      yellow_led: 'led_yellow',
      orange_led: 'led_orange',
      white_led: 'led_white',
      push_button: 'push_button',
      pushbutton: 'push_button',
      button: 'push_button',
      pot: 'potentiometer',
      ultrasonic: 'hcsr04',
      hc_sr04: 'hcsr04',
      oled: 'oled_ssd1306',
      ssd1306: 'oled_ssd1306',
      lcd: 'lcd1602_i2c',
      lcd_i2c: 'lcd1602_i2c',
      lcd_16x2: 'lcd1602_i2c',
      am2302: 'dht22',
      soil_sensor: 'soil_moisture',
      capacitive_soil_moisture: 'soil_moisture',
      tds: 'tds_sensor',
      water_quality: 'tds_sensor',
      ph_sensor: 'tds_sensor',
      microphone: 'sound_sensor',
      mic: 'sound_sensor',
      ky037: 'sound_sensor',
      max4466: 'sound_sensor',
      color_sensor: 'tcs34725',
      rgb_sensor: 'tcs34725',
      hall_effect: 'hall_sensor',
      a3144: 'hall_sensor',
      ky003: 'hall_sensor',
      touch_sensor: 'ttp223_touch',
      ttp223: 'ttp223_touch',
      capacitive_touch: 'ttp223_touch',
      current_sensor: 'acs712',
      acs_712: 'acs712',
      sw420: 'vibration_sensor',
      sw_420: 'vibration_sensor',
      tilt_sensor: 'vibration_sensor',
      mpu_9250: 'mpu9250',
      hmc5883l: 'mpu9250',
      compass: 'mpu9250',
      magnetometer: 'mpu9250',
      water_pump: 'dc_water_pump',
      pump: 'dc_water_pump',
      water_valve: 'solenoid_valve',
      valve: 'solenoid_valve',
      servo_motor: 'servo',
      photoresistor: 'ldr',
      pir_sensor: 'pir',
      mpu_6050: 'mpu6050',
      bme_280: 'bme280',
      gas_sensor: 'mq2_gas',
      mq2: 'mq2_gas',
      neopixel_led: 'neopixel',
      relay_module: 'relay',
      fm_radio: 'tea5767',
      fm_tuner: 'tea5767',
      tea_5767: 'tea5767',
      fm_tx: 'fm_transmitter',
      si4713: 'fm_transmitter',
      kt0803l: 'fm_transmitter',
      fm_broadcast: 'fm_transmitter',
      wifi: 'wifi_module',
    };
    if (aliases[key]) return aliases[key];
    const defs = window.ArduinoComponents?.COMPONENT_DEFS;
    if (defs && defs[raw]) return raw;
    if (defs && defs[key]) return key;
    if (this._getDefaultCatalogPins()[key]) return key;
    return raw;
  }

  _resolvePinId(compType, rawPinId) {
    const raw = String(rawPinId ?? '').trim();
    if (!raw) return null;
    const validPins = this._getValidPinIds(compType);
    if (!validPins) return raw; // unknown external type, pass through
    if (validPins.length === 0) return null;

    if (validPins.includes(raw)) return raw;
    const lowerMap = new Map(validPins.map(p => [p.toLowerCase(), p]));
    const low = raw.toLowerCase();
    if (lowerMap.has(low)) return lowerMap.get(low);

    // Numeric / GPIO digital pin resolution (e.g. "13" -> "D13" or "GP13", "GPIO4" -> "D4")
    const numMatch = raw.match(/^(?:gpio|gp|d)?(\d+)$/i);
    if (numMatch) {
      const n = numMatch[1];
      for (const candidate of [`D${n}`, `GP${n}`, `${n}`]) {
        if (validPins.includes(candidate)) return candidate;
      }
    }

    // Power & Ground aliases
    if (/^(gnd|ground|-)$/i.test(low)) {
      for (const candidate of ['GND1', 'GND', 'GND_D', 'GND2', 'GND3', 'gnd', 'cathode', 'neg']) {
        if (validPins.includes(candidate)) return candidate;
      }
    }
    if (/^(5v|\+5v|vcc|\+)$/i.test(low)) {
      for (const candidate of ['5V', 'VCC', 'VIN', '3V3', 'vcc', 'anode', 'pos']) {
        if (validPins.includes(candidate)) return candidate;
      }
    }
    if (/^(3v3|3\.3v)$/i.test(low)) {
      for (const candidate of ['3V3', '3V3OUT', '3V3_1', 'VCC', 'vcc']) {
        if (validPins.includes(candidate)) return candidate;
      }
    }

    // Component-specific pin aliases
    const aliasGroups = [
      ['anode', ['pos', '+', 'in', 'a', '1', 'p1']],
      ['cathode', ['neg', '-', 'gnd', 'k', '2', 'p2']],
      ['p1', ['1', 'a', 'in', 'left']],
      ['p2', ['2', 'b', 'out', 'right']],
      ['1', ['a', 'p1', 'in']],
      ['2', ['b', 'p2', 'out']],
      ['signal', ['sig', 's', 'pwm', 'in', 'data']],
      ['sig', ['signal', 'in', 's']],
      ['wiper', ['wi', 'w', 'out', 'sig', 'mid', '2']],
      ['data', ['out', 'sig', 's', 'dq', 'do']],
      ['a', ['out', 'ao', 'a0', 'sig']],
      ['out', ['sig', 'do', 'data']],
    ];
    for (const [target, alts] of aliasGroups) {
      if (alts.includes(low) && lowerMap.has(target.toLowerCase())) {
        return lowerMap.get(target.toLowerCase());
      }
    }

    // ESP32 I2C fallback aliases when LLM writes "SDA"/"SCL" on esp32_devkit_v1
    if (compType === 'esp32_devkit_v1') {
      if (low === 'sda' && validPins.includes('D21')) return 'D21';
      if (low === 'scl' && validPins.includes('D22')) return 'D22';
    }
    return null;
  }

  _inferWireColor(fromPin, toPin, idx = 0) {
    const pair = `${fromPin} ${toPin}`.toLowerCase();
    if (/\b(5v|3v3|3v3out|vcc|vin|vbus|vsys|24v)\b/.test(pair)) return '#e53935';
    if (/\b(gnd\d*|gnd_d|agnd|com|cathode|neg)\b/.test(pair)) return '#212121';
    if (/\bsda\b/.test(pair)) return '#43a047';
    if (/\bscl\b/.test(pair)) return '#fb8c00';
    const palette = ['#1e88e5', '#43a047', '#ff8833', '#8e24aa', '#00acc1', '#fdd835'];
    return palette[idx % palette.length];
  }

  normalizeCircuitBlueprint(raw, siblingCode = '') {
    const warnings = [];
    const boardTypes = new Set([
      'arduino_uno', 'arduino_nano', 'esp32_devkit_v1', 'esp32_s3',
      'esp32_c3', 'esp32_cam', 'stm32f746_disco', 'lpc2148',
      'pico2w', 'teensy41', 'intel_8085', 'intel_8051', 'industrial_plc',
    ]);

    const rawComps = Array.isArray(raw?.components) ? raw.components : [];
    const components = [];
    const idMap = new Map();
    const occupied = [];

    const snap20 = (n) => Math.round(n / 20) * 20;
    const isOverlapping = (x, y) => occupied.some(p => Math.abs(p.x - x) < 90 && Math.abs(p.y - y) < 80);

    let boardComp = null;
    for (let i = 0; i < rawComps.length; i++) {
      const c = rawComps[i];
      if (!c || typeof c !== 'object') continue;
      const type = this._resolveComponentType(c.type);
      const liveDefs = window.ArduinoComponents?.COMPONENT_DEFS;
      const fallbackPins = this._getDefaultCatalogPins();
      if (liveDefs ? !liveDefs[type] : !(type in fallbackPins)) {
        warnings.push(`Skipped unknown component "${c.type}"`);
        continue;
      }

      const id = String(c.id || `comp_${i + 1}`);
      if (idMap.has(id)) continue;

      let x = Number(c.x);
      let y = Number(c.y);
      const isBoard = boardTypes.has(type);

      if (!Number.isFinite(x) || !Number.isFinite(y) || isOverlapping(x, y)) {
        if (isBoard && !boardComp) {
          x = 140;
          y = 140;
        } else {
          const idx = components.filter(item => !boardTypes.has(item.type)).length;
          const col = Math.floor(idx / 4);
          const row = idx % 4;
          x = 440 + col * 180;
          y = 80 + row * 120;
          while (isOverlapping(x, y)) y += 100;
        }
      }

      x = snap20(x);
      y = snap20(y);
      occupied.push({ x, y });

      const comp = {
        id,
        type,
        x,
        y,
        rotation: Number.isFinite(Number(c.rotation)) ? Number(c.rotation) : 0,
        props: (c.props && typeof c.props === 'object') ? { ...c.props } : {},
      };
      if (!boardComp && isBoard) boardComp = comp;
      components.push(comp);
      idMap.set(id, comp);
    }

    let board = raw?.board ? this._resolveComponentType(raw.board) : (boardComp?.type || 'arduino_uno');
    if (!boardTypes.has(board)) board = boardComp?.type || 'arduino_uno';

    if (!boardComp) {
      boardComp = {
        id: idMap.has('board1') ? `board_${components.length + 1}` : 'board1',
        type: board,
        x: 140,
        y: 140,
        rotation: 0,
        props: {},
      };
      components.unshift(boardComp);
      idMap.set(boardComp.id, boardComp);
      warnings.push(`Auto-added missing ${board} board`);
    }

    const rawWires = Array.isArray(raw?.wires) ? raw.wires : [];
    const wires = [];
    for (let i = 0; i < rawWires.length; i++) {
      const w = rawWires[i];
      if (!w?.from?.instId || !w?.to?.instId) continue;
      const fromComp = idMap.get(String(w.from.instId));
      const toComp = idMap.get(String(w.to.instId));
      if (!fromComp || !toComp) {
        warnings.push(`Dropped wire referencing missing component`);
        continue;
      }

      const fromPin = this._resolvePinId(fromComp.type, w.from.pinId);
      const toPin = this._resolvePinId(toComp.type, w.to.pinId);
      if (!fromPin || !toPin) {
        warnings.push(`Dropped invalid pin wire (${fromComp.type}.${w.from.pinId} -> ${toComp.type}.${w.to.pinId})`);
        continue;
      }
      if (fromComp.id === toComp.id && fromPin === toPin) continue;

      wires.push({
        id: String(w.id || `ai_wire_${i + 1}`),
        from: { instId: fromComp.id, pinId: fromPin },
        to: { instId: toComp.id, pinId: toPin },
        color: (typeof w.color === 'string' && w.color.trim()) ? w.color.trim() : this._inferWireColor(fromPin, toPin, i),
      });
    }

    const code = (typeof raw?.code === 'string' && raw.code.trim())
      ? raw.code.trim()
      : (typeof siblingCode === 'string' ? siblingCode.trim() : '');

    return {
      board,
      title: String(raw?.title || 'AI Generated Circuit').trim(),
      components,
      wires,
      code,
      warnings,
    };
  }

  renderMarkdown(text) {
    if (!text) return '';
    const codeBlocks = [];

    // Extract fenced code blocks first
    let processed = text.replace(/```([a-zA-Z0-9_-]*)\s*\n([\s\S]*?)```/g, (match, lang, code) => {
      const id = `__CODE_BLOCK_${codeBlocks.length}__`;
      codeBlocks.push({ lang: (lang || 'cpp').toLowerCase(), code: code.trim() });
      return id;
    });

    // Find companion code block (first cpp/c/ino/python block) to pair with circuit JSON if needed
    const companionCodeBlock = codeBlocks.find(cb =>
      /^(cpp|c\+\+|c|ino|arduino|python|py|asm)$/.test(cb.lang)
    );
    const companionCode = companionCodeBlock ? companionCodeBlock.code : '';

    // Escape HTML on remainder
    processed = this._escapeHtml(processed);

    // Format paragraphs & inline markdown
    processed = processed.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    processed = processed.replace(/\*(.*?)\*/g, '<em>$1</em>');
    processed = processed.replace(/`([^`]+)`/g, '<code>$1</code>');
    processed = processed.replace(/^\s*-\s+(.*)$/gm, '<li>$1</li>');
    processed = processed.replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>');
    processed = processed.replace(/\n{2,}/g, '</p><p>');
    processed = processed.replace(/\n/g, '<br>');
    processed = `<p>${processed}</p>`;

    // Restore fenced code blocks (rendering circuit JSON blueprints as interactive Build Cards)
    for (let i = 0; i < codeBlocks.length; i++) {
      const cb = codeBlocks[i];
      let rendered = null;

      if (cb.lang === 'ardusim-circuit' || cb.lang === 'json') {
        try {
          const parsed = JSON.parse(cb.code);
          if (parsed && Array.isArray(parsed.components)) {
            const bp = this.normalizeCircuitBlueprint(parsed, companionCode);
            const verification = this.verifyCircuitBlueprint(bp);
            const encodedBp = encodeURIComponent(JSON.stringify(bp));
            const partPills = bp.components
              .map(c => `<span class="ai-bp-part">${this._escapeHtml(c.type)}</span>`)
              .join('');
            const allWarnings = [...bp.warnings, ...verification.issues];
            const warnHtml = allWarnings.length > 0
              ? `<div class="ai-bp-warnings">⚠️ ${allWarnings.length} check${allWarnings.length > 1 ? 's' : ''}: ${this._escapeHtml(allWarnings[0])}</div>`
              : (verification.checked ? `<div class="ai-bp-verified" style="color:#4ade80;font-size:11px;margin-top:4px;">✓ Pre-flight ERC &amp; compiler check passed</div>` : '');
            rendered = `
              <div class="ai-circuit-card" data-blueprint="${encodedBp}">
                <div class="ai-circuit-card-hdr">
                  <div class="ai-circuit-card-title">⚡ ${this._escapeHtml(bp.title)}</div>
                  <span class="ai-bp-board">${this._escapeHtml(bp.board)}</span>
                </div>
                <div class="ai-bp-stats">${bp.components.length} components • ${bp.wires.length} wires${bp.code ? ' • Ready-to-run sketch' : ''}</div>
                <div class="ai-bp-parts">${partPills}</div>
                ${warnHtml}
                <div class="ai-circuit-card-actions">
                  <button type="button" class="ai-code-btn ai-btn-build-all" title="Build circuit on canvas and apply sketch to editor">⚡ Build Circuit${bp.code ? ' &amp; Code' : ''}</button>
                  <button type="button" class="ai-code-btn ai-btn-build-circuit" title="Apply wiring only without overwriting code">🔌 Canvas Only</button>
                </div>
              </div>
            `;
          }
        } catch (e) { /* render as normal code block if JSON fails */ }
      }

      if (!rendered) {
        const rawCodeEscaped = this._escapeHtml(cb.code);
        rendered = `
          <div class="ai-code-block" data-code="${encodeURIComponent(cb.code)}">
            <div class="ai-code-header">
              <span class="ai-code-lang">${this._escapeHtml(cb.lang || 'arduino')}</span>
              <div class="ai-code-actions">
                <button type="button" class="ai-code-btn ai-btn-copy" title="Copy code to clipboard">📋 Copy</button>
                <button type="button" class="ai-code-btn ai-btn-apply" title="Apply this sketch to the editor">▶ Apply to Editor</button>
              </div>
            </div>
            <pre><code class="language-${this._escapeHtml(cb.lang)}">${rawCodeEscaped}</code></pre>
          </div>
        `;
      }
      processed = processed.replace(`__CODE_BLOCK_${i}__`, rendered);
    }

    return processed;
  }

  _attachCodeBlockActions(container) {
    if (!container) return;
    container.querySelectorAll('.ai-code-block').forEach(block => {
      const rawCode = decodeURIComponent(block.dataset.code || '');
      const copyBtn = block.querySelector('.ai-btn-copy');
      const applyBtn = block.querySelector('.ai-btn-apply');

      copyBtn?.addEventListener('click', () => {
        navigator.clipboard?.writeText(rawCode).then(() => {
          copyBtn.textContent = '✓ Copied!';
          setTimeout(() => { copyBtn.textContent = '📋 Copy'; }, 2000);
        }).catch(() => {
          window.App?.showToast('Failed to copy to clipboard', 'error');
        });
      });

      applyBtn?.addEventListener('click', () => {
        this.applyCodeToEditor(rawCode);
      });
    });

    container.querySelectorAll('.ai-circuit-card').forEach(card => {
      let bp = null;
      try {
        bp = JSON.parse(decodeURIComponent(card.dataset.blueprint || ''));
      } catch (e) { return; }

      card.querySelector('.ai-btn-build-all')?.addEventListener('click', () => {
        this.applyCircuitBlueprint(bp, { applyCode: true });
      });
      card.querySelector('.ai-btn-build-circuit')?.addEventListener('click', () => {
        this.applyCircuitBlueprint(bp, { applyCode: false });
      });
    });
  }

  verifyCircuitBlueprint(blueprint) {
    const issues = [];
    let checked = false;
    if (!blueprint || !Array.isArray(blueprint.components)) {
      return { ok: false, checked: false, issues: ['Missing components list'] };
    }

    // 1. Transpile & syntax-check companion sketch if simulator is available
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    if (blueprint.code && sim && typeof sim.transpile === 'function') {
      checked = true;
      try {
        const savedBoard = sim.board;
        if (blueprint.board) sim.board = blueprint.board;
        const js = sim.transpile(blueprint.code);
        sim.board = savedBoard;
        new Function('_a', js);
      } catch (err) {
        issues.push(`Sketch compile error: ${err.message}`);
      }
    }

    // 2. Run Electrical Rules Check (ERC) if ElectricalEngine is available
    const EngineCls = typeof window !== 'undefined'
      ? (window.ElectricalEngine || (typeof ElectricalEngine !== 'undefined' ? ElectricalEngine : null))
      : null;
    if (EngineCls) {
      checked = true;
      try {
        const engine = new EngineCls();
        engine.buildGraph(blueprint.components, blueprint.wires || []);
        engine.solve();
        if (typeof engine.runERC === 'function') {
          const erc = engine.runERC({
            components: blueprint.components,
            wires: blueprint.wires || [],
            code: blueprint.code || '',
          });
          const findings = (erc && Array.isArray(erc.findings)) ? erc.findings : [];
          for (const f of findings) {
            if (f.severity === 'error' || f.severity === 'warning') {
              issues.push(`ERC ${f.severity}: ${f.message || f.title}`);
            }
          }
        }
      } catch (err) {
        issues.push(`ERC check failed: ${err.message}`);
      }
    }

    return { ok: issues.length === 0, checked, issues };
  }

  applyCircuitBlueprint(blueprint, options = {}) {
    const applyCode = options.applyCode !== false;
    const bp = this.normalizeCircuitBlueprint(blueprint, blueprint?.code || '');
    const app = window.App;
    const canvas = app?.canvas || window.CircuitCanvas;

    if (!canvas || typeof canvas.deserialize !== 'function') {
      app?.showToast?.('Circuit canvas is not ready yet.', 'error');
      return false;
    }

    const existingParts = canvas.components?.length || 0;
    const existingWires = canvas.wires?.length || 0;
    if ((existingParts > 1 || existingWires > 0) && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const ok = window.confirm(
        `Build "${bp.title}" on the canvas?\n\nThis will replace the current circuit (${existingParts} parts, ${existingWires} wires)` +
        (applyCode && bp.code ? ' and editor sketch.' : '.')
      );
      if (!ok) return false;
    }

    if (typeof app?.stop === 'function' && app.isRunning) {
      app.stop();
    }

    if (typeof app?._setBoard === 'function' && bp.board && app._selectedBoard !== bp.board) {
      app._setBoard(bp.board);
    }
    if (typeof document !== 'undefined') {
      const sel = document.getElementById('board-select');
      if (sel) sel.value = bp.board;
      const mobSel = document.getElementById('mobile-board-select');
      if (mobSel) mobSel.value = bp.board;
    }

    canvas.deserialize({
      components: bp.components,
      wires: bp.wires,
    });

    if (applyCode && bp.code && app?.editor?.setCode) {
      app.editor.setCode(bp.code);
    }

    window.StorageManager?.markDirty?.();
    app?.showToast?.(`⚡ Built "${bp.title}" (${bp.components.length} parts, ${bp.wires.length} wires)!`, 'success');
    this.close();
    return true;
  }

  applyCodeToEditor(code) {
    if (!code) return;
    if (!window.App?.editor) {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code);
      }
      window.App?.showToast?.('Editor not ready — code copied to clipboard!', 'info');
      return;
    }
    const curCode = window.App.editor.getCode();
    if (curCode && curCode.trim().length > 0 && curCode.trim() !== code.trim()) {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        const confirmReplace = window.confirm('Apply AI-generated code to editor?\n\nThis will replace the current sketch in the editor.');
        if (!confirmReplace) return;
      }
    }
    window.App.editor.setCode(code);
    if (window.App.showToast) {
      window.App.showToast('✓ AI code applied to editor!', 'success');
    }
    this.close();
  }

  scrollToBottom() {
    if (this.chatContainer) {
      this.chatContainer.scrollTop = this.chatContainer.scrollHeight;
    }
  }

  _escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

// Export singleton
window.ArduSimAIClass = ArduSimAI;
window.AIManager = null;

// Initialize when DOM ready
if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      window.AIManager = new ArduSimAI();
    });
  } else {
    window.AIManager = new ArduSimAI();
  }
}
