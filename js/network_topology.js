'use strict';

/**
 * js/network_topology.js — Port-Aware L1/L2/L3/L7 Network Topology Engine for ArduSim
 *
 * Simulates wired and bridged network infrastructure on CircuitCanvas:
 *  - L1 Ethernet Hub (network_hub): shared collision domain, floods frames to all other active ports
 *  - L2 Network Switch (network_switch): MAC address learning table, unicast forwarding, broadcast/unknown flood
 *  - L3 Router (network_router): WAN + LAN interfaces, subnet routing, NAT, static routes, ARP table, DHCP server
 *  - Standalone Server (network_server): HTTP/JSON API/Echo server reachable via topology, EthernetClient, HTTPClient, and Web Browser
 *  - PC Workstation (network_pc): DHCP client, Ping (ICMP Echo), Traceroute, and HTTP GET client
 */
(function(global) {
  const NETWORK_DEVICE_TYPES = new Set([
    'network_hub',
    'network_switch',
    'network_router',
    'network_server',
    'network_pc',
  ]);

  const PORT_PIN_PREFIXES = ['PORT', 'LAN', 'WAN', 'ETH', 'UPLINK'];

  function _isPortPin(pinId) {
    if (!pinId) return false;
    const up = String(pinId).toUpperCase();
    return PORT_PIN_PREFIXES.some(p => up === p || up.startsWith(p));
  }

  function _ipToInt(ip) {
    if (!ip || typeof ip !== 'string') return 0;
    const parts = ip.trim().split('.');
    if (parts.length !== 4) return 0;
    let res = 0;
    for (let i = 0; i < 4; i++) {
      const n = parseInt(parts[i], 10);
      if (isNaN(n) || n < 0 || n > 255) return 0;
      res = ((res << 8) | n) >>> 0;
    }
    return res >>> 0;
  }

  function _intToIp(n) {
    const u = n >>> 0;
    return [
      (u >>> 24) & 0xFF,
      (u >>> 16) & 0xFF,
      (u >>> 8) & 0xFF,
      u & 0xFF,
    ].join('.');
  }

  function _isValidIp(ip) {
    if (!ip || typeof ip !== 'string') return false;
    const parts = ip.trim().split('.');
    if (parts.length !== 4) return false;
    return parts.every(p => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
  }

  function _sameSubnet(ipA, ipB, maskStr) {
    if (!_isValidIp(ipA) || !_isValidIp(ipB)) return false;
    const mask = _isValidIp(maskStr) ? _ipToInt(maskStr) : _ipToInt('255.255.255.0');
    return ((_ipToInt(ipA) & mask) >>> 0) === ((_ipToInt(ipB) & mask) >>> 0);
  }

  function _normMac(mac) {
    return String(mac || '00:00:00:00:00:00').trim().toUpperCase();
  }

  function _mqttMatchTopic(filter, topic) {
    const f = String(filter || '');
    const t = String(topic || '');
    if (f === t || f === '#') return true;
    const fParts = f.split('/');
    const tParts = t.split('/');
    for (let i = 0; i < fParts.length; i++) {
      const fp = fParts[i];
      if (fp === '#') return i === fParts.length - 1;
      if (i >= tParts.length) return false;
      if (fp !== '+' && fp !== tParts[i]) return false;
    }
    return fParts.length === tParts.length;
  }

  function _defaultMacForInst(inst) {
    const id = String(inst?.id || '01');
    let hash = 0;
    for (let i = 0; i < id.length; i++) {
      hash = ((hash * 31) + id.charCodeAt(i)) & 0xFFFFFF;
    }
    const b3 = ((hash >> 16) & 0xFF).toString(16).padStart(2, '0').toUpperCase();
    const b4 = ((hash >> 8) & 0xFF).toString(16).padStart(2, '0').toUpperCase();
    const b5 = (hash & 0xFF).toString(16).padStart(2, '0').toUpperCase();
    const prefix = inst?.type === 'network_router' ? '02:00:52'
      : inst?.type === 'network_server' ? '02:00:53'
      : inst?.type === 'network_switch' ? '02:00:57'
      : inst?.type === 'network_hub' ? '02:00:48'
      : '02:00:50';
    return `${prefix}:${b3}:${b4}:${b5}`;
  }

  class NetworkTopologyEngine {
    constructor() {
      this._states = new Map();
      this._lastWireKey = '';
      this._links = new Map(); // "instId:portId" -> [{ instId, portId }]
      this._activeModalInstId = null;
    }

    reset() {
      this._states.clear();
      this._links.clear();
      this._lastWireKey = '';
    }

    ensureState(inst) {
      if (!inst || !inst.id) return null;
      let st = this._states.get(inst.id);
      if (!st) {
        st = {
          id: inst.id,
          type: inst.type,
          ports: {},
          macTable: {},     // switch: mac -> { port, lastSeen, static }
          arpTable: {},     // router/pc: ip -> { mac, port, lastSeen }
          dhcpLeases: {},   // router: mac -> { ip, hostname, expiresAt, assignedAt }
          routes: [],       // router: [{ dest, mask, nextHop, iface }]
          rxPackets: 0,
          txPackets: 0,
          floodCount: 0,
          collisionCount: 0,
          droppedCount: 0,
          requestCount: 0,
          lastPostData: null,
          mqtt: {
            clients: new Map(),   // clientId -> { clientId, ip, boardIndex, connectedAt, deliver }
            subs: new Map(),      // clientId -> Set<topicFilter>
            retained: new Map(),  // topic -> { topic, payload, from, ts }
            messages: [],         // recent broker message log
            msgCount: 0,
          },
          logs: [],
          lastActivity: 0,
          bootTime: Date.now(),
        };
        this._states.set(inst.id, st);
      }
      if (!st.mqtt) {
        st.mqtt = {
          clients: new Map(),
          subs: new Map(),
          retained: new Map(),
          messages: [],
          msgCount: 0,
        };
      }
      st.type = inst.type;
      return st;
    }

    getState(instId) {
      return this._states.get(instId) || null;
    }

    _pushLog(inst, msg) {
      const st = this.ensureState(inst);
      if (!st) return;
      const ts = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
      st.logs.unshift(`[${ts}] ${msg}`);
      if (st.logs.length > 60) st.logs.length = 60;
    }

    _touchPort(inst, portId, dir) {
      const st = this.ensureState(inst);
      if (!st) return;
      st.lastActivity = Date.now();
      if (portId) {
        if (!st.ports[portId]) {
          st.ports[portId] = { up: false, lastActivity: 0, rx: 0, tx: 0 };
        }
        st.ports[portId].lastActivity = Date.now();
        if (dir === 'rx') st.ports[portId].rx++;
        if (dir === 'tx') st.ports[portId].tx++;
      }
      if (dir === 'rx') st.rxPackets++;
      if (dir === 'tx') st.txPackets++;
    }

    _getCanvas() {
      return global.CircuitCanvas || (global.App && global.App.canvas) || null;
    }

    _getComponents(canvas) {
      const c = canvas || this._getCanvas();
      return (c && Array.isArray(c.components)) ? c.components : [];
    }

    _getWires(canvas) {
      const c = canvas || this._getCanvas();
      return (c && Array.isArray(c.wires)) ? c.wires : [];
    }

    _isDevicePowered(inst) {
      if (!inst) return false;
      if (inst.props && inst.props.powered === false) return false;
      if (inst.type === 'w5500_module' || inst.type === 'stm32f746_disco' || inst.type === 'teensy41') {
        if (inst.props && (inst.props.cableConnected === false || inst.props.cableConnected === 0)) return false;
      }
      return true;
    }

    _getPortIds(inst) {
      if (!inst) return [];
      if (inst.type === 'network_hub') return ['PORT1', 'PORT2', 'PORT3', 'PORT4'];
      if (inst.type === 'network_switch') return ['PORT1', 'PORT2', 'PORT3', 'PORT4', 'UPLINK'];
      if (inst.type === 'network_router') return ['WAN', 'LAN1', 'LAN2', 'LAN3', 'LAN4'];
      if (inst.type === 'network_server' || inst.type === 'network_pc' ||
          inst.type === 'w5500_module' || inst.type === 'stm32f746_disco' || inst.type === 'teensy41') return ['ETH0'];
      if (inst.type === 'wifi_module') return ['WAN'];
      const defs = global.ArduinoComponents && global.ArduinoComponents.COMPONENT_DEFS;
      const def = defs && defs[inst.type];
      if (def && Array.isArray(def.pins)) {
        return def.pins.filter(p => _isPortPin(p.id)).map(p => p.id);
      }
      return [];
    }

    /**
     * Rebuild port-to-port link map from CircuitCanvas wires
     */
    rebuildLinks(canvas) {
      const c = canvas || this._getCanvas();
      const comps = this._getComponents(c);
      const wires = this._getWires(c);
      const compMap = new Map();
      for (const comp of comps) {
        if (comp && comp.id) compMap.set(comp.id, comp);
      }

      const links = new Map();
      const addLink = (aInst, aPin, bInst, bPin) => {
        if (!aInst || !bInst) return;
        const k = `${aInst}:${aPin}`;
        if (!links.has(k)) links.set(k, []);
        const list = links.get(k);
        if (!list.some(x => x.instId === bInst && x.portId === bPin)) {
          list.push({ instId: bInst, portId: bPin });
        }
      };

      for (const w of wires) {
        if (!w || !w.from || !w.to) continue;
        const cFrom = compMap.get(w.from.instId);
        const cTo = compMap.get(w.to.instId);
        if (!cFrom || !cTo) continue;
        if (_isPortPin(w.from.pinId) && _isPortPin(w.to.pinId)) {
          addLink(cFrom.id, w.from.pinId, cTo.id, w.to.pinId);
          addLink(cTo.id, w.to.pinId, cFrom.id, w.from.pinId);
        }
      }

      this._links = links;

      // Update port up/down state for every network device & wired Ethernet node
      for (const comp of comps) {
        if (!NETWORK_DEVICE_TYPES.has(comp.type) && comp.type !== 'w5500_module' &&
            comp.type !== 'stm32f746_disco' && comp.type !== 'teensy41' && comp.type !== 'wifi_module') continue;
        const st = this.ensureState(comp);
        const powered = this._isDevicePowered(comp);
        const portIds = this._getPortIds(comp);
        for (const pid of portIds) {
          if (!st.ports[pid]) {
            st.ports[pid] = { up: false, lastActivity: 0, rx: 0, tx: 0 };
          }
          const neighbors = links.get(`${comp.id}:${pid}`) || [];
          const hasUpNeighbor = powered && neighbors.some(n => this._isDevicePowered(compMap.get(n.instId)));
          st.ports[pid].up = hasUpNeighbor;
        }
      }

      return links;
    }

    syncAll(canvas) {
      this.rebuildLinks(canvas);
    }

    getDeviceIp(inst) {
      if (!inst) return '';
      const p = inst.props || {};
      if (inst.type === 'network_router') return p.lanIp || '192.168.1.1';
      if (inst.type === 'network_server') return p.ipAddress || '192.168.1.10';
      if (inst.type === 'network_pc') return p.ipAddress || '192.168.1.50';
      if (inst.type === 'w5500_module' || inst.type === 'teensy41') return p.ipAddress || '192.168.1.177';
      if (inst.type === 'stm32f746_disco') return p.ipAddress || '192.168.1.178';
      if (inst.type === 'wifi_module') return p.ipAddress || '192.168.4.1';
      return p.ipAddress || '';
    }

    getDeviceSubnet(inst) {
      if (!inst) return '255.255.255.0';
      const p = inst.props || {};
      if (inst.type === 'network_router') return p.lanSubnet || '255.255.255.0';
      return p.subnet || '255.255.255.0';
    }

    getDeviceGateway(inst) {
      if (!inst) return '192.168.1.1';
      const p = inst.props || {};
      if (inst.type === 'network_router') return p.wanGateway || '10.0.0.1';
      return p.gateway || '192.168.1.1';
    }

    getDeviceMac(inst) {
      if (!inst) return '00:00:00:00:00:00';
      const p = inst.props || {};
      return _normMac(p.mac || _defaultMacForInst(inst));
    }

    getEffectiveServerPort(inst) {
      const p = inst?.props || {};
      const rawPort = Number(p.port);
      if (p.serverMode === 'MQTT_BROKER') {
        return (!rawPort || rawPort === 80) ? 1883 : rawPort;
      }
      return rawPort || 80;
    }

    _getRouterLanIps(routerInst) {
      const p = routerInst.props || {};
      return {
        lanIp: p.lanIp || '192.168.1.1',
        lanSubnet: p.lanSubnet || '255.255.255.0',
        wanIp: p.wanIp || '10.0.0.2',
        wanSubnet: p.wanSubnet || '255.255.255.0',
        wanGateway: p.wanGateway || '10.0.0.1',
      };
    }

    _findEndpointByIp(ip, canvas) {
      const comps = this._getComponents(canvas);
      const target = String(ip || '').trim();
      for (const c of comps) {
        if (!this._isDevicePowered(c)) continue;
        if (c.type === 'network_server' || c.type === 'network_pc') {
          if (this.getDeviceIp(c) === target) return { inst: c, iface: 'ETH0' };
        } else if (c.type === 'network_router') {
          const r = this._getRouterLanIps(c);
          if (r.lanIp === target) return { inst: c, iface: 'LAN' };
          if (r.wanIp === target) return { inst: c, iface: 'WAN' };
        } else if ((c.type === 'w5500_module' || c.type === 'stm32f746_disco' || c.type === 'teensy41') &&
                   c.props?.cableConnected !== false && c.props?.cableConnected !== 0) {
          if (this.getDeviceIp(c) === target) return { inst: c, iface: 'ETH0' };
        } else if (c.type === 'wifi_module') {
          if (this.getDeviceIp(c) === target) return { inst: c, iface: 'WAN' };
        }
      }
      return null;
    }

    _findEndpointByHostOrIp(hostOrIp, canvas) {
      const target = String(hostOrIp || '').trim().toLowerCase();
      if (_isValidIp(target)) {
        return this._findEndpointByIp(target, canvas);
      }
      const comps = this._getComponents(canvas);
      for (const c of comps) {
        if (!this._isDevicePowered(c)) continue;
        const hn = String(c.props?.hostname || c.props?.label || '').trim().toLowerCase();
        if (hn && hn === target) {
          return { inst: c, iface: c.type === 'network_router' ? 'LAN' : 'ETH0' };
        }
      }
      return null;
    }

    _logPacket(opts) {
      if (global.NetworkPacketBus && typeof global.NetworkPacketBus.logPacket === 'function') {
        global.NetworkPacketBus.logPacket({
          protocol: opts.protocol || 'ethernet',
          from: opts.from,
          to: opts.to,
          fromBoard: opts.fromInstId,
          toBoard: opts.toInstId,
          len: opts.len || 64,
          payload: opts.payload,
          status: opts.status || 'OK',
          meta: opts.meta || {},
        });
      }
    }

    _animateHop(fromInstId, toInstId, protocol) {
      const canvas = this._getCanvas();
      if (canvas && typeof canvas.triggerWirelessPulse === 'function') {
        canvas.triggerWirelessPulse(fromInstId, protocol || 'ethernet', toInstId);
      }
    }

    /**
     * Find all reachable L2 destinations from (startInstId, startPortId) across Hubs and Switches.
     * Learns MACs on Switches and floods Hubs / unknown Switch ports.
     * Returns { deliveries: [{ inst, portId, hops }], traces: string[] }
     */
    _traverseL2FromPort(startInst, startPortId, frame, canvas) {
      const comps = this._getComponents(canvas);
      const compMap = new Map(comps.map(c => [c.id, c]));
      const deliveries = [];
      const traces = [];
      const visitedPortEntries = new Set();

      const firstNeighbors = this._links.get(`${startInst.id}:${startPortId}`) || [];
      if (firstNeighbors.length === 0) {
        return { deliveries, traces };
      }

      const queue = [];
      for (const n of firstNeighbors) {
        queue.push({
          prevInstId: startInst.id,
          instId: n.instId,
          inPort: n.portId,
          hops: [startInst.id],
        });
      }

      while (queue.length > 0) {
        const cur = queue.shift();
        const visitKey = `${cur.instId}:${cur.inPort}`;
        if (visitedPortEntries.has(visitKey)) continue;
        visitedPortEntries.add(visitKey);

        const dev = compMap.get(cur.instId);
        if (!dev || !this._isDevicePowered(dev)) continue;

        this._touchPort(dev, cur.inPort, 'rx');
        this._animateHop(cur.prevInstId, dev.id, frame.protocol || 'ethernet');

        const st = this.ensureState(dev);

        if (dev.type === 'network_hub') {
          // Layer 1 Repeater: flood to every other UP port; detect concurrent collision window
          const nowMs = Date.now();
          if (st.lastActivity && (nowMs - st.lastActivity) < 2 && frame.protocol !== 'arp') {
            st.collisionCount++;
            this._pushLog(dev, `L1 Collision detected on ${cur.inPort} (total: ${st.collisionCount})`);
          }
          st.floodCount++;
          const outPorts = this._getPortIds(dev).filter(p => p !== cur.inPort && st.ports[p]?.up);
          traces.push(`Hub(${dev.props?.label || dev.id}): L1 repeat ${cur.inPort} -> [${outPorts.join(',') || 'none'}]`);
          this._pushLog(dev, `L1 Flood ${frame.srcMac} -> ${frame.dstMac} from ${cur.inPort} to ${outPorts.length} port(s)`);
          for (const outPort of outPorts) {
            this._touchPort(dev, outPort, 'tx');
            const neighbors = this._links.get(`${dev.id}:${outPort}`) || [];
            for (const n of neighbors) {
              if (!cur.hops.includes(n.instId)) {
                queue.push({
                  prevInstId: dev.id,
                  instId: n.instId,
                  inPort: n.portId,
                  hops: [...cur.hops, dev.id],
                });
              } else {
                st.droppedCount++;
                traces.push(`Hub(${dev.props?.label || dev.id}): Loop drop on ${outPort}`);
              }
            }
          }
          continue;
        }

        if (dev.type === 'network_switch') {
          // Prune aged MAC entries (> 300s) before lookup
          const macAgeLimit = 300000;
          const nowTs = Date.now();
          for (const [mKey, mInfo] of Object.entries(st.macTable)) {
            if (mInfo && !mInfo.static && (nowTs - (mInfo.lastSeen || 0)) > macAgeLimit) {
              delete st.macTable[mKey];
            }
          }

          // Layer 2 Switch: learn srcMac on cur.inPort
          const srcMac = _normMac(frame.srcMac);
          const dstMac = _normMac(frame.dstMac);
          const isNewMac = !st.macTable[srcMac] || st.macTable[srcMac].port !== cur.inPort;
          st.macTable[srcMac] = { port: cur.inPort, lastSeen: nowTs, static: false };
          if (isNewMac) {
            this._pushLog(dev, `MAC Learned: ${srcMac} -> ${cur.inPort}`);
          }

          const isBroadcast = dstMac === 'FF:FF:FF:FF:FF:FF' || dstMac.startsWith('01:00:5E');
          const known = st.macTable[dstMac];

          let outPorts = [];
          let action = '';
          if (isBroadcast) {
            outPorts = this._getPortIds(dev).filter(p => p !== cur.inPort && st.ports[p]?.up);
            action = 'BROADCAST_FLOOD';
            st.floodCount++;
          } else if (known && known.port) {
            if (known.port === cur.inPort) {
              action = 'FILTERED_SAME_PORT';
              st.droppedCount++;
            } else if (st.ports[known.port]?.up) {
              outPorts = [known.port];
              action = `UNICAST(${known.port})`;
            }
          } else {
            outPorts = this._getPortIds(dev).filter(p => p !== cur.inPort && st.ports[p]?.up);
            action = 'UNKNOWN_FLOOD';
            st.floodCount++;
          }

          traces.push(`Switch(${dev.props?.label || dev.id}): ${action} [src=${srcMac} dst=${dstMac}]`);
          this._pushLog(dev, `${action}: ${srcMac} -> ${dstMac} (${cur.inPort} -> ${outPorts.join(',') || 'drop'})`);

          for (const outPort of outPorts) {
            this._touchPort(dev, outPort, 'tx');
            const neighbors = this._links.get(`${dev.id}:${outPort}`) || [];
            for (const n of neighbors) {
              if (!cur.hops.includes(n.instId)) {
                queue.push({
                  prevInstId: dev.id,
                  instId: n.instId,
                  inPort: n.portId,
                  hops: [...cur.hops, dev.id],
                });
              } else {
                st.droppedCount++;
                traces.push(`Switch(${dev.props?.label || dev.id}): STP loop blocked on ${outPort}`);
              }
            }
          }
          continue;
        }

        if (dev.type === 'network_router') {
          // If frame arrives on a LAN port, Router internal LAN switch bridges LAN1-LAN4 AND delivers to Router CPU
          const isLanPort = String(cur.inPort).startsWith('LAN');
          if (isLanPort) {
            const lanPorts = ['LAN1', 'LAN2', 'LAN3', 'LAN4'].filter(p => p !== cur.inPort && st.ports[p]?.up);
            const dstMac = _normMac(frame.dstMac);
            const routerMac = this.getDeviceMac(dev);
            if (dstMac !== routerMac) {
              // Bridge across LAN switch ports as well
              const known = st.macTable[dstMac];
              const bridgeTargets = (known && known.port && known.port !== cur.inPort && st.ports[known.port]?.up)
                ? [known.port]
                : lanPorts;
              st.macTable[_normMac(frame.srcMac)] = { port: cur.inPort, lastSeen: Date.now(), static: false };
              for (const lp of bridgeTargets) {
                this._touchPort(dev, lp, 'tx');
                const neighbors = this._links.get(`${dev.id}:${lp}`) || [];
                for (const n of neighbors) {
                  if (!cur.hops.includes(n.instId)) {
                    queue.push({
                      prevInstId: dev.id,
                      instId: n.instId,
                      inPort: n.portId,
                      hops: [...cur.hops, dev.id],
                    });
                  }
                }
              }
            }
          }
          deliveries.push({ inst: dev, portId: cur.inPort, hops: [...cur.hops, dev.id] });
          continue;
        }

        if (dev.type === 'network_server' || dev.type === 'network_pc' ||
            dev.type === 'w5500_module' || dev.type === 'stm32f746_disco' ||
            dev.type === 'teensy41' || dev.type === 'wifi_module') {
          deliveries.push({ inst: dev, portId: cur.inPort, hops: [...cur.hops, dev.id] });
        }
      }

      return { deliveries, traces };
    }

    /**
     * Route an IP packet from srcInst to dstIp across L2 (Hub/Switch) and L3 (Router) hops.
     */
    routePacket(opts) {
      const canvas = opts.canvas || this._getCanvas();
      this.rebuildLinks(canvas);
      const comps = this._getComponents(canvas);
      const srcInst = opts.srcInst || comps.find(c => c.id === opts.srcInstId);
      if (!srcInst || !this._isDevicePowered(srcInst)) {
        return { ok: false, error: 'Source device offline or missing', trace: [] };
      }

      const dstIp = String(opts.dstIp || '').trim();
      const srcIp = opts.srcIp || this.getDeviceIp(srcInst);
      const srcMac = this.getDeviceMac(srcInst);
      const protocol = opts.protocol || 'ethernet';
      const maxTtl = opts.ttl != null ? opts.ttl : 16;

      // Resolve target endpoint on canvas (supports hostname or IP)
      const targetEndpoint = this._findEndpointByHostOrIp(dstIp, canvas);
      const resolvedDstIp = targetEndpoint ? this.getDeviceIp(targetEndpoint.inst) : dstIp;

      const trace = [];
      const hopsVisited = new Set();

      const deliverToRouterOrEndpoint = (curInst, curSrcIp, curSrcMac, curTtl, preferredPort) => {
        if (curTtl <= 0) {
          trace.push('TTL Expired (0)');
          return { ok: false, error: 'TTL expired', trace };
        }
        if (hopsVisited.has(curInst.id)) {
          trace.push(`Routing loop detected at ${curInst.props?.label || curInst.id}`);
          return { ok: false, error: 'Routing loop detected', trace };
        }
        hopsVisited.add(curInst.id);

        // Determine outbound port(s)
        let outPorts = [];
        if (preferredPort) {
          outPorts = [preferredPort];
        } else if (curInst.type === 'network_router') {
          const rInfo = this._getRouterLanIps(curInst);
          const rSt = this.ensureState(curInst);
          const matchedStatic = (rSt.routes || []).find(rt =>
            rt && rt.dest && _sameSubnet(resolvedDstIp, rt.dest, rt.mask || '255.255.255.0')
          );
          if (matchedStatic && matchedStatic.iface) {
            const ifaceUp = String(matchedStatic.iface).toUpperCase();
            if (ifaceUp === 'LAN') {
              outPorts = ['LAN1', 'LAN2', 'LAN3', 'LAN4'].filter(p => rSt.ports[p]?.up);
            } else {
              outPorts = [ifaceUp].filter(p => rSt.ports[p]?.up);
            }
            trace.push(`Router(${curInst.props?.label || curInst.id}): Static Route ${matchedStatic.dest}/${matchedStatic.mask || '255.255.255.0'} -> ${ifaceUp}`);
          } else {
            const inLan = _sameSubnet(resolvedDstIp, rInfo.lanIp, rInfo.lanSubnet);
            if (inLan) {
              outPorts = ['LAN1', 'LAN2', 'LAN3', 'LAN4'].filter(p => rSt.ports[p]?.up);
            } else {
              outPorts = ['WAN'].filter(p => rSt.ports[p]?.up);
            }
          }
        } else {
          outPorts = this._getPortIds(curInst).filter(p => this.ensureState(curInst).ports[p]?.up);
        }

        if (outPorts.length === 0) {
          // Check if src/target are bridged via virtual Ethernet bus (when no RJ45 wire on w5500/stm32/teensy)
          const isVirtEth = (t) => t === 'w5500_module' || t === 'stm32f746_disco' || t === 'teensy41';
          if (isVirtEth(srcInst.type) || (targetEndpoint && isVirtEth(targetEndpoint.inst.type))) {
            if (targetEndpoint && this._isDevicePowered(targetEndpoint.inst)) {
              trace.push(`Virtual Ethernet Bridge: ${curSrcIp} -> ${resolvedDstIp}`);
              return { ok: true, target: targetEndpoint.inst, hops: [curInst.id, targetEndpoint.inst.id], trace, rttMs: 2 };
            }
          }
          trace.push(`No UP link on ${curInst.props?.label || curInst.id}`);
          return { ok: false, error: 'Network cable unplugged (Link DOWN)', trace };
        }

        // First perform ARP-style broadcast / unicast lookup across L2 domain
        const dstMac = targetEndpoint ? this.getDeviceMac(targetEndpoint.inst) : 'FF:FF:FF:FF:FF:FF';
        const routersFound = [];

        for (const outP of outPorts) {
          this._touchPort(curInst, outP, 'tx');
          const res = this._traverseL2FromPort(curInst, outP, {
            srcMac: curSrcMac,
            dstMac: dstMac,
            srcIp: curSrcIp,
            dstIp: resolvedDstIp,
            protocol,
          }, canvas);
          trace.push(...res.traces);

          // Record ARP if target was directly reached on this L2 segment
          for (const d of res.deliveries) {
            if (d.inst.id === srcInst.id) continue;
            if (d.inst.type === 'network_router') {
              const rInfo = this._getRouterLanIps(d.inst);
              const rIfaceIp = d.portId === 'WAN' ? rInfo.wanIp : rInfo.lanIp;
              if (rIfaceIp === resolvedDstIp) {
                trace.push(`Delivered to Router interface ${d.portId} (${rIfaceIp})`);
                return { ok: true, target: d.inst, portId: d.portId, hops: d.hops, trace, rttMs: Math.max(1, d.hops.length * 2) };
              }
              routersFound.push(d);
            } else {
              const dIp = this.getDeviceIp(d.inst);
              if (dIp === resolvedDstIp || (targetEndpoint && d.inst.id === targetEndpoint.inst.id)) {
                const curSt = this.ensureState(curInst);
                curSt.arpTable[dIp] = { mac: this.getDeviceMac(d.inst), port: outP, lastSeen: Date.now() };
                trace.push(`Delivered to ${d.inst.props?.label || d.inst.id} (${dIp})`);
                return { ok: true, target: d.inst, portId: d.portId, hops: d.hops, trace, rttMs: Math.max(1, d.hops.length * 2) };
              }
            }
          }
        }

        // Not in local L2 segment: forward via a discovered L3 Router (default gateway)
        for (const rDeliv of routersFound) {
          const router = rDeliv.inst;
          const rSt = this.ensureState(router);
          const rInfo = this._getRouterLanIps(router);
          const natSrcIp = (router.props?.natEnabled !== false && rDeliv.portId !== 'WAN')
            ? rInfo.wanIp
            : curSrcIp;
          const nextInLan = _sameSubnet(resolvedDstIp, rInfo.lanIp, rInfo.lanSubnet);
          const nextIf = nextInLan ? 'LAN' : 'WAN';
          rSt.arpTable[curSrcIp] = { mac: curSrcMac, port: rDeliv.portId, lastSeen: Date.now() };
          trace.push(`Router(${router.props?.label || router.id}): L3 Route ${curSrcIp} -> ${resolvedDstIp} via ${nextIf} (TTL=${curTtl - 1})`);
          this._pushLog(router, `L3 Forward ${curSrcIp} -> ${resolvedDstIp} via ${nextIf} (TTL ${curTtl - 1})`);

          const sub = deliverToRouterOrEndpoint(router, natSrcIp, this.getDeviceMac(router), curTtl - 1, null);
          if (sub.ok) {
            return sub;
          }
        }

        return { ok: false, error: `Destination host ${dstIp} unreachable`, trace };
      };

      const result = deliverToRouterOrEndpoint(srcInst, srcIp, srcMac, maxTtl, null);

      this._logPacket({
        protocol,
        from: `${srcInst.props?.hostname || srcInst.props?.label || srcIp}`,
        to: `${dstIp}`,
        fromInstId: srcInst.id,
        toInstId: result.target ? result.target.id : 'all',
        len: opts.len || 64,
        payload: opts.payload || `${protocol.toUpperCase()} ${srcIp} -> ${dstIp}`,
        status: result.ok ? 'OK' : 'DROP',
        meta: {
          srcIp,
          dstIp: resolvedDstIp,
          hops: result.hops || [],
          trace: result.trace || trace,
        },
      });

      return result;
    }

    /**
     * Ping (ICMP Echo Request / Reply) from source device to destination IP/hostname
     */
    ping(srcInst, dstIpOrHost, canvas) {
      const c = canvas || this._getCanvas();
      const targetIp = String(dstIpOrHost || '').trim();
      if (!targetIp) return { ok: false, error: 'Missing target IP or hostname', trace: [] };

      this._pushLog(srcInst, `PING ${targetIp} (ICMP Echo Request)`);
      const res = this.routePacket({
        srcInst,
        dstIp: targetIp,
        protocol: 'ethernet',
        payload: `ICMP Echo Request -> ${targetIp}`,
        len: 64,
        canvas: c,
      });

      if (res.ok && res.target) {
        this._pushLog(res.target, `ICMP Echo Reply -> ${this.getDeviceIp(srcInst)}`);
        this._pushLog(srcInst, `Reply from ${this.getDeviceIp(res.target)}: bytes=64 time=${res.rttMs}ms hops=${(res.hops || []).length}`);
        this._logPacket({
          protocol: 'ethernet',
          from: this.getDeviceIp(res.target) || res.target.id,
          to: this.getDeviceIp(srcInst) || srcInst.id,
          fromInstId: res.target.id,
          toInstId: srcInst.id,
          len: 64,
          payload: `ICMP Echo Reply (ttl=64, time=${res.rttMs}ms)`,
          status: 'OK',
        });
      } else {
        this._pushLog(srcInst, `Request timed out / ${res.error || 'Unreachable'}`);
      }
      return res;
    }

    /**
     * Request DHCP lease for a client device from reachable Router(s)
     */
    requestDhcpLease(clientInst, canvas) {
      const c = canvas || this._getCanvas();
      this.rebuildLinks(c);
      const comps = this._getComponents(c);
      const clientMac = this.getDeviceMac(clientInst);
      const hostname = clientInst.props?.hostname || clientInst.props?.label || clientInst.id;

      // Search L2 domain from client's port(s), or fallback to any active router with DHCP enabled for w5500
      let router = null;
      const outPorts = this._getPortIds(clientInst).filter(p => this.ensureState(clientInst).ports[p]?.up);
      for (const p of outPorts) {
        const res = this._traverseL2FromPort(clientInst, p, {
          srcMac: clientMac,
          dstMac: 'FF:FF:FF:FF:FF:FF',
          protocol: 'ethernet',
        }, c);
        const found = res.deliveries.find(d => d.inst.type === 'network_router' && d.inst.props?.dhcpEnabled !== false);
        if (found) {
          router = found.inst;
          break;
        }
      }

      if (!router && clientInst.type === 'w5500_module') {
        router = comps.find(comp =>
          comp.type === 'network_router' &&
          this._isDevicePowered(comp) &&
          comp.props?.dhcpEnabled !== false
        ) || null;
      }

      if (!router) {
        this._pushLog(clientInst, 'DHCPDISCOVER failed: No reachable DHCP Router');
        return { ok: false, error: 'No reachable DHCP server' };
      }

      const lease = this.allocateDhcpIp(router, clientMac, hostname);
      if (!lease.ok) return lease;

      if (clientInst.props) {
        clientInst.props.ipAddress = lease.ip;
        clientInst.props.subnet = lease.subnet;
        clientInst.props.gateway = lease.gateway;
        clientInst.props.dns = lease.dns;
      }

      this._pushLog(clientInst, `DHCPACK: IP=${lease.ip}, GW=${lease.gateway}, Mask=${lease.subnet}`);
      this._logPacket({
        protocol: 'ethernet',
        from: lease.gateway + ':67',
        to: lease.ip + ':68',
        fromInstId: router.id,
        toInstId: clientInst.id,
        len: 300,
        payload: `DHCP ACK: ${lease.ip} -> ${clientMac} (${hostname})`,
        status: 'OK',
      });

      return lease;
    }

    allocateDhcpIp(routerInst, clientMac, hostname) {
      const rSt = this.ensureState(routerInst);
      const mac = _normMac(clientMac);
      const rInfo = this._getRouterLanIps(routerInst);
      const p = routerInst.props || {};
      const startIp = p.dhcpStart || '192.168.1.100';
      const endIp = p.dhcpEnd || '192.168.1.200';

      const now = Date.now();
      for (const [mKey, lease] of Object.entries(rSt.dhcpLeases)) {
        if (lease && lease.expiresAt && now > lease.expiresAt) {
          delete rSt.dhcpLeases[mKey];
        }
      }

      if (rSt.dhcpLeases[mac]) {
        rSt.dhcpLeases[mac].lastRenewed = now;
        rSt.dhcpLeases[mac].expiresAt = now + 3600 * 1000;
        return {
          ok: true,
          ip: rSt.dhcpLeases[mac].ip,
          subnet: rInfo.lanSubnet,
          gateway: rInfo.lanIp,
          dns: rInfo.lanIp,
          routerId: routerInst.id,
        };
      }

      const startInt = _ipToInt(startIp);
      const endInt = _ipToInt(endIp);
      const used = new Set(Object.values(rSt.dhcpLeases).map(l => l.ip));
      // Also exclude existing static IPs on canvas
      for (const c of this._getComponents()) {
        const ip = this.getDeviceIp(c);
        if (ip) used.add(ip);
      }

      let chosen = null;
      for (let n = startInt; n <= endInt; n++) {
        const candidate = _intToIp(n);
        if (!used.has(candidate)) {
          chosen = candidate;
          break;
        }
      }

      if (!chosen) {
        return { ok: false, error: 'DHCP address pool exhausted' };
      }

      rSt.dhcpLeases[mac] = {
        ip: chosen,
        mac,
        hostname: hostname || mac,
        assignedAt: Date.now(),
        expiresAt: Date.now() + 3600 * 1000,
      };
      rSt.arpTable[chosen] = { mac, port: 'LAN', lastSeen: Date.now() };
      this._pushLog(routerInst, `DHCP Lease: ${chosen} assigned to ${hostname || mac} (${mac})`);

      return {
        ok: true,
        ip: chosen,
        subnet: rInfo.lanSubnet,
        gateway: rInfo.lanIp,
        dns: rInfo.lanIp,
        routerId: routerInst.id,
      };
    }

    /**
     * Handle an HTTP request targeting a network_server instance
     */
    handleServerHttp(serverInst, req) {
      const st = this.ensureState(serverInst);
      const p = serverInst.props || {};
      const method = String(req?.method || 'GET').toUpperCase();
      const rawPath = String(req?.path || '/');
      const pathOnly = rawPath.split('?')[0] || '/';
      const queryStr = rawPath.includes('?') ? rawPath.split('?')[1] : '';

      st.requestCount++;
      this._touchPort(serverInst, 'ETH0', 'rx');
      this._touchPort(serverInst, 'ETH0', 'tx');

      const ip = this.getDeviceIp(serverInst);
      const hostname = p.hostname || p.label || 'ardusim-server';
      const mode = p.serverMode || 'HTTP';

      this._pushLog(serverInst, `${method} ${rawPath} from ${req?.clientIp || 'client'}`);

      let statusCode = 200;
      let contentType = 'text/html';
      let body = '';

      if (pathOnly === '/api/status' || pathOnly === '/status') {
        contentType = 'application/json';
        const statusObj = {
          status: 'ok',
          server: hostname,
          ip,
          port: this.getEffectiveServerPort(serverInst),
          mode,
          requests: st.requestCount,
          uptimeSec: Math.round((Date.now() - st.bootTime) / 1000),
          lastPost: st.lastPostData,
        };
        if (mode === 'MQTT_BROKER') {
          statusObj.mqtt = {
            clients: Array.from(st.mqtt.clients.keys()),
            subscriptions: Array.from(st.mqtt.subs.entries()).map(([cid, set]) => ({ clientId: cid, topics: Array.from(set) })),
            retainedCount: st.mqtt.retained.size,
            messageCount: st.mqtt.msgCount,
            recentMessages: st.mqtt.messages.slice(0, 10),
          };
        }
        body = JSON.stringify(statusObj, null, 2);
      } else if (pathOnly === '/api/data' && (method === 'POST' || method === 'PUT')) {
        st.lastPostData = req?.body || queryStr || '';
        contentType = 'application/json';
        body = JSON.stringify({ ok: true, stored: st.lastPostData, requests: st.requestCount });
      } else if (pathOnly === '/echo' || mode === 'ECHO') {
        contentType = 'text/plain';
        body = req?.body || queryStr || `ECHO from ${hostname} (${ip}) @ ${rawPath}`;
      } else if (mode === 'MQTT_BROKER') {
        const effPort = this.getEffectiveServerPort(serverInst);
        const clientList = Array.from(st.mqtt.clients.values())
          .map(c => `<li><b>${c.clientId}</b> (${Array.from(st.mqtt.subs.get(c.clientId) || []).join(', ') || 'no subs'})</li>`)
          .join('') || '<li>No clients connected</li>';
        const msgRows = st.mqtt.messages.slice(0, 12)
          .map(m => `<tr><td>${m.topic}</td><td>${m.payload}</td><td>${m.from}</td></tr>`)
          .join('') || '<tr><td colspan="3">No messages published yet</td></tr>';
        body = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>MQTT Broker - ${hostname}</title>` +
          `<style>body{margin:0;font-family:system-ui,sans-serif;background:#0b1220;color:#e2e8f0;padding:24px}` +
          `.card{max-width:640px;margin:0 auto;background:#111c33;border:1px solid #1e3a5f;border-radius:12px;padding:20px}` +
          `h1{margin:0 0 8px;color:#38bdf8;font-size:19px}.meta{display:flex;gap:10px;flex-wrap:wrap;font-size:12px;color:#94a3b8;margin-bottom:14px}` +
          `.pill{background:#0f172a;border:1px solid #334155;padding:3px 9px;border-radius:999px;color:#34d399}` +
          `table{width:100%;border-collapse:collapse;font-family:monospace;font-size:12px;margin-top:8px}` +
          `th,td{padding:5px 8px;border-bottom:1px solid #1e293b;text-align:left}th{color:#94a3b8}</style></head><body>` +
          `<div class="card"><h1>MQTT Local Broker: ${hostname}</h1>` +
          `<div class="meta"><span class="pill">MQTT:${effPort}</span><span>IP: ${ip}</span><span>Clients: ${st.mqtt.clients.size}</span><span>Messages: ${st.mqtt.msgCount}</span></div>` +
          `<h3>Connected Clients</h3><ul>${clientList}</ul>` +
          `<h3>Recent Messages</h3><table><tr><th>Topic</th><th>Payload</th><th>From</th></tr>${msgRows}</table>` +
          `<p style="margin-top:14px;font-size:12px;"><a style="color:#38bdf8" href="/api/status">JSON /api/status</a></p>` +
          `</div></body></html>`;
      } else if (mode === 'JSON_API') {
        contentType = 'application/json';
        body = p.responseBody && p.responseBody.trim().startsWith('{')
          ? p.responseBody
          : JSON.stringify({
              service: hostname,
              ip,
              path: pathOnly,
              requests: st.requestCount,
              message: p.responseBody || 'Hello from ArduSim JSON Server',
            }, null, 2);
      } else {
        // Default HTML server response
        const custom = (p.responseBody || '').trim();
        if (custom && (custom.includes('<') || pathOnly !== '/')) {
          body = custom
            .replace(/\{\{ip\}\}/g, ip)
            .replace(/\{\{hostname\}\}/g, hostname)
            .replace(/\{\{requests\}\}/g, String(st.requestCount))
            .replace(/\{\{path\}\}/g, pathOnly);
        } else {
          const msg = custom || 'ArduSim Network Server is online and serving requests.';
          body = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${hostname}</title>` +
            `<style>body{margin:0;font-family:system-ui,sans-serif;background:#0b1220;color:#e2e8f0;padding:28px}` +
            `.card{max-width:560px;margin:0 auto;background:#111c33;border:1px solid #1e3a5f;border-radius:12px;padding:22px}` +
            `h1{margin:0 0 8px;color:#38bdf8;font-size:20px}.meta{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:#94a3b8;margin-bottom:14px}` +
            `.pill{background:#0f172a;border:1px solid #334155;padding:3px 9px;border-radius:999px;color:#34d399}` +
            `a{color:#38bdf8;text-decoration:none;margin-right:12px;font-size:13px}</style></head><body>` +
            `<div class="card"><h1>${hostname}</h1>` +
            `<div class="meta"><span class="pill">ONLINE</span><span>IP: ${ip}:${p.port || 80}</span><span>Requests: ${st.requestCount}</span></div>` +
            `<p>${msg}</p>` +
            `<div><a href="/">Home</a><a href="/api/status">JSON /api/status</a><a href="/echo?msg=hello">Echo Test</a></div>` +
            `</div></body></html>`;
        }
      }

      return {
        code: statusCode,
        type: contentType,
        content: body,
        headers: {
          'Content-Type': contentType,
          'Server': `ArduSim-Server/${hostname}`,
          'Connection': 'close',
        },
      };
    }

    /**
     * Send HTTP request from a client node (network_pc, HTTPClient, or WebBrowser) through topology
     */
    sendHttpRequest(opts) {
      const canvas = opts.canvas || this._getCanvas();
      const urlStr = String(opts.url || '').trim();
      let host = opts.host || '';
      let port = Number(opts.port) || 80;
      let path = opts.path || '/';

      if (urlStr) {
        try {
          const parsed = new URL(urlStr.startsWith('http') ? urlStr : `http://${urlStr}`);
          host = parsed.hostname;
          port = Number(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80);
          path = (parsed.pathname || '/') + (parsed.search || '');
        } catch {
          return { ok: false, code: -1, error: 'Invalid URL' };
        }
      }

      const method = String(opts.method || 'GET').toUpperCase();
      const targetEp = this._findEndpointByHostOrIp(host, canvas);

      // If client is on canvas, route through L2/L3 topology first
      if (opts.srcInst) {
        const routeRes = this.routePacket({
          srcInst: opts.srcInst,
          dstIp: host,
          protocol: 'http',
          payload: `${method} ${path} HTTP/1.1 (Host: ${host})`,
          len: 128 + (opts.body ? String(opts.body).length : 0),
          canvas,
        });
        if (!routeRes.ok) {
          return { ok: false, code: -1, error: routeRes.error, trace: routeRes.trace };
        }
      }

      if (targetEp && targetEp.inst.type === 'network_server') {
        const srvPort = this.getEffectiveServerPort(targetEp.inst);
        if (port !== srvPort) {
          return { ok: false, code: -1, error: `Connection refused on port ${port} (listening on ${srvPort})` };
        }
        const resp = this.handleServerHttp(targetEp.inst, {
          method,
          path,
          body: opts.body,
          clientIp: opts.srcInst ? this.getDeviceIp(opts.srcInst) : 'Browser',
        });
        this._logPacket({
          protocol: 'http',
          from: `${this.getDeviceIp(targetEp.inst)}:${port}`,
          to: opts.srcInst ? this.getDeviceIp(opts.srcInst) : 'Browser',
          fromInstId: targetEp.inst.id,
          toInstId: opts.srcInst ? opts.srcInst.id : 'Browser',
          len: resp.content.length,
          payload: `HTTP/1.1 ${resp.code} OK (${resp.type})`,
          status: 'OK',
        });
        return { ok: true, ...resp };
      }

      // Check _ethernetBus.servers (e.g., W5500 EthernetServer on Arduino)
      const bus = global._ethernetBus;
      if (bus && bus.servers) {
        const srvEntry = bus.servers[`${host}:${port}`] || bus.servers[`:${port}`] || bus.servers[String(port)];
        if (srvEntry && typeof srvEntry.onConnect === 'function') {
          return {
            ok: true,
            code: 200,
            type: 'text/plain',
            content: `Connected to EthernetServer at ${host}:${port}`,
            isEthernetServer: true,
            serverEntry: srvEntry,
          };
        }
      }

      return { ok: false, code: -1, error: `No simulated server at ${host}:${port}` };
    }

    /* ─────────────────────── Local MQTT Broker Engine ─────────────────────── */

    /**
     * Locate a powered network_server running in MQTT_BROKER mode matching host/ip and port.
     */
    findMqttBroker(hostOrIp, port, canvas) {
      const comps = this._getComponents(canvas);
      const target = String(hostOrIp || '').trim().toLowerCase();
      const targetPort = port != null ? Number(port) : 1883;
      const brokers = comps.filter(c =>
        c.type === 'network_server' &&
        this._isDevicePowered(c) &&
        c.props?.serverMode === 'MQTT_BROKER'
      );
      if (brokers.length === 0) return null;

      for (const b of brokers) {
        const effPort = this.getEffectiveServerPort(b);
        if (targetPort && effPort !== targetPort) continue;
        const ip = this.getDeviceIp(b).toLowerCase();
        const hn = String(b.props?.hostname || b.props?.label || '').trim().toLowerCase();
        if (!target || target === ip || (hn && target === hn)) {
          return b;
        }
        if ((target === 'localhost' || target === '127.0.0.1') && brokers.length === 1) {
          return b;
        }
      }
      return null;
    }

    mqttConnect(brokerInst, clientId, deliverFn, meta) {
      if (!brokerInst || !this._isDevicePowered(brokerInst)) {
        return { ok: false, error: 'MQTT broker offline' };
      }
      const st = this.ensureState(brokerInst);
      const cid = String(clientId || `Client_${Math.random().toString(36).slice(2, 8)}`);
      this._touchPort(brokerInst, 'ETH0', 'rx');
      this._touchPort(brokerInst, 'ETH0', 'tx');

      st.mqtt.clients.set(cid, {
        clientId: cid,
        ip: meta?.ip || '',
        boardIndex: meta?.boardIndex != null ? meta.boardIndex : null,
        srcInstId: meta?.srcInstId || null,
        connectedAt: Date.now(),
        deliver: typeof deliverFn === 'function' ? deliverFn : null,
      });
      if (!st.mqtt.subs.has(cid)) {
        st.mqtt.subs.set(cid, new Set());
      }
      this._pushLog(brokerInst, `MQTT CONNECT: "${cid}"`);
      this._logPacket({
        protocol: 'mqtt',
        from: cid,
        to: `${this.getDeviceIp(brokerInst)}:${this.getEffectiveServerPort(brokerInst)}`,
        fromInstId: meta?.srcInstId || (meta?.boardIndex != null ? meta.boardIndex : 0),
        toInstId: brokerInst.id,
        len: 16,
        payload: `CONNECT clientId=${cid}`,
        status: 'OK',
        meta: { type: 'CONNECT', clientId: cid },
      });
      return { ok: true, clientId: cid, brokerId: brokerInst.id };
    }

    mqttDisconnect(brokerInst, clientId) {
      if (!brokerInst) return false;
      const st = this.ensureState(brokerInst);
      const cid = String(clientId || '');
      const existed = st.mqtt.clients.delete(cid);
      st.mqtt.subs.delete(cid);
      if (existed) {
        this._pushLog(brokerInst, `MQTT DISCONNECT: "${cid}"`);
      }
      return existed;
    }

    mqttSubscribe(brokerInst, clientId, topicFilter, deliverFn) {
      if (!brokerInst || !this._isDevicePowered(brokerInst)) return false;
      const st = this.ensureState(brokerInst);
      const cid = String(clientId || '');
      const filter = String(topicFilter || '').trim();
      if (!filter) return false;

      const clientEntry = st.mqtt.clients.get(cid);
      if (clientEntry && typeof deliverFn === 'function') {
        clientEntry.deliver = deliverFn;
      } else if (!clientEntry) {
        this.mqttConnect(brokerInst, cid, deliverFn, {});
      }

      if (!st.mqtt.subs.has(cid)) st.mqtt.subs.set(cid, new Set());
      st.mqtt.subs.get(cid).add(filter);
      this._touchPort(brokerInst, 'ETH0', 'rx');
      this._pushLog(brokerInst, `MQTT SUBSCRIBE: "${cid}" -> "${filter}"`);

      // Deliver matching retained messages immediately per MQTT spec
      const deliver = st.mqtt.clients.get(cid)?.deliver;
      if (typeof deliver === 'function') {
        for (const [rTopic, rMsg] of st.mqtt.retained.entries()) {
          if (_mqttMatchTopic(filter, rTopic)) {
            try { deliver(rTopic, rMsg.payload, rMsg); } catch { /* noop */ }
          }
        }
      }
      return true;
    }

    mqttUnsubscribe(brokerInst, clientId, topicFilter) {
      if (!brokerInst) return false;
      const st = this.ensureState(brokerInst);
      const set = st.mqtt.subs.get(String(clientId || ''));
      if (!set) return false;
      const removed = set.delete(String(topicFilter || '').trim());
      if (removed) {
        this._pushLog(brokerInst, `MQTT UNSUBSCRIBE: "${clientId}" -> "${topicFilter}"`);
      }
      return removed;
    }

    mqttPublish(brokerInst, clientId, topic, payload, opts) {
      if (!brokerInst || !this._isDevicePowered(brokerInst)) {
        return { ok: false, delivered: 0, error: 'MQTT broker offline' };
      }
      const st = this.ensureState(brokerInst);
      const t = String(topic || '').trim();
      if (!t) return { ok: false, delivered: 0, error: 'Empty topic' };

      const msg = Array.isArray(payload)
        ? payload.join('').replace(/\0+$/, '')
        : String(payload ?? '');
      const retain = !!(opts && opts.retain);
      const fromId = String(clientId || 'broker');

      this._touchPort(brokerInst, 'ETH0', 'rx');
      st.requestCount++;
      st.mqtt.msgCount++;

      const record = { topic: t, payload: msg, from: fromId, retain, ts: Date.now() };
      st.mqtt.messages.unshift(record);
      if (st.mqtt.messages.length > 50) st.mqtt.messages.length = 50;

      if (retain) {
        if (msg === '') st.mqtt.retained.delete(t);
        else st.mqtt.retained.set(t, record);
      }

      this._pushLog(brokerInst, `MQTT PUB "${t}" -> ${msg}${retain ? ' [retain]' : ''} (from ${fromId})`);

      // Optional topology hop animation if source device is wired
      if (opts?.srcInst) {
        this.routePacket({
          srcInst: opts.srcInst,
          dstIp: this.getDeviceIp(brokerInst),
          protocol: 'mqtt',
          payload: `PUBLISH ${t}: ${msg}`,
          len: msg.length,
        });
      } else {
        this._logPacket({
          protocol: 'mqtt',
          from: fromId,
          to: `${this.getDeviceIp(brokerInst)}:${this.getEffectiveServerPort(brokerInst)}`,
          fromInstId: opts?.fromBoard != null ? opts.fromBoard : 0,
          toInstId: brokerInst.id,
          len: msg.length,
          payload: `${t} -> ${msg}`,
          status: 'OK',
          meta: { topic: t, type: 'PUBLISH', retain },
        });
      }

      let delivered = 0;
      for (const [subCid, filters] of st.mqtt.subs.entries()) {
        const cli = st.mqtt.clients.get(subCid);
        if (!cli || typeof cli.deliver !== 'function') continue;
        let matched = false;
        for (const f of filters) {
          if (_mqttMatchTopic(f, t)) {
            matched = true;
            break;
          }
        }
        if (matched) {
          this._touchPort(brokerInst, 'ETH0', 'tx');
          delivered++;
          try {
            cli.deliver(t, msg, record);
          } catch { /* noop */ }
        }
      }

      return { ok: true, delivered, topic: t, payload: msg };
    }

    /**
     * Resolve local HTTP URLs for HTTPClient or WebBrowser without triggering real network fetch()
     */
    resolveLocalHttpUrl(urlStr) {
      if (!urlStr) return null;
      try {
        const parsed = new URL(urlStr.startsWith('http') ? urlStr : `http://${urlStr}`);
        const host = parsed.hostname;
        const ep = this._findEndpointByHostOrIp(host);
        if (ep && ep.inst.type === 'network_server') {
          return { host, port: Number(parsed.port) || 80, path: (parsed.pathname || '/') + (parsed.search || ''), inst: ep.inst };
        }
      } catch { /* ignore */ }
      return null;
    }

    /**
     * Register active network_server instances onto _ethernetBus.servers so EthernetClient & WebBrowser find them
     */
    registerServerOnBus(inst, sim) {
      const isRunning = !!(sim && sim.isRunning);
      const bus = global._ethernetBus || (global._ethernetBus = { devices: {}, servers: {}, pulseActivity() {} });
      if (!bus.servers) bus.servers = {};
      if (!bus.devices) bus.devices = {};

      const ip = this.getDeviceIp(inst);
      const port = Number(inst.props?.port) || 80;
      const hostname = (inst.props?.hostname || '').trim().toLowerCase();
      const powered = this._isDevicePowered(inst);

      if (isRunning && powered) {
        const st = this.ensureState(inst);
        bus.devices[inst.id] = {
          id: inst.id,
          ipAddress: ip,
          mac: this.getDeviceMac(inst),
          gateway: this.getDeviceGateway(inst),
          subnet: this.getDeviceSubnet(inst),
          cableConnected: true,
          lastActivity: st.lastActivity || 0,
        };
        const selfEngine = this;
        const entry = {
          isNetworkServer: true,
          instId: inst.id,
          ip,
          port,
          hostname,
          onConnect(fromClient) {
            if (!fromClient) return;
            fromClient._serverEntry = entry;
            if (!fromClient._outBuffer) return;
            const rawReq = fromClient._outBuffer;
            const firstLine = rawReq.split(/\r?\n/)[0] || 'GET / HTTP/1.1';
            const parts = firstLine.split(/\s+/);
            const method = parts[0] || 'GET';
            const path = parts[1] || '/';
            const resp = selfEngine.handleServerHttp(inst, { method, path, clientIp: 'EthernetClient' });
            fromClient._inBuffer =
              `HTTP/1.1 ${resp.code} OK\r\n` +
              `Content-Type: ${resp.type}\r\n` +
              `Server: ArduSim-Server\r\n` +
              `Connection: close\r\n\r\n` +
              resp.content;
            fromClient._inPos = 0;
            fromClient._simulatedResponseSent = true;
          },
          handleHttp(method, path, body, clientIp) {
            return selfEngine.handleServerHttp(inst, { method, path, body, clientIp });
          },
        };
        bus.servers[`${ip}:${port}`] = entry;
        if (hostname) bus.servers[`${hostname}:${port}`] = entry;
      } else {
        delete bus.devices[inst.id];
        if (bus.servers[`${ip}:${port}`]?.instId === inst.id) {
          delete bus.servers[`${ip}:${port}`];
        }
        if (hostname && bus.servers[`${hostname}:${port}`]?.instId === inst.id) {
          delete bus.servers[`${hostname}:${port}`];
        }
      }
    }
  }

  const instance = new NetworkTopologyEngine();
  global.NetworkTopology = instance;

  /**
   * Floating interactive Network Device Console & Inspector Modal
   */
  const NetworkDeviceModal = {
    _el: null,
    _inst: null,
    _refreshTimer: null,

    open(inst) {
      if (!inst || typeof document === 'undefined') return;
      this._inst = inst;
      instance.rebuildLinks();
      this._ensureDom();
      this.render();
      this._el.style.display = 'flex';
      if (this._refreshTimer) clearInterval(this._refreshTimer);
      this._refreshTimer = setInterval(() => {
        if (this._el && this._el.style.display !== 'none' && this._inst) {
          this.renderDynamic();
        }
      }, 600);
    },

    close() {
      if (this._el) this._el.style.display = 'none';
      if (this._refreshTimer) {
        clearInterval(this._refreshTimer);
        this._refreshTimer = null;
      }
      this._inst = null;
    },

    _ensureDom() {
      if (this._el) return;
      const el = document.createElement('div');
      el.id = 'network-device-modal';
      el.style.cssText = [
        'position:fixed', 'right:24px', 'top:72px', 'width:430px', 'max-width:94vw',
        'max-height:82vh', 'background:#0f172a', 'color:#e2e8f0',
        'border:1px solid #334155', 'border-radius:12px',
        'box-shadow:0 20px 45px rgba(0,0,0,0.55)', 'z-index:9999',
        'display:none', 'flex-direction:column', 'overflow:hidden',
        'font-family:system-ui,-apple-system,sans-serif', 'font-size:12px',
      ].join(';');
      el.innerHTML =
        '<div id="ndm-header" style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#1e293b;border-bottom:1px solid #334155;cursor:move;user-select:none;">' +
          '<div style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px;">' +
            '<span id="ndm-icon">🌐</span>' +
            '<span id="ndm-title">Network Device</span>' +
          '</div>' +
          '<div style="display:flex;gap:6px;align-items:center;">' +
            '<button id="ndm-power-btn" type="button" style="padding:3px 8px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#34d399;cursor:pointer;font-size:11px;font-weight:600;">PWR ON</button>' +
            '<button id="ndm-props-btn" type="button" style="padding:3px 8px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#94a3b8;cursor:pointer;font-size:11px;">Props</button>' +
            '<button id="ndm-close-btn" type="button" style="padding:2px 8px;border-radius:6px;border:none;background:transparent;color:#94a3b8;cursor:pointer;font-size:16px;line-height:1;">&times;</button>' +
          '</div>' +
        '</div>' +
        '<div id="ndm-body" style="padding:12px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:10px;"></div>';

      document.body.appendChild(el);
      this._el = el;

      el.querySelector('#ndm-close-btn').onclick = () => this.close();
      el.querySelector('#ndm-props-btn').onclick = () => {
        const cur = this._inst;
        if (cur && global.App && typeof global.App.openPropsModal === 'function') {
          global.App.openPropsModal(cur);
        }
      };
      el.querySelector('#ndm-power-btn').onclick = () => {
        if (!this._inst) return;
        this._inst.props = this._inst.props || {};
        this._inst.props.powered = this._inst.props.powered === false;
        instance.rebuildLinks();
        if (global.CircuitCanvas && global.CircuitCanvas.render) global.CircuitCanvas.render();
        this.render();
      };

      // Draggable header
      const hdr = el.querySelector('#ndm-header');
      let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
      hdr.addEventListener('mousedown', (e) => {
        if (e.target.tagName === 'BUTTON') return;
        dragging = true;
        sx = e.clientX;
        sy = e.clientY;
        const rect = el.getBoundingClientRect();
        ox = rect.left;
        oy = rect.top;
        el.style.right = 'auto';
        el.style.left = `${ox}px`;
        el.style.top = `${oy}px`;
      });
      document.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        el.style.left = `${Math.max(0, ox + (e.clientX - sx))}px`;
        el.style.top = `${Math.max(0, oy + (e.clientY - sy))}px`;
      });
      document.addEventListener('mouseup', () => { dragging = false; });
    },

    _esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    },

    render() {
      if (!this._el || !this._inst) return;
      const inst = this._inst;
      const defs = global.ArduinoComponents && global.ArduinoComponents.COMPONENT_DEFS;
      const def = defs && defs[inst.type];
      const powered = instance._isDevicePowered(inst);

      this._el.querySelector('#ndm-icon').textContent = def?.icon || '🌐';
      this._el.querySelector('#ndm-title').textContent = (inst.props?.label || def?.name || inst.type);
      const pwrBtn = this._el.querySelector('#ndm-power-btn');
      pwrBtn.textContent = powered ? 'PWR ON' : 'PWR OFF';
      pwrBtn.style.color = powered ? '#34d399' : '#f87171';

      const body = this._el.querySelector('#ndm-body');
      let controlsHtml = '';
      if (inst.type === 'network_pc') {
        const targetIp = inst.props?.targetIp || '192.168.1.10';
        const targetPort = inst.props?.targetPort || 80;
        const targetPath = inst.props?.targetPath || '/';
        controlsHtml =
          '<div style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:10px;">' +
            '<div style="font-weight:600;color:#38bdf8;margin-bottom:6px;">Network Terminal</div>' +
            '<div style="display:grid;grid-template-columns:1fr 64px 86px;gap:6px;margin-bottom:8px;">' +
              '<input id="ndm-pc-target" type="text" value="' + this._esc(targetIp) + '" placeholder="Target IP / Host" style="padding:5px 7px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:monospace;font-size:11px;">' +
              '<input id="ndm-pc-port" type="number" value="' + this._esc(targetPort) + '" placeholder="Port" style="padding:5px 7px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:monospace;font-size:11px;">' +
              '<input id="ndm-pc-path" type="text" value="' + this._esc(targetPath) + '" placeholder="/path" style="padding:5px 7px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:monospace;font-size:11px;">' +
            '</div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
              '<button id="ndm-btn-ping" type="button" style="padding:5px 10px;border-radius:6px;border:none;background:#0284c7;color:#fff;font-weight:600;cursor:pointer;">Ping</button>' +
              '<button id="ndm-btn-http" type="button" style="padding:5px 10px;border-radius:6px;border:none;background:#059669;color:#fff;font-weight:600;cursor:pointer;">HTTP GET</button>' +
              '<button id="ndm-btn-dhcp" type="button" style="padding:5px 10px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer;">DHCP Renew</button>' +
            '</div>' +
            '<pre id="ndm-pc-out" style="margin:8px 0 0;padding:8px;background:#020617;border:1px solid #1e293b;border-radius:6px;color:#a5f3fc;font-family:monospace;font-size:11px;white-space:pre-wrap;max-height:130px;overflow-y:auto;">Ready.</pre>' +
          '</div>';
      } else if (inst.type === 'network_server') {
        const ip = instance.getDeviceIp(inst);
        const port = instance.getEffectiveServerPort(inst);
        const isMqtt = inst.props?.serverMode === 'MQTT_BROKER';
        if (isMqtt) {
          controlsHtml =
            '<div style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:10px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
                '<span style="font-weight:600;color:#f472b6;">MQTT Local Broker (Port ' + this._esc(port) + ')</span>' +
                '<button id="ndm-btn-open-browser" type="button" style="padding:4px 9px;border-radius:6px;border:none;background:#7c3aed;color:#fff;font-weight:600;cursor:pointer;font-size:11px;">Dashboard</button>' +
              '</div>' +
              '<div style="font-family:monospace;font-size:11px;color:#94a3b8;margin-bottom:6px;">Broker: ' + this._esc(ip) + ':' + this._esc(port) + ' (' + this._esc(inst.props?.hostname || 'broker.lan') + ')</div>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;">' +
                '<input id="ndm-mqtt-topic" type="text" value="ardusim/test" placeholder="Topic (e.g. home/temp)" style="padding:5px 7px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:monospace;font-size:11px;">' +
                '<input id="ndm-mqtt-payload" type="text" value="ON" placeholder="Payload" style="padding:5px 7px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:monospace;font-size:11px;">' +
              '</div>' +
              '<div style="display:flex;justify-content:space-between;align-items:center;">' +
                '<label style="display:flex;align-items:center;gap:5px;font-size:11px;color:#cbd5e1;cursor:pointer;"><input id="ndm-mqtt-retain" type="checkbox"> Retain</label>' +
                '<button id="ndm-btn-mqtt-pub" type="button" style="padding:4px 10px;border-radius:6px;border:none;background:#db2777;color:#fff;font-weight:600;cursor:pointer;">Publish Message</button>' +
              '</div>' +
            '</div>';
        } else {
          const bodyVal = inst.props?.responseBody || 'ArduSim Network Server is online and serving requests.';
          controlsHtml =
            '<div style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:10px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
                '<span style="font-weight:600;color:#38bdf8;">Server Response Body</span>' +
                '<button id="ndm-btn-open-browser" type="button" style="padding:4px 9px;border-radius:6px;border:none;background:#7c3aed;color:#fff;font-weight:600;cursor:pointer;font-size:11px;">Open in Browser</button>' +
              '</div>' +
              '<div style="font-family:monospace;font-size:11px;color:#94a3b8;margin-bottom:6px;">URL: http://' + this._esc(ip) + ':' + this._esc(port) + '/</div>' +
              '<textarea id="ndm-srv-body" rows="4" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-family:monospace;font-size:11px;resize:vertical;">' + this._esc(bodyVal) + '</textarea>' +
              '<div style="margin-top:6px;display:flex;justify-content:flex-end;">' +
                '<button id="ndm-btn-save-srv" type="button" style="padding:4px 10px;border-radius:6px;border:none;background:#0284c7;color:#fff;font-weight:600;cursor:pointer;">Save Response</button>' +
              '</div>' +
            '</div>';
        }
      }

      body.innerHTML =
        '<div id="ndm-dynamic"></div>' +
        controlsHtml +
        '<div style="background:#020617;border:1px solid #1e293b;border-radius:8px;padding:8px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
            '<span style="font-weight:600;color:#94a3b8;">Activity Log</span>' +
            '<button id="ndm-btn-clear-log" type="button" style="padding:2px 6px;border-radius:4px;border:1px solid #334155;background:transparent;color:#94a3b8;cursor:pointer;font-size:10px;">Clear</button>' +
          '</div>' +
          '<pre id="ndm-log" style="margin:0;font-family:monospace;font-size:10.5px;color:#cbd5e1;white-space:pre-wrap;max-height:130px;overflow-y:auto;"></pre>' +
        '</div>';

      if (inst.type === 'network_pc') {
        const getInputs = () => {
          const target = body.querySelector('#ndm-pc-target').value.trim();
          const port = parseInt(body.querySelector('#ndm-pc-port').value, 10) || 80;
          const path = body.querySelector('#ndm-pc-path').value.trim() || '/';
          inst.props = inst.props || {};
          inst.props.targetIp = target;
          inst.props.targetPort = port;
          inst.props.targetPath = path;
          return { target, port, path };
        };
        const outEl = body.querySelector('#ndm-pc-out');

        body.querySelector('#ndm-btn-ping').onclick = () => {
          const { target } = getInputs();
          const res = instance.ping(inst, target);
          outEl.textContent = res.ok
            ? `PING ${target}: OK (${res.rttMs}ms)\nHops: ${(res.hops || []).join(' -> ')}\n` + (res.trace || []).join('\n')
            : `PING ${target}: FAILED — ${res.error}\n` + (res.trace || []).join('\n');
          this.renderDynamic();
        };

        body.querySelector('#ndm-btn-http').onclick = () => {
          const { target, port, path } = getInputs();
          const res = instance.sendHttpRequest({ srcInst: inst, host: target, port, path, method: 'GET' });
          outEl.textContent = res.ok
            ? `HTTP ${res.code} (${res.type})\n` + String(res.content || '').slice(0, 600)
            : `HTTP FAILED: ${res.error}`;
          this.renderDynamic();
        };

        body.querySelector('#ndm-btn-dhcp').onclick = () => {
          const res = instance.requestDhcpLease(inst);
          outEl.textContent = res.ok
            ? `DHCP Lease Acquired:\nIP: ${res.ip}\nMask: ${res.subnet}\nGateway: ${res.gateway}`
            : `DHCP Failed: ${res.error}`;
          if (global.CircuitCanvas && global.CircuitCanvas.render) global.CircuitCanvas.render();
          this.renderDynamic();
        };
      }

      if (inst.type === 'network_server') {
        const saveBtn = body.querySelector('#ndm-btn-save-srv');
        if (saveBtn) {
          saveBtn.onclick = () => {
            inst.props = inst.props || {};
            inst.props.responseBody = body.querySelector('#ndm-srv-body').value;
            instance._pushLog(inst, 'Updated responseBody');
            this.renderDynamic();
          };
        }
        const mqttPubBtn = body.querySelector('#ndm-btn-mqtt-pub');
        if (mqttPubBtn) {
          mqttPubBtn.onclick = () => {
            const topic = body.querySelector('#ndm-mqtt-topic').value.trim();
            const payload = body.querySelector('#ndm-mqtt-payload').value;
            const retain = !!body.querySelector('#ndm-mqtt-retain').checked;
            instance.mqttPublish(inst, 'BrokerConsole', topic, payload, { retain });
            this.renderDynamic();
          };
        }
        body.querySelector('#ndm-btn-open-browser').onclick = () => {
          const ip = instance.getDeviceIp(inst);
          const port = instance.getEffectiveServerPort(inst);
          const resp = instance.handleServerHttp(inst, { method: 'GET', path: '/', clientIp: 'WebBrowser' });
          if (global.App && global.App.webBrowser && typeof global.App.webBrowser.showPage === 'function') {
            global.App.webBrowser.showPage({
              code: resp.code,
              type: resp.type,
              content: resp.content,
              url: `http://${ip}:${port}/`,
            });
            if (typeof global.App.switchBottomTab === 'function') {
              global.App.switchBottomTab('webbrowser');
            }
          }
        };
      }

      body.querySelector('#ndm-btn-clear-log').onclick = () => {
        const st = instance.ensureState(inst);
        if (st) st.logs = [];
        this.renderDynamic();
      };

      this.renderDynamic();
    },

    renderDynamic() {
      if (!this._el || !this._inst) return;
      const inst = this._inst;
      instance.rebuildLinks();
      const st = instance.ensureState(inst);
      const dyn = this._el.querySelector('#ndm-dynamic');
      const logEl = this._el.querySelector('#ndm-log');
      if (!dyn) return;

      const portBadges = instance._getPortIds(inst).map(pid => {
        const p = st.ports[pid] || { up: false, rx: 0, tx: 0 };
        const bg = p.up ? 'rgba(16,185,129,0.18)' : 'rgba(100,116,139,0.18)';
        const col = p.up ? '#34d399' : '#94a3b8';
        return `<span style="padding:3px 7px;border-radius:6px;background:${bg};border:1px solid ${col};color:${col};font-family:monospace;font-size:10.5px;">${pid}: ${p.up ? 'UP' : 'DOWN'} (${p.rx}/${p.tx})</span>`;
      }).join(' ');

      let extraHtml = '';
      if (inst.type === 'network_switch') {
        const macRows = Object.entries(st.macTable || {}).map(([mac, info]) =>
          `<tr><td style="padding:3px 6px;">${this._esc(mac)}</td><td style="padding:3px 6px;color:#38bdf8;">${this._esc(info.port)}</td></tr>`
        ).join('') || '<tr><td colspan="2" style="padding:4px 6px;color:#64748b;">No MAC addresses learned yet</td></tr>';
        extraHtml =
          `<div style="margin-top:8px;background:#1e293b;border-radius:8px;padding:8px;">` +
            `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">` +
              `<span style="font-weight:600;color:#38bdf8;">MAC Address Table (${Object.keys(st.macTable || {}).length})</span>` +
              `<button id="ndm-clear-mac" type="button" style="padding:2px 7px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer;font-size:10px;">Clear MACs</button>` +
            `</div>` +
            `<table style="width:100%;border-collapse:collapse;font-family:monospace;font-size:11px;">` +
              `<tr style="color:#94a3b8;text-align:left;border-bottom:1px solid #334155;"><th style="padding:3px 6px;">MAC</th><th style="padding:3px 6px;">Port</th></tr>` +
              macRows +
            `</table>` +
          `</div>`;
      } else if (inst.type === 'network_router') {
        const r = instance._getRouterLanIps(inst);
        const nowTs = Date.now();
        const leaseRows = Object.values(st.dhcpLeases || {}).map(l => {
          const ttlSec = l.expiresAt ? Math.max(0, Math.round((l.expiresAt - nowTs) / 1000)) : 3600;
          return `<tr><td style="padding:3px 6px;color:#34d399;">${this._esc(l.ip)}</td><td style="padding:3px 6px;">${this._esc(l.mac)}</td><td style="padding:3px 6px;">${this._esc(l.hostname)}</td><td style="padding:3px 6px;color:#94a3b8;">${ttlSec}s</td></tr>`;
        }).join('') || '<tr><td colspan="4" style="padding:4px 6px;color:#64748b;">No active DHCP leases</td></tr>';
        const arpRows = Object.entries(st.arpTable || {}).map(([ip, a]) =>
          `<tr><td style="padding:3px 6px;color:#fbbf24;">${this._esc(ip)}</td><td style="padding:3px 6px;">${this._esc(a.mac)}</td><td style="padding:3px 6px;color:#38bdf8;">${this._esc(a.port || '-')}</td></tr>`
        ).join('') || '<tr><td colspan="3" style="padding:4px 6px;color:#64748b;">ARP cache empty</td></tr>';
        const staticRouteRows = (st.routes || []).map((rt, idx) =>
          `<tr><td style="padding:3px 6px;">${this._esc(rt.dest)}/${this._esc(rt.mask || '255.255.255.0')}</td><td style="padding:3px 6px;color:#38bdf8;">${this._esc(rt.iface || 'WAN')}</td><td style="padding:3px 6px;"><button data-del-route="${idx}" type="button" style="padding:1px 5px;border-radius:3px;border:1px solid #475569;background:#0f172a;color:#f87171;cursor:pointer;font-size:10px;">×</button></td></tr>`
        ).join('');
        extraHtml =
          `<div style="margin-top:8px;background:#1e293b;border-radius:8px;padding:8px;font-family:monospace;font-size:11px;">` +
            `<div>LAN: <span style="color:#38bdf8;">${this._esc(r.lanIp)}</span> / ${this._esc(r.lanSubnet)} &nbsp;|&nbsp; WAN: <span style="color:#fbbf24;">${this._esc(r.wanIp)}</span></div>` +
            `<div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;">` +
              `<span style="font-weight:600;color:#38bdf8;font-family:system-ui;">DHCP Leases (${Object.keys(st.dhcpLeases || {}).length})</span>` +
              `<button id="ndm-clear-dhcp" type="button" style="padding:2px 7px;border-radius:4px;border:1px solid #475569;background:#0f172a;color:#e2e8f0;cursor:pointer;font-size:10px;">Release Leases</button>` +
            `</div>` +
            `<table style="width:100%;border-collapse:collapse;margin-top:4px;">` +
              `<tr style="color:#94a3b8;text-align:left;border-bottom:1px solid #334155;"><th style="padding:3px 6px;">IP</th><th style="padding:3px 6px;">MAC</th><th style="padding:3px 6px;">Host</th><th style="padding:3px 6px;">TTL</th></tr>` +
              leaseRows +
            `</table>` +
          `</div>` +
          `<div style="margin-top:8px;background:#1e293b;border-radius:8px;padding:8px;font-family:monospace;font-size:11px;">` +
            `<div style="font-weight:600;color:#fbbf24;font-family:system-ui;margin-bottom:4px;">ARP Table (${Object.keys(st.arpTable || {}).length})</div>` +
            `<table style="width:100%;border-collapse:collapse;">` +
              `<tr style="color:#94a3b8;text-align:left;border-bottom:1px solid #334155;"><th style="padding:3px 6px;">IP</th><th style="padding:3px 6px;">MAC</th><th style="padding:3px 6px;">Iface</th></tr>` +
              arpRows +
            `</table>` +
          `</div>` +
          `<div style="margin-top:8px;background:#1e293b;border-radius:8px;padding:8px;font-family:monospace;font-size:11px;">` +
            `<div style="font-weight:600;color:#a78bfa;font-family:system-ui;margin-bottom:4px;">Routing Table</div>` +
            `<table style="width:100%;border-collapse:collapse;">` +
              `<tr style="color:#94a3b8;text-align:left;border-bottom:1px solid #334155;"><th style="padding:3px 6px;">Network</th><th style="padding:3px 6px;">Iface</th><th style="padding:3px 6px;"></th></tr>` +
              `<tr><td style="padding:3px 6px;">${this._esc(r.lanIp)}/${this._esc(r.lanSubnet)}</td><td style="padding:3px 6px;color:#34d399;">LAN (C)</td><td></td></tr>` +
              `<tr><td style="padding:3px 6px;">0.0.0.0/0.0.0.0</td><td style="padding:3px 6px;color:#fbbf24;">WAN (${this._esc(r.wanGateway)})</td><td></td></tr>` +
              staticRouteRows +
            `</table>` +
            `<div style="display:grid;grid-template-columns:1fr 1fr 64px 48px;gap:4px;margin-top:6px;">` +
              `<input id="ndm-rt-dest" type="text" placeholder="Dest (e.g. 172.16.0.0)" style="padding:3px 5px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:10px;">` +
              `<input id="ndm-rt-mask" type="text" value="255.255.255.0" placeholder="Mask" style="padding:3px 5px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:10px;">` +
              `<select id="ndm-rt-iface" style="padding:3px 4px;border-radius:4px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:10px;"><option value="WAN">WAN</option><option value="LAN">LAN</option></select>` +
              `<button id="ndm-add-route" type="button" style="padding:3px 6px;border-radius:4px;border:none;background:#7c3aed;color:#fff;cursor:pointer;font-size:10px;">Add</button>` +
            `</div>` +
          `</div>`;
      } else if (inst.type === 'network_server' && inst.props?.serverMode === 'MQTT_BROKER') {
        const ip = instance.getDeviceIp(inst);
        const mac = instance.getDeviceMac(inst);
        const cliRows = Array.from(st.mqtt.clients.values()).map(c => {
          const subs = Array.from(st.mqtt.subs.get(c.clientId) || []).join(', ') || '-';
          return `<tr><td style="padding:3px 6px;color:#34d399;">${this._esc(c.clientId)}</td><td style="padding:3px 6px;color:#38bdf8;">${this._esc(subs)}</td></tr>`;
        }).join('') || '<tr><td colspan="2" style="padding:4px 6px;color:#64748b;">No MQTT clients connected</td></tr>';
        extraHtml =
          `<div style="margin-top:6px;font-family:monospace;font-size:11px;color:#cbd5e1;">IP: <span style="color:#38bdf8;">${this._esc(ip)}</span> &nbsp;|&nbsp; MAC: <span style="color:#94a3b8;">${this._esc(mac)}</span> &nbsp;|&nbsp; Retained: ${st.mqtt.retained.size}</div>` +
          `<div style="margin-top:8px;background:#1e293b;border-radius:8px;padding:8px;">` +
            `<div style="font-weight:600;color:#f472b6;margin-bottom:4px;">Connected MQTT Clients (${st.mqtt.clients.size}) · Msgs: ${st.mqtt.msgCount}</div>` +
            `<table style="width:100%;border-collapse:collapse;font-family:monospace;font-size:11px;">` +
              `<tr style="color:#94a3b8;text-align:left;border-bottom:1px solid #334155;"><th style="padding:3px 6px;">Client ID</th><th style="padding:3px 6px;">Subscriptions</th></tr>` +
              cliRows +
            `</table>` +
          `</div>`;
      } else {
        const ip = instance.getDeviceIp(inst);
        const mac = instance.getDeviceMac(inst);
        extraHtml = ip
          ? `<div style="margin-top:6px;font-family:monospace;font-size:11px;color:#cbd5e1;">IP: <span style="color:#38bdf8;">${this._esc(ip)}</span> &nbsp;|&nbsp; MAC: <span style="color:#94a3b8;">${this._esc(mac)}</span></div>`
          : `<div style="margin-top:6px;font-family:monospace;font-size:11px;color:#cbd5e1;">Floods: ${st.floodCount} &nbsp;|&nbsp; Collisions: ${st.collisionCount} &nbsp;|&nbsp; RX: ${st.rxPackets} &nbsp;|&nbsp; TX: ${st.txPackets}</div>`;
      }

      dyn.innerHTML =
        `<div style="display:flex;flex-wrap:wrap;gap:5px;">${portBadges}</div>` +
        extraHtml;

      const clearMacBtn = dyn.querySelector('#ndm-clear-mac');
      if (clearMacBtn) {
        clearMacBtn.onclick = () => {
          st.macTable = {};
          instance._pushLog(inst, 'Cleared MAC address table');
          this.renderDynamic();
        };
      }
      const clearDhcpBtn = dyn.querySelector('#ndm-clear-dhcp');
      if (clearDhcpBtn) {
        clearDhcpBtn.onclick = () => {
          st.dhcpLeases = {};
          instance._pushLog(inst, 'Released all DHCP leases');
          this.renderDynamic();
        };
      }
      const addRouteBtn = dyn.querySelector('#ndm-add-route');
      if (addRouteBtn) {
        addRouteBtn.onclick = () => {
          const dest = (dyn.querySelector('#ndm-rt-dest')?.value || '').trim();
          const mask = (dyn.querySelector('#ndm-rt-mask')?.value || '255.255.255.0').trim();
          const iface = (dyn.querySelector('#ndm-rt-iface')?.value || 'WAN').trim();
          if (_isValidIp(dest)) {
            st.routes = st.routes || [];
            st.routes.push({ dest, mask: _isValidIp(mask) ? mask : '255.255.255.0', iface });
            instance._pushLog(inst, `Added static route ${dest}/${mask} via ${iface}`);
            this.renderDynamic();
          }
        };
      }
      dyn.querySelectorAll('[data-del-route]').forEach((btn) => {
        btn.onclick = () => {
          const idx = parseInt(btn.getAttribute('data-del-route'), 10);
          if (!isNaN(idx) && Array.isArray(st.routes)) {
            st.routes.splice(idx, 1);
            this.renderDynamic();
          }
        };
      });

      if (logEl) {
        logEl.textContent = (st.logs && st.logs.length) ? st.logs.join('\n') : 'No traffic recorded yet.';
      }
    }
  };

  global.NetworkDeviceModal = NetworkDeviceModal;
})(typeof window !== 'undefined' ? window : globalThis);
