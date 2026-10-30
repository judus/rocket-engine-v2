"""Extract only the authored cockpit hierarchy from a pinned walking delivery.
No fitting/relocation or mesh edits; prune unreferenced data before browser loading.
Usage: python3 scripts/ship-walking/cockpit.py v86
"""
import copy
import hashlib
import json
from pathlib import Path
import struct
import sys

ROOT = Path(__file__).resolve().parents[2]
version = sys.argv[1]
assert version in {'v86', 'v94', 'v95', 'v97'}
source_dir = ROOT / f'examples/walking/assets/ship-{version}'
receipt = json.loads((source_dir / 'receipt.json').read_text())
source = (source_dir / 'ship-walking.glb').read_bytes()
assert hashlib.sha256(source).hexdigest() == receipt['walkingSha256']
length = struct.unpack_from('<I', source, 12)[0]
doc = json.loads(source[20:20 + length])
binary = source[28 + length:]
indices = [i for i, n in enumerate(doc['nodes']) if n.get('name') == 'CockpitRoot']
assert len(indices) == 1
keep = set()
def collect(index):
    assert index not in keep
    keep.add(index)
    for child in doc['nodes'][index].get('children', []): collect(child)
collect(indices[0])
# Root carries the baked ship-world placement. No missing nonidentity ancestor.
parents = [n for n in doc['nodes'] if indices[0] in n.get('children', [])]
assert len(parents) == 1
assert not any(k in parents[0] for k in ['matrix', 'translation', 'rotation', 'scale'])
result = copy.deepcopy(doc)
def subset(key, selected):
    ordered = sorted(selected)
    result[key] = [copy.deepcopy(doc[key][i]) for i in ordered]
    return {old: new for new, old in enumerate(ordered)}
nodes = subset('nodes', keep)
meshes = subset('meshes', {doc['nodes'][i]['mesh'] for i in keep if 'mesh' in doc['nodes'][i]})
for n in result['nodes']:
    if 'children' in n: n['children'] = [nodes[i] for i in n['children']]
    if 'mesh' in n: n['mesh'] = meshes[n['mesh']]
result['scenes'] = [{'name':f'FARWAKE {version} cockpit cell', 'nodes':[nodes[indices[0]]]}]
result['scene'] = 0
primitives = [p for m in result['meshes'] for p in m['primitives']]
materials = subset('materials', {p['material'] for p in primitives})
accessors = subset('accessors', {a for p in primitives for a in [p['indices'], *p['attributes'].values()]})
for p in primitives:
    p['material'] = materials[p['material']]
    p['indices'] = accessors[p['indices']]
    p['attributes'] = {k:accessors[v] for k,v in p['attributes'].items()}
def texture_refs(value):
    refs=[]
    for k,v in value.items():
        if k.endswith('Texture') and isinstance(v,dict): refs.append(v)
        elif isinstance(v,dict): refs.extend(texture_refs(v))
    return refs
refs=[r for m in result['materials'] for r in texture_refs(m)]
textures=subset('textures', {r['index'] for r in refs})
for r in refs:r['index']=textures[r['index']]
images=subset('images', {t['source'] for t in result['textures']})
for t in result['textures']:t['source']=images[t['source']]
views=subset('bufferViews', {a['bufferView'] for a in result['accessors']} | {im['bufferView'] for im in result['images']})
for a in result['accessors']:
    assert 'sparse' not in a
    a['bufferView']=views[a['bufferView']]
for im in result['images']:im['bufferView']=views[im['bufferView']]
chunks=bytearray()
for v in result['bufferViews']:
    payload=binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
    chunks.extend(b'\0'*(-len(chunks)%4));v['byteOffset']=len(chunks);v['buffer']=0;chunks.extend(payload)
chunks.extend(b'\0'*(-len(chunks)%4));result['buffers']=[{'byteLength':len(chunks)}]
encoded=json.dumps(result,separators=(',',':')).encode();encoded+=b' '*(-len(encoded)%4)
output=struct.pack('<III',0x46546c67,2,28+len(encoded)+len(chunks))+struct.pack('<II',len(encoded),0x4e4f534a)+encoded+struct.pack('<II',len(chunks),0x004e4942)+chunks
folder=ROOT/f'games/farwake/assets/ship-{version}';folder.mkdir(exist_ok=True)
(folder/'cockpit.glb').write_bytes(output)
info={'version':version,'sourceSha256':receipt['sourceSha256'],'walkingSha256':receipt['walkingSha256'],'cockpitSha256':hashlib.sha256(output).hexdigest(),'bytes':len(output),'meshOwners':sum('mesh' in n for n in result['nodes']),'images':len(result['images']),'scope':'Authored CockpitRoot hierarchy only; original ship-world transform retained'}
(folder/'receipt.json').write_text(json.dumps(info,indent=2)+'\n');print(json.dumps(info,indent=2))
