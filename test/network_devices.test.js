import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockCtx() {
  return {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    rect() {},
    roundRect() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    fillText() {},
    measureText(t) { return { width: String(t || '').length * 6 }; },
    setLineDash() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
  };
}

function setupEnv() {
  const windowMock = {
    ArduinoLibs: {},
    ArduinoComponents: { COMPONENT_DEFS: {} },
    CircuitCanvas: null,
    App: null,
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
  loadIntoWindow('js/libraries/cpp_types.js');
  loadIntoWindow('js/simulator.js');
  loadIntoWindow('js/libraries/serial.js');
  loadIntoWindow('js/libraries/ethernet.js');
  loadIntoWindow('js/libraries/httpclient.js');

  windowMock.NetworkTopology.reset();
  windowMock.NetworkPacketBus.reset();

  return {
    COMPONENT_DEFS: baseExports.COMPONENT_DEFS,
    COMPONENT_CATALOG: baseExports.COMPONENT_CATALOG,
    ComponentSvg: windowMock.ComponentSvg,
    NetworkTopology: windowMock.NetworkTopology,
    NetworkPacketBus: windowMock.NetworkPacketBus,
    ArduinoLibs: windowMock.ArduinoLibs,
    ArduinoSimulator: windowMock.ArduinoSimulator,
  };
}

describe('Network Infrastructure Devices (Server, Router, Switch, Hub, PC)', () => {
  let env;

  beforeEach(() => {
    env = setupEnv();
  });

  it('registers all 5 network devices in COMPONENT_DEFS, COMPONENT_CATALOG, and ComponentSvg', () => {
    const ids = ['network_server', 'network_router', 'network_switch', 'network_hub', 'network_pc'];
    const commCat = env.COMPONENT_CATALOG.find(c => c.category === 'Communication');
    expect(commCat).toBeDefined();

    for (const id of ids) {
      expect(commCat.ids).toContain(id);
      const def = env.COMPONENT_DEFS[id];
      expect(def).toBeDefined();
      expect(def.pins.length).toBeGreaterThanOrEqual(1);

      const svg = env.ComponentSvg.getSvg(id);
      expect(svg).toContain('<svg');
      expect(svg).toContain('</svg>');

      const ctx = createMockCtx();
      expect(() => def.draw(ctx, {
        id: `${id}_1`,
        type: id,
        x: 20,
        y: 20,
        width: def.width,
        height: def.height,
        props: { ...def.defaultProps },
        pins: def.pins,
      }, { isRunning: true })).not.toThrow();
    }
  });

  it('Hub (L1) floods frames to every other active port', () => {
    const hub = { id: 'hub1', type: 'network_hub', props: { label: 'Hub1', powered: true } };
    const pc1 = { id: 'pc1', type: 'network_pc', props: { ipAddress: '192.168.1.11', mac: '02:00:50:00:00:11' } };
    const pc2 = { id: 'pc2', type: 'network_pc', props: { ipAddress: '192.168.1.12', mac: '02:00:50:00:00:12' } };
    const srv = { id: 'srv1', type: 'network_server', props: { ipAddress: '192.168.1.10', mac: '02:00:53:00:00:10', port: 80 } };

    const canvas = {
      components: [hub, pc1, pc2, srv],
      wires: [
        { from: { instId: 'pc1', pinId: 'ETH0' }, to: { instId: 'hub1', pinId: 'PORT1' } },
        { from: { instId: 'pc2', pinId: 'ETH0' }, to: { instId: 'hub1', pinId: 'PORT2' } },
        { from: { instId: 'srv1', pinId: 'ETH0' }, to: { instId: 'hub1', pinId: 'PORT3' } },
      ],
    };
    global.window.CircuitCanvas = canvas;

    const res = env.NetworkTopology.ping(pc1, '192.168.1.10', canvas);
    expect(res.ok).toBe(true);
    expect(res.target.id).toBe('srv1');

    const hubState = env.NetworkTopology.getState('hub1');
    expect(hubState.floodCount).toBeGreaterThanOrEqual(1);
    expect(hubState.ports.PORT2.tx).toBeGreaterThanOrEqual(1);
    expect(hubState.ports.PORT3.tx).toBeGreaterThanOrEqual(1);
  });

  it('Switch (L2) learns MAC addresses and forwards unicast only to target port', () => {
    const sw = { id: 'sw1', type: 'network_switch', props: { label: 'Switch1', powered: true } };
    const pc1 = { id: 'pc1', type: 'network_pc', props: { ipAddress: '192.168.1.21', mac: '02:00:50:00:00:21' } };
    const pc2 = { id: 'pc2', type: 'network_pc', props: { ipAddress: '192.168.1.22', mac: '02:00:50:00:00:22' } };
    const srv = { id: 'srv1', type: 'network_server', props: { ipAddress: '192.168.1.10', mac: '02:00:53:00:00:10', port: 80 } };

    const canvas = {
      components: [sw, pc1, pc2, srv],
      wires: [
        { from: { instId: 'pc1', pinId: 'ETH0' }, to: { instId: 'sw1', pinId: 'PORT1' } },
        { from: { instId: 'pc2', pinId: 'ETH0' }, to: { instId: 'sw1', pinId: 'PORT2' } },
        { from: { instId: 'srv1', pinId: 'ETH0' }, to: { instId: 'sw1', pinId: 'PORT3' } },
      ],
    };
    global.window.CircuitCanvas = canvas;

    // First traffic from srv1 -> pc1 teaches switch both MACs
    const r1 = env.NetworkTopology.ping(srv, '192.168.1.21', canvas);
    expect(r1.ok).toBe(true);

    const swState = env.NetworkTopology.getState('sw1');
    expect(swState.macTable['02:00:53:00:00:10'].port).toBe('PORT3');

    // Second traffic from pc1 -> srv1 should now UNICAST directly to PORT3 without incrementing PORT2 tx
    const port2TxBefore = swState.ports.PORT2.tx;
    const r2 = env.NetworkTopology.ping(pc1, '192.168.1.10', canvas);
    expect(r2.ok).toBe(true);
    expect(r2.trace.some(t => t.includes('UNICAST(PORT3)'))).toBe(true);
    expect(swState.ports.PORT2.tx).toBe(port2TxBefore);
    expect(swState.macTable['02:00:50:00:00:21'].port).toBe('PORT1');
  });

  it('Router (L3) routes across subnets (LAN -> WAN -> remote LAN) and assigns DHCP leases', () => {
    const r1 = {
      id: 'router1',
      type: 'network_router',
      props: {
        label: 'R1',
        lanIp: '192.168.1.1',
        lanSubnet: '255.255.255.0',
        wanIp: '10.0.0.1',
        wanSubnet: '255.255.255.0',
        dhcpEnabled: true,
        dhcpStart: '192.168.1.100',
        dhcpEnd: '192.168.1.110',
        natEnabled: true,
        powered: true,
      },
    };
    const r2 = {
      id: 'router2',
      type: 'network_router',
      props: {
        label: 'R2',
        lanIp: '172.16.0.1',
        lanSubnet: '255.255.255.0',
        wanIp: '10.0.0.2',
        wanSubnet: '255.255.255.0',
        dhcpEnabled: false,
        natEnabled: false,
        powered: true,
      },
    };
    const pc1 = { id: 'pc1', type: 'network_pc', props: { hostname: 'PC-LAN1', ipAddress: '0.0.0.0', mac: '02:00:50:00:00:88' } };
    const srv = { id: 'srv2', type: 'network_server', props: { hostname: 'remote.lan', ipAddress: '172.16.0.50', port: 80, responseBody: 'Remote Server OK' } };

    const canvas = {
      components: [r1, r2, pc1, srv],
      wires: [
        { from: { instId: 'pc1', pinId: 'ETH0' }, to: { instId: 'router1', pinId: 'LAN1' } },
        { from: { instId: 'router1', pinId: 'WAN' }, to: { instId: 'router2', pinId: 'WAN' } },
        { from: { instId: 'router2', pinId: 'LAN1' }, to: { instId: 'srv2', pinId: 'ETH0' } },
      ],
    };
    global.window.CircuitCanvas = canvas;

    const lease = env.NetworkTopology.requestDhcpLease(pc1, canvas);
    expect(lease.ok).toBe(true);
    expect(lease.ip).toBe('192.168.1.100');
    expect(pc1.props.ipAddress).toBe('192.168.1.100');
    expect(pc1.props.gateway).toBe('192.168.1.1');

    const httpRes = env.NetworkTopology.sendHttpRequest({
      srcInst: pc1,
      host: '172.16.0.50',
      port: 80,
      path: '/',
      method: 'GET',
      canvas,
    });
    expect(httpRes.ok).toBe(true);
    expect(httpRes.code).toBe(200);
    expect(httpRes.content).toContain('Remote Server OK');
  });

  it('Server handles HTML, JSON /api/status, POST /api/data, and integrates with EthernetClient & HTTPClient', async () => {
    const srv = {
      id: 'srv_main',
      type: 'network_server',
      props: {
        hostname: 'api.lan',
        ipAddress: '192.168.1.10',
        port: 80,
        serverMode: 'HTTP',
        responseBody: 'Custom Dashboard',
        powered: true,
      },
    };
    const router = {
      id: 'r_dhcp',
      type: 'network_router',
      props: {
        lanIp: '192.168.1.1',
        lanSubnet: '255.255.255.0',
        dhcpEnabled: true,
        dhcpStart: '192.168.1.120',
        dhcpEnd: '192.168.1.130',
        powered: true,
      },
    };

    const uno = { id: 'uno1', type: 'arduino_uno', props: {} };
    const w5500 = { id: 'w5500_1', type: 'w5500_module', props: { cableConnected: true } };
    global.window.CircuitCanvas = {
      components: [uno, w5500, srv, router],
      wires: [
        { from: { instId: 'uno1', pinId: '5V' }, to: { instId: 'w5500_1', pinId: 'VCC' } },
        { from: { instId: 'uno1', pinId: 'GND' }, to: { instId: 'w5500_1', pinId: 'GND' } },
        { from: { instId: 'uno1', pinId: 'D10' }, to: { instId: 'w5500_1', pinId: 'CS' } },
        { from: { instId: 'uno1', pinId: 'D13' }, to: { instId: 'w5500_1', pinId: 'SCK' } },
        { from: { instId: 'uno1', pinId: 'D11' }, to: { instId: 'w5500_1', pinId: 'MOSI' } },
        { from: { instId: 'uno1', pinId: 'D12' }, to: { instId: 'w5500_1', pinId: 'MISO' } },
      ],
    };
    env.NetworkTopology.registerServerOnBus(srv, { isRunning: true });

    // 1. JSON status endpoint
    const statusRes = env.NetworkTopology.sendHttpRequest({ url: 'http://192.168.1.10/api/status' });
    expect(statusRes.ok).toBe(true);
    const parsed = JSON.parse(statusRes.content);
    expect(parsed.status).toBe('ok');
    expect(parsed.server).toBe('api.lan');

    // 2. Ethernet.begin(mac) acquires DHCP lease from Router, EthernetClient fetches server
    const sim = new env.ArduinoSimulator();
    const ethRt = env.ArduinoLibs['Ethernet'].runtime(sim);
    expect(ethRt.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0x00, 0x01])).toBe(1);
    expect(ethRt.Ethernet.localIP().toString()).toBe('192.168.1.120');

    const ethClient = new ethRt.EthernetClient();
    expect(ethClient.connect('192.168.1.10', 80)).toBe(1);
    ethClient.println('GET /api/status HTTP/1.1');
    ethClient.println('Host: 192.168.1.10');
    ethClient.println();
    let ethOut = '';
    while (ethClient.available()) ethOut += String.fromCharCode(ethClient.read());
    expect(ethOut).toContain('HTTP/1.1 200 OK');
    expect(ethOut).toContain('"server": "api.lan"');

    // 3. HTTPClient (ESP32) calls simulated server without real fetch()
    const httpRt = env.ArduinoLibs['HTTPClient'].runtime(sim);
    const http = new httpRt.HTTPClient();
    http.begin('http://api.lan/api/data');
    const postCode = await http.POST('{"temp":25.4}');
    expect(postCode).toBe(200);
    expect(http.getString()).toContain('25.4');
  });

  it('drops packets when link is unplugged or powered off', () => {
    const pc1 = { id: 'pc1', type: 'network_pc', props: { ipAddress: '192.168.1.50', powered: true } };
    const srv = { id: 'srv1', type: 'network_server', props: { ipAddress: '192.168.1.10', powered: false } };
    const canvas = {
      components: [pc1, srv],
      wires: [{ from: { instId: 'pc1', pinId: 'ETH0' }, to: { instId: 'srv1', pinId: 'ETH0' } }],
    };
    global.window.CircuitCanvas = canvas;

    const res = env.NetworkTopology.ping(pc1, '192.168.1.10', canvas);
    expect(res.ok).toBe(false);
  });

  it('ships valid network_topology_demo example and runs end-to-end across Hub, Switch, Routers, and Servers', async () => {
    const demo = JSON.parse(readSrc('Examples/network_topology_demo.json'));
    expect(demo.id).toBe('network_topology_demo');
    expect(readSrc('js/simulator.js')).toContain("'network_topology_demo'");
    expect(readSrc('js/examples-data.js')).toMatch(/"id"\s*:\s*"network_topology_demo"/);

    const canvas = {
      components: demo.circuit.components.map(c => ({ ...c, props: { ...c.props } })),
      wires: demo.circuit.wires,
    };
    global.window.CircuitCanvas = canvas;

    // Register both simulated servers on _ethernetBus
    const srvLan = canvas.components.find(c => c.id === 'srv_lan');
    const srvWan = canvas.components.find(c => c.id === 'srv_wan');
    env.NetworkTopology.registerServerOnBus(srvLan, { isRunning: true });
    env.NetworkTopology.registerServerOnBus(srvWan, { isRunning: true });

    // PC-2 (on L1 Hub) -> Hub -> L2 Switch -> LAN Server
    const pc2 = canvas.components.find(c => c.id === 'pc2');
    const pingLocal = env.NetworkTopology.ping(pc2, '192.168.1.10', canvas);
    expect(pingLocal.ok).toBe(true);
    expect(pingLocal.target.id).toBe('srv_lan');

    // PC-1 (on L2 Switch) -> Switch -> Router1 -> Router2 -> Remote API Server (172.16.0.10)
    const pc1 = canvas.components.find(c => c.id === 'pc1');
    const httpRemote = env.NetworkTopology.sendHttpRequest({
      srcInst: pc1,
      host: '172.16.0.10',
      port: 80,
      path: '/',
      method: 'GET',
      canvas,
    });
    expect(httpRemote.ok).toBe(true);
    expect(httpRemote.content).toContain('ArduSim Cloud API');

    // Run Arduino Uno + W5500 setup() sketch end-to-end
    const sim = new env.ArduinoSimulator();
    const serialOut = [];
    sim.onSerial = (msg) => serialOut.push(msg);

    // Transpile and verify Ethernet.begin(mac) acquires DHCP from r1 & queries both servers
    const jsCode = sim.transpile(demo.code);
    expect(jsCode).toContain('_a.ethBegin(mac)');

    const ethRt = env.ArduinoLibs['Ethernet'].runtime(sim);
    expect(ethRt.Ethernet.begin([0xDE, 0xAD, 0xBE, 0xEF, 0x10, 0x01])).toBe(1);
    expect(ethRt.Ethernet.localIP().toString()).toBe('192.168.1.100');

    const client = new ethRt.EthernetClient();
    expect(client.connect('172.16.0.10', 80)).toBe(1);
    client.println('GET / HTTP/1.1');
    client.println('Host: 172.16.0.10');
    client.println();
    let resp = '';
    while (client.available()) resp += String.fromCharCode(client.read());
    expect(resp).toContain('ArduSim Cloud API');
  });

  it('runs a Local MQTT Broker on network_server with wildcards, retained messages, and multi-board PubSubClient pub/sub', () => {
    const broker = {
      id: 'srv_mqtt',
      type: 'network_server',
      props: {
        label: 'Local MQTT Broker',
        hostname: 'broker.lan',
        ipAddress: '192.168.1.50',
        port: 1883,
        serverMode: 'MQTT_BROKER',
        powered: true,
      },
    };
    const canvas = { components: [broker], wires: [] };
    global.window.CircuitCanvas = canvas;

    // Board 1 (Publisher) and Board 2 (Subscriber with + and # wildcards)
    const sim1 = new env.ArduinoSimulator();
    sim1.boardIndex = 0;
    const sim2 = new env.ArduinoSimulator();
    sim2.boardIndex = 1;

    const received = [];
    const client2 = sim2.buildContext().PubSubClient();
    client2.setServer('192.168.1.50', 1883);
    client2.setCallback((topic, payload) => {
      received.push({ topic, payload });
    });
    expect(client2.connect('sub-board-2')).toBe(true);
    expect(client2.subscribe('sensors/+/temp')).toBe(true);
    expect(client2.subscribe('alerts/#')).toBe(true);

    const client1 = sim1.buildContext().PubSubClient();
    client1.setServer('broker.lan', 1883);
    expect(client1.connect('pub-board-1')).toBe(true);

    // Publish matching + wildcard and non-matching topic
    client1.publish('sensors/room1/temp', '26.4');
    client1.publish('sensors/room1/humidity', '55');
    client1.publish('alerts/fire/zone1', 'SMOKE', true); // retained

    expect(received.length).toBe(2);
    expect(received[0]).toEqual({ topic: 'sensors/room1/temp', payload: '26.4' });
    expect(received[1]).toEqual({ topic: 'alerts/fire/zone1', payload: 'SMOKE' });

    // Late subscriber receives retained message immediately
    const lateReceived = [];
    const lateClient = sim1.buildContext().PubSubClient();
    lateClient.setServer('192.168.1.50', 1883);
    lateClient.setCallback((t, p) => lateReceived.push({ t, p }));
    lateClient.connect('late-sub');
    lateClient.subscribe('alerts/#');
    expect(lateReceived).toEqual([{ t: 'alerts/fire/zone1', p: 'SMOKE' }]);

    // Broker exposes live HTTP status & HTML dashboard
    const statusResp = env.NetworkTopology.handleServerHttp(broker, { method: 'GET', path: '/api/status' });
    const statusJson = JSON.parse(statusResp.content);
    expect(statusJson.mode).toBe('MQTT_BROKER');
    expect(statusJson.mqtt.clients).toContain('sub-board-2');
    expect(statusJson.mqtt.messageCount).toBe(3);

    const htmlResp = env.NetworkTopology.handleServerHttp(broker, { method: 'GET', path: '/' });
    expect(htmlResp.content).toContain('MQTT Local Broker');

    // Disconnecting removes client from broker
    client2.disconnect();
    const st = env.NetworkTopology.getState('srv_mqtt');
    expect(st.mqtt.clients.has('sub-board-2')).toBe(false);
  });
});
