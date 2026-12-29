/**
 * Vite ESM entrypoint for the main ArduSim simulator page.
 * Exposes shared schema, protocol helpers, and avr8js firmware emulation
 * to legacy modules while enabling incremental ES-module refactoring.
 */
import { PROJECT_LIMITS, sanitizeProject, migrateProject } from '../shared/projectSchema.mjs';
import { REMOTE_MSG_TYPES, isValidSessionId, parseRemoteMessage } from '../shared/remoteProtocol.mjs';
import {
  FIRMWARE_BOARDS,
  getFirmwareBoardConfig,
  isAvrFirmwareBoard,
  isEsp32FirmwareBoard,
  isFirmwareSupportedBoard,
} from '../shared/firmwareBoards.mjs';
import { AvrFirmwareRunner } from './emulators/avrRunner.js';
import { Esp32QemuRunner } from './emulators/esp32Runner.js';
import { parseIntelHex, isIntelHexText } from './emulators/intelHex.js';
import {
  compileViaServer,
  getCompileStatus,
  warmupCompile,
  getInstalledLibraries,
  searchLibraries,
  installLibrary,
  uninstallLibrary,
} from './emulators/compileClient.js';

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
  isEsp32FirmwareBoard,
  isFirmwareSupportedBoard,
};

window.ArduSimFirmware = {
  AvrFirmwareRunner,
  Esp32QemuRunner,
  parseIntelHex,
  isIntelHexText,
  FIRMWARE_BOARDS,
  getFirmwareBoardConfig,
  isAvrFirmwareBoard,
  isEsp32FirmwareBoard,
  isFirmwareSupportedBoard,
  compileViaServer,
  getCompileStatus,
  warmupCompile,
  getInstalledLibraries,
  searchLibraries,
  installLibrary,
  uninstallLibrary,
};

window.ArduSimRuntime = {
  bundler: 'vite',
  wsRemoteEndpoint: '/ws/remote',
  wsEsp32Endpoint: '/ws/esp32',
};
