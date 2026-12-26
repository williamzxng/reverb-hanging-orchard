// An upstream sheet parts around a central fin. One branch falls straight
// through to the river, the other strikes a projection and spills off it.
// Local x is along the lip, y is downhill, and z is out into the gorge.
export function cataract({solid,falls,beam,ivy,tree,crown,color,slate,forest,r,sprayBeds},at,height,w,sign){
  const {sin,cos,sqrt,min,max,floor}=Math
  const p=(x,y,z)=>at(sign*x,y,z)
  const pct=(lo,hi,t)=>lo+(hi-lo)*t
  const moss=forest(),dark=slate().multiplyScalar(.48)
  // Both the rock and its overflow follow the same eroded sill.
  const sill=(x,y)=>.28*sin(.83*x+.39*height+.63*y)+.107*cos(2.41*x+y)
  function bush(a,h){
    const depth=h*r(.47,.92),leaf=forest()
    const drought=sin(a[0]*.63+a[2]*.71)+.53*sin(1.16*a[1])
    if(drought>.68)leaf.lerp(color(drought>1?0xa56429:0xba8d38),.78)
    crown(...a,h,depth,leaf,true)
  }
  // Flood-killed saplings catch on the projecting rocks. Their broken
  // leaders lean out over the spray. Taper the branches into pale ends.
  function snag(x,y,z,h,lean){
    const bark=color(0x4b372b),bone=color(0xad9267)
    const twist=sin(height+x+z),flip=lean<0?-1:1
    lean+=.14*twist
    const fork=(dx,t,d)=>p(x+h*(lean*t+flip*dx),y+t*h,z+h*(.14*t+d))
    const root=fork(0,-.08,0),knee=fork(.063,.28+.1*twist,.045)
    const crook=fork(.032*twist,.53,-.022)
    const joint=fork(.073,.69+.09*twist,.031),tip=fork(.019,.86+.14*twist,.061)
    const limb=(a,b,w,taper=.61,paint=bark)=>beam(a,b,h*w,h*w*.84,paint,taper)
    limb(root,knee,.071)
    limb(knee,crook,.049,.81)
    limb(crook,joint,.043)
    limb(joint,tip,.023,.52,bone)
    for(const [base,s,lift] of [[knee,1,.39],[crook,-1,.57],[joint,1,.82]]){
      const phase=sin(x*1.72+z*.38+lift*12),t=lift+twist*.069
      const elbow=fork(s*(.154+.05*phase),t+.032,-s*.09)
      const twig=fork(s*(.226+.12*phase),t+.14+.064*phase,s*.026)
      const end=fork(s*(.407-.122*lift+.083*phase),t+.244-.023*phase,-s*.055)
      limb(base,elbow,.026)
      limb(elbow,twig,.018)
      limb(twig,end,.011,.38,bone)
      const stub=fork(s*.252,t+.041,-s*.18)
      limb(elbow,stub,.014,.49)
      limb(stub,fork(s*.352,t+.127,-s*.29),.008,.33,bone)
      limb(twig,fork(s*(.25+.15*phase),t+.241,s*.11),.012,.33,bone)
      limb(stub,fork(s*.291,t+.062,-s*.36),.009,.43)
      limb(end,fork(s*(.43+.08*phase),t+.228,.021),.009,.41)
      limb(end,fork(s*(.32+.05*phase),t+.29,.004),.009,.34,bone)
    }
  }
  // Under the curtain, the overhang is undercut into faceted ribs. Short,
  // slanted ledges hold tufts of vegetation and hide the second pool.
  function shelf(mid,span,top,reach,depth,steps,cut){
    let previous
    const back=reach-depth
    for(let i=0;i<=steps;i++){
      const u=i/steps, x=mid+span*(u-.5)
      const brow=top+(cut?sill(x,top)-.16:r(-.15,.74)),front=reach+r(-.16,.14)
      const fault=r(-.73,.21),chisel=r(.21,.75)
      const v=[
        p(x,-height-.3,front+fault+.31),
        p(x,brow-(height+brow)*r(.31,.47),front+fault),
        p(x,brow-2.13,front-chisel),
        p(x,brow-.57,front+.11),
        p(x,brow,front),
        p(x,brow-.08,back),
        p(x,-height-.17,back-.65)
      ]
      const shade=slate().multiplyScalar(r(.48,1.21))
      if(previous){
        for(let j=1;j<v.length;j++){
          const stone=j===5?(cut?dark:moss):j===3?dark:shade
          solid.face(previous[j-1],v[j-1],v[j],previous[j],stone,1,1,1,j===1?.18:.63)
        }
      }
      if(i===0||i===steps){
        const tail=v[6]
        for(let j=1;j<5;j++){
          solid.tri(solid.vertex(v[j-1],shade,0,0,1),solid.vertex(v[j],shade,0,0,1),solid.vertex(tail,dark,0,0,1))
        }
        solid.tri(solid.vertex(v[4],shade,0,0,1),solid.vertex(v[5],shade,0,0,1),solid.vertex(tail,dark,0,0,1))
      }
      if(!cut&&i%2===0){
        ivy(v[4],r(2.3,7.4),r(.48,1.31));bush(v[4],r(.68,1.3))
        if(i%4===0)tree(...p(x,brow-.14,front-r(.28,1.21)),r(1.75,4.6),true)
      }
      previous=v
    }
  }
  const stepHeight=min(9.23,w*.534),ledge=3.15,spur=w*.107
  const first=1.79+sin(height)*1.4
  const split=.024+.07*cos(w*.72)
  shelf(-.186*w,.58*w,0,-.13,w*.67,11,true)
  shelf(-w*.744,.21*w,-3.34,.38,w*.54,6,false)
  shelf(-w*.546,.214*w,-2.73,-.7,w*.47,4,true)
  shelf(-w*.45,.089*w,-.37,.45,w*.36,3,false)
  shelf(w*.294,.323*w,-first,.37,w*.47,6,true)
  shelf(w*.532,.26*w,-.91,.59,w*.48,4,false)
  shelf(w*.318,.391*w,-stepHeight,ledge,3.83,7,true)
  shelf(spur,.111*w,-1.41,.86,w*.41,3,false)
  shelf(w*.553,.234*w,-stepHeight+.29,ledge+.06,4.21,5,false)
  shelf(-w*.47,.173*w,-stepHeight*1.78,2.21,3.52,5,false)

  // Tilted basalt columns break the white curtain into a few channels.
  // Their roots lean back into the parent escarpment or reach the river.
  function buttress(mid,top,z,width,foliage=true){
    const base=mid*w,radius=width*w,n=7,turn=r(0,6.28)
    const tooth=Array.from({length:n},()=>r(.76,1.29))
    const stain=slate().multiplyScalar(r(.51,1.16))
    const shoulder=radius*r(.91,1.44)
    let last
    for(const [y,reach,factor] of [
      [-height-.19,z-.43,1.52],[top-.43*(height+top),z-radius*.7,1.13],
      [top-shoulder,z-.16,.93],[top-.41,z+.22,.96],[top,z,.68]
    ]){
      const row=[]
      for(let j=0;j<n;j++){
        const a=j*2*Math.PI/n+turn, d=factor*radius*tooth[j]*r(.96,1.04)
        row.push(p(base+d*cos(a),y+radius*(.23*cos(a)+r(-.12,.14)),reach+d*sin(a)))
      }
      if(last)for(let j=0;j<n;j++){
        const k=(j+1)%n
        const tint=stain.clone().multiplyScalar(.69+.42*sin(j*5+turn)+.18*cos(j*11))
        solid.face(last[j],last[k],row[k],row[j],tint,1,1,1,.47)
      }
      last=row
    }
    const peak=p(base,top+.17*radius,z)
    for(let j=0;j<n;j++){
      const k=(j+1)%n,paint=foliage?moss:stain
      solid.tri(solid.vertex(last[j],paint,0,0,1),solid.vertex(last[k],paint,0,0,1),solid.vertex(peak,paint,0,0,1))
    }
    if(foliage){
      bush(peak,.84*radius)
      bush(last[3],radius*.7)
      ivy(last[1],r(2,6),r(.52,1.13))
      if(radius>1.16)tree(...peak,r(1.62,3.86),true,mid>.4?.73:0)
    }
  }
  buttress(-.463,.76,.83,.072)
  buttress(-.418,-3.23,2.24,.052)
  buttress(-.344,-stepHeight*.94,2.51,.053,false)
  buttress(-.281,-stepHeight*1.42,3.69,.098)
  buttress(-.17,-stepHeight*2.12,4.6,.062,false)
  buttress(.109,.33,.19,.09)
  buttress(.116,-first-1.14,2.12,.08)
  buttress(.057,-stepHeight+.3,3.28,.067)
  buttress(.195,-stepHeight-2.56,4.85,.068,false)
  buttress(.43,-stepHeight-1.57,3.98,.051)
  buttress(.507,-first-.67,1.54,.111)
  buttress(.49,-stepHeight*1.54,5.74,.129)
  buttress(.382,-stepHeight*2.42,6.35,.092,false)
  // Root trunks in the buttresses, including a smaller, drowned one
  // under the curtain. Keep the opening in the main stream unobstructed.
  if(height>54)snag(-.463*w,.69,.83,.32*w,-.23)
  snag(.116*w,-first-1.14,2.12,.245*w,-.31)
  if(sign>0)snag(.49*w,-stepHeight*1.54,5.74,.26*w,.13)
  snag(-.17*w,-stepHeight*2.12,4.6,.17*w,.53)
  // A handful of industrial remains tell the scale of the eroded bank.
  const iron=color(0x564832),concrete=color(0x887862)
  for(const s of [-1,1]){
    const x=s*.584*w
    beam(p(x,-4,-2),p(x,1.17,-2),.32,.38,concrete)
    beam(p(x,1.17,-2),p(x+1,1.14,-3.11),.19,.21,iron)
    beam(p(x,.71,-2),p(x+1,1.14,-3.11),.11,.13,iron)
    crown(...p(x,s<0?-2.51:-.49,-1),1.3,.76,forest())
  }
  // Each vertex row is a time sample along a ballistic arc. The fractional
  // shader key carries the inverse free fall time, including ledge height.
  function sheet(a,b,y,z,drop,travel,drift,fine){
    const steps=fine?9:12,count=fine?2:8
    const airTime=sqrt(2*drop/9.81)
    const phase=(fine?80:40)+floor(r(0,33))+min(.94,r(.91,1.09)/airTime)
    const ribs=Array.from({length:count+1},()=>r(-.28,.28))
    const shade=color(0xddf5fa,fine?r(.56,1.06):r(.39,.73))
    const span=b-a,throwScale=min(1,drop/18)
    const cross=throwScale*(fine?.81:.46)*sin(2.4*phase+w)
    const spread=.31+.25*cos(1.57*phase)
    const tint=shade.clone()
    let last
    for(let i=0;i<=steps;i++){
      const t=i/steps,fall=t*t
      // Thin jets shear away from the broad sheet, then break into
      // paler strands. The spill narrows above the first impact shelf.
      const fan=spread*fall-.081*sin(t*3.14)
      const curve=cross*t*(1.-t)*3.6
      let base
      for(let j=0;j<=count;j++){
        const u=j/count, rib=ribs[j]
        const origin=pct(a,b,u)
        const x=origin+drift*fall+curve+(u-.5)*span*fan+min(.17,.28*span/count)*t*sin(19*u+t*11+phase)
        const d=z+travel*t*(1.16-.16*t)+rib*(.67+t*2.72)+.22*fall*cos(u*3.8+t*12+phase)
        const h=y-.057-drop*fall+rib*(.23+.53*fall)+sill(origin,y)*(1.-fall)
        const churn=sin(1.83*origin+.36*height+3.8*t)+.47*cos(1.21*origin-8.31*t)
        const gain=.87+.236*churn+.23*(1.-t)**4+.121*sin(phase+9.6*t)
        tint.copy(shade).multiplyScalar(gain)
        const index=falls.vertex(p(x,h,d),tint,u,t,phase)
        if(j===0)base=index
        else if(i)falls.quad(last+j-1,last+j,index,index-1)
      }
      last=base
    }
  }
  function channel(left,right,y,depth,drop,drift,n){
    const a=left*w,b=right*w,travel=4.71*sqrt(drop/height)
    sheet(a,b,y,depth,drop,travel,drift,false)
    for(let i=0;i<n;i++){
      const detail=falls.mark()
      const x=pct(a,b,(i+r(.07,.94))/n), half=r(.23,.91)*(b-a)/n
      sheet(x-half,x+half,y,depth+.14,drop,r(1.04,1.47)*travel,drift+r(-.69,.21),true)
      if(i%2)falls.trim(detail)
    }
    const center=(a+b)*.5
    const impact=p(center+drift,y-drop+.41,depth+travel+.31)
    sprayBeds.push([...impact,min(1.64,(b-a)*.24)])
    sprayBeds.push([...p(center,y+.04,depth+.39),max(.35,.086*(b-a))])
  }
  channel(-.638,-.467,-2.73,-.51,height-2.73,.49,3)
  channel(-.421,split,0,.13,height,-.32,6)
  channel(.14,.438,-first,.59,stepHeight-first,.19,3)
  channel(.173,.433,-stepHeight,ledge+.19,height-stepHeight,-1.17,4)
  sprayBeds.push([...p(-.31*w,-stepHeight*1.32,4.33),1.29],
    [...p(.252*w,-stepHeight+.33,3.36),.89],[...p(.368*w,-stepHeight*1.51,6.43),1.21])
  // Narrow bright side threads peel away from the main spill.
  const detail=falls.mark()
  for(const edge of [.067,.19,.55,.61,.915]){
    const x=w*pct(-.421,split,edge),width=.264+.11*sin(height+13*edge)
    sheet(x-width,x+width,0,.38,height,r(6.2,8.14),r(-1.17,.57),true)
  }
  falls.trim(detail)
}
