"""
Blender 4.5 headless script: Model a richly detailed, bright Chemistry Laboratory Room
with dual UV channels:
  - UV0 ('UVMap'): true meter-scale world/box-projected UVs for razor-sharp repeating PBR textures
    (ceramic floor tiles + grout, wall plaster & tile wainscoting, birch wood grain, speckled epoxy,
    whiteboard notes, periodic table poster, safety cabinet GHS placard).
  - UV1 ('UV_AO'): packed non-overlapping atlas for Blender Cycles 0.65m Local Ambient Occlusion
    exported natively as glTF 2.0 `occlusionTexture` (`aoMap`).

Run: blender -b --factory-startup --python-exit-code 1 -P scripts/blender/build_room.py -- --samples 16 --size 2048
"""
import argparse
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
parser = argparse.ArgumentParser()
parser.add_argument('--samples', type=int, default=16)
parser.add_argument('--size', type=int, default=2048)
parser.add_argument('--out', type=str, default='public/models/lab_room.glb')
args = parser.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- Helpers ----------
def make_mat(name, color, roughness=0.5, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
    if emission is not None and emission_strength > 0:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat

def apply_box_uv(bm, scale=1.0):
    """Assign true meter-scale box-projected UV0 so repeating textures never stretch or blur."""
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)

def add_box(name, center, size, mat, bevel=0.0, collection=None, uv_scale=1.0):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (collection or scene.collection).objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    apply_box_uv(bm, scale=uv_scale)
    bm.to_mesh(mesh)
    bm.free()
    obj.data.materials.append(mat)
    if bevel > 0:
        for p in mesh.polygons:
            p.use_smooth = True
    return obj

def add_poster_quad(name, center, width, height, normal_axis, mat, collection=None):
    """Single crisp 0..1 UV-mapped poster/signage plane facing inward."""
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (collection or scene.collection).objects.link(obj)
    bm = bmesh.new()
    hw, hh = width / 2.0, height / 2.0
    cx, cy, cz = center
    if normal_axis == '-Y':  # Front teaching wall facing -Y into room
        verts = [
            bm.verts.new((cx - hw, cy, cz - hh)),
            bm.verts.new((cx + hw, cy, cz - hh)),
            bm.verts.new((cx + hw, cy, cz + hh)),
            bm.verts.new((cx - hw, cy, cz + hh)),
        ]
    elif normal_axis == '-X':  # Right wall / safety cabinet facing -X into room
        verts = [
            bm.verts.new((cx, cy + hw, cz - hh)),
            bm.verts.new((cx, cy - hw, cz - hh)),
            bm.verts.new((cx, cy - hw, cz + hh)),
            bm.verts.new((cx, cy + hw, cz + hh)),
        ]
    else:
        verts = [
            bm.verts.new((cx - hw, cy, cz - hh)),
            bm.verts.new((cx + hw, cy, cz - hh)),
            bm.verts.new((cx + hw, cy, cz + hh)),
            bm.verts.new((cx - hw, cy, cz + hh)),
        ]
    f = bm.faces.new(verts)
    uv_layer = bm.loops.layers.uv.verify()
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    bm.to_mesh(mesh)
    bm.free()
    obj.data.materials.append(mat)
    return obj

def add_cyl(name, center, radius, depth, mat, segs=24, rot=(0, 0, 0), collection=None):
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    (collection or scene.collection).objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=depth)
    rot_m = Euler(rot, 'XYZ').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=rot_m, verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    apply_box_uv(bm, scale=2.0)
    bm.to_mesh(mesh)
    bm.free()
    obj.data.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj

baked_col = bpy.data.collections.new('BakedStatic')
pbr_col = bpy.data.collections.new('DynamicPBR')
scene.collection.children.link(baked_col)
scene.collection.children.link(pbr_col)

# ---------- Named Materials (Three.js upgrades key named materials with crisp 1024px tiling PBR + bump maps!) ----------
m_floor = make_mat('Mat_LabFloorTiles', (0.82, 0.84, 0.86), roughness=0.38)
m_wall_upper = make_mat('Mat_LabWallPlaster', (0.91, 0.92, 0.93), roughness=0.80)
m_wall_lower = make_mat('Mat_LabWallTiles', (0.84, 0.88, 0.90), roughness=0.45)
m_accent_wall = make_mat('Mat_TeachingWall', (0.82, 0.88, 0.91), roughness=0.76)
m_ceiling = make_mat('Mat_CeilingAcoustic', (0.94, 0.95, 0.96), roughness=0.88)
m_baseboard = make_mat('Mat_Baseboard', (0.24, 0.28, 0.34), roughness=0.48)
m_epoxy = make_mat('Mat_EpoxyBench', (0.14, 0.17, 0.21), roughness=0.32)
m_shelf = make_mat('Mat_EpoxyShelf', (0.18, 0.22, 0.27), roughness=0.34)
m_wood = make_mat('Mat_BirchWood', (0.76, 0.60, 0.41), roughness=0.46)
m_wood_trim = make_mat('Mat_BirchTrim', (0.64, 0.48, 0.31), roughness=0.48)
m_drawer_white = make_mat('Mat_DrawerWhite', (0.92, 0.94, 0.96), roughness=0.36)
m_safety_yellow = make_mat('Mat_SafetyYellow', (0.92, 0.72, 0.10), roughness=0.36)
m_hood_body = make_mat('Mat_FumeHoodBody', (0.88, 0.90, 0.93), roughness=0.38)
m_hood_inner = make_mat('Mat_FumeHoodInner', (0.76, 0.80, 0.84), roughness=0.52)
m_hood_panel = make_mat('Mat_FumeControlPanel', (0.14, 0.17, 0.22), roughness=0.38)
m_stool_seat = make_mat('Mat_StoolSeat', (0.20, 0.25, 0.32), roughness=0.42)
m_sink_ceramic = make_mat('Mat_CeramicSink', (0.92, 0.94, 0.96), roughness=0.22)
m_sink_basin = make_mat('Mat_SinkBasin', (0.22, 0.26, 0.31), roughness=0.32)
m_poster_frame = make_mat('Mat_FrameDark', (0.16, 0.19, 0.24), roughness=0.40)

# Dedicated 0..1 artwork surfaces (populated with crisp 1024px Canvas graphics in Three.js!)
m_whiteboard_art = make_mat('Mat_Art_Whiteboard', (0.96, 0.97, 0.98), roughness=0.20)
m_periodic_art = make_mat('Mat_Art_PeriodicTable', (0.94, 0.96, 0.98), roughness=0.45)
m_safety_art = make_mat('Mat_Art_SafetySign', (0.95, 0.80, 0.15), roughness=0.35)
m_clock_art = make_mat('Mat_Art_WallClock', (0.96, 0.97, 0.98), roughness=0.30)

# Dynamic PBR metals, indicator LEDs & glass
m_chrome = make_mat('Mat_Chrome', (0.90, 0.92, 0.95), roughness=0.14, metallic=0.92)
m_aluminum = make_mat('Mat_Aluminum', (0.76, 0.80, 0.84), roughness=0.26, metallic=0.82)
m_brass = make_mat('Mat_Brass', (0.86, 0.68, 0.28), roughness=0.24, metallic=0.90)
m_glass = make_mat('Mat_ClearGlass', (0.88, 0.95, 0.99), roughness=0.06, alpha=0.24)
m_led = make_mat('Mat_LEDLight', (1.0, 0.99, 0.97), roughness=0.2, emission=(1.0, 0.99, 0.96), emission_strength=2.2)
m_led_green = make_mat('Mat_LEDGreen', (0.1, 0.9, 0.4), roughness=0.2, emission=(0.15, 0.95, 0.45), emission_strength=2.5)
m_led_red = make_mat('Mat_LEDRed', (0.95, 0.2, 0.2), roughness=0.2, emission=(0.95, 0.2, 0.2), emission_strength=2.2)
m_window_sky = make_mat('Mat_WindowSky', (0.82, 0.92, 1.0), roughness=0.1, emission=(0.82, 0.92, 1.0), emission_strength=1.8)

# ---------- 1. Room Architecture (8.4m W x 7.2m D x 3.2m H) ----------
W, D, H = 8.4, 7.2, 3.2
add_box('Floor', (0, 0, -0.05), (W, D, 0.10), m_floor, collection=baked_col)
add_box('Ceiling', (0, 0, H + 0.05), (W, D, 0.10), m_ceiling, collection=baked_col)

# Ceiling acoustic aluminum T-bar grid
for gx in (-3.0, -1.5, 0.0, 1.5, 3.0):
    add_box(f'CeilGridX_{gx}', (gx, 0, H - 0.008), (0.025, D, 0.016), m_aluminum, collection=pbr_col)
for gy in (-2.4, -1.2, 0.0, 1.2, 2.4):
    add_box(f'CeilGridY_{gy}', (0, gy, H - 0.008), (W, 0.025, 0.016), m_aluminum, collection=pbr_col)

# Front (+Y) teaching wall, Back (-Y), Right (+X) with ceramic wainscot lower half + wood chair rail
add_box('WallFrontUpper', (0, D/2 + 0.08, 2.15), (W + 0.2, 0.16, 2.10), m_accent_wall, collection=baked_col)
add_box('WallFrontLower', (0, D/2 + 0.08, 0.55), (W + 0.2, 0.16, 1.10), m_wall_lower, collection=baked_col)
add_box('WallBackUpper', (0, -D/2 - 0.08, 2.15), (W + 0.2, 0.16, 2.10), m_wall_upper, collection=baked_col)
add_box('WallBackLower', (0, -D/2 - 0.08, 0.55), (W + 0.2, 0.16, 1.10), m_wall_lower, collection=baked_col)
add_box('WallRightUpper', (W/2 + 0.08, 0, 2.15), (0.16, D + 0.2, 2.10), m_wall_upper, collection=baked_col)
add_box('WallRightLower', (W/2 + 0.08, 0, 0.55), (0.16, D + 0.2, 1.10), m_wall_lower, collection=baked_col)

# Wood chair rails separating ceramic lower tiles from plaster upper walls
add_box('RailFront', (0, D/2 - 0.015, 1.10), (W, 0.035, 0.05), m_wood_trim, bevel=0.004, collection=baked_col)
add_box('RailBack', (0, -D/2 + 0.015, 1.10), (W, 0.035, 0.05), m_wood_trim, bevel=0.004, collection=baked_col)
add_box('RailRight', (W/2 - 0.015, 0, 1.10), (0.035, D, 0.05), m_wood_trim, bevel=0.004, collection=baked_col)

# Left wall with 2 large daylight windows & sill
add_box('WallLeftBottom', (-W/2 - 0.08, 0, 0.50), (0.16, D, 1.0), m_wall_lower, collection=baked_col)
add_box('WallLeftTop', (-W/2 - 0.08, 0, 2.95), (0.16, D, 0.50), m_wall_upper, collection=baked_col)
add_box('WallLeftPillar1', (-W/2 - 0.08, -2.95, 1.85), (0.16, 1.3, 1.7), m_wall_upper, collection=baked_col)
add_box('WallLeftPillarMid', (-W/2 - 0.08, 0.0, 1.85), (0.16, 0.7, 1.7), m_wall_upper, collection=baked_col)
add_box('WallLeftPillar2', (-W/2 - 0.08, 2.95, 1.85), (0.16, 1.3, 1.7), m_wall_upper, collection=baked_col)

for wy in (-1.35, 1.35):
    add_box(f'WinSill_{wy}', (-W/2 + 0.05, wy, 1.01), (0.22, 2.04, 0.04), m_drawer_white, bevel=0.004, collection=baked_col)
    add_box(f'WinFrameT_{wy}', (-W/2 + 0.01, wy, 2.68), (0.08, 2.04, 0.05), m_aluminum, collection=pbr_col)
    add_box(f'WinFrameB_{wy}', (-W/2 + 0.01, wy, 1.04), (0.08, 2.04, 0.05), m_aluminum, collection=pbr_col)
    add_box(f'WinMullionV_{wy}', (-W/2 + 0.01, wy, 1.86), (0.06, 0.04, 1.66), m_aluminum, collection=pbr_col)
    add_box(f'WinMullionH_{wy}', (-W/2 + 0.01, wy, 2.15), (0.05, 2.00, 0.035), m_aluminum, collection=pbr_col)
    add_box(f'WinSky_{wy}', (-W/2 - 0.14, wy, 1.86), (0.02, 1.98, 1.64), m_window_sky, collection=pbr_col)

# Baseboards
add_box('BaseFront', (0, D/2 - 0.015, 0.055), (W, 0.03, 0.11), m_baseboard, collection=baked_col)
add_box('BaseBack', (0, -D/2 + 0.015, 0.055), (W, 0.03, 0.11), m_baseboard, collection=baked_col)
add_box('BaseRight', (W/2 - 0.015, 0, 0.055), (0.03, D, 0.11), m_baseboard, collection=baked_col)
add_box('BaseLeft', (-W/2 + 0.015, 0, 0.055), (0.03, D, 0.11), m_baseboard, collection=baked_col)

# Ceiling LED Panels (2 rows x 3 cols)
for lx in (-2.2, 0.0, 2.2):
    for ly in (-1.5, 1.5):
        add_box(f'LEDFrame_{lx}_{ly}', (lx, ly, H - 0.018), (1.24, 0.64, 0.032), m_aluminum, collection=pbr_col)
        add_box(f'LEDPanel_{lx}_{ly}', (lx, ly, H - 0.035), (1.16, 0.56, 0.01), m_led, collection=pbr_col)

# Teaching Wall: Whiteboard (with crisp artwork quad!), Periodic Table Poster, & Wall Clock
add_box('WhiteboardFrame', (-0.55, D/2 - 0.02, 1.72), (2.96, 0.04, 1.28), m_aluminum, bevel=0.004, collection=pbr_col)
add_poster_quad('WhiteboardArt', (-0.55, D/2 - 0.044, 1.72), 2.86, 1.18, '-Y', m_whiteboard_art, collection=pbr_col)
add_box('WhiteboardTray', (-0.55, D/2 - 0.08, 1.07), (1.6, 0.08, 0.02), m_aluminum, collection=pbr_col)
# Whiteboard markers on tray
add_cyl('MarkerBlue', (-0.85, D/2 - 0.08, 1.09), 0.008, 0.13, m_poster_frame, segs=12, rot=(0, math.pi/2, 0), collection=pbr_col)
add_cyl('MarkerRed', (-0.65, D/2 - 0.08, 1.09), 0.008, 0.13, m_led_red, segs=12, rot=(0, math.pi/2, 0), collection=pbr_col)

add_box('PeriodicFrame', (-3.05, D/2 - 0.02, 1.74), (1.42, 0.038, 0.96), m_poster_frame, bevel=0.004, collection=baked_col)
add_poster_quad('PeriodicArt', (-3.05, D/2 - 0.042, 1.74), 1.34, 0.88, '-Y', m_periodic_art, collection=pbr_col)

# Wall Clock above whiteboard
add_cyl('ClockRim', (-0.55, D/2 - 0.025, 2.66), 0.17, 0.04, m_poster_frame, segs=32, rot=(math.pi/2, 0, 0), collection=pbr_col)
add_poster_quad('ClockFace', (-0.55, D/2 - 0.047, 2.66), 0.30, 0.30, '-Y', m_clock_art, collection=pbr_col)

# ---------- 2. Central Island Lab Bench (3.4m x 1.2m, top at Z=0.90m) ----------
BW, BD, BH = 3.4, 1.2, 0.90
add_box('BenchTop', (0, 0, BH - 0.0225), (BW, BD, 0.045), m_epoxy, bevel=0.005, collection=baked_col)
add_box('BenchPlinth', (0, 0, 0.05), (BW - 0.16, BD - 0.18, 0.10), m_baseboard, collection=baked_col)
add_box('BenchBody', (0, 0, 0.475), (BW - 0.12, BD - 0.10, 0.76), m_wood, bevel=0.003, collection=baked_col)

for side in (-1, 1):
    y_face = side * ((BD - 0.10) / 2 + 0.012)
    y_handle = side * ((BD - 0.10) / 2 + 0.036)
    for col_i in range(4):
        cx = -1.125 + col_i * 0.75
        add_box(f'Drawer_{side}_{col_i}', (cx, y_face, 0.74), (0.68, 0.022, 0.16), m_drawer_white, bevel=0.003, collection=baked_col)
        add_cyl(f'DrawerPull_{side}_{col_i}', (cx, y_handle, 0.74), 0.006, 0.14, m_chrome, segs=12, rot=(0, math.pi/2, 0), collection=pbr_col)
        add_box(f'Door_{side}_{col_i}', (cx, y_face, 0.37), (0.68, 0.022, 0.52), m_wood_trim, bevel=0.003, collection=baked_col)
        add_cyl(f'DoorPull_{side}_{col_i}', (cx + 0.24, y_handle, 0.52), 0.006, 0.12, m_chrome, segs=12, rot=(0, 0, 0), collection=pbr_col)

# Upper Central Reagent Shelf Rack (lowered guard rails at +0.017m + dual power outlet boxes on spine)
for ux in (-0.90, 0.22, 1.32):
    add_box(f'RackUpright_{ux}', (ux, 0, 1.24), (0.048, 0.064, 0.68), m_aluminum, bevel=0.003, collection=pbr_col)
    # Electrical duplex outlet box at base of each upright
    add_box(f'OutletBox_{ux}', (ux, -0.042, BH + 0.06), (0.075, 0.024, 0.055), m_drawer_white, bevel=0.002, collection=baked_col)
    add_box(f'OutletSlot_{ux}', (ux, -0.055, BH + 0.06), (0.048, 0.005, 0.026), m_baseboard, collection=baked_col)

for sz in (1.22, 1.48):
    add_box(f'RackShelf_{sz}', (0.21, 0, sz), (2.34, 0.32, 0.026), m_shelf, bevel=0.003, collection=baked_col)
    for ry in (-0.148, 0.148):
        add_cyl(f'RackRail_{sz}_{ry}', (0.21, ry, sz + 0.017), 0.004, 2.30, m_chrome, segs=10, rot=(0, math.pi/2, 0), collection=pbr_col)

# Integrated Lab Sink & Chrome Gooseneck Faucet + Drain + Hot/Cold Knobs
add_box('SinkRim', (-1.36, 0, BH + 0.006), (0.46, 0.42, 0.016), m_sink_ceramic, bevel=0.004, collection=baked_col)
add_box('SinkBasin', (-1.36, 0, BH - 0.008), (0.38, 0.34, 0.018), m_sink_basin, collection=baked_col)
add_cyl('SinkDrain', (-1.36, 0, BH + 0.002), 0.022, 0.004, m_chrome, segs=16, collection=pbr_col)
add_cyl('FaucetBase', (-1.36, 0.24, BH + 0.02), 0.022, 0.04, m_chrome, segs=16, collection=pbr_col)
add_cyl('FaucetStem', (-1.36, 0.24, BH + 0.16), 0.011, 0.26, m_chrome, segs=16, collection=pbr_col)
add_cyl('FaucetArm', (-1.36, 0.16, BH + 0.28), 0.010, 0.16, m_chrome, segs=14, rot=(math.pi/2, 0, 0), collection=pbr_col)
add_cyl('FaucetSpout', (-1.36, 0.08, BH + 0.24), 0.009, 0.08, m_chrome, segs=14, collection=pbr_col)
add_cyl('FaucetKnobL', (-1.44, 0.24, BH + 0.028), 0.014, 0.025, m_chrome, segs=14, collection=pbr_col)
add_cyl('FaucetKnobR', (-1.28, 0.24, BH + 0.028), 0.014, 0.025, m_chrome, segs=14, collection=pbr_col)

# Brass Gas Turrets
for gx in (-0.55, 0.65):
    add_cyl(f'GasTurret_{gx}', (gx, 0.20, BH + 0.04), 0.018, 0.08, m_brass, segs=16, collection=pbr_col)
    add_cyl(f'GasNozzle_{gx}', (gx, 0.25, BH + 0.06), 0.007, 0.08, m_brass, segs=12, rot=(math.pi/2, 0, 0), collection=pbr_col)

# ---------- 3. Fume Hood (Tủ hút khí độc) at Back-Right (+X=2.4, +Y=2.95) ----------
FX, FY = 2.4, 2.95
add_box('HoodBase', (FX, FY, 0.44), (1.76, 0.90, 0.88), m_hood_body, bevel=0.004, collection=baked_col)
add_box('HoodDoorL', (FX - 0.42, FY - 0.46, 0.44), (0.80, 0.02, 0.76), m_drawer_white, bevel=0.003, collection=baked_col)
add_box('HoodDoorR', (FX + 0.42, FY - 0.46, 0.44), (0.80, 0.02, 0.76), m_drawer_white, bevel=0.003, collection=baked_col)
add_cyl('HoodPullL', (FX - 0.08, FY - 0.48, 0.56), 0.006, 0.14, m_chrome, segs=12, collection=pbr_col)
add_cyl('HoodPullR', (FX + 0.08, FY - 0.48, 0.56), 0.006, 0.14, m_chrome, segs=12, collection=pbr_col)
add_box('HoodDeck', (FX, FY, 0.90), (1.80, 0.94, 0.045), m_epoxy, bevel=0.004, collection=baked_col)
add_box('HoodSideL', (FX - 0.84, FY, 1.68), (0.12, 0.90, 1.52), m_hood_body, bevel=0.003, collection=baked_col)
add_box('HoodSideR', (FX + 0.84, FY, 1.68), (0.12, 0.90, 1.52), m_hood_body, bevel=0.003, collection=baked_col)
add_box('HoodBack', (FX, FY + 0.40, 1.68), (1.60, 0.10, 1.52), m_hood_inner, collection=baked_col)
add_box('HoodHeader', (FX, FY, 2.38), (1.80, 0.92, 0.34), m_hood_body, bevel=0.004, collection=baked_col)
# Control panel with illuminated status switches on right post of fume hood
add_box('HoodCtrlPanel', (FX + 0.84, FY - 0.46, 1.32), (0.09, 0.02, 0.24), m_hood_panel, bevel=0.002, collection=baked_col)
add_box('HoodSwitch1', (FX + 0.84, FY - 0.475, 1.38), (0.032, 0.01, 0.022), m_led_green, collection=pbr_col)
add_box('HoodSwitch2', (FX + 0.84, FY - 0.475, 1.33), (0.032, 0.01, 0.022), m_led_red, collection=pbr_col)
add_box('HoodDuct', (FX, FY + 0.12, 2.86), (0.42, 0.42, 0.66), m_aluminum, collection=pbr_col)
add_box('HoodLED', (FX, FY - 0.12, 2.20), (1.35, 0.08, 0.02), m_led, collection=pbr_col)
add_box('HoodSashGlass', (FX, FY - 0.42, 1.80), (1.56, 0.012, 0.72), m_glass, collection=pbr_col)
add_box('HoodSashBar', (FX, FY - 0.43, 1.44), (1.58, 0.032, 0.04), m_aluminum, collection=pbr_col)

# ---------- 4. Yellow Chemical Safety Cabinet (+X=3.75, Y=-0.4) with GHS Warning Placard ----------
SX, SY = 3.75, -0.4
add_box('SafetyCabBody', (SX, SY, 0.92), (0.62, 1.15, 1.84), m_safety_yellow, bevel=0.006, collection=baked_col)
add_box('SafetyCabDoor1', (SX - 0.315, SY - 0.27, 0.92), (0.02, 0.52, 1.72), m_safety_yellow, bevel=0.003, collection=baked_col)
add_box('SafetyCabDoor2', (SX - 0.315, SY + 0.27, 0.92), (0.02, 0.52, 1.72), m_safety_yellow, bevel=0.003, collection=baked_col)
add_box('SafetyCabHandle1', (SX - 0.335, SY - 0.04, 0.96), (0.02, 0.03, 0.16), m_baseboard, collection=baked_col)
add_box('SafetyCabHandle2', (SX - 0.335, SY + 0.04, 0.96), (0.02, 0.03, 0.16), m_baseboard, collection=baked_col)
add_poster_quad('SafetyPlacard', (SX - 0.332, SY, 1.38), 0.72, 0.32, '-X', m_safety_art, collection=pbr_col)

# ---------- 5. Lab Stools (4 stools around bench) ----------
stool_positions = [(-0.85, -0.96), (0.55, -0.96), (-0.85, 0.96), (0.55, 0.96)]
for idx, (stx, sty) in enumerate(stool_positions):
    add_cyl(f'StoolSeat_{idx}', (stx, sty, 0.62), 0.175, 0.045, m_stool_seat, segs=24, collection=baked_col)
    add_cyl(f'StoolStem_{idx}', (stx, sty, 0.33), 0.022, 0.56, m_chrome, segs=16, collection=pbr_col)
    add_cyl(f'StoolBase_{idx}', (stx, sty, 0.03), 0.22, 0.025, m_chrome, segs=20, collection=pbr_col)
    add_cyl(f'StoolRing_{idx}', (stx, sty, 0.22), 0.16, 0.012, m_chrome, segs=20, collection=pbr_col)

# ---------- 6. Dual-UV Bake: Keep UV0 ('UVMap') for crisp meter-scale tiling, create UV1 ('UV_AO') for Cycles Local AO ----------
print(f'[blender:room] Joining {len(baked_col.objects)} static meshes (preserving UV0 meter-scale tiling)...')
bpy.ops.object.select_all(action='DESELECT')
baked_objs = list(baked_col.objects)
for o in baked_objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = baked_objs[0]
bpy.ops.object.join()
room_baked = bpy.context.view_layer.objects.active
room_baked.name = 'LabRoom_CyclesBaked'

# Add second UV map ('UV_AO') for non-overlapping Cycles AO atlas while keeping UV0 intact!
uv_ao = room_baked.data.uv_layers.new(name='UV_AO')
room_baked.data.uv_layers.active = uv_ao
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006)
bpy.ops.object.mode_set(mode='OBJECT')

img_size = args.size
ao_img = bpy.data.images.new('LabRoom_LocalAO', width=img_size, height=img_size, alpha=False)
ao_img.colorspace_settings.name = 'Non-Color'

orig_mats = [slot.material for slot in room_baked.material_slots]
ao_bake_mat = bpy.data.materials.new('TempLocalAOBake')
ao_bake_mat.use_nodes = True
bnt = ao_bake_mat.node_tree
bnt.nodes.clear()
out_n = bnt.nodes.new('ShaderNodeOutputMaterial')
emit_n = bnt.nodes.new('ShaderNodeEmission')
ao_n = bnt.nodes.new('ShaderNodeAmbientOcclusion')
ao_n.samples = 16
ao_n.inputs['Distance'].default_value = 0.65
tex_bake = bnt.nodes.new('ShaderNodeTexImage')
tex_bake.image = ao_img
tex_bake.select = True
bnt.nodes.active = tex_bake
bnt.links.new(ao_n.outputs['AO'], emit_n.inputs['Color'])
bnt.links.new(emit_n.outputs['Emission'], out_n.inputs['Surface'])

for i in range(len(room_baked.material_slots)):
    room_baked.material_slots[i].material = ao_bake_mat

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = args.samples
scene.cycles.use_adaptive_sampling = True
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.render.bake.margin = 8
scene.render.bake.margin_type = 'ADJACENT_FACES'

print(f'[blender:room] Baking local Cycles AO (0.65m) into UV1 (UV_AO) at {img_size}x{img_size}, {args.samples} samples...')
bpy.ops.object.select_all(action='DESELECT')
room_baked.select_set(True)
bpy.context.view_layer.objects.active = room_baked
bpy.ops.object.bake(type='EMIT')

# Official glTF Material Output group for native glTF 2.0 occlusionTexture referencing UV1 ('UV_AO')!
gltf_group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
gltf_group.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')

# Make UV0 the active render UV, and bind UV1 ('UV_AO') explicitly to the Occlusion texture node
room_baked.data.uv_layers.active_index = 0

for i, mat in enumerate(orig_mats):
    room_baked.material_slots[i].material = mat
    if not mat or not mat.use_nodes:
        continue
    nt = mat.node_tree
    uv_node = nt.nodes.new('ShaderNodeUVMap')
    uv_node.uv_map = 'UV_AO'
    ao_tex = nt.nodes.new('ShaderNodeTexImage')
    ao_tex.image = ao_img
    gltf_out = nt.nodes.new('ShaderNodeGroup')
    gltf_out.node_tree = gltf_group
    nt.links.new(uv_node.outputs['UV'], ao_tex.inputs['Vector'])
    nt.links.new(ao_tex.outputs['Color'], gltf_out.inputs['Occlusion'])

bpy.data.materials.remove(ao_bake_mat)

os.makedirs(os.path.dirname(args.out), exist_ok=True)
print(f'[blender:room] Exporting dual-UV Draco-compressed GLB -> {args.out}')
bpy.ops.export_scene.gltf(
    filepath=args.out,
    export_format='GLB',
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_image_format='WEBP',
    export_image_quality=88,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_draco_position_quantization=14,
    export_draco_normal_quantization=10,
    export_draco_texcoord_quantization=12,
)
print(f'[blender:room] Done! Size: {os.path.getsize(args.out) / 1024:.1f} KB')
