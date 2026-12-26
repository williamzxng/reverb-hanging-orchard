// Make a small, matched playback of two full-resolution replay captures.
// Source frame numbers are game timestamps at 60 Hz. The video always
// uses frame duplication, never interpolation. The two listening passes
// use the untouched, real-time mixes at equal gain and identical edits.
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,renameSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const earlier=process.argv[2],revised='captures/REVERB.mp4'
assert.ok(earlier&&existsSync(earlier),'Supply the previous 1080p60 master MP4.')
assert.notEqual(resolve(earlier),resolve(revised))
const ffmpeg=process.env.FFMPEG||'ffmpeg'
const font=process.env.REVIEW_FONT||'/System/Library/Fonts/HelveticaNeue.ttc'
const text=(value,x,y,size,color='0xf5efdf')=>{
  const face=existsSync(font)?'fontfile='+font+':':''
  return `drawtext=${face}text='${value}':fontsize=${size}:fontcolor=${color}:x=${x}:y=${y}`
}
const scenes=[
  // frame, length, crop x/y, speed divisor, label, optional mix selection
  [447,44,346,108,3,'Ready between attacks'],
  [92,137,442,136,1,'Arm swing on the run'],
  [1576,96,332,126,2,'Holding guard into the sweep'],
  [861,34,344,106,4,'Cross cut'],
  [1076,34,372,104,4,'Rising return'],
  [383,92,346,108,1,'The King catches the return',0],
  [383,92,346,108,1,'The King catches the return',1],
  [1734,235,346,108,1,'Final exchange']
]
const dir='.test-results/revision'
mkdirSync(dir,{recursive:true})
const destination='captures/models/revision.mp4'
const temp=dir+'/review.mp4'
const fps=60
const sec=frames=>(frames/fps).toFixed(6)
const gold='0xf4cc8c',white='0xfcf5e6',grey='0xc0c5c2'
let total=0
const chunks=[]
for(const [index,[start,count,x,y,factor,label,sound]] of scenes.entries()){
  const out=dir+'/'+index+'.mov',frames=count*factor
  const soundOnly=sound!==undefined
  const rate=soundOnly?'AUDIO    /    '+(sound?'REVISED':'PREVIOUS'):factor===1?'REAL TIME':'1/'+factor+'    SPEED'
  const shots=[0,1].map(i=>`[${i}:v]trim=end_frame=${count},crop=960:932:${x}:${y},setpts=${factor}*(PTS-STARTPTS),tpad=stop_mode=clone:stop_duration=0.1,fps=60,trim=end_frame=${frames}[v${i}]`)
  const captions=[
    '[v0][v1]hstack,pad=iw:1080:0:64:color=0x101412',
    'drawbox=x=958:y=64:w=4:h=932:c=0x101412:t=fill',
    text('A     /     PREVIOUS',36,21,23,sound===0?gold:white),
    text('B     /     REVISED',996,21,23,sound===0?white:gold),
    text(String(index+1).padStart(2,'0'),36,1026,25,gold),
    text(label,111,1021,31),
    text(rate,'w-text_w-36',1027,22,soundOnly?gold:grey)
  ]
  if(index===scenes.length-1)captions.push('fade=t=out:s='+(frames-30)+':n=30')
  if(soundOnly)captions.push('drawbox=x='+(960*sound)+':y=58:w=960:h=6:c='+gold+':t=fill')
  const args=['-nostdin','-loglevel','error','-y']
  for(const file of [earlier,revised])args.push('-ss',sec(start),'-i',file)
  // The retimed passages play only light wind and rain. Leave each
  // impact at its actual pitch and duration in the full-speed takes.
  if(factor>1)args.push('-ss',index===0?'0':'0.37','-i','captures/sound/weather.m4a')
  const audio=factor>1?'[2:a]volume=0.16':'['+(sound??1)+':a]anull'
  const fade=index===scenes.length-1?42:9
  const mix=audio+',aresample=48000,atrim=end_sample='+(800*frames)+',asetpts=PTS-STARTPTS,afade=t=in:d=0.055,afade=t=out:st='+sec(frames-fade)+':d='+sec(fade)+'[a]'
  const graph=[...shots,captions.join(',')+'[v]',mix].join(';')
  execFileSync(ffmpeg,[...args,'-filter_complex',graph,'-map','[v]','-map','[a]',
    '-c:v','libx264','-pix_fmt','yuv420p','-preset','fast','-crf','19','-maxrate','18M','-bufsize','30M','-threads','5',
    '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-g','60','-video_track_timescale','60000',
    '-c:a','pcm_s16le','-ar','48000','-ac','2',out],{stdio:'inherit'})
  chunks.push("file 'file:"+resolve(out).replaceAll("'","'\\''")+"'")
  // Track durations in MOV are rounded up to milliseconds. Tell the
  // demuxer the exact run of each take so cuts stay on 60 Hz boundaries.
  chunks.push('duration '+sec(frames))
  console.log(total,label,rate,frames)
  total+=frames
}
execFileSync(ffmpeg,['-loglevel','error','-y','-protocol_whitelist','file,pipe','-f','concat','-safe','0','-i','pipe:0',
  '-c:v','copy','-c:a','aac','-b:a','192k','-video_track_timescale','60000','-movflags','+faststart',temp],
  {input:chunks.join('\n')+'\n',stdio:['pipe','inherit','inherit']})
execFileSync(ffmpeg,['-nostdin','-loglevel','error','-y','-ss','1.50','-i',temp,'-frames:v','1',
  '-vf','scale=1440:-2','-q:v','2','captures/models/revision-poster.jpg'])
renameSync(temp,destination)
console.log(destination,total,'frames',sec(total),'seconds')
