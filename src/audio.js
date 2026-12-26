import {makeFoley} from './foley.js'
import {makeInstruments,victoryPhrase} from './music.js'
import {makeOrchardAudio,basinResponse} from './orchard-audio.js'
import {CUT_SECONDS,CHARGE_SECONDS,GLINT_LEAD,SWING_LEAD,moves,releaseImpact} from './duel.js'

const clamp=x=>Math.min(1,Math.max(-1,x))
const vary=(spread=.055)=>1+(Math.random()*2-1)*spread
const overhead=move=>move==='slam'||move==='leap'||move==='hammer'
const sendLevel=.62

// Never repeat a take immediately within the same family. Keep the
// pitch of the parry and the final bell intentional, even in a rapid exchange.
export function createAudio(){
  let ctx,bank,draws,loops,output,ambience,soundscape,response,wet,instruments
  let duel,front,contact,send,motion,tails,background,ground,drawGain,collarGain,thunderGain,windup,irisGain
  let muted=false,paused=false,rain=1,bossPan=0,proximity=1,nextWind=0
  let now=0,groundAt=-1,overdrive=false,ended=false
  let cutAt=-1,stroke=0
  let motor,motorPan,motorGain,active=false,load=0
  let chain=0,lastClash=-2
  const lastTake=new Map()
  const playing=new Set()

  function prepare(){
    if(bank||!globalThis.AudioBuffer)return
    bank=makeFoley()
    instruments=makeInstruments(false)
    draws=bank.draw.map((sound,i)=>[sound,bank.brush[i]])
    loops=makeOrchardAudio()
  }
  function take(samples){
    const previous=lastTake.get(samples)
    const i=previous===undefined ? Math.floor(Math.random()*samples.length) :
      (previous+1+Math.floor(Math.random()*(samples.length-1)))%samples.length
    lastTake.set(samples,i)
    return samples[i]
  }
  function gain(value,destination){
    const n=ctx.createGain()
    n.gain.value=value
    n.connect(destination)
    return n
  }
  function environment(){
    ambience=gain(1,output)
    soundscape=loops.connect(ctx,ambience,rain)
    motorGain=gain(0,ambience)
    motorPan=ctx.createStereoPanner()
    motorPan.connect(motorGain)
    motor=ctx.createBufferSource()
    motor.buffer=bank.flywheel
    motor.loop=true
    motor.playbackRate.value=.88
    motor.connect(motorPan)
    motor.start()
  }
  function effects(){
    // One room per encounter. Muting a send alone would still let a
    // previous impact echo through a restart or a quick unmute.
    wet=gain(1,output)
    const reflections=ctx.createConvolver()
    reflections.normalize=false
    reflections.buffer=response
    reflections.connect(gain(.176,wet))
    const room=ctx.createBiquadFilter()
    room.type='highpass'
    room.frequency.value=212
    room.Q.value=.63
    room.connect(reflections)
    duel=gain(1,output)
    duel.connect(room)
    front=gain(1,duel)
    // Send the moving edge and metal a little farther across the basin.
    // The direct path, steps and ambience keep their original gain.
    contact=gain(1,front)
    send=gain(sendLevel,room)
    contact.connect(send)
    motion=gain(1,contact)
    tails=gain(1,contact)
    background=gain(1,front)
    drawGain=collarGain=ground=thunderGain=windup=irisGain=null
    groundAt=-1
  }
  function retire(){
    const t=ctx.currentTime
    chain=0;lastClash=-2
    cutAt=-1
    for(const bus of [duel,wet]){
      bus.gain.cancelScheduledValues(t)
      bus.gain.setTargetAtTime(0,t,.003)
    }
    // Stop delayed sounds too, even if the clock is frozen in the menu.
    for(const source of playing)source.stop(t+.014)
    playing.clear()
    effects()
    ambience.gain.cancelScheduledValues(t)
    ambience.gain.setTargetAtTime(1,t,.016)
  }
  function setup(){
    const Constructor=globalThis.AudioContext||globalThis.webkitAudioContext
    if(!Constructor)return
    prepare()
    if(!bank)return
    ctx=new Constructor({latencyHint:'interactive'})
    // A soft ceiling only rounds coincident peaks. Preserve the attack and
    // the quiet between strikes instead of lifting the whole room after a hit.
    const ceiling=ctx.createWaveShaper()
    ceiling.curve=Float32Array.from({length:4097},(_,i)=>{
      const x=(i/2048-1)*3
      return Math.abs(x)<.46 ? x : Math.sign(x)*(.46+.293*Math.tanh((Math.abs(x)-.46)/.293))
    })
    ceiling.oversample='2x'
    ceiling.connect(ctx.destination)
    output=gain(0,ceiling)

    response=basinResponse(ctx)
    effects()
    environment()
  }
  function level(){
    if(!ctx)return
    const t=ctx.currentTime
    output.gain.cancelScheduledValues(t)
    output.gain.setTargetAtTime(muted||paused?0:.208,t,.014)
  }
  function start(){
    if(!ctx)setup()
    if(!ctx)return
    if(ctx.state!=='running'&&!paused)ctx.resume().catch(()=>{})
    level()
  }
  function mute(value){
    if(value&&!muted&&ctx)retire()
    muted=!!value
    level()
  }
  function pause(value){
    paused=!!value
    if(!ctx)return
    level()
    if(paused)ctx.suspend().catch(()=>{})
    else ctx.resume().catch(()=>{})
  }
  function weather(value){
    rain=value
    soundscape?.weather(rain)
    if(!rain&&thunderGain)thunderGain.setTargetAtTime(0,ctx.currentTime,.046)
  }
  function position(pan=0,range=4,gust=0,listener,camera){
    bossPan=clamp(pan)*.76
    proximity=Math.max(.49,Math.min(1,4.7/(range+.02)))
    if(!ctx||paused)return
    if(ctx.currentTime<nextWind)return
    const t=ctx.currentTime
    nextWind=t+.046
    soundscape.position(gust,listener,camera)
    // Idle combustion is positional. Raise the revs throughout a loaded
    // windup and unload on first contact, even on a miss.
    motorGain.gain.setTargetAtTime(active?proximity*(.071+load*.058+(overdrive?.026:0)):0,t,.123)
    motorPan.pan.setTargetAtTime(bossPan,t,.066)
    motor.playbackRate.setTargetAtTime(.88+.17*Number(overdrive)+.26*load,t,load?.273:.143)
  }

  // Schedule the whole gesture on the audio clock. A long render frame
  // cannot stretch the time between the crack, the body and the rebound.
  function play(buffer,level,rate=1,pan=0,delay=0,bus=front,endPan=pan,travel=0){
    const t=now+delay
    const src=ctx.createBufferSource()
    src.buffer=buffer
    src.playbackRate.value=rate
    const lane=gain(level,bus)
    if(buffer.numberOfChannels===1||pan||travel){
      const panner=ctx.createStereoPanner()
      panner.pan.setValueAtTime(clamp(pan),t)
      if(travel)panner.pan.linearRampToValueAtTime(clamp(endPan),t+travel)
      src.connect(panner)
      panner.connect(lane)
    }else src.connect(lane)
    playing.add(src)
    src.onended=()=>playing.delete(src)
    src.start(t)
    return lane.gain
  }
  function dip(bus,depth,hold,release){
    const a=bus.gain
    a.cancelScheduledValues(now)
    a.setTargetAtTime(depth,now,.004)
    a.setTargetAtTime(1,now+hold,release)
  }
  function focus(heavy=false){
    const time=heavy?.147:.089
    dip(ambience,heavy?.16:.42,time,.125)
    dip(background,heavy?.105:.31,time,.128)
    dip(motion,heavy?.09:.23,time,.086)
    dip(wet,heavy?.26:.58,time*.51,.064)
    // A landing may resolve into a deflection, guard or wound in the same
    // simulation tick. Keep its ground spray, yield the close mic to contact.
    if(ground&&now-groundAt<.032)ground.gain.setValueAtTime(.28,now)
  }
  function stopDraw(){
    if(drawGain)drawGain.setTargetAtTime(0,now,.008)
    if(collarGain)collarGain.setTargetAtTime(0,now,.005)
    drawGain=collarGain=null
  }
  function draw(detail,duration){
    const index=detail==='counter'?3:detail==='charged'?2:detail||0
    const side=[1,-1,.34,.79][index]
    // Use the actual animation duration so air and counter cuts crest at
    // contact even when they use a different stroke from their take.
    const lead=.43*(duration??(index===3?CUT_SECONDS[0]*.92:CUT_SECONDS[index]))
    // The recorded passes peak at 139–153 ms. Leave room for both the
    // later crest and playback variation before the contact cuts them off.
    const speed=.148/(lead-.029)
    drawGain=play(take(draws[index]),[.354,.318,.442,.422][index],speed*vary(.026),
      side*.72,0,motion,-side*.36,lead)
    play(take(bank.latch),.066,1.55*vary(),side*.31,0,motion)
  }
  // Build tension across connected strikes by bringing the returning edge
  // up and closer to contact. Avoid turning the impacts into a scale.
  function ringOut(level,pan,heavy=false){
    chain=now-lastClash<1.04?Math.min(4,chain+1):0
    lastClash=now
    const pitch=[.927,1.055,.992,1.109,1.047][chain]
    play(take(bank.answer),level*(1+chain*.13),pitch*(heavy?.819:1)*vary(.028),
      pan,.039-chain*.007,tails)
  }
  function hit(detail,critical){
    const counter=detail==='counter',charged=detail==='charged',heavy=detail===2||charged
    const i=counter?3:charged?2:detail||0
    const side=i===1||counter?-1:1,pan=bossPan*.48
    focus(counter||heavy)
    dip(tails,critical?.27:.49,.084,.118)
    // Keep the opening cut compact, let the return skate up the ribs and
    // hold the low end back for the downward blow and the counter.
    play(take(bank.kiss),[.746,.72,.809,.849][i],[.99,1.117,.862,1.057][i]*vary(.028),pan,0,contact)
    play(take(bank.crack),.139,1.39*vary(.081),pan)
    play(bank.punch[counter?0:i],[.415,.289,.516,.457][i],
      [1.08,1.29,.93,.87][i]*vary(.076),pan*.18,[.006,.002,.013,.002][i])
    play(take(bank.scrape),[.337,.395,.292,.381][i],(i===1?1.083:.816)*vary(.06),
      pan,.007,contact,-side*.61,.093)
    play(bank.shell[counter?1:i],.144,vary(.074),pan,.011)
    ringOut(critical?.276:.226,pan,heavy)
    if(charged){
      play(take(bank.jaw),.372,.833*vary(.014),pan,.014)
      play(bank.fracture,.214,.928,pan,.077)
      play(bank.crush,.235,1.1,pan,.039)
      play(bank.punch[2],.38,.786,0,.08)
    }
    if(critical){
      play(take(bank.steel),charged?.57:counter?.354:heavy?.32:.264,
        [1.08,1.19,.881,.968][i]*vary(.032),pan,.008,tails)
      play(take(bank.shards),[.228,.209,.258,.311][i],vary(.127),-side*.21,[.034,.068,.093,.018][i])
      if(counter)play(bank.ring,.113,1.127*vary(.012),-.11,.033,tails)
    }else if(heavy||overdrive){
      play(take(bank.shards),.182,vary(.146),-side*.29,.026)
    }else play(bank.sparks,.116,1.57*vary(),-side*.22,.019,tails)
  }
  function swing(move){
    const high=overhead(move)
    const lead=SWING_LEAD
    const side=move==='hammer'?-.66:high?.24:move==='sweep'?-1:1
    const start=bossPan*.44+side*.79,end=bossPan*.2-side*.66
    // The lens owns the first half of this beat. Even in overdrive the
    // air crests just before impact, with a slightly faster travelling edge.
    const delay=overdrive?.016:0
    play(bank.swing[high?1:0],(high?.427:.363)*proximity,.17/(lead-.027-delay)*vary(.017),
      start,delay,motion,end,lead*1.38)
    play(bank.trail,.192*proximity,(high?.56:.79)*vary(),bossPan,lead*.88,motion,end,lead*.65)
  }
  function deflect(move){
    const high=overhead(move)
    const pitch=({leap:.968,slam:.91,hammer:.937,sweep:1.055,backhand:1}[move]||1)*vary(.014)
    const pan=bossPan*.31,side=move==='sweep'?-1:1
    focus(true)
    play(take(bank.crack),.204,1.373*vary(.046),pan)
    play(bank.stop,high?.849:.78,high?.928:1.04,0,.004)
    play(take(bank.steel),.782,pitch,pan,.0008,contact)
    play(take(bank.spring),.469,pitch,pan,.009,tails,-side*.44,.194)
    if(high)play(take(bank.piston),.227,.766*vary(),-.146,.084,tails)
    play(bank.sparks,.193,1.07*vary(.13),-side*.32,.009,tails)
    play(take(bank.scrape),.223,1.105*vary(.078),pan,.008,front,side*.71,.083)
    play(take(bank.shards),.18,1.04*vary(),side*.55,.119,tails)
    ringOut(.165,pan)
  }
  function repel(pan,speed){
    stopDraw()
    focus(true)
    lastClash=-2
    // The side and the load come from Reed's actual cut on this tick.
    // A replay seek or an isolated sound preview defaults to the return.
    const move=now-cutAt<.024?stroke:1
    const side=move===1||move==='charged'?-1:1
    const heavy=move===2||move==='charged'
    const rate=speed*(heavy?.844:move===0?.945:1)*(overdrive?1.039:1)
    play(take(bank.shield),heavy?.905:.865,rate,pan*.57,0,contact)
    play(take(bank.crack),.156,1.29*rate,pan,.001)
    play(bank.punch[heavy?2:0],heavy?.646:.556,.91*speed,pan*.28,.004)
    play(take(bank.piston),.211,.82*rate,pan,.021)
    // Contact locks for 113 ms. The edge slips back towards its origin as
    // the character recoils, while the palm remains over the arm's pan.
    play(take(bank.skate),.643,rate,pan*.63,.108,tails,side*.63,.158)
    play(take(bank.scrape),.184,1.12*rate,pan,.013,contact,-side*.37,.077)
    play(bank.snort,.172,.875*speed,pan,.164)
  }
  function impact(move){
    if(!overhead(move))return
    focus(true)
    groundAt=now
    ground=gain(proximity*(move==='hammer'?.79:1),front)
    play(bank.punch[2],.77,.803*vary(),bossPan*.34,0,ground)
    play(take(bank.crack),.43,.548*vary(),bossPan,0,ground)
    play(take(bank.splash),.49,.614*vary(),bossPan,.024,ground)
    play(bank.fracture,.248,.804*vary(),bossPan,.067,ground)
    play(take(bank.earth),.361,.514*vary(),bossPan*.52,.027,ground)
  }

  function footfall(name,side,floor={}){
    const {water=.39,mud=.47,metal=0,plants=0,speed=4}=floor
    const mech=name==='tread'
    const gain=mech?proximity*1.31:name==='plant'?.94:.62+Math.min(1,speed/6.5)*.46
    const pan=mech?bossPan+side*.17:side*.198
    const rate=(mech?.693:1.117)*vary(.134)
    const pool=.17+Math.min(1,rain*.51)*.14+.74*water
    const solid=1-.43*water-.4*plants
    if(mech){
      play(take(bank.earth),gain*solid*.328,rate,pan,0,background)
      play(bank.punch[2],gain*.29,.959,pan*.68,0,background)
      play(take(bank.splash),gain*pool*.357,rate*1.09,pan,.006,background)
      if(mud>.066)play(take(bank.mud),gain*mud*.322,rate,pan,.008,background)
      if(plants>.075)play(take(bank.reeds),gain*plants*.39,rate,-pan,.015,background)
      if(metal>.11)play(bank.shell[1],gain*metal*.305,rate*.72,pan,.002,background)
      play(take(bank.piston),gain*.232,rate,pan,.022,background)
      play(take(bank.latch),gain*.126,rate*.843,pan,.088,background)
      play(bank.snort,gain*(overdrive?.22:.153),rate*(overdrive?1.37:1.07),pan,.041,background)
      return
    }
    play(take(bank.sole),gain*(.241+.047*solid),rate,pan,0,background)
    play(take(bank.ankle),gain*(.052+.166*metal),rate,pan*.89,.007,background)
    play(take(bank.puddle),gain*pool*.398,rate*.89,pan,.019,background)
    if(mud>.066)play(take(bank.peat),gain*mud*.311,rate*.934,pan,.003,background)
    if(plants>.075)play(take(bank.fronds),gain*plants*.294,rate,-pan,.012,background)
    if(metal>.11)play(bank.shell[1],gain*metal*.185,rate*.79,pan,.001,background)
  }
  function event(name,detail,floor,duration){
    if(!ctx)return
    now=ctx.currentTime
    // A restart from the pause panel must retire the old voices even if the
    // context is currently suspended or the player has muted the game.
    if(name==='reset'){
      retire()
      overdrive=active=ended=false
      nextWind=load=0
      motorGain.gain.setTargetAtTime(0,now,.006)
      motor.playbackRate.setTargetAtTime(.88,now,.028)
      return
    }
    if(name==='cancelCharge'){stopDraw();return}
    // Simulated frames can advance silently during a console seek. Restore the
    // current engine load, without a queue of old strikes or warning sounds.
    if(name==='phase')overdrive=true
    if(name==='ignition'||name==='awake')active=true
    if(name==='won'||name==='lost'){
      ended=true
      active=false
      if(thunderGain)thunderGain.setTargetAtTime(0,now,.018)
    }
    if(name==='windup'||name==='brace'||name==='heave')load=1
    if(name==='break'||name==='impact'||name==='repel'||name==='vent'||ended){
      load=0
      if(windup)windup.gain.setTargetAtTime(0,now,.009)
      if(irisGain)irisGain.setTargetAtTime(0,now,.005)
      windup=irisGain=null
    }
    if(muted||paused)return

    // Vary the iris by its pressure sample instead of shifting its timing.
    const speed=name==='glint'?1:vary(),pan=bossPan,foot=detail?1:-1
    switch(name){
      case 'step':
      case 'tread':
      case 'plant':
        footfall(name,foot,floor)
        break
      case 'charge':
        stopDraw()
        dip(ambience,.68,CHARGE_SECONDS,.14)
        drawGain=play(bank.drawbow,.43,.52/CHARGE_SECONDS,-.17,0,motion)
        collarGain=play(bank.collar,.242,.934,-.18,0,motion)
        break
      case 'charged':
        stopDraw()
        play(bank.flash,.372,1,-.17,0,tails)
        play(bank.punch[1],.243,1.25,0,.004)
        break
      case 'release': {
        stopDraw()
        const power=detail??1
        const lead=releaseImpact(power)
        drawGain=play(bank.drawcut,.52+.246*power,.078/(lead-.018),-.64,0,motion,.69,lead)
        collarGain=play(take(bank.scrape),.296,1.177,-.39,0,motion,.44,lead)
        break
      }
      case 'brace':
        play(take(bank.piston),.271*proximity,.93,pan,0,motion)
        play(take(bank.latch),.176*proximity,.82*speed,pan,.043,motion)
        break
      case 'repel':repel(pan,speed);break
      case 'draw':draw(detail,duration);break
      case 'cut': {
        const side=detail===1?1:detail===2?-.35:-1
        cutAt=now;stroke=detail
        stopDraw()
        play(bank.trail,detail==='charged'?.65:.399,(detail==='charged'?.615:detail===2?.76:1.12)*speed,0,0,motion,side*.78,.122)
        break
      }
      case 'critical':
      case 'hit':hit(detail,name==='critical');break
      case 'ignition':
        play(take(bank.piston),.322,.704*speed,pan)
        play(bank.prime,.391,.984,pan,.027,background)
        play(bank.wake,.391,.917,pan,.057)
        play(take(bank.latch),.214,.632,pan,.13)
        break
      case 'heave':
        play(bank.punch[2],.441,.918*speed,.26*pan,.042)
        play(take(bank.crack),.266,.523*speed,pan,.04)
        play(bank.strain,.384,.719,pan,.085)
        play(bank.hydraulics[2],.295,.709,pan,.062,motion)
        play(take(bank.latch),.297,.56*speed,pan,.182)
        break
      case 'vent':
        play(bank.vent,.153,.902*speed,pan,0,background,-.59,.24)
        play(bank.vent,.115,1.22*speed,pan,.042,background,.62,.19)
        break
      case 'awake':
        play(bank.pounce,.367,.697,pan,.063)
        play(take(bank.piston),.252,.858*speed,pan,.067)
        play(bank.load,.131,.61,pan,.031,background)
        break
      case 'phase':
        play(take(bank.piston),.391,.648,pan,.123)
        play(bank.roar,.578,.91,pan,.149)
        play(bank.load,.178,.83,pan,.138,background)
        play(bank.vent,.132,.929,pan,.29,background)
        break
      case 'windup': {
        windup=gain(proximity,motion)
        const m=moves[detail],leap=detail==='leap',short=detail==='backhand'
        const duration=m.duration*(overdrive?.93:1)
        const preparation=leap?.23*duration:m.contact*duration-GLINT_LEAD
        const rate=short?1.25:Math.max(.72,.47/preparation)
        play(take(bank.latch),.248,.798*speed,pan,0,windup)
        play(short?bank.snort:bank.strain,overdrive?.509:.421,rate,pan,
          Math.max(0,preparation-.494/rate),windup)
        play(take(bank.hydraulics),.257,rate*speed,pan,.012,windup,pan+(detail==='sweep'?-.35:.35),.41/rate)
        if(detail==='hammer'||detail==='slam'){
          play(bank.load,.177,rate*speed,pan,.027,windup)
          play(bank.piston[2],.28,.727*speed,pan,preparation*.64,windup)
        }
        break
      }
      case 'glint':
        // Preserve the timing at long range and when the visual flash is reduced.
        irisGain=play(take(bank.iris),.482*(.8+.2*proximity),overhead(detail)?.97:1.03,pan*.59)
        break
      case 'launch':
        stopDraw()
        play(take(bank.puddle),.314,1.18*speed,.144)
        play(bank.draw[0],.32,1.317*speed,-.2,0,motion,.22,.136)
        break
      case 'land':
        play(bank.punch[1],.309,1.24*speed)
        play(take(bank.sole),.427,.826*speed,.17,.013)
        play(take(bank.puddle),.338+.175*(floor?.water??.33),speed,0,.006)
        break
      case 'jump':
        play(bank.punch[0],.542*proximity,.822*speed,pan)
        play(take(bank.splash),.427*proximity,.709*speed,pan)
        play(take(bank.latch),.321*proximity,.629*speed,pan,.041)
        play(bank.pounce,.532*(.48+.52*proximity),overdrive?1.08:.984,pan,.007,motion,pan*.44,.49)
        play(bank.swing[1],.181*proximity,.831*speed,pan,.013,motion,0,.26)
        break
      case 'pushOff':
        play(bank.pounce,.423*proximity,1.47*speed,pan,0,motion,detail*.47,.26)
        play(take(bank.latch),.41*proximity,.93*speed,pan)
        play(bank.vent,.145*proximity,1.71*speed,pan,.011,motion,detail*.47,.26)
        play(bank.punch[1],.47*proximity,.81*speed,pan,.013)
        break
      case 'brake':
        play(bank.punch[2],.573*proximity,.84*speed,pan)
        play(take(bank.splash),.497*proximity,.78*speed,pan,.014)
        play(take(bank.latch),.267*proximity,.641*speed,pan,.047)
        play(bank.snort,.296*proximity,.78*speed,pan,.036)
        break
      case 'swing':swing(detail);break
      case 'impact':impact(detail);break
      case 'deflect':deflect(detail);break
      case 'evade':
        play(bank.trail,.452,(detail==='vault'?.78:.6)*speed,.047,0,front,-.71,.11)
        break
      case 'guard':
        stopDraw()
        focus()
        lastClash=-2
        play(take(bank.block),.912,speed,pan,0,contact)
        play(bank.punch[0],.428,.944*speed)
        play(take(bank.crack),.164,1.16*speed,pan)
        play(bank.shell[2],.273,.846*speed,pan,.003)
        play(take(bank.scrape),.186,.885*speed,-.21,.027)
        break
      case 'broken':
        play(bank.fracture,.437,1.18*speed,0,.04)
        play(bank.sparks,.33,.917*speed,.13,.011)
        break
      case 'hurt':
        stopDraw()
        lastClash=-2
        focus(true)
        dip(tails,.09,.17,.171)
        play(bank.punch[2],.728,.847*speed)
        play(take(bank.crack),.562,.614*speed,-.18)
        play(bank.rip[2],.398,.628*speed,.18,.016)
        play(bank.drone,.247,.67,0,.053,background)
        break
      case 'raise': {
        stopDraw()
        const v=detail==='resume'?.41:1
        play(take(bank.relay),.429*v,speed,.3,0,motion,-.037,.076)
        play(take(bank.lift),.276*v,1.09*speed,.164,0,motion,0,.072)
        break
      }
      case 'roll':
        stopDraw()
        play(bank.swing[0],.292,.913*speed,.26,0,motion,-.47,.29)
        play(take(bank.earth),.25,.69*speed,-.23,.097)
        play(take(bank.mud),.31*(floor?.mud??.58),.944*speed,-.19,.223)
        play(take(bank.splash),.361,.94*speed,.19,.083)
        play(take(bank.latch),.159,1.48*speed,-.21,.246)
        play(bank.punch[1],.238,1.19*speed,-.21,.382)
        break
      case 'repair':
        play(take(bank.latch),.226,1.36*speed,-.21)
        play(take(bank.brush),.172,1.163,-.34,0,motion,0,.215)
        break
      case 'cell':
        play(take(bank.relay),.208,1.283,0)
        play(bank.ignition,.342,.793,-.12)
        play(bank.ring,.216,1.336,.14,.107,tails)
        play(bank.vent,.132,1.89,0,.07)
        break
      case 'break':
        // Let the parry and its room tail continue through the lower hit.
        play(take(bank.stagger),.572,1,pan*.52,.104,contact)
        break
      case 'lastPalm':
        play(bank.lastPalm,.61,1,pan-.27,0,contact)
        play(take(bank.splash),.395,.71,pan-.27,.018)
        break
      case 'flick':
        play(bank.brush[1],.255,1.18*speed,.51,0,motion,-.68,.122)
        break
      case 'buckle':
        play(bank.buckle,.601,1,pan-.16,0,contact,pan+.21,.39)
        break
      case 'shutdown':
        play(bank.bleed,.318,1,pan+.31,0,contact)
        break
      case 'sheathe':
        play(bank.sheath,.624,1,-.12)
        break
      case 'knee':
        play(bank.shell[1],.465,.784,-.216)
        play(take(bank.mud),.396,.83,-.196,.004)
        play(bank.punch[1],.414,1.061,0)
        break
      case 'lastGrip':
        play(bank.collar,.32,.619,.197)
        play(take(bank.kiss),.277,.814,.158,.066,tails)
        break
      case 'fall':
        play(take(bank.earth),.412,.636,-.132)
        play(bank.punch[0],.569,.852,-.074)
        play(take(bank.splash),.449,.791,-.161,.011)
        play(take(bank.latch),.265,.7,.17,.119)
        break
      case 'collapse':
        focus(true)
        play(bank.hull,.732,1,pan*.41,0,contact)
        play(take(bank.splash),.467,.613*speed,pan,.029,front,-.56,.207)
        play(take(bank.earth),.352,.538,pan,.114)
        break
      case 'won':
        // The killing cut or parry has already started. Let its edge through,
        // choke the outgoing voices, then open the room on the lens burst.
        for(const bus of [front,send]){
          const level=bus===send?sendLevel:1
          bus.gain.cancelScheduledValues(now)
          bus.gain.setTargetAtTime(.39*level,now,.001)
          bus.gain.setTargetAtTime(0,now+.03,.005)
          bus.gain.setTargetAtTime(level,now+.59,.123)
        }
        dip(wet,.025,.115,.061)
        dip(ambience,.035,.37,.282)
        // Let the low pressure pulse land before the brief silence.
        play(bank.punch[2],.59,.885,0,0,duel).setTargetAtTime(0,now+.027,.004)
        play(bank.rupture,.698,1,pan*.28,0,duel)
        play(bank.knell,.542,1,0,.158,duel)
        play(bank.stall,.265,.91,pan,.273,duel)
        play(bank.bleed,.142,.77,pan,.709,duel)
        // Let the bell speak first. The six closing notes share the
        // encounter's mute/reset path and fade under the last pose.
        for(const [at,voice,key,length,level] of victoryPhrase){
          const {buffer,key:root,release}=instruments[voice]
          const note=play(buffer,level*1.18,2**((key-root)/12),0,at,duel)
          note.setTargetAtTime(0,now+Math.min(4.12,at+length),Math.min(.12,release))
        }
        break
      case 'lost':
        stopDraw()
        dip(ambience,.14,.76,.42)
        play(bank.windDown,.236,1.175,-.11,.066)
        play(bank.drone,.379,.892,0,.079)
        play(bank.drone,.343,.666,0,.416)
        play(bank.punch[2],.392,.751,0,.534)
        break
      case 'thunder': {
        const strength=Math.max(0,clamp(detail?.strength??1))
        if(strength&&rain&&!ended)
          thunderGain=play(bank.thunder,.124*strength,vary(.11),clamp(detail?.pan??0)*.68,0,background)
        break
      }
    }
  }
  return {prepare,start,mute,event,pause,weather,position}
}
