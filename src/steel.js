// Close microphones give the edge, ratchet and casing their texture. A few
// body modes let those short recordings read at the scale of the two rigs.
// All of these are baked at warmup. The game only plays finished samples.
export function bladeVoices({sound,variants}){
  const edges=['clash1','clash2','clash3']
  const tips=['glance','strike','bright']
  const cast=['knock','tap','links']

  // A perfect deflection opens up after contact. Keep the rasp and the
  // bright partials apart in time so a stop has a different silhouette
  // from a hit, even through a small speaker or over the music.
  const steel=variants(3,i=>sound(1.96,({record,mode,band,c})=>{
    const p=[1,.974,1.027][i]
    const spring=[.032,.046,.027][i]
    const near=c===i%2
    record(edges[i],0,[1.78,1.51,2.1][i],[.623,.565,.568][i])
    record(tips[(i+1)%3],.003,1.02,.835*p)
    record('stop',.003,1.29,.69*p,.23)
    record('teeth',spring+(near?0:.0027),near?.72:.51,.707*p)
    band(.001,8344,2704,.67,.46,.0012,.008)
    band(.006,4631,7355,2.3,.115,.018,.039)
    // A bend as the metal comes free, followed by an uneven decay. Only
    // the first pair are in the same phase across the two channels.
    for(const [f,life,level] of [[345,.057,.293],[979,.066,.146],
      [2279,.176,.112],[2742,.294,.128],[3407,.338,.108],
      [3919,.149,.064],[4631,.291,.126],[5172,.14,.081]]){
      const right=f>2000&&c
      mode(.001,f*p+(right?1.51:0),life,level,.018,.014,.004)
      if(f>2000)mode(spring,(f+(right?2.11:-1.43))*p,life*.88,
        level*(near?.632:.374),-.018,.027,.003,.023)
    }
  },2))
  // A charged hit goes through the heavier casing.
  const jaw=variants(3,i=>sound(.92,({record,mode,band,c})=>{
    const p=[.934,1.086,1][i],gap=[.023,.038,.017][i]
    record('stop',0,1.9,.477*p,.329)
    record(cast[i],.0007,1.35,.622*p,.214)
    record(edges[(i+2)%3],.003,1.23,.437*p,.172)
    record('links',gap+c*.002,.862,.48*p,.289)
    band(.001,3172,543,.9,.477,.002,.028)
    for(const [f,d,a] of [[148,.096,.373],[263,.105,.328],[527,.142,.23],
      [837,.108,.198],[1471,.125,.206],[3657,.084,.124]]){
      mode(.001,f*p,d,a,.065,.011,.016)
      mode(gap,f*p+c*.75,d*.89,a*.643,-.035,.023,.005)
    }
  },2))
  // The King's closed palm catches a stroke. Start with the hard rim,
  // load the plate, then let a row of pins seat in the frame. The return
  // of the blade travels separately, on the far side of the hit stop.
  const shield=variants(4,i=>sound(.731,({record,mode,band,c})=>{
    const p=[1,.92,1.063,.973][i],delay=[.013,.006,.019,.009][i]
    const near=c===i%2
    record(tips[(i+1)%3],0,[1.68,1.31,1.85,1.72][i],.523*p,.121)
    record('plate',.001,[1.63,1.77,1.56,1.72][i],.617*p)
    record('anvil',delay,1.51,.704*p)
    record('jawPin',delay+.003+(near?0:.0019),near?1.01:.776,.933*p)
    band(.001,4781,817,1.14,.36,.00069,.009)
    mode(.003,144*p,.069,.574,.83,.009,.023)
    mode(.009,343*p,.074,.196,.132,.008,.024)
    mode(delay,823*p+c*1.14,.107,.174,-.024,.027,.007)
    mode(delay+.017,1827*p+c*1.93,.114,.121,.011,.023,.004,.011)
  },2))
  // Clean cut. Alternate the two close surfaces as well as the rebound.
  const kiss=variants(3,i=>sound(.429,({record,mode,band,c})=>{
    const p=[1.05,.962,1][i],gap=[.013,.019,.026][i]
    record(tips[i],0,[2.24,2.3,1.51][i],.632*p,.146)
    record(cast[(i+1)%3],.001,i===1?1.01:1.81,.531*p,.142)
    record('slam',.002,1.04,.951*p,.137)
    record(edges[(i+1)%3],gap+c*.0013,.714,.831*p,.114)
    band(0,5330,1909,.68,.34,.0004,.0097)
    mode(.002,432*p,.036,.276,.12,.017,.042)
    mode(.005,1233*p,.046,.154,.041,.008,.013)
    mode(gap,2329*p+c*1.2,.064,.112,-.019,.023,.009)
  },2))
  // A caught blow transfers into Reed's forearm. The steel has no time
  // to ring here. The second click is a physical brace giving way.
  const block=variants(3,i=>sound(.4,({record,mode,band})=>{
    const p=[1,.93,1.1][i]
    record(tips[(i+2)%3],0,1.45,.496*p,.102)
    record('knock',.002,2.39,.48*p,.188)
    record('slam',.003,1.66,.685*p)
    record('lock',.012,.839,1.21*p,.168)
    band(.003,1190,471,1.3,.385,.006,.029)
    mode(.001,307*p,.062,.497,.18,.008,.023)
    mode(.023,672*p,.054,.267,-.022,.029,.032)
  }))
  // Moving, non-tonal material can pan out across the room independently
  // of the centre impact. The reflected sound no longer drives the bass.
  const spring=variants(3,i=>sound(.67,({record,band,grains,c})=>{
    const at=.001+c*.003
    record(['skid','chafe','slide'][i],at,[.86,1.28,1.46][i],[.759,.898,.802][i])
    band(at,2703,4512,1.4,.096,.027,.071)
    grains(.056,.207,16,5680,.135)
  },2))
  const scrape=variants(3,i=>sound(.358,({record,band,grains})=>{
    const p=[.93,.813,1.091][i]
    record(['links','skid','teeth'][i],0,[1.42,1.42,1.28][i],p,.217)
    record(tips[i],.013,1.17,1.19*p,.126)
    band(.004,2879,826,2.7,.163,.021,.042)
    grains(.013,.082,12,2770,.148)
  }))
  // A hand closing round the grip is a small, close sound. Preserve the
  // difference between a first raise, a return to guard and actual contact.
  const lift=variants(3,i=>sound(.321,({record,band})=>{
    record('silk',0,1.82,[1.09,.931,.82][i])
    record(['air3','air4','air2'][i],.005,.686,1.05)
    band(.004,1121,344,.91,.095,.073,.038)
  }))
  const relay=variants(3,i=>sound(.304,({record,mode,band})=>{
    const seat=[.064,.073,.059][i]
    const p=[1,.917,1.08][i]
    record('lock',0,2.23,.081/seat)
    record('links',.003,.52,.834*p,.126)
    record(tips[i],seat,i===2?.428:.785,.583*p,.087)
    record('tap',seat+.012,1.32,.586*p,.109)
    record('close',.026,1.48,.92*p,.192)
    mode(seat,263*p,.027,.321,.23,.007,.028)
    mode(seat+.004,978*p,.043,.166,.114,.008,.027)
    band(seat,2640,718,.87,.274,.0014,.005)
  }))

  // The charge is one continuous movement, ending in a distinct latch.
  // Interrupting this sample also releases all the moving foley.
  const drawbow=sound(.609,({record,mode,band,c})=>{
    record('chafe',0,1.37,.754)
    record('slide',.166,1.6,.649+c*.004,.349)
    record('teeth',.369,.795,.74,.162)
    record('lock',.379,1.93,.814,.158)
    record('slam',.348,1.23,.516,.261)
    band(.126,318,125,1.6,.28,.341,.041)
    band(.191,1785,3460,3.2,.093,.277,.031)
    mode(.157,107,.362,.533,-.289,.247,.054,.318)
    mode(.246,236,.239,.254,-.167,.21,.073,.222)
  },2)
  const flash=sound(.534,({record,mode,band,c})=>{
    record('strike',0,2.24,.802)
    record('tap',.002,1.43,.62)
    band(.001,6218,1293,1.12,.242,.001,.008)
    mode(.002,2283+c*1.26,.087,.119,.009,.013,.002)
    mode(.011,4311+c*1.49,.051,.096,-.023,.019,.002)
  },2)
  const drawcut=sound(.366,({record,mode,band})=>{
    record('silk',0,1.78,1.193)
    record('air2',.007,2.32,.956)
    record('bright',.003,.879,.854,.087)
    record('skid',.014,.929,1.29,.105)
    band(.002,253,1211,.98,.53,.073,.023)
    band(.018,731,3912,1.6,.297,.061,.023)
    mode(.024,293,.083,.437,1.09,.028,.187,.052)
  })

  // A little ring-off at the end of a connected cut. Use different stress
  // points on each return. Leave the longer pitched sustain to the parry.
  const answer=variants(3,i=>sound(.758,({record,mode,band,c})=>{
    const t=.006+c*.003
    record(edges[i],t,.911,[.724,.642,.717][i],.238)
    band(t,7120,2927,2.55,.061,.017,.068)
    for(const [j,[f,d,v]] of [[726,.06,.179],[1579,.099,.112],
      [2691,.153,.133],[3717,.171,.084],[5513,.076,.069]].entries()){
      mode(t,f+c*1.52,d,v*(j%3===i?1.21:.72),.02,.017,.004,.015)
    }
  },2))
  // One closure and a single, high glint at the same instant. The spin
  // before this cue only displaces air.
  const sheath=sound(1.17,({record,mode,c})=>{
    record('close',0,2.1,1.17)
    record('lock',.006,1.39,1.03)
    record('glance',.084,1.56,.756)
    for(const [f,a,d] of [[256,.47,.044],[995,.177,.091],[3531,.12,.214],[5397,.06,.143]])
      mode(.086,f+c*1.31,d,a,.018,.015,.003)
  },2)
  return {steel,spring,jaw,shield,kiss,block,scrape,lift,drawbow,flash,drawcut,relay,answer,sheath}
}
