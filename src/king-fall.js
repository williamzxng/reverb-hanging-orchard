// Build the King's failing supports from the same close steel takes as
// his moving joints. Keep the hand, knees and chest on separate triggers
// so a pause or a slow frame cannot send the fall ahead of the animation.
export function kingFall({sound,variants}){
  // The lens flash follows the killing blow by 115 ms. Separate those
  // contacts with silence, then scatter the smaller fragments outwards.
  const rupture=sound(.88,({record,mode,grains,c})=>{
    record('bright',0,2.34,1.05,.03)
    record('tap',.002,2.18,.79,.029)
    const t=.115
    record('strike',t,2.39,.82)
    record('plate',t+.003,2.24,.5)
    record('glance',t+.013,1.47,1.13)
    record('links',t+.045+c*.036,1.22,.71+c*.19)
    grains(t+.019,.48,32,4271,.38)
    mode(t+.002,54,.179,1.12,2.62,.024,.026)
    mode(t+.004,166,.109,.63,.34,.037,.032)
  },2)

  // Ring the actual hammer stroke through the shell. Each resonator is
  // driven by the recording, then free to decay. The upper bell wavers
  // over an open fifth. Keep the low D common to both ears.
  const knell=sound(3.18,({record,samples,rate,c})=>{
    record('anvil',0,1.48,.574,.193)
    record('clash1',.021,1.33,.86,.27)
    const input=samples.slice(0,Math.ceil(.3*rate))
    const ring=new Float32Array(samples.length)
    for(const [hz,decay,amp] of [[73.42,.62,.47],[146.83,.99,.53],[293.66,.85,.38],
      [440+c*.57,.7,.28],[589+c*1.5,.6,.27],[878+c*2,.55,.23],[1517+c*5,.25,.16]]){
      const r=Math.exp(-1/(decay*rate)),a=2*r*Math.cos(2*Math.PI*hz/rate)
      let previous=0,last=0,peak=0
      for(let j=0;j<ring.length;j++){
        ring[j]=(input[j]??0)+a*last-r*r*previous
        previous=last
        last=ring[j]
        peak=Math.max(peak,Math.abs(last))
      }
      const level=amp/Math.max(.001,peak)
      for(let j=0;j<ring.length;j++)samples[j]+=ring[j]*level
    }
  },2)

  // The palm plants, three fingers slap the wet deck, then a loaded
  // elbow clicks home. Keep this brighter and smaller than the chest.
  const lastPalm=sound(.56,({record,mode})=>{
    record('knock',0,3.05,.486)
    record('tap',.007,1.74,.37)
    record('mud3',.013,2.12,.71)
    record('jawPin',.041,1.42,.671)
    record('lock',.089,1.53,.712)
    mode(.004,84,.074,.93,1.45,.017,.04)
    mode(.009,247,.085,.61,.34,.011,.02)
  })
  const buckle=sound(.75,({record,mode,band})=>{
    record('stop',0,1.73,.465)
    record('links',.008,2.01,.543)
    record('slam',.047,2.75,.527)
    record('rivet',.128,1.61,.67)
    record('chafe',.169,1.61,.408)
    record('pressure',.182,1.15,.564)
    mode(.031,99,.073,.93,.74,.039,.031)
    mode(.098,291,.13,.27,.31,.064,.029)
    band(.26,816,135,1.39,.19,.227,.058)
  })

  // Broadside impact, a section peeling away, then loose hardware
  // bouncing down both sides. Never repeat the stagger at half speed.
  const hull=sound(1.52,({record,mode,band,c})=>{
    record('slam',0,3.04,.43)
    record('plate',.002,2.89,.336)
    record('anvil',.014,1.28,.284)
    record('mud2',.017,1.92,.515)
    record('skid',.021+c*.047,1.43,.49+c*.06)
    mode(.003,51,.193,1.46,1.38,.026,.038)
    mode(.006,114,.186,.82,.55,.032,.045)
    band(.011,393,78,1.4,.46,.039,.17)
    record('jawPin',.163+c*.082,2.03,.53+c*.086)
    record('links',.292-c*.059,1.4,.633)
    record('tap',.382+c*.143,.96,.58+c*.17)
    record('rivet',.612+c*.127,.68,.73+c*.22)
    mode(.225,71,.142,.51,.8,.013,.024)
  },2)
  const bleed=sound(.85,({record,band})=>{
    record('lock',0,1.45,1.22)
    record('pressure',.039,1.29,.48)
    band(.044,3276,1112,1.44,.115,.022,.141)
  })
  // One lower contact on the King's casing. Use the same close steel
  // recordings as a deflection, with the plate ringing out underneath.
  const stagger=variants(3,i=>sound(.56,({record,c})=>{
    const p=[.954,1,1.047][i]
    record(['clash1','clash2','clash3'][i],0,[1.23,1.39,1.95][i],.57*p)
    record('plate',.002,1.64,.52*p)
    record('anvil',.005+c*.0007,1.45,.60*p)
  },2))
  return {stagger,rupture,knell,lastPalm,buckle,hull,bleed}
}
