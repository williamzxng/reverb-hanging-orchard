import * as T from 'three'
import {groundHeight,groundGLSL} from './grade.js'
import {verge} from './orchard-verge.js'

const {sin,cos,PI,abs,min,max}=Math

// The ironwork is a family of centred transverse arches at five-metre bays.
// All of the purlins and column bases share the track's world-Z vanishing point.
export function station({V,layer,grain,ground,rubble,fallenLeaf,panes,colour,r,random,choose,reseed,
  width,rail,bend,ivy,moss,rock,tuft,fern,plume,spray,vines}){
  const metal=new T.MeshLambertMaterial({
    color:new T.Color(1.32,1.28,1.25),vertexColors:true,flatShading:true,side:T.DoubleSide
  })
  metal.onBeforeCompile=shader=>{
    shader.uniforms.rust={value:grain}
    shader.vertexShader=groundGLSL+'varying vec3 bayPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nbayPos=position;bayPos.y-=groundHeight(position.xz);')
    shader.fragmentShader='varying vec3 bayPos;uniform sampler2D rust;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 pos=vec2(bayPos.x+bayPos.z*.72,bayPos.y-bayPos.x*.32+bayPos.z*.58);
      vec4 pits=texture2D(rust,pos*.26);
      vec4 patina=texture2D(rust,vec2(pos.x*.54,bayPos.y*.095+bayPos.z*.047));
      float rot=smoothstep(.52,.72,dot(pits,vec4(.34,.21,.29,.16)));
      float stain=smoothstep(.55,.73,dot(patina,vec4(.14,.54,.32,0.)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.145,.046,.012),rot*.86);
      diffuseColor.rgb*=.56+pits.b*.54+pits.a*.39-stain*.53;
      float lichen=smoothstep(.50,.73,pits.r*.42+pits.g*.28+patina.g*.3);
      float damp=1.-smoothstep(.28,1.6,abs(bayPos.y+.11));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.052,.068,.018)*(.67+pits.a*.54),damp*lichen*.84);
    `)
  }
  const ribs=layer('Railheads • vaulted train shed',metal)
  const trestle=layer('Railheads • viaduct and parapets',metal,false)
  const rust=()=>colour(choose([0x574334,0x64503c,0x483c31,0x504236,0x594435]),r(.68,1.03))
  const lead=colour(0x38403b),bronze=colour(0x765638),stone=colour(0x515143),sleeper=colour(0x3e372c)
  const up=V(0,1,0)
  // Eight shared corners per section. Flat face normals preserve the hard
  // flanges of the beams without duplicating four vertices for every face.
  function member(group,a,b,w,h,c,close=true){
    // Longitudinal members must bear on every arch. A single straight
    // extrusion would cut across the grade and float above the near bays.
    if(abs(a.z-b.z)>stride+.1 && groundHeight(a.x,a.z)!==groundHeight(b.x,b.z)){
      for(let i=0;i<=bays;i++){
        const z=first-i*stride
        if(z<=min(a.z,b.z)+.05||z>=max(a.z,b.z)-.05)continue
        const seam=a.clone().lerp(b,(z-a.z)/(b.z-a.z))
        member(group,a,seam,w,h,c,close)
        member(group,seam,b,w,h,c,close)
        return
      }
    }
    const dir=b.clone().sub(a).normalize()
    const u=dir.clone().cross(abs(dir.y)>.99?V(1,0,0):up).normalize().multiplyScalar(w*.5)
    const v=dir.clone().cross(u).normalize().multiplyScalar(h*.5)
    let start
    for(const p of [a,b])for(const [i,j] of [[1,1],[-1,1],[-1,-1],[1,-1]]){
      const k=group.vertex(p.clone().addScaledVector(u,i).addScaledVector(v,j),c)
      start??=k
    }
    for(let j=0;j<4;j++){
      const k=(j+1)%4
      group.quad(start+j,start+k,start+k+4,start+j+4)
    }
    if(close){
      group.quad(start+3,start+2,start+1,start)
      group.quad(start+4,start+5,start+6,start+7)
    }
    if((max(a.y,b.y)<-.31&&max(w,h)<.36)||max(w,h)<.076)group.simplify(close?36:24)
  }
  const steel=(a,b,w,h,c=rust(),close=true)=>member(ribs,a,b,w,h,c,close)
  const deck=(a,b,w,h,c=lead,close=true)=>member(trestle,a,b,w,h,c,close)
  // Two full bays and the entire west aisle have collapsed. The remaining
  // roof steps back toward the city, leaving open air above both fighters.
  const first=-1.5,stride=5,bays=11,last=first-stride*bays
  const centre=1.27,half=11.42,span=centre+half,west=centre-half
  const rise=5.93,spring=6.62
  const arc=(i,z,dr=0)=>{
    const a=i*PI/20
    return V(centre-(half+dr)*cos(a),spring+(rise+dr)*sin(a),z)
  }
  const outer=(i,z,margin=0)=>arc(i,z,.54-.19*sin(PI*i/20)+margin)
  const limit=[17,16,16,15,8,0,0,0,0,0,0,0]
  function pier(x,z){
    const sign=Math.sign(x)
    const at=(y,u=0,v=0)=>V(x+sign*u,y,z+v)
    steel(at(-.43),at(spring+.04),.29,.26,lead)
    for(const v of [-.16,.16])steel(at(-.33,0,v),at(spring+.09,0,v),.094,.49,rust())
    for(const h of [.35,.52,3.74,spring-.27,spring-.043])steel(at(h),at(h+.105),.62,.69)
    steel(at(-.28),at(.56),.84,.82,stone)
    for(const dz of [-.14,.14]){
      const knots=[at(3.26,0,dz),at(4.61,-.16,dz),at(5.93,-.32,dz),
        at(7.38,-.72,dz),arc(sign>0?17:3,z+dz)]
      for(let i=0;i+1<knots.length;i++)steel(knots[i],knots[i+1],.101,.18,bronze,false)
    }
    for(const dir of [-1,1]){
      if((z===(x===west?first-5*stride:first)&&dir===1)||(z===last&&dir===-1))continue
      steel(at(spring-1.56),at(spring-.11,0,dir*1.46),.19,.16)
      steel(at(spring-.77),at(spring-.11,0,dir*1.75),.09,.097,lead)
    }
    deck(at(-46),at(-.2),1.17,1.09,stone)
    deck(at(-3.41),at(-.47,-3.26),.55,.47)
    deck(at(-.51,.8),V(sign*3.08,-.51,z===last?z+.78:z),.79,.64,stone)
    if(random()<.51){
      for(let j=0;j<3;j++)ivy(at(spring-.12,-.23,r(-.29,.29)),r(1.8,3.65),j===2,.91)
    }
  }
  for(let row=0;row<=bays;row++){
    const z=first-row*stride
    pier(span,z)
    if(!limit[row])pier(west,z)
    for(let i=limit[row];i<20;i++){
      const a=arc(i,z),b=arc(i+1,z),a1=outer(i,z),b1=outer(i+1,z)
      steel(a,b,.32,.202,rust())
      steel(a1,b1,.19,.11,lead)
      steel(a,a1,.096,.07,bronze,false)
      steel(i%2?b:a,i%2?a1:b1,.083,.051,rust(),false)
      // Glazing survives only in groups, supported even along torn edges.
      if(row>=bays||row<2)continue
      const far=z-stride,mid=z-stride*.5
      const glazed=sin(1.16*row+.84*i)+.68*cos(2.33*row-.67*i)
      if(glazed<.04||random()<.23)continue
      steel(outer(i,mid),outer(i+1,mid),.082,.049,lead,false)
      for(let k=0;k<2;k++){
        if(random()<.27)continue
        const p=k?mid:z,q=k?far:mid
        const hue=colour(choose([0xaabcb2,0x7e9c9c,0xbbc9bb,0x91a794]),r(.71,.96))
        const corners=[outer(i,p,.033),outer(i+1,p,.033),outer(i+1,q,.033),outer(i,q,.033)]
        const indices=corners.map(t=>panes.vertex(t,hue))
        if(random()>.51)panes.quad(...indices)
        else{
          const shard=corners[0].clone().lerp(corners[2],.57)
          shard.y-=.082
          const edge=corners[2].clone().lerp(corners[3],.23)
          const mid=panes.vertex(shard,hue),tip=panes.vertex(edge,hue)
          panes.tri(indices[0],indices[1],mid)
          panes.quad(mid,indices[1],indices[2],tip)
        }
      }
    }
    steel(arc(20,z),outer(20,z),.13,.17)
  }
  for(let i=0;i<=20;i++){
    const row=limit.findIndex(k=>k<=i)
    const z=first-row*stride
    const end=z+(row>0?r(.03,1.29):0)
    steel(outer(i,last),outer(i,end),.076,.094,lead)
    if(i%3===0||i===20)steel(arc(i,last),arc(i,end),.118,.135)
    if(i===0||i===20){
      const x=i?span:west
      for(const [h,w,d] of [[-.2,.51,.116],[.04,.195,.42],[.32,.49,.128]])
        steel(V(x,spring+h,last),V(x,spring+h,z+(i===0?1.86:0)),w,d)
    }
  }

  // The cantilevered remains of a passenger awning stand on their own
  // masonry footing. Only the first gutter and its creepers cross the vista.
  reseed(1944173370)
  const hook=(x,h=0,dz=0)=>V(x,6.57+h,6.89+dz)
  const base=hook(west,-6.61)
  deck(V(west,-46,base.z),base,1.22,1.18,stone)
  deck(base,hook(-6.21,-6.81),.78,.72,stone)
  deck(hook(west,-9.8),hook(-7.52,-6.76),.39,.46)
  steel(base,hook(west,2.95),.33,.41,lead)
  for(const dz of [-.32,.32]){
    const tip=dz<0?-2.26:-2.86
    steel(hook(west-.37,0,dz),hook(tip,0,dz),.174,.31,rust())
    steel(hook(west-.37,.164,dz),hook(tip,.164,dz),.32,.074,bronze)
    steel(hook(west,-2.44),hook(-7.64,-.06,dz),.193,.21,lead)
    steel(hook(west,2.6),hook(tip-.36,.15,dz),.082,.085,lead)
    steel(hook(west,1.32),hook(-6.72,.15,dz),.062,.058,lead)
  }
  for(let i=0;i<11;i++){
    const x=west+.73*i
    steel(hook(x,.18,-.6),hook(x,.18,.51),.23,.095,sleeper)
    if(i%3!==1)moss(hook(x,.217),up,.47,7)
  }
  for(const [x,long] of [[-7.23,2.23],[-6.45,1.87],[-5.37,2.84],[-4.38,2.1],[-3.41,3.03],[-2.76,2.32]]){
    for(let i=0;i<5;i++){
      const p=hook(x+r(-.23,.21),.02,choose([-.31,.31])+r(-.062,.06))
      ivy(p,i?long*r(.49,.98):long,i===0&&x>-3.92,r(.61,.9))
    }
  }

  // The return gutter points into the view beside the carriage. A pair
  // of rigid ties carries its free corner back to the original king post.
  const gutter=(t,h=0,u=0)=>hook(-2.46+.6*t+u,h,-.32-4.98*t)
  steel(gutter(0),gutter(1),.14,.243,lead)
  for(const h of [-.13,.12])steel(gutter(0,h),gutter(1,h),.293,.062,rust())
  steel(hook(west,2.6),gutter(.96,.14),.093,.089,lead)
  steel(hook(-7.38,0,-.32),gutter(.76),.143,.136,rust())
  steel(hook(-4.87,0,-.32),gutter(.37),.094,.16,bronze)
  for(const [t,len] of [[.07,2.6],[.22,2.12],[.33,2.39],[.58,1.82],[.7,2.61],[.83,3.31],[.982,2.19]]){
    const root=gutter(t,.115)
    moss(root,up,.431,7)
    for(let k=0;k<5;k++){
      const p=gutter(t+r(-.015,.015),-.09,r(-.112,.112))
      ivy(p,len*(k===0?1:r(.42,.93)),(k===0||k===4)&&t>.42,r(.71,.99))
    }
  }
  for(const x of [-5.96,-5.18,-4.39,-3.89,-3.07]){
    for(let j=0;j<3;j++)ivy(hook(x+r(-.17,.16),.013,-.32),r(2.13,2.96),false,.91)
  }

  // Unsupported ends are triangulated back to the next complete truss.
  // Keep the smaller broken flanges and hanging cable at the true joint.
  for(let row=0;row<5;row++){
    const z=first-row*stride,i=limit[row]
    const toe=arc(i,z),next=arc(i+.47,z)
    steel(toe,arc(i,z,.72),.39,.16,bronze)
    steel(toe,outer(i+1,z-stride),.127,.14,lead)
    const torn=toe.clone().add(V(-.73,-.45,.07))
    steel(toe,torn,.151,.121,lead)
    steel(torn,toe.clone().add(V(-1.04,-1.09,.15)),.121,.088,lead)
    const clip=next.clone().add(V(.09,-.44,1.47))
    steel(next,clip,.064,.081,bronze)
    const end=arc(i-.04,z-stride)
    let prev=toe
    for(let j=1;j<=9;j++){
      const t=j/9,q=toe.clone().lerp(end,t)
      q.y-=t*(1-t)*(3.19+row*.49)
      q.x+=.17*sin(t*PI)
      steel(prev,q,.025,.029,lead,false)
      prev=q
    }
    if(row%2===0)ivy(torn,.75+.064*row,false,.78)
    for(let k=0;k<4;k++){
      const p=arc(i,z-.11-k*.19)
      if(i%3!==0)p.copy(outer(i,p.z))
      moss(p,up,.39,5)
      ivy(p,r(1.14,2.84),k===1,.86)
    }
  }

  // Short wall remnants under the surviving right arcade break up the
  // repeated column silhouettes without closing the side view to the basin.
  reseed(2382544832)
  for(let j=1;j<6;j++){
    const z=first-j*stride
    deck(V(span,-.33,z),V(span,-.33,z-stride),1.04,.57,stone)
    deck(V(span,.58,z),V(span,.58,z-stride),.13,.09,bronze)
    for(let k=0;k<3;k++){
      const a=V(span,0,z-.87-k*1.48)
      deck(a.clone().add(V(0,-.085,0)),a.clone().add(V(0,.68,0)),.08,.085)
      if((j+k)%2===0){
        moss(a,up,.64,8)
        ivy(a,r(.6,2.43),false,.65)
      }
    }
  }

  // The fig takes root in a crumbling bay of the right-hand station wall.
  // The deck continues below the playable floor, even when seen in reverse.
  for(let z=-17;z<18;z+=1){
    const w=width(z+.5)
    if((z+17)%5===0)deck(V(-w,-.923,z),V(w,-.923,z),.74,.39,stone)
    for(const sign of [-1,1]){
      const from=sign*(width(z)-.18),to=sign*(width(z+1)-.18)
      deck(V(from,-.55,z-.025),V(to,-.55,z+1.025),.48,1.05,stone)
      if((z+17)%5===0){
        const a=V(sign*(w-.78),-1,z)
        deck(V(a.x,-46,z),a,.84,1.25,stone)
        deck(V(a.x,-3,z),V(a.x,-.91,z+2.63),.181,.321)
      }
    }
  }
  for(let j=0;j<9;j++){
    const z=-6+j*1.77,x=12.48-.21*abs(j-5)+r(-.22,.17)
    deck(V(5.73,-.79,z),V(x,-.79,z),1.795,1.33,stone)
    deck(V(x-.43,-46,z),V(x-.43,-.51,z),1.19,1.11,stone)
    if(j%2===0)deck(V(x-.61,-2.33,z),V(7.35,-.76,z),.69,.54)
    for(let i=0;i<3;i++){
      const p=V(x-r(.36,1.25),-.031,z+r(-.73,.73))
      tuft(p.x,p.y,p.z,r(.39,.74),8)
      ivy(p,r(.92,2.71),false,.85)
    }
  }

  // Preserve the road line beyond both gameplay bounds. The far bay narrows
  // into a weathered track bed with retaining walls, sleepers and iron piers.
  const continuation=(dir,i)=>dir<0?max(3.86,width(-17)-i*.29):max(4.56,width(18)-i*.14)
  for(const dir of [-1,1]){
    const start=dir<0?-17:18
    const depth=dir<0?39:31
    const pos=(i,x=0,y=0)=>V(x,y,start+dir*i)
    const breadth=i=>continuation(dir,i)
    for(let i=0;i<depth;i++){
      const w=breadth(i),w2=breadth(i+1)
      const p=[pos(i,-w),pos(i+1,-w2),pos(i+1,w2),pos(i,w)]
      if(dir<0)p.reverse()
      const c=colour(0xd4d2ba,r(.45,.79))
      // Carry broken slab edges over the crest. Four bevels share a
      // recessed joint, with fewer divisions beyond the last pier.
      const count=i<14?Math.floor(w*1.48):3
      const rim=(j,k)=>p[k].clone().lerp(p[3-k],j/count)
      for(let j=0;j<count;j++){
        const corners=[rim(j,0),rim(j,1),rim(j+1,1),rim(j+1,0)]
        const centre=corners[0].clone().lerp(corners[2],.5)
        const height=.003+.009*sin(i*2.61+j*5.72)
        const tile=c.clone().multiplyScalar(1.14+.29*sin(i*7.44+j*8.91))
        const vertex=(q,lift,colour)=>ground.vertex(V(q.x,lift,q.z),colour,q.x,q.z)
        const face=corners.map(t=>vertex(t.clone().lerp(centre,.043),height,tile))
        const edge=corners.map(t=>vertex(t,-.032,stone))
        ground.quad(...face)
        for(let k=0;k<4;k++){
          const next=(k+1)%4
          ground.quad(edge[k],edge[next],face[next],face[k])
        }
      }
      deck(pos(i+.5,-w,-.557),pos(i+.5,w,-.557),1.024,1.006,stone)
      if(i%5===0){
        deck(pos(i,-w-.32,-1.19),pos(i,w+.32,-1.19),.69,.55)
        for(const sign of [-1,1]){
          const x=sign*(w-.78)
          deck(pos(i,x,-46),pos(i,x,-1.12),.974,1.12,stone)
          deck(pos(i,x,-2.51),pos(i,x-sign*1.49,-1.1),.44,.28)
        }
      }
      for(const sign of [-1,1]){
        const x=sign*(w-.26)
        const a=sign*rail(start)+bend(start)
        deck(pos(i,a,.074),pos(i+1,a,.074),.091,.16,rust())
        deck(pos(i,a,.165),pos(i+1,a,.165),.111,.027,bronze)
        if(i>11)deck(pos(i,a-sign*.85,.035),pos(i,a+sign*.43,.035),.21,.09,sleeper)
        if(i>3&&i<depth-1&&i%7!==0){
          deck(pos(i,x,.027),pos(i+1,sign*(w2-.26),.027),.43,r(.11,.24),stone)
          if(i%2===0){
            deck(pos(i,x,.06),pos(i,x,1.021),.084,.083)
            deck(pos(i,x,.935),pos(i+2,sign*(breadth(i+2)-.26),.935),.075,.061,rust())
          }
        }
        if(i>=18)continue
        for(let j=0;j<4;j++){
          const tip=pos(i+random(),sign*r(2.69,w-.16),-.034)
          rock(tip.x,tip.y,tip.z,r(.14,.46))
          tuft(tip.x,tip.y,tip.z,r(.35,.73),7)
          if(j===0)plume(tip.x,tip.y,tip.z,r(.72,1.25))
          if(j===2&&i%3===1)fern(tip.x,.052,tip.z,.64)
        }
      }
    }
    // Cross-braced transit portal and ivy-covered concrete landing.
    for(const i of (dir<0?[depth-2]:[11,depth-2])){
      const x=breadth(i)-.28
      for(const sign of [-1,1]){
        deck(pos(i,sign*x,-.29),pos(i,sign*x,5.3),.42,.38,stone)
        deck(pos(i,sign*x,3.84),pos(i,sign*(x-1.46),5.18),.25,.19)
        deck(pos(i,sign*x,-.21),pos(i,sign*x,1.05),.77,.66,stone)
      }
      deck(pos(i,-x-.34,5.39),pos(i,x+.34,5.39),.78,.51,stone)
      deck(pos(i,-x-.34,5.67),pos(i,x+.34,5.67),.96,.12,rust())
      for(let j=0;j<10;j++){
        const p=pos(i+dir*.27,r(-x,x),5.55)
        ivy(p,r(.67,2.21),false,.81)
        const v=V(0,.35,.16)
        spray(vines,p,p.clone().add(v),V(.26,0,0),colour(0x5d621f),12)
      }
    }
  }

  // Folded coping, a conduit and a smaller return line above the inner edge
  // of the service walk. The downpipes terminate in grates at the pier feet.
  const pipe=colour(0x61472c),strap=colour(0x998162),rusted=colour(0x754024)
  const cap=colour(0x978266),bolt=colour(0x504637)
  function stud(x,y,z){
    const center=ribs.vertex(V(x-.027,y,z),cap)
    for(let i=0;i<6;i++){
      const theta=PI*i/3
      ribs.vertex(V(x,y+.037*cos(theta),z+.037*sin(theta)),bolt)
    }
    for(let i=0;i<6;i++)ribs.tri(center,center+1+i,center+1+(i+1)%6)
    ribs.simplify(18)
  }
  const near=first-stride,far=first-stride*6
  for(const [height,offset,diameter] of [[.36,-.09,.104],[.207,.017,.063]])
    deck(V(span+offset,height,near),V(span+offset,height,far),diameter,diameter,pipe)
  deck(V(span-.48,-.23,near),V(span-.48,-.23,far),.091,.179,lead)
  for(let j=1;j<=6;j++){
    const z=first-j*stride
    const wall=(h,u=0,v=0)=>V(span+u,h,z+v)
    for(const y of [.416,3.793,spring-.215])for(const dz of [-.209,.209])
      stud(span-.344,y,z+dz)
    if(j%2===0){
      steel(wall(.237,-.385,.224),wall(spring-.56,-.385,.224),.113,.117,pipe)
      steel(wall(spring-.56,-.385,.224),wall(spring-.05,-.12,.224),.114,.111,pipe)
      steel(wall(.237,-.385,.224),wall(.237,0,.224),.117,.109,pipe)
      for(const y of [.736,2.33,4.69])steel(wall(y,-.486,.224),wall(y,-.046,.164),.154,.066,strap)
      steel(wall(.549,-.37,.224),wall(.615,-.37,.224),.26,.23,rusted)
    }
    if(j===6)break
    for(let k=0;k<3;k++){
      const dz=-.87-k*1.48
      steel(wall(.36,-.176,dz),wall(.36,.061,dz),.098,.124,strap)
      deck(wall(-.31,-.535,dz),wall(-.137,-.535,dz),.082,.067,rusted)
    }
  }

  // Additional mats live exclusively on the non-playable platform extensions.
  // Use the existing botanical atlas and a local sequence to keep all original
  // vegetation, shadows and silhouettes stable between builds.
  function clump(p,size,phase){
    const colors=[0x434921,0x717327,0x5c6925,0x414927]
    for(let i=0;i<9;i++){
      const a=phase+i*2.39996
      const l=size*(.64+.24*cos(3.71*a))
      const n=p.clone().add(V(.11*cos(a),0,.08*sin(a)))
      const tip=n.clone().add(V(l*cos(a),l*(.24+.69*sin(a*.53)**2),l*sin(a)))
      const edge=V(-sin(a),.27*cos(2*a),cos(a)).multiplyScalar(l*.39)
      const tint=colour(colors[i%4],.68+.65*sin(a)**2)
      spray(vines,n,tip,edge,tint,[8,9,12,13,15][i%5],0,.023,i<4)
    }
  }
  for(let j=0;j<17;j++){
    const z=near-.69-j*1.43
    clump(V(span-.21+.16*cos(17*z),-.043,z),.43+.23*sin(z*2.3),z)
  }
  for(const dir of [-1,1])for(const sign of [-1,1]){
    for(let j=0;j<10;j++){
      const i=1.94+j*2.47+sign*.18
      const w=continuation(dir,i)
      const z=(dir<0?-17:18)+dir*i
      clump(V(sign*(w-.54),.011,z),.61+.16*sin(z*.49),z+sign*1.83)
    }
  }

  // Water gathers behind the return pipe. Rust streaks and loose blocks
  // lead into deeper fern beds wherever the coping has fallen away.
  for(let j=0;j<5;j++){
    const bay=near-j*stride
    const lip=span-.42
    for(let i=0;i<5;i++){
      const z=bay-.57-i*.97
      const raised=.061+.07*(1+sin(z*3.13))
      const end=V(lip+r(-.057,.074),raised-.104,z-.41)
      if((j+i)%4!==0)deck(V(lip,-.013,z+.46),end,.38,.24,stone)
      rock(lip,-.064,z,r(.17,.44),.76)
      for(let k=0;k<5;k++){
        const x=span+r(-.49,.31),y=-.049,zz=z+r(-.46,.32)
        const h=r(.17,.57)+raised
        tuft(x,y,zz,h,11)
        if(k===0)fern(x,y,zz,r(.41,.76))
        if(k===1&&i%2===0)plume(x,y,zz,h*1.62)
      }
      if(i===2||i===4){
        const p=V(lip-.073,-.043,z)
        for(let k=0;k<3;k++)ivy(p.clone().add(V(0,0,r(-.27,.31))),r(.61,2.57),false,.76)
      }
    }
    if(j===3)continue
    const bracket=V(span-.19,spring+.33,bay-1.41)
    for(let i=0;i<5;i++){
      const p=bracket.clone().add(V(0,0,r(-.77,1.21)))
      moss(p,up,.44,6)
      ivy(p,r(.84,3.17),i===3&&j%2===0,.77)
    }
  }

  // Let the tracks disappear under successive pockets of ballast and a
  // few dense islands of weeds before the last transit portal.
  for(const side of [-1,1])for(const dir of [-1,1]){
    const start=dir===1?18:-17
    for(let i=0;i<34;i++){
      const depth=1+i*.79
      const z=start+dir*depth
      const x=side*(continuation(dir,depth)-.61)
      const size=.18+.53*(1+sin(1.41*i+.61*side))
      rock(x,-.134,z,size,.55)
      if(i%3===1)ivy(V(x+.48*side,.053,z),r(1.39,3.28),false,1)
      const reach=r(.34,2.69)
      for(let j=0;j<6;j++){
        const s=x-side*r(.11,reach),t=z+r(-.53,.47)
        tuft(s,-.021,t,r(.34,.92),9)
        if(j===1||j===3)plume(s,-.021,t,r(.59,1.36))
        if(j===0)clump(V(s,-.025,t),r(.51,.87),z)
      }
    }
  }

  // Beyond the playable line the sleepers have heaved out of the
  // ballast. Stagger the mounds across the two rails and let bracken
  // follow their diagonals all the way to the last gantry.
  reseed(276254)
  for(const dir of [-1,1]){
    const start=dir<0?-17:18
    for(let i=0;i<7;i++){
      const side=i%2?dir:-dir,reach=i<2?1.41:r(.04,1.24)
      const far=i>3,centre=start+dir*(1.73+i*3.97)
      const line=t=>V(side*(reach+t*2.24),.01+.14*t,centre+dir*(1-t)*(1.7+cos(2.4*i)))
      deck(line(.23),line(.97),.23,.17,sleeper)
      for(let j=0;j<13;j++){
        const t=(j+r(-.31,.28))/13
        const p=line(t),x=p.x+r(-.24,.22),z=p.z+r(-.59,.49)
        const h=(.24+.55*t+(far?.36:0))*r(.68,1.32)
        tuft(x,-.02,z,h,7)
        if(j%3===0)rock(x,-.042,z,.096+.3*t,.57)
        if(j%5===2)plume(x,-.014,z,h*1.36)
        if(j%4===1)clump(V(x,-.014,z),h,z+i)
      }
    }
  }

  // Old rain gutters catch soil at the feet of the roof trusses. Rather
  // than seed every arch uniformly, concentrate the runners in pockets
  // where the broken glazing still shades the roots. Their longest tips
  // sit outside the central notch used for the King's airborne silhouette.
  reseed(566011)
  const trailing=(line,depth,count,flower=false,scale=1.1)=>{
    const phase=r(0,6.28)
    // Trim the footprint and drop together to keep leaf spacing consistent.
    const growth=.85
    for(let j=0;j<count;j++){
      const t=(j+r(.08,.92))/count
      const p=line(t)
      const peak=.44+.56*sin(PI*t)
      const size=r(.67,1.35)*scale*growth
      const length=growth*peak*depth*(j===(count>>1)?1:r(.44,1.06))
      clump(p,size*.53,phase+2.4*j)
      moss(p,up,.42*size,5)
      if(j%3===0){
        const tip=p.clone().add(V(r(-.2,.16),-.18,.07))
        clump(tip,size*.77,phase-1.7*j)
      }
      // On Performance keep the longest tendril and one in three of the
      // supporting runners. Near the camera every attachment still reads.
      const light=p.z>0||j%3===0||j===(count>>1)
      ivy(p,length,false,size,light)
      if(flower&&j%4===1)ivy(p,length*.84,true,size*.85)
    }
  }
  for(const [row,i,end,drop,count] of [
    [2,18.1,19.6,2.94,8],[3,15,16.2,3.86,11],[3,17.3,18.44,1.98,7],
    [4,8.04,9.6,2.7,12],[4,14.43,15.42,1.85,7],
    [5,.58,3.46,4.57,16],[5,4.51,6.55,3.22,14],[5,7.03,7.87,4.61,9],
    [6,.02,1.79,2.41,9],[6,14.4,16.6,3.78,12],[7,3.77,5.61,2.16,10],
    [8,16.9,19.85,4.23,12],[9,11.5,13.12,2.49,9],[10,1.3,5.23,3.94,15]
  ]){
    const z=first-row*stride
    trailing(t=>arc(i+(end-i)*t,z+.07),drop,count,row<6,1.45)
  }
  for(const [row,i,reach,drop] of [
    [2,17,4.3,3.3],[3,16,2.8,3.96],[4,8,4.84,3.03],
    [5,2,4.41,2.7],[5,6,2.38,2.52],[6,3,4,3.73],[7,14,3.32,2.54]
  ]){
    const z=first-row*stride
    trailing(t=>outer(i,z-t*reach),drop,10,row%2===0,1.26)
  }
  // A cable still bridges two broken bays. Its catenary drops below the
  // steelwork, with the densest foliage in the damp belly of the loop.
  function garland(a,b,sag,drop,count){
    const c=colour(0x3e3721)
    const root=t=>{
      const p=a.clone().lerp(b,t)
      p.y-=4*sag*t*(1-t)
      return p
    }
    for(let k=0;k<14;k++)steel(root(k/14),root((k+1)/14),.078,.072,c,false)
    trailing(root,drop,count,false,1.17)
  }
  garland(arc(1,first-5*stride),arc(4,first-6*stride),1.49,3.6,11)
  garland(arc(16,first-3*stride),arc(14,first-4*stride),.93,1.74,9)
  garland(arc(6,first-5*stride),arc(8,first-4*stride),1.62,2.07,13)
  for(const [x,begin,end,drop] of [[span,1.03,1.88,3.3],[span,2.78,3.7,4.18],
    [span,4.14,5,2.7],[west,5.2,6.23,3.1],[west,7.62,8.39,2.76]]){
    const z=first-begin*stride
    trailing(t=>V(x-.1*Math.sign(x),spring+.36,z-(end-begin)*stride*t),drop,11,true)
  }

  // The torn tip of the return gutter is the last piece of foreground
  // growth passed on the run in. Support the moss on the actual flange.
  const tip=gutter(1.44,.043,.29)
  steel(gutter(1),tip,.15,.21,lead)
  steel(gutter(1,.116),tip.clone().add(V(0,.115,0)),.286,.064,bronze)
  steel(gutter(1,-.09),tip.clone().add(V(0,-.09,0)),.286,.041,bronze)
  trailing(t=>gutter(1+t*.44,.043*t,.29*t),2.68,10,true,.88)
  for(const [z,width,side] of [[-54,continuation(-1,37),-1],[29,continuation(1,11),1],[47,continuation(1,29),-1]]){
    const beam=t=>V(side*(width-.26-t*width*1.29),5.63,z+.35)
    trailing(beam,2.46,12,z>0,1.46)
    garland(beam(.08),beam(.79),.87,1.78,7)
  }

  // A surviving cross tie at the end of the passenger awning carries
  // shorter runners above the carriage when the camera clears the entry.
  const cross=t=>gutter(.76,-.043,-4.8*t)
  steel(cross(0),cross(1),.137,.156,lead)
  steel(cross(1),hook(west,1.3,-.32),.079,.081,lead)
  trailing(t=>cross(.25+.37*t),3.02,13,true,1.15)
  trailing(t=>cross(.13+.11*t),2.81,6,false,.98)

  // The chase can look back along the outside of the viaduct. Seat the
  // girders on stepped bearings and brace the pier shafts above the gorge.
  reseed(35481)
  function bearing(x,z,y,w,d){
    const at=h=>V(x,y+h,z)
    deck(at(-.59),at(-.07),w+.32,d+.36,stone)
    deck(at(-.12),at(.04),w+.52,d+.58,lead)
    deck(at(-2.44),at(-2.27),w+.16,d+.16,rusted)
    deck(at(-5.64),at(-5.31),w+.28,d+.32,stone)
    const p=V(x-Math.sign(x)*(d*.5+.18),y-.01,z+r(-.31,.31))
    ivy(p,r(1.78,4.76),false,1.55)
    moss(p,up,.49)
  }
  bearing(west,base.z,base.y,1.22,1.18)
  for(const x of [west,span])for(let row=x===west?5:0;row<=8;row++)
    bearing(x,first-row*stride,-.31,1.17,1.09)
  for(const s of [-1,1]){
    const shaft=(z,y,offset=0)=>V(s*(width(z+.5)-.78+offset),y,z)
    const curb=(z,y)=>V(s*(width(z)+.07),y,z)
    for(let z=-17;z<18;z+=5){
      const head=shaft(z,-1)
      bearing(head.x,z,head.y,.84,1.25)
      if(z<13){
        deck(shaft(z,-5.51),shaft(z+5,-5.51),.31,.34,lead)
        deck(shaft(z,-5.46,.1),shaft(z+5,-1.22,.1),.21,.255,rusted)
        deck(shaft(z,-1.22,-.1),shaft(z+5,-5.46,-.1),.21,.255,lead)
      }
      for(let j=0;j<5;j++){
        const a=z+j
        deck(curb(a,-.82),curb(a+1,-.82),.167,.13,lead)
        if(random()<.28||s>0&&a>=-6&&a<9)continue
        const anchor=curb(a+r(.07,.88),-.12)
        moss(anchor,V(s,-.6,0),.46,7)
        ivy(anchor,r(.71,3.63),false,1.46)
        ivy(curb(anchor.z+.19,-.16),r(.48,1.94),false,1.07,false)
      }
    }
  }
  // The fig's platform projects beyond the curb. Soil lodged on the
  // first and last beams feeds the runners trailing over their faces.
  for(const [z,sign] of [[-6.89,-1],[9.05,1]]){
    for(let i=0;i<7;i++){
      const p=V(8.49+.41*i,-.126,z)
      moss(p,V(0,.12,sign),r(.39,.62),9)
      if(i!==4)ivy(p,r(.61,2.43),false,1.26)
      const root=p.clone().add(V(0,0,-sign*r(.14,.56)))
      clump(root,r(.35,.73),z+i*1.7)
      if(i%2)tuft(root.x,root.y,root.z,r(.32,.59),13)
    }
  }
  reseed(381324)
  verge({V,width,deck,rubble,colour,r,choose,ivy,moss,rock,clump,tuft,fallenLeaf})

  // Join the exposed ends of the cross beams to the chasm-side shelf.
  // Both the awning shoe and the three high pier heads are in reach of
  // the chase camera when Reed is pushed against this side of the arena.
  for(const z of [base.z,first-stride,first-2*stride,first-3*stride]){
    const post=z===base.z?west:span
    const side=Math.sign(post)
    const at=(x,v=0)=>V(x,z===base.z?.03-(x-west)*.051:-.185,z+v)
    const end=side*(width(z)+.54)
    for(const v of [-.336,.336])deck(at(post,v),at(end,v),.104,.072,lead)
    for(let x=end+side*.51;side*(post-x)>.52;x+=1.18*side){
      deck(at(x,-.439),at(x,.439),.163,.085,rusted)
      const p=at(x,r(-.31,.31))
      moss(p,up,.34)
      if(random()<.54)ivy(at(x,-.396),r(.65,1.54),false,.97)
    }
  }
  // Catch the projecting timber under the fig between the low stone bed
  // and the first roots. The end grain stays visible in the gaps.
  for(let j=0;j<9;j++){
    const z=-6+j*1.77
    const start=width(z)+.83
    const foot=V(start,-.133,z+r(-.5,.5))
    clump(foot,r(.36,.72),z)
    moss(foot,up,.48)
    deck(V(start,-.118,z-.81),V(start+1.82,-.118,z-.81),.119,.077,lead)
  }
}
