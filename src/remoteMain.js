/**
 * Vite ESM entrypoint for the Phone Remote Control page (/remote).
 */
import { REMOTE_MSG_TYPES, isValidSessionId, parseRemoteMessage } from '../shared/remoteProtocol.mjs';

window.ArduSimShared = {
  REMOTE_MSG_TYPES,
  isValidSessionId,
  parseRemoteMessage,
};

window.ArduSimRuntime = {
  bundler: 'vite',
  wsRemoteEndpoint: '/ws/remote',
};
