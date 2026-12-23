import * as T from 'three'
import {PI,TAU,deg,cos,sin,random,V,mat,flat,draw,mesh,group,grid,arc,face,box,ball,tube,ring,cyl,line,shade,plane,batch,pass,twinkle,sprite} from './kit.mjs'
import {point} from './details.mjs'
import {roofPoint} from './timber.mjs'

function projectionTexture(star=false,fill=false){
  const w=star?256:1024,h=star?256:650
  return draw(w,h,c=>{
    c.lineCap='round';c.lineJoin='round'
    function shine(path,width){
      for(const [color,r,thickness] of [['#fe711e',width*4.3,width*2.1],['#ffb440',width*1.5,width*1.3],['#fff9b6',width*.42,width*.79]]){
        c.strokeStyle=color;c.fillStyle=color;c.shadowBlur=r;c.shadowColor=color;c.lineWidth=thickness
        c.stroke(path);if(fill)c.fill(path)
      }
    }
    if(star){
      const p=new Path2D()
      for(let k=0;k<8;k++){
        const a=k*PI/4,r=k%2?39:83
        p.lineTo(128+r*sin(a),128+r*cos(a))
      }
      p.closePath();shine(p,8.5);return
    }
    shine(new Path2D('M164 326 C130 168 291 94 415 146 C565 204 689 356 799 144 Q723 114 746 45 Q806 51 828 107 Q868 59 953 76 Q922 143 847 151 C824 294 746 397 632 420 C701 493 618 524 529 439 C404 495 202 448 164 326 Z'),7)
    shine(new Path2D('M165 322 Q321 394 484 384 M616 394 Q739 373 797 280 M201 335 Q246 408 318 434 M262 354 Q297 420 374 446 M327 369 Q359 433 433 450 M397 377 Q422 421 486 439'),4)
    shine(new Path2D('M211 265 q18 -36 39 -2 M356 267 q21 -40 43 -2 M272 282 q34 42 60 0'),8)
    shine(new Path2D('M79 512 Q153 445 224 511 C272 546 257 571 222 554 C189 536 274 467 343 532 C407 600 517 486 573 538 C642 605 708 490 771 520 C819 548 833 540 904 504'),6)
    for(const [x,y,r] of [[75,326,13],[112,400,8],[889,303,9],[925,370,17],[480,99,5],[627,190,8]]){
      const p=new Path2D();p.arc(x,y,r,0,TAU);shine(p,4)
    }
  })
}
const glowMat=map=>flat(0xffffff,{map,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide})
export function lantern({scene,m,register},g,hot){
  const center=V(...roofPoint(49.8*deg,.408,-.038)),direct=center.clone().sub(g.position).normalize()
  register(g,'lamp')
  const halo=sprite(scene,m.glow,g.position.x+.1,g.position.y+.1,g.position.z+.1,.68,.67,0xff902b,.49)
  const light=point(g,.166,.19,.069,0xffac4e,.77,2.31)
  // 一直忽明忽暗，画面的底图要单独算它。
  light.userData.breathes=true
  const beam=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{power:{value:1}},
    vertexShader:`varying float up;varying vec3 n;varying vec3 v;void main(){up=uv.y;n=normalMatrix*normal;vec4 w=modelViewMatrix*vec4(position,1.);v=-w.xyz;gl_Position=projectionMatrix*w;}`,
    fragmentShader:`uniform float power;varying float up;varying vec3 n;varying vec3 v;void main(){
      float f=pow(abs(dot(normalize(n),normalize(v))),1.73);
      gl_FragColor=vec4(1.,.538,.139,power*f*pow(max(0.,1.-up),1.16)*.379);
    }`
  })
  const start=g.position.clone().addScaledVector(direct,.204)
  const cone=pass(line(scene,beam,start.toArray(),center.toArray(),.04,.446,40))
  // 光柱里的悬尘保持独立，不参加点击检测。随模拟时钟缓慢漂动，暂停时也停下。
  const motes=new T.BufferGeometry()
  const points=[]
  for(let j=0;j<108;j++){
    const t=random(),a=random()*TAU,r=(.034+.332*t)*Math.sqrt(random())
    const p=start.clone().lerp(center,t)
    points.push(p.x+r*cos(a),p.y+.11*r*sin(a),p.z+.76*r*sin(a))
  }
  motes.setAttribute('position',new T.Float32BufferAttribute(points,3))
  const particles=pass(new T.Points(motes,new T.PointsMaterial({map:m.glow,color:0xffc769,transparent:true,depthWrite:false,size:.026,blending:T.AdditiveBlending})))
  scene.add(particles)
  const bust=group(scene)
  const roofLight=group(scene)
  roofLight.add(bust)
  register(roofLight,'wall',{azimuth:49.8*deg-PI,roof:true})
  const whale=glowMat(projectionTexture())
  const a0=49.8*deg
  function stamp(parent,mat,alpha,t,w,h){
    const art=grid(parent,mat,26,28,(u,v)=>roofPoint(alpha+(.5-u)*w,t+(v-.5)*h,-.024))
    art.castShadow=false;art.receiveShadow=false
    return art
  }
  const whaleArt=stamp(bust,whale,a0-.014,.333,.309,.373)
  register(whaleArt,'whale')
  const starMap=projectionTexture(true,true)
  const lit=glowMat(starMap),third=glowMat(starMap),empty=glowMat(projectionTexture(true,false))
  for(const [alpha,t] of [[a0+.072,.513],[a0+.019,.582]])stamp(bust,lit,alpha,t,.071,.096)
  const lastA=a0-.043,lastT=.578
  const clickable=group(bust)
  stamp(clickable,empty,lastA,lastT,.089,.113)
  stamp(clickable,third,lastA,lastT,.089,.113)
  register(clickable,'star')
  const diffuse=glowMat(m.glow);diffuse.color.set(0xff8739)
  pass(stamp(bust,diffuse,a0,.431,.445,.589))
  const layer=point(scene,center.x*.883,center.y-.32,center.z*.883,0xff9e3d,.43,1.32)
  let last=null,at=0,from=0,progress=0
  return ({time,stars})=>{
    if(last!==stars){from=last===null?stars:progress;at=time;last=stars}
    progress=from+(stars-from)*T.MathUtils.smoothstep(time-at,0,.6)
    const t=.97+.029*sin(time*2),on=T.MathUtils.clamp(progress/2,0,1)
    const bright=T.MathUtils.clamp(progress-2,0,1)
    bust.visible=on>0
    whale.opacity=lit.opacity=on*t
    empty.opacity=(1-bright)*on*.89;third.opacity=bright*t
    diffuse.opacity=.38*on
    beam.uniforms.power.value=on*t
    cone.visible=on>0&&roofLight.visible&&g.visible
    particles.visible=cone.visible;particles.material.opacity=on*.81
    particles.position.set(.017*sin(.42*time),.025*cos(.68*time),.024*sin(.48*time))
    halo.visible=g.visible
    light.intensity=(.67+.27*on)*t
    layer.intensity=roofLight.visible ? .28*on : 0
    halo.material.opacity=.26+on*.28
    hot.color.setRGB(.21+on*.79,.056+on*.66,.015+on*.19)
  }
}
