import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

beforeAll(() => {
  global.window = {
    ArduinoComponents: { COMPONENT_DEFS: {} },
  };
  const src = fs.readFileSync(path.join(ROOT, 'js/electrical.js'), 'utf8');
  eval(src + '\nwindow.ElectricalEngine = ElectricalEngine;');
});

function w(a, ap, b, bp) {
  return { from: { instId: a, pinId: ap }, to: { instId: b, pinId: bp } };
}

describe('ElectricalEngine nonlinear diode & transient RC/RL upgrades', () => {
  it('models 0.65V silicon diode forward drop and reverse blocking', () => {
    const engine = new window.ElectricalEngine();
    const pwr = { id: 'p1', type: 'power_5v', props: {}, runtimeState: {} };
    const d1 = { id: 'd1', type: 'diode_1n4007', props: {}, runtimeState: {} };
    const r1 = { id: 'r1', type: 'resistor', props: { value: 1, unit: 'kΩ' }, runtimeState: {} };
    const gnd = { id: 'g1', type: 'power_gnd', props: {}, runtimeState: {} };

    engine.buildGraph([pwr, d1, r1, gnd], [
      w('p1', 'vcc', 'd1', 'anode'),
      w('d1', 'cathode', 'r1', 'p1'),
      w('r1', 'p2', 'g1', 'gnd'),
    ]);
    engine.solve();

    expect(d1.runtimeState.conducting).toBe(true);
    const vOut = engine.getVoltageAtPin('r1', 'p1');
    // 5.0V - 0.65V = 4.35V across 1kΩ / (1kΩ + 1Ω)
    expect(vOut).toBeGreaterThan(4.25);
    expect(vOut).toBeLessThan(4.42);

    // Reverse bias: cathode at 5V, anode pulled to GND via 1kΩ
    engine.buildGraph([pwr, d1, r1, gnd], [
      w('p1', 'vcc', 'd1', 'cathode'),
      w('d1', 'anode', 'r1', 'p1'),
      w('r1', 'p2', 'g1', 'gnd'),
    ]);
    engine.solve();
    expect(d1.runtimeState.conducting).toBe(false);
    expect(engine.getVoltageAtPin('d1', 'anode')).toBeCloseTo(0, 3);
  });

  it('converges across two series diodes (~1.30V total drop)', () => {
    const engine = new window.ElectricalEngine();
    const pwr = { id: 'p1', type: 'power_5v', props: {}, runtimeState: {} };
    const d1 = { id: 'd1', type: 'diode_1n4007', props: {}, runtimeState: {} };
    const d2 = { id: 'd2', type: 'diode_1n4007', props: {}, runtimeState: {} };
    const r1 = { id: 'r1', type: 'resistor', props: { value: 1, unit: 'kΩ' }, runtimeState: {} };
    const gnd = { id: 'g1', type: 'power_gnd', props: {}, runtimeState: {} };

    engine.buildGraph([pwr, d1, d2, r1, gnd], [
      w('p1', 'vcc', 'd1', 'anode'),
      w('d1', 'cathode', 'd2', 'anode'),
      w('d2', 'cathode', 'r1', 'p1'),
      w('r1', 'p2', 'g1', 'gnd'),
    ]);
    engine.solve();

    expect(d1.runtimeState.conducting).toBe(true);
    expect(d2.runtimeState.conducting).toBe(true);
    const vOut = engine.getVoltageAtPin('r1', 'p1');
    expect(vOut).toBeCloseTo(3.7, 1);
  });

  it('simulates RC capacitor charging curve via solveTransient(dt)', () => {
    const engine = new window.ElectricalEngine();
    const pwr = { id: 'p1', type: 'power_5v', props: {}, runtimeState: {} };
    const r1 = { id: 'r1', type: 'resistor', props: { value: 1, unit: 'kΩ' }, runtimeState: {} };
    const c1 = { id: 'c1', type: 'capacitor', props: { value: 100, unit: 'µF' }, runtimeState: {} };
    const gnd = { id: 'g1', type: 'power_gnd', props: {}, runtimeState: {} };

    // RC = 1kΩ * 100µF = 0.1s -> at t = 0.1s, Vc ≈ 5 * (1 - e^-1) ≈ 3.16V
    engine.buildGraph([pwr, r1, c1, gnd], [
      w('p1', 'vcc', 'r1', 'p1'),
      w('r1', 'p2', 'c1', 'pos'),
      w('c1', 'neg', 'g1', 'gnd'),
    ]);

    for (let step = 0; step < 100; step++) {
      engine.solveTransient(null, 0.001); // 100 * 1ms = 0.1s
    }

    const vCap = engine.getVoltageAtPin('c1', 'pos');
    expect(vCap).toBeGreaterThan(3.05);
    expect(vCap).toBeLessThan(3.25);
    expect(c1.runtimeState.energy).toBeGreaterThan(0.0004);
  });

  it('simulates RL inductor current ramp via solveTransient(dt)', () => {
    const engine = new window.ElectricalEngine();
    const pwr = { id: 'p1', type: 'power_5v', props: {}, runtimeState: {} };
    const r1 = { id: 'r1', type: 'resistor', props: { value: 9, unit: 'Ω' }, runtimeState: {} };
    const l1 = { id: 'l1', type: 'inductor', props: { value: 100, unit: 'mH', dcr: 1 }, runtimeState: {} };
    const gnd = { id: 'g1', type: 'power_gnd', props: {}, runtimeState: {} };

    // Rtotal = 10Ω, L = 0.1H -> tau = 10ms, Iss = 0.5A -> at t = 10ms, I ≈ 0.5 * (1 - e^-1) ≈ 0.316A
    engine.buildGraph([pwr, r1, l1, gnd], [
      w('p1', 'vcc', 'r1', 'p1'),
      w('r1', 'p2', 'l1', 'p1'),
      w('l1', 'p2', 'g1', 'gnd'),
    ]);

    for (let step = 0; step < 10; step++) {
      engine.solveTransient(null, 0.001); // 10ms
    }

    expect(l1.runtimeState.current).toBeGreaterThan(0.29);
    expect(l1.runtimeState.current).toBeLessThan(0.34);
  });
});
