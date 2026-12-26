import { Vector3, MathUtils } from 'three'
import { KING_SCALE, moves, rightLead, strikeETA } from './duel.js'
import { groundHeight } from './grade.js'
import { edgeAt, fitStrike, contactFraction } from './edge-contact.js'
import { lensCue } from './optics.js'

// Visual constraints are downstream of the fixed-step hit test. A late guard
// cannot change which attacks connected or turn a miss into a deflection.
export { contactFraction }
export const catchFraction=.39
export function stageFighters(reed,king){
  reed.strike?.restore()
  const strike=reed.strike=fitStrike(reed,king)
  const mark=new Vector3(),end=new Vector3()
  king.root.scale.setScalar(KING_SCALE)
  const pelvis=king.root.getObjectByName('Pelvis')
  const focus=new Vector3()
  const feet=[
    reed.root.getObjectByName('Reed • L foot'),reed.root.getObjectByName('Reed • R foot'),
    king.root.getObjectByName('Left ankle'),king.root.getObjectByName('Right ankle')
  ]
  const lifted=[false,false,false,false]
  let previous=null
  const intercept={point:new Vector3(),side:1,weight:0}
  let caught=null,turned=null
  function place(model,s){
    s.groundHeight=groundHeight
    model.root.position.set(s.x,s.y+groundHeight(s.x,s.z),s.z)
    model.root.rotation.y=s.yaw
  }
  return function pose(duel,dt,reduced=false){
    const {p,b,clash,time}=duel,move=moves[b.action]
    const lead=move&&!b.hit?move.contact*b.duration-b.t:Infinity
    const age=clash?time-clash.time:Infinity
    // A stagger can replace the incoming hammer in the very tick Reed
    // hits it. Finish his overhead on the line he committed to, then let
    // the next move respond to the new, lower target.
    const keepHammer=p.action==='attack'&&p.phase===2&&p.hit&&
      p.threat==='hammer'&&b.action==='stagger'
    const threat=keepHammer?'hammer':clash?.name||b.action
    strike.restore()
    place(reed,p)
    place(king,b)
    b.wakeTime=duel.wakeTime
    // The King folds over his feet, but the visor needs room for Reed's
    // advancing head even when a counter lands during the recovery.
    b.rivalRange=duel.distance/KING_SCALE
    // During the airborne and rolling portions of an evasion, Reed
    // cannot raise his guard. Ease that extra clearance away at both ends.
    b.rivalDodge=p.action==='roll'?Math.min(p.t,.47-p.t):
      p.airTime>=0?Math.min(p.airTime,.66-p.airTime):0
    b.lensCue=lensCue(b,reduced)
    king.eye.userData.cue=b.lensCue
    b.lookYaw=Math.atan2(p.x-b.x,p.z-b.z)-b.yaw
    b.lookPitch=Math.atan2(1.1+reed.root.position.y-2.1-king.root.position.y,duel.distance)
    p.inDuel=duel.engaged
    // The cross-body reach is specific to a close target. Open-air
    // attacks return to the centred practice arc at the edge of range.
    p.strikeTarget=1-MathUtils.smoothstep(duel.distance,2.84,4.12)
    p.strikeFlank=Math.max(0,Math.sin(b.lookYaw))
    // Ease into the lower opening as the King buckles. A winning cut
    // follows through on this same line during the start of the salute.
    if(p.action!=='win'){
      p.staggerReach=b.action==='stagger'?
        MathUtils.smoothstep(b.t,0,.124)*(1-MathUtils.smoothstep(b.t,b.duration-.17,b.duration)):0
      p.strikeDistance=duel.distance
      // The root is in the air gap between the legs. Follow the loaded
      // hip from the previous pose in Reed's frame, and freeze that line
      // through hit stop and follow-through. A catch keeps its own line.
      if(dt>0&&(!p.hit||b.hitAge===0)&&(p.tradedMove||p.action==='attack'||p.action==='release')){
        reed.root.worldToLocal(pelvis.getWorldPosition(focus))
        p.strikeLift=focus.y
        p.strikeDepth=focus.z
        p.bind=b.action==='catch'&&b.t<.34?MathUtils.smoothstep(b.t-(b.catchStart||0),0,.054):0
        // Predict which shoulder will be exposed on the 43% contact beat.
        const beat=(b.t+(p.tradedMove?0:strikeETA(p)))/b.duration
        if(!keepHammer)p.overheadBeat=b.action==='slam'||b.action==='hammer'?beat:0
        p.leapBeat=b.action==='leap'?beat:0
        p.sweepBeat=b.action==='sweep'?beat:0
        p.strikeDrop=(reed.root.position.y-p.y)-(king.root.position.y-b.y)
      }
      p.strikeLeft=Math.max(0,-Math.sin(b.lookYaw))
      p.strikeFront=MathUtils.smoothstep(Math.cos(b.lookYaw),.41,.74)
    }
    p.riposteTime=Math.max(0,duel.perfectUntil-time)
    p.clashAge=age
    p.threat=threat
    // Let a held guard follow the incoming sweep, then recoil out of
    // the bind. The boss can still be in that clip long after contact.
    p.guardLead=clash?-age:lead
    p.catching=age<.022
    if(p.action==='win' && p.finalMove){
      // A last deflection can win outright. Let Reed brace through the
      // spark and the recoil before transitioning into the salute.
      const move=p.finalMove,hold=move.action==='parry'?.188:.125
      if(p.t<hold)reed.update(dt,{...p,...move,t:move.t+p.t})
      else reed.update(dt,{...p,t:p.t-hold})
    }else reed.update(dt,p.tradedMove?{...p,...p.tradedMove}:p)
    const tracking=previous===p&&b.intercept===intercept&&intercept.weight>0
    b.intercept=null
    // Ramp into the moving guard. Hold the actual world contact across
    // hitstop, even when the impact switches the King into stagger.
    const parrying=b.action==='catch'
    const start=b.catchStart||0
    // Compress only the approach into the time left after a late button
    // release. The wrist must begin from the current pose even on a late read.
    const catchTime=parrying&&b.t<.2?.2*(b.t-start)/(.2-start):b.t
    if(parrying&&!duel.rebuff&&(p.hit||p.action!=='attack'&&p.action!=='release')){
      // A roll or jump can still cancel the opening draw. Never drag a
      // telescoping arm after an opponent that is no longer in the bind.
      intercept.weight=Math.max(0,intercept.weight-dt*16)
      if(intercept.weight>0)b.intercept=intercept
    }else if(parrying){
      const since=duel.rebuff?time-duel.rebuff.time:catchTime-.2
      if(!duel.rebuff||turned!==duel.rebuff){
        edgeAt(reed,catchFraction,mark)
      }
      intercept.side=-1
      const dest=king.root.worldToLocal(intercept.point.copy(mark))
      // Catch the return at full extension. Chasing its moving tip sends
      // the palm out and back through the shoulder just before contact.
      if(since<0&&p.action==='attack'&&p.phase===1){
        const seat=MathUtils.smoothstep(b.t,.143,.198)
        const reach=1.27+catchFraction
        dest.z=MathUtils.lerp(b.rivalRange-reach/KING_SCALE,dest.z,seat)
      }
      const lift=MathUtils.smoothstep(since,.008,.21)
      dest.x+=lift*.6;dest.y+=lift*.43;dest.z-=lift*.29
      intercept.weight=MathUtils.smoothstep(since,-.19,-.007)*(1-MathUtils.smoothstep(since,.03,.29))
      b.intercept=intercept
    }else if(clash || lead<.145 && duel.canBlock(lead) && duel.inReach(move,.15)){
      if(!clash||clash!==caught){
        edgeAt(reed,contactFraction,mark)
      }
      const high=threat==='leap'||threat==='slam'||threat==='hammer'
      intercept.side=rightLead(threat)?-1:1
      // Keep the contact in world space for hit stop. The arm solver works
      // in rig metres, including during a turn or a change in boss scale.
      const dest=king.root.worldToLocal(intercept.point.copy(mark))
      if(clash){
        const broken=b.action==='stagger'||b.action==='dead'
        const bounce=MathUtils.smoothstep(age,.012,high?.175:.121)
        // The single raised hand recoils outside Reed's helmet as he
        // winds into the return. Keep the two-handed slam lifting up.
        const hammer=threat==='hammer'
        dest.x+=intercept.side*bounce*(hammer?1.13:high?.91:.59)
        dest.y+=bounce*(hammer?.49:high?.59:.29)
        // A short bind has no room behind the wrist. Recoil outward
        // to clear the bearing before the elbow folds back underneath.
        dest.z-=MathUtils.lerp(-.28,.42,MathUtils.smoothstep(dest.z,1.26,1.92))*bounce
        // Separate after the catch, then let the original arm path take over.
        intercept.weight=1-MathUtils.smoothstep(age,.028,broken?.203:high?.46:.26)
      }else{
        const raised=p.action==='guard'?1:MathUtils.smoothstep(p.t,0,.076)
        intercept.weight=(1-MathUtils.smoothstep(lead,0,.145))*raised
      }
      b.intercept=intercept
    }
    // A broken guard can drop the target in a single tick. Release the
    // previous constraint along a cosine from its current weight, without
    // tracking the player any farther or changing whether the hit landed.
    if(!b.intercept&&tracking&&move&&intercept.side===(rightLead(threat)?-1:1)){
      const decay=Math.acos(2*intercept.weight-1)+dt*20
      if(decay<Math.PI){
        intercept.weight=(1+Math.cos(decay))*.5
        b.intercept=intercept
      }
    }
    caught=clash
    turned=duel.rebuff
    if(!b.intercept)intercept.weight=0
    // Running the constraint again at zero time steers the wrist during hit stop.
    if(dt>0||!duel.hitstop||previous!==p)king.update(dt,parrying?{...b,t:catchTime,catchAge:b.t-start}:b)
    strike.apply(duel)
    // Sound and spray belong to the same foot. In-flight phases and heavy
    // two-foot landings already have dedicated cues from the simulation.
    for(let i=0;i<feet.length;i++){
      const heavy=i>=2
      const actor=heavy?b:p
      feet[i].getWorldPosition(end)
      const clearance=(end.y-groundHeight(end.x,end.z))/(heavy?KING_SCALE:1)-(heavy?.177:.092)
      const active=duel.state==='play' && (heavy?
        actor.action==='idle'||actor.action==='backhand'||actor.action==='sweep'||actor.action==='hammer':
        actor.airTime<0&&(actor.action==='idle'||actor.action==='guard'||actor.action==='attack'||actor.action==='release'))
      if(!active||previous!==p)lifted[i]=false
      if(!active)continue
      if(clearance>.089)lifted[i]=true
      if(lifted[i]&&clearance<.028){
        duel.emit(heavy?'tread':'step',i%2)
        lifted[i]=false
      }
    }
    previous=p
  }
}
