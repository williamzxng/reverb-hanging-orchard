// Solve a damped spring driven by a linearly moving target. The exact
// solution keeps the same lag and overshoot across display frame rates.
// omega is natural angular frequency (rad/s), damping is a ratio below 1.
export function spring(omega,damping=.62) {
  const w2=omega*omega, drag=omega*damping, rate=Math.sqrt(w2-drag*drag)
  let position=0, velocity=0, previous=0
  return (target,dt,reset=false)=>{
    if(reset){
      position=previous=target
      velocity=0
    }else if(dt>0){
      const speed=(target-previous)/dt, bias=2*drag*speed/w2
      const offset=position-previous+bias, relative=velocity-speed
      const fade=Math.exp(-drag*dt)
      const c=fade*Math.cos(rate*dt),s=fade*Math.sin(rate*dt)/rate
      position=target-bias+offset*c+(relative+drag*offset)*s
      velocity=speed+relative*c-(drag*relative+w2*offset)*s
      previous=target
    }
    return position
  }
}
