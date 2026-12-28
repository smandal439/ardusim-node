import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

function loadEditorEnv(extraWindow = {}) {
  const completionProviders = {};
  const signatureProviders = {};
  const monaco = {
    languages: {
      CompletionItemKind: {
        Method: 0, Function: 1, Constructor: 2, Field: 3, Variable: 4,
        Class: 5, Struct: 6, Module: 8, Property: 9, Constant: 14,
        Enum: 15, Keyword: 17, File: 20, Reference: 21, Snippet: 27,
      },
      register: () => {},
      setMonarchTokensProvider: () => {},
      setLanguageConfiguration: () => {},
      registerHoverProvider: () => {},
      registerDocumentFormattingEditProvider: () => {},
      registerDocumentRangeFormattingEditProvider: () => {},
      registerCompletionItemProvider: (lang, provider) => {
        completionProviders[lang] = provider;
      },
      registerSignatureHelpProvider: (lang, provider) => {
        signatureProviders[lang] = provider;
      },
    },
    editor: {
      defineTheme: () => {},
    },
  };

  const windowObj = {
    matchMedia: () => ({ matches: false }),
    monaco,
    ...extraWindow,
  };
  const documentObj = {
    body: { classList: { toggle() {}, contains: () => false } },
    getElementById: () => null,
    querySelector: () => null,
    addEventListener: () => {},
  };

  const source = fs.readFileSync(path.join(ROOT, 'js/editor.js'), 'utf8');
  const EditorManager = new Function(
    'window', 'document', 'monaco', 'setTimeout', 'clearTimeout',
    `${source}\nreturn window.EditorManager;`,
  )(windowObj, documentObj, monaco, () => 1, () => {});

  EditorManager._registerArduinoLanguage();
  EditorManager._registerAsmLanguage();

  return { EditorManager, completionProviders, signatureProviders, monaco, windowObj };
}

function makeModel(code, lineNumber, column) {
  const lines = code.split('\n');
  const line = lines[lineNumber - 1] || '';
  const before = line.slice(0, column - 1);
  const m = before.match(/[A-Za-z_]\w*$/);
  const word = m ? m[0] : '';
  return {
    model: {
      getValue: () => code,
      getLineContent: (ln) => lines[ln - 1] || '',
      getWordUntilPosition: () => ({
        word,
        startColumn: column - word.length,
        endColumn: column,
      }),
      getValueInRange: (r) => {
        const slice = lines.slice(r.startLineNumber - 1, r.endLineNumber);
        if (!slice.length) return '';
        if (slice.length === 1) return slice[0].slice(r.startColumn - 1, r.endColumn - 1);
        slice[0] = slice[0].slice(r.startColumn - 1);
        slice[slice.length - 1] = slice[slice.length - 1].slice(0, r.endColumn - 1);
        return slice.join('\n');
      },
    },
    position: { lineNumber, column },
  };
}

class FakeMobileElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.style = {};
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.value = '';
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.scrollTop = 0;
    this.innerHTML = '';
    this.textContent = '';
  }
  appendChild(child) { this.children.push(child); }
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }
  setAttribute(name, value) { this.attributes[name] = value; }
  dispatchEvent(event) {
    for (const handler of this.listeners[event.type] || []) handler(event);
    return true;
  }
  focus() {}
}

describe('enriched editor auto-suggestions', () => {
  it('registers completion & signature help providers for arduino, cpp, python, and asm', () => {
    const { completionProviders, signatureProviders } = loadEditorEnv();
    expect(completionProviders.arduino).toBeDefined();
    expect(completionProviders.cpp).toBeDefined();
    expect(completionProviders.python).toBeDefined();
    expect(completionProviders.asm).toBeDefined();
    expect(completionProviders.arduino.triggerCharacters).toContain('.');
    expect(signatureProviders.arduino).toBeDefined();
    expect(signatureProviders.cpp).toBeDefined();
  });

  it('completes built-in singletons (Serial., WiFi., Wire., LittleFS.) even with partial prefixes and pointer arrows', () => {
    const { completionProviders } = loadEditorEnv();

    // Serial. with empty suffix
    let m = makeModel('void setup() {\n  Serial.\n}', 2, 10);
    let labels = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions.map(s => s.label);
    expect(labels).toContain('begin');
    expect(labels).toContain('println');
    expect(labels).toContain('printf');

    // Partial prefix after dot (regression fix: previously broke when typing after ".")
    m = makeModel('void loop() {\n  WiFi.local\n}', 2, 13);
    labels = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions.map(s => s.label);
    expect(labels).toContain('localIP');
    expect(labels).toContain('begin');

    // Pointer arrow on WiFiClient*
    m = makeModel('WiFiClient *client;\nvoid loop() {\n  client->prin\n}', 3, 15);
    labels = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions.map(s => s.label);
    expect(labels).toContain('println');
    expect(labels).toContain('connected');

    // Chained gps.location.
    m = makeModel('TinyGPSPlus gps;\nvoid loop() {\n  gps.location.\n}', 3, 16);
    labels = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions.map(s => s.label);
    expect(labels).toContain('lat');
    expect(labels).toContain('lng');
    expect(labels).toContain('isValid');
  });

  it('does not pollute unknown variable types with Adafruit_GFX methods, while GFX displays keep them', () => {
    const { completionProviders } = loadEditorEnv();

    let m = makeModel('int count = 0;\nvoid loop() { count. }', 2, 21);
    let res = completionProviders.arduino.provideCompletionItems(m.model, m.position);
    expect(res.suggestions).toEqual([]);

    m = makeModel('String msg = "hi";\nvoid loop() { msg. }', 2, 19);
    let labels = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions.map(s => s.label);
    expect(labels).toContain('substring');
    expect(labels).toContain('trim');
    expect(labels).not.toContain('fillScreen');

    m = makeModel('Adafruit_SSD1306 display(128, 64);\nvoid setup() { display. }', 2, 24);
    labels = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions.map(s => s.label);
    expect(labels).toContain('clearDisplay');
    expect(labels).toContain('setCursor');
  });

  it('completes #include headers cleanly inside <...> and "..."', () => {
    const { completionProviders } = loadEditorEnv({
      ArduinoLibs: { CustomSensor: { includes: ['<CustomSensor.h>'], classes: ['CustomSensor'] } },
    });

    const m = makeModel('#include <WiF', 1, 14);
    const suggestions = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions;
    const wifiItem = suggestions.find(s => s.label === '<WiFi.h>');
    expect(wifiItem).toBeDefined();
    expect(wifiItem.insertText).toBe('WiFi.h>');
    expect(wifiItem.range.startColumn).toBe(11);
    expect(suggestions.some(s => s.label === '<CustomSensor.h>')).toBe(true);
  });

  it('extracts user-defined macros, functions, variables, and struct fields across project files', () => {
    const { EditorManager, completionProviders } = loadEditorEnv();
    EditorManager.files = {
      'config.h': { content: '#define SAMPLE_MS 250\nstruct Reading {\n  float tempC;\n  int humidity;\n};' },
      'sketch.ino': { content: 'Reading sensorData;\nvoid readAll(int channel) {}\nvoid loop() {\n  sam\n}' },
    };

    let m = makeModel('Reading sensorData;\nvoid readAll(int channel) {}\nvoid loop() {\n  sam\n}', 4, 6);
    let suggestions = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions;
    expect(suggestions.some(s => s.label === 'SAMPLE_MS')).toBe(true);
    expect(suggestions.some(s => s.label === 'readAll' && s.insertText === 'readAll(${1:channel})')).toBe(true);
    expect(suggestions.some(s => s.label === 'sensorData')).toBe(true);

    // User struct dot-completion
    m = makeModel('Reading sensorData;\nvoid loop() {\n  sensorData.\n}', 3, 14);
    suggestions = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions;
    expect(suggestions.map(s => s.label)).toEqual(['tempC', 'humidity']);
  });

  it('prioritizes argument context constants and connected circuit canvas pins without mutating highlight state', () => {
    const canvas = {
      highlightedPin: null,
      getBoardInst: () => ({ id: 'uno1', type: 'arduino_uno' }),
      components: [
        { id: 'uno1', type: 'arduino_uno', props: { label: 'Arduino Uno' } },
        { id: 'led1', type: 'led', props: { label: 'Status LED' } },
      ],
      wires: [
        { from: { instId: 'uno1', pinId: 'D13' }, to: { instId: 'led1', pinId: 'anode' } },
      ],
    };
    const { completionProviders } = loadEditorEnv({
      CircuitCanvas: canvas,
      ArduinoComponents: { COMPONENT_DEFS: { led: { name: 'LED' } } },
    });

    // Connected pin inside pinMode(
    let m = makeModel('void setup() { pinMode( ', 1, 24);
    let suggestions = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions;
    const pin13 = suggestions.find(s => s.label === '13');
    expect(pin13).toBeDefined();
    expect(pin13.detail).toContain('Status LED');
    expect(canvas.highlightedPin).toBeNull();

    // 2nd arg of pinMode -> OUTPUT prioritized at 00_0
    m = makeModel('void setup() { pinMode(13, O', 1, 29);
    suggestions = completionProviders.arduino.provideCompletionItems(m.model, m.position).suggestions;
    const outItem = suggestions.find(s => s.label === 'OUTPUT');
    expect(outItem.sortText.startsWith('00_')).toBe(true);
  });

  it('provides parameter signature help for core Arduino functions and object methods', () => {
    const { signatureProviders } = loadEditorEnv();

    let m = makeModel('void setup() { pinMode(13, ', 1, 28);
    let help = signatureProviders.arduino.provideSignatureHelp(m.model, m.position);
    expect(help).not.toBeNull();
    expect(help.value.signatures[0].label).toContain('pinMode');
    expect(help.value.activeParameter).toBe(1);

    m = makeModel('LiquidCrystal_I2C lcd(0x27, 16, 2);\nvoid loop() { lcd.setCursor(4, ', 2, 32);
    help = signatureProviders.arduino.provideSignatureHelp(m.model, m.position);
    expect(help).not.toBeNull();
    expect(help.value.signatures[0].label).toContain('LiquidCrystal_I2C.setCursor');
    expect(help.value.activeParameter).toBe(1);
  });

  it('provides enriched MicroPython and Assembly completions', () => {
    const { completionProviders } = loadEditorEnv();

    const pyModel = makeModel('from machine import Pin\nled = Pin(25, Pin.OUT)\ndef blink():\n    led.\n', 4, 9);
    const pySuggestions = completionProviders.python.provideCompletionItems(pyModel.model, pyModel.position).suggestions;
    expect(pySuggestions.map(s => s.label)).toContain('toggle');
    expect(pySuggestions.map(s => s.label)).toContain('on');

    const asmModel = makeModel('START: MVI A, 20H\nLOOP: JNZ ', 2, 11);
    const asmSuggestions = completionProviders.asm.provideCompletionItems(asmModel.model, asmModel.position).suggestions;
    expect(asmSuggestions.map(s => s.label)).toContain('START');
    expect(asmSuggestions.map(s => s.label)).toContain('MVI');
  });

  it('shows and applies live auto-suggestion chips in the mobile code editor', () => {
    const container = new FakeMobileElement('div');
    const document = {
      getElementById: (id) => (id === 'editor-container' ? container : null),
      createElement: (tagName) => new FakeMobileElement(tagName),
    };
    const windowObj = {};
    const source = fs.readFileSync(path.join(ROOT, 'js/editor.js'), 'utf8');
    const editor = new Function(
      'window', 'document', 'Event', 'setTimeout', 'clearTimeout',
      `${source}\nreturn window.EditorManager;`,
    )(windowObj, document, Event, () => 1, () => {});
    editor._initMobileEditor();

    const wrapper = container.children[1];
    const textarea = wrapper.children[1].children[1];
    const suggestBar = container.children[2];

    textarea.value = 'void loop() {\n  dig';
    textarea.selectionStart = textarea.selectionEnd = textarea.value.length;
    textarea.dispatchEvent(new Event('input'));

    expect(suggestBar.style.display).toBe('flex');
    const labels = suggestBar.children.map(btn => btn.textContent);
    expect(labels).toContain('digitalWrite');
    expect(labels).toContain('digitalRead');

    const writeChip = suggestBar.children.find(btn => btn.textContent === 'digitalWrite');
    writeChip.onclick({ preventDefault() {} });
    expect(editor.getCode()).toBe('void loop() {\n  digitalWrite(pin, HIGH);');
    // Cursor selects the first placeholder argument ("pin")
    expect(textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)).toBe('pin');
  });
});
