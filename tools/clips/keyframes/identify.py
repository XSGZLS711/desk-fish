# 认片：把下载下来的即梦 mp4 按首帧 / 尾帧和 vid/<pair>/first.png、last.png 比对，认出是哪一段。
# 用法：python3 identify.py <mp4 或目录>... [--pairs a,b,c] → 打印 JSON {文件: {pair, score, dur, size}}
import sys, os, json, subprocess, glob
import numpy as np
from PIL import Image
HERE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "work", "keyframes")
VID = os.path.join(HERE, 'vid')
FF = os.environ.get('FFMPEG') or 'ffmpeg'
FP = os.environ.get('FFPROBE') or (FF[:-6] + 'ffprobe' if FF.endswith('ffmpeg') else 'ffprobe')

def frame(mp4, at, out):
    subprocess.run([FF, '-y', '-loglevel', 'error', '-ss', str(at), '-i', mp4, '-frames:v', '1', out], check=True)
    return Image.open(out).convert('RGB')

def dur(mp4):
    r = subprocess.run([FP, '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4], capture_output=True, text=True)
    return float(r.stdout.strip() or 0)

def small(im, size=(96, 64)):
    return np.asarray(im.resize(size, Image.LANCZOS)).astype(np.float32) / 255

def diff(a, b):
    # 比例不同就不比（先按比例粗筛）
    ra, rb = a.width / a.height, b.width / b.height
    if abs(ra - rb) > 0.08: return 9
    return float(np.abs(small(a) - small(b)).mean())

def main():
    argv = sys.argv[1:]
    pairs = None
    if '--pairs' in argv:
        i = argv.index('--pairs'); pairs = argv[i + 1].split(','); argv = argv[:i] + argv[i + 2:]
    args = [a for a in argv if not a.startswith('--')]
    files = []
    for a in args:
        files += sorted(glob.glob(os.path.join(a, '*.mp4'))) if os.path.isdir(a) else [a]
    cands = pairs or [d for d in os.listdir(VID) if os.path.isfile(os.path.join(VID, d, 'first.png')) and os.path.isfile(os.path.join(VID, d, 'last.png'))]
    refs = {p: (Image.open(os.path.join(VID, p, 'first.png')).convert('RGB'), Image.open(os.path.join(VID, p, 'last.png')).convert('RGB')) for p in cands}
    out = {}
    tmp = os.path.join(HERE, 'inbox', '_frame.png')
    for f in files:
        d = dur(f)
        f0 = frame(f, 0.05, tmp)
        f1 = frame(f, max(0, d - 0.15), tmp)
        best = None
        for p, (a, b) in refs.items():
            s = diff(f0, a) + diff(f1, b)
            if best is None or s < best[1]: best = (p, s)
        out[os.path.basename(f)] = {'pair': best[0], 'score': round(best[1], 4), 'dur': round(d, 2), 'size': f'{f0.width}x{f0.height}', 'bytes': os.path.getsize(f)}
    print(json.dumps(out, ensure_ascii=False, indent=1))

if __name__ == '__main__':
    main()
