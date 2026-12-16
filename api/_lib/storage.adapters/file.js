const fs = require('fs');
const path = require('path');

// Durable storage for local / dev environments. In serverless environments
// (e.g. Vercel) the filesystem is ephemeral; this adapter will attempt to
// persist to disk; application and document failures must not appear as empty records.

const DATA_DIR = process.env.TRACKER_DATA_DIR || path.join(__dirname, '..', '..', '..', 'data');
const LOGS_FILE = path.join(DATA_DIR, 'logs.json');
const APPS_FILE = path.join(DATA_DIR, 'applications.json');
const DOCS_FILE = path.join(DATA_DIR, 'documents.json');
const DOCS_DIR = path.join(DATA_DIR, 'docs');

let logs = [];

function writeJsonAtomic(filename, value) {
  const temp = `${filename}.${process.pid}.${require('crypto').randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, filename);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    if (!fs.existsSync(LOGS_FILE)) {
      fs.writeFileSync(LOGS_FILE, '[]', { encoding: 'utf8', mode: 0o600 });
    }
    if (!fs.existsSync(APPS_FILE)) {
      fs.writeFileSync(APPS_FILE, '[]', { encoding: 'utf8', mode: 0o600 });
    }
    if (!fs.existsSync(DOCS_FILE)) {
      fs.writeFileSync(DOCS_FILE, '[]', { encoding: 'utf8', mode: 0o600 });
    }
    if (!fs.existsSync(DOCS_DIR)) {
      fs.mkdirSync(DOCS_DIR, { recursive: true, mode: 0o700 });
    }
  } catch (err) {
    // If the platform doesn't allow writes, we'll continue with in-memory.
  }
}

function loadFromFile() {
  try {
    ensureDataDir();
    const raw = fs.readFileSync(LOGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Invalid log data');
    logs = parsed;
  } catch (err) {
    throw new Error('Log storage unavailable');
  }
}

function persistToFile() {
  try {
    ensureDataDir();
    writeJsonAtomic(LOGS_FILE, logs);
  } catch (err) {
    throw new Error('Log storage unavailable');
  }
}

function loadAppsFromFile() {
  try {
    ensureDataDir();
    const raw = fs.readFileSync(APPS_FILE, 'utf8');
    const apps = JSON.parse(raw);
    if (!Array.isArray(apps)) throw new Error('Invalid application data');
    return apps;
  } catch (err) {
    throw new Error('Application storage unavailable');
  }
}

function persistAppsToFile(apps) {
  try {
    ensureDataDir();
    writeJsonAtomic(APPS_FILE, apps);
  } catch (err) {
    throw new Error('Application storage unavailable');
  }
}

function loadDocsFromFile() {
  try {
    ensureDataDir();
    const raw = fs.readFileSync(DOCS_FILE, 'utf8');
    const docs = JSON.parse(raw);
    if (!Array.isArray(docs)) throw new Error('Invalid document data');
    return docs;
  } catch (err) {
    throw new Error('Document storage unavailable');
  }
}

function persistDocsToFile(docs) {
  try {
    ensureDataDir();
    writeJsonAtomic(DOCS_FILE, docs);
  } catch (err) {
    throw new Error('Document storage unavailable');
  }
}

async function getDocuments() {
  return loadDocsFromFile().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

async function addDocument({ name, mimeType, contentBase64 }) {
  const docs = loadDocsFromFile();
  const now = new Date().toISOString();
  const id = `${now}-${Math.random().toString(36).slice(2, 8)}`;
  const filename = `${id}-${name.replace(/[^a-z0-9_.-]/gi, '_')}`;
  try {
    ensureDataDir();
    const buffer = Buffer.from(contentBase64 || '', 'base64');
    fs.writeFileSync(path.join(DOCS_DIR, filename), buffer, { mode: 0o600, flag: 'wx' });
  } catch (err) {
    throw new Error('Document storage unavailable');
  }
  const doc = { id, name, filename, mimeType, createdAt: now };
  docs.push(doc);
  try { persistDocsToFile(docs); }
  catch (error) {
    fs.rmSync(path.join(DOCS_DIR, filename), { force: true });
    throw error;
  }
  return doc;
}

async function deleteDocument(id) {
  const docs = loadDocsFromFile();
  const idx = docs.findIndex((d) => d.id === id);
  if (idx === -1) return false;
  const doc = docs[idx];
  try {
    const p = path.join(DOCS_DIR, doc.filename || '');
    if (fs.existsSync(p)) fs.unlinkSync(p);
  } catch (err) {
    // ignore
  }
  docs.splice(idx, 1);
  persistDocsToFile(docs);
  return true;
}

async function getDocumentFile(id) {
  const docs = loadDocsFromFile();
  const doc = docs.find((d) => d.id === id);
  if (!doc) return null;
  try {
    const p = path.join(DOCS_DIR, doc.filename || '');
    if (fs.existsSync(p)) return fs.readFileSync(p);
    return null;
  } catch (err) {
    return null;
  }
}

async function getApplications() {
  return loadAppsFromFile().sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

async function addApplication(input) {
  const apps = loadAppsFromFile();
  const now = new Date().toISOString();
  const app = {
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    title: String(input.title || '').trim(),
    company: String(input.company || '').trim(),
    dateApplied: String(input.dateApplied || '').trim(),
    status: String(input.status || 'Saved'),
    tags: Array.isArray(input.tags) ? input.tags : (input.tags ? String(input.tags).split(',').map(s=>s.trim()).filter(Boolean) : []),
    notes: String(input.notes || '').trim(),
    archived: !!input.archived,
    createdAt: now
  };
  apps.push(app);
  persistAppsToFile(apps);
  return app;
}

async function updateApplication(id, updates) {
  const apps = loadAppsFromFile();
  const idx = apps.findIndex((a) => a.id === id);
  if (idx === -1) throw new Error('Not found');
  const app = apps[idx];
  const allowed = ['title', 'company', 'dateApplied', 'status', 'tags', 'notes', 'archived'];
  const merged = { ...app };
  for (const key of allowed) if (Object.prototype.hasOwnProperty.call(updates, key)) merged[key] = updates[key];
  apps[idx] = merged;
  persistAppsToFile(apps);
  return merged;
}

async function deleteApplication(id) {
  const apps = loadAppsFromFile();
  const filtered = apps.filter((a) => a.id !== id);
  persistAppsToFile(filtered);
  return true;
}

function normalizeLog(input) {
  const date = String(input.date || '').trim();
  const applications = Number(input.applications);
  const recruiters = Number(input.recruiters);
  const projectHours = Number(input.projectHours);

  if (!date) {
    throw new Error('Date is required');
  }

  if (![applications, recruiters, projectHours].every(Number.isFinite)) {
    throw new Error('All metrics must be numeric');
  }

  if ([applications, recruiters, projectHours].some((v) => v < 0)) {
    throw new Error('Values must be >= 0');
  }

  return {
    id: `${date}-${Math.random().toString(36).slice(2, 8)}`,
    date,
    applications,
    recruiters,
    projectHours,
    createdAt: new Date().toISOString()
  };
}

async function getLogs() {
  loadFromFile();
  return [...logs].sort((a, b) => (a.date < b.date ? 1 : -1));
}

async function addLog(input) {
  const log = normalizeLog(input);
  loadFromFile();
  logs.push(log);
  persistToFile();
  return log;
}

module.exports = {
  getLogs,
  addLog,
  getDocuments,
  addDocument,
  deleteDocument,
  getDocumentFile,
  _internal: {
    loadFromFile,
    persistToFile,
    LOGS_FILE,
    APPS_FILE,
    DOCS_FILE,
    loadAppsFromFile,
    persistAppsToFile,
    loadDocsFromFile,
    persistDocsToFile
  },
  getApplications,
  addApplication,
  updateApplication,
  deleteApplication
};
