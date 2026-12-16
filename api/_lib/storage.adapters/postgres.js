// Dedicated single-user Tracker database. All data queries use parameters.
const { Pool } = require('pg');
const { randomUUID } = require('node:crypto');
let pool;
function getPool() {
  const url = process.env.TRACKER_DATABASE_URL;
  if (!url) throw new Error('Persistent storage is not configured');
  if (!pool) pool = new Pool({connectionString:url,max:3,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,allowExitOnIdle:true});
  return pool;
}
async function query(text, values=[]) {
  try { return await getPool().query(text, values); }
  catch { throw new Error('Persistent storage unavailable'); }
}
const now=()=>new Date().toISOString();
const text=v=>String(v??'').trim();
const allowed=['title','company','dateApplied','status','tags','notes','archived'];
const normalizeTags=v=>Array.isArray(v)?v.map(text).filter(Boolean):text(v).split(',').map(text).filter(Boolean);
function normalizeApplication(input) {
  return {title:text(input.title),company:text(input.company),dateApplied:text(input.dateApplied),status:text(input.status)||'Saved',tags:normalizeTags(input.tags),notes:text(input.notes),archived:Boolean(input.archived)};
}
async function getApplications() {
  const result=await query('SELECT payload FROM tracker_applications ORDER BY created_at DESC');
  return result.rows.map(r=>r.payload);
}
async function addApplication(input) {
  const app={...normalizeApplication(input),id:randomUUID(),createdAt:now()};
  await query('INSERT INTO tracker_applications (id, payload) VALUES ($1,$2)',[app.id,app]);
  return app;
}
async function updateApplication(id, updates) {
  const normalized=normalizeApplication(updates);
  const patch={};
  for (const key of allowed) if(Object.prototype.hasOwnProperty.call(updates,key)) patch[key]=normalized[key];
  const result=await query('UPDATE tracker_applications SET payload=payload || $2::jsonb WHERE id=$1 RETURNING payload',[id,patch]);
  if (!result.rowCount) throw new Error('Not found');
  return result.rows[0].payload;
}
async function deleteApplication(id) {await query('DELETE FROM tracker_applications WHERE id=$1',[id]);return true;}
async function getLogs() {
  const result=await query("SELECT payload FROM tracker_logs ORDER BY payload->>'date' DESC, created_at DESC");
  return result.rows.map(r=>r.payload);
}
async function addLog(input) {
  const date=text(input.date);
  const metrics=[Number(input.applications),Number(input.recruiters),Number(input.projectHours)];
  if(!date) throw new Error('Date is required');
  if(!metrics.every(v=>Number.isFinite(v)&&v>=0)) throw new Error('Metrics must be non-negative numbers');
  const log={id:randomUUID(),date,applications:metrics[0],recruiters:metrics[1],projectHours:metrics[2],createdAt:now()};
  await query('INSERT INTO tracker_logs (id,payload) VALUES ($1,$2)',[log.id,log]);
  return log;
}
async function getDocuments() {
  const result=await query('SELECT payload FROM tracker_documents ORDER BY created_at DESC');
  return result.rows.map(r=>r.payload);
}
async function addDocument(input) {
  const name=text(input.name), mimeType=text(input.mimeType)||'application/octet-stream';
  if(!name||name.length>255) throw new Error('Invalid document name');
  if(typeof input.contentBase64!=='string'||input.contentBase64.length>14*1024*1024) throw new Error('Invalid document content');
  const content=Buffer.from(input.contentBase64,'base64');
  if(content.length>10*1024*1024) throw new Error('Document too large');
  const doc={id:randomUUID(),name,mimeType,filename:name,createdAt:now()};
  await query('INSERT INTO tracker_documents (id,payload,content) VALUES ($1,$2,$3)',[doc.id,doc,content]);
  return doc;
}
async function getDocumentFile(id) {
  const result=await query('SELECT content FROM tracker_documents WHERE id=$1',[id]);
  return result.rows[0]?.content??null;
}
async function deleteDocument(id) {
  const result=await query('DELETE FROM tracker_documents WHERE id=$1',[id]);
  return result.rowCount>0;
}
async function close(){if(pool){const current=pool;pool=undefined;await current.end();}}
module.exports={getApplications,addApplication,updateApplication,deleteApplication,getLogs,addLog,getDocuments,addDocument,getDocumentFile,deleteDocument,close};
