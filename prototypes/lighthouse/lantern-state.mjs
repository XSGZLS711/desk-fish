// 投影只由演出时间推进。空星被选中后等她站定、回头，再把最后一颗点亮。
export function createLantern(onPhase) {
  let phase=0, readyAt=null, lit=false, prompted=false, last=-Infinity
  function set(n,full=false) {
    phase=n; lit=full; prompted=false; readyAt=null
    onPhase(n,full)
  }
  function handle(key,time,busy=false) {
    if(key==='leave') {
      if(phase) set(0)
      return
    }
    if(time-last<.40) return
    if(!phase || (phase===3 && !busy && lit)) {
      last=time; set(2)
      return 'lamp'
    }
    if(phase!==2) return
    if(key==='lamp') return 'show'
    last=time; set(3)
    return 'join'
  }
  function update(time,waiting,gazeAge) {
    if(phase===3 && !lit && gazeAge>=1.6) {
      set(3,true)
      return 'glow'
    }
    if(phase!==2 || !waiting) return
    readyAt??=time
    if(time-readyAt>=11.5) return handle('star',time)
    if(!prompted && time-readyAt>=5) {
      prompted=true
      return 'hint'
    }
  }
  return {handle,update,get phase(){return phase},get visible(){return phase===3 && !lit ? 2 : phase}}
}
