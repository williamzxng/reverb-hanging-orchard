// Explicit allowlist. Only project drawings, game renders, original mixes
// and the web build belong on the public site.
import { copyFileSync as copy, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const out='sites/reverb/dist/',assets=out+'media/',ffmpeg=process.env.FFMPEG||'ffmpeg'
mkdirSync(assets,{recursive:true})
mkdirSync(out+'play',{recursive:true})
const parts=process.argv.slice(2)
const include=name=>!parts.length||parts.includes(name)
const encode=(...args)=>execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-y',...args],{stdio:'inherit'})
function still(src,dest,width,quality='3'){
  encode('-i',src,'-vf',`scale='min(iw,${width})':-2:flags=lanczos`,'-q:v',quality,'-frames:v','1',assets+dest+'.jpg')
}
if(include('art')){
  // Only numbered, original project paintings. No research or review pages.
  for(const file of readdirSync('Art Direction')){
    const match=file.match(/^(0[1-9]|05b|[12][0-9]|33)-[A-Za-z-]+\.png$/)
    if(match)still('Art Direction/'+file,'plate-'+match[1],1400,'4')
  }
  still('Art Direction/30-Reed-A-Pose.png','reed',1500)
  still('Art Direction/31-Sump-King-A-Pose.png','king',1500)
  still('Art Direction/32-First-Approach.png','vision',1500)
}
if(include('history')){
  for(const name of readdirSync('captures/history')){
    if(!/^[a-z0-9]+-(approach|deflection)\.png$/.test(name))continue
    still('captures/history/'+name,name.slice(0,-4),1360,'4')
  }
  still('captures/process/pre-gold-gather.png','weather',1500)
  still('captures/process/gold-gather.png','amber',1500)
}
if(include('game')){
  // Split out the assets on the web so the loading screen can paint before
  // downloading the geometry. Keep the portable offline build independent.
  const html=readFileSync('dist/index.html','utf8')
  const js=html.match(/src="(\/assets\/[\w.-]+\.js)"/)?.[1]
  const css=html.match(/href="(\/assets\/[\w.-]+\.css)"/)?.[1]
  if(!js||!css||!html.includes('id="paneltitle"'))throw new Error('Check web build layout')
  const license=['THREE-LICENSE','FOLEY-CREDITS'].map(file=>readFileSync('dist/'+file+'.txt','utf8')).join('\n')
  const module=readFileSync('dist'+js,'utf8')
  for(const file of ['paving.png','rig-lod.bin']){
    if(!module.includes('/'+file))throw new Error('Check game asset '+file)
    copy('dist/'+file,out+file)
  }
  writeFileSync(out+'play/game.js','/*!\n'+license+'\n*/\n'+module)
  copy('dist'+css,out+'play/game.css')
  const origin='https://reverb-hanging-orchard.williamzxng.chatgpt.site'
  writeFileSync(out+'index.html',html.replace(js,'/play/game.js').replace(css,'/play/game.css')
    .replace('</head>',`  <meta name="description" content="Outlast the Sump King in a rain-soaked mechanical duel. A Three.js game for keyboard, mouse and touch.">
  <link rel="canonical" href="${origin}/">
  <meta property="og:title" content="REVERB · Hanging Orchard">
  <meta property="og:description" content="Face the Sump King on a flooded railway above a ruined city. Play in your browser.">
  <meta property="og:image" content="${origin}/media/approach.jpg">
  <meta name="twitter:card" content="summary_large_image">
</head>`))
  // Preserve old replay and photo bookmarks without adding a history entry.
  writeFileSync(out+'play/index.html',`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>REVERB · Hanging Orchard</title>
  <link rel="canonical" href="${origin}/">
  <script src="/play/redirect.js"></script>
</head>
<body><a href="/">Play REVERB</a></body>
</html>
`)
  writeFileSync(out+'play/redirect.js',"location.replace('/' + location.search + location.hash)\n")
  copy('dist/FOLEY-CREDITS.txt',out+'credits.txt')
}
if(include('shots')){
  for(const name of ['approach','deflection','gather','charged','release','follow','last-parry','collapse']){
    const frame=name==='release'?'bind':name
    still('captures/'+frame+'.png',name,['approach','deflection','gather'].includes(name)?1500:1080)
  }
  for(const model of ['reed','king'])for(const angle of ['front','left','rear','right']){
    still('captures/models/'+model+'A-'+angle+'.webp',model+'-'+angle,820,'2')
  }
}
if(include('mix')){
  for(const clip of ['stagger','ending'])for(const mix of ['before','after']){
    const track=clip+'-'+mix+'.m4a'
    copy('captures/sound/'+track,assets+track)
  }
}
if(include('movie')){
  encode('-i','captures/REVERB.mp4','-vf','scale=1280:720:flags=lanczos','-c:v','libx264','-g','30','-preset','medium','-maxrate','3970k','-bufsize','5200k','-crf','19','-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart',assets+'duel.mp4')
}
