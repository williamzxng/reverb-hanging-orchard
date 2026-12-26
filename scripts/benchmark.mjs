// Default: a 48-second fixed view. With --duel, measure real-time frames
// from the first frame of the input replay to the winning clash instead.
import {recording} from '../src/replay.js'
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'

const game = new URL('../dist/REVERB.html', import.meta.url)
const build = createHash('sha256').update(readFileSync(game)).digest('hex').slice(0, 16)
const duel = process.argv.includes('--duel')
const quality = !duel?'balanced':process.argv.includes('--high')?'high':process.argv.includes('--performance')?'performance':'auto'
const viewport = duel ? { width: 1440, height: 900 } : { width: 1280, height: 720 }
const limit = 48
const gpu = process.argv.includes('--gpu')
const round = n => Math.round(n * 100) / 100
const mean = a => round(a.reduce((sum,n) => sum + n, 0) / a.length)
const percentile = (a,p) => a.toSorted((x,y) => x-y)[Math.ceil(p*a.length)-1]
const registry = type => execFileSync('/usr/sbin/ioreg', ['-r','-c',type,'-l','-w','0'], {
  encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
})

// Opt-in, read-only Apple Silicon counters. Never persist the registry, process
// identifiers or filenames. GPU clients can run concurrently or report in bursts.
function counters(){
  const busy = registry('AGXAccelerator').match(/"Device Utilization %"\s*=\s*(\d+)/)
  assert(busy, 'GPU counters unavailable on this Mac. Run again without --gpu.')
  const clients = new Map()
  for (const block of registry('AGXDeviceUserClient').split('+-o AGXDeviceUserClient').slice(1)){
    const app = block.match(/"IOUserClientCreator"\s*=\s*"pid \d+, (Blender|Google Chrome|Codex|WindowServer)/)?.[1]
    const key = block.match(/id (0x\w+)/)?.[1]
    if(!key || !app) continue
    let ns = 0
    for (const m of block.matchAll(/"accumulatedGPUTime"\s*=\s*(\d+)/g)) ns += Number(m[1])
    clients.set(key, {app, ns})
  }
  return {time: performance.now(), busy: Number(busy[1]), clients}
}

async function measureGpu(first, finished){
  const rows = []
  let previous = first
  for (let i=1; i<=limit && !finished(); i++){
    await delay(Math.max(0, first.time+i*1000-performance.now()))
    const current = counters()
    const ms = {Blender:0, 'Google Chrome':0, Codex:0, WindowServer:0}
    for(const [id, {app,ns}] of current.clients){
      const old = previous.clients.get(id)
      if(old?.app === app) ms[app] += Math.max(0,ns-old.ns)/1e6
    }
    const elapsed = current.time - previous.time
    for (const app in ms) ms[app] = round(ms[app]*1000/elapsed)
    rows.push({second:i, gpuBusyPct:current.busy, gpuMsPerSecond:ms,
      blenderClient:[...current.clients.values()].some(c => c.app === 'Blender')})
    previous = current
  }
  return rows
}

if(gpu) assert.equal(process.platform, 'darwin', 'Omit --gpu outside macOS.')
const browser = await chromium.launch({channel:'chrome', headless:true,
  args:['--enable-gpu','--disable-background-timer-throttling']})
try{
  const page = await browser.newPage({viewport, deviceScaleFactor:duel?2:1, offline:true})
  page.on('pageerror', error => console.error(error.message))
  await page.goto(game.href+'?inspect')
  await page.waitForFunction(() => !!window.inspectReverb)
  const device = await page.evaluate(mode => {
    const g = window.inspectReverb
    g.world.setQuality(mode)
    const gl = g.world.renderer.getContext()
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
  }, quality)
  console.log('Running 4 s warm-up and',duel?'the '+quality+' duel on':'48 s opening view on', device)
  await delay(4000)
  if(duel)await page.keyboard.press('t')
  const first = gpu ? counters() : null
  let finished=false
  const [frames, readings] = await Promise.all([
    page.evaluate(async ({duration,play,quality,expected}) => {
      const g = window.inspectReverb
      const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))
      const start = await nextFrame(), frames = []
      let last = start
      while(last-start < duration){
        const now = await nextFrame()
        if(g.stats.reflections!==g.stats.frames||!g.stats.mirrorWidth)throw Error('Stale planar reflection')
        if(document.hidden || !document.hasFocus() ||
          document.querySelector('#rain').value !== '1.85') throw Error('Test conditions changed')
        const sample=[Math.round((now-start)*10)/10, Math.round((now-last)*10)/10]
        if(play){
          const {state,p,parries,kingParries,breaks,b}=g.duel
          if(g.stats.quality!==quality||document.querySelector('#watching').hidden)
            throw Error(quality+' replay interrupted')
          frames.push([...sample,g.stats.width,g.stats.height,g.stats.level,b.action,parries,kingParries,breaks])
          if(state==='won'){
            if(p.hp!==100 || parries!==expected.parries || kingParries!==expected.kingParries || breaks!==expected.breaks)throw Error('Unexpected duel result')
            return frames
          }
        }else{
          if(g.duel.state!=='ready'||g.stats.quality!=='balanced'||g.stats.width!==1280||g.stats.height!==720)
            throw Error('Opening view changed')
          if(now-start<=duration)frames.push(sample)
        }
        last = now
      }
      if(play)throw Error('Duel did not reach the winning clash')
      return frames
    }, {duration:limit*1000,play:duel,quality,expected:recording}).finally(()=>{finished=true}),
    first ? measureGpu(first,()=>finished) : []
  ])
  const seconds=duel?frames.at(-1)[0]/1000:limit
  const intervals = frames.map(f => f[1])
  const result = {fps:round(frames.length/seconds), medianMs:percentile(intervals,.5), p95Ms:percentile(intervals,.95)}
  if(duel)Object.assign(result,{frames:frames.length,p99Ms:percentile(intervals,.99),
    finalSize:frames.at(-1).slice(2,4),parries:frames.at(-1)[6],kingParries:frames.at(-1)[7],breaks:frames.at(-1)[8],
    over25ms:intervals.filter(ms=>ms>=25).length,over50ms:intervals.filter(ms=>ms>=50).length})
  if(gpu){
    result.meanGpuBusyPct = mean(readings.map(s => s.gpuBusyPct))
    result.blenderGpuMsPerSecond = mean(readings.map(s => s.gpuMsPerSecond.Blender))
    result.blenderClientSamples = readings.filter(s => s.blenderClient).length
  }
  const version = browser.version()
  const dir = new URL('../.test-results/benchmarks/', import.meta.url)
  mkdirSync(dir,{recursive:true})
  const prefix = build+(duel?'-duel'+(quality==='auto'?'':'-'+quality):'')+(gpu?'-gpu-':'-fps-')
  const name = prefix + Date.now() + '.json'
  const previous = readdirSync(dir).filter(s => s.startsWith(prefix) && s.endsWith('.json')).sort().at(-1)
  writeFileSync(new URL(name,dir),JSON.stringify({build,version,device,quality,viewport,seconds,result,frames,readings})+'\n')
  console.log('Current run',result)
  if(previous){
    const last = JSON.parse(readFileSync(new URL(previous,dir)))
    if(last.device === device && last.version === version && (duel || last.seconds === seconds)){
      console.log('Previous run on the same build and browser',last.result)
      console.log('FPS difference',round(result.fps-last.result.fps))
    }
  }
  console.log('Saved .test-results/benchmarks/'+name)
}finally{
  await browser.close()
}
