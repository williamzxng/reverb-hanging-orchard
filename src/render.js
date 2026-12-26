import * as T from 'three'
import {carriageBase} from './orchard-sites.js'
import {scudGLSL} from './air.js'
import {VAULT_HEIGHT} from './duel.js'
import {makeHalation} from './halation.js'
import {makeOptics,sensorVertex,sensorFragment} from './optics.js'
import {groundGLSL,groundHeight} from './grade.js'
const clamp=T.MathUtils.clamp
const V=T.Vector3
const lerp=T.MathUtils.lerp

// One fullscreen draw for depth-aware obscurance, depth of field, velocity blur and grading.
const vertex=`varying vec2 tc;
${sensorVertex}
void main(){readSensors();tc=uv;gl_Position=vec4(position.xy,0.,1.);}`
const fragment=`
#include <packing>
uniform sampler2D sceneColor, sceneZ;
uniform sampler2D occluders;
uniform sampler2D vapour, glowTight, glowWide;
uniform vec3 eye;
uniform mat4 unproject, lightSpace;
uniform vec2 px, planes;
uniform mat4 reprojection;
uniform float focus,blur,quality,stun,weatherClock,shower,lightning,lensShade;
uniform vec3 stormRay;
uniform vec4 pressure;
varying vec2 tc;
${sensorFragment}
float linearZ(float z){
  return (planes.x*planes.y)/(planes.y-z*(planes.y-planes.x));
}
float depthAt(vec2 st){return linearZ(texture2D(sceneZ,st).x);}
vec3 tap(vec2 uv){return max(vec3(0.),textureLod(sceneColor,uv,0.).rgb);}
vec3 surfaceColor(vec2 uv){
  vec3 rgb=texture2D(sceneColor,uv).rgb;
  // A thin triangle can cover a subsample but miss the pixel centre.
  // Extrapolated vertex colour then goes negative in the float buffer,
  // producing a hot speck in the film curve. Repair only those pixels.
  if(any(lessThan(rgb,vec3(0.)))){
    vec2 dx=vec2(px.x,0.),dy=vec2(0.,px.y);
    rgb=.25*(tap(uv+dx)+tap(uv-dx)+tap(uv+dy)+tap(uv-dy));
  }
  return rgb;
}
// Integrate the real roof, branch and girder shadows through the first
// stretch of damp air. A fixed screen-space offset breaks up slice edges.
vec3 shafts(vec3 ray){
  float travel=min(32.,length(ray));
  vec3 dir=normalize(ray);
  float facing=max(0.,dot(dir,normalize(vec3(11.18,17.68,-20.02))));
  float steps=quality>1.?20.:12.;
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float lit=0.;
  vec3 stepDir=dir*travel/steps;
  vec3 pos=eye+stepDir*jitter;
  for(int i=0;i<20;i++){
    if(float(i)>=steps)break;
    vec3 uvw=(lightSpace*vec4(pos,1.)).xyz;
    float edge=max(abs(uvw.x-.5),abs(uvw.y-.5));
    float d=unpackRGBAToDepth(texture2D(occluders,uvw.xy));
    float density=(1.-smoothstep(.36,.5,edge))*(1.-smoothstep(1.,6.5,pos.y));
    lit+=density*step(uvw.z-.0001,d)*smoothstep(.08333,.33333,float(i)/steps);
    pos+=stepDir;
  }
  return vec3(1.,.803,.48)*(.045+facing*facing)*travel*(lit/steps)*.00876*smoothstep(4.,27.,length(ray));
}
${groundGLSL}
${scudGLSL}
// Sample low fog on the actual grade. The far bank rolls across the rails,
// while a low second layer drifts between the camera and the nearest ferns.
// Use distances along the ray so a camera tilt cannot lift the mist.
const float mistTop=.353;
vec3 wetAir(vec3 colour,vec3 dir,float z){
  vec3 path=eye+dir*min(z*.78,30.);
  vec3 nearBank=eye+dir*min(z*.51,13.5);
  float y=path.y-groundHeight(path.xz);
  float lowY=nearBank.y-groundHeight(nearBank.xz);
  vec2 coord=path.xz+y*vec2(.74,-.18);
  vec2 drift=vec2(.014,-.0021)*weatherClock;
  vec4 p=texture2D(vapour,coord*.014+drift);
  vec4 q=texture2D(vapour,coord*.038+p.rg*.063+drift*2.3);
  vec4 r=texture2D(vapour,(nearBank.xz+lowY*vec2(.69,.38))*.024+1.93*drift);
  float value=dot(p,vec4(.33,.28,.071,.0))+dot(q,vec4(.17,.094,.055,.0));
  float band=smoothstep(.21,.765,value);
  float wet=clamp(.5+.28*shower,.52,1.11);
  float verge=smoothstep(1.7,5.3,abs(path.x));
  float basin=smoothstep(5.9,11.3,abs(path.x));
  float high=1.-smoothstep(1.7,6.6+basin*4.2,y);
  float banks=(.042+.196*band)*high*mix(1.,1.94,verge);
  float mist=(.05+banks)*smoothstep(8.-3.*verge,27.-13.*verge,z);
  float curl=dot(r.rgb,vec3(.51,.35,.14));
  float sheet=1.-smoothstep(.23,1.12+1.87*curl,y);
  mist+=(.042+.19*band)*sheet*smoothstep(5.7,16.8,z)*(.4+.72*verge);
  mist+=.226*smoothstep(2.2,5.,abs(nearBank.x))*smoothstep(6.6,15.,z)
      *(1.-smoothstep(.4,1.14+2.74*curl,lowY))*(.33+curl);
  // A crosswind parts the ground layer above the old carriageway.
  // It closes again behind the crest so the skyline still falls into haze.
  float lane=1.-smoothstep(1.68,4.26,abs(path.x));
  float shelter=lane*(1.-smoothstep(26.,42.,z));
  // Over the side platforms the old sheet saturated before the first
  // post. Integrate to the actual surface, shelter the near structure,
  // and let the gorge carry the deep, sunlit part of the bank.
  float opening=smoothstep(13.,48.,z);
  float edgeAir=mix(.56,.79,opening);
  float groundMist=1.-smoothstep(.05,1.8,lowY);
  edgeAir+=.12*groundMist;
  // Once the ray has crossed the bank, every surface behind it sees
  // the same mist. Fading by distance left the far trees unnaturally
  // clear through the foggy openings of the viaduct.
  float fog=1.-exp(-mist*wet*mix(1.,edgeAir,verge)*(1.-.62*shelter));
  // Spray blown up the gorge hangs against the lower floors. Sample in
  // metres so the bank wraps the city rather than following the lens.
  // Keep the crown of each tower clear and the whole fight lane in front.
  float ledge=abs(path.x)*smoothstep(13.,28.,z);
  float throat=1.-smoothstep(1.2,10.8+4.2*band,y);
  float spray=smoothstep(4.6,14.1,ledge)*throat*smoothstep(15.,42.,z);
  float spillway=smoothstep(5.,15.,-path.x);
  fog+=(1.-fog)*spray*(.106+.117*band)*(.82+.09*shower);
  // The wind drives sunlit spray along the arcades. Concentrate it just
  // above the piers and leave a clear, narrow lane around the fighters.
  float arcade=smoothstep(4.2,9.6,abs(path.x))*smoothstep(9.,27.,z)
    *(1.-smoothstep(2.,9.3+5.1*curl,y))
    *(.26+.74*smoothstep(.47,.9,-dir.z))*(1.-.67*spillway);
  fog+=(1.-fog)*arcade*(.166+.115*band);
  // The rail shed air extends up to the rafters. Keep it in world space
  // and let the western spillway clear above the base of the falls.
  float shed=smoothstep(14.,33.,z)*smoothstep(4.,8.,y)
    *(1.-smoothstep(12.,18.,y))*(1.-smoothstep(8.,16.,abs(path.x)))
    *smoothstep(.62,.94,-dir.z);
  fog+=(1.-fog)*shed*(.17+.104*band);
  fog*=1.-.45*spillway*smoothstep(38.,72.,z);
  // Two local pockets of spray behind the crest. Keep the transit portal
  // and its handrails in the same bank as their ivy, including on a leap.
  // Fall off again before reaching the towers or the waterfall behind them.
  vec3 station=eye+dir*z;
  float deckY=station.y-groundHeight(station.xz);
  float landing=smoothstep(21.,50.,-station.z)*(1.-smoothstep(55.,63.,-station.z))
    *(1.-smoothstep(4.6,7.8,abs(station.x)))*(1.-smoothstep(5.7,8.,deckY));
  float parapet=(1.-smoothstep(.65,2.1,abs(station.x-12.69)))
    *smoothstep(3.,11.,-station.z)*(1.-smoothstep(32.,38.,-station.z))
    *(1.-smoothstep(.72,2.5,deckY));
  // Between the 5 m piers, spray reaches the top rail and both pipes.
  // The two handrails past the crest follow the narrowing track bed.
  float bay=abs(fract((station.z+1.5)*.2+.5)-.5);
  float side=parapet*smoothstep(.044,.12,bay);
  float railX=max(3.86,8.5+.29*(station.z+17.))-.26;
  float track=(1.-smoothstep(.24,.91,abs(abs(station.x)-railX)))
    *smoothstep(18.,23.,-station.z)*(1.-smoothstep(53.,57.,-station.z));
  float fence=max(side,track)*(1.-smoothstep(1.05,1.42,deckY))
    *smoothstep(-.47,-.09,deckY);
  float beam=pow(max(0.,dot(dir,normalize(vec3(.43,.68,-.77)))),2.);
  vec3 light=mix(vec3(.232,.25,.234),vec3(.27,.29,.26),opening)
    +vec3(.32,.25,.133)*beam*(.69+.31*opening);
  light+=vec3(.043,.035,.024)*spray+vec3(.066,.048,.019)*arcade;
  light=mix(light,vec3(.202,.25,.28),spillway*.42);
  light+=lightning*vec3(.18,.29,.49)*(.25+.68*max(0.,dot(dir,stormRay)));
  // The landing is backlit by wet trees, a shade darker than the open gorge.
  // Scatter toward the canopy colour before applying the common veil.
  colour=mix(colour,light*mix(.89,.59,landing),
    max(landing,parapet)*(.34+.18*band)*smoothstep(9.,18.,z));
  colour=mix(colour,light*mix(.91,.65,track),
    fence*(.45+.22*band)*smoothstep(8.,16.,z));
  return mix(colour,light,fog*(1.-smoothstep(.193,mistTop+.17*shed,dir.y)));
}
float occlusion(vec2 st, vec2 dir, float z, float radius){
  float a=z-depthAt(st+dir), b=z-depthAt(st-dir);
  float slope=max(max(-a,-b),0.);
  float w=max(max(a,b)-min(slope,radius)*.82,.0);
  return smoothstep(.009,.075,w)*(1.-smoothstep(radius*.55,radius*2.8,w));
}
void main(){
  vec2 pixel=tc;
  vec3 scatter=vec3(0.);
  // Refraction expands from the physical parry point, independent of the
  // camera centre. Preserve the silhouettes inside the bright leading edge.
  if(pressure.w>.0){
    vec2 aspect=vec2(px.y/px.x,1.);
    vec2 local=(tc-pressure.xy)*aspect;
    float norm=length(local);
    float edge=norm-pressure.z*(.15+2.01*pressure.w*(2.-pressure.w));
    float falloff=exp(-abs(edge)*50.)*(1.-smoothstep(.12,.91,pressure.w));
    pixel+=local*(.0092*falloff*sin(edge*124.)/max(.001,norm))/aspect;
    // The scattering disc follows the actual hit, including a side parry
    // at the edge of the frame. Leave the screen corners and HUD alone.
    float hot=exp2(-pressure.w*12.);
    float wave=pressure.w*(1.-pressure.w);
    float reach=clamp(pressure.z*1.91,.164,.39);
    float q=norm/max(.001,reach);
    scatter=vec3(1.,.496,.139)*exp2(-q*q*1.72)*(.30*hot+.085*wave);
    scatter+=vec3(.42,.221,.115)*exp2(-q*q*.42)*hot*.123;
  }
  float raw=texture2D(sceneZ,pixel).x;
  float z=linearZ(raw);
  vec3 col=surfaceColor(pixel);
  vec4 prev=reprojection*vec4(tc*2.-1.,raw*2.-1.,1.);
  vec2 motion=clamp((tc-(prev.xy/prev.w*.5+.5))*blur,vec2(-.0075),vec2(.0075));
  vec2 offset=tc-.5;
  motion+=offset*stun*.015;
  float farBlur=smoothstep(focus+8.,focus+40.,z);
  // A macro inspection can focus well inside the chase camera's near blur.
  float nearBlur=1.-smoothstep(min(.6,focus*.34),min(2.,focus*.83),z);
  float coc=min(1.,quality)*max(nearBlur*1.24,farBlur*.36);
  if(quality>.75&&z<30.){
    vec2 r=px*clamp(.125/max(z*px.y,.00001),2.,19.);
    float ao=occlusion(tc,r*vec2(.49,.14),z,.13)+occlusion(tc,r*vec2(-.14,.49),z,.13)
            +occlusion(tc,r*vec2(.55,-.83),z,.26)+occlusion(tc,r*vec2(.83,.55),z,.26);
    col*=1.-.161*ao*(1.-smoothstep(17.,32.,z));
  }
  if(quality>.1||dot(motion,motion)>.0000005){
    vec2 s=(.515+coc*1.75)*px;
    vec3 diag=tap(pixel+s+motion*.28)+tap(pixel-s-motion*.28)
       +tap(pixel+vec2(-s.x,s.y)+motion*.65)+tap(pixel+vec2(s.x,-s.y)-motion*.65);
    col=mix(col,.25*diag,clamp(.29+.48*coc+length(motion)*34.,.28,.8));
  }
  vec4 point=unproject*vec4(tc*2.-1.,raw*2.-1.,1.);
  vec3 line=point.xyz/point.w-eye;
  float travel=length(line);
  vec3 dir=line/max(travel,.001);
  if(travel>5.&&dir.y<mistTop+.17)col=wetAir(col,dir,travel);
  // Keep the high cloud cover cooler and denser than the spray below.
  // Grade by actual height and depth. Tilting up during a leap should
  // never drag this graduation over the King or the nearer orange bough.
  float overhead=smoothstep(20.,51.,travel)*smoothstep(.032,.246,dir.y);
  float squall=overhead*clamp(shower*.52,0.,1.)*(1.-.63*lightning);
  col*=mix(vec3(1.),vec3(.953,.973,.979),squall);
  // One continuous column of high mist in front of the towers and the sky.
  // The haze thins above the cloud bank so the sun still catches the edges.
  float veil=smoothstep(14.,60.,travel)*(1.-smoothstep(.23,.68,dir.y));
  if(veil>0.){
    vec2 uv=scudUV(dir,weatherClock);
    float cloud=smoothstep(.29,.72,dot(texture2D(vapour,uv),vec4(.55,.31,.14,0.)));
    vec3 scatterLight=mix(vec3(.327,.359,.358),vec3(.433,.437,.412),cloud);
    col=mix(col,scatterLight,veil*(.007+(.028+.055*cloud)*overhead));
  }
  // A small plume caught in the angled carriage. Use the closest point
  // on the visible ray so spray also carries through gaps in its frame.
  vec3 toCar=vec3(${carriageBase.x-3.7},${carriageBase.y+2.1},${carriageBase.z+4})-eye;
  float reach=clamp(dot(toCar,dir),0.,travel);
  vec3 gap=toCar-dir*reach;
  float plume=1.-smoothstep(13.,105.,dot(gap,gap));
  col=mix(col,vec3(.23,.27,.29),.152*plume*smoothstep(5.,13.,reach));
  if(quality>.95)col+=shafts(line);
  if(quality>.1){
    vec3 glow=texture2D(glowTight,tc).rgb*.063+texture2D(glowWide,tc).rgb*.12;
    col+=glow*(.82+.82*stun);
  }
  col+=scatter;
  col+=lensLight(tc)*(.98-.63*clamp(stun,0.,1.));
  float vignette=dot(offset,offset);
  col*=1.05-lensShade*1.04*vignette;
  // Copper highlights, cool reflected sky in shadow. Maintain near-black
  // separation in the pistons so the vent detail survives at combat range.
  float key=dot(col,vec3(.2126,.7152,.0722));
  col*=mix(vec3(.778,.842,.924),vec3(1.132,1.064,.941),smoothstep(.061,.436,key));
  col+=vec3(.0023,.004,.0048);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
export function createRender(canvas){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',alpha:false,antialias:false})
  renderer.info.autoReset=false
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.07
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(52,1,.115,910)
  // Match the station's base extinction to the first grove in the
  // basin. The wet-air pass adds the lower spray to both.
  scene.fog=new T.FogExp2(0x8d938b,.0089)
  scene.background=new T.Color(0xbec5bb)
  const light=new T.DirectionalLight(0xffdaa2,4.74)
  light.position.set(7,13,-7)
  light.castShadow=true
  Object.assign(light.shadow.camera,{left:-15,right:15,bottom:-15,top:15,near:.7,far:54})
  light.shadow.camera.updateProjectionMatrix()
  light.shadow.mapSize.set(1280,1280);light.shadow.normalBias=.017;light.shadow.bias=-.00016
  const ambient=new T.HemisphereLight(0xd5e0ef,0x927566,.73)
  scene.add(light,light.target,ambient)
  const cloudLight=new T.Color(0xb7d7ff),daylight=new T.Color(0xffdaa2),rimDay=new T.Color(0xffedd5)
  const rim=new T.DirectionalLight(0xffedd5,.955)
  rim.position.set(-7,3,3);scene.add(rim)
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const target=new T.WebGLRenderTarget(8,8,{type:hdr?T.HalfFloatType:T.UnsignedByteType,depthTexture:new T.DepthTexture(8,8)})
  const halo=makeHalation(renderer,target)
  const optics=makeOptics()
  const post=new T.Scene(), ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const uniforms={...optics.uniforms,sceneColor:{value:target.texture},sceneZ:{value:target.depthTexture},px:{value:new T.Vector2()},
    glowTight:{value:halo.inner},glowWide:{value:halo.outer},vapour:{value:null},weatherClock:{value:0},shower:{value:0},
    unproject:{value:new T.Matrix4()},lightSpace:{value:light.shadow.matrix},eye:{value:camera.position},occluders:{value:null},
    planes:{value:new T.Vector2(camera.near,camera.far)},focus:{value:7},quality:{value:1},
    pressure:{value:new T.Vector4()},lightning:{value:0},stormRay:{value:new V(-.45,.32,-.9)},
    lensShade:{value:0},blur:{value:.28},reprojection:{value:new T.Matrix4()},stun:{value:0}}
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:fragment,depthTest:false,depthWrite:false}))
  quad.frustumCulled=false;post.add(quad)
  const vp=new T.Matrix4(),prev=new T.Matrix4(),inv=new T.Matrix4()
  let first=true,level=2,mode='auto',age=0,miss=0,frames=0,stable=0,elapsed=0
  let noMotion=false,shadowClock=1,water,project
  // Only try the multisample target during an undisturbed entry view.
  // Once the machine misses its budget at that level, stay below it.
  let allowHigh=true
  const stats={fps:0,scale:1,draws:0,triangles:0,quality:mode,level,frames:0,reflections:0,mirrorWidth:0}
  function resize(){
    const w=Math.max(canvas.clientWidth,1),h=Math.max(canvas.clientHeight,1)
    const maxPixels=[585000,920000,1390000,2640000][level]
    const scale=Math.min(devicePixelRatio||1,Math.sqrt(maxPixels/(w*h)),1.65)
    const rw=Math.max(2,Math.round(w*scale)),rh=Math.max(2,Math.round(h*scale))
    const samples=level===3?Math.min(4,renderer.capabilities.maxSamples):0
    if(target.samples!==samples){target.dispose();target.samples=samples}
    const size=level===3?2048:1280
    if(light.shadow.mapSize.x!==size){
      light.shadow.mapSize.setScalar(size)
      light.shadow.map?.dispose()
      light.shadow.map=null
      light.shadow.normalBias=level===3?.011:.017
    }
    renderer.setSize(rw,rh,false);target.setSize(rw,rh)
    camera.aspect=w/h;camera.updateProjectionMatrix()
    uniforms.px.value.set(1/rw,1/rh);uniforms.quality.value=[0,.64,1,1.1][level]
    camera.userData.detail=level
    stats.scale=scale;stats.level=level;stats.width=rw;stats.height=rh;first=true
  }
  function setQuality(m,recover=2){
    mode=m;stats.quality=m;level={auto:recover,performance:0,balanced:2,high:3}[m]??2
    age=stable=frames=miss=elapsed=0;resize()
  }
  function sample(dt,atGate){
    if(dt<=0||dt>.2)return
    // Keep the full forest and halation on machines sustaining 30–60 Hz.
    // Fall back to the sparse mesh only if play drops below that range.
    elapsed+=dt;age+=dt;frames++;if(dt>(level>1?.024:.035))miss++
    if(elapsed<1)return
    stats.fps=Math.round(frames/elapsed)
    if(mode==='auto'&&age>1.85){
      stable=miss/frames<.045&&stats.fps>=58?stable+1:0
      const overloaded=miss/frames>(level===3?.075:level===2?.17:.33)
      const upgrade=level<2?stable>=15:level===2&&allowHigh&&atGate&&stable>=2
      const change=overloaded&&level>0?-1:upgrade?1:0
      if(change){
        if(level===3)allowHigh=false
        level+=change;stable=age=0;resize()
      }
    }
    frames=miss=elapsed=0
  }
  let shock
  const pressurePoint=new V()
  function draw(dt,focus,impulse,shadowZ){
    renderer.info.reset();camera.updateMatrixWorld()
    optics.update(camera)
    const lens=uniforms.pressure.value
    lens.w=0
    if(!noMotion&&shock?.w>0){
      pressurePoint.copy(shock).applyMatrix4(camera.matrixWorldInverse)
      const z=-pressurePoint.z
      if(z>.23){
        pressurePoint.applyMatrix4(camera.projectionMatrix)
        lens.set(.5+.5*pressurePoint.x,.5+.5*pressurePoint.y,.5*camera.projectionMatrix.elements[5]/z,shock.w/.35)
      }
    }
    // Both the mirror and scene cameras see the same flash. Broad bounce
    // lifts the undersides of the hull. A narrower rim traces its profile.
    const flash=uniforms.lightning.value
    ambient.intensity=.697+flash*.714
    rim.intensity=.88+flash*4.21
    rim.color.copy(rimDay).lerp(cloudLight,flash)
    light.color.copy(daylight).lerp(cloudLight,flash*.82)
    light.intensity=4.54+flash*1.47
    shadowClock+=dt
    renderer.shadowMap.autoUpdate=false
    stats.frames++
    if(water?.render(level)){
      stats.reflections++
      stats.mirrorWidth=water.target.width
    }
    project?.(dt,level,first)
    if(first||level>=2&&shadowClock>=(level===3?.015:.03)){
      renderer.shadowMap.needsUpdate=true;shadowClock=0
    }
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(first)prev.copy(vp)
    uniforms.reprojection.value.multiplyMatrices(prev,inv.copy(vp).invert())
    uniforms.focus.value=focus;uniforms.stun.value=noMotion?0:impulse
    uniforms.blur.value=noMotion?0:clamp(.0025/Math.max(dt,.005),.045,.25)
    prev.copy(vp);first=false
    const z=level<2?0:Math.round(shadowZ*2)/2
    light.target.position.set(0,0,z);light.position.set(11.18,17.68,z-20.02)
    renderer.setRenderTarget(target);renderer.render(scene,camera)
    if(level>0)halo.draw()
    uniforms.unproject.value.copy(inv)
    uniforms.occluders.value=light.shadow.map?.texture||null
    renderer.setRenderTarget(null);renderer.render(post,ortho)
    stats.draws=renderer.info.render.calls;stats.triangles=renderer.info.render.triangles
  }
  resize()
  function weather(air){
    shock=air.uniforms.pressureRing.value
    uniforms.lightning=air.uniforms.lightning
    uniforms.stormRay=air.uniforms.stormRay
    uniforms.vapour=air.uniforms.field
    uniforms.weatherClock=air.uniforms.age
    uniforms.shower=air.uniforms.rain
  }
  return {renderer,camera,scene,draw,weather,optics,reflections(pass){water=pass},shadows(pass){project=pass},shade(on){uniforms.lensShade.value=Number(on)},setQuality,sample,stats,resize,reset(){first=true},reduce(on){noMotion=on}}
}


export function captureLight(scene,renderer,orchard){
  // A single probe includes the local black iron ribs, amber fig and dark
  // undergrowth. The reflective floor cannot sample its own environment,
  // so give the probe its diffuse, unpolished stone for the lower hemisphere.
  const ground=orchard.root.children.find(m=>m.material?.userData.water)
  const wet=ground.material
  const matte=new T.MeshLambertMaterial({map:wet.map,vertexColors:true,color:0x756d60})
  const pmrem=new T.PMREMGenerator(renderer)
  const shadows=renderer.shadowMap.enabled
  ground.material=matte
  renderer.shadowMap.enabled=false
  try{
    const env=pmrem.fromScene(scene,.012,.1,910,{size:128,position:new T.Vector3(0,1.65,1)})
    scene.environment=env.texture
    scene.environmentIntensity=.92
  }finally{
    renderer.shadowMap.enabled=shadows
    ground.material=wet
    matte.dispose()
    pmrem.dispose()
  }
}
export const keepViewClear={value:1}
export function clearSightlines(root){
  // Keep the foreground clear during lock-on.
  const handled=new Set()
  root.traverse(m=>{
    if(!m.isMesh||m.name.startsWith('Railheads, clips')||!/Bole|Derelict|Railheads/i.test(m.name))return
    const mat=m.material,compile=mat.onBeforeCompile
    if(handled.has(mat))return
    handled.add(mat)
    const cache=mat.customProgramCacheKey()
    const canopy=/Bole/i.test(m.name)
    mat.customProgramCacheKey=()=>cache+(canopy?'-orchard-bole':'-orchard-solid')
    mat.onBeforeCompile=function(shader,r){
      compile.call(this,shader,r)
      // Fade cover on the camera side of Reed when circling against the rail.
      shader.vertexShader=(shader.vertexShader.includes('float groundHeight(')?'':groundGLSL)+'varying vec3 sight;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nsight=vec3(transformed.y-groundHeight(transformed.xz),gl_Position.xy);')
      shader.uniforms.keepViewClear=keepViewClear
      shader.fragmentShader='uniform float keepViewClear;varying vec3 sight;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        if(keepViewClear>.5&&gl_FragCoord.w>.18&&sight.x>.31){
          float dist=1./gl_FragCoord.w;
          vec2 ndc=sight.yz*gl_FragCoord.w;
          float frame=ndc.y+.43*smoothstep(.48,.72,abs(ndc.x));
          float bough=${canopy?'smoothstep(.55,.75,frame)*smoothstep(2.,3.57,dist)':'0.'};
          float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(noise>max(bough,smoothstep(5.01,5.55,dist))) discard;
        }`)
    }
  })
}

export function createFollow(camera){
  let yaw=0,distance=5.1,height=2.53,tilt=0,clock=0,offset=0,shake=1,tail=0
  let force=0,age=2,lean=0,phase=0,travelX=0,travelZ=0,fov=52,establish=1,close=0,raised=0
  const smooth=T.MathUtils.smoothstep
  const origin=new V()
  const wave=(t,in0,in1,out0,out1)=>smooth(t,in0,in1)*(1-smooth(t,out0,out1))
  function update(g,dt,snap=false){
    const {p,b}=g
    const step=snap?0:Math.min(dt,.085)
    const ease=speed=>snap?1:1-Math.exp(-step*speed)
    clock=snap?0:clock+dt
    age=snap?2:age+dt
    if(snap){force=0;phase=0}
    const far=smooth(g.distance,3.6,12.1)
    const opening=g.engaged?0:far
    // Reserve the composed, straight-on establishing view for the
    // middle of the track. Follow the target when Reed circles at range.
    const lead=opening*(1-smooth(Math.abs(p.x),.59,3.64))*smooth(camera.aspect,.84,1.47)
    establish=lerp(establish,lead,ease(6.8))
    const bossPhase=b.t/b.duration
    const overhead=b.action==='slam'?wave(bossPhase,.045,.254,.545,.734):
      b.action==='hammer'?.74*wave(bossPhase,.044,.31,.536,.722):0
    // A posture break can interrupt the overhead pose mid-arc. Let the
    // tilt settle through the impact instead of dropping it in one frame.
    raised=snap?overhead:Math.max(overhead,raised*Math.exp(-step*15))
    const roll=p.action==='roll'?Math.sin(Math.PI*clamp(p.t/.53,0,1)):0
    const jump=b.y/VAULT_HEIGHT,hop=p.y/1.18
    // Lift the eyeline on the last fraction of the crouch, before the
    // airborne hand or exhaust can cross the top of the action safe area.
    const flight=b.action==='leap'?wave(bossPhase,.165,.355,.494,.629):0
    const lift=.57*flight+.43*jump
    const descent=b.action==='leap'?wave(bossPhase,.428,.499,.528,.60):0
    const finish=g.state==='won'?smooth(g.overTime,.21,2.39):0
    const salute=g.state==='won'?smooth(g.overTime,1.68,4.51):0
    const defeat=g.state==='lost'?smooth(g.overTime,.056,1.47):0
    const sink=g.state==='lost'?smooth(g.overTime,.58,2.25):0
    const strike=p.action==='attack'||p.action==='release'?wave(p.t/p.duration,.04,.29,.47,.94):0
    const drawing=(p.action==='charge'?smooth(p.charge,0,.98):p.action==='release'?p.charge*(1-smooth(p.t/p.duration,.19,.52)):0)*shake
    const settleDraw=p.action==='release'?wave(p.t/p.duration,.24,.483,.60,.98)*p.charge*shake:0
    const angle=Math.atan2(p.x-b.x,p.z-b.z)
    const diff=Math.atan2(Math.sin(angle-yaw),Math.cos(angle-yaw))
    // Fast passes under a leap can take the King through the camera's
    // blind side. Close the yaw gap, then ease back to the shoulder.
    const narrow=1-smooth(camera.aspect,.46,.96)
    // Turn with a close dodge in one arc. Turning the shoulder late
    // forced a second, faster pan as the claw struck the ground.
    const passing=b.action==='leap'?wave(bossPhase,.34,.509,.809,.985)*(1-smooth(g.distance,3.12,4.6)):0
    const inside=(.25+.491*passing)*roll*smooth(-Math.sin((g.rollAngle??yaw)-yaw),.13,.81)
    const chasing=smooth(Math.abs(diff),diff>0?.65:.32,1.18)
    const limit=step*(2.7-1.65*roll-.35*lift-2*tail*(1-roll)+chasing*(1.25+1.65*tail-.991*passing))
    yaw=snap?0:yaw+clamp(diff*ease(7.47-2.48*roll),-limit,limit)*(1-establish*.976)
    if(establish>.85)yaw-=Math.atan2(Math.sin(yaw),Math.cos(yaw))*ease(1.8)
    // Damp the chase origin separately from the pan. A quick side-roll
    // moves inside the shot before the camera settles behind Reed again.
    const track=ease(19.6-7.2*roll)
    travelX=lerp(travelX,p.x,track)
    travelZ=lerp(travelZ,p.z,track)
    const sn=Math.sin(yaw),cs=Math.cos(yaw)
    // Stay on the inside of a rightward dodge. Shooting through the
    // descending forearm masks the tucked pose at the bottom of a leap.
    const flank=roll*smooth(Math.sin((g.rollAngle??yaw)-yaw),.11,.86)*(1-far)
    // Keep the wider angle through the landing instead of whipping back
    // towards the boss while the player is still coming out of the roll.
    // A low sweep puts the warning behind Reed's shoulder after a
    // lateral dodge. Let the wide orbit settle as the arm winds up.
    const returnRate=1.13+(b.action==='sweep'?1.61*smooth(b.t,0,.144):0)
    tail=snap?0:Math.max(flank,tail*Math.exp(-step*returnRate))
    const a=ease(7.5-1.96*passing*roll)
    const awakening=wave(g.wakeTime??-1,.15,1.62,2.72,3.38)*far
    const road=groundHeight(travelX,travelZ)
    const uphill=groundHeight(b.x,b.z)-road
    const framing=1-far
    // Arc from the approach line to Reed's shoulder on the same radius.
    // The lens is set while the King wakes. Follow the dive with pitch.
    const encounter=smooth(g.wakeTime??-1,.82,2.57)
    // Ease into a three-quarter view once there is no daylight between
    // the combatants. Hold the framing through takeoff, even on a retreat.
    if(snap)close=0
    const melee=(1-smooth(g.distance,2.52,3.47))*(1-finish)*(1-defeat)
    if(!flight)close=lerp(close,melee,ease(melee>close?6.2:4.9))
    const returnToCentre=Math.max(inside,smooth(-diff,.32,1.13))
    const shoulder=(lerp(3.21,.71,far)+.328*close)*(1-.31*lift)*(1-.87*returnToCentre)
    const radius=lerp(5.12,5.33,encounter)-.245*close
    distance=lerp(distance,Math.sqrt(radius*radius-shoulder*shoulder)+roll*1.46-hop*.99
      -2.91*finish-1.692*salute-.34*defeat-.15*sink+.55*raised-.144*strike-.34*awakening-.24*drawing+.34*settleDraw,a)
    height=lerp(height,lerp(2.19,2.03,far)-lift*(.64+.55*framing)+hop*.51+roll*.55+flank*.08
      -1.09*finish-.456*salute-1.23*defeat-.23*sink+.038*raised-.142*awakening-.16*drawing+.12*framing*uphill,a)
    tilt=lerp(tilt,lerp(.13,.081,far)-lift*(.162+.13*framing)-.038*descent*framing-hop*.016+roll*.095+flank*.056
      -.085*finish-.109*salute-.091*defeat-.058*sink-.15*raised-.025*awakening-.049*framing*uphill-.019*drawing,ease(14.8))
    offset=lerp(offset,shoulder+hop*1.36+finish*1.57-.479*salute-.731*defeat-3.04*tail+.49*drawing,a)
    origin.set(travelX+sn*distance+cs*offset,height+road,travelZ+cs*distance-sn*offset)
    origin.y=Math.max(origin.y,.39+groundHeight(origin.x,origin.z))
    const sideSpeed=(p.vx||0)*cs-(p.vz||0)*sn
    lean=lerp(lean,clamp(sideSpeed*.0032,-.015,.015)+.014*roll,ease(7.77))
    camera.position.copy(origin)
    // One fast kick followed by two progressively smaller oscillations.
    // Time is relative to contact, so tiny timing changes cannot reverse it.
    const power=force*shake*Math.exp(-age*10.7)
    const kick=power*Math.sin(age*54)
    const settle=power*Math.sin(age*87+phase)
    const recoil=force*shake*wave(age,0,.068,.092,.399)
    camera.position.y+=kick*.062+.014*settle-.056*recoil
    camera.position.addScaledVector(origin.set(sn,0,cs),.146*recoil)
    camera.position.x+=.044*settle*cs+sn*.109*kick
    camera.position.z-=.044*settle*sn-cs*.109*kick
    const reedAngle=Math.atan2(offset,distance)
    const x=b.x-camera.position.x,z=b.z-camera.position.z
    const kingAngle=Math.atan2(sn*z-cs*x,-sn*x-cs*z)
    const composition=lerp(lerp(kingAngle,reedAngle,.405+.038*narrow+.159*finish+.211*salute+.222*defeat),offset*.161,establish)
    const breathing=shake*(.0032*Math.sin(clock*1.83)+.0016*Math.sin(clock*.843))
    camera.rotation.set(-tilt+.017*kick+.006*settle+breathing,
      yaw+composition+.012*settle,.009*kick-.008*settle+lean*shake,'YXZ')
    fov=lerp(fov,lerp(50.1,55.85,encounter)-2.12*close+raised*4.45+3*roll-.79*strike-2.96*finish-14.49*salute-8.54*defeat-2.16*sink
      -2.75*drawing+3.65*settleDraw-1.3*awakening,ease(10))
    camera.fov=fov+5*narrow+Math.max(0,1.5-camera.aspect)*23+kick*1.13+.88*recoil
    camera.updateProjectionMatrix()
    return {focus:Math.hypot(offset,distance)+.69,impulse:power}
  }
  return {
    update,
    shake(n){
      if(n<force*Math.exp(-age*12.25))return
      force=n;age=0;phase=(phase+2.39)%(Math.PI*2)
    },
    reduce(on){shake=on?0:1}
  }
}
