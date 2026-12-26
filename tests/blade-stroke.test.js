import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene,Vector2,Vector3} from 'three'
import {Duel,STEP} from '../src/duel.js'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {stageFighters} from '../src/contact.js'
import {actionRibbons} from '../src/ribbons.js'
import {armorProbe} from '../scripts/armor-probe.mjs'
import {playRecording} from '../src/replay.js'
import {createFollow} from '../src/render.js'

// Read the actual displaced spray strip. Looking at the bind and the arc
// separately won't catch a spline reversal or a stroke missing at low FPS.
function seam(mesh){
  if(!mesh.visible)return []
  const {attributes:{position,weight},index,drawRange}=mesh.geometry
  const path=[]
  const n=index.array[drawRange.count-1]+1
  for(let i=0;i<n;i+=2){
    if(weight.getX(i)>=0)continue
    path.push(new Vector3().fromBufferAttribute(position,i))
  }
  return path
}
function assertContinuous(path){
  const chord=path.at(-1).clone().sub(path[0])
  const diff=new Vector3(),prev=new Vector3()
  for(let i=1;i<path.length;i++){
    diff.subVectors(path[i],path[i-1])
    assert.ok(diff.dot(chord)>0,'leading edge doubled back')
    if(i>1)assert.ok(diff.angleTo(prev)<.113,'abrupt corner in the rain trail')
    prev.copy(diff)
  }
}
test('a continuous cut follows the real edge through impact at 24 to 120 frames per second',()=>{
  const king=createKing(),reed=createReed()
  for(const fps of [24,30,40,60,120]){
    const scene=new Scene(),pose=stageFighters(reed,king),arc=actionRibbons(scene,reed,king)
    let contact=false
    const d=new Duel((name,detail)=>{if(name==='critical'&&detail==='charged')contact=true}),cmd=playRecording(d)
    const kinds=new Set()
    for(let frame=0;frame<fps*19;frame++){
      let dt=0
      for(let j=0;j<120/fps;j++)dt+=d.step(STEP,cmd())
      pose(d,dt)
      arc.update(1/fps,d.time,d,false)
      const path=seam(scene.children[0]),p=d.p
      if(p.action==='release'&&contact){
        assert.ok(path.length>0,'missing full draw at '+fps+' Hz')
        assert.ok(path[0].distanceTo(reed.tip.getWorldPosition(new Vector3()))<.001)
        assert.ok(path[0].y-path.at(-1).y>.35,'full draw must rise from below the guard')
        kinds.add('release')
        contact=false
      }
      if(p.action==='charge'&&p.t>.25)assert.equal(path.length,0)
      if(p.action==='release'&&p.t>.84*p.duration)
        assert.equal(path.length,0,'the held finish should have a single edge at '+fps+' Hz')
      if(!path.length)continue
      if(p.action==='attack')kinds.add(p.y>.12?'air':p.phase)
      assertContinuous(path)
    }
    assert.deepEqual(kinds,new Set(['release','air',0,1,2]),fps+' Hz missed a swing')
    arc.reset()
    assert.equal(scene.children[0].geometry.drawRange.count,0)
  }
})

test('the chase camera sees a single bowed arc on catches, the return and the heavy swing',()=>{
  // A path can curve in 3D but still read as a ruler-straight line in play.
  // Measure its signed bow from the actual camera across the impact freeze.
  const scene=new Scene(),d=new Duel(),cmd=playRecording(d)
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const camera=new PerspectiveCamera(52,16/9,.115,910),follow=createFollow(camera)
  const arc=actionRibbons(scene,reed,king)
  const checks=new Map([[423,'caught return'],[679,'draw'],[837,'air'],[877,'opener'],[1091,'return']])
  follow.update(d,0,true)
  for(let f=0;f<=1091;f++){
    const dt=d.step(STEP,cmd())+d.step(STEP,cmd())
    stage(d,dt)
    follow.update(d,1/60)
    arc.update(1/60,d.time,d,false)
    if(!checks.has(f))continue
    camera.updateMatrixWorld()
    const path=seam(scene.children[0]).map(v=>{
      const {x,y}=v.project(camera)
      return new Vector2(x*960,y*540)
    })
    const name=checks.get(f)
    assert.ok(path.length>2,name+' is missing')
    const chord=path.at(-1).clone().sub(path[0])
    const offsets=path.slice(1,-1).map(v=>v.sub(path[0]).cross(chord)/chord.lengthSq())
    const bow=offsets[Math.floor(offsets.length/2)]
    assert.ok(chord.length()>175&&Math.abs(bow)>.128,name+' flattened')
    assert.ok(offsets.every(t=>t*bow>0),name+' doubled back through the chord')
  }
})

test('a missed return follows the tip until the end of the outward stroke',()=>{
  const scene=new Scene(),d=new Duel(),reed=createReed(),king=createKing()
  const stage=stageFighters(reed,king),arc=actionRibbons(scene,reed,king)
  let finish=false
  for(let f=0;f<=257;f++){
    if(f===18)d.input('move')
    if(f===210||f===234)d.input('press')
    if(f===214||f===239)d.input('release')
    const input={forward:f>=18&&f<169?1:0}
    const dt=d.step(STEP,input)+d.step(STEP,input)
    stage(d,dt)
    arc.update(1/60,d.time,d,false)
    const p=d.p,u=p.t/p.duration
    if(p.action!=='attack'||p.phase!==1||u<.4||u>.63)continue
    const path=seam(scene.children[0])
    assert.ok(path.length&&path[0].distanceTo(reed.tip.getWorldPosition(new Vector3()))<.002)
    if(u>.61)finish=true
  }
  assert.ok(finish)
})

test('a long second strike follows the leading shin as the other foot leaves the deck',()=>{
  const king=createKing(),reed=createReed(),pose=stageFighters(reed,king)
  const probe=armorProbe(reed,king)
  let struck=false
  const d=new Duel(name=>{if(name==='hit'||name==='critical')struck=true})
  Object.assign(d.b,{x:0,z:0,yaw:0})
  Object.assign(d.p,{x:0,z:3.34,yaw:Math.PI,combat:1})
  Object.assign(d,{engaged:true,wakeTime:4,pattern:1,patience:3,distance:3.34,lastAttack:0})
  d.input('move')
  d.bossMove('leap')
  for(let i=0;i<80;i++){
    if(i===49)d.input('attack')
    d.step(STEP,{})
    if(i%2)continue
    pose(d,2*STEP)
    if(struck)break
  }
  assert.ok(struck&&d.p.phase===1&&d.b.y>0&&d.distance>2.7,'must reach the far airborne return')
  reed.hilt.parent.updateWorldMatrix(true,false)
  const blade=Array.from({length:29},(_,i)=>{
    const t=i/28
    return new Vector3(0,.118*t*t,.113+.998*t).applyMatrix4(reed.hilt.parent.matrixWorld)
  })
  probe.refresh()
  const {dist}=probe.nearest(blade)
  assert.ok(dist<=3,'blade missed by '+dist+' mm')
})
