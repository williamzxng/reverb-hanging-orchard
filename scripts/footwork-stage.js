// One input stream drives both rigs under identical lights and cameras.
// Hold the lens still as the character changes direction.
import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {createReed as before} from 'baseline/reed.js'
import {createReed as after} from 'actors/reed.js'
import {Duel,STEP} from 'actors/duel.js'
import {playRecording} from 'actors/replay.js'

let sim,run,tick
const actors=[before(),after()]
function advance(n){
  const approach=n<240
  if(n===0||n===240){
    sim=new Duel()
    run=playRecording(sim)
    tick=0
    // Both rigs discard pose history automatically when time rewinds.
  }
  // Twelve frames of preroll settle the feet before the guard is raised.
  const until=approach?n:n-228
  while(tick<=until){
    let dt=0
    const input={
      guard:tick>=22,
      forward:tick<40?0:tick<124?1:tick<238?-1:0,
      side:tick>=238?1:0
    }
    if(!approach&&tick===22)sim.input('parry')
    for(let k=0;k<2;k++)dt+=sim.step(STEP,approach?run():input)
    const p={...sim.p,windX:-1.18,windZ:-.34}
    for(const reed of actors){
      reed.root.position.set(p.x,p.y,p.z)
      reed.root.rotation.y=p.yaw
      reed.update(dt,p)
      reed.root.updateMatrixWorld(true)
    }
    tick++
  }
}
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=.93
const stage=new T.Scene()
stage.environment=new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(),.045).texture
stage.environmentIntensity=.54
stage.background=new T.Color(0xc7bcac)
const floor=new T.Mesh(new T.PlaneGeometry(100,100),new T.ShadowMaterial({opacity:.23}))
floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;stage.add(floor)
const sun=new T.DirectionalLight(0xfff1e3,2.28)
sun.position.set(-3,6,4)
sun.castShadow=true
sun.shadow.mapSize.setScalar(1024)
Object.assign(sun.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.2,far:15})
sun.shadow.normalBias=.0028; sun.shadow.bias=-.00012
const edge=new T.DirectionalLight(0xfff8ed,2.57)
edge.position.set(2,2,-2)
stage.add(sun,edge,new T.HemisphereLight(0xfff8f3,0xddcec8,1.39))
const follow=new T.Group()
stage.add(follow)
const up=new T.Vector3(0,1,0),aim=new T.Vector3()
const width=1280,height=764,w=604,h=342
const canvas=document.createElement('canvas')
canvas.width=width
canvas.height=height
const ctx=canvas.getContext('2d',{alpha:false})
const camera=new T.OrthographicCamera(-.5*2.155*w/h,.5*2.155*w/h,1.0775,-1.0775,.1,40)
renderer.setSize(w,h)
function label(s,x,y,accent=false,size=13,timecode=false){
  ctx.fillStyle=accent?'#f8ce84':'#f6f2ed'
  ctx.font=timecode?'14px "SFMono-Regular",ui-monospace,Menlo,monospace':
    '600 '+size+'px "Helvetica Neue",Arial,sans-serif'
  ctx.fillText(s,x,y)
}
window.armFrame=n=>{
 advance(n)
 const p=sim.p,duel=n<240
 const action=duel?(n<70?'WALK':n<117?'ACCELERATION':n<199?'RUN':'GATHER'):
   n<268?'RAISE GUARD':n<352?'GUARD FORWARD':n<466?'GUARD BACK':'GUARD SIDE'
 ctx.fillStyle='#151819';ctx.fillRect(0,0,width,height)
 label('REED    /    '+action,32,29,true,16)
 const frame=String(n).padStart(3,'0')
 label('F '+frame+'    /    60 FPS',width-190,29,false,14,true)
 const angles=duel?[180,90]:[179,-24]
 for(const [column,reed] of actors.entries()){
  follow.clear()
  follow.add(reed.root)
  follow.rotation.y=-p.yaw
  follow.position.copy(reed.root.position).multiplyScalar(-1).applyAxisAngle(up,-p.yaw)
  for(const [row,a] of angles.entries()){
    const r=a*Math.PI/180
    aim.set(duel&&row===0?-.091:0,.976,row===1?-.047:0)
    camera.position.set(12*Math.sin(r),row===0?1.2:.755,12*Math.cos(r)).add(aim)
    camera.lookAt(aim)
    renderer.render(stage,camera)
    const x=32+column*(w+8),y=46+row*(h+5)
    ctx.drawImage(renderer.domElement,x,y)
    ctx.fillStyle='rgba(33,34,33,.8)'
    ctx.fillRect(x+12,y+12,84,27)
    label(column===0?'EARLIER':'REVISED',x+26,y+30,column===1)
  }
 }
 return canvas.toDataURL('image/jpeg',.96).split(',')[1]
}
