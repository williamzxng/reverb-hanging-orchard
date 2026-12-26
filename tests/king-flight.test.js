import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { createKing } from '../src/king.js'
import { createReed } from '../src/reed.js'
import { Duel, moves, rebound, STEP, rightLead } from '../src/duel.js'
import { stageFighters, contactFraction, catchFraction } from '../src/contact.js'
import { edgeAt } from '../src/edge-contact.js'

test('both pounces and both escape directions exchange legs through the crest and land toe by toe',()=>{
  const king=createKing()
  const floor=node=>new Box3().setFromObject(node,true).min.y
  for(const action of ['leap','rebound'])for(const hunt of [false,true]){
    const leap=action==='leap'
    const duration=leap?moves.leap.duration*(hunt?.93:1):rebound.duration
    const state={action,duration,hunt,escapeSide:hunt?-1:1}
    const start=leap?.23:rebound.takeoff,end=leap?moves.leap.contact:rebound.land
    const sides=hunt?['Right','Left']:['Left','Right']
    const [lead,tail]=sides.map(side=>king.root.getObjectByName(side+' ankle'))
    const knees=sides.map(side=>king.root.getObjectByName(side+' knee'))
    let t=0
    king.update(0,{...state,t,time:t})
    // Advance both the long dive and the short retreat in simulation ticks.
    function seek(flight){
      const target=(start+(end-start)*flight)*duration
      while(t<target){
        const before=knees.map(k=>k.quaternion.clone())
        const dt=Math.min(STEP,target-t)
        t+=dt
        king.update(dt,{...state,t,time:t})
        knees.forEach((k,i)=>assert.ok(k.quaternion.angleTo(before[i])<.3,action+' flipped '+k.name))
        if(t>end*duration)assert.ok(floor(tail)>-.0001,action+' toe went through the deck')
      }
    }
    seek(.28)
    const tuck=lead.quaternion.clone()
    assert.ok(lead.position.y>tail.position.y+.3,action+' did not push off')
    if(leap)assert.ok(king.rightHand.parent.getWorldDirection(new Vector3()).y<-.23,'free claw turned palm up')
    seek(.4)
    const front=lead.position.y,back=tail.position.y
    seek(.57)
    assert.ok(front-lead.position.y>.15&&tail.position.y-back>.15,action+' went still at the crest')
    assert.ok(tail.position.y>lead.position.y+.2&&tuck.angleTo(lead.quaternion)>.6)
    seek(1.002)
    assert.ok(Math.abs(floor(lead))<.002&&floor(tail)>.04,action+' missed the first plant')
    const lifted=tail.position.clone()
    king.update(0,{...state,t,time:t})
    assert.ok(tail.position.distanceTo(lifted)<.0001,'trailing foot fell through hit stop')
    seek(1.24)
    assert.ok(Math.abs(floor(lead))<.002&&Math.abs(floor(tail))<.002,action+' left a foot in the air')
  }
})

test('a hit during the downswing throws the free arm but preserves the committed hand path',()=>{
  const clean=createKing(),hit=createKing()
  const drift=part=>clean[part].getWorldPosition(new Vector3()).distanceTo(hit[part].getWorldPosition(new Vector3()))
  for(const action of ['hammer','leap','slam']){
    const {duration,contact}=moves[action]
    const start=duration*(contact-.115)
    const [lead,off]=rightLead(action)?['rightHand','leftHand']:['leftHand','rightHand']
    let recoil=0
    for(let i=0;i<duration*contact/STEP;i++){
      const t=i*STEP,state={action,duration,t,time:t}
      clean.update(i?STEP:0,state)
      hit.update(i?STEP:0,{...state,hitAge:t-start,hitPower:1,hitSide:-1,hitClass:'counter'})
      if(t<start||t>start+.132)continue
      assert.ok(drift(lead)<.06,action+' striking hand left its arc')
      recoil=Math.max(recoil,drift(off))
    }
    assert.ok(recoil>.14,action+' lost its hit reaction')
  }
})

test('breaking the King’s guard carries the elbow out of the clash into a palm-down brace',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const arms=['Left','Right'].map(side=>['upper ram','lower ram','wrist']
    .map(name=>king.root.getObjectByName(side+' '+name)))
  const parts=arms.flat()
  for(const [action,range,side] of [['hammer',1.83,1],['sweep',1.83,1],['slam',1.83,-1],['leap',8.4,1]]){
    const d=new Duel(),{b,p}=d
    Object.assign(d,{engaged:true,wakeTime:4,distance:range})
    Object.assign(b,{x:0,z:-5,yaw:0,phase:1})
    Object.assign(p,{x:0,z:b.z+range,yaw:Math.PI})
    d.input('move')
    d.bossMove(action)
    const hit=Math.ceil(moves[action].contact*b.duration/STEP)
    let contact=false,braced=false
    pose(d,0)
    for(let i=0;i<hit+126;i+=2){
      const old=parts.map(n=>n.quaternion.clone())
      let dt=0
      for(let tick=i;tick<i+2;tick++){
        if(tick===hit-2)d.input('parry')
        if(tick===hit-1)d.pressure=98
        dt+=d.step(STEP,{side:tick>hit-32?side:0})
      }
      pose(d,dt)
      if(b.action!=='stagger')continue
      if(!contact&&d.clash){
        const hand=rightLead(action)?king.rightHand:king.leftHand
        const mark=edgeAt(reed,contactFraction,new Vector3())
        assert.ok(hand.getWorldPosition(new Vector3()).distanceTo(mark)<.012,action+' lost contact')
        contact=true
      }
      if(b.t>.01)parts.forEach((part,j)=>{
        assert.ok(old[j].angleTo(part.quaternion)<(j%3===2?.39:.54),action+' snapped '+part.name)
      })
      if(b.t/b.duration>.28&&b.t/b.duration<.35){
        const [,fore,wrist]=arms[b.braceSide===1?0:1]
        assert.ok(wrist.getWorldDirection(new Vector3()).y<-.3,action+' braced palm up')
        const handAxis=new Vector3(0,-1,0).applyQuaternion(wrist.quaternion)
        assert.ok(handAxis.angleTo(wrist.position.clone().sub(fore.position))<1.13,action+' folded the wrist')
        braced=true
      }
    }
    assert.ok(contact&&braced,action+' did not reach the clash and brace')
  }
})

test('a close catch withdraws the shoulder and a late catch spreads the reach over the available frames',()=>{
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const [shoulder,elbow,wrist]=['upper ram','lower ram','wrist'].map(name=>king.root.getObjectByName('Right '+name))
  for(const [range,hold] of [[1.83,5],[3.22,15]]){
    const d=new Duel(),{b,p}=d
    Object.assign(d,{engaged:true,pattern:1,patience:3,wakeTime:4,distance:range})
    Object.assign(b,{x:0,z:0,yaw:0})
    Object.assign(p,{x:0,z:range,yaw:Math.PI})
    d.input('move')
    pose(d,0)
    for(let tick=0;tick<100&&!d.rebuff;){
      const lastTurn=elbow.quaternion.clone(),lastPos=wrist.position.clone()
      let dt=0
      for(let j=0;j<2;j++,tick++){
        if(tick===10)d.input('press')
        if(tick===10+hold)d.input('release')
        dt+=d.step(STEP)
      }
      pose(d,dt)
      if(b.action!=='catch')continue
      assert.ok(lastTurn.angleTo(elbow.quaternion)<.73,'late catch spun the forearm')
      assert.ok(lastPos.distanceTo(wrist.position)<.68,'late catch jumped the wrist')
    }
    assert.ok(d.rebuff,'missed the catch at '+range)
    const mark=edgeAt(reed,catchFraction,new Vector3())
    assert.ok(king.rightHand.getWorldPosition(new Vector3()).distanceTo(mark)<.012)
    if(range<2)assert.ok(wrist.position.z>shoulder.position.z-.15,'cuff folded behind the shoulder')
  }
})
