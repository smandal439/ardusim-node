import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('Multi-Board Network & Serial Packet Bus', () => {
  let bus;
  let mockCanvas;

  beforeEach(() => {
    global.window = {};
    global.ArduinoLibs = {};

    // Load network bus
    const busCode = fs.readFileSync(path.resolve(__dirname, '../js/network_bus.js'), 'utf-8');
    eval(busCode);
    bus = global.window.NetworkPacketBus;
    bus.reset();

    mockCanvas = {
      components: [
        { id: 'board1', type: 'arduino_uno', x: 50, y: 50 },
        { id: 'board2', type: 'esp32_devkit_v1', x: 300, y: 50 },
      ],
      wires: [
        {
          id: 'w_uart_tx_rx',
          from: { instId: 'board1', pinId: 'D1' },
          to: { instId: 'board2', pinId: 'D0' },
          color: '#00ff00',
        },
      ],
      getAllBoardInsts() {
        return this.components.filter(c => c.type === 'arduino_uno' || c.type === 'esp32_devkit_v1');
      },
      getBoardInstByIndex(idx) {
        return this.getAllBoardInsts()[idx] || null;
      },
      getBoardInst() {
        return this.components[0];
      },
      _wirelessPulses: [],
      triggerWirelessPulse(boardIdx, proto) {
        this._wirelessPulses.push({ boardIdx, proto });
      },
    };
    global.window.CircuitCanvas = mockCanvas;
  });

  describe('NetworkPacketBus Core & Protocol Tracking', () => {
    it('captures and formats packets across protocols', () => {
      bus.logPacket({
        protocol: 'uart',
        from: 'Board 1 (D1)',
        to: 'Board 2 (D0)',
        payload: 'HELLO',
        status: 'OK',
      });

      bus.logPacket({
        protocol: 'espnow',
        from: 'AA:BB:CC:DD:EE:01',
        to: 'FF:FF:FF:FF:FF:FF',
        payload: { temp: 24.5 },
        status: 'OK',
      });

      bus.logPacket({
        protocol: 'lora',
        from: 'Node1',
        to: 'All Peers',
        payload: 'PACKET_DATA',
        status: 'OK',
        meta: { frequency: 915000000, sf: 7 },
      });

      const all = bus.getPackets('all');
      expect(all.length).toBe(3);
      expect(all[0].protocol).toBe('uart');
      expect(all[0].payload).toBe('HELLO');
      expect(all[1].protocol).toBe('espnow');
      expect(all[1].payload).toContain('24.5');
      expect(all[2].protocol).toBe('lora');
      expect(all[2].meta.frequency).toBe(915000000);
    });

    it('filters packets by protocol', () => {
      bus.logPacket({ protocol: 'uart', payload: '1' });
      bus.logPacket({ protocol: 'espnow', payload: '2' });
      bus.logPacket({ protocol: 'lora', payload: '3' });
      bus.logPacket({ protocol: 'zigbee', payload: '4' });

      expect(bus.getPackets('uart').length).toBe(1);
      expect(bus.getPackets('espnow').length).toBe(1);
      expect(bus.getPackets('lora').length).toBe(1);
      expect(bus.getPackets('zigbee').length).toBe(1);
      expect(bus.getPackets('all').length).toBe(4);
    });

    it('subscribes to live packets and respects maxPackets ring buffer', () => {
      const received = [];
      const unsubscribe = bus.subscribe(pkt => received.push(pkt));

      bus.maxPackets = 5;
      for (let i = 0; i < 8; i++) {
        bus.logPacket({ protocol: 'uart', payload: `msg_${i}` });
      }

      expect(received.length).toBe(8);
      expect(bus.packets.length).toBe(5);
      expect(bus.packets[0].payload).toBe('msg_3');
      expect(bus.packets[4].payload).toBe('msg_7');

      unsubscribe();
      bus.logPacket({ protocol: 'uart', payload: 'msg_8' });
      expect(received.length).toBe(8); // no more updates after unsubscribe
    });

    it('resets captured packets cleanly', () => {
      bus.logPacket({ protocol: 'uart', payload: 'TEST' });
      expect(bus.packets.length).toBe(1);
      bus.reset();
      expect(bus.packets.length).toBe(0);
    });
  });

  describe('Cross-Board Wired UART Bridge', () => {
    it('routes transmitted UART bytes from Board 1 TX (D1) to Board 2 RX (D0)', () => {
      const sim1 = { boardIndex: 0 };
      const sim2 = {
        boardIndex: 1,
        serialInputBuffer: [],
        _markLoopActivityCalled: false,
        _markLoopActivity() {
          this._markLoopActivityCalled = true;
        },
      };

      global.window.ArduinoSim = sim1;
      global.window.app = { sim2 };

      const routed = bus.routeWiredSerial(sim1, 1, 'HI');
      expect(routed).toBe(true);
      expect(sim2.serialInputBuffer).toEqual(['H', 'I']);
      expect(sim2._markLoopActivityCalled).toBe(true);

      const pkts = bus.getPackets('uart');
      expect(pkts.length).toBe(1);
      expect(pkts[0].from).toContain('Board 1');
      expect(pkts[0].to).toContain('Board 2');
      expect(pkts[0].payload).toBe('HI');
    });

    it('routes transmitted UART byte code (number) correctly', () => {
      const sim1 = { boardIndex: 0 };
      const sim2 = {
        boardIndex: 1,
        serialInputBuffer: [],
        _markLoopActivity() {},
      };

      global.window.ArduinoSim = sim1;
      global.window.app = { sim2 };

      const routed = bus.routeWiredSerial(sim1, 'D1', 65); // ASCII 'A'
      expect(routed).toBe(true);
      expect(sim2.serialInputBuffer).toEqual(['A']);
    });

    it('routes SoftwareSerial cross-board via canvas nets', () => {
      mockCanvas.wires.push({
        id: 'w_soft_tx_rx',
        from: { instId: 'board1', pinId: 'D11' },
        to: { instId: 'board2', pinId: 'D10' },
        color: '#ffaa00',
      });

      const sim1 = { boardIndex: 0 };
      const sim2 = {
        boardIndex: 1,
        serialInputBuffer: [],
        _softSerial: {
          ch1: {
            rxPin: 10,
            txPin: 11,
            buf: [],
            listening: true,
          },
        },
        _markLoopActivityCalled: false,
        _markLoopActivity() {
          this._markLoopActivityCalled = true;
        },
      };

      global.window.ArduinoSim = sim1;
      global.window.app = { sim2 };

      const routed = bus.routeWiredSerial(sim1, 11, 'DATA');
      expect(routed).toBe(true);
      expect(sim2._softSerial.ch1.buf).toEqual(['D', 'A', 'T', 'A']);
      expect(sim2._markLoopActivityCalled).toBe(true);
    });

    it('returns false when pin is unconnected', () => {
      const sim1 = { boardIndex: 0 };
      const sim2 = { boardIndex: 1, serialInputBuffer: [] };
      global.window.ArduinoSim = sim1;
      global.window.app = { sim2 };

      const routed = bus.routeWiredSerial(sim1, 'D8', 'ORPHAN');
      expect(routed).toBe(false);
      expect(sim2.serialInputBuffer.length).toBe(0);
    });
  });

  describe('Canvas Radio Waveform Trigger', () => {
    it('triggers wireless pulse on CircuitCanvas when packet is logged', () => {
      mockCanvas._wirelessPulses = [];
      bus.logPacket({
        protocol: 'espnow',
        fromBoard: 1,
        payload: 'PULSE_TEST',
      });

      expect(mockCanvas._wirelessPulses.length).toBe(1);
      expect(mockCanvas._wirelessPulses[0].boardIdx).toBe(1);
      expect(mockCanvas._wirelessPulses[0].proto).toBe('espnow');
    });
  });

  describe('Protocol Inspector, Search & PCAP Export', () => {
    it('filters packets with search query across payload, topic, and addresses', () => {
      bus.logPacket({ protocol: 'mqtt', from: 'ESP32_1', to: 'Broker', payload: 'temp: 28.4', meta: { topic: 'home/sensor' } });
      bus.logPacket({ protocol: 'can', from: 'ECU', to: 'Dashboard', payload: 'RPM: 3200', meta: { idHex: '0x120' } });
      bus.logPacket({ protocol: 'lora', from: 'Node1', to: 'Gateway', payload: 'GPS: 12.97,77.59' });

      expect(bus.getPackets('all', 'sensor').length).toBe(1);
      expect(bus.getPackets('all', 'RPM').length).toBe(1);
      expect(bus.getPackets('all', '0x120').length).toBe(1);
      expect(bus.getPackets('all', 'GPS').length).toBe(1);
      expect(bus.getPackets('all', 'nonexistent').length).toBe(0);
    });

    it('renders dissector tree and hex dump for selected packet', () => {
      const treeEl = { innerHTML: '' };
      const hexEl = { innerHTML: '' };
      const elements = {
        'packet-dissector-tree': treeEl,
        'packet-hex-dump': hexEl,
      };

      global.document = {
        getElementById(id) {
          return elements[id] || null;
        },
        querySelectorAll() {
          return [];
        },
      };

      bus.logPacket({
        protocol: 'lora',
        from: 'Node1',
        to: 'Gateway',
        payload: 'Hello LoRa!',
        meta: { frequency: 868000000, sf: 9, bw: 125000, cr: 5, rssi: -72, snr: 7.5 },
      });

      const pkt = bus.packets[0];
      bus.renderInspector(pkt);

      expect(treeEl.innerHTML).toContain('Frame #1');
      expect(treeEl.innerHTML).toContain('Sub-1GHz LoRa RF (868.0 MHz)');
      expect(treeEl.innerHTML).toContain('SF9');
      expect(treeEl.innerHTML).toContain('-72 dBm');
      expect(treeEl.innerHTML).toContain('Hello LoRa!');

      expect(hexEl.innerHTML).toContain('0000');
      expect(hexEl.innerHTML).toContain('48 65 6C 6C 6F 20 4C 6F'); // 'Hello Lo'
      expect(hexEl.innerHTML).toContain('Hello LoRa!');
    });

    it('generates a valid binary PCAP buffer with Ethernet/IP/UDP encapsulation', () => {
      bus.reset();
      bus.logPacket({
        protocol: 'mqtt',
        from: 'ESP32_A',
        to: 'Broker',
        fromBoard: 0,
        toBoard: 1,
        payload: '{"status":"active"}',
        meta: { topic: 'status' },
      });

      let capturedBlob = null;
      global.Blob = class MockBlob {
        constructor(parts, options) {
          this.parts = parts;
          this.options = options;
          capturedBlob = this;
        }
      };
      global.URL = {
        createObjectURL() { return 'blob:mock-pcap'; },
        revokeObjectURL() {},
      };
      global.document = {
        getElementById() { return null; },
        querySelectorAll() { return []; },
        body: {
          appendChild() {},
        },
        createElement() {
          return {
            setAttribute() {},
            click() {},
            remove() {},
          };
        },
      };

      bus.exportPCAP();
      expect(capturedBlob).not.toBeNull();
      expect(capturedBlob.options.type).toBe('application/vnd.tcpdump.pcap');

      const arrayBuffer = capturedBlob.parts[0];
      const view = new DataView(arrayBuffer);

      // Validate PCAP Global Header
      expect(view.getUint32(0, true)).toBe(0xa1b2c3d4); // PCAP magic number
      expect(view.getUint16(4, true)).toBe(2);          // Major version 2
      expect(view.getUint16(6, true)).toBe(4);          // Minor version 4
      expect(view.getUint32(16, true)).toBe(65535);     // Snaplen
      expect(view.getUint32(20, true)).toBe(1);         // LINKTYPE_ETHERNET = 1

      // Validate Packet Header (offset 24)
      const pktLen = view.getUint32(24 + 8, true);
      expect(pktLen).toBeGreaterThan(42); // 14 (Eth) + 20 (IP) + 8 (UDP) + payload

      // Validate Ethernet EtherType at offset 24 + 16 + 12
      const etherType = view.getUint16(40 + 12, false);
      expect(etherType).toBe(0x0800); // IPv4
    });
  });

  describe('WebSockets & BLE Protocol Integrations', () => {
    it('initializes WebSocketsServer and logs broadcast packet to bus', () => {
      const wsCode = fs.readFileSync(path.resolve(__dirname, '../js/libraries/websockets.js'), 'utf-8');
      eval(wsCode);
      const wsPlugin = global.window.ArduinoLibs['WebSockets'];
      expect(wsPlugin).toBeDefined();

      const mockSim = { boardIndex: 0, _serialLog() {} };
      const rt = wsPlugin.runtime(mockSim);
      const server = rt.wsServerNew(81);
      rt.wsBegin(server);

      bus.reset();
      rt.wsBroadcastTXT(server, '{"temp":23.8,"hum":55}');

      const pkts = bus.getPackets('ws');
      expect(pkts.length).toBe(1);
      expect(pkts[0].protocol).toBe('ws');
      expect(pkts[0].payload).toContain('23.8');
      expect(pkts[0].meta.broadcast).toBe(true);
    });

    it('initializes BLE GATT Server and logs notifications to bus', () => {
      const bleCode = fs.readFileSync(path.resolve(__dirname, '../js/libraries/ble.js'), 'utf-8');
      eval(bleCode);
      const blePlugin = global.window.ArduinoLibs['BLE'];
      expect(blePlugin).toBeDefined();

      const mockSim = { boardIndex: 0, _serialLog() {} };
      const rt = blePlugin.runtime(mockSim);
      rt.bleInit('ESP32_HeartRate');
      const server = rt.bleCreateServer();
      const service = rt.bleCreateService(server, '180D');
      const char = rt.bleCreateCharacteristic(service, '2A37', 4); // NOTIFY
      rt.bleSetValue(char, '72 BPM');

      bus.reset();
      rt.bleNotify(char);

      const pkts = bus.getPackets('ble');
      expect(pkts.length).toBe(1);
      expect(pkts[0].protocol).toBe('ble');
      expect(pkts[0].from).toBe('ESP32_HeartRate');
      expect(pkts[0].payload).toBe('72 BPM');
      expect(pkts[0].meta.uuid).toBe('2A37');
    });
  });

  describe('Mesh Topology Overlay Default State', () => {
    it('renders btn-toggle-mesh-topology inactive by default in index.html and CircuitCanvas', () => {
      const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf-8');
      const btnMatch = html.match(/<button[^>]*id="btn-toggle-mesh-topology"[^>]*>/);
      expect(btnMatch).not.toBeNull();
      expect(btnMatch[0]).not.toMatch(/\bactive\b/);
      expect(btnMatch[0]).toContain('aria-pressed="false"');

      const canvasSrc = fs.readFileSync(path.resolve(__dirname, '../js/canvas.js'), 'utf-8');
      expect(canvasSrc).toContain('this.showNetworkTopology = false;');
    });
  });
});
