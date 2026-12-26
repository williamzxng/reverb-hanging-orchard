import * as THREE from 'three'

// Shared tileable paint wear. Keeping the height and roughness channels
// aligned lets the top coat pool over shallow pits and bead on hard edges.
export function finishes(random){
  const n=256
  const paint=new Uint8Array(n*n*4),surface=new Uint8Array(n*n*4),thread=new Uint8Array(n*n*4)
  const {sin,cos,PI,min,max}=Math
  const byte=x=>min(255,max(0,x))
  for(let j=0;j<n;j++){
    const y=j*2*PI/n
    for(let i=0;i<n;i++){
      const x=i*2*PI/n,k=(j*n+i)*4
      const tide=sin(8*x+2*sin(5*y)+y)*cos(6*y+sin(x*9))
      const wear=.4*cos(x*15-y*18)+.3*sin(x*17+y*7)+tide
      const pit=wear+random()*1.4>2.19
      const grain=random()-.5
      const shade=byte(227+grain*34-26*wear-(pit?79:0))
      paint[k]=byte(shade+6)
      paint[k+1]=shade
      paint[k+2]=byte(shade-(pit?36:6))
      paint[k+3]=255
      surface[k]=byte(133+grain*21+wear*13-(pit?76:0))
      surface[k+1]=byte(163+63*tide+grain*25+(pit?78:0))
      surface[k+2]=byte(154+grain*17+wear*32)
      surface[k+3]=255
      const weft=(i+Math.floor(j/2))%3===0
      const fiber=202+grain*44+(weft?25:0)+10*tide
      thread[k]=thread[k+1]=thread[k+2]=byte(fiber)
      thread[k+3]=255
    }
  }
  for(let i=0;i<164;i++){
    const x=random()*n,y=random()*n,angle=random()*Math.PI
    const length=3+random()**3*24
    for(let j=0;j<length;j++){
      const k=4*(((x+j*cos(angle))&255)+n*((y+j*sin(angle))&255))
      const intensity=sin(PI*j/length)
      paint[k]*=1-.31*intensity
      paint[k+1]*=1-.37*intensity
      paint[k+2]*=1-.42*intensity
      surface[k]*=1-.45*intensity
      surface[k+1]=byte(surface[k+1]+.21*255*intensity)
    }
  }
  for(let i=0;i<176;i++){
    const x=random()*n,y=random()*n,r=.48+random()**2*1.74
    for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
      const k=4*(((x+a)&255)+n*((y+b)&255))
      const cap=1-(a*a+b*b)/(r*r)
      if(cap<=0)continue
      surface[k]=byte(surface[k]+70*cap)
      surface[k+1]=byte(96-35*cap)
      surface[k+2]=byte(160+81*cap)
    }
  }
  // Grime collects in small clusters. The broad stains survive minification
  // at the follow camera's distance while the chips resolve in close-up.
  function stain(x,y,r,strength,squash,target){
    const range=Math.ceil(r)
    for(let dy=-range;dy<=range;dy++)for(let dx=-range;dx<=range;dx++){
      const d=Math.sqrt(dx*dx*sq(squash)+dy*dy)/r
      if(d>=1)continue
      const k=4*(((x+dx)&255)+n*((y+dy)&255))
      const coverage=strength*min(1,(1-d)*2.3)*(.46+.54*random())
      target[k]*=1-coverage*.65
      target[k+1]*=1-coverage*.89
      target[k+2]*=1-coverage*.98
      if(target===paint){
        surface[k]=byte(surface[k]-33*coverage)
        surface[k+1]=byte(surface[k+1]+149*coverage)
      }
    }
  }
  function sq(x){return x*x}
  for(let i=0;i<54;i++){
    const x=random()*n,y=random()*n
    const target=i<38?paint:thread
    stain(x,y,6+random()*12,.31+random()*.29,1.13+random()*.55,target)
    for(let j=0;j<10;j++){
      const dx=random()*18-9,dy=random()*22-11
      stain(x+dx,y+dy,.75+random()**2*3.5,.92,1+random(),target)
    }
    if(i%3===0)stain(x,y-8,22,.41,7,target)
  }
  function tile(pixels){
    const texture=new THREE.DataTexture(pixels,n,n)
    texture.wrapS=texture.wrapT=THREE.RepeatWrapping
    texture.generateMipmaps=true
    texture.magFilter=THREE.LinearFilter
    texture.minFilter=THREE.LinearMipMapLinearFilter
    texture.needsUpdate=true
    return texture
  }
  const map=tile(paint),wet=tile(surface),cloth=tile(thread)
  const base={vertexColors:true,map,bumpMap:wet,roughnessMap:wet}
  const materials=[
    new THREE.MeshStandardMaterial({...base,metalness:.79,roughness:.51,bumpScale:.00049,envMapIntensity:1.14}),
    new THREE.MeshPhysicalMaterial({...base,metalness:.171,roughness:.56,bumpScale:.00037,envMapIntensity:1.09,
      clearcoat:.49,clearcoatRoughness:.24,clearcoatRoughnessMap:wet}),
    new THREE.MeshStandardMaterial({metalness:.015,roughness:.77,vertexColors:true,map:cloth,bumpMap:cloth,bumpScale:.00029}),
    new THREE.MeshStandardMaterial({...base,metalness:.76,roughness:.315,envMapIntensity:1.43,
      bumpScale:.000102})
  ]
  // Light scatters through the ivory face just under its clear coat. Preserve
  // grit and the dark inset around each fastener by using the actual albedo.
  materials[1].onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float skyFill=dot(normal,mat3(viewMatrix)*normalize(vec3(-.32,.91,.38)));
      float pale=smoothstep(.19,.68,diffuseColor.g);
      float occluded=1.-smoothstep(.01,.74,skyFill);
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(.855,.959,1.06)*
        (.06+.23*pale)*(.96-.31*occluded);
    `)
  }
  // A cold line of reflected sky holds on the two polished bevels as
  // the blade turns into shadow. Leave the central groove unlit.
  materials[3].onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      float honed=smoothstep(.29,.76,vColor.g);
      float graze=1.-abs(dot(normal,normalize(vViewPosition)));
      totalEmissiveRadiance+=vec3(.68,.84,1.)*(.044+honed*(.478+.61*graze*graze));
    `)
  }
  return materials
}

// Seed heads and curling leaves follow the cloth into every pleat. The
// second channel carries the long, irregular warp threads and rain marks.
let pattern
export function brocade(){
  if(pattern)return pattern
  const n=512, mask=new Uint8Array(n*n)
  const {cos,sin,max,min,PI}=Math
  function dab(x,y,r,strength=1){
    for(let i=Math.floor(x-r);i<=x+r;i++)for(let j=Math.floor(y-r);j<=y+r;j++){
      const d=Math.sqrt((x-i)**2+(y-j)**2)
      if(d>r)continue
      const index=(i&511)+(j&511)*n
      mask[index]=max(mask[index],Math.round(255*strength*min(1,r-d)))
    }
  }
  function line(points,width=1.8,strength=1){
    for(let i=0;i<points.length-1;i++){
      const a=points[max(0,i-1)],b=points[i],c=points[i+1],d=points[min(points.length-1,i+2)]
      const count=Math.ceil(Math.hypot(c[0]-b[0],c[1]-b[1])*1.5)
      for(let j=0;j<count;j++){
        const t=j/count,t2=t*t,t3=t2*t
        const value=k=>(b[k]*(2-5*t2+3*t3)+c[k]*(t+4*t2-3*t3)+a[k]*(-t+2*t2-t3)+d[k]*(-t2+t3))*.5
        dab(value(0),value(1),width+(b[2]||0)*(1-t)+(c[2]||0)*t,strength)
      }
    }
  }
  for(const center of [0,256]){
    for(const sign of [-1,1]){
      const ink=(points,w,strength)=>line(points.map(([x,y,r])=>[center+sign*x,y,r]),w,strength)
      ink([[1,121],[49,128],[87,158],[127,190]],1.6)
      ink([[2,140],[42,161,1],[81,225],[95,259],[83,282,1],[57,277],[58,260],[68,259],[70,265,3]],2)
      ink([[14,149],[40,177,4],[50,217,1],[39,234],[35,208,5],[14,149]],1.8,.69)
      ink([[21,153],[39,176],[70,181],[99,168,2],[93,151],[75,153,5],[87,157]],1.9)
      ink([[2,225],[12,249],[39,272,3],[46,324,1],[28,297,5],[7,269],[2,225]],1.4,.83)
      ink([[3,222],[33,232],[52,214,1],[31,221,3],[3,222]],1.3)
      ink([[56,310],[79,295,3],[114,298,1],[95,307,3],[56,310]],1.5,.64)
      ink([[79,215],[109,196,2],[127,208],[111,207,2],[79,215]],1.9)
      ink([[20,336],[44,348,1],[56,366],[39,363,3],[20,336]],1.45,.78)
      ink([[16,330],[8,365],[23,386],[22,416,2]],1.45,.49)
      for(let i=0;i<9;i++){
        const a=i*.62,x=68+22*cos(a),y=266+20*sin(a)
        dab(center+x*sign,y,2.26,.9)
      }
      for(let i=0;i<6;i++)dab(center+sign*(72+i*6),364-i*7,2.8-i*.16,.74)
    }
    line([[center,141],[center-7,188,2],[center,241,1],[center+8,316],[center,354,2],[center,404]],2.5)
    dab(center,181,9,.77)
    dab(center,395,5,.71)
  }
  for(let x=0;x<n;x++){
    const curve=99+6*sin(x*PI/64)+2*sin(x*PI/16)
    dab(x,curve,1.8,.95)
    if(x%11<5)dab(x,curve-6,1.4,.78)
    if(x%64===0)dab(x,curve+10,3.6,.93)
  }
  let seed=172349
  const strips=new Uint8Array(n*n*2)
  for(let i=0;i<n*n;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const x=i%n,y=i>>9
    const wind=sin(.29*x+.02*y)*cos(.13*x-.011*y)
    const slub=sin(x*1.62+.92*wind)+.7*cos(.62*x-.01*y)+.32*sin(1.24*y+.7*x)
    const thread=seed/4294967296
    const weather=sin(.117*x+.048*y+wind)*cos(.18*y-.053*x)+.63*sin(.24*x+.31*y)
    const faded=.12+.37*thread+.37*weather+.17*wind
    strips[2*i]=min(255,mask[i]*max(0,faded)+max(0,weather+.93*thread-1.02)*32)
    strips[2*i+1]=min(255,max(0,127+26*slub+41*wind+43*(thread-.5)))
  }
  pattern=new THREE.DataTexture(strips,n,n,THREE.RGFormat)
  pattern.wrapS=pattern.wrapT=THREE.RepeatWrapping
  pattern.generateMipmaps=true
  pattern.magFilter=THREE.LinearFilter
  pattern.minFilter=THREE.LinearMipMapLinearFilter
  pattern.needsUpdate=true
  return pattern
}
