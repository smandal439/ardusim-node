/* 
   js/electrical.js — Electrical Connection Engine
   Circuit graph builder, net tracer, voltage/current solver.
*/

'use strict';

/**
 * Net — a set of electrically connected pins sharing the same voltage.
 */
class Net {
  constructor(id) {
    this.id = id;
    /** @type {Map<string,{instId:string, pinId:string}>} pinId ← { instId, pinId } */
    this.pins = new Map();
    /** @type {{voltage:number, type:string, resistance:number, rawVal?:number}[]} */
    this.sources = [];
    /** @type {{instId:string, pinId:string, resistance:number}[]} */
    this.grounds = [];
    /** Resolved voltage for this net */
    this.voltage = 0;
    /** Total equivalent resistance to ground */
    this.resistanceToGround = Infinity;
  }

  addPin(instId, pinId) {
    this.pins.set(`${instId}:${pinId}`, { instId, pinId });
  }

  hasPin(instId, pinId) {
    return this.pins.has(`${instId}:${pinId}`);
  }
}

/**
 * ElectricalEngine — builds circuit graph and solves voltages.
 *
 * Usage:
 *   const engine = new ElectricalEngine(components, wires);
 *   engine.solve();
 *   const net = engine.getNetForPin('comp_1', 'anode');
 *   console.log(net.voltage);
 */
class ElectricalEngine {
  constructor() {
    /** @type {import('./components/base').Component[]} */
    this.components = [];
    /** @type {{from:{instId:string,pinId:string}, to:{instId:string,pinId:string}}[]} */
    this.wires = [];
    /** @type {Map<string,Net>} netKey ← Net */
    this.nets = new Map();
    /** @type {Map<string,Net>} "instId:pinId" ← Net */
    this.pinToNet = new Map();
    /** Ground net reference */
    this.groundNet = null;
  }

  /* -------------------------- GRAPH CONSTRUCTION ------------------------------- */

  _expandSubcircuits(components, wires, depth = 0) {
    const srcComps = Array.isArray(components) ? components : [];
    const srcWires = Array.isArray(wires) ? wires : [];
    const mgr = (typeof window !== 'undefined' && window.SubcircuitManager) ? window.SubcircuitManager : null;
    const expandedComponents = [];
    const expandedWires = srcWires.slice();
    const portBridges = [];
    const parentChildren = new Map();

    for (const inst of srcComps) {
      expandedComponents.push(inst);
      if (depth >= 4) continue;
      const subDef = inst?.props?.subcircuitDef || (mgr ? mgr.get(inst.type) : null);
      if (!subDef || !Array.isArray(subDef.components)) continue;

      const childPrefix = `${inst.id}__`;
      const innerComps = [];
      for (const ic of subDef.components) {
        const cloned = {
          id: `${childPrefix}${ic.id}`,
          type: ic.type,
          x: ic.x,
          y: ic.y,
          width: ic.width,
          height: ic.height,
          props: ic.props ? { ...ic.props } : {},
          runtimeState: ic.runtimeState || {},
          rotation: ic.rotation || 0,
          _subcircuitParentId: inst.id,
        };
        innerComps.push(cloned);
      }

      const innerWires = [];
      for (const iw of (subDef.wires || [])) {
        innerWires.push({
          id: `${childPrefix}${iw.id}`,
          from: { instId: `${childPrefix}${iw.from.instId}`, pinId: iw.from.pinId },
          to: { instId: `${childPrefix}${iw.to.instId}`, pinId: iw.to.pinId },
        });
      }

      for (const port of (subDef.ports || [])) {
        if (port.targetInstId && port.targetPinId) {
          portBridges.push([
            `${inst.id}:${port.id}`,
            `${childPrefix}${port.targetInstId}:${port.targetPinId}`,
          ]);
        }
      }

      // Recurse for nested custom modules
      const nested = this._expandSubcircuits(innerComps, innerWires, depth + 1);
      for (const nc of nested.expandedComponents) {
        expandedComponents.push(nc);
        if (!parentChildren.has(inst.id)) parentChildren.set(inst.id, []);
        parentChildren.get(inst.id).push(nc.id);
      }
      for (const nw of nested.expandedWires) expandedWires.push(nw);
      for (const pb of nested.portBridges) portBridges.push(pb);
    }

    return { expandedComponents, expandedWires, portBridges, parentChildren };
  }

  /**
   * Build the circuit graph from components and wires.
   * Call this whenever the circuit changes.
   */
  buildGraph(components, wires) {
    const rawComps = components || [];
    const rawWires = wires || [];
    this._rawComponents = rawComps;
    this._rawWires = rawWires;
    const mgr = (typeof window !== 'undefined' && window.SubcircuitManager) ? window.SubcircuitManager : null;
    let hasSubckts = false;
    for (let i = 0; i < rawComps.length; i++) {
      const c = rawComps[i];
      if (c && (c.props?.subcircuitDef || (mgr && mgr._modules && mgr._modules.has(c.type)))) {
        hasSubckts = true;
        break;
      }
    }
    if (hasSubckts) {
      const exp = this._expandSubcircuits(rawComps, rawWires);
      this.components = exp.expandedComponents;
      this.wires = exp.expandedWires;
      this._portBridges = exp.portBridges;
      this._subcircuitChildren = exp.parentChildren;
    } else {
      this.components = rawComps;
      this.wires = rawWires;
      this._portBridges = null;
      this._subcircuitChildren = null;
    }
    this.nets.clear();
    this.pinToNet.clear();
    this.groundNet = null;
    this._adjacency = null;
    this._solved = false;

    // 1. Union-Find to group connected pins into nets
    const parent = new Map();
    const find = (key) => {
      if (!parent.has(key)) parent.set(key, key);
      let root = key;
      while (parent.get(root) !== root) root = parent.get(root);
      // Path compression
      let curr = key;
      while (curr !== root) { const next = parent.get(curr); parent.set(curr, root); curr = next; }
      return root;
    };
    const union = (a, b) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent.set(ra, rb);
    };

    // Register all component pins
    const { COMPONENT_DEFS } = window.ArduinoComponents || {};
    for (const inst of this.components) {
      const def = COMPONENT_DEFS && COMPONENT_DEFS[inst.type];
      if (!def || !def.pins) continue;
      for (const pin of def.pins) {
        const key = `${inst.id}:${pin.id}`;
        find(key); // ensure it exists
      }
    }

    // Union pins connected by wires
    for (const wire of this.wires) {
      const a = `${wire.from.instId}:${wire.from.pinId}`;
      const b = `${wire.to.instId}:${wire.to.pinId}`;
      union(a, b);
    }

    // Union external subcircuit ports to their internal target pins (0 Ω bridge)
    for (const [a, b] of (this._portBridges || [])) {
      union(a, b);
    }

    // Union pins connected through component internals
    for (const inst of this.components) {
      const connections = this._getInternalConnections(inst);
      for (const [a, b] of connections) {
        union(a, b);
      }
    }

    // Union pins connected by direct physical contact to breadboards (solderless socket insertion)
    const breadboards = this.components.filter(c => c.type === 'breadboard' || c.type === 'breadboard_small');
    if (breadboards.length > 0 && COMPONENT_DEFS) {
      const _pinWorld = (inst, pin) => {
        const d = COMPONENT_DEFS[inst.type];
        const cx = (d ? d.width : 40) / 2;
        const cy = (d ? d.height : 40) / 2;
        let dx = pin.x - cx;
        let dy = pin.y - cy;
        const rot = (inst.rotation || 0) % 4;
        for (let i = 0; i < rot; i++) { const t = dx; dx = -dy; dy = t; }
        return { x: inst.x + cx + dx, y: inst.y + cy + dy };
      };

      for (const bb of breadboards) {
        const bbDef = COMPONENT_DEFS[bb.type];
        if (!bbDef || !bbDef.pins) continue;

        const bbHoles = bbDef.pins.map(p => ({
          id: p.id,
          pos: _pinWorld(bb, p)
        }));

        for (const inst of this.components) {
          if (inst === bb || inst.type === 'breadboard' || inst.type === 'breadboard_small') continue;
          if (inst.x === 0 && inst.y === 0 && bb.x === 0 && bb.y === 0 && !inst.socketedToBb) continue;
          const def = COMPONENT_DEFS[inst.type];
          if (!def || !def.pins) continue;

          for (const pin of def.pins) {
            const pWorld = _pinWorld(inst, pin);
            for (const bbHole of bbHoles) {
              const dx = pWorld.x - bbHole.pos.x;
              const dy = pWorld.y - bbHole.pos.y;
              if (dx * dx + dy * dy <= 4) { // within 2px
                union(`${inst.id}:${pin.id}`, `${bb.id}:${bbHole.id}`);
                break;
              }
            }
          }
        }
      }
    }

    // 2. Build Net objects from union-find groups
    const groups = new Map(); // rootKey ← Net
    for (const [key] of parent) {
      const root = find(key);
      if (!groups.has(root)) groups.set(root, new Net(root));
      const net = groups.get(root);
      const [instId, pinId] = key.split(':');
      net.addPin(instId, pinId);
      this.pinToNet.set(key, net);
    }

    // Also create nets for unconnected pins (isolated)
    for (const inst of this.components) {
      const def = COMPONENT_DEFS && COMPONENT_DEFS[inst.type];
      if (!def || !def.pins) continue;
      for (const pin of def.pins) {
        const key = `${inst.id}:${pin.id}`;
        if (!this.pinToNet.has(key)) {
          const net = new Net(key);
          net.addPin(inst.id, pin.id);
          this.pinToNet.set(key, net);
          this.nets.set(key, net);
        }
      }
    }

    // Move grouped nets to main map
    for (const [, net] of groups) {
      this.nets.set(net.id, net);
    }
  }

  /**
   * Get internal pin connections for a component (e.g., switch contacts).
   * Returns array of [pinA_key, pinB_key] pairs.
   * Resistors and capacitors are NOT shorted — they are resistive elements
   * solved by the nodal analysis in solve().
   */
  _getInternalConnections(inst) {
    const conns = [];
    const key = (pin) => `${inst.id}:${pin}`;

    switch (inst.type) {
      // Resistors, capacitors, inductors and transformers are NOT shorted here.
      // They are modeled as conductance / coupled elements in the nodal solver.
      case 'resistor':
      case 'capacitor':
      case 'inductor':
      case 'transformer':
        break;
      case 'diode_1n4007':
      case 'bridge_rectifier':
      case 'bridge_rectifier_rs804':
      case 'rs804':
        // Forward-biased: handled dynamically in solve(), not graph shorts
        break;
      case 'push_button': {
        const pressed = inst.runtimeState?.pressed;
        if (pressed) {
          conns.push([key('p1'), key('p3')]);
          conns.push([key('p2'), key('p4')]);
        } else {
          conns.push([key('p1'), key('p2')]);
          conns.push([key('p3'), key('p4')]);
        }
        break;
      }
      case 'relay': {
        const active = inst.runtimeState?.active;
        if (active) {
          conns.push([key('com'), key('no')]);
        } else {
          conns.push([key('com'), key('nc')]);
        }
        break;
      }
      case 'slide_switch': {
        // SPDT: the blade always touches exactly one throw
        const throwPin = typeof window._slideSwitchThrow === 'function'
          ? window._slideSwitchThrow(inst) : 'a';
        conns.push([key('com'), key(throwPin)]);
        break;
      }
      case 'ssr_8ch': {
        const channels = inst.runtimeState?.channels || [];
        for (let i = 1; i <= 8; i++) {
          if (channels[i - 1]) conns.push([key(`out${i}a`), key(`out${i}b`)]);
        }
        break;
      }
      case 'potentiometer': {
        // Alias alternative pin IDs to standard pins so any wire nomenclature connects
        conns.push([key('p1'), key('vcc')]);
        conns.push([key('cw'), key('vcc')]);
        conns.push([key('t1'), key('vcc')]);
        conns.push([key('p2'), key('wiper')]);
        conns.push([key('out'), key('wiper')]);
        conns.push([key('w'), key('wiper')]);
        conns.push([key('p3'), key('gnd')]);
        conns.push([key('ccw'), key('gnd')]);
        conns.push([key('t2'), key('gnd')]);
        break;
      }
      case 'multimeter': {
        // In current mode, the multimeter is a short circuit (0Ω) — probes are
        // connected. props is the source of truth (runtimeState.mode mirrors it
        // and can lag behind a mode switch made in the property panel).
        // All three jacks are commoned so wiring through the 10A terminal works.
        const mode = inst.props?.mode || inst.runtimeState?.mode || 'V_DC';
        if (mode === 'A_DC' || mode === 'A_AC') {
          conns.push([key('probe_red'), key('probe_com')]);
          conns.push([key('probe_amp'), key('probe_com')]);
        }
        break;
      }
      case 'ina219': {
        // High-side current shunt connects VIN+ and VIN- (typically 0.1Ω)
        conns.push([key('VIN+'), key('VIN-')]);
        break;
      }
      case 'acs712': {
        // Hall-effect primary copper conduction path IP+ <-> IP- (~1.2-2 mΩ)
        conns.push([key('IP+'), key('IP-')]);
        break;
      }
      case 'breadboard':
      case 'breadboard_small': {
        // Breadboard groups: rows a-e share a rail, rows f-j share a rail
        const groups = {};
        const def = (window.ArduinoComponents?.COMPONENT_DEFS || {})[inst.type];
        if (def && def.pins) {
          for (const pin of def.pins) {
            const g = this._breadboardGroup(pin.id);
            if (g) {
              if (!groups[g]) groups[g] = [];
              groups[g].push(pin.id);
            }
          }
        }
        for (const pinIds of Object.values(groups)) {
          for (let i = 1; i < pinIds.length; i++) {
            conns.push([key(pinIds[0]), key(pinIds[i])]);
          }
        }
        break;
      }
      // Switches: just pass-through
      case 'dip_switch':
        // DIP switch doesn't have internal connections (each switch is separate)
        break;
    }
    return conns;
  }

  _breadboardGroup(pinId) {
    // Must mirror js/components/passive.js pin ids: all five holes in each
    // column share a node, while the two halves and four rails stay isolated.
    if (!pinId) return null;
    const railMatch = /^(rp|rn|bp|bn)\d*$/.exec(pinId);
    if (railMatch) return { rp: 'rail_tp', rn: 'rail_tn', bp: 'rail_bp', bn: 'rail_bn' }[railMatch[1]];
    const m = /^([ul])([tb])(\d+)$/.exec(pinId);
    if (m) return m[1] + m[3];
    const middle = /^([ul])m[123](\d+)$/.exec(pinId);
    if (middle) return middle[1] + middle[2];
    return null;
  }

  /* --------------------------- NET SOLVING ----------------------------------- */

  /**
   * Solve the circuit using nodal analysis (Gauss-Seidel iteration).
   * Computes correct voltages for resistive networks including voltage dividers.
   * Call after buildGraph().
   * @param {CircuitCanvas} canvas — canvas instance for pin number resolution
   */
  _parseCapacitanceF(inst) {
    const raw = Number(inst.props?.value ?? inst.props?.capacitance ?? 100);
    const val = Number.isFinite(raw) && raw > 0 ? raw : 100;
    const unit = String(inst.props?.unit || 'µF').trim();
    const mult = unit === 'F' ? 1
      : unit === 'mF' ? 1e-3
      : (unit === 'µF' || unit === 'uF') ? 1e-6
      : unit === 'nF' ? 1e-9
      : unit === 'pF' ? 1e-12
      : 1e-6;
    return Math.max(1e-12, val * mult);
  }

  _parseInductanceH(inst) {
    const raw = Number(inst.props?.value ?? 10);
    const val = Number.isFinite(raw) && raw > 0 ? raw : 10;
    const unit = String(inst.props?.unit || 'mH').trim();
    const mult = unit === 'H' ? 1
      : unit === 'mH' ? 1e-3
      : (unit === 'µH' || unit === 'uH') ? 1e-6
      : 1e-9;
    return Math.max(1e-12, val * mult);
  }

  resetTransientState() {
    for (const inst of this.components) {
      if (inst?.runtimeState) {
        delete inst.runtimeState._vCapPrev;
        delete inst.runtimeState._iIndPrev;
      }
    }
  }

  solveTransient(canvas, dtSeconds = 1e-3) {
    const dt = Number(dtSeconds);
    if (!Number.isFinite(dt) || dt <= 0) {
      return this.solve(canvas);
    }
    return this.solve(canvas, { dt });
  }

  solve(canvas, opts = null) {
    const { COMPONENT_DEFS } = window.ArduinoComponents || {};
    this._canvas = canvas || null;
    this._solved = true;
    const dt = (opts && Number.isFinite(opts.dt) && opts.dt > 0) ? opts.dt : 0;

    // Clear previous solve data
    for (const [, net] of this.nets) {
      net.sources = [];
      net.grounds = [];
      net.voltage = 0;
      net.resistanceToGround = Infinity;
    }

    // 1. Classify components — identify voltage sources and grounds
    for (const inst of this.components) {
      this._classifyComponent(inst);
    }

    // 1b. Stack series-cascaded batteries so their voltages add up
    this._resolveBatteryStacks();

    // 2. Build adjacency list from resistive elements (resistors, bulbs, diodes, etc.)
    //    Each edge connects two nets with a resistance value and optional branch offsetV.
    //    offsetV > 0 means netA sits offsetV higher than netB when zero current flows
    //    (V_netA - V_netB = offsetV + I_AB * resistance).
    const adjacency = new Map(); // netId ← [{ net, resistance, tag, offsetV }]
    const addEdge = (netA, netB, resistance, tag = null, offsetV = 0) => {
      if (!netA || !netB || netA === netB || resistance <= 0) return;
      if (!adjacency.has(netA.id)) adjacency.set(netA.id, []);
      if (!adjacency.has(netB.id)) adjacency.set(netB.id, []);
      adjacency.get(netA.id).push({ net: netB, resistance, tag, offsetV });
      adjacency.get(netB.id).push({ net: netA, resistance, tag, offsetV: -offsetV });
    };

    const removeEdgesByTag = (tag) => {
      if (!tag) return;
      for (const [, list] of adjacency) {
        for (let i = list.length - 1; i >= 0; i--) {
          if (list[i].tag === tag) list.splice(i, 1);
        }
      }
    };

    const transistors = [];
    const mosfets = [];
    const jfets = [];
    const diodes = [];
    const bridgeRectifiers = [];
    const capacitors = [];
    const inductors = [];
    const transformers = [];
    for (const inst of this.components) {
      if (inst.type === 'npn_transistor' || inst.type === 'pnp_transistor') {
        transistors.push(inst);
        continue;
      }
      if (inst.type === 'n_mosfet' || inst.type === 'p_mosfet' || inst.type === 'n_channel_mosfet' || inst.type === 'p_channel_mosfet') {
        mosfets.push(inst);
        continue;
      }
      if (inst.type === 'n_jfet' || inst.type === 'p_jfet' || inst.type === 'n_channel_jfet' || inst.type === 'p_channel_jfet') {
        jfets.push(inst);
        continue;
      }
      if (inst.type === 'diode_1n4007') {
        diodes.push(inst);
        continue;
      }
      if (inst.type === 'bridge_rectifier' || inst.type === 'bridge_rectifier_rs804' || inst.type === 'rs804') {
        bridgeRectifiers.push(inst);
        continue;
      }
      if (inst.type === 'transformer') {
        const p1 = this.getNetForPin(inst.id, 'p1');
        const p2 = this.getNetForPin(inst.id, 'p2');
        const s1 = this.getNetForPin(inst.id, 's1');
        const s2 = this.getNetForPin(inst.id, 's2');
        const rWinding = Math.max(0.05, Number(inst.props?.winding_r ?? 2.0) || 2.0);
        if (p1 && p2) addEdge(p1, p2, rWinding, 'xfmr_pri_' + inst.id);
        transformers.push({ inst, p1, p2, s1, s2, rPri: rWinding, rSec: rWinding, emf: 0 });
        continue;
      }

      if (inst.type === 'potentiometer') {
        const getNet = (...pins) => {
          for (const p of pins) {
            const net = this.getNetForPin(inst.id, p);
            if (net) return net;
          }
          return null;
        };

        const net1 = getNet('vcc', 'p1', 'cw', 't1');
        const netW = getNet('wiper', 'p2', 'out', 'w');
        const net2 = getNet('gnd', 'p3', 'ccw', 't2');

        const rawRes = Number(inst.props?.resistance ?? inst.props?.value_res ?? 10000);
        const unitMult = inst.props?.unit === 'MΩ' ? 1e6 : (inst.props?.unit === 'kΩ' ? 1e3 : 1);
        const rTotal = Math.max(1, rawRes * (inst.props?.unit ? unitMult : (rawRes < 100 ? 1e3 : 1)));

        const maxVal = Math.max(1, Number(inst.props?.maxValue) || 1023);
        const rawVal = Number(inst.runtimeState?.value ?? inst.props?.value ?? 512);
        const ratio = Math.max(0, Math.min(1, rawVal / maxVal));

        const r1W = Math.max(0.01, (1 - ratio) * rTotal);
        const rW2 = Math.max(0.01, ratio * rTotal);

        if (net1 && netW) addEdge(net1, netW, r1W);
        if (netW && net2) addEdge(netW, net2, rW2);
        if (net1 && net2 && !netW) addEdge(net1, net2, rTotal);

        inst.runtimeState = inst.runtimeState || {};
        inst.runtimeState.r_total = rTotal;
        inst.runtimeState.r_1w = r1W;
        inst.runtimeState.r_w2 = rW2;
        inst.runtimeState.ratio = ratio;
        continue;
      }

      // Only the bulb gets a real resistive edge here (its 12Ω filament is
      // physically meaningful). LEDs and diodes stay inert in solve(): a
      // single linear resistance cannot model their forward drop — a 20Ω
      // edge would wrongly divide the rail through the cathode ground path.
      // (measureResistance() has its own LED/diode edges for continuity.)
      const pinA = inst.type === 'bulb_12v' ? 'anode'
        : (inst.type === 'dc_water_pump' ? 'in' : ((inst.type === 'solenoid_valve' || inst.type === 'capacitor') ? 'pos' : 'p1'));
      const pinB = inst.type === 'bulb_12v' ? 'cathode'
        : (inst.type === 'dc_water_pump' ? 'gnd' : ((inst.type === 'solenoid_valve' || inst.type === 'capacitor') ? 'neg' : 'p2'));
      const net1 = this.getNetForPin(inst.id, pinA) || (inst.type === 'capacitor' ? this.getNetForPin(inst.id, 'p1') : null);
      const net2 = this.getNetForPin(inst.id, pinB) || (inst.type === 'capacitor' ? this.getNetForPin(inst.id, 'p2') : null);
      if (!net1 || !net2) continue;

      switch (inst.type) {
        case 'dc_water_pump':
          addEdge(net1, net2, 22);
          break;
        case 'solenoid_valve': {
          const coilR = Math.max(5, Number(inst.props?.coilOhms ?? 24) || 24);
          addEdge(net1, net2, coilR);
          break;
        }
        case 'resistor': {
          const r = (Number(inst.props?.value) || 220)
            * (inst.props?.unit === 'kΩ' ? 1e3 : inst.props?.unit === 'MΩ' ? 1e6 : 1);
          addEdge(net1, net2, Math.max(r, 0.01));
          break;
        }
        case 'capacitor': {
          if (dt > 0) {
            const capF = this._parseCapacitanceF(inst);
            const rEq = Math.max(1e-3, dt / capF);
            inst.runtimeState = inst.runtimeState || {};
            const vPrev = Number.isFinite(inst.runtimeState._vCapPrev) ? inst.runtimeState._vCapPrev : 0;
            addEdge(net1, net2, rEq, 'cap_' + inst.id, vPrev);
            capacitors.push({ inst, net1, net2, capF, vPrev });
          } else {
            // DC steady-state: capacitor is open circuit (very high resistance)
            addEdge(net1, net2, 1e9);
          }
          break;
        }
        case 'inductor': {
          const rDc = Math.max(0.01, Number(inst.props?.dcr ?? 1.0) || 1.0);
          if (dt > 0) {
            const indH = this._parseInductanceH(inst);
            const rL = indH / dt;
            const rEq = rDc + rL;
            inst.runtimeState = inst.runtimeState || {};
            const iPrev = Number.isFinite(inst.runtimeState._iIndPrev) ? inst.runtimeState._iIndPrev : 0;
            const offsetV = -iPrev * rL;
            addEdge(net1, net2, rEq, 'ind_' + inst.id, offsetV);
            inductors.push({ inst, net1, net2, rEq, offsetV, indH });
          } else {
            // Steady-state DC path through winding resistance (DCR)
            addEdge(net1, net2, rDc);
            inductors.push(inst);
          }
          break;
        }
        case 'bulb_12v':
          addEdge(net1, net2, 12); // filament
          break;
        case 'led':
        case 'led_green':
        case 'led_blue':
        case 'led_yellow':
        case 'led_orange':
        case 'led_white':
          // Intentionally no solve() edge — see comment above.
          break;
      }
    }

    // 3. Initialize voltages from sources and grounds
    const fixedNets = new Set();
    for (const [, net] of this.nets) {
      const hasHardGnd = net.grounds.length > 0 && net.grounds.some(g => (g.resistance || 0) === 0);
      const onlyPullup = net.sources.length > 0 && net.sources.every(s => s.type === 'pullup');
      if (hasHardGnd && onlyPullup) {
        net.voltage = 0;
        fixedNets.add(net.id);
      } else if (net.sources.length > 0) {
        net.voltage = net.sources.sort((a, b) => b.voltage - a.voltage)[0].voltage;
        fixedNets.add(net.id);
      } else if (net.grounds.length > 0) {
        net.voltage = 0;
        fixedNets.add(net.id);
      }
    }

    // 4. Gauss-Seidel iterative relaxation to solve KCL at each free node
    //    For each free node: V = Σ(V_neighbor / R_neighbor) / Σ(1 / R_neighbor)
    const transformerSecByNet = new Map();
    for (const xf of transformers) {
      if (!xf.s1 || !xf.s2 || xf.s1 === xf.s2) continue;
      if (!transformerSecByNet.has(xf.s1.id)) transformerSecByNet.set(xf.s1.id, []);
      if (!transformerSecByNet.has(xf.s2.id)) transformerSecByNet.set(xf.s2.id, []);
      transformerSecByNet.get(xf.s1.id).push({ xf, isS1: true });
      transformerSecByNet.get(xf.s2.id).push({ xf, isS1: false });
    }

    const centerFloatingSecondaries = () => {
      for (const xf of transformers) {
        if (!xf.s1 || !xf.s2 || xf.s1 === xf.s2) continue;
        if (fixedNets.has(xf.s1.id) || fixedNets.has(xf.s2.id)) continue;
        const s1Neighbors = adjacency.get(xf.s1.id);
        const s2Neighbors = adjacency.get(xf.s2.id);
        const s1HasLoad = s1Neighbors && s1Neighbors.some(e => e.resistance < 1e8);
        const s2HasLoad = s2Neighbors && s2Neighbors.some(e => e.resistance < 1e8);
        if (!s1HasLoad && !s2HasLoad) {
          xf.s1.voltage = xf.emf / 2;
          xf.s2.voltage = -xf.emf / 2;
        }
      }
    };

    const relaxVoltages = (extraFixed = null) => {
      centerFloatingSecondaries();
      for (let iter = 0; iter < 250; iter++) {
        let maxDelta = 0;
        for (const [netId, net] of this.nets) {
          if (fixedNets.has(netId)) continue;
          if (extraFixed && extraFixed.has(netId)) continue;
          const neighbors = adjacency.get(netId);
          const xfEntries = transformerSecByNet.get(netId);
          if ((!neighbors || neighbors.length === 0) && (!xfEntries || xfEntries.length === 0)) continue;

          let sumG = 0;
          let sumVG = 0;
          if (neighbors) {
            for (const { net: neighbor, resistance, offsetV } of neighbors) {
              const g = 1 / resistance;
              sumG += g;
              sumVG += (neighbor.voltage + (offsetV || 0)) * g;
            }
          }
          if (xfEntries) {
            for (const { xf, isS1 } of xfEntries) {
              if (fixedNets.has(xf.s1.id) || fixedNets.has(xf.s2.id)) {
                // One side is grounded/fixed: couple normally
              } else {
                const s1N = adjacency.get(xf.s1.id);
                const s2N = adjacency.get(xf.s2.id);
                const hasExt = (s1N && s1N.some(e => e.resistance < 1e8)) || (s2N && s2N.some(e => e.resistance < 1e8));
                if (!hasExt) continue; // already center-balanced by centerFloatingSecondaries()
              }
              const gSec = 1 / xf.rSec;
              const targetV = isS1 ? (xf.s2.voltage + xf.emf) : (xf.s1.voltage - xf.emf);
              sumG += gSec;
              sumVG += targetV * gSec;
            }
          }
          if (sumG > 0) {
            const newV = sumVG / sumG;
            maxDelta = Math.max(maxDelta, Math.abs(newV - net.voltage));
            net.voltage = newV;
          }
        }
        if (maxDelta < 1e-6) break;
      }
    };

    relaxVoltages();

    // 4-xfmr. Compute coupled AC secondary EMF for transformers from solved primary voltage
    if (transformers.length > 0) {
      const findPrimarySources = (startNet) => {
        if (!startNet) return [];
        const found = [];
        const visited = new Set([startNet.id]);
        const queue = [startNet];
        while (queue.length > 0) {
          const cur = queue.shift();
          if (cur.sources && cur.sources.length > 0) {
            for (const s of cur.sources) found.push({ source: s, net: cur });
          }
          for (const edge of (adjacency.get(cur.id) || [])) {
            if (edge.tag && edge.tag.startsWith('xfmr_')) continue;
            if (!visited.has(edge.net.id)) {
              visited.add(edge.net.id);
              queue.push(edge.net);
            }
          }
        }
        return found;
      };

      for (const xf of transformers) {
        const { inst, p1, p2, rPri } = xf;
        const np = Math.max(1, Number(inst.props?.primary_turns ?? 200));
        const ns = Math.max(1, Number(inst.props?.secondary_turns ?? 100));
        const k = Math.max(0.1, Math.min(1.0, Number(inst.props?.coupling ?? 1.0)));
        const phaseSign = inst.props?.phase === 'inverted' ? -1 : 1;
        const turnsRatio = ns / np;

        const vPri = (p1?.voltage ?? 0) - (p2?.voltage ?? 0);
        const p1Sources = findPrimarySources(p1);
        const p2Sources = findPrimarySources(p2);

        let isAc = false;
        let dcOffset = 0;

        const inspectSources = (entries, sign) => {
          for (const { source } of entries) {
            if (source.type === 'func_gen') {
              const fg = this.components.find(c => c.id === source.instId);
              const ch = source.pinId === 'ch2_out' ? 'ch2' : 'ch1';
              const wave = fg?.runtimeState?.[ch + '_wave'] ?? fg?.props?.[ch + '_wave'] ?? 'sine';
              const powered = fg ? Boolean(Number(fg.runtimeState?.powered ?? fg.props?.powered ?? 1)) : true;
              const en = fg ? Boolean(Number(fg.runtimeState?.[ch + '_en'] ?? fg.props?.[ch + '_en'] ?? 1)) : true;
              if (powered && en && wave !== 'dc') {
                isAc = true;
                const offset = Number(fg?.runtimeState?.[ch + '_offset'] ?? fg?.props?.[ch + '_offset'] ?? 0);
                const loadImp = fg?.runtimeState?.load_imp ?? fg?.props?.load_imp ?? 'highz';
                const loadScale = String(loadImp).toLowerCase().includes('50') ? 0.5 : 1.0;
                dcOffset += sign * offset * loadScale;
              }
            } else if (source.type === 'ic_555' || source.type === 'dac' || source.type === 'ic_out') {
              isAc = true;
            }
          }
        };

        inspectSources(p1Sources, 1);
        inspectSources(p2Sources, -1);

        // Also detect dynamic primary voltage change across steps (e.g. switched DC pulse)
        inst.runtimeState = inst.runtimeState || {};
        const prevVp = inst.runtimeState._prevVp;
        if (!isAc && prevVp !== undefined && Math.abs(vPri - prevVp) > 1e-4) {
          isAc = true;
        }
        inst.runtimeState._prevVp = vPri;

        // If dcOffset exists and primary isn't directly fixed, account for resistive attenuation
        if (dcOffset !== 0 && p1 && !fixedNets.has(p1.id) && p2 && !fixedNets.has(p2.id)) {
          // Approximate using primary winding vs external resistance if available
          const p1Th = (adjacency.get(p1.id) || []).filter(e => !e.tag?.startsWith('xfmr_'));
          if (p1Th.length > 0) {
            const rExt = p1Th[0].resistance || 0;
            dcOffset *= rPri / (rPri + rExt);
          }
        }

        const vPriAc = isAc ? (vPri - dcOffset) : 0;
        const emf = vPriAc * turnsRatio * k * phaseSign;
        xf.emf = emf;
        xf.isAc = isAc;
        xf.vPri = vPri;
        xf.vPriAc = vPriAc;
        xf.turnsRatio = turnsRatio;
        xf.coupling = k;
        xf.dcBlocked = !isAc && Math.abs(vPri) > 0.01;
      }

      relaxVoltages();
    }

    // Helper to evaluate external Thevenin equivalent (Voc, Rth) seen by a pin's net,
    // excluding edges associated with specific internal component tags.
    const getNetThevenin = (net, excludeTags = []) => {
      if (!net) return { voc: 0, rth: Infinity };
      if (net.sources && net.sources.length > 0) {
        const v = [...net.sources].sort((a, b) => b.voltage - a.voltage)[0].voltage;
        return { voc: v, rth: 0.05 };
      }
      if (net.grounds && net.grounds.length > 0) {
        return { voc: 0, rth: 0.05 };
      }
      const neighbors = adjacency.get(net.id) || [];
      let sumG = 0;
      let sumVG = 0;
      for (const edge of neighbors) {
        if (edge.tag && excludeTags.includes(edge.tag)) continue;
        const g = 1 / Math.max(0.001, edge.resistance);
        sumG += g;
        sumVG += edge.net.voltage * g;
      }
      if (sumG <= 0) return { voc: 0, rth: Infinity };
      return { voc: sumVG / sumG, rth: 1 / sumG };
    };

    const BJT_DEFAULT_MODELS = {
      '2N2222': { beta: 160, vbe_on: 0.65, vce_sat: 0.20, early_voltage: 100, is_npn: true },
      'BC547':  { beta: 250, vbe_on: 0.66, vce_sat: 0.15, early_voltage: 120, is_npn: true },
      '2N3904': { beta: 100, vbe_on: 0.65, vce_sat: 0.20, early_voltage: 80,  is_npn: true },
      'TIP31C': { beta: 40,  vbe_on: 0.70, vce_sat: 0.30, early_voltage: 60,  is_npn: true },
      '2N2907': { beta: 160, vbe_on: 0.65, vce_sat: 0.20, early_voltage: 100, is_npn: false },
      'BC557':  { beta: 250, vbe_on: 0.66, vce_sat: 0.15, early_voltage: 120, is_npn: false },
      '2N3906': { beta: 100, vbe_on: 0.65, vce_sat: 0.20, early_voltage: 80,  is_npn: false },
      'TIP32C': { beta: 40,  vbe_on: 0.70, vce_sat: 0.30, early_voltage: 60,  is_npn: false },
    };

    const MOSFET_DEFAULT_MODELS = {
      '2N7000':  { vth: 2.1, rds_on: 1.2, kn: 0.1, lambda: 0.01, is_n: true },
      'IRF540N': { vth: 3.0, rds_on: 0.044, kn: 5.0, lambda: 0.005, is_n: true },
      'BS170':   { vth: 2.0, rds_on: 1.8, kn: 0.12, lambda: 0.01, is_n: true },
      'IRFZ44N': { vth: 2.5, rds_on: 0.0175, kn: 8.0, lambda: 0.005, is_n: true },
      'IRF9540N': { vth: -3.0, rds_on: 0.117, kn: 3.0, lambda: 0.005, is_n: false },
      'VP2106':   { vth: -2.0, rds_on: 5.0, kn: 0.08, lambda: 0.01, is_n: false },
      'BS250':    { vth: -2.2, rds_on: 7.0, kn: 0.05, lambda: 0.01, is_n: false },
      'IRF5305':  { vth: -2.5, rds_on: 0.06, kn: 5.0, lambda: 0.005, is_n: false },
    };

    const JFET_DEFAULT_MODELS = {
      '2N5457': { vp: -3.0, idss: 0.003, rds0: 200, lambda: 0.01, is_n: true },
      '2N3819': { vp: -4.0, idss: 0.010, rds0: 100, lambda: 0.01, is_n: true },
      'J201':   { vp: -0.8, idss: 0.0006, rds0: 400, lambda: 0.01, is_n: true },
      'BF245A': { vp: -1.5, idss: 0.004, rds0: 150, lambda: 0.01, is_n: true },
      '2N5460': { vp: 2.5,  idss: 0.0025, rds0: 250, lambda: 0.01, is_n: false },
      '2N3820': { vp: 3.5,  idss: 0.008,  rds0: 120, lambda: 0.01, is_n: false },
      'J174':   { vp: 3.0,  idss: 0.030,  rds0: 30,  lambda: 0.01, is_n: false },
    };

    const opampChannels = [];
    for (const inst of this.components) {
      if (inst.type === 'lm741') {
        opampChannels.push({
          inst, inpPin: 'INP', innPin: 'INN', outPin: 'OUT',
          vccpPin: 'VCCP', vccnPin: 'VCCN', stateKey: 'vOut',
        });
      } else if (inst.type === 'lm358') {
        opampChannels.push(
          { inst, inpPin: '1IN+', innPin: '1IN-', outPin: '1OUT', vccpPin: 'VCC', vccnPin: 'GND', stateKey: '1OUT' },
          { inst, inpPin: '2IN+', innPin: '2IN-', outPin: '2OUT', vccpPin: 'VCC', vccnPin: 'GND', stateKey: '2OUT' }
        );
      } else if (inst.type === 'lm324') {
        for (let k = 1; k <= 4; k++) {
          opampChannels.push({
            inst, inpPin: `${k}IN+`, innPin: `${k}IN-`, outPin: `${k}OUT`,
            vccpPin: 'VCC', vccnPin: 'GND', stateKey: `${k}OUT`,
          });
        }
      }
    }

    const solveOpAmps = (finalize = false) => {
      if (opampChannels.length === 0) {
        relaxVoltages();
        return;
      }
      const A_OL = 100000;
      const opampFixed = new Set();
      const solvable = [];

      for (const ch of opampChannels) {
        const { inst } = ch;
        inst.runtimeState = inst.runtimeState || {};
        const vccpNet = this.getNetForPin(inst.id, ch.vccpPin);
        const vccnNet = this.getNetForPin(inst.id, ch.vccnPin);
        const netP = this.getNetForPin(inst.id, ch.inpPin);
        const netN = this.getNetForPin(inst.id, ch.innPin);
        const outNet = this.getNetForPin(inst.id, ch.outPin);

        const vccpWired = Boolean(vccpNet && vccpNet.pins.size > 1);
        const vccpHasPower = Boolean(vccpNet && (vccpNet.sources.length > 0 || vccpNet.voltage > 0.5));
        let powered = !vccpWired || vccpHasPower;
        const vMax = vccpHasPower ? vccpNet.voltage : (vccpWired ? 0 : 5.0);
        let vMin = 0;
        if (vccnNet) {
          if (vccnNet.sources.length > 0) {
            vMin = vccnNet.sources.reduce((best, s) => (s.voltage < best.voltage ? s : best), vccnNet.sources[0]).voltage;
          } else if (vccnNet.grounds.length > 0) {
            vMin = 0;
          } else {
            vMin = vccnNet.voltage || 0;
          }
        }
        if (vMax <= vMin) powered = false;

        ch.netP = netP;
        ch.netN = netN;
        ch.outNet = outNet;
        ch.vMin = powered ? vMin : 0;
        ch.vMax = powered ? vMax : 0;
        ch.powered = powered;
        ch.vOut = 0;
        inst.runtimeState._vMin = ch.vMin;
        inst.runtimeState._vMax = ch.vMax;

        if (!powered) {
          if (outNet && !fixedNets.has(outNet.id)) {
            outNet.voltage = 0;
            opampFixed.add(outNet.id);
          }
          continue;
        }

        // Preserve DAC0808 I-to-V converter topology (DAC0808.IOUT -> INN with feedback Rf)
        let dacVOut = null;
        if (inst.type === 'lm741' && netN && outNet) {
          let dacInst = null;
          for (const p of netN.pins.values()) {
            const c = this.components.find(x => x.id === p.instId);
            if (c && c.type === 'ic_dac0808' && p.pinId === 'IOUT') { dacInst = c; break; }
          }
          if (dacInst) {
            for (const rComp of this.components) {
              if (rComp.type !== 'resistor') continue;
              const n1 = this.getNetForPin(rComp.id, 'p1');
              const n2 = this.getNetForPin(rComp.id, 'p2');
              if ((n1 === netN && n2 === outNet) || (n2 === netN && n1 === outNet)) {
                const rf = (Number(rComp.props?.value) || 220) *
                  (rComp.props?.unit === 'MΩ' ? 1e6 : rComp.props?.unit === 'kΩ' ? 1e3 : 1);
                const iOutA = ((dacInst.runtimeState?.iOut_mA) || 0) / 1000;
                dacVOut = Math.max(vMin, Math.min(vMax, iOutA * rf));
                break;
              }
            }
          }
        }
        if (dacVOut !== null) {
          ch.vOut = dacVOut;
          if (!fixedNets.has(outNet.id)) {
            outNet.voltage = dacVOut;
            opampFixed.add(outNet.id);
          }
          continue;
        }

        if (netP && netN && outNet && !fixedNets.has(outNet.id)) {
          opampFixed.add(outNet.id);
          solvable.push(ch);
        } else if (netP && netN) {
          const diff = netP.voltage - netN.voltage;
          ch.vOut = Math.max(vMin, Math.min(vMax, diff * A_OL));
        }
      }

      if (solvable.length > 0) {
        for (let iter = 0; iter < 12; iter++) {
          let maxOpampDelta = 0;
          for (const ch of solvable) {
            const prevV = Number.isFinite(ch.outNet.voltage) ? ch.outNet.voltage : 0;

            ch.outNet.voltage = 0;
            relaxVoltages(opampFixed);
            const f0 = ch.netP.voltage - ch.netN.voltage;

            ch.outNet.voltage = 1;
            relaxVoltages(opampFixed);
            const f1 = ch.netP.voltage - ch.netN.voltage;

            const slope = f1 - f0;
            let vOut;
            if (slope < -1e-9) {
              vOut = Math.max(ch.vMin, Math.min(ch.vMax, (A_OL * f0) / (1 - A_OL * slope)));
            } else {
              ch.outNet.voltage = prevV;
              relaxVoltages(opampFixed);
              const fPrev = ch.netP.voltage - ch.netN.voltage;
              vOut = Math.max(ch.vMin, Math.min(ch.vMax, fPrev * A_OL));
            }

            ch.outNet.voltage = vOut;
            ch.vOut = vOut;
            maxOpampDelta = Math.max(maxOpampDelta, Math.abs(vOut - prevV));
          }
          if (maxOpampDelta < 1e-6) break;
        }
      }
      relaxVoltages(opampFixed);

      for (const ch of opampChannels) {
        ch.inst.runtimeState[ch.stateKey] = ch.vOut;
        if (finalize && ch.outNet && !fixedNets.has(ch.outNet.id)) {
          ch.outNet.voltage = ch.vOut;
          if (ch.vOut !== 0) {
            ch.outNet.sources.push({
              type: 'ic_out',
              voltage: ch.vOut,
              rawVal: Math.max(0, Math.min(255, Math.round((ch.vOut / 5.0) * 255))),
              resistance: 0,
              instId: ch.inst.id,
              pinId: ch.outPin,
            });
          } else {
            ch.outNet.grounds.push({ instId: ch.inst.id, pinId: ch.outPin, resistance: 0 });
          }
        }
      }
    };

    // Non-linear resolution loop for Diodes, Bridge Rectifiers, BJTs, MOSFETs and JFETs
    const maxNonlinearPasses = (diodes.length > 0 || bridgeRectifiers.length > 0 || transistors.length > 0 || mosfets.length > 0 || jfets.length > 0) ? 3 : 0;
    for (let pass = 0; pass < maxNonlinearPasses; pass++) {
      let anyChange = false;

      // 4a. Diode Modeling (Piecewise-linear Vf = 0.65V + Ron = 1Ω)
      for (const inst of diodes) {
        const anode = this.getNetForPin(inst.id, 'anode');
        const cathode = this.getNetForPin(inst.id, 'cathode');
        const tag = 'diode_' + inst.id;
        removeEdgesByTag(tag);

        const vAnode = anode?.voltage ?? 0;
        const vCathode = cathode?.voltage ?? 0;
        const vDrop = 0.65;
        const forwardBiased = (vAnode - vCathode) >= vDrop;

        inst.runtimeState = inst.runtimeState || {};
        if (inst.runtimeState.conducting !== forwardBiased) anyChange = true;
        inst.runtimeState.conducting = forwardBiased;
        if (forwardBiased) {
          addEdge(anode, cathode, 1.0, tag, vDrop);
        }
      }

      // 4a-2. Bridge Rectifier Modeling (RS804 - 4 internal diodes with Vf = 0.65V + Ron = 1Ω)
      for (const inst of bridgeRectifiers) {
        const pos = this.getNetForPin(inst.id, 'pos') || this.getNetForPin(inst.id, '+') || this.getNetForPin(inst.id, 'p1');
        const ac1 = this.getNetForPin(inst.id, 'ac1') || this.getNetForPin(inst.id, '~1') || this.getNetForPin(inst.id, 'p2');
        const ac2 = this.getNetForPin(inst.id, 'ac2') || this.getNetForPin(inst.id, '~2') || this.getNetForPin(inst.id, 'p3');
        const neg = this.getNetForPin(inst.id, 'neg') || this.getNetForPin(inst.id, '-') || this.getNetForPin(inst.id, 'p4');
        const tag = 'bridge_' + inst.id;
        removeEdgesByTag(tag + '_d1');
        removeEdgesByTag(tag + '_d2');
        removeEdgesByTag(tag + '_d3');
        removeEdgesByTag(tag + '_d4');

        const vPos = pos?.voltage ?? 0;
        const vAc1 = ac1?.voltage ?? 0;
        const vAc2 = ac2?.voltage ?? 0;
        const vNeg = neg?.voltage ?? 0;

        const vDrop = 0.65;
        // D1: AC1 (anode) -> POS (cathode)
        const d1 = (vAc1 - vPos) >= vDrop;
        // D2: AC2 (anode) -> POS (cathode)
        const d2 = (vAc2 - vPos) >= vDrop;
        // D3: NEG (anode) -> AC1 (cathode)
        const d3 = (vNeg - vAc1) >= vDrop;
        // D4: NEG (anode) -> AC2 (cathode)
        const d4 = (vNeg - vAc2) >= vDrop;

        inst.runtimeState = inst.runtimeState || {};
        const conducting = d1 || d2 || d3 || d4;
        if (inst.runtimeState.conducting !== conducting ||
            inst.runtimeState.d1 !== d1 || inst.runtimeState.d2 !== d2 ||
            inst.runtimeState.d3 !== d3 || inst.runtimeState.d4 !== d4) {
          anyChange = true;
        }
        inst.runtimeState.conducting = conducting;
        inst.runtimeState.d1 = d1;
        inst.runtimeState.d2 = d2;
        inst.runtimeState.d3 = d3;
        inst.runtimeState.d4 = d4;

        if (d1 && ac1 && pos) addEdge(ac1, pos, 1.0, tag + '_d1', vDrop);
        if (d2 && ac2 && pos) addEdge(ac2, pos, 1.0, tag + '_d2', vDrop);
        if (d3 && neg && ac1) addEdge(neg, ac1, 1.0, tag + '_d3', vDrop);
        if (d4 && neg && ac2) addEdge(neg, ac2, 1.0, tag + '_d4', vDrop);
      }

      // 4b. BJT Transistor Modeling (Cutoff, Active Region with Early Effect, Saturation Region)
      for (const inst of transistors) {
        const isNPN = inst.type === 'npn_transistor';
        const base = this.getNetForPin(inst.id, 'base');
        const emitter = this.getNetForPin(inst.id, 'emitter');
        const collector = this.getNetForPin(inst.id, 'collector');

        const tagB = 'trans_b_' + inst.id;
        const tagC = 'trans_c_' + inst.id;
        removeEdgesByTag(tagB);
        removeEdgesByTag(tagC);

        inst.runtimeState = inst.runtimeState || {};
        const model = inst.props?.model || (isNPN ? '2N2222' : '2N3906');
        const preset = (window.BJT_MODELS && window.BJT_MODELS[model])
          || BJT_DEFAULT_MODELS[model] || {};
        const beta = Math.max(1, Number(inst.props?.beta ?? preset.beta ?? (isNPN ? 160 : 100)));
        const vbe_on = Math.max(0.1, Number(inst.props?.vbe_on ?? preset.vbe_on ?? 0.65));
        const vce_sat = Math.max(0.01, Number(inst.props?.vce_sat ?? preset.vce_sat ?? 0.20));
        const va = Math.max(10, Number(inst.props?.early_voltage ?? preset.early_voltage ?? 100));

        const selfTags = [tagB, tagC];
        const bTh = getNetThevenin(base, selfTags);
        const cTh = getNetThevenin(collector, selfTags);
        const vE = emitter?.voltage ?? 0;

        let region = 'cutoff';
        let ib = 0;
        let ic = 0;
        let rce = 1e7;
        let rbe = 1e7;

        if (isNPN) {
          // --- NPN Transistor ---
          const isForward = bTh.voc > vE + vbe_on;
          if (isForward && base && emitter) {
            ib = Math.max(0, (bTh.voc - (vE + vbe_on)) / (bTh.rth + 25));
            rbe = Math.max(10, (vE + vbe_on) / Math.max(1e-8, ib));
            addEdge(base, emitter, rbe, tagB);
          }

          if (ib > 1e-8 && cTh.voc > vE && collector && emitter) {
            const vceEst = Math.max(0, cTh.voc - vE);
            const icActive = beta * ib * (1 + vceEst / va);
            const icSatMax = Math.max(0, (cTh.voc - (vE + vce_sat)) / Math.max(0.1, cTh.rth));

            if (icActive >= icSatMax) {
              // Saturation: VCE drops to VCE(sat), current is load limited
              region = 'saturation';
              ic = icSatMax;
              rce = Math.max(8, vce_sat / Math.max(1e-5, ic));
            } else {
              // Active: IC = beta * IB * (1 + VCE / VA)
              region = 'active';
              ic = icActive;
              const vceDrop = Math.max(vce_sat, cTh.voc - vE - ic * cTh.rth);
              rce = Math.max(8, vceDrop / Math.max(1e-6, ic));
            }
            addEdge(collector, emitter, rce, tagC);
          }
        } else {
          // --- PNP Transistor ---
          const isForward = bTh.voc < vE - vbe_on;
          if (isForward && base && emitter) {
            ib = Math.max(0, ((vE - vbe_on) - bTh.voc) / (bTh.rth + 25));
            rbe = Math.max(10, vbe_on / Math.max(1e-8, ib));
            addEdge(emitter, base, rbe, tagB);
          }

          if (ib > 1e-8 && cTh.voc < vE && collector && emitter) {
            const vecEst = Math.max(0, vE - cTh.voc);
            const icActive = beta * ib * (1 + vecEst / va);
            const icSatMax = Math.max(0, ((vE - vce_sat) - cTh.voc) / Math.max(0.1, cTh.rth));

            if (icActive >= icSatMax) {
              // Saturation: VEC drops to VEC(sat)
              region = 'saturation';
              ic = icSatMax;
              rce = Math.max(8, vce_sat / Math.max(1e-5, ic));
            } else {
              // Active: IC = beta * IB * (1 + VEC / VA)
              region = 'active';
              ic = icActive;
              const vecDrop = Math.max(vce_sat, vE - cTh.voc - ic * cTh.rth);
              rce = Math.max(8, vecDrop / Math.max(1e-6, ic));
            }
            addEdge(emitter, collector, rce, tagC);
          }
        }

        const conducting = region !== 'cutoff';
        if (inst.runtimeState.conducting !== conducting || inst.runtimeState.region !== region) {
          anyChange = true;
        }

        inst.runtimeState.conducting = conducting;
        inst.runtimeState.region = region;
        inst.runtimeState.ib = ib;
        inst.runtimeState.ic = ic;
        inst.runtimeState.ie = ib + ic;
        inst.runtimeState.rce = rce;
        inst.runtimeState.rbe = rbe;
        inst.runtimeState.model = model;
        inst.runtimeState.beta = beta;
        inst.runtimeState.vbe_on = vbe_on;
        inst.runtimeState.vce_sat = vce_sat;
        inst.runtimeState.early_voltage = va;
      }

      // 4c. MOSFET Modeling (Cutoff, Linear/Ohmic, Saturation, and Body Diode)
      for (const inst of mosfets) {
        const isN = (inst.type === 'n_mosfet' || inst.type === 'n_channel_mosfet');
        const gate = this.getNetForPin(inst.id, 'gate');
        const drain = this.getNetForPin(inst.id, 'drain');
        const source = this.getNetForPin(inst.id, 'source');

        const tagDS = 'mos_ds_' + inst.id;
        const tagBody = 'mos_body_' + inst.id;
        removeEdgesByTag(tagDS);
        removeEdgesByTag(tagBody);

        inst.runtimeState = inst.runtimeState || {};
        const defaultModel = isN ? '2N7000' : 'IRF9540N';
        const model = inst.props?.model || defaultModel;
        const preset = (window.MOSFET_MODELS && window.MOSFET_MODELS[model])
          || MOSFET_DEFAULT_MODELS[model] || {};

        const vth = Number(inst.props?.vth ?? preset.vth ?? (isN ? 2.1 : -3.0));
        const rds_on = Math.max(0.005, Number(inst.props?.rds_on ?? preset.rds_on ?? (isN ? 1.2 : 0.117)));
        const kn = Math.max(0.001, Number(inst.props?.kn ?? preset.kn ?? (isN ? 0.1 : 3.0)));
        const lambda = Math.max(0, Number(inst.props?.lambda ?? preset.lambda ?? 0.01));

        const selfTags = [tagDS, tagBody];
        const gTh = getNetThevenin(gate, selfTags);
        const dTh = getNetThevenin(drain, selfTags);
        const sTh = getNetThevenin(source, selfTags);

        let region = 'cutoff';
        let id = 0;
        let rds = 1e7;
        let bodyDiodeConducting = false;

        const vG = gTh.voc;
        const vD = dTh.voc;
        const vS = sTh.voc;
        const rExt = (dTh.rth || 0) + (sTh.rth || 0);

        if (isN) {
          // --- N-Channel Enhancement MOSFET ---
          // Body diode from Source (anode) to Drain (cathode)
          if (vS > vD + 0.65 && source && drain) {
            bodyDiodeConducting = true;
            addEdge(source, drain, 10, tagBody);
          }

          const vgs = vG - vS;
          const vov = vgs - vth;
          const vdsExt = Math.max(0, vD - vS);

          if (vov > 0 && drain && source) {
            const idSat = kn * (vov * vov) * (1 + lambda * vdsExt);
            const idMax = vdsExt / Math.max(0.01, rExt + rds_on);

            if (idSat >= idMax || vdsExt < vov) {
              // Linear / Ohmic region (switch ON)
              region = 'linear';
              const rChannel = 1 / Math.max(1e-4, 2 * kn * vov);
              rds = Math.max(rds_on, rds_on + rChannel);
              id = vdsExt / Math.max(0.01, rExt + rds);
            } else {
              // Saturation region (pinch-off, amplifier)
              region = 'saturation';
              id = idSat;
              const vdsDrop = Math.max(vov, vdsExt - id * rExt);
              rds = Math.max(rds_on, vdsDrop / Math.max(1e-6, id));
            }
            addEdge(drain, source, rds, tagDS);
          }
        } else {
          // --- P-Channel Enhancement MOSFET ---
          // Body diode from Drain (anode) to Source (cathode)
          if (vD > vS + 0.65 && drain && source) {
            bodyDiodeConducting = true;
            addEdge(drain, source, 10, tagBody);
          }

          const vsg = vS - vG;
          const absVth = Math.abs(vth);
          const vov = vsg - absVth;
          const vsdExt = Math.max(0, vS - vD);

          if (vov > 0 && drain && source) {
            const idSat = kn * (vov * vov) * (1 + lambda * vsdExt);
            const idMax = vsdExt / Math.max(0.01, rExt + rds_on);

            if (idSat >= idMax || vsdExt < vov) {
              // Linear / Ohmic region
              region = 'linear';
              const rChannel = 1 / Math.max(1e-4, 2 * kn * vov);
              rds = Math.max(rds_on, rds_on + rChannel);
              id = vsdExt / Math.max(0.01, rExt + rds);
            } else {
              // Saturation region
              region = 'saturation';
              id = idSat;
              const vsdDrop = Math.max(vov, vsdExt - id * rExt);
              rds = Math.max(rds_on, vsdDrop / Math.max(1e-6, id));
            }
            addEdge(source, drain, rds, tagDS);
          }
        }

        const conducting = (region !== 'cutoff') || bodyDiodeConducting;
        if (inst.runtimeState.conducting !== conducting || inst.runtimeState.region !== region) {
          anyChange = true;
        }

        inst.runtimeState.conducting = conducting;
        inst.runtimeState.region = region;
        inst.runtimeState.id = id;
        inst.runtimeState.is_current = id;
        inst.runtimeState.ig = 0; // Insulated Gate
        inst.runtimeState.rds = rds;
        inst.runtimeState.model = model;
        inst.runtimeState.vth = vth;
        inst.runtimeState.rds_on = rds_on;
        inst.runtimeState.kn = kn;
        inst.runtimeState.body_diode = bodyDiodeConducting;
      }

      // 4d. JFET Modeling (Depletion mode: normally ON, cutoff when gate reverse-biased past Vp)
      for (const inst of jfets) {
        const isN = (inst.type === 'n_jfet' || inst.type === 'n_channel_jfet');
        const gate = this.getNetForPin(inst.id, 'gate');
        const drain = this.getNetForPin(inst.id, 'drain');
        const source = this.getNetForPin(inst.id, 'source');

        const tagDS = 'jfet_ds_' + inst.id;
        const tagGate = 'jfet_gate_' + inst.id;
        removeEdgesByTag(tagDS);
        removeEdgesByTag(tagGate);

        inst.runtimeState = inst.runtimeState || {};
        const defaultModel = isN ? '2N5457' : '2N5460';
        const model = inst.props?.model || defaultModel;
        const preset = (window.JFET_MODELS && window.JFET_MODELS[model])
          || JFET_DEFAULT_MODELS[model] || {};

        const vp = Number(inst.props?.vp ?? preset.vp ?? (isN ? -3.0 : 2.5));
        const idss = Math.max(1e-5, Number(inst.props?.idss ?? preset.idss ?? (isN ? 0.003 : 0.0025)));
        const rds0 = Math.max(10, Number(inst.props?.rds0 ?? preset.rds0 ?? (isN ? 200 : 250)));
        const lambda = Math.max(0, Number(inst.props?.lambda ?? preset.lambda ?? 0.01));

        const selfTags = [tagDS, tagGate];
        const gTh = getNetThevenin(gate, selfTags);
        const dTh = getNetThevenin(drain, selfTags);
        const sTh = getNetThevenin(source, selfTags);

        let region = 'cutoff';
        let id = 0;
        let ig = 0;
        let rds = 1e7;

        const vG = gTh.voc;
        const vD = dTh.voc;
        const vS = sTh.voc;
        const rExt = (dTh.rth || 0) + (sTh.rth || 0);

        if (isN) {
          // --- N-Channel JFET (Vp < 0, normally ON at Vgs = 0) ---
          // Gate forward-biased diode clamp at ~0.65V
          if (vG > vS + 0.65 && gate && source) {
            ig = Math.max(0, (vG - (vS + 0.65)) / ((gTh.rth || 0) + 25));
            addEdge(gate, source, 25, tagGate);
          }

          const vgs = Math.min(0.65, vG - vS);
          const vdsExt = Math.max(0, vD - vS);

          if (vgs > vp && drain && source) {
            const u = Math.max(0, 1 - vgs / vp); // headroom from pinch-off: 0 at Vp, 1 at 0V
            const vdsSat = -vp * u; // pinch-off drain voltage
            const idSat = idss * (u * u) * (1 + lambda * vdsExt);
            const rChannel = rds0 / Math.max(0.01, u);
            const idMax = vdsExt / Math.max(0.01, rExt + rChannel);

            if (idSat >= idMax || vdsExt < vdsSat) {
              // Ohmic region
              region = 'ohmic';
              rds = Math.max(rds0, rChannel);
              id = vdsExt / Math.max(0.01, rExt + rds);
            } else {
              // Saturation region (pinch-off, current saturation)
              region = 'saturation';
              id = idSat;
              const vdsDrop = Math.max(vdsSat, vdsExt - id * rExt);
              rds = Math.max(rds0, vdsDrop / Math.max(1e-6, id));
            }
            addEdge(drain, source, rds, tagDS);
          }
        } else {
          // --- P-Channel JFET (Vp > 0, normally ON at Vgs = 0) ---
          // Gate forward-biased clamp if Source > Gate + 0.65V
          if (vS > vG + 0.65 && gate && source) {
            ig = Math.max(0, (vS - (vG + 0.65)) / ((gTh.rth || 0) + 25));
            addEdge(source, gate, 25, tagGate);
          }

          const vgs = Math.max(-0.65, vG - vS);
          const vsdExt = Math.max(0, vS - vD);

          if (vgs < vp && drain && source) {
            const u = Math.max(0, 1 - vgs / vp);
            const vsdSat = vp * u;
            const idSat = idss * (u * u) * (1 + lambda * vsdExt);
            const rChannel = rds0 / Math.max(0.01, u);
            const idMax = vsdExt / Math.max(0.01, rExt + rChannel);

            if (idSat >= idMax || vsdExt < vsdSat) {
              // Ohmic region
              region = 'ohmic';
              rds = Math.max(rds0, rChannel);
              id = vsdExt / Math.max(0.01, rExt + rds);
            } else {
              // Saturation region
              region = 'saturation';
              id = idSat;
              const vsdDrop = Math.max(vsdSat, vsdExt - id * rExt);
              rds = Math.max(rds0, vsdDrop / Math.max(1e-6, id));
            }
            addEdge(source, drain, rds, tagDS);
          }
        }

        const conducting = region !== 'cutoff';
        if (inst.runtimeState.conducting !== conducting || inst.runtimeState.region !== region) {
          anyChange = true;
        }

        inst.runtimeState.conducting = conducting;
        inst.runtimeState.region = region;
        inst.runtimeState.id = id;
        inst.runtimeState.is_current = id + ig;
        inst.runtimeState.ig = ig;
        inst.runtimeState.rds = rds;
        inst.runtimeState.model = model;
        inst.runtimeState.vp = vp;
        inst.runtimeState.idss = idss;
        inst.runtimeState.rds0 = rds0;
      }

      solveOpAmps(false);
      if (!anyChange && pass > 0) break;
    }

    solveOpAmps(true);

    // Populate post-solve voltages and power dissipation for all transistors
    for (const inst of transistors) {
      const rs = inst.runtimeState || {};
      const baseV = this.getNetForPin(inst.id, 'base')?.voltage ?? 0;
      const emitterV = this.getNetForPin(inst.id, 'emitter')?.voltage ?? 0;
      const collectorV = this.getNetForPin(inst.id, 'collector')?.voltage ?? 0;

      rs.vbe = Math.abs(baseV - emitterV);
      rs.vce = Math.abs(collectorV - emitterV);
      rs.vcb = Math.abs(collectorV - baseV);
      rs.beta_actual = (rs.ib && rs.ib > 1e-7) ? (rs.ic / rs.ib) : (rs.beta || 100);
      rs.power = (rs.vce || 0) * (rs.ic || 0) + (rs.vbe || 0) * (rs.ib || 0);
    }

    // Populate post-solve voltages and power dissipation for all MOSFETs
    for (const inst of mosfets) {
      const rs = inst.runtimeState || {};
      const gateV = this.getNetForPin(inst.id, 'gate')?.voltage ?? 0;
      const drainV = this.getNetForPin(inst.id, 'drain')?.voltage ?? 0;
      const sourceV = this.getNetForPin(inst.id, 'source')?.voltage ?? 0;

      rs.vgs = gateV - sourceV;
      rs.vds = drainV - sourceV;
      rs.vsg = sourceV - gateV;
      rs.vsd = sourceV - drainV;
      rs.power = Math.abs(rs.vds * (rs.id || 0));
    }

    // Populate post-solve voltages and power dissipation for all JFETs
    for (const inst of jfets) {
      const rs = inst.runtimeState || {};
      const gateV = this.getNetForPin(inst.id, 'gate')?.voltage ?? 0;
      const drainV = this.getNetForPin(inst.id, 'drain')?.voltage ?? 0;
      const sourceV = this.getNetForPin(inst.id, 'source')?.voltage ?? 0;

      rs.vgs = gateV - sourceV;
      rs.vds = drainV - sourceV;
      rs.vsg = sourceV - gateV;
      rs.vsd = sourceV - drainV;
      rs.power = Math.abs(rs.vds * (rs.id || 0));
    }

    // Populate post-solve state for capacitors (when transient dt > 0)
    for (const cap of capacitors) {
      const v1 = cap.net1?.voltage ?? 0;
      const v2 = cap.net2?.voltage ?? 0;
      const vCap = v1 - v2;
      const rs = cap.inst.runtimeState = cap.inst.runtimeState || {};
      rs._vCapPrev = vCap;
      rs.voltage = vCap;
      rs.capacitanceF = cap.capF;
      rs.current = cap.capF * ((vCap - cap.vPrev) / dt);
      rs.energy = 0.5 * cap.capF * vCap * vCap;
    }

    // Populate post-solve state for all inductors
    for (const entry of inductors) {
      const inst = entry.inst || entry;
      const rs = inst.runtimeState = inst.runtimeState || {};
      const v1 = (entry.net1 ? entry.net1.voltage : this.getNetForPin(inst.id, 'p1')?.voltage) ?? 0;
      const v2 = (entry.net2 ? entry.net2.voltage : this.getNetForPin(inst.id, 'p2')?.voltage) ?? 0;
      const rDc = Math.max(0.01, Number(inst.props?.dcr ?? 1.0) || 1.0);
      const inductanceH = entry.indH || this._parseInductanceH(inst);
      const current = entry.inst
        ? ((v1 - v2) - entry.offsetV) / entry.rEq
        : (v1 - v2) / rDc;
      if (entry.inst) rs._iIndPrev = current;
      rs.dcr = rDc;
      rs.inductanceH = inductanceH;
      rs.vDrop = v1 - v2;
      rs.current = current;
      rs.energy = 0.5 * inductanceH * current * current;
    }

    // Populate post-solve state for all transformers
    for (const xf of transformers) {
      const { inst, s1, s2, rPri, rSec, emf, vPri, vPriAc, turnsRatio, coupling, isAc, dcBlocked } = xf;
      const rs = inst.runtimeState = inst.runtimeState || {};
      const vS1 = s1?.voltage ?? 0;
      const vS2 = s2?.voltage ?? 0;
      const vSec = vS1 - vS2;
      rs.vPri = vPri;
      rs.vPriAc = vPriAc;
      rs.vSec = vSec;
      rs.emf = emf;
      rs.turnsRatio = turnsRatio;
      rs.coupling = coupling;
      rs.isAc = isAc;
      rs.dcBlocked = dcBlocked;
      rs.iPri = vPri / rPri;
      rs.iSec = (emf - vSec) / rSec;

      if (Math.abs(emf) > 1e-6) {
        if (s1 && s1.sources.length === 0 && vS1 > 0) {
          s1.sources.push({ type: 'transformer', voltage: vS1, rawVal: 255, resistance: rSec, instId: inst.id, pinId: 's1' });
        }
        if (s2 && s2.sources.length === 0 && vS2 > 0) {
          s2.sources.push({ type: 'transformer', voltage: vS2, rawVal: 255, resistance: rSec, instId: inst.id, pinId: 's2' });
        }
        if (vS1 >= vS2) {
          if (s2 && s2.grounds.length === 0 && (!s1 || s1.grounds.length === 0)) {
            s2.grounds.push({ instId: inst.id, pinId: 's2', resistance: rSec });
          }
        } else {
          if (s1 && s1.grounds.length === 0 && (!s2 || s2.grounds.length === 0)) {
            s1.grounds.push({ instId: inst.id, pinId: 's1', resistance: rSec });
          }
        }
      }
    }

    // Store adjacency for getSourceAtPin/hasGroundAtPin traversal
    this._adjacency = adjacency;

    // 5. Calculate equivalent resistance to ground for each net
    for (const [, net] of this.nets) {
      net.resistanceToGround = this._calcResistanceToGround(net);
    }
  }

  /**
   * Detect series-cascaded batteries (POS of one wired to NEG of another)
   * and stack their voltages so the multimeter/load sees the sum.
   *
   * Only the bottom battery's NEG is a true 0 V ground; intermediate battery
   * NEG pins sit at elevated potential and must not be marked as ground.
   */
  _resolveBatteryStacks() {
    const batteries = this.components.filter(c => c.type === 'battery');
    if (batteries.length <= 1) return;

    const netId = (instId, pinId) => this.getNetForPin(instId, pinId)?.id;

    // belowMap: batteryId → id of the battery it sits on top of
    // (this battery's NEG shares a net with that battery's POS)
    const belowMap = new Map();
    for (const b of batteries) {
      const negNetId = netId(b.id, 'neg');
      if (!negNetId) continue;
      for (const a of batteries) {
        if (a.id === b.id) continue;
        if (netId(a.id, 'pos') === negNetId) {
          belowMap.set(b.id, a.id);
          break;
        }
      }
    }

    // No series chain (single, parallel, or unconnected) — leave as-is
    if (belowMap.size === 0) return;

    // Cumulative voltage from the bottom of each stack up to this battery
    const cumulative = new Map();
    const computeCumulative = (battId, visited = new Set()) => {
      if (cumulative.has(battId)) return cumulative.get(battId);
      if (visited.has(battId)) return 0;
      visited.add(battId);
      const batt = batteries.find(b => b.id === battId);
      const v = Number(batt.runtimeState?.voltage ?? batt.props?.voltage ?? 3.7);
      const belowId = belowMap.get(battId);
      const total = belowId ? computeCumulative(belowId, visited) + v : v;
      cumulative.set(battId, total);
      return total;
    };
    for (const b of batteries) computeCumulative(b.id);

    for (const b of batteries) {
      const cumV = cumulative.get(b.id);
      const posNet = this.getNetForPin(b.id, 'pos');
      const negNet = this.getNetForPin(b.id, 'neg');

      // POS source voltage = stack voltage (not just this cell's voltage)
      if (posNet) {
        const existing = posNet.sources.find(s => s.type === 'battery' && s.instId === b.id);
        if (existing) {
          existing.voltage = cumV;
        } else {
          posNet.sources.push({
            type: 'battery', voltage: cumV, rawVal: 255,
            resistance: 0, instId: b.id, pinId: 'pos',
          });
        }
      }

      // Only the bottom battery (nothing sits on a chain below it via being
      // a key of belowMap) keeps NEG as ground. Intermediate NEG pins float.
      const isBottom = !belowMap.has(b.id);
      if (negNet) {
        if (isBottom) {
          if (!negNet.grounds.some(g => g.instId === b.id && g.pinId === 'neg')) {
            negNet.grounds.push({ instId: b.id, pinId: 'neg', resistance: 0 });
          }
        } else {
          negNet.grounds = negNet.grounds.filter(
            g => !(g.instId === b.id && g.pinId === 'neg')
          );
        }
      }
    }
  }

  /**
   * Classify a component's pins as voltage sources or grounds.
   */
  _classifyComponent(inst) {
    const netOf = (pinId) => this.getNetForPin(inst.id, pinId);
    const addSource = (pinId, type, voltage, rawVal, resistance) => {
      const net = netOf(pinId);
      if (net) net.sources.push({ type, voltage, rawVal: rawVal ?? 255, resistance: resistance || 0, instId: inst.id, pinId });
    };
    const addGround = (pinId, type, resistance) => {
      const net = netOf(pinId);
      if (net) net.grounds.push({ instId: inst.id, pinId, type: type || 'gnd', resistance: resistance || 0 });
    };

    switch (inst.type) {
      case 'arduino_uno':
      case 'arduino_nano':
      case 'esp32_devkit_v1':
      case 'esp32_s3':
      case 'esp32_c3':
      case 'esp32_cam':
      case 'stm32f746_disco':
      case 'lpc2148':
      case 'pico2w':
      case 'teensy41':
      case 'intel_8085':
      case 'intel_8051':
      case 'industrial_plc': {
        const is3v3 = (inst.type === 'esp32_devkit_v1' || inst.type === 'esp32_s3' || inst.type === 'esp32_c3' || inst.type === 'esp32_cam' || inst.type === 'stm32f746_disco' || inst.type === 'lpc2148' || inst.type === 'pico2w' || inst.type === 'teensy41');
        const maxV = is3v3 ? 3.3 : 5.0;
        const sim = (this._canvas && typeof this._canvas._getSimForInst === 'function')
          ? this._canvas._getSimForInst(inst)
          : (typeof window !== 'undefined' ? window.ArduinoSim : null);

        // Iterate over all pins on this component that have nets
        for (const [pinKey, net] of this.pinToNet) {
          if (!pinKey.startsWith(inst.id + ':')) continue;
          const pinId = pinKey.slice(inst.id.length + 1);

          if (inst.type === 'industrial_plc' && pinId === 'COM') {
            addGround(pinId, 'gnd');
          } else if (inst.type === 'industrial_plc' && pinId === '24V') {
            if (!this._railHasBattery(inst.id, pinId)) addSource(pinId, '24v', 24.0, 255);
          } else if (inst.type === 'lpc2148' && pinId === 'VCC') {
            if (!this._railHasBattery(inst.id, pinId)) addSource(pinId, '3v3', 3.3, 168);
          } else if (pinId === '5V' || pinId === 'VIN' || pinId === '5V2' || pinId === 'VCC' || pinId === 'VBUS' || pinId === 'IOREF') {
            // A battery wired straight to the supply rail IS the supply —
            // don't override its voltage with the board's fixed 5 V rail.
            if (!this._railHasBattery(inst.id, pinId)) addSource(pinId, '5v', 5.0, 255);
          } else if (pinId === '3V3' || pinId === '3V3OUT' || pinId === '3V3_1' || pinId === '3V3_2' || pinId === '3.3V') {
            if (!this._railHasBattery(inst.id, pinId)) addSource(pinId, '3v3', 3.3, 168);
          } else if (pinId === 'RST' || pinId === 'RST1' || pinId === 'RST2' || pinId === 'EN' || pinId === 'PROGRAM') {
            // Reset pin is an active-low input with internal pull-up to supply rail
            addSource(pinId, 'pullup', maxV, 255, 10000);
          } else if (pinId === 'GND1' || pinId === 'GND2' || pinId === 'GND3' || pinId === 'GND4' || pinId === 'GND5' || pinId === 'GND6' || pinId === 'GND7' || pinId === 'GND_D' || pinId === 'GND' || pinId === 'AGND') {
            addGround(pinId, 'gnd');
          } else {
            const pinNum = this._canvas?._pinToNumber?.(pinId);
            if (pinNum != null) {
              const pinMode = sim?.pinModes?.[`pin_${pinNum}`];
              // ESP32 GPIO34-39 are input-only, and analog pins (A0-A7 / ADC / Teensy 14-27, 38-41 / Pico GP26-GP28) default to
              // high-impedance inputs: they never drive the graph unless explicitly set to OUTPUT.
              const compDefs = (typeof COMPONENT_DEFS !== 'undefined' ? COMPONENT_DEFS : (window.ArduinoComponents?.COMPONENT_DEFS || {}));
              const pinDef = compDefs[inst.type]?.pins?.find(p => p.id === pinId);
              const isAnalog = /^A\d+$/.test(pinId) || pinId.startsWith('ADC') || pinDef?.type === 'analog'
                || (inst.type === 'teensy41' && ((pinNum >= 14 && pinNum <= 27) || (pinNum >= 38 && pinNum <= 41)))
                || (inst.type === 'pico2w' && (pinId === 'GP26' || pinId === 'GP27' || pinId === 'GP28'));
              const inputOnly = (inst.type === 'esp32_devkit_v1' && pinNum >= 34 && pinNum <= 39)
                || (inst.type === 'industrial_plc' && /^I0_\d+$/.test(pinId));
              const isDrivenMode = pinMode === 'OUTPUT' || pinMode === 'DAC' || pinMode === 'PWM';
              if (inputOnly || pinMode === 'INPUT' || pinMode === 'INPUT_PULLUP' || pinMode === 'INPUT_PULLDOWN' || (isAnalog && !isDrivenMode)) {
                // Input pins are passive readers — don't drive the electrical graph.
                // Their solved voltages are fed back to pinStates in updateSimState.
              } else {
                const pinKey = `pin_${pinNum}`;
                const isTone = Boolean(sim && typeof sim.isToneActive === 'function' && sim.isToneActive(pinKey));
                const rawVal = sim?.pinStates?.[pinKey] || 0;
                const exactDacV = sim?._dacVoltages?.[pinKey];
                const isAnalogDrive = pinMode === 'DAC' || pinMode === 'PWM' || exactDacV !== undefined;
                if (isTone || (exactDacV !== undefined ? exactDacV > 0 : rawVal > 0)) {
                  const vOut = isTone
                    ? (maxV * 0.5)
                    : (exactDacV !== undefined ? exactDacV : (isAnalogDrive ? maxV * (rawVal / 255) : maxV * (rawVal > 1 ? rawVal / 255 : 1)));
                  const net = netOf(pinId);
                  if (net) {
                    net.sources.push({
                      type: isAnalogDrive ? 'dac' : 'digital',
                      voltage: vOut,
                      rawVal: isTone ? 128 : rawVal,
                      resistance: 0,
                      instId: inst.id,
                      pinId,
                      pinKey,
                      isTone,
                    });
                  }
                } else {
                  addGround(pinId, 'digital_low');
                }
              }
            }
          }
        }
        break;
      }
      case 'power_5v':
        addSource('vcc', '5v', 5.0, 255);
        addGround('gnd', 'gnd');
        break;
      case 'logic_level_in':
        // Free logic input tag - drives the net as a constant 0/1 source
        if (inst.props && inst.props.level) addSource('out', 'logic_high', 5.0, 255);
        else addGround('out', 'logic_low');
        break;
      case 'water_flow_sensor': {
        // YF-S201 Hall-effect pulse output: push-pull square wave on SIG.
        // Driving the net here (instead of poking pinStates directly) lets the
        // INPUT/INPUT_PULLUP feed-back in updateSimState derive the pin level
        // and emit the edges that fire the sketch's attachInterrupt().
        if (inst.runtimeState && inst.runtimeState.pulseHigh) addSource('SIG', 'digital', 5.0, 255);
        else addGround('SIG', 'digital_low');
        break;
      }
      case 'mq2_gas':
      case 'mq3_gas':
      case 'mq7_gas':
      case 'mq135_gas': {
        const gasLevel = Number(inst.runtimeState?.gasLevel ?? inst.props?.gasLevel ?? 0);
        const threshold = Number(inst.runtimeState?.threshold ?? inst.props?.threshold ?? 500);
        const vA0 = Math.max(0, Math.min(5, (gasLevel / 1023) * 5.0));
        addSource('A0', 'analog_out', vA0, Math.round((gasLevel / 1023) * 255));
        if (gasLevel > threshold) addSource('D0', 'digital', 5.0, 255);
        else addGround('D0', 'digital_low');
        break;
      }
      case 'pulse_sensor': {
        const sim = (this._canvas && typeof this._canvas._getSimForInst === 'function')
          ? this._canvas._getSimForInst(inst)
          : (typeof window !== 'undefined' ? window.ArduinoSim : null);
        const sample = window.ArduSimSensors?.computePulseSignal
          ? window.ArduSimSensors.computePulseSignal(inst, sim ? (sim.simTime || 0) : 0)
          : { signal: Number(inst.runtimeState?.signal ?? 512) };
        const vSig = Math.max(0, Math.min(5, (sample.signal / 1023) * 5.0));
        addSource('SIG', 'analog_out', vSig, Math.round((sample.signal / 1023) * 255));
        break;
      }
      case 'max30102':
      case 'max30100': {
        if (inst.runtimeState && inst.runtimeState.beat) addGround('INT', 'digital_low');
        else addSource('INT', 'digital', 3.3, 255);
        break;
      }
      case 'power_gnd':
        addGround('gnd', 'gnd');
        break;
      case 'mb102_power': {
        const powered = inst.runtimeState?.powered ?? inst.props?.powered ?? 1;
        if (powered) {
          const topV = inst.runtimeState?.topVoltage ?? inst.props?.topVoltage ?? '5V';
          const botV = inst.runtimeState?.bottomVoltage ?? inst.props?.bottomVoltage ?? '3.3V';
          const voltageMap = { '5V': 5.0, '3.3V': 3.3, 'OFF': 0 };
          if (voltageMap[topV] > 0) addSource('vcc_t', topV, voltageMap[topV], 255);
          if (voltageMap[botV] > 0) addSource('vcc_b', botV, voltageMap[botV], 255);
          addSource('aux_5v', '5V', 5.0, 255);
          addSource('aux_3v3', '3.3V', 3.3, 255);
        }
        addGround('gnd_t', 'gnd');
        addGround('gnd_b', 'gnd');
        addGround('aux_gnd', 'gnd');
        break;
      }
      case 'bench_power_supply': {
        const powered = inst.runtimeState?.powered ?? inst.props?.powered ?? 1;
        const outputOn = powered && (inst.runtimeState?.outputEnabled ?? inst.props?.outputEnabled ?? 1);
        const vSet = inst.runtimeState?.voltageSet ?? inst.props?.voltageSet ?? 12.0;
        if (outputOn && vSet > 0) {
          addSource('POS', 'bench_v+', vSet, 255);
          addSource('NEG', 'bench_v-', -vSet, 0);
        }
        if (powered) addSource('VCC_5V', '5V_fixed', 5.0, 255);
        addGround('GND', 'gnd');
        addGround('GND_5V', 'gnd');
        break;
      }
      case 'battery': {
        const voltage = inst.runtimeState?.voltage ?? inst.props?.voltage ?? 3.7;
        addSource('pos', 'battery', voltage, 255);
        addGround('neg', 'gnd');
        break;
      }
      case 'ic_555':
      case 'ic_74hc04':
      case 'ic_74hc00':
      case 'ic_74hc08':
      case 'ic_74hc32':
      case 'ic_74hc595':
      case 'ic_74hc138':
      case 'ic_74hc245':
      case 'ic_74hc74':
      case 'ic_74hc165':
      case 'ic_74hc193':
      case 'ic_74hc47':
      case 'ic_74hc148':
      case 'ic_74hc02':
      case 'ic_74hc86':
      case 'ic_74hc139':
      case 'ic_74hc153':
      case 'ic_74hc164':
      case 'ic_74hc4017':
      case 'lm741':
      case 'lm358':
      case 'lm393':
      case 'lm324':
      case 'cd4066':
      case 'ic_74hc14':
      case 'ic_74hc283':
      case 'ic_74hc85':
      case 'ic_74hc151':
      case 'ic_74hc76':
      case 'ic_8255':
      case 'ic_dac0808':
      case 'ic_adc0804':
      case 'ic_mcp3008':
      case 'ic_mcp4725':
        this._classifyIC(inst);
        break;
      case 'func_gen': {
        const rs = inst.runtimeState || {};
        const powered = inst.props?.powered ?? 1;
        if (powered) {
          addSource('ch1_out', 'func_gen', rs.ch1_voltage ?? 0, 255);
          addSource('ch2_out', 'func_gen', rs.ch2_voltage ?? 0, 255);
          addGround('ch1_gnd', 'gnd');
          addGround('ch2_gnd', 'gnd');
        }
        break;
      }
      case 'dso_4ch': {
        addGround('gnd', 'gnd');
        break;
      }
      case 'v_to_i_420ma': {
        // 4-20mA loop driver: the OUT+ pin carries the voltage the loop current
        // develops across a 250Ω shunt (4mA→1.0V … 20mA→5.0V, V = I × 250Ω).
        const mA = inst.runtimeState?.current ?? 12;
        const raw = Math.max(0, Math.min(255, Math.round((mA / 20) * 255)));
        addSource('OUT+', 'current_loop', mA / 4, raw);
        addGround('GND', 'gnd');
        break;
      }
      case 'i_to_v_420ma': {
        // Receiver output: 0-5V analog signal for an Arduino input pin.
        const vOut = Math.max(0, inst.runtimeState?.vOut ?? 0);
        const raw = Math.max(0, Math.min(255, Math.round((vOut / 5) * 255)));
        addSource('VOUT', 'analog_out', vOut, raw);
        addGround('GND', 'gnd');
        break;
      }
      case 'dfplayer_mini': {
        const rs = inst.runtimeState || {};
        if (rs.powered && rs.playing) {
          addSource('dac_l', 'dfplayer_dac', rs.dacL ?? 2.5, 128);
          addSource('dac_r', 'dfplayer_dac', rs.dacR ?? 2.5, 128);
        } else {
          addGround('dac_l', 'gnd');
          addGround('dac_r', 'gnd');
        }
        break;
      }
      case 'tea5767': {
        const rs = inst.runtimeState || {};
        if (rs.powered && !rs.muted && !rs.standby) {
          addSource('L_OUT', 'tea5767_audio', rs.lOut ?? 1.65, 128);
          addSource('R_OUT', 'tea5767_audio', rs.rOut ?? 1.65, 128);
        } else {
          addGround('L_OUT', 'gnd');
          addGround('R_OUT', 'gnd');
        }
        break;
      }
    }
  }

  _classifyIC(inst) {
    if (inst.type === 'ic_555') {
      const rs = inst.runtimeState || {};
      const outNet = this.getNetForPin(inst.id, 'OUT');
      if (outNet) {
        if (rs.outHigh || (rs.OUT != null && rs.OUT > 0)) {
          outNet.sources.push({ type: 'ic_out', voltage: 5.0, rawVal: 255, resistance: 0 });
        } else {
          outNet.grounds.push({ instId: inst.id, pinId: 'OUT', resistance: 0 });
        }
      }
      const disNet = this.getNetForPin(inst.id, 'DIS');
      if (disNet) {
        // When discharging (!outHigh), DIS sinks to ground.
        // When charging (outHigh), DIS is an open-collector (floating / high-Z) pin:
        // it must never supply voltage to the timing network.
        if (!rs.outHigh && rs.DIS === 0) {
          disNet.grounds.push({ instId: inst.id, pinId: 'DIS', resistance: 0 });
        }
      }
      // TRIG (pin 2) and THR (pin 6) monitor the timing capacitor voltage
      const capV = rs.capVoltage != null ? rs.capVoltage : ((rs._capVoltage || 0) * 5.0);
      for (const pinId of ['TRIG', 'THR']) {
        const net = this.getNetForPin(inst.id, pinId);
        if (net) {
          net.sources.push({
            type: 'ic_555_cap',
            voltage: capV,
            rawVal: Math.max(0, Math.min(255, Math.round((capV / 5.0) * 255))),
            resistance: 0,
            instId: inst.id,
            pinId,
          });
        }
      }
      return;
    }
    const IC_OUTPUT_PINS = {
      ic_555: ['OUT'],
      ic_74hc04: ['Y1', 'Y2', 'Y3', 'Y4', 'Y5', 'Y6'],
      ic_74hc00: ['Y1', 'Y2', 'Y3', 'Y4'],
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
    const outPins = IC_OUTPUT_PINS[inst.type] || [];
    for (const pinId of outPins) {
      const net = this.getNetForPin(inst.id, pinId);
      if (!net) continue;
      if (inst.type === 'ic_dac0808' || inst.type === 'ic_mcp4725') {
        const vOut = Number(inst.runtimeState?.vOut ?? 0);
        if (vOut > 0) {
          const rawVal = Math.max(0, Math.min(255, Math.round((vOut / 5.0) * 255)));
          net.sources.push({ type: 'ic_out', voltage: vOut, rawVal, resistance: 0, instId: inst.id, pinId });
        } else {
          net.grounds.push({ instId: inst.id, pinId, resistance: 0 });
        }
        continue;
      }
      if (inst.type === 'lm741' || inst.type === 'lm358' || inst.type === 'lm324') {
        // Solved simultaneously with the resistive network in solve() via solveOpAmps().
        continue;
      }
      let rawVal;
      rawVal = inst.runtimeState?.[pinId] ?? 0;
      if (rawVal > 0) {
        net.sources.push({ type: 'ic_out', voltage: 5.0 * (rawVal > 1 ? rawVal / 255 : 1), rawVal, resistance: 0 });
      } else {
        net.grounds.push({ instId: inst.id, pinId, resistance: 0 });
      }
    }
  }

  _calcResistanceToGround(net) {
    if (net.grounds.length === 0) return Infinity;
    if (net.grounds.length === 1) return net.grounds[0].resistance || 0;
    // Parallel resistance formula: 1/R = sum(1/Ri)
    let invR = 0;
    for (const g of net.grounds) {
      const r = Math.max(0.1, g.resistance || 0.1);
      invR += 1 / r;
    }
    return invR > 0 ? 1 / invR : Infinity;
  }

  /*  -----------------------QUERY API  -----------------------------------*/

  /**
   * Get the Net for a specific pin on a component.
   * @returns {Net|null}
   */
  getNetForPin(instId, pinId) {
    return this.pinToNet.get(`${instId}:${pinId}`) || null;
  }

  /**
   * True when a battery component shares this pin's net (the battery is
   * wired directly to the rail and must be treated as the supply).
   */
  _railHasBattery(instId, pinId) {
    const net = this.getNetForPin(instId, pinId);
    if (!net) return false;
    for (const p of net.pins.values()) {
      if (p.instId === instId) continue;
      const other = this.components.find(c => c.id === p.instId);
      if (other && other.type === 'battery') return true;
    }
    return false;
  }

  /**
   * Get voltage at a pin.
   * @returns {number} voltage in volts
   */
  getVoltageAtPin(instId, pinId) {
    const net = this.getNetForPin(instId, pinId);
    return net ? net.voltage : 0;
  }

  /**
   * Get the best (highest) voltage source connected to a pin.
   * Traces through the adjacency (resistive edges) to find sources on
   * connected nets — needed because resistors are no longer shorted.
   * @returns {{voltage:number, rawVal:number, type:string, resistance:number}|null}
   */
  getSourceAtPin(instId, pinId) {
    const net = this.getNetForPin(instId, pinId);
    if (!net) return null;
    if (net.sources.length > 0) {
      return net.sources.sort((a, b) => b.voltage - a.voltage)[0];
    }
    if (!this._adjacency || this._adjacency.size === 0) return null;
    const visited = new Set();
    const queue = [net];
    visited.add(net.id);
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const { net: neighbor } of (this._adjacency.get(cur.id) || [])) {
        if (visited.has(neighbor.id)) continue;
        visited.add(neighbor.id);
        if (neighbor.sources.length > 0) {
          const best = neighbor.sources.sort((a, b) => b.voltage - a.voltage)[0];
          return { ...best, resistance: best.resistance };
        }
        queue.push(neighbor);
      }
    }
    return null;
  }

  /**
   * Check if a pin has a ground path.
   * Traces through the adjacency (resistive edges) to find grounds on
   * connected nets.
   */
  hasGroundAtPin(instId, pinId) {
    const net = this.getNetForPin(instId, pinId);
    if (!net) return false;
    if (net.grounds.length > 0) return true;
    if (!this._adjacency || this._adjacency.size === 0) return false;
    const visited = new Set();
    const queue = [net];
    visited.add(net.id);
    while (queue.length > 0) {
      const cur = queue.shift();
      for (const { net: neighbor } of (this._adjacency.get(cur.id) || [])) {
        if (visited.has(neighbor.id)) continue;
        visited.add(neighbor.id);
        if (neighbor.grounds.length > 0) return true;
        queue.push(neighbor);
      }
    }
    return false;
  }

  /**
   * Measure equivalent resistance between two pins, handling parallel paths correctly.
   * Finds all simple paths and combines them using the parallel formula.
   */
  measureResistance(startInstId, startPinId, endInstId, endPinId) {
    const adj = new Map();
    const addEdge = (a, b, r) => {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push({ key: b, r });
      adj.get(b).push({ key: a, r });
    };

    // Wire edges (zero resistance)
    for (const wire of this.wires) {
      addEdge(`${wire.from.instId}:${wire.from.pinId}`, `${wire.to.instId}:${wire.to.pinId}`, 0);
    }
    for (const [a, b] of (this._portBridges || [])) {
      addEdge(a, b, 0);
    }

    // Component internal edges
    for (const inst of this.components) {
      const key = (pin) => `${inst.id}:${pin}`;
      if (inst.type === 'resistor') {
        const r = (Number(inst.props?.value) || 220)
          * (inst.props?.unit === 'kΩ' ? 1e3 : inst.props?.unit === 'MΩ' ? 1e6 : 1);
        addEdge(key('p1'), key('p2'), Math.max(r, 0.01));
      } else if (inst.type === 'inductor') {
        const rDc = Math.max(0.01, Number(inst.props?.dcr ?? 1.0) || 1.0);
        addEdge(key('p1'), key('p2'), rDc);
      } else if (inst.type === 'transformer') {
        const rWinding = Math.max(0.05, Number(inst.props?.winding_r ?? 2.0) || 2.0);
        addEdge(key('p1'), key('p2'), rWinding);
        addEdge(key('s1'), key('s2'), rWinding);
      } else if (inst.type === 'potentiometer') {
        const rawRes = Number(inst.props?.resistance ?? inst.props?.value_res ?? 10000);
        const unitMult = inst.props?.unit === 'MΩ' ? 1e6 : (inst.props?.unit === 'kΩ' ? 1e3 : 1);
        const rTotal = Math.max(1, rawRes * (inst.props?.unit ? unitMult : (rawRes < 100 ? 1e3 : 1)));
        const maxVal = Math.max(1, Number(inst.props?.maxValue) || 1023);
        const rawVal = Number(inst.runtimeState?.value ?? inst.props?.value ?? 512);
        const ratio = Math.max(0, Math.min(1, rawVal / maxVal));

        const r1W = Math.max(0.01, (1 - ratio) * rTotal);
        const rW2 = Math.max(0.01, ratio * rTotal);

        addEdge(key('p1'), key('vcc'), 0);
        addEdge(key('cw'), key('vcc'), 0);
        addEdge(key('t1'), key('vcc'), 0);
        addEdge(key('p2'), key('wiper'), 0);
        addEdge(key('out'), key('wiper'), 0);
        addEdge(key('w'), key('wiper'), 0);
        addEdge(key('p3'), key('gnd'), 0);
        addEdge(key('ccw'), key('gnd'), 0);
        addEdge(key('t2'), key('gnd'), 0);

        addEdge(key('vcc'), key('wiper'), r1W);
        addEdge(key('wiper'), key('gnd'), rW2);
      } else if ((inst.type === 'npn_transistor' || inst.type === 'pnp_transistor')
        && inst.runtimeState?.conducting) {
        addEdge(key('collector'), key('emitter'), Math.max(5, inst.runtimeState.rce || 10));
        addEdge(key('base'), key('emitter'), Math.max(10, inst.runtimeState.rbe || 50));
      } else if ((inst.type === 'n_mosfet' || inst.type === 'p_mosfet' || inst.type === 'n_channel_mosfet' || inst.type === 'p_channel_mosfet'
        || inst.type === 'n_jfet' || inst.type === 'p_jfet' || inst.type === 'n_channel_jfet' || inst.type === 'p_channel_jfet')
        && inst.runtimeState?.conducting) {
        addEdge(key('drain'), key('source'), Math.max(0.01, inst.runtimeState.rds || 10));
      } else if (inst.type === 'diode_1n4007' && inst.runtimeState?.conducting) {
        addEdge(key('anode'), key('cathode'), 10);
      } else if ((inst.type === 'bridge_rectifier' || inst.type === 'bridge_rectifier_rs804' || inst.type === 'rs804')
        && inst.runtimeState?.conducting) {
        if (inst.runtimeState.d1) addEdge(key('ac1'), key('pos'), 10);
        if (inst.runtimeState.d2) addEdge(key('ac2'), key('pos'), 10);
        if (inst.runtimeState.d3) addEdge(key('neg'), key('ac1'), 10);
        if (inst.runtimeState.d4) addEdge(key('neg'), key('ac2'), 10);
      } else if (inst.type === 'bulb_12v') {
        addEdge(key('anode'), key('cathode'), 12);
      } else if (inst.type === 'led' || inst.type === 'led_green' || inst.type === 'led_blue'
        || inst.type === 'led_yellow' || inst.type === 'led_orange' || inst.type === 'led_white') {
        addEdge(key('anode'), key('cathode'), 20);
      } else if (inst.type === 'push_button') {
        const pressed = inst.runtimeState?.pressed;
        if (pressed) { addEdge(key('p1'), key('p3'), 0); addEdge(key('p2'), key('p4'), 0); }
        else { addEdge(key('p1'), key('p2'), 0); addEdge(key('p3'), key('p4'), 0); }
      } else if (inst.type === 'relay') {
        const on = inst.runtimeState?.active;
        addEdge(key('com'), key(on ? 'no' : 'nc'), 0);
      } else if (inst.type === 'slide_switch') {
        const throwPin = typeof window._slideSwitchThrow === 'function'
          ? window._slideSwitchThrow(inst) : 'a';
        addEdge(key('com'), key(throwPin), 0);
      } else if (inst.type === 'ssr_8ch') {
        const channels = inst.runtimeState?.channels || [];
        for (let i = 1; i <= 8; i++) {
          if (channels[i - 1]) addEdge(key(`out${i}a`), key(`out${i}b`), 0);
        }
      } else if (inst.type === 'ina219') {
        const rShunt = Number(inst.props?.shuntResistance ?? 0.1);
        addEdge(key('VIN+'), key('VIN-'), Math.max(0.001, Number.isFinite(rShunt) && rShunt > 0 ? rShunt : 0.1));
      } else if (inst.type === 'acs712') {
        addEdge(key('IP+'), key('IP-'), 0.002);
      } else if (inst.type === 'dc_water_pump') {
        addEdge(key('in'), key('gnd'), 22);
      } else if (inst.type === 'solenoid_valve') {
        addEdge(key('pos'), key('neg'), Math.max(5, Number(inst.props?.coilOhms ?? 24) || 24));
      }
    }

    const startKey = `${startInstId}:${startPinId}`;
    const endKey = `${endInstId}:${endPinId}`;
    if (!adj.has(startKey) || !adj.has(endKey)) return Infinity;

    // DFS to find all simple paths, collect their resistances
    const pathResistances = [];
    const dfs = (currentKey, visited, totalR) => {
      if (pathResistances.length >= 200) return;
      if (currentKey === endKey) { pathResistances.push(totalR); return; }
      const neighbors = adj.get(currentKey);
      if (!neighbors) return;
      for (const { key: nextKey, r } of neighbors) {
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        dfs(nextKey, visited, totalR + r);
        visited.delete(nextKey);
      }
    };
    dfs(startKey, new Set([startKey]), 0);

    if (pathResistances.length === 0) return Infinity;
    // A dead short (a 0 Ω path — closed switch, pressed button, closed relay)
    // conducts perfectly: report 0, not Infinity. Callers such as
    // hasCompleteCircuit() and calculateCurrent() already expect 0 here.
    if (pathResistances.some(r => r === 0)) return 0;

    // Parallel combination: 1/R_total = Σ(1/Ri)
    let totalConductance = 0;
    for (const r of pathResistances) {
      if (r > 0) totalConductance += 1 / r;
    }
    return totalConductance > 0 ? 1 / totalConductance : Infinity;
  }

  /**
   * Calculate current through a path between two pins.
   * I = V / R (Ohm's law)
   */
  calculateCurrent(startInstId, startPinId, endInstId, endPinId) {
    const vStart = this.getVoltageAtPin(startInstId, startPinId);
    const vEnd = this.getVoltageAtPin(endInstId, endPinId);
    const r = this.measureResistance(startInstId, startPinId, endInstId, endPinId);
    if (r === Infinity || r === 0) return 0;
    const vDiff = vStart - vEnd;
    return vDiff / r;
  }

  /**
   * Check if a complete circuit exists (source ← component ← ground).
   */
  hasCompleteCircuit(instId, sourcePin, groundPin) {
    const hasSource = this.getSourceAtPin(instId, sourcePin) !== null;
    const hasGround = this.hasGroundAtPin(instId, groundPin);
    if (!hasSource || !hasGround) return false;
    // Check there's a path from source to ground through this component
    const r = this.measureResistance(instId, sourcePin, instId, groundPin);
    return r < Infinity;
  }

  /* ----------------------- ELECTRICAL RULE CHECK (ERC) ---------------------- */

  /**
   * Parse simple static code hints for configured pin directions (OUTPUT/INPUT) and analog/digital writes.
   */
  _parseCodePinHints(code) {
    const drivenPins = new Set();
    const usedPins = new Set();
    if (!code || typeof code !== 'string') return { drivenPins, usedPins };
    const clean = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const pinNorm = (raw) => {
      const s = String(raw || '').trim();
      if (/^LED_BUILTIN$/i.test(s)) return 'D13';
      if (/^\d+$/.test(s)) return `D${s}`;
      if (/^A\d+$/i.test(s)) return s.toUpperCase();
      if (/^D\d+$/i.test(s)) return s.toUpperCase();
      return s;
    };
    const reMode = /pinMode\s*\(\s*([^,\s)]+)\s*,\s*(OUTPUT|INPUT|INPUT_PULLUP|INPUT_PULLDOWN)\s*\)/g;
    let m;
    while ((m = reMode.exec(clean))) {
      const p = pinNorm(m[1]);
      usedPins.add(p);
      if (m[2] === 'OUTPUT') drivenPins.add(p);
    }
    const reWrite = /(?:digitalWrite|analogWrite)\s*\(\s*([^,\s)]+)\s*,/g;
    while ((m = reWrite.exec(clean))) {
      const p = pinNorm(m[1]);
      usedPins.add(p);
      drivenPins.add(p);
    }
    return { drivenPins, usedPins };
  }

  _isBoardType(type) {
    return (
      type === 'arduino_uno' || type === 'arduino_nano' || type === 'esp32_devkit_v1' ||
      type === 'esp32_s3' || type === 'esp32_c3' || type === 'esp32_cam' ||
      type === 'stm32f746_disco' || type === 'lpc2148' || type === 'pico2w' ||
      type === 'teensy41' || type === 'intel_8085' || type === 'intel_8051' ||
      type === 'industrial_plc'
    );
  }

  _isBoardGndPin(inst, pinId) {
    if (!inst || !this._isBoardType(inst.type)) return false;
    const { COMPONENT_DEFS } = (typeof window !== 'undefined' && window.ArduinoComponents) ? window.ArduinoComponents : {};
    const pinDef = COMPONENT_DEFS?.[inst.type]?.pins?.find(p => p.id === pinId);
    if (pinDef?.type === 'gnd') return true;
    if (inst.type === 'industrial_plc' && pinId === 'COM') return true;
    return /^(GND\d*|AGND|GND_D)$/i.test(pinId);
  }

  _isBoardPowerPin(inst, pinId) {
    if (!inst || !this._isBoardType(inst.type)) return false;
    const { COMPONENT_DEFS } = (typeof window !== 'undefined' && window.ArduinoComponents) ? window.ArduinoComponents : {};
    const pinDef = COMPONENT_DEFS?.[inst.type]?.pins?.find(p => p.id === pinId);
    if (pinDef?.type === 'power') return true;
    return /^(5V\d*|3V3.*|3\.3V|24V|VIN|VCC|VSYS|VBUS|VUSB|RST\d*|RESET|EN|AREF|IOREF|ADCREF|PROGRAM|RUN|BOOT\d*)$/i.test(pinId);
  }

  _isBoardNonGpioPin(inst, pinId) {
    return this._isBoardGndPin(inst, pinId) || this._isBoardPowerPin(inst, pinId);
  }

  _is3v3Board(type) {
    return (
      type === 'esp32_devkit_v1' || type === 'esp32_s3' || type === 'esp32_c3' ||
      type === 'esp32_cam' || type === 'stm32f746_disco' || type === 'lpc2148' ||
      type === 'pico2w' || type === 'teensy41'
    );
  }

  /**
   * Run Pre-Run Electrical Rule Check (ERC) across current components, wires, and optional sketch code.
   * Returns { ok, errorCount, warningCount, infoCount, issues, checkedAt }.
   */
  runERC(opts = {}) {
    const components = Array.isArray(opts.components) ? opts.components : this.components;
    const wires = Array.isArray(opts.wires) ? opts.wires : this.wires;
    const canvas = opts.canvas || this._canvas || null;
    const code = typeof opts.code === 'string' ? opts.code : '';

    this.buildGraph(components, wires);
    this.solve(canvas);

    const issues = [];
    const seenKeys = new Set();
    const addIssue = (rule, severity, title, message, fix, componentIds = [], wireIds = [], netId = null) => {
      const dedup = `${rule}:${componentIds.slice().sort().join(',')}:${wireIds.slice().sort().join(',')}:${netId || ''}`;
      if (seenKeys.has(dedup)) return;
      seenKeys.add(dedup);
      issues.push({
        id: `erc_${issues.length + 1}_${rule.toLowerCase()}`,
        rule,
        severity, // 'error' | 'warning' | 'info'
        title,
        message,
        fix,
        componentIds: Array.from(new Set(componentIds.filter(Boolean))),
        wireIds: Array.from(new Set(wireIds.filter(Boolean))),
        netId,
      });
    };

    const compById = new Map(components.map(c => [c.id, c]));
    const { COMPONENT_DEFS } = (typeof window !== 'undefined' && window.ArduinoComponents) ? window.ArduinoComponents : {};
    const { drivenPins } = this._parseCodePinHints(code);

    const wiresTouchingNet = (net) => {
      if (!net) return [];
      const matching = [];
      for (const w of wires) {
        if (net.hasPin(w.from.instId, w.from.pinId) || net.hasPin(w.to.instId, w.to.pinId)) {
          matching.push(w.id);
        }
      }
      return matching;
    };

    const compDisplay = (inst) => {
      if (!inst) return 'Component';
      if (inst.props?.label) return `${inst.props.label} (${inst.id})`;
      const def = COMPONENT_DEFS?.[inst.type];
      return def ? `${def.name} (${inst.id})` : `${inst.type} (${inst.id})`;
    };

    // Rule 1 & 2: Direct Power-to-Ground Short Circuit and Power Rail Contention
    for (const [, net] of this.nets) {
      const hardSources = (net.sources || []).filter(s =>
        s && s.voltage > 0.5 && (s.resistance || 0) === 0 &&
        s.type !== 'pullup' && s.type !== 'digital' && s.type !== 'dac' && s.type !== 'logic_high'
      );
      const hardGrounds = (net.grounds || []).filter(g =>
        g && g.type !== 'digital_low' && (g.resistance || 0) === 0
      );

      if (hardSources.length > 0 && hardGrounds.length > 0) {
        const compIds = [...hardSources.map(s => s.instId), ...hardGrounds.map(g => g.instId)];
        const wIds = wiresTouchingNet(net);
        const sDesc = hardSources.map(s => `${compDisplay(compById.get(s.instId))}:${s.pinId} (${Number(s.voltage).toFixed(1)}V)`).join(', ');
        const gDesc = hardGrounds.map(g => `${compDisplay(compById.get(g.instId))}:${g.pinId}`).join(', ');
        addIssue(
          'ERC_SHORT_POWER_GND',
          'error',
          'Direct Power-to-Ground Short Circuit',
          `Supply rail [${sDesc}] is directly shorted (0 Ω) to ground [${gDesc}] on net ${net.id}.`,
          'Remove the direct wire bridging VCC/Power to GND or place a load/resistor in series.',
          compIds,
          wIds,
          net.id
        );
      }

      if (hardSources.length >= 2) {
        const distinctVoltages = new Set(hardSources.map(s => Math.round(Number(s.voltage || 0) * 10) / 10));
        if (distinctVoltages.size >= 2) {
          const minV = Math.min(...hardSources.map(s => Number(s.voltage || 0)));
          const maxV = Math.max(...hardSources.map(s => Number(s.voltage || 0)));
          if (maxV - minV >= 0.5) {
            const compIds = hardSources.map(s => s.instId);
            const wIds = wiresTouchingNet(net);
            const desc = hardSources.map(s => `${s.instId}:${s.pinId} (${Number(s.voltage).toFixed(1)}V)`).join(' vs ');
            addIssue(
              'ERC_POWER_CONTENTION',
              'error',
              'Power Rail Voltage Contention',
              `Two different voltage rails are wired directly together on the same net: ${desc}.`,
              'Keep 3.3V, 5V, and external supply rails on separate nets.',
              compIds,
              wIds,
              net.id
            );
          }
        }
      }

      // Rule 3: Two MCU GPIO pins shorted together or driven OUTPUT pin shorted to fixed rail
      const netPins = Array.from(net.pins.values());
      const gpioPinsOnNet = netPins.filter(({ instId, pinId }) => {
        const inst = compById.get(instId);
        if (!inst || !this._isBoardType(inst.type)) return false;
        if (this._isBoardNonGpioPin(inst, pinId)) return false;
        if (/^(SDA|SCL)$/i.test(pinId)) return false;
        if (inst.type === 'arduino_uno' && (pinId === 'A4' || pinId === 'A5')) return false;
        return true;
      });
      if (gpioPinsOnNet.length >= 2) {
        // Ignore if wires include I2C devices on this net
        const hasI2cDev = netPins.some(({ pinId }) => /^(SDA|SCL)$/i.test(pinId));
        if (!hasI2cDev) {
          addIssue(
            'ERC_OUTPUT_CONTENTION',
            'error',
            'Multiple MCU I/O Pins Shorted Together',
            `Board pins [${gpioPinsOnNet.map(p => `${p.instId}:${p.pinId}`).join(', ')}] share the exact same 0 Ω net.`,
            'Separate the GPIO nets or insert a series resistor if intentionally tying outputs.',
            gpioPinsOnNet.map(p => p.instId),
            wiresTouchingNet(net),
            net.id
          );
        }
      }

      if (hardSources.length > 0 || hardGrounds.length > 0) {
        for (const gp of gpioPinsOnNet) {
          const pinUpper = String(gp.pinId).toUpperCase();
          if (drivenPins.has(pinUpper)) {
            const target = hardSources.length > 0
              ? `${hardSources[0].instId}:${hardSources[0].pinId}`
              : `${hardGrounds[0].instId}:${hardGrounds[0].pinId}`;
            addIssue(
              'ERC_GPIO_RAIL_SHORT',
              'error',
              'Driven GPIO Output Shorted to Power/GND',
              `Pin ${gp.instId}:${gp.pinId} is driven as an OUTPUT in sketch code and wired directly (0 Ω) to ${target}.`,
              'Add a current-limiting resistor (e.g. 220Ω–1kΩ) or configure the pin as INPUT / INPUT_PULLUP.',
              [gp.instId],
              wiresTouchingNet(net),
              net.id
            );
          }
        }
      }
    }

    // Rule 4 & 5 & 8: Component-level LED missing resistor, reversed polarity, open terminals, overvoltage
    const isLedType = (t) => (
      t === 'led' || t === 'led_green' || t === 'led_blue' ||
      t === 'led_yellow' || t === 'led_orange' || t === 'led_white'
    );
    const pinWireCount = (instId, pinId) => wires.filter(w =>
      (w.from.instId === instId && w.from.pinId === pinId) ||
      (w.to.instId === instId && w.to.pinId === pinId)
    ).length;

    const getComponentWires = (instId) => wires.filter(w => w.from.instId === instId || w.to.instId === instId).map(w => w.id);

    for (const inst of components) {
      if (isLedType(inst.type)) {
        const aWires = pinWireCount(inst.id, 'anode');
        const cWires = pinWireCount(inst.id, 'cathode');
        if ((aWires > 0 && cWires === 0) || (cWires > 0 && aWires === 0)) {
          const missingPin = aWires === 0 ? 'anode (+)' : 'cathode (−)';
          addIssue(
            'ERC_OPEN_TERMINAL',
            'warning',
            'LED Missing Return Connection',
            `${compDisplay(inst)} only has one terminal wired (${missingPin} is open).`,
            `Connect ${missingPin} (through a resistor to GPIO/5V or to GND) to complete the circuit.`,
            [inst.id],
            getComponentWires(inst.id)
          );
          continue;
        }
        if (aWires === 0 && cWires === 0) continue;

        const aNet = this.getNetForPin(inst.id, 'anode');
        const cNet = this.getNetForPin(inst.id, 'cathode');
        if (!aNet || !cNet) continue;

        // Reversed polarity check: anode directly grounded, cathode on positive rail (>= 2.5V)
        const anodeHardGnd = (aNet.grounds || []).some(g => g.type !== 'digital_low');
        const cathodeHardSrc = (cNet.sources || []).find(s => s.voltage >= 2.5 && s.type !== 'pullup');
        const anodeSrc = (aNet.sources || []).find(s => s.voltage >= 2.0 && s.type !== 'pullup');
        if (anodeHardGnd && cathodeHardSrc && !anodeSrc) {
          addIssue(
            'ERC_POLARITY_REVERSED',
            'warning',
            'LED Polarity Appears Reversed',
            `${compDisplay(inst)} has anode (−) on ground while cathode is connected to +${cathodeHardSrc.voltage.toFixed(1)}V.`,
            'Swap the anode (+) and cathode (−) connections so positive voltage feeds anode (+).',
            [inst.id],
            getComponentWires(inst.id)
          );
          continue;
        }

        // Check series resistance when connected to fixed supply rail OR MCU GPIO -> GND
        const aPins = Array.from(aNet.pins.values());
        const cPins = Array.from(cNet.pins.values());
        const directSupply = aNet.sources.find(s => s.voltage >= 3.0 && s.type !== 'pullup');
        const directGpio = aPins.find(({ instId, pinId }) => {
          const ci = compById.get(instId);
          return ci && this._isBoardType(ci.type) && !this._isBoardNonGpioPin(ci, pinId);
        });
        const directGnd = cNet.grounds.some(g => g.type !== 'digital_low') || cPins.some(({ instId, pinId }) => {
          const ci = compById.get(instId);
          return ci && this._isBoardType(ci.type) && this._isBoardGndPin(ci, pinId);
        });
        const gpioOnCathode = cPins.find(({ instId, pinId }) => {
          const ci = compById.get(instId);
          return ci && this._isBoardType(ci.type) && !this._isBoardNonGpioPin(ci, pinId);
        });

        const vDrive = directSupply ? directSupply.voltage : (directGpio ? (this._is3v3Board(compById.get(directGpio.instId)?.type) ? 3.3 : 5.0) : 0);
        if (vDrive >= 3.0 && (directGnd || gpioOnCathode)) {
          // Total series resistance bypassing internal LED edge (~20Ω) -> measure path around anode->power & cathode->gnd
          const externalR = this._estimateLedSeriesResistance(inst, components, wires);
          if (externalR < 60) {
            const estCurrentmA = Math.round(((vDrive - 2.0) / Math.max(25, externalR + 25)) * 1000);
            if (estCurrentmA > 25) {
              addIssue(
                'ERC_LED_NO_RESISTOR',
                'warning',
                'LED Missing Current-Limiting Resistor',
                `${compDisplay(inst)} is connected directly across ~${vDrive.toFixed(1)}V with < 60Ω series resistance (~${estCurrentmA} mA, exceeds 20 mA safe rating).`,
                'Insert a 220Ω–330Ω resistor in series with the LED anode or cathode.',
                [inst.id],
                getComponentWires(inst.id)
              );
            }
          }
        }
      }

      // Open 2-pin passives (resistor, bulb_12v, buzzer)
      if (inst.type === 'resistor') {
        const p1 = pinWireCount(inst.id, 'p1');
        const p2 = pinWireCount(inst.id, 'p2');
        if ((p1 > 0 && p2 === 0) || (p2 > 0 && p1 === 0)) {
          addIssue(
            'ERC_OPEN_TERMINAL',
            'warning',
            'Resistor Has Floating Terminal',
            `${compDisplay(inst)} has only one terminal connected (${p1 === 0 ? 'p1' : 'p2'} is unconnected).`,
            'Wire the open resistor terminal to complete the path.',
            [inst.id],
            getComponentWires(inst.id)
          );
        }
      } else if (inst.type === 'bulb_12v') {
        const aW = pinWireCount(inst.id, 'anode');
        const cW = pinWireCount(inst.id, 'cathode');
        if ((aW > 0 && cW === 0) || (cW > 0 && aW === 0)) {
          addIssue(
            'ERC_OPEN_TERMINAL',
            'warning',
            '12V Bulb Has Open Terminal',
            `${compDisplay(inst)} has an unconnected terminal.`,
            'Connect both bulb leads between power and ground/switch.',
            [inst.id],
            getComponentWires(inst.id)
          );
        } else if (aW > 0 && cW > 0) {
          const vA = this.getVoltageAtPin(inst.id, 'anode') || 0;
          const vC = this.getVoltageAtPin(inst.id, 'cathode') || 0;
          const vDiff = Math.abs(vA - vC);
          if (vDiff > 16.0) {
            addIssue(
              'ERC_OVERVOLTAGE',
              'error',
              '12V Bulb Overvoltage Hazard',
              `${compDisplay(inst)} has ${vDiff.toFixed(1)}V across its filament (rated max 16V).`,
              'Lower the power supply voltage to <= 12V.',
              [inst.id],
              getComponentWires(inst.id)
            );
          }
        }
      }

      // Overvoltage check on 3.3V-logic boards & 5V parts
      if (this._is3v3Board(inst.type)) {
        const def = COMPONENT_DEFS?.[inst.type];
        if (def?.pins) {
          for (const pin of def.pins) {
            if (/^(VIN|5V\d*|VBUS)$/i.test(pin.id)) continue;
            if (pinWireCount(inst.id, pin.id) === 0) continue;
            const net = this.getNetForPin(inst.id, pin.id);
            const hardSrc = net?.sources?.find(s => s.instId !== inst.id && s.voltage > 4.2 && s.type !== 'pullup');
            if (hardSrc) {
              addIssue(
                'ERC_OVERVOLTAGE',
                'error',
                '3.3V Logic Overvoltage Hazard',
                `${compDisplay(inst)} pin ${pin.id} (3.3V max) is connected to a ${Number(hardSrc.voltage).toFixed(1)}V supply (${hardSrc.instId}:${hardSrc.pinId}).`,
                'Use the 3.3V rail or a voltage divider / level shifter before connecting to a 3.3V board pin.',
                [inst.id, hardSrc.instId],
                wiresTouchingNet(net),
                net.id
              );
            }
          }
        }
      }
    }

    // Rule 7: Floating / Isolated Ground Domains across multiple wired ground-bearing components
    // Merge all GND nets belonging to the same component (e.g. Uno GND1 & GND2 are internally tied on PCB)
    const wiredGroundDomains = [];
    const compToDomain = new Map();
    for (const [, net] of this.nets) {
      const trueGrounds = (net.grounds || []).filter(g => g.type !== 'digital_low');
      if (trueGrounds.length === 0) continue;
      // Only consider a ground pin active if it actually participates in at least one wire or shares a net with another component
      const wiredPinsOnNet = net.pins.size > 1 || Array.from(net.pins.values()).some(p => pinWireCount(p.instId, p.pinId) > 0);
      if (!wiredPinsOnNet) continue;

      const compIdsOnNet = Array.from(new Set(trueGrounds.map(g => g.instId)));
      let domain = compIdsOnNet.map(cid => compToDomain.get(cid)).find(Boolean);
      if (!domain) {
        domain = { netIds: new Set(), instIds: new Set() };
        wiredGroundDomains.push(domain);
      }
      domain.netIds.add(net.id);
      for (const cid of compIdsOnNet) {
        domain.instIds.add(cid);
        compToDomain.set(cid, domain);
      }
    }
    // Check if there are multiple disjoint ground domains AND wires bridge across components
    if (wiredGroundDomains.length >= 2 && wires.length >= 2) {
      // If each domain sits on its own isolated netId and shares no instId:
      const distinctDomainNetSets = new Set(wiredGroundDomains.map(d => Array.from(d.netIds).sort().join('|')));
      if (distinctDomainNetSets.size >= 2) {
        const involvedComps = wiredGroundDomains.flatMap(d => Array.from(d.instIds));
        addIssue(
          'ERC_FLOATING_GROUND',
          'warning',
          'Separate Unconnected Ground Domains',
          `Detected ${distinctDomainNetSets.size} isolated ground nets (${wiredGroundDomains.map(d => Array.from(d.instIds).join('+')).join(' vs ')}). Signals or loads spanning supplies may not share a 0V reference.`,
          'Tie a ground wire between your microcontroller GND and external supply/battery negative (−) rail.',
          involvedComps,
          []
        );
      }
    }

    const errorCount = issues.filter(i => i.severity === 'error').length;
    const warningCount = issues.filter(i => i.severity === 'warning').length;
    const infoCount = issues.filter(i => i.severity === 'info').length;

    return {
      ok: errorCount === 0,
      errorCount,
      warningCount,
      infoCount,
      issues,
      checkedAt: Date.now(),
    };
  }

  _estimateLedSeriesResistance(ledInst, components, wires) {
    // Compute series resistance around the LED by removing LED's own internal edge from measurement:
    // Sum minimal resistance from led:anode to any wired supply/GPIO net + led:cathode to any wired GND/GPIO net
    const adj = new Map();
    const addE = (a, b, r) => {
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push({ k: b, r });
      adj.get(b).push({ k: a, r });
    };
    for (const w of wires) {
      addE(`${w.from.instId}:${w.from.pinId}`, `${w.to.instId}:${w.to.pinId}`, 0);
    }
    for (const c of components) {
      if (c.id === ledInst.id) continue;
      if (c.type === 'resistor') {
        const unitMult = c.props?.unit === 'kΩ' ? 1e3 : (c.props?.unit === 'MΩ' ? 1e6 : 1);
        const r = Math.max(0.01, (Number(c.props?.value) || 220) * unitMult);
        addE(`${c.id}:p1`, `${c.id}:p2`, r);
      } else if (c.type === 'potentiometer') {
        const rawRes = Number(c.props?.resistance ?? c.props?.value_res ?? 10000);
        const unitMult = c.props?.unit === 'MΩ' ? 1e6 : (c.props?.unit === 'kΩ' ? 1e3 : 1);
        const rTotal = Math.max(1, rawRes * (c.props?.unit ? unitMult : (rawRes < 100 ? 1e3 : 1)));
        const maxVal = Math.max(1, Number(c.props?.maxValue) || 1023);
        const ratio = Math.max(0, Math.min(1, Number(c.runtimeState?.value ?? c.props?.value ?? 512) / maxVal));
        addE(`${c.id}:vcc`, `${c.id}:wiper`, Math.max(0.01, (1 - ratio) * rTotal));
        addE(`${c.id}:wiper`, `${c.id}:gnd`, Math.max(0.01, ratio * rTotal));
      } else if (c.type === 'inductor') {
        addE(`${c.id}:p1`, `${c.id}:p2`, Math.max(0.01, Number(c.props?.dcr ?? 1.0) || 1.0));
      }
      for (const [a, b] of this._getInternalConnections(c)) {
        addE(a, b, 0);
      }
    }

    const shortestTo = (startKey, predicate) => {
      const dist = new Map([[startKey, 0]]);
      const q = [startKey];
      let best = Infinity;
      while (q.length > 0) {
        const cur = q.shift();
        const curD = dist.get(cur);
        if (curD >= best) continue;
        if (cur !== startKey && predicate(cur)) {
          best = Math.min(best, curD);
          continue;
        }
        for (const { k, r } of (adj.get(cur) || [])) {
          const nd = curD + r;
          if (nd < (dist.get(k) ?? Infinity)) {
            dist.set(k, nd);
            q.push(k);
          }
        }
      }
      return best;
    };

    const compMap = new Map(components.map(c => [c.id, c]));
    const isSourcePin = (pinKey) => {
      const idx = pinKey.indexOf(':');
      const instId = pinKey.slice(0, idx);
      const pinId = pinKey.slice(idx + 1);
      const c = compMap.get(instId);
      if (!c) return false;
      if (this._isBoardType(c.type) && !this._isBoardGndPin(c, pinId)) return true;
      if (c.type === 'power_5v' && pinId === 'vcc') return true;
      if (c.type === 'battery' && pinId === 'pos') return true;
      if (c.type === 'bench_power_supply' && (pinId === 'POS' || pinId === 'VCC_5V')) return true;
      if (c.type === 'mb102_power' && /^(aux_5v|vcc_t|vcc_b)$/i.test(pinId)) return true;
      return false;
    };
    const isGndPin = (pinKey) => {
      const idx = pinKey.indexOf(':');
      const instId = pinKey.slice(0, idx);
      const pinId = pinKey.slice(idx + 1);
      const c = compMap.get(instId);
      if (!c) return false;
      if (this._isBoardType(c.type) && !this._isBoardPowerPin(c, pinId)) return true;
      if (c.type === 'power_gnd' && pinId === 'gnd') return true;
      if (c.type === 'power_5v' && pinId === 'gnd') return true;
      if (c.type === 'battery' && pinId === 'neg') return true;
      if (c.type === 'bench_power_supply' && /^(GND|GND_5V|NEG)$/i.test(pinId)) return true;
      if (c.type === 'mb102_power' && /^(aux_gnd|gnd_t|gnd_b)$/i.test(pinId)) return true;
      return false;
    };

    const rAnode = shortestTo(`${ledInst.id}:anode`, isSourcePin);
    const rCathode = shortestTo(`${ledInst.id}:cathode`, isGndPin);
    if (!Number.isFinite(rAnode) || !Number.isFinite(rCathode)) return Infinity;
    return rAnode + rCathode;
  }

  /* ----------------------- LIVE CURRENT & POWER HEATMAP --------------------- */

  /**
   * Compute live current (mA), dissipated power (mW), and thermal stress ratios
   * across all active components and wires.
   * Returns { components: Map<string, metric>, wires: Map<string, metric>, summary }.
   */
  computeThermalProfile(canvas = null) {
    const cRef = canvas || this._canvas || null;
    if (!this.nets || this.nets.size === 0) {
      this.buildGraph(cRef?.components || this.components || [], cRef?.wires || this.wires || []);
      this.solve(cRef);
    }
    const components = (this.components && this.components.length > 0) ? this.components : (cRef?.components || []);
    const wires = (this.wires && this.wires.length > 0) ? this.wires : (cRef?.wires || []);
    const sim = typeof window !== 'undefined' ? window.ArduinoSim : null;
    const isRunning = !!(sim && sim.isRunning);

    const compMetrics = new Map();
    const wireMetrics = new Map();

    // Helper: parse resistor ohms cleanly
    const parseOhm = (inst) => {
      const base = Number(inst.props?.value ?? 220) || 220;
      const mult = inst.props?.unit === 'kΩ' ? 1e3 : (inst.props?.unit === 'MΩ' ? 1e6 : 1);
      return Math.max(0.01, base * mult);
    };

    // Pass 1: per-component current & power estimation
    for (const inst of components) {
      let current_mA = 0;
      let power_mW = 0;
      let ratedMaxPower_mW = 250;
      let ratedMaxCurrent_mA = 100;
      let overloaded = false;

      if (inst.type === 'resistor') {
        const v1 = this.getVoltageAtPin(inst.id, 'p1') || 0;
        const v2 = this.getVoltageAtPin(inst.id, 'p2') || 0;
        const vDrop = Math.abs(v1 - v2);
        const r = parseOhm(inst);
        current_mA = (vDrop / r) * 1000;
        power_mW = vDrop * current_mA;
        ratedMaxPower_mW = Number(inst.props?.wattage_mW) || 250;
        ratedMaxCurrent_mA = Math.sqrt((ratedMaxPower_mW / 1000) / r) * 1000;
        overloaded = power_mW > ratedMaxPower_mW;
      } else if (
        inst.type === 'led' || inst.type === 'led_green' || inst.type === 'led_blue' ||
        inst.type === 'led_yellow' || inst.type === 'led_orange' || inst.type === 'led_white'
      ) {
        current_mA = Math.max(0, Number(inst.runtimeState?.current_mA || 0));
        if (!current_mA && inst.runtimeState?.lit) {
          current_mA = 12.0 * (inst.runtimeState?.brightness ?? 1);
        }
        power_mW = current_mA * 2.0;
        ratedMaxCurrent_mA = 20;
        ratedMaxPower_mW = 40;
        overloaded = Boolean(inst.runtimeState?.blown || inst.runtimeState?.overload || current_mA > 20);
      } else if (inst.type === 'rgb_led') {
        const rB = Number(inst.runtimeState?.red || 0) / 255;
        const gB = Number(inst.runtimeState?.green || 0) / 255;
        const bB = Number(inst.runtimeState?.blue || 0) / 255;
        current_mA = (rB + gB + bB) * 14.0;
        power_mW = current_mA * 2.4;
        ratedMaxCurrent_mA = 60;
        ratedMaxPower_mW = 150;
      } else if (inst.type === 'bulb_12v') {
        const vA = this.getVoltageAtPin(inst.id, 'anode') || 0;
        const vC = this.getVoltageAtPin(inst.id, 'cathode') || 0;
        const vDiff = Math.abs(vA - vC);
        current_mA = (vDiff / 12.0) * 1000;
        power_mW = vDiff * current_mA;
        ratedMaxPower_mW = 16000;
        ratedMaxCurrent_mA = 1350;
        overloaded = Boolean(inst.runtimeState?.blown || vDiff > 16);
      } else if (inst.type === 'potentiometer') {
        const v1 = this.getVoltageAtPin(inst.id, 'vcc') || 0;
        const vw = this.getVoltageAtPin(inst.id, 'wiper') || 0;
        const v2 = this.getVoltageAtPin(inst.id, 'gnd') || 0;
        const rawRes = Number(inst.props?.resistance ?? inst.props?.value_res ?? 10000);
        const unitMult = inst.props?.unit === 'MΩ' ? 1e6 : (inst.props?.unit === 'kΩ' ? 1e3 : 1);
        const rTotal = Math.max(1, rawRes * (inst.props?.unit ? unitMult : (rawRes < 100 ? 1e3 : 1)));
        const maxVal = Math.max(1, Number(inst.props?.maxValue) || 1023);
        const ratio = Math.max(0.001, Math.min(0.999, Number(inst.runtimeState?.value ?? inst.props?.value ?? 512) / maxVal));
        const r1 = (1 - ratio) * rTotal;
        const r2 = ratio * rTotal;
        const i1 = (Math.abs(v1 - vw) / r1) * 1000;
        const i2 = (Math.abs(vw - v2) / r2) * 1000;
        current_mA = Math.max(i1, i2);
        power_mW = Math.abs(v1 - vw) * i1 + Math.abs(vw - v2) * i2;
        ratedMaxPower_mW = 250;
      } else if (inst.type === 'ina219') {
        const iA = Math.abs(Number(inst.runtimeState?.current_A || 0));
        const iMa = Math.abs(Number(inst.runtimeState?.current_mA || (iA * 1000)));
        current_mA = iMa;
        power_mW = Math.abs(Number(inst.runtimeState?.power_mW || 0));
        overloaded = Boolean(inst.runtimeState?.shortCircuit || current_mA > 3200);
        ratedMaxCurrent_mA = 3200;
        ratedMaxPower_mW = 5000;
      } else if (inst.type === 'acs712') {
        const amps = inst.runtimeState?.measuredCurrentA !== undefined
          ? Number(inst.runtimeState.measuredCurrentA)
          : Number(inst.runtimeState?.currentA ?? inst.props?.currentA ?? 0);
        const rangeMaxA = Math.max(5, Number(inst.props?.rangeAmps ?? 5) || 5);
        current_mA = Math.abs(amps) * 1000;
        power_mW = amps * amps * 0.002 * 1000; // I^2 * R_internal (mW)
        ratedMaxCurrent_mA = rangeMaxA * 1000;
        ratedMaxPower_mW = rangeMaxA * rangeMaxA * 2;
        overloaded = Boolean(inst.runtimeState?.shortCircuit || Math.abs(amps) > rangeMaxA);
      } else if (inst.type === 'dc_motor' || inst.type === 'dc_water_pump' || inst.type === 'solenoid_valve' || inst.type === 'servo' || inst.type === 'stepper_motor' || inst.type === 'nema17') {
        const active = Math.abs(Number(inst.runtimeState?.speed || inst.runtimeState?.rpm || 0)) > 0 ||
          Boolean(inst.runtimeState?.moving || inst.runtimeState?.active || inst.runtimeState?.open);
        const vDrop = Math.abs((this.getVoltageAtPin(inst.id, 'p1') || this.getVoltageAtPin(inst.id, 'in') || this.getVoltageAtPin(inst.id, 'pos') || this.getVoltageAtPin(inst.id, 'vcc') || 0) -
          (this.getVoltageAtPin(inst.id, 'p2') || this.getVoltageAtPin(inst.id, 'neg') || this.getVoltageAtPin(inst.id, 'gnd') || 0));
        if (inst.runtimeState?.current_mA !== undefined) {
          current_mA = Math.abs(Number(inst.runtimeState.current_mA));
        } else if (active) {
          current_mA = inst.type === 'servo' ? 180 : 320;
        }
        power_mW = current_mA * (vDrop > 0.5 ? vDrop : 5.0);
        ratedMaxCurrent_mA = 1000;
        ratedMaxPower_mW = 5000;
      } else if (inst.type === 'buzzer') {
        const sounding = Boolean(inst.runtimeState?.active || inst.runtimeState?.sounding);
        current_mA = sounding ? 28 : 0;
        power_mW = current_mA * 5.0;
        ratedMaxCurrent_mA = 50;
        ratedMaxPower_mW = 250;
      } else if (inst.type === 'bench_power_supply' || inst.type === 'battery' || inst.type === 'mb102_power' || inst.type === 'power_5v') {
        const powered = inst.type === 'battery' || inst.type === 'power_5v' ||
          Boolean((inst.runtimeState?.powered ?? inst.props?.powered ?? 1) && (inst.runtimeState?.outputEnabled ?? inst.props?.outputEnabled ?? 1));
        if (powered) {
          current_mA = Math.abs(Number(inst.runtimeState?.loadCurrent_mA || 0));
          const vSet = Number(inst.runtimeState?.voltageSet ?? inst.props?.voltageSet ?? inst.runtimeState?.voltage ?? inst.props?.voltage ?? 5.0);
          power_mW = current_mA * Math.max(0, vSet);
        }
        ratedMaxCurrent_mA = 2500;
        ratedMaxPower_mW = 15000;
      } else if (this._isBoardType(inst.type)) {
        // Active microcontroller quiescent + active GPIO source current
        if (isRunning) {
          let gpioSum = 0;
          const vBoard = this._is3v3Board(inst.type) ? 3.3 : 5.0;
          if (sim?.pinStates) {
            for (const val of Object.values(sim.pinStates)) {
              if (Number(val) > 0) gpioSum += 8.0;
            }
          }
          current_mA = (this._is3v3Board(inst.type) ? 75 : 35) + gpioSum;
          power_mW = current_mA * vBoard;
        }
        ratedMaxCurrent_mA = 500;
        ratedMaxPower_mW = 2500;
      } else if (inst.runtimeState && typeof inst.runtimeState.current_mA === 'number') {
        current_mA = Math.max(0, inst.runtimeState.current_mA);
        power_mW = Math.max(0, Number(inst.runtimeState.power_mW || current_mA * 5.0));
      }

      // Check for blown/short flags directly on runtimeState
      if (inst.runtimeState?.blown || inst.runtimeState?.shortCircuit) {
        overloaded = true;
      }

      // Check if any net attached to this component is directly shorted (0Ω source + 0Ω ground)
      let hasNetShort = false;
      for (const [pk, net] of this.pinToNet) {
        if (!pk.startsWith(inst.id + ':')) continue;
        const hasSrc = (net.sources || []).some(s => s.voltage > 0.5 && (s.resistance || 0) === 0 && s.type !== 'pullup' && s.type !== 'digital' && s.type !== 'dac');
        const hasGnd = (net.grounds || []).some(g => g.type !== 'digital_low' && (g.resistance || 0) === 0);
        if (hasSrc && hasGnd) { hasNetShort = true; break; }
      }
      if (hasNetShort) {
        overloaded = true;
        current_mA = Math.max(current_mA, 1500);
        power_mW = Math.max(power_mW, 7500);
      }

      const stressRatio = overloaded
        ? Math.max(1.2, Math.max(power_mW / Math.max(1, ratedMaxPower_mW), current_mA / Math.max(1, ratedMaxCurrent_mA)))
        : Math.max(power_mW / Math.max(1, ratedMaxPower_mW), current_mA / Math.max(1, ratedMaxCurrent_mA));

      compMetrics.set(inst.id, {
        current_mA,
        power_mW,
        stressRatio,
        overloaded,
        tempRiseC: Math.min(120, Math.round(power_mW * 0.14)),
      });
    }

    // Roll up thermal metrics from expanded inner subcircuit components onto parent black-box modules
    if (this._subcircuitChildren && this._subcircuitChildren.size > 0) {
      for (const [parentId, childIds] of this._subcircuitChildren) {
        let sumPower = 0;
        let maxCurrent = 0;
        let anyOverload = false;
        for (const cid of childIds) {
          const cm = compMetrics.get(cid);
          if (!cm) continue;
          sumPower += cm.power_mW || 0;
          maxCurrent = Math.max(maxCurrent, cm.current_mA || 0);
          if (cm.overloaded) anyOverload = true;
        }
        const existing = compMetrics.get(parentId) || { current_mA: 0, power_mW: 0, stressRatio: 0, overloaded: false, tempRiseC: 0 };
        compMetrics.set(parentId, {
          ...existing,
          current_mA: Math.max(existing.current_mA, maxCurrent),
          power_mW: Math.max(existing.power_mW, sumPower),
          overloaded: existing.overloaded || anyOverload,
          stressRatio: Math.max(existing.stressRatio, sumPower / 250),
          tempRiseC: Math.min(120, Math.round(sumPower * 0.14)),
        });
      }
    }

    // Pass 2: propagate wire current estimates from endpoint components & net voltages
    let totalPower_mW = 0;
    let totalCurrent_mA = 0;
    let maxPower_mW = 0;
    let maxCurrent_mA = 0;
    let overloadedCount = 0;

    for (const [id, m] of compMetrics) {
      if (this._subcircuitChildren?.has(id)) continue; // already summed from expanded inner parts
      const comp = components.find(c => c.id === id);
      if (comp && !this._isBoardType(comp.type) && comp.type !== 'bench_power_supply' && comp.type !== 'battery') {
        totalPower_mW += m.power_mW;
      } else if (m.overloaded) {
        totalPower_mW += m.power_mW;
      }
      if (m.power_mW > maxPower_mW) maxPower_mW = m.power_mW;
      if (m.current_mA > maxCurrent_mA) maxCurrent_mA = m.current_mA;
      if (m.overloaded) overloadedCount++;
    }

    for (const w of wires) {
      const net = this.getNetForPin(w.from.instId, w.from.pinId) || this.getNetForPin(w.to.instId, w.to.pinId);
      const fromM = compMetrics.get(w.from.instId);
      const toM = compMetrics.get(w.to.instId);

      // Prefer non-board passive/load current attached to this wire segment so supply rails don't drown out signal currents
      const fromComp = components.find(c => c.id === w.from.instId);
      const toComp = components.find(c => c.id === w.to.instId);
      let wireCurrent = 0;
      if (fromComp && !this._isBoardType(fromComp.type) && fromM) {
        wireCurrent = Math.max(wireCurrent, fromM.current_mA);
      }
      if (toComp && !this._isBoardType(toComp.type) && toM) {
        wireCurrent = Math.max(wireCurrent, toM.current_mA);
      }

      // Check net short circuit
      const isShort = Boolean(net &&
        (net.sources || []).some(s => s.voltage > 0.5 && (s.resistance || 0) === 0 && s.type !== 'pullup' && s.type !== 'digital' && s.type !== 'dac') &&
        (net.grounds || []).some(g => g.type !== 'digital_low' && (g.resistance || 0) === 0));

      if (isShort) {
        wireCurrent = Math.max(wireCurrent, 1500);
      } else if (wireCurrent === 0 && net && net.voltage > 0.1 && isRunning) {
        // Fallback: if pin has active digital voltage during sim and shares net with an active component
        for (const pin of net.pins.values()) {
          const pm = compMetrics.get(pin.instId);
          const pc = components.find(c => c.id === pin.instId);
          if (pc && !this._isBoardType(pc.type) && pm && pm.current_mA > 0) {
            wireCurrent = Math.max(wireCurrent, pm.current_mA);
          }
        }
      }

      const vNet = Math.abs(net ? (net.voltage || 0) : 0);
      const wirePower_mW = vNet * wireCurrent;
      const wireOverloaded = isShort || wireCurrent > 500 || Boolean(fromM?.overloaded && toM?.overloaded);

      wireMetrics.set(w.id, {
        current_mA: wireCurrent,
        power_mW: wirePower_mW,
        voltage: vNet,
        overloaded: wireOverloaded,
        heatLevel: Math.min(1.5, Math.max(wireCurrent / 45, wirePower_mW / 200)),
      });
      totalCurrent_mA = Math.max(totalCurrent_mA, wireCurrent);
    }

    return {
      components: compMetrics,
      wires: wireMetrics,
      summary: {
        totalPower_mW,
        totalCurrent_mA,
        maxPower_mW,
        maxCurrent_mA,
        overloadedCount,
      },
    };
  }
}

/* --------------------------- EXPORT -----------------------------------*/
window.ElectricalEngine = ElectricalEngine;
window.Net = Net;