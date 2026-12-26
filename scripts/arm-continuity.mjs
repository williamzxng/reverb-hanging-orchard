// Check the King's whole approach and follow-through, including the arm that
// did not strike. Spin on the free arm is invisible to an impact-only audit.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {Vector3,Quaternion} from 'three'
import {Duel,STEP,moves,rightLead} from '../src/duel.js'
import {createKing} from '../src/king.js'
import {armSpan} from '../src/king-motion.js'
import {createReed} from '../src/reed.js'
import {edgeAt} from '../src/edge-contact.js'
import {stageFighters,contactFraction,catchFraction} from '../src/contact.js'
import {makeAir} from '../src/air.js'

const reed=createReed(),king=createKing(),pose=stageFighters(reed,king),air=makeAir()
const arms=['Left','Right'].map(side=>{
  const nodes=['upper ram','lower ram','wrist'].map(part=>king.root.getObjectByName(side+' '+part))
  return {nodes,last:nodes.map(()=>new Quaternion())}
})
const point=new Vector3(),marker=new Vector3(),pin=new Vector3(),end=new Vector3()
const degree=180/Math.PI
const rows=[]
function check(id,d,ticks,input){
  const peak=[0,0,0]
  let split=0,offset=0,miss=0,links=0,previous=null,frames=0
  pose(d,0)
  for(let i=0;i<ticks;i+=2){
    let dt=0
    for(let tick=i;tick<i+2;tick++)dt+=d.step(STEP,input(tick))
    air.update(d.time,1.85)
    d.p.windX=d.b.windX=air.wind.x
    d.p.windZ=d.b.windZ=air.wind.y
    pose(d,dt)
    const clash=d.rebuff||d.clash
    if(clash&&clash!==previous){
      const hand=d.rebuff||rightLead(clash.name)?king.rightHand:king.leftHand
      edgeAt(reed,d.rebuff?catchFraction:contactFraction,point)
      miss=Math.max(miss,hand.getWorldPosition(marker).distanceTo(point))
      links++
    }
    previous=clash
    for(const {nodes,last} of arms){
      const [a,b,w]=nodes
      for(let j=0;j<nodes.length;j++){
        if(frames)peak[j]=Math.max(peak[j],last[j].angleTo(nodes[j].quaternion))
        last[j].copy(nodes[j].quaternion)
      }
      pin.set(1,0,0).applyQuaternion(a.quaternion)
      split=Math.max(split,pin.angleTo(marker.set(1,0,0).applyQuaternion(b.quaternion)))
      for(const [from,to,len] of [[a,b,armSpan.upper],[b,w,armSpan.lower]]){
        end.set(0,-len*from.scale.y,0).applyQuaternion(from.quaternion).add(from.position)
        offset=Math.max(offset,end.distanceTo(to.position))
      }
    }
    frames++
  }
  // The rotation limits apply to successive 60 Hz samples, in rig space.
  const row={case:id,frames,contacts:links,upper_deg:peak[0]*degree,lower_deg:peak[1]*degree,
    wrist_deg:peak[2]*degree,pin_deg:split*degree,link_mm:offset*1000,hand_to_edge_mm:miss*1000}
  assert.ok(peak[0]<.85&&peak[1]<.85&&peak[2]<.56&&split*degree<.01&&offset<.0001&&miss<.012,JSON.stringify(row))
  rows.push(row)
}
function encounter(range,z,angle=0){
  const d=new Duel()
  Object.assign(d,{engaged:true,wakeTime:4,distance:range})
  Object.assign(d.b,{x:0,z,yaw:0})
  Object.assign(d.p,{x:range*Math.sin(angle),z:z+range*Math.cos(angle),yaw:Math.PI+angle})
  d.input('move')
  return d
}

for(const z of [-5,0])for(const [action,move] of Object.entries(moves))for(const phase of [0,1]){
  const ranges=action==='leap'?[2.1,8.4]:[1.83,3.22]
  for(const range of ranges)for(const side of [-1,0,1])for(const delay of ['break','hit','block',1,2,5,11]){
    const d=encounter(range,z)
    d.b.phase=phase
    d.bossMove(action)
    const hit=Math.ceil(move.contact*d.b.duration/STEP)
    check([action,z,phase,range,side,delay].join('/'),d,hit+60,tick=>{
      if(typeof delay==='number'&&tick===hit-delay)d.input('parry')
      if(delay==='break'&&tick===hit-1)d.guardHeat=99
      return {guard:delay==='block'||delay==='break',side:tick>hit-32?side:0}
    })
  }
}

for(const range of [1.82,2.53,3.1])for(const angle of [-1.15,-.78,-.32,0,.32,.78,1.15]){
  for(const hold of [0,8,13,16,30,68]){
    const d=encounter(range,-6.8,angle)
    Object.assign(d,{pattern:1,patience:3})
    check(['catch',range,angle,hold].join('/'),d,168,tick=>{
      if(tick===10)d.input('press')
      if(tick===10+hold)d.input('release')
      return {}
    })
  }
}
const columns=Object.keys(rows[0])
const totals=Object.fromEntries(columns.slice(1).map(k=>[k,k==='frames'||k==='contacts'
  ?rows.reduce((n,r)=>n+r[k],0):Math.max(...rows.map(r=>r[k]))]))
assert.equal(totals.contacts,726,'Expected 600 blocks or deflections and 126 catches')
console.log({trials:rows.length,...totals})
if(process.argv.includes('--csv')){
  const hash=createHash('sha256').update(readFileSync('dist/REVERB.html')).digest('hex').slice(0,16)
  const records=rows.map(row=>[hash,...columns.map(k=>k==='case'?row[k]:+row[k].toFixed(5))])
  writeFileSync('captures/process/arm-continuity.csv',[['build',...columns],...records].map(r=>r.join(',')).join('\n')+'\n')
}
