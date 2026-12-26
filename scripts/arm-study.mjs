import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdir,writeFile,rename} from 'node:fs/promises'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'

// Supply a snapshot of the previous source tree for the two-column reel.
const previous=process.argv[2],footwork=!!previous
const work=resolve(footwork?'.test-results/footwork-film':'.test-results/arm-film')
const slug=footwork?'footwork':'reed-motion',frames=footwork?534:540
const movie=work+'/'+slug+'.mp4',ffmpeg=process.env.FFMPEG||'ffmpeg'
await mkdir(work,{recursive:true})
execFileSync(ffmpeg,['-version'])
const bundle=await build({
  entryPoints:[footwork?'scripts/footwork-stage.js':'scripts/arm-stage.js'],write:false,bundle:true,minify:true,
  alias:{actors:resolve('src'),...(footwork?{baseline:resolve(previous,'src')}:{})}
})
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']})
try{
  const page=await browser.newPage({offline:true})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  for(let frame=0;frame<frames;frame++){
    const data=await page.evaluate(frame=>window.armFrame(frame),frame)
    await writeFile(work+'/'+frame+'.jpg',Buffer.from(data,'base64'))
  }
}finally{
  await browser.close()
}
execFileSync(ffmpeg,['-nostdin','-v','error','-y','-framerate','60','-i',work+'/%d.jpg',
  '-vf','scale=out_color_matrix=bt709:out_range=tv','-c:v','libx264','-threads','5',
  '-preset','medium','-crf','16','-pix_fmt','yuv420p','-colorspace','bt709',
  '-color_primaries','bt709','-color_trc','bt709','-g','30','-movflags','+faststart',movie])
await mkdir('captures/models',{recursive:true})
execFileSync(ffmpeg,['-nostdin','-v','error','-y','-i',work+(footwork?'/153.jpg':'/0.jpg'),'-vf','scale=1440:-2',
  '-q:v','2','captures/models/'+(footwork?'footwork':'motion')+'-poster.jpg'])
await rename(movie,'captures/models/'+slug+'.mp4')
console.log('Saved',slug,frames,'frames at 60 Hz.')
