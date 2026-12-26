import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {Duel,STEP} from '../src/duel.js'
import {createReed} from '../src/reed.js'
import {createFollow} from '../src/render.js'
import {playRecording} from '../src/replay.js'

const rates=[24,30,60,120]
const span=a=>Math.max(...a)-Math.min(...a)
const sole=b=>b.getWorldPosition(new Vector3()).y-.092*Math.cos(b.rotation.x)
  -(b.rotation.x>0?.186:-.068)*Math.sin(b.rotation.x)

function scene(){
  const {root,update}=createReed()
  const joint=name=>root.getObjectByName('Reed • '+name)
  function frame(hz,d,input){
    let dt=0
    for(let i=0;i<120/hz;i++)dt+=d.step(STEP,input())
    const p=d.p
    root.position.set(p.x,p.y,p.z)
    root.rotation.y=p.yaw
    update(dt,p)
    root.updateMatrixWorld(true)
  }
  return {frame,joint,r:joint('R foot'),l:joint('L foot')}
}

test('The loaded hand counters the free arm and Reed brakes into his ready posture',()=>{
  const {frame,joint,r,l}=scene()
  const right=joint('R hand'),left=joint('L hand'),elbow=joint('R forearm'),spine=joint('spine')
  for(const hz of rates){
    const d=new Duel(),input=playRecording(d),hands=[]
    let passes=0
    for(let i=0;i<3.71*hz;i++){
      const before=elbow.quaternion.clone()
      frame(hz,d,input)
      if(i<2.22*hz)continue
      if(i<3.31*hz){
        hands.push(right.position.z)
        const lead=l.position.z-r.position.z
        if(lead>.8&&right.position.z>-.18&&left.position.z<.12&&passes%2===0)passes++
        if(lead<-.8&&right.position.z<-.27&&left.position.z>.42&&passes%2===1)passes++
        assert.ok(elbow.quaternion.angleTo(before)<6/hz,'Elbow snapped around on the return')
      }else{
        assert.ok(spine.rotation.x>.094,'The torso tipped back before the hands gathered')
        if(i>3.43*hz){
          assert.ok(Math.min(sole(r),sole(l))<.003,'Both feet lifted in the braking step')
          assert.ok(r.position.z<-.1,'The rear foot passed its plant and had to double back')
        }
      }
    }
    assert.ok(passes>=4&&span(hands)>.16,'Lost the running counter-swing')
  }
})

test('The advancing guard carries a step through the parry and walks over a planted foot',()=>{
  const {frame,joint,r,l}=scene()
  const hips=joint('pelvis'),sash=joint('sash')
  for(const hz of rates){
    const d=new Duel(),rise=[],turn=[]
    d.input('move')
    let lifted=false
    for(let i=0;i<3.5*hz;i++){
      const t=i/hz
      if(i===Math.ceil(22*hz/60))d.input('parry')
      const before=r.position.z,catching=d.p.action==='parry'
      const forward=t<2/3?0:t<2?1:t<3?0:-1
      frame(hz,d,()=>({side:0,forward,guard:t>=22/60}))
      if(catching&&d.p.action==='guard'){
        lifted=sole(r)>.025&&r.position.z>before
      }
      if(t<1||!forward)continue
      assert.ok(Math.min(sole(l),sole(r))<.003,'Guard broke into a hop')
      if(forward<0)continue
      rise.push(hips.position.y)
      turn.push(sash.rotation.y)
    }
    assert.ok(lifted,'The stepping foot froze as parry became guard')
    assert.ok(Math.min(...rise)>.92&&span(rise)<.055,'Hips lurched or sank into a squat')
    assert.ok(span(turn)>.18,'Pelvis stayed locked forward through the walk')
  }
})

test('Boots follow the bridge edge when a sideways run slides along the boundary',()=>{
  const {frame,r,l}=scene()
  for(const hz of rates){
    const d=new Duel()
    d.input('move')
    for(let i=0;i<5.68*hz;i++){
      const a=r.position.clone(),b=l.position.clone()
      frame(hz,d,()=>({side:1,forward:0,guard:Math.floor(i*60/hz/38)%2===1}))
      // By this point the wall is clipping most of the commanded motion.
      if(i<5*hz)continue
      assert.ok(Math.max(a.distanceTo(r.position),b.distanceTo(l.position))<6/hz,
        'A foot jumped across the other leg at the boundary')
    }
  }
})

test('The shoulder camera separates both boots through the parry hold and standing guard',()=>{
  const {frame,r,l}=scene()
  const camera=new PerspectiveCamera(52,16/9,.115,910)
  const follow=createFollow(camera),d=new Duel(),input=playRecording(d)
  const screenX=boot=>boot.getWorldPosition(new Vector3()).project(camera).x
  follow.update(d,0,true)
  for(let i=0;i<=1636;i++){
    frame(60,d,input)
    follow.update(d,1/60)
    if(i<499||i>506&&i<1612)continue
    camera.updateMatrixWorld()
    const width=960*Math.abs(screenX(l)-screenX(r))
    assert.ok(width>20,'The guard feet stacked in the camera at frame '+i)
    assert.ok(Math.max(sole(l),sole(r))<.023,'A raised foot hung through the hold at frame '+i)
  }
})
