/**
 * PubSubClient Library Plugin metadata & MQTT status constants for ArduSim.
 * Core PubSubClient class runtime & transpilation are provided natively by js/simulator.js.
 */
window.ArduinoLibs = window.ArduinoLibs || {};
window.ArduinoLibs['PubSubClient'] = {
  classes: ['PubSubClient'],
  includes: ['<PubSubClient.h>'],
  transpile: [],
  constants: {
    MQTT_CONNECTION_TIMEOUT: -4,
    MQTT_CONNECTION_LOST: -3,
    MQTT_CONNECT_FAILED: -2,
    MQTT_DISCONNECTED: -1,
    MQTT_CONNECTED: 0,
    MQTT_CONNECT_BAD_PROTOCOL: 1,
    MQTT_CONNECT_BAD_CLIENT_ID: 2,
    MQTT_CONNECT_UNAVAILABLE: 3,
    MQTT_CONNECT_BAD_CREDENTIALS: 4,
    MQTT_CONNECT_UNAUTHORIZED: 5,
    MQTTQOS0: 0,
    MQTTQOS1: 1,
    MQTTQOS2: 2,
  },
  constructor: null,
  runtime: function () { return {}; },
};
