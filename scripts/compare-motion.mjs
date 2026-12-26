// Run two portable builds offline with the same inputs and independent,
// matching cameras. Default output is the muted 1080p review loop.
import {chromium} from 'playwright-core'
import {mkdir,writeFile,rename,access} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const previous=process.argv[2],preview=process.argv.includes('--preview')
const pounce=process.argv.includes('--king'),start=pounce?270:0,frames=pounce?210:540
const base=pounce?'.test-results/compare-king/':'.test-results/compare-motion/'
const slug=pounce?'pounce':'carry'
assert.ok(previous&&!previous.startsWith('-'),'Pass the previous standalone game HTML for the left camera.')
const encoder=process.env.FFMPEG||'ffmpeg'
if(!preview)execFileSync(encoder,['-version'])
await access(previous)
await access('dist/REVERB.html')
await mkdir(base,{recursive:true})
const errors=[]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
try{
  for(const before of [true,false]){
   const path=resolve(before?previous:'dist/REVERB.html')
   const page=await browser.newPage({viewport:{width:960,height:1008},deviceScaleFactor:1,offline:true})
   await page.addInitScript(()=>{
     let seed=87654
     Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
   })
   page.on('pageerror',e=>errors.push(e.message))
   await page.goto(pathToFileURL(path).href+'?inspect')
   await page.waitForFunction(()=>window.inspectReverb)
   await page.evaluate(async({before,preview,pounce,start})=>{
      const request=window.requestAnimationFrame
      await new Promise(done=>{window.requestAnimationFrame=()=>{done();return 1}})
      window.requestAnimationFrame=request
      const g=window.inspectReverb
      g.world.setQuality('high')
      const {world,duel,reed}=g,cam=world.camera
      const draw=world.draw,cnv=document.getElementById('game')
      const frame=document.createElement('canvas')
      frame.width=960;frame.height=1080
      const ctx=frame.getContext('2d',{alpha:false})
      let u=0,render=false,prev=-2
      const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
      if(pounce){
        for(let j=0;j<3;j++)g.frame(1/60)
        key('KeyT',true);key('KeyT',false)
      }else{key('KeyR',true);key('KeyR',false)}
      const smooth=(a,b,x)=>{const q=Math.max(0,Math.min(1,(x-a)/(b-a)));return q*q*(3-2*q)}
      world.draw=(dt,focus,impulse,shadow)=>{
        if(!render){cam.updateMatrixWorld();return}
        const save=cam.clone(),p=duel.p,y=reed.root.position.y
        const open=smooth(8,36,u)*(1-smooth(80,106,u)),walk=smooth(94,132,u),run=smooth(146,214,u)
        const drawIn=smooth(155,252,u),trip=smooth(352,403,u)
        let distance=3.66+.92*open+.38*walk+.72*run+.26*drawIn+.23*trip
        const side=.18+.085*walk-.234*drawIn
        const theta=.914*drawIn+.143*trip
        cam.position.set(p.x+.11+Math.sin(theta)*distance,1.52+y+.1*open+.29*run-.16*drawIn,p.z+distance*Math.cos(theta))
        cam.lookAt(p.x+side,1.01+y+.216*open+.053*walk+.078*run-.055*drawIn+.18*trip,p.z+.03)
        cam.fov=36.5+1.3*run
        if(pounce){
          // Track the root from outside the two claws. Hold the lens on
          // the joint line through the jump, then include Reed at the bind.
          const root=g.king.root.position,mix=smooth(338,372,u)
          const height=root.y+1.64-.10*mix
          const lead=smooth(306,329,u)
          const z=root.z+.21+.62*lead+.14*mix,theta=-2.08+.604*mix
          distance=8.38+1.46*lead-2.07*mix
          cam.position.set(root.x+Math.sin(theta)*distance,height+.29-1.03*duel.b.y,z+Math.cos(theta)*distance)
          cam.lookAt(root.x,height,z)
          cam.fov=38.2
        }
        cam.updateProjectionMatrix()
        if(prev!==u-1||!u)world.reset()
        prev=u
        draw(dt,distance,0,shadow)
        ctx.drawImage(cnv,0,72,960,1008)
        cam.copy(save)
      }
      const cues=pounce?[[270,'APPROACH'],[288,'LOAD'],[318,'PUSH OFF'],[333,'TUCK'],[351,'DESCENT'],[369,'CONTACT'],[389,'RECOIL'],[410,'CATCH'],[437,'RELEASE']]:[[0,'AT REST'],[36,'GUARD'],[76,'SETTLE'],[96,'WALK'],[164,'RUN'],[228,'BRAKE'],[253,'HOLD'],[318,'RELEASE'],[390,'THREE TAPS'],[508,'SETTLE']]
      const press=[253,390,419,451],lift=[318,394,423,455]
      window.shot=(i)=>{
        u=i
        if(pounce){
          render=i>=start&&(!preview||[270,313,327,337,344,354,369,372,395,420,425,463].includes(i))
        }else{
          if(i===36||i===76)key('KeyK',i===36)
          if(i===96||i===228)key('KeyW',i===96)
          if(press.includes(i))key('KeyJ',true)
          if(lift.includes(i))key('KeyJ',false)
          render=!preview||[15,50,68,97,148,179,190,201,210,215,221,227,265,304,327,332,337,345,363,402,418,430,449,466,475,491,525].includes(i)
        }
        g.frame(1/60)
        if(!render)return {img:null}
        ctx.fillStyle='#151c1b'
        ctx.fillRect(0,0,960,72)
        ctx.fillStyle=before?'#f5e9d7':'#F4C381'
        ctx.font='600 23px "Helvetica Neue",Arial,sans-serif'
        ctx.textAlign='left'
        ctx.fillText(before?'A      /      PREVIOUS':'B      /      REVISED',32,44)
        if(!before)ctx.font='21px "SFMono-Regular",ui-monospace,Menlo,monospace'
        ctx.textAlign='right'
        ctx.fillStyle=before?'#f5e9d7':'#D7DAD7'
        ctx.fillText(before?cues.findLast(([k])=>i>=k)[1]:'F '+String(i).padStart(3,'0')+'    /    60 FPS',927,44)
        ctx.fillStyle='#151c1b'
        ctx.fillRect(before?958:0,72,2,1008)
        return {img:frame.toDataURL('image/jpeg',.961).split(',')[1],z:duel.p.z,action:duel.p.action}
      }
   },{before,preview,pounce,start})
   for(let j=0;j<start+frames;j++){
      const {img,z,action}=await page.evaluate(i=>window.shot(i),j)
      if(!img)continue
      await writeFile(base+(before?'a-':'b-')+(j-start)+'.jpg',Buffer.from(img,'base64'))
      if(j%100===0||j===419)console.log(before?'A':'B',j,z.toFixed(3),action)
   }
   if(pounce){
     const hits=await page.evaluate(()=>[window.inspectReverb.duel.parries,window.inspectReverb.duel.kingParries])
     assert.deepEqual(hits,[1,1],'Expected one deflection from each fighter')
   }
   await page.close()
  }
}finally{await browser.close()}
assert.deepEqual(errors,[])
if(preview)process.exit(0)
execFileSync(encoder,[
  '-nostdin','-v','error','-y','-framerate','60','-i',base+'a-%d.jpg','-framerate','60','-i',base+'b-%d.jpg',
  '-frames:v',String(frames),'-filter_complex','[0:v][1:v]hstack=inputs=2,scale=out_color_matrix=bt709:out_range=tv',
  '-c:v','libx264','-preset','medium','-threads','5','-crf','18','-pix_fmt','yuv420p','-colorspace','bt709',
  '-color_primaries','bt709','-color_trc','bt709','-g','30','-movflags','+faststart',base+slug+'-in-play.mp4'
])
await mkdir('captures/models',{recursive:true})
execFileSync(encoder,['-v','error','-ss',pounce?'1.23':'3.65','-i',base+slug+'-in-play.mp4',
  '-vf','scale=1440:-2','-frames:v','1','-q:v','2','-y',base+slug+'-poster.jpg'])
for(const file of [slug+'-poster.jpg',slug+'-in-play.mp4'])await rename(base+file,'captures/models/'+file)
console.log('Encoded',slug,frames,'frames at 60 fps.')
