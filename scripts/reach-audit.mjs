// Exercise the live rigs and FX in the same order as a browser frame.
// Combat advances at 120 Hz independently of the selected pose interval.
// --extended runs independent rate-specific inputs. --reversals probes
// backsteps, rolls, direction changes and partial draws. The --takeoff
// suite varies charge, spacing and the first airborne foot. Add --csv to
// write only the selected report(s) under captures/process.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {Worker,isMainThread,workerData,parentPort} from 'node:worker_threads'
import {Line3,Vector3,Vector2,Vector4,Scene} from 'three'
import {createKing} from '../src/king.js'
import {createReed} from '../src/reed.js'
import {Duel,moves,STEP} from '../src/duel.js'
import {stageFighters} from '../src/contact.js'
import {playRecording} from '../src/replay.js'
import {createFX} from '../src/fx.js'
import {lensCue} from '../src/optics.js'
import {armorProbe} from './armor-probe.mjs'

const labels={live:'input_sequences',air:'aerial',matrix:'posed_encounters',holdout:'mixed_angles',stress:'random_30',extra:'random_66'}
const impacts=new Set(['hit','critical','guard','deflect','repel'])
const round=n=>+n.toFixed(3)

function extendedSummary(jobs){
  const gapCountsMM={},airborne={reedOnly:0,kingOnly:0,both:0,any:0}
  let sequences=0,tradedStrikes=0
  for(const {items} of jobs){
    sequences+=new Set(items.map(row=>row[0])).size
    for(const row of items){
      const [gap,,,reedAir,kingAir,trade]=row.slice(8)
      gapCountsMM[gap]=(gapCountsMM[gap]??0)+1
      if(reedAir||kingAir){
        airborne.any++
        if(reedAir&&kingAir)airborne.both++
        else if(reedAir)airborne.reedOnly++
        else airborne.kingOnly++
      }
      if(trade)tradedStrikes++
    }
  }
  return {sequences,gapCountsMM,airborne,tradedStrikes}
}

async function report(){
  const hash=()=>createHash('sha256').update(readFileSync('dist/REVERB.html')).digest('hex').slice(0,16)
  const build=hash(),reversals=process.argv.includes('--reversals')
  const takeoff=process.argv.includes('--takeoff')
  const extended=takeoff||reversals||process.argv.includes('--extended')
  const suite=takeoff?'takeoff':reversals?'reversals':'extended'
  const jobs=extended?[24,30,40,60,120].map(hz=>({hz,suite})):
    Object.keys(labels).flatMap(suite=>(suite==='extra'?[60]:[30,60,120]).map(hz=>({hz,suite})))
  let next=0
  async function run(){
    while(next<jobs.length){
      const job=jobs[next++]
      const worker=new Worker(new URL(import.meta.url),{workerData:job})
      job.items=await new Promise((resolve,reject)=>{
        worker.once('message',resolve)
        worker.once('error',reject)
        worker.once('exit',code=>{if(code)reject(new Error('Worker exit '+code))})
      })
    }
  }
  await Promise.all(Array.from({length:4},run))
  if(hash()!==build)throw Error('Game rebuilt during reach test')
  const reports=extended?[[`reach-${suite}`,[suite]]]:
    [['reach-tests',['live','air','matrix','holdout']],['reach-stress',['stress','extra']]]
  for(const [file,keys] of reports){
    const header='build,suite,hz,sequence,event,seconds,phase,king,angle_degrees,separation_m,nearest_part,blade_to_hull_mm,spark_to_hull_mm,spark_to_blade_mm'
    const rows=[header+(extended?',reed_airborne,king_airborne,traded_strike':'')]
    const gaps=[]
    for(const {suite,hz,items} of jobs)if(keys.includes(suite))for(const row of items){
      rows.push([build,takeoff?'toe_push':reversals?'reversals_112':extended?'random_102':labels[suite],hz,...row].join(','))
      gaps.push(row[8])
    }
    const summary={build,contacts:gaps.length,within20mm:gaps.filter(d=>d<=20).length,maxGapMM:Math.max(...gaps)}
    if(extended)Object.assign(summary,extendedSummary(jobs))
    console.log(file,summary)
    if(process.argv.includes('--check')&&(!gaps.length||summary.maxGapMM>3))
      throw Error(file+' failed the 3 mm edge tolerance')
    if(process.argv.includes('--csv'))writeFileSync('captures/process/'+file+'.csv',rows.join('\n')+'\n')
  }
}

function measure({suite,hz}){
  const reversals=suite==='reversals'
  const ticks=120/hz,out=[]
  const r=createReed(),k=createKing(),{nearest,refresh}=armorProbe(r,k)
  const glow=new Vector4()
  const air={uniforms:{age:{value:0},pressureRing:{value:new Vector4()},clashGlow:{value:glow},
    impactWave:{value:new Vector4()}},wind:new Vector2(-1,.28)}
  const fx=createFX(new Scene(),r,k,air)
  const blade=Array.from({length:29},()=>new Vector3())
  const segment=new Line3(),closest=new Vector3()
  function session(label){
    const stage=stageFighters(r,k),queue=[]
    let previous=0
    const emit=(name,value)=>{if(impacts.has(name))queue.push([name,value])}
    function step(d){
      if(!previous)k.update(0,{action:'studio',time:0})
      const dt=d.time-previous
      if(!dt&&!queue.length)return
      stage(d,dt)
      previous=d.time
      if(!queue.length)return
      const {b,p}=d
      r.hilt.parent.updateWorldMatrix(true,false)
      blade.forEach((v,j)=>{
        const t=j/28
        v.set(0,.118*t*t,.113+.998*t).applyMatrix4(r.hilt.parent.matrixWorld)
      })
      refresh()
      const {dist,mesh}=nearest(blade)
      const aim=Math.atan2(p.x-b.x,p.z-b.z)-b.yaw
      const angle=Math.round(Math.atan2(Math.sin(aim),Math.cos(aim))*180/Math.PI)
      for(const [name,value] of queue){
        fx.event(name,value)
        const spot=new Vector3(glow.x,glow.y,glow.z)
        const spark=nearest([spot]).dist
        let offset=Infinity
        for(let j=0;j<28;j++){
          segment.set(blade[j],blade[j+1]).closestPointToPoint(spot,true,closest)
          offset=Math.min(offset,spot.distanceTo(closest))
        }
        const row=[label,name,round(d.elapsed),p.phase,b.action,angle,round(d.distance),mesh,dist,spark,Math.round(offset*1000)]
        // The jump includes a grounded preload. A fatal trade can put
        // Reed straight into the defeated state, bypassing the hurt pose.
        if(suite==='extended'||reversals||suite==='takeoff')row.push(p.y>0,b.y>0,!!p.tradedMove)
        out.push(row)
      }
      queue.length=0
    }
    return {step,emit}
  }

  // Exercise queued clicks, held charges, returns at different delays,
  // early guards and air cuts. Keep a repeatable random stream per run.
  function live(type,opts={}){
    const {step,emit}=session(type+(opts.label||''))
    const d=new Duel(emit),record=playRecording(d)
    const replay=type==='record'||type==='realclick'
    const toSteps=seconds=>Math.round(seconds/STEP)
    let release=-1,i=0
    const tap=(len=.066)=>{d.input('press');release=i+toSteps(len)}
    if(type==='realclick'){
      const input=d.input.bind(d)
      d.input=key=>key==='attack'?tap():input(key)
    }
    if(!replay)d.input('move')
    const repeat=['mash','orbitSafe','jumpMash','mashGuard','full','mix','button'].includes(type)
    const answer=['counter','counter2','counter3','smart','chargeCounter','goal'].includes(type)
    let seed=reversals?1717+Math.floor(opts.interval*83542):1,close=false,next=0,count=0,guardEnd=-1,parry=-1,respond=-1,last=0,read=''
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    for(;i<toSteps(opts.seconds||40);i++){
      const {b,p,distance}=d
      if(!p.hp||!b.hp)break
      if(distance<3.31)close=true
      if(release===i)d.input('release')
      let forward=1,side=0
      if(type==='guard'&&!i)d.input('parry')
      const start=opts.start==='time'?i>=toSteps(opts.startTime):opts.start==='wake'?d.engaged:close
      if(repeat&&start){
        if(i>=next){
          const wait=opts.interval??.17
          if(reversals&&count%5===3&&random()<.32)d.input('roll')
          if(type==='full'){if(p.action==='idle')tap(reversals?.35+.49*random():.994)}
          else if(type==='mashGuard'&&count%2===0){d.input('parry');guardEnd=i+toSteps(wait*.98)}
          else if(type==='jumpMash'&&count%6===0)d.input('jump')
          else if(type==='mix'&&random()>=.80)d.input('parry')
          else if(type==='button')d.input('attack')
          else if(reversals&&type==='mash')tap(.09+.69*random())
          else if(reversals&&type==='mix')tap(.045+.91*random())
          else tap(reversals?.06:.066)
          next=i+toSteps(wait*(1+(opts.jitter??0)*(random()-.5)))
          count++
        }
        if(type==='orbitSafe'){side=1;forward=.5}
      }
      if(answer){
        if(read!==b.action)read=''
        if(!read&&lensCue(b)>=.5){
          read=b.action
          parry=i+toSteps((opts.delay??.188)+(random()-.5)*.035)
        }
        if(i===parry){d.input('parry');guardEnd=i+toSteps(.086)}
        if(d.parries>last){
          last=d.parries
          respond=i+toSteps(opts.counterDelay??.117)
          count=0
        }
        if(i===respond){
          tap(type==='chargeCounter'?1.16:.066)
          const reps=type==='counter3'?3:type==='counter2'?2:1
          respond=++count<reps?i+toSteps(.49):-1
        }
        if((type==='goal'||type==='smart')&&!d.hitstop&&p.action==='idle'&&d.engaged&&distance<2.79&&respond<0){
          const m=moves[b.action],lead=m&&!b.hit?m.contact*b.duration-b.t:99
          if(lead>.81){
            if(b.action==='stagger'&&b.duration-b.t>1.68)tap(1.02)
            else if(b.action==='stagger'||type==='smart')tap()
          }
        }
      }
      if(reversals&&opts.side&&d.engaged){
        side=distance<5&&Math.sin(d.time*4.731)>.03?Math.sign(opts.side):0
        if(distance<2.6&&Math.cos(d.time*4.16)<-.43)forward=-1
        else if(distance<3&&Math.cos(d.time*4.16)<0)forward=0
      }else if(!reversals&&opts.side&&distance<3.7)side=opts.side*(Math.cos(d.time*.9)>=0?1:-1)
      d.step(STEP,replay?record():{forward,side,guard:type==='guard'||i<guardEnd})
      if(i%ticks===ticks-1||d.state!=='play')step(d)
    }
  }

  function scenario(label,distance,angle,z,mode,style){
    const {step,emit}=session(label)
    const d=new Duel(emit),{p,b}=d
    Object.assign(b,{x:0,z,yaw:0})
    Object.assign(p,{x:distance*Math.sin(angle),z:z+distance*Math.cos(angle),yaw:Math.PI+angle})
    d.engaged=true;d.pattern=1;d.wakeTime=4;d.patience=3;d.distance=distance
    d.input('move')
    if(mode==='stagger')d.stagger()
    else if(moves[mode])d.bossMove(mode)
    let released=-1,defended=false,next=-1,parry=-1,steady=style==='guard'
    const hold=(i,length=.067)=>{d.input('press');released=i+Math.round(length*120)}
    const until=style==='guard'?(moves[mode].duration*moves[mode].contact+.06):mode==='stagger'?2.22:moves[mode]?moves[mode].duration*moves[mode].contact+1.55:2.3
    for(let i=0;i<until*120;i++){
      if(steady&&i===0)d.input('parry')
      const lead=moves[b.action]?moves[b.action].contact*b.duration-b.t:Infinity
      if(!steady&&moves[mode]&&!defended&&lead<.113){d.input('parry');defended=true}
      if(!moves[mode]&&i===12)hold(i,style==='heavy'?1.07:.067)
      if(!moves[mode]&&style==='light'&&(i===71||i===137))hold(i)
      if(d.parries&&parry===-1){parry=i;next=i+14}
      if(next===i){hold(i,style==='heavy'?1.03:.072);if(i-parry<34&&style==='light')next=i+59}
      if(i===released)d.input('release')
      d.step(STEP,{guard:steady,forward:0,side:0})
      if(i%ticks===ticks-1)step(d)
    }
  }
  if(suite==='live'){
    for(const t of ['record','realclick','guard','mash','full','jumpMash','smart','counter','counter2','counter3','chargeCounter','goal'])live(t)
    live('counter2',{label:'-right',side:.74})
    live('counter2',{label:'-left',side:-.72,counterDelay:.25})
    live('counter2',{label:'-late',counterDelay:.36})
  }else if(suite==='angle'){
    live('counter2',{label:'-right',side:.74})
    live('counter2',{label:'-left',side:-.72,counterDelay:.25})
    for(const d of [2.03,2.55,3.14,3.64])for(const [theta,z] of [[-.76,-6.8],[.76,-6.8],[1.42,.2],[-1.95,2.1]])for(const style of ['light','heavy'])scenario(['stagger',d,theta,z,style].join('/'),d,theta,z,'stagger',style)
  }else if(suite==='holdout'){
    for(const j of [-1,1])for(const n of [1,2,3])live(n===1?'counter':'counter'+n,{label:'-ho'+j+'_'+n,side:j*(.24+n*.21),counterDelay:.115+.043*n})
    let seed=0x6262
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
    for(let i=0;i<124;i++){
      const d=2+rand()*1.45,theta=(rand()-.5)*4.9,z=rand()*11.7-7
      const style=rand()>.57?'heavy':'light'
      scenario(['flank',i,style].join('/'),d,theta,z,'stagger',style)
    }
  }else if(suite==='air'){
    const offsets=[30,35,40,45,47,48,49,50,51,53,56,60,63,66]
    for(const delay of offsets)for(const mode of ['normal','stagger','windup'])for(const distance of [2.08,2.35,2.58,2.71]){
      const label=[mode,delay,distance].join('/')
      const {step,emit}=session(label)
      const d=new Duel(emit),{p,b}=d
      const z=1.84
      Object.assign(b,{x:0,z,yaw:0})
      Object.assign(p,{x:0,z:z+distance,yaw:Math.PI})
      d.engaged=true;d.pattern=1;d.wakeTime=4;d.patience=2.9;d.distance=distance
      d.input('move')
      if(mode==='stagger')d.stagger()
      else if(mode==='windup')d.bossMove('slam')
      for(let i=0;i<156;i++){
        if(i===12)d.input('jump')
        if(i===12+delay)d.input('press')
        if(i===20+delay)d.input('release')
        d.step(STEP,{guard:false,forward:0,side:0})
        if(i%ticks===ticks-1)step(d)
      }
    }
  }else if(suite==='matrix'){
    for(const move of Object.keys(moves)){
      for(const d of move==='leap'?[2.37,4.85,8.5]:[2.05,2.8,3.92]){
        for(const [theta,z] of [[0,1.8],[-.62,-6.8],[.87,3.2]]){
          for(const style of ['guard','light','heavy'])scenario([move,d,theta,z,style].join('/'),d,theta,z,move,style)
        }
      }
    }
    for(const move of ['stagger','idle'])for(const d of [2.03,2.55,3.14,3.64]){
      for(const [theta,z] of [[0,1.8],[-.76,-6.8],[.76,-6.8],[1.42,.2],[-1.95,2.1]]){
        for(const style of ['light','heavy'])scenario([move,d,theta,z,style].join('/'),d,theta,z,move,style)
      }
    }
  }else if(suite==='takeoff'){
    // Seed the beginning of both leaps on different sections of the
    // incline. Time ordinary inputs around the instant each foot lifts.
    // A jab case starts from an open combo window after the first slash.
    for(const hunt of [false,true])for(let n=0;n<336;n++){
      let seed=(n+hz*331+(hunt?238:0))*0xe5a
      const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
      const gap=n>=252?3.0+rand()*.74:1.985+rand()*1.03,angle=rand()*2.4-1.2
      const duration=[19,30,39,47,52,68,92][n%7],jab=n>=196&&n<294
      const contactTick=Math.round(60+13*rand())
      const release=contactTick-(16-Math.floor(Math.min(1,(duration-17)/62.4)*6))
      const {step,emit}=session([hunt?'hunt':'leap',jab?'jab':'draw',n].join('-'))
      const d=new Duel(emit),{p,b}=d
      const z=rand()*16-8
      Object.assign(b,{x:0,z,yaw:angle})
      Object.assign(p,{x:gap*Math.sin(angle),z:z+gap*Math.cos(angle),yaw:Math.PI+angle,combat:1})
      d.engaged=true;d.pattern=1;d.wakeTime=4;d.patience=5;d.distance=gap
      d.seq=['leap']
      d.input('move')
      const side=rand()*2-1
      for(let i=-60;i<=82;i++){
        if(i===0){b.phase=hunt?1:0;d.bossMove('leap')}
        if(jab){
          if(i===contactTick-21){d.lastAttack=d.time-.63;d.input('attack')}
        }else{
          if(i===release-duration)d.input('press')
          if(i===release)d.input('release')
        }
        d.step(STEP,{side:i>release?side:0})
        if(i%ticks===0){
          step(d)
          if(p.hit)break
        }
      }
    }
  }else if(suite==='extended'){
    const styles=['jumpMash','chargeCounter','mix','mash','mashGuard','full','counter3','jumpMash','jumpMash','button']
    let state=0xb6448846+2239*hz
    const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
    for(let i=0;i<102;i++){
      const start=['time','wake','near'][i%3]
      live(styles[i%styles.length],{label:'-'+i,start,startTime:3.6+1.39*rand(),
        interval:.104+.418*rand(),jitter:.68,side:rand()*2-1,
        counterDelay:.11+.24*rand(),delay:.152+.07*rand(),seconds:23})
    }
  }else if(reversals){
    const styles=['jumpMash','full','mash','button','jumpMash','mix','counter3','jumpMash','mashGuard','jumpMash']
    let state=0x1b84c669+5263*hz
    const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
    for(let i=0;i<112;i++){
      const start=['time','wake','near'][i%3]
      live(styles[i%styles.length],{label:'-'+i,start,startTime:3.3+1.95*rand(),
        interval:.148+.40*rand(),jitter:.86,side:rand()*2-1,
        counterDelay:.11+.24*rand(),delay:.152+.07*rand(),seconds:20})
    }
  }else if(suite==='stress'||suite==='extra'){
    const extra=suite==='extra'
    const styles=extra?
      ['jumpMash','orbitSafe','mash','jumpMash','jumpMash','mash','button','counter3','mashGuard','jumpMash']:
      ['mash','jumpMash','full','counter2','counter3','orbitSafe','mix','button','mashGuard','chargeCounter']
    let state=extra?0x8df3c280:0x95ad7c27
    const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
    for(let i=0;i<(extra?66:30);i++){
      const type=styles[i%10]
      const near=i%3===1?'wake':i%3===2?'near':'time'
      live(type,{label:'-'+i,start:near,startTime:3.8+.84*rand(),interval:.155+.285*rand(),jitter:.45,side:rand()*1.76-.88,counterDelay:.11+.24*rand(),delay:.152+.07*rand(),seconds:20})
    }
  }
  return out
}

if(isMainThread)await report()
else parentPort.postMessage(measure(workerData))
