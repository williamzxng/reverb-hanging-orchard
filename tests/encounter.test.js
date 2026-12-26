import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Raycaster,Scene,Vector3,Vector4} from 'three'
import {createTempest,stormState} from '../src/tempest.js'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {Duel,moves,STEP,CELL_LOCK} from '../src/duel.js'
import {stageFighters} from '../src/contact.js'
import {createFollow} from '../src/render.js'
import {createFX} from '../src/fx.js'
import {playRecording,recording} from '../src/replay.js'
import {frameDetail,frameSwordArm} from '../src/photo.js'

const clockAir=()=>({
  uniforms:{
    lightning:{value:0},stormRay:{value:new Vector3()},
    impactWave:{value:new Vector4(0,0,-10,0)},clashGlow:{value:new Vector4(0,0,0,0)},
    pressureRing:{value:new Vector4(0,0,0,0)},age:{value:0}
  },
  wind:new Vector3(-.8,.41,0)
})

test('Distant lightning leads one rumble, remains quiet before input, resets and respects settings',()=>{
  const events=[],air=clockAir()
  const sky=createTempest(air,(name,value)=>events.push([name,value]))
  sky.update(-1,1.85,false)
  assert.ok(!sky.bolt.visible)
  const early=stormState(.478)
  assert.ok(early.flash>.98&&early.soundAt>1.4)
  assert.equal(stormState(.478,0).flash,0)
  assert.equal(stormState(.478,1.85,true).flash,0)
  assert.ok(stormState(.478,.5).flash<.31)
  sky.update(.478,1.85,false)
  assert.ok(sky.bolt.visible)
  for(let i=0;i<8;i++)sky.update(early.soundAt,1.85,false)
  assert.equal(events.length,1)
  assert.equal(events[0][0],'thunder')
  assert.ok(Math.abs(events[0][1].pan)<=1)
  sky.reset()
  assert.equal(air.uniforms.lightning.value,0)
  for(let i=0;i<11*30;i++)sky.update(i/30,0,false)
  assert.equal(events.length,1)
  for(let i=0;i<58*30;i++){
    sky.update(i/30,1.85,true)
    assert.equal(sky.bolt.visible,false)
  }
  assert.equal(events.length,8)
})

function approach(){
  const events=[],g=new Duel((name,detail)=>events.push([name,detail]))
  g.input('move')
  const until=(check,controls={})=>{
    for(let i=0;i<800;i++){
      if(check())return
      g.step(STEP,controls)
    }
    throw Error('No expected state before timeout')
  }
  until(()=>g.b.action==='leap',{forward:1})
  return {g,until,events}
}

test('The idle approach leaves time for one complete rise and each mechanical cue',()=>{
  const events=[],g=new Duel(name=>events.push(name))
  assert.ok(g.distance>22.5&&g.distance<22.9)
  for(let i=0;i<720;i++)g.step(STEP)
  assert.equal(g.wakeTime,-1)
  g.input('move')
  for(let i=0;i<120;i++)g.step(STEP)
  assert.equal(g.wakeTime,-1,'Commanding Reed at the gate must not wake the King')
  for(let i=0;i<110;i++)g.step(STEP,{forward:1})
  assert.ok(g.p.speed<2)
  assert.equal(g.wakeTime,-1)
  for(let i=0;i<484;i++)g.step(STEP,{forward:1})
  const cues=events.filter(n=>['ignition','heave','vent','awake','windup'].includes(n))
  assert.deepEqual(cues,['ignition','heave','awake','vent','windup'])
  assert.ok(g.wakeTime-g.b.t>2.6)
  g.reset()
  assert.equal(g.wakeTime,-1)
})

test('Releasing guard cannot cancel a repair, spend two cells or start a free block',()=>{
  const {g,until}=approach()
  until(()=>g.p.hp<60&&g.p.action==='idle')
  const prev=g.p.hp
  g.input('repair');g.step(STEP)
  g.input('repair');g.step(STEP)
  g.input('attack');g.step(STEP,{guard:true})
  assert.equal(g.repairs,2)
  assert.equal(g.p.hp,prev+38)
  assert.equal(g.p.action,'repair')
  assert.ok(!g.canBlock())
  until(()=>g.p.action!=='repair')
  assert.equal(g.p.action,'idle')
  assert.equal(g.repairs,2)
})

for(const [back,wait] of [[26,0],[0,84]])test('A committed counter connects '+(wait?'even if its hit falls just outside the window':'after backing away from the opening leap'),()=>{
  const {g,events,until}=approach()
  until(()=>moves.leap.contact*g.b.duration-g.b.t<=.1+back*STEP)
  for(let i=0;i<back;i++)g.step(STEP,{forward:-1})
  g.input('parry')
  until(()=>g.parries===1)
  if(back)assert.ok(g.distance>3.4)
  until(()=>g.hitstop<=0)
  for(let i=0;i<wait;i++)g.step(STEP)
  assert.ok(g.time<g.perfectUntil)
  g.input('attack')
  until(()=>g.p.action==='attack'&&g.p.hit)
  assert.ok(events.some(([name,detail])=>name==='critical'&&detail==='counter'))
})

test('An off-axis run keeps the target framed before engaging, including a long lateral stop',()=>{
  const g=new Duel(),r=createReed(),k=createKing(),pose=stageFighters(r,k)
  for(const aspect of [16/10,16/9,9/19]){
    g.reset()
    const c=new PerspectiveCamera(52,aspect,.115,910),follow=createFollow(c)
    follow.update(g,0,true);g.input('move')
    const marker=new Vector3()
    for(let i=0;i<340;i++){
      const controls={side:i<180?-1:0}
      const dt=g.step(STEP,controls)+g.step(STEP,controls)
      pose(g,dt);follow.update(g,dt);c.updateMatrixWorld()
      for(const node of [k.eye,k.leftHand,k.rightHand,r.root]){
        node.getWorldPosition(marker).project(c)
        assert.ok(Math.abs(marker.x)<.98&&Math.abs(marker.y)<.98,node.name+' at '+i+' / '+aspect)
      }
    }
    assert.ok(!g.engaged)
  }
})

test('A planted guard and overhead cut keep the support hand seated along the handle',()=>{
  for(const action of ['guard','attack']){
    const r=createReed(),left=r.root.getObjectByName('Reed • L hand')
    const v=new Vector3(),hand=new Vector3()
    for(let i=0;i<=48;i++){
      const time=i/120
      r.update(STEP,{action,phase:2,t:time,time,duration:.55,threat:'leap'})
      if(i<16||i>43)continue
      r.hilt.parent.localToWorld(v.set(0,0,-.132))
      left.getWorldPosition(hand)
      assert.ok(hand.distanceTo(v)<.014,action+' / '+i+' gap '+hand.distanceTo(v))
    }
  }
})

test('The grip close-up sees the handle on every parry, including the final hook',()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const d=new Duel(),tick=playRecording(d)
  const hand=reed.hilt.parent,ray=new Raycaster(),bodies=[]
  const roots=[reed.root,king.root]
  for(const root of roots)root.traverse(o=>{
    if(o.isMesh&&!o.material.transparent&&!o.material.isShaderMaterial)bodies.push(o)
  })
  let photos=0
  for(let f=0;f<=recording.finalFrame;f++){
    const dt=d.step(STEP,tick())+d.step(STEP,tick())
    stage(d,dt)
    if(d.parries===photos)continue
    const centre=hand.getWorldPosition(new Vector3())
    const axis=hand.getWorldDirection(new Vector3())
    const view=frameDetail(roots,centre,d.p.yaw-1.26,.168,.672,.093,axis)
    const camera=new Vector3().setFromSphericalCoords(.672,Math.PI/2-view.elevation,view.azimuth).add(centre)
    ray.set(camera,centre.clone().sub(camera).normalize())
    const nearest=ray.intersectObjects(bodies,false)[0]
    assert.ok(nearest&&nearest.distance>.55,'Grip obscured at frame '+f)
    photos++
  }
  assert.equal(photos,recording.parries)
})

test('The sword arm camera holds both ends of the blade and sees the right wrist during close exchanges',()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const d=new Duel(),tick=playRecording(d)
  const joints=['R upper arm','R forearm','R hand','helm'].map(n=>reed.root.getObjectByName('Reed • '+n))
  const frames=new Set([0,160,361,374,394,414,425,502,603,664,685,838,906,1061,1091,1125,1389,1491,1549,1706,1796,1845])
  const blocking=[],ray=new Raycaster()
  king.root.traverse(o=>{
    if(o.isMesh&&!o.material.transparent&&!o.material.isShaderMaterial&&!o.userData.deformed)blocking.push(o)
  })
  for(let i=0;i<=1604;i++){
    stage(d,d.step(STEP,tick())+d.step(STEP,tick()))
    if(!frames.has(i))continue
    for(const aspect of [16/9,393/852]){
      const v=frameSwordArm(reed,king,d.p.yaw,aspect)
      const camera=new PerspectiveCamera(v.fov,aspect,.04,120)
      camera.position.setFromSphericalCoords(v.radius,Math.PI/2-v.elevation,v.azimuth).add(v.centre)
      camera.lookAt(v.centre)
      camera.updateMatrixWorld()
      for(const joint of [...joints,reed.tip,reed.hilt]){
        const position=joint.getWorldPosition(new Vector3())
        if(joint===joints[2]||joint===joints[1]){
          ray.set(camera.position,position.clone().sub(camera.position).normalize())
          ray.far=camera.position.distanceTo(position)-.12
          assert.equal(ray.intersectObjects(blocking,false).length,0,'Occlusion at '+i)
        }
        position.project(camera)
        assert.ok(Math.abs(position.x)<.94&&position.y<.93&&position.y>-.78,'Cropped '+joint.name+' at '+i)
      }
    }
  }
})

test('Overdrive waits out the exposed state and lets the King escape the extra swing',()=>{
  const events=[],d=new Duel((name)=>events.push(name)),tick=playRecording(d)
  let phase=false,opening=0,maximum=0,lastHealth
  for(let i=0;i<recording.finalFrame*2;i++){
    d.step(STEP,tick())
    if(!d.phase)continue
    if(!phase){
      assert.equal(d.b.action,'stagger')
      phase=true
    }
    if(d.b.action==='rebound'){
      if(!opening){opening=d.distance;lastHealth=d.b.hp}
      maximum=Math.max(maximum,d.b.y)
      assert.equal(d.b.hp,lastHealth)
    }
    if(events.at(-1)==='brake')break
  }
  assert.ok(maximum>.64&&opening>0&&d.distance-opening>1.8)
  const response=events.slice(events.indexOf('pushOff')).filter(s=>['pushOff','brake','cut','hurt','hit'].includes(s))
  assert.deepEqual(response,['pushOff','cut','brake'])
  d.reset()
  assert.equal(d.withdraw,false)
  assert.equal(d.phase,0)
})

test('Preloading the escape at the fig roots does not shove Reed through the boundary',()=>{
  const d=new Duel()
  d.input('move')
  d.engaged=true
  d.wakeTime=3
  Object.assign(d.p,{x:7.1058125,z:7,yaw:-Math.PI/2})
  Object.assign(d.b,{x:5.3458125,z:7,yaw:Math.PI/2,hp:51})
  d.deal(2,1)
  let airborne=false
  for(let i=0;i<80;i++){
    const {x,z}=d.p
    d.step(STEP,{side:1})
    airborne ||= d.b.y>.6
    assert.ok(Math.hypot(d.p.x-x,d.p.z-z)<.13)
  }
  assert.ok(airborne)
  assert.equal(d.b.y,0)
})

test('the cell flare rises with the glove and cannot relight the last strike',()=>{
  const scene=new Scene(),r=createReed(),k=createKing(),pose=stageFighters(r,k),air=clockAir()
  const fx=createFX(scene,r,k,air),events=[]
  const d=new Duel(name=>events.push(name)),input=playRecording(d,'repair')
  const palm=r.root.getObjectByName('Reed • L hand')
  const sparks=scene.getObjectByName('Hot metal and water').geometry
  const {shape,origin}=sparks.attributes
  let start=Infinity,top=-Infinity,count=0
  for(let i=0;i<=450;i++){
    pose(d,d.step(STEP,input())+d.step(STEP,input()))
    if(events.includes('cell'))fx.event('cell')
    events.length=0
    fx.update(1/60,d.time,d)
    if(d.p.action!=='repair'||d.p.t<CELL_LOCK||d.p.t>=CELL_LOCK+.17)continue
    const hand=palm.getWorldPosition(new Vector3())
    let seen=false
    for(let j=0;j<sparks.instanceCount;j++)if(shape.getZ(j)===1){
      const flash=new Vector3().fromBufferAttribute(origin,j)
      assert.ok(hand.distanceTo(flash)<.001)
      top=Math.max(top,flash.y)
      start=Math.min(start,flash.y)
      seen=true
    }
    assert.ok(seen)
    assert.equal(air.uniforms.clashGlow.value.w,0)
    count++
  }
  assert.ok(count>=9&&top-start>.12)
})

test('FX follow both hands through a real replay, fade out of hit stop, and clear on restart',()=>{
  const scene=new Scene(),r=createReed(),k=createKing(),pose=stageFighters(r,k),air=clockAir()
  const fx=createFX(scene,r,k,air),events=[]
  const g=new Duel((name,detail)=>events.push([name,detail])),input=playRecording(g)
  const arcs=scene.children.find(m=>m.name.includes('cutting arcs'))
  const bands=new Set()
  let catches=0
  for(let frame=0;frame<=recording.finalFrame+30;frame++){
    const dt=g.step(STEP,input())+g.step(STEP,input())
    air.uniforms.age.value=g.time
    pose(g,dt)
    for(const event of events)fx.event(...event)
    fx.update(1/60,g.time,g)
    if(events.some(([name])=>name==='deflect')){
      assert.ok(air.uniforms.pressureRing.value.w>0)
      assert.ok(air.uniforms.clashGlow.value.w>1)
      catches++
    }
    events.length=0
    if(!arcs.visible)continue
    const {attributes,index,drawRange}=arcs.geometry
    assert.ok(drawRange.count<=index.count)
    for(let i=0;i<drawRange.count;i+=3){
      const n=index.array[i]
      assert.ok(Number.isFinite(attributes.position.getX(n)))
      bands.add(attributes.weight.getX(n)>1.5?'boss':'player')
    }
  }
  assert.equal(catches,recording.parries)
  assert.deepEqual([...bands].sort(),['boss','player'])
  assert.equal(air.uniforms.pressureRing.value.w,0)
  fx.reset()
  assert.equal(arcs.visible,false)
  assert.equal(air.uniforms.clashGlow.value.w,0)
  assert.equal(air.uniforms.impactWave.value.w,0)
})
