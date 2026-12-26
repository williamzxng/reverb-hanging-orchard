import * as T from 'three'
import {createConsole} from './console.js'
import {limitSubmissions} from './visibility.js'
import {createOrchard} from './orchard.js'
import {createKing} from './king.js'
import {createReed} from './reed.js'
import {createRender,createFollow,captureLight,clearSightlines} from './render.js'
import {Duel,moves,STEP,END_TIME} from './duel.js'
import {stageFighters} from './contact.js'
import {playRecording} from './replay.js'
import {createAudio} from './audio.js'
import {makeAir} from './air.js'
import {createBasin} from './basin.js'
import {makePhoto} from './photo.js'
import {castShadows} from './shadows.js'
import {batchRig,readRigLevels} from './rig-batch.js'
import {createRain} from './rain.js'
import {createTempest} from './tempest.js'
import {wetFloor} from './reflections.js'
import {createFX} from './fx.js'
import {createFooting} from './footing.js'

const $=id=>document.getElementById(id)
const input={forward:0,side:0,guard:false}
const keys=new Set(), events=[], v=new T.Vector3()
const duel=new Duel((name,detail)=>events.push([name,detail]))
const audio=createAudio(),canvas=$('game')
let dev,paused=false,ended=false,muted=false,joyX=0,joyY=0,damaged=0,replay
let world,follow,orchard,reed,king,poseFighters,footing,fx,air,basin,storm,tempest,previousTime=0,accumulator=0
let loaded=false, lastTip=0, showFps=false, rain=Number($('rain').value), photo, priorPause=false, hideHUD=false
const qa=location.search.includes('inspect')
const samples=[]
function announce(text){
  if(dev?.frozen)return
  const el=$('readout')
  el.textContent=text;el.classList.remove('ping')
  void el.offsetWidth;el.classList.add('ping')
}
function processEvents(){
  for(const [name,detail] of events){
    dev?.event(name)
    const floor=footing(name,detail,rain,duel)
    fx.event(name,detail,floor);audio.event(name,detail,floor,duel.p.duration)
    switch(name){
      case 'critical': follow.shake(detail==='charged'?1.13:detail==='counter'?.85:.66);break
      case 'repel':follow.shake(.78);break
      case 'hit': follow.shake(detail===2?.54:.31);break
      case 'heave':follow.shake(.17);break
      case 'brake':follow.shake(.32);break
      case 'guard':follow.shake(.4);break
      case 'impact':
        if(detail==='leap'||detail==='slam') follow.shake(.65)
        break
      case 'deflect':follow.shake(detail==='slam'||detail==='leap'?1.16:1);break
      case 'evade':follow.shake(.12);break
      case 'land':follow.shake(.22);break
      case 'hurt':damaged=.94;follow.shake(.86);break
      case 'broken':announce('Guard broken');break
      case 'break':follow.shake(.98);announce('Staggered');break
      case 'phase':announce('Overdrive');break
      case 'repair':announce('Repaired');break
      case 'won':follow.shake(.9);break
      case 'lastPalm':follow.shake(.44);break
      case 'buckle':follow.shake(.65);break
      case 'collapse':follow.shake(1.07);break
      case 'knee':follow.shake(.35);break
      case 'fall':follow.shake(.55);break
    }
  }
  events.length=0
}
function clearInput(){
  keys.clear();joyX=joyY=0;input.guard=false
  if(!replay)duel.cancelHold()
  for(const el of $('touch').querySelectorAll('[data-pointer]'))delete el.dataset.pointer
  $('pad').firstElementChild.style.transform=''
}
function pause(on){
  if(photo?.active||!loaded||(!['ready','play'].includes(duel.state)))return
  paused=on;clearInput();audio.pause(on)
  $('panel').hidden=!on;$('controls').hidden=on||hideHUD;$('touch').hidden=on||hideHUD
  if(on){
    $('paneltitle').textContent='Paused'
    $('settings').hidden=$('resume').hidden=false
    $('outcome').textContent=''
    $('status').textContent=frameLabel()
    $('panel').scrollTop=0
    $('resume').focus({preventScroll:true})
  }else{if(!dev?.active)canvas.focus();previousTime=0;world.reset()}
}
function restart(){
  takeControl()
  dev?.reset()
  ended=false
  delete $('panel').dataset.ending
  $('chapter').textContent='Reverb   /   Hanging Orchard'
  $('reset').textContent='Restart'
  $('inspectEnd').hidden=true
  duel.reset();fx.reset();tempest.reset();events.length=0;audio.event('reset')
  $('readout').classList.remove('ping');damaged=0;lastTip=0
  accumulator=0;pause(false)
  // Reset transported joint frames and cloth before the first input tick,
  // even when a bookmark is requested on the initial page load.
  frame(0,true,true)
}
function watch(){
  // Restarting a live run is intentional only from the pause menu.
  if(!paused&&(duel.state!=='ready'||replay))return
  restart()
  audio.start()
  replay=playRecording(duel)
  $('watching').hidden=false
}
function takeControl(){
  // Complete the current move, but discard any inputs the recording has
  // buffered for later. The new player's first command arrives just after.
  if(replay)duel.clearQueue()
  replay=null
  $('watching').hidden=true
}
function endScreen(){
  // Leave the last composition on screen with the orchard still moving.
  // Statistics and the restart controls appear only after the final pose.
  ended=true
  clearInput()
  const victory=duel.state==='won'
  const count=(n,label)=>n+' '+label+(n===1?'':'s')
  $('panel').dataset.ending=duel.state
  $('chapter').textContent='Hanging Orchard   /   '+(replay?'Replay':victory?'Victory':'Defeat')
  $('paneltitle').textContent=victory?'King fallen':'Reed fallen'
  $('outcome').textContent=[duel.elapsed.toFixed(2)+' s',count(duel.parries,'deflection'),count(duel.breaks,'stagger')].join('   ·   ')
  $('settings').hidden=$('resume').hidden=$('controls').hidden=$('touch').hidden=true
  $('reset').textContent=replay?'Play duel':victory?'Duel again':'Try again'
  $('inspectEnd').hidden=false
  $('panel').hidden=false
  if(!dev?.active)$('reset').focus({preventScroll:true})
}
function toggleSound(){
  muted=!muted;audio.mute(muted)
  $('audio').setAttribute('aria-pressed',String(!muted))
}
function frameLabel(){
  const {fps,width,height,draws}=world.stats
  return fps+' fps  ·  '+width+' × '+height+'  ·  '+draws+' draws'
}
function setInputs(){
  input.forward=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'))+joyY
  input.side=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'))+joyX
  input.guard=keys.has('KeyK')||keys.has('KeyF')||keys.has('Mouse2')||keys.has('Touch')
}
function trigger(action){
  if(!loaded||paused||ended||dev?.active)return
  if(replay)takeControl()
  audio.start()
  duel.input(action)
}
function openPhoto(){
  if(!dev.active&&!ended&&!['ready','play'].includes(duel.state))return
  priorPause=paused
  paused=true
  // An orbit from the console is a camera change only. Keep active
  // commands and buffered actions intact until stepping resumes.
  if(dev.active){
    $('console').classList.add('orbiting')
    $('photoExit').textContent='Console'
  }else clearInput()
  audio.pause(true)
  for(const id of ['panel','controls','overlay','touch'])$(id).hidden=true
  photo.open()
  orchard.update(0,duel.time,reed.root.position,king.root.position,world.stats.level,air.wind)
  basin.update(false)
  storm.update(world.stats)
}
function closePhoto(){
  photo.close()
  $('overlay').hidden=hideHUD
  frame(0)
  if(dev.active){
    paused=priorPause
    $('console').classList.remove('orbiting')
    $('photoExit').textContent='Exit'
    $('consoleOrbit').focus({preventScroll:true})
    dev.update(true)
  }else if(ended){
    paused=false;audio.pause(false);$('panel').hidden=false
    $('reset').focus({preventScroll:true})
  }else pause(priorPause)
}
function controls(){
  const bindings={KeyJ:'press',KeyK:'parry',KeyF:'parry',Space:'roll',ShiftLeft:'roll',KeyQ:'jump',KeyL:'jump',KeyE:'repair'}
  function up(code){
    if(dev.active||!keys.delete(code))return
    if(['KeyJ','Mouse0','TouchStrike'].includes(code)&&!keys.has('KeyJ')&&!keys.has('Mouse0')&&!keys.has('TouchStrike')&&!replay){
      duel.input('release')
    }
  }
  const motion=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||!loaded)return
    const k=e.code
    if(photo.active){photo.key(e);return}
    if(k==='Backquote'||dev.active&&k==='Escape'){
      e.preventDefault()
      if(!e.repeat){if(dev.active)dev.leave();else dev.open()}
      return
    }
    if(dev.active){
      if(k==='Tab'){
        const buttons=[...$('console').querySelectorAll('button,select,input')].filter(el=>el.getClientRects().length)
        const from=buttons.indexOf(document.activeElement)
        if(from<0||from===(e.shiftKey?0:buttons.length-1)){
          e.preventDefault()
          buttons.at(e.shiftKey?-1:0).focus()
        }
      }
      return
    }
    if(e.repeat){if(k==='Space')e.preventDefault();return}
    if(k==='KeyV'){openPhoto();return}
    if(k==='KeyT'){watch();return}
    if(k==='KeyH'&&ended){$('panel').hidden=!$('panel').hidden;return}
    if(k==='KeyH'&&!paused){
      hideHUD=!hideHUD
      for(const id of ['overlay','controls','touch'])$(id).hidden=hideHUD
      return
    }
    if(k==='Escape'||k==='KeyP'){pause(!paused);return}
    if(k==='KeyR'){restart();return}
    if(k==='KeyM'){toggleSound();return}
    if(k==='KeyI'||k==='F3'){
      e.preventDefault();showFps=!showFps;$('debug').checked=showFps;$('fps').hidden=!showFps;return
    }
    if(paused||ended)return
    if(!motion.includes(k)&&!(k in bindings))return
    e.preventDefault();keys.add(k);trigger(bindings[k]||'move')
  })
  window.addEventListener('keyup',e=>up(e.code))
  canvas.oncontextmenu=e=>e.preventDefault()
  // Pointer events collapse a chord into one down and one up. Mouse
  // events keep each press so a cut can be queued while guard is held.
  canvas.onpointerdown=e=>{
    if(e.pointerType!=='touch'||paused||dev.active)return
    e.preventDefault()
    trigger('move')
  }
  canvas.onmousedown=e=>{
    if(dev.active||paused||e.button!==0&&e.button!==2)return
    e.preventDefault()
    keys.add('Mouse'+e.button)
    trigger(e.button===0?'press':'parry')
  }
  window.addEventListener('mouseup',e=>up('Mouse'+e.button))
  window.addEventListener('pointercancel',e=>{
    if(!dev.active&&e.pointerType!=='touch'){
      keys.delete('Mouse0');keys.delete('Mouse2')
      if(!replay)duel.cancelHold()
    }
  })
  function loseFocus(){
    if(dev.active){dev.freeze();return}
    clearInput()
    if(duel.state==='play')pause(true)
  }
  window.addEventListener('blur',loseFocus)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)loseFocus()
    if(!paused&&!dev.active&&!photo.active){
      if(document.hidden)audio.pause(true)
      else {audio.pause(false);audio.start()}
    }
  })
  $('capture').onclick=$('inspectEnd').onclick=openPhoto
  $('watch').onclick=watch
  $('menu').onclick=()=>pause(true)
  $('audio').onclick=()=>{toggleSound();audio.start();canvas.focus()}
  $('resume').onclick=()=>pause(false)
  $('reset').onclick=restart
  $('quality').onchange=e=>{world.setQuality(e.target.value);frame(0);$('status').textContent=frameLabel()}
  window.addEventListener('resize',()=>{
    world.resize()
    if(photo.active)photo.request()
    else if(paused||dev.frozen)frame(0)
  })
  $('shade').onchange=()=>{
    const mode=$('shade').value
    $('overlay').classList.toggle('shaded',mode==='original')
    world.shade(mode!=='off')
    if(paused||dev.frozen)frame(0)
  }
  $('rain').onchange=e=>{
    rain=Number(e.target.value)
    audio.weather(rain)
    frame(0)
  }
  $('reduce').onchange=e=>{
    const reduced=e.target.checked
    world.reduce(reduced);follow.reduce(reduced)
    fx.reduce?.(reduced)
    if(paused)frame(0)
  }
  $('reduce').checked=matchMedia('(prefers-reduced-motion:reduce)').matches
  $('reduce').onchange({target:$('reduce')})
  $('debug').onchange=e=>{showFps=e.target.checked;$('fps').hidden=!showFps}
  // Each control belongs to its first finger until release or cancellation.
  function captureTouch(el,e){
    if(dev.active||el.hasAttribute('data-pointer'))return false
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    el.dataset.pointer=e.pointerId
    return true
  }
  for(const button of document.querySelectorAll('[data-key]')){
    button.onpointerdown=e=>{
      if(!captureTouch(button,e))return
      if(button.dataset.key==='parry')keys.add('Touch')
      if(button.dataset.key==='attack'){keys.add('TouchStrike');trigger('press')}
      else trigger(button.dataset.key)
    }
    button.onpointercancel=e=>{
      if(button.dataset.pointer!==String(e.pointerId))return
      if(!dev.active&&button.dataset.key==='attack'&&!replay)duel.cancelHold()
    }
    button.onlostpointercapture=e=>{
      if(button.dataset.pointer!==String(e.pointerId))return
      delete button.dataset.pointer
      if(dev.active)return
      if(button.dataset.key==='parry')keys.delete('Touch')
      if(button.dataset.key==='attack')up('TouchStrike')
    }
  }
  const pad=$('pad')
  function stick(e){
    const r=pad.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2
    const dist=Math.max(34,Math.hypot(x,y))
    joyX=x/dist;joyY=-y/dist
    pad.firstElementChild.style.transform='translate('+joyX*70+'%,'+(-joyY*70)+'%)'
  }
  pad.onpointerdown=e=>{
    if(!captureTouch(pad,e))return
    trigger('move');stick(e)
  }
  pad.onpointermove=e=>{if(!dev.active&&pad.dataset.pointer===String(e.pointerId))stick(e)}
  pad.onlostpointercapture=e=>{
    if(pad.dataset.pointer!==String(e.pointerId))return
    delete pad.dataset.pointer
    joyX=joyY=0;pad.firstElementChild.style.transform=''
  }
}
// A fixed open reticle confirms the camera lock. Keep it below the eye,
// with no change in size, brightness or shape on an incoming hit.
const lockPoint=new T.Vector3(),lockNavel=new T.Vector3()
function trackTarget(){
  const mark=$('tracking')
  if(hideHUD||!duel.engaged||duel.state!=='play'){mark.hidden=true;return}
  king.eye.getWorldPosition(lockPoint)
  king.pelvis.getWorldPosition(lockNavel)
  const h=lockPoint.y
  lockPoint.lerp(lockNavel,.3)
  lockPoint.y=Math.min(h-.39,lockPoint.y-.17)
  lockPoint.project(world.camera)
  mark.hidden=lockPoint.z<0||lockPoint.z>1||Math.abs(lockPoint.y)>.96||Math.abs(lockPoint.x)>.96
  if(!mark.hidden){
    const x=50*(1+lockPoint.x),y=50*(1-lockPoint.y)
    mark.style.transform='translate3d('+x+'vw,'+y+'vh,0) translate(-50%,-50%)'
  }
}
function hud(dt){
  trackTarget()
  const {p,b}=duel
  function fill(id,percent){
    const el=$(id),value='scaleX('+Math.max(0,percent/100)+')'
    if(el.style.transform!==value)el.style.transform=value
  }
  fill('life',p.hp);fill('boss-life',b.hp);fill('pressure',duel.pressure);fill('guard',100-duel.guardHeat)
  const guard=String(Math.round(100-duel.guardHeat))
  if($('guardMeter').getAttribute('aria-valuenow')!==guard)$('guardMeter').setAttribute('aria-valuenow',guard)
  for(let i=0;i<3;i++)$('cells').children[i].classList.toggle('empty',i>=duel.repairs)
  $('tips').style.opacity=replay||duel.engaged||duel.state==='play'&&duel.time-lastTip>10?'0':'1'
  damaged=Math.max(0,damaged-dt*1.85)
  $('damage').style.opacity=damaged
  const status=b.action==='stagger'?'Exposed':duel.time<duel.perfectUntil?'Counter':b.phase?'Overdrive':''
  if($('tell').textContent!==status)$('tell').textContent=status
  $('overlay').classList.toggle('curtain',duel.overTime>.35)
  if(duel.overTime>.35)$('controls').hidden=$('touch').hidden=true
  if(showFps)$('fps').textContent=frameLabel()
}
function frame(dt,snap=false,skipDraw=false){
  setInputs()
  accumulator+=Math.min(dt,.10)
  let advanced=0
  while(accumulator+1e-8>=STEP){
    advanced+=duel.step(STEP,replay?replay():input);accumulator-=STEP
  }
  air.update(duel.time,rain)
  tempest.update(duel.wakeTime<0?-1:duel.wakeTime+duel.overTime,rain,$('reduce').checked)
  storm.update(world.stats)
  duel.p.windX=duel.b.windX=air.wind.x;duel.p.windZ=duel.b.windZ=air.wind.y
  poseFighters(duel,advanced,$('reduce').checked)
  orchard.update(advanced,duel.time,reed.root.position,king.root.position,world.stats.level,air.wind)
  basin.update(world.stats.level===0)
  audio.position(king.eye.getWorldPosition(v).project(world.camera).x,duel.distance,air.wind.x,reed.root.position,world.camera)
  processEvents()
  fx.update(dt,duel.time,duel)
  const camera=follow.update(duel,dt,snap)
  if(skipDraw)world.camera.updateMatrixWorld()
  else{
    world.draw(dt,camera.focus,camera.impulse,duel.p.z*.63+duel.b.z*.37)
    hud(dt)
    dev?.update()
  }
  // Let the last impact ring out and hold the salute after the push-in.
  if(!ended&&!dev?.active&&duel.overTime>END_TIME[duel.state])endScreen()
}
function loop(time){
  if(!paused&&!dev.frozen&&!document.hidden){
    const dt=previousTime?Math.max(0,(time-previousTime)*.001):0
    // A forgotten, unfocused opening screen should not contend with work
    // in another window. The first input wakes the full-rate loop.
    const quiet=(ended||duel.state==='ready'&&!replay)&&!document.hasFocus()
    const interval=quiet?.094:ended?.032:0
    if(dt===0||dt>=interval){
      previousTime=time
      if(!quiet&&!ended){
        world.sample(dt,duel.state==='ready'&&!replay)
        if(qa&&dt){if(samples.length>=1500)samples.shift();samples.push(dt*1000)}
      }
      frame(Math.min(dt,.1)*dev.rate)
    }
  }else previousTime=0
  requestAnimationFrame(loop)
}
async function boot(){
  world=createRender(canvas)
  world.setQuality($('quality').value)
  follow=createFollow(world.camera)
  const levels=fetch('/rig-lod.bin').then(response=>response.arrayBuffer()).then(readRigLevels)
  const assets=new T.TextureLoader().loadAsync('/paving.png')
  air=makeAir();air.update(0,rain);basin=createBasin(air)
  world.weather(air)
  audio.weather(rain)
  world.scene.add(air.sky,basin.root)
  reed=createReed();king=createKing()
  king.pelvis=king.root.getObjectByName('Pelvis')
  world.optics.bind(king.eye)
  poseFighters=stageFighters(reed,king)
  audio.prepare()
  const stone=await assets
  orchard=createOrchard(stone,air);clearSightlines(orchard.root)
  tempest=createTempest(air,duel.emit);world.scene.add(tempest.bolt)
  world.scene.add(orchard.root)
  captureLight(world.scene,world.renderer,orchard)
  world.scene.add(king.root,reed.root)
  const getDetail=await levels
  const light={rainFilm:air.uniforms.rain,opticLamp:world.optics.lamp,lightning:air.uniforms.lightning,
    stormRay:air.uniforms.stormRay,weatherClock:air.uniforms.age,clashGlow:air.uniforms.clashGlow}
  const bodies=[batchRig(world.scene,reed,getDetail,light),batchRig(world.scene,king,getDetail,light)]
  fx=createFX(world.scene,reed,king,air)
  footing=createFooting(orchard,reed,king)
  storm=createRain(world.scene,air,world.optics.lamp)
  const reflections=wetFloor(world,orchard,reed,king,air)
  world.reflections(reflections)
  world.shadows(castShadows(world,bodies,orchard))
  limitSubmissions(world,orchard,basin)
  photo=makePhoto(world,duel,closePhoto,reed,king)
  dev=createConsole({
    duel,stats:world.stats,replayFrame:()=>replay?.frame,orbit:openPhoto,
    prepare(){
      if(paused)pause(false)
      // Retain the command under review while stepping it. No gameplay
      // events are accepted from the text field or the background canvas.
      setInputs()
    },
    pause(on){
      previousTime=0
      if(!on)clearInput()
      audio.pause(on)
    },
    reset(asReplay,take){
      restart()
      if(asReplay){audio.start();replay=playRecording(duel,take);$('watching').hidden=false}
    },
    advance(skip,dt=1/60,seeking=false){
      if(seeking)world.reset()
      frame(dt,false,skip)
    },
    close(){
      clearInput()
      audio.pause(false)
      previousTime=0
      world.reset()
      if(ended)$('reset').focus({preventScroll:true})
      else canvas.focus()
    }
  })
  controls()
  const params=new URLSearchParams(location.search)
  const shade=params.get('shade')
  if(['off','lens','original'].includes(shade))$('shade').value=shade
  $('shade').onchange()
  follow.update(duel,0,true)
  await world.renderer.compileAsync(world.scene,world.camera)
  frame(0,true)
  loaded=true;$('loading').hidden=true
  if(qa)window.inspectReverb={duel,tempest,fx,stats:world.stats,samples,moves,world,reed,king,orchard,air,basin,reflections,storm,bodies,frame}
  dev.bookmark(params.get('cue'),params.has('orbit'))
  // Let the falls and rain play during the opening hold. Browsers that
  // suspend audio on arrival can resume on a gesture, even outside the arena.
  if(!document.hidden)audio.start()
  for(const type of ['keydown','pointerup','click']){
    window.addEventListener(type,audio.start,{once:true})
  }
  requestAnimationFrame(loop)
}
boot().catch(err=>{
  console.error(err)
  $('message').textContent='Could not open the orchard. '+err.message
})
