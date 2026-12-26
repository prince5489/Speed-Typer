const test=require('node:test')
const assert=require('node:assert/strict')
const fixture=require('./fixture')
const {DatabaseSync}=require('node:sqlite')
const {replay}=require('../scoring')

test('score validation, corrections and timing',()=>{
  const c={started:1000,passage:'abc'.repeat(400),duration:15}
  assert.equal(replay(c,[[0,'x'],[120,'Backspace'],[250,'a']],16000).accuracy,50)
  assert.throws(()=>replay(c,[[0,'a']],2000))
  assert.throws(()=>replay(c,[[0,'abc']],16000))
  assert.throws(()=>replay(c,[[0,'a'],[100,'b'],[50,'c']],16000))
  assert.throws(()=>replay(c,Array.from({length:400},(_,i)=>[i*36,c.passage[i]]),16000))
  assert.throws(()=>replay(c,Array.from({length:15},()=>[0,'a']),16000))
})

test('accounts, access controls, friendship lifecycle, records, feed and rankings',async t=>{
  const app=await fixture(18981)
  const db=new DatabaseSync(app.file)
  t.after(async()=>{db.close(); await app.close()})
  function client(){
    let cookie=''
    return async (route,body={},status=200)=>{
      const res=await fetch(app.origin+'/api/'+route,{method:'POST',headers:{Origin:app.origin,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(body)})
      if(res.headers.get('set-cookie')) cookie=res.headers.get('set-cookie').split(';')[0]
      const data=await res.json()
      assert.equal(res.status,status,route+' '+(data.error||''))
      return data
    }
  }
  const a=client(),b=client(),c=client()
  const password='Test-only secret phrase 90210'
  const credentials=username=>({username,password})
  const me=async client=>(await client('state')).me
  const board={difficulty:'Easy',duration:15,period:'all'}
  assert.equal(await me(a),null)
  await a('board',board,401)
  assert.equal((await fetch(app.origin+'/server.js')).status,404)
  assert.equal((await fetch(app.origin+'/api/signup',{method:'POST'})).status,403)
  for(const [client,name] of [[a,'Alice'],[b,'Bob'],[c,'Charlie']]) await client('signup',credentials(name))
  await client()('signup',credentials('ALICE'),409)
  const A=await me(a),B=await me(b)
  await a('logout')
  assert.equal(await me(a),null)
  await a('login',{username:'Alice',password:'Wrong password phrase'},401)
  await a('login',credentials('Alice'))
  assert.deepEqual(await me(a),A)
  assert.deepEqual(Object.keys(A).sort(),['friendId','username'])
  const action=(client,to,action,status)=>client('friend',{friendId:to.friendId,action},status)
  await action(a,A,'send',400)
  await a('lookup',{friendId:'ST-123'},400)
  assert.deepEqual(await a('lookup',{friendId:B.friendId}),B)
  await action(a,B,'send')
  await action(a,B,'send',409)
  await action(b,A,'send',409)
  await action(a,B,'accept',403)
  await action(c,A,'accept',404)
  await action(a,B,'cancel')
  await action(a,B,'send')
  await action(b,A,'decline')
  await action(a,B,'send')
  assert.equal((await b('state')).activity.length,1)
  await action(b,A,'accept')
  await a('prepare',{difficulty:'Easy',duration:25},400)
  const {id}=await a('prepare',board)
  await b('start',{id},409)
  await a('start',{id})
  await a('finish',{id,events:[[0,'a']]},422)
  await a('finish',{id,wpm:300,events:[]},400)
  async function complete(client,n,bad=0,opts=board) {
    const {id,passage}=await client('prepare',opts)
    await client('start',{id})
    // Advance only the disposable test database clock for this challenge.
    db.prepare('UPDATE challenges SET started=? WHERE id=?').run(Date.now()-opts.duration*1000,id)
    const events=Array.from({length:n+bad},(_,i)=>[i*120,i>=n?'~':passage[i]])
    const saved=await client('finish',{id,events})
    await client('finish',{id,events},409)
    return saved
  }
  assert.equal((await complete(a,50,1)).wpm,40)
  assert.equal((await complete(a,40)).record,false)
  assert.deepEqual((await complete(b,50)).overtook,['Alice'])
  const ranks=await a('board',board)
  assert.equal(ranks[0].username,'Bob')
  assert.equal(ranks[1].change,-1)
  assert.equal((await c('board',board)).length,1)
  assert.equal((await c('state')).activity.length,0)
  assert.equal((await a('state')).tests.length,2)
  assert.equal((await a('board',{...board,duration:30}))[0].wpm,undefined)
  assert.equal((await complete(a,20,0,{...board,difficulty:'Hard'})).record,true)
  assert.equal((await complete(a,20,0,{...board,duration:30})).record,true)
  assert.deepEqual((await complete(a,60)).overtook,['Bob'])
  const events=(await b('state')).activity
  assert.equal(events.filter(e=>e.message.includes('passed you')).length,1)
  await b('read',{through:events[0].id})
  assert((await b('state')).activity.every(e=>e.seen))
  db.exec('UPDATE results SET date=date-8*86400000')
  assert.equal((await a('board',{...board,period:'weekly'}))[0].date,undefined)
  assert.equal((await a('board',board))[0].wpm,48)
  await action(a,B,'remove')
  assert.equal((await b('board',board)).length,1)
  assert(!(await b('state')).activity.some(e=>e.message.includes('Alice')))
})
