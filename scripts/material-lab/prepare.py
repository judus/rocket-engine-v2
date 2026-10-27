"""Run with Blender --background --python. Reads existing login/cache; writes lab assets only."""
import bpy
import hashlib
import json
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'examples/material-lab/assets'
OUT.mkdir(parents=True, exist_ok=True)
package = next(k for k in bpy.context.preferences.addons.keys() if 'blenderkit' in k)
key = bpy.context.preferences.addons[package].preferences.api_key
assert key, 'BlenderKit login required'
url = 'https://www.blendkit.com/api/v1/search/?' + urllib.parse.urlencode({
    'query': 'bookmarks_rating:1', 'page_size': 100, 'dict_parameters': 1,
    'blender_version': '5.2.0',
})
assets = []
while url:
    assert url.startswith('https://www.blendkit.com/'), 'Unexpected pagination host'
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + key, 'User-Agent': 'BlenderKit bookmark inspection'})
    with urllib.request.urlopen(req, timeout=45) as response:
        data = json.load(response)
    assets.extend(data['results'])
    url = data.get('next')
catalog = []
for a in assets:
    item = {'id': a['assetBaseId'], 'name': a.get('displayName') or a['name'],
            'license': a['license'], 'ready': False}
    thumb = a.get('thumbnailSmallUrl') or a.get('thumbnailMiddleUrl')
    if thumb:
        dest = OUT / (item['id'] + '.jpg')
        if not dest.exists():
            with urllib.request.urlopen(urllib.request.Request(thumb.replace('http://', 'https://', 1), headers={'User-Agent': 'BlenderKit bookmark inspection'}), timeout=30) as response:
                dest.write_bytes(response.read())
        item['thumbnail'] = dest.name
    catalog.append(item)
(OUT / 'catalog.json').write_text(json.dumps(catalog, indent=2))
print('CATALOG', len(catalog), flush=True)

# Bake the five bookmarked materials already present in the user's cache.
# Channels are baked without scene lighting. Displacement stays a texture preview;
# it does not alter silhouette or collision. Original cached .blend files stay untouched.
cache = Path('/home/maduser/.var/app/org.blender.Blender/data/blenderkit_data/materials')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.mesh.primitive_plane_add(size=2)
plane = bpy.context.object
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 8
scene.render.bake.margin = 4
scene.render.bake.use_clear = True
scene.view_settings.view_transform = 'Standard'
for source in sorted(cache.glob('*/*.blend')):
    with bpy.data.libraries.load(str(source), link=False) as (a,b):
        b.materials = a.materials
    assert len(b.materials) == 1, 'Expected one cached asset material'
    mat = b.materials[0]
    asset_id = mat.get('blenderkit', {}).get('asset_base_id')
    matches = [a for a in catalog if a['id'] == asset_id] if asset_id else [a for a in catalog if a['name'] == mat.name]
    if not matches:
        continue
    assert len(matches) == 1, 'Ambiguous material identity'
    entry = matches[0]
    folder = OUT / entry['id']
    folder.mkdir(exist_ok=True)
    tree = mat.node_tree
    shaders = [n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED']
    assert len(shaders) == 1, 'Expected exactly one Principled shader'
    shader = shaders[0]
    output = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)
    for link in list(output.inputs['Displacement'].links):
        tree.links.remove(link)
    plane.data.materials.clear()
    plane.data.materials.append(mat)
    channels = [('basecolor', 'Base Color', 'sRGB'), ('roughness', 'Roughness', 'Non-Color'),
                ('metallic', 'Metallic', 'Non-Color'), ('normal', None, 'Non-Color')]
    for name, socket, space in channels:
        image = bpy.data.images.new('lab-' + name, width=512, height=512, alpha=False)
        image.colorspace_settings.name = space
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        for n in tree.nodes: n.select = False
        node.select = True
        tree.nodes.active = node
        if socket:
            emission = tree.nodes.new('ShaderNodeEmission')
            inp = shader.inputs[socket]
            if inp.is_linked:
                tree.links.new(inp.links[0].from_socket, emission.inputs['Color'])
            else:
                value = inp.default_value
                emission.inputs['Color'].default_value = tuple(value) if hasattr(value, '__len__') else (value,value,value,1)
            tree.links.new(emission.outputs[0], output.inputs['Surface'])
            bpy.ops.object.bake(type='EMIT')
            tree.nodes.remove(emission)
        else:
            tree.links.new(shader.outputs[0], output.inputs['Surface'])
            bpy.ops.object.bake(type='NORMAL')
        image.filepath_raw = str(folder / (name + '.png'))
        image.file_format = 'PNG'
        image.save()
        tree.nodes.remove(node)
        bpy.data.images.remove(image)
    entry['ready'] = True
    entry['sourceSha256'] = hashlib.sha256(source.read_bytes()).hexdigest()
    entry['resolution'] = 512
    (folder / 'source.json').write_text(json.dumps({'id': entry['id'], 'name': entry['name'],
        'license': entry['license'], 'sourceSha256': entry['sourceSha256'],
        'method': 'Cycles 8 samples, UV plane, unlit channel bake; tangent normals; no displacement geometry'}, indent=2))
    (OUT / 'catalog.json').write_text(json.dumps(catalog, indent=2))
    print('BAKED', entry['name'], flush=True)

# Extract the actual V49 reactor core, bands, supports and control unit; exclude room walls/glass.
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
source = ROOT / 'examples/walking/assets/ship-v49/decks-layout.glb'
bpy.ops.import_scene.gltf(filepath=str(source))
allowed = ('Reactor_core', 'Reactor_band', 'Reactor_base', 'Reactor_frame',
           'Reactor_control_face', 'Reactor_control_housing')
parts = [o for o in bpy.context.scene.objects if o.type == 'MESH' and any(o.name == n or o.name.startswith(n + '.') for n in allowed)]
assert len(parts) >= 10, 'Reactor extraction did not find its expected components'
from mathutils import Vector
points = [o.matrix_world @ Vector(c) for o in parts for c in o.bound_box]
centre = Vector(tuple((min(p[i] for p in points) + max(p[i] for p in points)) / 2 for i in range(3)))
bpy.ops.object.select_all(action='DESELECT')
for o in parts:
    o.location -= centre
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(OUT / 'reactor.glb'), export_format='GLB', use_selection=True, export_tangents=True)
(OUT / 'reactor-source.json').write_text(json.dumps({'version': 'v49',
    'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    'parts': [o.name for o in parts], 'method': 'Original reactor components centred for material inspection; no room casing or glazing'}, indent=2))
print('REACTOR', len(parts), flush=True)
