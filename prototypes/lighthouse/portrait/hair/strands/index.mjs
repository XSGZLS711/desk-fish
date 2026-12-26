// 坐下、躺下以后换上的长发。平时那副骨架十一列共用一张皮，枕在枕头上会把每束拧成硬片。这里另有一副：每绺顺着纹路拆成两三缕，
// 每缕是一条线，线上十几个点，发面跟着线弯。站着时这些点照平时的样子摆，看不出换过。
// 躺下时一个一个落到铺好的位置，起身时从发根开始离开。铺好的样子有三种：平躺，朝屋里侧着睡，仰着看平板。
// 由 build/ 照枕头、床单、被子的真实形状算好，存在模型里。坐在飘窗上没有铺好的样子，只让开靠垫、窗子和坐垫，见 window.mjs。
import * as T from 'three'
import {around,bedding,nook as bay} from './surfaces.mjs'
import {dress} from './skin.mjs'
import {overQuilt} from './quilt.mjs'
import {dragging} from './bed.mjs'
import {leaning} from './window.mjs'
const {hypot,max,min,exp,abs,round,atan2,sin,cos,PI}=Math
const {smoothstep:smooth,clamp}=T.MathUtils
// 往后靠到几成时开始落下、落好，前两个数是发根，后两个是发梢。起身倒着来，发根先离开。
const DOWN=[0,.6,.3,1],UP=[.35,1,0,.75]
// 发根、发梢各用这么多秒跟上。
const LATE=[.02,.17]
// 耳下两绺和里层在发根落下这么多以前缩进去。
const TUCK=.35
// 往后靠到几成之间把头压实，换成躺着的画法，把外面那一层翻过来。
const SINK=[.35,.95],PAINT=[.5,1],FLIP=[.1,.8]
// 睡醒要掀被子，醒到几成之间搭在被子上的几缕先滑到枕头外侧。
const AWAKE=[.1,1]
// 半路上往外侧、往上、往床头各鼓出这么多米，不从她身子底下抄近路。依次是躺下、起身、搭过肩膀的。
const ROUND_IN=[.12,0,-.08],ROUND_OUT=[.04,0,0],ROUND_OVER=[.16,.05,0]
// 半路上最短缩到原来的几成，离布面至少多远，来回调几遍。
const SLACK=.75,CLEAR=.006,PASSES=8
// 除了跟着她走，每秒最多自己挪这么多米，绕着自己拧这么多弧度。
const RUSH=1.8,SPIN=9
// 离平时那一副不到这么远，就算合上了。
const CLOSE=.004

// meshes 和 materials 见 skin.mjs，joints 是线上的点，bed、nook 是床面和窗面，skeleton 是平时那副骨架。
export function createStrands({meshes,materials,joints,bed,nook,skeleton,parent}){
  const data=Object.fromEntries(Object.entries(joints.geometry.attributes).map(([k,a])=>[k,a.array]))
  const {rows,ways,heads,covers}=joints.userData,chains=ways.length,n=chains*rows
  const at=heads.map((_,q)=>data['_at'+q]),sides=heads.map((_,q)=>data['_side'+q])
  const surfaces={bed:bedding(bed),window:bay(nook)}
  const skin=dress({meshes,materials,skeleton,parent,rows,chains,bed:surfaces.bed,nook:surfaces.window})
  // 每一点在哪，走向，横着朝哪：S 是站着时的，L 是躺稳时的，P 是现在的。D 是站着的样子让开床和飘窗以后，Qt 是上一帧的走向。
  const F=()=>new Float32Array(3*n),S=F(),St=F(),Sa=F(),L=F(),Lt=F(),La=F(),P=F(),Pt=F(),Pa=F(),D=F(),Qt=F()
  // 每一点落到铺好的位置几成，躺稳时翻过来多少。每一缕三种躺姿各占多少，落到床上的是第几点。
  const W=new Float32Array(n),roll=new Float32Array(n),share=new Float32Array(3*chains),landing=new Float32Array(chains)
  const quilt=overQuilt({chains,rows,ways,covers,laid:at,share})
  const drag=dragging({chains,rows,ways,S,L,D,landing},surfaces.bed)
  const tips=ways.map((_,c)=>new T.Vector3().fromArray(data.position,3*(c*rows+rows-1)))
  const lean=leaning({chains,rows,S,D,landing,tips},surfaces.window)

  function tangents(P,to){
    for(let c=0;c<chains;c++)for(let k=0;k<rows;k++){
      const i=3*(c*rows+k),a=k?i-3:i,b=k<rows-1?i+3:i,x=P[b]-P[a],y=P[b+1]-P[a+1],z=P[b+2]-P[a+2],l=1/(hypot(x,y,z)||1e-9)
      to[i]=x*l;to[i+1]=y*l;to[i+2]=z*l
    }
  }
  // 横着的方向和走向摆正。
  function square(A,T){
    for(let i=0;i<3*n;i+=3){
      const d=A[i]*T[i]+A[i+1]*T[i+1]+A[i+2]*T[i+2],x=A[i]-d*T[i],y=A[i+1]-d*T[i+1],z=A[i+2]-d*T[i+2],l=1/(hypot(x,y,z)||1e-9)
      A[i]=x*l;A[i+1]=y*l;A[i+2]=z*l
    }
  }
  // —— 站着时在哪：照平时那副骨架，每点跟着四根骨头，旁边半个身位的地方另算一次，得出横着的方向 ——
  const mix=new Float32Array(12)
  function blend(m,bones,shares,o){
    mix.fill(0)
    for(let k=o;k<o+4;k++){
      const s=shares[k],b=16*bones[k]
      if(s)for(let c=0;c<4;c++)for(let r=0;r<3;r++)mix[3*c+r]+=s*m[b+4*c+r]
    }
  }
  function standing(m){
    const {position:p,_side:side,_bone,_share,_bones,_shares}=data
    for(let j=0;j<n;j++){
      const i=3*j,o=4*j,h=side[o+3],x=p[i],y=p[i+1],z=p[i+2],u=x+side[o]*h,v=y+side[o+1]*h,w=z+side[o+2]*h
      blend(m,_bone,_share,o)
      for(let r=0;r<3;r++)S[i+r]=mix[r]*x+mix[3+r]*y+mix[6+r]*z+mix[9+r]
      blend(m,_bones,_shares,o)
      for(let r=0;r<3;r++)Sa[i+r]=mix[r]*u+mix[3+r]*v+mix[6+r]*w+mix[9+r]-S[i+r]
    }
    tangents(S,St)
    square(Sa,St)
  }
  // —— 躺稳时在哪：近发根的几节连着头，头比铺的时候偏了多少，就跟着偏多少 ——
  const homes=heads.map(h=>new T.Matrix4().fromArray(h).invert()),head=new T.Matrix4(),moved=new T.Matrix4()
  function resting(m,cover){
    L.fill(0);La.fill(0);roll.fill(0)
    head.fromArray(m)
    for(let q=0;q<heads.length;q++){
      const e=moved.multiplyMatrices(head,homes[q]).elements,laid=at[q],side=sides[q]
      for(let j=0;j<n;j++){
        const w=share[3*((j/rows)|0)+q]
        if(!w)continue
        const i=3*j,o=4*j,s=w*(1-laid[o+3]),x=laid[o],y=laid[o+1],z=laid[o+2],a=side[o],b=side[o+1],c=side[o+2]
        roll[j]+=w*side[o+3]
        L[i]+=w*x;L[i+1]+=w*(y+laid[o+3]*surfaces.bed.rise(x,z));L[i+2]+=w*z;La[i]+=w*a;La[i+1]+=w*b;La[i+2]+=w*c
        if(!s)continue
        for(let r=0;r<3;r++){
          L[i+r]+=s*(e[r]*x+e[4+r]*y+e[8+r]*z+e[12+r]-laid[o+r])
          La[i+r]+=s*(e[r]*a+e[4+r]*b+e[8+r]*c-side[o+r])
        }
      }
    }
    quilt.ride(cover,L)
    quilt.arch(L)
    tangents(L,Lt)
    square(La,Lt)
  }
  // —— 从站着到躺稳的半路上 ——
  const length=new Float32Array(n),free=new Float32Array(n),was=new Float32Array(3*rows)
  function path({lift},rising){
    for(let c=0;c<chains;c++){
      const o=c*rows,{side,over}=ways[c],bulge=over?ROUND_OVER:rising?ROUND_OUT:ROUND_IN
      let busy=false
      for(let k=0;k<rows;k++){
        const j=o+k,i=3*j,p=i-3,w=W[j]
        // 半路上的才调，站着的、躺稳的都照原样。
        free[j]=k?min(1,6*w*(1-w)):0
        for(let r=0;r<3;r++)P[i+r]=D[i+r]+(L[i+r]-D[i+r])*w
        if(!k)continue
        const still=hypot(S[i]-S[p],S[i+1]-S[p+1],S[i+2]-S[p+2]),laid=hypot(L[i]-L[p],L[i+1]-L[p+1],L[i+2]-L[p+2])
        length[j]=still+(laid-still)*(W[j-1]+w)/2
        if(!free[j])continue
        busy=true
        const s=free[j]*k/(rows-1),some=min(1,4*free[j])
        P[i]+=side*bulge[0]*s;P[i+1]+=bulge[1]*s;P[i+2]+=bulge[2]*s
        around(P,i,some)
        lift(P,i,CLEAR,some)
      }
      if(busy)for(let pass=0;pass<PASSES;pass++){
        for(let h=1;h<rows;h++){
          const k=pass%2?rows-h:h,j=o+k,i=3*j,p=i-3,x=P[i]-P[p],y=P[i+1]-P[p+1],z=P[i+2]-P[p+2],l=hypot(x,y,z)||1e-6
          const want=max(SLACK*length[j],min(length[j],l))
          if(want===l)continue
          const s=(want-l)/l,a=k>1?.5*free[j-1]:0,b=k>1?.5*free[j]:free[j]
          P[p]-=x*s*a;P[p+1]-=y*s*a;P[p+2]-=z*s*a;P[i]+=x*s*b;P[i+1]+=y*s*b;P[i+2]+=z*s*b
        }
        // 匀一匀，不留硬折。
        was.set(P.subarray(3*o,3*(o+rows)))
        for(let k=1;k<rows-1;k++)for(let r=0;r<3;r++)P[3*(o+k)+r]+=.35*free[o+k]*((was[3*k-3+r]+was[3*k+3+r])/2-was[3*k+r])
        for(let k=1;k<rows;k++)if(free[o+k]){const some=min(1,4*free[o+k]);around(P,3*(o+k),some);lift(P,3*(o+k),CLEAR,some)}
      }
    }
  }
  // 比起站着时的样子，挪动得再急也不超过这个快慢，不会一帧跳过去。apart 是离站着时的样子最远多少。
  const shift=F()
  let apart=0
  function steady({lift},fresh,dt){
    const most=RUSH*dt
    apart=0
    for(let i=0;i<3*n;i+=3){
      const x=P[i]-S[i]-shift[i],y=P[i+1]-S[i+1]-shift[i+1],z=P[i+2]-S[i+2]-shift[i+2],l=hypot(x,y,z)
      if(!fresh&&l>most){
        const s=1-most/l
        P[i]-=x*s;P[i+1]-=y*s;P[i+2]-=z*s
        lift(P,i)
      }
      for(let r=i;r<i+3;r++)shift[r]=P[r]-S[r]
      apart=max(apart,hypot(shift[i],shift[i+1],shift[i+2]))
    }
  }
  // 走向从 T 转到现在的，横着的方向 A 跟着转过去，写进 to。
  const a=[0,0,0],b=[0,0,0]
  function carry(A,T,i,to){
    const x=Pt[i],y=Pt[i+1],z=Pt[i+2],s=(A[i]*x+A[i+1]*y+A[i+2]*z)/max(1e-3,1+T[i]*x+T[i+1]*y+T[i+2]*z)
    to[0]=A[i]-s*(T[i]+x);to[1]=A[i+1]-s*(T[i+1]+y);to[2]=A[i+2]-s*(T[i+2]+z)
  }
  // 绕着现在的走向，从 from 转到 to 要多少弧度，把 p 转过去 angle。
  function between(i,from,to){
    const x=Pt[i],y=Pt[i+1],z=Pt[i+2],[u,v,w]=from
    return atan2(to[0]*(y*w-z*v)+to[1]*(z*u-x*w)+to[2]*(x*v-y*u),to[0]*u+to[1]*v+to[2]*w)
  }
  function turn(i,p,angle){
    const x=Pt[i],y=Pt[i+1],z=Pt[i+2],[u,v,w]=p,c=cos(angle),s=sin(angle)
    p[0]=u*c+(y*w-z*v)*s;p[1]=v*c+(z*u-x*w)*s;p[2]=w*c+(x*v-y*u)*s
  }
  // 外面那一层从站着时朝的方向翻到躺稳时朝的方向，翻过去的角度照铺好的来，不抄近路。over 是翻过去几成。
  // 对折的地方要去的方向会一下子反过来，那也只能慢慢拧过去。
  let over=0
  function twist(fresh,dt){
    const most=SPIN*dt
    for(let j=0;j<n;j++){
      const i=3*j
      if(over>=1&&W[j]>=1)for(let r=0;r<3;r++)a[r]=La[i+r]
      else{
        carry(Sa,St,i,a)
        if(over){
          carry(La,Lt,i,b)
          const angle=between(i,a,b)
          turn(i,a,(angle+2*PI*round((roll[j]-angle)/(2*PI)))*over)
        }
      }
      if(!fresh){
        carry(Pa,Qt,i,b)
        const left=between(i,b,a)
        if(abs(left)>most){turn(i,b,left<0?-most:most);for(let r=0;r<3;r++)a[r]=b[r]}
      }
      Pa.set(a,i)
    }
  }
  // 写进贴图，排法见 skin.mjs。painted 是往后靠到几成就整缕换成躺着的画法。
  function write(painted){
    const {table,wide}=skin
    for(let c=0;c<chains;c++){
      const row=4*wide*c,tail=row+4*(rows+1),across=tail+4,o=3*c*rows,e=o+3*(rows-1)
      for(let r=0;r<3;r++){table[row+r]=2*P[o+r]-P[o+3+r];table[tail+r]=2*P[e+r]-P[e-3+r]}
      table[row+3]=share[3*c+1];table[tail+3]=share[3*c+2];table[across+3]=landing[c]
      for(let k=0;k<rows;k++){
        for(let r=0;r<3;r++){table[row+4*(k+1)+r]=P[o+3*k+r];table[across+4*k+r]=Pa[o+3*k+r]}
        table[row+4*(k+1)+3]=max(W[c*rows+k],painted)
      }
    }
    skin.uniforms.lines.value.needsUpdate=true
  }

  // —— 在床上 ——
  // 从发根到发梢 x 处落下几成。
  const fall=([root,rooted,tip,tipped],recline,x)=>smooth(recline,root+(tip-root)*x,rooted+(tipped-rooted)*x)
  let rested=false
  // recline 往后靠到几成，out 是正在起身，awake 醒了几成，turn 往屋里翻过几成，behind 是翻过身了，view 仰着看平板几成。返回画法换过去几成。
  function abed({recline=0,out=0,awake=0,turn=0,behind=false,view=0,cover,support},fresh,dt){
    const turned=clamp(turn,0,1),viewed=clamp(view,0,1),off=out&&smooth(awake,...AWAKE)
    for(let c=0;c<chains;c++){
      // 侧着的时候搭在肩上的几缕滑到身后，再翻回来就留在枕头外侧，和看平板时一样，不会自己爬回胸前。
      const over=ways[c].quilt,v=over?viewed+(1-viewed)*off:viewed,t=turned*(1-v),flat=1-v-t,aside=over&&behind?flat:0
      share[3*c]=flat-aside;share[3*c+1]=t;share[3*c+2]=v+aside
    }
    surfaces.bed.rest(support.nest)
    surfaces.bed.pressed.set(smooth(recline,...SINK)*(support.load??1),turned,1-smooth(cover?.weight||0,0,.25))
    for(let j=0;j<n;j++){
      const x=(j%rows)/(rows-1),to=fall(DOWN,recline,x)*(1-out)+fall(UP,recline,x)*out
      W[j]=fresh?to:W[j]+(to-W[j])*(1-exp(-dt/(LATE[0]+(LATE[1]-LATE[0])*x**1.5)))
      if(abs(W[j]-to)<1e-4)W[j]=to
    }
    const flip=smooth(recline,...FLIP)
    over=fresh?flip:over+(flip-over)*(1-exp(-dt/.06))
    skin.gather(smooth(max(W[0],W[rows-1]),0,TUCK))
    skin.uniforms.bare.value=0
    resting(skeleton.boneMatrices,cover)
    // 躺稳以后就不算拖着的样子了，她一睡好久。起身时再从那时的样子算起。
    const settled=W.every(w=>w>=1)
    if(!settled)drag(fresh||rested,dt,recline,support)
    rested=settled
    path(surfaces.bed,out>.5)
    quilt.clear(P,W)
    return smooth(recline,...PAINT)
  }
  // —— 坐在飘窗上，只让开，不铺 ——
  function byWindow(fresh,dt){
    W.fill(0);over=0
    skin.gather(0)
    skin.uniforms.bare.value=lean(fresh,dt)
    P.set(D)
    return 0
  }

  let clock,site,support
  // seat 是她坐着、躺着时的各样数，由动作那边给。返回现在穿的是不是这一副。
  return {follow(time,seat){
    const dt=time-clock,jumped=!(dt>=0&&dt<=.6),place=seat?.support?.site,sitting=!!surfaces[place],began=sitting&&place!==site
    clock=time
    if(sitting){site=place;support=seat.support}
    // 起身以后头发还搭在床沿、窗台上。等它离开了，里衬也放下来，和平时那一副合上再换，看不出换过。
    else if(jumped||max(apart,.1*over,.1*skin.uniforms.bare.value)<CLOSE)site=undefined
    skin.show(!!site)
    if(!site)return false
    // 换上的那一刻从平时的样子接着动，时钟跳了一段才直接到位。
    if(began)shift.fill(0)
    skin.uniforms.byWindow.value=site==='window'
    // 引擎第一次画的时候会换一块更大的数组，所以每次现取。
    skeleton.update()
    standing(skeleton.boneMatrices)
    const fresh=jumped||began,painted=site==='bed'?abed(sitting?seat:{support},fresh,dt):byWindow(fresh,dt)
    steady(surfaces[site],jumped,dt)
    Qt.set(Pt)
    tangents(P,Pt)
    twist(fresh,dt)
    write(painted)
    return true
  }}
}
