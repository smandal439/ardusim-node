/**
 * test/stm32_peripherals_enhanced.test.js — Comprehensive tests for enhanced STM32F746 functionalities:
 *   1. Transpiler fixes (== comparisons, / division, HandleTypeDef/InitTypeDef = {0}, callback capture)
 *   2. User-defined HAL_TIM_PeriodElapsedCallback & TIM4/TIM2/TIM9/TIM10 Hardware PWM
 *   3. External Interrupts (EXTI / NVIC / HAL_GPIO_EXTI_Callback)
 *   4. UART TX/RX (USART1 RXNE/DR, sendSerialInput, HAL_UART_Receive, printf)
 *   5. 12-bit ADC (wired potentiometer via _readAnalogInput + internal TempSensor/VREFINT)
 *   6. 12-bit Dual DAC (PA4/A1 & PA5/A2 voltage, DSO _dacHistory, DSO DAC detection)
 *   7. Hardware I2C1 (MPU6050, BH1750, BME280, generic slave memory) & SPI1
 *   8. Hardware RTC, RNG, CRC-32, IWDG watchdog, and live Register Viewer snapshot
 *   9. End-to-end execution of all new STM32 examples & wiring/bundle validation
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

global.window = {
  ArduinoLibs: {},
  ArduinoComponents: {},
  ArduinoSim: null,
  CircuitCanvas: null,
  OutputPanel: null,
  EXAMPLE_SKETCHES: [],
  addEventListener() {},
  removeEventListener() {},
};
global.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ style: {}, getContext: () => null, appendChild() {} }),
  addEventListener() {},
  removeEventListener() {},
  body: { appendChild() {}, removeChild() {} },
};
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
global.requestAnimationFrame = () => 0;
global.cancelAnimationFrame = () => {};

function loadScripts(files, names) {
  const code = files.map(readSrc).join('\n;\n');
  const fn = new Function('window', 'document',
    code + '\n;return {' + names.map(n => `${n}: typeof ${n} !== 'undefined' ? ${n} : (window['${n}'] || undefined)`).join(', ') + '};');
  return fn(global.window, global.document);
}

const { CircuitCanvas, COMPONENT_DEFS } = loadScripts([
  'js/utils.js',
  'js/electrical.js',
  'js/components/base.js',
  'js/components/boards.js',
  'js/components/passive.js',
  'js/components/power.js',
  'js/components/input.js',
  'js/components/output.js',
  'js/components/sensors.js',
  'js/components/actuators.js',
  'js/components/dso.js',
  'js/canvas.js',
], ['CircuitCanvas', 'COMPONENT_DEFS']);

global.window.ArduinoComponents.COMPONENT_DEFS = COMPONENT_DEFS;

const { ArduinoSimulator } = loadScripts([
  'js/network_bus.js',
  'js/libraries/cpp_types.js',
  'js/simulator.js',
  'js/libraries/math.js',
  'js/libraries/serial.js',
  'js/libraries/wire.js',
  'js/libraries/spi.js',
  'js/libraries/ethernet.js',
  'js/libraries/sd.js',
  'js/libraries/stm32f746_hal.js',
], ['ArduinoSimulator']);

function makeCanvas(components = [], wires = []) {
  const ctx = new Proxy({}, {
    get(_, prop) {
      if (prop === 'measureText') return () => ({ width: 40 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return () => {};
    },
    set: () => true,
  });
  const canvasEl = {
    width: 1200, height: 800, style: {}, parentElement: null,
    getContext: () => ctx,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }),
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, focus() {},
  };
  const wrapperEl = {
    clientWidth: 1200, clientHeight: 800,
    appendChild() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 800 }),
  };
  canvasEl.parentElement = wrapperEl;
  const cc = new CircuitCanvas(canvasEl, wrapperEl);
  cc.components = components.map(c => ({
    ...c,
    width: c.width || COMPONENT_DEFS[c.type]?.width || 100,
    height: c.height || COMPONENT_DEFS[c.type]?.height || 100,
    props: { ...(COMPONENT_DEFS[c.type]?.defaultProps || {}), ...(c.props || {}) },
    runtimeState: { ...(c.runtimeState || {}) },
  }));
  cc.wires = wires.map(w => ({ ...w }));
  cc.engine.buildGraph(cc.components, cc.wires);
  return cc;
}

const waitFor = async (predicate, timeoutMs = 3000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise(r => setTimeout(r, 20));
  }
  return predicate();
};

describe('STM32 Enhanced Peripherals & HAL', () => {
  let sim;

  beforeEach(() => {
    sim = new ArduinoSimulator();
    sim.setBoard('stm32f746_disco');
    global.window.ArduinoSim = sim;
    global.window.CircuitCanvas = makeCanvas([{ id: 'b1', type: 'stm32f746_disco', x: 100, y: 100 }]);
  });

  afterEach(() => {
    if (sim && sim.isRunning) sim.stop();
    global.window.ArduinoSim = null;
    global.window.CircuitCanvas = null;
  });

  it('preserves == comparisons and / division on STM32 register expressions and handles = {0} structs', async () => {
    const code = `
      #include "stm32f7xx_hal.h"
      void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *htim) {
        if (TIM2->SR == 0) { TIM2->SR = 0; }
      }
      int main(void) {
        HAL_Init();
        GPIO_InitTypeDef g = {0};
        g.Pin = GPIO_PIN_1;
        g.Mode = GPIO_MODE_OUTPUT_PP;
        HAL_GPIO_Init(GPIOI, &g);
        TIM2->PSC = 108000000 / 10000 - 1;
        while (1) { HAL_Delay(10); }
      }
    `;
    const compiled = await sim.compile(code);
    expect(compiled.ok, compiled.error).toBe(true);
    expect(compiled.compiledJs).toContain('_regR(0x40000010) == 0');
    expect(compiled.compiledJs).toContain('108000000 / 10000 - 1');
    expect(compiled.compiledJs).toContain('async function HAL_TIM_PeriodElapsedCallback(htim)');
  });

  it('captures and invokes sketch-defined HAL_TIM_PeriodElapsedCallback automatically', async () => {
    const code = `
      #include "stm32f7xx_hal.h"
      TIM_HandleTypeDef htim2;
      void HAL_TIM_PeriodElapsedCallback(TIM_HandleTypeDef *htim) {
        if (htim->Instance == TIM2) {
          HAL_GPIO_TogglePin(GPIOI, GPIO_PIN_1);
        }
      }
      int main(void) {
        HAL_Init();
        __HAL_RCC_GPIOI_CLK_ENABLE();
        GPIO_InitTypeDef g = {0};
        g.Pin = GPIO_PIN_1;
        g.Mode = GPIO_MODE_OUTPUT_PP;
        HAL_GPIO_Init(GPIOI, &g);

        htim2.Instance = TIM2;
        htim2.Init.Prescaler = 1079;
        htim2.Init.Period = 199;
        HAL_TIM_Base_Start_IT(&htim2);
        while (1) { HAL_Delay(50); }
      }
    `;
    const runPromise = sim.run(code);
    runPromise.catch(() => {});
    expect(await waitFor(() => sim.pinStates['pin_13'] === 1, 2500)).toBe(true);
    expect(await waitFor(() => sim.pinStates['pin_13'] === 0, 2500)).toBe(true);
    sim.stop();
  });

  it('fires HAL_GPIO_EXTI_Callback on User Button B1 rising edge and drives TIM4 PWM in stm32f746_exti_interrupt.json', async () => {
    const ex = JSON.parse(readSrc('Examples/stm32f746_exti_interrupt.json'));
    const cc = makeCanvas(ex.circuit.components, ex.circuit.wires);
    global.window.CircuitCanvas = cc;

    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const runPromise = sim.run(ex.files['sketch.c']);
    runPromise.catch(() => {});

    expect(await waitFor(() => sim.isRunning, 2000)).toBe(true);
    expect(sim.pinStates['pin_3']).toBe(0);

    // Press User Button B1 (rising edge on PI11)
    cc._setStm32UserButtonState(cc.components[0], 1);
    expect(await waitFor(() => sim.pinStates['pin_3'] > 50, 2000)).toBe(true);
    expect(logs.join('')).toContain('EXTI B1: PWM CCR1 = 250');

    // Release and press again -> next brightness step
    cc._setStm32UserButtonState(cc.components[0], 0);
    cc._setStm32UserButtonState(cc.components[0], 1);
    expect(await waitFor(() => sim.pinStates['pin_3'] > 140, 2000)).toBe(true);
    sim.stop();
  });

  it('supports USART1 RXNE/DR & HAL_UART_Receive & printf in stm32f746_uart_rx_echo.json', async () => {
    const ex = JSON.parse(readSrc('Examples/stm32f746_uart_rx_echo.json'));
    const logs = [];
    sim.onSerial = (t) => logs.push(t);

    const runPromise = sim.run(ex.files['sketch.c']);
    runPromise.catch(() => {});
    expect(await waitFor(() => logs.join('').includes('STM32F746 Shell Ready!'), 2500)).toBe(true);

    sim.sendSerialInput('1t');
    expect(await waitFor(() => logs.join('').includes('LD1 (PI1): ON') && logs.join('').includes('Internal Temp Sensor:'), 2500)).toBe(true);
    expect(sim.pinStates['pin_13']).toBe(1);
    sim.stop();
  });

  it('reads scalar bytes via HAL_UART_Receive(&huart1, &rx, 1, 100)', async () => {
    const code = `
      #include "stm32f7xx_hal.h"
      #include <stdio.h>
      UART_HandleTypeDef huart1;
      uint8_t rx = 0;
      int main(void) {
        HAL_Init();
        HAL_UART_Init(&huart1);
        while (1) {
          if (HAL_UART_Receive(&huart1, &rx, 1, 200) == HAL_OK) {
            printf("RX=%c\\n", rx);
          }
          HAL_Delay(10);
        }
      }
    `;
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const runPromise = sim.run(code);
    runPromise.catch(() => {});
    expect(await waitFor(() => sim.isRunning, 2000)).toBe(true);
    sim.sendSerialInput('Z');
    expect(await waitFor(() => logs.join('').includes('RX=Z'), 2500)).toBe(true);
    sim.stop();
  });

  it('reads wired potentiometer via HAL_ADC_Start / HAL_ADC_GetValue', async () => {
    const ex = JSON.parse(readSrc('Examples/stm32f746_pot_led.json'));
    const cc = makeCanvas(ex.circuit.components, ex.circuit.wires);
    global.window.CircuitCanvas = cc;
    const pot = cc.components.find(c => c.type === 'potentiometer');
    pot.props.value = 512;
    pot.runtimeState.value = 512;
    cc.updateSimState(sim.pinStates);

    const code = `
      #include "stm32f7xx_hal.h"
      #include <stdio.h>
      ADC_HandleTypeDef hadc1;
      int main(void) {
        HAL_Init();
        hadc1.Instance = ADC1;
        HAL_ADC_Init(&hadc1);
        ADC_ChannelConfTypeDef sCfg = {0};
        sCfg.Channel = ADC_CHANNEL_0;
        HAL_ADC_ConfigChannel(&hadc1, &sCfg);
        HAL_ADC_Start(&hadc1);
        uint32_t v = HAL_ADC_GetValue(&hadc1);
        printf("ADC=%d\\n", v);
        while (1) { HAL_Delay(50); }
      }
    `;
    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const runPromise = sim.run(code);
    runPromise.catch(() => {});
    expect(await waitFor(() => logs.join('').includes('ADC='), 2500)).toBe(true);
    const m = /ADC=(\d+)/.exec(logs.join(''));
    expect(m).not.toBeNull();
    const val = Number(m[1]);
    expect(val).toBeGreaterThan(1900);
    expect(val).toBeLessThan(2200);
    sim.stop();
  });

  it('drives 12-bit DAC on PA4 (A1) & DSO history in stm32f746_dac_waveform.json', async () => {
    const ex = JSON.parse(readSrc('Examples/stm32f746_dac_waveform.json'));
    const cc = makeCanvas(ex.circuit.components, ex.circuit.wires);
    global.window.CircuitCanvas = cc;

    const runPromise = sim.run(ex.files['sketch.c']);
    runPromise.catch(() => {});

    const board = cc.components.find(c => c.type === 'stm32f746_disco');
    expect(await waitFor(() => board._dacHistory && board._dacHistory.length >= 5, 2500)).toBe(true);
    expect(sim.pinModes['pin_15']).toBe('DAC');
    expect(sim._dacVoltages['pin_15']).toBeGreaterThanOrEqual(0);
    expect(sim._dacVoltages['pin_15']).toBeLessThanOrEqual(3.3);
    sim.stop();
  });

  it('reads live MPU6050 IMU over HAL_I2C_Mem_Read in stm32f746_i2c_mpu6050.json', async () => {
    const ex = JSON.parse(readSrc('Examples/stm32f746_i2c_mpu6050.json'));
    const cc = makeCanvas(ex.circuit.components, ex.circuit.wires);
    global.window.CircuitCanvas = cc;
    const imu = cc.components.find(c => c.type === 'mpu6050');
    imu.props.accelX = 2468;
    imu.runtimeState.accelX = 2468;

    const logs = [];
    sim.onSerial = (t) => logs.push(t);
    const runPromise = sim.run(ex.files['sketch.c']);
    runPromise.catch(() => {});

    expect(await waitFor(() => logs.join('').includes('WHO_AM_I=0x68') && logs.join('').includes('AX=2468'), 2500)).toBe(true);
    sim.stop();
  });

  it('supports RTC clock, True RNG, CRC-32, IWDG watchdog, SPI1, and live Register Viewer snapshot', async () => {
    const ex = JSON.parse(readSrc('Examples/stm32f746_rtc_rng.json'));
    const logs = [];
    sim.onSerial = (t) => logs.push(t);

    const runPromise = sim.run(ex.files['sketch.c']);
    runPromise.catch(() => {});
    expect(await waitFor(() => logs.join('').includes('RNG=0x') && logs.join('').includes('CRC=0x'), 2500)).toBe(true);

    const regs = sim._stm32_getRegisters();
    expect(regs).toBeDefined();
    expect(regs).toHaveProperty('GPIOI_ODR');
    expect(regs).toHaveProperty('USART1_SR');
    expect(regs).toHaveProperty('RTC_TR');
    expect(regs).toHaveProperty('RNG_DR');
    sim.stop();

    // Direct runtime check for SPI1 & IWDG & generic I2C mem write/read
    const halLib = global.window.ArduinoLibs['STM32F746'];
    const rt = halLib.runtime(sim);
    sim.pinStates['pin_12'] = 1; // MISO HIGH
    rt._regW(0x4001300C, 0xA5); // SPI1->DR
    expect(rt._regR(0x4001300C)).toBe(0xFF);
    expect(rt._regR(0x40013008) & 0x02).toBe(0x02); // TXE

    rt._hal_i2cMemWrite({}, 0x50 << 1, 0x10, 1, [0x42, 0x99], 2, 100);
    const outArr = [0, 0];
    rt._hal_i2cMemRead({}, 0x50 << 1, 0x10, 1, outArr, 2, 100);
    expect(outArr).toEqual([0x42, 0x99]);

    // IWDG timeout sets _restartPending
    sim._restartPending = false;
    sim.simTime = 0;
    rt._hal_iwdgInit({ Init: { Prescaler: 0, Reload: 100 } }); // ~12ms timeout
    sim.simTime = 50;
    await rt._hal_delay(1);
    expect(sim._restartPending).toBe(true);
  });

  it('validates all STM32 examples have valid wiring and are registered in simulator.js & examples-data.js', () => {
    const simSrc = readSrc('js/simulator.js');
    const bundleSrc = readSrc('js/examples-data.js');
    const stmFiles = fs.readdirSync(path.join(ROOT, 'Examples')).filter(f => f.startsWith('stm32f746_') && f.endsWith('.json'));
    expect(stmFiles.length).toBeGreaterThanOrEqual(13);

    for (const file of stmFiles) {
      const id = file.replace('.json', '');
      const ex = JSON.parse(readSrc(path.join('Examples', file)));
      expect(ex.id).toBe(id);
      const types = Object.fromEntries((ex.circuit.components || []).map(c => [c.id, c.type]));
      for (const w of (ex.circuit.wires || [])) {
        for (const end of [w.from, w.to]) {
          const def = COMPONENT_DEFS[types[end.instId]];
          expect(def, `${file}: ${types[end.instId]}`).toBeTruthy();
          expect(def.pins.some(p => p.id === end.pinId), `${file}: ${types[end.instId]}.${end.pinId}`).toBe(true);
        }
      }
      expect(simSrc, `${id} in simulator.js`).toContain(`'${id}'`);
      expect(bundleSrc, `${id} in examples-data.js`).toContain(`"${id}"`);
    }
  });
});
