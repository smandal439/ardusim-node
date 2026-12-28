# ArduSim — Online Arduino & Embedded Circuit Simulator

<div align="center">
  <h3>⚡ Real-time Arduino C++, MicroPython, ARM7/STM32, 8085/8051 & PLC execution, 190+ interactive components, AI Copilot, ERC/heatmap, oscilloscope & logic analyzer — all in the browser.</h3>
</div>

---

## ✨ Key Features

### 🖥️ Professional Code Editor & AI Copilot
- **Monaco Editor Integration**: VS Code-grade editing with custom Monarch syntax highlighting for Arduino C++, MicroPython, ARM7/STM32 C, Intel 8085/8051 assembly, and PLC Structured Text.
- **Hex Code Tab (8085 / 8051)**: Inspect generated machine code and hex output directly alongside assembly/C source for Intel 8085 and 8051 targets.
- **IntelliSense & Real-Time Diagnostics**: Autocomplete with documentation for Arduino core APIs, libraries, and snippets, plus live syntax validation and error markers.
- **Command Palette (`Ctrl+K`)**: Instant keyboard launcher for components, built-in examples, layout presets, and simulator actions.
- **ArduSim AI Assistant (`Ctrl+I`)**: Built-in AI Circuit Copilot supporting **Puter** (free zero-config default), **OpenAI / Compatible**, **Google Gemini**, and **Ollama** (local). Generate full Prompt-to-Circuit layouts + code or ask for debugging and explanation help.

### ⚡ Execution Engine, Nonlinear Solver & 85 Library Plugins
- **In-Browser C++ Transpiler & Runtime**: Converts Arduino sketches to asynchronous JavaScript on the fly with `(char)` cast handling (`_toChar`), `nullptr`, `strlen`/`snprintf`/`Serial.printf`, integer division (`_idiv`), infinite-loop protection, and adaptive idle scanning.
- **Nonlinear Electrical & Transient Solver (`js/electrical.js`)**: Simulates resistor/capacitor/inductor networks, transformers, 1N4007 diodes, RS804 bridge rectifiers, BJTs, MOSFETs, JFETs, op-amps (`LM741`, `LM358`, `LM324`, `LM393`), and analog switches (`CD4066`).
- **13 Supported Boards**:
  - `Arduino Uno R3`, `Arduino Nano R3`, `Teensy 4.1`
  - `ESP32 DevKit V1`, `ESP32-S3 DevKitC`, `ESP32-C3 SuperMini`, `ESP32-CAM (AI-Thinker)`
  - `STM32F746G-DISCO` (HAL & registers, LTDC TFT/touch, FatFs MicroSD, RMII Ethernet)
  - `LPC2148 SmartX Board` (`<LPC214x.h>` ARM7 register simulation: IO/FIO, PINSEL, ADC0, DACR/AOUT+DSO, UART0/1, Timer0/1, PWM1–6, SPI0, I2C0, VIC `__irq`, RTC, WDT, PLL/VPBDIV)
  - `Raspberry Pi Pico 2 W` (C++ & `MicroPython`)
  - `Intel 8085` (ASM) & `Intel 8051` (ASM & C)
  - `Ardu-PLC 328` (Ladder Logic, Structured Text & HMI)
- **85 Library Plugins (`js/libraries/`)**:
  - **Networking & IoT**: `WiFi`, `ESPmDNS`, `PubSubClient` (MQTT via local `MQTT_BROKER` or live EMQX/HiveMQ WebSocket with MQTTX session topic logging), `HTTPClient` (with `/api/http-proxy` CORS fallback via `server.js`), `WebServer`, `WebSockets`, `Ethernet` (`W5500` / STM32), `CoAP` / `coap-simple`, `ESP-NOW`, `Zigbee`, `LoRa`, `MCP_CAN` (`MCP2515`), `BluetoothSerial`, `BLEDevice`, `GSM` (2G/4G/5G AT commands, SMS, voice, GPRS & interactive phone UI).
  - **Displays, Camera & Audio**: `LiquidCrystal`, `LiquidCrystal_I2C`, `Adafruit_SSD1306`, `Adafruit_GFX`, `U8g2`, `TFT_eSPI`, `Adafruit_ILI9341`, `HUB75` (`64x64` RGB matrix), `FastLED`, `Adafruit_NeoPixel`, `TM1637`, `SevenSegment`, `esp_camera` (`ESP32-CAM` webcam/test-pattern & JPEG streaming), `I2S`, `DFPlayer` (`DFRobotDFPlayerMini`), `TEA5767` FM Radio, `FM Transmitter` (`Si4713` / `KT0803L` RF link), and Web Audio `tone()` / `noTone()`.
  - **Sensors, Storage & Control**: `DHT` (`DHT11`/`DHT22`), `OneWire`, `DallasTemperature`, `BME280`, `Adafruit_BMP280`, `Adafruit_MPU6050`, `MPU9250`, `BH1750`, `VL53L0X`, `NewPing`, `DS3231`, `HX711`, `INA219`, `MAX6675`, `MAX3010x`, `CCS811`, `PulseSensor`, `Adafruit_TCS34725`, `MFRC522`, `IRremote`, `TinyGPS++`, `Servo`, `ESP32Servo`, `Stepper`, `TB6600`, `ArduinoJson`, `EEPROM`, `SD`, `LittleFS`, `Preferences`, `FreeRTOS`, `Ticker`, `Wire`, `SPI`, `SoftwareSerial`.
- **Speed Control**: Variable simulation speeds from `0.25×` to `10×`.

### 🎨 High-Performance Circuit Canvas, Safety & Subcircuits
- **60 FPS Vector Canvas**: Smooth pan/zoom, grid snapping, interactive pin-to-pin wiring, wire quick-palette (colors + orthogonal/curved routing), wire jump arcs, live wire probes, and a toggleable **Mini-Map Navigator (`M`)**.
- **Electrical Rule Check (`Alt+E`) & Power Heatmap (`Alt+H`)**: Detects missing grounds, short circuits, missing LED resistors, and voltage mismatches (`5V`/`3.3V`), and visualizes real-time wire currents (mA) and component thermal dissipation.
- **Animated Current Flow (`Alt+C`) & Audio Mute (`Alt+A`)**: Toggle animated signal/electron flow particles along active wires and mute/unmute Web Audio synthesis.
- **Reusable Black-Box Subcircuits**: Includes built-in modules (`5V->3.3V Divider`, `4-Bit R-2R DAC`, `NPN Load Driver`) and lets you multi-select (`Shift+Click` / `Shift+Drag`) and pack custom circuits into reusable modules (`📦`).
- **On-Canvas Quick-Controls & Tactile Reset**: Floating sliders/toggles above selected parts (`📱 Phone` on HC-05/GSM) plus clickable on-board reset buttons on Arduino Uno/Nano, STM32F746 (`B2`), and LPC2148 (`RST`).
- **Full Keyboard Navigation & Annotations**: Cycle components/pins (`Tab`, `[`/`]`), nudge (`Arrows`), start/complete wires (`W`), place free-text annotations (`T`), undo/redo, copy/paste/duplicate, and export high-res PNGs.

### 🏭 Virtual PLC: Ladder Logic, Structured Text & HMI Builder
- Select **Ardu-PLC 328** from the board selector.
- Author programs in visual **Ladder Diagram** (NO/NC/P/N contacts, `TON`/`TOF`/`TP`/`RTO` timers, `CTU`/`CTD`/`CTUD` counters, compare/math ops) or **Structured Text (ST)** with nested `IF`/`CASE`/loop constructs.
- Supports digital inputs (`I0.0–I0.5` → pins `2–5, 7, 12`), digital outputs (`Q0.0–Q0.4` → pins `8–11, 13`), internal markers (`M0.0–M0.7`), analog inputs (`AI0.0–AI0.3` → `A0–A3`), analog output (`AQ0.0` → pin `6`), integer registers (`R0–R3`), and Modbus tags (`MB:id:reg`).
- **Floating / Dockable PLC HMI (`PLC HMI` tab)**: Build custom Edit/Run operator screens using `Button`, `Switch`, `Lamp`, `Numeric`, `Gauge`, `Bar`, `Tank`, `Slider`, `Alarm`, and `Label` widgets bound live to PLC tags.

### 📊 Diagnostic Instruments & Hardware Bridge
- **Detachable Floating Windows (`⧉`)**: Pop any bottom instrument tab into a draggable floating window.
- **Interactive Debugger (`F9` / `F10`)**: Set line breakpoints, step through code, and inspect live local/global watch variables.
- **Logic Analyzer**: 8-channel digital timing capture with presets (`I2C`, `UART`, `SPI`, `1-Wire`), dual cursors, **inline protocol decoders** (`UART` 9600–115200 8N1, `I2C`, `SPI` Modes 0–3, `1-Wire` DS18B20), and **IEEE 1364 VCD** (PulseView/GTKWave) & **CSV** export.
- **Digital Oscilloscope & 4-Channel DSO**: Real-time multi-channel waveform capture with edge triggering and fullscreen mode.
- **Serial Monitor & Serial Plotter**: 5,000-line buffer, regex/text filter, HEX view, timestamps, real-time multi-series graphing, and clipboard/file export.
- **USB WebSerial Hardware Bridge & IDE Export (`Connect USB` / `Hardware / Export`)**: Connect real Arduino/ESP32 hardware via WebSerial (`USB Serial + Plotter`, `Two-Way Pin Sync (HIL)`, `StandardFirmata (Binary)`), flash AVR STK500 `.hex` files, or export **Arduino IDE** / **PlatformIO** ZIP packages.
- **Network & Packets Analyzer + Built-in Web Browser**: Capture and dissect packets across 12 protocols (`UART`, `ESP-NOW`, `LoRa`, `Zigbee`, `Ethernet`, `CAN`, `MQTT`, `HTTP`, `CoAP`, `WebSocket`, `BLE`, `GSM`), export `.pcap` captures, toggle the wireless/mesh topology overlay (`Alt+N`), and test simulated ESP32/STM32 HTTP/WebSocket servers in the built-in browser.
- **Pin, Register & Memory Viewers**: Live pin states/PWM bars across all 13 boards plus CPU/flag/SFR/RAM/XRAM inspection for LPC2148, Intel 8085, and Intel 8051.

### 💾 Project Management, Cloud Sync & Remote Control
- **Auto-Save & Portable Formats**: `localStorage` auto-save, JSON export/import, ZIP export, Arduino IDE package export, and Unicode-safe URL sharing.
- **Optional Node.js Backend (`server.js`)**: SQLite-backed saved projects/auth sync plus `/api/http-proxy` for CORS-blocked `HTTPClient` external requests.
- **Phone Remote Control (`remote.html`)**: Control pins `D0–D13`, `A0–A5`, PWM pins, and Serial input from any mobile browser over MQTT WebSockets.
- **Progressive Web App (PWA)**: Offline-capable service worker (`sw.js`) and installable manifest (`manifest.json`).

---

## 🧭 Interface Guide

### Top Navigation Bar
| Control | Purpose |
|---|---|
| **Command Palette (`Ctrl+K`)** | Search and trigger any component, example, layout, or command. |
| **Run / Pause / Stop** | Compile and control simulation (`F5` / `F7` / `F6`). |
| **Settings / Speed / Board** | Adjust simulation speed (`0.25×`–`10×`) and switch among all 13 boards. |
| **Examples** | Browse **311** built-in example circuits across categories and tags. |
| **File ▾** | New, Save, Download JSON, Save as ZIP, Arduino IDE Package, Save as Example, Load, Saved Projects, and Share URL. |
| **View ▾** | Layout presets (`Default`, `Code Focus`, `Circuit Focus`, `Debug Bench`), single-panel focus, and Fullscreen Canvas/Editor. |
| **Help ▾** | Component Reference, Tutorials & Video Walkthroughs, Guided Tour, Shortcuts, and Architecture/Board Guides. |
| **AI Assistant (`Ctrl+I`)** | Open Prompt-to-Circuit & code copilot. |
| **Remote** | Open mobile remote control session URL & code. |

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action | Scope |
|---|---|---|
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Open Command Palette | Global |
| <kbd>Ctrl</kbd> + <kbd>I</kbd> | Open AI Assistant | Global |
| <kbd>F5</kbd> / <kbd>F6</kbd> / <kbd>F7</kbd> | Run / Stop / Pause-Resume simulation | Global |
| <kbd>F9</kbd> / <kbd>F10</kbd> | Toggle breakpoint / Step debugger | Debugger |
| <kbd>Ctrl</kbd> + <kbd>S</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> | Save project / Download JSON | Global |
| <kbd>Ctrl</kbd> + <kbd>R</kbd> | Verify / Compile sketch | Editor |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> / <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | Find & Replace / Format code | Editor |
| <kbd>Ctrl</kbd> + <kbd>Space</kbd> | Trigger autocomplete | Editor |
| <kbd>Alt</kbd> + <kbd>E</kbd> | Run Electrical Rule Check (ERC) | Canvas |
| <kbd>Alt</kbd> + <kbd>H</kbd> | Toggle Live Current & Power Heatmap | Canvas |
| <kbd>Alt</kbd> + <kbd>C</kbd> | Toggle Animated Current / Signal Flow | Canvas |
| <kbd>Alt</kbd> + <kbd>N</kbd> | Toggle Wireless & Mesh Topology Overlay | Canvas |
| <kbd>Alt</kbd> + <kbd>A</kbd> | Mute / Unmute Audio Sound | Canvas |
| <kbd>M</kbd> | Toggle Canvas Mini-Map | Canvas |
| <kbd>Tab</kbd> / <kbd>Shift</kbd> + <kbd>Tab</kbd> | Cycle components & pins | Canvas |
| <kbd>[</kbd> / <kbd>]</kbd> | Cycle components only | Canvas |
| <kbd>Arrows</kbd> | Nudge selected (`Shift`: 10px snap) | Canvas |
| <kbd>W</kbd> | Start / complete wire from pin | Canvas |
| <kbd>R</kbd> / <kbd>Del</kbd> | Rotate selected (90°) / Delete selected | Canvas |
| <kbd>Ctrl</kbd> + <kbd>C</kbd> / <kbd>V</kbd> / <kbd>D</kbd> | Copy / Paste / Duplicate | Canvas |
| <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Ctrl</kbd> + <kbd>Y</kbd> | Undo / Redo | Canvas |
| <kbd>F</kbd> | Fit circuit to view | Canvas |
| <kbd>ESC</kbd> | Cancel wiring/placing, exit fullscreen, or close menus | Global |

---

## 📦 Component Library (190+ Definitions)

- **Boards (13)**: Arduino Uno R3, Arduino Nano R3, ESP32 DevKit V1, ESP32-S3 DevKitC, ESP32-C3 SuperMini, ESP32-CAM, STM32F746G-DISCO, LPC2148 SmartX Board, Raspberry Pi Pico 2 W, Teensy 4.1, Intel 8085, Intel 8051, Ardu-PLC 328
- **Outputs & Displays**: Standard LEDs (6 colors), 8-LED Spectrum Array, RGB LED, 7-Segment, TM1637 4-Digit, LCD 16×2 / 20×4 (Parallel & I2C), OLED 128×64 (SSD1306 / U8g2), ILI9341 & TFT_eSPI TFT Displays, WS2812B / NeoPixel (LED, Strip, Ring, 8×8 Matrix), MAX7219 Matrix, RGB LED Matrix 64×64 (HUB75), 12V Incandescent Bulb, Buzzer, IR LED
- **Inputs**: Push Button, Potentiometer, Joystick, 4×4 Keypad, Rotary Encoder (EC11), 8-Pos DIP Switch, Slide Switch (SPDT), IR Receiver (TSOP4838) & IR Remote
- **Actuators**: SG90 & Continuous Servos, Relay Module, 5V 8-Channel SSR Module, DC Motor, 28BYJ-48 Stepper, L298N Motor Driver, TB6600 Stepper Driver, NEMA 17 Stepper, DC Water Pump, Solenoid Water Valve
- **Audio**: MAX98357A I2S Class-D Amp, Dynamic Loudspeaker, DFPlayer Mini MP3, TEA5767 FM Radio, FM Transmitter (Si4713)
- **Sensors (39)**: DHT11, DHT22, DS18B20, HC-SR04, LDR, PIR, LM35, MPU6050, MPU-9250, IR Obstacle, Flex, NTC Thermistor, BME280, VL53L0X, DS3231 RTC, MQ-2 / MQ-3 / MQ-7 / MQ-135, CCS811, Heartbeat/Pulse, MAX30100, MAX30102, HX711 & Load Cell, YF-S201 Water Flow, BH1750, INA219, MAX6675, 4–20mA Transmitter & Receiver, Soil Moisture, TDS Water Quality, Sound KY-037, TCS34725 RGB Color, Hall Effect, TTP223 Touch, ACS712 Current, SW-420 Vibration/Tilt
- **Communication & Networking (17)**: Wi-Fi Hotspot, LoRa (SX1278), Micro SD Card, GSM 2G/4G/5G Modules, W5500 Ethernet, MCP2515 CAN Bus, Ethernet Hub (L1), Network Switch (L2), Network Router (L3), Network Server (`HTTP` / `MQTT_BROKER`), Workstation PC, RC522 RFID & RFID Tag Card, HC-05 Bluetooth, GPS NEO-6M/8M
- **Digital & Analog ICs (34)**: 555 Timer, 74HC00/02/04/08/14/32/47/74/76/85/86/138/139/148/151/153/164/165/193/245/283/4017/595, Intel 8255 PPI, LM741, LM358, LM393, LM324, CD4066, DAC0808, ADC0804, MCP3008, MCP4725
- **Passives, Power, Logic & Instruments**: Resistors, Capacitors, Inductors, Transformers, 1N4007 Diode, RS804 Bridge Rectifier, NPN/PNP BJTs, N/P-Ch MOSFETs & JFETs, Breadboards, 5V/GND, Li-Ion Battery, MB102, Benchtop Supply, Logic Input/Output Tags, 2-ch Oscilloscope, 4-ch DSO, Function Generator, Digital Multimeter (DMM), 8-ch Logic Analyzer

---

## 📡 Wireless, Ethernet & MQTT (Including MQTTX)

### Wi-Fi & Local / Live MQTT
1. Place an **ESP32** board and a **Wi-Fi Hotspot** component with matching SSID and password.
2. For **offline multi-board MQTT**, place a **Network Server** component and set `serverMode` to `MQTT_BROKER` (supports `+` and `#` wildcards and retained messages).
3. For **live public brokers** (`broker.emqx.io` or `broker.hivemq.com`), ArduSim connects over WebSockets (`ws://broker.emqx.io:8083/mqtt` on HTTP, `wss://broker.emqx.io:8084/mqtt` on HTTPS) and appends a per-run session ID (`<topic>/<sessionId>`) so users don't collide.
   - Check the **Serial Monitor** on connect/subscribe for the exact topic (e.g. `emqx/esp32/led/<sessionId>`) to publish or subscribe from **MQTTX**.
   - Both `payload[i]` and `(char)payload[i]` callback styles are supported cleanly.

### Other Protocols
- **ESP-NOW (`<esp_now.h>`)**, **Zigbee (`<Zigbee.h>`)**, **LoRa (`<LoRa.h>`)**, **CoAP (`<coap.h>`)**, **CAN Bus (`<mcp_can.h>`)**, **Ethernet (`<Ethernet.h>` + Hub/Switch/Router/Server/PC)**, **HC-05 / BluetoothSerial / BLE**, and **GSM 2G/4G/5G** all share live packet routing and appear in **Network & Packets** with PCAP export.

---

## 🚀 Getting Started & Development

### Static Hosting (Zero Build Required)
Open `index.html` over any static HTTP server (or GitHub Pages / Firebase Hosting).

### Node.js Dev Server, Tests & Scripts
```bash
# Start local Node.js backend (serves app, SQLite project sync, and /api/http-proxy)
npm start

# Run Vitest suite (131 test files / 1,435 tests)
npm test

# Lint codebase with ESLint
npm run lint

# Rebuild bundled examples (js/examples-data.js & js/examples-index.json) and fallback list
node scripts/build-examples-data.js
npm run update-examples

# Sync Service Worker precache asset list in sw.js
npm run sync-sw
```

---

## 🗂️ Project Structure

```
├── index.html              # Application shell, modals, instruments & script loader
├── remote.html             # Phone remote control page
├── server.js               # Zero-dep Node.js backend (static serving, SQLite sync, /api/http-proxy)
├── sw.js / manifest.json   # Service worker & PWA manifest
├── css/                    # Main styles, bluetooth-phone, gsm-phone, remote styles
├── js/
│   ├── app.js              # App orchestrator, Pin/Register/Memory viewers, Command Palette
│   ├── canvas.js           # Circuit canvas, wiring, probes, heatmap, mini-map, PNG export
│   ├── electrical.js       # Nodal & nonlinear transient solver
│   ├── simulator.js        # C++ transpiler, runtime & multi-board execution engine
│   ├── editor.js           # Monaco editor integration
│   ├── ai.js               # Multi-provider AI Circuit Copilot
│   ├── plc.js / plc-hmi.js # Ladder Logic, Structured Text & floating/dockable PLC HMI
│   ├── hardware_bridge.js  # WebSerial HIL/Firmata bridge, STK500 & IDE/PlatformIO export
│   ├── subcircuits.js      # Reusable black-box subcircuits
│   ├── logic-analyzer.js   # 8-ch Logic Analyzer + UART/I2C/SPI/1-Wire decoders & VCD/CSV export
│   ├── oscilloscope.js / dso-fullscreen.js / plotter.js / serial_monitor.js / output.js
│   ├── network_bus.js / network_topology.js / web-browser.js
│   ├── safetyChecker.js    # Electrical Rule Check (ERC)
│   ├── bluetooth-controller.js / gsm-controller.js
│   ├── guide.js            # In-app Interactive Guide, Component Reference & Tutorials
│   ├── storage.js / auth.js / api.js / sharing.js / thumbnails.js / utils.js
│   ├── components/         # 18 component modules (190+ definitions)
│   └── libraries/          # 85 compiler & peripheral simulation plugins
├── Examples/               # 311 built-in example project JSON files
├── docs/                   # HTML guides (ArduSim, LPC2148, STM32F746, 8085, 8051) & tutorial videos
├── scripts/                # Example bundler, SW asset sync & maintenance scripts
└── test/                   # Vitest test suite (131 files)
```

---

## 📄 License

MIT License. Open source and free for educational and commercial use.
