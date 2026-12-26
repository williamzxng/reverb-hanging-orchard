// Numeric frames follow the T replay. Repair, trade and defeat branch from its walk-in.
// Seek by advancing the real fight. No poses, hits or damage are injected.
const cues={run:100,leap:344,deflect:367,catch:423,repair:426,draw:674,slice:679,air:837,trade:705,slam:1036,guard:1637,end:2050,pose:2138,fall:865,loss:991}
const eventNames={repair:'Cell engaged',cell:'Chest latch',raise:'Guard lifted',guard:'Block',deflect:'Deflection',repel:'King parry',critical:'Heavy contact',
  hit:'Contact',hurt:'Reed hit',broken:'Guard break',break:'King stagger',charge:'Gather',release:'Draw',
  launch:'Jump',fall:'Ground',won:'King fell',lost:'Reed fell'}
const $=id=>document.getElementById(id)
const describe=a=>a.action+(a.action==='attack'?' '+(a.phase+1):a.action==='charge'?' '+Math.round(a.charge*100)+'%':'')

export function createConsole({duel,stats,replayFrame,prepare,advance,pause,reset,close,orbit}){
  const box=$('console'),input=$('consoleLine'),log=$('consoleLog')
  const history=[],recent=[]
  let rate=1,frozen=false,seeking=false,cursor=0,last=0,revision=0
  const text=(id,s)=>{const el=$(id);if(el.textContent!==s)el.textContent=s}
  function say(s,kind=''){
    const line=document.createElement('div')
    line.className=kind
    line.textContent=s
    if(log.childElementCount>=36)log.firstElementChild.remove()
    log.append(line)
    log.scrollTop=log.scrollHeight
  }
  function event(name){
    if(!Object.hasOwn(eventNames,name))return
    const summary=duel.elapsed.toFixed(2).padStart(5,'0')+'   '+eventNames[name]
    if(recent.length>=4)recent.shift()
    recent.push(summary)
    if(!box.hidden&&!seeking)say(summary,'event')
  }
  function update(force=false){
    if(box.hidden)return
    if(!force&&performance.now()-last<90)return
    last=performance.now()
    const {p,b}=duel
    const frame=replayFrame()
    text('consoleFrame',frame===undefined?'':'F'+frame)
    text('consoleClock',duel.elapsed.toFixed(2)+' s')
    text('reedAction',describe(p))
    text('kingAction',describe(b))
    text('reedGuard',Math.round(100-duel.guardHeat)+' guard')
    text('kingRange',duel.distance.toFixed(2)+' m')
    text('consoleFPS',stats.fps?stats.fps+' fps':'— fps')
    text('waterStats',stats.mirrorWidth+' px water')
    text('consolePlay',frozen?'Play':'Freeze')
    box.classList.toggle('live',!frozen)
    for(const el of box.querySelectorAll('[data-command^="speed"]'))
      el.setAttribute('aria-pressed',String(Number(el.dataset.command.split(' ')[1])===rate))
  }
  function freeze(value){
    frozen=value
    pause(value)
    update(true)
  }
  function compact(on){
    const button=$('compactConsole')
    box.classList.toggle('compact',on)
    button.textContent=on?'+':'−'
    button.title=on?'Expand console':'Minimize console'
    button.setAttribute('aria-label',button.title)
    button.setAttribute('aria-expanded',String(!on))
  }
  function open(){
    if(!box.hidden)return
    prepare()
    compact(false)
    box.hidden=false
    document.body.classList.add('inspecting')
    freeze(true)
    log.replaceChildren()
    for(const line of recent.slice(-2))say(line,'event')
    say('Frozen  ·  Step advances 1/60 s. Esc returns to play.')
    input.value=''
    cursor=history.length
    if(!matchMedia('(pointer: coarse)').matches)input.focus({preventScroll:true})
    else $('consolePlay').focus({preventScroll:true})
  }
  function leave(){
    revision++
    if(seeking)advance(false,0,true)
    seeking=false
    box.hidden=true
    box.removeAttribute('aria-busy')
    document.body.classList.remove('inspecting')
    rate=1
    frozen=false
    close()
  }
  function cue(name,openInOrbit=false){
    const index=Object.hasOwn(cues,name)?cues[name]:Number(name)
    if(!Number.isInteger(index)||index<0||index>2139||!name){
      say('Use a cue from the list or a frame from 0 to 2139.');return
    }
    // Split long seeks across tasks so the exit button stays responsive.
    // Only skip GPU submissions. Pose, cloth and contact run at film cadence.
    const id=++revision
    seeking=true
    box.setAttribute('aria-busy','true')
    log.replaceChildren()
    say('Seeking frame '+index+'…')
    const take=name==='fall'||name==='loss'?'fall':name==='trade'||name==='repair'?name:'duel'
    const named=Object.hasOwn(cues,name)?name:Object.keys(cues)
      .find(k=>cues[k]===index&&!['trade','repair','fall','loss'].includes(k))
    if(named)$('consoleCue').value=named
    reset(true,take)
    freeze(true)
    let frame=0
    function chunk(){
      if(revision!==id)return
      const stop=performance.now()+14
      do{
        advance(frame!==index,1/60,frame===index)
        frame++
      }while(frame<=index&&performance.now()<stop)
      if(frame<=index){
        text('consoleClock',Math.round(frame/(index+1)*100)+'%')
        setTimeout(chunk,0)
        return
      }
      seeking=false
      box.removeAttribute('aria-busy')
      log.replaceChildren()
      for(const line of recent.slice(-2))say(line,'event')
      say((take==='fall'?'Defeat':take==='trade'?'Traded hits':take==='repair'?'Repair':'Replay')+'  ·  Frame '+index+' at 60 fps')
      update(true)
      if(openInOrbit)orbit()
    }
    chunk()
  }
  function run(line){
    const [cmd,arg,extra]=line.trim().toLowerCase().split(/\s+/)
    if(!cmd)return
    if(cmd==='exit'){leave();return}
    if(seeking)return
    const n=Number(arg)
    if(extra){say('Try help for command syntax.');return}
    switch(cmd){
      case 'help':
        say('play · freeze · step 1–60\nspeed .25 | .5 | 1\ngo air · go 837 · go repair · go trade · go fall · orbit · replay · reset\nshade off | lens | original · guard · stats · clear · exit')
        break
      case 'orbit':case 'photo':
        freeze(true)
        orbit()
        return
      case 'guard':
        say('Blue shows guard left. Blocks drain it. Lower your guard or deflect to refill it. At zero Reed staggers.')
        break
      case 'stats':
        say(stats.width+' × '+stats.height+' · '+stats.draws+' draws\n'+stats.reflections+' water passes / '+stats.frames+' frames')
        break
      case 'play':case 'resume':freeze(false);break
      case 'freeze':case 'pause':freeze(true);break
      case 'step':{
        const count=arg===undefined?1:n
        if(!Number.isInteger(count)||count<1||count>60){say('Step takes 1 to 60 frames.');return}
        freeze(true)
        for(let i=1;i<=count;i++)advance(i!==count)
        break
      }
      case 'speed':
        if(![.25,.5,1].includes(n)){say('Choose .25, .5 or 1.');return}
        rate=n;freeze(false);break
      case 'shade':
        if(!['off','original','lens'].includes(arg)){say('Choose off, lens or original.');return}
        $('shade').value=arg
        $('shade').dispatchEvent(new Event('change'))
        say('Vignette  ·  '+arg);break
      case 'go': cue(arg);return
      case 'reset':case 'replay':
        reset(cmd==='replay')
        freeze(cmd==='reset')
        advance(false,0)
        say(cmd==='replay'?'Replay started':'Back at the entrance')
        break
      case 'clear':log.replaceChildren();return
      default:say('Unknown command. Type help for the list.');return
    }
    update(true)
  }
  $('consoleForm').onsubmit=e=>{
    e.preventDefault()
    const line=input.value.trim()
    if(!line)return
    if(history.at(-1)!==line)history.push(line)
    if(history.length>32)history.shift()
    cursor=history.length
    input.value=''
    run(line)
  }
  input.onkeydown=e=>{
    if(e.code==='ArrowUp'||e.code==='ArrowDown'){
      e.preventDefault()
      cursor=Math.max(0,Math.min(history.length,cursor+(e.code==='ArrowUp'?-1:1)))
      input.value=history[cursor]||''
    }
  }
  $('compactConsole').onclick=()=>compact(!box.classList.contains('compact'))
  $('consoleOrbit').onclick=()=>run('orbit')
  $('openConsole').onclick=open
  $('leaveConsole').onclick=leave
  $('consolePlay').onclick=()=>run(frozen?'play':'freeze')
  $('seekCue').onclick=()=>run('go '+$('consoleCue').value)
  for(const button of box.querySelectorAll('[data-command]'))button.onclick=()=>run(button.dataset.command)
  function bookmark(name,openInOrbit=false){
    if(!Object.hasOwn(cues,name)&&!(/^\d{1,4}$/.test(name)&&+name<=2139))return
    open()
    cue(name,openInOrbit)
  }
  return {open,leave,update,event,bookmark,freeze(){freeze(true)},reset(){recent.length=0},get active(){return !box.hidden},
    get frozen(){return frozen},get rate(){return rate}}
}
