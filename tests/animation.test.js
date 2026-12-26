import test from 'node:test'
import assert from 'node:assert/strict'
import {Quaternion,Vector3} from 'three'
import {spring} from '../src/animation-spring.js'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {stageFighters} from '../src/contact.js'
import {Duel,STEP} from '../src/duel.js'
import {playRecording} from '../src/replay.js'

const position=node=>node.getWorldPosition(new Vector3())
const reedJoint=(r,name)=>r.root.getObjectByName('Reed • '+name)

test('spring response to moving targets is independent of refresh rate and pauses',()=>{
  function trace(hz){
    const response=spring(12,.48), samples=[]
    response(0,0,true)
    for(let i=1;i<=2*hz;i++){
      const time=i/hz
      const target=time<.5?time*2:time<1?2-2*time:0
      const value=response(target,1/hz)
      assert.equal(response(1,0),value)
      if(i%(hz/30)===0)samples.push(value)
    }
    assert.equal(response(7.1,1/hz,true),7.1)
    return samples
  }
  const low=trace(30)
  for(const hz of [60,120]){
    const high=trace(hz)
    high.forEach((v,i)=>assert.ok(Math.abs(v-low[i])<1e-9))
  }
})

test('idle transfers weight and relaxes both wrists while keeping all four feet still',()=>{
  const r=createReed(),k=createKing()
  const feet=['R foot','L foot'].map(n=>reedJoint(r,n)).concat(
    ['Left ankle','Right ankle'].map(n=>k.root.getObjectByName(n)))
  const origin=feet.map(position)
  const joints=[reedJoint(r,'pelvis'),reedJoint(r,'R hand'),k.root.getObjectByName('Pelvis'),k.leftHand]
  const spans=joints.map(()=>[])
  for(let i=1;i<=240;i++){
    const state={time:i/30,t:i/30,windX:-2.4,windZ:.45}
    r.update(1/30,state)
    k.update(1/30,state)
    feet.forEach((foot,n)=>assert.ok(position(foot).distanceTo(origin[n])<.0001))
    joints.forEach((joint,n)=>spans[n].push(position(joint)[n%2?'y':'x']))
  }
  spans.forEach((values,i)=>{
    const span=Math.max(...values)-Math.min(...values)
    assert.ok(span>(i<2?.1:.19),joints[i].name+' should visibly move through a cycle')
  })
})

test('pressure vents drift off the stacks, freeze during hit stop and clear on reset',()=>{
  const k=createKing(),geometry=k.root.getObjectByName('Mist • pressure vents').geometry
  const state={action:'slam',duration:1.6,windX:-3}
  for(let i=1;i<=60;i++){
    state.time=state.t=i/60
    k.update(1/60,state)
  }
  const p=geometry.attributes.puff
  assert.ok(geometry.instanceCount>5)
  const fixed=p.array.slice()
  k.update(0,state)
  assert.deepEqual(p.array,fixed)
  k.root.position.x=3
  state.time=state.t=1+1/60
  k.update(1/60,state)
  assert.ok(p.getX(0)<fixed[0],'an emitted puff should be carried by the wind')
  k.update(0,{time:0})
  assert.equal(geometry.instanceCount,0)
})

// The largest discontinuities occur when moving between clips. Exercise
// live cuts, jump cancels and guard catches together at all three rates.
for(const hz of [30,60,120])test(`replay keeps elbows, wrists, soles and scarf continuous at ${hz} Hz`,()=>{
  const r=createReed(),k=createKing(),stage=stageFighters(r,k)
  const duel=new Duel(),input=playRecording(duel)
  const joints=['R hand','R upper arm','L upper arm','R forearm','L forearm'].map(n=>reedJoint(r,n))
  for(const n of ['Left','Right'])for(const part of ['upper ram','lower ram'])joints.push(k.root.getObjectByName(n+' '+part))
  const feet=['R foot','L foot'].map(n=>reedJoint(r,n))
  const grip=['R','L'].map(s=>[' forearm',' hand',' hand • palm'].map(part=>reedJoint(r,s+part)))
  const palmRotation=new Quaternion()
  const scarves=[],a=new Vector3(),b=new Vector3()
  r.root.traverse(node=>{if(node.name==='Reed • frayed scarf')scarves.push(node)})
  const angles=joints.map(n=>n.quaternion.clone()),steps=feet.map(position)
  let contacts=0
  for(let i=0;i<17*hz;i++){
    let dt=0
    for(let tick=0;tick<120/hz;tick++)dt+=duel.step(STEP,input())
    duel.p.windX=-2.58+1.8*Math.sin(1.6*duel.time)
    duel.p.windZ=Math.cos(1.51*duel.time)
    stage(duel,dt)
    for(const [j,node] of joints.entries()){
      const delta=node.quaternion.angleTo(angles[j])
      if(i)assert.ok(delta<.7*120/hz,`${node.name} jumped ${delta} radians at ${i/hz}s`)
      angles[j].copy(node.quaternion)
    }
    // A continuous hand pivot can still hide a flipped palm around the
    // grip, especially above the visor on an airborne attack.
    if(duel.p.action==='attack'&&duel.p.phase===2||duel.p.action==='release'){
      for(const [elbow,hand,palm] of grip){
        elbow.getWorldPosition(a).sub(hand.getWorldPosition(b))
        b.set(0,1,0).applyQuaternion(palm.getWorldQuaternion(palmRotation))
        assert.ok(a.angleTo(b)<1.72,palm.name+' folded over the cuff at '+i/hz)
      }
    }
    for(const [j,foot] of feet.entries()){
      const next=position(foot),old=steps[j]
      if(i&&dt>0&&next.y<.094&&old.y<.094){
        assert.ok(Math.hypot(next.x-old.x,next.z-old.z)<.003,`${foot.name} slid at ${i/hz}s`)
        contacts++
      }
      old.copy(next)
    }
    // Each row spans 11 vertices. Check the centre seam up to the fray.
    for(const scarf of scarves){
      const coords=scarf.geometry.attributes.position
      a.fromBufferAttribute(coords,5)
      for(let j=16;j<coords.count*.78;j+=11){
        b.fromBufferAttribute(coords,j)
        assert.ok(a.distanceTo(b)<.052,'cloth snag stretched a seam')
        a.copy(b)
      }
    }
  }
  assert.ok(contacts>hz*7)
})
