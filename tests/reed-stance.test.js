import test from 'node:test'
import assert from 'node:assert/strict'
import {Line3,Quaternion,Vector3} from 'three'
import {createReed} from '../src/reed.js'
import {Duel,STEP,CELL_LOCK,REPAIR_SECONDS,CUT_SECONDS} from '../src/duel.js'
import {contactFraction,edgeAt} from '../src/edge-contact.js'
import {playRecording} from '../src/replay.js'

const point=joint=>joint.getWorldPosition(new Vector3())
function performer(){
  const reed=createReed()
  const joint=name=>reed.root.getObjectByName('Reed • '+name)
  const pose=(dt,p)=>{
    reed.root.position.set(p.x||0,p.y||0,p.z||0)
    reed.root.rotation.y=p.yaw||0
    reed.update(dt,p)
    reed.root.updateMatrixWorld(true)
  }
  return {joint,pose,reed,tip:reed.tip,hips:joint('pelvis'),right:joint('R hand'),left:joint('L hand')}
}

test('The free arm stays articulated as the entry walk becomes a sprint',()=>{
  for(const hz of [24,30,60,120]){
    const {pose,joint,left}=performer()
    const shoulder=joint('L upper arm'),elbow=joint('L forearm'),palm=joint('L hand • palm')
    const rBoot=joint('R foot'),lBoot=joint('L foot')
    const sheath=joint('scabbard'),arm=new Line3(),closest=new Vector3()
    let forward=0,rear=0,passes=0
    const duel=new Duel(),input=playRecording(duel)
    const before=elbow.quaternion.clone(),palmFrame=new Quaternion(),previous=new Quaternion()
    const fingers=joint('L hand • middle')
    for(let i=0;i<3.95*hz;i++){
      let dt=0
      for(let k=0;k<120/hz;k++)dt+=duel.step(STEP,input())
      before.copy(elbow.quaternion)
      pose(dt,duel.p)
      previous.copy(palmFrame)
      palm.getWorldQuaternion(palmFrame)
      const lip=point(sheath)
      arm.set(point(elbow),point(left)).closestPointToPoint(lip,true,closest)
      assert.ok(closest.distanceTo(lip)>.08,'The sleeve crossed the scabbard rim')
      if(i<1.27*hz)continue
      if(i<3.22*hz){
        assert.ok(before.angleTo(elbow.quaternion)<dt*11,'Free arm flipped during acceleration')
        assert.ok(shoulder.position.distanceTo(left.position)<.612,'Elbow snapped straight')
      }
      assert.ok(point(left).distanceTo(point(palm))<.012,'Palm separated from the wrist')
      if(i<2.22*hz)continue
      const fore=point(elbow).sub(point(left))
      const flex=new Vector3(0,1,0).applyQuaternion(palmFrame).angleTo(fore)
      if(i<3.31*hz){
        const stride=rBoot.position.z-lBoot.position.z
        const swing=left.position.z-shoulder.position.z
        const reach=left.position.distanceTo(shoulder.position)
        // The opposite arm drives forward when the right leg is ahead.
        // Keep alternating even if the presentation misses the extreme.
        if(stride>.82&&swing>.32&&passes%2===0)passes++
        if(stride<-.82&&swing<-.1&&passes%2===1)passes++
        forward=Math.max(forward,swing)
        rear=Math.min(rear,swing)
        assert.ok(reach>.36&&reach<.52,'The running elbow lost its bend')
        assert.ok(elbow.position.x-shoulder.position.x<.12,'Elbow winged out of the running line')
        assert.ok(left.position.z>elbow.position.z+.058,'The fist trailed behind the elbow')
        assert.ok(left.position.x>shoulder.position.x+.043,'The fist folded across the torso')
        assert.ok(fingers.rotation.z<-.11,'The free hand opened in the sprint')
        assert.ok(flex<.13,'Wrist sagged in the rear view')
      }
      assert.ok(flex<.81&&palmFrame.angleTo(previous)<dt*22,'Wrist flipped on the way to the grip')
    }
    assert.ok(passes>=4&&forward-rear>.53,'The sprint lost its alternating arm drive')
  }
})

test('The running handoff gathers both hands smoothly whether Reed brakes or keeps advancing',()=>{
  for(const hz of [24,30,60,120])for(const advance of [true,false]){
    const {pose,left,right}=performer()
    const duel=new Duel(),input=advance?()=>({forward:1}):playRecording(duel)
    if(advance)duel.input('move')
    let start,joined,nearest=Infinity
    for(let i=0;i<4.35*hz;i++){
      const before=right.quaternion.clone()
      let dt=0
      for(let k=0;k<120/hz;k++)dt+=duel.step(STEP,input())
      pose(dt,duel.p)
      if(duel.p.combat<=.08)continue
      start??=i
      assert.ok(before.angleTo(right.quaternion)<7*dt,'The grip sped up abruptly during the gather')
      if(duel.p.combat<=.5)continue
      const gap=point(left).distanceTo(right.localToWorld(new Vector3(0,0,-.132)))
      assert.ok(gap<=nearest+.004,'Support hand backed away from the grip')
      nearest=Math.min(nearest,gap)
      if(gap<.008)joined??=(i-start)/hz
    }
    assert.ok(joined>.35&&joined<.46,'Give the hands time to meet before settling into ready')
  }
})

test('Reed keeps a high point and raises both hands across his centreline to block',()=>{
  const {joint,pose,reed,tip,hips,right,left}=performer()
  const clip=(action,start,frames)=>{
    for(let i=1;i<=frames;i++){
      pose(STEP,{action,combat:1,t:i*STEP,time:start+i*STEP})
      if(start)assert.ok(point(left).distanceTo(right.localToWorld(new Vector3(0,0,-.132)))<.008)
    }
  }
  clip('idle',0,120)
  const ready=point(hips),grip=point(right),edge=point(tip)
  assert.ok(Math.abs(grip.x-ready.x)<.15&&grip.z>ready.z+.38,'Keep the grip in front of the belt')
  assert.ok(edge.y-grip.y>.79&&edge.z-grip.z>.5,'The ready point must rise in front of the shoulder')
  assert.ok(edge.x<grip.x-.06&&edge.x>grip.x-.36,'Show a clear edge just outside the helmet')
  assert.ok(point(left).distanceTo(right.localToWorld(new Vector3(0,0,-.132)))<.008)
  clip('parry',1,17)
  assert.ok(point(hips).y<ready.y-.105,'Guard needs compression through the legs')
  // The hands start higher now. Check the lift relative to the dropping
  // body as well as the net rise that the camera can actually see.
  assert.ok(point(right).y>grip.y+.085&&point(right).y-point(hips).y>.39,
    'The hands should lift with the guard')
  function checkCover(){
    const centre=joint('spine').localToWorld(new Vector3(0,.255,0))
    const mark=edgeAt(reed,contactFraction,new Vector3())
    assert.ok(Math.abs(mark.x-centre.x)<.065,'The bind missed the chest centreline')
    assert.ok(mark.y>centre.y+.08&&mark.y<centre.y+.42&&mark.z>centre.z+.45)
    assert.ok(point(right).x<centre.x-.17&&point(tip).x>centre.x+.23,'Blade must span both shoulders')
  }
  checkCover()
  clip('guard',1+17*STEP,35)
  checkCover()
})

test('The charged draw spans the full width on a shallow rise, with a held finish',()=>{
  const {pose,tip,right,left,hips,joint}=performer()
  for(let i=1;i<=120;i++)pose(STEP,{action:'charge',time:i*STEP,t:i*STEP,combat:1})
  const loaded=point(hips).y
  const lean=joint('spine').rotation.x
  const stance=()=>point(joint('R foot')).distanceTo(point(joint('L foot')))
  assert.ok(loaded>.78&&loaded<.83&&lean>.3&&lean<.42,'Keep the compression in the knees')
  assert.ok(stance()>.6&&stance()<.71,'Save the wide step for the release')
  const pass=[],hold=[]
  for(let i=1;i<=94;i++){
    const t=.54*i/100
    pose(.0054,{action:'release',time:1+t,t,duration:.54,charge:1,combat:1})
    if(i===43){
      assert.ok(point(hips).y>loaded+.06,'The grip rose without the hips')
      assert.ok(stance()>1,'Release must expand the stance by contact')
    }
    if(i===61)assert.ok(point(hips).y>loaded+.105,'The pelvis failed to follow through')
    if(i>=34)assert.ok(point(left).distanceTo(right.localToWorld(new Vector3(0,0,-.132)))<.008)
    if(i>=34&&i<=56){
      const edge=point(tip)
      if(pass.length)assert.ok(edge.y>pass.at(-1).y&&edge.x<pass.at(-1).x,'The draw lost its rising diagonal')
      pass.push(edge)
    }
    if(i>=60)hold.push(point(tip))
  }
  const delta=pass.at(-1).clone().sub(pass[0])
  const degrees=Math.atan2(delta.y,-delta.x)*180/Math.PI
  assert.ok(-delta.x>2.82,'Sweep lost its width')
  assert.ok(degrees>=11&&degrees<=19,'Arc tilted by '+degrees+' degrees')
  assert.ok(hold.every(p=>p.x< -1.64&&p.y>1.44&&p.distanceTo(hold[0])<.29),
    'The blade should stay extended for the last 180 ms before settling')
})

test('A counter rises continuously through contact and the freeze',()=>{
  const {pose,tip}=performer()
  const duel=new Duel(),input=playRecording(duel)
  const heights=[]
  for(let frame=0;frame<=405;frame++){
    const dt=duel.step(STEP,input())+duel.step(STEP,input())
    const {p}=duel
    pose(dt,p)
    if(p.action!=='attack'||p.phase!==0||!p.counter||p.t<.28*p.duration||p.t>.59*p.duration)continue
    const y=point(tip).y
    if(heights.length)assert.ok(y>=heights.at(-1)-.0001,'Counter reversed into a descending cut')
    heights.push(y)
  }
  assert.ok(heights.length>8&&heights.at(-1)-heights[0]>.95)
})

test('The overhead crosses the centreline once, even when contact comes early',()=>{
  const duration=CUT_SECONDS[2]
  for(const strikeTarget of [0,1]){
    const {pose,tip}=performer()
    let x=Infinity
    for(let i=0;i<=56;i++){
      const t=duration*i/100
      pose(duration/100,{action:'attack',phase:2,t,time:t,duration,strikeTarget,combat:1})
      if(i<31)continue
      const edge=point(tip)
      assert.ok(edge.x<x+.003,'The falling edge doubled back across the body')
      x=edge.x
    }
    assert.ok(x<-.23)
  }
})

test('A jump can turn into a descending cut without snapping either arm over the shoulder',()=>{
  const {joint,pose}=performer()
  const arms=['R forearm','R upper arm','L forearm','L upper arm'].map(joint)
  const prior=arms.map(bone=>bone.quaternion.clone())
  for(const hz of [24,30,40,60,120])for(const start of [29,34,40,46,52,57,66]){
    const d=new Duel()
    d.input('jump')
    for(let tick=0;tick<start+23;){
      let dt=0
      for(let sub=0;sub<120/hz;sub++,tick++){
        if(tick===start)d.input('attack')
        dt+=d.step(STEP)
      }
      pose(dt,{...d.p,combat:1,strikeTarget:1})
      if(tick>start){
        assert.equal(d.p.action,'attack')
        assert.equal(d.p.phase,2)
        for(const [i,arm] of arms.entries()){
          const speed=prior[i].angleTo(arm.quaternion)/dt
          assert.ok(speed<56,`${arm.name} turned at ${speed} rad/s at ${hz} Hz, jump tick ${start}`)
        }
      }
      arms.forEach((bone,i)=>prior[i].copy(bone.quaternion))
    }
  }
})

test('An active guard rotates the shoulders without crossing the feet in a sidestep',()=>{
  const {pose,joint}=performer()
  for(const side of [-1,1]){
    const turns=[]
    for(let i=0;i<110;i++){
      const t=i/60,speed=2.87
      pose(1/60,{action:'guard',combat:1,side,forward:0,speed,x:-side*t*speed,z:0,t,time:t})
      if(i<34)continue
      turns.push(joint('spine').rotation.y)
      const left=point(joint('L foot')),right=point(joint('R foot'))
      assert.ok(left.x>right.x&&left.distanceTo(right)>.19,'Boots crossed in guard')
    }
    assert.ok(Math.max(...turns)-Math.min(...turns)>.24,'Shoulders froze over moving feet')
  }
})

test('Guard keeps a compact base through a stop, reversal and diagonal shuffle',()=>{
  const directions=[[0,0],[1,0],[-1,0],[-1,0],[1,0],[0,0],[0,1],[0,-1],
    [1,0],[-1,0],[.707,.707],[-.707,.707],[-.707,-.707],[.707,-.707],[0,0],[0,0]]
  const {pose,joint}=performer()
  const l=joint('L foot'),r=joint('R foot'),lk=joint('L shin'),rk=joint('R shin')
  for(const hz of [24,30,60,120]){
    const duel=new Duel()
    duel.input('move')
    for(const [side,forward] of directions){
      for(let f=0;f<hz/2;f++){
        let dt=0
        for(let k=0;k<120/hz;k++)dt+=duel.step(STEP,{side,forward,guard:true})
        pose(dt,duel.p)
        const span=l.position.distanceTo(r.position)
        assert.ok(l.position.x>r.position.x+.07&&span>.15,'Boots collided on a change of direction')
        assert.ok(lk.position.x>rk.position.x&&lk.position.x-rk.position.x<.75,'Knees crossed or bowed out')
        if(!side&&!forward&&f>.44*hz){
          assert.ok(span>.54&&span<.73,'The guard did not settle under the hips')
          assert.ok(Math.abs(l.rotation.y-r.rotation.y)<.52,'Toes splayed in the guard')
        }
      }
    }
  }
})

test('The repair hand stays on the moving breastplate throughout the cell pulse',()=>{
  const {pose,left,joint}=performer()
  const chest=joint('spine')
  for(let i=0;i<=80;i++){
    const t=i*STEP
    pose(STEP,{action:'repair',t,time:t,duration:REPAIR_SECONDS})
    if(t<CELL_LOCK||t>.44)continue
    const cell=chest.localToWorld(new Vector3(-.008,.211,.158))
    assert.ok(cell.distanceTo(point(left))<.014,'Hand missed the cell')
  }
})

test('The final bow keeps a compact stance and both hands at the sash',()=>{
  const {pose,left,right,hips,joint}=performer()
  const duration=3.35
  let bow=0
  for(let i=0;i<262;i++){
    const t=i/60
    pose(1/60,{action:'win',t,time:t,duration})
    if(t<2.83)continue
    assert.ok(point(left).distanceTo(point(joint('scabbard')))<.068,'Left hand left the sheath')
    assert.ok(point(right).distanceTo(point(left))<.23)
    bow=Math.max(bow,joint('spine').rotation.x)
  }
  assert.ok(bow>joint('spine').rotation.x+.12)
  assert.ok(point(joint('L foot')).distanceTo(point(joint('R foot')))<.58)
  assert.ok(point(hips).y>1.02)
})
