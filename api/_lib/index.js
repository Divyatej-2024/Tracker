function storageFactory() {
  const hosted = process.env.VERCEL === '1';
  const adapterName = (process.env.STORAGE_ADAPTER || (hosted ? 'postgres' : 'file')).toLowerCase();
  if (hosted && adapterName !== 'postgres') throw new Error('Vercel requires persistent PostgreSQL storage');
  // Static requires let serverless bundlers reliably include adapters.
  switch (adapterName) {
    case 'file': return require('./storage.adapters/file');
    case 'memory': return require('./storage.adapters/memory');
    case 'postgres': return require('./storage.adapters/postgres');
    default: throw new Error('Unknown STORAGE_ADAPTER');
  }
}
module.exports = storageFactory();
