// js/libraries/adafruit_ssd1306.js — Adafruit_SSD1306 128×64 OLED I2C plugin
//
// Strategy: Only transpile SSD1306-SPECIFIC methods (.clearDisplay, .display, etc.)
// that have no overlap with LCD/GFX. All inherited Adafruit_GFX methods (.print,
// .setCursor, .drawPixel, etc.) are implemented as real JS methods on the object
// returned by the constructor. This avoids the transpiler hijacking lcd.print() etc.
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['Adafruit_SSD1306'] = {
  priority: 50,
  classes: ['Adafruit_SSD1306'],
  includes: ['<Adafruit_SSD1306.h>'],

  // SSD1306-SPECIFIC + shared Adafruit_GFX methods (must run BEFORE GFX plugin at priority 99)
  transpile: [
    // SSD1306-specific
    [/(\w+)\.clearDisplay\s*\(\s*\)/g, function (m, v) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledClearDisplay(' + v + ')'; }],
    [/(\w+)\.display\s*\(\s*\)/g, function (m, v) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledFlush(' + v + ')'; }],
    [/(\w+)\.invertDisplay\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledInvertDisplay(' + v + ', ' + a + ')'; }],
    [/(\w+)\.dim\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledDim(' + v + ', ' + a + ')'; }],
    [/(\w+)\.setContrast\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledSetContrast(' + v + ', ' + a + ')'; }],
    // Shared Adafruit_GFX methods (with proper variable capture to prevent GFX plugin mangling)
    [/(\w+)\.setTextColor\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledSetTextColor(' + v + ', ' + a + ')'; }],
    [/(\w+)\.setTextSize\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledSetTextSize(' + v + ', ' + a + ')'; }],
    [/(\w+)\.setTextWrap\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledSetTextWrap(' + v + ', ' + a + ')'; }],
    [/(\w+)\.setCursor\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledSetCursor(' + v + ', ' + a + ')'; }],
    [/(\w+)\.setRotation\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledSetRotation(' + v + ', ' + a + ')'; }],
    [/(\w+)\.print\s*\(\s*([^,)]+?)\s*,\s*BIN\s*\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledPrintBin(' + v + ', ' + a + ')'; }],
    [/(\w+)\.println\s*\(\s*([^,)]+?)\s*,\s*BIN\s*\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledPrintlnBin(' + v + ', ' + a + ')'; }],
    [/(\w+)\.print\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledPrint(' + v + ', ' + a + ')'; }],
    [/(\w+)\.println\s*\(([^)]*)\)/g, function (m, v, a) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '_a.oledPrintln(' + v + ', ' + a + ')'; }],
    [/(\w+)\.getTextBounds\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*&\s*(\w+)\s*,\s*&\s*(\w+)\s*,\s*&\s*(\w+)\s*,\s*&\s*(\w+)\s*\)/g, function (m, v, s, x, y, x1, y1, w, h) { if (/^(Serial|Wire|SPI|EEPROM|WiFi|client|http|stream|server|SoftwareSerial|Serial2|Serial1)$/i.test(v)) return m; return '((__tb) => { ' + x1 + ' = __tb.x1; ' + y1 + ' = __tb.y1; ' + w + ' = __tb.w; ' + h + ' = __tb.h; })(' + v + '.getTextBounds(' + s + ', ' + x + ', ' + y + '))'; }],
  ],

  constants: {
    SSD1306_SWITCHCAPVCC: 0x01,
    SSD1306_EXTERNALVCC: 0x02,
    SSD1306_I2C_ADDRESS: 0x3C,
    SSD1306_WHITE: 1,
    SSD1306_BLACK: 0,
    SSD1306_SETCONTRAST: 0x81,
    SSD1306_SETVCOMDETECT: 0xDB,
  },

  constructor: function (width, height, wire, reset) {
    // Per-instance self lookup using WeakMap (supports multiple simulators)
    if (!window.ArduinoLibs['Adafruit_SSD1306']._selfMap) {
      window.ArduinoLibs['Adafruit_SSD1306']._selfMap = new WeakMap();
    }
    var _selfMap = window.ArduinoLibs['Adafruit_SSD1306']._selfMap;
    function getSelf() {
      // Try all known simulators
      if (window.App && window.App.sim && _selfMap.has(window.App.sim)) return _selfMap.get(window.App.sim);
      if (window.App && window.App.sim2 && _selfMap.has(window.App.sim2)) return _selfMap.get(window.App.sim2);
      return null;
    }

    var _addr = 0x3C;
    var _cursorX = 0, _cursorY = 0;
    var _textSize = 1, _textColor = 1, _textBg = undefined, _textWrap = true;
    var _rotation = 0;
    var _w = width || 128;
    var _h = height || 64;

    function _toText(msg, fmt) {
      if (msg === undefined || msg === null) return '';
      if (Array.isArray(msg)) {
        if (msg.toString !== Array.prototype.toString) return String(msg);
        var out = '';
        for (var i = 0; i < msg.length; i++) {
          var c = msg[i];
          if (c === 0 || c === '\0' || c === undefined || c === null) break;
          out += typeof c === 'number' ? String.fromCharCode(c & 0xff) : String(c);
        }
        return out;
      }
      if (typeof msg === 'number' && fmt !== undefined) {
        var f = Number(fmt);
        if (f === 16) return Math.trunc(msg).toString(16).toUpperCase();
        if (f === 8) return Math.trunc(msg).toString(8);
        if (f === 10) return String(Math.trunc(msg));
        if (f >= 0 && f <= 6 && Number.isFinite(msg)) return msg.toFixed(f);
      }
      return String(msg);
    }

    function emit(data) {
      var s = getSelf();
      if (s) s._emitEvent('oled_draw', data);
    }

    function _dispWidth() {
      return (_rotation & 1) ? _h : _w;
    }

    function _writeText(text, isPrintln) {
      var dispW = _dispWidth();
      var charW = 6 * _textSize;
      var charH = 8 * _textSize;
      var seg = '';
      var segX = _cursorX;
      var segY = _cursorY;

      function flushSeg() {
        if (seg.length > 0) {
          var evt = { op: 'print', text: seg, cursor: { col: segX, row: segY }, size: _textSize, color: _textColor, addr: _addr };
          if (_textBg !== undefined) evt.bg = _textBg;
          emit(evt);
          seg = '';
        }
      }

      for (var i = 0; i < text.length; i++) {
        var ch = text[i];
        if (ch === '\r') continue;
        if (ch === '\n') {
          flushSeg();
          _cursorX = 0;
          _cursorY += charH;
          segX = _cursorX;
          segY = _cursorY;
          continue;
        }
        if (_textWrap && _cursorX > 0 && (_cursorX + charW > dispW)) {
          flushSeg();
          _cursorX = 0;
          _cursorY += charH;
          segX = _cursorX;
          segY = _cursorY;
        }
        if (seg.length === 0) {
          segX = _cursorX;
          segY = _cursorY;
        }
        seg += ch;
        _cursorX += charW;
      }
      flushSeg();

      if (isPrintln) {
        _cursorX = 0;
        _cursorY += charH;
      }
    }

    return {
      __oled: true,
      addr: _addr,
      _w: _w,
      _h: _h,
      wire: wire,
      reset: reset,

      // --- Adafruit_GFX inherited methods (no transpile needed) ---

      begin: function (mode, addr) {
        if (addr !== undefined) _addr = Number(addr) || 0x3C;
        this.addr = _addr;
        var s = getSelf();
        if (s) s._emitEvent('oled_power', { addr: _addr });
        return true; // success (matches Adafruit_SSD1306::begin)
      },

      print: function (msg, fmt) {
        _writeText(_toText(msg, fmt), false);
      },

      println: function (msg, fmt) {
        _writeText(_toText(msg, fmt), true);
      },

      write: function (c) {
        var text = typeof c === 'number' ? String.fromCharCode(c & 0xff) : _toText(c);
        _writeText(text, false);
        return text.length;
      },

      printf: function (fmt) {
        var args = Array.prototype.slice.call(arguments, 1);
        var i = 0;
        var text = _toText(fmt).replace(/%([-+# 0]*)(\d*)(?:\.(\d+))?([dusfxXeEgGoc%])/g, function (_, flags, width, prec, spec) {
          if (spec === '%') return '%';
          var v = args[i++];
          if (v === undefined) return '';
          var decimals = prec !== undefined ? Number(prec) : (spec === 'f' ? 6 : undefined);
          var result;
          switch (spec) {
            case 'd': case 'u': result = String(Math.trunc(Number(v))); break;
            case 's': result = _toText(v); break;
            case 'f': result = Number(v).toFixed(decimals); break;
            case 'x': result = Math.round(Number(v)).toString(16); break;
            case 'X': result = Math.round(Number(v)).toString(16).toUpperCase(); break;
            case 'e': result = Number(v).toExponential(); break;
            case 'E': result = Number(v).toExponential().toUpperCase(); break;
            case 'g': result = String(Number(v)); break;
            case 'G': result = String(Number(v)).toUpperCase(); break;
            case 'o': result = Math.round(Number(v)).toString(8); break;
            case 'c': result = String.fromCharCode(v); break;
            default: result = _toText(v);
          }
          if (width) {
            var padChar = flags.indexOf('0') !== -1 ? '0' : ' ';
            while (result.length < Number(width)) {
              result = flags.indexOf('-') !== -1 ? result + padChar : padChar + result;
            }
          }
          return result;
        });
        this.print(text);
        return text.length;
      },

      getTextBounds: function (str, x, y) {
        var text = _toText(str);
        var dispW = _dispWidth();
        var charW = 6 * _textSize;
        var charH = 8 * _textSize;
        var startX = Number(x) || 0;
        var startY = Number(y) || 0;
        var cx = startX, cy = startY;
        var minX = startX, minY = startY, maxX = startX, maxY = startY;
        var hasChar = false;
        for (var i = 0; i < text.length; i++) {
          var ch = text[i];
          if (ch === '\r') continue;
          if (ch === '\n') {
            cx = startX;
            cy += charH;
            continue;
          }
          if (_textWrap && cx > 0 && (cx + charW > dispW)) {
            cx = 0;
            cy += charH;
          }
          if (!hasChar) {
            minX = cx; minY = cy;
            maxX = cx + charW; maxY = cy + charH;
            hasChar = true;
          } else {
            if (cx < minX) minX = cx;
            if (cy < minY) minY = cy;
            if (cx + charW > maxX) maxX = cx + charW;
            if (cy + charH > maxY) maxY = cy + charH;
          }
          cx += charW;
        }
        return {
          x1: minX,
          y1: minY,
          w: hasChar ? (maxX - minX) : 0,
          h: hasChar ? (maxY - minY) : 0,
        };
      },

      setCursor: function (x, y) { _cursorX = Number(x) || 0; _cursorY = Number(y) || 0; },
      setTextColor: function (fg, bg) {
        _textColor = fg !== undefined ? (Number(fg) ? 1 : 0) : 1;
        _textBg = bg !== undefined ? (Number(bg) ? 1 : 0) : undefined;
      },
      setTextSize: function (s) { _textSize = Math.max(1, Math.round(Number(s) || 1)); },
      setTextWrap: function (w) { _textWrap = !!w; },
      setRotation: function (r) { _rotation = (Number(r) || 0) & 3; },
      cp437: function () {},

      drawPixel: function (x, y, color) { emit({ op: 'pixel', x: Number(x) || 0, y: Number(y) || 0, color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      drawLine: function (x0, y0, x1, y1, color) { emit({ op: 'line', x0: Number(x0), y0: Number(y0), x1: Number(x1), y1: Number(y1), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      drawFastHLine: function (x, y, w, color) { emit({ op: 'line', x0: Number(x), y0: Number(y), x1: (Number(x) || 0) + (Number(w) || 0) - 1, y1: Number(y), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      drawFastVLine: function (x, y, h, color) { emit({ op: 'line', x0: Number(x), y0: Number(y), x1: Number(x), y1: (Number(y) || 0) + (Number(h) || 0) - 1, color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      drawRect: function (x, y, w, h, color) { emit({ op: 'rect', x: Number(x), y: Number(y), w: Number(w), h: Number(h), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      fillRect: function (x, y, w, h, color) { emit({ op: 'fillRect', x: Number(x), y: Number(y), w: Number(w), h: Number(h), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      fillScreen: function (color) { emit({ op: 'fillScreen', color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      drawCircle: function (cx, cy, r, color) { emit({ op: 'circle', x: Number(cx), y: Number(cy), r: Number(r), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      fillCircle: function (cx, cy, r, color) { emit({ op: 'fillCircle', x: Number(cx), y: Number(cy), r: Number(r), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      drawTriangle: function (x0, y0, x1, y1, x2, y2, color) { emit({ op: 'triangle', x0: Number(x0), y0: Number(y0), x1: Number(x1), y1: Number(y1), x2: Number(x2), y2: Number(y2), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      fillTriangle: function (x0, y0, x1, y1, x2, y2, color) { emit({ op: 'fillTriangle', x0: Number(x0), y0: Number(y0), x1: Number(x1), y1: Number(y1), x2: Number(x2), y2: Number(y2), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      drawRoundRect: function (x, y, w, h, r, color) { emit({ op: 'roundRect', x: Number(x), y: Number(y), w: Number(w), h: Number(h), r: Number(r), color: color !== undefined ? Number(color) : 1, addr: _addr }); },
      fillRoundRect: function (x, y, w, h, r, color) { emit({ op: 'fillRoundRect', x: Number(x), y: Number(y), w: Number(w), h: Number(h), r: Number(r), color: color !== undefined ? Number(color) : 1, addr: _addr }); },

      width: function () { return (_rotation & 1) ? _h : _w; },
      height: function () { return (_rotation & 1) ? _w : _h; },
      getRotation: function () { return _rotation; },
    };
  },

  runtime: function (self) {
    // Per-instance self storage via WeakMap
    if (!window.ArduinoLibs['Adafruit_SSD1306']._selfMap) {
      window.ArduinoLibs['Adafruit_SSD1306']._selfMap = new WeakMap();
    }
    window.ArduinoLibs['Adafruit_SSD1306']._selfMap.set(self, self);

    return {
      oledClearDisplay: function (v) {
        self._emitEvent('oled_draw', { op: 'clear', addr: v.addr || 0x3C });
      },
      oledFlush: function (v) {
        // Framebuffer updates are immediate in the simulator — no-op
      },
      oledInvertDisplay: function (v, flag) {
        self._emitEvent('oled_draw', { op: 'invert', invert: !!flag, addr: v.addr || 0x3C });
      },
      oledDim: function (v, flag) {
        self._emitEvent('oled_draw', { op: 'dim', dimmed: !!flag, addr: v.addr || 0x3C });
      },
      oledSetContrast: function (v, val) {
        self._emitEvent('oled_draw', { op: 'contrast', contrast: Number(val) || 0, addr: v.addr || 0x3C });
      },
      // Shared Adafruit_GFX methods — delegate to constructor's real methods
      oledSetTextColor: function (v, fg, bg) { if (v && v.setTextColor) v.setTextColor(fg, bg); },
      oledSetTextSize: function (v, s) { if (v && v.setTextSize) v.setTextSize(s); },
      oledSetTextWrap: function (v, w) { if (v && v.setTextWrap) v.setTextWrap(w); },
      oledSetCursor: function (v, x, y) { if (v && v.setCursor) v.setCursor(x, y); },
      oledSetRotation: function (v, r) { if (v && v.setRotation) v.setRotation(r); },
      oledPrint: function (v, msg, fmt) { if (v && v.print) v.print(msg, fmt); },
      oledPrintln: function (v, msg, fmt) { if (v && v.println) v.println(msg, fmt); },
      oledPrintBin: function (v, msg) { if (v && v.print) v.print(Math.trunc(Number(msg) || 0).toString(2)); },
      oledPrintlnBin: function (v, msg) { if (v && v.println) v.println(Math.trunc(Number(msg) || 0).toString(2)); },
    };
  },
};
