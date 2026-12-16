const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('application persistence and corrupt data protection', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tracker-test-'));
  process.env.TRACKER_DATA_DIR = dir;
  try {
    const store = require('../api/_lib/storage.adapters/file');
    const app = await store.addApplication({ title: 'Example', company: 'Example Ltd' });
    assert.equal((await store.getApplications())[0].id, app.id);
    const updated = await store.updateApplication(app.id, { status: 'Applied', id: 'changed' });
    assert.equal(updated.id, app.id);
    assert.equal(updated.status, 'Applied');
    await store.deleteApplication(app.id);
    assert.deepEqual(await store.getApplications(), []);
    const input = { date: '2026-12-01', applications: 1, recruiters: 2, projectHours: 3 };
    await store.addLog(input);
    await store.addLog({ ...input, date: '2026-12-02' });
    assert.equal((await store.getLogs()).length, 2);
    const doc = await store.addDocument({ name: 'test.txt', mimeType: 'text/plain', contentBase64: Buffer.from('test').toString('base64') });
    assert.equal((await store.getDocumentFile(doc.id)).toString(), 'test');
    assert.equal(await store.deleteDocument(doc.id), true);
    assert.equal(await store.getDocumentFile(doc.id), null);
    const logFile = path.join(dir, 'logs.json');
    fs.writeFileSync(logFile, 'broken');
    await assert.rejects(store.addLog(input), /Log storage unavailable/);
    assert.equal(fs.readFileSync(logFile, 'utf8'), 'broken');
    const file = path.join(dir, 'applications.json');
    fs.writeFileSync(file, 'invalid JSON');
    await assert.rejects(store.addApplication({ title: 'Example' }), /storage unavailable/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'invalid JSON');
  } finally {
    delete process.env.TRACKER_DATA_DIR;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
