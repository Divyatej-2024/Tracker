const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Pool}=require('pg');
const fs=require('node:fs');
const path=require('node:path');
test('PostgreSQL adapter persists across pool restart and supports atomic updates',{skip:process.env.TRACKER_DB_TEST!=='1'},async()=>{
  const url=new URL(process.env.TRACKER_DATABASE_URL||'');
  if(url.hostname!=='127.0.0.1'||url.pathname!=='/tracker_ci')throw new Error('Disposable CI database required');
  const db=new Pool({connectionString:url.href});
  const store=require('../api/_lib/storage.adapters/postgres');
  let app,doc,log;
  try {
    await db.query(fs.readFileSync(path.join(__dirname,'../db/tracker-schema.sql'),'utf8'));
    app=await store.addApplication({title:'Example',company:'Example Ltd'});
    [log,doc]=await Promise.all([store.addLog({date:'2026-12-16',applications:1,recruiters:0,projectHours:2}),store.addDocument({name:'test.txt',mimeType:'text/plain',contentBase64:Buffer.from('fixture').toString('base64')})]);
    await store.close();
    assert.equal((await store.getApplications()).find(a=>a.id===app.id).title,'Example');
    await Promise.all([store.updateApplication(app.id,{status:'Applied',id:'bad'}),store.updateApplication(app.id,{notes:'Saved note'})]);
    const updated=(await store.getApplications()).find(a=>a.id===app.id);
    assert.equal(updated.id,app.id); assert.equal(updated.status,'Applied');assert.equal(updated.notes,'Saved note');
    assert.equal((await store.getLogs()).find(l=>l.id===log.id).projectHours,2);
    assert.equal((await store.getDocumentFile(doc.id)).toString(),'fixture');
    assert.ok(!(await store.getDocuments()).find(d=>d.id===doc.id).contentBase64);
    assert.equal(await store.deleteDocument(doc.id),true);
    assert.equal(await store.getDocumentFile(doc.id),null);
    await store.deleteApplication(app.id);
    assert.ok(!(await store.getApplications()).find(a=>a.id===app.id));
  } finally {
    if(app) await db.query('DELETE FROM tracker_applications WHERE id=$1',[app.id]);
    if(log) await db.query('DELETE FROM tracker_logs WHERE id=$1',[log.id]);
    if(doc) await db.query('DELETE FROM tracker_documents WHERE id=$1',[doc.id]);
    await store.close();await db.end();
  }
});
