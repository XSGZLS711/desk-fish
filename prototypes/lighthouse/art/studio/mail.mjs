// 柜子上的信匣和里面那张明信片。原件摆得靠墙，信插在信封后头，她站在柜子前够不着、也抽不出来。
// 整只匣子往柜沿挪十厘米，明信片换到信封前面，右边朝外斜出来一点，好捏。单独留着，不和柜子并在一起，她拿得走，也点得到。
// 原件里信封和明信片都悬在半空，匣子是空的。底下垫两摞平放的旧信，后头再插一排，两样才有地方立、有地方靠。
import * as T from 'three'
import {draw,mat} from '../kit.mjs'
import {whale} from '../details.mjs'
const {sin,cos,PI}=Math
export const slot={at:[.046,.110,.014],tilt:-.276,turn:-.2,roll:.03}
const nearer=.103,floor=.0155,thick=.0041
// 每封信歪一点点，数都是定好的，每次打开都一样。
const askew=i=>Math.sin(i*2.399+.7)
function fill(box,fold,kraft){
  function add(i,{x,y,z,tilt,turn=0,roll=0,size=1}){
    // 入场后会按材质合并，合并时直接改几何，所以每封都要有自己的一份。
    const old=fold.clone();old.geometry=fold.geometry.clone()
    if(i%3===1)old.material=kraft
    old.position.set(x,y,z)
    old.rotation.set(tilt,turn,roll,'YXZ')
    old.scale.set(size,size,1)
    box.add(old)
  }
  for(const [x,n,seed] of [[-.067,9,0],[.067,9,20]])for(let i=0;i<n;i++)
    add(i+seed,{x:x+.0025*askew(i+seed),y:floor+thick*(i+.5),z:.001*askew(i+seed+5),tilt:-Math.PI/2,turn:.025*askew(i+seed+9),size:.86})
  const top=floor+thick*9
  for(let i=0;i<6;i++){
    const tilt=-.215-.004*i,size=.93+.05*askew(i+40),half=.0525*size
    add(i+40,{x:-.050+.012*askew(i+44),y:top+half*Math.cos(tilt),z:-.0095-.0052*i+half*Math.sin(tilt),tilt,roll:.02*askew(i+47),size})
  }
}
// 明信片背面：左边写着几行字，右边是收信地址和一张小鲸邮票，盖了邮戳。她拿着看的时候，朝着镜头的是这一面。
const message=[[.07,.45],[.07,.48],[.07,.47],[.07,.33],[.12,.48],[.07,.46],[.07,.29]],address=[.86,.92,.78]
function written(){
  return draw(640,456,(c,w,h)=>{
    const ring=(x,y,r,a=0,b=PI*2)=>{c.beginPath();c.arc(x,y,r,a,b)}
    // 一行字：词和词之间断开，高高低低各不一样。
    const hand=(x,y,to,seed)=>{
      let gap=.055*w+.02*w*sin(seed*2.7)
      for(let from=x,n=0;from<to-5;n++){
        const end=Math.min(to,from+gap)
        c.beginPath()
        for(let q=from;q<=end;q+=1.3){const k=q*.44+seed*3;c.lineTo(q+3.6*cos(k),y-6.6*sin(k)*(.66+.34*sin(q*.093+seed+n)))}
        c.stroke()
        from=end+9;gap=.045*w+.028*w*sin(seed*1.9+n*2.3)
      }
    }
    c.fillStyle='#fbf2df';c.fillRect(0,0,w,h)
    c.strokeStyle='#cdb98f';c.lineWidth=2.4
    c.beginPath();c.moveTo(.535*w,.16*h);c.lineTo(.535*w,.93*h);c.stroke()
    for(let i=0;i<3;i++){c.beginPath();c.moveTo(.58*w,(.63+.135*i)*h);c.lineTo(.945*w,(.63+.135*i)*h);c.stroke()}
    c.strokeStyle='#2c4a8c';c.lineWidth=3.4;c.lineJoin=c.lineCap='round'
    message.forEach(([a,b],i)=>hand(a*w,(.17+.117*i)*h,b*w,i+1))
    address.forEach((b,i)=>hand(.59*w,(.602+.135*i)*h,b*w,i+11))
    // 邮票：齿孔一圈，里面一头小鲸。
    const x=.772*w,y=.075*h,a=.17*w,b=.355*h
    c.fillStyle='#fffdf6';c.fillRect(x,y,a,b)
    c.fillStyle='#fbf2df'
    for(let i=0;i<=9;i++)for(const edge of [y,y+b]){ring(x+i*a/9,edge,4.2);c.fill()}
    for(let i=0;i<=12;i++)for(const edge of [x,x+a]){ring(edge,y+i*b/12,4.2);c.fill()}
    c.fillStyle='#cfe3ee';c.fillRect(x+11,y+11,a-22,b-22)
    c.fillStyle='#7fa9cd';c.fillRect(x+11,y+.70*b,a-22,.30*b-11)
    c.fillStyle='#ffd98e';ring(x+.30*a,y+.25*b,.10*a);c.fill()
    c.save();c.translate(x+.02*a,y+.21*b);c.scale(.262,.262);whale(c);c.restore()
    // 邮戳压着邮票的一角，右边拖三道波纹。
    c.strokeStyle='#4d4a63b8';c.lineWidth=3
    const u=.70*w,v=.245*h
    for(const r of [44,30]){ring(u,v,r);c.stroke()}
    for(let i=0;i<20;i++){const t=i*PI/10;c.beginPath();c.moveTo(u+34*cos(t),v+34*sin(t));c.lineTo(u+39*cos(t),v+39*sin(t));c.stroke()}
    c.beginPath();c.moveTo(u-20,v);c.lineTo(u+20,v);c.stroke()
    for(let i=-1;i<2;i++){c.beginPath();for(let q=0;q<=118;q+=4)c.lineTo(u+46+q,v+i*15+4.5*sin(q*.16));c.stroke()}
  })
}
export function openMail(part,root){
  const box=part(root,'tower_Postbox'),letter=part(root,'tower_Letter'),envelope=part(root,'tower_Envelope')
  box.translateZ(nearer)
  envelope.position.set(-.047,.104,-.014)
  envelope.rotation.set(-.2,0,.03,'YXZ')
  fill(box,part(envelope,'tower_Fold'),part(letter,'tower_Backing_004').material)
  letter.position.set(...slot.at)
  letter.rotation.set(slot.tilt,slot.turn,slot.roll,'YXZ')
  letter.userData.keep=true
  const back=new T.Mesh(new T.PlaneGeometry(.1552,.1102),mat(0xffffff,{map:written(),roughness:.82}))
  back.name='tower_Message'
  back.position.z=-.0039;back.rotation.y=PI
  letter.add(back)
  // 墙上和它画着同一幅的那张，换到她站在匣子前正对着的位置，一抬头就比得上。
  const [ahead,beside]=['tower_Illustration','tower_Illustration_002'].map(name=>part(root,name))
  const picture=ahead.material
  ahead.material=beside.material
  beside.material=picture
  return letter
}
