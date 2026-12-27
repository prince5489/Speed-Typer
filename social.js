// Guest practice does not depend on a network connection.
let player=null, race=null, loadingRace=false, generation=0, socialPage='', stream
let sessionReady=false, syncing=0, boardVersion=0, submitting=false
let filters={difficulty:'Easy',duration:30,period:'all'}
const titles={admin:'Admin dashboard',owner:'Owner setup',board:'Leaderboard',friends:'Friends',profile:'Profile',login:'Login',signup:'Create account'}
function notice(text='') {
  $('notice').textContent=text
  $('notice').hidden=!text
}
async function request(route,body={}) {
  const headers={'Content-Type':'application/json'}
  if(player && route!=='state') headers['X-Player']=player.me.friendId
  let res
  try {
    res=await fetch('/api/'+route,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(13000)})
  } catch { throw Error('Connection unavailable. Check the server and try again.') }
  if(!res.headers.get('content-type')?.includes('application/json')) throw Error('Accounts require the Speed Typer server.')
  const data=await res.json()
  if(!res.ok) throw Error(data.error || 'Please try again.')
  return data
}
function markNav(page) {
  for(const button of $('navigation').children) {
    if(button.dataset.page===page || (page==='signup' && button.id==='account')) button.setAttribute('aria-current','page')
    else button.removeAttribute('aria-current')
  }
}
function accountNav() {
  $('language').hidden=$('historyLanguage').hidden=!player?.hindi
  $('adminTab').hidden=!player?.admin
  if(socialPage==='admin' && !player?.admin) reset(false)
  $('account').textContent=player?'Logout':'Login'
  $('account').dataset.page=player?'logout':'login'
  const n=player?.activity.filter(a=>!a.seen).length || 0
  $('alertCount').hidden=!n
  $('alertCount').textContent=n
}
function prepareRace() {
  const version=++generation
  race=null
  loadingRace=!!player
  if(!player) return showCaret()
  $('status').textContent='Loading ranked test…'
  request('prepare',{difficulty,duration,language}).then(({id,passage})=>{
    if(version!==generation) return
    race={id,words:passage.trim().split(' '),events:[]}
    loadingRace=false
    showCaret()
    $('status').textContent=(language==='hi'?'हिन्दी अभ्यास · ':'Ranked · ')+player.me.username
    if(language==='hi' && !$('practice').hidden) entry.focus({preventScroll:true})
  }).catch(error=>{
    if(version!==generation) return
    $('status').textContent='Test unavailable · Restart to retry'
    notice(error.message)
  })
}
async function submitRace(current,result) {
  submitting=true
  $('status').textContent='Verifying result…'
  $('navigation').inert=true
  $('practice').inert=true
  try {
    const failure=await current.start
    if(failure) throw failure
    const saved=await request('finish',{id:current.id,events:current.events})
    if(!player || race!==current) return
    if(!player.tests.some(t=>t.date===saved.date)) player.tests.unshift(saved)
    filters={difficulty:saved.difficulty,duration:saved.duration,period:'all'}
    showResult(saved,true)
  } catch(error) {
    if(race===current) {
      notice(error.message)
      showResult(result,false,true)
    }
  } finally {
    submitting=false
    $('navigation').inert=false
    $('practice').inert=false
  }
}
async function syncAccount(initial=false) {
  const ticket=++syncing
  const data=await request('state')
  if(initial && data.me && started!==null && !race) {
    notice('This test began as a guest. Reload after finishing to use your account.')
    return
  }
  if(ticket!==syncing) return
  if(!initial && player && player.me.friendId!==data.me?.friendId) return location.reload()
  player=data.me?data:null
  accountNav()
  if(!player) return
  if(initial && player.polling) {
    let busy=false
    setInterval(async()=>{
      if(busy || document.hidden || !player || submitting || (started!==null&&!finished)) return
      busy=true
      try {await syncAccount()} catch {notice('Could not refresh account. Retrying…')}
      finally {busy=false}
    },5000)
  }
  if(initial && !player.polling) {
    stream?.close()
    stream=new EventSource('/api/events')
    stream.onerror=()=>{
      if(player && stream.readyState===EventSource.CLOSED) syncAccount().catch(()=>notice('Live updates unavailable. Reload to reconnect.'))
    }
    stream.onmessage=e=>{
      if(e.data==='logout') { stream.close(); return location.reload() }
      syncAccount().catch(error=>notice(error.message))
    }
  }
  if(!$('social').hidden) {
    if(socialPage==='board') refreshBoard()
    if(socialPage==='friends' && !$('lists')?.contains(document.activeElement)) renderFriends()
    if(socialPage==='profile') renderProfile()
  }
}
async function bootAccount() {
  if(location.protocol==='file:') { sessionReady=true; return }
  try {
    await syncAccount(true)
    if(player?.hindi) {
      language='hi'
      try {
        if(localStorage.getItem('speedtyper.language.'+player.me.friendId)==='en') language='en'
      } catch {}
    }
    if(player) reset(false)
  } catch { notice('Accounts are offline. Guest practice is available.') }
  finally { sessionReady=true }
  openOwnerLink()
}
function button(label,fn,style='') {
  const b=document.createElement('button')
  b.type='button'
  b.className=style
  b.textContent=label
  b.onclick=async()=>{
    b.disabled=true
    try {await fn()} catch(error) {notice(error.message)}
    finally {b.disabled=false}
  }
  return b
}
function node(tag,text,style='') {
  const el=document.createElement(tag)
  if(text!==undefined) el.textContent=text
  el.className=style
  return el
}
function identity(user) {
  const box=node('div',undefined,'identity')
  const icon=node('span',user.username.slice(0,2).toUpperCase(),'avatar')
  icon.setAttribute('aria-hidden','true')
  icon.style.setProperty('--hue',parseInt(user.friendId.slice(-4),16)%360)
  box.append(icon,node('span',user.username))
  return box
}
function friendIdBlock() {
  const block=node('div',undefined,'idblock')
  block.append(node('span','Your Friend ID'),node('code',player.me.friendId))
  block.append(button('Copy ID',async()=>{
    try { await navigator.clipboard.writeText(player.me.friendId); notice('Friend ID copied.') }
    catch { notice('Clipboard unavailable. Select the Friend ID to copy it.') }
  }))
  return block
}
function go(page) {
  if(submitting) return
  if(!sessionReady && page!=='practice') return notice('Checking your session. Please try again shortly.')
  if(!$('practice').hidden && started!==null && !finished && !confirm('Leave this test? Your unfinished attempt will be discarded.')) return
  if(started!==null && !finished) {
    clearInterval(interval)
    started=null
  }
  notice()
  if(page==='practice') return reset()
  if(page==='admin' && !player?.admin) return notice('Owner access required.')
  if(page==='logout') {
    request('logout').then(()=>location.reload()).catch(error=>{ reset(false); notice(error.message) })
    return
  }
  ++generation
  socialPage=page
  $('socialTitle').textContent=titles[page]
  showPage('social')
  $('socialTitle').focus({preventScroll:true})
  const body=$('socialBody')
  body.replaceChildren()
  if(page==='admin') return renderAdmin()
  if(page==='owner') return ownerSetup()
  if(page==='login'||page==='signup') return renderLogin(page==='signup')
  if(!player) {
    const reason={board:'Compare your verified scores with accepted friends.',friends:'Get a Friend ID, send requests and see friends’ records.',profile:'Keep your personal records and history across devices.'}
    body.append(node('h2','Log in to continue'),node('p',reason[page]+' Guest practice and local history are always available.'),
      button('Login',()=>go('login'),'primary'),button('Continue as guest',()=>go('practice')))
  } else if(page==='profile') renderProfile()
  else if(page==='friends') setupFriends()
  else setupBoard()
}
document.getElementById('navigation').onclick=e=>{
  const item=e.target.closest('button')
  if(item) go(item.dataset.page)
}
function renderLogin(signup) {
  const body=$('socialBody')
  body.innerHTML='<form id="auth"><label>Username<input name="username" required autocomplete="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}"></label><small>3–24 letters, numbers or underscores</small><label>Password<input name="password" type="password" required minlength="15" maxlength="128"></label><small>15–128 characters</small><button class="primary"></button><p role="alert"></p></form>'
  const form=$('auth'), submit=form.querySelector('button')
  form.elements.password.autocomplete=signup?'new-password':'current-password'
  submit.textContent=signup?'Create account':'Login'
  form.append(button(signup?'Already registered? Login':'Create an account',()=>go(signup?'login':'signup')))
  form.onsubmit=async e=>{
    e.preventDefault()
    submit.disabled=true
    submit.textContent='Please wait…'
    try {
      await request(signup?'signup':'login',Object.fromEntries(new FormData(form)))
      form.reset()
      location.reload()
    } catch(error) {
      form.querySelector('p').textContent=error.message
      submit.textContent=signup?'Create account':'Login'
      submit.disabled=false
    }
  }
}
function renderProfile() {
  const body=$('socialBody'), tests=player.tests
  const best=tests.reduce((a,t)=>better(t,a)?t:a,null)
  const stats=node('div',undefined,'metrics')
  const avg=tests.length?Math.round(tests.reduce((sum,t)=>sum+t.accuracy,0)/tests.length)+'%':'—'
  for(const [label,value] of [['Personal best',best?best.wpm+' WPM':'—'],['Avg. accuracy',avg],['Total tests',tests.length]]) {
    const tile=node('div',label)
    tile.append(node('b',value))
    stats.append(tile)
  }
  body.replaceChildren(identity(player.me),friendIdBlock(),stats,node('h2','Recent tests'))
  if(!tests.length) body.append(node('p','Complete a test to start your account history.'))
  for(const t of tests.slice(0,5)) {
    body.append(button((t.language==='hi'?'हिन्दी · ':'')+t.difficulty+' · '+t.duration+'s · '+t.wpm+' WPM · '+t.accuracy+'% · '+dateFormat.format(t.date),()=>showResult(t),'recent'))
  }
  body.append(button('Full history →',showHistory,'primary'))
}
function friendAction(person,action) {
  return button(action[0].toUpperCase()+action.slice(1)+(action==='send'?' request':''),async()=>{
    if(action==='remove'&&!confirm('Remove '+person.username+' from your friends?')) return
    await request('friend',{action,friendId:person.friendId})
    $('found')?.replaceChildren()
    await syncAccount()
  },['accept','send'].includes(action)?'primary':'')
}
function setupFriends() {
  const body=$('socialBody')
  body.append(friendIdBlock())
  const form=node('form')
  form.id='searchFriend'
  form.innerHTML='<input aria-label="Exact Friend ID" placeholder="Enter exact Friend ID" required maxlength="24" autocomplete="off"><button class="primary">Search</button>'
  const found=node('div')
  found.id='found'
  form.onsubmit=async e=>{
    e.preventDefault()
    found.textContent='Searching…'
    const friendId=form.querySelector('input').value.trim().toUpperCase()
    try {
      const person=await request('lookup',{friendId})
      const known=player.people.find(p=>p.friendId===friendId)
      found.replaceChildren(identity(person),known?node('span',known.status==='friends'?'Already friends':'Request pending'):friendAction(person,'send'))
    } catch(error){ found.textContent=error.message }
  }
  const lists=node('div')
  lists.id='lists'
  body.append(form,found,lists)
  renderFriends()
}
function renderFriends() {
  const lists=$('lists')
  if(!lists) return
  lists.replaceChildren()
  for(const [status,title,actions] of [['incoming','Incoming requests',['accept','decline']],['sent','Sent requests',['cancel']],['friends','My friends',['remove']]]) {
    const people=player.people.filter(p=>p.status===status)
    if(!people.length && status!=='friends') continue
    lists.append(node('h2',title+' · '+people.length))
    if(!people.length) lists.append(node('p','No friends yet. Share your ID or search for a friend above.'))
    for(const person of people) {
      const row=node('div',undefined,'friendRow')
      row.append(identity(person),...actions.map(action=>friendAction(person,action)))
      lists.append(row)
    }
  }
  activity(lists)
}
function activity(container) {
  const head=node('div',undefined,'feedHead')
  head.append(node('h2','Activity'))
  if(player.activity.some(a=>!a.seen)) head.append(button('Mark all read',async()=>{
    await request('read',{through:player.activity[0].id})
    await syncAccount()
  }))
  container.append(head)
  if(!player.activity.length) container.append(node('p','New requests and personal records will appear here.'))
  for(const a of player.activity.slice(0,20)) {
    const row=node('div',undefined,a.seen?'event':'event unread')
    row.append(node('span',a.message),node('small',dateFormat.format(a.date)))
    container.append(row)
  }
}
function setupBoard() {
  const body=$('socialBody')
  const controls=node('div',undefined,'filters')
  for(const [key,name,values] of [['difficulty','Difficulty',modes],['duration','Duration',[15,30,60,120]],['period','Period',['all','weekly']]]) {
    const select=node('select')
    select.setAttribute('aria-label',name)
    for(const v of values) {
      const label=v==='all'?'All time':v==='weekly'?'Last 7 days':key==='duration'?v+'s':v
      select.add(new Option(label,v,false,v===filters[key]))
    }
    select.onchange=()=>{
      filters[key]=key==='duration'?Number(select.value):select.value
      refreshBoard()
    }
    controls.append(select)
  }
  const table=node('div')
  table.id='ranking'
  const feed=node('div')
  feed.id='boardFeed'
  body.append(controls,table,feed)
  refreshBoard()
}
async function refreshBoard() {
  const version=++boardVersion, target=$('ranking')
  if(!target) return
  if(!target.querySelector('table')) target.textContent='Loading rankings…'
  try {
    const rows=await request('board',filters)
    if(version!==boardVersion || !target.isConnected) return
    target.replaceChildren()
    if(rows.length===1) target.append(node('p','Only you so far. Add friends to start competing.'),button('Find friends',()=>go('friends')))
    const table=node('table')
    const head=table.createTHead().insertRow()
    for(const name of ['Rank','Player','WPM','Accuracy','Record date']) head.append(node('th',name))
    const tbody=table.createTBody()
    for(const [i,row] of rows.entries()) {
      const tr=tbody.insertRow()
      const self=row.friendId===player.me.friendId
      if(self) tr.className='self'
      if(i<3 && row.date) tr.classList.add('podium')
      const rank=tr.insertCell()
      rank.textContent=row.date?(['🥇','🥈','🥉'][i]||'#'+(i+1)):'—'
      rank.setAttribute('aria-label',row.date?'Rank '+(i+1):'Unranked')
      if(row.change) rank.append(node('small',(row.change>0?'↑':'↓')+Math.abs(row.change),row.change>0?'up':'down'))
      const person=tr.insertCell()
      person.append(identity(row))
      if(self) person.append(node('small','You'))
      const speed=tr.insertCell()
      speed.textContent=row.wpm??'—'
      if(row.date) speed.append(node('small',filters.period==='all'?'PB':'7d best','badgeScore'))
      tr.insertCell().textContent=row.date?row.accuracy+'%':'—'
      tr.insertCell().textContent=row.date?new Date(row.date).toLocaleDateString():'No test'
    }
    target.append(table,node('p','Rank changes follow the latest test. Accuracy breaks WPM ties.'))
    const feed=$('boardFeed')
    feed.replaceChildren()
    activity(feed)
  } catch(error) {
    target.replaceChildren(node('p',error.message),button('Retry',refreshBoard))
  }
}
setInterval(()=>{
  if(player && !$('social').hidden && socialPage==='board' && !document.hidden) refreshBoard()
},60000)
