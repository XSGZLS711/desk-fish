// 穹顶由蓝漆弧板、弯木肋和金属抱箍拼成。沿切面的坐标与光鲸的投影几何共用。
import * as T from 'three'
import {PI,TAU,cos,sin,group,grid,arc,mesh,ring,ball,box,cyl,line,tube} from './kit.mjs'
export const roofPoint=(a,t,dy=0)=>[-2.79*cos(t)*sin(a),2.135+.86*sin(t)+dy,-2.79*cos(t)*cos(a)]
function along(a,t,side,reach){
  const p=roofPoint(a,t,-.026),f=.86*cos(t),j=2.79*sin(t),h=Math.hypot(f,j)
  return [p[0]+side*cos(a)+reach*f*sin(a)/h,p[1]-reach*j/h,p[2]-side*sin(a)+reach*f*cos(a)/h]
}
function curveBoard(roof,m,l,h){
  const skin=m.pbr.wood({tone:'ink',w:1.014,h:.265})
  skin.side=T.DoubleSide;skin.vertexColors=true
  const lines=[0,.181,.334,.458,.57,.682,.775,.863,.951,1.036,1.118,1.202,1.284,1.366,1.442,PI*.5]
  for(let j=0;j<lines.length-1;j++){
    const low=lines[j],high=lines[j+1]
    const rgb=[]
    const panel=grid(roof,skin,10,4,(u,v)=>{
      const p=low+(high-low)*(v===0||v===1?v:v===.25?.057:v===.75?.943:.5)
      const edge=v===0||v===1
      const shade=(.915+.085*cos(j*6.14+l*8)+.088*sin(17*l+j*3.61))*(edge?.613:1)
      rgb.push(shade,shade,shade)
      return roofPoint(l+(h-l)*u,p,edge?.0032:-.001)
    },Math.max(.36,(h-l)*2.79*cos(low)),1)
    panel.geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    const uv=panel.geometry.attributes.uv
    for(let i=0;i<uv.count;i++){
      const v=uv.getY(i)
      uv.setXY(i,uv.getX(i)+l*1.7+j*.33,j*.63+(v===.25?.057:v===.75?.943:v))
    }
  }
}
export function rib(roof,m,l,h){
  curveBoard(roof,m,l,h)
  const profile=[[.078,-.03],[.078,.067],[.07,.081],[.052,.088],[-.052,.088],[-.07,.081],[-.078,.067],[-.078,-.03],[.078,-.03]]
  const stave=grid(roof,m.oak,36,8,(u,v)=>along(l,u*1.5,...profile[Math.round(v*8)]),2.87,.48)
  const uv=stave.geometry.attributes.uv
  for(let j=0;j<uv.count;j++)uv.setXY(j,uv.getX(j)+.17*sin(l*21),uv.getY(j)+.167*cos(l*6.7))
  for(const s of [-1,1]){
    const edge=[]
    for(let j=0;j<=26;j++)edge.push(along(l,j/26*1.49,s*.057,.087))
    tube(roof,m.oak,edge,.0048,34,5)
  }
  for(const t of [.121,.819,1.33]){
    grid(roof,m.brass,3,8,(u,v)=>{
      const [w,n]=profile[Math.round(v*8)]
      return along(l,t+(u-.5)*(.034-.013*t),w*1.038,n*1.059)
    })
  }
  for(let k=1;k<15;k+=2)ball(roof,m.brass,...along(l,.05+k*.09,0,.088),.012,.012,.012,8)
}
export function rugBinding(g,m,r){
  // 两股麻线交错包住圆毯的底布，沿海鲸图向内留出窄小缝份。
  const n=148
  for(const [i,fabric] of [m.linen,m.cream].entries()){
    const braid=grid(g,fabric,n*6,5,(u,v)=>{
      const a=TAU*u,p=a*n+i*PI,theta=v*TAU
      const radial=r-.003+.0032*cos(p)+.00287*cos(theta)
      return [radial*sin(a),.00527+.0018*sin(p)+.00285*sin(theta),radial*cos(a)]
    },16,.028)
    braid.castShadow=false
  }
  const line=ring(g,m.linen,0,.0078,0,r-.014,.0018,174)
  line.rotation.x=PI*.5;line.castShadow=false
}
