'use strict';

/**
 * js/libraries/ble.js — ESP32 BLE (Bluetooth Low Energy) GATT Server Library Plugin for ArduSim
 *
 * Simulates the official ESP32 BLE Arduino library (Neil Kolban / espressif):
 *   - BLEDevice: init, createServer, getAdvertising, setPower, getAddress
 *   - BLEServer: createService, setCallbacks, getAdvertising, startAdvertising
 *   - BLEService: createCharacteristic, start, getUUID
 *   - BLECharacteristic: setValue, getValue, notify, indicate, setCallbacks, addDescriptor
 *   - BLE2902: standard Client Characteristic Configuration Descriptor (CCCD)
 *   - Global BLE Bus (window._bleBus) with live integration into NetworkPacketBus & Virtual Phone
 */

window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['BLE'] = {
  priority: 54,
  classes: ['BLEDevice', 'BLEServer', 'BLEService', 'BLECharacteristic', 'BLE2902'],
  includes: ['<BLEDevice.h>', '<BLEServer.h>', '<BLEUtils.h>', '<BLE2902.h>'],

  constructor: null,

  transpile: [
    // BLEDevice::init("Name") -> _a.bleInit("Name")
    [/\bBLEDevice::init\s*\(([^)]+)\)/g, '_a.bleInit($1)'],

    // BLEDevice::createServer() -> _a.bleCreateServer()
    [/\bBLEDevice::createServer\s*\(\s*\)/g, '_a.bleCreateServer()'],

    // BLEServer *pServer = ... -> var pServer = ...
    [/\bBLEServer\s*\*\s*(\w+)\s*=/g, 'var $1 ='],
    [/\bBLEService\s*\*\s*(\w+)\s*=/g, 'var $1 ='],
    [/\bBLECharacteristic\s*\*\s*(\w+)\s*=/g, 'var $1 ='],
    [/\bBLEAdvertising\s*\*\s*(\w+)\s*=/g, 'var $1 ='],

    // pServer->createService(UUID) -> _a.bleCreateService(pServer, UUID)
    [/\b(\w+)->createService\s*\(([^)]+)\)/g, '_a.bleCreateService($1, $2)'],

    // pService->createCharacteristic(UUID, props) -> _a.bleCreateCharacteristic(pService, UUID, props)
    [/\b(\w+)->createCharacteristic\s*\(([^)]+)\)/g, '_a.bleCreateCharacteristic($1, $2)'],

    // pCharacteristic->setValue(val) -> _a.bleSetValue(pCharacteristic, val)
    [/\b(\w+)->setValue\s*\(([^)]+)\)/g, '_a.bleSetValue($1, $2)'],

    // pCharacteristic->getValue() -> _a.bleGetValue(pCharacteristic)
    [/\b(\w+)->getValue\s*\(\s*\)/g, '_a.bleGetValue($1)'],

    // pCharacteristic->notify() -> _a.bleNotify(pCharacteristic)
    [/\b(\w+)->notify\s*\(\s*\)/g, '_a.bleNotify($1)'],

    // pCharacteristic->indicate() -> _a.bleNotify($1)
    [/\b(\w+)->indicate\s*\(\s*\)/g, '_a.bleNotify($1)'],

    // pCharacteristic->addDescriptor(new BLE2902()) -> _a.bleAddDescriptor($1)
    [/\b(\w+)->addDescriptor\s*\([^)]*\)/g, '_a.bleAddDescriptor($1)'],

    // pCharacteristic->setCallbacks(cb) -> _a.bleSetCallbacks($1, cb)
    [/\b(\w+)->setCallbacks\s*\(([^)]+)\)/g, '_a.bleSetCallbacks($1, $2)'],

    // pService->start() -> _a.bleStartService(pService)
    [/\b(\w+)->start\s*\(\s*\)/g, function(m, v) {
      return '_a.bleStart(' + v + ')';
    }],

    // pServer->getAdvertising() -> _a.bleGetAdvertising(pServer)
    [/\b(\w+)->getAdvertising\s*\(\s*\)/g, '_a.bleGetAdvertising($1)'],

    // BLEDevice::startAdvertising() -> _a.bleStartAdvertising()
    [/\bBLEDevice::startAdvertising\s*\(\s*\)/g, '_a.bleStartAdvertising()'],

    // BLECharacteristic::PROPERTY_xxx -> constants
    [/\bBLECharacteristic::PROPERTY_READ\b/g, '1'],
    [/\bBLECharacteristic::PROPERTY_WRITE\b/g, '2'],
    [/\bBLECharacteristic::PROPERTY_NOTIFY\b/g, '4'],
    [/\bBLECharacteristic::PROPERTY_INDICATE\b/g, '8'],
  ],

  constants: {
    BLE_PROPERTY_READ: 1,
    BLE_PROPERTY_WRITE: 2,
    BLE_PROPERTY_NOTIFY: 4,
    BLE_PROPERTY_INDICATE: 8,
  },

  runtime: function(self) {
    if (typeof window !== 'undefined') {
      window._bleBus = window._bleBus || {
        devices: {},
      };
    }

    const bus = (typeof window !== 'undefined' ? window._bleBus : { devices: {} });
    const boardIdx = self.boardIndex || 0;
    let _deviceName = 'ESP32_BLE';

    return {
      bleInit: function(name) {
        _deviceName = String(name || 'ESP32_BLE');
        self._serialLog(`[BLE] Initialized device: "${_deviceName}"\n`, 'system');
        bus.devices[boardIdx] = {
          name: _deviceName,
          services: {},
          advertising: false,
        };
      },

      bleCreateServer: function() {
        const srv = {
          __bleServer: true,
          boardIdx: boardIdx,
          name: _deviceName,
          services: {},
          advertising: {
            start: function() {
              self._a.bleStartAdvertising();
            }
          }
        };
        if (bus.devices[boardIdx]) bus.devices[boardIdx].server = srv;
        return srv;
      },

      bleCreateService: function(server, uuid) {
        const svcUUID = String(uuid || '0000180D-0000-1000-8000-00805F9B34FB').toUpperCase();
        const svc = {
          __bleService: true,
          uuid: svcUUID,
          characteristics: {},
        };
        if (server && server.services) server.services[svcUUID] = svc;
        if (bus.devices[boardIdx]) bus.devices[boardIdx].services[svcUUID] = svc;
        self._serialLog(`[BLE] Service created: ${svcUUID}\n`, 'system');
        return svc;
      },

      bleCreateCharacteristic: function(service, uuid, props) {
        const charUUID = String(uuid || '00002A37-0000-1000-8000-00805F9B34FB').toUpperCase();
        const ch = {
          __bleCharacteristic: true,
          uuid: charUUID,
          properties: Number(props) || 7,
          value: '',
          callbacks: null,
        };
        if (service && service.characteristics) service.characteristics[charUUID] = ch;
        self._serialLog(`[BLE] Characteristic created: ${charUUID} (props=${props})\n`, 'system');
        return ch;
      },

      bleSetValue: function(ch, val) {
        if (!ch) return;
        ch.value = String(val != null ? val : '');
      },

      bleGetValue: function(ch) {
        return ch ? ch.value : '';
      },

      bleNotify: function(ch) {
        if (!ch) return;
        const val = String(ch.value || '');
        self._serialLog(`[BLE NOTIFY] ${ch.uuid} -> "${val}"\n`, 'system');

        if (typeof window !== 'undefined' && window.NetworkPacketBus) {
          window.NetworkPacketBus.logPacket({
            protocol: 'ble',
            from: _deviceName,
            to: 'GATT Client (Smartphone)',
            fromBoard: boardIdx,
            toBoard: 'phone',
            payload: val,
            len: val.length,
            status: 'OK',
            meta: { uuid: ch.uuid, type: 'GATT_NOTIFICATION' }
          });
        }
      },

      bleAddDescriptor: function(ch) {
        return true;
      },

      bleSetCallbacks: function(ch, cb) {
        if (ch) ch.callbacks = cb;
      },

      bleStart: function(inst) {
        if (!inst) return;
        if (inst.__bleService) {
          self._serialLog(`[BLE] Service started: ${inst.uuid}\n`, 'system');
        } else if (inst.__bleServer) {
          self._a.bleStartAdvertising();
        }
      },

      bleGetAdvertising: function(server) {
        return {
          start: function() {
            self._a.bleStartAdvertising();
          }
        };
      },

      bleStartAdvertising: function() {
        self._serialLog(`[BLE] Advertising started as "${_deviceName}"\n`, 'system');
        if (bus.devices[boardIdx]) bus.devices[boardIdx].advertising = true;

        if (typeof window !== 'undefined' && window.NetworkPacketBus) {
          window.NetworkPacketBus.logPacket({
            protocol: 'ble',
            from: _deviceName,
            to: 'ADV_IND (Broadcast)',
            fromBoard: boardIdx,
            toBoard: 'all',
            payload: `ADV: Complete Local Name "${_deviceName}"`,
            len: _deviceName.length,
            status: 'OK',
            meta: { type: 'ADV_IND', deviceName: _deviceName }
          });
        }
      },
    };
  },
};
