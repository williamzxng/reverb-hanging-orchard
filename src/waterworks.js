// Gravity tanks rise above the old tram line. Each ring has genuine depth,
// including the underside of the inspection deck and the segmented lid.
export function waterworks({solid,beam,ivy,cable,tree,color},x,z,y,radius,heading,count=18){
  const {PI,cos,sin,max}=Math
  const theta=i=>heading+2*PI*i/count
  const p=(i,h,r=1)=>[x+sin(theta(i))*radius*r,h,z+cos(theta(i))*radius*r]
  const panel=color(0x958970),concrete=color(0x6d6454),rust=color(0x563323),iron=color(0x353933)
  const verdigris=color(0x617875),strain=color(0x8f612d)
  const facings=[panel,verdigris,panel,panel,panel,concrete,panel]
  const foot=y-radius*1.85
  const profile=[
    [-46,.61,iron],[foot-1.6,.62,concrete],[foot-.26,.93,concrete],[foot,.95,rust],
    [foot+radius*.11,1,iron],[y-.8,1,null],[y-.64,1.05,rust],[y-.46,1.07,iron],
    [y-.31,1.02,strain],[y,1,concrete],[y+radius*.064,.91,iron],
    [y+radius*.313,.35,verdigris],[y+radius*.314,0,iron]
  ]
  function ring(height,r,w,h,paint){
    for(let j=0;j<count;j++)beam(p(j,height,r),p(j+1,height,r),w,h,paint)
  }
  for(let j=0;j<count;j++){
    const shade=.52+.51*max(0,sin(theta(j+.5))*.53-cos(theta(j+.5))*.84)
    for(let k=1;k<profile.length;k++){
      const [a,f]=profile[k-1],[b,g,tint]=profile[k]
      const ink=tint||facings[j%7]
      solid.face(p(j,a,f),p(j+1,a,f),p(j+1,b,g),p(j,b,g),ink.clone().multiplyScalar(shade*(k>9?1.36:1)),tint?0:3,1,1,.68)
    }
    const high=p(j,y-.17,1.135),low=p(j,foot-.24,.949)
    beam(low,p(j,y-.28),.21,.204,j%2?iron:rust)
    beam(p(j,y,1),p(j,y+radius*.314,.35),.117,.144,iron)
    beam(p(j,y-.58,.96),high,.136,.146,iron)
    beam(high,p(j,y+1.09,1.135),.085,.074,rust)
    beam(p(j,y-.38,1.136),p(j+1,y-.38,1.136),radius*.22,.14,concrete)
    if(j%3===0){
      beam(p(j,-46,.885),low,.51,.55,iron)
      beam(p(j,foot-radius,.885),p(j+2.99,foot-.29,.905),.34,.29,concrete)
      beam(p(j,foot-.38,.92),p(j+2.99,foot-radius,.885),.26,.21,rust)
      tree(...p(j,y+radius*.218,.59),1.13+2.46*Math.abs(cos(j*3.89)))
    }
    if((j*7)%13<7)ivy(p(j+.5,y-.18,1.15),radius*(.57+.44*Math.abs(sin(3*j))),.71+Math.abs(cos(j*2.4))*.4)
  }
  ring(foot+.08,.98,.35,.21,iron)
  ring(foot+radius*.62,1.021,.23,.18,rust)
  ring(y+1.07,1.133,.07,.09,iron)
  ring(y+.52,1.133,.074,.069,iron)
  ring(y+radius*.313,.348,.137,.14,iron)
  // A bent inlet, clamp bands, roof vent and a light service mast.
  for(const n of [-.29,.29]){
    beam(p(n,-26,1.125),p(n,y-1.91,1.125),.46,.51,verdigris)
    beam(p(n,y-1.91,1.125),p(n,y-1.22,.94),.46,.51,verdigris)
    for(let h=y-2.5;h>foot-9;h-=1.9)
      beam(p(n,h,1.125),p(n,h+.157,1.125),.59,.65,iron)
  }
  const top=y+radius*.31
  beam([x,top-.1,z],[x,top+radius*.27,z],radius*.31,radius*.31,concrete)
  beam([x,top+radius*.26,z],[x,top+radius*.28,z],radius*.49,radius*.49,iron)
  const mast=p(5,top+radius*.83,.39)
  beam(p(5,top-.61,.39),mast,.167,.17,iron)
  cable(p(2,y+.95,1.135),mast,.39,.054)
  cable(mast,p(7,y+.95,1.135),.41,.062)
}
