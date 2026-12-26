// Former lift station on the north-west rim. A low row of walkways leads
// to the tall bank of filters. These are full buildings viewed from any angle.
export function buildIntake({tower,beam,ivy,cable,block,crown,tree,crossing,color,steamSources}){
  const {sin,cos,PI}=Math
  const chalk=color(0xaca88f),iron=color(0x504438),sill=color(0x837863),
    shade=color(0x383a30),leaf=color(0x546026),gold=color(0xad7436),dark=color(0x3b473f)
  for(const site of [
    [-88,-104,14,10,19,2,-.087],[-75,-100,11.5,12.7,24.2,0,.02],[-83,-119,8,13,32,1,-.213],
    [-66,-124,11,9,21,2,.169],[-57,-113,6.2,9.8,12.4,2,-.03],
    [-70,-184,10,8,26.4,0,-.084],[-27,-178,7,12,22.3,1,.19],[-15,-163,8,10,16.2,2,-.23],
    [-119,41,12,9,25,1,-.06],[-107,73,14,9,24,0,.14],
    [105,-93,14,10,28,1,.2],[128,-96,9,17,39,2,-.14],[119,-76,9,14,21,2,.19]
  ])tower(...site)
  // Parapets, caged pipe risers, a weathered vertical relief and eroded
  // service floors overgrown in long terraces facing the station.
  for(let i=0;i<6;i++){
    const x=-80+2*i
    block(x,3,-93.34,.84,i===5?24.6:22.2,.78,i===4?gold:chalk)
    if(i<5)block(x+.97,2,-93.18,.17,23.2,.53,iron)
    block(x,22.47,-92.91,.21,.92,.11,dark)
    if(i===3||i===0)tree(x,24.2,-94.2,3.67)
  }
  for(const h of [6.6,10.5,17.8,22.4]){
    block(-75,h,-93,12.1,.53,2.37,sill)
    block(-75,h+.67,-91.9,12.1,.17,.11,iron)
    for(let i=0;i<6;i++){
      const x=-80+i*2
      beam([x,h+.25,-91.9],[x,h+.72,-91.9],.071,.093,dark)
      if(sin(i*5+h)>-.13){
        ivy([x,h+.36,-91.74],2.9+2.4*cos(h+i),.71)
        crown(x,h+.69,-92,.95,1.01,leaf)
      }
    }
  }
  // A water tower with the shell split open. Keep exposed ribs and
  // irregular concrete rather than a single perfect cylinder.
  function stack(x,z,h,r,n){
    const p=(j,y,s=1)=>[x+r*cos(2*PI*j/n)*s,y,z+r*sin(2*PI*j/n)*s]
    const hoop=(y,s,c,w)=>{for(let i=0;i<n;i++)beam(p(i,y,s),p(i+1,y,s),w,w,c)}
    for(let j=0;j<n;j++){
      const up=h+(j%5===1?.47:-.13)
      beam(p(j,-46,1.072),p(j,h-7,.76),.58,.56,iron)
      beam(p(j,h-7,.76),p(j,up,.89),.48,.46,chalk)
      if(j%5!==1){
        beam(p(j,h-6.9,.735),p(j,h-1.15,.811),1.7,.49,shade)
        if(j%2===0)ivy(p(j,h-.47,1.1),2.38+6.71*Math.abs(cos(j)),.97)
      }
      if(j%3!==2)beam(p(j,h-1.1,.84),p(j+1,h-1.1,.84),2.15,.59,sill)
      if(j%5===0)tree(...p(j,h-.83,.87),2.71)
      if(j%2===0)beam(p(j,0,.62),p(j,h,0),.67,.69,dark)
    }
    hoop(h-.91,1.07,iron,.28)
    hoop(h-2.2,.87,sill,.29)
    hoop(h-6.7,.82,chalk,.7)
    hoop(h-12,.917,gold,.52)
    steamSources.push([x,h-.22,z,1.48])
  }
  stack(-64.4,-98,21.6,4.96,18)
  stack(89.6,-121,31.82,6.67,23)
  stack(-152,14,27.6,7,22)
  // The surviving aqueduct cuts across a gap in the stone.
  crossing([-62,12.7,-112],[-8,10.7,-159],.37,1.42)
  const a=[-75.2,24.32,-100.2],b=[-69.82,33.09,-184.2],c=[-15,21.07,-162.8]
  for(const s of [-.49,.49]){
    const lift=q=>[q[0]+s,q[1],q[2]]
    cable(lift(a),lift(b),9.29,.079)
    cable(lift(b),lift(c),5.52,.074)
  }
  for(const q of [a,b,c])beam([q[0],q[1]-8,q[2]],q,.29,.31,dark)
  // The old header tank rises above the falls. A curved row of vertical
  // intakes gives the station a recognizable landmark on the return view.
  tower(-55.83,-114.6,10.52,18.9,29.9,0,.19)
  tower(-42.4,-124.1,10,11.8,17.8,1,-.248)
  for(let i=0;i<9;i++){
    const a=i*.279-.73
    const x=-51.25+6.2*sin(a),z=-109.2+6.2*cos(a)
    const lip=24.73-2.77*i/9+(i%4===0?1.12:0)
    const stand=(y,r)=>[x+sin(a)*r,y,z+cos(a)*r]
    const pipe=(p,q,w,mat)=>beam(p,q,w,w,mat)
    pipe(stand(-27,.8),stand(lip-2,.8),.75,i===2||i===7?gold:chalk)
    pipe(stand(lip-2,.8),stand(lip,-.37),.76,sill)
    pipe(stand(lip,-.37),stand(lip,-6.2),.76,sill)
    for(let k=1;k<5;k++){
      const y=lip-4.1*k
      pipe(stand(y,.8),stand(y+.31,.8),.94,iron)
      if(k%2===1)pipe(stand(y,.84),stand(y,-4.9),.44,shade)
    }
    if(i%3!==2)ivy(stand(lip-.67,.98),3.2+8.3*Math.abs(sin(i*7.72)),1.32)
    if(i%2===0)tree(...stand(lip,-2.83),2+1.7*Math.abs(cos(i)))
  }
  for(const dx of [-1.4,1.4])cable([-55.83+dx,31.1,-114.6],[-42.4+dx,23.9,-124.1],3.3,.138)

  // The upper settling works stand between the waterfall and the city.
  // Roots collect in troughs left by the filters, then spill over successive
  // cantilevers. Set the taller, more broken stacks behind the near ridge.
  function terrace(x,z,h,w,d,key,trees){
    const at=(u,y,v=0)=>[x+w*u,y,z+d*.5+v]
    block(x,-44,z,w,h+44,d,dark,2)
    const bays=Math.ceil(w/2.15)
    const count=h>20?4:2
    for(let j=0;j<count;j++){
      const height=h-4.31*j
      const reach=1.1+.7*cos(key+j*2.13)
      const y=height+.21
      block(x,height-.23,z+d*.5,w+.46,.44,reach*2,sill)
      block(x,y,z+d*.5+reach,w+.4,.13,.17,iron)
      for(let k=0;k<bays;k++){
        const u=(k+.5)/bays-.5
        const bend=sin(12.87*k+2.154*j+key)
        const a=at(u,y,reach*.81)
        beam(at(u,y-.32,.23),at(u,y-3.47,.05),.12,.19,iron)
        if(bend<-.77)continue
        const extent=(1.08+.65*bend)*(j?1:1.27)
        ivy(a,1.8+(1+cos(k*2.17+j+key))*3.1,extent*.76)
        crown(...at(u,y+.55*extent,reach*.32),extent*1.23,extent,leaf.clone().multiplyScalar(.8+.46*bend))
        if(j&&bend>.73)tree(...at(u,y-.09,reach*.64),3.1+bend,true)
      }
    }
    // Missing fins and open beams above the roof make a broken skyline.
    for(let j=0;j<=bays;j++){
      const u=j/bays-.5
      const broken=cos(j*2.42+key)
      const top=h+(broken<-.42?.44:1.68+2.16*broken)
      const colour=j===bays-1?gold:chalk
      beam(at(u,-11,.19),at(u,top,.19),.33,.56,colour)
      if(broken>.32){
        beam(at(u,top,.19),at(u,top,-d+.2),.18,.23,sill)
        beam(at(u,h,-d+.2),at(u,top,-d+.2),.23,.21,iron)
      }
    }
    for(let j=0;j<trees;j++){
      const u=(j+.5)/trees-.5
      tree(...at(u,h,-d*(.42+.33*cos(key+j*5.31))),3.2+3.14*(1+sin(key+2.2*j)),j%3===1)
    }
  }
  terrace(-41.7,-81,30.4,12.3,9.7,1,5)
  terrace(-32.3,-73.6,26.8,8.1,9.1,4,4)
  terrace(-33.8,-84.5,36.1,6.8,11.8,2,3)
  terrace(-25.4,-68.7,19.1,7.9,10.3,3,3)
  terrace(-20.7,-82.6,17.8,7.2,13.1,6,4)
  cable([-33.1,35.6,-80.7],[-25.1,19.08,-65.4],4.51,.13)
  cable([-25.1,19.08,-65.4],[-7.5,10.1,-74.6],4.77,.096)
  // The arch frames a lower saddle of trees. Leave a light notch behind
  // the optics and stagger the canopy in depth for a moving camera.
  terrace(-9.4,-79,10.1,8.6,9.2,.4,5)
  terrace(9.1,-75,8.9,9.8,12.5,4.6,4)
  terrace(-5.7,-112,15.3,11.4,15.1,3.8,5)
  terrace(4.42,-142,20.7,10.3,13.4,2.1,5)
  tower(-7.4,-185,9.9,11.4,40.8,1,.13)
  tower(15.5,-228,13.7,14.6,30.1,2,.02)
  tower(-11.4,-215,9.1,12.9,54.4,0,.18)
  terrace(-52.4,-80,24.5,8.31,10.23,4.75,3)
  // An exposed cluster of condenser fins above the west falls. The
  // return cable dips into the saddle between the two stands of trees.
  terrace(-38.6,-69,36.2,6.8,7.1,2.9,3)
  terrace(-45.7,-71,29.5,5.1,8.9,5.4,2)
  cable([-38.4,36.26,-66.1],[-32.1,26.9,-70.4],2.84,.079)
  // Shorter sister works through the east arcade, outside the sightline
  // of the rising King.
  terrace(23.1,-93,25.3,8.4,12.6,2.61,3)
  terrace(32.5,-97,33.4,7.3,11.4,5.3,3)
  cable([23.1,25.38,-88.9],[32.5,33.45,-92.8],3.8,.1)
}

// Behind the entry a skewed upper platform survives above a broken tram
// line. The original approach looks away from it. World position and scale
// match the other civil works on the southern bank.
export function buildTransfer({beam,block,crown,tree,ivy,cable,color}){
  const wall=color(0x616760),sill=color(0x978568),iron=color(0x443e34)
  const oxide=color(0x986630),moss=color(0x5e6d31)
  const strut=(a,b,w=.31,c=iron)=>beam(a,b,w,w,c)
  // The cut end faces the viaduct. Recess the stair cores behind the
  // exposed skeleton and let only one side of the roof retain its skin.
  block(15,-45,116,9,81,9,wall,2)
  block(20.7,-45,117,3.1,88,7.6,iron,2)
  block(7,-45,118,7.6,74,9.6,wall,2)
  for(let j=0;j<4;j++){
    const y=24+3.9*j,x=12.3+j*.94
    block(x,y,112,21.2-2*j,.59,6.45,sill)
    for(const a of [1,-1]){
      const u=x+a*(9.4-j)
      ivy([u,y+.3,108.6],4.6+3.3*Math.cos(j*2.2+a),1.22)
      crown(u,y+1.16,109.1,1.94,1.47,moss)
    }
  }
  for(let i=0;i<6;i++){
    const x=5.7+3.26*i
    const top=[x-1.3,36+1.38*i,109.2]
    strut([x,13,109.2],top,.61,i===4?oxide:wall)
    if(i<4)strut(top,[x+2,top[1]+1.38,109.2],.31,sill)
    if(i===0||i===3)strut(top,[x-1.3,top[1]-.47,117],.49,iron)
    if(i%2===0)tree(x,i?36.12:32.26,109.54,4.83-i*.49)
  }
  strut([20.8,35,110],[18.1,45.5,107],.27)
  strut([18.1,45.5,107],[12.9,29,109.2])
  cable([18.1,45.5,107],[4.4,36,109.2],2.35,.19)
  // The deck sags into the break. Both ends retain an intact parapet.
  block(-18,-43,127,8.41,78,8,wall,2,-.14)
  block(-12,-43,123,6.51,72.8,8.7,iron,2,-.14)
  const rail=(i,h=0)=>[6.6-i*2.65,28.22-.25*i+1.2*Math.cos(i*.61)+h,109+i*1.63]
  for(let i=0;i<9;i++){
    if(i===5)continue
    beam(rail(i),rail(i+1),3.62,.8,wall)
    strut(rail(i,1.9),rail(i+1,1.9),.23)
    strut(rail(i),rail(i+1,1.9),.25)
    if(i===1||i===6){
      strut(rail(i,-76),rail(i,1.9),.93,sill)
      ivy(rail(i),8.8,2.3)
      tree(...rail(i),4.2+i*.31)
    }
  }
  const lip=rail(5)
  strut(lip,[lip[0]+.5,21,lip[2]],.26)
  ivy(rail(4),6.1,1.53)
  for(let j=0;j<3;j++){
    tree(-20+j*2.5,34.9,126,5.1+j*1.4)
    ivy([-20+j*2.31,35.1,122.3],7.9+j*1.96,2.37)
  }
  cable([-15,35,123],[4.4,36,109.2],6.1,.17)
}
