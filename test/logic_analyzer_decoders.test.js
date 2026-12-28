import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

global.window = {};
global.ResizeObserver = class { observe() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

const root = path.resolve(__dirname, '..');

beforeAll(() => {
  const src = fs.readFileSync(path.join(root, 'js/logic-analyzer.js'), 'utf8');
  eval(src + '\nwindow.LogicAnalyzer = LogicAnalyzer;');
});

function makeLA() {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return () => undefined;
    },
    set() { return true; },
  });
  const canvasEl = {
    width: 800, height: 300, parentElement: null, style: {},
    getContext: () => ctx,
    addEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  return new window.LogicAnalyzer(canvasEl);
}

describe('Logic Analyzer protocol decoders', () => {
  it('decodes SPI Mode 0 bytes with CS framing for both MOSI and MISO', () => {
    const la = makeLA();
    const sck = [{ t: 0, v: 0 }];
    const mosi = [{ t: 0, v: 0 }];
    const miso = [{ t: 0, v: 0 }];
    const cs = [{ t: 0, v: 1 }, { t: 0.5, v: 0 }];

    // Clock out 0xA5 on MOSI and 0x3C on MISO (MSB first)
    const txByte = 0xA5;
    const rxByte = 0x3C;
    let t = 1.0;
    for (let i = 7; i >= 0; i--) {
      mosi.push({ t, v: (txByte >> i) & 1 });
      miso.push({ t, v: (rxByte >> i) & 1 });
      sck.push({ t: t + 0.1, v: 1 });
      sck.push({ t: t + 0.2, v: 0 });
      t += 0.3;
    }
    cs.push({ t: t + 0.2, v: 1 });

    const pkts = la._decodeSPI(sck, mosi, miso, cs, 0);
    expect(pkts).toHaveLength(1);
    expect(pkts[0].mosiVal).toBe(0xA5);
    expect(pkts[0].misoVal).toBe(0x3C);
    expect(pkts[0].label).toBe('TX:0xA5 RX:0x3C');
  });

  it('decodes SPI Mode 3 (CPOL=1, CPHA=1) on rising edges', () => {
    const la = makeLA();
    const sck = [{ t: 0, v: 1 }];
    const mosi = [{ t: 0, v: 0 }];
    const txByte = 0x5A;
    let t = 1.0;
    for (let i = 7; i >= 0; i--) {
      sck.push({ t, v: 0 }); // leading falling edge
      mosi.push({ t: t + 0.02, v: (txByte >> i) & 1 });
      sck.push({ t: t + 0.1, v: 1 }); // trailing rising edge samples
      t += 0.2;
    }
    const pkts = la._decodeSPI(sck, mosi, null, null, 3);
    expect(pkts).toHaveLength(1);
    expect(pkts[0].mosiVal).toBe(0x5A);
  });

  it('decodes 1-Wire reset + presence and ROM command byte 0xCC (SKIP_ROM)', () => {
    const la = makeLA();
    const dq = [{ t: 0, v: 1 }];
    // Reset pulse: 480us LOW, then presence pulse 70us later for 100us
    dq.push({ t: 1.0, v: 0 }, { t: 1.48, v: 1 });
    dq.push({ t: 1.55, v: 0 }, { t: 1.65, v: 1 });

    // Send 0xCC (11001100) LSB first: 0, 0, 1, 1, 0, 0, 1, 1
    let t = 2.0;
    const byteVal = 0xCC;
    for (let b = 0; b < 8; b++) {
      const bit = (byteVal >> b) & 1;
      const lowDur = bit ? 0.006 : 0.060;
      dq.push({ t, v: 0 }, { t: t + lowDur, v: 1 });
      t += 0.08;
    }

    const pkts = la._decodeOneWire(dq);
    expect(pkts).toHaveLength(2);
    expect(pkts[0].type).toBe('reset');
    expect(pkts[0].presence).toBe(true);
    expect(pkts[0].label).toBe('RST [PRESENCE]');
    expect(pkts[1].type).toBe('data');
    expect(pkts[1].byteVal).toBe(0xCC);
    expect(pkts[1].label).toBe('0xCC (SKIP_ROM)');
  });

  it('decodes UART 8N1 frames cleanly', () => {
    const la = makeLA();
    const baud = 9600;
    const bitMs = 1000 / baud;
    const samples = [{ t: 0, v: 1 }];
    const byteVal = 0x41; // 'A'
    let t = 1.0;
    samples.push({ t, v: 0 }); // start bit
    t += bitMs;
    for (let b = 0; b < 8; b++) {
      samples.push({ t, v: (byteVal >> b) & 1 });
      t += bitMs;
    }
    samples.push({ t, v: 1 }); // stop bit

    const pkts = la._decodeUART(samples, baud);
    expect(pkts).toHaveLength(1);
    expect(pkts[0].byteVal).toBe(0x41);
    expect(pkts[0].valid).toBe(true);
    expect(pkts[0].label).toBe("'A' (0x41)");
  });
});
