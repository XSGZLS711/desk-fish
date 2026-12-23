"""读写 GLB 里的数据块，只用标准库和 numpy。"""
import json
import struct

import numpy as np

TYPES = {5120: 'i1', 5121: 'u1', 5122: '<i2', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
CODES = {'|i1': 5120, '|u1': 5121, '<i2': 5122, '<u2': 5123, '<u4': 5125, '<f4': 5126}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read(path):
    """返回 (JSON 部分, 二进制部分)。"""
    with open(path, 'rb') as file:
        data = file.read()
    end = 20 + struct.unpack('<I', data[12:16])[0]
    size = struct.unpack('<I', data[end:end + 4])[0]
    return json.loads(data[20:end]), bytearray(data[end + 8:end + 8 + size])


def write(path, doc, binary):
    align(binary)
    doc['buffers'] = [{'byteLength': len(binary)}]
    text = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(path, 'wb') as file:
        file.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(text) + 8 + len(binary)))
        file.write(struct.pack('<I4s', len(text), b'JSON') + text)
        file.write(struct.pack('<I4s', len(binary), b'BIN\0') + binary)


def align(binary):
    binary.extend(b'\0' * (-len(binary) % 4))


def array(doc, binary, index):
    """读出一个访问器，按行排好。"""
    accessor = doc['accessors'][index]
    view = doc['bufferViews'][accessor['bufferView']]
    start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
    kind, width, count = np.dtype(TYPES[accessor['componentType']]), SIZES[accessor['type']], accessor['count']
    row = kind.itemsize * width
    stride = view.get('byteStride') or row
    data = np.frombuffer(bytes(binary[start:start + stride * (count - 1) + row]), np.uint8)
    data = np.lib.stride_tricks.as_strided(data, (count, row), (stride, 1)).copy().view(kind)
    if accessor.get('normalized'):
        data = data.astype(np.float32) / np.iinfo(kind).max
    return data if width > 1 else data.ravel()


def append(doc, binary, values, kind, target=None, bounds=False, normalized=False):
    """把数组接在缓冲末尾，返回新访问器的编号。normalized 的整数读出来是 0 到 1 或 -1 到 1。"""
    align(binary)
    values = np.ascontiguousarray(values)
    view = {'buffer': 0, 'byteOffset': len(binary), 'byteLength': values.nbytes}
    if target:
        view['target'] = target
    binary.extend(values.tobytes())
    doc['bufferViews'].append(view)
    accessor = {'bufferView': len(doc['bufferViews']) - 1, 'componentType': CODES[values.dtype.str],
                'count': values.size if kind == 'SCALAR' else len(values), 'type': kind}
    if bounds:
        accessor['min'] = [float(x) for x in values.min(0)]
        accessor['max'] = [float(x) for x in values.max(0)]
    if normalized:
        accessor['normalized'] = True
    doc['accessors'].append(accessor)
    return len(doc['accessors']) - 1


def compact(doc, binary, gone):
    """去掉 gone 里的节点，连同再也用不到的网格、动作通道和数据，重新排列缓冲。"""
    nodes = doc['nodes']
    order = {old: new for new, old in enumerate(i for i in range(len(nodes)) if i not in gone)}
    for node in nodes:
        if 'children' in node:
            node['children'] = [order[child] for child in node['children'] if child in order]
            if not node['children']:
                del node['children']
    for scene in doc['scenes']:
        scene['nodes'] = [order[i] for i in scene['nodes'] if i in order]
    for skin in doc['skins']:
        skin['joints'] = [order[i] for i in skin['joints']]
        if 'skeleton' in skin:
            skin['skeleton'] = order[skin['skeleton']]
    for animation in doc['animations']:
        channels = [c for c in animation['channels'] if c['target']['node'] in order]
        for channel in channels:
            channel['target']['node'] = order[channel['target']['node']]
        used, renumber = numbering(c['sampler'] for c in channels)
        for channel in channels:
            channel['sampler'] = renumber[channel['sampler']]
        animation['channels'] = channels
        animation['samplers'] = [animation['samplers'][i] for i in used]
    doc['nodes'] = [nodes[i] for i in order]
    used, renumber = numbering(node['mesh'] for node in doc['nodes'] if 'mesh' in node)
    doc['meshes'] = [doc['meshes'][i] for i in used]
    for node in doc['nodes']:
        if 'mesh' in node:
            node['mesh'] = renumber[node['mesh']]
    seen = []
    accessors(doc, lambda i: seen.append(i) or i)
    used, renumber = numbering(seen)
    accessors(doc, renumber.get)
    doc['accessors'] = [doc['accessors'][i] for i in used]
    holders = [a for a in doc['accessors'] if 'bufferView' in a]
    holders += [a['sparse'][part] for a in doc['accessors'] if 'sparse' in a for part in ('indices', 'values')]
    holders += [image for image in doc.get('images', []) if 'bufferView' in image]
    used, renumber = numbering(holder['bufferView'] for holder in holders)
    packed, views = bytearray(), []
    for i in used:
        view = dict(doc['bufferViews'][i])
        start = view.get('byteOffset', 0)
        align(packed)
        view['byteOffset'] = len(packed)
        packed += binary[start:start + view['byteLength']]
        views.append(view)
    for holder in holders:
        holder['bufferView'] = renumber[holder['bufferView']]
    doc['bufferViews'] = views
    binary[:] = packed


def numbering(used):
    """用到的编号，和它们重新排过以后的新编号。"""
    used = sorted(set(used))
    return used, {old: new for new, old in enumerate(used)}


def accessors(doc, change):
    """把每一处访问器编号换成 change(编号)。"""
    for mesh in doc['meshes']:
        for part in mesh['primitives']:
            for attributes in (part['attributes'], *part.get('targets', [])):
                for key in attributes:
                    attributes[key] = change(attributes[key])
            if 'indices' in part:
                part['indices'] = change(part['indices'])
    for skin in doc['skins']:
        skin['inverseBindMatrices'] = change(skin['inverseBindMatrices'])
    for animation in doc['animations']:
        for sampler in animation['samplers']:
            sampler['input'] = change(sampler['input'])
            sampler['output'] = change(sampler['output'])
