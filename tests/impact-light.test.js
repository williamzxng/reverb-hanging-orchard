import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector2,Vector4} from 'three'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {stageFighters} from '../src/contact.js'
import {createFX} from '../src/fx.js'
import {Duel} from '../src/duel.js'

test('a received blow lights nearby plates without making the whole rig glow',()=>{
  const scene=new Scene(),reed=createReed(),king=createKing(),pose=stageFighters(reed,king)
  const d=new Duel(),air={wind:new Vector2(-1,.28),uniforms:{
    age:{value:0},pressureRing:{value:new Vector4()},clashGlow:{value:new Vector4()},impactWave:{value:new Vector4()}
  }}
  const fx=createFX(scene,reed,king,air),lamp=scene.getObjectByName('Reflected flash')
  pose(d,0)
  const colors=new Map()
  reed.root.traverse(node=>{
    const mat=node.material
    if(mat?.emissive)colors.set(mat,mat.emissive.clone())
  })
  assert.ok(colors.size>=3)
  d.p.flash=1
  pose(d,1/60)
  for(const [m,color] of colors)assert.ok(m.emissive.equals(color))
  function impact(reduced){
    fx.reset()
    fx.reduce(reduced)
    fx.event('hurt')
    fx.update(1/60,1/60,d)
    assert.ok(lamp.position.distanceTo(reed.root.position)<1.65)
    assert.ok(lamp.intensity>0)
    return lamp.intensity
  }
  const full=impact(false)
  assert.ok(impact(true)<.45*full)
  for(let i=0;i<45;i++)fx.update(1/60,(i+2)/60,d)
  assert.equal(lamp.intensity,0)
})

test('the victory spin stays dark and only sheathing lights the hilt',()=>{
  const scene=new Scene(),reed=createReed(),king=createKing(),d=new Duel()
  const fx=createFX(scene,reed,king,{wind:new Vector2(-1,.28),uniforms:{
    age:{value:0},pressureRing:{value:new Vector4()},clashGlow:{value:new Vector4()},impactWave:{value:new Vector4()}
  }})
  const lamp=scene.getObjectByName('Reflected flash')
  stageFighters(reed,king)(d,0)
  fx.event('flick')
  fx.update(1/60,1/60,d)
  assert.equal(lamp.intensity,0)
  fx.event('sheathe')
  fx.update(1/60,2/60,d)
  assert.ok(lamp.intensity>0)
})
