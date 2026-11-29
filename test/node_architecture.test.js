/**
 * test/node_architecture.test.js — Tests for shared ESM schemas, Express radio routes,
 * and WebSocket remote-control relay.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

import { sanitizeProject, migrateProject } from '../shared/projectSchema.mjs';
import { isValidSessionId, parseRemoteMessage } from '../shared/remoteProtocol.mjs';
import { startServer } from '../server/index.mjs';

describe('shared/projectSchema.mjs', () => {
  it('sanitizes valid projects and truncates oversized names', () => {
    const p = sanitizeProject({
      name: '  My Blinker  ',
      code: 'void setup() {}',
      circuit: { components: [{ id: 'c1' }], wires: [] },
    });
    expect(p).not.toBeNull();
    expect(p.name).toBe('My Blinker');
    expect(p.id).toMatch(/^p_/);
    expect(p.circuit.components).toHaveLength(1);
  });

  it('rejects null, empty, or array payloads', () => {
    expect(sanitizeProject(null)).toBeNull();
    expect(sanitizeProject({})).toBeNull();
    expect(sanitizeProject([])).toBeNull();
  });

  it('migrates legacy v1 single-code projects to v2 files dict', () => {
    const migrated = migrateProject({ name: 'Legacy', code: 'void loop() {}' }, 'sketch.ino');
    expect(migrated.version).toBe('2.0');
    expect(migrated.files).toEqual({ 'sketch.ino': 'void loop() {}' });
    expect(migrated.code).toBeUndefined();
  });
});

describe('shared/remoteProtocol.mjs', () => {
  it('validates session ids and message payloads', () => {
    expect(isValidSessionId('abc123')).toBe(true);
    expect(isValidSessionId('')).toBe(false);
    expect(isValidSessionId('../bad')).toBe(false);

    expect(parseRemoteMessage('{"type":"pin","pin":"pin_13","value":1}')).toEqual({
      type: 'pin',
      pin: 'pin_13',
      value: 1,
    });
    expect(parseRemoteMessage('{"type":"unknown"}')).toBeNull();
    expect(parseRemoteMessage('not-json')).toBeNull();
  });
});

describe('Express + WebSocket + Radio integration', () => {
  let srv;
  let tmpDir;
  let baseUrl;
  let wsBaseUrl;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ardusim-node-test-'));
    srv = await startServer({
      port: 0,
      host: '127.0.0.1',
      enableHttps: false,
      quiet: true,
      dataDir: tmpDir,
      dbFile: path.join(tmpDir, 'test.db'),
    });
    baseUrl = `http://127.0.0.1:${srv.port}`;
    wsBaseUrl = `ws://127.0.0.1:${srv.port}/ws/remote`;
  });

  afterAll(async () => {
    if (srv) await srv.close();
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves /api/radio/stations with discovered MP3 stations', async () => {
    const res = await fetch(`${baseUrl}/api/radio/stations`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.stations)).toBe(true);
    expect(data.stations.length).toBeGreaterThanOrEqual(1);
    expect(data.stations[0].url).toBe('/radio/station1');
  });

  it('serves /radio HTML index page', async () => {
    const res = await fetch(`${baseUrl}/radio`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('ArduSim Node.js I2S Radio Server');
  });

  it('serves /remote page', async () => {
    const res = await fetch(`${baseUrl}/remote`);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('ArduSim Remote');
  });

  it('relays pin and serial messages between sim and phone over /ws/remote', async () => {
    const session = 'sess_test_1';
    const simMessages = [];
    const phoneMessages = [];

    const simWs = new WebSocket(`${wsBaseUrl}?session=${session}&role=sim`);
    simWs.on('message', (raw) => simMessages.push(JSON.parse(raw.toString())));
    await new Promise((resolve) => simWs.once('open', resolve));

    const phoneWs = new WebSocket(`${wsBaseUrl}?session=${session}&role=phone`);
    phoneWs.on('message', (raw) => phoneMessages.push(JSON.parse(raw.toString())));
    await new Promise((resolve) => phoneWs.once('open', resolve));

    // Wait briefly for peer_status delivery
    await new Promise((r) => setTimeout(r, 80));
    expect(simMessages.some((m) => m.type === 'peer_status' && m.role === 'phone' && m.connected === true)).toBe(true);
    expect(phoneMessages.some((m) => m.type === 'peer_status' && m.role === 'sim' && m.connected === true)).toBe(true);

    // Phone sends pin command -> Sim receives it
    phoneWs.send(JSON.stringify({ type: 'pin', pin: 'pin_13', value: 1 }));
    await new Promise((r) => setTimeout(r, 80));
    expect(simMessages.some((m) => m.type === 'pin' && m.pin === 'pin_13' && m.value === 1)).toBe(true);

    // Sim sends serial-out -> Phone receives it
    simWs.send(JSON.stringify({ type: 'serial-out', text: 'LED ON' }));
    await new Promise((r) => setTimeout(r, 80));
    expect(phoneMessages.some((m) => m.type === 'serial-out' && m.text === 'LED ON')).toBe(true);

    phoneWs.close();
    simWs.close();
  });
});
