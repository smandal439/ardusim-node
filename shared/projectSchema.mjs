/**
 * Shared project schema validation, sanitization, and version migration.
 * Runs in both Node.js (Express API) and the browser (Vite bundle).
 */

export const PROJECT_LIMITS = Object.freeze({
  maxNameLength: 200,
  maxCodeLength: 100_000,
  maxFileKeyLength: 200,
  maxFileContentLength: 200_000,
  maxComponents: 500,
  maxWires: 1000,
  maxIdLength: 100,
  maxProjects: 1000,
  maxBodyBytes: 2 * 1024 * 1024,
});

function defaultIdGenerator() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return 'p_' + globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  }
  return 'p_' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
}

/**
 * Validate and sanitize an incoming project payload for persistence.
 * Returns null if the body is not a valid non-empty object.
 */
export function sanitizeProject(body, generateId = defaultIdGenerator) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length === 0) {
    return null;
  }

  const name = typeof body.name === 'string' && body.name.trim()
    ? body.name.trim().slice(0, PROJECT_LIMITS.maxNameLength)
    : 'Untitled Project';

  let files = null;
  if (body.files && typeof body.files === 'object' && !Array.isArray(body.files)) {
    files = {};
    for (const [k, v] of Object.entries(body.files)) {
      if (typeof k === 'string' && k.trim() && typeof v === 'string') {
        files[k.slice(0, PROJECT_LIMITS.maxFileKeyLength)] = v.slice(0, PROJECT_LIMITS.maxFileContentLength);
      }
    }
    if (Object.keys(files).length === 0) files = null;
  }

  let code = typeof body.code === 'string' ? body.code.slice(0, PROJECT_LIMITS.maxCodeLength) : '';
  if (!code && files) {
    const sketchKey = Object.keys(files).find((n) => /\.(ino|c|cpp|asm|s|h|py)$/i.test(n)) || Object.keys(files)[0];
    if (sketchKey) code = files[sketchKey].slice(0, PROJECT_LIMITS.maxCodeLength);
  }

  const board2Code = typeof body.board2Code === 'string'
    ? body.board2Code.slice(0, PROJECT_LIMITS.maxCodeLength)
    : '';

  const circuit = body.circuit && typeof body.circuit === 'object'
    ? {
        components: Array.isArray(body.circuit.components)
          ? body.circuit.components.slice(0, PROJECT_LIMITS.maxComponents)
          : [],
        wires: Array.isArray(body.circuit.wires)
          ? body.circuit.wires.slice(0, PROJECT_LIMITS.maxWires)
          : [],
      }
    : { components: [], wires: [] };

  const id = typeof body.id === 'string' && body.id.trim()
    ? body.id.trim().slice(0, PROJECT_LIMITS.maxIdLength)
    : generateId();

  return {
    id,
    version: typeof body.version === 'string' ? body.version : '1.1',
    savedAt: typeof body.savedAt === 'string' ? body.savedAt : new Date().toISOString(),
    name,
    code,
    circuit,
    board2Code,
    files,
  };
}

/**
 * Migrate legacy v1.0/v1.1 single-sketch projects to v2.0 multi-file format.
 */
export function migrateProject(project, defaultFilename = 'sketch.ino', targetVersion = '2.0') {
  if (!project || typeof project !== 'object') return null;
  const migrated = { ...project };
  if (!migrated.circuit || typeof migrated.circuit !== 'object') {
    migrated.circuit = { components: [], wires: [] };
  }
  if (!Array.isArray(migrated.circuit.components)) migrated.circuit.components = [];
  if (!Array.isArray(migrated.circuit.wires)) migrated.circuit.wires = [];
  if (typeof migrated.name !== 'string' || !migrated.name.trim()) {
    migrated.name = 'Untitled Project';
  }
  if (!migrated.files || typeof migrated.files !== 'object' || Object.keys(migrated.files).length === 0) {
    const code = typeof migrated.code === 'string' ? migrated.code : '';
    migrated.files = { [defaultFilename]: code };
    delete migrated.code;
  }
  migrated.version = targetVersion;
  return migrated;
}
