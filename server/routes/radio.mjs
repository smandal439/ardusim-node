import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Router } from 'express';

const SAMPLE_RATE = 44100;
const CHANNELS = 2;

/**
 * Scan radioDir for MP3 files and map them to /station1, /station2, ...
 */
export function scanStations(radioDir) {
  if (!fs.existsSync(radioDir)) return [];
  return fs
    .readdirSync(radioDir)
    .filter((f) => f.toLowerCase().endsWith('.mp3'))
    .sort()
    .map((filename, idx) => {
      const id = `station${idx + 1}`;
      const title = path.basename(filename, path.extname(filename)).replace(/[_-]+/g, ' ').trim();
      return {
        id,
        path: `/radio/${id}`,
        name: `Station ${idx + 1}: ${title}`,
        filename,
        file: path.join(radioDir, filename),
      };
    });
}

function decodeMp3ToPcm(mp3Path) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', [
      '-i', mp3Path,
      '-f', 's16le',
      '-acodec', 'pcm_s16le',
      '-ar', String(SAMPLE_RATE),
      '-ac', String(CHANNELS),
      '-',
    ]);

    const chunks = [];
    const stderrChunks = [];
    proc.stdout.on('data', (chunk) => chunks.push(chunk));
    proc.stderr.on('data', (chunk) => stderrChunks.push(chunk));

    proc.on('error', (err) => {
      if (err.code === 'ENOENT') {
        const missing = new Error('ffmpeg not found on PATH');
        missing.statusCode = 503;
        return reject(missing);
      }
      return reject(err);
    });

    proc.on('close', (code) => {
      if (code !== 0) {
        const msg = Buffer.concat(stderrChunks).toString('utf8').slice(0, 300);
        const err = new Error(`ffmpeg exited with code ${code}: ${msg}`);
        err.statusCode = 500;
        return reject(err);
      }
      return resolve(Buffer.concat(chunks));
    });
  });
}

/**
 * Express router replacing RADIO SERVER PYTHON/radio_server.py in Node.js.
 */
export function createRadioRouter(radioDir) {
  const router = Router();
  const pcmCache = new Map();

  router.get('/stations', (_req, res) => {
    const stations = scanStations(radioDir).map(({ id, path: urlPath, name, filename }) => ({
      id,
      url: urlPath,
      name,
      filename,
      sampleRate: SAMPLE_RATE,
      channels: CHANNELS,
    }));
    res.json({ stations });
  });

  router.get('/', (req, res) => {
    const stations = scanStations(radioDir);
    const base = `${req.protocol}://${req.get('host')}`;
    const items = stations
      .map((s) => `<li><strong>${s.name}</strong> — <code>${base}${s.path}</code> (${s.filename})</li>`)
      .join('\n');
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>ArduSim Node Radio Server</title></head>
<body style="font-family:system-ui,sans-serif;margin:2rem;background:#0d1117;color:#e6edf3">
  <h1>ArduSim Node.js I2S Radio Server</h1>
  <p>PCM format: ${SAMPLE_RATE} Hz, 16-bit signed LE, ${CHANNELS} channels (requires <code>ffmpeg</code>).</p>
  <h2>Stations (${stations.length})</h2>
  <ul>${items || '<li>No MP3 files found in radio/</li>'}</ul>
</body>
</html>`);
  });

  router.get('/:stationId', async (req, res) => {
    const stations = scanStations(radioDir);
    const station = stations.find((s) => s.id === req.params.stationId);
    if (!station || !fs.existsSync(station.file)) {
      return res.status(404).json({ error: 'Station not found' });
    }

    try {
      let pcm = pcmCache.get(station.id);
      if (!pcm) {
        pcm = await decodeMp3ToPcm(station.file);
        pcmCache.set(station.id, pcm);
      }
      res.writeHead(200, {
        'Content-Type': 'audio/pcm',
        'Content-Length': String(pcm.length),
        'X-Sample-Rate': String(SAMPLE_RATE),
        'X-Channels': String(CHANNELS),
      });
      return res.end(pcm);
    } catch (err) {
      const status = err.statusCode || 500;
      return res.status(status).json({ error: err.message });
    }
  });

  return router;
}
