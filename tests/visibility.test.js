import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {partition} from '../src/visibility.js'

function scene(){
  // Left, right, left. The third triangle is an overlapping transparent leaf.
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([
    -3,0,0,-2,0,0,-3,1,0,  2,0,0,3,0,0,2,1,0,  -3,0,.3,-2,0,.3,-3,1,.3
  ],3))
  g.setIndex([0,1,2,3,4,5,6,7,8])
  return g
}
const side=(left,right)=>new T.Frustum().setFromProjectionMatrix(
  new T.Matrix4().makeOrthographic(left,right,2,-2,-2,2))
const list=index=>Array.from(index.array.subarray(0,index.count))

test('water and gameplay have independent draw ranges and leave the shadow source intact',()=>{
  const g=scene(),collect=partition(g,g.index,2,0)
  const main=collect(side(-4,-1))
  const change=main.version
  const mirror=collect(side(1,4),1)
  assert.deepEqual(list(main),[0,1,2,6,7,8])
  assert.deepEqual(list(mirror),[3,4,5])
  assert.deepEqual(list(g.index),[0,1,2,3,4,5,6,7,8])
  assert.equal(collect(side(-5,-.6)).version,change)
  assert.equal(collect(side(5,7),1).count,0)
  assert.deepEqual(list(main),[0,1,2,6,7,8])
})

test('sway margin protects edge growth and translucent plants retain their order',()=>{
  const g=scene(),collect=partition(g,g.index,2,.87,true)
  assert.deepEqual(list(collect(side(-4,4))),list(g.index))
  assert.deepEqual(list(collect(side(-.8,1.3))),[3,4,5])
  assert.equal(collect(side(-1,1)).count,0)
})

test('a bent stalk remains visible past a tile edge even when its resting tip is above the frame',()=>{
  for(const planted of ['sprig','uv']){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute([2,3,0,2.1,3,0,2.1,3.1,0],3))
    g.setAttribute('crown',new T.Float32BufferAttribute([2,0,0,2,0,0,2,0,0],3))
    const tip=planted==='sprig'?[1.6,0]:[0,1.6]
    g.setAttribute(planted,new T.Float32BufferAttribute([...tip,...tip,...tip],2))
    g.setIndex([0,1,2])
    const collect=partition(g,g.index,3.45,.03)
    assert.equal(collect(side(-1,.91)).count,3)
    assert.equal(collect(side(-1,.19)).count,0)
  }
})
