// Stills in the same world and lighting as play, using ordinary key presses.
// The still cameras are independent of the playable chase camera.
import {chromium} from 'playwright-core'
import {execFileSync} from 'node:child_process'
import {mkdir,writeFile,copyFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const preview=process.argv.includes('--preview')
const previous=process.argv.find(arg=>arg.startsWith('--previous='))?.slice(11)
const game=previous?pathToFileURL(resolve(previous)):new URL('../dist/REVERB.html',import.meta.url)
game.searchParams.set('inspect','')
const work=resolve('.test-results/game-portraits')
const out=resolve('captures'),ffmpeg=process.env.FFMPEG||'ffmpeg'
const width=preview?960:1920,height=width*9/16
const format=preview?'jpg':'png'
const files=[]
await mkdir(work,{recursive:true})
if(!preview)execFileSync(ffmpeg,['-version'])
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const errors=[]
try{
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,offline:true})
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-800))})
  await page.addInitScript(()=>{
    let seed=87654
    Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  })
  await page.goto(game.href)
  await page.waitForFunction(()=>!!window.inspectReverb)
  await page.evaluate(async()=>{
    const request=window.requestAnimationFrame
    await new Promise(done=>{window.requestAnimationFrame=()=>{done();return 1}})
    window.requestAnimationFrame=request
    const g=window.inspectReverb
    g.world.setQuality('high')
    window.advanceTo=(take=>{
      let next=0
      return frame=>{
        const draw=g.world.draw
        for(;next<=frame;next++){
          const send=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
          if(take==='verge'){
            // Retreat from the first pounce and circle around the west edge.
            if(next===0||next===214)send('KeyW',next===0)
            if(next===214||next===384)send('KeyS',next===214)
            if(next===384||next===529)send('KeyA',next===384)
          }else if(next===18||next===201)send('KeyW',next===18)
          if(take==='repair'&&(next===407||next===409))send('KeyE',next===407)
          if(take==='trade'){
            if(next===674||next===675)send('KeyQ',next===674)
            if(next===692||next===695)send('KeyJ',next===692)
          }
          g.world.draw=next<frame-2?()=>g.world.camera.updateMatrixWorld():draw
          if(next===frame-2)g.world.reset()
          g.frame(1/60)
        }
        g.world.draw=draw
      }
    })
    const start=window.advanceTo
    window.advanceTo=start()
    window.anotherTake=(take,frame)=>{
      for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code:'KeyR'}))
      start(take)(frame)
      if(take==='verge'){
        const {p}=g.duel
        if(p.x>-6||p.z<7||p.z>9)throw Error('Did not reach the western verge')
        return
      }
      const {p,b,hitstop}=g.duel
      if(take==='repair'){
        if(p.action!=='repair'||g.duel.repairs!==2)throw Error('Missed chest latch')
        return
      }
      if(!hitstop||p.action!=='hurt'||b.action!=='slam'||p.y<=0||b.hitAge!==0)
        throw Error('Jump cut and slam were not simultaneous')
    }
    window.photo=({position,at,fov,focus,preview,aimOffset})=>{
      const {world,duel,reed,king}=g
      const camera=world.camera
      const save=camera.clone()
      if(position){
        const center=camera.position.clone()
        if(typeof at==='string'){
          const node={helm:reed.root.getObjectByName('Reed • helm'),eye:king.eye,grip:reed.hilt.parent}[at]
          node.getWorldPosition(center)
          camera.position.fromArray(position).add(center)
          if(aimOffset)center.add(node.position.clone().fromArray(aimOffset))
        }else{
          center.fromArray(at)
          camera.position.fromArray(position)
        }
        camera.lookAt(center)
        camera.fov=fov
        camera.updateProjectionMatrix()
        world.reset()
        world.draw(0,focus||camera.position.distanceTo(center),0,duel.p.z*.63+duel.b.z*.37)
      }else{
        world.reset()
        g.frame(0)
      }
      const pixels=document.getElementById('game').toDataURL(preview?'image/jpeg':'image/png',.964)
      camera.copy(save)
      world.reset()
      return pixels.split(',')[1]
    }
  })
  const advance=n=>page.evaluate(n=>window.advanceTo(n),n)
  async function still(name,position,at,fov,focus,aimOffset){
    const data=await page.evaluate(options=>window.photo(options),{position,at,fov,focus,preview,aimOffset})
    await writeFile(work+'/'+name+'.'+format,Buffer.from(data,'base64'))
    files.push(name)
  }
  async function hud(name){
    await page.evaluate(()=>document.getAnimations().forEach(a=>{
      if(Number.isFinite(a.effect.getTiming().iterations))a.finish()
    }))
    await page.screenshot({path:work+'/'+name+'.'+format,...preview?{quality:96}:{}})
    files.push(name)
  }
  await advance(17)
  await still('helmet',[-.619,.041,-.596],'helm',35)
  if(!previous){
    // The reel cuts from the studio poses to a waist-up portrait. Anchor
    // the lens to the helm but aim below it to include the scarf and belt.
    await still('reed-portrait',[-1.72,-.29,-1.48],'helm',23,undefined,[.05,-.217,-.04])
    await still('reverse',[0,4.089,-9],[0,4.612,21],52,27)
    await still('ruins',[1,3,2],[-19.46,10.48,-19.94],21,39)
    await still('basin',[15.7,10.6,24.6],[-1.45,1.01,-3.14],48,30)
    await still('carriage',[-1.56,6.5,8.32],[-11.1,7.3,-5.83],47,20)
    await still('falls',[-13.2,11.8,-12.1],[-30.7,3.9,-53.3],35,55)
    await still('truss',[-3.9,7.09,-18.6],[1.2,2.2,-.9],51,21)
    await still('reed',[1.4,.84,9.1],[.13,.931,12],42)
    await still('gauntlet',[.61,.129,-.225],'grip',39)
    await still('dormant',[2.11,2.11,-4.69],[1.63,2.62,-10.48],42)
    await advance(154)
    await hud('hud')
    await advance(273)
    await still('king',[.78,1.99,-3.98],[1.45,3.2,-10.52],39)
    await still('eye',[-.62,.31,2.07],'eye',42)
    await still('king-portrait',[-1.11,-.75,4.22],'eye',32,undefined,[-.04,-.06,0])
    await still('fig',[-2.1,1.34,6.8],[3.9,3.49,-3.95],51,12)
    await advance(344)
    await still('jump',[-1.68,.82,4.35],[.9,2.91,-3.75],61,11)
    await advance(354)
    // Repaint one instant in all three lens settings. Return to the default.
    for(const mode of ['original','off','lens']){
      await page.evaluate(mode=>{
        const g=window.inspectReverb,shade=document.getElementById('shade')
        shade.value=mode
        shade.dispatchEvent(new Event('change'))
        g.world.reset()
        g.frame(0)
      },mode)
      await hud(({original:'vignette',off:'unshaded',lens:'cue'})[mode])
    }
    await advance(974)
    await still('fallen')
    const state=await page.evaluate(()=>window.inspectReverb.duel.state)
    assert.equal(state,'lost')
  }
  await page.evaluate(()=>window.anotherTake('repair',426))
  const cell=await page.evaluate(()=>{
    const root=window.inspectReverb.reed.root
    return {at:root.position.toArray(),yaw:window.inspectReverb.duel.p.yaw}
  })
  const onReed=(x,y,z)=>{
    const {at,yaw}=cell,c=Math.cos(yaw),s=Math.sin(yaw)
    return [at[0]+x*c+z*s,at[1]+y,at[2]-x*s+z*c]
  }
  await still('repair',onReed(1.09,1.69,2.37),onReed(.048,1.33,.115),29)
  if(!previous)await still('circuit',onReed(-1.44,1.62,-1.98),onReed(.01,1.26,.05),30)
  if(!previous){
    await page.evaluate(()=>window.anotherTake('trade',705))
    // Look squarely across the actual slam to expose both the tip and
    // the hit spark. The main camera can lose their separation in depth.
    const {p,b}=await page.evaluate(()=>{
      const {reed,king}=window.inspectReverb
      return {p:reed.root.position.toArray(),b:king.root.position.toArray()}
    })
    const angle=Math.atan2(b[0]-p[0],b[2]-p[2])
    const point=(f,h,r=0)=>[p[0]+f*Math.sin(angle)-r*Math.cos(angle),p[1]+h,p[2]+f*Math.cos(angle)+r*Math.sin(angle)]
    await still('trade',point(.19,2.24,-4.82),point(.76,1.87),38)
    await page.evaluate(()=>window.anotherTake('verge',623))
    await still('verge')
  }
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
}
if(!preview){
  await mkdir(out+'/thumbs',{recursive:true})
  for(const name of files){
    const source=work+'/'+name+'.png'
    if(previous){
      await copyFile(source,out+'/process/pre-arc-'+name+'.png')
      continue
    }
    await copyFile(source,out+'/'+name+'.png')
    execFileSync(ffmpeg,['-nostdin','-v','error','-y','-i',source,
      '-vf','scale=448:-2','-q:v','3',out+'/thumbs/'+name+'.jpg'])
  }
}
console.log(files.length+' game stills saved to '+(preview?work:out))
