/* -------------------------------------------------------
   remote-control.js — Simulator-side MQTT bridge
   Creates a dedicated MQTT connection to relay pin
   commands between a phone remote and the simulator.
   ------------------------------------------------------- */

'use strict';

class RemoteControl {
  constructor() {
    this.client = null;
    this.ws = null;
    this.transport = null; // 'ws' | 'mqtt'
    this.sessionId = null;
    this.connected = false;
    this._onStateUpdate = null; // callback(url, sessionId)
    this._onDisconnect = null;
    this._broker = null;
  }

  _getBrokerUrl() {
    if (this._broker) return this._broker;
    const cfg = window.ArduSimMQTT || {};
    return cfg.url || 'wss://broker.hivemq.com:8884/mqtt';
  }

  _canUseLocalWs() {
    if (this._broker) return false;
    const cfg = window.ArduSimMQTT || {};
    if (cfg.url) return false;
    return typeof window.WebSocket === 'function' && window.location.protocol !== 'file:';
  }

  start(sessionId) {
    if (this.client || this.ws) this.stop();
    if (!sessionId) return;

    this.sessionId = sessionId;

    if (this._canUseLocalWs()) {
      this._startWebSocket(sessionId);
      return;
    }

    this._startMqtt(sessionId);
  }

  _startWebSocket(sessionId) {
    const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${scheme}://${window.location.host}/ws/remote?session=${encodeURIComponent(sessionId)}&role=sim`;
    let opened = false;

    try {
      const ws = new window.WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        opened = true;
        this.transport = 'ws';
        this.connected = true;
        console.log('[Remote] Connected to local WebSocket hub, session:', sessionId);
        this._notifyState();
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this._handleMessage(data);
        } catch { /* ignore malformed */ }
      };

      ws.onerror = () => {
        if (!opened && this.sessionId === sessionId) {
          this.ws = null;
          this.connected = false;
          this._startMqtt(sessionId);
        }
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
          this.connected = false;
        }
      };
    } catch {
      this._startMqtt(sessionId);
    }
  }

  _startMqtt(sessionId) {
    if (typeof window.mqtt !== 'function') return;

    const clientId = `ArduSimRC_${Math.random().toString(36).slice(2, 18)}`;

    try {
      this.client = window.mqtt.connect(this._getBrokerUrl(), {
        clientId,
        clean: true,
        connectTimeout: 10000,
        reconnectPeriod: 5000,
        keepalive: 30,
      });
    } catch (e) {
      console.warn('[Remote] MQTT connect failed:', e);
      return;
    }

    this.client.on('connect', () => {
      this.transport = 'mqtt';
      this.connected = true;
      console.log('[Remote] Connected to broker, session:', sessionId);
      this.client.subscribe(`ardusim/cmd/${sessionId}`);
      this.client.subscribe(`ardusim/serial/${sessionId}`);
      this._notifyState();
    });

    this.client.on('message', (_topic, payload) => {
      const msg = payload.toString();
      try {
        const data = JSON.parse(msg);
        this._handleMessage(data);
      } catch { /* ignore malformed */ }
    });

    this.client.on('error', (err) => {
      console.warn('[Remote] MQTT error:', err.message);
    });

    this.client.on('close', () => {
      this.connected = false;
    });
  }

  _handleMessage(data) {
    const sim = window.ArduinoSim;
    if (!sim || !sim.isRunning) return;

    if (data.type === 'pin') {
      // { type: 'pin', pin: 'pin_13', value: 1 }
      if (typeof data.pin === 'string' && typeof data.value === 'number') {
        sim.setPinState(data.pin, data.value);
      }
    } else if (data.type === 'serial') {
      // { type: 'serial', text: 'hello' }
      if (typeof data.text === 'string') {
        sim.sendSerialInput(data.text);
      }
    } else if (data.type === 'get_pins') {
      // Phone requests full pin state snapshot
      this._publishPinStates();
    }
  }

  _sendWs(payload) {
    if (this.ws && this.ws.readyState === window.WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  _publishPinStates() {
    if (!this.connected || !this.sessionId) return;
    const sim = window.ArduinoSim;
    if (!sim) return;

    const states = {};
    for (const [k, v] of Object.entries(sim.pinStates)) {
      states[k] = v;
    }
    if (this.transport === 'ws') {
      this._sendWs({ type: 'state', states });
      return;
    }
    if (!this.client) return;
    this.client.publish(`ardusim/state/${this.sessionId}`, JSON.stringify(states));
  }

  publishPinChange(pinKey, value) {
    if (!this.connected || !this.sessionId) return;
    if (this.transport === 'ws') {
      this._sendWs({ type: 'pin', pin: pinKey, value });
      return;
    }
    if (!this.client) return;
    this.client.publish(
      `ardusim/pin/${this.sessionId}`,
      JSON.stringify({ pin: pinKey, value })
    );
  }

  publishSerial(text) {
    if (!this.connected || !this.sessionId) return;
    if (this.transport === 'ws') {
      this._sendWs({ type: 'serial-out', text });
      return;
    }
    if (!this.client) return;
    this.client.publish(
      `ardusim/serial-out/${this.sessionId}`,
      JSON.stringify({ text })
    );
  }

  _notifyState() {
    if (!this._onStateUpdate) return;
    const host = window.location.hostname || '127.0.0.1';
    const isGitHubPages = host.endsWith('.github.io');
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0';
    const pagePath = isGitHubPages ? '/remote.html' : '/remote';
    let basePath = '';
    if (isGitHubPages) {
      const segs = window.location.pathname.split('/').filter(Boolean);
      if (segs.length > 0) basePath = '/' + segs[0];
    }
    const sessionQS = `?session=${this.sessionId}`;

    if (!isLocal) {
      const scheme = window.location.protocol === 'https:' ? 'https' : 'http';
      const port = window.location.port;
      const portStr = (!port || port === '80' || port === '443') ? '' : `:${port}`;
      this._onStateUpdate(`${scheme}://${host}${portStr}${basePath}${pagePath}${sessionQS}`, this.sessionId);
      return;
    }

    // If already on HTTPS locally, use it directly
    if (window.location.protocol === 'https:') {
      const port = window.location.port;
      const portStr = (!port || port === '443' || port === '80') ? '' : `:${port}`;
      this._onStateUpdate(`https://${host}${portStr}${basePath}${pagePath}${sessionQS}`, this.sessionId);
      return;
    }

    // On HTTP local — fetch /api/host to check if HTTPS or LAN IP is available
    fetch('/api/host').then(r => r.json()).then(info => {
      const httpsPort = info.httpsPort;
      if (httpsPort && httpsPort !== 443) {
        this._onStateUpdate(`https://${info.ip || host}:${httpsPort}${basePath}${pagePath}${sessionQS}`, this.sessionId);
      } else {
        const port = info.port || window.location.port || '3000';
        const portStr = (!port || port === '80' || port === '443') ? '' : `:${port}`;
        this._onStateUpdate(`http://${info.ip || host}${portStr}${basePath}${pagePath}${sessionQS}`, this.sessionId);
      }
    }).catch(() => {
      const port = window.location.port || '3000';
      const portStr = (!port || port === '80' || port === '443') ? '' : `:${port}`;
      this._onStateUpdate(`http://${host}${portStr}${basePath}${pagePath}${sessionQS}`, this.sessionId);
    });
  }

  stop() {
    if (this.ws) {
      try { this.ws.close(); } catch { /* noop */ }
      this.ws = null;
    }
    if (this.client) {
      try { this.client.end(true); } catch { /* noop */ }
      this.client = null;
    }
    this.transport = null;
    this.connected = false;
    this.sessionId = null;
  }
}

window.RemoteControl = RemoteControl;
