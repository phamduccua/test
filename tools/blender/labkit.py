"""Hàm dựng hình dùng chung cho build_room.py / build_props.py / build_backdrop.py.
Mọi toạ độ truyền vào theo hệ Three.js (x phải, y lên, z về phía người xem), đơn vị mét;
`to_obj` tự xoay sang hệ Z-up của Blender. UV0 chiếu hộp theo mét để texture lặp không bị kéo giãn."""
import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

THREE_TO_BLENDER = Matrix.Rotation(math.pi / 2, 4, 'X')


def script_args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def make_mat(name, color, roughness=0.5, metallic=0.0, emission=0.0, alpha=1.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    b = mat.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = roughness
    b.inputs['Metallic'].default_value = metallic
    b.inputs['Alpha'].default_value = alpha
    if emission > 0:
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = emission
    return mat


def box_uv(bm):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for l in f.loops:
            c = l.vert.co
            if ay >= ax and ay >= az:
                l[uv].uv = (c.x, c.z)
            elif ax >= az:
                l[uv].uv = (c.z, c.y)
            else:
                l[uv].uv = (c.x, c.y)


def to_obj(bm, name, mat, col, smooth=False, uv=True):
    bm.normal_update()
    if uv:
        box_uv(bm)
    bm.transform(THREE_TO_BLENDER)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    me.materials.append(mat)
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(38))
    return ob


def box(name, c, s, mat, col, bevel=0.0, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(s), verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    if rot:
        bm.transform(Euler(rot).to_matrix().to_4x4())
    bm.transform(Matrix.Translation(c))
    return to_obj(bm, name, mat, col, smooth=bevel > 0)


def cyl(name, p0, p1, r, mat, col, segs=16, r1=None):
    """Trụ/nón nối p0 -> p1."""
    p0, p1 = Vector(p0), Vector(p1)
    v = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r, radius2=r if r1 is None else r1, depth=v.length)
    q = Vector((0, 0, 1)).rotation_difference(v.normalized())
    bm.transform(Matrix.Translation((p0 + p1) / 2) @ q.to_matrix().to_4x4())
    return to_obj(bm, name, mat, col, smooth=True)


def tube(name, pts, r, mat, col, segs=12):
    """Ống tròn uốn theo đường gấp khúc (vòi nước, tay cầm...)."""
    pts = [Vector(p) for p in pts]
    bm = bmesh.new()
    rings = []
    ref = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if ref is None:
            ref = t.orthogonal().normalized()
        ref = (ref - t * ref.dot(t)).normalized()
        b = t.cross(ref)
        rings.append([bm.verts.new(p + (ref * math.cos(a) + b * math.sin(a)) * r)
                      for a in (2 * math.pi * k / segs for k in range(segs))])
    for a, b in zip(rings, rings[1:]):
        for k in range(segs):
            bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return to_obj(bm, name, mat, col, smooth=True)


def lathe(name, profile, mat, col, at=(0, 0, 0), segs=32, closed=False):
    """Khối tròn xoay quanh trục y từ [(r, y), ...]. Biên dạng đi vòng ngoài rồi vào trong (vỏ có bề dày)."""
    bm = bmesh.new()
    rings = []
    for r, y in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, y, 0))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segs), y, r * math.sin(2 * math.pi * i / segs)))
                          for i in range(segs)])
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for i in range(segs):
            j = (i + 1) % segs
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], b[0], a[j]))
            else:
                bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.transform(Matrix.Translation(at))
    return to_obj(bm, name, mat, col, smooth=True)


def torus(name, at, R, r, mat, col, segs=40, rs=10, flat=1.0):
    prof = [(R + r * math.cos(a), r * flat * math.sin(a)) for a in (2 * math.pi * k / rs for k in range(rs))]
    return lathe(name, prof, mat, col, at, segs, closed=True)


def sphere(name, c, r, mat, col, scale=(1, 1, 1), seg=16):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=r)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    bm.transform(Matrix.Translation(c))
    return to_obj(bm, name, mat, col, smooth=True)


def octagon(w, d, cut):
    a, b = w / 2, d / 2
    return [(-a + cut, b), (a - cut, b), (a, b - cut), (a, -b + cut), (a - cut, -b), (-a + cut, -b), (-a, -b + cut), (-a, b - cut)]


def prism(name, poly, x, z, y0, y1, mat, col, bevel=0.0, hole=None):
    """Lăng trụ đứng từ đa giác (x,z); `hole`=(x0,x1,z0,z1) khoét lỗ chữ nhật (lòng chậu rửa)."""
    bm = bmesh.new()
    top = [bm.verts.new((px + x, y1, pz + z)) for px, pz in poly]
    bot = [bm.verts.new((px + x, y0, pz + z)) for px, pz in poly]
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))
    bm.faces.new(top)
    bm.faces.new(bot[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if hole:
        x0, x1, z0, z1 = hole
        for co, no in (((x0, 0, 0), (1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, 0, z0), (0, 0, 1)), ((0, 0, z1), (0, 0, 1))):
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
        kill = [f for f in bm.faces if abs(f.normal.y) > 0.9
                and x0 < f.calc_center_median().x < x1 and z0 < f.calc_center_median().z < z1]
        bmesh.ops.delete(bm, geom=kill, context='FACES')
    if bevel:
        eds = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > 0.5
               and any(f.normal.y > 0.9 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=eds, offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
    return to_obj(bm, name, mat, col, smooth=bevel > 0)


def quad(name, c, w, h, face, mat, col):
    """Tấm tranh UV 0..1. face: '+z' '-z' '+x' '-x' là hướng nhìn thấy mặt tranh."""
    c = Vector(c)
    right = {'+z': (1, 0, 0), '-z': (-1, 0, 0), '+x': (0, 0, -1), '-x': (0, 0, 1)}[face]
    r, u = Vector(right) * w / 2, Vector((0, h / 2, 0))
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(p) for p in (c - r - u, c + r - u, c + r + u, c - r + u)])
    uv = bm.loops.layers.uv.verify()
    for l, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = t
    return to_obj(bm, name, mat, col, uv=False)


def text3d(name, body, c, size, depth, mat, col, font):
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = body
    cu.font = bpy.data.fonts.load(font, check_existing=True)
    cu.size = size
    cu.extrude = depth / 2
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.resolution_u = 3
    tmp = bpy.data.objects.new(name + '_c', cu)
    col.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.transform(Matrix.Translation(c))
    return to_obj(bm, name, mat, col)


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def unwrap_bake_uv(ob, margin):
    """UV1: atlas không chồng lấn dành cho AO / lightmap (UV0 giữ nguyên cho texture lặp)."""
    lay = ob.data.uv_layers.new(name='UV_Bake')
    ob.data.uv_layers.active = lay
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin, margin_method='FRACTION')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=margin, margin_method='FRACTION', shape_method='AABB', rotate=True, rotate_method='AXIS_ALIGNED')
    bpy.ops.object.mode_set(mode='OBJECT')


def cycles(samples):
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = False
    s.render.bake.margin = 6
    s.render.bake.margin_type = 'ADJACENT_FACES'


def set_bake_target(ob, img):
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.get('BakeTarget') or nt.nodes.new('ShaderNodeTexImage')
        n.name = 'BakeTarget'
        n.image = img
        nt.nodes.active = n


def clear_bake_target(ob):
    for slot in ob.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.get('BakeTarget')
        if n:
            nt.nodes.remove(n)


def bake_ao(ob, size, samples, distance):
    """Nướng AO cục bộ (khe, góc, gầm) bằng Cycles vào UV_Bake."""
    img = bpy.data.images.new(ob.name + '_AO', size, size, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('AOBake')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, em, ao = (nt.nodes.new(t) for t in ('ShaderNodeOutputMaterial', 'ShaderNodeEmission', 'ShaderNodeAmbientOcclusion'))
    ao.samples = 16
    ao.inputs['Distance'].default_value = distance
    nt.links.new(ao.outputs['AO'], em.inputs['Color'])
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    keep = [s.material for s in ob.material_slots]
    for s in ob.material_slots:
        s.material = m
    set_bake_target(ob, img)
    cycles(samples)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='EMIT')
    for s, k in zip(ob.material_slots, keep):
        s.material = k
    bpy.data.materials.remove(m)
    return img


def attach_ao(ob, img):
    """Gắn AO vào occlusionTexture (UV1) đúng chuẩn glTF 2.0."""
    g = bpy.data.node_groups.get('glTF Material Output')
    if not g:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    ob.data.uv_layers.active_index = 0
    ob.data.uv_layers[0].active_render = True
    for s in ob.material_slots:
        nt = s.material.node_tree
        uv, tex, out = (nt.nodes.new(t) for t in ('ShaderNodeUVMap', 'ShaderNodeTexImage', 'ShaderNodeGroup'))
        uv.uv_map = 'UV_Bake'
        tex.image = img
        out.node_tree = g
        nt.links.new(uv.outputs[0], tex.inputs[0])
        nt.links.new(tex.outputs[0], out.inputs['Occlusion'])


def export_glb(path, objs, quality=88):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
        export_image_format='WEBP', export_image_quality=quality,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16, export_draco_normal_quantization=10, export_draco_texcoord_quantization=14)
    print(f'[blender] {path}: {os.path.getsize(path) / 1024:.0f} KB', flush=True)


def build_stool(col, x=0.0, z=0.0, turn=0.0, seat=0.66):
    """Ghế xoay phòng lab: nệm da xanh navy, trụ đen, vòng gác chân mạ crôm, đế 5 nhánh."""
    leather = make_mat('Mat_StoolLeather', (0.018, 0.028, 0.075), 0.42)
    black = make_mat('Mat_BlackPlastic', (0.022, 0.023, 0.026), 0.42)
    chrome = make_mat('Mat_Chrome', (0.8, 0.82, 0.85), 0.16, 1.0)
    o = []
    s = seat
    o.append(lathe('Seat', [(0, s - .075), (.155, s - .075), (.178, s - .066), (.186, s - .045), (.186, s - .025), (.176, s - .006), (.15, s), (0, s)], leather, col, (x, 0, z), 36))
    o.append(torus('SeatPiping', (x, s - .064, z), .178, .005, black, col, 36, 6))
    o.append(cyl('Post', (x, .1, z), (x, s - .07, z), .021, black, col))
    o.append(cyl('Sleeve', (x, .1, z), (x, .34, z), .033, black, col))
    o.append(torus('FootRing', (x, .27, z), .185, .009, chrome, col, 40, 8))
    lever = turn + .5
    o.append(cyl('Lever', (x, s - .09, z), (x + .2 * math.cos(lever), s - .1, z + .2 * math.sin(lever)), .006, black, col, 8))
    for k in range(5):
        a = turn + k * 2 * math.pi / 5
        ca, sa = math.cos(a), math.sin(a)
        o.append(cyl('Leg', (x + .02 * ca, .125, z + .02 * sa), (x + .27 * ca, .06, z + .27 * sa), .026, black, col, 10, .016))
        o.append(cyl('Glide', (x + .265 * ca, 0, z + .265 * sa), (x + .265 * ca, .06, z + .265 * sa), .022, black, col, 12, .014))
        if k % 2 == 0 or k == 3:
            o.append(cyl('Spoke', (x, .3, z), (x + .185 * ca, .27, z + .185 * sa), .006, chrome, col, 8))
    return o


TURRET_TILT = math.radians(15)


def build_microscope(col):
    """Kính hiển vi hai mắt. Gốc ở tâm đế, thị kính quay về +z (phía người ngồi).

    Trả về (parts, pivots): từng cụm chuyển động riêng, và khung toạ độ mà cụm đó xoay quanh
    (mâm vật kính và núm dời lam quanh trục y, hai ốc chỉnh quanh trục x). src/lab/bio/ScopeMotion.ts dùng các khung này."""
    shell = make_mat('Mat_ScopeShell', (.78, .78, .76), .32)
    black = make_mat('Mat_BlackPlastic', (.022, .023, .026), .42)
    chrome = make_mat('Mat_Chrome', (.8, .82, .85), .16, 1.0)
    white = make_mat('Mat_ScopeMark', (.85, .85, .82), .5)
    lens = make_mat('Mat_Lens', (.02, .03, .06), .05)
    ring = [make_mat(f'Mat_Ring{i}', c, .4) for i, c in enumerate(((.03, .2, .6), (.75, .5, .03), (.55, .04, .03)))]   # quy ước: 40x lam, 10x vàng, 4x đỏ
    o, stage, holder, coarse, fine, turret = [], [], [], [], [], []
    foot = [(-.075, .105), (.075, .105), (.085, .06), (.062, -.1), (-.062, -.1), (-.085, .06)]
    o.append(prism('Foot', foot, 0, 0, .006, .045, shell, col, .008))
    for x, z in ((-.06, .08), (.06, .08), (-.045, -.08), (.045, -.08)):
        o.append(cyl('Pad', (x, 0, z), (x, .008, z), .011, black, col))
    o.append(lathe('Lamp', [(0, .062), (.017, .062), (.021, .058), (.024, .045), (0, .045)], black, col, (0, 0, .02), 32))
    o.append(lathe('LampLens', [(0, .0645), (.009, .064), (.015, .0622), (0, .0622)], lens, col, (0, 0, .02), 28))
    # Thân cong: xếp các đốt dọc theo cung
    pts = [(-.075, .04), (-.083, .1), (-.084, .16), (-.077, .215), (-.06, .255), (-.03, .28), (.005, .29)]
    for (z0, y0), (z1, y1) in zip(pts, pts[1:]):
        ln = math.hypot(z1 - z0, y1 - y0)
        o.append(box('Arm', (0, (y0 + y1) / 2, (z0 + z1) / 2), (.046, ln + .016, .042), shell, col, .009, (math.atan2(z1 - z0, y1 - y0), 0, 0)))
    stage.append(box('Stage', (0, .14, .02), (.135, .013, .125), black, col, .003))
    holder.append(box('StageRail', (0, .1485, -.03), (.12, .005, .012), chrome, col, .001))
    for s in (-1, 1):
        holder.append(tube('Clip', [(s * .055, .15, -.03), (s * .05, .152, 0), (s * .036, .1488, .03)], .0016, chrome, col, 8))
        coarse.append(cyl('Coarse', (s * .022, .085, -.08), (s * .05, .085, -.08), .0225, black, col, 32))
        fine.append(cyl('Fine', (s * .05, .085, -.08), (s * .066, .085, -.08), .0128, chrome, col, 28))
        # Gờ chống trượt và vạch trắng: không có chúng thì ốc tròn xoay cũng như đứng yên
        for knob, n, r_, x0, x1, m in ((coarse, 20, .0225, .034, .05, black), (fine, 16, .0128, .053, .064, chrome)):
            for k in range(n):
                a = 2 * math.pi * k / n
                w = math.pi * r_ / n * .9
                knob.append(box('Grip', (s * (x0 + x1) / 2, .085 + r_ * math.cos(a), -.08 + r_ * math.sin(a)), (x1 - x0, w, w), m, col, 0, (a, 0, 0)))
        coarse.append(box('Mark', (s * .0501, .103, -.08), (.0006, .007, .0022), white, col))
        fine.append(box('Mark', (s * .0661, .0905, -.08), (.0006, .008, .002), black, col))
    # Núm đôi đồng trục dời lam kính, treo dưới bàn kính: núm trên dời trước - sau, núm dưới dời trái - phải
    stage.append(cyl('SlideShaft', (.05, .084, 0), (.05, .134, 0), .0035, chrome, col, 16))
    slide_x, slide_z = [], []
    for knob, r_, y0, y1 in ((slide_z, .0105, .109, .126), (slide_x, .0085, .087, .106)):
        knob.append(cyl('SlideKnob', (0, y0, 0), (0, y1, 0), r_, black, col, 28))
        for k in range(14):
            a = 2 * math.pi * k / 14
            w = math.pi * r_ / 14 * .9
            knob.append(box('Grip', (r_ * math.sin(a), (y0 + y1) / 2, r_ * math.cos(a)), (w, y1 - y0 - .004, w), black, col, 0, (0, a, 0)))
        knob.append(box('Mark', (0, (y0 + y1) / 2, r_ + .0012), (.0016, y1 - y0 - .004, .0008), white, col))
    stage.append(box('StageArm', (0, .125, -.045), (.05, .03, .06), shell, col, .005))
    stage.append(lathe('Condenser', [(0, .1), (.018, .1), (.022, .106), (.022, .128), (.014, .134), (0, .134)], black, col, (0, 0, .02), 32))
    stage.append(torus('Iris', (0, .104, .02), .023, .002, chrome, col, 32, 8))
    # Trục mâm nghiêng về phía thân đúng bằng góc choãi của vật kính, nên vật kính xoay ra trước luôn
    # thẳng đứng trên trục quang (z = .02), hai cái còn lại ngả về phía thân.
    turret.append(lathe('Turret', [(0, .025), (.03, .025), (.034, .015), (.03, .001), (.012, -.007), (0, -.007)], black, col, (0, 0, 0), 36))
    turret.append(torus('TurretRing', (0, .017, 0), .034, .0018, chrome, col, 36, 8))
    for k in range(18):
        a = 2 * math.pi * k / 18
        turret.append(box('TurretGrip', (.0325 * math.sin(a), .009, .0325 * math.cos(a)), (.003, .009, .003), black, col, 0, (0, a, 0)))
    ring_r, st, ct = .018, math.sin(TURRET_TILT), math.cos(TURRET_TILT)
    for k, (ln, r) in enumerate(((.074, .0085), (.054, .0095), (.036, .0105))):     # 40x, 10x, 4x
        a = k * 2 * math.pi / 3
        d = Vector((st * math.sin(a), -ct, st * math.cos(a)))
        p = Vector((ring_r * math.sin(a), 0, ring_r * math.cos(a)))
        turret.append(cyl('Obj', p - d * .004, p + d * ln, r, chrome, col, 24))
        turret.append(cyl('ObjTip', p + d * ln, p + d * (ln + .012), r, chrome, col, 24, r * .45))
        turret.append(cyl('ObjRing', p + d * ln * .55, p + d * (ln * .55 + .003), r * 1.04, ring[k], col, 24))
    turret_frame = Matrix.Translation((0, .247 + ring_r * st, .02 - ring_r * ct)) @ Matrix.Rotation(TURRET_TILT, 4, 'X')
    for ob in turret:
        ob.data.transform(THREE_TO_BLENDER @ turret_frame @ THREE_TO_BLENDER.inverted())
    o.append(box('Head', (0, .305, .012), (.07, .042, .078), shell, col, .012))
    o.append(box('HeadTilt', (0, .33, .036), (.084, .036, .05), shell, col, .012, (math.radians(35), 0, 0)))
    for s in (-1, 1):
        p0, p1 = Vector((s * .029, .336, .046)), Vector((s * .032, .39, .122))
        d = (p1 - p0).normalized()
        o.append(cyl('Tube', p0, p1, .0135, black, col, 28))
        o.append(cyl('TubeRing', p0 + d * .03, p0 + d * .034, .0142, chrome, col, 28))
        o.append(cyl('Cup', p1, p1 + d * .016, .0165, black, col, 28, .0185))
        o.append(cyl('EyeLens', p1 + d * .0155, p1 + d * .0163, .0125, lens, col, 24))
    o.append(quad('Badge', (0, .026, .1053), .05, .012, '+z', black, col))
    knobs = Matrix.Translation((0, .085, -.08))
    parts = {'Microscope_Solid': o, 'Microscope_Stage': stage, 'Microscope_Holder': holder, 'Microscope_SlideX': slide_x, 'Microscope_SlideZ': slide_z,
             'Microscope_Turret': turret, 'Microscope_Coarse': coarse, 'Microscope_Fine': fine}
    slide_knobs = Matrix.Translation((.05, 0, 0))
    for ob in slide_x + slide_z:
        ob.data.transform(THREE_TO_BLENDER @ slide_knobs @ THREE_TO_BLENDER.inverted())
    return parts, {'Microscope_SlideX': slide_knobs, 'Microscope_SlideZ': slide_knobs, 'Microscope_Turret': turret_frame, 'Microscope_Coarse': knobs, 'Microscope_Fine': knobs}
