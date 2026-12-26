const {sin,cos,min}=Math

// A narrow catchment outside the play boundaries. It laps under the last
// paving course and rolls over the girder into the gorge. All vertices go
// through the existing station batches, including the grade correction.
export function verge({V,width,deck,rubble,colour,r,choose,ivy,moss,rock,clump,tuft,fallenLeaf}){
  const bog=colour(0x323121),cut=colour(0x464133),shade=colour(0x211f18)
  const steel=colour(0x434136),rust=colour(0x835331),mud=colour(0x4c3e29)
  for(const side of [-1,1]){
    const at=(z,x,y)=>V(side*(width(z)+x),y,z)
    const outward=V(side,-.62,0)
    let previous
    for(let i=0;i<=100;i++){
      const z=-17+i*.35
      const phase=z+side*1.62
      const margin=min(1,.16+min(z+17,18-z)*.8)
      const shelf=(.92+.155*sin(1.53*phase)+.127*cos(3.27*phase)+r(-.063,.063))*margin
      const bank=.031*sin(3.73*phase)+.021*cos(2.26*phase)
      const top=.02+bank+r(-.017,.017)
      const lip=bank-r(.046,.11)
      const mossy=colour(choose([0x534e2e,0x4c4229,0x51442c,0x464127]),r(.74,1.17))
      const point=(x,h,c)=>rubble.vertex(at(z,x,h),c)
      const section=[
        point(-.52,-.048,bog),point(-.134,.013+bank*.54,mud),
        point(shelf*.28,top,mossy),point(shelf*.78,top-r(.008,.067),mossy),
        point(shelf,lip,cut),point(shelf+.041,lip-r(.081,.16),cut),
        point(shelf*.815,-.412+bank,shade),point(-.18,-.738,shade)
      ]
      if(previous)for(let k=0;k<section.length-1;k++){
        const a=previous[k],b=section[k],c=section[k+1],d=previous[k+1]
        if(side>0)rubble.quad(a,b,c,d)
        else rubble.quad(a,d,c,b)
      }
      if(i===0||i===100){
        const seam=point(-.052,-.214,cut)
        for(let k=0;k<section.length;k++){
          const a=section[k],b=section[(k+1)%section.length]
          if((i===0)===(side>0))rubble.tri(seam,a,b)
          else rubble.tri(seam,b,a)
        }
      }
      previous=section
      if(margin<.6)continue
      // Let the grass taper off into low mats wherever the ledge breaks.
      // The few upright shoots sit outside the player's footing and use
      // the same wind and proximity response as the meadow.
      const bed=at(z,shelf*r(.09,.63),top-.035)
      if(i%3===0)rock(bed.x,bed.y-.053,z,r(.17,.38),.53)
      if(i%2)tuft(bed.x,bed.y,z,r(.21,.44),6)
      if(i%4===2)clump(bed,r(.19,.43),phase*5.1)
      if(i%2===0)moss(at(z,shelf*.73,top-.044),outward,r(.22,.53),5)
      if(i%5===3)fallenLeaf(side*(width(z)+shelf*.28),z,r(.093,.223),top)
      if(i%4===1){
        const root=at(z,shelf-.021,lip+.013)
        ivy(root,r(.46,1.24),false,r(.84,1.21))
        if(sin(phase*1.68)>.71)ivy(root,r(.73,1.41),false,.87,false)
      }
    }

    // A corroded channel under the bank returns into a cleat at each
    // cantilever. A few surviving sections stick out from the eroded soil.
    for(let i=0;i<26;i++){
      const z=-15.75+1.25*i
      const edge=(s,h)=>at(z+s*1.25,.691,h)
      deck(edge(0,-.39),edge(1,-.39),.111,.25,steel)
      deck(edge(0,-.27),edge(1,-.27),.211,.041,rust)
      if(i%2===0){
        deck(at(z,-.32,-.49),at(z,.862,-.49),.172,.13,steel)
        deck(at(z,-.14,-.977),edge(0,-.531),.086,.124,rust)
        deck(at(z,.728,-.48),at(z,.728,-.249),.145,.149,rust)
      }
    }
  }
}
