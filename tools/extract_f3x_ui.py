"""Read the UI templates (Tool > Interfaces) and tool manuals out of "F3X Tool.rbxm" as JSON.

Usage: pip install lz4 zstandard
       python tools/extract_f3x_ui.py "F3X Tool.rbxm" web-editor/src/f3x-ui.json
"""
import json, re, struct, sys
import lz4.block, zstandard


class R:
    def __init__(s, b): s.b = b; s.p = 0
    def raw(s, n): v = s.b[s.p:s.p + n]; s.p += n; return v
    def u8(s): return s.raw(1)[0]
    def u32(s): return struct.unpack('<I', s.raw(4))[0]
    def st(s): return s.raw(s.u32())
    def words(s, n, w=4):
        d = s.raw(n * w)
        return [int.from_bytes(bytes(d[i + k * n] for k in range(w)), 'big') for i in range(n)]
    def ints(s, n): return [(v >> 1) ^ -(v & 1) for v in s.words(n)]
    def floats(s, n):
        return [struct.unpack('>f', struct.pack('>I', (v >> 1) | ((v & 1) << 31)))[0] for v in s.words(n)]
    def refs(s, n):
        out = []; a = 0
        for v in s.ints(n): a += v; out.append(a)
        return out


def values(r, t, n):
    if t == 0x01: return [r.st() for _ in range(n)]
    if t == 0x02: return [bool(r.u8()) for _ in range(n)]
    if t == 0x03: return r.ints(n)
    if t == 0x04: return r.floats(n)
    if t == 0x05: return list(struct.unpack('<%dd' % n, r.raw(8 * n)))
    if t == 0x06: return [list(x) for x in zip(r.floats(n), r.ints(n))]
    if t == 0x07:
        sx, sy, ox, oy = r.floats(n), r.floats(n), r.ints(n), r.ints(n)
        return [list(x) for x in zip(sx, ox, sy, oy)]
    if t == 0x0C: return [list(x) for x in zip(r.floats(n), r.floats(n), r.floats(n))]
    if t == 0x0D: return [list(x) for x in zip(r.floats(n), r.floats(n))]
    if t == 0x12: return r.words(n)
    if t == 0x1A: return [[c / 255 for c in x] for x in zip(r.raw(n), r.raw(n), r.raw(n))]
    if t == 0x20:
        out = []
        for _ in range(n):
            fam = r.st().decode(); weight = struct.unpack('<H', r.raw(2))[0]; r.u8(); r.st()
            out.append({'family': fam, 'weight': weight})
        return out
    if t == 0x18: return [list(x) for x in zip(r.floats(n), r.floats(n), r.floats(n), r.floats(n))]
    if t == 0x22:  # Content: source type per instance, then the list of URIs
        kinds = r.ints(n); uris = [r.st().decode() for _ in range(r.u32())]
        return [uris.pop(0) if k == 1 else '' for k in kinds]
    return None


def parse(path):
    b = open(path, 'rb').read()
    assert b[:8] == b'<roblox!'
    p = 32; types = {}; inst = {}; parent = {}
    while p < len(b):
        name = b[p:p + 4]; comp, raw, _ = struct.unpack('<III', b[p + 4:p + 16]); p += 16
        d = b[p:p + (comp or raw)]; p += comp or raw
        if comp:
            if d[:4] == b'\x28\xb5\x2f\xfd': d = zstandard.decompress(d, max_output_size=raw)
            else: d = lz4.block.decompress(d, uncompressed_size=raw)
        r = R(d)
        if name == b'INST':
            i = r.u32(); cls = r.st().decode(); r.u8(); n = r.u32(); ids = r.refs(n)
            types[i] = (cls, ids)
            for x in ids: inst[x] = {'class': cls, 'props': {}}
        elif name == b'PROP':
            i = r.u32(); pn = r.st().decode(); t = r.u8(); ids = types[i][1]
            vals = values(r, t, len(ids))
            if vals:
                for x, v in zip(ids, vals): inst[x]['props'][pn] = v
        elif name == b'PRNT':
            r.u8(); n = r.u32(); c = r.refs(n); q = r.refs(n)
            parent = dict(zip(c, q))
        elif name == b'END\0': break
    kids = {}
    for c in parent: kids.setdefault(parent[c], []).append(c)
    return inst, kids


KEEP = ['Position', 'Size', 'AnchorPoint', 'BackgroundColor3', 'BackgroundTransparency', 'BorderSizePixel',
        'BorderColor3', 'Visible', 'ZIndex', 'LayoutOrder', 'ClipsDescendants', 'SizeConstraint', 'Rotation',
        'Text', 'TextColor3', 'TextSize', 'TextXAlignment', 'TextYAlignment', 'TextTransparency', 'TextWrapped',
        'TextScaled', 'TextStrokeTransparency', 'TextStrokeColor3', 'Font', 'PlaceholderText',
        'Image', 'ImageColor3', 'ImageTransparency', 'ImageRectOffset', 'ImageRectSize', 'ScaleType',
        'SliceCenter', 'FillDirection', 'Padding', 'SortOrder', 'HorizontalAlignment', 'VerticalAlignment',
        'CornerRadius', 'AspectRatio', 'DominantAxis', 'AspectType']

# Values that match what the web renderer already assumes.
SKIP = {'Rotation': 0, 'SizeConstraint': 0, 'ZIndex': 1, 'LayoutOrder': 0, 'AnchorPoint': [0, 0],
        'ImageRectOffset': [0, 0], 'ImageRectSize': [0, 0], 'ImageColor3': [1, 1, 1], 'ImageTransparency': 0,
        'TextTransparency': 0, 'BorderSizePixel': 0, 'ScaleType': 0, 'SliceCenter': [0, 0, 0, 0]}


def clean(v):
    if isinstance(v, bytes): return v.decode('utf8', 'replace')
    if isinstance(v, float): return round(v, 4)
    if isinstance(v, list): return [clean(x) for x in v]
    return v


def tree(i, inst, kids):
    n = inst[i]; pr = n['props']
    out = {'class': n['class'], 'name': pr['Name'].decode()}
    pr = dict(pr)
    if pr.get('ImageContent'):
        pr['Image'] = re.search(r'\d+$', pr['ImageContent']).group()
    if 'FontFace' in pr:
        pr['Font'] = [pr['FontFace']['family'].split('/')[-1].split('.')[0], pr['FontFace']['weight']]
    props = {k: clean(pr[k]) for k in KEEP if k in pr}
    out['props'] = {k: v for k, v in props.items() if v not in ('', False) and SKIP.get(k, ()) != v}
    c = [tree(k, inst, kids) for k in kids.get(i, [])]
    if c: out['children'] = c
    return out


if __name__ == '__main__':
    inst, kids = parse(sys.argv[1])
    root = next(i for i, n in inst.items() if n['class'] == 'Folder' and n['props']['Name'] == b'Interfaces')
    data = {t['name']: t for t in (tree(k, inst, kids) for k in kids[root])}
    manuals = {}
    for n in inst.values():
        src = n['props'].get('Source', b'')
        m = re.search(rb'(\w+)\.(?:ManualText) = \[\[(.*?)\]\]', src, re.S) or \
            re.search(rb'(MANUAL)_CONTENT = \[\[(.*?)\]\]', src, re.S)
        if m: manuals[m[1].decode()] = m[2].decode()
    data = {'interfaces': data, 'manuals': manuals}
    json.dump(data, open(sys.argv[2], 'w'), separators=(',', ':'), ensure_ascii=False)
    print(len(data['interfaces']), 'templates,', len(manuals), 'manuals')
