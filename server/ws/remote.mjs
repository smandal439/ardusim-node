import { WebSocketServer, WebSocket } from 'ws';
import { isValidSessionId, parseRemoteMessage, REMOTE_MSG_TYPES } from '../../shared/remoteProtocol.mjs';

/**
 * Attach a WebSocket relay on /ws/remote for zero-broker LAN phone control.
 */
export function createRemoteWebSocketHub() {
  const wss = new WebSocketServer({ noServer: true });
  // sessionId -> { sim: Set<WebSocket>, phone: Set<WebSocket> }
  const rooms = new Map();

  function getRoom(sessionId) {
    let room = rooms.get(sessionId);
    if (!room) {
      room = { sim: new Set(), phone: new Set() };
      rooms.set(sessionId, room);
    }
    return room;
  }

  function broadcastToSet(targets, payload) {
    const raw = JSON.stringify(payload);
    for (const sock of targets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(raw);
      }
    }
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, 'http://localhost');
    const sessionId = (url.searchParams.get('session') || '').trim();
    const role = url.searchParams.get('role') === 'phone' ? 'phone' : 'sim';

    if (!isValidSessionId(sessionId)) {
      ws.close(1008, 'Invalid session id');
      return;
    }

    const room = getRoom(sessionId);
    const peerRole = role === 'sim' ? 'phone' : 'sim';
    room[role].add(ws);

    // Inform newly joined socket if its peer is already online, and notify peer
    if (room[peerRole].size > 0) {
      ws.send(JSON.stringify({ type: REMOTE_MSG_TYPES.PEER_STATUS, role: peerRole, connected: true }));
    }
    broadcastToSet(room[peerRole], { type: REMOTE_MSG_TYPES.PEER_STATUS, role, connected: true });

    ws.on('message', (raw) => {
      const msg = parseRemoteMessage(raw);
      if (!msg) return;
      broadcastToSet(room[peerRole], msg);
    });

    ws.on('close', () => {
      room[role].delete(ws);
      if (room[role].size === 0) {
        broadcastToSet(room[peerRole], { type: REMOTE_MSG_TYPES.PEER_STATUS, role, connected: false });
      }
      if (room.sim.size === 0 && room.phone.size === 0) {
        rooms.delete(sessionId);
      }
    });
  });

  function attachServer(httpServer) {
    httpServer.on('upgrade', (req, socket, head) => {
      try {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname !== '/ws/remote') return;
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });
  }

  function close() {
    for (const client of wss.clients) {
      try { client.close(); } catch { /* ignore */ }
    }
    wss.close();
    rooms.clear();
  }

  return { wss, rooms, attachServer, close };
}
