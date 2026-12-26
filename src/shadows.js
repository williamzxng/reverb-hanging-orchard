import * as T from 'three'
import {groundGLSL} from './grade.js'

// On the two lightest settings the station's shadow map is captured once.
// Draw the robots into a separate single-channel map in the ground plane.
// Give it an independent cadence so wet frames never starve the casters.
export function castShadows(world,bodies,orchard){
  const floor=orchard.root.children.find(m=>m.material.userData.water)
  const u=floor.material.userData.water,r=world.renderer
  const mask=new T.WebGLRenderTarget(384,896,{format:T.RedFormat,depthBuffer:false})
  u.actorShade.value=mask.texture
  u.shadeStep.value.set(.44/mask.width,.44/mask.height)
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,10)
  scene.background=new T.Color(0)
  for(const group of bodies) for(const body of group.children){
    const {index,matrices}=body.userData.outline
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',body.geometry.attributes.position)
    geometry.setAttribute('frameIndex',body.geometry.attributes.frameIndex)
    geometry.index=index
    const material=new T.ShaderMaterial({
      uniforms:{bones:{value:matrices}},
      side:T.DoubleSide,depthTest:false,depthWrite:false,
      vertexShader:`
        ${groundGLSL}
        uniform mat4 bones[${matrices.length}];
        attribute float frameIndex;
        void main(){
          vec3 p=(bones[int(frameIndex+.5)]*vec4(position,1.)).xyz;
          vec2 ray=vec2(11.18,-20.02)/17.68;
          vec2 xz=p.xz-(p.y-groundHeight(p.xz))*ray;
          xz=p.xz-(p.y-groundHeight(xz))*ray;
          xz=p.xz-(p.y-groundHeight(xz))*ray;
          gl_Position=vec4(xz/vec2(8.,20.),0.,1.);
        }
      `,
      fragmentShader:'void main(){gl_FragColor=vec4(1.);}'
    })
    const mesh=new T.Mesh(geometry,material)
    mesh.frustumCulled=false;scene.add(mesh)
  }
  const moving=[]
  for(const group of bodies)for(const m of group.children)moving.push(m)
  // Single-material accessories which did not require batching.
  for(const g of world.scene.children)if(g.name==='Reed'||g.name==='Sump King')g.traverse(m=>{
    if(m.isMesh&&m.visible&&m.castShadow)moving.push(m)
  })
  let frozen=false,age=1
  return function project(dt,level,force){
    const bake=level<2
    if(bake!==frozen){
      for(const m of moving)m.castShadow=!bake
      u.bakedScene.value=Number(bake)
      frozen=bake;force=true
    }
    age+=dt
    if(!bake)return
    if(force||age>=(level===0?.032:.024)){
      age=0
      for(const g of world.scene.children)if(g.name==='Reed'||g.name==='Sump King')g.updateMatrixWorld()
      const previous=r.getRenderTarget()
      r.setRenderTarget(mask)
      r.render(scene,camera)
      r.setRenderTarget(previous)
    }
  }
}
