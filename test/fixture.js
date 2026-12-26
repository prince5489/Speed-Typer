const {spawn} = require('node:child_process')
const path=require('node:path')
const fs=require('node:fs')
const os=require('node:os')
const {once}=require('node:events')
async function fixture(port) {
  const origin='http://127.0.0.1:'+port
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'speed-test-'))
  const file=path.join(tmp,'test.sqlite')
  const child=spawn(process.execPath,['server.js'],{cwd:path.join(__dirname,'..'),
    env:{...process.env,VERCEL:'',SPEED_POSTGRES:'',DATABASE_URL:'',HOST:'127.0.0.1',PORT:String(port),ORIGIN:origin,DB_PATH:file},stdio:['ignore','pipe','inherit']})
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Test server stopped')})])
  return {origin,file,close:async()=>{
    child.kill()
    await once(child,'exit')
    fs.rmSync(tmp,{recursive:true,force:true})
  }}
}
module.exports=fixture
