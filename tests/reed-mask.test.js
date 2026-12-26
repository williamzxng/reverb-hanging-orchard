import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Raycaster,Vector3} from 'three'
import {createReed} from '../src/reed.js'
import {edgeY,edgeZ} from '../src/edge-contact.js'

function studio(){
  const actor=createReed()
  actor.update(.1,{action:'studio',t:.1,time:.1})
  actor.root.updateMatrixWorld(true)
  return {...actor,bone:name=>actor.root.getObjectByName('Reed • '+name)}
}

function vertices(node,visit){
  const p=new Vector3()
  node.traverse(m=>{
    if(!m.isMesh)return
    const {position}=m.geometry.attributes
    for(let j=0;j<position.count;j++)visit(p.fromBufferAttribute(position,j),m,j)
  })
}

test('the helmet has one swept lower vane and a clear visor from either side',()=>{
  const {bone}=studio(),head=bone('helm'),visor=bone('visor light')
  const box=new Box3()
  let center=0,outer=0
  vertices(head,p=>{
    p.multiply(head.scale)
    box.expandByPoint(p)
    if(p.y<0){
      if(Math.abs(p.x)<.004)center=Math.max(center,-p.z)
      else if(Math.abs(p.x)>.01)outer=Math.max(outer,-p.z)
    }
  })
  const size=box.getSize(new Vector3())
  assert.ok(size.x>.178&&size.x<.19&&size.y>.25&&size.y<.26)
  assert.ok(center>.20&&center>outer+.02,'The two old fin roots projected beyond the centre')
  // Projecting crest should leave a readable ledge above the lens.
  const glass=new Box3()
  vertices(visor,p=>glass.expandByPoint(p))
  const recess=(box.max.z/head.scale.z-glass.max.z)*head.scale.z
  assert.ok(recess>.024&&recess<.033,'visor overhang: '+recess)
  assert.equal(visor.parent,head)
  assert.ok(visor.material.isMeshBasicMaterial)
  // Trace back to each illuminated panel through the finished face. Check
  // its own side and the front rather than seeing through the far temple.
  const ray=new Raycaster(),lens=visor.geometry
  const pos=lens.attributes.position
  for(let i=0;i<lens.index.count;i+=3){
    const mid=new Vector3()
    for(let j=0;j<3;j++)mid.add(new Vector3().fromBufferAttribute(pos,lens.index.getX(i+j)))
    const side=Math.sign(mid.x)
    mid.multiplyScalar(1/3).applyMatrix4(visor.matrixWorld)
    for(const a of [0,Math.PI/4,Math.PI/2]){
      const out=new Vector3(side*Math.sin(a),0,Math.cos(a)).transformDirection(head.matrixWorld)
      ray.set(mid.clone().add(out),out.negate())
      assert.equal(ray.intersectObject(head,true)[0]?.object.name,visor.name)
    }
  }
})

test('bright bevel and dark groove follow the same curve as the contact samples',()=>{
  const {bone,tip,hilt}=studio()
  const blade=bone('blade')
  assert.equal(blade.parent,hilt.parent)
  assert.ok(tip.position.distanceTo(new Vector3(0,edgeY(1),edgeZ(1)))<1e-6)
  const profile=Array.from({length:29},()=>({min:Infinity,max:-Infinity,dark:Infinity,light:0}))
  vertices(blade,({y,z},m,j)=>{
    const t=Math.round((z+blade.position.z-edgeZ(0))/(edgeZ(1)-edgeZ(0))*28)
    assert.ok(Math.abs(z+blade.position.z-edgeZ(t/28))<1e-6)
    const section=profile[t],value=m.geometry.attributes.color.getY(j)
    section.min=Math.min(section.min,y)
    section.max=Math.max(section.max,y)
    section.light=Math.max(section.light,value)
    section.dark=Math.min(section.dark,value)
  })
  for(const [t,s] of profile.entries()){
    assert.ok(s.min<=edgeY(t/28)+1e-6&&s.max>=edgeY(t/28)-1e-6)
    assert.ok(s.light>.65&&s.dark<.16)
  }
})

test('the four right pads meet the grip then open without displacing the prop',()=>{
  const {bone,root,tip}=studio()
  const hand=bone('R hand'),fingers=bone('R hand • middle')
  const initial=tip.getWorldPosition(new Vector3())
  for(const strength of [1,0]){
    hand.userData.closure(strength,1/60,true)
    root.updateMatrixWorld(true)
    const inv=hand.matrixWorld.clone().invert()
    const gaps=Array(4).fill(Infinity)
    vertices(fingers,(p,m)=>{
      p.applyMatrix4(m.matrixWorld).applyMatrix4(inv)
      const i=Math.max(0,Math.min(3,Math.round(1.5-p.z/.022)))
      gaps[i]=Math.min(gaps[i],Math.hypot(p.x,p.y))
    })
    for(const r of gaps)assert.ok(strength?r>.017&&r<.020:r>.024&&Number.isFinite(r))
    assert.ok(initial.distanceTo(tip.getWorldPosition(new Vector3()))<1e-6)
  }
})
