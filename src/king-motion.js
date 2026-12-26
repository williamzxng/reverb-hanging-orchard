import * as THREE from 'three'
import { spring } from './animation-spring.js'
import { moves, rebound as hop, rightLead, WAKE_DURATION } from './duel.js'
import { socket } from './king-shell.js'
import { attacks, pounceStride, reboundStride } from './king-hunt.js'
import { stopCut, shutdown, lastBrace, looseGrip, dominant } from './king-actions.js'

const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z)
// IK and baked rod lengths share a rest pose. Telescoping measures only
// extension during a motion, independent of either segment’s proportions.
export const armSpan={upper:.783,lower:.730}
const Q=()=>new THREE.Quaternion()
const down=V(0,-1), {sin,cos,PI,exp}=Math
const clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))
const damp=(dt,hz)=>1-exp(-hz*dt)
const blend=(a,b,q)=>a+(b-a)*q
const angle=(a,b)=>Math.atan2(sin(b-a),cos(b-a))

const basis=new THREE.Matrix4(),normal=V()
function link(node,from,to,len,dt,reset,bearing=null) {
  const axis=V().subVectors(to,from)
  node.position.copy(from)
  node.scale.y=axis.length()/len
  axis.normalize()
  // Both elbow castings share a physical X axle. Independently returning
  // each to a downward rest frame used to spin one sleeve against the other.
  if(bearing){
    const y=axis.negate()
    node.quaternion.setFromRotationMatrix(basis.makeBasis(bearing,y,normal.crossVectors(bearing,y)))
    return
  }
  const reference=Q().setFromUnitVectors(down,axis)
  if(reset) node.quaternion.copy(reference)
  else {
    const last=down.clone().applyQuaternion(node.quaternion)
    node.quaternion.premultiply(Q().setFromUnitVectors(last,axis))
    const restoring=1-smooth((axis.y+.56)/1.22)
    const rate=damp(dt,15+55*smooth((-axis.y-.46)/.55))*restoring
    node.quaternion.slerp(reference,rate)
  }
}

// The actuators telescope at full extension. A soft transition into extension
// prevents the elbow from locking and popping when the tip reaches max radius.
function hinge(a,b,pole,upper,lower,flex=.058,arm=null,dt=0,reset=false) {
  const dir=V().subVectors(b,a), span=Math.max(dir.length(),.0001)
  dir.divideScalar(span)
  const reach=upper+lower
  const stretch=1+flex*Math.log1p(Math.exp((span-reach)/flex))/reach
  upper*=stretch
  lower*=stretch
  const advance=(upper*upper-lower*lower+span*span)/(2*span)
  const lift=Math.sqrt(Math.max(.0001,upper*upper-advance*advance))
  pole.addScaledVector(dir,-pole.dot(dir)).normalize()
  if(arm){
    // A redirected wrist can pass straight through the old bend plane.
    // Transport the elbow around the axis first, then turn to the desired
    // side over several frames. The contact itself never lags the marker.
    if(!reset&&arm.plane){
      const prior=arm.plane.applyQuaternion(Q().setFromUnitVectors(arm.axis,dir))
      const error=Math.atan2(dir.dot(V().crossVectors(prior,pole)),prior.dot(pole))
      const speed=12
      const correction=dt>0?speed*dt*Math.tanh(error*damp(dt,35)/(speed*dt)):0
      pole.copy(prior).applyAxisAngle(dir,correction)
    }
    arm.plane=pole.clone()
    arm.axis=dir
  }
  return a.clone().addScaledVector(dir,advance).addScaledVector(pole,lift)
}

// Work in the tangent plane under the joint rather than treating the whole
// bridge as level. Jump height stays relative to the foot of the actor.
function groundPlane(position,root,state,radius=1) {
  if(!state?.groundHeight)return null
  const h=state.groundHeight
  const {x,z}=position.clone().multiply(root.scale).applyQuaternion(root.quaternion).add(root.position)
  const origin=h(root.position.x,root.position.z),center=h(x,z),y=center-origin
  const dx=(h(x+.12,z)-h(x-.12,z))/.24,dz=(h(x,z+.12)-h(x,z-.12))/.24
  // The deck eases into and out of the incline. Only pay for the full
  // height query where a single tangent under a foot or finger is inaccurate.
  const curved=Math.abs(h(x,z-radius)+h(x,z+radius)-2*center)>1e-5
  if(!curved&&Math.abs(dx)+Math.abs(dz)+Math.abs(y)<1e-6)return null
  return {x,z,y,dx,dz,terrain:curved?h:null,origin}
}

function followSlope(node,root,plane,weight){
  if(!plane||weight<=0)return
  const normal=V(-plane.dx,1,-plane.dz).normalize()
    .applyQuaternion(root.quaternion.clone().invert())
  node.quaternion.premultiply(Q().setFromUnitVectors(V(0,1),normal).slerp(Q(),1-weight))
}

// Only sample the actual contacting geometry close to the ground. These parts
// are all rigid and indexed. The local Y support is exact for any finger curl.
function soleHeight(node,root,plane=null) {
  node.updateWorldMatrix(true,true)
  let floor=Infinity
  node.traverse(child=>{
    if(!child.isMesh||!child.castShadow)return
    const m=child.matrixWorld.elements, verts=child.geometry.attributes.position.array
    if(plane?.terrain){
      const {terrain,origin}=plane
      for(let j=0;j<verts.length;j+=3){
        const x=verts[j],y=verts[j+1],z=verts[j+2]
        const h=m[1]*x+m[5]*y+m[9]*z+m[13]+origin-terrain(
          m[0]*x+m[4]*y+m[8]*z+m[12],m[2]*x+m[6]*y+m[10]*z+m[14])
        if(h<floor)floor=h
      }
      return
    }
    const dx=plane?.dx||0,dz=plane?.dz||0
    const x=m[1]-dx*m[0]-dz*m[2],y=m[5]-dx*m[4]-dz*m[6],z=m[9]-dx*m[8]-dz*m[10]
    const t=m[13]-(plane?plane.y+(m[12]-plane.x)*dx+(m[14]-plane.z)*dz:0)
    for(let j=0;j<verts.length;j+=3) {
      const h=x*verts[j]+y*verts[j+1]+z*verts[j+2]+t
      if(h<floor)floor=h
    }
  })
  return (floor-root.position.y)/root.scale.y
}

function footwork(root,legs) {
  const previous=V()
  const velocity=V()
  let lastYaw=0, rate=0, plantedSide=-1, airborne=false
  const resting=(d,wide=0)=>V(d*(.565+.099*wide),0,d*.208+wide*(.144*d-.09))
  const world=p=>p.multiply(root.scale).applyQuaternion(root.quaternion).add(root.position).setY(0)
  function plant(l,spread=0) {
    l.anchor=world(resting(l.d,spread))
    l.heading=root.rotation.y+l.d*(.254+.118*spread)
    l.step=null
    l.plantedFor=1
    l.lift=0
    l.settle=0
  }
  return function step(dt,reset,leap,q,flight,collapse,reach,lead,state) {
    const yaw=root.rotation.y
    const jumping=leap&&q>.23&&q<.62
    const inverse=root.quaternion.clone().invert()
    const dx=root.position.x-previous.x,dz=root.position.z-previous.z
    const landing=airborne&&!jumping&&!reset
    const airTime=jumping?(q-.23)/.39:1
    if(reset||landing||(!jumping&&Math.hypot(dx,dz)>1.48)){
      velocity.set(0,0,0)
      rate=0
      plantedSide=-1
      const wide=landing||(leap&&q>=.49)
      for(const l of legs){
        plant(l,wide?1:0)
        // Preserve the last few frames of the trailing leg even when a
        // successful deflection replaces the leap with a stagger on impact.
        if(landing){
          l.plantedFor=0
          if(l.trailing)l.settle=l.settleTime
        }
      }
    }else if(dt>0 && !jumping) {
      velocity.lerp(V(dx/dt,0,dz/dt).clampLength(0,4.6),damp(dt,21))
      rate=blend(rate,Math.max(-6,Math.min(6,angle(lastYaw,yaw)/dt)),damp(dt,21))
    }
    previous.copy(root.position)
    lastYaw=yaw
    const speed=velocity.length()/root.scale.x+Math.abs(rate)*.41
    const duration=blend(.224,.149,clamp(speed/3.5))
    const spread=leap?smooth((q-.164)/.09)*(1-smooth((q-.808)/.19)):0
    function foothold(d) {
      const local=resting(d,spread)
      const lunge=state.action==='slam'?.154:state.action==='backhand'?.32:.49
      local.x+=d*.059*reach
      local.z+=(d===lead?lunge:-.148)*reach
      return local
    }
    if(dt>0&&!jumping&&!landing&&!collapse&&!legs.some(l=>l.step)) {
      let candidate,score=0
      for(const l of legs) {
        if(l.plantedFor<.101||l.settle>0)continue
        const local=foothold(l.d)
        const neutral=world(local)
        const dist=l.anchor.distanceTo(neutral)/root.scale.x
        const twist=Math.abs(angle(l.heading,yaw+l.d*.254))
        const value=dist+.244*twist+Math.min(.07,speed*.039)+(l.d===plantedSide?-.061:0)
        if(value>score && value>blend(.138,.117,clamp(speed/2))) {
          candidate=l
          score=value
        }
      }
      if(candidate){
        const l=candidate
        l.step={start:l.anchor.clone(),heading:l.heading,age:0,duration,
          lift:.081+Math.min(.138,score*.154+speed*.012),goal:null}
        plantedSide=l.d
      }
    }
    let sway=0, bob=0
    for(const l of legs) {
      const {foot,d}=l
      let heel=0, footYaw,bank=0
      if(jumping) {
        if(!airborne || reset) {
          const pounce=state.action==='leap'
          const first=pounce?(state.hunt?-1:1):state.escapeSide||1
          l.depart=reset?resting(d):foot.position.clone().setY(0)
          l.departYaw=reset?d*.254:foot.rotation.y
          l.trailing=d!==first
          l.settleTime=pounce?.082:.059
          l.stride=pounce?1:.61
          l.steps=pounce?pounceStride:reboundStride
          l.step=null
        }
        const leave=smooth(airTime/.38)
        foot.position.copy(l.depart).lerp(resting(d,1),leave)
        foot.position.y=.177+l.lift*(1-leave)
        footYaw=l.departYaw+angle(l.departYaw,d*.372)*leave
        // Finish the toe push before switching the lead knee. Uncross
        // before braking so that both ankles match their ground anchors.
        if(state.action==='leap'&&state.hunt){
          foot.position.z-=d*.704*smooth((airTime-.14)/.234)*(1-smooth((airTime-.56)/.38))
        }
      } else {
        if(l.step) {
          const s=l.step
          s.age+=dt
          const t=clamp(s.age/s.duration)
          const local=foothold(d)
          const turn=rate*(s.duration*(1-t)+.071)
          local.applyAxisAngle(V(0,1),turn)
          const prediction=Math.min(.072+(1-t)*s.duration,.383/Math.max(.01,speed))
          const goal=world(local).addScaledVector(velocity,prediction*(1-.86*reach))
          if(reach>.5 && s.start.distanceTo(goal)>1.256*root.scale.x) {
            goal.sub(s.start).setLength(1.256*root.scale.x).add(s.start)
          }
          if(!s.goal)s.goal=goal
          else s.goal.lerp(goal,damp(dt,27)*(1-smooth((t-.62)/.38)))
          const amount=smooth(t)
          l.anchor.copy(s.start).lerp(s.goal,amount)
          const swing=sin(t*PI)
          l.anchor.x+=cos(yaw)*d*.073*root.scale.x*swing*swing
          l.anchor.z-=sin(yaw)*d*.073*root.scale.x*swing*swing
          l.heading=s.heading+angle(s.heading,yaw+turn+d*.254)*amount
          l.lift=s.lift*swing*swing
          heel=.146*sin(2*PI*t)*swing*swing
          sway=-d*swing*swing
          bob=swing*swing
          if(t===1) { l.step=null; l.plantedFor=0 }
        }else l.plantedFor+=dt
        foot.position.copy(l.anchor).sub(root.position).applyQuaternion(inverse).divide(root.scale)
        foot.position.y=.177+l.lift
        foot.position.x+=d*collapse*(d===1?.187:.314)
        foot.position.z+=d*collapse*.218
        footYaw=angle(yaw,l.heading)
      }
      if(!jumping&&!landing&&l.settle>0)l.settle=Math.max(0,l.settle-dt)
      if(jumping||l.settle>0){
        const [out,lift,forward,pitch,turn,roll]=path(l.trailing?l.steps.trail:l.steps.lead,airTime)
        const gain=l.stride*(jumping?1:smooth(l.settle/l.settleTime))
        foot.position.x+=d*out*gain
        foot.position.y+=lift*gain
        foot.position.z+=forward*gain
        heel+=pitch*gain
        footYaw+=d*turn*gain
        bank=d*roll*gain
      }
      foot.rotation.set(heel,footYaw,d*collapse*.688+bank,'YXZ')
      const plane=groundPlane(foot.position,root,state)
      if(plane){
        const contact=1-smooth(flight)
        followSlope(foot,root,plane,contact)
        foot.position.y+=plane.y*contact/root.scale.y
      }
      if(!jumping){
        // Keep the last rolling toe above the grade until the sole is flat.
        if(l.settle>0)foot.position.y-=Math.min(0,soleHeight(foot,root,plane))
        else if(collapse>0||plane)foot.position.y+=l.lift-soleHeight(foot,root,plane)
      }
    }
    airborne=jumping
    return {sway,bob,speed,rate}
  }
}

function leg(l,pelvis,bend,flight,dead,dt,reset,studio) {
  const {d,thigh,knee,shin,foot}=l
  const hip=V(.326*d,0,0).applyQuaternion(pelvis.quaternion).add(pelvis.position)
  const ankle=foot.position
  // A second reach constraint tilts the lower rods toward the moving hip
  // before straightening the upper joints. The supporting ankle stays planted.
  // The middle link folds in towards the centre and the bottom link
  // turns back out over each toe. Let the knee lead the silhouette.
  const lower=V(-d*(.173+.034*bend),.506-bend*.104+flight*.009-dead*.306,-.222-bend*.145+flight*.093-dead*.184)
  // Unloaded, let the long lower ram stand almost upright. This leaves a
  // readable knee in the neutral profile. Under load it folds behind the foot.
  if(studio)lower.set(-d*.058,.532,.113)
  const axis=V().subVectors(hip,ankle)
  const distance=Math.max(axis.length(),.001)
  axis.divideScalar(distance)
  const rod=lower.length(), maxThigh=.793
  if(!studio){
    // A raised foot can bring the hock almost through its hip. Fold the
    // lower piston back at constant length before the knee loses its bend
    // plane. Otherwise the cartridge can snap across the thigh in one tick.
    const room=hip.y-ankle.y-.243
    lower.y-=.04*Math.log1p(exp((lower.y-Math.max(.065,room))/.04))
    lower.z=-Math.sqrt(Math.max(0,rod*rod-lower.x*lower.x-lower.y*lower.y))
  }
  const scale=1+.044*Math.log1p(exp((distance-maxThigh-rod)/.044))/(maxThigh+rod)
  const projection=axis.dot(lower)
  const minimum=(distance*distance+(rod*rod-maxThigh*maxThigh)*scale*scale)/(2*distance)
  const along=projection+.026*Math.log1p(exp((minimum-projection)/.026))
  const offset=lower.clone().addScaledVector(axis,-projection)
  const sideways=Math.sqrt(Math.max(0,(rod*scale)**2-along**2))
  const hock=ankle.clone().addScaledVector(axis,along).addScaledVector(offset,sideways/Math.max(.001,offset.length()))
  const joint=hinge(hip,hock,V(d*(studio?.171:.359+.122*bend+.217*flight+.638*dead),.073,1),.489,.342,.035)
  link(thigh,hip,joint,.475,dt,reset)
  link(knee,joint,hock,.328,dt,reset)
  link(shin,hock,ankle,.562,dt,reset)
}

// Local hand paths are keyed at the knuckle marker. Signed X, yaw and roll
// mirror around the centreline. Hermite tangents preserve the velocity through
// contact, while repeated values produce a true hold on a planted hand.
function path(keys,q){
  let i=1
  while(i<keys.length-1&&keys[i][0]<q)i++
  const b=keys[i],a=keys[i-1],prev=keys[i-2]||a,next=keys[i+1]||b
  const h=b[0]-a[0],u=clamp((q-a[0])/h),w=smooth(u)
  const result=[]
  for(let j=1;j<a.length;j++){
    const left=(b[j]-a[j])*(a[j]-prev[j])>0?(b[j]-prev[j])/(b[0]-prev[0]):0
    const right=(next[j]-b[j])*(b[j]-a[j])>0?(next[j]-a[j])/(next[0]-a[0]):0
    result.push(blend(a[j],b[j],w)+h*u*(1-u)*((1-u)*left-u*right))
  }
  return result
}

// A pressure cycle interrupted by the weight of a seized pump. The casing
// follows the pelvis late, then the wrists catch up as the pressure vents.
// Columns: time, weight, squat, yaw, leading arm, release.
const pump=[
  [0,0,0,0,0,0],
  [.57,.53,.5,.47,.25,0],
  [1.06,.9,.29,.94,.89,0],
  [1.42,.77,.41,.9,1,.06],
  [1.95,-.06,.9,.13,.34,.34],
  [2.37,-.91,.3,-.74,-.66,1],
  [2.66,-.88,.39,-1,-1,.19],
  [3.56,-.66,.23,-.7,-.67,0],
  [4.09,.08,.74,-.41,-.23,0],
  [4.77,.81,.43,.63,.41,.58],
  [5.27,.53,.28,.52,.81,0],
  [5.98,-.1,.46,-.17,.07,0],
  [6.53,0,0,0,0,0]
]

// First pressure cycle, in seconds from the moment Reed draws his attention.
// The King has settled onto the left palm. The return pump catches first, then both jacks
// buckle under the load before the big lift. Last column is the hip setback.
// time / lateral load / hip y / shell y,z / yaw,pitch,roll / fold / hip z
const restart=[
  [0,    .188,.656,1.134,.404,.242, .424,-.287,1.45,-.143],
  [.234, .193,.659,1.146,.428,.254, .417,-.296,1.45,-.141],
  [.483, .213,.691,1.263,.482,.163, .212,-.312,1.34,-.099],
  [.701, .225,.71, 1.294,.512,.048, .169,-.295,1.29,-.087],
  [.827, .246,.605,1.071,.537,.012, .327,-.264,1.53,-.085],
  [1.06, .238,.669,1.174,.529,.028, .314,-.206,1.39,-.072],
  [1.258,.164,.825,1.392,.504,.052, .251,-.157,1.09,-.042],
  [1.49, .038,1.134,1.662,.395,-.073,.14,.051,.553,-.054],
  [1.822,-.13,1.438,2.111,.052,-.244,-.139,.147,.04,-.118],
  [1.967,-.132,1.42,2.101,.061,-.242,-.08,.128,.08,-.122],
  [2.22,-.083,1.243,1.876,.22,-.184,.143,.072,.35,-.129],
  [2.48,-.049,1.304,1.933,.241,-.143,.129,.043,.23,-.117],
  [2.6,-.045,1.294,1.923,.249,-.152,.132,.042,.24,-.115]
]
// A flat hand leaves first by the heel, then by the fingertips. The long
// supporting arm stays braced while the opposite one folds toward the chin.
// time / knuckle position / wrist orientation / curl / splay / ground load
const braceLeft=[
  [0,    1.31,.249,1.598,-.916,-.19,.162,.111,.897,1],
  [1.04, 1.31,.249,1.598,-.916,-.19,.162,.111,.897,1],
  [1.239,1.31,.294,1.598,-.713,-.26,.112,.153,.66,1],
  [1.459,1.32,.348,1.562,-.491,-.29,.084,.186,.52,.87],
  [1.681,1.41,.519,1.448,-.437,-.48,.188,.241,.27,.08],
  [1.89, 1.556,.919,1.109,-.683,-.65,.39,.399,.06,0],
  [2.24, 1.382,.617,1.127,-.544,-.62,.201,.227,.351,0],
  [2.6,  1.329,.598,.991,-.409,-.662,.152,.178,.241,0]
]
const braceRight=[
  [0,    1.738,.141,.184,-.212,-.576,.239,.624,.14,1],
  [.823, 1.738,.141,.184,-.212,-.576,.239,.624,.14,1],
  [1.089,1.769,.359,.167,-.177,-.52,.278,.731,.11,.09],
  [1.261,1.821,.526,.26,-.112,-.426,.431,.696,.217,0],
  [1.618,1.808,.931,.376,-.312,-.42,.713,.491,.678,0],
  [1.867,1.817,.82,.087,-.058,-.44,.594,.274,.623,0],
  [2.212,1.558,.454,.012,.014,-.566,.189,.312,.206,0],
  [2.6,  1.498,.435,.014,-.062,-.687,.183,.219,.182,0]
]

// The shell recoils before the smaller actuators can pull it square.
// The free wrist lags behind the first jolt.
const dent=[
  [0, .198, 0], [.037,.915,.339], [.058,1,.731],
  [.098,.644,1], [.183,-.176,.051], [.233,-.111,-.223],
  [.309,.049,.058], [.427,0,0]
]

// Stepping sideways during the start shouldn't spin the planted hands
// across the deck. Store wrist clearance in rig space and hold ground XZ.
function brace(root,l,pose,t,reset){
  const {d}=l, load=pose[8]
  if(t<=0||reset||!l.plant){
    l.plant=V(pose[0]*d,0,pose[2]).multiply(root.scale).applyQuaternion(root.quaternion).add(root.position)
    l.plantYaw=root.rotation.y
  }
  if(load<=0)return
  const here=l.plant.clone().sub(root.position).applyQuaternion(root.quaternion.clone().invert()).divide(root.scale)
  pose[0]=blend(pose[0],here.x*d,load)
  pose[2]=blend(pose[2],here.z,load)
  pose[4]+=d*angle(root.rotation.y,l.plantYaw)*load
}

// Open the guard at the actual angle of the upper cylinder. During a wide
// side swing the cylinder can point along its own bearing. Use a continuous
// outward lift there instead of letting a near-zero projection spin a cap.
function shoulderDrive(l,shell,elbow,shoulder,dt,reset,studio) {
  const line=elbow.clone().sub(shoulder).normalize().applyQuaternion(shell.quaternion.clone().invert())
  const side=clamp(line.x*l.d)
  const rise=smooth((line.y+.116)/.934)
  const rear=smooth((-line.z-.15)/.547)
  const pitch=.782*line.z*(1-rise)+2.194*rise*(1-2*rear)
  const lift=smooth((side-.577)/.408)
  const plate=l.shoulder
  const open=studio?0:blend(pitch,l.d===1?-.789:-.604,l.seized)
  if(reset)plate.rotation.x=-open
  else plate.rotation.x+=Math.max(-dt*13.4,Math.min(dt*13.4,-open-plate.rotation.x))
  // The narrow inner flange is the hinge. Roll the lip clear of the
  // sideways ram without swinging the joint through the boiler.
  plate.rotation.z=l.d*lift*.244*(1-l.seized)
  plate.position.copy(socket(l.d))
  plate.position.y+=lift*.073*(1-l.seized)
  plate.position.x+=l.d*(lift*.062+.027*rise)*(1-l.seized)
}

function arm(root,l,shell,pose,carry,dt,reset,time,grip,attack,state,approach,overhead,studio,fold,rake) {
  const {upper,fore,hand,marker,d}=l
  const {intercept}=state
  const shoulder=socket(d).applyQuaternion(shell.quaternion).add(shell.position)
  const [x,y,z,rx,ry,rz,curl,open,load,flatten=0]=pose
  const target=V(x*d,y,z)
  const aim=Q().setFromEuler(new THREE.Euler(rx,ry*d,rz*d,'YXZ'))
  // Pronation is about the finger line. Turn the thumbs forward and keep
  // the knuckle plates outside. A planted palm rolls flat against the deck.
  const roll=studio?1.613:blend(1.497,.941,smooth((curl-.135)/.749))
  // The pounce and slam arrive palm down. Carry that rotation onto the
  // floor instead of reversing the palm as the knuckles take the load.
  const braceDown=state.action==='stagger'||state.action==='sweep'||state.action==='hammer'
  const planted=overhead?2.942:braceDown?2.53:.191
  const twist=blend(roll+ry*.46+1.238*rake,planted,Math.max(load,flatten))
  aim.multiply(Q().setFromAxisAngle(down,twist*d))
  const prior=!reset&&intercept?.side===d&&intercept.weight>0?hand.quaternion.clone():null
  hand.quaternion.copy(aim)
  if(carry>0)target.lerp(l.oldHand,carry)
  // Late reads compress only the reach. Let the claw roll onto the edge
  // in real time, finishing during the bind if the tap came in very late.
  const catching=state.action==='catch'&&d<0
  const aimCarry=catching&&!reset&&l.oldAim?
    1-smooth((state.catchAge??state.t)/Math.max(.118,.187-(state.catchStart||0))):carry
  if(aimCarry>0)hand.quaternion.slerp(l.oldAim,aimCarry)
  let catchWeight=intercept?.side===d?intercept.weight:0
  if(catching&&state.t<.2){
    // On a very late read there are only four frames to the bind.
    // The upstream smoothstep would put almost the entire turn in the
    // two middle frames. Spread it out while keeping both endpoints exact.
    const late=smooth(((state.catchStart||0)-.055)/.075)
    const even=.5+Math.asin(2*catchWeight-1)/Math.PI
    catchWeight=blend(catchWeight,even,.81*late)
  }
  if(catchWeight>0){
    // Track the loaded hand directly into a bind. Sending it through the
    // full open-space reach first makes the forearm snap back on the rising return.
    if(catching&&state.t<.2&&l.oldHand)target.copy(l.oldHand)
    target.lerp(intercept.point,catchWeight)
    // A moving guard can meet the cinematic arc too early. Leave a short
    // final stroke along the attack direction, exactly zero on contact.
    if(state.action==='hammer'){
      target.x+=d*.62*approach*catchWeight
      target.y+=.79*approach*catchWeight
    }else if(overhead)target.y+=approach*catchWeight
    else if(state.action==='backhand'){
      // Keep the knuckles behind the moving edge until the final reach.
      // Both offsets decay to zero as the two hands meet.
      target.x+=d*1.44*approach*catchWeight
      target.z-=.31*approach*catchWeight
    }else target.x+=d*approach*catchWeight
    // Travel around the outside of the shoulder on the way out of a
    // high deflection. A straight return can fold the wrist right through
    // the base of the piston. Both endpoints remain exact.
    const arc=4*catchWeight*(1-catchWeight)
    const clearance=Math.max(0,.59-(target.z-shoulder.z))
    target.z+=arc*(catching?(state.t<.2?.17:0):.75*clearance)
  }
  l.curl=carry>0?blend(curl,l.oldCurl,carry):curl
  l.open=carry>0?blend(open,l.oldOpen,carry):open
  l.load=(carry>0?blend(load,l.oldLoad,carry):load)*(1-catchWeight)
  if(l.load)followSlope(hand,root,groundPlane(target,root,state),l.load)
  grip(l,l.curl,l.open,time,l.load,rake)
  const wrist=hand.position
  function seatPalm(){
    wrist.copy(target).sub(marker.position.clone().applyQuaternion(hand.quaternion))
    if(wrist.y<1.02 || l.load>0) {
      const clearance=soleHeight(hand,root,groundPlane(wrist,root,state))
      wrist.y+=Math.max(.002-clearance,(.002-clearance)*l.load)
    }
  }
  seatPalm()
  const brace=clamp(open*1.28)*smooth((1.12-wrist.y)/.671)
  l.attack=carry>0?blend(attack,l.oldAttack,carry):attack
  const raised=smooth((wrist.y-1.879)/1.16)
  // Most of the arm folds in profile. Only swing the elbow out as the
  // shoulder opens. On the way up the elbow leads the wrist into the arc.
  const pole=V((.218+.607*brace+.179*l.attack+.247*raised)*d,
    .069+.432*brace-1.469*l.attack-.351*raised,
    -.985+.591*l.attack+.306*brace+1.715*raised)
  // The flying and reaching hands pass close to the bearing. Tuck the
  // elbow below the opening before the hand flies forward.
  if(fold)pole.lerp(V(d*.43,-1,-.15),fold)
  if(state.action==='slam'){
    // Fold the elbows out over the knuckles, clear of the sloping deck.
    pole.x+=d*.184*l.load
    pole.y+=1.169*l.load
  }
  // Give the elbows their own lead and follow-through while the hand
  // crosses the shoulder line. The trailing arm lags the slam by one beat.
  const q=state.duration?state.t/state.duration:0
  if(state.action==='leap'&&d>0){
    const pass=smooth((q-.364)/.158)
    const plant=smooth((q-.482)/.127)
    const leave=smooth((q-.74)/.17)
    const turn=smooth((q-.322)/.096)*(1-smooth((q-.802)/.136))
    pole.lerp(V(.83,-.02-.35*pass+1.29*plant-.86*leave,-.98+.76*pass+.79*plant-1.2*leave),turn)
  }
  if(state.action==='slam'){
    const stage=q-(d<0?.034:0)
    const high=smooth((stage-.234)/.142)
    const plant=smooth((stage-.489)/.157)
    const leave=smooth((stage-.74)/.167)
    const turn=smooth((stage-.201)/.081)*(1-smooth((stage-.802)/.146))
    pole.lerp(V(.94*d,-.418-.13*high+1.52*plant-.92*leave,-.8+1.46*high-.98*leave),turn)
  }
  if(catching){
    const reach=smooth((q-.01)/.18)*(1-smooth((q-.33)/.254))
    pole.lerp(V(-1,-.36,-.36+.63*catchWeight),reach)
  }
  if(state.action==='sweep'&&d>0){
    const clear=smooth((q-.417)/.162)*(1-smooth((q-.658)/.121))
    pole.lerp(V(.96,.245,-.72),clear)
  }
  // Carry the actual elbow plane through an interrupted attack too. The
  // wrist can be held in a bind while the casing rolls back over it. A
  // fresh pole would send the raised elbow the long way round its pin.
  if(l.oldPlane){
    pole.lerp(l.oldPlane,1-smooth(state.t/.27))
  }
  if(studio)pole.set(-.058*d,0,-1)
  const flex=.073+.139*l.load
  // Preserve the authored knuckle path but let a free wrist approach the
  // rotation of its cuff as it nears the joint stop. The second IK solve
  // compensates the changed lever arm. Never roll a loaded palm on the floor.
  if(l.load<1 && !studio){
    const provisional={axis:l.axis,plane:l.plane?.clone()}
    const elbow=hinge(shoulder,wrist,pole.clone(),armSpan.upper,armSpan.lower,flex,provisional,dt,reset)
    const cuff=V().subVectors(wrist,elbow).normalize()
    const palm=down.clone().applyQuaternion(hand.quaternion)
    const flexion=cuff.angleTo(palm)
    if(flexion>.816){
      const jointLimit=.816+.157*Math.tanh((flexion-.816)/.157)
      const adjust=Q().setFromUnitVectors(palm,cuff)
      hand.quaternion.premultiply(Q().slerp(adjust,(1-l.load)*(1-jointLimit/flexion)))
      seatPalm()
    }
  }
  // Even a one-tick guard can redirect the claw. Let the knuckles meet
  // the edge now and take the remaining rotation in the bind. Re-seat
  // the wrist to keep the marker on the blade as the casting turns.
  if(prior){
    const turn=prior.angleTo(hand.quaternion)
    // A contact can advance half a render frame before hit stop begins.
    const frame=dt===0?0:Math.max(1,dt*60)
    const limit=frame*.26
    if(turn>limit){
      const range=frame*.25
      const arc=dt===0?0:limit+range*Math.tanh((turn-limit)/range)
      hand.quaternion.slerp(prior,1-arc/turn)
      seatPalm()
    }
  }
  const elbow=hinge(shoulder,wrist,pole,armSpan.upper,armSpan.lower,flex,l,dt,reset)
  const bearing=V().crossVectors(l.axis,l.plane).normalize()
  link(upper,shoulder,elbow,armSpan.upper,dt,reset,bearing)
  link(fore,elbow,wrist,armSpan.lower,dt,reset,bearing)
  shoulderDrive(l,shell,elbow,shoulder,dt,reset,studio)
}

export function animateKing({root,shell,spine,pelvis,harness,legs,optics,mat,grip,cables,vent}) {
  const {face,glow,glows,lenses}=optics
  const step=footwork(root,legs)
  let previousTime,previousAction,transition=0,blendTime=.18,motion=0,legBend=0,oldBend=0
  const oldPos=V(),oldRot=Q(),oldHip=V(),oldPelvis=Q(),oldFace=Q()
  const lag=V()
  const shoulderLean=spring(20,.68),trailingHand=spring(17,.63)
  const returnPitch=spring(9.4,.39),returnYaw=spring(8.1,.44),returnRoll=spring(10.1,.43)
  const trackYaw=spring(31,.82),trackPitch=spring(28,.81)
  let lastFlash=0,hitAt=-10,hitSide=1,brakeTurn=0,shorten=0,reachAcross=0
  return function update(dt,s){
    const {time=0,t=0,duration=1,speed=0,phase=0,flash=0,action='idle'}=s
    const studio=action==='studio'
    const reset=previousTime===undefined || (time===0&&dt===0) || time<previousTime || Math.abs(time-previousTime)>.38 || studio || previousAction==='studio'
    const q=clamp(t/Math.max(duration,.001))
    const track=attacks[s.hunt&&action==='backhand'?'hook':s.hunt&&action==='leap'?'chase':action]
    const attackPose=track?path(track.spine,q):null
    if(reset) {
      motion=0;transition=0;hitAt=-10;lastFlash=0;hitSide=1
      for(const l of legs)l.oldPlane=null
    }
    else if(previousAction!==action) {
      blendTime=action==='catch'?.109:action==='victory'?.48:action==='dead'?.231:
        action==='stagger'?.308:action==='idle'?.226:action==='backhand'?.115:track?.142:.205
      transition=t<blendTime?blendTime-t+dt:0
      oldBend=legBend
      oldPos.copy(shell.position)
      oldRot.copy(shell.quaternion)
      oldHip.copy(pelvis.position)
      oldPelvis.copy(pelvis.quaternion)
      oldFace.copy(face.quaternion)
      for(const l of legs) {
        l.oldPlane=action==='stagger'?l.plane.clone():null
        l.oldHand=l.marker.position.clone().applyQuaternion(l.hand.quaternion).add(l.hand.position)
        l.oldAim=l.hand.quaternion.clone()
        l.oldAttack=l.attack
        l.oldCurl=l.curl
        l.oldOpen=l.open
        l.oldLoad=l.load
      }
    }
    previousTime=time
    previousAction=action
    transition=Math.max(0,transition-dt)
    const carry=smooth(transition/blendTime)
    const sweep=action==='sweep'||action==='backhand',slam=action==='slam',leap=action==='leap'
    const dead=action==='dead',stagger=action==='stagger'
    const piston=action==='hammer',catching=action==='catch',victory=action==='victory'
    const strike=rightLead(action)?-1:1,hit=moves[action]?.contact??.5
    const overhead=slam||leap
    // A close deflection stops the shoulder as well as the fist. Following
    // all the way through a raised guard folds the hand into the socket.
    const block=(sweep||piston)&&s.intercept?.side===strike?
      s.intercept.weight*(1-smooth((s.intercept.point.z-.96)/1.13)):0
    brakeTurn=reset?block:blend(brakeTurn,block,damp(dt,block>brakeTurn?37:12))
    // A close opponent shortens the whole arc. Move the shoulder and
    // hand together before contact and hold that reach through the plant.
    if(reset||q<hit||!track){
      const near=s.rivalRange<2.86?smooth((cos(s.lookYaw||0)-.46)/.48):0
      shorten=near?(2.86-s.rivalRange)*.83*near:0
      reachAcross=near?.45*Math.tanh(1.64*sin(s.lookYaw||0)*s.rivalRange)*near:0
    }
    const range=shorten*smooth((q-hit+.17)/.134)*(1-smooth((q-hit-.008)/.084))
    const stop=(sweep||piston)?Math.max(brakeTurn,.374*range):0
    const remaining=Math.max(0,hit*duration-t)
    const gap=remaining*(overhead?13:17)
    const approach=(overhead||sweep||piston)&&s.intercept?gap/Math.hypot(1,gap):0
    const fade=(a,b)=>smooth((q-a)/(b-a))
    const pulse=(a,b,c,d)=>fade(a,b)*(1-fade(c,d))
    const play=studio?0:dead?time-t+Math.min(t,2.57):time
    const wave=sin(play*2.435)
    const [balance,sink,search,armLead,release]=path(pump,play%6.53)
    // A hit kicks the shell back before the pistons can restore the level
    // of the lamp. Keep the commanded hand and ankle paths authoritative.
    if(flash>lastFlash+.09){hitAt=time;hitSide*=-1}
    lastFlash=flash
    // The move, including any deflection, owns the contacting hand. Blend
    // only the upper chassis and free wrist into a cut reaction.
    const direct=(s.hitAge??Infinity)<.427 && s.hitAge>=0 && (s.hitPower||0)>0
    const age=direct?s.hitAge:time-hitAt
    const side=direct?s.hitSide||1:hitSide
    const [jolt,follow]=age<.427?path(dent,age):[0,0]
    const exposed=action==='idle'||stagger
    const heavy=direct&&s.hitClass==='heavy'
    const counter=direct&&s.hitClass==='counter'
    const sweepBack=direct&&s.hitClass==='return'
    const power=dead||victory?0:direct?s.hitPower*(exposed?1:.76)*(counter?1.08:heavy?.91:sweepBack?.72:.835):.52
    const shock=jolt*power
    const whip=follow*power
    // The two light hits roll opposite shoulders. A return after a parry
    // unseats the near side, while a vertical hit folds both knees. Leave
    // the initial contact and any moving attack hand on their authored paths.
    const compressionTime=heavy?.125:counter?.085:.107
    const loaded=direct&&exposed?smooth(age/compressionTime)*
      (1-smooth((age-compressionTime)/(heavy?.257:.208))):0
    const buckle=loaded*(heavy?.94:counter?.607:sweepBack?.198:.083)
    const veer=loaded*(counter?.192:sweepBack?-.182:heavy?-.047:.064)
    const wake=action==='idle' && s.wakeTime!==undefined ? Math.max(0,s.wakeTime)*2.6/WAKE_DURATION : Infinity
    const waking=1-smooth((wake-2.011)/.589)
    const ignition=smooth((wake-.077)/.126)
    const click=ignition*(1-smooth((wake-.236)/.242))
    const purge=smooth((wake-1.045)/.42)*(1-smooth((wake-1.798)/.361))
    const seep=(.57*sin(play*1.594)+.43*sin(play*3.341))*(1-ignition)
    const wind=sweep?pulse(.012,hit-.196,hit-.119,hit+.014):0
    const cut=sweep?pulse(hit-.14,hit+.033,hit+.117,.946):0
    const reach=sweep?pulse(.032,hit-.22,hit+.17,.88):piston?pulse(.187,.417,.74,.956):slam?pulse(.001,.162,.77,.99):0
    const coil=piston?pulse(.157,.402,.489,.614):0
    const shield=catching?pulse(.001,.241,.377,.832):0
    const shove=catching?pulse(.309,.489,.534,.814):0
    // In a close bind the edge is nearly above the King's ankles. Shift
    // his hips and right shoulder back so the arm clears his knee.
    // Recover into the shove only once the claw has taken the blade.
    const receive=catching&&s.rivalRange<2.32?
      smooth((2.32-s.rivalRange)/.716)*pulse(.01,.198,.361,.542):0
    const flight=leap?pulse(.23,.39,.468,.62):0
    const raised=slam?pulse(.145,.395,.5,.623):0
    const crash=slam||leap?pulse(.481,.636,.742,.989):0
    const impact=slam||leap?pulse(.608,.656,.661,.718):0
    // The actuators give at impact. Keep the kick small enough that the
    // shell is already falling when the hit-stop releases the hands.
    const prop=stagger?s.braceSide||0:0
    const recoil=stagger?.12*pulse(0,.04,.055,.139):0
    const braceDown=stagger?pulse(0,.174,prop?.741:.671,prop?.989:.997):0
    // In overdrive it tries to straighten on one arm, then loses pressure.
    const heave=prop?pulse(.367,.542,.581,.729):0
    const bent=braceDown-.462*heave
    // A burnt-out pump fires again. Plant the near knuckles, unweight
    // both feet and drag the forward arm through a wide counterbalance.
    const escape=action==='rebound',dir=s.escapeSide||1
    const push=escape?pulse(0,.122,.158,.32):0
    const recoilAir=escape?pulse(.17,.37,.522,.764):0
    const brake=escape?pulse(.62,.798,.835,1.044):0
    const fall=dead?fade(.223,.441):0
    const fail=dead?pulse(0,.088,.143,.287):0
    const settle=dead?fade(.567,.64):0
    const finalVent=dead?pulse(.267,.291,.31,.469)+pulse(.624,.666,.689,.925):0
    const rumble=(slam||leap)&&q>.62?sin((q-.62)*63)*exp(-18*(q-.62)):0
    const stepTime=escape?.23+.39*(q-hop.takeoff)/(hop.land-hop.takeoff):q
    const walk=step(dt,reset,leap||escape,stepTime,flight+.57*recoilAir,fall,reach,strike,s)
    motion+=((action==='idle'?clamp(Math.max(speed,walk.speed)*.93):0)-motion)*damp(dt,10.2)
    const sway=walk.sway*(.55+.45*motion),stride=walk.bob*motion
    const lean=shoulderLean(sway,dt,reset)
    const armSwing=trailingHand(sway,dt,reset)
    const idle=action==='idle'?1-.64*motion:0
    const stalking=s.action==='idle'?1-.31*motion:0
    const [startX,startHip,startY,startZ,startYaw,startPitch,startRoll,startBend,startHipZ]=
      waking?path(restart,wake):[]
    const exit=dead||victory?path(dead?shutdown:dominant,q):null
    const bend=exit?exit[9]:attackPose?attackPose[9]:.802*bent+.234*stalking+.32*buckle+
      .95*push+.72*brake+.168*recoilAir+.291*shield
    legBend=blend(waking?blend(bend,startBend,waking):bend,oldBend,carry)
    const load=idle*balance
    const kick=leap?pulse(.178,.245,.249,.352):0
    // Attack tracks set the casing independently of the hip. A light
    // engine vibration survives under the larger mechanical movement.
    let yaw=attackPose?.[6]??(.166*lean+.328*recoil+.207*fail+idle*(.127*search-.023*walk.rate)-.164*stalking+.681*shield-.159*shove)
    let pitch=attackPose?.[7]??(.031+.146*motion-.38*recoil+.489*bent+idle*(.093*sink-.066*release)+.104*stalking-.143*shield+.228*shove)
    let roll=attackPose?.[8]??(-.032+lean*.103+.176*bent+.188*recoil-.071*load+.034*idle*release+.084*stalking+.105*shield)
    let weight=attackPose?.[3]??(lean*.158+.103*load-.052*stalking+.138*shield)
    let height=attackPose?.[1]??(1.365-.101*motion+.071*stride-.362*bend+.03*recoil-.073*idle*sink)
    let hipZ=attackPose?.[2]??(-.131+.158*shove-.256*receive)
    const alive=attackPose?.29:1
    yaw+=.202*shock*side
    yaw-=.523*receive
    pitch+=.033*wave*alive-.205*shock
    roll+=.024*sin(play*1.724)*alive-.186*shock*side
    weight+=.027*sin(play*1.203)*alive+.145*shock*side
    height+=.021*wave*alive-.061*shock
    if(stop){
      yaw=blend(yaw,.172*strike,stop)
      pitch-=.146*stop
      roll=blend(roll,.111*strike,stop)
      hipZ-=.106*stop
    }
    // Let the ballast swing past the hips on the rebound. The planted
    // ankles and weight-bearing knuckles remain in the ground solve.
    weight+=veer
    roll-=.97*veer
    yaw+=.748*veer
    pitch+=buckle*(heavy?.268:.103)
    height-=.055*buckle
    hipZ-=.103*buckle
    if(prop){
      const loadShift=braceDown-.54*heave
      weight+=prop*(.226*loadShift-.091*recoil)
      yaw+=prop*(-.371*braceDown+.274*heave)
      roll-=prop*(.349*loadShift+.11*recoil)+.176*bent
      pitch-=.162*braceDown+.051*heave
      // The hips follow the chest forward over the loaded palm.
      hipZ+=.062*bent
    }
    if(escape){
      pitch+=.393*push-.128*recoilAir+.479*brake
      yaw+=dir*(.416*recoilAir-.294*push-.244*brake)
      roll+=dir*(.206*recoilAir-.14*brake)
      weight+=dir*(.113*recoilAir-.218*brake)
      hipZ-=.21*push+.134*brake
    }
    if(studio) {
      yaw=pitch=roll=weight=0
      height=1.361
      hipZ=.114
    }
    if(waking){
      yaw=blend(yaw,startYaw+.009*seep,waking)
      pitch=blend(pitch,startPitch-.016*seep,waking)
      roll=blend(roll,startRoll+.006*seep,waking)
      weight=blend(weight,startX+.012*seep,waking)
      height=blend(height,startHip+.01*seep,waking)
      hipZ=blend(hipZ,startHipZ,waking)
    }
    if(exit){
      yaw=exit[6];pitch=exit[7];roll=exit[8]
    }
    const hipLead=sweep?strike*pulse(hit-.254,hit-.035,hit+.153,.86):0
    const hipX=attackPose?attackPose[0]+.62*(weight-attackPose[3])+.031*sway:weight*.62+.059*sway+.047*load
    pelvis.position.set(hipX,height,hipZ)
    if(exit)pelvis.position.fromArray(exit)
    pelvis.position.lerp(oldHip,carry)
    pelvis.rotation.set(.091*bend,.254*yaw-.263*sway-.168*hipLead-.099*load,.208*roll+.098*load)
    if(dead)pelvis.rotation.set(.117+.421*fall,.202*fall,.264*fall-.412*settle)
    pelvis.quaternion.slerp(oldPelvis,carry)
    // Once the legs have folded, the hip becomes a third point of support.
    if(fall){
      const plane=groundPlane(pelvis.position,root,s)
      followSlope(pelvis,root,plane,fall)
      if(plane)pelvis.position.y+=fall*(plane.y/root.scale.y+.193*Math.hypot(plane.dx,plane.dz))
    }
    if(attackPose)shell.position.set(weight,attackPose[4]+height-attackPose[1]-.027*rumble,attackPose[5]-.179*shock)
    else shell.position.set(weight,height+.638+.025*wave-.116*bent+.051*idle*release,
      .109+motion*.101+.252*bent-.271*recoil+.083*idle*sink-.179*shock+.145*stalking+.092*shield+.194*shove-.329*receive)
    if(exit)shell.position.fromArray(exit,3)
    if(sweep||piston){
      shell.position.z-=(piston?.367:strike>0?.518+.15*reachAcross:.42)*range
      shell.position.x+=(strike>0?.73:.42)*reachAcross*range
    }
    if(overhead)shell.position.z-=(leap?.346:.37)*shorten*pulse(hit-.16,hit-.041,.765,.896)
    shell.position.z-=.262*stop
    shell.position.y+=.152*stop
    if(waking){
      shell.position.y=blend(shell.position.y,startY+.017*seep,waking)
      shell.position.z=blend(shell.position.z,startZ+.012*seep,waking)
    }
    // As Reed closes in, let the machinery pivot across his upper body
    // instead of driving the lamp through the helmet. The free wrist recoils
    // under the guard and clears the line of the counter before rising again.
    const inside=s.rivalRange<2.46?
      smooth((2.46-s.rivalRange)/.85)*smooth((cos(s.lookYaw||0)-.21)/.71):0
    if(inside&&!dead&&!victory){
      const folding=smooth((1.85-shell.position.y+.89*sin(pitch))/.61)
      const near=inside*folding
      const hook=action==='backhand'?pulse(.52,.663,.845,.977):0
      const heavyTurn=piston?pulse(.402,.55,.841,.996):0
      const swipe=action==='sweep'?pulse(.319,.542,.65,.818):0
      shell.position.z-=near*(stagger?.26:leap?.43:slam?.411:piston?.40:action==='backhand'?.325*hook:.276)
      shell.position.y+=near*(leap?.144:stagger?.112:action==='backhand'?.14*hook:.113)
      shell.position.x+=near*(leap?.213:stagger?.214:slam?.21:.256*swipe)
      shell.position.y+=inside*(.235*heavyTurn+.093*swipe)
      shell.position.x+=inside*.168*heavyTurn
      shell.position.z-=inside*.076*heavyTurn
    }
    shell.position.lerp(oldPos,carry)
    shell.rotation.set(pitch,yaw,roll,'YXZ')
    shell.quaternion.slerp(oldRot,carry)
    // The heavy shell comes to rest before the flexible returns stop swinging.
    const heading=root.rotation.y+yaw
    const wx=(s.windX||0)*cos(heading)-(s.windZ||0)*sin(heading)
    const wz=(s.windZ||0)*cos(heading)+(s.windX||0)*sin(heading)
    const pitchLag=returnPitch(.047*sin(play*1.53)-pitch*.69+flight*.41-.038*wz,dt,reset)
    const yawLag=returnYaw(-yaw*.59-.031*walk.rate,dt,reset)
    const rollLag=returnRoll(-roll*.94+.057*sin(play*2.01)+.054*wx,dt,reset)
    lag.set(pitchLag,yawLag,rollLag)
    harness.rotation.set(pitchLag*.104,yawLag*.055,rollLag*.076)
    const glanceYaw=trackYaw(.46*Math.sin(s.lookYaw||0),dt,reset)
    const glancePitch=trackPitch(Math.min(.713,Math.max(-.21,-(s.lookPitch||0))),dt,reset)
    const followTarget=(s.lookPitch===undefined||dead)?0:ignition
    const eyePitch=.113-.588*pitch+.026*sin(play*3.5)+.19*flight+.093*idle*sink
    const eyeYaw=-.674*yaw+.036*sin(play*1.14)+.019*walk.rate
    const gimbal=clamp((1-.41*wind-.46*cut-.43*crash)*followTarget)
    face.rotation.set(
      blend(eyePitch,.045+glancePitch*.80-pitch*.89,gimbal)-.316*click+.079*whip,
      blend(eyeYaw,glanceYaw-.87*yaw,gimbal)+.084*seep-.082*shock*side,
      .209*sin(play*1.04)+fall*.423+.668*settle+.156*idle*release-.29*whip*side-.396*waking+.18*click)
    if(dead){
      face.rotation.x+=.097*settle
      face.rotation.y+=.064*fall
    }
    if(victory)face.rotation.x+=.186*pulse(.178,.399,.761,.944)
    face.quaternion.slerp(oldFace,carry)
    if(studio)face.quaternion.identity()
    // At the end the nearer bearing seizes. Let the actual lip of the
    // armour carry the hull's remaining weight, independent of the grade.
    const seized=dead?fade(.542,.619):0
    for(const l of legs)l.seized=seized
    if(seized>0){
      if(seized===1)for(const l of legs){
        l.shoulder.position.copy(socket(l.d))
        l.shoulder.rotation.set(l.d===1?.789:.604,0,0)
      }
      const contact=soleHeight(shell,root,groundPlane(shell.position,root,s,2.6))
      const settleGap=.002+Math.max(0,.64-q)*5.63+.113*pulse(.64,.674,.678,.719)+.041*pulse(.719,.757,.759,.811)
      shell.position.y+=seized*(settleGap-contact)
    }
    link(spine,pelvis.position,shell.position,.64,dt,reset)
    vent(dt,s,reset,dead?fail+finalVent:
      .10+.48*release*idle*(1-waking)+.81*kick+.47*raised+.92*impact+.46*cut+.61*shock+.72*click+.94*purge+
      .83*recoilAir+.42*heave+.76*coil+.39*shove+(victory?.89*pulse(.231,.467,.541,.755):0))
    for(const l of legs) {
      const d=l.d
      if(studio){
        l.foot.position.set(d*.424,.177,-.135)
        l.foot.rotation.set(0,.377*d,0)
      }
      leg(l,pelvis,legBend,flight,fall,dt,reset,studio)
      const flex=.483+.43*sin(play*2.29+d)
      const pendulum=idle*armLead*d
      const base=[1.479+.046*flex+d*weight-.071*pendulum,
        .478+.093*flex+.107*armSwing*d+.074*motion-d*.04-.094*pendulum-.031*idle*sink,
        .524-.383*armSwing*d+.098*flex-d*.089-.232*pendulum+.077*idle*sink,
        -.174+.147*d*armSwing+.131*pendulum,-.756+.119*pendulum,.13-.083*d*armSwing,
        .114+.173*flex+.091*pendulum,.102+.062*idle*release,0]
      const pose=base.slice()
      function toward(values,amount) {
        for(let i=0;i<values.length;i++) pose[i]=blend(pose[i],values[i],amount)
      }
      if(stalking){
        if(d===1)toward([1.352+.113*armLead,.556+.128*flex-.107*sink,1.113-.121*armLead,
          -.426-.086*flex,-.634+.153*release,.164-.087*search,.216+.171*search,.196+.217*release],stalking)
        else toward([1.514-.066*search,.422+.121*flex,.086+.119*armLead,
          -.074+.095*armLead,-.667,.137+.084*flex,.271-.079*search,.173+.094*search],stalking)
      }
      if(waking){
        toward(path(d===1?braceLeft:braceRight,wake),waking)
        brace(root,l,pose,wake,reset)
      }
      if(track){
        toward(path(d===1?track.left:track.right,q),1)
        if(slam){
          pose[8]=d===1?pulse(.601,.62,.765,.821):pulse(.619,.638,.792,.86)+pulse(.088,.121,.222,.276)
          pose[9]=d===1?pulse(.462,.62,.765,.918):
            pulse(.512,.638,.792,.931)+pulse(.001,.121,.222,.361)
        }
        if(leap&&d===1)pose[9]=pulse(0,.103,.186,.291)+pulse(.465,.614,.755,.909)
        if(action==='sweep'&&d===1)pose[9]=pulse(.062,.239,.391,.554)
        if(piston&&d===1)pose[9]=pulse(0,.108,.208,.374)
      }
      // During the wind-up the root may still swivel to face Reed.
      // A planted claw should stay put until the machine pushes off.
      if(track&&q<hit-.1&&pose[8]>0){
        if(pose[8]===1&&!l.support)brace(root,l,pose,0,true)
        else if(l.support)brace(root,l,pose,q,reset)
        l.support ||= pose[8]===1
      }else l.support=false
      if(catching){
        if(d===-1){
          toward(path(stopCut,q),1)
          pose[3]-=.097*receive
          pose[4]-=.535*receive
          pose[5]-=.137*receive
        }
        else toward([1.782,.992,-.421,.127,-.706,.453,.298,.544],shield)
      }
      if(fail)toward([1.976,1.352,-.548,.129,-.678,.625,.07,.85],fail)
      if(prop){
        if(d===prop){
          // Keep the knuckles planted in world space through subsequent
          // hit impulses. The cylinder can roll above the planted wrist.
          const lock=pulse(.134,.204,.719,.892)
          toward([1.482,.317,1.106,-.821,-.54,.062,.218,.104,1],pulse(0,.168,.729,.955))
          pose[8]=lock
          pose[9]=pulse(.028,.178,.737,.918)
          brace(root,l,pose,q-.169,reset)
        }else{
          toward([1.502,.682,.193,-.154,-.512,.43,.136,.506],pulse(.04,.216,.294,.49))
          toward([1.46,.599,.742,-.454,-.821,.28,.537,.161],pulse(.292,.543,.604,.772))
          toward([1.788,.504,-.144,-.058,-.426,.53,.073,.428],pulse(.608,.738,.78,.997))
        }
      }else if(stagger){
        // The low shoulder catches first, then the far arm takes the load.
        const catchDown=d>0?pulse(0,.158,.671,.997):braceDown
        toward([1.347,.329,1.003,-.494,-.684,.132,.225,.111,.862],catchDown)
      }
      if(escape){
        const lead=d===dir
        toward([1.281,.32,.948,-.49,-.61,.14,.31,.19,.92],push)
        toward(lead?[1.918,1.467,-.702,-.227,-.361,.458,.47,.41]:
          [1.017,1.537,1.342,-.96,-.943,.123,.357,.64],recoilAir)
        toward(lead?[1.396,.425,.89,-.663,-.54,.116,.43,.132,.81]:
          [1.677,1.174,.83,-.513,-1.041,.381,.253,.443],brake)
      }
      if(dead)toward(path(d===-1?lastBrace:looseGrip,q),1)
      if(victory){
        if(d===-1){
          toward([1.374,.316,1.427,-.612,-.47,.213,.428,.146,1],pulse(0,.089,.276,.457))
          toward([1.733,.872,.178,.086,-.511,.367,.452,.126],pulse(.327,.551,.587,.837))
        }else{
          toward([1.72,1.084,-.428,-.093,-.72,.553,.236,.443],pulse(0,.143,.24,.389))
          toward([1.375,.94,1.077,-.542,-.813,.307,.312,.473],pulse(.238,.397,.492,.814))
        }
        toward([1.479,.459+.087*flex,d===1?.831:.159,-.211,-.686,.143,.191,.184],fade(.665,.989))
      }
      if(slam&&d<0)pose[2]-=.377*shorten*pulse(hit-.11,hit-.041,.792,.93)
      if(track&&d===strike&&shorten){
        const near=smooth(shorten/.42)
        if(overhead){
          pose[2]-=.83*shorten*pulse(hit-.103,hit-.025,.765,.914)
          // The raised guard meets an overhead nearer the centreline.
          // Aim there before a last-tick deflection can redirect the wrist.
          pose[0]+=near*(leap?.41+1.36*reachAcross:.643*reachAcross-.31)*pulse(hit-.092,hit-.012,.765,.914)
          // Tuck the elbow on a straight approach. A circling Reed needs
          // a wider arc so a last-tick block can redirect the claw. A roll
          // or a jump clears the guard, letting the palm go straight down.
          if(q<hit&&s.hit===false){
            const clearance=near*(1-smooth((s.rivalDodge||0)/.078))
            const side=Math.abs(reachAcross)
            pose[1]+=(leap?.297+.65*side:.28+.52*side)*clearance*fade(hit-.053,hit-.012)
            pose[8]*=1-clearance
          }
        }else{
          pose[2]-=range*(piston?.85:.803)
          pose[0]+=near*(.08+d*reachAcross)*pulse(hit-.122,hit-.006,hit+.008,hit+.052)
        }
      }
      if(inside&&sweep&&strike===d){
        const recover=inside*pulse(hit+.039,hit+.188,hit+.30,.973)
        pose[1]-=.136*recover
        pose[2]-=.531*recover
      }
      if(whip && pose[8] < 1) {
        const free=(1-pose[8])*(track&&d===strike?.1:1)*whip
        pose[0]+=d*side*.138*free
        pose[1]+=(d===side?.047:counter?.365:.191)*free
        pose[2]-=.194*free
        pose[3]+=.149*free
        pose[7]+=.236*free
      }
      // Neutral orthographic turnarounds keep the same rig under load, with
      // unfurled fingers and a level shell. The stalking stance never uses it.
      if(studio)toward([1.379,.461,.166,-.236,-.579,.144,.006,.271,0],1)
      const extending=(sweep||piston)&&d===strike?pulse(hit-.171,hit-.062,hit+.251,.997):
        catching&&d===-1?.89*shield:0
      const fold=leap&&d>0?pulse(.391,.469,.526,.58):
        leap&&s.hunt?pulse(.188,.269,.377,.454):
        slam&&d<0?pulse(.266,.336,.381,.447):
        action==='backhand'&&s.hunt&&d<0?pulse(.068,.142,.282,.425)*.684:0
      const rake=leap&&d>0?pulse(.292,.407,.518,.602):
        leap?(s.hunt?1.082:.53)*pulse(.186,.329,.392,.525):
        catching&&d<0?.36*receive:
        slam?(d>0?pulse(.247,.37,.488,.599):pulse(.307,.431,.521,.615)*.872):
        action==='backhand'&&d>0?pulse(.147,.288,.305,.499)*.714:0
      const armCarry=l.oldPlane?1-smooth(t/.232):carry
      arm(root,l,shell,pose,armCarry,dt,reset,play,grip,extending,s,approach,overhead,studio,fold,rake)
    }
    cables(play,lag,wx,flight,wz,yaw,impact+finalVent,s)
    const tell=sweep||piston?pulse(.04,hit-.16,hit-.052,hit+.026):leap||slam?pulse(.065,.376,.565,.643):0
    // A warm pilot light remains visible through the spray. The reservoir
    // surges after the first input, then feeds the active tracking lamps.
    const ember=(1-ignition)*(.388+.067*sin(2.67*play+1.06)+.022*sin(6.04*play))
    const blackout=clamp(1-.54*fade(.089,.275)-.26*fade(.435,.511)-.2*fade(.622,.666)
      +.324*pulse(.284,.302,.317,.344)+.341*pulse(.702,.724,.767,.812))
    const life=dead?blackout:ember+ignition+.489*click-.113*whip
    const cue=s.lensCue||0
    optics.eye.userData.power=life*(.658+.052*wave+.245*phase+.326*tell)*(1-.71*bent)
    optics.eye.userData.focus=dead?blackout*.44:ignition*(.59+.29*tell)
    lenses.color.setRGB(3.05+.8*tell+4*cue,.163+.145*tell-.06*phase+.084*ember+.73*cue,.041+.072*tell+.34*cue).multiplyScalar(life)
    glow.color.setRGB(1,.018-.009*phase+.014*tell+.064*cue,.006+.015*cue)
    glow.opacity=life*(1.16+.084*wave+.63*tell+1.38*cue)
    for(let i=0;i<glows.length;i++){
      const iris=i===0?1:.19+.81*smooth((wake-.067-i*.048)/.116)
      glows[i].scale.setScalar((.238+.043*phase+.091*tell+.085*ember+.318*cue)*iris)
    }
    mat.emissive.setRGB(.061,.016,.004).multiplyScalar(flash)
  }
}
