import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PROJECT_LIMITS } from '../shared/projectSchema.mjs';

function rowToProject(row) {
  if (!row) return null;
  let circuit = { components: [], wires: [] };
  try {
    circuit = JSON.parse(row.circuit || '{}');
  } catch {
    circuit = { components: [], wires: [] };
  }

  let files = null;
  try {
    const parsed = row.files ? JSON.parse(row.files) : null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
      files = parsed;
    }
  } catch {
    files = null;
  }

  const project = {
    id: row.id,
    version: row.version,
    savedAt: row.saved_at,
    name: row.name,
    code: row.code,
    circuit,
    board2Code: row.board2_code || '',
  };
  if (files) project.files = files;
  return project;
}

/**
 * Create a SQLite-backed store for ArduSim saved projects.
 */
export function createProjectStore(dbFile, maxProjects = PROJECT_LIMITS.maxProjects) {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode=WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id          TEXT PRIMARY KEY,
      version     TEXT NOT NULL DEFAULT '1.1',
      saved_at    TEXT,
      name        TEXT NOT NULL,
      code        TEXT NOT NULL DEFAULT '',
      circuit     TEXT NOT NULL DEFAULT '{}',
      board2_code TEXT NOT NULL DEFAULT '',
      files       TEXT NOT NULL DEFAULT ''
    );
  `);
  try { db.exec(`ALTER TABLE projects ADD COLUMN board2_code TEXT NOT NULL DEFAULT ''`); } catch { /* exists */ }
  try { db.exec(`ALTER TABLE projects ADD COLUMN files TEXT NOT NULL DEFAULT ''`); } catch { /* exists */ }

  const stmtInsert = db.prepare(`
    INSERT INTO projects (id, version, saved_at, name, code, circuit, board2_code, files)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      version     = excluded.version,
      saved_at    = excluded.saved_at,
      name        = excluded.name,
      code        = excluded.code,
      circuit     = excluded.circuit,
      board2_code = excluded.board2_code,
      files       = excluded.files
  `);
  const stmtPaginated = db.prepare('SELECT * FROM projects ORDER BY saved_at DESC LIMIT ? OFFSET ?');
  const stmtCount = db.prepare('SELECT COUNT(*) as cnt FROM projects');
  const stmtById = db.prepare('SELECT * FROM projects WHERE id = ?');
  const stmtDelete = db.prepare('DELETE FROM projects WHERE id = ?');
  const stmtDeleteOldest = db.prepare(
    'DELETE FROM projects WHERE id IN (SELECT id FROM projects ORDER BY saved_at ASC LIMIT 1)',
  );

  return {
    list({ limit = 200, offset = 0 } = {}) {
      const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), maxProjects);
      const safeOffset = Math.max(Number(offset) || 0, 0);
      const projects = stmtPaginated.all(safeLimit, safeOffset).map(rowToProject);
      const total = stmtCount.get().cnt;
      return { projects, total };
    },

    getById(id) {
      return rowToProject(stmtById.get(id));
    },

    upsert(project) {
      const { cnt } = stmtCount.get();
      if (cnt >= maxProjects) {
        stmtDeleteOldest.run();
      }
      stmtInsert.run(
        project.id,
        project.version,
        project.savedAt,
        project.name,
        project.code,
        JSON.stringify(project.circuit),
        project.board2Code || '',
        project.files ? JSON.stringify(project.files) : '',
      );
      return project;
    },

    remove(id) {
      stmtDelete.run(id);
    },

    close() {
      db.close();
    },
  };
}
