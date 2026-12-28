/**
 * HTTPClient Library Plugin for ArduSim (ESP32)
 *
 * Implements the Arduino ESP32 HTTPClient API:
 *   - begin(url), begin(url, caCert), begin(client, url), begin(host, port, uri, https)
 *   - addHeader(name, value, first, replace)
 *   - setTimeout(ms), setConnectTimeout(ms), setAuthorization(user, pass) / setAuthorization(auth)
 *   - setUserAgent(ua), setFollowRedirects(follow), setRedirectLimit(limit), useHTTP10(use), setReuse(reuse)
 *   - collectHeaders(keys, count), header(nameOrIdx), headerName(idx), headers(), hasHeader(name)
 *   - GET(), POST(payload, size), PUT(payload, size), PATCH(payload, size), DELETE(payload, size),
 *     HEAD(), OPTIONS(), sendRequest(method, payload, size)
 *   - getString(), getSize(), getStreamPtr(), getStream(), connected(), end()
 *   - HTTPClient::errorToString(error)
 *   - Live HTTP/HTTPS requests via fetch() with AbortController timeout and Protocol Sniffer logging
 *   - Synthetic PCM audio stream fallback for I2S online/local radio streams
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['HTTPClient'] = {
  classes: ['HTTPClient'],
  includes: ['<HTTPClient.h>'],
  constructor: null,

  transpile: [
    [/\bHTTPClient::errorToString\s*\(/g, 'HTTPClient.errorToString('],
    [
      /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b([a-zA-Z_]\w*)\.(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|sendRequest)\s*\(/g,
      function(m, skip, obj, method, offset, full) {
        if (skip) return skip;
        var before = full.slice(0, offset);
        if (/\bawait\s+$/.test(before)) return m;
        return 'await ' + obj + '.' + method + '(';
      },
    ],
  ],

  constants: {
    HTTP_CODE_CONTINUE: 100,
    HTTP_CODE_SWITCHING_PROTOCOLS: 101,
    HTTP_CODE_PROCESSING: 102,
    HTTP_CODE_OK: 200,
    HTTP_CODE_CREATED: 201,
    HTTP_CODE_ACCEPTED: 202,
    HTTP_CODE_NON_AUTHORITATIVE_INFORMATION: 203,
    HTTP_CODE_NO_CONTENT: 204,
    HTTP_CODE_RESET_CONTENT: 205,
    HTTP_CODE_PARTIAL_CONTENT: 206,
    HTTP_CODE_MULTIPLE_CHOICES: 300,
    HTTP_CODE_MOVED_PERMANENTLY: 301,
    HTTP_CODE_FOUND: 302,
    HTTP_CODE_SEE_OTHER: 303,
    HTTP_CODE_NOT_MODIFIED: 304,
    HTTP_CODE_USE_PROXY: 305,
    HTTP_CODE_TEMPORARY_REDIRECT: 307,
    HTTP_CODE_PERMANENT_REDIRECT: 308,
    HTTP_CODE_BAD_REQUEST: 400,
    HTTP_CODE_UNAUTHORIZED: 401,
    HTTP_CODE_PAYMENT_REQUIRED: 402,
    HTTP_CODE_FORBIDDEN: 403,
    HTTP_CODE_NOT_FOUND: 404,
    HTTP_CODE_METHOD_NOT_ALLOWED: 405,
    HTTP_CODE_NOT_ACCEPTABLE: 406,
    HTTP_CODE_PROXY_AUTHENTICATION_REQUIRED: 407,
    HTTP_CODE_REQUEST_TIMEOUT: 408,
    HTTP_CODE_CONFLICT: 409,
    HTTP_CODE_GONE: 410,
    HTTP_CODE_LENGTH_REQUIRED: 411,
    HTTP_CODE_PRECONDITION_FAILED: 412,
    HTTP_CODE_PAYLOAD_TOO_LARGE: 413,
    HTTP_CODE_URI_TOO_LONG: 414,
    HTTP_CODE_UNSUPPORTED_MEDIA_TYPE: 415,
    HTTP_CODE_RANGE_NOT_SATISFIABLE: 416,
    HTTP_CODE_EXPECTATION_FAILED: 417,
    HTTP_CODE_TOO_MANY_REQUESTS: 429,
    HTTP_CODE_INTERNAL_SERVER_ERROR: 500,
    HTTP_CODE_NOT_IMPLEMENTED: 501,
    HTTP_CODE_BAD_GATEWAY: 502,
    HTTP_CODE_SERVICE_UNAVAILABLE: 503,
    HTTP_CODE_GATEWAY_TIMEOUT: 504,
    HTTP_CODE_HTTP_VERSION_NOT_SUPPORTED: 505,

    HTTPC_ERROR_CONNECTION_REFUSED: -1,
    HTTPC_ERROR_SEND_HEADER_FAILED: -2,
    HTTPC_ERROR_SEND_PAYLOAD_FAILED: -3,
    HTTPC_ERROR_NOT_CONNECTED: -4,
    HTTPC_ERROR_CONNECTION_LOST: -5,
    HTTPC_ERROR_NO_STREAM: -6,
    HTTPC_ERROR_NO_HTTP_SERVER: -7,
    HTTPC_ERROR_TOO_LESS_RAM: -8,
    HTTPC_ERROR_ENCODING: -9,
    HTTPC_ERROR_STREAM_WRITE: -10,
    HTTPC_ERROR_READ_TIMEOUT: -11,

    HTTPC_DISABLE_FOLLOW_REDIRECTS: 0,
    HTTPC_STRICT_FOLLOW_REDIRECTS: 1,
    HTTPC_FORCE_FOLLOW_REDIRECTS: 2,
  },

  runtime: function(self) {
    var _cachedSyntheticAudio = null;
    function _buildSyntheticAudioStream() {
      if (_cachedSyntheticAudio) return _cachedSyntheticAudio;
      var sr = 44100, unitDur = 1, dur = 10, channels = 2, bps = 2;
      var unitFrames = sr * unitDur;
      var unitSamples = unitFrames * channels;
      var unitBytes = new Uint8Array(unitSamples * bps);
      var view = new Int16Array(unitBytes.buffer);
      for (var i = 0; i < unitSamples; i += 2) {
        var t = (i / 2) / sr;
        var s = 0;
        s += 6000 * Math.sin(2 * Math.PI * 262 * t);
        s += 4000 * Math.sin(2 * Math.PI * 330 * t);
        s += 3000 * Math.sin(2 * Math.PI * 392 * t);
        s += 2000 * Math.sin(2 * Math.PI * 523 * t);
        s += 1500 * Math.sin(2 * Math.PI * 659 * t);
        s *= 1 + 0.03 * Math.sin(2 * Math.PI * 5 * t);
        s = Math.round(Math.max(-32000, Math.min(32000, s)));
        view[i] = s;
        view[i + 1] = s;
      }
      var full = new Uint8Array(unitBytes.length * dur);
      for (var rep = 0; rep < dur; rep++) {
        full.set(unitBytes, rep * unitBytes.length);
      }
      _cachedSyntheticAudio = full;
      return full;
    }

    function _isLocalOrTemplateHost(url) {
      if (!url) return true;
      if (/\{SERVER_IP\}/i.test(url)) return true;
      try {
        var h = new URL(url).hostname.toLowerCase();
        if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h.endsWith('.local')) return true;
        if (/^(?:192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(h)) return true;
      } catch (e) { }
      return false;
    }

    function _isLikelyAudioStreamUrl(url) {
      if (!url) return false;
      if (/\{SERVER_IP\}/i.test(url)) return true;
      if (/\.(mp3|aac|ogg|wav|flac|m3u8?|pls)(\?|$)/i.test(url)) return true;
      if (/\/(stream|station\d*|radio)(\b|\/|\?|$)/i.test(url)) return true;
      if (/^https?:\/\/[^/]*(?:zeno\.fm|streamerr\.co|azuracast|icecast|shoutcast|radiobollyfm)/i.test(url)) return true;
      return false;
    }

    function _encodeUtf8(str) {
      if (!str) return new Uint8Array(0);
      if (typeof TextEncoder === 'function') {
        return new TextEncoder().encode(str);
      }
      var arr = new Uint8Array(str.length);
      for (var i = 0; i < str.length; i++) {
        arr[i] = str.charCodeAt(i) & 0xFF;
      }
      return arr;
    }

    function _normalizePayload(payload, size) {
      if (payload === undefined || payload === null) return undefined;
      if (typeof payload === 'string') {
        return size !== undefined ? payload.slice(0, Number(size)) : payload;
      }
      if (payload instanceof Uint8Array) {
        return size !== undefined ? payload.subarray(0, Number(size)) : payload;
      }
      if (Array.isArray(payload)) {
        var len = size !== undefined ? Math.min(Number(size), payload.length) : payload.length;
        if (len > 0 && typeof payload[0] === 'number') {
          var bytes = new Uint8Array(len);
          for (var i = 0; i < len; i++) bytes[i] = payload[i] & 0xFF;
          return bytes;
        }
        return payload.slice(0, len).join('');
      }
      var str = String(payload);
      return size !== undefined ? str.slice(0, Number(size)) : str;
    }

    function _extractHost(url) {
      try {
        return new URL(url).host || url;
      } catch {
        return String(url || 'remote');
      }
    }

    function _extractPath(url) {
      try {
        var u = new URL(url);
        return (u.pathname || '/') + (u.search || '');
      } catch {
        return String(url || '/');
      }
    }

    function _logHttpPacket(method, url, statusCode, len, ok) {
      if (typeof window !== 'undefined' && window.NetworkPacketBus && typeof window.NetworkPacketBus.logPacket === 'function') {
        var localIp = self._wifiClientIP ||
          (self._ethernet && self._ethernet.ip ? self._ethernet.ip.toString() : null) ||
          '192.168.4.105';
        window.NetworkPacketBus.logPacket({
          protocol: 'http',
          from: localIp,
          to: _extractHost(url),
          fromBoard: self.boardIndex || 0,
          toBoard: 0xFF,
          payload: method + ' ' + _extractPath(url) + ' -> ' + statusCode,
          len: len || 0,
          status: ok ? 'OK' : 'FAIL',
          meta: { method: method, url: url, code: statusCode },
        });
      }
    }

    function _findLocalBoardEthernetInst() {
      var canvas = (typeof window !== 'undefined') ? window.CircuitCanvas : null;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      var myBoard = (typeof canvas.getBoardInstByIndex === 'function')
        ? canvas.getBoardInstByIndex(self.boardIndex || 0)
        : (typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
      if (myBoard && (myBoard.type === 'stm32f746_disco' || myBoard.type === 'teensy41')) return myBoard;
      return canvas.components.find(function(c) { return c && c.type === 'w5500_module'; }) || null;
    }

    function _uint8ToBase64(bytes) {
      var bin = '';
      for (var i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      return _base64Encode(bin);
    }

    function _applyHttpResponse(client, method, url, statusCode, respHeaders, text, viaProxy) {
      client._responseHeaders = respHeaders;
      client._statusCode = Number(statusCode) || 200;

      var ctype = client.header('content-type');
      if (method === 'GET' && /^(?:audio|video)\//i.test(ctype)) {
        if (/^https?:\/\//i.test(url) && !_isLocalOrTemplateHost(url)) {
          self._radioPendingUrl = url;
          if (typeof self._clearRadioStopTimer === 'function') self._clearRadioStopTimer();
        }
        client._stream = _buildSyntheticAudioStream();
        client._streamPos = 0;
        client._contentLength = client._stream.length;
        client._connected = true;
        _logHttpPacket(method, url, client._statusCode, client._stream.length, client._statusCode < 400);
        return client._statusCode;
      }

      var bodyText = String(text || '');
      client._responseBody = bodyText;
      var clHeader = parseInt(client.header('content-length'), 10);
      client._contentLength = Number.isFinite(clHeader) ? clHeader : bodyText.length;
      client._stream = _encodeUtf8(bodyText);
      client._streamPos = 0;
      client._connected = true;

      var suffix = viaProxy ? ' (via proxy)' : '';
      self._serialLog('[HTTP] ' + method + ' ' + url + ' -> ' + client._statusCode + ' (' + bodyText.length + ' bytes)' + suffix + '\n', 'system');
      _logHttpPacket(method, url, client._statusCode, bodyText.length, client._statusCode >= 200 && client._statusCode < 400);
      return client._statusCode;
    }

    function _base64Encode(str) {
      if (typeof btoa === 'function') return btoa(str);
      var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
      var out = '';
      for (var i = 0; i < str.length; i += 3) {
        var a = str.charCodeAt(i) & 0xFF;
        var b = i + 1 < str.length ? (str.charCodeAt(i + 1) & 0xFF) : 0;
        var c = i + 2 < str.length ? (str.charCodeAt(i + 2) & 0xFF) : 0;
        var n = (a << 16) | (b << 8) | c;
        out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63];
        out += (i + 1 < str.length) ? chars[(n >> 6) & 63] : '=';
        out += (i + 2 < str.length) ? chars[n & 63] : '=';
      }
      return out;
    }

    function _errorToString(error) {
      switch (Number(error)) {
        case -1: return 'connection refused';
        case -2: return 'send header failed';
        case -3: return 'send payload failed';
        case -4: return 'not connected';
        case -5: return 'connection lost';
        case -6: return 'no stream';
        case -7: return 'no HTTP server';
        case -8: return 'too less RAM';
        case -9: return 'encoding';
        case -10: return 'stream write';
        case -11: return 'read timeout';
        default: return error > 0 ? ('HTTP ' + error) : 'unknown error';
      }
    }

    function HTTPClient() {
      if (!(this instanceof HTTPClient)) {
        return new HTTPClient();
      }
      this.__http = true;
      this._url = '';
      this._timeout = 5000;
      this._connectTimeout = 5000;
      this._headers = {};
      this._responseHeaders = [];
      this._collectHeaderKeys = [];
      this._responseBody = '';
      this._statusCode = 0;
      this._contentLength = -1;
      this._stream = null;
      this._streamPos = 0;
      this._connected = false;
      this._followRedirects = 1;
      this._redirectLimit = 10;
      this._useHTTP10 = false;
      this._reuse = true;
      this._userAgent = 'ESP32HTTPClient';
    }

    HTTPClient.errorToString = _errorToString;
    HTTPClient.prototype.errorToString = _errorToString;

    HTTPClient.prototype._resetResponse = function() {
      this._responseHeaders = [];
      this._responseBody = '';
      this._statusCode = 0;
      this._contentLength = -1;
      this._stream = null;
      this._streamPos = 0;
      this._connected = false;
    };

    HTTPClient.prototype.begin = function(arg1, arg2, arg3, arg4, arg5) {
      this._headers = {};
      this._resetResponse();

      var url = '';
      // begin(WiFiClient &client, ...)
      if (arg1 && typeof arg1 === 'object' && arg1.__wifiClient) {
        if (typeof arg3 === 'number') {
          var cHost = String(arg2 || '');
          var cPort = Number(arg3) || 80;
          var cUri = String(arg4 || '/');
          if (cUri[0] !== '/') cUri = '/' + cUri;
          var cHttps = Boolean(arg5) || cPort === 443;
          url = (cHttps ? 'https://' : 'http://') + cHost + ':' + cPort + cUri;
        } else {
          url = String(arg2 || '');
        }
      } else if (typeof arg2 === 'number') {
        // begin(host, port, uri, https)
        var host = String(arg1 || '');
        var port = Number(arg2) || 80;
        var uri = String(arg3 || '/');
        if (uri[0] !== '/') uri = '/' + uri;
        var https = Boolean(arg4) || port === 443;
        url = (https ? 'https://' : 'http://') + host + ':' + port + uri;
      } else {
        // begin(url) or begin(url, rootCACert)
        url = String(arg1 || '');
      }

      this._url = url.trim();
      return Boolean(this._url);
    };

    HTTPClient.prototype.end = function() {
      this._connected = false;
      this._stream = null;
      this._streamPos = 0;
      if (self._radioPendingUrl === this._url) {
        self._radioPendingUrl = null;
      }
      if (self._radioAudioActive && typeof self._scheduleRadioStreamStop === 'function') {
        self._scheduleRadioStreamStop(2500);
      }
    };

    HTTPClient.prototype.connected = function() {
      return Boolean(this._connected);
    };

    HTTPClient.prototype.setTimeout = function(ms) {
      this._timeout = Math.max(100, Number(ms) || 5000);
    };

    HTTPClient.prototype.setConnectTimeout = function(ms) {
      this._connectTimeout = Math.max(100, Number(ms) || 5000);
    };

    HTTPClient.prototype.setReuse = function(reuse) {
      this._reuse = Boolean(reuse);
    };

    HTTPClient.prototype.useHTTP10 = function(use) {
      this._useHTTP10 = Boolean(use);
    };

    HTTPClient.prototype.setFollowRedirects = function(follow) {
      this._followRedirects = Number(follow);
    };

    HTTPClient.prototype.setRedirectLimit = function(limit) {
      this._redirectLimit = Math.max(0, Number(limit) || 10);
    };

    HTTPClient.prototype.setUserAgent = function(userAgent) {
      this._userAgent = String(userAgent || '');
    };

    HTTPClient.prototype.setAuthorization = function(user, password) {
      if (password !== undefined) {
        this.addHeader('Authorization', 'Basic ' + _base64Encode(String(user || '') + ':' + String(password || '')));
      } else if (user) {
        var auth = String(user);
        if (!/^(?:Basic|Bearer)\s+/i.test(auth)) auth = 'Basic ' + auth;
        this.addHeader('Authorization', auth);
      }
    };

    HTTPClient.prototype.addHeader = function(name, value, _first, replace) {
      var key = String(name || '').trim();
      if (!key) return;
      var lower = key.toLowerCase();
      var val = (value !== undefined && value !== null) ? String(value) : '';
      if (replace !== false) {
        for (var k in this._headers) {
          if (Object.prototype.hasOwnProperty.call(this._headers, k) && k.toLowerCase() === lower) {
            delete this._headers[k];
          }
        }
      }
      this._headers[key] = val;
    };

    HTTPClient.prototype.collectHeaders = function(headerKeys, headerKeysCount) {
      var list = [];
      if (Array.isArray(headerKeys)) {
        var count = headerKeysCount !== undefined ? Math.min(Number(headerKeysCount), headerKeys.length) : headerKeys.length;
        for (var i = 0; i < count; i++) {
          list.push(String(headerKeys[i] || '').toLowerCase());
        }
      }
      this._collectHeaderKeys = list;
    };

    HTTPClient.prototype.header = function(nameOrIndex) {
      if (typeof nameOrIndex === 'number') {
        var entry = this._responseHeaders[nameOrIndex];
        return entry ? entry.value : '';
      }
      var target = String(nameOrIndex || '').toLowerCase();
      for (var i = 0; i < this._responseHeaders.length; i++) {
        if (this._responseHeaders[i].lower === target) return this._responseHeaders[i].value;
      }
      return '';
    };

    HTTPClient.prototype.headerName = function(index) {
      var entry = this._responseHeaders[Number(index)];
      return entry ? entry.name : '';
    };

    HTTPClient.prototype.headers = function() {
      return this._responseHeaders.length;
    };

    HTTPClient.prototype.hasHeader = function(name) {
      var target = String(name || '').toLowerCase();
      for (var i = 0; i < this._responseHeaders.length; i++) {
        if (this._responseHeaders[i].lower === target) return true;
      }
      return false;
    };

    HTTPClient.prototype.getString = function() {
      return this._responseBody || '';
    };

    HTTPClient.prototype.getSize = function() {
      return this._contentLength;
    };

    HTTPClient.prototype.getStreamPtr = function() {
      var clientObj = this;
      var hasStream = !!(clientObj._stream);
      var pos = clientObj._streamPos || 0;
      var len = clientObj._stream ? clientObj._stream.length : 0;
      self._serialLog('[HTTP] getStreamPtr: stream=' + hasStream + ' pos=' + pos + ' len=' + len + '\n', 'system');
      return {
        connected: function() {
          return Boolean(clientObj._stream && clientObj._streamPos < clientObj._stream.length);
        },
        available: function() {
          return clientObj._stream ? Math.max(0, clientObj._stream.length - clientObj._streamPos) : 0;
        },
        read: function() {
          if (!clientObj._stream || clientObj._streamPos >= clientObj._stream.length) return -1;
          return clientObj._stream[clientObj._streamPos++];
        },
        readBytes: function(dst, readLen) {
          if (!clientObj._stream) return 0;
          var remain = clientObj._stream.length - clientObj._streamPos;
          var n = Math.min(Number(readLen) || 0, remain);
          for (var i = 0; i < n; i++) dst[i] = clientObj._stream[clientObj._streamPos++];
          return n;
        },
        readString: function() {
          if (!clientObj._stream || clientObj._streamPos >= clientObj._stream.length) return '';
          var out = '';
          while (clientObj._streamPos < clientObj._stream.length) {
            out += String.fromCharCode(clientObj._stream[clientObj._streamPos++]);
          }
          return out;
        },
      };
    };

    HTTPClient.prototype.getStream = HTTPClient.prototype.getStreamPtr;

    HTTPClient.prototype.sendRequest = async function(type, payload, size) {
      var method = String(type || 'GET').toUpperCase();
      var url = this._url;
      this._resetResponse();

      if (self._wifiBeginAttempted && !self._wifiConnected && !self._wifiSoftAP) {
        self._serialLog('[HTTP] ' + method + ' failed: Wi-Fi not connected\n', 'system');
        this._statusCode = -1;
        return -1;
      }

      if (!url) {
        self._serialLog('[HTTP] ' + method + ' failed: URL not set (call http.begin(url) first)\n', 'system');
        this._statusCode = -1;
        return -1;
      }

      self._serialLog('[HTTP] ' + method + ' ' + url + '\n', 'system');

      // Preserve synthetic PCM streaming for I2S radio examples & register live stream URL
      if (method === 'GET' && _isLikelyAudioStreamUrl(url)) {
        if (/^https?:\/\//i.test(url) && !_isLocalOrTemplateHost(url)) {
          self._radioPendingUrl = url;
          if (typeof self._clearRadioStopTimer === 'function') self._clearRadioStopTimer();
        } else {
          self._radioPendingUrl = null;
          if (typeof self._stopRadioStream === 'function') self._stopRadioStream();
        }
        if (typeof fetch === 'function' && /^https?:\/\//i.test(url) && url.indexOf('{') === -1) {
          var probeCtrl = typeof AbortController === 'function' ? new AbortController() : null;
          var probeTimer = probeCtrl ? setTimeout(function() { probeCtrl.abort(); }, Math.min(this._timeout || 5000, 3000)) : null;
          fetch(url, {
            mode: 'no-cors',
            method: 'HEAD',
            signal: probeCtrl ? probeCtrl.signal : undefined,
          }).then(function() {
            if (probeTimer) clearTimeout(probeTimer);
            self._serialLog('[HTTP] Server reachable: ' + url + '\n', 'system');
          }).catch(function() {
            if (probeTimer) clearTimeout(probeTimer);
            self._serialLog('[HTTP] Using simulated audio (CORS/network)\n', 'system');
          });
        }
        this._stream = _buildSyntheticAudioStream();
        this._streamPos = 0;
        this._statusCode = 200;
        this._contentLength = this._stream.length;
        this._connected = true;
        _logHttpPacket(method, url, 200, this._stream.length, true);
        return 200;
      }

      if (!/^https?:\/\//i.test(url)) {
        self._serialLog('[HTTP] Unsupported URL scheme: ' + url + '\n', 'system');
        this._statusCode = -1;
        return -1;
      }

      // Resolve .local mDNS hostnames registered via ESPmDNS
      if (typeof window !== 'undefined' && window._mdnsRegistry) {
        try {
          var parsedMdns = new URL(url);
          var hLower = (parsedMdns.hostname || '').toLowerCase();
          if (hLower.endsWith('.local')) {
            var mdnsEntry = window._mdnsRegistry.get(hLower.replace(/\.local$/, ''));
            if (mdnsEntry && mdnsEntry.ip) {
              url = parsedMdns.protocol + '//' + mdnsEntry.ip + (parsedMdns.port ? ':' + parsedMdns.port : '') +
                    (parsedMdns.pathname || '/') + (parsedMdns.search || '');
            }
          }
        } catch (_) {}
      }

      // Check if URL targets a simulated Network Server on the canvas
      if (typeof window !== 'undefined' && window.NetworkTopology && typeof window.NetworkTopology.resolveLocalHttpUrl === 'function') {
        var localSrv = window.NetworkTopology.resolveLocalHttpUrl(url);
        if (localSrv) {
          var reqBody = _normalizePayload(payload, size);
          var srcEth = _findLocalBoardEthernetInst();
          var simResp = window.NetworkTopology.sendHttpRequest({
            srcInst: srcEth || undefined,
            host: localSrv.host,
            port: localSrv.port,
            path: localSrv.path,
            method: method,
            body: reqBody,
          });
          if (simResp && simResp.ok) {
            this._statusCode = simResp.code || 200;
            this._responseBody = String(simResp.content || '');
            this._contentLength = this._responseBody.length;
            this._connected = true;
            this._responseHeaders = Object.entries(simResp.headers || {}).map(function(kv) {
              return { name: kv[0], lower: kv[0].toLowerCase(), value: String(kv[1]) };
            });
            self._serialLog('[HTTP] Simulated Server ' + this._statusCode + ' (' + this._contentLength + ' bytes)\n', 'system');
            return this._statusCode;
          }
        }
      }

      // Check if URL targets a simulated WiFiServer or EthernetServer on another board
      if (typeof window !== 'undefined') {
        try {
          var parsedLocal = new URL(url);
          var lHost = parsedLocal.hostname;
          var lPort = Number(parsedLocal.port) || (parsedLocal.protocol === 'https:' ? 443 : 80);
          var lPath = (parsedLocal.pathname || '/') + (parsedLocal.search || '');
          var wifiBus = window._wifiBus;
          var wifiSrv = (wifiBus && wifiBus.servers) ? (wifiBus.servers[lHost + ':' + lPort] || wifiBus.servers[':' + lPort]) : null;
          if (wifiSrv && wifiSrv._sim && wifiSrv._sim !== self && wifiSrv._sim._web && typeof wifiSrv._sim._web._triggerRoute === 'function') {
            var boardResp = await new Promise(function(resolve) {
              wifiSrv._sim._web._triggerRoute(lPath, { raw: true, onResponse: resolve });
            });
            if (boardResp) {
              this._statusCode = boardResp.code || 200;
              this._responseBody = String(boardResp.content || '');
              this._contentLength = this._responseBody.length;
              this._connected = true;
              this._responseHeaders = [{ name: 'Content-Type', lower: 'content-type', value: boardResp.type || 'text/plain' }];
              _logHttpPacket(method, url, this._statusCode, this._contentLength, this._statusCode < 400);
              return this._statusCode;
            }
          }
        } catch (_) {}
      }

      if (typeof fetch !== 'function') {
        self._serialLog('[HTTP] fetch() unavailable in this environment\n', 'system');
        this._statusCode = -1;
        return -1;
      }

      var runSeq = self._runSeq;
      var timeoutMs = this._timeout || 5000;
      var body = _normalizePayload(payload, size);

      async function _tryServerProxy() {
        var canProxy = typeof window !== 'undefined' &&
          window.location &&
          /^https?:$/i.test(window.location.protocol) &&
          !_isLocalOrTemplateHost(url);
        if (!canProxy) return null;

        var proxyCtrl = typeof AbortController === 'function' ? new AbortController() : null;
        var proxyTimer = proxyCtrl ? setTimeout(function() { proxyCtrl.abort(); }, timeoutMs) : null;
        try {
          var proxyPayload = {
            url: url,
            method: method,
            headers: Object.assign({}, this._headers),
            timeout: timeoutMs,
            followRedirects: this._followRedirects !== 0,
          };
          if (method !== 'GET' && method !== 'HEAD' && body !== undefined) {
            if (body instanceof Uint8Array) {
              proxyPayload.body = _uint8ToBase64(body);
              proxyPayload.bodyEncoding = 'base64';
            } else {
              proxyPayload.body = String(body);
            }
          }
          var proxyOpts = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(proxyPayload),
          };
          if (proxyCtrl) proxyOpts.signal = proxyCtrl.signal;

          var proxyRes = await fetch('/api/http-proxy', proxyOpts);
          if (self._runSeq !== runSeq) return { abortedRun: true };
          if (proxyRes.status === 404 || proxyRes.status === 405) {
            return { unavailable: true };
          }
          var data = null;
          try { data = await proxyRes.json(); } catch {}
          if (!proxyRes.ok || !data || typeof data.status !== 'number') {
            return {
              failed: true,
              status: proxyRes.status,
              error: (data && data.error) ? data.error : ('Proxy HTTP ' + proxyRes.status),
            };
          }
          var proxyHeaders = Array.isArray(data.headers)
            ? data.headers.map(function(kv) {
                var k = String((kv && kv[0]) || '');
                return { name: k, lower: k.toLowerCase(), value: String((kv && kv[1]) || '') };
              })
            : [];
          return {
            ok: true,
            code: _applyHttpResponse(this, method, url, data.status, proxyHeaders, data.body || '', true),
          };
        } catch (proxyErr) {
          if (self._runSeq !== runSeq) return { abortedRun: true };
          if (proxyErr && proxyErr.name === 'AbortError') return { timeout: true };
          return { unavailable: true };
        } finally {
          if (proxyTimer) clearTimeout(proxyTimer);
        }
      }

      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timeoutId = controller ? setTimeout(function() { controller.abort(); }, timeoutMs) : null;

      try {
        var fetchOpts = {
          method: method,
          headers: Object.assign({}, this._headers),
          redirect: this._followRedirects === 0 ? 'manual' : 'follow',
        };
        if (controller) fetchOpts.signal = controller.signal;

        if (method !== 'GET' && method !== 'HEAD' && body !== undefined) {
          fetchOpts.body = body;
        }

        var res = await fetch(url, fetchOpts);
        if (self._runSeq !== runSeq) return -5;

        var respHeaders = [];
        if (res.headers && typeof res.headers.forEach === 'function') {
          res.headers.forEach(function(val, key) {
            respHeaders.push({ name: key, lower: String(key).toLowerCase(), value: String(val) });
          });
        }

        var prelimStatus = Number(res.status) || 200;
        var prelimCtype = '';
        for (var hi = 0; hi < respHeaders.length; hi++) {
          if (respHeaders[hi].lower === 'content-type') {
            prelimCtype = respHeaders[hi].value;
            break;
          }
        }
        if (method === 'GET' && /^(?:audio|video)\//i.test(prelimCtype)) {
          if (controller) controller.abort();
          return _applyHttpResponse(this, method, url, prelimStatus, respHeaders, '', false);
        }

        var text = '';
        if (method !== 'HEAD' && prelimStatus !== 204 && prelimStatus !== 304 && typeof res.text === 'function') {
          text = await res.text();
        }
        if (self._runSeq !== runSeq) return -5;

        return _applyHttpResponse(this, method, url, prelimStatus, respHeaders, text, false);
      } catch (err) {
        if (self._runSeq !== runSeq) return -5;
        var isAbort = err && err.name === 'AbortError';
        var errMsg = (err && err.message) ? err.message : String(err);

        if (!isAbort) {
          var proxied = await _tryServerProxy.call(this);
          if (proxied && proxied.abortedRun) return -5;
          if (proxied && proxied.ok) return proxied.code;
          if (proxied && proxied.timeout) isAbort = true;
          else if (proxied && proxied.failed) errMsg = proxied.error;
          else if (proxied && proxied.unavailable) {
            errMsg += ' (browser CORS/network blocked — run local ArduSim server for HTTP proxy)';
          }
        }

        var code = isAbort ? -11 : -1;
        this._statusCode = code;
        self._serialLog('[HTTP] ' + method + ' ' + url + ' error (' + code + '): ' + errMsg + '\n', 'system');
        _logHttpPacket(method, url, code, 0, false);
        return code;
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    };

    HTTPClient.prototype.GET = function() {
      return this.sendRequest('GET');
    };

    HTTPClient.prototype.HEAD = function() {
      return this.sendRequest('HEAD');
    };

    HTTPClient.prototype.OPTIONS = function() {
      return this.sendRequest('OPTIONS');
    };

    HTTPClient.prototype.POST = function(payload, size) {
      return this.sendRequest('POST', payload, size);
    };

    HTTPClient.prototype.PUT = function(payload, size) {
      return this.sendRequest('PUT', payload, size);
    };

    HTTPClient.prototype.PATCH = function(payload, size) {
      return this.sendRequest('PATCH', payload, size);
    };

    HTTPClient.prototype.DELETE = function(payload, size) {
      return this.sendRequest('DELETE', payload, size);
    };

    return {
      HTTPClient: HTTPClient,
      httpNew: function() { return new HTTPClient(); },
      httpBegin: function(obj, url) {
        if (obj && typeof obj.begin === 'function') return obj.begin(url);
        if (obj) obj._url = url;
        return true;
      },
      httpSetTimeout: function(obj, ms) {
        if (obj && typeof obj.setTimeout === 'function') obj.setTimeout(ms);
        else if (obj) obj._timeout = ms;
      },
      httpAddHeader: function(obj, name, value, first, replace) {
        if (obj && typeof obj.addHeader === 'function') obj.addHeader(name, value, first, replace);
      },
      httpGet: function(obj) {
        return obj && typeof obj.GET === 'function' ? obj.GET() : -1;
      },
      httpPost: function(obj, payload, size) {
        return obj && typeof obj.POST === 'function' ? obj.POST(payload, size) : -1;
      },
      httpGetString: function(obj) {
        return obj && typeof obj.getString === 'function' ? obj.getString() : '';
      },
      httpGetStream: function(obj) {
        return obj && typeof obj.getStreamPtr === 'function' ? obj.getStreamPtr() : null;
      },
      httpEnd: function(obj) {
        if (obj && typeof obj.end === 'function') obj.end();
      },
    };
  },
};
