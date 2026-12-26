// Angles measured east of the station's northbound line. The missing sector
// behind the King is intentional. It lets the eye track his first jump.
const landmarks = [
  // azimuth, distance from station, core height, frontage, lean, crown
  [-149,392,114,34,-.19,2],[-137,487,188,37,.038,0],
  [-122,306,83,30,.03,1],[-101,358,109,31,.21,0],[-97,423,157,47,-.08,1],
  [-83,444,112,33,.015,2],[-62,330,91,28,-.04,0],
  [-47.5,392,140,32,.19,2],[-39,435,158,36,.063,0],
  [-34,338,85,31,-.026,1],[-26.5,358,92,35,-.12,0],
  [-22,441,74,28,.05,2],
  [20,374,111,35,.12,1],[26,516,158,36,-.17,2],
  [43,343,77,27,.06,0],[66,329,112,37,.09,2],[75,458,173,39,.005,1],
  [118,337,85,27,-.18,0],[130,443,118,32,-.03,1],
  [151,538,155,39,.05,2],[166,378,106,33,-.16,0],
  [177,421,72,26,.05,2]
]

const {sin,cos,PI,abs,max,min,floor,round}=Math
const rad=PI/180
const polar=(a,r,h)=>[r*sin(a*rad),h,-r*cos(a*rad)]
const which=a=>floor(((a+360)%360)/45)

// Facades are stepped in plan as well as elevation. The fragments behind
// the cut edge are a second, darker wall, open service bays and roof struts.
// All join the existing compass batches, including the lightest setting.
export function buildLostCity({sector,solid,beam,color,stats,roof}){
  let seed=330945+sector*4447
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const r=(a,b)=>a+(b-a)*rnd()
  const slate=color(0x455057), shadow=color(0x283033)
  const steel=color(0x534c41),panel=color(0x81725c),cap=color(0x69665c)
  const cc=[0x485756,0x596667,0x72685e,0x586258,0x4d5659,0x616b62,0x4b5454]
  function ruin(az,radius,h,w,lean,design=-1){
    const [x,,z]=polar(az,radius,0)
    const ink=color(cc[floor(rnd()*cc.length)],r(.82,1.24))
    const pro=design>=0
    const heading=-az*rad+r(-.51,.51)
    const c=cos(heading),s=sin(heading),d=w*r(.51,.98)
    const shift=(v,y,t)=>[x+c*v+s*t+lean*y*cos(az*rad), y, z-s*v+c*t+lean*y*sin(az*rad)]
    function mass(left,right,front,back,base,top,material,glazed=0,fracture=0){
      const corners=[[left,front],[right,front],[right,back],[left,back]]
      const bottom=corners.map(([a,b])=>shift(a,base,b))
      const upper=corners.map(([a,b],i)=>shift(a,top+fracture*[.11,-.55,-.91,.38][i],b))
      const floors=max(1,round((top-base)/3.14))
      for(let i=0;i<4;i++){
        const j=(i+1)%4
        const width=(i%2===0?right-left:front-back)
        solid.face(bottom[i],bottom[j],upper[j],upper[i],material.clone().multiplyScalar([.62,1,.47,.81][i]),
          glazed?5:4,max(1,round(width/2.13)),floors,glazed?.39:.8)
      }
      solid.face(...upper,material,4)
      if(base>0)solid.face(...bottom,shadow,4)
    }
    // Setbacks split the facade and chip through the top third. Restrict
    // exposed interior floors to the recognizable large structures.
    const breakY=h*(pro?.69:r(.57,.92))
    const axis=w*r(-.15,.1),peak=pro?h*.15:min(r(2,11),(h-breakY)*.82)
    mass(-.5*w,.5*w,.52*d,-.48*d,-45,breakY,ink,1)
    mass(-w*.49,axis,d*.49,-.46*d,breakY-.71,h-peak*.21,ink,1,peak*.49)
    mass(axis,.49*w,d*.26,-.46*d,breakY-1,h-peak*r(.49,.92),ink,1,-.53*peak)
    mass(-.14*w,.18*w,.15*d,-.56*d,breakY-.39,h+peak*.38,slate,0,peak*.19)
    stats.towers++
    // Planter roots sit in the actual roof cuts. Carry them in the
    // existing forest batches so no distant tower needs its own draw.
    if(radius<469&&abs(az)>11&&(pro||sin(az*2.56)>.39)){
      const width=min(6.7,w*.176)
      roof(shift(-.31*w,h-.23*peak,.47*d),width,.52*w)
      if(pro){
        roof(shift(-.47*w,h-.19*peak,.32*d),width*.72,.27*w)
        roof(shift(.28*w,breakY+.83,d*.52),width*1.22,.64*w)
        if(cos(az*2.3)<.36)roof(shift(.09*w,breakY+4.1,d*.52),width*.79,.33*w)
      }
    }
    if(!pro){
      if(h>48){
        const v=r(-.31,.12)*w
        beam(shift(v,breakY,.07*d),shift(v,1.16*h,.07*d),1.1,1,steel)
      }
      return
    }
    stats.spires++
    const slab=(u,v,t,height,span,metal=cap)=>mass(u*w,v*w,.51*d,t*d,height,height+span,metal)
    const brace=(a,b,width,metal=steel)=>beam(shift(...a),shift(...b),width,width,metal)
    // Horizontal stripes of intact concrete, a few exposed columns and
    // the stair core below the break. Windows are filtered in the shader.
    slab(-.5,.51,-.5,breakY-.46,1.11)
    for(const x of [-.46,.48]){
      brace([x*w,0,.516*d],[x*w,breakY,.516*d],w*.046,slate)
    }
    for(let i=0;i<3;i++){
      const y=breakY+i*3.58
      slab(-.09,.49-i*.095,.174,y,.57,i===0?steel:ink)
    }
    for(const x of [.14,.31,.46]){
      brace([x*w,breakY,.47*d],[x*w,h-r(.43,1.44)*peak,.47*d],.59,steel)
    }
    // Some buildings lost whole rooms and their cladding. Leave the
    // outer floor stubs suspended on the remaining service pylons.
    const wing=design===2?1:-1
    const strut=w*wing*.636,slot=d*.35,open=h*.553
    const end=h*(.916+.076*sin(az*17))
    const detail=solid.mark()
    brace([strut,open,slot],[strut,end,slot],.93,slate)
    for(let j=0;j<5;j++){
      const y=open+(end-open)*j/5
      const left=shift(w*wing*.434,y,-.37*d)
      const right=shift((1.03+.09*cos(az+2*j))*strut,y,-.384*d)
      const front=shift(1.11*strut,y,slot+.75)
      solid.face(left,right,front,shift(w*wing*.434,y,slot+.75),ink,4)
      brace([w*wing*.426,y,slot],[strut*1.13,y,slot],.86,j%2?ink:slate)
    }
    brace([w*wing*.46,open-8,slot],[strut,open,slot],1.4)
    solid.trim(detail)
    if(design===0){
      // Thin crown with an exposed lift mechanism above the missing floors.
      const a=-w*.39,b=-w*.11
      const roof=h+peak*1.03
      mass(a-.6,b+.5,d*.04,-.45*d,h*.81,roof-3,ink,0,peak*.45)
      brace([a,h*.83,0],[a,roof+peak*.21,0],1.38,panel)
      brace([b,h*.9,0],[b,roof+peak*.78,0],1.19,slate)
      brace([a,roof,0],[b,roof-3,0],.89)
      brace([b,roof-4,0],[b+2,roof+peak*1.19,0],.57)
      brace([w*.32,h*.7,-2],[w*.35,h+peak*.22,-2],.83)
      brace([w*.13,h*.91,0],[w*.44,h+peak*.046,-1],1.4)
    }else if(design===1){
      // Two opposed vertical shards joined by a failing sky lobby.
      const a=w*-.419,b=w*.306
      const high=h+peak*1.38,low=h+peak*.684
      mass(a-2,a+w*.19,d*.37,-.39*d,h*.84,high,cap,1,peak*.93)
      mass(b-w*.11,b+3,d*.41,-.41*d,h*.66,low,slate,0,-peak*.67)
      // The taller shard shelters a wet seam on the lower stair core.
      roof(shift(b-w*.041,low,d*.429),w*.143,w*.59)
      for(let j=0;j<3;j++){
        const y=low-4.6*j-1.1
        brace([b-w*.12,y,d*.419],[b+3.14,y,d*.419],j?.51:.84,cap)
      }
      for(const j of [0,.51]){
        const y=h+peak*(.29+j)
        brace([a,y,.27*d],[b,y-1,.27*d],j?1.12:2.31)
      }
      brace([a,h,.27*d],[b,h+peak*.77,.27*d],1.29)
      brace([a,high-6,0],[a-1,high+9,0],1)
      brace([b,low-7,0],[b+.39,low+11,0],.83)
    }else{
      // Top deck slumping into the ravine. Its bent trusses leave long,
      // irregular holes between two cantilevered lengths of ironwork.
      const a=-.37*w,tip=.56*w,high=h+peak*.86
      brace([a,h*.76,d*.3],[a,high+4,d*.3],1.7,cap)
      brace([a,high,d*.3],[tip,h+peak*.086,d*.3],2.08,ink)
      brace([a,high-5,d*.3],[tip,h+peak*.086-4,d*.3],1.2)
      for(let i=0;i<5;i++){
        const x=a+(tip-a)*i/5,y=high-peak*.774*i/5
        brace([x,y,d*.3],[x+3.4,y-5,d*.3],.74)
      }
      brace([tip*.84,h*.71,0],[tip,h+peak*.35,d*.3],1.4,panel)
      brace([a,high-4,1],[a-6,high+13,1],.8)
    }
  }
  // Two overlapping districts with broad, low passes between their ridges.
  for(let ring=0;ring<2;ring++){
    const n=ring?14:11
    for(let i=0;i<n;i++){
      let a=(sector+(i+r(.23,.77))/n)*45
      if(a>180)a-=360
      const radius=ring?r(421,589):r(302,423)
      if(landmarks.some(([angle,meters])=>abs(a-angle)*rad*radius<27&&abs(radius-meters)<32))continue
      const density=.52+.19*sin(a*.125)+.164*cos(a*.23)+.104*sin(a*.52)
      const pass=min(1,max(0,(abs(a+2)-8)/13))
      const h=(ring?1.23:.86)*(33+density*r(43,99))*(.28+.72*pass)
      ruin(a,radius,h,r(12,26),rnd()<.28?r(-.28,.26):r(-.035,.052))
    }
  }
  for(const site of landmarks)if(which(site[0])===sector)ruin(...site)
  // Beyond the first two neighbourhoods, carry the drowned city up to
  // the broken ridge. Narrow cores catch light through the sky gaps
  // beside the east cascade and through the high portal. The middle
  // stays low for the King's face and the first airborne silhouette.
  for(const site of [
    [-17.7,514,116,41,.054],[-15.6,602,157,33,.14],[-12.1,556,92,29,-.07],
    [-8.6,486,81,23,.13],[-5.7,541,79,19,-.09],[.03,529,89,24,.18],
    [4.8,571,124,39,.17],[9.6,612,142,31,-.074,0],[11.2,563,118,29,.012],
    [81,578,129,31,-.11],[86,497,87,32,.2],[89,583,112,27,-.017],
    [92,469,102,29,.16,2],[96.7,535,112,27,-.1],[100.4,569,107,47,-.037]
  ])if(which(site[0])===sector)ruin(...site)

  // Suspended freight lines have buckled and fallen between pylons.
  // All decks have a real gap, with a line of slack catenary above.
  function link(l,r,width){
    const a=polar(...l),b=polar(...r)
    const p=(t,y=0)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+y,b[2]*t+a[2]*(1-t)]
    const n=14
    for(let j=0;j<n;j++){
      const t=j/n,u=(j+1)/n
      const cable=v=>p(v,13.-4*v*(1-v)*18)
      beam(cable(t),cable(u),.43,.43,steel)
      if(j===6||j===7)continue
      const h=j===5?-12:0,k=j===8?-23:0
      beam(p(t,k),p(u,h),width,2.18,slate)
      beam(p(t,k-3),p(u,h-3),width,.72,steel)
      beam(p(t,k-3),p(u,h),.82,.82,steel)
      if(j%2===0&&j!==8){
        beam(p(t,-99),p(t,-2),2.14,2.14,cap)
        beam(p(t,-12),p(t+1.04/n,-1),1.31,1.31,slate)
        if(j===0||j===12)beam(p(t,-2),cable(t),.76,.76,steel)
      }
    }
    beam(p(1,-98),p(1,15),2.5,2.5,cap)
    stats.brokenLines++
  }
  for(const args of [
    [[-34,338,63],[-8,302,39],5],[[18,343,48],[43,343,58],5.2],
    [[68,335,44],[106,336,31],4.4],[[132,329,52],[166,378,56],5.3],
    [[-148,301,43],[-126,305,32],4.7],[[-123,305,37],[-97,356,54],5.3],
    [[-82,332,46],[-51,359,42],4.8]
  ])if(which(args[0][0])===sector)link(...args)

  // The industrial rim predates the skyscrapers. Split cooling drums,
  // a bent freight derrick and ribs left standing after a roof collapse
  // give each arc of the skyline a shorter, more legible foreground.
  function works(a,r,h,radial,tilt,hand){
    const [x,,z]=polar(a,r,0)
    const c=cos(a*rad),s=sin(a*rad)
    const v=(u,y,t)=>[x+(hand*u+tilt*y)*c-t*s,y,z+(hand*u+tilt*y)*s+t*c]
    const line=(a,b,w,col=steel)=>beam(v(...a),v(...b),w,w,col)
    const n=14,angle=j=>2*PI*j/n
    const at=(j,y,gain=1)=>v(radial*gain*cos(angle(j)),y,radial*gain*sin(angle(j)))
    const split=h*.69
    for(let j=0;j<n;j++){
      const rise=h-(.56+.43*sin(2.11*j+a))*7.8
      const front=sin(angle(j+.5))
      const ink=(j%3?panel:slate).clone().multiplyScalar(.62+.39*cos(angle(j)+.41))
      solid.face(at(j,-46,1.33),at(j+1,-46,1.33),at(j+1,split,.83),at(j,split,.83),ink,5,4,26,.52)
      if(j%2===0)beam(at(j,0,1.21),at(j,split,.9),1.83,1.87,ink)
      const left=at(j,split,.83),right=at(j+1,split,.83)
      const up=at(j,rise),next=at(j+1,rise)
      beam(left,right,1.86,2.7,cap)
      if(j!==4)beam(left,up,1.15,1.14,ink)
      if((j<2||j>5)&&j%5!==0){
        solid.face(left,right,next,up,ink,4,2,3,.54)
        beam(up,next,2.22,1.25,slate)
      }else if(j!==4&&front>.06){
        beam(left,next,.87,.78,cap)
      }
      if(j%3!==1)beam(at(j,h-1,1.18),at(j+1,h-1,1.18),3.7,1.41,cap)
      if(j%3===0)beam(at(j,h-13,.862),at(j,h+1.23,1.22),1.06,1.03,steel)
    }
    // A leaning shaft piercing the remains of the upper ring.
    line([0,split-3,0],[1,h+8,0],radial*.61,slate)
    line([-3,split,1],[-3,h+3,1],2.3,panel)
    line([2,h+7,0],[3,h+20,0],.78)
    // The remains of an unbalanced truss. Its near chord hangs lower
    // than the surviving cable anchor on the drum.
    const root=radial*.61
    const span=(i,d=0)=>[root+i*4.1,h+4-i*1.65-i*i*.073+d,4]
    line([root,split,4],[root,h+11,4],1.73,slate)
    line(span(0),span(7),1.42,cap)
    line(span(0,-4),span(6,-5),1.24,steel)
    for(let i=0;i<6;i++){
      line(span(i,i%2?-4:0),span(i+1,i%2?0:-4),.69,steel)
    }
    line([root,h+10,4],span(6),.48)
    line(span(6,-5),span(6,-11),.51)
    stats.coolingDrums++
  }
  for(const site of [
    [-30.2,247,56,11.3,-.077,1],[-73,268,68,14.1,.026,-1],
    [-118,249,54,13.7,.151,1],[24.2,268,67,10.3,-.16,-1],
    [109,256,72,12.3,.039,1],[155,269,52,15.6,.08,1]
  ])if(which(site[0])===sector)works(...site)

  // The return view opens onto a second ridge beyond the transfer hall.
  for(const site of [
    [157,452,132,29,.084],[170,405,97,25,-.18],[172,483,139,43,.017,0],
    [-179,364,64,25,-.03],[-170,444,113,35,-.127,1],[-165,325,71,24,.15],
    [-157,508,108,32,-.04],[-142.3,379,79,29,-.163]
  ])if(which(site[0])===sector)ruin(...site)
}
