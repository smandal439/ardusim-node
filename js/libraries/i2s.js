/**
 * ESP32 I2S Library Plugin for ArduSim
 *
 * Provides I2S audio output simulation with MAX98357A amplifier support.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['I2S'] = {
  classes: [],
  includes: ['<driver/i2s.h>'],

  transpile: [
    [/i2s_driver_install\s*\(([^)]*)\)\s*;/g, '_a.i2sDriverInstall($1);'],
    [/i2s_set_pin\s*\(([^)]*)\)\s*;/g, '_a.i2sSetPin($1);'],
    [/await\s+i2s_write\s*\(([^)]*)\)\s*;/g, 'await _a.i2sWrite($1);'],
    [/i2s_write\s*\(([^)]*)\)\s*;/g, 'await _a.i2sWrite($1);'],
    [/i2s_zero_dma_buffer\s*\(([^)]*)\)\s*;/g, '_a.i2sZeroDma($1);'],
    [/i2s_set_volume\s*\(([^,)]+)\s*,\s*([^)]+)\)/g, '_a.i2sSetVolume($1, $2);'],
  ],

  runtime: function(self) {
    return {
      i2sDriverInstall: function(port, config, flags, arg) {
        if (config && typeof config === 'object') {
          if (Number(config.sample_rate) > 0) self._i2sSampleRate = Number(config.sample_rate);
          if (config.channel_format != null) {
            self._i2sChannels = (Number(config.channel_format) === 0) ? 2 : 1;
          }
        }
        self._serialLog('[I2S] Driver installed\n', 'system');
      },
      i2sSetPin: function(port, pins) {
        self._serialLog('[I2S] Pins set BCLK=' + (pins.bck_io_num != null ? pins.bck_io_num : (pins.bck != null ? pins.bck : '?')) +
          ' LRCK=' + (pins.ws_io_num != null ? pins.ws_io_num : (pins.ws != null ? pins.ws : '?')) +
          ' DOUT=' + (pins.data_out_num != null ? pins.data_out_num : (pins.dout != null ? pins.dout : '?')) + '\n', 'system');
      },
      i2sWrite: async function(port, buf, len, written, timeout) {
        var runSeq = self._runSeq;
        if (written) written.val = len;
        var vol = 1.0;
        try { vol = Math.max(0, Math.min(1, (self._i2sVolume != null ? self._i2sVolume : 80) / 100)); } catch(e) {}

        var channels = self._i2sChannels || 1;
        var sampleRate = self._i2sSampleRate || 44100;
        var sampleCount = Math.max(1, Math.floor(len / (channels * 2)));
        var chunkMs = (sampleCount / sampleRate) * 1000;

        if (self._radioPendingUrl && typeof self._startRadioStream === 'function') {
          self._startRadioStream(self._radioPendingUrl);
        }

        if (self._radioAudioActive) {
          if (typeof self._clearRadioStopTimer === 'function') self._clearRadioStopTimer();
          var liveDelay = Math.max(12, Math.round(chunkMs));
          await new Promise(function(r) { setTimeout(r, liveDelay); });
          if (self._runSeq !== runSeq) return 0;
          self.simTime += liveDelay;
        } else {
          self._playI2SAudio(buf, len, { channels: channels, volume: vol });
          var ctx = self._toneCtx;
          if (ctx && ctx.state === 'running' && self._i2sNextAudioTime) {
            var leadMs = (self._i2sNextAudioTime - ctx.currentTime) * 1000;
            if (leadMs > 120) {
              var waitMs = Math.min(40, Math.round(leadMs - 80));
              await new Promise(function(r) { setTimeout(r, waitMs); });
              if (self._runSeq !== runSeq) return 0;
              self.simTime += waitMs;
            } else {
              self._i2sYieldCount = ((self._i2sYieldCount || 0) + 1) & 7;
              if (self._i2sYieldCount === 0) {
                await new Promise(function(r) { setTimeout(r, 0); });
                if (self._runSeq !== runSeq) return 0;
              }
            }
          } else {
            var delayMs = Math.max(1, Math.round(chunkMs));
            await new Promise(function(r) { setTimeout(r, delayMs); });
            if (self._runSeq !== runSeq) return 0;
            self.simTime += delayMs;
          }
        }
        try {
          var cc = window.CircuitCanvas;
          if (cc && cc.components && buf) {
            var amp = cc.components.find(function(c) { return c.type === 'max98357a'; });
            if (amp) {
              var sum = 0, count = 0;
              var samples = Math.min(Math.floor(len / 2), 512);
              var view;
              if (buf instanceof ArrayBuffer) {
                view = new Int16Array(buf, 0, samples);
              } else if (ArrayBuffer.isView(buf)) {
                view = new Int16Array(buf.buffer, buf.byteOffset, samples);
              } else if (Array.isArray(buf)) {
                view = new Int16Array(buf.slice(0, samples));
              }
              if (view) {
                for (var i = 0; i < samples; i++) { sum += view[i] * view[i]; count++; }
              }
              var rms = count > 0 ? Math.sqrt(sum / count) : 0;
              var dinV = (rms / 32767) * 3.3;
              if (typeof cc._getConnectedPinNum === 'function') {
                var pinNum = cc._getConnectedPinNum(amp.id, 'din');
                if (pinNum !== null) self.pinStates['pin_' + pinNum] = dinV;
              }
              if (typeof cc._getConnectedPinNum === 'function') {
                var esp = cc.components.find(function(c) { return c.type === 'esp32_devkit_v1'; });
                if (esp) {
                  var d22num = cc._getConnectedPinNum(esp.id, 'D22');
                  if (d22num !== null) self.pinStates['pin_' + d22num] = dinV;
                }
              }
            }
          }
        } catch (e) { }
        return len;
      },
      i2sZeroDma: function(port) {
        self._i2sNextAudioTime = 0;
        if (typeof self._stopRadioStream === 'function') self._stopRadioStream();
      },
      i2sSetVolume: function(port, volume) {
        self._i2sVolume = Math.max(0, Math.min(100, Number(volume) || 0));
        if (typeof self._updateRadioStreamVolume === 'function') self._updateRadioStreamVolume();
      },
    };
  },

  constants: {
    I2S_NUM_0: 0,
    I2S_NUM_1: 1,
    I2S_MODE_MASTER: 1,
    I2S_MODE_SLAVE: 2,
    I2S_MODE_TX: 4,
    I2S_MODE_RX: 8,
    I2S_BITS_PER_SAMPLE_8BIT: 1,
    I2S_BITS_PER_SAMPLE_16BIT: 2,
    I2S_BITS_PER_SAMPLE_24BIT: 3,
    I2S_BITS_PER_SAMPLE_32BIT: 4,
    I2S_CHANNEL_FMT_RIGHT_LEFT: 0,
    I2S_CHANNEL_FMT_ONLY_LEFT: 1,
    I2S_CHANNEL_FMT_ONLY_RIGHT: 2,
    I2S_COMM_FORMAT_I2S: 0,
    I2S_COMM_FORMAT_STAND_I2S: 1,
    ESP_INTR_FLAG_LEVEL1: 0,
    I2S_PIN_NO_CHANGE: -1,
  },
  constructor: null,
};
