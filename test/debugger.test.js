import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(__dirname, '..');

function loadSimulator() {
  const ctx = vm.createContext({
    console,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    RegExp,
    JSON,
    Error,
    Promise,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    performance: { now: () => Date.now() },
    window: {},
    document: { addEventListener: () => {} },
  });
  ctx.window = ctx;
  ctx.ArduinoLibs = {};

  for (const file of ['js/libraries/cpp_types.js', 'js/libraries/serial.js', 'js/simulator.js']) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    vm.runInContext(src, ctx);
  }
  return new ctx.ArduinoSimulator();
}

function waitFor(pred, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const timer = setInterval(() => {
      if (pred()) {
        clearInterval(timer);
        resolve(true);
      } else if (Date.now() - t0 > timeoutMs) {
        clearInterval(timer);
        resolve(false);
      }
    }, 10);
  });
}

describe('Interactive Debugger', () => {
  let sim;

  beforeEach(() => {
    sim = loadSimulator();
  });

  it('keeps zero debug instrumentation when no breakpoints or debugMode are enabled', () => {
    const sketch = `int count = 0;\nvoid setup() {}\nvoid loop() {\n  count++;\n}`;
    const js = sim.transpile(sketch);
    expect(js).not.toContain('_dbgShouldPause');
  });

  it('hits a breakpoint, captures live variables without TDZ errors, steps over, and continues', async () => {
    const sketch = [
      'int total = 0;',
      'void setup() {',
      '  pinMode(13, OUTPUT);',
      '}',
      'void loop() {',
      '  int stepVal = 5;',
      '  total = total + stepVal;',
      '  digitalWrite(13, HIGH);',
      '  delay(10);',
      '}',
    ].join('\n');

    const pauses = [];
    sim.onDebugPause = (info) => pauses.push(info);
    sim.setBreakpoints([7]);

    const runPromise = sim.run(sketch);
    expect(await waitFor(() => pauses.length >= 1)).toBe(true);

    // Paused right before line 7 ("total = total + stepVal;"), where stepVal is already 5 and total is 0
    expect(pauses[0].line).toBe(7);
    expect(pauses[0].locals.stepVal).toBe(5);
    expect(pauses[0].locals.total).toBe(0);

    // Watch expression evaluates against live variables
    expect(sim.evaluateWatch('stepVal * 2 + 1')).toEqual({ ok: true, value: 11 });

    // Step Over -> executes line 7, pauses at line 8 ("digitalWrite(13, HIGH);") where total === 5
    expect(sim.stepOver()).toBe(true);
    expect(await waitFor(() => pauses.length >= 2)).toBe(true);
    expect(pauses[1].line).toBe(8);
    expect(pauses[1].locals.total).toBe(5);

    // Watch digitalRead & arithmetic after executing line 8 via one more stepOver -> line 9
    expect(sim.stepOver()).toBe(true);
    expect(await waitFor(() => pauses.length >= 3)).toBe(true);
    expect(pauses[2].line).toBe(9);
    expect(sim.evaluateWatch('digitalRead(13)')).toEqual({ ok: true, value: 1 });

    // Continue execution -> next loop hits breakpoint line 7 again with total === 5
    sim.continueDebug();
    expect(await waitFor(() => pauses.length >= 4)).toBe(true);
    expect(pauses[3].line).toBe(7);

    sim.stop();
    await runPromise;
  });

  it('handles brace-less if, object literals, and multi-line calls safely when instrumenting', async () => {
    const sketch = [
      'struct Pt { int x; int y; };',
      'int counter = 0;',
      'void setup() {',
      '  Serial.begin(9600);',
      '}',
      'void loop() {',
      '  Pt p = { x: 1, y: 2 };',
      '  if (counter > 10)',
      '    counter = 0;',
      '  counter++;',
      '  delay(10);',
      '}',
    ].join('\n');

    sim.setDebugMode(true);
    const compiled = await sim.compile(sketch);
    expect(compiled.ok).toBe(true);

    const pauses = [];
    sim.onDebugPause = (info) => pauses.push(info);
    sim.setBreakpoints([10]);
    const runPromise = sim.run(sketch);
    expect(await waitFor(() => pauses.length >= 1)).toBe(true);
    expect(pauses[0].line).toBe(10);

    sim.stop();
    await runPromise;
  });

  it('toggles breakpoints via Monaco gutter clicks, tracks paused line decorations, and reveals lines', () => {
    const deltaDecorations = vi.fn(() => ['dec1']);
    const revealLineInCenter = vi.fn();
    let mouseDownHandler = null;
    const editorMock = {
      onDidChangeCursorPosition: () => {},
      onDidChangeModelContent: () => {},
      addCommand: () => {},
      onMouseDown: (fn) => { mouseDownHandler = fn; },
      onMouseLeave: () => {},
      setModel: () => {},
      getModel: () => null,
      getScrollTop: () => 0,
      setScrollTop: () => {},
      deltaDecorations,
      revealLineInCenter,
      setPosition: vi.fn(),
      focus: vi.fn(),
      getPosition: () => ({ lineNumber: 4, column: 1 }),
    };

    const monacoMock = {
      KeyMod: { CtrlCmd: 1, Shift: 2, Alt: 4 },
      KeyCode: { KeyR: 1, F5: 2, F6: 3, F8: 4, F9: 5, F10: 6, KeyF: 7, KeyK: 8, KeyS: 9, KeyT: 10 },
      Range: class Range { constructor(a, b, c, d) { this.startLineNumber = a; this.endLineNumber = c; } },
      editor: {
        MouseTargetType: { GUTTER_GLYPH_MARGIN: 2, GUTTER_LINE_NUMBERS: 3 },
        create: () => editorMock,
        createModel: () => ({ getValue: () => '' }),
        defineTheme: () => {},
      },
      languages: {
        CompletionItemKind: {},
        register: () => {},
        setMonarchTokensProvider: () => {},
        setLanguageConfiguration: () => {},
        registerCompletionItemProvider: () => {},
        registerHoverProvider: () => {},
        registerDocumentFormattingEditProvider: () => {},
        registerDocumentRangeFormattingEditProvider: () => {},
      },
    };

    const setBpSpy = vi.fn();
    const clearBpSpy = vi.fn();
    const win = {
      matchMedia: () => ({ matches: false }),
      monaco: monacoMock,
      App: {
        sim: { setBreakpoints: setBpSpy, clearBreakpoints: clearBpSpy },
        _refreshDebuggerUI: vi.fn(),
      },
    };
    const doc = {
      body: { classList: { toggle() {}, contains: () => false } },
      getElementById: (id) => (id === 'editor-container' ? { addEventListener: () => {} } : null),
      querySelector: () => null,
      addEventListener: () => {},
    };

    const editorSrc = fs.readFileSync(path.join(ROOT, 'js/editor.js'), 'utf8');
    const EditorManager = new Function(
      'window', 'document', 'monaco', 'setTimeout', 'clearTimeout',
      `${editorSrc}\nreturn window.EditorManager;`,
    )(win, doc, monacoMock, () => 1, () => {});

    EditorManager._createEditor();
    expect(typeof mouseDownHandler).toBe('function');

    // Click glyph margin on line 7 -> adds breakpoint
    mouseDownHandler({ target: { type: 2, position: { lineNumber: 7 } } });
    expect(EditorManager.getBreakpoints()).toEqual([7]);
    expect(setBpSpy).toHaveBeenCalledWith([7]);

    // Highlight paused line 7
    EditorManager.setPausedLine(7);
    expect(revealLineInCenter).toHaveBeenCalledWith(7);
    const lastDecs = deltaDecorations.mock.calls.at(-1)[1];
    expect(lastDecs.some(d => d.options.glyphMarginClassName === 'dbg-breakpoint-glyph')).toBe(true);
    expect(lastDecs.some(d => d.options.className === 'dbg-paused-line')).toBe(true);

    // Click again to remove + clear all
    mouseDownHandler({ target: { type: 2, position: { lineNumber: 7 } } });
    expect(EditorManager.getBreakpoints()).toEqual([]);
    EditorManager.toggleBreakpoint(10);
    EditorManager.clearBreakpoints();
    expect(clearBpSpy).toHaveBeenCalled();
    expect(EditorManager.getBreakpoints()).toEqual([]);
  });

  it('wires Debugger UI markup, CSS classes, and shortcuts across index.html, style.css, and app.js', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
    const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

    expect(html).toContain('id="tab-debugger"');
    expect(html).toContain('id="pane-debugger"');
    expect(html).toContain('id="btn-dbg-continue"');
    expect(html).toContain('id="btn-dbg-step"');
    expect(html).toContain('id="dbg-watch-input"');
    expect(html).toContain('data-tab="debugger"');

    expect(css).toContain('.dbg-breakpoint-glyph');
    expect(css).toContain('.dbg-paused-line');
    expect(css).toContain('#pane-debugger');

    expect(appJs).toContain('debugStepOver()');
    expect(appJs).toContain('debugContinue()');
    expect(appJs).toContain('debugToggleBreakpoint(');
    expect(appJs).toContain("e.key === 'F8'");
    expect(appJs).toContain("e.key === 'F9'");
    expect(appJs).toContain("e.key === 'F10'");
  });
});
