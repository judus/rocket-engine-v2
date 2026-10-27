"""Blender batch preparation of all bookmarked materials. Credentials stay in Blender.
Run --background --python-exit-code 1 --python scripts/material-lab/prepare.py [-- --only UUID ...].
Downloads are cached under ignored build/, runtime maps are published only after a complete bake.
"""
import bpy
import concurrent.futures
import hashlib
import importlib
import json
import os
import sys
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'examples/material-lab/assets'
CACHE = ROOT / 'build/material-lab-sources'
OUT.mkdir(parents=True, exist_ok=True)
CACHE.mkdir(parents=True, exist_ok=True)
package = next(k for k in bpy.context.preferences.addons.keys() if 'blenderkit' in k)
key = bpy.context.preferences.addons[package].preferences.api_key
assert key, 'BlenderKit login required'
client = importlib.import_module(package + '.client_lib')
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
only = set(args[1:]) if args and args[0] == '--only' else None
if args and not only:
    raise RuntimeError('Expected --only followed by asset UUIDs')
url = 'https://www.blendkit.com/api/v1/search/?' + urllib.parse.urlencode({
    'query': 'bookmarks_rating:1', 'page_size': 100, 'dict_parameters': 1, 'blender_version': '5.2.0',
})
assets = []
while url:
    assert url.startswith('https://www.blendkit.com/'), 'Unexpected pagination host'
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + key, 'User-Agent': 'BlenderKit bookmark inspection'})
    with urllib.request.urlopen(req, timeout=45) as response:
        data = json.load(response)
    assets.extend(data['results'])
    url = data.get('next')
assert assets and all(a['assetType'] == 'material' for a in assets), 'Expected bookmarked materials'
assert len(set(a['assetBaseId'] for a in assets)) == len(assets), 'Duplicate asset IDs'
previous = {a['id']: a for a in json.loads((OUT/'catalog.json').read_text())}
catalog = []
for a in assets:
    asset_id = a['assetBaseId']
    assert len(asset_id) == 36 and all(c in 'abcdef0123456789-' for c in asset_id), 'Invalid asset ID'
    prior = previous.get(asset_id, {})
    item = {'id': asset_id, 'name': a.get('displayName') or a['name'], 'license': a['license'], 'ready': bool(prior.get('ready'))}
    if item['ready']:
        assert all((OUT/asset_id/(channel+'.png')).is_file() for channel in ['basecolor','roughness','metallic','normal']), 'Incomplete previously prepared material'
        for field in ['sourceSha256','resolution']:
            if field in prior: item[field] = prior[field]
    thumb = a.get('thumbnailSmallUrl') or a.get('thumbnailMiddleUrl')
    if thumb:
        dest = OUT/(asset_id+'.jpg')
        if not dest.exists():
            req=urllib.request.Request(thumb.replace('http://','https://',1),headers={'User-Agent':'BlenderKit bookmark inspection'})
            with urllib.request.urlopen(req,timeout=30) as response: dest.write_bytes(response.read())
        item['thumbnail'] = dest.name
    catalog.append(item)

def publish_catalog():
    temp=OUT/'catalog.json.tmp'
    temp.write_text(json.dumps(catalog,indent=2)+'\n')
    os.replace(temp,OUT/'catalog.json')
publish_catalog()
print('CATALOG',len(catalog),'READY',sum(a['ready'] for a in catalog),flush=True)
by_id={a['assetBaseId']:a for a in assets}
assert only is None or only <= by_id.keys(), 'Requested asset is not a bookmarked material'
pending=[a for a in catalog if not a['ready'] and (only is None or a['id'] in only)]

# Four independent downloads can progress while Blender bakes the previous material.
def download(entry):
    source=CACHE/(entry['id']+'.blend')
    if source.exists():
        assert source.stat().st_size>12, 'Incomplete cached source'
        return source
    data=by_id[entry['id']]
    assert data.get('canDownload'), 'Account cannot download material'
    variants={f['fileType'] for f in data['files']}
    resolution=next(r for r in ['resolution_1K','resolution_2K','blend'] if r in variants)
    payload=client.ensure_minimal_data({'resolution':resolution,'asset_data':data,'api_key':key,
        'PREFS':{'api_key':key,'scene_id':str(uuid.uuid4())}})
    with client.requests.Session() as session:
        reply=session.get(f'{client.get_base_url()}/wrappers/get_download_url',json=payload,timeout=client.TIMEOUT,proxies=client.NO_PROXIES)
        reply.raise_for_status();result=reply.json()
    assert result['can_download'], 'BlenderKit denied material download'
    url=result['download_url']
    temp=source.with_suffix('.download')
    response=client.blocking_file_download(url,str(temp),key)
    response.raise_for_status()
    assert temp.stat().st_size>12, 'Empty material download'
    os.replace(temp,source)
    print('DOWNLOADED',entry['name'],source.stat().st_size,flush=True)
    return source

bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.mesh.primitive_plane_add(size=2)
plane=bpy.context.object
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=8
scene.render.bake.margin=4;scene.render.bake.use_clear=True
scene.view_settings.view_transform='Standard'
# A real node-editor override lets Blender itself expand groups and preserve their connections.
area=next(a for a in bpy.context.screen.areas if a.type=='VIEW_3D')
area.type='NODE_EDITOR';area.ui_type='ShaderNodeTree'
area.spaces.active.shader_type='OBJECT'
region=next(r for r in area.regions if r.type=='WINDOW')


def bake(entry,source):
    with bpy.data.libraries.load(str(source),link=False) as (available,loaded):
        loaded.materials=available.materials
    assert len(loaded.materials)==1, 'Expected one asset material'
    mat=loaded.materials[0]
    assert mat and mat.use_nodes, 'Material requires shader nodes'
    plane.data.materials.clear();plane.data.materials.append(mat)
    bpy.context.view_layer.objects.active=plane;plane.select_set(True)
    tree=mat.node_tree
    area.spaces.active.pin=True
    area.spaces.active.path.start(tree)
    with bpy.context.temp_override(area=area,region=region):
        for _ in range(100):
            groups=[n for n in tree.nodes if n.type=='GROUP']
            if not groups:break
            for n in tree.nodes:n.select=False
            group=groups[0];group.select=True;tree.nodes.active=group
            assert bpy.ops.node.group_ungroup()=={'FINISHED'}, 'Unable to expand material node group'
        else:raise RuntimeError('Material node groups exceed expansion budget')
    output=next(n for n in tree.nodes if n.type=='OUTPUT_MATERIAL' and n.is_active_output)
    assert output.inputs['Surface'].is_linked, 'Missing surface shader'
    surface=output.inputs['Surface'].links[0].from_socket
    def channel_value(socket,channel,temporary):
        node=socket.node
        if node.type=='BSDF_PRINCIPLED':
            inp=node.inputs[channel]
            if channel=='Base Color':
                if inp.is_linked:return inp.links[0].from_socket
                value=tree.nodes.new('ShaderNodeRGB');value.outputs[0].default_value=tuple(inp.default_value)
            else:
                # Preserve Blender's scalar conversion when a colour drives a float input.
                value=tree.nodes.new('ShaderNodeMath');value.operation='MULTIPLY';value.inputs[1].default_value=1
                if inp.is_linked:tree.links.new(inp.links[0].from_socket,value.inputs[0])
                else:value.inputs[0].default_value=inp.default_value
            temporary.append(value);return value.outputs[0]
        if node.type=='MIX_SHADER':
            assert node.inputs[1].is_linked and node.inputs[2].is_linked, 'Incomplete shader blend'
            left=channel_value(node.inputs[1].links[0].from_socket,channel,temporary)
            right=channel_value(node.inputs[2].links[0].from_socket,channel,temporary)
            mix=tree.nodes.new('ShaderNodeMixRGB');mix.blend_type='MIX'
            if node.inputs[0].is_linked:tree.links.new(node.inputs[0].links[0].from_socket,mix.inputs[0])
            else:mix.inputs[0].default_value=node.inputs[0].default_value
            tree.links.new(left,mix.inputs[1]);tree.links.new(right,mix.inputs[2])
            temporary.append(mix);return mix.outputs[0]
        raise RuntimeError('Unsupported surface shader '+node.type)
    # Preview domain is one tile in UV space, including procedural Generated/Object coordinates.
    for node in tree.nodes:
        if node.type=='TEX_COORD':
            for socket in ['Generated','Object']:
                for link in list(node.outputs[socket].links):tree.links.new(node.outputs['UV'],link.to_socket)
    for image in bpy.data.images:
        if image.source=='FILE' and not image.packed_file:
            image.filepath=bpy.path.abspath(image.filepath,library=image.library)
            assert Path(image.filepath).is_file(), 'Missing external source texture'
    for link in list(output.inputs['Displacement'].links):tree.links.remove(link)
    folder=OUT/entry['id'];folder.mkdir(exist_ok=True)
    for name,socket,space in [('basecolor','Base Color','sRGB'),('roughness','Roughness','Non-Color'),('metallic','Metallic','Non-Color'),('normal',None,'Non-Color')]:
        image=bpy.data.images.new('lab-'+name,width=512,height=512,alpha=False)
        image.colorspace_settings.name=space
        node=tree.nodes.new('ShaderNodeTexImage');node.image=image
        for n in tree.nodes:n.select=False
        node.select=True;tree.nodes.active=node
        if socket:
            temporary=[]
            value=channel_value(surface,socket,temporary)
            emission=tree.nodes.new('ShaderNodeEmission');tree.links.new(value,emission.inputs['Color'])
            tree.links.new(emission.outputs[0],output.inputs['Surface']);bpy.ops.object.bake(type='EMIT');tree.nodes.remove(emission)
            for helper in reversed(temporary):tree.nodes.remove(helper)
        else:
            tree.links.new(surface,output.inputs['Surface']);bpy.ops.object.bake(type='NORMAL')
        image.filepath_raw=str(folder/(name+'.png'));image.file_format='PNG';image.save()
        tree.nodes.remove(node);bpy.data.images.remove(image)
    with source.open('rb') as handle:
        source_digest=hashlib.file_digest(handle,'sha256').hexdigest()
    receipt={'id':entry['id'],'name':entry['name'],'license':entry['license'],
        'sourceSha256':source_digest,'sourceAssetVersion':by_id[entry['id']]['id'],
        'method':'Cycles 8 samples, UV tile, unlit colour and scalar channels; tangent normals; expanded shader groups; authored Mix Shader weights applied to Principled channels; procedural Generated/Object mapped to UV; no displacement geometry',
        'mapsSha256':{name:hashlib.sha256((folder/(name+'.png')).read_bytes()).hexdigest() for name in ['basecolor','roughness','metallic','normal']}}
    (folder/'source.json').write_text(json.dumps(receipt,indent=2)+'\n')
    entry.update(ready=True,sourceSha256=receipt['sourceSha256'],resolution=512)
    publish_catalog();print('BAKED',entry['name'],'READY',sum(a['ready'] for a in catalog),flush=True)

failures=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    futures={pool.submit(download,entry):entry for entry in pending}
    for future in concurrent.futures.as_completed(futures):
        entry=futures[future]
        try:bake(entry,future.result())
        except Exception as error:
            # Report individual failures and complete independent assets; the batch still fails overall.
            failures.append({'id':entry['id'],'name':entry['name'],'reason':type(error).__name__+': '+str(error)})
            print('FAILED',entry['name'],type(error).__name__,str(error),flush=True)
        finally:
            plane.data.materials.clear()
            bpy.data.orphans_purge(do_recursive=True)
(OUT/'preparation-report.json').write_text(json.dumps({'total':len(catalog),'ready':sum(a['ready'] for a in catalog),'failures':failures},indent=2)+'\n')
print('COMPLETE',len(catalog),'READY',sum(a['ready'] for a in catalog),'FAILED',len(failures),flush=True)
if failures:raise RuntimeError('Material preparation incomplete; see preparation-report.json')
