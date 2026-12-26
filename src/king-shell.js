import { Vector3 } from 'three'

const V=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const {sin,cos,PI}=Math
const dark=0x362d25,iron=0x5a4f44,lip=0x99764b
const mix=(a,b,t)=>a+(b-a)*t
const clamp=t=>Math.min(1,Math.max(0,t))

// Irregular station spacing controls where the old sheet has buckled.
// Read each section from the leading edge, over the crown and down the
// back. The cut between stations 6 and 7 separates the pump cover from
// the two swinging shoulder guards. Their ends return around the bearing.
const sections=[
  // Half width, nose reach & height, striped & plain crowns, rear reach & height
  [0,    .929, .152,.341,.341,-.609,.047],
  [.089, .915, .132,.346,.374,-.627,.038],
  [.172, .881, .079,.319,.43, -.652,.061],
  [.247, .825,-.024,.289,.462,-.673,.014],
  [.334, .781,-.062,.261,.484,-.68,-.025],
  [.486, .723,-.024,.239,.451,-.673,-.011],
  [.627, .594,-.092,.204,.316,-.59,-.048],
  [.765, .404, .046,.309,.282,-.43, .029],
  [.854, .483, .078,.402,.339,-.518,.074],
  [1.007,.512, .078,.453,.401,-.539,.093],
  [1.118,.469, .073,.417,.37, -.498,.092],
  [1.212,.383, .108,.355,.325,-.447,.139],
  [1.28, .312, .13, .285,.257,-.349,.16],
  [1.32, .194, .149,.197,.197,-.219,.148]
]

function sample(keys,t) {
  const j=Math.max(0,Math.min(keys.length-2,Math.floor(t)))
  const a=keys[j],b=keys[j+1],prev=keys[j-1]||a,next=keys[j+2]||b
  const s=clamp(t-j),one=1-s
  return a.map((v,i)=>mix(v,b[i],s*s*(3-2*s))+
    .5*one*s*(one*(b[i]-prev[i])-s*(next[i]-v)))
}

// Give a turned metal edge some thickness without forcing another draw.
// Wear on the *inside* return is dark, with only a rolled outer edge.
function hem(h,path,width,flip) {
  let last
  for(const {point:p,normal} of path) {
    const a=p.clone().addScaledVector(normal,-width*.24)
    const b=p.clone().addScaledVector(normal,-width)
    if(last) {
      const [v,w,x]=last
      if(flip){
        h.quad(p,v,w,a,lip,4,.71)
        h.quad(a,w,x,b,dark)
      }else{
        h.quad(v,p,a,w,lip,4,.71)
        h.quad(w,a,b,x,dark)
      }
    }
    last=[p,a,b]
  }
}

// The plain side peaks under the exhaust. The striped side peaks over the
// bearing and curls over the return hoses. Leave room for the hatch inboard.
function shape(d,u,t){
  const [x,z,front,striped,plain,back,rear]=sample(sections,u)
  const crown=d>0?striped:plain
  const outboard=clamp((u-6)/2)
  const crest=mix(.01+.086*sin(u*.427-.7),-.084,outboard)
  const [y,depth]=sample([
    [front,z],
    [mix(front,crown,.441),z*.826],
    [mix(front,crown,.791),z*.537],
    [crown,crest],
    [mix(rear,crown,.82+.048*outboard),back*.52],
    [mix(rear,crown,.53+.039*outboard),back*.837],
    [rear,back]
  ],t)
  const end=clamp((u-9)/4)
  const buckle=clamp(u*.5)*(.006*sin(2.02*u+1.9*t)+.004*sin(3.15*t-2*d*u)+.003*cos(7*u+t))
  // The lip has torn in a few places along the panel joins. Fade the
  // kinks back into the sheet before they reach the crown.
  const tear=(at,spread)=>clamp(1-Math.abs(u-at)/spread)
  const chip=clamp(1-t)*(.018*tear(d>0?7.33:9.67,.45)+.012*tear(d>0?10:4.33,.32))
    +clamp(t-5)*(.024*tear(d>0?10.33:7.67,.41)+.017*tear(d>0?11.67:10.67,.31))
  return V(d*(x+(.048-.033*sin(PI*t/6))*end+.009*sin(2*t+u)*clamp(u)),
    y+buckle+chip+.014*clamp((u-5)/2)*sin(PI*t/6),
    depth+.006*sin(2*t+1.1*u)*clamp(u)+chip*(t<3?-1:1))
}

// Use actual vertices on the folded edge to root the moving strands.
export const shellRim=(d,i,depth=6)=>shape(d,i/3,depth)
// The straight through-shaft is horizontal in shell space. Both the arm IK
// and the decorative guard pivot about its centre.
export const socket=d=>V(.996*d,-.052,.024)

export function shroud(h,guard,d){
  const loft=(u,t)=>{
    const point=shape(d,u,t)
    const normal=shape(d,u+.041,t).sub(shape(d,u-.041,t)).cross(
      shape(d,u,t+.041).sub(shape(d,u,t-.041))).normalize().multiplyScalar(d)
    if(u===0)normal.setX(0).normalize()
    return {point,normal}
  }
  const edge=[]
  for(let j=0;j<=18;j++){
    const v=j/3
    const row=[]
    for(let i=0;i<=39;i++){
      const u=i/3
      const {point,normal}=loft(u,v)
      const boundary=i===39||i===18||i===21||j===0||j===18
      const wear=boundary?.52:.047+.064*sin(.82*i+.31*j)**2
      row.push({point,normal,color:i<19?0x596665:d===1?0x636f6c:0x536368,
        coat:d===1&&i>20?5:0,wear})
    }
    edge.push(row)
  }
  const cowl=edge.map(row=>row.slice(0,19)),pauldron=edge.map(row=>row.slice(21))
  for(const [part,skin] of [[h,cowl],[guard,pauldron]]) {
    part.sheet(skin,d<0)
    hem(part,skin[0],.042,d>0)
    hem(part,skin[18],.042,d<0)
    hem(part,skin.map(r=>r.at(-1)),.047,d>0)
  }
  hem(guard,pauldron.map(r=>r[0]),.046,d<0)
  // A rolled liner turns into a black felt gasket around the cavity. No
  // triangle spans the hollow where the upper ram passes on the upswing.
  const lining=pauldron.map(row=>row.map(({point,normal})=>({
    point:point.clone().addScaledVector(normal,-.042),
    normal:normal.clone().negate(),color:0x332f2b,coat:4,wear:.076
  })))
  guard.sheet(lining,d>0)
  for(const [part,col,ax,direction] of [[h,18,.605,d],[guard,21,.773,-d]]){
    const anchor=V(d*ax,.032,.02)
    for(let i=1;i<edge.length;i++){
      const a=edge[i-1][col].point,b=edge[i][col].point
      const inset=v=>v.clone().lerp(anchor,.19)
      if(direction>0)part.quad(b,a,inset(a),inset(b),iron,4,.37)
      else part.quad(a,b,inset(b),inset(a),iron,4,.37)
      if(part===h){
        if(d>0)part.facet(inset(b),inset(a),anchor,dark)
        else part.facet(inset(a),inset(b),anchor,dark)
      }
    }
  }

  // All fittings use the same triangle diagonal as the actual casting.
  // Evaluating the ideal loft separately can leave a fastener floating over
  // a dent or a pipe end cutting through the raised side of a lap seam.
  function surface(u,v){
    const i=Math.min(38,Math.floor(u*3)),j=Math.min(17,Math.floor(v*3))
    const a=u*3-i,b=v*3-j
    const p=edge[j][i],q=edge[j+1][i+1],r=a>b?edge[j][i+1]:edge[j+1][i]
    const at=k=>p[k].clone().multiplyScalar(1-Math.max(a,b))
      .addScaledVector(q[k],Math.min(a,b)).addScaledVector(r[k],Math.abs(a-b))
    return {point:at('point'),normal:at('normal').normalize()}
  }
  function mount(u,v,r,height){
    const {point,normal}=surface(u,v)
    const seat=s=>point.clone().addScaledVector(normal,s)
    h.pipe(seat(-.021),seat(.008),r*1.36,dark,r*1.22,10)
    h.pipe(seat(.006),seat(height),r*1.07,iron,r,8)
    h.pipe(seat(height-.007),seat(height+.002),r*1.04,lip,r,8)
    return seat(height-.011)
  }
  if(d<0){
    // Three recessed vent rails with a pressed foot at either end.
    for(const u of [4.12,4.94,5.76]){
      const a=mount(u,1.401,.023,.022),b=mount(u,2.351,.023,.022)
      h.pipe(a,b,.016,iron,.016,9)
      h.stud(b,V(0,1,0),.011)
    }
  }else{
    for(const [u,x] of [[4.88,.463],[5.911,.611]]){
      const p=mount(u,1.94,.042,.062)
      h.cable([p,p.clone().add(V(0,.058,-.024)),V(x+.037,.394,.25),V(x+.056,.41,.044)],.019,iron)
    }
    for(let i=0;i<4;i++){
      const x=.105+i*.139,p=mount(.59+i*1.25,2.224,.023,.023)
      h.cable([V(x,.44,.107),V(x-.022,.473,.174),V(x-.047,.452,.238),p],.013,i%2?0x242124:lip,12)
    }
  }

  // A few irregular lap seams run from the front lip into the top casting.
  // Recessed backing and a thin raised edge catch different light.
  function seam(part,line,steps,fasteners){
    const strip=[[],[],[]]
    for(let i=0;i<=steps;i++){
      const [u,v]=line(i/steps),{point,normal}=surface(u,v)
      const next=shape(d,...line((i===steps?i-1:i+1)/steps))
      const dir=next.sub(point).normalize().multiplyScalar(i===steps?-1:1)
      const cross=V().crossVectors(dir,normal).normalize()
      for(const [j,w] of [-.009,.001,.007].entries()){
        strip[j].push({point:point.clone().addScaledVector(cross,w).addScaledVector(normal,j===1?.009:.003),
          normal:normal.clone().addScaledVector(cross,j===1?.24:-.105).normalize(),
          color:j===0?0x35281f:j===1?0x594332:0x6c685c,coat:4,wear:j===1?.26:.042})
      }
      if(fasteners.includes(i))part.stud(point.clone().addScaledVector(cross,.019),normal,.012)
    }
    part.sheet(strip,true)
  }
  seam(h,t=>[5.71+.137*sin(3*t+.16*d),t*6],18,[1,3,6,12,16])
  seam(h,t=>[2.99+1.75*t+.384*sin(6*t),6*t],19,[1,4,7,11,17])
  seam(guard,t=>[7.24+.147*sin(5*t),6*t],17,[1,5,9,12,16])
  seam(guard,t=>[9.53+2.13*t-.631*sin(t*5.33),6*t],19,[1,6,12,18])
  seam(h,t=>[.001+5.81*t,1.21+.644*t+.109*sin(6.1*t)],16,[4,11])
  if(d<0){
    // The plain shoulder was repaired with a second, angular pressing.
    // Three short vanes sit under the folded step. Keep its yellow witness
    // stripe narrower than the faded double warning on the other shoulder.
    const seat=(u,v,height)=>{
      const {point,normal}=surface(u,v)
      return point.addScaledVector(normal,height)
    }
    const band=(v,lo,hi,y,z)=>[
      seat(lo,v,y),seat(hi,v,z)
    ]
    const cover=[
      band(.66,7.51,10.67,.047,.056),
      band(.81,7.23,11.21,.064,.075),
      band(1.451,7.24,11.44,.063,.083),
      band(1.96,7.481,11.374,.041,.058),
      band(2.159,7.523,10.788,.037,.034)
    ]
    // Split the straight edge into facets across the curved base.
    const patch=cover.map(([a,b])=>[a,a.clone().lerp(b,.483).add(V(0,.023,.037)),b])
    const flanged=(p,q)=>{
      const foot=v=>v.clone().add(V(0,-.051,-.093))
      guard.quad(p,q,foot(q),foot(p),0x27211a)
      guard.pipe(p,q,.009,lip,.009,7)
    }
    for(let i=0;i<patch.length;i++){
      const row=patch[i],prev=patch[i-1]
      if(i===0||i===patch.length-1){
        const [a,b,c]=i===0?[...row].reverse():row
        flanged(a,b);flanged(b,c)
      }
      if(!prev)continue
      for(let j=0;j<2;j++){
        const a=prev[j],b=prev[j+1],c=row[j+1],e=row[j]
        guard.quad(a,e,c,b,j?0x525d60:0x626966,0,i===1?.33:.074)
      }
      flanged(prev[0],row[0]);flanged(row[2],prev[2])
    }
    const lipPoint=(t,idx=0)=>t<.5?patch[idx][0].clone().lerp(patch[idx][1],t*2):
      patch[idx][1].clone().lerp(patch[idx][2],t*2-1)
    for(const t of [.088,.453,.581,.931]){
      const p=lipPoint(t,1)
      guard.stud(p,V(-.173,.397,.884),.014)
    }
    for(let i=0;i<3;i++){
      const a=lipPoint(.169),b=lipPoint(.899)
      a.add(V(0,-.025-i*.026,-.014-i*.009))
      b.add(V(0,-.025-i*.026,-.014-i*.009))
      guard.pipe(a,b,.008,i===1?0x554330:iron,.007,6)
    }
    for(const start of [.286,.532]){
      for(let i=1;i<4;i++){
        const t=start-.129*(i-1)
        const p=(s,j)=>lipPoint(s,j).add(V(0,.004,.008))
        guard.quad(p(t,i),p(t-.129,i+1),p(t+.003,i+1),p(t+.132,i),0xc09640,0,.329)
      }
    }
  }
  for(const u of [.61,1.7,3.33,4.81,5.68,7.42,8.39,9.16,10.51,11.55,12.641]) {
    for(const t of [.133,5.856]){
      const {point,normal}=surface(u,t)
      const part=u>6?guard:h
      part.stud(point,normal,.0111)
    }
  }
  // The underside is a soot-stained inset. The outer edge is torn back
  // far enough to show the pressure ram, retaining rings and the seal.
  const contour=[...cowl[0],...cowl.slice(1).map(row=>row.at(-1)),...cowl[18].slice(0,-1).reverse()]
  for(let i=1;i<contour.length;i++){
    const a=contour[i-1],b=contour[i]
    const inside=p=>p.point.clone().addScaledVector(p.normal,-.039)
    const lower=p=>V(p.x*.87,-.117-.061*sin(3.4*p.x),p.z*.617)
    const v=inside(a),w=inside(b)
    if(d<0)h.quad(v,w,lower(w),lower(v),dark)
    else h.quad(w,v,lower(v),lower(w),dark)
  }
}

// A colony of broken bracket fungus nests in the dark seam over the left
// arm. Each frilled shelf has a pale growth edge and an umber underside.
export function shelfGrowth(h) {
  const tiers=[
    [.522,.193,.575,.091,.142],[.574,.161,.603,.097,.148],
    [.502,.118,.652,.086,.127],[.617,.089,.634,.111,.136],
    [.474,.052,.69,.093,.113],[.551,.021,.671,.071,.126],
    [.448,-.017,.672,.065,.105],[.626,-.045,.639,.069,.119]
  ]
  for(const [j,[x,y,z,w,depth]] of tiers.entries()){
    const root=V(x,y-.046,z-.031)
    const tip=V(x+.013,y+.009,z+.014)
    let last
    for(let i=0;i<=22;i++){
      const a=PI*(i/22-.5),s=sin(a),c=cos(a)
      const flare=.915+.098*sin(7*a+13*j)+.039*sin(18*a-j)+.059*cos(11*a+8*j)
      const p=V(x+w*s*flare,y-.018+.005*sin(5*a+j)+.009*sin(a*2+j),z+depth*c*flare)
      const shoulder=tip.clone().lerp(p,.55).addScaledVector(V(0,1,0),.008)
      const lip=p.clone().add(V(-.006*s,-.012+.003*sin(j*4+9*a),-.008*c))
      if(last){
        h.facet(tip,last[2],shoulder,j%2?0x50301c:0x342112,7)
        h.quad(last[2],last[0],p,shoulder,j%2?0x704120:0x53331c,7)
        h.quad(last[0],last[1],lip,p,0xe1ba80,7)
        h.facet(root,lip,last[1],0x381f11,7)
      }
      last=[p,lip,shoulder]
    }
  }
}

// Tapered outer guard and a separate wrist cuff. Keep the inner elbow open
// and notch the leading rim so the rods and the dark vent remain visible.
export function sleeve(h,d){
  // Turn a sleeve edge inwards through a round bead and close it against a
  // dark insulating sleeve. The liner follows the real rim, including the
  // chipped cutaway over the elbow and the irregular wrist scallops.
  function rolled(path,top,cuff){
    const dir=top?1:-1,bead=cuff?.009:.013
    const rows=[]
    for(let i=0;i<=5;i++){
      const phase=i*PI/5
      rows.push(path.map(({point,normal})=>{
        const side=V(normal.x,0,normal.z).normalize()
        const rim=point.clone().addScaledVector(side,(cos(phase)-1)*bead)
        rim.y+=dir*sin(phase)*bead
        const n=side.multiplyScalar(cos(phase)).setY(dir*sin(phase))
        return {point:rim,normal:n,color:i<2?0x514334:i<4?0x382e24:0x211d1a,coat:4,wear:i===1?.38:.071}
      }))
    }
    // Seat the base into the central ram, leaving a raised, dark seal.
    rows.push(...[.43,1].map(f=>path.map(({point,normal})=>{
      const r=Math.hypot(point.x,point.z)
      const radius=cuff?.124:top?.094:.148
      const p=point.clone().multiplyScalar(mix(r-2*bead,radius,f)/r)
      p.y=point.y-dir*(cuff?.034:.061)*f
      const n=V(-normal.x,dir*.64,-normal.z).normalize()
      return {point:p,normal:n,color:f===1?0x171717:0x312b24,coat:f===1?1:4,wear:.08}
    })))
    h.sheet(rows,top?d>0:d<0)
  }
  function casting(lo,hi,start,end,coat,color,cuff=false){
    const rows=[]
    for(let j=start;j<=end;j++){
      const row=[]
      const f=j/9
      for(let i=lo;i<=hi;i++){
        const a=i*PI/12,x=d*cos(a),z=sin(a)
        const cut=clamp((Math.abs(i)-5)/4)
        const inner=clamp((Math.abs(i)-3)/5)
        const w=cuff?.154+.026*f:mix(.174,.265,1-(1-f)**2.11)-.007*cut
        const y=cuff?-.545-.244*f+.031*sin(2*a+.34)*f:
          mix(.079-.164*inner+.013*sin(3*a),-.564+.074*cut+.028*sin(3*a+.381),f)
        const point=V(x*w,y,z*(w-.012))
        const normal=V(x,cuff?.094:.362*(1-f),z).normalize()
        const wear=(j===start||j===end||i===lo||i===hi)?.37:.023
        row.push({point,normal,color,wear,coat})
        if((j===start+1||j===end-1)&&(i===lo+1||i===hi-1||i===3)){
          h.stud(point,normal,cuff?.009:.012)
        }
      }
      rows.push(row)
    }
    h.sheet(rows,d<0)
    const depth=cuff?.017:.024
    const lining=rows.map(row=>row.map(({point,normal})=>({
      point:point.clone().addScaledVector(V(normal.x,0,normal.z).normalize(),cuff?-.018:-.026),
      normal:normal.clone().negate(),color:0x27211b,coat:4,wear:.073
    })))
    h.sheet(lining,d>0)
    rolled(rows[0],true,cuff)
    rolled(rows[rows.length-1],false,cuff)
    hem(h,rows.map(r=>r[0]),depth,d>0)
    hem(h,rows.map(r=>r[r.length-1]),depth,d<0)
  }
  casting(-9,2,0,9,d===1?6:0,0x596664)
  casting(2,6,3,9,d===1?6:0,0x53605f)
  casting(2,6,0,2,0,0x526165)
  casting(6,9,1,9,0,0x576464)
  casting(-8,8,0,9,0,0x495457,true)
  // A split forged spine and the patch that bridges the rear seam. Baked
  // into the same arm batch as the rest of the guard.
  const lug=(a,y,w)=>V(d*w*cos(a),y,(w-.012)*sin(a))
  const rear=[lug(-1.647,-.443,.274),lug(-1.021,-.395,.274),
    lug(-1.074,-.167,.241),lug(-1.671,-.087,.231)]
  h.panel(...(d===1?rear.reverse():rear),0x525b5a,0,.012,.006)
  for(const a of [-1.519,-1.184]) {
    for(const [y,w] of [[-.346,.296],[-.171,.261]]){
      const n=V(d*cos(a),.077,sin(a))
      h.stud(lug(a,y,w-.018),n,.012)
    }
  }
  for(const a of [-.588,.355]){
    const p=lug(a,-.126,.224),q=lug(a,-.321,.257),r=lug(a,-.535,.267)
    h.pipe(p,q,.008,iron,.007,6)
    h.pipe(q,r,.007,iron,.009,6)
    h.stud(q,V(d*cos(a),.047,sin(a)),.012)
  }
  // Thin vertical cooling slots beneath the elbow and folded feed cover.
  for(let i=0;i<5;i++){
    const a=(2+i*.747)*PI/12
    h.pipe(V(d*.187*cos(a),-.016,.185*sin(a)),V(d*.212*cos(a),-.232,.205*sin(a)),
      .011,iron,.012,6)
  }
  const forward=V(0,0,1)
  h.panel(V(-.09,-.732,.148),V(.012,-.732,.171),
    V(.026,-.57,.156),V(-.077,-.571,.144),0x495254)
  h.stud(V(-.038,-.703,.182),forward,.012)
}
