// Render the same cue sheet through either revision of the game audio.
// Keep the dynamics of each take and match loudness for comparison.
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import * as timing from '../src/duel.js'
import {playRecording,recording} from '../src/replay.js'

const endings=process.argv.includes('--ending')
const fight=process.argv.includes('--fight')
const previous=process.argv.slice(2).find(arg=>!arg.startsWith('--'))
const source=resolve(previous||'.','src/audio.js')
const out=resolve(process.env.LISTEN_OUT||'captures/sound')
const ffmpeg=process.env.FFMPEG||'ffmpeg'
const rate=48000
const {GLINT_LEAD,SWING_LEAD}=timing
// Run the same presses through each revision's action clock. Isolate
// Reed from the King and add the armour response on each real cut.
function bladeTrack({Duel,STEP}){
  const cues=[[1.75,'guard']]
  let tick=0
  const duel=new Duel((name,detail)=>{
    const t=tick*STEP
    if(name==='draw')cues.push([t,name,detail,null,duel.p.duration])
    else if(name==='cut'){
      cues.push([t,name,detail],[t,detail==='charged'?'critical':'hit',detail])
    }else if(['raise','charge','charged','release','cancelCharge'].includes(name)){
      cues.push([t,name,detail])
    }
  })
  for(const [time,button] of [[.3,'parry'],[1.25,'parry'],[2.78,'attack'],[3.44,'attack'],
    [4.07,'attack'],[5.3,'press'],[6.53,'release'],[8.1,'press'],[8.48,'parry'],[10,null]]){
    while(tick<Math.round(time/STEP)){duel.step(STEP);tick++}
    if(button)duel.input(button)
  }
  return cues
}
const buildTiming=previous?await import(pathToFileURL(resolve(previous,'src/duel.js'))):timing
const score=[]
for(const [at,move,result] of [[1,'sweep','guard'],[3,'sweep','repel'],
  [5,'sweep','deflect'],[7,'slam','deflect'],[9,'backhand','deflect']]){
  if(result==='repel')score.push([at-.167,'draw',1,null,buildTiming.CUT_SECONDS[1]],[at-.15,'brace'],[at,'cut',1],[at,'repel'])
  else score.push([at-GLINT_LEAD,'glint',move],[at-SWING_LEAD,'swing',move],
    [at,'impact',move],[at,result,move])
}
const clips=[
  ['duel',11,score],
  ['blade',10,bladeTrack(buildTiming)],
  ['machine',10,[
    [.3,'step',0,{water:.53,mud:.3,plants:.77,speed:2}],[.75,'step',1,{water:.35,mud:.7,plants:.91,speed:2}],
    [1.2,'step',0,{water:.93,speed:5}],[1.43,'step',1,{water:.95,speed:5}],
    [2,'tread',0,{water:.85,speed:3}],[2.61,'tread',1,{water:.94,speed:3}],
    [3.63,'ignition'],[4.26,'heave'],[4.88,'awake'],[5.19,'vent'],
    [6.4,'windup','leap'],[6.88,'jump'],[7.7-GLINT_LEAD,'glint','leap'],
    [7.7-SWING_LEAD,'swing','leap'],[7.7,'impact','leap'],[8.2,'phase'],
    [8.95,'repair'],...(buildTiming.CELL_LOCK?[[8.95+buildTiming.CELL_LOCK,'cell']]:[])
  ]],
  ['weather',8,[[4,'thunder',{strength:1,pan:-.15}]]]
]
// Use actual replay frames. Both clips include the contact that triggers the
// cue, even during hit stop. Isolate the stagger from Reed's next counter.
function replayClips(){
  const frames=[],positions=[]
  let frame=0
  const floor={water:.66,mud:.33,plants:.15,metal:0,speed:2}
  const d=new timing.Duel((name,detail)=>frames.push([frame,name,detail,floor,d.p.duration]))
  const input=playRecording(d)
  const seconds=Math.ceil((recording.finalFrame+295)/60)
  for(;frame<seconds*60;frame++){
    d.step(timing.STEP,input())
    d.step(timing.STEP,input())
    if(fight)positions.push({range:d.distance,x:d.p.x,z:d.p.z})
  }
  if(d.state!=='won')throw Error('Audio replay did not reach the victory cue.')
  // Check the stagger against the whole exchange at in-game level. The
  // listener follows Reed on a consistent wet surface, without rendering.
  if(fight)return [['fight',seconds,frames.map(([f,...event])=>[f/60,...event]),positions]]
  const excerpt=(name,lead,tail)=>{
    const [anchor]=frames.find(([,event])=>event===name)
    return frames.filter(([f])=>f>=anchor-lead&&f<=anchor+tail)
      .map(([f,...event])=>[(f-anchor+lead)/60,...event])
  }
  return [['stagger',2.5,excerpt('break',30,0)],['ending',5.5,excerpt('won',30,295)]]
}
if(endings||fight)clips.splice(0,clips.length,...replayClips())
// Match each A/B pair with one constant gain per take. Quieter scenes
// retain their own level. Never boost a quiet recording or compress a hit.
// This runs only on review clips. The film and game keep the original mix.
const targets={duel:-17,blade:-21,machine:-20,weather:-37,stagger:-18,ending:-19}
const pcmInput=['-f','s16le','-ar',String(rate),'-ac','2','-i','pipe:0']
function matchLevel(name,pcm){
  const target=targets[name]
  if(target===undefined)return
  const meter=spawnSync(ffmpeg,['-nostdin','-hide_banner','-nostats',...pcmInput,
    '-af','ebur128=framelog=verbose','-f','null','-'],{input:pcm})
  if(meter.error)throw meter.error
  const summary=meter.stderr.toString().split('Summary:').at(-1)
  const measured=Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1])
  if(meter.status||!Number.isFinite(measured))throw Error('Cannot measure '+name+'\n'+summary)
  const db=Math.min(0,target-measured)
  const gain=10**(db/20)
  const samples=new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2)
  for(let i=0;i<samples.length;i++)samples[i]=Math.round(samples[i]*gain)
  console.log(name,measured+' LUFS, review gain',db.toFixed(1)+' dB')
}
function wave(samples){
  const count=288
  let path=''
  for(let i=0;i<count;i++){
    let peak=0
    for(let j=Math.floor(samples.length*i/count);j<samples.length*(i+1)/count;j++)
      peak=Math.max(peak,Math.abs(samples[j]))
    const h=Math.max(1,Math.round(31*Math.sqrt(peak/32768)))
    path+='M'+(3*i+1)+' '+(32-h)+'v'+(2*h)
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 864 64" preserveAspectRatio="none"><path stroke="#f0bb69" stroke-width="2" d="'+path+'"/></svg>'
}
const bundle=await build({entryPoints:[source],format:'iife',globalName:'mix',bundle:true,write:false})
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-gpu']})
try{
  const page=await browser.newPage({offline:true})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  for(const [name,seconds,events,frames] of clips){
    const data=await page.evaluate(async({rate,seconds,events,frames,spin})=>{
      let seed=87654,ctx,clock=0
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
      window.AudioContext=class extends OfflineAudioContext{
        constructor(){super(2,rate*seconds,rate);ctx=this}
        get currentTime(){return clock}
        get state(){return 'running'}
        resume(){return Promise.resolve()}
        suspend(){return Promise.resolve()}
      }
      const audio=mix.createAudio()
      audio.weather(1.85)
      audio.prepare()
      audio.start()
      for(let f=0;f<seconds*60;f++){
        clock=f/60
        const listener=frames?.[f]??{x:-2,z:-6,range:2.9}
        const pan=spin?Math.PI*Math.min(1,Math.max(0,(clock-2)/1.5)):0
        const gust=spin?-2.5-1.54*Math.sin(clock*1.37)-.42*Math.sin(clock*3.1):-2.9
        audio.position(.05,listener.range,gust,listener,{matrixWorld:{elements:[Math.cos(pan),0,Math.sin(pan)]}})
        for(const [time,...ev] of events)if(Math.round(time*60)===f)audio.event(...ev)
      }
      const rendered=await ctx.startRendering()
      const pcm=new Int16Array(2*rendered.length)
      for(let channel=0;channel<2;channel++){
        const samples=rendered.getChannelData(channel)
        for(let i=0;i<samples.length;i++){
          const envelope=Math.min(1,i/(rate*.018),(samples.length-i)/(rate*.12))
          pcm[2*i+channel]=Math.round(32767*envelope*Math.max(-1,Math.min(1,samples[i])))
        }
      }
      const bytes=new Uint8Array(pcm.buffer)
      let raw=''
      for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384))
      return btoa(raw)
    },{rate,seconds,events,frames,spin:name==='weather'})
    const file=resolve(out,endings?name+(previous?'-before':'-after'):(previous?'earlier-':'')+name)
    const pcm=Buffer.from(data,'base64')
    matchLevel(name,pcm)
    execFileSync(ffmpeg,['-v','error','-y',...pcmInput,
      '-c:a','aac','-b:a','256k','-movflags','+faststart',file+'.m4a'],{input:pcm})
    if(!fight)await writeFile(file+'.svg',wave(new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2)))
    console.log(name,seconds+' s')
  }
}finally{await browser.close()}
