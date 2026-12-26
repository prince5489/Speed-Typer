// Run locally with trusted database access. Never serve the generated file.
const fs=require('node:fs')
const crypto=require('node:crypto')
const {init,run}=require('./database')
async function provision(){
  await init()
  const code=crypto.randomBytes(32).toString('hex')
  const digest=crypto.createHash('sha256').update(code).digest('hex')
  const expires=Date.now()+7*86400000
  const dir=process.env.SPEED_POSTGRES==='1'?'production':'local'
  fs.mkdirSync('.data',{recursive:true,mode:0o700})
  const file='.data/'+dir+'-owner-code.txt'
  const fd=fs.openSync(file,'wx',0o600)
  try {
    fs.writeFileSync(fd,code+'\n')
    const result=await run(`INSERT INTO dashboard_owner(slot,setup_hash,expires) VALUES(1,?,?)
      ON CONFLICT(slot) DO UPDATE SET setup_hash=excluded.setup_hash,expires=excluded.expires
      WHERE dashboard_owner.owner_id IS NULL AND dashboard_owner.expires<?`,digest,expires,Date.now())
    if(!result.changes) throw Error('Owner already set or an active code exists.')
    console.log('Private setup file:',file,'Expires:',new Date(expires).toISOString())
  } catch(error) {
    fs.unlinkSync(file)
    throw error
  } finally {fs.closeSync(fd)}
}
provision().catch(error=>{console.error('Setup failed:',error.code||error.name);process.exitCode=1})
