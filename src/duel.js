import { groundHeight } from './grade.js'
import { rootEdge } from './orchard-sites.js'

// Distances in metres. The simulation is independent of the render frame rate.
export const STEP=1/120;
export const KING_SCALE=1.31;
export const WAKE_DURATION=2.6;
// A tap begins on press. The initial lift also feeds the held draw.
export const CHARGE_SECONDS=.52;
export const releaseDuration=power=>.46+.08*power;
// Only compress the draw. At full charge the edge arrives ten ticks
// after release. The trailing wrist, step and settling cloth keep their
// original recovery time. Sound and the King's catch use elapsed seconds.
export const releaseImpact=power=>(16-6*power)*STEP;
export const strikeETA=p=>p.action==='release'&&p.drawTime!==undefined
  ? releaseImpact(p.charge)-p.drawTime : .43*p.duration-p.t;
export const GLINT_LEAD=.305, SWING_LEAD=.225;
export const HOLD_SECONDS=.132;
export const CUT_SECONDS=[.455,.40,.585];
export const AIR_SECONDS=.515, FALL_SECONDS=1.69, VAULT_HEIGHT=2.29;
export const REPAIR_SECONDS=.67, CELL_LOCK=.26;
export const END_TIME={won:4.95,lost:2.48};
export const rightLead=name=>name==='sweep'||name==='hammer'
// Cues live at the weight transfers of the two closing performances.
// Fire on simulation ticks even when a render spans several of them.
const VICTORY=[[.67,'plant'],[.91,'lastPalm'],[1.16,'flick'],[1.43,'buckle'],[2.08,'collapse'],
  [2.64,'shutdown'],[2.80,'sheathe']]
const FALL=[[.312,'knee'],[.421,'lastGrip'],[.742,'fall']].map(([t,name])=>[t*FALL_SECONDS,name])
// The recovery is a reposition, with no attack hitbox or invulnerability.
// Both the ankle solver and the root motion use these takeoff/landing cues.
export const rebound={duration:.65,takeoff:.19,land:.754}
// The low and high swings cross the centre line 2.05 rig metres from
// the hips. Allow for the knuckles and Reed's body at the outer edge.
const reach=2.05*KING_SCALE;
const CUT_RANGE=2.73;
const spacing={
  body:.45+KING_SCALE,
  stride:reach-.32,
  blade:2.00,
  landing:reach+.04,
  kingMargin:.95*KING_SCALE
};
export const moves={
  sweep:    {duration:1.34, contact:.55, range:reach+.72, arc:.12, damage:19},
  backhand: {duration:1.02, contact:.48, range:reach+.72, arc:.18, damage:17},
  hammer:   {duration:1.63, contact:.60, range:reach+.81, arc:.43, damage:26},
  slam:     {duration:2.04, contact:.62, range:reach+1.28,arc:.68, damage:30},
  leap:     {duration:2.10, contact:.62, range:reach+1.15,arc:.47, damage:32}
};
const patterns=[
  ['sweep','backhand','slam'],['hammer','backhand'],['hammer','sweep'],['leap','sweep'],
  ['sweep','backhand','hammer'],['leap','backhand','hammer'],['slam','sweep'],['backhand','hammer','backhand']
];
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const turn=(a,b,n)=>a+clamp(Math.atan2(Math.sin(b-a),Math.cos(b-a)),-n,n);
const drive=(t,rise,brake,end)=>smooth(t/rise)*(1-smooth((t-brake)/(end-brake)));
const actor=(x,z,yaw)=>({x,z,y:0,yaw,hp:100,action:'idle',time:0,t:0,duration:1,phase:0,flash:0,
  speed:0,forward:1,side:0,vx:0,vz:0,kx:0,kz:0,hit:false});
function animate(a,action,duration=1){
  a.action=action;a.t=0;a.duration=duration;a.hit=false;
}
function bound(a,margin){
  a.z=clamp(a.z,-15.7+margin,14.7-margin);
  const w=7.72-margin-2.75*smooth((a.z-5)/8);
  // Keep the fighters on the track side of the large exposed roots.
  const roots=rootEdge(a.z)-margin;
  a.x=clamp(a.x,-w,Math.min(w,roots));
}
function separate(p,b){
  bound(b,spacing.kingMargin);
  // A roll can pass beneath the apex. Restore the footprint continuously
  // during descent, so a late reversal never ejects Reed in a single tick.
  const body=b.action==='leap'?spacing.body*(1-smooth((b.y-.2)/(VAULT_HEIGHT-.2))):spacing.body;
  const dx=p.x-b.x,dz=p.z-b.z,d=Math.hypot(dx,dz);
  if(d>=body)return;
  const x=d>.00001?dx/d:Math.sin(b.yaw),z=d>.00001?dz/d:Math.cos(b.yaw);
  // Reed normally yields most of the ground. At a rail the blocked
  // portion must go to the other body, or a landing can push them together.
  const shift=(body-d)*.88;
  p.x+=x*shift;p.z+=z*shift;
  bound(p,.12);
  const push=body-((p.x-b.x)*x+(p.z-b.z)*z);
  b.x-=x*push;b.z-=z*push;
  bound(b,spacing.kingMargin);
  const remainder=body-((p.x-b.x)*x+(p.z-b.z)*z);
  if(remainder>0){
    p.x+=x*remainder;p.z+=z*remainder;
    bound(p,.12)
  }
}
function knock(a,yaw,speed){a.kx=Math.sin(yaw)*speed;a.kz=Math.cos(yaw)*speed}
function dodgeAngle(aim,f,s,distance,sideIfStraight){
  if(Math.hypot(f,s)<.01)return aim+Math.PI;
  const direction=Math.atan2(s,f);
  // A forward dodge glances past a shoulder instead of running motionless
  // against the King's feet. Keep deliberate side and retreat rolls intact.
  if(f>0 && distance<4.4){
    const tangent=Math.asin(Math.min(1,(spacing.body+.13)/distance));
    if(Math.abs(direction)<tangent)return aim-Math.sign(s||sideIfStraight)*tangent;
  }
  return aim-direction;
}
function walk(a,x,z,speed,dt,steering=24){
  const k=1-Math.exp(-steering*dt);
  a.vx+=(x*speed-a.vx)*k;a.vz+=(z*speed-a.vz)*k;
  a.x+=a.vx*dt;a.z+=a.vz*dt;a.speed=Math.hypot(a.vx,a.vz);
  const sy=Math.sin(a.yaw),cy=Math.cos(a.yaw);
  const inv=1/Math.max(.01,a.speed);
  a.forward=(a.vz*cy+a.vx*sy)*inv;a.side=(a.vz*sy-a.vx*cy)*inv;
}
function tickActor(a,dt) {
  if(a.action==='release'&&a.drawTime!==undefined){
    const hit=releaseImpact(a.charge),before=a.t
    a.drawTime+=dt
    // Unit slope at either end. Freeze the contact pose on the exact
    // crossing even when a fractional charge puts it between two ticks.
    a.t=a.drawTime+(.43*a.duration-hit)*smooth(a.drawTime/hit)
    if(a.drawTime+1e-9>=hit&&before<a.duration*.43)a.t=.43*a.duration
    a.travelDt=a.t-before
  }else a.t+=dt
  a.time+=dt;a.flash=Math.max(0,a.flash-7*dt);
  a.x+=a.kx*dt;a.z+=a.kz*dt;
  a.kx*=Math.exp(-10*dt);a.kz*=Math.exp(-10*dt)
}
export class Duel {
  constructor(emit=()=>{}){this.emit=emit;this.reset()}
  reset(){
    this.p=actor(0,12,Math.PI);this.b=actor(1.45,-10.6,0);
    this.wakeTime=-1;this.approach=0;this.p.charge=0;this.p.combat=0;
    this.kingParries=0;this.rebuff=null;this.exitPath=null;this.readThisTurn=false
    this.b.hitAge=Infinity;this.b.hitPower=0;this.b.hitSide=1;
    this.jumpAt=-1;this.p.airTime=-1;this.clash=null;
    this.withdraw=false;this.locked=false;
    this.time=0;this.hitstop=0;this.state='ready';this.engaged=false;this.elapsed=0;
    this.pressure=0;this.breaks=0;this.parries=0;this.chain=0;
    this.lastAttack=-Infinity;this.guardAt=-1;this.clearQueue();
    this.seq=[];this.pattern=0;this.patience=.3;this.repairs=3;
    this.holdingGuard=false;this.guardHeat=0;this.lastGuard=-1;this.perfectUntil=0;this.phase=0;this.lastHit=-5;
    this.distance=Math.hypot(this.p.x-this.b.x,this.p.z-this.b.z);
    this.b.yaw=Math.atan2(this.p.x-this.b.x,this.p.z-this.b.z);
    this.overTime=0;this.whoosh=false;this.invincible=0;
  }
  clearQueue(){
    this.rollAt=this.parryAt=this.jumpAt=this.repairAt=-1
    this.cancelHold()
  }
  cancelHold(){
    this.attackAt=-1
    this.held=false
    this.canCharge=false
    if(this.p.action==='charge'){
      animate(this.p,'idle')
      this.p.charge=0
      this.emit('cancelCharge')
    }
  }
  input(key){
    if(key==='release'){
      if(!this.held)return
      this.held=this.canCharge=false
      return
    }
    if(key==='press'&&this.held)return
    if(this.state==='ready')this.state='play'
    if(this.state!=='play')return;
    if(key==='press'||key==='attack'){
      this.held=key==='press'
      this.attackAt=this.time+.235
    }
    // When a player changes their mind during hit stop, only the latest
    // defensive input should execute when control returns.
    const afterClash=this.p.action==='recoil'?.238-this.p.t:0
    if(key==='roll'){this.rollAt=this.time+Math.max(afterClash,.16);this.jumpAt=this.parryAt=-1}
    if(key==='jump'){this.jumpAt=this.time+Math.max(afterClash,.17);this.rollAt=this.parryAt=-1}
    if(key==='parry'){this.parryAt=this.time+Math.max(afterClash,.12);this.rollAt=this.jumpAt=-1}
    if(key==='repair')this.repairAt=this.time+.12;
  }
  finish(won){
    this.state=won?'won':'lost';this.overTime=0;
    // Complete the action that broke the hull, even if the state changes
    // between two render frames. The simulation still ends on this tick.
    if(won){
      const {action,t,duration}=this.p
      this.p.finalMove={action,t,duration}
      // The upper casing comes down 2.5 metres in front of the King.
      // Budget space for that fall before the first palm anchors. If a
      // wall clips one end of the path, let the free end take the slack.
      const {p,b}=this,d=Math.max(.01,Math.hypot(p.x-b.x,p.z-b.z))
      const x=(p.x-b.x)/d,z=(p.z-b.z)/d
      const gap=Math.max(0,3.79-d)
      const endP={x:p.x,z:p.z},endB={x:b.x,z:b.z}
      const slide=(pos,n,margin)=>{
        pos.x+=x*n;pos.z+=z*n
        bound(pos,margin)
      }
      const extra=()=>Math.max(0,3.79-(endP.x-endB.x)*x-(endP.z-endB.z)*z)
      slide(endP,Math.min(gap*.34,.41),.12)
      slide(endB,-extra(),spacing.kingMargin)
      slide(endP,extra(),.12)
      this.exitPath={air:b.y,px:endP.x-p.x,pz:endP.z-p.z,bx:endB.x-b.x,bz:endB.z-b.z}
      p.kx=p.kz=b.kx=b.kz=0
    }
    // Carry the last impulse into the fall. Stop the locomotion motors.
    this.clearQueue()
    animate(this.p,won?'win':'dead',won?3.35:FALL_SECONDS);
    animate(this.b,won?'dead':'victory',won?3.25:3.40);
    this.p.speed=this.b.speed=0
    if(!won)this.b.y=0
    for(const a of [this.b,this.p])a.vx=a.vz=0
    this.emit(this.state)
  }
  bossMove(name) {
    const b=this.b;
    b.hunt=!!b.phase; this.warned=false
    animate(b,name,moves[name].duration*(b.hunt?.93:1));
    this.whoosh=false;
    this.locked=false;
    this.readThisTurn=false
    this.emit('windup',name)
  }
  readAttack(){
    const {p,b}=this
    const freeHand=b.action==='idle'||(moves[b.action]&&b.hit&&b.duration-b.t<.248)
    if(!this.engaged||this.withdraw||this.readThisTurn||this.seq.length||!freeHand||p.hit||p.counter||
       (p.action!=='attack'&&p.action!=='release')||p.y>.01||
       (p.action==='release'&&p.charge>=.995))return
    // While the button is down the opening draw can still turn into a
    // charge. Committing to the first pose lets a feint loop the catch.
    if(p.action==='attack'&&this.canCharge&&this.held)return
    const eta=strikeETA(p)
    // Only turn a blade caught in front. A change of side, a successful
    // air cut or an opening during a committed attack goes unanswered.
    const front=Math.cos(b.yaw-Math.atan2(p.x-b.x,p.z-b.z))
    if(eta<.062||eta>.20||front<.58||this.distance>3.35)return
    // Once the King has answered a feint he presses the next exchange.
    this.readThisTurn=true
    animate(b,'catch',.78)
    b.catchStart=b.t=.2-eta
    this.emit('brace')
  }
  rebuffCut(){
    const {p,b}=this
    this.kingParries++
    this.rebuff={time:this.time}
    this.emit('repel')
    this.hitstop=.113
    b.hit=true
    p.recoilMove=p.action;p.recoilDuration=p.duration;p.recoilTime=p.t
    animate(p,'recoil',.445)
    this.cancelHold()
    this.chain=0
    this.guardHeat=Math.min(95,this.guardHeat+12)
    this.guardAt=this.time
    knock(p,p.yaw,-3.6)
    this.seq=this.kingParries%2?['backhand','hammer']:['sweep','backhand']
    this.pressure=Math.min(99,this.pressure+5)
  }
  stagger(){
    const b=this.b;
    this.pressure=0;this.breaks++;this.seq=[];b.y=0;
    // Lock the weight-bearing side on entry. A cut that crosses half
    // health during a stagger must not change the pose halfway through.
    b.braceSide=b.phase?(b.action==='sweep'?-1:1):0;
    animate(b,'stagger',2.24);
    knock(b,b.yaw,-1.9);
    this.emit('break')
  }
  deal(amount,stress) {
    const b=this.b;
    b.hp=Math.max(0,b.hp-amount*.565);b.flash=.45;this.lastHit=this.time;
    if(b.hp<=0){this.finish(true);return}
    if(b.action!=='stagger'){
      this.pressure=Math.min(100,this.pressure+stress);
      if(this.pressure>=100 && b.y<.22)this.stagger()
    }
    if(b.hp<=50 && !b.phase){
      b.phase=1;this.phase=1;this.withdraw=true;
      this.emit('phase')
    }
  }
  strike(){
    const p=this.p,b=this.b;
    const charged=p.action==='release'
    p.hit=true;this.emit('cut',charged?'charged':p.phase);
    // Include this tick's lunge, even at the very edge of a hit.
    this.distance=Math.hypot(b.x-p.x,b.z-p.z);
    if(this.distance>(charged?2.88:CUT_RANGE)||Math.abs(b.y-p.y)>1.29)return;
    if(!charged&&p.phase!==1&&b.action==='leap'){
      // The point can meet a dangling foot. The two wider cuts need
      // the hull in reach. As the King pitches down to land the high
      // arc can catch the leading shoulder a little sooner.
      const lift=b.y+groundHeight(b.x,b.z)-p.y-groundHeight(p.x,p.z)
      const descent=smooth((b.t/b.duration-.49)/.088)
      const clearance=p.phase===2?.84+.314*descent:.70
      if(lift>clearance-.355*Math.max(0,this.distance-spacing.blade))return
    }
    if(Math.cos(p.yaw-Math.atan2(b.x-p.x,b.z-p.z))<.35)return;
    if(b.action==='catch'&&!b.hit&&b.t<.34){
      this.rebuffCut()
      return
    }
    // A counter started inside the window stays a counter through contact.
    const stagger=b.action==='stagger',riposte=p.counter;
    // The downward finisher bites longer than the two drawing cuts.
    // A return from a deflection has its own accent even during a stagger.
    const heavy=charged||p.phase===2;
    this.hitstop=charged?.084+.063*p.charge:riposte?.09:stagger?(heavy?.092:.068):heavy?.068:.043;
    b.hitAge=0;b.hitPower=riposte||stagger?1:heavy?.79:.62;
    b.hitClass=riposte?'counter':heavy?'heavy':p.phase===1?'return':'cut';
    b.hitSide=p.phase===1?-1:1;
    this.emit(stagger||riposte||charged?'critical':'hit',charged?'charged':riposte?'counter':p.phase);
    this.perfectUntil=0;
    // Leave loaded hands planted during the recovery from a heavy slam.
    if(stagger||b.action==='idle')knock(b,p.yaw,(stagger?1:.51)+(p.phase===2?.4:0));
    if(charged){
      b.hitPower=.85+p.charge*.49
      this.deal(6+p.charge*(stagger?24:14),12+23*p.charge)
    }else this.deal((stagger?10:riposte?8:4)+(p.phase===2?2:0),p.phase===2?14:9)
  }
  inReach(move,margin=0){
    const {b,p,distance}=this;
    if(!move||distance>move.range+margin)return false;
    const dx=p.x-b.x,dz=p.z-b.z;
    const front=dx*Math.sin(b.yaw)+dz*Math.cos(b.yaw);
    if(front<move.arc*distance)return false;
    // A ground impact travels a short distance from the hands. A pure
    // angle check gives it an unrealistically wide hitbox at the far rim.
    if(b.action==='slam'||b.action==='leap'){
      const side=dx*Math.cos(b.yaw)-dz*Math.sin(b.yaw);
      const width=b.action==='slam'?1.98:1.82;
      if(Math.abs(side)>width+margin)return false;
    }
    return true;
  }
  canBlock(lead=0){
    const p=this.p;
    // A tap covers its deflection window. Only a held button keeps the
    // guard up during recovery. Preview the first simulation tick on or
    // after impact, so a tap expiring between ticks cannot pull the arm in.
    const arrival=p.t+Math.ceil(lead/STEP-1e-7)*STEP;
    if(p.action==='parry'&&arrival<=this.guardWindow)return true;
    return this.holdingGuard&&(p.action==='guard'||p.action==='parry');
  }
  impact(){
    const b=this.b,p=this.p,m=moves[b.action];
    b.hit=true;
    this.emit('impact',b.action);
    const aim=Math.atan2(p.x-b.x,p.z-b.z);
    const clearing=b.action==='sweep'&&p.y>.61*KING_SCALE;
    const dodging=clearing||p.action==='roll'&&p.t>=.023&&p.t<=.37;
    if(!this.inReach(m)||dodging||this.invincible>0) {
      if(dodging&&this.distance<m.range+.5)this.emit('evade',clearing?'vault':'roll');
      return
    }
    if(p.action==='parry' && p.t<=this.guardWindow){
      this.clash={name:b.action,time:this.time};
      this.parries++;this.chain++;this.hitstop=b.action==='slam'||b.action==='leap'?.139:b.action==='hammer'?.124:.103;this.perfectUntil=this.time+.94;
      this.guardHeat=Math.max(0,this.guardHeat-28);this.lastGuard=-1;
      this.emit('deflect',b.action);knock(p,aim,1.7);
      this.deal(2.4,30);
      return
    }
    const guarded=this.canBlock();
    if(guarded){
      this.guardHeat=Math.min(100,this.guardHeat+m.damage*1.7);
      this.guardAt=this.time;
      if(this.guardHeat<100){
        this.clash={name:b.action,time:this.time};
        this.emit('guard');this.hitstop=.043;knock(p,aim,4);
        return
      }
      this.guardHeat=0;this.emit('broken')
    }
    // On a clean hit the King can redistribute his weight. Keep some
    // pressure, but make trading hits much less effective than a deflection.
    this.pressure=Math.max(0,this.pressure-(guarded?12:19));
    this.chain=0;this.invincible=.39;
    p.hp=Math.max(0,p.hp-m.damage);p.flash=1;knock(p,aim,m.damage*.31);
    // Simultaneous blows resolve on this tick. Keep the incoming pose
    // through the freeze, then blend to the damage reaction from that pose.
    if(b.hitAge===0&&p.hit&&(p.action==='attack'||p.action==='release')){
      p.tradedMove={action:p.action,t:p.t,duration:p.duration}
    }
    this.cancelHold()
    animate(p,'hurt',guarded?.59:.41);
    this.hitstop=.06;this.emit('hurt');
    if(p.hp<=0)this.finish(false)
  }
  player(dt,input,aim){
    const p=this.p,time=this.time;
    this.holdingGuard=!!input.guard;
    const f=input.forward||0,s=input.side||0,l=Math.hypot(f,s);
    const norm=Math.max(1,l),dx=(Math.sin(aim)*f-Math.cos(aim)*s)/norm,dz=(Math.cos(aim)*f+Math.sin(aim)*s)/norm;
    const incoming=this.b.action==='leap'&&this.locked&&!this.b.hit;
    const raised=p.action==='parry'
    if(p.action==='repair'&&p.t>=CELL_LOCK&&p.t-dt<CELL_LOCK)this.emit('cell')
    if(p.action!=='idle' && p.t>=p.duration) animate(p,'idle');
    if(p.action==='guard'&&!input.guard)animate(p,'idle');
    // Key-up and a defensive press can arrive between the same two
    // ticks. Give the defense priority while the draw is still held.
    const defending=this.parryAt>=time||this.rollAt>=time||this.jumpAt>=time
    // The opening frames are shared by a tap and a held draw, so the
    // first movement still starts on button-down. No automatic repeats.
    if(!defending&&p.action==='attack'&&this.held&&this.canCharge&&!p.hit&&p.t>=HOLD_SECONDS){
      animate(p,'charge',Infinity)
      p.counter=false
      this.emit('charge')
    }
    if(!defending&&p.action==='charge'){
      const previous=p.charge
      p.charge=Math.min(1,p.t/CHARGE_SECONDS)
      if(previous<1&&p.charge===1)this.emit('charged')
      if(!this.held){
        animate(p,'release',releaseDuration(p.charge))
        p.drawTime=p.travelDt=0
        this.lastAttack=-Infinity
        p.phase=0
        this.emit('release',p.charge)
      }
    }
    // Landing blends into a buffered action as soon as the knee has yielded.
    const free=(p.action==='idle'||p.action==='guard'||p.action==='jump'&&p.t>.714||
      p.action==='roll'&&p.t>.47)&&p.y===0;
    const airCut=p.action==='jump'&&p.t>.237&&p.t<.569;
    const cancel=p.action==='charge'||p.action==='recoil'&&p.t>.21||p.action==='attack'&&p.y===0&&(p.t<.17||p.t>p.duration*.56)||
      p.action==='release'&&p.t>p.duration*.71;
    // A held press can outlast the tap buffer during recovery. Starting
    // a cut consumes the request, including a held airborne strike.
    const wantsStrike=this.attackAt>=time||this.held&&this.attackAt>=0
    if((free||cancel||p.action==='parry'&&p.t>.21)&&this.parryAt>=time) {
      this.parryAt=-1;this.cancelHold()
      this.guardWindow=(time-this.lastGuard<.42)?.096:.183;this.lastGuard=time;
      animate(p,'parry',.365);this.emit('raise')
    } else if((free||cancel||p.action==='parry'&&p.t>.14)&&this.rollAt>=time) {
      this.rollAt=-1;this.cancelHold()
      const gap=incoming?Math.min(this.distance,Math.hypot(this.toX-p.x,this.toZ-p.z)):this.distance;
      // A straight roll into the leap slips under the raised side,
      // leaving the landing palm clear in frame. Lateral input wins.
      this.rollAngle=dodgeAngle(aim,f,s,gap,incoming?-1:1);
      animate(p,'roll',.53);this.emit('roll')
    } else if((free||cancel||p.action==='parry'&&p.t>.17)&&this.jumpAt>=time){
      this.jumpAt=-1;this.cancelHold()
      p.airTime=0;animate(p,'jump',.78);
    } else if((free||airCut||p.action==='parry'&&p.t>.151&&time<this.perfectUntil)&&wantsStrike){
      this.attackAt=-1;p.phase=airCut?2:time-this.lastAttack<.862?(p.phase+1)%3:0;
      p.counter=time<this.perfectUntil;
      this.canCharge=this.held&&!airCut;p.charge=0
      this.lastAttack=time;animate(p,'attack',airCut?AIR_SECONDS:CUT_SECONDS[p.phase]*(p.counter?.92:1))
      this.emit('draw',p.counter?'counter':p.phase)
    } else if(free&&this.repairAt>=time&&this.repairs>0&&p.hp<100){
      this.repairAt=-1;this.repairs--;p.hp=Math.min(100,p.hp+38);
      // A cell occupies the free hand. Releasing guard cannot cancel
      // a repair, spend a second cell or turn it into a free block.
      animate(p,'repair',REPAIR_SECONDS);this.emit('repair')
    } else if(free&&input.guard&&p.action!=='guard'){
      animate(p,'guard',100000)
      if(!raised)this.emit('raise','resume')
    }
    if(!this.engaged&&p.action==='idle'&&f>0)this.approach+=dt
    // Carry the blade low in open ground. Gather both hands before
    // the range closes, including when the King covers the gap in a leap.
    const facing=this.engaged?1-smooth((this.distance-5.5)/2.55):0
    const braced=p.action==='guard'||p.action==='parry'||p.action==='attack'||
      p.action==='charge'||p.action==='release'||p.action==='recoil'
    // On a ranged standoff Reed is already ready when the King leaps.
    // Only the low, open-ground sprint frees the left hand once engaged.
    const sprint=smooth((p.speed-2.46)/2.49)*smooth((p.forward-.21)/.53)
    const gather=braced?1:this.engaged?1-sprint*(1-facing):0
    p.combat+=(gather-p.combat)*(1-Math.exp(-dt*(gather>p.combat?24:10)))
    if(Math.abs(gather-p.combat)<.001)p.combat=gather
    const open=!this.engaged&&f>0?1.55+4.64*smooth((this.approach-.97)/.94):6.19
    const pace=open+(4.32-open)*facing
    let speed=p.action==='idle'?pace:p.action==='guard'?2.87:p.action==='parry'?2.14:p.action==='charge'?2.58:0;
    if(p.action==='roll'){
      const u=p.t/p.duration;
      p.yaw=u<.71?turn(p.yaw,this.rollAngle,dt*31):turn(p.yaw,aim,dt*18*smooth((u-.71)/.13));
      const shift=dt*10.5*Math.sin(Math.PI*(.125+.875*u));
      p.x+=Math.sin(this.rollAngle)*shift;p.z+=Math.cos(this.rollAngle)*shift;
    }else{
      // Ease from a sidestep into a run. Backpedalling always faces the
      // opponent, so crossing the old run threshold cannot flip Reed around.
      // Outside lock range, face the direction of actual travel. The
      // damped velocity passes through zero on a reversal, so A/D or an
      // analogue stick cannot flick the torso through half a turn.
      const freeRun=p.action==='idle'||p.action==='jump'
      const along=p.vx*Math.sin(aim)+p.vz*Math.cos(aim)
      const across=p.vz*Math.sin(aim)-p.vx*Math.cos(aim)
      const follow=freeRun?(1-facing)*smooth((along/Math.max(.1,p.speed)+.46)/.58)*smooth(p.speed/1.54):0
      const target=aim-follow*Math.atan2(across,along)
      const error=Math.atan2(Math.sin(target-p.yaw),Math.cos(target-p.yaw))
      const limit=(freeRun?8.2:19.5)*dt
      p.yaw+=clamp(error*(1-Math.exp(-dt*(freeRun?14:36))),-limit,limit);
    }
    // Running and the opening lunge must both leave room for the landing.
    const landing=incoming
      ? (this.toX-p.x)*Math.sin(aim)+(this.toZ-p.z)*Math.cos(aim)-spacing.stride
      : Infinity;
    if(p.action==='attack'||p.action==='release'){
      const u=p.t/p.duration;
      const charged=p.action==='release'
      // Carry the falling cut onto the rising shoulder only once it is
      // in range. Backward and side inputs keep full air steering.
      const diving=p.phase===2&&this.b.action==='slam'&&!this.b.hit&&f>=Math.abs(s)&&this.distance<=CUT_RANGE;
      if(u<.50 && (p.y===0||diving)) {
        // Shift the body with the leading foot, then brake as the cut bites.
        const impulse=charged?drive(u-.114,.113,.20,.348):p.phase===1?drive(u,.18,.31,.49):drive(u,.14,.31,.50)
        const weight=(charged?p.travelDt??dt:dt)*(this.canCharge&&this.held?.32:1)*impulse;
        const room=Math.max(0,Math.min(landing,this.distance-spacing.blade));
        // A caught long reach leaves the bodies farther apart than an
        // ordinary cut. Push from the rear foot to meet the actual shell,
        // without enlarging the hit test or changing close-range attacks.
        const carry=p.counter?smooth((this.distance-2.89)/.54):0
        const speed=charged?9.1+7.45*p.charge:[6.5,8.35,5.2][p.phase]+carry*8.7
        const shift=weight*Math.min(speed,room*(charged?20:17));
        const strafe=p.y>0?0:weight*2.12*s/norm;
        p.x+=Math.sin(aim)*shift-Math.cos(aim)*strafe;
        p.z+=Math.cos(aim)*shift+Math.sin(aim)*strafe;
      }
      if(!p.hit&&p.t>=.43*p.duration)this.strike();
    }
    // Shorten the last stride to avoid shoving the boss down the track.
    const room=Math.min(this.distance-spacing.stride,landing);
    const brake=Math.max(0,f)/norm*(1-smooth((room-(incoming?.272:0))/1.45));
    // Air steering preserves launch velocity. Braking near a committed
    // landing takes priority so running forward never clips through a fist.
    const flying=p.airTime>=.1&&p.airTime<.66;
    if(p.action==='jump'||flying)speed=5.83;
    if(p.action==='hurt')speed=0;
    // Keep a small follow-through on changes in heading. A committed
    // landing, evasive input or hard strike can still stop the run short.
    const steering=flying&&brake<.2?3.8:incoming&&brake>.1?27:
      p.action==='idle'?(l>.01?12.8:16):p.action==='charge'?14:24
    walk(p,dx-Math.sin(aim)*brake,dz-Math.cos(aim)*brake,speed,dt,steering);
  }
  recoverGround(aim){
    // Choose a free diagonal on the bridge once. The King cannot steer a
    // committed hop around Reed or slide outward through the tree roots.
    const b=this.b,sn=Math.sin(aim),cs=Math.cos(aim)
    this.withdraw=false
    if(this.distance>4.7)return
    let best=0
    for(const side of [-1,1]){
      const mark={x:b.x-sn*2.94+cs*1.62*side,z:b.z-cs*2.94-sn*1.62*side}
      bound(mark,spacing.kingMargin)
      const room=Math.hypot(mark.x-b.x,mark.z-b.z)-Math.abs(mark.x)*.086
      if(room>.92&&room>best){
        best=room;this.toX=mark.x;this.toZ=mark.z;b.escapeSide=side
      }
    }
    if(!best)return
    this.fromX=b.x;this.fromZ=b.z
    b.vx=b.vz=b.kx=b.kz=b.speed=0
    this.seq=patterns[5].slice()
    this.pattern++
    animate(b,'rebound',rebound.duration)
  }
  boss(dt,aim){
    const b=this.b,p=this.p;
    if(!this.engaged){
      if(this.wakeTime<0&&this.distance<19.6)this.wakeTime=0
      b.yaw=turn(b.yaw,aim,dt*.9)
      if(this.distance>11.35)return
      this.engaged=true;this.patience=.31;this.emit('awake')
    }
    if(!this.pattern&&this.wakeTime>=0&&this.wakeTime<WAKE_DURATION&&b.action==='idle')return
    if(b.action!=='idle'&&b.t>=b.duration){
      const last=b.action;
      b.y=0;
      animate(b,'idle');
      this.patience=this.seq.length?.085:last==='stagger'?.51:b.phase?.52:.84
    }
    // Finish any existing swing or earned stagger before breaking away.
    if(this.withdraw&&b.action==='idle')this.recoverGround(aim)
    this.readAttack()
    if(b.action==='rebound'){
      const u=b.t/b.duration,prior=(b.t-dt)/b.duration
      const v=clamp((u-rebound.takeoff)/(rebound.land-rebound.takeoff),0,1)
      const shift=.78*v+.22*smooth(v)
      b.x=this.fromX+(this.toX-this.fromX)*shift
      b.z=this.fromZ+(this.toZ-this.fromZ)*shift
      b.y=2.64*v*(1-v)
      b.yaw=turn(b.yaw,aim,dt*6.2)
      if(prior<rebound.takeoff&&u>=rebound.takeoff)this.emit('pushOff',b.escapeSide)
      if(prior<rebound.land&&u>=rebound.land)this.emit('brake',b.escapeSide)
      return
    }
    let speed=0,side=0;
    if(b.action==='idle'){
      b.yaw=turn(b.yaw,aim,dt*5);
      this.patience-=dt;
      if(this.patience<=0){
        if(!this.seq.length){
          if(this.distance>5||this.pattern===0){
            this.seq=['leap'];this.pattern=Math.max(1,this.pattern)
          }else{
            this.seq=patterns[(b.phase?4:0)+((this.pattern-1)%4)].slice();this.pattern++
          }
        }
        if(this.distance<reach+1.35||this.seq[0]==='leap'){
          this.bossMove(this.seq.shift());
        }else if(this.distance>5.8){
          this.seq=[];this.bossMove('leap')
        }else speed=3.5;
      }else{
        if(this.distance>4.3)speed=1.7;
        else if(this.distance<spacing.stride)speed=-1.25;
        else side=(this.pattern%2?1:-1)*.74
      }
    }
    walk(b,Math.sin(aim)*Math.sign(speed)-Math.cos(aim)*Math.sign(side),Math.cos(aim)*Math.sign(speed)+Math.sin(aim)*Math.sign(side),Math.abs(speed)+Math.abs(side),dt,16);
    const m=moves[b.action];
    if(!m)return;
    const u=b.t/b.duration,leap=b.action==='leap';
    if(u<m.contact-(leap?.14:.16)) b.yaw=turn(b.yaw,aim,dt*(leap?6:5.6));
    if(leap){
      if(u>=.23&&!this.locked){
        this.locked=true;this.fromX=b.x;this.fromZ=b.z;
        const length=clamp(this.distance-spacing.landing,-.8,10.6);
        this.toX=b.x+length*Math.sin(aim);this.toZ=b.z+length*Math.cos(aim);
        // Spring off one leg. Curl towards free ground and unfold into
        // the committed landing, never steering the aim after takeoff.
        const curl=(b.hunt?.81:.31)*smooth(Math.abs(length)/2.3)
        const sign=(b.x*Math.cos(aim)-b.z*Math.sin(aim))>0?-1:1
        this.curlX=Math.cos(aim)*curl*sign;this.curlZ=-Math.sin(aim)*curl*sign;
        this.emit('jump')
      }
      if(this.locked&&!b.hit){
        const k=clamp((u-.23)/.39,0,1);
        // Keep momentum over the apex. Only the shoulders ease out of
        // their preload. The centre of mass travels almost linearly.
        const flight=k*(.81+.19*k),lift=4*k*(1-k)
        b.x=this.fromX+(this.toX-this.fromX)*flight+this.curlX*lift;
        b.z=this.fromZ+(this.toZ-this.fromZ)*flight+this.curlZ*lift;
        b.y=lift*VAULT_HEIGHT
      }
    }else if(u>m.contact-.24&&u<m.contact&&this.distance>reach){
      const dash=dt*drive(u-m.contact+.24,.063,.18,.24)*Math.min(5.65,(this.distance-reach)*13);
      b.x+=Math.sin(b.yaw)*dash;b.z+=Math.cos(b.yaw)*dash;
    }
    bound(b,spacing.kingMargin);
    this.distance=Math.hypot(b.x-p.x,b.z-p.z);
    if(!this.warned&&b.t>=m.contact*b.duration-GLINT_LEAD){this.emit('glint',b.action);this.warned=true}
    if(!this.whoosh&&b.t>=m.contact*b.duration-SWING_LEAD){this.emit('swing',b.action);this.whoosh=true}
    if(!b.hit&&u>=m.contact)this.impact()
  }
  step(dt,input={}){
    if(this.state==='play')this.elapsed+=dt
    if(this.hitstop>0){this.hitstop=Math.max(0,this.hitstop-dt);return 0}
    const p=this.p,b=this.b;
    p.tradedMove=null
    this.time+=dt;tickActor(p,dt);tickActor(b,dt);b.hitAge+=dt;
    if(this.clash && this.time-this.clash.time>.46)this.clash=null;
    if(this.rebuff && this.time-this.rebuff.time>.42)this.rebuff=null;
    // Keep vertical momentum independent of the action. A descending cut,
    // interrupted flight or damage reaction can never suspend Reed in midair.
    if(p.airTime>=0){
      const last=p.airTime;
      p.airTime+=dt;
      if(last<.10&&p.airTime>=.10)this.emit('launch');
      const u=clamp((p.airTime-.10)/.56,0,1);
      p.y=4*1.18*u*(1-u);
      if(p.airTime>=.66){p.y=0;p.airTime=-1;this.emit('land')}
    }
    if(this.state==='ready')return dt;
    if(this.state!=='play'){
      if(this.exitPath){
        const {px,pz,bx,bz,air}=this.exitPath,t=this.overTime
        // A killing cut during takeoff still has to bring the hull down.
        b.y=air*(1-smooth((t+dt)/.302))
        const recoil=s=>.68*smooth((s-.009)/.332)+.32*smooth((s-.138)/.593)
        const step=s=>smooth((s-.26)/.46)
        const push=recoil(t+dt)-recoil(t),heel=step(t+dt)-step(t)
        p.x+=px*heel;p.z+=pz*heel;b.x+=bx*push;b.z+=bz*push
        this.distance=Math.hypot(b.x-p.x,b.z-p.z)
      }
      bound(p,.12);bound(b,spacing.kingMargin);
      const marks=this.state==='won'?VICTORY:FALL
      for(const [t,name] of marks)if(this.overTime<t&&this.overTime+dt>=t)this.emit(name)
      this.overTime+=dt;return dt
    }
    const before=this.wakeTime
    if(before>=0)this.wakeTime+=dt
    if(before<.16&&this.wakeTime>=.16)this.emit('ignition')
    if(before<.79&&this.wakeTime>=.79)this.emit('heave')
    if(before<1.72&&this.wakeTime>=1.72)this.emit('vent')
    this.invincible-=dt;
    const aim=Math.atan2(b.x-p.x,b.z-p.z);
    this.distance=Math.hypot(b.x-p.x,b.z-p.z);
    this.player(dt,input,aim);
    if(this.state!=='play')return dt;
    bound(p,.12);
    this.distance=Math.hypot(b.x-p.x,b.z-p.z);
    this.boss(dt,Math.atan2(p.x-b.x,p.z-b.z));
    separate(p,b);
    // At a root or rail the pinned player can transfer a small displacement
    // to the King during preload. Take off from that corrected position.
    if(b.action==='rebound'&&b.t<=b.duration*rebound.takeoff){
      this.fromX=b.x;this.fromZ=b.z
    }
    this.distance=Math.hypot(b.x-p.x,b.z-p.z);
    if(this.time-this.lastHit>2.25)this.pressure=Math.max(0,this.pressure-5*dt);
    if(this.time-this.guardAt>1.1)this.guardHeat=Math.max(0,this.guardHeat-dt*(input.guard?7:23));
    return dt
  }
}
