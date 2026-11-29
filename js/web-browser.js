/* -------------------------------------------------------
   web-browser.js — Web Browser Panel
   Renders HTML served by the simulated ESP32 WebServer.
   Intercepts link clicks and routes them back to the
   simulated server so GPIO changes happen on click.
   ------------------------------------------------------- */

'use strict';

class WebBrowser {
  constructor() {
    this.iframe   = document.getElementById('webbrowser-iframe');
    this.addrBar  = document.getElementById('webbrowser-url');
    this.statusEl = document.getElementById('webbrowser-status');
    this.refreshBtn = document.getElementById('btn-webbrowser-refresh');
    this.autoBtn    = document.getElementById('btn-webbrowser-auto');
    this.clearBtn   = document.getElementById('btn-webbrowser-clear');
    this._lastContent = '';
    this._lastUrl = '';
    this._autoRefresh = false;
    this._autoTimer = null;
    this._metaRefreshTimer = null;
    this._activeSockets = new Set();

    this._bind();
  }

  _bind() {
    this.refreshBtn?.addEventListener('click', () => this._refresh());
    this.autoBtn?.addEventListener('click', () => this.toggleAutoRefresh());
    this.clearBtn?.addEventListener('click', () => this.clear());

    if (this.addrBar) {
      this.addrBar.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this._navigate(this.addrBar.value);
        }
      });
    }
  }

  _navigate(rawUrl) {
    if (!rawUrl) return;
    var path = rawUrl.trim();
    var targetBoardIndex = null;
    try {
      if (path.startsWith('http://') || path.startsWith('https://')) {
        var u = new URL(path);
        var host = (u.hostname || '').toLowerCase();
        if (host.endsWith('.local') && typeof window !== 'undefined' && window._mdnsRegistry) {
          var mdns = window._mdnsRegistry.get(host.replace(/\.local$/, ''));
          if (mdns) targetBoardIndex = mdns.boardIndex;
        }
        path = u.pathname + (u.search || '');
      }
    } catch (_) {}
    if (!path.startsWith('/')) path = '/' + path;
    var sim = (window.parent && window.parent.ArduinoSim) || window.ArduinoSim || (window.App && window.App.sim);
    if (targetBoardIndex === 1 && window.App && window.App.sim2) {
      sim = window.App.sim2;
    }
    if (sim && sim._web && typeof sim._web._triggerRoute === 'function') {
      sim._web._triggerRoute(path);
    }
  }

  toggleAutoRefresh(forceState) {
    if (forceState !== undefined) {
      this._autoRefresh = !!forceState;
    } else {
      this._autoRefresh = !this._autoRefresh;
    }
    if (this._autoTimer) {
      clearInterval(this._autoTimer);
      this._autoTimer = null;
    }
    if (this._autoRefresh) {
      this._autoTimer = setInterval(() => {
        var sim = (window.parent && window.parent.ArduinoSim) || window.ArduinoSim || (window.App && window.App.sim);
        if (sim && sim._web && typeof sim._web._triggerRoute === 'function') {
          sim._web._triggerRoute(this._lastUrl || '/');
        }
      }, 1000);
    }
    if (this.autoBtn) {
      this.autoBtn.textContent = this._autoRefresh ? 'Auto: ON' : 'Auto: OFF';
      this.autoBtn.style.color = this._autoRefresh ? 'var(--run-color, #4CAF50)' : '';
      this.autoBtn.style.borderColor = this._autoRefresh ? 'var(--run-color, #4CAF50)' : '';
    }
  }

  stopTimers() {
    if (this._metaRefreshTimer) {
      clearTimeout(this._metaRefreshTimer);
      this._metaRefreshTimer = null;
    }
    if (this._autoTimer) {
      clearInterval(this._autoTimer);
      this._autoTimer = null;
    }
    this._autoRefresh = false;
    if (this.autoBtn) {
      this.autoBtn.textContent = 'Auto: OFF';
      this.autoBtn.style.color = '';
      this.autoBtn.style.borderColor = '';
    }
  }

  _scheduleMetaRefresh(html) {
    if (this._metaRefreshTimer) {
      clearTimeout(this._metaRefreshTimer);
      this._metaRefreshTimer = null;
    }
    if (!html || typeof html !== 'string') return;
    var match = html.match(/<meta\s+[^>]*http-equiv=["']?refresh["']?[^>]*content=["']?(\d+)[^"'>]*["']?/i)
             || html.match(/<meta\s+[^>]*content=["']?(\d+)[^"'>]*["']?[^>]*http-equiv=["']?refresh["']?/i);
    if (match && match[1]) {
      var sec = parseInt(match[1], 10);
      if (sec > 0 && !this._autoRefresh) {
        this._metaRefreshTimer = setTimeout(() => {
          this._refresh();
        }, sec * 1000);
      }
    }
  }

  _closeActiveSockets() {
    if (!this._activeSockets) return;
    this._activeSockets.forEach(function(sock) {
      try { sock.close(); } catch (_) {}
    });
    this._activeSockets.clear();
  }

  render(resp) {
    if (!resp || !resp.content) return;
    this._closeActiveSockets();

    this._lastContent = resp.content;
    this._lastUrl = resp.url || '/';

    if (this.addrBar) {
      var ip = '192.168.4.1';
      try {
        var canvas = window.CircuitCanvas;
        if (canvas && Array.isArray(canvas.components)) {
          var wifi = canvas.components.find(function (c) { return c.type === 'wifi_module'; });
          if (wifi && wifi.props && wifi.props.ipAddress) ip = wifi.props.ipAddress;
        }
      } catch (_) {}
      this.addrBar.value = 'http://' + ip + this._lastUrl;
    }

    if (this.statusEl) {
      this.statusEl.textContent = resp.code + ' ' + resp.type;
      this.statusEl.style.color = resp.code >= 200 && resp.code < 400
        ? 'var(--run-color)' : 'var(--stop-color)';
    }

    if (this.iframe) {
      try {
        var doc = this.iframe.contentDocument || this.iframe.contentWindow.document;
        doc.open();
        this._installShims(this.iframe.contentWindow);
        doc.write(resp.content);
        doc.close();
        this._injectLinkInterceptor();
      } catch (e) {
        try {
          if (this.iframe.src && this.iframe.src.startsWith('blob:')) {
            URL.revokeObjectURL(this.iframe.src);
          }
          var self = this;
          var blob = new Blob([resp.content], { type: 'text/html' });
          this.iframe.onload = function() { self._injectLinkInterceptor(); };
          this.iframe.src = URL.createObjectURL(blob);
        } catch (e2) {
          // silently fail
        }
      }
    }

    this._scheduleMetaRefresh(resp.content);
  }

  _injectLinkInterceptor() {
    try {
      var doc = this.iframe.contentDocument || this.iframe.contentWindow.document;
      if (!doc) return;

      var getSim = function() {
        return (window.parent && window.parent.ArduinoSim) ||
               window.ArduinoSim ||
               (window.parent && window.parent.App && window.parent.App.sim) ||
               (window.App && window.App.sim);
      };

      doc.addEventListener('click', function(e) {
        var link = e.target.closest('a');
        var btn = e.target.closest('button, input[type="button"], input[type="submit"]');
        var href = null;

        if (link) {
          href = link.getAttribute('href');
        } else if (btn) {
          href = btn.getAttribute('data-href') || btn.getAttribute('formaction');
          if (!href) {
            var onclick = btn.getAttribute('onclick') || '';
            var m = onclick.match(/(?:location\.href|window\.location)\s*=\s*['"]([^'"]+)['"]/);
            if (m) href = m[1];
          }
        }

        if (!href || href.startsWith('http') || href.startsWith('#')) return;

        e.preventDefault();
        e.stopPropagation();

        var sim = getSim();
        if (sim && typeof sim._emitWebNavigate === 'function') {
          sim._emitWebNavigate(href);
        }
      }, true);

      doc.addEventListener('submit', function(e) {
        var form = e.target;
        var action = form.getAttribute('action') || '/';
        if (action.startsWith('http')) return;
        e.preventDefault();
        e.stopPropagation();

        var sim = getSim();
        if (sim && typeof sim._emitWebNavigate === 'function') {
          sim._emitWebNavigate(action);
        }
      }, true);

      var win = this.iframe.contentWindow;
      this._installShims(win);
    } catch (e) {
      // cross-origin — ignore
    }
  }

  _installShims(win) {
    if (!win) return;
    var getSim = function() {
      return (window.parent && window.parent.ArduinoSim) ||
             window.ArduinoSim ||
             (window.parent && window.parent.App && window.parent.App.sim) ||
             (window.App && window.App.sim);
    };

    if (!win.__fetchIntercepted) {
      win.__fetchIntercepted = true;
      win.fetch = function(input) {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        var sim = getSim();
        if (sim && sim._web && sim._web._triggerRoute) {
          sim._web._triggerRoute(url, { ajax: true });
        }
        // Wait for the handler to execute and produce a response
        return new Promise(function(resolve) {
          var checks = 0;
          var poll = function() {
            var resp = (sim && sim._webResp) || null;
            if (resp || checks++ > 20) {
              resolve(new Response((resp && resp.content) || 'OK', {
                status: (resp && resp.code) || 200,
                headers: { 'Content-Type': (resp && resp.type) || 'text/plain' }
              }));
            } else {
              setTimeout(poll, 10);
            }
          };
          poll();
        });
      };
    }

    var browserInst = this;
    var parentWin = (window.parent && window.parent._wsBus) ? window.parent : window;
    if (!win.__wsIntercepted && parentWin._wsBus) {
      win.__wsIntercepted = true;
      var NativeWS = win.WebSocket || window.WebSocket;
      win.WebSocket = function SimulatedWebSocket(url, protocols) {
        var urlStr = String(url || '');
        var port = 81;
        var m = urlStr.match(/^wss?:\/\/[^/:]+(?::(\d+))?/i);
        if (m && m[1]) port = parseInt(m[1], 10) || 81;
        else if (/^wss:/i.test(urlStr)) port = 443;
        else if (/^ws:/i.test(urlStr)) port = 80;

        var bus = parentWin._wsBus;
        var hasSimServer = bus && bus.servers && bus.servers[port];
        if (!hasSimServer && NativeWS && !/192\.168\.|10\.|127\.0\.0\.1|localhost|esp32/i.test(urlStr)) {
          return protocols !== undefined ? new NativeWS(urlStr, protocols) : new NativeWS(urlStr);
        }

        var sock = this;
        sock.url = urlStr;
        sock.port = port;
        sock.readyState = 0; // CONNECTING
        sock.clientNum = 0;
        if (browserInst && browserInst._activeSockets) browserInst._activeSockets.add(sock);
        sock.onopen = null;
        sock.onmessage = null;
        sock.onclose = null;
        sock.onerror = null;
        var listeners = { open: [], message: [], close: [], error: [] };

        function emit(type, ev) {
          var handler = sock['on' + type];
          if (typeof handler === 'function') {
            try { handler.call(sock, ev); } catch (_) {}
          }
          (listeners[type] || []).forEach(function(fn) {
            try { fn.call(sock, ev); } catch (_) {}
          });
        }

        sock.addEventListener = function(type, fn) {
          if (listeners[type] && typeof fn === 'function') listeners[type].push(fn);
        };
        sock.removeEventListener = function(type, fn) {
          if (listeners[type]) listeners[type] = listeners[type].filter(function(f) { return f !== fn; });
        };
        sock._receive = function(data) {
          if (sock.readyState !== 1) return;
          emit('message', { data: String(data) });
        };
        sock.send = function(data) {
          if (sock.readyState !== 1) return;
          var payloadStr = String(data != null ? data : '');
          var srv = bus && bus.servers && bus.servers[sock.port];
          if (parentWin.NetworkPacketBus) {
            parentWin.NetworkPacketBus.logPacket({
              protocol: 'ws',
              from: 'Browser Client',
              to: 'ESP32_' + ((srv && srv._sim && srv._sim.boardIndex) || 0) + ' (:' + sock.port + ')',
              fromBoard: 'browser',
              toBoard: (srv && srv._sim && srv._sim.boardIndex) || 0,
              payload: payloadStr,
              len: payloadStr.length,
              status: 'OK',
              meta: { port: sock.port, clientNum: sock.clientNum, type: 'TEXT', direction: 'RX' }
            });
          }
          if (srv && typeof srv.onEventCb === 'function') {
            try {
              var res = srv.onEventCb(sock.clientNum, 3, payloadStr, payloadStr.length);
              if (res && typeof res.catch === 'function') res.catch(function() {});
            } catch (_) {}
          }
        };
        sock.close = function() {
          if (sock.readyState === 3) return;
          sock.readyState = 3; // CLOSED
          if (bus && bus.browserSockets) bus.browserSockets.delete(sock);
          var srv = bus && bus.servers && bus.servers[sock.port];
          if (srv && srv.browserClients) srv.browserClients.delete(sock);
          emit('close', { code: 1000, reason: 'Closed', wasClean: true });
        };

        var attempts = 0;
        function tryConnect() {
          var srv = bus && bus.servers && bus.servers[port];
          if (srv) {
            if (!srv.browserClients) srv.browserClients = new Set();
            sock.clientNum = srv.browserClients.size;
            srv.browserClients.add(sock);
            if (bus.browserSockets) bus.browserSockets.add(sock);
            sock.readyState = 1; // OPEN
            emit('open', {});
            if (typeof srv.onEventCb === 'function') {
              try {
                var res = srv.onEventCb(sock.clientNum, 2, 'Connected: WebBrowser', 21);
                if (res && typeof res.catch === 'function') res.catch(function() {});
              } catch (_) {}
            }
          } else if (attempts++ < 20) {
            setTimeout(tryConnect, 25);
          } else {
            sock.readyState = 3;
            emit('error', { message: 'WebSocket server not listening on port ' + port });
            emit('close', { code: 1006, reason: 'Connection failed', wasClean: false });
          }
        }
        setTimeout(tryConnect, 10);
      };
      win.WebSocket.CONNECTING = 0;
      win.WebSocket.OPEN = 1;
      win.WebSocket.CLOSING = 2;
      win.WebSocket.CLOSED = 3;
    }
  }

  _refresh() {
    var sim = (window.parent && window.parent.ArduinoSim) || window.ArduinoSim || (window.App && window.App.sim);
    if (sim && sim._web && typeof sim._web._triggerRoute === 'function') {
      sim._web._triggerRoute(this._lastUrl || '/');
      return;
    }

    if (this._lastContent && this.iframe) {
      try {
        var doc = this.iframe.contentDocument || this.iframe.contentWindow.document;
        doc.open();
        this._installShims(this.iframe.contentWindow);
        doc.write(this._lastContent);
        doc.close();
        this._injectLinkInterceptor();
      } catch (e) {
        try {
          if (this.iframe.src && this.iframe.src.startsWith('blob:')) {
            URL.revokeObjectURL(this.iframe.src);
          }
          var blob = new Blob([this._lastContent], { type: 'text/html' });
          this.iframe.src = URL.createObjectURL(blob);
        } catch (e2) {
          // ignore
        }
      }
    }
  }

  clear() {
    this.stopTimers();
    this._closeActiveSockets();
    if (this.iframe) {
      try {
        var doc = this.iframe.contentDocument || this.iframe.contentWindow.document;
        doc.open();
        doc.write('');
        doc.close();
      } catch (e) {
        if (this.iframe.src && this.iframe.src.startsWith('blob:')) {
          URL.revokeObjectURL(this.iframe.src);
        }
        this.iframe.src = 'about:blank';
      }
    }
    if (this.addrBar) this.addrBar.value = 'about:blank';
    if (this.statusEl) {
      this.statusEl.textContent = 'No response';
      this.statusEl.style.color = '';
    }
    this._lastContent = '';
    this._lastUrl = '';
  }
}

window.WebBrowserClass = WebBrowser;
