import test from 'node:test'
import assert from 'node:assert/strict'
import {makeOrchardAudio} from '../src/orchard-audio.js'

class Samples {
  constructor({length,sampleRate,numberOfChannels}){
    this.duration=length/sampleRate
    this.channels=Array.from({length:numberOfChannels},()=>new Float32Array(length))
  }
  getChannelData(i){return this.channels[i]}
}

test('the orchard keeps the two falls anchored through a camera turn and after rain',t=>{
  globalThis.AudioBuffer=Samples
  t.after(()=>{delete globalThis.AudioBuffer})
  const beds=makeOrchardAudio()
  const sources=[],bus={}
  const param=()=>({
    value:0,
    setTargetAtTime(value,at,ramp){
      assert.ok(Number.isFinite(value)&&at===ctx.currentTime&&ramp>0)
      this.value=value
    }
  })
  const node={connect(output){this.output=output}}
  const ctx={
    currentTime:1,
    createBufferSource:()=>({...node,playbackRate:param(),start(){sources.push(this)}}),
    createStereoPanner:()=>({...node,pan:param()}),
    createGain:()=>({...node,gain:param()}),
    createBiquadFilter:()=>({...node,frequency:param(),Q:param()})
  }
  const controls=beds.connect(ctx,bus,1)
  const count=sources.length
  const paths=new Map()
  for(const source of sources){
    assert.ok(source.loop&&source.playbackRate.value>0)
    const path={}
    for(let n=source.output;n!==bus;n=n.output)Object.assign(path,n)
    const list=paths.get(source.buffer)||[]
    list.push(path)
    paths.set(source.buffer,list)
  }
  const [left,right]=paths.get(beds.cascade)
  const [roof]=paths.get(beds.roof),[rain]=paths.get(beds.rain)
  const [cloud]=paths.get(beds.cloud)
  const [river]=paths.get(beds.river),[wind]=paths.get(beds.wind),[drip]=paths.get(beds.drops)
  const listener={x:0,z:12},camera={matrixWorld:{elements:[1,0,0]}}
  controls.position(0,listener,camera)
  // The opening has an audible shower, a distant roll and both falls
  // even if the player has not stirred the character or awakened the King.
  assert.ok(cloud.gain.value>0&&power(beds.rain,rain)>.002**2)
  const sky=beds.cloud.getChannelData(0)
  assert.ok(sky.slice(0,24000*2).some(v=>Math.abs(v)>.1))
  assert.ok(left.pan.value<0&&right.pan.value>0)
  const gust=wind.gain.value,far=left.gain.value,open=roof.gain.value,frequency=left.frequency.value
  ctx.currentTime+=1
  camera.matrixWorld.elements[0]=-1
  listener.x=-4
  listener.z=-10
  controls.position(-4,listener,camera)
  assert.ok(left.pan.value>0&&right.pan.value<0)
  assert.ok(left.gain.value>far&&left.frequency.value>frequency)
  assert.ok(wind.gain.value>gust&&roof.gain.value>open)
  const shower=rain.gain.value
  controls.weather(1.85)
  assert.ok(rain.gain.value>shower)
  // Even under the roof a downpour should leave room for the white water.
  // Compare the loop power at the mixer, before distance filtering.
  function power(buffer,path){
    const data=buffer.getChannelData(0)
    return path.gain.value**2*data.reduce((sum,v)=>sum+v*v,0)/data.length
  }
  const weather=power(beds.rain,rain)+power(beds.roof,roof)
  const falls=power(beds.cascade,left)+power(beds.cascade,right)
  assert.ok(weather>falls*.25&&weather<falls*.5)
  controls.weather(0)
  controls.position()
  assert.equal(rain.gain.value,0)
  assert.equal(roof.gain.value,0)
  assert.equal(cloud.gain.value,0)
  assert.ok([left,right,river,drip].every(node=>node.gain.value>0))
  assert.equal(sources.length,count)

  // A seam is allowed ordinary sample-to-sample noise, never a large pop.
  const durations=new Set()
  for(const b of paths.keys()){
    durations.add(b.duration)
    for(const a of b.channels){
      let energy=0,change=0
      for(let i=1;i<a.length;i++){
        energy+=a[i]*a[i]
        change+=(a[i]-a[i-1])**2
      }
      assert.ok(energy>0&&a.every(v=>Math.abs(v)<1))
      assert.ok(Math.abs(a[0]-a.at(-1))<5*Math.sqrt(change/a.length))
    }
  }
  assert.equal(durations.size,paths.size)
})
