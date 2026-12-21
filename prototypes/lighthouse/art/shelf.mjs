// 海蓝釉盆与垂藤。叶片沿主脉展开，叶肩、边缘回卷与叶尖各自有曲率。
import * as T from 'three'
import {PI,TAU,sin,cos,random,box,ball,group,grid,mat,draw,mesh,cyl,tube,ring,line,shade} from './kit.mjs'
function porcelain(m){
  if(m.porcelain)return m.porcelain
  const map=draw(512,144,(c,w,h)=>{
    c.fillStyle='#f6e6d2';c.fillRect(0,0,w,h)
    for(const [y,s] of [[13,3],[22,2],[32,6],[90,2],[98,5],[106,1],[131,5]]){
      c.fillStyle='#2f4b91';c.fillRect(0,y,w,s)
    }
    c.strokeStyle='#36559a';c.fillStyle='#395c9a'
    for(let i=0;i<9;i++){
      const x=i*64
      for(const d of [0,5,11]){
        c.lineWidth=d===0?4:1.5
        c.beginPath();c.moveTo(x-64,75+d);c.bezierCurveTo(x-48,75+d,x-36,44+d,x-23,55+d)
        c.quadraticCurveTo(x-8,69+d,x,75+d);c.stroke()
      }
      c.beginPath();c.arc(x-47,53,5,0,TAU);c.fill()
      c.beginPath();c.arc(x-38,48,2,0,TAU);c.fill()
    }
    for(let i=0;i<1800;i++){
      c.fillStyle=i%2?'#fff3cc23':'#0c318313';c.fillRect(i*197%512,i*37%144,2,1)
    }
  })
  m.porcelain=new T.MeshPhysicalMaterial({map,roughness:.29,clearcoat:.51,clearcoatRoughness:.18})
  return m.porcelain
}
function leaf(p,m,L,w,phase,color){
  const cloth=m.botanical??=mat(0xffffff,{side:T.DoubleSide,roughness:.486,vertexColors:true})
  const rgb=[],hue=m.leaf[color%4].color
  const curve=(u,v)=>{
    const x=u*2-1,s=Math.abs(x)
    const shoulder=Math.pow(Math.max(0,sin(PI*v)),.59)*(1.38-.89*v)
    const y=-L*(v-.168*s*shoulder*Math.exp(-v*7))
    const z=L*(.072*sin(v*PI)-.19*Math.pow(v,2.66))-.317*w*shoulder*s**1.3+.011*sin(v*6+phase)*x+.009*s*s*sin(v*11)
    return [x*w*.49*shoulder+.021*v*v*sin(phase),y,z]
  }
  const blade=grid(p,cloth,8,12,(u,v)=>{
    const f=1.16-.26*v+.107*cos(v*9+phase)+.29*sin(u*PI)
    const t=u===.5?.62:.0
    rgb.push(f*hue.r+.09*t,f*hue.g+.11*t,f*hue.b+.045*t)
    return curve(u,v)
  })
  blade.geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  const vein=m.leafVein??=mat(0xb5b862,{side:T.DoubleSide,roughness:.57})
  tube(p,vein,[0,.24,.57,.9].map(v=>curve(.5,v)),.00095,7,4)
  for(const side of [-1,1])for(let k=0;k<2;k++){
    const a=.158+k*.211,b=a+.137
    const tip=curve(.5+side*.331,b)
    tube(p,m.leaf[1],[curve(.5,a),curve(.5+side*.175,a+.05),tip],.00048,3,3).castShadow=false
  }
}
export function pot(g,m,x,y,z,scale=1){
  const p=group(g,x,y,z)
  p.scale.setScalar(scale)
  const profile=[[.001,.0],[.06,.0],[.073,.005],[.072,.018],[.078,.022],[.09,.041],[.097,.069],[.101,.099],[.1,.122],[.097,.137],[.105,.142],[.107,.15],[.103,.156],[.094,.156],[.091,.15],[.09,.123]]
  const geo=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),28)
  mesh(p,geo,porcelain(m))
  cyl(p,m.dark,0,.134,0,.094,.015,.093)
  for(const [y,r] of [[.011,.073],[.151,.105]])ring(p,m.cobalt,0,y,0,r,.0024,28).rotation.x=PI*.5
  const desktop=y>.35
  if(!desktop)shade(p,m.shadow,0,.0023,0,.274,.27)
  for(let j=0;j<6;j++){
    const a=TAU*j/6+.13,dx=sin(a),dz=cos(a)
    const drape=!desktop&&dz>.21
    const height=.286+.05*sin(6.13*j+scale*3.7)+.029*random()
    const path=[[.032*dx,.137,.032*dz],[.055*dx,height*.87,.055*dz],[.111*dx,height,.111*dz],[.156*dx,.208,.156*dz]]
    if(drape)for(let k=0;k<(j===0?4:2);k++)path.push([(.181+.017*k)*dx+.013*sin(k*3),.129-k*.085,(.169+.018*k)*dz+.036])
    tube(p,m.leaf[3],path,.0025,18,5)
    for(let k=1;k<path.length;k++){
      const q=group(p,...path[k])
      const phase=4.81*j+2.8*k
      q.rotation.order='YXZ'
      q.rotation.y=a+(k%2?1:-1)*.71+.26*cos(phase)
      q.rotation.x=k===1?-1.74:k===2?-1.27:k===3?-.89:-.24+.18*sin(phase)
      q.rotation.z=.38*sin(phase*3.3)
      const size=(k===1?.77:k===2?1.05:k===3?.84:.711)*(.93+.19*cos(phase))
      leaf(q,m,.162*size,.111*size,phase,j+k)
    }
  }
}
export function books(g,m,x,y,z,count,n=.22){
  for(let i=0;i<count;i++){
    const h=n*(.84+random()*.274),w=n*(.181+random()*.129),d=n*(.656+.082*random())
    const patina=m.books[Math.floor(random()*m.books.length)]
    const book=group(g,x+w/2,y,z+random()*.014)
    const pages=box(book,m.paper,0,h*.5,-.005,w-.008,h-.011,d-.015,.001,1)
    for(const s of [-1,1])box(book,patina,s*(w/2-.0016),h*.5,0,.0033,h,d,.0009,1)
    box(book,patina,0,h*.5,d/2-.004,w,h,.014,.005,1)
    const bands=i%3?[.097,.133,.897]:[.141,.693,.811]
    for(const b of bands)box(book,i%3?m.brass:m.copper,0,b*h,d/2+.0028,w*.9,.0024,.002)
    const label=i%2?m.books[1]:m.books[0]
    box(book,label,0,h*.563,d/2+.003,w*.828,h*.18,.0017)
    for(const [j,length] of [[0,.52],[1,.633],[2,.434]])box(book,m.books[3],0,h*(.611-j*.044),d/2+.00397,w*length,.0016,.00056)
    if(i===count-1&&n>.2)book.rotation.z=-.114
    x+=w+.002
  }
}
export function shelf(g,m,w,green=true){
  m.pbr.woodUV(box(g,m.oak,0,0,0,w,.038,.247,.008),{offset:.35})
  m.pbr.woodUV(box(g,m.honey,0,-.004,.122,w,.024,.009,.004),{offset:.57})
  box(g,m.walnut,0,-.022,.094,w-.026,.009,.039,.003,1)
  for(const sign of [-1,1]){
    const x=w*.37*sign
    box(g,m.bronze,x,-.091,-.108,.038,.163,.014,.004,1)
    box(g,m.brass,x,-.025,-.005,.034,.012,.219,.002,1)
    tube(g,m.brass,[[x,-.154,-.106],[x,-.101,-.09],[x,-.048,-.022],[x,-.025,.079]],.008,12,7)
    for(const d of [-.054,-.14])ball(g,m.gold,x,d,-.098,.006,.006,.003,7)
  }
  for(let j=0;j<12;j++)ball(g,m.brass,(j/11-.5)*(w-.039),-.003,.126,.004,.004,.003,7)
  books(g,m,-w*.324,.02,0,Math.floor(w*8.1),.236)
  if(green)pot(g,m,w*.265,.021,.045,.94)
}
