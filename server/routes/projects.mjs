import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { sanitizeProject } from '../../shared/projectSchema.mjs';

/**
 * Express router for Saved Projects CRUD (/api/projects).
 */
export function createProjectsRouter(store, options = {}) {
  const router = Router();

  const writeLimiter = rateLimit({
    windowMs: 60_000,
    max: options.writeRateLimitMax ?? 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded. Try again later.' },
  });

  router.get('/', (req, res) => {
    const limit = parseInt(req.query.limit, 10) || 200;
    const offset = parseInt(req.query.offset, 10) || 0;
    const result = store.list({ limit, offset });
    res.set('Cache-Control', 'no-store');
    res.json(result);
  });

  router.post('/', writeLimiter, (req, res) => {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('application/json')) {
      return res.status(415).json({ error: 'Unsupported Media Type: expected application/json' });
    }
    const project = sanitizeProject(req.body);
    if (!project) {
      return res.status(400).json({ error: 'Invalid project: empty or missing JSON body' });
    }
    store.upsert(project);
    res.set('Cache-Control', 'no-store');
    return res.json({ project });
  });

  router.get('/:id', (req, res) => {
    const project = store.getById(req.params.id);
    res.set('Cache-Control', 'no-store');
    if (!project) return res.status(404).json({ error: 'Project not found' });
    return res.json({ project });
  });

  router.delete('/:id', writeLimiter, (req, res) => {
    store.remove(req.params.id);
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, id: req.params.id });
  });

  return router;
}
