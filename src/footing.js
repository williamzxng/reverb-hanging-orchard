import {Vector3,MathUtils} from 'three'

const {sin,abs,max,min,floor}=Math
const {smoothstep:smooth}=MathUtils

// A few texture taps per footfall avoid GPU readback and keep both the
// sound and the displaced water local to the visible material. This follows
// the puddle pass in paving.js at deck height, ignoring sub-pixel cracks.
function texel({data,width:w,height:h},u,v,n,out){
  const x=(u-floor(u))*w-.5,y=(v-floor(v))*h-.5
  const ix=floor(x),iy=floor(y),s=x-ix,t=y-iy
  const left=(w+ix)%w*n,right=(ix+1)%w*n
  const a=(h+iy)%h*w*n,b=(iy+1)%h*w*n
  for(let i=0;i<n;i++){
    const top=(1-s)*data[a+left+i]+s*data[a+right+i]
    const bottom=(1-s)*data[b+left+i]+s*data[b+right+i]
    out[i]=((1-t)*top+t*bottom)/255
  }
}
export function floorSample({grain,growth}){
  const [roots,chips,grit,cracks,wash,n]=Array.from({length:6},()=>new Float32Array(4))
  const surface={water:0,mud:0,plants:0,metal:0,speed:0}
  return (x,z,rain=1,speed=0)=>{
    texel(growth.image,x/20+.5,z/40+.5,1,roots)
    texel(grain.image,x*.67,z*.67,4,chips)
    texel(grain.image,x*1.35+.21,z*1.35+.65,4,grit)
    texel(grain.image,x*.214+.35,z*.066+.11,4,cracks)
    texel(grain.image,x*.31-z*.22,x*.22+z*.31,4,wash)
    const scour=i=>.24*(cracks[i]-.5)+.112*(wash[i]-.5)+.045*(chips[i+1]-.5)
    texel(grain.image,(x+scour(0))*.107,(z+scour(1))*.107,4,n)
    const rail=abs(x-.065*sin(.25*z-.4))-(2.95+.085*sin(.16*z+.6))
    const moss=max(smooth(rail*.7+.74*cracks[0]+.28*n[2]+.41*chips[2]+.12*grit[3],.28,.88),roots[0]**2*.86)
    const channel=.049*sin(.69*z-.31*x+1.2*n[1])+.047*(cracks[1]-.5)
    const rut=smooth(.57*cracks[2]+.43*wash[0],.45,.86)
    const pool=.48*n[0]+.295*n[1]+.151*n[2]+.074*n[3]+.126*(chips[1]-.5)+.075*(grit[2]-.5)
      +channel+(.071+.027*rut)*min(1,rain*.54)+.072*(wash[2]-.5)
    const rim=1-smooth(abs(pool-.523),.009,.089)
    const bank=rim*smooth(.45*wash[0]+.31*wash[1]+.24*chips[0],.29,.67)
    const silt=.39*cracks[0]+.32*cracks[1]+.16*cracks[2]+.13*cracks[3]+.13*chips[0]+.13*grit[1]
    surface.plants=max(roots[0],moss*.63)
    surface.metal=1-smooth(abs(rail),.083,.189)
    surface.water=smooth(pool-.024*bank*(.38+.54*wash[2]+.42*wash[3]),.495,.575)*(1-moss)*(1-surface.metal)
    surface.mud=smooth(silt+.071*(pool-.5)+.193*roots[0]+.13*rim,.552,.731)*(1-surface.metal)
    surface.speed=speed
    return surface
  }
}

export function createFooting(orchard,reed,king){
  const read=floorSample(orchard),at=new Vector3()
  const boots=['L','R'].map(side=>reed.root.getObjectByName('Reed • '+side+' foot'))
  const treads=['Left','Right'].map(side=>king.root.getObjectByName(side+' ankle'))
  return (name,side,rain,duel)=>{
    if(name!=='step'&&name!=='tread'&&name!=='plant'&&name!=='land'&&name!=='roll')return
    const mech=name==='tread',body=mech?duel.b:duel.p
    const foot=mech?treads[side]:boots[side??1]
    foot.getWorldPosition(at)
    return read(at.x,at.z,rain,body.speed)
  }
}
