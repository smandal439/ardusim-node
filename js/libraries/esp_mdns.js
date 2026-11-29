// js/libraries/esp_mdns.js — ESPmDNS Library Plugin for ESP32
//
// Supports: MDNS.begin(hostname), MDNS.addService, MDNS.addServiceTxt,
//           MDNS.queryService, MDNS.hostname(i), MDNS.IP(i), MDNS.port(i), MDNS.end()
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['ESPmDNS'] = {
  classes: [],
  includes: ['<ESPmDNS.h>'],
  priority: 45,

  transpile: [
    [/\bMDNS\.begin\s*\(/g, '_a.mdnsBegin('],
    [/\bMDNS\.end\s*\(/g, '_a.mdnsEnd('],
    [/\bMDNS\.addService\s*\(/g, '_a.mdnsAddService('],
    [/\bMDNS\.addServiceTxt\s*\(/g, '_a.mdnsAddServiceTxt('],
    [/\bMDNS\.queryService\s*\(/g, '_a.mdnsQueryService('],
    [/\bMDNS\.hostname\s*\(/g, '_a.mdnsHostname('],
    [/\bMDNS\.IP\s*\(/g, '_a.mdnsIP('],
    [/\bMDNS\.port\s*\(/g, '_a.mdnsPort('],
    [/\bMDNS\.enableArduino\s*\(/g, '_a.mdnsEnableArduino('],
    [/\bMDNS\.setInstanceName\s*\(/g, '_a.mdnsSetInstanceName('],
  ],

  constants: {},

  runtime: function(self) {
    if (!window._mdnsRegistry) window._mdnsRegistry = new Map();
    var registry = window._mdnsRegistry;
    var myHostname = null;
    var queryResults = [];

    return {
      mdnsBegin: function(hostname) {
        myHostname = String(hostname || 'esp32').replace(/\.local$/i, '').toLowerCase();
        var ip = self._wifiClientIP || '192.168.4.105';
        registry.set(myHostname, {
          hostname: myHostname,
          fqdn: myHostname + '.local',
          ip: ip,
          boardIndex: self.boardIndex || 0,
          services: [],
        });
        self._mdnsHostname = myHostname;
        self._serialLog('[ESPmDNS] Responder started: http://' + myHostname + '.local (' + ip + ')\n', 'system');
        return true;
      },
      mdnsEnd: function() {
        if (myHostname) registry.delete(myHostname);
        myHostname = null;
        self._mdnsHostname = null;
      },
      mdnsAddService: function(service, proto, port) {
        if (!myHostname) return false;
        var entry = registry.get(myHostname);
        if (entry) {
          entry.services.push({
            service: String(service || '').replace(/^_/, ''),
            proto: String(proto || 'tcp').replace(/^_/, ''),
            port: Number(port) || 80,
            txt: {},
          });
        }
        return true;
      },
      mdnsAddServiceTxt: function(service, _proto, key, value) {
        if (!myHostname) return false;
        var entry = registry.get(myHostname);
        if (entry) {
          var svcName = String(service || '').replace(/^_/, '');
          var svc = entry.services.find(function(s) { return s.service === svcName; });
          if (svc) svc.txt[String(key)] = String(value);
        }
        return true;
      },
      mdnsQueryService: function(service, proto) {
        var svcName = String(service || '').replace(/^_/, '');
        var protoName = String(proto || 'tcp').replace(/^_/, '');
        queryResults = [];
        registry.forEach(function(entry) {
          for (var i = 0; i < entry.services.length; i++) {
            var s = entry.services[i];
            if (s.service === svcName && s.proto === protoName) {
              queryResults.push({
                hostname: entry.hostname,
                ip: entry.ip,
                port: s.port,
              });
            }
          }
        });
        return queryResults.length;
      },
      mdnsHostname: function(idx) {
        var r = queryResults[Number(idx) || 0];
        return r ? r.hostname : '';
      },
      mdnsIP: function(idx) {
        var r = queryResults[Number(idx) || 0];
        return r ? r.ip : '0.0.0.0';
      },
      mdnsPort: function(idx) {
        var r = queryResults[Number(idx) || 0];
        return r ? r.port : 0;
      },
      mdnsEnableArduino: function() { return true; },
      mdnsSetInstanceName: function() {},
    };
  },
};
