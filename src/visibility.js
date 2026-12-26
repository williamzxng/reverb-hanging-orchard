import * as T from 'three'

// A long station needs finer culling than a single sphere per material.
// Partition triangles once using their centroids. Test the full bounds of
// every tile, including the tips of swaying leaves. The original index stays
// available to the sun and water even if the camera cannot see the caster.
export function partition(g,source,size,padding,ordered=false){
  const cells=new Map()
  const p=g.attributes.position.array,src=source.array
  // Meadow vertices carry their root and maximum displacement. A
  // silvergrass plume can travel farther than the old fixed sway margin.
  const root=g.attributes.crown?.array
  const bend=g.attributes.sprig?.array||g.attributes.uv?.array
  const channel=g.attributes.sprig?0:1
  const map=ordered?new Uint16Array(src.length/3):null
  for(let i=0;i<src.length;i+=3){
    const a=src[i]*3,b=src[i+1]*3,c=src[i+2]*3
    const x=Math.floor((p[a]+p[b]+p[c])/(3*size))
    const z=Math.floor((p[a+2]+p[b+2]+p[c+2])/(3*size))
    const y=Math.floor((p[a+1]+p[b+1]+p[c+1])/(4.5*size))
    const key=x+z*1024+y*1048576
    let cell=cells.get(key)
    if(cell===undefined){
      cell={id:cells.size,bounds:new T.Box3(),indices:[]}
      cells.set(key,cell)
    }
    const lo=cell.bounds.min,hi=cell.bounds.max
    const reach=root?Math.max(bend[src[i]*2+channel],bend[src[i+1]*2+channel],bend[src[i+2]*2+channel]):0
    lo.x=Math.min(lo.x,Math.min(p[a],p[b],p[c])-reach)
    lo.y=Math.min(lo.y,p[a+1],p[b+1],p[c+1])
    if(root)lo.y=Math.min(lo.y,root[a+1],root[b+1],root[c+1])
    lo.z=Math.min(lo.z,Math.min(p[a+2],p[b+2],p[c+2])-reach)
    hi.x=Math.max(hi.x,Math.max(p[a],p[b],p[c])+reach)
    hi.y=Math.max(hi.y,p[a+1],p[b+1],p[c+1])
    hi.z=Math.max(hi.z,Math.max(p[a+2],p[b+2],p[c+2])+reach)
    if(ordered)map[i/3]=cell.id
    else cell.indices.push(src[i],src[i+1],src[i+2])
  }
  const tiles=Array.from(cells.values())
  for(const cell of tiles){
    cell.bounds.expandByScalar(padding)
    cell.indices=new src.constructor(cell.indices)
  }
  // Keep a separate GPU index buffer for each view. Re-uploading the
  // water's index for the main pass in the same frame stalls some drivers.
  const views=[]
  return function collect(frustum,slot=0){
    const state=views[slot]??={
      index:new T.BufferAttribute(new src.constructor(src.length),1).setUsage(T.DynamicDrawUsage),
      visible:new Uint8Array(tiles.length).fill(2)
    }
    const {index,visible}=state
    let changed=false
    for(const tile of tiles){
      const seen=Number(frustum.intersectsBox(tile.bounds))
      if(seen!==visible[tile.id]){visible[tile.id]=seen;changed=true}
    }
    if(changed){
      let n=0
      if(ordered){
        // Preserve the original layering of overlapping translucent leaves.
        const out=index.array
        for(let j=0;j<map.length;j++){
          if(!visible[map[j]])continue
          out[n++]=src[3*j];out[n++]=src[3*j+1];out[n++]=src[3*j+2]
        }
      }else for(const tile of tiles){
          if(!visible[tile.id])continue
          index.array.set(tile.indices,n)
          n+=tile.indices.length
        }
      index.count=n
      index.clearUpdateRanges()
      if(n)index.addUpdateRange(0,n)
      index.needsUpdate=true
    }
    return index
  }
}

export function limitSubmissions(world,orchard,basin){
  const planes=new T.Frustum(),view=new T.Matrix4(),camera=world.camera
  world.scene.onBeforeRender=(_r,_s,eye)=>{
    if(eye===camera||eye.userData.water)planes.setFromProjectionMatrix(view.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse))
  }
  for(const group of [orchard.root,basin.root])for(const mesh of group.children){
    const g=mesh.geometry
    if(!g?.index||g.index.count<3000||g.isInstancedBufferGeometry)continue
    const far=group===basin.root
    const extent=far?10:3.45
    const cached=new Map(),margin=far?.3:g.attributes.sprig&&!g.attributes.crown?.83:.03
    const prepare=index=>cached.set(index,partition(g,index,extent,margin,mesh.material.transparent))
    prepare(g.index)
    if(mesh.userData.lean)prepare(mesh.userData.lean)
    let original
    mesh.onBeforeRender=(_r,_s,eye)=>{
      if(eye!==camera&&!eye.userData.water)return
      original=g.index
      g.index=cached.get(original)(planes,eye===camera?0:1)
    }
    mesh.onAfterRender=(_r,_s,eye)=>{
      if(eye===camera||eye.userData.water)g.index=original
    }
  }
}
