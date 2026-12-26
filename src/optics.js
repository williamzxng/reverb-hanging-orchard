import {Vector3,Vector4,MathUtils} from 'three'
import {moves} from './duel.js'

// A dull filament tightens, then the whole aperture strikes red. Measure
// in seconds before contact so every combo, including Overdrive, is readable
// to the same beat. The softer setting holds a longer, lower crest.
export function lensCue(b,reduced=false){
  const move=moves[b.action]
  if(!move||b.hit)return 0
  const lead=move.contact*b.duration-b.t
  const rise=MathUtils.smoothstep(lead,.022,.16)
  if(reduced)return .46*rise*(1-MathUtils.smoothstep(lead,.235,.44))
  return rise*(1-MathUtils.smoothstep(lead,.25,.35))
}

// Three real apertures ride the King's gimbal. Keep source power separate
// from the camera response so the metal still catches light from the side.
export function makeOptics(){
  const sources=Array.from({length:3},()=>new Vector4())
  const direction=new Vector3(),toCamera=new Vector3(),p=new Vector3(),v=new Vector3()
  const lamp={value:new Vector4(0,0,0,0)}
  const flare={value:0}
  const streak={value:1}
  const uniforms={apertures:{value:sources},lensEnergy:flare,opticFocus:streak}
  const ramp=MathUtils.smoothstep
  let marker
  function update(camera){
    flare.value=0
    if(!marker)return
    marker.getWorldPosition(p)
    const cue=marker.userData.cue||0
    // Only a full warning strikes the white crest. A reduced flash
    // continues to use the gentler, longer red envelope.
    const ignition=ramp(cue,.54,1)
    const power=(marker.userData.power||0)*(1.13+cue*1.92+1.15*ignition)
    streak.value=Math.max(.53,marker.userData.focus??1)+.98*cue+.44*ignition
    lamp.value.set(p.x,p.y,p.z,power)
    if(power<=0)return
    marker.getWorldDirection(direction)
    toCamera.copy(camera.position).sub(p).normalize()
    const axis=direction.dot(toCamera)
    if(axis<=.09)return
    const sensors=marker.userData.sensors
    for(let i=0;i<3;i++){
      v.copy(sensors[i]).applyMatrix4(marker.parent.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      const z=-v.z
      if(z<.3)return
      v.applyMatrix4(camera.projectionMatrix)
      const radius=.014*camera.projectionMatrix.elements[5]*marker.matrixWorld.getMaxScaleOnAxis()/z
      sources[i].set(.5+.5*v.x,.5+.5*v.y,z,radius)
    }
    const a=sources[0],border=Math.min(a.x,1-a.x,a.y,1-a.y)
    flare.value=power*ramp(border,0,.052)*ramp(axis,.09,.9)*ramp(a.z,.4,1.65)*
      (.65+.49*ramp(axis,.45,1))*(1-.24*ramp(a.z,10,38))
  }
  return {uniforms,lamp,axis:{value:direction},update,bind(eye){marker=eye}}
}

// Just four vertices for the final colour pass. Probe each projected lens
// here, so depth visibility costs a few reads per frame even on Retina.
export const sensorVertex=`
  uniform sampler2D sceneZ;
  uniform vec2 planes,px;
  uniform float lensEnergy;
  uniform vec4 apertures[3];
  varying vec3 transmission;
  float uncovered(vec4 a,vec2 d){
    vec2 uv=a.xy+d*a.w*vec2(px.x/px.y,1.);
    float raw=texture2D(sceneZ,uv).x;
    float z=planes.x*planes.y/(planes.y-raw*(planes.y-planes.x));
    return smoothstep(a.z-.094,a.z-.027,z);
  }
  float visibleOptic(vec4 a){
    return .36*uncovered(a,vec2(0.))+.16*(
      uncovered(a,vec2(.56,.14))+uncovered(a,vec2(-.56,-.14))+
      uncovered(a,vec2(.14,-.56))+uncovered(a,vec2(-.14,.56)));
  }
  void readSensors(){
    transmission=vec3(0.);
    if(lensEnergy>.001){
      for(int i=0;i<3;i++)transmission[i]=visibleOptic(apertures[i])*lensEnergy;
    }
  }
`

// All measurements are fractions of image height, independent of resolution.
// Each core has its own short horizontal diffraction streak. A faint displaced
// reflection follows the optical axis. Rain scatters light into a wider veil.
export const sensorFragment=`
  varying vec3 transmission;
  uniform float opticFocus;
  uniform vec4 apertures[3];
  vec3 lensLight(vec2 uv){
    float received=dot(transmission,vec3(.48,.26,.26));
    if(received<.0004)return vec3(0.);
    vec2 aspect=vec2(px.y/px.x,1.);
    vec2 source=(apertures[0].xy+apertures[1].xy+apertures[2].xy)/3.;
    vec2 d=(uv-source)*aspect;
    float wet=clamp(shower*.54,0.,1.);
    vec3 red=vec3(1.,.018,.009);
    float scatter=.38+.62*wet;
    float r=apertures[0].w;
    float punctuate=smoothstep(1.32,2.22,opticFocus);
    float halo=.021+.037*wet+1.97*r+.022*punctuate;
    float distanceBoost=smoothstep(8.,21.,apertures[0].z);
    vec3 light=vec3(0.);
    if(abs(d.y)<.25&&abs(d.x)<.58){
      float mist=exp2(-3.1*dot(d,d)/(halo*halo));
      float streak=0.,sheath=0.,heat=0.;
      for(int i=0;i<3;i++){
        vec2 p=(uv-apertures[i].xy)*aspect;
        float y=abs(p.y);
        float x=abs(p.x);
        float gain=transmission[i]*(i==0?1.:.39);
        float height=max(1.04*px.y,.00084+.192*r);
        float width=(.062+wet*.05+1.6*r)*(.33+.67*opticFocus)*(1.-.13*punctuate);
        float strand=exp2(-1.6*x/width);
        streak+=gain*strand*exp2(-1.26*y/height);
        sheath+=gain*strand*exp2(-.76*y/(.0031+.53*r));
        heat+=gain*exp2(-2.3*length(p)/(.0035+r*2.1+.002*distanceBoost));
      }
      float distanceFade=1.-.13*smoothstep(5.4,10.,apertures[0].z)*smoothstep(.014,.125,abs(d.x));
      float lensEdge=1.-smoothstep(.44,.575,abs(d.x));
      light+=red*received*mist*(.19+.138*distanceBoost)*scatter;
      light+=vec3(1.,.051,.031)*(.282*sheath+.78*streak)*scatter*distanceFade*lensEdge;
      light+=vec3(1.,.237,.081)*heat*1.06;
      // A needle of white on the powered lens, with a thin scarlet fringe.
      light+=vec3(1.,.36,.156)*punctuate*streak*.56*lensEdge;
      float ray=exp2(-436.*abs(d.x+.143*d.y)-89.*abs(d.y));
      light+=vec3(1.,.72,.51)*received*punctuate*(.73*ray+.15*mist*mist);
    }
    if(quality>.1&&wet>.02){
      vec2 reflection=(uv-.5+.41*(source-.5))*aspect;
      float ghost=length(reflection);
      float ring=abs(ghost-.014-.94*r);
      float falloff=smoothstep(.06,.33,length((source-.5)*aspect));
      light+=vec3(.16,.036,.018)*falloff*received*wet*(.055*exp2(-27.*ghost)+.062*exp2(-260.*ring));
    }
    return light;
  }
`
