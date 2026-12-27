'use strict'
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const scrypt = require('node:util').promisify(crypto.scrypt)
const {all,one,run,transaction,init,postgres}=require('./database')
const makeBatch = require('./passages')
const hindiBatch = require('./hindi')
const canUseHindi = user => user.username.toLowerCase()==='sat'
const {check,validateMode,replay} = require('./scoring')
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 8765)
const origin = process.env.VERCEL ? 'https://speed-typerr.vercel.app' : process.env.ORIGIN || 'http://127.0.0.1:'+port
const secure = origin.startsWith('https://')
if(new URL(origin).origin!==origin || (!secure && (!['127.0.0.1','localhost'].includes(host) || !['localhost','127.0.0.1'].includes(new URL(origin).hostname)))) {
  throw Error('Set ORIGIN to your exact HTTPS origin for network use.')
}
const random=()=>crypto.randomBytes(32).toString('hex')
const hash=value=>crypto.createHash('sha256').update(value).digest('hex')
const cookie=secure?'__Host-speed':'speed'
const lifetime=30*86400
const digest=(password,salt)=>scrypt(password,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024})
const limits=new Map()
function throttle(key,n) {
  let bucket=limits.get(key)
  if(!bucket || bucket.until<=Date.now()) {
    bucket={count:0,until:Date.now()+60000}
    limits.set(key,bucket)
  }
  check(++bucket.count<=n,'Too many requests. Try again in a minute.',429)
}
const streams=new Map()
function refresh(...ids) {
  for(const [res,client] of streams) if(ids.includes(client.id)) res.write('data: update\n\n')
}
async function session(id) {
  return await one('SELECT u.id,username,"friendId", EXISTS(SELECT 1 FROM dashboard_owner WHERE owner_id=u.id) AS admin FROM sessions s JOIN users u ON u.id=s."user" WHERE hash=? AND s.expires>?',id,Date.now())
}
if(!postgres) setInterval(async()=>{
  for(const [res,client] of streams) {
    if(!await session(client.hash)) {res.write('data: logout\n\n'); res.end(); streams.delete(res)}
    else res.write(': keepalive\n\n')
  }
  for(const [key,v] of limits) if(v.until<Date.now()) limits.delete(key)
  await run('DELETE FROM sessions WHERE expires<=?',Date.now())
  await run('DELETE FROM challenges WHERE created<? AND (started IS NULL OR started<?)',Date.now()-3600000,Date.now()-180000)
},20000).unref()
function setCookie(res,token) {
  res.setHeader('Set-Cookie',cookie+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(token?lifetime:0)+(secure?'; Secure':''))
}
let hashing=0
async function authenticate(req,res,signup,body,old) {
  const {username,password}=body
  throttle('auth:'+(process.env.VERCEL ? req.headers['x-real-ip'] : req.socket.remoteAddress),20)
  check(typeof username==='string' && /^[a-zA-Z0-9_]{3,24}$/.test(username),'Use 3–24 letters, numbers or underscores for your username.')
  check(typeof password==='string' && password.length>=15 && password.length<=128,'Use a password with 15–128 characters.')
  throttle('name:'+username.toLowerCase(),10)
  check(hashing<3,'Sign-in is busy. Try again shortly.',503)
  let user=await one('SELECT * FROM users WHERE lower(username)=lower(?)',username)
  check(hashing<3,'Sign-in is busy. Try again shortly.',503)
  const salt=signup || !user?random():user.salt
  let derived
  hashing++
  try { derived=await digest(password,salt) } finally { hashing-- }
  if(signup) {
    const friendId='ST-'+crypto.randomBytes(8).toString('hex').toUpperCase()
    const result=await run('INSERT INTO users(username,"friendId",salt,digest) VALUES(?,?,?,?) ON CONFLICT DO NOTHING',username,friendId,salt,derived.toString('hex'))
    check(result.changes,'That username is unavailable.',409)
    user={id:result.lastInsertRowid}
  } else {
    check(user && crypto.timingSafeEqual(derived,Buffer.from(user.digest,'hex')),'Username or password incorrect.',401)
  }
  const token=random()
  await run('DELETE FROM sessions WHERE hash=?',old)
  await run('INSERT INTO sessions VALUES(?,?,?)',hash(token),user.id,Date.now()+lifetime*1000)
  setCookie(res,token)
  return {ok:true}
}
async function contacts(id) {
  return all(`SELECT u.id,username,"friendId",
    CASE WHEN accepted=1 THEN 'friends' WHEN sender=? THEN 'sent' ELSE 'incoming' END AS status
    FROM friendships f JOIN users u ON u.id=CASE WHEN lo=? THEN hi ELSE lo END
    WHERE lo=? OR hi=? ORDER BY created DESC`,id,id,id,id)
}
async function friends(id) { return (await contacts(id)).filter(f=>f.status==='friends') }
function publicUser({username,friendId}) {return {username,friendId}}
async function notify(recipient,actor,event,message) {
  await run('INSERT INTO notifications(recipient,actor,event,message,date) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING',recipient,actor,event,message,Date.now())
}
async function lookup(friendId,user) {
  check(typeof friendId==='string' && /^ST-[A-F0-9]{16}$/.test(friendId),'Enter the complete Friend ID.')
  const other=await one('SELECT id,"friendId",username FROM users WHERE "friendId"=?',friendId)
  check(other,'No user found for this Friend ID.',404)
  check(other.id!==user.id,'This is your own Friend ID.')
  return other
}
async function changeFriend(user,other,action) {
  const a=user.id,b=other.id, pair=[Math.min(a,b),Math.max(a,b)]
  const edge=await one('SELECT * FROM friendships WHERE lo=? AND hi=?',...pair)
  if(action==='send') {
    check(!edge,'Already friends or a request is pending.',409)
    await run('INSERT INTO friendships VALUES(?,?,?,0,?)',...pair,a,Date.now())
    await notify(b,a,'request:'+a,user.username+' sent a friend request.')
  } else {
    check(edge,'This request or friendship no longer exists.',404)
    if(action==='remove') check(edge.accepted,'Not friends.',409)
    else {
      check(['accept','decline','cancel'].includes(action) && !edge.accepted,'Invalid request action.',409)
      check(edge.sender===(action==='cancel'?a:b),'Only the correct party can do that.',403)
    }
    await run("DELETE FROM notifications WHERE recipient=? AND event=?",edge.sender===a?b:a,'request:'+edge.sender)
    if(action==='accept') {
      await run('UPDATE friendships SET accepted=1 WHERE lo=? AND hi=?',...pair)
      await notify(b,a,'accepted:'+a,user.username+' accepted your friend request.')
    } else {
      await run('DELETE FROM friendships WHERE lo=? AND hi=?',...pair)
      if(action==='remove') await run('DELETE FROM notifications WHERE (recipient=? AND actor=?) OR (recipient=? AND actor=?)',a,b,b,a)
    }
  }
  return {ok:true}
}
async function best(id,mode,seconds,since=0,before=Number.MAX_SAFE_INTEGER,language='en') {
  return await one(`SELECT wpm,accuracy,date FROM results WHERE "user"=? AND difficulty=? AND duration=? AND date>=? AND id<CAST(? AS BIGINT) AND language=?
    ORDER BY wpm DESC,accuracy DESC,date,id LIMIT 1`,id,mode,seconds,since,before,language)
}
const beats=(score,old)=>!old || score.wpm>old.wpm || (score.wpm===old.wpm && score.accuracy>old.accuracy)
async function board(user,body) {
  const {difficulty,duration,period}=body
  validateMode(difficulty,duration)
  check(['weekly','all'].includes(period),'Invalid period.')
  const since=period==='weekly'?Date.now()-7*86400000:0
  const group=[user,...await friends(user.id)]
  // Compare the same group immediately before its latest qualifying result.
  const ids=group.map(u=>u.id)
  const latest=(await one('SELECT max(id) AS n FROM results WHERE "user" IN ('+ids.map(()=>'?').join(',')+') AND difficulty=? AND duration=? AND date>=? AND language=\'en\'',...ids,difficulty,duration,since)).n || 0
  async function ranking(before) {
    return (await Promise.all(group.map(async u=>({...publicUser(u),...await best(u.id,difficulty,duration,since,before)}))))
      .sort((a,b)=>(b.wpm??-1)-(a.wpm??-1) || b.accuracy-a.accuracy || a.date-b.date || a.username.localeCompare(b.username))
  }
  const old=await ranking(latest)
  return (await ranking()).map((row,i)=>{
    const prev=old.findIndex(r=>r.friendId===row.friendId && r.date)
    return {...row,change:prev<0?null:prev-i}
  })
}
async function finish(user,body) {
  const test=await one('SELECT * FROM challenges WHERE id=? AND "user"=?',body.id,user.id)
  check(test,'Test expired or already submitted.',409)
  const date=Date.now()
  const score=replay(test,body.events,date)
  const {difficulty,duration}=test
  const language=/^[\u0900-\u097f]/u.test(test.passage)?'hi':'en'
  if(language==='hi') check(canUseHindi(user),'Hindi is unavailable for this account.',403)
  const old=await best(user.id,difficulty,duration,0,undefined,language)
  const record=beats(score,old)
  const result=await run('INSERT INTO results(challenge,"user",difficulty,duration,wpm,accuracy,mistakes,date,timeline,record,language) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
    test.id,user.id,difficulty,duration,score.wpm,score.accuracy,score.mistakes,date,JSON.stringify(score.timeline),Number(record),language)
  await run('DELETE FROM challenges WHERE id=?',test.id)
  const group=language==='hi'?[]:await friends(user.id), overtook=[]
  if(record) {
    const label=(language==='hi'?'Hindi · ':'')+difficulty+' · '+duration+'s'
    const message=user.username+' set a new '+label+' record with '+score.wpm+' WPM and '+score.accuracy+'% accuracy.'
    for(const friend of group) {
      const rival=await best(friend.id,difficulty,duration)
      const passed=rival && beats(score,rival) && (!old || beats(rival,old) || rival.wpm===old.wpm && rival.accuracy===old.accuracy && rival.date<old.date)
      if(passed) overtook.push(friend.username)
      await notify(friend.id,user.id,'record:'+result.lastInsertRowid,message+(passed?' They passed you!':''))
    }
    await notify(user.id,user.id,'record:'+result.lastInsertRowid,message+(overtook.length?' You moved up the leaderboard!':''))
  }
  return {response:{...score,language,difficulty,duration,date,record,overtook},targets:[user.id,...group.map(f=>f.id)]}
}
async function api(route,user,body) {
  const id=user.id
  switch(route) {
    case 'admin': {
      check(user.admin,'Owner access required.',403)
      const rows=await all(`SELECT u.id,u.username,r.difficulty,r.duration,
        COUNT(r.id) AS tests,MAX(r.wpm) AS best,SUM(r.wpm) AS speed,
        SUM(r.accuracy) AS accuracy,SUM(r.mistakes) AS errors,MAX(r.date) AS latest
        FROM users u LEFT JOIN results r ON r."user"=u.id
        GROUP BY u.id,u.username,r.difficulty,r.duration ORDER BY u.id DESC`)
      return {rows}
    }
    case 'claim-owner': {
      throttle('owner:'+id,5)
      check(typeof body.code==='string' && /^[a-f0-9]{64}$/.test(body.code),'Invalid setup code.',403)
      const claimed=await run(`UPDATE dashboard_owner SET owner_id=?,setup_hash=NULL,expires=NULL
        WHERE slot=1 AND owner_id IS NULL AND setup_hash=? AND expires>?`,id,hash(body.code),Date.now())
      check(claimed.changes,'Setup code is invalid, expired or already used.',403)
      return {ok:true}
    }
    case 'state': return {
      admin:Boolean(user.admin),
      hindi:canUseHindi(user),
      me:publicUser(user),
      polling:postgres,
      people:(await contacts(id)).map(({id,...person})=>person),
      activity:await all('SELECT id,message,date,seen FROM notifications WHERE recipient=? ORDER BY id DESC LIMIT 60',id),
      tests:(await all('SELECT language,difficulty,duration,wpm,accuracy,mistakes,date,timeline FROM results WHERE "user"=? ORDER BY date DESC',id))
        .map(t=>({...t,timeline:JSON.parse(t.timeline)}))
    }
    case 'read':
      check(Number.isSafeInteger(body.through),'Invalid notification.')
      await run('UPDATE notifications SET seen=1 WHERE recipient=? AND id<=?',id,body.through)
      refresh(id)
      return {ok:true}
    case 'lookup':
    case 'friend': {
      throttle('friend:'+id,60)
      const other=await lookup(body.friendId,user)
      if(route==='lookup') return publicUser(other)
      const result=await transaction(()=>changeFriend(user,other,body.action))
      refresh(id,other.id)
      return result
    }
    case 'board': return board(user,body)
    case 'prepare': {
      throttle('prepare:'+id,60)
      validateMode(body.difficulty,body.duration)
      const language=body.language??'en'
      check(language==='en' || (language==='hi' && canUseHindi(user)),'Language unavailable for this account.',403)
      const generate=language==='hi'?hindiBatch:makeBatch
      const text=[]
      while(text.length<1050) text.push(...generate(body.difficulty))
      const challenge=random(), passage=text.join(' ')+' '
      await run('DELETE FROM challenges WHERE created<? AND (started IS NULL OR started<?)',Date.now()-3600000,Date.now()-180000)
      await run('DELETE FROM sessions WHERE expires<=?',Date.now())
      await run('INSERT INTO challenges VALUES(?,?,?,?,?,?,NULL)',challenge,id,body.difficulty,body.duration,passage,Date.now())
      return {id:challenge,passage}
    }
    case 'start': {
      check(typeof body.id==='string','Invalid test.')
      const now=Date.now()
      await transaction(async()=>{
        const updated=await run('UPDATE challenges SET started=? WHERE id=? AND "user"=? AND started IS NULL AND created>?',now,body.id,id,now-3600000)
        check(updated.changes,'Test unavailable. Restart to get a new passage.',409)
        await run('DELETE FROM challenges WHERE "user"=? AND id<>? AND started IS NOT NULL',id,body.id)
      })
      return {ok:true}
    }
    case 'finish': {
      check(typeof body.id==='string' && Object.keys(body).every(k=>['id','events'].includes(k)),'Send only the challenge and keystrokes.')
      const {response,targets}=await transaction(()=>finish(user,body))
      refresh(...targets)
      return response
    }
    default: check(false,'Not found.',404)
  }
}

const assets=new Set(['index.html','style.css','keys.js','keyboard.js','results.js','practice.js','passages.js','social.js','social.css','admin.js'])
async function handle(req,res) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
  res.setHeader('Content-Type','application/json; charset=utf-8')
  const send=value=>res.end(JSON.stringify(value))
  try {
    const url=req.url.split('?')[0]
    if(!url.startsWith('/api/')) {
      const name=url==='/'?'index.html':url.slice(1)
      check(req.method==='GET' && assets.has(name),'Not found.',404)
      const type=name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'
      res.setHeader('Content-Type',type+'; charset=utf-8')
      return res.end(fs.readFileSync(path.join(__dirname,name)))
    }
    const route=url.slice(5)
    const sid=hash((req.headers.cookie||'').split(/; */).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1)||'')
    if(route==='events' && !postgres && req.method==='GET') {
      check(!req.headers.origin || req.headers.origin===origin,'Invalid origin.',403)
      await init()
      const user=await session(sid)
      check(user,'Login required.',401)
      res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
      streams.set(res,{hash:sid,id:user.id})
      res.on('close',()=>streams.delete(res))
      return res.write('data: connected\n\n')
    }
    check(req.method==='POST' && req.headers.origin===origin && req.headers['content-type']==='application/json','Use the configured site address.',403)
    let data=''
    if (process.env.VERCEL && req.body!==undefined) {
      data=typeof req.body==='string'?req.body:JSON.stringify(req.body)
      check(data.length<=100000,'Payload too large.',413)
    } else {
    req.setEncoding('utf8')
    for await (const chunk of req) {
      data+=chunk
      check(data.length<=100000,'Payload too large.',413)
    }
    }
    let body
    try { body=JSON.parse(data) } catch { check(false,'Invalid JSON.') }
    check(body && typeof body==='object' && !Array.isArray(body),'Invalid request.')
    if(route==='state' && sid===hash('')) return send({me:null})
    await init()
    if(route==='signup'||route==='login') return send(await authenticate(req,res,route==='signup',body,sid))
    if(route==='logout') {
      await run('DELETE FROM sessions WHERE hash=?',sid)
      setCookie(res,'')
      for(const [stream,c] of streams) if(c.hash===sid) stream.end('data: logout\n\n')
      return send({ok:true})
    }
    const user=await session(sid)
    if(!user && route==='state') return send({me:null})
    check(user,'Log in to continue.',401)
    check(!req.headers['x-player'] || req.headers['x-player']===user.friendId,'Account changed. Reload the page.',409)
    throttle('api:'+user.id,360)
    send(await api(route,user,body))
  } catch(err) {
    res.statusCode=err.status || 500
    if(!err.status) console.error('Server error',err.code || err.name)
    send({error:err.status?err.message:'Unable to process this request.'})
  }
}
module.exports=handle
if(require.main===module) http.createServer(handle).listen(port,host,()=>console.log('Speed Typer listening at '+origin))
