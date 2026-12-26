import * as T from 'three'

// Pressure vents from the two torn stacks. Each puff is born at the actual
// interpolated rim position, then drifts in world space after the King moves.
const outlets=[
  new T.Vector3(-.52,.819,-.415),new T.Vector3(-.104,.733,-.249)
]

function vapor(){
  const n=64, data=new Uint8Array(n*n)
  let seed=7462
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  for(const rows of [4,8,16,32]){
    const field=Float32Array.from({length:rows*rows},noise)
    for(let i=0;i<n*n;i++){
      const x=(i%n)*rows/n,y=Math.floor(i/n)*rows/n
      const a=x|0,b=y|0,r=(a+1)%rows,t=(b+1)%rows
      const u=x-a,v=y-b
      const value=(1-v)*((1-u)*field[b*rows+a]+u*field[b*rows+r])+
        v*((1-u)*field[t*rows+a]+u*field[t*rows+r])
      data[i]=Math.min(255,data[i]+value*116/Math.sqrt(rows/4))
    }
  }
  const map=new T.DataTexture(data,n,n,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

export function exhaust(shell){
  const count=40
  const geometry=new T.InstancedBufferGeometry()
  const plane=new T.PlaneGeometry()
  geometry.index=plane.index
  geometry.setAttribute('position',plane.attributes.position)
  const puffs=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
  const opacity=new T.InstancedBufferAttribute(new Float32Array(count*3),3)
  puffs.setUsage(T.DynamicDrawUsage)
  opacity.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('puff',puffs)
  geometry.setAttribute('density',opacity)
  geometry.instanceCount=0
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{mistMap:{value:vapor()}},
    vertexShader:`
      attribute vec4 puff;
      attribute vec3 density;
      varying vec2 coord;
      varying vec3 mist;
      void main(){
        float c=cos(density.y),s=sin(density.y);
        coord=mat2(c,s,-s,c)*position.xy;
        mist=density;
        vec4 center=viewMatrix*vec4(puff.xyz,1.);
        center.xy+=position.xy*puff.w;
        gl_Position=projectionMatrix*center;
      }
    `,
    fragmentShader:`
      varying vec2 coord;
      varying vec3 mist;
      uniform sampler2D mistMap;
      void main(){
        float grain=texture2D(mistMap,coord*.81+mist.z).r;
        float veil=1.-smoothstep(.065,.5,length(coord)+.11*(grain-.5));
        float alpha=mist.x*veil*smoothstep(.19,.76,grain);
        gl_FragColor=vec4(mix(vec3(.24,.238,.22),vec3(.74,.78,.77),grain),alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Mist • pressure vents'
  mesh.frustumCulled=false
  shell.add(mesh)
  const pool=Array.from({length:count},()=>({p:new T.Vector3(),age:1}))
  const start=outlets.map(p=>p.clone()),end=outlets.map(p=>p.clone())
  const interval=1/46
  let timer=0,index=0
  return (dt,s,reset,pressure)=>{
    if(dt<=0&&!reset)return
    shell.updateWorldMatrix(true,false)
    for(let i=0;i<2;i++)end[i].copy(outlets[i]).applyMatrix4(shell.matrixWorld)
    if(reset){
      for(const a of pool)a.age=1
      timer=index=0
      for(let i=0;i<2;i++)start[i].copy(end[i])
    }
    timer+=dt
    while(timer>=interval){
      timer-=interval
      const d=index%2
      const a=pool[index++%count]
      a.p.lerpVectors(start[d],end[d],1-timer/dt)
      a.age=timer-dt
      a.strength=Math.max(0,Math.min(1,pressure))*(d?.77:1)
      a.spin=index*2.418
    }
    for(let i=0;i<2;i++)start[i].copy(end[i])
    let live=0
    for(const a of pool){
      const {strength,spin}=a
      if(a.age>=.77||strength<=0)continue
      const delta=Math.min(dt,dt+a.age)
      a.age+=dt
      const phase=a.age/.77
      if(phase>1)continue
      const flow=.13+.52*phase
      a.p.x+=delta*((s.windX||0)*flow+.17*Math.cos(spin))
      a.p.z+=delta*((s.windZ||0)*flow+.21*Math.sin(spin))
      a.p.y+=delta*(.68+.86*strength)*Math.exp(-.88*a.age)
      const alpha=.41*strength*Math.min(1,phase*10)*(1-phase)**1.25
      puffs.setXYZW(live,a.p.x,a.p.y,a.p.z,.21+phase*(.84+.47*strength))
      opacity.setXYZ(live,alpha,spin+.84*phase,spin*.16)
      live++
    }
    geometry.instanceCount=live
    puffs.needsUpdate=opacity.needsUpdate=true
  }
}
