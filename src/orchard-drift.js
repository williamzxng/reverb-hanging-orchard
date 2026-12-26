import * as T from 'three'

const {sin,cos,min,max,abs,hypot}=Math
const {smoothstep}=T.MathUtils

// Store the actual footprint of the beds. The paving shader uses the wet
// earth at these coordinates even when gusts fold every blade to one side.
export function rootMap(){
  const scale=24,w=20*scale,h=40*scale
  const bytes=new Uint8Array(w*h)
  const map=new T.DataTexture(bytes,w,h,T.RedFormat)
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  function dab(x,z,rx,rz,strength){
    const u=(x+10)*scale-.5,v=(z+20)*scale-.5
    const a=rx*scale,b=rz*scale
    for(let y=max(0,Math.ceil(v-b));y<=min(h-1,v+b);y++){
      const dy=(y-v)/b
      for(let i=max(0,Math.ceil(u-a));i<=min(w-1,u+a);i++){
        const dx=(i-u)/a,d=1-dx*dx-dy*dy
        if(d<=0)continue
        const k=y*w+i
        bytes[k]+=Math.round((255-bytes[k])*strength*d*d)
      }
    }
  }
  return {map,dab}
}

// Small populations grow from the same seam or pocket of ballast. Long,
// interleaved crescents break up the two track lines, with lower growth in
// the gaps. Leave a route for the eye to travel from Reed to the King.
export function seedDrifts({r,random,angle,choose,width,bend,rail,seams,tuft,plume,fern,rock,dab}){
  const edge=(z,side)=>side*bend(z)+rail(z)
  const within=(x,z)=>z>=-16.89&&z<17.83&&abs(x)<width(z)-.16
  // Water runs down the rail channels, favouring short sedge and breaking
  // through in alternating stretches. The high, wind-blown banks beyond
  // the clips still respond at full height to either fighter.
  function swale(x,z){
    const side=x<0?-1:1
    const bank=abs(x)-edge(z,side)
    const crossing=.53*sin(.81*z+side*2.14)+.32*cos(z*1.57+side*1.72)+.15*cos(2.16*x-.84*z)
    const full=smoothstep(bank+.66*crossing,-.78,.48)
    const clearing=smoothstep(z,-14,-8.9)*(1-smoothstep(z,10.5,13.17))
    const sedge=.31+.47*smoothstep(crossing,-.35,.66)
    return 1-(1-full)*(1-sedge)*clearing
  }
  function plant(x,z,h,density,seed,leaf=0){
    if(!within(x,z))return
    // Keep the King's footprint visible at the crest of the line.
    const king=smoothstep(hypot((x-1.45)*.78,(z+10.6)*.55),.76,2.1)
    const run=smoothstep(abs(x-.31*sin(.58*z)),.34,1.61)
    const glimpse=1-smoothstep(z,1.85,5.8)*(1-run)
    // Low swales reveal the stone lip and a glimpse of the spillway on
    // the left. Across the line a flatter patch exposes the root fan.
    const pool=(cx,cz,rx,rz)=>1-smoothstep(hypot((x-cx)/rx,(z-cz)/rz),.16,1.02)
    const low=max(pool(-4.21,7.36,3.12,3.85),pool(-5.51,-2.91,3.16,2.99),
      pool(3.07,2.93,2.2,2.74),pool(4.2,10.73,2.42,2.21),
      pool(-1.43,-6.68,2.31,4.62),pool(1.99,-9.45,2.53,5.35),
      .78*pool(2.41,-15.11,4.31,2.97),.74*pool(5.39,-3.91,2.19,3.04))
    const cover=swale(x,z)
    h*=(.18+.82*king*glimpse)*(1-.72*low)*cover
    const n=max(6,Math.round(density*min(1,h*2.35)))
    tuft(x,-.015,z,h,n)
    const patch=.174+h*.332
    dab(x,z,patch,patch*.84,.76)
    if(seed&&h>.46){
      const stalks=h>1.03?choose([1,2,2,3]):1
      const l=r(.94,1.32)
      for(let k=0;k<stalks;k++)
        plume(x+r(-.102,.102),-.014,z+r(-.098,.098),h*l*r(.86,1.09))
    }
    if(leaf){
      leaf*=.62+.38*cover
      fern(x,-.023,z,leaf)
      dab(x,z,.25+.32*leaf,.24+.34*leaf,.74)
    }
  }

  // Height, depth and shear vary independently. The two sides never mirror
  // each other. Strongest drifts cross the rails at different intervals.
  for(const side of [-1,1]){
    for(let j=0;j<1930;j++){
      const z=r(-16.93,17.9),outer=width(z)
      const q=random()
      const x=side*(1.49+q*(outer-1.56)),distance=abs(x)-edge(z,side)
      const bank=.74*sin(z*.76+side*1.3)+.43*sin(z*1.69+x*.79)+.31*cos(z*2.11-3.76*x)
      if(distance<.05-bank*.8-r(-.53,.34))continue
      const crown=.56*sin(.73*z-1.6*x+side)+.41*cos(z*1.92+x*1.82)+.3*sin(4.41*x+z*.88)
      const tall=smoothstep(crown,-.55,.78)
      if(random()>.52+.41*tall)continue
      const lip=smoothstep(outer-abs(x),.03,.86)
      const h=r(.79,1.18)*(.28+.91*tall)*(.81+.19*lip)
      plant(x,z,h,abs(x)>5.4?11:15,random()<.14+.22*tall,
        random()<.14?r(.37,.83)+.16*(1-tall):0)
    }
    // Slabs of stone survive at the edge. The smaller, flatter pieces can
    // extend across a line of paving without catching an actor's ankles.
    for(let k=0;k<245;k++){
      const z=r(-16.92,17.9),w=width(z),lip=random()<.53
      const x=side*(lip?w-r(.19,.62):edge(z,side)+r(-.76,1.04))
      const scale=lip?r(.19,.61):r(.051,.25)
      rock(x,-.033,z,scale,lip?.91:.47)
      dab(x,z,scale*1.42,scale*1.52,.87)
      if(k%8===0)fern(x,-.014,z,r(.47,.96)*(.58+.42*swale(x,z)))
    }
  }
  // Hand-placed beds establish the changing rhythm of the playable route.
  // Each row is x, z, radii, shear, typical height and crown count.
  const colonies=[
    [-2.96,14.2,1.54,1.31,-.53,.96,34],[3.28,12.61,1.64,1.69,.11,1.02,46],
    [-2.16,10.16,1.62,1.14,.38,.68,26],[2.34,8.16,1.54,1.29,-.54,.62,31],
    [-3.26,6.84,1.73,1.58,.59,1.24,47],[3.44,5.63,1.82,1.42,.33,1.07,35],
    [-1.61,4.87,1.31,.92,.65,.74,24],[1.3,3.07,1.29,.78,-.57,.53,17],
    [-3.17,1.96,2.24,1.47,-.51,1.23,54],[3.31,.67,1.25,1.11,.52,.92,38],
    [-.89,.31,1.47,.73,.69,.75,19],[-1.65,-2.54,1.35,1.31,-.39,1.12,31],
    [2.69,-4.17,2.03,1.37,-.52,1.03,43],[.05,-5.21,1.61,.84,.88,.77,26],
    [-3.43,-6.52,1.51,2.36,.19,1.28,52],[-.79,-8.36,1.26,1.07,.32,.92,29],
    [2.43,-9.52,2.02,1.69,.44,1.25,48],[.93,-11.27,1.56,1.19,-.78,.94,35],
    [-2.61,-12.5,1.92,2.1,.56,1.12,52],[-.88,-14.69,1.32,.86,.84,.78,23],
    [2.47,-15.51,2.16,1.5,-.56,1.14,53]
  ]
  for(const [cx,cz,rx,rz,skew,height,count] of colonies){
    const phase=angle(),flower=random()>.32
    for(let i=0;i<count;i++){
      const a=2.4*i+phase,u=Math.sqrt((i+.25)/count),d=u*r(.76,1.18)
      const z=cz+rz*d*sin(a),x=cx+rx*d*cos(a)+(z-cz)*skew
      const h=height*r(.79,1.16)*(1-.59*u*u)*(.91+.16*sin(a*4.47))
      plant(x,z,h,19,flower&&random()<.48,random()<.18?r(.29,.81):0)
      if(i%4===0&&within(x,z)){
        const s=r(.061,.24)
        rock(x,-.009,z,s,.34)
        dab(x,z,s*1.91,s*1.69,.74)
      }
    }
  }
  // Short sedges follow real chipped joints. Leave the centres of slabs
  // open, especially around the first pools and the jump landing.
  for(const {x,z,w,d} of seams){
    const alongX=random()<.59
    const edge=abs(x+w*.5)>1.51
    if(random()>(edge?.81:.34))continue
    const start=r(.02,.73),len=r(.11,.31)
    const size=r(.14,edge?.35:.22)
    for(let j=0;j<6;j++){
      const t=start+len*j/5
      const u=x+(alongX?t*w:r(-.033,.052))
      const v=z+(alongX?r(-.047,.035):t*d)
      if(!within(u,v))continue
      tuft(u,-.012,v,size*r(.49,1.14),7)
      if(j%2===0)rock(u,-.009,v,r(.027,.069),.48)
      dab(u,v,alongX?.186:.104,alongX?.099:.178,.43)
    }
  }
  // Clusters of late-season plumes grow taller than the low, curled
  // blades around them. Vary the width of each fan along its arc.
  const oatBeds=[
    [-3.83,10.88,1.22,17],[-3.44,6.67,.94,19],[-3.96,3.22,1.11,12],
    [-4.89,-2.23,.98,14],[-2.96,-5.93,1.14,11],[-5.64,-11.44,1.27,18],
    [3.64,12.93,1.31,16],[3.43,9.12,1.16,13],[4.27,5.44,1.14,19],
    [4.91,1.14,.94,14],[3.93,-3.41,1.13,23],[5.14,-9.74,1.26,15]
  ]
  for(const [cx,cz,h,n] of oatBeds){
    for(let k=0;k<n;k++){
      const t=k/n,theta=t*4.17
      const x=cx+cos(theta)*.84+r(-.19,.16)
      const z=cz+.39*sin(theta)+r(-.21,.22)
      if(!within(x,z))continue
      const cover=swale(x,z)
      tuft(x,-.011,z,r(.31,.58)*cover,11)
      if(cover>.43)plume(x,-.015,z,(.76+.29*sin(t*3.15))*r(.97,1.19)*h*cover)
      if(k%6===0)fern(x,-.011,z,r(.56,.91)*(.58+.42*cover))
      dab(x,z,.39,.32,.74)
    }
  }
  // Fan-shaped ground cover interrupts the ragged shoreline of the
  // taller banks. These patches sit low enough to keep both rails visible.
  for(const [cx,cz,h] of [[-3.59,10.28,.66],[-3.84,7.31,.73],[-3.29,4.26,.52],
    [3.52,7.13,.67],[3.73,3.64,.61],[3.61,-.7,.47]]){
    for(let i=0;i<3;i++){
      const x=cx+r(-.15,.19),z=cz+(i-1)*.38
      fern(x,-.017,z,h*r(.74,1.27))
      tuft(x,-.016,z,h*r(.31,.53),11)
      dab(x,z,.47,.53,.83)
    }
  }
}

// Ferns invade broken joints from alternating sides. Each pocket starts
// at a real slab edge and thins into little shoots along the same crack.
// Coordinates are x, z, main frond size, length along seam and dry fraction.
const pockets=[
  [-2.13,15.8,.59,1,.26], [1.24,14.36,.44,.84,.46],
  [-1.74,12.58,.68,.76,.22], [2.18,11.2,.61,1.12,.16],
  [-1.37,9.84,.51,1.2,.08], [1.67,8.08,.81,1.42,.32],
  [-2.23,7.27,.77,1.62,.47], [-.84,6.92,.37,.83,.12],
  [-1.68,4.63,.75,1.1,.23], [1.53,3.42,.66,1.47,.09],
  [2.44,2.21,.83,.92,.38], [-.93,1.19,.56,1.05,.32],
  [-2.14,-.75,.72,1.3,.14], [1.48,-1.18,.61,.87,.19],
  [2.34,-2.02,.79,1.46,.37], [-1.54,-2.91,.65,1.15,.36],
  [-2.41,-4.48,.62,1.42,.13], [.82,-4.83,.44,1.22,.14],
  [1.97,-6.28,.79,1.05,.28], [-1.62,-7.39,.57,1.2,.12],
  [-2.46,-8.11,.77,1.23,.23], [-.49,-9.47,.42,.92,.33],
  [2.73,-11.84,.64,1.06,.39], [-1.71,-12.68,.84,1.52,.37],
  [1.14,-13.41,.69,1.3,.29], [-.42,-15.33,.72,1.39,.52]
]

export function trackBeds({seams,tuft,plume,fern,rock,dab,r,random}){
  function nearest(x,z){
    let d=Infinity,root
    for(const s of seams){
      for(const axis of [0,1]){
        const u=axis?s.x:min(s.x+s.w,max(s.x,x))
        const v=axis?min(s.z+s.d,max(s.z,z)):s.z
        const gap=(u-x)**2+(v-z)**2
        if(gap<d){d=gap;root=[u,v,axis]}
      }
    }
    return root
  }
  for(const [x,z,size,length,drought] of pockets){
    const [cx,cz,axis]=nearest(x,z)
    const h=size*1.21
    const sign=cx<0?-1:1
    // Passing feet press the inner run of bracken down. Preserve all
    // planting, earth stains and the full-height banks against the rails.
    const trim=.76+.24*smoothstep(abs(cx),1.02,2.18)
    fern(cx,-.016,cz,h*trim)
    dab(cx,cz,.51*h+.11,.48*h+.12,.81)
    for(let j=0;j<12;j++){
      const t=(j+r(-.34,.32))/11,along=length*(t-.51)
      const drift=r(-.112,.16)+.13*sin(7*t)
      const u=cx+(axis?drift:along),v=cz+(axis?along:drift)
      const size=h*(.39+.61*sin(t*Math.PI))
      tuft(u,-.012,v,size*r(.56,.86)*trim,9)
      dab(u,v,.14+size*.25,.12+size*.26,.42)
      if(j===2||j===8)fern(u,-.011,v,h*r(.46,.71)*trim,random()<drought)
      if(j%4===1)rock(u,-.008,v,r(.046,.128),.46)
    }
    // Older stalks gather against the broken rail. A few bent seed heads
    // rise above the new fronds where the view to the King stays open.
    if(h<.65)continue
    for(let j=0;j<11;j++){
      const t=j/10,u=cx+sign*t*(3.47-abs(cx))+r(-.18,.18)
      const v=cz+t*.71*sign+r(-.32,.39)
      const size=h*(.45+.66*t)*r(.68,1.17)
      tuft(u,-.016,v,size,11)
      dab(u,v,.18+.35*size,.16+.31*size,.59)
      if(j===4||j===9)fern(u,-.02,v,size*.74,random()<drought)
      if(j>5&&size>.48)plume(u,-.013,v,size*r(1.08,1.38))
    }
  }
}
