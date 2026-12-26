// The weirs are laid out on the same small plan as the other valley
// structures. The sound sources need their expanded world coordinates.
export const BANK=[1.64,1.18],SPILL_SCALE=1.34
function curtain(x,y,z,width,angle,rush){
  const scale=SPILL_SCALE*BANK[0]
  return {plan:[x,y,z,width,angle,rush],x:x*scale,z:z*scale}
}
export const westFalls=curtain(-15.65,7.29,-30.64,9.27,.333,1)
export const eastFalls=curtain(33.2,6.74,1,12.25,-1.68,-1)
// One footprint for the raised roots, the fighter bounds and the sound
// of wind caught in the crown. The entry side retains the old clearance.
export const fig={x:8.1,z:-1.47}
export function rootEdge(z){
  const t=Math.max(0,Math.min(1,Math.max(z-4.05,fig.z-2.2-z)/3.86))
  return 5.08+2.64*t*t*(3-2*t)
}
export const carriageBase={x:-9.94,y:2.94,z:-10.52}
