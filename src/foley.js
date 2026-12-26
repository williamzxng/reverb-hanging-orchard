import {duelVoices} from './duel-voices.js'
import {bladeVoices} from './steel.js'
import {kingVoice} from './king-voice.js'
import {kingFall} from './king-fall.js'
import {takes} from './foley-takes.js'

// Bake the close recordings and the larger resonances together during
// warmup. No fetch, media decoder or extra per-hit graph in the game loop.
export function makeFoley(){
  const rate=32000, tau=Math.PI*2
  const {sin,cos,exp,tanh,min,max,floor,sqrt}=Math
  let seed=4289056
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const noise=()=>2*random()-1
  const variants=(count,build)=>Array.from({length:count},(_,i)=>build(i))
  const recordings=new Map()
  function unpack(key){
    if(!recordings.has(key)){
      const pcm=atob(takes[key])
      const signal=new Float32Array(pcm.length/2)
      for(let i=0;i<signal.length;i++){
        const word=pcm.charCodeAt(i*2)|(pcm.charCodeAt(i*2+1)<<8)
        signal[i]=(word<<16)/2147483648
      }
      recordings.set(key,signal)
    }
    return recordings.get(key)
  }

  function sound(seconds,produce,channels=1){
    const length=Math.ceil(rate*seconds)
    const b=new AudioBuffer({sampleRate:rate,numberOfChannels:channels,length})
    for(let c=0;c<channels;c++){
      const samples=b.getChannelData(c)
      // Cue a recording in seconds. Trims use a five-millisecond release.
      function record(key,at,level,speed=1,span=seconds){
        const src=unpack(key),start=Math.round(at*rate)
        const size=min(length-start,Math.round(span*rate),floor((src.length-1)/speed))
        for(let j=0;j<size;j++){
          const index=j*speed,i=floor(index)
          const value=src[i]+(src[i+1]-src[i])*(index-i)
          samples[start+j]+=value*level*min(1,(size-j)/160)
        }
      }

      // A struck mode relaxes towards its resting pitch. Pick a much shorter
      // pitch envelope than the amplitude envelope for the pressure front.
      function mode(t,hz,decay,amp,bend=0,settle=.02,roughness=0,rise=.0006){
        const start=floor(t*rate), step=tau*hz/rate
        const loss=exp(-1/(rate*decay)), relax=exp(-1/(rate*settle))
        const attack=1/(rate*rise),end=min(length,start+Math.ceil(6*decay*rate))
        let phase=0
        for(let i=start;i<end;i++){
          phase+=step*(1+bend+noise()*roughness)
          samples[i]+=sin(phase)*amp*min(1,(i-start)*attack)
          amp*=loss
          bend*=relax
        }
      }

      // Sweep a band of air or grit. Peak time and decay are independent so
      // air can build right up to contact without losing its force on the way.
      function band(t,from,to,q,amp,rise,decay){
        const start=floor(t*rate), peak=start+Math.ceil(rise*rate)
        const end=min(length,peak+Math.ceil(6*decay*rate))
        const loss=exp(-1/(rate*decay)),attack=1/(peak-start)
        const glide=1/((rise+decay*2.2)*rate)
        let x1=0,x2=0,y1=0,y2=0,a=0,b=0,k=0,scale=1
        for(let i=start;i<end;i++){
          if((i-start)%32===0){
            const u=min(1,(i-start)*glide)
            const omega=tau*(from+(to-from)*u*(2-u))/rate
            const alpha=sin(omega)/(2*q)
            k=alpha/(1+alpha)
            a=2*cos(omega)/(1+alpha)
            b=1-2*k
            scale=sqrt(3/k)
          }
          const x=noise(),y=k*(x-x2)+a*y1-b*y2
          x2=x1;x1=x;y2=y1;y1=y
          const u=min(1,(i-start)*attack)
          samples[i]+=y*scale*amp*u*u
          if(i>=peak)amp*=loss
        }
      }

      // Bunched, irregular micro-impacts. Distinct left and right scatter.
      function grains(t,span,count,hz,amp){
        for(let i=0;i<count;i++){
          const u=random(), at=t+span*u*u
          const p=hz*(.57+random()*.86),v=amp*(.43+.57*random())*(1-.72*u)
          band(at,p,p*.7,1.12,v,.00038,.001+random()*.006)
          mode(at+.001,p*1.08,.003+.011*random(),v,.17,.003,.07)
        }
      }
      produce({mode,band,grains,c,samples,rate,record})

      // Round the crest of each material independently. Remove DC and fade
      // the last few milliseconds so even slowed samples stop cleanly.
      let dc=0
      for(let i=0;i<length;i++){
        dc+=.0037*(samples[i]-dc)
        samples[i]=tanh(samples[i]-dc)*min(1,i/5,(length-1-i)/320)
      }
    }
    return b
  }

  // The compact pressure front is mono so the bass survives on one speaker.
  // The quicker, rougher second and third modes carry the blow on small drivers.
  const punch=variants(3,i=>sound(.68,({mode,band})=>{
    const hz=[71,88,57][i],d=[.083,.059,.117][i]
    mode(.001,hz,d,1.12,2.12,.016,.1)
    mode(.003,hz*2.05,d*.77,.68,1.22,.011,.18)
    mode(.008,hz*3.26,d*.65,.34,.63,.012,.19)
    band(0,510,143,.88,.43,.003,.038)
    band(.011,177,74,.69,.26,.017,d)
  }))

  // Solid contact has a hard, close tick and a second much wider crack as
  // the casing yields. Change their spacing and resonances between blows.
  const crack=variants(5,i=>sound(.255,({mode,band,grains})=>{
    const p=[.93,1.21,.72,1.43,1][i],t=[.009,.006,.015,.003,.012][i]
    band(0,4270*p,1290,.62,1.21,.00028,.004)
    band(.0007,1520*p,540,.79,.77,.00072,.011)
    band(t,2750*p,361,.73,.59,.0014,.021)
    mode(.001,450*p,.026,.44,.84,.004,.13)
    mode(t,215*p,.036,.49,.31,.009,.14)
    grains(t,.095,12,2410,.26)
  }))

  const shell=variants(3,i=>sound(.46,({mode,band,grains})=>{
    const p=[317,417,244][i]
    const d=[.059,.046,.076][i]
    // Short, strongly damped partials. Leave the long ringing notes to a parry.
    for(const [ratio,level] of [[1,.54],[1.51,.31],[2.2,.33],[3.57,.24],[5.06,.17],[7.83,.12]]){
      mode(random()*.004,p*ratio,d/(1+ratio*.22),level,.048,.01,.033)
    }
    band(.001,p*6,p*2.4,2,.29,.007,.033)
    band(.007,p*2,p*.6,.88,.23,.014,.054)
    grains(.022,.14,17,p*4,.29)
  }))

  // The bright initial catch, a beating fifth, then a much thinner whine as
  // the blade springs free. Pitch pairs share a centre across the stereo field.
  const ring=sound(2.28,({mode,band,c})=>{
    const notes=[
      [314,.082,.31],[482,.127,.21],[729,.206,.27],[879,.517,.236],
      [884,.329,.127],[1321,.458,.16],[1795,.163,.142],[2140,.197,.099],
      [2638,.24,.074],[3113,.14,.119],[3796,.109,.086],[4983,.087,.065],
      [5878,.066,.077],[7920,.029,.093]
    ]
    for(const [i,[hz,d,v]] of notes.entries()){
      const near=i%2===c
      mode(.001+i*.00029,hz*(near?1:.9991),d,near?v:v*.56,.013,.011,.005)
    }
    mode(.071,1319+c*1.55,.506,.107,.015,.047,.002,.122)
    mode(.126,1758+c*1.07,.286,.047,.004,.043,.002,.091)
    band(.001,6990,3460,1.1,.43,.00054,.016)
    band(.016,4130,7980,1.27,.115,.026,.08)
  },2)
  const sparks=sound(.83,({grains,band})=>{
    band(0,5230,2320,.71,.24,.004,.032)
    grains(.003,.18,27,4650,.29)
    grains(.089,.58,19,2760,.21)
  },2)
  // Different failure patterns for a pierced panel, a torn seam and a
  // shower of fragments. The last few flecks land in the space after a cut.
  const shards=variants(3,i=>sound(.619,({mode,band,grains,c})=>{
    const p=[1.16,.92,.78][i],offset=c*.006
    band(0,3570*p,8210,1.18,.251,.005,.029+i*.009)
    band(.009,8130,1900*p,1.89,.183,.021,.041)
    grains(offset,.084,19+i*7,5320*p,.337)
    for(const at of [[.086,.164,.227],[.049,.132,.184,.335],[.102,.129,.241,.298,.402]][i]){
      const t=at+offset+random()*.019,f=p*(1790+random()*2740)
      const amp=.215*(1-at*1.7)
      mode(t,f,.019,amp,.047,.006,.019)
      mode(t,f*1.84,.011,amp*.73,.029,.008,.014)
      grains(t,.034,4,f,amp*1.2)
    }
  },2))
  const rip=variants(3,i=>sound(.41,({mode,band,grains})=>{
    const p=[1.05,1.34,.76][i]
    band(0,5760*p,713,1.56,.45,.006,.038)
    band(.007,2920,426,1.05,.25,.016,.056)
    mode(.004,690*p,.051,.23,1.23,.014,.12)
    grains(.007,.132,24,1770,.43)
    grains(.06,.21,21,6110,.17)
  }))

  // Ascending leading edge, buffeting centre and falling slipstream. Separate
  // layers let a successful hit arrest the swing while a miss passes the ear.
  const draw=variants(4,i=>sound(.32,({mode,band,record})=>{
    // A physical pass moving air. Each crest meets the same point in
    // Reed's animation, including the shorter returning stroke.
    record(['air1','air4','air3','air2'][i],[.053,.082,.068,.079][i],
      [1.82,1.56,2.3,1.91][i],[.923,1.08,.81,1.02][i])
    if(i===1){
      // A short, late whip on the return. A narrow whistle falls as it passes.
      band(.042,323,777,1.3,.337,.078,.03)
      band(.066,717,2601,1.7,.362,.079,.016)
      band(.115,5250,1730,.93,.238,.037,.016)
      mode(.089,676,.111,.156,1.16,.044,.041,.061)
      return
    }
    if(i===2){
      // The overhead stroke moves a broad cushion of air before the edge.
      band(0,206,331,1.06,.447,.102,.06)
      band(.024,330,1380,1.39,.287,.117,.026)
      band(.086,1920,3170,.85,.219,.06,.018)
      mode(.063,246,.122,.192,1.69,.048,.055,.063)
      return
    }
    const p=i===3?1.48:1
    band(0,193,412*p,1.19,.44,.122,.04)
    band(.012,266,1840*p,1.58,.33,.134,.022)
    band(.049,1080,3920*p,1.1,.18,.105,.018)
    mode(.084,612*p,.113,.179,-.62,.052,.044,.062)
    if(i===3)mode(.021,1590,.078,.168,-.48,.074,.016,.067)
  }))
  // Keep changes in Reed's timing independent of the King's timbre.
  seed=1336930677
  const trail=sound(.36,({mode,band})=>{
    band(0,1620,243,1.4,.41,.005,.047)
    band(0,4040,855,.94,.19,.002,.038)
    mode(0,289,.068,.138,1.77,.033,.061)
  })
  const swing=variants(2,i=>sound(.67,({mode,band,record})=>{
    const p=i?.64:1
    record(i?'air3':'air1',i?.034:.026,1.58,i?.47:.56)
    band(0,135,397*p,1.7,.52,.166,.06)
    band(.016,232,1300*p,1.38,.53,.154,.035)
    band(.033,750,3620*p,.79,.24,.139,.032)
    band(.147,651,77,.82,.46,.038,.071)
    mode(.073,142*p,.222,.38,1.68,.094,.15,.099)
    mode(.105,91*p,.19,.38,.82,.056,.13,.067)
  }))

  const latch=variants(3,i=>sound(.41,({mode,band,grains})=>{
    const p=[.72,1,1.21][i]
    for(const t of [0,.016+i*.005,.061+i*.017]){
      const hz=(480+random()*230)*p
      band(t,hz*4,hz,.73,.47,.00047,.006)
      mode(t,hz,.021,.338,.031,.011,.024)
      mode(t,hz*2.77,.017,.23,.028,.009,.045)
    }
    grains(.017,.18,14,1797,.29)
  }))
  const load=sound(1.12,({band,mode,grains})=>{
    // The cylinder takes up slack in discrete teeth before its pitch rises.
    for(let j=0;j<15;j++){
      const f=128+sin(j*.64)*19+j*10,t=j*.014+j*j*.00082
      mode(t,f,.049,.296,.16,.032,.056)
      mode(t,f*2.29,.035,.15,.29,.017,.044)
      band(t,f*3.81,f*2.1,2,.115,.003,.011)
    }
    band(0,87,373,1.82,.35,.297,.123)
    mode(.024,97,.51,.45,-.46,.18,.079,.261)
    mode(.068,286,.28,.185,-.41,.164,.056,.16)
    grains(.116,.47,24,1680,.12)
  })
  const vent=sound(1.18,({band,grains})=>{
    band(0,1500,258,.77,.35,.012,.14)
    band(.007,3910,910,1.52,.26,.037,.217)
    band(.019,7800,5290,.62,.21,.023,.138)
    grains(.01,.33,24,2910,.12)
  })
  const ignition=sound(.39,({band,mode})=>{
    band(0,4730,950,.66,.29,.001,.014)
    for(const [t,f] of [[0,739.99],[.057,1479.98]]){
      mode(t,f,.048,.31,-.22,.009,.002,.004)
      mode(t,f*1.5,.05,.14,-.22,.008,.003,.003)
    }
  })
  const fracture=sound(1.2,({band,mode,grains,c})=>{
    for(let i=0;i<6;i++){
      const t=.01*i+i*i*.007+random()*.004,f=430-i*49
      band(t,3120,513,1.4,.47,.001,.017)
      mode(t,f,.114,.38,.68,.022,.142)
      mode(t,f*3.2,.081,.21,.48,.045,.048)
    }
    band(.012,1180,139,2.75,.39,.049,.123)
    mode(.041,108+c*.82,.215,.27,2.41,.101,.065)
    grains(.044,.65,43,1590,.44)
  },2)
  const splash=variants(3,i=>sound(.538,({band,grains,mode})=>{
    band(.001,626,191,.91,.36,.006,.022)
    band(.006,2150,871,.63,.24,.019,.041)
    grains(.004,.23,37,3270,.269)
    grains(.012,.29,22,930,.36)
    for(let j=0;j<7;j++){
      mode(.021+random()*.13,420+random()*1690,.013,.123,-.38,.011,.086)
    }
    mode(0,134+i*17,.026,.31,.97,.011,.062)
  }))

  // Low stone reflections arrive in clusters. No pitched drum underneath
  // the storm, so the next actual hit can still cut through it.
  const thunder=sound(3.91,({band,grains,c})=>{
    band(0,892,163,.76,.287,.004,.069)
    band(.002,189,72,.81,.48,.026,.21)
    grains(0,.192,24,473,.249)
    for(const [at,amp] of [[.093,.38],[.319,.317],[.807,.217],[1.39,.146],[2.17,.117]]){
      const t=at+c*.043+random()*.067
      band(t,151+noise()*76,39,.99,amp,.068+at*.07,.287+at*.105)
      band(t,309+noise()*81,72,.86,.318*amp,.104,.229)
    }
  },2)
  const drone=sound(3.93,({mode,band,c})=>{
    for(const [ratio,amp] of [[1,.51],[1.5,.25],[2.003,.26],[3,.126],[4.009,.089],[7.019,.051]]){
      mode(.017*ratio,73.42*ratio+c*.42,1.07,amp,-.052,.33,.017,.241)
    }
    band(.047,112,264,1.62,.118,.208,.466)
  },2)

  // A second pass through the air for each stroke. These crest at the same
  // point as the original takes, but the edge and the air arrive separately.
  seed=3191421452
  const brush=variants(4,i=>sound(.31,({mode,band,record})=>{
    const pitch=[1,.87,.61,1.38][i],start=[.031,.084,.009,.063][i]
    record(['air2','air3','air1','air4'][i],[.069,.082,.031,.078][i],
      [1.75,1.94,1.68,1.9][i],[.99,1.09,.76,1.05][i])
    band(start,262*pitch,711*pitch,1.86,.39,.128-start,.029)
    band(.105,913*pitch,3820*pitch,2.43,.28,.044,.013)
    mode(.077,548*pitch,.095,.37,.95,.042,.013,.052)
    if(i===2)band(.008,114,283,.97,.38,.11,.042)
    if(i===3)mode(.09,1354,.06,.29,-.57,.041,.007,.046)
  }))

  // The moving part of a rebuff. The trailing scrape clears the low
  // contact sound, then the edge gives a small, higher pitched reply.
  const skate=variants(3,i=>sound(.371,({mode,band,record,samples,rate})=>{
    const p=[.93,1.076,.998][i]
    record('knock',0,1.817,.616*p,.136)
    record(['skid','teeth','links'][i],.003,[.68,.815,.851][i],.72*p,.16)
    record('rivet',.001+i*.006,[1.43,1.51,1.46][i],.443*p)
    record('pressure',.032,.54,.832*p)
    band(.015,3375,1214,1.42,.104,.041,.028)
    mode(.024,1629*p,.067,.121,.027,.018,.009,.02)
    // The return damps out as the hand closes. Keep the last bright
    // fraction of a second exclusive to Reed's successful deflection.
    const close=floor(.139*rate)
    for(let j=close;j<samples.length;j++)samples[j]*=(samples.length-j)/(samples.length-close)
  }))
  // Keep the charged hit stable across catch edits.
  seed=3846399656
  // On a downward blow a second plate gives way much later.
  const crush=sound(.52,({mode,band,grains})=>{
    band(0,1230,420,.87,.52,.004,.014)
    for(const [t,p] of [[.046,203],[.073,142]]){
      mode(t,p,.063,.74,.34,.019,.084)
      mode(t,p*2.46,.032,.39,.19,.012,.043)
      band(t,2500,204,.93,.77,.001,.018)
      grains(t,.121,17,1220,.41)
    }
  })

  // Seed each family independently. Changing one strike must not change
  // the motor, the storm or the King's voice.
  seed=2467308742
  const fall=kingFall({sound,variants})
  seed=136148248
  const machine=duelVoices({sound,variants,random})
  seed=1281025104
  const efforts=kingVoice({sound,random})
  seed=409906199
  const blade=bladeVoices({sound,variants,random})
  return {punch,crack,shell,ring,sparks,shards,rip,draw,trail,swing,latch,load,vent,ignition,
    fracture,splash,thunder,drone,brush,skate,crush,...fall,...machine,...efforts,...blade}
}
