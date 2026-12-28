'use strict';
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['Intel8085'] = {
  classes: [],
  constants: {
    PA0: 0, PA1: 1, PA2: 2, PA3: 3, PA4: 4, PA5: 5, PA6: 6, PA7: 7,
    PB0: 8, PB1: 9, PB2: 10, PB3: 11, PB4: 12, PB5: 13, PB6: 14, PB7: 15,
    PC0: 16, PC1: 17, PC2: 18, PC3: 19, PC4: 20, PC5: 21, PC6: 22, PC7: 23,
    HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2
  },
  transpile: function (code) {
    if (typeof window.Intel8085Assembler === 'undefined') {
      return '//__ASM_ERROR__\n' + JSON.stringify({ error: 'Intel 8085 assembler not loaded!' }); }
    try { var result = window.Intel8085Assembler.assemble(code);
    } catch (e) { return '//__ASM_ERROR__\n' + JSON.stringify({ error: e.message }); }
    if (result.errors && result.errors.length > 0) {
      return '//__ASM_ERROR__\n' + JSON.stringify({ error: result.errors.map(function(e) { return 'Line ' + e.line + ': ' + e.message; }).join('\n') }); }
    var bytes = [];
    for (var k in result.code) { bytes.push(result.code[k] & 0xFF); }
    var hex = bytes.map(function(b) { return ('0' + b.toString(16)).slice(-2).toUpperCase(); }).join(' ');
    var binary = String.fromCharCode.apply(null, bytes);
    var segs = (result.segments || []).map(function(s) {
      var sbytes = []; for (var j = 0; j < s.data.length; j++) sbytes.push(s.data[j] & 0xFF);
      return { addr: s.addr, hex: sbytes.map(function(b){return ('0'+b.toString(16)).slice(-2).toUpperCase();}).join(' '), binary: String.fromCharCode.apply(null, sbytes) };
    });
    return '//__8085_ASM_DATA__\n' + JSON.stringify({hex: hex, binary: binary, segments: segs});
  },
  runtime: function (self) {
    var cpu = null;
    var serialBuf = '';
    var lastSync = [-1, -1, -1];
    var cachedBoardId = null;
    var cachedBoardType = null;
    var cachedPortPins = null;
    var PORT_NAMES = ['PA', 'PB', 'PC'];
    function ensurePortPinCache(b) {
      if (cachedBoardId === b.id && cachedBoardType === b.type && cachedPortPins) return cachedPortPins;
      var defs = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS;
      if (!defs || !defs[b.type]) return null;
      var pinSet = new Set(defs[b.type].pins.map(function(p) { return p.id; }));
      var table = [];
      for (var p = 0; p < 3; p++) {
        var row = [];
        for (var i = 0; i < 8; i++) {
          var pid = PORT_NAMES[p] + '.' + i;
          row.push(pinSet.has(pid) ? pid : null);
        }
        table.push(row);
      }
      cachedBoardId = b.id;
      cachedBoardType = b.type;
      cachedPortPins = table;
      return table;
    }
    function syncPort(port, val) {
      if (port < 0 || port > 2) return;      // only PA/PB/PC drive board pins
      var prev = lastSync[port];
      if (val === prev) return;
      lastSync[port] = val;
      var cc = window.CircuitCanvas;
      if (!cc) return;
      var b = cc.getBoardInst();
      if (!b) return;
      var pinTable = ensurePortPinCache(b);
      if (!pinTable) return;
      var row = pinTable[port];
      var diff = prev < 0 ? 0xFF : (val ^ prev);
      var base = 200 + port * 10;
      cc._batchPortSync = true;
      try {
        for (var i = 0; i < 8; i++) {
          if (!((diff >> i) & 1)) continue;
          var pid = row[i];
          if (pid) cc._writeDigitalOutput(b.id, pid, (val >> i) & 1);
        }
        if (typeof cc._flushSubframeDACs === 'function') {
          cc._flushSubframeDACs();
        }
      } finally {
        cc._batchPortSync = false;
      }
      if (self._emitPinChange) {
        for (var j = 0; j < 8; j++) {
          if (!((diff >> j) & 1) || !row[j]) continue;
          self._emitPinChange('pin_' + (base + j), ((val >> j) & 1) ? 255 : 0);
        }
      }
    }
    /* The emulator invokes _portReadCb with a single argument (the port
       number) and expects a whole byte back. A second argument is only
       present when a caller wants one bit. */
    function readPort(port, bit) {
      if (bit === undefined) return readAllPins(port & 0xFF);
      var b = window.CircuitCanvas.getBoardInst();
      if (!b) return 0;
      var portNames = ['PA', 'PB', 'PC'];
      var name = portNames[port & 0xFF];
      if (!name) return 0;
      return window.CircuitCanvas._readDigitalInput(b.id, name + '.' + bit) & 1;
    }
    function readAllPins(port) {
      var val = 0;
      for (var i = 0; i < 8; i++) {
        if (readPort(port, i)) val |= (1 << i); }
      return val; }
    function pinMonitor() {
      if (!cpu) return;
      var b = window.CircuitCanvas.getBoardInst();
      if (!b) return;
      var defs = window.ArduinoComponents.COMPONENT_DEFS;
      if (!defs || !defs[b.type]) return;
      ['PA', 'PB', 'PC'].forEach(function(pn, pi) {
        var cur = cpu.ports[pi];
        for (var i = 0; i < 8; i++) {
          var pid = pn + '.' + i;
          var pin = defs[b.type].pins.find(function(p) { return p.id === pid; });
          if (!pin) continue;
          if (!window.CircuitCanvas._hasDigitalInputSource(b.id, pid)) continue;
          var iv = window.CircuitCanvas._readDigitalInput(b.id, pid);
          if (iv & 1) cur |= (1 << i); else cur &= ~(1 << i);
        }
        cpu.ports[pi] = cur & 0xFF;
      }); }
    return {
      _pinMonitor: pinMonitor,
      _init8085: function (hex, bin, segments) {
        if (!window.Intel8085Emulator) {
          self._serialLog('[8085] Emulator not loaded\n', 'error'); return false; }
        cpu = new window.Intel8085Emulator();
        cpu._portWriteCb = function(port, val) {
          syncPort(port, val);
          if (port === 0xFF) { if (self._serialLog) self._serialLog(String.fromCharCode(val)); }
        };
        cpu._portReadCb = readPort;
        cpu._serialLogCb = function(ch) { serialBuf += ch; };
        if (segments && segments.length > 0) {
          for (var s = 0; s < segments.length; s++) {
            var seg = segments[s];
            var sbytes = [];
            for (var i = 0; i < seg.binary.length; i++) sbytes.push(seg.binary.charCodeAt(i) & 0xFF);
            cpu.load(sbytes, seg.addr);
          }
        } else {
          var bytes = [];
          for (var i = 0; i < bin.length; i++) bytes.push(bin.charCodeAt(i) & 0xFF);
          cpu.load(bytes, 0);
        }
        self._8085Registers = {};
        return true;
      },
      _step8085: function () {
        if (!cpu || cpu.halted) return false;
        for (var i = 0; i < 10; i++) {
          if (cpu.halted) break;
          cpu.step();
          syncPort(0, cpu.ports[0]);
          syncPort(1, cpu.ports[1]);
          syncPort(2, cpu.ports[2]);
        }
        if (serialBuf.length > 0) {
          var c = serialBuf;
          serialBuf = '';
          var el = document.getElementById('output');
          if (el) { el.style.display = 'block'; el.value += c; el.scrollTop = el.scrollHeight; }
        }
        self._8085Registers = {
          A: cpu.A, B: cpu.B, C: cpu.C, D: cpu.D,
          E: cpu.E, H: cpu.H, L: cpu.L,
          SP: cpu.SP, PC: cpu.PC,
          Flags: (cpu.F & 128 ? 'S ' : '') + (cpu.F & 64 ? 'Z ' : '') + (cpu.F & 16 ? 'AC ' : '') + (cpu.F & 4 ? 'P ' : '') + (cpu.F & 1 ? 'CY' : ''),
          portA: cpu.ports[0], portB: cpu.ports[1], portC: cpu.ports[2]
        };
        return !cpu.halted;
      },
      _8085_getRegisters: function () {
        if (!cpu) return null;
        return {
          'A': cpu.A, 'B': cpu.B, 'C': cpu.C, 'D': cpu.D,
          'E': cpu.E, 'H': cpu.H, 'L': cpu.L,
          'SP': cpu.SP, 'PC': cpu.PC,
          'Flags': (cpu.F & 128 ? 'S ' : '') + (cpu.F & 64 ? 'Z ' : '') + (cpu.F & 16 ? 'AC ' : '') + (cpu.F & 4 ? 'P ' : '') + (cpu.F & 1 ? 'CY' : ''),
          'PA': cpu.ports[0], 'PB': cpu.ports[1], 'PC_port': cpu.ports[2],
          'S': (cpu.F >> 7) & 1, 'Z': (cpu.F >> 6) & 1, 'AC': (cpu.F >> 4) & 1,
          'P': (cpu.F >> 2) & 1, 'CY': cpu.F & 1
        };
      },
      _8085_getMemoryPage: function (addr, len) {
        if (!cpu) return null;
        var out = [];
        for (var i = 0; i < (len || 256); i++) out.push(cpu.memory[(addr + i) & 0xFFFF]);
        return out;
      }
    };
  }
};
