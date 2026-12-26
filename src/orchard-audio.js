import {westFalls,eastFalls,carriageBase,fig} from './orchard-sites.js'
import {groundHeight} from './grade.js'

const rate=24000,tau=2*Math.PI
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))

// Synthesize a short lead-in for the filter states, then fold it across
// the join. The noise continues through the seam at full power.
function bed(seconds,channels,fill){
  const length=Math.round(seconds*rate),fade=Math.round(rate*.092)
  const b=new AudioBuffer({sampleRate:rate,numberOfChannels:channels,length})
  const work=new Float32Array(length+fade)
  for(let c=0;c<channels;c++){
    work.fill(0)
    fill(work)
    const data=b.getChannelData(c)
    data.set(work.subarray(0,length))
    for(let j=0;j<fade;j++){
      const a=j*tau/(4*fade)
      data[j]=work[length+j]*Math.cos(a)+work[j]*Math.sin(a)
    }
  }
  return b
}

// A brief pressure rise, followed by a damped mode of a drop, plate or
// cable. The pitch bends at the beginning and settles before the tail.
function mode(data,t,hz,amp,duration,attack,bend=0){
  const start=Math.round(t*rate),n=Math.ceil(duration*rate)
  const end=Math.min(n,data.length-start)
  const step=tau*hz/rate,loss=Math.exp(-6/n),rise=1/(rate*attack)
  let phase=0
  for(let i=0;i<end;i++){
    const k=1-i/n
    data[start+i]+=amp*Math.sin(phase)*Math.min(1,i*rise)
    amp*=loss
    phase+=step*(1+bend*(1-k*k*k*k))
  }
}

export function makeOrchardAudio(){
  let seed=41798
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const noise=()=>2*random()-1
  // The chasm has a diffuse low wash. Higher, closer spray is directional.
  const river=bed(10.31,2,data=>{
    let low=0,mid=0,rumble=0,swell=0
    for(let i=0;i<data.length;i++){
      mid+=.23*(noise()-mid)
      low+=.073*(mid-low)
      rumble+=.019*(low-rumble)
      swell+=.00012*(low-swell)
      data[i]=((low-rumble)*1.83+mid*.121)*(.91+clamp(swell*32,-.3,.3))
    }
  })
  const cascade=bed(8.21,1,data=>{
    let bass=0,body=0,spray=0,surge=0,surge2=0,foam=0
    for(let i=0;i<data.length;i++){
      spray+=.74*(noise()-spray)
      body+=.21*(spray-body)
      bass+=.064*(body-bass)
      surge+=.0017*(bass-surge)
      surge2+=.00023*(surge-surge2)
      // White water rolls up out of a lower, slower undertow. The two
      // curtains use different offsets and rates, so the surges alternate.
      foam+=.00049*(surge-foam)
      const jets=.86+clamp(18*surge2+6*surge,-.47,.48)
      data[i]=((body-bass)*.69+(spray-body)*(.071+.078*jets))*jets+
        (bass-surge)*(.43+clamp(18*foam,-.31,.36))
    }
  })

  // Every drop has a short broadband attack and a darker, more diffuse
  // tail. Only the larger impacts excite the surface underneath.
  function splash(data,from,value,loss,tone){
    let hit=0,tail=0
    const end=Math.min(data.length,from+620)
    for(let j=from;j<end;j++){
      hit+=tone*(noise()-hit)
      tail+=.23*(hit-tail)
      data[j]+=value*(hit*.74+tail*.76)
      value*=loss
    }
  }
  function scatter(data,n,metal){
    for(let i=0;i<n;i++){
      const from=Math.floor(random()*(data.length-960))
      const power=random()**3
      const v=(.041+.37*power)*(metal?1.06:1)
      splash(data,from,v,.972+.023*random(),.25+.55*random())
      if(metal){
        const t=from/rate,f=920+random()*1340
        mode(data,t,f,.071*power,.032,.0006)
        mode(data,t,f*2.31,.048*power,.021,.0003)
      }
    }
  }
  const rain=bed(8.13,2,data=>{
    let mid=0,low=0,ripple=0
    for(let i=0;i<data.length;i++){
      const n=noise()
      mid+=.51*(n-mid)
      low+=.096*(mid-low)
      ripple+=.00031*(low-ripple)
      data[i]=(.231*(mid-low)+.013*n)*(.92+clamp(19*ripple,-.26,.34))
    }
    scatter(data,2830,false)
  })
  // Loose glazing and gutters have their own patter above the lane. The
  // sparse larger impacts happen in clusters as runoff clears the leaves.
  const roof=bed(12.79,1,data=>{
    scatter(data,1470,true)
    for(let t=.38;t<12.5;t+=.42+1.91*random()){
      const f=814+random()*1640
      for(let j=0;j<4;j++){
        const at=t+j*(.053+random()*.092)
        const v=(.076+random()*.093)/(1+j)
        splash(data,Math.floor(at*rate),v*2.31,.992,.61)
        mode(data,at,f,v,.074,.0007)
        mode(data,at,f*1.68,v*.45,.068,.0004)
        mode(data,at,f*.38,v*.35,.096,.0009)
      }
    }
  })
  const wind=bed(9.89,2,data=>{
    let rumble=0,breeze=0,brush=0,leaves=0
    for(let i=0;i<data.length;i++){
      const n=noise()
      breeze+=.088*(n-breeze)
      rumble+=.024*(breeze-rumble)
      brush+=.57*(n-brush)
      leaves+=.0011*(noise()-leaves)
      data[i]=(breeze-rumble)*1.12+(brush-breeze)*(.046+Math.min(.28,Math.abs(leaves)*6.4))
    }
  })
  // Drips on the stranded carriage continue after the rain is switched
  // off. Leave space between the long sounds of the cable taking strain.
  const drops=bed(25.53,1,data=>{
    for(let t=.17;t<25.28;t+=.71+1.61*random()){
      const f=680+random()*1470,v=.09+random()*.127
      const deep=random()<.29
      splash(data,Math.floor(t*rate),v*2.29,.989,.69)
      mode(data,t,f,v,deep?.093:.049,.0009,deep?.26:.067)
      mode(data,t+.003,f*.51,v*.53,.077,.001,.094)
      if(random()<.62)splash(data,Math.floor((t+.063+random()*.14)*rate),v*.93,.982,.57)
    }
    for(const t of [2.41,9.17,19.29]){
      const f=1102+random()*794,v=.121+.065*random()
      splash(data,Math.floor(t*rate),v*2.85,.99,.73)
      mode(data,t,f,v,.55,.0014,-.003)
      mode(data,t,f*1.86,v*.72,.27,.0008)
      mode(data,t,f*3.07,v*.39,.146,.0007)
    }
    for(const [t,f] of [[.22,83],[5.14,101],[13.71,72],[20.48,86]]){
      mode(data,t,f,.246,4.69,.51,.021)
      mode(data,t+.183,f*2.029,.19,3.18,.31,.017)
      mode(data,t+.316,f*3.098,.098,2.66,.17,-.019)
      mode(data,t+.691,f*4.128,.054,1.56,.085,.009)
    }
  })
  // Open trusses catch the wind above the more local rustle of the tree.
  // Broad, shifting bands of air pass through the gaps at different rates.
  const bridge=bed(16.17,1,data=>{
    for(const [hz,speed,depth,q,level] of [[128,.93,.29,3,.074],[307,1.75,.17,7,.054],
      [521,1.17,.12,13,.041],[1037,.69,.19,8,.024]]){
      let a=0,b=0,k=0,u=0,v=0,gain=0
      for(let i=0;i<data.length;i++){
        if(!(i%32)){
          const phase=i*speed/rate+hz
          const current=.61*Math.sin(phase)+.39*Math.sin(phase*1.717)
          const w=tau*hz*(1+depth*current)/rate
          const width=Math.sin(w)/(2*q)
          k=width/(1+width)
          a=2*Math.cos(w)/(1+width)
          b=1-2*k
          gain=level*Math.sqrt(3/k)*(.81+.55*current)
        }
        const y=k*noise()+a*u-b*v
        data[i]+=(y-v)*gain
        v=u;u=y
      }
    }
  })
  // The slope drains into pools beside the track. Scatter a few larger
  // drops through the diffuse shower, with a second splash off the lip.
  for(const c of [0,1]){
    const data=rain.getChannelData(c)
    for(let t=.12;t<7.89;t+=.08+.34*random()){
      const f=720+1040*random(),v=.124+.115*random()
      splash(data,Math.floor(t*rate),v*1.74,.993,.76)
      mode(data,t+.002,f,v,.04,.0008,.48)
      mode(data,t+.014,f*.74,v*.63,.055,.001,.32)
      splash(data,Math.floor((t+.05+.06*random())*rate),v,.986,.68)
    }
  }
  // Distant rolls are audible before the King wakes. Keep their attack
  // broad so the visible discharges retain their own sharp, timed cracks.
  const cloud=bed(24.27,1,data=>{
    for(const [start,span,amp] of [[.27,3.14,.83],[1.17,3.18,.53],
      [12.61,4.3,.7],[13.3,2.9,.61],[16.24,4.9,.31]]){
      let mid=0,low=0,sub=0
      const n=Math.floor(span*rate),offset=Math.floor(start*rate)
      for(let j=0;j<n;j++){
        mid+=.079*(noise()-mid)
        low+=.031*(mid-low)
        sub+=.008*(low-sub)
        const tail=1-j/n
        const swell=Math.min(1,j/(rate*.41))*tail*tail
        data[offset+j]+=amp*swell*(3.4*(low-sub)+.39*(mid-low))
      }
    }
  })
  const fields={rain,river,cascade,wind,roof,drops,bridge,cloud}
  return {...fields,connect:(ctx,bus,amount)=>connect(ctx,bus,fields,amount)}
}

function connect(ctx,bus,fields,amount=1){
  function layer(buffer,level,pan=null,speed=1,phase=0,lowpass=0){
    const source=ctx.createBufferSource(),volume=ctx.createGain()
    source.buffer=buffer
    source.loop=true
    source.playbackRate.value=speed
    volume.gain.value=level
    volume.connect(bus)
    let input=volume,stereo,filter
    if(pan!==null){
      stereo=ctx.createStereoPanner()
      stereo.pan.value=pan
      stereo.connect(input)
      input=stereo
    }
    if(lowpass){
      filter=ctx.createBiquadFilter()
      filter.type='lowpass'
      filter.frequency.value=lowpass
      filter.Q.value=.64
      filter.connect(input)
      input=filter
    }
    source.connect(input)
    source.start(ctx.currentTime,phase)
    return {gain:volume.gain,pan:stereo?.pan,cutoff:filter?.frequency}
  }
  layer(fields.river,.072)
  const west=layer(fields.cascade,.145,-.34,1,0,2510)
  const east=layer(fields.cascade,.094,.47,.792,3.11,2750)
  const wind=layer(fields.wind,.057,.11,1,0,1470)
  const bridge=layer(fields.bridge,.049,.36)
  const drip=layer(fields.drops,.082,-.34)
  const carriageHeight=carriageBase.y+groundHeight(carriageBase.x,carriageBase.z)
  const roof=layer(fields.roof,0,.36)
  const rain=layer(fields.rain,0)
  const cloud=layer(fields.cloud,0,-.26)
  let shower=0,shelter=0
  function glazing(t){
    roof.gain.setTargetAtTime(.111*shower*(.57+.61*shelter),t,.23)
  }
  function weather(value){
    shower=clamp(value,0,1.85)
    const t=ctx.currentTime
    rain.gain.setTargetAtTime(.101*shower,t,.137)
    cloud.gain.setTargetAtTime(.093*shower,t,.17)
    glazing(t)
  }
  weather(amount)
  function position(gust=0,listener,camera){
    const t=ctx.currentTime
    const x=listener?.x??0,z=listener?.z??12
    // Dot each bearing with the camera's right vector. The falls remain in
    // the world as the player circles, even when the camera looks uphill.
    const e=camera?.matrixWorld?.elements
    const rx=e?.[0]??1,rz=e?.[2]??0
    const g=clamp(Math.abs(gust)/4.5,0,1)
    const bearing=(track,a,b,width,dy=0)=>{
      const distance=Math.hypot(a-x,b-z,dy)
      const side=((a-x)*rx+(b-z)*rz+dy*(e?.[1]??0))/Math.max(2.1,distance)
      track.pan.setTargetAtTime(width*side,t,.166)
      return distance
    }
    // The mist rolls off the higher frequencies of distant whitewater.
    // Follow the two largest curtains, at the mouths of the outer weirs.
    const left=18+bearing(west,westFalls.x,westFalls.z,.93)
    const right=18+bearing(east,eastFalls.x,eastFalls.z,.78)
    // A gust carries the eastern curtain towards the listener. The other
    // side retreats under it instead of both falls swelling in unison.
    west.gain.setTargetAtTime((17.04-2.44*g)/left,t,.26)
    east.gain.setTargetAtTime((7.88+4.49*g)/right,t,.26)
    west.cutoff.setTargetAtTime(770+195000/left,t,.31)
    east.cutoff.setTargetAtTime(770+(175000+80500*g)/right,t,.31)
    const ear=(listener?.y??groundHeight(x,z))+1.6
    const carriage=1/(1+.063*bearing(drip,carriageBase.x,carriageBase.z,.71,carriageHeight-ear))
    drip.gain.setTargetAtTime(.062+carriage*(.143+.026*shower),t,.32)
    bearing(roof,10.8,-5.2,.63)
    const cover=clamp((5-z)/17,0,1)
    shelter=cover*(.79+.21*clamp(x/6,-1,1))
    glazing(t)
    const tree=1/(1+.13*bearing(wind,fig.x,fig.z,.29))
    wind.gain.setTargetAtTime((.048+.096*g*g)*(.77+.49*tree),t,.18)
    wind.cutoff.setTargetAtTime(470+(1420+2870*tree)*g,t,.22)
    bridge.gain.setTargetAtTime((.036+.173*g*g)*(1-.38*shelter),t,.35)
    bridge.pan.setTargetAtTime(clamp(-gust/4.5,-1,1)*rx*.68,t,.27)
  }
  return {weather,position}
}

// Distinct reflections from the two walls, then a much softer diffuse field.
// Normalize by energy here so playback is consistent at different device rates.
export function basinResponse(ctx){
  const rate=ctx.sampleRate
  const b=ctx.createBuffer(2,Math.ceil(1.84*rate),rate)
  for(let c=0;c<2;c++){
    const data=b.getChannelData(c)
    let low=0,energy=0
    const decay=Math.exp(-3.77/rate),alpha=1-Math.exp(-10900/rate)
    let volume=1
    for(let i=Math.floor(.048*rate);i<data.length;i++){
      low+=alpha*(Math.random()*2-1-low)
      data[i]=low*volume
      energy+=data[i]*data[i]
      volume*=decay
    }
    const gain=.79/Math.sqrt(energy)
    for(let i=0;i<data.length;i++)data[i]*=gain
    for(const [left,right,v] of [[.029,.041,.41],[.087,.065,.31],[.137,.164,.24],[.312,.272,.156]]){
      data[Math.floor((c?right:left)*rate)]+=v
    }
  }
  return b
}
