// 每个视角都是同一空间里的实相机。剖面只移除镜头所在侧墙段，手和布偶不参加裁剪。
import * as T from 'three'
import {layout as L} from './layout.mjs'
import {frameGarden} from './garden/view.mjs'
const clamp = T.MathUtils.clamp
const angle = a => Math.atan2(Math.sin(a),Math.cos(a))
const presets = {
  home:  [-.493,.753,-.218,-.253,.055,3.69,3.22,4.67],
  island:[0,.055,0,-.435,.158,22.49,15.64,19.94],
  garden:[-3.97,-1.46,-.78,-1.79,.56,5,3.04,4.33],
  cabinet:[-1.188,.766,1.842,3.887,.224,1.483,1.546,1.812],
  map:   [ .00, .31, .07,  .00,1.35,7.45,7.92,7.85],
  plush: [ .066,.662,2.046, 2.196,.093,2.11,1.746,1.63],
  desk:  [-1.625,.65,-.15,-3.87,.279,2.12,2.06,1.74],
  corridor: [0,.82,.04,2.02,.255,3.13,3.0,2.7],
  bed:   [1.19,.76,-.40, -.179,.179,2.45,2.29,2.37],
  window:[-.196,.732,-1.64,.613,.175,2.247,2.089,2.50],
  gaze:  [-.70,1.17,-.47,-.415,.032,3.451,3.56,4.63],
  lamp:  [-.684,1.08,-.48, .003,.073,3.593,3.65,4.69],
  // 她站在屋子中间看手机、捧平板给你看时的近景。
  device:[.46,.70,.12,-.253,.10,2.55,1.72,1.2],
  // 她捧着平板在屋里走，比全景近一点。
  stroll:[-.02,.70,.17,-.253,.072,3.30,2.42,3.10],
}
// 窄屏从屋内拍摄，避免视野撑到屋檐外。调整焦距时不改变海窗的真实太阳方向。
const narrow = {
  home: [-.194,.83,-.20,-.052,.128,2.705,3.52,3.90],
  window:[-.235,.728,-1.64,.586,.162,2.217,2.115,1.88],
  lamp: [-.59,1.08,-.42,.01,.084,2.9,3.57,3.88],
  gaze: [-.554,1.14,-.43,-.242,.065,2.92,3.53,4.48],
}
// 站在柜子前、床边碰东西时的近景，跟着她手上的事走。前一个数是第几秒，两个机位之间顺着绕过去。
// 这几个机位贴着墙，照镜头在哪、看哪、视角多大来写，换成上面那样的八个数。
function eye(x,y,z,tx,ty,tz,fov,w=1.1){
  const d=[x-tx,y-ty,z-tz],r=Math.hypot(...d),h=2*r*Math.tan(fov*Math.PI/360)
  return [tx,ty,tz,Math.atan2(d[0],d[2]),Math.asin(d[1]/r),r,h,h*w]
}
const closeUps={
  // 先看得见墙上那张和匣子里这张画着同一头鲸，拿到面前时绕到她右前方看脸，举起来比的时候再绕回来一点。
  artwork:(()=>{
    const both=eye(-2.35,.95,.42,-1.76,.71,1.49,41),read=eye(-2.5,.91,.90,-1.71,.715,1.44,43),compare=eye(-2.44,.93,.66,-1.77,.74,1.47,42)
    return [[0,both],[1.9,both],[3.9,read],[8.3,read],[9.9,compare],[12,compare]]
  })(),
  // 她、手里的绳头、里头的灯都在画面里，灯变的那一下看得清是她拉的。
  bedLight:[[0,eye(.95,1.05,1.0,1.35,.92,-.85,43,1.28)]],
  // 她的侧脸、按着铜帽的手和星星都看得见。
  starLight:[[0,eye(-1.75,1.05,1.5,-1.0,.74,2.0,60)]],
}
function closeUp(shots,age){
  const i=shots.findLastIndex(([t])=>t<=age)
  if(i<0||i===shots.length-1)return shots[Math.max(0,i)][1]
  const [a,p]=shots[i],[b,q]=shots[i+1],k=T.MathUtils.smoothstep(age,a,b)
  return p.map((v,j)=>v+(q[j]-v)*k)
}
// 只在原先可能切到近墙陈设的角度判断遮挡。用软墩外沿和鲸背高度围成圆柱，
// 检查视线到站立腰际是否经过该轮廓。留出衣料宽度和恢复余量，防止擦边反复跳变。
function clipsPlush(state,pos,previous) {
  if(state.interaction==='plush'||pos.z<=2.02||pos.y>=3.8||Math.abs(pos.x-L.plush.x)>=3.4)return false
  const dx=pos.x-state.x,dz=pos.z-state.z
  const px=L.plush.x-state.x,pz=L.plush.z-state.z
  const t=clamp((px*dx+pz*dz)/(dx*dx+dz*dz+1e-8),0,1)
  const margin=previous ? .048 : 0
  return Math.hypot(px-dx*t,pz-dz*t)<L.plush.outer+.025+margin &&
    .486*(1-t)+pos.y*t<L.contact.plush.top[1]+margin
}
export function studioCamera(camera,segments,registrations,island) {
  // 室内实物先写入深度。岛岸仍然整组绘制，让显卡跳过藏在室内背后的像素着色。
  const cliffs=[]
  island?.traverse(o=>{
    const m=o.material
    if(o.isMesh&&!o.castShadow&&!o.renderOrder&&m.depthWrite&&m.depthTest&&!m.transparent&&!m.alphaTest)cliffs.push(o)
  })
  const nearWall=registrations.filter(x=>['bed','plush','desk','stool','lamp'].includes(x.key))
  // 书桌上方绿植位于近景弧线上。与所在的搁板一起从取景范围移走。
  for(const s of segments) if(!s.roof && Math.abs(s.azimuth+Math.PI/2)<1e-5) s.object.userData.cutDesk=true
  const cabinet=registrations.find(r=>r.key==='orb')?.object.parent
  const outside=registrations.filter(x=>x.key==='exterior')
  const fixed=registrations.filter(x=>x.key!=='exterior'&&x.key!=='floor')
  for(const {object} of outside)object.visible=false
  let external=false,shell=false,inside=true,plushCut=false
  let mode='home' ,pose=presets.home.slice(),custom=null,zoom=1,initialized=false
  let transition=null,closeMix=0,reading=0,lying=0
  function go(name) {
    if(mode===name) return
    plushCut=false
    const garden=mode==='garden'||name==='garden'
    const crossing=external||shell||name==='island'||name==='garden'
    external=name==='island'||name==='garden'
    const arc=Math.abs(angle(presets[name][3]-pose[3]))
    transition={start:pose.slice(),elapsed:0,crossing,garden,duration:(external||shell?1.57:.62)+arc*.43}
    mode=name;custom=null;zoom=1
  }
  function adjust(dx,dy,scale=1) {
    if(mode==='garden'){
      if(scale>1&&zoom*scale>1.29){go('island');return}
      custom??=presets.garden.slice()
      custom[3]=clamp(custom[3]+dx,presets.garden[3]-.33,presets.garden[3]+.33)
      custom[4]=clamp(custom[4]+dy,.39,.81)
      zoom=clamp(zoom*scale,.84,1.29)
      return
    }
    if(external && scale<1 && zoom<=.227 && pose[5]<5.22) {go('home');return}
    if(!external && !transition?.crossing && scale>1 && pose[5]*scale>6.20 && pose[4]<.51){go('island');return}
    if (!custom) {
      // 跨越塔壁期间将拖动和缩放作用在目的机位。保留进出过程，不能停在壳体开关的半途。
      if(transition?.crossing)custom=presets[mode].slice()
      else {transition=null;custom=pose.slice()}
      zoom=1;mode='manual'
    }
    custom[3]+=dx
    custom[4]=clamp(custom[4]+dy,.034,1.47)
    zoom=clamp(zoom*scale,external?.226:.49,1.75)
    if(external){
      custom[0]=custom[2]=0;custom[1]=.055+.95*(1-T.MathUtils.smoothstep(zoom,.225,.614))
      custom[4]=clamp(custom[4],.037,1.47)
      custom[5]=22.49;custom[6]=15.64;custom[7]=19.94
    }
  }
  function frame(dt,aspect,state,deskAge=0,height=640) {
    const target = (custom ?? presets[mode]).slice()
    if (!custom && narrow[mode]) {
      const k=1-T.MathUtils.smoothstep(aspect,.69,1.04)
      for(let j=0;j<8;j++) target[j]+=(narrow[mode][j]-target[j])*k
    }
    if(mode!=='desk') closeMix=0
    else {
      const close=[-2.027,.663,.008,-1.298,.335,1.61,1.03,.870]
      const desired=T.MathUtils.smoothstep(deskAge,3.14,6.69)*(1-T.MathUtils.smoothstep(deskAge,12.64,15.75))
      closeMix = Math.max(desired,closeMix-dt*.54)
      const k=closeMix
      for(let j=0;j<8;j++) target[j]+=(close[j]-target[j])*k
      target[4]+=.483*Math.sin(k*Math.PI)
    }
    function compose(mix,view){
      for(let j=0;j<8;j++)target[j]+=(j===3?angle(view[j]-target[j]):view[j]-target[j])*mix
    }
    // 让身体先落稳，再跟着视线靠近书页或枕头。用户手动绕看时不再追镜。
    if(mode==='window'&&!state.atWindow) {
      const wider=[-.22,.73,-1.33,.31,.178,2.8,2.71,2.64]
      compose(1,wider)
    }
    if(mode==='window'&&state.atWindow){
      const settle=1-T.MathUtils.smoothstep(state.age,.44,2.7)
      compose(settle,[-.22,.73,-1.33,.31,.178,2.8,2.71,2.64])
    }
    if((mode==='cabinet'||mode==='bed'&&closeUps[state.variant])&&state.variant){
      const shots=closeUps[state.variant],close=shots?closeUp(shots,state.inspectAge):[-1.198,.791,1.882,3.991,.234,1.31,1.146,1.37]
      const over=state.inspectFor??4.4
      const k=T.MathUtils.smoothstep(state.inspectAge,0,.84)*(1-T.MathUtils.smoothstep(state.inspectAge,over-1.19,over-.01))
      compose(k,close)
    }
    if(mode!=='window')reading=0
    else{
      const goal=state.atWindow&&!state.returning?T.MathUtils.smoothstep(state.age,2.56,8.17):0
      reading+=T.MathUtils.clamp(goal-reading,-dt*.31,.37*dt)
      compose(reading,[-.359,.658,-2.031,.452,.159,1.979,1.772,1.73])
    }
    if(mode!=='bed')lying=0
    else{
      const goal=state.atBed&&!state.returning?T.MathUtils.smoothstep(state.age,2.91,8.32):0
      lying+=T.MathUtils.clamp(goal-lying,-dt*.27,.37*dt)
      compose(lying,[1.969,.521,-.155,-1.451,.369,2.044,1.552,2.16])
    }
    if(mode==='window'&&state.atWindow&&!state.returning){
      // 抬腿时让镜头略向侧面移，坐定再对准书和她抬头所看的窗湾。
      const lift=T.MathUtils.smoothstep(state.age,1.86,4)*(1-T.MathUtils.smoothstep(state.age,5.9,8.16))
      target[3]-=.39*lift;target[4]+=.094*lift
      target[6]+=.067*lift
    }
    // 离席后朝房间中央迈步。自动取景给脚下的按钮栏留空，用户接手镜头后保留原来的绕看与缩放。
    if(!custom && state.returning && mode===state.site && (mode==='bed'||mode==='window')){
      const bed=mode==='bed'
      const standing=1-(bed?lying:reading)
      target[1]-=(bed?.094:.115)*standing
      target[6]+=(bed?.32:.42)*standing
    }
    if(mode==='desk' && !custom){
      // 画凳边走动时靠近镜头。角色坐稳前缓缓恢复原位，特写和手动机位保持原有构图。
      const rise=state.returning||!state.atDesk?1:1-T.MathUtils.smoothstep(state.age,1.55,2.72)
      const k=rise*(1-closeMix)*T.MathUtils.smoothstep(aspect,.57,.84)
      target[0]+=.17*k
      target[2]-=.13*k
      target[1]-=.111*k
      target[6]+=.39*k
    }
    if(mode==='corridor') {
      target[0]=state.x*.78-.1
      target[2]=state.z*.61+.015
      target[3]=.637+1.233*T.MathUtils.smoothstep(state.z,-.64,1.29)
      target[5]=2.63
    }
    if(mode==='stroll') {
      target[0]+=state.x*.72
      target[2]+=state.z*.62
    }
    if(mode==='home') {
      // 靠近前门时沿视线抬高并后退，给靠画面下方的脚尖留出空间。
      const near=T.MathUtils.smoothstep(state.z,.18,1.83)
      target[2]+=near*1.17
      target[0]+=state.x*(.16*near+.26*T.MathUtils.smoothstep(Math.abs(state.x),.62,1.56))
      target[4]+=.146*near
    }
    if(custom && mode!=='garden') {
      // 近距离绕看时，把人物带回画面中心。远景保留用户选择的观察中心。
      const follow=external||target[5]>6.3?0:T.MathUtils.smoothstep(Math.hypot(target[0]-state.x,target[2]-state.z),.33,1.1)
      target[0]+=(state.x-target[0])*follow
      target[2]+=(state.z-target[2])*follow
      target[5]*=zoom
      target[6]*=zoom
      target[7]*=zoom
      // 桌边特写缩放优先缩小视场，避免镜头进入桌上黄铜灯、笔筒或手臂。
      if(state.atDesk&&!external) {
        target[5]=Math.max(target[5],1.23)
        target[4]=Math.max(target[4],.216)
      }
    }
    if(mode==='garden')frameGarden(target,aspect,height,zoom)
    const blend = !initialized ? 1 : 1-Math.exp(-Math.min(.16,dt)*(custom?22:4.25))
    initialized=true
    if(transition) {
      transition.elapsed+=dt
      const {elapsed,duration,start}=transition
      const t=T.MathUtils.smoothstep(elapsed,0,duration)
      if(custom && transition.crossing) {
        // 从当前机位接着走剩下的缓动，避免新终点越过原起点背面时整条弧突然反向。
        // 临近结束的手势也分帧消化，持续转向时保持可控。
        const prev=T.MathUtils.smoothstep(elapsed-dt,0,duration)
        const k=prev===1?blend:Math.min(blend,(t-prev)/(1-prev))
        for(let i=0;i<8;i++) pose[i]+=i===3?clamp(angle(target[i]-pose[i])*k,-4*dt,4*dt):(target[i]-pose[i])*k
        if(t===1 && Math.abs(angle(target[3]-pose[3]))<.001)transition=null
      }else{
        for(let i=0;i<8;i++) pose[i]=start[i]+(i===3?angle(target[i]-start[i]):target[i]-start[i])*t
        if(elapsed>=duration) transition=null
      }
    } else {
      for(let i=0;i<8;i++) pose[i]+=(i===3?angle(target[i]-pose[i]):target[i]-pose[i])*blend
    }
    const [x,y,z,yaw,pitch,r,h,w]=pose
    const dx=Math.sin(yaw),dz=Math.cos(yaw)
    camera.position.set(x+dx*r*Math.cos(pitch), y+Math.sin(pitch)*r, z+dz*r*Math.cos(pitch))
    camera.aspect = aspect
    camera.fov = 2*Math.atan(Math.max(h,w/aspect)/(2*r))*180/Math.PI
    camera.lookAt(x,y,z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    const pos=camera.position
    // 菜地的注视点也在移动，不能再用镜头至注视点的距离判断是否出塔。
    const beyond=transition?.garden?Math.hypot(pos.x,pos.z)>4.9:r>9.04
    const far=outside.length>0 && (external ? !transition||beyond||shell : !!transition&&shell&&beyond)
    // 远景岸边与水线有共面接缝，岛外、俯看、转场和自由绕看都保持原顺序。
    const order=!far&&!external&&!transition&&(mode==='home'||mode==='desk'||mode==='window')?1:0
    for(const o of cliffs)o.renderOrder=order
    if(shell!==far){
      shell=far
      for(const {object} of outside)object.visible=far
    }
    // 海窗的两端各占 38°。只在目光能穿过窗洞或床头舷窗时向外保留真实室内。
    const radial=Math.hypot(pos.x,pos.z)
    const seeBay=-pos.z*.788+Math.abs(pos.x)*.616>2.57 && -pos.z>-.654*radial
    const seePort=.963*pos.x-.27*pos.z>2.61 && pos.x>.22*radial
    const showInterior=!shell || (seeBay || seePort)
    if(inside!==showInterior){
      inside=showInterior
      for(const {object} of fixed)object.visible=inside
    }
    if(shell){
      plushCut=false
      // 切入塔外相机时也恢复此前在剖面中被切走的内置部件。
      if(inside)for(const {object} of fixed)object.visible=true
      for(const {object} of segments)object.visible=inside || object.name.includes('外廊护栏')
      return
    }
    // 墙的内面离屋子中心 2.74 米。贴着墙的近景还在屋里，身后那面墙留着，不然画面边上会露出海。
    const edge=closeUps[state.variant]&&(mode==='cabinet'||mode==='bed')?2.7:2.52
    for(const {object,azimuth,roof} of segments) {
      const side=Math.sin(azimuth)*pos.x+Math.cos(azimuth)*pos.z
      const front = (object.userData.cutDesk && (pos.x< -2.02 || (mode==="desk" && closeMix>.13))) || side>edge || (side>2.06 && Math.abs(azimuth)>3 && Math.hypot(pos.x,pos.z)>2.67)
      // 她在柜子跟前做事时柜子一直留着。拉床头灯时用不着它，从外头看总镜头时不该冒出来挡着。
      if(object===cabinet&&state.interaction==='notice'&&state.variant!=='bedLight'&&!state.leaving){object.visible=true;continue}
      object.visible = roof ? !(pos.y>2.52 || pitch>.6 || (front && pos.y>2.05)) : !front
    }
    // 只剖切挡在镜头前的闲置陈设。动作、收手与离席期间，互动双方使用同一深度测试。
    plushCut=clipsPlush(state,pos,plushCut)
    // using 是她正要去拿、去放东西的那件家具，不能这时候切走。
    const drawing=state.atDesk || state.interaction==='desk' || state.using==='desk' || Math.hypot(state.x-L.spots.desk.x,state.z-L.spots.desk.z)<.16
    for(const {object,key} of nearWall) {
      let hidden=false
      if(key==='bed') hidden=state.variant!=='bedLight' && !state.atBed && state.interaction!=='bed' && state.using!=='bed' && pos.x>1.31 && Math.abs(pos.z)<3.72 && pos.y<3.7 && Math.cos(yaw)<.94
      if(key==='plush') hidden=plushCut
      if(key==='desk'||key==='stool'||key==='lamp') hidden=!drawing && pos.x< -2.28 && pos.y<3 && mode!=='gaze' && mode!=='desk'
      object.visible=!hidden
    }
  }
  return {go,adjust,frame,get outside(){return external},get shell(){return shell},get interior(){return inside},get mode(){return mode},get pose(){return pose.slice()}}
}
