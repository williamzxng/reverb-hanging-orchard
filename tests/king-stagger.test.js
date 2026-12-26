import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {createKing} from '../src/king.js'
import {createReed} from '../src/reed.js'
import {stageFighters} from '../src/contact.js'
import {Duel,STEP} from '../src/duel.js'
import {playRecording,recording} from '../src/replay.js'

test('all three guard breaks bring the King down without flinging both wrists wide',()=>{
  const king=createKing(),stage=stageFighters(createReed(),king)
  const duel=new Duel(),input=playRecording(duel)
  // Measure in the rig's own space so the slope, facing and scale do not
  // change the silhouette limits. Hand contact markers sit below the wrists.
  const local=node=>king.root.worldToLocal(node.getWorldPosition(new Vector3()))
  const dropped=new Set()
  for(let f=0;f<=recording.finalFrame;f++){
    const dt=duel.step(STEP,input())+duel.step(STEP,input())
    stage(duel,dt)
    const {b,breaks}=duel
    if(b.action!=='stagger')continue
    const phase=b.t/b.duration
    // Leave the incoming contact intact, then cover the recoil and the
    // first quarter of the stagger, even when a counter freezes the pose.
    if(phase<.04||phase>.30)continue
    const span=Math.abs(local(king.leftHand.parent).x-local(king.rightHand.parent).x)
    const eye=local(king.eye).y
    const at='break '+breaks+' at frame '+f
    assert.ok(span<3.7,at+' spread the wrists to '+span)
    // A small recoil is fine, but the lamp should never rear up to full
    // height before the knees give way.
    assert.ok(eye<(phase<.22?1.95:1.7),at+' held the eye too high at '+eye)
    if(phase>=.22)dropped.add(breaks)
  }
  assert.deepEqual([...dropped],[1,2,3])
})
