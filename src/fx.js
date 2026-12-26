import * as T from 'three'
import {contactFraction,catchFraction} from './contact.js'
import {CELL_LOCK,REPAIR_SECONDS} from './duel.js'
import {actionRibbons} from './ribbons.js'
import {edgeAt} from './edge-contact.js'
import {groundHeight,groundSlope} from './grade.js'

const { sin,cos,PI,min,max,exp,random }=Math
const TAU=2*PI,rand=(a,b)=>a+random()*(b-a)
const vec=()=>new T.Vector3()
const SPARK=0, FLASH=1, HALO=2, RIPPLE=3, MOTE=4, VAPOR=5, STONE=6, LEAF=7, CORONA=8, FLARE=9

// Sparks use a world-space velocity vector for their length and a camera-facing
// width. Ripples lie flat, so the same circle reads correctly at every angle.
const billboards=`
attribute vec3 origin, reach, tint;
attribute vec4 shape;
varying vec2 coord;
varying vec4 ink;
flat varying float mode;
void main(){
  coord=position.xy;
  ink=vec4(tint,shape.y);
  mode=shape.z;
  float radius=shape.x, a=shape.w;
  vec4 point=modelViewMatrix*vec4(origin,1.);
  if(mode<.5){
    vec3 d=mat3(modelViewMatrix)*reach;
    vec2 n=normalize(vec2(-d.y,d.x)+vec2(.00001));
    point.xyz+=d*(coord.x-1.)*.5;
    point.xy+=n*coord.y*radius;
  }else if(mode==3.){
    point+=modelViewMatrix*vec4(coord.x*radius,-coord.y*a*radius,coord.y*radius,0.);
  }else{
    vec2 p=coord*radius;
    if(mode==7.) {
      p.y*=.31+.47*abs(sin(a*1.6));
      ink.a*=smoothstep(1.75,4.8,-point.z);
    }
    if(mode==6.)p.y*=.61;
    if(mode==9.)p.y*=.095;
    point.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
  }
  gl_Position=projectionMatrix*point;
  // Keep the very brief white core visible through the crossed hands.
  if(mode==1.||mode>=8.)gl_Position.z-=.017*gl_Position.w;
}`
const shade=`
varying vec2 coord;
varying vec4 ink;
flat varying float mode;
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
float fluff(vec2 p){
  vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
    mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
void main(){
  float d=length(coord), alpha=ink.a;
  vec3 c=ink.rgb;
  if(mode<.5){
    float t=coord.x*.5+.5;
    float r=abs(coord.y);
    float w=max(.055,fwidth(coord.y)*.52);
    float streak=1.-smoothstep(.35*t-w,.4*t+w,r);
    alpha*=min(1.,streak+.27*exp(-r*r*5.))*smoothstep(.0,.85,t)*(1.-smoothstep(.92,1.,t));
    c+=c*vec3(.32,.81,1.3)*smoothstep(.65,1.,t);
  }else if(mode==1.){
    float line=exp(-abs(coord.y)*138.)*exp(-abs(coord.x)*2.65);
    float bar=exp(-abs(coord.x)*92.)*exp(-abs(coord.y)*8.);
    float hot=exp(-d*25.);
    c=c*(2.6*exp(-d*6.)+4.*line+bar)+vec3(20.,17.,10.)*hot;
    alpha*=1.-smoothstep(.64,1.,d);
  }else if(mode==2.){
    float radius=abs(d-.86);
    float width=max(.006,.85*fwidth(d));
    float torn=fluff(coord*7.)+.21*sin(8.*coord.y+7.*coord.x);
    alpha*=(1.-smoothstep(.0,width*1.64,radius)+.21*exp(-radius*29.))*smoothstep(.19,.69,torn);
  }else if(mode==3.){
    float wave=abs(d-.89);
    float width=max(.012,fwidth(d));
    alpha*=(1.-smoothstep(.0,width*2.,wave)+.29*exp(-abs(d-.78)*32.))*
      (.3+.7*fluff(coord*18.))*(1.-smoothstep(.94,1.,d));
  }else if(mode==4.){
    alpha*=(1.-smoothstep(.03,.85,d))*.43+.73*exp(-d*d*18.);
  }else if(mode==5.){
    float v=fluff(coord*4.)+.45*fluff(coord*11.);
    alpha*=smoothstep(.03,.83,1.-d)*(.13+v*.71);
  }else if(mode==8.){
    // A thin circular pressure front, broken by the steam inside it.
    // Keep the centre transparent so the crossed guard remains visible.
    float coarse=fluff(coord*6.3);
    float fizz=fluff(coord*31.6);
    float radius=d-.763-.026*(coarse-.5)-.013*(fizz-.5);
    float width=max(.009,fwidth(d)*.91);
    float arc=smoothstep(.281,.74,coarse+.24*fizz-.36*(1.-ink.a));
    float soot=fluff(coord*17.+coarse*2.);
    float fire=exp(-abs(radius)*13.)*(.3+.7*soot);
    float core=1.-smoothstep(.0,width*1.68,abs(radius));
    float flare=exp(-abs(radius+.043)*26.)*fizz;
    float split=exp(-abs(radius-.088)*76.)*smoothstep(.4,.83,soot);
    c*=vec3(1.,.72+.28*fizz,.62+.63*coarse);
    c*=arc*(1.52*core+1.11*fire+.64*flare+.79*split);
    alpha*=1.-smoothstep(.89,1.,d);
  }else if(mode==9.){
    float x=abs(coord.x),y=abs(coord.y);
    float hair=exp(-y*42.)+.145*exp(-y*4.4);
    float lens=exp(-abs(y-.089)*45.)*.126;
    c*=hair*(.51+1.41*exp(-x*3.61))+lens;
    alpha*=1.-smoothstep(.062,.97,x);
  }else if(mode==6.){
    if(abs(coord.x+.18*coord.y)+abs(.57*coord.y)>.95)discard;
    c*=.76+.47*step(coord.x*.28,coord.y);
  }else{
    float vein=coord.y+.27*coord.x*coord.x-.083;
    float t=atan(vein,coord.x);
    float radius=.662+.159*cos(5.*t)+.096*cos(8.*t)+.05*sin(19.*t);
    if(length(vec2(coord.x,vein))>radius)discard;
    c*=.54+.57*step(0.,vein)+.27*exp(-abs(vein)*39.)+.16*cos(11.*t);
  }
  gl_FragColor=vec4(c,clamp(alpha,0.,1.));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// Two shared draw calls. No texture lookups, sort pass, or objects per spark.
function sheet(scene,name,capacity,add){
  const geom=new T.InstancedBufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  geom.setIndex([0,1,2,0,2,3])
  function buffer(name,n){
    const attr=new T.InstancedBufferAttribute(new Float32Array(capacity*n),n)
    attr.setUsage(T.DynamicDrawUsage)
    geom.setAttribute(name,attr)
    return attr
  }
  const center=buffer('origin',3),tint=buffer('tint',3),reach=buffer('reach',3),shape=buffer('shape',4)
  const mat=new T.ShaderMaterial({
    vertexShader:billboards,fragmentShader:shade,
    transparent:true,depthWrite:false,side:T.DoubleSide,
    blending:add?T.AdditiveBlending:T.NormalBlending
  })
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geom,mat)
  mesh.name=name
  mesh.renderOrder=add?8:6
  mesh.frustumCulled=false
  scene.add(mesh)
  let count=0
  geom.instanceCount=0
  function put(kind,x,y,z,r,g,b,s,alpha,rotation=0,dx=0,dy=0,dz=0){
    if(count>=capacity)return
    center.setXYZ(count,x,y,z)
    tint.setXYZ(count,r,g,b)
    reach.setXYZ(count,dx,dy,dz)
    shape.setXYZW(count,s,alpha,kind,rotation)
    count++
  }
  function send(){
    for(const a of [center,tint,reach,shape])if(count){
      a.clearUpdateRanges()
      a.addUpdateRange(0,count*a.itemSize)
      a.needsUpdate=true
    }
    geom.instanceCount=count
    count=0
  }
  return {put,send}
}

export function createFX(scene,reed,king,weather){
  const limit=1664
  const glow=sheet(scene,'Hot metal and water',limit+256,true)
  const matter=sheet(scene,'Silt and fallen leaves',limit+80,false)
  const ribbon=actionRibbons(scene,reed,king)
  const {clashGlow,impactWave,age:clock,pressureRing}=weather.uniforms
  let reduced=false,ringTime=9,ringPower=0,fresh=false,shortCircuit=0
  const light=new T.PointLight(0xffa24a,0,4.8,2)
  light.name='Reflected flash'
  scene.add(light)
  const pool=Array.from({length:limit},()=>({
    position:vec(),velocity:vec(),kind:0,age:0,life:0,size:0,opacity:0,
    r:0,g:0,b:0,spin:0,angle:0,gravity:0,drag:0,flight:0,filing:false,bounce:false,newborn:false
  }))
  let next=0,flashTime=0,peak=0,resonance=0,cellLight=false
  function spawn(kind,at,life,size,r,g,b,opacity=1){
    const f=pool[next]
    next=(next+1)%limit
    f.position.copy(at)
    f.velocity.set(0,0,0)
    f.kind=kind
    f.age=0;f.newborn=true;f.flight=0;f.bounce=false;f.filing=false
    f.life=life
    f.size=size
    f.opacity=opacity
    f.r=r;f.g=g;f.b=b
    f.angle=f.spin=f.gravity=f.drag=0
    return f
  }
  const p=vec(),boss=vec(),across=vec(),forward=vec()
  const contact=vec(),other=vec()
  function burst(at,style,detail){
    const rebound=style==='repel',charged=detail==='charged'
    const perfect=style==='deflect',critical=style==='critical'||style==='break'
    const counter=detail==='counter',heavy=detail===2||charged
    const blue=style==='guard',red=style==='hurt'||style==='broken'
    const secondary=style==='break'&&flashTime<.052&&peak>0
    const power=perfect?1:secondary?.34:rebound?.82:charged?1.06:counter?.84:critical?.691:blue?.39:red?.535:heavy?.634:.464
    const warmth=perfect?.329:blue?.66:rebound?.156:red?.103:charged?.546:critical?.274:.465
    const redLevel=blue?.44:1,blueLevel=blue?1:red?.018:charged?.186:.065
    if(!secondary){
      const hot=spawn(FLASH,at,perfect?.28:.083+power*.147,power*(perfect?1.49:1.16),redLevel,warmth,blueLevel)
      hot.angle=perfect?-.065:rand(-.5,.5)
      if(perfect){
        const large=detail==='slam'||detail==='leap'||detail==='hammer'
        const radius=large?1.67:1.38
        const front=spawn(CORONA,at,.384,radius,3.45,.894,.095,.97)
        front.angle=rand(0,TAU);front.spin=1.18
        const line=spawn(FLARE,at,.332,large?3.63:2.85,5.72,1.91,.272)
        line.angle=rand(-.047,.047)
        ringTime=0;ringPower=large?1:.91
        // A second, shorter glint rides the bevel. Steam and hot filings
        // hang in the space between the hands as the two bodies separate.
        const bevel=spawn(FLARE,at,.143,large?1.55:1.2,4.3,2.78,1.63)
        bevel.angle=detail==='backhand'?.785:-.97
        for(let i=0;i<12;i++){
          const steam=spawn(VAPOR,at,rand(.28,.59),rand(.26,.56),.72,.485,.25,rand(.08,.174))
          steam.velocity.copy(across).multiplyScalar(rand(-3.9,3.92))
          steam.velocity.y=rand(.36,2.86)
          steam.drag=2.91
        }
        if(impactWave.value.w<.69||clock.value-impactWave.value.z>.05)
          impactWave.value.set(at.x,at.z,clock.value,.69)
        pressureRing.value.set(at.x,at.y,at.z,0.)
      }else if(charged||rebound){
        const wake=spawn(FLARE,at,charged?.31:.22,charged?2.83:1.89,3.2,charged?2.3:.62,charged?.83:.12,.88)
        wake.angle=charged?-.16:.147
        const edge=spawn(HALO,at,charged?.318:.249,charged?1.31:.812,2.25,warmth*1.65,.27,.82)
        edge.spin=-1.47
      }else if(counter||blue){
        spawn(HALO,at,.164,counter?.681:.452,redLevel*2.2,warmth*1.82,blueLevel,.79)
      }
      // A received hit glances off the shoulder. Carry the hot reflection
      // across the rear plates without lighting every seam and cloth panel.
      light.position.copy(at).addScaledVector(forward,red?-.51:-.18)
      if(red){
        light.position.addScaledVector(across,-.31)
        light.position.y+=.22
      }
      light.color.setRGB(redLevel,warmth,blueLevel)
      resonance=perfect?1:charged?.54:rebound?.33:0
      peak=power*power*33+1+9*resonance
      flashTime=0;fresh=true;cellLight=false
      clashGlow.value.set(at.x,at.y,at.z,0)
    }
    // Bias the strongest streaks into a fan across the contact plane.
    const total=perfect?457:secondary?50:charged?318:rebound?206:counter?223:critical?156:blue?55:heavy?121:87
    const offset=random()*TAU
    for(let i=0;i<total;i++){
      const fine=i%4!==0
      const fan=perfect&&i%5!==0||!perfect&&!blue&&i%2!==0
      const lift=charged?.147:rebound?-.442:heavy?-.67:detail===1?.574:counter?.16:.334
      const a=fan?(i%2?PI-lift:lift)+rand(-.83,.89):i*2.39996+offset+rand(-.09,.09)
      const speed=rand(4,fan?26:15)*(.47+.67*power)
      const length=rand(.205,fine?.674:.928)*(.61+power*.63)
      const f=spawn(SPARK,at,length,(fine?rand(.0041,.012):rand(.0114,.024))*(.74+.37*power),
        redLevel*rand(2.77,6.32),warmth*rand(1.35,3.96),blueLevel*rand(.43,1.36))
      f.flight=fine?rand(.29,.71):rand(.91,1.69)
      f.bounce=!fine&&i%3!==0
      f.velocity.copy(across).multiplyScalar(cos(a)*speed)
        .addScaledVector(forward,rand(-.45,.45)*speed)
      f.velocity.y=sin(a)*speed*.76+rand(.07,1.55)
      f.position.addScaledVector(f.velocity,rand(.001,.026))
      f.gravity=rand(16,29)
      f.drag=rand(3.41,7.31)
      // Orange filings stay suspended in the pressure wake after the
      // straight, fast shards have already ricocheted off the paving.
      if(perfect&&i%4===0||(rebound||charged)&&i%7===0){
        f.filing=true
        f.life=perfect?rand(.92,1.58):rand(.57,1.13)
        f.velocity.multiplyScalar(rand(.21,.58))
        f.velocity.y=rand(.56,5.84)
        f.flight=.65;f.gravity=rand(5.4,10.9)
        f.drag=rand(1.42,2.96);f.bounce=true
        f.g*=.52;f.b*=.39
      }
    }
  }
  function splash(at,weight,trail=false){
    const heavy=weight>.5
    at.y=groundHeight(at.x,at.z)+.046
    spawn(RIPPLE,at,.22+.43*weight,2.37*weight,.78,.81,.76,heavy?.29:.128).angle=groundSlope(at.z)
    if(heavy){
      const wave=impactWave.value
      if(clock.value-wave.z>.05||weight>wave.w)wave.set(at.x,at.z,clock.value,weight)
      spawn(RIPPLE,at,.46,1.75*weight,.42,.67,.79,.29).angle=groundSlope(at.z)
      for(let i=0;i<23;i++){
        const a=i*2.4
        const f=spawn(VAPOR,at,rand(.37,.78),rand(.33,.85),.52,.46,.35,rand(.19,.39))
        f.angle=rand(0,TAU);f.spin=rand(-2,2)
        f.position.x+=cos(a)*.23
        f.position.z+=sin(a)*.23
        f.velocity.set(cos(a)*rand(2,6),rand(.65,1.73),sin(a)*rand(2,6))
        f.drag=3.32
      }
      for(let i=0;i<42;i++){
        const a=rand(0,TAU),speed=rand(.9,6.63)
        const f=spawn(STONE,at,rand(.29,.77),rand(.013,.067),.22,.164,.094)
        f.velocity.set(cos(a)*speed,rand(1,5.61),sin(a)*speed)
        f.spin=rand(-14,14);f.gravity=19;f.drag=1.46
      }
    }
    for(let i=0;i<(heavy?133:trail?72:31);i++){
      const a=rand(0,TAU),speed=rand(.72,2.31)*(heavy?2.55:1)
      const glint=trail?rand(.89,2.13):1
      const f=spawn(SPARK,at,rand(.15,.39)*(heavy?1.49:1),rand(.005,.014),1.21*glint,1.13*glint,glint,rand(.35,.82))
      f.velocity.set(cos(a)*speed,rand(.63,heavy?4.28:2.57),sin(a)*speed)
      if(trail){
        f.position.x+=rand(-.061,.061);f.position.z+=rand(-.069,.069)
        f.velocity.addScaledVector(forward,-rand(.19,1.87))
        f.velocity.x+=weather.wind.x*.18
      }
      f.gravity=18;f.drag=1.73
    }
  }
  const ankles=['L','R'].map(side=>reed.root.getObjectByName('Reed • '+side+' foot'))
  const knee=reed.root.getObjectByName('Reed • L shin')
  const palm=reed.root.getObjectByName('Reed • L hand')
  const spine=reed.root.getObjectByName('Reed • spine')
  const helm=reed.root.getObjectByName('Reed • helm')
  const collar=reed.root.getObjectByName('Reed • R upper arm')
  const kingFeet=['Left','Right'].map(side=>king.root.getObjectByName(side+' ankle'))
  function glint(scale=1){
    reed.hilt.getWorldPosition(contact)
    const flash=spawn(FLASH,contact,.228,.793*scale,1.68,2.24,2.65)
    flash.angle=-.14
    const line=spawn(FLARE,contact,.279,2.74*scale,3.21,3.52,4.06)
    line.angle=-.016
    const star=spawn(FLARE,contact,.16,.6*scale,2.4,2.7,3.7,.87)
    star.angle=1.24
    if(flashTime>.14||!peak){
      light.position.copy(contact).addScaledVector(across,-.06)
      light.color.setRGB(.585,.827,1)
      resonance=0;peak=11.9*scale;flashTime=0;fresh=true;cellLight=false
      clashGlow.value.set(contact.x,contact.y,contact.z,0)
    }
  }
  function atDeck(at,height=.65){return at.y-groundHeight(at.x,at.z)<height}
  function event(name,detail,floor){
    reed.root.getWorldPosition(p)
    king.root.getWorldPosition(boss)
    forward.subVectors(boss,p).setY(0).normalize()
    across.set(-forward.z,0,forward.x)
    switch(name){
      case 'charged':glint();break
      case 'release':
        if(detail<.97||flashTime>.39)glint(.4+.35*detail)
        break
      case 'sheathe':
        // The spin reads from the silhouette. Save the single glint for
        // the instant the guard seats against the scabbard.
        glint(.47)
        break
      case 'repel':
        edgeAt(reed,catchFraction,contact)
        burst(contact,name)
        break
      case 'guard':
      case 'deflect':
        edgeAt(reed,contactFraction,contact)
        burst(contact,name,detail)
        break
      case 'critical':
      case 'hit':
        contact.copy(reed.strike.point)
        burst(contact,name,detail)
        break
      case 'broken':
      case 'hurt':
        contact.copy(p).addScaledVector(forward,.18)
        contact.y+=1.18
        burst(contact,name)
        break
      case 'heave':
        for(const hand of [king.leftHand,king.rightHand]){
          hand.getWorldPosition(contact)
          if(atDeck(contact,.58))splash(contact,.44)
        }
        break
      case 'vent':
        for(const side of [-1,1]){
          king.eye.getWorldPosition(contact)
          contact.y+=.36
          contact.addScaledVector(across,side*1.34)
          for(let i=0;i<24;i++){
            const f=spawn(VAPOR,contact,rand(.44,1.07),rand(.28,.564),.49,.59,.62,rand(.105,.29))
            f.velocity.copy(across).multiplyScalar(side*rand(1.34,3.54)).addScaledVector(forward,rand(-1.12,.87))
            f.velocity.y=rand(-.45,.78);f.drag=1.89;f.spin=side*2.74
          }
        }
        break
      case 'step':
        ankles[detail].getWorldPosition(contact)
        splash(contact,.124+.227*(floor?.water??.42)+.019*(floor?.mud??0),true)
        break
      case 'tread':
        kingFeet[detail].getWorldPosition(contact)
        splash(contact,.293+.194*(floor?.water??.42))
        break
      case 'launch':
      case 'land':
        for(const ankle of ankles){
          ankle.getWorldPosition(contact)
          splash(contact,name==='land'?.271:.189)
        }
        break
      case 'roll':
        splash(contact.copy(p),.18)
        break
      case 'jump':
        splash(contact.copy(boss),.62)
        break
      case 'pushOff':
      case 'brake':
        for(const foot of kingFeet){
          foot.getWorldPosition(contact)
          splash(contact,name==='brake'?.43:.31)
        }
        break
      case 'impact':
        if(detail==='slam'||detail==='leap'||detail==='hammer'){
          const lead=detail==='hammer'?king.rightHand:king.leftHand
          lead.getWorldPosition(contact)
          if(detail==='slam'){
            king.rightHand.getWorldPosition(other)
            if(!atDeck(contact))contact.copy(other)
            else if(atDeck(other))contact.lerp(other,.5)
          }
          // A deflection can catch both fists in mid-air. Carry the
          // impact through the planted leg instead of splashing the void.
          if(!atDeck(contact)){
            kingFeet[0].getWorldPosition(contact)
            kingFeet[1].getWorldPosition(other)
            if(other.y<contact.y)contact.copy(other)
            if(atDeck(contact))splash(contact,detail==='slam'?.47:detail==='hammer'?.41:1)
          }else{
            splash(contact,detail==='slam'?1.14:detail==='hammer'?.82:1)
          }
        }
        break
      case 'break':
      case 'won':
        // The secondary failure travels up into the lamp a beat later.
        shortCircuit=.115
        break
      case 'plant':
        ankles[1].getWorldPosition(contact)
        splash(contact,.241,true)
        break
      case 'lastPalm':
        king.rightHand.getWorldPosition(contact)
        splash(contact,.681)
        break
      case 'buckle':
        for(const joint of kingFeet){
          joint.getWorldPosition(contact)
          splash(contact,.47)
        }
        break
      case 'shutdown':
        king.eye.getWorldPosition(contact)
        for(let i=0;i<37;i++){
          const f=spawn(VAPOR,contact,rand(.75,1.51),rand(.12,.47),.6,.59,.55,rand(.17,.36))
          f.velocity.set(rand(-.25,.65)+weather.wind.x*.33,rand(.18,1.16),rand(-.38,.46))
          f.drag=.62;f.spin=rand(-1.4,1.4)
        }
        break
      case 'knee':
      case 'fall':
      case 'lastGrip':{
        // Three different supports take the weight. Let a spent motor
        // scatter its last few filings across the water at the contact.
        const shoulder=name==='fall',hand=name==='lastGrip'
        const joint=shoulder?collar:hand?palm:knee
        joint.getWorldPosition(contact)
        if(!atDeck(contact,.39))break
        splash(contact,shoulder?.374:hand?.22:.34)
        if(hand)helm.getWorldPosition(contact)
        if(!reduced&&!shoulder)spawn(FLASH,contact,.085,.23,.48,.93,1.36,.67)
        const count=shoulder?9:hand?14:8
        for(let i=0;i<count;i++){
          const a=i*2.4,r=rand(.4,2.9)
          const f=spawn(SPARK,contact,rand(.094,.423),rand(.004,.011),
            hand?.78:2.52,hand?1.81:.74,hand?2.8:.082,rand(.67,1.12))
          f.velocity.set(r*cos(a),rand(.45,2.46),r*sin(a)).addScaledVector(forward,-.83)
          f.bounce=true;f.filing=true;f.gravity=11.3;f.drag=1.68
        }
        break
      }
      case 'collapse':
        king.root.getObjectByName('Left shoulder').getWorldPosition(contact)
        splash(contact,1.14)
        king.eye.getWorldPosition(contact)
        splash(contact,.59)
        break
      case 'cell':{
        // The palm closes the circuit. A pair of cooling jets vent out
        // through the back plates and briefly light the rain near Reed.
        cellLight=true
        light.position.set(0,.215,-.295).applyMatrix4(spine.matrixWorld)
        light.color.setRGB(.21,1,.74)
        resonance=.43;peak=2.56;flashTime=0;fresh=true
        for(let i=0;i<34;i++){
          const side=i%2?1:-1
          other.set(side*.118,.248,-.098).applyMatrix4(spine.matrixWorld)
          const steam=i<10
          const f=steam?spawn(VAPOR,other,rand(.32,.51),rand(.13,.235),.53,.93,.85,.32):
            spawn(MOTE,other,rand(.27,.66),rand(.012,.037),.48,2.42,1.51)
          f.velocity.copy(across).multiplyScalar(side*rand(.49,1.75)).addScaledVector(forward,rand(-1.64,-.55))
          f.velocity.y=rand(-.44,1.66)
          f.drag=steam?2.75:1.42
          f.gravity=steam?-1.94:2.16
        }
        break
      }
    }
  }

  // Ambient particles use the game clock, so they freeze with the action.
  const air=Array.from({length:288},(_,index)=>({
    x:rand(-9,9),z:rand(-17,18),a:rand(0,TAU),
    y:rand(0,7),speed:rand(.57,1.14),
    leaf:index<49,size:index<49?rand(.036,.083):rand(.009,.028)
  }))
  function atmosphere(time){
    for(const item of air){
      const {x,y,z,a,speed,size,leaf}=item
      const t=time*speed
      if(leaf){
        const h=7-((y+t*.52)%7)
        const sway=t*2.14+a
        const strength=min(1,h*2,(7-h)*2)
        matter.put(LEAF,x+.74*sin(t*.76+a)+h*.38+weather.wind.x*.32,h+.094*sin(sway),z+.66*cos(t*1.6+a)+weather.wind.y*.43,
          .63+.32*cos(a),.184+.10*sin(a),.031,size,strength,sway)
      }else{
        const shade=.36+.31*sin(t*1.4+a)
        glow.put(MOTE,x+1.28*sin(.32*t+a),y*.7+.24*sin(.58*t+a),z+.54*cos(.37*t+a),
          1,.79,.42,size,shade)
      }
    }
  }
  function update(dt,time,duel){
    // The flash still expands through hit-stop even with the blade held still.
    const delta=min(dt,.068)
    const first=min(delta,.014)
    if(shortCircuit>0&&(shortCircuit-=delta)<=0){
      king.eye.getWorldPosition(contact)
      burst(contact,'break')
    }
    flashTime+=fresh?first:delta
    ringTime+=ringTime===0?first:delta
    fresh=false
    const softness=reduced?.36:1
    // Separate the short white arc from the lower-energy copper tail.
    // The reflected pool, wet armour and fronds cool on the same clock.
    const arc=exp(-18*flashTime)
    const residual=resonance*.27*(exp(-4.97*flashTime)-arc)
    light.intensity=peak*(arc+residual)*softness
    clashGlow.value.w=cellLight?0:min(3.62,peak*.143)*(exp(-11.9*flashTime)+residual)*softness
    if(time-impactWave.value.z>.953)impactWave.value.w=0
    pressureRing.value.w=reduced||ringTime>.344?0:ringTime*ringPower
    if(light.intensity<.005)light.intensity=0
    atmosphere(time)
    if(duel.p.action==='repair'){
      const t=duel.p.t
      palm.getWorldPosition(contact)
      const charge=T.MathUtils.smoothstep(t,.055,CELL_LOCK)*(1-T.MathUtils.smoothstep(t,CELL_LOCK,.45))
      glow.put(MOTE,contact.x,contact.y,contact.z,.36,2.21,1.51,.093,charge*softness)
      // The breastplate rises with the surge. Keep the bright centre
      // anchored to the glove until the latch dims, even on a slow frame.
      const flare=(t-CELL_LOCK)/.17
      if(cellLight&&flare>=0&&flare<1){
        const fade=1-flare
        light.position.set(0,.215,-.295).applyMatrix4(spine.matrixWorld)
        glow.put(FLASH,contact.x,contact.y,contact.z,.43,1.72,1.43,.251*(1.23-.5*fade*fade),.72*fade*fade*softness,.17)
      }
      // The exposed spine has seven contacts. Trace the circuit downward
      // in camera view instead of covering the hand with a particle cloud.
      for(let i=0;i<7;i++){
        const phase=t-CELL_LOCK-.019*(6-i)
        if(phase<0)continue
        const pulse=exp(-phase*8)*softness*(1-T.MathUtils.smoothstep(t,.58,REPAIR_SECONDS))
        contact.set(0,.011+i*.026,-.098).applyMatrix4(spine.matrixWorld)
        glow.put(MOTE,contact.x,contact.y,contact.z,.37,2.46,1.76,.061,pulse)
      }
    }
    if(duel.p.action==='charge'&&duel.p.charge>.12){
      // Condensation and sparks pull inward as the draw loads. Keep this
      // attached to the actual hilt even when a strafe changes the angle.
      reed.hilt.getWorldPosition(contact)
      const q=duel.p.charge
      glow.put(MOTE,contact.x,contact.y,contact.z,.93,1.28,1.55,.054+.096*q,q*softness)
      for(let i=0;i<17;i++){
        const u=(i*.618+time*1.7)%1,a=i*2.4-time*.56,d=u*u*.43
        glow.put(MOTE,contact.x+cos(a)*d,contact.y+sin(a)*d,contact.z+sin(a*4.1)*d,
          .81,1.62,2.56,.007+.015*(1-u),q*(1-u)*softness)
      }
    }
    for(const f of pool){
      if(f.age>=f.life)continue
      const step=f.newborn?first:delta
      f.newborn=false
      f.age+=step
      if(f.age>=f.life)continue
      const {position:q,velocity:v,kind}=f
      v.multiplyScalar(exp(-f.drag*step))
      if(f.filing)v.x+=weather.wind.x*step*.57
      v.y-=f.gravity*step
      q.addScaledVector(v,step)
      const floor=groundHeight(q.x,q.z)
      if(q.y<floor+.018){
        if(f.bounce&&v.y<-1.6){
          v.y*=-.53;v.x*=.61;v.z*=.61;q.y=floor+.026;f.bounce=false;f.flight=.41
        }else if(kind===STONE&&v.y<-1.6){
          v.y*=-.39;v.x*=.76;v.z*=.76;q.y=floor+.024
        }else{f.age=f.life;continue}
      }
      const t=f.age/f.life,fade=1-t
      let size=f.size,alpha=f.opacity*fade,tail=0
      if(kind===SPARK){
        size*=.47+.65*fade
        tail=min(f.age+.019,.009+.029*fade)*(f.flight||.75)
        if(f.flight>0){
          alpha*=min(1,fade*4)*(.85+.15*cos(f.age*126.+f.gravity))
          if(f.flight<.7)size*=1.18
          if(f.filing){
            // A slow-moving streak becomes subpixel at the top of its
            // path. Keep a small incandescent point as the shard turns.
            const ember=alpha*min(1,f.age*7)*softness
            glow.put(MOTE,q.x,q.y,q.z,f.r,f.g*(.9-.67*t),f.b*.71,
              (.013+f.size*1.24)*(.72+fade*.36),ember*.84)
          }
          if(reduced)alpha*=.68
        }
      }else if(kind===CORONA){
        size*=1.-.728*fade*fade
        alpha*=softness*(.3+.89*fade)
      }else if(kind===FLARE){
        size*=1.-.24*fade*fade
        alpha*=softness*fade
      }else if(kind===FLASH){
        size*=1.23-.50*fade*fade
        alpha*=fade*softness
      }else if(kind===HALO||kind===RIPPLE){
        size*=1-.91*fade*fade
        alpha*=fade
      }else if(kind===VAPOR){
        size*=.30+t
        alpha*=min(1,t*8)
      }else if(kind===STONE)alpha=min(1,fade*5)
      const layer=kind===VAPOR||kind===STONE?matter:glow
      layer.put(kind,q.x,q.y,q.z,f.r,f.g,f.b,size,alpha,f.angle+f.age*f.spin,v.x*tail,v.y*tail,v.z*tail)
    }
    glow.send()
    matter.send()
    ribbon.update(delta,time,duel,reduced)
  }
  function reset(){
    next=0
    peak=resonance=light.intensity=0;cellLight=false
    ringTime=9;fresh=false;shortCircuit=0
    pressureRing.value.w=clashGlow.value.w=impactWave.value.w=0
    impactWave.value.z=-10
    for(const f of pool)f.life=0
    glow.send()
    matter.send()
    ribbon.reset()
  }
  return {event,update,reset,reduce(on){reduced=on}}
}
