/**
 * js/libraries/esp_camera.js — ESP32-CAM (OV2640) Camera Library Plugin for ArduSim
 *
 * Supports:
 *   - camera_config_t, esp_camera_init(), esp_camera_deinit()
 *   - esp_camera_fb_get(), esp_camera_fb_return()
 *   - esp_camera_sensor_get() & sensor_t controls (framesize, pixformat, vflip, hmirror, brightness, contrast, special_effect, quality)
 *   - psramFound()
 *   - Live laptop/PC webcam capture via navigator.mediaDevices.getUserMedia()
 *   - Automatic animated synthetic test-pattern fallback when no webcam is available
 */
(function () {
  'use strict';

  const FRAMESIZES = {
    0: { w: 96, h: 96, name: '96x96' },
    1: { w: 160, h: 120, name: 'QQVGA' },
    2: { w: 176, h: 144, name: 'QCIF' },
    3: { w: 240, h: 176, name: 'HQVGA' },
    4: { w: 240, h: 240, name: '240x240' },
    5: { w: 320, h: 240, name: 'QVGA' },
    6: { w: 400, h: 296, name: 'CIF' },
    7: { w: 480, h: 320, name: 'HVGA' },
    8: { w: 640, h: 480, name: 'VGA' },
    9: { w: 800, h: 600, name: 'SVGA' },
    10: { w: 1024, h: 768, name: 'XGA' },
    11: { w: 1280, h: 720, name: 'HD' },
    12: { w: 1280, h: 1024, name: 'SXGA' },
    13: { w: 1600, h: 1200, name: 'UXGA' },
  };

  function decodeBase64ToBytes(b64) {
    try {
      if (typeof atob === 'function') {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
        return out;
      }
      if (typeof globalThis !== 'undefined' && typeof globalThis.Buffer !== 'undefined') {
        return new Uint8Array(globalThis.Buffer.from(b64, 'base64'));
      }
    } catch (_e) { /* ignore */ }
    return new Uint8Array(0);
  }

  function encodeBytesToBase64(bytes) {
    try {
      if (typeof globalThis !== 'undefined' && typeof globalThis.Buffer !== 'undefined') {
        return globalThis.Buffer.from(bytes).toString('base64');
      }
      if (typeof btoa === 'function') {
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(bin);
      }
    } catch (_e) { /* ignore */ }
    return '';
  }

  function makeFallbackJpegBytes(w, h, frameNo) {
    // Minimal valid JPEG SOI + APP0(JFIF) + COM(metadata) + EOI for headless environments
    const comment = `ArduSim-ESP32CAM ${w}x${h} #${frameNo}`;
    const comLen = 2 + comment.length;
    const bytes = new Uint8Array(2 + 18 + 2 + comLen + 2);
    let p = 0;
    bytes[p++] = 0xff; bytes[p++] = 0xd8; // SOI
    bytes[p++] = 0xff; bytes[p++] = 0xe0; // APP0
    bytes[p++] = 0x00; bytes[p++] = 0x10; // length 16
    bytes[p++] = 0x4a; bytes[p++] = 0x46; bytes[p++] = 0x49; bytes[p++] = 0x46; bytes[p++] = 0x00; // JFIF\0
    bytes[p++] = 0x01; bytes[p++] = 0x01; // v1.1
    bytes[p++] = 0x00; bytes[p++] = 0x00; bytes[p++] = 0x01; bytes[p++] = 0x00; bytes[p++] = 0x01;
    bytes[p++] = 0x00; bytes[p++] = 0x00;
    bytes[p++] = 0xff; bytes[p++] = 0xfe; // COM
    bytes[p++] = (comLen >> 8) & 0xff; bytes[p++] = comLen & 0xff;
    for (let i = 0; i < comment.length; i++) bytes[p++] = comment.charCodeAt(i) & 0xff;
    bytes[p++] = 0xff; bytes[p++] = 0xd9; // EOI
    return bytes;
  }

  function makeSvgTestDataUrl(w, h, frameNo, flashOn) {
    const t = (frameNo * 17) % Math.max(40, w - 40);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<rect width="${w}" height="${h}" fill="#0f172a"/>` +
      `<rect x="0" y="0" width="${w / 6}" height="${h * 0.65}" fill="#e2e8f0"/>` +
      `<rect x="${w / 6}" y="0" width="${w / 6}" height="${h * 0.65}" fill="#facc15"/>` +
      `<rect x="${(w * 2) / 6}" y="0" width="${w / 6}" height="${h * 0.65}" fill="#22d3ee"/>` +
      `<rect x="${(w * 3) / 6}" y="0" width="${w / 6}" height="${h * 0.65}" fill="#4ade80"/>` +
      `<rect x="${(w * 4) / 6}" y="0" width="${w / 6}" height="${h * 0.65}" fill="#e879f9"/>` +
      `<rect x="${(w * 5) / 6}" y="0" width="${w / 6}" height="${h * 0.65}" fill="#f87171"/>` +
      `<circle cx="${20 + t}" cy="${Math.round(h * 0.5)}" r="${Math.max(8, Math.round(h * 0.08))}" fill="#38bdf8" stroke="#fff" stroke-width="2"/>` +
      (flashOn ? `<rect width="${w}" height="${h}" fill="#fff" opacity="0.22"/>` : '') +
      `<text x="10" y="${h - 12}" fill="#f8fafc" font-family="monospace" font-size="14">ESP32-CAM TEST ${w}x${h} #${frameNo}</text>` +
      `</svg>`;
    const b64 = encodeBytesToBase64(new TextEncoder().encode(svg));
    return 'data:image/svg+xml;base64,' + b64;
  }

  const EspCamMedia = {
    _stream: null,
    _video: null,
    _canvas: null,
    _previewCanvas: null,
    _mode: 'testcard', // 'webcam' | 'testcard'
    _active: false,
    _frameCounter: 0,
    _lastError: null,
    _warnedFallback: false,
    _boardInst: null,

    _findBoardInst(sim) {
      const canvas = typeof window !== 'undefined' ? window.CircuitCanvas : null;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      if (sim && typeof canvas.getBoardInstByIndex === 'function') {
        const b = canvas.getBoardInstByIndex(sim.boardIndex || 0);
        if (b && b.type === 'esp32_cam') return b;
      }
      return canvas.components.find((c) => c.type === 'esp32_cam') || null;
    },

    _syncBoardState(boardInst) {
      const target = boardInst || this._boardInst || this._findBoardInst();
      if (!target) return;
      this._boardInst = target;
      target.runtimeState = target.runtimeState || {};
      target.runtimeState._camState = {
        active: this._active,
        mode: this._mode,
        previewCanvas: this._previewCanvas,
        lastError: this._lastError,
        frameCount: this._frameCounter,
      };
    },

    async start(requestedSource, boardInst, logFn) {
      const target = boardInst || this._findBoardInst();
      const source = requestedSource || (target && target.props && target.props.cameraSource) || 'auto';
      this._lastError = null;

      if (source === 'testcard') {
        this._stopStreamOnly();
        this._mode = 'testcard';
        this._active = true;
        this._syncBoardState(target);
        if (logFn) logFn('[ESP32-CAM] Using synthetic camera test pattern.\n', 'system');
        return { ok: true, mode: 'testcard' };
      }

      // Reuse live stream if already active
      if (this._stream && this._video) {
        const tracks = typeof this._stream.getVideoTracks === 'function' ? this._stream.getVideoTracks() : [];
        if (tracks.some((t) => t.readyState === 'live')) {
          this._mode = 'webcam';
          this._active = true;
          this._syncBoardState(target);
          return { ok: true, mode: 'webcam' };
        }
      }

      const hasGetUserMedia =
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices &&
        typeof navigator.mediaDevices.getUserMedia === 'function';

      if (!hasGetUserMedia) {
        this._mode = 'testcard';
        this._active = true;
        this._lastError = 'WebRTC getUserMedia unavailable (requires localhost or HTTPS)';
        if (!this._warnedFallback && logFn) {
          this._warnedFallback = true;
          logFn('[ESP32-CAM] Webcam API unavailable; using synthetic test pattern fallback.\n', 'system');
        }
        this._syncBoardState(target);
        return { ok: true, mode: 'testcard', fallback: true };
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        this._stream = stream;
        if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
          const video = document.createElement('video');
          video.autoplay = true;
          video.playsInline = true;
          video.muted = true;
          video.srcObject = stream;
          this._video = video;
          try {
            if (typeof video.play === 'function') {
              await Promise.race([
                video.play(),
                new Promise((r) => setTimeout(r, 1200)),
              ]);
            }
          } catch (_e) { /* play may resolve lazily */ }
        }
        this._mode = 'webcam';
        this._active = true;
        this._warnedFallback = false;
        this._syncBoardState(target);
        if (logFn) logFn('[ESP32-CAM] Live laptop/PC webcam connected.\n', 'system');
        return { ok: true, mode: 'webcam' };
      } catch (err) {
        this._stopStreamOnly();
        this._mode = 'testcard';
        this._active = true;
        this._lastError = (err && (err.message || err.name)) || 'Permission denied or no webcam found';
        if (!this._warnedFallback && logFn) {
          this._warnedFallback = true;
          logFn(`[ESP32-CAM] Webcam fallback (${this._lastError}) — using synthetic test pattern.\n`, 'system');
        }
        this._syncBoardState(target);
        return { ok: true, mode: 'testcard', fallback: true, error: this._lastError };
      }
    },

    _stopStreamOnly() {
      if (this._stream) {
        try {
          const tracks = typeof this._stream.getTracks === 'function' ? this._stream.getTracks() : [];
          for (const t of tracks) {
            try { t.stop(); } catch (_e) { /* ignore */ }
          }
        } catch (_e) { /* ignore */ }
        this._stream = null;
      }
      if (this._video) {
        try { this._video.srcObject = null; } catch (_e) { /* ignore */ }
        this._video = null;
      }
    },

    stop() {
      this._stopStreamOnly();
      this._active = false;
      this._warnedFallback = false;
      this._syncBoardState(this._boardInst);
      if (typeof window !== 'undefined' && window.CircuitCanvas && typeof window.CircuitCanvas.render === 'function') {
        window.CircuitCanvas.render();
      }
    },

    _drawTestPattern(ctx, w, h, frameNo, flashLevel) {
      const barColors = ['#f8fafc', '#facc15', '#22d3ee', '#4ade80', '#e879f9', '#ef4444', '#3b82f6'];
      const bw = w / barColors.length;
      for (let i = 0; i < barColors.length; i++) {
        ctx.fillStyle = barColors[i];
        ctx.fillRect(i * bw, 0, Math.ceil(bw), Math.round(h * 0.62));
      }

      // Dark telemetry lower band
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, Math.round(h * 0.62), w, Math.ceil(h * 0.38));

      // Moving motion-test target
      const phase = frameNo * 0.14;
      const cx = Math.round(w * 0.5 + Math.cos(phase) * (w * 0.32));
      const cy = Math.round(h * 0.34 + Math.sin(phase * 1.3) * (h * 0.16));
      const r = Math.max(10, Math.round(Math.min(w, h) * 0.09));
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3, r * 0.38), 0, Math.PI * 2);
      ctx.fill();

      // Flash LED illumination boost
      if (flashLevel > 0) {
        ctx.fillStyle = `rgba(255, 252, 230, ${0.28 * flashLevel})`;
        ctx.fillRect(0, 0, w, h);
      }

      // Overlay text
      const now = new Date();
      const ts = now.toTimeString().slice(0, 8);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `bold ${Math.max(11, Math.round(h * 0.065))}px monospace`;
      ctx.textAlign = 'left';
      ctx.fillText(`ESP32-CAM OV2640  ${w}x${h}`, 10, Math.round(h * 0.78));
      ctx.fillStyle = '#38bdf8';
      ctx.font = `${Math.max(10, Math.round(h * 0.055))}px monospace`;
      ctx.fillText(`TEST PATTERN  FRAME #${frameNo}  ${ts}`, 10, Math.round(h * 0.90));
    },

    captureFrame(camCfg, sim) {
      this._frameCounter++;
      const frameNo = this._frameCounter;
      const fs = FRAMESIZES[camCfg.framesize] || FRAMESIZES[5]; // default QVGA 320x240
      const w = fs.w;
      const h = fs.h;

      const flashRaw = (sim && sim.pinStates) ? (sim.pinStates['pin_4'] || 0) : 0;
      const flashLevel = flashRaw > 0 ? Math.min(1, Math.max(0.4, flashRaw > 1 ? flashRaw / 255 : 1)) : 0;

      const canUseCanvas = typeof document !== 'undefined' && typeof document.createElement === 'function';
      if (canUseCanvas) {
        if (!this._canvas) this._canvas = document.createElement('canvas');
        const canvas = this._canvas;
        canvas.width = w;
        canvas.height = h;
        const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        if (ctx) {
          ctx.save();
          // Sensor image adjustments via canvas filter
          const b = 100 + (camCfg.brightness || 0) * 20 + Math.round(flashLevel * 25);
          const c = 100 + (camCfg.contrast || 0) * 20;
          const s = camCfg.special_effect === 2 ? 0 : (100 + (camCfg.saturation || 0) * 25);
          const invert = camCfg.special_effect === 1 ? ' invert(1)' : '';
          const sepia = camCfg.special_effect === 6 ? ' sepia(1)' : '';
          ctx.filter = `brightness(${Math.max(20, b)}%) contrast(${Math.max(20, c)}%) saturate(${Math.max(0, s)}%)${invert}${sepia}`;

          if (camCfg.hmirror || camCfg.vflip) {
            ctx.translate(camCfg.hmirror ? w : 0, camCfg.vflip ? h : 0);
            ctx.scale(camCfg.hmirror ? -1 : 1, camCfg.vflip ? -1 : 1);
          }

          const hasLiveVideo =
            this._mode === 'webcam' &&
            this._video &&
            this._video.readyState >= 2 &&
            this._video.videoWidth > 0;

          if (hasLiveVideo) {
            ctx.drawImage(this._video, 0, 0, w, h);
          } else {
            this._drawTestPattern(ctx, w, h, frameNo, flashLevel);
          }
          ctx.restore();

          // Special color tint effects (3=Red, 4=Green, 5=Blue)
          if (camCfg.special_effect >= 3 && camCfg.special_effect <= 5) {
            ctx.fillStyle = camCfg.special_effect === 3
              ? 'rgba(220,38,38,0.28)'
              : camCfg.special_effect === 4
                ? 'rgba(22,163,74,0.28)'
                : 'rgba(37,99,235,0.28)';
            ctx.fillRect(0, 0, w, h);
          }

          // Update compact 64x64 preview canvas for board lens rendering
          if (!this._previewCanvas) this._previewCanvas = document.createElement('canvas');
          this._previewCanvas.width = 64;
          this._previewCanvas.height = 64;
          const pctx = this._previewCanvas.getContext && this._previewCanvas.getContext('2d');
          if (pctx) {
            pctx.drawImage(canvas, 0, 0, 64, 64);
          }

          this._syncBoardState(this._findBoardInst(sim));

          const quality = Math.max(0.15, Math.min(0.95, 1 - (camCfg.quality || 12) / 70));
          let dataUrl = '';
          let bytes = null;
          if (typeof canvas.toDataURL === 'function') {
            dataUrl = canvas.toDataURL('image/jpeg', quality);
            const comma = dataUrl.indexOf(',');
            if (comma !== -1 && dataUrl.startsWith('data:image/jpeg')) {
              bytes = decodeBase64ToBytes(dataUrl.slice(comma + 1));
            }
          }
          if (!bytes || !bytes.length) {
            bytes = makeFallbackJpegBytes(w, h, frameNo);
            dataUrl = makeSvgTestDataUrl(w, h, frameNo, flashLevel > 0);
          }
          bytes._dataUrl = dataUrl;
          bytes._mime = 'image/jpeg';
          return {
            buf: bytes,
            len: bytes.length,
            width: w,
            height: h,
            format: camCfg.pixformat,
            _dataUrl: dataUrl,
          };
        }
      }

      // Headless / Node fallback (e.g. Vitest)
      this._syncBoardState(this._findBoardInst(sim));
      const bytes = makeFallbackJpegBytes(w, h, frameNo);
      const dataUrl = makeSvgTestDataUrl(w, h, frameNo, flashLevel > 0);
      bytes._dataUrl = dataUrl;
      bytes._mime = 'image/jpeg';
      return {
        buf: bytes,
        len: bytes.length,
        width: w,
        height: h,
        format: camCfg.pixformat,
        _dataUrl: dataUrl,
      };
    },

    bytesToDataUrl(bytes, mime) {
      if (!bytes) return '';
      if (bytes._dataUrl) return bytes._dataUrl;
      const b64 = encodeBytesToBase64(bytes);
      return b64 ? `data:${mime || 'image/jpeg'};base64,${b64}` : '';
    },
  };

  if (typeof window !== 'undefined') {
    window.EspCamMedia = EspCamMedia;
  }

  window.ArduinoLibs = window.ArduinoLibs || {};
  window.ArduinoLibs['esp_camera'] = {
    classes: [],
    includes: ['<esp_camera.h>', '"esp_camera.h"', '<img_converters.h>'],
    priority: 30,

    transpile: [
      // Strip C-style camera struct/pointer type declarations
      [/\bcamera_config_t\s+(\w+)\s*;/g, 'var $1 = {};'],
      [/\bcamera_fb_t\s*\*\s*(\w+)\s*=\s*/g, 'var $1 = '],
      [/\bcamera_fb_t\s*\*\s*(\w+)\s*;/g, 'var $1 = null;'],
      [/\bsensor_t\s*\*\s*(\w+)\s*=\s*/g, 'var $1 = '],
      [/\bsensor_t\s*\*\s*(\w+)\s*;/g, 'var $1 = null;'],
      [/\besp_err_t\s+(\w+)\s*=/g, 'let $1 ='],
      [/\besp_err_t\s+(\w+)\s*;/g, 'let $1 = 0;'],
      // Strip C pointer casts commonly used in send_P / Serial / SD calls
      [/\(\s*const\s+char\s*\*\s*\)/g, ''],
      [/\(\s*uint8_t\s*\*\s*\)/g, ''],
      [/\(\s*char\s*\*\s*\)/g, ''],
      // API calls
      [/\besp_camera_init\s*\(/g, 'await _a.espCameraInit('],
      [/\besp_camera_deinit\s*\(/g, '_a.espCameraDeinit('],
      [/\besp_camera_fb_get\s*\(/g, '_a.espCameraFbGet('],
      [/\besp_camera_fb_return\s*\(/g, '_a.espCameraFbReturn('],
      [/\besp_camera_sensor_get\s*\(/g, '_a.espCameraSensorGet('],
      [/(?<!\.)\bpsramFound\s*\(/g, '_a.psramFound('],
    ],

    constants: {
      ESP_OK: 0,
      ESP_FAIL: -1,
      LEDC_CHANNEL_0: 0,
      LEDC_TIMER_0: 0,
      PIXFORMAT_RGB565: 0,
      PIXFORMAT_YUV422: 1,
      PIXFORMAT_GRAYSCALE: 2,
      PIXFORMAT_JPEG: 3,
      PIXFORMAT_RGB888: 4,
      FRAMESIZE_96X96: 0,
      FRAMESIZE_QQVGA: 1,
      FRAMESIZE_QCIF: 2,
      FRAMESIZE_HQVGA: 3,
      FRAMESIZE_240X240: 4,
      FRAMESIZE_QVGA: 5,
      FRAMESIZE_CIF: 6,
      FRAMESIZE_HVGA: 7,
      FRAMESIZE_VGA: 8,
      FRAMESIZE_SVGA: 9,
      FRAMESIZE_XGA: 10,
      FRAMESIZE_HD: 11,
      FRAMESIZE_SXGA: 12,
      FRAMESIZE_UXGA: 13,
      CAMERA_GRAB_WHEN_EMPTY: 0,
      CAMERA_GRAB_LATEST: 1,
      // AI-Thinker ESP32-CAM pin constants (usable directly or overridden via #define)
      PWDN_GPIO_NUM: 32,
      RESET_GPIO_NUM: -1,
      XCLK_GPIO_NUM: 0,
      SIOD_GPIO_NUM: 26,
      SIOC_GPIO_NUM: 27,
      Y9_GPIO_NUM: 35,
      Y8_GPIO_NUM: 34,
      Y7_GPIO_NUM: 39,
      Y6_GPIO_NUM: 36,
      Y5_GPIO_NUM: 21,
      Y4_GPIO_NUM: 19,
      Y3_GPIO_NUM: 18,
      Y2_GPIO_NUM: 5,
      VSYNC_GPIO_NUM: 25,
      HREF_GPIO_NUM: 23,
      PCLK_GPIO_NUM: 22,
    },

    constructor: null,

    runtime: function (self) {
      function ensureCamState() {
        if (!self._cam) {
          self._cam = {
            initialized: false,
            framesize: 5, // QVGA
            pixformat: 3, // JPEG
            quality: 12,
            brightness: 0,
            contrast: 0,
            saturation: 0,
            special_effect: 0,
            hmirror: 0,
            vflip: 0,
            xclk_freq_hz: 20000000,
          };
        }
        return self._cam;
      }

      function makeSensorObj() {
        const cam = ensureCamState();
        return {
          status: cam,
          set_framesize: function (_s, v) { cam.framesize = Number(v) || 0; return 0; },
          set_pixformat: function (_s, v) { cam.pixformat = Number(v) || 0; return 0; },
          set_quality: function (_s, v) { cam.quality = Math.max(0, Math.min(63, Number(v) || 12)); return 0; },
          set_brightness: function (_s, v) { cam.brightness = Math.max(-2, Math.min(2, Number(v) || 0)); return 0; },
          set_contrast: function (_s, v) { cam.contrast = Math.max(-2, Math.min(2, Number(v) || 0)); return 0; },
          set_saturation: function (_s, v) { cam.saturation = Math.max(-2, Math.min(2, Number(v) || 0)); return 0; },
          set_special_effect: function (_s, v) { cam.special_effect = Math.max(0, Math.min(6, Number(v) || 0)); return 0; },
          set_hmirror: function (_s, v) { cam.hmirror = v ? 1 : 0; return 0; },
          set_vflip: function (_s, v) { cam.vflip = v ? 1 : 0; return 0; },
          set_whitebal: function () { return 0; },
          set_gain_ctrl: function () { return 0; },
          set_exposure_ctrl: function () { return 0; },
          set_aec2: function () { return 0; },
          set_awb_gain: function () { return 0; },
          set_wb_mode: function () { return 0; },
        };
      }

      return {
        espCameraInit: async function (config) {
          const cam = ensureCamState();
          if (config && typeof config === 'object') {
            if (config.frame_size !== undefined) cam.framesize = Number(config.frame_size);
            if (config.pixel_format !== undefined) cam.pixformat = Number(config.pixel_format);
            if (config.jpeg_quality !== undefined) cam.quality = Number(config.jpeg_quality);
            if (config.xclk_freq_hz !== undefined) cam.xclk_freq_hz = Number(config.xclk_freq_hz);
          }
          const boardInst = EspCamMedia._findBoardInst(self);
          const source = boardInst && boardInst.props ? boardInst.props.cameraSource : 'auto';
          const logFn = self._serialLog ? self._serialLog.bind(self) : null;
          await EspCamMedia.start(source, boardInst, logFn);
          cam.initialized = true;
          const fs = FRAMESIZES[cam.framesize] || FRAMESIZES[5];
          if (self._serialLog) {
            self._serialLog(`[ESP32-CAM] OV2640 initialized (${fs.w}x${fs.h}, source: ${EspCamMedia._mode})\n`, 'system');
          }
          if (typeof window !== 'undefined' && window.CircuitCanvas && typeof window.CircuitCanvas.render === 'function') {
            window.CircuitCanvas.render();
          }
          return 0; // ESP_OK
        },

        espCameraDeinit: function () {
          const cam = ensureCamState();
          cam.initialized = false;
          EspCamMedia.stop();
          return 0;
        },

        espCameraFbGet: function () {
          const cam = ensureCamState();
          if (!cam.initialized) {
            if (self._serialLog) {
              self._serialLog('[ESP32-CAM] esp_camera_fb_get() called before esp_camera_init()\n', 'system');
            }
            return null;
          }
          const fb = EspCamMedia.captureFrame(cam, self);
          if (typeof window !== 'undefined' && window.CircuitCanvas && typeof window.CircuitCanvas.render === 'function') {
            window.CircuitCanvas.render();
          }
          return fb;
        },

        espCameraFbReturn: function (_fb) {
          // No-op in JS GC environment
        },

        espCameraSensorGet: function () {
          return makeSensorObj();
        },

        psramFound: function () {
          return self.board === 'esp32_cam' || self.board === 'esp32_s3';
        },
      };
    },
  };
})();
