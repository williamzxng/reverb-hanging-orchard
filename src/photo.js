import {Vector3,MathUtils,Raycaster} from 'three'
import {keepViewClear} from './render.js'
import {groundHeight} from './grade.js'
import {rightLead} from './duel.js'

const $=id=>document.getElementById(id)
const clamp=MathUtils.clamp

function solidParts(actors){
  const parts=[]
  for(const root of actors){
    root.updateWorldMatrix(true,true)
    root.traverse(m=>{
      if(m.isMesh&&!m.material.transparent&&!m.material.isShaderMaterial&&(!m.userData.deformed||m.userData.posedPicking))parts.push(m)
    })
  }
  return parts
}

// A close-up chosen in the middle of a deflection can put the lens inside
// the opposing cuff. Test the original rigid triangles just once per preset.
// A manual orbit always has the final say.
export function frameDetail(actors,centre,azimuth,elevation,radius,clearance,gripAxis){
  const ray=new Raycaster(),origin=new Vector3(),direction=new Vector3(),offset=new Vector3()
  const parts=solidParts(actors)
  const views=[[0,0],[-.56,0],[.61,0],[-.38,.51],[.49,-.43],[-1.03,.41],
    [1.22,.14],[-1.48,-.19],[1.87,.34],[2.42,-.23],[-2.27,.47],[3.07,0]]
  let best
  for(const [turn,lift] of views){
    const a=azimuth+turn,e=elevation+lift
    origin.setFromSphericalCoords(radius,Math.PI*.5-e,a).add(centre)
    origin.y=Math.max(.23+groundHeight(origin.x,origin.z),origin.y)
    const span=origin.distanceTo(centre)
    direction.subVectors(centre,origin).normalize()
    ray.set(origin,direction)
    ray.far=span-clearance
    const hit=ray.intersectObjects(parts,false)[0]
    let blocked=hit?(span-hit.distance)/span:0
    if(!hit){
      // Leave space either side of the joint, including the second hand.
      for(const sign of [1,-1]){
        offset.set(Math.cos(a),0,-Math.sin(a)).multiplyScalar(sign*clearance*.84)
        ray.ray.origin.copy(origin).add(offset)
        const edge=ray.intersectObjects(parts,false)[0]
        if(edge)blocked+=.26*(span-edge.distance)/span
      }
    }
    const endOn=gripAxis?Math.max(0,Math.abs(gripAxis.dot(direction))-.48):0
    const cost=blocked*10+endOn*2+.101*Math.abs(turn)+.14*Math.abs(lift)
    if(!best||cost<best.cost)best={azimuth:a,elevation:e,cost}
    if(cost===0)break
  }
  return best
}

// Look along the shoulder, wrist and blade together. During a parry the
// King's elbow can be just outside the hand close-up but directly between
// the wider camera and Reed. Test from the final camera position at each
// angle. Only run the search when this preset is explicitly selected.
export function frameSwordArm(reed,king,yaw,aspect){
  const parts=solidParts([reed.root,king.root])
  const joint=name=>reed.root.getObjectByName('Reed • '+name).getWorldPosition(new Vector3())
  const shoulder=joint('R upper arm'),elbow=joint('R forearm'),helm=joint('helm')
  const hand=reed.hilt.parent.getWorldPosition(new Vector3()),tip=reed.tip.getWorldPosition(new Vector3())
  const end=reed.hilt.parent.localToWorld(new Vector3(0,0,-.208))
  const points=[shoulder,elbow,hand,joint('pelvis'),helm,tip,end]
  const middle=dir=>{
    const coords=points.map(v=>v.dot(dir))
    return (Math.min(...coords)+Math.max(...coords))/2
  }
  const axis=tip.clone().sub(hand).normalize(),forearm=hand.clone().sub(elbow).normalize()
  const side=shoulder.clone().sub(elbow).normalize()
  const fov=35,tan=Math.tan(MathUtils.degToRad(fov/2))
  const ray=new Raycaster(),direction=new Vector3()
  const checks=[[hand,.11,5],[elbow,.11,3],[shoulder,.178,1.3],[helm,.21,1.3]]
  const open=hand.distanceTo(tip)>.5
  if(open)checks.push([hand.clone().lerp(tip,.59),.09,1.5])
  let best
  const angles=[.12,.57,1.02,1.46,1.94,2.43,2.97,-.51,-1.13,-1.72,-2.32,-2.83]
  for(const elevation of [.143,.521,-.122])for(const turn of angles){
    const azimuth=yaw-Math.PI+turn
    const back=new Vector3().setFromSphericalCoords(1,Math.PI/2-elevation,azimuth)
    const right=new Vector3(Math.cos(azimuth),0,-Math.sin(azimuth))
    const up=new Vector3().crossVectors(back,right)
    const centre=right.clone().multiplyScalar(middle(right)).addScaledVector(up,middle(up)-.092)
      .addScaledVector(back,middle(back))
    let radius=1.7
    for(const point of points){
      const d=point.clone().sub(centre)
      const top=d.dot(up)
      const h=top>0?top+.231:(.14-top)/.73
      const w=(Math.abs(d.dot(right))+.245)/aspect
      radius=Math.max(radius,d.dot(back)+Math.max(h,w)/tan)
    }
    const position=centre.clone().addScaledVector(back,radius)
    if(position.y<groundHeight(position.x,position.z)+.4)continue
    const parallel=v=>Math.max(0,Math.abs(v.dot(back))-.56)
    // Avoid seeing the blade edge-on, superimposed on the forearm.
    const projected=v=>v.clone().projectOnPlane(back).normalize()
    const overlap=open?Math.max(0,-projected(axis).dot(projected(forearm))-.72):0
    let score=.094*Math.abs(turn)+.46*Math.abs(elevation-.143)+1.89*overlap+
      .98*parallel(axis)+.94*parallel(forearm)+.47*parallel(side)
    for(const [point,clearance,weight] of checks){
      if(best&&score>=best.score)break
      direction.subVectors(point,position)
      ray.far=direction.length()-clearance
      ray.set(position,direction.normalize())
      if(ray.intersectObjects(parts,false).length)score+=weight
    }
    if(!best||score<best.score)best={centre,azimuth,elevation,radius,fov,score}
    if(score<.025)return best
  }
  return best
}

// Inspect the exact simulation frame. The camera can move, but the rig,
// ripples, scatter, particles and scarf remain on the same pose.
export function makePhoto(world,duel,exit,reed,king){
  const camera=world.camera,canvas=$('game'),panel=$('photo')
  const centre=new Vector3(),direction=new Vector3()
  const saved=camera.clone(),points=new Map()
  let azimuth,elevation,radius,target=0,active=false,dirty=false,quality,savedLevel
  const a=()=>points.values().next().value
  const separation=()=>{
    const [p,q]=points.values()
    return Math.max(4,Math.hypot(p.x-q.x,p.y-q.y))
  }
  function render(){
    dirty=false
    if(!active)return
    const r=radius*Math.cos(elevation)
    camera.position.set(r*Math.sin(azimuth),radius*Math.sin(elevation),r*Math.cos(azimuth)).add(centre)
    camera.position.y=Math.max(.23+groundHeight(camera.position.x,camera.position.z),camera.position.y)
    camera.lookAt(centre)
    camera.updateProjectionMatrix()
    world.reset()
    world.draw(0,camera.position.distanceTo(centre),0,duel.p.z*.63+duel.b.z*.37)
  }
  function request(){
    if(!dirty){dirty=true;requestAnimationFrame(render)}
  }
  function focus(index){
    const actor=index===1||index===5?duel.b:duel.p
    target=index
    if(index===2){
      centre.set(0,1.2,-1);azimuth=.85;elevation=.323;radius=31;camera.fov=59
    }else if(index===6){
      const arm=frameSwordArm(reed,king,actor.yaw,camera.aspect)
      centre.copy(arm.centre)
      azimuth=arm.azimuth
      elevation=arm.elevation
      radius=arm.radius
      camera.fov=arm.fov
    }else if(index>=3){
      // Follow the live joint, including a raised arm or a grounded head.
      // Zooming out keeps the same orbit centre for a profile inspection.
      const grip=index===3,eye=index===5
      const joint=grip?reed.hilt.parent:eye?king.eye:reed.root.getObjectByName('Reed • helm')
      joint.getWorldPosition(centre)
      const clash=eye&&duel.clash&&duel.time-duel.clash.time<.24
      // During a catch the raised fist is on the same side as its flash.
      azimuth=actor.yaw+(grip?-1.26:eye?(clash&&!rightLead(duel.clash.name)?-.54:.477):-.823)
      elevation=grip?.168:eye?(clash?-.114:.143):.056
      radius=(grip?.672:eye?2.35:.84)*Math.max(1,1.06/camera.aspect)
      const axis=grip?joint.getWorldDirection(new Vector3()):null
      const view=frameDetail([reed.root,king.root],centre,azimuth,elevation,radius,grip?.093:eye?.158:.19,axis)
      azimuth=view.azimuth
      elevation=view.elevation
      camera.fov=grip?35:eye?44:37
    }else{
      centre.set(actor.x,actor.y+groundHeight(actor.x,actor.z)+(index?(duel.wakeTime<1.35?1.29:1.77):.86),actor.z)
      azimuth=actor.yaw+(index?-.56:-.545)
      elevation=index?-.097:-.038
      radius=index?7.14*Math.max(1,1.14/camera.aspect):3.51*Math.max(1,.86/camera.aspect)
      camera.fov=42
    }
    for(const b of panel.querySelectorAll('[data-focus]'))b.setAttribute('aria-pressed',String(Number(b.dataset.focus)===target))
    request()
  }
  function open(){
    active=true;keepViewClear.value=0
    saved.copy(camera)
    quality=world.stats.quality;savedLevel=world.stats.level
    world.setQuality('high')
    const p=duel.p
    centre.set(p.x,p.y+1+groundHeight(p.x,p.z),p.z)
    radius=camera.position.distanceTo(centre)
    camera.getWorldDirection(direction)
    centre.copy(camera.position).addScaledVector(direction,radius)
    azimuth=Math.atan2(-direction.x,-direction.z)
    elevation=Math.asin(-direction.y)
    target=-1
    panel.hidden=false
    for(const b of panel.querySelectorAll('[data-focus]'))b.setAttribute('aria-pressed','false')
    canvas.classList.add('photo')
    canvas.focus()
    request()
  }
  function close(){
    active=false;points.clear();keepViewClear.value=1
    camera.copy(saved)
    world.setQuality(quality,savedLevel)
    panel.hidden=true;canvas.classList.remove('photo')
  }
  function zoom(delta){radius=clamp(radius*Math.exp(delta),.36,43);request()}
  function rotate(x,y){
    azimuth-=x;elevation=clamp(elevation+y,-1.26,1.49)
    request()
  }
  function pointer(e){
    e.preventDefault()
    if(!points.has(e.pointerId))return
    const p=points.get(e.pointerId)
    const deltax=e.clientX-p.x,deltay=e.clientY-p.y
    const distance=points.size>1?separation():0
    p.x=e.clientX;p.y=e.clientY
    if(distance)zoom(Math.log(distance/separation()))
    else if(e.shiftKey||e.buttons===2){
      const scale=radius*.0012
      centre.x-=Math.cos(azimuth)*deltax*scale
      centre.z+=Math.sin(azimuth)*deltax*scale
      centre.y=clamp(centre.y+deltay*scale,.02,10)
      request()
    }else rotate(deltax*.006,deltay*.006)
  }
  canvas.addEventListener('wheel',e=>{
    if(!active)return
    e.preventDefault()
    zoom(clamp(e.deltaY*.0017,-.37,.37))
  },{passive:false})
  canvas.addEventListener('pointerdown',e=>{
    if(!active)return
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove',e=>{if(active&&a())pointer(e)})
  canvas.addEventListener('lostpointercapture',e=>points.delete(e.pointerId))
  const hide=()=>{panel.hidden=!panel.hidden}
  panel.querySelector('#photoExit').onclick=exit
  panel.querySelector('#photoHide').onclick=()=>{hide();canvas.focus()}
  for(const b of panel.querySelectorAll('[data-focus]'))b.onclick=()=>focus(Number(b.dataset.focus))
  canvas.addEventListener('dblclick',()=>{if(active)hide()})
  function key(e){
    const k=e.code
    if(e.repeat&&!k.startsWith('Arrow'))return
    if(k==='Escape'||k==='KeyV'){exit();return}
    if(k==='KeyH'){hide();return}
    if(/^Digit[1-7]$/.test(k)){focus(Number(k[5])-1);return}
    if(k.startsWith('Arrow')){
      e.preventDefault()
      rotate(k==='ArrowLeft'?-.09:k==='ArrowRight'?.09:0,k==='ArrowUp'?.06:k==='ArrowDown'?-.06:0)
    }
    if(k==='Equal'||k==='Minus')zoom(k==='Minus'?.093:-.093)
  }
  return {open,close,key,request,get active(){return active}}
}
