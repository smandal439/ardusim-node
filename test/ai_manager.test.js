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
      expect(html).toContain('data-ai-prompt="build-circuit"');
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
      expect(css).toContain('.ai-chip-build');
      expect(css).toContain('.ai-circuit-card');
      expect(css).toContain('.ai-btn-build-all');
    });
  });

  describe('Prompt-to-Circuit AI Blueprint Engine', () => {
    const aiSource = fs.readFileSync(path.join(ROOT, 'js/ai.js'), 'utf8');

    function createEnv() {
      const deserializeSpy = vi.fn();
      const setCodeSpy = vi.fn();
      const setBoardSpy = vi.fn();
      const showToastSpy = vi.fn();
      const markDirtySpy = vi.fn();
      const closeModalSpy = vi.fn();

      const fakeWindow = {
        addEventListener: vi.fn(),
        confirm: () => true,
        StorageManager: { markDirty: markDirtySpy },
        App: {
          board: 'arduino_uno',
          _selectedBoard: 'arduino_uno',
          _setBoard: setBoardSpy,
          canvas: {
            components: [{ id: 'b1', type: 'arduino_uno' }],
            wires: [],
            deserialize: deserializeSpy,
          },
          editor: {
            getCode: () => '',
            setCode: setCodeSpy,
          },
          _showModal: vi.fn(),
          _closeModal: closeModalSpy,
          showToast: showToastSpy,
        },
      };

      const ArduSimAIClass = new Function(
        'window', 'document',
        `${aiSource}\nreturn window.ArduSimAIClass;`,
      )(fakeWindow, {
        getElementById: () => null,
        addEventListener: vi.fn(),
        readyState: 'loading',
      });

      return {
        ai: new ArduSimAIClass(),
        deserializeSpy,
        setCodeSpy,
        setBoardSpy,
        showToastSpy,
        markDirtySpy,
        closeModalSpy,
      };
    }

    it('injects the live ArduinoComponents catalog & pins into system prompts', () => {
      const fakeCatalogWindow = {
        addEventListener: vi.fn(),
        ArduinoComponents: {
          COMPONENT_CATALOG: [
            { category: 'Sensors', ids: ['custom_tof_sensor'] },
          ],
          COMPONENT_DEFS: {
            custom_tof_sensor: {
              name: 'Custom ToF Sensor',
              pins: [{ id: 'VCC' }, { id: 'GND' }, { id: 'SDA' }, { id: 'SCL' }],
            },
          },
        },
        App: {
          board: 'arduino_uno',
          canvas: { components: [], wires: [] },
          editor: { getCode: () => '' },
        },
      };
      const AICls = new Function(
        'window', 'document',
        `${aiSource}\nreturn window.ArduSimAIClass;`,
      )(fakeCatalogWindow, {
        getElementById: () => null,
        addEventListener: vi.fn(),
        readyState: 'loading',
      });
      const aiInst = new AICls();
      expect(aiInst._buildSystemPrompt()).toContain('custom_tof_sensor (Custom ToF Sensor)');
      aiInst.messages.push({ role: 'user', content: 'Build a circuit with custom_tof_sensor' });
      expect(aiInst._buildSystemPrompt()).toContain('custom_tof_sensor[VCC,GND,SDA,SCL]');
    });

    it('detects circuit-build prompts and injects Prompt-to-Circuit schema prompt', () => {
      const { ai } = createEnv();
      expect(ai._isCircuitBuildIntent('Build an ESP32 ultrasonic parking sensor with OLED and buzzer')).toBe(true);
      expect(ai._isCircuitBuildIntent('Explain what pinMode does')).toBe(false);

      ai.messages.push({ role: 'user', content: 'Build an Arduino Uno traffic light circuit' });
      const prompt = ai._buildSystemPrompt();
      expect(prompt).toContain('PROMPT-TO-CIRCUIT MODE');
      expect(prompt).toContain('ardusim-circuit');
    });

    it('normalizes aliases, pin IDs (13 -> D13, GND -> GND1, GPIO4 -> D4), spacing & wire colors', () => {
      const { ai } = createEnv();
      const bp = ai.normalizeCircuitBlueprint({
        board: 'esp32',
        title: 'ESP32 LED Alert',
        components: [
          { id: 'b1', type: 'esp32', x: 100, y: 100 },
          { id: 'r1', type: 'resistor', x: 100, y: 100, props: { value: 220, unit: 'Ω' } }, // overlaps -> auto-repositioned
          { id: 'l1', type: 'led_red' }, // missing coords -> auto-positioned
          { id: 'bad1', type: 'nonexistent_chip_xyz' },
        ],
        wires: [
          { from: { instId: 'b1', pinId: 'GPIO4' }, to: { instId: 'r1', pinId: '1' } },
          { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'l1', pinId: '+' } },
          { from: { instId: 'l1', pinId: '-' }, to: { instId: 'b1', pinId: 'GND' } },
          { from: { instId: 'b1', pinId: 'BADPIN' }, to: { instId: 'l1', pinId: 'anode' } },
        ],
      }, 'void setup() { pinMode(4, OUTPUT); }');

      expect(bp.board).toBe('esp32_devkit_v1');
      expect(bp.components.map(c => c.type)).toEqual(['esp32_devkit_v1', 'resistor', 'led']);
      // Resistor should not overlap board at (100, 100)
      expect(bp.components[1].x).toBeGreaterThanOrEqual(400);
      expect(bp.wires.length).toBe(3);
      expect(bp.wires[0].from.pinId).toBe('D4');
      expect(bp.wires[0].to.pinId).toBe('p1');
      expect(bp.wires[1].to.pinId).toBe('anode');
      expect(bp.wires[2].from.pinId).toBe('cathode');
      expect(bp.wires[2].to.pinId).toBe('GND1');
      expect(bp.wires[2].color).toBe('#212121'); // ground color inferred
      expect(bp.code).toContain('pinMode(4, OUTPUT)');
    });

    it('renders interactive Build Circuit cards from ardusim-circuit or json fences paired with companion cpp code', () => {
      const { ai } = createEnv();
      const reply = [
        'Here is your complete parking sensor:',
        '```ardusim-circuit',
        JSON.stringify({
          board: 'arduino_uno',
          title: 'Ultrasonic Alarm',
          components: [
            { id: 'u1', type: 'hcsr04' },
            { id: 'bz1', type: 'buzzer' },
          ],
          wires: [
            { from: { instId: 'u1', pinId: 'vcc' }, to: { instId: 'board1', pinId: '5V' } },
            { from: { instId: 'u1', pinId: 'trig' }, to: { instId: 'board1', pinId: '9' } },
            { from: { instId: 'bz1', pinId: 'vcc' }, to: { instId: 'board1', pinId: '8' } },
          ],
        }),
        '```',
        '```cpp',
        'void setup() { pinMode(8, OUTPUT); }',
        '```',
      ].join('\n');

      const rendered = ai.renderMarkdown(reply);
      expect(rendered).toContain('ai-circuit-card');
      expect(rendered).toContain('Ultrasonic Alarm');
      expect(rendered).toContain('arduino_uno');
      expect(rendered).toContain('ai-btn-build-all');
      expect(rendered).toContain('ai-btn-build-circuit');
      expect(rendered).toContain('3 components');
      expect(rendered).toContain('Ready-to-run sketch');
    });

    it('applies normalized board, components, wires, and code cleanly to canvas and editor', () => {
      const { ai, deserializeSpy, setCodeSpy, setBoardSpy, showToastSpy, markDirtySpy, closeModalSpy } = createEnv();
      const applied = ai.applyCircuitBlueprint({
        board: 'esp32_devkit_v1',
        title: 'Smart Blink',
        components: [
          { id: 'board1', type: 'esp32_devkit_v1', x: 140, y: 140 },
          { id: 'r1', type: 'resistor', x: 420, y: 140 },
          { id: 'led1', type: 'led', x: 540, y: 140 },
        ],
        wires: [
          { from: { instId: 'board1', pinId: 'D2' }, to: { instId: 'r1', pinId: 'p1' } },
          { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'led1', pinId: 'anode' } },
          { from: { instId: 'led1', pinId: 'cathode' }, to: { instId: 'board1', pinId: 'GND1' } },
        ],
        code: 'void setup() { pinMode(2, OUTPUT); }\nvoid loop() {}',
      }, { applyCode: true });

      expect(applied).toBe(true);
      expect(setBoardSpy).toHaveBeenCalledWith('esp32_devkit_v1');
      expect(deserializeSpy).toHaveBeenCalledTimes(1);
      const passed = deserializeSpy.mock.calls[0][0];
      expect(passed.components).toHaveLength(3);
      expect(passed.wires).toHaveLength(3);
      expect(setCodeSpy).toHaveBeenCalledWith('void setup() { pinMode(2, OUTPUT); }\nvoid loop() {}');
      expect(markDirtySpy).toHaveBeenCalled();
      expect(showToastSpy).toHaveBeenCalled();
      expect(closeModalSpy).toHaveBeenCalled();
    });
  });
});
