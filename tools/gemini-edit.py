#!/usr/bin/env python3
"""
用 Gemini 图片模型（Nano Banana）在底图上“只加她、其余不动”，产出整间房的改图（房间 v2 合成图的原料）。

用法：
  python3 tools/gemini-edit.py --list                               # 列出可用的图片模型
  python3 tools/gemini-edit.py <prompt.txt> <out.png> [--ref her.png ...] [--base apps/widget/assets/room2/shell.png] [--model ...]

key 从 ~/.desk-fish/image-api.env 读（一行 GEMINI_API_KEY=...），也认环境变量 GEMINI_API_KEY。
产出的 out.png 会被缩放到底图尺寸；之后用 tools/cut-composite.py 裁。
"""
import argparse
import base64
import json
import os
import sys
import urllib.request

ENV_FILE = os.path.expanduser('~/.desk-fish/image-api.env')
API = 'https://generativelanguage.googleapis.com/v1beta'
DEFAULT_MODEL = 'gemini-3.1-flash-image'


def api_key():
    k = os.environ.get('GEMINI_API_KEY')
    if not k and os.path.exists(ENV_FILE):
        for line in open(ENV_FILE, encoding='utf-8'):
            line = line.strip()
            if line.startswith('GEMINI_API_KEY='):
                k = line.split('=', 1)[1].strip().strip('"').strip("'")
    if not k:
        sys.exit(f'没有 GEMINI_API_KEY：写一行到 {ENV_FILE}')
    return k


def call(path, key, body=None):
    req = urllib.request.Request(f'{API}/{path}', method='POST' if body else 'GET')
    req.add_header('x-goog-api-key', key)
    data = None
    if body is not None:
        req.add_header('Content-Type', 'application/json')
        data = json.dumps(body).encode()
    try:
        with urllib.request.urlopen(req, data, timeout=300) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f'HTTP {e.code}: {e.read().decode()[:800]}')


def list_models(key):
    out = call('models?pageSize=200', key)
    for m in out.get('models', []):
        name = m['name'].split('/', 1)[1]
        if 'image' in name.lower():
            print(name, '-', ','.join(m.get('supportedGenerationMethods', [])))


def inline(path):
    mime = 'image/png' if path.lower().endswith('.png') else 'image/jpeg'
    return {'inlineData': {'mimeType': mime, 'data': base64.b64encode(open(path, 'rb').read()).decode()}}


def edit(prompt, out, base, refs, model, key, aspect='3:2', size='2K'):
    parts = [inline(base)]
    for r in refs:
        parts.append(inline(r))
    parts.append({'text': prompt})
    body = {
        'contents': [{'role': 'user', 'parts': parts}],
        'generationConfig': {
            'responseModalities': ['IMAGE'],
            'imageConfig': {'aspectRatio': aspect, 'imageSize': size},
        },
    }
    res = call(f'models/{model}:generateContent', key, body)
    for cand in res.get('candidates', []):
        for p in cand.get('content', {}).get('parts', []):
            if 'inlineData' in p:
                raw = base64.b64decode(p['inlineData']['data'])
                open(out, 'wb').write(raw)
                from PIL import Image
                im = Image.open(out)
                print(f'{out}: {im.size} {p["inlineData"]["mimeType"]}')
                return
            if 'text' in p:
                print('模型说：', p['text'][:500])
    sys.exit(f'没拿到图片：{json.dumps(res, ensure_ascii=False)[:800]}')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('prompt', nargs='?', help='prompt 文本文件，或直接写文字')
    ap.add_argument('out', nargs='?')
    ap.add_argument('--base', default=os.path.join(os.path.dirname(__file__), '..', 'apps', 'widget', 'assets', 'room2', 'shell.png'))
    ap.add_argument('--ref', action='append', default=[], help='她的形象参考图，可多张')
    ap.add_argument('--model', default=DEFAULT_MODEL)
    ap.add_argument('--aspect', default='3:2')
    ap.add_argument('--size', default='2K')
    ap.add_argument('--list', action='store_true')
    args = ap.parse_args()
    key = api_key()
    if args.list:
        list_models(key); return
    if not args.prompt or not args.out:
        ap.error('要 <prompt> <out.png>')
    prompt = open(args.prompt, encoding='utf-8').read() if os.path.exists(args.prompt) else args.prompt
    edit(prompt, args.out, args.base, args.ref, args.model, key, args.aspect, args.size)


if __name__ == '__main__':
    main()
