'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {AsyncLocalStorage}=require('node:async_hooks')
const local=new AsyncLocalStorage()
const embedded=process.env.TEST_PG==='1' && !process.env.VERCEL
const postgres=!!process.env.VERCEL || embedded || process.env.SPEED_POSTGRES==='1'
let sqlite,pool,ready
if(!postgres) {
  const file=process.env.DB_PATH || path.join(__dirname,'.data','speed.sqlite')
  process.umask(0o077)
  if(file!==':memory:') fs.mkdirSync(path.dirname(file),{recursive:true})
  sqlite=new (require('node:sqlite').DatabaseSync)(file)
  sqlite.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'))
  if(!sqlite.prepare('PRAGMA table_info(results)').all().some(col=>col.name==='language')) {
    sqlite.exec("ALTER TABLE results ADD COLUMN language TEXT NOT NULL DEFAULT 'en' CHECK(language IN ('en','hi'))")
  }
} else if(embedded) {
  pool=new (require('@electric-sql/pglite').PGlite)()
} else {
  if(!process.env.DATABASE_URL) throw Error('Missing DATABASE_URL')
  const url=new URL(process.env.DATABASE_URL)
  url.searchParams.delete('sslmode')
  const pg=require('pg')
  pg.types.setTypeParser(20,Number)
  pool=new pg.Pool({connectionString:url.href,ssl:{rejectUnauthorized:true},max:4,connectionTimeoutMillis:8000,idleTimeoutMillis:15000,allowExitOnIdle:true})
  pool.on('error',()=>console.error('Database connection interrupted'))
}
async function init() {
  if(!postgres) return
  if(!ready) {
    const schema=fs.readFileSync(path.join(__dirname,'postgres.sql'),'utf8')
    ready=(async()=>{
      if(embedded) return pool.exec(schema)
      const client=await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query('SELECT pg_advisory_xact_lock(876501)')
        await client.query(schema)
        await client.query('COMMIT')
      }catch(e){await client.query('ROLLBACK');throw e}
      finally{client.release()}
    })().catch(e=>{ready=null;throw e})
  }
  await ready
}
async function query(sql,args) {
  let index=0
  const statement=sql.replace(/\?/g,()=>'$'+(++index))
  return (local.getStore()||pool).query(statement,args)
}
async function all(sql,...args) {
  if(sqlite) return sqlite.prepare(sql).all(...args)
  return (await query(sql,args)).rows
}
async function one(sql,...args) {return (await all(sql,...args))[0]}
async function run(sql,...args) {
  if(sqlite) return sqlite.prepare(sql).run(...args)
  const returning=/^INSERT INTO (users|results)\b/.test(sql)
  const result=await query(sql+(returning?' RETURNING id':''),args)
  return {changes:result.rowCount??result.affectedRows,lastInsertRowid:result.rows[0]?.id}
}
async function transaction(fn) {
  if(embedded) return pool.transaction(tx=>local.run(tx,fn))
  if(sqlite) {
    sqlite.exec('BEGIN IMMEDIATE')
    try { const value=await fn(); sqlite.exec('COMMIT'); return value }
    catch(error){ sqlite.exec('ROLLBACK'); throw error }
  }
  const client=await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(876502)')
    const value=await local.run(client,fn)
    await client.query('COMMIT')
    return value
  } catch(error){await client.query('ROLLBACK');throw error}
  finally{client.release()}
}
module.exports={all,one,run,transaction,init,postgres}
