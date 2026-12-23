// 看视频时换着地方看。站累了捧着平板走一圈，去飘窗坐一阵，再去床上躺一阵，转完从头来。
// 每处的时长从她安顿好、拿稳平板算起，忙别的时停表，回来接着数。这里只管在哪儿看和怎么走，不碰姿势。
import {canStand} from '../navigation.mjs'
const tour=[['stand',36],['stroll',25],['window',96],['stand',30],['stroll',25],['bed',120]]
const seats=new Set(['window','bed'])
export const spotOf=place=>seats.has(place)?place:'device'

export function createRoam() {
  let stop=0,spent=0,last=null
  const next=()=>{stop=(stop+1)%tour.length;spent=0}
  const half=()=>spent>tour[stop][1]/2
  return {
    // 推开门时她可能正站着、坐在飘窗或躺在床上，由这件事的编号决定，同一件事每次都一样。
    begin(id){stop=[0,2,5][Math.abs(id)%3];spent=0},
    // watching 是正在看视频，settled 是人到了、平板也拿稳了。
    step(time,watching,settled=false) {
      const dt=last===null?0:Math.max(0,time-last)
      last=time
      if(!watching) {
        // 坐着、躺着时被叫走，已经待了大半就不再坐回去。
        if(seats.has(tour[stop][0])&&half())next()
        return 'stand'
      }
      if(settled&&(spent+=dt)>=tour[stop][1])next()
      return tour[stop][0]
    },
    // 那里正被她睡觉或看书占着，先去下一处。
    skip(){next();return tour[stop][0]},
  }
}

// 屋子中间空着的一圈，避开画桌、软墩和床。每点落一步，朝着前面不远处慢慢拐，不走折角。
const ring={x:-.24,z:.27,rx:.74,rz:.84},pace=.235,bend=.34
export const lapSteps=22
export function ramble(from,steps=lapSteps) {
  const trail=[]
  let {x,z,yaw}=from
  for(let i=0;i<steps;i++) {
    const at=Math.atan2((z-ring.z)/ring.rz,(x-ring.x)/ring.rx)+.62
    const angle=Math.atan2(ring.x+ring.rx*Math.cos(at)-x,ring.z+ring.rz*Math.sin(at)-z)-yaw
    yaw+=Math.max(-bend,Math.min(bend,Math.atan2(Math.sin(angle),Math.cos(angle))))
    x+=pace*Math.sin(yaw);z+=pace*Math.cos(yaw)
    if(!canStand({x,z}))break
    trail.push({x,z,yaw,tread:true})
  }
  return trail
}
