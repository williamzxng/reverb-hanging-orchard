// Film the same control recording in two standalone builds. Save both
// sides with the same codec, view and aspect, including the railway beyond
// the starting gate. A close crop of the chase camera is the ready study.
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const previous=process.argv[2]
assert.ok(previous,'Supply the previous standalone REVERB.html.')
const beats=[
  [153,'sprint'],[162,'wild'],[162,'viaduct'],[423,'repel'],[477,'ready'],
  [499,'backhand'],[877,'opener'],[1091,'return'],[1616,'cover'],[1637,'block']
]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const views=[],errors=[]
try{
  for(const path of [previous,'dist/REVERB.html']){
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1,
      offline:true,reducedMotion:'no-preference'})
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      let seed=87654
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    })
    await page.goto(pathToFileURL(path).href+'?inspect&shade=lens')
    await page.waitForFunction(()=>!!window.inspectReverb)
    await page.evaluate(async()=>{
      const request=window.requestAnimationFrame
      await new Promise(done=>{window.requestAnimationFrame=()=>{done();return 1}})
      window.requestAnimationFrame=request
      const g=window.inspectReverb,{duel,world,reed}=g
      world.setQuality('high')
      for(let j=0;j<3;j++)g.frame(1/60)
      for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{code:'KeyT'}))
      let next=0
      window.pair=([frame,view])=>{
        for(;next<=frame;next++){
          if(next===frame-2)world.reset()
          g.frame(1/60,false,next<frame-2)
        }
        const {camera,renderer}=world,canvas=renderer.domElement
        const save=camera.clone()
        if(view==='viaduct'){
          camera.position.set(-.7,.91,-5)
          camera.lookAt(-1.488,1.032,-4.38434)
          camera.fov=23
          camera.updateProjectionMatrix()
          world.reset()
          world.draw(1/60,26,0,0)
        }
        const {x,y,z}=reed.root.position
        const state={time:duel.time,combat:duel.p.combat,position:[x,y,z],action:duel.p.action,
          camera:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray()}
        let pixels=canvas
        if(view==='ready'){
          pixels=document.createElement('canvas')
          pixels.width=826
          pixels.height=864
          pixels.getContext('2d').drawImage(canvas,402,166,826,864,0,0,826,864)
        }
        const image=pixels.toDataURL('image/webp',.96)
        if(view==='viaduct'){
          camera.copy(save)
          world.reset()
        }
        return {image,state,w:canvas.width,h:canvas.height}
      }
    })
    const take=[]
    for(const beat of beats){
      const shot=await page.evaluate(b=>window.pair(b),beat)
      assert.equal(shot.w,1920)
      assert.equal(shot.h,1080)
      assert.match(shot.image,/^data:image\/webp;base64,/)
      if(beat[1]==='ready')assert.ok(shot.state.combat===1&&shot.state.action==='idle')
      take.push(shot)
    }
    views.push(take)
    await page.close()
  }
} finally { await browser.close() }
assert.deepEqual(errors,[])
await mkdir('captures/process',{recursive:true})
await mkdir('captures/models',{recursive:true})
for(const [i,[frame,key]] of beats.entries()){
  const [a,b]=views.map(take=>take[i])
  assert.deepEqual(a.state,b.state,key+' has different staging in these builds')
  assert.ok(a.image!==b.image,key+' matched pixel for pixel, check the input build')
  for(const [j,shot] of [a,b].entries()){
    const file=key==='ready'?'models/ready-'+(j?'after':'before'):'process/'+(j?'lift-':'pre-lift-')+key
    await writeFile('captures/'+file+'.webp',Buffer.from(shot.image.split(',')[1],'base64'))
  }
  console.log(frame,key,a.state.action,a.state.time.toFixed(3))
}
