// Compare two local rigs without camera perspective or a moving target.
// Run with no argument for src, or with a directory containing a previous src.
import {Vector3} from 'three'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const source=resolve(process.argv[2]||'.','src')
const load=file=>import(pathToFileURL(resolve(source,file+'.js')))
const {createReed}=await load('reed')
const {Duel,STEP,releaseImpact,releaseDuration}=await load('duel')
const {edgeAt}=await load('edge-contact')
const {playRecording}=await load('replay')
const V=()=>new Vector3()
const reed=createReed()
const joint=name=>reed.root.getObjectByName('Reed • '+name)
const point=name=>joint(name).getWorldPosition(V())
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length
const milli=x=>Math.round(x*1000)
const degrees=angle=>Math.round(angle*1800/Math.PI)/10
const d=new Duel(),cmd=playRecording(d)
const stride=[],rightStride=[]
for(let frame=0;frame<3.31*60;frame++){
  const dt=d.step(STEP,cmd())+d.step(STEP,cmd())
  reed.root.position.set(d.p.x,d.p.y,d.p.z)
  reed.root.rotation.y=d.p.yaw
  reed.update(dt,d.p)
  if(frame>=2.22*60){
    stride.push(joint('L hand').position.z-joint('L upper arm').position.z)
    rightStride.push(joint('R hand').position.z)
  }
}

// Average the second half of a sustained guard. Compare the same point
// on the bevel to the animated chest, even when the torso turns.
reed.root.position.set(0,0,0)
reed.root.rotation.y=0
let time=0
const spans=[],offsets=[]
function pose(dt,s){
  time+=dt
  reed.update(dt,{combat:1,time,...s})
  reed.root.updateMatrixWorld(true)
}
function clip(action,ticks){
  for(let i=1;i<=ticks;i++){
    pose(STEP,{action,t:i*STEP})
    if(action==='guard'&&i>ticks/2){
      const centre=joint('spine').localToWorld(new Vector3(0,.255,0))
      offsets.push(Math.abs(edgeAt(reed,.49,V()).x-centre.x))
      const separation=point('L foot').sub(point('R foot'))
      spans.push(Math.hypot(separation.x,separation.z))
    }
  }
}
clip('idle',120)
const ready=reed.tip.getWorldPosition(V()).sub(point('R hand'))
clip('parry',17)
clip('guard',120)

// Sample by authored pose phase, so the comparison is independent of
// contact freezes and the non-linear time spent going into the strike.
clip('charge',120)
const duration=releaseDuration(1),tips=[]
for(let i=1;i<=94;i++){
  const dt=duration/100
  pose(dt,{action:'release',duration,t:i*dt,charge:1})
  tips[i]=reed.tip.getWorldPosition(V())
}
const delta=tips[56].clone().sub(tips[34])
const end=tips.slice(60)
const drift=Math.max(...end.map(v=>v.distanceTo(end[0])))
const result={
  run_rear_mm:milli(Math.min(...stride)),run_forward_mm:milli(Math.max(...stride)),
  arm_travel_mm:milli(Math.max(...stride)-Math.min(...stride)),
  sword_hand_pelvis_frame_mm:milli(Math.max(...rightStride)-Math.min(...rightStride)),
  tip_side_mm:milli(ready.x),tip_above_mm:milli(ready.y),tip_forward_mm:milli(ready.z),
  guard_spacing_mm:milli(mean(spans)),guard_offset_mm:milli(mean(offsets)),
  sweep_width_mm:milli(Math.abs(delta.x)),rise_degrees:degrees(Math.atan2(delta.y,-delta.x)),
  contact_ms:milli(releaseImpact(1)),finish_window_ms:milli(duration*.34),finish_drift_mm:milli(drift)
}
assert.ok(Object.values(result).every(Number.isFinite))
console.log(Object.keys(result).join(','))
console.log(Object.values(result).join(','))
