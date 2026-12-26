// 一个头骨与一套睑缘。基态和五个形态键来自 Blender，材质只动视线、色泽和反光。
// 面颊和开合后的虹膜直接采用变形位置，不再套用旧的眼眶轮廓二次拉伸。
import {glaze} from './sky.mjs'
import * as T from 'three'
const pieces={Cheek:'09__',Left:'36__',Right:'37__',Ink:'睫毛根部',Violet:'眼线反光',Line:'眼睑_'}
const eyeSpace=`
  original = vec3(transformed.x*200.,701.-transformed.y*200.,transformed.z*200.);
  portrait = original;
  `
const blush=`
 vec2 trace=vec2(abs(original.x),701.-original.y);
 float speck=spot(trace-vec2(98.7,118.8),vec2(1.63,1.07))+.71*spot(trace-vec2(104.1,116.7),vec2(.82,.77));
 float blushLift=spot(trace-vec2(87.,113.6),vec2(40.,12.4));
 vec2 scroll=trace-vec2(87.,108.);
 float sketch=0.;
 for(int j=0;j<3;j++){
  vec2 p=vec2(scroll.x+(float(j)-1.)*6.32-.42*scroll.y,scroll.y);
  sketch+=spot(p,vec2(.96,4.1));
 }
 // 暖色跟随面颊而非画面。干笔和颧骨高光只出现在局部，贴近镜头才显出小色阶。
 float flush=clamp(.38+.34*warmth+.31*laugh+.28*delight,0.,1.);
 float facet=spot(trace-vec2(106.,107.+5.*flush),vec2(32.,19.));
 float peach=spot(trace-vec2(57.,96.),vec2(44.,19.));
 float underJaw=smoothstep(595.,656.,original.y);
 pigment=mix(pigment,vec3(1.,.467,.426),.184*blushLift*flush+.117*facet);
 pigment+=vec3(.032,.018,.008)*peach-vec3(.058,.09,.052)*underJaw;
 pigment+=vec3(.006,.034,.037)*spot(trace-vec2(47.,118.),vec2(18.,8.));
 pigment-=vec3(.019,.061,.054)*spot(trace-vec2(13.,121.),vec2(9.,4.4));
 float dimple=spot(trace-vec2(32.+3.*laugh,96.+2.8*delight),vec2(4.1,2.8));
 pigment-=vec3(.043,.093,.074)*dimple*flush;
 vec2 pore=vec2(original.x,trace.y);
 float wash=sin(.36*pore.x+sin(.91*pore.y))*cos(.48*pore.y+sin(.73*pore.x));
 pigment+=vec3(.007,.010,.004)*wash*(facet+.52*peach)*(1.-smoothstep(1.1,3.4,fwidth(trace.x)));
 pigment-=vec3(.017,.04,.033)*spot(trace-vec2(0.,105.),vec2(5.2,4.3));
 pigment=mix(pigment,vec3(.914,.402,.379),.34*sketch);
 pigment+=.286*speck*vec3(.78,1.,1.);
 pigment+=.27*spot(trace-vec2(.3,126.),vec2(3.,1.61))*vec3(.49,.94,.98);
 // 皱眉时眉心挤出两道浅浅的褶。
 pigment-=knit*spot(trace-vec2(11.+.12*(trace.y-206.),206.),vec2(1.5,7.5))*vec3(.10,.24,.21);
 pigment*=vec3(1.)-vec3(.053,.102,.086)*lidShade.x-vec3(.104,.194,.179)*lidShade.y*lidSoft;
`
// 皱眉。眉头往下压、往中间挤，眉梢挑起一点，眉毛粗一圈，都贴着额头走。眼线上的反光和眉毛在同一片网格里，留在原处。
const frown=`
 vec2 brow=vec2(abs(position.x)*200.,701.-position.y*200.);
 float toTail=clamp((brow.x-40.)/80.,0.,1.),middle=481.+.0045*(brow.x-75.)*(brow.x-75.);
 transformed+=knit*(1.-smoothstep(494.,502.,brow.y))*vec3(-sign(position.x)*5.*(1.-toTail),21.*toTail-15.+.6*(middle-brow.y),2.8*toTail-1.2)/200.;
`
function makeup(m,key,lidSoft,knit) {
 const prepare=m.onBeforeCompile
 m.onBeforeCompile=(shader,renderer)=>{
  prepare(shader,renderer)
  Object.assign(shader.uniforms,{lidSoft,knit})
  shader.fragmentShader='uniform float lidSoft;\nuniform float knit;\n'+shader.fragmentShader
  const v=shader.vertexShader,a=v.indexOf('original = vec3(position.x * 200.'),b=v.indexOf('windowLight = dot',a)
  if(a<0||b<a)throw Error('原型的肖像坐标接口不兼容')
  shader.vertexShader=v.slice(0,a)+eyeSpace+v.slice(b)
  if(key==='Cheek'||key==='Left'||key==='Right'){
    shader.vertexShader='varying vec2 lidShade;\n'+shader.vertexShader.replace('portrait = original;','portrait = original; lidShade=uv;')
    shader.fragmentShader='varying vec2 lidShade;\n'+shader.fragmentShader.replace('outgoingLight = pow((pigment', (key==='Cheek'?blush:'pigment*=1.-.041*lidShade.x-.121*lidShade.y;')+'\noutgoingLight = pow((pigment')
  }
  if(key==='Cheek')shader.fragmentShader=shader.fragmentShader
   .replace('4.5 + 3.6 * warmth - 12. * intent - 6.2 * parted','3.7 + 6.9 * warmth - 9. * intent - 5.2 * parted')
   .replace('609. - 6. * warmth + bend * arch','610. - 9. * warmth + bend * arch - 1.67*warmth*sign(portrait.x)*(1.-arch)')
   .replace('16.2 + warmth * 10.4 + 4. * laugh','15.8 + warmth * 13.7 + 3.5 * laugh')
  if(key==='Violet')shader.vertexShader='uniform float knit;\n'+shader.vertexShader.replace('portrait = original;','portrait = original;'+frown)
  if(key==='Violet')shader.fragmentShader=shader.fragmentShader.replace('vec3(.394,.267,.428)','mix(vec3(.226,.133,.248),vec3(.496,.332,.393),1.-smoothstep(490.,496.,portrait.y))')
  if(key==='Left'||key==='Right'){
   const text=shader.fragmentShader
   const a=text.indexOf("vec3 eye() {"),b=text.indexOf("\n  }",a)
   if(a<0||b<a)throw Error('眼睛材质函数不存在')
   shader.fragmentShader=text.slice(0,a)+glaze+text.slice(b+4)
  }
 }
}
export function fitPortrait(rig,part){
 if(!part)return
 const original=[],lidSoft={value:1},knit={value:0}
 rig.root.traverse(o=>{if(o.isSkinnedMesh)original.push(o)})
 const head=rig.bones.Head, keep=new Set(), touched=new Set()
 for(const [key,prefix] of Object.entries(pieces)){
   const target=original.find(o=>o.name.startsWith(prefix))
   const donor=part.getObjectByName('eyes_'+key)
   if(!donor?.isMesh||!target)throw Error('肖像部件缺失 '+key)
   const headId=target.skeleton.bones.indexOf(head),g=donor.geometry,n=g.attributes.position.count
   if(headId<0||g.morphAttributes.position.length!==5||!g.index)throw Error('缺少头部绑定或开合环')
   const joints=new Uint16Array(n*4),weights=new Float32Array(n*4)
   for(let i=0;i<n;i++){joints[i*4]=headId;weights[i*4]=1}
   g.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
   g.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
   target.geometry=g
   target.updateMorphTargets()
   target.morphTargetDictionary={...donor.morphTargetDictionary}
   target.castShadow=key==='Cheek'
   target.userData.portrait=key
   keep.add(target)
   if(!touched.has(target.material)){
     makeup(target.material,key,lidSoft,knit)
     touched.add(target.material)
   }
 }
 for(const o of original){
   if(!keep.has(o)&&/^(上眼睑|下眼睑|睫|眼睑|眼尾|眼线|面颊|鼻尖|外眼角)/.test(o.name))o.removeFromParent()
 }
 part.visible=false
 const expression=rig.expression
 let ranAt=-Infinity,last=-Infinity
 rig.expression=data=>{
   const movement=data.stream
   if(movement){
     const {time,run,seat}=movement
     if(time<last)ranAt=-Infinity
     if(run>.29)ranAt=time
     const elapsed=time-ranAt
     last=time
     if(elapsed<1.69){
       const u=T.MathUtils.smoothstep(elapsed,.04,.38)*(1-T.MathUtils.smoothstep(elapsed,.76,1.69))*(1-seat)
       const breath=u*(.63+.37*Math.cos(8.87*(elapsed-.32)))
       data.parted=T.MathUtils.clamp(data.parted+.31*breath,0,1)
       data.round=T.MathUtils.clamp(data.round+.43*breath,0,1)
       data.smile=T.MathUtils.clamp(data.smile+.22*u,0,1)
       data.close=Math.max(data.close,.54*u*T.MathUtils.smoothstep(elapsed,.31,.47)*(1-T.MathUtils.smoothstep(elapsed,.51,.72)))
     }
   }
   expression(data)
   // 睡上枕头时，软鳍由耳根缓缓向外侧折下；先让整片转过，再由枕面托起剩下的薄边。
   if(data.foldFin!==undefined){
     const fin=rig.bones.FinR
     const height=fin.getWorldPosition(new T.Vector3()).y
     const reach=1-T.MathUtils.smoothstep(height,.455,.627)
     const parent=fin.parent.getWorldQuaternion(new T.Quaternion())
     const fold=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-reach*data.foldFin)
     fin.quaternion.premultiply(parent.clone().invert().multiply(fold).multiply(parent))
   }
   const close=T.MathUtils.clamp(data.close||0,0,1)
   lidSoft.value=(1-.942*close)*(1-.29*(data.down||0))
   knit.value=T.MathUtils.clamp(data.knit||0,0,1)
   const smile=T.MathUtils.clamp(.215*(data.smile||0)+.44*(data.laugh||0)+.73*(data.delight||0)-.041,0,1)
   const wide=T.MathUtils.clamp((data.notice||0)*.84,0,1)*(1-smile)
   const down=T.MathUtils.smoothstep(data.down||0,.14,.91)
   const joy=T.MathUtils.smoothstep((data.delight||0)+.79*(data.laugh||0),.18,.70)
   // 两个闭眼键的上下睑各自吻合，中央弧高相差 22 mm。
   // 靠枕睡着时沿同一弧线再垂 4.6 mm。半睁时按开合量平方收回，两键的和保持为闭眼量。
   const blink=close*(1-joy)
   const curve=.2091*(data.doze??0)*blink*blink
   for(const o of keep){
     const w=o.morphTargetInfluences,idx=o.morphTargetDictionary
     w[idx.Blink]=blink+curve
     w[idx.Joy]=close*joy-curve
     w[idx.Read]=down*(1-close)
     w[idx.Smile]=smile*(1-close)*(1-down)
     w[idx.Wide]=wide*(1-close)*(1-down)
   }
 }
}


// 低头先收上睑，窗外亮起后抬眸，回到书页前朝室内轻轻看一眼。
// 所有权重在收书前衰减，交还原有手、书脊和肩部支撑。
export function attend(a,seat,pose,time,gesture){
 const smooth=T.MathUtils.smoothstep,sat=x=>T.MathUtils.clamp(x,0,1)
 const beat=(t,p,q,r,s)=>smooth(t,p,q)*(1-smooth(t,r,s))
 if(pose){
   const {p,yaw,active,sit}=pose
   const sprint=pose.run??0
   a.stream={p,yaw,time,seat:sit,activity:active,run:sprint}
   a.parted+=sprint*(.214+.083*Math.sin(pose.cycle-.51))
   a.smile+=.27*sprint
   a.laugh+=.344*sprint
   a.delight+=.291*sprint
   a.notice+=.39*sprint
   a.down*=1-.49*sprint
   const h=pose.mood.hurry||0
   const rush=h*active
   a.parted+=rush*(.135+.081*Math.cos(pose.cycle-.33))
   a.notice+=.25*rush
   a.smile+=.18*pose.mood.happy*active
   if(!seat&&!gesture){
     const u=(time+1.91)%17.84,w=(1-active)*(1-(pose.visit?.sit??0))
     const know=beat(u,3.34,3.88,4.1,5.37)*w
     a.smile+=.36*know
     a.delight+=.24*know
     a.parted+=.078*beat(u,3.59,3.87,4.11,4.52)*w
     a.intent+=.21*w*beat(u,8.4,8.7,9.3,9.78)
   }
 }
 if(gesture?.name==='wave'){
   const age=Math.min(time,gesture.until??Infinity)-gesture.at
   const w=1-smooth(time-(gesture.until??Infinity),0,.42)
   const find=w*beat(age,.025,.15,.32,.55)
   const laugh=w*beat(age,.39,.93,1.86,2.59)
   a.down*=1-.83*find
   a.smile+=.38*laugh+.19*find
   a.parted+=.091*find+.084*laugh
   a.round+=.094*find
   a.delight+=.22*laugh
   a.notice+=.52*find
   a.eyes+=.7*find-1.2*laugh
 }
 if(seat?.site==='window'){
   const {watch,clock,fade,hold}=seat
   const w=hold*fade
   const rain=w*beat(clock,1.01,1.24,1.64,2.58)
   const curious=w*beat(clock,1.4,2.28,3.11,4.34)
   const seek=w*beat(clock,6.08,6.39,6.89,7.51)
   const room=w*beat(clock,6.49,7.37,8.07,8.88)
   const smile=w*beat(clock,6.86,7.64,7.97,8.77)
   const scan=w*(1-rain)*(1-watch)*(1-room)
   const line=beat(clock,.16,.47,.71,.91)-beat(clock,8.89,9.17,9.89,10.5)+beat(clock,11.46,11.88,12.26,12.83)
   a.yaw+=.26*watch-.37*room
   a.pitch-=.203*room+.052*curious+.034*rain
   a.roll+=.064*room-.046*curious
   a.eyes=a.eyes*(1-.97*room)+3.9*watch+2.8*room+11.1*rain-14.7*seek+4.23*scan*line
   a.down*=1-.98*Math.max(room,seek,rain)
   a.notice+=.51*rain+.43*curious+.44*seek-.41*smile
   a.smile+=.66*smile-.39*curious-.22*rain+.064*scan
   a.intent*=1-Math.max(seek,rain,room)
   a.round+=.63*curious
   a.parted+=.16*curious+.231*smile
   a.laugh+=.17*smile
   a.delight+=.52*smile+.18*watch
   a.close=Math.max(a.close,.09*smile*beat(clock,7.4,7.71,7.82,8.17))
 }
 if(seat?.site==='bed'){
   const {at,awake,recline}=seat
   a.doze=recline
   a.foldFin=(.753+.51*seat.turn)*smooth(recline,.17,.61)
   const soften=beat(at,4.95,5.27,6.02,6.66)
   a.down+=.29*soften
   a.intent+=.11*soften
   a.smile+=.27*beat(awake,.34,.6,.67,.98)*recline
   a.notice+=.49*beat(awake,.78,.88,.93,1)*recline
 }
 for(const k of ['down','notice','smile','delight','parted','laugh','round'])a[k]=sat(a[k])
}
