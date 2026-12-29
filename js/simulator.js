/* -------------------------------------------------------
   simulator.js // Arduino C++ Interpreter & Execution Engine
   ------------------------------------------------------- */

'use strict';

class ArduinoSimulator {
  constructor() {
    this.isRunning = false;
    this.isPaused = false;
    this._restartPending = false;
    this._restartPending = false;
    this.simTime = 0; // ms
    this.speed = 1;
    this.executionEngine = 'js'; // 'js' | 'firmware' | 'avr_firmware'
    this._avrFirmwareMode = false;
    this._avrHex = null;
    this._avrRunner = null;
    this._esp32FirmwareMode = false;
    this._esp32FirmwareInfo = null;
    this._esp32Runner = null;
    this._firmwareBuildCache = new Map();
    this.board = 'arduino_uno'; // arduino_uno | esp32_devkit_v1
    this.boardIndex = 0; // 0 = primary, 1 = secondary (for dual-board)
    this.pinStates = {}; // pinKey -> value (0-255, or 0/1)
    this.pinModes = {}; this._dacVoltages = {}; // pinKey -> INPUT/OUTPUT/INPUT_PULLUP
    this._servoAngles = {};
    this._pinFrequencies = {};
    this._hmiOverrides = {};
    this._plcBridge = null;
    this.serialBaud = null;
    this.serialInputBuffer = [];
    this._loopAbortController = null;
    this._loopPromise = null;
    this.onSerial = null;  // callback(text, type)
    this.onWebPage = null;  // callback({code, type, content, url, method})
    this.onStart = null;  // callback() // fired when the simulation loop actually starts
    this.onPinChange = null;  // callback(pinKey, value)
    this.onError = null;  // callback(err)
    this.onStatus = null;  // callback(msg)
    this.onStop = null;  // callback()
    this.onTick = null;  // callback(simTime, fps, loopCount)
    this._toneActive = {};
    this._toneCtx = null;
    this._toneOscillators = {};
    this._toneTimers = {};
    this._activeTones = {};
    this._masterGainNode = null;
    this._radioAudio = null;
    this._radioAudioUrl = null;
    this._radioAudioActive = false;
    this._radioPendingUrl = null;
    this._radioFailedUrls = new Set();
    this._radioStopTimer = null;
    this._radioPaused = false;
    this._userGestureAttached = false;
    let savedVol = 0.3;
    let savedMuted = false;
    try {
      const v = typeof localStorage !== 'undefined' ? localStorage.getItem('ardusim_audio_volume') : null;
      if (v !== null) savedVol = Math.max(0, Math.min(1, parseFloat(v) || 0));
      const m = typeof localStorage !== 'undefined' ? localStorage.getItem('ardusim_audio_muted') : null;
      if (m !== null) savedMuted = m === '1';
    } catch (e) { }
    this.audioVolume = savedVol;
    this.audioMuted = savedMuted;
    this._startRealTime = 0;
    this._delays = [];
    this._mqttOpen = []; // live MQTT.js connections to close on stop/run
    this._customDelay = null;
    // FPS / loop tracking
    this._fps = 0;
    this._fpsFrames = 0;
    this._fpsLast = 0;
    this._loopCount = 0;
    this._fpsInterval = null;
    this._runSeq = 0;
    // Infinite-loop guard: max iterations per real-second without a delay
    this._iterSinceDelay = 0;
    this._MAX_TIGHT_ITERS = 1000;
    this._loopActivityVersion = 0;
    this._observedLoopActivityVersion = 0;
    this._idleLoopIterations = 0;
    this._lastEmittedPinValues = {};
    this._delayVersion = 0;
    // EEPROM simulation (512 bytes)
    this._eeprom = new Uint8Array(512);
    // ESP32 LEDC PWM channel registry: channel -> { pin, freq, resolution, maxDuty }
    this._ledcChannels = {};
    // ESP32 peripheral / safety state
    this._dacPins = {};
    this._touchValues = {};
    this._hallValue = null;
    this._internalTempC = null;
    this._esp32PinWarnings = new Set();
    this._adcResolution = null; // null = board default (12 for ESP32, 10 for AVR)
    this._adcAttenuation = 3; // ADC_11db (3300mV)
    this._adcPinAttenuation = {};
    this._rtcMemory = {};
    this._rtcGetters = {};
    this._hwTimers = [];
    this._tickers = [];
    this._wdtTimer = null;
    this._wdtConfig = null;
    // Interrupt registry: pinNum -> { fn, mode }
    this._interrupts = {};
    // Previous pin values for edge detection in interrupt firing
    this._prevPinValues = {};
    // Interrupt critical-section state (noInterrupts / interrupts)
    this._interruptsEnabled = true;
    this._pendingInterrupts = [];
    // Exact timestamp override (ms) while executing a scheduled edge ISR
    this._isrSimTimeOverride = null;
    // Analytic edge-scheduler state for periodic sources (e.g. Function Generator)
    this._fgEdgeState = {};
    this._pumpingEdges = false;
    this._managedEdgePins = null;
    this._lastCanvasEdgeMs = 0;
    // Interactive debugger state
    this._breakpoints = new Set();
    this._debugMode = false;
    this._dbgStepPending = false;
    this._dbgPausedLine = null;
    this._dbgPauseResolve = null;
    this._dbgLastLocals = {};
    this.onDebugPause = null;
    this.onDebugResume = null;
  }

  _isEsp32Family() {
    return this.board === 'esp32_devkit_v1' || this.board === 'esp32_s3' || this.board === 'esp32_c3' || this.board === 'esp32_cam';
  }

  _warnEsp32Pin(pin, operation, mode) {
    if (!this._isEsp32Family()) return { ok: true, level: 'ok' };
    const Checker = typeof SafetyChecker !== 'undefined' ? SafetyChecker : (typeof window !== 'undefined' ? window.SafetyChecker : null);
    if (!Checker || typeof Checker.checkEsp32PinUsage !== 'function') return { ok: true, level: 'ok' };
    const pinNum = Number(pin);
    const res = Checker.checkEsp32PinUsage(this.board, pinNum, operation, mode);
    if (!res.ok && res.message) {
      if (!this._esp32PinWarnings) this._esp32PinWarnings = new Set();
      const warnKey = pinNum + ':' + res.code;
      if (!this._esp32PinWarnings.has(warnKey)) {
        this._esp32PinWarnings.add(warnKey);
        this._serialLog('[ESP32 ' + (res.level === 'error' ? 'Error' : 'Warning') + '] ' + res.message + '\n', res.level === 'error' ? 'error' : 'system');
      }
    }
    return res;
  }

  setTouchValue(pin, val) {
    this._touchValues = this._touchValues || {};
    this._touchValues[Number(pin)] = Math.max(0, Number(val) || 0);
  }

  setTouchActive(pin, touched) {
    this.setTouchValue(pin, touched ? 15 : 72);
  }

  setHallValue(val) {
    this._hallValue = val == null ? null : Number(val);
  }

  setInternalTemperature(tempC) {
    this._internalTempC = tempC == null ? null : Number(tempC);
  }

  _clearEsp32TimersAndWdt() {
    if (Array.isArray(this._hwTimers)) {
      for (const t of this._hwTimers) {
        if (t && t._handle) {
          clearInterval(t._handle);
          clearTimeout(t._handle);
          t._handle = null;
        }
        if (t) t._enabled = false;
      }
      this._hwTimers = [];
    }
    if (Array.isArray(this._tickers)) {
      for (const tk of this._tickers) {
        if (tk && typeof tk.detach === 'function') tk.detach();
      }
      this._tickers = [];
    }
    if (this._wdtTimer) {
      clearTimeout(this._wdtTimer);
      this._wdtTimer = null;
    }
    this._wdtConfig = null;
  }

  _rtcFlush() {
    if (!this._rtcGetters) return;
    this._rtcMemory = this._rtcMemory || {};
    for (const name of Object.keys(this._rtcGetters)) {
      try {
        const val = this._rtcGetters[name]();
        this._rtcMemory[name] = Array.isArray(val) ? val.slice() : val;
      } catch (_e) {}
    }
  }

  /* -------------- LIBRARY PLUGIN SYSTEM -------------- */
  _getPlugins() {
    return window.ArduinoLibs || {};
  }

  /**
   * Extract #include directives from source code BEFORE they are stripped.
   * Returns a Set of header names, e.g. {"esp_now.h", "WiFi.h"}
   */
  _extractIncludes(code) {
    const includes = new Set();
    const re = /^[ \t]*#\s*include\s*[<"]([^>"]+)[>"]/gm;
    let m;
    while ((m = re.exec(code)) !== null) {
      includes.add(m[1]);
    }
    return includes;
  }

  /**
   * Filter plugins: only return those whose `includes` array overlaps with
   * the sketch's #include directives. Plugins with NO includes are always active.
   * This prevents e.g. BluetoothSerial rules from running on an ESP-NOW sketch.
   */
  _getActivePlugins(code) {
    const all = this._getPlugins();
    const sketchIncludes = this._extractIncludes(code);
    const active = {};

    for (const [name, lib] of Object.entries(all)) {
      // The FreeRTOS plugin also carries the ESP32 deep-sleep / wakeup API,
      // which the Arduino-ESP32 core exposes without an #include. Keep it
      // active on ESP32 boards so `esp_deep_sleep()` just works.
      if (name === 'FreeRTOS' && this._isEsp32Family()) {
        active[name] = lib;
        continue;
      }
      // Board-specific register/HAL plugins have empty `includes` so sketches
      // don't need `#include <stm32f7xx_hal.h>` / `#include <lpc214x.h>`,
      // but their board-wide C-to-JS rules (e.g. stripping `(uint8_t *)` casts
      // or rewriting register names) must not run on unrelated boards like ESP32.
      if (name === 'STM32F746') {
        if (this.board === 'stm32f746_disco' ||
            sketchIncludes.has('stm32f7xx_hal.h') ||
            sketchIncludes.has('stm32f7xx.h') ||
            sketchIncludes.has('STM32Ethernet.h')) {
          active[name] = lib;
        }
        continue;
      }
      if (name === 'LPC2148') {
        if (this.board === 'lpc2148' ||
            sketchIncludes.has('lpc214x.h') ||
            sketchIncludes.has('lpc21xx.h')) {
          active[name] = lib;
        }
        continue;
      }
      // Plugins with no includes array (or empty) are always active
      if (!lib.includes || lib.includes.length === 0) {
        active[name] = lib;
        continue;
      }
      // Check if ANY of this plugin's includes appear in the sketch
      for (const inc of lib.includes) {
        // Normalize: strip < > " ' wrappers for comparison
        const normalized = inc.replace(/^[<"']|[>"]$/g, '');
        if (sketchIncludes.has(normalized)) {
          active[name] = lib;
          break;
        }
      }
    }
    return active;
  }

  /* -------------- TRANSPILER -------------- */
  transpile(code) {
    if (typeof code !== 'string') code = '';
    // Store active plugins for buildContext() to use (avoids re-scanning)
    this._activePlugins = this._getActivePlugins(code);
    // Initialize FreeRTOS task registry BEFORE plugins run, so transpile rules
    // that register task functions have somewhere to write to.
    if (!this._freertosTaskRegistry) this._freertosTaskRegistry = {};
    window._freertosTaskRegistry = this._freertosTaskRegistry;
    let js = code;

    // Remove comments temporarily for processing, then restore
    // Actually keep comments // they're valid JS too

    // 0. Join C line continuations (backslash-newline) for preprocessor directives
    js = js.replace(/\\[ \t]*\r?\n/g, ' ');

    // 1. Handle #define macros (both function-like and object-like)
    const defines = {};
    const fnMacros = {};
    js = js.replace(/^[ \t]*#define\s+(\w+)\s*\(([^)]*)\)\s+(.+?)[ \t]*(?:\/\/.*)?$/gm, (_, name, paramsRaw, body) => {
      const params = paramsRaw.split(',').map(p => p.trim()).filter(Boolean);
      fnMacros[name] = { params, body: body.trim() };
      return `/* #define ${name}(${paramsRaw}) ${body} */`;
    });
    js = js.replace(/^[ \t]*#define\s+(\w+)\s+(.+?)[ \t]*(?:\/\/.*)?$/gm, (_, name, value) => {
      defines[name] = value.trim();
      return `/* #define ${name} ${value} */`;
    });

    // 2. Remove other preprocessor directives
    js = js.replace(/^[ \t]*#[^\n]*/gm, '');

    // 2a. Strip C/C++ forward declarations (prototypes) -- these contain '(' which
    //     would confuse the auto-await pass that adds 'await' before user function calls.
    js = js.replace(/^\s*(?:const\s+)?(?:unsigned\s+)?(?:void|int|float|double|long|short|char|bool|boolean|byte|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t)\s+\w+\s*\([^)]*\)\s*;\s*$/gm, '');

    // 2b. C++11 raw string literals: R"delim(...)delim" -> `...`
    //     Backslashes must be escaped first so they survive as literal
    //     characters instead of becoming JS escape sequences (e.g. \n).
    const _rawStrLiterals = [];
    js = js.replace(/\bR"([a-zA-Z0-9_]*)\(([\s\S]*?)\)\1"/g, (_, delim, content) => {
      const idx = _rawStrLiterals.length;
      const _tpl = '`' + content
        .replace(/\\/g, '\\\\')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`') + '`';
      _rawStrLiterals.push(_tpl);
      return '`__ARDUSIM_RAWSTR_' + idx + '__`';
    });

    // 3. Apply #define substitutions (function-like first, then object-like)
    for (const [mName, mDef] of Object.entries(fnMacros)) {
      const callRe = new RegExp(`\\b${mName}\\s*\\(`, 'g');
      let out = '';
      let lastIdx = 0;
      let m;
      while ((m = callRe.exec(js)) !== null) {
        const argStart = m.index + m[0].length;
        let depth = 1, p = argStart, inStr = null;
        const args = [];
        let curArgStart = argStart;
        while (p < js.length && depth > 0) {
          const ch = js[p];
          if (inStr) {
            if (ch === '\\') { p += 2; continue; }
            if (ch === inStr) inStr = null;
          } else if (ch === '"' || ch === "'" || ch === '`') {
            inStr = ch;
          } else if (ch === '(') {
            depth++;
          } else if (ch === ')') {
            depth--;
            if (depth === 0) {
              args.push(js.slice(curArgStart, p).trim());
              p++;
              break;
            }
          } else if (ch === ',' && depth === 1) {
            args.push(js.slice(curArgStart, p).trim());
            curArgStart = p + 1;
          }
          p++;
        }
        if (depth === 0) {
          let expanded = mDef.body;
          mDef.params.forEach((param, idx) => {
            const val = args[idx] !== undefined ? args[idx] : '';
            expanded = expanded.replace(new RegExp(`\\b${param}\\b`, 'g'), () => `(${val})`);
          });
          out += js.slice(lastIdx, m.index) + `(${expanded})`;
          lastIdx = p;
          callRe.lastIndex = p;
        }
      }
      if (lastIdx > 0) {
        js = out + js.slice(lastIdx);
      }
    }
    for (const [name, value] of Object.entries(defines)) {
      if (!/^[A-Za-z_]\w*$/.test(name)) continue;
      if (/^\w+\s*\(/.test(value)) continue; // function-like macro // leave untouched
      js = js.replace(new RegExp(`\\b${name}\\b`, 'g'), () => value);
    }

    // 3.5. Normalize C++ constexpr, static_cast/reinterpret_cast, and enums
    js = js.replace(/\bconstexpr\s+/g, 'const ');
    js = js.replace(/\b(?:static_cast|reinterpret_cast|const_cast)\s*<[^>]+>\s*\(/g, '(');
    js = js.replace(/\b(?:typedef\s+)?enum(?:\s+\w+)?\s*\{([\s\S]*?)\}(?:\s*\w+)?\s*;/g, (_, body) => {
      let nextVal = 0;
      const decls = [];
      for (const rawItem of body.split(',')) {
        const item = rawItem.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
        if (!item) continue;
        const eqIdx = item.indexOf('=');
        if (eqIdx >= 0) {
          const k = item.slice(0, eqIdx).trim();
          const v = item.slice(eqIdx + 1).trim();
          const parsed = Number(v);
          if (Number.isFinite(parsed)) nextVal = parsed + 1;
          decls.push(`const ${k} = ${v};`);
        } else {
          decls.push(`const ${item} = ${nextVal++};`);
        }
      }
      return decls.join(' ');
    });

    // 4. Replace function declarations (return type + name + params + brace)
    const userFnNames = new Set();
    js = js.replace(/\bF\s*\(\s*("[^"]*"|'[^']*')\s*\)/g, '$1');
    // Build type pattern from centralized definitions
    const _types = window.CppTypes;
    const _typePat = _types ? _types.getTypePattern() :
      'void|bool|char|int|float|double|long|short|byte|boolean|unsigned|signed|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t';
    const _fullTypePat = _types ? _types.getFullTypeRegex().source.replace(/^/, '(?:').replace(/$/, '').replace(/\(\?:const\\s\+\)/g, '(?:const\\s+)?').replace(/\(\?:unsigned\\s\+\)/g, '(?:unsigned\\s+)?') : `(?:const\\s+)?(?:unsigned\\s+)?(?:${_typePat})\\s*\\*?\\s*`;

    // 3a-3c. AVR register-sketch support (Uno/Nano style):
    //   (a) binary constants   B00100000 -> 0b00100000   (Arduino binary.h)
    //   (b) bit-number macros  PB5/DDB5/PINC3 -> 5       (avr/io.h), _BV(n) -> (1 << (n))
    //   (c) DDRx/PORTx/PINx register accesses -> _a.avr* runtime helpers
    //   cli()/sei() map to the Arduino interrupt APIs (the API pass gives them _a.).
    //   Comments and string literals are replaced by \u0001-run placeholders while
    //   the rewrites run, then restored, so "PORTB" inside text stays literal.
    {
      const _avrProtect = (src) => {
        const store = [];
        const text = src.replace(
          /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g,
          (m) => { store.push(m); return '\u0001'.repeat(store.length); });
        return { text, store };
      };
      const _avrRestore = (text, store) =>
        text.replace(/\u0001+/g, (m) => (store[m.length - 1] !== undefined ? store[m.length - 1] : m));
      const _prot = _avrProtect(js);
      let t = _prot.text;
      // (a) binary constants -- skip names the sketch declares as variables
      const _bDeclared = new Set();
      t.replace(
        new RegExp(`\\b(?:(?:const|static|volatile|unsigned|signed)\\s+)*(?:${_typePat})\\s+(B[01]+)\\b`, 'g'),
        (_, n) => { _bDeclared.add(n); return _; });
      t = t.replace(/\bB([01]{1,16})\b/g, (m, bits) => (_bDeclared.has(m) ? m : '0b' + bits));
      // (b) _BV(n) and bit-number macros
      t = t.replace(/\b_BV\s*\(\s*([^()]+?)\s*\)/g, '(1 << ($1))');
      t = t.replace(/\b(?:DD|PORT|PIN)([BCD])([0-7])\b/g, '$2');
      t = t.replace(/\bP([BCD])([0-7])\b/g, '$2');
      // cli()/sei() -> bare Arduino names; the API mapping pass prefixes _a.
      t = t.replace(/\bcli\s*\(/g, 'noInterrupts(');
      t = t.replace(/\bsei\s*\(/g, 'interrupts(');
      // (c) register accesses
      const _avrRead = (k, p) =>
        k === 'PIN' ? `_a.avrReadPin("${p}")` :
        k === 'DDR' ? `_a.avrReadDdr("${p}")` : `_a.avrReadPort("${p}")`;
      const _avrWrite = (k, p, expr) =>
        k === 'PIN' ? `_a.avrTogglePort("${p}", (${expr}))` :
        k === 'DDR' ? `_a.avrWriteDdr("${p}", (${expr}))` : `_a.avrWritePort("${p}", (${expr}))`;
      // REG++ / REG-- (suffix) then ++REG / --REG (prefix)
      t = t.replace(/\b(DDR|PORT|PIN)([BCD])[\s\u0001]*(\+\+|--)/g,
        (_, k, p, op) => _avrWrite(k, p, `${_avrRead(k, p)} ${op === '++' ? '+' : '-'} 1`));
      t = t.replace(/(\+\+|--)[\s\u0001]*\b(DDR|PORT|PIN)([BCD])\b/g,
        (_, op, k, p) => _avrWrite(k, p, `${_avrRead(k, p)} ${op === '++' ? '+' : '-'} 1`));
      // Compound assignment: REG op= expr;  ->  REG = REG op (expr)
      t = t.replace(/\b(DDR|PORT|PIN)([BCD])[\s\u0001]*(\|\=|&\=|\^\=|\+\=|\-\=|<<\=|>>\=)[\s\u0001]*([^;]+?)(?=\s*;)/g,
        (_, k, p, op, expr) => _avrWrite(k, p, `${_avrRead(k, p)} ${op.slice(0, -1)} (${expr})`));
      // Simple assignment: REG = expr;
      t = t.replace(/\b(DDR|PORT|PIN)([BCD])[\s\u0001]*=(?!=)[\s\u0001]*([^;]+?)(?=\s*;)/g,
        (_, k, p, expr) => _avrWrite(k, p, expr));
      // Bare reads
      t = t.replace(/\b(DDR|PORT|PIN)([BCD])\b/g, (_, k, p) => _avrRead(k, p));
      js = _avrRestore(t, _prot.store);
    }

    // 4a. Pre-scan: track integer-typed, float-typed, and char-typed variables BEFORE type stripping.
    const _intTypes = /^(?:unsigned\s+(?:long\s+|int\s+|short\s+|char\s+)|long\s+(?:long\s+|int\s+|long\s+)?|signed\s+(?:long\s+|int\s+|short\s+|char\s+)?|int|short|byte|char|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t)$/;
    const _floatTypes = /^(?:float|double|long\s+double)$/;
    const _intVarNames = new Set();
    const _floatVarNames = new Set();
    const _charVarNames = new Set();
    js.replace(
      new RegExp(`\\b(?:(?:volatile|const|static)\\s+)*(${_typePat})\\s+(\\w+)\\s*(?=[=;,)])`, 'gm'),
      (_, type, name) => {
        const normalizedType = type.trim().replace(/\s+/g, ' ');
        if (_floatTypes.test(normalizedType)) {
          _floatVarNames.add(name);
          _intVarNames.delete(name);
        } else if (_intTypes.test(normalizedType) && !_floatVarNames.has(name)) {
          _intVarNames.add(name);
        }
        if (/^(?:char|signed\s+char|unsigned\s+char)$/.test(normalizedType)) {
          _charVarNames.add(name);
        }
        return _;
      }
    );
    // Also capture variables from `for (int i = ...)` loops
    js.replace(
      /for\s*\(\s*(?:int|long|short|unsigned|byte|char)\s+(\w+)/g,
      (_, name) => { if (!_floatVarNames.has(name)) _intVarNames.add(name); return _; }
    );
    // Helper: split a parameter list on top-level commas
    const _splitTopLevelArgs = (argStr) => {
      const out = [];
      let depth = 0, start = 0, inStr = null;
      for (let i = 0; i < argStr.length; i++) {
        const ch = argStr[i];
        if (inStr) {
          if (ch === '\\') { i++; continue; }
          if (ch === inStr) inStr = null;
          continue;
        }
        if (ch === '"' || ch === '\'' || ch === '`') { inStr = ch; continue; }
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') depth--;
        else if (ch === ',' && depth === 0) {
          out.push(argStr.slice(start, i));
          start = i + 1;
        }
      }
      if (argStr.slice(start).trim().length > 0 || out.length > 0) {
        out.push(argStr.slice(start));
      }
      return out;
    };
    // Helper: find matching closing brace index starting just after opening '{'
    const _findMatchingBrace = (src, openBodyStart) => {
      let depth = 1, p = openBodyStart, inStr = null;
      while (p < src.length && depth > 0) {
        const ch = src[p];
        const next = src[p + 1];
        if (inStr) {
          if (ch === '\\') { p += 2; continue; }
          if (ch === inStr) inStr = null;
          p++;
          continue;
        }
        if (ch === '/' && next === '/') {
          const nl = src.indexOf('\n', p + 2);
          p = nl === -1 ? src.length : nl + 1;
          continue;
        }
        if (ch === '/' && next === '*') {
          const end = src.indexOf('*/', p + 2);
          p = end === -1 ? src.length : end + 2;
          continue;
        }
        if (ch === '"' || ch === '\'' || ch === '`') { inStr = ch; p++; continue; }
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
        p++;
      }
      return depth === 0 ? p - 1 : -1;
    };
    // Helper: rewrite bare identifiers outside strings, comments, and property accesses (.id)
    const _rewriteIdentifiersOutsideStrings = (src, replacer) => {
      let out = '', i = 0, inStr = null;
      while (i < src.length) {
        const ch = src[i];
        const next = src[i + 1];
        if (inStr) {
          out += ch;
          if (ch === '\\' && i + 1 < src.length) { out += src[i + 1]; i += 2; continue; }
          if (ch === inStr) inStr = null;
          i++;
          continue;
        }
        if (ch === '/' && next === '/') {
          const nl = src.indexOf('\n', i + 2);
          const end = nl === -1 ? src.length : nl;
          out += src.slice(i, end);
          i = end;
          continue;
        }
        if (ch === '/' && next === '*') {
          const end = src.indexOf('*/', i + 2);
          const stop = end === -1 ? src.length : end + 2;
          out += src.slice(i, stop);
          i = stop;
          continue;
        }
        if (ch === '"' || ch === '\'' || ch === '`') { inStr = ch; out += ch; i++; continue; }
        if (/[A-Za-z_]/.test(ch)) {
          let j = i + 1;
          while (j < src.length && /\w/.test(src[j])) j++;
          const word = src.slice(i, j);
          const prevNonWs = out.trimEnd().slice(-1);
          out += (prevNonWs === '.') ? word : replacer(word);
          i = j;
          continue;
        }
        out += ch;
        i++;
      }
      return out;
    };
    // Helper: strip C++ numeric literal suffixes outside strings & comments
    const _stripNumericSuffixes = (src) => {
      let out = '', i = 0, inStr = null;
      while (i < src.length) {
        const ch = src[i];
        const next = src[i + 1];
        if (inStr) {
          out += ch;
          if (ch === '\\' && i + 1 < src.length) { out += src[i + 1]; i += 2; continue; }
          if (ch === inStr) inStr = null;
          i++;
          continue;
        }
        if (ch === '/' && next === '/') {
          const nl = src.indexOf('\n', i + 2);
          const end = nl === -1 ? src.length : nl;
          out += src.slice(i, end);
          i = end;
          continue;
        }
        if (ch === '/' && next === '*') {
          const end = src.indexOf('*/', i + 2);
          const stop = end === -1 ? src.length : end + 2;
          out += src.slice(i, stop);
          i = stop;
          continue;
        }
        if (ch === '"' || ch === '\'' || ch === '`') { inStr = ch; out += ch; i++; continue; }
        const prev = i > 0 ? src[i - 1] : '';
        if (/\d/.test(ch) && !/[A-Za-z0-9_$]/.test(prev)) {
          const slice = src.slice(i);
          // Hex/binary/octal/decimal integer with U/L/UL/LU/LL/ULL/LLU suffix
          const intM = slice.match(/^(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+)(?:ULL|LLU|UL|LU|LL|U|L)\b/i);
          if (intM) {
            out += intM[0].replace(/(?:ULL|LLU|UL|LU|LL|U|L)$/i, '');
            i += intM[0].length;
            continue;
          }
          // Decimal float with trailing f/F suffix (e.g. 1.5f, 1e-3f)
          const fltM = slice.match(/^(?:\d+\.\d*|\d+[eE][+-]?\d+)(?:[eE][+-]?\d+)?[fF]\b/);
          if (fltM) {
            out += fltM[0].slice(0, -1);
            i += fltM[0].length;
            continue;
          }
        }
        out += ch;
        i++;
      }
      return out;
    };

    // 4a2. Inside integer-return-type functions, replace `return a/b;` with `return _idiv(a,b);`
    //      Uses the original code (before type stripping) so we can see the return type.
    js = js.replace(
      new RegExp(`\\b(int|long|short|unsigned\\s+int|unsigned\\s+long|unsigned\\s+short|unsigned\\s+char|unsigned|byte|char|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t)\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*\\{([\\s\\S]*?)\\}`, 'g'),
      (match, retType, fnName, params, body) => {
        // Replace return expr / expr; inside this function body
        const newBody = body.replace(
          /\breturn\s+([^;]+?)\s*\/\s*([^;]+?)\s*;/g,
          'return _idiv($1, $2);'
        );
        return `${retType} ${fnName}(${params}) {${newBody}}`;
      }
    );

    // Strip ESP32 memory section attributes on functions/ISRs (e.g. void IRAM_ATTR isr())
    js = js.replace(/\b(?:IRAM_ATTR|DRAM_ATTR|ICACHE_RAM_ATTR)\s+/g, '');

    // Extract RTC_DATA_ATTR persistent variables so they survive deep sleep & restart
    const _rtcVars = [];
    js = js.replace(
      new RegExp(`\\bRTC_DATA_ATTR\\s+(?:static\\s+)?(?:unsigned\\s+)?(?:${_typePat})\\s+(\\w+)(?:\\s*\\[([^\\]]*)\\])?(?:\\s*=\\s*([^;]+))?\\s*;`, 'g'),
      (_m, varName, arrSize, initExpr) => {
        _rtcVars.push(varName);
        let initJs = '0';
        if (initExpr !== undefined) {
          const trimmed = initExpr.trim();
          initJs = trimmed.startsWith('{') && trimmed.endsWith('}')
            ? '[' + trimmed.slice(1, -1) + ']'
            : trimmed;
        } else if (arrSize !== undefined) {
          const n = parseInt(arrSize, 10);
          initJs = Number.isFinite(n) && n > 0 ? `new Array(${n}).fill(0)` : '[]';
        }
        return `var ${varName} = _a._rtcLoad("${varName}", ${initJs});`;
      }
    );
    js = js.replace(/\bRTC_DATA_ATTR\s+/g, '');

    const userFnRefParams = new Map();
    const _scalarRefRe = /^(?:(?:volatile|const)\s+)*(?:unsigned\s+(?:long\s+|int\s+|short\s+|char\s+)|long\s+(?:long\s+|int\s+)?|signed\s+(?:long\s+|int\s+|short\s+|char\s+)?|int|short|byte|char|bool|boolean|float|double|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|ssize_t)\s*&\s*(\w+)$/;
    const _fnDeclRe = new RegExp(`\\b(?:void|int|float|double|long|unsigned|unsigned\\s+long|unsigned\\s+int|unsigned\\s+char|byte|boolean|bool|char\\s*\\*?|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t)\\s+(\\w+)\\s*\\(([^)]*)\\)\\s*\\{`, 'g');
    {
      let _fnOut = '';
      let _lastFnEnd = 0;
      let _fm;
      while ((_fm = _fnDeclRe.exec(js)) !== null) {
        const [fullMatch, name, params] = _fm;
        userFnNames.add(name);
        const paramList = params.trim() ? _splitTopLevelArgs(params) : [];
        const refMap = {};
        const refMeta = [];
        const cleanParts = paramList.map((rawParam, idx) => {
          const p = rawParam.trim();
          const rm = p.match(_scalarRefRe);
          if (rm) {
            const pName = rm[1];
            const boxName = `__ref_${pName}`;
            refMap[pName] = `${boxName}.v`;
            refMeta.push({ index: idx, name: pName });
            return boxName;
          }
          return p.replace(
            new RegExp(`\\b(?:(?:volatile|const)\\s+)*(?:unsigned\\s+)?(?:${_typePat})\\s*[&*]?\\s*`, 'g'), ''
          ).trim();
        });
        const cleanParams = cleanParts.join(', ');
        const bodyStart = _fm.index + fullMatch.length;
        _fnOut += js.slice(_lastFnEnd, _fm.index);
        _fnOut += `async function ${name}(${cleanParams}) {`;
        if (refMeta.length > 0) {
          userFnRefParams.set(name, refMeta);
          const bodyClose = _findMatchingBrace(js, bodyStart);
          if (bodyClose !== -1) {
            const rawBody = js.slice(bodyStart, bodyClose);
            const rewrittenBody = _rewriteIdentifiersOutsideStrings(rawBody, (w) => refMap[w] || w);
            _fnOut += rewrittenBody;
            _lastFnEnd = bodyClose;
            _fnDeclRe.lastIndex = bodyClose + 1;
            continue;
          }
        }
        _lastFnEnd = bodyStart;
      }
      _fnOut += js.slice(_lastFnEnd);
      js = _fnOut;
    }

    // 4b. Plugin-specific transpile rules (BEFORE variable declarations)
    //     so plugin rules like esp_now_peer_info_t can match before TypeScript stripping
    //     Only apply plugins whose #include headers are present in the sketch.
    const _plugins = this._activePlugins;
    const _pluginEntries = Object.entries(_plugins).sort((a, b) => (a[1].priority || 50) - (b[1].priority || 50));
    for (const [_libName, _lib] of _pluginEntries) {
      if (_lib.transpile && Array.isArray(_lib.transpile)) {
        for (const [_pattern, _replacement] of _lib.transpile) {
          js = js.replace(_pattern, _replacement);
        }
      }
    }

    // 4c. Auto-convert ARM7-style int main() { ... while(1) { ... } } into
    //     Arduino-style setup() + loop() so boards like LPC2148 work.
    if (/\basync\s+function\s+main\s*\(/.test(js) && !/\basync\s+function\s+setup\s*\(/.test(js)) {
      const _mainMatch = js.match(/\basync\s+function\s+main\s*\([^)]*\)\s*\{/);
      if (_mainMatch) {
        const _mStart = _mainMatch.index + _mainMatch[0].length;
        let _depth = 1, _mEnd = _mStart;
        while (_mEnd < js.length && _depth > 0) {
          if (js[_mEnd] === '{') _depth++;
          else if (js[_mEnd] === '}') _depth--;
          _mEnd++;
        }
        const _mainBody = js.substring(_mStart, _mEnd - 1);
        const _whileMatch = _mainBody.match(/\b(?:while\s*\(\s*(?:1|true|TRUE)\s*\)|for\s*\(\s*;\s*;\s*\))\s*\{/);
        if (_whileMatch) {
          const _wStart = _whileMatch.index + _whileMatch[0].length;
          let _wd = 1, _wEnd = _wStart;
          while (_wEnd < _mainBody.length && _wd > 0) {
            if (_mainBody[_wEnd] === '{') _wd++;
            else if (_mainBody[_wEnd] === '}') _wd--;
            _wEnd++;
          }
          const _preLoop = _mainBody.substring(0, _whileMatch.index).trim();
          const _loopBody = _mainBody.substring(_wStart, _wEnd - 1).trim();
          // Promote variable declarations from pre-loop to outer scope
          const _letDecls = [];
          const _declRe = new RegExp(`\\b(?:unsigned\\s+)?(?:${_typePat})\\s+(\\w+)\\s*=\\s*([^;]+);`, 'g');
          let _initCode = _preLoop.replace(_declRe, (_, n, v) => {
            _letDecls.push(n);
            return `${n} = ${v};`;
          });
          _initCode = _initCode.replace(/\blet\s+(\w+)\s*=\s*([^;]+);/g, (_, n, v) => {
            _letDecls.push(n);
            return `${n} = ${v};`;
          }).trim();
          let _replacement = '';
          if (_letDecls.length > 0) {
            _replacement += 'let ' + Array.from(new Set(_letDecls)).join(', ') + ';\n';
          }
          _replacement += `async function setup() {\n${_initCode}\n}\n\nasync function loop() {\n${_loopBody}\n}`;
          js = js.substring(0, _mainMatch.index) + _replacement + js.substring(_mEnd);
        }
      }
    }

    // Object-style library declarations:
    // Servo myServo;  ->  let myServo = new Servo();
    // LiquidCrystal lcd(12, 11, 5, 4, 3, 2);  ->  let lcd = new LiquidCrystal(12, 11, 5, 4, 3, 2);
    // WiFiClient espClient;  ->  let espClient = new WiFiClient();
    // PubSubClient client(espClient);  ->  let client = new PubSubClient(espClient);
    // WebServer server(80);  ->  let server = new WebServer(80);
    // Adafruit_SSD1306 display(128, 64, &Wire, -1);  ->  let display = new Adafruit_SSD1306(128, 64, Wire, -1);
    // Adafruit_ILI9341 tft(CS, DC, MOSI, SCK, RESET);  ->  let tft = new Adafruit_ILI9341(CS, DC, MOSI, SCK, RESET);
    js = js.replace(/\b(Servo|LiquidCrystal|LiquidCrystal_I2C|WiFiClient|WiFiServer|PubSubClient|WebServer|EthernetServer|EthernetClient|EthernetUDP|STM32Server|STM32Client|STM32UDP|IPAddress|Adafruit_SSD1306|Adafruit_ILI9341|SimpleBME280|Adafruit_VL53L0X|DHT|Stepper)[ \t]+(\w+)[ \t]*(?:\(([^)]*)\))?[ \t]*;/g, 'let $2 = new $1($3)');
    // Adafruit_VL53L0X lox = Adafruit_VL53L0X();  ->  let lox = new Adafruit_VL53L0X();
    js = js.replace(/\b(Adafruit_VL53L0X)\s+(\w+)\s*=\s*\1\s*\(([^)]*)\)\s*;?/g, function (_, t, n, a) { return 'let ' + n + ' = new ' + t + '(' + a + ');'; });

    // Plugin-provided class constructors
    const plugins = this._activePlugins;
    // Sort plugins: lower priority runs first; LCD plugins run last (priority 100) so their
    // broad \w+ rules don't hijack method calls from Servo, Wire, SPI, etc.
    const pluginEntries = Object.entries(plugins).sort((a, b) => (a[1].priority || 50) - (b[1].priority || 50));
    for (const [libName, lib] of pluginEntries) {
      if (lib.classes) {
        for (const cls of lib.classes) {
          // ClassName varName; or ClassName varName(args);
          js = js.replace(new RegExp(`\\b${cls}\\s+(\\w+)\\s*(?:\\(([^)]*)\\))?\\s*;`, 'g'), `var $1 = new ${cls}($2)`);
          // ClassName varName = ClassName(args);
          js = js.replace(new RegExp(`\\b${cls}\\s+(\\w+)\\s*=\\s*${cls}\\s*\\(([^)]*)\\)\\s*;`, 'g'), `var $1 = new ${cls}($2)`);
        }
      }
    }

    // 5. Handle variable declarations (not already transformed)
    // Convert C-style (char) casts: (char)x -> _toChar(x) (handles numeric byte codes and string chars like payload[i])
    js = js.replace(/\(char\)\s*(\([^)]+\)|[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+|\([^)]*\)|\[[^\]]+\])*)/g, '_toChar($1)');
    // Strip C-style casts: (unsigned char)1 -> 1, (long)expr -> expr
    js = js.replace(new RegExp(`\\((?:unsigned\\s+char|unsigned\\s+long|unsigned\\s+int|unsigned\\s+short|unsigned|long\\s+long|long|int|short|byte|float|double)\\)\\s*(?=[a-zA-Z0-9_\\(])`, 'g'), '');
    // unsigned char x; -> let x;  (MUST be before plain char rule)
    js = js.replace(/\bunsigned\s+char\s+(\w+)(?=\s*[=;,\[\)])/g, 'let $1');
    // Uninitialized Arduino String varName; -> let varName = ""; (C++ default-constructs empty String)
    js = js.replace(/\bString\s+(\w+)\s*;/g, 'let $1 = "";');
    // Type var = ...; -> let var = ...; (using centralized types)
    js = js.replace(new RegExp(`\\b(?:unsigned\\s+)?(?:${_typePat})\\s+(\\w+)(?=\\s*[=;,\\[\\)])`, 'g'), 'let $1');
    // char x = 'a'; -> let x = 'a';
    js = js.replace(/\bchar\s+(\w+)(?=\s*[=;,\[\)])/g, 'let $1');
    // Standalone unsigned x; -> let x; (unsigned alone = unsigned int in C)
    js = js.replace(/\bunsigned\s+(\w+)(?=\s*[=;,\[\)])/g, 'let $1');
    // Handle const
    js = js.replace(/\bconst\s+let\b/g, 'let');
    js = js.replace(/\bconst\s+var\b/g, 'var');
    js = js.replace(/\bconst\s+async\b/g, 'async');
    // Strip const before type keywords: const int x = 5; -> int x = 5;
    js = js.replace(new RegExp(`\\bconst\\s+((?:unsigned\\s+)?(?:${_typePat}))\\s*\\*?\\s*`, 'g'), '$1 ');
    // type *name[] = { ... } -> var name = [ ... ]  (C-style string array, single or multi-line)
    js = js.replace(/\bchar\s*\*\s+(\w+)\s*\[\s*\]\s*=\s*\{([\s\S]*?)\}\s*;/g, 'var $1 = [$2]');
    // type *name; -> let name;  (pointer declaration without initializer)
    js = js.replace(new RegExp(`\\b(?:const\\s+)?(?:unsigned\\s+)?(?:${_typePat})\\s*\\*\\s*(\\w+)\\s*;`, 'g'), 'let $1;');
    // type *name = ...; -> let name = ...;  (pointer declaration with initializer)
    js = js.replace(new RegExp(`\\b(?:const\\s+)?(?:unsigned\\s+)?(?:${_typePat})\\s*\\*\\s*(\\w+)\\s*=`, 'g'), 'let $1 =');
    // char name[] = { ... } -> var name = [ ... ]  (after const* stripping removes the *)
    js = js.replace(/\bchar\s+(\w+)\s*\[\s*\]\s*=\s*\{([\s\S]*?)\}\s*;/g, 'var $1 = [$2]');
    // Type name[size]; -> let name = [];  (C-style array declaration, NOT followed by = {)
    js = js.replace(new RegExp(`\\b(?:unsigned\\s+)?(?:${_typePat})\\s+(\\w+)\\s*\\[\\s*(?:\\w+)?\\s*\\](?=\\s*[;,)])`, 'g'), 'let $1 = []');
    // Type name[size] = { ... }; -> let name = [ ... ];  (initialized array, single or multi-line)
    js = js.replace(new RegExp(`\\b(?:unsigned\\s+)?(?:${_typePat})\\s+(\\w+)\\s*\\[\\s*(?:\\w+)?\\s*\\]\\s*=\\s*\\{([\\s\\S]*?)\\}\\s*;`, 'g'), 'let $1 = [$2]');
    // C++ designated initializers in struct: .field = value -> field: value
    // Must run AFTER Type->let conversion so `let varname = {` is already formed
    js = js.replace(/^\s+\.(\w+)\s*=\s*/gm, '  $1: ');
    // Strip C type casts in struct initializers: (i2s_mode_t)(...) -> (...)
    js = js.replace(/\(i2s_mode_t\)\s*/g, '');

    // C++ pointer dereference: stream->method() -> stream.method()
    js = js.replace(/->/g, '.');
    // Convert &ref args in I2S calls before generic & stripping
    js = js.replace(/(await\s+)?(_a\.i2s(?:Write|Read))\s*\(([^)]*)\)/g, (_, awaitPrefix, fn, args) => {
      let refCount = 0;
      const refNames = [];
      const newArgs = args.replace(/&\s*(\w+)/g, (m, refName) => {
        refCount++;
        const rn = '__i2sRef' + refCount;
        refNames.push({ ref: rn, var: refName });
        return rn;
      });
      let prefix = '';
      for (const r of refNames) {
        prefix += 'var ' + r.ref + '={val:0};';
      }
      let result = (awaitPrefix || '') + fn + '(' + newArgs + ')';
      for (const r of refNames) {
        result += ';' + r.var + '=' + r.ref + '.val';
      }
      return prefix + result;
    });
    // C++ address-of in function args: func(&var) -> func(var)
    js = js.replace(/([,(]\s*)&(\w+)/g, '$1$2');
    // Re-clean const after pointer rule may have introduced 'const var'
    js = js.replace(/\bconst\s+let\b/g, 'let');
    js = js.replace(/\bconst\s+var\b/g, 'var');

    // C++ std math functions -> JavaScript Math.*
    // atan2 is provided by js/libraries/math.js plugin
    js = js.replace(/(?<!\.)\bsqrt\s*\(/g, 'Math.sqrt(');
    js = js.replace(/(?<!\.)\babs\s*\(/g, 'Math.abs(');
    js = js.replace(/(?<!\.)\bpow\s*\(/g, 'Math.pow(');
    js = js.replace(/(?<!\.)\bsin\s*\(/g, 'Math.sin(');
    js = js.replace(/(?<!\.)\bcos\s*\(/g, 'Math.cos(');
    js = js.replace(/(?<!\.)\btan\s*\(/g, 'Math.tan(');
    js = js.replace(/(?<!\.)\bround\s*\(/g, 'Math.round(');
    js = js.replace(/(?<!\.)\bfloor\s*\(/g, 'Math.floor(');
    js = js.replace(/(?<!\.)\bceil\s*\(/g, 'Math.ceil(');
    // Bare PI constant -> Math.PI (word boundary so "Serial" and "Math.PI" unchanged)
    js = js.replace(/(?<!\.)\bPI\b/g, 'Math.PI');

    // 5c. Second pass: re-apply plugin transpile rules after class constructors
    //     so `new Stepper(...)` created by constructor detection gets transpiled
    for (const [_libName, _lib] of pluginEntries) {
      if (_lib.transpile && Array.isArray(_lib.transpile)) {
        for (const [_pattern, _replacement] of _lib.transpile) {
          js = js.replace(_pattern, _replacement);
        }
      }
    }

    // Pre-pass: remove typedef/struct definitions BEFORE generic constructor detection
    // typedef struct { ... } Name; -> remove
    js = js.replace(/\btypedef\s+struct\s*\{[^}]*\}\s*\w+\s*;/g, '');
    // struct Name { ... }; -> remove
    js = js.replace(/\bstruct\s+\w+\s*\{[^}]*\}\s*;/g, '');
    // struct Name varName; -> var varName = {};
    js = js.replace(/\bstruct\s+(\w+)\s+(\w+)\s*;/g, 'var $2 = {};');
    js = js.replace(/\b(?:extern\s+)?EspClass\s+ESP\s*;/g, '/* EspClass ESP; */');
    // PascalCaseTypeName varName; -> var varName = {};  (catches struct/class instances like DataPacket myData;)
    js = js.replace(/\b([A-Z]\w+)[ \t]+(\w+)[ \t]*;/g, function (match, typeName, varName) {
      if (/^(Serial|Wire|SPI|WiFi|WiFiClient|WiFiServer|EEPROM|Stream|Print|HardwareSerial|Serial1|Serial2|EspClass)$/.test(typeName)) return match;
      if (/^(If|Else|For|While|Do|Switch|Case|Return|Function|Var|Let|Const|Import|Export|New|Delete|Try|Catch|Finally|Throw|Async|Await|Yield|Static|Super|With|Debugger|In|Of|This|Void|Typeof|Instanceof|Null|Undefined|True|False|Break|Continue|Default)$/.test(typeName)) return match;
      return 'var ' + varName + ' = {};';
    });

    // Generic fallback: any PascalCase identifier used as constructor
    js = js.replace(/\b([A-Z][A-Za-z0-9_]{2,})[ \t]+(\w+)[ \t]*(?:\(([^)]*)\))?[ \t]*;/g, function (match, cls, name, args) {
      // Skip already-handled known types and JS keywords
      if (/^(Servo|LiquidCrystal|WiFiClient|WiFiServer|PubSubClient|WebServer|Serial|String|Array|Object|Math|Date|RegExp|Error|Promise|Map|Set|JSON|Number|Boolean|Function|true|false|null|undefined|NaN|Infinity)$/.test(cls)) return match;
      return `var ${name} = new ${cls}(${args || ''})`;
    });

    // C++ passes I2C objects by reference: `&Wire` is invalid JS. Strip the `&`
    // only inside Adafruit_SSD1306 constructors to avoid breaking `a & b`.
    js = js.replace(/new\s+Adafruit_SSD1306\s*\(([^)]*)\)/g, (_, args) => `new Adafruit_SSD1306(${args.replace(/&\s*/g, '')})`);
    js = js.replace(/new\s+Adafruit_ILI9341\s*\(([^)]*)\)/g, (_, args) => `new Adafruit_ILI9341(${args.replace(/&\s*/g, '')})`);

    // 6. Handle arrays: int arr[10] -> let arr = new Array(10).fill(0)
    js = js.replace(/let\s+(\w+)\s*\[(\d+)\]\s*=\s*\{([^}]*)\}/g, 'let $1 = [$3]');
    js = js.replace(/let\s+(\w+)\s*\[\s*\]\s*=\s*\{([^}]*)\}/g, 'let $1 = [$2]');
    js = js.replace(/let\s+(\w+)\s*\[(\d+)\](?!\s*=)/g, 'let $1 = new Array($2).fill(0)');
    js = js.replace(/let\s+(\w+)\s*\[\s*\](?!\s*=)/g, 'let $1 = []');
    // Also handle var arrays (from pointer/const stripping): var arr[] = {...} -> var arr = [...]
    js = js.replace(/var\s+(\w+)\s*\[\s*\]\s*=\s*\{([^}]*)\}/g, 'var $1 = [$2]');
    // C-style char arrays with string literals: char str[20] = "hi"; / char msg[] = "hi";
    js = js.replace(/let\s+(\w+)\s*\[\s*\d*\s*\]\s*=\s*("[^"]*"|'[^']*')/g, 'let $1 = $2');
    // const char name[] = "..." / const char name[] = `...` -> var name = "..." (after const char -> var)
    js = js.replace(/var\s+(\w+)\s*\[\s*\d*\s*\]\s*=\s*("[^"]*"|'[^']*'|`[^`]*`)/g, 'var $1 = $2');
    js = js.replace(/let\s+(\w+)\s*\[\s*\d*\s*\]\s*=\s*("[^"]*"|'[^']*'|`[^`]*`)/g, 'let $1 = $2');
    // Pointer declarations: WiFiClient* stream = ... -> var stream = ...
    js = js.replace(/\b(\w+)\s*\*\s+(\w+)\s*=/g, 'var $2 =');
    // Re-clean const after pointer rule may have introduced 'const var' or 'const let'
    js = js.replace(/\bconst\s+let\b/g, 'let');
    js = js.replace(/\bconst\s+var\b/g, 'var');

    // 7. Boolean literals
    js = js.replace(/\btrue\b/g, 'true');
    // Strip C/C++ integer/float literal suffixes (e.g. 4294967295UL -> 4294967295, 1.5f -> 1.5)
    js = _stripNumericSuffixes(js);
    // sizeof(expr) -> expr.length (simplified // works for arrays/buffers)
    js = js.replace(/\bsizeof\s*\((\w+)\)/g, '$1.length');
    // Arduino String .c_str() -> already a JS string, just strip
    js = js.replace(/\.\s*c_str\s*\(\s*\)/g, '');
    js = js.replace(/\bfalse\b/g, 'false');

    // 7b. C++ integer division: wrap division with _idiv() for tracked int variables.
    //     In C++, `int / int` truncates toward zero; JS floating-point division does not.
    //     Only wrap when operands are truly integer-typed (never when either operand is a
    //     tracked float/double variable or a float literal).
    if (_intVarNames.size > 0) {
      const _isIntLit = (t) => /^(?:\d+|0[xX][0-9a-fA-F]+|0[bB][01]+)$/.test(t);
      const _isIntOperand = (t) => _isIntLit(t) || (_intVarNames.has(t) && !_floatVarNames.has(t));
      // Build a pattern that matches any tracked integer variable name
      const _intVarPat = Array.from(_intVarNames).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
      // Token: a variable name (word chars) or a numeric literal (possibly with scientific notation)
      const _tok = `(?:${_intVarPat}|\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?|\\w+)`;
      // Match: let/var varName = expr / expr;  (initialization to tracked int variable)
      js = js.replace(
        new RegExp(`\\b(let|var)\\s+(${_intVarPat})\\s*=\\s*(${_tok})\\s*/\\s*(${_tok})\\s*;`, 'g'),
        '$1 $2 = _idiv($3, $4);'
      );
      // Match: varName = expr / expr;  (assignment to tracked int variable)
      js = js.replace(
        new RegExp(`\\b(${_intVarPat})\\s*=\\s*(${_tok})\\s*/\\s*(${_tok})\\s*;`, 'g'),
        '$1 = _idiv($2, $3);'
      );
      // Match: standalone expr / expr inside parentheses: (a / b) or func(a / b)
      // Only wrap when BOTH operands are known integers (literal or tracked int var).
      js = js.replace(
        new RegExp(`\\((${_tok})\\s*/\\s*(${_tok})\\)`, 'g'),
        (match, a, b) => {
          if (_isIntOperand(a) && _isIntOperand(b)) {
            return `(_idiv(${a}, ${b}))`;
          }
          return match;
        }
      );
    }

    // Convert numeric char variable appends to characters: str += c -> str += String.fromCharCode(c)
    if (_charVarNames.size > 0) {
      const _charPat = Array.from(_charVarNames).map(v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
      js = js.replace(new RegExp(`(\\b\\w+)\\s*\\+=\\s*\\b(${_charPat})\\b`, 'g'), '$1 += String.fromCharCode($2)');
      js = js.replace(new RegExp(`(\\b\\w+)\\s*=\\s*\\1\\s*\\+\\s*\\b(${_charPat})\\b`, 'g'), '$1 = $1 + String.fromCharCode($2)');
    }

    // Strip leftover C storage/qualifier keywords that are invalid JS
    // Strip C storage/qualifier keywords that may appear before any type
    js = js.replace(/\b(?:static|volatile|extern|register|PROGMEM)\s+(?=async\b)/g, '');
    js = js.replace(/\b(?:static|volatile|extern|register|PROGMEM)\s+(?=\w)/g, '');
    js = js.replace(/\bPROGMEM\b/g, '');
    // Clean const after the above rule may have introduced 'const var' etc.
    js = js.replace(/\bconst\s+let\b/g, 'let');
    js = js.replace(/\bconst\s+var\b/g, 'var');

    // Preserve single-char literals in print/println/write/serialPrint as string chars instead of ASCII codes
    js = js.replace(/(?:\b(\w+)\.(print|println|write)|\b_a\.(?:serial(?:1|2)?Print(?:ln)?))\s*\(\s*'([^'\\])'\s*\)/g, (match, obj, method, ch) => {
      if (obj && method) return `${obj}.${method}("${ch}")`;
      return match.replace(/'([^'\\])'/, `"$1"`);
    });
    js = js.replace(/(?:\b(\w+)\.(print|println|write)|\b_a\.(?:serial(?:1|2)?Print(?:ln)?))\s*\(\s*'\\([nrt\\])'\s*\)/g, (match, obj, method, esc) => {
      if (obj && method) return `${obj}.${method}("\\${esc}")`;
      return match.replace(/'\\([nrt\\])'/, `"\\$1"`);
    });

    // 7a. Convert C char literals to charCode numbers: '1' -> 49, 'A' -> 65, '\n' -> 10
    // Only single-quoted single characters (not double-quoted strings or multi-char)
    js = js.replace(/'\\n'/g, '10');
    js = js.replace(/'\\r'/g, '13');
    js = js.replace(/'\\t'/g, '9');
    js = js.replace(/'\\\\'/g, '92');
    js = js.replace(/''/g, '0');
    js = js.replace(/'.'/g, (match) => match.charCodeAt(1));

    // 8. Arduino constants
    js = js.replace(/\bHIGH\b/g, '1');
    js = js.replace(/\bLOW\b/g, '0');
    js = js.replace(/\bINPUT_PULLUP\b/g, '"INPUT_PULLUP"');
    js = js.replace(/\bINPUT\b/g, '"INPUT"');
    js = js.replace(/\bOUTPUT\b/g, '"OUTPUT"');
    if (this.board === 'esp32_devkit_v1') {
      // ESP32 DevKit V1: built-in LED is on GPIO2; the common analog
      // pins map to the board's ADC-capable GPIOs.
      js = js.replace(/\bLED_BUILTIN\b/g, '2');
      js = js.replace(/\bBUILTIN_LED\b/g, '2');
      js = js.replace(/\bA0\b/g, '36');
      js = js.replace(/\bA1\b/g, '39');
      js = js.replace(/\bA2\b/g, '34');
      js = js.replace(/\bA3\b/g, '35');
      js = js.replace(/\bA4\b/g, '32');
      js = js.replace(/\bA5\b/g, '33');
    } else if (this.board === 'esp32_s3') {
      // ESP32-S3 DevKitC: built-in LED / RGB LED is on GPIO48
      js = js.replace(/\bLED_BUILTIN\b/g, '48');
      js = js.replace(/\bBUILTIN_LED\b/g, '48');
      js = js.replace(/\bRGB_BUILTIN\b/g, '48');
      js = js.replace(/\bA0\b/g, '1');
      js = js.replace(/\bA1\b/g, '2');
      js = js.replace(/\bA2\b/g, '4');
      js = js.replace(/\bA3\b/g, '5');
      js = js.replace(/\bA4\b/g, '6');
      js = js.replace(/\bA5\b/g, '7');
    } else if (this.board === 'esp32_c3') {
      // ESP32-C3 SuperMini: built-in LED is on GPIO8
      js = js.replace(/\bLED_BUILTIN\b/g, '8');
      js = js.replace(/\bBUILTIN_LED\b/g, '8');
      js = js.replace(/\bA0\b/g, '0');
      js = js.replace(/\bA1\b/g, '1');
      js = js.replace(/\bA2\b/g, '2');
      js = js.replace(/\bA3\b/g, '3');
      js = js.replace(/\bA4\b/g, '4');
      js = js.replace(/\bA5\b/g, '5');
    } else if (this.board === 'esp32_cam') {
      // AI-Thinker ESP32-CAM: Flash LED on GPIO4
      js = js.replace(/\bLED_BUILTIN\b/g, '4');
      js = js.replace(/\bBUILTIN_LED\b/g, '4');
      js = js.replace(/\bFLASH_LED_PIN\b/g, '4');
      js = js.replace(/\bA0\b/g, '36');
      js = js.replace(/\bA1\b/g, '39');
      js = js.replace(/\bA2\b/g, '34');
      js = js.replace(/\bA3\b/g, '35');
      js = js.replace(/\bA4\b/g, '32');
      js = js.replace(/\bA5\b/g, '33');
    } else if (this.board === 'stm32f746_disco') {
      // STM32F746G-DISCO: LED on D13 (PI1); analog pins A0-A5 map to
      // Arduino pin numbers 14-19 (matching the D/A numbering scheme).
      js = js.replace(/\bLED_BUILTIN\b/g, '13');
      js = js.replace(/\bA0\b/g, '14');
      js = js.replace(/\bA1\b/g, '15');
      js = js.replace(/\bA2\b/g, '16');
      js = js.replace(/\bA3\b/g, '17');
      js = js.replace(/\bA4\b/g, '18');
      js = js.replace(/\bA5\b/g, '19');
      js = js.replace(/\bUSER_BTN\b/g, '"PI11"');
      js = js.replace(/\bBUTTON_USER\b/g, '"PI11"');
    } else if (this.board === 'arduino_nano') {
      // Arduino Nano: ATmega328P, LED on D13, A0-A7 analog pins (A0=14..A7=21)
      js = js.replace(/\bLED_BUILTIN\b/g, '13');
      js = js.replace(/\bA0\b/g, '14');
      js = js.replace(/\bA1\b/g, '15');
      js = js.replace(/\bA2\b/g, '16');
      js = js.replace(/\bA3\b/g, '17');
      js = js.replace(/\bA4\b/g, '18');
      js = js.replace(/\bA5\b/g, '19');
      js = js.replace(/\bA6\b/g, '20');
      js = js.replace(/\bA7\b/g, '21');
    } else if (this.board === 'lpc2148') {
      // LPC2148: built-in LEDs on P0.12-P0.15; ADC on P0.26-P0.28
      js = js.replace(/\bLED_BUILTIN\b/g, '12');
      js = js.replace(/\bA0\b/g, '26');
      js = js.replace(/\bA1\b/g, '27');
      js = js.replace(/\bA2\b/g, '28');
    } else if (this.board === 'pico2w') {
      // Raspberry Pi Pico 2 W: LED on GP25, ADC on GP26-28
      js = js.replace(/\bLED_BUILTIN\b/g, '25');
      js = js.replace(/\bA0\b/g, '26');
      js = js.replace(/\bA1\b/g, '27');
      js = js.replace(/\bA2\b/g, '28');
    } else if (this.board === 'teensy41') {
      // Teensy 4.1: Cortex-M7 600MHz, LED on pin 13, A0-A17 analog pins
      js = js.replace(/\bLED_BUILTIN\b/g, '13');
      js = js.replace(/\bA0\b/g, '14');
      js = js.replace(/\bA1\b/g, '15');
      js = js.replace(/\bA2\b/g, '16');
      js = js.replace(/\bA3\b/g, '17');
      js = js.replace(/\bA4\b/g, '18');
      js = js.replace(/\bA5\b/g, '19');
      js = js.replace(/\bA6\b/g, '20');
      js = js.replace(/\bA7\b/g, '21');
      js = js.replace(/\bA8\b/g, '22');
      js = js.replace(/\bA9\b/g, '23');
      js = js.replace(/\bA10\b/g, '24');
      js = js.replace(/\bA11\b/g, '25');
      js = js.replace(/\bA12\b/g, '26');
      js = js.replace(/\bA13\b/g, '27');
      js = js.replace(/\bA14\b/g, '38');
      js = js.replace(/\bA15\b/g, '39');
      js = js.replace(/\bA16\b/g, '40');
      js = js.replace(/\bA17\b/g, '41');
      js = js.replace(/\bBUILTIN_SDCARD\b/g, '254');
    } else {
      js = js.replace(/\bLED_BUILTIN\b/g, '13');
      js = js.replace(/\bA0\b/g, '14');
      js = js.replace(/\bA1\b/g, '15');
      js = js.replace(/\bA2\b/g, '16');
      js = js.replace(/\bA3\b/g, '17');
      js = js.replace(/\bA4\b/g, '18');
      js = js.replace(/\bA5\b/g, '19');
    }
    js = js.replace(/\bDEC\b/g, '10');
    js = js.replace(/\bHEX\b/g, '16');
    js = js.replace(/\bOCT\b/g, '8');
    js = js.replace(/\bBIN\b/g, '2');
    js = js.replace(/\bMSBFIRST\b/g, '1');
    js = js.replace(/\bLSBFIRST\b/g, '0');

    // 9b. Strip unsupported C++ type declarations
    js = js.replace(/\bunsigned\s+long\s+/g, 'var ');
    js = js.replace(/\bunsigned\s+int\s+/g, 'var ');
    js = js.replace(/\bunsigned\s+short\s+/g, 'var ');
    js = js.replace(/\bunsigned\s+char\s+/g, 'var ');
    js = js.replace(/\bconst\s+char\s*\*\s*/g, 'var ');
    js = js.replace(/\bconst\s+char\s+/g, 'var ');
    js = js.replace(/\bconst\s+String\s*/g, 'var ');
    js = js.replace(/\bconst\s+int\s+/g, 'var ');
    js = js.replace(/\bconst\s+float\s+/g, 'var ');
    js = js.replace(/\bconst\s+double\s+/g, 'var ');
    js = js.replace(/\bint\s+(?=[a-zA-Z_])/g, 'var ');
    js = js.replace(/\bfloat\s+(?=[a-zA-Z_])/g, 'var ');
    js = js.replace(/\bdouble\s+(?=[a-zA-Z_])/g, 'var ');
    js = js.replace(/\blong\s+(?=[a-zA-Z_])/g, 'var ');
    js = js.replace(/\bshort\s+(?=[a-zA-Z_])/g, 'var ');
    js = js.replace(/\bchar\s+(?=[a-zA-Z_])/g, 'var ');
    js = js.replace(/\bbyte\s+(?=[a-zA-Z_])/g, 'var ');
    js = js.replace(/\bString\s+/g, 'var ');

    // 9c. Map Arduino API calls to _a.* (provided by buildContext + plugins)
    // Standard C math (sin, cos, atan2, sqrt, etc.) is mapped by the regex
    // rules in Section 4 to Math.*. Only Arduino-specific and plugin-provided
    // functions that need _a.* prefix are listed here.
    // For STM32F746 board, skip Arduino-specific APIs (pinMode, digitalWrite, etc.)
    // since users write register-level / HAL code. Keep delay/delayMicroseconds
    // since the HAL delay runtime uses them internally.
    const _isStm32 = this.board === 'stm32f746_disco' && !/\b(pinMode|digitalWrite|digitalRead|analogRead|analogWrite|STM32Ethernet)\b/.test(code);
    const API = _isStm32 ? [
      ['delay', '_a.delay'],
      ['delayMicroseconds', '_a.delayMicroseconds'],
      ['yield', '_a.yield'],
      ['millis', '_a.millis'],
      ['micros', '_a.micros'],
      ['min', '_a.min'],
      ['max', '_a.max'],
      ['map', '_a.map'],
      ['constrain', '_a.constrain'],
      ['random', '_a.random'],
      ['randomSeed', '_a.randomSeed'],
      ['snprintf', '_a.snprintf'],
      ['strlen', '_a.strlen'],
    ] : [
      ['delay', '_a.delay'],
      ['delayMicroseconds', '_a.delayMicroseconds'],
      ['yield', '_a.yield'],
      ['pinMode', '_a.pinMode'],
      ['digitalWrite', '_a.digitalWrite'],
      ['digitalRead', '_a.digitalRead'],
      ['analogWrite', '_a.analogWrite'],
      ['analogRead', '_a.analogRead'],
      ['analogReference', '_a.analogReference'],
      ['millis', '_a.millis'],
      ['micros', '_a.micros'],
      ['tone', '_a.tone'],
      ['noTone', '_a.noTone'],
      ['pulseIn', '_a.pulseIn'],
      ['pulseInLong', '_a.pulseInLong'],
      ['attachInterrupt', '_a.attachInterrupt'],
      ['detachInterrupt', '_a.detachInterrupt'],
      ['noInterrupts', '_a.noInterrupts'],
      ['interrupts', '_a.interrupts'],
      ['randomSeed', '_a.randomSeed'],
      ['random', '_a.random'],
      ['ntpEpoch', '_a.ntpEpoch'],
      ['map', '_a.map'],
      ['constrain', '_a.constrain'],
      ['atan2', '_a.atan2'],
      ['min', '_a.min'],
      ['max', '_a.max'],
      ['sin8', '_a.sin8'],
      ['cos8', '_a.cos8'],
      ['shiftIn', '_a.shiftIn'],
      ['shiftOut', '_a.shiftOut'],
      ['bitRead', '_a.bitRead'],
      ['bitWrite', '_a.bitWrite'],
      ['bitSet', '_a.bitSet'],
      ['bitClear', '_a.bitClear'],
      ['bit', '_a.bit'],
      ['lowByte', '_a.lowByte'],
      ['highByte', '_a.highByte'],
      ['sensorValue', '_a.sensorValue'],
      ['digitalPinToInterrupt', '_a.digitalPinToInterrupt'],
      // ESP32 APIs
      ['ledcSetup', '_a.ledcSetup'],
      ['ledcSetupChannel', '_a.ledcSetupChannel'],
      ['ledcAttachPin', '_a.ledcAttachPin'],
      ['ledcAttach', '_a.ledcAttach'],
      ['ledcDetachPin', '_a.ledcDetachPin'],
      ['ledcDetach', '_a.ledcDetach'],
      ['ledcWriteTone', '_a.ledcWriteTone'],
      ['ledcWriteNote', '_a.ledcWriteNote'],
      ['ledcWrite', '_a.ledcWrite'],
      ['ledcReadFreq', '_a.ledcReadFreq'],
      ['ledcRead', '_a.ledcRead'],
      ['ledcFade', '_a.ledcFade'],
      ['dacWrite', '_a.dacWrite'],
      ['analogReadMilliVolts', '_a.analogReadMilliVolts'],
      ['analogReadMicroVolts', '_a.analogReadMicroVolts'],
      ['analogReadResolution', '_a.analogReadResolution'],
      ['analogWriteResolution', '_a.analogWriteResolution'],
      ['analogSetWidth', '_a.analogSetWidth'],
      ['analogSetAttenuation', '_a.analogSetAttenuation'],
      ['analogSetPinAttenuation', '_a.analogSetPinAttenuation'],
      ['analogSetClockDiv', '_a.analogSetClockDiv'],
      ['analogSetCycles', '_a.analogSetCycles'],
      ['touchRead', '_a.touchRead'],
      ['hallRead', '_a.hallRead'],
      ['temperatureRead', '_a.temperatureRead'],
      ['timerBegin', '_a.timerBegin'],
      ['timerEnd', '_a.timerEnd'],
      ['timerAttachInterrupt', '_a.timerAttachInterrupt'],
      ['timerDetachInterrupt', '_a.timerDetachInterrupt'],
      ['timerAlarmWrite', '_a.timerAlarmWrite'],
      ['timerAlarmEnable', '_a.timerAlarmEnable'],
      ['timerAlarmDisable', '_a.timerAlarmDisable'],
      ['timerAlarm', '_a.timerAlarm'],
      ['timerStart', '_a.timerStart'],
      ['timerStop', '_a.timerStop'],
      ['timerRestart', '_a.timerRestart'],
      ['timerRead', '_a.timerRead'],
      ['timerReadMicros', '_a.timerReadMicros'],
      ['timerReadSeconds', '_a.timerReadSeconds'],
      ['timerSetFrequency', '_a.timerSetFrequency'],
      ['timerGetFrequency', '_a.timerGetFrequency'],
      ['esp_timer_get_time', '_a.esp_timer_get_time'],
      ['esp_task_wdt_init', '_a.esp_task_wdt_init'],
      ['esp_task_wdt_add', '_a.esp_task_wdt_add'],
      ['esp_task_wdt_reset', '_a.esp_task_wdt_reset'],
      ['esp_task_wdt_delete', '_a.esp_task_wdt_delete'],
      ['esp_task_wdt_deinit', '_a.esp_task_wdt_deinit'],
      // C standard library
      ['snprintf', '_a.snprintf'],
      ['strlen', '_a.strlen'],
    ];

    for (const [orig, mapped] of API) {
      js = js.replace(new RegExp(`\\b${orig}\\b(?=\\s*\\()`, 'g'), mapped);
    }

    // Arduino bitSet / bitClear / bitWrite mutate their first lvalue argument in place
    for (const _bFn of ['bitSet', 'bitClear', 'bitWrite']) {
      const _marker = `_a.${_bFn}(`;
      let _searchFrom = 0;
      while (true) {
        const _idx = js.indexOf(_marker, _searchFrom);
        if (_idx < 0) break;
        const _argsStart = _idx + _marker.length;
        let _depth = 1, _p = _argsStart, _firstComma = -1;
        let _inStr = null;
        while (_p < js.length && _depth > 0) {
          const _ch = js[_p];
          if (_inStr) {
            if (_ch === '\\') { _p += 2; continue; }
            if (_ch === _inStr) _inStr = null;
          } else if (_ch === '"' || _ch === "'" || _ch === '`') {
            _inStr = _ch;
          } else if (_ch === '(' || _ch === '[') {
            _depth++;
          } else if (_ch === ')' || _ch === ']') {
            _depth--;
          } else if (_ch === ',' && _depth === 1 && _firstComma < 0) {
            _firstComma = _p;
          }
          _p++;
        }
        if (_depth === 0 && _firstComma > _argsStart) {
          const _lval = js.slice(_argsStart, _firstComma).trim();
          if (/^[A-Za-z_]\w*(?:\s*\[[^\]]+\])?$/.test(_lval)) {
            const _callEnd = _p;
            const _origCall = js.slice(_idx, _callEnd);
            const _wrapped = `(${_lval} = ${_origCall})`;
            js = js.slice(0, _idx) + _wrapped + js.slice(_callEnd);
            _searchFrom = _idx + _wrapped.length;
            continue;
          }
        }
        _searchFrom = _argsStart;
      }
    }

    // Convert &ref args in I2S calls to reference objects: &bytesWritten -> __i2sRef1
    // then read back after: bytesWritten = __i2sRef1.val
    js = js.replace(/(await\s+)?(_a\.i2s(?:Write|Read))\s*\(([^)]*)\)/g, (_, awaitPrefix, fn, args) => {
      let refCount = 0;
      const refNames = [];
      const newArgs = args.replace(/&\s*(\w+)/g, (m, refName) => {
        refCount++;
        const rn = '__i2sRef' + refCount;
        refNames.push({ ref: rn, var: refName });
        return rn;
      });
      let prefix = '';
      for (const r of refNames) {
        prefix += 'var ' + r.ref + '={val:0};';
      }
      let result = (awaitPrefix || '') + fn + '(' + newArgs + ')';
      for (const r of refNames) {
        result += ';' + r.var + '=' + r.ref + '.val';
      }
      return prefix + result;
    });

    // Make delay async
    js = js.replace(/_a\.delay\s*\(/g, 'await _a.delay(');
    js = js.replace(/_a\.delayMicroseconds\s*\(/g, 'await _a.delayMicroseconds(');
    js = js.replace(/_a\.yield\s*\(/g, 'await _a.yield(');
    js = js.replace(/_a\.pulseIn\s*\(/g, 'await _a.pulseIn(');
    js = js.replace(/_a\.pulseInLong\s*\(/g, 'await _a.pulseInLong(');

    // Stepper.step() is blocking on real hardware // await the animated motion
    js = js.replace(/(?<!await\s)_a\.stepperStep\s*\(/g, 'await _a.stepperStep(');
    // TB6600.step() is blocking too — without await the sketch races ahead and
    // starts the next move while this one is still running, so the concurrent
    // forward/reverse step loops cancel each other and the shaft never turns.
    js = js.replace(/(?<!await\s)_a\.tb6600Step\s*\(/g, 'await _a.tb6600Step(');
    js = js.replace(/(?<!await\s)_a\.ledcFade\s*\(/g, 'await _a.ledcFade(');

    // Wrap scalar pass-by-reference arguments at call sites in lightweight getter/setter boxes
    for (const [fnName, refMeta] of userFnRefParams.entries()) {
      const refIdxSet = new Set(refMeta.map(r => r.index));
      const callRe = new RegExp(`(?<!function\\s)(?<![\\w.])\\b${fnName}\\s*\\(`, 'g');
      let out = '', last = 0, cm;
      while ((cm = callRe.exec(js)) !== null) {
        const argStart = cm.index + cm[0].length;
        let depth = 1, p = argStart, inStr = null;
        while (p < js.length && depth > 0) {
          const ch = js[p];
          if (inStr) {
            if (ch === '\\') { p += 2; continue; }
            if (ch === inStr) inStr = null;
            p++;
            continue;
          }
          if (ch === '"' || ch === '\'' || ch === '`') { inStr = ch; p++; continue; }
          if (ch === '(' || ch === '[' || ch === '{') depth++;
          else if (ch === ')' || ch === ']' || ch === '}') depth--;
          p++;
        }
        if (depth !== 0) break;
        const rawArgs = js.slice(argStart, p - 1);
        const args = _splitTopLevelArgs(rawArgs);
        const wrappedArgs = args.map((arg, idx) => {
          if (!refIdxSet.has(idx)) return arg;
          const t = arg.trim();
          const refForward = t.match(/^(__ref_\w+)\.v$/);
          if (refForward) return refForward[1];
          if (/^[A-Za-z_]\w*$/.test(t)) {
            return `{ get v() { return ${t}; }, set v(_v) { ${t} = _v; } }`;
          }
          return `{ get v() { return (${t}); }, set v(_v) {} }`;
        });
        out += js.slice(last, argStart) + wrappedArgs.join(', ') + ')';
        last = p;
        callRe.lastIndex = p;
      }
      out += js.slice(last);
      js = out;
    }

    // Keep pure helper functions & ISRs synchronous so calls inside ISRs don't split across microtasks.
    // Only functions that contain `await` (or transitively call an async function) stay `async`.
    const _fnBodies = new Map();
    for (const name of userFnNames) {
      const m = js.match(new RegExp(`\\basync\\s+function\\s+${name}\\s*\\([^)]*\\)\\s*\\{`));
      if (!m) continue;
      const bStart = m.index + m[0].length;
      const bEnd = _findMatchingBrace(js, bStart);
      if (bEnd !== -1) _fnBodies.set(name, js.slice(bStart, bEnd));
    }
    const asyncFnNames = new Set(['setup', 'loop']);
    for (const [name, body] of _fnBodies.entries()) {
      if (/\bawait\b/.test(body)) asyncFnNames.add(name);
    }
    let _asyncChanged = true;
    while (_asyncChanged) {
      _asyncChanged = false;
      for (const [name, body] of _fnBodies.entries()) {
        if (asyncFnNames.has(name)) continue;
        for (const aName of asyncFnNames) {
          if (aName === name) continue;
          if (new RegExp(`(?<![\\w.])\\b${aName}\\s*\\(`).test(body)) {
            asyncFnNames.add(name);
            _asyncChanged = true;
            break;
          }
        }
      }
    }
    for (const name of userFnNames) {
      if (!asyncFnNames.has(name)) {
        js = js.replace(
          new RegExp(`\\basync\\s+(function\\s+${name}\\s*\\()`),
          '$1'
        );
      } else {
        js = js.replace(
          new RegExp(`(?<!function\\s)(?<!await\\s)(?<![\\w.])\\b${name}\\s*\\(`, 'g'),
          `await ${name}(`
        );
      }
    }

    // Remove C++ type casts like (int), (float), etc.
    js = js.replace(new RegExp(`\\((?:${_typePat}|size_t)\\)\\s*`, 'g'), '');

    // C++ pointer dereference: *(type *)var -> var
    // e.g. *(int *)data -> data, *(float *)ptr -> ptr
    js = js.replace(new RegExp(`\\*\\(\\s*(?:${_typePat}|size_t)\\s*\\*\\)\\s*(\\w+)`, 'g'), '$1');

    // memcpy(&dest, src, sizeof(dest)) -> dest = src (for struct copy)
    // Also matches after sizeof has been replaced with .length
    js = js.replace(/\bmemcpy\s*\(\s*&(\w+)\s*,\s*(\w+)\s*,\s*(?:\1\.length|sizeof\s*\(\s*\1\s*\))\s*\)/g, '$1 = $2');

    // memcpy(dest, src, len) -> _a.memcpy(dest, src, len) // fallback
    js = js.replace(/\bmemcpy\s*\(([^)]+)\)/g, '_a.memcpy($1)');

    // StructType varName = { field: value, ... }; -> var varName = { field: value, ... };
    js = js.replace(/\b(\w+)\s+(\w+)\s*=\s*\{/g, function (match, type, name) {
      // Skip known keywords, function calls, etc.
      if (/^(var|let|const|function|return|if|else|for|while|do|switch|case|break|continue|new|delete|typeof|instanceof|void|null|undefined|true|false|this|class|extends|import|export|default|try|catch|finally|throw|async|await|yield|static|super|with|debugger|in|of)$/.test(type)) return match;
      return 'var ' + name + ' = {';
    });

    // String() -> String()  (already fine for JS)
    // String to string comparison: == for strings works in JS, so fine
    // .charAt(), .length, .indexOf() // all work in JS

    // Fix: handle C++ string char arrays declared as: char str[20];
    // Already handled above

    // Arduino String methods are in-place but JS String.prototype methods return new strings.
    // Convert: command.trim();  ->  command = command.trim();
    // Convert: command.toLowerCase();  ->  command = command.toLowerCase();
    // Convert: command.toUpperCase();  ->  command = command.toUpperCase();
    js = js.replace(/\b(\w+)\.trim\(\)\s*;/g, function (_, v) { return v + ' = ' + v + '.trim();'; });
    js = js.replace(/\b(\w+)\.toLowerCase\(\)\s*;/g, function (_, v) { return v + ' = ' + v + '.toLowerCase();'; });
    js = js.replace(/\b(\w+)\.toUpperCase\(\)\s*;/g, function (_, v) { return v + ' = ' + v + '.toUpperCase();'; });

    // Arduino String.toInt() -> parseInt(str, 10) || 0
    js = js.replace(/\.toInt\(\)/g, '|0');
    // Arduino String.toFloat() -> parseFloat(str) || 0
    js = js.replace(/\.toFloat\(\)/g, '*1');
    // Arduino String.length() -> .length (JS property, not method)
    js = js.replace(/\.length\(\)/g, '.length');
    // Arduino String.charAt(n) -> [n]
    js = js.replace(/\.charAt\s*\(([^)]+)\)/g, '[$1]');

    if (_rawStrLiterals.length > 0) {
      js = js.replace(/`__ARDUSIM_RAWSTR_(\d+)__`/g, (m, idx) => {
        const i = Number(idx);
        return _rawStrLiterals[i] !== undefined ? _rawStrLiterals[i] : m;
      });
    }

    // Register RTC_DATA_ATTR getters so values persist across deep sleep & restart
    if (_rtcVars.length > 0) {
      js += '\n' + _rtcVars.map(n => `_a._rtcRegister("${n}", function(){ return ${n}; });`).join('\n');
    }

    if (this._debugMode || (this._breakpoints && this._breakpoints.size > 0)) {
      js = this._instrumentDebugJs(js);
    }

    return js;
  }

  /* -------------- INTERACTIVE DEBUGGER INSTRUMENTATION -------------- */
  _extractDeclaredDebugVars(js) {
    const vars = new Set();
    const reserved = new Set([
      'setup', 'loop', '_a', '_s', 'await', 'async', 'function', 'return',
      'var', 'let', 'const', 'if', 'else', 'for', 'while', 'do', 'switch',
      'case', 'default', 'break', 'continue', 'try', 'catch', 'finally',
      'throw', 'new', 'typeof', 'instanceof', 'void', 'true', 'false', 'null',
      'undefined', 'this', 'Math', 'String', 'Number', 'Boolean', 'Array', 'Object',
      '_idiv', '_toChar', 'Serial', 'Wire', 'SPI', 'ESP', 'WiFi',
    ]);
    // Match `let x`, `var x`, `const x`
    let m;
    const varDeclRe = /\b(?:let|var|const)\s+([A-Za-z_]\w*)/g;
    while ((m = varDeclRe.exec(js)) !== null) {
      if (!reserved.has(m[1]) && !m[1].startsWith('__')) vars.add(m[1]);
    }
    // Match `function name(p1, p2)` parameters
    const fnParamRe = /\bfunction\s+[A-Za-z_]\w*\s*\(([^)]*)\)/g;
    while ((m = fnParamRe.exec(js)) !== null) {
      const params = m[1].split(',').map(p => p.trim().split('=')[0].trim()).filter(Boolean);
      for (const p of params) {
        if (/^[A-Za-z_]\w*$/.test(p) && !reserved.has(p) && !p.startsWith('__')) vars.add(p);
      }
    }
    return Array.from(vars).slice(0, 48);
  }

  _instrumentDebugJs(js) {
    const vars = this._extractDeclaredDebugVars(js);
    const snapExpr = vars.length > 0
      ? `()=>{const _s={};${vars.map(v => `try{if(typeof ${v}!=='function')_s.${v}=${v};}catch(_){}`).join('')}return _s;}`
      : '()=>({})';

    const lines = js.split('\n');
    const out = [];
    const braceStack = []; // entries: 'fn' | 'block' | 'obj'
    let fnDepth = null;
    let parenDepth = 0;
    let inBlockComment = false;
    let prevCodeEnd = '';
    let prevWasControlNoBrace = false;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const lineNum = i + 1;
      const trimmed = rawLine.trim();

      const canInstrument =
        fnDepth !== null &&
        braceStack.length > 0 &&
        braceStack[braceStack.length - 1] !== 'obj' &&
        parenDepth === 0 &&
        !inBlockComment &&
        !prevWasControlNoBrace &&
        (prevCodeEnd === '' || prevCodeEnd === ';' || prevCodeEnd === '{' || prevCodeEnd === '}' || prevCodeEnd === ':') &&
        trimmed.length > 0 &&
        !trimmed.startsWith('//') &&
        !trimmed.startsWith('/*') &&
        !trimmed.startsWith('*') &&
        !/^(?:\}|else\b|catch\b|finally\b|while\b|case\b|default\s*:|\.|,|\)|\]|\bfunction\b|\basync\s+function\b)/.test(trimmed);

      if (canInstrument) {
        const indentMatch = rawLine.match(/^\s*/);
        const indent = indentMatch ? indentMatch[0] : '';
        const codePart = rawLine.slice(indent.length);
        out.push(`${indent}if(_a._dbgShouldPause(${lineNum}))await _a._dbgPause(${lineNum},${snapExpr});${codePart}`);
      } else {
        out.push(rawLine);
      }

      // Scan tokens on rawLine cleanly to update braceStack, parenDepth, inBlockComment, and trailing char
      let lineTrailing = '';
      let cleanLine = '';
      let inStr = null;
      for (let j = 0; j < rawLine.length; j++) {
        const ch = rawLine[j];
        const next = rawLine[j + 1];

        if (inBlockComment) {
          if (ch === '*' && next === '/') {
            inBlockComment = false;
            j++;
          }
          continue;
        }
        if (inStr) {
          if (ch === '\\') { j++; continue; }
          if (ch === inStr) inStr = null;
          continue;
        }
        if (ch === '/' && next === '/') break;
        if (ch === '/' && next === '*') {
          inBlockComment = true;
          j++;
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') {
          inStr = ch;
          cleanLine += ch;
          lineTrailing = ch;
          continue;
        }

        cleanLine += ch;
        if (!/\s/.test(ch)) lineTrailing = ch;

        if (ch === '(') parenDepth++;
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
        else if (ch === '{') {
          const beforeBrace = cleanLine.slice(0, -1).trimEnd();
          const isFnStart = /\b(?:async\s+)?function\b[^;]*$/.test(beforeBrace) && /\)\s*$/.test(beforeBrace);
          const isObjLit = /(?:=|:|,|\(|\[|\breturn|\?)\s*$/.test(beforeBrace) && !/\b(?:case\s+[^:]+|default)\s*:$/.test(beforeBrace);
          if (isFnStart) {
            braceStack.push('fn');
            if (fnDepth === null) fnDepth = braceStack.length;
          } else {
            braceStack.push(isObjLit ? 'obj' : 'block');
          }
        } else if (ch === '}') {
          if (braceStack.length > 0) {
            braceStack.pop();
            if (fnDepth !== null && braceStack.length < fnDepth) {
              fnDepth = null;
            }
          }
        }
      }

      const cleanTrim = cleanLine.trim();
      if (cleanTrim) {
        prevCodeEnd = lineTrailing;
        // Detect brace-less single-line control headers like `if (x)` or `else` or `for (...)`
        const opensBlock = lineTrailing === '{';
        const isControlHeader = /^(?:\}\s*)?(?:if|for|while)\s*\([\s\S]*\)$/.test(cleanTrim) || /^(?:\}\s*)?else$/.test(cleanTrim);
        prevWasControlNoBrace = !opensBlock && isControlHeader;
      }
    }

    return out.join('\n');
  }

  /* -------------- EXECUTION CONTEXT -------------- */
  buildContext() {
    const self = this;

    // AVR register emulation (PORTx/DDRx/PINx) -- Uno/Nano port-to-pin map:
    // PORTD -> D0-D7, PORTB -> D8-D13 (B6/B7 unexposed), PORTC -> A0-A5 (D14-D19).
    const _avrPins = { D: [0, 1, 2, 3, 4, 5, 6, 7], B: [8, 9, 10, 11, 12, 13, null, null], C: [14, 15, 16, 17, 18, 19, null, null] };
    const _avrGet = () => {
      if (!self._avrState) self._avrState = { ddr: { D: 0, B: 0, C: 0 }, port: { D: 0, B: 0, C: 0 } };
      return self._avrState;
    };
    const _avrA = () => self._a || result._a;

    const result = {
      _a: {
        _dbgShouldPause(line) {
          return Boolean(self.isRunning && (self._dbgStepPending || self._breakpoints?.has(line)));
        },
        async _dbgPause(line, snapFn) {
          if (!self.isRunning) return;
          self._dbgStepPending = false;
          self._dbgPausedLine = line;
          self.isPaused = true;
          try {
            self._dbgLastLocals = typeof snapFn === 'function' ? (snapFn() || {}) : {};
          } catch (_) {
            self._dbgLastLocals = {};
          }
          if (typeof self.onDebugPause === 'function') {
            self.onDebugPause({
              line,
              locals: { ...self._dbgLastLocals },
              loopCount: self._loopCount,
              simTime: self.simTime,
            });
          }
          await new Promise(resolve => {
            self._dbgPauseResolve = resolve;
          });
          self._dbgPausedLine = null;
          if (!self.isRunning) {
            throw new Error('SIMULATION_STOPPED');
          }
        },
        /* AVR registers -- DDRx sets direction (and re-applies the PORTx latch),
           PORTx drives output bits / enables pull-ups on input bits, PINx reads */
        avrWriteDdr(port, val) {
          if (!_avrPins[port]) return;
          const st = _avrGet();
          const v = val & 0xFF;
          st.ddr[port] = v;
          for (let b = 0; b < 8; b++) {
            const pin = _avrPins[port][b];
            if (pin == null) continue;
            if ((v >> b) & 1) {
              _avrA().pinMode(pin, 'OUTPUT');
              _avrA().digitalWrite(pin, (st.port[port] >> b) & 1);
            } else {
              _avrA().pinMode(pin, ((st.port[port] >> b) & 1) ? 'INPUT_PULLUP' : 'INPUT');
            }
          }
        },
        avrWritePort(port, val) {
          if (!_avrPins[port]) return;
          const st = _avrGet();
          const v = val & 0xFF;
          st.port[port] = v;
          for (let b = 0; b < 8; b++) {
            const pin = _avrPins[port][b];
            if (pin == null) continue;
            if ((st.ddr[port] >> b) & 1) _avrA().digitalWrite(pin, (v >> b) & 1);
            else _avrA().pinMode(pin, ((v >> b) & 1) ? 'INPUT_PULLUP' : 'INPUT');
          }
        },
        avrTogglePort(port, mask) {
          if (!_avrPins[port]) return;
          const st = _avrGet();
          this.avrWritePort(port, (st.port[port] ^ (mask & 0xFF)) & 0xFF);
        },
        avrReadPort(port) { return _avrPins[port] ? (_avrGet().port[port] & 0xFF) : 0; },
        avrReadDdr(port) { return _avrPins[port] ? (_avrGet().ddr[port] & 0xFF) : 0; },
        avrReadPin(port) {
          if (!_avrPins[port]) return 0;
          const st = _avrGet();
          let v = 0;
          for (let b = 0; b < 8; b++) {
            const pin = _avrPins[port][b];
            if (pin == null) { if ((st.port[port] >> b) & 1) v |= (1 << b); continue; }
            if (_avrA().digitalRead(pin)) v |= (1 << b);
          }
          return v;
        },
        /* Pin control */
        pinMode(pin, mode) {
          const check = self._warnEsp32Pin(pin, 'pinMode', mode);
          if (check && check.level === 'error') return;
          const key = `pin_${pin}`;
          self.pinModes[key] = mode;
          const val = self.pinStates[key] !== undefined ? self.pinStates[key] : (mode === 'INPUT_PULLUP' ? 1 : (mode === 'INPUT_PULLDOWN' ? 0 : 0));
          self._emitPinChange(key, val);
        },
        digitalWrite(pin, val) {
          const check = self._warnEsp32Pin(pin, 'digitalWrite');
          if (check && check.level === 'error') return;
          const key = `pin_${pin}`;
          const v = val ? 1 : 0;
          self.pinStates[key] = v;
          self._emitPinChange(key, v);
        },
        digitalRead(pin) {
          const key = `pin_${pin}`;
          if (self._hmiOverrides && self._hmiOverrides[key] !== undefined) {
            return self._hmiOverrides[key] > 0 ? 1 : 0;
          }

          if (pin === 'PI11' || pin === 'USER_BTN' || key === 'pin_PI11' || key === 'pin_USER_BTN') {
            const canvas = window.CircuitCanvas;
            const board = canvas && canvas.components ? canvas.components.find(c => c.type === 'stm32f746_disco') : null;
            if (board && board.runtimeState && board.runtimeState._userBtnPressed) return 1;
          }

          if (self._isEsp32Family() && Number(pin) === (self.board === 'esp32_c3' ? 9 : 0)) {
            const canvas = window.CircuitCanvas;
            const board = canvas && canvas.components
              ? (typeof canvas.getBoardInstByIndex === 'function'
                ? canvas.getBoardInstByIndex(self.boardIndex)
                : canvas.components.find(c => c.type === self.board))
              : null;
            if (board && board.runtimeState && board.runtimeState._userBtnPressed) return 0;
            if (self.pinStates[key] === undefined) return 1;
          }

          // Live keypad column detection: compute column state on-read
          // based on current row pin states, so each scan row gets correct values.
          const canvas = window.CircuitCanvas;
          if (canvas && canvas.components && canvas.wires) {
            const keyMap = [
              ['1', '2', '3', 'A'],
              ['4', '5', '6', 'B'],
              ['7', '8', '9', 'C'],
              ['*', '0', '#', 'D']
            ];
            for (const inst of canvas.components) {
              if (inst.type !== 'keypad_4x4') continue;
              const pressedKey = inst.runtimeState?.pressedKey ?? inst.props?.pressedKey ?? null;
              if (!pressedKey) continue;
              // Find which column pin of this keypad is connected to the Arduino pin being read
              let colIdx = -1;
              for (let c = 0; c < 4; c++) {
                const cPinId = 'C' + (c + 1);
                for (const w of canvas.wires) {
                  let arduinoPinNum = null;
                  if (w.from.instId === inst.id && w.from.pinId === cPinId) {
                    const other = canvas.components.find(ci => ci.id === w.to.instId);
                    if (other && (other.type === 'arduino_uno' || other.type === 'arduino_nano' || other.type === 'esp32_devkit_v1' || other.type === 'stm32f746_disco' || other.type === 'lpc2148')) {
                      arduinoPinNum = canvas._pinToNumber(w.to.pinId);
                    }
                  } else if (w.to.instId === inst.id && w.to.pinId === cPinId) {
                    const other = canvas.components.find(ci => ci.id === w.from.instId);
                    if (other && (other.type === 'arduino_uno' || other.type === 'arduino_nano' || other.type === 'esp32_devkit_v1' || other.type === 'stm32f746_disco' || other.type === 'lpc2148')) {
                      arduinoPinNum = canvas._pinToNumber(w.from.pinId);
                    }
                  }
                  if (arduinoPinNum === pin) { colIdx = c; break; }
                }
                if (colIdx >= 0) break;
              }
              if (colIdx < 0) continue;
              // Find which row and column the pressed key is on
              let pressedRow = -1, pressedCol = -1;
              for (let r = 0; r < 4; r++) {
                for (let c = 0; c < 4; c++) {
                  if (keyMap[r][c] === pressedKey) { pressedRow = r; pressedCol = c; }
                }
              }
              if (pressedRow < 0 || pressedCol < 0) continue;
              // Only respond if the scanned column matches the pressed key's column
              if (colIdx !== pressedCol) return 1;
              // Check if that row pin is currently LOW
              const rPinId = 'R' + (pressedRow + 1);
              for (const w of canvas.wires) {
                let rPinNum = null;
                if (w.from.instId === inst.id && w.from.pinId === rPinId) {
                  const other = canvas.components.find(ci => ci.id === w.to.instId);
                  if (other && (other.type === 'arduino_uno' || other.type === 'arduino_nano' || other.type === 'esp32_devkit_v1' || other.type === 'stm32f746_disco' || other.type === 'lpc2148')) {
                    rPinNum = canvas._pinToNumber(w.to.pinId);
                  }
                } else if (w.to.instId === inst.id && w.to.pinId === rPinId) {
                  const other = canvas.components.find(ci => ci.id === w.from.instId);
                  if (other && (other.type === 'arduino_uno' || other.type === 'arduino_nano' || other.type === 'esp32_devkit_v1' || other.type === 'stm32f746_disco' || other.type === 'lpc2148')) {
                    rPinNum = canvas._pinToNumber(w.from.pinId);
                  }
                }
                if (rPinNum !== null) {
                  const rState = self.pinStates[`pin_${rPinNum}`];
                  if (rState === 0) return 0;
                  break;
                }
              }
              return 1;
            }
          }

          const state = self.pinStates[key];
          if (state !== undefined) {
            return state > 0 ? 1 : 0;
          }

          // Live canvas net fallback (e.g. setup() or reads before the next frame)
          if (canvas && typeof canvas._tracePinNet === 'function' && typeof canvas._pinToNumber === 'function') {
            const board = typeof canvas.getBoardInstByIndex === 'function'
              ? canvas.getBoardInstByIndex(self.boardIndex)
              : (typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
            if (board) {
              const def = (window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS || {})[board.type];
              const pinNum = Number(pin);
              const pinDef = def && Array.isArray(def.pins)
                ? def.pins.find(p => p.type !== 'power' && p.type !== 'gnd' && canvas._pinToNumber(p.id) === pinNum)
                : null;
              const wt = pinDef && typeof canvas._getWireTarget === 'function'
                ? canvas._getWireTarget(board.id, pinDef.id)
                : null;
              if (wt && wt.inst) {
                const net = canvas._tracePinNet(wt.inst.id, wt.pinId);
                const maxV = (board.type === 'arduino_uno' || board.type === 'arduino_nano') ? 5.0 : 3.3;
                if (net && Array.isArray(net.sources) && net.sources.some(s => s.pinNum !== pinNum && s.voltage >= maxV / 2)) {
                  return 1;
                }
                if (net && Array.isArray(net.grounds) && net.grounds.some(g => g.pinNum !== pinNum)) {
                  return 0;
                }
              }
            }
          }

          if (self.pinModes[key] === 'INPUT_PULLUP') {
            return 1;
          }
          return 0;
        },
        analogWrite(pin, val) {
          const check = self._warnEsp32Pin(pin, 'analogWrite');
          if (check && check.level === 'error') return;
          const key = `pin_${pin}`;
          if (self._isEsp32Family() && (!self.pinModes[key] || self.pinModes[key] === 'INPUT')) {
            self.pinModes[key] = 'PWM';
          }
          const v = Math.max(0, Math.min(255, Math.round(Number(val) || 0)));
          self.pinStates[key] = v;
          self._emitPinChange(key, v);
        },
        analogRead(pin) {
          const key = `pin_${pin}`;
          if (!self.pinModes[key]) {
            self.pinModes[key] = 'INPUT';
          }
          if (self._hmiOverrides && self._hmiOverrides[key] !== undefined) {
            return Math.max(0, Math.min(1023, Math.round(Number(self._hmiOverrides[key]) || 0)));
          }
          const pinNum = Number(pin);
          const canvas = window.CircuitCanvas;

          // Read the actual component connected to this analog pin.  This is
          // important for interactive inputs such as a potentiometer: the
          // sketch may call analogRead() before the next canvas animation
          // frame has copied the component value into pinStates.
          if (canvas && Number.isFinite(pinNum) && typeof canvas._readAnalogInput === 'function') {
            const board = typeof canvas.getBoardInstByIndex === 'function'
              ? canvas.getBoardInstByIndex(self.boardIndex)
              : (typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
            if (board) {
              let label = null;
              if (board.type === 'arduino_uno') {
                const unoMap = { 14: 'A0', 15: 'A1', 16: 'A2', 17: 'A3', 18: 'A4', 19: 'A5' };
                label = unoMap[pinNum] || null;
              } else if (board.type === 'industrial_plc') {
                const plcAnalogMap = { 14: 'AI0_0', 15: 'AI0_1', 16: 'AI0_2', 17: 'AI0_3' };
                label = plcAnalogMap[pinNum] || null;
              } else if (board.type === 'arduino_nano') {
                const nanoMap = { 14: 'A0', 15: 'A1', 16: 'A2', 17: 'A3', 18: 'A4', 19: 'A5', 20: 'A6', 21: 'A7' };
                label = nanoMap[pinNum] || null;
              } else if (board.type === 'esp32_devkit_v1' || board.type === 'esp32_s3' || board.type === 'esp32_c3' || board.type === 'esp32_cam') {
                if (board.type === 'esp32_devkit_v1') {
                  const espMap = {
                    36: 'VP', 39: 'VN', 34: 'D34', 35: 'D35', 32: 'D32', 33: 'D33',
                    25: 'D25', 26: 'D26', 27: 'D27', 14: 'D14', 12: 'D12', 13: 'D13',
                    4: 'D4', 2: 'D2', 15: 'D15',
                  };
                  label = espMap[pinNum] || null;
                  const adc2Pins = [0, 2, 4, 12, 13, 14, 15, 25, 26, 27];
                  if (self._wifiConnected && adc2Pins.includes(pinNum)) {
                    const warnKey = pinNum + ':ADC2_WIFI_CONFLICT';
                    if (!self._esp32PinWarnings) self._esp32PinWarnings = new Set();
                    if (!self._esp32PinWarnings.has(warnKey)) {
                      self._esp32PinWarnings.add(warnKey);
                      self._serialLog('[ESP32 Warning] GPIO' + pinNum + ' is on ADC2, which cannot be used reliably while Wi-Fi is active on ESP32.\n', 'system');
                    }
                  }
                } else {
                  label = 'D' + pinNum;
                }
              } else if (board.type === 'stm32f746_disco') {
                const stmMap = { 14: 'A0', 15: 'A1', 16: 'A2', 17: 'A3', 18: 'A4', 19: 'A5' };
                label = stmMap[pinNum] || null;
              } else if (board.type === 'lpc2148') {
                const lpcMap = { 26: 'AIN0', 27: 'AIN1', 28: 'AIN2', 29: 'AIN3', 30: 'AIN4', 31: 'AIN5', 32: 'AIN6', 33: 'AIN7' };
                label = lpcMap[pinNum] || null;
              } else if (board.type === 'pico2w') {
                // RP2350: GP26=ADC0, GP27=ADC1, GP28=ADC2 — use board pin IDs
                // (not Arduino-style A0 aliases) so _getWireTarget can find wires.
                const picoMap = { 26: 'GP26', 27: 'GP27', 28: 'GP28' };
                label = picoMap[pinNum] || null;
              } else if (board.type === 'teensy41') {
                const teensyMap = {
                  14: '14', 15: '15', 16: '16', 17: '17', 18: '18', 19: '19',
                  20: '20', 21: '21', 22: '22', 23: '23', 24: '24', 25: '25',
                  26: '26', 27: '27', 38: '38', 39: '39', 40: '40', 41: '41'
                };
                label = teensyMap[pinNum] || String(pinNum);
              }

              const toAdc = (measured) => {
                // _readAnalogInput returns 0..1023 (normalized to board rail).
                const isEsp = board.type === 'esp32_devkit_v1' || board.type === 'esp32_s3' || board.type === 'esp32_c3';
                const bits = self._adcResolution || (isEsp ? 12 : 10);
                const adcMax = Math.pow(2, bits) - 1;
                let scaled = (measured / 1023) * adcMax;
                if (isEsp) {
                  const attenMap = { 0: 1100, 1: 1500, 2: 2200, 3: 3300 };
                  const atten = (self._adcPinAttenuation && self._adcPinAttenuation[pinNum] !== undefined)
                    ? self._adcPinAttenuation[pinNum]
                    : (self._adcAttenuation !== undefined ? self._adcAttenuation : 3);
                  const vmax = attenMap[atten] || 3300;
                  const pinMv = (measured / 1023) * 3300;
                  scaled = (pinMv / vmax) * adcMax;
                }
                const adc = Math.max(0, Math.min(adcMax, Math.round(scaled)));
                if (self.pinStates[key] !== adc) {
                  self.pinStates[key] = adc;
                  self._emitPinChange(key, adc);
                }
                return adc;
              };

              if (label) {
                const measured = Number(canvas._readAnalogInput(board.id, label));
                if (Number.isFinite(measured)) return toAdc(measured);
              } else if (typeof canvas._getWireTarget === 'function') {
                // Pins outside the ADC label map (e.g. GPIO13) still read the
                // solved nodal voltage when something is wired to them —
                // otherwise a voltage divider on a non-ADC pin falls back to
                // the digital 0/1 feedback value and reports 0 volts.
                const def = (window.ArduinoComponents || {}).COMPONENT_DEFS;
                const pinDef = def && def[board.type] && def[board.type].pins
                  ? def[board.type].pins.find(p => p.type !== 'power' && p.type !== 'gnd'
                    && canvas._pinToNumber(p.id) === pinNum)
                  : null;
                if (pinDef && canvas._getWireTarget(board.id, pinDef.id)) {
                  const measured = Number(canvas._readAnalogInput(board.id, pinDef.id));
                  if (Number.isFinite(measured)) return toAdc(measured);
                }
              }
            }
          }

          const v = self.pinStates[key];
          return v !== undefined && v !== null && !Number.isNaN(v) ? v : 0;
        },

        /* Timing */
        async delay(ms) {
          ms = Number(ms);
          if (!Number.isFinite(ms) || ms < 0) ms = 0;
          const realMs = ms / self.speed;
          const prevSimTime = self.simTime;
          self.simTime += ms;
          self._pumpExternalEdges(prevSimTime, self.simTime);
          self._iterSinceDelay = 0;
          await self._delayPromise(realMs);
        },
        async delayMicroseconds(us) {
          us = Number(us);
          if (!Number.isFinite(us) || us < 0) us = 0;
          const ms = us / 1000;
          const realMs = ms / self.speed;
          const prevSimTime = self.simTime;
          self.simTime += ms;
          self._pumpExternalEdges(prevSimTime, self.simTime);
          self._iterSinceDelay = 0;
          await self._delayPromise(realMs);
        },
        millis() {
          return self._isrSimTimeOverride !== null ? self._isrSimTimeOverride : self.simTime;
        },
        micros() {
          const t = self._isrSimTimeOverride !== null ? self._isrSimTimeOverride : self.simTime;
          return t * 1000;
        },
        async yield() {
          self._iterSinceDelay = 0;
          await self._delayPromise(0);
        },

        /* NTP // returns current UTC epoch seconds from the browser clock */
        ntpEpoch() { return Math.floor(Date.now() / 1000); },

        /* Math, bit operations, shift // provided by js/libraries/math.js plugin */

        /* Interactive sensor widgets (sliders on the canvas).
           Reads a value from a placed sensor component by instance id or type.
           Returns -999 if no matching component/field is found.
           Example: sensorValue('dht11', 'temperature') or sensorValue('pot1', 'value') */
        sensorValue(instIdOrType, field) {
          const canvas = window.CircuitCanvas;
          if (!canvas || !Array.isArray(canvas.components)) return -999;
          const comps = canvas.components;
          let inst = comps.find(c => c.id === instIdOrType);
          if (!inst) inst = comps.find(c => c.type === instIdOrType);
          if (!inst) return -999;
          const rs = inst.runtimeState || {};
          if (rs[field] !== undefined) return rs[field];
          const props = inst.props || {};
          return props[field] !== undefined ? props[field] : -999;
        },

        /* Tone */
        tone(pin, freq, duration) {
          const key = `pin_${pin}`;
          freq = Number(freq);
          if (!Number.isFinite(freq) || freq <= 0) freq = 440;
          if (self._toneTimers && self._toneTimers[key]) {
            clearTimeout(self._toneTimers[key]);
            delete self._toneTimers[key];
          }
          self._startTone(key, freq);
          if (duration) {
            if (!self._toneTimers) self._toneTimers = {};
            const delayMs = (Number(duration) || 0) / self.speed;
            self._toneTimers[key] = setTimeout(() => {
              self._stopTone(key);
              if (self._toneTimers) delete self._toneTimers[key];
            }, delayMs);
          }
        },
        noTone(pin) {
          const key = `pin_${pin}`;
          if (self._toneTimers && self._toneTimers[key]) {
            clearTimeout(self._toneTimers[key]);
            delete self._toneTimers[key];
          }
          self._stopTone(key);
        },

        /* Pulse */
        async pulseIn(pin, val, timeout) {
          const key = `pin_${pin}`;
          const targetHigh = (val === 1 || val === HIGH);

          // Helper: advance simTime and yield (mirrors the context's delay())
          const advanceMs = async (ms) => {
            ms = Number(ms) || 0;
            const realMs = ms / self.speed;
            self.simTime += ms;
            self._iterSinceDelay = 0;
            await self._delayPromise(realMs);
          };

          // Try to find an HC-SR04 connected to this echo pin // compute directly
          const canvas = window.CircuitCanvas;
          if (canvas && canvas._getConnectedPinNum) {
            for (const inst of (canvas.components || [])) {
              if (inst.type === 'hcsr04') {
                const echoPinNum = canvas._getConnectedPinNum(inst.id, 'echo');
                if (echoPinNum === pin) {
                  const dist = Number(inst.runtimeState && inst.runtimeState.distance !== undefined ? inst.runtimeState.distance : (inst.props && inst.props.distance)) || 20;
                  const echoUs = Math.max(100, Math.round(dist * 58));
                  // Simulate: set echo HIGH, advance time, set echo LOW
                  self.pinStates[key] = targetHigh ? 1 : 0;
                  self._emitPinChange(key, targetHigh ? 1 : 0);
                  await advanceMs(echoUs / 1000);
                  self.pinStates[key] = targetHigh ? 0 : 1;
                  self._emitPinChange(key, targetHigh ? 0 : 1);
                  return echoUs;
                }
              }
            }
          }

          // Fallback: poll pinStates until pulse detected or timeout
          const timeoutMs = timeout != null ? (timeout / 1000) : 1000;
          const deadline = self.simTime + timeoutMs;
          const target = targetHigh ? 1 : 0;

          // Wait for pin to reach target state
          while ((self.pinStates[key] || 0) !== target) {
            if (self.simTime >= deadline) return 0;
            await advanceMs(0.1);
          }
          const startMs = self.simTime;

          // Wait for pin to leave target state
          while ((self.pinStates[key] || 0) === target) {
            if (self.simTime >= deadline) return Math.round((self.simTime - startMs) * 1000);
            await advanceMs(0.1);
          }

          return Math.round((self.simTime - startMs) * 1000);
        },
        async pulseInLong(pin, val, timeout) {
          return this.pulseIn(pin, val, timeout);
        },

        /* C++ integer division: truncates toward zero, matching int/int in C++ */
        _idiv(a, b) { return Math.trunc(a / b); },

        /* C++ (char) cast: pass through string characters (e.g. payload[i]) or convert numeric byte codes */
        _toChar(v) { return typeof v === 'string' ? v : String.fromCharCode(v); },

        /* Interrupts */
        attachInterrupt(num, fn, mode) {
          if (typeof fn !== 'function') return;
          self._interrupts[num] = { fn, mode };
        },
        detachInterrupt(num) {
          delete self._interrupts[num];
        },

        /* Memory copy (general fallback) */
        memcpy(dest, src, len) {
          if (typeof dest === 'object' && typeof src === 'object') {
            if (Array.isArray(src)) {
              Object.assign(dest, src);
            } else {
              for (var k in src) { dest[k] = src[k]; }
            }
          }
          return dest;
        },

        /* snprintf(buf, size, fmt, ...) // C standard library formatted print */
        snprintf(buf, size, fmt) {
          var args = Array.prototype.slice.call(arguments, 3);
          var i = 0;
          var str = String(fmt).replace(/%([-+# 0]*)(\d*)(?:\.(\d+))?([dusfxXeEgGoc%])/g, function (_, flags, width, prec, spec) {
            if (spec === '%') return '%';
            var v = args[i++];
            if (v === undefined) return '';
            var decimals = prec !== undefined ? Number(prec) : (spec === 'f' ? 6 : undefined);
            var result;
            switch (spec) {
              case 'd': case 'u': result = String(Math.trunc(Number(v))); break;
              case 's': result = String(v); break;
              case 'f': result = Number(v).toFixed(decimals); break;
              case 'x': result = Math.round(Number(v)).toString(16); break;
              case 'X': result = Math.round(Number(v)).toString(16).toUpperCase(); break;
              case 'e': result = Number(v).toExponential(); break;
              case 'E': result = Number(v).toExponential().toUpperCase(); break;
              case 'g': result = String(Number(v)); break;
              case 'G': result = String(Number(v)).toUpperCase(); break;
              case 'o': result = Math.round(Number(v)).toString(8); break;
              case 'c': result = String.fromCharCode(v); break;
              default: result = String(v);
            }
            if (width) {
              var padChar = flags.indexOf('0') !== -1 ? '0' : ' ';
              while (result.length < Number(width)) {
                result = flags.indexOf('-') !== -1 ? result + padChar : padChar + result;
              }
            }
            return result;
          });
          if (typeof buf === 'object' && buf !== null) {
            if (Array.isArray(buf)) {
              var maxLen = size ? Math.max(0, size - 1) : str.length;
              var writeLen = Math.min(str.length, maxLen);
              var outStr = str.slice(0, writeLen);
              Object.defineProperty(buf, 'toString', {
                value: function () { return outStr; },
                configurable: true,
                enumerable: false,
                writable: true,
              });
              for (var j = 0; j < writeLen; j++) buf[j] = str[j];
              buf[writeLen] = '\0';
            } else {
              buf.val = str;
            }
          }
          return str.length;
        },

        /* strlen(str) // C standard library string length */
        strlen(s) {
          if (s == null) return 0;
          if (Array.isArray(s)) {
            for (var i = 0; i < s.length; i++) {
              if (s[i] === '\0' || s[i] === 0 || s[i] === undefined || s[i] === null) return i;
            }
            return s.length;
          }
          return String(s).length;
        },

        /* ---------- ESP32 // LEDC PWM ---------- */
        ledcSetup(channel, freq, resolution) {
          const res = Number(resolution) || 8;
          self._ledcChannels[channel] = {
            freq: Number(freq) || 5000,
            resolution: res,
            maxDuty: Math.pow(2, res) - 1,
            duty: 0,
          };
          self._serialLog(`[ESP32] LEDC channel ${channel} -> ${self._ledcChannels[channel].freq}Hz (${res}-bit)\n`, 'system');
          return self._ledcChannels[channel].maxDuty;
        },
        ledcSetupChannel(channel, freq, resolution) {
          return this.ledcSetup(channel, freq, resolution);
        },
        ledcAttachPin(pin, channel) {
          const pinNum = Number(pin);
          const check = self._warnEsp32Pin(pinNum, 'ledc');
          if (check && check.level === 'error') return 0;
          const cfg = self._ledcChannels[channel] || (self._ledcChannels[channel] = { freq: 5000, resolution: 8, maxDuty: 255, duty: 0 });
          cfg.pin = pinNum;
          self.pinModes[`pin_${pinNum}`] = 'PWM';
          self._serialLog(`[ESP32] LEDC: attached GPIO ${cfg.pin} to channel ${channel}\n`, 'system');
          return 0;
        },
        ledcAttach(pin, freq, resolution) {
          // Modern (v3+) ESP32 core API: ledcAttach(pin, freq, resolution)
          const pinNum = Number(pin);
          const check = self._warnEsp32Pin(pinNum, 'ledc');
          if (check && check.level === 'error') return false;
          const res = Number(resolution) || 8;
          self._ledcChannels[pinNum] = {
            pin: pinNum,
            freq: Number(freq) || 5000,
            resolution: res,
            maxDuty: Math.pow(2, res) - 1,
            duty: 0,
          };
          self.pinModes[`pin_${pinNum}`] = 'PWM';
          self._serialLog(`[ESP32] LEDC: attached GPIO ${pinNum} -> ${Number(freq) || 5000}Hz (${res}-bit)\n`, 'system');
          return true;
        },
        ledcDetachPin(pin) {
          const pinNum = Number(pin);
          for (const ch in self._ledcChannels) {
            if (self._ledcChannels[ch] && self._ledcChannels[ch].pin === pinNum) {
              delete self._ledcChannels[ch];
            }
          }
          self.pinStates[`pin_${pinNum}`] = 0;
          self.pinModes[`pin_${pinNum}`] = 'INPUT';
          self._stopTone(`pin_${pinNum}`);
          self._emitPinChange(`pin_${pinNum}`, 0);
          return true;
        },
        ledcDetach(pin) {
          return this.ledcDetachPin(pin);
        },
        ledcWrite(channelOrPin, duty) {
          let pin;
          const cfg = self._ledcChannels[channelOrPin];
          if (cfg && cfg.pin !== undefined) {
            pin = cfg.pin;
          } else {
            pin = Number(channelOrPin);
          }
          if (!Number.isFinite(pin)) return false;
          const check = self._warnEsp32Pin(pin, 'ledc');
          if (check && check.level === 'error') return false;
          if (!self.pinModes[`pin_${pin}`] || self.pinModes[`pin_${pin}`] === 'INPUT') {
            self.pinModes[`pin_${pin}`] = 'PWM';
          }
          const rawDuty = Number(duty) || 0;
          if (cfg) cfg.duty = rawDuty;
          const maxDuty = (cfg && cfg.maxDuty) || 255;
          const v = Math.max(0, Math.min(255, Math.round(rawDuty / maxDuty * 255)));
          self.pinStates[`pin_${pin}`] = v;
          self._emitPinChange(`pin_${pin}`, v);
          return true;
        },
        ledcRead(channelOrPin) {
          const cfg = self._ledcChannels[channelOrPin];
          if (cfg && cfg.duty !== undefined) return cfg.duty;
          const pin = cfg && cfg.pin !== undefined ? cfg.pin : Number(channelOrPin);
          if (!Number.isFinite(pin)) return 0;
          return self.pinStates[`pin_${pin}`] || 0;
        },
        ledcReadFreq(channelOrPin) {
          const cfg = self._ledcChannels[channelOrPin];
          return cfg ? (cfg.freq || 0) : 0;
        },
        ledcWriteTone(channelOrPin, freq) {
          const cfg = self._ledcChannels[channelOrPin];
          const pin = cfg && cfg.pin !== undefined ? cfg.pin : Number(channelOrPin);
          if (!Number.isFinite(pin)) return 0;
          const f = Number(freq) || 0;
          if (cfg) cfg.freq = f;
          const key = `pin_${pin}`;
          if (f <= 0) {
            self._stopTone(key);
            this.ledcWrite(channelOrPin, 0);
            return 0;
          }
          const halfDuty = cfg ? Math.round((cfg.maxDuty || 255) / 2) : 128;
          this.ledcWrite(channelOrPin, halfDuty);
          self._startTone(key, f);
          return f;
        },
        ledcWriteNote(channelOrPin, note, octave) {
          const n = Math.max(0, Math.min(11, Number(note) || 0));
          const oct = Math.max(0, Math.min(8, Number(octave) || 4));
          const midi = (oct + 1) * 12 + n;
          const freq = 440 * Math.pow(2, (midi - 69) / 12);
          return this.ledcWriteTone(channelOrPin, freq);
        },
        async ledcFade(channelOrPin, startDuty, targetDuty, maxFadeTimeMs) {
          const start = Number(startDuty) || 0;
          const target = Number(targetDuty) || 0;
          const totalMs = Math.max(1, Number(maxFadeTimeMs) || 100);
          const steps = Math.max(1, Math.min(50, Math.round(totalMs / 10)));
          const stepMs = totalMs / steps;
          for (let i = 0; i <= steps; i++) {
            if (!self.isRunning) break;
            const d = Math.round(start + ((target - start) * i) / steps);
            this.ledcWrite(channelOrPin, d);
            if (i < steps) {
              self.simTime += stepMs;
              await self._delayPromise(stepMs / (self.speed || 1));
            }
          }
          return true;
        },

        /* ---------- ESP32 // analog / DAC / sensors ---------- */
        dacWrite(pin, value) {
          const pinNum = Number(pin);
          const check = self._warnEsp32Pin(pinNum, 'dacWrite');
          if (check && check.level === 'error') return;
          const key = `pin_${pinNum}`;
          const v = Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
          self._dacPins = self._dacPins || {};
          self._dacPins[pinNum] = true;
          self.pinModes[key] = 'DAC';
          self.pinStates[key] = v;
          self._emitPinChange(key, v);
        },
        analogReadMilliVolts(pin) {
          // Resolve the reading through analogRead() so it comes from the
          // solved nodal voltage. Reading pinStates directly picked up only
          // the digital 0/1 feedback that updateSimState() leaves there
          // between frames, which made battery-divider sketches report 0 mV.
          const pinNum = Number(pin);
          const adc = Number(this.analogRead(pin)) || 0;
          const isEsp = self._isEsp32Family();
          const bits = self._adcResolution || (isEsp ? 12 : 10);
          const adcMax = Math.pow(2, bits) - 1;
          let vmax = 3300;
          if (isEsp) {
            const attenMap = { 0: 1100, 1: 1500, 2: 2200, 3: 3300 };
            const atten = (self._adcPinAttenuation && self._adcPinAttenuation[pinNum] !== undefined)
              ? self._adcPinAttenuation[pinNum]
              : (self._adcAttenuation !== undefined ? self._adcAttenuation : 3);
            vmax = attenMap[atten] || 3300;
          }
          return Math.min(vmax, Math.round((adc * vmax) / adcMax));
        },
        analogReadMicroVolts(pin) { return this.analogReadMilliVolts(pin) * 1000; },
        touchRead(pin) {
          const pinNum = Number(pin);
          const check = self._warnEsp32Pin(pinNum, 'touchRead');
          if (check && !check.ok) return 0;
          if (self._touchValues && self._touchValues[pinNum] !== undefined) {
            return self._touchValues[pinNum];
          }
          const canvas = window.CircuitCanvas;
          const board = canvas && typeof canvas.getBoardInstByIndex === 'function'
            ? canvas.getBoardInstByIndex(self.boardIndex)
            : (canvas && typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
          if (board && board.runtimeState && board.runtimeState._touchedPins && board.runtimeState._touchedPins[pinNum]) {
            return 15;
          }
          if (self.pinStates[`pin_${pinNum}`] === 0 && self.pinModes[`pin_${pinNum}`] === 'INPUT') {
            return 18;
          }
          return 72;
        },
        hallRead() {
          if (self._hallValue !== null && self._hallValue !== undefined) {
            return self._hallValue;
          }
          const canvas = window.CircuitCanvas;
          const board = canvas && typeof canvas.getBoardInstByIndex === 'function'
            ? canvas.getBoardInstByIndex(self.boardIndex)
            : (canvas && typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
          if (board && board.props && board.props.hallValue !== undefined && board.props.hallValue !== '') {
            const propVal = Number(board.props.hallValue);
            if (Number.isFinite(propVal)) return propVal;
          }
          if (canvas && Array.isArray(canvas.components) && board) {
            const bx = board.x + (board.width || 170) / 2;
            const by = board.y + (board.height || 272) / 2;
            let field = 0;
            for (const c of canvas.components) {
              if (c.type === 'relay_module' || c.type === 'dc_motor' || c.type === 'inductor' || c.type === 'solenoid') {
                const active = !!(c.runtimeState && (c.runtimeState.active || c.runtimeState.energized || Math.abs(c.runtimeState.speed || 0) > 0 || Math.abs(c.runtimeState.current || 0) > 0.01));
                if (active) {
                  const cx = c.x + (c.width || 60) / 2;
                  const cy = c.y + (c.height || 60) / 2;
                  const dist = Math.max(20, Math.hypot(cx - bx, cy - by));
                  field += Math.round(4500 / dist);
                }
              }
            }
            return field;
          }
          return 0;
        },
        temperatureRead() {
          if (self._internalTempC !== null && self._internalTempC !== undefined) {
            return self._internalTempC;
          }
          const canvas = window.CircuitCanvas;
          const board = canvas && typeof canvas.getBoardInstByIndex === 'function'
            ? canvas.getBoardInstByIndex(self.boardIndex)
            : (canvas && typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
          if (board && board.props && board.props.internalTemp !== undefined && board.props.internalTemp !== '') {
            const propTemp = Number(board.props.internalTemp);
            if (Number.isFinite(propTemp)) return propTemp;
          }
          return 25.0 + (self._wifiConnected ? 12.0 : 0.0);
        },
        digitalPinToInterrupt(pin) { return Number(pin); },
        analogReference(type) { self._analogReference = type; },
        noInterrupts() {
          self._interruptsEnabled = false;
        },
        interrupts() {
          self._interruptsEnabled = true;
          self._flushPendingInterrupts();
        },
        /* ADC / DAC resolution & attenuation */
        analogReadResolution(bits) {
          const b = Math.round(Number(bits) || 12);
          if (self._isEsp32Family()) {
            self._adcResolution = Math.max(9, Math.min(12, b));
          } else {
            self._adcResolution = Math.max(8, Math.min(12, b));
          }
        },
        analogWriteResolution(bits) {
          self._pwmResolution = Math.max(4, Math.min(16, Math.round(Number(bits) || 8)));
        },
        analogSetWidth(bits) { this.analogReadResolution(bits); },
        analogSetAttenuation(atten) {
          const a = Math.max(0, Math.min(3, Math.round(Number(atten) ?? 3)));
          self._adcAttenuation = a;
        },
        analogSetPinAttenuation(pin, atten) {
          self._adcPinAttenuation = self._adcPinAttenuation || {};
          self._adcPinAttenuation[Number(pin)] = Math.max(0, Math.min(3, Math.round(Number(atten) ?? 3)));
        },
        analogSetClockDiv() {},
        analogSetCycles() {},

        /* Standard Arduino Math & Bit Utilities */
        map(x, in_min, in_max, out_min, out_max) {
          x = Number(x) || 0;
          in_min = Number(in_min) || 0;
          in_max = Number(in_max) || 0;
          out_min = Number(out_min) || 0;
          out_max = Number(out_max) || 0;
          if (in_max === in_min) return out_min;
          return ((x - in_min) * (out_max - out_min)) / (in_max - in_min) + out_min;
        },
        constrain(x, a, b) {
          x = Number(x) || 0;
          a = Number(a) || 0;
          b = Number(b) || 0;
          return Math.max(a, Math.min(b, x));
        },
        min(a, b) {
          return Math.min(Number(a) || 0, Number(b) || 0);
        },
        max(a, b) {
          return Math.max(Number(a) || 0, Number(b) || 0);
        },
        random(min, max) {
          if (max === undefined) {
            max = min;
            min = 0;
          }
          min = Number(min) || 0;
          max = Number(max) || 0;
          if (min >= max) return min;
          return Math.floor(Math.random() * (max - min)) + min;
        },
        randomSeed(_seed) { },
        bitRead(value, bit) {
          return (Number(value) >> Number(bit)) & 1;
        },
        bitWrite(value, bit, bitvalue) {
          return bitvalue ? (Number(value) | (1 << Number(bit))) : (Number(value) & ~(1 << Number(bit)));
        },
        bitSet(value, bit) {
          return Number(value) | (1 << Number(bit));
        },
        bitClear(value, bit) {
          return Number(value) & ~(1 << Number(bit));
        },
        bit(b) {
          return 1 << Number(b);
        },
        lowByte(w) {
          return Number(w) & 0xff;
        },
        highByte(w) {
          return (Number(w) >> 8) & 0xff;
        },
        sq(x) {
          const n = Number(x) || 0;
          return n * n;
        },

        /* ESP32 RTC slow memory (RTC_DATA_ATTR) */
        _rtcLoad(name, defaultVal) {
          if (self._rtcMemory && Object.prototype.hasOwnProperty.call(self._rtcMemory, name)) {
            const v = self._rtcMemory[name];
            return Array.isArray(v) ? v.slice() : v;
          }
          return Array.isArray(defaultVal) ? defaultVal.slice() : defaultVal;
        },
        _rtcRegister(name, getter) {
          self._rtcGetters = self._rtcGetters || {};
          self._rtcGetters[name] = getter;
        },

        /* ESP32 Hardware Timers (v2 & v3 API) + High-Res Timer + Task WDT */
        timerBegin(arg0, divider, countUp) {
          // v2 signature: timerBegin(timerNum, divider, countUp)
          // v3 signature: timerBegin(frequencyHz)
          let freqHz = 1000000;
          let timerId = self._hwTimers ? self._hwTimers.length : 0;
          if (divider === undefined && countUp === undefined) {
            freqHz = Math.max(1, Number(arg0) || 1000000);
          } else {
            timerId = Number(arg0) || 0;
            const div = Math.max(2, Number(divider) || 80);
            freqHz = Math.round(80000000 / div);
          }
          const t = {
            id: timerId,
            freqHz: freqHz,
            alarmTicks: 1000000,
            autoreload: true,
            isr: null,
            _enabled: false,
            _handle: null,
            _startedAtMs: self.simTime || 0,
            _startAlarm() {
              if (t._handle) {
                clearInterval(t._handle);
                clearTimeout(t._handle);
                t._handle = null;
              }
              if (!t._enabled || typeof t.isr !== 'function') return;
              const periodMs = Math.max(1, (t.alarmTicks / Math.max(1, t.freqHz)) * 1000);
              const scaledMs = Math.max(1, periodMs / (self.speed || 1));
              const fire = () => {
                if (!self.isRunning) {
                  t._enabled = false;
                  if (t._handle) { clearInterval(t._handle); clearTimeout(t._handle); t._handle = null; }
                  return;
                }
                if (self.isPaused) return;
                t._startedAtMs = self.simTime || 0;
                try {
                  t.isr();
                } catch (e) {
                  self._serialLog('[ESP32 Timer] ISR error: ' + (e && e.message ? e.message : e) + '\n', 'error');
                }
                if (!t.autoreload) {
                  t._enabled = false;
                  t._handle = null;
                }
              };
              t._startedAtMs = self.simTime || 0;
              t._handle = t.autoreload ? setInterval(fire, scaledMs) : setTimeout(fire, scaledMs);
            },
          };
          self._hwTimers = self._hwTimers || [];
          self._hwTimers.push(t);
          return t;
        },
        timerEnd(t) {
          if (!t) return;
          t._enabled = false;
          if (t._handle) { clearInterval(t._handle); clearTimeout(t._handle); t._handle = null; }
        },
        timerAttachInterrupt(t, fn) {
          if (!t || typeof fn !== 'function') return;
          t.isr = fn;
          if (t._enabled) t._startAlarm();
        },
        timerDetachInterrupt(t) {
          if (!t) return;
          t.isr = null;
          if (t._handle) { clearInterval(t._handle); clearTimeout(t._handle); t._handle = null; }
        },
        timerAlarmWrite(t, alarmVal, autoreload) {
          if (!t) return;
          t.alarmTicks = Math.max(1, Number(alarmVal) || 1);
          t.autoreload = autoreload !== undefined ? Boolean(autoreload) : true;
          if (t._enabled) t._startAlarm();
        },
        timerAlarmEnable(t) {
          if (!t) return;
          t._enabled = true;
          t._startAlarm();
        },
        timerAlarmDisable(t) {
          if (!t) return;
          t._enabled = false;
          if (t._handle) { clearInterval(t._handle); clearTimeout(t._handle); t._handle = null; }
        },
        timerAlarm(t, alarmVal, autoreload) {
          if (!t) return;
          t.alarmTicks = Math.max(1, Number(alarmVal) || 1);
          t.autoreload = autoreload !== undefined ? Boolean(autoreload) : true;
          t._enabled = true;
          t._startAlarm();
        },
        timerStart(t) { if (t) { t._enabled = true; t._startAlarm(); } },
        timerStop(t) { this.timerAlarmDisable(t); },
        timerRestart(t) { if (t) { t._startedAtMs = self.simTime || 0; if (t._enabled) t._startAlarm(); } },
        timerRead(t) {
          if (!t) return 0;
          const elapsedSec = Math.max(0, ((self.simTime || 0) - (t._startedAtMs || 0)) / 1000);
          return Math.floor(elapsedSec * (t.freqHz || 1000000));
        },
        timerReadMicros(t) {
          if (!t) return 0;
          return Math.floor(Math.max(0, ((self.simTime || 0) - (t._startedAtMs || 0)) * 1000));
        },
        timerReadSeconds(t) {
          if (!t) return 0;
          return Math.max(0, ((self.simTime || 0) - (t._startedAtMs || 0)) / 1000);
        },
        timerSetFrequency(t, freqHz) {
          if (!t) return;
          t.freqHz = Math.max(1, Number(freqHz) || 1000000);
          if (t._enabled) t._startAlarm();
        },
        timerGetFrequency(t) { return t ? t.freqHz : 0; },
        esp_timer_get_time() { return Math.round((self.simTime || 0) * 1000); },

        esp_task_wdt_init(timeoutOrCfg, panic) {
          let timeoutMs = 5000;
          let shouldPanic = true;
          if (timeoutOrCfg && typeof timeoutOrCfg === 'object') {
            timeoutMs = Math.max(100, Number(timeoutOrCfg.timeout_ms) || 5000);
            shouldPanic = timeoutOrCfg.trigger_panic !== undefined ? Boolean(timeoutOrCfg.trigger_panic) : true;
          } else if (timeoutOrCfg !== undefined) {
            timeoutMs = Math.max(100, (Number(timeoutOrCfg) || 5) * 1000);
            shouldPanic = panic !== undefined ? Boolean(panic) : true;
          }
          self._wdtConfig = { timeoutMs, panic: shouldPanic, armed: true };
          self._serialLog('[ESP32 WDT] Task Watchdog initialized (' + timeoutMs + ' ms)\n', 'system');
          return 0;
        },
        esp_task_wdt_add() {
          if (!self._wdtConfig) self._wdtConfig = { timeoutMs: 5000, panic: true, armed: true };
          self._wdtConfig.armed = true;
          return this.esp_task_wdt_reset();
        },
        esp_task_wdt_reset() {
          if (self._wdtTimer) { clearTimeout(self._wdtTimer); self._wdtTimer = null; }
          if (!self._wdtConfig || !self._wdtConfig.armed) return 0;
          const scaledMs = Math.max(20, self._wdtConfig.timeoutMs / (self.speed || 1));
          self._wdtTimer = setTimeout(() => {
            if (!self.isRunning || self.isPaused) return;
            self._serialLog('[ESP32 WDT] Task watchdog got triggered! Resetting...\n', 'error');
            if (self._wdtConfig && self._wdtConfig.panic) {
              self._restartPending = true;
            }
          }, scaledMs);
          return 0;
        },
        esp_task_wdt_delete() {
          if (self._wdtTimer) { clearTimeout(self._wdtTimer); self._wdtTimer = null; }
          if (self._wdtConfig) self._wdtConfig.armed = false;
          return 0;
        },
        esp_task_wdt_deinit() {
          this.esp_task_wdt_delete();
          self._wdtConfig = null;
          return 0;
        },

        /* ESP32 / ESP system control */
        esp_restart() {
          self._rtcFlush();
          self._serialLog('[ESP] Restarting system...\n', 'system');
          self._restartPending = true;
          const err = new Error('ESP_RESTART');
          err.isRestart = true;
          throw err;
        },
        esp_getFreeHeap() { return 294912; },
        esp_getHeapSize() { return 327680; },
        esp_getMinFreeHeap() { return 262144; },
        esp_getMaxAllocHeap() { return 114688; },
        esp_getChipRevision() { return 1; },
        esp_getChipModel() { return self.board === 'esp32_s3' ? 'ESP32-S3' : (self.board === 'esp32_c3' ? 'ESP32-C3' : 'ESP32-D0WDQ6'); },
        esp_getChipCores() { return self.board === 'esp32_c3' ? 1 : 2; },
        esp_getCpuFreqMHz() { return self.board === 'esp32_c3' ? 160 : 240; },
        esp_getCycleCount() { const mhz = self.board === 'esp32_c3' ? 160000 : 240000; return (Math.floor((self.simTime || 0) * mhz) >>> 0); },
        esp_getFlashChipSize() { return self.board === 'esp32_s3' ? 8388608 : 4194304; },
        esp_getPsramSize() { return self.board === 'esp32_s3' ? 8388608 : (self.board === 'esp32_cam' ? 4194304 : 0); },
        esp_getFlashChipSpeed() { return 80000000; },
        esp_getFlashChipMode() { return 0; },
        esp_getSdkVersion() { return 'v4.4.4'; },
        esp_getEfuseMac() {
          const idx = self.boardIndex || 0;
          let mac = '24:0A:C4:11:22:' + (0x33 + idx).toString(16).toUpperCase().padStart(2, '0');
          const canvas = window.CircuitCanvas;
          if (canvas) {
            const b = typeof canvas.getBoardInstByIndex === 'function'
              ? canvas.getBoardInstByIndex(idx)
              : (typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
            if (b && b.props && b.props.mac) {
              mac = b.props.mac;
            }
          }
          const hex = mac.replace(/[^0-9a-fA-F]/g, '');
          try {
            return BigInt('0x' + hex);
          } catch (e) {
            return 0x240AC4112233n;
          }
        },
        esp_getSketchSize() { return 245760; },
        esp_getFreeSketchSpace() { return 1048576; },
      },
      esp_restart: function () { return (self._a || result._a).esp_restart(); },
      ESP: {
        restart() { return (self._a || result._a).esp_restart(); },
        reset() { return (self._a || result._a).esp_restart(); },
        getFreeHeap() { return (self._a || result._a).esp_getFreeHeap(); },
        getHeapSize() { return (self._a || result._a).esp_getHeapSize(); },
        getMinFreeHeap() { return (self._a || result._a).esp_getMinFreeHeap(); },
        getMaxAllocHeap() { return (self._a || result._a).esp_getMaxAllocHeap(); },
        getChipRevision() { return (self._a || result._a).esp_getChipRevision(); },
        getChipModel() { return (self._a || result._a).esp_getChipModel(); },
        getChipCores() { return (self._a || result._a).esp_getChipCores(); },
        getCpuFreqMHz() { return (self._a || result._a).esp_getCpuFreqMHz(); },
        getCycleCount() { return (self._a || result._a).esp_getCycleCount(); },
        getFlashChipSize() { return (self._a || result._a).esp_getFlashChipSize(); },
        getPsramSize() { return (self._a || result._a).esp_getPsramSize(); },
        getFlashChipSpeed() { return (self._a || result._a).esp_getFlashChipSpeed(); },
        getFlashChipMode() { return (self._a || result._a).esp_getFlashChipMode(); },
        getSdkVersion() { return (self._a || result._a).esp_getSdkVersion(); },
        getEfuseMac() { return (self._a || result._a).esp_getEfuseMac(); },
        getSketchSize() { return (self._a || result._a).esp_getSketchSize(); },
        getFreeSketchSpace() { return (self._a || result._a).esp_getFreeSketchSpace(); },
        deepSleep(us) {
          const _a = self._a || result._a;
          if (_a && typeof _a.esp_deep_sleep === 'function') {
            return _a.esp_deep_sleep(us);
          }
          return 0;
        },
      },

      /* Global constants */
      HIGH: 1, LOW: 0,
      DEFAULT: 1, INTERNAL: 3, INTERNAL1V1: 2, INTERNAL2V56: 3, EXTERNAL: 0,
      INPUT: 'INPUT', OUTPUT: 'OUTPUT', INPUT_PULLUP: 'INPUT_PULLUP', INPUT_PULLDOWN: 'INPUT_PULLDOWN',
      RISING: 'RISING', FALLING: 'FALLING', CHANGE: 'CHANGE',
      A0: this.board === 'esp32_devkit_v1' || this.board === 'esp32_cam' ? 36 : this.board === 'esp32_s3' ? 1 : this.board === 'esp32_c3' ? 0 : 14,
      A1: this.board === 'esp32_devkit_v1' || this.board === 'esp32_cam' ? 39 : this.board === 'esp32_s3' ? 2 : this.board === 'esp32_c3' ? 1 : 15,
      A2: this.board === 'esp32_devkit_v1' || this.board === 'esp32_cam' ? 34 : this.board === 'esp32_s3' ? 4 : this.board === 'esp32_c3' ? 2 : 16,
      A3: this.board === 'esp32_devkit_v1' || this.board === 'esp32_cam' ? 35 : this.board === 'esp32_s3' ? 5 : this.board === 'esp32_c3' ? 3 : 17,
      A4: this.board === 'esp32_devkit_v1' || this.board === 'esp32_cam' ? 32 : this.board === 'esp32_s3' ? 6 : this.board === 'esp32_c3' ? 4 : 18,
      A5: this.board === 'esp32_devkit_v1' || this.board === 'esp32_cam' ? 33 : this.board === 'esp32_s3' ? 7 : this.board === 'esp32_c3' ? 5 : 19,
      // Nano-only analog pins (ADC6/ADC7, no digital I/O on real hardware)
      ...(this.board === 'arduino_nano' ? { A6: 20, A7: 21 } : {}),
      LED_BUILTIN: this.board === 'esp32_devkit_v1' ? 2 : this.board === 'esp32_s3' ? 48 : this.board === 'esp32_c3' ? 8 : this.board === 'esp32_cam' ? 4 : 13,
      BUILTIN_LED: this.board === 'esp32_devkit_v1' ? 2 : this.board === 'esp32_s3' ? 48 : this.board === 'esp32_c3' ? 8 : this.board === 'esp32_cam' ? 4 : 13,
      ...(this.board === 'esp32_cam' ? { FLASH_LED_PIN: 4 } : {}),
      ...(this.board === 'esp32_s3' ? { RGB_BUILTIN: 48 } : {}),
      ...(this._isEsp32Family() ? {
        T0: 4, T1: 0, T2: 2, T3: 15, T4: 13, T5: 12, T6: 14, T7: 27, T8: 33, T9: 32,
        ADC_0db: 0, ADC_2_5db: 1, ADC_6db: 2, ADC_11db: 3,
        NOTE_C: 0, NOTE_Cs: 1, NOTE_D: 2, NOTE_Eb: 3, NOTE_E: 4, NOTE_F: 5,
        NOTE_Fs: 6, NOTE_G: 7, NOTE_Gs: 8, NOTE_A: 9, NOTE_Bb: 10, NOTE_B: 11, NOTE_MAX: 12,
      } : {}),
      // Math constants (PI, TWO_PI, HALF_PI, DEG_TO_RAD, RAD_TO_DEG, etc.)
      // are provided by js/libraries/math.js plugin
      // ESP32 Wi-Fi constants
      WIFI_STA: 1, WIFI_AP: 2, WIFI_AP_STA: 3,
      WL_CONNECTED: 3, WL_DISCONNECTED: 6,
      HTTP_CODE_OK: 200, HTTP_CODE_NOT_FOUND: 404,
      portMAX_DELAY: 0xFFFFFFFF,
      // NULL is provided by js/libraries/math.js plugin
      nullptr: null,
      // ESP32 I2S driver constants
      I2S_NUM_0: 0, I2S_NUM_1: 1,
      I2S_MODE_MASTER: 1, I2S_MODE_SLAVE: 2,
      I2S_MODE_TX: 4, I2S_MODE_RX: 8,
      I2S_BITS_PER_SAMPLE_8BIT: 1, I2S_BITS_PER_SAMPLE_16BIT: 2, I2S_BITS_PER_SAMPLE_24BIT: 3, I2S_BITS_PER_SAMPLE_32BIT: 4,
      I2S_CHANNEL_FMT_RIGHT_LEFT: 0, I2S_CHANNEL_FMT_ONLY_LEFT: 1, I2S_CHANNEL_FMT_ONLY_RIGHT: 2,
      I2S_COMM_FORMAT_I2S: 0, I2S_COMM_FORMAT_STAND_I2S: 1,
      ESP_INTR_FLAG_LEVEL1: 0,
      I2S_PIN_NO_CHANGE: -1,
      // ESP32 WebServer HTTP method constants
      HTTP_GET: 'GET', HTTP_POST: 'POST', HTTP_PUT: 'PUT', HTTP_DELETE: 'DELETE',
      HTTP_HEAD: 'HEAD', HTTP_OPTIONS: 'OPTIONS', HTTP_PATCH: 'PATCH', HTTP_ANY: 'ANY',
      // Adafruit_SSD1306 constants
      SSD1306_SWITCHCAPVCC: 0x01, SSD1306_EXTERNALVCC: 0x02,
      SSD1306_I2C_ADDRESS: 0x3C, SSD1306_WHITE: 1, SSD1306_BLACK: 0,
      SSD1306_SETCONTRAST: 0x81, SSD1306_SETVCOMDETECT: 0xDB,
      // Adafruit_ILI9341 common RGB565 color constants
      ILI9341_BLACK: 0x0000, ILI9341_WHITE: 0xFFFF, ILI9341_RED: 0xF800,
      ILI9341_GREEN: 0x07E0, ILI9341_BLUE: 0x001F, ILI9341_CYAN: 0x07FF,
      ILI9341_MAGENTA: 0xF81F, ILI9341_YELLOW: 0xFFE0, ILI9341_ORANGE: 0xFD20,
      ILI9341_DARKGREEN: 0x03E0, ILI9341_DARKGREY: 0x7BEF, ILI9341_NAVY: 0x000F,
      ILI9341_MAROON: 0x7800, ILI9341_PURPLE: 0x780F, ILI9341_OLIVE: 0x7BE0,
      ILI9341_LIGHTGREY: 0xC618, ILI9341_DARKCYAN: 0x03EF,
      // FreeRTOS constants
      APP_CPU_NUM: 0, PRO_CPU_NUM: 1,
      tskIDLE_PRIORITY: 0,
      configMAX_PRIORITIES: 25,
      portMAX_DELAY: 0xFFFFFFFF,
      portTICK_PERIOD_MS: 1,
      pdTRUE: 1, pdFALSE: 0,
      pdPASS: 1, pdFAIL: 0,
      errQUEUE_FULL: 0, errQUEUE_EMPTY: 0,
      // ESP32 deep sleep wakeup causes (also provided by the FreeRTOS plugin)
      ESP_SLEEP_WAKEUP_UNDEFINED: 0,
      ESP_SLEEP_WAKEUP_ALL: 1,
      ESP_SLEEP_WAKEUP_EXT0: 2,
      ESP_SLEEP_WAKEUP_EXT1: 3,
      ESP_SLEEP_WAKEUP_TIMER: 4,
      ESP_SLEEP_WAKEUP_TOUCHPAD: 5,
      ESP_SLEEP_WAKEUP_ULP: 6,
      ESP_EXT1_WAKEUP_ALL_LOW: 0,
      ESP_EXT1_WAKEUP_ANY_HIGH: 1,

      /* Servo/LCD class stubs */
      Servo: function () { return {}; },

      /* VL53L0X ToF distance sensor stub // reads distance from placed component */
      Adafruit_VL53L0X: function () {
        return {
          begin() { return true; },
          rangingTest(measure, verbose) {
            const canvas = window.CircuitCanvas;
            const inst = canvas && canvas.components.find(c => c.type === 'vl53l0x');
            if (inst) {
              const dist = inst.runtimeState?.distance ?? inst.props?.distance ?? 100;
              measure.RangeMilliMeter = dist;
              measure.RangeStatus = dist > 0 ? 0 : 4;
            } else {
              measure.RangeMilliMeter = 0;
              measure.RangeStatus = 4;
            }
          },
        };
      },

      /* VL53L0X measurement data struct // used as VL53L0X_RangingMeasurementData_t measure; */
      VL53L0X_RangingMeasurementData_t: function () {
        this.RangeStatus = 4;
        this.RangeMilliMeter = 0;
      },

      /* Library stubs (instances) */
      Wire: { begin() { }, requestFrom() { return 0; }, beginTransmission() { }, endTransmission() { return 0; }, write() { return 1; }, read() { return 0; }, available() { return 0; } },
      SPI: { begin() { }, transfer() { return 0; }, end() { }, setClockDivider() { }, setBitOrder() { }, setDataMode() { } },
      /* ESP32 Wi-Fi object stub // requires a Wi-Fi Hotspot component on the canvas */
      WiFi: {
        _findHotspot(ssid) {
          const canvas = window.CircuitCanvas;
          if (!canvas || !Array.isArray(canvas.components)) return null;
          for (let i = 0; i < canvas.components.length; i++) {
            const c = canvas.components[i];
            if (c.type !== 'wifi_module') continue;
            if (c.props && c.props.ssid === ssid) {
              return {
                ssid: c.props.ssid, password: c.props.password,
                channel: c.props.channel || 6, ipAddress: c.props.ipAddress || '192.168.4.1',
                security: c.props.security || 'WPA2-PSK', txPower: c.props.txPower ?? 20,
                x: c.x, y: c.y, width: c.width || 80, height: c.height || 80,
              };
            }
          }
          return null;
        },
        _getBoardCenter() {
          const canvas = window.CircuitCanvas;
          if (!canvas || !Array.isArray(canvas.components)) return null;
          if (typeof canvas.getBoardInst === 'function') {
            const b = canvas.getBoardInst();
            if (b) {
              const bw = b.width || (b.type === 'pico2w' ? 130 : 120);
              const bh = b.height || (b.type === 'pico2w' ? 280 : 120);
              return { x: b.x + bw / 2, y: b.y + bh / 2 };
            }
          }
          for (let i = 0; i < canvas.components.length; i++) {
            const c = canvas.components[i];
            if (c.type === 'esp32_devkit_v1' || c.type === 'esp32_s3' || c.type === 'esp32_c3' || c.type === 'esp32_cam' || c.type === 'pico2w') {
              const cw = c.width || (c.type === 'pico2w' ? 130 : 120);
              const ch = c.height || (c.type === 'pico2w' ? 280 : 120);
              return { x: c.x + cw / 2, y: c.y + ch / 2 };
            }
          }
          return null;
        },
        _calcRSSI(txPower, boardCx, boardCy, apX, apY, apW, apH) {
          const dx = (apX + apW / 2) - boardCx;
          const dy = (apY + apH / 2) - boardCy;
          const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
          const p0 = (txPower <= 0 ? txPower : txPower - 50);
          const rssi = p0 - (20 * Math.log10(dist / 10));
          return Math.max(-95, Math.min(-30, Math.round(rssi)));
        },
        _genBSSID(id) {
          let hash = 0;
          const str = String(id);
          for (let i = 0; i < str.length; i++) {
            hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
          }
          const h = (hash >>> 0).toString(16).padStart(8, '0');
          return '02:' + h.slice(0, 2) + ':' + h.slice(2, 4) + ':' + h.slice(4, 6) + ':00:01';
        },
        _clientIpFromGateway(gw) {
          const parts = gw.split('.');
          if (parts.length !== 4) return '192.168.4.105';
          parts[3] = '105';
          return parts.join('.');
        },
        _securityToAuthType(security) {
          if (!security || security === 'OPEN') return 0;
          if (security === 'WEP') return 1;
          if (security === 'WPA-PSK') return 2;
          if (security === 'WPA2-PSK') return 3;
          if (security === 'WPA/WPA2-PSK') return 4;
          if (security === 'WPA3-PSK') return 5;
          return 3;
        },
        begin(ssid, pass) {
          const hotspot = this._findHotspot(ssid);
          if (!hotspot) {
            self._wifiConnected = false;
            self._wifiClientIP = null;
            self._wifiSSID = null;
            self._serialLog(`[ESP32 Wi-Fi] SSID not found: "${ssid}"\n`, 'system');
            return;
          }
          if (hotspot.password !== pass) {
            self._wifiConnected = false;
            self._wifiClientIP = null;
            self._wifiSSID = null;
            self._serialLog(`[ESP32 Wi-Fi] Wrong password for "${ssid}"\n`, 'system');
            return;
          }
          const clientIP = this._clientIpFromGateway(hotspot.ipAddress);
          self._serialLog(`[ESP32 Wi-Fi] Connecting to "${ssid}"...\n`, 'system');
          setTimeout(() => {
            self._wifiConnected = true;
            self._wifiClientIP = clientIP;
            self._wifiSSID = ssid;
            self._serialLog('[ESP32 Wi-Fi] Connected! IP: ' + clientIP + '\n', 'system');
          }, Math.max(50, 800 / self.speed));
        },
        localIP() { return self._wifiClientIP || '0.0.0.0'; },
        softAPIP() { return '192.168.4.1'; },
        status() { return self._wifiConnected ? 3 : 6; },
        disconnect() { self._wifiConnected = false; self._wifiSSID = null; },
        mode() { },
        macAddress(macOut) {
          const idx = self.boardIndex || 0;
          let mac = '24:0A:C4:11:22:' + (0x33 + idx).toString(16).toUpperCase().padStart(2, '0');
          const canvas = window.CircuitCanvas;
          if (canvas) {
            const b = typeof canvas.getBoardInstByIndex === 'function'
              ? canvas.getBoardInstByIndex(idx)
              : (typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
            if (b && b.props && b.props.mac) {
              mac = b.props.mac;
            }
          }
          if (macOut && (Array.isArray(macOut) || (typeof macOut === 'object' && 'length' in macOut))) {
            const parts = mac.split(':').map(h => parseInt(h, 16) || 0);
            for (let i = 0; i < 6; i++) {
              macOut[i] = parts[i] || 0;
            }
          }
          return mac;
        },
        softAP(ssid) { self._serialLog(`[ESP32 Wi-Fi] SoftAP "${ssid}" started\n`, 'system'); },
        setAutoConnect() { },
        reconnect() { self._serialLog('[ESP32 Wi-Fi] Reconnected\n', 'system'); },
        RSSI(idx) {
          if (idx !== undefined && idx !== null) {
            const scan = self._wifiScanResults || [];
            if (idx >= 0 && idx < scan.length) return scan[idx].rssi;
            return 0;
          }
          if (!self._wifiConnected || !self._wifiSSID) return 0;
          const hotspot = this._findHotspot(self._wifiSSID);
          if (!hotspot) return -90;
          const board = this._getBoardCenter();
          if (!board) return -50;
          return this._calcRSSI(hotspot.txPower || 20, board.x, board.y,
            hotspot.x, hotspot.y, hotspot.width, hotspot.height);
        },
        scanNetworks() {
          const canvas = window.CircuitCanvas;
          self._wifiScanResults = [];
          if (!canvas || !Array.isArray(canvas.components)) return 0;
          const board = this._getBoardCenter();
          for (let j = 0; j < canvas.components.length; j++) {
            const c = canvas.components[j];
            if (c.type === 'wifi_module' && c.props && !c.props.hidden) {
              const rssi = board
                ? this._calcRSSI(c.props.txPower ?? 20, board.x, board.y,
                  c.x, c.y, c.width || 80, c.height || 80)
                : -40;
              self._wifiScanResults.push({
                ssid: c.props.ssid || '',
                rssi: rssi,
                channel: c.props.channel || 6,
                authType: this._securityToAuthType(c.props.security),
                bssid: this._genBSSID(c.id),
              });
            }
          }
          return self._wifiScanResults.length;
        },
        SSID(idx) {
          if (idx !== undefined && idx !== null) {
            const scan = self._wifiScanResults || [];
            if (idx >= 0 && idx < scan.length) return scan[idx].ssid;
            return '';
          }
          return self._wifiSSID || '';
        },
        channel(idx) {
          if (idx !== undefined && idx !== null) {
            const scan = self._wifiScanResults || [];
            if (idx >= 0 && idx < scan.length) return scan[idx].channel;
            return 0;
          }
          if (!self._wifiConnected || !self._wifiSSID) return 0;
          const hotspot = this._findHotspot(self._wifiSSID);
          return hotspot ? hotspot.channel : 0;
        },
        encryptionType(idx) {
          const scan = self._wifiScanResults || [];
          if (idx >= 0 && idx < scan.length) return scan[idx].authType;
          return 0;
        },
        BSSIDstr(idx) {
          const scan = self._wifiScanResults || [];
          if (idx >= 0 && idx < scan.length) return scan[idx].bssid || '00:00:00:00:00:00';
          return '00:00:00:00:00:00';
        },
        scanDelete() {
          self._wifiScanResults = [];
        },
      },
      /* ESP32 Wi-Fi client + MQTT (PubSubClient).
         When the MQTT.js library is loaded (index.html), this also publishes
         to a real public broker over WebSockets (HiveMQ public broker by
         default), so you can watch the messages in MQTTX / any MQTT client.
         If no real broker can be reached, a local in-page broker is used as a
         fallback so the pub/sub demo still works offline. */
      PubSubClient: function () {
        const broker = (self._mqtt = self._mqtt || { subs: new Map(), connected: false });
        // Unique per-session suffix so a shared public broker doesn't clash
        // with other users running the same example.
        // Reuse existing session ID (set in run()) or generate new one
        const session = self.sessionId || Math.random().toString(36).slice(2, 18);
        self.sessionId = session;
        const ns = (topic) => `${topic}/${session}`;
        const bare = (topic) => (String(topic).endsWith(`/${session}`)
          ? String(topic).slice(0, -(session.length + 1))
          : String(topic));

        let connected = false;
        let cb = null;
        let real = null;       // real MQTT.js client
        let realReady = false; // real broker connected
        let localBrokerInst = null; // local network_server in MQTT_BROKER mode
        let activeClientId = `ArduSim_${session.slice(0, 8)}`;
        let bufferSize = 256;
        let keepAliveSec = 15;
        let willConfig = null;
        const pendingSubs = new Set();
        const clientSubs = new Set();
        let customHost = null;
        let customPort = null;

        const deliver = (topic, payload) => {
          if (!cb) return;
          try {
            cb(topic, payload, String(payload).length);
            if (typeof window !== 'undefined' && window.NetworkPacketBus) {
              window.NetworkPacketBus.logPacket({
                protocol: 'mqtt',
                from: `Broker (${customHost || 'MQTT'})`,
                to: activeClientId || 'ESP32',
                fromBoard: 0xFF,
                toBoard: self.boardIndex || 0,
                payload: String(payload),
                len: String(payload).length,
                status: 'OK',
                meta: { topic: topic, type: 'MESSAGE' }
              });
            }
          } catch (e) {
            self._serialLog(`[MQTT] callback error: ${e && e.message ? e.message : e}\n`, 'system');
          }
        };

        const tryRealConnect = (clientId) => {
          if (typeof window.mqtt !== 'function' || !window.WebSocket) {
            self._serialLog('[MQTT] MQTT.js not loaded // using local broker only\n', 'system');
            return;
          }
          const cfg = window.ArduSimMQTT || {};
          let url = cfg.url;
          if (!url) {
            // Build URL from setServer() host/port
            const host = customHost || 'broker.hivemq.com';
            const port = customPort || 1883;
            // If page is HTTPS, must use WSS (mixed-content blocks ws://)
            const isSecure = window.location.protocol === 'https:';
            let wsPort, scheme;
            if (host === 'broker.emqx.io' && port === 1883) {
              wsPort = isSecure ? 8084 : 8083;
              scheme = isSecure ? 'wss' : 'ws';
            } else if (isSecure || port === 8884 || port === 8883) {
              wsPort = 8884; scheme = 'wss';
            } else if (port === 8084) {
              wsPort = 8084; scheme = 'wss';
            } else {
              wsPort = 8000; scheme = 'ws';
            }
            url = `${scheme}://${host}:${wsPort}/mqtt`;
          }
          self._mqttBrokerUrl = url;
          try {
            real = window.mqtt.connect(url, {
              clientId,
              clean: true,
              connectTimeout: cfg.timeout || 10000,
              reconnectPeriod: 3000, // keep retrying so the live broker comes up if it was briefly unreachable
              keepalive: 30,
            });
            self._mqttOpen.push(real);
            real.on('connect', () => {
              realReady = true;
              self._serialLog(`[MQTT] Live broker connected (${url}) as "${clientId}"\n`, 'system');
              const subTopics = Array.from(new Set([...Array.from(clientSubs).map(ns), ...pendingSubs]));
              if (subTopics.length > 0) {
                self._serialLog(`[MQTT] Watch/Control in MQTTX -> subscribed topic(s): ${subTopics.join(', ')}\n`, 'system');
              } else {
                self._serialLog(`[MQTT] MQTTX session suffix: /${session} (append to topics, e.g. <topic>/${session})\n`, 'system');
              }
              for (const t of subTopics) real.subscribe(t);
              pendingSubs.clear();
            });
            real.on('message', (topic, payload) => {
              deliver(bare(topic), payload.toString());
            });
            real.on('error', (e) => {
              self._serialLog(`[MQTT] Live broker error: ${e && e.message ? e.message : e}\n`, 'system');
            });
            real.on('close', () => {
              if (realReady) self._serialLog('[MQTT] Live broker connection closed // retrying...\n', 'system');
              realReady = false;
            });
            // If the public broker can't be reached at all, say so once so the
            // user knows the demo is running in local-only mode.
            setTimeout(() => {
              if (!realReady) {
                self._serialLog('[MQTT] Public broker unreachable (check internet access) // running local broker only\n', 'system');
              }
            }, 12000);
          } catch (e) {
            self._serialLog(`[MQTT] Live broker unavailable // using local broker only (${e && e.message ? e.message : e})\n`, 'system');
          }
        };

        return {
          setServer(host, port) {
            customHost = host;
            customPort = port;
            self._serialLog(`[MQTT] Broker ${host}:${port}\n`, 'system');
          },
          setCallback(callback) { cb = callback; },
          setBufferSize(size) { bufferSize = Math.max(64, Number(size) || 256); return true; },
          getBufferSize() { return bufferSize; },
          setKeepAlive(sec) { keepAliveSec = Math.max(1, Number(sec) || 15); },
          state() { return connected ? 0 : -1; },
          connect(id, _user, _pass, willTopic, willQos, willRetain, willMessage) {
            const clientId = id || `ArduSim_${Math.random().toString(36).slice(2, 18)}`;
            activeClientId = clientId;
            if (willTopic) {
              willConfig = {
                topic: String(willTopic),
                qos: Number(willQos) || 0,
                retain: !!willRetain,
                message: String(willMessage != null ? willMessage : ''),
              };
            } else {
              willConfig = null;
            }
            connected = true;
            broker.connected = true;
            const topo = (typeof window !== 'undefined') ? window.NetworkTopology : null;
            localBrokerInst = (topo && typeof topo.findMqttBroker === 'function')
              ? topo.findMqttBroker(customHost, customPort)
              : null;
            if (localBrokerInst) {
              const bIp = topo.getDeviceIp(localBrokerInst);
              const bPort = topo.getEffectiveServerPort(localBrokerInst);
              topo.mqttConnect(localBrokerInst, clientId, deliver, { boardIndex: self.boardIndex || 0 });
              self._mqttOpen.push({
                end(force) {
                  if (force && willConfig) {
                    topo.mqttPublish(localBrokerInst, clientId, willConfig.topic, willConfig.message, {
                      retain: willConfig.retain,
                      qos: willConfig.qos,
                      fromBoard: self.boardIndex || 0,
                    });
                  }
                  topo.mqttDisconnect(localBrokerInst, clientId);
                }
              });
              self._serialLog(`[MQTT] Connected to local Network Server broker (${bIp}:${bPort}) as "${clientId}"\n`, 'system');
              return true;
            }
            self._serialLog(`[MQTT] Connecting as "${clientId}"...\n`, 'system');
            tryRealConnect(clientId);
            return true;
          },
          disconnect() {
            connected = false;
            broker.connected = false;
            willConfig = null; // Clean disconnect suppresses LWT
            if (localBrokerInst && typeof window !== 'undefined' && window.NetworkTopology) {
              window.NetworkTopology.mqttDisconnect(localBrokerInst, activeClientId);
              localBrokerInst = null;
            }
            if (real) {
              try { real.end(true); } catch (e) { /* noop */ }
              real = null;
            }
            for (const [t, listeners] of broker.subs.entries()) {
              listeners.delete(deliver);
              if (listeners.size === 0) broker.subs.delete(t);
            }
            clientSubs.clear();
            pendingSubs.clear();
            realReady = false;
            self._serialLog('[MQTT] Disconnected\n', 'system');
          },
          connected() { return connected; },
          subscribe(topic, qos) {
            const t = String(topic);
            const q = Number(qos) || 0;
            if (localBrokerInst && typeof window !== 'undefined' && window.NetworkTopology) {
              window.NetworkTopology.mqttSubscribe(localBrokerInst, activeClientId, t, deliver);
              self._serialLog(`[MQTT] Subscribed "${t}" (QoS ${q})\n`, 'system');
              return true;
            }
            if (!broker.subs.has(t)) broker.subs.set(t, new Set());
            broker.subs.get(t).add(deliver);
            clientSubs.add(t);
            if (real) {
              self._serialLog(`[MQTT] Subscribed "${t}" (MQTTX topic: ${ns(t)})\n`, 'system');
              if (realReady) real.subscribe(ns(t), { qos: q });
              else pendingSubs.add(ns(t));
            } else {
              self._serialLog(`[MQTT] Subscribed "${t}"\n`, 'system');
            }
            return true;
          },
          unsubscribe(topic) {
            const t = String(topic);
            if (localBrokerInst && typeof window !== 'undefined' && window.NetworkTopology) {
              window.NetworkTopology.mqttUnsubscribe(localBrokerInst, activeClientId, t);
              return true;
            }
            clientSubs.delete(t);
            pendingSubs.delete(ns(t));
            if (broker.subs.has(t)) {
              broker.subs.get(t).delete(deliver);
              if (broker.subs.get(t).size === 0) broker.subs.delete(t);
            }
            if (real && realReady) real.unsubscribe(ns(t));
            return true;
          },
          publish(topic, payload, retained) {
            const t = String(topic);
            let msg;
            if (Array.isArray(payload)) {
              // char[] buffer // join chars and strip trailing null terminators
              msg = payload.join('').replace(/\0+$/, '');
            } else {
              msg = String(payload);
            }
            self._serialLog(`[MQTT] Publish "${t}" -> ${msg}\n`, 'system');
            if (localBrokerInst && typeof window !== 'undefined' && window.NetworkTopology) {
              window.NetworkTopology.mqttPublish(localBrokerInst, activeClientId, t, msg, {
                retain: !!retained,
                qos: 0,
                fromBoard: self.boardIndex || 0,
              });
              return true;
            }
            if (typeof window !== 'undefined' && window.NetworkPacketBus) {
              window.NetworkPacketBus.logPacket({
                protocol: 'mqtt',
                from: activeClientId || `ESP32_${self.boardIndex || 0}`,
                to: `Broker (${customHost || 'MQTT'})`,
                fromBoard: self.boardIndex || 0,
                toBoard: 0xFF,
                payload: msg,
                len: msg.length,
                status: 'OK',
                meta: { topic: t, type: 'PUBLISH', qos: 0, retain: !!retained }
              });
            }
            if (real) {
              try {
                real.publish(ns(t), msg, { qos: 0, retain: !!retained });
              } catch (e) { /* noop */ }
            }
            // Local delivery: while the live broker is connected the message also
            // returns through its own subscription, so only deliver locally when
            // there is no real broker to avoid double-delivering to the callback.
            if (!realReady) {
              const listeners = broker.subs.get(t);
              if (listeners) for (const l of [...listeners]) l(t, msg);
            }
            return true;
          },
          loop() { return true; },
        };
      },
    };

    // Inject plugin-provided runtime functions, constructors, and constants
    // Use active plugins set by transpile(); fallback to all if not set
    const plugins = this._activePlugins || this._getPlugins();
    for (const [libName, lib] of Object.entries(plugins)) {
      if (lib.runtime) {
        const rt = lib.runtime(self);
        if (rt && typeof rt === 'object') {
          Object.assign(result._a, rt);
          for (const [rk, rv] of Object.entries(rt)) {
            if ((typeof rv === 'function' || (rv && typeof rv === 'object')) && !(rk in result)) result[rk] = rv;
          }
        }
      }
      if (lib.constructor && typeof lib.constructor === 'function' && lib.constructor !== Object && Object.prototype.hasOwnProperty.call(lib, 'constructor')) {
        result[libName] = lib.constructor;
        if (lib.classes) {
          for (const cls of lib.classes) {
            if (cls !== libName) result[cls] = lib.constructor;
          }
        }
      }
      if (lib.constants) {
        Object.assign(result, lib.constants);
      }
    }

    // Re-apply the board-specific plugin's runtime LAST so its _regR/_regW
    // override other board plugins that also export those names (e.g. LPC2148
    // vs STM32F746 both provide _regW with empty includes, so both are active).
    // Without this, the first-loaded board plugin wins top-level _regW and the
    // active board's register logic (ADC EOC, UART TXE, etc.) never runs.
    const _boardPluginMap = {
      stm32f746_disco: 'STM32F746',
      lpc2148: 'LPC2148',
    };
    const _boardPluginName = _boardPluginMap[this.board];
    if (_boardPluginName && plugins[_boardPluginName] && plugins[_boardPluginName].runtime) {
      const _brt = plugins[_boardPluginName].runtime(self);
      if (_brt && typeof _brt === 'object') {
        Object.assign(result._a, _brt);
        for (const [rk, rv] of Object.entries(_brt)) {
          if (typeof rv === 'function') result[rk] = rv;
        }
      }
      if (plugins[_boardPluginName].constants) {
        Object.assign(result, plugins[_boardPluginName].constants);
      }
    }

    // Fallback WiFiClient stub when WiFi library plugin is not loaded
    if (!('WiFiClient' in result)) {
      result.WiFiClient = function () { return { connected() { return true; }, available() { return 0; }, readBytes() { return 0; } }; };
    }

    // Expose _idiv and _toChar as top-level functions for transpiled C++ semantics
    result._idiv = result._a._idiv;
    result._toChar = result._a._toChar;
    self._a = result._a;
    self._readPinDigital = (pin) => result._a.digitalRead(pin);

    return result;
  }

  setExecutionEngine(engine) {
    this.executionEngine = (engine === 'firmware' || engine === 'avr_firmware') ? 'firmware' : 'js';
  }

  /* -------------- COMPILE & RUN -------------- */
  async compile(code, options = {}) {
    try {
      if (typeof code !== 'string') code = '';
      if (code.length > 100_000) {
        return { ok: false, error: 'Code exceeds maximum length (100 KB). Please shorten your sketch.' };
      }

      this._avrFirmwareMode = false;
      this._avrHex = null;
      this._esp32FirmwareMode = false;
      this._esp32FirmwareInfo = null;

      // Assembly error returned by plugin transpile
      if (code.startsWith('//__ASM_ERROR__')) {
        const jsonStr = code.replace(/^\/\/__ASM_ERROR__\n/, '');
        const data = JSON.parse(jsonStr);
        return { ok: false, error: data.error || 'Assembly error' };
      }

      // Assembly mode: code already transpiled to JSON by the board plugin
      if (code.startsWith('//__8085_ASM_DATA__') || code.startsWith('//__8051_ASM_DATA__')) {
        const is8085 = code.startsWith('//__8085_ASM_DATA__');
        const jsonStr = code.replace(/^\/\/__[0-9A-Z_]+__\n/, '');
        const data = JSON.parse(jsonStr);
        const asmLib = is8085 ? window.ArduinoLibs['Intel8085'] : window.ArduinoLibs['Intel8051'];
        if (!asmLib || !asmLib.runtime) {
          return { ok: false, error: (is8085 ? 'Intel 8085' : 'Intel 8051') + ' library not loaded.' };
        }
        const runtimeFns = asmLib.runtime(this);
        const binBytes = [];
        for (let i = 0; i < data.binary.length; i++) {
          binBytes.push(data.binary.charCodeAt(i) & 0xFF);
        }
        if (is8085) {
          if (!runtimeFns._init8085) {
            return { ok: false, error: 'Intel 8085 init function not found.' };
          }
          runtimeFns._init8085(data.hex, data.binary, data.segments);
          this._asmRuntime = runtimeFns;
          this._asmBoard = 'intel_8085';
        } else {
          if (!runtimeFns._init8051) {
            return { ok: false, error: 'Intel 8051 init function not found.' };
          }
          runtimeFns._init8051(data.hex, data.binary);
          this._asmRuntime = runtimeFns;
          this._asmBoard = 'intel_8051';
        }
        this._assemblyMode = true;
        this._compiledCtx = null;
        this._compiledJs = code;
        return { ok: true, compiledJs: code, assemblyMode: true };
      }

      this._assemblyMode = false;
      this._asmRuntime = null;
      this._asmBoard = null;
      this._microPythonMode = false;
      this._microPythonRuntime = null;

      // MicroPython mode: sniff and compile Python/MicroPython scripts
      if (typeof window.MicroPython !== 'undefined' && window.MicroPython.sniff(code)) {
        const pyResult = window.MicroPython.compile(code, this);
        if (!pyResult.ok) {
          return { ok: false, error: pyResult.error, line: pyResult.line, rawError: pyResult.error };
        }
        this._microPythonMode = true;
        this._microPythonRuntime = pyResult.runtime;
        this._compiledCtx = null;
        this._compiledJs = pyResult.compiledJs;
        return { ok: true, compiledJs: pyResult.compiledJs, microPythonMode: true };
      }

      // Check if board is 8085/8051 -- transpile assembly through plugin
      if (this.board === 'intel_8085' || this.board === 'intel_8051') {
        const asmLib = window.ArduinoLibs[this.board === 'intel_8085' ? 'Intel8085' : 'Intel8051'];
        if (asmLib && typeof asmLib.transpile === 'function') {
          const asmResult = asmLib.transpile(code);
          if (typeof asmResult === 'string' && asmResult.startsWith('//__')) {
            return this.compile(asmResult);
          }
        }
        return { ok: false, error: 'Assembly library not loaded for ' + this.board };
      }

      // Real Firmware compilation / execution (AVR avr8js or ESP32 QEMU)
      const fw = typeof window !== 'undefined' ? window.ArduSimFirmware : null;
      const isHexInput = fw && typeof fw.isIntelHexText === 'function' && fw.isIntelHexText(code);
      const isFirmwareEngine = this.executionEngine === 'firmware' || this.executionEngine === 'avr_firmware';
      if (fw && (isHexInput || (isFirmwareEngine && !options.fromAutoCompile))) {
        const isAvr = Boolean(fw.isAvrFirmwareBoard?.(this.board));
        const isEsp32 = Boolean(fw.isEsp32FirmwareBoard?.(this.board));
        if (isHexInput) {
          if (!isAvr) {
            return {
              ok: false,
              error: `Intel HEX execution requires an AVR board (Uno / Nano / Ardu-PLC), current board: ${this.board}.`,
            };
          }
          fw.parseIntelHex(code);
          this._avrFirmwareMode = true;
          this._avrHex = code;
          this._compiledCtx = null;
          this._compiledJs = '';
          return { ok: true, avrFirmwareMode: true, hex: code };
        }
        if (!isAvr && !isEsp32) {
          return {
            ok: false,
            error: `Real Firmware mode supports AVR (Uno, Nano, Ardu-PLC) and ESP32 (DevKit V1, S3, C3, CAM); current board: ${this.board}. Switch Engine back to JS Transpiler for this board.`,
          };
        }
        const buildCacheKey = this._getFirmwareCacheKey(code, options.files);
        let buildRes = this._firmwareBuildCache.get(buildCacheKey) || null;
        const fromFrontendCache = Boolean(buildRes);
        if (!buildRes) {
          buildRes = await fw.compileViaServer({
            board: this.board,
            code,
            files: options.files,
          });
        }
        if (!buildRes || !buildRes.ok || (isAvr && !buildRes.hex) || (isEsp32 && !buildRes.flashId && !buildRes.binaryBase64)) {
          return {
            ok: false,
            error: buildRes?.error || 'Firmware compilation failed',
            diagnostics: buildRes?.diagnostics || [],
            rawError: buildRes?.stderr || buildRes?.error || '',
            missingToolchain: Boolean(buildRes?.missingToolchain),
          };
        }
        if (!fromFrontendCache) {
          if (this._firmwareBuildCache.size >= 16) {
            const oldestKey = this._firmwareBuildCache.keys().next().value;
            this._firmwareBuildCache.delete(oldestKey);
          }
          this._firmwareBuildCache.set(buildCacheKey, buildRes);
        }
        const isCached = fromFrontendCache || Boolean(buildRes.cached);
        if (isEsp32) {
          this._esp32FirmwareMode = true;
          this._esp32FirmwareInfo = {
            board: this.board,
            flashId: buildRes.flashId,
            flashBase64: buildRes.binaryBase64,
            flashBytes: buildRes.flashBytes,
            qemuMachine: buildRes.qemuMachine,
            arch: buildRes.arch,
          };
          this._compiledCtx = null;
          this._compiledJs = '';
          return {
            ok: true,
            esp32FirmwareMode: true,
            cached: isCached,
            flashId: buildRes.flashId,
            flashBytes: buildRes.flashBytes,
            stdout: buildRes.stdout || '',
          };
        }
        this._avrFirmwareMode = true;
        this._avrHex = buildRes.hex;
        this._compiledCtx = null;
        this._compiledJs = '';
        return {
          ok: true,
          avrFirmwareMode: true,
          cached: isCached,
          hex: buildRes.hex,
          stdout: buildRes.stdout || '',
        };
      }

      const js = this.transpile(code);
      const ctx = this.buildContext();
      const rawKeys = Object.keys(ctx);
      const rawVals = Object.values(ctx);
      const filtered = [];
      const reserved = new Set([
        'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else',
        'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new',
        'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'yield'
      ]);

      for (let i = 0; i < rawKeys.length; i += 1) {
        const key = rawKeys[i];
        if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) continue;
        if (reserved.has(key)) continue;
        filtered.push({ key, val: rawVals[i] });
      }

      const keys = filtered.map(entry => entry.key);
      const vals = filtered.map(entry => entry.val);

      // Capture STM32 HAL callbacks / IRQ handlers declared in the sketch
      const _stm32CbNames = [
        'HAL_TIM_PeriodElapsedCallback', 'HAL_GPIO_EXTI_Callback',
        'HAL_UART_RxCpltCallback', 'HAL_UART_TxCpltCallback', 'HAL_ADC_ConvCpltCallback',
        'TIM1_IRQHandler', 'TIM2_IRQHandler', 'TIM3_IRQHandler', 'TIM4_IRQHandler',
        'TIM5_IRQHandler', 'TIM6_IRQHandler', 'TIM7_IRQHandler', 'TIM8_IRQHandler',
        'TIM9_IRQHandler', 'TIM10_IRQHandler', 'TIM11_IRQHandler', 'TIM12_IRQHandler',
        'TIM13_IRQHandler', 'TIM14_IRQHandler',
        'EXTI0_IRQHandler', 'EXTI1_IRQHandler', 'EXTI2_IRQHandler', 'EXTI3_IRQHandler',
        'EXTI4_IRQHandler', 'EXTI9_5_IRQHandler', 'EXTI15_10_IRQHandler',
        'USART1_IRQHandler', 'USART2_IRQHandler', 'USART3_IRQHandler',
        'UART4_IRQHandler', 'UART5_IRQHandler', 'USART6_IRQHandler',
      ].filter(n => new RegExp('\\bfunction\\s+' + n + '\\b').test(js));
      const _stm32CbCode = _stm32CbNames.length
        ? `, _stm32Callbacks: { ${_stm32CbNames.join(', ')} }`
        : '';

      // Capture PLC internal markers (_plcM0_0..7), registers (_plcRegR0..3), and analog output (_plcAQ6)
      const _plcMarkerVars = Array.from(new Set(
        Array.from(js.matchAll(/^\s*(?:let|var)\s+(_plcM0_[0-7])\b/gm), m => m[1])
      ));
      const _plcRegVars = Array.from(new Set(
        Array.from(js.matchAll(/^\s*(?:let|var)\s+(_plcRegR[0-3])\b/gm), m => m[1])
      ));
      const _plcAllVars = [..._plcMarkerVars, ..._plcRegVars];
      const _plcBridgeCode = _plcAllVars.length
        ? `, _plcBridge: { get: () => ({ ${_plcAllVars.join(', ')} }), set: (name, val) => { ${[
          ..._plcMarkerVars.map(v => `if (name === '${v}') { ${v} = Boolean(val); return true; }`),
          ..._plcRegVars.map(v => `if (name === '${v}') { ${v} = Math.trunc(Number(val) || 0); return true; }`),
        ].join(' ')} return false; } }`
        : '';

      // Wrap the sketch in a block so user `let`/`const` names may shadow the
      // injected context params (e.g. a sketch declaring its own HIGH/A0).
      // The `return` lives inside the same block, so setup/loop stay in scope.
      const body = `{\n${js}\n\nif(typeof setup === "undefined") throw new Error("Missing setup() function. Every Arduino sketch needs a setup() function."); if(typeof loop === "undefined") throw new Error("Missing loop() function. Every Arduino sketch needs a loop() function."); return { setup, loop${_stm32CbCode}${_plcBridgeCode} };\n}`;

      // Try to build the function // will throw on syntax errors
      // codeql[js/code-injection] Intended behaviour: the Arduino sketch the user
      // authored (or loaded from a project/example) is transpiled to JS and run
      // in that same user's browser — this is a client-side simulator/playground
      // with no server-side execution and no cross-user data flow. Parameter
      // names (keys) are allow-listed identifier-checked above; the only
      // executed value is the sketch itself, which is the product's core feature.
      const fn = new Function(...keys, body);
      this._compiledFn = fn;
      this._compiledCtx = { keys, vals, fn };
      this._compiledJs = js;
      // Store _a reference so run() / _startExecution() can access FreeRTOS etc.
      const aIdx = keys.indexOf('_a');
      if (aIdx !== -1) this._a = vals[aIdx];
      return { ok: true, compiledJs: js };
    } catch (err) {
      console.error('[ArduSim] compile error:', err);
      const friendly = this._friendlyError(err && err.message ? err.message : String(err), err);
      return { ok: false, error: friendly, rawError: err && err.message ? err.message : String(err) };
    }
  }

  async run(code) {
    if (this.isRunning) this.stop();
    if (typeof code !== 'string') code = '';
    this.simTime = 0;
    this.serialBaud = null;
    this.pinStates = {};
    this.pinModes = {}; this._dacVoltages = {};
    this._servoAngles = {};
    this._pinFrequencies = {};
    this._hmiOverrides = {};
    this._plcBridge = null;
    this._dacPins = {};
    this._esp32PinWarnings = new Set();
    this._adcResolution = null;
    this._adcAttenuation = 3;
    this._adcPinAttenuation = {};
    this._avrState = null; // DDRx/PORTx latch -- reset with the pins
    this._steppers = {};
    this._tb6600s = {};
    this._delays = [];
    this._wireTxAddr = null;
    this._wireRegPtr = 0x3B;
    this._wireRxQueue = [];
    this._neopixels = {};
    this._lcdLines = ['', ''];
    this._lcdCursor = { col: 0, row: 0 };
    this._mqtt = { subs: new Map(), connected: false };
    this._wifiConnected = false;
    this._wifiClientIP = null;
    this._wifiSSID = null;
    this._wifiSoftAP = false;
    this._wifiBeginAttempted = false;
    this._wifiNet = null;
    if (typeof window !== 'undefined' && window._wifiBus && window._wifiBus.servers) {
      for (const key of Object.keys(window._wifiBus.servers)) {
        const srv = window._wifiBus.servers[key];
        if (srv && srv._sim === this) {
          delete window._wifiBus.servers[key];
        }
      }
    }
    this._uartChannels = {};
    this._startRealTime = Date.now();
    this._fpsFrames = 0;
    this._fpsLast = Date.now();
    this._fps = 0;
    this._loopCount = 0;
    this._iterSinceDelay = 0;
    this._resetAdaptiveLoopState();
    this._interrupts = {};
    this._prevPinValues = {};
    this._interruptsEnabled = true;
    this._pendingInterrupts = [];
    this._isrSimTimeOverride = null;
    this._fgEdgeState = {};
    this._lastCanvasEdgeMs = 0;
    this._stm32Callbacks = {};
    this._stm32_onSerialInput = null;
    this._stm32_onPinChange = null;
    this._stm32_getRegisters = null;
    // FreeRTOS dual-core state // reset on each run
    this._resetFreertosState();
    this._rtcMemory = {};
    this._rtcGetters = {};
    this._deepsleepWakeupCause = 0;
    this._deepsleepCount = 0;
    this._deepsleepPending = null;
    this._restartPending = false;
    this._restartCount = 0;
    this._deepsleepTimerUs = 0;
    this._deepsleepExt0 = null;
    this._deepsleepExt1 = null;
    this._deepsleepTouchpad = false;
    this._deepsleepTouchWakeStatus = 0;
    this._deepsleepExt1Status = 0;
    // Reset ESP-NOW bus for this board
    if (window._espnowBus) {
      // Remove this board's entry so it can re-register
      for (var bid in window._espnowBus.boards) {
        if (window._espnowBus.boards[bid].simulator === this) {
          delete window._espnowBus.boards[bid];
        }
      }
    }
    // Generate session ID for remote control (every run)
    this.sessionId = Math.random().toString(36).slice(2, 18);

    // Compile first
    const result = await this.compile(code);
    if (!result.ok) {
      this._emitError(result.error);
      return false;
    }

    this.isRunning = true;
    this.isPaused = false;
    this._dbgStepPending = false;
    this._dbgPausedLine = null;
    this._dbgLastLocals = {};
    this._resumeAudio();
    const runId = ++this._runSeq;

    // Assembly mode: run CPU step loop instead of setup/loop
    if (this._assemblyMode && this._asmRuntime) {
      const asmRt = this._asmRuntime;
      const stepFn = this._asmBoard === 'intel_8085' ? asmRt._step8085 : asmRt._step8051;
      this._serialLog('[ArduSim] Simulation started\n', 'system');
      if (this.onStart) this.onStart();
      this._fpsInterval = setInterval(() => this._tickFps(), 500);
      let hadError = false;
      try {
        while (this.isRunning && runId === this._runSeq) {
          if (this.isPaused) {
            await new Promise(resolve => { this._resumeResolve = resolve; });
          }
          let alive = false;
          if (asmRt._pinMonitor) asmRt._pinMonitor();
          const sliceStart = performance.now(); for (let i = 0; i < 5000; i++) {
            if (!stepFn()) break;
            alive = true; if ((i & 63) === 63 && (performance.now() - sliceStart) >= 8) break;
          }
          this._loopCount++;
          // 8051 runtime advances simTime itself from CPU cycles (emulated ms).
          if (this._asmBoard === 'intel_8085') this.simTime += 1;
          await new Promise(r => setTimeout(r, alive ? 0 : 100));
        }
      } catch (err) {
        if (err && err.message !== 'SIMULATION_STOPPED') {
          hadError = true;
          const friendly = this._friendlyError(err.message ? err.message : String(err), err instanceof Error ? err : undefined);
          this._emitError(friendly);
          this._serialLog('[Error] ' + friendly + '\n', 'error');
        }
      } finally {
        if (runId === this._runSeq) {
          if (this._fpsInterval) { clearInterval(this._fpsInterval); this._fpsInterval = null; }
          if (this._resumeResolve) { const r = this._resumeResolve; this._resumeResolve = null; r(); }
        }
      }
      if (runId === this._runSeq) {
        this.isRunning = false;
        this._serialLog('[ArduSim] Simulation stopped\n', 'system');
        if (this.onStop) this.onStop();
      }
      return !hadError;
    }

    // MicroPython mode: run MicroPython script
    if (this._microPythonMode && this._microPythonRuntime) {
      this._serialLog('[MicroPython] Simulation started\n', 'system');
      if (this.onStart) this.onStart();
      this._fpsInterval = setInterval(() => this._tickFps(), 500);
      let hadError = false;
      try {
        await this._microPythonRuntime.run(this);
      } catch (err) {
        if (err && err.message !== 'SIMULATION_STOPPED') {
          hadError = true;
          const friendly = this._friendlyError(err.message ? err.message : String(err), err instanceof Error ? err : undefined);
          this._emitError(friendly);
          this._serialLog('[Error] ' + friendly + '\n', 'error');
        }
      } finally {
        if (runId === this._runSeq) {
          if (this._fpsInterval) { clearInterval(this._fpsInterval); this._fpsInterval = null; }
          if (this._resumeResolve) { const r = this._resumeResolve; this._resumeResolve = null; r(); }
        }
      }
      if (runId === this._runSeq) {
        this.isRunning = false;
        this._serialLog('[MicroPython] Simulation stopped\n', 'system');
        if (this.onStop) this.onStop();
      }
      return !hadError;
    }

    // AVR Firmware mode (avr8js)
    if (this._avrFirmwareMode && this._avrHex && window.ArduSimFirmware?.AvrFirmwareRunner) {
      const runner = new window.ArduSimFirmware.AvrFirmwareRunner(this._avrHex, this);
      return await this._runExternalRunner(
        runner,
        '_avrRunner',
        '[AVR avr8js]',
        `${runner.byteCount} bytes flash`,
        runId,
      );
    }

    // ESP32 Firmware mode (server-side QEMU)
    if (this._esp32FirmwareMode && this._esp32FirmwareInfo && window.ArduSimFirmware?.Esp32QemuRunner) {
      const runner = new window.ArduSimFirmware.Esp32QemuRunner(this._esp32FirmwareInfo, this);
      const mb = (runner.flashBytes / (1024 * 1024)).toFixed(0);
      return await this._runExternalRunner(
        runner,
        '_esp32Runner',
        '[ESP32 QEMU]',
        `${this._esp32FirmwareInfo.qemuMachine || 'esp32'}, ${mb} MB flash`,
        runId,
      );
    }

    const { keys, vals, fn } = this._compiledCtx;

    this._serialLog('[ArduSim] Simulation started\n', 'system');
    if (this.onStart) this.onStart();

    // Start FPS ticker
    this._fpsInterval = setInterval(() => this._tickFps(), 500);

    let hadError = false;

    try {
      let ctx = fn(...vals);
      this._stm32Callbacks = (ctx && ctx._stm32Callbacks) || {};
      this._plcBridge = (ctx && ctx._plcBridge) || null;

      // One iteration per boot. A deep-sleep call aborts the current boot and
      // loops back here after the simulated sleep, like a real reset.
      for (;;) {
        try {
          // Run setup once
          await ctx.setup();

          // Check if FreeRTOS tasks were registered during setup()
          const hasFreertosTasks = (this._freertosTasks[0].length + this._freertosTasks[1].length) > 0;

          if (hasFreertosTasks) {
            // Register loop() as a task on Core 1 if no tasks exist on Core 1
            if (this._freertosTasks[1].length === 0) {
              this._freertosTaskRegistry['__loop_task'] = ctx.loop;
              this._a.xTaskCreatePinnedToCore(ctx.loop, 'loopTask', 8192, null, 1, null, 1);
            }
            // Start FreeRTOS scheduler
            this._serialLog('[FreeRTOS] Starting scheduler on 2 cores\n', 'system');
            if (this._a._freertosScheduler) {
              await this._a._freertosScheduler();
            }
          } else {
            // Run loop repeatedly (original behavior)
            let _lastLoopTime = performance.now();
            while (this.isRunning && runId === this._runSeq && !this._deepsleepPending && !this._restartPending) {
              if (this.isPaused) {
                await new Promise(resolve => { this._resumeResolve = resolve; });
                _lastLoopTime = performance.now();
              }
              this._iterSinceDelay++;
              // Infinite-loop guard: yield if no delay has been called in many iterations
              if (this._iterSinceDelay > this._MAX_TIGHT_ITERS) {
                this._iterSinceDelay = 0;
                await new Promise(r => setTimeout(r, 1));
                const _now = performance.now();
                const _prev = this.simTime;
                this.simTime += Math.max(1, Math.round(_now - _lastLoopTime));
                this._pumpExternalEdges(_prev, this.simTime);
                _lastLoopTime = _now;
              }
              const delayVersionBeforeLoop = this._delayVersion;
              const simTimeBeforeLoop = this.simTime;
              await ctx.loop();
              this._loopCount++;
              // Yield to UI thread // advance simTime by actual elapsed ms
              await new Promise(r => setTimeout(r, this._getAdaptiveLoopDelay(
                this._delayVersion === delayVersionBeforeLoop
              )));
              const _now = performance.now();
              // Avoid double-counting time already advanced by delay() or another
              // timing helper during this loop.
              if (this.simTime === simTimeBeforeLoop) {
                const _prev = this.simTime;
                this.simTime += Math.max(1, Math.round(_now - _lastLoopTime));
                this._pumpExternalEdges(_prev, this.simTime);
              }
              _lastLoopTime = _now;
            }
          }
        } catch (err) {
          // esp_deep_sleep()/esp_deep_sleep_start() and ESP.restart() abort the boot by design
          if (!err || (err.message !== 'ESP_DEEPSLEEP' && err.message !== 'ESP_RESTART')) throw err;
        }

        if (this._restartPending) {
          if (!(await this._handleRestart(runId))) break;
          ctx = fn(...vals);
          this._stm32Callbacks = (ctx && ctx._stm32Callbacks) || {};
          this._plcBridge = (ctx && ctx._plcBridge) || null;
          continue;
        }

        if (!this._deepsleepPending) break;
        if (!(await this._handleDeepSleepWake(runId))) break;
        // Fresh global state for the next boot — the sketch is re-evaluated
        ctx = fn(...vals);
        this._stm32Callbacks = (ctx && ctx._stm32Callbacks) || {};
        this._plcBridge = (ctx && ctx._plcBridge) || null;
      }
    } catch (err) {
      if (err && err.message !== 'SIMULATION_STOPPED') {
        hadError = true;
        const friendly = this._friendlyError(err.message ? err.message : String(err), err instanceof Error ? err : undefined);
        this._emitError(friendly);
        this._serialLog(`[Error] ${friendly}\n`, 'error');
      }
    } finally {
      if (runId === this._runSeq) {
        if (this._fpsInterval) {
          clearInterval(this._fpsInterval);
          this._fpsInterval = null;
        }
        // Release any pending pause
        if (this._resumeResolve) {
          const r = this._resumeResolve;
          this._resumeResolve = null;
          r();
        }
      }
    }

    if (runId === this._runSeq) {
      this.isRunning = false;
      this._serialLog('[ArduSim] Simulation stopped\n', 'system');
      if (this.onStop) this.onStop();
    }
    return !hadError;
  }

  /* Reset every FreeRTOS kernel object. Called on start and after each
     deep-sleep wake so the next boot begins from a clean slate. */
  _resetFreertosState() {
    this._freertosTasks = { 0: [], 1: [] };
    this._freertosTaskRegistry = {};
    this._freertosQueues = [];
    this._freertosSemaphores = [];
    this._freertosEventGroups = [];
    this._freertosCurrentTask = {};
    this._freertosCurrentCore = 0;
    this._freertosCriticalSection = 0;
    this._freertosSuspended = false;
    this._freertosSuspendCount = 0;
    window._freertosTaskRegistry = this._freertosTaskRegistry;
  }

  _checkDeepSleepWakeCondition(ds, elapsedMs) {
    if (ds.ext0) {
      const val = this.pinStates['pin_' + ds.ext0.gpio] ? 1 : 0;
      if (val === ds.ext0.level) {
        return { cause: 2, sleepMs: elapsedMs };
      }
    }
    if (ds.ext1 && ds.ext1.mask) {
      const maskBig = BigInt(ds.ext1.mask);
      const anyHigh = ds.ext1.mode === 1;
      let anyMatched = false;
      let allLow = true;
      let hasBits = false;
      let wakeStatus = 0;
      for (let gpio = 0; gpio <= 39; gpio++) {
        if ((maskBig & (1n << BigInt(gpio))) !== 0n) {
          hasBits = true;
          const v = this.pinStates['pin_' + gpio] ? 1 : 0;
          if (v === 1) {
            allLow = false;
            if (anyHigh) {
              anyMatched = true;
              wakeStatus += Math.pow(2, gpio);
            }
          }
        }
      }
      if (hasBits && ((anyHigh && anyMatched) || (!anyHigh && allLow))) {
        this._deepsleepExt1Status = wakeStatus;
        return { cause: 3, sleepMs: elapsedMs };
      }
    }
    if (ds.touchpad) {
      const touchPins = [0, 2, 4, 12, 13, 14, 15, 27, 32, 33];
      for (const tp of touchPins) {
        const val = this._a && typeof this._a.touchRead === 'function' ? this._a.touchRead(tp) : 72;
        if (val > 0 && val <= 40) {
          this._deepsleepTouchWakeStatus = tp;
          return { cause: 5, sleepMs: elapsedMs };
        }
      }
    }
    if (ds.timerMs > 0 && elapsedMs >= ds.timerMs) {
      return { cause: 4, sleepMs: ds.timerMs };
    }
    return null;
  }

  /* Consume a pending deep sleep: advance the sim clock, record the wakeup
     cause and clear all boot-local state. Returns false when the device
     should stay asleep (no wakeup source / restart limit hit). */
  async _handleDeepSleepWake(runId) {
    const ds = this._deepsleepPending;
    this._deepsleepPending = null;
    if (!ds) return false;

    if (runId !== this._runSeq) return false;

    if (ds.forever) {
      this._serialLog('[ESP32] Device stayed asleep // stopping simulation\n', 'system');
      return false;
    }

    this._deepsleepCount = (this._deepsleepCount || 0) + 1;
    if (this._deepsleepCount > 100) {
      this._serialLog('[ESP32] Deep sleep restart limit (100) reached // stopping simulation\n', 'error');
      return false;
    }

    let wakeInfo = null;
    const hasPinOrTouch = Boolean(ds.ext0 || ds.ext1 || ds.touchpad);
    if (!hasPinOrTouch && ds.timerMs > 0) {
      await this._delayPromise(ds.timerMs / (this.speed || 1));
      if (runId !== this._runSeq) return false;
      this.simTime += ds.timerMs;
      wakeInfo = { cause: ds.cause || 4, sleepMs: ds.timerMs };
    } else {
      let elapsedMs = 0;
      const stepMs = 20;
      wakeInfo = this._checkDeepSleepWakeCondition(ds, 0);
      while (!wakeInfo && this.isRunning && runId === this._runSeq) {
        if (this.isPaused) {
          await new Promise(resolve => { this._resumeResolve = resolve; });
          continue;
        }
        await this._delayPromise(stepMs / (this.speed || 1));
        if (!this.isRunning || runId !== this._runSeq) return false;
        elapsedMs += stepMs;
        this.simTime += stepMs;
        wakeInfo = this._checkDeepSleepWakeCondition(ds, elapsedMs);
      }
      if (!wakeInfo) return false;
    }

    this._deepsleepWakeupCause = wakeInfo.cause;

    const names = { 2: 'EXT0', 3: 'EXT1', 4: 'TIMER', 5: 'TOUCHPAD' };
    this._serialLog(
      '[ESP32] Woke up from deep sleep // cause: ' + (names[wakeInfo.cause] || 'UNDEFINED') +
      ', slept ' + wakeInfo.sleepMs + ' ms\n', 'system');

    // Boot-local state is wiped, exactly like a real reset
    this._clearEsp32TimersAndWdt();
    this._resetFreertosState();
    this._delays = [];
    this._iterSinceDelay = 0;
    this._interrupts = {};
    this._prevPinValues = {};
    this._interruptsEnabled = true;
    this._pendingInterrupts = [];
    this._isrSimTimeOverride = null;
    this._fgEdgeState = {};
    this._lastCanvasEdgeMs = 0;
    this._resetAdaptiveLoopState();
    this._deepsleepTimerUs = 0;
    this._deepsleepExt0 = null;
    this._deepsleepExt1 = null;
    this._deepsleepTouchpad = false;
    this._esp32PinWarnings = new Set();
    return true;
  }

  /* Handle a software restart (e.g. ESP.restart() or esp_restart()):
     resets boot-local state, enforces restart loop guard, and prepares
     for fresh execution of setup(). */
  async _handleRestart(runId) {
    if (!this._restartPending) return false;
    this._restartPending = false;
    if (runId !== this._runSeq) return false;

    this._restartCount = (this._restartCount || 0) + 1;
    if (this._restartCount > 100) {
      this._serialLog('[ESP] Restart limit (100) reached -- stopping simulation\n', 'error');
      return false;
    }

    this.simTime += 50;
    // Small delay to simulate reboot settling time without freezing UI
    await this._delayPromise(50 / (this.speed || 1));
    if (runId !== this._runSeq) return false;

    // Boot-local state is wiped, exactly like a real reset
    this._clearEsp32TimersAndWdt();
    this._resetFreertosState();
    this._delays = [];
    this._iterSinceDelay = 0;
    this._interrupts = {};
    this.pinModes = {}; this._dacVoltages = {};
    this._prevPinValues = {};
    this._interruptsEnabled = true;
    this._pendingInterrupts = [];
    this._isrSimTimeOverride = null;
    this._fgEdgeState = {};
    this._resetAdaptiveLoopState();
    return true;
  }

  invalidateFirmwareCache() {
    this._firmwareBuildCache?.clear();
  }

  _getFirmwareCacheKey(code, files) {
    const parts = [String(this.board || '')];
    if (files && typeof files === 'object' && !Array.isArray(files) && Object.keys(files).length > 0) {
      for (const name of Object.keys(files).sort()) {
        parts.push(name, String(files[name] ?? ''));
      }
    } else {
      parts.push('sketch.ino', String(code ?? ''));
    }
    return parts.join('\0');
  }

  /* Shared lifecycle helper for real-firmware CPU runners (avr8js / ESP32 QEMU) */
  async _runExternalRunner(runner, runnerProp, tag, startDetail, runId) {
    this[runnerProp] = runner;
    this._serialLog(`${tag} Simulation started${startDetail ? ` (${startDetail})` : ''}\n`, 'system');
    if (this.onStart) this.onStart();
    this._fpsInterval = setInterval(() => this._tickFps(), 500);
    let hadError = false;
    try {
      await runner.run(() => this.isRunning && runId === this._runSeq);
    } catch (err) {
      if (err && err.message !== 'SIMULATION_STOPPED') {
        if (/flash image not found/i.test(err.message || '')) {
          this.invalidateFirmwareCache();
        }
        hadError = true;
        const friendly = this._friendlyError(err.message ? err.message : String(err), err instanceof Error ? err : undefined);
        this._emitError(friendly);
        this._serialLog('[Error] ' + friendly + '\n', 'error');
      }
    } finally {
      if (this[runnerProp] === runner) {
        try { runner.dispose(); } catch { /* noop */ }
        this[runnerProp] = null;
      }
      if (runId === this._runSeq) {
        if (this._fpsInterval) { clearInterval(this._fpsInterval); this._fpsInterval = null; }
        if (this._resumeResolve) { const r = this._resumeResolve; this._resumeResolve = null; r(); }
      }
    }
    if (runId === this._runSeq) {
      this.isRunning = false;
      this._serialLog(`${tag} Simulation stopped\n`, 'system');
      if (this.onStop) this.onStop();
    }
    return !hadError;
  }

  /* Start execution of already-compiled code (non-blocking, for dual-board parallel run) */
  _startExecution() {
    if (!this._compiledCtx && !this._assemblyMode && !this._microPythonMode && !this._avrFirmwareMode && !this._esp32FirmwareMode) return;
    this.serialBaud = null;
    this.sessionId = Math.random().toString(36).slice(2, 18);
    this.isRunning = true;
    this.isPaused = false;
    this._dbgStepPending = false;
    this._dbgPausedLine = null;
    this._dbgLastLocals = {};
    this._resumeAudio();
    const runId = ++this._runSeq;
    this._interrupts = {};
    this._prevPinValues = {};
    this._interruptsEnabled = true;
    this._pendingInterrupts = [];
    this._isrSimTimeOverride = null;
    this._fgEdgeState = {};
    this._resetAdaptiveLoopState();

    // Assembly mode: run CPU step loop instead of setup/loop
    if (this._assemblyMode && this._asmRuntime) {
      const asmRt = this._asmRuntime;
      const stepFn = this._asmBoard === 'intel_8085' ? asmRt._step8085 : asmRt._step8051;
      if (!stepFn) {
        this._serialLog('[Error] Assembly step function not found for ' + this._asmBoard + '\n', 'error');
        this.isRunning = false;
        return;
      }
      this._serialLog('[ArduSim] Simulation started\n', 'system');
      if (this.onStart) this.onStart();
      this._fpsInterval = setInterval(() => this._tickFps(), 500);
      const self = this;
      (async () => {
        let hadError = false;
        try {
          while (self.isRunning && runId === self._runSeq) {
            if (self.isPaused) {
              await new Promise(resolve => { self._resumeResolve = resolve; });
            }
            let alive = false;
            if (asmRt._pinMonitor) asmRt._pinMonitor();
            const sliceStart = performance.now(); for (let i = 0; i < 5000; i++) {
              if (!stepFn()) break;
              alive = true; if ((i & 63) === 63 && (performance.now() - sliceStart) >= 8) break;
            }
            self._loopCount++;
            // 8051 runtime advances simTime itself from CPU cycles (emulated ms).
            if (self._asmBoard === 'intel_8085') self.simTime += 1;
            await new Promise(r => setTimeout(r, alive ? 0 : 100));
          }
        } catch (err) {
          if (err && err.message !== 'SIMULATION_STOPPED') {
            hadError = true;
            const friendly = self._friendlyError(err.message ? err.message : String(err), err instanceof Error ? err : undefined);
            self._emitError(friendly);
            self._serialLog('[Error] ' + friendly + '\n', 'error');
          }
        } finally {
          if (runId === self._runSeq) {
            if (self._fpsInterval) { clearInterval(self._fpsInterval); self._fpsInterval = null; }
            if (self._resumeResolve) { const r = self._resumeResolve; self._resumeResolve = null; r(); }
          }
        }
        if (runId === self._runSeq) {
          self.isRunning = false;
          self._serialLog('[ArduSim] Simulation stopped\n', 'system');
          if (self.onStop) self.onStop();
        }
      })();
      return;
    }

    // MicroPython mode
    if (this._microPythonMode && this._microPythonRuntime) {
      this._serialLog('[MicroPython] Simulation started\n', 'system');
      if (this.onStart) this.onStart();
      this._fpsInterval = setInterval(() => this._tickFps(), 500);
      const self = this;
      (async () => {
        let hadError = false;
        try {
          await self._microPythonRuntime.run(self);
        } catch (err) {
          if (err && err.message !== 'SIMULATION_STOPPED') {
            hadError = true;
            const friendly = self._friendlyError(err.message ? err.message : String(err), err instanceof Error ? err : undefined);
            self._emitError(friendly);
            self._serialLog('[Error] ' + friendly + '\n', 'error');
          }
        } finally {
          if (runId === self._runSeq) {
            if (self._fpsInterval) { clearInterval(self._fpsInterval); self._fpsInterval = null; }
            if (self._resumeResolve) { const r = self._resumeResolve; self._resumeResolve = null; r(); }
          }
        }
        if (runId === self._runSeq) {
          self.isRunning = false;
          self._serialLog('[MicroPython] Simulation stopped\n', 'system');
          if (self.onStop) self.onStop();
        }
      })();
      return;
    }

    // AVR Firmware mode (avr8js)
    if (this._avrFirmwareMode && this._avrHex && window.ArduSimFirmware?.AvrFirmwareRunner) {
      const runner = new window.ArduSimFirmware.AvrFirmwareRunner(this._avrHex, this);
      this._runExternalRunner(
        runner,
        '_avrRunner',
        '[AVR avr8js]',
        `${runner.byteCount} bytes flash`,
        runId,
      );
      return;
    }

    // ESP32 Firmware mode (server-side QEMU)
    if (this._esp32FirmwareMode && this._esp32FirmwareInfo && window.ArduSimFirmware?.Esp32QemuRunner) {
      const runner = new window.ArduSimFirmware.Esp32QemuRunner(this._esp32FirmwareInfo, this);
      const mb = (runner.flashBytes / (1024 * 1024)).toFixed(0);
      this._runExternalRunner(
        runner,
        '_esp32Runner',
        '[ESP32 QEMU]',
        `${this._esp32FirmwareInfo.qemuMachine || 'esp32'}, ${mb} MB flash`,
        runId,
      );
      return;
    }

    // Normal Arduino mode
    const { keys, vals, fn } = this._compiledCtx;
    this._interrupts = {};
    this._prevPinValues = {};
    this._interruptsEnabled = true;
    this._pendingInterrupts = [];
    this._isrSimTimeOverride = null;
    this._fgEdgeState = {};
    // FreeRTOS dual-core state // ensure initialized for _startExecution path
    this._resetFreertosState();
    this._rtcMemory = {};
    this._rtcGetters = {};
    this._deepsleepWakeupCause = 0;
    this._deepsleepCount = 0;
    this._deepsleepPending = null;
    this._restartPending = false;
    this._restartCount = 0;
    this._deepsleepTimerUs = 0;
    this._deepsleepExt0 = null;
    this._deepsleepExt1 = null;
    this._deepsleepTouchpad = false;
    this._deepsleepTouchWakeStatus = 0;
    this._deepsleepExt1Status = 0;

    this._serialLog('[ArduSim] Simulation started\n', 'system');
    if (this.onStart) this.onStart();

    // Start FPS ticker
    this._fpsInterval = setInterval(() => this._tickFps(), 500);

    const self = this;
    (async () => {
      let hadError = false;
      try {
        let ctx = fn(...vals);
        self._stm32Callbacks = (ctx && ctx._stm32Callbacks) || {};
        self._plcBridge = (ctx && ctx._plcBridge) || null;

        // One iteration per boot // deep sleep loops back here after waking
        for (;;) {
          try {
            await ctx.setup();

            // Check if FreeRTOS tasks were registered during setup()
            const hasFreertosTasks = (self._freertosTasks[0].length + self._freertosTasks[1].length) > 0;

            if (hasFreertosTasks) {
              // Register loop() as a task on Core 1 if no tasks exist on Core 1
              if (self._freertosTasks[1].length === 0) {
                self._freertosTaskRegistry['__loop_task'] = ctx.loop;
                self._a.xTaskCreatePinnedToCore(ctx.loop, 'loopTask', 8192, null, 1, null, 1);
              }
              // Start FreeRTOS scheduler // runs both cores concurrently
              self._serialLog('[FreeRTOS] Starting scheduler on 2 cores\n', 'system');
              if (self._a._freertosScheduler) {
                await self._a._freertosScheduler();
              }
            } else {
              // Original behavior // single-threaded loop
              let _lastLoopTime2 = performance.now();
              while (self.isRunning && runId === self._runSeq && !self._deepsleepPending && !self._restartPending) {
                if (self.isPaused) {
                  await new Promise(resolve => { self._resumeResolve = resolve; });
                  _lastLoopTime2 = performance.now();
                }
                self._iterSinceDelay++;
                if (self._iterSinceDelay > self._MAX_TIGHT_ITERS) {
                  self._iterSinceDelay = 0;
                  await new Promise(r => setTimeout(r, 1));
                  const _n2 = performance.now();
                  self.simTime += Math.max(1, Math.round(_n2 - _lastLoopTime2));
                  _lastLoopTime2 = _n2;
                }
                const _delayVersionBeforeLoop = self._delayVersion;
                const _simTimeBeforeLoop = self.simTime;
                await ctx.loop();
                self._loopCount++;
                await new Promise(r => setTimeout(r, self._getAdaptiveLoopDelay(
                  self._delayVersion === _delayVersionBeforeLoop
                )));
                const _n2 = performance.now();
                if (self.simTime === _simTimeBeforeLoop) {
                  self.simTime += Math.max(1, Math.round(_n2 - _lastLoopTime2));
                }
                _lastLoopTime2 = _n2;
              }
            }
          } catch (err) {
            // esp_deep_sleep() and ESP.restart() abort the boot by design
            if (!err || (err.message !== 'ESP_DEEPSLEEP' && err.message !== 'ESP_RESTART')) throw err;
          }

          if (self._restartPending) {
            if (!(await self._handleRestart(runId))) break;
            ctx = fn(...vals);
            self._stm32Callbacks = (ctx && ctx._stm32Callbacks) || {};
            self._plcBridge = (ctx && ctx._plcBridge) || null;
            continue;
          }

          if (!self._deepsleepPending) break;
          if (!(await self._handleDeepSleepWake(runId))) break;
          ctx = fn(...vals);
          self._stm32Callbacks = (ctx && ctx._stm32Callbacks) || {};
          self._plcBridge = (ctx && ctx._plcBridge) || null;
        }
      } catch (err) {
        if (err && err.message !== 'SIMULATION_STOPPED') {
          hadError = true;
          const friendly = self._friendlyError(err.message ? err.message : String(err), err instanceof Error ? err : undefined);
          self._emitError(friendly);
          self._serialLog(`[Error] ${friendly}\n`, 'error');
        }
      } finally {
        if (runId === self._runSeq) {
          if (self._fpsInterval) { clearInterval(self._fpsInterval); self._fpsInterval = null; }
          if (self._resumeResolve) { const r = self._resumeResolve; self._resumeResolve = null; r(); }
        }
      }
      if (runId === self._runSeq) {
        self.isRunning = false;
        self._serialLog('[ArduSim] Simulation stopped\n', 'system');
        if (self.onStop) self.onStop();
      }
    })();
  }

  stop() {
    this.isRunning = false;
    this.isPaused = false;
    if (this._avrRunner) {
      try { this._avrRunner.dispose(); } catch (e) { /* noop */ }
      this._avrRunner = null;
    }
    if (this._esp32Runner) {
      try { this._esp32Runner.dispose(); } catch (e) { /* noop */ }
      this._esp32Runner = null;
    }
    this._hmiOverrides = {};
    this._plcBridge = null;
    this._i2sNextAudioTime = 0;
    this._i2sVolume = null;
    this._i2sSampleRate = null;
    this._i2sChannels = null;
    this._radioPendingUrl = null;
    if (this._radioFailedUrls) this._radioFailedUrls.clear();
    this._stopRadioStream();
    this._runSeq++;
    if (this._fpsInterval) { clearInterval(this._fpsInterval); this._fpsInterval = null; }
    if (this._webRefreshDebounce) { clearTimeout(this._webRefreshDebounce); this._webRefreshDebounce = null; }
    if (typeof window !== 'undefined' && window.EspCamMedia && typeof window.EspCamMedia.stop === 'function') {
      window.EspCamMedia.stop();
    }
    // Close any live MQTT connections
    for (const c of this._mqttOpen) {
      try { c.end(true); } catch (e) { /* noop */ }
    }
    this._mqttOpen = [];
    this._mqtt = { subs: new Map(), connected: false };
    // Close any simulated UDP sockets owned by this simulator
    if (typeof window !== 'undefined' && window._udpBus && Array.isArray(window._udpBus.sockets)) {
      window._udpBus.sockets = window._udpBus.sockets.filter(s => s && s.sim !== this);
    }
    // Close any simulated WebSocket servers/clients owned by this simulator
    if (typeof window !== 'undefined' && window._wsBus) {
      for (const port of Object.keys(window._wsBus.servers || {})) {
        const srv = window._wsBus.servers[port];
        if (srv && srv._sim === this) {
          delete window._wsBus.servers[port];
        }
      }
      if (window._wsBus.browserSockets) {
        window._wsBus.browserSockets.forEach((sock) => {
          if (sock && !window._wsBus.servers[sock.port]) {
            try { sock.close(); } catch (e) { /* noop */ }
          }
        });
      }
      if (window._wsBus.clients) {
        for (const [client] of window._wsBus.clients.entries()) {
          if (client && client._sim === this) {
            window._wsBus.clients.delete(client);
          }
        }
      }
    }
    this._wsBegin = null;
    this._hasActiveWebSocketClient = null;
    if (this._wifiNet && this._wifiNet.activeServer) {
      this._wifiNet.activeServer._listening = false;
    }
    this._wifiNet = null;
    if (typeof window !== 'undefined' && window._wifiBus && window._wifiBus.servers) {
      for (const key of Object.keys(window._wifiBus.servers)) {
        const srv = window._wifiBus.servers[key];
        if (srv && srv._sim === this) {
          delete window._wifiBus.servers[key];
        }
      }
    }
    this._clearEsp32TimersAndWdt();
    // Cancel all pending delays
    for (const d of this._delays) {
      clearTimeout(d.id);
      if (d.reject) d.reject(new Error('SIMULATION_STOPPED'));
    }
    this._delays = [];
    if (this._resumeResolve) {
      const r = this._resumeResolve;
      this._resumeResolve = null;
      r();
    }
    if (this._dbgPauseResolve) {
      const dr = this._dbgPauseResolve;
      this._dbgPauseResolve = null;
      dr();
    }
    this._dbgPausedLine = null;
    this._dbgStepPending = false;
    this._dbgLastLocals = {};
    if (typeof this.onDebugResume === 'function') this.onDebugResume();
    this._stopAllTones();
  }

  reset() {
    const wasRunning = this.isRunning;
    this.stop();
    this.simTime = 0;
    this.serialBaud = null;
    this.pinStates = {};
    this.pinModes = {}; this._dacVoltages = {};
    this._servoAngles = {};
    this._pinFrequencies = {};
    this._hmiOverrides = {};
    this._plcBridge = null;
    this._avrState = null;
    this._steppers = {};
    this._tb6600s = {};
    this._delays = [];
    this._wireTxAddr = null;
    this._wireRegPtr = 0x3B;
    this._wireRxQueue = [];
    this._neopixels = {};
    this._lcdLines = ['', ''];
    this._lcdCursor = { col: 0, row: 0 };
    this._wifiConnected = false;
    this._loopCount = 0;
    this._iterSinceDelay = 0;
    this._resetAdaptiveLoopState();
    this._interrupts = {};
    this._prevPinValues = {};
    this._interruptsEnabled = true;
    this._pendingInterrupts = [];
    this._isrSimTimeOverride = null;
    this._fgEdgeState = {};
    this._lastCanvasEdgeMs = 0;
    this._resetFreertosState();
    this._rtcMemory = {};
    this._rtcGetters = {};
    this._deepsleepWakeupCause = 0;
    this._deepsleepCount = 0;
    this._deepsleepPending = null;
    this._restartPending = false;
    this._restartCount = 0;
    this._deepsleepTimerUs = 0;
    this._deepsleepExt0 = null;
    this._deepsleepExt1 = null;
    this._deepsleepTouchpad = false;
    this._deepsleepTouchWakeStatus = 0;
    this._deepsleepExt1Status = 0;
    this._stopAllTones();

    // Reset ESP-NOW bus for this board
    if (window._espnowBus) {
      for (const bid in window._espnowBus.boards) {
        if (window._espnowBus.boards[bid].simulator === this) {
          delete window._espnowBus.boards[bid];
        }
      }
    }

    if (this.onPinChange) {
      this.onPinChange(null, null);
    }
    const canvas = window.CircuitCanvas;
    if (canvas && typeof canvas.updateSimState === 'function') {
      canvas.updateSimState(this.pinStates);
    }

    this._serialLog('\r\n[ArduSim] Board reset\r\n', 'system');

    if (wasRunning && (this._compiledCtx || this._assemblyMode || this._microPythonMode)) {
      this._startExecution();
    }
    return true;
  }

  /* -------------- MPU6050 (0x68) register read emulation --------------
     Serves Wire.requestFrom(0x68, n) starting at the register pointer set
     by a preceding Wire.write(reg). Values come from the placed mpu6050
     component's interactive sliders (runtimeState/props). */
  _mpuReadRegs(start, qty) {
    const canvas = window.CircuitCanvas;
    let ax = 0, ay = 0, az = 0, gx = 0, gy = 0, gz = 0;
    const inst = (canvas && Array.isArray(canvas.components))
      ? canvas.components.find(c => c.type === 'mpu6050') : null;
    if (inst) {
      const rs = inst.runtimeState || {};
      const pr = inst.props || {};
      const rd = (f) => Math.round(Number(rs[f] !== undefined ? rs[f] : pr[f]) || 0);
      ax = rd('accelX'); ay = rd('accelY'); az = rd('accelZ');
      gx = rd('gyroX'); gy = rd('gyroY'); gz = rd('gyroZ');
    }
    const tempRaw = -3920; /* deg  25 °C // raw/340 + 36.53 */
    const regs = {};
    const put16 = (a, v) => {
      v = Math.max(-32768, Math.min(32767, v | 0));
      if (v < 0) v += 65536;
      regs[a] = (v >> 8) & 0xFF;
      regs[a + 1] = v & 0xFF;
    };
    put16(0x3B, ax); put16(0x3D, ay); put16(0x3F, az);   /* ACCEL_XOUT..ZOUT */
    put16(0x41, tempRaw);                                 /* TEMP_OUT */
    put16(0x43, gx); put16(0x45, gy); put16(0x47, gz);   /* GYRO_XOUT..ZOUT */
    regs[0x75] = 0x68;                                    /* WHO_AM_I */
    const out = [];
    for (let i = 0; i < qty; i++) out.push(regs[(start + i) & 0xFF] || 0);
    return out;
  }

  /* -------------- DS3231 RTC (0x68) register read emulation --------------
     Serves Wire.requestFrom(0x68, n) starting at the register pointer set
     by a preceding Wire.write(reg). Values come from the placed ds3231
     component's runtime state (time, date, temperature). */
  _ds3231ReadRegs(start, qty) {
    const canvas = window.CircuitCanvas;
    const inst = (canvas && Array.isArray(canvas.components))
      ? canvas.components.find(c => c.type === 'ds3231') : null;
    let hour = 12, minute = 0, second = 0;
    let day = 1, month = 1, year = 26;
    let temp = 25.0;
    if (inst) {
      const rs = inst.runtimeState || {};
      const pr = inst.props || {};
      hour = rs.hour ?? pr.hour ?? 12;
      minute = rs.minute ?? pr.minute ?? 0;
      second = rs.second ?? pr.second ?? 0;
      day = rs.day ?? pr.day ?? 1;
      month = rs.month ?? pr.month ?? 1;
      year = rs.year ?? pr.year ?? 26;
      temp = rs.temperature ?? pr.temperature ?? 25.0;
    }
    const toBCD = (v) => ((Math.floor(v / 10) & 0x0F) << 4) | (Math.floor(v) % 10);
    const tempInt = Math.floor(temp);
    const tempFrac = Math.round((temp - tempInt) * 4); /* 0.25°C steps -> 0..3 */
    const regs = {};
    /* Time & date registers (DS3231 datasheet Table 3) */
    regs[0x00] = toBCD(second) & 0x7F;  /* 0x00 = seconds (bit 7 = CH, 0 = running) */
    regs[0x01] = toBCD(minute);          /* 0x01 = minutes */
    regs[0x02] = toBCD(hour);            /* 0x02 = hours (24h mode) */
    regs[0x03] = 1;                      /* 0x03 = day of week (1-7) */
    regs[0x04] = toBCD(day);             /* 0x04 = date */
    regs[0x05] = toBCD(month);           /* 0x05 = month + century bit */
    regs[0x06] = toBCD(year);            /* 0x06 = year (00-99) */
    /* Alarm 1 registers (0x07-0x0A) // default 0 */
    regs[0x07] = 0; regs[0x08] = 0; regs[0x09] = 0; regs[0x0A] = 0;
    /* Alarm 2 registers (0x0B-0x0D) // default 0 */
    regs[0x0B] = 0; regs[0x0C] = 0; regs[0x0D] = 0;
    /* Control register 0x0E: INTCN=1 (no square wave), default */
    regs[0x0E] = 0x04;
    /* Status register 0x0F */
    regs[0x0F] = 0x00;
    /* Temperature registers 0x11-0x12 (signed 8.2 fixed point) */
    regs[0x11] = tempInt & 0xFF;
    regs[0x12] = (tempFrac & 0x03) << 6;
    const out = [];
    for (let i = 0; i < qty; i++) out.push(regs[(start + i) & 0xFF] || 0);
    return out;
  }

  /* Pausable sketch delay // records start/duration so pause() can freeze it */
  _delayPromise(realMs) {
    this._delayVersion++;
    const entry = {
      duration: Math.max(0, realMs),
      start: Date.now(),
      id: null,
      frozen: false,
      resolve: null,
      reject: null,
    };
    const startTimer = () => {
      entry.id = setTimeout(() => {
        const idx = this._delays.indexOf(entry);
        if (idx !== -1) this._delays.splice(idx, 1);
        if (entry.resolve) entry.resolve();
      }, Math.max(0, entry.duration));
    };
    return new Promise((resolve, reject) => {
      entry.resolve = resolve;
      entry.reject = reject;
      startTimer();
      this._delays.push(entry);
    });
  }

  pause() {
    this.isPaused = true;
    // Freeze any in-flight sketch delay so pause takes effect immediately
    if (typeof window !== 'undefined' && window._tea5767Bus) {
      for (const id of Object.keys(window._tea5767Bus)) {
        try { window._tea5767Bus[id]?.pauseAudio?.(); } catch (e) { }
      }
    }
    this._pauseRadioStream();
    const now = Date.now();
    for (const d of this._delays) {
      if (d.frozen) continue;
      const remaining = Math.max(0, d.duration - (now - d.start));
      clearTimeout(d.id);
      d.frozen = true;
      d.duration = remaining;
    }
    if (typeof window !== 'undefined' && window._dfplayerBus) {
      for (const id of Object.keys(window._dfplayerBus)) {
        try { window._dfplayerBus[id]?.pauseAudio?.(); } catch (e) { }
      }
    }
  }

  resume() {
    this.isPaused = false;
    // Restart any frozen delays with their remaining time
    if (typeof window !== 'undefined' && window._tea5767Bus) {
      for (const id of Object.keys(window._tea5767Bus)) {
        try { window._tea5767Bus[id]?.resumeAudio?.(); } catch (e) { }
      }
    }
    this._resumeRadioStream();
    const now = Date.now();
    for (const d of this._delays) {
      if (!d.frozen) continue;
      d.frozen = false;
      d.start = now;
      d.id = setTimeout(() => {
        const idx = this._delays.indexOf(d);
        if (idx !== -1) this._delays.splice(idx, 1);
        if (d.resolve) d.resolve();
      }, Math.max(0, d.duration));
    }
    if (this._resumeResolve) {
      const r = this._resumeResolve;
      this._resumeResolve = null;
      r();
    }
    if (this._dbgPauseResolve) {
      const dr = this._dbgPauseResolve;
      this._dbgPauseResolve = null;
      dr();
    }
    this._dbgPausedLine = null;
    if (typeof this.onDebugResume === 'function') this.onDebugResume();
    if (typeof window !== 'undefined' && window._dfplayerBus) {
      for (const id of Object.keys(window._dfplayerBus)) {
        try { window._dfplayerBus[id]?.resumeAudio?.(); } catch (e) { }
      }
    }
  }

  /* -------------- INTERACTIVE DEBUGGER CONTROLS -------------- */
  setDebugMode(enabled) {
    this._debugMode = Boolean(enabled);
  }

  setBreakpoints(lines) {
    this._breakpoints = new Set(
      (Array.isArray(lines) ? lines : [])
        .map(n => parseInt(n, 10))
        .filter(n => Number.isFinite(n) && n > 0)
    );
    if (this._breakpoints.size > 0) this._debugMode = true;
  }

  toggleBreakpoint(line) {
    const ln = parseInt(line, 10);
    if (!Number.isFinite(ln) || ln <= 0) return false;
    if (!this._breakpoints) this._breakpoints = new Set();
    let active;
    if (this._breakpoints.has(ln)) {
      this._breakpoints.delete(ln);
      active = false;
    } else {
      this._breakpoints.add(ln);
      this._debugMode = true;
      active = true;
    }
    return active;
  }

  getBreakpoints() {
    return Array.from(this._breakpoints || []).sort((a, b) => a - b);
  }

  clearBreakpoints() {
    if (this._breakpoints) this._breakpoints.clear();
  }

  stepOver() {
    if (!this.isRunning) return false;
    this._dbgStepPending = true;
    this._dbgPausedLine = null;
    this.isPaused = false;
    if (this._dbgPauseResolve) {
      const dr = this._dbgPauseResolve;
      this._dbgPauseResolve = null;
      dr();
      return true;
    }
    if (this._resumeResolve || this._delays?.some(d => d.frozen)) {
      this.resume();
      return true;
    }
    return true;
  }

  continueDebug() {
    this._dbgStepPending = false;
    this.resume();
    if (typeof this.onDebugResume === 'function') this.onDebugResume();
  }

  evaluateWatch(expr, locals = this._dbgLastLocals) {
    const raw = String(expr || '').trim();
    if (!raw) return { ok: false, error: 'Empty expression' };
    try {
      const scope = {
        ...(locals || {}),
        HIGH: 1,
        LOW: 0,
        simTime: this.simTime,
        loopCount: this._loopCount,
        millis: () => this.simTime,
        micros: () => this.simTime * 1000,
        digitalRead: (pin) => (this.pinStates?.[`pin_${pin}`] ? 1 : 0),
        analogRead: (pin) => Number(this.pinStates?.[`pin_${pin}`] || 0),
      };
      const keys = Object.keys(scope).filter(k => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k));
      const vals = keys.map(k => scope[k]);
      const fn = new Function(...keys, `return (${raw});`);
      const value = fn(...vals);
      return { ok: true, value };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  setSpeed(s) {
    const v = parseFloat(s);
    this.speed = Number.isFinite(v) ? Math.min(100, Math.max(0.01, v)) : 1;
  }

  setBoard(board) {
    this.board = ['arduino_uno', 'esp32_devkit_v1', 'esp32_s3', 'esp32_c3', 'esp32_cam', 'arduino_nano', 'stm32f746_disco', 'lpc2148', 'pico2w', 'teensy41', 'intel_8085', 'intel_8051'].includes(board) ? board : 'arduino_uno';
  }

  /* FPS tracking */
  _resetAdaptiveLoopState() {
    this._loopActivityVersion = 0;
    this._observedLoopActivityVersion = 0;
    this._idleLoopIterations = 0;
    this._lastEmittedPinValues = {};
    this._delayVersion = 0;
  }

  _markLoopActivity() {
    this._loopActivityVersion++;
  }

  _getAdaptiveLoopDelay(allowBackoff = true) {
    if (!allowBackoff) {
      this._observedLoopActivityVersion = this._loopActivityVersion;
      this._idleLoopIterations = 0;
      return 0;
    }

    if (this._observedLoopActivityVersion !== this._loopActivityVersion) {
      this._observedLoopActivityVersion = this._loopActivityVersion;
      this._idleLoopIterations = 0;
      return 0;
    }

    this._idleLoopIterations++;
    if (this._idleLoopIterations <= 8) return 0;
    if (this._idleLoopIterations <= 32) return 1;
    if (this._idleLoopIterations <= 128) return 4;
    return 16;
  }

  _tickFps() {
    const now = Date.now();
    const elapsed = now - this._fpsLast;
    if (elapsed > 0) {
      this._fps = Math.round((this._loopCount * 1000) / elapsed);
    }
    this._loopCount = 0;
    this._fpsLast = now;
    if (this.onTick) this.onTick(this.simTime, this._fps);
  }

  /* Friendly error messages */
  _friendlyError(msg, err) {
    if (!msg) msg = 'An unknown error occurred';
    let line = '';
    // Runtime errors carry the compiled-code line in their stack as the first
    // "<anonymous>:N" frame. Syntax errors from `new Function` do not, and the
    // first such frame would instead be the transpiler itself // so skip them.
    if (err && err.stack && !(err instanceof SyntaxError)) {
      const m = String(err.stack).match(/<anonymous>:(\d+)(?::\d+)?/);
      if (m) {
        const n = parseInt(m[1], 10) - 1; // account for the wrapper block offset
        line = ` // line ${n > 0 ? n : 1}`;
      }
    }
    if (err instanceof SyntaxError) return `Syntax error: ${msg}. Check for missing semicolons or braces.`;
    if (err instanceof ReferenceError) {
      const name = msg.match(/([A-Za-z_$][\w$]*)\s+is not defined/);
      return `'${name ? name[1] : 'value'}' is not defined${line}. Did you forget to declare a variable or include a library?`;
    }
    if (err instanceof TypeError) return `Type error${line}: ${msg}. Check for null values or wrong argument types.`;
    if (err instanceof RangeError) return `Range error${line}: ${msg}. Check for values out of allowed range.`;
    if (msg.includes('Missing setup()')) return 'Missing setup() function. Every Arduino sketch needs a setup() function.';
    if (msg.includes('Missing loop()')) return 'Missing loop() function. Every Arduino sketch needs a loop() function.';
    if (msg.includes('Maximum call stack')) return 'Stack overflow: infinite recursion detected. Check your function calls.';
    if (msg.includes('is not defined')) {
      const m = msg.match(/'([^']+)' is not defined/);
      if (m) return `'${m[1]}' is not defined${line}. Did you forget to declare a variable or include a library?`;
    }
    return msg + line;
  }

  sendSerialInput(text) {
    if (typeof text !== 'string') return;
    for (const ch of text) {
      this.serialInputBuffer.push(ch);
    }
    if (typeof this._stm32_onSerialInput === 'function') {
      this._stm32_onSerialInput(text);
    }
    if (this._avrRunner && typeof this._avrRunner.sendSerial === 'function') {
      this._avrRunner.sendSerial(text);
    }
    if (this._esp32Runner && typeof this._esp32Runner.sendSerial === 'function') {
      this._esp32Runner.sendSerial(text);
    }
    // Also feed MicroPython UART instances
    if (this._uartChannels) {
      for (const uId in this._uartChannels) {
        const u = this._uartChannels[uId];
        if (u && Array.isArray(u._rxBuf)) {
          for (const c of text) {
            u._rxBuf.push(c);
          }
          if (u._rxBuf.length > 4096) {
            u._rxBuf.splice(0, u._rxBuf.length - 4096);
          }
        }
      }
    }
    // Also feed active SoftwareSerial instances
    if (this._softSerial) {
      for (const ssId in this._softSerial) {
        const ch = this._softSerial[ssId];
        if (ch && ch.listening !== false && Array.isArray(ch.buf)) {
          for (const c of text) {
            ch.buf.push(c);
          }
          if (ch.buf.length > 4096) {
            ch.buf.splice(0, ch.buf.length - 4096);
          }
        }
      }
    }
    // Never let the input buffer grow without bound
    if (this.serialInputBuffer.length > 4096) {
      this.serialInputBuffer.splice(0, this.serialInputBuffer.length - 4096);
    }
  }

  setPinState(pinKey, value) {
    if (typeof pinKey !== 'string') return;
    this.pinStates[pinKey] = value;
    this._emitPinChange(pinKey, value);
  }

  setPinVoltage(inst, pinId, voltage) {
    if (!inst || !pinId) return;
    this.pinStates[`${inst.id}_${pinId}`] = voltage;
  }

  /* -------------- TONE & AUDIO SYNTHESIS -------------- */
  _initAudio() {
    if (!this._toneCtx) {
      try {
        const AudioCtx = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) ||
                         (typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext));
        if (AudioCtx) {
          this._toneCtx = new AudioCtx();
        }
      } catch (e) {
        console.warn('[ArduSim] Web AudioContext initialization failed:', e);
      }
    }
    if (this._toneCtx && !this._masterGainNode) {
      try {
        this._masterGainNode = this._toneCtx.createGain();
        const initialGain = this.audioMuted ? 0 : Math.max(0, Math.min(1, this.audioVolume));
        if (this._masterGainNode.gain && this._masterGainNode.gain.setValueAtTime) {
          this._masterGainNode.gain.setValueAtTime(initialGain, this._toneCtx.currentTime || 0);
        } else if (this._masterGainNode.gain) {
          this._masterGainNode.gain.value = initialGain;
        }
        if (this._toneCtx.destination) {
          this._masterGainNode.connect(this._toneCtx.destination);
        }
      } catch (e) { }
    }
    this._attachUserGestureUnlock();
  }

  _attachUserGestureUnlock() {
    if (this._userGestureAttached || typeof window === 'undefined' || !window.addEventListener) return;
    this._userGestureAttached = true;
    const unlock = () => {
      this._resumeAudio();
      ['click', 'keydown', 'touchstart', 'pointerdown'].forEach(ev => {
        try { window.removeEventListener(ev, unlock, true); } catch (e) { }
      });
    };
    ['click', 'keydown', 'touchstart', 'pointerdown'].forEach(ev => {
      try { window.addEventListener(ev, unlock, { capture: true, once: true }); } catch (e) { }
    });
  }

  _resumeAudio() {
    this._initAudio();
    if (this._toneCtx && this._toneCtx.state === 'suspended' && typeof this._toneCtx.resume === 'function') {
      this._toneCtx.resume().catch(() => { });
    }
    if (this._radioAudio && this._radioAudio.paused && this._radioAudioActive && !this._radioPaused && !this.isPaused) {
      try {
        const p = this._radioAudio.play();
        if (p && typeof p.catch === 'function') p.catch(() => { });
      } catch (e) { }
    }
  }

  _getEffectiveRadioVolume() {
    if (this.audioMuted) return 0;
    const master = Number.isFinite(Number(this.audioVolume)) ? Number(this.audioVolume) : 0.3;
    const i2sVol = (this._i2sVolume != null ? Number(this._i2sVolume) : 80) / 100;
    return Math.max(0, Math.min(1, master * Math.max(0, Math.min(1, i2sVol))));
  }

  _updateRadioStreamVolume() {
    if (this._radioAudio) {
      try {
        this._radioAudio.volume = this._getEffectiveRadioVolume();
      } catch (e) { }
    }
  }

  _clearRadioStopTimer() {
    if (this._radioStopTimer) {
      clearTimeout(this._radioStopTimer);
      this._radioStopTimer = null;
    }
  }

  _startRadioStream(url) {
    if (!url || typeof window === 'undefined' || typeof Audio !== 'function') return false;
    if (this._radioFailedUrls && this._radioFailedUrls.has(url)) return false;

    this._clearRadioStopTimer();
    this._radioPaused = false;

    if (this._radioAudio && this._radioAudioUrl === url) {
      this._radioAudioActive = true;
      this._updateRadioStreamVolume();
      if (this._radioAudio.paused && !this.isPaused) {
        try {
          const p = this._radioAudio.play();
          if (p && typeof p.catch === 'function') {
            p.catch((err) => {
              if (err && err.name !== 'AbortError' && err.name !== 'NotAllowedError') {
                this._radioFailedUrls.add(url);
                this._stopRadioStream();
              }
            });
          }
        } catch (e) { }
      }
      return true;
    }

    this._stopRadioStream();
    try {
      const audio = new Audio();
      audio.preload = 'none';
      audio.volume = this._getEffectiveRadioVolume();
      audio.src = url;

      this._radioAudio = audio;
      this._radioAudioUrl = url;
      this._radioAudioActive = true;

      audio.addEventListener('error', () => {
        if (this._radioAudio !== audio) return;
        this._radioFailedUrls.add(url);
        this._stopRadioStream();
      });

      if (!this.isPaused) {
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch((err) => {
            if (this._radioAudio !== audio) return;
            if (err && err.name === 'NotAllowedError') {
              this._attachUserGestureUnlock();
              return;
            }
            if (err && err.name !== 'AbortError') {
              this._radioFailedUrls.add(url);
              this._stopRadioStream();
            }
          });
        }
      }
      return true;
    } catch (e) {
      this._radioFailedUrls.add(url);
      this._stopRadioStream();
      return false;
    }
  }

  _scheduleRadioStreamStop(delayMs = 2500) {
    this._clearRadioStopTimer();
    if (!this._radioAudio) return;
    this._radioStopTimer = setTimeout(() => {
      this._radioStopTimer = null;
      this._stopRadioStream();
    }, Math.max(0, Number(delayMs) || 0));
  }

  _pauseRadioStream() {
    this._radioPaused = true;
    if (this._radioAudio && !this._radioAudio.paused) {
      try { this._radioAudio.pause(); } catch (e) { }
    }
  }

  _resumeRadioStream() {
    this._radioPaused = false;
    if (this._radioAudio && this._radioAudioActive && this._radioAudio.paused) {
      this._updateRadioStreamVolume();
      try {
        const p = this._radioAudio.play();
        if (p && typeof p.catch === 'function') p.catch(() => { });
      } catch (e) { }
    }
  }

  _stopRadioStream() {
    this._clearRadioStopTimer();
    this._radioAudioActive = false;
    this._radioPaused = false;
    this._radioAudioUrl = null;
    if (this._radioAudio) {
      const audio = this._radioAudio;
      this._radioAudio = null;
      try { audio.pause(); } catch (e) { }
      try { audio.removeAttribute('src'); audio.load(); } catch (e) { }
    }
  }

  setAudioVolume(vol) {
    vol = Math.max(0, Math.min(1, Number(vol) || 0));
    this.audioVolume = vol;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('ardusim_audio_volume', String(vol));
    } catch (e) { }
    if (this._toneCtx && this._masterGainNode && this._masterGainNode.gain) {
      const target = this.audioMuted ? 0 : vol;
      const now = this._toneCtx.currentTime || 0;
      if (typeof this._masterGainNode.gain.setTargetAtTime === 'function') {
        this._masterGainNode.gain.setTargetAtTime(target, now, 0.015);
      } else {
        this._masterGainNode.gain.value = target;
      }
    }
    this._updateRadioStreamVolume();
    this._emitEvent('audio_volume_change', { volume: vol, muted: this.audioMuted });
  }

  setAudioMuted(muted) {
    this.audioMuted = Boolean(muted);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('ardusim_audio_muted', this.audioMuted ? '1' : '0');
    } catch (e) { }
    if (this._toneCtx && this._masterGainNode && this._masterGainNode.gain) {
      const target = this.audioMuted ? 0 : this.audioVolume;
      const now = this._toneCtx.currentTime || 0;
      if (typeof this._masterGainNode.gain.setTargetAtTime === 'function') {
        this._masterGainNode.gain.setTargetAtTime(target, now, 0.015);
      } else {
        this._masterGainNode.gain.value = target;
      }
    }
    this._updateRadioStreamVolume();
    this._emitEvent('audio_mute_change', { muted: this.audioMuted, volume: this.audioVolume });
  }

  toggleAudioMute() {
    this.setAudioMuted(!this.audioMuted);
    return this.audioMuted;
  }

  isToneActive(pinOrKey) {
    const key = String(pinOrKey).startsWith('pin_') ? String(pinOrKey) : `pin_${pinOrKey}`;
    return !!(this._toneOscillators[key] || this._activeTones[key] || (this._pinFrequencies && this._pinFrequencies[key] > 0));
  }

  getActiveToneFreq(pinOrKey) {
    const key = String(pinOrKey).startsWith('pin_') ? String(pinOrKey) : `pin_${pinOrKey}`;
    return (this._activeTones[key] && this._activeTones[key].freq)
      || (this._toneOscillators[key] && this._toneOscillators[key].freq)
      || (this._pinFrequencies && this._pinFrequencies[key])
      || 0;
  }

  _playI2SAudio(buf, len, opts) {
    this._resumeAudio();
    const ctx = this._toneCtx;
    if (!ctx || !buf || len < 2 || ctx.state !== 'running') return;

    try {
      let byteView;
      if (buf instanceof ArrayBuffer) {
        byteView = new Uint8Array(buf, 0, Math.min(len, buf.byteLength));
      } else if (ArrayBuffer.isView(buf)) {
        byteView = new Uint8Array(buf.buffer, buf.byteOffset, Math.min(len, buf.byteLength));
      } else if (Array.isArray(buf)) {
        byteView = Uint8Array.from(buf.slice(0, len));
      } else {
        return;
      }
      const channels = (opts && opts.channels) || 1;
      const bytesPerSample = channels * 2;
      const sampleCount = Math.floor(byteView.byteLength / bytesPerSample);
      if (sampleCount < 1) return;
      const sampleRate = this._i2sSampleRate || 44100;
      const audioBuffer = ctx.createBuffer(2, sampleCount, sampleRate);
      const left = audioBuffer.getChannelData(0);
      const right = audioBuffer.getChannelData(1);
      const view = new DataView(byteView.buffer, byteView.byteOffset, byteView.byteLength);
      if (channels === 1) {
        for (let i = 0; i < sampleCount; i++) {
          const s = view.getInt16(i * 2, true) / 32768;
          left[i] = s;
          right[i] = s;
        }
      } else {
        for (let i = 0; i < sampleCount; i++) {
          left[i] = view.getInt16(i * bytesPerSample, true) / 32768;
          right[i] = view.getInt16(i * bytesPerSample + 2, true) / 32768;
        }
      }

      const vol = (opts && opts.volume != null) ? opts.volume : 1.0;
      const now = ctx.currentTime;
      if (!this._i2sNextAudioTime || this._i2sNextAudioTime < now) {
        this._i2sNextAudioTime = now + 0.025;
      }
      if (this._i2sNextAudioTime - now > 0.8) return;

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      if (!this._i2sOutputGain) {
        this._i2sOutputGain = ctx.createGain();
        this._i2sOutputGain.gain.value = 0.55;
        this._i2sOutputFilter = ctx.createBiquadFilter();
        this._i2sOutputFilter.type = 'lowpass';
        this._i2sOutputFilter.frequency.value = 12000;
        this._i2sOutputGain.connect(this._i2sOutputFilter);
        if (this._masterGainNode) {
          this._i2sOutputFilter.connect(this._masterGainNode);
        } else {
          this._i2sOutputFilter.connect(ctx.destination);
        }
      }
      this._i2sOutputGain.gain.value = 0.55 * vol;
      source.connect(this._i2sOutputGain);
      source.start(this._i2sNextAudioTime);
      this._i2sNextAudioTime += audioBuffer.duration;
    } catch (e) { }
  }

  _startTone(key, freq) {
    this._initAudio();
    this._resumeAudio();
    if (!this._toneCtx) return;
    this._stopTone(key);
    try {
      const ctx = this._toneCtx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      if (osc.frequency && osc.frequency.setValueAtTime) {
        osc.frequency.setValueAtTime(freq, ctx.currentTime || 0);
      } else if (osc.frequency) {
        osc.frequency.value = freq;
      }

      const now = ctx.currentTime || 0;
      if (gain.gain && gain.gain.setValueAtTime && gain.gain.exponentialRampToValueAtTime) {
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.006);
      } else if (gain.gain) {
        gain.gain.value = 0.12;
      }

      osc.connect(gain);
      if (this._masterGainNode) {
        gain.connect(this._masterGainNode);
      } else if (ctx.destination) {
        gain.connect(ctx.destination);
      }

      if (osc.start) {
        osc.start(now);
      }
      this._toneOscillators[key] = { osc, gain, freq, startTime: now };
      this._activeTones[key] = { freq, startTime: Date.now() };
      this._emitEvent('buzzer_on', { key, freq });
    } catch (e) {
      console.error('[ArduSim] Audio error:', e);
    }
  }

  _stopTone(key) {
    const item = this._toneOscillators[key];
    if (item) {
      try {
        const ctx = this._toneCtx;
        if (ctx && item.gain && item.osc && item.gain.gain && item.gain.gain.setValueAtTime && item.gain.gain.exponentialRampToValueAtTime) {
          const now = ctx.currentTime || 0;
          item.gain.gain.setValueAtTime(Math.max(item.gain.gain.value || 0.12, 0.0001), now);
          item.gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.008);
          if (item.osc.stop) item.osc.stop(now + 0.012);
          setTimeout(() => {
            try {
              if (item.osc && item.osc.disconnect) item.osc.disconnect();
              if (item.gain && item.gain.disconnect) item.gain.disconnect();
            } catch (e) { }
          }, 20);
        } else if (item.osc && item.osc.stop) {
          item.osc.stop();
        }
      } catch (e) { }
      delete this._toneOscillators[key];
    }
    delete this._activeTones[key];
    this._emitEvent('buzzer_off', { key });
  }

  _stopAllTones() {
    if (typeof window !== 'undefined' && window._fmTransmitterBus) {
      for (const id of Object.keys(window._fmTransmitterBus)) {
        try { window._fmTransmitterBus[id]?.stopTx?.(); } catch (e) { }
      }
    }
    this._stopRadioStream();
    if (typeof window !== 'undefined' && window._tea5767Bus) {
      for (const id of Object.keys(window._tea5767Bus)) {
        try { window._tea5767Bus[id]?.stopAudio?.(); } catch (e) { }
      }
    }
    if (this._toneTimers) {
      for (const tKey of Object.keys(this._toneTimers)) {
        try { clearTimeout(this._toneTimers[tKey]); } catch (e) { }
      }
      this._toneTimers = {};
    }
    for (const key of Object.keys(this._toneOscillators)) {
      this._stopTone(key);
    }
    this._toneOscillators = {};
    this._activeTones = {};
    if (typeof window !== 'undefined' && window._dfplayerBus) {
      for (const id of Object.keys(window._dfplayerBus)) {
        try { window._dfplayerBus[id]?.stopAudio?.(); } catch (e) { }
      }
    }
    const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
    if (canvas && Array.isArray(canvas.components)) {
      for (const inst of canvas.components) {
        if (inst && inst.runtimeState && inst.runtimeState._activeToneStarted) {
          inst.runtimeState._activeToneStarted = false;
          inst.runtimeState._activeToneFreq = 0;
        }
      }
    }
  }

  /* -------------- INTERNALS -------------- */
  _serialLog(text, type = 'data') {
    if (type === 'data' && text) this._markLoopActivity();
    if (this.onSerial) this.onSerial(text, type);
  }

  _invokeIsr(fn, edgeTimeMs = null) {
    const prevOverride = this._isrSimTimeOverride;
    if (edgeTimeMs !== null && edgeTimeMs !== undefined) {
      this._isrSimTimeOverride = edgeTimeMs;
    }
    try {
      fn();
    } catch (e) {
      /* ISR errors are silent */
    } finally {
      this._isrSimTimeOverride = prevOverride;
    }
  }

  _flushPendingInterrupts() {
    if (!this._pendingInterrupts || this._pendingInterrupts.length === 0) return;
    while (this._interruptsEnabled && this._pendingInterrupts.length > 0) {
      const item = this._pendingInterrupts.shift();
      if (item && typeof item.fn === 'function') {
        this._invokeIsr(item.fn, item.timeMs);
      }
    }
  }

  /**
   * Compute analytic threshold-crossing edges for a Function Generator channel
   * over the simulation time interval (tStartMs, tEndMs] in ascending order.
   * Returns { edges: [{ timeMs, level }], finalLevel, sig } or null if unsupported.
   */
  _computeFuncGenEdges(inst, channel, tStartMs, tEndMs, threshV, maxEdges = 250) {
    if (!inst || !(tEndMs > tStartMs)) return null;
    const rs = inst.runtimeState || {};
    const props = inst.props || {};
    const P = (field, def) => (rs[field] !== undefined ? rs[field] : (props[field] ?? def));
    const fgBool = (v) => {
      if (typeof v === 'string') {
        const n = v.trim().toLowerCase();
        if (['', '0', 'false', 'off', 'no'].includes(n)) return false;
        if (['1', 'true', 'on', 'yes'].includes(n)) return true;
      }
      return Boolean(v);
    };
    const fgNum = (v, def, min, max) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
    };

    const powered = fgBool(P('powered', 1));
    const en = fgBool(P(`${channel}_en`, 1));
    if (!powered || !en) return null;

    const modMode = P(`${channel}_mod`, 'none');
    if (modMode !== 'none') return null;

    const wave = P(`${channel}_wave`, channel === 'ch1' ? 'sine' : 'square') || 'sine';
    let freq = fgNum(P(`${channel}_freq`), channel === 'ch1' ? 440 : 880, 0, 10000000);
    const amp = fgNum(P(`${channel}_amp`), channel === 'ch1' ? 5.0 : 3.0, 0, 10);
    const offset = fgNum(P(`${channel}_offset`), 0, -5, 5);
    let phaseDeg = fgNum(P(`${channel}_phase`), channel === 'ch1' ? 0 : 90, 0, 360);
    const duty = fgNum(P(`${channel}_duty`), 50, 1, 99) / 100;

    const syncMode = P('ch_sync', 'off');
    if (channel === 'ch2') {
      const ch1Freq = fgNum(P('ch1_freq'), 440, 0, 10000000);
      const ch1Phase = fgNum(P('ch1_phase'), 0, 0, 360);
      if (syncMode === 'freq_track') {
        freq = ch1Freq;
      } else if (syncMode === 'phase_sync') {
        freq = ch1Freq;
        phaseDeg = (ch1Phase + phaseDeg) % 360;
      }
    }
    if (!(freq > 0) || !(amp > 0)) return null;

    const loadMode = P('load_imp', 'highz');
    const loadScale = String(loadMode).toLowerCase().includes('50') ? 0.5 : 1.0;
    const halfAmp = amp / 2.0;
    const yNorm = (threshV / loadScale - offset) / halfAmp;
    const sig = `${wave}|${freq}|${amp}|${offset}|${phaseDeg}|${duty}|${loadScale}|${threshV}`;

    const effPhase = phaseDeg / 360.0;
    const t0 = tStartMs / 1000.0;
    const t1 = tEndMs / 1000.0;
    const normTau = (tau) => ((tau % 1.0) + 1.0) % 1.0;

    // Crossings within one normalized cycle tau in [0, 1)
    let risingTau = null;
    let fallingTau = null;
    let isHighAt = null;

    if (wave === 'square' || wave === 'pulse') {
      if (yNorm > -1.0 && yNorm <= 1.0) {
        risingTau = 0.0;
        fallingTau = duty;
        isHighAt = (tau) => tau < duty;
      } else {
        return { edges: [], finalLevel: yNorm <= -1.0 ? 1 : 0, sig };
      }
    } else if (wave === 'sine') {
      if (yNorm > -1.0 && yNorm < 1.0) {
        const alpha = Math.asin(yNorm) / (2.0 * Math.PI);
        risingTau = normTau(alpha);
        fallingTau = normTau(0.5 - alpha);
        isHighAt = (tau) => Math.sin(2.0 * Math.PI * tau) >= yNorm;
      } else {
        return { edges: [], finalLevel: yNorm <= -1.0 ? 1 : 0, sig };
      }
    } else if (wave === 'triangle') {
      if (yNorm > -1.0 && yNorm < 1.0) {
        risingTau = ((yNorm + 1.0) / 2.0) * duty;
        fallingTau = duty + ((1.0 - yNorm) / 2.0) * (1.0 - duty);
        isHighAt = (tau) => {
          const val = tau < duty ? -1.0 + 2.0 * (tau / duty) : 1.0 - 2.0 * ((tau - duty) / (1.0 - duty));
          return val >= yNorm;
        };
      } else {
        return { edges: [], finalLevel: yNorm <= -1.0 ? 1 : 0, sig };
      }
    } else if (wave === 'sawtooth') {
      if (yNorm > -1.0 && yNorm < 1.0) {
        risingTau = (yNorm + 1.0) / 2.0;
        fallingTau = 0.0;
        isHighAt = (tau) => (2.0 * tau - 1.0) >= yNorm;
      } else {
        return { edges: [], finalLevel: yNorm <= -1.0 ? 1 : 0, sig };
      }
    } else if (wave === 'ramp_down') {
      if (yNorm > -1.0 && yNorm < 1.0) {
        risingTau = 0.0;
        fallingTau = (1.0 - yNorm) / 2.0;
        isHighAt = (tau) => (1.0 - 2.0 * tau) >= yNorm;
      } else {
        return { edges: [], finalLevel: yNorm <= -1.0 ? 1 : 0, sig };
      }
    } else {
      return null;
    }

    const kStart = Math.floor(t0 * freq + effPhase) - 1;
    const kEnd = Math.ceil(t1 * freq + effPhase) + 1;
    const finalLevel = isHighAt(normTau(t1 * freq + effPhase)) ? 1 : 0;

    // Guard against huge edge counts (e.g. MHz wave during delay(1000))
    const estimatedCycles = kEnd - kStart;
    if (estimatedCycles * 2 > maxEdges * 4) {
      return { edges: [], finalLevel, sig, skipped: true };
    }

    const edges = [];
    for (let k = kStart; k <= kEnd; k++) {
      const tRise = ((k + risingTau - effPhase) / freq) * 1000.0;
      if (tRise > tStartMs + 1e-9 && tRise <= tEndMs + 1e-9) {
        edges.push({ timeMs: Math.min(tEndMs, tRise), level: 1 });
      }
      const tFall = ((k + fallingTau - effPhase) / freq) * 1000.0;
      if (tFall > tStartMs + 1e-9 && tFall <= tEndMs + 1e-9) {
        edges.push({ timeMs: Math.min(tEndMs, tFall), level: 0 });
      }
      if (edges.length >= maxEdges) break;
    }
    return { edges, finalLevel, sig };
  }

  /**
   * Scan any Function Generator channels wired to INPUT pins with active
   * attachInterrupt() handlers and fire their exact rising/falling edges
   * chronologically over (tStartMs, tEndMs].
   * Returns a Set of pinKeys (e.g. 'pin_17') managed by the edge scheduler.
   */
  _pumpExternalEdges(tStartMs, tEndMs) {
    if (this._pumpingEdges) return this._managedEdgePins || new Set();
    const managedPins = new Set();
    if (!this.isRunning || !this._interrupts) return managedPins;
    const irqPins = Object.keys(this._interrupts);
    if (irqPins.length === 0) return managedPins;

    const canvas = (typeof window !== 'undefined') ? window.CircuitCanvas : null;
    if (!canvas || !Array.isArray(canvas.components) || !canvas.engine?.pinToNet) return managedPins;

    const compById = new Map(canvas.components.map(c => [c.id, c]));
    const boardInsts = canvas.components.filter(c => {
      const s = typeof canvas._getSimForInst === 'function' ? canvas._getSimForInst(c) : null;
      return s === this;
    });
    if (boardInsts.length === 0) return managedPins;

    this._pumpingEdges = true;
    try {
      if (!this._fgEdgeState) this._fgEdgeState = {};
      const scheduled = [];
      const finalLevels = [];

      for (const board of boardInsts) {
        const is3v3 = (
          board.type === 'esp32_devkit_v1' || board.type === 'esp32_s3' ||
          board.type === 'esp32_c3' || board.type === 'esp32_cam' ||
          board.type === 'stm32f746_disco' || board.type === 'lpc2148' ||
          board.type === 'pico2w' || board.type === 'teensy41'
        );
        const threshV = (is3v3 ? 3.3 : 5.0) / 2.0;

        for (const [pinKey, net] of canvas.engine.pinToNet) {
          if (!pinKey.startsWith(board.id + ':')) continue;
          const pinId = pinKey.slice(board.id.length + 1);
          const pinNum = typeof canvas._pinToNumber === 'function' ? canvas._pinToNumber(pinId) : null;
          if (pinNum == null || !this._interrupts[pinNum]) continue;
          const key = `pin_${pinNum}`;
          const mode = this.pinModes?.[key];
          if (mode !== 'INPUT' && mode !== 'INPUT_PULLUP' && mode !== 'INPUT_PULLDOWN') continue;

          let fgInst = null;
          let fgChannel = null;
          for (const p of (net.pins ? net.pins.values() : [])) {
            if (p.pinId !== 'ch1_out' && p.pinId !== 'ch2_out') continue;
            const comp = compById.get(p.instId);
            if (comp && comp.type === 'func_gen') {
              fgInst = comp;
              fgChannel = p.pinId === 'ch2_out' ? 'ch2' : 'ch1';
              break;
            }
          }
          if (!fgInst) continue;

          const stateKey = `${fgInst.id}:${fgChannel}:${pinNum}`;
          const prevState = this._fgEdgeState[stateKey];
          const scanStart = (prevState && Number.isFinite(prevState.lastMs) && tEndMs >= prevState.lastMs)
            ? prevState.lastMs
            : tStartMs;
          if (!(tEndMs > scanStart)) {
            managedPins.add(key);
            continue;
          }

          const res = this._computeFuncGenEdges(fgInst, fgChannel, scanStart, tEndMs, threshV);
          if (!res) continue;

          managedPins.add(key);
          const prevSig = prevState?.sig;
          if (prevSig && prevSig !== res.sig) {
            // Parameters changed mid-run: reset watermark to avoid burst of bogus edges
            this._fgEdgeState[stateKey] = { lastMs: tEndMs, sig: res.sig };
            finalLevels.push({ key, pinNum, level: res.finalLevel });
            continue;
          }
          this._fgEdgeState[stateKey] = { lastMs: tEndMs, sig: res.sig };
          for (const e of res.edges) {
            scheduled.push({ timeMs: e.timeMs, pinNum, key, level: e.level });
          }
          finalLevels.push({ key, pinNum, level: res.finalLevel });
        }
      }

      this._managedEdgePins = managedPins;

      if (scheduled.length > 0) {
        scheduled.sort((a, b) => (a.timeMs - b.timeMs) || (a.pinNum - b.pinNum));
        for (const e of scheduled) {
          this.pinStates[e.key] = e.level;
          this._emitPinChange(e.key, e.level, e.timeMs);
        }
      }
      for (const f of finalLevels) {
        if (this.pinStates[f.key] !== f.level) {
          this.pinStates[f.key] = f.level;
          this._prevPinValues[f.key] = f.level;
        }
      }
      return managedPins;
    } finally {
      this._pumpingEdges = false;
    }
  }

  _emitPinChange(key, val, edgeTimeMs = null) {
    // Reset tight-iter counter whenever a pin changes (means the sketch is doing work)
    this._iterSinceDelay = 0;
    if (!Object.is(this._lastEmittedPinValues[key], val)) {
      this._lastEmittedPinValues[key] = val;
      this._markLoopActivity();
    }
    if (this.onPinChange) this.onPinChange(key, val);
    if (typeof this._stm32_onPinChange === 'function') {
      this._stm32_onPinChange(key, val);
    }
    // Fire registered interrupts when pin state matches the trigger mode
    if (key.startsWith('pin_') && this._interrupts) {
      const pin = parseInt(key.slice(4));
      const irq = this._interrupts[pin];
      if (irq) {
        const prev = this._prevPinValues[key] !== undefined ? this._prevPinValues[key] : 0;
        const next = val;
        let shouldFire = false;
        if (irq.mode === 'CHANGE') {
          shouldFire = prev !== next;
        } else if (irq.mode === 'FALLING') {
          shouldFire = prev !== 0 && next === 0;
        } else if (irq.mode === 'RISING') {
          shouldFire = prev === 0 && next !== 0;
        }
        if (shouldFire) {
          if (this._interruptsEnabled === false) {
            if (!this._pendingInterrupts) this._pendingInterrupts = [];
            if (this._pendingInterrupts.length < 256) {
              this._pendingInterrupts.push({
                fn: irq.fn,
                timeMs: edgeTimeMs !== null ? edgeTimeMs : this.simTime,
              });
            }
          } else {
            this._invokeIsr(irq.fn, edgeTimeMs);
          }
        }
      }
    }
    this._prevPinValues[key] = val;
  }

  _emitError(msg) {
    if (this.onError) this.onError(msg);
  }

  _emitEvent(type, data) {
    this._markLoopActivity();
    if (this.onEvent) this.onEvent(type, data);
  }

  _emitWebPage(resp) {
    if (this.onWebPage) this.onWebPage(resp);
  }

  _emitWebNavigate(path) {
    if (this.onWebNavigate) this.onWebNavigate(path);
  }

  _onInteractiveInputChanged(inst, field, val) {
    if (this._hasActiveWebSocketClient && this._hasActiveWebSocketClient()) return;
    if (this._web && typeof this._web._triggerRoute === 'function') {
      if (this._webRefreshDebounce) clearTimeout(this._webRefreshDebounce);
      this._webRefreshDebounce = setTimeout(() => {
        if (this._web && typeof this._web._triggerRoute === 'function') {
          const app = window.App;
          const wb = app && app.webBrowser;
          const url = (wb && wb._lastUrl) || '/';
          this._web._triggerRoute(url);
        }
      }, 80);
    }
  }

  /* Get human-readable pin name */
  static pinLabel(key) {
    if (!key.startsWith('pin_')) return key;
    const n = parseInt(key.replace('pin_', ''));
    if (n === 14) return 'A0';
    if (n === 15) return 'A1';
    if (n === 16) return 'A2';
    if (n === 17) return 'A3';
    if (n === 18) return 'A4';
    if (n === 19) return 'A5';
    return `D${n}`;
  }

  getPinVoltage(inst, pinId) {
    if (!window.CircuitCanvas) return 0;

    // Forced logic level from the properties-panel input tag
    const forcedSelf = inst.props && inst.props.forcedInputs;
    if (forcedSelf && forcedSelf[pinId] !== undefined) return forcedSelf[pinId] ? 5 : 0;

    // 1. Try Arduino/ESP32 board pin lookup
    if (typeof window.CircuitCanvas._getConnectedPinNum === 'function') {
      const pinNum = window.CircuitCanvas._getConnectedPinNum(inst.id, pinId);
      if (pinNum !== null) return (this._dacVoltages && this._dacVoltages[`pin_${pinNum}`] !== undefined) ? this._dacVoltages[`pin_${pinNum}`] : (this.pinStates[`pin_${pinNum}`] || 0);
    }

    // 2. Try direct pinStates lookup
    const directVal = this.pinStates[`${inst.id}_${pinId}`];
    if (directVal !== undefined) return directVal;

    // 3. Engine net lookup — the electrical engine solves one voltage per
    //    net, so both ends of a wire always agree regardless of which pin
    //    the reader starts from (fixes vantage-point asymmetry).
    const engine = window.CircuitCanvas && window.CircuitCanvas.engine;
    if (engine && engine._solved && typeof engine.getNetForPin === 'function') {
      const net = engine.getNetForPin(inst.id, pinId);
      if (net) {
        if (net.sources.length > 0) {
          return net.sources.reduce((best, s) => (s.voltage > best.voltage ? s : best), net.sources[0]).voltage;
        }
        return net.voltage;
      }
    }

    // 4. Walk the wire graph — through breadboard internal nodes — to a source
    //    (fallback for engineless test stubs / pins the engine did not index)
    const IC_OUT = {
      ic_555: ['OUT'],
      ic_74hc00: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc04: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
      ic_74hc08: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc32: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc595: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QHn'],
      ic_74hc138: ['Y0', 'Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6', 'Y7'],
      ic_74hc245: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'],
      ic_74hc74: ['Q1', 'Q1n', 'Q2', 'Q2n'],
      ic_74hc165: ['Q7', 'Q7n'],
      ic_74hc193: ['Q0', 'Q1', 'Q2', 'Q3', 'TCU', 'TCD'],
      ic_74hc47: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
      ic_74hc148: ['A0', 'A1', 'A2', 'GS', 'EO'],
      ic_74hc02: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc86: ['Y1', 'Y2', 'Y3', 'Y4'],
      ic_74hc139: ['Y0_1', 'Y1_1', 'Y2_1', 'Y3_1', 'Y0_2', 'Y1_2', 'Y2_2', 'Y3_2'],
      ic_74hc153: ['Y1', 'Y2'],
      ic_74hc164: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'],
      ic_74hc4017: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'Q59'],
      lm741: ['OUT'],
      lm358: ['1OUT', '2OUT'],
      lm393: ['1OUT', '2OUT'],
      lm324: ['1OUT', '2OUT', '3OUT', '4OUT'],
      cd4066: ['SIG1B', 'SIG2B', 'SIG3B', 'SIG4B'],
      ic_74hc14: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
      ic_74hc283: ['S1', 'S2', 'S3', 'S4', 'C4'],
      ic_74hc85: ['QA_GT_B', 'QA_EQ_B', 'QA_LT_B'],
      ic_74hc151: ['Y', 'W'],
      ic_74hc76: ['1Q', '1Qn', '2Q', '2Qn'],
      ic_8255: ['PA0','PA1','PA2','PA3','PA4','PA5','PA6','PA7',
                'PB0','PB1','PB2','PB3','PB4','PB5','PB6','PB7',
                'PC0','PC1','PC2','PC3','PC4','PC5','PC6','PC7'],
      ic_dac0808: ['IOUT'],
      ic_adc0804: ['DB0', 'DB1', 'DB2', 'DB3', 'DB4', 'DB5', 'DB6', 'DB7', 'INTR'],
      ic_mcp3008: ['DOUT'],
      ic_mcp4725: ['VOUT'],
    };
    const bbGroupOf = (pid) => {
      if (typeof window._breadboardGetGroup === 'function') {
        const g = window._breadboardGetGroup(pid);
        if (g) return g;
      }
      const railMatch = /^(rp|rn|bp|bn)\d*$/.exec(pid || '');
      if (railMatch) return { rp: 'rail_tp', rn: 'rail_tn', bp: 'rail_bp', bn: 'rail_bn' }[railMatch[1]];
      const m = /^([ul])([tb])(\d+)$/.exec(pid || '');
      if (m) return m[1] + m[3];
      const middle = /^([ul])m[123](\d+)$/.exec(pid || '');
      return middle ? middle[1] + middle[2] : null;
    };
    const canvas = window.CircuitCanvas;
    const visited = new Set();
    const resolve = (id, pid) => {
      const key = `${id}:${pid}`;
      if (visited.has(key)) return null;
      visited.add(key);
      const wires = (canvas.wires || []).filter(w =>
        (w.from.instId === id && w.from.pinId === pid) ||
        (w.to.instId === id && w.to.pinId === pid));
      for (const w of wires) {
        const far = (w.from.instId === id && w.from.pinId === pid) ? w.to : w.from;
        const other = (canvas.components || []).find(c => c.id === far.instId);
        if (!other) continue;

        // Forced logic level on the far component's pin (panel input tag)
        const forcedFar = other.props && other.props.forcedInputs;
        if (forcedFar && forcedFar[far.pinId] !== undefined) return forcedFar[far.pinId] ? 5 : 0;

        // Breadboard: hop to every hole on the same internal node
        if (other.type === 'breadboard' || other.type === 'breadboard_small') {
          const g = bbGroupOf(far.pinId);
          if (g) {
            const def = (window.ArduinoComponents?.COMPONENT_DEFS || {})[other.type];
            for (const p of (def?.pins || [])) {
              if (bbGroupOf(p.id) !== g) continue;
              const v = resolve(other.id, p.id);
              if (v !== null) return v;
            }
          }
          continue;
        }

        // Function Generator output
        if (other.type === 'func_gen') {
          const rs = other.runtimeState || {};
          if (far.pinId === 'ch1_out') return rs.ch1_voltage || 0;
          if (far.pinId === 'ch2_out') return rs.ch2_voltage || 0;
        }
        // TEA5767 FM Radio analog audio output
        if (other.type === 'tea5767') {
          const rs = other.runtimeState || {};
          if (far.pinId === 'L_OUT') return rs.lOut || 0;
          if (far.pinId === 'R_OUT') return rs.rOut || 0;
        }
        // DFPlayer Mini DAC audio output
        if (other.type === 'dfplayer_mini') {
          const rs = other.runtimeState || {};
          if (far.pinId === 'dac_l') return rs.dacL || 0;
          if (far.pinId === 'dac_r') return rs.dacR || 0;
        }
        // Power rails / battery / board power & ground pins
        if (other.type === 'power_5v') return 5;
        if (other.type === 'power_gnd') return 0;
        if (far.pinId === 'GND' || far.pinId === 'GND1' || far.pinId === 'GND2' || far.pinId === 'GND3' || far.pinId === 'GND4' || far.pinId === 'GND5' || far.pinId === 'GND6' || far.pinId === 'GND7' || far.pinId === 'GND_D' || far.pinId === 'AGND') return 0;
        if (far.pinId === '3V3' || far.pinId === '3.3V' || far.pinId === 'V33') return 3.3;
        if (far.pinId === '5V' || far.pinId === 'VIN' || far.pinId === 'VBUS' || far.pinId === 'VSYS') return 5;
        if (far.pinId === 'VCC' && (other.type === 'arduino_uno' || other.type === 'arduino_nano' || other.type === 'esp32_devkit_v1' || other.type === 'esp32_s3' || other.type === 'esp32_c3' || other.type === 'esp32_cam' || other.type === 'pico2w' || other.type === 'teensy41' || other.type === 'stm32f746_disco' || other.type === 'lpc2148' || other.type === 'intel_8085' || other.type === 'intel_8051')) {
          return (other.type === 'arduino_uno' || other.type === 'arduino_nano' || other.type === 'intel_8085' || other.type === 'intel_8051') ? 5 : 3.3;
        }
        if (other.type === 'power_5v') return 5;
        if (other.type === 'power_gnd') return 0;
        // Logic input tag acting as a wired source
        if (other.type === 'logic_level_in') return (other.props && other.props.level) ? 5 : 0;
        if (other.type === 'battery') {
          if (far.pinId === 'neg') return 0;
          return Number(other.runtimeState?.voltage ?? other.props?.voltage ?? 3.7);
        }
        // Resistors and inductors pass the far-side voltage through
        if (other.type === 'resistor' || other.type === 'inductor') {
          const v = resolve(other.id, far.pinId === 'p1' ? 'p2' : 'p1');
          if (v !== null) return v;
          continue;
        }
        // Push button: follow the closed contact pair
        if (other.type === 'push_button') {
          const pressed = !!(other.runtimeState && other.runtimeState.pressed);
          const pairMap = { p1: 'p2', p2: 'p1', p3: 'p4', p4: 'p3' };
          const next = pressed
            ? ((far.pinId === 'p1' || far.pinId === 'p2') ? 'p3' : 'p1')
            : pairMap[far.pinId];
          if (next) {
            const v = resolve(other.id, next);
            if (v !== null) return v;
          }
          continue;
        }
        // IC output pins
        if (other.type === 'ic_555') {
          const rs = other.runtimeState || {};
          if (far.pinId === 'OUT') {
            const raw = rs.OUT != null ? rs.OUT : (rs.outHigh ? 255 : 0);
            return raw > 1 ? (raw / 255) * 5.0 : raw > 0 ? 5.0 : 0;
          }
          if (far.pinId === 'TRIG' || far.pinId === 'THR') {
            return rs.capVoltage != null ? rs.capVoltage : ((rs._capVoltage || 0) * 5.0);
          }
          if (far.pinId === 'CV') {
            return 3.33;
          }
          if (far.pinId === 'DIS') {
            return rs.outHigh ? 5.0 : 0.0;
          }
        }
        if (other.type === 'capacitor') {
          if (far.pinId === 'neg') return 0;
          if (other.runtimeState && other.runtimeState.voltage != null) {
            return other.runtimeState.voltage;
          }
        }
        if (IC_OUT[other.type] && IC_OUT[other.type].includes(far.pinId)) {
          if (other.type === 'lm741' || other.type === 'ic_dac0808' || other.type === 'ic_mcp4725') {
            return other.runtimeState ? (other.runtimeState.vOut || 0) : 0;
          }
          if (other.type === 'lm358' || other.type === 'lm324') {
            return other.runtimeState ? (other.runtimeState[far.pinId] || 0) : 0;
          }
          const raw = other.runtimeState && other.runtimeState[far.pinId] != null
            ? other.runtimeState[far.pinId] : 0;
          return raw > 1 ? (raw / 255) * 5.0 : raw > 0 ? 5.0 : 0;
        }
        // Potentiometer wiper
        if (other.type === 'potentiometer' && far.pinId === 'wiper') {
          return (other.runtimeState && other.runtimeState.wiper != null) ? (other.runtimeState.wiper / 1023) * 5.0 : 0;
        }
        // Op-amp output
        if (other.type === 'lm741' && far.pinId === 'OUT') {
          return other.runtimeState ? (other.runtimeState.vOut || 0) : 0;
        }
        // Probe pass-through — return voltage sampled at probe tip
        if (other.type === 'probe' || other.type.startsWith('osc_probe_') ||
            other.type.startsWith('dso_probe_') || other.type.startsWith('la_probe_')) {
          // never read back the origin probe's own (stale) sample
          if (other.id !== inst.id) return other.runtimeState ? (other.runtimeState.voltage || 0) : 0;
          continue;
        }
        // Another DSO reading from a source
        if (other.type === 'dso_4ch') return 0;
        // Board pin: output latched by the sketch / input state in pinStates
        if (typeof canvas._getConnectedPinNum === 'function') {
          const num = canvas._getConnectedPinNum(far.instId, far.pinId);
          if (num !== null) return (this._dacVoltages && this._dacVoltages[`pin_${num}`] !== undefined) ? this._dacVoltages[`pin_${num}`] : (this.pinStates[`pin_${num}`] || 0);
        }
      }
      return null;
    };
    const found = resolve(inst.id, pinId);
    return found !== null ? found : 0;
  }


}

/* ---------------------------- EXAMPLE SKETCHES --------------- */
/* -----------------------------------------------------------
   EXAMPLE CIRCUITS // serialized project data loaded on the canvas
   when an example is opened. Matches the pins of each example code.
   ----------------------------------------------------------- */
/* Examples are now loaded from the examples/ folder as individual JSON files. */

/* Export */
window.ArduinoSimulator = ArduinoSimulator;
window.ArduinoSim = new ArduinoSimulator();
window.EXAMPLE_SKETCHES = [];
window.loadExamplesFromFiles = async function () {
  // 1. Try the Node server API (gives fresh results during local dev)
  try {
    const apiRes = await fetch('/api/examples?ts=' + Date.now());
    if (apiRes.ok) {
      const data = await apiRes.json();
      if (Array.isArray(data.examples) && data.examples.length > 0) {
        window.EXAMPLE_SKETCHES = data.examples;
        console.log('[ArduSim] Loaded ' + data.examples.length + ' examples from server');
        return;
      }
    }
  } catch (e) { /* static hosting -- no server API */ }

  // 2. Use bundled examples (generated by build-examples.bat / examples-data.js)
  if (Array.isArray(window.EXAMPLE_SKETCHES) && window.EXAMPLE_SKETCHES.length > 0) {
    console.log('[ArduSim] Loaded ' + window.EXAMPLE_SKETCHES.length + ' examples from bundle');
    return;
  }

  // 3. Fallback: fetch individual JSON files (no cache-busting so browsers can cache)
  const files = [
    '555_timer_astable_led_blinker', '555_timer_monostable', '7408_test_with_logic_analyzer', '7447_test', '74hc00_quad_nand', '74hc02_quad_nor',
    '74hc04_hex_inverter', '74hc08_quad_and', '74hc138_3to8_decoder', '74hc139_dual_2to4_decoder', '74hc148_8to3_priority_encoder', '74hc14_hex_schmitt_inverter',
    '74hc151_8to1_multiplexer', '74hc164_8bit_sipo_shift_register', '74hc165_8bit_piso_shift_register', '74hc193_4bit_up_down_counter', '74hc245_octal_bus_transceiver', '74hc283_4bit_adder',
    '74hc32_quad_or', '74hc4017_decade_counter', '74hc595_shift_register', '74hc74_dual_d_flip_flop', '74hc85_4bit_comparator', '74hc86_quad_xor',
    '74hc_595_shift_resister', '8051_1khz_squarewave', '8051_adc0804_voltmeter', '8051_addition', '8051_all_led_on', '8051_array_maximum',
    '8051_copy_block', '8051_dac0808_sine_wave', '8051_dac0808_square_wave', '8051_dac0808_triangular_waveform_generator', '8051_dac0808_waveform', '8051_logical_and_operation',
    '8051_logical_not_complement_operation', '8051_logical_or_operation', '8051_logical_xor_operation', '8051_port_control', '8085_16bit_multiplication', '8085_2s_complement',
    '8085_8bit_addition', '8085_all_led_on', '8085_bitwise_and', '8085_block_data_transfer', '8085_data_exchange', '8085_exchange_memory',
    '8085_fibonacci', '8085_load_add', '8085_load_copy', '8085_sorting_ascending', '8085_sorting_descending', '8255_ppi_8085_bus',
    '8255_ppi_led_demo', 'acs712_current_sensor', 'add_2_number', 'arduino_ethernet_web_server', 'arduino_mcp3008_spi_adc', 'arduino_mcp4725_i2c_dac',
    'battery_in_series', 'battery_led', 'battery_percentage_esp32', 'bh1750_light_sensor', 'bjt_transistor_characteristics_experiment', 'blink',
    'bluetooth_serial_bridge', 'button_input', 'buzzer_melody', 'can_bus_bidirectional', 'ccs811_air_quality_sensor', 'cd4066_quad_bilateral_switch',
    'coap_client', 'coap_dip_switch_to_8_led', 'coap_simple_server', 'continuous_rotation_servo_control_by_pot', 'counter', 'dht11_temperature_humidity',
    'dip_switch_and_led_array', 'dip_switch_binary', 'ds3231_rtc_clock', 'ds3231_rtc_clock_2', 'ds3231_rtc_clock_sync_with_ntp', 'dual_core_mqtt',
    'esp32_blink', 'esp32_bmp280_weather_monitor', 'esp32_cam_webserver', 'esp32_deep_sleep_timer', 'esp32_dual_core_blink', 'esp32_fade',
    'esp32_fm_transmitter_and_tea5767_receiver', 'esp32_freertos_queue', 'esp32_gpio_control', 'esp32_gpio_control_dashboard', 'esp32_hub75_matrixpaneli2s_dma', 'esp32_i2s_local_radio_player',
    'esp32_i2s_online_radio_player', 'esp32_i2s_online_radio_player_2', 'esp32_mqtt_pub_sub', 'esp32_ntp_clock_lcd', 'esp32_preferences_settings', 'esp32_sd_songs_player',
    'esp32_server', 'esp32_tea5767_indian_fm_radio', 'esp32_web_server', 'esp32_websocket_server', 'esp_now_dip_switch_to_8_led', 'esp_now_sender_with_receiver',
    'espnow_led_control', 'espnow_receiver', 'espnow_sender', 'ethernet_test_teensy', 'fade_led_pwm', 'flex_sensor_bending_measurement',
    'full_wave_bridge_rectifier', 'gas_detection_and_notify', 'gps_neo_6m_8m_tracker', 'gps_nmea_serial_monitor', 'gsm_4g_http', 'gsm_mqtt_pub_sub',
    'gsm_sms', 'gsm_ussd', 'half_wave_rectifier', 'hall_magnetic_sensor', 'hc05_bluetooth_led', 'hc_05_bluetooth_led_control2',
    'hc_05_bluetooth_led_control3', 'http_slider_pwm_led', 'hx711_load_cell_with_lcd_display', 'i8051_c_blink', 'i8051_c_timer0_isr', 'ili9341',
    'ina219_solar_tracker', 'intel_8051_blink', 'intel_8051_counter', 'intel_8051_multiply_2_numbers', 'intel_8051_multiply_from_memory', 'intel_8051_serial_hello',
    'intel_8051_timer0_interrupt', 'intel_8085_blink', 'intel_8085_counter', 'intel_8085_serial_hello', 'interrupts_test', 'interrupts_test copy',
    'inverting_amplifier', 'ir_dfplayer_remote', 'ir_obstacle_sensor_led_alert', 'ir_remote_decode', 'ir_remote_decoder', 'ir_remote_lcd',
    'jk_flip_flop_test', 'joystick_led', 'keypad_interfacing', 'l298n_dc_motor', 'lcd', 'lcd_hello_world',
    'lcd_i2c', 'lcd_i2c_display_20x4', 'lcd_print_remotely', 'ldr_lamp', 'led_array_blink_pattern', 'led_control_using_w5500',
    'li_ion_battery_led', 'line_follower_car', 'lm35_temperature', 'lm35_temperature_sensor', 'logic_analyzer_test', 'lora_sender_receiver',
    'lora_weather_station_sensor_tx_receiver_display', 'lpc2148_all_leds', 'lpc2148_binary_counter', 'lpc2148_blink', 'lpc2148_button', 'lpc2148_dac_sine',
    'lpc2148_i2c_mpu6050', 'lpc2148_pot_adc', 'lpc2148_pwm_servo', 'lpc2148_rtc_clock', 'lpc2148_serial_echo', 'lpc2148_serial_hello',
    'lpc2148_serial_print', 'lpc2148_spi_max7219', 'lpc2148_timer0_led', 'lpc2148_uart1_echo', 'math_operations', 'max30100_oximeter_sensor',
    'max30102_oximeter_sensor', 'max7219', 'morse', 'morse_code_using_serial_data', 'mpu6050_accelerometer', 'mpu6050_accelerometer_2',
    'mpu9250_9dof_compass', 'mq135_air_quality_sensor', 'mq2_gas_sensor', 'mq3_alcohol_sensor', 'mq7_co_gas_sensor', 'mqtt_led_control',
    'multi_colour_led_blink', 'multiplexer_using_74153', 'nano_blink', 'nano_pushbutton_led', 'nano_pwm', 'neopixel_8x8_matrix_rainbow_2',
    'neopixel_8x8_matrix_rainbow_3', 'neopixel_8x8_matrix_rainbow_4', 'neopixel_color_cycle', 'neopixel_strip_chase', 'neopixel_strip_color_pattern', 'network_topology_demo',
    'not_gate_test', 'ntc_thermistor_dc_motor', 'oled_ssd1306', 'onewire_ds18b20_temperature', 'opamp_741_non_inverting', 'opamp_741_unity_gain',
    'pico2w_blink', 'pico2w_button', 'pico2w_counter', 'pico2w_fade', 'pico2w_serial_hello', 'pico2w_wifi_scan',
    'pico_2_w_analog_read', 'pico_2_w_rgb_led', 'pico_8led', 'pico_micropython_blink', 'pico_micropython_uart', 'pico_micropython_wifi',
    'pir_alarm', 'plc_analog_tank_level', 'plc_ctu_event_counter', 'plc_motor_latch_seal_in', 'plc_series_interlock', 'plc_simple_output_control',
    'plc_st_traffic_controller', 'plc_tof_delayed_off', 'plc_ton_delayed_start', 'potentiometer', 'print_binary_data', 'pulse_heartbeat_sensor',
    'r_2r_ladder_dac', 'rainbow_rgb', 'read_rfid_card_raw_data', 'register_based_arduino_code2', 'register_based_arduino_code_1', 'register_based_blink_arduino',
    'relay_control', 'remote_control_leds', 'remote_servo_control', 'rfid_inventory_tracker', 'rgb_matrix_demo', 'rotary_encoder_counter',
    'rotary_encoder_servo', 'seg7_counter', 'serial_peek', 'serial_peek_2', 'serial_plotter', 'serial_plotter_sine_and_triangle',
    'servo_continuous_spin', 'servo_sweep', 'shift_resister_circuit', 'simplebme280_altimeter_on_lcd', 'simplebme280_altitude', 'simplebme280_basic',
    'sound_clap_switch_ky037', 'ssr_8ch_chaser', 'stepper_motor', 'stm32f746_blink', 'stm32f746_button', 'stm32f746_dac_waveform',
    'stm32f746_ethernet_web_server', 'stm32f746_exti_interrupt', 'stm32f746_hal_led_blink', 'stm32f746_i2c_mpu6050', 'stm32f746_lcd', 'stm32f746_pot_led',
    'stm32f746_register_uart', 'stm32f746_rtc_rng', 'stm32f746_touch_gui', 'stm32f746_uart_rx_echo', 'subcircuit_npn_driver_and_divider', 'subcircuit_r2r_dac_waveform',
    'sw420_vibration_alarm', 'tb6600_stepper', 'tb6600_stepper_motor', 'tcs34725_rgb_color_sensor', 'tds_water_quality_sensor', 'teensy41_benchmark',
    'teensy41_blink', 'teensy41_button', 'teensy41_ethernet_web_server', 'teensy41_fade_pot', 'teensy41_sd_datalogger', 'tm1637_clock',
    'traffic_light', 'transistor_characteristics_experiment', 'ttp223_capacitive_touch', 'two_lcd', 'u8g2_oled_example', 'uart_communication',
    'ultrasonic_distance_pulsein', 'vl53l0x_proximity_sensor', 'water_flow', 'weather_station_multi', 'weather_station_simple', 'weather_station_tft',
    'wifi_bssid', 'wifi_scan', 'zigbee_8_led_control', 'zigbee_led_control', 'zigbee_sensor_network'
  ];

  const sketches = [];
  for (const name of files) {
    try {
      const res = await fetch('Examples/' + name + '.json');
      if (res.ok) {
        sketches.push(await res.json());
      } else {
        console.warn('[ArduSim] Example HTTP ' + res.status + ': ' + name);
      }
    } catch (e) { console.warn('[ArduSim] Failed to load example: ' + name, e); }
  }
  console.log('[ArduSim] Loaded ' + sketches.length + '/' + files.length + ' examples');
  window.EXAMPLE_SKETCHES = sketches;
};
