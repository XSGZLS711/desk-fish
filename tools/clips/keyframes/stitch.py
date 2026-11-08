"""把浏览器里分两块截下来的 768x1024 左右两半拼回 1536x1024。
用法：python3 stitch.py <左.png> <右.png> <输出.png>"""
import sys
from PIL import Image
l, r, out = sys.argv[1:4]
L = Image.open(l).convert('RGB'); R = Image.open(r).convert('RGB')
assert L.size == (768, 1024) and R.size == (768, 1024), (L.size, R.size)
im = Image.new('RGB', (1536, 1024)); im.paste(L, (0, 0)); im.paste(R, (768, 0)); im.save(out)
print(out, im.size)
