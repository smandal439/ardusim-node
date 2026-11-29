import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

function setupEnvironment() {
  global.window = {
    ArduinoLibs: {},
    ArduinoComponents: {},
    CircuitCanvas: null,
    CppTypes: null,
    App: null,
  };
  global.window.parent = global.window;

  // Load components base (defines Component, defComp, registerComponent, PIN_TYPE, COMPONENT_DEFS)
  const baseCode = fs.readFileSync(path.join(root, 'js', 'components', 'base.js'), 'utf8');
  const initBase = new Function('window', 'global', baseCode + '\n; return { defComp, registerComponent, Component, COMPONENT_DEFS, PIN_TYPE };');
  const baseExports = initBase(global.window, global);
  Object.assign(global, baseExports);
  global.window.ArduinoComponents = baseExports;

  // Load network bus
  eval(fs.readFileSync(path.join(root, 'js', 'network_bus.js'), 'utf8'));

  // Load cpp_types
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'cpp_types.js'), 'utf8'));
  // Load simulator
  eval(fs.readFileSync(path.join(root, 'js', 'simulator.js'), 'utf8'));
  // Load serial library
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'serial.js'), 'utf8'));
  // Load MCP2515 CAN bus library
  eval(fs.readFileSync(path.join(root, 'js', 'libraries', 'mcp_can.js'), 'utf8'));
  // Load communication components (defines mcp2515_can)
  eval(fs.readFileSync(path.join(root, 'js', 'components', 'communication.js'), 'utf8'));
}

describe('CAN Bus Simulation (<mcp_can.h> / <CAN.h>)', () => {
  beforeEach(() => {
    setupEnvironment();
  });

  describe('Plugin & Library Registration', () => {
    it('registers MCP_CAN in ArduinoLibs with proper classes, includes, and constants', () => {
      const lib = global.window.ArduinoLibs['MCP_CAN'];
      expect(lib).toBeDefined();
      expect(lib.classes).toContain('MCP_CAN');
      expect(lib.classes).toContain('mcp_can');
      expect(lib.includes).toContain('<mcp_can.h>');
      expect(lib.includes).toContain('<CAN.h>');
      expect(lib.constants.CAN_OK).toBe(0);
      expect(lib.constants.CAN_MSGAVAIL).toBe(0);
      expect(lib.constants.CAN_NOMSG).toBe(1);
      expect(lib.constants.CAN_500KBPS).toBe(15);
      expect(lib.constants.MCP_8MHZ).toBe(2);
      expect(lib.constants.MCP_ANY).toBe(3);
    });

    it('registers mcp2515_can component in COMPONENT_DEFS with SPI and CAN pins', () => {
      const def = global.COMPONENT_DEFS['mcp2515_can'];
      expect(def).toBeDefined();
      expect(def.name).toContain('MCP2515');
      expect(def.category).toBe('Communication');

      const pinIds = def.pins.map(p => p.id);
      expect(pinIds).toContain('VCC');
      expect(pinIds).toContain('GND');
      expect(pinIds).toContain('CS');
      expect(pinIds).toContain('SO');
      expect(pinIds).toContain('SI');
      expect(pinIds).toContain('SCK');
      expect(pinIds).toContain('INT');
      expect(pinIds).toContain('CAN_H');
      expect(pinIds).toContain('CAN_L');
    });
  });

  describe('Transpiler & Pointer Handling', () => {
    it('transpiles CAN.readMsgBuf with address-of out-parameters', () => {
      const sim = new global.window.ArduinoSimulator();
      const code = `
        #include <SPI.h>
        #include <mcp_can.h>

        MCP_CAN CAN(10);
        long unsigned int rxId;
        unsigned char len = 0;
        unsigned char rxBuf[8];

        void setup() {
          CAN.begin(MCP_ANY, CAN_500KBPS, MCP_8MHZ);
        }

        void loop() {
          if (CAN.checkReceive() == CAN_MSGAVAIL) {
            CAN.readMsgBuf(&rxId, &len, rxBuf);
          }
        }
      `;

      const js = sim.transpile(code);
      expect(js).toContain('._readMsgInternal()');
      expect(js).toContain('rxId = _r.id');
      expect(js).toContain('len = _r.len');
      expect(js).toContain('rxBuf[_i] = _r.data[_i]');
    });

    it('transpiles CAN.sendMsgBuf with pointer casting on buffer', () => {
      const sim = new global.window.ArduinoSimulator();
      const code = `
        #include <SPI.h>
        #include <mcp_can.h>

        MCP_CAN CAN(10);
        byte data[2] = { 0x12, 0x34 };

        void setup() {
          CAN.begin(MCP_ANY, CAN_500KBPS, MCP_8MHZ);
          CAN.sendMsgBuf(0x100, 0, 2, (byte*)&data);
        }

        void loop() {}
      `;

      const js = sim.transpile(code);
      expect(js).not.toContain('(byte*)');
      expect(js).toContain('CAN.sendMsgBuf(0x100, 0, 2, data)');
    });
  });

  describe('End-to-End Multi-Board CAN Bus Communication', () => {
    it('transmits CAN frames from Node 0 to Node 1 and delivers via shared bus', async () => {
      const sim1 = new global.window.ArduinoSimulator();
      sim1.boardIndex = 0;
      const out1 = [];
      sim1._serialLog = t => out1.push(String(t));

      const sim2 = new global.window.ArduinoSimulator();
      sim2.boardIndex = 1;
      const out2 = [];
      sim2._serialLog = t => out2.push(String(t));

      const code1 = `
        #include <SPI.h>
        #include <mcp_can.h>

        MCP_CAN CAN(10);

        void setup() {
          Serial.begin(115200);
          CAN.begin(MCP_ANY, CAN_500KBPS, MCP_8MHZ);
          CAN.setMode(MCP_NORMAL);

          byte data[2] = { 0x02, 0x80 }; // 640
          CAN.sendMsgBuf(0x100, 0, 2, data);
        }

        void loop() {}
      `;

      const code2 = `
        #include <SPI.h>
        #include <mcp_can.h>

        MCP_CAN CAN(10);
        long unsigned int rxId = 0;
        unsigned char len = 0;
        unsigned char rxBuf[8];
        int receivedVal = 0;

        void setup() {
          Serial.begin(115200);
          CAN.begin(MCP_ANY, CAN_500KBPS, MCP_8MHZ);
          CAN.setMode(MCP_NORMAL);
        }

        void loop() {
          if (CAN.checkReceive() == CAN_MSGAVAIL) {
            CAN.readMsgBuf(&rxId, &len, rxBuf);
            if (rxId == 0x100 && len == 2) {
              receivedVal = (rxBuf[0] << 8) | rxBuf[1];
              Serial.print("SUCCESS:");
              Serial.println(receivedVal);
            }
          }
        }
      `;

      // Compile both boards
      const res2 = await sim2.compile(code2);
      expect(res2.ok).toBe(true);
      const res1 = await sim1.compile(code1);
      expect(res1.ok).toBe(true);

      const sketch2 = sim2._compiledCtx.fn(...sim2._compiledCtx.vals);
      const sketch1 = sim1._compiledCtx.fn(...sim1._compiledCtx.vals);

      // Initialize setup on receiver then transmitter
      await sketch2.setup();
      await sketch1.setup();

      // Run receiver loop to process the frame
      await sketch2.loop();

      // Verify that Node 2 successfully unpacked ID 0x100 and value 640
      expect(out2.join('')).toContain('SUCCESS:640');

      // Verify packet sniffer captured the CAN frame
      const packets = global.window.NetworkPacketBus.getPackets('can');
      expect(packets.length).toBeGreaterThan(0);
      expect(packets[0].protocol).toBe('can');
      expect(packets[0].payload).toContain('ID: 0x100');
    });

    it('supports Sandeep Mistry CAN.h packet-stream API', async () => {
      const sim1 = new global.window.ArduinoSimulator();
      sim1.boardIndex = 0;
      const out1 = [];
      sim1._serialLog = t => out1.push(String(t));

      const sim2 = new global.window.ArduinoSimulator();
      sim2.boardIndex = 1;
      const out2 = [];
      sim2._serialLog = t => out2.push(String(t));

      const senderCode = `
        #include <CAN.h>

        void setup() {
          CAN.begin(500E3);
          CAN.beginPacket(0x250);
          CAN.write(0xAA);
          CAN.write(0xBB);
          CAN.endPacket();
        }

        void loop() {}
      `;

      const receiverCode = `
        #include <CAN.h>

        int pId = 0;
        int b1 = 0, b2 = 0;

        void setup() {
          Serial.begin(115200);
          CAN.begin(500E3);
        }

        void loop() {
          int packetSize = CAN.parsePacket();
          if (packetSize) {
            pId = CAN.packetId();
            if (CAN.available()) b1 = CAN.read();
            if (CAN.available()) b2 = CAN.read();
            Serial.print("PARSED_ID:");
            Serial.print(pId, HEX);
            Serial.print(" DATA:");
            Serial.print(b1, HEX);
            Serial.print(",");
            Serial.println(b2, HEX);
          }
        }
      `;

      const res2 = await sim2.compile(receiverCode);
      expect(res2.ok).toBe(true);
      const res1 = await sim1.compile(senderCode);
      expect(res1.ok).toBe(true);

      const sketch2 = sim2._compiledCtx.fn(...sim2._compiledCtx.vals);
      const sketch1 = sim1._compiledCtx.fn(...sim1._compiledCtx.vals);

      await sketch2.setup();
      await sketch1.setup();

      await sketch2.loop();

      expect(out2.join('')).toContain('PARSED_ID:250 DATA:AA,BB');
    });

    it('loads and compiles Examples/can_bus_bidirectional.json example circuit', async () => {
      const exampleJson = JSON.parse(fs.readFileSync(path.join(root, 'Examples', 'can_bus_bidirectional.json'), 'utf8'));
      expect(exampleJson.circuit.components.some(c => c.type === 'mcp2515_can')).toBe(true);

      const sim1 = new global.window.ArduinoSimulator();
      sim1.boardIndex = 0;
      const res1 = await sim1.compile(exampleJson.code);
      expect(res1.ok).toBe(true);

      const sim2 = new global.window.ArduinoSimulator();
      sim2.boardIndex = 1;
      const res2 = await sim2.compile(exampleJson.board2Code);
      expect(res2.ok).toBe(true);
    });
  });
});
