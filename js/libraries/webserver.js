window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['WebServer'] = {
  classes: ['WebServer'],
  includes: ['<ESP8266WebServer.h>', '<WebServer.h>'],
  constructor: function(port) {
    return { __webserver: true, port: port };
  },
  transpile: [
    [/(\w+)\.begin\s*\(\s*\)/g, '_a.serverBegin($1)'],
    [/(\w+)\.on\(/g, '_a.serverOn($1, '],
    [/(\w+)\.send_P\(/g, '_a.serverSendP($1, '],
    [/(\w+)\.sendHeader\(/g, '_a.serverSendHeader($1, '],
    [/(\w+)\.sendContent\(/g, '_a.serverSendContent($1, '],
    [/(\w+)\.setContentLength\(/g, '_a.serverSetContentLength($1, '],
    [/(\w+)\.send\(/g, '_a.serverSend($1, '],
    [/(\w+)\.hasArg\(/g, '_a.serverHasArg($1, '],
    [/(\w+)\.arg\(/g, '_a.serverArg($1, '],
    [/(\w+)\.handleClient\(/g, '_a.serverHandleClient($1, '],
  ],
  constants: {
    HTTP_GET: 'GET',
    HTTP_POST: 'POST',
    HTTP_PUT: 'PUT',
    HTTP_DELETE: 'DELETE',
    HTTP_HEAD: 'HEAD',
    HTTP_OPTIONS: 'OPTIONS',
    HTTP_PATCH: 'PATCH',
    HTTP_ANY: 'ANY',
  },
  runtime: function(self) {
    function _normalizeResponse(code, type, content, len) {
      var mime = String(type || 'text/plain');
      var resp = { code: Number(code) || 200, type: mime, content: '', bytes: null, dataUrl: '' };
      var media = (typeof window !== 'undefined' && window.EspCamMedia) ? window.EspCamMedia : null;

      if (content && typeof content === 'object' && content.buf instanceof Uint8Array) {
        var b = content.buf;
        if (typeof len === 'number' && len >= 0 && len < b.length) b = b.subarray(0, len);
        resp.bytes = b;
        resp.dataUrl = content._dataUrl || b._dataUrl || (media ? media.bytesToDataUrl(b, mime) : '');
        resp.width = content.width;
        resp.height = content.height;
        return resp;
      }

      if (content instanceof Uint8Array) {
        var slice = (typeof len === 'number' && len >= 0 && len < content.length) ? content.subarray(0, len) : content;
        resp.bytes = slice;
        resp.dataUrl = content._dataUrl || (media ? media.bytesToDataUrl(slice, mime) : '');
        return resp;
      }

      var str = String(content || '');
      if (mime.indexOf('image/') === 0 && str.indexOf('data:image/') === 0) {
        resp.dataUrl = str;
        return resp;
      }
      resp.content = str;
      return resp;
    }

    function _shouldEmitToBrowser(resp) {
      if (!resp) return false;
      if (resp.type.indexOf('html') !== -1 && resp.content) return true;
      if (resp.type.indexOf('image/') === 0 && (resp.dataUrl || resp.bytes)) return true;
      if (resp.type.indexOf('multipart/') === 0 && (resp.dataUrl || resp.bytes)) return true;
      return false;
    }

    function _serveRootPage(cfg) {
      if (!cfg.routes.length) return;
      var rootRoute = cfg.routes[0];
      self._webResp = null;
      cfg._routeParams = {};
      Promise.resolve()
        .then(function() { return rootRoute.handler(); })
        .then(function() {
          var resp = self._webResp || { code: 200, type: 'text/html', content: '' };
          if (_shouldEmitToBrowser(resp) && self._emitWebPage) {
            self._emitWebPage({
              code: resp.code,
              type: resp.type,
              content: resp.content,
              bytes: resp.bytes,
              dataUrl: resp.dataUrl,
              url: rootRoute.path,
              method: rootRoute.method,
            });
          }
        })
        .catch(function(e) {
          if (self._serialLog) self._serialLog('[WebServer] Root page error: ' + (e && e.message ? e.message : e) + '\n', 'system');
        });
    }

    return {
      serverBegin: function(server) {
        if (server && server.__wifiServer && typeof server.begin === 'function') {
          return server.begin();
        }
        if (server && (server.__wsServer || server.__wsClient)) {
          return typeof self._wsBegin === 'function' ? self._wsBegin(server) : undefined;
        }
        self._serialLog('[WebServer] Server started on port ' + (server && server.port ? server.port : 80) + '\n', 'system');
        var cfg = self._web;
        if (cfg) cfg._started = true;
      },
      serverOn: function(server, path, m3, m4) {
        var cfg = (self._web = self._web || { port: 80, routes: [], _pendingRequests: [] });
        var handler = typeof m3 === 'function' ? m3 : m4;
        var method = typeof m3 === 'function' ? 'GET' : String(m3 || 'GET').replace('HTTP_', '');
        if (typeof handler === 'function') {
          cfg.routes.push({ path: String(path), method: method, handler: handler });
          self._serialLog('[WebServer] Route registered: ' + method + ' ' + path + '\n', 'system');
        } else {
          self._serialLog('[WebServer] on("' + path + '"): handler is not a function - route ignored\n', 'system');
        }
        if (!cfg._triggerRoute) {
          cfg._triggerRoute = function(targetPath, opts) {
            var isAjax = !!(opts && opts.ajax);
            var isRaw = !!(opts && opts.raw);
            var onResponse = (opts && typeof opts.onResponse === 'function') ? opts.onResponse : null;
            var cleanPath = targetPath;
            var params = {};
            var qIdx = targetPath.indexOf('?');
            if (qIdx !== -1) {
              cleanPath = targetPath.substring(0, qIdx);
              targetPath.substring(qIdx + 1).split('&').forEach(function(pair) {
                var kv = pair.split('=');
                if (kv[0]) params[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
              });
            }
            cfg._routeParams = params;
            for (var i = 0; i < cfg.routes.length; i++) {
              if (cfg.routes[i].path === cleanPath) {
                var route = cfg.routes[i];
                self._webResp = null;
                self._webHeaders = {};
                Promise.resolve()
                  .then(function() {
                    return route.handler();
                  })
                  .then(function() {
                    var resp = self._webResp || { code: 200, type: 'text/plain', content: '' };
                    if (!isRaw) {
                      self._serialLog('[WebServer] ' + route.method + ' ' + route.path + ' -> ' + resp.code + '\n', 'system');
                    }
                    if (!isRaw && typeof window !== 'undefined' && window.NetworkPacketBus) {
                      var byteLen = resp.bytes ? resp.bytes.length : (resp.content ? resp.content.length : 0);
                      window.NetworkPacketBus.logPacket({
                        protocol: 'http',
                        from: 'Client / WebBrowser',
                        to: 'WebServer (:' + (cfg.port || 80) + ')',
                        fromBoard: 0xFF,
                        toBoard: self.boardIndex || 0,
                        payload: route.method + ' ' + route.path + ' -> HTTP ' + resp.code + ' (' + resp.type + ', ' + byteLen + 'B)',
                        len: byteLen,
                        status: resp.code < 400 ? 'OK' : 'FAIL',
                        meta: { method: route.method, path: route.path, code: resp.code, type: resp.type }
                      });
                    }
                    if (onResponse) {
                      onResponse(resp);
                    }
                    if (!isRaw && _shouldEmitToBrowser(resp) && self._emitWebPage) {
                      self._emitWebPage({
                        code: resp.code,
                        type: resp.type,
                        content: resp.content,
                        bytes: resp.bytes,
                        dataUrl: resp.dataUrl,
                        url: route.path,
                        method: route.method,
                      });
                    } else if (!isRaw && !isAjax && cleanPath !== '/') {
                      // Navigation (link click): re-serve the dashboard so it
                      // reflects the state the handler just changed.
                      // AJAX (fetch) / raw media: leave the current page alone.
                      _serveRootPage(cfg);
                    }
                  })
                  .catch(function(e) {
                    if (onResponse) onResponse({ code: 500, type: 'text/plain', content: String(e && e.message ? e.message : e) });
                    self._serialLog('[WebServer] Trigger error (' + route.path + '): ' + (e && e.message ? e.message : e) + '\n', 'system');
                  });
                return;
              }
            }
            if (onResponse) onResponse({ code: 404, type: 'text/plain', content: 'Not Found' });
            self._serialLog('[WebServer] Route not found: ' + targetPath + '\n', 'system');
          };
        }
      },
      serverSend: function(server, code, type, content) {
        self._webResp = _normalizeResponse(code, type, content);
      },
      serverSendP: function(server, code, type, content, len) {
        self._webResp = _normalizeResponse(code, type, content, len);
      },
      serverSendHeader: function(server, name, value) {
        self._webHeaders = self._webHeaders || {};
        self._webHeaders[String(name)] = String(value);
      },
      serverSetContentLength: function(_server, _len) {
        // No-op stub for ESP32 chunked/content-length headers
      },
      serverSendContent: function(server, content) {
        if (!self._webResp) {
          self._webResp = { code: 200, type: 'text/html', content: '', bytes: null, dataUrl: '' };
        }
        if (content instanceof Uint8Array) {
          self._webResp.bytes = content;
          if (typeof window !== 'undefined' && window.EspCamMedia) {
            self._webResp.dataUrl = content._dataUrl || window.EspCamMedia.bytesToDataUrl(content, self._webResp.type);
          }
        } else {
          self._webResp.content += String(content || '');
        }
      },
      serverArg: function(server, name) {
        var cfg = self._web;
        if (cfg && cfg._routeParams && cfg._routeParams[name] !== undefined) {
          return cfg._routeParams[name];
        }
        return '';
      },
      serverHasArg: function(server, name) {
        var cfg = self._web;
        return !!(cfg && cfg._routeParams && cfg._routeParams[name] !== undefined);
      },
      serverHandleClient: function(server) {
        var cfg = self._web;
        if (!cfg || !cfg.routes.length) return;
        if (!cfg._pendingRequests) cfg._pendingRequests = [];
        if (cfg._pendingRequests.length > 0) {
          var req = cfg._pendingRequests.shift();
          self._webResp = null;
          cfg._routeParams = req.params;
          Promise.resolve()
            .then(function() { return req.route.handler(); })
            .then(function() {
              var resp = self._webResp || { code: 200, type: 'text/html', content: '' };
              if (self._serialLog) self._serialLog('[WebServer] ' + req.route.method + ' ' + req.route.path + ' -> ' + resp.code + ' (' + resp.type + ')\n', 'system');
              if (_shouldEmitToBrowser(resp) && self._emitWebPage) {
                self._emitWebPage({ code: resp.code, type: resp.type, content: resp.content, bytes: resp.bytes, dataUrl: resp.dataUrl, url: req.route.path, method: req.route.method });
              } else if (req.route.path !== '/' && !self._webResp) {
                _serveRootPage(cfg);
              }
            })
            .catch(function(e) {
              if (self._serialLog) self._serialLog('[WebServer] ' + req.route.method + ' ' + req.route.path + ' handler error: ' + (e && e.message ? e.message : e) + '\n', 'system');
            });
        } else if (!cfg._servedInitial && cfg._started) {
          cfg._servedInitial = true;
          _serveRootPage(cfg);
        }
      },
    };
  },
};
