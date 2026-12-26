import * as T from 'three'
import {carriageBase} from './orchard-sites.js'

// The fallen car is built in its own (length, height, width) coordinates,
// then baked into the same batches as the station and the hanging creepers.
export function carriage({beam,layer,solid,ivy,moss,grain,colour,r,random,choose,V,lift=0}){
  const axis=V(-.651,.256,.71).normalize()
  const outward=V(axis.z,0,-axis.x).normalize()
  const up=axis.clone().cross(outward).normalize().applyAxisAngle(axis,-.095)
  outward.applyAxisAngle(axis,-.095)
  // The wreck hangs beyond the first bay. Carry the entire torn line,
  // its creepers, glazing and bogies with it, including the slope break.
  const scale=1.135
  const at=(s,y,w)=>V().copy(carriageBase).addScaledVector(axis,s*scale).addScaledVector(up,y*scale).addScaledVector(outward,w*scale)
  const paint=solid({metalness:.31,roughness:.68,bumpMap:grain,bumpScale:.042,side:T.DoubleSide})
  paint.onBeforeCompile=shader=>{
    shader.uniforms.rustGrain={value:grain}
    shader.uniforms.railwayUp={value:up}
    shader.uniforms.trackHeading={value:axis}
    shader.uniforms.carriageBase={value:carriageBase}
    shader.uniforms.carriageHeight={value:lift}
    shader.vertexShader='varying vec3 metalPos;uniform float carriageHeight;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nmetalPos=position;metalPos.y-=carriageHeight;')
    shader.fragmentShader='varying vec3 metalPos;uniform vec3 railwayUp,trackHeading,carriageBase;uniform sampler2D rustGrain;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 local=metalPos-carriageBase;
        float height=dot(local,railwayUp);
        // Include the transverse dimension on end plates and crossmembers.
        float width=dot(local,cross(railwayUp,trackHeading));
        vec2 metalUV=vec2(dot(local,trackHeading)+.73*width,height+.31*width)*.67;
        vec4 patina=texture2D(rustGrain,metalUV);
        vec4 stain=texture2D(rustGrain,vec2(metalUV.x*1.6,metalPos.y*.125));
        float pits=smoothstep(.54,.68,dot(patina,vec4(.35,.19,.21,.25)));
        float dirt=.53+.63*patina.r+.34*patina.a-.36*smoothstep(.54,.64,stain.g);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.089,.036,.012),pits*.91)*dirt;
        float flake=smoothstep(.66,.81,dot(stain,vec4(.18,.2,.39,.23)));
        diffuseColor.rgb+=vec3(.22,.14,.068)*flake;
        float oxide=smoothstep(.49,.72,.59*stain.g+.41*patina.b);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.092,.031,.009),oxide*.47);
        float ledge=smoothstep(.29,.63,-height)*(1.-smoothstep(1.,1.3,-height));
        float growth=smoothstep(.48,.7,dot(stain,vec4(.38,.31,.23,.08)));
        float pocks=smoothstep(.47,.7,dot(patina,vec4(.26,.23,.4,.11)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.053,.06,.01)*(.35+patina.b),
          ledge*(.68*growth+.32*pocks));
      `)
  }
  const car=layer('Derelict line • carriage and running gear',paint)
  const glass=solid({roughness:.165,metalness:.37,envMapIntensity:1.22})
  glass.onBeforeCompile=s=>{
    s.uniforms.stainMap={value:grain}
    s.fragmentShader='uniform sampler2D stainMap;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec3 ray=normalize(vViewPosition);
      float slope=abs(dot(ray,normal));
      float sky=texture2D(stainMap,ray.xy*3.2).r;
      totalEmissiveRadiance+=vec3(.033,.054,.061)*smoothstep(.12,.85,sky)*(1.-slope*.67);
    `)
  }
  const pane=layer('Derelict line • tinted glass',glass,false)
  const dark=0x282722,iron=0x554837,rubber=0x1c1e1b,rust=0x754526,rim=0xa18154
  const ochre=()=>choose([0xd59e4e,0xe6b161,0xf2c26c,0xe8ac51,0xe0a953])
  function box(s,y,w,length,h,d,c,group=car){
    // Fixed local bases keep the frames square despite the cant of the car.
    const color=colour(c,r(.84,1.1))
    const corners=[]
    for(const i of [1,-1])for(const [j,k] of [[1,1],[-1,1],[-1,-1],[1,-1]])
      corners.push(at(s+i*length/2,y+j*h/2,w+k*d/2))
    for(const face of [[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])
      group.quad(...face.map((k,i)=>group.vertex(corners[k],color,i===0||i===3?0:1,i<2?0:1)))
  }
  const length=12
  box(6,-.91,0,length,.21,2.15,iron)
  box(6,-.66,0,length,.49,2.24,ochre())
  box(6,.038,0,length,.99,2.06,rubber)
  box(6,.711,0,length,.39,2.24,ochre())
  // Rolled steel roof and narrow raised seams over the window pillars.
  function roofStrip(s,width,rise,color){
    const c=colour(color)
    let prev
    for(let i=0;i<=10;i++){
      const angle=(i/10-.5)*Math.PI
      const w=Math.sin(angle)*(1.163+rise),y=.869+Math.cos(angle)*(.39+rise)
      const k=car.vertex(at(s-width/2,y,w),c,0,i*.1)
      car.vertex(at(s+width/2,y,w),c,1,i*.1)
      if(i)car.quad(prev,k,k+1,prev+1)
      prev=k
    }
  }
  box(6,1.011,0,length,.29,1.78,iron)
  roofStrip(6,length+.16,0,0x665e4b)
  for(let s=0;s<=12;s+=1)roofStrip(s,.049,.027,0x4c483c)
  box(6,-1.14,0,length+.29,.24,1.93,dark)
  for(const end of [0,length]){
    const cap=distance=>end+(end===0?-distance:distance)
    box(end,.015,0,.067,1.79,2.24,ochre())
    box(cap(.06),-.09,0,.081,1.65,.88,iron)
    for(const j of [-1,1]){
      box(cap(.078),.183,j*.714,.041,.636,.41,dark)
      box(cap(.093),-.544,j*.864,.127,.14,.14,rust)
      box(cap(.083),.64,j*.68,.035,.048,.55,rim)
      box(cap(.17),-1.081,j*.68,.34,.16,.22,dark)
    }
    box(cap(.118),.156,0,.061,.681,.66,rubber)
    box(cap(.139),.14,0,.035,.49,.54,0x26383a,pane)
    box(cap(.188),-1.152,0,.53,.15,.31,dark)
  }
  for(const j of [-1,1]){
    box(6,-.96,1.107*j,length+.08,.089,.14,iron)
    box(6,.897,1.127*j,length+.09,.069,.093,rim)
    box(6,-.351,1.132*j,length,.068,.08,rust)
    box(6,-.437,1.137*j,length,.052,.055,0xeee1be)
    box(6,.824,1.142*j,length,.023,.054,0xf3da97)
    box(6,.674,1.147*j,length,.033,.054,0x472f18)
    box(6,-.791,1.132*j,length,.095,.067,0x845225)
    box(6,-1.123,1.04*j,length+.04,.143,.113,iron)
    for(let index=0;index<12;index++){
      const s=index+.5
      if(index===2||index===3||index===9||index===10){
        box(s,-.075,j*1.128,.99,1.76,.06,dark)
        box(s,-.089,j*1.171,.918,1.71,.05,ochre())
        box(s,.12,j*1.21,.672,.843,.05,iron)
        box(s,.105,j*1.253,.584,.759,.05,rubber)
        box(s,.104,j*1.287,.491,.68,.036,0x20302c,pane)
        box(s,.298,j*1.312,.521,.022,.033,0x936636)
        box(s-.201,.108,j*1.318,.018,.69,.018,rim)
        box(s,-.676,j*1.211,.756,.037,.041,rim)
        box(s,-.412,j*1.211,.041,.19,.052,iron)
      }else{
        box(s-.438,.086,j*1.1,.207,.981,.108,ochre())
        box(s-.331,.093,j*1.121,.05,.943,.07,iron)
        box(s+.433,.093,j*1.121,.05,.943,.07,iron)
        box(s+.055,.57,j*1.121,.82,.052,.063,iron)
        box(s+.055,-.36,j*1.121,.82,.059,.063,iron)
        box(s+.055,.313,j*1.141,.82,.031,.06,0x947654)
        box(s+.387,.094,j*1.137,.022,.882,.035,rim)
        box(s+.055,.58,j*1.166,.88,.034,.125,rim)
        box(s+.054,-.334,j*1.15,.876,.038,.101,iron)
        box(s+.054,-.287,j*1.076,.756,.034,.053,iron)
        if(index===0||index===5||index===8){
          for(let k=0;k<6;k++)box(s-.241+.097*k,-.63,j*1.145,.041,.181,.056,rust)
        }
        if(random()>.21)box(s+.055,.085,j*1.081,.754,.828,.055,choose([0x35403c,0x253331,0x292821]),pane)
      }
      box(s-.434,-.66,j*1.14,.034,.43,.035,rust)
      for(const height of [-.767,-.486,.65,.827])
        box(s-.423,height,j*1.178,.039,.037,.054,rim)
      box(s,-1.11,j*1.123,.19,.049,.061,rust)
    }
    for(const s of [1.52,10.48]){
      box(s,-1.285,j*.695,2.18,.33,.5,dark)
      for(const offset of [-.72,.72]){
        const mid=s+offset
        for(let i=0;i<13;i++){
          const a=2*Math.PI*i/13
          const b=2*Math.PI*(i+1)/13
          beam(car,at(mid+Math.cos(a)*.234,-1.35+.234*Math.sin(a),j*.82),
            at(mid+Math.cos(b)*.234,-1.35+.234*Math.sin(b),j*.82),.109,.154,colour(iron))
        }
        box(mid,-1.356,j*.86,.349,.423,.218,rubber)
        box(mid,-1.359,j*.99,.193,.164,.107,rust)
      }
    }
    for(let i=0;i<6;i++)box(3.1+i*.93,-1.312,.496*j,.87,r(.28,.49),.79,choose([dark,rubber,iron]))
  }
  for(const s of [1.94,7.46,9.1]){
    box(s,1.27,0,.95,.21,.64,iron)
    for(let i=0;i<7;i++)box(s-.32+i*.103,1.36,0,.056,.091,.59,dark)
  }
  function wire(from,to,sag,thickness){
    let prev=from
    const c=colour(choose([iron,rubber,rust]))
    const steps=sag>1.1?12:9
    for(let i=1;i<=steps;i++){
      const t=i/steps,p=from.clone().lerp(to,t)
      p.y-=sag*4*t*(1-t)
      beam(car,prev,p,thickness,thickness,c)
      prev=p
    }
  }
  // A torn-away viaduct supports the rear bogie. The approach only shows
  // its near end, but the full span comes into view when circling the King.
  function track(s,y,w){
    const p=at(s,y,w)
    if(s>13)p.y-=(s-13)*axis.y*scale
    return p
  }
  for(const side of [-1,1]){
    const rail=(s,y)=>track(s,y,.83*side)
    for(const [start,end] of [[4.9+side*.6,13],[13,68]]){
      const torn=start<13?1:0
      beam(car,rail(start,-1.65),rail(end,-1.65),.15,.16,colour(iron))
      beam(car,rail(start+.55*torn,-2.04),rail(end,-2.04),.32,.54,colour(0x383e37))
      beam(car,rail(start+.69*torn,-2.87),rail(end,-2.87),.19,.125,colour(iron))
      beam(car,track(start+.8*torn,-2.25,side*1.26),track(end,-2.25,side*1.26),.084,.16,colour(rust))
    }
    for(let s=6;s<68;s+=s<32?1.15:2.1){
      const next=Math.min(68,s+(s<32?1.15:2.1))
      if(side===1)beam(car,track(s,-1.8,-1.36),track(s,-1.8,1.36),.23,.12,colour(0x4c3521))
      beam(car,rail(s,-2.14),rail(next,-2.85),.09,.09,colour(iron))
      if(s<27)beam(car,rail(s,-2.85),rail(s+1.15,-2.14),.069,.09,colour(iron))
    }
    for(let s=9;s<63;s+=13){
      const foot=rail(s,-2.2)
      beam(car,foot,V(foot.x,-46,foot.z),.4,.55,colour(0x353d3b))
      const heel=V(foot.x,foot.y-3.55,foot.z)
      beam(car,heel,rail(s+3.6,-2.13),.25,.25,colour(iron))
      beam(car,heel,rail(s-2.95,-2.13),.22,.22,colour(iron))
      const slab=V(foot.x,foot.y-6.21,foot.z)
      beam(car,slab,V(foot.x,-46,foot.z),.94,1.07,colour(0x555448))
      beam(car,slab,V(foot.x,foot.y-5.69,foot.z),1.13,1.24,colour(0x444635))
      if(side===1)beam(car,track(s,-2.35,-1.61),track(s,-2.35,1.61),.57,.56,colour(iron))
    }
  }
  for(let i=0;i<12;i++){
    const s=r(.12,5.1)
    const end=s+r(.76,3.71)
    wire(at(s,-1.091,r(.09,1.12)),at(end,-1.193,r(-.58,1.13)),r(.45,1.93),r(.014,.039))
    if(i%4===1){
      wire(at(s,-.96,1.16),at(s+.84,-.92,1.14),r(1.33,2.15),.026)
      ivy(at(s,-1.28,1.15),r(1.12,2.19),false,.47)
    }
  }
  // Contact wires terminate at real gantries. Their front ends have torn loose
  // and trail back down into the canted car's roof rack.
  const gantry=(s,u,y)=>track(s,-1.83,0).addScaledVector(outward,u).add(V(0,y,0))
  for(const s of [10.6,27,43.4]){
    beam(car,gantry(s,-1.91,-.076),gantry(s,1.91,-.076),.34,.23,colour(iron))
    for(const side of [-1,1]){
      const a=gantry(s,side*1.67,0),b=gantry(s,side*1.67,6.59)
      beam(car,a,b,.101,.14,colour(iron))
      beam(car,a,gantry(s,side*1.67,.46),.25,.26,colour(0x685444))
      beam(car,gantry(s,side*1.67,6.59),gantry(s,side*1.67,6.69),.224,.214,colour(rust))
      beam(car,gantry(s,side*.48,6.37),gantry(s,side*.48,6.58),.144,.14,colour(rubber))
      beam(car,gantry(s,side*1.67,5.43),gantry(s,side*.61,6.49),.076,.074,colour(iron))
      if(s<40)wire(gantry(s,side*.48,6.41),gantry(s+16.4,side*.48,6.41),.57,.026)
    }
    beam(car,gantry(s,-1.86,6.49),gantry(s,1.86,6.49),.16,.16,colour(iron))
  }
  for(const side of [-1,1])wire(at(5.44+side*1.26,1.24,side*.42),gantry(10.6,side*.48,6.41),.74,.026)
  for(let i=0;i<11;i++){
    const s=r(.32,7.44)
    const h=i%3===0?.924:-.984
    moss(at(s,h+.03,1.143),up,r(.21,.44),6)
    for(let j=0;j<4;j++)ivy(at(s+r(-.21,.21),h,1.17),r(.31,1.76),false,r(.74,1.14))
  }
  for(const knot of [.39,1.73,3.89,4.62]){
    const joint=at(knot,-.425,1.138)
    moss(joint,up,.24,8)
    for(let k=0;k<5;k++){
      const edge=at(knot+r(-.14,.14),-.45,1.21)
      ivy(edge,r(.71,2.35),false,r(.29,.66))
    }
    wire(joint,at(knot+.69,-.84,1.116),.88,.016)
  }

  // The front bogie overhangs the gorge. Two torn girders carry it back
  // to the first pier. Leave daylight between the pier and the dangling gear.
  const footing=track(9,-2.2,0)
  for(const side of [-1,1]){
    const line=(s,h)=>track(s,h,.84*side)
    const pivot=footing.clone().addScaledVector(outward,.83*side)
    const nose=.22+side*.164
    const heel=4.91+side*.6
    beam(car,line(nose,-1.65),line(heel,-1.65),.121,.107,colour(0x8f6946))
    beam(car,line(nose+.21,-1.91),line(heel+.69,-1.91),.185,.291,colour(0x513f32))
    beam(car,line(nose+.42,-2.06),line(heel+.66,-2.92),.153,.144,colour(iron))
    beam(car,pivot,line(heel+.47,-2.13),.181,.17,colour(iron))
    beam(car,pivot,line(heel+.68,-2.87),.143,.16,colour(0x53462f))
    beam(car,line(heel+.63,-1.94),line(heel+.63,-2.9),.139,.16,colour(0x3c3c32))
    for(let i=0;i<6;i++){
      const t=(i+.5)/6,s=nose+.37+t*(heel-nose-.04)
      beam(car,line(s,-1.98),line(s+.41,-2.11-.81*t),.061,.071,colour(rust))
      if(side>0)beam(car,track(s,-1.76,-1.19),track(s,-1.76,1.19),.153,.107,colour(0x473826))
    }
    ivy(line(1.53,-2.11),r(.63,1.57),false,.61)
    ivy(line(4.73,-2.06),r(1.03,2.6),false,.71)
  }
  // Seal both barrel ends, then seat the sash, handrails and connections on
  // the outer face. Keep detail generation after the seeded vine clusters.
  for(const end of [0,length]){
    const cap=distance=>end+(end===0?-distance:distance)
    const c=colour(0x65533d)
    const center=car.vertex(at(cap(.067),.858,0),c)
    for(let i=0;i<=10;i++){
      const a=(i/10-.5)*Math.PI
      const k=car.vertex(at(cap(.067),.869+Math.cos(a)*.39,Math.sin(a)*1.163),c)
      if(i)car.tri(center,k-1,k)
    }
    box(cap(.09),.852,0,.043,.068,2.25,iron)
    box(cap(.122),.67,0,.081,.191,.69,dark)
    box(cap(.164),.67,0,.022,.11,.53,0x806248)
    box(cap(.123),-.754,0,.068,.14,.755,rubber)
    box(cap(.168),-.899,0,.29,.082,.96,iron)
    for(const j of [-1,1]){
      box(cap(.105),.183,j*.714,.028,.54,.343,0x244147,pane)
      box(cap(.121),.271,j*.714,.03,.026,.37,rim)
      box(cap(.067),-.04,j*1.062,.084,1.67,.072,iron)
      box(cap(.083),-.283,j*.761,.063,.068,.59,rim)
      box(cap(.151),-.544,j*.864,.046,.089,.092,0x9a3820,pane)
      for(const y of [-.644,-.014])box(cap(.125),y,j*.541,.217,.05,.052,rim)
      box(cap(.224),-.322,j*.541,.052,.654,.05,iron)
      box(cap(.354),-1.081,j*.68,.056,.214,.312,iron)
      if(end===length)wire(at(cap(.117),-.867,j*.814),at(cap(.212),-1.126,j*.22),.381,.021)
    }
  }
}
