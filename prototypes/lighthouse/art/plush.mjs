// 海蓝绒鲸。头顶高度同时用于角色手掌解算与受力形变，腹面沿软墩压平。
import * as T from 'three'
import {PI,TAU,cos,sin,V,group,grid,ball,mat,flat,tube,line,batch,pass} from './kit.mjs'

const angle=Math.atan2(.907,-.42),C=cos(angle),S=sin(angle)
const X=-.054,Z=-.016,M=.983
const A=.174,B=.137,Y=.117,H=.153
const clamp=x=>Math.max(0,Math.min(1,x))
// 一掌按到底：整只陷进软墩 SUNK 米，身子压扁 FLAT 成、往四周鼓开 WIDE 成，掌心底下再凹 HOLLOW 米。
const SUNK=.009,FLAT=.055,WIDE=.032,HOLLOW=.019
const dent=t=>clamp(t)*SUNK
const force=t=>1-clamp(t)*FLAT
/** 压到 t 成时，整只往下沉多少 down，高、宽各是原来的几成。松手弹过头时 t 是负的，身子反而长高一点。 */
export const squashed=t=>({down:dent(t),tall:1-FLAT*t,wide:1+WIDE*t})
export function velvet(x,z,y){
 const r=Math.sqrt((x*x+z*z))
 const crown=T.MathUtils.smoothstep(y,.204,.245)
 const center=Math.exp(-((r/.076)**3))
 const rim=Math.exp(-(((r-.128)/.022)**2))
 return crown*(-HOLLOW*center+.0018*rim)
}
export function backAt(point,layout,touch=0){
  const {down,tall,wide}=squashed(clamp(touch)),p=layout.plush,x=(point.x-p.x-X)/wide,z=(point.z-p.z-Z)/wide
  const a=C*x-S*z,b=S*x+C*z,f=1-(a/A)**2-(b/B)**2
  if(f<0)return null
  const y=Y+H*Math.sqrt(f)
  return p.y-down+tall*y+clamp(touch)*velvet(a,b,y)
}
// 用两股交错的绒线和随机短纤维生成小块重复织物，自身不依赖浏览器图像。
function knit(){
  const n=96,data=new Uint8Array(n*n*4)
  let seed=739
  for(let i=0;i<n*n;i++){
    seed=(1664525*seed+1013904223)>>>0
    const u=i%n*TAU/8,v=Math.floor(i/n)*TAU/8
    const fiber=.41*cos(u)+.30*cos(2*v+2*cos(u))+.7*(seed/4294967296-.5)
    data.fill(192+49*fiber,i*4,i*4+3);data[4*i+3]=255
  }
  const t=new T.DataTexture(data,n,n)
  t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter
  t.minFilter=T.LinearMipMapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true
  return t
}
function belly(x,z){
  return .057*(Math.sqrt(Math.max(0,1-((C*x+S*z+X)**2+(-S*x+C*z+Z)**2)/.226**2))-1)
}
function surface(a,b,d=0){
  const v=Math.abs(b)>=PI/2?0:cos(b)
  const x=(A+d)*cos(a)*v,z=(B+d)*sin(a)*v
  const y=Y+(H+d)*sin(b)
  return [x,Math.max(y,belly(x,z)-.002),z]
}
const border=a=>-.407+.20*cos(a-M)+.041*cos(2*(a-M))
const arc=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n))
function contact(root){
  const material=flat(0x2b1726,{transparent:true,depthWrite:false,vertexColors:true})
  const o=pass(grid(root,material,48,8,(u,v)=>{
    const x=-.018+.149*cos(TAU*u)*v,z=-.014+.117*sin(TAU*u)*v
    return [x,belly(x,z)+.001,z]
  }))
  material.side=T.DoubleSide
  const uv=o.geometry.attributes.uv,colors=[]
  for(let i=0;i<uv.count;i++)colors.push(1,1,1,.64*(1-T.MathUtils.smoothstep(uv.getY(i),.39,1)))
  o.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  o.name='鲸腹接触影'
}
function hide(g,{blue,cream,rib,thread}){
  // 围绕竖轴两片裁片，中间滚边。腹线顺绒布向两侧展开。
  for(const upper of [true,false]){
    const o=grid(g,upper?blue:cream,120,upper?28:18,(u,v)=>{
      const a=u*TAU,h=border(a)
      const b=upper?PI/2*(1-v)+h*v:h*(1-v)-v*PI/2
      return surface(a,b,upper?0:.0019*cos(30*(a-M))*sin(v*PI))
    },18,upper?4.8:3.5)
    o.name=upper?'鲸背':'鲸腹'
    const {normal:n,position:p}=o.geometry.attributes,k=upper?29:19
    for(let j=0;j<k;j++){
      const v=V().fromBufferAttribute(n,j).add(V().fromBufferAttribute(n,j+120*k)).normalize()
      n.setXYZ(j,...v);n.setXYZ(j+120*k,...v)
    }
    for(let i=0;i<p.count;i+=k)n.setXYZ(upper?i:i+k-1,0,upper?1:-1,0)
  }
  tube(g,thread,arc(80,t=>surface(TAU*t,border(TAU*t),.0001)),.0014,92,6)
  for(let i=0;i<30;i++){
    const a=M+TAU*i/30
    tube(g,rib,arc(9,v=>surface(a,border(a)*(1-v)-v*.918,.0016*sin(v*PI))),.0013,11,6)
  }
}
// 贴补缝在曲面上，每颗星和外圈断针随鲸背一起变形。
function patch(g,{yellow,gold,cream},side){
  const pos=(a,r=1,h=.0038)=>{
    const radius=(.034+.008*cos(5*a)-.0015*cos(10*a))*r
    return surface(side*(2.065-radius*sin(a-.2)/.165),.106+radius*cos(a-.2)/.153,h)
  }
  const p=grid(g,yellow,56,6,(u,v)=>pos(side*u*TAU,v,.003+.003*cos(v*PI/2)),2,1.5)
  p.material.side=T.DoubleSide
  tube(g,gold,arc(55,u=>pos(TAU*u)),.0015,60,5)
  for(let j=0;j<20;j++){
    const a=j*TAU/20+.081
    line(g,j%3?cream:gold,pos(a-.065,.88,.0054),pos(a+.067,.87,.0054),.00115,.001,5)
    if(j%2===1)line(g,gold,pos(a-.04,.95,.005),pos(a+.1,1.23,.001),.0012,.0012,5)
  }
}
function mask(g,{eye,spark,edge},side){
  const a=M+side*.488,b=.081
  const bulb=group(g,...surface(a,b,.0016))
  bulb.rotation.y=Math.atan2(B*cos(a),A*sin(a))
  ball(bulb,eye,0,0,0,.0143,.0157,.0102,22)
  ball(bulb,spark,-.005,.0056,.0092,.0044,.0044,.0023,10)
  ball(bulb,spark,.0055,-.0035,.0096,.0019,.0019,.0013,8)
  const smile=t=>surface(a+(t-.5)*.255,b-.016+.054*sin(PI*t),.002)
  const shut=tube(g,eye,arc(9,smile),.0029,13,6)
  shut.userData.keep=true
  tube(g,edge,arc(30,t=>surface(M+side*.249*t,.002-.043*sin(PI*t)+.037*t*t,.0025)),.0029,22,7)
  batch(bulb)
  return f=>{
    bulb.scale.y=Math.max(.03,1-f)
    bulb.visible=f<.9;shut.visible=f>.69
  }
}
// 鳍与尾鳍由沿中轴渐缩的环截面合拢。滚边沿两侧接缝绕一周。
function paddle(g,m,edge,path,width,depth){
  const frame=new T.CatmullRomCurve3(path.map(a=>V(...a)))
  const section=(u,v)=>{
    const c=frame.getPoint(u),t=frame.getTangent(u)
    const s=V(0,0,1).cross(t).normalize(),d=t.clone().cross(s)
    const l=Math.pow(Math.max(0,sin(u*PI)),.62)*(.78+.38*u)
    return c.addScaledVector(s,l*width*cos(v)).addScaledVector(d,l*depth*sin(v)).toArray()
  }
  grid(g,m,19,16,(u,v)=>section(u,-v*TAU),3,2)
  tube(g,edge,[...arc(12,t=>section(t,0)),...arc(12,t=>section(1-t,PI)).slice(1)],.00137,24,5)
}
function flippers(g,{blue,dark,thread},s){
  const fin=group(g,-.049,Y-.048,s*.117)
  fin.scale.setScalar(.816)
  paddle(fin,dark,thread,[[.025,.004,-s*.014],[-.012,-.008,s*.019],[-.06,-.039,s*.026],[-.09,-.041,s*.019]],.025,.0125)
  batch(fin)
  return f=>{fin.rotation.x=-s*f*.37;fin.rotation.z=f*.67}
}
function flukes(g,{blue,thread,dark}){
  const tail=group(g,-.102,.076,.043)
  tail.scale.set(.824,.86,.91)
  // 卷尾的前端一半收进后腰，侧面转向两片分开的尾翼。
  const stem=(u,v)=>{
    const a=PI*.55*u,r=.068-.047*u+.006*sin(u*TAU)
    return [-.106*sin(a)-sin(a)*r*cos(v),.019+.112*(1-cos(a))-cos(a)*r*cos(v),sin(v)*r*1.094]
  }
  grid(tail,blue,17,24,(u,v)=>stem(u,-v*TAU),4,6)
  for(const side of [1,-1]){
    tube(tail,thread,arc(16,u=>stem(u,side*PI/2)),.0015,17,5)
    paddle(tail,side===1?blue:dark,thread,[[-.101,.116,0],[-.107+side*.027,.148,side*.012],[-.113+side*.048,.17,side*.027],[-.112+side*.057,.191+side*.008,side*.049]],.027,.017)
  }
  batch(tail)
  return f=>{tail.rotation.x=f*.35;tail.rotation.z=.23*f+.088;tail.rotation.y=.84+f*.25}
}
export function createPlush({layout}){
  const root=new T.Group(),p=layout.plush,t=knit()
  root.position.set(p.x+X,p.y,p.z+Z);root.rotation.y=angle
  root.name='WelcomingWhale'
  const felt=color=>mat(color,{map:t,bumpMap:t,bumpScale:.006,roughness:.93})
  const m={blue:felt(0x6186d5),cream:felt(0xfff6de),rib:mat(0xedc5a2),yellow:felt(0xffb947),gold:mat(0xdc7d22),thread:mat(0x6585bf),edge:mat(0x192541),dark:felt(0x4d69ae),eye:mat(0x100e1f,{roughness:.15,metalness:.16}),spark:flat(0xfff5d6)}
  const body=group(root)
  hide(body,m);contact(root)
  const eyes=[],fins=[]
  for(const side of [-1,1]){
    patch(body,m,side);eyes.push(mask(body,m,side));fins.push(flippers(body,m,side))
  }
  const tail=flukes(body,m)
  batch(body)
  let touch=0
  root.userData.backAt=point=>backAt(point,layout,touch)
  function update({time=0,pose}){
    touch=clamp(pose?.touch??0)
    root.position.y=p.y-dent(touch)
    body.scale.y=force(touch)
    const phase=time%4.87
    const blink=clamp(1-Math.abs(phase-2.59)*8.7)
    const happy=T.MathUtils.smoothstep(touch,.27,.78)
    for(const eye of eyes)eye(Math.max(blink,happy))
    for(const fin of fins)fin((.075+.71*happy)*(.5+.5*sin(time*8.1))+.13*happy)
    tail(.101*sin(time*2.37)+happy*(.24+.69*sin(time*10.64-.87)))
    root.updateMatrixWorld()
  }
  update({})
  return {root,update}
}
