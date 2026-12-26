const {createHash}=require('node:crypto')
const http=require('node:http')
const assert=require('node:assert/strict')
assert(!process.env.VERCEL && !process.env.DATABASE_URL && process.env.TEST_PG==='1')
const {init,run}=require('../database')
;(async()=>{
  await init()
  await run('INSERT INTO dashboard_owner(slot,setup_hash,expires) VALUES(1,?,?)',
    createHash('sha256').update(process.env.FIXTURE_CODE).digest('hex'),Date.now()+300000)
  const server=http.createServer(require('../server'))
  server.listen(Number(process.env.PORT),'127.0.0.1',()=>console.log('Ready'))
})()
