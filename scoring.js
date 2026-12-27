const modes = ['Easy','Medium','Hard']
const times = [15,30,60,120]
function check(ok,message,status=400) {
  if (!ok) throw Object.assign(new Error(message),{status})
}
function validateMode(difficulty,duration) {
  check(modes.includes(difficulty) && times.includes(duration),'Choose a valid difficulty and duration.')
}
function replay(challenge,events,now) {
  const {started,duration,passage} = challenge
  const age = now-started, limit = duration*1000
  check(started && age >= limit-500 && age <= limit+30000,'Test timing could not be verified. Please retry.',422)
  check(Array.isArray(events) && events.length && events.length<=duration*32,'Invalid keystroke count.',422)
  // A Hindi IME can commit a whole word in one input event.
  const burst=/^[\u0900-\u097f]/u.test(passage)?24:7
  let correct=0, mistakes=0, attempts=0, previous=-1
  const typed=[], timeline=[]
  function sample(ms) {
    while ((timeline.length+1)*1000<=ms) {
      timeline.push([Math.round(correct*12/(timeline.length+1)),Math.round(100*(attempts-mistakes)/attempts)])
    }
  }
  for (const [i,event] of events.entries()) {
    check(Array.isArray(event) && event.length===2,'Invalid keystroke.')
    const [t,key]=event
    check(Number.isInteger(t) && t>=previous && t>=0 && t<limit && (i || t===0),'Invalid key timing.',422)
    check(i<burst || t-events[i-burst][0]>=95,'Input burst too fast to verify.',422)
    check(i<32 || t-events[i-32][0]>=1000,'Input rate too high.',422)
    previous=t
    sample(t)
    if(key==='Backspace') {
      check(typed.length,'Unexpected deletion.')
      if(typed.pop()) correct--
    } else {
      check(typeof key==='string' && [...key].length===1 && typed.length<passage.length,'Invalid key.')
      const match=key===passage[typed.length]
      typed.push(match)
      attempts++
      if(match) correct++
      else mistakes++
    }
  }
  sample(limit)
  const [wpm,accuracy]=timeline.at(-1)
  check(wpm<=300,'Speed exceeds the verification limit.',422)
  return {wpm,accuracy,mistakes,timeline}
}
module.exports={check,validateMode,replay}
