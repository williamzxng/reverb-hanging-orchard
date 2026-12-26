import test from 'node:test'
import assert from 'node:assert/strict'
import {Raycaster,Texture,Vector3,MathUtils} from 'three'
import {createOrchard} from '../src/orchard.js'
import {groundHeight} from '../src/grade.js'

test('Both sides of the paving run into a continuous shelf at each detail level',()=>{
  const {root}=createOrchard(new Texture())
  const bank=root.getObjectByName('Edge masonry & ballast')
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,.25)
  for(const index of [bank.geometry.index,bank.userData.lean]){
    bank.geometry.setIndex(index)
    for(let z=-15.83;z<16;z+=.97){
      const width=8.5-3*MathUtils.smoothstep(z,5,13)
      for(const sign of [-1,1]){
        const x=sign*(width+.39)
        // Exclude the high roots above the bank and the bare girders
        // underneath it. Sample relative to the full incline.
        ray.ray.origin.set(x,groundHeight(x,z)+.103,z)
        assert.ok(ray.intersectObject(bank,false).length,'Open verge near '+x+', '+z)
      }
    }
  }
})
