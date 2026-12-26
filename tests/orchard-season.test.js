import test from 'node:test'
import assert from 'node:assert/strict'
import {Texture} from 'three'
import {createOrchard} from '../src/orchard.js'

test('both banks keep copper and pale seed heads when the meadow is simplified',()=>{
  const {root}=createOrchard(new Texture())
  const {geometry,userData}=root.getObjectByName('Sunlit silvergrass')
  const {crown,color,sprig}=geometry.attributes
  for(const index of [geometry.index,userData.lean]){
    const banks=[new Map(),new Map()]
    for(const i of index.array){
      // Count each stalk once at the tip, even where two ribbons overlap.
      const x=crown.getX(i),z=crown.getZ(i)
      if(sprig.getY(i)<.999||Math.abs(x)>5.2||Math.abs(z)>16)continue
      // Ratios in linear colour ignore per-stalk exposure variation.
      const red=color.getX(i)
      const tone=color.getY(i)<.38*red?'copper':color.getZ(i)>.54*red?'cream':'gold'
      banks[x<0?0:1].set(x+','+z,tone)
    }
    for(const bank of banks)for(const tone of ['copper','cream']){
      const count=[...bank.values()].filter(t=>t===tone).length
      assert.ok(count>.04*bank.size,'lost the '+tone+' clusters on one bank')
    }
  }
})
