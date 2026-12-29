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

/**
 * Resolve the Arduino15 data directory (packages + indexes).
 */
export function resolveArduinoDataDir(explicitDir) {
  if (explicitDir && fs.existsSync(explicitDir)) return explicitDir;
  if (process.env.ARDUINO_DIRECTORIES_DATA && fs.existsSync(process.env.ARDUINO_DIRECTORIES_DATA)) {
    return process.env.ARDUINO_DIRECTORIES_DATA;
  }

  const candidates = [];
  if (process.platform === 'win32') {
    const localApp = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(path.join(localApp, 'Arduino15'));
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(os.homedir(), 'Library', 'Arduino15'));
  } else {
    candidates.push(path.join(os.homedir(), '.arduino15'));
  }
  return firstExisting(candidates);
}

/**
 * Resolve the Arduino user sketchbook directory (containing `libraries/`).
 */
export function resolveArduinoUserDir(explicitDir, dataDir = null) {
  if (explicitDir && fs.existsSync(explicitDir)) return explicitDir;
  if (process.env.ARDUINO_DIRECTORIES_USER && fs.existsSync(process.env.ARDUINO_DIRECTORIES_USER)) {
    return process.env.ARDUINO_DIRECTORIES_USER;
  }

  const resolvedData = dataDir || resolveArduinoDataDir();
  if (resolvedData) {
    const yamlPath = path.join(resolvedData, 'arduino-cli.yaml');
    if (fs.existsSync(yamlPath)) {
      try {
        const yaml = fs.readFileSync(yamlPath, 'utf8');
        const m = yaml.match(/^\s*user:\s*["']?([^\r\n"']+)["']?\s*$/m);
        if (m && m[1] && fs.existsSync(m[1].trim())) {
          return m[1].trim();
        }
      } catch { /* ignore */ }
    }
  }

  const candidates = [
    path.join(os.homedir(), 'Documents', 'Arduino'),
    path.join(os.homedir(), 'Arduino'),
  ];
  return firstExisting(candidates);
}
