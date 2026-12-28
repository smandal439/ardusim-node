import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

beforeAll(() => {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
  };
  const code = [
    readSrc('js/libraries/cpp_types.js'),
    readSrc('js/libraries/wire.js'),
    readSrc('js/simulator.js'),
  ].join('\n;\n');
  const fn = new Function('window', code + '\n;window.ArduinoSimulator = ArduinoSimulator;');
  fn(global.window);
});

describe('C++ Transpiler & I2C Bus Routing Upgrades', () => {
  it('expands function-like #define macros, enums, constexpr, and static_cast', async () => {
    const sim = new global.window.ArduinoSimulator();
    const cpp = `
      #define SQ(x) ((x) * (x))
      #define CLAMP_ADD(a, b) ((a) + (b))
      constexpr int SCALE = 2;
      enum State { IDLE = 0, ACTIVE = 3, DONE };
      int compute(int v) {
        return static_cast<int>(SQ(v) + CLAMP_ADD(ACTIVE, DONE) * SCALE);
      }
    `;
    const js = sim.transpile(cpp);
    expect(js).not.toContain('constexpr');
    expect(js).not.toContain('static_cast');
    const runner = new Function(js + '\nreturn { IDLE, ACTIVE, DONE, compute };');
    const mod = runner();
    expect(mod.IDLE).toBe(0);
    expect(mod.ACTIVE).toBe(3);
    expect(mod.DONE).toBe(4);
    expect(mod.compute(5)).toBe(25 + (3 + 4) * 2);
  });

  it('returns 0 (ACK) for present I2C devices and 2 (NACK) for missing addresses in Wire.endTransmission()', () => {
    const sim = new global.window.ArduinoSimulator();
    global.window.CircuitCanvas = {
      components: [
        { id: 'oled1', type: 'oled_ssd1306', props: { address: '0x3C' }, runtimeState: {} },
        { id: 'ina1', type: 'ina219', props: { address: '0x41' }, runtimeState: {} },
      ],
      wires: [],
    };
    const wireApi = global.window.ArduinoLibs.Wire.runtime(sim);
    wireApi.wireBegin();

    wireApi.wireBeginTransmission(0x3C);
    expect(wireApi.wireEndTransmission()).toBe(0);

    wireApi.wireBeginTransmission(0x41);
    expect(wireApi.wireEndTransmission()).toBe(0);

    wireApi.wireBeginTransmission(0x50);
    expect(wireApi.wireEndTransmission()).toBe(2);

    global.window.CircuitCanvas = null;
  });
});
