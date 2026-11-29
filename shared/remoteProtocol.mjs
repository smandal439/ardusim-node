/**
 * Shared protocol definitions for local WebSocket remote control
 * (with MQTT topic compatibility for static fallback).
 */

export const REMOTE_MSG_TYPES = Object.freeze({
  PIN: 'pin',
  SERIAL: 'serial',
  GET_PINS: 'get_pins',
  STATE: 'state',
  SERIAL_OUT: 'serial-out',
  PEER_STATUS: 'peer_status',
});

const ALLOWED_TYPES = new Set(Object.values(REMOTE_MSG_TYPES));

export function isValidSessionId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{2,32}$/.test(id.trim());
}

export function parseRemoteMessage(raw) {
  try {
    const text = typeof raw === 'string' ? raw : raw?.toString?.('utf8');
    if (!text) return null;
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (!ALLOWED_TYPES.has(data.type)) return null;
    return data;
  } catch {
    return null;
  }
}
