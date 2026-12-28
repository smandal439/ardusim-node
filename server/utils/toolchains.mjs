import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function firstExisting(paths) {
  for (const p of paths) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function findInEspressifTools(toolDirName, exeName) {
  const roots = [
    path.join(os.homedir(), '.espressif', 'tools', toolDirName),
    path.join('C:', 'Espressif', 'tools', toolDirName),
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    try {
      const versions = fs.readdirSync(root).sort().reverse();
      for (const ver of versions) {
        const candidate = path.join(root, ver, 'qemu', 'bin', exeName);
        if (fs.existsSync(candidate)) return candidate;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

function findOnPath(exeNames) {
  const pathEnv = process.env.PATH || process.env.Path || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    for (const exe of exeNames) {
      const candidate = path.join(dir, exe);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Resolve arduino-cli binary from env, PATH, or standard Windows install paths.
 */
export function resolveArduinoCliPath(explicitPath) {
  if (explicitPath) return explicitPath;
  if (process.env.ARDUINO_CLI_PATH) return process.env.ARDUINO_CLI_PATH;

  const isWin = process.platform === 'win32';
  const onPath = findOnPath(isWin ? ['arduino-cli.exe', 'arduino-cli.cmd'] : ['arduino-cli']);
  if (onPath) return onPath;

  if (isWin) {
    const progFiles = process.env.ProgramFiles || 'C:\\Program Files';
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const found = firstExisting([
      path.join(progFiles, 'Arduino CLI', 'arduino-cli.exe'),
      path.join(localApp, 'Programs', 'Arduino CLI', 'arduino-cli.exe'),
    ]);
    if (found) return found;
  }
  return 'arduino-cli';
}

/**
 * Resolve Espressif QEMU binary for xtensa (esp32/esp32s3) or riscv32 (esp32c3).
 */
export function resolveQemuBinary(arch = 'xtensa-esp32', explicitPath) {
  if (explicitPath) return explicitPath;

  const isRiscv = String(arch).startsWith('riscv32');
  const envName = isRiscv ? 'QEMU_RISCV32_PATH' : 'QEMU_XTENSA_PATH';
  if (process.env[envName]) return process.env[envName];

  const isWin = process.platform === 'win32';
  const baseName = isRiscv ? 'qemu-system-riscv32' : 'qemu-system-xtensa';
  const exeName = isWin ? `${baseName}.exe` : baseName;

  const onPath = findOnPath([exeName]);
  if (onPath) return onPath;

  const espressifTool = findInEspressifTools(isRiscv ? 'qemu-riscv32' : 'qemu-xtensa', exeName);
  if (espressifTool) return espressifTool;

  return null;
}
