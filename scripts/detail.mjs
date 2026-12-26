// Build index-only LODs once. Rigid mesh parts stay independent, which
// prevents welding travelling pistons to the outside of a cylinder.
import {writeFileSync} from 'node:fs'
import {MeshoptSimplifier as simplify} from 'meshoptimizer/simplifier'
import {createReed} from '../src/reed.js'
import {createKing} from '../src/king.js'
import {jointGroups} from '../src/rig-batch.js'

await simplify.ready
const output=[]
function add(values){output.push(Buffer.from(Uint16Array.from(values).buffer))}
function reduce(geometry,ratio,error){
  const {position,normal,color}=geometry.attributes
  const src=Uint32Array.from(geometry.index.array)
  if(src.length<147)return src
  const attributes=new Float32Array(position.count*6)
  for(let i=0;i<position.count;i++){
    for(let k=0;k<3;k++){
      attributes[6*i+k]=normal.array[i*3+k]
      attributes[6*i+k+3]=color.array[i*3+k]
    }
  }
  return simplify.simplifyWithAttributes(src,position.array,3,attributes,6,
    [.013,.013,.013,.024,.024,.024],null,
    Math.max(36,3*Math.round(src.length/3*ratio)),error,['Permissive','Prune','ErrorAbsolute'])[0]
}

for(const rig of [createReed(),createKing()]){
  let original=0,mid=0,low=0
  for(const [,parts] of jointGroups(rig)){
    if(parts.length<2)continue
    for(const {geometry:g,name,parent} of parts){
      if(g.attributes.position.count>=65536)throw Error('Joint too large')
      // Protect the armour ridges, helmet crest, long hems and the thumbs.
      // High-valence round trim and the underside can afford a steeper cut.
      const hero=/Carapace|Gimbal|lower ram/.test(parent.name)||/helm|porcelain|foot/.test(name)
      // Keep the thin porcelain crown seated against the separate brass
      // ridge. Decimating the two independently opens a gap in profile.
      const crown=name==='Reed • helm • porcelain'
      const a=crown?g.index.array:reduce(g,hero?.61:.413,hero?.008:.013)
      const b=crown?g.index.array:reduce(g,hero?.358:.19,hero?.014:.029)
      original+=g.index.count/3;mid+=a.length/3;low+=b.length/3
      add([g.attributes.position.count,g.index.count/3,a.length/3,b.length/3])
      add(a);add(b)
    }
  }
  console.log(rig.root.name,{original,mid,low})
}
writeFileSync(new URL('../public/rig-lod.bin',import.meta.url),Buffer.concat(output))
