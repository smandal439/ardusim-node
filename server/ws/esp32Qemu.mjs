import { spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { getFirmwareBoardConfig, isEsp32FirmwareBoard } from '../../shared/firmwareBoards.mjs';
import { resolveQemuBinary } from '../utils/toolchains.mjs';

const MAX_FLASH_BASE64_LEN = 12 * 1024 * 1024; // ~9 MB raw max

const QEMU_MACHINE_DEFAULTS = {
  esp32: {
    memArg: '4M',
    efuseBytes: (() => {
      const buf = Buffer.alloc(124, 0);
      buf[13] = 0x80; // Chip revision 3 (ESP-IDF qemu_ext.py)
      buf[22] = 0x10;
      return buf;
    })(),
  },
  esp32s3: {
    memArg: '32M',
    efuseBytes: (() => {
      const buf = Buffer.alloc(1024, 0);
      buf[38] = 0x0c; // Chip revision 0.3 (ESP-IDF qemu_ext.py)
      return buf;
    })(),
  },
  esp32c3: {
    memArg: null,
    efuseBytes: (() => {
      const buf = Buffer.alloc(1024, 0);
      buf[38] = 0x0c; // Chip revision 0.3 (ESP-IDF qemu_ext.py)
      return buf;
    })(),
  },
};

function safeSend(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function parseUart1Line(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':');
  if (parts[0] === 'I2W' && parts.length >= 3) {
    const addr = Number.parseInt(parts[1], 16);
    const data = String(parts[2] || '').trim();
    if (!Number.isInteger(addr) || addr < 0 || addr > 127) return null;
    return { type: 'i2c-write', addr, data };
  }
  if (parts[0] === 'I2R' && parts.length === 4) {
    const addr = Number.parseInt(parts[1], 16);
    const reg = Number.parseInt(parts[2], 16);
    const len = Number.parseInt(parts[3], 10);
    if (!Number.isInteger(addr) || !Number.isInteger(reg) || !Number.isInteger(len)) return null;
    return { type: 'i2c-read', addr: addr & 0x7f, reg: reg & 0xff, len: Math.max(0, Math.min(64, len)) };
  }
  if (parts.length !== 3) return null;
  const [kind, pinStr, valStr] = parts;
  const pin = Number.parseInt(pinStr, 10);
  const val = Number.parseInt(valStr, 10);
  if (!Number.isInteger(pin) || pin < 0 || pin >= 64 || !Number.isInteger(val)) {
    return null;
  }
  if (kind === 'M') return { type: 'pinMode', pin, mode: val };
  if (kind === 'P') return { type: 'pin', pin, value: val ? 1 : 0 };
  if (kind === 'W') return { type: 'pwm', pin, value: Math.max(0, Math.min(255, val)) };
  if (kind === 'S') return { type: 'servo', pin, angle: Math.max(0, Math.min(180, val)) };
  if (kind === 'T') return { type: 'tone', pin, freq: Math.max(0, val) };
  return null;
}

/**
 * WebSocket hub on /ws/esp32 that boots compiled ESP32 flash images in QEMU
 * and bridges UART0 (Serial console) + UART1 (GPIO/PWM/ADC telemetry).
 */
export function createEsp32QemuHub(options = {}) {
  const wss = new WebSocketServer({ noServer: true });
  const flashStore = options.flashStore || null;
  const resolveQemu = options.resolveQemuBinary || resolveQemuBinary;
  const spawnFn = options.spawn || nodeSpawn;
  const activeSessions = new Set();
  let efuseDir = null;

  function getEfusePath(machine) {
    const profile = QEMU_MACHINE_DEFAULTS[machine];
    if (!profile?.efuseBytes) return null;
    if (!efuseDir) {
      efuseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-esp32-efuse-'));
    }
    const efusePath = path.join(efuseDir, `${machine}.efuse.bin`);
    if (!fs.existsSync(efusePath)) {
      fs.writeFileSync(efusePath, profile.efuseBytes);
    }
    return efusePath;
  }

  function cleanupSession(session) {
    if (!session || session.cleaned) return;
    session.cleaned = true;
    session.stopping = true;
    activeSessions.delete(session);

    try { session.uart1Socket?.destroy(); } catch { /* ignore */ }
    try { session.uart1Server?.close(); } catch { /* ignore */ }
    if (session.proc) {
      try { session.proc.kill('SIGTERM'); } catch { /* ignore */ }
      if (process.platform !== 'win32') {
        const procRef = session.proc;
        const killer = setTimeout(() => {
          try { procRef.kill('SIGKILL'); } catch { /* ignore */ }
        }, 400);
        if (typeof killer.unref === 'function') killer.unref();
      }
    }
    if (session.tempFlashDir) {
      try { fs.rmSync(session.tempFlashDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  wss.on('connection', (ws) => {
    let currentSession = null;

    async function handleStart(msg) {
      if (currentSession) {
        cleanupSession(currentSession);
        currentSession = null;
      }

      const boardId = typeof msg.board === 'string' ? msg.board.trim() : '';
      const boardCfg = getFirmwareBoardConfig(boardId);
      if (!boardCfg || !isEsp32FirmwareBoard(boardId)) {
        safeSend(ws, { type: 'error', error: `Unsupported ESP32 QEMU board: ${boardId || '(none)'}` });
        return;
      }

      const qemuBin = resolveQemu(boardCfg.arch);
      if (!qemuBin) {
        safeSend(ws, {
          type: 'error',
          missingQemu: true,
          error: `QEMU binary for ${boardCfg.arch} not found. Install Espressif qemu-xtensa / qemu-riscv32.`,
        });
        return;
      }

      let tempFlashDir = null;
      let flashPath = flashStore?.getFlashPath(msg.flashId) || null;
      if (!flashPath && typeof msg.flashBase64 === 'string' && msg.flashBase64.length > 0) {
        if (msg.flashBase64.length > MAX_FLASH_BASE64_LEN) {
          safeSend(ws, { type: 'error', error: 'ESP32 flash image exceeds maximum allowed size.' });
          return;
        }
        tempFlashDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-esp32-ws-'));
        flashPath = path.join(tempFlashDir, 'flash.merged.bin');
        fs.writeFileSync(flashPath, Buffer.from(msg.flashBase64, 'base64'));
      }

      if (!flashPath || !fs.existsSync(flashPath)) {
        if (tempFlashDir) {
          try { fs.rmSync(tempFlashDir, { recursive: true, force: true }); } catch { /* ignore */ }
        }
        safeSend(ws, { type: 'error', error: 'Compiled ESP32 flash image not found. Please compile first.' });
        return;
      }

      const session = {
        proc: null,
        uart1Server: null,
        uart1Socket: null,
        uart1Pending: [],
        tempFlashDir,
        stopping: false,
        cleaned: false,
      };
      currentSession = session;
      activeSessions.add(session);

      let uart1Remainder = '';
      const uart1Server = net.createServer((sock) => {
        if (session.cleaned) {
          sock.destroy();
          return;
        }
        session.uart1Socket = sock;
        sock.setEncoding('utf8');
        if (session.uart1Pending.length > 0 && sock.writable) {
          for (const pendingLine of session.uart1Pending) {
            sock.write(pendingLine);
          }
          session.uart1Pending.length = 0;
        }
        sock.on('data', (chunk) => {
          uart1Remainder += chunk;
          let nlIdx;
          while ((nlIdx = uart1Remainder.indexOf('\n')) !== -1) {
            const line = uart1Remainder.slice(0, nlIdx);
            uart1Remainder = uart1Remainder.slice(nlIdx + 1);
            const evt = parseUart1Line(line);
            if (evt) safeSend(ws, evt);
          }
        });
        sock.on('error', () => { /* ignore socket reset on shutdown */ });
      });
      session.uart1Server = uart1Server;

      try {
        await new Promise((resolve, reject) => {
          uart1Server.once('error', reject);
          uart1Server.listen(0, '127.0.0.1', resolve);
        });
      } catch (err) {
        cleanupSession(session);
        if (currentSession === session) currentSession = null;
        safeSend(ws, { type: 'error', error: `Failed to open QEMU UART1 bridge: ${err.message}` });
        return;
      }

      if (session.cleaned || ws.readyState !== WebSocket.OPEN) {
        cleanupSession(session);
        return;
      }

      const machine = boardCfg.qemuMachine || 'esp32';
      const profile = QEMU_MACHINE_DEFAULTS[machine] || QEMU_MACHINE_DEFAULTS.esp32;
      const efusePath = getEfusePath(machine);
      const uart1Port = uart1Server.address().port;
      const escapedFlashPath = flashPath.replace(/,/g, ',,');
      const qemuArgs = [
        '-nographic',
        '-machine', machine,
      ];
      if (profile.memArg) {
        qemuArgs.push('-m', profile.memArg);
      }
      qemuArgs.push(
        '-drive', `file=${escapedFlashPath},if=mtd,format=raw,snapshot=on`,
      );
      if (efusePath) {
        const escapedEfusePath = efusePath.replace(/,/g, ',,');
        qemuArgs.push(
          '-drive', `file=${escapedEfusePath},if=none,format=raw,id=efuse,snapshot=on`,
          '-global', `driver=nvram.${machine}.efuse,property=drive,value=efuse`,
        );
      }
      qemuArgs.push(
        '-global', `driver=timer.${machine}.timg,property=wdt_disable,value=true`,
        '-serial', 'stdio',
        '-serial', `tcp:127.0.0.1:${uart1Port}`,
        '-monitor', 'none',
      );

      let stderrTail = '';
      let proc;
      try {
        proc = spawnFn(qemuBin, qemuArgs, {
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (err) {
        cleanupSession(session);
        if (currentSession === session) currentSession = null;
        safeSend(ws, { type: 'error', error: `Failed to spawn QEMU: ${err.message}` });
        return;
      }

      session.proc = proc;

      proc.stdout?.on('data', (chunk) => {
        if (!session.stopping) {
          safeSend(ws, { type: 'serial', text: chunk.toString('utf8') });
        }
      });

      proc.stderr?.on('data', (chunk) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2048);
      });

      proc.on('error', (err) => {
        if (!session.stopping) {
          safeSend(ws, { type: 'error', error: `QEMU process error: ${err.message}` });
        }
        cleanupSession(session);
        if (currentSession === session) currentSession = null;
      });

      proc.on('close', (code, signal) => {
        const unexpected = !session.stopping && code !== 0;
        if (!session.cleaned) {
          safeSend(ws, {
            type: 'exit',
            code,
            signal,
            error: unexpected ? (stderrTail.trim() || `QEMU exited with code ${code}`) : undefined,
          });
        }
        cleanupSession(session);
        if (currentSession === session) currentSession = null;
      });

      safeSend(ws, {
        type: 'started',
        board: boardCfg.id,
        machine: boardCfg.qemuMachine || 'esp32',
        arch: boardCfg.arch,
      });
    }

    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'start') {
        handleStart(msg);
      } else if (msg.type === 'stop') {
        if (currentSession) {
          cleanupSession(currentSession);
          currentSession = null;
          safeSend(ws, { type: 'stopped' });
        }
      } else if (msg.type === 'serial-in' && currentSession?.proc?.stdin?.writable) {
        currentSession.proc.stdin.write(String(msg.text ?? ''));
      } else if (msg.type === 'pin-in' && currentSession && !currentSession.cleaned) {
        const pin = Number.parseInt(msg.pin, 10);
        if (Number.isInteger(pin) && pin >= 0 && pin < 64) {
          const line = `I:${pin}:${msg.value ? 1 : 0}\n`;
          if (currentSession.uart1Socket?.writable) currentSession.uart1Socket.write(line);
          else currentSession.uart1Pending.push(line);
        }
      } else if (msg.type === 'adc-in' && currentSession && !currentSession.cleaned) {
        const pin = Number.parseInt(msg.pin, 10);
        const val = Number.parseInt(msg.value, 10);
        if (Number.isInteger(pin) && pin >= 0 && pin < 64 && Number.isFinite(val)) {
          const clamped = Math.max(0, Math.min(4095, val));
          const line = `A:${pin}:${clamped}\n`;
          if (currentSession.uart1Socket?.writable) currentSession.uart1Socket.write(line);
          else currentSession.uart1Pending.push(line);
        }
      } else if (msg.type === 'pulse-in' && currentSession && !currentSession.cleaned) {
        const pin = Number.parseInt(msg.pin, 10);
        const us = Number.parseInt(msg.us, 10);
        if (Number.isInteger(pin) && pin >= 0 && pin < 64 && Number.isFinite(us)) {
          const clamped = Math.max(0, Math.min(1_000_000, us));
          const line = `H:${pin}:${clamped}\n`;
          if (currentSession.uart1Socket?.writable) currentSession.uart1Socket.write(line);
          else currentSession.uart1Pending.push(line);
        }
      } else if (msg.type === 'i2c-read-res' && currentSession?.uart1Socket?.writable) {
        if (msg.error) {
          currentSession.uart1Socket.write('R:ERR\n');
        } else {
          const cleanHex = String(msg.data || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 128);
          currentSession.uart1Socket.write(cleanHex ? `R:${cleanHex}\n` : 'R:ERR\n');
        }
      }
    });

    ws.on('close', () => {
      if (currentSession) {
        cleanupSession(currentSession);
        currentSession = null;
      }
    });

    ws.on('error', () => {
      if (currentSession) {
        cleanupSession(currentSession);
        currentSession = null;
      }
    });
  });

  function attachServer(httpServer) {
    httpServer.on('upgrade', (req, socket, head) => {
      try {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname !== '/ws/esp32') return;
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });
  }

  function close() {
    for (const session of [...activeSessions]) {
      cleanupSession(session);
    }
    if (efuseDir) {
      try { fs.rmSync(efuseDir, { recursive: true, force: true }); } catch { /* ignore */ }
      efuseDir = null;
    }
    wss.close();
  }

  return { wss, attachServer, close, activeSessions };
}
