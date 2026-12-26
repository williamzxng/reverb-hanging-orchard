import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Vector3 } from 'three'
import { createKing } from '../src/king.js'
import { KING_SCALE, moves, STEP } from '../src/duel.js'
import { groundHeight } from '../src/grade.js'

const position=node=>node.getWorldPosition(new Vector3())
const ground=node=>new Box3().setFromObject(node,true).min.y
function* attackPaths(){
  for(const [action,{duration}] of Object.entries(moves)){
    yield {action,duration,hunt:false}
    if(action==='leap'||action==='backhand')yield {action,duration:duration*.93,hunt:true}
  }
}
function sample(king,action,fraction,dt=STEP,hunt=false) {
  const duration=(moves[action]?.duration??2.2)*(hunt?.93:1)
  const t=duration*fraction
  king.update(dt,{action,time:t,t,duration,hunt})
  king.root.updateMatrixWorld(true)
}

test('the initial King stands at 2.9 metres and all solid parts share indexed batches',()=>{
  const {root}=createKing()
  const box=new Box3().setFromObject(root,true)
  assert.ok(Math.abs(box.min.y)<.001)
  assert.ok(Math.abs(box.max.y-2.9)<.015)
  let draws=0,triangles=0
  root.traverse(node=>{
    if(node.isSprite) draws++
    if(!node.isMesh)return
    draws++
    assert.ok(node.geometry.index)
    triangles+=node.geometry.index.count/3
  })
  assert.ok(draws<=55)
  assert.ok(triangles<140000)
})

test('the sweep, backhand and piston blow cross their own heights on the hit frame',()=>{
  const king=createKing()
  for(const [action,contact,height] of [['sweep',king.rightHand,.49],['backhand',king.leftHand,1.113],
      ['hammer',king.rightHand,.72]]) {
    sample(king,action,moves[action].contact)
    const p=position(contact)
    assert.ok(Math.abs(p.x)<.05)
    assert.ok(Math.abs(p.y-height)<.05)
    assert.ok(Math.abs(p.z-2.05)<.05)
  }
})

test('the low scoop coils over the right shoulder and hangs there before the piston drops',()=>{
  const k=createKing()
  const at=q=>{sample(k,'hammer',q);return position(k.rightHand)}
  const low=at(.18),wind=at(.425),peak=at(.493),hit=at(moves.hammer.contact)
  assert.ok(low.y<.5&&low.z>1.05)
  assert.ok(wind.y>3&&peak.distanceTo(wind)<.23)
  assert.ok(peak.x<-1.7&&peak.y-hit.y>2.4&&hit.z-peak.z>1.65)
})

test('leap and slam hold the contacting hand on the floor through recoil',()=>{
  const king=createKing()
  for(const action of ['leap','slam']) {
    const hands=action==='slam'?[king.leftHand,king.rightHand]:[king.leftHand]
    sample(king,action,moves[action].contact)
    assert.ok(Math.abs(ground(king.leftHand.parent))<.006)
    if(action==='leap')assert.ok(position(king.rightHand).y>1.7)
    sample(king,action,.646)
    const start=hands.map(position)
    for(const q of [.663,.695,.72,.747]){
      sample(king,action,q)
      hands.forEach((hand,i)=>{
        assert.ok(Math.abs(ground(hand.parent))<.006)
        assert.ok(position(hand).distanceTo(start[i])<.003)
      })
    }
  }
})

test('the supporting foot stays planted during a forward stride and turn',()=>{
  const king=createKing()
  const feet=['Left ankle','Right ankle'].map(name=>king.root.getObjectByName(name))
  const lifted=new Set()
  let last=feet.map(position)
  for(let i=1;i<180;i++) {
    const time=i*STEP
    king.root.position.z=2.15*time
    king.root.rotation.y=.37*Math.sin(2*time)
    king.update(STEP,{time,t:time,speed:2.15,action:'idle'})
    const now=feet.map(position)
    assert.ok(now.some(p=>Math.abs(p.y-.177)<1e-5))
    now.forEach((p,j)=>{
      if(p.y>.245) lifted.add(j)
      if(p.y<.177001 && last[j].y<.177001)assert.ok(p.distanceTo(last[j])<.001)
    })
    last=now
  }
  assert.equal(lifted.size,2)
})

test('full attacks keep elbows and wrists continuous through the overhead pose',()=>{
  const king=createKing()
  const joints=king.root.children.filter(node=>/ram|wrist/.test(node.name))
  for(const {action,duration,hunt} of attackPaths()){
    const steps=Math.ceil(duration/STEP)
    sample(king,action,0,STEP,hunt)
    const last=joints.map(node=>node.quaternion.clone())
    for(let i=1;i<=steps;i++) {
      sample(king,action,i/steps,duration/steps,hunt)
      joints.forEach((node,j)=>{
        const angle=last[j].angleTo(node.quaternion)
        assert.ok(angle<.48,`${action} ${node.name} turned ${angle} rad in one step at ${i}/${steps}`)
        assert.ok(node.scale.y>.8&&node.scale.y<1.32)
        last[j].copy(node.quaternion)
      })
    }
  }
})

test('pivoting covers clear both piston paths and wrists never fold back over the sleeve',()=>{
  const k=createKing()
  const arms=['Left','Right'].map(side=>{
    const joint=n=>k.root.getObjectByName(side+' '+n)
    const guard=joint('shoulder').children.find(m=>m.isMesh)
    const {position,finishData}=guard.geometry.attributes
    const skin=[]
    // The continuous painted loft is followed by its rolled edge, liner
    // and the hub itself. The hub intentionally surrounds the pivot.
    for(let i=0;i<position.count;i++){
      const coat=finishData.getX(i)
      if(coat!==0&&coat!==5)break
      skin.push(new Vector3().fromBufferAttribute(position,i))
    }
    assert.ok(skin.length>300)
    return {guard,skin,upper:joint('upper ram'),lower:joint('lower ram'),wrist:joint('wrist')}
  })
  const v=new Vector3()
  function clearance(a,b,skin){
    const axis=b.clone().sub(a),span=axis.lengthSq()
    let closest=Infinity
    for(const p of skin){
      v.subVectors(p,a)
      const t=Math.min(1,Math.max(0,v.dot(axis)/span))
      closest=Math.min(closest,v.addScaledVector(axis,-t).lengthSq())
    }
    return Math.sqrt(closest)
  }
  for(const {action,duration,hunt} of attackPaths()){
    const steps=Math.ceil(duration*60)
    for(let i=0;i<=steps;i++){
      sample(k,action,i/steps,duration/steps,hunt)
      for(const {guard,skin,upper,lower,wrist} of arms){
        const [a,b,c]=[upper,lower,wrist].map(n=>guard.worldToLocal(position(n)))
        const bend=v.set(0,-1,0).applyQuaternion(wrist.quaternion).angleTo(wrist.position.clone().sub(lower.position))
        const where=action+' '+upper.name+' at '+i+'/'+steps
        assert.ok(bend<1.13,'wrist stop '+where)
        assert.ok(clearance(a,b,skin)>.23,'upper casting '+where)
        assert.ok(clearance(b,c,skin)>.28,'forearm '+where)
      }
    }
  }
})

test('loaded fingers and feet meet the ramp, including its curved lower and upper aprons',()=>{
  const king=createKing(),{root}=king
  root.scale.setScalar(KING_SCALE)
  const v=new Vector3()
  function clearance(node){
    let floor=Infinity
    node.traverse(part=>{
      if(!part.isMesh||!part.castShadow)return
      const p=part.geometry.attributes.position
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(part.matrixWorld)
        floor=Math.min(floor,v.y-groundHeight(v.x,v.z))
      }
    })
    return floor
  }
  for(const [z,yaw] of [[-1.71,.38],[-5.8,-1.47],[-11.9,.23]]){
    root.rotation.y=yaw
    root.position.set(0,groundHeight(0,z),z)
    for(const [action,duration,t] of [['idle',1,0],['slam',moves.slam.duration,1.48],['dead',3.25,3.25]]){
      king.update(0,{action,groundHeight,t,duration,time:t,wakeTime:-1})
      root.updateMatrixWorld(true)
      for(const n of ['Left ankle','Right ankle','Left wrist','Right wrist']){
        const gap=clearance(root.getObjectByName(n))
        assert.ok(Math.abs(gap)<.005,`${action} ${n} at ${z} m missed the ramp by ${gap} m`)
      }
      if(action==='dead')assert.ok(Math.abs(clearance(root.getObjectByName('Carapace')))<.005)
    }
  }
})
