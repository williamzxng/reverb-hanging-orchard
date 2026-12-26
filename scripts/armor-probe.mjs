// Independent of the game's point samples. Intersect all 28 curve
// segments with the solid triangles, then measure the nearest edge.
import {Triangle,Ray,Vector3,Box3} from 'three'

export function armorProbe(r,k,pixel=()=>[0,0]){
  const v3=a=>a.toArray().map(n=>+n.toFixed(3)),milli=x=>Math.round(x*1000)
  const elements=[]
  k.root.traverse(obj=>{
    if(!obj.isMesh||obj.userData.deformed||obj.material.transparent||obj.material.isShaderMaterial)return
    const g=obj.geometry,items=Array.from({length:g.attributes.position.count},()=>new Vector3())
    elements.push([obj,items,new Box3()])
  })
  function refresh(){
    k.root.updateMatrixWorld(true)
    for(const [obj,items,mb] of elements){
      mb.makeEmpty()
      const pos=obj.geometry.attributes.position
      for(let i=0;i<items.length;i++)mb.expandByPoint(items[i].fromBufferAttribute(pos,i).applyMatrix4(obj.matrixWorld))
    }
  }
  const sq=(a,b)=>a.distanceToSquared(b)
  function nearest(pts){
    const query=pts.map((p,j)=>{
      const q=pts[j+1]||p
      const ray=new Ray(p,q.clone().sub(p).normalize())
      return {p,q,ray,span:sq(p,q),bounds:new Box3().setFromPoints([p,q]),j}
    })
    const tri=new Triangle(),temp=new Vector3(),rayPoint=new Vector3(),segPoint=new Vector3()
    const onbody=new Vector3(),onblade=new Vector3()
    let best=Infinity,mesh='',which=-1
    function test(z,j,x,y,name){
      if(z<best){
        best=z;mesh=name;which=j;onbody.copy(x);onblade.copy(y)
      }
    }
    function dist2(minx,miny,minz,maxx,maxy,maxz,box){
      return Math.max(0,minx-box.max.x,box.min.x-maxx)**2+
             Math.max(0,miny-box.max.y,box.min.y-maxy)**2+
             Math.max(0,minz-box.max.z,box.min.z-maxz)**2
    }
    const mid=pts[Math.floor(pts.length/2)]
    const meshes=elements.slice().sort((a,b)=>a[2].distanceToPoint(mid)-b[2].distanceToPoint(mid))
    for(const [obj,arr,mb] of meshes){
      const g=obj.geometry,n=g.index?.array,name=obj.parent.name
      const candidates=query.filter(v=>dist2(mb.min.x,mb.min.y,mb.min.z,mb.max.x,mb.max.y,mb.max.z,v.bounds)<=best)
      if(!candidates.length)continue
      candidates.sort((a,b)=>mb.distanceToPoint(a.p)-mb.distanceToPoint(b.p))
      for(let i=0;i<(n?n.length:arr.length)&&best>0;i+=3){
        tri.a.copy(arr[n?n[i]:i]);tri.b.copy(arr[n?n[i+1]:i+1]);tri.c.copy(arr[n?n[i+2]:i+2])
        const minx=Math.min(tri.a.x,tri.b.x,tri.c.x),maxx=Math.max(tri.a.x,tri.b.x,tri.c.x)
        const miny=Math.min(tri.a.y,tri.b.y,tri.c.y),maxy=Math.max(tri.a.y,tri.b.y,tri.c.y)
        const minz=Math.min(tri.a.z,tri.b.z,tri.c.z),maxz=Math.max(tri.a.z,tri.b.z,tri.c.z)
        for(const {p,q,ray,span,bounds,j} of candidates){
          if(dist2(minx,miny,minz,maxx,maxy,maxz,bounds)>best)continue
          tri.closestPointToPoint(p,temp)
          test(sq(temp,p),j,temp,p,name)
          if(!span)continue
          tri.closestPointToPoint(q,temp)
          test(sq(temp,q),j+1,temp,q,name)
          if(ray.intersectTriangle(tri.a,tri.b,tri.c,false,temp)&&sq(temp,p)<=span){
            test(0,j,temp,temp,name)
            break
          }
          for(const [u,v] of [[tri.a,tri.b],[tri.b,tri.c],[tri.c,tri.a]]){
            const z=ray.distanceSqToSegment(u,v,rayPoint,segPoint)
            if(z<best&&sq(rayPoint,p)<=span)test(Math.max(0,z),j,segPoint,rayPoint,name)
          }
        }
      }
      if(best===0)break
    }
    const delta=onbody.clone().sub(onblade).applyQuaternion(r.root.quaternion.clone().invert())
    const [mx,my]=pixel(onbody),[x,y]=pixel(onblade)
    return {dist:milli(Math.sqrt(best)),mesh,which,delta:v3(delta),onbody:[mx,my],onblade:[x,y],px:Math.round(Math.hypot(mx-x,my-y))}
  }
  return {refresh,nearest}
}
