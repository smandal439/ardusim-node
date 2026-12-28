/**
 * test/asm_hex_tab.test.js — Unit tests for 8085/8051 assembler listings & Editor Hex Code tab
 * Run: node node_modules/vitest/vitest.mjs run test/asm_hex_tab.test.js
 */
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

function makeElement(id, tag = 'div') {
  const classes = new Set();
  const attrs = {};
  const listeners = {};
  return {
    id,
    tagName: tag.toUpperCase(),
    hidden: false,
    textContent: '',
    innerHTML: '',
    value: '',
    style: {},
    dataset: {},
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c); else classes.add(c);
        } else if (force) {
          classes.add(c);
        } else {
          classes.delete(c);
        }
      },
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => attrs[k] ?? null,
    addEventListener: (ev, fn) => {
      listeners[ev] = listeners[ev] || [];
      listeners[ev].push(fn);
    },
    dispatch: (ev, payload = {}) => {
      (listeners[ev] || []).forEach(fn => fn({ target: { closest: () => null }, ...payload }));
    },
    querySelectorAll: () => [],
  };
}

function loadScript(relPath, win, doc) {
  const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const fn = new Function('window', 'document', 'localStorage', 'navigator', src);
  fn(win, doc, win.localStorage, win.navigator);
}

describe('8085 & 8051 Assembler Listings', () => {
  let win;

  beforeEach(() => {
    win = { localStorage: { getItem: () => null, setItem: () => {} }, navigator: { clipboard: { writeText: async () => {} } } };
    loadScript('js/libraries/intel8085_assembler.js', win, {});
    loadScript('js/libraries/intel8051_assembler.js', win, {});
    loadScript('js/libraries/intel8051_c.js', win, {});
  });

  it('produces per-line address and resolved hex bytes for Intel 8085 with ORG and forward labels', () => {
    const src = [
      '; 8085 test program',
      '        ORG 5000H',
      'START:  MVI A, 20H',
      '        JMP DONE',
      '        NOP',
      'DONE:   HLT',
      '        END',
    ].join('\n');

    const res = win.Intel8085Assembler.assemble(src);
    expect(res.errors).toEqual([]);
    expect(res.entryPoint).toBe(0x5000);
    expect(res.labels.START).toBe(0x5000);
    expect(res.labels.DONE).toBe(0x5006);

    const byLine = Object.fromEntries(res.listing.map(r => [r.line, r]));
    expect(byLine[1].addr).toBeNull();
    expect(byLine[1].bytes).toEqual([]);

    expect(byLine[2].addr).toBe(0x5000);
    expect(byLine[2].directive).toBe('ORG');

    expect(byLine[3].addr).toBe(0x5000);
    expect(byLine[3].bytes).toEqual([0x3E, 0x20]);

    // JMP DONE -> C3 06 50 (little-endian 5006H)
    expect(byLine[4].addr).toBe(0x5002);
    expect(byLine[4].bytes).toEqual([0xC3, 0x06, 0x50]);

    expect(byLine[5].addr).toBe(0x5005);
    expect(byLine[5].bytes).toEqual([0x00]);

    expect(byLine[6].addr).toBe(0x5006);
    expect(byLine[6].bytes).toEqual([0x76]);
  });

  it('handles code before ORG in Intel 8085 without losing pass-2 addresses', () => {
    const src = [
      '        JMP MAIN',
      '        ORG 0100H',
      'MAIN:   MVI B, 05H',
      '        HLT',
    ].join('\n');

    const res = win.Intel8085Assembler.assemble(src);
    expect(res.errors).toEqual([]);
    expect(res.labels.MAIN).toBe(0x0100);
    expect(res.segments.length).toBe(2);
    expect(res.segments[0].addr).toBe(0x0000);
    expect(res.segments[0].data).toEqual([0xC3, 0x00, 0x01]);
    expect(res.segments[1].addr).toBe(0x0100);
    expect(res.segments[1].data).toEqual([0x06, 0x05, 0x76]);
  });

  it('produces per-line address, bytes, and segments for Intel 8051 with multi-ORG', () => {
    const src = [
      '        ORG 0000H',
      '        LJMP MAIN',
      '        ORG 0030H',
      'MAIN:   CLR P1.7',
      '        SETB P1.7',
      '        SJMP MAIN',
      '        END',
    ].join('\n');

    const res = win.Intel8051Assembler.assemble(src);
    expect(res.errors).toEqual([]);
    expect(res.labels.MAIN).toBe(0x0030);
    expect(res.segments.length).toBe(2);
    expect(res.segments[0]).toEqual({ addr: 0x0000, data: [0x02, 0x00, 0x30] });
    expect(res.segments[1].addr).toBe(0x0030);
    expect(res.segments[1].data).toEqual([0xC2, 0x97, 0xD2, 0x97, 0x80, 0xFA]);

    const byLine = Object.fromEntries(res.listing.map(r => [r.line, r]));
    expect(byLine[2].addr).toBe(0x0000);
    expect(byLine[2].bytes).toEqual([0x02, 0x00, 0x30]);
    expect(byLine[4].addr).toBe(0x0030);
    expect(byLine[4].bytes).toEqual([0xC2, 0x97]);
    expect(byLine[5].addr).toBe(0x0032);
    expect(byLine[5].bytes).toEqual([0xD2, 0x97]);
    expect(byLine[6].addr).toBe(0x0034);
    expect(byLine[6].bytes).toEqual([0x80, 0xFA]);
  });
});

describe('Editor Hex Code Tab UI & Integration', () => {
  let dom;
  let win;
  let doc;

  beforeEach(() => {
    dom = {
      'editor-mode-code': makeElement('editor-mode-code', 'button'),
      'editor-mode-ladder': makeElement('editor-mode-ladder', 'button'),
      'editor-mode-st': makeElement('editor-mode-st', 'button'),
      'editor-mode-hex': makeElement('editor-mode-hex', 'button'),
      'btn-mobile-hex': makeElement('btn-mobile-hex', 'button'),
      'editor-container': makeElement('editor-container'),
      'editor-tabs': makeElement('editor-tabs'),
      'asm-hex-viewer': makeElement('asm-hex-viewer', 'section'),
      'asm-hex-arch': makeElement('asm-hex-arch', 'span'),
      'asm-hex-stats': makeElement('asm-hex-stats', 'span'),
      'asm-hex-errors': makeElement('asm-hex-errors'),
      'asm-hex-content': makeElement('asm-hex-content'),
      'btn-asm-hex-copy': makeElement('btn-asm-hex-copy', 'button'),
      'btn-asm-hex-download': makeElement('btn-asm-hex-download', 'button'),
      'btn-format-code': makeElement('btn-format-code', 'button'),
      'editor-lang': makeElement('editor-lang', 'span'),
    };
    dom['editor-mode-hex'].hidden = true;
    dom['btn-mobile-hex'].hidden = true;
    dom['asm-hex-viewer'].hidden = true;

    doc = {
      getElementById: (id) => dom[id] || null,
      createElement: (tag) => makeElement('', tag),
      body: makeElement('body'),
    };
    win = {
      localStorage: { getItem: () => null, setItem: () => {} },
      navigator: { clipboard: { writeText: async () => {} } },
      App: {
        _activeBoard: 0,
        _selectedBoard: 'arduino_uno',
        sim: { board: 'arduino_uno' },
        plcEditor: { program: { mode: 'code' }, setMode: () => {} },
        showToast: () => {},
      },
    };

    loadScript('js/libraries/intel8085_assembler.js', win, doc);
    loadScript('js/libraries/intel8051_assembler.js', win, doc);
    loadScript('js/libraries/intel8051_c.js', win, doc);
    loadScript('js/editor.js', win, doc);
  });

  it('contains Hex Code tab and viewer markup in index.html', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('id="editor-mode-hex"');
    expect(html).toContain('id="asm-hex-viewer"');
    expect(html).toContain('id="btn-mobile-hex"');
    expect(html).toContain('id="asm-hex-content"');
  });

  it('shows Hex Code tab only for Intel 8085 and Intel 8051 boards', () => {
    const em = win.EditorManager;
    em.files = { 'sketch.ino': { content: 'void setup(){} void loop(){}' } };
    em.activeFile = 'sketch.ino';

    win.App._selectedBoard = 'arduino_uno';
    win.App.sim.board = 'arduino_uno';
    em.syncHexModeTab();
    expect(dom['editor-mode-hex'].hidden).toBe(true);
    expect(dom['btn-mobile-hex'].hidden).toBe(true);
    expect(dom['editor-lang'].textContent).toBe('Arduino C++');

    win.App._selectedBoard = 'intel_8085';
    win.App.sim.board = 'intel_8085';
    em.files = { 'sketch.asm': { content: 'MVI A, 20H\nHLT' } };
    em.activeFile = 'sketch.asm';
    em.syncHexModeTab();
    expect(dom['editor-mode-hex'].hidden).toBe(false);
    expect(dom['btn-mobile-hex'].hidden).toBe(false);
    expect(dom['editor-lang'].textContent).toBe('Intel 8085 Assembly');

    win.App._selectedBoard = 'intel_8051';
    win.App.sim.board = 'intel_8051';
    em.files = { 'sketch.asm': { content: 'ORG 0000H\nCLR P1.7\nEND' } };
    em.syncHexModeTab();
    expect(dom['editor-mode-hex'].hidden).toBe(false);
    expect(dom['editor-lang'].textContent).toBe('Intel 8051 Assembly');

    // Switching back to non-8085/8051 exits hex mode and hides the tab
    em.setHexMode(true);
    expect(em._hexMode).toBe(true);
    win.App._selectedBoard = 'esp32_devkit_v1';
    win.App.sim.board = 'esp32_devkit_v1';
    em.syncHexModeTab();
    expect(dom['editor-mode-hex'].hidden).toBe(true);
    expect(em._hexMode).toBe(false);
    expect(dom['asm-hex-viewer'].hidden).toBe(true);
  });

  it('renders 8085 listing, hex dump, and Intel HEX accurately when Hex Code tab is activated', () => {
    const em = win.EditorManager;
    win.App._selectedBoard = 'intel_8085';
    win.App.sim.board = 'intel_8085';
    em.files = {
      'sketch.asm': {
        content: 'ORG 2000H\nMVI A, 55H\nOUT 01H\nHLT',
      },
    };
    em.activeFile = 'sketch.asm';

    em.setHexMode(true);
    expect(dom['asm-hex-viewer'].hidden).toBe(false);
    expect(dom['editor-container'].hidden).toBe(true);
    expect(dom['asm-hex-arch'].textContent).toBe('Intel 8085');
    expect(dom['asm-hex-stats'].textContent).toContain('5 bytes');
    expect(dom['asm-hex-stats'].textContent).toContain('ORG 2000H');
    expect(dom['asm-hex-content'].innerHTML).toContain('3E 55');
    expect(dom['asm-hex-content'].innerHTML).toContain('D3 01');
    expect(dom['asm-hex-content'].innerHTML).toContain('76');
    expect(dom['editor-lang'].textContent).toBe('Intel 8085 Machine Hex');

    // Verify Intel HEX record format & checksum
    // :05 2000 00 3E 55 D3 01 76 -> sum = 05+20+00+00+3E+55+D3+01+76 = 0x202 -> (-0x02) & 0xFF = FE
    em._hexViewFormat = 'ihex';
    em._renderHexContent();
    expect(dom['asm-hex-content'].innerHTML).toContain(':052000003E55D30176FE');
    expect(dom['asm-hex-content'].innerHTML).toContain(':00000001FF');

    // Verify Hex Dump view
    em._hexViewFormat = 'dump';
    em._renderHexContent();
    expect(dom['asm-hex-content'].innerHTML).toContain('2000:  3E 55 D3 01 76');
  });

  it('renders 8051 listing and supports Keil C51 sources on Intel 8051', () => {
    const em = win.EditorManager;
    win.App._selectedBoard = 'intel_8051';
    win.App.sim.board = 'intel_8051';
    em.files = {
      'sketch.c': {
        content: '#include <reg51.h>\nsbit LED = P1^7;\nvoid main(void) { while(1) { LED = 0; } }',
      },
    };
    em.activeFile = 'sketch.c';

    em.setHexMode(true);
    expect(dom['asm-hex-arch'].textContent).toBe('Intel 8051 (C51 → ASM)');
    expect(dom['asm-hex-errors'].hidden).toBe(true);
    expect(dom['asm-hex-content'].innerHTML).toContain('C2 97');
  });

  it('surfaces assembly errors in the Hex Code viewer error banner', () => {
    const em = win.EditorManager;
    win.App._selectedBoard = 'intel_8085';
    win.App.sim.board = 'intel_8085';
    em.files = {
      'sketch.asm': {
        content: 'MVI A, 10H\nBADOP A, B\nHLT',
      },
    };
    em.activeFile = 'sketch.asm';

    em.setHexMode(true);
    expect(dom['asm-hex-errors'].hidden).toBe(false);
    expect(dom['asm-hex-errors'].textContent).toContain('Line 2: Unknown instruction: BADOP');
  });
});
