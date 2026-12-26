import {Vector3,Quaternion} from 'three'

const {sin,cos,atan2,max,min,hypot,exp}=Math
const clamp=x=>min(1,max(0,x))

// The hand pivot is the centre of a closed fist. The palm and fingers
// move around that pivot independently from the prop and its contact marks.
export function glove(lower,hand,s,w,joint,unarmed){
  const {rod,orb,shell,cord,nickel,bronze,iron,black,gold,silver}=w
  const canOpen=s>0||unarmed
  const label=hand.name
  const pivot=joint(hand,label+' • palm')
  const base=(name,parent,point)=>joint(parent,label+' • '+name,...point)
  const knuckle=[s*.031,-.015,0], middle=[s*.009,-.032,0], pad=[-s*.015,-.03,0]
  const t=[-s*.014,.026,.022]
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
  // One shared bearing releases the four gripping fingers on shutdown.
  // The thumb stays around the hilt so the handle remains in the palm.
  const section=base('middle',pivot,knuckle)
  const distal=canOpen?base('distal',section,sub(middle,knuckle)):section
  const tips=canOpen?base('pads',distal,sub(pad,middle)):section
  const thumb=canOpen?base('thumb',pivot,t):pivot
  const local=(p,b)=>canOpen?sub(p,b):b===t?p:sub(p,knuckle)
  // Short bellows terminate the lower arm at a spherical wrist bearing.
  // Its mate sits inside the heel of the hand for an unbroken silhouette.
  for(let i=0;i<3;i++){
    const y=-.277-.0045*i
    rod(lower,i===2?bronze:iron,[0,y,0],[0,y-.004,0],.021,.022,12)
  }
  orb(lower,black,0,-.296,0,.023,.027,.023,12)
  orb(pivot,bronze,0,.042,-.012,.024,.021,.025,12)
  // Both wrists need a floating cuff. The exposed left bearing otherwise
  // reads as a dark hole between forearm and knuckles in the chase view.
  shell(pivot,nickel,[[.021,.031,.039,0,-.004],[.035,.036,.045,0,-.005],
    [.043,.033,.042,0,-.008],[.051,.023,.026,0,-.009]],12)
  for(const f of [-1,1]){
    rod(pivot,iron,[f*.028,.034,-.021],[f*.038,.034,-.021],.009,.008,8)
    rod(pivot,gold,[f*.037,.034,-.021],[f*.04,.034,-.021],.005,.004,8)
  }
  if(s>0){
    shell(lower,bronze,[[-.302,.027,.028],[-.29,.031,.032],[-.28,.031,.032],[-.273,.029,.03]],12)
    shell(lower,silver,[[-.289,.032,.033],[-.28,.033,.034],[-.259,.034,.035],[-.252,.029,.03]],12)
    shell(pivot,w.bone,[[.003,.004,.026,.038,0],[.009,.007,.039,.038,0],
      [.021,.008,.037,.038,0],[.034,.006,.028,.034,-.003]],12)
    for(const z of [-.023,.023])rod(pivot,bronze,[.044,.014,z],[.048,.014,z],.004,.003,8)
  }
  shell(pivot,black,[[.018,.02,.029,0,-.004],[.023,.029,.046,0,-.003],
    [.037,.032,.047,0,-.005],[.048,.022,.031,0,-.009],[.053,.018,.024,0,-.012]],12)
  shell(pivot,iron,[[.004,.005,.03,s*.03,-.003],[.009,.009,.044,s*.03,-.002],
    [.029,.01,.045,s*.028,-.004],[.042,.012,.029,s*.019,-.008],
    [.049,.007,.017,s*.014,-.01]],12)
  // Grooved back plate, three embedded tendons and inset pin heads.
  for(const z of [-.021,0,.021]){
    cord(pivot,nickel,[[s*.022,.047,.55*z-.009],[s*.035,.032,z-.002],
      [s*.039,.021,z],[s*.036,.01,z]],.0024,6,4)
  }
  for(const z of [-.032,.032]){
    rod(pivot,bronze,[s*.032,.024,z],[s*.039,.024,z],.004,.0037,7)
    rod(pivot,iron,[s*.039,.024,z],[s*.04,.024,z],.0019,.0017,6)
  }
  // The contact pads sit just inside the outer rim of the wrapped grip.
  // Four different lengths and offsets avoid a row of equally spaced pegs.
  for(let j=0;j<4;j++){
    const z=(1.5-j)*.022
    const size=[.96,1,.958,.86][j]
    const q=[.001,0,-.0006,-.0015][j]
    const reach=[.018,.021,.015,.01][j]
    const span=canOpen?1.16:1.02
    const a=[s*.031,.015+q,z*.90],b=[knuckle[0],knuckle[1]+q,z]
    const c=[middle[0],middle[1]-q,z*(1+span)*.5],d=[pad[0],pad[1]-q,z*span]
    const e=[-s*(.029+q),-.03+reach,z*(span+.041)]
    if(!canOpen){
      // Each shorter pad lands on the same cylindrical wrap, at a
      // different angle. All four still open together on shutdown.
      c[1]+=.0027
      d[1]+=.0034
      const y=[-.007,-.004,-.006,-.009][j],r=.0185+.0067*size
      e[0]=-s*Math.sqrt(r*r-y*y)
      e[1]=y
    }
    rod(pivot,nickel,a,b,.0107*size,.0099*size,10)
    rod(pivot,iron,[s*.036,.011,z*.95],[s*.037,-.004,z],.0054*size,.005*size,10)
    orb(pivot,black,...b,.0109*size,.0107*size,.0104*size,12)
    rod(pivot,bronze,[s*.034,b[1],b[2]],[s*.042,b[1],b[2]],.0055*size,.0044*size,10)
    rod(pivot,gold,[s*.042,b[1],b[2]],[s*.043,b[1],b[2]],.0027*size,.0024*size,10)
    const bc=local(c,knuckle),cd=local(d,middle)
    rod(section,iron,local(b,knuckle),bc,.0099*size,.0092*size,10)
    rod(section,nickel,local([s*.027,b[1]-.006,z],knuckle),local([s*.013,c[1]+.001,z],knuckle),.0101*size,.0098*size,10)
    orb(section,black,...bc,.0098*size,.0103*size,.0101*size,12)
    rod(distal,nickel,local(c,middle),cd,.0099*size,.009*size,10)
    orb(distal,black,...cd,.0093*size,.0093*size,.009*size,12)
    rod(tips,iron,local(d,pad),local(e,pad),.0089*size,.0074*size,10)
    orb(tips,nickel,...local(e,pad),.007*size,.006*size,.007*size,12)
  }
  // The thumb crosses the index knuckle, with its own hinge for release.
  orb(pivot,iron,...t,.017,.017,.018,10)
  const a=local([-s*.032,.012,.031],t)
  const b=local([-s*(canOpen?.05:.042),-.008,.014],t)
  const end=local(canOpen?[-s*.039,-.025,.004]:[-s*.035,-.018,.004],t)
  rod(thumb,iron,local(t,t),a,.013,.012,10)
  orb(thumb,black,...a,.013,.013,.013,12)
  rod(thumb,silver,a,b,.0119,.0104,10)
  orb(thumb,bronze,...b,.0108,.0108,.0108,12)
  rod(thumb,nickel,b,end,.0099,.009,10)
  orb(thumb,iron,...end,.009,.008,.009,12)

  const elbow=new Vector3(),inverse=new Quaternion(),previous=new Quaternion(),lastForearm=new Quaternion()
  let last=0,started=false
  hand.userData.closure=(strength,dt,reset=false,fist=0)=>{
    if(started&&!reset&&dt===0)return
    const amount=canOpen?clamp(strength):1
    // Project the forearm onto the plane perpendicular to the local prop.
    // Retain roll when its direction becomes ambiguous during a reversal.
    elbow.subVectors(lower.position,hand.position).normalize()
      .applyQuaternion(inverse.copy(hand.quaternion).invert())
    const reach=hypot(elbow.x,elbow.y)
    const target=atan2(-elbow.x*amount,(1-amount)+elbow.y*amount)
    if(reset||!started)last=target
    else{
      // Carry the glove around the moving grip axis. On the jump into
      // the overhead, the prop can roll faster than the shoulder rises.
      // Subtract that inherited twist before following the elbow, leaving
      // the palm centred and all contact markers in the original frame.
      const delta=inverse.copy(previous).invert().multiply(hand.quaternion)
      const twist=delta.w<0?-2*atan2(delta.z,-delta.w):2*atan2(delta.z,delta.w)
      last-=.68*twist*amount
      const difference=atan2(sin(target-last),cos(target-last))
      const weight=amount>.02?clamp((reach-.074)*3.8):1
      const arc=previous.angleTo(hand.quaternion)
      const limit=18*dt+.91*arc+.66*amount*lastForearm.angleTo(lower.quaternion)
      last+=max(-limit,min(limit,difference*(1-exp(-46*dt-1.7*arc))*weight))
    }
    previous.copy(hand.quaternion)
    lastForearm.copy(lower.quaternion)
    started=true
    const open=1-amount
    pivot.rotation.z=last
    if(!canOpen)section.rotation.z=s*.82*(1-clamp(strength))
    if(canOpen){
      // Keep the palm fitted to the bearing as the fingers extend.
      pivot.position.y=-.009*open
      // With no handle in the hand the pads can fold all the way into
      // the palm. Fold the thumb across them last to close the silhouette.
      section.rotation.z=s*(.793*open-.196*fist)
      distal.rotation.z=s*(.621*open-.251*fist)
      tips.rotation.z=s*(.498*open-.12*fist)
      thumb.rotation.set(-.86*open,0,s*(.361*fist-.076*open))
    }
  }
}
