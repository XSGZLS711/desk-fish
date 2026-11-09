"""给「首尾帧」片子准备上传素材：按两张停留画面里她的范围裁一块窗口，写首尾帧和提示词。
用法：python3 kfclip.py <from> <to> [--window x,y,w,h]
  from / to 用英文名：bed sleep phone desk rug window（from == to 就是原地循环）
停留画面和输出都在 tools/clips/work/keyframes/（不进 git）：读 key/<中文名>.png、key/<中文名>-mask.png，
输出 vid/<from>-to-<to>/：first.png、last.png（放大到短边 720）、prompt.txt（一行）、clip.json（窗口在舞台上的位置）
窗口：两张图里她的轮廓并起来 + 外扩，比例从 16:9 / 4:3 / 1:1 / 3:4 / 9:16 里挑面积最小的；
左上角留出即梦「AI生成」水印的位置（宽 15%、高 11%），不压到她。
"""
import json, os, sys
import numpy as np
from PIL import Image

NAMES = {'bed': '坐床沿', 'sleep': '睡觉', 'phone': '玩手机', 'desk': '书桌', 'rug': '地毯', 'window': '窗边', 'wake': '睡醒看手机'}
POSE = {
    'bed': '她坐在床沿上，面朝房间，双脚垂在床边，双手放在腿上，微笑',
    'sleep': '她抱着鲸鱼抱枕平躺在床上睡着了，闭着眼睛',
    'phone': '她趴在床上，双脚翘起来，双手举着手机看，开心地笑',
    'desk': '她坐在书桌前的椅子上，背对镜头，双手放在笔记本电脑的键盘上',
    'rug': '她侧坐在鲸鱼地毯中间，双手捧着一本蓝色的书低头看',
    'window': '她站在窗户正下方，背对镜头，双手背在身后，仰头看窗外的雨',
    'wake': '她躺在床上睁着眼睛，一只手搂着鲸鱼抱枕，另一只手举着手机看',
}
# A → B 的动作；没写的组合用通用句子
ACTION = {
    ('bed', 'rug'): '她从床沿上轻轻站起来，转身朝左下方的鲸鱼地毯走过去，走到地毯中间，屈膝侧坐下来，从围裙口袋里拿出一本蓝色封面的小书，双手捧着低头看。',
    ('rug', 'bed'): '她合上书，把书收进围裙口袋，撑着地毯站起来，转身朝右上方的床走过去，走到床边转过身，坐到床沿上，双脚垂在床边，双手放在腿上，微笑。',
    ('bed', 'desk'): '她从床沿上站起来，朝左边的书桌走过去，从床头柜前面经过，走到椅子的右侧（靠床头柜的那一边）停下，右手握住椅背把椅子往后（朝镜头方向）拉开一点，然后从椅子右侧侧身绕进椅子和书桌之间的空位，面朝书桌、背对镜头站好，再往下坐到椅子上，双手放到笔记本电脑的键盘上。',
    ('desk', 'bed'): '她从书桌前的椅子上站起来，把椅子推回原来的位置，转身朝右边的床走过去，从床头柜前面经过，走到床边转过身，坐到床沿上，双脚垂在床边，双手放在腿上，微笑。',
    ('bed', 'window'): '她从床沿上站起来，朝左上方的窗户走过去，走到书桌和床头柜之间、窗户正下方，背对镜头站好，双手背到身后，仰头看窗外的雨。',
    ('window', 'bed'): '她转过身，从窗户下面朝右下方的床走过去，走到床边转过身，坐到床沿上，双脚垂在床边，双手放在腿上，微笑。',
    ('bed', 'sleep'): '她在床沿上伸个懒腰，转身抱起床头的鲸鱼抱枕，挪到床上平躺下来，头枕在左边的枕头上，把鲸鱼抱枕抱在怀里，闭上眼睛睡着了。',
    # 2026-11-10：用户要求她手里的手机就是床头柜上那部（原来是从围裙口袋掏，床头柜上的手机一直还在）
    ('bed', 'phone'): '她坐在床沿上，先侧过身伸手把左边床头柜白色充电座上的手机拿起来，然后转身爬到床上，趴下来，双脚翘起来，双手举着这部手机看，开心地笑。充电座和盆栽留在床头柜上不动。全程她只有两只手，不要多出第三只手。',
    ('phone', 'bed'): '她趴着看完手机，撑起身子转过来坐到床沿上，侧过身把手机放回左边床头柜的白色充电座上，再坐正面朝房间，双脚垂在床边，双手放在腿上，微笑。全程她只有两只手，不要多出第三只手。',
    # 2026-11-09：睡着时来消息，拿床头柜上的手机看（wake ↔ sleep 用倒放），要用电脑就放回手机、坐到床沿（再接床沿 → 书桌）
    ('sleep', 'wake'): '她被手机消息叫醒：睁开眼睛、眨眨眼，抱着鲸鱼抱枕的那只手不动，另一只手伸向左边床头柜，把白色充电座上的手机拿起来，举到脸前面看，屏幕亮着。身体和腿基本不动，还躺在原来的位置。充电座和盆栽留在床头柜上不动。全程她只有两只手：一只手搂着鲸鱼抱枕，另一只手拿手机，不要多出第三只手。',
    ('wake', 'bed'): '她看完手机，侧过身把手机放回左边床头柜的白色充电座上，然后抱着鲸鱼抱枕坐起来，把鲸鱼抱枕放回床头原来的位置，挪到床的左侧边缘、靠近床尾的地方坐好，面朝房间，双脚垂在床边，双手放在腿上，微笑。全程她只有两只手，不要多出第三只手。',
}
LOOP = {
    'bed': '她坐在床沿上轻轻晃着双脚，左右看看，眨眨眼，呼吸起伏',
    'sleep': '她抱着鲸鱼抱枕安静地睡觉，呼吸起伏，偶尔动一下脸颊蹭蹭抱枕',
    'phone': '她趴着看手机，双脚交替轻轻晃动，手指在屏幕上滑一下，开心地笑',
    'desk': '她坐在椅子上打字，双手在键盘上轻轻敲，头微微歪一下',
    'rug': '她捧着书看，轻轻翻一页，头微微点一下，呼吸起伏',
    'window': '她背着手站着看窗外的雨，身体轻轻左右晃一下，头微微歪一下',
    'wake': '她躺着看手机，拿手机那只手的大拇指在屏幕上点点、打字，眨眨眼，微微一笑，头轻轻歪一下；抱着鲸鱼抱枕的手和身体、腿都不动；全程只有两只手（一只拿手机、一只搂着鲸鱼抱枕），不要多出第三只手',
}
# 不许动的东西、谁在动：默认一份，个别组合覆盖（比如要抱起鲸鱼抱枕、拉开椅子，就把它从“不动”里拿掉）
STILL = '墙、窗、家具、地毯、床、枕头、鲸鱼抱枕、星星抱枕、被子、灯光和颜色'
STILL_FOR = {
    ('bed', 'sleep'): ('墙、窗、家具、地毯、床、枕头、星星抱枕、被子、灯光和颜色', '只有她和她抱起来的鲸鱼抱枕在动'),
    ('bed', 'phone'): ('墙、窗、家具、地毯、床、枕头、鲸鱼抱枕、星星抱枕、被子、床头柜上的盆栽和白色充电座、灯光和颜色', '只有她和她从充电座上拿起来的手机在动'),
    ('phone', 'bed'): ('墙、窗、家具、地毯、床、枕头、鲸鱼抱枕、星星抱枕、被子、床头柜上的盆栽和白色充电座、灯光和颜色', '只有她和她放回充电座的手机在动'),
    ('bed', 'desk'): ('墙、窗、家具、地毯、床、枕头、鲸鱼抱枕、星星抱枕、被子、书桌、灯光和颜色', '只有她和她拉开的那把椅子在动'),
    ('desk', 'bed'): (STILL, '只有她和她推回去的那把椅子在动'),
    ('sleep', 'sleep'): ('墙、窗、家具、地毯、床、枕头、星星抱枕、被子、灯光和颜色', '只有她在动'),
    ('desk', 'desk'): ('墙、窗、家具、椅子、书桌、台灯、笔记本电脑、灯光和颜色', '只有她在动'),
    ('window', 'window'): ('墙、窗、窗帘、窗外的夜景、书桌、床头柜、家具、灯光和颜色', '只有她在动'),
    ('sleep', 'wake'): ('墙、窗、家具、地毯、床、枕头、鲸鱼抱枕、星星抱枕、被子、床头柜上的盆栽和白色充电座、灯光和颜色', '只有她和她从充电座上拿起来的手机在动'),
    ('wake', 'wake'): ('墙、窗、家具、地毯、床、枕头、鲸鱼抱枕、星星抱枕、被子、床头柜、灯光和颜色', '只有她和她手里的手机在动'),
    ('wake', 'bed'): ('墙、窗、家具、地毯、床、枕头、星星抱枕、被子、床头柜上的盆栽和白色充电座、灯光和颜色', '只有她、她放回充电座的手机和她放回床头的鲸鱼抱枕在动'),
}
WALKS = {('bed', 'rug'), ('rug', 'bed'), ('bed', 'desk'), ('desk', 'bed'), ('bed', 'window'), ('window', 'bed')}


def rules(a, b):
    still, mover = STILL_FOR.get((a, b), (STILL, '只有她在动'))
    out = (
        '【首尾帧】第一帧就是上传的首帧图，最后一帧就是上传的尾帧图，和图一模一样；开头停住约 0.3 秒，结尾定格约 1 秒完全不动。'
        f'【机位锁死】固定机位、固定俯视角度：不推、不拉、不摇、不移、不变焦、不晃动。{still}全程和图里一模一样，不新增、不挪动、不去掉任何东西；{mover}。'
        '【只有她在动】Q版大头的鲸鱼娘女仆：深蓝色长卷发、发梢渐变成浅蓝、头顶一根翘起的呆毛、头两侧一对深蓝色鲸鱼鳍、白色荷叶边女仆头饰、深蓝色女仆裙配白色荷叶边围裙（围裙上有一条小鲸鱼）、白色长袜、黑色圆头鞋。全程同一个人：同样的脸、发型、衣服、画风，不变脸、不换衣服、不多手多脚。'
    )
    if (a, b) in WALKS:
        out += '【透视】走动时按房间透视近大远小，大小变化平滑；脚始终踩在地板上，不穿过家具，不飘。'
    if 'desk' in (a, b) and a != b:
        out += '【不穿模】她的身体任何部分都不能穿过椅子、椅背和书桌，只能绕着走。'
    return out + '【不要特效】不要文字、字幕、水印、Logo、光晕、粒子、闪光，不要自己加雨丝或灯光变化。'


RATIOS = [(16, 9), (4, 3), (1, 1), (3, 4), (9, 16)]
W, H = 1536, 1024
HERE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'work', 'keyframes')


def bbox(name):
    m = np.asarray(Image.open(os.path.join(HERE, 'key', f'{NAMES[name]}-mask.png')).convert('L')) > 128
    ys, xs = np.nonzero(m)
    return xs.min(), ys.min(), xs.max(), ys.max(), m


def pick_window(a, b, margin=50):
    ax0, ay0, ax1, ay1, am = bbox(a)
    bx0, by0, bx1, by1, bm = bbox(b)
    x0, y0 = min(ax0, bx0) - margin, min(ay0, by0) - margin
    x1, y1 = max(ax1, bx1) + margin, max(ay1, by1) + margin
    mask = am | bm
    best = None
    for rw, rh in RATIOS:
        w = max(x1 - x0, (y1 - y0) * rw / rh)
        h = w * rh / rw
        for grow in range(0, 400, 8):  # 左上角压到她就往左上再扩一点
            ww, hh = w + grow * rw / max(rw, rh), h + grow * rh / max(rw, rh)
            if ww > W or hh > H:
                break
            cx0 = min(max(0, x1 - ww), W - ww)
            cy0 = min(max(0, y1 - hh), H - hh)
            cx0, cy0 = min(cx0, x0), min(cy0, y0)
            cx0, cy0 = max(0, cx0), max(0, cy0)
            if cx0 + ww < x1 or cy0 + hh < y1:
                continue
            wm = mask[int(cy0):int(cy0 + hh * 0.11), int(cx0):int(cx0 + ww * 0.15)]
            if not wm.any():
                cand = (ww * hh, int(round(cx0)), int(round(cy0)), int(round(ww)), int(round(hh)), f'{rw}:{rh}')
                if best is None or cand[0] < best[0]:
                    best = cand
                break
    if best is None:
        raise SystemExit('找不到合适的窗口')
    return best[1:]


def main():
    a, b = sys.argv[1], sys.argv[2]
    win = None
    if '--window' in sys.argv:
        x, y, w, h = [int(v) for v in sys.argv[sys.argv.index('--window') + 1].split(',')]
        g = np.gcd(w, h)
        win = (x, y, w, h, f'{w // g}:{h // g}')
    x, y, w, h, ratio = win or pick_window(a, b)
    out = os.path.join(HERE, 'vid', f'{a}-to-{b}')
    os.makedirs(out, exist_ok=True)
    s = 720 / min(w, h) if min(w, h) < 720 else 1
    for src, dst in ((a, 'first.png'), (b, 'last.png')):
        im = Image.open(os.path.join(HERE, 'key', f'{NAMES[src]}.png')).convert('RGB').crop((x, y, x + w, y + h))
        if s != 1:
            im = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
        im.save(os.path.join(out, dst))
    if a == b:
        act = f'原地循环：{LOOP[a]}。全程不离开原来的位置，动作很小很自然，最后回到和第一帧一模一样的姿势。'
    else:
        act = ACTION.get((a, b), f'她从「{POSE[a]}」自然地起身走过去，最后变成「{POSE[b]}」。')
    prompt = rules(a, b) + f'【画幅】画面是从房间里裁出来的一块（{ratio}）：原样保持取景，不要往外扩。动作：{act}最后定格成尾帧的样子。动作连贯、速度自然，不要慢动作、不要跳切。'
    open(os.path.join(out, 'prompt.txt'), 'w').write(prompt)
    json.dump({'from': a, 'to': b, 'window': [x, y, w, h], 'ratio': ratio, 'upload_scale': s}, open(os.path.join(out, 'clip.json'), 'w'), ensure_ascii=False)
    print(f'{a}->{b} 窗口 {x},{y} {w}x{h}（{ratio}）上传 {round(w * s)}x{round(h * s)}  提示词 {len(prompt)} 字')


main()
