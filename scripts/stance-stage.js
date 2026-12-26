import * as T from 'three'
import {createReed} from 'actors/reed.js'
import {batchRig} from 'actors/rig-batch.js'
import {litCopy,renderer,views} from './model-stage.js'

// Hold the studio camera scale, lights and wind constant. Both rows use
// one rig. Let it take the weight after raising its guard before sampling.
window.stanceStudy=format=>{
  const width=806,height=802,bar=70
  const sheet=document.createElement('canvas')
  sheet.width=width*3
  sheet.height=(height+bar)*2
  const ctx=sheet.getContext('2d',{alpha:false})
  const stage=litCopy(views['reed-front'][0])
  const reed=createReed()
  stage.add(reed.root)
  batchRig(stage,reed,(_p,full)=>[full,full])
  renderer.setSize(width,height)
  const h=2.33,w=h*width/height
  const camera=new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,.1,40)
  camera.userData.detail=3
  let tick=0
  for(const [row,action] of ['idle','guard'].entries()){
    const y=row*(height+bar)
    for(let i=0;i<=(row?27:93);i++,tick++){
      reed.update(tick?1/60:0,{action,time:tick/60,t:i/60,combat:1,inDuel:true,
        threat:row?'slam':'',windX:-1.13,windZ:-.39})
    }
    ctx.fillStyle='#181e1b'
    ctx.fillRect(0,y,sheet.width,bar)
    for(const [j,degrees] of [180,-90,0].entries()){
      const a=T.MathUtils.degToRad(degrees)
      const aim=new T.Vector3(-.13,1.036,.14)
      camera.position.set(8*Math.sin(a),.213,8*Math.cos(a)).add(aim)
      camera.lookAt(aim)
      renderer.render(stage,camera)
      ctx.drawImage(renderer.domElement,j*width,y+bar)
      ctx.fillStyle='#dadbd3'
      ctx.font='500 23px "Helvetica Neue",Arial,sans-serif'
      ctx.textAlign='right'
      ctx.fillText(['REAR','PROFILE','FRONT'][j],(j+1)*width-34,y+44)
    }
    ctx.fillStyle=row?'#f7c885':'#fff3da'
    ctx.font='600 26px "Helvetica Neue",Arial,sans-serif'
    ctx.textAlign='left'
    ctx.fillText(row?'02    /    HELD GUARD':'01    /    READY',36,y+44)
  }
  return sheet.toDataURL('image/'+format,.96)
}
