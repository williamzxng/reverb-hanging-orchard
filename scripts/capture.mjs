import {recording} from '../src/replay.js'
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, rename, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'

// Capture the T-key replay or an unguarded approach with a fixed clock, stereo Web Audio
// and no overlays. Render time is unrelated to measured real-time performance.
const preview=process.argv.includes('--preview'),loss=process.argv.includes('--loss')
assert.ok(!(preview&&loss),'Choose a replay preview or the full-resolution alternate ending.')
const width=preview?1152:1920,height=width*9/16
// The last two unguarded blows are on ticks 705 and 865 at 60 fps.
const rate=60,startFrame=loss?660:0,frames=loss?996:recording.finalFrame+295
const sampleRate=48000,seconds=frames/rate,length=(frames-startFrame)/rate
const work=resolve('.test-results',preview?'proof-film':loss?'loss-film':'master-film')
const out=preview?work:resolve('captures')
const ffmpeg=process.env.FFMPEG||'ffmpeg'
execFileSync(ffmpeg,['-version'])
await mkdir(work,{recursive:true})
await mkdir(out,{recursive:true})
const stills=new Map([
  [0,'entry'],[100,'sprint'],[162,'approach'],[327,'gather'],[344,'leap'],[354,'flare'],
  [372,'deflection'],[376,'afterglow'],[396,'counter'],[425,'repel'],
  [629,'stagger'],[664,'charged'],[679,'bind'],[681,'release'],[690,'follow'],[700,'held'],[827,'vault'],[837,'air'],
  [929,'jab'],[961,'overhand'],[1109,'lightning'],[1218,'overdrive'],
  [1284,'hunt'],[1323,'roll'],[1637,'block'],[1708,'last-parry'],
  [1847,'rupture'],[1985,'collapse'],[2050,'salute'],[2138,'finish']
])
const browser=await chromium.launch({
  executablePath: process.env.CHROME_PATH || (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':undefined),
  headless:true,args:['--enable-gpu','--disable-background-timer-throttling']
})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-960))})
  await page.context().setOffline(true)
  await page.addInitScript(({seconds,sampleRate})=>{
    let seed=87654
    Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    window.AudioContext=class extends OfflineAudioContext{
      constructor(){super(2,Math.round(sampleRate*seconds),sampleRate);window.mix=this}
      get currentTime(){return window.scoreTime||0}
      get state(){return 'running'}
      resume(){return Promise.resolve()}
      suspend(){return Promise.resolve()}
    }
  },{seconds,sampleRate})
  await page.goto(new URL('../dist/REVERB.html?inspect',import.meta.url).href)
  await page.waitForFunction(()=>!!window.inspectReverb)
  await page.evaluate(async loss=>{
    // Take over frame stepping after the shader and asset warmup.
    const request=window.requestAnimationFrame
    await new Promise(done=>{window.requestAnimationFrame=()=>{done();return 1}})
    window.requestAnimationFrame=request
    const g=window.inspectReverb
    g.world.setQuality('high')
    for(let j=0;j<3;j++)g.frame(1/60)
    if(!loss)for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code:'KeyT'}))
    for(const id of ['controls','overlay','touch'])document.getElementById(id).hidden=true
  },loss)
  const start=performance.now()
  for(let i=0;i<frames;i++){
    const still=!loss&&!preview&&stills.has(i)
    const {jpeg,png}=await page.evaluate(({i,rate,still,startFrame})=>{
      window.scoreTime=i/rate
      if(startFrame&&(i===18||i===201))window.dispatchEvent(new KeyboardEvent(i===18?'keydown':'keyup',{code:'KeyW'}))
      window.inspectReverb.frame(1/rate)
      if(i<startFrame)return {}
      const canvas=document.getElementById('game')
      return {jpeg:canvas.toDataURL('image/jpeg',.971).split(',')[1],
        png:still?canvas.toDataURL('image/png').split(',')[1]:null}
    },{i,rate,still,startFrame})
    if(errors.length)throw Error(errors.join('\n'))
    if(i<startFrame)continue
    await writeFile(work+'/'+(i-startFrame)+'.jpg',Buffer.from(jpeg,'base64'))
    if(still)await writeFile(work+'/'+stills.get(i)+'.png',Buffer.from(png,'base64'))
    if(i%144===0)console.log('Frames',i,'of',frames,Math.round((performance.now()-start)/1000)+'s')
  }
  const result=await page.evaluate(()=>{
    const {state,p,b,parries,kingParries,breaks}=window.inspectReverb.duel
    return {state,player:p.hp,king:b.hp,parries,kingParries,breaks}
  })
  if(loss){
    assert.equal(result.state,'lost')
    assert.equal(result.player,0)
    assert.equal(result.king,100)
  }else assert.deepEqual(result,{state:'won',player:100,king:0,parries:recording.parries,kingParries:recording.kingParries,breaks:recording.breaks})
  console.log(result)
  const raw=await page.evaluate(async({seconds,sampleRate})=>{
    const mix=await window.mix.startRendering()
    const left=mix.getChannelData(0),right=mix.getChannelData(1)
    const samples=new Int16Array(2*mix.length)
    const toPCM=v=>Math.round(Math.max(-1,Math.min(1,v))*32767)
    for(let i=0;i<mix.length;i++){
      const gain=Math.min(1,(seconds-i/sampleRate)/.58)
      samples[i*2]=toPCM(left[i]*gain)
      samples[i*2+1]=toPCM(right[i]*gain)
    }
    const data=new Uint8Array(samples.buffer)
    let bytes=''
    for(let i=0;i<data.length;i+=16384)bytes+=String.fromCharCode(...data.subarray(i,i+16384))
    return btoa(bytes)
  },{seconds,sampleRate})
  const pcm=Buffer.from(raw,'base64').subarray(4*sampleRate*startFrame/rate)
  if(loss){
    const rise=Math.floor(.055*sampleRate)
    for(let t=0;t<rise;t++)for(const off of [4*t,4*t+2]){
      pcm.writeInt16LE(Math.round(pcm.readInt16LE(off)*t/rise),off)
    }
  }
  await writeFile(work+'/sound.pcm',pcm)
}finally{await browser.close()}

function encode(name,settings){
  const file=work+'/'+name+'.mp4'
  execFileSync(ffmpeg,['-nostdin','-v','error','-y','-framerate',String(rate),'-i',work+'/%d.jpg',
    '-f','s16le','-ar',String(sampleRate),'-ac','2','-i',work+'/sound.pcm',
    '-vf','scale=out_color_matrix=bt709:out_range=tv','-c:v','libx264','-threads','5',...settings,
    '-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-g',String(rate),'-c:a','aac','-b:a','192k','-t',String(length),'-movflags','+faststart',file])
  console.log('Encoded',file)
}
if(loss){
  encode('REVERB-defeat',['-preset','medium','-crf','19','-maxrate','24M','-bufsize','36M'])
  await rename(work+'/REVERB-defeat.mp4',out+'/REVERB-defeat.mp4')
  await copyFile(work+'/192.jpg',out+'/defeat-poster.jpg')
  console.log('Defeat study saved to '+out)
}else if(preview)encode('proof',['-preset','fast','-crf','19'])
else{
  encode('REVERB-web',['-preset','medium','-crf','20','-maxrate','24M','-bufsize','36M'])
  encode('REVERB',['-preset','fast','-crf','17'])
  // Publish only completed encodes. The review may be open while the
  // capture is running, and must never see a partially written movie.
  for(const film of ['REVERB-web','REVERB'])
    await rename(work+'/'+film+'.mp4',out+'/'+film+'.mp4')
  for(const name of stills.values())
    await copyFile(work+'/'+name+'.png',out+'/'+name+'.png')
  for(const [frame,name] of [[153,'stride'],[1928,'spin'],[499,'backhand'],[1771,'brace'],[1387,'catch']])
    await copyFile(work+'/'+frame+'.jpg',out+'/'+name+'.jpg')
  await mkdir(out+'/thumbs',{recursive:true})
  for(const name of stills.values())
    execFileSync(ffmpeg,['-nostdin','-v','error','-y','-i',out+'/'+name+'.png',
      '-vf','scale=448:-2','-q:v','3',out+'/thumbs/'+name+'.jpg'])
  console.log('Review films and stills updated in '+out)
}
