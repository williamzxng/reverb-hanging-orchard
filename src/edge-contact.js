import {Box3, MathUtils, Matrix4, Quaternion, Triangle, Vector3} from 'three'

// The same profile drives the bevels, marker and surface query.
export const contactFraction=.49
export const edgeY = t=>.118*t*t
export const edgeZ = t=>.113+.998*t
const vec=()=>new Vector3()
export function edgeAt(reed,t,out){
  return reed.hilt.parent.localToWorld(out.set(0,edgeY(t),edgeZ(t)))
}

// Rigid components move but their local triangles don't. The King's meshes
// are built in small spatially coherent runs. Cull blocks with cheap bounds
// before testing the handful of triangles within reach. This only runs on
// successful hits, never on a draw, a miss or an ordinary animation frame.
function geometryBlocks(mesh){
  const g=mesh.geometry,index=g.index?.array,position=g.attributes.position
  const count=index?.length??position.count,blocks=[],p=vec(),box=new Box3()
  const vertex=(v,i)=>v.fromBufferAttribute(position,index?index[i]:i)
  for(let start=0;start<count;start+=144){
    const end=Math.min(start+144,count),bounds=new Box3()
    for(let i=start;i<end;i++)bounds.expandByPoint(vertex(p,i))
    blocks.push({bounds,start,end})
    box.union(bounds)
  }
  return {mesh,vertex,box,blocks}
}

export function contactOnHull(reed,king){
  const parts=[]
  king.root.traverse(m=>{
    if(m.isMesh&&!m.userData.deformed&&!m.material.transparent&&!m.material.isShaderMaterial&&m.geometry.attributes.position)
      parts.push(geometryBlocks(m))
  })
  const inv=new Matrix4(),bounds=new Box3(),triangle=new Triangle()
  const profile=Array.from({length:29},(_,i)=>{
    const t=1-i/28
    return {rest:new Vector3(0,edgeY(t),edgeZ(t)),world:vec(),local:vec()}
  })
  const point=vec(),anchor=vec(),chest=reed.root.getObjectByName('Reed • spine')
  const outer=profile.slice(0,20)
  return (out,witness,bind=false)=>{
    const samples=bind?profile:outer
    const hand=reed.hilt.parent
    hand.updateWorldMatrix(true,false)
    king.root.updateWorldMatrix(true,true)
    for(const s of samples)s.world.copy(s.rest).applyMatrix4(hand.matrixWorld)
    chest.getWorldPosition(anchor)
    // Near the tip a slightly farther face can be much easier to reach.
    // Penalize material outside the natural arm-and-blade arc, keeping
    // the full-resolution triangle as the witness for both effects and IK.
    const extent=anchor.distanceTo(samples[0].world)+.016
    let best=Infinity
    for(const {mesh,vertex,box,blocks} of parts){
      const matrix=mesh.matrixWorld
      inv.copy(matrix).invert()
      bounds.makeEmpty()
      for(const s of samples)bounds.expandByPoint(s.local.copy(s.world).applyMatrix4(inv))
      const scale=inv.getMaxScaleOnAxis()
      // A conservative bound also covers the telescoping forearms.
      const margin=Math.min(.41,best)*scale
      bounds.expandByScalar(margin)
      if(!bounds.intersectsBox(box))continue
      for(const {bounds:chunk,start,end} of blocks){
        if(!bounds.intersectsBox(chunk))continue
        for(const {world,local} of samples){
          if(chunk.distanceToPoint(local)>Math.min(.41,best)*scale)continue
          for(let i=start;i<end;i+=3){
            vertex(triangle.a,i)
            vertex(triangle.b,i+1)
            vertex(triangle.c,i+2)
            triangle.closestPointToPoint(local,point).applyMatrix4(matrix)
            const d=point.distanceTo(world)
            if(d<.41&&d<best){
              const range=point.distanceTo(anchor)
              const score=d+2.65*Math.max(0,range-extent)
              if(score>=best)continue
              best=score
              out.copy(point)
              witness?.copy(world)
              if(best<.002)return out
            }
          }
        }
      }
    }
    // At the extreme end of the gameplay allowance keep the flash on
    // the moving tip rather than snapping across empty space to the body.
    if(Number.isFinite(best))return out
    witness?.copy(samples[0].world)
    return out.copy(samples[0].world)
  }
}

// A contact correction is a change to the pose, never to the combat
// result. Turn both hands around the line through both shoulder joints,
// then turn the whole assembly about the base of the spine. This preserves
// each link length, both palms on the handle, and the planted feet.
export function fitStrike(reed,king){
  const locate=contactOnHull(reed,king)
  const point=vec(),edge=vec()
  const bone=name=>reed.root.getObjectByName('Reed • '+name)
  const chest=bone('spine'),rig=chest.parent
  const poses=[chest,...['R','L'].flatMap(side=>
    ['upper arm','forearm','hand'].map(part=>bone(side+' '+part)))].map(node=>({
      node,p:vec(),q:new Quaternion()
    }))
  const right=poses[1].node,left=poses[4].node,hand=poses[3].node
  const target=vec(),radial=vec(),axis=vec(),carry=vec(),slope=vec(),pivot=vec(),offset=vec()
  const turn=new Quaternion(),flex=new Quaternion(),blend=new Quaternion(),bend=new Quaternion()
  let strength=0,altered=false,hit=-1,actor,limited=false
  function restore(){
    if(!altered)return
    for(const {node,p,q} of poses){
      node.position.copy(p)
      node.quaternion.copy(q)
    }
    altered=false
  }
  function fit(){
    locate(point,edge)
    const gap=edge.distanceTo(point)
    if(gap<=.002||gap>=.41)return 0
    const origin=chest.position
    rig.worldToLocal(edge)
    rig.worldToLocal(target.copy(point)).sub(origin)
    const span=target.length()
    // Use the spare length of the curved edge before asking either arm
    // to extend. Project on the actual bevel rather than its tangent.
    let u=MathUtils.clamp((edge.sub(hand.position).applyQuaternion(blend.copy(hand.quaternion).invert()).z-edgeZ(0))/.998,0,1)
    const at=u=>radial.set(0,edgeY(u),edgeZ(u)).applyQuaternion(hand.quaternion).add(hand.position).sub(origin)
    for(let n=0;n<3;n++){
      const dist=at(u).length()
      slope.set(0,.236*u,.998).applyQuaternion(hand.quaternion)
      const gain=slope.dot(radial)/dist
      if(Math.abs(gain)<.2)break
      const next=MathUtils.clamp(u+MathUtils.clamp((span-dist)/gain,-.12,.12),.21,1)
      if(Math.abs(u-next)<.0001)break
      u=next
    }
    at(u)
    pivot.lerpVectors(right.position,left.position,.5)
    axis.subVectors(left.position,right.position).normalize()
    offset.subVectors(pivot,origin)
    // In the shoulder plane the endpoint radius is a cosine. Take the
    // nearer of the two solutions to avoid switching elbows at extension.
    const dist=radial.length()
    const rest=span-MathUtils.clamp((span-dist)*.32,-.019,.019)
    const arm=edge.subVectors(radial,offset)
    const a=offset.dot(arm)-offset.dot(axis)*arm.dot(axis)
    const b=offset.dot(slope.crossVectors(axis,arm))
    const peak=Math.atan2(b,a)
    const angle=Math.acos(MathUtils.clamp((a+(rest*rest-dist*dist)*.5)/Math.max(.0001,Math.hypot(a,b)),-1,1))
    flex.setFromAxisAngle(axis,MathUtils.clamp(peak-(peak<0?-angle:angle),-.168,.168))
    radial.copy(arm).applyQuaternion(flex).add(offset)
    const dz=span-radial.length()
    carry.copy(target).multiplyScalar(MathUtils.clamp(dz,-.065,.158)/span)
    turn.setFromUnitVectors(radial.normalize(),target.normalize())
    const yaw=turn.angleTo(blend.identity())
    limited=yaw>.335||dz<-.065||dz>.158
    if(yaw>.335)turn.slerp(blend,1-.335/yaw)
    return MathUtils.smoothstep(gap,.002,.007)
  }
  function apply({p,b,time}){
    if(p!==actor||time<hit){actor=p;strength=0;hit=-1}
    const age=b.hitAge
    if(age>=.11)return
    const fresh=b.hitPower&&time-age>hit+.0001
    if(fresh){
      hit=time-age
      strength=fit()
    }
    if(!strength)return
    const weight=strength*(1-MathUtils.smoothstep(age,.006,.11))
    bend.identity().slerp(flex,weight)
    blend.identity().slerp(turn,weight)
    offset.copy(chest.position)
    pivot.lerpVectors(right.position,left.position,.5)
    for(const {node,p,q} of poses){
      p.copy(node.position)
      q.copy(node.quaternion)
      if(node!==chest){
        node.position.sub(pivot).applyQuaternion(bend).add(pivot)
        node.quaternion.premultiply(bend)
      }
      node.position.sub(offset).applyQuaternion(blend).add(offset).addScaledVector(carry,weight)
      node.quaternion.premultiply(blend)
    }
    // At a tight bind the nearer end of the blade can reach a different
    // face first. Sample that final pose once, then hold the witness
    // through the stop so the glint never floats in front of the edge.
    if(fresh&&limited)locate(point,edge,true)
    altered=true
  }
  return {restore,apply,point}
}
