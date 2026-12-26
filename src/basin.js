import * as T from 'three'
import {waterworks} from './waterworks.js'
import {escarpment} from './escarpment.js'
import {createSteam} from './steam.js'
import {buildIntake,buildTransfer} from './skyline.js'
import {buildLostCity} from './lost-city.js'
import {cataract} from './cataract.js'
import {BANK,SPILL_SCALE,westFalls,eastFalls} from './orchard-sites.js'

const {sin,cos,PI,min,max,floor,abs,hypot,pow}=Math
const tau=2*PI, vec=(...v)=>new T.Vector3(...v),up=vec(0,1,0)
// Expand the banks about the station while keeping the foot of every pier
// on the river bed. These factors are baked once, before visibility tiling.
const INTAKE=[1.74,1.11]
function place(p,stretch){
  p[0]*=stretch[0];p[2]*=stretch[0]
  if(p[1]>0)p[1]*=stretch[1]
}
const plus=(p,q)=>[p[0]+q[0],p[1]+q[1],p[2]+q[2]]
const point=(p,q,t)=>p.map((v,i)=>v+(q[i]-v)*t)
const color=(hex,gain=1)=>new T.Color(hex).multiplyScalar(gain)

// Group by compass sector so looking at one side of the valley doesn't
// submit all of the towers, ravines and tree crowns behind the camera.
function batch(){
  const positions=[],palette=[],coords=[],indices=[],details=[]
  function vertex(p,c,u=0,v=0,k=0){
    const i=positions.length/3
    positions.push(...p);palette.push(c.r,c.g,c.b);coords.push(u,v,k)
    return i
  }
  function quad(a,b,c,d){indices.push(a,b,d,d,b,c)}
  function face(a,b,c,d,paint,k=0,w=1,h=1,dark=1){
    const lower=dark===1?paint:paint.clone().multiplyScalar(dark)
    const i=vertex(a,lower,0,0,k)
    vertex(b,lower,w,0,k);vertex(c,paint,w,h,k);vertex(d,paint,0,h,k)
    quad(i,i+1,i+2,i+3)
  }
  function finish(root,name,material,stretch){
    if(!indices.length)return
    const g=new T.BufferGeometry()
    if(stretch)for(let i=0;i<positions.length;i+=3){
      positions[i]*=stretch[0];positions[i+2]*=stretch[0]
      if(positions[i+1]>0)positions[i+1]*=stretch[1]
    }
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('tint',new T.Float32BufferAttribute(palette,3))
    g.setAttribute('stamp',new T.Float32BufferAttribute(coords,3))
    g.setIndex(indices);g.computeBoundingSphere()
    const m=new T.Mesh(g,material)
    m.name=name;m.renderOrder=material.transparent?0:4;root.add(m)
    if(details.length){
      const simpler=[]
      let start=0
      for(const [from,to] of details){
        for(;start<from;start++)simpler.push(indices[start])
        start=to
      }
      for(;start<indices.length;start++)simpler.push(indices[start])
      m.userData.lean=new g.index.constructor(simpler,1)
      m.userData.full=g.index
      details.length=0
    }
    positions.length=palette.length=coords.length=indices.length=0
    return m
  }
  return {vertex,quad,face,finish,mark:()=>indices.length,
    trim(from){details.push([from,indices.length])},tri(a,b,c){indices.push(a,b,c)}}
}

const distantVertex=`
  attribute vec3 tint,stamp;
  varying vec3 paint,world,code,haze;
  varying float trans;
  uniform vec3 sunward,stormRay;
  uniform float lightning;
  #if defined(CANOPY) || defined(RAPIDS)
    uniform float age;
    uniform vec2 gust;
  #endif
  void main(){
    world=position;code=stamp;paint=tint;
    #ifdef CANOPY
      float phase=.53*world.x+.42*world.z-.67*world.y;
      world.xz+=gust*(.024+.019*sin(phase+age*1.53))*stamp.y;
      world.y+=.035*stamp.y*sin(phase-age*2.4);
    #endif
    #ifdef RAPIDS
      // Runnels remain anchored at their lip. Loose water is carried by the
      // same cross wind as the pennants and long grass on the station.
      float drift=.072+.052*sin(.78*world.y+.83*stamp.z-age*1.34);
      world.xz+=drift*gust*stamp.y*stamp.y;
    #endif
    vec3 line=position-cameraPosition;
    float meters=length(line);
    float gleam=pow(max(dot(line/max(meters,.001),sunward),.0),3.);
    float bank=exp(-abs(position.y+1.5)*.095);
    float low=1.-smoothstep(-42.,-2.,position.y);
    float attenuation=(.00262+bank*.0031)*meters+.88*low+1.21*smoothstep(275.,784.,meters);
    // Low spray softens the bottom storeys. The tops of the towers
    // stand above it, especially across the western spillway.
    float district=smoothstep(100.,296.,meters);
    float veil=district*(1.-smoothstep(7.,104.,world.y));
    // Keep the canopy, trunks and supporting ruins in the same air.
    // The first stand of trees is behind the last rail pier.
    attenuation+=.39*veil+.16*smoothstep(35.,122.,meters)*(1.-smoothstep(140.,325.,meters));
    // A broken inversion layer. Keep the upper structure and its gardens
    // readable as one silhouette instead of tinting the entire tower.
    attenuation-=.17*district*smoothstep(33.,93.,world.y);
    // Clear air above the western intake keeps the split parapets and
    // their roof gardens legible against the much more distant city.
    float intake=smoothstep(7.,23.,world.y)*smoothstep(12.,42.,-world.x)
      *smoothstep(39.,96.,-world.z)*(1.-smoothstep(153.,265.,meters));
    trans=exp(-attenuation*(1.-.34*intake));
    // Warm light filters through the canopy above the line, while the
    // ravine below stays cool. Leave a sliver of blue in distant shadow.
    float gold=smoothstep(-6.,12.,world.y)*smoothstep(.05,.79,-line.z/max(.001,meters));
    haze=vec3(.137,.179,.194)+gleam*vec3(.214,.166,.087)+.022*bank+vec3(.141,.192,.218)*low;
    haze=mix(haze,vec3(.312,.362,.389),smoothstep(115.,572.,meters)*.91);
    haze+=gold*vec3(.031,.012,-.022);
    haze+=veil*vec3(.062,.064,.047);
    // On high silhouettes the intervening air picks up the deeper
    // cloud colour overhead. Keep the low terraces in warm spray.
    float zenith=smoothstep(.12,.32,line.y/max(.001,meters));
    haze-=smoothstep(312.,602.,meters)*zenith*vec3(.109,.108,.089)*(1.-gleam*.65);
    // The storm break catches the roofs before it reaches the valley floor.
    float storm=lightning*pow(max(0.,dot(line/max(meters,.001),stormRay)),10.);
    float edge=smoothstep(-15.,45.,world.y);
    haze+=vec3(.197,.273,.391)*storm*(.24+.76*edge);
    paint+=vec3(.066,.096,.14)*storm*edge;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`
const distantFragment=`
  uniform sampler2D field;
  uniform float age;
  varying vec3 paint,world,code,haze;
  varying float trans;
  void main(){
    if(code.z>3.5){
      // The outer district covers only a few pixels per floor. Fade the
      // sidelights before they alias and keep the eroded contour readable.
      vec2 level=code.xy;
      vec2 texel=fwidth(level);
      vec4 wear=texture2D(field,(world.xy+world.zy*vec2(.74,.43))*vec2(.010,.0029));
      vec4 shell=texture2D(field,vec2(world.x+.76*world.z,world.y)*vec2(.006,.0031));
      vec3 side=normalize(cross(dFdx(world),dFdy(world)));
      float facing=dot(side,vec3(-.59,.26,.76));
      float sunlit=smoothstep(-.33,.79,facing);
      vec3 face=paint*(.37+.46*wear.g+.34*wear.r)*(.64+1.84*sunlit);
      if(code.z>4.5){
        vec2 window=abs(fract(level)-.5);
        float rows=1.-smoothstep(.48,1.27,texel.y);
        float cols=1.-smoothstep(.43,1.31,texel.x);
        float row=1.-smoothstep(.23,.44,window.y);
        float gap=1.-smoothstep(.32,.46,window.x);
        float glazing=mix(.57,row,rows)*mix(.78,gap,cols);
        float storey=1.-smoothstep(.014,.11,abs(fract(level.y*.2)-.5));
        float core=smoothstep(.37,.47,abs(fract(level.x*.157)-.5));
        float open=smoothstep(.53,.76,shell.r*.53+wear.r*.28+shell.g*.19);
        float mirror=smoothstep(.45,.82,wear.g*.38+shell.g*.33+wear.b*.29);
        vec3 glass=mix(vec3(.005,.009,.014),vec3(.47,.526,.557),mirror*(.33+.67*sunlit));
        face=mix(face,glass,glazing*(1.-core*.79));
        face*=1.-.93*open;
        face+=vec3(.187,.161,.118)*(storey+.36*core)*(.32+.79*sunlit)*(1.-open);
        // Vertical runs of moss follow the mullions beneath missing panes.
        float roots=smoothstep(.51,.714,wear.r*.37+shell.b*.25+shell.r*.29+wear.g*.09);
        vec3 moss=mix(vec3(.018,.032,.014),vec3(.132,.162,.034),sunlit*wear.b);
        face=mix(face,moss,roots*(.74+.19*core));
      }
      float lip=smoothstep(4.,91.,world.y);
      float vapour=smoothstep(.23,.87,shell.r)*(.26-.13*lip);
      float contrast=min(.82,trans*(1.04+.58*lip)*(1.-vapour));
      gl_FragColor=vec4(mix(haze,face,contrast),1.);
      return;
    }
    vec2 p=world.xz+world.y*vec2(.16,.04);
    vec4 n=texture2D(field,p*.032);
    vec4 n2=texture2D(field,(world.xy+world.zy*vec2(.71,.4))*.042);
    vec3 c=paint;
    vec2 course=vec2(world.x+.75*world.z,world.y);
    vec4 grain=texture2D(field,course*vec2(.294,.046));
    vec4 wet=texture2D(field,course*vec2(.112,.028)+vec2(.22,.59));
    if(code.z>2.5){
      float stripe=(1.-smoothstep(.069,.076,abs(.621-code.y)))*smoothstep(.45,.57,grain.b+.31*n.g);
      c=mix(c,vec3(.276,.083,.031),stripe*.86);
      c*=.64+.53*grain.g+.25*wet.g;
      c=mix(c,vec3(.048,.043,.019),smoothstep(.61,.85,.67*wet.g+.54*grain.b)*.72);
    }else if(code.z>1.5){
      // Inset glass behind the relief of floor slabs, mullions and ducts.
      vec2 cell=fract(code.xy);
      vec2 index=floor(code.xy);
      vec4 noise=texture2D(field,(index+floor(world.xy*.021)+.5)/512.);
      float moisture=noise.a;
      float glass=step(.11,cell.x)*step(.19,cell.y)*step(cell.y,.94);
      float bevel=step(.1,cell.x)*step(.167,cell.y)*step(cell.y,.968);
      float panes=step(.001,cell.x)*step(.975,fract(cell.x*2.));
      float hole=step(.712,moisture);
      vec3 pane=mix(vec3(.012,.025,.028),vec3(.206,.27,.283),.79*moisture*moisture+.31*n2.g);
      pane*=mix(1.,.16,hole)*(.5+.58*smoothstep(.14,.73,cell.y));
      c=mix(c*vec3(1.21,1.16,1.03),c*.177,bevel);
      c=mix(c,pane,glass*(1.-panes));
      c*=.53+.39*step(.059,cell.y)+.2*step(.125,cell.y);
      float damp=.43*n.r+.34*wet.g+.19*n2.b+.21*grain.a;
      float ivy=smoothstep(.668,.806,damp);
      c=mix(c,vec3(.04,.07,.015)*(.29+n2.b+grain.a),ivy);
      c*=.61+.66*grain.r+.22*grain.b;
      c+=.064*step(cell.y,.045)*(.3+.9*grain.b);
    }else if(code.z>.5){
      // Wet basalt with weathering along its ledges.
      vec2 bed=vec2(world.x+world.z*.714,world.y+world.x*.15+world.z*.057);
      vec4 ledges=texture2D(field,bed*vec2(.041,.251)+wet.rg*.037);
      vec4 chips=texture2D(field,vec2(world.z-.612*world.x,bed.y)*vec2(.33,.41)+n2.bg*.04);
      float seam=dot(ledges,vec4(.45,.30,.18,.07));
      float fleck=smoothstep(.23,.73,chips.g*.39+chips.r*.33+n2.b*.28);
      float fracture=1.-smoothstep(.0,.069,abs(seam-.59));
      float salt=step(.762,chips.g*.42+chips.a*.34+grain.g*.24);
      c*=.19+.52*fleck+.34*chips.b+.21*grain.a+.27*seam;
      c*=1.-.56*fracture;
      c+=vec3(.102,.081,.055)*salt;
      float moss=smoothstep(.477,.72,wet.g*.35+chips.b*.21+n.r*.37+n.a*.15);
      c=mix(c,vec3(.04,.056,.016)*(.18+n.b+.64*chips.g),moss*(1.-.56*fracture));
    }
    c*=.49+.55*n.g+.25*n2.b+.19*n2.a;
    c*=.67+.57*smoothstep(.31,.65,n.r*.68+wet.g*.32);
    vec3 fog=haze+(.074*n.r-.037)*vec3(.82,.94,1.)*trans;
    gl_FragColor=vec4(mix(fog,c,trans),1.);
  }`
const cascadeFragment=`
  uniform sampler2D field;
  uniform float age;
  varying vec3 paint,world,code,haze;
  varying float trans;
  void main(){
    vec2 uv=code.xy;
    // The drop of a ribbon is quadratic in v. Advection in this coordinate
    // therefore accelerates the foam from the spillway lip into the basin.
    bool flood=code.z>39.;
    float time=age*(flood?fract(code.z):mix(.273,.349,fract(code.z)))-uv.y;
    float k=code.z+uv.x;
    vec4 flow=texture2D(field,vec2(.28*k,.13*code.z+.07*uv.y));
    float bend=.087*(flow.g-.5)+.016*(flow.b-.5);
    vec4 rapid=texture2D(field,vec2((k+bend)*.56,time*.43+world.z*.004));
    vec4 fines=texture2D(field,vec2((k+bend)*1.77+.05*rapid.r,-time*.94));
    vec4 stream=texture2D(field,vec2((k+bend)*.76+rapid.g*.026+world.x*.024,world.z*.033-.34*time));
    float weight=rapid.r*.32+rapid.g*.22+rapid.b*.09+fines.g*.23+fines.b*.14;
    float edge=smoothstep(.0,.17,min(uv.x,1.-uv.x)+.127*(rapid.g-.5)-.115*fines.g);
    float gap=smoothstep(.16,.6,.54*flow.r+.28*flow.g+.18*stream.g);
    edge*=.073+.927*gap;
    float ribbon=smoothstep(.14,.86,.34*stream.r+.32*stream.g+.27*stream.b+.07*fines.b);
    float veil=weight*edge*(.71+pow(1.-uv.y,4.)*.73);
    float foam=smoothstep(.78,1.,uv.y)*stream.b+.23*(1.-smoothstep(.0,.12,uv.y));
    vec3 c=mix(vec3(.022,.067,.081),vec3(.55,.709,.739),smoothstep(.19,.89,veil*.56+.67*ribbon));
    float stria=texture2D(field,vec2(k*2.83+rapid.g*.022,world.z*.006-.172*time)).b;
    float boil=smoothstep(.44,.88,rapid.b*.27+fines.g*.26+fines.r*.18+stream.g*.21+stria*.08);
    c*=.27+.51*stream.g+.28*fines.r+.444*stria;
    c+=foam*.39+boil*vec3(.46,.5,.544)*(.56+.46*rapid.a);
    float alpha=edge*(.062+.62*ribbon+.34*weight)*smoothstep(.13,.49,stream.r*.71+fines.g*.29);
    if(flood){
      float sheet=1.-step(79.,code.z);
      float outflow=smoothstep(.55,.93,uv.y);
      float lip=1.-smoothstep(.01,.22,uv.y);
      float foamCore=smoothstep(.27,.73,.35*rapid.g+.33*weight+.19*stria+.13*stream.r);
      float froth=foamCore*(.21+.51*lip+.58*outflow);
      c=mix(c,vec3(.106,.34,.474)*(.27+.85*ribbon),sheet*.62);
      c+=vec3(.36,.48,.51)*froth+vec3(.31,.41,.45)*lip*stream.b;
      // Carry narrow bands of aerated water down the broad sheets. The
      // stream texture follows fall time, so the crests stretch under gravity.
      float crest=smoothstep(.48,.82,.49*stream.g+.31*stria+.20*fines.g);
      c+=vec3(.32,.36,.35)*crest*(.58+.42*sheet);
      float width=smoothstep(0.,.21,min(uv.x,1.-uv.x)+.096*(rapid.g-.5));
      alpha=mix(alpha*1.18,max(alpha,width*(.32+.45*weight)),sheet);
      alpha*=1.-smoothstep(.969,1.,uv.y);
    }
    // Cool reflected light between the white strands of foam.
    c*=mix(vec3(.49,.85,1.18),vec3(1.),smoothstep(.25,.76,foam+boil));
    gl_FragColor=vec4(mix(haze,c*paint,trans),min(1.,alpha));
  }`

// Slender rain forest trees. Several non-coplanar sprays make up a crown.
// The alpha texture only cuts the edges of the leaf clusters.
function crownTexture(){
  let seed=4135
  const random=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
  const s=256,canvas=document.createElement('canvas')
  canvas.width=canvas.height=s
  const g=canvas.getContext('2d')
  // The darkest clusters sit on the inside of a fan. Looser, brighter
  // sprays pick up the light at its rim, leaving holes through to the sky.
  for(let j=0;j<183;j++){
    const a=random()*tau,b=pow(random(),.66)*96*(1+.108*sin(a*4.3)+.061*sin(a*9.1))
    const cx=128+cos(a)*b, cy=126+sin(a)*b*.87+cos(a*3)*7
    const size=6+random()*21
    const tone=67+(125-cy)*.57+random()*89
    for(let l=0;l<65;l++){
      const phi=random()*tau,r=pow(random(),.59)*size,x=cx+cos(phi)*r,y=cy+sin(phi)*r*.76
      const light=floor(min(255,max(28,tone+random()*67+(cy-y)*4.1)))
      g.fillStyle='rgb('+light+','+light+','+light+')'
      g.beginPath();g.ellipse(x,y,.76+random()*3.51,.7+random()*1.92,phi,0,tau);g.fill()
    }
  }
  const tex=new T.CanvasTexture(canvas)
  tex.needsUpdate=true
  return tex
}
const crownFragment=`
  uniform sampler2D leaf,field;
  varying vec3 paint,world,code,haze;
  varying float trans;
  void main(){
    vec4 wood=texture2D(field,(world.xy+world.zy*vec2(.61,.47))*.083);
    vec4 spray=texture2D(leaf,code.xy+(wood.gb-.5)*.038);
    if(spray.a<.25+.36*wood.b) discard;
    float dapple=smoothstep(.255,.87,spray.r)*(.48+.96*code.y);
    float light=pow(max(0.,code.y),3.)*spray.g;
    vec3 c=paint*(.185+1.32*dapple)*vec3(.895,.997,.845);
    c*=.39+.57*wood.r+.52*wood.g+.29*wood.b;
    c+=light*vec3(.247,.186,.048)*(.37+.27*sin(world.z*.96+world.x*.76)+.61*wood.b);
    c*=1.-.56*(1.-smoothstep(-6.,3.,world.y));
    gl_FragColor=vec4(mix(haze,c,trans),1.);
  }`

// All distances are metres. The watercourse runs below the railway and
// the spillways face into it. Nothing moves with the player's camera.
export function createBasin(air) {
  const root=new T.Group()
  root.name='Raincatcher Valley'
  let seed=17952
  const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
  const r=(a,b)=>a+(b-a)*rand(), choice=a=>a[floor(rand()*a.length)]
  const {uniforms}=air
  const fixed=new T.ShaderMaterial({uniforms,vertexShader:distantVertex,fragmentShader:distantFragment,side:T.DoubleSide})
  const leaf=new T.ShaderMaterial({defines:{CANOPY:1},uniforms:{...uniforms,leaf:{value:crownTexture()}},vertexShader:distantVertex,
    fragmentShader:crownFragment,side:T.DoubleSide})
  const curtain=new T.ShaderMaterial({defines:{RAPIDS:1},uniforms,vertexShader:distantVertex,fragmentShader:cascadeFragment,side:T.DoubleSide,
    transparent:true,depthWrite:false,forceSinglePass:true})
  const fogSources=[],steamSources=[],sprayBeds=[]
  const solid=batch(),grove=batch(),spray=batch(),falls=batch()
  const slate=()=>color(choice([0x53595b,0x4c5859,0x464e4c,0x344541,0x4c5148]),r(.55,1.18))
  const cast=()=>color(choice([0x776e5b,0x6f705e,0x757669,0x72736a,0x6e786f,0x607171]),r(.65,1.04))
  const metal=()=>color(choice([0x50483e,0x76604a,0x3f4a48,0x443e33,0x473830]))
  const forest=()=>color(choice([0x67672d,0x555e24,0x797e45,0x444e23,0x575d28,0x454b29,0x384925,0x647138]),r(.78,1.58))
  const sun=uniforms.sunward.value
  const stats={towers:0,trees:0,falls:0,spires:0,brokenLines:0,cataracts:0,coolingDrums:0}
  function cistern(x,z,y,radius,heading){
    const saved=seed
    x*=2.52;z*=2.52;y*=1.49;radius*=1.51
    waterworks({solid,beam,ivy,tree,cable,color},x,z,y,radius,heading)
    steamSources.push([x,y+radius*.59,z,1.21])
    seed=saved
  }
  // Carry the far roof anchors into the four existing bank batches. The
  // banks expand once at upload. Convert from world metres on insertion.
  const ledges=[[],[],[],[]]
  function roof([x,y,z],radius,drop){
    const bank=abs(x)>abs(z)?(x<0?1:3):(z<0?0:2)
    ledges[bank].push([x/BANK[0],y/BANK[1],z/BANK[0],radius/BANK[0],drop/BANK[1]])
  }
  function growRoofs(bank){
    const saved=seed
    seed=6841+bank*140
    for(const [x,y,z,w,h] of ledges[bank]){
      const crownHeight=w*r(.63,1.36)
      const c=forest()
      if(sin(17*x-5*z)>.82)c.lerp(color(0xab7334),.64)
      crown(x,y+crownHeight*.47,z,w*r(1.17,1.72),crownHeight,c)
      crown(x+w*.66,y+w*.79,z,w*r(.57,1.04),w*r(.87,1.51),forest(),true)
      ivy([x,y,z],h,w)
      if(h>11)ivy([x-w*.85,y,z],h*.53,w*.69)
    }
    ledges[bank].length=0
    seed=saved
  }
  let region=0
  function finish(stretch){
    const far=region<8
    // Draw the close banks before far architecture. This lets hidden
    // windows and distant sprays fail the depth test behind the cliffs.
    solid.finish(root,'Civil works · '+region,fixed,stretch).renderOrder=far?7:4
    const thick=grove.finish(root,'Forest · '+region,leaf,stretch)
    if(thick)thick.renderOrder=far?8:5
    const crowns=spray.finish(root,'Fine canopy · '+region,leaf,stretch)
    if(crowns)crowns.renderOrder=far?8:5
    region++
  }
  function beam(a,b,w,h,c,taper=1){
    const start=solid.mark()
    const d=vec().fromArray(b).sub(vec().fromArray(a)).normalize()
    const u=vec().crossVectors(d,abs(d.y)>.99?vec(1,0,0):up).normalize().multiplyScalar(w*.5)
    const v=vec().crossVectors(d,u).normalize().multiplyScalar(h*.5)
    const pts=[]
    for(const p of [a,b])for(const i of [-1,1])for(const j of [-1,1]){
      const t=p===a?1:taper
      pts.push([p[0]+(u.x*i+v.x*j)*t,p[1]+(u.y*i+v.y*j)*t,p[2]+(u.z*i+v.z*j)*t])
    }
    for(const [i,j,l] of [[0,1,.48],[1,3,.96],[3,2,.51],[2,0,1.31]])
      solid.face(pts[i],pts[j],pts[j+4],pts[i+4],c.clone().multiplyScalar(l))
    if(max(w,h)<.173&&abs(a[1]-b[1])<.81)solid.trim(start)
  }
  function block(x,bottom,z,w,h,d,c,material=0,angle=0){
    const start=solid.mark()
    const a=cos(angle),b=sin(angle)
    const corners=[]
    for(const j of [-1,1])for(const i of [-1,1]) {
      const vx=x+(i*a*w+j*b*d)*.5,vz=z+(j*a*d-i*b*w)*.5
      corners.push([vx,bottom,vz],[vx,bottom+h,vz])
    }
    for(const [s,t,nx,nz,len] of [[0,2,-b,-a,w],[2,6,a,-b,d],[6,4,b,a,w],[4,0,-a,b,d]]){
      const factor=.47+.67*max(0,nx*sun.x+nz*sun.z)
      solid.face(corners[s],corners[t],corners[t+1],corners[s+1],c.clone().multiplyScalar(factor),
        material,max(1,Math.round(len/1.6)),max(1,Math.round(h/2.95)),material===2?.44:.74)
    }
    solid.face(corners[1],corners[3],corners[7],corners[5],c.clone().multiplyScalar(1.21))
    if(bottom>-19)solid.face(corners[0],corners[2],corners[6],corners[4],c.clone().multiplyScalar(.25))
    if(h<.215||max(w,d)<.38)solid.trim(start)
  }
  function cable(a,b,sag,weight){
    let prev=a
    const shade=color(0x363027)
    // A parabolic span's maximum chord error is sag / segments². Keep the
    // full curve on long spans and skip subpixel subdivisions on roof stays.
    const distance=max(1,min(hypot(a[0],a[2]),hypot(b[0],b[2])))
    const segments=min(12,max(3,Math.ceil(Math.sqrt(sag*2600/distance))))
    for(let i=1;i<=segments;i++){
      const t=i/segments,p=point(a,b,t)
      p[1]-=sag*4*t*(1-t)
      beam(prev,p,weight,weight,shade)
      prev=p
    }
  }
  function crown(x,y,z,w,h,c,thin=false){
    const g=thin?spray:grove
    const heading=r(0,tau)
    for(let k=0;k<(thin?2:3);k++){
      const a=heading+k*1.05,dx=cos(a)*w,dz=sin(a)*w
      const t=k===2?.56:.091
      const l=sin(a)*t*w,b=-cos(a)*t*w
      const skew=.18*h*cos(heading*11.1+2*k)
      g.face([x-dx+l,y-h-skew,z-dz+b],[x+dx+l,y-h+skew,z+dz+b],
        [x+dx-l,y+h+skew,z+dz-b],[x-dx-l,y+h-skew,z-dz-b],c,0,1,1,.46)
    }
  }
  function tree(x,y,z,height,thin=false,dry=0){
    stats.trees++
    // Straggly saplings, wide crowns and the narrow windbreaks on the
    // banks share a root system. Preserve the placement seed of each grove.
    const habit=sin(7.31*x-3.792*z+y*.82)
    const h=height*(habit<-.61?1.29:habit>.64?.84:1)
    const w=r(.305,.574)*height*(habit<-.61?.68:habit>.64?1.12:1)
    const top=[x+r(-.16,.16)*h,y+h*.62,z+r(-.13,.13)*h]
    const c=forest()
    // Bleached runs of foliage on exposed benches, with darker copper in
    // the lee of a ridge. Hold the placement seed of the parent grove.
    const exposure=.57*sin(x*.38-z*.21+y*.72)+.43*cos(z*.46+x*.17)
    if(dry||exposure>.61)c.lerp(color(habit>.23?0xaa772e:0x89512b),max(dry,.74*exposure))
    else if(cos(9.31*x+2.21*z)>.963)c.lerp(color(0xad691a),.63)
    const trunk=color(0x342e1d)
    beam([x,y-.39,z],top,w*.122,w*.126,trunk)
    const breadth=w*r(.61,1.04)
    crown(...top,w,habit<-.61?.486*h:breadth,c)
    if(!thin&&h>2.2&&x*x+z*z<75*75){
      const saved=seed
      // Growth from the shoulder and the understory break up the
      // exposed trunks on the near, low sections of the gorge.
      for(let n=0;n<4;n++){
        const a=habit+n*2.4,reach=w*(.6+.25*sin(a))
        const size=r(.39,.61)*w
        const p=point([x,y,z],top,r(.36,.92))
        const q=plus(p,[reach*cos(a),r(.07,.21)*h,reach*sin(a)])
        beam(p,q,h*.01,h*.016,trunk)
        crown(...q,size,size*r(.48,.83),c.clone().multiplyScalar(r(.58,1.67)),true)
      }
      crown(x,y+.14*h,z,w*.69,h*.19,c.clone().multiplyScalar(.61),true)
      seed=saved
    }
    if(!thin&&h>1.13){
      for(let i=0;i<3;i++){
        const a=i*2.09+r(-.4,.4)
        const span=w*(habit<-.61?.41:.69+.18*cos(i+7*z))
        const v=[top[0]+span*sin(a),top[1]+r(-.21,.7)*w,top[2]+span*cos(a)]
        if(h>4.8)beam(point([x,y,z],top,.55),v,h*.021,h*.024,trunk)
        crown(...v,w*(.68+.14*sin(x+i)),habit>.64?w*.45:w*.66,c.clone().multiplyScalar(r(.83,1.68)),true)
      }
    }
  }
  function ivy(p,h,w){
    // Undercut patches form actual hanging strips on weathered facades.
    const c=forest(),bend=r(-.62,.62),dir=r(-.4,.4)
    for(let j=0;j<3;j++){
      const t=(j+.5)/3
      crown(p[0]+bend*t,p[1]-t*h,p[2]+dir*t,w*(1.4-t),h*.33,c.clone().multiplyScalar(1-t*.42),j!==0)
    }
  }
  // The taper and open top storeys break the rectangular tower silhouette.
  function tower(x,z,w,d,y,style=0,turn=0){
    stats.towers++
    const far=hypot(x,z)>235
    const bottom=-46,c=cast(),shade=metal()
    const coord=(i,k)=>[x+i*cos(turn)+k*sin(turn),z+k*cos(turn)-i*sin(turn)]
    function box(i,k,b,width,height,depth,paint,mat=0){
      const [X,Z]=coord(i,k);block(X,b,Z,width,height,depth,paint,mat,turn)
    }
    box(0,0,bottom,w,y-bottom,d,c,2)
    const identity=cos(x*2.09+z*.569)
    const riser=(style===1?6:style===2?3.5:0)*(1+.3*identity)
    const stages=far?2:5
    for(let j=0;j<stages;j++){
      let level=y-j*(far?8.9:5.88)
      if(level<bottom+1)break
      if(j===0||level>-11)box(0,0,level-.36,w+.54,.4,d+.57,c.clone().multiplyScalar(.83))
    }
    for(let j=-1;j<=1;j+=2)for(let k=-1;k<=1;k+=2){
      const height=max(1,y+46+riser+(style===2?r(-2,1.4):0))
      box(j*w*.48,k*d*.49,-46,.57,height,.61,c.clone().multiplyScalar(.67))
    }
    if(riser){
      box(-w*.15,d*.16,y,w*.52,riser+r(.28,3.7),d*.43,c)
      if(identity>-.58)box(0,d*.05,y+riser-.24,w*.99,.32,d*.94,shade)
      else box(-w*.18,d*.05,y+riser-.24,w*.62,.45,d*.94,shade)
      if(!far)for(let j=-1;j<=1;j++)for(const k of [-1,1])
        box(j*.24*w,k*d*.462,y-.38,.23,riser+.4,.22,shade)
    }
    if(style===0||style===1){
      const p=coord(w*.28,-d*.19),len=r(2,11)
      const here=[p[0],y+riser,p[1]]
      box(w*.28,-d*.19,y+riser,1.53,len*.44,1.48,shade)
      beam(here,plus(here,[.08,len,0]),.26,.26,c)
      if(!far){
        const radio=plus(here,[.08,len,0])
        beam(plus(here,[-.9,len*.71,0]),plus(here,[.9,len*.71,0]),.138,.127,shade)
        beam(plus(here,[.39,len*.65,.14]),plus(here,[.39,len*1.15,.14]),.12,.095,shade)
        cable(plus(here,[-1.6,0,.74]),radio,.36,.064)
      }
    }
    if(!far){
      const s=z<0?1:-1
      // Outside stair landings, deep fins, drain stacks and broken roof rails.
      // Their positions follow the same local axes as the glazing behind them.
      const levels=min(7,Math.floor((y+15)/2.95))
      const side=x<0?1:-1
      for(let j=0;j<levels;j++){
        const ht=y-.34-j*2.95
        box(side*.315*w,s*(d*.5+.33),ht,.35*w,.19,.93,shade)
        box(side*.32*w,s*(d*.5+.74),ht+.98,.356*w,.07,.08,c)
        box(side*(w*.5+.16),-.19*d,ht,.54,.14,.56*d,shade)
        if((j+style)%3===0){
          const pos=coord(side*.27*w,s*(d*.5+.88))
          ivy([pos[0],ht+.3,pos[1]],r(2.4,9.8),r(.64,1.8))
        }
      }
      for(let i=-2;i<=2;i++){
        box(side*(w*.5+.12),d*.202*i,-22,.32,y+22.5,.21,c)
        box(w*.225*i,s*(d*.5+.16),-22,.228,y+22.7,.38,c)
        if(i>0)box(.221*w*i+.22,s*(d*.5+.28),-24,.097,y+23.1,.113,shade)
      }
      const lip=coord(-side*.27*w,s*(.5*d+.33))
      ivy([lip[0],y+.7,lip[1]],r(7.4,21.5),r(1.12,2.31))
      for(let i=-2;i<2;i++){
        const pos=coord(.21*w*i,s*(d*.5+.18))
        if(i===-2||i===1){
          beam([pos[0],-23,pos[1]],[pos[0],y+.46,pos[1]],.19,.23,shade)
        }
        if(rand()<.85)ivy([pos[0],y+.32,pos[1]],r(3,17),r(.63,2))
      }
      for(const sign of [-1,1]){
        const u=coord(-Math.sign(x)*.53*w,sign*d*.36)
        ivy([u[0],y+.3,u[1]],r(6,15),r(.6,1.6))
      }
      for(let j=0;j<4;j++){
        const p=coord(w*r(-.49,.49),d*r(-.5,.5))
        tree(p[0],y,p[1],r(1.1,4.3))
      }
      const saved=seed
      // Different eras of plant on the same concrete building system.
      // Leave some of the original skeletons completely open to the sky.
      if(identity>.32){
        const roof=y+riser+.08
        const depth=min(d*.44,4.7)
        for(let j=0;j<5;j++){
          const dx=(j-2)*w*.175
          const h=(2.31+cos(j*.37+z)*1.74)*(j===0||j===4?.63:1)
          box(dx,.05*d,roof-.36,.14*w,h,depth,shade)
          box(dx,.05*d,roof+h-.41,.15*w,.17,depth+.16,c)
          if(j%2===0)box(dx,.05*d,roof+h-.24,.61,r(1.64,4.32),.71,shade)
          const corner=coord(dx,s*d*.46)
          if(j!==1)ivy([corner[0],roof,corner[1]],r(3.6,12.3),r(.64,1.6))
          if(j>2)tree(corner[0],roof,corner[1],r(2.59,4.52))
        }
      }else if(identity<-.34){
        // Undulating, corroded vents on a torn cooling tower.
        const origin=coord(-w*.02,d*.047),rad=min(w,d)*.32
        const ht=y+riser,top=ht+rad*1.45
        const v=(j,s,y)=>[origin[0]+rad*cos(j*tau/13)*s,y,origin[1]+rad*sin(j*tau/13)*s]
        for(let j=0;j<13;j++){
          const paint=c.clone().multiplyScalar(.66+.33*sin(j*tau/13+.83))
          const lift=sin(j*7+x)*.45
          for(const [u,bottom,l,t] of [[1.31,y,.87,ht+rad*.63],[.87,ht+rad*.63,.96,top]]){
            if(j%5!==1)solid.face(v(j,u,bottom),v(j+1,u,bottom),v(j+1,l,t),v(j,l,t),paint,3,1,1,.52)
          }
          beam(v(j,1.31,y),v(j,.96,top+lift),.19,.21,shade)
          if(j%4!==2)beam(v(j,.96,top-.37),v(j+1,.96,top-.37),.28,.46,shade)
          if(j%3===1)ivy(v(j,1.,top-.25),r(2.7,8.4),r(.58,1.3))
        }
      }
      seed=saved
    }else tree(x,y+riser,z,r(1.6,5.7),true)
  }
  // Cliff piers have individually fractured ledges, deep folds and fishtail
  // roots. The faceted centre is hidden by several intersecting shelves.
  function outcrop(x,y,z,w,d,cover=6,island=false){
    x*=1.34;z*=1.34;w*=1.31;d*=1.31;y*=1.58
    const n=12,c=slate(),a=r(0,tau)
    const noise=Array.from({length:n},()=>r(.79,1.21))
    const plate=[]
    for(const [level,factor] of [[-47,1.33],[y-5,1.02],[y-1.7,.96],[y,.82]]){
      let ridge=[]
      for(let j=0;j<n;j++){
        const h=a+j*tau/n
        const rad=factor*noise[j]*r(.93,1.07)
        ridge.push([x+w*rad*sin(h),level+r(-.59,.56),z+d*rad*cos(h)])
      }
      plate.push(ridge)
    }
    for(let j=0;j<n;j++){
      const k=(j+1)%n,t=plate[3]
      const tint=r(.47,1.38)
      for(let l=0;l<3;l++){
        const from=plate[l],to=plate[l+1]
        solid.face(from[j],from[k],to[k],to[j],c.clone().multiplyScalar(tint),1,1,1,l===0?.25:.71)
      }
      const shade=forest().multiplyScalar(.73)
      solid.tri(solid.vertex(t[j],shade,0,0,1),solid.vertex(t[k],shade,0,0,1),solid.vertex([x,y+.14,z],shade,0,0,1))
      if(j%2===0){
        tree(...t[j],r(1.28,4.1),true)
        if(rand()<.46)ivy(t[j],r(3,9),r(.74,2.6))
      }
    }
    for(let j=0;j<cover*3;j++){
      const a=n*j/(cover*3),r0=r(.32,.98)
      const lip=point(plate[3][floor(a)],plate[3][(floor(a)+1)%n],a-floor(a))
      const root=point([x,y+.14,z],lip,r0)
      const ht=r(1.3,5)*(1.65-r0)
      tree(...root,ht,j%4===0)
      if(j%3===0)ivy(lip,r(2.8,8.3),r(1.3,2.65))
    }
    if(island){
      // Seen from the top of the viaduct. Blanket the cap in low scrub
      // instead of detailing the cliff faces hidden below the water mist.
      const count=Math.ceil(w*d*2.8)
      for(let j=0;j<count;j++){
        const a=n*((j*.618034)%1),k=floor(a)
        const lip=point(plate[3][k],plate[3][(k+1)%n],a-k)
        const p=point([x,y+.14,z],lip,Math.sqrt((j+.5)/count))
        const size=r(.7,1.41),height=size*r(.48,1.04),shade=forest()
        crown(p[0],p[1]+size*.34,p[2],size,height,shade,true)
        // Pitch the top spray towards the rail. This is the part visible
        // when looking straight down, so retain it on the light preset.
        const dx=size*cos(a),dz=size*sin(a)
        const cap=(u,v)=>[p[0]+u*dx+v*dz,p[1]+height*(.57+.18*u+.36*v),p[2]+u*dz-v*dx]
        grove.face(cap(-1,-1),cap(1,-1),cap(1,1),cap(-1,1),shade,0,1,1,.64)
      }
      return
    }
    // Overlapping shelves with broken brows. The projecting lip shades the
    // fracture below it. Root curtains hang off the lip and into that shade.
    const saved=seed
    for(let j=0;j<n;j++){
      const k=(j+1)%n
      const centre=[x,y,z]
      // Split the sheer drop into irregular buttresses of basalt. Their
      // foot follows the sloped face so they join the next shelf below.
      const buttressSeed=seed
      if(j%3!==0){
        const a=plate[2][j],b=plate[2][k],t=r(.23,.77)
        const width=r(.13,.36),jut=r(.46,1.84),drop=r(.36,.96)
        const dir=vec().fromArray(point(a,b,t)).sub(vec(...centre));dir.y=0;dir.normalize()
        const strip=(u,h,out)=>{
          const top=point(a,b,u),bottom=point(plate[0][j],plate[0][k],u)
          const p=point(top,bottom,drop*h)
          return plus(p,[dir.x*jut*out,0,dir.z*jut*out])
        }
        const col=c.clone().multiplyScalar(r(.73,1.15))
        let prev
        for(const [level,out] of [[0,-.23],[r(.036,.063),.77],[r(.09,.25),1.25],[r(.3,.54),.85],[1,-.35]]){
          const slant=r(-.05,.05),skew=r(.72,1.15)
          const row=[strip(t-width*skew,level,-.28),strip(t+slant-width*.5,level,out),
            strip(t+slant+width*.37,level,out*1.21),strip(t+width,level,-.38)]
          if(prev)for(let i=0;i<3;i++){
            const pigment=col.clone().multiplyScalar(i===0?.56:i===1?1.19:.85)
            solid.face(row[i],row[i+1],prev[i+1],prev[i],pigment,1,1,1,.58)
          }
          if(level>.063&&level<.27&&j%2===0){
            const p=point(row[1],row[2],.5)
            ivy(p,r(4,10),r(.58,1.43))
            crown(...p,1.53,.74,forest(),true)
          }
          prev=row
        }
      }
      seed=buttressSeed
      const edge=(u,v)=>point(point(plate[3][j],plate[3][k],u),
        point(plate[2][j],plate[2][k],u),v)
      for(let tier=0;tier<2;tier++){
        const level=tier?.95:.16
        const lift=r(.07,.36),reach=r(.34,.84)
        const l=edge(.03,level),m=edge(r(.32,.68),level),h=edge(.98,level)
        const normal=vec(m[0]-x,0,m[2]-z).normalize().toArray()
        const jut=(p,s,y)=>plus(p,[normal[0]*s,y,normal[2]*s])
        const a=jut(l,.15,-.04),b=jut(m,reach,lift),e=jut(h,.064,-.19)
        const heel=jut(b,-.23,-r(.48,.93))
        const shade=c.clone().multiplyScalar(r(.79,1.31))
        solid.face(point(l,centre,.17),point(h,centre,.17),e,b,shade,1)
        solid.face(a,point(l,centre,.19),point(m,centre,.2),b,shade,1)
        solid.face(jut(a,.04,-.54),heel,b,a,shade,1,1,1,.29)
        solid.face(heel,jut(e,.06,-.73),e,b,shade.clone().multiplyScalar(.78),1,1,1,.24)
        if(!tier||j%3===1){
          const bushes=r(.52,1.21)
          crown(...b,bushes,bushes*.55,forest())
          if(j%2===1 || tier)ivy(b,r(1.17,6.3),r(.46,1.04))
        }
      }
      if(j%2===0){
        const top=plate[1][j],low=point(top,plate[0][j],r(.06,.38))
        ivy(top,r(2.45,6.1),r(.72,1.61))
        crown(...low,r(.69,1.6),r(.61,1.2),forest())
      }
    }
    seed=saved
  }
  function spill(x,y,z,w,angle=0,rush=0){
    x*=SPILL_SCALE;z*=SPILL_SCALE;y*=1.58;w*=1.43
    const near=[sin(angle),cos(angle)],right=[cos(angle),-sin(angle)]
    const at=(offset,h,depth)=>[x+offset*right[0]+depth*near[0],y+h,z+offset*right[1]+depth*near[1]]
    const height=y+44
    stats.falls++
    if(rush){
      cataract({solid,falls,beam,ivy,tree,crown,color,slate,forest,r,sprayBeds},at,height,w,rush)
      stats.cataracts++
    }else{
      const p=at(0,-height,-3.15)
      block(...p,w+1.4,height-.19,6.2,slate(),1,angle)
      for(const k of [-1,1]){
        const edge=at(k*(w*.5+.61),-height,-.82)
        block(...edge,1.12,height+.35,2.74,cast(),1,angle)
        ivy(at(k*(w*.5+.59),.14,.38),6,1.05)
        tree(...at(k*(w*.5+.32),.04,-.57),r(2,4.8))
      }
      // Five ribbons have different speeds, crest paths and widths.
      for(let i=0;i<5;i++){
        const detail=falls.mark()
        const breadth=(i===0?w: r(.07,.37)*w)*.5,offset=i===0?0:r(-.47,.47)*w
        const drift=r(-.64,.64),step=r(1.22,2.77)
        const lum=color(0xe4faff,r(.67,1.11))
        const phase=abs(36.12*sin(x+.41*z+41.81*i))
        const number=i===0?9:3,seedAtStart=seed
        // Preserve the random stream for the next spillway.
        const ribs=Array.from({length:number+1},()=>r(-1,1))
        seed=seedAtStart
        let last
        for(let k=0;k<=12;k++){
          const u=k/12
          const level=-u*u*height-.18, bend=u*step*1.83+.19*i+.11
          const spread=breadth*(.91+u*u*.76)+r(-.23,.23)
          let e
          for(let j=0;j<=number;j++){
            const t=j/number,bunch=ribs[j]
            const nx=offset+u*drift+spread*(2*t-1)+.17*u*sin(t*19+u*17+phase)
            const depth=bend+.24*bunch+u*bunch*1.19+.12*u*cos(phase+t*17-u*12)
            const point=at(nx,level+.114*bunch*(1.-u),depth)
            const idx=falls.vertex(point,lum,t,u,phase)
            if(!j)e=idx
            else if(k)falls.quad(last+j-1,last+j,idx,idx-1)
          }
          last=e
        }
        if(i>2)falls.trim(detail)
      }
    }
    for(let r0=0;r0<3;r0++){
      const offset=(r0-1)*w*.31
      fogSources.push({p:at(offset,-.47+r0*.14,1.3),radius:w*(.58+r0*.17),alpha:rush?.11:.25})
    }
    fogSources.push({p:at(0,-height+.5,2.5),radius:w*2.1,alpha:.66})
    fogSources.push({p:at(0,-height*.48,2.1),radius:w*1.8,alpha:.33})
  }
  function crossing(start,end,drop,thickness=1.28){
    const line=vec().fromArray(end).sub(vec().fromArray(start))
    const n=max(2,Math.round(line.length()/14)),lat=vec().crossVectors(line.normalize(),up).multiplyScalar(thickness*.5)
    const pos=(t,dy=0,b=0)=>plus(point(start,end,t),[lat.x*b,dy-drop*(1-t)*t*4,lat.z*b])
    const steel=metal(),grey=cast()
    for(let j=0;j<n;j++){
      const a=j/n,b=(j+1)/n
      beam(pos(a),pos(b),thickness,.54,grey)
      if(j%2===0){
        const p=pos(a)
        beam(p,[p[0],-46,p[2]],1.29,1.28,grey)
        const l=pos(a+.52/n)
        beam(plus(p,[0,-5,0]),l,.46,.46,steel)
        if(j)beam(plus(p,[0,-5,0]),pos(a-.56/n),.46,.46,steel)
      }
      for(const sign of [-1,1])beam(pos(a,.66,sign),pos(b,.66,sign),.16,.14,steel)
      if(j%3===0){
        const p=pos(a),q=pos(a,.33)
        beam(p,pos(a,3.01),.24,.24,steel)
        ivy(q,4.4,1.12)
        if(j+3<=n)cable(pos(a,3),pos(a+3/n,3),3,.068)
      }
    }
  }
  // A broken volcanic rim encloses the whole flooded district. At long
  // range skip window geometry, use fewer roof tiers and fewer crown sprays.
  for(let sector=0;sector<8;sector++){
    const start=sector*PI/4
    for(let ring=0;ring<3;ring++){
      const radius=494+ring*142
      let last
      const slices=ring===2?168:84
      for(let i=0;i<=slices;i++){
        const a=start+PI*.25*i/slices
        const shoulder=sin(a*5+ring)+.49*sin(a*13+2.7*ring)+.267*cos(a*29+5*ring)+.104*sin(a*61+ring)
        const scar=2.71*sin(a*151+ring)+1.76*cos(a*298)+1.34*sin(a*479-ring*3)
        const ridge=46+ring*28+31*shoulder+scar-26*max(0,cos(a+.28))**23
        const fold=sin(a*22+ring)+.54*cos(a*53+ring)+.18*sin(a*103-ring)
        const slope=(d,h)=>[d*sin(a),h,-d*cos(a)]
        const section=[slope(radius-86,-49),slope(radius-36+12*fold,ridge*.47-4),slope(radius+fold*6,ridge)]
        if(i){
          const base=color(0x455451,.77+.23*fold+.19*sin(a*53+ring))
          solid.face(last[0],section[0],section[1],last[1],base,1,1,1,.33)
          solid.face(last[1],section[1],section[2],last[2],base.clone().multiplyScalar(1.37),1,1,1,.72)
          if(i%(slices/42)===0)rand()
        }
        last=section
      }
    }
    buildLostCity({sector,solid,beam,color,stats,roof})
    finish()
  }
  // The urban edge sits behind both belts of forest. Preserve the narrow
  // window spacing on the taller buildings for a strong scale cue.
  function district(x,z,w,d,y,style,angle){
    tower(x*2.48,z*2.48,w*1.12,d*1.12,y*1.48,style,angle)
  }
  // North gate. A deliberately low, pale opening backs the King's face.
  for(const args of [
    [-48,-53,13,15,10,1,.06],[-39,-68,11,10,9,0],[-35,-51,9,10,7.1,2],
    [-43,-28,8,7,4,1,-.12],[-56,-36,12,9,23,0,.12],[-62,-23,13,9,29,2,-.08],
    [-32,-74,10,7,6,1],[-21,-66,10,14,1,2],[-24,-88,10,10,6,0],
    [23,-75,14,17,16,1],[34,-73,7,14,24,0],[44,-59,15,12,9,1],[15,-68,12,10,11,2]
  ])district(...args)
  for(const sign of [-1,1]){
    cable([-138.8,28,-89.76+sign],[1,18.51,-184.33+sign],17,.144)
    cable([1,18.51,-184.33+sign],[84.3,34,-181.04+sign],12,.16)
  }
  beam([1,-45,-184.33],[1,18.58,-184.33],.59,.58,color(0x3f4a48))
  beam([1,18.51,-185.44],[1,18.51,-183.22],.26,.24,metal())
  crossing([-132,14.2,-155],[103.5,18.2,-207.42],3.6,2.53)
  for(const args of [[-29,1,-36,8.1,7.2],[-18,.21,-43,6.1,7.2],[-41,3,-45,9.8,8],
    [-9,-1.8,-34,4.2,7.5],[12,2,-32,7,8],[23,9,-36,9,9],[34,6.7,-28,7.5,13],
    [-47,-.7,-23,13,8],[-6,.5,-62,9.2,12],[5,-1,-63,7.8,9.8]])outcrop(...args)
  spill(-23.72,2.24,-31,5.5,.34)
  spill(-26.4,8.74,-37.8,5.8,.51)
  spill(-32,-.7,-26,5.97,.64)
  spill(19.2,3.7,-27.6,6.1,-.55)
  // The large notch between the carriage and the station arch exposes
  // the three drops in profile as the player circles the King.
  const rim=seed
  outcrop(-18.4,6.31,-37,7.6,6.3,4)
  outcrop(-26.5,8.04,-42.57,5.4,6.23,4)
  spill(...westFalls.plan)
  seed=rim
  cistern(-29.5,-57,9.36,5.18,.54)
  cistern(25.4,-53.2,13.7,4.74,-1.13)
  growRoofs(0)
  finish(BANK)
  // West bank beyond the stranded carriage, with a lower run of aqueducts.
  for(const args of [[-24,-18,5,8,-5,2,.19],[-38,-6,8,9,1.1,1,.06],
    [-59,8,7,12,18,1],[-57,-1,10,7,14,0],[-48,12,12,10,6,0],
    [-71,-3,14,9,19,2,.05],[-39,27,8,5,4,2]])district(...args)
  for(const args of [[-26,-7.3,-18,8,6.5],[-19,-9.3,-6,5.5,7.2],[-43,1,5,8.4,10],
    [-49,3,-12,9.6,8.7],[-26,-3.8,18,8.1,7.5],[-33,-2,27,9.8,9.1],[-20,-8.6,7,4.2,4.3]])outcrop(...args)
  spill(-22.9,-5,-13.6,4.2,1.24)
  spill(-37.3,8.41,2,12.56,1.6,-1)
  spill(-33.4,-.3,11,3.2,1.4)
  crossing([-86,6.4,-122],[-128,3.8,-7.2],2.2,2.64)
  crossing([-62,-3.3,-28],[-38.6,-4.8,26.9],1.8,1.7)
  cistern(-44.4,17.9,6.79,4.73,1.52)
  growRoofs(1)
  finish(BANK)
  // Looking back towards the entry. These are exposed after the first sidestep.
  for(const args of [[-45,61,11,10,13,2],[-27,56,8,11,16,0],[-19,64,6,8,7.5,1],
    [-12,70,7,8,10,0],[9,66,12,15,8.4,2],[21,74,7,9,17,1],[37,54,10,10,14,2],
    [31,41,9,11,11,1,.12],[43,33,11,10,9.4,0],[-17,39,6,8,6,1]])district(...args)
  for(const args of [[-15,-3,33,6,8],[1,-1.9,58,12,11],[14,.68,36,6.1,7],
    [16,3.6,47,6,10],[23,2,28,7,7],[-16,1.4,50,8,10],[-39,4.1,53,11,14]])outcrop(...args)
  spill(17.2,5.01,29.8,10.4,3.68,1)
  spill(-11.75,.48,43,7.4,2.98)
  crossing([-84,11.6,164],[92,14.7,134],2.2,2.32)
  cistern(1.8,60.1,5.41,5.3,3.81)
  const south=seed
  buildTransfer({beam,block,crown,tree,ivy,cable,color})
  seed=south
  growRoofs(2)
  finish(BANK)
  for(const args of [[46,26,6,9,12,1],[52,13,15,11,4,1],[59,5,12,11,17,0],
    [71,-6,11,10,11,1],[68,-22,10,12,19,2],[45,-16,9,9,8,0],[48,-27,8,10,14,2],
    [56,-46,9,14,24,2],[65,-57,13,8,22,0]])district(...args)
  for(const args of [[17,-10,-11,4.6,6.1],[24,-.8,-21,8.2,7.6],[27,-6,10,5.8,6.8],
    [37,-3,4,7,13],[42,2,-13,6,7],[16,-7,19,6,5],[40,4,24,8,9]])outcrop(...args)
  spill(...eastFalls.plan)
  crossing([104,17.1,-127],[142,18.2,87],5.6,1.97)
  cistern(30.7,-8.9,5.18,5.16,-1.58)
  growRoofs(3)
  finish(BANK)
  for(const s of steamSources)place(s,BANK)
  const bankVents=steamSources.length
  const boundarySeed=seed
  buildIntake({tower,beam,ivy,cable,block,crown,tree,crossing,color,steamSources})
  // The two rows of viaduct piers step down onto broken islands in the
  // intake channel. Their crowns sit below the parapet, leaving the far
  // banks and their visibility bounds unchanged on the approach.
  seed=6218
  outcrop(-4.39,-7.35,-6.68,3.97,4.81,2,true)
  outcrop(-3.6,-8.91,2.08,4.43,4.36,2,true)
  outcrop(-3.74,-7.12,9.01,3.4,4.36,2,true)
  outcrop(4.6,-8.72,-7.14,4.27,5.4,2,true)
  outcrop(4.35,-7.57,1.64,4.6,5.32,2,true)
  finish(INTAKE)
  for(let i=bankVents;i<steamSources.length;i++)place(steamSources[i],INTAKE)
  seed=boundarySeed
  escarpment({solid,crown,tree,ivy,color,finish:()=>finish(BANK),stats})
  seed=boundarySeed
  for(const source of sprayBeds)place(source,BANK)
  createSteam(root,air,steamSources,sprayBeds)
  const cascades=falls.finish(root,'Spillways',curtain,BANK)
  cascades.renderOrder=1
  // A continuous surface deep below the station, in the gaps between piers.
  const water=new T.Mesh(new T.PlaneGeometry(1450,1450), new T.ShaderMaterial({
    uniforms,vertexShader:`varying vec3 p;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader:`varying vec3 p;uniform sampler2D field;uniform float age;
      void main(){
        vec4 a=texture2D(field,p.xz*vec2(.025,.107)+age*.012);
        vec4 b=texture2D(field,p.xz*.023-vec2(0.,age*.006));
        float glint=smoothstep(.43,.97,a.g*.3+a.b*.3+b.r*.4);
        float d=length(cameraPosition-p);
        vec3 c=vec3(.033,.113,.129)+glint*glint*vec3(.245,.313,.315);
        gl_FragColor=vec4(mix(c,vec3(.31,.43,.45),1.-exp(-.013*d)),1.);
      }`
  }))
  water.name='Flooded river';water.rotation.x=-PI/2;water.position.y=-44;root.add(water)
  for(const source of fogSources){
    place(source.p,BANK);source.radius*=1.37
  }
  for(let i=0;i<42;i++){
    const a=tau*i/42,dist=r(64,126)
    fogSources.push({p:[sin(a)*dist,r(-10,3.7),cos(a)*dist],radius:r(18,41),alpha:r(.26,.53)})
  }
  for(let i=0;i<49;i++){
    const a=tau*i/49,dist=r(132,248)
    fogSources.push({p:[sin(a)*dist,r(3,12),cos(a)*dist],radius:r(23,64),alpha:r(.27,.49)})
  }
  // Separate the High Gate from the dark metal foreground without washing
  // over the King's lenses as he rises into the first shaft of light.
  const approach=[{p:[.2,2.7,-18.5],radius:8.9,alpha:.46},{p:[2,2.2,-30],radius:16.7,alpha:.50}]
  // Keep the middle cascade veil and the spray at its base in the light
  // preset. Spread the remaining mist evenly around the valley.
  const near=[],extra=[]
  fogSources.forEach((s,i)=>{
    const active=i<stats.falls*5?(i%5===1||i%5===3):i%3===0
    ;(active?near:extra).push(s)
  })
  fogSources.splice(0,fogSources.length,...approach,...near,...extra)
  // Mist drifts independently of the geometry underneath. Alpha-edged volumes
  // are confined to the spray beds and the gap below the canopy.
  const plume=new T.InstancedBufferGeometry()
  const unit=new T.PlaneGeometry(2,2);plume.index=unit.index;plume.attributes=unit.attributes
  plume.setAttribute('origin',new T.InstancedBufferAttribute(new Float32Array(fogSources.flatMap(t=>t.p)),3))
  plume.setAttribute('spread',new T.InstancedBufferAttribute(new Float32Array(fogSources.flatMap(t=>[t.radius,t.alpha])),2))
  plume.instanceCount=fogSources.length
  const fog=new T.Mesh(plume,new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 origin;attribute vec2 spread;
      varying vec3 f;varying vec2 offset; uniform float age;
      void main(){
        vec4 p=viewMatrix*vec4(origin,1.);
        vec2 size=spread.x*vec2(1.25,.42);
        p.xy+=position.xy*size;
        offset=origin.xz*.082;
        p.x+=sin(age*.096+offset.y)*size.x*.077;
        f=vec3(position.xy,spread.y*smoothstep(4.,16.,-p.z));
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 f;varying vec2 offset;uniform sampler2D field;uniform float age;
      void main(){
        vec2 p=f.xy*vec2(.46,.27)+offset+vec2(age*.008,-age*.002);
        vec4 a=texture2D(field,p);
        vec4 b=texture2D(field,p*2.1+a.rg*.14);
        float value=dot(a,vec4(.42,.21,.06,.01))+dot(b,vec4(.12,.12,.054,.006));
        float w=pow(max(0.,1.-dot(f.xy,f.xy)),2.)*f.z*smoothstep(.2,.72,value);
        gl_FragColor=vec4(mix(vec3(.252,.292,.301),vec3(.66,.607,.462),a.g),.54*w);
      }`
  }))
  fog.name='Mist at falls and under canopy';fog.frustumCulled=false
  fog.renderOrder=2;root.add(fog)
  const fine=root.children.filter(m=>m.name.startsWith('Fine canopy'))
  const lod=root.children.filter(m=>m.userData.lean)
  let last
  return {root,stats,update(lean){
    if(lean===last)return
    last=lean
    plume.instanceCount=lean?near.length+approach.length:fogSources.length
    for(const mesh of lod)mesh.geometry.index=lean?mesh.userData.lean:mesh.userData.full
    for(const mesh of fine)mesh.visible=!lean
  }}
}
