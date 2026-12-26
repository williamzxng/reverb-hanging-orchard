import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { createKing } from '../src/king.js'
import { createReed } from '../src/reed.js'
import { Duel, moves, STEP, rightLead } from '../src/duel.js'
import { stageFighters, contactFraction, catchFraction } from '../src/contact.js'
import { edgeAt } from '../src/edge-contact.js'
import { playRecording } from '../src/replay.js'

function arms(king){
  return ['Left','Right'].map(side=>['upper ram','lower ram','wrist']
    .map(part=>king.root.getObjectByName(side+' '+part)))
}

test('the second leap plants the left hand smoothly as Reed rolls underneath',()=>{
  const d=new Duel(),input=playRecording(d),king=createKing()
  const pose=stageFighters(createReed(),king)
  const [upper,fore,wrist]=arms(king)[0]
  // Run the actual input track, warming the rig from just before the second leap.
  for(let tick=0;tick<2*1230;tick++)d.step(STEP,input())
  pose(d,0)
  let landed=false
  for(let frame=1230;frame<=1314;frame++){
    const a=upper.quaternion.clone(),b=fore.quaternion.clone(),p=wrist.position.clone()
    const dt=d.step(STEP,input())+d.step(STEP,input())
    pose(d,dt)
    if(d.b.action!=='leap'||d.p.action!=='roll')continue
    if(d.b.hit)landed=true
    assert.ok(a.angleTo(upper.quaternion)<.35,'upper ram jumped at '+frame)
    assert.ok(b.angleTo(fore.quaternion)<.35,'lower ram jumped at '+frame)
    assert.ok(p.distanceTo(wrist.position)<.36,'wrist jumped at '+frame)
  }
  assert.ok(landed,'the replay must reach the landing during the roll')
})

test('both elbow castings share one axle through the lift, pounce and slam',()=>{
  const king=createKing(),joints=arms(king)
  const axle=part=>new Vector3(1,0,0).applyQuaternion(part.quaternion)
  for(const action of ['hammer','leap','slam','backhand','sweep']){
    const {duration}=moves[action]
    for(let i=0;i<=duration/STEP;i++){
      const t=i*STEP,q=t/duration
      king.update(STEP,{t,time:t,duration,action})
      for(const [upper,fore,hand] of joints){
        const pin=axle(upper)
        assert.ok(pin.dot(axle(fore))>.99999,action+' elbow rolled apart')
        const sleeve=hand.position.clone().sub(fore.position)
        assert.ok(Math.abs(pin.dot(sleeve))<1e-6,action+' pin left its bend plane')
        if(q>.64&&q<.745&&(action==='slam'||action==='leap'&&hand===king.leftHand.parent)){
          assert.ok(hand.getWorldDirection(new Vector3()).y<-.45,action+' landed palm up')
        }
      }
    }
  }
})

test('a last-tick deflection, a held guard and a broken guard keep both arms continuous',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const joints=arms(king).flat()
  // Move sideways after the King has committed. Check the unoccupied arm
  // too, since it can fold backwards as the carapace unwinds.
  for(const [action,range,side,z=0,lead=30] of [
    ['leap',8.3,1],['slam',1.89,1],['sweep',2.1,-1],['hammer',2.9,1],['backhand',1.89,1],
    // Shifting two ticks earlier can put the wrist on the opposite side of
    // the reach limit. Exercise the final turn on both the rise and the flat.
    ['leap',8.4,1,-5,32],['slam',1.83,1,-5,32],['slam',3.22,1,0,32],['backhand',1.83,-1,0,32]
  ])for(const mode of ['late','guard','broken'])for(const phase of [0,1]){
    const d=new Duel(),move=moves[action]
    d.input('move')
    d.engaged=true
    Object.assign(d.b,{x:0,z,yaw:0,phase})
    Object.assign(d.p,{x:0,z:z+range,yaw:Math.PI})
    d.distance=range
    d.wakeTime=4
    d.bossMove(action)
    const hit=Math.ceil(move.contact*d.b.duration/STEP)
    let last,checked=false
    for(let i=0;i<=hit+52;i+=2){
      let dt=0
      for(let tick=i;tick<i+2;tick++){
        if(mode==='late'&&tick===hit-1)d.input('parry')
        if(mode==='broken'&&tick===hit-1)d.guardHeat=99
        dt+=d.step(STEP,{guard:mode!=='late',side:tick>hit-lead?side:0})
      }
      pose(d,dt)
      const where=action+' at '+range+' '+mode+' phase '+phase+' frame '+i/2
      if(last)joints.forEach((part,j)=>{
        const turn=part.quaternion.angleTo(last[j])
        assert.ok(turn<(j%3===2?.56:.85),where+' '+part.name+' flipped '+turn)
      })
      last=joints.map(part=>part.quaternion.clone())
      if(checked||!d.b.hit)continue
      checked=true
      if(mode==='broken'){
        assert.equal(d.p.action,'hurt',where)
        assert.equal(d.clash,null)
      }else{
        assert.equal(d.clash?.name,action,where)
        const hand=rightLead(action)?king.rightHand:king.leftHand
        const contact=new Vector3()
        edgeAt(reed,contactFraction,contact)
        assert.ok(hand.getWorldPosition(new Vector3()).distanceTo(contact)<.012,where)
      }
      pose(d,0)
      joints.forEach((part,j)=>assert.ok(part.quaternion.angleTo(last[j])<1e-6,where+' drifted during hit stop'))
    }
    assert.ok(checked,action+' never reached contact')
  }
})

test('the King can catch a late tap and a flanking cut without flipping the blocking arm',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const joints=arms(king)[1],contact=new Vector3()
  for(const [range,yaw,hold] of [[3.1,0,16],[2.5,-.79,8],[1.9,.79,0]]){
    const d=new Duel(),{p,b}=d
    Object.assign(d,{engaged:true,pattern:1,wakeTime:4,patience:3,distance:range})
    Object.assign(b,{x:0,z:-6.8,yaw:0})
    Object.assign(p,{x:range*Math.sin(yaw),z:b.z+range*Math.cos(yaw),yaw:Math.PI+yaw})
    d.input('move')
    let last,checked=false
    for(let i=0;i<132;i+=2){
      let dt=0
      for(let tick=i;tick<i+2;tick++){
        if(tick===10)d.input('press')
        if(tick===10+hold)d.input('release')
        dt+=d.step(STEP)
      }
      pose(d,dt)
      if(last&&b.action==='catch')joints.forEach((part,j)=>{
        assert.ok(part.quaternion.angleTo(last[j])<(j===2?.56:.85),part.name+' flipped at '+i)
      })
      last=joints.map(part=>part.quaternion.clone())
      if(checked||!d.rebuff)continue
      edgeAt(reed,catchFraction,contact)
      assert.ok(king.rightHand.getWorldPosition(new Vector3()).distanceTo(contact)<.012)
      checked=true
    }
    assert.ok(checked,'missed the catch at '+range)
  }
})
