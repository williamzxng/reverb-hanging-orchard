// node scripts/reflection-cadence.mjs [path to REVERB.html or local Vite URL]
// Step the real replay through every water tier. GPU readback deliberately
// stalls the browser here. Use benchmark.mjs for wall-clock performance.
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const input=process.argv[2]
const game=!input?new URL('../dist/REVERB.html',import.meta.url):
  input.startsWith('http')?new URL(input):pathToFileURL(input)
game.searchParams.set('inspect','')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
try{
  const page=await browser.newPage({viewport:{width:960,height:540},offline:game.protocol==='file:'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-400))})
  await page.goto(game.href)
  await page.waitForFunction(()=>!!window.inspectReverb)
  const rows=await page.evaluate(()=>{
    const {world,frame,reflections:{mirror,target},orchard,duel}=window.inspectReverb
    const {renderer,camera,scene}=world
    const floor=orchard.root.children.find(m=>m.material?.userData.water)
    const water=floor.material.userData.water
    const draw=renderer.render
    let order='',shadows=0
    renderer.render=function(s,eye){
      if(eye===mirror){
        if(s!==scene||this.getRenderTarget()!==target||floor.visible)throw Error('Invalid water pass')
        order+='W'
      }
      if(eye===camera){
        if(!floor.visible||water.mirrorMap.value!==target.texture)throw Error('Disconnected water texture')
        order+='M'
        if(world.stats.level>=2&&this.shadowMap.needsUpdate)shadows++
      }
      if(this.getRenderTarget()?.texture===water.actorShade.value)shadows++
      return draw.call(this,s,eye)
    }
    // One synchronous task keeps requestAnimationFrame out of the replay.
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyT'}))
    const rows=[]
    for(const hz of [60,120])for(const level of hz===60?[0,1,2,3]:[3,2,1,0]){
      const mode=['performance','auto','balanced','high'][level]
      world.setQuality(mode,level)
      shadows=0
      const frames=hz===60?40:16
      let fresh=0,duplicates=0,previous,pixels
      for(let i=0;i<frames;i++){
        order=''
        frame(1/hz)
        if(world.stats.level!==level||water.bakedScene.value!==Number(level<2))
          throw Error('Water and shadow quality disagree on level '+level)
        if(order==='WM')fresh++
        else if(order!=='M')throw Error('Invalid draw order '+order)
        const {width,height}=target
        pixels??=new Uint8Array(width*height*4)
        renderer.readRenderTargetPixels(target,0,0,width,height,pixels)
        if(previous&&!pixels.some((v,j)=>v!==previous[j]))duplicates++
        const spare=previous
        previous=pixels
        pixels=spare??new Uint8Array(previous.length)
      }
      rows.push({hz,level,mode,width:target.width,frames,fresh,duplicates,shadows})
    }
    if(duel.state!=='play'||renderer.getContext().getError())throw Error('Replay or WebGL failed')
    return rows
  })
  console.table(rows)
  assert.deepEqual(errors,[])
  const widths=rows.slice(0,4).map(row=>row.width)
  for(const {hz,level,width,frames,fresh,duplicates,shadows} of rows){
    const where='at '+hz+' Hz on level '+level
    assert.equal(fresh,frames,'Missed water passes '+where)
    assert.equal(duplicates,0,'Repeated water pixels '+where)
    assert.ok(shadows*hz>=30*frames,'Moving shadows below 30 Hz '+where)
    assert.ok(width===widths[level]&&width>(widths[level-1]??0),'Wrong reflection size '+where)
  }
}finally{
  await browser.close()
}
