/**
 * Vite ESM entrypoint for the main ArduSim simulator page.
 * Exposes shared schema & protocol helpers to legacy modules while
 * enabling incremental ES-module refactoring.
 */
import { PROJECT_LIMITS, sanitizeProject, migrateProject } from '../shared/projectSchema.mjs';
import { REMOTE_MSG_TYPES, isValidSessionId, parseRemoteMessage } from '../shared/remoteProtocol.mjs';

window.ArduSimShared = {
  PROJECT_LIMITS,
  sanitizeProject,
  migrateProject,
  REMOTE_MSG_TYPES,
  isValidSessionId,
  parseRemoteMessage,
};

window.ArduSimRuntime = {
  bundler: 'vite',
  wsRemoteEndpoint: '/ws/remote',
};
