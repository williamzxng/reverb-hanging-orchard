import {pavingMaterial} from './paving.js'
import * as T from 'three'
import { carriage } from './orchard-carriage.js'
import { makeFoliage, meadow, fertility, trackWear } from './orchard-foliage.js'
import { orchardTree } from './orchard-tree.js'
import { station } from './orchard-station.js'
import {animate} from './orchard-wind.js'
import {keepViewClear} from './render.js'
import {rootMap, seedDrifts, trackBeds} from './orchard-drift.js'
import {groundHeight,groundGLSL} from './grade.js'
import {carriageBase,fig,rootEdge} from './orchard-sites.js'

const { sin, cos, PI, abs, max, min } = Math
const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
const Y = V(0,1,0)
const colour = (hex, l=1) => new T.Color(hex).multiplyScalar(l)
const width = z => 8.5 - 3 * T.MathUtils.smoothstep(z,5,13)
const rail = z => 2.95 + .085*sin(.16*z+.6)
const bend = z => .065*sin(z*.25-.4)

// Build directly into shared, indexed buffers. No per-blade or per-tile draw calls.
function batch(root, name, material, casts=true) {
  const positions=[], colors=[], uv=[], indices=[], motion=[], roots=[]
  let origin
  function plant(x,y,z){
    origin=V(x,y,z)
    if(root.userData.bole)moveBole(origin)
    origin.y+=groundHeight(origin.x,origin.z)
  }
  function moveBole(p){
    const a=T.MathUtils.smoothstep(p.x,4.18,9.53)
    const high=T.MathUtils.smoothstep(p.y,1,4.55)
    // Scoop out the underside of the leading bough. It frames a leap
    // without running through the raised hand at the top of the jump.
    const fork=T.MathUtils.smoothstep(p.y,2.43,4.13)*(1-T.MathUtils.smoothstep(p.x,3.43,8.87))
    const crown=T.MathUtils.smoothstep(p.y,5.21,6.18)
    // The crown stays above the leap. Lean the foot into the bend so
    // the trunk still joins the roots from halfway up the approach.
    const lean=1-T.MathUtils.smoothstep(p.y,2.6,5.85)
    const x=p.x-a*(1.14+.37*high+(8.63-fig.x)*lean)+(1.98+.53*crown)*fork
    const z=p.z-.49*a+.31*fork-2.39+(fig.z-.17)*lean
    // The outer roots have lifted the ballast. Flatten their inner tips
    // into the paving so the flanking route stays clear at ankle height.
    const low=1-T.MathUtils.smoothstep(p.y,.82,1.61)
    const bury=(1-T.MathUtils.smoothstep(x,rootEdge(z)+.04,rootEdge(z)+1.05))*low
    return p.set(x,p.y*(1-.922*bury)-.187*high+.427*fork,z)
  }
  const simple=[]
  let cursor=0,geo,full,light
  function vertex(p,c,u=0,v=0,bend,flutter) {
    // Move the tree and all its dependent growth as one piece. Leave the
    // smaller roots in place where they already meet the running lane.
    if(root.userData.bole)p=moveBole(p.clone())
    // Lift the actual indexed surface so the shadow, reflection and
    // visibility passes all see the same slope. The derailed side line
    // bears on its own pier and travels as one rigid unit.
    const lift=root.userData.carriageLift??groundHeight(p.x,p.z)
    positions.push(p.x,p.y+lift,p.z)
    if(origin)roots.push(origin.x,origin.y,origin.z)
    colors.push(c.r,c.g,c.b)
    uv.push(u,v)
    if(bend!==undefined)motion.push(bend,flutter)
    return positions.length/3-1
  }
  function tri(a,b,c) {indices.push(a,b,c)}
  function quad(a,b,c,d) {indices.push(a,b,d,b,c,d)}
  // Store an alternate index list for small leaves. Both versions share
  // the same vertex buffers, shading and interaction with passing fighters.
  function simplify(count,...replacement){
    for(;cursor<indices.length-count;cursor++)simple.push(indices[cursor])
    simple.push(...replacement)
    cursor=indices.length
  }
  function detail(lean){
    if(light)geo.setIndex(lean?light:full)
  }
  function finish(){
    geo = new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    if(motion.length)geo.setAttribute('sprig',new T.Float32BufferAttribute(motion,2))
    if(roots.length)geo.setAttribute('crown',new T.Float32BufferAttribute(roots,3))
    geo.setIndex(indices)
    if(cursor){
      simplify(0)
      full=geo.index
      light=new full.constructor(simple,1)
    }
    geo.computeVertexNormals()
    const mesh=new T.Mesh(geo,material)
    mesh.name=name
    if(light)mesh.userData.lean=light
    mesh.castShadow=casts
    mesh.receiveShadow=true
    root.add(mesh)
    positions.length=colors.length=uv.length=indices.length=simple.length=motion.length=roots.length=0
  }
  return {vertex,tri,quad,finish,simplify,detail,plant,material}
}

// Local grain for oxidised steel and the water mask. Seamless at every frequency.
function grainTexture(random){
  const n=256
  const texels=new Uint8Array(n*n*4)
  for(let k=0;k<4;k++){
    const f=[8,24,64,256][k]
    const lattice=Float32Array.from({length:f*f},()=>random()*255)
    for(let y=0;y<n;y++) for(let x=0;x<n;x++){
      const u=x*f/n,v=y*f/n,i=u|0,j=v|0,dx=u-i,dy=v-j
      const i2=(i+1)%f,j2=(j+1)%f
      texels[(y*n+x)*4+k] = (1-dy)*((1-dx)*lattice[i+j*f]+dx*lattice[i2+j*f])
        +dy*((1-dx)*lattice[i+j2*f]+dx*lattice[i2+j2*f])
    }
  }
  const tex=new T.DataTexture(texels,n,n)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=tex.needsUpdate=true
  return tex
}

// Generate a pigment and tangent-space normal pair once. Warp fine longitudinal
// grooves into the tree bark, and break the rock surfaces into granular layers.
function surfaceMaps(grain,wood){
  const source=grain.image.data,n=256
  const height=new Float32Array(n*n)
  const paint=new Uint8ClampedArray(n*n*4)
  const relief=new Uint8ClampedArray(n*n*4)
  const at=(x,y)=>(x&255)+((y&255)<<8)
  const value=(x,y,k)=>source[at(x,y)*4+k]/255
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=at(x,y),coarse=value(x,y,0),mid=value(x,y,1)
    const grit=value(x,y,2),salt=value(x,y,3)
    const warp=(coarse-.5)*9+(mid-.5)*2.3
    const p=x+warp
    const split=value(p*2,y>>1,1)
    const ridge=value(p,y>>1,2)
    const line=wood?.52*split+.30*ridge+.18*salt:.32*mid+.35*grit+.22*coarse+.11*salt
    const crust=T.MathUtils.smoothstep(line,.32,.68)
    const dark=1-T.MathUtils.smoothstep(line,.24,.41)
    const fiber=wood?sin(.78*p+ridge)*.092:0
    const h=.19+.44*crust+fiber+.13*salt+.11*grit-.18*dark
    height[i]=h
    const tint=max(.025,h*h*1.23)
    const moss=T.MathUtils.smoothstep(.52*coarse+.26*mid+.14*grit+.08*salt,.58,.74)
    paint[i*4]=252*tint+21*moss
    paint[i*4+1]=237*tint+68*moss
    paint[i*4+2]=211*tint+3*moss
    paint[i*4+3]=255
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=at(x,y)
    const a=(height[at(x-1,y)]-height[at(x+1,y)])*1.87
    const b=(height[at(x,y-1)]-height[at(x,y+1)])*1.87
    const d=127/Math.hypot(a,b,1)
    relief[i*4]=128+a*d
    relief[i*4+1]=128+b*d
    relief[i*4+2]=128+d
    relief[i*4+3]=255
  }
  function map(bytes){
    const tex=new T.DataTexture(new Uint8Array(bytes.buffer),n,n)
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.minFilter=T.LinearMipmapLinearFilter
    tex.magFilter=T.LinearFilter
    tex.anisotropy=2
    tex.generateMipmaps=tex.needsUpdate=true
    return tex
  }
  return {map:map(paint),normalMap:map(relief),color:new T.Color(2.34,2.37,2.52)}
}

export function createOrchard(stone,air){
  const root=new T.Group()
  root.name='The Hanging Orchard'
  let seed=22159
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const r=(a,b)=>a+(b-a)*random(), angle=()=>r(0,PI*2)
  const choose=a=>a[Math.floor(random()*a.length)]
  const grain=grainTexture(random)
  const uniforms={season:{value:0},wind:{value:new T.Vector2(-1,.32)},reedPos:{value:V()},kingPos:{value:V()},
    reedWake:{value:V()},kingWake:{value:V()},lightning:air?.uniforms.lightning||{value:0},
    impactWave:air?.uniforms.impactWave||{value:new T.Vector4(0,0,-10,0)},
    clashGlow:air?.uniforms.clashGlow||{value:new T.Vector4(0,0,0,0)}}
  const groups=[]
  function layer(name,mat,cast=true){
    const b=batch(root,name,mat,cast)
    groups.push(b)
    return b
  }
  const solid=opts=>new T.MeshStandardMaterial({vertexColors:true,roughness:.83,...opts})
  function living({emissive=0,atlas=null,plume=false,bed=false}={}){
    const mat=new T.MeshBasicMaterial({
      side:T.DoubleSide,vertexColors:true,map:atlas,alphaTest:atlas ? .3 : 0,
      // Every meadow layer owns depth, including both faces of the fine
      // seed heads. Sorting an entire fern bank against a field of plumes
      // made the distant bank cut through nearby stalks as the camera turned.
      transparent:!!atlas&&!bed,alphaToCoverage:!!atlas&&bed
    })
    if(bed)mat.defines=plume?{MEADOW:1,PLUME:1}:{MEADOW:1}
    mat.forceSinglePass=true
    return animate(mat,uniforms,emissive)
  }
  const diffuse=opts=>new T.MeshLambertMaterial({vertexColors:true,...opts})
  const ground=layer('Basin • flooded terrazzo',pavingMaterial(grain,stone),false)
  const track=solid({roughness:.49,metalness:.55,bumpMap:grain,bumpScale:.029})
  track.onBeforeCompile=s=>{
    s.uniforms.scaleGrain={value:grain}
    s.vertexShader=groundGLSL+'varying vec3 trainPos;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntrainPos=position;trainPos.y-=groundHeight(position.xz);')
    s.fragmentShader='varying vec3 trainPos; uniform sampler2D scaleGrain;\n'+s.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec4 oxide=texture2D(scaleGrain,vec2(trainPos.x+trainPos.y,.44*trainPos.z));
        float edge=smoothstep(.146,.158,trainPos.y);
        float worn=smoothstep(.39,.71,dot(oxide,vec4(.34,.32,.23,.11)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.039,.013),worn*.81);
        diffuseColor.rgb*=.42+.81*oxide.g+.28*oxide.a;
        diffuseColor.rgb+=vec3(.26,.19,.09)*edge*oxide.r;
      `).replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=mix(.62+.14*oxide.b,.18+.19*worn,edge);
      `)
  }
  const iron=layer('Railheads, clips and roof girders',track)
  const stonework=diffuse({...surfaceMaps(grain,false),flatShading:true})
  stonework.onBeforeCompile=s=>{
    s.uniforms.reedPos=uniforms.reedPos
    s.uniforms.keepViewClear=keepViewClear
    s.vertexShader=groundGLSL+'varying vec3 fragmentPos;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nfragmentPos=position;fragmentPos.y-=groundHeight(position.xz);')
    s.fragmentShader='varying vec3 fragmentPos;uniform vec3 reedPos;uniform float keepViewClear;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        if(keepViewClear>.5&&fragmentPos.y>.092){
          vec2 axis=cameraPosition.xz-reedPos.xz;
          float t=dot(fragmentPos.xz-reedPos.xz,axis)/max(.01,dot(axis,axis));
          float span=length(fragmentPos.xz-reedPos.xz-t*axis);
          float opacity=smoothstep(-.04,.062,t)*(1.-smoothstep(.61,1.14,span));
          float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(noise<opacity*smoothstep(.092,.207,fragmentPos.y))discard;
        }
        vec3 pos=fragmentPos*.84;
        vec3 w=normalize(cross(dFdx(pos),dFdy(pos)));
        w*=w;w=w*w;w/=max(.001,w.x+w.y+w.z);
        vec4 rock=texture2D(map,pos.yz)*w.x+texture2D(map,pos.xz)*w.y+texture2D(map,pos.xy)*w.z;
        diffuseColor.rgb*=rock.rgb*(.42+.64*smoothstep(-.19,.23,pos.y));
      `)
      .replace('#include <normal_fragment_maps>',`
        vec2 grad=vec2(dFdx(rock.g),dFdy(rock.g));
        normal=normalize(normal-vec3(grad*.196,0.));
      `)
  }
  const rubble=layer('Edge masonry & ballast',stonework)
  const grass=layer('Grass and crevice growth',living({emissive:0x171605,bed:true}),false)
  const litter=layer('Leaf fall',diffuse({side:T.DoubleSide}),false)
  const panes=layer('Old glazing',solid({side:T.DoubleSide,transparent:true,opacity:.18,depthWrite:false}),false)

  function beam(group,a,b,w,h,c) {
    const d=b.clone().sub(a).normalize()
    const u=d.clone().cross(abs(d.y)>.99?V(1,0,0):Y).normalize().multiplyScalar(w/2)
    const v=d.clone().cross(u).normalize().multiplyScalar(h/2)
    const corners=[]
    for(const p of [a,b]) for(const [i,j] of [[1,1],[-1,1],[-1,-1],[1,-1]])
      corners.push(p.clone().addScaledVector(u,i).addScaledVector(v,j))
    const longRail=group===iron&&Math.abs(b.z-a.z)>.48
    for(const face of [[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]){
      group.quad(...face.map((k,i)=>group.vertex(corners[k],c,i===0||i===3?0:1,i<2?0:1)))
      if(longRail&&(face[0]===4||face[0]===3&&face[1]===2))group.simplify(6)
    }
    if(group===iron&&w<.06&&h<=.053&&!longRail)group.simplify(36)
    if(group!==iron&&group!==rubble&&Math.max(w,h)<.047)group.simplify(36)
  }

  // Individually chipped slab rims, a very shallow bevel, and dark open joints.
  const seams=[]
  function slab(x,z,w,d){
    const x1=x+.003,x2=x+w-.003,z1=z+.003,z2=z+d-.003
    const notch=()=>r(.014,.088)
    const perimeter=[[x1,z1+notch()],[x1,z2-notch()],[x1+notch(),z2],[x2-notch(),z2],
      [x2,z2-notch()],[x2,z1+notch()],[x2-notch(),z1],[x1+notch(),z1]]
    const y=r(-.006,.007),shade=r(.62,1.15)
    if(x>-3.1&&x<2.8)seams.push({x,z,w,d})
    const raised=.5+.5*sin(z*28.471+x*48)
    const trackEdge=Math.abs(x+w*.5)
    const damage=Math.pow(raised,5)*(.023+.082*T.MathUtils.smoothstep(trackEdge,2.7,4.2))
    const lift=(a,b)=>damage*(a-x)/w*(.34+.66*(b-z)/d)
    const chip=(a,b)=>damage*.39*sin(53*a+72*b)
    const top=colour(sin(x*2.13+z)<-.18?0xdbe8f6:cos(z+x*.83)>.19?0xffece0:0xf0f5ed,shade)
    const dark=colour(0x655849),base=colour(0xc5b39d)
    const centre=ground.vertex(V(x+w/2,y+damage*.27,z+d/2),top,x+w/2,z+d/2)
    for(const [px,pz] of perimeter){
      const a=px+Math.sign(x+w/2-px)*r(.004,.015)
      const b=pz+Math.sign(z+d/2-pz)*r(.004,.016)
      ground.vertex(V(a+chip(a,b),y+lift(a,b),b+chip(b,a)),top,a,b)
      ground.vertex(V(px+chip(a,b),y+lift(a,b)-r(.006,.018),pz+chip(b,a)),base,px,pz)
      ground.vertex(V(px,-.13,pz),dark,px,pz)
    }
    for(let i=0;i<8;i++){
      const a=centre+1+i*3,b=centre+1+(i+1)%8*3
      ground.tri(centre,a,b)
      ground.quad(a,a+1,b+1,b)
      ground.quad(a+1,a+2,b+2,b+1)
    }
  }
  for(let z=-17;z<17.99;){
    const d=min(18-z,r(1.05,1.68))
    const w=width(z+d*.5)
    beam(rubble,V(-w,-.48,z+d/2),V(w,-.48,z+d/2),d+.012,.77,colour(0x2e2b22))
    for(let x=-w;x<w-.05;){
      let len=r(.91,1.67)
      if(w-x-len<.51)len=w-x
      slab(x,z,len,d)
      x+=len
    }
    z+=d
  }
  const oxide=()=>colour(choose([0x663924,0x75472f,0x584536,0x493a31,0x754934]),r(.64,1.11))
  // Buckled sections ease back onto the undamaged line on both sides of
  // each break. Missing clips, a few exposed join plates and subsidence
  // interrupt the gleam, while the long gauge still leads into the distance.
  for(const side of [-1,1]){
    const breaks=side<0
      ?[[-12.48,2.71,-.14,-.19],[-5.93,2.04,.08,-.13],[1.99,2.28,.19,-.206],[7.14,2.16,-.14,-.12],[13.19,1.6,.07,-.091]]
      :[[-9.39,2.42,.13,-.106],[-4.48,2.62,-.16,-.19],[.52,1.93,.26,-.175],[5.34,1.59,.1,-.09],[12.92,1.44,-.123,-.138]]
    const railPoint=(z,y,offset=0)=>{
      const edge=T.MathUtils.smoothstep(min(z+17,18-z),0,1)
      let dx=.021*sin(1.07*z+side)*edge
      y-=edge*(.018+.015*sin(1.57*z-side)+.007*sin(2.8*z+side))
      for(const [where,size,sway,settle] of breaks){
        const weight=1-T.MathUtils.smoothstep(abs(z-where),0,size)
        dx+=sway*weight
        y+=settle*weight
      }
      return V(bend(z)+side*(rail(z)+offset+dx),y,z)
    }
    for(let z=-17;z<18;z+=.5){
      const missing=breaks.some(([where,,,dip])=>dip<-.158&&abs(where-z-.25)<.65)
      const shine=.59+.29*sin(z*2.61+side)+.15*cos(z*4.35)
      if(!missing){
        for(const [y,w,h,c] of [[.035,.17,.047,oxide()],[.084,.058,.08,oxide()],[.133,.097,.039,oxide()],
          [.154,.074,.006,colour(0xbc926a,shine)]])
          beam(iron,railPoint(z,y),railPoint(z+.507,y),w,h,c)
      }
      const pin=z+r(.02,.112)
      if(random()<.77){
        beam(iron,railPoint(pin,.03,-.18),railPoint(pin+r(-.041,.031),.03,.19),.15,.052,oxide())
        for(const s of [-1,1])if(random()>.14)beam(iron,railPoint(pin,.076,s*.115),railPoint(pin,.076,s*.058),.054,.053,oxide())
      }
      if(!missing&&z%4.5===0){
        for(const s of [-1,1]){
          beam(iron,railPoint(z,.088,s*.041),railPoint(z+.47,.088,s*.041),.031,.068,oxide())
          for(let k=0;k<4;k++){
            const bolt=z+.068+.11*k
            beam(iron,railPoint(bolt,.087,s*.039),railPoint(bolt,.087,s*.069),.035,.035,colour(0x6d5334))
          }
        }
      }
    }
  }

  // A bent, pointed ribbon with a darker base. Motion grows towards its tip.
  function blade(g,p,dx,dz,h,arc,w,shade,tip){
    const length=Math.hypot(dx,dz)||1
    const curvature=length>.48||h>.56?4:length>.28||h>.31?3:h<.131?1:2
    const steps=abs(p.z)>21?min(2,curvature):curvature
    const u=dz/length*w,v=-dx/length*w
    let last
    for(let j=0;j<=steps;j++){
      const t=j/steps,a=t*(.23+.77*t)
      const x=p.x+dx*a,z=p.z+dz*a,y=p.y+h*t+4*arc*t*(1-t)
      // Leave the bottom of the tuft in shade, even on the straw blades.
      const c=shade.clone().lerp(tip,t*(.84+.16*t)),s=1-.57*t-.43*t*t
      const weight=t*(.31+.69*t)*(h+arc*.8)
      const k=g.vertex(V(x-u*s,y,z-v*s),c,0,weight)
      if(j===steps){
        g.tri(last,last+1,k)
        if(steps===4)g.simplify(21,k-8,k-7,k-4,k-7,k-3,k-4,k-4,k-3,k)
        else if(steps>1&&h<.57)g.simplify((2*steps-1)*3,k-steps*2,k-steps*2+1,k)
      }
      else {
        g.vertex(V(x+u*s,y,z+v*s),c.clone().multiplyScalar(.69+.43*t),1,weight)
        if(j)g.quad(last,last+1,k+1,k)
      }
      last=k
    }
  }
  function diamond(g,a,b,span,c,wind=0){
    const centre=a.clone().lerp(b,.47)
    const k=g.vertex(a,c.clone().multiplyScalar(.59),0,wind)
    g.vertex(centre.clone().add(span),c,0,wind+.031)
    g.vertex(b,c.clone().multiplyScalar(1.18),0,wind+.10)
    g.vertex(centre.sub(span),c,0,wind+.031)
    g.quad(k,k+1,k+2,k+3)
  }

  // Share each stone's corner positions across adjoining facets.
  function stoneTemplate(detail){
    const ico=new T.IcosahedronGeometry(1,detail).attributes.position
    const points=[],triangles=[]
    for(let i=0;i<ico.count;i++){
      const p=V().fromBufferAttribute(ico,i)
      let k=points.findIndex(q=>q.distanceToSquared(p)<1e-10)
      if(k<0)k=points.push(p)-1
      triangles.push(k)
    }
    return {points,triangles}
  }
  const small=stoneTemplate(0),large=stoneTemplate(1)
  function rock(x,y,z,size,flatten=1){
    const depth=r(.63,1.4),height=r(.37,.95),a=angle()
    const lit=colour(choose([0x635e47,0x575442,0x37332d,0x494533,0x696349]),r(.67,1.28))
    const moss=colour(choose([0x57542c,0x555527,0x746539,0x48452e]),r(.75,1.01))
    const dark=colour(0x211e17)
    const centre=V(x,y,z)
    const {points,triangles}=size>.62?large:small
    let start
    const highs=[]
    for(const v of points){
      const p=v.clone().applyAxisAngle(Y,a)
      p.multiplyScalar(size*(1+.21*sin(3*p.x+2*p.y+4*p.z+a)+.078*sin(11*p.x+31*p.z-5*a)))
      p.y*=height*flatten*(size>.62?.77:1)
      p.z*=depth
      const t=p.y/(size*height)
      const c=lit.clone().lerp(dark,min(1,max(0,.46-t)))
      if(size>.135&&t>.08)c.lerp(moss,.47+.47*sin(9.2*p.x+11.6*p.z+a))
      p.add(centre)
      highs.push(p.y)
      const k=rubble.vertex(p,c,p.x*.53+p.y*.34,p.z*.54-p.y*.44)
      start??=k
    }
    for(let i=0;i<triangles.length;i+=3){
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2]
      rubble.tri(start+a,start+b,start+c)
      if(max(highs[a],highs[b],highs[c])<.003||size<.035)rubble.simplify(3)
    }
  }
  function tuft(x,y,z,h,count){
    grass.plant(x,y,z)
    h*=(.13+.87*fertility(x,z))*(1-.44*trackWear(x,z))
    // Vary the edges of straw patches by position to keep the seeded
    // layout of the rest of the orchard intact.
    const dry=sin(z*1.45+x*.71)+cos(4.72*x-z*2.17)+.27*sin(8.58*x+3.21*z)>.65
    const base=colour(choose(dry?[0x392e12,0x303311,0x363017]:[0x151c0a,0x21240a,0x191c0b]))
    const bright=choose(dry?[0xa28c44,0xb59a4b,0x99822c,0xc3a864]:
      [0x626f21,0x8d993e,0x5a732f,0x7e8034,0xa2a841,0x627e31,0x424e1c])
    for(let j=0;j<count;j++){
      const a=angle(),drift=r(.13,.84)*h
      const ht=h*r(.52,1.16)*(1-.63*drift/h)
      blade(grass,V(x+r(-.133,.133)*h,y,z+r(-.13,.13)*h),drift*cos(a)-.025*h,drift*sin(a),
        ht,r(.096,.268)*h,r(.009,.026)*Math.sqrt(h),base,colour(bright,r(.67,1.49)))
    }
  }
  const shared={beam,layer,solid,living,grain,colour,r,angle,random,choose,V,rock}
  const foliage=makeFoliage(shared)
  const {plume,fern}=meadow({...shared,atlas:foliage.atlas})
  const growth=rootMap()
  ground.material.userData.water.growth.value=growth.map
  seed=96726
  seedDrifts({...shared,width,rail,bend,seams,tuft,plume,fern,dab:growth.dab})
  const leafSeed=seed
  seed=94309
  trackBeds({...shared,seams,tuft,plume,fern,dab:growth.dab})
  seed=leafSeed

  // Fallen leaves collect along the railheads and in windblown streaks.
  for(let i=0;i<1960;i++){
    const z=r(-16.95,17.97),x=random()<.62?choose([-1,1])*rail(z)*r(.72,1.3):r(-2.9,2.9)
    const c=colour(choose([0x97562a,0xba693a,0xc8781d,0xbd4213,0xa08242,0x755023]),r(.51,1.52))
    const t=angle(),l=r(.021,.12),dx=cos(t)*l,dz=sin(t)*l
    const p=V(x,r(.011,.018),z)
    diamond(litter,p,p.clone().add(V(dx,r(.006,.03),dz)),V(-dz*.24,0,dx*.24),c)
    if(l<.057)litter.simplify(6)
  }

  // The rail bed is a catchment. Silt lodges in broken joints, small
  // plants grow out of them and the prevailing wind collects leaf drifts.
  seed=824919
  for(const {x,z,w,d} of seams){
    const side=random()<.42
    const q=r(.014,.93)
    const ax=x+(side?q*w:0),az=z+(side?0:q*d)
    if(abs(ax)>3.11)continue
    const edge=abs(ax)>1.27
    for(let i=0;i<(edge?9:4);i++){
      const dx=r(-.21,.21),dz=r(-.18,.18)
      const tx=ax+dx*(side?1:.27),tz=az+dz*(side?.27:1)
      if(random()<.44)tuft(tx,.007,tz,r(.04,edge?.142:.092),5)
      if(random()<.26)rock(tx,.003,tz,r(.015,.041))
    }
    if(random()<.39){
      let l=V(ax,.012,az),a=r(-.4,.4)+(side?PI*.5:0)
      const c=colour(0x201a15)
      for(let i=0;i<8;i++){
        const dir=a+r(-.78,.78)
        const pt=l.clone().add(V(.078*cos(dir),r(-.001,.001),.092*sin(dir)))
        const width=(9-i)*.00187
        const k=litter.vertex(l,c)
        litter.vertex(pt,c)
        litter.vertex(pt.clone().add(V(-width*sin(dir),.0001,width*cos(dir))),c)
        litter.vertex(l.clone().add(V(-width*sin(dir),.0001,width*cos(dir))),c)
        litter.quad(k,k+1,k+2,k+3);l=pt
      }
    }
  }
  function fallenLeaf(x,z,size,lift=0){
    const a=r(-.82,.82)+PI*.88,dx=cos(a)*size,dz=sin(a)*size
    const y=lift+r(.012,.027)
    const center=colour(choose([0x92431b,0x6b2514,0xb4541d,0xbd711e,0x592b19,0xa27f34]),r(.48,1.41))
    const v=(along,side,roll,c)=>litter.vertex(V(x+along*dx-side*dz,y+size*roll,z+along*dz+side*dx),c)
    const k=v(.33,0,.034,center)
    let last
    for(const [l,b] of [[0,0],[.19,.17],[.2,.32],[.41,.22],[.62,.37],[.635,.122],
      [1,0],[.61,-.144],[.63,-.32],[.427,-.213],[.19,-.31],[.22,-.124],[0,0]]){
      const id=v(l,b,.2*abs(b)+.11*l*l,center.clone().multiplyScalar(r(.44,1.51)))
      if(last)litter.tri(k,last,id)
      last=id
    }
    litter.simplify(36,k+1,k+5,k+7,k+7,k+9,k+1)
  }
  for(let i=0;i<98;i++){
    const a=i%2?-1:1,x=a*(2.86-2.75*random()**2.4),z=r(-16,17)
    const count=i%4===0?14:4
    for(let k=0;k<count;k++)fallenLeaf(x+r(-.4,.39),z+r(-.26,.22),r(.054,.167))
  }

  shared.fern=fern
  seed=95173
  root.userData.bole=true
  orchardTree({...shared,...foliage})
  root.userData.bole=false
  seed=86457

  // Keep the framing vines stable when editing a distant row of arches.
  station({...shared,...foliage,ground,rubble,fallenLeaf,panes,width,bend,rail,tuft,plume,reseed:value=>{seed=value}})
  seed=12385
  root.userData.carriageLift=groundHeight(carriageBase.x,carriageBase.z)
  carriage({...shared,...foliage,lift:root.userData.carriageLift})
  delete root.userData.carriageLift
  for(const group of groups)group.finish()
  let lastDetail,lastTime
  function update(dt,time,player,boss,level,wind){
    if(level!==lastDetail){
      // On the middle Adaptive step, simplify the blades and fronds first.
      // The canopy, city and props retain their full detail until level 0.
      for(const group of groups)group.detail(level===0||level===1&&group.material.defines?.MEADOW)
      lastDetail=level
    }
    uniforms.season.value=time
    if(wind)uniforms.wind.value.copy(wind)
    // Flexible stalks take a fraction of a second to spring upright. Keep
    // a short, rate-independent trail for each actor, including leap height.
    for(const [wake,actor] of [[uniforms.reedWake.value,player],[uniforms.kingWake.value,boss]]){
      if(lastTime===undefined||time<lastTime||wake.distanceToSquared(actor)>16)wake.copy(actor)
      else wake.lerp(actor,1-Math.exp(-dt*6.6))
    }
    lastTime=time
    uniforms.reedPos.value.copy(player)
    uniforms.kingPos.value.copy(boss)
  }
  return {root,update,grain,growth:growth.map}
}
