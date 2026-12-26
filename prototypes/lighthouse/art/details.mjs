import * as T from 'three'
import {PI,TAU,deg,cos,sin,random,V,mat,flat,draw,mesh,group,grid,arc,face,box,ball,tube,ring,cyl,line,shade,plane,batch,pass} from './kit.mjs'
// 以解析曲面做蓬松的边角、微褶和枕套滚边。
export function pillow(g,m,x,y,z,w,h,d,roll=.14,pitch=-.22){
  const p=group(g,x,y,z)
  function pos(u,v,side){
    const a=u*2-1,b=v*2-1,t=(1-a*a)*(1-b*b)
    const f=side*(.18+.82*Math.sqrt(t))*(1-.038*cos(u*34)*b*b-.04*sin(v*26)*a*a)
    return [a*w*.5*(.935+.065*(1-b*b)),b*h*.5*(.94+.06*(1-a*a)),d*.5*f]
  }
  for(const side of [-1,1])grid(p,m,20,16,(u,v)=>pos(side>0?u:1-u,v,side))
  const edge=[]
  for(let j=0;j<=39;j++){
    const t=j%10/10
    const [u,v]=j<10?[t,0]:j<20?[1,t]:j<30?[1-t,1]:[0,1-t]
    edge.push(pos(u,v,0))
  }
  edge.push(edge[0]);tube(p,m,edge,.005,44,5)
  p.rotation.set(pitch,0,roll)
  return p
}
export function fringe(g,m,x,y,z,width,n=16,drop=.1){
  for(let j=0;j<n;j++){
    const f=(j+.5)/n,a=x+(f-.5)*width,b=z+.008*sin(f*TAU*3)
    const o=random()*.016-.008
    const h=drop*(.75+.38*random())
    line(g,m,[a,y,b],[a+o,y-h,b+o*.69],.0035,.005,5)
    if(j%2===0)line(g,m,[a,y,b],[a-o*.68,y-h*.92,b+.005],.002,.002,4)
  }
}
export function knob(g,m,x,y,z,size=1){
  const o=group(g,x,y,z);o.scale.setScalar(size)
  const h=mesh(o,new T.SphereGeometry(.041,14,5,0,PI*2,0,PI/2),m.brass)
  h.scale.z=.79
  const arch=mesh(o,new T.TorusGeometry(.04,.003,5,14,PI),m.gold)
  arch.position.z=.005
  box(o,m.gold,0,.001,.016,.084,.006,.033,.002,1)
}
// 一头朝左的小鲸，横着从 58 到 342，竖着从 80 到 250。小画作和明信片上的邮票共用。
export function whale(c){
  const ellipse=(x,y,a,b,col)=>{c.fillStyle=col;c.beginPath();c.ellipse(x,y,a,b,0,0,TAU);c.fill()}
  c.fillStyle='#46699b';c.beginPath();c.moveTo(58,175)
  c.bezierCurveTo(57,80,155,102,207,149)
  c.bezierCurveTo(238,181,291,182,289,117)
  c.quadraticCurveTo(246,116,243,80);c.quadraticCurveTo(273,79,293,100)
  c.quadraticCurveTo(315,74,342,89);c.quadraticCurveTo(330,122,304,119)
  c.bezierCurveTo(320,249,99,268,58,175);c.fill()
  c.fillStyle='#fbefe0';c.beginPath();c.moveTo(58,175);c.quadraticCurveTo(161,204,260,205);c.quadraticCurveTo(134,277,58,175);c.fill()
  ellipse(107,156,7,8,'#17265c');ellipse(130,168,12,7,'#ef9e92')
}
// 小画作以独立画布绘制，用在夹绳、窗座画集、桌面稿纸和电脑屏幕上。
export function print(m,kind=0){
  m.prints??=[]
  if(m.prints[kind])return m.prints[kind]
  const map=draw(384,328,(c,w,h)=>{
    c.fillStyle='#fff3d9';c.fillRect(0,0,w,h)
    c.save();c.beginPath();c.rect(24,25,w-48,h-64);c.clip()
    const grad=c.createLinearGradient(0,0,0,310)
    const sun=kind===1
    ;[sun?'#877db3':'#90aeda',sun?'#ffbb82':'#fff3d5',sun?'#d69071':'#accadd','#5d87b0'].forEach((col,i)=>grad.addColorStop([0,.54,.55,1][i],col))
    c.fillStyle=grad;c.fillRect(0,0,w,h)
    const ellipse=(x,y,a,b,col)=>{c.fillStyle=col;c.beginPath();c.ellipse(x,y,a,b,0,0,TAU);c.fill()}
    const poly=(col,...pts)=>{c.fillStyle=col;c.beginPath();for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);c.fill()}
    if(kind===3||kind===4){
      c.fillStyle=kind===4?'#fff2d6':'#e4f0ef';c.fillRect(0,0,w,h)
      whale(c)
      c.fillStyle='#334771';c.beginPath();c.ellipse(183,197,33,14,.65,0,TAU);c.fill()
      for(let k=-1;k<=1;k++)ellipse(124+k*22,80+Math.abs(k)*10,6,9,'#71abc4')
    }else{
      for(let i=0;i<14;i++){
        const x=random()*w,y=95+random()*73
        poly('#706e9f78',x-108,173,x,y,x+126,173)
      }
      if(sun)ellipse(217,122,26,26,'#fff3bc')
      for(let i=0;i<190;i++){
        const y=170+random()*135,x=random()*w
        ellipse(x,y,random()*37,random()*3,sun&&Math.abs(x-217)<30?'#fff7bfc2':i%2?'#ffffe77f':'#243e7544')
      }
      if(kind===0){
        for(let i=0;i<16;i++)ellipse(95+i*13,181+random()*11,22+random()*35,17+random()*21,i%2?'#3d5872':'#546b4b')
        poly('#fff1c9',168,146,177,66,201,66,210,146)
        poly('#b64636',172,112,175,88,203,88,205,112);poly('#95424c',164,66,189,45,215,66)
        c.fillStyle='#373954';c.fillRect(174,66,30,9)
      }
      if(kind===2){
        poly('#fff9db',173,197,200,66,200,197);poly('#f6e2b7',207,112,264,194,207,194)
        poly('#39496b',132,198,272,198,254,217,150,217)
      }
    }
    for(let j=0;j<2500;j++)ellipse(random()*w,random()*h,random()*5,random()*2,j%2?'#fffce915':'#132b5310')
    c.restore()
  })
  return m.prints[kind]=mat(0xffffff,{map,side:T.DoubleSide})
}
export {books,pot,shelf} from './shelf.mjs'
export function point(g,x,y,z,color,power,range){
  const p=new T.PointLight(color,power,range,1.8)
  p.position.set(x,y,z);g.add(p);return p
}
