import * as T from 'three'

const {sin,cos,PI,min,max,abs,floor}=Math
const {smoothstep,lerp}=T.MathUtils

// A longitudinal, tileable bark pattern. Low frequencies bend the cambium,
// narrower fissures and steps in height catch glancing reflections of the sky.
function wetBark(grain){
  const N=384,at=(x,y)=>(x+N)%N+((y+N)%N)*N
  const source=grain.image.data
  const h=new Float32Array(N*N)
  const rgb=new Uint8ClampedArray(N*N*4),normals=new Uint8ClampedArray(N*N*4)
  // Tileable anisotropic noise. Furrows run along the cambium and only
  // occasionally break across the grain into a raised, weathered scale.
  function noise(x,y,w,d){
    const u=(x+1)*w,v=(y+1)*d
    const a=floor(u),b=floor(v),fx=u-a,fy=v-b
    const i=a%w,j=b%d,k=(i+1)%w,l=(j+1)%d
    const s=fx*fx*(3-2*fx),t=fy*fy*(3-2*fy)
    return lerp(lerp(source[(i+256*j)*4+3],source[(k+256*j)*4+3],s),
      lerp(source[(i+256*l)*4+3],source[(k+256*l)*4+3],s),t)/255
  }
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=at(x,y),s=x/N,t=y/N
    const warp=.085*(noise(s,t,5,4)-.5)+.031*(noise(s,t,14,9)-.5)+.014*(noise(s,t,37,24)-.5)
    const p=s+warp
    const flake=noise(p,t,72,39),grit=noise(p,t,188,114)
    const fiber=noise(p,t,76,8),scale=noise(p,t,31,16)
    const fold=noise(p,t,21,4)
    const ridge=abs(sin(PI*(p*12.0+.33*fold+.13*flake)))
    const depth=smoothstep(.76*ridge+.13*scale+.11*fiber,.12,.47)
    const groove=smoothstep(.54*fold+.27*fiber+.19*flake,.21,.51)
    const salt=source[((x&255)+256*(y&255))*4+3]/255
    const lifted=smoothstep(.64*scale+.24*flake+.12*grit,.32,.68)
    h[i]=.34*depth+.24*groove+.17*lifted+.12*fiber+.13*grit+.07*salt
    const stain=.51+.41*fold+.27*flake
    const wood=max(.027,h[i]-.35)*stain*(.51+.57*groove)
    const lichen=smoothstep(noise(s,t,7,9)*.55+.24*scale+.21*grit,.653,.77)
    rgb[4*i]=7+214*wood+46*lichen
    rgb[4*i+1]=6+188*wood+76*lichen
    rgb[4*i+2]=4+165*wood+12*lichen
    rgb[4*i+3]=255
  }
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=at(x,y)
    const a=(h[at(x-1,y)]-h[at(x+1,y)])*3.24
    const b=(h[at(x,y-1)]-h[at(x,y+1)])*2.81
    const d=127/Math.hypot(a,b,1)
    normals[4*i]=128+a*d;normals[4*i+1]=128+b*d
    normals[4*i+2]=128+d;normals[4*i+3]=255
  }
  function tile(bytes){
    const tex=new T.DataTexture(new Uint8Array(bytes.buffer),N,N)
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.minFilter=T.LinearMipmapLinearFilter
    tex.magFilter=T.LinearFilter
    tex.anisotropy=3
    tex.generateMipmaps=tex.needsUpdate=true
    return tex
  }
  return {map:tile(rgb),normalMap:tile(normals),roughness:.51,metalness:.05,
    color:new T.Color(2.14,2.26,2.32),side:T.DoubleSide}
}

export function orchardTree({V,r,choose,angle,random,colour,layer,solid,grain,
  rock,fern,ivy,moss,spray,canopy}){
  const cambium=solid(wetBark(grain))
  cambium.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      #if NUM_DIR_LIGHTS > 0
        float rim=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),2.8);
        float edgeLight=max(.0,dot(directionalLights[0].direction,normal)+.18);
        float fleck=smoothstep(.08,.63,sampledDiffuseColor.r);
        totalEmissiveRadiance+=vec3(.21,.135,.042)*rim*edgeLight*(.42+fleck);
      #endif
    `)
  }
  const bark=layer('Bole • orchard fig, roots and boughs',cambium)
  const twigs=layer('Bole • branchlets',new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),false)
  const vertical=V(0,1,0)
  const epiphytes=[],rootTips=[]
  // The fourth component is local radius, interpolated between crotches. Broad
  // compression ridges continue from the trunk into its flaring buttresses.
  function branch(rows,sides,steps,tone,wet=0){
    const path=new T.CatmullRomCurve3(rows.map(([x,y,z])=>V(x,y,z)))
    const frames=path.computeFrenetFrames(steps,false)
    const length=path.getLength()
    const uvCount=max(1,Math.round(rows[0][3]*2.4))
    const spots=Array.from({length:6},()=>[r(.09,.94),angle(),r(.055,.142)])
    const phase=angle(),shade=colour(tone)
    let prev,coarse
    for(let i=0;i<=steps;i++){
      const t=i/steps,u=path.getUtoTmapping(t),k=u*(rows.length-1)
      const index=min(rows.length-2,floor(k)),a=k-index
      const radius=lerp(rows[index][3],rows[index+1][3],a)
      const center=path.getPoint(u)
      const n=frames.normals[i],b=frames.binormals[i]
      let first
      for(let j=0;j<=sides;j++){
        const theta=2*PI*j/sides
        const phi=theta+phase+.35*sin(t*5+phase)+.48*t
        const squeeze=.86+.09*sin(8*t+phase)
        const radial=n.clone().multiplyScalar(cos(theta)).addScaledVector(b,sin(theta)*squeeze)
        let ridge=.086*sin(3*phi)+.075*cos(5*phi+t*4)+.036*sin(9*phi-13*t)
        ridge+=.043*sin(2*theta-33*t+phase)+.04*sin(13*theta+41*t)
        for(const [h,m,size] of spots){
          const d=(t-h)/size,l=1-cos(theta-m)
          ridge+=.22*Math.exp(-d*d-l*9)
        }
        const p=center.clone().addScaledVector(radial,radius*(1+ridge))
        const exposed=radial.y*.48+.24*sin(5*phi+13*t)+.23*sin(12*theta-45*t)
        const cover=wet*smoothstep(exposed,.06,.68)
        const c=shade.clone().multiplyScalar(max(.29,.81+ridge*1.93+.11*cos(phi*18+7*t)))
        c.lerp(colour(0x635f17,1+radial.y*.27),cover)
        const key=bark.vertex(p,c,uvCount*j/sides+.19*sin(11*t+phase),t*length*.57+phase)
        if(!j)first=key
        if(j<sides&&wet>0&&cover>.53&&random()<.15)moss(p,radial,r(.175,.423),5)
        if(j<sides&&radial.z>.18&&p.y>.62&&p.y<5.8&&radius>.21&&
          sin(j*12.51+i*31.2+phase)>.928&&cos(phase+i*.123+j*.21)>.14)
          epiphytes.push([p,radial])
      }
      if(i)for(let j=0;j<sides;j++)bark.quad(prev+j,prev+j+1,first+j+1,first+j)
      if(i===0){coarse=first}
      else if(i%2===0||i===steps){
        const low=[]
        for(let j=0;j<sides;j+=sides>=10?2:1){
          const k=min(sides,j+(sides>=10?2:1))
          low.push(coarse+j,coarse+k,first+j,coarse+k,first+k,first+j)
        }
        bark.simplify(6*sides*(first-coarse)/(sides+1),...low)
        coarse=first
      }
      prev=first
    }
    return path
  }
  const trunk=branch([
    [9.73,-1.17,3.05,2.19],[9.69,.75,3.04,1.62],[9.98,1.64,3.11,1.18],
    [10.22,2.61,3.02,.958],[10.03,3.34,2.71,.839],[9.61,4.06,2.43,.694],
    [8.73,4.65,2.36,.567],[8.12,4.95,2.09,.496],[7.08,5.19,1.4,.416],
    [5.98,5.14,.84,.261],[5.04,5.34,.91,.18],[4.28,5.29,.65,.111],
    [3.81,5.62,.63,.066],[3.31,5.88,.38,.018]
  ],42,77,0x533823,1)
  // Roots grip the edge of the platform, spread around the rocks and branch
  // again into hairline offshoots under the grass.
  for(let i=0;i<11;i++){
    const dz=(i-5)*.96+r(-.36,.36)
    const scale=(1-abs(dz)*.087)*(.84+.25*cos(i*3.09))
    const endX=r(3.48,5.4)+abs(dz)*.31
    const endZ=2.95+dz*1.37
    const base=trunk.getPointAt(r(.189,.307))
    const foot=V(8.38+r(-.31,.26),r(.7,1.46),3.08+dz*.43)
    const toe=V(endX+.41,.16,endZ+r(-.62,.47))
    const middle=V((foot.x+toe.x)*.5+r(-.52,.52),r(.18,.72),3.11+dz*.96+.48*sin(i*2.3))
    const root=branch([
      [...base.toArray(),.52*scale],[9.48,r(1.58,2.01),3.1+dz*.23,.68*scale],
      [...foot.toArray(),.41*scale],[...middle.toArray(),.29*scale],
      [...toe.toArray(),.11*scale],[endX,-.1,endZ,.024]
    ],12,18,choose([0x402b1b,0x503826,0x4f3b2c]),.96)
    for(let j=0;j<2;j++){
      const start=root.getPointAt(.42+j*.17),z=start.z+r(-1.48,1.38)
      rootTips.push(start)
      branch([[...start.toArray(),.163],[start.x-.43,start.y+.036,start.z-.24,.096],
        [max(3.29,start.x-.9),.12,z,.047],[max(3.23,start.x-1.47),-.08,z+.06,.008]],
        6,8,0x473221,.5)
    }
  }
  for(let i=0;i<78;i++){
    const z=r(-2,8),x=r(5.9,12)
    const size=r(.26,1.22)
    const y=-.36+min(1.48,max(0,x-5.9)*.27)*max(0,1-abs(z-2.96)*.148)
    rock(x,y,z,size)
    if(i%3===0)fern(x,y+size*.39,z,r(.24,.49))
  }
  const row=(x,y,z,radius)=>[x,y,z,radius]
  const boughs=[
    [row(9.93,3.17,2.76,.51),row(9.38,4.35,2.41,.395),row(9.23,5.66,2.36,.31),row(8.67,6.73,1.73,.23),row(8.62,8.18,.79,.14),row(7.97,9.25,.52,.023)],
    [row(9.66,3.94,2.54,.45),row(10.45,4.67,2.31,.31),row(10.92,5.49,2.19,.24),row(11.54,5.92,1.92,.14),row(12.27,6.76,1.48,.055),row(13.41,6.94,1.12,.012)],
    [row(9.97,3.65,2.32,.393),row(9.41,4.12,1.47,.277),row(8.85,4.39,.47,.215),row(8.04,4.59,-.71,.14),row(7.11,4.61,-1.32,.084),row(6.27,4.33,-2.73,.011)],
    [row(9.41,4.22,2.5,.32),row(8.81,4.87,3.15,.226),row(8.71,5.63,3.62,.192),row(8.12,6.5,4.31,.146),row(7.59,6.84,4.86,.089),row(6.31,7.22,5.65,.022)],
    [row(8.3,4.91,2.13,.235),row(7.59,5.61,1.75,.199),row(6.94,6.59,1.09,.12),row(6.12,6.76,.36,.064),row(5.32,7.43,.1,.015)],
    [row(7.15,5.19,1.41,.236),row(6.59,4.87,.78,.164),row(5.54,4.79,.44,.114),row(5.02,4.55,-.11,.079),row(4.13,4.27,-.71,.038),row(3.43,4.43,-.93,.009)],
    [row(6.13,5.14,.93,.173),row(5.68,5.52,.47,.126),row(5.39,6.31,.23,.091),row(4.54,6.77,-.16,.051),row(4.11,7.19,-.28,.009)],
    [row(7.05,5.12,1.47,.213),row(6.84,5.49,2.34,.15),row(6.19,5.74,2.89,.089),row(5.64,5.69,3.36,.051),row(5.02,6.18,3.51,.012)]
  ]
  const branches=boughs.map((rows,i)=>branch(rows,i<4?13:10,21,0x4c3121,.76))
  branches.push(trunk)

  function twig(a,b,radius,tip,c){
    const d=b.clone().sub(a).normalize()
    const n=d.clone().cross(abs(d.y)<.93?vertical:V(0,0,1)).normalize()
    const basis=d.clone().cross(n)
    let first
    for(const [p,s] of [[a,radius],[b,tip]])for(let i=0;i<3;i++){
      const phi=i*2*PI/3
      const q=p.clone().addScaledVector(n,s*cos(phi)).addScaledVector(basis,s*sin(phi))
      const k=twigs.vertex(q,c)
      first??=k
    }
    for(let j=0;j<3;j++){
      const next=(j+1)%3
      twigs.quad(first+j,first+next,first+next+3,first+j+3)
    }
  }

  function plume(a,b,stain,small,scale=1){
    const d=b.clone().sub(a).normalize()
    const size=(small?.224:.339)*scale
    const n=d.clone().cross(abs(d.y)<.92?vertical:V(0,0,1)).normalize()
    const m=d.clone().cross(n)
    const count=small?4:7
    const phase=angle()
    for(let j=0;j<count;j++){
      const phi=phase+j*2.4
      const length=size*r(.55,1.24)
      const span=m.clone().multiplyScalar(cos(phi)).addScaledVector(n,sin(phi))
      const out=m.clone().multiplyScalar(-sin(phi)).addScaledVector(n,cos(phi))
      const start=a.clone().lerp(b,(j+.75)/count)
      const end=start.clone().addScaledVector(d,length*.47).addScaledVector(out,length*r(.54,1.08))
      end.y-=r(.014,.083)
      const c=colour(stain,r(.45,1.48))
      const single=small&&j===3
      spray(canopy,start,end,span.multiplyScalar(length*(single?.21:.5)),c,
        single?choose([4,5,6]):choose([0,1,2,3,12,13]),.126,r(.017,.039),j%3!==2)
    }
  }
  const autumn=[0xe9922c,0x974110,0xd96611,0xe28a2e,0xba4d11,0x84340e,0xb76d19,0xd66314]
  for(const stem of branches){
    const isTrunk=stem===trunk
    const count=isTrunk?12:9
    const phase=angle()
    for(let i=0;i<count;i++){
      const t=lerp(isTrunk?.514:.264,.98,(i+.25)/count)
      const origin=stem.getPointAt(t)
      const forward=stem.getTangentAt(t)
      const theta=phase+2.399*i
      const delta=V(cos(theta),r(-.45,1.01),sin(theta)).addScaledVector(forward,r(.43,1.41))
      delta.normalize().multiplyScalar(r(.81,1.74))
      const mid=origin.clone().addScaledVector(delta,.47).add(V(.044,r(-.18,.13),-.061))
      const end=origin.clone().add(delta)
      // Keep the lower crown clear of the duel and the King's airborne silhouette.
      if(end.y<3.91)end.y=3.91+random()*.23
      end.x+=(1-smoothstep(end.y,4.2,5.99))*(1-smoothstep(end.x,3.49,5.51))*.92
      end.x=max(end.x,3.57+.31*sin(theta))
      const c=colour(choose([0x422719,0x513220,0x402b19]))
      const size=lerp(.021,.079,1-t)
      twig(origin,mid,size,size*.64,c)
      twig(mid,end,size*.64,.012,c)
      const stain=choose(autumn)
      plume(mid,end,stain,false)
      for(let j=0;j<4;j++){
        const a=j===0?origin.clone().lerp(mid,.74):mid.clone().lerp(end,r(.04,.97))
        const direction=theta+2.39*j
        const stop=a.clone().add(V(.58*cos(direction),r(-.33,.48),.57*sin(direction))).addScaledVector(delta,.21)
        stop.y=max(3.8,stop.y)
        stop.x=max(stop.x,3.93+.37*sin(direction)-.61*smoothstep(stop.y,4.86,5.79))
        const bend=a.clone().lerp(stop,.67).add(V(.074,r(-.08,.074),.025))
        twig(a,bend,.021,.011,c)
        twig(bend,stop,.012,.004,c)
        plume(a,bend,stain,true)
        plume(bend,stop,random()<.37?choose(autumn):stain,false)
      }
    }
  }
  for(let i=0;i<14;i++){
    const p=trunk.getPointAt(r(.29,.67))
    ivy(p,r(.61,1.68),false,.68)
  }
  for(const p of rootTips){
    const base=p.clone().add(V(-.14,.15,.043))
    const z=p.z+r(-.89,.88)
    const end=V(max(3.37,p.x-r(1.21,2.6)),.015,z)
    const wrist=base.clone().lerp(end,.5).add(V(.14,r(-.12,.061),r(-.26,.26)))
    branch([[...p.toArray(),.071],[...base.toArray(),.064],[...wrist.toArray(),.041],
      [end.x+.32,.099,z+r(-.12,.12),.028],[...end.toArray(),.003]],5,7,0x342514,.4)
    moss(base,vertical,r(.173,.36),6)
  }
  for(const [p,n] of epiphytes){
    const tip=p.clone().addScaledVector(n,.046)
    moss(tip,n,r(.09,.265),5)
    if(random()<.16)ivy(tip,r(.19,.55),false,.6)
  }
  // Long aerial roots following the bark. Some dead ones lose the host
  // at the first fork, which gives the arch a finer, broken silhouette.
  for(let j=0;j<24;j++){
    const t0=r(.22,.58),t1=min(.79,t0+r(.17,.44))
    const angle=1.73+j*2.39,phase=r(.23,3.1)
    const radius=r(.018,.048)
    const path=[]
    for(let k=0;k<=9;k++){
      const t=k/9
      const u=lerp(t0,t1,t)
      const origin=trunk.getPointAt(u),direction=trunk.getTangentAt(u)
      const n=direction.clone().cross(V(0,0,1)).normalize()
      const b=n.clone().cross(direction).normalize()
      const theta=angle+1.77*t+.497*sin(t*6.3+phase)
      const width=lerp(1.04,.185,(u-.22)/.57)*(.92+.066*cos(theta*4))
      origin.addScaledVector(n,cos(theta)*width).addScaledVector(b,sin(theta)*width)
      if(k===0||k===9)origin.lerp(trunk.getPointAt(u),.242)
      path.push([...origin.toArray(),radius*(1-.78*t)])
    }
    const cord=branch(path,5,13,choose([0x3b2417,0x594227,0x3f2e1b]),.37)
    if(j%3===0)ivy(cord.getPointAt(.43),r(.58,1.99),false,.61)
  }

  // An older tier of spreading boughs wraps the open side of the tree.
  // Anchor the forks to actual points on the original cambium. In particular
  // the pair tipped over the track read edge-on from the approach but have
  // enough depth to frame the King in the reverse and leap views too.
  const offshoot=(host,t,radius,...tips)=>
    branch([[...host.getPointAt(t).toArray(),radius],...tips],9,16,0x50351f,.63)
  const crown=[
    offshoot(trunk,.525,.36,[7.64,5.7,1.21,.28],[6.34,6.07,.36,.19],[4.18,6.29,-.44,.12],[2.44,6.63,-.18,.066],[.64,6.87,.18,.017]),
    offshoot(branches[2],.52,.16,[7.85,5.19,-1.36,.15],[6.24,5.46,-2.27,.092],[4.71,5.23,-3.23,.069],[3.52,4.81,-3.76,.024]),
    offshoot(branches[0],.57,.19,[8.8,6.93,1.86,.17],[7.7,7.92,2.2,.124],[6.33,8.12,2.04,.077],[4.3,8.4,1.5,.013]),
    offshoot(branches[1],.33,.24,[10.2,5.67,2.52,.17],[10.47,7.07,2.89,.121],[11.57,7.91,2.49,.07],[13,8.69,2.46,.018]),
    offshoot(branches[0],.74,.16,[8.21,7.87,.53,.125],[8.37,8.97,-.4,.087],[9.76,9.66,-1.06,.052],[10.94,9.82,-1.76,.015]),
    offshoot(branches[3],.51,.158,[8.57,6.23,4.53,.112],[9.02,6.75,5.67,.067],[10.78,7.64,6.51,.015]),
    offshoot(branches[1],.49,.185,[11.66,5.16,2.17,.144],[12.7,5.59,3.29,.093],[14.1,6.51,3.48,.023])
  ]
  // Broad umber infill shades the forks. A thinner, more transparent layer
  // of individual copper sprays catches light at the ends of the fingers.
  for(const [index,stem] of crown.entries()){
    const count=index===0?16:11
    const phase=angle()
    for(let j=0;j<count;j++){
      const u=.21+.77*(j+.68)/count
      const origin=stem.getPointAt(u)
      const theta=phase+j*2.4
      const along=stem.getTangentAt(u)
      const reach=r(.75,1.77)
      const dir=V(cos(theta),r(-.33,.68),sin(theta)).addScaledVector(along,.31).normalize()
      const end=origin.clone().addScaledVector(dir,reach)
      const joint=origin.clone().lerp(end,.58).add(V(.046,r(.06,.25),-.032))
      const wood=colour(0x462b1b,r(.53,1.24))
      twig(origin,joint,.043,.028,wood)
      twig(joint,end,.029,.009,wood)
      const paint=choose([0xc3671b,0x984317,0xa4470f,0x733211])
      const rim=choose([0xd56311,0xf49c34,0xe57819,0xac4418,0xe6811e])
      plume(origin,joint,paint,false,1.32)
      plume(joint,end,rim,false,1.24)
      for(let k=0;k<4;k++){
        const a=joint.clone().lerp(end,k*.31)
        const t=theta+2.4*k
        const b=a.clone().addScaledVector(dir,.39).add(V(.58*cos(t),r(-.44,.69),.58*sin(t)))
        const mid=a.clone().lerp(b,.48).add(V(.03,.12,.04))
        twig(a,mid,.019,.01,wood)
        twig(mid,b,.011,.003,wood)
        plume(a,mid,k<2?paint:rim,true,1.24)
        plume(mid,b,k===0?choose(autumn):rim,false,1.3)
      }
    }
  }
  // Climbing ferns and a few strands of wild grape have taken hold along
  // the shoulders, so the drapes continue across the transition to timber.
  for(const [host,u,reach] of [[trunk,.37,2.23],[trunk,.49,2.67],[trunk,.61,1.42],
    [branches[1],.42,2.38],[branches[2],.54,1.82],[branches[3],.47,2.12]]){
    for(let j=0;j<6;j++){
      const p=host.getPointAt(u+r(-.042,.058))
      p.z+=r(.03,.25)
      moss(p,vertical,.52,7)
      ivy(p,reach*r(.49,1.16),false,r(.75,1.24))
    }
  }
}
