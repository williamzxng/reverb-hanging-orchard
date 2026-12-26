import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import {createKing} from '../src/king.js'
import {createReed} from '../src/reed.js'
import {Duel,KING_SCALE,moves,STEP,rightLead,WAKE_DURATION} from '../src/duel.js'
import {stageFighters,contactFraction} from '../src/contact.js'
import {edgeAt} from '../src/edge-contact.js'

function distance(reed,hand){
  const t=contactFraction
  const edge=reed.hilt.parent.localToWorld(new Vector3(0,.118*t*t,.113+.998*t))
  return edge.distanceTo(hand.getWorldPosition(new Vector3()))
}

for(const hz of [30,60,120])test(`guard and deflection effects meet the approaching hand at ${hz} Hz`,()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const ticks=120/hz
  for(const [name,m] of Object.entries(moves))for(const mode of ['guard','early','late','break']){
    const d=new Duel()
    d.input('move')
    d.engaged=true
    d.b.x=d.p.x=0
    d.b.z=d.p.z-(name==='leap'?5.7:2.15)
    d.b.yaw=0
    d.bossMove(name)
    if(mode==='break'){d.pressure=76;d.lastHit=d.time}
    const hit=Math.ceil(m.contact*m.duration/STEP)
    for(let i=0;i<=hit+ticks;i+=ticks){
      let advanced=0
      for(let j=i;j<i+ticks;j++){
        if(mode!=='guard'&&j===hit-(mode==='late'?1:13))d.input('parry')
        advanced+=d.step(STEP,{guard:mode==='guard'})
      }
      pose(d,advanced)
      if(d.clash)break
    }
    assert.equal(d.clash?.name,name)
    assert.equal(d.parries,mode==='guard'?0:1)
    assert.equal(d.b.action,mode==='break'?'stagger':name)
    const hand=rightLead(name)?king.rightHand:king.leftHand
    const miss=distance(reed,hand)
    assert.ok(miss<.012,`${name} ${mode} missed by ${miss} metres`)
    const frozen=hand.getWorldPosition(new Vector3())
    pose(d,0)
    assert.ok(frozen.distanceTo(hand.getWorldPosition(new Vector3()))<.0001)
  }
})

test('a missed swing never pulls the arm across the arena',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const d=new Duel()
  d.input('move');d.engaged=true
  d.bossMove('sweep')
  while(!d.b.hit){
    pose(d,d.step(STEP,{guard:true}))
    assert.equal(d.b.intercept,null)
  }
  assert.equal(d.clash,null)
})

for(const hz of [30,60,120])test(`a long step up the grade keeps the grip connected at ${hz} Hz`,()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const bone=name=>reed.root.getObjectByName('Reed • '+name)
  const position=node=>node.getWorldPosition(new Vector3())
  const shoulder=bone('R upper arm'),elbow=bone('R forearm'),palm=bone('R hand')
  const joints=[shoulder,elbow,palm,reed.tip,bone('L foot'),bone('R foot')]
  const stride=120/hz
  for(const [range,angle,charged] of [[3.14,.76,false],[3.64,-.76,true]]){
    const d=new Duel(),{p,b}=d
    Object.assign(b,{x:0,z:-6.8,yaw:0})
    Object.assign(p,{x:range*Math.sin(angle),z:b.z+range*Math.cos(angle),yaw:Math.PI+angle})
    Object.assign(d,{engaged:true,pattern:1,wakeTime:4,patience:3,distance:range})
    d.input('move')
    d.stagger()
    let priorHeight,checked=false
    for(let i=0;i<260;i+=stride){
      let dt=0
      for(let j=i;j<i+stride;j++){
        if(j===12)d.input('press')
        if(j===(charged?140:20))d.input('release')
        dt+=d.step(STEP)
      }
      stage(d,dt)
      const y=position(bone('pelvis')).y
      if(priorHeight!==undefined&&p.action===(charged?'release':'attack')){
        assert.ok(Math.abs(y-priorHeight)<.086*stride,'The rear foot pulled the pelvis down in one frame')
      }
      priorHeight=y
      if(!b.hitPower)continue
      assert.equal(d.b.hitAge,0)
      assert.ok(d.hitstop>0)
      const contact=reed.strike.point.clone()
      let gap=Infinity
      for(let sample=0;sample<=56;sample++)
        gap=Math.min(gap,contact.distanceTo(edgeAt(reed,sample/56,new Vector3())))
      assert.ok(gap<.08,`Spark was ${gap} m from the edge`)
      const before=joints.map(position)
      assert.ok(Math.abs(before[0].distanceTo(before[1])-.296)<1e-5)
      assert.ok(Math.abs(before[1].distanceTo(before[2])-.327)<1e-5)
      // Photo mode and hit stop can submit the same pose multiple times.
      for(let repeat=0;repeat<4;repeat++){
        stage(d,0)
        joints.forEach((joint,j)=>assert.ok(position(joint).distanceTo(before[j])<1e-5,joint.name))
        assert.ok(reed.strike.point.equals(contact))
      }
      checked=true
      break
    }
    assert.ok(checked)
  }
})

test('a locked slam cannot pull a raised guard behind the King into contact',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const d=new Duel()
  d.input('move');d.engaged=true
  d.p.x=d.b.x=d.b.z=d.b.yaw=0
  d.p.z=-2.5
  d.bossMove('slam')
  d.b.t=moves.slam.contact*d.b.duration-.1
  for(let i=0;i<16;i++){
    pose(d,d.step(STEP,{guard:true}))
    assert.equal(d.b.intercept,null)
  }
  assert.ok(d.b.hit)
  assert.equal(d.clash,null)
  assert.equal(d.guardHeat,0)
  assert.equal(d.p.hp,100)
})

test('a released parry expiring between ticks never attracts an unblocked hand',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  for(const [name,move] of Object.entries(moves)){
    const d=new Duel()
    d.input('move');d.engaged=true
    d.b.x=d.p.x=d.b.yaw=0
    d.b.z=d.p.z-(name==='leap'?5.7:2.5)
    d.bossMove(name)
    const hit=Math.ceil(move.contact*d.b.duration/STEP)
    for(let i=0;i<hit;i++){
      if(i===hit-23)d.input('parry')
      pose(d,d.step(STEP))
      assert.equal(d.b.intercept,null)
    }
    assert.equal(d.clash,null)
    assert.equal(d.p.hp,100-move.damage)
  }
})

test('the in-game King keeps the larger stance and a planted foot while turning',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const d=new Duel(),events=[]
  d.emit=name=>events.push(name)
  d.input('move')
  // Measure the full hunting stance after the wake-up, with no stride yet.
  d.wakeTime=WAKE_DURATION+1
  d.b.z=6
  pose(d,0)
  const box=new Box3().setFromObject(king.root,true)
  assert.ok(Math.abs(box.min.y)<.001)
  // His hunting posture leans forwards, lowering the horns below full extension.
  assert.ok(Math.abs(box.max.y-2.8*KING_SCALE)<.025)
  const feet=['Left ankle','Right ankle'].map(name=>king.root.getObjectByName(name))
  const positions=()=>feet.map(foot=>foot.getWorldPosition(new Vector3()))
  const planted=point=>Math.abs(point.y-.177*KING_SCALE)<.00001
  let last=positions()
  for(let i=1;i<180;i++){
    d.time=d.b.time=i*STEP
    d.b.x=2.04+2.15*d.time
    d.b.yaw=.37*Math.sin(2*d.time)
    pose(d,STEP)
    assert.ok(king.root.scale.equals(new Vector3(KING_SCALE,KING_SCALE,KING_SCALE)))
    const now=positions()
    assert.ok(now.some(planted))
    now.forEach((p,j)=>{
      if(planted(p)&&planted(last[j]))assert.ok(p.distanceTo(last[j])<.001)
    })
    last=now
  }
  assert.ok(events.filter(name=>name==='tread').length>=4)
})

test('the larger King keeps his hand on the floor after a heavy landing',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  for(const name of ['slam','leap']){
    const d=new Duel()
    d.input('move');d.engaged=true;d.p.z=2.5
    d.p.x=d.b.x=d.b.z=d.b.yaw=0
    d.bossMove(name)
    while(!d.b.hit)pose(d,d.step(STEP))
    const point=king.leftHand.getWorldPosition(new Vector3())
    while(d.b.t<d.b.duration*.746){
      pose(d,d.step(STEP))
      const ground=new Box3().setFromObject(king.leftHand.parent,true).min.y
      assert.ok(Math.abs(ground)<.006)
      assert.ok(king.leftHand.getWorldPosition(new Vector3()).distanceTo(point)<.003)
    }
  }
})
