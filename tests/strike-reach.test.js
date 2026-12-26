import test from 'node:test'
import assert from 'node:assert/strict'
import {DoubleSide,Raycaster,Vector3} from 'three'
import {createKing} from '../src/king.js'
import {createReed} from '../src/reed.js'
import {AIR_SECONDS,Duel,moves,STEP} from '../src/duel.js'
import {stageFighters} from '../src/contact.js'
import {edgeAt} from '../src/edge-contact.js'
import {armorProbe} from '../scripts/armor-probe.mjs'

// An empty-space miss can leave the spark exactly on the tip. Check
// against both the deforming character pose and solid armour triangles.
function impactProbe(king,reed){
  const meshes=[],ray=new Raycaster(),point=new Vector3()
  const axes=[new Vector3(1,0,0),new Vector3(0,1,0),new Vector3(0,0,1)]
  king.root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.material.transparent||mesh.material.isShaderMaterial||mesh.userData.deformed)return
    mesh.material.side=DoubleSide
    meshes.push(mesh)
  })
  return ()=>{
    const spark=reed.strike.point
    king.root.updateMatrixWorld(true)
    ray.far=.012
    assert.ok(axes.some(axis=>{
      ray.set(point.copy(spark).addScaledVector(axis,-.006),axis)
      return ray.intersectObjects(meshes,false).length>0
    }),'Impact in the gap between the legs')
    let gap=Infinity
    for(let i=0;i<=84;i++)gap=Math.min(gap,edgeAt(reed,i/84,point).distanceTo(spark))
    assert.ok(gap<.041,'Spark detached from moving blade by '+gap+' m')
  }
}

for(const hz of [30,60,120])test(`repeated taps follow the rising King and the next upright stance at ${hz} Hz`,()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const checkImpact=impactProbe(king,reed)
  const bone=name=>reed.root.getObjectByName('Reed • '+name)
  const grip=bone('R hand'),support=bone('L hand'),hips=bone('pelvis')
  const slot=new Vector3(),hand=new Vector3()
  const duel=new Duel(),stride=120/hz
  const {p,b}=duel
  let next=-1,release=-1,priorHeight,dt=0
  const returns=[]
  duel.input('move')
  for(let i=0;i<960;i++){
    if(next<0&&duel.distance<3.31)next=i
    if(i===next){
      duel.input('press')
      release=i+8
      next+=20
    }
    if(i===release)duel.input('release')
    dt+=duel.step(STEP,{forward:1})
    if(i%stride!==stride-1)continue
    stage(duel,dt)
    if(!dt)continue
    dt=0
    if(p.action==='attack'&&p.phase===1&&priorHeight!==undefined){
      assert.ok(Math.abs(priorHeight-hips.position.y)<.086*stride,'Trailing knee popped')
    }
    priorHeight=hips.position.y
    if(b.hitAge!==0||p.action!=='attack')continue
    checkImpact()
    grip.localToWorld(slot.set(0,0,-.132))
    assert.ok(slot.distanceTo(support.getWorldPosition(hand))<.005,'Support hand left the grip')
    if(p.phase===1)returns.push(b.y>1?'rising':b.action)
  }
  assert.deepEqual(returns,['rising','idle'])
})

test('wide cuts under the vault miss cleanly, with low and descending targets still reachable',()=>{
  function contact(phase,range,kingY,reedY,beat,z){
    const events=[],d=new Duel(name=>events.push(name))
    d.input('move')
    d.bossMove('leap')
    Object.assign(d.b,{x:0,z,y:kingY,t:beat*d.b.duration})
    Object.assign(d.p,{x:0,z:z+range,y:reedY,yaw:Math.PI,action:'attack',phase})
    d.strike()
    assert.ok(events.includes('cut'))
    if(!events.includes('hit')){
      assert.equal(d.hitstop,0)
      assert.equal(d.pressure,0)
      assert.equal(d.b.hp,100)
    }
    return events.includes('hit')
  }
  assert.equal(contact(2,2.412,1.187,0,.29,-9),false)
  assert.equal(contact(2,2.549,2.245,1.067,.452,-9),false)
  assert.equal(contact(0,2.355,.78,0,.583,-9),false)
  assert.equal(contact(1,2.076,1.054,0,.282,-9),true)
  assert.equal(contact(2,2.412,1.187,1.067,.29,-9),true)
  // At equal root height the far shoulder dips into reach on descent.
  assert.equal(contact(2,2.26,.843,0,.27,1),false)
  assert.equal(contact(2,2.26,.843,0,.58,1),true)
  assert.equal(contact(2,2.26,.843,0,.58,-9),false)
})

test('breaking a raised hammer with the third cut keeps the planted stance at 120 Hz',()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const checkImpact=impactProbe(king,reed)
  const pelvis=reed.root.getObjectByName('Reed • pelvis')
  const boot=reed.root.getObjectByName('Reed • L foot')
  const d=new Duel()
  // Isolate the guard break from mix-82. The previous swing set up
  // the finisher, which lands 48% of the way through the hammer lift.
  Object.assign(d.b,{x:0,z:-8.3,yaw:0})
  Object.assign(d.p,{x:0,z:-5.9,yaw:Math.PI,phase:1})
  Object.assign(d,{engaged:true,wakeTime:4,distance:2.4,pressure:88,lastHit:0,lastAttack:0})
  d.input('move')
  d.bossMove('hammer')
  const hipsBefore=new Vector3(),bootBefore=new Vector3(),now=new Vector3()
  for(let tick=1;tick<=110;tick++){
    if(tick===64)d.input('attack')
    pelvis.getWorldPosition(hipsBefore)
    boot.getWorldPosition(bootBefore)
    stage(d,d.step(STEP))
    if(d.b.action!=='stagger')continue
    assert.equal(d.p.phase,2)
    assert.equal(d.b.hitAge,0)
    checkImpact()
    assert.ok(pelvis.getWorldPosition(now).distanceTo(hipsBefore)<.055,'Hips snapped back on the break')
    assert.ok(boot.getWorldPosition(now).distanceTo(bootBefore)<.055,'Trailing boot jumped on the break')
    return
  }
  assert.fail('The third cut never broke the hammer')
})

test('a same-tick jumping cut and hammer trade keeps the edge on the hull through hit stop',()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const {refresh,nearest}=armorProbe(reed,king)
  const events=[],d=new Duel(name=>events.push(name))
  Object.assign(d.b,{x:0,z:1.8,yaw:0})
  Object.assign(d.p,{x:0,z:4.2,yaw:Math.PI})
  Object.assign(d,{engaged:true,wakeTime:4,distance:2.4})
  d.input('move')
  d.bossMove('hammer')
  // The attack starts at t=0 on its input tick. Time the descending
  // cut to land on the very tick that interrupts it with damage.
  const impact=Math.ceil(moves.hammer.contact*d.b.duration/STEP)
  const attack=impact-Math.ceil(.43*AIR_SECONDS/STEP)
  for(let tick=1;tick<=impact;tick++){
    events.length=0
    if(tick===attack-38)d.input('jump')
    if(tick===attack)d.input('attack')
    stage(d,d.step(STEP))
  }
  assert.ok(events.includes('hit')&&events.includes('hurt'))
  assert.ok(d.p.hp<100&&d.b.hp<100&&d.p.y>0&&d.hitstop>0)
  assert.equal(d.p.action,'hurt')
  const tip=edgeAt(reed,1,new Vector3())
  const frozenTicks=Math.ceil(d.hitstop/STEP)
  for(let i=0;i<=frozenTicks;i++){
    if(i){
      assert.equal(d.step(STEP),0)
      stage(d,0)
    }
    const edge=Array.from({length:29},(_,j)=>edgeAt(reed,j/28,new Vector3()))
    refresh()
    const {dist}=nearest(edge)
    assert.ok(dist<=3,`Traded cut missed the hull by ${dist} mm`)
    assert.ok(tip.distanceTo(edge.at(-1))<.0001,'Edge drifted during hit stop')
  }
  assert.equal(d.step(STEP),STEP)
  assert.equal(d.p.tradedMove,null)
})

for(const hz of [30,60,120])test(`a jumping cut tracks the withdrawing sweep shoulder at ${hz} Hz`,()=>{
  const reed=createReed(),king=createKing(),stage=stageFighters(reed,king)
  const probe=impactProbe(king,reed)
  const d=new Duel(),stride=120/hz
  Object.assign(d.b,{x:0,z:-9.1,yaw:0})
  Object.assign(d.p,{x:0,z:-6.56,yaw:Math.PI})
  Object.assign(d,{engaged:true,pattern:1,wakeTime:4,patience:3,distance:2.54})
  d.input('move')
  d.input('jump')
  let dt=0
  for(let i=0;i<72;i++){
    if(i===28)d.bossMove('sweep')
    if(i===39)d.input('attack')
    dt+=d.step(STEP)
    if(i%stride!==stride-1)continue
    stage(d,dt)
    dt=0
    if(!d.p.hit)continue
    assert.ok(d.b.hp<100&&d.p.y>.7&&d.distance>2.5)
    probe()
    return
  }
  assert.fail('The jump cut never crossed the sweep')
})
