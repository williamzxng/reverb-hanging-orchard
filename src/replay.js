// A full encounter. Frame numbers are at 60 Hz, while controls are
// sampled on simulation ticks so the performance of the GPU cannot alter it.
// These are ordinary movement and action requests. The duel decides the hits.
export const recording={finalFrame:1845,parries:8,kingParries:2,breaks:3}
const inputs=[
  [18,'forward',1],[201,'forward',0],[358,'parry'],[382,'attack'],[405,'attack'],
  [491,'parry'],[594,'parry'],[623,'press'],[674,'release'],[806,'jump'],[824,'attack'],
  [858,'attack'],[897,'parry'],[919,'attack'],[943,'attack'],[1027,'parry'],
  [1050,'attack'],[1078,'attack'],[1103,'attack'],[1204,'attack'],[1291,'side',1],
  [1301,'roll'],[1329,'side',0],[1335,'forward',1],[1363,'forward',0],[1380,'parry'],
  [1405,'attack'],[1482,'parry'],[1507,'attack'],[1534,'attack'],[1603,'guard',true],
  [1645,'guard',false],[1698,'parry'],[1725,'attack'],[1750,'attack'],[1782,'press'],
  [1840,'release']
]

// Alternate takes share the approach. A late jump trades with the slam,
// or Reed absorbs the first hit and operates a cell during the recovery.
const approach=inputs.slice(0,2)
const repair=[...approach,[407,'repair']]
const exchange=[...approach,[674,'jump'],[692,'attack']]
export function playRecording(duel,take='duel'){
  const track=take==='fall'?approach:take==='trade'?exchange:take==='repair'?repair:inputs
  const commands={forward:0,side:0,guard:false}
  let frame=0,index=0
  function tick(){
    while(index<track.length&&frame===track[index][0]*2){
      const [,name,value]=track[index++]
      if(value!==undefined){
        commands[name]=value
        if(value)duel.input('move')
      }else duel.input(name)
    }
    tick.frame=Math.floor(frame++/2)
    return commands
  }
  tick.frame=0
  return tick
}
