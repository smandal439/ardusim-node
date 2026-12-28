/**
 * WiFi Library Plugin for ArduSim (ESP32)
 *
 * Provides WiFi, WiFiServer, and WiFiClient simulation.
 * Supports:
 *   - WiFi: begin, localIP, softAPIP, status, disconnect, mode, softAP, reconnect,
 *           RSSI, SSID, BSSIDstr, channel, encryptionType, scanNetworks, macAddress.
 *   - WiFiServer: begin, available, accept, hasClient, write, print, println,
 *                 setNoDelay, stop, close, end, status.
 *   - WiFiClient: connect, connected, available, read, readBytes, readString,
 *                 readStringUntil, peek, write, print, println, flush, stop,
 *                 remoteIP, remotePort, localIP, localPort, setTimeout, status.
 *
 * WiFi.begin(ssid, password) searches the canvas for a wifi_module (Wi-Fi Hotspot)
 * component with matching SSID. Connection succeeds only if the hotspot exists and
 * the password matches. Without a hotspot on the canvas, WiFi code will not connect.
 *
 * WiFi.scanNetworks() populates scan results from all wifi_module components on the
 * canvas. WiFi.SSID(i), WiFi.RSSI(i), WiFi.channel(i), WiFi.encryptionType(i)
 * return per-network data from the scan.
 *
 * WiFiServer responses written by server clients and closed with client.stop() are
 * delivered to self._emitWebPage for live ArduSim Web Browser rendering and click
 * navigation.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['WiFi'] = {
  classes: ['WiFiServer', 'WiFiClient', 'WiFiUDP'],
  includes: ['<WiFi.h>', '<WiFiServer.h>', '<WiFiClient.h>', '<WiFiUdp.h>'],

  transpile: [
    // WiFiClient var = expr; -> let var = expr;
    [/\bWiFiClient\s+(\w+)\s*=\s*/g, 'let $1 = '],
    // WiFiServer var = expr; -> let var = expr;
    [/\bWiFiServer\s+(\w+)\s*=\s*/g, 'let $1 = '],
    // WiFi.begin() → _a.wifiBegin()
    [/\bWiFi\.begin\s*\(/g, '_a.wifiBegin('],
    // WiFi.config(...) → _a.wifiConfig(...)
    [/\bWiFi\.config\s*\(/g, '_a.wifiConfig('],
    // WiFi.localIP() → _a.wifiLocalIP()
    [/\bWiFi\.localIP\s*\(/g, '_a.wifiLocalIP('],
    // WiFi.gatewayIP() → _a.wifiGatewayIP()
    [/\bWiFi\.gatewayIP\s*\(/g, '_a.wifiGatewayIP('],
    // WiFi.subnetMask() → _a.wifiSubnetMask()
    [/\bWiFi\.subnetMask\s*\(/g, '_a.wifiSubnetMask('],
    // WiFi.dnsIP() → _a.wifiDnsIP()
    [/\bWiFi\.dnsIP\s*\(/g, '_a.wifiDnsIP('],
    // WiFi.hostByName(...) → _a.wifiHostByName(...)
    [/\bWiFi\.hostByName\s*\(/g, '_a.wifiHostByName('],
    // WiFi.softAPIP() → _a.wifiSoftAPIP()
    [/\bWiFi\.softAPIP\s*\(/g, '_a.wifiSoftAPIP('],
    // WiFi.status() → _a.wifiStatus()
    [/\bWiFi\.status\s*\(/g, '_a.wifiStatus('],
    // WiFi.disconnect() → _a.wifiDisconnect()
    [/\bWiFi\.disconnect\s*\(/g, '_a.wifiDisconnect('],
    // WiFi.mode() → _a.wifiMode()
    [/\bWiFi\.mode\s*\(/g, '_a.wifiMode('],
    // WiFi.macAddress() or WiFi.macAddress(buf) → _a.wifiMacAddress(...)
    [/\bWiFi\.macAddress\s*\(/g, '_a.wifiMacAddress('],
    // WiFi.softAP() → _a.wifiSoftAP()
    [/\bWiFi\.softAP\s*\(/g, '_a.wifiSoftAP('],
    // WiFi.reconnect() → _a.wifiReconnect()
    [/\bWiFi\.reconnect\s*\(/g, '_a.wifiReconnect('],
    // WiFi.RSSI(i) or WiFi.RSSI() → _a.wifiRSSI(i) or _a.wifiRSSI()
    [/\bWiFi\.RSSI\s*\(/g, '_a.wifiRSSI('],
    // WiFi.scanNetworks() → _a.wifiScanNetworks()
    [/\bWiFi\.scanNetworks\s*\(/g, '_a.wifiScanNetworks('],
    // WiFi.SSID(i) or WiFi.SSID() → _a.wifiSSID(i) or _a.wifiSSID()
    [/\bWiFi\.SSID\s*\(/g, '_a.wifiSSID('],
    // WiFi.channel(i) or WiFi.channel() → _a.wifiChannel(i) or _a.wifiChannel()
    [/\bWiFi\.channel\s*\(/g, '_a.wifiChannel('],
    // WiFi.encryptionType(i) → _a.wifiEncryptionType(i)
    [/\bWiFi\.encryptionType\s*\(/g, '_a.wifiEncryptionType('],
    // WiFi.BSSIDstr(i) → _a.wifiBSSIDstr(i)
    [/\bWiFi\.BSSIDstr\s*\(/g, '_a.wifiBSSIDstr('],
    // WiFi.scanDelete() → _a.wifiScanDelete()
    [/\bWiFi\.scanDelete\s*\(/g, '_a.wifiScanDelete('],
  ],

  constants: {
    WL_CONNECTED: 3, WL_IDLE_STATUS: 0, WL_NO_SSID_AVAIL: 1,
    WL_SCAN_COMPLETED: 2, WL_CONNECT_FAILED: 4, WL_CONNECTION_LOST: 5, WL_DISCONNECTED: 6,
    WIFI_STA: 1, WIFI_AP: 2, WIFI_AP_STA: 3,
    WIFI_AUTH_OPEN: 0, WIFI_AUTH_WEP: 1, WIFI_AUTH_WPA_PSK: 2,
    WIFI_AUTH_WPA2_PSK: 3, WIFI_AUTH_WPA_WPA2_PSK: 4, WIFI_AUTH_WPA3_PSK: 5,
  },

  constructor: null,

  runtime: function(self) {
    function _findHotspot(ssid) {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      for (var i = 0; i < canvas.components.length; i++) {
        var c = canvas.components[i];
        if (c.type !== 'wifi_module') continue;
        if (c.props && c.props.ssid === ssid) {
          return {
            inst: c,
            id: c.id,
            ssid: c.props.ssid, password: c.props.password || '',
            channel: c.props.channel || 6, ipAddress: c.props.ipAddress || '192.168.4.1',
            security: c.props.security || 'WPA2-PSK', txPower: c.props.txPower ?? 20,
            x: c.x, y: c.y, width: c.width || 80, height: c.height || 80,
          };
        }
      }
      return null;
    }

    function _getBoardCenter() {
      var canvas = window.CircuitCanvas;
      if (!canvas || !Array.isArray(canvas.components)) return null;
      var idx = self.boardIndex || 0;
      if (typeof canvas.getBoardInstByIndex === 'function') {
        var bByIdx = canvas.getBoardInstByIndex(idx);
        if (bByIdx) {
          var bw0 = bByIdx.width || (bByIdx.type === 'pico2w' ? 130 : 120);
          var bh0 = bByIdx.height || (bByIdx.type === 'pico2w' ? 280 : 120);
          return { x: bByIdx.x + bw0 / 2, y: bByIdx.y + bh0 / 2 };
        }
      }
      if (typeof canvas.getBoardInst === 'function') {
        var b = canvas.getBoardInst();
        if (b) {
          var bw = b.width || (b.type === 'pico2w' ? 130 : 120);
          var bh = b.height || (b.type === 'pico2w' ? 280 : 120);
          return { x: b.x + bw / 2, y: b.y + bh / 2 };
        }
      }
      for (var i = 0; i < canvas.components.length; i++) {
        var c = canvas.components[i];
        if (c.type === 'esp32_devkit_v1' || c.type === 'esp32_s3' || c.type === 'esp32_c3' || c.type === 'esp32_cam' || c.type === 'pico2w') {
          var cw = c.width || (c.type === 'pico2w' ? 130 : 120);
          var ch = c.height || (c.type === 'pico2w' ? 280 : 120);
          return { x: c.x + cw / 2, y: c.y + ch / 2 };
        }
      }
      return null;
    }

    function _calcRSSI(txPower, boardCx, boardCy, apX, apY, apW, apH) {
      var dx = (apX + apW / 2) - boardCx;
      var dy = (apY + apH / 2) - boardCy;
      var dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      var p0 = (txPower <= 0 ? txPower : txPower - 50);
      var rssi = p0 - (20 * Math.log10(dist / 10));
      return Math.max(-95, Math.min(-30, Math.round(rssi)));
    }

    function _genBSSID(id) {
      var hash = 0;
      var str = String(id);
      for (var i = 0; i < str.length; i++) {
        hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
      }
      var h = (hash >>> 0).toString(16).padStart(8, '0');
      return '02:' + h.slice(0, 2) + ':' + h.slice(2, 4) + ':' + h.slice(4, 6) + ':00:01';
    }

    function _clientIpFromGateway(gw, boardIndex) {
      var parts = String(gw || '192.168.4.1').split('.');
      if (parts.length !== 4) return '192.168.4.' + (105 + (Number(boardIndex) || 0));
      parts[3] = String(105 + (Number(boardIndex) || 0));
      return parts.join('.');
    }

    function _securityToAuthType(security) {
      if (!security || security === 'OPEN') return 0;
      if (security === 'WEP') return 1;
      if (security === 'WPA-PSK') return 2;
      if (security === 'WPA2-PSK') return 3;
      if (security === 'WPA/WPA2-PSK') return 4;
      if (security === 'WPA3-PSK') return 5;
      return 3;
    }

    var wifiNet = self._wifiNet = self._wifiNet || {
      servers: {},
      pendingClients: [],
      activeServer: null,
    };

    function _activeLocalIp() {
      return self._wifiClientIP || (self._wifiSoftAP ? (self._wifiSoftAPIP || '192.168.4.1') : '192.168.4.1');
    }

    function _normalizeBufferToStr(val, size) {
      if (typeof val === 'number') {
        return String.fromCharCode(val & 0xFF);
      }
      if (typeof val === 'string') {
        return size !== undefined ? val.slice(0, size) : val;
      }
      if (val && (Array.isArray(val) || (typeof val === 'object' && 'length' in val))) {
        var count = size !== undefined ? Math.min(size, val.length) : val.length;
        var out = '';
        for (var i = 0; i < count; i++) {
          out += String.fromCharCode(val[i] & 0xFF);
        }
        return out;
      }
      return val !== null && val !== undefined ? String(val) : '';
    }

    function _parseHttpResponse(raw) {
      var code = 200;
      var statusMatch = raw.match(/^HTTP\/\d\.\d\s+(\d{3})/i);
      if (statusMatch) {
        code = parseInt(statusMatch[1], 10) || 200;
      }
      var sepMatch = raw.match(/\r?\n\r?\n/);
      var headers = '';
      var body = raw;
      if (sepMatch && typeof sepMatch.index === 'number') {
        headers = raw.slice(0, sepMatch.index);
        body = raw.slice(sepMatch.index + sepMatch[0].length);
      }
      var typeMatch = headers.match(/^content-type\s*:\s*([^\r\n;]+)/im);
      var isHtml = /<html|<!DOCTYPE/i.test(body) || (typeMatch && /html/i.test(typeMatch[1]));
      var contentType = typeMatch ? typeMatch[1].trim() : (isHtml ? 'text/html' : 'text/plain');
      return { code: code, type: contentType, content: body || raw };
    }

    function _logHttpPacket(from, to, payload, len, status, meta) {
      if (typeof window !== 'undefined' && window.NetworkPacketBus) {
        window.NetworkPacketBus.logPacket({
          protocol: 'http',
          from: from,
          to: to,
          fromBoard: meta && meta.fromBoard !== undefined ? meta.fromBoard : (self.boardIndex || 0),
          toBoard: meta && meta.toBoard !== undefined ? meta.toBoard : (self.boardIndex || 0),
          payload: payload,
          len: len || 0,
          status: status || 'OK',
          meta: meta || {},
        });
      }
    }

    /* ──────────────────────── WiFiClient Class ──────────────────────── */
    function WiFiClient() {
      if (!(this instanceof WiFiClient)) {
        return new WiFiClient();
      }
      this.__wifiClient = true;
      this._connected = false;
      this._isServerClient = false;
      this._peer = null;
      this._peerClosed = false;
      this._wifiNetRef = null;
      this._inBuffer = '';
      this._inPos = 0;
      this._outBuffer = '';
      this._remoteIP = '192.168.4.100';
      this._remotePort = 54321;
      this._localPort = 0;
      this._reqUrl = '/';
      this._reqMethod = 'GET';
      this._timeout = 5000;
      this._simulatedResponseSent = false;
    }

    WiFiClient.prototype.connect = function(host, port) {
      if (self._wifiBeginAttempted && !self._wifiConnected && !self._wifiSoftAP) {
        self._serialLog('[WiFiClient] Connect failed: Wi-Fi not connected\n', 'system');
        this._connected = false;
        return 0;
      }

      var hostStr = (host && typeof host.toString === 'function') ? host.toString() : String(host || '');
      var targetPort = Number(port) || 80;
      self._serialLog('[WiFiClient] Connecting to ' + hostStr + ':' + targetPort + '...\n', 'system');

      this._connected = true;
      this._peer = null;
      this._peerClosed = false;
      this._inBuffer = '';
      this._inPos = 0;
      this._outBuffer = '';
      this._remoteIP = hostStr;
      this._remotePort = targetPort;
      this._simulatedResponseSent = false;

      var bus = (typeof window !== 'undefined') ? window._wifiBus : null;
      var srvKey1 = hostStr + ':' + targetPort;
      var srvKey2 = ':' + targetPort;
      var targetEntry = (bus && bus.servers)
        ? (bus.servers[srvKey1] || bus.servers[srvKey2] || bus.servers[String(targetPort)])
        : null;
      if (targetEntry && typeof targetEntry.onConnect === 'function') {
        targetEntry.onConnect(this);
        self._serialLog('[WiFiClient] Connected to WiFiServer at ' + hostStr + ':' + targetPort + '\n', 'system');
      }

      _logHttpPacket(
        _activeLocalIp() + ':' + (this._localPort || 54321),
        hostStr + ':' + targetPort,
        'TCP [SYN -> ESTABLISHED]',
        0,
        'OK',
        { tcp: 'CONNECT', host: hostStr, port: targetPort }
      );
      return 1;
    };

    WiFiClient.prototype.connected = function() {
      if (!this._connected) return false;
      if (this._peer) {
        return this._inPos < this._inBuffer.length || !this._peerClosed;
      }
      if (this._isServerClient && this._inPos >= this._inBuffer.length) {
        return false;
      }
      return true;
    };

    WiFiClient.prototype.available = function() {
      if (!this._connected && this._inPos >= this._inBuffer.length) return 0;
      return Math.max(0, this._inBuffer.length - this._inPos);
    };

    WiFiClient.prototype.read = function(buf, size) {
      if (this._inPos >= this._inBuffer.length) return -1;
      if (buf && (Array.isArray(buf) || (typeof buf === 'object' && 'length' in buf))) {
        var maxRead = Math.min(size !== undefined ? size : buf.length, this._inBuffer.length - this._inPos);
        for (var i = 0; i < maxRead; i++) {
          buf[i] = this._inBuffer.charCodeAt(this._inPos++);
        }
        return maxRead;
      }
      return this._inBuffer.charCodeAt(this._inPos++);
    };

    WiFiClient.prototype.readBytes = function(buf, length) {
      if (!buf) return 0;
      var n = this.read(buf, length);
      return n < 0 ? 0 : n;
    };

    WiFiClient.prototype.readString = function() {
      if (this._inPos >= this._inBuffer.length) return '';
      var s = this._inBuffer.slice(this._inPos);
      this._inPos = this._inBuffer.length;
      return s;
    };

    WiFiClient.prototype.readStringUntil = function(terminator) {
      if (this._inPos >= this._inBuffer.length) return '';
      var term = typeof terminator === 'number'
        ? String.fromCharCode(terminator & 0xFF)
        : String(terminator || '\n');
      var idx = this._inBuffer.indexOf(term, this._inPos);
      if (idx === -1) {
        return this.readString();
      }
      var s = this._inBuffer.slice(this._inPos, idx);
      this._inPos = idx + term.length;
      return s;
    };

    WiFiClient.prototype.peek = function() {
      if (this._inPos >= this._inBuffer.length) return -1;
      return this._inBuffer.charCodeAt(this._inPos);
    };

    WiFiClient.prototype._checkOutgoingHttpRequest = function() {
      if (this._isServerClient || this._peer || this._simulatedResponseSent) return;
      if (/^(?:GET|POST|PUT|DELETE|HEAD)\s+/im.test(this._outBuffer) &&
          (/\r?\n\r?\n/.test(this._outBuffer) || this._outBuffer.length > 256)) {
        this._simulatedResponseSent = true;
        this._inBuffer +=
          'HTTP/1.1 200 OK\r\n' +
          'Content-Type: text/plain\r\n' +
          'Server: ArduSim/2.0\r\n' +
          'Connection: close\r\n\r\n' +
          'OK\n';
      }
    };

    WiFiClient.prototype.write = function(val, size) {
      if (!this._connected) return 0;
      var str = _normalizeBufferToStr(val, size);
      if (!str.length) return 0;

      if (this._peer) {
        this._peer._inBuffer += str;
        this._peer._connected = true;
        if (!this._peer._accepted && this._peer._wifiNetRef && this._peer._wifiNetRef.pendingClients.indexOf(this._peer) === -1) {
          this._peer._wifiNetRef.pendingClients.push(this._peer);
        }
      }

      this._outBuffer += str;
      this._checkOutgoingHttpRequest();
      return str.length;
    };

    WiFiClient.prototype.print = function(val) {
      var str = (val !== null && val !== undefined) ? String(val) : '';
      return this.write(str);
    };

    WiFiClient.prototype.println = function(val) {
      var str = (val !== null && val !== undefined) ? String(val) : '';
      return this.write(str + '\r\n');
    };

    WiFiClient.prototype.flush = function() {};

    WiFiClient.prototype.stop = function() {
      this._connected = false;
      if (this._peer) {
        this._peer._peerClosed = true;
      }

      if (this._isServerClient && this._outBuffer) {
        var parsed = _parseHttpResponse(this._outBuffer);
        _logHttpPacket(
          'WiFiServer (' + _activeLocalIp() + ')',
          'Client / WebBrowser',
          this._reqMethod + ' ' + this._reqUrl + ' -> HTTP ' + parsed.code + ' (' + parsed.type + ')',
          parsed.content.length,
          parsed.code < 400 ? 'OK' : 'FAIL',
          { method: this._reqMethod, path: this._reqUrl, code: parsed.code, type: parsed.type }
        );
        if (self._emitWebPage) {
          self._emitWebPage({
            code: parsed.code,
            type: parsed.type,
            content: parsed.content,
            url: this._reqUrl || '/',
            method: this._reqMethod || 'GET',
          });
        }
        self._serialLog('[WiFiServer] HTTP response delivered to Web Browser\n', 'system');
      }

      this._outBuffer = '';
    };

    WiFiClient.prototype.remoteIP = function() { return this._remoteIP; };
    WiFiClient.prototype.remotePort = function() { return this._remotePort; };
    WiFiClient.prototype.localIP = function() { return _activeLocalIp(); };
    WiFiClient.prototype.localPort = function() { return this._localPort; };
    WiFiClient.prototype.setTimeout = function(ms) { this._timeout = Number(ms) || 5000; };
    WiFiClient.prototype.status = function() { return this._connected ? 4 : 0; };

    /* ──────────────────────── WiFiServer Class ──────────────────────── */
    function WiFiServer(port) {
      if (!(this instanceof WiFiServer)) {
        return new WiFiServer(port);
      }
      this.__wifiServer = true;
      this.port = Number(port) || 80;
      this._listening = false;
      this._hasQueuedInitialClient = false;
    }

    function _enqueueBrowserRequest(urlPath, method) {
      var reqPath = urlPath || '/';
      if (reqPath[0] !== '/') reqPath = '/' + reqPath;
      var reqMethod = method || 'GET';
      var hostIp = _activeLocalIp();
      var client = new WiFiClient();
      client._isServerClient = true;
      client._reqUrl = reqPath;
      client._reqMethod = reqMethod;
      client._inBuffer =
        reqMethod + ' ' + reqPath + ' HTTP/1.1\r\n' +
        'Host: ' + hostIp + '\r\n' +
        'User-Agent: ArduSimBrowser/1.0\r\n' +
        'Accept: text/html,application/xhtml+xml,*/*\r\n' +
        'Connection: close\r\n\r\n';
      client._inPos = 0;
      client._connected = true;
      wifiNet.pendingClients.push(client);
      _logHttpPacket(
        'Client / WebBrowser',
        'WiFiServer (' + hostIp + ':' + (wifiNet.activeServer ? wifiNet.activeServer.port : 80) + ')',
        reqMethod + ' ' + reqPath + ' HTTP/1.1',
        client._inBuffer.length,
        'OK',
        { fromBoard: 0xFF, method: reqMethod, path: reqPath }
      );
      return client;
    }

    wifiNet._handleWebNavigate = function(urlPath) {
      if (!wifiNet.activeServer || !wifiNet.activeServer._listening) return;
      _enqueueBrowserRequest(urlPath || '/', 'GET');
    };

    WiFiServer.prototype.begin = function(port) {
      if (port !== undefined) this.port = Number(port) || 80;
      this._listening = true;
      wifiNet.activeServer = this;
      wifiNet.servers[this.port] = this;
      self._serialLog('[WiFiServer] Listening on port ' + this.port + '\n', 'system');

      if (typeof window !== 'undefined') {
        var bus = window._wifiBus = window._wifiBus || { servers: {} };
        if (!bus.servers) bus.servers = {};
        var myIp = _activeLocalIp();
        var srv = this;
        var entry = {
          _sim: self,
          server: srv,
          ip: myIp,
          port: srv.port,
          onConnect: function(fromClient) {
            var srvClient = new WiFiClient();
            srvClient._isServerClient = true;
            srvClient._connected = true;
            srvClient._peer = fromClient;
            srvClient._wifiNetRef = wifiNet;
            srvClient._remoteIP = (fromClient && fromClient.localIP) ? fromClient.localIP() : myIp;
            srvClient._remotePort = (fromClient && fromClient._localPort) ? fromClient._localPort : 54321;
            fromClient._peer = srvClient;
            wifiNet.pendingClients.push(srvClient);
          },
        };
        bus.servers[myIp + ':' + this.port] = entry;
        bus.servers[':' + this.port] = entry;
        bus.servers[String(this.port)] = entry;
      }

      var hasOtherBoard = !!(typeof window !== 'undefined' && window.App && window.App.sim2 && window.App._board2Code && window.App._board2Code.trim().length > 20);
      if (!hasOtherBoard && !this._hasQueuedInitialClient) {
        this._hasQueuedInitialClient = true;
        var serverInst = this;
        setTimeout(function() {
          if (!serverInst._listening || self._wifiNet !== wifiNet) return;
          if (wifiNet.pendingClients.length > 0) return;
          _enqueueBrowserRequest('/', 'GET');
        }, 200);
      }
    };

    WiFiServer.prototype.available = function() {
      if (!this._listening) return null;
      if (wifiNet.pendingClients.length > 0) {
        var client = wifiNet.pendingClients.shift();
        client._accepted = true;
        client._connected = true;
        return client;
      }
      return null;
    };

    WiFiServer.prototype.accept = function() {
      return this.available();
    };

    WiFiServer.prototype.hasClient = function() {
      return !!(this._listening && wifiNet.pendingClients.length > 0);
    };

    WiFiServer.prototype.write = function(val, size) {
      var str = _normalizeBufferToStr(val, size);
      return str.length || 1;
    };

    WiFiServer.prototype.print = function(val) {
      var str = (val !== null && val !== undefined) ? String(val) : '';
      return this.write(str);
    };

    WiFiServer.prototype.println = function(val) {
      var str = (val !== null && val !== undefined) ? String(val) : '';
      return this.write(str + '\r\n');
    };

    WiFiServer.prototype.setNoDelay = function() {};

    WiFiServer.prototype.stop = WiFiServer.prototype.close = WiFiServer.prototype.end = function() {
      this._listening = false;
      if (wifiNet.servers[this.port] === this) {
        delete wifiNet.servers[this.port];
      }
      if (wifiNet.activeServer === this) {
        wifiNet.activeServer = null;
      }
      if (typeof window !== 'undefined' && window._wifiBus && window._wifiBus.servers) {
        for (var k in window._wifiBus.servers) {
          if (window._wifiBus.servers[k] && window._wifiBus.servers[k].server === this) {
            delete window._wifiBus.servers[k];
          }
        }
      }
    };

    WiFiServer.prototype.status = function() {
      return this._listening ? 1 : 0;
    };

    /* ──────────────────────── WiFiUDP Class ──────────────────────── */
    function _makeUdpIp(ipStr) {
      var parts = String(ipStr || '0.0.0.0').split('.').map(function(n) { return parseInt(n, 10) || 0; });
      return {
        0: parts[0] || 0, 1: parts[1] || 0, 2: parts[2] || 0, 3: parts[3] || 0,
        length: 4,
        toString: function() { return (parts[0] || 0) + '.' + (parts[1] || 0) + '.' + (parts[2] || 0) + '.' + (parts[3] || 0); },
      };
    }

    function WiFiUDP() {
      if (!(this instanceof WiFiUDP)) return new WiFiUDP();
      this.__wifiUdp = true;
      this._port = 0;
      this._listening = false;
      this._txIp = '0.0.0.0';
      this._txPort = 0;
      this._txBuffer = [];
      this._rxPackets = [];
      this._currentRxPacket = null;
      this._rxPos = 0;
    }

    WiFiUDP.prototype.begin = function(port) {
      this._port = Number(port) || 8888;
      this._listening = true;
      var udpBus = (typeof window !== 'undefined') ? (window._udpBus = window._udpBus || { sockets: [] }) : null;
      if (udpBus && Array.isArray(udpBus.sockets)) {
        var me = this;
        if (!udpBus.sockets.some(function(s) { return s.sock === me; })) {
          udpBus.sockets.push({
            sock: me,
            sim: self,
            port: me._port,
            getIp: function() { return _activeLocalIp(); },
            deliver: function(pkt) { me._rxPackets.push(pkt); },
          });
        }
      }
      self._serialLog('[WiFiUDP] Listening on port ' + this._port + '\n', 'system');
      return 1;
    };

    WiFiUDP.prototype.stop = function() {
      this._listening = false;
      var udpBus = (typeof window !== 'undefined') ? window._udpBus : null;
      if (udpBus && Array.isArray(udpBus.sockets)) {
        var me = this;
        udpBus.sockets = udpBus.sockets.filter(function(s) { return s.sock !== me; });
      }
    };

    WiFiUDP.prototype.beginPacket = function(host, port) {
      if (!this._listening) return 0;
      this._txIp = (host && typeof host.toString === 'function') ? host.toString() : String(host || '0.0.0.0');
      this._txPort = Number(port) || 0;
      this._txBuffer = [];
      return 1;
    };

    WiFiUDP.prototype.write = function(val, size) {
      if (!this._listening) return 0;
      var str = _normalizeBufferToStr(val, size);
      for (var i = 0; i < str.length; i++) this._txBuffer.push(str.charCodeAt(i) & 0xFF);
      return str.length;
    };

    WiFiUDP.prototype.print = function(val) {
      return this.write(val !== null && val !== undefined ? String(val) : '');
    };

    WiFiUDP.prototype.println = function(val) {
      return this.write((val !== null && val !== undefined ? String(val) : '') + '\r\n');
    };

    WiFiUDP.prototype.endPacket = function() {
      if (!this._listening) return 0;
      var payload = this._txBuffer.slice();
      var srcIp = _activeLocalIp();
      var targetIp = this._txIp;
      var isBroadcast = targetIp === '255.255.255.255' || targetIp.endsWith('.255') || targetIp === '0.0.0.0';
      var udpBus = (typeof window !== 'undefined') ? window._udpBus : null;
      var delivered = 0;
      if (udpBus && Array.isArray(udpBus.sockets)) {
        for (var i = 0; i < udpBus.sockets.length; i++) {
          var entry = udpBus.sockets[i];
          if (!entry || entry.sock === this) continue;
          if (Number(entry.port) !== Number(this._txPort)) continue;
          var peerIp = entry.getIp ? entry.getIp() : '';
          if (isBroadcast || !peerIp || peerIp === '0.0.0.0' || peerIp === targetIp) {
            entry.deliver({
              remoteIP: _makeUdpIp(srcIp),
              remotePort: this._port,
              data: payload.slice(),
            });
            delivered++;
          }
        }
      }
      _logHttpPacket(
        srcIp + ':' + this._port,
        targetIp + ':' + this._txPort,
        'UDP [' + payload.length + 'B]',
        payload.length,
        'OK',
        { method: 'UDP', port: this._txPort, delivered: delivered }
      );
      this._txBuffer = [];
      return 1;
    };

    WiFiUDP.prototype.parsePacket = function() {
      if (!this._listening || this._rxPackets.length === 0) return 0;
      this._currentRxPacket = this._rxPackets.shift();
      this._rxPos = 0;
      return this._currentRxPacket.data.length;
    };

    WiFiUDP.prototype.available = function() {
      return this._currentRxPacket ? Math.max(0, this._currentRxPacket.data.length - this._rxPos) : 0;
    };

    WiFiUDP.prototype.read = function(buf, size) {
      if (!this._currentRxPacket || this._rxPos >= this._currentRxPacket.data.length) return -1;
      if (buf && (Array.isArray(buf) || (typeof buf === 'object' && 'length' in buf))) {
        var count = Math.min(size || buf.length, this._currentRxPacket.data.length - this._rxPos);
        for (var i = 0; i < count; i++) buf[i] = this._currentRxPacket.data[this._rxPos++];
        return count;
      }
      return this._currentRxPacket.data[this._rxPos++];
    };

    WiFiUDP.prototype.readString = function() {
      if (!this._currentRxPacket || this._rxPos >= this._currentRxPacket.data.length) return '';
      var out = '';
      while (this._rxPos < this._currentRxPacket.data.length) out += String.fromCharCode(this._currentRxPacket.data[this._rxPos++]);
      return out;
    };

    WiFiUDP.prototype.peek = function() {
      return (!this._currentRxPacket || this._rxPos >= this._currentRxPacket.data.length) ? -1 : this._currentRxPacket.data[this._rxPos];
    };

    WiFiUDP.prototype.flush = function() {
      this._currentRxPacket = null;
      this._rxPos = 0;
    };

    WiFiUDP.prototype.remoteIP = function() {
      return this._currentRxPacket ? this._currentRxPacket.remoteIP : _makeUdpIp('0.0.0.0');
    };

    WiFiUDP.prototype.remotePort = function() {
      return this._currentRxPacket ? this._currentRxPacket.remotePort : 0;
    };

    return {
      WiFiClient: WiFiClient,
      WiFiServer: WiFiServer,
      WiFiUDP: WiFiUDP,

      wifiBegin: function(ssid, pass) {
        self._wifiBeginAttempted = true;
        var hotspot = _findHotspot(ssid);
        if (!hotspot) {
          self._wifiConnected = false;
          self._wifiClientIP = null;
          self._wifiSSID = null;
          self._serialLog('[ESP32 Wi-Fi] SSID not found: "' + ssid + '"\n', 'system');
          return 1; // WL_NO_SSID_AVAIL
        }
        if (Number(hotspot.txPower) <= 0) {
          self._wifiConnected = false;
          self._wifiClientIP = null;
          self._wifiSSID = null;
          self._serialLog('[ESP32 Wi-Fi] AP "' + ssid + '" radio TX disabled (0 dBm)\n', 'system');
          return 4; // WL_CONNECT_FAILED
        }
        var isOpen = (hotspot.security === 'OPEN');
        if (!isOpen && hotspot.password !== (pass != null ? String(pass) : '')) {
          self._wifiConnected = false;
          self._wifiClientIP = null;
          self._wifiSSID = null;
          self._serialLog('[ESP32 Wi-Fi] Wrong password for "' + ssid + '"\n', 'system');
          return 4; // WL_CONNECT_FAILED
        }
        var bIdx = self.boardIndex || 0;
        var clientIP = self._wifiStaticIp || _clientIpFromGateway(hotspot.ipAddress, bIdx);
        var gwIp = self._wifiStaticGw || hotspot.ipAddress || '192.168.4.1';
        var subIp = self._wifiStaticSubnet || '255.255.255.0';
        var dnsIp = self._wifiStaticDns || gwIp;
        var boardCenter = _getBoardCenter();
        var rssi = boardCenter
          ? _calcRSSI(hotspot.txPower ?? 20, boardCenter.x, boardCenter.y, hotspot.x, hotspot.y, hotspot.width, hotspot.height)
          : -45;
        self._serialLog('[ESP32 Wi-Fi] Connecting to "' + ssid + '"...\n', 'system');
        setTimeout(function() {
          self._wifiConnected = true;
          self._wifiClientIP = clientIP;
          self._wifiGateway = gwIp;
          self._wifiSubnet = subIp;
          self._wifiDns = dnsIp;
          self._wifiSSID = ssid;
          self._wifiHotspotInst = hotspot.inst || null;
          if (hotspot.inst) {
            if (!hotspot.inst._state) hotspot.inst._state = { clients: new Map(), lastTxTime: 0 };
            if (hotspot.inst._state.clients) {
              hotspot.inst._state.clients.set('board_' + bIdx, { ip: clientIP, rssi: rssi, time: Date.now() });
            }
            hotspot.inst._state.lastTxTime = Date.now();
          }
          self._serialLog('[ESP32 Wi-Fi] Connected! IP: ' + clientIP + ' (RSSI: ' + rssi + ' dBm)\n', 'system');
        }, Math.max(50, 800 / self.speed));
        return 0; // WL_IDLE_STATUS while connecting
      },

      wifiConfig: function(localIp, gateway, subnet, dns1) {
        var toIpStr = function(v) { return v && typeof v.toString === 'function' ? v.toString() : String(v || ''); };
        self._wifiStaticIp = localIp ? toIpStr(localIp) : null;
        self._wifiStaticGw = gateway ? toIpStr(gateway) : null;
        self._wifiStaticSubnet = subnet ? toIpStr(subnet) : null;
        self._wifiStaticDns = dns1 ? toIpStr(dns1) : null;
        if (self._wifiStaticIp) self._wifiClientIP = self._wifiStaticIp;
        if (self._wifiStaticGw) self._wifiGateway = self._wifiStaticGw;
        if (self._wifiStaticSubnet) self._wifiSubnet = self._wifiStaticSubnet;
        if (self._wifiStaticDns) self._wifiDns = self._wifiStaticDns;
        return true;
      },

      wifiLocalIP: function() { return self._wifiClientIP || '0.0.0.0'; },
      wifiGatewayIP: function() { return self._wifiGateway || '0.0.0.0'; },
      wifiSubnetMask: function() { return self._wifiSubnet || '255.255.255.0'; },
      wifiDnsIP: function() { return self._wifiDns || self._wifiGateway || '0.0.0.0'; },
      wifiHostByName: function(hostname, ipOut) {
        var target = String(hostname || '').trim().toLowerCase();
        var resolved = null;
        if (target === 'localhost') resolved = '127.0.0.1';
        if (!resolved && target.endsWith('.local') && typeof window !== 'undefined' && window._mdnsRegistry) {
          var m = window._mdnsRegistry.get(target.replace(/\.local$/, ''));
          if (m && m.ip) resolved = m.ip;
        }
        if (!resolved && typeof window !== 'undefined' && window.NetworkTopology && typeof window.NetworkTopology._findEndpointByHostOrIp === 'function') {
          var ep = window.NetworkTopology._findEndpointByHostOrIp(target);
          if (ep && ep.inst) resolved = window.NetworkTopology.getDeviceIp(ep.inst);
        }
        if (!resolved) return 0;
        if (ipOut && typeof ipOut === 'object') {
          if (typeof ipOut.fromString === 'function') {
            ipOut.fromString(resolved);
          } else {
            var octs = resolved.split('.').map(function(n) { return parseInt(n, 10) || 0; });
            for (var oi = 0; oi < 4; oi++) ipOut[oi] = octs[oi] || 0;
          }
        }
        return 1;
      },
      wifiSoftAPIP: function() { return '192.168.4.1'; },
      wifiStatus: function() { return self._wifiConnected ? 3 : 6; },

      wifiDisconnect: function() {
        var bIdx = self.boardIndex || 0;
        if (self._wifiHotspotInst && self._wifiHotspotInst._state && self._wifiHotspotInst._state.clients) {
          self._wifiHotspotInst._state.clients.delete('board_' + bIdx);
        }
        self._wifiHotspotInst = null;
        self._wifiConnected = false;
        self._wifiSSID = null;
        self._wifiClientIP = null;
        self._serialLog('[ESP32 Wi-Fi] Disconnected\n', 'system');
      },

      wifiReconnect: function() { self._serialLog('[ESP32 Wi-Fi] Reconnected\n', 'system'); },
      wifiMode: function() { },

      wifiSoftAP: function(ssid, pass) {
        self._wifiSoftAP = true;
        self._wifiSoftAPIP = '192.168.4.1';
        self._serialLog('[ESP32 Wi-Fi] SoftAP "' + ssid + '" started\n', 'system');
      },

      wifiRSSI: function(idx) {
        if (idx !== undefined && idx !== null) {
          var scan = self._wifiScanResults || [];
          if (idx >= 0 && idx < scan.length) return scan[idx].rssi;
          return 0;
        }
        if (!self._wifiConnected || !self._wifiSSID) return 0;
        var hotspot = _findHotspot(self._wifiSSID);
        if (!hotspot) return -90;
        var board = _getBoardCenter();
        if (!board) return -50;
        return _calcRSSI(hotspot.txPower || 20, board.x, board.y,
                         hotspot.x, hotspot.y, hotspot.width, hotspot.height);
      },

      wifiScanNetworks: function() {
        var canvas = window.CircuitCanvas;
        self._wifiScanResults = [];
        if (!canvas || !Array.isArray(canvas.components)) return 0;
        var board = _getBoardCenter();
        for (var j = 0; j < canvas.components.length; j++) {
          var c = canvas.components[j];
          if (c.type === 'wifi_module' && c.props && !c.props.hidden) {
            var rssi = board
              ? _calcRSSI(c.props.txPower ?? 20, board.x, board.y,
                          c.x, c.y, c.width || 80, c.height || 80)
              : -40;
            self._wifiScanResults.push({
              ssid: c.props.ssid || '',
              rssi: rssi,
              channel: c.props.channel || 6,
              authType: _securityToAuthType(c.props.security),
              bssid: _genBSSID(c.id),
            });
          }
        }
        return self._wifiScanResults.length;
      },

      wifiSSID: function(idx) {
        if (idx !== undefined && idx !== null) {
          var scan = self._wifiScanResults || [];
          if (idx >= 0 && idx < scan.length) return scan[idx].ssid;
          return '';
        }
        return self._wifiSSID || '';
      },

      wifiChannel: function(idx) {
        if (idx !== undefined && idx !== null) {
          var scan = self._wifiScanResults || [];
          if (idx >= 0 && idx < scan.length) return scan[idx].channel;
          return 0;
        }
        if (!self._wifiConnected || !self._wifiSSID) return 0;
        var hotspot = _findHotspot(self._wifiSSID);
        return hotspot ? hotspot.channel : 0;
      },

      wifiEncryptionType: function(idx) {
        var scan = self._wifiScanResults || [];
        if (idx >= 0 && idx < scan.length) return scan[idx].authType;
        return 0;
      },

      wifiBSSIDstr: function(idx) {
        var scan = self._wifiScanResults || [];
        if (idx >= 0 && idx < scan.length) return scan[idx].bssid || '00:00:00:00:00:00';
        return '00:00:00:00:00:00';
      },

      wifiScanDelete: function() {
        self._wifiScanResults = [];
      },

      wifiMacAddress: function(macOut) {
        var idx = self.boardIndex || 0;
        var mac = '24:0A:C4:11:22:' + (0x33 + idx).toString(16).toUpperCase().padStart(2, '0');
        var canvas = window.CircuitCanvas;
        if (canvas) {
          var b = typeof canvas.getBoardInstByIndex === 'function'
            ? canvas.getBoardInstByIndex(idx)
            : (typeof canvas.getBoardInst === 'function' ? canvas.getBoardInst() : null);
          if (b && b.props && b.props.mac) {
            mac = b.props.mac;
          }
        }
        if (macOut && (Array.isArray(macOut) || (typeof macOut === 'object' && 'length' in macOut))) {
          var parts = mac.split(':').map(function(h) { return parseInt(h, 16) || 0; });
          for (var i = 0; i < 6; i++) {
            macOut[i] = parts[i] || 0;
          }
        }
        return mac;
      },
    };
  },
};
