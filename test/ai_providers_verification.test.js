import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('AI Provider Options & Pre-flight Circuit Verification', () => {
  let ArduSimAIClass;
  let fakeWindow;

  beforeEach(() => {
    const store = {};
    global.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
    };
    fakeWindow = {
      ArduinoLibs: {},
      ArduinoComponents: { COMPONENT_DEFS: {} },
      addEventListener: vi.fn(),
      App: { board: 'arduino_uno', showToast: vi.fn() },
    };

    const code = [
      readSrc('js/electrical.js'),
      readSrc('js/libraries/cpp_types.js'),
      readSrc('js/simulator.js'),
      readSrc('js/ai.js'),
    ].join('\n;\n');

    const fn = new Function('window', 'document',
      `${code}\nwindow.ElectricalEngine = ElectricalEngine;\nwindow.ArduinoSim = new ArduinoSimulator();\nreturn window.ArduSimAIClass;`
    );
    ArduSimAIClass = fn(fakeWindow, {
      getElementById: () => null,
      addEventListener: vi.fn(),
      readyState: 'complete',
    });
  });

  it('persists OpenAI/Gemini/Ollama provider configuration and routes calls to fetch', async () => {
    const ai = new ArduSimAIClass();
    ai.setProviderConfig({
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      apiKey: 'test-key-123',
    });

    expect(ai.provider).toBe('gemini');
    expect(ai.model).toBe('gemini-2.5-flash');

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '```cpp\nvoid setup(){}\nvoid loop(){}\n```' }] } }],
      }),
    });
    global.fetch = mockFetch;

    const out = await ai._callProvider([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'hello' },
    ]);
    expect(out).toContain('void setup()');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toContain('gemini-2.5-flash:generateContent');
  });

  it('verifies AI-generated circuit blueprints via transpiler and ERC', () => {
    const ai = new ArduSimAIClass();
    const good = ai.verifyCircuitBlueprint({
      board: 'arduino_uno',
      components: [
        { id: 'b1', type: 'arduino_uno', x: 100, y: 100, props: {} },
        { id: 'r1', type: 'resistor', x: 300, y: 100, props: { value: 220, unit: 'Ω' } },
        { id: 'l1', type: 'led', x: 400, y: 100, props: {} },
      ],
      wires: [
        { from: { instId: 'b1', pinId: 'D13' }, to: { instId: 'r1', pinId: 'p1' } },
        { from: { instId: 'r1', pinId: 'p2' }, to: { instId: 'l1', pinId: 'anode' } },
        { from: { instId: 'l1', pinId: 'cathode' }, to: { instId: 'b1', pinId: 'GND1' } },
      ],
      code: 'void setup(){ pinMode(13, OUTPUT); } void loop(){ digitalWrite(13, HIGH); }',
    });
    expect(good.checked).toBe(true);
    expect(good.ok).toBe(true);

    const badCode = ai.verifyCircuitBlueprint({
      board: 'arduino_uno',
      components: [{ id: 'b1', type: 'arduino_uno', x: 100, y: 100, props: {} }],
      wires: [],
      code: 'void setup( { pinMode(13, OUTPUT; }',
    });
    expect(badCode.ok).toBe(false);
    expect(badCode.issues.some(s => s.includes('Sketch compile error'))).toBe(true);
  });
});
