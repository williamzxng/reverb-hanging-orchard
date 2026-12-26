import test from 'node:test'
import assert from 'node:assert/strict'
import {Color,Line3,Triangle,Vector3} from 'three'
import {buildLostCity} from '../src/lost-city.js'
import {buildTransfer} from '../src/skyline.js'

const v=coords=>new Vector3(...coords)
const color=(hex,gain=1)=>new Color(hex).multiplyScalar(gain)

test('roof gardens stay on the masonry when minor ledges disappear at low detail',()=>{
  const stats={towers:0,spires:0,brokenLines:0,coolingDrums:0}
  const q=new Vector3(),roots=[]
  for(let sector=0;sector<8;sector++){
    const faces=[],garden=[]
    const solid={
      mark:()=>faces.length,
      trim:start=>{faces.length=start},
      face(a,b,c,d){
        faces.push(new Triangle(v(a),v(b),v(d)),new Triangle(v(d),v(b),v(c)))
      }
    }
    buildLostCity({sector,solid,stats,color,beam(){},roof:(p,w)=>garden.push([v(p),w])})
    for(const [p,width] of garden){
      // Even the narrowest crown must overlap an intact wall or roof.
      assert.ok(faces.some(t=>t.closestPointToPoint(p,q).distanceTo(p)<width/3),
        'Detached roof growth at '+p.toArray())
      roots.push(p)
    }
  }
  assert.ok(roots.some(({x,y,z})=>x<-150&&z<-150&&y>100),'west skyline')
  assert.ok(roots.some(({x,y,z})=>z>300&&Math.abs(x)<.25*z&&y>100),'return view')
  assert.ok(roots.every(({x,z})=>z>0||Math.abs(x)>-.14*z),'opening jump silhouette')
})

test('trees above the transfer hall grow on surviving floors or tram decks',()=>{
  const roots=[],supports=[],q=new Vector3()
  buildTransfer({
    color,crown(){},ivy(){},cable(){},
    tree:(x,y,z)=>roots.push(new Vector3(x,y,z)),
    block(x,y,z,w,h,d,c,k,yaw=0){
      const top=new Vector3(x,y+h,z)
      supports.push(p=>{
        q.subVectors(p,top).applyAxisAngle(new Vector3(0,1,0),-yaw)
        return Math.abs(q.y)<.2&&Math.abs(q.x)<=w*.5&&Math.abs(q.z)<=d*.5
      })
    },
    beam(a,b,w){
      if(w<2)return
      const deck=new Line3(v(a),v(b))
      supports.push(p=>deck.closestPointToPoint(p,true,q).distanceTo(p)<.4)
    }
  })
  assert.ok(roots.some(p=>p.x>0)&&roots.some(p=>p.x<0))
  for(const p of roots)assert.ok(supports.some(carries=>carries(p)),'Suspended trunk at '+p.toArray())
})
