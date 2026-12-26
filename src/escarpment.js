// A second, continuous belt of terrain behind the first spillways. Coordinates
// are in metres, independent of the camera. Keeping the water gaps lower than
// the viaducts gives the eye a second horizon when the player turns around.
export function escarpment({solid,crown,tree,ivy,color,finish,stats}){
  let seed=238076
  const r=(a,b)=>a+(b-a)*((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const {sin,cos,PI,max,pow,floor}=Math
  const tau=2*PI
  const forest=[0x414820,0x5f7139,0x555b24,0x36422a,0x4a5d35,0x6e6a32,0x313d22]
  const paint=(wet=false)=>color(forest[floor(r(0,forest.length))],(wet?.49:1)*r(.62,1.32))
  const stone=()=>color(0x404e4a,r(.51,1.13))
  function coast(a,k){
    const c=a+.75*k
    const dist=72+65*k+13*sin(a*4+3*k)+12*cos(a*7-k)+3.4*sin(19*c)+1.47*sin(47*c)
    const crests=6.21*cos(5*c)+3.25*sin(13*c)+1.15*sin(33*c)+.86*cos(69*c)
    const pass=pow(max(0,cos(a+.093)),20)
    const gullies=pow(max(0,cos(c*9.0+.42*cos(a*24))),4)
    const h=3.37+6*k+crests*(.92+k*.59)-8.6*pass-10.3*gullies
    const edge=dist+sin(a*35+1)*2
    const xyz=(radius,y)=>[radius*sin(a),y,-radius*cos(a)]
    return [
      xyz(dist-25,-48), xyz(dist-8,h-17+.504*crests),
      xyz(edge-1,h-6.5+sin(a*52)), xyz(edge+2,h),
      xyz(dist+14,h+1.28*cos(37*c)+3.5),xyz(dist+48,h*.8-5),
      xyz(dist+69,-48)
    ]
  }
  const between=(a,b,t)=>a.map((v,j)=>v+(b[j]-v)*t)
  for(let sector=0;sector<8;sector++){
    for(let k=0;k<2;k++){
      const steps=k===1?43:57
      const edge=i=>coast((sector+i/steps)*tau/8,k)
      let a=edge(0)
      for(let i=1;i<=steps;i++){
        const b=edge(i)
        const rock=stone()
        for(let j=0;j<6;j++){
          const cut=j<3
          const c=cut?rock.clone().multiplyScalar(.67+.23*j):paint(true)
          solid.face(a[j],b[j],b[j+1],a[j+1],c,1,1,1,cut?.46:.83)
        }
        if(r(0,1)<.41)ivy(a[3],r(3,13),r(1.4,3.6))
        const count=k===1?3:5
        for(let j=0;j<count;j++){
          const t=r(.03,.98),u=r(-.13,.98)
          const location=between(between(a[3],b[3],t),between(a[4],b[4],t),u)
          const w=r(1.6,4.3)*(1+.35*k)
          const shape=r(0,1)
          if(shape<.095&&u>.13)tree(...location,r(5.3,12.6),k===1)
          else {
            const [x,h,z]=location
            crown(x,h+w*r(.29,.87),z,w,w*(shape<.47?.66:.88),paint(),j%3===1)
          }
        }
        a=b
      }
    }
    finish()
  }
  stats.cliffBelts=2
}
