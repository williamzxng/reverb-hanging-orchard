import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

// Freeze the actual runtime rigs in identical orthographic lighting. This is
// a model review, so use full-detail indices and disable camera post effects.
const [folder='.test-results/models',base='.']=process.argv.slice(2).filter(arg=>arg!=='--webp')
const src=resolve(base,'src')
const format=process.argv.includes('--webp')?'webp':'png'
const sample=await build({
  entryPoints:['scripts/stance-stage.js'],write:false,bundle:true,minify:true,
  alias:{actors:src}
})
const browser=await chromium.launch({
  executablePath: process.env.CHROME_PATH || (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':undefined),
  headless:true,args:['--enable-gpu']
})
try{
  const page=await browser.newPage()
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(-1200))})
  await page.context().setOffline(true)
  await page.addScriptTag({content:sample.outputFiles[0].text})
  await mkdir(folder,{recursive:true})
  for(const name of await page.evaluate(()=>Object.keys(window.views))){
    const data=await page.evaluate(([name,format])=>window.renderModel(name,format),[name,format])
    await writeFile(folder+'/'+name+'.'+format,Buffer.from(data.split(',')[1],'base64'))
  }
  const study=await page.evaluate(format=>window.stanceStudy(format),format)
  await writeFile(folder+'/reed-arm-study.'+format,Buffer.from(study.split(',')[1],'base64'))
  console.log('Model plates saved to '+folder)
}finally{await browser.close()}
