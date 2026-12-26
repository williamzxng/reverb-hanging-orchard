import * as THREE from 'three'
import { enamel } from './king-metal.js'
import { frays } from './king-wires.js'
import { animateKing, armSpan } from './king-motion.js'
import { exhaust } from './king-exhaust.js'
import { shroud, shelfGrowth, sleeve, socket } from './king-shell.js'

// Metres, positive Z forward. Rigid parts are baked in their own joint space.
const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z)
const up=V(0,1), pi=Math.PI, {sin,cos}=Math
const sat=x=>Math.max(0,Math.min(1,x))
const iron=0x534d46, brass=0x8f7154, edge=0xb99b78, black=0x242124, steel=0x9da2a4,
      paint=0x475f64, dark=0x374349, rust=0x723e25, yellow=0xe4a42b, rubber=0x17171a

function group(parent,name) {
  const g=new THREE.Group()
  g.name=name
  if(parent) parent.add(g)
  return g
}
function hull(parent,material) {
  const p=[], normals=[], colors=[], uv=[], indices=[], finishData=[]
  let surface, exposure
  function coating(col,override,wear=0) {
    c.setHex(col)
    surface=override ?? (col===paint||col===dark||col===yellow?0:
      col===rubber?1:col===steel?2:col===brass||col===edge?3:4)
    exposure=wear
  }
  const c=new THREE.Color(), tmp=V(), n=V()
  function vertex(v,normal,index=true) {
    if(index)indices.push(p.length/3)
    p.push(v.x,v.y,v.z)
    normals.push(normal.x,normal.y,normal.z)
    colors.push(c.r,c.g,c.b)
    uv.push(v.x + .391*v.z, v.y-.728*v.z)
    finishData.push(surface,exposure)
  }
  function facet(a,b,d,color,finish,wear) {
    n.subVectors(b,a).cross(tmp.subVectors(d,a)).normalize()
    coating(color,finish,wear)
    vertex(a,n); vertex(b,n); vertex(d,n)
  }
  function quad(a,b,d,e,color,finish,wear) {
    facet(a,b,d,color,finish,wear)
    facet(a,d,e,color,finish,wear)
  }
  // Folded plates with a dark reveal, a fine worn chamfer and a shallow crown.
  function panel(a,b,d,e,col,finish=0,depth=.014,bevel=.008) {
    const axis=V().subVectors(d,a).cross(V().subVectors(e,b)).normalize()
    const centre=a.clone().add(b).add(d).add(e).multiplyScalar(.25)
    const base=[a,b,d,e]
    const outer=base.map(v=>v.clone().lerp(centre,.018).addScaledVector(axis,depth-bevel*.67))
    const inner=outer.map((v,i)=>{
      const cut=v.clone().lerp(centre,.026).addScaledVector(axis,bevel*.67)
      for(const j of [1,3]) cut.addScaledVector(V().subVectors(base[(i+j)%4],base[i]).normalize(),bevel*.495)
      return cut
    })
    const rim=inner.map(v=>v.clone().lerp(centre,.185))
    const top=centre.clone().addScaledVector(axis,depth+.0037)
    for(let i=0;i<4;i++) {
      const j=(i+1)%4
      quad(base[i],base[j],outer[j],outer[i],black)
      quad(outer[i],outer[j],inner[j],inner[i],col,finish,.985)
      quad(inner[i],inner[j],rim[j],rim[i],col,finish,.48)
      facet(rim[i],rim[j],top,col,finish,.018)
    }
  }
  function stud(point,axis,r=.015) {
    const n=axis.clone().normalize()
    const head=point.clone().addScaledVector(n,r*.37)
    pipe(point.clone().addScaledVector(n,-r*.83),head,r*1.39,black,r*1.33,7)
    pipe(head,point.clone().addScaledVector(n,.78*r),r,brass,r*.823,6)
  }
  function bake(geo,color) {
    coating(color)
    const {position,normal}=geo.attributes
    const base=p.length/3, first=indices.length
    for(let j=0;j<position.count;j++) {
      vertex(tmp.fromBufferAttribute(position,j),n.fromBufferAttribute(normal,j))
    }
    if(geo.index){
      indices.length=first
      for(let i=0;i<geo.index.count;i++)indices.push(base+geo.index.getX(i))
    }
    geo.dispose()
  }
  // Keep the pressed sheet continuous between its few real seams. Sharing
  // vertices here matters both to the reflection and to the reduced LODs.
  function sheet(rows,reverse=false) {
    const base=p.length/3,w=rows[0].length
    rows.forEach((row,j)=>row.forEach(({point,normal,color,coat,wear},i)=>{
      coating(color,coat,wear)
      vertex(point,normal,false)
      if(!i||!j)return
      const a=base+j*w+i,b=a-w-1
      if(reverse)indices.push(b,a,a-w,b,a-1,a)
      else indices.push(b,a-w,a,b,a,a-1)
    }))
  }
  function pipe(a,b,r,col=iron,r2=r,sections=10,open=false) {
    const dir=b.clone().sub(a), mid=a.clone().lerp(b,.5)
    const g=new THREE.CylinderGeometry(r2,r,dir.length(),sections,1,open)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,dir.normalize()))
    bake(g.translate(mid.x,mid.y,mid.z),col)
  }
  function cable(points,r=.014,col=black,segments=14) {
    const close=r>.025 || parent.name!=='Carapace'
    const sides=close ? 8 : 5
    const count=close ? Math.max(18,segments) : segments
    bake(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),count,r,sides,false),col)
  }
  function disc(x,y,z,r,col,len=.02) { pipe(V(x,y,z),V(x,y,z+len),r,col,r,r>.109?32:10) }
  function axle(x,y,z,r,len,dir=1) {
    pipe(V(x-len,y,z),V(x+len,y,z),r,black,r,14)
    for(const side of [1,-1]) {
      const a=x+side*len, b=a+side*r*.22
      pipe(V(a,y,z),V(b,y,z),r*.89,iron,r*.77,14)
      pipe(V(b,y,z),V(b+side*r*.12,y,z),r*.63,brass,r*.58,12)
      if(dir===side) pipe(V(b+side*r*.1,y,z),V(b+side*r*.29,y,z),r*.38,black,r*.38,6)
    }
  }
  // Loft through rings ordered from top to bottom. Ring coordinates run clockwise looking down.
  function loft(rows,sides,rotation=0) {
    let previous
    for(const [y,w,l,col,x=0,z=0] of rows) {
      const ring=Array.from({length:sides},(_,i)=>V(x+w*cos(i*2*pi/sides+rotation),y,z+l*sin(i*2*pi/sides+rotation)))
      for(let i=0;i<sides;i++) {
        const j=(i+1)%sides
        if(previous) quad(previous[i],previous[j],ring[j],ring[i],col)
        else facet(V(x,y,z),ring[j],ring[i],col)
        if(rows[rows.length-1][0]===y) facet(V(x,y,z),ring[i],ring[j],col)
      }
      previous=ring
    }
  }
  function block(x,y,z,w,h,d,col,bevel=.012) {
    bevel=Math.min(bevel,w*.2,h*.2,d*.2)
    const b=bevel, a=w*.5, k=d*.5
    const ring=[[a,-k+b],[a,k-b],[a-b,k],[-a+b,k],[-a,k-b],[-a,-k+b],[-a+b,-k],[a-b,-k]]
    let prev
    for(const [yy,s] of [[h/2,1],[h/2-b,0],[-h/2+b,0],[-h/2,1]]) {
      const r=ring.map(([u,v])=>V(x+u*(1-s*b/a),y+yy,z+v*(1-s*b/k)))
      for(let i=0;i<8;i++) {
        const j=(i+1)%8
        if(prev) quad(prev[i],prev[j],r[j],r[i],col)
        if(s) facet(V(x,y+yy,z),r[yy>0?j:i],r[yy>0?i:j],col)
      }
      prev=r
    }
  }
  function finish() {
    const g=new THREE.BufferGeometry()
    g.setIndex(indices)
    g.setAttribute("finishData",new THREE.Float32BufferAttribute(finishData,2))
    for(const [key,arr,size] of [['position',p,3],['normal',normals,3],['color',colors,3],['uv',uv,2]]) {
      g.setAttribute(key,new THREE.Float32BufferAttribute(arr,size))
    }
    const mesh=new THREE.Mesh(g,material)
    mesh.receiveShadow=mesh.castShadow=true
    parent.add(mesh)
    return mesh
  }
  return {pipe,cable,disc,axle,loft,block,quad,facet,bake,panel,stud,sheet,finish}
}

// The outer pauldron is a rotating cover above a universal joint. Keep the
// plate in shell coordinates for its hand-painted stripes. The offset mesh
// below the pivot then turns the whole casting, including the handrail.
function shoulder(shell,h,mat,d) {
  const joint=socket(d)
  const pivot=group(shell,(d>0?'Left':'Right')+' shoulder')
  pivot.position.copy(joint)
  const guard=hull(pivot,mat)
  shroud(h,guard,d)
  const bearing=(x,a=0,r=0)=>V(d*x,joint.y+r*Math.cos(a),joint.z+r*Math.sin(a))
  // Static bell housing and machined recess for the swivelling drive ring.
  for(const [x,x2,r,col,r2] of [
    [.5,.61,.272,iron,.279],[.607,.644,.29,dark,.293],[.644,.657,.284,brass,.269],
    [.654,.766,.258,black,.258],[.671,.694,.271,steel,.271],[.729,.741,.269,iron,.272],
    [.748,.843,.244,rubber,.19],[.826,.951,.15,steel,.143]
  ])h.pipe(bearing(x),bearing(x2),r,col,r2,24)
  for(let i=0;i<10;i++){
    const a=i*pi/5
    h.stud(bearing(.656,a,.258),V(d),.012)
    const plinth=bearing(.589,a,.274)
    h.pipe(plinth,bearing(.627,a,.277),.022,iron,.021,7)
  }
  for(const [x,x2,r,col] of [[.75,.766,.268,iron],[.763,.791,.256,dark],
    [.792,.807,.247,brass],[.808,.828,.228,black]])guard.pipe(bearing(x),bearing(x2),r,col,r,24)
  for(let i=0;i<12;i++){
    const a=i*pi/6
    guard.stud(bearing(.802,a,.227),V(d),.011)
  }
  // Two arched ribs terminate at the inboard flange. The outer lip is open
  // below them so the piston can swing laterally as well as over the crown.
  for(const side of [-1,1]){
    const br=side*.961
    const pin=bearing(.791,br,.223)
    const ear=V(d*.821,.156,.321*side)
    const top=V(.942*d,.24,.369*side)
    guard.pipe(pin,ear,.053,iron,.052,10)
    guard.pipe(ear,top,.043,dark,.039,10)
    guard.pipe(ear.clone().lerp(top,.65),top,.048,brass,.043,10)
    guard.stud(ear,V(d),.024)
    const points=[V(.754*d,.09,side*.315),V(d*.824,.167,side*.309),
      V(d*.958,.283,side*.246),V(d*1.162,.298,side*.174),V(d*1.243,.201,side*.101)]
    guard.cable(points,.027,black,20)
    guard.cable(points.map(p=>p.clone().add(V(0,.03,side*.044))),.014,iron)
    guard.pipe(points[2],points[2].clone().lerp(points[3],.3),.034,brass,.033,10)
  }
  // Asymmetric repair hardware, cleats on one side, rail on the other.
  if(d<0){
    const rail=new THREE.CatmullRomCurve3([V(-1.249,.167,.198),V(-1.389,.239,.183),
      V(-1.317,.38,.149),V(-1.211,.447,.089),V(-1.114,.321,.044)])
    guard.bake(new THREE.TubeGeometry(rail,27,.028,8,false),iron)
    for(const t of [.075,.203,.501,.73,.918])
      guard.pipe(rail.getPointAt(t-.022),rail.getPointAt(t+.022),.037,brass)
  }else{
    for(const z of [-.112,.102]){
      guard.pipe(V(.977,.39,z),V(.977,.474,z),.044,iron,.048,12)
      guard.pipe(V(.977,.463,z),V(.977,.487,z),.037,brass,.032,8)
      guard.stud(V(.977,.483,z),up,.013)
    }
  }
  guard.finish().position.copy(joint).negate()
  return pivot
}

function carapace(shell,mat,random) {
  const h=hull(shell,mat)
  const {pipe,disc,block,loft,cable,quad}=h
  loft([[.28,.453,.37,dark],[.13,.634,.54,iron],[-.07,.627,.53,black],[-.27,.43,.34,iron],[-.32,.19,.19,black]],16)
  pipe(V(0,0,-.33),V(0,-.055,.72),.36,dark,.2,16)
  block(0,-.08,-.478,.993,.36,.158,black)
  for(let j=0;j<5;j++) block(0,.037-.055*j,-.565,.99,.021,.034,iron)
  const shoulders=[shoulder(shell,h,mat,1),shoulder(shell,h,mat,-1)]
  for(const d of [-1,1]) {
    // Short flexible feeds dip under the inspection cover and return at
    // the fixed part of the drive, leaving a dark gap between castings.
    for(let i=0;i<3;i++) {
      const x=d*(.394+i*.045),z=.386+.018*sin(i*2)
      const a=V(x,.057,z),b=V(x,-.199,z+.094),c=V(x+.127*d,-.148,z-.084)
      cable([a,b,c,V(x+.106*d,.108,z-.196)],i%2?.013:.022,i===2?iron:black,13)
      pipe(b,b.clone().lerp(c,.197),.031,i%2?brass:iron,.031,7)
    }
    for(let i=0;i<3;i++) {
      const x=d*(.332+.058*i)
      const low=V(x,-.328-i*.023,.208+i*.017)
      cable([V(x*.27,-.138,.227),V(x*.62,-.299,.297),low,V(x+.115*d,-.254,.117),V(x+.082*d,-.095,-.134)],.02,i===2?iron:rubber,10)
      pipe(low,low.clone().add(V(.042*d,.017,-.024)),.027,brass,.028,7)
    }
    for(let i=0;i<3;i++) {
      const y=-.187-.024*i
      const mid=V(d*(.655-.061*i),y-.062,-.364-.012*i)
      cable([V(.491*d,.052,-.385),V(.527*d,y,-.412),mid,V(.671*d,y+.055,-.234),V(.624*d,.035,-.088)],.022,i%2?iron:rubber,12)
      pipe(mid,mid.clone().add(V(.049*d,.01,.02)),.029,iron)
    }
    for(let i=0;i<4;i++) {
      const x=d*(.18+i*.072)
      cable([V(x,-.02,.47),V(x,-.247,.403),V(x+d*.128,-.245,.238),V(x+d*.287,-.032,.242)],.022,i%2?iron:black)
    }
    const x=d*.307
    cable([V(x,.25,.106),V(x,.335,.11),V(x,.356,.025),V(x,.34,-.428),V(x,.2,-.465)],.027,iron)
    for(const z of [-.39,-.26,.008])pipe(V(x,.34,z),V(x,.34,z-.036),.038,brass)
    // Torn exhaust rims.
    const stem=V(.208*d-.243,.272,d*.083-.284)
    const tip=stem.clone().add(V(-.069,d===1 ? .452 : .544,-.048))
    pipe(stem,stem.clone().lerp(tip,.907),.112,iron,.107,16,true)
    for(const k of [.095,.21,.24]) pipe(stem.clone().lerp(tip,k),stem.clone().lerp(tip,k+.047),.134,brass,.133,16)
    const rim=[]
    for(let i=0;i<16;i++) {
      const a=i*pi/8
      rim.push(tip.clone().add(V(cos(a)*.107,random()*.091-.038,sin(a)*.107)))
    }
    for(let i=0;i<16;i++) {
      const a=rim[i], b=rim[(i+1)%16]
      const low=p=>V(p.x+.009,tip.y-.064,p.z+.006)
      quad(a,b,low(b),low(a),i%3?iron:rust)
      const inner=p=>p.clone().lerp(tip,.091)
      quad(a,inner(a),inner(b),b,brass)
      const cavity=p=>V(p.x+.021,tip.y-.153,p.z+.016)
      quad(inner(a),cavity(inner(a)),cavity(inner(b)),inner(b),black)
      pipe(a,b,.003,iron,.003,5)
    }
    pipe(stem.clone().lerp(tip,.725),stem.clone().lerp(tip,.731),.106,rubber,.106,16)
  }
  // Transverse pressure vessel, retaining straps and rear service hatch.
  const tank=x=>V(x,.487,-.073)
  pipe(tank(-.038),tank(.601),.188,0x607379,.188,24)
  for(const x of [-.039,.054,.351,.554]) {
    pipe(tank(x),tank(x+.043),.203,iron,.203,24)
    pipe(tank(x),tank(x+.008),.206,brass,.206,24)
    block(x+.017,.479,.116,.043,.081,.035,iron)
    disc(x+.017,.476,.131,.012,edge)
  }
  for(const [x,d] of [[-.04,-1],[.604,1]]) {
    pipe(tank(x),tank(x+d*.061),.151,dark,.106,14)
    pipe(tank(x+d*.059),tank(x+d*.096),.097,brass,.082,10)
    pipe(tank(x+d*.096),tank(x+d*.132),.075,black,.076,8)
  }
  cable([V(-.276,.311,.138),V(-.224,.571,.115),V(-.031,.651,.075),V(.513,.674,.069),
    V(.641,.628,.069),V(.707,.494,.083),V(.692,.334,.109),V(.578,.153,.116)],.026,iron,34)
  for(const x of [.044,.092,.441,.601]){
    const y=x<.1?.66:x<.5?.675:.672
    pipe(V(x,y,.072),V(x+.023,y,.07),.037,brass)
    pipe(V(x-.007,y,.072),V(x+.002,y,.071),.041,iron)
  }
  pipe(V(.33,.54,-.073),V(.33,.701,-.073),.079,iron,.096,12)
  pipe(V(.061,.476,.105),V(.634,.476,.105),.013,iron)

  // Offset inspection plate, shutoff housings and returns. Keep these
  // asymmetrical so the pressure vessel can be read at three quarters.
  block(-.294,.096,-.612,.711,.274,.201,dark)
  h.panel(V(.066,.241,-.713),V(.046,-.041,-.713),
    V(-.327,-.038,-.713),V(-.473,.197,-.713),0x585d56,0,.024)
  h.panel(V(-.403,.19,-.712),V(-.317,.046,-.716),
    V(-.638,.067,-.71),V(-.693,.202,-.703),0x535955,0,.021)
  block(-.241,.089,-.746,.062,.105,.046,iron)
  for(const [x,y] of [[.03,.198],[.011,.003],[-.293,.005],[-.409,.149],[-.624,.112],[-.177,.171]]){
    h.stud(V(x,y,-.737),V(0,0,-1),.014)
  }
  for(const [x,y,r] of [[.211,.086,.071],[.476,.053,.094]]){
    pipe(V(x,y,-.579),V(x,y,-.716),r,iron,r*.936,16)
    pipe(V(x,y,-.701),V(x,y,-.726),r*.751,brass,r*.653,12)
    pipe(V(x,y,-.721),V(x,y,-.739),r*.522,black,r*.493,10)
    pipe(V(x,y,-.728),V(x,y,-.744),r*.224,steel,r*.181,8)
  }
  cable([V(.561,.223,-.191),V(.669,.347,-.248),V(.593,.379,-.495),V(.559,.254,-.663),V(.347,.221,-.682),
    V(.302,-.126,-.68),V(.187,-.218,-.668),V(-.263,-.201,-.647),V(-.391,.057,-.641)],.036,iron,30)
  cable([V(.462,.422,-.119),V(.457,.377,-.233),V(.424,.422,-.491),V(.216,.366,-.566),V(.206,.126,-.666)],.032,iron)
  cable([V(.48,.009,-.661),V(.448,-.169,-.683),V(.224,-.278,-.594),V(.111,-.232,-.373)],.022,black)
  for(const x of [-.235,-.121,.132,.188])pipe(V(x,-.212,-.657),V(x+.033,-.212,-.657),.046,brass)
  block(0,-.208,-.621,.164,.197,.184,iron)
  block(0,-.204,-.729,.12,.148,.04,dark)
  for(const y of [-.243,-.157])h.stud(V(0,y,-.747),V(0,0,-1),.016)
  shelfGrowth(h)
  // Valve train on the offset pressure vessel and a manifold over the spine.
  for(let i=0;i<4;i++) {
    const x=.105+i*.139
    pipe(V(x,.421,.14),V(x,.462,.126),.043,iron,.043,10)
    pipe(V(x,.462,.125),V(x,.476,.129),.038,brass,.031,7)
  }
  for(const a of [0,.5,1,1.5]) {
    const p=V(.33+.068*cos(a*pi),.701,-.073+.068*sin(a*pi))
    h.stud(p,up,.012)
  }
  pipe(V(.33,.696,-.073),V(.33,.719,-.073),.055,black,.053,12)
  for(const d of [-1,1]) {
    for(let i=0;i<3;i++) {
      const x=(.479+.049*i)*d
      cable([V(x,.052,-.372),V(x,-.141,-.346),V(x*.72,-.259,-.288),V(x*.536,-.268,-.059)],.018,i===1?iron:black)
    }
    pipe(V(.337*d,-.151,.418),V(.614*d,-.042,.312),.061,iron,.067,10)
    for(const t of [.22,.49,.76]) {
      const p=V((.337+t*.277)*d,-.151+t*.109,.418-t*.106)
      pipe(p,p.clone().add(V(.021*d,.007,-.006)),.073,brass,.073,10)
    }
  }
  h.finish()
  // The slack hoses draw as one deforming mesh. Their ends disappear into
  // these short ringed manifolds under the visor. The manifold gets its own
  // small sprung motion, independent of the soft returns.
  const harness=group(shell,'Cable harness'), lines=hull(harness,mat)
  for(const d of [-1,1]){
    const base=x=>V(x*d,-.102,.376)
    lines.pipe(base(.32),base(.606),.048,iron,.042,12)
    for(const x of [.34,.394,.495,.584]) {
      lines.pipe(base(x-.018),base(x+.013),.057,black,.058,12)
      lines.pipe(base(x-.009),base(x+.018),.062,brass,.061,12)
      lines.pipe(base(x),V(d*x,-.194,.377),.03,dark,.023,8)
    }
    for(const [x,r] of [[.531,.017],[.591,.014]]){
      lines.cable([V(d*x,-.12,.371),V(d*x,-.265,.397),V(d*(x-.079),-.347,.408),
        V(d*(x-.164),-.295,.409),V(d*(x-.187),-.117,.376)],r,r>.016?rubber:brass,23)
    }
  }
  lines.finish()
  return {harness,shoulders}
}

function optics(shell,mat) {
  const face=group(shell,'Gimbal')
  face.position.set(0,-.063,.722)
  const h=hull(face,mat), lenses=new THREE.MeshBasicMaterial({color:0xffaf36,toneMapped:false})
  const light=hull(face,lenses)
  h.disc(0,0,-.106,.204,black,.186)
  h.disc(0,0,.072,.181,brass,.087)
  h.disc(0,0,.157,.166,dark,.013)
  h.disc(0,0,.17,.159,0x262626,.008)
  h.bake(new THREE.TorusGeometry(.181,.011,7,40).translate(0,0,.121),iron)
  h.bake(new THREE.TorusGeometry(.148,.003,6,40).translate(0,0,.179),brass)
  for(let i=0;i<18;i++) {
    const a=i*pi/9, sn=sin(a), cs=cos(a)
    h.pipe(V(.191*sn,.191*cs,.022),V(.183*sn,.183*cs,.114),.016,i%3?iron:dark,.012,7)
  }
  h.bake(new THREE.TorusGeometry(.164,.009,6,32).translate(0,0,.175),edge)
  for(let i=0;i<12;i++) h.disc(sin(i*pi/6)*.14,cos(i*pi/6)*.14,.177,.008,brass,.008)
  const eye=group(face,'Optics centre')
  eye.position.z=.225
  const glows=[]
  const pixels=new Uint8Array(64*64*4)
  for(let i=0;i<4096;i++) {
    const r=Math.hypot((i%64)-31.5,Math.floor(i/64)-31.5)/32
    pixels.set([255,255,255,255*sat(1-r)**4],i*4)
  }
  const map=new THREE.DataTexture(pixels,64,64)
  map.magFilter=THREE.LinearFilter
  map.needsUpdate=true
  const glow=new THREE.SpriteMaterial({map,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,color:0xff7108,toneMapped:false})
  for(let i=0;i<3;i++) {
    const x=sin(i*pi*2/3)*.081, y=cos(i*pi*2/3)*.074
    h.disc(x,y,.177,.048,black,.016)
    h.disc(x,y,.192,.039,brass,.007)
    h.disc(x,y,.199,.034,rubber,.005)
    h.bake(new THREE.TorusGeometry(.028,.003,5,12).translate(x,y,.205),edge)
    light.bake(new THREE.SphereGeometry(.026,12,8).translate(x,y,.206),0xffffff)
    const sprite=new THREE.Sprite(glow)
    sprite.position.set(x,y,.235)
    face.add(sprite)
    glows.push(sprite)
  }
  h.finish()
  const glass=light.finish()
  glass.castShadow=glass.receiveShadow=false
  eye.userData.sensors=glows.map(g=>V(g.position.x,g.position.y,.221))
  return {face,eye,lenses,glows,glow}
}

function limbs(root,d,mat) {
  function part(name) { return group(root,(d===1?'Left ':'Right ')+name) }
  const thigh=part('femur'), knee=part('knee'), shin=part('hock'), foot=part('ankle')
  const upper=part('upper ram'), fore=part('lower ram'), hand=part('wrist')
  const fingers=[]
  const marker=group(hand,'Contact')
  marker.position.y=-.221
  let h=hull(thigh,mat)
  h.axle(0,0,0,.106,.086,d)
  h.loft([[-.014,.091,.124,iron],[-.122,.135,.149,dark],[-.177,.123,.147,iron],[-.405,.089,.098,dark],[-.473,.078,.065,brass]],8,pi/8)
  h.panel(V(-.066,-.39,.103),V(.067,-.39,.103),V(.084,-.159,.149),V(-.084,-.159,.149),0x636c6b)
  h.panel(V(-.074,-.149,.159),V(.074,-.149,.159),V(.083,.018,.118),V(-.067,.037,.116),0x596362)
  for(const s of [-1,1]){
    h.stud(V(s*.047,-.362,.121),V(0,0,1),.011)
    h.stud(V(s*.056,-.119,.171),V(0,0,1),.01)
    h.pipe(V(s*.077,-.177,.148),V(s*.063,-.39,.101),.009,iron,.011,7)
    h.pipe(V(s*.065,-.122,-.131),V(s*.051,-.361,-.1),.011,iron,.009,7)
  }
  for(let i=0;i<2;i++){
    const y=-.199-i*.057,z=.162-i*.011
    h.quad(V(-.066,y-.022,z-.007),V(.066,y+.002,z),V(.066,y+.031,z+.006),
      V(-.066,y+.007,z-.001),d===1?0xc39233:iron,0,.16)
  }
  h.axle(0,-.438,0,.061,.091,d)
  h.block(d*.129,-.214,0,.031,.164,.083,iron)
  h.stud(V(d*.14,-.197,0),V(d),.018)
  h.cable([V(.085*d,.003,-.055),V(.135*d,-.123,-.128),V(.071*d,-.352,-.11),V(0,-.418,-.053)],.015,rubber,9)
  for(const s of [-1,1]) {
    h.pipe(V(s*.101,-.11,-.074),V(s*.067,-.452,-.078),.024,steel)
    h.disc(s*.04,-.161,.137,.011,edge)
  }
  // Keep the leg lengths and hinge centres. Widen the load bearing
  // section toward the ground, including the spread of the twin rams.
  h.finish().geometry.scale(1.126,1,1.097)
  function piston(h,x,z,r,len) {
    const at=t=>V(x,-t*len,z)
    h.pipe(at(0),at(1),r*.723,steel)
    h.pipe(at(.041),at(.56),r,iron)
    h.pipe(at(.096),at(.501),r*1.015,r>.04?steel:0x6b665d)
    for(const f of [.057,.494,.873]) h.pipe(at(f),at(f+.052),r*1.13,brass)
    h.pipe(at(.879),at(1),r*.981,black)
    h.pipe(at(.536),at(.583),r*1.142,black)
    h.pipe(at(.587),at(.603),r*.934,brass)
    h.pipe(at(.111),at(.126),r*1.099,iron)
  }
  for(const [node,len,r] of [[knee,.328,.033],[shin,.562,.024],[upper,.733,.046]]) {
    h=hull(node,mat)
    h.axle(0,0,0,r*2.47,r*2.56,d)
    for(const side of [-1,1]) piston(h,side*(node===upper?.102:r*1.82),0,r,len)
    if(node===upper) {
      // The inner race is fixed to the body. This polished ball and its
      // keeper travel with the ram, independent of the outer cover.
      h.bake(new THREE.SphereGeometry(.195,22,14),iron)
      for(const x of [-.094,-.049,.049,.094]){
        const ring=new THREE.TorusGeometry(Math.sqrt(.195**2-x*x),.009,6,28)
        h.bake(ring.rotateY(pi/2).translate(x,0,0),Math.abs(x)>.07?black:brass)
      }
      for(const [x,x2,r,c] of [[.136,.173,.144,dark],[.173,.198,.128,black],
        [.198,.215,.109,brass],[.215,.221,.085,dark],[.221,.227,.043,steel]]){
        h.pipe(V(x*d,0,0),V(x2*d,0,0),r,c,r*.964,18)
      }
      for(let i=0;i<8;i++){
        const p=V(.217*d,.083*sin(i*pi/4),.083*cos(i*pi/4))
        h.stud(p,V(d),.011)
      }
      h.pipe(V(0,-.091,0),V(0,-.161,0),.194,black,.181,18)
      h.pipe(V(0,-.155,0),V(0,-.172,0),.186,brass,.178,18)
      h.pipe(V(0,-.172,0),V(0,-.205,0),.173,iron,.154,18)
      for(let n=0;n<10;n++){
        const a=pi*n*.2
        const p=V(.175*cos(a),-.129,.175*sin(a))
        h.stud(p,V(cos(a),0,sin(a)),.013)
      }
      // Keep the four bright rods distinct against the dark undercarriage.
      piston(h,0,.084,.052,len)
      piston(h,0,-.088,.047,len)
      h.pipe(V(0,-.612,0),V(0,-.638,0),.142,iron,.151,12)
      for(const i of [-1,1]) {
        h.pipe(V(i*.071,-.141,.117),V(i*.097,-.608,.08),.009,iron,.01,7)
        h.pipe(V(i*.08,-.292,.107),V(i*.081,-.321,.105),.014,brass,.014,8)
      }
      h.cable([V(d*.014,0,-.1),V(d*.128,-.231,-.161),V(d*.11,-.59,-.146),V(0,-.709,-.057)],.014,black)
    } else {
      h.pipe(V(0,-.024,0),V(0,-len,0),.009,iron)
      // Paired forged knuckles carry the load between the exposed rams.
      for(const s of [-1,1]){
        const x=s*r*1.76
        h.pipe(V(x,.023,.034),V(x,-.086,.022),r*1.14,iron,r*.865,7)
        h.pipe(V(x,-len+.078,.014),V(x,-len,.033),r*.777,iron,r*1.138,7)
        h.pipe(V(x,-.013,.041),V(x,-.013,.065),r*.636,brass,r*.522,7)
      }
      h.pipe(V(-r*.95,-.012,0),V(r*.95,-.012,0),r*2.46,0x544d42,r*2.46,12)
      h.pipe(V(0,-.049,-.044),V(0,-len+.024,-.044),.014,steel,.012,9)
      h.pipe(V(0,-.054,-.044),V(0,-len*.57,-.044),.021,iron,.019,9)
      for(const t of [.22,.53,.807]){
        h.pipe(V(0,-len*t,-.044),V(0,-len*t-.015,-.044),.023,brass,.022,9)
      }
      h.block(0,-.07,-.042,r*4.22,.056,.063,dark,.01)
      for(const s of [-1,1])h.stud(V(s*r*1.6,-.069,-.071),V(0,0,-1),.009)
      if(node===knee) {
        h.panel(V(-.063,-.087,.046),V(.063,-.087,.046),V(.082,.063,.066),
          V(-.082,.063,.066),0x5b5850,4,.022,.011)
        h.disc(0,-.005,.084,.043,black,.014)
        h.disc(0,-.005,.097,.031,iron,.017)
        h.stud(V(0,-.005,.112),V(0,0,1),.016)
      }
    }
    const member=h.finish()
    if(node===upper)member.geometry.scale(1,armSpan.upper/len,1)
    else if(node===knee)member.geometry.scale(1.165,1,1.144)
    else member.geometry.scale(1.218,1,1.165)
  }
  h=hull(foot,mat)
  h.axle(0,0,0,.067,.063,d)
  for(const s of [-1,1]) {
    h.pipe(V(s*.022,-.004,0),V(s*.081,-.123,.163),.035,iron,.046,8)
    h.loft([[-.075,.035,.032,iron,s*.07,.131],[-.11,.06,.093,brass,s*.079,.177],[-.167,.064,.12,dark,s*.088,.211],[-.177,.064,.118,iron,s*.088,.211]],6,pi/6)
    h.disc(s*.08,-.11,.245,.014,brass)
    h.pipe(V(s*.043,-.021,.043),V(s*.089,-.078,.136),.015,brass,.019,8)
    h.block(s*.092,-.158,.257,.09,.032,.097,iron)
    const toe=[V(s*.114,-.154,.316),V(s*.038,-.154,.311),
      V(s*.036,-.077,.149),V(s*.118,-.087,.128)]
    h.panel(...(s===1?toe.reverse():toe),0x5c5448,4,.009,.005)
    h.stud(V(s*.078,-.093,.14),up,.013)
  }
  h.pipe(V(0,0,-.016),V(0,-.14,-.168),.044,iron,.039)
  h.block(0,-.147,-.182,.087,.06,.117,brass)
  h.finish().geometry.scale(1.139,1,1.075)
  h=hull(fore,mat)
  h.axle(0,0,0,.122,.169,d)
  h.loft([[-.01,.133,.122,iron],[-.118,.184,.161,black],[-.341,.192,.186,dark],[-.61,.161,.16,black],[-.734,.151,.141,iron]],10,pi/10)
  for(const s of [-1,1]) piston(h,s*.134,-.086,.048,.742)
  // The forearm guard is built around a pair of exposed guide rods. A cutout
  // at the inside elbow exposes the ram and allows it to fold under the shell.
  h.loft([[-.073,.141,.136,black],[-.271,.182,.174,iron],[-.444,.18,.194,black],[-.505,.185,.167,iron]],10,pi/10)
  sleeve(h,d)
  h.loft([[-.521,.158,.149,iron],[-.574,.173,.157,paint],[-.752,.159,.166,dark],[-.769,.146,.152,brass]],8,pi/8)
  for(const side of [-1,1]) {
    h.pipe(V(.139*side,-.477,.011),V(.126*side,-.769,.037),.031,steel,.022,10)
    h.block(.064*side,-.643,.157,.061,.126,.038,dark)
    for(const y of [-.69,-.605]) h.stud(V(.064*side,y,.172),V(0,0,1),.009)
  }
  h.cable([V(-d*.112,-.065,-.032),V(-d*.22,-.205,-.014),V(-d*.223,-.418,-.016),V(-d*.133,-.575,.024)],.022,rubber)
  h.pipe(V(-d*.218,-.307,-.012),V(-d*.217,-.331,-.012),.036,brass)
  h.pipe(V(.086*d,-.528,-.11),V(.074*d,-.762,-.103),.025,brass)
  h.block(.051*d,-.678,-.148,.134,.077,.037,black)
  h.cable([V(-.154,-.169,0),V(-.193,.036,0),V(0,.171,0),V(.193,.036,0),V(.154,-.169,0)],.024,brass)
  h.finish().geometry.scale(1,armSpan.lower/.772,1)
  h=hull(hand,mat)
  h.axle(0,0,0,.077,.121,d)
  h.block(0,-.089,0,.315,.192,.182,iron,.032)
  h.block(0,-.087,.084,.264,.123,.044,rubber)
  h.panel(V(-.12,-.026,-.076),V(.12,-.026,-.076),
    V(.146,-.153,-.091),V(-.146,-.153,-.091),0x566160,0,.027,.009)
  h.pipe(V(-.11,-.19,-.066),V(.11,-.19,-.066),.032,dark,.032,10)
  h.pipe(V(-.134,-.165,-.012),V(.134,-.165,-.012),.04,black,.04,12)
  for(let j=-1;j<=1;j++) {
    h.disc(j*.093,-.092,.091,.017,brass)
    h.pipe(V(j*.059,-.01,-.086),V(j*.108,-.173,-.115),.019,iron,.012,8)
    h.stud(V(j*.099,-.14,-.114),V(0,0,-1),.013)
    const x=j*.111
    h.pipe(V(x,-.155,-.061),V(x,-.128,.056),.037,steel,.034,8)
    h.block(x,-.166,.067,.078,.052,.033,dark,.006)
    h.disc(x,-.166,.082,.011,brass,.008)
  }
  h.finish()
  // Each digit has three independently hinged links. Open fingers splay
  // laterally. A closed fist folds the two distal knuckles toward the palm.
  for(let i=-1;i<=2;i++) {
    const thumb=i===2
    const base=group(hand,thumb?'Thumb':'Finger '+(i+2)), middle=group(base,'Middle knuckle'), end=group(middle,'Tip')
    // +Z is the fleshy side of the palm. The radial digit has to be
    // outboard in the open pose to oppose the other digits on a close.
    base.position.set(thumb?d*.153:i*.117,thumb?-.083:-.186,thumb?.053:0)
    const scale=thumb?.822:i===0?1:.923
    const lengths=[.186*scale,.158*scale,.138*scale]
    middle.position.y=-lengths[0]
    end.position.y=-lengths[1]
    for(const [j,node] of [base,middle,end].entries()){
      const len=lengths[j], r=[.047,.041,.037][j]
      h=hull(node,mat)
      h.axle(0,0,0,r,.042,d)
      h.pipe(V(),V(0,-len),r*.713,iron,r*.642,7)
      if(j===2) {
        h.loft([[-.023,.043,.044,iron],[-.045,.044,.044,dark],[-len+.029,.036,.033,dark,0,.009],[-len,.027,.017,brass,0,.025]],6,pi/6)
        h.block(0,-len+.04,.038,.044,.055,.012,rubber,.004)
      } else {
        h.block(0,-len*.498,0,r*1.84,len-.061,r*1.86,dark,.009)
        h.pipe(V(.012*d,-.025,.021),V(.012*d,-len+.027,.021),.012,brass,.011,6)
        h.stud(V(.003,-len*.5,-r*.918),V(0,0,-1),.01)
      }
      h.finish()
    }
    fingers.push({base,middle,end,i,thumb,lengths})
  }
  return {d,thigh,knee,shin,foot,upper,fore,hand,fingers,marker}
}

function grip(l,curl,open,time=0,load=0,rake=0) {
  for(const {base,middle,end,i,thumb} of l.fingers) {
    const fingerCurl=curl+(1-load)*(.052*sin(time*3.2+i*.91)+.031*i)
    if(thumb) base.rotation.set(-.244-fingerCurl*.771,-l.d*1.055,l.d*(.809-.148*fingerCurl+.166*open),'ZXY')
    else base.rotation.set(.049-.833*fingerCurl+.222*open,0,i*(.104+.218*open-.083*fingerCurl),'ZXY')
    // Catch with the outer digit before the middle one follows. Only
    // the airborne, unloaded claws hook over this far.
    const hook=rake*(thumb?.18:i===0?.61:.842-.194*l.d*i)
    if(!thumb)base.rotation.z+=i*.087*rake
    middle.rotation.x=-.211-.981*fingerCurl+.141*open-.683*hook
    end.rotation.x=-.377-.67*fingerCurl+.152*open-.75*hook
  }
}

function waist(pelvis,spine,mat) {
  let h=hull(pelvis,mat)
  h.pipe(V(-.307,0,0),V(.307,0,0),.068,iron)
  h.loft([[.103,.154,.13,brass],[.07,.216,.173,dark],[-.125,.081,.103,iron],[-.146,.071,.092,brass]],8,pi/8)
  h.panel(V(-.042,-.127,.108),V(.042,-.127,.108),
    V(.064,-.052,.156),V(-.064,-.052,.156),iron)
  for(const d of [-1,1]) {
    h.block(.305*d,.089,0,.152,.059,.224,dark)
    h.pipe(V(d*.096,0,0),V(d*.211,0,0),.086,black)
    const top=[V(0,-.036,.187),V(d*.131,.093,.145),V(d*.224,.103,.096),V(d*.076,-.073,.148)]
    h.panel(...(d===1?top.reverse():top),0x554e45,4,.016,.008)
    h.stud(V(d*.108,.031,.175),V(0,0,1),.012)
    h.pipe(V(.22*d,.055,.121),V(.36*d,.047,.124),.021,iron,.017,8)
    h.pipe(V(.305*d,.053,.08),V(.411*d,-.068,.047),.047,iron,.031,7)
  }
  h.finish().geometry.scale(1.078,1,1.033)
  h=hull(spine,mat)
  h.pipe(V(),V(0,-.64),.102,black)
  for(let i=1;i<=6;i++) {
    const r=.095+i*.014
    h.pipe(V(0,-.083*i),V(0,-.083*i-.066),r,iron,r+.022,8)
    h.pipe(V(0,-.083*i-.059),V(0,-.083*i-.066),r+.026,brass,r+.025,8)
  }
  for(const d of [-1,1]) {
    h.cable([V(d*.086,-.072),V(d*.129,-.256,-.12),V(d*.179,-.44,-.153),V(d*.251,-.54)],.024,rubber)
    for(let i=0;i<3;i++){
      const a=V(d*.086,-.151,.08-.098*i)
      const b=V(d*(.291+i*.024),-.452,.201-.166*i)
      const point=t=>a.clone().lerp(b,t)
      h.pipe(a,b,.018,steel)
      h.pipe(a,point(.527),.028,iron)
      h.pipe(point(.478),point(.552),.032,brass)
      h.pipe(point(.83),b,.042,black,.047)
    }
  }
  h.finish()
}

export function createKing() {
  let seed=8954723
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const root=group(null,'Sump King')
  const shell=group(root,'Carapace'), spine=group(root,'Spine'), pelvis=group(root,'Pelvis')
  const mat=enamel()
  const {harness,shoulders}=carapace(shell,mat,random)
  const face=optics(shell,mat)
  const cables=frays(shell,random,shoulders)
  waist(pelvis,spine,mat)
  const legs=[limbs(root,1,mat),limbs(root,-1,mat)]
  for(const [i,l] of legs.entries())l.shoulder=shoulders[i]
  const update=animateKing({root,shell,spine,pelvis,harness,legs,optics:face,mat,grip,cables,vent:exhaust(shell)})
  update(0,{})
  return {root,update,leftHand:legs[0].marker,rightHand:legs[1].marker,eye:face.eye}
}
