import * as THREE from 'three'

const {PI, sin, cos, min, max, abs}=Math
const TAU=PI*2
const sides=[-1,1]
const clamp=x=>max(0,min(1,x))
const mix=(a,b,t)=>a+(b-a)*t

// Pattern coordinates follow the cuts of cloth, so the ochre motifs turn
// into the folds rather than floating above them. Smooth only the UV seam.
function cut(w,group,color,cols,rows,point,closed=false,reverse=false){
  const pos=[],data=[],tri=[]
  for(let i=0;i<rows;i++){
    for(let j=0;j<=cols;j++){
      const [x,y,z,u,v,shade]=point(i,j/cols)
      pos.push(x,y,z)
      data.push(u,v,shade)
      if(!i||!j)continue
      const d=i*(cols+1)+j,b=d-cols-1
      if(reverse)tri.push(b-1,d-1,b,b,d-1,d)
      else tri.push(b-1,b,d-1,b,d,d-1)
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  g.setAttribute('drape',new THREE.Float32BufferAttribute(data,3))
  g.setIndex(tri)
  g.computeVertexNormals()
  if(closed){
    const n=g.attributes.normal,a=new THREE.Vector3(),b=new THREE.Vector3()
    for(let i=0;i<rows;i++){
      const j=i*(cols+1)
      a.fromBufferAttribute(n,j).add(b.fromBufferAttribute(n,j+cols)).normalize()
      n.setXYZ(j,a.x,a.y,a.z)
      n.setXYZ(j+cols,a.x,a.y,a.z)
    }
  }
  w.part(group,g,color)
}

// Pleats run the full length of each trouser leg. The outer folds carry
// most of the volume. The inner cloth is cut straighter to clear the stride.
const profile=[
  // distance below hip, width, depth, outward drift, fold depth
  [-.048,.054,.062,0,.005],[-.018,.073,.086,.003,.008],
  [.014,.081,.096,.008,.009],[.058,.086,.104,.011,.011],
  [.10,.094,.108,.014,.012],[.162,.101,.113,.018,.013],
  [.228,.105,.114,.019,.014],[.294,.112,.118,.022,.015],
  [.357,.119,.125,.024,.016],[.394,.123,.13,.026,.016],
  [.423,.127,.133,.028,.018],[.435,.129,.135,.028,.018],
  [.447,.13,.136,.029,.017],[.458,.108,.114,.02,.016],
  [.463,.087,.097,.014,.013],[.474,.08,.088,.011,.014],
  [.49,.075,.08,.009,.012],[.503,.068,.073,.005,.011],
  [.514,.064,.072,.002,.009],[.522,.059,.067,0,.005],
  [.534,.057,.056,0,.003],[.541,.049,.053,0,.001]
]
function pleat(s,a,h,offset=0){
  let j=1
  while(j<profile.length-1&&h>profile[j][0])j++
  const p=profile[j-1],q=profile[j]
  const f=clamp((h-p[0])/(q[0]-p[0]))
  const width=mix(p[1],q[1],f),depth=mix(p[2],q[2],f)
  const drift=mix(p[3],q[3],f),amplitude=mix(p[4],q[4],f)
  const cuff=clamp((h-.337)/.12)*(1-clamp((h-.49)/.043))
  const tuck=cuff*cuff
  const outside=sin(a)
  const sweep=7*a+.6*sin(2*a+2.2*h)+.63*sin(3*a-3*h)+.8*h+
    .5*sin(a+6*h+s*.5)+tuck*.77*cos(4*a+9*h)
  const fold=.8*cos(sweep)-.38*cos(2*sweep+.85)+.12*sin(sweep*3+.5)
  const inner=clamp((-.45-outside)*2)
  // Gather the outside of the panels under the lower braid of the sash,
  // then let them flare back out. Keep a little air between the inseams.
  const gatherAtHip=.43*clamp((.12-h)/.15)
  const pinch=1-gatherAtHip*max(0,outside)-.034*inner
  const gather=tuck*(.004*sin(a*8+49*h)+.004*cos(3*a-72*h))
  const crease=amplitude*fold+gather+offset
  const x=s*(drift+outside*(width+crease)*pinch)
  const y=-h+.004*cos(sweep+.4)+tuck*(.019*outside+.009*cos(a*4+s)+.005*sin(91*h-4*a))
  const z=(depth+crease)*cos(a)-.01*sin(h*5.7)
  const light=(.85+.19*fold+.047*sin(9*a-2*h)-.09*tuck)*(1-.37*clamp((.06-h)*24))
  return [x,y,z,a/PI+.5,1-(h+.05)/.605,light*(1-.72*inner)]
}
export function makeHakama(group,s,w){
  cut(w,group,w.cloth,72,profile.length,(i,t)=>pleat(s,t*TAU,profile[profile.length-1-i][0]),true,s<0)
  // Gathered cuffs taper into a narrow bound band just above each pivot.
  w.shell(group,w.dark,[[-.549,.052,.054],[-.534,.064,.065],[-.518,.062,.063]],26,
    (v,a,i)=>{v.y+=.004*sin(4*a+i*.3); v.x*=1+.055*cos(11*a)})
  for(const y of [-.533,-.543]){
    const edge=[]
    for(let i=0;i<25;i++){
      const a=i*TAU/25
      edge.push([.062*sin(a),y+.003*sin(3*a),.063*cos(a)])
    }
    w.cord(group,y<-.54?w.weave:w.dark,edge,.0022,26,4,true)
  }
  // A diagonal pair of turned-back hip flaps on the outer leg only.
  // The cut narrows at the bottom, exposing the gathered primary pleats.
  for(let layer=0;layer<2;layer++){
    w.setPanel(layer+1)
    const lengths=layer?[.202,.198,.184,.161,.131,.094,.058,.026,0,-.032]:
      [.317,.313,.304,.269,.232,.19,.137,.098,.045,.008,-.032]
    cut(w,group,layer?w.cloth:w.dark,32,lengths.length,(i,t)=>{
      const l=lengths[i],q=clamp(l/lengths[0])
      const arc=(.14+.17*layer)*(.54+q)+q**1.8*.72
      const angle=mix(arc,PI-arc*.934,t)+.063*cos(t*PI*2+s*.38)*q
      const h=l-(.004+.043*(2*t-1)**2)*q+.012*sin(t*PI*2.7)*q
      const edge=i===0||i===lengths.length-1||t===0||t===1
      const relief=(.009+.011*layer)*(.37+.63*q)+.008*q*q-(edge?.018:0)
      const v=pleat(s,angle,h,relief)
      v[1]+=.007*sin(angle*2+s*.46)*q
      v[4]=1.09-q*.68
      v[5]*=(edge?.42:i===1||Math.abs(t-.5)===.46875?-1.01:.98)*(1-.35*clamp((.066-l)*19))
      return v
    },false,s<0)
  }
  w.setPanel(0)
}

// The fabric folds over the collar, dipping in the front and rising under
// the knot at the back. Individual lips overlap so these read as one cowl.
export function scarfCollar(chest,w){
  const rows=[
    [.311,.095,.096],[.319,.105,.111],[.327,.108,.111],[.336,.102,.102],
    [.338,.093,.096],[.342,.104,.106],[.35,.107,.109],[.356,.097,.101],
    [.358,.088,.093],[.362,.098,.102],[.369,.098,.101],[.375,.089,.091],
    [.376,.077,.081],[.38,.089,.093],[.387,.089,.091],[.391,.076,.076],
    [.389,.062,.062],[.373,.054,.053]
  ]
  w.shell(chest,w.red,rows,54,(v,a,i)=>{
    const skirt=clamp(1-i/11)
    const skew=.008*sin(a*2+i*.35)+.009*sin(3*a+i*.11)+.003*sin(7*a+i*.2)
    const fold=.034*sin(4*a+.31*i)+.024*cos(8*a+2+.23*i)
    const front=max(0,cos(a))
    // A flatter apron wraps over the two ridges of the chest plates.
    v.y+=.8*skew-.014*cos(a)-.008*front**3*skirt
    v.x*=1+fold+.073*skirt
    v.z*=1+.96*fold+skirt*front*(.17+.48*sin(a)**2)
  })
  w.orb(chest,w.rust,.033,.355,-.094,.043,.041,.046)
  w.cord(chest,w.red,[[.006,.379,-.095],[.033,.371,-.124],[.049,.352,-.119],[.056,.331,-.097]],.014,11,6)
}

// Three flat strips pass over and under one another in a plait. Shaping the
// path itself keeps the weave visible from the follow camera at lower LODs.
function waistRope(g,w,row){
  for(let k=0;k<3;k++){
    const path=[]
    for(let i=0;i<120;i++){
      const a=TAU*i/120,phase=k*TAU/3+7*a+.2*sin(a*2)
      const dip=.017*cos(2*a)-.007*sin(a+.86*row)
      const weave=.008*sin(phase*2+.3)
      path.push([
        (.109+.008*(1-row)+weave)*sin(a),
        -.055+row*.037-dip+.0135*sin(phase)+.005*sin(3*a+row*1.7),
        (.117+weave+.007*cos(2*a))*cos(a)
      ])
    }
    w.cord(g,w.rope,path,.0135,132,6,true)
  }
}
function bindKnot(g,w){
  for(const s of sides){
    w.cord(g,w.rope,[[s*.075,-.043,.112],[s*.038,-.025,.137],
      [s*.011,-.036,.154],[-s*.016,-.074,.153],[-s*.038,-.077,.125]],.015,13,6)
    w.cord(g,w.rope,[[s*.049,-.063,.127],[s*.024,-.081,.154],
      [s*.005,-.069,.158],[-s*.018,-.023,.143],[-s*.019,-.012,.12]],.012,14,6)
  }
  w.cord(g,w.rope,[[-.014,-.008,.123],[.003,-.004,.138],
    [.018,-.014,.153],[.02,-.032,.155],[.006,-.05,.146]],.013,14,6)
  w.orb(g,w.weave,0,-.052,.131,.033,.034,.025)
}
function tassel(g,w,joint,s){
  const size=.94,len=(s>0?.31:.226)*size
  const anchor=joint(g,'Reed • front braid '+(s<0?'R':'L'),s*.026,-.069,.154)
  const half=len*.57
  const link=joint(anchor,anchor.name+' • plait',.006*s,-half,.021)
  const r=.0108*size
  for(let section=0;section<2;section++){
    for(let k=0;k<3;k++){
      const pts=[]
      const start=section?half:0,end=section?len:half
      const n=Math.ceil((end-start)*135)
      for(let i=0;i<=n;i++){
        const h=mix(start,end,i/n)
        const t=(h-start)/(end-start)
        const a=h*42/size+TAU*k/3
        pts.push([s*t*(section?.003:.006)+r*sin(a),-h+start,t*(section?.012:.021)+r*.76*sin(2*a)])
      }
      w.cord(section?link:anchor,w.rope,pts,r,n,5)
    }
  }
  w.orb(link,w.rope,0,0,0,r*1.67,r*1.35,r*1.53,8)
  const base=[s*.003,-len+half,.012]
  const [u,v,b]=base
  for(let i=0;i<3;i++){
    const h=v-.007*i
    w.rod(link,i===0?w.weave:w.rope,[u,h,b],[u,h-.007,b],.020*size,.021*size,10)
  }
  for(let j=0;j<11;j++){
    const a=TAU*j/11,reach=(.084+.005*sin(a*4))*size
    const edge=[u+size*.027*sin(a),v-.012-reach,b+.006+.027*size*cos(a)]
    const start=[u+.011*size*sin(a),v-.016,b+.011*size*cos(a)]
    w.rod(link,w.rope,start,edge,.0055*size,.0087*size,5)
    if(j%2===0)w.cord(link,w.weave,[start,[u+.021*sin(a),v-.048,b+.004+.021*cos(a)],
      [u+.03*sin(a),edge[1]-.006,edge[2]]],.0014,4,3)
  }
  return {anchor,link,s,len}
}

export function makeSash(g,w,joint,unarmed=false){
  const {rod,shell,dark,gold,bronze,iron,black,nickel}=w
  shell(g,dark,[[-.116,.11,.099],[-.073,.111,.111],[-.038,.107,.113],[-.006,.098,.098],[.026,.086,.085]],32,
    (v,a,i)=>{v.y+=.006*sin(2*a+i*.56)-.009*cos(2*a);v.z*=1+.046*sin(9*a)})
  shell(g,w.rust,[[-.071,.106,.112],[-.041,.114,.118],[-.017,.106,.109],[.014,.095,.104]],36,
    (v,a,i)=>{v.y+=.006*sin(a+i*.46)-.015*cos(2*a);v.z*=1+.025*cos(a*6-i)})
  for(let row=0;row<2;row++)waistRope(g,w,row)
  bindKnot(g,w)
  const cords=sides.map(s=>tassel(g,w,joint,s))
  const tassels=cords.map(c=>c.anchor)
  // Short scabbard tucked under the left hip.
  const mount=joint(g,'Reed • scabbard',.157,-.039,.098)
  if(unarmed)return {tassels,mount,cords,waist:g}
  rod(g,bronze,[.117,-.064,.047],[.166,-.061,.064],.02,.012,10)
  rod(g,nickel,[.137,-.055,.063],[.168,-.062,.069],.011,.014,10)
  const along=t=>[.079*t,-.433*t,-.574*t]
  rod(mount,iron,along(0),along(1),.026,.018)
  for(const t of [0,.072,.86,.97]){
    rod(mount,bronze,along(t),along(t+.024),.028-.007*t,.028-.007*t,18)
    rod(mount,gold,along(t+.015),along(t+.019),.029-.007*t,.029-.007*t,18)
  }
  rod(mount,nickel,along(.006),along(-.007),.025,.031,18)
  rod(mount,black,along(-.006),along(-.012),.021,.023,18)
  // A double lip and copper keeper frame the charge light at the hip.
  w.orb(g,iron,.15,-.058,.052,.022,.022,.023)
  for(let i=0;i<7;i++){
    const t=.134+i*.027
    rod(mount,i===1||i===5?bronze:black,along(t),along(t+.017),.026,.025,14)
  }
  for(const s of sides){
    const spine=[.03,.35,.835].map(t=>[.079*t+s*(.026-.008*t),-.433*t,-.574*t])
    w.cord(mount,bronze,spine,.0024,9,5)
    for(const p of spine)w.orb(mount,gold,...p,.0036,.0036,.0036,6)
  }
  return {tassels,mount,cords,waist:g}
}
