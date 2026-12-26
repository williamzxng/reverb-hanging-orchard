import test from 'node:test'
import assert from 'node:assert/strict'
import {Duel,STEP,moves} from '../src/duel.js'

function match(){
  const events=[]
  const d=new Duel(name=>events.push(name))
  function run(ticks,input={}){
    for(let i=0;i<ticks;i++)d.step(STEP,input)
  }
  return {d,run,count:name=>events.filter(e=>e===name).length}
}

for(const defense of ['parry','roll','jump']){
  test(defense+' cancels a draw when strike is released on the same tick, in either order',()=>{
    for(const hold of [60,90])for(const commands of [[defense,'release'],['release',defense]]){
      const {d,run,count}=match()
      d.input('press')
      run(hold)
      assert.equal(d.p.action,'charge')
      for(const command of commands)d.input(command)
      run(1)
      assert.equal(d.p.action,defense)
      run(150)
      assert.equal(count('cancelCharge'),1)
      assert.equal(count('release')+count('cut'),0)
      assert.equal(d.held,false)
    }
  })
}

test('releasing into a deflection answers the first landing even at full charge',()=>{
  const {d,run,count}=match()
  d.input('move')
  const lead=()=>d.b.action==='leap'?moves.leap.contact*d.b.duration-d.b.t:Infinity
  for(let i=0;i<420&&lead()>.90;i++)run(2,{forward:1})
  d.input('press')
  for(let i=0;i<60&&lead()>.18;i++)run(2,{forward:1})
  assert.equal(d.p.charge,1)
  d.input('release')
  d.input('parry')
  run(32,{forward:1})
  assert.equal(count('deflect'),1)
  assert.equal(d.p.hp,100)
})

test('a release already in motion still commits the cut',()=>{
  const {d,run,count}=match()
  d.input('press')
  run(90)
  d.input('release')
  run(1)
  d.input('parry')
  run(120)
  assert.equal(count('cut'),1)
  assert.equal(count('cancelCharge')+count('raise'),0)
})

test('a held strike survives early recovery, fires once and returns to a held guard',()=>{
  for(const action of ['roll','parry','repair','attack'])for(const guard of [false,true]){
    const {d,run,count}=match()
    if(action==='repair')d.p.hp=60
    d.input(action)
    run(6,{guard})
    assert.equal(d.p.action,action)
    d.input('press')
    run(180,{guard})
    assert.equal(d.p.action,'charge',action)
    assert.equal(d.p.charge,1)
    assert.equal(count('cut'),Number(action==='attack'))
    d.input('release')
    run(180,{guard})
    assert.equal(count('draw'),1+Number(action==='attack'))
    assert.equal(count('cut'),count('draw'))
    assert.equal(count('release'),1)
    assert.equal(d.p.action,guard?'guard':'idle')
  }
})

test('only an unexpired tap survives the roll, and cancelling clears a pending hold',()=>{
  for(const [tick,finish,cuts] of [[6,'release',0],[42,'release',1],[42,'cancelHold',0],[42,'clearQueue',0]]){
    const {d,run,count}=match()
    d.input('roll')
    run(tick)
    d.input('press')
    run(5)
    if(finish==='release')d.input('release')
    else d[finish]()
    run(180)
    assert.equal(count('cut'),cuts)
    assert.equal(d.p.action,'idle')
  }
})

test('a held descending cut consumes the press before landing',()=>{
  const {d,run,count}=match()
  d.input('jump')
  run(12)
  d.input('press')
  run(200)
  assert.equal(count('draw'),1)
  assert.equal(count('cut'),1)
  assert.equal(count('charge'),0)
  assert.equal(d.p.action,'idle')
})
