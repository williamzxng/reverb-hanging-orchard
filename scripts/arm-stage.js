import * as T from 'three'
import {createReed} from 'actors/reed.js'
import {Duel,STEP} from 'actors/duel.js'
import {batchRig} from 'actors/rig-batch.js'
import {litCopy,renderer,views} from './model-stage.js'

// Two synchronized studio angles. Drive the game with ordinary button
// events and stabilize on the root so the elbow can be watched in profile.
const duel=new Duel(),reed=createReed(),stage=litCopy(views['reed-front'][0])
const follow=new T.Group()
stage.add(follow)
follow.add(reed.root)
batchRig(stage,reed,(_parts,full)=>[full,full])
const width=960,height=718
const canvas=document.createElement('canvas')
canvas.width=2*width
canvas.height=height+66
const ctx=canvas.getContext('2d',{alpha:false})
const camera=new T.OrthographicCamera(-1,1,1,-1,.1,40)
camera.userData.detail=3
renderer.setSize(width,height)

const actions=new Map([[96,'parry'],[224,'press'],[313,'release'],[409,'press'],[413,'release'],
  [433,'press'],[438,'release'],[456,'press'],[460,'release']])
const up=new T.Vector3(0,1,0),aim=new T.Vector3()
const smooth=T.MathUtils.smoothstep
const time=n=>String(n).padStart(3,'0')
const frameNames=[[0,'At rest'],[37,'Ready'],[96,'Deflect'],[119,'Guard'],[166,'Settle'],[224,'Draw'],
  [264,'Hold'],[313,'Release'],[330,'Follow-through'],[409,'Cross cut'],[436,'Return cut'],[460,'Overhand'],[481,'Recover']]

let next=0
window.armFrame=frame=>{
  while(next<=frame){
    if(actions.has(next))duel.input(actions.get(next))
    const guard=next>=96&&next<166
    const dt=duel.step(STEP,{guard})+duel.step(STEP,{guard})
    const {p}=duel
    reed.root.position.set(p.x,p.y,p.z)
    reed.root.rotation.y=p.yaw
    follow.rotation.y=-p.yaw
    follow.position.copy(reed.root.position).multiplyScalar(-1).applyAxisAngle(up,-p.yaw)
    // The usual opponent is absent on this stage. Bring Reed into
    // fighting range once, so the gaps between actions use his ready pose.
    reed.update(dt,{...p,combat:smooth(next,35,65),windX:-1.22,windZ:-.36})
    next++
  }
  const beat=frameNames.findLast(([start])=>start<=frame)[1]
  const widen=smooth(frame,31,62)
  const slash=smooth(frame,270,319)*(1-smooth(frame,477,524))
  // Leave headroom for the raised point and keep the bottom of the
  // frame planted through the final step in both orthographic views.
  const lift=smooth(frame,425,461)*(1-smooth(frame,475,519))
  const size=2.16+.445*widen+.312*slash+.34*lift
  camera.top=size/2
  camera.bottom=-camera.top
  camera.right=size*width/(2*height)
  camera.left=-camera.right
  camera.updateProjectionMatrix()
  aim.set(-.083+.083*slash,.928+.167*widen-.053*slash+.17*lift,0)
  for(const [i,angle] of [Math.PI,-.742].entries()){
    camera.position.set(8*Math.sin(angle),.345,8*Math.cos(angle)).add(aim)
    camera.lookAt(aim)
    renderer.render(stage,camera)
    ctx.drawImage(renderer.domElement,i*width,66)
  }
  ctx.fillStyle='#1a1e1e'
  ctx.fillRect(0,0,canvas.width,66)
  ctx.fillStyle='#1418174a'
  ctx.fillRect(width-1,66,2,height)
  ctx.fillStyle='#efdfc7'
  ctx.font='600 22px "Helvetica Neue",Arial,sans-serif'
  ctx.textAlign='left'
  ctx.fillText('01     /     REAR',32,40)
  ctx.fillText('02     /     THREE-QUARTER',width+32,40)
  ctx.fillStyle='#f3bc73'
  ctx.textAlign='right'
  ctx.fillText(beat.toUpperCase(),width-31,40)
  ctx.font='21px "SFMono-Regular",ui-monospace,Menlo,monospace'
  ctx.fillStyle='#dbe0dd'
  ctx.fillText('F '+time(frame)+'    /    60 FPS',canvas.width-32,40)
  return canvas.toDataURL('image/jpeg',.968).split(',')[1]
}
