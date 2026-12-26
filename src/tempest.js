import * as T from 'three'

// A local clock starts on the first movement. Lightning leads the rumble
// across the basin. There is one exposure change per strike, with a soft tail.
const weather = [
  // time, heading, range in metres, intensity
  [.41,-.142,365,1], [8.731,-1.096,610,.79], [15.08,-1.07,401,.82],
  [25.4,1.73,523,.94], [34.65,-2.24,655,.78], [46.31,-.28,465,.9]
]
const period=55
const smooth=T.MathUtils.smoothstep
export function stormState(time,rain=1.85,reduced=false){
  if(time<0 || rain<=0)return {index:-1,flash:0,age:0,soundAt:Infinity}
  const cycle=Math.floor(time/period), local=time-cycle*period
  const i=weather.findLastIndex(row=>local>=row[0])
  if(i<0)return {index:-1,flash:0,age:0,soundAt:Infinity}
  const [at,heading,metres,intensity]=weather[i]
  const age=local-at
  const strength=intensity*Math.min(1,rain/1.85)
  const flash=reduced?0:strength*smooth(age,0,.068)*Math.exp(-Math.max(0,age-.068)*5.4)*(1-smooth(age,.62,1.09))
  return {index:cycle*weather.length+i,heading,strength,flash,age,soundAt:cycle*period+at+metres/343}
}

// A branching ribbon, expressed as seen from the basin. It sits behind all
// opaque geometry. The narrow filament and its blue envelope share one draw.
function channel(seed){
  const positions=[],coords=[],weights=[],indices=[]
  const rand=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296
  function grow(a,b,steps,w0,w1,branch){
    if(steps){
      const length=Math.hypot(a[0]-b[0],a[1]-b[1])
      const m=[(a[0]+b[0])*.5+length*(rand()-.5)*.54,(a[1]+b[1])*.5+length*(rand()-.5)*.18]
      const w=(w0+w1)*.5
      grow(a,m,steps-1,w0,w,branch)
      grow(m,b,steps-1,w,w1,branch)
      if(steps>=3&&branch<2&&rand()<(branch?.24:.64)){
        const end=[m[0]+length*(rand()-.5)*1.4,m[1]-length*(.19+.45*rand())]
        grow(m,end,steps-1,w*.46,0,branch+1)
      }
    }else{
      const first=weights.length
      const dx=b[0]-a[0],dy=b[1]-a[1],inv=.010/Math.max(.00001,Math.hypot(dx,dy))
      for(const [p,w] of [[a,w0],[b,w1]]){
        for(const side of [-1,1]){
          positions.push(p[0]-dy*inv*side,p[1]+dx*inv*side,-1)
          weights.push(w)
          coords.push(side,p[1])
        }
      }
      indices.push(first,first+1,first+2,first+2,first+1,first+3)
    }
  }
  grow([.075,.58],[0,.026],7,.36,1,0)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  g.setAttribute('power',new T.Float32BufferAttribute(weights,1))
  g.setIndex(indices)
  return g
}
export function createTempest(air,emit){
  const {lightning,stormRay}=air.uniforms
  const core={value:0}
  const branches=weather.map((_,i)=>channel(3666+i*14265))
  const bolt=new T.Mesh(branches[0], new T.ShaderMaterial({
    uniforms:{core}, side:T.DoubleSide, transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 v; varying float w; attribute float power;
      void main(){
        v=uv;w=power;
        vec3 ray=mat3(viewMatrix)*mat3(modelMatrix)*position;
        gl_Position=projectionMatrix*vec4(ray,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec2 v; varying float w; uniform float core;
      void main(){
        float strength=core*w*smoothstep(.024,.163,v.y)*(1.-smoothstep(.29,.56,v.y));
        float d=abs(v.x);
        vec3 c=vec3(.36,.65,1.)*.93*exp(-d*4.)+vec3(.81,.91,1.)*9.1*exp(-d*23.);
        gl_FragColor=vec4(c,strength);
      }`
  }))
  bolt.material.forceSinglePass=true
  bolt.frustumCulled=false
  bolt.visible=false
  bolt.name='Cloud discharge'
  bolt.renderOrder=-10
  let last=-1
  function update(clock,rain,reduced){
    if(clock<last)last=-1
    const s=stormState(clock,rain,reduced)
    if(s.index>=0 && last<s.soundAt && clock>=s.soundAt && last>=0)
      emit('thunder',{strength:s.strength,pan:Math.sin(s.heading)})
    last=clock
    lightning.value=s.flash
    bolt.visible=s.flash>.006 && s.age<.34
    if(!s.flash)return
    stormRay.value.set(Math.sin(s.heading),.29,-Math.cos(s.heading)).normalize()
    bolt.rotation.y=-s.heading
    bolt.geometry=branches[s.index%branches.length]
    core.value=s.flash*(1-smooth(s.age,.096,.333))
  }
  return {bolt,update,reset(){last=-1;bolt.visible=false;lightning.value=0}}
}
