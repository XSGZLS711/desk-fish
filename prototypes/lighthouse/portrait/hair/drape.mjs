// 头发碰到家具以后怎么让，枕着、靠着的时候怎么铺。
// 弹簧骨从发根往发梢一节一节算，哪一节碰到东西就只有它自己转开，上面几节不跟着让，弯全挤在一处，发尾拧成一团。
// 这里把每列当成一条不能伸缩的软绳，发根钉在头上，其余各点一起挪，反复几遍，弯就匀开了。这是基于位置的约束，布料和绳子常用。
// 没碰到家具的几列一点不动，站着、走着、跑着还是弹簧骨算出来的样子。
import * as T from 'three'
import {lay} from './resting.mjs'
const {hypot,abs,max,min,exp,sin,cos,sqrt,atan2}=Math
const {smoothstep:smooth,degToRad:rad}=T.MathUtils
// 一步里反复几遍。
const loops=8
// 贴着东西时相邻两节最多弯这么多度，没贴着时照弹簧骨的来。
const tight=rad(38),loose=rad(62)
// 贴着布面时只滑得动原来的这么多。陷进去以后每秒最多往外挪几米。转身时被身子带着扫过去，每秒最多几米。
const slip=.15,speed=1.5,rush=1.1
// 躺下、靠下时头发不自己落：头往后倒，一条软绳会往上拱成一团。每一节从刚才的走向匀匀转到铺好的走向，起身时倒着来。
// 越往发梢到得越晚，从发根到发梢各晚这么多秒。
const late=[.03,.03,.04,.05,.06,.075,.09,.11]
// 铺着的时候从发根到发梢各有多听铺好的朝向，发根那几节还要连着头。
const firm=[.5,1.5,3,4,4,4,4]
// 面朝哪边慢慢转过去，用这么多秒。
const settle=.10
export function drape(joints,{columns,rows,center,head,colliders,faces}){
  const m=columns.length,row=rows+1,n=m*row,parted=columns.findIndex(q=>q>=0)
  // 这一步各点想去哪，上一步在哪，铺好的该在哪，贴着的面朝哪，贴得多实。
  const P=new Float64Array(3*n),Q=new Float64Array(3*n),G=new Float64Array(3*n),N=new Float64Array(3*n),touch=new Float32Array(n),spare=new Float32Array(n)
  // 每一节的走向，刚要躺下时的走向，头发外面那一层朝着哪边，铺好以后该朝着哪边。
  const D=new Float64Array(3*m*rows),A=new Float64Array(3*m*rows),U=new Float64Array(3*m*rows),F=new Float64Array(3*m*rows)
  const live=new Float32Array(m)
  const V=()=>new T.Vector3()
  const axes=joints.map(j=>j.initialLocalChildPosition.clone().normalize())
  const outs=axes.map((a,i)=>{
    const q=rad(columns[(i-i%rows)/rows]),o=V().set(sin(q),0,-cos(q))
    return o.addScaledVector(a,-o.dot(a)).normalize()
  })
  const t=[0,0,0],inverse=new T.Matrix4(),p=V(),e=V(),d=V(),u=V(),v=V(),w=V(),R=new T.Quaternion(),S=new T.Quaternion(),K=new T.Quaternion(),H=new T.Quaternion(),still=new T.Quaternion()
  const lines={},plumb=columns.map(q=>V().set(-.1*abs(sin(rad(q))),-1,-.45).normalize())
  let ready=false,lengths,place,held=0
  const at=(c,k)=>3*(c*row+k)
  function read(){
    for(let c=0;c<m;c++)for(let k=0;k<row;k++){
      const m4=(k?joints[c*rows+k-1].child:joints[c*rows].bone).matrixWorld.elements,j=at(c,k)
      P[j]=m4[12];P[j+1]=m4[13];P[j+2]=m4[14]
    }
  }
  // 离最近的家具多远，方向写进 t。
  function nearest(c,k,r){
    const j=at(c,k);let best=1,x=0,y=1,z=0
    for(const face of faces){const f=face(P[j],P[j+1],P[j+2],r,t);if(f<best){best=f;[x,y,z]=t}}
    t[0]=x;t[1]=y;t[2]=z
    return best
  }
  function keep(a,b,length,wa,wb){
    const x=P[b]-P[a],y=P[b+1]-P[a+1],z=P[b+2]-P[a+2],l=hypot(x,y,z)||1e-6,f=(l-length)/l/(wa+wb)
    P[a]+=x*f*wa;P[a+1]+=y*f*wa;P[a+2]+=z*f*wa
    P[b]-=x*f*wb;P[b+1]-=y*f*wb;P[b+2]-=z*f*wb
  }
  const turnTo=(d,to,share)=>d.applyQuaternion(K.identity().slerp(S.setFromUnitVectors(d,to),share))
  // 顺着摆好的那条线从发根往下走，隔一节头发的长度落一点。头挪了，近发根的一段跟着弯过去，多出来的从发梢送出去。
  function guide(site,amount,fresh){
    const lined=lines[site]??=lay(site,columns)
    center.matrixWorld.decompose(p,still,e)
    if(place!==site){
      place=site
      K.copy(still).invert()
      for(let c=0;c<m;c++)for(let k=0;k<rows;k++){
        const a=at(c,k)
        // 一出场就躺着，没有刚才的样子可记，就当头发是顺着往下垂的。
        if(fresh)d.set(0,-1,0)
        else d.set(Q[a+3]-Q[a],Q[a+4]-Q[a+1],Q[a+5]-Q[a+2]).normalize().applyQuaternion(K)
        d.toArray(A,3*(c*rows+k))
      }
    }
    for(let c=0;c<m;c++){
      const line=lined[c],spot=(v,i)=>v.copy(line[i]).addScaledVector(e,line[i].give)
      p.fromArray(P,at(c,0)).toArray(G,at(c,0))
      e.subVectors(p,line[0])
      let i=0
      const on=p.clone()
      for(let k=0;k<rows;k++){
        const j=3*(c*rows+k),length=lengths[c*rows+k]
        while(i<line.length-2&&spot(v,i+1).distanceTo(on)<length)i++
        spot(u,i);spot(v,i+1).sub(u);w.subVectors(u,on)
        const a=v.dot(v),b=v.dot(w),s=(sqrt(max(0,b*b-a*(w.dot(w)-length*length)))-b)/a
        w.addScaledVector(v,s);on.add(w);w.normalize()
        line[i].out.toArray(F,j)
        d.fromArray(A,j).applyQuaternion(still)
        let come=amount
        if(site==='window'){
          // 前一半先拢到背后垂着，让开撑着的手，也不从胸前抄近路。后一半再落到坐垫上。
          turnTo(d,v.copy(plumb[c]).applyQuaternion(still),smooth(amount,0,.5))
          come=smooth(amount,.5,1)
        }
        turnTo(d,w,come)
        p.addScaledVector(d,length).toArray(G,at(c,k+1))
      }
    }
  }
  return {live,
    // 有几成是按铺好的样子收着的。
    get held(){return held},
    // 这一节平贴在布面上贴得多实。
    pressed:i=>{const c=(i-i%rows)/rows,b=c*row+i%rows;return live[c]*(touch[b]+touch[b+1])/2*(1-D[3*i+1]**2)},
    // 时钟跳了一段，重新落好之前先忘掉原来贴着哪。
    reset(){ready=false;place=undefined;touch.fill(0);live.fill(0)},
    // 弹簧骨刚算完一步，接着让开家具。site 是枕着、靠着的地方，amount 从零到一是躺下、靠下的程度。
    step(dt,site,amount,turning){
      read()
      const fresh=!ready
      if(fresh){Q.set(P);ready=true}
      lengths??=joints.map((_,i)=>{const a=at((i-i%rows)/rows,i%rows);return hypot(P[a+3]-P[a],P[a+4]-P[a+1],P[a+5]-P[a+2])})
      held=smooth(amount,0,.06)
      if(amount)guide(site,amount,fresh)
      else place=undefined
      const limit=speed*dt
      let any=false
      for(let c=0;c<m;c++){
        let near=amount>0
        for(let k=1;k<row;k++){
          const i=c*row+k,f=nearest(c,k,joints[c*rows+k-1].settings.hitRadius)
          spare[i]=min(0,f+limit)
          if(f<.003){near=true;if(!touch[i]){N[3*i]=t[0];N[3*i+1]=t[1];N[3*i+2]=t[2]}}
        }
        live[c]+=((near?1:0)-live[c])*(1-exp(-dt/(near?.06:.20)))
        if(!near&&live[c]<.02&&turned(c)<.03)live[c]=0
        any||=live[c]>0
      }
      if(!any){finish(dt);return}
      // 贴着布面的先刹住：身子带着头发走的那一段不算，只许它慢慢滑。她转身时跟着一起扫过去，不刹。
      const glide=min(1,(slip+(1-slip)*smooth(turning,.2,1.2))/(dt*60))
      for(let c=0;c<m;c++)if(live[c])for(let k=1;k<row;k++){
        // 只有搁在上面的才刹得住，蹭着侧边走过去的照样滑。
        const i=c*row+k,j=3*i,s=touch[i]*(1-glide)*(1-held)*max(0,N[j+1])**2
        let x=P[j]-Q[j],y=P[j+1]-Q[j+1],z=P[j+2]-Q[j+2]
        const over=min(1,4*live[c])*max(0,1-rush*dt/(hypot(x,y,z)+1e-9))
        P[j]-=x*over;P[j+1]-=y*over;P[j+2]-=z*over
        x-=x*over;y-=y*over;z-=z*over
        if(s>0){
          const f=x*N[j]+y*N[j+1]+z*N[j+2]
          P[j]-=(x-f*N[j])*s;P[j+1]-=(y-f*N[j+1])*s;P[j+2]-=(z-f*N[j+2])*s
        }
        if(held){
          const come=fresh?1:1-exp(-dt/late[k])
          for(let a=j;a<j+3;a++){G[a]=Q[a]+(G[a]-Q[a])*come;P[a]+=(G[a]-P[a])*held}
        }
      }
      for(let pass=0;pass<loops;pass++)for(let c=0;c<m;c++){
        if(!live[c])continue
        for(let h=0;h<rows;h++){const k=pass%2?rows-1-h:h;keep(at(c,k),at(c,k+1),lengths[c*rows+k],k?1:0,1)}
        // 弯得太急就把隔一节的两点撑开。
        const angle=loose+(tight-loose)*live[c]
        for(let k=1;k<rows;k++){
          const a=at(c,k-1),b=at(c,k+1),x=lengths[c*rows+k-1],y=lengths[c*rows+k],least=sqrt(x*x+y*y+2*x*y*cos(angle))
          if(hypot(P[b]-P[a],P[b+1]-P[a+1],P[b+2]-P[a+2])<least)keep(a,b,least,k>1?1:0,1)
        }
        // 身子和家具。
        for(let k=1;k<row;k++){
          const i=c*row+k,j=3*i,r=joints[c*rows+k-1].settings.hitRadius
          if(amount<1&&pass%2===0)for(const o of colliders){
            p.set(P[j],P[j+1],P[j+2])
            const f=o.shape.calculateCollision(o.colliderMatrix,p,r,e)
            if(f<0){P[j]-=e.x*f;P[j+1]-=e.y*f;P[j+2]-=e.z*f}
          }
          for(const face of faces){
            const f=face(P[j],P[j+1],P[j+2],r,t)-spare[i]
            if(f<0){P[j]-=t[0]*f;P[j+1]-=t[1]*f;P[j+2]-=t[2]*f}
          }
        }
      }
      // 躺稳、靠稳了就照铺好的样子放着，不再和枕头互相推。最后从发根往下把每一节量准，骨头不能伸缩。
      const settled=smooth(amount,.6,1)
      for(let c=0;c<m;c++)if(live[c]){
        if(settled)for(let j=at(c,1);j<at(c,row);j++)P[j]+=(G[j]-P[j])*settled
        for(let k=0;k<rows;k++)keep(at(c,k),at(c,k+1),lengths[c*rows+k],0,1)
      }
      finish(dt)
    }}
  // 外面那一层现在朝着的，和不碰东西时该朝着的，最多差多少。
  function turned(c){
    let far=0
    for(let k=0;k<rows;k++){
      const j=3*(c*rows+k)
      w.copy(outs[c*rows+k]).transformDirection(joints[c*rows+k].bone.matrixWorld)
      far=max(far,1-(w.x*U[j]+w.y*U[j+1]+w.z*U[j+2]))
    }
    return far
  }
  function finish(dt){
    inverse.copy(center.matrixWorld).invert()
    const press=1-exp(-dt/.06),turn=1-exp(-dt/settle)
    head.getWorldQuaternion(H)
    for(let c=0;c<m;c++){
      if(!live[c]){
        // 没碰到东西：只记下弹簧骨算出来的朝向，备着哪天碰到。
        for(let k=0;k<rows;k++)w.copy(outs[c*rows+k]).transformDirection(joints[c*rows+k].bone.matrixWorld).toArray(U,3*(c*rows+k))
        for(let k=1;k<row;k++)touch[c*row+k]=0
        continue
      }
      for(let k=1;k<row;k++){
        const i=c*row+k,j=3*i,on=nearest(c,k,joints[c*rows+k-1].settings.hitRadius)<.003
        touch[i]+=((on?1:0)-touch[i])*press
        if(on)v.fromArray(N,j).lerp(w.fromArray(t),press).normalize().toArray(N,j)
      }
      for(let k=0;k<rows;k++){
        const a=at(c,k),b=at(c,k+1)
        d.set(P[b]-P[a],P[b+1]-P[a+1],P[b+2]-P[a+2]).normalize().toArray(D,3*(c*rows+k))
      }
    }
    for(let c=0;c<m;c++){
      if(!live[c])continue
      K.copy(H)
      for(let k=0;k<rows;k++){
        const i=c*rows+k,j=3*i,joint=joints[i],b=c*row+k
        d.fromArray(D,j)
        // 先照弹簧骨的办法，顺着上一节转过来。
        R.copy(K).multiply(joint._initialLocalRotation)
        w.copy(axes[i]).applyQuaternion(R)
        const facing=(1+w.dot(d))/2
        R.premultiply(S.setFromUnitVectors(w,d))
        w.copy(outs[i]).applyQuaternion(R)
        // 再看贴着的面、下一节和左右两列朝哪，慢慢转过去。
        v.copy(w).multiplyScalar(smooth(facing,.02,.25))
        if(k<rows-1)lean(v,i+1,d,.5*live[c])
        for(const s of [-1,1]){
          const o=c+s
          if(o<0||o>=m||(s<0?c===parted:o===parted)||!live[o])continue
          const h=3*(o*rows+k),q=rad(columns[c]-columns[o]),x=U[h],y=U[h+1],z=U[h+2],a=D[h],f=D[h+1],g=D[h+2],C=cos(q)*.25*live[c],Z=sin(q)*.25*live[c]
          v.x+=C*x+Z*(f*z-g*y);v.y+=C*y+Z*(g*x-a*z);v.z+=C*z+Z*(a*y-f*x)
        }
        // 铺好的照着铺的样子朝，近发根的几节慢慢转过去。
        if(held)v.addScaledVector(u.fromArray(F,j),held*firm[k])
        // 别处平躺着的一节，扁的那面贴住布面，里外不翻过来。竖着垂下来、只是蹭到边上的不跟着拧。
        if(held<1)for(const h of [b,b+1])if(h%row&&touch[h]){u.fromArray(N,3*h);v.addScaledVector(u,2*(1-held)*touch[h]*(1-d.y*d.y)*w.dot(u))}
        v.addScaledVector(d,-v.dot(d))
        u.fromArray(U,j);u.addScaledVector(d,-u.dot(d))
        if(v.lengthSq()>1e-6)u.normalize().lerp(v.normalize(),turn)
        u.addScaledVector(d,-u.dot(d)).normalize().toArray(U,j)
        const angle=atan2(v.crossVectors(w,u).dot(d),w.dot(u))
        R.premultiply(S.setFromAxisAngle(d,angle)).normalize()
        const {bone}=joint
        bone.quaternion.copy(K).invert().multiply(R)
        bone.updateMatrix()
        bone.matrixWorld.multiplyMatrices(bone.parent.matrixWorld,bone.matrix)
        K.copy(R)
        // 发梢那一头交还给弹簧骨。贴着面的不许弹起来，也不带着身子的速度走。
        const g=3*(b+1),calm=max(touch[b+1],held)
        if(calm){
          const x=P[g]-Q[g],y=P[g+1]-Q[g+1],z=P[g+2]-Q[g+2],s=touch[b+1]*max(0,x*N[g]+y*N[g+1]+z*N[g+2]),f=1-.5*calm
          p.set(P[g]-(x-s*N[g])*f,P[g+1]-(y-s*N[g+1])*f,P[g+2]-(z-s*N[g+2])*f).applyMatrix4(inverse)
          joint._prevTail.lerp(p,calm)
        }
        joint._currentTail.fromArray(P,g).applyMatrix4(inverse)
      }
      joints[c*rows+rows-1].child.updateWorldMatrix(false,false)
    }
    Q.set(P)
  }
  // 把另一节的朝向顺着走向转过来，按分量加进去。
  function lean(v,i,d,s){
    const j=3*i,a=D[j],b=D[j+1],g=D[j+2],x=U[j],y=U[j+1],z=U[j+2]
    const cosine=a*d.x+b*d.y+g*d.z
    if(cosine<-.9)return
    const p=(a+d.x)*x+(b+d.y)*y+(g+d.z)*z,f=p/(1+cosine)
    v.x+=s*(x-f*(a+d.x));v.y+=s*(y-f*(b+d.y));v.z+=s*(z-f*(g+d.z))
  }
}
