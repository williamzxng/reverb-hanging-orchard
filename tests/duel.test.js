import test from 'node:test'
import assert from 'node:assert/strict'
import { Duel, moves, STEP } from '../src/duel.js'

// Drive only the public inputs. Timeouts count simulation steps, including hit stop.
function match() {
  const events=[]
  const duel=new Duel((name,move)=>events.push({name,move}))
  function until(done,controls={},seconds=5) {
    for(let i=0;i<Math.ceil(seconds/STEP);i++) {
      if(done()) return
      duel.step(STEP,typeof controls==='function'?controls():controls)
    }
    assert.fail(`Timeout at ${duel.time.toFixed(2)} s waiting for ${done}. Last events ${events.slice(-5).map(e=>e.name)}`)
  }
  const heard=name=>events.some(e=>e.name===name)
  return {duel,until,heard,events}
}

function opening() {
  const m=match()
  const {duel,until}=m
  duel.input('attack')
  until(()=>duel.engaged,{forward:1})
  until(()=>duel.b.action==='leap')
  return m
}

function toContact(duel) {
  const b=duel.b, move=moves[b.action]
  return move&&!b.hit?move.contact*b.duration-b.t:Infinity
}

test('Reed closes distance with forward input and an out-of-range cut misses',()=>{
  const {duel,until,heard}=match()
  const start=duel.distance
  assert.equal(duel.state,'ready')
  duel.input('attack')
  until(()=>heard('cut'))
  assert.equal(duel.b.hp,100)
  assert.equal(heard('hit'),false)
  until(()=>duel.engaged,{forward:1})
  assert.ok(duel.distance<start)
  assert.ok(duel.p.speed>0)
  assert.ok(heard('awake'))
})

test('the first leap takes off, locks onto Reed and hits once on landing',()=>{
  const {duel,until,heard,events}=opening()
  const start=duel.distance
  until(()=>heard('jump'))
  until(()=>duel.b.y>1)
  assert.equal(duel.p.hp,100)
  until(()=>heard('impact'))
  assert.ok(duel.b.y<.01)
  assert.ok(duel.distance<start && duel.distance<=moves.leap.range)
  assert.equal(duel.p.hp,100-moves.leap.damage)
  assert.ok(heard('hurt'))
  until(()=>duel.b.action!=='leap')
  assert.equal(events.filter(e=>e.name==='impact'&&e.move==='leap').length,1)
  assert.equal(events.filter(e=>e.name==='hurt').length,1)
})

for (const cut of [false,true]) test('holding forward '+(cut?'while attacking ':'')+'brakes before the landing and keeps Reed in front of the King',()=>{
  const {duel,until,heard}=match()
  const run={forward:1}
  duel.input('attack')
  until(()=>heard('jump'),run,7)
  assert.ok(duel.p.speed>0)
  if(cut)duel.input('attack')
  const dx=duel.p.x-duel.b.x,dz=duel.p.z-duel.b.z
  const length=Math.hypot(dx,dz)
  // Measure separation along the initial approach so even a brief crossover fails.
  until(()=>{
    const gap=((duel.p.x-duel.b.x)*dx+(duel.p.z-duel.b.z)*dz)/length
    assert.ok(gap>1.7,`Reed crowded the landing at ${gap.toFixed(2)} m`)
    return heard('impact')
  },run)
  assert.ok(duel.p.speed<.1)
  assert.ok(heard('hurt'))
})

test('moving away after takeoff clears the locked landing without a roll',()=>{
  const {duel,until,heard}=opening()
  until(()=>heard('jump'))
  const {toX,toZ}=duel
  until(()=>heard('impact'),{forward:-1})
  assert.ok(Math.hypot(duel.b.x-toX,duel.b.z-toZ)<.01)
  assert.ok(duel.distance>moves.leap.range)
  assert.equal(duel.p.hp,100)
  assert.equal(heard('hurt'),false)
})

test('a timely deflect prevents damage and enables a critical counter',()=>{
  const {duel,until,heard}=opening()
  until(()=>toContact(duel)<.11)
  duel.input('parry')
  until(()=>heard('impact'))
  assert.ok(heard('deflect'))
  assert.equal(duel.parries,1)
  assert.equal(duel.p.hp,100)
  assert.ok(duel.pressure>0)
  const hp=duel.b.hp
  until(()=>duel.p.action==='idle')
  duel.input('attack')
  until(()=>heard('critical'))
  assert.ok(duel.b.hp<hp)
})

test('an attack pressed during deflect hit stop is buffered for one counter',()=>{
  const {duel,until,heard,events}=opening()
  until(()=>toContact(duel)<.11)
  duel.input('parry')
  until(()=>heard('deflect'))
  const time=duel.time
  const cuts=()=>events.filter(e=>e.name==='cut').length
  const previous=cuts()
  duel.input('attack')
  duel.step(STEP)
  assert.equal(duel.time,time)
  assert.equal(cuts(),previous)
  until(()=>heard('critical'))
  until(()=>duel.p.action==='idle')
  assert.equal(cuts(),previous+1)
})

test('an early held guard absorbs the blow and adds guard heat',()=>{
  const {duel,until,heard}=opening()
  duel.input('parry')
  until(()=>heard('impact'),{guard:true})
  assert.ok(heard('guard'))
  assert.equal(duel.p.hp,100)
  assert.ok(duel.guardHeat>0)
  assert.equal(duel.parries,0)
  assert.equal(heard('deflect'),false)
})

for(const guard of [false,true])test('an early '+(guard?'held':'released')+' parry respects guard input during recovery',()=>{
  const {duel,until,heard}=opening()
  until(()=>toContact(duel)<.24)
  duel.input('parry')
  until(()=>heard('impact'),{guard})
  assert.equal(heard('deflect'),false)
  assert.equal(heard('guard'),guard)
  assert.equal(heard('hurt'),!guard)
  assert.equal(duel.p.hp,guard?100:100-moves.leap.damage)
})

test('a second tap shortens the deflection window without granting a free guard',()=>{
  const {duel,until,heard}=opening()
  until(()=>toContact(duel)<.39)
  duel.input('parry')
  until(()=>toContact(duel)<.13)
  duel.input('parry')
  until(()=>heard('impact'))
  assert.equal(heard('deflect'),false)
  assert.equal(heard('guard'),false)
  assert.ok(heard('hurt'))
})

test('holding guard through repeated blows breaks guard and lets damage through',()=>{
  const {duel,until,heard,events}=opening()
  const hold={guard:true}
  duel.input('parry')
  until(()=>heard('guard'),hold)
  const heat=duel.guardHeat
  until(()=>events.filter(e=>e.name==='guard').length>=2,hold)
  assert.ok(duel.guardHeat>heat)
  assert.equal(duel.p.hp,100)
  until(()=>heard('broken'),hold)
  assert.equal(duel.guardHeat,0)
  assert.ok(duel.p.hp<100)
  assert.equal(duel.p.action,'hurt')
  assert.equal(duel.parries,0)
})

test('repairs are capped at full health, limited to three uses and replenished on restart',()=>{
  const {duel,until,events}=opening()
  const requestRepair=()=>{
    duel.input('repair')
    duel.step(STEP)
  }
  requestRepair()
  assert.equal(duel.repairs,3)
  // Take two blows before the first repair to exercise both the heal amount and the cap.
  until(()=>duel.p.hp<100)
  for(let remaining=3;remaining>=0;remaining--){
    const beforeHit=duel.p.hp
    until(()=>duel.p.hp<beforeHit && duel.p.action==='idle')
    const hp=duel.p.hp
    requestRepair()
    assert.equal(duel.repairs,Math.max(0,remaining-1))
    assert.equal(duel.p.hp,remaining>0?Math.min(100,hp+38):hp)
  }
  assert.equal(events.filter(e=>e.name==='repair').length,3)
  duel.reset()
  assert.equal(duel.repairs,3)
})

test('a side roll during the landing avoids damage without a deflect',()=>{
  const {duel,until,heard}=opening()
  until(()=>toContact(duel)<.11)
  const x=duel.p.x
  duel.input('roll')
  until(()=>heard('impact'),{side:1})
  assert.ok(heard('evade'))
  assert.ok(Math.abs(duel.p.x-x)>.1)
  assert.equal(duel.p.hp,100)
  assert.equal(duel.parries,0)
})

test('unguarded hits can kill Reed and reset returns to a fresh encounter',()=>{
  const {duel,until,heard}=opening()
  until(()=>duel.state==='lost',{},45)
  assert.ok(heard('lost'))
  assert.equal(duel.p.hp,0)
  assert.equal(duel.p.action,'dead')
  duel.reset()
  const fresh=new Duel()
  assert.equal(duel.state,'ready')
  assert.equal(duel.time,0)
  assert.equal(duel.engaged,false)
  assert.deepEqual(duel.p,fresh.p)
  assert.deepEqual(duel.b,fresh.b)
  for(const run of [duel,fresh]) {
    run.input('attack')
    run.step(STEP)
  }
  assert.deepEqual(duel.p,fresh.p)
})

test('an uninterrupted run can break posture, enter phase two and defeat the King',()=>{
  const {duel,until,heard,events}=opening()
  until(()=>duel.state!=='play',()=>{
    const eta=toContact(duel)
    if(eta<.11 && duel.p.action!=='parry') duel.input('parry')
    if(eta>.48 && duel.distance<2.7 && duel.p.action==='idle') duel.input('attack')
    return {forward:duel.distance>2.3 && duel.b.action!=='leap'?1:0}
  },60)
  assert.equal(duel.state,'won')
  assert.ok(duel.p.hp>0)
  assert.equal(duel.b.hp,0)
  assert.equal(duel.b.action,'dead')
  assert.ok(heard('deflect')&&heard('break')&&heard('phase')&&heard('critical'))
  assert.equal(events.filter(e=>e.name==='won').length,1)
})

test('jump preloads, carries running momentum, and buffers the return to guard',()=>{
  const {duel,until,events}=match()
  duel.input('move')
  until(()=>duel.p.speed>5,{forward:1})
  const z=duel.p.z
  duel.input('jump')
  until(()=>duel.p.t>.07&&duel.p.action==='jump',{forward:1})
  assert.equal(duel.p.y,0)
  until(()=>duel.p.airTime>.37,{forward:1})
  assert.ok(duel.p.y>1.17)
  assert.ok(duel.p.z<z-1.85)
  until(()=>duel.p.t>.62)
  duel.input('parry')
  until(()=>duel.p.action==='parry')
  assert.equal(duel.p.y,0)
  assert.equal(events.filter(e=>e.name==='launch').length,1)
  assert.equal(events.filter(e=>e.name==='land').length,1)
})

test('jump clears a low sweep and transitions into one descending strike',()=>{
  const {duel,until,events}=opening()
  until(()=>toContact(duel)<.1)
  duel.input('parry')
  until(()=>duel.b.action==='sweep'&&toContact(duel)<.39)
  duel.input('jump')
  until(()=>duel.p.y>1.1)
  duel.input('attack')
  until(()=>duel.b.hit)
  assert.ok(duel.p.y>1.14)
  assert.equal(duel.p.hp,100)
  assert.equal(duel.p.action,'attack')
  assert.equal(duel.p.phase,2)
  assert.ok(events.some(e=>e.name==='evade'&&e.move==='vault'))
  const hp=duel.b.hp
  until(()=>duel.p.y===0)
  assert.ok(duel.b.hp<hp)
  assert.equal(events.filter(e=>e.name==='land').length,1)
})

test('jump gives no blanket invulnerability to the overhead leap and finishes after recoil',()=>{
  const {duel,until}=opening()
  until(()=>toContact(duel)<.38)
  duel.input('jump')
  until(()=>duel.b.hit)
  assert.ok(duel.p.y>1)
  assert.equal(duel.p.action,'hurt')
  assert.equal(duel.p.hp,100-moves.leap.damage)
  until(()=>duel.p.y===0)
  assert.equal(duel.p.airTime,-1)
})

test('the last buffered defensive input wins without triggering the earlier dodge',()=>{
  const {duel,until,heard}=opening()
  until(()=>toContact(duel)<.10)
  duel.input('roll')
  duel.input('parry')
  until(()=>heard('deflect'))
  until(()=>duel.p.action==='idle')
  assert.equal(heard('roll'),false)
  assert.equal(duel.p.hp,100)
})

test('a forward roll passes a shoulder without crossing the King or snapping heading',()=>{
  const {duel,until,heard}=opening()
  until(()=>toContact(duel)<.10)
  duel.input('parry')
  until(()=>heard('deflect'))
  until(()=>duel.p.action==='idle')
  const {p,b}=duel
  let heading=p.yaw
  const x=p.x
  duel.input('roll')
  until(()=>{
    assert.ok(Math.abs(p.yaw-heading)<.27)
    heading=p.yaw
    assert.ok(duel.distance>=1.649)
    return heard('roll')&&p.action==='idle'
  },{forward:1})
  assert.ok(Math.abs(p.x-x)>2)
  assert.ok(Math.cos(p.yaw-Math.atan2(b.x-p.x,b.z-p.z))>.7)
})

test('retreating through melee range keeps the King in front of Reed',()=>{
  const {duel,until,heard}=opening()
  until(()=>toContact(duel)<.10)
  duel.input('parry')
  until(()=>heard('deflect'))
  until(()=>duel.p.action==='idle')
  const {p,b}=duel
  until(()=>{
    assert.ok(Math.cos(p.yaw-Math.atan2(b.x-p.x,b.z-p.z))>.95)
    return duel.distance>5.5
  },{forward:-1})
})

test('a moving cut builds speed and follows the chosen side',()=>{
  for(const side of [-1,1]){
    const {duel,until,heard}=match()
    const {p,b}=duel
    const aim=Math.atan2(b.x-p.x,b.z-p.z),start={x:p.x,z:p.z}
    duel.input('attack')
    duel.step(STEP,{side})
    assert.ok(Math.hypot(p.x-start.x,p.z-start.z)<.001)
    until(()=>heard('cut'),{side})
    const x=p.x-start.x,z=p.z-start.z
    assert.ok(x*Math.sin(aim)+z*Math.cos(aim)>.7)
    assert.ok(side*(z*Math.sin(aim)-x*Math.cos(aim))>.2)
    assert.equal(b.hp,100)
  }
})

test('the wider platform accepts flanks but excludes the tree and outer rail',()=>{
  for(const [z,edge] of [[-8,7.6],[-1.47,4.96],[2.6,4.96],[13,4.85]]){
    for(const sign of [-1,1]){
      const duel=new Duel()
      duel.input('move')
      duel.p.x=sign*12
      duel.p.z=z
      duel.step(STEP)
      const expected=sign<0&&edge===4.96?7.6:edge
      assert.ok(Math.abs(duel.p.x-sign*expected)<.001)
    }
  }
})

test('a roll pinned to either rail cannot compress the two bodies together',()=>{
  for(const edge of [-7.6,4.96]){
    const duel=new Duel()
    const {p,b}=duel
    p.z=b.z=2.6
    const direction=Math.sign(edge)
    p.x=edge
    b.x=edge-direction*1.75
    b.yaw=direction*Math.PI/2
    duel.input('roll')
    for(let i=0;i<65;i++){
      duel.step(STEP,{forward:-1})
      assert.ok(direction*p.x<=Math.abs(edge)+.001)
      assert.ok(duel.distance>=1.649)
    }
  }
})

test('a stagger keeps its original support even when a hit triggers overdrive',()=>{
  const duel=new Duel()
  duel.b.hp=52
  duel.stagger()
  duel.deal(8,0)
  assert.equal(duel.b.phase,1)
  assert.equal(duel.b.braceSide,0)
  for(const [attack,side] of [['slam',1],['sweep',-1],['backhand',1]]){
    duel.bossMove(attack)
    duel.stagger()
    assert.equal(duel.b.braceSide,side)
    assert.equal(duel.b.duration,2.24)
  }
})
