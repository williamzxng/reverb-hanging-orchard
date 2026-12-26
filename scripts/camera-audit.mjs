// Offline, 16:9 at 60 Hz. Test the live camera and both articulated meshes.
// The small allowance at the end of each ray is the light's own aperture.
// This cannot measure obscuration by foliage, bloom or deliberate impact shake.
import {writeFileSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Raycaster,Vector3} from 'three'
import {Duel,STEP,moves} from '../src/duel.js'
import {createFollow} from '../src/render.js'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {makeOptics} from '../src/optics.js'
import {stageFighters} from '../src/contact.js'

const cases=[]
for(const start of [0,-1,1]){
  for(const [forward,side] of [[1,0],[0,-1],[0,1],[1,-1],[1,1],[0,0],[-1,0],[-1,1],[-1,-1]]){
    for(const action of ['','parry','jump','roll'])cases.push({start,forward,side,action})
  }
}
for(let seed=1;seed<=160;seed++)cases.push({seed,start:seed%3-1})

const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
const eye=king.eye,helm=reed.root.getObjectByName('Reed • helm')
const optics=makeOptics()
optics.bind(eye)
const solids=[]
for(const root of [reed.root,king.root])root.traverse(m=>{
  if(m.isMesh&&!m.material.transparent&&!m.material.isShaderMaterial&&!m.userData.deformed)solids.push(m)
})
const ray=new Raycaster(),screen=new Vector3(),target=new Vector3(),direction=new Vector3()
const visible=camera=>{
  optics.update(camera)
  if(optics.uniforms.lensEnergy.value<.3)return false
  king.root.updateMatrixWorld(true)
  reed.root.updateMatrixWorld(true)
  for(const aperture of eye.userData.sensors){
    target.copy(aperture).applyMatrix4(eye.parent.matrixWorld)
    ray.set(camera.position,direction.subVectors(target,camera.position).normalize())
    ray.far=target.distanceTo(camera.position)-.085
    if(!ray.intersectObjects(solids,false).length)return true
  }
  return false
}
const build=createHash('sha256').update(readFileSync('dist/REVERB.html')).digest('hex').slice(0,16)
const rows=[['build','trial','start_side','forward','side','action','seed','move','impact_frame','result','cue_frames','visible_frames','earliest_visible_ms']]
let outside=0,inFrame=0,missed=0,min=Infinity
function trial(index,spec){
  const camera=new PerspectiveCamera(52,16/9,.115,910),follow=createFollow(camera)
  let frame=0,next=0,input,when=Infinity,cue,seed=spec.seed
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const events=[]
  const d=new Duel((name,kind)=>{
    events.push(name)
    if(name==='windup')cue={kind,frames:0,ok:0,lead:0}
    if(name==='glint')when=frame+10
  })
  d.input('move')
  follow.update(d,0,true)
  while(frame<21*60&&d.state==='play'){
    if(!d.engaged)input={forward:1,side:spec.start}
    else{
      if(spec.seed){
        if(frame>=next){
          next=frame+(random()*.92+.24)*60
          const y=random(),x=random(),a=random()
          input={forward:y<.67?1:y<.80?-1:0,side:x<.33?1:x<.70?-1:0}
          if(a<.72)d.input(a<.29?'attack':a<.43?'jump':'roll')
        }
      }else input=spec
      if(frame>=when){
        const key=spec.seed?(random()>.17?'parry':'roll'):spec.action
        if(key)d.input(key)
        when=Infinity
      }
    }
    events.length=0
    const dt=d.step(STEP,input)+d.step(STEP,input)
    follow.update(d,1/60)
    camera.updateMatrixWorld()
    stage(d,dt)
    if(d.engaged){
      helm.localToWorld(screen.set(0,.082,0)).project(camera)
      const safe=Math.abs(screen.x)<=.88&&Math.abs(screen.y)<=.87
      eye.getWorldPosition(screen).project(camera)
      if(!safe||Math.abs(screen.x)>.91||Math.abs(screen.y)>.89)outside++
      else inFrame++
      const {b}=d,m=moves[b.action]
      const left=m&&!b.hit?m.contact*b.duration-b.t:Infinity
      if(left<.32&&left>.1){
        cue.frames++
        if(visible(camera)){
          cue.ok++
          cue.lead=Math.max(cue.lead,left)
        }
      }
      if(events.includes('impact')){
        min=Math.min(min,cue.ok)
        if(cue.ok<4){
          missed++
          console.error('Occluded warning',{index,spec,frame,...cue})
        }
        const result=events.find(e=>['hurt','deflect','evade','guard'].includes(e))||'miss'
        const {start,forward,side,action,seed}=spec
        rows.push([build,index,start,forward,side,action,seed,cue.kind,frame,result,cue.frames,cue.ok,Math.round(cue.lead*1000)])
      }
    }
    frame++
  }
}
for(const [i,spec] of cases.entries())trial(i,spec)
console.log({build,trials:cases.length,attacks:rows.length-1,inFrame,outside,missed,min})
assert.ok(rows.length>1000)
assert.equal(outside,0,'The centre of a helmet or eye left the framing margin.')
assert.equal(missed,0,'A complete attack left fewer than four clear warning frames.')
if(process.argv.includes('--csv'))writeFileSync('captures/camera-audit.csv',rows.map(row=>row.join(',')).join('\n')+'\n')
