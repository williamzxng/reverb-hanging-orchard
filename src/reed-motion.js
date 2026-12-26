import * as THREE from 'three'
import { animateDress } from './reed-cloth.js'
import { drawGuide } from './reed-draw.js'
import { spring } from './animation-spring.js'
import { contactFraction, edgeY, edgeZ } from './edge-contact.js'
import { releaseImpact, CELL_LOCK, REPAIR_SECONDS } from './duel.js'

const {sin, cos, PI, sqrt, min, max, abs, exp, atan2, hypot} = Math
const TAU = PI*2
const clamp = x => max(0,min(1,x))
const mix = (a,b,t) => a + (b-a)*t
const angle = a => atan2(sin(a),cos(a))
const damp = (rate,dt) => 1-exp(-rate*dt)
function ease(a,b,t){
  const u=clamp((t-a)/(b-a))
  return u*u*(3-2*u)
}
function bell(start,peak,end,t){
  return ease(start,peak,t)*(1-ease(peak,end,t))
}
const V=(x,y,z)=>new THREE.Vector3(x,y,z)
const up=V(0,1,0)
const basis=new THREE.Matrix4()
const euler=new THREE.Euler(0,0,0,'YXZ')
const carry=new THREE.Quaternion(),identity=new THREE.Quaternion()
const upperLeg=.663, shin=.352, sole=.092
const shoulderLength=.296, forearmLength=.327, shoulderWidth=.17

// A two-link IK chain in the pelvis frame. Solve *after* blending the
// targets so every pivot stays connected through interrupts and recovery.
function aim(bone,origin,end,hinge){
  const y=origin.clone().sub(end).normalize()
  const z=V().crossVectors(hinge,y).normalize()
  bone.position.copy(origin)
  bone.quaternion.setFromRotationMatrix(basis.makeBasis(hinge,y,z))
}
function solve(chain,origin,target,pole,a,b,knee,dt,support=false){
  const direction=target.clone().sub(origin)
  let reach=max(abs(a-b)+.0001,min(a+b-.0001,direction.length()))
  // Approach full extension smoothly. A hard clamp at a straight elbow
  // makes the joint snap whenever a hand reaches beyond its travel.
  if(!knee){
    const limit=a+b-.048
    if(direction.length()>limit)reach=limit+.047*(1-exp((limit-direction.length())/.047))
  }
  direction.normalize()
  // Passing the free hand from behind the hip to the front of the chest
  // sends it very close to its own shoulder. Pace the radial and angular
  // motion separately so the elbow can arc through a parry interruption.
  if(support&&dt!=null){
    const prior=chain[2].position.clone().sub(chain[0].position)
    const arc=prior.angleTo(direction)
    const prevBend=Math.acos(clamp(prior.length()/(a+b)))
    const bend=Math.acos(clamp(reach/(a+b)))
    if(arc>dt*32.5){
      const axis=V().crossVectors(prior,direction).normalize()
      direction.copy(prior).normalize().applyAxisAngle(axis,dt*32.5)
    }
    const speed=dt*20
    reach=(a+b)*cos(prevBend+max(-speed,min(speed,bend-prevBend)))
  }
  const end=origin.clone().addScaledVector(direction,reach)
  const hinge=V().crossVectors(pole,direction).normalize()
  if(!knee&&dt!=null){
    // When the hand crosses the pole, the geometric solution can flip
    // elbows in a single frame. Carry the old hinge along the hand arc,
    // then turn it towards the preferred bend plane at a bounded rate.
    const previous=chain[2].position.clone().sub(chain[0].position).normalize()
    const axis=V(-1,0,0).applyQuaternion(chain[1].quaternion)
    axis.applyQuaternion(carry.setFromUnitVectors(previous,direction))
    const correction=atan2(direction.dot(V().crossVectors(axis,hinge)),axis.dot(hinge))
    const limit=dt*17
    hinge.copy(axis).applyAxisAngle(direction,max(-limit,min(limit,correction*damp(42,dt))))
  }
  const normal=V().crossVectors(direction,hinge)
  const length=(a*a-b*b+reach*reach)/(2*reach)
  const bend=origin.clone().addScaledVector(direction,length).addScaledVector(normal,sqrt(max(0,a*a-length*length)))
  if(!knee) hinge.negate()
  aim(chain[0],origin,bend,hinge)
  aim(chain[1],bend,end,hinge)
  chain[2].position.copy(end)
}

// Each row is time, blade azimuth/elevation/bank, then the gripping hand
// in metres relative to the hips. The boss contact is always at 43%.
// A broad cross cut feeds a hooked return. The closing stroke describes
// a falling diagonal, with the grip and the tip moving on separate arcs.
const cuts=[
  [
    [0,-.412,.829,-.396, -.088,.157,.49],
    [.116,-1.259,.909,-.655, -.239,.294,.33],
    [.216,-2.323,.685,-.966, -.38,.409,.175],
    [.285,-2.371,.663,-1.12, -.453,.421,.196],
    [.343,-1.548,.508,-1.16, -.389,.318,.443],
    [.43,.06,.055,-1.1, -.088,.21,.662],
    [.532,1.756,-.237,-1.179, .257,.132,.448],
    [.613,2.197,-.323,-1.138, .313,.105,.345],
    [.716,2.138,-.321,-1.026, .324,.084,.307],
    [.888,1.139,.219,-.746,.124,.168,.385],
    [1,.739,.304,-.547, .024,.188,.392]
  ],[
    [0,.739,.304,-.547, .024,.188,.392],
    [.115,.282,.024,-.721, -.133,.192,.295],
    [.238,.073,-.024,-.912, -.246,.204,.183],
    [.313,.037,-.021,-.916, -.214,.216,.267],
    [.372,.023,.021,-.808, -.113,.23,.541],
    [.43,.001,.054,-.718, -.053,.232,.756],
    [.505,-.009,.068,-.724, -.054,.236,.733],
    [.577,-.016,.082,-.703, -.071,.229,.654],
    [.739,.156,.226,-.314, -.134,.221,.346],
    [.878,.464,.467,.164,-.021,.257,.306],
    [1,.665,.856,.391, .102,.349,.328]
  ],[
    [0,.665,.856,.391, .102,.349,.328],
    [.111,.482,1.517,.553, .185,.568,.297],
    [.206,-.734,2.504,.628, .221,.733,.084],
    [.27,-.61,2.446,.608, .206,.767,.084],
    [.339,-.405,1.71,.512, .136,.648,.326],
    [.43,.056,.013,.29, -.049,.27,.68],
    [.528,-.421,-.594,.164, -.187,-.042,.544],
    [.628,-1.058,-.634,-.127, -.315,-.081,.353],
    [.757,-1.119,-.582,-.276, -.352,-.076,.279],
    [.902,-1.329,-.32,-.421, -.299,.019,.366],
    [1,-1.495,-.041,-.547, -.181,.087,.443]
  ]
]

// A riposte rises under the incoming arm. It shares the opening cut's
// azimuth and contact key, but needs its own blade angle and hand height.
// Offsetting a descending stroke with separate windup and recovery bells
// left that stroke's downward velocity intact at the middle of the arc.
const risingReturn=[
  [0,.308,.192],
  [.143,-.321,.081],
  [.252,-.477,.059],
  [.328,-.344,.085],
  [.43,.055,.21],
  [.527,.547,.358],
  [.609,.782,.443],
  [.748,.751,.406],
  [.882,.345,.281],
  [1,.088,.175]
]

// The short attack may become a held charge. Keep the initial shoulder
// lift, then carry the point around in front of the body to the left hip.
const gather=[
  [0,-1.93,.61,-1.23,-.509,.321,.314],
  [.14,-1.06,.892,-.73,-.482,.217,.425],
  [.254,.692,.272,.165,-.557,.246,.537],
  [.346,1.79,-.193,.69,-.626,.259,.519],
  [.447,2.05,-.258,.918,-.596,.225,.42]
]
// The return is still tight to the body when the input branches. Bring
// the point forward as the hips turn, then cross towards the scabbard.
const gatherReturn=[
  [0,.15,.046,-.676,-.182,.178,.409],
  [.119,.447,.163,-.324,-.243,.198,.491],
  [.232,1.273,.037,.437,-.403,.207,.629],
  [.348,1.879,-.193,.733,-.605,.241,.518],
  [.447,2.05,-.258,.918,-.596,.225,.42]
]
// Drop a high windup forward first. Blending directly into the opener's
// shoulder turn would take the edge through the neck on a held third tap.
const gatherHigh=[
  [0,-.616,2.371,.597,.157,.709,.106],
  [.106,-.524,1.587,.311,.098,.513,.335],
  [.185,.199,.826,.139,-.127,.316,.48],
  [.27,.904,.165,.404,-.418,.254,.564],
  [.357,1.852,-.161,.73,-.606,.246,.519],
  [.447,2.05,-.258,.918,-.596,.225,.42]
]
// Draw low from the hip, then sweep wide. Contact stays at 43% even
// though the preceding five frames and the following hold use different
// clocks. Keep the last key near the finish so idle owns the recovery.
const drawCut=[
  [0,2.71,-.238,1.12,.106,.115,.278],
  [.138,2.467,-.32,1.12,-.032,.103,.412],
  [.218,2.098,-.396,.985,-.023,.083,.437],
  [.285,1.812,-.334,.975,.152,.083,.449],
  [.336,1.523,-.187,1.094,.186,.138,.476],
  [.382,.938,-.031,1.27,.095,.222,.528],
  [.43,-.086,.135,1.348,-.039,.269,.524],
  [.477,-1.234,.22,1.298,-.419,.329,.535],
  [.538,-1.7,.262,1.159,-.617,.429,.279],
  [.598,-1.903,.227,1.025,-.689,.441,.099],
  [.707,-1.956,.195,.986,-.69,.412,.075],
  [.879,-1.942,.178,.943,-.679,.382,.069],
  [1,-1.931,.086,.816,-.594,.291,.112]
]
// A blade flick, a held silhouette, and a quieter return to the sash.
const flourish=[
  [0,.24,.414,.39,-.073,.26,.561],
  [.144,.114,1.436,.12,-.161,.365,.46],
  [.226,-.54,1.452,-.45,-.278,.506,.36],
  [.3,-1.37,.338,-.91,-.685,.326,.167],
  [.357,-1.87,-.285,-.731,-.69,.13,-.09],
  [.465,-1.905,-.247,-.581,-.661,.119,-.113],
  [.54,-.808,.742,-.232,-.529,.32,.308],
  [.605,1.134,.086,.461,-.548,.266,.508],
  [.647,2.03,-.243,.86,-.647,.251,.462],
  [.73,2.313,-.242,1.025,-.21,.205,.421]
]

// Shape-preserving cubic interpolation keeps exact key times and smooth
// extrema while the blade can still accelerate through the strike.
function sample(keys,t,out){
  let k=0
  while(k<keys.length-2 && keys[k+1][0]<t) k++
  const a=keys[k-1],b=keys[k],c=keys[k+1],d=keys[k+2]
  const span=c[0]-b[0],u=clamp((t-b[0])/span),v=1-u
  for(let j=1;j<b.length;j++){
    const mid=c[j]-b[j]
    const x=a?(b[j]-a[j])*span/(b[0]-a[0]):0
    const y=d?(d[j]-c[j])*span/(d[0]-c[0]):0
    const m0=x*mid>0?2*x*mid/(x+mid):0
    const m1=y*mid>0?2*y*mid/(y+mid):0
    out[j-1]=b[j]+mid*u*u*(3-2*u)+u*v*(m0*v-m1*u)
  }
}

// The ankle path through flight. Relative travel leaves and returns to the
// stance curve at ground speed. The heel comes high before the knee swings.
const flight=[
  [0,-.50,0,.42],[.14,-.72,.112,1.06],[.29,-.724,.326,1.29],
  [.48,-.338,.347,.803],[.704,.327,.182,.111],[.879,.64,.063,-.235],[1,.50,0,-.105]
]
// Unlike a running stride a walk has two short periods of double support.
// Let the toe roll off before swinging the heel through the planted leg.
const walking=[
  [0,-.50,0,.37],[.146,-.604,.033,.51],[.332,-.435,.097,.453],
  [.555,-.074,.103,.064],[.77,.329,.073,-.17],[.91,.491,.037,-.22],[1,.50,0,-.14]
]
const rise=[
  [0,0],[.053,-.217],[.112,.063],[.212,-.025],[.35,-.123],
  [.488,-.099],[.624,.041],[.66,.024],[.718,-.26],[.78,-.091]
]

// Time, pelvis height, pitch, yaw, bank, sideways and fore-aft translation.
// Independent torso support keeps both ankles grounded as a shoulder lands.
const defeat=[
  [0,1.018,.139,-.156,.018,0,.016],
  [.067,.942,-.651,.853,.257,-.079,-.126],
  [.128,.946,-.567,.691,.201,-.067,-.166],
  [.195,.907,-.079,.267,-.043,.042,-.175],
  [.247,.871,.128,.037,-.141,.075,-.17],
  [.314,.692,.394,-.068,-.112,.09,-.143],
  [.348,.732,.354,-.196,-.17,.108,-.152],
  [.372,.625,.147,-.096,-.216,.123,-.183],
  [.422,.321,-.739,.108,-.24,.126,-.304],
  [.481,.342,-.502,.266,-.337,.151,-.356],
  [.554,.282,-.716,.314,-.406,.152,-.411],
  [.612,.225,-.876,.359,-.381,.132,-.421],
  [.671,.156,-1.126,.236,-.291,.105,-.46],
  [.742,.121,-1.797,.236,-.117,.084,-.495],
  [.779,.134,-1.681,.202,-.151,.086,-.504],
  [.871,.128,-1.864,.163,-.14,.092,-.506],
  [1,.131,-1.881,.15,-.143,.092,-.509]
]

// Uneven spacing puts the weight over one heel, through the knees, then
// onto the other leg. Shoulders and hands settle at different times.
// Columns: time, load, knee dip, shoulder turn, hand lift, gaze, wrist roll.
const watch=[
  [0,0,0,0,0,0,0],
  [.54,.92,.59,.65,.18,-.34,.24],
  [1.11,.85,.34,1,.52,-.53,.39],
  [1.56,.38,.81,.76,.45,.31,.14],
  [2.09,-.93,.53,-.85,1,.59,-.74],
  [2.52,-.89,.17,-1,.63,.11,-1],
  [3.37,-.72,.26,-.76,.16,.04,-.52],
  [3.8,-.54,.84,-.54,-.31,-.32,-.09],
  [4.58,.93,.45,.76,.61,-.19,.93],
  [5.12,.83,.21,.52,.33,-.51,.82],
  [5.63,.17,.68,.31,-.24,.43,-.18],
  [6.31,-.72,.39,-.42,.11,.31,-.4],
  [6.82,-.54,.31,-.31,.23,-.04,-.27],
  [7.47,0,0,0,0,0,0]
]

// Most rotation occurs while the shoulder and the back carry the load.
// Leave a longer interval for the planted leg to push up out of the roll.
const tumble=[
  [0,0,0,0],[.135,.026,.17,.13],[.254,.133,.79,.71],
  [.381,.31,1,1],[.55,.588,.99,.92],[.71,.823,.83,.56],
  [.841,.963,.44,.15],[.984,1,0,0]
]
function pose(){
  return {
    hips:V(),chest:V(),waist:V(),look:V(),spin:V(),grip:new THREE.Quaternion(),dock:V(),
    right:V(),left:V(),fingers:V(),elbows:V(),rightFoot:V(),leftFoot:V(),
    rightAngle:V(),leftAngle:V(),rightPole:V(),leftPole:V()
  }
}
function blend(target,other,weight,hands=weight){
  for(const key of ['hips','chest','waist','look','spin'])target[key].lerp(other[key],weight)
  for(const key of ['right','left','fingers','dock','elbows'])target[key].lerp(other[key],hands)
}
function support(angles){
  const toe=angles.x>0?.186:-.068
  return sole*cos(angles.x)+toe*sin(angles.x)+.053*abs(sin(angles.z))
}

// Each boot samples its own slope, after the horizontal foot lock. Work in
// world coordinates so the uphill foot remains planted as Reed turns.
function plantOnSlope(height,root,yaw,foot,angles,air){
  const sx=sin(yaw),cz=cos(yaw)
  const x=root.x+cz*foot.x+sx*foot.z,z=root.z-sx*foot.x+cz*foot.z
  const shift=height(x,z)-root.y+air
  const w=1-ease(.10,.34,foot.y+air)
  foot.y+=shift*w
  if(!w)return
  const a=yaw+angles.y,dx=.115*sin(a),dz=.115*cos(a)
  const slope=(x0,z0)=>atan2(height(x+x0,z+z0)-height(x-x0,z-z0),.23)
  angles.x-=w*slope(dx,dz)
  angles.z+=w*slope(dz,-dx)
}

// Choose a rotation arc only once, at entry. A moving destination can cross
// the half-turn during a blend. Shortest-path interpolation alone switches
// sides in the middle of that move and flips the entire wrist in one frame.
function gripArc(){
  const previous=new THREE.Quaternion(),midpoint=new THREE.Quaternion()
  return (grip,source,fade,changed)=>{
    if(changed)previous.copy(source)
    if(previous.dot(grip)<0)grip.set(-grip.x,-grip.y,-grip.z,-grip.w)
    previous.copy(grip)
    midpoint.set(grip.x+source.x,grip.y+source.y,grip.z+source.z,grip.w+source.w).normalize()
    if(fade<.5)grip.copy(source).slerp(midpoint,2*fade)
    else grip.slerp(midpoint,2*(1-fade))
  }
}
function stance(){
  return {planted:false,contact:V(),yaw:0,delta:V(),release:0,duration:.1,active:false}
}

// Store planted ankles in the moving root frame. Changes in root translation
// and yaw are inverted before the next solve, including strafes and turns.
function anchor(anchor,foot,angles,plant,travel,turn,dt,limit,unpin,settling,guardSettle){
  // Held frames must not iterate the corrective yaw blend. The saved
  // contact is already in the moving root frame, before slope adjustment.
  if(!dt&&anchor.active&&anchor.release>0){
    foot.copy(anchor.contact)
    angles.y=anchor.yaw
    return
  }
  if(anchor.active){
    anchor.contact.sub(travel).applyAxisAngle(up,-turn)
    anchor.yaw=angle(anchor.yaw-turn)
  }
  if(plant && anchor.planted){
    const d=hypot(anchor.contact.x-foot.x,anchor.contact.z-foot.z)
    if(d>limit || abs(angle(anchor.yaw-angles.y))>.72){
      // A sharp turn needs a short correction. Give the last gathering
      // step of a stop more time to cover the distance to the ready pose.
      anchor.duration=.1+(settling?.063*ease(.16,.43,d):0)
      anchor.release=anchor.duration+.003
      anchor.delta.copy(anchor.contact).sub(foot)
      anchor.delta.y=0
      anchor.planted=false
    }
  }
  if(!plant && anchor.planted){
    anchor.delta.copy(anchor.contact).sub(foot)
    anchor.delta.y=0
    anchor.release=unpin
    anchor.duration=.1
    anchor.planted=false
  }
  if(anchor.release>0){
    anchor.release=max(0,anchor.release-dt)
    if(plant&&anchor.release<.009){
      // Lock on the last sample of the corrective step. Waiting another
      // frame here lets the boot drift during a low-fps knockback.
      anchor.release=0
      anchor.planted=true
    }
    const weight=ease(0,anchor.duration,anchor.release)
    foot.addScaledVector(anchor.delta,weight)
    angles.y+=angle(anchor.yaw-angles.y)*weight
    if(plant&&weight>.984){
      foot.x=anchor.contact.x
      foot.z=anchor.contact.z
    }
    if(plant){
      // A stationary guard skims the trailing boot into place. Keep the
      // quick clearance at toe-off, but stay low through the impact hold.
      const lift=sin(PI*weight)
      foot.y+=.057*lift/(1+3.75*guardSettle*lift)
    }
  }else if(plant){
    if(anchor.planted){
      foot.x=anchor.contact.x
      foot.z=anchor.contact.z
      angles.y=anchor.yaw
    }
    anchor.planted=true
  }
  anchor.yaw=angles.y
  anchor.contact.copy(foot)
  anchor.active=true
}

// In a reversal a boot can still be planted on the previous line of
// travel. Take the moving heel around it, sharing the correction only
// when both soles are off the ground. Leave the ground locks untouched.
function passBoots({rightFoot:r,leftFoot:l,rightAngle,leftAngle}){
  const gap=.174-.1*ease(.102,.315,abs(l.z-r.z))
  const overlap=gap-(l.x-r.x)
  if(overlap<=0)return
  const a=max(0,r.y-support(rightAngle)-.003),b=max(0,l.y-support(leftAngle)-.003)
  if(a+b===0)return
  r.x-=overlap*a/(a+b)
  l.x+=overlap*b/(a+b)
}

// For the tucked roll and fall, the contact changes from feet to shoulder,
// back and knee. Precompute support vertices from multiple directions for
// each rigid group. During motion test only those vertices against the floor.
function contactHull(rig){
  const groups=[]
  rig.traverse(bone=>{
    if(!bone.isGroup||/braid|scabbard/.test(bone.name))return
    const meshes=bone.children.filter(o=>o.isMesh&&o.name&&o.frustumCulled)
    if(!meshes.length)return
    const hull=new Set(),points=[]
    for(const child of meshes){
      const pos=child.geometry.attributes.position
      for(let k=0;k<74;k++){
        const y=2*k/73-1,r=sqrt(max(0,1-y*y)),x=r*cos(k*2.4),z=r*sin(k*2.4)
        let best=-Infinity,index=0
        for(let j=0;j<pos.count;j++){
          const dot=x*pos.getX(j)+y*pos.getY(j)+z*pos.getZ(j)
          if(dot>best){best=dot;index=j}
        }
        if(!hull.has(index)){
          hull.add(index)
          points.push(pos.getX(index),pos.getY(index),pos.getZ(index))
        }
      }
      hull.clear()
    }
    groups.push({bone,points:new Float32Array(points)})
  })
  const m=new THREE.Matrix4()
  const plane=new THREE.Quaternion(),normal=V()
  return (height,root,fallen=0,recline=0)=>{
    let floor=Infinity
    // The back, knee and hand are authored on a single plane. Lay that
    // plane down on the road during the recoil so a body settling uphill
    // is never balanced on the toes, or carried by the helmet.
    const {x,z}=root.position
    const c=cos(root.rotation.y),s=sin(root.rotation.y)
    const base=height?height(x,z):0
    let dx=0,dz=0
    if(height){
      // As the back unfolds, sample the span between heel and head.
      // This also handles resting across the eased start of the slope.
      const back=.5+.814*recline
      dx=height(x+.5*c,z-.5*s)-height(x-.5*c,z+.5*s)
      dz=(height(x+.5*s,z+.5*c)-height(x-back*s,z-back*c))/(.5+back)
    }
    const inclined=dx!==0||dz!==0
    if(inclined){
      plane.setFromUnitVectors(up,normal.set(-dx,1,-dz).normalize())
      if(fallen){
        if(fallen<1)plane.identity().slerp(carry.setFromUnitVectors(up,normal),fallen)
        rig.quaternion.premultiply(plane)
        rig.position.applyQuaternion(plane)
      }
      plane.setFromUnitVectors(normal,up)
    }
    rig.updateMatrix()
    for(const {bone,points} of groups){
      bone.updateMatrix()
      m.copy(bone.matrix)
      for(let p=bone.parent;p!==rig;p=p.parent){
        p.updateMatrix()
        m.premultiply(p.matrix)
      }
      m.premultiply(rig.matrix)
      const e=m.elements
      // The heel and the outstretched palm can straddle the start of
      // the ramp. Test the nearby support points on the actual surface.
      const tangent=e[13]-dx*e[12]-dz*e[14]
      const ax=e[1]-dx*e[0]-dz*e[2],ay=e[5]-dx*e[4]-dz*e[6],az=e[9]-dx*e[8]-dz*e[10]
      for(let j=0;j<points.length;j+=3){
        const u=points[j],v=points[j+1],w=points[j+2]
        let y=ax*u+ay*v+az*w+tangent
        if(height){
          if(y>floor+.16)continue
          const i=e[0]*u+e[4]*v+e[8]*w+e[12]
          const k=e[2]*u+e[6]*v+e[10]*w+e[14]
          y+=dx*i+dz*k+base-height(x+c*i+s*k,z+c*k-s*i)
        }
        floor=min(floor,y)
      }
    }
    rig.position.y+=.004-floor
    return inclined?plane:null
  }
}

export function createMotion(model){
  const {root,rig,chest,head,waist,arms,legs,belt,materials,scarves,tip}=model
  const ground=contactHull(rig)
  const dress=animateDress(materials[2],belt)
  const draw=drawGuide(model)
  const visor=head.getObjectByName('Reed • visor light')?.material?.color
  const lit=visor?.clone()
  const tipExtended=tip.position.clone()
  const windup=spring(17,.78),headTurn=spring(28,.78)
  const sideLift=spring(14,.9)
  const arcFrom=new THREE.Quaternion()
  const rollGuard=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.78,.35,.86,'YXZ'))
  const blendGrip=gripArc(),viaGuard=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.626,-.34,-.93,'YXZ'))
  const viaLow=new THREE.Quaternion().setFromEuler(new THREE.Euler(.941,-.554,-.7,'YXZ'))
  const viaHigh=new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.276,-.933,-.42,'YXZ'))
  const current=pose(),source=pose()
  const contacts=[stance(),stance()]
  const boots=[V(),V()],bootAngle=[V(),V()]
  const values=new Float32Array(7)
  const last=V(),travel=V()
  let initialized=false,clock=0,prev='',lastT=0,lastPhase=0,prevYaw=0,yawOffset=0
  let cycle=0,speed=0,vx=0,vz=1,sideTravel=0,sprint=0,brake=0,turnLean=0,fadeTime=1,fadeDuration=.11
  let combat=0,carryRun=0,entryRun=0,collectArm=0
  const runningElbow=V()
  let impact=0,impulse=0,lastKnock=0,braceGrip=0,carryGrip=0
  const pommel=V(),opposite=V(),reachLimit=V(),handUp=V(),fore=V()
  let highGuard=0,lowGuard=0,sideGuard=0,diagonal=0,guardElbow=0
  let airborneCut=false,airCutStart=0,leavingRoll=false
  let followStep=0,wasCaught=false,braceAfterCatch=false,joinedGuard=false,leadGuard=false
  let recoveringPhase=-1,linkedCut=0,guardArc=false,evadeFromDraw=false
  let highEscape=0,sweepGuard=false,fromReady=0
  return function update(dt,s){
    const {time=0,phase=0,forward=1,side=0}=s
    const caught=s.action==='recoil'
    // On the catch tick the simulation already owns a recoil state. Pose
    // the moving edge at its actual interception first, even at 30 Hz.
    const action=caught?s.recoilMove??'attack':s.action??'idle'
    const t=caught?s.recoilTime??.43:s.t??0
    const tick=clamp(t/((caught?s.recoilDuration:s.duration)||1)),studio=action==='studio'
    const rejected=caught?clamp((s.t||0)/(s.duration||.445)):0
    const charge=action==='charge',drawn=action==='release',power=clamp(s.charge??(drawn?1:t/.52))
    const attack=action==='attack',block=action==='parry'||action==='guard'
    const hurt=action==='hurt',roll=action==='roll',dead=action==='dead'
    const jump=action==='jump',win=action==='win',parry=action==='parry'
    const repair=action==='repair'
    const socket=repair?ease(.162,CELL_LOCK/REPAIR_SECONDS,tick)*(1-ease(.657,.943,tick)):0
    const surge=repair?bell(CELL_LOCK/REPAIR_SECONDS,.498,.664,tick):0
    const reset=!initialized||time<clock-.0001||root.position.distanceToSquared(last)>4
    const yaw=root.rotation.y
    if(reset){
      initialized=true
      prev=''
      last.copy(root.position)
      prevYaw=yaw
      cycle=speed=sprint=brake=turnLean=impact=impulse=lastKnock=yawOffset=0
      vx=sideTravel=0;vz=1
      combat=clamp(s.combat??Number(!!s.inDuel))
      carryRun=entryRun=0
      braceGrip=carryGrip=0
      contacts[0]=stance()
      contacts[1]=stance()
    }
    // Buffered jumps, rolls and repeated guard taps can restart the same
    // clip with no idle frame between the two actions.
    const moved=action!==prev||t<lastT||attack&&phase!==lastPhase
    if(moved){
      // Unbuffered inputs can leave a few idle frames between cuts.
      const overhead=prev==='attack'&&lastPhase===2?1:
        prev==='idle'&&recoveringPhase===2?1-ease(.1,.25,lastT):0
      linkedCut=attack&&phase===0&&!s.counter?overhead:0
      recoveringPhase=action==='idle'&&prev==='attack'?lastPhase:-1
      airborneCut=attack&&(prev==='jump'||s.airTime>0)
      fromReady=(prev==='parry'||prev==='guard')?1:prev==='idle'?combat:0
      // Commit to the length of the step on entry. Recomputing it as
      // the gap closes would pull the lead ankle back just before contact.
      followStep=(attack||drawn)&&!airborneCut?ease(2.29,2.72,s.strikeDistance||0):0
      if(airborneCut)airCutStart=max(0,(s.airTime??.32)-t)
      braceAfterCatch=!reset&&wasCaught&&block
      evadeFromDraw=(roll||jump)&&prev==='charge'
      leavingRoll=prev==='roll'
      for(const key in current)source[key].copy(current[key])
      collectArm=prev==='idle'&&(block||attack)?ease(.11,.218,source.left.x):0
      sweepGuard=action==='guard'&&s.threat==='sweep'&&(s.guardLead??0)<.17&&source.elbows.z<.75||
        action==='idle'&&source.elbows.z>.75
      highEscape=(roll||jump)&&(prev==='attack'||prev==='charge')?
        ease(.33,.592,source.right.y):0
      // The source already includes any corrective step. Carry that ankle
      // into the next blend once. Reapplying the release offset doubled it
      // on the first frame of a counter during a sidestep.
      // Raising the hands and then keeping them up is one continuous
      // gait. Reblending the legs here freezes a moving heel mid-step.
      joinedGuard=prev==='parry'&&action==='guard'&&!braceAfterCatch
      // From a stationary ready pose the forward boot steps out as the
      // hands rise. Latch the choice before the old pose moves with yaw.
      leadGuard=prev==='idle'&&parry&&speed<.12&&current.leftFoot.z>.182
      if(!joinedGuard)for(const foot of contacts)foot.release=0
      // A long press branches out of the moving first cut. Start the
      // charge one frame into the blend to preserve the wrist's velocity.
      fadeTime=charge&&prev==='attack'?dt:prev?t:1
      fadeDuration=parry?.054:jump?.062:airborneCut?.115:attack&&phase===2?.056:attack?.088:roll?.105:hurt?.102:dead?.093:
        prev==='attack'?.204:prev==='jump'?.149:prev==='hurt'?.167:.13
      fadeDuration+=.034*linkedCut
      // Take the weight of the opening lift through the shoulder and
      // hips before the hand accelerates. Chain cuts are already wound.
      if(attack&&phase===0&&prev==='idle'&&!linkedCut&&!airborneCut&&!s.counter)fadeDuration=.128
      if(attack&&!phase&&s.counter)fadeDuration=.113
      guardArc=parry&&source.right.x<-.304&&source.right.z<.25&&source.right.y>.08
      if(guardArc)fadeDuration=.09
      if(parry&&prev==='idle'&&combat>.45)fadeDuration=.084
      if(win)fadeDuration=.346
      if(charge)fadeDuration=.137
      if(drawn)fadeDuration=.036+.049*(1-ease(.121,.412,power))
      if(prev==='release'&&action==='idle')fadeDuration=.247
      if(prev==='parry'&&action==='guard')fadeDuration=.095
      // Let a held guard unwind from both shoulders, keeping the point up.
      // A fresh defensive input still interrupts this settle immediately.
      if(prev==='guard'&&action==='idle')fadeDuration=.233
    }else fadeTime+=dt
    // A descending cut needs the high line as the legs absorb the landing.
    // Feed the existing jump clock through touchdown, including the frames
    // where the simulation has already cleared airTime.
    const touchdown=airborneCut?ease(.5,.66,airCutStart+t):1
    const arcDelay=airborneCut
      ? mix(.037,s.threat==='stagger'?.037:s.threat==='slam'?.063:.06,touchdown)
      : .06
    const p=attack&&phase===2?
      tick-arcDelay*bell(.19,.439,.77,tick)*(s.strikeTarget??0):tick
    // Follow the raised chassis through an uphill finish. Release the
    // trailing heel with the hips so the rear leg can support the lift.
    const settled=airborneCut?touchdown*(1-ease(.05,.47,s.y||0)):1
    const riseCut=attack&&phase===2&&!s.leapBeat?
      settled*ease(0,.214,-(s.strikeDrop||0))*ease(1.73,2.01,s.strikeLift||0)*
      bell(.085,.439,.79,tick)*(s.strikeTarget||0):0
    // To chase a retreating hull the leading boot needs to land
    // underneath the point. A pinned rear heel would pull the reach down.
    const chaseStep=attack&&phase===1&&s.threat==='rebound'?
      ease(2.18,2.63,s.strikeDepth||0)*ease(1.82,2.12,s.strikeLift||0)*bell(.056,.417,.784,tick):0
    // At the end of range the forward foot has to travel with the
    // hips. Account for the sloping deck and the loaded shoulder.
    const span=(s.strikeDepth||0)
    const onLine=(s.strikeTarget||0)*(1-(s.bind||0))
    // The body starts to close distance before the edge picks up speed,
    // and carries on over the lead foot as the wrists begin to turn back.
    // Keep the exact contact band, including a tick of overrun at 120 Hz.
    const stepBeat=attack&&phase<2?
      tick+.08*bell(0,.204,.421,tick)-.094*bell(.464,.643,.98,tick):tick
    const advanceCut=((attack&&phase===0)||drawn)?
      ease(2.047,2.894,span)*bell(.146,.438,.742,stepBeat)*onLine*(1-(s.staggerReach||0)):0
    const takeoff=drawn&&s.leapBeat>0?
      ease(.191,.273,s.leapBeat)*(1-ease(.361,.487,s.leapBeat))*ease(1.991,3.11,s.strikeLift||0)*bell(.132,.433,.759,tick)*onLine:0
    // A distant rising draw steps under the knee. Share that extension
    // between the lead boot, pelvis and shoulder before the cut arrives.
    const liftStep=takeoff*ease(2.42,2.86,span)
    const catchNow=block&&s.catching
    // A last-tick deflection meets the existing hand position halfway.
    // The edge can answer immediately while the elbow and opposite arm
    // catch up over the following frames, including a cancelled attack.
    if(catchNow)fadeTime=max(parry?.021:.059,fadeTime)
    const fade=ease(0,fadeDuration,fadeTime)
    const adapt=reset||!block||catchNow?1:damp(21,dt)
    highGuard=mix(highGuard,Number(s.threat==='leap'||s.threat==='slam'),adapt)
    // Stay high during the windup. Lead with the shoulder as the eye
    // fires, turn through the low line on contact, then return to guard.
    // Compensate for the arm's damping before contact, even at 30 Hz.
    const guardLead=s.guardLead??0
    const sweep=s.threat==='sweep'?(1-ease(.071,.273,guardLead))*ease(-.21,-.066,guardLead):0
    lowGuard=mix(lowGuard,sweep,adapt)
    sideGuard=mix(sideGuard,Number(s.threat==='backhand'),adapt)
    diagonal=mix(diagonal,Number(s.threat==='hammer'),adapt)
    // Retain the outer elbow until the lower glove has cleared its cuff,
    // even if the next input changes the action on the very next tick.
    guardElbow=block?.57+.43*max(highGuard,diagonal):reset?0:guardElbow*exp(-18*dt)
    const previousHeading=prevYaw+yawOffset
    const turn=angle(yaw-prevYaw)
    // A dodge may flip gameplay yaw by pi in one tick. Preserve the previous
    // screen pose and let the roll turn over its first shoulder.
    if(roll&&moved)yawOffset=angle(previousHeading-yaw)
    if(roll)yawOffset*=1-ease(0,.15,t)*min(1,dt*37)
    else yawOffset*=exp(-32*dt)
    const heading=yaw+yawOffset
    const yawStep=angle(heading-previousHeading)
    travel.copy(root.position).sub(last)
    travel.y=0
    travel.applyAxisAngle(up,-previousHeading)
    const stepping=action==='idle'||block
    const gait=stepping||charge
    const requested=gait?s.speed||0:0
    const distance=travel.length()
    const measured=dt>0?distance/dt:requested
    const preview=s.x===undefined&&s.z===undefined
    if(preview&&distance<.00001&&requested>0){
      travel.set(-side*requested*dt,0,forward*requested*dt)
    }
    const v=preview?requested:min(requested,measured)
    // Fold the arms into close guard in stages. The hand sweeps forward
    // clear of the belt before the free hand closes around the lower grip.
    const readyGrip=clamp(s.combat??Number(!!s.inDuel))
    // Give the approach its own clock. Braking midway through the reach
    // used to shift gears just as the second hand touched the grip.
    if(action!=='idle'||combat>=1||readyGrip<=0)entryRun=0
    else if(readyGrip>combat)entryRun=max(entryRun,carryRun)
    combat+=min((4.36-2.49*entryRun)*dt,max(-3.8*dt,readyGrip-combat))
    const close=ease(0,1,combat)
    // Plant the boots on the braking beat, ahead of the hands.
    const footSet=ease(0,1-.27*entryRun,combat)
    // Choose a lead foot before the first transfer of weight. Waiting for
    // a full walking speed could replace a step already in progress.
    const startStride=gait&&speed<.08&&v>.08
    // The short stagger needs an earlier transfer onto the leading boot
    // whichever way the guard starts moving.
    if(startStride)cycle=block&&abs(forward)>.38?(forward<0?.17:.67):.61
    const oldSpeed=speed
    speed=mix(speed,v,damp(v>speed?19:14,dt))
    sprint=mix(sprint,clamp((v-oldSpeed)/3.2),damp(v>speed?39:8,dt))
    brake=mix(brake,clamp((oldSpeed-v)/2.7),damp(v<speed?36:7,dt))
    turnLean=mix(turnLean,dt>0?max(-1,min(1,turn/(dt*8))):0,damp(11,dt))
    let lead=-side,along=forward
    if(v>.04){
      // At the edge of the deck, the root can only slide along the edge.
      // Follow that tangent rather than stepping into a blocked direction,
      // which otherwise drags the supporting foot across both knees.
      if(stepping&&!preview&&measured<.9*requested){
        const clipped=ease(.1,.38,1-measured/requested)
        lead=mix(lead,(travel.x*cos(yawStep)-travel.z*sin(yawStep))/distance,clipped)
        along=mix(along,(travel.z*cos(yawStep)+travel.x*sin(yawStep))/distance,clipped)
      }
      // Rotate the previous velocity into this frame before steering.
      // Avoid forcing a new gait direction at a standing reversal.
      const x=vx*cos(turn)-vz*sin(turn),z=vz*cos(turn)+vx*sin(turn)
      const response=block&&startStride?1:damp(mix(21,14,close)*ease(.01,.74,v),dt)
      vx=mix(x,lead,response)
      vz=mix(z,along,response)
    }
    const running=ease(1.89,4.65,speed)
    const run=clamp(speed/6.18)*(.54+.46*running)
    const walk=ease(.02,.93,speed)*(1-running)
    const footSpeed=clamp(speed/1.42)
    const lateral=run*abs(vx)
    const sidestep=footSpeed*ease(.5,1,abs(vx))
    // Start shortening the stride on diagonals too, before the feet
    // could pass through each other during a change of direction.
    // Changing the sign of a strafe must not insert a forward step for
    // a frame. Let the lateral tracks narrow only as travel straightens.
    sideTravel=block?max(abs(vx),mix(sideTravel,abs(lead),damp(10,dt))):abs(vx)
    const shuffle=footSpeed*ease(.057,.83,sideTravel)
    const passing=block?shuffle:action==='idle'?shuffle*max(close,run):close*sidestep
    // A forward guard is a brisk walk with a little double support.
    // Reserve the shorter, quicker step for lateral travel.
    const cadence=ease(.03,.93,speed)*(block
      ? .94+.326*min(3.46,speed)+.204*shuffle
      : mix(.794+.244*min(2.95,speed),1.26+.89*run+.15*close,running)
        *(1+.114*lateral+(action==='idle'?.178:.072)*passing))
    cycle=(cycle+dt*cadence)%1
    const supportTime=block?.512:mix(.556,mix(.457,.294,run),running)*(1-.121*lateral-.041*passing)
    // Limit the travel of a planted ankle, preserving world-space lock.
    // A faster strafe shortens support instead of stretching the stance.
    const crossSpeed=speed*sideTravel,rate=max(.78,cadence)
    const stanceFraction=stepping?min(supportTime,(block?.272:.303)*rate/max(.1,crossSpeed)):supportTime
    const strideLength=speed*stanceFraction/rate
    // Pin the middle of support to the same beat when a forward step
    // turns sideways. Changing its duration must not skip the swing.
    const stepPhase=block?cycle+.5*(stanceFraction-.512):cycle
    const wave=TAU*(stepPhase-stanceFraction*.5)
    const stride=cos(wave), armWave=sin(wave-.18),bounce=cos(2*wave-.21)
    const breath=sin(2.75*time)+.26*sin(5.3*time+.35)+.13*sin(1.37*time)
    // Let the gait take over the idle shifts before the first heel plant.
    const quiet=1-ease(.08,action==='idle'?1.87:4.4,speed)
    sample(watch,time%7.47,values)
    const [balance,dip,shoulders,handLift,gaze,wrist]=values
    const shift=quiet*(balance+.17*sin(2.17*time))
    const alert=windup(Number(s.threat==='leap'||s.threat==='slam'||s.threat==='backhand'||s.threat==='sweep'||s.threat==='hammer'),
      dt,reset)*quiet
    const knock=hypot(s.kx||0,s.kz||0)
    if(block && knock>lastKnock+.29) impulse=min(1,.51+knock*.178)
    impact=mix(impact,impulse,damp(45,dt))
    impulse*=exp(-12*dt)
    lastKnock=knock
    const parryLift=parry ? 1-ease(.088,.347,t) : 0
    const perfect=block&&s.riposteTime>0&&s.clashAge<.43
    const braceBeat=perfect?bell(0,.084,.273,s.clashAge):0
    const release=perfect?bell(.047,.205,.43,s.clashAge):0
    const guardTravel=block?footSpeed*(1-.58*parryLift)*(1-.62*impact):0
    const guardSwing=armWave*vz+stride*sideTravel
    const guardTurn=guardTravel*(.145*guardSwing-.106*vx)+.055*breath
    const recoil=hurt ? bell(0,.21,1,p) : 0
    if(roll)sample(tumble,p,values)
    const tuck=roll?values[1]:0,over=roll?values[2]:0,turnOver=roll?values[0]:0
    const drop=dead?ease(.163,.328,p):0,fall=dead?ease(.41,.74,p):0
    const spasm=dead?bell(.739,.781,.85,p):0
    if(visor&&(dead||prev==='dead'||reset)){
      const power=dead?1-.86*ease(.131,.323,p)+.38*bell(.362,.411,.466,p)
        +.18*bell(.611,.648,.662,p)-.131*ease(.678,.747,p):1
      visor.copy(lit).multiplyScalar(power)
    }
    const salute=win?bell(.061,.194,.319,p):0
    // Let the catch seat, then incline the visor to the extinguished
    // lenses. The hands stay composed on either side of the latch.
    const seal=win?ease(.797,.985,p):0
    const bow=win?bell(.816,.923,1.074,t/(s.duration||3.35)):0
    // The preceding cut or deflection carries through after the last hit.
    // Feet follow the world-space retreat, timed from that impact.
    const exit=win?t+(s.finalMove?.action==='parry'?.188:.125):0
    const rear=source.rightFoot.z<source.leftFoot.z?0:1
    const transfer=bell(.229,.366,.534,exit)-.91*bell(.453,.602,.756,exit)
    const bounced=caught?bell(0,.336,.973,rejected):0
    const unload=1-ease(0,.765,rejected)
    const coil=attack?bell(0,.194,.4,p):0
    const drive=(attack?bell(.199,.491,.963,p):drawn?bell(.145,.49,.939,p):0)*unload
    const follow=attack?bell(.425,.719,.984,p):drawn?bell(.435,.643,.964,p):0
    const cut=attack?ease(.259,.574,p):drawn?ease(.267,.642,p):0
    const swipe=(attack?(phase===1?-1:1)*(ease(0,.18,p)-2*cut+.76*ease(.716,.981,p)):
      drawn?1-2*cut+.91*ease(.711,.997,p):charge?.7*ease(.2,.85,power):
      win?-bell(.22,.339,.652,p):0)*unload
    const hang=jump?bell(.105,.352,.649,t):0
    const pushing=jump?bell(.055,.133,.242,t):0
    const descending=jump?bell(.344,.554,.719,t):0
    const landing=jump?bell(.64,.718,.826,t):0
    const compression=jump?bell(0,.055,.119,t)+landing:0
    const base=1.052+.01*breath
    // At rest the weight is high on one nearly straight leg. The belt
    // angles under it, counter to a long open shoulder line. The watch
    // does not squat on each breath or rock both knees in unison.
    const calm=1-footSpeed
    // Counter-rotate the hips beneath a stable sightline. The running
    // shoulder line leads the pelvis and the heels whip up behind it.
    const pursuit=running*run*ease(.08,.92,vz)*(1-close)
    // Preserve the elbow bend through the first braking step. This gives
    // the hand time to gather into the grip without snapping to idle first.
    carryRun=max(carryRun-2.72*dt,ease(1.55,4.87,speed)*ease(.08,.92,vz))
    // Carry the chest over the last plant as the legs brake. Returning
    // upright ahead of the hands made the head bob back into the guard.
    const loaded=action==='idle'?max(pursuit,max(carryRun,entryRun)*(1-close)):0
    const coast=brake*loaded
    const stopping=action==='idle'?ease(.02,.18,brake)*(1-ease(.15,4.1,v))*ease(.38,.93,vz):0
    let height=base+.059*calm-.014*dip*calm-run*(.114+.029*bounce)-.034*footSpeed-.038*(sprint+brake)-.034*alert+.018*walk*bounce-.046*coast*(1-run)
    let bank=.045*shift+(.014*pursuit-.026*(1-pursuit))*armWave*run-.134*turnLean*run-.162*vx*run-.046*alert
    let twist=.093+quiet*(.099*shoulders+.028*breath)+run*(-.093+.162*armWave)+.108*walk*armWave-.133*alert
    let tilt=.048+.018*breath+.267*vz*run+.318*max(pursuit,loaded)+.145*sprint-.118*(brake-coast)+.024*run*cos(2*wave-.74)+.074*alert
    let shiftX=.057*shift-.018*stride*run+.026*vx*run-.034*walk*stride
    let shiftZ=-.017+.009*breath+.089*run+.012*shift+.013*alert+.036*pursuit
    let hipYaw=-.31*calm-.081*shift-.196*armWave*run-.116*walk*armWave
    let hipRoll=.042*shift+.051*stride*run+.046*stride*walk
    let azimuth=mix(-.871+.052*wrist,-2.365,running)+.057*breath+quiet*(.136*wrist+.097*alert)+.173*sin(wave-.45)*run
    let elevation=-.512+.053*breath+quiet*(.157*handLift+.16*alert)+run*(.17+.127*sin(wave-.55))
    let rollBlade=-.417+.174*wrist*quiet+.108*armWave*run
    const {right,left}=current
    current.dock.set(0,0,0)
    current.elbows.set(0,0,0)
    right.set(-.377-.032*run-.046*shift-.027*alert,
      -.157+.021*breath+.106*run+.097*run*armWave+quiet*(.071*handLift+.052*alert),
      .096+.066*shift+run*(.335*armWave-.13)+.089*alert)
    left.set(.351+.04*run+.028*shift+.041*alert,
      -.118+.239*run-.159*armWave*run-.052*shift+.071*alert,
      .218-.078*shift-.387*armWave*run+.054*alert)
    // The watch pose keeps a long diagonal from shoulder to knuckles.
    // Project the hand just past its soft reach so the elbow keeps a small
    // bend. As the King loads, first bring the hand forward and only then
    // raise it. The low grip points clear of the shin on the trailing side.
    const rest=quiet*(1-.7*alert)*(s.inDuel?.72:1)
    if(rest>0){
      const loosen=ease(.21,.991,handLift)
      right.lerp(V(-.398-.018*shift-.068*loosen,-.288+.019*breath+.167*loosen,-.052+.012*shift+.323*loosen),rest)
      left.lerp(V(.347+.021*shift,-.168-.019*breath,.211-.033*shift),rest)
      azimuth=mix(azimuth,-2.089+.06*wrist+.056*shift-.214*loosen,rest)
      elevation=mix(elevation,-.792+.018*breath+.068*loosen,rest)
      rollBlade=mix(rollBlade,-.45+.089*wrist,rest)
      tilt-=.021*rest
      twist-=.145*rest
    }
    if(walk>0){
      // The weight stays low beside the thigh. Hand and shoulder move
      // together rather than letting the point fan out on each step.
      right.lerp(V(-.332-.012*armWave,-.219+.038*armWave,-.041+.136*armWave),walk)
      azimuth=mix(azimuth,-2.252+.076*armWave,walk)
      elevation=mix(elevation,-.524+.045*armWave,walk)
    }
    // Let the loaded arm counter the opposite hand. The elbow drives
    // back first, with the wrist trailing into the low point of the arc.
    // Keep some of that motion through the braking step before gathering.
    const carryWeight=max(loaded,entryRun)
    if(carryWeight>0){
      const swing=sin(wave-.313),lag=sin(wave-.674)
      right.lerp(V(-.353-.056*swing,-.143+.025*swing-.022*cos(2*wave-.35),-.26+.128*swing),carryWeight)
      azimuth=mix(azimuth,-2.478-.079*lag,carryWeight)
      elevation=mix(elevation,-.265+.107*lag,carryWeight)
      rollBlade=mix(rollBlade,-.51-.070*armWave,carryWeight)
    }
    // Lead with the upper arm opposite the driving knee. The forearm
    // swings through a beat later. Build both arcs from the shoulder and
    // feed the wrist and elbow plane into the same IK as the grip.
    const free=action==='idle'&&close<1?max(ease(.084,1.46,speed),carryRun):0
    const gatherArm=ease(0,.845,combat)
    const fist=free*carryRun*(1-gatherArm)
    let carryAngle=0
    if(free>0){
      const swing=sin(wave-.108),lag=sin(wave-.397)
      const upper=mix(mix(.283+.388*swing,.529+.817*swing,carryRun),-.063,gatherArm)
      carryAngle=mix(mix(-.548+.344*lag,-1.034+.771*lag,carryRun),-1.21,gatherArm)
      // Clear the hip on the return, then bring the knuckles inboard as
      // they rise. The elbow stays bent and the wrist leads it in the run.
      const dx=.118+.013*swing-.015*carryRun,fx=mix(.054+.031*lag,.031+.056*lag,carryRun)
      const arm=sqrt(shoulderLength**2-dx**2),fore=sqrt(forearmLength**2-fx**2)
      runningElbow.set(dx,-arm*cos(upper),-arm*sin(upper))
      const shoulder=V(shoulderWidth,.279,0).applyEuler(euler.set(tilt,twist,bank)).add(chest.position)
      shoulder.add(runningElbow)
      shoulder.x+=fx
      shoulder.y-=fore*cos(carryAngle)
      shoulder.z-=fore*sin(carryAngle)
      left.lerp(shoulder,free)
    }
    // Watch for the returning arm before the two hands meet.
    const watching=action==='idle'&&!s.riposteTime
    const ready=sideLift(Number(watching&&s.threat==='backhand'),dt,reset||!watching)*(1-.665*run)
    if(watching){
      right.y+=.096*ready
      right.z+=.154*ready
      azimuth=mix(azimuth,-.84,ready)
      elevation+=.26*ready
      rollBlade-=.235*ready
    }
    if(action==='idle'&&close>0){
      // The low carry ends with the approach. Gather the hands in front
      // of the belt, then lift the point just outside the visor. Leave
      // the extra shoulder turn and the high hands for a deliberate block.
      const gather=sin(PI*close),aim=.046*shift+.055*armWave*run
      // Carry the wrist past the belt first. The returning palm meets it
      // on the way up, leaving one last beat to bring the point upright.
      const offer=ease(0,.89,combat)
      const poised=.984+.01*breath-.017*dip*calm-.022*run-.032*alert-.02*bounce*run
      height=mix(height,poised,close)
      tilt=mix(tilt,.142+.173*run*vz+.017*breath+.055*alert+.063*sprint,close)
      twist=mix(twist,-.343+.066*shift+.109*armWave*run-.103*alert-.132*run*vx,close)
      bank=mix(bank,-.052+.024*shift-.19*vx*run-.097*turnLean*run-.038*alert,close)
      hipYaw=mix(hipYaw,-.263*calm-.169*run*armWave-.146*walk*armWave,close)
      shiftX=mix(shiftX,.028+.023*shift+.043*vx*run-.014*stride*run,close)
      shiftZ=mix(shiftZ,.035+.032*vz*run-.019*alert,close)
      right.lerp(V(-.088+.016*shift-.021*alert+.02*armWave*run,
        .157+.014*breath+.057*alert+.014*run*armWave,
        .49+.016*shift+.024*run*stride+.011*alert),offer)
      right.x-=.074*gather
      right.z+=.093*sin(PI*offer)
      left.lerp(V(.025,.069,.382),close)
      left.x+=.062*gather
      left.z+=.116*gather
      left.y+=.05*gather
      azimuth=mix(azimuth,-.412+aim+.119*alert,close)
      elevation=mix(elevation,.829+.033*breath+.072*alert-.048*run+.04*stride*run,close)
      rollBlade=mix(rollBlade,-.396+.059*shift-.108*alert,close)
    }
    if(block){
      // The moving contact mark belongs in front of the sternum. Key the
      // incline and compression, then work back from the curved blade to
      // both palms. Posing the wrists first swung the middle a full arm's
      // length away during a deflect, particularly on the outside return.
      const load=parry?bell(.006,.118,.334,t):0
      // A walk rises over the supporting foot. A shuffle compresses on
      // that beat and floats briefly as the weight travels sideways.
      const settle=guardTravel*(1-1.72*shuffle)*cos(2*wave-.3)
      const turn=guardTurn*(1-.38*parryLift)
      const recoil=impact+.53*braceBeat
      const lift=parryLift+.61*load
      const high=highGuard+.55*diagonal
      height=.896+.011*breath+.067*guardTravel-.061*parryLift-.054*recoil-.016*load
        -.055*lowGuard+.013*settle+.034*release
      tilt=.249+(.036*vz-.043)*guardTravel+.045*load-.115*impact+.082*braceBeat
        -.065*release+.182*lowGuard-.08*high-.009*settle
      twist=-.577-.153*parryLift+.136*load+.084*shift+turn
        -.183*recoil+.236*release+.091*high+.096*sideGuard
      hipYaw=-.284+.286*twist+guardTravel*(.246-.156*guardSwing)-.084*braceBeat
      hipRoll=mix(hipRoll,.031*stride-.014*vx,guardTravel)
      bank=-.076+.083*lift-.099*recoil+.095*release+.05*turn
        -.074*vx*guardTravel+.043*highGuard-.118*diagonal
      shiftX=.045+.024*shift+.029*parryLift-.073*recoil-(.038+.026*stride)*guardTravel
      shiftZ=.049+.051*parryLift-.124*recoil+.052*release+(.016*vz-.038)*guardTravel

      // Keep a visible diagonal in the chase camera. The high and low
      // reactions change the height of the contact, never flip sides.
      // As the point passes level, let the wrists travel forward along
      // a shallow bow. The supporting cuff can pass under the other arm
      // instead of twisting through it when the hands turn down.
      const turnUnder=sin(PI*lowGuard)
      azimuth=.654+.052*shift+.038*lift-.045*recoil+.084*release
        +.272*turn+.114*highGuard-.054*sideGuard-.353*lowGuard-.595*turnUnder
      elevation=.582-.024*lift+.051*recoil-.11*release+.029*breath
        +.042*guardTravel*stride+.036*highGuard+.016*diagonal+.061*sideGuard
      elevation=mix(elevation,-.755+.064*impact+.032*breath,lowGuard)
      rollBlade=-.738-.116*load+.135*impact+.516*lowGuard
      current.elbows.z=lowGuard

      const sternum=V(0,.255,0).applyEuler(euler.set(tilt,twist,bank)).add(chest.position)
      const mark=V(0,edgeY(contactFraction),edgeZ(contactFraction))
        .applyEuler(euler.set(-elevation,azimuth,rollBlade))
      right.set(sternum.x-mark.x+.023*turn+.012*lift-.016*sideGuard,
        .209+.017*breath+(.184-.091*lowGuard)*parryLift+.016*settle+.045*recoil+.033*release
          +(.092-.065*parryLift)*(1-lowGuard)*(1-highGuard)*(1-diagonal)
          +.234*highGuard+.135*diagonal-.121*lowGuard,
        .386+.022*lift-.072*recoil+.043*release-.016*high+.021*lowGuard+.105*turnUnder
          +.017*guardTravel*armWave)
      left.set(0,0,-.132).applyEuler(euler).add(right)
    }else if(charge||drawn){
      // Wind through the hips, fold the right shoulder across the body,
      // then allow the head to stay trained on the opponent during the hold.
      // The body starts the release before the right wrist overtakes it.
      const load=ease(.008,.87,power)
      const seated=ease(.33,.76,power)
      const hold=charge?1:1-ease(.076,.316,p)
      const lock=charge?1:1-ease(.016,.255,p)
      const press=drawn?bell(0,.128,.282,p):0
      const speedLine=drawn?bell(.232,.437,.752,p):0
      const loaded=load*hold
      const quietGrip=charge?ease(.73,.997,power):0
      const open=drawn?.31*ease(.857,1,p):0
      const through=drawn?ease(.248,.562,p):0
      const coil=ease(.47,.963,power)
      const hunch=drawn?.097*press+.077*speedLine:.027*bell(.315,.601,.886,power)
      height=1.005-.151*loaded-.055*press-.143*drive-.057*follow+
        .033*open+.007*breath-.036*walk
      tilt=.125+.175*loaded+hunch+.313*drive+.151*follow-.064*open
      twist=.361+.474*loaded+.051*press-.22*speedLine-1.384*through+.83*open
      hipYaw=-.146+.173*loaded+.477*speedLine-.283*through+.245*open
      bank=-.088+.053*loaded-.071*press+.311*through-.199*open
      hipRoll=-.047*loaded+.119*follow
      shiftX=.069*loaded-.105*drive-.076*follow+.013*breath
      shiftZ=.067*loaded+.319*drive+.056*speedLine+.045*follow+.016*press
      // Compress *before* release, with the weight already over the
      // front leg. Let the body rise on the draw instead of dipping
      // again at the instant the wrist accelerates.
      height-=.054*coil*hold
      shiftX-=.031*coil*hold
      shiftZ+=.041*coil*hold
      tilt+=.064*coil*hold
      bank-=.071*coil*hold
      if(drawn){
        // Start the step with the release. Accelerate the wrists against a
        // steadier pelvis, carrying the compression across the impact.
        const lead=s.drawTime==null||caught?clamp(p/.43):clamp(s.drawTime/releaseImpact(power))
        const plant=ease(.43,.568,p)
        const travel=(1-ease(.495,.943,p))*(lead+.135*plant)
        const gathered=ease(.24,.77,power)*(1-ease(.46,.746,p))
        const coilLeft=coil*(1-lead)
        height=mix(height,.851+.02*travel-.054*coilLeft-.022*press*(1-coil)+.009*breath,gathered)
        shiftX=mix(shiftX,.069-.172*travel-.031*coilLeft+.013*breath,gathered)
        shiftZ=mix(shiftZ,.067+.281*travel+.041*coilLeft-.016*breath*(1-lead),gathered)
      }
      if(charge)sample(phase===1?gatherReturn:phase===2?gatherHigh:gather,power,values)
      else sample(drawCut,p,values)
      azimuth=values[0];elevation=values[1];rollBlade=values[2]
      right.fromArray(values,3)
      if(drawn)right.z+=.068*ease(.857,1,p)
      left.set(.348+.211*through-.231*open,.024+.188*through-.316*open,
        .155-.429*through+.381*open)
      if(charge){
        const reach=bell(.01,.155,.39,power)
        left.z+=.253*reach
        left.x-=.172*reach
        left.y+=.148*reach
      }
      current.dock.set(ease(.27,.419,power)*hold,seated*lock,ease(.259,.433,power)*hold)
      shiftZ-=.016*quietGrip*breath
      const bite=drawn?bell(.24,.434,.716,tick)*(s.strikeTarget??0):0
      // Follow the receding left knee with the draw. At the back of
      // the King the hull is closer and the ordinary travel is enough.
      const flank=bite*(s.staggerReach||0)*(s.strikeLeft||0)*(s.strikeFront||0)
      elevation+=.147*bite-.045*flank
      shiftZ+=.043*bite+.393*flank
      tilt+=.092*flank
      // Leave room on the outside of the return arc. On a descending
      // leap the trailing ankle is still ahead of the weight-bearing leg.
      const outside=ease(.699,.95,s.strikeLeft||0)*bite
      const ankle=s.leapBeat>.39?bite*(1-ease(.59,.631,s.leapBeat)):0
      const high=ease(2.44,2.92,s.strikeLift||0)
      const lifted=ankle*ease(1.91,2.53,s.strikeLift||0)*(1-high)
      // Meet the trailing foot first. Carry the rising arc into the
      // dangling ankle as it folds back underneath the landing.
      azimuth-=.209*high*ankle
      shiftZ+=.213*high*ankle+.082*lifted
      shiftX-=.052*high*ankle
      elevation+=.233*lifted
      azimuth-=.083*lifted
      right.y+=.116*lifted
      elevation+=.104*outside
      shiftZ+=.15*outside+.083*ankle
      azimuth-=.22*ankle
      right.x-=.073*ankle
      // The diagonal originates at the waist. Leave the lead boot
      // under the rising grip on a far cut, especially over a takeoff.
      shiftZ+=.39*advanceCut+.221*takeoff
      shiftX-=.137*takeoff
      tilt+=.072*advanceCut
      right.y+=.172*advanceCut+.102*takeoff
      elevation+=.236*advanceCut+.24*takeoff
      azimuth-=.298*takeoff
      shiftZ+=.15*liftStep
      right.z+=.055*liftStep
      right.y+=.045*liftStep
      tilt+=.053*liftStep
      // Arrest the extension over the lead leg. Let the shoulders and
      // cloth settle while the line stays visible, even on a miss.
      if(drawn){
        const finish=ease(.473,.608,p)
        const breatheOut=ease(.583,.872,p)
        const yieldPose=ease(.896,1,p)
        height=mix(height,.923+.042*breatheOut+.008*breath,finish)
        shiftZ=mix(shiftZ,.22-.049*breatheOut-.061*yieldPose,finish)
        shiftX=mix(shiftX,-.097+.024*breatheOut,finish)
        tilt=mix(tilt,.31-.087*breatheOut-.048*yieldPose,finish)
        twist=mix(twist,-.948-.079*breatheOut+.182*yieldPose,finish)
        hipYaw=mix(hipYaw,-.394-.081*breatheOut+.077*yieldPose,finish)
        bank=mix(bank,.094-.046*breatheOut-.036*yieldPose,finish)
      }
      // Partial charges still clear the sash and finish on the same beat.
      // On a light tap there is no snap to a fully seated pose.
      if(drawn&&power<.49){
        const early=(1-ease(.15,.48,power))*(1-ease(.086,.33,p))
        right.x-=.222*early
        right.z+=.318*early
        azimuth-=1.135*early
        elevation+=.341*early
      }
    }else if(attack){
      const overhead=phase===2,returnCut=phase===1
      // When the leading wrist crosses the other, carry the right elbow
      // over the left forearm. Coil the return under that outside elbow.
      if(overhead)current.elbows.y=bell(.013,.165,.555,p)
      else current.elbows.x=returnCut?1-ease(.264,.468,p):ease(.252,.457,p)
      // Carry the raised grip straight to the loaded pose. Dipping through
      // the low opener here reverses the wrist just before the next swing.
      sample(cuts[phase],p+linkedCut*max(0,.31-p),values)
      azimuth=values[0];elevation=values[1];rollBlade=values[2]
      right.fromArray(values,3)
      if(!overhead&&!returnCut&&s.counter&&!airborneCut){
        sample(risingReturn,p,values)
        elevation=values[0]
        right.y=values[1]
      }
      // Shape the tip as well as the trail. Roll the opening cut over a
      // crest and let it descend past the far hip. The return scoops under
      // that same arc. Use the simulation phase for the two sides of the
      // motion so neither can move the contact key or the held bind.
      if(returnCut){
        const around=bell(.012,.204,.423,tick)
        const scoop=bell(.116,.303,.423,tick)
        const carry=bell(.462,.665,.964,tick)
        azimuth+=1.01*around-.746*carry
        elevation+=.258*around-.692*scoop+.348*carry
        right.x+=.288*around-.131*carry
        right.y+=.048*around-.055*scoop+.039*carry
        right.z+=.184*scoop+.06*around
        rollBlade+=.58*around-.163*carry
      }else if(!overhead&&!s.counter){
        const crest=bell(.194,.328,.423,tick)
        const fall=bell(.464,.61,.884,tick)
        elevation+=.138*crest-.296*fall
        right.y+=.045*crest-.039*fall
        right.z+=.092*crest+.087*fall
        azimuth-=.137*crest+.294*fall
      }
      height=base-.142*coil-drive*(overhead?.2:.168)+.05*bell(.21,.327,.448,p)-.032*follow
      twist=overhead?.451-.756*cut:.116-.811*swipe
      hipYaw=overhead?.175-.37*drive:-.395*(ease(0,.139,p)-2*ease(.14,.493,p)+.85*ease(.535,.915,p))
      tilt=overhead?.078-.362*coil+.49*drive+.102*follow:.102+.093*coil+.276*drive+.137*follow
      bank=overhead?.139*drive:-.176*swipe
      shiftX=(overhead?1:-1)*(.071*drive-.076*coil)
      shiftZ=-.111*coil+.183*drive+.062*follow
      if(returnCut){
        // Coil on the rear leg. The hip arrives just ahead of the hand
        // and the point hangs for a short beat before the elbows draw in.
        const plant=bell(.132,.401,.703,p)
        const reachBeat=bell(.213,.453,.785,p)
        const lift=ease(.684,.997,p)
        height=base-.114*coil-.157*reachBeat-.046*lift
        hipYaw=-.213*coil+.272*plant-.214*lift
        twist=-.334*coil+.583*plant+.242*lift
        tilt=.132+.075*coil+.464*reachBeat-.085*lift
        bank=.033*coil-.173*reachBeat+.056*lift
        shiftX=.063*reachBeat-.02*coil
        shiftZ=-.091*coil+.316*reachBeat
      }
      // Drive from the back heel, presenting the edge to the near thigh.
      // The return crosses to the other leg while the vertical cut bites
      // into the upper shell. Follow the raised eye in a falling slam.
      const reach=airborneCut&&s.threat==='slam'?touchdown:settled
      const contactLoad=reach*bell(.21,.44,.72,stepBeat)*(s.strikeTarget??0)
      if(overhead){
        shiftZ+=contactLoad*.065
        right.y+=.035*contactLoad
        const overheadReach=bell(.085,.439,.79,tick)*(s.strikeTarget||0)
        height+=0.129*riseCut
        right.y+=0.174*riseCut
        shiftZ+=0.345*riseCut
        elevation+=0.139*riseCut
        azimuth+=0.103*riseCut
        // A raking arm winds away from the camera. Lead with the hip
        // and turn both wrists down to follow the receding shoulder.
        if(s.sweepBeat>0){
          const load=ease(.036,.16,s.sweepBeat)*(1-ease(.42,.538,s.sweepBeat))*overheadReach
          const long=ease(2.026,2.68,s.strikeDistance)*load
          const down=ease(.001,.332,s.strikeDrop||0)*overheadReach
          shiftZ+=.127*load+.265*long+.112*down
          right.z+=.053*load
          azimuth-=.163*load
          tilt+=.134*load
          elevation-=.158*long+.252*down
          if(airborneCut){
            shiftZ+=.142*load+.113*down
            elevation-=.132*load
            right.x-=.041*load
            const cross=overheadReach*ease(2.19,2.63,s.strikeDistance)*ease(.43,.499,s.sweepBeat)*(1-ease(.547,.627,s.sweepBeat))
            shiftZ+=.119*cross
            azimuth+=.168*cross
            elevation-=.235*cross
          }
        }
        // The same cut meets the fold before a jump or opens upward
        // through takeoff. Reverse the lead as the King pitches forward.
        if(s.leapBeat>0){
          const crouch=ease(.024,.092,s.leapBeat)*(1-ease(.164,.215,s.leapBeat))*overheadReach
          shiftZ+=.206*crouch
          elevation-=.392*crouch
          azimuth-=.106*crouch
          const follow=ease(.192,.255,s.leapBeat)*(1-ease(.565,.624,s.leapBeat))*overheadReach
          const rise=follow*ease(1.55,2.27,s.strikeLift||0)
          elevation+=.291*rise
          right.y+=.27*rise
          height+=.123*rise
          tilt-=.146*rise
          shiftZ+=.14*rise
          azimuth+=.213*rise*(1-2*ease(.46,.56,s.leapBeat))
        }
        // Meet the exposed waist under a raised arm. From above, turn
        // over the shoulder instead. Arrive on the same contact tick.
        if(s.overheadBeat>0){
          const lift=overheadReach*ease(.37,.5,s.overheadBeat)*(1-ease(.534,.617,s.overheadBeat))
          const air=ease(.08,.79,s.y||0)
          height+=(.084+.08*air)*lift
          shiftZ+=.221*lift
          tilt+=.057*lift
          tilt-=.054*lift
          azimuth+=.036*lift
          elevation+=mix(-.397,.093,air)*lift
        }
        if(s.threat==='backhand'&&airborneCut){
          const high=overheadReach*ease(2.19,2.56,s.strikeDistance)
          shiftZ+=.132*high
          azimuth+=.07*high
        }
        if(s.threat==='hammer'){
          // Drive past the high shoulder instead of stopping at apex.
          const connect=overheadReach*(1-ease(.54,.602,s.overheadBeat||0))
          elevation-=.153*connect
          shiftZ+=.132*connect
          right.y+=.107*contactLoad
          height+=.076*contactLoad
          shiftZ+=.071*contactLoad
          azimuth-=.173*contactLoad
        }
        if(s.counter){
          const settle=contactLoad*(s.staggerReach||0)
          shiftZ+=.145*settle
          right.y+=.141*settle
          height+=.047*settle
          azimuth-=.108*settle
        }
        if(s.threat==='slam'){
          // A simultaneous slam folds the housing under a jumping Reed.
          // Bring the descending edge down behind the leading shoulder.
          const fold=overheadReach*(1-ease(1.31,1.86,s.strikeLift??2))*(1-ease(.67,.743,s.overheadBeat||0))
          shiftZ+=.216*fold
          elevation-=.322*fold
          azimuth-=.132*fold
          right.y-=.059*fold
          // When the King has already landed, meet the folded front
          // plate lower, with the elbows in front of the chest.
          const grounded=contactLoad*ease(.627,.732,s.overheadBeat||0)
          right.y-=.143*grounded
          shiftZ+=.13*grounded
          elevation-=.171*grounded
          azimuth-=.103*grounded
          right.y+=.213*contactLoad
          right.z+=.117*contactLoad
          azimuth-=.214*bell(.444,.489,.594,tick)
          height+=.069*contactLoad
          if(!airborneCut)elevation+=.13*contactLoad
          tilt-=.129*contactLoad
          if(airborneCut){
            right.y+=.178*contactLoad
            right.z+=.048*contactLoad
            shiftZ+=.092*contactLoad
            azimuth+=.46*contactLoad
            height+=.07*contactLoad
            elevation+=.095*ease(.65,.78,airCutStart+t)*contactLoad
          }
        }
      }else{
        // Carry the opener past the centreline. On a counter the near leg
        // is folded forward, so the return meets it earlier on the edge.
        const opening=phase===0
        azimuth+=(opening?(s.counter?.251:.285):(s.counter?-.412:-.135))*contactLoad
        elevation+=(opening?(s.counter?.169:.125):(s.counter?.021:.079))*contactLoad
        shiftZ+=(opening?(s.counter?.28:.231):.173)*contactLoad
        if(opening&&!s.counter){
          shiftZ+=.352*advanceCut
          shiftX+=.108*advanceCut
          right.y+=.081*advanceCut
          elevation+=.16*advanceCut
          right.z+=.065*contactLoad
          right.y+=.051*contactLoad
          shiftZ+=.095*contactLoad
          elevation+=.18*contactLoad
          // On a long step into a stagger the near knee folds away.
          // Turn the shoulder into the opening over the whole downswing.
          const push=(s.staggerReach||0)*contactLoad
          const flank=(s.strikeFlank||0)*push
          const lean=ease(2.035,2.49,s.strikeDistance||0)*push
          const across=ease(2.18,2.51,s.strikeDistance||0)*flank
          const high=ease(1.6,1.94,s.strikeLift||0)
          shiftZ+=(.121+.177*high)*flank+(.215+.167*(s.strikeFront||0))*lean
          tilt+=.182*lean
          twist+=.21*lean
          azimuth-=.108*lean+.841*across
          right.x-=.191*across
          elevation+=.042*lean+.013*across
          right.z+=.10*lean
          // Follow the hip back as the King coils onto the rear foot.
          // Start the long step sooner than the arm to avoid a late snap.
          // Take a longer stride under a high carriage. Lead with
          // the hips rather than stretching the spine at the hit.
          const tall=ease(1.52,1.868,s.strikeLift||0)*contactLoad*(1-(s.staggerReach||0))
          shiftZ+=(.104+.101*ease(1.89,2.29,s.strikeLift||0))*tall
          shiftX+=.053*tall
          right.y+=.033*tall
          const distant=ease(.132,.237,(s.strikeDepth||0)-(s.strikeDistance||0))
          const coilBack=s.leapBeat>0?1-ease(.159,.22,s.leapBeat):0
          shiftZ+=.302*coilBack*bell(.092,.431,.814,stepBeat)*(s.strikeTarget||0)
          shiftZ+=.145*distant*contactLoad*(1-coilBack)
          right.z+=.057*coilBack*contactLoad
          tilt+=.137*coilBack*contactLoad
          elevation+=.11*coilBack*contactLoad
        }else if(opening){
          if(s.threat==='leap'||s.threat==='backhand'){
            azimuth-=.061*contactLoad
            elevation+=.119*contactLoad
            shiftZ+=.067*contactLoad
          }
          shiftZ+=.132*(s.staggerReach||0)*contactLoad
          twist+=.374*contactLoad
          tilt+=.143*contactLoad
          right.z+=.109*contactLoad
          right.y+=.066*contactLoad
          azimuth-=(s.threat==='backhand'?.016:.062)*contactLoad
        }else if(returnCut){
          // Present the point under the shoulder when countering. As
          // the King folds forward the return meets the breastplate.
          const stagger=(s.staggerReach||0)*contactLoad
          right.z+=.082*contactLoad
          azimuth-=(s.counter?.153:.019)*contactLoad
          elevation+=(s.counter?.164*contactLoad:.143*stagger)
          right.y+=s.counter?.143*contactLoad:.068*stagger
          shiftZ+=.094*stagger*(s.strikeLeft||0)
          // Lift both arms together as the core rises. During takeoff
          // the nearer foot swings out to the side. Shift weight with
          // that arc before the wrist accelerates, then come back down.
          if(!s.counter&&s.strikeLift){
            const spring=ease(.22,.28,s.leapBeat)*(1-ease(.41,.57,s.leapBeat))
            const follow=bell(.089,.452,.833,tick)*(s.strikeTarget||0)*(1-(s.bind||0))
            const lift=mix(clamp((s.strikeLift-1.403-.182*stagger)/.664),1,spring)*follow
            const chase=ease(2.319,2.644,s.strikeDepth)*lift*(1-spring)
            elevation+=.529*lift*(1-.622*spring)
            shiftZ+=.315*chaseStep
            azimuth+=.138*chaseStep
            tilt+=.147*chaseStep
            height+=.184*chaseStep
            elevation+=.128*chaseStep
            const descend=s.leapBeat>0?ease(.456,.541,s.leapBeat)*(1-ease(.588,.634,s.leapBeat))*lift:0
            shiftZ+=.218*descend
            shiftX-=.082*descend
            height+=.054*descend
            tilt+=.143*descend
            azimuth-=.41*descend
            right.x-=.134*descend
            right.z+=.104*chase
            shiftZ+=.315*chase
            tilt+=.144*chase
            height+=.073*chase
            right.y+=.184*lift
            shiftZ+=.116*lift
            // Follow the leading shin on takeoff. Let the back foot
            // fold away before the return turns under the rising knee.
            const toe=spring*follow
            const lead=toe*(1-ease(.31,.39,s.leapBeat))
            const high=lead*ease(.274,.307,s.leapBeat)
            azimuth+=.544*toe-1.047*lead-.122*high
            shiftX+=.146*toe-.25*lead
            right.x+=.09*toe-.16*lead
            shiftZ+=.244*toe+(.154*ease(2.10,2.66,s.strikeDepth||0)-.138)*lead
            elevation+=.283*high
            right.y+=.169*high
          }
        }
      }
      // On a circling riposte the far knee recedes from the leading arm.
      // Turn through the shoulder. The return already crosses that line.
      if(s.counter&&phase!==1&&!airborneCut){
        const reach=(s.strikeFlank||0)*contactLoad
        twist+=.21*reach
        tilt+=.16*reach
        azimuth-=.16*reach
        elevation+=.06*reach
        right.x-=.024*reach
        right.y+=.084*reach
        right.z+=.16*reach
      }
      hipRoll=returnCut?-.054*drive:.084*swipe
      left.set(.371+.163*swipe,.162-.118*cut+.071*coil+.071*follow,.146-.328*drive+.219*swipe-.063*follow)
      if(overhead){
        const hold=V(0,0,-.135).applyEuler(euler.set(-elevation,azimuth,rollBlade))
        left.copy(right).add(hold)
        left.x+=.061
      }
      // Redirect the stored recoil into a compact rising return. The
      // contact pose and input window are preserved.
      if(s.counter&&!airborneCut){
        const load=bell(0,.173,.424,p),through=bell(.434,.627,.995,p)
        const direction=phase===1?-1:1
        height-=.083*load-.066*through
        tilt+=.106*load-.074*through
        hipYaw+=direction*(.137*load-.189*through)
        twist+=direction*(.261*load-.242*through)
        bank+=direction*(.142*load-.108*through)
        if(!overhead&&!returnCut){
          right.z+=.084*load
          azimuth+=direction*(.29*load-.21*through)
          left.x+=.13*through
        }
      }
      // Precede the hands with the shoulders and keep turning after
      // contact. The returning hand scoops, the cross cut carries
      // sideways and the overhead folds down through the landing.
      const gather=bell(.013,.221,.387,tick)
      const carryThrough=ease(.467,.619,tick)*(1-ease(.762,.993,tick))
      const torque=(overhead?1:returnCut?-.66:-1)*(gather-.83*carryThrough)
      twist+=.279*torque
      hipYaw-=.116*torque
      bank+=.087*torque
      if(returnCut){
        shiftX-=.052*gather
        shiftZ-=.066*gather
        tilt+=.074*gather-.096*carryThrough
      }else if(overhead){
        bank+=.114*carryThrough-.119*gather
        tilt+=.163*carryThrough
        shiftX-=.071*carryThrough
      }else{
        bank+=(s.counter?.091:-.087)*gather
        shiftX+=.067*carryThrough
        shiftZ+=.059*carryThrough
        tilt+=.081*gather
      }
      if(overhead){
        // When a near target moves the contact up the falling arc,
        // carry the wrist across with it. Otherwise the tip crosses
        // the body twice as the edge passes through vertical.
        const guided=s.strikeTarget||0
        azimuth+=.356*(1-guided)*bell(.294,.339,.431,p)
        right.x+=guided*(.073*bell(.31,.373,.408,p)-.122*bell(.384,.428,.55,p))
      }
      // A cut can replace the jump clip while gravity keeps running.
      // Yield the knees on the actual touchdown, even mid-follow-through.
      if(airborneCut){
        const yieldKnees=bell(.646,.716,.858,t+airCutStart)
        height-=.132*yieldKnees
        tilt+=.173*yieldKnees
        shiftZ+=.046*yieldKnees
      }
    }else if(jump){
      sample(rise,t,values)
      height=1.007+values[0]
      // The leading knee rises before the elbow reaches its crest. Extend
      // out of the apex, counter-rotate and reach for the landing.
      const sweep=bell(.127,.291,.56,t)
      const open=bell(.359,.582,.744,t)
      tilt=.138+.419*compression+.27*hang+.125*run-.194*pushing-.163*descending
      twist=.139+.627*hang-.292*pushing-.434*open
      hipYaw=.09-.43*sweep+.21*descending
      hipRoll=-.145*sweep+.081*landing
      bank=-.063-.246*sweep+.18*open-.093*landing
      shiftX=-.018+.077*hang-.049*descending
      shiftZ=.104*compression-.065*pushing+.038*hang
      right.set(-.391-.183*hang-.154*open,-.132+.279*hang-.039*compression+.221*open,
        -.024-.146*hang+.287*open)
      left.set(.297+.173*hang+.25*open,-.043+.601*sweep+.28*pushing+.269*open,
        .216+.078*sweep-.322*compression-.214*open)
      azimuth=-2.14+.473*hang+.488*open
      elevation=-.421+.43*hang-.081*compression+.211*open
      rollBlade=-.83-.39*hang+.46*open
    }else if(roll){
      const brace=bell(.091,.262,.455,p),recover=bell(.565,.772,.983,p)
      height=mix(1.024,.557,tuck)
      tilt=.23+.89*tuck+.125*brace+.264*recover
      bank=-.36*over+.18*recover
      twist=.07-.48*over+.196*recover
      hipYaw=.09-.37*over
      shiftX=.104*brace-.063*recover
      shiftZ=.06-.17*tuck+.051*recover
      right.lerp(V(-.33,.026,.347),tuck)
      left.lerp(V(.211,.215,.505),tuck)
      left.lerp(V(.246,.201,.814),brace)
      left.lerp(V(.303,.037,.46),recover)
      azimuth=mix(-2.18,-PI*.5,ease(0,.244,p))
      elevation=-.33*(1-ease(0,.16,p))-.15*ease(.79,.99,p)
      rollBlade=.03
    }else if(repair){
      // Retrieve the cell at the sash, press into the V on the breastplate,
      // then let the sternum and visor lift in response to the pulse. Anchor
      // the palm in chest space throughout the lock so it moves with the ribs.
      const take=ease(0,.146,p)*(1-ease(.391,.61,p))
      const turn=ease(0,.232,p)*(1-ease(.623,1,p))
      const load=bell(.042,.315,.548,p)
      height-=.122*turn+.066*load-.065*surge
      tilt+=.244*turn+.111*load-.288*surge
      twist-=.462*turn+.179*load-.183*surge
      hipYaw+=.151*turn
      bank-=.128*turn-.078*surge
      shiftZ+=.055*load-.023*surge
      right.lerp(V(-.445,-.151,-.187),turn)
      left.lerp(V(.214,.021,.187),take)
      left.z+=.141*bell(.179,.281,.38,p)
      const cell=V(-.008,.211,.163-.009*surge).applyEuler(euler.set(tilt,twist,bank)).add(chest.position)
      left.lerp(cell,socket)
      left.x+=.083*bell(.667,.819,.99,p)
      azimuth=mix(azimuth,-2.428,turn)
      elevation=mix(elevation,-.282+.15*surge,turn)
    }else if(hurt){
      height-=.185*bell(.088,.394,1,p)
      twist+=.613*recoil
      bank-=.25*recoil
      tilt-=.652*recoil-.18*bell(.32,.75,1,p)
      shiftZ-=.16*recoil
      right.lerp(V(-.569,.109,-.133),recoil)
      left.lerp(V(.482,.281,-.101),recoil)
      azimuth+=.61*recoil
      elevation+=.254*recoil
    }else if(dead){
      // Recoil, an uneven drop to one knee, a failed recovery on the
      // left palm, then the shoulder lands. Keep the loose parts trailing.
      const shock=bell(0,.072,.251,p)
      const fail=bell(.282,.433,.615,p)
      const give=bell(.397,.581,.763,p)
      sample(defeat,p,values)
      ;[height,tilt,twist,bank,shiftX,shiftZ]=values
      hipYaw=.17*shock-.134*drop
      // The shoulder takes the blow first. Let the wrist trail it,
      // arrest the falling blade on the knee beat, then lose the lift.
      const lag=bell(.047,.142,.268,p),struggle=bell(.314,.393,.621,p)
      right.set(-.409-.109*shock-.164*drop-.073*fall+.187*struggle,
        -.12+.341*shock+.166*lag+.178*drop-.109*fall+.075*spasm-.017*ease(.778,.919,p)+.149*struggle,
        .181+.133*shock+.085*lag-.191*drop-.175*fall+.132*struggle)
      // The supporting elbow yields under the ribs. Keep the hand
      // planted behind the hip until the forearm can slide clear.
      const release=ease(.53,.838,p)
      left.set(.348+.165*shock-.053*drop+.148*release,-.145+.41*shock-.188*fail+.078*drop-.078*give-.014*release-.011*ease(.741,.834,p),
        .131-.131*shock-.473*drop+.592*release-.052*give)
      azimuth=-1.275+.269*shock-.376*lag+.016*drop-.151*struggle
      elevation=-.61+.216*shock+.408*lag+.35*drop+.191*fall+.045*spasm+.102*struggle
      rollBlade=-.11+.093*drop-.617*ease(.6,.894,p)
    }else if(win){
      const flick=bell(.217,.327,.521,p),lift=bell(.425,.625,.797,p)
      const close=ease(.602,.781,p),settle=ease(.823,.973,p)
      const catchGrip=bell(.755,.79,.836,p)
      sample(flourish,p,values)
      azimuth=values[0];elevation=values[1];rollBlade=values[2]
      right.fromArray(values,3)
      left.set(.334+.183*flick,-.113+.209*salute+.172*lift,.225-.37*flick)
      height=1.031+.064*ease(0,.193,p)-.109*flick-.06*lift-.063*close+.063*settle
      height-=.112*bell(.247,.449,.666,exit)+.042*bell(.572,.701,.828,exit)
      tilt=.131-.159*salute+.144*flick+.162*lift+.143*close-.278*settle
      twist=.091+.269*salute-.772*flick+.32*lift+.568*close-.15*settle
      bank=.061*salute+.158*flick-.126*close+.074*settle
      hipRoll=-.044*flick+.047*close
      hipYaw=-.103+.26*salute-.331*flick+.236*lift-.179*settle
      shiftX=-.056*flick+.041*close-.033*settle+(rear?-.076:.076)*transfer
      shiftZ=.084*flick-.014*settle+.066*transfer+.126*bell(.292,.476,.598,exit)
      tilt+=.067*seal+.149*bow+.009*breath*seal
      twist-=.311*seal+.037*bow
      bank+=.038*seal
      height+=(.048+.006*breath)*seal-.02*bow
      shiftZ+=.047*seal+.019*bow
      hipYaw+=.142*seal
      hipRoll+=.019*seal
      current.dock.set(ease(.568,.658,p),ease(.661,.797,p)-.019*catchGrip,ease(.519,.647,p))
    }
    if(caught){
      // An arrested edge rebounds against the incoming arc, driven from
      // the elbows. The chest recoils a beat later, then the hips recenter.
      const side=drawn||phase===1?1:-1
      const redirect=bell(0,.238,.847,rejected)
      const settle=ease(.363,.991,rejected)
      const hit=bell(0,.419,.964,rejected)
      height-=.102*hit
      height=mix(height,.966,settle)
      shiftX+=side*.098*hit
      // Dissipate the lunge instead of re-applying it as the rebound
      // ends. The rear heel receives the load before the lead step.
      shiftZ=mix(mix(shiftZ,-.092,bounced),.024,settle)
      twist=mix(mix(twist,-side*.713,redirect),.173,settle)
      tilt=mix(mix(tilt,-.343,hit),.204,settle)
      bank=mix(bank-side*.241*hit,0,settle)
      hipYaw=mix(hipYaw,-.215,settle)
      right.lerp(V(side*.218,.476,.438),redirect)
      left.lerp(V(.428,.163,-.041),hit)
      azimuth+=side*1.188*redirect
      elevation+=.891*redirect
      right.lerp(V(-.152,.134,.494),settle)
      current.elbows.x=mix(current.elbows.x,1,redirect)*(1-settle)
      left.lerp(V(.308,.069,.213),settle)
      azimuth=mix(azimuth,side*.374,settle)
      elevation=mix(elevation,.547,settle)
    }
    current.hips.set(shiftX,height,shiftZ)
    current.chest.set(tilt,twist,bank)
    current.waist.set(.06*run-1.29*fall+.32*tuck,hipYaw,hipRoll)
    const idleLook=action==='idle'?quiet:0
    const eyes=headTurn(-.143*turnLean+idleLook*(.17*gaze+.041*sin(3.6*time))-.146*swipe,dt,reset)
    current.look.set(-tilt*.819+.031*breath+.662*tuck+.17*hang+.233*salute-idleLook*.212*alert+.21*landing,
      -twist*.855+eyes,-.56*bank-.043*shift)
    if(block){
      current.look.x+=.087*parryLift+.115*braceBeat-.036*release+.028*bounce*guardTravel
      current.look.y-=.28*guardTurn+.08*parryLift
      current.look.z+=.07*parryLift-.062*guardTravel*armWave
    }
    if(attack||drawn){
      const gather=bell(.04,.218,.433,tick)
      current.look.x+=.092*gather-.069*follow
      current.look.z+=.082*(drawn?-1:1)*(gather-follow)
    }
    if(repair){
      current.look.x+=.529*bell(0,.251,.493,p)-.218*surge
      current.look.y-=.136*socket
    }
    if(win){
      current.look.x+=.198*bell(.613,.8,.933,p)+.176*seal+.159*bow
      current.look.y-=.096*seal
      current.look.z+=.039*seal
    }
    if(dead){
      current.look.x=-.332*bell(.02,.118,.227,p)+.524*bell(.162,.325,.448,p)
        +.385*bell(.414,.529,.702,p)+.321*fall+.156*bell(.697,.742,.79,p)-.066*spasm
      current.look.y=-.243*drop-.597*fall-.373*ease(.733,.927,p)
      current.look.z=-.137*fall
    }
    current.spin.set(roll?TAU*turnOver:0,0,-.282*over)
    current.grip.setFromEuler(euler.set(-elevation,azimuth,rollBlade))
    current.fingers.set(-.19-run*.31+.32*armWave*run-.711*hang+.179*shift,.11+twist*.18,.164+.32*drive+.115*wrist*idleLook)
    if(free>0){
      current.fingers.lerp(V(carryAngle,.085,.112),free*(1-close))
    }
    if(repair)current.fingers.lerp(V(-.188,-1.416,-1.842),socket)
    if(dead){
      // Catch the fall on the heel of the palm. As the elbow collapses
      // the fingers fan away from the hip along the ground.
      const brace=ease(.19,.421,p)
      current.fingers.set(.397*bell(.152,.291,.422,p),-1.332*fall,.307*drop+1.104*brace)
    }
    draw.guide(current,drawn)
    if(drawn){
      // The sheath pivots away under the hand. Absorb that swivel at
      // the wrist so it doesn't wind across the opposite hip and back
      // just as the blade emerges.
      const swivel=bell(.032,.187,.303,p)*ease(.25,.72,power)
      right.x+=.223*swivel
      right.y-=.109*swivel
      // Leave the mouth over the top of the exposed edge, then close
      // around the pommel on the last part of the draw. A straight path
      // from the sash crossed the moving edge and reversed the wrist.
      left.lerp(V(.12,.254,.432),bell(.016,.214,.366,p))
      const over=bell(.126,.304,.407,p)
      left.x-=.171*over
      left.z+=.237*over
      left.y+=.048*over
    }

    if(studio){
      // Only used by the model turntable. Leave deliberate clearance
      // between the elbows, flared trouser pleats and the two tassels.
      current.hips.set(0,1.098,0)
      current.waist.set(0,0,0)
      current.chest.set(0,0,0)
      current.look.set(0,0,0)
      current.fingers.set(0,0,.533)
      current.grip.setFromEuler(euler.set(0,0,-.533))
      right.set(-.49,-.153,0)
      left.set(.49,-.153,0)
    }

    for(let i=0;i<2;i++){
      const sign=i?1:-1,u=(1+stepPhase+i*.5)%1
      const foot=i?current.leftFoot:current.rightFoot
      const angles=i?current.leftAngle:current.rightAngle
      const pole=i?current.leftPole:current.rightPole
      let lift=0, pitch=0, path=.5-u/stanceFraction
      let grounded=true,brace=false
      if(u>stanceFraction){
        const air=(u-stanceFraction)/(1-stanceFraction)
        if(block){
          // In world space the sole travels from one plant to the next
          // in a single arc. Subtract the root motion so it leaves and
          // arrives at deck speed. Limit overshoot in a lateral shuffle.
          const arc=ease(0,1,air),hump=sin(PI*air)
          path=arc-.5+(arc-air)*(1/stanceFraction-1)/(1+19*shuffle*air*(1-air))
          lift=(.069-.026*shuffle)*hump*footSpeed
          pitch=(.34-.45*arc+.116*hump)*footSpeed*(.19+.81*vz)
        }else{
          sample(flight,air,values)
          path=values[0]
          lift=values[1]*(.29*footSpeed+.71*run)
          pitch=values[2]*(.35*footSpeed+.65*run)*(.19+.81*vz)
          if(walk>0){
            sample(walking,air,values)
            path=mix(path,values[0],walk)
            lift=mix(lift,values[1]*footSpeed,walk)
            pitch=mix(pitch,values[2]*footSpeed*(.19+.81*vz),walk)
          }
          if(passing>0){
            // Bring the heel under the pelvis early, then separate again
            // before touchdown to avoid kicking far out to the side.
            const skim=.5*(ease(0,.428,air)+ease(.572,1,air)-1)
            path=mix(path,charge?ease(0,1,air)-.5:skim,passing*(charge?.67:1))
            lift*=1-.494*passing
          }
        }
        grounded=footSpeed<.065
      }else{
        const q=u/stanceFraction
        pitch=(-.105*(1-ease(0,.27,q))+(block?.34:.42)*ease(.54,1,q))*footSpeed*(.19+.81*vz)
      }
      const offset=path*strideLength*(stepping?footSpeed:1)
      const width=.155+.046*calm-.061*run-.043*walk+.022*lateral+.023*passing
      foot.set(sign*width+vx*offset*.93,lift,sign*(.156*calm-.155*lateral)+offset*vz)
      angles.set(pitch,sign*(.216-.133*run)+vx*run*.374-.156*calm,0)
      pole.set(sign*.206+.472*vx*run,0,1)
      if(block){
        // Stagger the ankles in a shuffle and keep each knee over its
        // own track. Unweight the foot just enough to skim the deck.
        foot.x=sign*(.134+.128*calm+.108*shuffle)+vx*offset
        foot.z=sign*(.128*calm+.114*shuffle)+offset*vz
        angles.x*=.81
        angles.y=sign*.081+vx*.156*footSpeed-(i?.033:.251)*calm
        pole.x=sign*(.087+.084*calm)+.15*vx*footSpeed
      }
      if(action==='idle'){
        // The opening walk lands toe-forward under the hips. Keep the
        // knees above the same tracks as the ankles into the ready pose.
        foot.x+=sign*(.039*footSet-.02*calm+.072*passing)
        foot.z+=sign*(.061*footSet*calm+.147*lateral+.103*passing)
        angles.y=sign*(.061+.118*calm)+vx*run*.374-.13*calm
        pole.x=sign*(.082+.086*calm+.049*footSet)+.32*vx*run
        // Send the unloaded boot straight into the braking plant. If
        // the stride first swings past that mark it has to reverse in
        // midair, leaving the other foot to rush into the ready stance.
        if(stopping>0){
          foot.x=mix(foot.x,sign*(.181+.039*footSet),stopping)
          foot.z=mix(foot.z,sign*(.156+.061*footSet),stopping)
          const descend=1-stopping*stopping
          foot.y*=descend
          angles.x*=descend
        }
      }
      if(charge){
        // Step through the stance one foot at a time. Complete each
        // crossing while unloaded, avoiding a correction during the hold.
        const gather=(i?ease(.283,.574,power):ease(.021,.277,power))*(1-footSpeed)
        const set=i?bell(.274,.416,.584,power):bell(.015,.132,.281,power)
        foot.z-=sign*(i?.401:.441)*gather
        foot.y+=.076*set*(1-footSpeed)
        angles.y+=gather*(i?.123:.331)
        pole.x+=sign*.047*gather
        grounded=foot.y<.006
      }else if(drawn){
        const leap=bell(.069,.242,.414,p),extend=ease(.08,.414,p)
        const recover=ease(.622,.985,p)
        const lift=i?bell(.454,.594,.728,p):bell(.733,.837,.969,p)
        // Save the wider stance for the lunge. Open the lead knee with
        // the step, keeping the trailing boot compact until it pushes off.
        const set=1-(i?ease(.22,.51,p):extend)
        foot.set(sign*(.263+.041*drive-.061*recover-.062*set),
          ((i?0:.13*leap)+.081*lift)*(caught?unload:1),
          i?-.362-.063*extend+.39*recover+.117*set:.395+.164*extend-.417*recover-.11*set)
        // A long draw carries the trailing boot with the hips until
        // the lead heel lands. A planted rear foot here yanks the pelvis
        // down at the limit of the chain on the very last step.
        if(i&&(s.airTime??-1)<0){
          const trail=(1-ease(0,.62,s.strikeTarget||0))*bell(.26,.47,.67,p)
          foot.z+=.1*trail
          foot.y+=.027*trail
        }
        angles.set((i?.614*drive:-.174*leap),i?.61-.271*set:.112-.269*drive,0)
        pole.x=sign*(i?.576-.323*set:.243)
        brace=i===1&&p<.382&&!caught
        grounded=foot.y<.006
      }else if(attack){
        const lead=phase===1||airborneCut?i===1:i===0
        const step=bell(.024,.214,.385,p)
        const draw=bell(.653,.805,.997,p)
        const reach=ease(.055,.38,p)-.78*ease(.651,.982,p)
        const resetStep=lead?draw*.086:.067*bell(.394,.523,.636,p)
        brace=!lead&&p<.394&&!caught
        foot.set(sign*(.186+.082*drive),(lead?.157*step+resetStep:resetStep)*unload,
          lead?.139+.276*reach:-.138-.143*reach)
        angles.set(lead?-step*.185:.44*drive,sign*(lead?.174:.423),0)
        pole.x=sign*(lead?.21:.53)
        if(chaseStep){
          foot.z+=(lead?.54:.65)*chaseStep
          foot.y+=(lead?.012:.157)*chaseStep
        }
        grounded=foot.y<.006
      }else if(jump){
        const lead=i===1
        const fold=lead?bell(.082,.273,.656,t):bell(.111,.409,.668,t)
        const reach=bell(.504,.614,.758,t)
        // The leading shin reaches ahead of the hip while the rear heel
        // recovers behind it. Keep a clear V from the trailing camera.
        foot.set(sign*(.17-.063*hang),fold*(lead?.409:.373)+pushing*(lead?.202:0),
          sign*.165+(lead?.348*fold:-.454*fold)+sign*.116*reach)
        angles.set((lead?.416:1.219)*fold+.47*pushing+(lead?-.217:.283)*reach,sign*.175,.082*hang*sign)
        pole.x=sign*(.247-.159*hang)
        grounded=t<(lead?.08:.1)||t>=(lead?.66:.672)
      }else if(roll){
        const extend=bell(.537,.759,.949,p)
        foot.set(sign*.17,0,sign*.145)
        foot.lerp(V(sign*.156,height-.336+sign*.073-sign*.095*extend,
          .049+sign*.142+sign*.198*extend),tuck)
        angles.set(.87*tuck,.19*sign,.24*tuck*sign)
        pole.x=sign*.261
        grounded=false
      }else if(win){
        // Release the trailing foot first. The lead toe stays down until
        // the other heel can take the weight and the torso can rise.
        const back=i===rear
        const step=back?bell(.215,.344,.477,exit):bell(.488,.598,.716,exit)
        const reach=back?.209*(1-ease(.469,.711,exit)):0
        foot.set(sign*(back?.143:.149),step*(back?.144:.101),
          back?-.291-reach:.121)
        angles.set(step*(back?-.18:.271),sign*(back?.515:.098),0)
        pole.x=sign*(back?.397:.192)
        pole.z=back?.726:1.12
        brace=exit<.727
        grounded=foot.y<.004
      }else if(dead){
        const settle=ease(.337,.715,p),unfold=ease(.331,.504,p)
        foot.set(sign*.19,0,sign*.13)
        foot.lerp(V(sign*.19,0,i?-.461:.489),drop)
        const slide=i?unfold:settle
        foot.lerp(V(sign*(i?.449:.257),0,shiftZ+(i?.641:.943)),slide)
        if(i)foot.z+=.144*bell(.51,.727,.915,p)
        else foot.y+=.091*bell(.608,.759,.829,p)
        // Slip the folded ankle out beside the hip as the knee gives way.
        foot.y-=.025*ease(.768,.857,p)
        const skid=i?bell(.325,.419,.623,p):0
        foot.x+=.336*skid
        angles.set((i?1.19:.016)*drop*(1-slide)-(i?.543:1.128)*settle,sign*(.19+.314*settle+.31*skid),sign*.083*settle)
        pole.set(sign*(.176+.355*settle+.749*skid),slide+.282*skid,1-slide)
        grounded=false
      }else if(hurt){
        const step=bell(.083,.272,.54,p)
        foot.set(sign*(.188+.063*recoil),i?0:.11*step,sign*.184-(i?.09:.29)*recoil)
        angles.set(.193*step,.25*sign,0)
        grounded=foot.y<.004
      }
      if(studio){
        foot.set(sign*.159,0,0)
        angles.set(0,sign*.115,0)
      }
      if(!jump&&s.y>.001&&(attack||hurt)){
        // Carry the tucked rear knee into an airborne cut, extend the
        // leading foot just before the ankle takes the landing load.
        const air=ease(0,.84,s.y)
        if(airborneCut){
          foot.x=mix(foot.x,sign*.123,air)
          foot.y=mix(foot.y,i?.347:.336,air)
          foot.z=mix(foot.z,i?.528:-.527,air)
          angles.x=mix(angles.x,i?.279:1.04,air)
          pole.x=mix(pole.x,sign*.08,air)
        }else{
          foot.y+=air*(i?.215:.39)
          foot.z+=air*(i?.102:-.27)
          angles.x+=air*(i?.19:.93)
        }
        pole.x+=air*.09*sign
        grounded=false
      }
      // Unload the trailing boot early on a long step. Pinning it
      // until impact would force the hip down at the leg's reach limit.
      // A close cut can become a chase if the target springs away on
      // the windup. Unload the trailing heel before its anchor starts
      // pulling the pelvis down, even on the shorter attacking step.
      const lateStep=airborneCut&&s.threat==='slam'?touchdown*2.3:settled
      const advance=attack?max(followStep,.36*(s.strikeTarget||0)*lateStep):followStep
      if(advance>0){
        const lead=attack&&phase===1?i===1:i===0
        // A catch holds the cut time. Unload the stride with the hips.
        const launch=bell(drawn?.08:.13,drawn?.342:.38,.724,attack&&phase<2?stepBeat:p)*advance*unload
        if(!lead){
          foot.z+=(drawn?.352:.244)*launch
          // Let a raised heel follow long and diagonal reaches. Pinning
          // it forces the spine down as soon as the leg straightens.
          if(attack&&launch>.024){
            const gap=shiftZ-foot.z-.626+.292*chaseStep+.217*riseCut+max(0,abs(shiftX)-.06)*.43
            const heel=phase===0?.089*Math.log1p(exp(gap/.089)):max(0,gap)
            foot.z+=heel*ease(.024,.155,launch)
          }
          foot.y+=.076*launch
          if(launch>.024)grounded=false
        }else foot.z+=.14*launch
      }
      if(advanceCut||takeoff){
        const stride=advanceCut+.62*takeoff+.34*liftStep
        // The rear heel has already followed the pelvis above. Reusing
        // the full forward offset here made it overtake the supporting
        // knee and then retreat a second time during the follow-through.
        foot.z+=(i?(drawn?.43:.075):.334)*stride
        if(i)foot.y+=(drawn?.096:.04)*stride
        if(foot.y>.008)grounded=false
      }
      if(caught){
        const lead=attack&&phase===1?i===1:i===0
        if(lead){
          foot.z=mix(foot.z,.21,ease(.10,.546,rejected))
          foot.y+=.085*bell(.081,.294,.548,rejected)
        }else foot.y*=1-ease(0,.113,rejected)
        grounded=foot.y<.004
      }
      // Cross-fade feet *before* locking. Carry each old placement in the
      // moving root frame so the animation blend cannot drag a planted foot.
      // The hands can answer immediately after a catch. Give the legs
      // time to recover the wide stance before relocking either boot.
      // A planted lead changes sides when cuts alternate. Start rolling
      // the weight off the old lead early and finish before contact.
      const transfer=attack&&phase<2&&!airborneCut
      const footFade=joinedGuard?1:braceAfterCatch||parry?ease(0,i&&leadGuard?.106:.145,fadeTime):
        transfer?ease(0,.137,fadeTime):win?ease(0,.137,fadeTime):fade
      if(footFade<1){
        const start=i?source.leftFoot:source.rightFoot
        const from=i?source.leftAngle:source.rightAngle
        if(!dead&&!roll&&!leavingRoll){
          start.sub(travel).applyAxisAngle(up,-yawStep)
          from.y=angle(from.y-yawStep)
        }
        const clearance=max(0,start.y-support(from))
        foot.x=mix(start.x,foot.x,footFade)
        foot.z=mix(start.z,foot.z,footFade)
        foot.y=mix(clearance,foot.y,footFade)
        if(i&&leadGuard)foot.y+=.042*sin(PI*footFade)
        angles.y=from.y+angle(angles.y-from.y)
        angles.lerp(from,1-footFade)
        pole.lerp(i?source.leftPole:source.rightPole,1-footFade)
        if(foot.y>.011)grounded=false
      }
      // Let a long lunge leave the deck before the trailing leg exhausts
      // its reach. Keep the toe lock for close-range exchanges.
      if((drawn||attack)&&dt>0&&p<.453&&s.airTime<0){
        const approach=1-ease(0,.62,s.strikeTarget||0)
        const launch=approach*ease(1.95,5.1,travel.z/dt)*(1-ease(.306,.453,p))
        if(launch>.07){
          foot.y=max(foot.y,.068*launch)
          grounded=false
        }
      }
      // Pivot on the toes and heels even during an interrupted stride.
      if(foot.y<.0025&&!(s.y>.001))grounded=true
      foot.y+=support(angles)
      if(studio||roll||dead)contacts[i].active=contacts[i].planted=false
      else{
        // Finish the last step before drawing the planted foot back into
        // the ready stance. Otherwise both feet can lift as the run stops.
        const waiting=!contacts[1-i].planted&&(speed<2.5||stopping>.1)
        // After braking, settle the trailing heel. The normal running
        // tolerance could leave the boots almost touching after a strafe.
        const settle=stepping?ease(.79,.99,calm):0
        // On a reversal, lift the old support before it straightens the
        // knee and drags the whole character down to keep the sole locked.
        const contact=contacts[i].contact
        const overstep=block&&footSpeed>.45&&hypot(contact.x-travel.x,contact.z-travel.z)>.49
        const limit=brace?.88:overstep?0:attack||drawn?.297:waiting?.536:.184+.105*run-.113*settle
        // On a fast draw the rising heel has only a few frames to clear
        // its plant before the hips drive forward. Leaving a long ankle
        // correction here snaps the pelvis down at the leg's reach limit.
        anchor(contacts[i],foot,angles,grounded,travel,yawStep,dt,limit,drawn&&i?.037:.082,
          action==='idle'&&(v<.7||stopping>.4),block?calm:0)
      }
    }
    if(stepping)passBoots(current)
    // Let the hands finish the follow-through as the legs return to movement.
    const driveStep=drawn&&fade<1?current.hips.clone():null
    const armFade=evadeFromDraw||highEscape?ease(0,roll?.173:.122,fadeTime):
      jump&&fromReady?ease(0,.062+.091*fromReady,fadeTime):
      charge&&phase===0?1-(1-clamp(fadeTime/fadeDuration))**3:
      recoveringPhase>=0?ease(0,.316,fadeTime):fade
    // Start turning the wrist on input. The short parry window leaves
    // little room for a slow ease-in before the elbow drives through.
    const wristFade=parry?mix(armFade,clamp(fadeTime/fadeDuration),.68):armFade
    if(armFade<1){
      const a=catchNow?.69+.31*armFade:wristFade
      // From a wide backswing, bring the point up and forward on the
      // way to guard. The shortest rotation would cross the chest.
      const lowCarry=source.right.x<-.24&&source.right.y<-.05&&source.right.z<.18
      const lowGuardPath=parry&&!guardArc&&lowCarry&&s.threat!=='slam'&&s.threat!=='leap'
      if(recoveringPhase===0||lowGuardPath||evadeFromDraw||highEscape||sweepGuard){
        // Route both ends of the transition through the open forward
        // quadrant. The direct quaternion arc can cross the belt.
        // Clear the belt during a cancelled draw, or the helmet when
        // breaking away from a raised grip before the third cut.
        const via=highEscape?viaHigh:evadeFromDraw?rollGuard:sweepGuard?viaLow:viaGuard
        arcFrom.copy(source.grip).slerp(via,a)
        current.grip.slerp(via,1-a).slerp(arcFrom,1-a)
      }else if(!guardArc)blendGrip(current.grip,source.grip,a,moved)
      else if(a<.5)current.grip.copy(source.grip).slerp(viaGuard,2*a)
      else current.grip.slerp(viaGuard,2*(1-a))
    }
    // The lead hand can answer a parry immediately while the supporting
    // arm follows a fraction later from the preceding backswing.
    if(parry&&fadeTime<.145){
      // The active wrist answers on the input frame. The heavier pelvis
      // and shoulder line take another few frames to absorb the stop.
      const support=current.left.clone()
      blend(current,source,1-ease(0,.145,fadeTime),1-fade)
      current.left.copy(source.left).lerp(support,ease(0,.094,fadeTime))
      // Unwind a high backswing around the shoulder, keeping the elbow
      // open as the hand crosses the front of the body.
      const arc=(1-highGuard)*ease(.127,.336,source.right.y)*ease(.254,.47,-source.right.x)*sin(PI*fade)
      current.right.z+=.161*arc
      current.right.x-=.045*arc
    }else if(armFade<1)blend(current,source,1-fade,1-armFade)
    if(driveStep)current.hips.lerp(driveStep,ease(.24,.77,power))
    if(airborneCut){
      // Keep a broad arc into the overhead pose so the elbow has clearance
      // on the way past the shoulder during a jump cancel.
      // Carry the grip in front of the shoulder instead of passing
      // straight through the elbow's singularity on the overhead lift.
      const sweep=bell(0,.048,.172,t)
      current.right.x-=.165*sweep
      current.right.y-=.049*bell(0,.052,.139,t)
      current.right.z+=.476*sweep
    }
    if(highEscape&&armFade<1){
      // The hand has to travel round its own shoulder, never through it.
      const around=highEscape*sin(PI*armFade)
      right.x-=.273*around
      right.z+=.435*around
    }
    if(jump&&armFade<1){
      // Carry the open hand past the chest before the jump draws it back.
      const reach=sin(PI*armFade)*(1-ease(.17,.30,source.left.x))
      left.x+=.09*reach
      left.z+=.216*reach
    }
    if(attack&&phase===0&&armFade<1){
      // A cut from low carry picks up the second hand ahead of the ribs.
      right.z+=.124*ease(.21,.387,-source.right.x)*sin(PI*armFade)
    }
    // Let the off-hand leave the finishing stroke around the outside of
    // the ribs, then float back into the salute.
    if(win)left.z+=.192*bell(.001,.051,.162,p)
    const {hips,spin}=current
    waist.rotation.set(...current.waist.toArray(),'YXZ')
    chest.rotation.set(...current.chest.toArray(),'YXZ')
    if(dead)chest.rotateY(-.221*fall-.11*spasm)
    head.rotation.set(...current.look.toArray(),'YXZ')
    // A full somersault ends at the identity. Dropping the completed turn
    // here avoids unwinding it when the next action is blended in.
    if(roll&&spin.x>PI)spin.x-=TAU
    rig.rotation.set(spin.x,yawOffset,spin.z,'YXZ')
    const joints=[]
    for(let i=0;i<2;i++){
      const hip=V(i?.068:-.068,0,0).applyQuaternion(waist.quaternion)
      const foot=boots[i].copy(i?current.leftFoot:current.rightFoot)
      const angles=bootAngle[i].copy(i?current.leftAngle:current.rightAngle)
      if(s.groundHeight&&!roll&&!dead)plantOnSlope(s.groundHeight,root.position,heading,foot,angles,s.y||0)
      joints.push(hip)
      // Lower the pelvis until each ankle is reachable, even during a fast
      // reversal or a long lunge. A small bend avoids a popping knee.
      if(!roll&&!dead){
        const d2=(foot.x-hips.x-hip.x)**2+(foot.z-hips.z-hip.z)**2
        hips.y=min(hips.y,foot.y-hip.y+sqrt(max(.31,(upperLeg+shin-.004)**2-d2)))
      }
      legs[i][2].rotation.set(angles.x,angles.y,angles.z,'YXZ')
    }
    rig.position.copy(hips)
    const clasp=block||attack?1:charge?1-clamp((power-.033)/.257):
      drawn?clamp((p-.193)/.132):action==='idle'?clamp((combat-.31)/.55):salute
    if(reset||studio||drawn)braceGrip=clasp
    else if(clasp>braceGrip)braceGrip=min(clasp,braceGrip+dt*(block?12.25:10.95))
    else braceGrip=max(clasp,braceGrip-dt*12.6)
    const pinch=ease(0,1,braceGrip)
    // The handle is a common target for both IK chains. Constrain the
    // primary grip to the shared reach before solving, then derive the
    // second palm from the resolved wrist, including the floor correction.
    if(pinch>0){
      opposite.set(shoulderWidth,.279,0).applyQuaternion(chest.quaternion).add(chest.position)
      pommel.set(0,0,-.132).applyQuaternion(current.grip)
      reachLimit.copy(right).add(pommel).sub(opposite).clampLength(0,.594)
        .add(opposite).sub(pommel)
      right.lerp(reachLimit,pinch)
    }
    for(let i=0;i<2;i++){
      const sign=i?1:-1
      const target=boots[i].sub(hips)
      solve(legs[i],joints[i],target,i?current.leftPole:current.rightPole,upperLeg,shin,true)
      const shoulder=V(sign*shoulderWidth,.279,0).applyQuaternion(chest.quaternion).add(chest.position)
      const primary=arms[0][2],support=arms[1][2]
      if(i&&pinch>0){
        pommel.set(0,0,-.132).applyQuaternion(primary.quaternion).add(primary.position)
        left.lerp(pommel,pinch)
        if(collectArm&&pinch<1){
          // From an open stride, route the cuff around the protruding
          // sheath before closing the hand. Skip the extra reach when
          // the forward swing already carried the wrist past the belt.
          const around=collectArm*sin(PI*pinch)
          left.x+=.18*around
          left.y+=.04*around
          left.z+=.37*around*(1-ease(.185,.496,left.z))
        }
      }
      const elbow=dead?V(sign*.748,-.369*fall,-1.123):block?V(sign*1.07,-.894-.11*parryLift,-.748):
        !i&&gait?V(-.57+.021*rest,-.652,-1.15+.064*rest):
        V(sign*(.57-.30*rest),-.652,-1.15)
      if(!dead&&!block){
        if(action==='idle'&&i){
          if(free>0)elbow.lerp(runningElbow.multiplyScalar(1/shoulderLength),free)
          elbow.lerp(V(1.23,-.28,-.198),close)
        }
        if(!i&&loaded>0)elbow.lerp(V(-.484+.156*stride,-.29,-1.015),loaded)
        if(repair&&i)elbow.lerp(V(.949,-.727,.36),socket)
        if(current.dock.x>0)elbow.lerp(V(sign*.931,-.37,-.762),current.dock.x)
        // The support forearm passes just outside the sash as both palms
        // meet. Keep the lower elbow plane for the strokes themselves.
        if(pinch>0)elbow.lerp(action==='idle'&&i?V(1.09,-.562,-.43):V(sign*.967,-.883,-.795),pinch)
      }
      // Route the elbows on separate planes while the palms stay on a
      // shared grip. Turning the fist itself would disturb the contact.
      if(win)elbow.lerp(i?V(.338,-.878,-.546):V(-.821,-.635,-.572),seal)
      if(!i&&guardElbow>.001)elbow.lerp(V(-1.067,.23,-.4),guardElbow)
      if(drawn)elbow.lerp(i?V(.854,.655,-.123):V(-.573,-.807,.202),bell(.039,.32,.523,p))
      if(!i&&(current.elbows.x||current.elbows.y||current.elbows.z)){
        const low=ease(-.01,.287,-handUp.set(0,0,1).applyQuaternion(current.grip).y)
        elbow.lerp(V(-.563+.89*low,.782,.795),current.elbows.x)
        elbow.lerp(V(-1.2,-.165,.52),current.elbows.y)
        elbow.lerp(V(-.52,-.38,-.75),current.elbows.z)
      }else if(i){
        const across=ease(.025,.23,-left.x)*(1-ease(.291,.435,left.z))
        elbow.lerp(V(.554,-.809,.472),max(across*pinch,win?bell(0,.017,.135,p):0))
        elbow.lerp(V(.49,-.086,1.056),current.elbows.z)
        // Bring the support elbow forward before the first turn. Otherwise
        // the forearm and hilt line up and the glove snaps to the other
        // side of the handle just as it comes out of the gather.
        if(attack&&phase===0&&!s.counter&&!airborneCut)
          elbow.lerp(V(1.19,-.1,.58),bell(.08,.348,.635,p))
      }
      solve(arms[i],shoulder,i?left:right,elbow,
        shoulderLength,forearmLength,false,reset?null:dt,i===1&&pinch<1||hurt||block)
      if(!i){
        primary.quaternion.copy(current.grip)
        if(!roll&&!dead&&!studio&&!current.dock.x)clearFloor(primary,tipExtended,hips,root.position,heading,s.groundHeight)
      }else{
        const hold=support.quaternion.clone()
        support.rotation.set(...current.fingers.toArray(),'YXZ')
        if(!dead&&!studio&&pinch<1&&current.dock.z<1){
          // The free palm follows the forearm around the chest. Otherwise
          // it can double back when the fingers peel away from the grip.
          handUp.copy(up).applyQuaternion(support.quaternion)
          fore.subVectors(arms[i][1].position,support.position).normalize()
          const bend=handUp.angleTo(fore)
          const limit=.59-.42*free*(1-close)-.128*fist
          if(bend>limit){
            carry.setFromUnitVectors(handUp,fore)
            carry.rotateTowards(identity,limit)
            support.quaternion.premultiply(carry)
          }
        }
        if(fist>0)support.rotateY(.98*fist)
        if(action==='idle'&&pinch>0&&pinch<1){
          // Approach the underside of the grip with the knuckles first.
          // Interpolating between the two raw prop frames here flexes
          // the wrist sideways through ~74° before it reaches the grip.
          // Unwind the roll as the actual thumb takes over at the latch.
          carry.setFromAxisAngle(handUp.set(0,0,1),PI).premultiply(primary.quaternion)
          support.quaternion.slerp(carry,pinch)
          support.rotateZ(-PI*pinch)
        }else if(pinch>0)support.quaternion.slerp(primary.quaternion,pinch)
        if(current.dock.z>0)support.quaternion.slerp(primary.quaternion,current.dock.z)
        if(!reset) support.quaternion.copy(hold.rotateTowards(support.quaternion,dt*61))
      }
    }
    // The drive in the grip fails in two stages. Keep the thumb and
    // palm around the handle while the outer fingers lose tension.
    const clutch=dead?1-.28*ease(.302,.422,p)+.138*bell(.423,.519,.649,p)-.43*ease(.68,.797,p):1
    arms[0][2].userData.closure?.(studio?0:clutch,dt,reset)
    // Gather the fingers as the gait accelerates. Carry the pressure into
    // the next grip so the hand never splays open during a running cut.
    const pressure=repair?.82*ease(.06,.174,p)*(1-ease(.689,.94,p)):free*min(1,.476+.77*carryRun)
    carryGrip=mix(carryGrip,pressure,damp(17,dt))
    arms[1][2].userData.closure?.(max(pinch,current.dock.z,carryGrip),dt,reset,fist*(1-pinch))
    // The cord and sheath move after the waist, on different time scales.
    const worldX=s.windX??1.2*cos(yaw),worldZ=s.windZ??-1.2*sin(yaw)
    const wx=worldX*cos(heading)-worldZ*sin(heading)
    const wz=worldX*sin(heading)+worldZ*cos(heading)
    dress(dt,reset,{time,wx,wz,run,wave,swipe,turn:turnLean,hang,drive,brake,tuck,drop,impact})
    draw.settle(current.dock)
    if(roll||dead){
      const plane=ground(s.groundHeight,root,dead?ease(0,.061,p):0,fall)
      settleBelt(rig,waist,belt,plane,s.groundHeight)
    }
    rig.updateMatrix()
    chest.updateMatrix()
    for(const scarf of scarves)scarf(time,run,twist,drop+tuck,rig,dt,s,reset)
    wasCaught=caught
    prev=action
    lastT=t
    lastPhase=phase
    prevYaw=yaw
    last.copy(root.position)
    clock=time
  }
}

// A deep moving guard can take the arc below the flagstones. Lift just
// the final few degrees at the wrist, preserving the elbow and foot locks.
function clearFloor(hand,tipExtended,hips,root,yaw,ground){
  let pivot=root.y+hips.y+hand.position.y
  direction.copy(tipExtended).applyQuaternion(hand.quaternion)
  if(ground){
    const x=direction.x+hips.x+hand.position.x,z=direction.z+hips.z+hand.position.z
    pivot-=ground(root.x+x*cos(yaw)+z*sin(yaw),root.z+z*cos(yaw)-x*sin(yaw))
  }
  const clearance=pivot+direction.y
  if(clearance>=.084)return
  const limit=.018+max(0,clearance+.048)**2/.264
  corrected.copy(direction)
  corrected.y=0
  corrected.setLength(sqrt(max(.00001,direction.lengthSq()-(limit-pivot)**2)))
  corrected.y=limit-pivot
  correction.setFromUnitVectors(direction.normalize(),corrected.normalize())
  hand.quaternion.premultiply(correction)
}

// During a tumble the loose accessories fold over the wearer and skid
// along the ground. They never prop up the weight of the body.
const waistFrame=new THREE.Matrix4(),deckFrame=new THREE.Matrix4()
const tip=V(),base=V(),direction=V(),corrected=V()
const correction=new THREE.Quaternion(),waistOrientation=new THREE.Quaternion()
function settleBelt(rig,waist,belt,plane,ground){
  rig.updateMatrix()
  waist.updateMatrix()
  waistFrame.multiplyMatrices(rig.matrix,waist.matrix)
  waistOrientation.multiplyQuaternions(rig.quaternion,waist.quaternion)
  if(plane){
    waistFrame.premultiply(deckFrame.makeRotationFromQuaternion(plane))
    waistOrientation.premultiply(plane)
  }
  const inverse=waistOrientation.invert()
  const root=rig.parent
  if(ground){
    root.updateMatrix()
    deckFrame.copy(root.matrix)
    if(plane)deckFrame.multiply(basis.makeRotationFromQuaternion(correction.copy(plane).invert()))
  }
  function slide(accessory,x,y,z,r){
    base.copy(accessory.position).applyMatrix4(waistFrame)
    tip.set(x,y,z).applyQuaternion(accessory.quaternion).add(accessory.position).applyMatrix4(waistFrame)
    if(ground){
      // Correct the contact height if the loose end has passed the crest.
      direction.copy(tip).applyMatrix4(deckFrame)
      r+=max(0,ground(direction.x,direction.z)+tip.y-direction.y)
    }
    if(tip.y>r+.09)return
    direction.copy(tip).sub(base)
    const length=direction.length()
    const rise=max(0,(tip.y-r+.09)/.18)
    const height=r+.09*rise*rise-base.y
    corrected.copy(direction)
    corrected.y=0
    corrected.setLength(sqrt(max(.00001,length*length-height*height)))
    corrected.y=height
    direction.applyQuaternion(inverse).normalize()
    corrected.applyQuaternion(inverse).normalize()
    correction.setFromUnitVectors(direction,corrected)
    accessory.quaternion.premultiply(correction)
  }
  slide(belt.mount,.079,-.433,-.574,.031)
  slide(belt.tassels[0],-.009,-.309,.039,.04)
  slide(belt.tassels[1],.009,-.389,.039,.04)
}
