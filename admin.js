function openOwnerLink() {
  if(location.hash!=='#owner-setup' || !sessionReady) return
  if(!player) {
    go('signup')
    notice('Create your personal account or log in to continue owner setup.')
  } else {
    history.replaceState(null,'',location.pathname)
    go(player.admin?'admin':'owner')
  }
}
window.addEventListener('hashchange',openOwnerLink)

function ownerSetup() {
  const body=$('socialBody')
  const form=node('form')
  form.id='ownerSetup'
  form.innerHTML='<label>One-time setup code<input type="password" autocomplete="off" required maxlength="64" spellcheck="false"></label><button class="primary">Enable my dashboard</button><p role="alert"></p>'
  body.append(identity(player.me),node('p','Only this account will be able to view registered users and their stats. Check the username above before continuing.'),form)
  form.onsubmit=async event=>{
    event.preventDefault()
    const input=form.querySelector('input'), submit=form.querySelector('button')
    const code=input.value.trim()
    input.value=''
    submit.disabled=true
    try {
      await request('claim-owner',{code})
      await syncAccount()
      if(form.isConnected && player.admin) go('admin')
    } catch(error) {
      form.querySelector('p').textContent=error.message
    } finally { submit.disabled=false }
  }
}

function renderAdmin() {
  const body=$('socialBody')
  body.innerHTML=`<div id="admin">
    <div class="adminHead"><h2>Registered users</h2><button id="refreshUsers">↻ Refresh</button></div>
    <div class="metrics" id="adminStats"></div>
    <div class="filters">
      <input type="search" id="userSearch" placeholder="Search usernames" aria-label="Search usernames">
      <select id="adminMode" aria-label="Difficulty"><option value="">All modes</option><option>Easy</option><option>Medium</option><option>Hard</option></select>
      <select id="adminTime" aria-label="Duration"><option value="">All times</option><option value="15">15s</option><option value="30">30s</option><option value="60">60s</option><option value="120">120s</option></select>
      <select id="adminOrder" aria-label="Sort users"><option value="id">Newest first</option><option value="latest">Last test</option><option value="best">Best WPM</option><option value="tests">Most tests</option><option value="username">Username</option></select>
    </div>
    <div id="userRows"></div>
    <div class="foot"><span id="adminStatus" role="status"></span><button hidden id="moreUsers">Show more</button></div>
  </div>`
  const panel=$('admin'), refresh=$('refreshUsers'), status=$('adminStatus')
  let rows=[],limit=25,updated=''
  const columns=['Username','Tests','Best WPM','Avg. WPM','Avg. accuracy','Errors','Last test']
  const average=(sum,n,suffix='')=>n?(sum/n).toFixed(1)+suffix:'—'
  function draw() {
    const search=$('userSearch').value.trim().toLowerCase()
    const mode=$('adminMode').value, duration=Number($('adminTime').value), order=$('adminOrder').value
    const people=new Map()
    for(const row of rows) {
      if(!row.username.toLowerCase().includes(search)) continue
      if(!people.has(row.id)) people.set(row.id,{id:row.id,username:row.username,tests:0,best:0,speed:0,accuracy:0,errors:0,latest:0})
      if(!row.tests || (mode && mode!==row.difficulty) || (duration && duration!==row.duration)) continue
      const user=people.get(row.id)
      for(const key of ['tests','speed','accuracy','errors']) user[key]+=Number(row[key])
      user.best=Math.max(user.best,row.best)
      user.latest=Math.max(user.latest,Number(row.latest))
    }
    const list=[...people.values()].sort((a,b)=>order==='username'?a.username.localeCompare(b.username):b[order]-a[order] || b.id-a.id)
    const total=key=>list.reduce((sum,u)=>sum+u[key],0)
    const count=total('tests')
    $('adminStats').replaceChildren()
    for(const [name,value] of [['Users',list.length],['Tests',count],['Avg. WPM',average(total('speed'),count)],['Avg. accuracy',average(total('accuracy'),count,'%')]]) {
      const tile=node('div',name)
      tile.append(node('b',value))
      $('adminStats').append(tile)
    }
    const table=node('table')
    const head=table.createTHead().insertRow()
    for(const title of columns) head.append(node('th',title))
    const tbody=table.createTBody()
    for(const u of list.slice(0,limit)) {
      const tr=tbody.insertRow()
      const values=[u.username,u.tests,u.tests?u.best:'—',average(u.speed,u.tests),average(u.accuracy,u.tests,'%'),u.tests?u.errors:'—',u.latest?dateFormat.format(u.latest):'No tests']
      values.forEach((value,i)=>{
        const cell=tr.insertCell()
        cell.dataset.label=columns[i]
        cell.textContent=value
      })
    }
    $('userRows').replaceChildren(list.length?table:node('p','No matching users.'))
    status.textContent='Showing '+Math.min(limit,list.length)+' of '+list.length+' · Updated '+updated
    $('moreUsers').hidden=limit>=list.length
  }
  for(const filter of panel.querySelectorAll('input,select')) filter.oninput=()=>{limit=25;draw()}
  $('moreUsers').onclick=()=>{limit+=25;draw()}
  refresh.onclick=async()=>{
    refresh.disabled=true
    status.textContent='Loading users…'
    try {
      const data=await request('admin')
      if(!panel.isConnected || !player?.admin) return
      rows=data.rows
      updated=new Date().toLocaleTimeString()
      draw()
    } catch(error) {
      rows=[]
      if(panel.isConnected) {
        $('adminStats').replaceChildren()
        $('userRows').replaceChildren()
        status.textContent=error.message
      }
    } finally { refresh.disabled=false }
  }
  refresh.click()
}
