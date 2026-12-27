const testPrefix = 'speedtyper.test.'
const unsaved = []
const modes = ['Easy','Medium','Hard']
const dateFormat = new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
function showPage(page) {
  if(page!=='social' && (socialPage==='admin' || socialPage==='owner')) {
    $('socialBody').replaceChildren()
    socialPage=''
  }
  for (const id of ['practice','results','historyPage','social']) $(id).hidden = id !== page
  markNav(page==='social' ? socialPage : 'practice')
  document.querySelector('.audio-controls').hidden = page !== 'practice'
  document.title = 'Speed Typer · ' + $(page).querySelector('h1').textContent
  window.scrollTo(0,0)
}

function loadTests() {
  if (player) return player.tests
  const tests = [...unsaved]
  try {
    for (let i=0;i<localStorage.length;i++) {
      const key = localStorage.key(i)
      if (!key?.startsWith(testPrefix)) continue
      try {
        const test = JSON.parse(localStorage.getItem(key))
        if (modes.includes(test.difficulty) && [15,30,60,120].includes(test.duration) &&
            test.timeline.length === test.duration && Number.isFinite(new Date(test.date).getTime()) &&
            [test.wpm,test.accuracy,test.mistakes].every(Number.isFinite) &&
            test.timeline.every(pair=>Array.isArray(pair) && pair.length===2 && pair.every(Number.isFinite))) {
          tests.push(test)
        }
      } catch { $('saveWarning').hidden = false }
    }
  } catch { $('saveWarning').hidden = false }
  return tests.sort((a,b)=>b.date-a.date)
}
function better(a,b) {
  return !b || a.wpm > b.wpm || (a.wpm === b.wpm && a.accuracy > b.accuracy)
}
function bestFor(tests,mode) {
  return tests.reduce((best,t)=>t.difficulty===mode && better(t,best) ? t : best,null)
}
function showResult(test,fresh=false,failed=false) {
  let best = bestFor(loadTests().filter(t=>t.duration===test.duration && (t.language||"en")===(test.language||"en")),test.difficulty)
  const record = fresh && (player ? test.record : better(test,best))
  if (fresh && !player) {
    try { localStorage.setItem(testPrefix+test.date,JSON.stringify(test)) }
    catch { unsaved.push(test); $('saveWarning').hidden = false }
  }
  if (!failed && better(test,best)) best = test
  showPage('results')
  $('testInfo').textContent = [(test.language==='hi'?'हिन्दी · ':'')+test.difficulty,test.duration+'s',dateFormat.format(test.date)].join(' · ')
  $('finalSpeed').textContent = test.wpm+' WPM'
  $('finalAccuracy').textContent = test.accuracy+'%'
  $('finalErrors').textContent = test.mistakes
  $('modeBest').textContent = best ? best.wpm+' WPM' : '—'
  $('record').classList.toggle('celebrate',Boolean(record))
  $('record').textContent = failed ? 'Unranked · Result not saved' : record
    ? '★ New '+test.difficulty+' '+test.duration+'s best!'+(test.overtook?.length?' You passed '+test.overtook.join(', ')+'!':'')
    : test.difficulty+' '+test.duration+'s best · '+best.wpm+' WPM at '+best.accuracy+'% accuracy'
  chart($('timeline'),test.timeline,'During the test',i=>(i+1)+'s')
  $('again').onclick = () => {
    language=test.language||'en'
    difficulty = test.difficulty
    markDifficulty()
    duration = test.duration
    for (const button of $('duration').children) button.setAttribute('aria-pressed',parseInt(button.textContent)===duration)
    reset()
  }
  $('again').focus({preventScroll:true})
}

function showHistory() {
  showPage('historyPage')
  $('historyLanguage').value=language
  let tests
  function drawBests() {
  $('bests').replaceChildren()
  for (const mode of modes) {
    const best = bestFor(tests.filter(t=>!$('timeFilter').value || t.duration+'s'===$('timeFilter').value),mode)
    const card = document.createElement('div')
    card.append(mode)
    const value = document.createElement('b')
    value.textContent = best ? best.wpm+' WPM' : '—'
    card.append(value,best ? best.accuracy+'% · '+best.duration+'s' : 'No tests yet')
    $('bests').append(card)
  }
  }
  let limit = 10
  function render() {
    tests=loadTests().filter(t=>(t.language||'en')===$('historyLanguage').value)
    drawBests()
    const filtered = tests.filter(t=>(!$('modeFilter').value || t.difficulty===$('modeFilter').value) &&
      (!$('timeFilter').value || t.duration+'s'===$('timeFilter').value))
    const recent = filtered.slice(0,30).reverse()
    if (recent.length > 1) {
      chart($('trend'),recent.map(t=>[t.wpm,t.accuracy]),'Latest '+recent.length+' tests · oldest first',i=>'#'+(i+1))
    } else {
      $('trend').textContent = !tests.length ? 'Complete your first test to start tracking progress.' :
        recent.length ? 'Complete another matching test to see your progress graph.' : 'No tests match these filters.'
    }
    $('tests').replaceChildren()
    for (const t of filtered.slice(0,limit)) {
      const row = document.createElement('button')
      for (const label of [dateFormat.format(t.date),t.difficulty+' · '+t.duration+'s',t.wpm+' WPM',t.accuracy+'%', '→']) {
        const span = document.createElement('span')
        span.textContent = label
        row.append(span)
      }
      row.onclick = () => showResult(t)
      $('tests').append(row)
    }
    $('more').hidden = limit >= filtered.length
    $('count').textContent = filtered.length+' '+(filtered.length===1?'test':'tests')+(player?' · '+player.me.username:' · This browser')
  }
  $('historyLanguage').onchange = $('modeFilter').onchange = $('timeFilter').onchange = () => { limit=10; render() }
  $('more').onclick = () => { limit+=10; render() }
  render()
  $('practiceLink').focus({preventScroll:true})
}

// Both series share the time axis. The left scale expands for fast typists.
function chart(host,points,title,label) {
  host.innerHTML = '<div class="chart-title"><span></span><output></output></div><div class="plot"><svg aria-hidden="true"></svg><input type="range" min="0" step="1" aria-label="Inspect graph"></div>'
  host.querySelector('span').textContent = title
  const svg = host.querySelector('svg'), range = host.querySelector('input')
  const n = points.length
  range.max = n-1
  range.value = n-1
  const max = Math.max(100,Math.ceil(Math.max(...points.map(p=>p[0]))/20)*20)
  function draw() {
    const width = svg.clientWidth, height = svg.clientHeight
    if (!width) return
    svg.replaceChildren()
    function add(tag,attrs,text) {
      const el = document.createElementNS('http://www.w3.org/2000/svg',tag)
      for (const [name,value] of Object.entries(attrs)) el.setAttribute(name,value)
      if (text !== undefined) el.textContent = text
      svg.append(el)
      return el
    }
    const x = i=>36+(width-84)*i/(n-1)
    const y = f=>12+(height-42)*(1-f)
    const colors = ['var(--speed)','var(--accuracy)']
    for (let j=0;j<=4;j++) {
      const top = y(j/4)
      add('line',{x1:x(0),x2:x(n-1),y1:top,y2:top,stroke:'var(--grid)'})
      add('text',{x:28,y:top+4,'text-anchor':'end',fill:colors[0]},max*j/4)
      add('text',{x:width-40,y:top+4,fill:colors[1]},25*j+'%')
    }
    const ticks = Math.min(n-1,width<450?3:6)
    for (let j=0;j<=ticks;j++) {
      const i = Math.round(j*(n-1)/ticks)
      add('text',{x:x(i),y:height-6,'text-anchor':'middle',fill:'currentColor'},label(i))
    }
    const py = (i,k)=>y(points[i][k]/(k?100:max))
    for (const k of [0,1]) {
      add('polyline',{points:points.map((_,i)=>x(i)+','+py(i,k)).join(' '),
        fill:'none',stroke:colors[k],'stroke-width':2.5,'stroke-linejoin':'round','stroke-dasharray':k?'6 3':'none'})
    }
    const cursor = add('line',{y1:y(0),y2:y(1),stroke:'currentColor',opacity:.4})
    const dots = colors.map(fill=>add('circle',{fill,r:4}))
    function inspect(i) {
      range.value = i
      cursor.setAttribute('x1',x(i))
      cursor.setAttribute('x2',x(i))
      dots.forEach((dot,k)=>{
        dot.setAttribute('cx',x(i))
        dot.setAttribute('cy',py(i,k))
      })
      const out = host.querySelector('output')
      out.innerHTML = label(i)+' · <em>'+points[i][0]+' WPM</em> · <em>'+points[i][1]+'% accuracy</em>'
      range.setAttribute('aria-valuetext',out.textContent)
    }
    range.oninput = ()=>inspect(range.valueAsNumber)
    range.onpointermove = e=>{
      if (e.pointerType==='mouse' && !e.buttons) inspect(Math.max(0,Math.min(n-1,Math.round((e.clientX-range.getBoundingClientRect().left)/(width-84)*(n-1)))))
    }
    inspect(range.valueAsNumber)
  }
  host.observer?.disconnect()
  host.observer = new ResizeObserver(draw)
  host.observer.observe(svg)
  draw()
}
