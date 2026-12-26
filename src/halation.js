import * as T from 'three'

// Isolate very bright light while it is still in linear space. Two spreads
// leave a tight glow around wet armour and a softer veil around impact sparks.
export function makeHalation(renderer,source){
  const surface=()=>new T.WebGLRenderTarget(2,2,{type:source.texture.type,depthBuffer:false})
  const hot=surface(),inner=surface(),outer=surface()
  const screen=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const uniforms={image:{value:null},stepUV:{value:new T.Vector2()},threshold:{value:1}}
  const filter=new T.ShaderMaterial({
    uniforms,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 v;
      void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      varying vec2 v;
      uniform vec2 stepUV;
      uniform float threshold;
      uniform sampler2D image;
      vec3 sampleLight(vec2 offset){
        vec3 c=texture2D(image,v+offset*stepUV).rgb;
        if(threshold<.5)return c;
        float peak=max(c.r,max(c.g,c.b));
        return c*(smoothstep(.61,1.83,peak)*min(1.,5.4/max(.001,peak)));
      }
      void main(){
        vec3 value=(sampleLight(vec2(-1.,-1.))+sampleLight(vec2(1.,1.))+
          sampleLight(vec2(-1.,1.))+sampleLight(vec2(1.,-1.)))*.1428;
        value+=sampleLight(vec2(0.))*.4288;
        gl_FragColor=vec4(value,1.);
      }`
  })
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),filter)
  mesh.frustumCulled=false
  screen.add(mesh)
  function blur(input,output,offset,down,bright=false){
    output.setSize(Math.max(2,Math.floor(source.width/down)),Math.max(2,Math.floor(source.height/down)))
    uniforms.image.value=input.texture
    uniforms.stepUV.value.set(offset/input.width,offset/input.height)
    uniforms.threshold.value=Number(bright)
    renderer.setRenderTarget(output)
    renderer.render(screen,camera)
  }
  return {
    inner:inner.texture,outer:outer.texture,
    draw(){
      blur(source,hot,1.23,3,true)
      blur(hot,inner,1.34,6)
      blur(inner,outer,1.68,12)
    }
  }
}
