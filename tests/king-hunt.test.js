import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Vector3 } from 'three'
import { createKing } from '../src/king.js'
import { moves, STEP } from '../src/duel.js'

const point=node=>node.getWorldPosition(new Vector3())
const floor=node=>new Box3().setFromObject(node,true).min.y

// Exercise the live IK and plate springs between the authored beats.
function perform(action,hunt=false){
  const king=createKing()
  const duration=moves[action].duration*(hunt?.93:1)
  let t=0
  function seek(q){
    while(t<duration*q){
      const dt=Math.min(STEP,duration*q-t)
      t+=dt
      king.update(dt,{action,time:t,t,duration,hunt})
    }
  }
  return {king,seek,joint:name=>king.root.getObjectByName(name)}
}

test('pounces load the leading hand, throw the hips and scissor opposite legs in each phase',()=>{
  for(const hunt of [false,true]){
    const {king,seek,joint}=perform('leap',hunt)
    const paw=king.leftHand.parent
    const left=joint('Left ankle'),right=joint('Right ankle')
    seek(.14)
    assert.ok(point(left).x-point(right).x>1.05)
    assert.ok(Math.abs(floor(paw))<.005)
    const crouch=point(king.eye)
    assert.ok(crouch.z-point(joint('Pelvis')).z>1.2)
    seek(.23)
    assert.ok(point(king.eye).y-crouch.y>.81)
    seek(.415)
    assert.ok((point(left).z-point(right).z)*(hunt?-1:1)>1.15)
    assert.ok(Math.min(point(left).y,point(right).y)>.66)
    seek(.49)
    assert.ok(paw.getWorldDirection(new Vector3()).y<-.56,'claw should be reaching down')
    const tip=i=>paw.getObjectByName('Finger '+i).getObjectByName('Tip')
    assert.ok(point(tip(1)).distanceTo(point(tip(3)))>.36)
    assert.ok(tip(2).rotation.x<-.7,'distal knuckle should hook')
    seek(moves.leap.contact)
    const leftPlant=point(king.leftHand)
    assert.ok(Math.abs(floor(paw))<.005)
    assert.ok(point(left).x-point(right).x>1.2)
    seek(.659)
    const squat=point(joint('Pelvis')).y
    seek(.711)
    assert.ok(point(joint('Pelvis')).y>squat+.07)
    assert.ok(point(king.leftHand).distanceTo(leftPlant)<.003)
  }
})

test('the second hook loads lower than the rake and meets the same deflection point',()=>{
  const rake=perform('backhand'),hook=perform('backhand',true)
  const hand=move=>point(move.king.leftHand)
  for(const move of [rake,hook])move.seek(.21)
  assert.ok(point(rake.king.eye).y-point(hook.king.eye).y>.37)
  assert.ok(hand(hook).z-hand(rake).z>1)
  for(const move of [rake,hook])move.seek(.388)
  assert.ok(hand(hook).y-hand(rake).y>.42)
  for(const move of [rake,hook])move.seek(moves.backhand.contact)
  assert.ok(hand(rake).distanceTo(hand(hook))<.003)
  for(const move of [rake,hook])move.seek(.575)
  assert.ok(hand(rake).x<-.8&&hand(hook).y<.45)
})

test('the supporting knuckles stay planted while a wind-up tracks sideways',()=>{
  const king=createKing()
  for(const [action,hand,start,end] of [
    ['sweep',king.leftHand,.25,.39],['hammer',king.leftHand,.121,.2],
    ['leap',king.leftHand,.106,.182],['slam',king.rightHand,.131,.212]
  ]){
    const {duration}=moves[action]
    let anchor
    for(let i=0;i*STEP<=duration*end;i++){
      const t=i*STEP,q=t/duration
      const turn=Math.max(0,(q-start)/(end-start))
      king.root.rotation.y=.29*turn
      king.root.position.z=.095*turn
      king.update(STEP,{action,time:t,t,duration})
      if(q<start)continue
      anchor??=point(hand)
      assert.ok(point(hand).distanceTo(anchor)<.003,action+' support slid')
      assert.ok(Math.abs(floor(hand.parent))<.005,action+' support floated')
    }
  }
})

