import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera,Vector3 } from 'three'
import { createKing } from '../src/king.js'
import { makeOptics } from '../src/optics.js'
import { KING_SCALE } from '../src/duel.js'

function scene(){
  const king=createKing(),o=makeOptics(),camera=new PerspectiveCamera(51,16/9,.115,910)
  king.root.scale.setScalar(KING_SCALE)
  o.bind(king.eye)
  function view(distance,off=false){
    const target=king.eye.getWorldPosition(new Vector3()),dir=king.eye.getWorldDirection(new Vector3())
    camera.position.copy(target).addScaledVector(dir,distance)
    camera.lookAt(off?target.clone().add(new Vector3(24,0,0)):target)
    camera.updateMatrixWorld()
    o.update(camera)
    return o.uniforms.lensEnergy.value
  }
  return {o,view,king}
}

test('active lenses follow the rotating gimbal and project separately',()=>{
  const {o,view,king}=scene()
  for(const angle of [0,1.7,3.15,-2.8]){
    king.root.rotation.y=angle
    assert.ok(view(5)>.4)
    const [a,b,c]=o.uniforms.apertures.value
    assert.ok(a.y>b.y&&a.y>c.y&&b.x>c.x)
    for(const q of [a,b,c]){
      assert.ok(Math.abs(q.z-5)<.01)
      assert.ok(Math.abs(q.x-.5)<.03&&Math.abs(q.y-.5)<.03)
    }
    assert.ok(Math.abs((a.x+b.x+c.x)/3-.5)<.0001)
    assert.ok(Math.abs((a.y+b.y+c.y)/3-.5)<.0001)
    const radius=a.w
    view(10)
    assert.ok(Math.abs(a.w*2-radius)<.0001)
  }
})

test('off-axis and off-screen glare vanish while the light on the armour stays on',()=>{
  const {o,view}=scene()
  const power=view(6)
  assert.ok(power>.4)
  assert.ok(view(30)<power)
  assert.equal(view(-5),0)
  assert.ok(o.lamp.value.w>0)
  assert.equal(view(4,true),0)
  assert.equal(view(.12),0)
})

test('shutdown removes the optical streak and its reflection source together',()=>{
  const {o,view,king}=scene()
  assert.ok(view(6)>0)
  king.update(1/60,{action:'dead',time:2.2,t:2.2,duration:2.2})
  assert.equal(view(6),0)
  assert.equal(o.lamp.value.w,0)
})
