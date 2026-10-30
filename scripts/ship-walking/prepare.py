"""Prepare the pinned ship delivery without changing geometry, UVs or light values.
Run with Python + Pillow: python3 scripts/ship-walking/prepare.py v86 SOURCE.glb
Classification is a reviewed, exhaustive manifest, never a runtime name heuristic.
"""
import hashlib
import io
import json
from pathlib import Path
import struct
import sys
from PIL import Image
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
version = sys.argv[1]
assert version in {'v85', 'v86', 'v94', 'v95', 'v97'}, 'Unsupported delivery'
DEST = ROOT / f'examples/walking/assets/ship-{version}'
manifest = json.loads((DEST / 'classification.json').read_text())
source = Path(sys.argv[2]).read_bytes()
assert hashlib.sha256(source).hexdigest() == manifest['sourceSha256'], 'Unexpected source hash'
size = struct.unpack_from('<I', source, 12)[0]
doc = json.loads(source[20:20 + size])
binary = source[28 + size:]
# Reject broken authored UV contracts before writing any runtime derivative.
def texture_refs(value):
    for key, child in value.items():
        if key.endswith('Texture') and isinstance(child, dict):
            yield child
        elif isinstance(child, dict):
            yield from texture_refs(child)
for mesh in doc['meshes']:
    for primitive in mesh['primitives']:
        material = doc['materials'][primitive['material']]
        for ref in texture_refs(material):
            uv = ref.get('texCoord', 0)
            assert isinstance(uv, int) and uv >= 0, f"Invalid texCoord {uv}: {material.get('name')}"
            assert f'TEXCOORD_{uv}' in primitive['attributes'], f"Missing UV{uv}: {mesh.get('name')}"
rows = {r['node']: r for r in manifest['meshes']}
assert set(rows) == {i for i, n in enumerate(doc['nodes']) if 'mesh' in n}
for i, row in rows.items():
    node = doc['nodes'][i]
    assert node['name'] == row['name']
    node.setdefault('extras', {}).update(collision=row['collision'], walkingRole=row['role'])
    if 'shadowCaster' in row:
        node['extras']['shadowCaster'] = row['shadowCaster']
# Reuse only the unchanged two-deck route, not the obsolete cockpit anchors.
old = (ROOT / 'examples/walking/assets/ship-v49/ship-walking.glb').read_bytes()
old_doc = json.loads(old[20:20 + struct.unpack_from('<I', old, 12)[0]])
metadata = next(n['extras']['walkingTest'] for n in old_doc['nodes'] if 'walkingTest' in n.get('extras', {}))
for point in metadata['route']:
    if point['id'] == 'pilot-well':
        point['feet'] = [0, 1.812, -.65]
root = doc['scenes'][doc.get('scene', 0)]['nodes']
assert len(root) == 1
doc['nodes'][root[0]].setdefault('extras', {})['walkingTest'] = metadata
# The source preview replaces opaque canopy material. Make that explicit in derivative.
glass_names = {'WindshieldSurface','WindowSurfaceLeft','WindowSurfaceRight','WindowSurfaceTopLeft','WindowSurfaceTopRight','Fitted_central_roof_glass'}
glass_index = len(doc['materials'])
doc['materials'].append({'name':'Rocket preview canopy', 'alphaMode':'BLEND', 'doubleSided':True, 'pbrMetallicRoughness':{'baseColorFactor':[0.396,0.647,0.698,0.20], 'roughnessFactor':0.22, 'metallicFactor':0.15}})
for n in doc['nodes']:
    if n.get('name') in glass_names:
        for p in doc['meshes'][n['mesh']]['primitives']:p['material']=glass_index
        n['extras']['shadowCaster']=False
assert '"texCoord": 1' not in json.dumps(doc['materials']), 'UV1 material requires support'
# Blender exported zero tangents on degenerate UV triangles. Recompute from
# unchanged positions/normals/UVs through Rocket's validated tangent builder.
for mesh in doc['meshes']:
    for primitive in mesh['primitives']:
        primitive['attributes'].pop('TANGENT', None)
        primitive['attributes'].pop('TEXCOORD_1', None)
# Repack all views, resizing image payloads only. Deduplicate identical baked images.
image_views={im['bufferView'] for im in doc['images']}
chunks=bytearray(); views=[]; remap={}
def add(payload, descriptor):
    chunks.extend(b'\0' * (-len(chunks)%4))
    v={**descriptor,'buffer':0,'byteOffset':len(chunks),'byteLength':len(payload)}
    chunks.extend(payload);views.append(v);return len(views)-1
for i,v in enumerate(doc['bufferViews']):
    if i not in image_views:
        remap[i]=add(binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']],v)
def values(index, width):
    a=doc['accessors'][index];v=doc['bufferViews'][a['bufferView']]
    dtype={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}[a['componentType']]
    item=np.dtype(dtype).itemsize
    return np.ndarray((a['count'],width),dtype=dtype,buffer=binary,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',item*width),item))
repairs=[];new_indices=[]
for mi,mesh in enumerate(doc['meshes']):
    for pi,primitive in enumerate(mesh['primitives']):
        pos=values(primitive['attributes']['POSITION'],3).astype(np.float64)
        ix=values(primitive['indices'],1).reshape(-1,3)
        triangles=pos[ix]
        valid=np.linalg.norm(np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0]),axis=1)>=1e-12
        if not valid.all():
            kept=ix[valid].astype('<u4').reshape(-1)
            assert len(kept), 'Entirely degenerate primitive'
            view=add(kept.tobytes(),{'target':34963})
            new_indices.append((primitive,{'bufferView':view,'componentType':5125,'count':len(kept),'type':'SCALAR','min':[int(kept.min())],'max':[int(kept.max())]}))
            repairs.append({'mesh':mi,'primitive':pi,'removedZeroAreaTriangles':int((~valid).sum())})
for a in doc['accessors']:
    if 'bufferView' in a:a['bufferView']=remap[a['bufferView']]
    assert 'sparse' not in a
for primitive,a in new_indices:
    primitive['indices']=len(doc['accessors']);doc['accessors'].append(a)
(DEST/'geometry-repairs.json').write_text(json.dumps(repairs,indent=2)+'\n')
images=[]; image_remap={}; seen={}; total=0
for i,im in enumerate(doc['images']):
    v=doc['bufferViews'][im['bufferView']]
    with Image.open(io.BytesIO(binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])) as pic:
        pic.thumbnail((512,512), Image.Resampling.LANCZOS)
        out=io.BytesIO();pic.save(out,format='PNG');payload=out.getvalue();wh=pic.size
    key=hashlib.sha256(payload).hexdigest()
    if key not in seen:
        seen[key]=len(images);images.append({'name':im.get('name',f'image-{i}'),'mimeType':'image/png','bufferView':add(payload,{})});total+=wh[0]*wh[1]
    image_remap[i]=seen[key]
for t in doc['textures']:t['source']=image_remap[t['source']]
doc['images']=images;doc['bufferViews']=views
chunks.extend(b'\0' * (-len(chunks)%4));doc['buffers']=[{'byteLength':len(chunks)}]
encoded=json.dumps(doc,separators=(',',':')).encode();encoded+=b' ' * (-len(encoded)%4)
result=struct.pack('<III',0x46546c67,2,28+len(encoded)+len(chunks))+struct.pack('<II',len(encoded),0x4e4f534a)+encoded+struct.pack('<II',len(chunks),0x004e4942)+chunks
assert len(result)<64*1024*1024
assert len(images)<=128 and total<=67108864
(DEST/'ship-walking.glb').write_bytes(result)
receipt={'sourceSha256':manifest['sourceSha256'],'walkingSha256':hashlib.sha256(result).hexdigest(),'sourceBytes':len(source),'runtimeBytes':len(result),'images':len(images),'decodedPixels':total,'maxTextureEdge':512,'geometry':'Positions, transforms, UV0 and KHR lights unchanged; zero-area faces removed; tangents regenerated; unused UV1 omitted','canopy':'Six named panes use explicit preview glass; collision remains static','knownDefect': 'V85 white accent source bake looks green; retained deliberately' if version == 'v85' else None}
(DEST/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt,indent=2))
