// 图标全为内嵌矢量。手势与键盘可分别操作。控制层以外所有像素交回三维画布。
import {labels,keys} from './activity/routine.mjs'
const glyphs = {
  garden:'<path d="M3 18h18l-1 4H4zM12 18v-6C7 12 4 9 4 5c5 0 8 2 8 7Zm0 2c0-7 3-11 9-11 0 6-3 9-9 9"/>',
  island:'<path d="M2 19q3-2 6 0t6 0t6 0M7 17l1.5-8h7L17 17M7 9h10M9 9V5l3-3 3 3v4M2 4l5 2m10 0 5-2M12 13v1"/>',
  daily:'<path d="M5 5l-3 4h5M20 8a9 9 0 0 0-17 1m16 10 3-4h-5M4 16a9 9 0 0 0 17-1"/><circle cx="12" cy="12" r="2"/>',
  shelf:'<path d="M4 4h7v7H4zM13 13h7v7h-7zM16 3v7m-3.5-3.5h7M4 13h7v7H4z"/>',
  sunset:'<path d="M3 17h18M6 21h12M12 3v3M4 8l2 2m14-2-2 2M7 17a5 5 0 1 1 10 0"/>',
  night:'<path d="M21 13.5A9 9 0 0 1 10.5 3a9 9 0 1 0 10.5 10.5ZM17 3v6m-3-3h6"/>',
  rain:'<path d="M6 15a4 4 0 0 1 0-8 6 6 0 0 1 11.5.6A4 4 0 0 1 19 15M9 14l-2 5m6-5-3 7m7-7-2 5"/>',
  map:'<path d="M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  home:'<path d="M20 10a8 8 0 1 0-1 7M20 4v6h-6"/><circle cx="12" cy="12" r="2.3"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.55 2.55 0 1 1 4 2.1q-1.5.9-1.5 2.4M12 17v.1"/>',
  trail:'<path d="M10 16c1-5-1-9-4-9-2.6 0-3.7 5-2 9zM5 19h4v1q-2 3-4 0zM14 11c-1-5 1-9 4-9 2.6 0 3.7 5 2 9zM15 14h4v1q-2 3-4 0z"/>',
  star:'<path d="m12 2 3 6.5 7 1-5.2 5 1.3 7L12 18l-6.1 3.5 1.3-7-5.2-5 7-1z"/>',
  light:'<circle cx="12" cy="11" r="6.3"/><path d="M8 21h8M12 17v4M10 11l2 2 3-4M17 6l3-3M4 3l3 3"/>',
  pause:'<path d="M8 5v14M16 5v14" stroke-width="4"/>',play:'<path d="M7 4l12 8-12 8z"/>',
  glass:'<path d="M3 21V10a9 8 0 0 1 18 0v11zM12 3v18M4 12h16"/>',
}
const icon = name => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+glyphs[name]+'</svg>'
const button=(id,label,symbol,short=false)=>'<button type="button" title="'+label+'" aria-label="'+label+'" data-key="'+id+'">'+(symbol?icon(symbol):'')+(short?'':'<span>'+label+'</span>')+'</button>'
// parent 是控件挂在哪。extra 是接入方多出来的陈设按钮，guide 是玩法里多一段说明，style 是上次选的走姿。
export function bindUI(action, choose, {parent=document.body,extra=[],guide='',style='auto'}={}) {
  const group = document.createElement('div')
  group.id='hud'
  group.innerHTML = `
  <nav aria-label="窗外光景" id="weather" class="strip glass">
    ${button('sunset','夕照','sunset')}${button('night','月夜','night')}${button('rain','听雨','rain')}
  </nav>
  <nav aria-label="视角与播放" id="view" class="strip glass">
    ${button('island','岛外','island')}${button('garden','菜地','garden')}${button('map','俯看','map',true)}${button('home','复位','home')}${button('pause','暂停','pause',true)}${button('help','玩法','help',true)}
  </nav>
  <nav aria-label="小屋漫游" id="trip" class="strip glass">
    <label title="选择走姿">${icon('trail')}
      <select id="style" aria-label="选择走姿">
      <option value="auto">随心走</option><option value="daily">日常</option><option value="curious">好奇</option>
      <option value="happy">欢快</option><option value="hurry">赶路</option><option value="run">小跑</option><option value="sleepy">困倦</option>
      </select>
    </label>
    ${button('daily','自主生活','daily',true)}<b></b>
    ${['window','plush','desk','bed'].map(k=>button(k,labels[k])).join('')}
    ${button('shelf','更多陈设','shelf',true)}
  </nav>
  <nav id="shelf" aria-label="更多陈设" class="glass strip" hidden>
    ${['starLight','orb','artwork','bedLight',...extra].map(k=>button(k,labels[k])).join('')}
  </nav>
  <button class="glass" type="button" id="story" data-key="story"></button>
  <button title="找到黄铜灯" data-key="story" id="cue" hidden></button>
  <aside class="glass" id="hint" role="status" aria-live="polite" hidden></aside>
  <section id="tips" class="glass" aria-label="玩法" hidden>
    <h1>啾啾的灯塔画室</h1>
    <p>点地板走过去，点啾啾招手。点书、床、画桌或小鲸开始活动，按 2 至 5 也可以。想让她起身，再点一次或选别处。</p>
    <p>黄铜灯亮起后点空心星。试试柜上的星星灯、雪景球、挂画和床头灯，对应 6 至 9。关灯不会吵醒她。</p>
    <p>选「小跑」再点远处。随心走时，啾啾也会小跑去找远处的小鲸。空闲一会儿，她会自己安排活动。点走姿旁的循环按钮切换自主生活。</p>
    <p>拖动或按方向键绕看，滚轮或双指缩放。按 I 看整座灯塔，1 俯看，0 复位。空格暂停，H 隐藏或恢复按钮。</p>
    <p>按 G 去菜地。点空箱选种，干了点一下浇水，熟了点一下收菜。土干只会停长。按 I 或 0 回屋。</p>
    ${guide&&'<p>'+guide+'</p>'}
    ${button('help','继续逛')}
  </section>`
  parent.appendChild(group)
  const get = id => group.querySelector('#'+id)
  const buttonFor = id => group.querySelector('button[data-key="'+id+'"]')
  const cue=get('cue'), hint=get('hint'), story=get('story')
  const shelf=get('shelf')
  const daily=active=>{const b=buttonFor('daily');b.setAttribute('aria-pressed',String(active));b.title=b.ariaLabel=active?'暂停自主生活':'开启自主生活'}
  const outside=active=>{const b=buttonFor('island');b.setAttribute('aria-pressed',String(active));b.querySelector('span').textContent=active?'回屋':'岛外';b.title=b.ariaLabel=active?'回到屋内 · I':'岛外看灯塔 · I'}
  function dismiss(){shelf.hidden=true;get('tips').hidden=true;buttonFor('shelf').setAttribute('aria-expanded','false')}
  for(const [key,k] of Object.entries(keys))buttonFor(k).title=labels[k]+' · '+key
  let current=null
  function site(k){
    if(k===current)return
    for(const id of ['bed','window','desk','plush']){
      const b=buttonFor(id)
      const title=b.querySelector('span').textContent=id===k?({bed:'叫醒啾啾',window:'合书起身',desk:'放笔起身',plush:'收回手'})[id]:labels[id]
      b.title=b.ariaLabel=title+' · '+Object.keys(keys).find(n=>keys[n]===id)
      b.setAttribute('aria-pressed',String(k===id))
    }
    current=k
  }
  daily(true);outside(false)
  buttonFor('garden').title='菜地 · G'
  let timer,deadline=0
  function notice(message,ms=2450) {
    clearTimeout(timer)
    deadline=ms/1000
    hint.textContent=message
    hint.hidden=!message
    if(message) timer=setTimeout(()=>hint.hidden=true,ms)
  }
  function help() {get('tips').hidden=!get('tips').hidden}
  function hide() {group.hidden=!group.hidden}
  group.addEventListener('click',e=>{
    const b=e.target.closest('button[data-key]')
    if (!b) return
    // 鼠标点过按钮后，空格仍交给场景。Tab 聚焦或辅助设备触发时保留原生键盘行为。
    if(e.detail>0 && document.activeElement===b) b.blur()
    const key=b.dataset.key
    if(key==='shelf') {
      get('tips').hidden=true;shelf.hidden=!shelf.hidden;b.setAttribute('aria-expanded',String(!shelf.hidden))
    }else if(key==='help'){shelf.hidden=true;help()}
    else {dismiss();action(key,key==='garden'&&e.detail===0?true:undefined)}
  })
  const compact=matchMedia('(max-width: 400px)')
  function sizeStyle(){get('style').options[0].textContent=compact.matches?'随心':'随心走'}
  compact.addEventListener('change',sizeStyle);sizeStyle()
  get('style').value=style
  get('style').addEventListener('change',e=>{choose(e.target.value);e.target.blur()})
  function sky(name) {
    for(const btn of get('weather').querySelectorAll('button')) btn.setAttribute('aria-pressed',String(btn.dataset.key===name))
  }
  function phase(n,lit=false,replay=false) {
    story.disabled=n===3 && !replay
    story.innerHTML=n===0?icon('light')+'点亮黄铜灯':n===2?icon('star')+'点亮最后一颗星':icon('star')+(replay?'再看一次光鲸':lit?'正在看光鲸…':'等她抬头…')
    cue.title=cue.ariaLabel=n===0?'点亮黄铜灯':'点亮空心星'
    cue.classList.toggle('bright',n===2)
  }
  function pause(on) {
    const b=buttonFor('pause')
    b.innerHTML=icon(on?'play':'pause')
    b.title=b.ariaLabel=on?'继续':'暂停'
  }
  function tick(dt) {
    if(!hint.hidden && (deadline-=dt)<=0) hint.hidden=true
  }
  function remove(){clearTimeout(timer);compact.removeEventListener('change',sizeStyle);group.remove()}
  const title=id=>buttonFor(id)?.title
  return {group,cue,sky,phase,help,hide,pause,notice,tick,site,daily,outside,dismiss,remove,title,get panel(){return !shelf.hidden || !get("tips").hidden}}
}
