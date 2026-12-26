import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from 'three'
import { createKing } from '../src/king.js'
import { KING_SCALE, moves, rightLead, STEP, WAKE_DURATION } from '../src/duel.js'

const point = node => node.getWorldPosition(new Vector3())
const floor = node => new Box3().setFromObject(node,true).min.y

test('turnaround pose keeps both claws open and clear of the floor on the gameplay rig',()=>{
  const king=createKing()
  const {root}=king, name=n=>root.getObjectByName(n)
  for(const t of [0,4]){
    king.update(STEP,{action:'studio',time:t})
    for(const [side,d] of [['Left',1],['Right',-1]]) {
      const hand=name(side+' wrist')
      assert.ok(floor(hand)>.001&&floor(hand)<.05)
      assert.ok(Math.abs(floor(name(side+' ankle')))<.001)
      const reach=point(hand).x*d
      assert.ok(reach>1.31&&reach<1.39)
      assert.ok(point(name(side+' lower ram')).x*d<reach-.12)
    }
    assert.ok(Math.abs(point(king.eye).x)<.001)
    assert.ok(root.getObjectByName('Carapace').rotation.toArray().slice(0,3).every(n=>Math.abs(n)<.001))
    king.update(STEP,{action:'idle',wakeTime:0,time:t+STEP})
    assert.ok(point(king.eye).y<.82)
  }
})

test('the hunting silhouette shows inward palms, leading thumbs and a reverse bend above each ankle',()=>{
  const k=createKing()
  k.update(STEP,{action:'idle',time:.2})
  for(const [side,d] of [['Left',1],['Right',-1]]){
    const part=n=>k.root.getObjectByName(side+' '+n)
    const hand=part('wrist')
    const palm=new Vector3(0,0,1).applyQuaternion(hand.quaternion)
    assert.ok(d*palm.x<-.78&&palm.z>-.39)
    assert.ok(point(hand.getObjectByName('Thumb')).z-point(hand).z>.118)
    const hock=point(part('hock'))
    assert.ok(d*(point(part('ankle')).x-hock.x)>.07)
    assert.ok(d*(point(part('knee')).x-hock.x)>.022)
    assert.ok(point(part('knee')).z-hock.z>.21)
  }
})

test('the pilot light leads the lift and planted palms hold through a turn',()=>{
  const king=createKing()
  king.root.scale.setScalar(KING_SCALE)
  const {leftHand:left,rightHand:right,eye}=king
  const state={action:'idle',time:0,wakeTime:-1,lookYaw:0,lookPitch:-.08}
  king.update(0,state)
  const startLeft=point(left),startRight=point(right)
  const dormant=point(eye).y,pilot=eye.userData.power
  assert.ok(dormant<1.06 && pilot>.24 && pilot<.54)
  let prime,apex
  const at=t=>Math.round(t/STEP)
  for(let i=1;i<=at(WAKE_DURATION);i++){
    const t=i*STEP
    state.time=state.wakeTime=t
    king.root.rotation.y=.36*t/WAKE_DURATION
    king.update(STEP,state)
    if(t<.82)assert.ok(point(right).distanceTo(startRight)<.001)
    if(t<1.04)assert.ok(point(left).distanceTo(startLeft)<.001)
    if(t<1.38)assert.ok(Math.abs(floor(left.parent))<.005)
    if(i===at(.2)){
      assert.ok(eye.userData.power>pilot*2)
      assert.ok(point(eye).y<dormant+.24)
    }
    if(i===at(.69))prime=point(eye).y
    if(i===at(.83))assert.ok(prime-point(eye).y>.29,'first lift must fail before the main heave')
    if(i===at(1.2))assert.ok(floor(right.parent)>.19)
    if(i===at(1.82)){
      apex=point(eye).y
      assert.ok(apex>dormant+1.6)
      assert.ok(floor(left.parent)>.45)
    }
  }
  assert.ok(apex-point(eye).y>.34)
  assert.ok(eye.userData.power<.9)
  assert.ok(king.root.worldToLocal(point(left)).z-king.root.worldToLocal(point(right)).z>1)
})

test('cuts torque the shell toward opposite sides and settle into the same pose',()=>{
  const poses=[]
  for(const side of [1,-1]){
    const king=createKing(),shell=king.root.getObjectByName('Carapace')
    const ankle=king.root.getObjectByName('Right ankle')
    const start=point(ankle)
    const state={action:'idle',hitPower:1,hitSide:side}
    const samples=[]
    for(let i=0;i<=55;i++){
      state.hitAge=i*STEP
      state.time=2+state.hitAge
      king.update(STEP,state)
      if(i===7||i===55){
        const position=point(shell)
        samples.push(position)
        king.update(0,state)
        assert.ok(point(shell).distanceTo(position)<1e-6)
      }
      assert.ok(point(ankle).distanceTo(start)<.001)
    }
    poses.push(samples)
  }
  assert.ok(poses[0][0].x-poses[1][0].x>.22)
  assert.ok(poses[0][1].distanceTo(poses[1][1])<.001)
})

test('a fully raised guard still leaves a final stroke before exact hand contact',()=>{
  const king=createKing()
  const target=new Vector3(.16,1.03,1.67)
  for(const [action,{contact,duration}] of Object.entries(moves)){
    const side=rightLead(action)?-1:1
    const hand=side===1?king.leftHand:king.rightHand
    const intercept={point:target,weight:1,side}
    const state={action,duration,intercept}
    const gap=[]
    for(let n=3;n>=0;n--){
      state.t=state.time=duration*contact-STEP*n
      king.update(STEP,state)
      gap.push(point(hand).distanceTo(target))
    }
    assert.ok(gap[0]>gap[1]&&gap[1]>gap[2]&&gap[2]>.08,action+' slowed down too early')
    assert.ok(gap[3]<1e-6,action+' missed contact')
  }
})

test('the right forearm catches a close cut, then punches out before resetting',()=>{
  const k=createKing(),state={action:'catch',duration:.78}
  const target=new Vector3(.09,.91,.41)
  const at=t=>{
    const dt=t-(state.t||0)
    state.time=state.t=t
    state.intercept=t===.2?{point:target,side:-1,weight:1}:null
    k.update(dt,state)
    return point(k.rightHand)
  }
  const wind=at(.06)
  assert.ok(wind.x<-1)
  assert.ok(at(.2).distanceTo(target)<1e-6)
  assert.ok(point(k.leftHand).z<0)
  assert.ok(at(.399).z>1.95)
  assert.ok(at(.78).x<-1.39)
})

test('shutdown transfers weight from the right hand to the hip and finally the opposite cover',()=>{
  const k=createKing(),joint=n=>k.root.getObjectByName(n)
  const at=t=>k.update(STEP,{action:'dead',time:t,t,duration:3.25})
  at(.91)
  const anchor=point(k.rightHand)
  assert.ok(floor(k.rightHand.parent)<.005&&floor(k.leftHand.parent)>.5)
  at(1.43)
  assert.ok(point(k.rightHand).distanceTo(anchor)<.001)
  assert.ok(floor(joint('Right femur'))<.035)
  const cover=joint('Left shoulder')
  assert.ok(floor(cover)>.55)
  at(2.08)
  assert.ok(Math.abs(floor(cover))<.005)
  at(2.21)
  assert.ok(floor(cover)>.08,'the shell rebounds once')
  assert.equal(k.eye.userData.power,0)
  at(2.39)
  assert.ok(k.eye.userData.power>.1,'last pulse')
  at(2.64)
  const end=point(k.eye)
  assert.equal(k.eye.userData.power,0)
  at(3.25)
  assert.equal(k.eye.userData.power,0)
  assert.ok(point(k.eye).distanceTo(end)<.001)
  assert.ok(Math.abs(floor(cover))<.005)
})

test('after winning the King recovers over the planted hand and holds his ground',()=>{
  const k=createKing()
  const sample=t=>{
    k.update(STEP,{action:'victory',t,time:t,duration:3.4})
    return point(k.eye)
  }
  const low=sample(.77)
  assert.ok(floor(k.rightHand.parent)<.005)
  const peak=sample(1.87),watch=sample(3.4)
  assert.ok(peak.y-low.y>.96&&watch.y-low.y>.6&&peak.y-watch.y>.15)
  assert.ok(k.eye.userData.power>.5&&floor(k.rightHand.parent)>.03)
})

test('overdrive stagger loads one planted palm through a failed rise on either side',()=>{
  for(const side of [-1,1])for(const hz of [30,60,120]){
    const king=createKing()
    king.root.scale.setScalar(KING_SCALE)
    const palm=side>0?king.leftHand:king.rightHand
    const lifted=side>0?king.rightHand:king.leftHand
    const state={action:'stagger',phase:1,braceSide:side,duration:1.85}
    const crest=[]
    let anchor=null
    for(let i=0;i<=state.duration*hz;i++){
      state.time=state.t=i/hz
      const u=state.t/state.duration
      // Receiving hits translates the root underneath the braced arm.
      king.root.position.z=-.47*u
      king.update(i?1/hz:0,state)
      if(u>.24&&u<.715){
        anchor??=point(palm)
        assert.ok(point(palm).distanceTo(anchor)<.001)
        const ground=floor(palm.parent)
        assert.ok(ground>=0&&ground<.005)
        assert.ok(floor(lifted.parent)>.05)
      }
      if([.288,.56,.73].some(at=>i===Math.round(hz*at*state.duration)))
        crest.push(point(king.eye).y)
    }
    assert.ok(crest[1]>crest[0]+.4&&crest[1]>crest[2]+.4)
  }
})
