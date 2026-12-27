// ANSI 104-key layout. Positions and widths use one standard key as a unit.
const physicalKeys = new Map()
const characterKeys = new Map()
const keyboard = document.getElementById('keyboard')
function row(x, y, items, tone = '') {
  for (const item of items) {
    const [code, label, width = 1, height = 1, color = tone] = item
    const key = document.createElement('span')
    key.className = 'key ' + color
    key.dataset.code = code
    key.style.cssText = 'left:'+x/23*100+'%;top:'+y/6.4*100+'%;width:'+width/23*100+'%;height:'+height/6.4*100+'%'
    const face = document.createElement('span')
    const paired = label.length === 2 && !code.startsWith('F')
    face.textContent = paired ? [...label].join('\n') : label
    if (paired) face.className = 'paired'
    if (label.length > 2) face.className = 'small'
    key.append(face)
    keyboard.append(key)
    physicalKeys.set(code,key)
    if (!code.startsWith('Numpad') && (paired || label.length === 1)) for (const c of label) characterKeys.set(c.toLowerCase(),key)
    x += width
  }
}
const alpha = letters => [...letters].map(c => ['Key'+c,c])
row(0,0,[['Escape','Esc',1,1,'accent']])
for (let group = 0; group < 3; group++) {
  row(2+4.5*group,0,Array.from({length:4},(_,i)=>{
    const label = 'F'+(group*4+i+1)
    return [label,label]
  }),group===1?'':'mod')
}
row(0,1.4,[['Backquote','~`'],...[...'1234567890'].map((n,i)=>['Digit'+n,'!@#$%^&*()'[i]+n]),
  ['Minus','_-'],['Equal','+='],['Backspace','Backspace',2,1,'mod']])
row(0,2.4,[['Tab','Tab',1.5,1,'mod'],...alpha('QWERTYUIOP'),['BracketLeft','{['],['BracketRight','}]'],['Backslash','|\\',1.5]])
row(0,3.4,[['CapsLock','Caps Lock',1.75,1,'mod'],...alpha('ASDFGHJKL'),['Semicolon',':;'],['Quote','"\''],['Enter','Enter ↵',2.25,1,'accent']])
row(0,4.4,[['ShiftLeft','Shift',2.25,1,'mod'],...alpha('ZXCVBNM'),['Comma','<,'],['Period','>.'],['Slash','?/'],['ShiftRight','Shift',2.75,1,'mod']])
row(0,5.4,[['ControlLeft','Ctrl',1.25],['MetaLeft','◆',1.25],['AltLeft','Alt',1.25],['Space','',6.25,1,'bar'],
  ['AltRight','Alt',1.25],['MetaRight','◆',1.25],['ContextMenu','☰',1.25],['ControlRight','Ctrl',1.25]],'mod')
row(15.5,0,[['PrintScreen','PrtSc'],['ScrollLock','ScrLk'],['Pause','Pause']],'mod')
row(15.5,1.4,[['Insert','Ins'],['Home','Home'],['PageUp','PgUp']],'mod')
row(15.5,2.4,[['Delete','Del'],['End','End'],['PageDown','PgDn']],'mod')
row(16.5,4.4,[['ArrowUp','↑']],'arrow')
row(15.5,5.4,[['ArrowLeft','←'],['ArrowDown','↓'],['ArrowRight','→']],'arrow')
row(19,1.4,[['NumLock','Num'],['NumpadDivide','/'],['NumpadMultiply','*'],['NumpadSubtract','−']],'mod')
for (let r=0;r<3;r++) {
  const start = 7-r*3
  row(19,2.4+r,[start,start+1,start+2].map(n=>['Numpad'+n,String(n)]))
}
row(22,2.4,[['NumpadAdd','+',1,2,'mod']])
row(22,4.4,[['NumpadEnter','Enter',1,2,'accent']])
row(19,5.4,[['Numpad0','0',2],['NumpadDecimal','.']])
characterKeys.set(' ',physicalKeys.get('Space'))
const releases = new Map()
function clearKeys() {
  for (const [key,timer] of releases) {
    clearTimeout(timer)
    key.classList.remove('pressed')
  }
  releases.clear()
}
function flashKey(char,code) {
  const key = physicalKeys.get(code || char) || characterKeys.get(char.toLowerCase())
  if (!key) return
  clearTimeout(releases.get(key))
  key.classList.add('pressed')
  releases.set(key,setTimeout(()=>{
    key.classList.remove('pressed')
    releases.delete(key)
  },78))
}

// Optional key pairs for devices with a Latin hardware keyboard.
const hindiKeys=new Map()
function addHindiRow(codes,base,shift) {
  codes.forEach((code,i)=>{
    const face=physicalKeys.get(code).firstElementChild
    hindiKeys.set(code,{base:base[i],shift:shift[i],label:face.textContent,style:face.className})
  })
}
const codesFor=letters=>[...letters].map(c=>'Key'+c)
addHindiRow([...codesFor('QWERTYUIOP'),'BracketLeft','BracketRight'],
  [...'ौैाीूबहगदजड़'],[...'औऐआईऊभङघधझढञ'])
addHindiRow([...codesFor('ASDFGHJKL'),'Semicolon','Quote'],[...'ोे्िुपरकतचट'],[...'ओएअइउफऱखथछठ'])
addHindiRow([...codesFor('ZXCVBNM'),'Comma','Period','Slash'],[...'ॉंमनवलस,।य'],[...'ऑँणऩऴळशष?य़'])
addHindiRow(['Minus','Equal','Backslash'],['-','ृ','ॅ'],['ः','ऋ','ऍ'])
function displayHindiKeys(active,shift=false) {
  for(const [code,mapping] of hindiKeys) {
    const face=physicalKeys.get(code).firstElementChild
    const glyph=shift?mapping.shift:mapping.base
    face.textContent=active?(/^\p{M}/u.test(glyph)?'◌':'')+glyph:mapping.label
    face.className=active?'hindiKey':mapping.style
  }
}
