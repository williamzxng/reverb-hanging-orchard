import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {createReed} from '../src/reed.js'

function dress(options){
  const reed=createReed(options)
  const bone=name=>reed.root.getObjectByName('Reed • '+name)
  let time=0
  function frame(dt,pose){
    time+=dt
    reed.update(dt,{...pose,time})
    reed.root.updateMatrixWorld(true)
  }
  return {...reed,bone,frame}
}

test('the neutral turnaround has two open hands and preserves the game markers',()=>{
  const {bone,tip,hilt,frame}=dress({unarmed:true})
  for(let i=0;i<=20;i++)frame(1/60,{action:'studio',t:i/60})
  const a=bone('R hand • middle'),b=bone('L hand • middle')
  assert.ok(a.rotation.z<-.6&&b.rotation.z>.6)
  assert.ok(Math.abs(a.rotation.z+b.rotation.z)<1e-6)
  assert.equal(tip.parent,bone('R hand'))
  assert.equal(hilt.parent,tip.parent)
  assert.equal(bone('R hand • edge'),undefined)
  // A prior idle foot lock must not affect the profile turnaround.
  const left=bone('L foot').getWorldPosition(new Vector3())
  const right=bone('R foot').getWorldPosition(new Vector3())
  assert.ok(Math.abs(left.z-right.z)<.001&&Math.abs(left.x+right.x)<.001)
})

test('the neutral silhouette keeps the shoulders and sash narrower than the flared trousers',()=>{
  const {bone,frame}=dress({unarmed:true})
  for(let i=0;i<=20;i++)frame(1/60,{action:'studio',t:i/60,windX:0,windZ:0})
  const height=new Box3().setFromObject(bone('helm'),true).max.y
  const caps=new Box3(),sash=new Box3().setFromObject(bone('sash • textile'),true)
  const trousers=new Box3(),p=new Vector3()
  for(const side of ['L','R']){
    trousers.expandByObject(bone(side+' thigh • textile'),true)
    // Measure only the top shoulder cap. Including the flared plates near
    // the elbow would measure the spread of the arms in this pose.
    const cap=bone(side+' upper arm • porcelain')
    const vertices=cap.geometry.attributes.position
    for(let i=0;i<vertices.count;i++){
      if(vertices.getY(i)<-.06)continue
      caps.expandByPoint(p.fromBufferAttribute(vertices,i).applyMatrix4(cap.matrixWorld))
    }
  }
  const width=box=>(box.max.x-box.min.x)/height
  assert.ok(width(caps)>.24&&width(caps)<.285)
  assert.ok(width(sash)>.14&&width(sash)<.18)
  assert.ok(width(trousers)>.29&&width(trousers)<.33)
})

test('the support hand curls during a guard and releases without displacing the prop',()=>{
  const {bone,frame}=dress()
  const hand=bone('L hand'),main=bone('R hand'),knuckle=bone('L hand • middle')
  const start=knuckle.rotation.z
  const palm=bone('R hand • palm')
  for(let i=0;i<=16;i++){
    frame(1/60,{action:'guard',t:i/60})
    assert.ok(palm.position.length()<1e-7)
  }
  const contact=hand.position.clone().sub(main.position).applyQuaternion(main.quaternion.clone().invert())
  assert.ok(Math.hypot(contact.x,contact.y)<.012)
  assert.ok(contact.z<-.1&&contact.z>-.17)
  assert.ok(start>.6&&Math.abs(knuckle.rotation.z)<1e-7)
  for(let i=0;i<=14;i++)frame(1/60,{action:'idle',t:i/60})
  assert.ok(Math.abs(start-knuckle.rotation.z)<1e-6)
})

test('wind moves the braid ends independently and hit stop holds every layer',()=>{
  const {root,bone,frame}=dress()
  const braids=[],scarves=[]
  root.traverse(node=>{
    if(node.name.endsWith(' • plait'))braids.push(node)
    if(node.name==='Reed • frayed scarf')scarves.push(node)
  })
  assert.equal(braids.length,2)
  assert.equal(scarves.length,2)
  const ends=braids.map(node=>{
    const geo=node.children.find(child=>child.isMesh).geometry
    geo.computeBoundingBox()
    const tip=geo.boundingBox.getCenter(new Vector3())
    tip.y=geo.boundingBox.min.y
    return ()=>node.localToWorld(tip.clone())
  })
  const pose={action:'idle',windX:-2.5,windZ:.41}
  for(let i=0;i<32;i++)frame(1/60,pose)
  const before=ends.map(position=>position())
  pose.windX=3.2
  for(let i=0;i<33;i++)frame(1/60,pose)
  const deltas=ends.map((position,i)=>position().x-before[i].x)
  assert.ok(deltas.every(d=>d>.1),'a reversing breeze carries both braids')
  assert.ok(Math.max(...deltas)-Math.min(...deltas)>.02,'the ends have different weights')
  const nodes=[bone('sash'),bone('scabbard'),...braids,...braids.map(node=>node.parent)]
  const transforms=nodes.map(node=>node.matrixWorld.clone())
  const seams=scarves.map(node=>node.geometry.attributes.position.array.slice())
  frame(0,pose)
  nodes.forEach((node,i)=>assert.ok(transforms[i].equals(node.matrixWorld)))
  scarves.forEach((node,i)=>assert.deepEqual(node.geometry.attributes.position.array,seams[i]))
})

test('belt attachments clear the ground throughout a rolling recovery',()=>{
  const {bone,frame}=dress()
  const cords=['front braid R','front braid L'].map(bone)
  const bounds=new Box3()
  for(let i=0;i<=53;i++){
    frame(.01,{action:'roll',duration:.53,t:i*.01})
    for(const cord of cords){
      assert.ok(bounds.setFromObject(cord,true).min.y>-.004,cord.name+' crossed the floor')
    }
  }
})
