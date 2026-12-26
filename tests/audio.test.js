import test from 'node:test'
import assert from 'node:assert/strict'
import {createAudio} from '../src/audio.js'
import {makeFoley} from '../src/foley.js'
import {moves,CHARGE_SECONDS,releaseImpact,GLINT_LEAD,SWING_LEAD,CUT_SECONDS,AIR_SECONDS} from '../src/duel.js'
import {lensCue} from '../src/optics.js'

// Record the schedule without playing sound or requiring a browser on CI.
class BufferStub {
  constructor({length,sampleRate,numberOfChannels}){
    this.data=Array.from({length:numberOfChannels},()=>new Float32Array(length))
    Object.assign(this,{length,sampleRate,numberOfChannels,duration:length/sampleRate})
  }
  getChannelData(c){return this.data[c]}
}
const parameter=()=>({
  value:0,
  events:[],
  setValueAtTime(value,t){this.events.push([value,t])},
  setTargetAtTime(value,t){this.events.push([value,t])},
  linearRampToValueAtTime(value,t){this.events.push([value,t])},
  cancelScheduledValues(t){this.events=this.events.filter(([,at])=>at<t)}
})
class AudioStub {
  currentTime=0
  sampleRate=48000
  state='running'
  starts=[]
  rooms=[]
  destination={}
  createBuffer(numberOfChannels,length,sampleRate){return new BufferStub({length,sampleRate,numberOfChannels})}
  createGain(){return {gain:parameter(),connect(to){this.output=to}}}
  createStereoPanner(){return {...this.createGain(),pan:parameter()}}
  createBiquadFilter(){return {...this.createGain(),frequency:parameter(),Q:parameter()}}
  createWaveShaper(){return this.createGain()}
  createConvolver(){
    const room=this.createGain()
    this.rooms.push(room)
    return room
  }
  createBufferSource(){
    const starts=this.starts
    return {...this.createGain(),playbackRate:parameter(),stop(t){this.stopAt=t},start(time=0){
      assert.ok(this.buffer instanceof BufferStub)
      assert.ok(this.playbackRate.value>0)
      starts.push({time,source:this})
    }}
  }
  async suspend(){this.state='suspended'}
  async resume(){this.state='running'}
}

function rootMeanSquare(b,start,end,channel=0){
  const window=b.getChannelData(channel).subarray(start*b.sampleRate,end*b.sampleRate)
  return Math.sqrt(window.reduce((sum,x)=>sum+x*x,0)/window.length)
}
function peakTime({source,time}){
  const {buffer,playbackRate}=source
  let loudest=0,peak=0
  for(let t=0;t<buffer.duration-.014;t+=.002){
    const rms=rootMeanSquare(buffer,t,t+.014)
    if(rms>loudest){loudest=rms;peak=t+.007}
  }
  return time+peak/playbackRate.value
}
const lane=({source})=>source.output.pan?source.output.output:source.output
const volume=voice=>lane(voice).gain

test('duel sounds have clean ends and a sustained parry distinct from a short cut',t=>{
  t.after(()=>{delete globalThis.AudioBuffer})
  globalThis.AudioBuffer=BufferStub
  const bank=makeFoley()
  for(const b of Object.values(bank).flat())for(const samples of b.data){
    assert.equal(Math.abs(samples[0]),0)
    assert.equal(Math.abs(samples.at(-1)),0)
    assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<=1))
  }
  assert.ok(rootMeanSquare(bank.ring,.35,.65)>.035)
  // Only a perfect deflection sustains the bright edge above its low stop.
  assert.equal(bank.stop.numberOfChannels,1)
  assert.ok(rootMeanSquare(bank.stop,.018,.093)>.45)
  assert.ok(rootMeanSquare(bank.stop,.3,.45)<.054)
  const softestRing=Math.min(...bank.steel.map(b=>rootMeanSquare(b,.39,.59)))
  const loudestCatch=Math.max(...bank.shield.map(b=>rootMeanSquare(b,.39,.59)))
  const loudestCut=Math.max(...bank.kiss.map(b=>rootMeanSquare(b,.39,.59)))
  assert.ok(softestRing>loudestCatch*2&&loudestCatch>loudestCut*5)
  for(const hand of bank.shield){
    assert.ok(rootMeanSquare(hand,0,.08)>.34)
    assert.ok(rootMeanSquare(hand,.3,.37)<.027)
  }
  // A normal block has a physical second contact but no singing release.
  for(const hold of bank.block){
    assert.ok(rootMeanSquare(hold,.15,.24)>.075)
    assert.ok(rootMeanSquare(hold,.39,.4)<softestRing*.5)
  }
  for(const shell of bank.shell)assert.ok(rootMeanSquare(shell,.31,.42)<.012)
  for(const crack of bank.crack)assert.ok(rootMeanSquare(crack,0,.01)>.35)
  const breath=bank.iris.map(buffer=>{
    const peak=peakTime({time:0,source:{buffer,playbackRate:{value:1}}})
    assert.ok(peak>.081&&peak<.09)
    return rootMeanSquare(buffer,.01,.195)
  })
  assert.ok(breath.length>1&&Math.max(...breath)/Math.min(...breath)<1.08)
  for(const draw of bank.draw)assert.ok(rootMeanSquare(draw,.1,.15)>rootMeanSquare(draw,0,.05)*5)
  assert.ok(rootMeanSquare(bank.draw[1],0,.075)<rootMeanSquare(bank.draw[2],0,.075)*.5)
  // The final cut leaves a space before the eye bursts. The bell carries
  // through the palm contact. Loose hardware outlasts the smaller joints.
  assert.ok(rootMeanSquare(bank.rupture,0,.03)>.35)
  assert.ok(rootMeanSquare(bank.rupture,.05,.11)<.001)
  assert.ok(rootMeanSquare(bank.rupture,.115,.13)>.45)
  assert.ok(rootMeanSquare(bank.knell,.85,1.1)>.07)
  assert.ok(rootMeanSquare(bank.hull,.39,.57)>rootMeanSquare(bank.buckle,.39,.57))
  assert.ok(rootMeanSquare(bank.hull,.67,.82)>.03)
  assert.ok(rootMeanSquare(bank.hull,.85,1.1)<.025)
  for(const stagger of bank.stagger){
    assert.equal(stagger.numberOfChannels,2)
    for(const channel of [0,1]){
      const rms=(a,b)=>rootMeanSquare(stagger,a,b,channel)
      // One clear contact gives way to a quiet, uninterrupted ring.
      // By the earliest counter the body of the strike has died away.
      const hit=rms(0,.04),body=rms(.08,.16),tail=rms(.16,.24)
      assert.ok(hit>.4&&hit>body&&body>tail&&tail>.12)
      assert.ok(rms(.30,.45)<hit*.16)
    }
  }
})

function setup(t){
  let ctx
  globalThis.AudioBuffer=BufferStub
  globalThis.AudioContext=class extends AudioStub{constructor(){super();ctx=this}}
  t.after(()=>{delete globalThis.AudioBuffer;delete globalThis.AudioContext})
  const audio=createAudio()
  audio.prepare()
  audio.weather(1.85)
  audio.event('hit',0)
  assert.equal(ctx,undefined)
  audio.start()
  const loops=ctx.starts.length
  const emit=(...event)=>{
    const from=ctx.starts.length
    audio.event(...event)
    return ctx.starts.slice(from)
  }
  return {ctx,audio,emit,loops}
}

test('movement, weather and simultaneous strike events run on the audio clock',t=>{
  const {ctx,audio,emit,loops}=setup(t)
  ctx.currentTime=1
  audio.position(-.3,3,1.4)
  const thunder=emit('thunder',{strength:.8,pan:-.4})
  assert.equal(thunder[0].time,ctx.currentTime)
  assert.ok(volume(thunder[0]).value<.1)
  assert.equal(emit('thunder',{strength:0,pan:0}).length,0)
  audio.weather(0)
  assert.equal(volume(thunder[0]).events.at(-1)[0],0)
  assert.equal(emit('thunder',{strength:1,pan:0}).length,0)
  audio.weather(1.85)
  const directions=[0,1].map(i=>emit('draw',i)[0].source.output.pan.events.map(([v])=>Math.sign(v)))
  assert.deepEqual(directions,[[1,-1],[-1,1]])
  const list=['ignition','heave','vent','awake','jump','launch','land','roll','step','tread',
    'repair','phase','raise','guard','broken','hurt','evade','collapse','won','lost',
    'charge','charged','release','repel','brace','plant','lastPalm','flick','buckle','shutdown',
    'sheathe','knee','lastGrip','fall']
  for(const n of list)assert.ok(emit(n).length>0,n)
  assert.equal(emit('thunder',{strength:1,pan:0}).length,0)
  emit('reset')
  const dry={water:0,mud:0,plants:0,metal:0,speed:4}
  const step=emit('step',0,dry)
  const wet=emit('step',1,{...dry,water:1,plants:.8,mud:1})
  assert.equal(wet.length,step.length+2)
  assert.ok(wet[2].source.output.output.gain.value>step[2].source.output.output.gain.value*2)
  assert.ok(emit('tread',0,{...dry,metal:1}).length>step.length)
  assert.ok(peakTime(wet[0])<peakTime(wet[2])&&peakTime(wet[2])<peakTime(wet[3]))
  assert.ok(volume(emit('step',1,{...dry,metal:1})[1]).value>volume(step[1]).value*3)
  const load=emit('charge')
  assert.equal(emit('cancelCharge').length,0)
  for(const voice of load)assert.equal(volume(voice).events.at(-1)[0],0)
  let lastStagger
  for(const kind of ['sweep','backhand','hammer','slam','leap']){
    ctx.currentTime+=1
    assert.ok(emit('windup',kind).length)
    assert.ok(emit('swing',kind).length)
    emit('impact',kind)
    const parry=emit('deflect',kind)
    assert.equal(parry[0].time,ctx.currentTime)
    // Preserve the existing deflection and its reflections. The new
    // impact goes through the same contact path as the first.
    const front=lane(parry[0]).output
    const room=ctx.rooms.at(-1).output.output
    const before=[front,room].map(bus=>bus.gain.events.slice())
    const stagger=emit('break')
    assert.equal(stagger.length,1)
    assert.equal(lane(stagger[0]).output,lane(parry[2]).output)
    assert.deepEqual([front,room].map(bus=>bus.gain.events),before)
    assert.ok(stagger[0].time>ctx.currentTime+.08&&stagger[0].time<ctx.currentTime+.12)
    assert.notEqual(stagger[0].source.buffer,lastStagger)
    lastStagger=stagger[0].source.buffer
  }
  for(const i of [0,1,2,'counter','charged']){
    assert.ok(emit('draw',i).length)
    assert.ok(emit('cut',i).length)
    const a=emit('hit',i),b=emit('critical',i)
    assert.notEqual(a[0].source.buffer,b[0].source.buffer)
    assert.ok(b.length>a.length)
  }
  audio.mute(true)
  assert.equal(emit('hit').length,0)
  assert.equal(emit('phase').length,0)
  audio.mute(false)
  const overdrive=emit('swing','slam')[0].source.playbackRate.value
  audio.pause(true)
  assert.equal(ctx.state,'suspended')
  assert.equal(emit('step').length,0)
  emit('reset')
  audio.pause(false)
  assert.equal(ctx.state,'running')
  assert.ok(emit('swing','slam')[0].source.playbackRate.value<overdrive)
  assert.ok(emit('step').length>0)
  assert.equal(ctx.starts.filter(e=>e.source.loop).length,loops)
})

test('a silent console seek restores overdrive without scheduling a backlog of sounds',t=>{
  const {ctx,audio,emit}=setup(t)
  audio.pause(true)
  const before=ctx.starts.length
  for(const [name,detail] of [['ignition'],['phase'],['raise'],['glint','slam'],['deflect','slam']]){
    assert.equal(emit(name,detail).length,0,name)
  }
  assert.equal(ctx.starts.length,before)
  audio.pause(false)
  assert.equal(ctx.starts.length,before)
  const boosted=emit('swing','slam')[0].source.playbackRate.value
  emit('reset')
  assert.ok(emit('swing','slam')[0].source.playbackRate.value<boosted)
})

test('the iris peaks with both lens settings and the stroke crests before contact',t=>{
  const {ctx,emit}=setup(t)
  let previousIris
  for(const hunt of [false,true]){
    if(hunt)emit('phase')
    for(const [action,m] of Object.entries(moves)){
      const duration=m.duration*(hunt?.93:1),start=ctx.currentTime+1
      const contact=start+m.contact*duration
      ctx.currentTime=start
      emit('windup',action)
      ctx.currentTime=contact-GLINT_LEAD
      const [iris]=emit('glint',action)
      assert.notEqual(iris.source.buffer,previousIris)
      previousIris=iris.source.buffer
      assert.equal(iris.time,ctx.currentTime)
      const b={action,duration,t:peakTime(iris)-start}
      assert.ok(lensCue(b)>.98&&lensCue(b,true)>.44)
      assert.ok(iris.time+iris.source.buffer.duration/iris.source.playbackRate.value<contact-.08)
      ctx.currentTime=contact-SWING_LEAD
      const [air]=emit('swing',action)
      assert.notEqual(air.source.buffer,iris.source.buffer)
      assert.ok(peakTime(air)>contact-.075&&peakTime(air)<contact)
      ctx.currentTime=contact
      emit('impact',action)
      assert.equal(volume(iris).events.at(-1)[0],0)
    }
  }
  for(const power of [0,.5,1]){
    ctx.currentTime++
    const [charge]=emit('charge')
    const ready=ctx.currentTime+CHARGE_SECONDS
    assert.ok(peakTime(charge)>ready-.09&&peakTime(charge)<ready)
    ctx.currentTime+=CHARGE_SECONDS*power
    if(power===1)emit('charged')
    const [release]=emit('release',power)
    const hit=ctx.currentTime+releaseImpact(power)
    assert.ok(peakTime(release)>hit-.045&&peakTime(release)<hit)
  }
})

test('guard has an audible lift and each draw follows its own contact clock',t=>{
  const {ctx,emit}=setup(t)
  const [press]=emit('raise')
  const [resume]=emit('raise','resume')
  assert.ok(peakTime(press)<.1&&peakTime(press)>.045)
  assert.ok(volume(press).value>=2*volume(resume).value)
  assert.notEqual(press.source.buffer,resume.source.buffer)
  assert.notEqual(press.source.buffer,emit('guard')[0].source.buffer)
  // Audition both takes per stroke. The same descending sound can be used
  // for either an aerial or a longer grounded third cut.
  for(const [stroke,duration] of [[0,CUT_SECONDS[0]],[1,CUT_SECONDS[1]],
    [2,CUT_SECONDS[2]],[2,AIR_SECONDS],['counter',CUT_SECONDS[1]*.92]]){
    for(let i=0;i<2;i++){
      ctx.currentTime++
      const [draw]=emit('draw',stroke,null,duration)
      const hit=ctx.currentTime+.43*duration
      assert.ok(peakTime(draw)>hit-.078&&peakTime(draw)<hit)
      ctx.currentTime=hit
      emit('cut',stroke)
      assert.equal(volume(draw).events.at(-1)[0],0)
    }
  }
})

test('the combo tightens on successive hits, a guard resets it, and only sheathing rings',t=>{
  const {ctx,emit}=setup(t)
  // The returning edge crosses the front of the mix between the initial
  // scrape and the sparks. Identify it by its long, stereo release.
  function strike(){
    ctx.currentTime+=.43
    const hits=emit('hit',0)
    const response=hits.find(({source})=>source.buffer.numberOfChannels===2&&
      source.buffer.duration>.5&&source.buffer.duration<.8)
    assert.ok(response)
    return {delay:response.time-ctx.currentTime,level:volume(response).value,
      buffer:response.source.buffer}
  }
  const first=strike(),second=strike(),third=strike()
  assert.notEqual(first.buffer,second.buffer)
  assert.notEqual(second.buffer,third.buffer)
  assert.ok(first.delay>second.delay&&second.delay>third.delay)
  assert.ok(first.level<second.level&&second.level<third.level)
  emit('guard')
  const next=strike()
  assert.equal(next.level,first.level)
  assert.ok(Math.abs(next.delay-first.delay)<1e-6)

  emit('won')
  ctx.currentTime+=1.16
  const spin=emit('flick')
  assert.equal(spin.length,1)
  assert.ok(spin[0].source.buffer.duration<.4)
  ctx.currentTime+=1.64
  const close=emit('sheathe')
  assert.equal(close.length,1)
  const at=peakTime(close[0])-ctx.currentTime
  assert.ok(at>.06&&at<.11)
  assert.ok(rootMeanSquare(close[0].source.buffer,.29,.41)>.012)
})

test('the King catches the cut and throws its metal sound back after the stop',t=>{
  const {ctx,emit}=setup(t)
  const hold=emit('guard')[0].source.buffer
  const parry=emit('deflect','sweep').map(({source})=>source.buffer)
  let previous
  for(const [move,side] of [[0,1],[1,-1],[2,1],['charged',-1]]){
    ctx.currentTime+=2
    emit('brace')
    ctx.currentTime+=.15
    emit('cut',move)
    // The audio clock may advance one render quantum between the two
    // events, although the game generates them in the same tick.
    ctx.currentTime+=128/48000
    const caught=emit('repel')
    const palm=caught[0]
    assert.equal(palm.time,ctx.currentTime)
    assert.notEqual(palm.source.buffer,hold)
    assert.ok(!parry.includes(palm.source.buffer))
    assert.notEqual(palm.source.buffer,previous)
    previous=palm.source.buffer
    const rebound=caught.find(({time,source})=>time>ctx.currentTime+.09&&source.output.pan?.events.length===2)
    assert.ok(rebound)
    assert.ok(Math.abs(rebound.time-ctx.currentTime-.113)<.012)
    assert.equal(Math.sign(rebound.source.output.pan.events.at(-1)[0]),side)
    assert.ok(peakTime(rebound)>peakTime(palm)+.055)
  }
})

test('only victory cues the six closing notes and they fade before the end screen',t=>{
  const {audio,ctx,emit}=setup(t)
  ctx.currentTime=40
  const win=emit('won')
  const notes=win.filter(({source})=>source.buffer.sampleRate===22050)
  assert.deepEqual(notes.map(({time})=>Math.round(100*(time-ctx.currentTime))),[49,87,136,183,241,317])
  const instruments=new Set(notes.map(({source})=>source.buffer))
  assert.equal(instruments.size,4)
  for(const note of notes){
    assert.equal(note.source.buffer.numberOfChannels,2)
    assert.ok(!note.source.loop)
    const [target,at]=volume(note).events.at(-1)
    assert.equal(target,0)
    assert.ok(at>note.time&&at<ctx.currentTime+4.2)
  }
  emit('reset')
  for(const event of ['ignition','phase','break','lost']){
    assert.ok(emit(event).every(({source})=>!instruments.has(source.buffer)),event)
  }
  audio.mute(true)
  assert.equal(emit('won').length,0)
})

test('mute and a suspended restart retire scheduled hits and their room tails',t=>{
  const {audio,ctx,emit,loops}=setup(t)
  for(const state of ['mute','pause','restart']){
    ctx.currentTime+=1
    const old=ctx.rooms.at(-1)
    const strike=emit('deflect','slam')
    const delayed=emit('won')
    assert.ok(delayed.some(e=>e.time>ctx.currentTime+.5))
    strike[0].source.onended()
    if(state==='mute')audio.mute(true)
    else{
      if(state==='pause')audio.pause(true)
      emit('reset')
    }
    assert.equal(strike[0].source.stopAt,undefined)
    for(const {source} of [...strike.slice(1),...delayed]){
      assert.ok(source.stopAt>=ctx.currentTime&&source.stopAt<ctx.currentTime+.02)
    }
    assert.equal(old.output.output.gain.events.at(-1)[0],0)
    assert.notEqual(ctx.rooms.at(-1),old)
    assert.equal(ctx.rooms.at(-1).buffer,old.buffer)
    if(state!=='restart'){
      assert.equal(emit('glint','leap').length,0)
      assert.equal(emit('jump').length,0)
    }
    if(state==='mute'){audio.mute(false);emit('reset')}
    if(state==='pause')audio.pause(false)
    assert.equal(emit('glint','leap').length,1)
  }
  assert.equal(ctx.starts.filter(e=>e.source.loop).length,loops)
  assert.ok(ctx.starts.filter(e=>e.source.loop).every(e=>e.source.stopAt===undefined))
})
