import test from 'node:test'
import assert from 'node:assert/strict'
import {Duel,STEP,releaseImpact,strikeETA} from '../src/duel.js'

test('the draw compresses to contact with a full follow-through and a single hit',()=>{
  for(const hold of [22,32,45,70,100]){
    const events=[]
    const duel=new Duel(e=>events.push(e)),p=duel.p
    duel.input('press')
    for(let i=0;i<hold;i++)duel.step(STEP)
    duel.input('release')
    duel.step(STEP)
    assert.equal(p.action,'release')
    const origin=p.z,impact=releaseImpact(p.charge)
    if(hold===100)assert.equal(impact,10*STEP)
    assert.ok(impact>=10*STEP&&impact<=16*STEP)
    const ticks=Math.ceil(impact/STEP-1e-8)
    for(let tick=0;tick<ticks;tick++){
      assert.ok(strikeETA(p)>0)
      assert.equal(p.hit,false)
      const previous=p.t
      duel.step(STEP)
      assert.ok(p.t>previous)
    }
    assert.equal(p.hit,true)
    assert.ok(Math.abs(p.t/p.duration-.43)<1e-6)
    assert.ok(strikeETA(p)<=1e-8)
    const travel=origin-p.z
    assert.ok(travel>.89&&travel<2.1)
    if(hold===100)assert.ok(travel>1.9)
    let recovery=0
    while(p.action==='release'&&recovery<80){duel.step(STEP);recovery++}
    assert.equal(p.action,'idle')
    assert.ok(recovery*STEP>.25&&recovery*STEP<.33)
    assert.deepEqual(events.filter(n=>['release','cut'].includes(n)),['release','cut'])
  }
})

test('a new guard has a single lift even when a held input survives recovery',()=>{
  for(const initial of ['parry','roll','attack',null]){
    const sounds=[]
    const duel=new Duel((name,detail)=>{if(name==='raise')sounds.push(detail)})
    duel.input(initial||'move')
    for(let i=0;i<92;i++)duel.step(STEP,{guard:true})
    assert.equal(duel.p.action,'guard')
    assert.deepEqual(sounds,[initial==='parry'?undefined:'resume'])
    duel.step(STEP)
    assert.equal(duel.p.action,'idle')
    duel.input('parry')
    for(let i=0;i<70;i++)duel.step(STEP,{guard:true})
    assert.equal(sounds.length,2)
  }
})
