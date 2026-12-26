// Offline contact review only. Run with Node. No gameplay, asset or capture writes.
//   node scripts/contact-audit.mjs 60
//   node scripts/contact-audit.mjs 30 --sweep
//   node scripts/contact-audit.mjs 120 --json
// Event frames are zero based at the given rate. Projected positions are in 1024 x 576.
// Distances are mm from the centre of the visual curve and FX to solid King triangles.
// Corrections are in metres in Reed's root space. The renderer can introduce tiny
// differences from weather, shader displacement and camera FX. No clipping inferred.
import {armorProbe} from './armor-probe.mjs'
import {Vector3,PerspectiveCamera,Vector4,Vector2,Scene} from 'three'
import {createKing} from '../src/king.js'
import {createReed} from '../src/reed.js'
import {stageFighters} from '../src/contact.js'
import {createFX} from '../src/fx.js'
import {playRecording,recording} from '../src/replay.js'
import {Duel,STEP} from '../src/duel.js'
import {createFollow} from '../src/render.js'

import assert from 'node:assert/strict'

const args=process.argv.slice(2)
const csv=args.includes('--csv')
const hz=Number(args.find(a=>/^\d+$/.test(a))||60),ticks=Math.round(1/STEP/hz)
if(Math.abs(ticks*hz*STEP-1)>1e-8)throw new Error('Use a divisor of 120 Hz, for example 30, 60, 120.')
const sweep=args.includes('--sweep'),json=args.includes('--json')
const impacts=new Set(['hit','critical','deflect','guard','repel'])
function tick(duel,input){
  let elapsed=0
  for(let i=0;i<ticks;i++)elapsed+=duel.step(STEP,input())
  return elapsed
}
function schedule(){
  const out=[]
  let frame=0
  const duel=new Duel((name,detail)=>{if(impacts.has(name))out.push({frame,name,detail})})
  const input=playRecording(duel)
  for(;frame<(recording.finalFrame/60+2)*hz&&duel.overTime<.45;frame++)tick(duel,input)
  return out
}
const marks=schedule()
const r=createReed(),k=createKing(),stage=stageFighters(r,k)
const camera=new PerspectiveCamera(52,16/9,.115,910),follow=createFollow(camera)
const events=[],d=new Duel((name,detail)=>events.push([name,detail])),cmd=playRecording(d)
const scene=new Scene(),air={uniforms:{age:{value:0},pressureRing:{value:new Vector4()},clashGlow:{value:new Vector4()},impactWave:{value:new Vector4()}},wind:new Vector2(-1,.28)},fx=createFX(scene,r,k,air)
const point=a=>a.getWorldPosition(new Vector3()),helm=r.root.getObjectByName('Reed • helm')
const pixel=a=>{const v=a.clone().project(camera);return [Math.round((1+v.x)*512),Math.round((1-v.y)*288)]}
const {refresh,nearest}=armorProbe(r,k,pixel)
const results=[]
follow.update(d,0,true)
for(let frame=0;frame<(recording.finalFrame/60+2)*hz&&d.overTime<.45;frame++){
  const advanced=tick(d,cmd)
  stage(d,advanced);air.uniforms.age.value=d.time
  let event,spot
  for(const [name,detail] of events){
    fx.event(name,detail)
    if(impacts.has(name)){
      event={frame,name,detail}
      spot=new Vector3().copy(air.uniforms.clashGlow.value)
    }
    const shake={repel:.78,critical:detail==='charged'?1.13:detail==='counter'?.85:.66,hit:detail===2?.54:.31,heave:.17,brake:.32,impact:['leap','slam'].includes(detail)?.65:0,deflect:['leap','slam'].includes(detail)?1.16:1,evade:.12,land:.22,break:.98,won:.9}[name]
    if(shake)follow.shake(shake)
  }
  fx.update(1/hz,d.time,d);follow.update(d,1/hz);camera.updateMatrixWorld()
  const mark=event||(sweep&&marks.find(c=>frame>=c.frame-.1*hz&&frame<c.frame+.2*hz))
  if(mark){
    refresh()
    r.hilt.parent.updateWorldMatrix(true,false)
    // Matches the 29 cross-sections of the in-game mesh, omitting thickness.
    const blade=Array.from({length:29},(_,j)=>{
      const t=j/28
      return new Vector3(0,.118*t*t,.113+.998*t).applyMatrix4(r.hilt.parent.matrixWorld)
    })
    const row={frame,ct:mark.frame,name:mark.name,detail:mark.detail,boss:d.b.action,phase:d.p.phase,reach:+d.distance.toFixed(3),u:+(d.p.t/d.p.duration).toFixed(3),...nearest(blade),...spot?{spark:nearest([spot]),helm:pixel(point(helm))}:{}}
    results.push(row)
    if(json)console.log(JSON.stringify(row))
  }
  events.length=0
}
// Independent of the in-game query. All 28 centreline segments are
// tested against actual solid triangles, including narrow hinge covers.
if(csv){
  for(const row of results)if(row.spark){
    const {frame,name,detail,boss,mesh,dist,spark}=row
    console.log([hz,frame,(frame/hz).toFixed(4),name,detail,boss,mesh,dist,spark.dist].join(','))
  }
}
if(!json&&!csv){
  console.log(hz+' Hz, zero-based frames. Both contact columns in mm to nearest solid triangle. px uses a 1024 x 576 projection.')
  const rows=results.filter(v=>v.spark).map(v=>{
    const w=results.filter(x=>x.ct===v.ct).sort((x,y)=>x.dist-y.dist||Math.abs(x.frame-v.ct)-Math.abs(y.frame-v.ct))[0]
    return {frame:v.frame,kind:[v.name,v.detail].filter(x=>x!=null).join(' '),boss:v.boss,edge:v.dist,spark:v.spark.dist,px:v.spark.px,closest:v.mesh,correction:v.delta.join(','),...sweep?{best:w.dist,at:w.frame}:{}}
  })
  console.table(rows)
  for(const key of ['edge','spark']){
    const hits=rows.filter(x=>!/deflect|guard|repel/.test(x.kind)),parries=rows.filter(x=>/deflect|guard|repel/.test(x.kind))
    for(const [label,list] of [['strikes',hits],['guards and parries',parries]])if(list.length){
      const sorted=list.map(x=>x[key]).sort((a,b)=>a-b),mid=Math.floor(sorted.length/2)
      const median=sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2
      console.log(key,label,'n',sorted.length,'median',median,'mm, worst',sorted.at(-1),'mm, within 20 mm',sorted.filter(n=>n<=20).length)
    }
  }
}

if(args.includes('--check')){
  const hits=results.filter(v=>v.spark)
  assert.equal(d.state,'won')
  assert.equal(hits.length,marks.length)
  assert.equal(hits.filter(h=>h.name==='deflect').length,recording.parries)
  assert.equal(hits.filter(h=>h.name==='repel').length,recording.kingParries)
  assert.ok(hits.some(h=>h.name==='critical'))
  for(const hit of hits){
    assert.ok(hit.dist<=20 && hit.spark.dist<=10,
      'Contact drift at '+hz+' Hz, frame '+hit.frame+' ('+hit.dist+' mm edge, '+hit.spark.dist+' mm spark)')
  }
}
