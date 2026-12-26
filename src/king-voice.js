// A common throat for the King's different efforts. Two uneven banks of
// pistons drive a sliding exhaust gate. Change the pressure, speed and
// aperture independently so a short snarl and a long bellow share a voice.
export function kingVoice({sound,random}){
  const {sin,cos,exp,min,max,tanh,PI}=Math
  const tau=PI*2
  // Each key is [time, shaft Hz, pressure, opening]. The gate shifts the
  // resonances of the outlet. The two heavier castings stay almost fixed.
  function utter(keys){
    return sound(keys.at(-1)[0],({samples,rate})=>{
      const cavities=[
        [131,137,94,.67],[349,416,127,.84],[783,618,147,.67],
        [1698,107,127,.48],[2707,-224,219,.326]
      ].map(([hz,shift,width,level])=>{
        const r=exp(-PI*width/rate)
        return {hz,shift,r,level,a:0,b:r*r,scale:0,y:0,prev:0}
      })
      let key=0,shaft=0,rotor=0,jitter=1,rattle=0,hiss=0,slip=0,gear=0
      for(let i=0;i<samples.length;i++){
        const t=i/rate
        if(t>=keys[key+1][0])key++
        const a=keys[key],b=keys[key+1]
        let u=(t-a[0])/(b[0]-a[0])
        u*=u*(3-2*u)
        const hz=a[1]+(b[1]-a[1])*u
        const drive=a[2]+(b[2]-a[2])*u
        const gate=a[3]+(b[3]-a[3])*u
        shaft+=hz*jitter/rate
        rotor+=hz*(3.33+.316*gate)/rate
        if(shaft>=1){
          shaft--
          jitter=.833+.334*random()
          rattle=.48+.87*random()
        }
        if(i%32===0){
          for(const c of cavities){
            const w=tau*(c.hz+c.shift*gate)/rate
            c.a=2*c.r*cos(w)
            c.scale=c.level*sin(w)
          }
        }
        // A hard firing edge followed by a weaker off-centre return. Gear
        // chatter drives the same shell as the pressure pulse, giving the
        // high whine a rough, breathing edge as the machine bears down.
        const cycle=shaft*tau
        const pulse=exp(-shaft*86)-(shaft>.419?.76*exp(-(shaft-.419)*98):0)
        const vent=(random()-.5)*(.135+drive*.386)
        hiss+=.26*(vent-hiss)
        slip+=.023*(vent-slip)
        const teeth=sin(rotor*tau+.94*sin(cycle))
        gear+=(724+788*gate)*(1+slip*4+.132*teeth)/rate
        const whine=sin(gear*tau+1.1*teeth)
        const excitation=pulse*rattle*(1+vent*1.57)+.77*hiss+.086*whine
        let voice=0
        for(const c of cavities){
          const y=excitation*c.scale+c.a*c.y-c.b*c.prev
          c.prev=c.y
          c.y=y
          voice+=y
        }
        const block=sin(cycle)+.73*sin(cycle*2+.49)+.36*teeth
        const clutch=.64+.36*max(.033,sin(rotor*.42*tau+.3*sin(1.42*cycle)))
        samples[i]=drive*(clutch*tanh(.69*voice)+.253*block)
      }
    })
  }

  // A slow, failed first turn followed by two cylinders catching together.
  const wake=utter([
    [0,21,0,.08],[.068,45,.69,.39],[.16,29,.22,.16],[.32,39,.49,.27],
    [.49,76,.93,.74],[.66,69,.81,.86],[.91,46,.41,.36],[1.22,31,0,.16]
  ])
  // The pump takes up slack, clamps, then releases into the leap. The
  // last stretch of the leap is silent enough to hear the iris close.
  const strain=utter([
    [0,37,0,.12],[.075,59,.56,.29],[.155,44,.4,.24],
    [.34,68,.76,.61],[.46,92,.89,.87],[.51,88,.43,.82],[.58,54,0,.45]
  ])
  const pounce=utter([
    [0,62,0,.53],[.029,106,1,.94],[.114,93,.91,.72],[.259,61,.72,.35],
    [.357,52,.62,.49],[.47,39,.26,.19],[.54,34,0,.16]
  ])
  const snort=utter([
    [0,43,0,.36],[.024,79,.95,.61],[.071,64,.72,.44],[.149,48,.42,.26],
    [.184,54,.37,.35],[.265,31,0,.14]
  ])
  // The governor opens in two stages. The second bank overspeeds and
  // then coughs back down into the higher overdrive idle.
  const roar=utter([
    [0,38,0,.18],[.083,62,.75,.43],[.18,47,.34,.29],[.29,89,.89,.75],
    [.38,96,.79,.66],[.54,118,1,.99],[.71,91,.84,.89],[.88,88,.77,.69],
    [1.12,62,.62,.32],[1.18,72,.45,.47],[1.38,49,0,.2]
  ])
  // After the final cut the second bank can only turn once.
  const stall=utter([
    [0,71,0,.19],[.081,81,.84,.77],[.245,44,.59,.58],[.462,26,.08,.26],
    [.519,37,.39,.38],[.608,20,.24,.15],[.735,9,0,0]
  ])
  return {wake,strain,pounce,snort,roar,stall}
}
