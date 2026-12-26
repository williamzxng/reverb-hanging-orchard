import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import {createReed} from '../src/reed.js'
import {groundHeight} from '../src/grade.js'
import {Duel,STEP,CHARGE_SECONDS,CUT_SECONDS,FALL_SECONDS} from '../src/duel.js'

const vec=()=>new THREE.Vector3()
function setup(){
  const reed=createReed()
  const bone=name=>reed.root.getObjectByName('Reed • '+name)
  function frame(dt,state){
    const {x=0,y=0,z=0,yaw=0}=state
    reed.root.position.set(x,y+(state.groundHeight?.(x,z)??0),z)
    reed.root.rotation.y=yaw
    reed.update(dt,state)
    reed.root.updateMatrixWorld(true)
  }
  return {...reed,bone,frame}
}
const floor=object=>new THREE.Box3().setFromObject(object,true).min.y
const point=object=>object.getWorldPosition(vec())
function floorGap(bone){
  const p=vec()
  let gap=Infinity
  bone.traverse(node=>{
    if(!node.isMesh)return
    const pos=node.geometry.attributes.position
    for(let i=0;i<pos.count;i++){
      p.fromBufferAttribute(pos,i).applyMatrix4(node.matrixWorld)
      gap=Math.min(gap,p.y-groundHeight(p.x,p.z))
    }
  })
  return gap
}

test('Reed uses indexed batches, has a slim 1.8 m silhouette, and starts on both feet',()=>{
  const {root,bone}=setup()
  root.updateMatrixWorld(true)
  let draws=0,triangles=0
  root.traverse(o=>{
    if(!o.isMesh)return
    draws++
    assert(o.geometry.index,'Each rigid group or simulated ribbon is indexed')
    triangles+=o.geometry.index.count/3
  })
  assert(draws<=45)
  assert(triangles<100000)
  const box=new THREE.Box3().setFromObject(bone('helm'),true)
  assert(box.max.y>1.72&&box.max.y<1.84)
  for(const foot of ['R foot','L foot'])assert(Math.abs(floor(bone(foot)))<.002)
})

test('The resting sword arm keeps a soft elbow, an open wrist and a clear diagonal through idle',()=>{
  const {bone,frame,tip}=setup()
  const shoulder=bone('R upper arm'),elbow=bone('R forearm'),wrist=bone('R hand')
  let low=Infinity,high=-Infinity
  for(let i=0;i<=9*60;i++){
    const t=i/60
    frame(1/60,{time:t,t,action:'idle',forward:1})
    const hand=point(wrist),hinge=point(elbow),blade=point(tip)
    const arm=hinge.clone().sub(point(shoulder)),fore=hand.clone().sub(hinge)
    const bend=THREE.MathUtils.radToDeg(arm.angleTo(fore))
    assert.ok(bend>7&&bend<32,'Arm either locked straight or winged outward at '+t)
    // The unrotated rig faces +Z. Its right side is negative X.
    assert.ok(hand.x<hinge.x-.065,'Wrist must continue the shoulder diagonal')
    assert.ok(blade.x<hand.x-.48&&blade.y>.10&&blade.z<hand.z-.15)
    // Check the clearance from the handle, just beyond the fingers, to
    // the exposed forearm. The last 37 mm belong to the wrist bearing.
    const shaft=wrist.localToWorld(vec().set(0,0,-.06))
    const cuff=hand.clone().addScaledVector(fore.normalize(),-.037)
    const closest=new THREE.Line3(hinge,cuff).closestPointToPoint(shaft,true,vec())
    assert.ok(closest.distanceTo(shaft)>.026)
    low=Math.min(low,hand.y)
    high=Math.max(high,hand.y)
  }
  assert.ok(high-low>.045&&high-low<.13,'Free hand travel must still read as a breath')
})

test('The wrist keeps moving into a held draw from all three cuts without folding into the chest',()=>{
  const {root,bone,frame,tip,hilt}=setup()
  const hand=bone('R hand'),elbow=bone('R forearm'),palm=bone('R hand • palm')
  const hip=bone('pelvis'),head=bone('helm')
  // All three branches share the first frames with an ordinary button tap.
  for(const hz of [30,60,120])for(const phase of [0,1,2]){
    const duel=new Duel(),start=36+phase*72
    const keys=new Map([[start,'press'],[start+128,'release']])
    for(let j=0;j<phase;j++){
      keys.set(36+72*j,'press')
      keys.set(43+72*j,'release')
    }
    duel.input('move')
    let prev=null,seen=false,unloaded=false,lastHip
    for(let i=0;i<start+270;i++){
      if(keys.has(i))duel.input(keys.get(i))
      duel.step(STEP,{})
      if((i+1)%(120/hz))continue
      const {p}=duel
      frame(1/hz,{...p,strikeTarget:0})
      const localHand=root.worldToLocal(point(hand)),localHip=root.worldToLocal(point(hip))
      if(p.action==='charge'&&p.t<.33){
        if(!seen&&phase===0)assert.ok(prev.distanceTo(localHand)>.009,'Stopped on entry to the draw')
        assert.equal(p.phase,phase)
        seen=true
        const fore=point(elbow).sub(point(hand))
        const palmAxis=vec().set(0,1,0).applyQuaternion(palm.getWorldQuaternion(new THREE.Quaternion()))
        assert.ok(fore.angleTo(palmAxis)<1.75,'Wrist folded through the forearm')
        const edge=new THREE.Line3(point(hilt),point(tip))
        const chest=new THREE.Line3(point(hip),point(head))
        for(const t of [.3,.5,.7]){
          const rib=chest.at(t,vec())
          assert.ok(edge.closestPointToPoint(rib,true,vec()).distanceTo(rib)>.134,'Edge crossed the ribs')
        }
      }
      if(seen&&p.action==='release'){
        unloaded=true
        assert.ok(localHip.distanceTo(lastHip)<.031+2.8/hz,'Hips snapped during the long step')
      }
      prev=localHand
      lastHip=localHip
    }
    assert.ok(seen&&unloaded)
  }
})

test('A circling counter inherits the last ankle position exactly once',()=>{
  const {bone,frame}=setup(),dt=1/120,speed=2.15
  const feet=['R foot','L foot'].map(bone)
  for(const side of [-1,1])for(const frames of [12,20,24,32]){
    let x=0
    frame(0,{time:-1,t:0,action:'idle'})
    for(let i=0;i<36+frames;i++){
      x-=side*dt*speed
      frame(dt,{time:i*dt,t:(i<36?i:i-36)*dt,action:i<36?'idle':'parry',
        threat:'backhand',duration:.365,forward:0,side,speed,x,z:0})
    }
    const before=feet.map(point)
    frame(dt,{time:(36+frames)*dt,t:0,action:'attack',counter:true,duration:.505,
      forward:0,side,speed,x,z:0})
    feet.forEach((foot,i)=>assert.ok(point(foot).distanceTo(before[i])<.025,'Foot skipped on transition'))
  }
})

test('Ground contact holds in world space and both feet leave the ground on a running stride',()=>{
  const {bone,frame}=setup()
  for(const forward of [1,-1]){
    const feet=[bone('R foot'),bone('L foot')]
    const steady=[0,0]
    const previous=feet.map(point)
    let flight=0
    for(let i=0;i<144;i++){
      const t=i/120
      frame(1/120,{time:t,t,action:'idle',speed:6.65,forward,side:0,x:0,z:forward*t*6.65})
      const heights=feet.map(floor)
      if(i>48&&Math.min(...heights)>.025)flight++
      for(let j=0;j<feet.length;j++){
        const p=point(feet[j])
        assert(heights[j]>-.003,`Foot ${j} went through ground by ${heights[j]}`)
        if(i>48&&heights[j]<.002&&Math.hypot(previous[j].x-p.x,previous[j].z-p.z)<.0005)steady[j]++
        previous[j].copy(p)
      }
    }
    assert(flight>=8)
    assert(steady.every(n=>n>=16),'Both stance feet should plant for multiple frames')
  }
})

test('Reed sprints low with a stable sightline, carrying in one hand until closing range',()=>{
  const {bone,frame,tip}=setup()
  const [head,spine,hip,right,left]=['helm','spine','pelvis','R hand','L hand'].map(bone)
  const line=[],swing=[]
  let z=0
  for(let i=0;i<240;i++){
    const time=i/120,combat=THREE.MathUtils.smoothstep(time,1.24,1.76)
    const speed=6.18-1.86*combat
    z+=speed/120
    frame(1/120,{time,t:time,z,speed,action:'idle',combat})
    if(i<60)continue
    const hand=point(right),free=point(left),pelvis=point(hip)
    if(!combat){
      assert.ok(spine.rotation.x>.59,'The sprint lost its forward line')
      assert.ok(hand.y<pelvis.y-.08&&hand.z<pelvis.z-.12)
      assert.ok(point(tip).z<hand.z-.57&&point(tip).y<hand.y-.07)
      assert.ok(free.distanceTo(hand)>.42,'The free arm should trail independently')
      line.push(point(head).x)
      swing.push(free.y-pelvis.y)
    }
    if(combat===1)assert.ok(left.position.distanceTo(right.position)<.14)
  }
  assert.ok(Math.max(...line)-Math.min(...line)<.095,'Excess side-to-side helmet sway')
  assert.ok(Math.max(...swing)-Math.min(...swing)>.19,'The free arm should still swing')
})

test('The entry walk rolls from heel to toe with overlap between the two planted boots',()=>{
  const {bone,frame}=setup(),feet=['R foot','L foot'].map(bone)
  let overlap=0
  const peak=[0,0]
  for(let i=0;i<240;i++){
    const t=i/120,speed=1.55
    frame(1/120,{action:'idle',time:t,t,speed,z:t*speed})
    if(i<48)continue
    const gaps=feet.map(floor)
    assert.ok(Math.min(...gaps)<.004,'walking must keep one foot planted')
    if(Math.max(...gaps)<.004)overlap++
    gaps.forEach((gap,n)=>peak[n]=Math.max(peak[n],gap))
  }
  assert.ok(overlap>12)
  assert.ok(peak.every(h=>h>.085&&h<.135))
})

test('On the approach grade both soles follow the local surface through a held diagonal guard',()=>{
  const {bone,frame,hilt,tip}=setup(),feet=['R foot','L foot'].map(bone)
  const z=-5
  for(const yaw of [0,Math.PI/2,Math.PI]){
    for(let i=0;i<60;i++){
      const t=i/60
      frame(1/60,{action:'guard',threat:'hammer',time:t,t,groundHeight,z,yaw})
    }
    feet.forEach(foot=>assert.ok(Math.abs(floorGap(foot))<.003))
    assert.ok(point(tip).y>point(hilt).y+.32)
    assert.ok(point(bone('L hand')).distanceTo(point(bone('R hand')))<.14)
  }
})

test('The charge seats at the moving scabbard mouth and draws to full length before the crossing',()=>{
  const {frame,bone,hilt,tip}=setup(),mouth=bone('scabbard')
  for(let i=0;i<=100;i++){
    const t=i/100
    frame(.01,{action:'charge',time:t,t,charge:Math.min(1,t/CHARGE_SECONDS)})
    if(t>=.54*CHARGE_SECONDS){
      assert.ok(point(tip).distanceTo(point(mouth))<.002)
      assert.ok(point(bone('L hand')).distanceTo(point(mouth))<.067)
    }
  }
  assert.ok(point(tip).distanceTo(point(hilt))<.025)
  assert.ok(point(hilt).x>.17,'load over the left hip')
  const strike=[]
  for(let i=0;i<=100;i++){
    const duration=.54,t=i*duration/100
    frame(duration/100,{action:'release',time:1+t,t,duration,charge:1})
    if(i>=32)assert.ok(Math.abs(point(tip).distanceTo(point(hilt))-1.009)<.002)
    if([34,43,61].includes(i))strike.push(point(tip))
  }
  assert.ok(strike[0].x>.8&&strike[1].z>1.86&&strike[2].x<-1.4)
})

test('A caught cut arrests at the same marker and rebounds before the next parry',()=>{
  const {frame,bone,tip}=setup(),duration=.555,contact=duration*.43
  for(let i=0;i<=43;i++){
    const t=i*duration/100
    frame(duration/100,{action:'attack',t,duration,time:t})
  }
  const caught=point(tip),chest=point(bone('helm'))
  for(let i=0;i<=27;i++){
    const t=i/120
    frame(i?1/120:0,{action:'recoil',recoilMove:'attack',t,time:contact+t,duration:.445,
      recoilTime:contact,recoilDuration:duration})
    if(i===0)assert.ok(caught.distanceTo(point(tip))<.001)
    if(i===16){
      assert.ok(point(tip).y>caught.y+.52)
      assert.ok(point(bone('helm')).z<chest.z-.28)
    }
  }
})

test('A caught long step keeps the boot still during the clash, then returns the heel to the slope',()=>{
  const {frame,bone}=setup(),foot=bone('L foot')
  for(const range of [2.06,3.18])for(const hz of [30,60,120]){
    const d=new Duel(),{p,b}=d
    Object.assign(b,{x:0,z:-6.4,yaw:0})
    Object.assign(p,{x:0,z:b.z+range,yaw:Math.PI})
    Object.assign(d,{engaged:true,pattern:1,wakeTime:4,patience:3,distance:range})
    d.input('move')
    let time=0,held=0,grounded=0
    for(let i=0;i<130;i++){
      if(i===12)d.input('press')
      if(i===20)d.input('release')
      d.step(STEP)
      if((i+1)%(120/hz))continue
      const dt=d.time-time,q=foot.quaternion.clone()
      time=d.time
      frame(dt,{...p,groundHeight,inDuel:true,strikeDistance:d.distance,
        strikeTarget:1-THREE.MathUtils.smoothstep(d.distance,2.84,4.12),threat:b.action})
      if(p.action!=='recoil')continue
      if(dt===0){
        assert.ok(q.angleTo(foot.quaternion)<1e-5,'Ankle swivelled during hit stop')
        held++
      }
      if(p.t>.38){
        assert.ok(Math.abs(floorGap(foot))<.004,'Trailing boot hovered after recoil')
        grounded++
      }
    }
    assert.ok(held&&grounded)
  }
})

test('A parry buffered during knockback raises the hands without snapping the ankles',()=>{
  const {frame,bone}=setup(),feet=['R foot','L foot'].map(bone)
  for(const side of [-.72,.72]){
    const d=new Duel(),{p,b}=d,range=3.18,angle=.32
    Object.assign(b,{x:0,z:-6.4,yaw:0})
    Object.assign(p,{x:range*Math.sin(angle),z:b.z+range*Math.cos(angle),yaw:Math.PI+angle})
    Object.assign(d,{engaged:true,pattern:1,wakeTime:4,patience:3,distance:range})
    d.input('move')
    let queued=false,time=0,before,raised=false
    for(let i=0;i<142;i++){
      if(i===12)d.input('press')
      if(i===20)d.input('release')
      if(p.action==='recoil'&&p.t>.188&&!queued){d.input('parry');queued=true}
      d.step(STEP,{side})
      if(i%2===0)continue
      frame(d.time-time,{...p,groundHeight,inDuel:true,strikeDistance:d.distance,threat:b.action,
        strikeTarget:1-THREE.MathUtils.smoothstep(d.distance,2.84,4.12)})
      time=d.time
      const now=feet.map(point)
      if(p.action==='parry'){
        raised=true
        now.forEach((pos,j)=>assert.ok(pos.distanceTo(before[j])<.16,'Boot jumped as guard came up'))
      }
      before=now
    }
    assert.ok(queued&&raised)
  }
})

test('The loss takes weight on the knee, then the palm, then the shoulder even on a slope',()=>{
  const {frame,bone}=setup(),duration=FALL_SECONDS,z=-5
  const support=new Map([[31,'L shin'],[42,'L hand'],[74,'helm'],[100,'L hand']])
  for(let i=0;i<=100;i++){
    const t=i*duration/100
    frame(duration/100,{action:'dead',duration,t,time:t,z,yaw:Math.PI,groundHeight})
    if(support.has(i)){
      const name=support.get(i)
      assert.ok(Math.abs(floorGap(bone(name)))<.013,name+' should plant at '+i+'%')
      assert.ok(floorGap(bone('scabbard'))>-.003)
    }
    if(i>=74){
      // Once the elbow gives way, the palm should settle along the
      // ground with the forearm instead of folding back toward the wrist.
      const palm=bone('L hand • palm'),axis=vec().set(0,1,0)
      axis.applyQuaternion(palm.getWorldQuaternion(new THREE.Quaternion()))
      const fore=point(bone('L forearm')).sub(point(bone('L hand')))
      assert.ok(axis.angleTo(fore)<.32,'Open wrist buckled after landing')
    }
  }
})

test('Victory steps away, plants both feet and closes the grip at the sash',()=>{
  const {frame,bone,tip,hilt}=setup(),feet=['R foot','L foot'].map(bone)
  const duration=3.35,delay=.125,peak=[0,0]
  for(let i=0;i<=100;i++){
    const t=i*duration/100
    const u=THREE.MathUtils.smoothstep(t+delay,.26,.72)
    const z=-5-.41*u
    frame(duration/100,{action:'win',finalMove:{action:'attack'},t,time:t,duration,groundHeight,z})
    const gaps=feet.map(floorGap)
    assert.ok(Math.min(...gaps)<.004)
    gaps.forEach((gap,n)=>peak[n]=Math.max(peak[n],gap))
    if(t>.78)assert.ok(gaps.every(h=>Math.abs(h)<.003))
    if(i===39)assert.ok(point(tip).x<-1.3)
    // The hilt bounces on the latch at .79, then settles by .84.
    if(i>=84){
      assert.ok(point(tip).distanceTo(point(bone('scabbard')))<.002)
      assert.ok(point(tip).distanceTo(point(hilt))<.025)
    }
  }
  assert.ok(peak.every(h=>h>.08))
})

test('Both hands share the grip through close movement, guard, every strike and the released draw',()=>{
  const {bone,frame}=setup(),right=bone('R hand'),left=bone('L hand')
  const curls=bone('L hand • middle')
  for(const hz of [30,60,120]){
    let time=0,x=0,z=0
    const clip=(action,duration,extra={},start=0)=>{
      const frames=Math.round(duration*hz),dt=duration/frames
      for(let i=1;i<=frames;i++){
        const t=i*dt
        x-=dt*(extra.side||0)*(extra.speed||0)
        z+=dt*(extra.forward||0)*(extra.speed||0)
        frame(dt,{time:time+=dt,t,duration,action,x,z,combat:1,...extra})
        if(t<start)continue
        const handle=right.localToWorld(vec().set(0,0,-.132))
        const label=action+' at '+hz+' Hz, '+t.toFixed(3)+'s'
        assert.ok(point(left).distanceTo(handle)<.008,'Palm left the handle during '+label)
        assert.ok(Math.abs(curls.rotation.z)<.001,'Support fingers open during '+label)
      }
    }
    clip('idle',.5,{},.23)
    for(const [side,forward] of [[1,0],[-1,0],[0,-1],[.6,.8]])clip('idle',.41,{side,forward,speed:4.32})
    clip('guard',.25,{threat:'hammer'})
    clip('parry',.33,{threat:'sweep'})
    for(const [phase,duration] of CUT_SECONDS.entries())clip('attack',duration,{phase})
    clip('charge',CHARGE_SECONDS,{},Infinity)
    clip('release',.54,{charge:1},.18)
  }
})

test('Combo crosses, scoops back and falls diagonally with contact at 43%',()=>{
  const {frame,tip,hilt,root}=setup()
  for(const [phase,duration] of CUT_SECONDS.entries()){
    const samples=[]
    for(let i=0;i<=100;i++){
      const t=duration*i/100
      frame(duration/100,{time:phase+t,t,duration,action:'attack',phase})
      const p=point(tip)
      assert(p.y>.029,'The edge should never cross the floor')
      assert(Math.abs(p.distanceTo(point(hilt))-1.009)<.002)
      if(i%10===0)assert(Math.abs(floor(root))<.01)
      if([22,32,43,60,78].includes(i))samples.push(p)
    }
    const [load,before,contact,after,reset]=samples
    assert(contact.z>1.77&&Math.abs(contact.x)<.192&&contact.y>1.1&&contact.y<1.5)
    if(phase===0)assert(before.x<-.8&&after.x>.8)
    if(phase===1){
      // A return needs a visible arc even when the camera is directly
      // behind Reed. A straight thrust here would flatten to a short line.
      assert(load.x>.72&&before.x>.3&&after.x<-.42)
      assert(contact.z>load.z+.65&&contact.z>before.z+.28&&contact.z>reset.z+.56)
      assert(before.y<load.y-.25&&contact.y>before.y+.41&&after.y>contact.y+.23)
    }
    if(phase===2)assert(before.y>2.2&&after.y<.43&&before.x>.2&&after.x<-.6)
  }
})

test('A moving guard can intercept a sweep without driving the tip through the ground',()=>{
  const {frame,tip,hilt}=setup()
  for(const hz of [30,60,120]){
    let lowest=Infinity
    for(let i=0;i<2*hz;i++){
      const time=i/hz,t=time%.41,parry=t<.3
      frame(1/hz,{time,t:parry?t:t-.3,x:2.9*time,forward:0,side:1,speed:2.9,
        action:parry?'parry':'guard',threat:'sweep'})
      const end=point(tip)
      assert.ok(Math.abs(end.distanceTo(point(hilt))-1.009)<.002)
      lowest=Math.min(lowest,end.y)
    }
    assert.ok(lowest>.11&&lowest<.26,`Tip height at ${hz} Hz was ${lowest}`)
  }
})

test('Jump compresses before launch and after landing, with asymmetric legs through flight',()=>{
  const {root,frame,bone}=setup()
  const heights=[],hips=[]
  for(let i=0;i<=78;i++){
    const t=i*.01
    const u=THREE.MathUtils.clamp((t-.1)/.56,0,1)
    const y=1.18*4*u*(1-u)
    frame(.01,{time:t,t,y,action:'jump',duration:.78})
    heights.push(floor(root))
    hips.push(point(bone('pelvis')).y-y)
    if(i===38)assert(point(bone('L foot')).z-point(bone('R foot')).z>.39)
  }
  assert(hips[5]<hips[0]-.11)
  assert(heights[38]>1.32)
  assert(heights[10]<.008&&heights[66]<.008)
  assert(hips[71]<hips[66]-.13&&hips[78]>hips[71]+.075)
  assert(Math.min(...heights)>-.005)
})

test('Full roll and collapse maintain ground contact without resting on belt attachments',()=>{
  const {frame,root,bone}=setup()
  for(const [action,duration] of [['roll',.53],['dead',1.5]]){
    let upsideDown=false,handPlanted=false
    for(let i=0;i<=60;i++){
      const t=duration*i/60
      frame(duration/60,{time:t,t,action,duration})
      const bodyBottom=floor(root)
      assert(Math.abs(bodyBottom)<.009,`${action} at ${i}/60 has a floor offset of ${bodyBottom}`)
      const orientation=vec().set(0,1,0).applyQuaternion(bone('pelvis').quaternion)
      if(orientation.y<-.88)upsideDown=true
      if(floor(bone('L hand'))<.011)handPlanted=true
      if(action==='roll')assert(floor(bone('scabbard'))>=-.002)
    }
    if(action==='roll'){
      assert(upsideDown)
      assert(handPlanted)
      assert(point(bone('helm')).y>1.45)
    }else assert(point(bone('helm')).y<.55)
  }
})

test('World wind controls scarf direction, and a stopped clock freezes motion',()=>{
  const {root,tip,frame}=setup()
  const cloth=root.getObjectByName('Reed • frayed scarf')
  function end(){
    const p=cloth.geometry.attributes.position
    return vec().fromBufferAttribute(p,p.count-5).applyMatrix4(cloth.matrixWorld)
  }
  const offsets=[]
  for(const yaw of [0,Math.PI]){
    const state={yaw,action:'idle',windX:-1.8,windZ:.22}
    for(let i=0;i<=80;i++){
      state.time=i/60
      frame(1/60,state)
    }
    offsets.push(end().x)
    const a=end(),blade=point(tip)
    frame(0,state)
    assert(a.distanceTo(end())<.00001)
    assert(blade.distanceTo(point(tip))<.00001)
  }
  assert(offsets.every(x=>x<-.4),'The breeze should keep its world direction after turning around')
})

test('Animation interrupts retain connected limbs, including the overhead reversal',()=>{
  const {frame,bone}=setup()
  const chains=['R','L'].flatMap(side=>[
    [bone(side+' upper arm'),bone(side+' forearm'),.296],
    [bone(side+' forearm'),bone(side+' hand'),.327],
    [bone(side+' thigh'),bone(side+' shin'),.663],
    [bone(side+' shin'),bone(side+' foot'),.352]
  ])
  const previous=chains.map(([a])=>a.quaternion.clone())
  let time=0
  for(const [action,duration,phase=0,until=duration] of [
    ['attack',CUT_SECONDS[0],0,.25],['parry',.30,0,.19],['attack',CUT_SECONDS[1],1],
    ['attack',CUT_SECONDS[2],2],['guard',1,0,.15],['hurt',.32],['idle',.29]
  ]){
    for(let i=0;i<until*120;i++){
      frame(1/120,{time,t:i/120,action,duration,phase})
      for(const [index,[a,b,length]] of chains.entries()){
        assert(Math.abs(point(a).distanceTo(point(b))-length)<1e-5)
        if(a.name.includes('arm')){
          const turn=a.quaternion.angleTo(previous[index])
          assert(turn<.57,`${a.name} changed ${turn} radians during ${action}`)
          previous[index].copy(a.quaternion)
        }
      }
      time+=1/120
    }
  }
})

test('Buffered jumps, rolls and parries carry the previous pose through a direct repeat',()=>{
  const {frame,bone}=setup()
  const joints=['R hand','L hand','pelvis','helm'].map(bone)
  const dt=1/120
  for(const [action,duration,last] of [['jump',.78,85],['roll',.53,56],['parry',.30,25]]){
    for(let i=0;i<=last;i++)frame(dt,{action,duration,time:i*dt,t:i*dt})
    const before=joints.map(point)
    frame(dt,{action,duration,time:(last+1)*dt,t:dt})
    joints.forEach((joint,i)=>{
      assert.ok(before[i].distanceTo(point(joint))<.04,`${joint.name} snapped into a second ${action}`)
    })
  }
})
