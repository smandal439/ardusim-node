import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';

/**
 * Load all bundled example circuit JSON files from Examples/.
 */
export function loadExamples(examplesDir) {
  if (!fs.existsSync(examplesDir)) return [];
  return fs
    .readdirSync(examplesDir)
    .filter((f) => f.toLowerCase().endsWith('.json'))
    .map((f) => {
      try {
        let content = fs.readFileSync(path.join(examplesDir, f), 'utf8');
        if (content.charCodeAt(0) === 0xfeff) content = content.slice(1);
        return JSON.parse(content);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

/**
 * Express router for bundled example circuits (/api/examples).
 */
export function createExamplesRouter(examplesDir) {
  const router = Router();
  let cache = null;

  router.get('/', (_req, res) => {
    if (!cache) {
      cache = loadExamples(examplesDir);
    }
    res.set('Cache-Control', 'no-store');
    res.json({ examples: cache });
  });

  return router;
}
