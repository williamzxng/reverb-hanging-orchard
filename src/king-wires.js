import * as T from 'three'
import { shellRim } from './king-shell.js'
import { groundGLSL } from './grade.js'
import {cablePicking} from './cable-picking.js'

// Uniform distance samples on a deep hanging loop leave almost no geometry
// around the tight bend at the bottom. Sample by angle along the return.
class ReturnHose extends T.Curve {
  constructor(start,end,drop,bow,skew){
    super()
    this.start=start;this.end=end;this.drop=drop;this.bow=bow;this.skew=skew
  }
  getPoint(t,out=new T.Vector3()){
    const theta=Math.PI*t,s=Math.sin(theta),c=Math.cos(theta)
    const u=.5-.5*c/Math.sqrt(1-.55*s*s)
    out.lerpVectors(this.start,this.end,u)
    out.x+=s*this.skew
    out.y-=s*this.drop
    out.z+=s*(this.bow+.031*c)
    return out
  }
  getPointAt(t,out){return this.getPoint(t,out)}
  getTangentAt(t,out){return this.getTangent(t,out)}
}

// Frayed outer returns hang outside the shoulder seal. Weld both ends of
// intact loops, pin one end of a broken strand and let its tip trail a swing.
export function frays(shell,random,shoulders){
  const p=[],n=[],tint=[],weights=[],mounts=[],tris=[]
  const vec=(...a)=>new T.Vector3(...a)
  const brown=0x554436,tan=0x826745,black=0x2c2a25,wire=0x42382b
  function strand(curve,width,col,steps,loops=false,cuff=0,branch=null,anchor=null){
    const radial=loops?8:branch?4:width>.008?6:5
    const tube=new T.TubeGeometry(curve,steps,width,radial,false)
    const xyz=tube.attributes.position,norm=tube.attributes.normal,base=p.length/3
    const phase=branch?.phase??random()*6.2831
    const copper=new T.Color(0xae7748), insulation=new T.Color(col)
    const centre=vec(),pos=vec(),normal=vec(),c=new T.Color()
    for(let i=0;i<xyz.count;i++){
      const ring=Math.floor(i/(radial+1)), t=ring/steps
      const free=loops?Math.sin(t*Math.PI):branch?(branch.start+t*branch.length)**2:t*t
      const d=cuff?Math.abs(cuff-ring):Infinity
      const swage=d===0?1:d===1?.65:0
      pos.fromBufferAttribute(xyz,i);normal.fromBufferAttribute(norm,i)
      // Raised brass bands wrap the circumference on a few of the thicker
      // service lines. The broken ends taper to exposed copper filaments.
      if(loops){
        curve.getPointAt(t,centre)
        pos.lerp(centre,-.41*swage)
      }else pos.addScaledVector(normal,-.675*width*t)
      c.copy(insulation).lerp(copper,loops?swage:branch?0:t>.903?.72:0).multiplyScalar(.79+random()*.36)
      p.push(pos.x,pos.y,pos.z)
      n.push(normal.x,normal.y,normal.z)
      tint.push(c.r,c.g,c.b);weights.push(free,phase,loops?curve.drop:branch?.drop??.69)
      if(anchor)mounts.push(anchor.x,anchor.y,anchor.z,Math.sign(anchor.x))
      else mounts.push(0,0,0,0)
    }
    for(const j of tube.index.array)tris.push(base+j)
    tube.dispose()
  }
  for(const sign of [-1,1]){
    for(let i=0;i<(sign===1?6:4);i++){
      const s=random(),z=(random()+.34)*.34
      const start=shellRim(sign,39,6*z).lerp(shellRim(sign,37,6*z),s)
      const drop=(.122+(i===0?.397:.401*random()**2.1))*(sign===1?1:.59)
      const kink=random()*6.28
      const points=[start]
      for(let k=1;k<7;k++){
        const t=k/6,noise=random()-.5
        points.push(vec(start.x+sign*(Math.min(1,2.6*t)*.09+t*.044+.047*noise+.043*Math.sin(kink+6*t)),
          start.y-t*(.12+drop),start.z+t*.13+.038*noise+.04*Math.sin(kink-8*t)))
      }
      strand(new T.CatmullRomCurve3(points),i<2?.009:.004+random()*.003,[brown,tan,black,wire][i%4],14,false,0,null,start)
    }
  }
  // Fine rootlets with split ends catch in the wet seams. Interpolate the
  // same phase and weight at the fork so even a wide swing never detaches it.
  function rootlet(start,drop,bias,width,col,moving=false){
    const phase=random()*6.2831,points=[start]
    for(let i=1;i<=8;i++){
      const t=i/8
      points.push(vec(start.x+t*bias+.022*sinus(t)+.042*(random()-.5),
        start.y-t*drop,start.z+.045*Math.sin(phase+9*t)+.055*(random()-.5)))
    }
    function sinus(t){return Math.sin(phase+13*t)}
    const trunk=new T.CatmullRomCurve3(points)
    const anchor=moving?start:null
    strand(trunk,width,col,12,false,0,{phase,start:0,length:1,drop},anchor)
    for(let j=0;j<2;j++){
      const begin=(j?6:2)+(random()>.5?1:0)
      const t=begin/12,p=trunk.getPointAt(t),side=(j===0?-1:1)*Math.sign(bias)
      const dt=.123+.273*random(),dx=.061+.074*random()
      const branch=[p]
      for(let n=1;n<5;n++){
        const f=n/4
        branch.push(vec(p.x+side*dx*Math.sqrt(f)+.041*(random()-.5),
          p.y-drop*f*dt,p.z+.044*(random()-.5)+side*.048*f))
      }
      strand(new T.CatmullRomCurve3(branch),width*.62,col,5,false,0,
        {phase,start:t,length:dt,drop},anchor)
    }
  }
  const plant=[0x413529,0x4f4b29,0x594226,0x797045,0x2b2a1b]
  for(let i=0;i<25;i++){
    const x=i<12?.493+random()*.091:i<19?1.124+random()*.154:-1.209+random()*.178
    const z=i<12?.671+random()*.043:-.309+random()*.64
    const depth=i===0?.87:i===12?.615:.133+(x<0?.223:.432)*random()**1.6
    const start=i<12?vec(x,.052,z):shellRim(Math.sign(x),33+i%6,i%2?0:6)
    rootlet(start,depth,(x<0?-1:1)*(.011+random()*.142),
      .0042+.0041*random(),plant[i%5],i>=12)
  }
  // The short front returns sit inside two heavier loops. Their unequal
  // lengths and exposed ferrules keep the gaps between them legible.
  for(const [x0,x1,depth,drop,bow,skew,width,col,cuff] of [
    [-.597,-.385,.361,.693,.094,.027,.0085,black,7],
    [-.546,-.392,.376,.432,.031,.028,.006,brown,0],
    [-.588,-.325,.391,.288,.076,-.029,.012,black,21],
    [.317,.582,.389,.362,.114,.011,.011,black,8]
  ]){
    const a=vec(x0,-.036,depth),b=vec(x1,-.023,depth+.031)
    strand(new ReturnHose(a,b,drop,bow,skew),width,col,28,true,cuff)
  }
  // From the manifold below the eye to the fixed race under each
  // shoulder. All loops share one vertex batch and swing independently.
  for(const [inner,outer,drop,bow,skew,width,cuff,col] of [
    [-.338,-.706,.534,.188,-.078,.016,21,0x211e1a],
    [-.394,-.646,.496,.097,-.109,.009,5,0x6c4630],
    [-.492,-.724,.316,.025,-.114,.012,0,black],
    [.339,.725,.459,.127,.102,.014,9,black],
    [.492,.672,.566,.214,.068,.011,17,0x211f21],
    [.579,.731,.28,-.002,.123,.012,6,0x4a3931]
  ]){
    const a=vec(inner,-.145,.376),b=vec(outer,-.232,.156)
    strand(new ReturnHose(a,b,drop,bow,skew),width,col,28,true,cuff)
  }
  for(const d of [-1,1]){
    const a=vec(d*.237,-.093,-.369),b=vec(d*.683,-.207,-.141)
    strand(new ReturnHose(a,b,d>0?.56:.411,-.154,d*.066),.012,black,24,true,d>0?17:0)
  }
  // A wet clump caught in the return lip of the shell. The longest strand
  // breaks the straight line between the rear hatch and the forearm.
  for(const [side,lengths] of [
    [1,[.217,.432,.255,.607,.323,1.019,.543,.215,.398,.271,.463,.14,.264,.18,.101,.143]],
    [-1,[.17,.21,.12,.39,.18,.31,.248,.504,.209,.183,.147,.117]]
  ]){
    for(const [j,drop] of lengths.entries()){
      const start=shellRim(side,21+j)
      start.z+=.009
      rootlet(start,drop,side*(.014+.099*random()),
        .0042+.0049*random(),plant[Math.floor(random()*plant.length)],true)
    }
  }
  const geo=new T.BufferGeometry()
  for(const [name,b,d] of [['position',p,3],['normal',n,3],['color',tint,3],['slack',weights,3],['mooring',mounts,4]]){
    geo.setAttribute(name,new T.Float32BufferAttribute(b,d))
  }
  geo.setIndex(tris)
  const material=new T.MeshStandardMaterial({roughness:.419,metalness:.39,vertexColors:true})
  const uniforms={loose:{value:vec()},moment:{value:0},coil:{value:0},
    leftPlate:{value:new T.Matrix4()},rightPlate:{value:new T.Matrix4()},onDeck:{value:0}}
  material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.vertexShader=groundGLSL+'attribute vec3 slack; attribute vec4 mooring; uniform mat4 leftPlate,rightPlate; uniform vec3 loose;uniform float moment,coil,onDeck;\n'+s.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        // A root follows the moving guard. The trailing length hangs down
        // even when that guard rolls through the top of an overhead swing.
        if(abs(mooring.w)>.5){
          mat4 plate=mooring.w>0.?leftPlate:rightPlate;
          transformed+=(plate*vec4(mooring.xyz,1.)).xyz-mooring.xyz;
        }
        float freeEnd=slack.x;
        float breathing=sin(moment*3.1+slack.y-freeEnd*2.7);
        float slackness=.85+.15*cos(slack.y);
        float span=freeEnd*slack.z;
        vec2 offset=(loose.xz+vec2(.049*breathing,
          .042*cos(moment*3.65+slack.y-freeEnd*1.95)+coil*position.x))*slackness;
        // A swinging return gains height as it moves out from the shell.
        float vertical=inversesqrt(1.+dot(offset,offset));
        transformed.xz+=span*offset*vertical;
        transformed.y+=span*(1.-vertical+loose.y+.015*breathing);
        // Broken strands can brush the flooded floor on collapse. Transform
        // the support plane back into shell space, including actor scale.
        vec3 floorNormal=vec3(modelMatrix[0].y,modelMatrix[1].y,modelMatrix[2].y);
        vec3 world=(modelMatrix*vec4(transformed,1.)).xyz;
        float height=world.y-onDeck*groundHeight(world.xz);
        transformed+=floorNormal*max(0.,.01-height)/dot(floorNormal,floorNormal);
      `)
  }
  const mesh=new T.Mesh(geo,material)
  mesh.name='Torn shoulder returns';mesh.receiveShadow=true
  // These vertices are posed entirely in the GPU. Their undeformed
  // coordinates are not a solid surface for the CPU contact solver.
  mesh.userData.deformed=true
  const invalidate=cablePicking(mesh,uniforms)
  geo.computeBoundingSphere()
  geo.boundingSphere.radius+=1.21
  shell.add(mesh)
  return (time,lag,wind,flight,wz,yaw,impact,state)=>{
    invalidate()
    uniforms.onDeck.value=state.groundHeight?1:0
    for(let i=0;i<2;i++){
      const plate=shoulders[i],skin=plate.children[0]
      plate.updateMatrix()
      skin.updateMatrix()
      const uniform=i===0?uniforms.leftPlate:uniforms.rightPlate
      uniform.value.multiplyMatrices(plate.matrix,skin.matrix)
    }
    uniforms.moment.value=time
    uniforms.coil.value=.29*(lag.y+.59*yaw)
    uniforms.loose.value.set(.68*lag.z+.15*lag.y+wind*.032,.237*flight-.057*impact,
      lag.x*.58+.046*wz-.26*flight)
  }
}
