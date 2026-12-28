/**
 * Vite ESM entrypoint for the main ArduSim simulator page.
 * Exposes shared schema, protocol helpers, and avr8js firmware emulation
 * to legacy modules while enabling incremental ES-module refactoring.
 */
import { PROJECT_LIMITS, sanitizeProject, migrateProject } from '../shared/projectSchema.mjs';
import { REMOTE_MSG_TYPES, isValidSessionId, parseRemoteMessage } from '../shared/remoteProtocol.mjs';
import { FIRMWARE_BOARDS, getFirmwareBoardConfig, isAvrFirmwareBoard } from '../shared/firmwareBoards.mjs';
import { AvrFirmwareRunner } from './emulators/avrRunner.js';
import { parseIntelHex, isIntelHexText } from './emulators/intelHex.js';
import { compileViaServer, getCompileStatus } from './emulators/compileClient.js';

window.ArduSimShared = {
  PROJECT_LIMITS,
  sanitizeProject,
  migrateProject,
  REMOTE_MSG_TYPES,
  isValidSessionId,
  parseRemoteMessage,
  FIRMWARE_BOARDS,
  getFirmwareBoardConfig,
  isAvrFirmwareBoard,
};

window.ArduSimFirmware = {
  AvrFirmwareRunner,
  parseIntelHex,
  isIntelHexText,
  FIRMWARE_BOARDS,
  getFirmwareBoardConfig,
  isAvrFirmwareBoard,
  compileViaServer,
  getCompileStatus,
};

window.ArduSimRuntime = {
  bundler: 'vite',
  wsRemoteEndpoint: '/ws/remote',
};
