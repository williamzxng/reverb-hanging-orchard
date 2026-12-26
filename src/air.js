import * as T from 'three'

// Four seamless, octave-separated fields shared by the cloud layer,
// concrete, leaves, foam and mist. Generated locally once, in linear space.
export function weatherNoise(size=512) {
  const bytes=new Uint8Array(size*size*4)
  let key=285489
  for (const [channel,n] of [8,24,89,512].entries()){
    const field=Float32Array.from({length:n*n},()=> (key=Math.imul(1664525,key)+1013904223>>>0)/16777216)
    for(let v=0;v<size;v++)for(let u=0;u<size;u++){
      const x=u*n/size, y=v*n/size,i=x|0,j=y|0, e=(i+1)%n,f=(j+1)%n
      const a=x-i,b=y-j,s=a*a*(3-2*a),t=b*b*(3-2*b)
      bytes[4*(v*size+u)+channel]=(1-t)*(field[i+n*j]*(1-s)+field[e+n*j]*s)+
        t*(field[i+n*f]*(1-s)+field[e+n*f]*s)
    }
  }
  const map=new T.DataTexture(bytes,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=T.LinearMipMapLinearFilter;map.magFilter=T.LinearFilter
  map.needsUpdate=map.generateMipmaps=true
  return map
}
// Project the same drifting cloud bank across open sky and distant masonry.
export const scudGLSL=`
vec2 scudUV(vec3 d,float age){
  return d.xz/(.29+max(-.12,d.y))*.201+vec2(.019,.38)+vec2(.006,-.0011)*age;
}`

export function makeAir(){
  const uniforms={
    field:{value:weatherNoise()}, age:{value:0}, gust:{value:new T.Vector2(-1,.28)},
    sunward:{value:new T.Vector3(.43,.68,-.77).normalize()},
    opacityScale:{value:1}, rain:{value:1}, lightning:{value:0},
    pressureRing:{value:new T.Vector4(0,0,0,0)},
    impactWave:{value:new T.Vector4(0,0,-10,0)},clashGlow:{value:new T.Vector4(0,0,0,0)},
    stormRay:{value:new T.Vector3(-.47,.29,-.84).normalize()}
  }
  // The atmosphere has no landscape imagery. Roof gaps reveal a moving
  // cloud deck with a break in the weather above the far end of the line.
  const sky=new T.Mesh(new T.SphereGeometry(310,36,22), new T.ShaderMaterial({
    uniforms,side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
        gl_Position.z=gl_Position.w;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform sampler2D field;
      uniform float age,rain,lightning;
      uniform vec3 sunward,stormRay;
      ${scudGLSL}
      float cloud(vec2 p){
        vec4 a=texture2D(field,p);
        vec4 b=texture2D(field,p*2.27+a.xy*.075);
        return dot(a,vec4(.43,.16,.055,.011))+dot(b,vec4(.2,.091,.041,.012));
      }
      void main(){
        vec3 d=normalize(ray);
        float sun=max(dot(d,sunward),0.);
        float horizon=1.-smoothstep(-.025,.26,d.y);
        float heavy=smoothstep(.31,2.,rain);
        vec2 p=d.xz/(.21+max(d.y,-.135))*.193+vec2(.365+age*.0018,-.19);
        float density=cloud(p);
        float light=cloud(p+vec2(.008,-.005));
        vec3 blue=mix(vec3(.089,.153,.207),vec3(.382,.464,.488),horizon);
        blue+=pow(sun,6.)*vec3(.64,.51,.37);
        float silver=smoothstep(-.033,.086,density-light);
        vec3 storm=mix(vec3(.127,.164,.198),vec3(.677,.773,.83),1.-smoothstep(.4,.68,density));
        storm+=vec3(1.3,1.1,.83)*(.298+1.45*pow(sun,9.))*(.13+silver);
        vec3 c=mix(blue,storm,smoothstep(.404,.554,density+heavy*.038));
        // Lower storm fragments travel across the high, bright cloud deck.
        // March through the layer to separate the silver edge and the base.
        vec2 drift=vec2(.006,-.0011)*age;
        vec2 low=scudUV(d,age);
        float through=1.;
        vec3 scud=vec3(0.);
        for(int i=0;i<5;i++){
          float k=float(i);
          vec2 s=low+d.xz*k*.017;
          vec4 n=texture2D(field,s);
          vec4 b=texture2D(field,s*2.92+.092*n.rg+drift*.36);
          float vapour=.44*n.x+.18*n.y+.075*n.z+.196*b.x+.079*b.y+.03*b.z;
          float w=.44*smoothstep(.61,.78,vapour+heavy*.14-.012*(k-2.)*(k-2.));
          float scatter=1.-smoothstep(.38,.64,vapour)+(b.g-.5)*.18;
          vec3 edge=vec3(.42,.442,.456)+vec3(.79,.609,.38)*pow(sun,4.);
          scud+=through*w*mix(vec3(.052,.068,.086),edge,clamp(scatter+.07*k,0.,1.));
          through*=1.-w;
        }
        c=through*c+scud;
        c+=vec3(1.,.8,.52)*(pow(sun,24.)*.64+pow(sun,412.)*5.+pow(sun,2650.)*17.);
        float band=1.-smoothstep(.021,.23,d.y+.027*(density-.5));
        c=mix(c,vec3(.342,.392,.399)+vec3(.249,.19,.102)*pow(sun,2.),band*.79);
        if(lightning>.001){
          float r=max(dot(d,stormRay),0.);
          float glow=.113+.519*pow(r,14.)+.736*pow(r,153.);
          c+=lightning*vec3(.51,.75,1.)*glow*(.38+.58*through+.82*silver);
        }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  sky.renderOrder=50;sky.name='Cloud break';sky.frustumCulled=false
  function update(time,rain=1){
    const {sin,cos}=Math
    uniforms.age.value=time
    const current=.5+.244*sin(time*.78)+.168*sin(time*1.43+.5)+.085*cos(time*2.1)
    const weather=.57+.43*Math.min(1,rain/1.85)
    uniforms.gust.value.set(-(.52+4*current)*weather,(.08+.84*sin(time*.51+.61)+current*.23)*weather)
    uniforms.rain.value=rain
  }
  return {sky,uniforms,update,wind:uniforms.gust.value}
}
