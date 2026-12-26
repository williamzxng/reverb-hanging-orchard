import * as THREE from 'three'

// One repeating metric map for all the mechanical parts. Keep the largest
// corrosion patches broad enough to read from the approach camera.
function weatherMap() {
  let seed=0x4a331
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const size=512, data=new Uint8Array(size*size*4)
  const grid=Float32Array.from({length:65536},rand)
  const clamp=x=>Math.max(0,Math.min(1,x))
  const smooth=x=>x*x*(3-2*x)
  const noise=(x,y,w,h=w)=>{
    const u=x*w/size, v=y*h/size
    const a=u|0, b=v|0, s=smooth(u-a), t=smooth(v-b)
    const x0=a%w, x1=(a+1)%w, y0=256*(b%h), y1=256*((b+1)%h)
    return (1-t)*(grid[x0+y0]*(1-s)+grid[x1+y0]*s)+t*(grid[x0+y1]*(1-s)+grid[x1+y1]*s)
  }
  for(let i=0;i<size*size;i++) {
    const x=i%size,y=i>>9
    const grain=rand()
    const large=noise(x,y,9), oxide=noise(x,y,32), grit=noise(x,y,125)
    const run=noise(x,y,112,8), drip=noise(x,y,242,9)
    const m=large*.19+oxide*.303+grit*.301+noise(x,y,246)*.144+grain*.062
    data[i*4]=255*clamp(.51*large+.17*oxide+.21*run+.11*grain)
    data[i*4+1]=255*clamp(.5+2.34*(m-.51))
    data[i*4+2]=255*clamp(.15+.42*run+.28*drip+.15*grain)
    data[i*4+3]=255*clamp(grain*.37+.39*grit+.24*large)
  }
  // Fine impact gouges, with a bright metal edge and occasional deep oxide.
  for(let i=0;i<580;i++) {
    let x=rand()*size,y=rand()*size
    const angle=rand()*Math.PI, dx=Math.cos(angle),dy=Math.sin(angle)
    const len=2+rand()**3*31
    for(let j=0;j<len;j++) {
      const k=4*(((x|0)&511)+size*((y|0)&511))
      if(rand()<.91) {
        data[k+1]=Math.max(data[k+1],200+(rand()*55|0))
        data[k+3]=rand()*82
      }
      x+=dx
      y+=dy
    }
  }
  const map=new THREE.DataTexture(data,size,size)
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  map.magFilter=THREE.LinearFilter
  map.minFilter=THREE.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  return map
}

// The flags come from the actual part, so hydraulic rods remain polished while
// seams collect rust, worn plate edges glint and rain darkens damaged enamel.
export function enamel() {
  const m=new THREE.MeshStandardMaterial({map:weatherMap(),metalness:.52,roughness:.34,vertexColors:true})
  m.customProgramCacheKey=()=> 'sump-king-weathered-steel-9'
  m.onBeforeCompile=shader=>{
    shader.vertexShader='attribute vec2 finishData; varying vec2 finishType; varying vec3 partPos;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        finishType=finishData;
        partPos=position;
      `)
    shader.fragmentShader='varying vec2 finishType; varying vec3 partPos;\n'+shader.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float paintPart=1.-step(.5,abs(finishType.x));
        float fungus=step(6.5,finishType.x);
        float rubberPart=1.-step(.5,abs(finishType.x-1.))+fungus;
        float chromePart=1.-step(.5,abs(finishType.x-2.));
        float copperPart=1.-step(.5,abs(finishType.x-3.));
        float rimWear=finishType.y;
        // Broad runoff on enamel. Finer, rotated pits on the small joint
        // castings and brass. Break the shared origin of the cylinder UVs.
        float hardware=step(.5,finishType.x)*(1.-step(4.5,finishType.x));
        vec2 local=mix(vMapUv,vec2(partPos.x+.42*partPos.z,partPos.y-.39*partPos.x),.47*hardware);
        vec2 offset=vec2(.271,.47)*finishType.x;
        vec4 age=texture2D(map,local*(.87+hardware*.99+copperPart*.45)+offset);
        vec4 pat=texture2D(map,vec2(.021,.473)+vec2(partPos.y-.41*partPos.x,partPos.z+.65*partPos.x)*(1.36+hardware*1.74)+offset.yx);
        float stripes=0.;
        if(finishType.x>4.5 && finishType.x<6.5){
          paintPart=1.;
          // Stencilled diagonals follow the folded left shoulder. The lower ram
          // uses two axial stripes in cylindrical coordinates.
          // The two outer plates were stencilled from opposite faces.
          // Flip the rake behind the crown so both read uphill in elevation.
          float shoulder=partPos.z>0.
            ? partPos.x-.968*partPos.y+.088*partPos.z-.839
            : partPos.x+.968*partPos.y+.088*partPos.z-1.065;
          float forearm=.24*atan(partPos.z,partPos.x);
          float band=finishType.x<5.5 ? shoulder : forearm-.303;
          float space=finishType.x<5.5 ? .152 : .12;
          float dist=abs(abs(band)-space*.5);
          float aa=clamp(fwidth(band),.002,.045);
          float bandWidth=finishType.x<5.5?.044:.037;
          stripes=1.-smoothstep(bandWidth-aa,bandWidth+aa,dist);
          if(finishType.x<5.5) {
            // On the turned side panel, stencil along the depth of the shell.
            float side=partPos.y+.61*partPos.z-.216;
            float narrow=abs(abs(side)-.061);
            float blur=clamp(fwidth(side),.002,.038);
            float scuff=.078*(age.b-.5);
            float outer=(1.-smoothstep(.034-blur,.034+blur,narrow))
              *smoothstep(1.196,1.231,partPos.x+scuff)
              *(1.-smoothstep(.204,.254,abs(partPos.z-.042)+scuff));
            stripes*=smoothstep(.09,.16,abs(partPos.z)+scuff)
              *(1.-smoothstep(1.106,1.16,partPos.x+scuff));
            stripes=max(stripes,outer);
          }
          stripes*=1.-smoothstep(.508,.658,.71*pat.g+.29*age.b);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.89,.481,.042)*(.62+.57*pat.r),stripes);
        }
        float runoff=smoothstep(.564,.737,age.b)*(.45+.55*pat.r);
        float corrosion=clamp(.55*age.g+.23*pat.g+.22*age.r+rimWear*.211+.119*runoff-.047*hardware-.075*copperPart,0.,1.);
        float dirt=clamp(.49*pat.r+.27*age.r+.24*age.b,0.,1.);
        float shade=smoothstep(-.33,.157,partPos.y);
        float wash=smoothstep(.465,.605,dirt);
        float grime=smoothstep(.514,.665,age.g*.6+.4*pat.r);
        float eligible=1.-rubberPart-.86*chromePart;
        float wear=smoothstep(.648,.734,corrosion)*eligible;
        float rust=smoothstep(.696,.854,corrosion);
        float wet=smoothstep(.195,.76,.44*pat.r+.56*age.b);
        vec3 exposed=mix(vec3(.292,.135,.056),vec3(.084,.038,.019),rust);
        exposed=mix(exposed,vec3(.282,.218,.138),rimWear*(1.-rust));
        vec3 dye=diffuseColor.rgb*clamp(.42+age.r*1.03+.17*age.b+.11*pat.a,.61,1.48);
        dye*=1.-.11*wet;
        dye*=1.-.18*rimWear*(1.-smoothstep(.42,.72,age.g));
        dye*=mix(.74,1.,shade);
        dye*=mix(1.,.746+.351*wash-.28*grime,paintPart);
        dye=mix(dye,vec3(.123,.037,.011),paintPart*runoff*(.569+.296*grime));
        dye=mix(dye,vec3(.054,.021,.011),.31*grime*eligible*(.51+.49*rimWear));
        dye*=1.-.42*smoothstep(.594,.692,corrosion)*eligible*(1.-wear);
        // Cold enamel stays legible under the canopy. Keep the leading
        // edges pale and leave the rubber seals and pits in deep shade.
        vec3 clearPaint=vec3(1.23,1.35,1.46);
        vec3 enamelLift=mix(clearPaint,vec3(1.13,1.09,1.),stripes);
        dye*=mix(vec3(1.),enamelLift,paintPart*(1.-grime*.63));
        dye*=1.+.24*chromePart+.14*copperPart;
        exposed*=1.19-.256*rust;
        diffuseColor.rgb=mix(dye,exposed,wear);
        diffuseColor.rgb*=mix(1.,.56+.34*pat.r,fungus);
        float normalHeight=.00052*(age.a-.5)+.00042*(pat.r-.5)-.00106*wear;
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=clamp(.482-.17*wet+.14*(.5-pat.b)+wear*(.076+.196*rust)-.108*chromePart+.18*rubberPart+.048*paintPart,.143,.77);
        roughnessFactor=mix(roughnessFactor,.89,fungus);
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor=clamp(.72-.296*paintPart+.132*chromePart+.067*copperPart-.69*rubberPart+.158*wear-.362*wear*rust,.03,.91);
      `)
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec3 ax=dFdx(-vViewPosition),ay=dFdy(-vViewPosition);
        vec3 bx=cross(ay,normal),by=cross(normal,ax);
        float det=dot(ax,bx);
        vec3 slope=sign(det)*(dFdx(normalHeight)*bx+dFdy(normalHeight)*by)/max(.000001,abs(det));
        float proximity=1.-smoothstep(5.,15.,length(vViewPosition));
        normal=normalize(normal-proximity*slope*(1.-.77*chromePart)/(1.+3.*length(slope)));
      `)
      .replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        // Narrow reflection along the cold upper side of each casting.
        // The broken outline stays separate from the ochre vegetation.
        float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        float light=smoothstep(-.42,.65,dot(normal,mat3(viewMatrix)*vec3(-.58,.61,.39)));
        totalEmissiveRadiance+=vec3(.142,.194,.237)*rim*rim*
          (.16+.84*light)*eligible*(.56+.44*pat.r);
      `)
  }
  return m
}
