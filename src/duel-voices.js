// Physical layers used by the combat mixer. Render once during scene warmup,
// with repeatable variation. No runtime oscillator graphs or remote samples.
export function duelVoices({sound,variants,random}){
  // Piston pump. Excitation comes from irregularly spaced valve seats,
  // not a constant sawtooth. The last two strokes start the idle cycle.
  const prime=sound(2.21,({mode,band,grains})=>{
    for(const [i,at] of [0,.096,.347,.482,.607,.721,.81,.888,.963,1.03,1.095,1.154,1.211,1.267].entries()){
      const v=i<2?.73:i<6?.493:.276
      const f=i%2?113:83
      mode(at,f,.067,v,.816,.018,.129)
      mode(at+.005,f*3.72,.031,v*.54,-.14,.007,.18)
      band(at+.001,1500,290,1.14,v*.67,.0019,.02)
      if(i<7)grains(at,.028,7,1072,.146)
    }
    for(const [f,a] of [[67,.47],[135,.283],[287,.261],[338,.18],[749,.103],[1323,.069]]){
      mode(.264,f,1.05,a,-.784,.457,.04,.886)
    }
    band(.25,176,379,2.44,.311,.717,.386)
    band(.666,344,1407,3.43,.236,.533,.36)
  })
  const hydraulics=variants(3,i=>sound(.97,({mode,band,grains,record})=>{
    const p=[.85,1.11,.65][i]
    record(['links','lock','teeth'][i],.014,.658,.44*p)
    record('slam',.052,.86,.379*p)
    mode(0,128*p,.196,.42,.312,.063,.126,.016)
    band(.009,462,156,.93,.39,.052,.139)
    band(.032,1131*p,514*p,3.3,.31,.236,.199)
    mode(.028,369*p,.234,.311,-.58,.137,.063,.072)
    mode(.13,763*p,.22,.15,-.47,.168,.023,.103)
    band(.153,681*p,1255*p,5.7,.147,.107,.144)
    grains(.035,.212,28,880,.16)
    for(let j=0;j<8;j++){
      const at=.12+.016*j+.0023*j*j
      mode(at,189*p,.019,.17,.583,.009,.085)
      band(at,973,310,1.17,.211,.001,.017)
    }
  }))
  const piston=variants(3,i=>sound(.489,({mode,band,grains,record})=>{
    const f=[108,137,91][i]
    record(['slam','tap','knock'][i],.001,1.21,[.76,.45,.37][i])
    record('links',.017+.009*i,.624,.531)
    band(0,2100,240,.82,.442,.0028,.018)
    mode(0,f,.065,.692,.792,.021,.077)
    mode(.009,f*2.66,.046,.334,.141,.022,.063)
    band(.032,1248,346,.83,.27,.014,.061)
    grains(.049,.166,11,1421,.184)
    mode(.053,f*5.7,.048,.129,.282,.022,.043)
  }))
  const windDown=sound(2.85,({mode,band,grains,c})=>{
    band(.007,970,208,1.62,.403,.251,.411)
    for(const [p,level] of [[38,.46],[75,.228],[139,.2],[298,.115],[652,.086]]){
      mode(.112,p+c*.43,1.18,level,2.57,.721,.037,.23)
    }
    for(const at of [.047,.154,.284,.441,.625,.852,1.12,1.46,1.93]){
      mode(at,132,.056,.274,.36,.018,.12)
      band(at,923,220,.94,.243,.002,.041)
      grains(at,.105,9,1112,.103)
    }
  },2)

  // Separate pressure, tread and lift. In mud, a short cavity tone rises
  // as the heel breaks suction. Grit skips instead of ringing like a bell.
  const earth=variants(4,i=>sound(.47,({mode,band,grains})=>{
    const p=[.88,1.1,1,.74][i],off=.064+.017*i
    band(0,840,264,.97,.391,.004,.028)
    band(.006,313,108,.77,.382,.013,.061)
    mode(.005,121*p,.024,.422,.416,.012,.121)
    grains(.003,.108,23,1838,.279)
    grains(off,.102,16,2182,.221)
    band(off,1780,627,.98,.24,.011,.029)
  }))
  const mud=variants(3,i=>sound(.44,({mode,band,grains,record})=>{
    const at=.103+.016*i
    record(['mud3','mud1','mud2'][i],.012,[1.42,2.3,1.6][i],.678)
    band(.003,433,170,1.2,.416,.028,.042)
    band(.01,1670,800,1.4,.271,.006,.056)
    grains(.016,.089,24,1991,.173)
    band(at,306,732,2.18,.246,.029,.026)
    for(let j=0;j<9;j++){
      const t=at+.073*random(),f=259+695*random()
      mode(t,f,.005+random()*.009,.104+.14*random(),-.53,.009,.09,.0018)
    }
    grains(at,.038,11,2501,.211)
  }))
  const reeds=variants(3,()=>sound(.357,({band,grains})=>{
    band(0,1037,4256,1.45,.198,.047,.041)
    band(.038,6187,2276,1.55,.161,.043,.053)
    grains(.003,.196,31,4863,.268)
    grains(.058,.18,13,1604,.201)
  }))
  // Integer revolutions over the same loop length keep the shaft,
  // radiator and cams phase-continuous when the load changes in play.
  const flywheel=new AudioBuffer({sampleRate:24000,length:24000*5,numberOfChannels:1})
  const rotary=flywheel.getChannelData(0),{sin,cos,tanh}=Math
  for(let i=0;i<rotary.length;i++){
    const t=Math.PI*2*i/rotary.length
    const gear=298*t+.82*sin(3*t)+.21*sin(5*t)
    const rumble=sin(gear)+.62*sin(gear*2+.34*sin(38*t))+.36*sin(gear*3+.28)
    const turbine=.24*sin(gear*5+.31*sin(39*t))+.136*sin(gear*11+.107*sin(169*t))
    const valve=(.65+.23*cos(32*t+.257*sin(t))+.12*sin(47*t))
    rotary[i]=tanh(.63*(rumble*(.64+.14*sin(4*t))+valve*turbine))*(.92+.08*cos(7*t))
  }
  rotary[0]=rotary[rotary.length-1]=0
  // The arrest of the arm puts one centred, brief pressure wave under
  // the steel. Upper modes carry the hit through small laptop drivers.
  const stop=sound(.546,({mode,band})=>{
    mode(0,62,.099,1.69,1.92,.013,.018,.0017)
    mode(.003,124,.069,.87,1.23,.011,.043,.0024)
    mode(.005,189,.057,.54,.96,.008,.091,.0021)
    mode(.011,249,.04,.34,.43,.012,.087)
    band(0,413,128,.93,.44,.002,.025)
    band(.011,164,63,1.41,.225,.008,.073)
  })
  // Initial grip of the charge. Keep the socket dry so the sound at
  // full charge is the only voiced metallic note during the windup.
  const collar=sound(.337,({mode,band,record})=>{
    record('silk',0,1.02,.776,.134)
    record('tap',.003,1.51,.465,.101)
    record('close',.004,2.52,1.16)
    record('knock',.093,1.08,.612)
    band(.085,2181,577,.87,.171,.003,.016)
    mode(.086,313,.026,.291,.14,.008,.037)
  })

  // The hot lens lets pressure out through the two exhaust ports on
  // either side of the head. Its crest stays 85 ms into the warning.
  const vent=(p,lag=0)=>sound(.203,({mode,band,record,samples,rate})=>{
    record('pressure',.002,1.27,.843*p)
    record('links',.013,.397,.796/p,.109)
    band(lag,419*p,1410*p,1.43,.302,.085,.023)
    band(.012+lag,877*p,2330*p,2.23,.323,.072,.028)
    band(.021+lag,2614/p,6350/p,1.6,.174,.067,.023)
    band(.003+lag,383,273,1.19,.323,.068,.042)
    // Subdivide the puff like the uneven pairs of cylinders in the roar.
    for(let j=0;j<8;j++){
      const t=.01+.009*j+.0011*j*j
      const pressure=1.16-.95*Math.abs(.087-t)/.087
      mode(t+lag,207*p,.007,.426*pressure,.093,.005,.14)
      mode(t+.0017+lag,847*p,.008,.264*pressure,.156,.015,.122)
      band(t+.0027+lag,1147,2776,2.27,.246*pressure,.0029,.0063)
    }
    // Gate pressure with the actual iris opening. Even when a take's
    // natural hiss peaks early, the strongest puff lands on the flash.
    for(let i=0;i<samples.length;i++){
      const distance=(i/rate-.085)/.013
      samples[i]*=.87+.42*Math.exp(-distance*distance)
    }
  })

  const firstVent=vent(1)

  // Each of Reed's feet seats a metal heel first. A shorter second click
  // carries through the ankle. The sole then draws water out of the ground.
  const sole=variants(4,i=>sound(.353,({mode,band})=>{
    const p=[.87,1.102,.97,1.022][i]
    band(0,231,92,.93,.31,.008,.03)
    band(.009,498,257,1.61,.092,.021,.023)
    mode(.002,97*p,.049,.424,.53,.018,.03,.003)
    mode(.003,169*p,.036,.262,.26,.027,.032,.004)
    mode(.012,324*p,.045,.125,.096,.035,.047,.003)
  }))
  const ankle=variants(3,i=>sound(.249,({mode,band})=>{
    const p=[1.025,.89,1.14][i],seat=.017+.007*i
    for(const [f,a] of [[413,.32],[739,.26],[1536,.172],[2914,.115]]){
      mode(0,f*p,.018,a,.024,.007,.022)
      mode(seat,f*p,.024,a*.8,.027,.007,.013)
    }
    band(.001,2604,728,1.14,.231,.0016,.008)
    band(seat,1786,692,1.08,.22,.0024,.005)
  }))
  const puddle=variants(4,i=>sound(.421,({mode,band})=>{
    const lift=.091+i*.0096
    band(.002,389,165,.86,.358,.013,.025)
    band(.014,938,721,.91,.197,.029,.033)
    band(.019,2251,4331,1.52,.125,.037,.064)
    band(.074,4471,1700,1.42,.087,.062,.069)
    band(lift,973,3261,1.3,.167,.012,.017)
    for(let n=0;n<39;n++){
      const t=.029+.278*random()**1.65
      const f=523+2070*random()**1.42
      const v=(.121+.231*random())*(1-t*2.2)
      mode(t,f,.006+.005*random(),v,-.29,.004,.006,.0008)
      band(t,f,1.8*f,1.32,v*.21,.0016,.006)
    }
    for(const t of [lift-.033,lift+.066,lift+.127]){
      const f=419+random()*391
      mode(t,f,.014,.262,-.47,.006,.009,.001)
      mode(t,f*2.011,.01,.125,-.42,.007,.006,.001)
    }
  }))
  const peat=variants(4,i=>sound(.369,({mode,band})=>{
    const lift=.094+.015*i
    band(.004,544,192,1.64,.234,.016,.044)
    band(.014,1231,294,1.67,.134,.038,.022)
    band(lift,316,1257,2.7,.227,.022,.034)
    band(lift+.007,938,719,.97,.182,.027,.012)
    for(let j=0;j<8;j++){
      const t=lift+.047*random(),f=241+377*random()
      mode(t,f,.008+random()*.01,.249,-.412,.014,.014,.0013)
    }
  }))
  const fronds=variants(4,()=>sound(.33,({band})=>{
    band(0,2147,610,1.36,.163,.039,.036)
    band(.006,5314,1282,1.2,.117,.051,.046)
    for(let j=0;j<10;j++){
      const t=.017+.143*random(),f=2431+1287*random()
      band(t,f,f*1.63,1.98,.069,.007,.013)
    }
  }))
  // Alternate pressure samples leave the earlier footsteps unchanged.
  const iris=[firstVent,vent(.914,.008),vent(1.086),vent(.963)]
  return {flywheel,stop,collar,prime,hydraulics,piston,windDown,earth,mud,reeds,iris,sole,ankle,puddle,peat,fronds}
}
