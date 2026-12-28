/**
 * TEA5767 FM Stereo Radio Library Plugin for ArduSim
 * Supports <TEA5767.h>, <TEA5767Radio.h>, and <TEA5767N.h> on placed `tea5767` components (I2C 0x60).
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['TEA5767'] = {
  priority: 40,
  classes: ['TEA5767', 'TEA5767Radio', 'TEA5767N'],
  includes: [
    '<TEA5767.h>',
    '"TEA5767.h"',
    '<TEA5767Radio.h>',
    '"TEA5767Radio.h"',
    '<TEA5767N.h>',
    '"TEA5767N.h"',
  ],

  transpile: [
    [/#include\s*[<"]TEA5767(?:Radio|N)?\.h[>"]/g, ''],
  ],

  constants: {
    TEA5767_I2C_ADDR: 0x60,
    TEA5767_MIN_FREQ: 87.5,
    TEA5767_MAX_FREQ: 108.0,
  },

  constructor: function () {
    function findInst() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      return canvas.components.find(function (c) { return c.type === 'tea5767'; }) || null;
    }

    function ensureBus(inst) {
      if (!inst) return null;
      var sim = window.ArduinoSim || null;
      if ((!window._tea5767Bus || !window._tea5767Bus[inst.id])) {
        var def = window.ArduinoComponents && window.ArduinoComponents.COMPONENT_DEFS && window.ArduinoComponents.COMPONENT_DEFS.tea5767;
        if (def && typeof def.step === 'function') {
          def.step(inst, sim);
        }
      }
      return (window._tea5767Bus && window._tea5767Bus[inst.id]) || null;
    }

    function getBus() {
      return ensureBus(findInst());
    }

    return {
      __customBegin: true,

      begin: function () {
        var inst = findInst();
        var sim = window.ArduinoSim;
        if (inst) {
          ensureBus(inst);
          if (sim && typeof sim._serialLog === 'function') {
            sim._serialLog('[TEA5767] FM Radio tuner ready at I2C 0x60\n', 'system');
          }
          return true;
        }
        if (sim && typeof sim._serialLog === 'function') {
          sim._serialLog('[TEA5767] Warning: No TEA5767 component found on canvas!\n', 'error');
        }
        return false;
      },

      init: function () {
        return this.begin();
      },

      setFrequency: function (freqMHz) {
        var bus = getBus();
        if (!bus) return Number(freqMHz) || 98.3;
        return bus.setFrequency(Number(freqMHz));
      },

      selectFrequency: function (freqMHz) {
        return this.setFrequency(freqMHz);
      },

      getFrequency: function () {
        var bus = getBus();
        if (!bus) return 98.3;
        return bus.getFrequency();
      },

      setMuted: function (muted) {
        var bus = getBus();
        if (bus) bus.setMuted(!!muted);
      },

      mute: function () {
        this.setMuted(true);
      },

      unmute: function () {
        this.setMuted(false);
      },

      isMuted: function () {
        var bus = getBus();
        return bus ? !!bus.getState().muted : false;
      },

      setStandby: function (standby) {
        var bus = getBus();
        if (bus) bus.setStandby(!!standby);
      },

      isStandby: function () {
        var bus = getBus();
        return bus ? !!bus.getState().standby : false;
      },

      setStereoNoiseCancelling: function (enabled) {
        var inst = findInst();
        if (inst) {
          inst.runtimeState = inst.runtimeState || {};
          inst.runtimeState.stereoNoiseCancelling = !!enabled;
        }
      },

      setHighCutControl: function (enabled) {
        var inst = findInst();
        if (inst) {
          inst.runtimeState = inst.runtimeState || {};
          inst.runtimeState.highCutControl = !!enabled;
        }
      },

      setSoftMute: function (enabled) {
        var inst = findInst();
        if (inst) {
          inst.runtimeState = inst.runtimeState || {};
          inst.runtimeState.softMute = !!enabled;
        }
      },

      setBandJapan: function (isJapan) {
        var bus = getBus();
        if (bus) bus.setBandJapan(!!isJapan);
      },

      isStereo: function () {
        var bus = getBus();
        return bus ? !!bus.getState().stereo : false;
      },

      getSignalLevel: function () {
        var bus = getBus();
        return bus ? (Number(bus.getState().signalLevel) || 0) : 0;
      },

      getReadyFlag: function () {
        var bus = getBus();
        return bus ? !!bus.getState().powered : false;
      },

      getStationName: function () {
        var bus = getBus();
        return bus ? (bus.getState().stationName || 'FM Static') : 'FM Static';
      },

      searchUp: function () {
        var bus = getBus();
        return bus ? bus.seek(true) : 98.3;
      },

      seekUp: function () {
        return this.searchUp();
      },

      searchNextInLoop: function () {
        return this.searchUp();
      },

      searchDown: function () {
        var bus = getBus();
        return bus ? bus.seek(false) : 98.3;
      },

      seekDown: function () {
        return this.searchDown();
      },
    };
  },

  runtime: function () {
    return {};
  },
};
