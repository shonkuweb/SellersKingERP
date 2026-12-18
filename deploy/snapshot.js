// Run locally before a first-time migration. Keep the resulting file private.
const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync, backup } = require('node:sqlite')

async function snapshot() {
  process.umask(0o077)
  const sourceDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data')
  const source = new DatabaseSync(path.join(sourceDir, 'erp.sqlite'), {readOnly:true})
  const file = path.join(fs.mkdtempSync(path.join(sourceDir, 'migration-')), 'erp.sqlite')
  try {
    await backup(source, file)
  } finally {
    source.close()
  }
  const copy = new DatabaseSync(file)
  try {
    copy.exec('PRAGMA secure_delete=ON; DELETE FROM sessions; VACUUM;')
    if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
        copy.prepare('PRAGMA foreign_key_check').get() ||
        copy.prepare('SELECT 1 FROM sessions').get()) throw Error('Snapshot verification failed')
    console.log(file)
  } finally {
    copy.close()
  }
}
snapshot().catch(error=>{console.error(error);process.exitCode=1})
