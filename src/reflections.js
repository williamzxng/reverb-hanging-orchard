import * as T from 'three'
import {groundHeight,groundSlope} from './grade.js'

// Place a tangent to the deck under the action. The wet shader also
// compensates for local changes in slope across the ends of the ramp.
export function wetFloor({scene,renderer,camera,optics},orchard,reed,king,air){
  const ground=orchard.root.children.find(m=>m.material?.userData.water)
  const uniforms=ground.material.userData.water
  uniforms.opticLamp=optics.lamp
  uniforms.opticAxis=optics.axis
  uniforms.stormFlash=air.uniforms.lightning
  uniforms.strikeWave=air.uniforms.impactWave
  uniforms.clashGlow=air.uniforms.clashGlow
  const feet=[
    reed.root.getObjectByName('Reed • L foot'),reed.root.getObjectByName('Reed • R foot'),
    king.root.getObjectByName('Left ankle'),king.root.getObjectByName('Right ankle')
  ]
  const mirror=new T.PerspectiveCamera()
  mirror.userData.water=true
  const target=new T.WebGLRenderTarget(32,32,{depthBuffer:true})
  target.texture.name='Water • reflected orchard'
  uniforms.mirrorMap.value=target.texture
  const eye=new T.Vector3(),look=new T.Vector3(),up=new T.Vector3(0,1,0)
  const normal=uniforms.mirrorNormal.value
  const clip=new T.Plane(),corner=new T.Vector4(),row=new T.Vector4()
  const previous=[]
  // Keep the geometry which reads at quarter resolution. Dust, tiny
  // fronds, subsurface geometry and the floor itself stay out of the pass.
  const omit=[]
  const distant=[]
  scene.traverse(m=>{
    if(m.isMesh&&/^(Civil works · [0-7]$|Forest · [0-7]$|Ferns • wild|Old glazing)/.test(m.name))distant.push(m)
    if(m===ground||m.isMesh&&/^(Rain|Drop|Water spray|Flooded river|Mist |Fine canopy|Bole • branchlets|Edge masonry|Railheads, clips|Railheads • viaduct|Leaf fall|Grass and|Sunlit silvergrass|Ferns • maidenhair|Hot metal|Silt and|Reed • cutting)/.test(m.name))omit.push(m)
  })
  const leanOmit=omit.concat(distant)
  const lowOmit=leanOmit.slice()
  scene.traverse(m=>{
    if(m.isMesh&&/^(Forest · |Civil works · |Spillways|Torn shoulder returns)/.test(m.name)&&!lowOmit.includes(m))
      lowOmit.push(m)
  })
  function render(level){
    for(let i=0;i<feet.length;i++) feet[i].getWorldPosition(uniforms.feet.value[i])
    king.leftHand.getWorldPosition(uniforms.palms.value[0])
    king.rightHand.getWorldPosition(uniforms.palms.value[1])
    uniforms.reedBase.value.copy(reed.root.position)
    uniforms.kingBase.value.copy(king.root.position)
    uniforms.clock.value=air.uniforms.age.value
    uniforms.rainAmount.value=air.uniforms.rain.value
    // Always reflect the same pose and frame as the main camera. A stale
    // tangent on the ramp would slide across a puddle, even on a slow walk.
    // Budget pixels and geometry per tier instead of dropping water frames.
    const width=Math.round([224,336,544,928][level]*Math.min(1,Math.sqrt(camera.aspect/1.4)))
    target.setSize(width,Math.round(width/camera.aspect))
    camera.getWorldDirection(look)
    const z=T.MathUtils.lerp(camera.position.z,reed.root.position.z,.84)
    normal.set(0,1,groundSlope(z)).normalize()
    const planeHeight=normal.y*groundHeight(0,z)+normal.z*z
    eye.copy(camera.position).addScaledVector(normal,-2*(normal.dot(camera.position)-planeHeight))
    mirror.position.copy(eye)
    mirror.up.copy(up).applyQuaternion(camera.quaternion).reflect(normal)
    mirror.lookAt(look.reflect(normal).add(eye))
    mirror.updateMatrixWorld()
    const projection=mirror.projectionMatrix.copy(camera.projectionMatrix)
    // Leave overscan for displaced ripples near the bottom corners.
    projection.elements[0]*=.91;projection.elements[5]*=.91
    uniforms.mirroredView.value.multiplyMatrices(projection,mirror.matrixWorldInverse)
    // Lengyel oblique near plane. Cull the underside of the bridge in
    // clip space rather than maintaining a second version of the scene.
    clip.set(normal,-planeHeight-.009).applyMatrix4(mirror.matrixWorldInverse)
    row.set(clip.normal.x,clip.normal.y,clip.normal.z,clip.constant)
    corner.set(Math.sign(row.x),Math.sign(row.y),1,1).applyMatrix4(mirror.projectionMatrixInverse.copy(projection).invert())
    row.multiplyScalar(2/row.dot(corner))
    const m=projection.elements
    m[2]=row.x;m[6]=row.y;m[10]=row.z+1;m[14]=row.w
    mirror.projectionMatrixInverse.copy(projection).invert()
    const current=renderer.getRenderTarget()
    const shadow=renderer.shadowMap.needsUpdate
    renderer.shadowMap.needsUpdate=false
    const hidden=level===0?lowOmit:level<2?leanOmit:omit
    for(let i=0;i<hidden.length;i++){previous[i]=hidden[i].visible;hidden[i].visible=false}
    renderer.setRenderTarget(target)
    renderer.render(scene,mirror)
    renderer.setRenderTarget(current)
    renderer.shadowMap.needsUpdate=shadow
    for(let i=0;i<hidden.length;i++)hidden[i].visible=previous[i]
    return true
  }
  return {render,feet,mirror,target}
}
