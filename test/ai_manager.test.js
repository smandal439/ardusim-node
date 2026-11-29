import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

describe('Zero-Config Free AI Assistant', () => {
  describe('HTML markup and script integration', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

    it('contains the AI Assistant navbar button', () => {
      expect(html).toContain('id="btn-ai-assistant"');
      expect(html).toContain('AI Assistant');
    });

    it('contains the AI Assistant modal dialog with required controls', () => {
      expect(html).toContain('id="modal-ai"');
      expect(html).toContain('id="modal-ai-title"');
      expect(html).toContain('id="btn-ai-clear"');
      expect(html).toContain('id="ai-chips-bar"');
      expect(html).toContain('id="ai-chat-messages"');
      expect(html).toContain('id="ai-user-input"');
      expect(html).toContain('id="btn-ai-send"');
      expect(html).toContain('Free AI • Zero-Config');
    });

    it('contains suggestion chips for common Arduino workflows', () => {
      expect(html).toContain('data-ai-prompt="fix-error"');
      expect(html).toContain('data-ai-prompt="explain-code"');
      expect(html).toContain('data-ai-prompt="generate-sketch"');
      expect(html).toContain('data-ai-prompt="optimize"');
      expect(html).toContain('data-ai-prompt="wiring"');
    });

    it('contains mobile more menu tile for AI Assistant', () => {
      expect(html).toContain('data-more-action="ai"');
      expect(html).toContain('mob-tile-ai');
    });

    it('includes Puter.js and js/ai.js script tags in index.html', () => {
      expect(html).toContain('https://js.puter.com/v2/');
      expect(html).toContain('js/ai.js');
    });
  });

  describe('Inline error fix button in OutputPanel', () => {
    it('appends an inline Fix with AI button for error type logs', () => {
      const outputCode = fs.readFileSync(path.join(ROOT, 'js/output.js'), 'utf8');
      expect(outputCode).toContain('ai-inline-fix-btn');
      expect(outputCode).toContain('Fix with AI');
      expect(outputCode).toContain('window.AIManager.openWithFixPrompt');
    });
  });

  describe('ArduSimAI Logic & Markdown Parsing', () => {
    // Load ArduSimAI class from file in isolated scope
    const aiSource = fs.readFileSync(path.join(ROOT, 'js/ai.js'), 'utf8');
    let ArduSimAIClass;
    let fakeWindow;

    beforeEach(() => {
      fakeWindow = {
        addEventListener: vi.fn(),
        confirm: () => true,
        App: {
          board: 'Arduino Uno',
          canvas: {
            components: [
              { type: 'led', props: { label: 'Status LED' } },
              { type: 'resistor', props: { label: '220 ohm' } }
            ],
            wires: [{}, {}]
          },
          editor: {
            getCode: () => 'void setup() { pinMode(13, OUTPUT); } void loop() {}',
            setCode: vi.fn()
          },
          _showModal: vi.fn(),
          _closeModal: vi.fn(),
          showToast: vi.fn()
        },
        OutputPanel: {
          _allLines: [{ text: "expected ';' before '}' token", type: 'error' }]
        }
      };

      const fn = new Function('window', 'document', `${aiSource}\nreturn window.ArduSimAIClass;`);
      ArduSimAIClass = fn(fakeWindow, {
        getElementById: () => null,
        addEventListener: vi.fn(),
        readyState: 'complete'
      });
    });

    it('instantiates with puter as the default zero-config provider', () => {
      const ai = new ArduSimAIClass();
      expect(ai.provider).toBe('puter');
      expect(ai.model).toBe('gpt-4o-mini');
      expect(ai.messages).toEqual([]);
      expect(ai.isOpen).toBe(false);
    });

    it('extracts circuit context (board, components, code, error)', () => {
      const ai = new ArduSimAIClass();
      const ctx = ai.getCircuitContext();
      expect(ctx.board).toBe('Arduino Uno');
      expect(ctx.components).toEqual(['led ("Status LED")', 'resistor ("220 ohm")']);
      expect(ctx.wiresCount).toBe(2);
      expect(ctx.code).toContain('pinMode(13, OUTPUT)');
      expect(ctx.lastError).toContain("expected ';'");
    });

    it('builds system prompt embedding target circuit context', () => {
      const ai = new ArduSimAIClass();
      const sysPrompt = ai._buildSystemPrompt();
      expect(sysPrompt).toContain('ArduSim AI');
      expect(sysPrompt).toContain('Board: Arduino Uno');
      expect(sysPrompt).toContain('led ("Status LED")');
      expect(sysPrompt).toContain('```cpp');
    });

    it('renders markdown with code block headers, copy, and apply buttons', () => {
      const ai = new ArduSimAIClass();
      const rawMarkdown = 'Here is the fix:\n```cpp\nvoid setup() { pinMode(13, OUTPUT); }\n```\nEnjoy!';
      const html = ai.renderMarkdown(rawMarkdown);

      expect(html).toContain('ai-code-block');
      expect(html).toContain('ai-btn-copy');
      expect(html).toContain('ai-btn-apply');
      expect(html).toContain('Apply to Editor');
      expect(html).toContain('pinMode(13, OUTPUT)');
    });

    it('applies code to Monaco editor via applyCodeToEditor()', () => {
      fakeWindow.confirm = () => true;
      fakeWindow.App = {
        editor: {
          getCode: () => 'old code',
          setCode: vi.fn()
        },
        showToast: vi.fn(),
        _closeModal: vi.fn()
      };

      const ai = new ArduSimAIClass();
      ai.applyCodeToEditor('void setup() { pinMode(12, OUTPUT); }');
      expect(fakeWindow.App.editor.setCode).toHaveBeenCalledWith('void setup() { pinMode(12, OUTPUT); }');
      expect(fakeWindow.App.showToast).toHaveBeenCalled();
    });
  });

  describe('Service worker and CSS definitions', () => {
    it('registers js/ai.js in sw.js STATIC_ASSETS', () => {
      const swCode = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      expect(swCode).toContain("'js/ai.js'");
    });

    it('defines styles for AI button, modal, code blocks, and chips in style.css', () => {
      const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
      expect(css).toContain('.hdr-btn-ai');
      expect(css).toContain('.ai-inline-fix-btn');
      expect(css).toContain('.ai-modal');
      expect(css).toContain('.ai-modal:not(.active)');
      expect(css).toContain('.ai-modal.active');
      expect(css).toContain('.ai-chips-bar');
      expect(css).toContain('.ai-chip');
      expect(css).toContain('.ai-code-block');
      expect(css).toContain('.ai-btn-apply');
      expect(css).toContain('.ai-btn-copy');
    });
  });
});
