import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Scene } from 'three'
import { Duel, moves, STEP, END_TIME } from '../src/duel.js'
import { lensCue } from '../src/optics.js'
import { actionRibbons } from '../src/ribbons.js'
import { playRecording, recording } from '../src/replay.js'

function match(close=false){
  const events=[]
  const d=new Duel((name,detail)=>events.push({name,detail,at:d.time}))
  if(close){
    d.p.z=2.54
    d.b.x=d.b.z=d.b.yaw=0
    d.engaged=true
    d.pattern=1
    d.patience=3
    d.wakeTime=4
  }
  const count=name=>events.filter(e=>e.name===name).length
  function run(n=1,input={}){
    for(let i=0;i<n;i++)d.step(STEP,input)
  }
  const until=(check,limit=360)=>{
    for(let i=0;i<limit&&!check();i++)run()
    assert.ok(check(),JSON.stringify({p:d.p.action,b:d.b.action,events:events.slice(-4)}))
  }
  return {d,count,events,run,until}
}

test('a tap during the initial lift swings once and a hold waits for release',()=>{
  for(const hold of [0,5,12,16,24,60,180]){
    const {d,count,run,events}=match()
    d.input('press')
    run(hold)
    if(hold>20){
      assert.equal(d.p.action,'charge')
      assert.equal(count('cut'),0)
      assert.equal(count('charged'),Number(hold===180))
    }
    d.input('release')
    run(190)
    assert.equal(count('draw'),1)
    assert.equal(count('cut'),1)
    assert.equal(count('charge'),Number(hold>20))
    const power=events.find(e=>e.name==='release')?.detail
    if(hold===60)assert.ok(power>.66&&power<.73)
    if(hold===180)assert.equal(power,1)
    assert.equal(d.p.action,'idle')
    assert.equal(d.held,false)
  }
})

test('a held opener leaves no old crescent hanging at the scabbard, then releases a long wake',()=>{
  const scene=new Scene(),king={root:new Object3D()}
  const reed={tip:new Object3D(),hilt:new Object3D()}
  const trail=actionRibbons(scene,reed,king)
  const mesh=scene.children[0]
  const {d,run}=match()
  d.input('press')
  for(let i=0;i<144;i++){
    run()
    reed.tip.position.set(.01*i,1,0)
    trail.update(STEP,d.time,d,false)
    assert.equal(mesh.visible,false)
  }
  d.input('release')
  for(let i=0;i<24;i++){
    run()
    reed.tip.position.set(.075*i,1,0)
    trail.update(STEP,d.time,d,false)
  }
  assert.ok(mesh.visible&&mesh.geometry.drawRange.count>0)
  assert.ok(mesh.geometry.attributes.weight.getX(0)>1)
  run(90)
  trail.update(.75,d.time,d,false)
  assert.equal(mesh.visible,false)
})

test('a fully seated draw beats the read and the stagger opening rewards it',()=>{
  const damage=[]
  for(const stagger of [false,true]){
    const {d,run,count,until}=match(true)
    if(stagger)d.stagger()
    d.input('press')
    run(136)
    assert.equal(count('brace'),0)
    assert.equal(d.p.charge,1)
    assert.equal(d.b.hp,100)
    d.input('release')
    until(()=>count('critical')===1)
    assert.ok(d.hitstop>.13)
    assert.equal(d.kingParries,0)
    damage.push(100-d.b.hp)
    run(180)
    assert.equal(count('cut'),1)
  }
  assert.ok(damage[0]>11&&damage[1]>damage[0]*1.45)
})

for(const defense of ['parry','roll','jump'])test('a '+defense+' cancels a held charge without a delayed release',()=>{
  const {d,count,run}=match()
  d.input('press')
  run(70)
  assert.equal(d.p.action,'charge')
  d.input(defense)
  run()
  assert.equal(d.p.action,defense)
  d.input('release')
  run(160)
  assert.equal(count('cancelCharge'),1)
  assert.equal(count('release')+count('cut'),0)
})

test('a hit interrupts a held charge and relinquishes the button',()=>{
  const {d,run,count}=match(true)
  d.bossMove('sweep')
  d.input('press')
  run(110)
  assert.equal(d.p.action,'hurt')
  assert.equal(d.held,false)
  assert.equal(count('cancelCharge'),1)
  d.input('release')
  run(100)
  assert.equal(count('cut'),0)
})

for(const defense of ['parry','roll','jump'])test('the King catches a frontal cut and '+defense+' buffers during recoil',()=>{
  const {d,count,run,until}=match(true)
  d.input('press')
  run(8)
  d.input('release')
  until(()=>d.kingParries===1)
  assert.equal(d.p.action,'recoil')
  assert.equal(d.b.hp,100)
  assert.ok(d.hitstop>.1)
  assert.equal(count('brace'),1)
  d.input(defense==='roll'?'jump':'roll')
  d.input(defense)
  const tick=d.time
  run(8)
  assert.equal(d.time,tick)
  until(()=>d.p.action===defense)
  assert.ok(d.time-tick>=.21)
  until(()=>count('windup')===1)
  // A neutral roll retreats beyond the reach of the queued backhand.
  if(defense==='roll'){
    assert.ok(d.distance>5.8)
    assert.equal(d.b.action,'leap')
  }else{
    assert.equal(d.b.action,'backhand')
    assert.deepEqual(d.seq,['hammer'])
  }
})

test('a feint cannot loop the King in catch without a real exchange',()=>{
  const {d,run,count,until}=match(true)
  d.input('attack')
  until(()=>count('brace')===1)
  d.input('parry')
  run()
  assert.equal(d.p.action,'parry')
  until(()=>d.b.action==='idle')
  d.input('attack')
  until(()=>count('windup')===1)
  assert.equal(count('brace'),1)
  assert.equal(d.kingParries,0)
  assert.ok(d.b.hp<100)
})

test('the three optical apertures signal contact on the same clock for every swing',()=>{
  for(const [action,move] of Object.entries(moves))for(const speed of [1,.93]){
    const duration=move.duration*speed
    const cue=(lead,hit=false,reduced=false)=>lensCue({action,duration,t:duration*move.contact-lead,hit},reduced)
    assert.equal(cue(.36),0)
    assert.ok(cue(.29)>.2)
    assert.equal(cue(.18),1)
    assert.equal(cue(.18,true),0)
    assert.ok(cue(.18,false,true)<.5&&cue(.29,false,true)>0)
    assert.equal(cue(0),0)
  }
  for(const action of ['catch','stagger','dead','idle'])assert.equal(lensCue({action}),0)
})

test('the last airborne hit carries the full height into a continuous fall',()=>{
  const {d,run}=match(true)
  d.bossMove('leap')
  d.b.y=1.19
  d.b.hp=1
  d.input('move')
  d.deal(8,0)
  assert.equal(d.state,'won')
  assert.equal(d.b.y,1.19)
  let previous=d.b.y
  for(let i=0;i<100;i++){
    run()
    assert.ok(d.b.y<=previous&&previous-d.b.y<.06)
    previous=d.b.y
  }
  assert.equal(d.b.y,0)
  assert.ok(d.distance>3.75)
})

for(const win of [true,false])test('the '+(win?'victory':'loss')+' sequence plays its contact markers once, in order',()=>{
  const {d,events,run}=match()
  const tick=win?playRecording(d):()=>({forward:!d.engaged?1:0})
  if(!win)d.input('move')
  for(let i=0;i<4400&&d.state!== (win?'won':'lost');i++)d.step(STEP,tick())
  assert.equal(d.state,win?'won':'lost')
  if(win){
    assert.ok(d.elapsed>=30&&d.elapsed<=35)
    assert.equal(d.kingParries,recording.kingParries)
  }
  const time=d.elapsed
  const end=events.length
  d.input('attack')
  run(Math.ceil((END_TIME[d.state]+.25)/STEP))
  const expected=win?['plant','lastPalm','flick','buckle','collapse','shutdown','sheathe']:['knee','lastGrip','fall']
  assert.deepEqual(events.slice(end).map(e=>e.name),expected)
  assert.equal(d.elapsed,time)
  d.reset()
  assert.equal(d.kingParries,0)
  assert.equal(d.exitPath,null)
  assert.equal(d.overTime,0)
})
