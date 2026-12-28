import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeRecordingCtx() {
  const ops = [];
  const stateStack = [];
  let tx = 0;
  let ty = 0;
  let activeClip = null;

  const ctx = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '10px monospace',
    textAlign: 'left',
    textBaseline: 'top',
    globalAlpha: 1,
    shadowColor: 'transparent',
    shadowBlur: 0,
    imageSmoothingEnabled: true,
    save() {
      stateStack.push({ tx, ty, activeClip });
    },
    restore() {
      const prev = stateStack.pop();
      if (prev) {
        tx = prev.tx;
        ty = prev.ty;
        activeClip = prev.activeClip;
      }
    },
    translate(dx, dy) {
      tx += dx;
      ty += dy;
    },
    beginPath() {
      this._lastPathRect = null;
    },
    rect(x, y, w, h) {
      this._lastPathRect = { x: tx + x, y: ty + y, w, h };
    },
    clip() {
      if (this._lastPathRect) {
        activeClip = this._lastPathRect;
        ops.push({ op: 'clip', ...activeClip });
      }
    },
    arc() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    strokeRect() {},
    fillRect(x, y, w, h) {
      ops.push({
        op: 'fillRect',
        x: tx + x,
        y: ty + y,
        w,
        h,
        fillStyle: this.fillStyle,
        alpha: this.globalAlpha,
        clip: activeClip,
      });
    },
    fillText(text, x, y) {
      ops.push({
        op: 'fillText',
        text: String(text),
        x: tx + x,
        y: ty + y,
        clip: activeClip,
      });
    },
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };
  return { ctx, ops };
}

describe('Enhanced OLED Display & Boundary Clipping', () => {
  let windowObj;

  beforeEach(() => {
    windowObj = {
      ArduinoLibs: {},
      ArduinoComponents: { COMPONENT_DEFS: {} },
      addEventListener() {},
      removeEventListener() {},
    };
    global.window = windowObj;
    global.document = {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ style: {}, getContext: () => null }),
      addEventListener() {},
      removeEventListener() {},
    };

    const scripts = [
      'js/libraries/cpp_types.js',
      'js/components/base.js',
      'js/components/output.js',
      'js/components/sensors.js',
      'js/libraries/wire.js',
      'js/libraries/adafruit_gfx.js',
      'js/libraries/adafruit_ssd1306.js',
      'js/simulator.js',
    ];
    const loader = new Function(
      'window',
      'document',
      scripts.map(readSrc).join('\n;\n'),
    );
    loader(windowObj, global.document);
  });

  it('defines oled_ssd1306 with full 128x64 screen capacity, color variants, and bottom I2C pins', () => {
    const def = windowObj.ArduinoComponents.COMPONENT_DEFS.oled_ssd1306;
    expect(def).toBeDefined();
    expect(def.width).toBe(132);
    expect(def.height).toBe(96);
    expect(def.defaultProps.color).toBe('cyan');
    expect(def.pins.map((p) => p.id)).toEqual(['gnd', 'vcc', 'scl', 'sda']);
    expect(def.pins.every((p) => p.y === 96)).toBe(true);
    const colorCtrl = def.interactive.find((c) => c.field === 'color');
    expect(colorCtrl).toBeDefined();
    expect(colorCtrl.options.map((o) => o.value)).toEqual(['cyan', 'yellow_blue', 'white', 'green']);
  });

  it('rasterizeOledText strictly clamps pixels inside 128x64 and supports inverted bg + degree symbol', () => {
    const { rasterizeOledText } = windowObj.ArduinoComponents;
    const pixels = new Uint8Array(128 * 64);

    // Draw text extending off all four edges
    rasterizeOledText(pixels, 128, 64, -4, -3, 'ABC', 1, 1);
    rasterizeOledText(pixels, 128, 64, 118, 59, 'OVERFLOW', 1, 1);
    expect(pixels.length).toBe(128 * 64);
    expect(pixels.some((v) => v === 1)).toBe(true);

    // Inverted fg=0 on bg=1 ('A' = [0x7C, 0x12, 0x11, 0x12, 0x7C])
    const invPixels = new Uint8Array(128 * 64);
    rasterizeOledText(invPixels, 128, 64, 0, 0, 'A', 1, 0, 1);
    // Cell (0..5, 0..7) should have lit background pixels and unlit glyph pixels
    expect(invPixels[0 * 128 + 0]).toBe(1); // top-left corner of 'A' is 0 in glyph -> background 1
    expect(invPixels[0 * 128 + 2]).toBe(0); // top apex of 'A' (col 2, row 0) -> dark fg 0
    expect(invPixels[4 * 128 + 2]).toBe(0); // crossbar of 'A' (col 2, row 4) -> dark fg 0
    expect(invPixels[1 * 128 + 2]).toBe(1); // hollow under apex (col 2, row 1) -> background 1

    // Degree symbol (char)247
    const degPixels = new Uint8Array(128 * 64);
    rasterizeOledText(degPixels, 128, 64, 10, 10, String.fromCharCode(247), 1, 1);
    expect(degPixels.some((v) => v === 1)).toBe(true);
  });

  it('oled_ssd1306 draw() clips framebuffer and out-of-bounds text strictly to (2, 11, 128, 64)', () => {
    const def = windowObj.ArduinoComponents.COMPONENT_DEFS.oled_ssd1306;
    const { ctx, ops } = makeRecordingCtx();

    const inst = {
      x: 10,
      y: 20,
      props: { address: '0x3C', color: 'yellow_blue' },
      runtimeState: {
        oled: {
          power: true,
          invert: false,
          dimmed: true,
          contrast: 200,
          pixels: new Uint8Array(128 * 64),
          texts: [
            { x: 0, y: 56, text: 'BOTTOM LINE FITS IN 64PX!', size: 1, color: 1 },
            { x: 110, y: 58, text: 'TOO LONG & LOW', size: 2, color: 1 },
          ],
        },
      },
    };

    def.draw(ctx, inst, { isRunning: true });

    const screenClip = ops.find((o) => o.op === 'clip' && o.w === 128 && o.h === 64);
    expect(screenClip).toBeDefined();
    expect(screenClip.x).toBe(12); // inst.x + 2
    expect(screenClip.y).toBe(31); // inst.y + 11

    // All pixel rects rendered inside the framebuffer clip must remain within [12..140) x [31..95)
    const clippedRects = ops.filter(
      (o) => o.op === 'fillRect' && o.clip && o.clip.w === 128 && o.clip.h === 64,
    );
    expect(clippedRects.length).toBeGreaterThan(0);
    for (const r of clippedRects) {
      expect(r.x).toBeGreaterThanOrEqual(12);
      expect(r.y).toBeGreaterThanOrEqual(31);
      expect(r.x + r.w).toBeLessThanOrEqual(140);
      expect(r.y + r.h).toBeLessThanOrEqual(95);
    }

    // Yellow top row (y < 16 -> screen y 31..46) vs Blue bottom rows (y >= 16 -> screen y 47..95)
    const bottomRowRects = clippedRects.filter((r) => r.y >= 31 + 56);
    expect(bottomRowRects.length).toBeGreaterThan(0);
    expect(bottomRowRects[0].fillStyle).toBe('rgb(56,189,248)');
  });

  it('oled_ssd1306 standby screen is clipped inside the 128x64 active area', () => {
    const def = windowObj.ArduinoComponents.COMPONENT_DEFS.oled_ssd1306;
    const { ctx, ops } = makeRecordingCtx();

    def.draw(ctx, { x: 0, y: 0, props: { address: '0x3D' }, runtimeState: {} }, { isRunning: false });

    const standbyTexts = ops.filter((o) => o.op === 'fillText' && o.text.includes('SSD1306'));
    expect(standbyTexts.length).toBe(1);
    expect(standbyTexts[0].clip).toEqual({ x: 2, y: 11, w: 128, h: 64 });
  });

  it('Adafruit_SSD1306 wraps text at 128px, handles newlines, respects setTextWrap(false), and formats floats/bases', async () => {
    const sim = new windowObj.ArduinoSimulator();
    windowObj.App = { sim };
    const events = [];
    sim._emitEvent = (type, data) => events.push({ type, data });

    const sketchCode = `
      #include <Wire.h>
      #include <Adafruit_SSD1306.h>
      Adafruit_SSD1306 display(128, 64, &Wire, -1);

      void setup() {
        display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
        display.clearDisplay();
        display.setTextSize(1);
        display.setTextColor(SSD1306_WHITE);
        display.setCursor(0, 18);
        display.print("> ");
        display.println("Bollywood Gaane Purane");
        display.print("A\\nB");
        display.setTextWrap(false);
        display.setCursor(0, 40);
        display.print("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
        display.setCursor(0, 50);
        display.print(12.345, 2);
        display.print(" ");
        display.print(255, HEX);
        display.print(" ");
        display.print(5, BIN);
        display.display();
      }
      void loop() {}
    `;

    const res = await sim.compile(sketchCode);
    expect(res.ok).toBe(true);
    const { vals, fn } = sim._compiledCtx;
    await fn(...vals).setup();

    const prints = events.filter((e) => e.type === 'oled_draw' && e.data.op === 'print').map((e) => e.data);

    // "> " at (0, 18), then "Bollywood Gaane Pur" (19 chars -> x=12..126) at (12, 18), then "ane" wrapped to (0, 26)
    expect(prints.some((p) => p.text === 'Bollywood Gaane Pur' && p.cursor.col === 12 && p.cursor.row === 18)).toBe(true);
    expect(prints.some((p) => p.text === 'ane' && p.cursor.col === 0 && p.cursor.row === 26)).toBe(true);

    // "A\nB" after println -> started at (0, 34), "B" on (0, 42)
    expect(prints.some((p) => p.text === 'A' && p.cursor.col === 0 && p.cursor.row === 34)).toBe(true);
    expect(prints.some((p) => p.text === 'B' && p.cursor.col === 0 && p.cursor.row === 42)).toBe(true);

    // setTextWrap(false) keeps 26-char string on one line (canvas clip prevents overflow)
    expect(prints.some((p) => p.text === 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' && p.cursor.col === 0 && p.cursor.row === 40)).toBe(true);

    // Number formatting
    expect(prints.some((p) => p.text === '12.35')).toBe(true);
    expect(prints.some((p) => p.text === 'FF')).toBe(true);
    expect(prints.some((p) => p.text === '101')).toBe(true);
  });

  it('u8g2_oled clips standby and live framebuffer output inside its display boundary', () => {
    const def = windowObj.ArduinoComponents.COMPONENT_DEFS.u8g2_oled;
    expect(def).toBeDefined();
    const { ctx, ops } = makeRecordingCtx();

    def.draw(
      ctx,
      {
        x: 0,
        y: 0,
        props: {},
        runtimeState: {
          u8g2: {
            power: true,
            _version: 1,
            pixels: new Uint8Array(128 * 64),
            texts: [{ x: 0, y: 0, text: 'U8G2 LONG TEXT STRING OVERFLOW', size: 1, color: 1 }],
          },
        },
      },
      { isRunning: true },
    );

    const screenClip = ops.find((o) => o.op === 'clip' && o.w === 56 && o.h === 28);
    expect(screenClip).toBeDefined();
    const clippedRects = ops.filter(
      (o) => o.op === 'fillRect' && o.clip && o.clip.w === 56 && o.clip.h === 28,
    );
    expect(clippedRects.length).toBeGreaterThan(0);
    for (const r of clippedRects) {
      expect(r.x).toBeGreaterThanOrEqual(4);
      expect(r.y).toBeGreaterThanOrEqual(3);
      expect(r.x + r.w).toBeLessThanOrEqual(60);
      expect(r.y + r.h).toBeLessThanOrEqual(31);
    }
  });
});
