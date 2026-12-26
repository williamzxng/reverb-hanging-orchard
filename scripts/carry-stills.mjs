// node scripts/carry-stills.mjs path/to/previous/REVERB.html
// Stop on the first settled combat stance, four seconds into the approach.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'

const previous=process.argv[2]
assert.ok(previous,'Supply the previous standalone game HTML.')
const viewport={width:1280,height:1344}
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
const shots=[],errors=[]
try{
  for(const path of [previous,'dist/REVERB.html']){
    const page=await browser.newPage({viewport,deviceScaleFactor:1,offline:true,reducedMotion:'no-preference'})
    page.on('pageerror',error=>errors.push(error.message))
    await page.addInitScript(()=>{
      let seed=87654
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
      // Let the renderer finish loading, then drive every tick ourselves.
      const request=window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame=callback=>window.inspectReverb?0:request(callback)
    })
    // The previous renderer always applied the lens vignette to the canvas.
    await page.goto(pathToFileURL(path).href+'?inspect&shade=lens')
    await page.waitForFunction(()=>!!window.inspectReverb,null,{polling:50})
    const shot=await page.evaluate(()=>{
      const {world,duel,reed,frame}=window.inspectReverb
      const {draw,camera,renderer,scene}=world
      world.setQuality('high')
      world.draw=()=>camera.updateMatrixWorld()
      const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
      key('KeyR',true)
      key('KeyR',false)
      for(let i=0;i<240;i++){
        if(i===18||i===201)key('KeyW',i===18)
        if(i===207)key('KeyK',true)
        frame(1/60)
      }
      const {x,y,z}=reed.root.position
      const angle=176*Math.PI/180,s=Math.sin(angle),c=Math.cos(angle)
      const cx=x+.294*c+.22*s,cz=z-.294*s+.22*c
      camera.position.set(cx+5.5*s,y+1.156,cz+5.5*c)
      camera.lookAt(cx,y+.975,cz)
      camera.fov=24.9
      camera.updateProjectionMatrix()
      world.reset()
      draw(0,5.5,0,duel.p.z*.63+duel.b.z*.37)
      const lights=scene.children.filter(o=>o.isLight).map(o=>[o.type,o.position.toArray(),o.color.toArray(),o.intensity])
      const state={time:duel.time,combat:duel.p.combat,action:duel.p.action,position:[x,y,z],lights,
        camera:camera.matrixWorld.toArray(),projection:camera.projectionMatrix.toArray()}
      const canvas=renderer.domElement
      return {state,size:{width:canvas.width,height:canvas.height},image:canvas.toDataURL('image/webp',.96)}
    })
    assert.deepEqual(shot.size,viewport)
    assert.ok(Math.abs(shot.state.time-4)<1e-8&&shot.state.combat===1&&shot.state.action==='guard')
    assert.match(shot.image,/^data:image\/webp;base64,/)
    shots.push(shot)
    await page.close()
  }
}finally{await browser.close()}
assert.deepEqual(errors,[])
assert.deepEqual(shots[0].state,shots[1].state,'The pose timing, position, camera or lighting diverged.')
await mkdir('captures/models',{recursive:true})
for(const [index,name] of ['before','after'].entries()){
  await writeFile('captures/models/carry-'+name+'.webp',Buffer.from(shots[index].image.split(',')[1],'base64'))
}
console.log('Saved matching gameplay stills at 4.000 s.')
