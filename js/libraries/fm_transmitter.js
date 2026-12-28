/**
 * FM Transmitter Library Plugin for ArduSim
 * Supports <Adafruit_Si4713.h>, <FMTransmitter.h>, and <KT0803L.h>
 * on placed `fm_transmitter` components (I2C 0x63 / 0x11 / 0x3E).
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['FMTransmitter'] = {
  priority: 40,
  classes: ['Adafruit_Si4713', 'FMTransmitter', 'KT0803L'],
  includes: [
    '<Adafruit_Si4713.h>',
    '"Adafruit_Si4713.h"',
    '<FMTransmitter.h>',
    '"FMTransmitter.h"',
    '<KT0803L.h>',
    '"KT0803L.h"',
  ],

  transpile: [
    [/#include\s*[<"](?:Adafruit_Si4713|FMTransmitter|KT0803L)\.h[>"]/g, ''],
  ],

  constants: {
    SI4710_ADDR0: 0x11,
    SI4710_ADDR1: 0x63,
    SI4713_ADDR: 0x63,
    KT0803L_ADDR: 0x3E,
  },

  constructor: function (resetPin) {
    function findInst() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) { return c.type === 'fm_transmitter'; }) || null;
    }

    function ensureBus(inst) {
      if (!inst) return null;
      var sim = window.ArduinoSim || null;
      if (!window._fmTransmitterBus || !window._fmTransmitterBus[inst.id]) {
        var def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS && window.ArduinoComponents.COMPONENT_DEFS.fm_transmitter;
        if (def && typeof def.step === 'function') {
          def.step(inst, sim);
        }
      }
      return (window._fmTransmitterBus && window._fmTransmitterBus[inst.id]) || null;
    }

    function getBus() {
      return ensureBus(findInst());
    }

    function toMHz(val) {
      var n = Number(val);
      if (!Number.isFinite(n)) return 96.0;
      return n > 200 ? Math.round((n / 100) * 10) / 10 : Math.round(n * 10) / 10;
    }

    return {
      __customBegin: true,
      _resetPin: resetPin !== undefined ? Number(resetPin) : -1,
      currFreq: 9600,
      currAntCap: 1,
      currNoiseLevel: 2,
      currASQ: 0,
      currInLevel: -20,

      begin: function (addr) {
        var inst = findInst();
        var sim = window.ArduinoSim;
        var hexAddr = (Number(addr) || 0x63).toString(16);
        if (inst) {
          var bus = ensureBus(inst);
          if (bus) {
            this.currFreq = Math.round(bus.getFrequency() * 100);
          }
          if (sim && typeof sim._serialLog === 'function') {
            sim._serialLog('[FM_TX] FM Transmitter ready at I2C 0x' + hexAddr + '\n', 'system');
          }
          return true;
        }
        if (sim && typeof sim._serialLog === 'function') {
          sim._serialLog('[FM_TX] Warning: No FM Transmitter component found on canvas!\n', 'error');
        }
        return false;
      },

      init: function (addr) {
        return this.begin(addr);
      },

      tuneFM: function (freq) {
        var mhz = toMHz(freq);
        var bus = getBus();
        if (bus) {
          mhz = bus.setFrequency(mhz);
        }
        this.currFreq = Math.round(mhz * 100);
        return mhz;
      },

      setFrequency: function (freqMHz) {
        return this.tuneFM(freqMHz);
      },

      selectFrequency: function (freqMHz) {
        return this.tuneFM(freqMHz);
      },

      getFrequency: function () {
        var bus = getBus();
        return bus ? bus.getFrequency() : (this.currFreq / 100);
      },

      setTXpower: function (pwr) {
        var bus = getBus();
        if (bus) bus.setTxPower(Number(pwr));
      },

      setTxPower: function (pwr) {
        this.setTXpower(pwr);
      },

      setTxEnabled: function (enabled) {
        var bus = getBus();
        if (bus) bus.setTxEnabled(!!enabled);
      },

      enableTx: function () {
        this.setTxEnabled(true);
      },

      disableTx: function () {
        this.setTxEnabled(false);
      },

      setMute: function (muted) {
        var bus = getBus();
        if (bus) bus.setMuted(!!muted);
      },

      mute: function () {
        this.setMute(true);
      },

      unmute: function () {
        this.setMute(false);
      },

      beginRDS: function () {
        getBus();
      },

      setRDSstation: function (name) {
        var bus = getBus();
        if (bus) bus.setStationName(name);
      },

      setStationName: function (name) {
        this.setRDSstation(name);
      },

      setRDSbuffer: function (txt) {
        var bus = getBus();
        if (bus) bus.setRdsText(txt);
      },

      setRdsText: function (txt) {
        this.setRDSbuffer(txt);
      },

      isTransmitting: function () {
        var bus = getBus();
        if (!bus) return false;
        var st = bus.getState();
        return !!(st.powered && st.txEnabled && !st.muted && st.txPower >= 88);
      },

      readTuneStatus: function () {
        var bus = getBus();
        if (bus) {
          var st = bus.getState();
          this.currFreq = Math.round(st.frequency * 100);
          this.currAntCap = 1;
          this.currNoiseLevel = 2;
        }
      },

      readASQ: function () {
        var bus = getBus();
        if (bus) {
          var st = bus.getState();
          this.currASQ = st.audioActive ? 0x01 : 0x00;
          this.currInLevel = st.audioActive ? -12 : -60;
        }
      },
    };
  },

  runtime: function () {
    return {};
  },
};
