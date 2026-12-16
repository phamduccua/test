"""
Blender 4.5 headless script: Model high-detail interactive chemistry glassware & apparatus
using bmesh lathe profiles, bevels, smooth normals, and Cycles AO baking, then export each
asset as a Draco-compressed GLB into public/models/.

Run: blender -b --factory-startup -P scripts/blender/build_props.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

OUT_DIR = 'public/models'
os.makedirs(OUT_DIR, exist_ok=True)

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene

def make_mat(name, color, roughness=0.4, metallic=0.0, transmission=0.0, ior=1.47, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['IOR'].default_value = ior
    if transmission > 0:
        bsdf.inputs['Transmission Weight'].default_value = transmission
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
    return mat

def make_lathe(name, profile_rz, mat, segs=40):
    """Build a revolved mesh from [(r, z), ...] points around Z axis (Blender Z-up -> glTF Y-up)."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        if r <= 1e-6:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for i in range(segs):
                a = 2.0 * math.pi * i / segs
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
            rings.append(ring)

    for idx in range(len(rings) - 1):
        r0, r1 = rings[idx], rings[idx + 1]
        if len(r0) == 1 and len(r1) == segs:
            for i in range(segs):
                bm.faces.new((r0[0], r1[(i + 1) % segs], r1[i]))
        elif len(r0) == segs and len(r1) == 1:
            for i in range(segs):
                bm.faces.new((r0[i], r0[(i + 1) % segs], r1[0]))
        elif len(r0) == segs and len(r1) == segs:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    obj.data.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj

def add_box(name, center, size, mat, bevel=0.0):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    bm.to_mesh(mesh)
    bm.free()
    obj.data.materials.append(mat)
    if bevel > 0:
        for p in mesh.polygons:
            p.use_smooth = True
    return obj

def add_cyl(name, center, r1, r2, depth, mat, segs=24, rot=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    bmesh.ops.transform(bm, matrix=Euler(rot, 'XYZ').to_matrix().to_4x4(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj.data.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj

def bake_ao_into_object(obj, base_color, roughness=0.45, metallic=0.0, size=512, samples=16):
    """Bake Cycles Ambient Occlusion onto an opaque prop and multiply into its PBR Base Color."""
    scene = bpy.context.scene
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT')

    ao_img = bpy.data.images.new(f'{obj.name}_AO', width=size, height=size, alpha=False)
    mat = bpy.data.materials.new(f'{obj.name}_BakedMat')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = ao_img
    tex.select = True
    nt.nodes.active = tex

    obj.data.materials.clear()
    obj.data.materials.append(mat)

    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.render.bake.margin = 6
    bpy.ops.object.bake(type='AO')

    # Multiply baked AO with base_color using MixRGB
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 0.72
    mix.inputs['A'].default_value = (*base_color, 1.0)
    nt.links.new(tex.outputs['Color'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic

def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=85,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )
    print(f'[blender:props] Exported {path} ({os.path.getsize(path) / 1024:.1f} KB)')

# ---------- 1. Beaker 250 mL ----------
reset_scene()
glass = make_mat('Borosilicate', (0.86, 0.96, 1.0), roughness=0.05, transmission=0.0, ior=1.47, alpha=0.32)
profile = [
    (0.0, 0.0), (0.032, 0.0), (0.036, 0.004), (0.036, 0.088),
    (0.0385, 0.092), (0.0375, 0.095), (0.0345, 0.093), (0.0335, 0.088),
    (0.0335, 0.005), (0.030, 0.003), (0.0, 0.003),
]
make_lathe('Beaker250', profile, glass, segs=44)
export_glb('beaker_250ml.glb')

# ---------- 2. Erlenmeyer Flask 250 mL ----------
reset_scene()
glass = make_mat('Borosilicate', (0.86, 0.96, 1.0), roughness=0.05, transmission=0.0, ior=1.47, alpha=0.32)
profile = [
    (0.0, 0.0), (0.039, 0.0), (0.044, 0.006), (0.043, 0.015),
    (0.0175, 0.098), (0.0175, 0.130), (0.0205, 0.134), (0.0195, 0.137),
    (0.0155, 0.134), (0.0152, 0.098), (0.0405, 0.014), (0.037, 0.0035), (0.0, 0.0035),
]
make_lathe('Erlenmeyer250', profile, glass, segs=44)
export_glb('erlenmeyer_250ml.glb')

# ---------- 3. Test Tube ----------
reset_scene()
glass = make_mat('Borosilicate', (0.86, 0.96, 1.0), roughness=0.05, transmission=0.0, ior=1.47, alpha=0.32)
profile = [(0.0, 0.0)]
for i in range(1, 7):
    a = (math.pi / 2) * (i / 6)
    profile.append((0.0095 * math.sin(a), 0.0095 * (1.0 - math.cos(a))))
profile += [
    (0.0095, 0.140), (0.0115, 0.144), (0.0108, 0.146),
    (0.0082, 0.142), (0.0082, 0.010),
]
for i in range(5, 0, -1):
    a = (math.pi / 2) * (i / 6)
    profile.append((0.0082 * math.sin(a), 0.0014 + 0.0082 * (1.0 - math.cos(a))))
profile.append((0.0, 0.0014))
make_lathe('TestTube', profile, glass, segs=28)
export_glb('test_tube.glb')

# ---------- 4. Test Tube Rack (Oak wood with Cycles AO baked) ----------
reset_scene()
m_oak = make_mat('OakWood', (0.60, 0.44, 0.27), roughness=0.52)
# Base, middle bar, top bar, 2 end uprights
parts = [
    add_box('RackBase', (0, 0, 0.009), (0.24, 0.068, 0.018), m_oak, bevel=0.002),
    add_box('RackPostL', (-0.108, 0, 0.056), (0.016, 0.058, 0.085), m_oak, bevel=0.002),
    add_box('RackPostR', (0.108, 0, 0.056), (0.016, 0.058, 0.085), m_oak, bevel=0.002),
    add_box('RackTop', (0, 0, 0.094), (0.24, 0.058, 0.014), m_oak, bevel=0.002),
    add_box('RackMid', (0, 0, 0.048), (0.22, 0.052, 0.010), m_oak, bevel=0.0015),
]
bpy.ops.object.select_all(action='DESELECT')
for p in parts:
    p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
rack = bpy.context.view_layer.objects.active
rack.name = 'TestTubeRack'
bake_ao_into_object(rack, (0.60, 0.44, 0.27), roughness=0.52, size=512, samples=16)
export_glb('test_tube_rack.glb')

# ---------- 5. Reagent Bottle (with cap & label sleeve) ----------
reset_scene()
amber = make_mat('AmberGlass', (0.62, 0.34, 0.12), roughness=0.08, transmission=0.72, ior=1.50, alpha=0.55)
cap_m = make_mat('ScrewCap', (0.12, 0.14, 0.18), roughness=0.38)
lbl_m = make_mat('LabelPaper', (0.94, 0.93, 0.89), roughness=0.65)
profile = [
    (0.0, 0.0), (0.025, 0.0), (0.028, 0.004), (0.028, 0.086),
    (0.024, 0.098), (0.013, 0.108), (0.013, 0.124), (0.011, 0.124),
    (0.011, 0.106), (0.025, 0.086), (0.025, 0.004), (0.0, 0.004),
]
make_lathe('ReagentBottleBody', profile, amber, segs=32)
add_cyl('ReagentCap', (0, 0, 0.127), 0.0155, 0.0155, 0.018, cap_m, segs=24)
add_cyl('ReagentLabel', (0, 0, 0.048), 0.0284, 0.0284, 0.046, lbl_m, segs=32)
export_glb('reagent_bottle.glb')

# ---------- 6. Dropper Bottle (for indicators) ----------
reset_scene()
amber = make_mat('AmberGlass', (0.55, 0.28, 0.10), roughness=0.08, transmission=0.68, ior=1.50, alpha=0.6)
bulb_m = make_mat('RubberBulb', (0.72, 0.18, 0.14), roughness=0.68)
collar_m = make_mat('DropperCollar', (0.12, 0.13, 0.15), roughness=0.35)
profile = [
    (0.0, 0.0), (0.018, 0.0), (0.020, 0.003), (0.020, 0.056),
    (0.016, 0.066), (0.009, 0.072), (0.009, 0.084), (0.0, 0.084),
]
make_lathe('DropperBody', profile, amber, segs=28)
add_cyl('DropperCollar', (0, 0, 0.082), 0.011, 0.011, 0.012, collar_m, segs=20)
bulb_prof = [(0.007, 0.088), (0.0085, 0.098), (0.0075, 0.112), (0.004, 0.118), (0.0, 0.120)]
make_lathe('DropperBulb', bulb_prof, bulb_m, segs=20)
export_glb('dropper_bottle.glb')

# ---------- 7. Solid Reagent Jar (wide-mouth) ----------
reset_scene()
clear_g = make_mat('ClearJarGlass', (0.90, 0.96, 0.98), roughness=0.06, transmission=0.88, ior=1.48, alpha=0.32)
lid_m = make_mat('BakeliteLid', (0.14, 0.15, 0.18), roughness=0.36)
lbl_m = make_mat('JarLabel', (0.93, 0.94, 0.90), roughness=0.65)
profile = [
    (0.0, 0.0), (0.026, 0.0), (0.029, 0.004), (0.029, 0.064),
    (0.024, 0.072), (0.023, 0.080), (0.021, 0.080), (0.021, 0.070),
    (0.026, 0.062), (0.026, 0.004), (0.0, 0.004),
]
make_lathe('SolidJarBody', profile, clear_g, segs=32)
add_cyl('SolidJarLid', (0, 0, 0.083), 0.0255, 0.0255, 0.014, lid_m, segs=28)
add_cyl('SolidJarLabel', (0, 0, 0.034), 0.0294, 0.0294, 0.032, lbl_m, segs=32)
export_glb('solid_jar.glb')

# ---------- 8. Bunsen Burner (Cast iron base + brass collar + chrome chimney) ----------
reset_scene()
m_iron = make_mat('CastIron', (0.16, 0.18, 0.21), roughness=0.55, metallic=0.75)
m_brass = make_mat('BrassCollar', (0.82, 0.62, 0.22), roughness=0.26, metallic=0.92)
m_chrome = make_mat('ChromeTube', (0.86, 0.89, 0.92), roughness=0.16, metallic=0.95)
base_prof = [(0.0, 0.0), (0.044, 0.0), (0.044, 0.006), (0.038, 0.012), (0.014, 0.022), (0.010, 0.032), (0.0, 0.032)]
base = make_lathe('BunsenBase', base_prof, m_iron, segs=32)
bake_ao_into_object(base, (0.18, 0.20, 0.23), roughness=0.55, metallic=0.75, size=256, samples=12)
add_cyl('BunsenCollar', (0, 0, 0.044), 0.0095, 0.0095, 0.024, m_brass, segs=24)
add_cyl('BunsenBarrel', (0, 0, 0.098), 0.0072, 0.0072, 0.095, m_chrome, segs=24)
add_cyl('BunsenBarb', (0.026, 0, 0.022), 0.0045, 0.0038, 0.036, m_brass, segs=16, rot=(0, math.pi/2, 0))
export_glb('bunsen_burner.glb')

# ---------- 9. Iron Tripod + Ceramic Wire Gauze ----------
reset_scene()
m_iron = make_mat('TripodIron', (0.14, 0.15, 0.17), roughness=0.52, metallic=0.80)
m_gauze = make_mat('WireGauze', (0.48, 0.50, 0.52), roughness=0.45, metallic=0.85)
m_ceramic = make_mat('CeramicCenter', (0.90, 0.89, 0.86), roughness=0.78)
# Top ring (lathe torus-like)
ring_prof = [(0.050, 0.178), (0.062, 0.178), (0.062, 0.186), (0.050, 0.186), (0.050, 0.178)]
make_lathe('TripodRing', ring_prof, m_iron, segs=32)
# 3 splayed legs
for i in range(3):
    a = i * (2 * math.pi / 3)
    x_top, y_top = 0.055 * math.cos(a), 0.055 * math.sin(a)
    x_bot, y_bot = 0.082 * math.cos(a), 0.082 * math.sin(a)
    p0 = Vector((x_bot, y_bot, 0.0))
    p1 = Vector((x_top, y_top, 0.182))
    mid = (p0 + p1) * 0.5
    vec = p1 - p0
    q = Vector((0, 0, 1)).rotation_difference(vec.normalized())
    leg = add_cyl(f'TripodLeg_{i}', (0, 0, 0), 0.0045, 0.0045, vec.length, m_iron, segs=12)
    leg.rotation_mode = 'QUATERNION'
    leg.rotation_quaternion = q
    leg.location = mid
# Wire gauze square + ceramic center disc
add_box('WireGauze', (0, 0, 0.188), (0.135, 0.135, 0.0025), m_gauze, bevel=0.0005)
add_cyl('CeramicMat', (0, 0, 0.1898), 0.042, 0.042, 0.0018, m_ceramic, segs=24)
export_glb('tripod_gauze.glb')

print('[blender:props] All 9 interactive lab GLB models generated successfully!')
