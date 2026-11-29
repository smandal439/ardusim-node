import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Wi-Fi Hotspot Module Canvas Rendering', () => {
  const windowObj = { ArduinoComponents: { COMPONENT_DEFS: {} } };
  const baseCode = readSrc('js/components/base.js');
  const commCode = readSrc('js/components/communication.js');

  const setupCode = `
    ${baseCode};
    ${commCode};
    return { COMPONENT_DEFS, defComp, formatResistance };
  `;
  const fn = new Function('window', setupCode);
  const { COMPONENT_DEFS, formatResistance } = fn(windowObj);

  const wifiComp = COMPONENT_DEFS['wifi_module'];

  it('is registered with valid metadata', () => {
    expect(wifiComp).toBeDefined();
    expect(wifiComp.id).toBe('wifi_module');
    expect(wifiComp.name).toBe('Wi-Fi Hotspot');
  });

  it('renders default long SSID without corrupted or unsupported characters', () => {
    const renderedTexts = [];
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      rotate: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      fillText: vi.fn((text) => {
        renderedTexts.push(text);
      }),
    };

    const inst = {
      id: 'wifi_1',
      x: 100,
      y: 100,
      width: 80,
      height: 80,
      props: {
        ssid: 'ArduSim_Network',
        channel: 6,
        security: 'WPA2-PSK',
      },
    };

    wifiComp.draw(mockCtx, inst, { isRunning: true });

    // Verify all rendered texts are clean and contain no mojibake
    for (const text of renderedTexts) {
      expect(text).not.toMatch(/[â€ÂÃÎ]/);
    }

    // Default SSID 'ArduSim_Network' is truncated cleanly with ellipsis '…'
    expect(renderedTexts).toContain('ArduSim_N\u2026');
    // Channel & security bottom label rendered with clean bullet dot
    expect(renderedTexts).toContain('CH:6 \u2022 WPA2-PSK');
  });

  it('renders hidden SSID cleanly without corrupted characters', () => {
    const renderedTexts = [];
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      beginPath: vi.fn(),
      rect: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      rotate: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      fillText: vi.fn((text) => {
        renderedTexts.push(text);
      }),
    };

    const inst = {
      id: 'wifi_1',
      x: 100,
      y: 100,
      width: 80,
      height: 80,
      props: {
        ssid: 'SecretNet',
        channel: 1,
        security: 'WPA2-PSK',
        hidden: true,
      },
    };

    wifiComp.draw(mockCtx, inst, { isRunning: false });

    // Verify no mojibake in any rendered string
    for (const text of renderedTexts) {
      expect(text).not.toMatch(/[â€ÂÃÎ]/);
    }
    expect(renderedTexts).toContain('\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022');
  });

  it('formatResistance in base.js formats Ohm values using valid Omega character', () => {
    expect(formatResistance(100)).toBe('100\u03A9');
    expect(formatResistance(2200)).toBe('2.2k\u03A9');
    expect(formatResistance(1000000)).toBe('1.0M\u03A9');
    expect(formatResistance(100)).not.toContain('Î©');
  });
});
