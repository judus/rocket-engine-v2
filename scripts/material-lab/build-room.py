"""Build an isolated furnished lookdev room from V49 props; never edit Bart's source."""
import bpy,json,hashlib,math
from pathlib import Path
from mathutils import Matrix,Vector
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'examples/material-lab/assets'
source=ROOT/'examples/walking/assets/ship-v49/decks-layout.glb'
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=str(source))
original={o.name:o for o in bpy.context.scene.objects}
created=[]

def material_from(name):
    obj=original[name]
    assert len(obj.data.materials)>0,name
    return obj.data.materials[0]
wall_mat=material_from('Galley_common_Boundary')
floor_mat=material_from('Galley_common_Floor')
ceiling_mat=material_from('Galley_common_Ceiling')
metal=material_from('Galley_common_DoorJamb')

def simple(name,color,metallic=0,roughness=.7,emission=None):
    m=bpy.data.materials.new(name);m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metallic;p.inputs['Roughness'].default_value=roughness
    if emission:
        p.inputs['Emission Color'].default_value=(*emission,1);p.inputs['Emission Strength'].default_value=1
    return m
linen=simple('Lab woven upholstery',(.24,.31,.34),roughness=.9)
white=simple('Lab mattress ticking',(.61,.65,.62),roughness=.95)
blue=simple('Lab exterior night',(.005,.025,.055),emission=(.005,.025,.055))

def box(name,centre,size,mat,group,bevel=0,collision=True):
    bpy.ops.mesh.primitive_cube_add(size=1,location=centre)
    o=bpy.context.object;o.name=name;o.dimensions=size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if bevel:
        mod=o.modifiers.new('Soft edges','BEVEL');mod.width=bevel;mod.segments=2
        bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=mod.name)
    # Metric cube projection gives the source ship materials real repeating UVs.
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.cube_project(cube_size=1);bpy.ops.object.mode_set(mode='OBJECT')
    o.data.materials.append(mat);o['labGroup']=group;o['labCollision']=collision
    created.append(o);return o

def place(names,label,group,xy,fit,ground=0,max_height=2.6,group_for=None,angle=0):
    objects=[original[n] for n in names]
    rotate=Matrix.Rotation(angle,4,'Z')
    points=[rotate@o.matrix_world@Vector(c) for o in objects for c in o.bound_box]
    lo=Vector(tuple(min(p[i] for p in points) for i in range(3)));hi=Vector(tuple(max(p[i] for p in points) for i in range(3)))
    extent=hi-lo;scale=min(fit[0]/extent.x,fit[1]/extent.y,max_height/extent.z,1)
    centre=(lo+hi)/2;centre.z=lo.z
    move=Matrix.Translation((xy[0],xy[1],ground))@Matrix.Scale(scale,4)@Matrix.Translation(-centre)
    for src in objects:
        o=src.copy();o.data=src.data.copy();bpy.context.collection.objects.link(o)
        o.parent=None;o.matrix_world=move@rotate@src.matrix_world;o.name=label+' / '+src.name
        for key in list(o.keys()):del o[key]
        o['labGroup']=group_for(src.name) if group_for else group;o['labCollision']=True
        created.append(o)

# A square common-room-sized shell, including actual window and closed door openings.
box('Floor',(0,0,-.09),(9,9,.18),floor_mat,'floor')
box('Ceiling',(0,0,3.28),(9,9,.16),ceiling_mat,'ceiling')
# Front doorway has a replaceable leaf and separate metal frame.
for side in [-1,1]:
    box('Front wall '+str(side),(side*2.575,-4.5,1.6),(3.85,.18,3.2),wall_mat,'walls')
box('Door header',(0,-4.5,2.8),(1.3,.18,.8),wall_mat,'walls')
box('Door leaf',(0,-4.53,1.2),(1.15,.08,2.4),metal,'door',bevel=.025)
for side in [-1,1]:
    box('Door jamb '+str(side),(side*.625,-4.39,1.2),(.1,.14,2.4),metal,'trim')
box('Door lintel',(0,-4.39,2.43),(1.35,.14,.1),metal,'trim')
# Rear window, not an opaque blue wall pretending to be glass.
for side in [-1,1]:box('Window side '+str(side),(side*3.15,4.5,1.6),(2.7,.18,3.2),wall_mat,'walls')
box('Rear sill wall',(0,4.5,.5),(3.6,.18,1),wall_mat,'walls')
box('Rear header wall',(0,4.5,2.95),(3.6,.18,.5),wall_mat,'walls')
for x in [-1.85,1.85]:box('Window jamb '+str(x),(x,4.38,1.85),(.1,.12,1.8),metal,'trim')
for z in [1,2.7]:box('Window rail '+str(z),(0,4.38,z),(3.8,.12,.1),metal,'trim')
glass=simple('Lab laminated window',(.11,.23,.28),roughness=.18)
p=glass.node_tree.nodes.get('Principled BSDF');p.inputs['Alpha'].default_value=.18
box('Window glass',(0,4.49,1.85),(3.6,.02,1.6),glass,'glass')
box('Outside night',(0,4.9,1.85),(4,.05,2.1),blue,'fixed',collision=False)
star=simple('Distant stars',(.7,.85,1),emission=(.7,.85,1))
for i in range(32):
    x=((i*73)%101)/101*3.5-1.75;z=1.12+((i*41)%97)/97*1.45
    box('Star '+str(i),(x,4.84,z),(.012,.01,.012),star,'fixed',collision=False)
# Wall panels with real joints; separate trims keep their own finish.
for side in [-1,1]:
    for j in range(6):
        y=-3.75+j*1.5
        box('Side panel '+str(side)+' '+str(j),(side*4.5,y,1.6),(.18,1.48,3.2),wall_mat,'walls')
    for z in [.08,1.25,3.15]:box('Side rail '+str(side)+' '+str(z),(side*4.39,0,z),(.055,9,.04),metal,'trim')
for x in [-3,-1.5,0,1.5,3]:box('Ceiling rib '+str(x),(x,0,3.16),(.035,9,.035),metal,'trim')

place(['Shared_table'],'Common table','furniture',(-1.35,1.5),(2.4,1.6),ground=.74,max_height=.85)
for x in [-2.15,-.55]:
    for y in [.95,2.05]:box('Table leg '+str(x)+' '+str(y),(x,y,.36),(.09,.09,.72),metal,'furniture',bevel=.015)
place(['Sofa_base','Sofa_back','Sofa_cushion'],'Sofa','furniture',(-3.6,1.2),(1.25,2.7),max_height=1.2,group_for=lambda n:'upholstery' if n=='Sofa_cushion' else 'furniture',angle=math.pi/2)
place(['Guest_chair_back','Guest_chair_base','Guest_chair_cushion'],'Chair','furniture',(.1,2.1),(1,1),max_height=1.1,group_for=lambda n:'upholstery' if n.endswith('cushion') else 'furniture')
place(['Fridge'],'Fridge','machine',(-3.65,-.9),(1.1,1.0),max_height=2.15)
place(['Fabricator_envelope','Fabricator_Control_housing','Fabricator_Lower_plinth','Fabricator_work_face'],'Fabricator','machine',(3.05,2.9),(2.1,1.7),max_height=2.4)
# A bed with separate frame, mattress, blanket and pillow for mixed material choices.
box('Bed frame',(2.8,-2.65,.28),(1.7,2.45,.42),metal,'furniture',bevel=.04)
box('Mattress',(2.8,-2.65,.58),(1.58,2.3,.24),white,'upholstery',bevel=.07)
box('Blanket',(2.8,-2.95,.72),(1.6,1.65,.07),linen,'upholstery',bevel=.03)
box('Pillow',(2.8,-1.77,.77),(1,.42,.18),white,'upholstery',bevel=.07)
box('Headboard',(2.8,-1.35,.7),(1.75,.1,1.05),metal,'furniture',bevel=.03)
reactor_names=[n for n in original if any(n==p or n.startswith(p+'.') for p in ['Reactor_core','Reactor_band','Reactor_base','Reactor_frame','Reactor_control_face','Reactor_control_housing'])]
place(reactor_names,'Reactor test section','reactor-shell',(-2.75,-2.85),(2.35,1.6),ground=.15,max_height=2.0,group_for=lambda n:'reactor-core' if n=='Reactor_core' else 'reactor-shell')
# Independent non-emissive covering. Expand each disconnected core section around
# its own centre so caps and side walls stay outside the glowing geometry.
core=next(o for o in created if o.get('labGroup')=='reactor-core')
cover=core.copy();cover.data=core.data.copy();bpy.context.collection.objects.link(cover)
cover.name='Reactor textured covering'
cover['labGroup']='reactor-cover';cover['labCollision']=False
cover.data.materials.clear();cover.data.materials.append(simple('Lab reactor covering',(.36,.4,.44),metallic=.25,roughness=.5))
adjacent={v.index:set() for v in cover.data.vertices}
for edge in cover.data.edges:
    a,b=edge.vertices;adjacent[a].add(b);adjacent[b].add(a)
# glTF splits shared positions for flat normals/UV seams. Weld their connectivity
# for island detection without welding or altering the rendered mesh itself.
welded={}
for vertex in cover.data.vertices:
    key=tuple(round(float(c),6) for c in vertex.co)
    other=welded.setdefault(key,vertex.index)
    adjacent[vertex.index].add(other);adjacent[other].add(vertex.index)
remaining=set(adjacent)
inverse=cover.matrix_world.inverted()
while remaining:
    seed=remaining.pop();island={seed};pending=[seed]
    while pending:
        for vertex in adjacent[pending.pop()]:
            if vertex in remaining:remaining.remove(vertex);island.add(vertex);pending.append(vertex)
    points=[cover.matrix_world@cover.data.vertices[i].co for i in island]
    centre=Vector(tuple((min(p[i] for p in points)+max(p[i] for p in points))/2 for i in range(3)))
    for i in island:
        point=cover.matrix_world@cover.data.vertices[i].co
        point=centre+Vector(((point.x-centre.x)*1.04,(point.y-centre.y)*1.04,(point.z-centre.z)*1.02))
        cover.data.vertices[i].co=inverse@point
cover.data.update()
created.append(cover)

# Place complete source housing/diffuser pairs at four actual emitting positions.
for index,(x,y) in enumerate([(-2,-2),(2,-2),(-2,2),(2,2)]):
    place(['Galley_light_housing','Galley_light_diffuser'],'Lamp '+str(index),'fixed',(x,y),(2,.4),ground=3.05,max_height=.15)

bpy.ops.object.select_all(action='DESELECT')
for o in created:o.select_set(True)
# Bake only the copied objects' scales so metre-based preview UVs stay in world units.
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'test-room.glb'),export_format='GLB',use_selection=True,export_tangents=True,export_extras=True)
(OUT/'test-room-source.json').write_text(json.dumps({'sourceVersion':'v49','sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),
    'sizeMetres':[9,3.2,9],'description':'Square ship common room study, V49 table/sofa/chair/fridge/fabricator/reactor/light fixtures plus test bed and panel shell.',
    'groups':sorted(set(o['labGroup'] for o in created)),'objects':[o.name for o in created]},indent=2))
print('ROOM_EXPORTED',len(created),flush=True)
