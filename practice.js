const $ = id => document.getElementById(id)
const entry = $('entry'), passage = $('passage'), area = $('area')
let difficulty = 'Easy'
function setTheme(dark) {
  document.documentElement.classList.toggle('dark',dark)
  $('theme').setAttribute('aria-pressed',dark)
}
try {
  const saved = localStorage.getItem('speedtyper.difficulty')
  if (['Easy','Medium','Hard'].includes(saved)) difficulty = saved
  setTheme(localStorage.getItem('speedtyper.theme') === 'dark')
} catch {}
$('theme').onclick = () => {
  const dark = !document.documentElement.classList.contains('dark')
  setTheme(dark)
  try { localStorage.setItem('speedtyper.theme',dark ? 'dark' : 'light') } catch {}
  $('theme').blur()
}
function markDifficulty() {
  for (const button of $('difficulty').children) {
    button.setAttribute('aria-pressed',button.textContent === difficulty)
  }
}
markDifficulty()
$('difficulty').onclick = event => {
  if (!event.target.matches('button') || difficulty === event.target.textContent) return
  difficulty = event.target.textContent
  try { localStorage.setItem('speedtyper.difficulty',difficulty) } catch {}
  markDifficulty()
  reset()
}

const switchSound = $('switchSound')
const profiles = {
  classic: [clickSample, spaceSample],
  clicky: [clickySample, clickySpaceSample],
  deep: [deepSample, deepSpaceSample],
  soft: [softSample, softSpaceSample]
}
const decoded = new Map()
function decode(data) {
  if (!decoded.has(data)) {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0))
    decoded.set(data, context.decodeAudioData(bytes.buffer))
  }
  return decoded.get(data)
}
switchSound.onchange = () => {
  try { localStorage.setItem('speedtyper.switch', switchSound.value) } catch {}
  play('')
  switchSound.blur()
}
const volume = $('volume')
let enabled = true, context, master
try {
  const saved = localStorage.getItem('speedtyper.switch')
  if (Object.hasOwn(profiles, saved)) switchSound.value = saved
  volume.value = localStorage.getItem('speedtyper.volume') ?? volume.value
  enabled = (localStorage.getItem('speedtyper.sound') ?? localStorage.getItem('keylane.sound')) !== 'off'
} catch {}
function syncSound() {
  const level = enabled ? volume.valueAsNumber : 0
  $('sound').setAttribute('aria-pressed', level > 0)
  $('level').textContent = level + '%'
  if (master) master.gain.setTargetAtTime(level / 100, context.currentTime, .005)
  try {
    localStorage.setItem('speedtyper.volume',volume.value)
    localStorage.setItem('speedtyper.sound',enabled ? 'on' : 'off')
  } catch {}
}
syncSound()
volume.oninput = () => {
  enabled = volume.valueAsNumber > 0
  syncSound()
}
volume.onchange = () => play('')
async function play(char) {
  if (!enabled || !window.AudioContext) return
  try {
    if (!context) {
      context = new AudioContext({latencyHint:'interactive'})
      master = context.createGain()
      master.connect(context.destination)
      syncSound()
    }
    const profile = switchSound.value
    if (context.state !== 'running') await context.resume()
    const buffer = await decode(profiles[profile][Number(char === ' ')])
    if (!enabled || profile !== switchSound.value) return
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = (char === ' ' ? .88 : 1) + Math.random() * .07
    source.connect(master)
    source.start()
  } catch { $('sound').title = 'Audio unavailable in this browser' }
}
$('sound').onclick = () => {
  enabled = !enabled
  if (enabled && !volume.valueAsNumber) volume.value = 38
  syncSound()
  play('')
  if (!finished) entry.focus()
}

let duration = 30, started, interval, finished, attempts, mistakes, correct
let letters, position, lastLine
const caret = document.createElement('span')
caret.id = 'caret'
function appendWords() {
  const batch = race ? race.words.splice(0,60) : makeBatch(difficulty)
  for (const word of batch) {
    const group = document.createElement('span')
    group.className = 'word'
    for (const char of word + ' ') {
      const span = document.createElement('span')
      span.textContent = char
      span.className = 'letter'
      group.append(span)
      letters.push(span)
    }
    passage.append(group)
  }
}
function align(animate = false) {
  if (finished || loadingRace || !letters[position] || $('practice').hidden) return
  const lineHeight = parseFloat(getComputedStyle(passage).lineHeight)
  const box = passage.getBoundingClientRect()
  const target = letters[position].getBoundingClientRect()
  const y = target.top - box.top
  const line = Math.round(y / lineHeight)
  const shift = Math.max(0, line - 1) * lineHeight
  // Snap on wrap or resize to avoid sweeping across unrelated words.
  caret.classList.toggle('glide', animate && lastLine === line)
  caret.style.height = target.height + 'px'
  caret.style.transform = 'translate(' + Math.max(0,target.left - box.left - 1) + 'px,' + y + 'px)'
  passage.style.transform = 'translateY(-' + shift + 'px)'
  lastLine = line
}
new ResizeObserver(() => align()).observe(area)
function showCaret() {
  if (letters.length - position < 100) appendWords()
  if (!letters[position]) {
    loadingRace=true
    $('status').textContent='Passage limit reached'
    return
  }
  letters[position].classList.add('current')
  align(true)
}
let timeline = []
function score(seconds) {
  return [Math.round(correct * 12 / Math.max(1, seconds)),
    attempts ? Math.round(100*(1-mistakes/attempts)) : 100]
}
// Record every completed second, including idle seconds when the timer is throttled.
function sample(elapsed) {
  while (timeline.length + 1 <= elapsed) timeline.push(score(timeline.length + 1))
}
function update() {
  if (finished) return
  const elapsed = started === null ? 0 : Math.min(duration, (performance.now() - started)/1000)
  $('timer').textContent = Math.ceil(duration - elapsed) + 's'
  $('progress').style.transform = 'scaleX(' + (1 - elapsed/duration) + ')'
  sample(elapsed)
  const [wpm,accuracy] = score(elapsed)
  $('speed').textContent = wpm
  $('accuracy').textContent = accuracy + '%'
  if (elapsed < duration) return
  clearInterval(interval)
  finished = true
  clearKeys()
  const result={date:Date.now(),difficulty,duration,wpm,accuracy,mistakes,timeline}
  if (race) submitRace(race,result)
  else showResult(result,true)
}
function reset(focus = true) {
  clearInterval(interval)
  showPage("practice")
  timeline = []
  started = null
  finished = false
  attempts = mistakes = correct = position = 0
  letters = []
  passage.replaceChildren(caret)
  lastLine = undefined
  clearKeys()
  entry.value = ''
  $('openHistory').hidden = false
  $('status').textContent = 'Start typing to begin'
  prepareRace()
  update()
  if (focus) entry.focus({preventScroll:true})
}
function type(char,code) {
  const deleting = char === 'Backspace'
  if (finished || loadingRace || $('practice').hidden) return
  if (deleting && !position) return flashKey(char,code)
  if (started === null) {
    $('openHistory').hidden = true
    started = performance.now()
    if (race) race.start = request('start',{id:race.id}).then(()=>null,error=>error)
    interval = setInterval(update,100)
    $('status').textContent = 'Test in progress'
  }
  const elapsed = (performance.now() - started)/1000
  if (elapsed >= duration) return update()
  if (race) race.events.push([race.events.length ? Math.floor(elapsed*1000) : 0,char])
  sample(elapsed)
  letters[position].classList.remove('current')
  if (deleting) {
    const last = letters[--position]
    if (last.classList.contains('good')) correct--
    last.className = 'letter'
  } else {
    const letter = letters[position++]
    const match = char === letter.textContent
    attempts++
    if (match) correct++
    else mistakes++
    letter.classList.add(match ? 'good' : 'bad')
  }
  showCaret()
  update()
  play(char)
  flashKey(char,code)
}
document.addEventListener('keydown', event => {
  if ($('practice').hidden) {
    if (event.key === 'Escape' && event.target.tagName!=='SELECT') reset()
    return
  }
  if (submitting || event.target === switchSound) return
  if (!finished && event.key !== 'Backspace' && event.key.length > 1 && event.key !== 'Escape') {
    flashKey(event.key,event.code)
  }
  if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return
  if (event.key === 'Escape') {
    reset()
    return flashKey(event.key,event.code)
  }
  if (finished || (event.target.closest('button') && event.key === ' ')) return
  if (event.key === 'Backspace' || event.key.length === 1) {
    event.preventDefault()
    entry.focus({preventScroll:true})
    type(event.key,event.code)
  }
})
entry.onbeforeinput = event => {
  if (event.inputType === 'deleteContentBackward') {
    event.preventDefault()
    type('Backspace')
  }
}
entry.oninput = event => {
  if (event.isComposing) return
  if (event.inputType === 'insertText' || event.inputType === 'insertCompositionText') {
    for (const c of entry.value) type(c)
  }
  entry.value = ''
}
entry.onpaste = event => event.preventDefault()
$('duration').onclick = event => {
  if (!event.target.matches('button')) return
  duration = parseInt(event.target.textContent)
  for (const button of $('duration').children) button.setAttribute('aria-pressed', button === event.target)
  reset()
}
$('reset').onclick = $('practiceLink').onclick = () => reset()
$('openHistory').onclick = $('viewHistory').onclick = showHistory
reset(false)
bootAccount()
