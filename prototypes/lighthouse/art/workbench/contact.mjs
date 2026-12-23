// 同一张低频接触影覆盖不移动的小物，按桌面弧度裁边，避开灯光投射与点选。
import * as T from 'three'
import {PI,TAU,sin,cos,draw,flat,mesh} from '../kit.mjs'
import {papers,nib} from './papers.mjs'
// 这张影子按桌子自己的坐标画，和 papers.mjs 里的差一个平移，前后也相反。
const onBench=({x,z})=>[x+.06,.304-z]
export function tableContact(g,h){
  const map=draw(2048,768,(c,w,d)=>{
    const s=w/2.128
    c.translate(w/2,.630*s)
    c.beginPath()
    for(let i=0;i<=80;i++){
      const x=2.128*(i/80-.5)
      c.lineTo(x*s,(-.617+.305*(x/1.064)**2)*s)
    }
    for(let i=80;i>=0;i--){
      const x=2.128*(i/80-.5)
      c.lineTo(x*s,(-.007+.165*sin(PI*x/2.128)**2)*s)
    }
    c.closePath();c.clip()
    function ink(x,z,t,blur,alpha,fn){
      c.save();c.translate(x*s,z*s);c.rotate(-t)
      c.fillStyle='#201221';c.globalAlpha=alpha;c.filter='blur('+blur*s+'px)'
      c.beginPath();fn();c.fill();c.restore()
    }
    const disc=(x,z,r,k=1)=>{
      for(const [radius,b,a] of [[r*1.04,.012,.32],[r,.0031,.48]])ink(x,z,0,b*k,a,()=>c.arc(0,0,radius*s,0,TAU))
    }
    disc(-.76,-.225,.139)
    disc(.485,-.265,.046);disc(.731,-.265,.039)
    disc(.964,-.177,.045);disc(...onBench(nib),.029,.6)
    for(const [blur,alpha] of [[.008,.36],[.002,.45]]){
      ink(-.379,-.285,.19,blur,alpha,()=>c.roundRect(-.149*s,-.103*s,.298*s,.206*s,.011*s))
      ink(.603,-.028,0,blur,alpha,()=>{
        c.moveTo(.116*s,-.041*s)
        c.bezierCurveTo(.094*s,-.109*s,-.034*s,-.109*s,-.105*s,-.055*s)
        c.bezierCurveTo(-.161*s,-.009*s,-.13*s,.069*s,-.064*s,.078*s)
        c.bezierCurveTo(-.005*s,.087*s,-.018*s,.039*s,.039*s,.062*s)
        c.bezierCurveTo(.084*s,.083*s,.139*s,.027*s,.116*s,-.041*s)
      })
    }
    ink(.397,-.031,-.942,.0037,.42,()=>c.roundRect(-.113*s,-.0051*s,.226*s,.0102*s,4))
    for(const p of Object.values(papers))for(const [b,a] of [[.006,.35],[.0017,.44]]){
      ink(...onBench(p),-p.yaw,b,a,()=>c.rect(-p.w/2*s,-p.d/2*s,p.w*s,p.d*s))
    }
  })
  const m=flat(0xffffff,{map,transparent:true,depthWrite:false})
  const shadow=mesh(g,contactGeometry(),m,0,h+.000095,0)
  shadow.userData.passThrough=true
  shadow.castShadow=false;shadow.receiveShadow=false
  shadow.name='小物与纸边接触影'
}

export function contactGeometry(){
  // 画纸最低点与桌面等高。按真实姿态切去接触片的纸内区域，
  // 避免透明阴影穿过最低的弧段，斜视时在鲸背上留下直条。
  const outline=new T.Shape()
  outline.moveTo(-1.064,.630);outline.lineTo(-1.064,-.168)
  outline.lineTo(1.064,-.168);outline.lineTo(1.064,.630);outline.closePath()
  const paper=new T.Path(),{whale}=papers,[mx,mz]=onBench(whale),turn=[cos(whale.yaw),sin(whale.yaw)]
  for(const [i,[u,v]] of [[-1,-1],[1,-1],[1,1],[-1,1]].entries()){
    const x=u*(whale.w/2+.0003),z=v*(whale.d/2+.0003)
    paper[i===0?'moveTo':'lineTo'](mx+x*turn[0]-z*turn[1],-mz-x*turn[1]-z*turn[0])
  }
  paper.closePath();outline.holes.push(paper)
  const geo=new T.ShapeGeometry(outline)
  const {position:p,uv}=geo.attributes
  for(let i=0;i<p.count;i++)uv.setXY(i,.5+p.getX(i)/2.128,(p.getY(i)+.168)/.798)
  return geo.rotateX(-PI/2)
}
