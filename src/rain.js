import * as T from 'three'
import {groundGLSL} from './grade.js'

// Every seed has a fixed impact point and a short falling arc. A single
// world-space wind vector also drives the hanging plants, cloth and grasses.
// No streak is attached to the camera, so the storm has depth when circling.
export function createRain(scene,air,opticLamp){
  const uniforms={...air.uniforms,opticLamp,heightPx:{value:1000}}
  const count=21600
  let seed=4341131
  const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296
  const seeds=new Float32Array(count*4)
  for(let i=0;i<count;i++){
    let x=(rand()-.5)*(i%3===0?15:34)
    if(i%17===0)x=(rand()>.5?1:-1)*(7.52+rand()*.24)
    seeds.set([x,(rand()-.5)*48,rand(),rand()],i*4)
  }
  const origin=new T.InstancedBufferAttribute(seeds,4)
  // Most drops miss the paving. Cull them from the ripple pass once.
  const onDeck=[]
  const limits=[8200,11200,16600,count],ripples=[]
  for(let i=0;i<count;i++){
    const j=4*i
    if(Math.abs(seeds[j])<5.26&&Math.abs(seeds[j+1])<=16&&seeds[j+3]>=.51)
      onDeck.push(...seeds.subarray(j,j+4))
    if(limits.includes(i+1))ripples.push(onDeck.length/4)
  }
  const common=`
    ${groundGLSL}
    uniform float age,rain,heightPx,lightning;
    uniform vec4 clashGlow;
    uniform vec4 opticLamp;
    uniform vec2 gust;
    attribute vec4 pin;
    varying vec3 vDrop;
    varying float light;
    varying float glimmer,hot,cold;
    void main(){
      vec2 ground=pin.xy;
      float weight=pin.w;
      float rate=.69+weight*.57;
      float t=fract(pin.z+age*rate);
      float cell=dot(floor(ground*vec2(.75,.58)),vec2(4.821,4.21));
      // Sparse under intact panes, clustered where cracked gutters overflow.
      float roof=step(abs(ground.x),7.41)*step(.0,sin(cell))*step(ground.y,-12.);
      float edge=smoothstep(7.32,7.52,abs(ground.x))*(1.-smoothstep(7.72,7.94,abs(ground.x)));
      float veil=.5+.28*sin(.362*ground.y+.57*ground.x+age*1.5)+.22*cos(.325*ground.y-.67*age);
      float alpha=(1.-roof*.79)*rain*(.33+.98*veil);
      float h=(1.-t)*10.6;
      vec3 impact=vec3(ground.x,groundHeight(ground)+.021,ground.y);
      vec3 wind=vec3(gust.x*(1.29+.216*veil)-.45,-10.6*rate,gust.y+.54*sin(cell));
      vec3 p=impact-wind*(1.-t)/rate;
      light=.57+.43*sin(.57*ground.x+.83*ground.y+age*.57);
      vec3 delta=p-opticLamp.xyz;
      glimmer=opticLamp.w/(1.+dot(delta,delta)*3.6);
      delta=p-clashGlow.xyz;
      hot=clashGlow.w/(1.+dot(delta,delta)*1.84);
      cold=lightning;
      vDrop=vec3(position.xy,0.);
  `
  function layer(name,vertex,fragment){
    const geom=new T.InstancedBufferGeometry()
    geom.setAttribute('pin',origin)
    geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
    geom.setIndex([0,1,2,0,2,3]);geom.instanceCount=count
    const material=new T.ShaderMaterial({
      uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:common+vertex+'}',
      fragmentShader:'varying vec3 vDrop;varying float light,glimmer,hot,cold;'+fragment
    })
    material.forceSinglePass=true
    const mesh=new T.Mesh(geom,material)
    mesh.frustumCulled=false;mesh.name=name;mesh.renderOrder=5;scene.add(mesh)
    return mesh
  }
  const rain=layer('Rain • driven droplets',`
      vec4 view=viewMatrix*vec4(p,1.);
      float d=-view.z;
      float visibility=smoothstep(1.27,3.96,d)*(1.-smoothstep(7.5,26.,d));
      float width=max(d*1.03/heightPx,.0028);
      vec3 travel=mat3(viewMatrix)*wind;
      view.xyz+=travel*(.00386+.00724*weight)*position.y;
      view.xy+=normalize(vec2(-travel.y,travel.x))*position.x*width;
      vDrop.z=alpha*visibility*(.028+.084*weight+.041*edge)*smoothstep(.0,.16,h);
      gl_Position=projectionMatrix*view;
    `,`
    void main(){
      float a=(1.-abs(vDrop.x))*(1.-vDrop.y*vDrop.y)*vDrop.z;
      vec3 tint=mix(vec3(.35,.48,.59),vec3(1.,.98,.91),light);
      tint+=vec3(2.65,.086,.042)*glimmer+vec3(2.65,.79,.13)*hot+vec3(.37,.72,1.26)*cold;
      gl_FragColor=vec4(tint,a);
    }`)
  const ripple=layer('Drop • ground spray',`
      float splash=step(.51,weight)*step(abs(ground.x),5.26)*step(abs(ground.y),16.);
      float k=t*6.4;
      float d=length(cameraPosition-impact);
      float activeDrop=splash*(1.-smoothstep(6.,15.,d))*(1.-step(1.,k));
      float r=.013+.124*k;
      vDrop.z=activeDrop*alpha*(1.-k)*.241;
      vec3 pt=impact;
      pt.xz+=position.xy*r;
      pt.y-=groundSlope(ground.y)*position.y*r;
      pt.y+=max(0.,.025-k*.069)*(.65+.35*position.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);
      if(activeDrop<.001)gl_Position=vec4(2.,2.,2.,1.);
    `,`
    void main(){
      float ring=abs(length(vDrop.xy)-.69);
      float a=(1.-smoothstep(.07,.12+fwidth(ring),ring))*vDrop.z;
      gl_FragColor=vec4(vec3(.46,.59,.66)*(.47+light+cold)+vec3(1.,.43,.09)*hot,max(0.,a));
    }`)
  ripple.geometry.setAttribute('pin',new T.InstancedBufferAttribute(new Float32Array(onDeck),4))
  ripple.geometry.instanceCount=onDeck.length/4
  function update(stats){
    uniforms.heightPx.value=stats.height
    const amount=uniforms.rain.value
    rain.visible=ripple.visible=amount>.01
    rain.geometry.instanceCount=limits[stats.level]
    ripple.geometry.instanceCount=ripples[stats.level]
  }
  return {rain,ripple,update}
}
