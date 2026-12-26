import {Color} from 'three'
import {keepViewClear} from './render.js'
import {groundGLSL} from './grade.js'

// Curved blades, panicles and fern leaves share a root attribute. Sample
// the gust and passing actors once at the crown, keeping the stalk straight
// across its width. Weight increases on the way to the pliable free end.
export function animate(mat,uniforms,emissive) {
  // High uses a multisample target. During capture of the reflection
  // probe and on lighter presets we only have one sample per pixel.
  const multisample={value:false}
  if(mat.alphaToCoverage)mat.onBeforeRender=renderer=>{
    multisample.value=renderer.getRenderTarget()?.samples>0
  }
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.uniforms.pigment={value:new Color(emissive)}
    s.uniforms.keepViewClear=keepViewClear
    s.vertexShader=groundGLSL+`
      varying float nearFade;
      uniform float season,keepViewClear,lightning;
      uniform vec4 impactWave,clashGlow;
      uniform vec2 wind;
      attribute vec2 sprig;
      uniform vec3 reedPos,kingPos,pigment;
      // The eye-to-actor corridor follows the actual chase position, even
      // when the camera lags a sideways roll or the target changes azimuth.
      float inFront(vec2 p){
        vec2 axis=cameraPosition.xz-reedPos.xz;
        float q=dot(p-reedPos.xz,axis)/max(.01,dot(axis,axis));
        float span=length(p-reedPos.xz-q*axis);
        return keepViewClear*smoothstep(-.154,.053,q)*(1.-smoothstep(.69,1.52,span));
      }
      #ifdef MEADOW
        uniform vec3 reedWake,kingWake;
        attribute vec3 crown;
        vec3 passing(vec3 foot,vec3 wake,float radius){
          vec2 travel=wake.xz-foot.xz;
          // A wake only affects crowns within one radius of its segment.
          // Reject distant tussocks before the projection and normalization.
          vec2 offset=crown.xz-foot.xz;
          if(any(greaterThan(abs(offset),abs(travel)+vec2(radius+.01))))return vec3(0.);
          float t=clamp(dot(offset,travel)/(.015+dot(travel,travel)),0.,1.);
          vec3 point=mix(foot,wake,t);
          vec2 apart=crown.xz-point.xz;
          float dist=length(apart);
          float cover=(1.-smoothstep(.12,1.,dist/radius))*(1.-.58*t);
          cover*=1.-smoothstep(.12,1.14,abs(point.y-crown.y));
          vec2 dir=apart-travel*.21;
          return vec3(dir/max(.042,length(dir)),1.)*cover;
        }
      #endif
    `+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec3 bladeNormal=normal;
        float pressure=0.;
        #ifdef MEADOW
          // Short waves travel downwind in broader moving sheets. The
          // smaller ripples remain fixed to a single tussock.
          float sheet=sin(crown.x*.95-crown.z*.42+season*2.31);
          float ripple=sin(crown.x*2.85+crown.z*1.25+season*3.82+sheet);
          float flick=sin(crown.x*8.84-crown.z*6.44+season*5.72);
          vec2 air=wind*(.097+.038*sheet+.019*ripple+.008*flick);
          air=air/max(1.,length(air)*1.65);
          vec3 reed=passing(reedPos,reedWake,1.14);
          vec3 king=passing(kingPos,kingWake,1.64);
          pressure=max(reed.z,king.z);
          vec2 bow=air*(1.-pressure*.81)+.88*reed.xy+.86*king.xy;
          if(impactWave.w>0.){
            vec2 direction=crown.xz-impactWave.xy;
            float d=length(direction);
            float lag=season-impactWave.z-d*.078;
            float kick=impactWave.w*smoothstep(-.024,.04,lag)*(1.-smoothstep(.04,.38,lag));
            kick*=1.-smoothstep(1.2,6.6,d);
            bow+=direction*(kick/max(.24,d));
            pressure=max(pressure,kick);
          }
          #ifdef USE_MAP
            float weight=sprig.x;
          #else
            float weight=uv.y;
          #endif
          // A passing foot and a shock wave can overlap. A stem can
          // bend to its full length, never stretch past that reach.
          bow*=inversesqrt(max(1.,dot(bow,bow)));
          transformed.xz+=weight*bow;
          float fold=min(.84,.68*pressure+.41*dot(air,air));
          transformed.y-=max(0.,position.y-crown.y)*fold;
          bladeNormal.y-=dot(normal.xz,bow)*min(1.,weight*1.91);
          bladeNormal=normalize(bladeNormal);
          if(keepViewClear>.5&&crown.y<reedPos.y+1.54){
            float bend=max(inFront(crown.xz),inFront(transformed.xz));
            transformed.y-=max(0.,transformed.y-crown.y-.067)*.94*bend;
          }
        #else
          float breeze=sin(position.z*.78+position.x*.62+season*2.)*.045+
                       sin(position.x*2.35-position.z*1.47+season*3.74)*.021;
          float flutter=sin(dot(position,vec3(9.3,11.2,7.9))+season*6.8);
          transformed.xz+=wind*((.058+breeze)*sprig.x+.41*sprig.y*flutter);
          transformed.y+=sprig.y*flutter+.018*sprig.x*sin(position.x*3.1+season*3.);
        #endif
        vec3 sun=normalize(vec3(11.18,17.68,-20.02));
        vec3 eye=normalize(cameraPosition-transformed);
        float incidence=abs(dot(bladeNormal,sun));
        float dapple=.8+.2*sin(position.x*3.9+sin(position.z*5.)+position.z*2.32);
        float backlit=max(0.,dot(-eye,sun));
        float scatter=backlit*backlit*backlit*(.32+incidence);
        vec3 light=vec3(.32,.35,.37)+dapple*(vec3(.58,.47,.31)*incidence+vec3(.6,.5,.26)*scatter);
        vec3 wetHalf=normalize(sun+eye);
        float shine=pow(abs(dot(wetHalf,bladeNormal)),29.)*dapple;
        #ifdef PLUME
          float fluff=smoothstep(.01,.43,sprig.y);
          vColor.rgb=vColor.rgb*(light+.14+scatter*.57)+pigment*fluff;
        #elif defined(USE_MAP)
          vColor.rgb=vColor.rgb*(light+.15+scatter*.65)+pigment+shine*vec3(.135,.108,.071);
        #else
          float reach=smoothstep(.02,.52,weight);
          vec3 silver=vec3(.21,.184,.094)*shine*reach;
          vColor.rgb=vColor.rgb*(light+vec3(.24,.21,.085)*reach+.45*scatter)+pigment*reach+silver;
        #endif
        // Golden leaves have a dark, translucent underside. Only open
        // clusters on the perimeter see the whole patch of sky.
        float canopy=smoothstep(1.9,4.9,transformed.y);
        float branch=smoothstep(.38,2.29,length((transformed.xz-vec2(7.6,-.4))*vec2(.83,.61)));
        float canopyPatch=.76+.24*sin(position.x*1.5+position.z*1.1+sin(position.y*1.44));
        float exposure=mix(.76+.24*canopyPatch,.42+.30*branch+.26*canopyPatch+.1*backlit,canopy);
        vColor.rgb*=exposure*(1.-.35*pressure);
        vColor.rgb+=lightning*(.29+.69*incidence)*(.058+vColor.rgb)*vec3(.49,.83,1.34);
        if(clashGlow.w>.001){
          vec3 offset=clashGlow.xyz-transformed;
          float lamp=clashGlow.w/(1.+dot(offset,offset)*1.45);
          vColor.rgb+=vec3(1.25,.37,.075)*lamp*(.22+vColor.rgb);
        }
      `)
      .replace('#include <project_vertex>',`
        #include <project_vertex>
        #ifdef MEADOW
          nearFade=1.;
        #else
          // Give attached epiphytes the same near fade as their parent
          // branch. A low frond cannot remain hanging in the air by itself.
          float heightFade=smoothstep(.05,.29,position.y-groundHeight(position.xz));
          float closeDrape=1.-smoothstep(5.14,5.78,gl_Position.w);
          nearFade=1.-heightFade*max(keepViewClear*closeDrape,inFront(transformed.xz));
          #ifdef ORCHARD_CANOPY
            // The overhead crown frames the leap. Match the wood at the
            // top of the shot, keeping the sightline and near plane clear.
            vec2 ndc=gl_Position.xy/max(.01,gl_Position.w);
            float topEdge=smoothstep(.55,.75,ndc.y+.43*smoothstep(.48,.72,abs(ndc.x)));
            nearFade=mix(nearFade,1.,topEdge*smoothstep(2.,3.57,gl_Position.w));
          #endif
        #endif
      `)
    if(mat.map&&mat.alphaToCoverage){
      s.uniforms.multisample=multisample
      s.fragmentShader='uniform bool multisample;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`
        // Cut out empty texels on every quality level. On a multisampled
        // target the covered subsamples each keep their own surface depth.
        float edge=clamp(fwidth(diffuseColor.a)*.58,.12,.29);
        float coverage=smoothstep(.30-edge,.30+edge,diffuseColor.a);
        if(coverage<(multisample?.08:.5))discard;
        diffuseColor.a=multisample?coverage:1.;
      `)
    }else if(mat.map)s.fragmentShader='varying float nearFade;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`
      float edgeWidth=clamp(fwidth(diffuseColor.a)*.64,.18,.43);
      float leaf=smoothstep(.3-edgeWidth,.3+edgeWidth,diffuseColor.a);
      // The overlapping coronas share a single depth-writing draw.
      // Keep a nearly transparent rim from occluding darker leaves
      // behind it and leaving a bright outline against the sky.
      if(leaf<.24)discard;
      leaf=.63+.37*leaf;
      diffuseColor.a=leaf*nearFade;
      if(diffuseColor.a<.07)discard;
    `)
  }
  return mat
}
