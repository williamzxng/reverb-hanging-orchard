import { Vector3, Quaternion, Euler } from 'three'
import { edgeY, edgeZ } from './edge-contact.js'

const clamp=x=>Math.max(0,Math.min(1,x))
const v=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const scabbardAxis=v(.079,-.433,-.574).normalize()
const length=edgeZ(1)-edgeZ(0), curve=edgeY(1)

// Guide the hilt, supporting palm, and swivel at the sash with the same
// moving frame. The rig's wrist limits still get the final say. Project the
// exposed length again after the solve so the tip meets the actual throat.
export function drawGuide({belt,waist,arms,tip,edge}){
  const mouth=belt.mount.position.clone()
  const q=new Quaternion(),axis=v(),target=v(),dock=v(),frame=new Euler(0,0,0,'YXZ')
  const direction=new Quaternion(),world=v()
  const handle=arms[0][2]
  function guide(pose,releasing){
    const {x:weight,y:seated}=pose.dock
    if(!weight)return
    q.setFromEuler(frame.set(...pose.waist.toArray(),'YXZ'))
    dock.copy(mouth).applyQuaternion(q).add(waist.position)
    // Slide the case back a palm width as the arm extends. Once tucked
    // against the belt the grip points diagonally forward, clear of the ribs.
    dock.x+=.046+.03*(1-seated)
    dock.z+=.084*seated-.014*(1-seated)
    dock.y+=.025*seated
    direction.setFromEuler(frame.set(.223+.054*(1-seated),
      2.01+.734*seated,.87+.343*seated))
    axis.set(0,0,1).applyQuaternion(direction)
    pose.grip.slerp(direction,weight)
    // On release the sash swivels away as the leading shoulder
    // advances. Let the wrist leave earlier on its upward arc.
    const reach=releasing?.58:.869
    target.copy(dock).addScaledVector(axis,-.127-reach*(1-seated))
    pose.right.lerp(target,weight)
    target.copy(dock).addScaledVector(axis,.056)
    pose.left.lerp(target,weight)
  }
  function settle({x:weight,y:seated}){
    const mount=belt.mount
    mount.position.copy(mouth)
    if(!edge)return
    if(!weight){
      edge.scale.setScalar(1)
      edge.rotation.x=0
      tip.position.set(0,curve,edgeZ(1))
      return
    }
    axis.set(0,0,1).applyQuaternion(handle.quaternion)
    q.copy(waist.quaternion).invert()
    const along=Math.max(.124,Math.min(edgeZ(1),
      world.copy(dock).sub(handle.position).dot(axis)))
    // Carry the case from its natural hanging angle to the draw axis,
    // pivoting at the belt before the two hands meet.
    target.copy(axis).applyQuaternion(q)
    direction.setFromUnitVectors(scabbardAxis,target)
    mount.quaternion.slerp(direction,clamp(1.36*weight))
    world.copy(handle.position).addScaledVector(axis,along)
    target.copy(world).sub(waist.position).applyQuaternion(q)
    mount.position.lerp(target,weight*weight)
    // Only the exposed section is drawn. Keep the marker at the last
    // visible bevel for trails and reflections, including on a cancel.
    const draw=clamp((along-edgeZ(0)) / length)
    const shown=1-weight*(1-draw)
    const scale=Math.max(.001,shown)
    const y=curve*scale*scale
    const z=Math.sqrt(length*length*scale*scale-y*y*weight*weight)
    edge.scale.set(Math.max(.001,1-seated*weight),scale*scale,z/length)
    edge.rotation.x=Math.atan2(y,z)*weight
    tip.position.set(0,y,z).applyQuaternion(edge.quaternion).add(edge.position)
  }
  return {guide,settle}
}
