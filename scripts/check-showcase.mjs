// Exercise the release build against a local static server, including servers
// without Range support. This script never navigates to a public site.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const root='http://127.0.0.1:5199/'
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  const errors=[]
  page.setDefaultTimeout(8000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  // Exercise the game page and legacy redirect without starting two WebGL duels.
  await page.route('**/game.js',route=>route.fulfill({contentType:'text/javascript',body:''}))
  await page.goto(root)
  assert.equal(page.url(),root)
  assert.equal(await page.locator('canvas#game').count(),1)
  assert.equal(await page.locator('#orchard-link, a[href*="showcase"], a:has-text("showcase")').count(),0)
  const cue='?cue=629&orbit#frame'
  await page.goto(root+'play/'+cue,{waitUntil:'commit'})
  await page.waitForURL(root+cue)
  assert.equal(await page.locator('canvas#game').count(),1)
  await page.unroute('**/game.js')
  await page.goto(root+'showcase/')
  assert.equal(page.url(),root+'showcase/')
  const play=await page.getByRole('link',{name:/^Play\b/i}).evaluateAll(links=>links.map(a=>a.href))
  assert.ok(play.length,'Missing Play link')
  for(const href of play)assert.equal(href,root)
  const checkInspect=async()=>{
    const inspect=new URL(await page.locator('#inspect').evaluate(a=>a.href))
    assert.equal(inspect.origin+inspect.pathname,root)
    assert.ok(inspect.searchParams.get('cue'),'Missing Inspect cue')
  }
  await checkInspect()
  console.log('Game root, legacy cue redirect and showcase Play and Inspect links passed')
  const ready=async sel=>page.locator(sel).evaluateAll(images=>Promise.all(images.map(img=>{
    img.loading='eager'
    return img.decode()
  })))
  const frame=async n=>page.waitForFunction(frame=>{
    const v=document.querySelector('video')
    return v.readyState>=2&&!v.seeking&&Math.floor(v.currentTime*60+.001)===frame&&
      document.querySelector('#orbit').href===location.origin+'/?cue='+frame+'&orbit'
  },n).catch(async error=>{
    console.error('Seek failed',n,errors,await page.evaluate(()=>{
      const v=document.querySelector('video')
      return [v.readyState,v.currentTime,v.src,v.seeking,v.duration,v.seekable.length?v.seekable.end(0):'-',document.querySelector('#orbit').href,document.querySelector('#clock').textContent]
    }))
    throw error
  })
  await page.click('#chapters button:has-text("Stagger")')
  await frame(602)
  await page.click('#next')
  await frame(603)
  await page.click('#prev')
  await frame(602)
  await page.click('#chapters button:has-text("Winning cut")')
  await frame(1845)
  await page.click('#chapters button:has-text("The approach")')
  await frame(0)
  console.log('Fight timecodes, frame stepping and orbit links passed')
  for(const width of [320,360,390,430,640,800,820,1024,1100,1280,1720]){
    await page.setViewportSize({width,height:810})
    const w=await page.evaluate(()=>document.documentElement.scrollWidth)
    assert.ok(w<=width+1,'Page too wide at '+width+': '+w)
  }
  await page.setViewportSize({width:1280,height:800})
  const seen=new Set()
  await page.click('#enlarge')
  for(let i=0;i<34;i++){
    await ready('#full')
    seen.add(await page.getAttribute('#full','src'))
    await page.click('#next-art')
  }
  assert.equal(seen.size,34)
  await page.keyboard.press('Escape')
  for(const scene of ['approach','deflection']){
    await page.click('[data-scene="'+scene+'"]')
    for(const tile of await page.locator('#timeline button').all()){
      await tile.click()
      await ready('#early,#final')
      seen.add(await page.getAttribute('#early','src'))
    }
  }
  assert.equal(seen.size,66)
  console.log('34 plates and 32 build images loaded at 11 layout widths')
  for(const b of await page.locator('[data-sound]').all()){
    await b.click()
    await page.waitForFunction(()=>document.querySelector('#sample').currentTime>0)
    await b.click()
  }
  for(const b of await page.locator('[data-light], [data-actor], [data-view], [data-move]').all()){
    await b.click()
    await ready('#mist-image,#sheet,#model,#still')
    if(await b.getAttribute('data-move')!==null)await checkInspect()
  }
  assert.deepEqual(errors,[])
  console.log('Sample switching, lighting, character and attack studies passed')
}finally{await browser.close()}
