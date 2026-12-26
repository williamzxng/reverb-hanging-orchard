import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Raycaster, Vector3 } from 'three'
import { Duel, STEP, moves } from '../src/duel.js'
import { createReed } from '../src/reed.js'
import { createKing } from '../src/king.js'
import { stageFighters } from '../src/contact.js'
import { createFollow } from '../src/render.js'
import { makeOptics } from '../src/optics.js'
import { groundHeight } from '../src/grade.js'

// Enter along the track, cut left as the King wakes and pass under
// a shoulder. Reversals used to put the player outside a phone screen.
function crossUnder(aspect){
  const camera=new PerspectiveCamera(52,aspect,.14,370)
  const g=new Duel(),follow=createFollow(camera)
  g.input('move')
  follow.update(g,0,true)
  function step(i,rollA,rollB,reverse=Infinity){
    if(i===rollA||i===rollB)g.input('roll')
    const input={forward:i>=reverse?-1:1,side:i>=reverse?1:i>=179?-1:0}
    const dt=g.step(STEP,input)+g.step(STEP,input)
    follow.update(g,1/60)
    camera.updateMatrixWorld()
    return dt
  }
  return {camera,g,step}
}

test('a narrow viewport keeps the player visible during a double roll and reversal',()=>{
  const {camera,g,step}=crossUnder(393/852)
  const point=new Vector3()
  let jumps=0,max=0
  for(let i=0;i<430;i++){
    step(i,303,332,362)
    if(g.b.y>.5)jumps++
    const {x,y,z}=g.p
    point.set(x,groundHeight(x,z)+y+1.45,z).project(camera)
    max=Math.max(max,Math.abs(point.x))
  }
  assert.ok(jumps>20&&max<.85,`Max offset ${max}`)
})

test('the warning is visible through the follow-up after rolling around the left side',()=>{
  const {camera,g,step}=crossUnder(16/9)
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const optics=makeOptics()
  optics.bind(king.eye)
  const hull=[],ray=new Raycaster(),world=new Vector3(),dir=new Vector3()
  for(const root of [reed.root,king.root])root.traverse(m=>{
    if(m.isMesh&&!m.material.transparent&&!m.material.isShaderMaterial&&!m.userData.deformed)hull.push(m)
  })
  let frames=0,visible=0
  for(let i=0;i<=492;i++){
    pose(g,step(i,341,448))
    const b=g.b
    if(b.action!=='sweep'||b.hit)continue
    const lead=moves.sweep.contact*b.duration-b.t
    if(lead<.12||lead>.29)continue
    frames++
    reed.root.updateMatrixWorld(true)
    king.root.updateMatrixWorld(true)
    optics.update(camera)
    if(optics.uniforms.lensEnergy.value<.5)continue
    for(const sensor of king.eye.userData.sensors){
      world.copy(sensor).applyMatrix4(king.eye.parent.matrixWorld)
      ray.set(camera.position,dir.subVectors(world,camera.position).normalize())
      ray.far=camera.position.distanceTo(world)-.085
      if(ray.intersectObjects(hull,false).length===0){visible++;break}
    }
  }
  assert.ok(frames>=8&&visible>=frames*.8,`Iris visible on ${visible}/${frames} frames`)
})

test('a straight dodge under the opening leap clears the landing claw without a whip pan',()=>{
  const camera=new PerspectiveCamera(52,16/9,.14,370),g=new Duel(),follow=createFollow(camera)
  const reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const head=reed.root.getObjectByName('Reed • helm')
  const hull=[],pt=new Vector3(),beam=new Vector3(),ray=new Raycaster()
  king.root.traverse(m=>{
    if(m.isMesh&&!m.material.transparent&&!m.material.isShaderMaterial&&!m.userData.deformed)hull.push(m)
  })
  g.input('move')
  follow.update(g,0,true)
  const walk={forward:1},last=camera.quaternion.clone()
  let yawRate=0
  for(let i=0;i<384;i++){
    if(i===341)g.input('roll')
    const dt=g.step(STEP,walk)+g.step(STEP,walk)
    pose(g,dt)
    follow.update(g,1/60)
    camera.updateMatrixWorld()
    yawRate=Math.max(yawRate,camera.quaternion.angleTo(last)*60)
    last.copy(camera.quaternion)
    if(i<341||g.p.action!=='roll')continue
    head.localToWorld(pt.set(0,.082,0))
    king.root.updateMatrixWorld(true)
    ray.set(camera.position,beam.subVectors(pt,camera.position).normalize())
    ray.far=pt.distanceTo(camera.position)-.14
    assert.ok(!ray.intersectObjects(hull,false)[0],'Hidden by the landing hand at '+i)
  }
  assert.equal(g.p.hp,100)
  assert.ok(yawRate<3.25,'Pan speed '+yawRate+' rad/s')
})
