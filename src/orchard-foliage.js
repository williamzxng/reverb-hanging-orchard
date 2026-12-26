import * as T from 'three'

const { sin,cos,min,max,abs,PI }=Math

// The vines and tree share 16 silhouettes. Four meadow studies have their own
// smaller atlas so a change to the ground cover leaves the canopy unchanged.
// The midrib starts at the lower edge of the tile, just where the twig ends.
function botanicalAtlas(fronds=false){
  const grid=fronds?2:4,side=128,N=side*grid
  const bytes=new Uint8ClampedArray(N*N*4)
  let seed=44190,tile=0
  function rand(a,b){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return a+(b-a)*seed/4294967296}
  for(let i=0;i<bytes.length;i+=4)bytes[i]=bytes[i+1]=bytes[i+2]=146
  function paint(x,y,c,warm){
    const u=(tile%grid)*side+x,v=Math.floor(tile/grid)*side+y,k=(u+N*v)*4
    bytes[k]=c
    bytes[k+1]=c*(1-.16*warm)
    bytes[k+2]=c*(1-.36*warm)
    bytes[k+3]=255
  }
  function blade(x,y,u,v,breadth,tint,curve=0,serrated=false,warm=0){
    const dx=u-x,dy=v-y,l=Math.hypot(dx,dy),pad=breadth+abs(curve)+1
    const west=max(2,Math.floor(min(x,u)-pad)),east=min(125,max(x,u)+pad)
    const low=max(1,Math.floor(min(y,v)-pad)),high=min(125,max(y,v)+pad)
    for(let j=low;j<=high;j++)for(let i=west;i<=east;i++){
      const t=((i-x)*dx+(j-y)*dy)/(l*l)
      if(t<0||t>1)continue
      const dist=((i-x)*dy-(j-y)*dx)/l-curve*sin(PI*t)
      const serration=serrated?.86+.12*sin(24*t+.4)+.033*cos(97*t):1
      const radius=breadth*Math.pow(sin(PI*t),.64)*(1.18-.39*t)*serration
      const s=abs(dist)/max(.05,radius)
      if(s>1)continue
      const vein=abs(dist)<.62||abs(sin(t*26-s*4))<.146
      let c=tint*(.64+.32*t+(dist<0?.12:0)+s*.09+(vein?.13:0)+rand(-.05,.05))
      if(fronds){
        const fold=t*16-2.8*s+.7*sin(3*s+1.9*t)
        const wear=cos(t*46+dist*.28)+.65*sin(t*19+s*5)
        if(tile===3&&s>.55&&wear>1.13)continue
        c*=.76+.14*cos(fold*2)+.24*s+.19*(dist>0)+(abs(dist)<1.29?.44:0)
        if(wear< -1.26)c*=.68
      }else if(tile===7||tile===4){
        // Parallel veins bend out from the stem. Older edges have
        // dark water spots and small irregular bites from the margin.
        const arc=t*37-s*4-.24*sin(t*16)
        const wear=sin(arc*.74)+.53*cos(t*97+dist*.11)+.28*sin(dist*.7)
        if(s>.72&&wear>1.29&&dist<0)continue
        c*=.88+.105*cos(arc*2.1)+(abs(dist)<1?.32:0)+.17*s
        if(wear< -1.28)c*=.62
      }
      paint(i,j,c,warm)
    }
  }
  function shoot(x,y,u,v,width){
    const count=Math.ceil(Math.hypot(u-x,v-y))
    for(let j=0;j<=count;j++){
      const a=x+(u-x)*j/count,b=y+(v-y)*j/count
      for(let h=-width;h<=width;h++){
        const i=Math.round(a+h),k=Math.round(b)
        if(i>1&&i<126&&k>=0&&k<126){
          const light=fronds?(h<0?101:224):69
          paint(i,k,light,fronds?.39:1)
        }
      }
    }
  }
  for(tile=0;tile<grid*grid;tile++){
    const m=rand(54,76)
    if(fronds){
      // Stagger the two rows of leaflets. Keep daylight between them
      // even after a 128px card is filtered to a few dozen pixels.
      if(tile===3)blade(64,3,66,126,37,214,2,true,.16)
      else{
        const count=[8,6,5][tile],width=[3.7,5.1,7.3][tile]
        for(let j=0;j<count;j++)for(const sign of [-1,1]){
          const t=(j+(sign===1?.29:0))/count,y=8+96*t
          const size=(1-t*.58)*(.86+.25*sin(t*PI*1.38))
          const end=64+sign*size*rand(49,63)
          const w=width*(1-.22*t)
          blade(64,y,end,y+rand(10,18)+tile*5,w,rand(173,248),sign*(tile===2?3.1:1.7),true,rand(.05,.48))
        }
        blade(64,96,63,125,7,241,-2,false,.15)
      }
      shoot(64,0,64,tile===3?83:105,1)
    }else if(tile<4||tile===12||tile===13){
      const count=tile<4?7:12
      shoot(64,1,m,91,1)
      for(let j=0;j<count;j++){
        const t=(j+.5)/count,s=(j%2?1:-1)*(tile%2?1:-1)
        const x=64+(m-64)*t,y=7+79*t
        const u=64+s*rand(25,58)*(1-t*.34),v=y+rand(10,42)
        const a=x+(u-x)*.26,b=y+(v-y)*.26
        shoot(x,y,a,b,0)
        blade(a,b,u,v,tile<4?rand(8,13):rand(5,9),rand(156,254),rand(-4,5),true,rand(0,1))
      }
      blade(m,84,rand(48,80),124,10,232,3,true)
    }else if(tile<8){
      shoot(64,0,64,21,1)
      const end=rand(49,79)
      blade(64,11,end,125,rand(36,48),233,rand(-8,8),tile!==7,.12)
      if(tile===5||tile===6){
        for(const s of [1,-1]){
          blade(64,23,64+56*s,82,19,212,5*s,true,.32)
          blade(64,23,64+52*s,48,12,221,-2*s,true,.32)
        }
      }
    }else if(tile===8||tile===9){
      shoot(64,1,m,108,1)
      for(let j=0;j<10;j++)for(const s of [1,-1]){
        const t=j/10,x=64+(m-64)*t,y=6+t*96
        blade(x,y,64+s*(52-t*37),y+16,rand(4,7),rand(141,252),4*s,true,.34)
      }
      blade(m,95,m+6,126,8,212,-3)
    }else if(tile===10||tile===11){
      shoot(64,0,64,117,1)
      for(let j=0;j<50;j++){
        const t=j/50,x=64+rand(-41,41)*(1-t),y=t*106
        blade(x,y,x+rand(-14,14),y+rand(12,25),rand(6,13),rand(124,255),rand(-3,3))
      }
    }else{
      shoot(64,0,m,106,1)
      for(let i=0;i<5;i++){
        const t=i/5,x=64+(m-64)*t,y=8+92*t,s=i%2?1:-1
        blade(x,y,64+s*rand(32,48),y+rand(28,46),rand(12,18),rand(176,252),s*6,false,rand(0,.5))
      }
      blade(m,84,rand(47,75),124,13,240,-3)
    }
  }
  // A thin translucent margin catches sun along leaf edges. Preserve a soft
  // interior, including the shadowed half folded away from the midrib.
  for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){
    const i=(x+y*N)*4
    if(bytes[i+3]===0)continue
    if(!bytes[i+7]||!bytes[i-1]||!bytes[i+3+4*N]||!bytes[i+3-4*N]){
      bytes[i]+=52
      bytes[i+1]+=37
      bytes[i+2]+=13
    }
  }
  const atlas=new T.DataTexture(new Uint8Array(bytes.buffer),N,N)
  atlas.minFilter=T.LinearMipmapLinearFilter
  atlas.magFilter=T.LinearFilter
  atlas.generateMipmaps=atlas.needsUpdate=true
  atlas.anisotropy=2
  return atlas
}

export function makeFoliage({layer,living,r,angle,choose,colour,V}){
  const atlas=botanicalAtlas()
  const canopy=layer('Copper canopy • new growth',living({atlas,emissive:0x280800}))
  canopy.material.defines={ORCHARD_CANOPY:1}
  const vines=layer('Ferns • wild grape, ivy and wisteria',living({atlas}),false)
  // Each spray grows from a real attachment. Separate bend and tip flutter
  // keep the petioles seated, even when gusts catch the free ends.
  function spray(group,a,b,span,c,index,bend=0,flutter=.045,light=true){
    const u=(index%4)*.25,v=(index>>2)*.25
    const pale=c.clone().multiplyScalar(1.23)
    const k=group.vertex(a.clone().sub(span),c,u,v,bend,0)
    group.vertex(a.clone().add(span),c,u+.25,v,bend,0)
    group.vertex(b.clone().add(span),pale,u+.25,v+.25,bend+.094,flutter)
    group.vertex(b.clone().sub(span),pale,u,v+.25,bend+.094,flutter)
    group.quad(k,k+1,k+2,k+3)
    if(!light)group.simplify(6)
  }

  // Small epiphytes and mats of moss occupy wet ledges and branch junctions.
  function moss(p,n,size,count=6){
    for(let i=0;i<count;i++){
      const a=angle(),l=size*r(.42,1.29)
      const dir=V(cos(a),r(-.37,.35),sin(a)).addScaledVector(n,.43).normalize()
      const start=p.clone().addScaledVector(dir,size*r(-.18,.26))
      const end=start.clone().addScaledVector(dir,l)
      const span=V(-sin(a),r(-.27,.31),cos(a)).multiplyScalar(l*r(.24,.47))
      const c=colour(choose([0x605b15,0x78752b,0x4f561e,0x59581b,0x8b832b]),r(.42,1.26))
      spray(vines,start,end,span,c,choose([8,9,12,13]),0,.016,i<3)
    }
  }

  function ivy(p,len,bloom=false,scale=1,light=true){
    const hue=choose([0x61621b,0x697028,0x4f581d,0x878334,0x495420])
    const stem=colour(bloom?0x4f4926:0x393619)
    const w=r(.006,.013)*scale,offset=angle(),slant=r(-.21,.12)*len
    const density=bloom?3.5:6.2
    const count=max(3,Math.ceil(len*density/scale))
    const arc=r(.046,.145)
    let prev
    for(let i=0;i<=count;i++){
      const t=i/count,phase=offset+t*len*4.25,base=arc*(sin(phase)+.28*sin(phase*2.4))*t
      const a=V(p.x+slant*t+base,p.y-len*t,p.z+arc*cos(phase*.71)*t)
      const weight=t*len*.62
      const k=vines.vertex(a.clone().add(V(w,0,0)),stem,.125,.33,weight,0)
      vines.vertex(a.clone().add(V(-w,0,0)),stem,.127,.33,weight,0)
      if(i){
        vines.quad(prev,prev+1,k+1,k)
        if(!light)vines.simplify(6)
      }
      prev=k
      if(bloom){
        const h=(1-t*.44)*r(.24,.46)*scale
        const b=a.clone().add(V(-.016,-h,r(-.023,.018)))
        const c=colour(choose([0x8c669e,0xc39bc6,0xb381b4,0xad82cb]),r(.76,1.34))
        for(const theta of [phase,phase+PI*.5])
          spray(vines,a,b,V(cos(theta),0,sin(theta)).multiplyScalar(h*.35),c,choose([10,11]),weight,.022,light)
      }else for(const sign of [-1,1]){
        const theta=phase*.59+.63*sin(offset+1.31*i)+r(-.72,.75)+(sign===1?PI:0)
        const young=p.z>7&&p.y>4
        const h=r(.137,.244)*scale*(1.23-.56*t)*(young?.74+.11*sin(i*2.2+offset):1)
        const b=a.clone().add(V(cos(theta)*h,-h*r(.35,1.35),sin(theta)*h))
        const span=V(-sin(theta),r(.25,.74),cos(theta)).multiplyScalar(h*r(.44,.72))
        const c=colour(hue,r(.48,1.5))
        spray(vines,a,b,span,c,choose([4,6,7,14,15,15]),weight,.033,light&&(i%3!==1||sign===-1))
        if(len>1.2&&sin(i*2.78+sign*1.33+offset)>(young?.39:.59)&&t<.75){
          const tip=a.clone().add(V(.19*sign,-.43,.11*sin(theta)).multiplyScalar(scale*(young?.83:1)))
          spray(vines,a,tip,V(.16,.074*sign,.053*cos(theta)),c,14,weight,.043,false)
          if(t<.43)spray(vines,tip,tip.clone().add(V(.06*sign,-.31,-.04)),V(.12,0,.09),c,15,weight+.15,.042,false)
        }
      }
    }
  }
  return {spray,ivy,moss,canopy,vines,atlas:botanicalAtlas(true)}
}

// One prefiltered silvergrass seed head can bend differently on every stalk.
// Stagger individual awns along the rachis, including isolated flyaway hairs.
function awns(){
  const W=64,H=256,rgba=new Uint8ClampedArray(W*H*4)
  let seed=31
  function random(){seed=(seed*16807)%2147483647;return seed/2147483647}
  function grain(x,j,r,opacity,value){
    const i=Math.round(x)
    if(i<2||i>=W-2||j<0||j>=H-2)return
    for(let k=-2;k<=2;k++){
      const n=((j*W)+i+k)*4
      const d=abs(x-i-k),a=opacity*min(1,max(0,r+.68-d))
      if(!a)continue
      const c=value*(1-.235*d)
      rgba[n]=c;rgba[n+1]=c*.97;rgba[n+2]=c*.91
      rgba[n+3]=max(rgba[n+3],255*a)
    }
  }
  for(let y=0;y<H;y++){
    for(let x=0;x<W;x++){
      const i=(y*W+x)*4,c=184+54*y/H
      rgba[i]=c;rgba[i+1]=c*.98;rgba[i+2]=c*.95
    }
    // Carry the opaque stem through both crossing cards.
    grain(32,y,min(2.29,3.7*(1-y/H)),1,173)
  }
  for(let j=0;j<84;j++){
    const y=Math.floor(random()*198)+2,l=(H-y)*(.15+.57*random())
    const reach=(7+random()*24)*(j%2===0?-1:1)*(1-y*.0033)
    const body=random()<.3?78+106*random():242+107*random()
    for(let k=0;k<l;k++){
      const t=k/l
      const x=32+reach*(1-(1-t)**.68)+.28*sin(.23*k+j)
      grain(x,y+k,(1-t)*1.13,.85-t*.49,body*(.82+.27*t+.16*sin(.19*k+j)))
    }
  }
  // Both stem ribbons sample the middle of the tile at v=.16.
  // Keep their texels dense and even under mip filtering.
  for(let y=0;y<56;y++)grain(32,y,2.4,1,295)
  const map=new T.DataTexture(new Uint8Array(rgba.buffer),W,H)
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  return map
}

// A shared moisture and exposure field keeps the leaves of each clump
// proportionate to its seed heads. There is no flat clipping plane at the top.
export function fertility(x,z){
  const hummock=sin(x*1.57+z*.74+.74*cos(z*1.43))
    +.64*cos(x*.85-z*1.49)+.29*sin(x*4.57-z*3.26)
  return .596+.692*T.MathUtils.smoothstep(hummock,-1.49,1.41)
}

// Old foot traffic wore a winding strip between the rails. Keep the plants
// rooted in their cracks but leave the stone and reflections visible here.
export function trackWear(x,z){
  const centre=.23*sin(.73*z)+.11*cos(1.31*z)
  return 1-T.MathUtils.smoothstep(abs(x-centre),.93,3.19)
}
export function meadow({layer,living,V,colour,r,angle,choose,atlas}){
  const spires=layer('Sunlit silvergrass',living({atlas:awns(),plume:true,bed:true,emissive:0x855a37}),false)
  const ferns=layer('Ferns • maidenhair',living({atlas,bed:true}),false)
  function plume(x,y,z,height){
    spires.plant(x,y,z)
    const tier=fertility(x,z)
    const near=T.MathUtils.smoothstep(abs(x),1.37,3.45)
    const base=height*tier*(.94+.1*sin(z*.91+x))
    const knee=.73+.54*near
    const h=base<knee?base:knee+.56*(1-Math.exp(-(base-knee)/.56))
    const dx=r(-.22,.13),dz=r(-.27,.23)
    // Neighbouring stalks ripen together. Keep a little variation
    // within each patch where the light catches the seed heads.
    const ripe=sin(1.52*z+x*.86)+cos(2.17*x-z*.75)>.24
    const pale=colour(choose(ripe?[0xfdb34f,0xcf7f36,0xd2944b,0xf4be69]:
      [0xffdfa6,0xfbd07a,0xffedc8,0xf2be68,0xe79e4b]),r(.8,1.31))
    const green=colour(choose([0x9b8e4f,0x8d742d,0x81863a,0xb69c4e]))
    const stalk=t=>V(x+dx*h*(t*.16+.84*t*t),y+h*t*(1.24-.24*t),z+dz*h*t*t)
    let prev
    // Keep both axes of the stem as the chase swings across the railway.
    // A single ribbon disappears edge-on and leaves a floating seed head.
    const onBridge=abs(z)<19.5
    for(let face=0;face<(onBridge?2:1);face++){
      for(let i=0;i<=4;i++){
        const t=i/4,a=stalk(t)
        const w=.0078-.002*t
        const side=face?V(0,-w*dz*t,w):V(w,-w*dx*t,0)
        const c=green.clone().multiplyScalar(.29+.64*t)
        const weight=h*t*(.28+.72*t)
        const k=spires.vertex(a.clone().sub(side),c,.475,.16,weight,0)
        spires.vertex(a.clone().add(side),c,.52,.16,weight,0)
        if(i)spires.quad(prev,prev+1,k+1,k)
        prev=k
      }
      simplifyStrip(spires,prev)
    }
    const tip=stalk(1)
    const length=r(.193,.431)*Math.sqrt(h)
    const startAngle=Math.atan(dx*1.91)
    const sweep=-r(.61,1.42),w=length*r(.142,.199)
    const radius=length/sweep
    const skew=r(-.43,.45)
    // A second, thinner web of awns gives the panicle volume when seen
    // across the tracks. Both webs bend around the same curved spindle.
    for(let face=0;face<2;face++){
      for(let i=0;i<=4;i++){
        const t=i/4,a=startAngle+sweep*t
        const p=V(tip.x+radius*(cos(startAngle)-cos(a)),tip.y+radius*(sin(a)-sin(startAngle)),tip.z+dz*length*t)
        const side=face?V(-skew*cos(a),skew*sin(a),.83):V(cos(a),-sin(a),skew)
        side.multiplyScalar(w)
        const c=green.clone().lerp(pale,.43+.57*Math.sqrt(t))
        if(face)c.multiplyScalar(.92)
        const k=spires.vertex(p.clone().sub(side),c,0,t,h+t*length*.93,t)
        spires.vertex(p.clone().add(side),c,1,t,h+t*length*.93,t)
        if(i)spires.quad(prev,prev+1,k+1,k)
        prev=k
      }
      if(face&&!onBridge)spires.simplify(24)
      else simplifyStrip(spires,prev)
    }
  }
  function simplifyStrip(group,prev){
    group.simplify(24,prev-8,prev-7,prev-4,prev-7,prev-3,prev-4,prev-4,prev-3,prev,prev-3,prev+1,prev)
  }

  // The closest fronds carry separate, tapered leaflets along a curved
  // stem. Alternate their incline and curl to catch thin highlights.
  function pinnae(x,y,z,h,top,end,dx,dz,green,slope){
    const n=9
    const tangent=V(dx,0,dz),across=V(-dz,0,dx)
    const start=V(x,y,z)
    let last
    for(let j=0;j<=n;j++){
      const t=j/n
      const p=start.clone().addScaledVector(tangent,h*t*(.81+.35*t))
      p.y+=h*(top*t*(1-t)*4.43+end*t+.091*sin(t*PI))
      const c=green.clone().multiplyScalar(.21+.89*t+.3*sin(t*PI))
      const width=h*(.009-.005*t),weight=h*t*.39
      const a=ferns.vertex(p.clone().addScaledVector(across,-width),c,.75,.71,weight,0)
      ferns.vertex(p.clone().addScaledVector(across,width),c,.753,.71,weight,0)
      if(j)ferns.quad(last,last+1,a+1,a)
      last=a
      if(j===0)continue
      const l=h*(.053+.194*Math.pow(sin(t*PI),.61))
      for(const side of [-1,1]){
        const dir=across.clone().multiplyScalar(side*l).addScaledVector(tangent,l*(.26+.64*t))
        dir.y=l*(slope*side+.11*sin(j*1.29)-.38*t)
        const turn=V(-dir.z,0,dir.x).normalize()
        let row
        for(let k=0;k<=3;k++){
          const q=k/3,b=p.clone().addScaledVector(dir,q)
          b.y+=l*.188*sin(q*PI)
          const half=(k===0?.061:k===3?.048:.255)*l
          const tip=c.clone().multiplyScalar(.72+.72*q+.17*side+.16*sin(j*1.91+side*2.28))
          const s=weight+l*q*.3
          const key=ferns.vertex(b.clone().addScaledVector(turn,-half),tip,.53,.5+.5*q,s,0)
          ferns.vertex(b.clone().addScaledVector(turn,half),tip.clone().multiplyScalar(.82),.97,.5+.5*q,s,0)
          if(k)ferns.quad(row,row+1,key+1,key)
          row=key
        }
      }
    }
    // Keep the curved stem and every second pair of pinnae at low detail.
    const first=last-18*(n-1)-2,low=[]
    for(let j=0;j<n;j++){
      const k=j===0?first:first+2+(j-1)*18,next=first+2+j*18
      low.push(k,k+1,next,k+1,next+1,next)
      if(j%2===0)for(const m of [next+2,next+10])low.push(m,m+1,m+4,m+1,m+5,m+4,m+4,m+5,m+6,m+5,m+7,m+6)
    }
    ferns.simplify(42*n,...low)
  }
  function fern(x,y,z,height,aged=false){
    ferns.plant(x,y,z)
    height*=1-.58*trackWear(x,z)
    const a=angle()
    const species=choose(aged?[0x8f6026,0x8e782e,0x765422,0xb07832,0x85713e]:
      [0x46521c,0x596527,0x374317,0x6b702a,0x636e27,0x535d26])
    const form=(aged?.78:1)*sin(.91*x+1.57*z+.63*a)
    for(let i=0;i<9;i++){
      const theta=a+2.4*i,dx=cos(theta),dz=sin(theta)
      const h=height*r(.48,.99),end=aged?r(.036,.17):r(.01,.47),top=r(.19,.44)
      const green=colour(species,r(.77,1.73))
      // Older outer fronds die back before the centre of the rosette.
      if(!aged&&i%3===0&&end<.19)green.lerp(colour(0xb5772e),.61+.21*sin(theta))
      const width=r(.156,.246)*h,slope=r(-.31,.32)
      const broad=form>.91&&i%3!==2
      const tuft=form<-.94||form>.91&&!broad
      const tile=tuft?2:broad?(i%3?1:3):i%2
      const u=(tile%2)*.5,v=(tile>>1)*.5
      const formHeight=tuft?1.39:broad?1.17:1
      const reach=tuft?.73:broad?.92:1.1
      const span=tuft?1.34:broad?1.03:1.23
      if(tile===0&&h>.357&&height>.588&&i%4===0&&abs(x)<4.35&&abs(z)<15.1){
        pinnae(x,y,z,h,top,end,dx,dz,green,slope)
        continue
      }
      let last
      // Fold each leaf over its own rib. The far edge catches different
      // light as the frond bends. Ferns curl down, broad leaves spiral up.
      for(let j=0;j<=4;j++){
        const t=j/4
        const d=h*t*(.46+.54*t)*reach
        const bend=sin(t*PI)
        const roll=slope*t+.29*sin(3*t+theta)+(aged||broad?.67:.39)*t*t*sin(5*t+theta)
        const side=V(-dz,roll,dx).multiplyScalar(width*span)
        const sway=.105*h*t*t*sin(theta*1.9+t*1.37)
        const p=V(x+dx*d-dz*sway,y+h*formHeight*(end*t+4*top*t*(1-t)),z+dz*d+dx*sway)
        const c=green.clone().multiplyScalar(.18+t*.97+.26*bend)
        // Cool green in the damp core, warmer tips in the light.
        c.r*=.7+.48*t
        c.b*=1.77-.64*t
        const weight=t*h*(tuft?.56:.42)
        const rib=p.clone()
        rib.y+=width*(broad?.48:.33)*bend
        const k=ferns.vertex(p.clone().sub(side),c,u,v+.5*t,weight,0)
        ferns.vertex(rib,c.clone().multiplyScalar(1.47),u+.25,v+.5*t,weight,0)
        ferns.vertex(p.clone().add(side),c.clone().multiplyScalar(.56+.39*t),u+.5,v+.5*t,weight,0)
        if(j){
          ferns.quad(last,last+1,k+1,k)
          ferns.quad(last+1,last+2,k+2,k+1)
        }
        last=k
      }
      if(i%3===1)ferns.simplify(48)
      else ferns.simplify(48,last-12,last-10,last-6,last-10,last-4,last-6,last-6,last-4,last,last-4,last+2,last)
    }
  }
  return {plume,fern}
}
