import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createOrchard} from '../src/orchard.js'
import {groundHeight} from '../src/grade.js'
import {rootEdge} from '../src/orchard-sites.js'

const orchard=createOrchard(new T.Texture())
const beds=orchard.root.children.filter(m=>m.material.defines?.MEADOW)

test('seed heads and fronds occlude each other by depth in the main and reflected views',()=>{
  const cutouts=beds.filter(m=>m.material.map)
  assert.equal(cutouts.length,2)
  for(const {material} of cutouts){
    assert.ok(material.depthWrite&&material.depthTest)
    assert.equal(material.transparent,false)
    assert.ok(material.alphaToCoverage)
    const shader={...T.ShaderLib.basic,uniforms:{}}
    material.onBeforeCompile(shader)
    for(const target of [{samples:4},{samples:0},null,{samples:2}]){
      material.onBeforeRender({getRenderTarget:()=>target})
      assert.equal(shader.uniforms.multisample.value,target?.samples>0)
    }
  }
})

test('the silvergrass stem stays continuous as the texture switches mip levels',()=>{
  const {material}=beds.find(m=>m.material.defines.PLUME)
  const {width,height,data}=material.map.image
  // Both winding ribbons use u=0.475..0.52, v=0.16. Average the same
  // texels as the mip chain and check filtered alpha along this strip.
  for(const block of [1,2,4,8,16]){
    const sample=(x,y)=>{
      let sum=0
      for(let j=0;j<block;j++)for(let i=0;i<block;i++){
        sum+=data[((y*block+j)*width+x*block+i)*4+3]
      }
      return sum/(255*block*block)
    }
    const v=.16*height/block-.5,y=Math.floor(v)
    for(let n=0;n<=16;n++){
      const u=(.475+.045*n/16)*width/block-.5,x=Math.floor(u)
      const row=j=>T.MathUtils.lerp(sample(x,j),sample(x+1,j),u-x)
      assert.ok(T.MathUtils.lerp(row(y),row(y+1),v-y)>material.alphaTest)
    }
  }
})

test('the fig leaves boot and shoulder clearance along the entire playable edge',()=>{
  const {position}=orchard.root.getObjectByName('Bole • orchard fig, roots and boughs').geometry.attributes
  let closest=Infinity
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),z=position.getZ(i),y=position.getY(i)-groundHeight(x,z)
    if(y<.14||y>2.2)continue
    const gap=x-rootEdge(z)
    assert.ok(gap>(y>.6?.5:.26),'raised root at '+[x,y,z]+' is inside the path')
    closest=Math.min(gap,closest)
  }
  assert.ok(closest<.6,'tree no longer follows the playable edge')
})

test('bracken reaches into both sides of the road and leaves space through the middle',()=>{
  const {geometry}=orchard.root.getObjectByName('Ferns • maidenhair')
  const {crown,position}=geometry.attributes
  const {width,height,data}=orchard.growth.image
  const beds=Array.from({length:5},()=>[0,0])
  let roots=0,inner=0
  for(let i=0;i<crown.count;i++){
    const x=crown.getX(i),y=crown.getY(i),z=crown.getZ(i)
    if(Math.abs(x)>2.34||Math.abs(z)>16.85)continue
    assert.ok(position.getY(i)-y<.83)
    if(i&&crown.getX(i-1)===x&&crown.getZ(i-1)===z)continue
    // Each plant should grow from damp, marked soil at the height of
    // the actual ramp, even after the full axis of the road has risen.
    assert.ok(Math.abs(y-groundHeight(x,z))<.04)
    const u=Math.floor((x/20+.5)*width),v=Math.floor((z/40+.5)*height)
    assert.ok(data[v*width+u]>.5*255)
    roots++
    if(Math.abs(x)<1.51)inner++
    beds[Math.floor((z+17)/6.8)][x<0?0:1]++
  }
  assert.ok(roots>110&&inner>48)
  assert.ok(beds.every(([left,right])=>left>=4&&right>=4))
})

test('full and simplified meadow triangles stay attached to one root in three batches',()=>{
  assert.equal(beds.length,3)
  for(const {geometry,userData} of beds){
    const {crown,position}=geometry.attributes
    assert.equal(crown.count,position.count)
    assert.ok(userData.lean.count<.5*geometry.index.count)
    for(const index of [geometry.index,userData.lean]){
      const a=index.array
      for(let i=0;i<a.length;i+=3){
        const j=a[i],k=a[i+1],l=a[i+2]
        if(l>=crown.count||j>=crown.count||k>=crown.count||
          crown.getX(j)!==crown.getX(k)||crown.getX(j)!==crown.getX(l)||
          crown.getZ(j)!==crown.getZ(k)||crown.getZ(j)!==crown.getZ(l))
          assert.fail('Disconnected triangle at '+i/3)
      }
    }
  }
})
