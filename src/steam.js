import * as T from 'three'

// Warm water vents far below the station. Each column is several soft
// eddies, modelled in world space and frayed on the windward edge.
export function createSteam(root,air,sources,sprayBeds=[]){
  let seed=911
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const g=new T.InstancedBufferGeometry(),entries=[],details=[]
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3))
  g.setIndex([0,1,2,0,2,3])
  // Negative strength identifies cool water aerosol. Reuse the same draw
  // and colour field for slow thermal plumes and short, turbulent splash.
  function eddies(vents,n,kind){
    for(let i=0;i<n;i++)for(const [x,y,z,strength] of vents){
      entries.push(x,y,z,kind*strength)
      details.push((i+.44*rand())/n,rand(),rand(),rand())
    }
  }
  eddies(sources,9,1)
  eddies(sprayBeds,10,-1)
  g.setAttribute('source',new T.InstancedBufferAttribute(new Float32Array(entries),4))
  g.setAttribute('eddy',new T.InstancedBufferAttribute(new Float32Array(details),4))
  g.instanceCount=entries.length/4
  const m=new T.ShaderMaterial({
    uniforms:air.uniforms,depthWrite:false,transparent:true,
    vertexShader:`
      uniform float age;
      uniform vec2 gust;
      attribute vec4 source,eddy;
      varying vec2 offset,coord;
      varying float alpha,tilt,spray;
      void main(){
        spray=1.-step(0.,source.w);
        float t=fract(eddy.x+age*mix(.067,.29+.18*eddy.y,spray));
        float s=abs(source.w);
        vec3 point=source.xyz;
        float spread=(1.4+10.*t)*s;
        point.x-=t*t*(22.+sin(point.z)*3.)*s;
        point.y+=t*(26.-7.*t)*s;
        point.z+=t*t*(3.+2.*eddy.w)*s;
        point.xz+=(eddy.yz-.5)*t*s*6.+gust*t*.67;
        if(spray>.5){
          point=source.xyz;
          point.xz+=s*(eddy.yz-.5)*(3.1+5.*t);
          point.xz+=gust*(t*t*1.72+.14*t);
          point.y+=s*((10.+3.1*eddy.w)*t-7.1*t*t);
          spread=(1.43+5.23*t)*s;
        }
        vec4 view=viewMatrix*vec4(point,1.);
        view.xy+=position.xy*vec2(1.2,1.)*spread;
        coord=position.xy;
        tilt=t*1.824+eddy.z*6.28;
        offset=source.xz*.047+eddy.yw*.16+vec2(.43*t,-.31*t);
        alpha=smoothstep(.0,.18,t)*(1.-smoothstep(.16,1.,t))*(.19+.22*eddy.y+.14*spray);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      uniform sampler2D field;
      varying vec2 offset,coord;
      varying float alpha,tilt,spray;
      void main(){
        float co=cos(tilt),si=sin(tilt);
        vec2 uv=mat2(co,-si,si,co)*coord*.214+offset;
        vec4 n=texture2D(field,uv);
        vec4 a=texture2D(field,uv*2.29+n.rg*.093);
        float dens=dot(n,vec4(.43,.2,.11,.01))+dot(a,vec4(.14,.078,.027,.005));
        float body=1.-smoothstep(.04,.97,length(coord)+.58*(.46-dens));
        vec3 dye=mix(vec3(.123,.144,.15),vec3(.445,.453,.426),smoothstep(.12,.97,dens+coord.y*.28));
        dye=mix(dye,vec3(.31,.469,.55)*(.47+1.09*dens),spray);
        gl_FragColor=vec4(dye,alpha*(1.-.39*spray)*body*smoothstep(.21,.68,dens));
      }`
  })
  const plumes=new T.Mesh(g,m)
  plumes.name='Steam • thermal vents in the basin'
  plumes.frustumCulled=false;plumes.renderOrder=1.5
  root.add(plumes)
}
