import * as T from 'three'
import {moves,rightLead} from './duel.js'

// Cloth, rain and metal share the same filmic highlights. Reed cuts a
// sharp seam in the mist. The much broader fists carry a ragged wake of
// rainwater, cold outside with a short, warm track along the casting.
const vertex=`
varying vec3 uvTime;
attribute float weight;
attribute vec3 slip;
void main(){
  uvTime=vec3(uv,weight);
  vec4 view=modelViewMatrix*vec4(position,1.);
  if(weight<0.){
    // A fine sheet of displaced spray turns edge-on with the sword.
    // Expand across its projected velocity to keep a glint at grazing angles.
    vec3 v=mat3(modelViewMatrix)*slip;
    vec2 along=v.xy+view.xy*(v.z/max(.15,-view.z));
    vec2 across=vec2(-along.y,along.x)/max(.09,length(along));
    float width=weight<-2.?.088:weight<-1.?.226:.12;
    view.xy+=across*(uv.x*2.-1.)*width;
    view.z+=.034;
  }
  gl_Position=projectionMatrix*view;
}`
const fragment=`
varying vec3 uvTime;
uniform float intensity,bladeFade,clawFade;
float filament(float distanceToEdge,float width){
  float grad=max(.001,fwidth(distanceToEdge));
  return (1.-smoothstep(width*.14,width+grad,abs(distanceToEdge)))*min(1.,width*2./grad);
}
void main(){
  float u=uvTime.x;
  float t=clamp(uvTime.y,0.,1.);
  float body=1.-t;
  vec3 radiance=vec3(0.);
  if(uvTime.z<0.){
    float draw=float(uvTime.z<-1.&&uvTime.z>-2.);
    float returnCut=float(uvTime.z<-2.);
    float taper=smoothstep(.0,.21,t)*smoothstep(.04,.69,body);
    float centre=u*2.-1.+.11*sin(t*5.)-.13*t;
    float seam=filament(centre,.047+.043*draw);
    float offset=.38-.29*t;
    float fringe=filament(abs(centre)-offset,.026);
    float vapor=exp(-abs(centre)*5.)*(.73+.27*cos(24.*t+9.*u));
    float thread=filament(centre+.75*t-.586*t*t,.032);
    vec3 pearl=mix(vec3(.75,.835,.95),vec3(.46,.875,1.37),draw);
    radiance=pearl*(.72*vapor+.35*fringe+.57*thread)+vec3(1.44,1.35,1.1)*seam;
    radiance*=taper*body*(.71+draw*1.59+returnCut*.73)*(1.-smoothstep(.72,.98,abs(centre)));
  }else if(uvTime.z<1.5){
    // A pearl edge, with the second and third filaments peeling off at
    // different points in the arc. Taper at each end to leave the pose clear.
    float tip=.936-.185*t*t;
    float edge=u-tip;
    float tail=smoothstep(.0,.113,t)*(1.-smoothstep(.53,1.,t));
    float width=(.023+.208*tail)*(.32+.68*body);
    float wash=exp(-abs(edge)/width*(edge>0.?3.9:1.4));
    float glint=filament(edge,.0125+.018*body);
    float strand=filament(edge+.112+.087*t,.0095)+.57*filament(edge-.043+.037*t,.0051);
    float echo=filament(edge+.282+.138*t,.009)*smoothstep(.23,.67,u);
    vec3 cool=vec3(.46,.71,.86);
    vec3 hot=vec3(1.35,.776,.297);
    float charged=smoothstep(1.01,1.36,uvTime.z);
    vec3 tint=mix(mix(cool,hot,min(1.,uvTime.z)),vec3(.47,.84,1.24),charged);
    radiance=tint*(.73*wash+(.36*strand+.28*echo)*tail)+vec3(1.8,1.7,1.29)*glint;
    // A heavy draw leaves a second, broken wake through airborne water.
    float veil=filament(edge+.493-.14*t,.017)*(.62+.35*sin(u*37.+18.*t));
    radiance+=tint*(.085+.57*charged)*tail*(.76*exp(-abs(edge+.22)*4.1)+veil);
    radiance*=smoothstep(.03,.37,u)*smoothstep(.012,.37,body)*(.34+.85*body)*(1.12+.56*charged);
  }else{
    float sweep=sin(u*136.+t*3.)*sin(u*51.-t*5.9);
    float edge=u-.742+.18*t*t;
    float sheet=exp(-abs(edge)*5.1)*(1.-smoothstep(.81,1.,u));
    float streak=filament(edge,.023)+.6*filament(edge-.118+.061*t,.012)
      +.54*filament(edge+.316-.21*t,.013)+.41*filament(edge+.36-.16*t,.009);
    float broken=.66+.27*sin(u*76.+t*2.2)+.12*sin(t*46.+u*21.);
    vec3 mist=vec3(.41,.53,.625)*(.42+.31*sweep);
    vec3 fast=vec3(.84,.76,.64);
    // Raking claws leave separate wakes that break into the rain.
    float talon=filament(edge+.207-.085*t,.012)+.81*filament(edge-.044+.03*t,.006);
    radiance=(mist*sheet+fast*(streak*.79+talon*.28)*broken)*smoothstep(.05,.42,u)
      *smoothstep(.0,.187,t)*smoothstep(.005,.6,body)*body;
  }
  gl_FragColor=vec4(radiance,intensity*(uvTime.z<1.5?bladeFade:clawFade));
}`
const v=()=>new T.Vector3()
const {min,max}=Math

// The two claw wakes follow the rolling contact of the rams.
function curve(out,a,b,c,d,t){
  const t2=t*t,t3=t*t2
  return out.copy(a).multiplyScalar(-.5*t+t2-.5*t3)
    .addScaledVector(b,1-2.5*t2+1.5*t3).addScaledVector(c,.5*t+2*t2-1.5*t3)
    .addScaledVector(d,-.5*t2+.5*t3)
}
export function actionRibbons(scene,reed,king){
  const slots=56,subdiv=4,points=slots*subdiv*2*4
  const geo=new T.BufferGeometry()
  const attr=(name,n)=>{
    const a=new T.BufferAttribute(new Float32Array(points*n),n).setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name,a)
    return a
  }
  const pos=attr('position',3),uv=attr('uv',2),weight=attr('weight',1)
  const slip=attr('slip',3)
  const index=new T.BufferAttribute(new Uint16Array(points*3),1).setUsage(T.DynamicDrawUsage)
  geo.setIndex(index)
  const intensity={value:1},bladeFade={value:0},clawFade={value:1}
  const mat=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
    uniforms:{intensity,bladeFade,clawFade},transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending})
  mat.forceSinglePass=true
  const mesh=new T.Mesh(geo,mat)
  mesh.name='Reed • cutting arcs and displaced rain'
  mesh.frustumCulled=false
  mesh.renderOrder=7
  scene.add(mesh)
  let now=0,last=-1,k=0,indices=0
  const base=v(),tip=v(),axis=v(),a1=v()
  function pair(from,u,style){
    pos.setXYZ(k,base.x,base.y,base.z)
    pos.setXYZ(k+1,tip.x,tip.y,tip.z)
    uv.setXY(k,0,u)
    uv.setXY(k+1,1,u)
    weight.setX(k,style);weight.setX(k+1,style)
    if(k>from){
      index.setXYZ(indices,k-2,k-1,k)
      index.setXYZ(indices+3,k-1,k+1,k)
      indices+=6
    }
    k+=2
  }

  // The hilt stops at contact, and then rolls back into the wrist. Joining
  // those samples with an interpolating spline used to draw a little hook at
  // every bind. Fit one circular arc to the actual sweep in metres, from
  // its current tip back to the first sample. Both strips share that arc.
  function sword(){
    const samples=Array.from({length:slots},()=>({base:v(),tip:v(),travel:0}))
    const stroke=v(),bow=v(),gripBow=v(),offset=v(),radial=v()
    const arc=Array.from({length:37},()=>v())
    let count=0,style=0,returnCut=false,airborne=false,live=false,when=-1,action='',phase=-1,previous=0
    function reset(){count=0;live=false;when=-1;action='';bladeFade.value=0}
    function sample(){
      if(count>=slots)return
      const s=samples[count]
      reed.tip.getWorldPosition(s.tip)
      reed.hilt.getWorldPosition(s.base)
      // Use only the exposed edge. Extending a nearly docked tip to full
      // length makes the wake flare out behind the scabbard on release.
      const step=count?s.tip.distanceTo(samples[count-1].tip):0
      if(count&&step<.012)return
      s.travel=count?samples[count-1].travel+step:0
      count++;when=now
    }
    function update(p,record,held){
      const draw=p.action==='release',cut=p.action==='attack'&&!held
      const u=p.t/p.duration
      const start=draw?.265:p.phase===1?.195:!p.phase&&!p.counter?.344:.285
      // Let the faster return finish its arc before the spray lets go.
      // A caught return instead stops on the exact recoil sample below.
      const stop=draw?.516:p.phase===1?.635:.586
      if(record){
        // The simulation switches to recoil on contact. The rig still
        // stages the actual catch on that frame. End there, not at the
        // previous frame's tip or on the returning hand.
        if(live&&p.action==='recoil'&&action===p.recoilMove)sample()
        if(action!==p.action||phase!==p.phase||u<previous)live=false
        action=p.action;phase=p.phase;previous=u
        if((draw||cut)&&u<=stop){
          if(!live){
            count=0;live=true
            style=draw?1.39:p.counter?1:p.phase===2?.54:.037
            returnCut=!draw&&p.phase===1
            airborne=cut&&p.y>.12
          }
          // Save a single lead-in if the entire stroke will take only
          // two or three rendered frames. Never include the winding pose.
          if(u>=start)sample()
          else if(u>=(draw?.14:.176)){count=0;sample()}
        }
      }
      if(count<2)return
      // After the draw the hand stops while the material sim keeps
      // running. Fade the spray before it reads as a second blade in
      // the held silhouette. Contact sparks have their own longer life.
      const residual=action==='recoil'?.127:.094
      const span=style>1.01?.115:returnCut?residual:airborne?.143:style>.5?.226:.195
      const age=(now-when)/span
      if(age>=1){count=0;return}
      const head=samples[count-1],tail=samples[0]
      stroke.subVectors(tail.tip,head.tip)
      const length=stroke.length()
      if(length<.055)return
      stroke.multiplyScalar(1/length)
      bow.set(0,0,0);gripBow.set(0,0,0)
      let denominator=0
      for(let i=1;i<count-1;i++){
        const s=samples[i],t=1-s.travel/head.travel,h=4*t*(1-t)
        bow.addScaledVector(offset.copy(s.tip).sub(head.tip),h)
        gripBow.addScaledVector(offset.copy(head.base).lerp(tail.base,t).sub(s.base),-h)
        denominator+=h*h
      }
      const norm=1/max(.1,denominator)
      bow.addScaledVector(stroke,-bow.dot(stroke)).multiplyScalar(norm)
      // Two samples can cover the whole strike on a slow display. The
      // change in blade direction still tells us which way it turned.
      if(count===2){
        radial.subVectors(head.tip,head.base)
        offset.subVectors(tail.tip,tail.base)
        const bend=radial.angleTo(offset)
        bow.copy(radial).add(offset)
        bow.addScaledVector(stroke,-bow.dot(stroke)).setLength(length*min(.24,.126*bend))
      }
      // A wide cross cut comes almost straight at the chase camera.
      // Once there is room, let the displaced water peel below the
      // descending edge or lift above the draw. Work in world space so
      // orbiting the camera never changes the shape of a frozen stroke.
      if(!returnCut&&(style<.1||style>1.01)){
        const up=style>1.01?1:-1
        radial.set(0,up,0).addScaledVector(stroke,-up*stroke.y)
        const span=length*radial.length()
        radial.normalize()
        const spread=span*T.MathUtils.smoothstep(span,1.14,2.68)
        const height=spread*(up>0?.287:.196)
        if(height>0)bow.addScaledVector(radial,max(0,height-bow.dot(radial))*min(1,spread))
      }
      const sag=min(bow.length(),length*(returnCut?.347:style>1.01?.354:.406))
      bow.normalize()
      gripBow.multiplyScalar(norm).clampLength(0,min(.147,length*.128))
      // Uniform curve parameter keeps the painted filaments smooth. Dim
      // the entire detached stroke together instead of crawling back over
      // the oldest points or changing width in hit-stop.
      bladeFade.value=(1-T.MathUtils.smoothstep(age,.028,1))*T.MathUtils.smoothstep(length,.055,returnCut?.28:.514)
      // The descending cut and the low claw pass each other in the
      // same frame. Drop the upper ghost as the tip disappears behind
      // the pauldron, leaving the contact spark as the brightest point.
      if(airborne){
        const clear=action==='attack'?T.MathUtils.smoothstep(previous,.44,.61):1
        bladeFade.value*=1-.75*clear
        clawFade.value=1-.24*bladeFade.value
      }
      const first=k,segments=36
      const half=2*Math.atan(2*sag/length)
      const radius=sag>1e-5?.5*sag+.125*length*length/sag:0
      for(let i=0;i<=segments;i++){
        const t=i/segments,h=4*t*(1-t)
        base.copy(head.base).lerp(tail.base,t).addScaledVector(gripBow,h)
        const phi=half*(2*t-1)
        if(radius)tip.copy(head.tip).addScaledVector(stroke,.5*length+radius*Math.sin(phi))
          .addScaledVector(bow,sag-2*radius*Math.sin(phi*.5)**2)
        else tip.copy(head.tip).lerp(tail.tip,t)
        arc[i].copy(tip)
        // Keep the bright edge at the measured tip. Shape the inboard
        // veil with the smaller path of the grip.
        tip.lerp(base,-.067)
        pair(first,t,style)
      }
      const split=k
      for(let i=0;i<=segments;i++){
        const t=i/segments,phi=half*(2*t-1)
        // Analytic tangent of the same stroke, even when viewed edge-on.
        axis.copy(stroke).multiplyScalar(-Math.cos(phi)).addScaledVector(bow,Math.sin(phi))
        tip.copy(arc[i])
        base.copy(tip)
        for(let j=k;j<k+2;j++)slip.setXYZ(j,axis.x,axis.y,axis.z)
        pair(split,t,returnCut?-2.3:-style)
      }
    }
    return {reset,update}
  }

  function path(end,start,side){
    const history=Array.from({length:slots},()=>({base:v(),tip:v(),time:-1}))
    let head=0,count=0,lastAction=''
    const sample=i=>history[(head-i+slots)%slots]
    function reset(){count=0}
    function update(actor,record){
      const move=moves[actor.action],span=.265
      const delta=move?actor.t-move.contact*actor.duration:100
      const high=actor.action==='slam'||actor.action==='leap'||actor.action==='hammer'
      const catchable=actor.action==='slam'||side===(rightLead(actor.action)?-1:1)
      if(record&&catchable&&delta>(high?-.279:-.216)&&delta<(high?.059:.18)){
        if(lastAction!==actor.action||count&&now-sample(0).time>.104)count=0
        head=(head+1)%slots
        const s=sample(0)
        end.getWorldPosition(s.tip)
        start.getWorldPosition(s.base)
        axis.subVectors(s.tip,s.base).normalize()
        // On a downward stroke the ram points along its own motion.
        if(high)axis.set(side*.88,.07,-.21).applyQuaternion(king.root.quaternion)
        else axis.lerp(a1.set(0,1,0),.79).normalize()
        s.base.copy(s.tip).addScaledVector(axis,high?-.61:-.46)
        s.tip.addScaledVector(axis,high?.47:.59)
        s.time=now
        count=min(slots,count+1)
      }
      lastAction=actor.action
      while(count>1&&now-sample(count-2).time>span)count--
      if(!count||now-sample(0).time>=span){count=0;return}
      const first=k
      for(let i=0;i<count-1;i++){
        const a=sample(max(0,i-1)),b=sample(i),c=sample(i+1),d=sample(min(count-1,i+2))
        for(let j=0;j<subdiv;j++){
          const t=j/subdiv
          curve(base,a.base,b.base,c.base,d.base,t)
          curve(tip,a.tip,b.tip,c.tip,d.tip,t)
          const age=(now-T.MathUtils.lerp(b.time,c.time,t))/span
          pair(first,max(age,((i+t)/(count-1))**1.25),2)
        }
      }
    }
    return {reset,update}
  }
  const blade=sword()
  const left=path(king.leftHand,king.root.getObjectByName('Left lower ram'),1)
  const right=path(king.rightHand,king.root.getObjectByName('Right lower ram'),-1)
  function reset(){
    now=0;last=-1
    blade.reset();left.reset();right.reset()
    mesh.visible=false;geo.setDrawRange(0,0)
  }
  function update(dt,time,duel,reduced){
    if(time<last)reset()
    // Preserve the crest during the hit pause so the eye can follow it through contact.
    now+=dt*(duel.hitstop>0?.23:1)
    k=indices=0;clawFade.value=1
    const record=time>last+.002
    if(record)last=time
    // A held press shares the opening pose of the cut. Until the button
    // comes up, the hand is gathering for the draw and has no wake.
    blade.update(duel.p,record,duel.canCharge&&duel.held)
    left.update(duel.b,record)
    right.update(duel.b,record)
    mesh.visible=indices>0
    geo.setDrawRange(0,indices)
    if(!indices)return
    intensity.value=reduced?.56:1
    for(const a of [pos,uv,weight,slip,index]){
      a.clearUpdateRanges()
      a.addUpdateRange(0,a===index?indices:k*a.itemSize)
      a.needsUpdate=true
    }
  }
  reset()
  return {reset,update}
}
