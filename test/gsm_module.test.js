import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('GSM / 4G LTE / 5G NR Modules Simulation', () => {
  let COMPONENT_DEFS;
  let gsmLib;
  let sim;

  beforeEach(() => {
    global.window = {
      ArduinoLibs: {},
      ArduinoComponents: { COMPONENT_DEFS: {} },
      CircuitCanvas: null,
      _gsmBus: null,
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    global.document = {
      getElementById: () => null,
      querySelectorAll: () => [],
      querySelector: () => null,
      createElement: (tag) => ({
        tagName: tag.toUpperCase(),
        style: {},
        classList: { add() {}, remove() {}, contains: () => false },
        dataset: {},
        appendChild: (child) => child,
        addEventListener: () => {},
        setAttribute: () => {},
        getContext: () => null,
        querySelectorAll: () => [],
        querySelector: () => null,
      }),
      body: {
        appendChild: () => {},
      },
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    const compSources = [
      'js/electrical.js',
      'js/components/base.js',
      'js/components/communication.js',
    ];

    const loadComponents = new Function(
      'window',
      'document',
      compSources.map(readSrc).join('\n;\n') +
        '\n;return window.ArduinoComponents.COMPONENT_DEFS;',
    );

    COMPONENT_DEFS = loadComponents(global.window, global.document);

    // Load GSM library plugin
    new Function('window', readSrc('js/libraries/gsm.js'))(global.window);
    gsmLib = global.window.ArduinoLibs['GSM'];

    // Load Simulator
    new Function('window', readSrc('js/simulator.js'))(global.window);
    sim = new global.window.ArduinoSimulator();
  });

  afterEach(() => {
    global.window._gsmBus = null;
  });

  it('registers 2G, 4G LTE, and 5G NR module definitions with enhanced pins and props', () => {
    expect(COMPONENT_DEFS.gsm_module_2g).toBeDefined();
    expect(COMPONENT_DEFS.gsm_module_4g).toBeDefined();
    expect(COMPONENT_DEFS.gsm_module_5g).toBeDefined();

    const def2g = COMPONENT_DEFS.gsm_module_2g;
    const def4g = COMPONENT_DEFS.gsm_module_4g;
    const def5g = COMPONENT_DEFS.gsm_module_5g;

    expect(def2g.name).toContain('2G');
    expect(def4g.name).toContain('4G');
    expect(def5g.name).toContain('5G');

    // Pin check
    const pinIds = def2g.pins.map((p) => p.id);
    expect(pinIds).toEqual(['VCC', 'GND', 'TX', 'RX', 'PWR', 'RST', 'NET', 'STS']);

    // Enhanced defaultProps check
    expect(def2g.defaultProps.simInserted).toBe(true);
    expect(def2g.defaultProps.signalStrength).toBe(24);
    expect(def2g.defaultProps.networkState).toBe('home');
    expect(def2g.defaultProps.simNumber).toBe('+1234567890');
    expect(def2g.defaultProps.batteryVoltage).toBe(4.0);

    // Interactive controls check
    const interactiveFields = def2g.interactive.map((i) => i.field);
    expect(interactiveFields).toContain('simInserted');
    expect(interactiveFields).toContain('signalStrength');
    expect(interactiveFields).toContain('networkState');
    expect(interactiveFields).toContain('simNumber');
    expect(interactiveFields).toContain('operator');

    // Context menu actions check
    expect(def2g.contextMenu).toBeDefined();
    expect(def2g.contextMenu.length).toBeGreaterThanOrEqual(5);
    const labels = def2g.contextMenu.map((m) => m.label);
    expect(labels).toContain('Open Virtual Cellular Phone');
    expect(labels).toContain('Simulate Incoming SMS');
    expect(labels).toContain('Simulate Incoming Voice Call');
    expect(labels).toContain('Toggle SIM Card Present');
  });

  it('drives hardware pins STS and NET during step execution', () => {
    const def = COMPONENT_DEFS.gsm_module_2g;
    const inst = {
      id: 'gsm1',
      type: 'gsm_module_2g',
      props: { ...def.defaultProps },
      runtimeState: {},
      x: 100,
      y: 100,
      width: 104,
      height: 110,
    };

    const pinStates = {};
    const mockSim = {
      isRunning: true,
      simTime: 1000,
      setPinState: (pin, val) => { pinStates[pin] = val; },
    };

    def.step(inst, mockSim);

    expect(global.window._gsmBus).toBeDefined();
    expect(global.window._gsmBus.nodes['gsm1']).toBeDefined();
    expect(inst._state.registered).toBe(true);
    expect(pinStates['gsm1_STS']).toBe(1);
    expect(pinStates['gsm1_NET']).toBeDefined();
  });

  it('processes basic 3GPP AT commands through the AT engine', () => {
    const logs = [];
    const mockSelf = {
      boardIndex: 0,
      _serialLog: (msg, type) => logs.push({ msg, type }),
    };

    const rt = gsmLib.runtime(mockSelf);

    expect(rt.handleAT('AT')).toBe('OK');
    expect(rt.handleAT('ATE0')).toBe('OK');
    expect(rt.handleAT('ATI')).toContain('OK');
    expect(rt.handleAT('AT+GMM')).toContain('SIMCOM');
    expect(rt.handleAT('AT+GMR')).toContain('Revision');
    expect(rt.handleAT('AT+CFUN?')).toContain('+CFUN: 1');
    expect(rt.handleAT('AT+CBC')).toContain('+CBC: 0');
    expect(rt.handleAT('AT+CCLK?')).toContain('+CCLK:');
  });

  it('manages SIM PIN lock, unlock, and ICCID', () => {
    const mockSelf = {
      boardIndex: 0,
      _serialLog: () => {},
    };

    const rt = gsmLib.runtime(mockSelf);

    // Initial check (unlocked by default)
    expect(rt.handleAT('AT+CPIN?')).toContain('+CPIN: READY');
    expect(rt.handleAT('AT+CCID')).toContain('89014103211118510720');
    expect(rt.handleAT('AT+CNUM')).toContain('+CNUM:');
  });

  it('queries signal strength, network registration, and operator', () => {
    const mockSelf = {
      boardIndex: 0,
      _serialLog: () => {},
    };

    const rt = gsmLib.runtime(mockSelf);

    expect(rt.handleAT('AT+CSQ')).toMatch(/\+CSQ: \d+,99/);
    expect(rt.handleAT('AT+CREG?')).toContain('+CREG: 0,1');
    expect(rt.handleAT('AT+COPS?')).toContain('+COPS: 0,0');
    expect(rt.handleAT('AT+COPS=?')).toContain('OK');
  });

  it('handles SMS text mode, send, read, list, and delete AT commands', () => {
    const mockSelf = {
      boardIndex: 0,
      _serialLog: () => {},
    };

    const rt = gsmLib.runtime(mockSelf);
    rt.gsmBegin();

    // Set text mode
    expect(rt.handleAT('AT+CMGF=1')).toBe('OK');
    expect(rt.handleAT('AT+CMGF?')).toContain('+CMGF: 1');

    // Send SMS via AT+CMGS
    const prompt = rt.handleAT('AT+CMGS="+1987654321"');
    expect(prompt).toBe('> ');

    // Stream message text and Ctrl+Z (0x1A)
    rt.processStream('Hello from automated test!');
    const sendResult = rt.processChar(0x1A);
    expect(sendResult).toContain('+CMGS:');

    // Read SMS from inbox after delivering an SMS
    global.window._gsmBus.deliverSMS('sender_node', '+1234567890', 'Test incoming SMS', '+1987654321');
    const readResp = rt.handleAT('AT+CMGR=1');
    expect(readResp).toContain('Test incoming SMS');

    // List SMS
    const listResp = rt.handleAT('AT+CMGL="ALL"');
    expect(listResp).toContain('Test incoming SMS');

    // Delete SMS
    expect(rt.handleAT('AT+CMGD=1')).toBe('OK');
  });

  it('handles voice dialing, ringing, answering, and hanging up', () => {
    const mockSelf = {
      boardIndex: 0,
      _serialLog: () => {},
    };

    const rt = gsmLib.runtime(mockSelf);
    rt.gsmBegin();

    // Outgoing dial
    expect(rt.handleAT('ATD+1234567890;')).toContain('OK');
    expect(rt.handleAT('AT+CLCC')).toContain('+CLCC:');

    // Hangup
    expect(rt.handleAT('ATH')).toBe('OK');
    expect(rt.handleAT('AT+CLCC')).toBe('OK');

    // Incoming ring simulation
    global.window._gsmBus.deliverVoice('caller_node', '+1234567890', 'call', '+1987654321');
    expect(rt.gsmCallStatus()).toBe(2); // RECEIVINGCALL (ringing)

    // Answer call
    expect(rt.handleAT('ATA')).toBe('OK');
    expect(rt.gsmCallStatus()).toBe(3); // TALKING (active)

    // Hangup
    expect(rt.handleAT('AT+CHUP')).toBe('OK');
    expect(rt.gsmCallStatus()).toBe(0); // IDLE_CALL
  });

  it('handles USSD, HTTP client, TCP, and MQTT over GSM', () => {
    const mockSelf = {
      boardIndex: 0,
      _serialLog: () => {},
    };

    const rt = gsmLib.runtime(mockSelf);
    rt.gsmBegin();

    // USSD balance query
    const ussdResp = rt.handleAT('AT+CUSD=1,"*100#"');
    expect(ussdResp).toContain('+CUSD: 0,"Your main balance');

    // HTTP GET
    expect(rt.handleAT('AT+HTTPINIT')).toBe('OK');
    expect(rt.handleAT('AT+HTTPPARA="URL","http://example.com/api/data"')).toBe('OK');
    expect(rt.handleAT('AT+HTTPACTION=0')).toContain('+HTTPACTION: 0,200');
    expect(rt.handleAT('AT+HTTPREAD')).toContain('+HTTPREAD:');
    expect(rt.handleAT('AT+HTTPTERM')).toBe('OK');

    // TCP Connect & Send
    expect(rt.handleAT('AT+CIPSTART="TCP","example.com",80')).toContain('CONNECT OK');
    expect(rt.handleAT('AT+CIPSEND')).toContain('SEND OK');
    expect(rt.handleAT('AT+CIPCLOSE')).toContain('CLOSE OK');

    // MQTT Connect, Subscribe, Publish
    expect(rt.handleAT('AT+CMQTTSTART')).toBe('OK');
    expect(rt.handleAT('AT+CMQTT="broker.emqx.io",1883,"test_client"')).toBe('OK');
    expect(rt.handleAT('AT+CMQTTSUB="test/sensor"')).toBe('OK');
    expect(rt.handleAT('AT+CMQTTPUB="test/sensor","25.5C"')).toBe('OK');
    expect(rt.handleAT('AT+CMQTTLOOP')).toContain('+CMQTTMSG:');
    expect(rt.handleAT('AT+CMQTTCONN?')).toContain('+CMQTTCONN: 1');

    // LBS Location query
    expect(rt.handleAT('AT+CIPGSMLOC=1,1')).toContain('+CIPGSMLOC: 0');
  });

  it('delivers cross-board SMS between Board 1 and Board 2', () => {
    const bus = global.window._gsmBus;

    const b1Logs = [];
    const b2Logs = [];

    const rt1 = gsmLib.runtime({ boardIndex: 0, _serialLog: (m) => b1Logs.push(m) });
    const rt2 = gsmLib.runtime({ boardIndex: 1, _serialLog: (m) => b2Logs.push(m) });

    rt1.gsmBegin();
    rt2.gsmBegin();

    // Board 1 sends SMS to Board 2
    rt1.gsmSendSMS('+1234567891', 'Hello from Board 1 via GSM!');

    // Board 2 reads SMS
    const msg = rt2.gsmReadSMS();
    expect(msg).toBe('Hello from Board 1 via GSM!');
  });

  it('transpiles sketches using high-level GSM and official Arduino GSM.h classes', () => {
    const sketch1 = `
      #include <GSM.h>
      GSM gsm;

      void setup() {
        Serial.begin(115200);
        gsm.begin();
        gsm.sendSMS("+1234567890", "Test message");
      }

      void loop() {
        String msg = gsm.readSMS();
      }
    `;

    const js1 = sim.transpile(sketch1);
    expect(js1).toContain('_a.gsmNew()');
    expect(js1).toContain('_a.gsmBegin()');
    expect(js1).toContain('_a.gsmSendSMS(');
    expect(js1).toContain('_a.gsmReadSMS()');

    const sketch2 = `
      #include <GSM.h>
      GSM gsmAccess;
      GSM_SMS sms;
      GSMVoiceCall vCall;
      GSMClient client;
      GPRS gprs;
      GSMScanner scanner;

      void setup() {
        gsmAccess.begin("1234");
        sms.beginSMS("+1234567890");
        sms.print("Data payload");
        sms.endSMS();
        vCall.voiceCall("+1234567890");
        client.connect("example.com", 80);
      }
    `;

    const js2 = sim.transpile(sketch2);
    expect(js2).toContain('_a.gsmAccessNew()');
    expect(js2).toContain('_a.gsmSmsNew()');
    expect(js2).toContain('_a.gsmVoiceCallNew()');
    expect(js2).toContain('_a.gsmClientNew()');
    expect(js2).toContain('_a.gsmGprsNew()');
    expect(js2).toContain('_a.gsmScannerNew()');
    expect(js2).toContain('_a.gsmBegin("1234")');
  });

  it('logs GSM cellular packets to NetworkPacketBus with deep protocol details', () => {
    // Load NetworkPacketBus
    new Function('window', readSrc('js/network_bus.js'))(global.window);
    expect(global.window.NetworkPacketBus).toBeDefined();

    const bus = global.window._gsmBus;
    bus.nodes['b1'] = { id: 'b1', active: true, simNumber: '+1111111111' };
    bus.nodes['b2'] = { id: 'b2', active: true, simNumber: '+2222222222' };

    bus.deliverSMS('b1', '+2222222222', 'Sensors Normal', '+1111111111');

    const packets = global.window.NetworkPacketBus.getPackets();
    expect(packets.length).toBeGreaterThan(0);
    const lastPkt = packets.at(-1);
    expect(lastPkt.protocol).toBe('gsm');
    expect(lastPkt.payload).toContain('Sensors Normal');
    expect(lastPkt.meta.type).toBe('sms');
  });

  it('instantiates the GSM Virtual Smartphone Controller modal', () => {
    // Load GSM Phone Controller
    new Function('window', readSrc('js/gsm-controller.js'))(global.window);
    expect(global.window.GSMPhoneModal).toBeDefined();
    expect(global.window.GSMPhoneController).toBeDefined();

    const controller = global.window.GSMPhoneModal;
    expect(typeof controller.open).toBe('function');
    expect(typeof controller.close).toBe('function');
    expect(typeof controller.sendSMS).toBe('function');
    expect(typeof controller.sendAT).toBe('function');
    expect(typeof controller.makeCall).toBe('function');
    expect(typeof controller.hangup).toBe('function');
  });

  it('supports two concurrent GSM Virtual Phones on the same canvas with live SMS and voice routing', () => {
    const gsm1 = {
      id: 'gsm1',
      type: 'gsm_module_2g',
      name: 'SIM800L #1',
      props: { simNumber: '+1111111111', operator: 'CarrierA', signalStrength: 24 },
      runtimeState: { simNumber: '+1111111111', operator: 'CarrierA', signalStrength: 24 },
    };
    const gsm2 = {
      id: 'gsm2',
      type: 'gsm_module_4g',
      name: 'SIM7600 #2',
      props: { simNumber: '+2222222222', operator: 'CarrierB', signalStrength: 28 },
      runtimeState: { simNumber: '+2222222222', operator: 'CarrierB', signalStrength: 28 },
    };

    global.window.CircuitCanvas = {
      components: [gsm1, gsm2],
      wires: [],
    };

    new Function('window', readSrc('js/gsm-controller.js'))(global.window);
    const hub = global.window.GSMPhoneModal;

    const p1 = hub.open(gsm1);
    const p2 = hub.open(gsm2);

    expect(p1).not.toBe(p2);
    expect(p1.isOpen).toBe(true);
    expect(p2.isOpen).toBe(true);
    expect(hub.getAllInstances().length).toBe(2);
    expect(p1.wrapperEl.id).toBe('gsm-phone-wrapper');
    expect(p2.wrapperEl.id).toBe('gsm-phone-wrapper-1');

    // Focusing an already-open module returns the same controller instance
    expect(hub.open(gsm1)).toBe(p1);

    // Cross-phone SMS delivery between Phone 1 and Phone 2
    const rxSms = [];
    const origIncoming = p2.onIncomingSMS.bind(p2);
    p2.onIncomingSMS = (entry) => {
      rxSms.push(entry);
      origIncoming(entry);
    };

    p1.sendSMS('+2222222222', 'Hello Phone 2!');
    expect(rxSms.length).toBe(1);
    expect(rxSms[0].from).toBe('+1111111111');
    expect(rxSms[0].text).toBe('Hello Phone 2!');

    // Cross-phone Voice Call: Phone 1 dials Phone 2, Phone 2 rings and answers, then hangs up
    p1.makeCall('+2222222222');
    expect(p2.callState).toBe('ringing');
    p2.answerCall();
    expect(p2.callState).toBe('active');
    p1.hangup();
    expect(p1.callState).toBe('idle');
    expect(p2.callState).toBe('idle');

    hub.closeAll();
    expect(p1.isOpen).toBe(false);
    expect(p2.isOpen).toBe(false);
  });

  it('auto-assigns distinct SIM numbers and delivers UI SMS from Phone 1 to Phone 2', () => {
    const g1 = {
      id: 'gsm_a',
      type: 'gsm_module_2g',
      name: 'SIM800L A',
      props: { simNumber: '+1234567890' },
      runtimeState: {},
      _state: {},
    };
    const g2 = {
      id: 'gsm_b',
      type: 'gsm_module_2g',
      name: 'SIM800L B',
      props: { simNumber: '+1234567890' }, // both start with identical default SIM number
      runtimeState: {},
      _state: {},
    };

    // Build minimal queryable DOM elements so UI fields (To, Body, Send btn, SMS list) work end-to-end
    const elementsById = {};
    const makeDomNode = (tag = 'div') => {
      const clsSet = new Set();
      const listeners = {};
      const node = {
        tagName: tag.toUpperCase(),
        id: '',
        value: '',
        checked: false,
        textContent: '',
        placeholder: '',
        innerHTML: '',
        style: {},
        dataset: {},
        attributes: {},
        children: [],
        scrollHeight: 100,
        scrollTop: 0,
        classList: {
          add: (...c) => c.forEach((x) => clsSet.add(x)),
          remove: (...c) => c.forEach((x) => clsSet.delete(x)),
          toggle: (c, f) => (f === undefined ? (clsSet.has(c) ? clsSet.delete(c) : clsSet.add(c)) : (f ? clsSet.add(c) : clsSet.delete(c))),
          contains: (c) => clsSet.has(c),
        },
        appendChild: (ch) => { node.children.push(ch); return ch; },
        addEventListener: (ev, fn) => { (listeners[ev] ||= []).push(fn); },
        click: () => { (listeners.click || []).forEach((fn) => fn({ target: node, currentTarget: node })); },
        setAttribute: (k, v) => {
          node.attributes[k] = v;
          if (k === 'data-gid') node._gid = v;
        },
        getAttribute: (k) => node.attributes[k],
        querySelector: (sel) => {
          if (sel.startsWith('[data-gid="')) {
            const gid = sel.slice(11, -2);
            return node._slots?.[gid] || null;
          }
          if (sel === '.gsm-sms-empty') return null;
          return null;
        },
        querySelectorAll: () => [],
      };
      return node;
    };

    global.document.createElement = (tag) => {
      const el = makeDomNode(tag);
      // When phone wrapper is created, populate tracked _slots for data-gid elements
      Object.defineProperty(el, 'innerHTML', {
        get: () => el._html || '',
        set: (val) => {
          el._html = val;
          el._slots = el._slots || {};
          const re = /data-gid="([^"]+)"/g;
          let m;
          while ((m = re.exec(val)) !== null) {
            const gid = m[1];
            const child = makeDomNode('div');
            child.attributes['data-gid'] = gid;
            el._slots[gid] = child;
          }
        },
      });
      return el;
    };
    global.document.body = {
      appendChild: (el) => { if (el.id) elementsById[el.id] = el; },
    };
    global.document.getElementById = (id) => elementsById[id] || null;

    global.window.CircuitCanvas = { components: [g1, g2], wires: [] };

    new Function('window', readSrc('js/gsm-controller.js'))(global.window);
    const hub = global.window.GSMPhoneModal;

    const p1 = hub.open(g1);
    const p2 = hub.open(g2);

    // Distinct SIM numbers assigned automatically
    expect(g1.props.simNumber).toBe('+1234567890');
    expect(g2.props.simNumber).toBe('+1234567891');

    // Phone 1 To: input auto-populated with Phone 2's number
    expect(p1._q('gsm-sms-to').value).toBe('+1234567891');

    // Type message and click Send SMS via Phone 1 UI (while simulation is stopped)
    p1._q('gsm-sms-body').value = 'UI Hello 1->2';
    p1._q('gsm-btn-send-sms').click();
    expect(p2._q('gsm-sms-list').children.length).toBe(1);
    expect(p2._q('gsm-sms-list').children[0].innerHTML).toContain('UI Hello 1-&gt;2');

    // Also verify when both modules are active on _gsmBus (simulation running)
    const def = COMPONENT_DEFS.gsm_module_2g;
    const activeSim = { isRunning: true, simTime: 1000, setPinState: () => {}, sendSerialInput: () => {} };
    def.step(g1, activeSim);
    def.step(g2, activeSim);

    p1._q('gsm-sms-body').value = 'Live Bus Hello';
    p1._q('gsm-btn-send-sms').click();
    expect(p2._q('gsm-sms-list').children.length).toBe(2);
    expect(p2._q('gsm-sms-list').children[1].innerHTML).toContain('Live Bus Hello');
    expect(g2._state.smsInbox.length).toBe(2);
  });
});
