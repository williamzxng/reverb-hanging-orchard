import * as THREE from 'three'
import { edgeY, edgeZ } from './edge-contact.js'
import { finishes } from './reed-finishes.js'
import { streamer } from './reed-cloth.js'
import { makeSash, makeHakama, scarfCollar } from './reed-tailoring.js'
import { glove } from './reed-glove.js'
import { createMotion } from './reed-motion.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const {sin, cos, PI, max, abs} = Math
const TAU = PI*2
const V = (x,y,z) => new THREE.Vector3(x,y,z)
const UP = V(0,1,0)
const sides = [-1,1]
function joint(parent, name, x=0,y=0,z=0) {
  const group = new THREE.Group()
  group.name = name
  group.position.set(x,y,z)
  parent.add(group)
  return group
}

// Joint-local parts are baked into one draw per surface type and bone.
function workshop() {
  let seed = 731
  function random(){ seed = Math.imul(1664525,seed)+1013904223|0; return (seed>>>0)/4294967296 }
  const materials=finishes(random)
  const iron = 0x544f49, black = 0x1c191c, nickel = 0xa39885, silver = 0xd7c9ae
  const gold = 0xc59a65, bronze = 0x80613d, bone = 0xf1ecdd, shadow = 0xb4a28c, edge = 0xf8f6ed
  const cloth = 0x41434a, dark = 0x302f37, weave = 0x745a43, rope = 0x9f907e
  const red = 0xc93022, rust = 0x72291e
  const bins = new Map()
  let panel=0
  function part(parent,geo,color,x=0,y=0,z=0,rotation=null){
    const surface = parent.name==='Reed • blade'&&color!==iron ? 3 : [bone,shadow,edge].includes(color) ? 1 :
      [cloth,dark,weave,rope,red,rust].includes(color) ? 2 : 0
    if(rotation) geo.applyQuaternion(rotation)
    geo.translate(x,y,z)
    if(!geo.index)geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i))
    const {position,normal,drape} = geo.attributes, tint = new THREE.Color(color)
    const piping=drape&&new THREE.Color(weave)
    const colors = new Float32Array(position.count*3)
    const uv = new Float32Array(position.count*2)
    const shade = .92+.12*random()
    const foot=parent.name.endsWith('foot'),ankle=parent.name.endsWith('shin')
    const end=parent.name.includes('braid')
    const sampleOffset=geo.userData.fold ? .18 : random()
    for(let i=0;i<position.count;i++){
      const n = random(), up = normal.getY(i)
      const px=position.getX(i),py=position.getY(i),pz=position.getZ(i)
      const dye=drape?drape.getZ(i):1,ink=dye<0?piping:tint
      const value = geo.userData.fold ? .97+.072*up+.057*(n-.5) :
        shade*(.916+.14*n+.152*up)*(surface===1 && n<.089 ? .58 : 1)*abs(dye)
      let soil=0
      if(foot)soil=max(0,-py*8.2+.19*(1-n))
      if(ankle)soil=max(0,-py*2.19-.37)
      if(color===rope){
        const patch=.5+.5*sin(px*27-pz*14+py*12+n*.93)
        const strand=.5+.5*sin(73*px+59*pz-96*py+1.81*n)
        soil=.081+.31*patch+.18*strand+.16*max(0,-up)+(end?max(0,-py-.176):0)
      }
      if(color===gold||color===bronze)soil+=.122*(1+sin(133*py+41*px+57*pz))
      colors[3*i] = value*ink.r*(1-.506*soil)
      colors[3*i+1] = value*ink.g*(1-.718*soil)
      colors[3*i+2] = value*ink.b*(1-.913*soil)
      uv[2*i] = drape?drape.getX(i):2.7*px+1.86*pz+sampleOffset
      uv[2*i+1] = drape?drape.getY(i):2.8*py+1.6*pz
    }
    if(drape)geo.deleteAttribute('drape')
    geo.setAttribute('color',new THREE.BufferAttribute(colors,3))
    geo.setAttribute('uv',new THREE.BufferAttribute(uv,2))
    if(surface===2){
      // Separate the layered hems and hanging cords without splitting the
      // indexed textile batch. The dark pleats keep their gold edging.
      const side=parent.name.includes('R ')||parent.name.endsWith('R')?-1:1
      const zone=drape?1+panel:0
      geo.setAttribute('seam',new THREE.Float32BufferAttribute(new Float32Array(position.count).fill(side*zone),1))
    }
    if(!bins.has(parent)) bins.set(parent,[[],[],[],[]])
    bins.get(parent)[surface].push(geo)
  }
  function bake(){
    for(const [parent,sets] of bins) sets.forEach((set,i)=>{
      if(!set.length) return
      const mesh = new THREE.Mesh(mergeGeometries(set),materials[i])
      mesh.name = parent.name + [' • alloy',' • porcelain',' • textile',' • edge'][i]
      mesh.castShadow = mesh.receiveShadow = true
      parent.add(mesh)
    })
    bins.clear()
  }
  function orb(g,c,x,y,z,w,h=w,d=w,n=10){
    part(g,new THREE.SphereGeometry(1,n,Math.max(4,n/2|0)).scale(w,h,d),c,x,y,z)
  }
  function rod(g,c,a,b,r,s=r,n=10){
    const A = V(...a), B = V(...b), axis = B.clone().sub(A)
    const center = A.add(B).multiplyScalar(.5)
    part(g,new THREE.CylinderGeometry(s,r,axis.length(),n),c,...center.toArray(),new THREE.Quaternion().setFromUnitVectors(UP,axis.normalize()))
  }
  function cord(g,c,points,r,steps=18,radial=5,closed=false){
    const curve = new THREE.CatmullRomCurve3(points.map(p=>V(...p)),closed)
    part(g,new THREE.TubeGeometry(curve,steps,r,radial,closed),c)
  }
  // Cross sections are ordered from bottom to top, facing +Z.
  function shell(g,c,rows,n=12,warp=null){
    const pos = [], tri = []
    rows.forEach(([y,w,d,x=0,z=0],i)=>{
      for(let j=0;j<n;j++){
        const a = TAU*j/n, v = V(x+w*sin(a),y,z+d*cos(a))
        if(warp) warp(v,a,i,j)
        pos.push(v.x,v.y,v.z)
        if(!i) continue
        const b=i*n+j, k=i*n+(j+1)%n
        tri.push(b-n,k-n,b,b,k-n,k)
      }
    })
    const top=(rows.length-1)*n
    for(let j=1;j<n-1;j++) tri.push(0,j+1,j,top,top+j,top+j+1)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    geo.setIndex(tri)
    geo.computeVertexNormals()
    part(g,geo,c)
    return geo
  }
  // Anchor small fittings to the final warped plate, including at the
  // narrow ends of the crest where an offset of 2 mm is quite visible.
  const tri=new THREE.Triangle(),target=V(),nearest=V(),result=V()
  function surface(geometry,x,y,z){
    let distance=Infinity
    const pos=geometry.attributes.position,indices=geometry.index.array
    target.set(x,y,z)
    for(let i=0;i<indices.length;i+=3){
      tri.a.fromBufferAttribute(pos,indices[i])
      tri.b.fromBufferAttribute(pos,indices[i+1])
      tri.c.fromBufferAttribute(pos,indices[i+2])
      tri.closestPointToPoint(target,nearest)
      const d=nearest.distanceToSquared(target)
      if(d<distance){distance=d;result.copy(nearest)}
    }
    return result.toArray()
  }
  function axle(g,y,r,w,x=0,z=0){
    rod(g,iron,[x-w,y,z],[x+w,y,z],r,r,14)
    for(const s of sides) {
      const end = x+s*w
      rod(g,bronze,[end-s*.006,y,z],[end,y,z],r*1.03,r*1.01,14)
      rod(g,nickel,[end,y,z],[end+s*.009,y,z],r*.93,r*.81,14)
      rod(g,black,[end+s*.009,y,z],[end+s*.012,y,z],r*.65,r*.65,14)
      rod(g,gold,[end+s*.012,y,z],[end+s*.015,y,z],r*.32,r*.32,6)
      rod(g,iron,[end+s*.015,y,z],[end+s*.016,y,z],r*.135,r*.135,6)
      if(r>.023){
        for(let j=0;j<6;j++){
          const a=TAU*j/6,dy=y+.777*r*sin(a),dz=z+.777*r*cos(a)
          rod(g,bronze,[end+s*.008,dy,dz],[end+s*.011,dy,dz],.0026,.0022,6)
        }
      }
    }
  }
  return {orb,rod,cord,shell,axle,bake,materials,part,random,surface,iron,black,nickel,silver,gold,bronze,bone,shadow,edge,cloth,dark,weave,rope,red,rust,
    setPanel(layer){panel=layer},setSeed(initial){seed=initial}}
}

// Adjacent folds share a line, but not their normals. Long, crisp highlights
// follow the ridges all the way to the tip. Draft the contours in millimetres
// on one half of the body, then mirror and reverse winding for the other.
function folds(w,group,side,lines,colors,flip=false){
  for(let k=0;k<colors.length;k++){
    const points=[],faces=[]
    for(let j=0;j<lines[k].length;j++){
      for(const line of [lines[k],lines[k+1]]){
        const [x,y,z]=line[j]
        points.push(side*x*.001,y*.001,z*.001)
      }
      const i=j*2
      if(j)faces.push(i-2,i,i-1,i,i+1,i-1)
    }
    if((side<0)!==flip)faces.reverse()
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
    geometry.setIndex(faces)
    geometry.computeVertexNormals()
    geometry.userData.fold=true
    w.part(group,geometry,colors[k])
  }
}

// Recess only the lower face. Keep the cheek contact at the hinge, and
// carry the same setback through the gasket, groove and illuminated glass.
// z is in metres here, while the folded sheet templates use millimetres.
const inset=z=>z-.012*THREE.MathUtils.smoothstep(z,.026,.121)
const cheek=strip=>strip.map(([x,y,z])=>[x,y,1000*inset(.001*z)])

// The projecting brow, the dark gasket and the tapered ceramic jaw read
// as three distinct shapes even from the opposite end of the bridge.
function faceplate(head,s,w){
  const {rod,orb,bronze,black,bone,shadow,iron,edge,gold}=w
  const ridge=[[0,-38,136],[0,12,104],[0,55,44],[0,74,-18],[0,84,-87],[0,86,-130]]
  const crown=[[4,-38,134],[4,8,101],[4,51,44],[4,70,-18],[4,80,-87],[4,82,-130]]
  const seam=[[23,-31,116],[30,6,91],[36,38,41],[38,58,-19],[37,66,-83],[32,68,-125]]
  const side=[[42,-23,94],[48,2,77],[55,24,35],[61,38,-19],[57,41,-73],[48,43,-114]]
  const rim=[[59,-14,64],[61,-3,46],[65,9,12],[66,15,-25],[60,19,-68],[50,26,-103]]
  const line=seam.map(([x,y,z])=>[x+1.4,y-.96,z-.86])
  const inlay=ridge.map((p,j)=>p.map((v,k)=>v+(crown[j][k]-v)*[.048,.24,.49,.29,.17,.1][j]))
  folds(w,head,s,[ridge,inlay,crown,seam,line,side,rim],[gold,edge,bone,bronze,bone,bone],true)
  // Close the centre to the crest tip. The surrounding vanes rise on
  // either side, so a high front camera can see into this narrow channel.
  folds(w,head,s,[
    [ridge[5],[0,112,-194],[0,136,-255]],
    [crown[5],[4,111,-194],[1,135,-254]],
    [seam[5],[15,104,-194],[2,134,-251]]
  ],[edge,bone],true)
  const lip=[ridge[0],crown[0],seam[0],side[0],rim[0],[65,-13,29],[60,-14,-9]]
  const under=[[0,-41,134],[4,-41,133],[23,-35,116],[42,-27,94],[59,-18,64],[65,-17,29],[60,-17,-9]]
  const dark=[[0,-45,120],[4,-45,119],[22,-41,107],[40,-34,86],[54,-24,53],[57,-21,23],[52,-20,-10]]
  folds(w,head,s,[cheek(dark),under,lip],[black,shadow])
  folds(w,head,s,[[[59,-15,63],[65,-13,29],[64,-13,10],[60,-14,-9]],rim.slice(0,4)],[bone])
  for(const [x,y,z] of [seam[1],seam[2],side[1],side[2],side[3]]){
    orb(head,bronze,s*x*.001,y*.001,z*.001,.0023,.0023,.0023,6)
  }
  // Long cheek planes bridge the face to the circular temple mechanism.
  folds(w,head,s,[
    [[0,-96,81],[3,-97,81],[11,-96,76],[22,-88,67],[35,-75,48],[41,-64,29],[42,-50,-2]],
    [[0,-92,87],[3,-93,86],[15,-91,81],[24,-85,71],[38,-71,52],[47,-56,31],[48,-42,-2]],
    [[0,-62,108],[3,-62,107],[19,-64,95],[31,-67,83],[44,-59,66],[52,-42,42],[52,-31,1]],
    [[0,-46,122],[3,-46,121],[22,-47,107],[34,-49,90],[45,-44,76],[56,-31,53],[59,-25,1]],
    [[0,-41,109],[3,-41,108],[22,-41,99],[33,-40,86],[44,-36,72],[55,-27,50],[55,-23,0]]
  ].map(cheek),[bronze,0xb3a896,0xd9cab1,iron])
  const rail=path=>{
    for(let j=1;j<path.length;j++){
      const a=path[j-1],b=path[j]
      rod(head,iron,[s*a[0],a[1],inset(a[2])],[s*b[0],b[1],inset(b[2])],.00144,.00135,6)
    }
  }
  rail([[.003,-.046,.121],[.003,-.062,.107],[.003,-.093,.086],[.003,-.097,.081]])
  rail([[.034,-.049,.09],[.031,-.067,.083],[.024,-.085,.071]])
  // Dark inset below the ear, leaving the centre of the mask uninterrupted.
  folds(w,head,s,[
    [[39,-70,51],[48,-56,30],[50,-42,3]],
    [[44,-63,62],[52,-47,37],[54,-33,3]],
    [[45,-61,63],[53,-45,38],[55,-31,3]]
  ].map(cheek),[iron,bronze])
  rod(head,bronze,[s*.048,-.049,.029],[s*.054,-.049,.029],.0085,.0072,12)
  rod(head,black,[s*.054,-.049,.029],[s*.055,-.049,.029],.0036,.0033,6)
  orb(head,gold,s*.044,-.059,inset(.066),.0026,.0026,.0026,8)
}

// A single swept vane spans the nape. The dark louvres sit below it,
// framed by the ivory return. Both ends are visible in the chase view.
function nape(head,s,w){
  const {rod,cord,bone,shadow,black,iron,nickel,bronze,gold}=w
  const root=[[0,4,-62],[26,5,-60],[48,5,-47],[57,5,-30]]
  const ridge=[[0,9,-104],[26,5,-99],[51,-2,-79],[58,-5,-42]]
  const lip=[[0,-17,-210],[13,-12,-179],[44,-9,-122],[59,-9,-51]]
  const bevel=[[0,-19,-210],[13,-16,-179],[44,-13,-122],[59,-13,-51]]
  const base=[[0,-23,-116],[18,-20,-107],[44,-19,-81],[57,-18,-43]]
  folds(w,head,s,[root,ridge,lip,bevel,base],[shadow,bone,shadow,iron])
  for(let i=0;i<3;i++){
    const y=-16-i*11
    const row=[[0,y-4,-98+i*8],[26,y,-87+i*8],[46,y,-62+i*6],[57,y,-27]]
    const rim=row.map(([x,y,z])=>[x,y-6,z+3])
    const into=rim.map(([x,y,z])=>[x*.84,y-6,z+17])
    folds(w,head,s,[row,rim,into],[i===0?bronze:iron,black])
  }
  // Recessed ribbed liner between vane and gimbal.
  for(let i=0;i<3;i++){
    const k=i*6
    const line=[[25,10+k,-117-k],[40,8+k,-97-k],[54,4+k,-61-k]]
    const rib=line.map(([x,y,z])=>[x,y+2,z-2])
    const back=line.map(([x,y,z])=>[x,y+6,z+4])
    folds(w,head,s,[line,rib,back],[nickel,iron],true)
  }
  rod(head,iron,[s*.032,-.059,-.054],[s*.043,-.021,-.059],.008)
  rod(head,nickel,[s*.023,-.078,-.035],[s*.035,-.05,-.055],.005)
  cord(head,bronze,[[s*.012,-.076,-.034],[s*.022,-.065,-.058],[s*.019,-.044,-.072],[s*.016,-.017,-.086]],.0038,6)
  rod(head,gold,[s*.027,-.022,-.082],[s*.027,-.022,-.087],.0037,.003,6)
}

function mantle(g,head,w){
  const {orb,rod,cord,shell,iron,black,nickel,gold,bronze,bone,shadow} = w
  // Neck pivot sits just above the bundled scarf.
  rod(g,black,[0,.31,0],[0,.48,0],.053,.037)
  for(const s of sides){
    rod(g,nickel,[s*.035,.31,-.025],[s*.023,.463,-.031],.009)
    cord(g,bronze,[[s*.044,.385,-.016],[s*.032,.42,-.046],[s*.022,.465,-.05]],.004,7)
  }
  for(let j=0;j<3;j++){
    const h=.406+j*.012
    rod(g,iron,[0,h,0],[0,h+.006,0],.041-j*.002,.044-j*.002,12)
  }
  scarfCollar(g,w)
  // The brow, crown, and long backswept crest share a central ridge.
  orb(head,black,0,-.023,0,.057,.072,.080,16)
  shell(head,iron,[[-.103,.012,.017,0,.048],[-.084,.027,.031,0,.042],[-.047,.046,.056,0,.027],[.004,.058,.074,0,.004]],12)
  shell(head,black,[[-.075,.021,.036,0,.043],[-.044,.045,.061,0,.04],[-.022,.055,.062,0,.031],[.011,.058,.068,0,.012]],14)
  const glass=[],glassIndex=[]
  for(const s of sides){
    faceplate(head,s,w)
    nape(head,s,w)
    shell(head,iron,[[-.016,.021,.039,s*.034,-.047],
      [.014,.023,.046,s*.034,-.071],[.042,.021,.059,s*.033,-.103],
      [.077,.011,.042,s*.017,-.155],[.105,.004,.011,s*.01,-.196]],10)
    const crest=shell(head,bone,[[.003,.026,.046,s*.034,-.041],
      [.027,.031,.071,s*.037,-.067],[.041,.029,.072,s*.036,-.089],
      [.075,.021,.077,s*.027,-.126],[.122,.005,.021,s*.006,-.222],
      [.136,.001,.001,s*.0008,-.254]],12)
    cord(head,bronze,[[s*.060,.027,-.045],[s*.047,.065,-.11],[s*.029,.099,-.174]],.002,8)
    cord(head,nickel,[[s*.055,.014,-.052],[s*.049,.028,-.115],[s*.03,.077,-.167],[s*.008,.12,-.235]],.0027,10)
    // Rear fins are layered over a bronze heat shield, so narrow black
    // gaps and a single golden streak stay visible from the follow view.
    const shield=shell(head,0xca912d,[[.023,.005,.016,s*.057,-.092],
      [.044,.011,.037,s*.052,-.109],[.081,.009,.031,s*.037,-.163],
      [.119,.001,.005,s*.009,-.226]],8)
    for(let j=0;j<4;j++){
      const q=j*.011
      const vent=[[s*(.061-q*.47),.033+q,-.105-1.53*q],
        [s*(.056-q*.4),.036+q,-.119-1.57*q],
        [s*(.051-q*.34),.037+q,-.131-1.61*q]]
      cord(head,iron,vent.map(p=>w.surface(shield,...p)),.002,6,5)
    }
    for(let j=0;j<3;j++){
      const q=j*.013
      rod(head,bronze,w.surface(shield,s*(.056-q*.52),.045+q,-.13-q*1.48),
        w.surface(shield,s*(.057-q*.52),.047+q,-.136-q*1.48),.0026,.0022,6)
    }
    // Tapered visor inset into a narrow dark bezel. A single draw spans
    // both sides of the brow, keeping the leading edge bright even at LOD.
    const track=[[.008,-.045,.117,.0005],[.023,-.042,.109,.0031],
      [.039,-.036,.086,.0038],[.053,-.026,.058,.0031],[.06,-.019,.03,.0009]].map(([x,y,z,r])=>[x,y,inset(z),r])
    cord(head,black,track.map(([x,y,z])=>[s*(x-.0025),y,z-.0025]),.0072,10,7)
    for(const [i,[x,y,z,r]] of track.entries()){
      const j=glass.length/3
      glass.push(s*(x+.0035),y-r,z+.004,s*(x+.0035),y+r,z+.004)
      if(i)glassIndex.push(j-2,j-1,j,j-1,j+1,j)
    }
    for(const [i,c] of [iron,bronze,gold,0x98764f,gold,iron,gold].entries()){
      const x=.056+i*.0035, r=[.047,.044,.039,.035,.025,.023,.016][i]
      rod(head,c,[s*x,.002,-.006],[s*(x+.005),.002,-.006],r,r-.001,32)
    }
    for(let j=0;j<12;j++){
      const a=j*TAU/12
      const y=.002+.038*cos(a),z=-.006+.038*sin(a)
      rod(head,j%3?iron:gold,[s*.064,y,z],[s*.069,y,z],.0026,.0022,6)
    }
    const face=new THREE.TorusGeometry(.028,.0015,5,32).rotateY(s*PI/2)
    w.part(head,face,gold,s*.0715,.002,-.006)
    rod(head,bronze,[s*.081,.002,-.006],[s*.085,.002,-.006],.012,.011,16)
    rod(head,black,[s*.085,.002,-.006],[s*.086,.002,-.006],.006,.006,6)
    for(let i=0;i<4;i++) orb(head,bronze,...w.surface(crest,s*(.059-.005*i),.022+i*.018,-.052-i*.026),.0035)
  }
  const lens=new THREE.BufferGeometry()
  lens.setAttribute('position',new THREE.Float32BufferAttribute(glass,3))
  lens.setIndex(glassIndex)
  const eyes=new THREE.Mesh(lens,new THREE.MeshBasicMaterial({color:new THREE.Color(.21,1.58,.104),side:THREE.DoubleSide}))
  eyes.name='Reed • visor light'
  head.add(eyes)
  // A common keel closes the centre of the crest. Its gold stripe is
  // visible from behind, where the side heat shields are nearly edge-on.
  for(const s of sides){
    const keel=[[0,5,-132],[0,28,-171],[0,63,-204],[0,105,-235],[0,136,-255]]
    const stripe=[[2,5,-132],[4,28,-171],[3,63,-204],[2,105,-235],[.8,136,-255]]
    const ridge=[[15,9,-123],[25,31,-157],[20,61,-192],[13,99,-221],[1,135,-254]]
    const lip=[[23,13,-111],[31,32,-148],[26,59,-181],[16,94,-208],[2,134,-251]]
    const recess=lip.map(([x,y,z])=>[x+3,y-4,z+14])
    folds(w,head,s,[keel,stripe,ridge,lip,recess],[gold,bone,shadow,iron])
    for(const [x,y,z] of ridge.slice(0,4))orb(head,bronze,s*x*.001,y*.001,z*.001,.0027,.0027,.0027,6)
  }
}

// Three overlapping breastplates. The lower edge steps down into a V on
// either side of the sternum. The dark return sits under the next plate.
function cuirass(chest,s,w){
  const {orb,rod,gold,bronze,black,iron,nickel,silver,shadow}=w
  const rims=[
    [[10,166,86],[22,158,88],[54,132,79],[66,143,74],[91,171,61],[100,190,42]],
    [[10,201,103],[22,193,102],[62,163,93],[76,172,85],[103,200,70],[111,222,49]],
    [[10,239,110],[23,232,109],[66,205,105],[81,215,98],[115,239,78],[128,262,52]],
    [[10,289,97],[23,289,97],[75,308,76],[95,320,67],[126,312,50],[143,294,32]]
  ]
  for(let i=0;i<3;i++){
    const line=rims[i],next=rims[i+1]
    const rim=line.map(([x,y,z])=>[x,y+5,z+1])
    const returnEdge=line.map(([x,y,z])=>[x,y+1,z-10])
    const high=next.map(([x,y,z])=>[x,y+(i===2?-5:6),z-(i===2?0:5)])
    const lip=high.map(([x,y,z])=>[x,y+4,z-4])
    const lower=returnEdge.map(([x,y,z])=>[x,y+18,z-22])
    const fold=rim.map((p,n)=>p.map((v,k)=>v*.446+high[n][k]*.554+(k===2?4:0)))
    const seam=fold.map(([x,y,z])=>[x,y+2,z])
    folds(w,chest,s,[lower,returnEdge,line,rim,fold,seam,high,lip],
      [black,bronze,i===2?gold:silver,[iron,0x969488,0xc9bfb0][i],
        i===2?bronze:iron,[iron,nickel,shadow][i],nickel])
    const top=lip.map(([x,y,z])=>[x*.84,y-6,z-27])
    folds(w,chest,s,[lip,top],[iron])
    for(const j of [2,4]){
      const a=rim[j],b=fold[j]
      const [x,y,z]=a.map((v,k)=>(v*.4+b[k]*.6)*.001)
      orb(chest,bronze,s*x,y,z,.0045,.0045,.0045,8)
      orb(chest,gold,s*x,y,z+.002,.0027,.0027,.0027,6)
    }
  }
  rod(chest,iron,[s*.01,.18,.093],[s*.01,.3,.097],.006,.006,6)
}

function trunk(g,w){
  const {orb,rod,cord,shell,iron,black,nickel,silver,gold,bronze,bone,shadow} = w
  rod(g,black,[0,-.05,0],[0,.258,0],.048,.072)
  for(let i=0;i<7;i++){
    const y=.011+i*.026
    rod(g,i%2?iron:nickel,[0,y,-.018],[0,y+.017,-.018],.058,.052,8)
    orb(g,iron,0,y,-.071,.022,.019,.013)
    orb(g,gold,0,y,-.082,.006)
    const x=.028+i*.001
    for(const s of sides){
      rod(g,i%2?bronze:nickel,[s*.016,y,-.075],[s*x,y+.003,-.061],.004,.006,6)
    }
  }
  for(let i=0;i<4;i++){
    const y=.014+i*.036,r=.036+i*.005
    shell(g,i%2?iron:nickel,[[y-.017,.024,.013,0,.042],[y-.008,r,.016,0,.046],
      [y+.012,r+.007,.021,0,.046],[y+.019,r,.019,0,.044]],10)
    orb(g,bronze,0,y+.004,.065,.005)
  }
  shell(g,iron,[[.12,.058,.059],[.225,.121,.092],[.288,.146,.089],[.322,.092,.063]])
  for(const s of sides){
    for(const f of sides) {
      rod(g,nickel,[s*.044,-.036,.032*f],[s*.091,.19,.047*f],.012,.017)
      rod(g,bronze,[s*.052,.018,.036*f],[s*.062,.055,.039*f],.017)
      cord(g,black,[[s*.047,.025,f*.032],[s*.079,.109,f*.042],[s*.116,.185,f*.046]],.009)
      if(f===1){cuirass(g,s,w);continue}
      for(let i=0;i<3;i++){
        const y=.176+i*.049, x=s*(.059+i*.008), z=f*.061
        const rows=[[y-.034,.044,.028,x,z],[y-.023,.052+.003*i,.035,x,z],
          [y+.018,.06+.003*i,.042,x,z],[y+.041,.05+.005*i,.029,x,z]]
        const warp=v=>{
          const neckline=i===2?max(0,(v.y-.29)*.68)*max(0,1-(abs(v.x)/.115)**2):0
          v.y+=abs(v.x-x)*.28+v.x*s*.183-neckline
          v.z-=f*((abs(v.x)-.064)*.245+.37*neckline)
        }
        // A broad ivory chevron frames the exposed spine in the follow
        // camera. Keep the brass seam between the two ceramic lames.
        const tint=i>0?bone:shadow
        const plate=shell(g,tint,rows,12,warp)
        const lip=[],stamp=[]
        for(let j=-4;j<=4;j++){
          const a=j*PI/8
          const p=V(x+s*(.052+.003*i)*sin(a),y-.023,z+f*.035*cos(a))
          warp(p)
          lip.push(p.toArray())
          stamp.push(w.surface(plate,x+s*.052*sin(a),p.y+.02,z+f*.047*cos(a)))
        }
        cord(g,i===2?gold:bronze,lip,.0035,12)
        cord(g,bronze,stamp,.0018,11)
        orb(g,bronze,...w.surface(plate,x,y+.003,f*.101),.0055)
        for(const d of sides)orb(g,gold,...w.surface(plate,x+.033*d,y+.021,f*.105),.004,.004,.004,6)
      }
    }
    // Collarbone sockets remain part of the chest when the layered
    // pauldrons roll up. The separation line reads from the rear too.
    rod(g,iron,[s*.092,.264,0],[s*.175,.277,0],.049,.055)
    for(let i=0;i<3;i++){
      const x=.121+i*.013
      rod(g,i===1?bronze:black,[s*x,.267+.004*i,0],[s*(x+.009),.27+.004*i,0],.061,.059,14)
    }
    for(const f of sides){
      cord(g,black,[[s*.046,.054,f*.048],[s*.102,.104,f*.038],[s*.121,.183,f*.052]],.009,9)
      rod(g,silver,[s*.056,.026,f*.051],[s*.085,.137,f*.058],.006)
      rod(g,iron,[s*.068,.079,f*.053],[s*.089,.16,f*.061],.013)
      rod(g,bronze,[s*.086,.141,f*.061],[s*.091,.159,f*.061],.015,.014,10)
      rod(g,nickel,[s*.091,.159,f*.061],[s*.093,.176,f*.049],.009,.011,8)
      rod(g,gold,[s*.067,.071,f*.053],[s*.07,.082,f*.054],.014)
      rod(g,bronze,[s*.117,.259,f*.049],[s*.117,.259,f*.065],.028,.027,12)
      rod(g,iron,[s*.117,.259,f*.064],[s*.117,.259,f*.069],.023,.021,12)
      rod(g,nickel,[s*.117,.259,f*.069],[s*.117,.259,f*.072],.011,.011,6)
    }
  }
  rod(g,iron,[0,.137,-.087],[0,.316,-.105],.018)
  for(let i=0;i<6;i++) orb(g,gold,0,.165+.029*i,-.105-i*.003,.005)
  for(let i=0;i<3;i++){
    const y=.168+.048*i,z=[.089,.101,.109][i]
    shell(g,bronze,[[y-.016,.006,.009,0,z-.003],[y-.009,.014,.01,0,z],
      [y+.01,.014,.01,0,z],[y+.016,.007,.008,0,z-.002]],8)
    rod(g,iron,[0,y,z+.008],[0,y,z+.011],.009,.008,8)
    rod(g,gold,[0,y,z+.011],[0,y,z+.013],.005,.005,6)
  }
}

function leg(upper,lower,foot,s,w){
  const {orb,shell,axle,rod,cord,iron,black,nickel,bone,shadow,gold,silver,bronze}=w
  makeHakama(upper,s,w)
  rod(upper,black,[0,-.503,0],[0,-.578,0],.061,.044)
  axle(lower,0,.047,.043)
  for(const f of sides){
    // The back of the knee has two bearings and exposed slider rods.
    rod(lower,iron,[f*.026,-.027,-.033],[f*.012,-.226,-.016],.014,.008)
    rod(lower,silver,[f*.025,-.036,-.035],[f*.011,-.312,-.018],.007,.005)
    for(const t of [.08,.113,.20,.273]){
      const x=f*(.027-.051*t),z=-.037+.061*t,r=t<.18?.011:.008
      rod(lower,t<.09?bronze:iron,[x,-t,z],[x,-t-.009,z],r,r+.001,8)
    }
  }
  shell(lower,iron,[[-.092,.014,.014,0,.036],[-.048,.032,.015,0,.044],[-.014,.034,.013,0,.046],[.008,.022,.01,0,.043]],8)
  rod(lower,bronze,[0,-.024,.054],[0,-.024,.061],.017,.015)
  rod(lower,iron,[0,-.024,.061],[0,-.024,.064],.009,.009,6)
  shell(lower,iron,[[-.32,.022,.021],[-.241,.014,.017],[-.142,.022,.026],[-.065,.033,.044],[-.019,.034,.043]])
  for(const f of sides){
    rod(lower,nickel,[f*.021,-.071,-.023],[f*.01,-.236,-.014],.011,.008)
    rod(lower,silver,[f*.01,-.218,-.014],[f*.017,-.337,-.016],.006,.008)
    rod(lower,bronze,[f*.013,-.206,-.017],[f*.012,-.217,-.017],.009)
    const plate=shell(lower,f<0?iron:shadow,[[-.331,.024,.012,0,f*.022],
      [-.283,.014,.009,0,f*.019],[-.221,.013,.009,0,f*.016],[-.121,.02,.011,0,f*.03],
      [-.082,.025,.014,0,f*.033],[-.039,.023,.013,0,f*.037]],10)
    for(const d of [.065,.152,.288])orb(lower,gold,...w.surface(plate,0,-d,f*.052),.0048)
  }
  axle(foot,0,.03,.029)
  shell(foot,black,[[-.09,.055,.127,0,.059],[-.071,.058,.132,0,.059],[-.043,.046,.094,0,.028],[-.006,.03,.058]])
  shell(foot,nickel,[[-.064,.049,.097,0,.035],[-.03,.046,.078,0,.017],[.004,.027,.042]])
  for(const f of sides){
    shell(foot,bone,[[-.081,.026,.068,f*.029,.124],[-.067,.027,.073,f*.029,.124],[-.047,.023,.056,f*.026,.104],[-.024,.016,.037,f*.022,.068]],10)
    orb(foot,gold,f*.041,-.065,.18,.005)
  }
  orb(foot,shadow,0,-.053,-.048,.041,.032,.029)
  for(let j=0;j<5;j++){
    const z=-.027+.042*j
    const width=j===0?.028:.043
    for(const f of sides){
      rod(foot,j%2?bronze:nickel,[f*width,-.086,z],[f*.004,-.086,z+.018],.006,.006,6)
      rod(foot,iron,[f*width,-.086,z+.009],[f*.004,-.086,z+.027],.005,.005,6)
    }
  }
  rod(foot,bronze,[0,-.081,-.037],[0,-.091,-.037],.021,.017,10)
  rod(foot,iron,[0,-.089,-.037],[0,-.092,-.037],.009,.009,6)
  for(const f of sides){
    for(let j=0;j<6;j++){
      const x=f*(.036+.011*sin(.93*j)),z=.117+.043*sin(2.7*j)
      orb(foot,0x66503a,x,-.066-.008*sin(j),z,.003+.002*(j%2),.005,.005,5)
    }
    cord(foot,bronze,[[f*.05,-.066,.097],[f*.045,-.057,.045],[f*.035,-.035,.021]],.0032,7)
  }
  rod(foot,bronze,[0,-.043,-.071],[0,-.043,-.079],.016,.014)
  rod(foot,black,[0,-.043,-.079],[0,-.043,-.081],.007,.007,6)
}

function arm(upper,lower,hand,s,w,unarmed){
  const {orb,shell,axle,rod,cord,iron,black,silver,nickel,bone,shadow,gold,bronze}=w
  orb(upper,iron,0,-.015,0,.044)
  rod(upper,black,[0,0,0],[0,-.30,0],.046,.021)
  for(const f of sides){
    rod(upper,nickel,[0,-.083,f*.025],[0,-.281,f*.016],.016,.011)
    rod(upper,silver,[s*.016,-.128,f*.025],[s*.016,-.266,f*.016],.007)
    rod(upper,bronze,[0,-.214,f*.021],[0,-.226,f*.02],.017,.016)
    cord(upper,black,[[s*.02,-.11,f*.021],[s*.034,-.182,f*.028],[s*.025,-.272,f*.013]],.006,8)
  }
  for(let k=0;k<3;k++){
    const y=-.155+k*.078, x=s*(.033-.012*k), width=.034+.014*k-(k===2?.006:0)
    // Graduated lames, with a dropped outer corner and a recessed return
    // below the lip. Their shape remains legible when the arm is raised.
    const edgeDepth=a=>.021*s*sin(a)+.008*cos(2*a)+(.035-.008*k)*max(0,s*sin(a))**5
    const warp=(v,a,i)=>{
      v.y-=edgeDepth(a)*(i<2?1:.58)
      v.z*=1.088
      v.x+=s*(i<2?.008-.003*k:0)*max(0,s*sin(a))
    }
    const cap=shell(upper,k===0?shadow:bone,[[y-.047,width*.73,width,x],
      [y-.037,width,width*1.08,x],[y+.021,width*.89,width,x*.83],
      [y+.045,width*.55,width*.75,x*.53]],18,warp)
    const trim=[]
    for(let j=0;j<18;j++){
      const a=TAU*j/18
      const p=V(x+width*sin(a),y-.037,width*1.08*cos(a))
      warp(p,a,1)
      trim.push(p.toArray())
    }
    cord(upper,k===1?gold:bronze,trim,.0035,26,5,true)
    cord(upper,iron,trim.map(([x,y,z])=>[x*.954,y-.008,z*.952]),.0032,26,5,true)
    for(const f of sides) orb(upper,bronze,...w.surface(cap,x+s*.012,y-.005,f*width*1.06),.0047)
    for(const f of sides){
      const a=s*.87+(f<0?s*1.38:0)
      const xx=x+width*.97*sin(a),zz=width*1.055*cos(a)
      orb(upper,bronze,...w.surface(cap,xx,y-.021-edgeDepth(a),zz),.005,.005,.005,6)
    }
    const bolt=w.surface(cap,s*(width+.053),y-.015-edgeDepth(PI*.5*s),0)
    orb(upper,iron,...bolt,.008,.008,.008,10)
    bolt[0]+=s*.0045
    orb(upper,gold,...bolt,.005,.005,.005,8)
  }
  const dome=shell(upper,bone,[[.019,.059,.059,s*.007],[.03,.055,.056,s*.006],
    [.042,.036,.041],[.046,.02,.027]],14)
  for(const f of sides){
    const trim=[[s*.004,.051,.018*f],[s*.033,.042,.036*f],[s*.058,.022,.034*f]]
    cord(upper,shadow,trim.map(p=>w.surface(dome,...p)),.0026,7)
    orb(upper,bronze,...w.surface(dome,s*.032,.041,f*.031),.004,.004,.004,6)
  }
  axle(lower,0,.032,.026)
  rod(lower,iron,[0,-.018,0],[0,-.281,0],.034,.016)
  for(let j=0;j<6;j++){
    const a=TAU*j/6
    const p=t=>[sin(a)*(.034-.015*t),-.037-.213*t,cos(a)*(.034-.015*t)]
    rod(lower,j%2?silver:nickel,p(0),p(1),.008,.005,8)
    rod(lower,iron,p(.09),p(.48),.011,.009,8)
    rod(lower,gold,p(.45),p(.51),.010,.009,8)
  }
  for(const [d,r,c] of [[.045,.042,nickel],[.079,.042,bronze],[.218,.028,bronze],[.245,.03,gold],[.259,.026,nickel]]) rod(lower,c,[0,-d,0],[0,-d-.012,0],r,r*.97,12)
  shell(lower,nickel,[[-.123,.005,.008,s*.043],[-.053,.009,.034,s*.04],[.016,.008,.023,s*.039]],8)
  // Taper the gauntlet over the exposed rods. Leave the centre dark so
  // that the long paired highlights follow the forearm through a cut.
  for(const f of sides){
    const spar=shell(lower,f<0?iron:nickel,[
      [-.249,.006,.004,s*.023,f*.014],[-.215,.013,.008,s*.027,f*.017],
      [-.151,.014,.01,s*.028,f*.023],[-.091,.018,.014,s*.031,f*.027],
      [-.062,.015,.011,s*.033,f*.025],[-.044,.007,.006,s*.034,f*.02]],10)
    const trim=[.077,.13,.205,.239].map(d=>w.surface(spar,s*.04,-d,f*(.052-.13*d)))
    cord(lower,bronze,trim,.002,11,5)
    for(const p of [trim[0],trim[2]])orb(lower,gold,...p,.004,.004,.004,7)
  }
  for(let k=0;k<4;k++){
    const y=-.116-k*.027,x=.044-.002*k
    rod(lower,k%2?iron:bronze,[s*x,y,.014],[s*x,y,-.014],.0048,.0048,8)
  }
  axle(lower,-.036,.015,.046)
  for(const f of sides){
    rod(lower,nickel,[f*.015,-.262,0],[f*.013,-.294,0],.009,.007)
  }
  if(s<0){
    // The sword arm has a split porcelain vambrace. In the follow camera,
    // the exposed slot and taper carry the eye all the way into the glove.
    for(const f of sides){
      const plate=shell(lower,bone,[
        [-.243,.004,.004,-.029,f*.012],[-.222,.009,.01,-.031,f*.014],
        [-.146,.012,.016,-.039,f*.021],[-.083,.014,.019,-.042,f*.024],
        [-.069,.009,.016,-.042,f*.021],[-.062,.004,.006,-.04,f*.019]
      ],12,(v,a,i)=>{v.y+=cos(a)*f*(i<2?.012:.005)})
      const spine=[[-.033,-.23,f*.014],[-.053,-.146,f*.024],[-.055,-.082,f*.029]]
        .map(p=>w.surface(plate,...p))
      cord(lower,bronze,spine,.0023,8,5)
      for(const p of [spine[0],spine[2]])orb(lower,iron,...p,.0038,.0038,.0038,6)
    }
    const badge=shell(lower,iron,[[-.152,.005,.011,-.042],[-.089,.009,.016,-.046],
      [-.067,.006,.016,-.047],[-.061,.003,.009,-.044]],10)
    for(const y of [-.082,-.096]){
      const a=w.surface(badge,-.063,y-.003,.009)
      const b=w.surface(badge,-.063,y+.003,-.009)
      rod(lower,gold,a,b,.0027,.0027,6)
    }
    // Inset dark rubber around the wrist race, and two small stop pins.
    shell(lower,iron,[[-.278,.022,.022],[-.271,.028,.029],[-.261,.029,.029],
      [-.254,.027,.026]],14)
    for(const f of sides)rod(lower,bronze,[0,-.265,.026*f],[0,-.265,.031*f],.006,.004,8)
  }
  glove(lower,hand,s,w,joint,unarmed)
}

function markers(g){
  return {tip:joint(g,'Reed • tip',0,edgeY(1),edgeZ(1)),hilt:joint(g,'Reed • guard',0,0,.109)}
}
function sword(g,w){
  const {rod,cord,part,iron,black,gold,bronze,silver}=w
  rod(g,black,[0,0,-.198],[0,0,.104],.019,.017)
  for(let j=0;j<13;j++){
    const z=-.185+j*.021
    rod(g,j%3?iron:bronze,[0,0,z],[0,0,z+.008],.0198,.020)
  }
  for(const [z,r,c] of [[-.203,.023,gold],[.074,.031,gold],[.085,.057,bronze],[.091,.056,gold],[.096,.049,iron],[.104,.025,gold]]) rod(g,c,[0,0,z],[0,0,z+.01],r,r*.98,24)
  part(g,new THREE.TorusGeometry(.057,.004,6,28),gold,0,0,.093)
  part(g,new THREE.TorusGeometry(.047,.0026,6,28),silver,0,0,.104)
  for(let i=0;i<8;i++){
    const a=TAU*i/8,x=.041*sin(a),y=.041*cos(a)
    rod(g,gold,[x,y,.104],[x,y,.107],.004,.003,6)
  }
  for(const sign of sides){
    const braid=[]
    for(let i=0;i<91;i++){
      const a=sign*i*TAU/9
      braid.push([.019*sin(a),.019*cos(a),-.185+i*.00284])
    }
    cord(g,bronze,braid,.0017,108,3)
  }
  // Split the polished bevels from the dark fuller so each keeps its
  // highlight as the hand rotates, even in a nearly edge-on silhouette.
  const edge=joint(g,'Reed • blade',0,0,edgeZ(0))
  function bladeStrip(x0,y0,x1,y1,color){
    const pos=[],index=[]
    for(let j=0;j<=28;j++){
      const t=j/28,z=edgeZ(t)-edgeZ(0),y=edgeY(t),taper=.997-.26*t-.737*t**13
      pos.push(x0*taper,y+y0*taper,z,x1*taper,y+y1*taper,z)
      if(j){
        const b=j*2
        index.push(b-2,b-1,b,b,b-1,b+1)
      }
    }
    const geometry=new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    geometry.setIndex(index)
    geometry.computeVertexNormals()
    part(edge,geometry,color)
  }
  const section=[[0,-.024],[.005,-.014],[.008,-.006],[.005,.007],[.006,.015],
    [.003,.02],[0,.021],[-.003,.02],[-.006,.015],[-.005,.007],[-.008,-.006],[-.005,-.014],[0,-.024]]
  const bevel=[0xf6faff,0xbccde1,0x67778b,iron,0x9daebc,0xe6f2ff]
  const faces=[...bevel,...bevel.slice().reverse()]
  for(let i=0;i<faces.length;i++)bladeStrip(...section[i],...section[i+1],faces[i])
  return {...markers(g),edge}
}

export function createReed({unarmed=false}={}){
  const root=new THREE.Group()
  root.name='Reed'
  const rig=joint(root,'Reed • pelvis')
  const waist=joint(rig,'Reed • sash',0,.086,0)
  const chest=joint(rig,'Reed • spine',0,.092,0)
  const head=joint(chest,'Reed • helm',0,.485,0)
  head.scale.set(1.065,1.065,1.038)
  const w=workshop()
  trunk(chest,w)
  // Keep the wear pattern on the arms and cloth independent of the
  // number of plates or fasteners on the torso and helmet.
  w.setSeed(725049959)
  mantle(chest,head,w)
  w.setSeed(3009213934)
  const belt=makeSash(waist,w,joint,unarmed)
  const legs=[], arms=[]
  for(const s of sides){
    const side=s<0?'R':'L'
    const limb=names=>names.map(name=>joint(rig,'Reed • '+side+' '+name))
    const l=limb(['thigh','shin','foot'])
    const a=limb(['upper arm','forearm','hand'])
    legs.push(l)
    arms.push(a)
    leg(...l,s,w)
    l[0].scale.y=.663/.578
    arm(...a,s,w,unarmed)
  }
  const grip=arms[0][2]
  const {tip,hilt,edge}=unarmed?markers(grip):sword(grip,w)
  belt.legs=legs
  w.setSeed(unarmed?987747099:1669492511)
  const scarves=[streamer(chest,w,0),streamer(chest,w,1)]
  w.bake()
  const update=createMotion({root,rig,chest,waist,head,arms,legs,belt,materials:w.materials,scarves,tip,edge})
  update(0,{})
  return {root,update,tip,hilt}
}
