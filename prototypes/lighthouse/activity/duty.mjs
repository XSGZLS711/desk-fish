// 真实活动和她自己的安排谁先谁后。译稿、来信和分享先做完，你的点选也要等一会儿。
// 看视频和睡觉给你的点选让路，你的事办完、她站稳一阵再接着。这里只管去哪儿和让不让，不碰姿势。
const papers=['receive','translate','deliver']
const phone=['message','write','waitReply','reply']
const tablet=['browse','view','subtitles','comments','draft','comment','share']
export const deviceOf=name=>phone.includes(name)?'phone':tablet.includes(name)?'tablet':null
export const siteOf=name=>papers.includes(name)?'desk':deviceOf(name)?'device':name==='sleep'?'bed':null
export const pressing=name=>papers.includes(name)||phone.includes(name)||name==='share'
// 她正忙时点了别的去处，用这句回你。
export const excuse=name=>papers.includes(name)?'等她把这份译稿写完吧':name==='share'?'她正要给你看呢':'等她回完消息吧'
const mood={desk:'hurry',phone:'hurry',tablet:'curious',bed:'sleepy'}
export const gaitOf=name=>mood[deviceOf(name)??siteOf(name)]
// 站稳多久才接着看视频或去睡。叫醒以后至少陪你这么久，起身的时间另算。
// 坐着、躺着看视频时，两段之间空一会儿不急着起来。
const breather=6,visit=30,linger=25

export function createDuty(report) {
  let command={activity:'idle',id:0},job=null,restAt=0,awakeUntil=-Infinity,busyAt=-Infinity
  const told=new Set()
  function wanted(time,asleep) {
    const {activity}=command
    if(siteOf(activity)&&activity!=='sleep')return activity
    return (asleep??activity==='sleep')&&time>=awakeUntil?'sleep':'idle'
  }
  // busy 表示你点的活动还在进行，或者她还没站稳。own 是她自己安排的，可以打断。cosy 是正坐着、躺着看视频。
  function next({time,asleep=null,busy=false,own=false,cosy=false}) {
    const activity=wanted(time,asleep),site=siteOf(activity)
    const same=job&&job.site===site&&(site!=='desk'||job.id===command.id)
    if(!same) {
      const before=job
      if(before&&!site&&cosy&&time<busyAt+linger)return {job}
      job=null
      if(!site)return before?{leave:before}:null
      if(!pressing(activity)&&!before&&busy&&!own){restAt=time+breather;return null}
      if(!pressing(activity)&&time<restAt)return before?{leave:before}:null
      job={site,id:command.id,activity}
    }
    job.activity=activity
    job.command=command
    busyAt=time
    return {job}
  }
  return {
    perform(value){command={activity:value.activity,id:value.id}},
    next,
    get job(){return job},
    get activity(){return command.activity},
    get busy(){return !!job&&pressing(job.activity)},
    // 你点了别处。看视频和睡觉让开，等她空下来再接着。
    yield(time){job=null;restAt=time+breather},
    rouse(time){awakeUntil=time+visit},
    // 同一件事的每个阶段只报一次。回报时可能马上收到下一件事。
    tell(phase) {
      if(!job||job.command!==command||job.activity!==command.activity)return
      const key=command.activity+'/'+command.id+'/'+phase
      if(told.has(key))return
      told.add(key)
      report?.({...command,phase})
    },
  }
}
