import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSeed } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(__dirname, 'data.json');

export function loadDb() {
  if (!fs.existsSync(DATA_FILE)) {
    const db = buildSeed();
    saveDb(db);
    return db;
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (err) {
    console.error('Corrupted data store, reseeding:', err.message);
    const db = buildSeed();
    saveDb(db);
    return db;
  }
}

export function saveDb(db) {
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

export function resetDb() {
  if (fs.existsSync(DATA_FILE)) fs.unlinkSync(DATA_FILE);
  return loadDb();
}
