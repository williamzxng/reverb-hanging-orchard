import test from 'node:test'
import assert from 'node:assert/strict'
import {DoubleSide,Quaternion,Raycaster,Vector3} from 'three'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {stageFighters} from '../src/contact.js'
import {Duel,STEP} from '../src/duel.js'
import {playRecording,recording} from '../src/replay.js'

// Trace through the solid core of each forearm. This deliberately allows
// the outer armour to brush and the bearings to articulate at either end.
function clearanceProbe(reed,...obstacles){
  const bone=name=>reed.root.getObjectByName('Reed • '+name)
  const solids=(...names)=>names.flatMap(name=>{
    const parts=bone(name).children.filter(o=>o.isMesh&&o.geometry.index&&o.frustumCulled)
    assert.ok(parts.length,name)
    for(const part of parts)part.material.side=DoubleSide
    return parts
  })
  const body=solids('spine','helm',...obstacles)
  const arms=['R','L'].map(side=>({
    elbow:bone(side+' forearm'),hand:bone(side+' hand'),
    parts:solids(side+' upper arm',side+' forearm',side+' hand • palm')
  }))
  const ray=new Raycaster(),a=new Vector3(),b=new Vector3()
  return frame=>{
    reed.root.updateMatrixWorld(true)
    for(const [i,arm] of arms.entries()){
      arm.elbow.getWorldPosition(a)
      arm.hand.getWorldPosition(b)
      ray.near=.01
      ray.far=a.distanceTo(b)-.033
      ray.set(a,b.sub(a).normalize())
      const hit=ray.intersectObjects([...body,...arms[1-i].parts],false)[0]
      assert.ok(!hit,arm.elbow.name+' crossed '+hit?.object.name+' at frame '+frame)
    }
  }
}

test('the free hand clears the sheath and ribs when a sprint turns directly into a parry or cut',()=>{
  const reed=createReed(),probe=clearanceProbe(reed,'scabbard')
  const [elbow,hand,palm]=['forearm','hand','hand • palm'].map(n=>reed.root.getObjectByName('Reed • L '+n))
  const a=new Vector3(),b=new Vector3(),q=new Quaternion()
  for(const action of ['parry','attack'])for(const start of [145,153,166]){
    const duel=new Duel(),run=playRecording(duel)
    for(let frame=0;frame<start+(action==='attack'?19:8);frame++){
      if(frame===start)duel.input(action)
      let dt=0
      for(let i=0;i<2;i++)dt+=duel.step(STEP,frame<start?run():{guard:action==='parry'})
      const {p}=duel
      reed.root.position.set(p.x,p.y,p.z)
      reed.root.rotation.y=p.yaw
      reed.update(dt,p)
      if(frame<start)continue
      assert.equal(p.action,action)
      probe(frame)
      elbow.getWorldPosition(a).sub(hand.getWorldPosition(b))
      b.set(0,1,0).applyQuaternion(palm.getWorldQuaternion(q))
      assert.ok(a.angleTo(b)<1.34,'support palm rolled back over the wrist at '+frame)
    }
  }
})

test('the two-handed cuts, recoil, low guard and victory release clear the opposite arm and torso',()=>{
  const reed=createReed(),stage=stageFighters(reed,createKing())
  const probe=clearanceProbe(reed),duel=new Duel(),input=playRecording(duel)
  const pelvis=reed.root.getObjectByName('Reed • pelvis').position
  const grip=reed.root.getObjectByName('Reed • R hand')
  let lastY,rebounds=0,warnings=0,blocks=0
  for(let frame=0;frame<recording.finalFrame+90;frame++){
    let dt=0
    for(let i=0;i<2;i++)dt+=duel.step(STEP,input())
    stage(duel,dt)
    if(!dt)continue
    probe(frame)
    const {p}=duel
    if(p.action==='guard'&&p.threat==='sweep'){
      const tip=reed.tip.getWorldPosition(new Vector3())
      const hand=grip.getWorldPosition(new Vector3())
      if(p.guardLead>.29&&p.t>.12){
        assert.ok(tip.y-hand.y>.45,'The blade dropped before the warning')
        warnings++
      }
      if(p.clashAge<.012){
        assert.ok(tip.y<hand.y-.43&&tip.y-reed.root.position.y>.15,'Low guard missed its diagonal')
        blocks++
      }
    }
    if(p.action==='recoil'&&p.phase===1){
      if(p.t>.04)assert.ok(Math.abs(pelvis.y-lastY)<.038,'Straight knee popped at '+frame)
      if(p.t>.41){
        assert.ok(pelvis.z<.08&&pelvis.y>.91,'The arrested return lunged forward again')
        rebounds++
      }
    }
    lastY=pelvis.y
  }
  assert.ok(rebounds>=2,'Expected to see the recovery from a caught return')
  assert.ok(warnings>=5&&blocks>0,'The guard did not follow the low sweep')
})

test('a jump or roll cancelled out of the raised third stroke carries the elbow around the shoulder',()=>{
  const reed=createReed(),probe=clearanceProbe(reed)
  const arm=reed.root.getObjectByName('Reed • R upper arm')
  for(const escape of ['jump','roll']){
    const duel=new Duel()
    duel.input('move')
    const keys=new Map([[48,'attack'],[108,'attack'],[168,'press'],[188,escape],[189,'release']])
    for(let tick=0;tick<215;tick++){
      if(keys.has(tick))duel.input(keys.get(tick))
      const before=arm.quaternion.clone()
      const dt=duel.step(STEP)
      const {p}=duel
      reed.root.position.set(p.x,p.y,p.z)
      reed.root.rotation.y=p.yaw
      reed.update(dt,p)
      if(tick<188)continue
      assert.equal(p.phase,2)
      assert.equal(p.action,escape)
      assert.ok(arm.quaternion.angleTo(before)<.66,escape+' elbow flipped at '+tick)
      probe(tick)
    }
  }
})
