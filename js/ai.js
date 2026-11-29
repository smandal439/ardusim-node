/* ══════════════════════════════════════════════════════════════════
   ai.js — ArduSim Free AI Assistant (Zero-Config via Puter.js)
   ══════════════════════════════════════════════════════════════════ */

'use strict';

class ArduSimAI {
  constructor() {
    this.provider = 'puter'; // Default zero-config free AI
    this.model = 'gpt-4o-mini';
    this.messages = [];
    this.isOpen = false;
    this.isGenerating = false;
    this._initElements();
    this._bindEvents();
  }

  _initElements() {
    this.modal = document.getElementById('modal-ai');
    this.chatContainer = document.getElementById('ai-chat-messages');
    this.userInput = document.getElementById('ai-user-input');
    this.sendBtn = document.getElementById('btn-ai-send');
    this.clearBtn = document.getElementById('btn-ai-clear');
    this.chipsBar = document.getElementById('ai-chips-bar');
    this.openBtn = document.getElementById('btn-ai-assistant');
  }

  _bindEvents() {
    // Navbar button
    this.openBtn?.addEventListener('click', () => this.open());

    // Send button
    this.sendBtn?.addEventListener('click', () => this.sendMessage());

    // Clear chat
    this.clearBtn?.addEventListener('click', () => this.clearChat());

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

  _buildSystemPrompt() {
    const ctx = this.getCircuitContext();
    return `You are ArduSim AI, an expert embedded systems and Arduino assistant integrated into the ArduSim circuit simulator.

TARGET CIRCUIT CONTEXT:
- Board: ${ctx.board}
- Components placed: ${ctx.components.length > 0 ? ctx.components.join(', ') : 'None'}
- Total wires: ${ctx.wiresCount}
- Active Sketch code length: ${ctx.code.length} characters

GUIDELINES:
1. Provide concise, clean, working Arduino C++ code enclosed in \`\`\`cpp ... \`\`\` blocks.
2. Tailor pin numbers and libraries to the selected board (${ctx.board}) and placed components.
3. When fixing errors, point out the exact bug first, then provide the full updated sketch.
4. Keep non-code explanations short, structured, and easy to read.`;
  }

  handleChipPrompt(type) {
    const ctx = this.getCircuitContext();
    switch (type) {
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

  async _generateAIResponse(promptText) {
    this.isGenerating = true;
    if (this.sendBtn) this.sendBtn.disabled = true;
    this.appendTypingIndicator();

    try {
      const puter = await this._ensurePuter();
      const systemPrompt = this._buildSystemPrompt();

      // Build conversation payload
      const chatMessages = [
        { role: 'system', content: systemPrompt },
        ...this.messages.slice(-8) // Send recent history for context
      ];

      // Call Puter free AI
      const response = await puter.ai.chat(chatMessages, { model: this.model });
      this.removeTypingIndicator();

      let replyText = '';
      if (typeof response === 'string') {
        replyText = response;
      } else if (response?.message?.content) {
        replyText = typeof response.message.content === 'string'
          ? response.message.content
          : response.message.content.map(p => p.text || '').join('');
      } else if (response?.text) {
        replyText = response.text;
      } else {
        replyText = JSON.stringify(response);
      }

      this.appendMessage('assistant', replyText);
    } catch (err) {
      this.removeTypingIndicator();
      console.warn('[ArduSim AI] Error generating response:', err);
      const errMsg = err?.message || 'Network error or service unavailable';
      this.appendMessage('assistant', `⚠️ **Could not connect to Free AI service:** ${errMsg}\n\nPlease check your internet connection or ad blocker settings.`);
    } finally {
      this.isGenerating = false;
      if (this.sendBtn) this.sendBtn.disabled = false;
    }
  }

  renderMarkdown(text) {
    if (!text) return '';
    const codeBlocks = [];

    // Extract fenced code blocks first
    let processed = text.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
      const id = `__CODE_BLOCK_${codeBlocks.length}__`;
      codeBlocks.push({ lang: lang || 'cpp', code: code.trim() });
      return id;
    });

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

    // Restore fenced code blocks
    for (let i = 0; i < codeBlocks.length; i++) {
      const cb = codeBlocks[i];
      const rawCodeEscaped = this._escapeHtml(cb.code);
      const blockHtml = `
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
      processed = processed.replace(`__CODE_BLOCK_${i}__`, blockHtml);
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
