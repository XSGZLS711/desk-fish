/*
 * 啾啾的桌角 · 本地动作样片。时间单位是秒，画稿原点在左上，坐标为 1122 × 1402。
 * 四张画里的头、衣襟、前臂和眼皮独立取景。托住平板的手和机身始终来自同一张画。
 * 用普通脚本让预览也能直接从文件打开，不读挂件状态，不请求网络。
 */
(() => {
  'use strict'

  const cycle = 8
  const reply = 2.4
  const tau = Math.PI * 2
  const mix = (a, b, t) => a + (b - a) * t
  function ease(a, b, t) {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)
  }
  function keys(t, points) {
    for (let i = 1; i < points.length; i++) {
      const [to, end] = points[i]
      const [from, start] = points[i - 1]
      if (t <= to) return mix(start, end, ease(from, to, t))
    }
    return points[points.length - 1][1]
  }
  function blink(t, start, hold = 0.068) {
    const u = t - start
    return ease(0, 0.061, u) * (1 - ease(0.061 + hold, 0.16 + hold, u))
  }

  // 一次划动、停下细看、轻点选中。坐稳之后脚才慢下来，眨眼避开手最快的瞬间。
  function poseAt(t, touch = -1) {
    const breath = Math.sin(t * tau / 4)
    const swipe = keys(t, [
      [0, 0], [.29, -.028], [.63, .304], [.74, .314], [.96, -.277],
      [1.04, -.282], [1.46, -.033], [1.94, -.062], [2.46, -.062],
      [2.63, .126], [2.79, -.102], [3.17, -.047], [5.7, -.047], [6.85, .016], [8, 0],
    ])
    const attention = keys(t, [
      [0, 0], [.68, .3], [1.13, -.13], [1.75, .14], [2.53, .18],
      [2.91, .89], [3.38, .72], [4.36, .78], [5.85, .6], [6.75, .15], [8, 0],
    ])
    const sway = keys(t, [
      [0, 0], [.34, -.05], [1, .19], [1.72, -.124], [2.48, .106],
      [3.17, -.026], [3.81, .002], [5.59, 0], [6.43, .138], [7.24, -.069], [8, 0],
    ])
    const nod = keys(t, [[0, 0], [.61, .045], [1.25, -.034], [2.04, -.006],
      [2.82, .052], [4.1, .058], [5.85, .018], [6.82, -.046], [8, 0]])
    const p = {
      elbow: swipe, face: 'study',
      lids: Math.max(blink(t, 1.21), blink(t, 5.31, .096)),
      tilt: nod, lean: 18 * attention + 2.1 * breath, leanX: 9 * attention,
      near: sway, far: -.56 * sway + .019 * Math.sin(t * tau / 8),
      light: keys(t, [[0, 0], [.72, 0], [1, .67], [1.6, .15], [2.63, .07], [2.83, 1], [3.42, .46], [5.86, .3], [7, 0]]),
    }
    if (touch < 0 || touch >= reply) return p

    // 摸头时停在当前帧。视线先转过来，手随后离开平板，最后才放回原处。
    const look = ease(.035, .32, touch) * (1 - ease(1.91, 2.38, touch))
    const smile = ease(.65, .94, touch) * (1 - ease(1.45, 1.78, touch))
    const raise = ease(.04, .47, touch) * (1 - ease(1.83, 2.35, touch))
    const bounce = Math.sin((touch - .73) * tau / .45) * smile * (1 - ease(.8, 1.46, touch))
    p.face = touch > .115 && touch < 2.07 ? 'look' : 'study'
    p.lids = Math.max(p.lids * (1 - look), blink(touch, .033, .04), blink(touch, .705, .78), blink(touch, 1.98, .05))
    p.elbow = mix(swipe, -.36, raise) - .446 * smile
    p.tilt = mix(nod, -.054, look) - .042 * smile + .012 * bounce
    p.lean = mix(p.lean, 1.5, look) + 12 * smile + 6 * bounce
    p.leanX = mix(p.leanX, -6, look) - 8 * smile
    p.near = mix(p.near, .022, look) + .12 * smile - .072 * bounce
    p.far = mix(p.far, -.115, look) + .03 * bounce
    p.light *= 1 - look * .8
    return p
  }

  // 轮廓随各自的关节运动。袖口、持握手和前景屏幕最后覆盖，指尖可以落到屏幕后面。
  const outlines = {
    body: 'M0 0 H1122 V1402 H879 V1184 L795 1174 Q757 1150 691 1167 L666 1171 Q600 1144 551 1175 L510 1186 V1402 H0Z',
    eyes: 'M433 490 Q513 434 627 429 Q729 411 811 482 L839 573 L802 637 L740 655 Q623 647 539 650 L449 622Z',
    near: 'M550 1175 L556 1142 L655 1135 L677 1145 L665 1173 L685 1212 L688 1408 H483 L486 1197 L549 1183Z',
    far: 'M680 1145 L703 1131 L792 1136 L799 1168 L806 1182 L877 1191 V1410 H678 L681 1178 L686 1169Z',
    shirt: 'M415 910 Q431 917 441 897 Q450 876 474 866 L496 861 Q541 839 574 809 L602 792 L685 793 L686 841 L590 965 Q549 953 468 951 L448 970 Q420 950 415 910Z',
    // 抬手要露出肘后的小蝴蝶结。先让出原手肘的轮廓，再从相应的原画取袖口。
    behind: 'M406 862 H501 L508 945 L421 946 L406 921Z',
    lookCuff: 'M358 790 Q414 708 482 742 L504 803 L450 869 L432 885 L409 880 L372 886Z',
    smileCuff: 'M358 790 Q410 700 482 738 L502 800 L456 864 L433 878 L389 888Z',
    tablet: 'M582 966 L642 841 Q646 831 661 830 L849 805 Q878 803 872 826 L829 909 L827 953 L766 990 L738 967 L603 983 Q577 986 582 966Z',
    // 从肘弯到食指的外轮廓。手掌与食指来自原画同一图层。
    study: 'M421 888 Q431 894 440 891 Q450 875 477 867 C538 849 552 833 592 808 Q598 804 604 804 L637 800.5 Q641 800 649 804 L672.5 814 Q680 817 674 824 Q670 830 655 827 L636 821 L625 823 Q630 825 634 828 Q640 825 648 827 Q642 832 639 843 Q637 851 631 853 Q628 861 624 861 Q621 871 612.5 873 Q607 878 593 873.5 Q583 884 562 883 C531 914 491 945 453 946.5 Q422 949 421 888Z',
    look: 'M411 874 Q421 879 432 875 Q480 844 511 807 L538 757 Q541 752 549 749 L575 737 Q578 735 585 738 L608 750 Q615 753 613 759 Q609 768 592 759 L580 755 L570 759 Q588 758 590 770 Q598 769 597 776 L590 784 Q587 795 581 798 Q579 810 563 814 Q555 829 540 838 C516 889 481 938 441 941 Q410 941 411 874Z',
    smile: 'M427 864 Q436 856 455 855 Q493 805 509 752 Q502 722 502 705 Q503 696 515 682 L530 664 Q545 658 552 660 Q560 660 574 672 Q580 680 567 681 L553 676 L549 679 Q569 689 565 704 Q568 716 550 725 Q558 750 547 766 L532 857 Q525 900 493 926 Q482 935 465 924 Q430 901 427 864Z',
  }

  function actor(canvas, art) {
    const c = canvas.getContext('2d')
    const cuts = Object.fromEntries(Object.entries(outlines).map(([name, d]) => [name, new Path2D(d)]))
    const pivot = (x, y, angle, depth = 1) => {
      c.translate(x, y)
      c.rotate(angle)
      c.scale(1, depth)
      c.translate(-x, -y)
    }
    function paint(key, image = 'study') {
      c.save()
      c.clip(cuts[key])
      c.drawImage(art[image], 0, 0, 1122, 1402)
      c.restore()
    }
    function shin(name, x, y, angle) {
      c.save()
      pivot(x, y, angle, Math.cos(angle * 1.8))
      paint(name)
      c.restore()
    }
    function hand(p) {
      // 每张画的屈肘位置略有不同，绕各自肘弯转动，避免把上一张的肤色留在轮廓外。
      const mode = p.elbow > -.307 ? 'study' : p.elbow > -.6 ? 'look' : 'smile'
      const [x, y, angle] = { study: [454, 902, 0], look: [412, 875, -.36], smile: [428, 864, -.806] }[mode]
      c.save()
      if (mode !== 'study') {
        paint('behind', 'rest')
        paint(mode + 'Cuff', mode)
      }
      pivot(x, y, p.elbow - angle)
      paint(mode, mode)
      c.restore()
    }
    return function draw(p) {
      c.resetTransform()
      c.clearRect(0, 0, canvas.width, canvas.height)
      // 与当前挂件相同的 240 × 250 视窗。留出很小的上下安全边，鞋尖和呆毛始终在画内。
      const scale = canvas.height / 1444
      c.setTransform(scale, 0, 0, scale, canvas.width / 2 - 561 * scale, 20 * scale)
      // 以坐骨为轴，整片长发随肩部倾斜，避免在脸颊或发束中间切断线稿。
      pivot(626, 1090, p.tilt * .6 + p.leanX / 1100, 1 - p.lean / 1080)
      shin('far', 740, 1165, p.far - p.tilt * .4)
      shin('near', 609, 1165, p.near - p.tilt * .4)
      paint('body')
      paint('shirt', 'rest')
      if (p.lids > .73) paint('eyes', 'smile')
      else if (p.lids > .19) paint('eyes', 'rest')
      else if (p.face === 'look') paint('eyes', 'look')
      hand(p)
      paint('tablet')
      if (p.light > 0) {
        const glow = c.createRadialGradient(705, 818, 3, 705, 818, 188)
        glow.addColorStop(0, 'rgba(123,198,255,' + p.light * .24 + ')')
        glow.addColorStop(1, 'rgba(123,198,255,0)')
        c.save()
        c.globalCompositeOperation = 'source-atop'
        c.fillStyle = glow
        c.fillRect(510, 626, 390, 212)
        c.restore()
      }
    }
  }

  async function start() {
    const $ = id => document.getElementById(id)
    const still = document.querySelector('.still')
    const actorButton = document.querySelector('.actor')
    for (const [name, flag] of [['actual', 'data-small'], ['night', 'data-night']]) {
      $(name).onclick = () => {
        const on = document.documentElement.toggleAttribute(flag)
        $(name).setAttribute('aria-pressed', String(on))
        if (name === 'actual') $('note').textContent = on ? '人物区域 240 × 250 像素' : '本地样片 · 不连接 B 站'
      }
    }
    const art = { study: still }
    for (const name of ['rest', 'look', 'smile']) {
      art[name] = new Image()
      art[name].src = 'img/jiujiu-tablet-' + name + '.png'
    }
    await Promise.all(Object.values(art).map(img => img.decode()))
    const canvas = document.querySelector('canvas')
    const draw = actor(canvas, art)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let time = 0
    let touch = -1
    let playing = !reduced.matches
    let resume = false
    let frame = 0
    let previous = 0

    function display() {
      draw(poseAt(time, touch))
      $('time').value = time
      $('time').style.setProperty('--played', (100 * time / cycle) + '%')
      $('time').setAttribute('aria-valuetext', time.toFixed(1) + ' 秒')
      $('pet').disabled = touch >= 0
    }
    function playbackLabel() {
      document.body.toggleAttribute('data-paused', !playing)
      $('play').setAttribute('aria-label', playing ? '暂停' : '播放')
      $('play').title = playing ? '暂停' : '播放'
    }
    function advance(now) {
      const dt = Math.min(.08, Math.max(0, (now - previous) / 1000))
      previous = now
      if (touch >= 0) {
        touch += dt
        if (touch >= reply) {
          touch = -1
          playing = resume
          playbackLabel()
        }
      } else if (playing) time = (time + dt) % cycle
      display()
      frame = playing ? requestAnimationFrame(advance) : 0
    }
    function sync() {
      cancelAnimationFrame(frame)
      playbackLabel()
      display()
      previous = performance.now()
      if (!document.hidden && playing) frame = requestAnimationFrame(advance)
    }
    function react() {
      if (touch >= 0) return
      resume = playing
      playing = true
      touch = 0
      sync()
    }
    $('play').onclick = () => {
      playing = !playing
      sync()
    }
    $('again').onclick = () => {
      time = 0
      touch = -1
      playing = true
      sync()
    }
    $('time').oninput = e => {
      time = Number(e.target.value)
      touch = -1
      playing = false
      sync()
    }
    $('pet').onclick = actorButton.onclick = react
    document.addEventListener('visibilitychange', sync)
    reduced.addEventListener('change', () => {
      if (!reduced.matches) return
      playing = false
      touch = -1
      sync()
    })
    for (const id of ['play', 'again', 'time']) $(id).disabled = false
    sync()
    still.hidden = true
    actorButton.hidden = false
    // 小尺寸按实际屏幕分辨率绘制，避免把整张大画布缩到挂件大小时丢掉眼神光。
    new ResizeObserver(() => {
      const ratio = Math.max(1, window.devicePixelRatio)
      const height = Math.min(1500, Math.round(canvas.clientHeight * ratio))
      if (!height || height === canvas.height) return
      canvas.width = Math.round(height * .96)
      canvas.height = height
      canvas.getContext('2d').imageSmoothingQuality = 'high'
      display()
    }).observe(canvas)
  }
  start().catch(() => {
    document.getElementById('note').textContent = '动作未能载入，显示静态原画'
  })
})()
