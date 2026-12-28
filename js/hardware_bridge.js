/* -------------------------------------------------------
   hardware_bridge.js — WebSerial Hardware Bridge &
   Board / Library Export Metadata for ArduSim
   ------------------------------------------------------- */

'use strict';

(function () {
  const BOARD_EXPORT_SPECS = {
    arduino_uno: {
      name: 'Arduino Uno (ATmega328P)',
      fqbn: 'arduino:avr:uno',
      pioPlatform: 'atmelavr',
      pioBoard: 'uno',
      pioEnv: 'uno',
      framework: 'arduino',
      voltage: '5V',
      defaultBaud: 9600,
    },
    arduino_nano: {
      name: 'Arduino Nano (ATmega328P)',
      fqbn: 'arduino:avr:nano:cpu=atmega328',
      pioPlatform: 'atmelavr',
      pioBoard: 'nanoatmega328',
      pioEnv: 'nanoatmega328',
      framework: 'arduino',
      voltage: '5V',
      defaultBaud: 9600,
    },
    esp32_devkit_v1: {
      name: 'ESP32 DevKit v1',
      fqbn: 'esp32:esp32:esp32',
      pioPlatform: 'espressif32',
      pioBoard: 'esp32doit-devkit-v1',
      pioEnv: 'esp32doit-devkit-v1',
      framework: 'arduino',
      voltage: '3.3V',
      defaultBaud: 115200,
    },
    esp32_s3: {
      name: 'ESP32-S3 DevKitC-1',
      fqbn: 'esp32:esp32:esp32s3',
      pioPlatform: 'espressif32',
      pioBoard: 'esp32-s3-devkitc-1',
      pioEnv: 'esp32-s3-devkitc-1',
      framework: 'arduino',
      voltage: '3.3V',
      defaultBaud: 115200,
    },
    esp32_c3: {
      name: 'ESP32-C3 SuperMini / DevKit',
      fqbn: 'esp32:esp32:esp32c3',
      pioPlatform: 'espressif32',
      pioBoard: 'esp32-c3-devkitm-1',
      pioEnv: 'esp32-c3-devkitm-1',
      framework: 'arduino',
      voltage: '3.3V',
      defaultBaud: 115200,
    },
    esp32_cam: {
      name: 'AI-Thinker ESP32-CAM',
      fqbn: 'esp32:esp32:esp32cam',
      pioPlatform: 'espressif32',
      pioBoard: 'esp32cam',
      pioEnv: 'esp32cam',
      framework: 'arduino',
      voltage: '3.3V',
      defaultBaud: 115200,
    },
    pico2w: {
      name: 'Raspberry Pi Pico / Pico W',
      fqbn: 'rp2040:rp2040:rpipico',
      pioPlatform: 'raspberrypi',
      pioBoard: 'pico',
      pioEnv: 'pico',
      framework: 'arduino',
      voltage: '3.3V',
      defaultBaud: 115200,
    },
    teensy41: {
      name: 'Teensy 4.1 (NXP i.MXRT1062)',
      fqbn: 'teensy:avr:teensy41',
      pioPlatform: 'teensy',
      pioBoard: 'teensy41',
      pioEnv: 'teensy41',
      framework: 'arduino',
      voltage: '3.3V',
      defaultBaud: 115200,
    },
    stm32f746_disco: {
      name: 'STM32F746G-DISCO',
      fqbn: 'STMicroelectronics:stm32:Disco',
      pioPlatform: 'ststm32',
      pioBoard: 'disco_f746ng',
      pioEnv: 'disco_f746ng',
      framework: 'arduino',
      voltage: '3.3V',
      defaultBaud: 115200,
    },
    industrial_plc: {
      name: 'Ardu-PLC 328 (ATmega328P Industrial)',
      fqbn: 'arduino:avr:uno',
      pioPlatform: 'atmelavr',
      pioBoard: 'uno',
      pioEnv: 'ardu_plc',
      framework: 'arduino',
      voltage: '24V/5V',
      defaultBaud: 9600,
    },
  };

  const INCLUDE_LIBRARY_MAP = {
    'liquidcrystal.h': { libManager: 'LiquidCrystal', pio: 'arduino-libraries/LiquidCrystal' },
    'liquidcrystal_i2c.h': { libManager: 'LiquidCrystal I2C', pio: 'marcoschwartz/LiquidCrystal_I2C' },
    'servo.h': { libManager: 'Servo', pio: 'arduino-libraries/Servo' },
    'dht.h': { libManager: 'DHT sensor library', pio: 'adafruit/DHT sensor library' },
    'adafruit_ssd1306.h': { libManager: 'Adafruit SSD1306', pio: 'adafruit/Adafruit SSD1306' },
    'adafruit_gfx.h': { libManager: 'Adafruit GFX Library', pio: 'adafruit/Adafruit GFX Library' },
    'adafruit_neopixel.h': { libManager: 'Adafruit NeoPixel', pio: 'adafruit/Adafruit NeoPixel' },
    'fastled.h': { libManager: 'FastLED', pio: 'fastled/FastLED' },
    'pubsubclient.h': { libManager: 'PubSubClient', pio: 'knolleary/PubSubClient' },
    'irremote.h': { libManager: 'IRremote', pio: 'z3t0/IRremote' },
    'keypad.h': { libManager: 'Keypad', pio: 'chris--a/Keypad' },
    'accelstepper.h': { libManager: 'AccelStepper', pio: 'waspinator/AccelStepper' },
    'stepper.h': { libManager: 'Stepper', pio: 'arduino-libraries/Stepper' },
    'adafruit_mpu6050.h': { libManager: 'Adafruit MPU6050', pio: 'adafruit/Adafruit MPU6050' },
    'adafruit_bmp280.h': { libManager: 'Adafruit BMP280 Library', pio: 'adafruit/Adafruit BMP280 Library' },
    'onewire.h': { libManager: 'OneWire', pio: 'paulstoffregen/OneWire' },
    'dallastemperature.h': { libManager: 'DallasTemperature', pio: 'milesburton/DallasTemperature' },
    'tm1637display.h': { libManager: 'TM1637', pio: 'avishorp/TM1637' },
    'arduinojson.h': { libManager: 'ArduinoJson', pio: 'bblanchon/ArduinoJson' },
    'max30100_pulseoximeter.h': { libManager: 'MAX30100lib', pio: 'oxullo/MAX30100lib' },
    'max30105.h': { libManager: 'SparkFun MAX3010x Pulse and Proximity Sensor Library', pio: 'sparkfun/SparkFun MAX3010x Pulse and Proximity Sensor Library' },
    'adafruit_ccs811.h': { libManager: 'Adafruit CCS811 Library', pio: 'adafruit/Adafruit CCS811 Library' },
    'adafruit_ina219.h': { libManager: 'Adafruit INA219', pio: 'adafruit/Adafruit INA219' },
  };

  const COMPANION_BRIDGE_SKETCH = `// ArduSim Real Hardware WebSerial Bridge Sketch
// Upload to Arduino Uno / Nano / ESP32 via Arduino IDE, then click "Connect USB" in ArduSim!
// Protocol:
//   Device -> ArduSim: @PIN:D13=1  or  @PIN:A0=512  (or JSON: {"pins":{"D2":1,"A0":512}})
//   ArduSim -> Device: @SET:D13=1  or  @PWM:D9=128

unsigned long lastSyncMs = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.println("ArduSim Hardware Bridge Ready");
}

void handleCommand(String cmd) {
  cmd.trim();
  if (cmd.startsWith("@SET:")) {
    int eq = cmd.indexOf('=');
    if (eq > 5) {
      int pin = cmd.substring(cmd.startsWith("@SET:D") ? 6 : 5, eq).toInt();
      int val = cmd.substring(eq + 1).toInt();
      pinMode(pin, OUTPUT);
      digitalWrite(pin, val ? HIGH : LOW);
    }
  } else if (cmd.startsWith("@PWM:")) {
    int eq = cmd.indexOf('=');
    if (eq > 5) {
      int pin = cmd.substring(cmd.startsWith("@PWM:D") ? 6 : 5, eq).toInt();
      int val = constrain(cmd.substring(eq + 1).toInt(), 0, 255);
      pinMode(pin, OUTPUT);
      analogWrite(pin, val);
    }
  }
}

void loop() {
  while (Serial.available()) {
    String line = Serial.readStringUntil('\\n');
    if (line.length() > 0) handleCommand(line);
  }
  if (millis() - lastSyncMs >= 100) {
    lastSyncMs = millis();
    Serial.print("{\\"pins\\":{\\"A0\\":");
    Serial.print(analogRead(A0));
    Serial.print(",\\"D2\\":");
    Serial.print(digitalRead(2));
    Serial.print(",\\"D13\\":");
    Serial.print(digitalRead(LED_BUILTIN));
    Serial.println("}}");
  }
}
`;

  class HardwareBridge {
    constructor() {
      this.port = null;
      this.reader = null;
      this.writer = null;
      this.isConnected = false;
      this.baudRate = 115200;
      this.mode = 'serial'; // 'serial' | 'pin-sync' | 'firmata'
      this.rxBytes = 0;
      this.txBytes = 0;
      this.portInfo = null;
      this.lastPinFrame = null;
      this.firmataVersion = null;
      this._firmataDigitalPorts = new Uint8Array(16);
      this._firmataBuf = [];
      this._rawRxQueue = [];
      this._rawRxWaiters = [];
      this._flashing = false;
      this._rxLineBuf = '';
      this._closing = false;
      this._decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;
      this._encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
      this._listeners = new Set();
    }

    static isSupported() {
      return typeof navigator !== 'undefined' && !!navigator.serial && typeof navigator.serial.requestPort === 'function';
    }

    static getBoardSpec(boardType) {
      return BOARD_EXPORT_SPECS[boardType] || BOARD_EXPORT_SPECS.arduino_uno;
    }

    static detectLibraries(files) {
      const detected = new Map();
      const contents = Object.values(files || {});
      for (const raw of contents) {
        if (typeof raw !== 'string') continue;
        const re = /^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm;
        let m;
        while ((m = re.exec(raw))) {
          const header = m[1].trim();
          const key = header.toLowerCase();
          if (INCLUDE_LIBRARY_MAP[key]) {
            detected.set(key, { header, ...INCLUDE_LIBRARY_MAP[key] });
          }
        }
      }
      return Array.from(detected.values());
    }

    static detectSerialBaud(files, fallback = 115200) {
      for (const raw of Object.values(files || {})) {
        if (typeof raw !== 'string') continue;
        const m = /Serial\.begin\s*\(\s*(\d+)\s*\)/.exec(raw);
        if (m) {
          const b = parseInt(m[1], 10);
          if (Number.isFinite(b) && b > 0) return b;
        }
      }
      return fallback;
    }

    static getCompanionSketch() {
      return COMPANION_BRIDGE_SKETCH;
    }

    static parseIntelHex(hexText) {
      if (typeof hexText !== 'string' || !hexText.trim()) {
        throw new Error('Empty Intel HEX input');
      }
      const bytesByAddr = new Map();
      let extAddr = 0;
      let sawEof = false;
      const lines = hexText.split(/\r?\n/);
      for (let lineNo = 0; lineNo < lines.length; lineNo++) {
        const line = lines[lineNo].trim();
        if (!line) continue;
        if (!line.startsWith(':')) {
          throw new Error(`Invalid Intel HEX record at line ${lineNo + 1}`);
        }
        const hex = line.slice(1);
        if (hex.length < 10 || hex.length % 2 !== 0) {
          throw new Error(`Malformed Intel HEX length at line ${lineNo + 1}`);
        }
        const len = parseInt(hex.slice(0, 2), 16);
        const addr = parseInt(hex.slice(2, 6), 16);
        const type = parseInt(hex.slice(6, 8), 16);
        if (hex.length !== 10 + len * 2) {
          throw new Error(`Byte count mismatch at line ${lineNo + 1}`);
        }
        let sum = len + ((addr >> 8) & 0xff) + (addr & 0xff) + type;
        const data = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          const b = parseInt(hex.slice(8 + i * 2, 10 + i * 2), 16);
          data[i] = b;
          sum += b;
        }
        const checksum = parseInt(hex.slice(8 + len * 2, 10 + len * 2), 16);
        if (((sum + checksum) & 0xff) !== 0) {
          throw new Error(`Intel HEX checksum failed at line ${lineNo + 1}`);
        }
        if (type === 0x00) {
          for (let i = 0; i < len; i++) {
            bytesByAddr.set(extAddr + addr + i, data[i]);
          }
        } else if (type === 0x01) {
          sawEof = true;
          break;
        } else if (type === 0x02 && len === 2) {
          extAddr = ((data[0] << 8) | data[1]) << 4;
        } else if (type === 0x04 && len === 2) {
          extAddr = ((data[0] << 8) | data[1]) << 16;
        }
      }
      if (!sawEof && bytesByAddr.size === 0) {
        throw new Error('No Intel HEX data records found');
      }
      const addrs = Array.from(bytesByAddr.keys()).sort((a, b) => a - b);
      const minAddr = addrs.length ? addrs[0] : 0;
      const maxAddr = addrs.length ? addrs[addrs.length - 1] : 0;
      const pageSize = 128; // ATmega328P flash page size
      const pages = [];
      const firstPage = Math.floor(minAddr / pageSize) * pageSize;
      const lastPage = Math.floor(maxAddr / pageSize) * pageSize;
      for (let base = firstPage; base <= lastPage; base += pageSize) {
        let hasData = false;
        const pageData = new Uint8Array(pageSize).fill(0xff);
        for (let off = 0; off < pageSize; off++) {
          if (bytesByAddr.has(base + off)) {
            pageData[off] = bytesByAddr.get(base + off);
            hasData = true;
          }
        }
        if (hasData) pages.push({ address: base, data: pageData });
      }
      return {
        totalBytes: bytesByAddr.size,
        minAddr,
        maxAddr,
        pageSize,
        pages,
      };
    }

    onChange(fn) {
      if (typeof fn === 'function') this._listeners.add(fn);
      return () => this._listeners.delete(fn);
    }

    _emitChange() {
      for (const fn of this._listeners) {
        try { fn(this.getStatus()); } catch (_) { /* ignore listener errors */ }
      }
    }

    getStatus() {
      return {
        supported: HardwareBridge.isSupported(),
        isConnected: this.isConnected,
        baudRate: this.baudRate,
        mode: this.mode,
        rxBytes: this.rxBytes,
        txBytes: this.txBytes,
        portInfo: this.portInfo,
      };
    }

    setMode(mode) {
      this.mode = (mode === 'pin-sync' || mode === 'firmata') ? mode : 'serial';
      this._firmataBuf = [];
      this._emitChange();
      if (this.mode === 'firmata' && this.isConnected) {
        this.initFirmata().catch(() => {});
      }
      return this.mode;
    }

    async writeBytes(bytes) {
      if (!this.isConnected || !this.writer) return false;
      const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (!arr.length) return false;
      await this.writer.write(arr);
      this.txBytes += arr.length;
      this._emitChange();
      return true;
    }

    async initFirmata() {
      // Query firmware + enable analog channels 0..5 + digital ports 0..2
      const cmds = [0xF0, 0x79, 0xF7];
      for (let ch = 0; ch < 6; ch++) cmds.push(0xC0 | ch, 1);
      for (let port = 0; port < 3; port++) cmds.push(0xD0 | port, 1);
      return this.writeBytes(cmds);
    }

    async setPinModeFirmata(pinNum, pinMode) {
      const p = Number(pinNum) & 0x7F;
      const modeMap = { INPUT: 0, OUTPUT: 1, ANALOG: 2, PWM: 3, SERVO: 4, INPUT_PULLUP: 11 };
      const code = typeof pinMode === 'number' ? pinMode : (modeMap[String(pinMode).toUpperCase()] ?? 1);
      return this.writeBytes([0xF4, p, code & 0x7F]);
    }

    async connect(opts = {}) {
      if (!HardwareBridge.isSupported() && !opts.port) {
        throw new Error('WebSerial API is not supported in this browser. Use Chrome, Edge, or Opera over HTTPS/localhost.');
      }
      if (this.isConnected) await this.disconnect();

      const baudRate = Number(opts.baudRate) || this.baudRate || 115200;
      this.baudRate = baudRate;
      const serialApi = opts.serialApi || navigator.serial;
      const port = opts.port || await serialApi.requestPort({});
      await port.open({ baudRate });

      this.port = port;
      this.isConnected = true;
      this._closing = false;
      this.rxBytes = 0;
      this.txBytes = 0;
      this._rxLineBuf = '';
      this.portInfo = typeof port.getInfo === 'function' ? port.getInfo() : {};

      if (port.writable && typeof port.writable.getWriter === 'function') {
        this.writer = port.writable.getWriter();
      }
      this._emitChange();
      this._startReadLoop();
      return this.getStatus();
    }

    async disconnect() {
      this._closing = true;
      try {
        if (this.reader) {
          await this.reader.cancel().catch(() => {});
          try { this.reader.releaseLock(); } catch (_) {}
          this.reader = null;
        }
      } finally {
        try {
          if (this.writer) {
            try { this.writer.releaseLock(); } catch (_) {}
            this.writer = null;
          }
        } finally {
          const p = this.port;
          this.port = null;
          this.isConnected = false;
          if (p && typeof p.close === 'function') {
            await p.close().catch(() => {});
          }
          this._emitChange();
        }
      }
    }

    async resetBoard() {
      if (!this.port || typeof this.port.setSignals !== 'function') return false;
      await this.port.setSignals({ dataTerminalReady: false, requestToSend: true });
      await new Promise(r => setTimeout(r, 80));
      await this.port.setSignals({ dataTerminalReady: true, requestToSend: false });
      return true;
    }

    async send(text) {
      if (!this.isConnected || !this.writer) return false;
      const payload = String(text ?? '');
      if (!payload) return false;
      const bytes = this._encoder ? this._encoder.encode(payload) : Uint8Array.from(Array.from(payload, c => c.charCodeAt(0) & 0xff));
      await this.writer.write(bytes);
      this.txBytes += bytes.length;
      this._emitChange();
      return true;
    }

    async sendPinCommand(pinId, value) {
      const valNum = Number(value) || 0;
      if (this.mode === 'firmata') {
        const pinNum = this._resolvePinNumber(pinId);
        if (pinNum == null) return false;
        if (valNum > 1) {
          const v = Math.min(255, Math.max(0, Math.round(valNum)));
          await this.setPinModeFirmata(pinNum, 'PWM');
          if (pinNum <= 15) {
            return this.writeBytes([0xE0 | (pinNum & 0x0F), v & 0x7F, (v >> 7) & 0x7F]);
          }
          return this.writeBytes([0xF0, 0x6F, pinNum & 0x7F, v & 0x7F, (v >> 7) & 0x7F, 0xF7]);
        }
        const port = (pinNum >> 3) & 0x0F;
        const bit = pinNum & 0x07;
        if (valNum) this._firmataDigitalPorts[port] |= (1 << bit);
        else this._firmataDigitalPorts[port] &= ~(1 << bit);
        const portVal = this._firmataDigitalPorts[port];
        await this.setPinModeFirmata(pinNum, 'OUTPUT');
        return this.writeBytes([0x90 | port, portVal & 0x7F, (portVal >> 7) & 0x7F]);
      }
      const cmd = valNum > 1
        ? `@PWM:${pinId}=${Math.min(255, Math.max(0, Math.round(valNum)))}\n`
        : `@SET:${pinId}=${valNum ? 1 : 0}\n`;
      return this.send(cmd);
    }

    _resolvePinNumber(pinId) {
      const canvas = typeof window !== 'undefined' ? (window.App?.canvas || window.CircuitCanvas) : null;
      let pinNum = canvas && typeof canvas._pinToNumber === 'function' ? canvas._pinToNumber(pinId) : null;
      if (pinNum == null || Number.isNaN(pinNum)) {
        if (/^A(\d+)$/i.test(String(pinId))) pinNum = 14 + parseInt(RegExp.$1, 10);
        else {
          const parsed = parseInt(String(pinId).replace(/[^0-9]/g, ''), 10);
          pinNum = Number.isNaN(parsed) ? null : parsed;
        }
      }
      return pinNum;
    }

    async _readExactBytes(count, timeoutMs = 1000) {
      const deadline = Date.now() + timeoutMs;
      while (this._rawRxQueue.length < count) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          throw new Error(`Timed out waiting for ${count} byte(s) from bootloader`);
        }
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            const idx = this._rawRxWaiters.indexOf(onData);
            if (idx >= 0) this._rawRxWaiters.splice(idx, 1);
            reject(new Error(`Timed out waiting for ${count} byte(s) from bootloader`));
          }, remaining);
          const onData = () => {
            clearTimeout(timer);
            resolve();
          };
          this._rawRxWaiters.push(onData);
        });
      }
      return new Uint8Array(this._rawRxQueue.splice(0, count));
    }

    async _stkCmd(payload, respExtraBytes = 0, timeoutMs = 800) {
      this._rawRxQueue.length = 0;
      await this.writeBytes([...payload, 0x20]); // Sync_CRC_EOP
      const hdr = await this._readExactBytes(2 + respExtraBytes, timeoutMs);
      if (hdr[0] !== 0x14 || hdr[hdr.length - 1] !== 0x10) {
        throw new Error(`STK500 protocol error (got 0x${hdr[0].toString(16)}..0x${hdr[hdr.length - 1].toString(16)})`);
      }
      return hdr.slice(1, hdr.length - 1);
    }

    async flashHex(hexText, onProgress = null) {
      if (!this.isConnected || !this.writer) {
        throw new Error('Connect a USB Arduino board before flashing');
      }
      const parsed = HardwareBridge.parseIntelHex(hexText);
      if (!parsed.pages.length) {
        throw new Error('Intel HEX file has no programmable pages');
      }
      this._flashing = true;
      this._rawRxQueue.length = 0;
      try {
        if (onProgress) onProgress({ stage: 'sync', pct: 5, message: 'Resetting board into Optiboot...' });
        await this.resetBoard();
        await new Promise(r => setTimeout(r, 150));

        // Sync with STK500v1 bootloader (retry up to 5 times)
        let synced = false;
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            await this._stkCmd([0x30], 0, 350); // STK_GET_SYNC
            synced = true;
            break;
          } catch (_) {
            await new Promise(r => setTimeout(r, 60));
          }
        }
        if (!synced) throw new Error('Failed to sync with STK500v1 bootloader');

        await this._stkCmd([0x50], 0); // STK_ENTER_PROGMODE
        const total = parsed.pages.length;
        for (let i = 0; i < total; i++) {
          const page = parsed.pages[i];
          const wordAddr = page.address >> 1;
          await this._stkCmd([0x55, wordAddr & 0xff, (wordAddr >> 8) & 0xff], 0); // STK_LOAD_ADDRESS
          const len = page.data.length;
          await this._stkCmd([0x64, (len >> 8) & 0xff, len & 0xff, 0x46, ...page.data], 0, 1500); // STK_PROG_PAGE ('F' flash)
          if (onProgress) {
            const pct = Math.round(10 + ((i + 1) / total) * 85);
            onProgress({ stage: 'program', pct, page: i + 1, totalPages: total, message: `Flashing page ${i + 1}/${total}...` });
          }
        }
        await this._stkCmd([0x51], 0); // STK_LEAVE_PROGMODE
        if (onProgress) onProgress({ stage: 'done', pct: 100, message: `Flashed ${parsed.totalBytes} bytes (${total} pages)` });
        return { ok: true, totalBytes: parsed.totalBytes, pages: total };
      } finally {
        this._flashing = false;
        this._rawRxWaiters.length = 0;
      }
    }

    async _startReadLoop() {
      const port = this.port;
      if (!port || !port.readable || typeof port.readable.getReader !== 'function') return;
      try {
        this.reader = port.readable.getReader();
        while (this.port === port && !this._closing) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value && value.length) {
            this.rxBytes += value.length;
            if (this._flashing) {
              for (let i = 0; i < value.length; i++) this._rawRxQueue.push(value[i]);
              while (this._rawRxWaiters.length > 0) {
                const w = this._rawRxWaiters.shift();
                w();
              }
              this._emitChange();
              continue;
            }
            if (this.mode === 'firmata') {
              this._parseFirmataBytes(value);
              this._emitChange();
              continue;
            }
            const text = this._decoder
              ? this._decoder.decode(value, { stream: true })
              : String.fromCharCode(...value);
            this._handleIncomingChunk(text);
          }
        }
      } catch (err) {
        if (!this._closing) {
          window.App?.serial?.log?.(`[USB WebSerial] Read error: ${err.message || err}`, 'warning');
        }
      } finally {
        if (!this._closing && this.isConnected) {
          await this.disconnect().catch(() => {});
        }
      }
    }

    _handleIncomingChunk(chunk) {
      if (!chunk) return;
      const app = typeof window !== 'undefined' ? window.App : null;
      app?.serial?.receive?.(chunk, 'data', { serialBaud: this.baudRate });
      this._rxLineBuf += chunk;
      const lines = this._rxLineBuf.split(/\r?\n/);
      this._rxLineBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (this.mode === 'pin-sync') {
          this._parsePinTelemetryLine(trimmed);
        }
        // Forward numeric serial lines to Plotter (even in serial mode!)
        if (!trimmed.startsWith('{') && !trimmed.startsWith('@PIN:')) {
          app?.plotter?.addSerial?.(trimmed);
        }
      }
      this._emitChange();
    }

    _parseFirmataBytes(bytes) {
      const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
      const canvas = typeof window !== 'undefined' ? (window.App?.canvas || window.CircuitCanvas) : null;
      let changed = false;

      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i] & 0xff;
        if (this._firmataBuf.length > 0 && this._firmataBuf[0] === 0xF0) {
          this._firmataBuf.push(b);
          if (b === 0xF7) {
            if (this._firmataBuf[1] === 0x79 && this._firmataBuf.length >= 5) {
              const major = this._firmataBuf[2];
              const minor = this._firmataBuf[3];
              const chars = [];
              for (let k = 4; k + 1 < this._firmataBuf.length - 1; k += 2) {
                const ch = (this._firmataBuf[k] & 0x7F) | ((this._firmataBuf[k + 1] & 0x7F) << 7);
                if (ch) chars.push(String.fromCharCode(ch));
              }
              this.firmataVersion = `${major}.${minor} (${chars.join('')})`;
              window.App?.serial?.log?.(`[Firmata] Connected: v${this.firmataVersion}`, 'success');
            }
            this._firmataBuf.length = 0;
          }
          continue;
        }

        if (b & 0x80) {
          this._firmataBuf = [b];
          continue;
        }

        if (this._firmataBuf.length === 0) continue;
        this._firmataBuf.push(b);
        const cmd = this._firmataBuf[0] & 0xF0;
        const ch = this._firmataBuf[0] & 0x0F;

        if (this._firmataBuf.length === 3) {
          const val14 = (this._firmataBuf[1] & 0x7F) | ((this._firmataBuf[2] & 0x7F) << 7);
          if (cmd === 0xE0 && sim?.pinStates) {
            sim.pinStates[`pin_${14 + ch}`] = val14;
            changed = true;
          } else if (cmd === 0x90 && sim?.pinStates) {
            this._firmataDigitalPorts[ch] = val14 & 0xFF;
            for (let bit = 0; bit < 8; bit++) {
              const pinNum = ch * 8 + bit;
              sim.pinStates[`pin_${pinNum}`] = (val14 >> bit) & 1;
            }
            changed = true;
          } else if (this._firmataBuf[0] === 0xF9) {
            this.firmataVersion = `${this._firmataBuf[1]}.${this._firmataBuf[2]}`;
          }
          this._firmataBuf.length = 0;
        }
      }

      if (changed) {
        canvas?.updateSimState?.(sim.pinStates);
      }
      return changed;
    }

    _parsePinTelemetryLine(line) {
      let pinMap = null;
      if (line.startsWith('{')) {
        try {
          const obj = JSON.parse(line);
          if (obj && obj.pins && typeof obj.pins === 'object') {
            pinMap = obj.pins;
          }
        } catch (_) { /* ignore partial/non-json */ }
      } else if (line.startsWith('@PIN:')) {
        pinMap = {};
        const body = line.slice(5);
        for (const pair of body.split(',')) {
          const [rawK, rawV] = pair.split('=');
          if (rawK && rawV !== undefined) {
            pinMap[rawK.trim()] = Number(rawV.trim());
          }
        }
      }
      if (!pinMap) return false;

      this.lastPinFrame = pinMap;
      const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
      const canvas = typeof window !== 'undefined' ? (window.App?.canvas || window.CircuitCanvas) : null;
      if (sim && sim.pinStates) {
        for (const [pinId, rawVal] of Object.entries(pinMap)) {
          let pinNum = canvas && typeof canvas._pinToNumber === 'function' ? canvas._pinToNumber(pinId) : null;
          if (pinNum == null || Number.isNaN(pinNum)) {
            if (/^A(\d+)$/i.test(pinId)) pinNum = 14 + parseInt(RegExp.$1, 10);
            else {
              const parsed = parseInt(String(pinId).replace(/[^0-9]/g, ''), 10);
              pinNum = Number.isNaN(parsed) ? null : parsed;
            }
          }
          if (pinNum != null) {
            sim.pinStates[`pin_${pinNum}`] = Number(rawVal) || 0;
          }
        }
        canvas?.updateSimState?.(sim.pinStates);
      }
      return true;
    }
  }

  window.HardwareBridgeClass = HardwareBridge;
  window.HardwareBridge = new HardwareBridge();
})();
