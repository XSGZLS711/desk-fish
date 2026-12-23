// 坐在飘窗上的时候。背后是两只靠垫，一侧是窗，底下是坐垫。头发照站着时的样子垂着，碰到哪一面就整截让开，发梢的卷不变形。
import * as T from 'three'
const {hypot,max,min,exp}=Math
const smooth=T.MathUtils.smoothstep
// 离那一面不到 m 就开始让，越近让得越多，不会一下子顶上去。
const soften=(d,m)=>d<m?m*exp((d-m)/m):d
// 离塔心这么远才算进了飘窗。
const INSIDE=[1.60,1.68]
// 发梢离坐垫至少多远。坐垫边上鼓起来的一圈不算，最高只当成这么高。
const HOVER=.02,FLAT=.215
// 贴着后背的里衬收进各缕里，用这么多秒。
const TUCK=.12

// 数组同 bed.mjs，tips 是站着时每一缕的发梢在哪。
export function leaning({chains,rows,S,D,landing,tips},{seat,cushions}){
  // 发梢合在一起的几缕算一绺，一起让。头两缕是耳下的，各算各的。
  const locks=[]
  for(let c=0,e;c<chains;c=e){
    for(e=c+1;c>1&&e<chains&&tips[e-1].distanceTo(tips[e])<.03;)e++
    locks.push([c,e])
  }
  const push=new Float32Array(rows),peak=new Float32Array(rows)
  // 一处要让开，上下两节跟着一起让。发根跟着头，不动。
  function together(){
    for(let j=0;j<rows;j++){peak[j]=0;for(let k=max(0,j-2);k<=min(rows-1,j+2);k++)peak[j]=max(peak[j],push[k])}
    for(let j=0;j<rows;j++){let sum=0;for(let k=j-2;k<=j+2;k++)sum+=peak[max(0,min(rows-1,k))];push[j]=sum/5*smooth(j,0,3)}
  }
  let tucked=0
  // 返回里衬收进去几成。
  return function lean(fresh,dt){
    // 后颈多高，取最外层几绺的发根。
    let neck=0,over=0
    for(let c=2;c<20;c++)neck+=S[3*c*rows+1]/18
    for(const [first,end] of locks){
      // 一绺里最低的一点，比坐垫低多少就收上来多少：卷着的一截整个抬起，收短的是上面直的一段。比后颈高的贴着头，不动。
      let at=3*first*rows
      for(let i=at;i<3*end*rows;i+=3)if(S[i+1]<S[at+1])at=i
      const r=hypot(S[at],S[at+2]),low=S[at+1],pull=min(1,2.5/r),on=smooth(r,...INSIDE)
      const d=min(FLAT,seat(max(S[at],-.86)*pull,S[at+2]*pull))+HOVER-low
      const up=on*(d<0?0:d<HOVER?d*d/(2*HOVER):d-HOVER/2),span=max(.05,neck-low-.16)
      over+=on*(end-first)/chains
      for(let c=first;c<end;c++){
        const o=3*c*rows
        landing[c]=rows-1
        for(let j=0,i=o;j<rows;j++,i+=3){
          D[i+1]=S[i+1]+up*smooth((neck-S[i+1])/span,0,1)
          const wall=cushions(D[i+1],S[i+2])+.012
          push[j]=wall+soften(S[i]-wall,.08)-S[i]
        }
        together()
        for(let j=0,i=o;j<rows;j++,i+=3){
          D[i]=S[i]+push[j]
          // 窗框上宽下窄。
          const R=hypot(D[i],S[i+2]),pane=2.50+.12*smooth(D[i+1],.27,.66)
          push[j]=R-pane+soften(pane-R,.05)
        }
        together()
        for(let j=0,i=o;j<rows;j++,i+=3){
          const k=1-push[j]/hypot(D[i],S[i+2])
          D[i]*=k;D[i+2]=S[i+2]*k
        }
      }
    }
    // 头发到了坐垫上方，贴着后背的那层里衬下半截收进各缕里，免得夹在中间皱成纸，离开了再放出来。
    over=smooth(over,.1,.6)
    return tucked=fresh?over:tucked+(over-tucked)*(1-exp(-dt/TUCK))
  }
}
