// js/libraries/ticker.js — Ticker periodic callback library for ESP32
//
// Supports: Ticker.attach(sec, cb), attach_ms(ms, cb), once(sec, cb),
//           once_ms(ms, cb), detach(), active()
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['Ticker'] = {
  classes: ['Ticker'],
  includes: ['<Ticker.h>'],
  priority: 45,

  transpile: [],
  constants: {},

  constructor: function() {
    var sim = window.ArduinoSim;
    var timerId = null;
    var isOnce = false;

    function stopTimer() {
      if (timerId !== null) {
        clearInterval(timerId);
        clearTimeout(timerId);
        timerId = null;
      }
    }

    function registerHandle(handle) {
      if (!sim) return;
      if (!sim._tickers) sim._tickers = [];
      if (!sim._tickers.includes(handle)) sim._tickers.push(handle);
    }

    function start(ms, cb, once) {
      stopTimer();
      if (typeof cb !== 'function') return;
      var delayMs = Math.max(1, Number(ms) || 1);
      isOnce = Boolean(once);
      var scaledMs = Math.max(1, delayMs / ((sim && sim.speed) || 1));

      var invoke = function() {
        if (sim && !sim.isRunning) {
          stopTimer();
          return;
        }
        if (sim && sim.isPaused) return;
        try {
          cb();
        } catch (err) {
          if (sim && typeof sim._serialLog === 'function') {
            sim._serialLog('[Ticker] Callback error: ' + (err && err.message ? err.message : err) + '\n', 'error');
          }
        }
        if (isOnce) timerId = null;
      };

      if (isOnce) {
        timerId = setTimeout(invoke, scaledMs);
      } else {
        timerId = setInterval(invoke, scaledMs);
      }
      registerHandle(api);
    }

    var api = {
      attach: function(seconds, callback) {
        start((Number(seconds) || 0) * 1000, callback, false);
      },
      attach_ms: function(milliseconds, callback) {
        start(Number(milliseconds) || 1, callback, false);
      },
      once: function(seconds, callback) {
        start((Number(seconds) || 0) * 1000, callback, true);
      },
      once_ms: function(milliseconds, callback) {
        start(Number(milliseconds) || 1, callback, true);
      },
      detach: function() {
        stopTimer();
      },
      active: function() {
        return timerId !== null;
      },
    };
    return api;
  },
};
