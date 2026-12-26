// The near apron and the landing at the top are level. Integrating a
// trapezoidal slope makes the ease into and out of the ramp C1 continuous.
// All simulations use y as height *above* this deck.
const start = -.65, length = 11.9, ease = 2.15, rise = 1.46
const grade = rise / (length - ease)
export function groundHeight(x,z) {
  const d = start-z
  if(d<=0)return 0
  if(d>=length)return rise
  if(d<ease)return grade*d*d/(2*ease)
  if(d>length-ease)return rise-grade*(length-d)**2/(2*ease)
  return grade*(d-ease*.5)
}
export function groundSlope(z){
  const d=start-z
  return grade*Math.max(0,Math.min(1,d/ease,(length-d)/ease))
}
export const groundGLSL=`
  float groundHeight(vec2 xz){
    float d=clamp(${start}-xz.y,0.,${length});
    float a=min(d,${ease}), b=max(0.,d-${length}+${ease});
    return ${grade}*((a*a-b*b)/${ease*2}+d-a);
  }
  float groundSlope(float z){
    float d=${start}-z;
    return ${grade}*clamp(min(d,${length}-d)/${ease},0.,1.);
  }
`
