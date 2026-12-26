"""Download the images the web editor shows, into web-editor/public (not committed).

- F3X interface images: 2036Revolution/roblox-asset-storage
- Roblox material textures: MaximumADHD/Roblox-Materials, shrunk to 512px WebP for phones

Usage: pip install pillow
       python tools/fetch_editor_assets.py
"""
import io, json, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'web-editor' / 'public'
ICONS = 'https://raw.githubusercontent.com/2036Revolution/roblox-asset-storage/main/decals/{}.png'
MATERIALS = 'https://raw.githubusercontent.com/MaximumADHD/Roblox-Materials/0e32da3e9362ab742a50902f1fd2b5c1c199ea4d/{}/{}/{}.png'
NAMES = ['Brick', 'Cobblestone', 'Concrete', 'CorrodedMetal', 'DiamondPlate', 'Fabric', 'Foil', 'Glass', 'Granite',
         'Grass', 'Ice', 'Marble', 'Metal', 'Pebble', 'Plastic', 'Sand', 'Slate', 'Wood', 'WoodPlanks']
# The Modern WoodPlanks color.png is damaged in the source repository, so use the older set for it.
FOLDER = {'WoodPlanks': 'PartsPre2022'}
SIZE = (512, 512)


def get(url, optional=False):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404 and optional: return None
            if attempt == 4: raise
        except OSError:
            if attempt == 4: raise
        time.sleep(2 ** attempt)


def icon(i):
    im = Image.open(io.BytesIO(get(ICONS.format(i)))).convert('RGBA')
    im.thumbnail((210, 210))
    im.save(OUT / 'f3x' / f'{i}.png')


def material(name):
    def load(part, mode):
        b = get(MATERIALS.format(FOLDER.get(name, 'Modern'), name, part), optional=True)
        return b and Image.open(io.BytesIO(b)).convert(mode).resize(SIZE, Image.LANCZOS)
    info = {}
    color, normal, mask = load('color', 'RGB'), load('normal', 'RGB'), load('tintmask', 'RGB')
    if color:
        color.save(OUT / 'materials' / f'{name}_color.webp', quality=82); info['color'] = 1
        if mask and name != 'Glass':
            # Pixels that keep their own color however the part is painted (mortar, dirt, rust).
            keep = color.copy(); keep.putalpha(mask.getchannel(0).point(lambda v: 255 - v))
            keep.save(OUT / 'materials' / f'{name}_keep.webp', quality=82); info['keep'] = 1
    if normal:
        normal.save(OUT / 'materials' / f'{name}_normal.webp', quality=86); info['normal'] = 1
    return name, info


if __name__ == '__main__':
    src = ''.join(p.read_text() for p in [*(ROOT / 'web-editor' / 'src').glob('*.js*')])
    ids = sorted({'142287521'} | set(re.findall(r'["\'](\d{8,10})["\']', src)))
    (OUT / 'f3x').mkdir(parents=True, exist_ok=True); (OUT / 'materials').mkdir(exist_ok=True)
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(icon, ids)); info = dict(pool.map(material, NAMES))
    (OUT / 'materials' / 'index.json').write_text(json.dumps(info))
    print(len(ids), 'interface images,', len(info), 'materials')
