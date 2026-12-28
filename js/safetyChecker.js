/**
 * Component Safety Inspector
 * Runs validation during circuit simulation.
 */

class SafetyChecker {
  /**
   * Checks LED status against voltage and limiting resistance
   * @param {number} supplyVoltage - Input voltage across branch (e.g. 5V)
   * @param {number} seriesResistance - Calculated resistance in series (Ohms)
   * @param {number} maxCurrent - Max LED current in Amperes (default 0.03A = 30mA)
   */
  static checkLedHealth(supplyVoltage, seriesResistance, maxCurrent = 0.03) {
    const ledForwardVoltage = 2.0; // Typical red LED Vf
    
    if (supplyVoltage <= ledForwardVoltage) {
      return { status: 'OFF', currentmA: 0 };
    }

    const netVoltage = supplyVoltage - ledForwardVoltage;
    const current = seriesResistance > 0 ? (netVoltage / seriesResistance) : 0.5; // Max surge if 0 ohms

    if (current > maxCurrent) {
      return {
        status: 'BLOWN',
        currentmA: (current * 1000).toFixed(1),
        message: `💥 LED Burned Out! Current is ${(current * 1000).toFixed(1)}mA (Max: ${maxCurrent * 1000}mA). Add a resistor (e.g., 220Ω)!`
      };
    }

    return {
      status: 'OK',
      currentmA: (current * 1000).toFixed(1)
    };
  }

  /**
   * Validates ESP32-family pin usage against real silicon constraints
   * (input-only pins, SPI flash pins, internal pull-ups, DAC capability).
   * @param {string} boardType
   * @param {number} pinNum
   * @param {string} operation - 'pinMode' | 'digitalWrite' | 'analogWrite' | 'ledc' | 'dacWrite' | 'touchRead'
   * @param {string} [mode] - 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP' | 'INPUT_PULLDOWN'
   * @returns {{ ok: boolean, level: 'ok'|'warn'|'error', code: string|null, message: string|null }}
   */
  static checkEsp32PinUsage(boardType, pinNum, operation, mode) {
    const okResult = { ok: true, level: 'ok', code: null, message: null };
    if (!Number.isFinite(pinNum)) return okResult;

    const specs = {
      esp32_devkit_v1: {
        inputOnly: [34, 35, 36, 39],
        noInternalPull: [34, 35, 36, 39],
        flashPins: [6, 7, 8, 9, 10, 11],
        dacPins: [25, 26],
        touchPins: [0, 2, 4, 12, 13, 14, 15, 27, 32, 33],
      },
      esp32_s3: {
        inputOnly: [],
        noInternalPull: [],
        flashPins: [26, 27, 28, 29, 30, 31, 32],
        dacPins: [],
        touchPins: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      },
      esp32_c3: {
        inputOnly: [],
        noInternalPull: [],
        flashPins: [12, 13, 14, 15, 16, 17],
        dacPins: [],
        touchPins: [],
      },
      esp32_cam: {
        inputOnly: [34, 35, 36, 39],
        noInternalPull: [34, 35, 36, 39],
        flashPins: [6, 7, 8, 9, 10, 11],
        dacPins: [],
        touchPins: [0, 2, 4, 12, 13, 14, 15, 32, 33],
      },
    };

    const spec = specs[boardType];
    if (!spec) return okResult;

    if (spec.flashPins.includes(pinNum)) {
      return {
        ok: false,
        level: 'warn',
        code: 'FLASH_PIN',
        message: `GPIO${pinNum} is reserved for internal SPI flash on ${boardType}; using it may crash or hang on hardware.`,
      };
    }

    if (spec.inputOnly.includes(pinNum)) {
      if (
        (operation === 'pinMode' && mode === 'OUTPUT') ||
        operation === 'digitalWrite' ||
        operation === 'analogWrite' ||
        operation === 'ledc' ||
        operation === 'dacWrite'
      ) {
        return {
          ok: false,
          level: 'error',
          code: 'INPUT_ONLY_OUTPUT',
          message: `GPIO${pinNum} is input-only on ESP32 and cannot be used for ${operation}${mode ? ' (' + mode + ')' : ''}.`,
        };
      }
      if (operation === 'pinMode' && (mode === 'INPUT_PULLUP' || mode === 'INPUT_PULLDOWN') && spec.noInternalPull.includes(pinNum)) {
        return {
          ok: false,
          level: 'warn',
          code: 'NO_INTERNAL_PULL',
          message: `GPIO${pinNum} lacks internal pull-up/pull-down resistors on ESP32; add an external resistor.`,
        };
      }
    }

    if (operation === 'dacWrite' && !spec.dacPins.includes(pinNum)) {
      if (spec.dacPins.length === 0) {
        return {
          ok: false,
          level: 'error',
          code: 'NO_DAC_ON_BOARD',
          message: `${boardType} does not have an internal DAC peripheral.`,
        };
      }
      return {
        ok: false,
        level: 'error',
        code: 'INVALID_DAC_PIN',
        message: `GPIO${pinNum} is not a DAC pin on ${boardType} (only GPIO${spec.dacPins.join(', GPIO')} support dacWrite).`,
      };
    }

    if (operation === 'touchRead' && !spec.touchPins.includes(pinNum)) {
      return {
        ok: false,
        level: 'warn',
        code: 'INVALID_TOUCH_PIN',
        message: `GPIO${pinNum} does not support capacitive touch on ${boardType}.`,
      };
    }

    return okResult;
  }
}

if (typeof window !== 'undefined') window.SafetyChecker = SafetyChecker;
