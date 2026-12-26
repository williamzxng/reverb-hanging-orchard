import * as THREE from 'three'
import { spring } from './animation-spring.js'
import { brocade } from './reed-finishes.js'

const {sin,cos,max,min,exp}=Math
const V=(x,y,z)=>new THREE.Vector3(x,y,z)
const clamp=x=>min(1,max(0,x))
const range=(x,a,b)=>max(a,min(b,x))

// Red light bleeding through the thin weave is strongest toward the
// opening of the broken roof. Use the same response on collar and tails.
function scarfLight(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
    #include <emissivemap_fragment>
    vec3 thread=diffuseColor.rgb;
    float scarlet=smoothstep(.118,.312,thread.r-2.2*thread.g);
    float back=dot(-normal,mat3(viewMatrix)*normalize(vec3(.51,.67,-.88)));
    float hem=1.-abs(dot(normal,normalize(vViewPosition)));
    float glow=(.115+.254*smoothstep(-.48,.91,back)+.178*hem*hem)*scarlet;
    totalEmissiveRadiance+=thread*vec3(1.,.714,.46)*glow;
  `)
}
function clothSurface(material,panels){
  const ornament=brocade()
  material.onBeforeCompile=shader=>{
    scarfLight(shader)
    shader.uniforms.pleats={value:panels}
    shader.uniforms.giltThread={value:ornament}
    shader.vertexShader='attribute float seam; uniform vec4 pleats[2]; varying float clothZone;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        clothZone=abs(seam);
        if(clothZone>.5){
          float d=sign(seam);
          vec4 bend=pleats[seam>0.?1:0];
          float flap=step(1.5,clothZone);
          float outside=smoothstep(-.035,.116,position.x*d);
          float fold=sin(position.x*18.+position.z*27.+bend.w+clothZone*1.9);
          float openHem=smoothstep(.021,.245,-position.y)*(1.-smoothstep(.40,.528,-position.y));
          float freeEdge=mix(openHem,smoothstep(.022,.211,-position.y),flap)*(.22+.78*outside);
          transformed.xz+=bend.xy*freeEdge*(.61+.39*flap);
          transformed.x+=d*freeEdge*(.006+.006*flap+.012*fold)*bend.z;
          transformed.y+=freeEdge*(.013*fold+.008*flap)*bend.z;
          transformed.z+=position.z*freeEdge*(.057*fold+.025)*bend.z;
        }
      `)
    shader.fragmentShader='uniform sampler2D giltThread; varying float clothZone;\n'+
      shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 fabric=texture2D(giltThread,vMapUv).rg;
        float woven=fabric.r*step(.5,clothZone)*mix(1.,.52,step(1.5,clothZone));
        diffuseColor.rgb*=1.+(.48*fabric.g-.24)*step(.5,clothZone)+vec3(2.78,1.48,.47)*woven;
      `).replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor-=.15*woven;
      `)
  }
}

// The waistband rides the hip. Two weighted cords pivot independently
// below the knot with lighter ends that turn after the top of each braid.
export function animateDress(material,belt){
  const panels=[new THREE.Vector4(),new THREE.Vector4()]
  const cloth=[0,1].map(i=>({flutter:spring(17+2*i,.56),trail:spring(19+2*i,.55)}))
  const sheathX=spring(24,.64),sheathY=spring(18,.57)
  const hipRoll=spring(15,.56),hipTilt=spring(18,.57),hipTwist=spring(12,.5),bounce=spring(22,.57)
  const cords=belt.cords.map(({s})=>({
    swing:spring(9.57+1.1*s,.59),lift:spring(13.44+1.3*s,.6),
    tipX:spring(15.5+2*s,.5),tipZ:spring(14+1.6*s,.52)
  }))
  const waist=belt.waist,root=waist.parent.parent
  const inverse=new THREE.Quaternion(),prev=V(),delta=V(),speed=V(),knee=V()
  const end=V(),sample=V(),relative=new THREE.Quaternion()
  const knees=[0,1].map(()=>({center:V(),tilt:new THREE.Quaternion()}))
  const slope=new Float32Array(2)
  clothSurface(material,panels)
  return (dt,reset,{time,wx,wz,run,wave,swipe,turn,hang,drive,brake,tuck,drop,impact})=>{
    const free=1-clamp(drop+tuck)
    if(reset){
      prev.copy(root.position)
      speed.set(0,0,0)
    }
    if(dt>0){
      delta.subVectors(root.position,prev).multiplyScalar(1/dt).clampLength(0,11)
      speed.lerp(delta,1-exp(-15*dt))
    }
    prev.copy(root.position)
    const yaw=root.rotation.y
    const lateralSpeed=range(speed.x*cos(yaw)-speed.z*sin(yaw),-7,7)
    const forwardSpeed=range(speed.x*sin(yaw)+speed.z*cos(yaw),-7,7)
    const strength=clamp(.14+.138*Math.hypot(wx,wz)+.53*run+.72*drive+.25*hang)
    const gust=sin(time*4.5)+.38*sin(time*7.1)
    const lateral=.13*wx-.085*lateralSpeed+.23*run*sin(wave-.76)-.79*swipe-.47*turn+.085*gust
    const aft=.28*run+.081*forwardSpeed+.17*run*sin(wave*2-.62)+.23*hang+.49*drive-.39*brake-.087*wz-.33*impact
    const fall=clamp(-speed.y*.165),rise=clamp(speed.y*.19)
    const jostle=.065*run*sin(wave*2-.41)+.057*gust+.41*fall-.39*rise
    waist.rotation.z+=hipRoll(lateral*.149,dt,reset)*free
    waist.rotation.y+=hipTwist(.171*swipe-.115*turn+.063*run*sin(wave+.21),dt,reset)*free
    waist.rotation.x+=hipTilt(.078*aft+.16*jostle,dt,reset)*free
    waist.position.y=.086+free*bounce(.052*jostle+.008*run*cos(wave*2)-.022*impact,dt,reset)
    inverse.copy(waist.quaternion).invert()
    for(let i=0;i<2;i++){
      const side=i?1:-1
      const thigh=belt.legs[i][0]
      knee.set(0,-.36,0).applyQuaternion(thigh.quaternion).applyQuaternion(inverse)
      slope[i]=Math.atan2(knee.z,max(.03,-knee.y))
      relative.copy(thigh.quaternion).invert()
      knees[i].center.subVectors(waist.position,thigh.position).applyQuaternion(relative)
      knees[i].tilt.multiplyQuaternions(relative,waist.quaternion)
      const pulse=side*run*sin(wave-.34)
      const m=cloth[i]
      const flutter=sin(time*(4.1+i*.61)+1.9*i)+.54*cos(time*7.3+i)
      const billow=m.flutter(.009*wx+.013*flutter-.035*swipe+.032*turn-.005*lateralSpeed,dt,reset)
      const travel=m.trail(.009*wz-.022*run-.005*forwardSpeed+.039*pulse-.034*drive-.041*hang,dt,reset)
      panels[i].set(billow*free,travel*free,free*strength,time*5.4+side)
    }
    const calm=clamp((.46-strength)/.32)
    for(const [i,{anchor,link,s,len}] of belt.cords.entries()){
      const m=cords[i],phase=time*(3.33+.33*i)+i*1.76
      const flutter=sin(phase)+.35*cos(phase*2.48)
      // The two plaits fan out under the knot. Keep the breeze on the
      // lighter ends proportional to the load so they hang apart at rest.
      const swing=(.612+.047*s)*lateral+.59*(.036+.113*strength-.024*calm)*flutter+s*(.025+.021*calm)
      const x=m.swing(range(swing,-1.21,1.21),dt,reset)
      const lift=range(-.02-aft+(.047+.055*strength)*flutter+.43*fall-.22*rise,0,1.24)
      // Project each swinging braid onto its nearest leg. Once it swings
      // past the centre of the sash the other knee can also intercept it.
      const nearest=s>0?1:0
      const crossing=clamp(.51-4.1*x*s)
      const current=max(0,slope[nearest],slope[1-nearest]*crossing)
      const clear=max(0,current+(.128-.183*cos(current))/(len+.094))
      const z=max(clear-.04,m.lift(max(clear,lift),dt,reset))
      const flexX=m.tipX(x+(.114-.086*calm)*flutter,dt,reset)-x
      const flexZ=m.tipZ(z+.094*cos(phase),dt,reset)-z
      anchor.rotation.set(-z*free,(.23*x+.046*s)*free,x*free,'ZXY')
      link.rotation.set(-range(.92*flexZ,-.77,.77)*free,0,range(flexX,-.71,.71)*free,'ZXY')
      // A delayed tip can fold back through the cloth on a hard stop.
      // Project its end out of both tapered trouser volumes, distributing
      // the adjustment between the anchor and the looser lower segment.
      end.set(.003*s,-len*.43-.096,.018)
        .applyQuaternion(link.quaternion).add(link.position)
        .applyQuaternion(anchor.quaternion).add(anchor.position)
      let correction=0
      for(let j=0;j<2;j++){
        sample.copy(end).applyQuaternion(knees[j].tilt).add(knees[j].center)
        const h=-sample.y
        if(h<.025||h>.61)continue
        const side=j?1:-1
        const u=(sample.x-side*(.007+.047*h))/(.113+.103*h)
        const width=1-u*u
        if(width<=0)continue
        const depth=(.116+.091*h)*Math.sqrt(width)
        const inset=depth-(sample.z+.007)
        correction=max(correction,inset*clamp(width*3.3)*clamp((h-.025)*6))
      }
      if(correction>0){
        const shift=free*min(.71,correction/(len+.09))
        anchor.rotation.x-=.65*shift
        link.rotation.x-=.73*shift
      }
    }
    belt.mount.rotation.set(
      sheathX(.123*run*sin(wave-.41)+.095*drive+.108*hang-.076*impact,dt,reset)-.44*tuck,
      sheathY(-.183+.088*lateral-.071*turn,dt,reset),.053*cos(wave)*run)
  }
}


// Ragged edges and lengthwise tears have tapered tips. A mipmapped
// cutout avoids large missing squares when the fabric is pulled taut.
const damage=[]
function frayMask(k){
  if(damage[k])return damage[k]
  const width=96,height=512,alpha=new Uint8Array(width*height*4)
  const tears=k?[[.22,.52,.017,.04],[.28,.61,.038,.023],[.74,.75,.057,.096],
    [.4,.79,.024,.056],[.24,.94,.067,.114],[.55,.99,.042,.11]]:
    [[.71,.42,.025,.037],[.57,.63,.047,.069],[.18,.73,.049,.064],
      [.8,.88,.037,.047],[.35,.99,.072,.125],[.68,.98,.043,.084]]
  for(let i=0;i<height;i++){
    const t=i/(height-1),wear=clamp((t-.28)*1.4)
    const nick=clamp((sin(48*t+k)+.54*cos(15*t+3*k)-.63)*1.89)
    const edge=.016+.057*wear+.017*sin(74*t+.6*k)+.025*sin(15*t+k)+.16*nick
    for(let j=0;j<width;j++){
      const u=j/(width-1)
      const fiber=sin(j*47.3+i*1.4)*sin(i*11.7+j*.6)
      const waviness=.012*sin(93*t+5*u)+.017*sin(52*t+8*u)+.013*fiber
      const x=u+waviness*wear
      let torn=min(x,1-x)<edge*wear
      const split=t-(k?.73:.686)
      if(split>0){
        const seam=k?.32:.686
        const gap=(.008+.13*split)*(1+.27*fiber)
        if(Math.abs(x-seam-.045*sin(12*split))<gap)torn=true
      }
      for(const [a,b,w,h] of tears){
        const v=(t-b)/h
        if(Math.abs(v)>1)continue
        if(Math.abs(x-a-v*.024)<w*(1-v*v)*(1+.42*fiber))torn=true
      }
      alpha[(i*width+j)*4+1]=torn?0:255
    }
  }
  const map=new THREE.DataTexture(alpha,width,height)
  map.generateMipmaps=true
  map.minFilter=THREE.LinearMipMapLinearFilter
  map.magFilter=THREE.LinearFilter
  map.needsUpdate=true
  damage[k]=map
  return map
}

export function streamer(chest,w,k){
  const cols=10,rows=46,length=k?.816:1.011
  const vertices=[],colors=[],faces=[],uv=[]
  const line=[],history=[],aim=[]
  for(let i=0;i<=rows;i++){
    line.push(V());history.push(V());aim.push(V())
    const t=i/rows
    for(let j=0;j<=cols;j++){
      const x=j/cols,u=x-.5
      const fringe=clamp((t-.74)/.26)
      const fray=fringe*(.037*cos(3.19*j+k)+.06*Math.abs(u)+.074*sin(5.18*j+1.77*k))
      vertices.push([u+(j===cols||!j?.081*(w.random()-.5):0),fray,w.random()])
      const selvedge=j===0||j===cols?.66:j===1||j===cols-1?1.26:1
      const wear=selvedge*(.83+.2*w.random()+.095*cos(13*u)+.042*sin(t*29))
      const color=new THREE.Color(k?0xc52a1d:0xd73523).multiplyScalar(wear)
      // Fade the warp to a lighter copper at snags, with dark rain-saturated
      // pleats near the join. The two ends came from the same worn scarf.
      color.multiplyScalar(.84+.1*t+.116*sin(16*u+t*10+k))
      if(t>.46&&Math.abs(u)>.36)color.lerp(new THREE.Color(0xb97346),.28*fringe)
      colors.push(color.r,color.g,color.b)
      uv.push(x,t)
      if(!i||!j)continue
      const a=i*(cols+1)+j
      faces.push(a,a-1,a-cols-1,a-cols-1,a-1,a-cols-2)
    }
  }
  const geo=new THREE.BufferGeometry()
  const pos=new THREE.Float32BufferAttribute(new Float32Array(vertices.length*3),3)
  pos.setUsage(THREE.DynamicDrawUsage)
  geo.setIndex(faces)
  geo.setAttribute('position',pos)
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  const mat=w.materials[2].clone()
  mat.side=THREE.DoubleSide
  mat.onBeforeCompile=scarfLight
  mat.roughness=.69
  mat.alphaMap=frayMask(k);mat.alphaTest=.45
  const mesh=new THREE.Mesh(geo,mat)
  mesh.name='Reed • frayed scarf'
  mesh.frustumCulled=false;mesh.receiveShadow=true
  chest.add(mesh)
  const matrix=new THREE.Matrix4(),inverse=matrix.clone()
  const knot=V(),trail=V(),out=V(),across=V(),vertical=V(),normal=V(),side=V(),up=V(0,1,0)
  const point=V(),prev=V(),drag=V(),delta=V(),rear=V(),goal=V(),momentum=V()
  const fold=V(),shoulder=V(),wakeAxis=V(),twistLag=spring(k?13.5:10.5,.53)
  let wave=0,previousStep=0,stretch=1
  return (time,run,twist,low,rig,dt,s,reset)=>{
    if(!reset&&dt===0)return
    const root=rig.parent
    root.updateMatrix()
    matrix.multiplyMatrices(root.matrix,rig.matrix).multiply(chest.matrix)
    inverse.copy(matrix).invert()
    knot.set(.022+.024*k,.371-.033*k,-.117).applyMatrix4(matrix)
    rear.set(0,.042,-1).transformDirection(matrix)
    // As the shoulders turn across the salute, keep the wake trailing the
    // hips so the two loose ends don't sweep across the visor or the grip.
    const settle=s.action==='win'?clamp(s.t/.46):0
    if(settle){
      wakeAxis.set(-sin(root.rotation.y),.162-.21*k,-cos(root.rotation.y)).normalize()
      rear.lerp(wakeAxis,.69*settle).normalize()
    }
    if(reset){
      wave=time*(k?6.9:5.8)
      prev.copy(knot);drag.set(0,0,0)
    }
    if(dt>0){
      delta.copy(prev).sub(knot).multiplyScalar(1/dt)
      if(s.x===undefined&&s.z===undefined)delta.addScaledVector(rear,run*5)
      drag.lerp(delta.clampLength(0,11),1-exp(-dt*11.7))
    }
    const wx=s.windX??1.5*cos(root.rotation.y)
    const wz=s.windZ??-1.5*sin(root.rotation.y)
    const current=min(4.9,Math.hypot(wx,wz))
    const gust=.27*sin(time*3.23+k)+.155*sin(time*6.1+2*k)+.13*cos(1.6*time)
    const rate=3.47+1.1*k+current*1.19+run*4.59+gust
    const curl=range(twist-twistLag(twist,dt,reset),-1.06,1.06)
    const pressure=clamp(.22*current+.5*run+.077*drag.length())
    const age=s.clashAge??Infinity
    const recoil=s.catching||age<=.03?1:clamp(1-(age-.03)/.21)
    // At rest the tails spill down one shoulder blade. Under
    // load the wind and the motion of the anchor carry them clear.
    const slack=1-clamp(pressure*3.1)
    // The small folds take up length when the wind drops. Keep the
    // shoulder bend low until the cloth is pulled clear of the back.
    const relaxed=slack*slack*(3-2*slack)
    const extension=1-.132*relaxed
    const down=-1.26-1.17*k+.19*drag.y+.67*run+gust+.142*pressure-1.01*slack
    trail.set(wx*.93+drag.x*.24,down,wz*.83+drag.z*.26).addScaledVector(rear,.65+.12*k-.37*slack)
    if(trail.lengthSq()<.001)trail.copy(rear)
    trail.normalize()
    // Direct a following wind around the shoulder, even during a reversal.
    const wake=clamp(-rear.dot(trail)*1.47)*(1-clamp(low))
    shoulder.set(cos(root.rotation.y),0,-sin(root.rotation.y))
    trail.addScaledVector(rear,wake*(.53+.22*k-rear.dot(trail)))
      .addScaledVector(shoulder,(k?.137:.315)*slack)
      .addScaledVector(shoulder,wake*(1.02-.37*k)).normalize()
    if(settle)trail.lerp(wakeAxis,.73*settle).normalize()
    side.set(trail.z,0,-trail.x)
    if(side.lengthSq()<.001)side.copy(shoulder)
    side.normalize()

    // Each centreline stores world-space momentum. A moving target gives
    // the cloth bending stiffness at the knot and a softer, lagging tip.
    // Substeps keep the mass and gust response consistent across displays.
    const steps=max(1,Math.ceil(dt*120-1e-6)),h=dt/steps
    const unfold=reset?1:1-exp(-16*h)
    for(let step=1;step<=steps;step++){
      wave+=h*rate
      // Ease the effective seam length through abrupt starts and stops.
      stretch+=(extension-stretch)*unfold
      const link=length*stretch/rows
      line[0].lerpVectors(prev,knot,step/steps)
      aim[0].copy(line[0])
      for(let i=1;i<=rows;i++){
        const t=i/rows,a=t*(8.02+1.67*k)-wave+1.91*k
        const amp=(.23+.63*t+.097*sin(2.32*time+.68*k))*(.54+.64*pressure-.18*slack)
        goal.copy(rear).lerp(trail,clamp(.12+3.9*t+.25*relaxed))
        goal.addScaledVector(side,amp*(.67*sin(a+.52)+.32*sin(1.87*a+.78*k))+.57*curl*(1-t))
        goal.addScaledVector(rear,(.27+.71*t)*recoil)
        goal.y+=amp*(.87*sin(a)+.26*sin(a*2.16))+.29-.28*t-.18*k+.44*recoil*(1-t)
        if(goal.lengthSq()<.001)goal.copy(rear)
        aim[i].copy(aim[i-1]).addScaledVector(goal.normalize(),link)
        if(reset){
          line[i].copy(aim[i])
          history[i].copy(aim[i])
        }else{
          const omega=29-17*t+4*pressure+1.3*k
          // Hit stop changes the duration of the last substep. Rescale
          // momentum before advancing to avoid launching the loose ends.
          const velocityScale=previousStep>0?h/previousStep:1
          momentum.subVectors(line[i],history[i]).multiplyScalar(exp(-1.54*omega*h)*velocityScale)
          if(momentum.lengthSq()>h*h*169)momentum.setLength(h*13)
          history[i].copy(line[i])
          line[i].add(momentum).lerp(aim[i],omega*omega*h*h)
        }
      }
      previousStep=h
      // Relax bends, then enforce the seam length from root to tip. Slide
      // across the back of the coat when the wind moves behind the runner.
      for(let i=1;i<rows;i++){
        point.addVectors(line[i-1],line[i+1]).multiplyScalar(.5)
        line[i].lerp(point,.42)
      }
      for(let i=1;i<=rows;i++){
        if(i>1&&low<.7){
          point.copy(line[i]).applyMatrix4(inverse)
          const radius=1-(point.x/.237)**2-((point.y-.212)/.338)**2
          const boundary=-.151*Math.sqrt(max(0,radius))
          if(radius>0&&point.z>boundary&&point.z<.2){
            point.z=boundary
            line[i].copy(point).applyMatrix4(matrix)
          }
        }
        delta.subVectors(line[i],line[i-1])
        if(delta.lengthSq()<1e-9)delta.subVectors(aim[i],aim[i-1])
        line[i].copy(line[i-1]).addScaledVector(delta.normalize(),link)
        const floor=s.groundHeight&&line[i].y<root.position.y+.24?
          s.groundHeight(line[i].x,line[i].z):0
        line[i].y=max(floor+.023,line[i].y)
      }
    }
    prev.copy(knot)
    for(let i=0;i<=rows;i++){
      const t=i/rows,a=t*9.21-wave+1.22*k
      out.copy(line[min(rows,i+1)]).sub(line[max(0,i-1)])
      if(out.lengthSq()<.00001)out.copy(trail)
      out.normalize()
      // Transport the width through steep turns. Starting every row at
      // world up would flip the ribbon at a vertical bend.
      normal.crossVectors(out,up)
      if(!i)fold.copy(normal.lengthSq()<.03?side:normal)
      fold.addScaledVector(out,-fold.dot(out))
      if(normal.dot(fold)<0)normal.negate()
      normal.lerp(fold,.91).normalize()
      fold.copy(normal)
      vertical.crossVectors(normal,out).normalize()
      const flutter=.24*t*sin(2.03*a+.89*k)+.245*sin(5.54*t+.27*wave+k)
      const twistAngle=.18+.71*sin(a+.41)+.48*k+.99*t*sin(a*.59+1.1*k)+curl*(1-t)+flutter
      across.copy(vertical).multiplyScalar(cos(twistAngle)).addScaledVector(normal,sin(twistAngle))
      normal.crossVectors(out,across)
      const hem=clamp((t-.64)/.36)
      const breadth=k?.095-.028*t-.016*hem:.136-.026*t-.037*hem
      const width=breadth*(1+.108*sin(14*t+k)+.06*cos(33*t+2*k))*(.37+.63*clamp(t*8))
      for(let j=0;j<=cols;j++){
        const index=i*(cols+1)+j
        const [u,fray,r]=vertices[index]
        point.copy(line[i]).addScaledVector(across,u*width).addScaledVector(out,-fray*stretch)
        const crease=.007*sin(10*u+7*t+1.21*sin(a))+.005*cos(20*u-1.39*a)+.003*r
        const crinkle=u*t*(.014*sin(3.61*a+13*u)+.012*sin(27*u+a))
        point.addScaledVector(normal,crease*(1.-.48*hem)+crinkle)
        const floor=s.groundHeight&&point.y<root.position.y+.24?
          s.groundHeight(point.x,point.z):0
        point.y=max(floor+.008+.004*r,point.y)
        point.applyMatrix4(inverse)
        pos.setXYZ(index,point.x,point.y,point.z)
      }
    }
    pos.needsUpdate=true
    geo.computeVertexNormals()
  }
}
