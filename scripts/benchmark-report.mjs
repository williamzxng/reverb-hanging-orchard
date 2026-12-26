// Keep the evidence in Review.html tied to this exact portable game.
// Use the latest two Adaptive runs and one run of each fixed quality.
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {recording} from '../src/replay.js'
import assert from 'node:assert/strict'

const file=path=>new URL('../'+path,import.meta.url)
const build=createHash('sha256').update(readFileSync(file('dist/REVERB.html'))).digest('hex').slice(0,16)
const root=file('.test-results/benchmarks/')
const logs=readdirSync(root).filter(name=>name.startsWith(build+'-')&&name.endsWith('.json')).sort()
const selected=new Map()
for(const name of logs){
  const report=JSON.parse(readFileSync(new URL(name,root)))
  if(report.build!==build)continue
  const mode=report.quality,group=selected.get(mode)||[]
  group.push(report)
  selected.set(mode,group.slice(mode==='auto'?-2:-1))
}
const percentile=(list,p)=>list.toSorted((a,b)=>a-b)[Math.ceil(list.length*p)-1]
const fixed=n=>n.toFixed(2)
const csv=(name,rows)=>writeFileSync(file('captures/'+name+'.csv'),rows.map(row=>row.join(',')).join('\n')+'\n')
const duels=[['build','run','quality','elapsed_ms','frame_ms','width','height','level','king','parries','king_parries','breaks']]
const opening=[['build','run','second','fps','frame_median_ms','frame_p95_ms','gpu_busy_sample_pct','blender_gpu_ms_per_wall_second','chrome_gpu_ms_per_wall_second','codex_gpu_ms_per_wall_second','windowserver_gpu_ms_per_wall_second']]
const summary=[['build','browser','quality','run','frames','seconds','fps','median_ms','p95_ms','p99_ms','max_ms','intervals_ge_25ms','width','height','gpu_busy_pct','blender_client_samples']]
for(const mode of ['auto','high','performance','balanced']){
  for(const [index,r] of (selected.get(mode)||[]).entries()){
    const {frames,result,seconds,version,readings}=r
    const run=index+1,ms=frames.map(f=>f[1])
    const [width,height]=result.finalSize||[r.viewport.width,r.viewport.height]
    const row=[build,version,mode,run,frames.length,+seconds.toFixed(4),result.fps,result.medianMs,result.p95Ms,
      percentile(ms,.99),Math.max(...ms),ms.filter(v=>v>=25).length,width,height,
      result.meanGpuBusyPct??'',result.blenderClientSamples??'']
    summary.push(row)
    console.log(row.join(','))
    if(mode==='balanced'){
      for(let sec=1;sec<=seconds;sec++){
        const samples=frames.filter(([t])=>t>1000*(sec-1)&&t<=1000*sec).map(([,delta])=>delta)
        const gpu=readings.find(item=>item.second===sec)
        const gpuTime=app=>gpu?fixed(gpu.gpuMsPerSecond[app]):''
        opening.push([build,run,sec,samples.length,percentile(samples,.5),percentile(samples,.95),
          gpu?.gpuBusyPct??'',...['Blender','Google Chrome','Codex','WindowServer'].map(gpuTime)])
      }
    }else{
      assert.deepEqual(frames.at(-1).slice(6),[recording.parries,recording.kingParries,recording.breaks])
      for(const f of frames)duels.push([build,run,mode,...f])
    }
  }
}
const contacts=['hz,frame,seconds,event,detail,boss_action,nearest_part,edge_mm,spark_mm']
for(const hz of [30,60,120]){
  const rows=execFileSync(process.execPath,[fileURLToPath(file('scripts/contact-audit.mjs')),String(hz),'--csv','--check'],{encoding:'utf8'})
  contacts.push(...rows.trim().split('\n'))
}
writeFileSync(file('captures/contact-audit.csv'),contacts.join('\n')+'\n')
if(duels.length>1)csv('duel-frames',duels)
if(opening.length>1)csv('storm-samples',opening)
if(summary.length>1)csv('benchmark',summary)
else console.warn('Contact report updated. No real-time measurements for '+build+' yet.')
