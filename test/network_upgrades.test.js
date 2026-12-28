import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function setupEnv() {
  const windowMock = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    App: null,
    _serialLog() {},
  };
  windowMock.parent = windowMock;
  global.window = windowMock;

  const baseCode = readSrc('js/components/base.js');
  const initBase = new Function(
    'window',
    'global',
    baseCode + '\n; return { defComp, registerComponent, Component, COMPONENT_DEFS, COMPONENT_CATALOG, PIN_TYPE };'
  );
  const baseExports = initBase(windowMock, global);
  Object.assign(global, baseExports);
  windowMock.ArduinoComponents = baseExports;

  const loadIntoWindow = (rel) => {
    const code = readSrc(rel);
    const fn = new Function('window', 'global', 'PIN_TYPE', 'defComp', 'COMPONENT_DEFS', code);
    fn(windowMock, global, baseExports.PIN_TYPE, baseExports.defComp, baseExports.COMPONENT_DEFS);
  };

  loadIntoWindow('js/components/component-svg.js');
  loadIntoWindow('js/network_bus.js');
  loadIntoWindow('js/network_topology.js');
  loadIntoWindow('js/components/communication.js');
  loadIntoWindow('js/components/boards.js');
  loadIntoWindow('js/libraries/cpp_types.js');
  loadIntoWindow('js/simulator.js');
  loadIntoWindow('js/libraries/serial.js');
  loadIntoWindow('js/libraries/wifi.js');
  loadIntoWindow('js/libraries/ethernet.js');
  loadIntoWindow('js/libraries/httpclient.js');
  loadIntoWindow('js/libraries/coap.js');
  loadIntoWindow('js/libraries/zigbee.js');
  loadIntoWindow('js/libraries/espnow.js');
  loadIntoWindow('js/libraries/esp_mdns.js');
  loadIntoWindow('js/libraries/lora.js');
  loadIntoWindow('js/libraries/gsm.js');
  loadIntoWindow('js/libraries/pubsubclient.js');

  windowMock.NetworkTopology.reset();
  windowMock.NetworkPacketBus.reset();
  delete windowMock._udpBus;
  delete windowMock._loraBus;
  delete windowMock._zigbeeBus;
  delete windowMock._espnowBus;
  delete windowMock._mdnsRegistry;

  return {
    COMPONENT_DEFS: baseExports.COMPONENT_DEFS,
    NetworkTopology: windowMock.NetworkTopology,
    NetworkPacketBus: windowMock.NetworkPacketBus,
    ArduinoLibs: windowMock.ArduinoLibs,
    ArduinoSimulator: windowMock.ArduinoSimulator,
    windowMock,
  };
}

describe('Network Components Upgrades & Fixes', () => {
  let env;

  beforeEach(() => {
    env = setupEnv();
  });

  it('routes wired UART to window.App.sim2 and delivers AT commands to gsm_module_2g', () => {
    const sim1 = { boardIndex: 0, serialInputBuffer: [], _markLoopActivity() {} };
    const sim2 = { boardIndex: 1, serialInputBuffer: [], _markLoopActivity() {} };
    env.windowMock.ArduinoSim = sim1;
    env.windowMock.App = { sim2 };

    const canvas = {
      components: [
        { id: 'b1', type: 'arduino_uno' },
        { id: 'b2', type: 'esp32_devkit_v1' },
        { id: 'gsm1', type: 'gsm_module_2g', name: 'GSM 2G' },
      ],
      wires: [
        { from: { instId: 'b1', pinId: 'D1' }, to: { instId: 'b2', pinId: 'D0' } },
        { from: { instId: 'b1', pinId: 'D2' }, to: { instId: 'gsm1', pinId: 'RX' } },
      ],
      getAllBoardInsts() {
        return this.components.filter(c => c.type === 'arduino_uno' || c.type === 'esp32_devkit_v1');
      },
    };
    env.windowMock.CircuitCanvas = canvas;

    expect(env.NetworkPacketBus.routeWiredSerial(sim1, 'D1', 'PING')).toBe(true);
    expect(sim2.serialInputBuffer).toEqual(['P', 'I', 'N', 'G']);

    expect(env.NetworkPacketBus.routeWiredSerial(sim1, 'D2', 'AT\r\n')).toBe(true);
    expect(sim1.serialInputBuffer.join('')).toContain('OK');
  });

  it('renders dynamic metadata in Packet Inspector and distinct host IPs in PCAP export', () => {
    const treeEl = { innerHTML: '' };
    const hexEl = { innerHTML: '' };
    global.document = {
      getElementById(id) {
        if (id === 'packet-dissector-tree') return treeEl;
        if (id === 'packet-hex-dump') return hexEl;
        return null;
      },
      querySelectorAll() { return []; },
      body: { appendChild() {} },
      createElement() { return { setAttribute() {}, click() {}, remove() {} }; },
    };

    env.NetworkPacketBus.logPacket({
      protocol: 'mqtt',
      from: 'srv_a',
      to: 'srv_b',
      fromBoard: 'srv_a',
      toBoard: 'srv_b',
      payload: 'temp=22',
      meta: { topic: 'lab/temp', qos: 1, retain: true },
    });

    const pkt = env.NetworkPacketBus.packets[0];
    env.NetworkPacketBus.renderInspector(pkt);
    expect(treeEl.innerHTML).toContain('1 (At least once)');
    expect(treeEl.innerHTML).toContain('true');

    let captured = null;
    global.Blob = class { constructor(parts) { captured = parts[0]; } };
    global.URL = { createObjectURL() { return 'blob:x'; }, revokeObjectURL() {} };

    env.NetworkPacketBus.exportPCAP();
    const view = new DataView(captured);
    // Offset 24 (global hdr) + 16 (pkt hdr) + 14 (eth) + 12 (src IP) = 66
    const srcIpOctet = view.getUint8(69);
    const dstIpOctet = view.getUint8(73);
    expect(srcIpOctet).not.toBe(dstIpOctet);
    expect(srcIpOctet).toBeGreaterThanOrEqual(10);
  });

  it('assigns unique Wi-Fi IPs per board, tracks AP clients, supports OPEN AP, and delivers WiFiUDP/EthernetUDP', async () => {
    const hotspot = {
      id: 'wifi_1',
      type: 'wifi_module',
      x: 200,
      y: 100,
      width: 80,
      height: 80,
      props: { ssid: 'OpenNet', password: 'ignored', security: 'OPEN', ipAddress: '192.168.4.1', txPower: 20 },
    };
    const b0 = { id: 'b0', type: 'esp32_devkit_v1', x: 100, y: 100, props: {} };
    const b1 = { id: 'b1', type: 'esp32_devkit_v1', x: 120, y: 200, props: {} };
    const srv = { id: 'srv1', type: 'network_server', props: { hostname: 'api.lan', ipAddress: '192.168.1.10', powered: true } };

    env.windowMock.CircuitCanvas = {
      components: [b0, b1, hotspot, srv],
      wires: [],
      getBoardInstByIndex(i) { return i === 1 ? b1 : b0; },
    };

    const sim0 = new env.ArduinoSimulator();
    sim0.boardIndex = 0;
    sim0.speed = 100;
    const sim1 = new env.ArduinoSimulator();
    sim1.boardIndex = 1;
    sim1.speed = 100;

    const rt0 = env.ArduinoLibs['WiFi'].runtime(sim0);
    const rt1 = env.ArduinoLibs['WiFi'].runtime(sim1);

    rt0.wifiBegin('OpenNet');
    rt1.wifiBegin('OpenNet');
    await new Promise(r => setTimeout(r, 100));

    expect(rt0.wifiLocalIP()).toBe('192.168.4.105');
    expect(rt1.wifiLocalIP()).toBe('192.168.4.106');
    expect(hotspot._state.clients.size).toBe(2);

    const resolvedIp = [];
    expect(rt0.wifiHostByName('api.lan', resolvedIp)).toBe(1);
    expect(resolvedIp.join('.')).toBe('192.168.1.10');

    // WiFiUDP cross-board delivery
    const udp0 = new rt0.WiFiUDP();
    const udp1 = new rt1.WiFiUDP();
    udp0.begin(4210);
    udp1.begin(4210);
    udp0.beginPacket('192.168.4.106', 4210);
    udp0.print('HELLO_UDP');
    udp0.endPacket();

    expect(udp1.parsePacket()).toBe(9);
    expect(udp1.readString()).toBe('HELLO_UDP');
    expect(udp1.remoteIP().toString()).toBe('192.168.4.105');

    // EthernetUDP cross-board delivery (with onboard Ethernet boards)
    const stm = { id: 'stm1', type: 'stm32f746_disco', props: { cableConnected: 1 } };
    const t41 = { id: 't41', type: 'teensy41', props: { cableConnected: 1 } };
    env.windowMock.CircuitCanvas = {
      components: [stm, t41],
      wires: [],
      getAllBoardInsts() { return [stm, t41]; },
      getBoardInstByIndex(i) { return i === 1 ? t41 : stm; },
    };
    const ethSim0 = new env.ArduinoSimulator();
    ethSim0.boardIndex = 0;
    ethSim0.setBoard('stm32f746_disco');
    const ethSim1 = new env.ArduinoSimulator();
    ethSim1.boardIndex = 1;
    ethSim1.setBoard('teensy41');
    const ethRt0 = env.ArduinoLibs['Ethernet'].runtime(ethSim0);
    const ethRt1 = env.ArduinoLibs['Ethernet'].runtime(ethSim1);
    expect(ethRt0.Ethernet.begin([0x02, 0, 0, 0, 0, 1], '192.168.1.20')).toBe(1);
    expect(ethRt1.Ethernet.begin([0x02, 0, 0, 0, 0, 2], '192.168.1.21')).toBe(1);
    const eUdp0 = new ethRt0.EthernetUDP();
    const eUdp1 = new ethRt1.EthernetUDP();
    eUdp0.begin(8888);
    eUdp1.begin(8888);
    eUdp0.beginPacket('192.168.1.21', 8888);
    eUdp0.write('ETH_UDP');
    eUdp0.endPacket();
    expect(eUdp1.parsePacket()).toBe(7);
  });

  it('logs CoAP packets, sets Zigbee nodeId, supports ESP-NOW peer removal, and syncs LoRa module', async () => {
    // CoAP packet logging
    const sim0 = new env.ArduinoSimulator();
    sim0.boardIndex = 0;
    const coapRt = env.ArduinoLibs['CoAP'].runtime(sim0);
    const srv = coapRt.coapCreateServer(5683);
    coapRt.coapServerStart(srv);
    const cli = coapRt.coapCreateClient();
    const cResp = await coapRt.coapGet(cli, 'coap://192.168.4.1/sensor/temp');
    expect(cResp.code).toBe(69);
    expect(env.NetworkPacketBus.getPackets('coap').length).toBe(1);

    // Zigbee nodeId
    const zRt = env.ArduinoLibs['Zigbee'].runtime(sim0);
    zRt.zigbeeBegin(11, 0x1234);
    expect(env.windowMock._zigbeeBus.nodes[0].nodeId).toBe(0);

    // ESP-NOW del_peer & deinit
    const espRt = env.ArduinoLibs['ESP-NOW'].runtime(sim0);
    espRt.espnowInit();
    const peer = { peer_addr: new Uint8Array([0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x02]), channel: 1, encrypt: false };
    expect(espRt.espnowAddPeer(peer)).toBe(0);
    expect(espRt.espnowIsPeerExist([0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x02])).toBe(true);
    expect(espRt.espnowDelPeer([0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x02])).toBe(0);
    expect(espRt.espnowIsPeerExist([0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0x02])).toBe(false);
    expect(espRt.espnowDeinit()).toBe(0);

    // LoRa module sync
    const loraInst = { id: 'lora_1', type: 'lora_module', x: 50, y: 50, width: 80, height: 98, props: { frequency: 868000000 } };
    env.COMPONENT_DEFS['lora_module'].step(loraInst, { isRunning: true });
    const loraRt = env.ArduinoLibs['LoRa'].runtime(sim0);
    loraRt.loraBegin(915000000);
    loraRt.loraBeginPacket();
    loraRt.loraPrint('HI');
    loraRt.loraEndPacket();
    expect(loraInst.props.frequency).toBe(915000000);
    expect(loraInst._state.txCount).toBe(1);
  });

  it('supports physical RJ45 ETH0 wiring from STM32/WiFi AP through Switch & Router static routes', () => {
    expect(env.COMPONENT_DEFS['stm32f746_disco'].pins.some(p => p.id === 'ETH0')).toBe(true);
    expect(env.COMPONENT_DEFS['wifi_module'].pins.some(p => p.id === 'WAN')).toBe(true);

    const stm = { id: 'stm1', type: 'stm32f746_disco', props: { ipAddress: '192.168.1.178', cableConnected: 1 } };
    const sw = { id: 'sw1', type: 'network_switch', props: { powered: true } };
    const router = {
      id: 'r1',
      type: 'network_router',
      props: { lanIp: '192.168.1.1', lanSubnet: '255.255.255.0', wanIp: '10.0.0.1', powered: true },
    };
    const srv = { id: 'srv_wan', type: 'network_server', props: { ipAddress: '172.20.0.10', powered: true } };

    const canvas = {
      components: [stm, sw, router, srv],
      wires: [
        { from: { instId: 'stm1', pinId: 'ETH0' }, to: { instId: 'sw1', pinId: 'PORT1' } },
        { from: { instId: 'sw1', pinId: 'UPLINK' }, to: { instId: 'r1', pinId: 'LAN1' } },
        { from: { instId: 'r1', pinId: 'WAN' }, to: { instId: 'srv_wan', pinId: 'ETH0' } },
      ],
    };
    env.windowMock.CircuitCanvas = canvas;

    const rSt = env.NetworkTopology.ensureState(router);
    rSt.routes.push({ dest: '172.20.0.0', mask: '255.255.255.0', iface: 'WAN' });

    const res = env.NetworkTopology.ping(stm, '172.20.0.10', canvas);
    expect(res.ok).toBe(true);
    expect(res.trace.some(t => t.includes('Static Route 172.20.0.0/255.255.255.0 -> WAN'))).toBe(true);
  });

  it('supports PubSubClient state(), setBufferSize(), and clean pubsubclient.js constants', () => {
    const lib = env.ArduinoLibs['PubSubClient'];
    expect(lib.constants.MQTT_CONNECTED).toBe(0);
    expect(lib.constants.MQTT_DISCONNECTED).toBe(-1);

    const sim = new env.ArduinoSimulator();
    const { PubSubClient } = sim._buildContext ? { PubSubClient: null } : {};
    // Compile & run sketch using state() and setBufferSize()
    const js = sim.transpile(`
      #include <PubSubClient.h>
      PubSubClient mqtt;
      void setup() {
        mqtt.setBufferSize(512);
        Serial.println(mqtt.state());
      }
      void loop() {}
    `);
    expect(js).toContain('mqtt.setBufferSize(512)');
    expect(js).toContain('mqtt.state()');
    expect(PubSubClient).toBeUndefined();
  });
});
