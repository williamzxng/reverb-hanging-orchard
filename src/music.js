// Floodline. The D from the King's last bell is the centre of the score.
// Render five short instruments once. Everything else is note choice, timing
// and expression on the audio clock, including in an offline replay.
const rate=22050,tau=Math.PI*2
const {sin,exp,min,max}=Math
const noteHz=n=>440*2**((n-69)/12)
const eighth=60/96/2,phraseLength=16*eighth

export function makeInstruments(percussion=true){
  let seed=68123
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1)
  function voice(key,seconds,release,make){
    const length=Math.ceil(rate*seconds)
    const buffer=new AudioBuffer({length,sampleRate:rate,numberOfChannels:2})
    const step=tau*noteHz(key)/rate
    let peak=0
    for(let c=0;c<2;c++){
      const sample=make(step,c?1:-1)
      const data=buffer.getChannelData(c)
      // Short, diffuse wall returns are part of the sample so they pitch
      // with the instrument and disappear with it on a restart.
      const a=c?1287:1031,b=c?2179:2497,d=c?4591:4133
      let reflected=0
      for(let i=0;i<length;i++){
        const room=(i>=a?data[i-a]*.28:0)-(i>=b?data[i-b]*.217:0)+(i>=d?data[i-d]*.22:0)
        reflected+=.37*(room-reflected)
        const value=(sample(i/rate)+reflected)*min(1,i/24,(length-1-i)/4400)
        peak=max(peak,Math.abs(value))
        data[i]=value
      }
    }
    for(let c=0;c<2;c++){
      const data=buffer.getChannelData(c)
      for(let i=0;i<length;i++)data[i]*=.8/peak
    }
    return {key,buffer,release}
  }

  // Keep the first (low) player centred. The other two bows drift either
  // side of it, with the rasp of the rosin opening on the second stroke.
  const bow=voice(50,5.1,.193,(w,side)=>{
    let p=0,q=0,r=.29,scrape=0
    return t=>{
      scrape+=.27*(noise()-scrape)
      p+=w*(1+.00092*sin(28*t))
      q+=w*(1+.0031*side+.0028*sin(24.2*t+side*.7))
      r+=w*(2-.0037*side+.0031*sin(33*t+side))
      const arch=.78-.23*sin(2.71*t+.96)
      const pressure=sin(p)+.57*sin(q)+.51*sin(r)+.41*sin(2*p)+.25*sin(3*q)
      const grain=.162*sin(4*p+.55*sin(q))+.124*sin(5*q)+.088*sin(7*q)+scrape*.21
      return min(1,t*4)*(pressure+grain*arch)*arch
    }
  })
  const choir=voice(62,5.4,.293,(w,side)=>{
    let a=0,b=.2,c=.46,air=0
    return t=>{
      air+=.22*(noise()-air)
      a+=w*(1+.0021*sin(32*t+side))
      b+=w*(1+.0038*side+.0031*sin(28*t-2*side))
      c+=w*(1-.006*side+.0035*sin(26*t))
      const swell=.69+.21*sin(t*2.53+side*.51)+.09*sin(6.91*t)
      const vowel=sin(a)+.61*sin(b)+.56*sin(c)+swell*(.451*sin(2*b)+.337*sin(3*a))+
        .17*sin(4*c)+.089*sin(8*a)+.052*sin(9*b)
      return min(1,t*1.51)*swell*(vowel+.159*air)
    }
  })
  const reed=voice(69,3.08,.139,(w,side)=>{
    let p=0,air=0,mouth=0
    return t=>{
      air+=.427*(noise()-air)
      mouth+=.095*(air-mouth)
      const breath=min(1,t*11)*(.82+.135*sin(4.8*t)+.045*sin(29*t))
      p+=w*(1-.043*exp(-31*t)+.0004*side+.0056*min(1,t*1.92)*sin(32*t+.29*side))
      return breath*(sin(p)+.217*sin(2*p)+.155*sin(3*p)+.041*sin(5*p))+
        (air-mouth)*min(1,t*53)*(.226+.731*exp(-t*10))
    }
  })
  const glass=voice(74,3.18,.234,(w,side)=>{
    let p=0,wood=0
    return t=>{
      p+=w*(1+.016*exp(-t*81))
      wood+=.56*(noise()-wood)
      return sin(p)*exp(-t*1.97)+.462*sin(2.004*p)*exp(-3.2*t)+
        .23*sin(3.017*p+side*5*t)*exp(-4.7*t)+.361*sin(4.13*p)*exp(-12*t)+
        (.66*wood+.34*sin(5.447*p))*exp(-48*t)
    }
  })
  if(!percussion)return {bow,choir,reed,glass}
  const drum=voice(38,1.14,.106,(w,side)=>{
    let p=0,skin=0,body=0
    return t=>{
      skin+=.48*(noise()-skin)
      body+=.099*(skin-body)
      p+=w*(1+1.17*exp(-62*t)+.066*exp(-12*t))
      return sin(p)*exp(-8*t)+.47*sin(1.512*p)*exp(-10*t)+
        .331*sin(2.11*p+side*t*3)*exp(-12*t)+.25*sin(3.46*p)*exp(-17*t)+
        body*1.84*exp(-28*t)+.745*(skin-body)*exp(-63*t)
    }
  })
  return {bow,choir,reed,glass,drum}
}

// Two bars per line. Cello, sustained upper voice, and three available
// tones for the broken chord. The reed answers the D–A–G figure in the
// gaps. Its phrases, the harmony and the drum cadences have different
// lengths so the full arrangement doesn't loop on every exchange.
const harmony=[
  [38,57,62,69,76],[34,53,62,65,69],[36,55,60,67,74],
  [38,57,62,65,69],[31,58,62,67,70],[33,55,60,64,69],
  [38,53,62,69,72],[41,57,60,65,69],[36,55,62,64,67],
  [34,53,58,65,72],[31,58,62,67,69],[33,52,60,67,69],
  [38,57,62,69,74]
]
const calls=[
  [[3,74,1.61],[5,69,2.13],[7.5,67,3.92]],
  [[1,65,3.21],[4.74,69,5.6]],
  [],
  [[2,67,1.7],[4,69,1.21],[5.48,74,3.61],[10,72,2.47]],
  [[1.86,69,4.31],[8.16,67,1.43],[10,65,3.15]],
  [],
  [[4,62,2],[6,67,1.77],[8,69,6]],
  [[2,72,3.82],[6,69,2.14],[8.91,67,4.31]]
]
const strokes=[
  [0,6,9.9,14],[0,3.1,8,11.6],[0,5,7.5,8,13],[0,3,6,10.92,13,14.5],[0,7,8,11]
]
// Leave a full breath before the high call and a half-bar of room before
// the root returns. The players lean into the longer, unresolved harmonies.
const pressure=[.92,1,.71,1.13,1.14,.99,.79,1.07,1.18,.83,.96,1.17,.87]
function phrase(n){
  const [low,high,a,b,c]=harmony[n%harmony.length]
  const strength=pressure[n%pressure.length]
  const notes=[]
  function add(at,voice,key,beats,level,layer=0){
    notes.push({at:n*phraseLength+at*eighth,voice,key,length:beats*eighth,level:level*strength,layer})
  }
  const breath=n%4===2
  add(0,'bow',low,breath?11.88:15.1,.118)
  add(.17,'choir',high,breath?9.1:14.7,.075)
  add(0,'glass',a,6,.05)
  const call=calls[n%calls.length]
  for(const [at,key,length] of call)add(at,'reed',key,length,.053)
  if(!call.length)add(4.81,'glass',a+12,6,.053)
  // The King has noticed Reed. The lower voice divides and starts to bow
  // in short, uneven pairs. The upper voice leaves space for the glints.
  add(.09,'bow',low+12,5.38,.063,1)
  add(8,'bow',low+12,4.55,.053,1)
  add(6.08,'glass',b,7,.039,1)
  add(n%2?9.88:11.57,'glass',c,5,.032,1)
  for(const beat of strokes[n%strokes.length]){
    const accent=beat%8===0
    add(beat,'drum',accent?38:45,2.5,accent?.189:.087,1)
  }
  // Overdrive. A counter-rhythm under the original tempo and a raised
  // response a tenth or octave above the lower choir.
  add(1.9,'choir',b,11,.049,2)
  add(2.97,'glass',a+12,4,.05,2)
  add(8.05,'glass',b,3,.044,2)
  add(14.03,'glass',n%2?b:a,4,.037,2)
  for(const beat of [1.5,4,6.93,9.52,12,15.06])add(beat,'drum',beat%4?50:40,2,.073,2)
  return notes.sort((a,b)=>a.at-b.at)
}

// Floodline's closing phrase stands on its own after an unscored duel.
// Seconds from victory, instrument, MIDI key, sustain in seconds, level.
export const victoryPhrase=[
  [.49,'bow',38,3.91,.152],[.87,'choir',57,3.86,.081],
  [1.36,'glass',69,3,.056],[1.83,'reed',69,1.28,.052],
  [2.41,'choir',66,2.23,.047],[3.17,'glass',74,3,.065]
]
function coda(won){
  const notes=won?victoryPhrase:[
    [.24,'bow',34,1.97,.115],[.47,'choir',53,1.93,.062],[.81,'glass',62,2,.036]
  ]
  return notes.map(([at,voice,key,length,level])=>({at,voice,key,length,level,layer:0}))
}

// Never queue a whole encounter. A short lookahead keeps the grid steady
// through uneven frames, while a seek can enter midway through a held note.
export function conduct(ctx,output,instruments){
  let bus,expression,state,origin,previous,notes,index,section,layer
  const playing=new Map()
  function stop(){
    if(!bus)return
    const t=ctx.currentTime
    bus.gain.cancelScheduledValues(t)
    bus.gain.setTargetAtTime(0,t,.013)
    for(const [source,end] of playing)if(end>t+.078)source.stop(t+.078)
    playing.clear()
    bus=state=layer=null
  }
  function focus(heavy){
    if(!bus||state!=='play')return
    const t=ctx.currentTime
    bus.gain.cancelScheduledValues(t)
    bus.gain.setTargetAtTime(heavy?.51:.71,t,.008)
    bus.gain.setTargetAtTime(1,t+(heavy?.126:.067),.17)
  }
  function play(note,t){
    const {buffer,key,release}=instruments[note.voice]
    const pitch=2**((note.key-key)/12)
    const at=origin+note.at,start=max(at,t)
    const releaseAt=at+min(note.length,buffer.duration/pitch)
    if(releaseAt<=start)return
    const source=ctx.createBufferSource(),lane=ctx.createGain()
    source.buffer=buffer
    source.playbackRate.value=pitch
    lane.gain.setValueAtTime(0,start)
    lane.gain.linearRampToValueAtTime(note.level,min(releaseAt,start+(start-at>.023?.087:.002)))
    lane.gain.setTargetAtTime(0,releaseAt,release)
    source.connect(lane)
    lane.connect(bus)
    const end=min(at+buffer.duration/pitch,releaseAt+6*release)
    playing.set(source,end)
    source.onended=()=>playing.delete(source)
    source.start(start,(start-at)*pitch)
    source.stop(end)
  }
  function position(duel){
    const t=ctx.currentTime
    if(duel.state==='ready'){stop();return}
    const elapsed=duel.state==='play'?duel.elapsed:duel.overTime
    const seek=elapsed<previous-.06||(elapsed>previous+.45&&elapsed>t-origin+.36)
    if(state!==duel.state||seek){
      stop()
      bus=ctx.createGain()
      expression=ctx.createGain()
      bus.connect(expression)
      expression.connect(output)
      state=duel.state
      origin=elapsed<.05?t:t-elapsed
      section=Math.floor(elapsed/phraseLength)
      notes=state==='play'?phrase(section):coda(state==='won')
      index=0
    }
    previous=elapsed
    const intensity=duel.b.phase?2:duel.engaged?1:0
    if(intensity!==layer){
      const value=state!=='play'?1.04:intensity===2?1.19:intensity===1?1:.79
      if(layer===null)expression.gain.setValueAtTime(value,t)
      else expression.gain.setTargetAtTime(value,t,.73)
      layer=intensity
    }
    const cursor=t-origin
    // The wall clock can keep moving while a browser tab is throttled.
    // Drop skipped phrases instead of replaying the missed drumbeats.
    const horizon=cursor+.16
    if(state==='play'&&horizon>=(section+1)*phraseLength){
      section=Math.floor(horizon/phraseLength)
      notes=phrase(section)
      index=0
    }
    while(index<notes.length&&notes[index].at<=horizon){
      const note=notes[index++]
      if(note.layer<=layer)play(note,t)
    }
  }
  return {position,stop,focus}
}
