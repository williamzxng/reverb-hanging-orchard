import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createReed } from 'actors/reed.js'
import { createKing } from 'actors/king.js'
import { CHARGE_SECONDS, KING_SCALE, WAKE_DURATION } from 'actors/duel.js'
import { batchRig } from 'actors/rig-batch.js'
const r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
r.shadowMap.enabled=true
r.shadowMap.type=T.PCFSoftShadowMap
r.toneMapping=T.ACESFilmicToneMapping
r.toneMappingExposure=.89
const room=new RoomEnvironment()
const env=new T.PMREMGenerator(r).fromScene(room,.04).texture
const views={}
const V=T.Vector3
for(const [key,actor] of [['reed',createReed()],['king',createKing()],['reedA',createReed({unarmed:true})],['kingA',createKing()]]){
  const studio=key.endsWith('A')
  const name=studio?key.slice(0,-1):key
  const scene=new T.Scene(),king=name==='king'
  scene.environment=env
  scene.environmentIntensity=.54
  scene.background=new T.Color(0xc9bfbb)
  const floor=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.24}))
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true
  scene.add(floor)
  const sun=new T.DirectionalLight(0xfff1e3,2.28)
  sun.position.set(-3,6,4)
  sun.castShadow=true
  sun.shadow.mapSize.setScalar(2048)
  const s=king?3.3:1.9
  Object.assign(sun.shadow.camera,{left:-s,right:s,top:s,bottom:-s,near:.2,far:15})
  sun.shadow.normalBias=.0028
  sun.shadow.bias=-.00012
  const edge=new T.DirectionalLight(0xfff8ed,2.57)
  edge.position.set(2,2,-2.1)
  scene.add(actor.root,sun,edge,new T.HemisphereLight(0xfff8f3,0xddcec8,1.39))
  batchRig(scene,actor,(_parts,full)=>[full,full])
  for(let i=0;i<=46;i++)actor.update(i?1/60:0,{time:i/60,t:i/60,action:studio?'studio':'idle',wakeTime:WAKE_DURATION+1,windX:studio?0:.26,windZ:studio?0:-.34})
  actor.root.updateMatrixWorld(true)
  const center=new V(0,king?1.434:.907,0)
  for(const [dir,angle] of [['front',0],['right',-90],['rear',180],['left',90],['turn',-37]]){
    const stance=studio||king?center:new V(-.116,.921,0)
    views[key+'-'+dir]=[scene,angle,stance,king?3.31:studio?2.03:2.13,king?1.55:studio?1:1.17,.025]
  }
  if(studio)continue
  if(!king){
    const hand=actor.hilt.parent.getWorldPosition(new V())
    views.grip=[scene,-54,hand,.46,1.32,.17]
    views.palm=[scene,20,hand,.39,1.2,-.13]
    views.helm=[scene,-48,new V(0,1.59,.07),.56,1.2,.07]
    views.belt=[scene,-21,new V(0,.94,.02),.82,1.12,.08]
    const guard=createReed()
    for(let i=0;i<30;i++){
      guard.update(1/60,{action:'guard',time:i/60,t:i/60,threat:'slam',windX:-1.6,windZ:-.5})
    }
    const cutaway=litCopy(scene)
    cutaway.add(guard.root)
    batchRig(cutaway,guard,(_parts,full)=>[full,full])
    const mid=guard.hilt.parent.getWorldPosition(new V())
    views.guard=[cutaway,19,mid,.555,1.32,-.19]
    views['reed-guard']=[cutaway,-33,new V(0,.96,.12),2.45,1.1,.03]
    const held=createReed(),charge=litCopy(scene)
    charge.add(held.root)
    for(let i=0;i<=68;i++){
      held.update(1/60,{action:'charge',time:i/60,t:i/60,duration:Infinity,charge:Math.min(1,i/60/CHARGE_SECONDS),windX:-1.6,windZ:-.5})
    }
    batchRig(charge,held,(_parts,full)=>[full,full])
    views['reed-charge']=[charge,36,new V(0,.9,.03),2.11,1.22,.03]
  }else{
    views.shell=[scene,26,new V(0,2.12,.07),1.99,1.58,.14]
  }
}
function litCopy(base){
  const scene=new T.Scene()
  scene.environment=base.environment
  scene.environmentIntensity=base.environmentIntensity
  scene.background=base.background
  for(const obj of base.children)if(obj.isLight||obj.material?.isShadowMaterial)scene.add(obj.clone())
  return scene
}
// The concept pairs the two designs at a different size ratio. No fit
// per actor on this plate. Both share a floor, lens and game world scale.
const lineup=litCopy(views['king-front'][0])
for(const [actor,x,yaw,size] of [[createReed(),-2.18,1.04,1],[createKing(),1.31,-.746,KING_SCALE]]){
  actor.root.position.x=x
  actor.root.rotation.y=yaw
  actor.root.scale.setScalar(size)
  lineup.add(actor.root)
  for(let i=0;i<95;i++)actor.update(1/60,{time:i/60,t:i/60,wakeTime:WAKE_DURATION+1,action:'idle',windX:-1.6,windZ:-.46})
  batchRig(lineup,actor,(_parts,full)=>[full,full])
}
views.lineup=[lineup,0,new V(0,1.857,0),4.34,16/9,.018]
export {r as renderer,litCopy,views}
window.views=views
window.renderModel=(name,format)=>{
  const [scene,degrees,mid,h,aspect,pitch]=views[name]
  const a=degrees*Math.PI/180
  r.setSize(Math.round(aspect*1200),1200)
  const cam=new T.OrthographicCamera(-h*aspect/2,h*aspect/2,h/2,-h/2,.1,40)
  cam.position.set(8*Math.sin(a),8*pitch,8*Math.cos(a)).add(mid)
  cam.lookAt(mid)
  cam.userData.detail=3
  r.render(scene,cam)
  return r.domElement.toDataURL('image/'+format,.954)
}
