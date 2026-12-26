// Cut three reels from the same offline replay and archived approach frames.
// Run after capture, gallery and listen. --extended exports just the 20 s cut.
import {execFileSync} from 'node:child_process'
import {existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, symlinkSync, renameSync} from 'node:fs'
import assert from 'node:assert/strict'
import {resolve} from 'node:path'

const ff=process.env.FFMPEG||'ffmpeg'
const font=process.env.REVIEW_FONT||'/System/Library/Fonts/Menlo.ttc'
const out=resolve(process.env.REEL_OUT||'captures')
const master=resolve('.test-results/master-film')
const test=process.argv.includes('--proof')
const run=(...args)=>execFileSync(ff,['-v','error','-nostdin','-y',...args])
mkdirSync(out,{recursive:true})
const work=mkdtempSync(resolve('.test-results','reel-'))
const pad=n=>String(n).padStart(2,'0')
const builds=['prototype','phase2','phase3','phase4','phase5','phase6','runup','rain',
  'grade','wild','temper','arc','line','lift','gold','glass','blue']
const art=id=>{
  const file=readdirSync('Art Direction').find(name=>name.startsWith(id+'-')&&name.endsWith('.png'))
  assert(file,'Missing project drawing '+id)
  return 'Art Direction/'+file
}
const model=name=>'captures/models/'+name+'.webp'
const fit='scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,setsar=1'
function sheet(colour){
  return 'scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x'+colour+',setsar=1'
}
function badge(index){
  const face=existsSync(font)?'fontfile='+font+':':''
  return [
    'drawbox=x=56:y=50:w=338:h=96:color=0x0d1313@0.84:t=fill',
    'drawbox=x=56:y=50:w=6:h=96:color=0xf4bb65:t=fill',
    'drawtext='+face+'text=BUILD '+pad(index)+':fontsize=52:fontcolor=0xfff5de:x=100:y=98-text_h/2',
    'drawbox=x=56:y=146:w='+Math.round(338*index/builds.length)+':h=5:color=0xf4bb65:t=fill'
  ].join(',')
}
const board=[]
let time=0
function still(path,frames,filter=fit){
  const dst=work+'/card'+board.length+'.jpg'
  const input=Array.isArray(path)?[...path.flatMap(file=>['-i',file]),'-filter_complex',filter]:['-i',path,'-vf',filter]
  run(...input,'-frames:v','1','-q:v','1','-pix_fmt','yuvj420p',dst)
  board.push({dst,time,frames})
  time+=frames
}
// A wide frame for the hook. Two different lineups cut into the finished
// model at the same angle. Match the two upper-body portraits in the orchard.
still(art('29'),24)
still(art('15'),12)
still(art('14'),15)
still(art('28'),15)
still(art('30'),18,sheet('bcb1ad'))
still(art('31'),18,sheet('c8bfbd'))
still(model('before-lineup'),15)
still(model('lineup'),15)
// Give the long blade and the blowing scarf their full width.
still(['reed-turn','reed-guard','reed-charge'].map(model),15,
  [[728,60],[646,132],[546,286]].map(([w,x],i)=>
    '['+i+':v]scale=-2:876,crop='+w+':876:'+x+':0,setsar=1[p'+i+']').join(';')+
  ';[p0][p1][p2]hstack=inputs=3,pad=1920:1080:0:102:color=0xc9bebb')
still('captures/reed-portrait.png',15)
still('captures/king-portrait.png',15)
still(art('32'),21)
assert.equal(time,198)
for(const [i,id] of builds.entries()){
  still('captures/history/'+id+'-approach.png',i===0?24:i===builds.length-1?18:12,fit+','+badge(i+1))
}
assert.equal(time,420)
// Time each edit in 60 Hz frames. Only the still holds differ, so all
// three cuts use exactly the same 480 frames of action and stereo mix.
function retime(cards,holds){
  assert.equal(cards.length,holds.length)
  let lead=0
  const timed=cards.map(({dst},i)=>{
    const time=lead,frames=holds[i]
    lead+=frames
    return {dst,time,frames}
  })
  return {cards:timed,lead}
}
const history=retime(board.slice(-builds.length),
  builds.map((id,i)=>i===0?30:i===builds.length-1?24:id==='runup'?18:12))
assert.equal(history.lead,240)
// Five seconds of artwork, including a half second per turnaround sheet.
// The 17 builds take seven seconds. Give the first and last a longer hold.
const extended=retime(board,[
  33,24,21,21,30,30,21,21,27,21,21,30,
  ...builds.map((_,i)=>i===0||i===builds.length-1?30:24)
])
assert.equal(extended.cards.at(-builds.length).time,300)
assert.equal(extended.lead,720)
// The last saved still was captured at replay frame 162. Match straight
// into motion, skip the wait and play the whole exchange at normal speed.
const shots=[[162,68],[302,412]]
const play=shots.flatMap(([first,n])=>Array.from({length:n},(_,i)=>master+'/'+(first+i)+'.jpg'))
assert.equal(time+play.length,900)
console.log('Cut',work,'•',board.length,'plates +',play.length,'gameplay frames')
function sequence(name,files){
  for(const [i,file] of files.entries()){
    assert(existsSync(file),'Missing frame '+file)
    symlinkSync(resolve(file),work+'/'+name+i+'.jpg')
  }
  return work+'/'+name+'%d.jpg'
}
function mp4({name,cards,lead,artwork}){
  const src=sequence(name+'-hd',cards.flatMap(({dst,frames})=>Array(frames).fill(dst)).concat(play))
  // Land the recorded charge impact on the King's portrait, over rain. Bring
  // the game mix in early so the approach continues through the match cut.
  const delay=f=>((lead+f)*800)+'S|'+((lead+f)*800)+'S'
  const crossfade=(lead-shots[0][0])/60
  const bladeDelay=artwork?Math.round(cards[10].time*1000/60)-1540:0
  // The weather take is eight seconds. For the longer opening dissolve
  // a quiet section of rain into the full take, keeping a single thunder roll.
  const weather=crossfade+.7>8
    ? '[2:a]asplit=2[base][wind];[base]atrim=start=0.25:end=3.75,asetpts=PTS-STARTPTS[pre];[pre][wind]acrossfade=d=1:c1=qsin:c2=qsin,'
    : '[2:a]'
  const score=[
    '[1:a]asplit=2[run][battle]',
    weather+'atrim=duration='+(crossfade+.7)+',asetpts=PTS-STARTPTS,volume=8dB,afade=in:d=0.12,afade=out:st='+crossfade+':d=0.7[falls]',
    artwork&&'[3:a]atrim=start=5.08:end=7.9,asetpts=PTS-STARTPTS,volume=-2dB,afade=in:d=0.15,afade=out:st=2.32:d=0.5,adelay='+bladeDelay+'|'+bladeDelay+'[blade]',
    '[run]atrim=end_sample=184000,asetpts=PTS-STARTPTS,afade=in:d=0.45,afade=out:st=3.81:d=0.023,adelay='+delay(-shots[0][0])+'[entry]',
    '[battle]atrim=start_sample=241600:end_sample=571200,asetpts=PTS-STARTPTS,afade=in:d=0.018,afade=out:st=6.64:d=0.22,adelay='+delay(shots[0][1])+'[game]',
    (artwork?'[blade]':'')+'[falls][entry][game]amix=inputs='+(artwork?4:3)+':duration=longest:normalize=0[mix]'
  ].filter(Boolean).join(';')
  const file=work+'/'+name+'.mp4'
  run('-framerate','60','-i',src,'-f','s16le','-ar','48000','-ac','2','-i',master+'/sound.pcm',
    '-i','captures/sound/weather.m4a',...(artwork?['-i','captures/sound/blade.m4a']:[]),
    '-filter_complex',score,'-map','0:v','-map','[mix]',
    '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1',
    '-c:v','libx264','-crf','17','-preset','fast','-threads','6','-maxrate','32M','-bufsize','48M',
    '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-g','60',
    '-c:a','aac','-ar','48000','-b:a','192k','-movflags','+faststart','-t',String((lead+play.length)/60),file)
  renameSync(file,out+'/REVERB-'+name+'.mp4')
}

// The artwork and archive each need just one GIF frame per image. Store
// their holds as exact centisecond delays and reserve the frame budget for play.
function gif({name,cards,lead},target,fps,width,colours,limit){
  const frames=Array.from({length:8*fps},(_,i)=>play[Math.round(i*60/fps)])
  const src=sequence(name+target,[...cards.map(b=>b.dst),...frames])
  const hold=cards.reduceRight((rest,b,i)=>'if(eq(N,'+i+'),'+Math.round(b.time*100/60)+','+rest+')',
    (lead*100/60)+'+round((N-'+cards.length+')*100/'+fps+')')
  const file=work+'/'+name+target+'.gif'
  for(;;){
    const filters=[
      'scale='+width+':-2:flags=lanczos,setsar=1,split[a][b]',
      '[a]palettegen=stats_mode=single:max_colors='+colours+':reserve_transparent=0[p]',
      "[b][p]paletteuse=new=1:dither=bayer:bayer_scale=4,settb=1/100,setpts='"+hold+"'"
    ].join(';')
    run('-framerate','100','-i',src,'-filter_complex',filters,
      '-vsync','0','-gifflags','0','-loop','0','-final_delay',String(Math.round(100/fps)),file)
    const size=statSync(file).size
    console.log(name,target,width,fps,size,'bytes')
    if(size<=limit)break
    width=Math.min(width-16,Math.floor(width*Math.sqrt(limit/size)*.993/16)*16)
    assert(width>=224,'Check GIF size target')
  }
  renameSync(file,out+'/REVERB-'+name+(target==='mobile'?'-mobile':'')+'.gif')
}
const cuts=[
  {name:'evolution-20s',...extended,artwork:true},
  {name:'evolution',cards:board,lead:time,artwork:true},
  {name:'builds',...history,artwork:false}
]
for(const cut of process.argv.includes('--extended')?cuts.slice(0,1):cuts){
  gif(cut,'web',15,512,128,14900000)
  gif(cut,'mobile',12,320,96,4960000)
  if(!test)mp4(cut)
}
