import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, PerspectiveCamera, Raycaster, Vector3 } from 'three'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {stageFighters} from '../src/contact.js'
import {createFollow} from '../src/render.js'
import {playRecording,recording} from '../src/replay.js'
import {Duel,STEP,moves,VAULT_HEIGHT,CELL_LOCK,REPAIR_SECONDS} from '../src/duel.js'
import {edgeY,edgeZ} from '../src/edge-contact.js'

test('a repair after taking the pounce latches once while the free hand is busy',()=>{
  const events=[]
  const d=new Duel(name=>{if(name==='cell'||name==='repair')events.push([name,d.p.t,d.p.hp])})
  const tick=playRecording(d,'repair')
  for(let i=0;i<2*464;i++){
    d.step(STEP,tick())
    if(i===2*398)assert.equal(d.p.hp,68)
    if(i===2*426)assert.equal(d.p.action,'repair')
  }
  assert.equal(d.p.action,'idle')
  assert.equal(d.repairs,2)
  assert.deepEqual(events.map(([name])=>name),['repair','cell'])
  assert.equal(events[0][2],100)
  assert.ok(events[1][1]>=CELL_LOCK&&events[1][1]<CELL_LOCK+STEP)
  assert.ok(events[1][1]<REPAIR_SECONDS)
})

test('no delayed cell sound after the repair is interrupted by the opening hit',()=>{
  const events=[]
  const d=new Duel(n=>events.push(n)),tick=playRecording(d,'fall')
  d.p.hp=56
  for(let i=0;i<2*430;i++){
    if(i===2*360)d.input('repair')
    d.step(STEP,tick())
  }
  assert.ok(events.includes('repair')&&events.includes('hurt'))
  assert.ok(!events.includes('cell'))
})

test('taking control discards buffered replay actions without cancelling the current cut',()=>{
  for(const frame of [406,944,1104,1535,1751]){
    const events=[],g=new Duel(name=>events.push(name)),tick=playRecording(g)
    for(let t=0;t<frame*2;t++)g.step(STEP,tick())
    assert.ok(g.attackAt>=g.time)
    assert.equal(g.p.action,'attack')
    g.clearQueue()
    g.input('move')
    assert.equal(g.p.action,'attack')
    events.length=0
    for(let t=0;t<20;t++)g.step(STEP,{side:1})
    assert.ok(!events.includes('draw'))
    assert.equal(g.p.action,'idle')
  }
})

test('a roll under the second leap clears the landing without a one-tick shove',()=>{
  const g=new Duel(),tick=playRecording(g)
  for(let t=0;t<1255*2;t++)g.step(STEP,tick())
  g.clearQueue()
  for(let t=0;t<8;t++)g.step(STEP,{forward:-1})
  g.input('roll')
  let height=0
  for(let t=0;t<112;t++){
    const {x,z}=g.p
    g.step(STEP,{forward:1})
    height=Math.max(height,g.b.y)
    assert.ok(Math.hypot(g.p.x-x,g.p.z-z)<.18)
  }
  assert.ok(height>VAULT_HEIGHT-.02)
  assert.equal(g.b.y,0)
})

for(const hz of [30,60,120])test(`the replay uses live hits and keeps the action framed at ${hz} Hz`,()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const camera=new PerspectiveCamera(52,1.6,.14,370),follow=createFollow(camera)
  const events=[],d=new Duel((name,detail)=>events.push([name,detail]))
  const command=playRecording(d)
  follow.update(d,0,true)
  let apex=0,bottom=0,overflow=0
  const projected=new Vector3()
  const nodes=[king.eye,king.leftHand,king.rightHand,reed.root.getObjectByName('Reed • helm'),
    reed.root.getObjectByName('Reed • R foot'),reed.root.getObjectByName('Reed • L foot')]
  // The markers sit on the knuckles. An open hand can still clip the
  // top of the frame even when the marker is well inside it.
  const tips=[],matrix=new Matrix4()
  for(const hand of [king.leftHand,king.rightHand])hand.parent.traverse(part=>{
    if(part.isMesh&&part.parent.name==='Tip')tips.push(part)
  })
  assert.equal(tips.length,8)
  const hull=[],ray=new Raycaster()
  king.root.traverse(m=>{
    if(m.isMesh&&!m.material.transparent&&!m.material.isShaderMaterial)hull.push(m)
  })
  let fingerTop=0,guards=0
  let minRadius=Infinity,maxRadius=0,minFov=Infinity,maxFov=0,minPitch=Infinity,maxPitch=-Infinity
  const beam=new Vector3(),head=new Vector3()
  const solid=hull.filter(m=>!m.userData.deformed)
  const piston=king.root.getObjectByName('Right lower ram'),last=piston.quaternion.clone()
  let catches=0
  for(let i=0;i<(recording.finalFrame/60+.15)*hz;i++){
    let advanced=0
    for(let j=0;j<120/hz;j++)advanced+=d.step(STEP,command())
    stage(d,advanced)
    follow.update(d,1/hz)
    camera.updateMatrixWorld()
    for(const node of nodes){
      node.getWorldPosition(projected).project(camera)
      apex=Math.max(apex,projected.y)
      bottom=Math.min(bottom,projected.y)
      overflow=Math.max(overflow,Math.abs(projected.x))
    }
    if(d.distance<3.5){
      // A successful bind used to put Reed's helmet inside a wrist or
      // behind the carapace for the next several frames. Trace to the
      // front surface of the helmet, excluding deformable cable sleeves.
      nodes[3].localToWorld(head.set(0,.082,0))
      king.root.updateMatrixWorld(true)
      ray.set(camera.position,beam.subVectors(head,camera.position).normalize())
      ray.far=head.distanceTo(camera.position)-.14
      const occluder=ray.intersectObjects(solid,false)[0]
      assert.ok(!occluder,`Head masked by ${occluder?.object.parent.name} at frame ${i}`)
    }
    if(d.b.action==='leap'&&d.b.y>.45&&!d.b.hunt){
      // A jump is followed by tilting into the sky. Don't zoom or
      // dolly out in response to the jump itself.
      const radius=Math.hypot(camera.position.x-d.p.x,camera.position.z-d.p.z)
      minRadius=Math.min(minRadius,radius);maxRadius=Math.max(maxRadius,radius)
      minFov=Math.min(minFov,camera.fov);maxFov=Math.max(maxFov,camera.fov)
      minPitch=Math.min(minPitch,camera.rotation.x);maxPitch=Math.max(maxPitch,camera.rotation.x)
    }
    if(d.b.action==='catch'&&advanced>0){
      catches++
      assert.ok(last.angleTo(piston.quaternion)<.57*60/hz,`Catch snapped at frame ${i}`)
    }
    last.copy(piston.quaternion)
    // A foreshortened guard used to vanish behind the incoming fist.
    // Project the lower quarter, then check the actual sight line against
    // solid meshes on the last frames leading into each backhand.
    if(d.b.action==='backhand'&&d.p.action==='parry'&&!d.b.hit&&
        moves.backhand.contact*d.b.duration-d.b.t<.046){
      guards++
      king.root.updateMatrixWorld(true)
      const hilt=reed.hilt.getWorldPosition(new Vector3()).project(camera)
      const edge=new Vector3(0,edgeY(.25),edgeZ(.25)).applyMatrix4(reed.hilt.parent.matrixWorld)
      ray.set(camera.position,edge.clone().sub(camera.position).normalize())
      ray.far=edge.distanceTo(camera.position)
      assert.equal(ray.intersectObjects(hull,false).length,0,'Obscured guard on frame '+i)
      const span=edge.project(camera).sub(hilt)
      assert.ok(Math.hypot(span.x*camera.aspect,span.y)>.041,'Guard too short on frame '+i)
    }
    if(['leap','slam','hammer'].includes(d.b.action))for(const tip of tips){
      tip.updateWorldMatrix(true,false)
      matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(tip.matrixWorld)
      const points=tip.geometry.attributes.position
      for(let j=0;j<points.count;j++){
        projected.fromBufferAttribute(points,j).applyMatrix4(matrix)
        fingerTop=Math.max(fingerTop,projected.y)
      }
    }
  }
  assert.ok(guards>=3&&catches>hz)
  assert.ok(maxPitch-minPitch>.17&&maxRadius-minRadius<.095&&maxFov-minFov<.31,
    JSON.stringify({minPitch,maxPitch,minRadius,maxRadius,minFov,maxFov}))
  assert.equal(d.state,'won')
  assert.equal(d.parries,recording.parries)
  assert.equal(d.kingParries,recording.kingParries)
  assert.equal(d.breaks,recording.breaks)
  assert.equal(d.p.hp,100)
  assert.deepEqual(events.filter(([k])=>k==='evade').map(a=>a[1]),['vault','roll'])
  assert.deepEqual(events.filter(([k])=>['pushOff','brake','phase','won'].includes(k)).map(a=>a[0]),
    ['phase','pushOff','brake','won'])
  assert.equal(d.p.finalMove.action,'release')
  assert.ok(events.filter(([k])=>k==='step').length>=3)
  assert.ok(apex<.92&&bottom>-.85&&overflow<.89,JSON.stringify({apex,bottom,overflow}))
  assert.ok(fingerTop<1,`The King's fingertips left the frame at ${fingerTop}`)
})
