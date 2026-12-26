import * as T from 'three'
import {groundGLSL} from './grade.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// The animator keeps ordinary joints, markers and local geometry. At draw
// time the GPU can fetch the right joint for each vertex from a matrix array,
// so bolts, fingers and shell plating can share a submission.
function installJoints(material,matrices,depth,light) {
  const old=material.onBeforeCompile,key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-rig-'+matrices.length
  material.onBeforeCompile=function(s,r){
    old.call(this,s,r)
    s.uniforms.rigidFrames={value:matrices}
    s.vertexShader=`attribute float frameIndex;
      uniform mat4 rigidFrames[${matrices.length}];
    `+s.vertexShader.replace('void main() {',`void main() {
      mat4 jointMatrix=rigidFrames[int(frameIndex+.5)];
    `).replace('#include <project_vertex>',`
      transformed=(jointMatrix*vec4(transformed,1.)).xyz;
      #include <project_vertex>
    `)
    if(!depth)s.vertexShader=s.vertexShader.replace('#include <defaultnormal_vertex>',`
      // Correct normals on the telescoping joints' nonuniform scales.
      mat3 orientation=mat3(jointMatrix);
      objectNormal=orientation*(objectNormal/vec3(
        dot(orientation[0],orientation[0]),
        dot(orientation[1],orientation[1]),
        dot(orientation[2],orientation[2])
      ));
      #include <defaultnormal_vertex>
    `)
    if(depth)return
    s.uniforms.rainFilm=light?.rainFilm||{value:0}
    s.uniforms.opticLamp=light?.opticLamp||{value:new T.Vector4(0,0,0,0)}
    s.uniforms.weatherClock=light?.weatherClock||{value:0}
    s.uniforms.lightning=light?.lightning||{value:0}
    s.uniforms.stormRay=light?.stormRay||{value:new T.Vector3(-.38,.32,-.87)}
    s.uniforms.clashGlow=light?.clashGlow||{value:new T.Vector4(0,0,0,0)}
    s.vertexShader='varying vec3 plateCoord;\n'+s.vertexShader.replace('void main() {','void main() { plateCoord=position;')
    s.fragmentShader=`
      ${groundGLSL}
      varying vec3 plateCoord;
      uniform float rainFilm,lightning,weatherClock;
      uniform vec3 stormRay;
      uniform vec4 opticLamp,clashGlow;
    `+s.fragmentShader
      .replace('#include <lights_physical_fragment>',`
        // Keep woven cloth diffuse. Rain polishes upward-facing plates.
        float coated=smoothstep(.035,.285,metalnessFactor);
        float rainWet=clamp(rainFilm*.54,0.,1.)*coated;
        vec3 skyward=mat3(viewMatrix)*vec3(0.,1.,0.);
        float facingSky=dot(normal,skyward);
        float damp=rainWet*(.42+.58*smoothstep(-.44,.69,facingSky));
        // Narrow rivulets are attached to the local plate. Filter the
        // beads before they shrink to a pixel and turn into temporal noise.
        vec2 uvFilm=vec2(plateCoord.x+.41*plateCoord.z,plateCoord.y-.26*plateCoord.z);
        vec2 u=uvFilm*vec2(91.,32.);
        float cutoff=1.-smoothstep(.24,1.1,length(fwidth(u)));
        float streak=sin(u.x+.23*sin(u.y*1.8))*.5+.5;
        float packet=.5+.5*sin(1.31*u.y+.18*sin(u.x*.53)+2.13*weatherClock);
        float beads=cutoff*smoothstep(.8,.995,streak)*smoothstep(.46,.97,packet);
        roughnessFactor=max(.114,roughnessFactor*(1.-(.214+.335*beads)*damp));
        diffuseColor.rgb*=1.-.08*damp*(1.+beads);
        vec3 actorPoint=cameraPosition-vViewPosition*mat3(viewMatrix);
        float heel=1.-smoothstep(.02,.62,actorPoint.y-groundHeight(actorPoint.xz));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.53,.43,.35),heel*.43);
        #include <lights_physical_fragment>
      `).replace('#include <opaque_fragment>',`
      // Raking light from the clear western edge of the canopy. The very
      // narrow grazing term gives wet chamfers a glancing highlight.
      vec3 glancing=normalize(mat3(viewMatrix)*vec3(.63,.7,-.92));
      vec3 viewDir=normalize(vViewPosition);
      float grazing=1.-clamp(dot(viewDir,normal),0.,1.);
      float topLight=smoothstep(-.23,.91,dot(normal,glancing));
      vec3 pearl=vec3(1.,.757,.446);
      vec3 steelBlue=vec3(.415,.639,.857);
      vec3 tint=mix(steelBlue,pearl,topLight);
      float lightLevel=dot(reflectedLight.directDiffuse+reflectedLight.directSpecular,vec3(.25,.59,.16));
      float access=.36+.64*smoothstep(.003,.122,lightLevel);
      float clearcoatEdge=pow(grazing,3.7)*(.046+.54*topLight);
      float rimWeight=access*(.16+.84*coated);
      outgoingLight+=tint*rimWeight*(clearcoatEdge+(.03+.145*topLight)*grazing*grazing);
      outgoingLight+=diffuseColor.rgb*(vec3(.054,.063,.052)+pearl*.146*topLight*access);
      outgoingLight*=1.-heel*.14;
      // A cool sky reflection broken up by the normal and roughness maps.
      vec3 skyLine=normalize(mat3(viewMatrix)*vec3(-.58,.52,-.62));
      vec3 refl=reflect(-viewDir,normal);
      float wetSpec=pow(max(0.,dot(refl,skyLine)),74.)+.27*pow(max(0.,dot(refl,skyward)),21.);
      outgoingLight+=damp*steelBlue*(.52*wetSpec+.065*grazing*grazing)*(.69+.31*access+beads);
      if(lightning>.001){
        vec3 strike=mat3(viewMatrix)*stormRay;
        float strip=pow(max(0.,dot(strike,refl)),52.);
        outgoingLight+=vec3(.48,.73,1.08)*lightning*(.096+.62*grazing*grazing+1.87*strip)*(.16+.84*damp);
      }
      if(clashGlow.w>.001){
        vec3 offset=mat3(viewMatrix)*(clashGlow.xyz-actorPoint);
        float range2=dot(offset,offset);
        vec3 incoming=offset*inversesqrt(max(.001,range2));
        float lightCatch=pow(max(0.,dot(refl,incoming)),29.);
        float broad=max(dot(normal,incoming),0.);
        outgoingLight+=vec3(1.16,.345,.049)*clashGlow.w*(.169*broad+.57*lightCatch)*coated/(1.+range2*2.4);
      }
      // Spill from the optic onto adjacent mechanical parts. Strength here
      // is in world space and remains independent of lens occlusion.
      vec3 fromEye=(viewMatrix*vec4(opticLamp.xyz,1.)).xyz+vViewPosition;
      float squareDistance=dot(fromEye,fromEye);
      if(squareDistance<2.25){
        vec3 l=fromEye*inversesqrt(max(.00001,squareDistance));
        float falloff=(1.-smoothstep(.142,2.25,squareDistance))/(1.+21.*squareDistance);
        float reflection=pow(max(0.,dot(refl,l)),37.);
        float diffuse=max(0.,dot(l,normal));
        outgoingLight+=vec3(1.,.017,.006)*opticLamp.w*falloff*(.082*diffuse+.75*reflection);
      }
      #include <opaque_fragment>
    `)
  }
}

// Sub-pixel screws and seams do not need an independent silhouette in a
// 300 px reflection or a shadow. Weld in joint space, never across a hinge.
function silhouette(g,cell){
  const xyz=g.attributes.position.array,bone=g.attributes.frameIndex.array,tri=g.index.array
  const welded=new Uint32Array(bone.length),cells=new Map()
  const out=[]
  for(let i=0;i<bone.length;i++){
    if(i===0||bone[i]!==bone[i-1])cells.clear()
    const key=Math.round(xyz[3*i]/cell)+Math.round(xyz[3*i+1]/cell)*1024+Math.round(xyz[3*i+2]/cell)*1048576
    let w=cells.get(key)
    if(w===undefined)cells.set(key,w=i)
    welded[i]=w
  }
  for(let j=0;j<tri.length;j+=3){
    const a=welded[tri[j]],b=welded[tri[j+1]],c=welded[tri[j+2]]
    if(a!==b&&b!==c&&a!==c)out.push(a,b,c)
  }
  return new g.index.constructor(out,1)
}
export function jointGroups(rig){
  const bins=new Map()
  rig.root.traverse(m=>{
    if(!m.isMesh||!m.castShadow||!m.geometry.index||!m.frustumCulled)return
    if(!bins.has(m.material))bins.set(m.material,[])
    bins.get(m.material).push(m)
  })
  return bins
}
export function readRigLevels(bytes){
  const words=new Uint16Array(bytes)
  let offset=0
  return function levels(parts,full){
    const views=[[],[]]
    let start=0
    for(const {geometry:g} of parts){
      const count=words[offset++],original=words[offset++]
      const nMid=3*words[offset++],nLow=3*words[offset++]
      if(count!==g.attributes.position.count||original!==g.index.count/3||offset+nMid+nLow>words.length)
        throw Error('Model changed. Rebuild the levels of detail with npm run detail.')
      for(const [tier,n] of [[1,nMid],[0,nLow]]){
        const list=views[tier]
        for(let j=0;j<n;j++)list.push(start+words[offset++])
      }
      start+=count
    }
    return views.map(view=>new full.constructor(view,1))
  }
}

export function batchRig(scene,rig,levels,light){
  const group=new T.Group()
  group.name=rig.root.name+' • joint batches'
  for(const [material,parts] of jointGroups(rig)){
    if(parts.length<2)continue
    const matrices=parts.map(m=>m.matrixWorld)
    const geometry=mergeGeometries(parts.map(m=>m.geometry))
    const indices=new Uint8Array(geometry.attributes.position.count)
    let offset=0
    for(const [i,m] of parts.entries()){
      indices.fill(i,offset,offset+m.geometry.attributes.position.count)
      offset+=m.geometry.attributes.position.count
      m.visible=false
    }
    geometry.setAttribute('frameIndex',new T.Uint8BufferAttribute(indices,1))
    const mesh=new T.Mesh(geometry,material)
    mesh.name=group.name+' • '+group.children.length
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=true
    const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
    mesh.customDepthMaterial=depth
    installJoints(material,matrices,false,light)
    installJoints(depth,matrices,true)
    const detail=geometry.index,outline=silhouette(geometry,rig.eye?.073:.039)
    const [low,mid]=levels(parts,detail)
    const lod=[low,low,mid,detail]
    mesh.userData.outline={index:outline,matrices}
    mesh.userData.lod=lod
    mesh.onBeforeShadow=()=>{geometry.index=outline}
    mesh.onAfterShadow=()=>{geometry.index=detail}
    mesh.onBeforeRender=(_r,_s,camera)=>{geometry.index=camera.userData.water?outline:lod[camera.userData.detail]||detail}
    mesh.onAfterRender=()=>{geometry.index=detail}
    group.add(mesh)
  }
  scene.add(group)
  return group
}
