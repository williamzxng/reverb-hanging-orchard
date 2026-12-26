import * as T from 'three'
import {groundGLSL} from './grade.js'

// A shallow, uneven film over the masonry. Slab UVs are in metres. The same
// height field controls standing water, darkened cement and its silty rim.
export function pavingMaterial(grain,stone) {
  stone.colorSpace=T.SRGBColorSpace
  stone.anisotropy=4
  stone.wrapS=stone.wrapT=T.RepeatWrapping
  stone.repeat.set(.23,.23)
  const mat=new T.MeshStandardMaterial({
    map:stone, bumpMap:stone, bumpScale:.041, vertexColors:true,
    roughness:1, metalness:.02, envMapIntensity:.78
  })
  const u=mat.userData.water={
    actorShade:{value:null},bakedScene:{value:0},shadeStep:{value:new T.Vector2()},
    grain:{value:grain},growth:{value:null},mirrorMap:{value:null},mirroredView:{value:new T.Matrix4()},
    mirrorNormal:{value:new T.Vector3(0,1,0)},palms:{value:[new T.Vector3(),new T.Vector3()]},
    feet:{value:Array.from({length:4},()=>new T.Vector3(0,-15,0))},
    reedBase:{value:new T.Vector3()},kingBase:{value:new T.Vector3()},
    clock:{value:0},rainAmount:{value:1}
  }
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,u)
    s.vertexShader=groundGLSL+'varying vec3 slabPos; varying float bed;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nslabPos=position;bed=position.y-groundHeight(position.xz);')
    s.fragmentShader=`
      varying vec3 slabPos;
      varying float bed;
      ${groundGLSL}
      uniform sampler2D grain,mirrorMap,actorShade,growth;
      uniform float bakedScene;
      uniform vec2 shadeStep;
      uniform mat4 mirroredView;
      uniform vec3 feet[4],palms[2],reedBase,kingBase;
      uniform vec4 opticLamp,strikeWave,clashGlow;
      uniform float stormFlash;
      uniform vec3 opticAxis,mirrorNormal;
      uniform float clock,rainAmount;
      // A ripple normal for each small cell, displaced away from the cell
      // borders. Time and radius vary between impacts to break up the grid.
      vec2 impactWave(vec2 p,float t){
        vec2 cell=floor(p);
        vec3 random=texture2D(grain,(cell+.5)/256.).gba;
        float phase=fract(t*(.9+random.x*.54)+random.z*8.);
        vec2 q=fract(p)-.5-(random.yz-.5)*.47;
        float d=length(q);
        float radius=d-phase*.297;
        float wave=sin(radius*105.)*exp(-abs(radius)*32.)*(1.-phase);
        return q*wave*6.;
      }
      float contact(vec2 p,vec3 foot,float size){
        vec2 d=(p-foot.xz)/size;
        return exp(-dot(d,d))*clamp((.44+groundHeight(foot.xz)-foot.y)*3.25,0.,1.);
      }
    `+s.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 p=slabPos.xz;
        float roots=texture2D(growth,p/vec2(20.,40.)+.5).r;
        vec4 chips=texture2D(grain,p*.67);
        vec4 grit=texture2D(grain,p*1.35+vec2(.21,.65));
        vec4 cracks=texture2D(grain,p*vec2(.214,.066)+vec2(.35,.11));
        // Wash cuts obliquely across the slab joints. A bent shoreline
        // leaves broken runs of clay and small stones along the waterline.
        vec4 wash=texture2D(grain,mat2(.31,.22,-.22,.31)*p);
        vec2 scour=.24*(cracks.rg-.5)+.112*(wash.rg-.5)+.045*(chips.gb-.5);
        vec4 n=texture2D(grain,(p+scour)*.107);
        float rail=abs(p.x-.065*sin(.25*p.y-.4))-(2.95+.085*sin(.16*p.y+.6));
        // The trampled growth between the rails leaves a lighter stain.
        roots*=.72+.28*smoothstep(-2.,0.,rail);
        float moss=smoothstep(.28,.88,rail*.7+.74*cracks.r+.28*n.b+.41*chips.b+.12*grit.a);
        moss=max(moss,roots*roots*.86);
        float joints=1.-smoothstep(-.025,-.002,bed);
        float pool=dot(n,vec4(.48,.295,.151,.074))+.126*(chips.g-.5)+.075*(grit.b-.5);
        float saturation=clamp(rainAmount*.54,0.,1.);
        // Puddles merge in shallow swales. Raised patches keep a visible
        // granular surface even under persistent rain.
        float channel=.049*sin(.69*p.y-.31*p.x+1.2*n.g)+.047*(cracks.g-.5);
        // Long, shallow pools collect either side of the old rail bed.
        float rut=smoothstep(.45,.86,.57*cracks.b+.43*wash.r);
        pool+=channel+(.071+.027*rut)*saturation+.072*(wash.b-.5);
        float wet=smoothstep(.318,.536,pool)*(1.-.83*moss);
        float rim=1.-smoothstep(.009,.089,abs(pool-.523));
        float bank=rim*smoothstep(.29,.67,.45*wash.r+.31*wash.g+.24*chips.r);
        float ridge=bank*(.38+.54*wash.b+.42*wash.a);
        float water=smoothstep(.519,.566,pool-.024*ridge)*(1.-moss)*(1.-joints)*(1.-smoothstep(.009,.052,bed));
        float silt=dot(cracks,vec4(.39,.32,.16,.13))+.13*chips.r+.13*grit.g;
        float mud=smoothstep(.552,.731,silt+.13*joints+.071*(pool-.5)+.193*roots+.13*rim);
        // Broken remnants of the amber platform marking on the southbound side.
        float paint=abs(rail+.96)+.037*(chips.b-.5);
        float stripe=(1.-smoothstep(.119,.154,paint)) * step(.0,p.x);
        stripe*=step(.15,fract((p.y+.82)*.31))*smoothstep(.327,.57,.19*n.g+.36*chips.b+.28*chips.a+.17*grit.b);
        water*=1.-stripe*.69;
        vec3 pigment=diffuseColor.rgb;
        float film=smoothstep(.45,.67,.4*grit.a+.2*chips.g+.4*chips.a);
        pigment=mix(pigment,vec3(.11,.064,.033)*(.39+.67*n.r+.69*grit.a),mud*.91);
        pigment=mix(pigment,vec3(.875,.365,.027)*(.53+.59*cracks.g),stripe*(1.-film*.52));
        pigment=mix(pigment,vec3(.065,.073,.015)*(.23+n.a+.62*chips.g),moss*.86);
        pigment*=.109+.22*n.r+.36*chips.a+.67*grit.a;
        float pebbles=smoothstep(.66,.86,.67*grit.a+.33*chips.b);
        float gravel=smoothstep(.623,.813,.57*wash.b+.29*wash.a+.14*grit.b)*(.3+.7*mud);
        pebbles=max(pebbles,gravel);
        pigment=mix(pigment,vec3(.31,.224,.137)*(.53+grit.g),pebbles*.71);
        pigment*=.46+.65*smoothstep(.36,.61,cracks.g*.52+grit.g*.48);
        // Acid rain has eaten the binder around the larger aggregate.
        float pitted=smoothstep(.57,.743,.45*grit.b+.33*chips.a+.22*grit.a);
        float crust=smoothstep(.38,.72,chips.g*.36+grit.g*.39+grit.a*.25);
        pigment*=.94-.5*pitted+.185*crust;
        pigment*=1.-.61*smoothstep(.37,.83,mud)*smoothstep(.04,.31,film);
        float ochre=rim*mud*smoothstep(.42,.69,grit.g*.61+chips.a*.39);
        pigment=mix(pigment,vec3(.133,.079,.039)*(.47+grit.a),ochre*.8);
        pigment=mix(pigment,vec3(.126,.066,.029)*(.35+.83*wash.a+1.17*gravel),bank*.88);
        pigment*=1.-.47*wet;
        pigment=mix(pigment,vec3(.44,.232,.037)*(.37+.79*chips.a),stripe*(1.-joints)*(.77-.36*mud));
        pigment=mix(pigment,mix(vec3(.009,.018,.019),vec3(.032,.018,.011),mud*.72),water*.88);
        pigment*=1.-joints*.55;
        pigment*=1.-.71*exp(-abs(rail)*5.4);
        diffuseColor.rgb=pigment;
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=mix(.39+.27*n.b+.1*moss,.146+.214*film,wet)+.09*pitted+.12*bank;
        roughnessFactor=mix(roughnessFactor,.068,water);
      `)
      .replace('#include <metalnessmap_fragment>',`
        float metalnessFactor=.012;
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 slabNormal=normal;
        float relief=sampledDiffuseColor.r+.182*grit.a+.17*chips.b+.12*film+.21*pebbles-.28*pitted+.115*crust;
        vec2 gradient=vec2(dFdx(relief),dFdy(relief));
        // Height in metres. Limit the slope of grains smaller than one
        // pixel so distant glints do not crawl along the edge of a pool.
        float rise=.014*ridge+.007*gravel+.003*bank*grit.a;
        vec2 dx=dFdx(p),dy=dFdy(p);
        vec2 slope=vec2(dFdx(rise),dFdy(rise))*inversesqrt(vec2(dot(dx,dx),dot(dy,dy))+.00017);
        normal=perturbNormalArb(-vViewPosition,normal,bumpScale*gradient+slope,faceDirection);
        normal=normalize(mix(normal,slabNormal,water*.98));
      `)
      .replace('#include <lights_fragment_end>',` 
        #include <lights_fragment_end>
        if(bakedScene>.5){
          vec2 q=p/vec2(16.,40.)+.5;
          vec2 d=shadeStep;
          float shade=.24*(texture2D(actorShade,q+d).r+texture2D(actorShade,q-d).r+
                   texture2D(actorShade,q+vec2(d.x,-d.y)).r+texture2D(actorShade,q+vec2(-d.x,d.y)).r);
          reflectedLight.directDiffuse*=1.-shade;
          reflectedLight.directSpecular*=1.-shade;
        }
      `)
      .replace('#include <opaque_fragment>',`
        vec3 eye=normalize(cameraPosition-slabPos);
        vec3 waterUp=normalize(vec3(0.,1.,groundSlope(p.y)));
        vec3 correction=reflect(-eye,waterUp)-reflect(-eye,mirrorNormal);
        vec4 reflected=mirroredView*vec4(slabPos+correction*min(3.1,length(vViewPosition)*.37),1.);
        vec2 uvWater=reflected.xy/max(.01,reflected.w)*.5+.5;
        vec2 ripples=impactWave(p*1.54,clock*1.54)+impactWave(p*2.7+vec2(.473,.62),clock*2.03);
        vec2 noise=vec2(chips.g,grit.g)-.5;
        float chop=0.;
        if(strikeWave.w>.001){
          vec2 away=p-strikeWave.xy;
          float range=length(away);
          float front=range-(clock-strikeWave.z)*12.8;
          chop=strikeWave.w*exp(-2.5*abs(front))*(1.-smoothstep(.9,6.7,range));
          ripples+=away*(chop*sin(front*16.)/max(.12,range));
        }
        uvWater+=.0064*ripples*rainAmount+.0017*noise+noise*(1.-water)*.024;
        float edge=max(abs(uvWater.x-.5),abs(uvWater.y-.5));
        float edgeFade=(1.-smoothstep(.45,.5,edge))*step(.0,reflected.w);
        vec3 mirror=texture2D(mirrorMap,clamp(uvWater,vec2(.001),vec2(.999))).rgb;
        float fresnel=.37+pow(1.-clamp(dot(eye,waterUp),0.,1.),3.05)*.63;
        float glint=clamp(length(ripples)*rainAmount*.51,0.,1.);
        vec3 poolColour=pigment+mirror*(fresnel+.38*glint);
        poolColour+=vec3(.123,.131,.139)*(glint+.41*chop)*(1.+.95*stormFlash);
        float coat=wet*(.098+.245*film)*(.64+.36*mud);
        outgoingLight=mix(outgoingLight,poolColour,edgeFade*mix(coat,.97,water));
        // Sub-pixel light sources vanish from the small mirrored camera.
        // Recover their specular lobe in the local, rippled surface normal.
        vec3 towardLamp=opticLamp.xyz-slabPos;
        float distLamp=dot(towardLamp,towardLamp);
        if(distLamp<78.&&opticLamp.w>.001){
          vec3 direction=towardLamp*inversesqrt(max(.0001,distLamp));
          float lit=smoothstep(.07,.83,dot(-direction,opticAxis));
          vec2 bump=noise*.12+ripples*.114*rainAmount;
          vec3 rippleNormal=normalize(waterUp+vec3(bump.x,0.,bump.y));
          float peak=max(0.,dot(eye,reflect(-direction,rippleNormal)));
          float spec=pow(peak,29.)*.124+pow(peak,180.)*.81;
          outgoingLight+=vec3(1.,.041,.015)*spec*lit*(.19+.81*wet)*opticLamp.w*(1.-smoothstep(26.,78.,distLamp));
        }
        if(clashGlow.w>.001){
          vec3 offset=clashGlow.xyz-slabPos;
          float falloff=1./(1.+.86*dot(offset,offset));
          vec2 local=noise*.089+ripples*.105;
          vec3 nWet=normalize(waterUp+vec3(local.x,0.,local.y));
          float flash=pow(max(0.,dot(eye,reflect(-normalize(offset),nWet))),44.);
          outgoingLight+=vec3(1.,.302,.041)*clashGlow.w*(.22+.78*wet)*(.198*falloff+1.16*flash*sqrt(falloff));
        }
        float beyond=smoothstep(19.,56.,length(vViewPosition));
        outgoingLight=mix(outgoingLight,pigment*.62+.023,beyond*.82);
        // Grounding at the true ankle positions fades as each foot lifts.
        float reedShade=.5*contact(p,reedBase,.53)+.69*contact(p,feet[0],.166)+.69*contact(p,feet[1],.166);
        float kingShade=.57*contact(p,kingBase,1.26)+.81*contact(p,feet[2],.358)+.81*contact(p,feet[3],.358);
        kingShade+=.71*(contact(p,palms[0],.47)+contact(p,palms[1],.47));
        outgoingLight*=1.-min(.91,max(reedShade,kingShade));
        outgoingLight*=1.-.69*roots;
        #include <opaque_fragment>
      `)
  }
  return mat
}
