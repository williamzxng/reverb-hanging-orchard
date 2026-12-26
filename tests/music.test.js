import test from 'node:test'
import assert from 'node:assert/strict'
import {makeInstruments,conduct} from '../src/music.js'

class Samples {
  constructor({sampleRate,length,numberOfChannels}){
    this.data=Array.from({length:numberOfChannels},()=>new Float32Array(length))
    this.duration=length/sampleRate
  }
  getChannelData(c){return this.data[c]}
}

test('the whole score uses five bounded, stereo one-shots with quiet ends',t=>{
  globalThis.AudioBuffer=Samples
  t.after(()=>{delete globalThis.AudioBuffer})
  const voices=Object.values(makeInstruments())
  assert.equal(voices.length,5)
  let memory=0
  for(const {buffer} of voices){
    const [l,r]=buffer.data
    assert.ok(l.some((v,i)=>Math.abs(v-r[i])>.01))
    for(const data of buffer.data){
      memory+=data.byteLength
      assert.equal(Math.abs(data[0]),0)
      assert.equal(Math.abs(data.at(-1)),0)
      assert.ok(data.every(v=>Number.isFinite(v)&&Math.abs(v)<1))
    }
  }
  assert.ok(memory<4*1024*1024)
})

// Test exact playback times, including the attack frame of each new
// phrase. These short stubs replace Web Audio, with no browser required.
function rehearsal(){
  const voices=Object.fromEntries(['bow','choir','reed','glass','drum'].map(name=>
    [name,{key:60,buffer:{name,duration:6},release:.1}]))
  const notes=[]
  const ctx={
    currentTime:0,
    createGain(){
      const events=[]
      const add=(level,at)=>events.push([level,at])
      return {connect(node){this.output=node},gain:{events,setValueAtTime:add,
        setTargetAtTime:add,linearRampToValueAtTime:add,cancelScheduledValues(){}}}
    },
    createBufferSource(){
      return {playbackRate:{},connect(node){this.output=node},stop(t){this.end=t},
        start(at,offset){
          assert.ok(at>=ctx.currentTime&&at<=ctx.currentTime+.161)
          assert.ok(offset>=0&&offset<this.buffer.duration)
          this.at=at;this.offset=offset
          notes.push(this)
        }}
    }
  }
  const score=conduct(ctx,{},voices)
  function play(t,level=0,elapsed=t,state='play'){
    ctx.currentTime=t
    score.position({state,elapsed,overTime:elapsed,b:{phase:Number(level===2)},engaged:level>0})
  }
  return {play,score,notes}
}

test('music timing is independent of frame rate, with more percussion in overdrive',()=>{
  function perform(rate,phase){
    const {play,notes}=rehearsal()
    for(let f=0;f<rate*80;f++)play(f/rate,phase)
    for(const n of notes)assert.ok(n.end>n.at&&!n.offset)
    return notes.map(n=>[n.buffer.name,n.at,n.playbackRate.value])
  }
  const slow=perform(24,2),fast=perform(120,2)
  assert.deepEqual(slow,fast)
  const drums=notes=>notes.filter(([name])=>name==='drum').length
  assert.equal(drums(perform(60,0)),0)
  assert.ok(drums(fast)>drums(perform(60,1))*1.5)
  assert.ok(fast.some(([name,t])=>name==='bow'&&t===40))
  const section=a=>fast.filter(([,t])=>t>=a&&t<a+5).map(([v,t,p])=>[v,Math.round((t-a)*1000),p])
  // After the bass returns to the first chord, the other voices have moved on.
  assert.notDeepEqual(section(0),section(65))
})

test('stopping or jumping into a replay skips expired phrases and retires held notes',()=>{
  const {play,score,notes}=rehearsal()
  play(0,0,0,'ready')
  assert.equal(notes.length,0)
  play(0)
  score.focus(true)
  const bus=notes[0].output.output.gain
  assert.ok(bus.events.some(([value])=>value<.6))
  assert.equal(bus.events.at(-1)[0],1)
  play(.08)
  score.stop()
  assert.ok(notes.every(n=>n.end<.16))
  notes.length=0
  play(.21,2,72.59)
  assert.ok(notes.length>0&&notes.length<12)
  assert.ok(notes.some(n=>n.offset>1))
  const old=notes.splice(0)
  play(.33,0,0)
  assert.ok(old.every(n=>n.end<.41))
  assert.ok(notes.every(n=>n.at>=.33&&!n.offset))
})

test('each ending cuts the rhythm and resolves only once',()=>{
  for(const state of ['won','lost']){
    const {play,notes}=rehearsal()
    play(0,2)
    const combat=notes.splice(0)
    for(let f=0;f<600;f++)play(.2+f/60,2,f/60,state)
    assert.ok(combat.every(n=>n.end<.28))
    assert.ok(notes.every(n=>n.buffer.name!=='drum'))
    assert.equal(notes.filter(n=>n.buffer.name==='bow').length,1)
    assert.equal(notes.some(n=>n.at>3),state==='won')
  }
})
