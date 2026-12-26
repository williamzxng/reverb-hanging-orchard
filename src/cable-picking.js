import {Vector3} from 'three'
import {groundHeight} from './grade.js'

// The cable batch moves in the vertex shader. A photo-mode raycast against
// its rest pose can incorrectly frame a hose instead of a hand. Evaluate the
// same offsets lazily, only once per inspected pose, never on a game tick.
export function cablePicking(mesh,u){
  const {position,slack,mooring}=mesh.geometry.attributes
  const root=new Vector3(),normal=new Vector3(),world=new Vector3()
  let posed,dirty=true
  function snapshot(point){
    const m=mesh.matrixWorld.elements
    normal.set(m[1],m[5],m[9])
    const t=u.moment.value,v=u.loose.value
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i)
      const mount=mooring.getW(i)
      if(Math.abs(mount)>.5){
        root.fromBufferAttribute(mooring,i)
        point.sub(root).add(root.applyMatrix4((mount>0?u.leftPlate:u.rightPlate).value))
      }
      const end=slack.getX(i),phase=slack.getY(i),span=end*slack.getZ(i)
      const breathe=Math.sin(t*3.1+phase-end*2.7),damping=.85+.15*Math.cos(phase)
      const x=(v.x+.049*breathe)*damping
      const z=(v.z+.042*Math.cos(t*3.65+phase-end*1.95)+u.coil.value*position.getX(i))*damping
      const down=1/Math.sqrt(1+x*x+z*z)
      point.x+=span*x*down
      point.z+=span*z*down
      point.y+=span*(1-down+v.y+.015*breathe)
      world.copy(point).applyMatrix4(mesh.matrixWorld)
      const gap=.01+u.onDeck.value*groundHeight(world.x,world.z)-world.y
      if(gap>0)point.addScaledVector(normal,gap/normal.lengthSq())
      point.toArray(posed,3*i)
    }
    dirty=false
  }
  mesh.getVertexPosition=(i,out)=>{
    posed??=new Float32Array(3*position.count)
    if(dirty)snapshot(out)
    return out.fromArray(posed,3*i)
  }
  mesh.userData.posedPicking=true
  return ()=>{dirty=true}
}
