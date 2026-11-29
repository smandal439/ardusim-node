// js/libraries/littlefs.js — LittleFS & SPIFFS Flash Filesystem Plugin for ESP32
//
// Provides an in-memory flash filesystem (per board instance) for ESP32 sketches.
// Supports: LittleFS, SPIFFS, FILE_READ, FILE_WRITE, FILE_APPEND, File methods.
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['LittleFS'] = {
  classes: ['File'],
  includes: ['<LittleFS.h>', '<SPIFFS.h>', '<FS.h>'],
  priority: 30,

  transpile: [
    [/\bLittleFS\./g, '_a.littlefs.'],
    [/\bSPIFFS\./g, '_a.spiffs.'],
    // Keep fs::File or File declarations working cleanly
    [/\bfs::File\b/g, 'File'],
  ],

  constants: {
    FILE_READ: 'r',
    FILE_WRITE: 'w',
    FILE_APPEND: 'a',
  },

  runtime: function(self) {
    function makeFs(tag, totalSize) {
      if (!self._flashFs) self._flashFs = {};
      if (!self._flashFs[tag]) {
        self._flashFs[tag] = {
          mounted: false,
          files: new Map(),
          dirs: new Set(['/']),
        };
      }
      var store = self._flashFs[tag];

      function normPath(p) {
        var s = String(p || '/').replace(/\\/g, '/');
        if (!s.startsWith('/')) s = '/' + s;
        s = s.replace(/\/+/g, '/');
        if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
        return s;
      }

      function makeFileHandle(path, mode) {
        var norm = normPath(path);
        var isDir = store.dirs.has(norm);
        var m = String(mode || 'r').toLowerCase();
        var isWrite = m === 'w' || m === 'w+' || m === 'write';
        var isAppend = m === 'a' || m === 'a+' || m === 'append';

        if (!isDir) {
          if (isWrite) {
            store.files.set(norm, '');
          } else if (isAppend) {
            if (!store.files.has(norm)) store.files.set(norm, '');
          } else {
            if (!store.files.has(norm)) return null;
          }
        }

        var pos = isAppend ? (store.files.get(norm) || '').length : 0;
        var closed = false;
        var dirEntries = null;
        var dirIdx = 0;

        if (isDir) {
          dirEntries = [];
          var prefix = norm === '/' ? '/' : norm + '/';
          store.files.forEach(function(_val, fPath) {
            if (fPath.startsWith(prefix)) {
              var rel = fPath.slice(prefix.length);
              if (rel && !rel.includes('/')) dirEntries.push(fPath);
            }
          });
          store.dirs.forEach(function(dPath) {
            if (dPath !== '/' && dPath.startsWith(prefix)) {
              var rel = dPath.slice(prefix.length);
              if (rel && !rel.includes('/')) dirEntries.push(dPath);
            }
          });
        }

        function content() {
          return store.files.get(norm) || '';
        }

        function writeStr(str) {
          if (closed || isDir || (!isWrite && !isAppend)) return 0;
          var cur = content();
          var text = String(str);
          if (isAppend || pos >= cur.length) {
            cur = cur + text;
            pos = cur.length;
          } else {
            cur = cur.slice(0, pos) + text + cur.slice(pos + text.length);
            pos += text.length;
          }
          store.files.set(norm, cur);
          return text.length;
        }

        return {
          name: function() {
            var idx = norm.lastIndexOf('/');
            return idx >= 0 ? norm.slice(idx + 1) || '/' : norm;
          },
          path: function() { return norm; },
          isDirectory: function() { return isDir; },
          size: function() { return isDir ? 0 : content().length; },
          position: function() { return pos; },
          seek: function(newPos) {
            var p = Math.max(0, Math.min(content().length, Number(newPos) || 0));
            pos = p;
            return true;
          },
          available: function() {
            if (closed || isDir) return 0;
            return Math.max(0, content().length - pos);
          },
          peek: function() {
            var c = content();
            return pos < c.length ? c.charCodeAt(pos) : -1;
          },
          read: function(buf, len) {
            if (closed || isDir) return -1;
            var c = content();
            if (buf !== undefined && len !== undefined) {
              var n = Math.min(Number(len) || 0, Math.max(0, c.length - pos));
              for (var i = 0; i < n; i++) {
                buf[i] = c.charCodeAt(pos + i);
              }
              pos += n;
              return n;
            }
            if (pos >= c.length) return -1;
            return c.charCodeAt(pos++);
          },
          readString: function() {
            if (closed || isDir) return '';
            var c = content();
            var out = c.slice(pos);
            pos = c.length;
            return out;
          },
          readStringUntil: function(term) {
            if (closed || isDir) return '';
            var t = typeof term === 'number' ? String.fromCharCode(term) : String(term);
            var c = content();
            var idx = c.indexOf(t, pos);
            if (idx === -1) {
              var rem = c.slice(pos);
              pos = c.length;
              return rem;
            }
            var out = c.slice(pos, idx);
            pos = idx + t.length;
            return out;
          },
          write: function(data, len) {
            if (typeof data === 'number' && len === undefined) {
              return writeStr(String.fromCharCode(data & 0xFF));
            }
            if (Array.isArray(data) || ArrayBuffer.isView(data)) {
              var limit = len !== undefined ? Math.min(len, data.length) : data.length;
              var out = '';
              for (var i = 0; i < limit; i++) out += String.fromCharCode(data[i] & 0xFF);
              return writeStr(out);
            }
            var s = String(data);
            return writeStr(len !== undefined ? s.slice(0, Number(len)) : s);
          },
          print: function(val) { return writeStr(val === undefined ? '' : String(val)); },
          println: function(val) { return writeStr((val === undefined ? '' : String(val)) + '\n'); },
          printf: function(fmt) {
            var args = Array.prototype.slice.call(arguments, 1);
            var idx = 0;
            var text = String(fmt).replace(/%([-+# 0]*)(\d*)(?:\.(\d+))?([dusfxXeEgGoc%])/g, function(_, _f, _w, prec, spec) {
              if (spec === '%') return '%';
              var v = args[idx++];
              if (v === undefined) return '';
              if (spec === 'f') return Number(v).toFixed(prec !== undefined ? Number(prec) : 6);
              if (spec === 'd' || spec === 'u') return String(Math.trunc(Number(v)));
              if (spec === 'x') return Math.round(Number(v)).toString(16);
              if (spec === 'X') return Math.round(Number(v)).toString(16).toUpperCase();
              return String(v);
            });
            return writeStr(text);
          },
          openNextFile: function() {
            if (!isDir || !dirEntries || dirIdx >= dirEntries.length) return null;
            return makeFileHandle(dirEntries[dirIdx++], 'r');
          },
          rewindDirectory: function() { dirIdx = 0; },
          flush: function() {},
          close: function() { closed = true; },
        };
      }

      return {
        begin: function(formatOnFail) {
          store.mounted = true;
          self._serialLog('[' + tag + '] Mounted flash filesystem' + (formatOnFail ? ' (formatOnFail)' : '') + '\n', 'system');
          return true;
        },
        end: function() { store.mounted = false; },
        format: function() {
          store.files.clear();
          store.dirs.clear();
          store.dirs.add('/');
          return true;
        },
        exists: function(path) {
          if (!store.mounted) return false;
          var norm = normPath(path);
          return store.files.has(norm) || store.dirs.has(norm);
        },
        open: function(path, mode) {
          if (!store.mounted) return null;
          return makeFileHandle(path, mode);
        },
        remove: function(path) {
          if (!store.mounted) return false;
          return store.files.delete(normPath(path));
        },
        rename: function(from, to) {
          if (!store.mounted) return false;
          var f = normPath(from);
          var t = normPath(to);
          if (!store.files.has(f)) return false;
          store.files.set(t, store.files.get(f));
          store.files.delete(f);
          return true;
        },
        mkdir: function(path) {
          if (!store.mounted) return false;
          store.dirs.add(normPath(path));
          return true;
        },
        rmdir: function(path) {
          if (!store.mounted) return false;
          var norm = normPath(path);
          if (norm === '/') return false;
          return store.dirs.delete(norm);
        },
        totalBytes: function() { return totalSize; },
        usedBytes: function() {
          var total = 0;
          store.files.forEach(function(val) { total += val.length; });
          return total;
        },
      };
    }

    return {
      littlefs: makeFs('LittleFS', 1507328),
      spiffs: makeFs('SPIFFS', 1507328),
    };
  },
};
