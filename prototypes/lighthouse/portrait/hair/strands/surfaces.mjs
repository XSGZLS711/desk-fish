// 头发不许穿过去的面：床，和飘窗。高低由 build/ 从画室里量好，存在模型里。着色器照它托住发面，这里照它托住发面里的线。
// 每一处给出同样几样：lift 把一点推到面外，above 说一点离面多远，陷进去是负的。家具挪了要重做头发模型。
import * as T from 'three'
import {dent,dentGLSL,pads} from '../../../motion/support.mjs'
const {hypot,max,min,sqrt}=Math
const smooth=T.MathUtils.smoothstep
const f=x=>x.toFixed(4)
// 头发离布面至少多远。
export const GAP=.0015
// 床垫靠屋子那面在哪，上沿的圆角多大。下面还有一道木沿：前面在哪，上沿多高，圆角多大。
export const SIDE=1.4385,ROUND=.08
const RAIL=[1.418,.232,.012]
// 过了圆角，床面才是平的。
export const EDGE=SIDE+ROUND
// 墙角立着的那只抱枕，从上往下看是个椭圆：中间在哪（x、z），半宽，半长，多高。留出了一缕头发的半宽。
const CUSHION={x:2.40,z:-.58,wide:.122,long:.162,top:.64}
// 枕头靠床尾的那条边在哪，从这里匀到床垫。
const PILLOW=[-.30,-.24]
// 床垫到床头这里为止。再过去是床头板前的缝，发梢垂在里面，不跟着垫子起落。
const HEAD=[-.87,-.83]
// 飘窗的窗框离塔心多远。
export const PANE=2.62

// 存成半精度的贴图，着色器里才好在格子之间取中间值。
function picture(values,columns,rows){
  const t=new T.DataTexture(Uint16Array.from(values,T.DataUtils.toHalfFloat),columns,rows,T.RGBAFormat,T.HalfFloatType)
  t.minFilter=t.magFilter=T.LinearFilter
  t.needsUpdate=true
  return t
}
// 格子的起点和每格多大，换成贴图上的坐标要减多少、乘多少。
const framed=(u,v,step,columns,rows)=>new T.Vector4(u-.5*step,v-.5*step,1/(columns*step),1/(rows*step))

// 床。每格四个高度：平躺着压下去的，侧着头压下去的，没人压的，没人压又连折着的被子一起算的。后两样的陡边垫成了坡。
export function bedding({geometry,userData:{x:x0,z:z0,step,columns}}){
  const high=Float32Array.from(geometry.attributes._high.array,v=>v/65535),rows=high.length/4/columns
  // 压下去几成，头翻过去几成，被子掀开以后又落回来几成。
  const pressed=new T.Vector3()
  // 头枕稳了几成。枕稳以前枕头跟着头一点点陷，照头此刻压在哪、压多深现算，见 motion/bearing.mjs。
  const nested={value:1},pressA={value:[new T.Vector4()]},pressB={value:[new T.Vector3()]}
  let cup=null
  function read(which,share,k,a,b){
    const d=4*columns,at=k=>high[k+which]+(high[k+which+1]-high[k+which])*share
    return (at(k)*(1-a)+at(k+4)*a)*(1-b)+(at(k+d)*(1-a)+at(k+d+4)*a)*b
  }
  // 这一处多高。how 是 loose 时只问没人压的，full 时只问压到底的。
  function top(x,z,how){
    const u=min(columns-1.001,max(0,(x-x0)/step)),v=min(rows-1.001,max(0,(z-z0)/step)),i=u|0,j=v|0,k=4*(j*columns+i)
    const free=how==='full'?0:read(2,pressed.z,k,u-i,v-j)
    if(how==='loose')return free
    const full=read(0,pressed.y,k,u-i,v-j)
    if(how==='full')return full
    const pad=free+(full-free)*pressed.x,on=1-smooth(z,...PILLOW)
    if(!on)return pad
    const pillow=nested.value<1?max(full,free-(cup?dent([cup],x,free,z,pads.pillow.far):0)):full
    return pad+(pillow+(full-pillow)*nested.value-pad)*on
  }
  // 推到圆角方块外面至少 gap。方块在右下方，(cx,cy) 是没磨圆时的那个角。
  function outside(p,i,cx,cy,r,gap,share){
    const a=cx+r-p[i],b=p[i+1]-cy+r,c=max(a,0),d=max(b,0),l=hypot(c,d),short=share*(gap-(l+min(max(a,b),0)-r))
    if(short<=0)return
    if(l>0){p[i]-=short*c/l;p[i+1]+=short*d/l}else if(a>b)p[i]-=short;else p[i+1]+=short
  }
  return {top,pressed,
    // nest 是枕头上的窝，见 motion/life/bed.mjs。没有就当作枕稳了。
    rest(nest){
      nested.value=nest?nest.k:1;cup=nest?.cup??null
      if(cup){pressA.value[0].set(cup.ax,cup.ay,cup.az,cup.round);pressB.value[0].set(cup.bx,cup.by,cup.bz)}else pressA.value[0].w=0
    },
    // 铺在这一处的头发，这时还比枕稳以后高多少。
    rise:(x,z)=>(nested.value<1||pressed.x<1)&&x>SIDE?max(0,top(x,z)-top(x,z,'full'))*smooth(x,SIDE,EDGE)*smooth(z,...HEAD):0,
    uniforms:{nested,pressA,pressB,bedTop:{value:picture(high,columns,rows)},bedGrid:{value:framed(x0,z0,step,columns,rows)},pressed:{value:pressed}},
    // 数组 p 里从第 i 个数起的那一点。share 是推几成。
    lift(p,i,gap=GAP,share=1){
      outside(p,i,SIDE,top(max(p[i],EDGE),p[i+2]),ROUND,gap,share)
      outside(p,i,...RAIL,gap,share)
    },
    above(x,y,z){
      if(x>x0+columns*step||z<z0||z>z0+rows*step)return 1
      const a=EDGE-x,b=y-top(max(x,EDGE),z)-GAP+ROUND
      return hypot(max(a,0),max(b,0))+min(max(a,b),0)-ROUND
    }}
}
// 头发都从抱枕朝床尾的那面绕过去，不爬上去，也不从中间穿过。快到左边沿时改走一条斜线，从旁边过来的也慢慢滑到前面，不会一下子跳过去。
const ASLANT=3,LEAVE=CUSHION.wide**2*ASLANT/hypot(CUSHION.long,CUSHION.wide*ASLANT)
export function around(p,i,share=1){
  const {x,z,wide,long,top}=CUSHION,u=p[i]-x
  if(p[i+1]>top)return
  const front=z+long*sqrt(1-(max(-LEAVE,min(0,u))/wide)**2)-ASLANT*max(0,-LEAVE-u)
  p[i+2]+=max(0,front-p[i+2])*share
}

// 飘窗。坐垫和窗台照高度托住，靠垫往屋里让，窗子往里让。每格两个数：坐垫按 (x,z) 量的高度，靠垫按 (z,y) 量的前面在哪。
export function nook({geometry,userData:{columns,pad,back}}){
  const faces=geometry.attributes._faces.array,rows=faces.length/2/columns,four=new Float32Array(2*faces.length)
  for(let i=0;i<faces.length;i++)four[4*(i>>1)+i%2]=faces[i]
  function read(which,u,v){
    if(!(u>=0&&v>=0&&u<columns-1&&v<rows-1))return -9
    const i=u|0,j=v|0,a=u-i,b=v-j,k=2*(j*columns+i)+which,d=2*columns
    return (faces[k]*(1-a)+faces[k+2]*a)*(1-b)+(faces[k+d]*(1-a)+faces[k+d+2]*a)*b
  }
  const seat=(x,z)=>read(0,(x-pad.x)/pad.step,(z-pad.z)/pad.step)+GAP
  const cushions=(y,z)=>read(1,(z-back.z)/back.step,(y-back.y)/back.step)+GAP
  return {seat,cushions,
    uniforms:{nookFaces:{value:picture(four,columns,rows)},padGrid:{value:framed(pad.x,pad.z,pad.step,columns,rows)},
      backGrid:{value:framed(back.z,back.y,back.step,columns,rows)}},
    lift(p,i){
      p[i]=max(p[i],cushions(p[i+1],p[i+2]))
      const far=PANE/hypot(p[i],p[i+2])
      if(far<1){p[i]*=far;p[i+2]*=far}
      p[i+1]=max(p[i+1],seat(p[i],p[i+2]))
    },
    above:(x,y,z)=>min(y-seat(x,z),x-cushions(y,z),PANE-hypot(x,z))}
}

// 着色器里的同一套。over 把陷进去的点推到面上，reach 从 on 往外伸到 p，碰到面就停在那里。
export const glsl=/* glsl */`
  uniform sampler2D bedTop,nookFaces;
  uniform vec4 bedGrid,padGrid,backGrid;
  uniform vec3 pressed;
  uniform float nested;
  uniform bool byWindow;
  ${dentGLSL(1)}
  // 离一个圆角方块多远，朝外的方向写进 way。
  float outside(vec2 p,vec2 corner,float r,out vec2 way){
    vec2 q=vec2(corner.x+r-p.x,p.y-corner.y+r),m=max(q,0.);
    float l=length(m);
    way=l>0.?m*vec2(-1.,1.)/l:q.x>q.y?vec2(-1.,0.):vec2(0.,1.);
    return l+min(max(q.x,q.y),0.)-r;
  }
  // 床沿的那个角在哪，高低照这一处的床面。不在床边就不用管。
  bool bedAt(vec3 p,out vec2 corner){
    vec2 uv=(vec2(max(p.x,${f(EDGE)}),p.z)-bedGrid.xy)*bedGrid.zw;
    vec4 top=texture2D(bedTop,uv);
    float free=mix(top.z,top.w,pressed.z),full=mix(top.x,top.y,pressed.y),pad=mix(free,full,pressed.x),on=1.-smoothstep(${f(PILLOW[0])},${f(PILLOW[1])},p.z);
    if(on>0.)pad=mix(pad,nested<1.?mix(max(full,free-dent(vec3(max(p.x,${f(EDGE)}),free,p.z),${f(pads.pillow.far)})),full,nested):full,on);
    corner=vec2(${f(SIDE)},pad+${f(GAP)});
    return uv.y>=0.&&uv.y<=1.&&uv.x<=1.;
  }
  float seatAt(vec3 p){return texture2D(nookFaces,(p.xz-padGrid.xy)*padGrid.zw).x+${f(GAP)};}
  float cushionsAt(vec3 p){return texture2D(nookFaces,(p.zy-backGrid.xy)*backGrid.zw).y+${f(GAP)};}
  float above(vec3 p){
    vec2 corner,way;
    if(byWindow)return min(min(p.y-seatAt(p),p.x-cushionsAt(p)),${f(PANE)}-length(p.xz));
    return bedAt(p,corner)?outside(p.xy,corner,${f(ROUND)},way):1.;
  }
  vec3 over(vec3 p){
    vec2 corner,way;
    if(byWindow){
      p.x=max(p.x,cushionsAt(p));
      p.xz*=min(1.,${f(PANE)}/length(p.xz));
      p.y=max(p.y,seatAt(p));
      return p;
    }
    if(!bedAt(p,corner))return p;
    float d=outside(p.xy,corner,${f(ROUND)},way);
    p.xy-=min(0.,d)*way;
    d=outside(p.xy,vec2(${f(RAIL[0])},${f(RAIL[1])}),${f(RAIL[2])},way);
    p.xy-=min(0.,d)*way;
    return p;
  }
  vec3 reach(vec3 on,vec3 p){
    float a=max(0.,above(on));
    for(int i=0;i<2;i++){
      float b=above(p);
      if(b<0.)p=mix(on,p,a/(a-b));
    }
    return over(p);
  }
`
