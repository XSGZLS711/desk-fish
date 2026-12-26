// 坐在床边、往后靠的时候，头发拖在床上的那一截怎么走。
// 站着的样子一碰到床面，就顺着床面往铺的方向滑开：从发根往下走一遍，哪一节会沉进去，它和后面的就改成贴着面走，长短不变，不挤成一团。
import * as T from 'three'
import {EDGE,GAP,ROUND,SIDE,around} from './surfaces.mjs'
const {hypot,max,min,exp,abs,sqrt,round,atan2,asin,sin,cos,PI}=Math
const smooth=T.MathUtils.smoothstep
const wrap=a=>a-2*PI*round(a/(2*PI)),clamp=(x,most)=>max(-most,min(most,x))
// 陷进去这么深才算压在床上，从碰到到压实最快用这么多秒。
const PRESS=[.005,.05],SPREAD=.25
// 坐着时以身子前面这么远的地方为中心往外散，往后靠到这几成之间转到铺的方向。
const BASE=.12,LEAN=[.05,.4]
// 散的方向、每一节的朝向和位置，各用这么多秒跟上。
const CALM=.12,TURNS=.12,EASE=.1
// 越往发梢越往一边弯，最多弯这么多，每缕差一点。相邻两节最多差这么多。
const CURL=1.3,VARY=.4,STEP=.6
// 相邻两节的夹角余弦小于后一个就匀开，小于前一个匀得最多。来回匀几遍。
const FOLD=[.6,.92],PASSES=4
// 贴着圆角翻下去的那一段有多长。
const BRIM=ROUND*PI/2

// 数组都是一点三个数，S 是站着的样子，L 是躺稳的样子，D 写进让开以后的样子。landing 写进每一缕落到床上的是第几点，可以是小数。
export function dragging({chains,rows,ways,S,L,D,landing},{top,lift}){
  const n=chains*rows,F=()=>new Float32Array(n)
  // 每一节贴着床面几成，压实了几成。后面的不比前面的少。
  const grip=F(),pressed=F(),touch=F(),heading=F(),bends=F()
  const outward=new Float32Array(chains),swing=new Float32Array(chains),spot=[0,0,0]
  // 从 D 里第 p 点起，顺着床面朝 (ux,uz) 走 l 这么长，写进 spot。到床沿就翻下去，翻过以后越来越往下垂，不再听原来朝哪。
  function crawl(p,ux,uz,l){
    const x=D[p],y=D[p+1],z=D[p+2],brim=top(EDGE,z,'loose')+GAP
    let down,Z=z
    if(x>=EDGE){
      const out=ux<0?(EDGE-x)/ux:Infinity
      // 顺着坡走，长短按坡面量。
      let run=0,short=(top(x,z,'loose')+GAP-y)**2-l*l
      for(let t=1;t<=6&&short<0;t++){
        const next=l*t/6,over=next*next+(top(max(EDGE,x+ux*next),z+uz*next,'loose')+GAP-y)**2-l*l
        run=over<0?next:next-l/6*over/(over-short);short=over
      }
      if(run<=out){
        // 碰到墙角的抱枕就顺着它的前沿走，还是走这么长。
        let a=ux,b=uz
        for(let t=0;t<3;t++){
          spot[0]=x+a*run;spot[1]=y;spot[2]=z+b*run
          const was=spot[2]
          around(spot,0)
          if(spot[2]===was)break
          a=max(.1,(spot[0]-x)/(run||1));b=(spot[2]-z)/(run||1)
          const long=hypot(a,b);a/=long;b/=long
        }
        spot[1]=run?top(spot[0],spot[2],'loose')+GAP:y-l
        return
      }
      down=run-out
      Z+=uz*(out+ROUND*sin(min(down,BRIM)/ROUND))
    }else{
      const gone=min(1,(EDGE-x)/ROUND),rim=brim-ROUND*(1-sqrt(1-gone*gone)),at=y<brim-ROUND?BRIM+brim-ROUND-y:ROUND*asin(gone)
      const g=smooth(at,0,BRIM),a=g-ux*(1-g),b=uz*(1-g),far=sqrt(max(0,l*l-max(0,y-rim)**2))/(hypot(a,b)||1)
      down=at+a*far;Z+=b*far
      if(!far){spot[0]=x;spot[1]=y-l;spot[2]=z;return}
      if(down<0){spot[0]=EDGE-down;spot[2]=Z;spot[1]=top(spot[0],Z,'loose')+GAP;return}
    }
    const turn=min(down,BRIM)/ROUND
    spot[0]=EDGE-(ROUND+GAP)*sin(turn);spot[1]=brim-ROUND*(1-cos(turn))-max(0,down-BRIM);spot[2]=Z
  }
  // 第 c 缕碰到床面以后往哪边滑：坐着时朝身子外面，往后靠时转到铺的方向，一直往同一边转。返回朝向，和碰到床面的地方离屋子多远。
  function bearing(c,fresh,dt,lean,cx,cz){
    const o=3*c*rows,e=o+3*(rows-1),a=o+12
    let x=S[e],z=S[e+2],above=-1
    for(let i=o;i<=e;i+=3){
      const deep=top(max(S[i],EDGE),S[i+2],'loose')+GAP-S[i+1]
      if(deep>0){
        const f=i>o?above/(above-deep):0
        x=i>o?S[i-3]+(S[i]-S[i-3])*f:S[i];z=i>o?S[i-1]+(S[i+2]-S[i-1])*f:S[i+2]
        break
      }
      above=deep
    }
    const to=atan2(x-cx,z-cz),still=fresh||!touch[c*rows+rows-1]
    outward[c]=still?to:outward[c]+wrap(to-outward[c])*(1-exp(-dt/CALM))
    const lying=ways[c].over?atan2(.1,-.03):atan2(L[e]-L[a],L[e+2]-L[a+2]),d=wrap(lying-outward[c])
    swing[c]=still||lean<=0||lean>=1?d:swing[c]+wrap(d-swing[c])
    return [outward[c]+swing[c]*lean,x]
  }
  // 拖着的那一截照铺好时的弯法弯，不拖成一根根直的。
  function bend(){
    for(let c=0;c<chains;c++){
      const o=c*rows,a=3*(o+4),e=3*(o+rows-1),mean=atan2(L[e]-L[a],L[e+2]-L[a+2])
      for(let j=o+1;j<o+rows;j++){
        const i=3*j,p=i-3,x=L[i]-L[p],y=L[i+1]-L[p+1],z=L[i+2]-L[p+2],flat=hypot(x,z)/(hypot(x,y,z)||1)
        bends[j]=clamp(wrap(atan2(x,z)-mean),1.2)*smooth(flat,.3,.8)
      }
    }
  }
  // 缓着挪，不一下子到别处：悬空的跟着她动，碰到床的照床不动来算。拉长了的往回收。用的是临界阻尼弹簧的近似解。
  const slow=new Float32Array(3*n),pace=new Float32Array(3*n),last=new Float32Array(3*n)
  function ease(o,fresh,dt){
    const w=2/EASE,q=w*dt,fade=1/(1+q+.48*q*q+.235*q*q*q)
    for(let j=o;j<o+rows;j++){
      const i=3*j,loose=1-grip[j]
      for(let k=i;k<i+3;k++){
        if(fresh||j===o){slow[k]=D[k];pace[k]=0}else{
          const off=slow[k]+(S[k]-last[k])*loose-D[k],push=(pace[k]+w*off)*dt
          pace[k]=(pace[k]-w*push)*fade
          slow[k]=D[k]+(off+push)*fade
        }
        last[k]=S[k]
      }
      if(j>o&&grip[j]){
        const p=i-3,x=slow[i]-slow[p],y=slow[i+1]-slow[p+1],z=slow[i+2]-slow[p+2],l=hypot(x,y,z),most=1.1*hypot(S[i]-S[p],S[i+1]-S[p+1],S[i+2]-S[p+2])
        if(l>most){const s=1-most/l;slow[i]-=x*s;slow[i+1]-=y*s;slow[i+2]-=z*s}
        lift(slow,i)
      }
      for(let k=i;k<i+3;k++)D[k]=slow[k]
    }
  }
  // recline 是往后靠了几成，at 是她坐在哪、朝哪。fresh 是刚坐到这里，或者时钟跳了一段，直接到位。
  return function drag(fresh,dt,recline,at){
    bend()
    const lean=smooth(recline,...LEAN),cx=at.x+BASE*sin(at.yaw),cz=at.z+BASE*cos(at.yaw),quick=dt/SPREAD
    for(let c=0;c<chains;c++){
      const o=c*rows,[aim,x]=bearing(c,fresh,dt,lean,cx,cz),vary=sin(.9*c),curl=ways[c].side*(vary<-.4?-1:1)*(CURL+VARY*vary)
      // 落在床面上的往上托，从床沿外面垂下去的只往外让，陷得深也不跳到另一边。
      const on=smooth(x,SIDE,EDGE)
      for(let k=3*o;k<3*o+3;k++)D[k]=S[k]
      let wave=0,laid=0,above=0
      landing[c]=rows-1
      touch[o]=0
      for(let j=o+1;j<o+rows;j++){
        const i=3*j,p=i-3,x=S[i]-S[p],y=S[i+1]-S[p+1],z=S[i+2]-S[p+2],l=hypot(x,y,z)
        const X=D[p]+x,Y=D[p+1]+y,Z=D[p+2]+z,deep=top(max(X,EDGE),Z,'loose')+GAP-Y,inside=smooth(X,SIDE,EDGE)
        if(deep>0&&above>=0)landing[c]+=(j-o-1+above/(above+deep)-landing[c])*inside
        above=deep>0?-1:above<0?above:-deep
        const want=smooth(deep,...PRESS)*inside
        pressed[j]=fresh?want:pressed[j]+clamp(want-pressed[j],quick)
        touch[j]=max(touch[j-1],pressed[j])
        const aside=deep>0?(1-on)*min(1,deep/.05)*max(0,X-SIDE+GAP):0
        D[i]=X-aside;D[i+1]=Y+on*max(0,deep);D[i+2]=Z
        laid=grip[j]=max(laid,smooth(deep,0,.012)*inside)
        // 刚落下时顺着自己的方向，再慢慢转到要去的方向，离开时反过来。
        const to=bends[j]+curl*((j-o)/(rows-1))**2,own=atan2(x,z)
        wave=j>o+1?wave+clamp(to-wave,STEP):to
        const goal=own+wrap(aim+wave-own)*smooth(deep/(l||1),.05,.5)
        heading[j]=fresh||!laid?goal:heading[j]+wrap(goal-heading[j])*(1-exp(-dt/TURNS))
        if(laid){
          crawl(p,sin(heading[j]),cos(heading[j]),l)
          for(let r=0;r<3;r++)D[i+r]+=(spot[r]-D[i+r])*laid
        }
        lift(D,i)
      }
      // 从悬空到落在床上的那个弯匀开，不折。
      if(touch[o+rows-1])for(let pass=0;pass<PASSES;pass++)for(let h=1;h<rows-1;h++){
        const j=o+(pass%2?rows-1-h:h),i=3*j
        if(!touch[j+1])continue
        const x=D[i]-D[i-3],y=D[i+1]-D[i-2],z=D[i+2]-D[i-1],u=D[i+3]-D[i],v=D[i+4]-D[i+1],w=D[i+5]-D[i+2]
        const g=.25*touch[j+1]*(1-smooth((x*u+y*v+z*w)/(hypot(x,y,z)*hypot(u,v,w)||1),...FOLD))
        if(!g)continue
        D[i]+=g*(u-x);D[i+1]+=g*(v-y);D[i+2]+=g*(w-z)
        lift(D,i)
      }
      ease(o,fresh,dt)
    }
  }
}
