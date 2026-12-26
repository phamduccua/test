"""Dựng mọi dụng cụ tương tác, nướng AO (Cycles) cho từng món vào occlusionTexture, xuất GLB nén Draco.
Tên mesh là hợp đồng với src/lab/props/PropView.ts:
  *_Glass  : vỏ thuỷ tinh (khúc xạ)      *_Contents : phần chứa bên trong (tô màu theo chất)
  *_Solid  : phần đục có AO                *_Cap      : nắp tháo rời khi thao tác
Chạy: node tools/blender/build.mjs props"""
import math
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from labkit import *

OUT = 'public/models/'
# `npm run assets -- props --only microscope.glb` chỉ dựng lại một món
ONLY = sys.argv[sys.argv.index('--only') + 1] if '--only' in sys.argv else None
C = None
M = {}


def begin():
    global C
    bpy.ops.wm.read_factory_settings(use_empty=True)
    C = bpy.context.scene.collection
    M.clear()
    for n, c, r, m in (
        ('Mat_BoroGlass', (.9, .97, 1), .03, 0), ('Mat_AmberGlass', (.45, .17, .03), .06, 0), ('Mat_Contents', (.7, .7, .7), .5, 0),
        ('Mat_Ink', (.8, .82, .84), .6, 0), ('Mat_Cap', (.02, .022, .028), .4, 0), ('Mat_Label', (.85, .84, .8), .7, 0),
        ('Mat_RubberRed', (.42, .07, .04), .75, 0), ('Mat_RubberDark', (.06, .06, .065), .8, 0), ('Mat_RackWood', (.5, .3, .15), .5, 0),
        ('Mat_CastIron', (.035, .04, .05), .5, .3), ('Mat_Brass', (.75, .5, .16), .25, 1), ('Mat_Chrome', (.8, .82, .85), .16, 1),
        ('Mat_Iron', (.06, .062, .068), .5, .6), ('Mat_Gauze', (.42, .43, .44), .45, .9), ('Mat_Ceramic', (.8, .79, .75), .85, 0),
        ('Mat_SoftPlastic', (.86, .9, .92), .35, 0), ('Mat_NozzleRed', (.6, .05, .03), .4, 0), ('Mat_MatchBox', (.62, .12, .05), .6, 0),
        ('Mat_Cloth', (.24, .5, .6), .95, 0), ('Mat_MatchCard', (.75, .62, .42), .8, 0), ('Mat_Striker', (.1, .06, .05), .95, 0), ('Mat_MatchHead', (.35, .03, .02), .8, 0)):
        M[n[4:]] = make_mat(n, c, r, m)


def finish(fname, parts, size=256, dist=.03, pivots=None):
    """parts: {tên_mesh: [objects]} -> gộp, nướng AO khi các phần khác vẫn đứng đó che khuất, xuất.
    pivots: {tên_mesh: khung toạ độ (hệ three.js)} đặt gốc của mesh vào trục xoay của nó."""
    if ONLY and fname != ONLY:
        return
    obs = [join(v, k) for k, v in parts.items()]
    maps = []
    for o in obs:
        unwrap_bake_uv(o, 3 / size)
        # vỏ thuỷ tinh không được làm tối phần bên trong: ẩn khi nướng món khác
        for other in obs:
            other.hide_render = other is not o and (other.name.endswith('_Glass') or other.name.endswith('_Contents'))
        maps.append(bake_ao(o, size, 24, dist))
    for o, m in zip(obs, maps):
        o.hide_render = False
        attach_ao(o, m)
        if pivots and o.name in pivots:
            frame = THREE_TO_BLENDER @ pivots[o.name] @ THREE_TO_BLENDER.inverted()
            o.data.transform(frame.inverted())
            o.matrix_world = frame
    export_glb(OUT + fname, obs, 90)


def flask_level(ml):
    """Độ cao mặt thoáng trong lòng bình tam giác, cùng công thức với src/lab/props/vesselGeometry.ts."""
    y, v = .0024, 0.0
    while v < ml:
        r = .042 if y < .0122 else .0417 - (y - .0122) * .3127
        v += math.pi * r * r * 5e-5 * 1e6
        y += 5e-5
    return y


def marks(r_at, ys, name='Mark', span=.55):
    """Vạch chia độ in trắng ôm thân bình."""
    out = []
    for i, y in enumerate(ys):
        r = r_at(y) + .00025
        s = span if i % 2 == 0 else span * .55
        bm = bmesh.new()
        prev = None
        for k in range(9):
            a = math.pi / 2 - .1 + s * (k / 8)
            v = [bm.verts.new((r * math.cos(a), y + d, r * math.sin(a))) for d in (-.0004, .0004)]
            if prev:
                bm.faces.new((prev[0], v[0], v[1], prev[1]))
            prev = v
        out.append(to_obj(bm, name, M['Ink'], C))
    return out


def arc(r, y, a0, a1, n, cx=0.0):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), y + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


# 1. Cốc 250 mL: thành 1,4 mm, miệng loe bo tròn, mỏ rót
begin()
prof = [(0, 0), (.031, 0)] + arc(.0045, .0045, -math.pi / 2, 0, 4, .0318) + [(.0363, .088), (.0375, .0925), (.0388, .0945), (.0388, .0955), (.0378, .0958), (.0362, .0935), (.0349, .088), (.0349, .007), (.033, .0032), (.03, .0024), (0, .0024)]
body = lathe('b', prof, M['BoroGlass'], C, segs=56)
for v in body.data.vertices:                                  # kéo mỏ rót ở phía +x
    x, zb, y = v.co.x, v.co.y, v.co.z
    a = math.atan2(zb, x)
    if y > .082 and abs(a) < .42:
        k = (1 - abs(a) / .42) ** 1.5 * (y - .082) / .0138
        v.co.x += .0065 * k * math.cos(a)
        v.co.z += .001 * k
finish('beaker_250ml.glb', {'Beaker_Glass': [body], 'Beaker_Solid': marks(lambda y: .0363, [.0028 + v / 1e6 / (math.pi * .0349 ** 2) for v in range(50, 251, 25)])})

# 2. Bình tam giác 250 mL
begin()
prof = [(0, 0), (.037, 0), (.0415, .0015), (.0438, .006), (.0432, .0125), (.0185, .092), (.0172, .1), (.0172, .13), (.019, .1335), (.0205, .135), (.0205, .1365), (.0193, .137), (.0168, .1345), (.0157, .13), (.0157, .1), (.0169, .0915), (.0417, .0122), (.0421, .007), (.04, .0032), (.036, .0024), (0, .0024)]
finish('erlenmeyer_250ml.glb', {'Erlenmeyer_Glass': [lathe('b', prof, M['BoroGlass'], C, segs=56)],
                                'Erlenmeyer_Solid': marks(lambda y: .0432 - (y - .0125) * .3107, [flask_level(v) for v in (50, 75, 100, 125, 150, 175, 200)])})

# 3. Ống nghiệm
begin()
prof = [(0, 0)] + [(.0095 * math.sin(a), .0095 * (1 - math.cos(a))) for a in (math.pi / 2 * i / 7 for i in range(1, 8))]
prof += [(.0095, .14), (.0106, .1432), (.0115, .1446), (.0113, .1458), (.0102, .1458), (.0088, .1432), (.0083, .139), (.0083, .0095)]
prof += [(.0083 * math.sin(a), .0012 + .0083 * (1 - math.cos(a))) for a in (math.pi / 2 * i / 7 for i in range(6, 0, -1))] + [(0, .0012)]
finish('test_tube.glb', {'TestTube_Glass': [lathe('b', prof, M['BoroGlass'], C, segs=32)]}, 128)

# 4. Giá gỗ: thanh trên khoét lỗ thật cho 6 ống
begin()
holes = [-.09, -.054, -.018, .018, .054, .09]
def holed_bar(y, t, d, r):
    obs = []
    xs = [-.12] + [v for h in holes for v in (h - r, h + r)] + [.12]
    for a, b in zip(xs[::2], xs[1::2]):
        obs.append(box('bar', ((a + b) / 2, y, 0), (b - a, t, d), M['RackWood'], C))
    for h in holes:
        bm = bmesh.new()
        n = 24
        vs = []
        for k in range(n):
            a = 2 * math.pi * k / n + math.pi / n
            c, s = math.cos(a), math.sin(a)
            q = 1 / max(abs(c) / r, abs(s) / (d / 2))
            vs.append([bm.verts.new((h + c * (r if e == 0 else q), y + sy * t / 2, s * (r if e == 0 else q))) for sy in (1, -1) for e in (0, 1)])
        for k in range(n):
            u, v = vs[k], vs[(k + 1) % n]
            for a, b in ((0, 1), (1, 3), (3, 2), (2, 0)):
                bm.faces.new((u[a], u[b], v[b], v[a]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        obs.append(to_obj(bm, 'ring', M['RackWood'], C))
    return obs
rack = [box('base', (0, .008, 0), (.256, .016, .072), M['RackWood'], C, .002)]
rack += [box('post', (s * .124, .056, 0), (.012, .096, .06), M['RackWood'], C, .002) for s in (-1, 1)]
rack += holed_bar(.096, .012, .058, .0125) + holed_bar(.05, .009, .052, .0125)
finish('test_tube_rack.glb', {'Rack_Solid': rack}, 512, .06)

# 5. Chai thuỷ tinh nâu
begin()
prof = [(0, 0), (.0255, 0), (.028, .003), (.028, .083), (.0255, .093), (.0175, .1015), (.013, .106), (.013, .122), (.0112, .122), (.0112, .106), (.016, .0995), (.0238, .0915), (.0262, .0825), (.0262, .005), (.024, .0025), (0, .0025)]
glass = lathe('b', prof, M['AmberGlass'], C, segs=40)
fill = lathe('f', [(0, .003), (.0235, .003), (.0258, .0055), (.0258, .07), (0, .07)], M['Contents'], C, segs=32)
cap = [lathe('cap', [(0, .137), (.0125, .137), (.0148, .1355), (.0155, .133), (.0155, .114), (.0135, .114), (.0135, .12), (0, .12)], M['Cap'], C, segs=36)]
cap += [box('rib', (.0155 * math.cos(a), .124, .0155 * math.sin(a)), (.0012, .017, .0012), M['Cap'], C, rot=(0, -a, 0)) for a in (2 * math.pi * k / 24 for k in range(24))]
lab = lathe('l', [(.0281, .02), (.0284, .02), (.0284, .07), (.0281, .07)], M['Label'], C, segs=40)
finish('reagent_bottle.glb', {'Reagent_Glass': [glass], 'Reagent_Contents': [fill], 'Reagent_Solid': [lab], 'Reagent_Cap': cap})

# 6. Lọ nhỏ giọt
begin()
glass = lathe('b', [(0, 0), (.018, 0), (.02, .0025), (.02, .055), (.0165, .0645), (.0092, .071), (.0092, .078), (.0078, .078), (.0078, .0705), (.015, .063), (.0184, .0542), (.0184, .004), (.017, .0022), (0, .0022)], M['AmberGlass'], C, segs=32)
fill = lathe('f', [(0, .0028), (.0165, .0028), (.018, .0045), (.018, .044), (0, .044)], M['Contents'], C, segs=28)
cap = [lathe('col', [(0, .089), (.0095, .089), (.0112, .0875), (.0112, .0755), (.0095, .0755), (0, .08)], M['Cap'], C, segs=28),
         lathe('bulb', [(0, .12), (.004, .1192), (.0067, .1155), (.0078, .109), (.0076, .101), (.0062, .094), (.0072, .0915), (.0072, .089), (0, .089)], M['RubberRed'], C, segs=28),
       lathe('pip', [(.0015, .008), (.0024, .014), (.0036, .022), (.0036, .08), (.0028, .08), (.0028, .022), (.0008, .008)], M['BoroGlass'], C, segs=16)]
solid = [lathe('l', [(.0201, .014), (.0204, .014), (.0204, .046), (.0201, .046)], M['Label'], C, segs=32)]
finish('dropper_bottle.glb', {'Dropper_Glass': [glass], 'Dropper_Contents': [fill], 'Dropper_Solid': solid, 'Dropper_Cap': cap})

# 7. Lọ rắn miệng rộng: nhìn thấy đống hạt bên trong
begin()
glass = lathe('b', [(0, 0), (.0265, 0), (.029, .003), (.029, .063), (.0265, .0695), (.0235, .0725), (.0235, .078), (.022, .078), (.022, .0715), (.025, .0685), (.0274, .062), (.0274, .0045), (.0255, .0025), (0, .0025)], M['BoroGlass'], C, segs=40)
import random
random.seed(3)
grains = [lathe('heap', [(0, .003), (.0255, .003), (.0268, .005), (.0268, .036), (.02, .0385), (.008, .0425), (0, .043)], M['Contents'], C, segs=32)]
for i in range(130):
    a, r = random.random() * 6.28, .0262 * math.sqrt(random.random())
    y = .0425 - r * .24
    grains.append(sphere('g', (r * math.cos(a), y, r * math.sin(a)), random.uniform(.0014, .0027), M['Contents'], C, (1, random.uniform(.5, .9), random.uniform(.6, 1)), 7))
cap = [lathe('lid', [(0, .09), (.0235, .09), (.0255, .088), (.0255, .076), (.0238, .076), (.0238, .0795), (0, .0795)], M['Cap'], C, segs=40)]
solid = [lathe('l', [(.0291, .012), (.0294, .012), (.0294, .046), (.0291, .046)], M['Label'], C, segs=40)]
lab_cut = solid[0]                                            # nhãn chỉ ôm nửa trước để thấy chất rắn
bm = bmesh.new(); bm.from_mesh(lab_cut.data)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if -f.calc_center_median().y < .010], context='FACES')
bm.to_mesh(lab_cut.data); bm.free()
finish('solid_jar.glb', {'Jar_Glass': [glass], 'Jar_Contents': grains, 'Jar_Solid': solid, 'Jar_Cap': cap}, 256)

# 8. Đèn Bunsen
begin()
p = [lathe('base', [(0, 0), (.044, 0), (.0455, .002), (.0455, .006), (.043, .0085), (.03, .012), (.015, .018), (.0115, .026), (.0115, .032), (0, .032)], M['CastIron'], C, segs=44),
     lathe('collar', [(0, .032), (.0098, .032), (.0105, .034), (.0105, .054), (.0098, .056), (0, .056)], M['Brass'], C, segs=32),
     lathe('tube', [(.0074, .05), (.0074, .138), (.0085, .14), (.0085, .145), (.0066, .145), (.0062, .12), (.0062, .05)], M['Chrome'], C, segs=32),
     tube('inlet', [(.008, .024, 0), (.03, .024, 0), (.05, .023, 0)], .0045, M['Brass'], C)]
p += [torus('barb', (0, 0, 0), .0048, .0009, M['Brass'], C, 16, 6) for _ in range(3)]
for i, t in enumerate(p[-3:]):
    t.data.transform(Matrix.Translation((.036 + .005 * i, 0, .0235)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))
p += [cyl('hole', (.0101 * math.cos(a), .044, .0101 * math.sin(a)), (.0108 * math.cos(a), .044, .0108 * math.sin(a)), .003, M['Cap'], C, 14) for a in (0, 1.57, 3.14, 4.71)]
p += [box('kn', (.0106 * math.cos(a), .0355, .0106 * math.sin(a)), (.001, .004, .0012), M['Brass'], C, rot=(0, -a, 0)) for a in (2 * math.pi * k / 26 for k in range(26))]
finish('bunsen_burner.glb', {'Bunsen_Solid': p}, 512, .05)

# 9. Kiềng + lưới amiăng (lưới đan thật)
begin()
p = [torus('ring', (0, .182, 0), .056, .0042, M['Iron'], C, 44, 10)]
for i in range(3):
    a = math.pi / 2 + i * 2 * math.pi / 3
    p.append(cyl('leg', (.084 * math.cos(a), 0, .084 * math.sin(a)), (.055 * math.cos(a), .182, .055 * math.sin(a)), .0042, M['Iron'], C, 14))
    p.append(cyl('foot', (.0843 * math.cos(a), 0, .0843 * math.sin(a)), (.083 * math.cos(a), .006, .083 * math.sin(a)), .0062, M['RubberDark'], C, 14))
for i in range(25):
    u = -.066 + .132 * i / 24
    p.append(box('w', (u, .1875, 0), (.0011, .0011, .136), M['Gauze'], C))
    p.append(box('w', (0, .1884, u), (.136, .0011, .0011), M['Gauze'], C))
for s in (-1, 1):
    p.append(box('rim', (s * .067, .188, 0), (.0022, .0026, .137), M['Gauze'], C))
    p.append(box('rim', (0, .188, s * .067), (.137, .0026, .0022), M['Gauze'], C))
p.append(lathe('cer', [(0, .1868), (.041, .1868), (.043, .188), (.041, .1906), (0, .1906)], M['Ceramic'], C, segs=40))
finish('tripod_gauze.glb', {'Tripod_Solid': p}, 512, .06)

# 10. Nút cao su (vừa cổ bình tam giác / vừa ống nghiệm). Gốc toạ độ ở đáy nhỏ.
for fname, r0, r1, h in (('rubber_stopper.glb', .0142, .0182, .026), ('rubber_stopper_small.glb', .0072, .0098, .02)):
    begin()
    e = h * .06
    finish(fname, {'Stopper_Solid': [lathe('s', [(0, 0), (r0 - e, 0), (r0, e), (r1, h - e), (r1 - e, h), (r1 * .55, h), (r1 * .5, h - e * .7), (0, h - e * .7)], M['RubberRed'], C, segs=36)]}, 128, .02)

# 11. Đũa thuỷ tinh: nằm dọc trục y, hai đầu nung tròn
begin()
r, ln = .0032, .22
prof = [(0, 0)] + arc(r, r, -math.pi / 2, 0, 5)[1:] + arc(r, ln - r, 0, math.pi / 2, 5)[:-1] + [(0, ln)]
finish('glass_rod.glb', {'Rod_Glass': [lathe('r', prof, M['BoroGlass'], C, segs=18)]}, 128, .02)

# 11b. Thìa xúc hoá chất bằng thép: dọc trục y, lòng thìa ở gốc và ngửa về +x
begin()
bowl = lathe('b', [(0, 0), (.004, .0004), (.0068, .0022), (.0074, .0034), (.0068, .0034), (.0036, .0012), (0, .0008)], M['Chrome'], C, segs=28)
bowl.data.transform(Matrix.Translation((0, 0, .009)) @ Matrix.Rotation(math.pi / 2, 4, 'Y') @ Matrix.Diagonal((1.25, 1, 1, 1)))
bm = bmesh.new(); bm.from_mesh(bowl.data)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.to_mesh(bowl.data); bm.free()
finish('spatula.glb', {'Spatula_Solid': [bowl, tube('h', [(.0032, .0175, 0), (.0012, .03, 0), (0, .05, 0), (0, .11, 0), (0, .165, 0)], .0016, M['Chrome'], C, 12)]}, 128, .02)

# 12. Bình tia nhựa mềm
begin()
glass = lathe('b', [(0, 0), (.031, 0), (.034, .003), (.0345, .02), (.0345, .098), (.031, .11), (.02, .12), (.0165, .124), (.0165, .13), (.015, .13), (.015, .123), (.019, .1185), (.0298, .109), (.0332, .0975), (.0332, .0045), (.03, .002), (0, .002)], M['SoftPlastic'], C, segs=44)
fill = lathe('f', [(0, .0026), (.0295, .0026), (.0328, .005), (.0328, .082), (0, .082)], M['Contents'], C, segs=36)
solid = [lathe('cap', [(0, .146), (.013, .146), (.0185, .142), (.0185, .125), (.017, .125), (.017, .131), (0, .131)], M['NozzleRed'], C, segs=36),
         tube('spout', [(0, .012, 0), (0, .15, 0), (.003, .162, 0), (.012, .171, 0), (.026, .172, 0), (.04, .165, 0), (.056, .154, 0)], .0026, M['NozzleRed'], C, 12)]
solid += [box('rib', (.0186 * math.cos(a), .134, .0186 * math.sin(a)), (.0012, .014, .0014), M['NozzleRed'], C, rot=(0, -a, 0)) for a in (2 * math.pi * k / 28 for k in range(28))]
finish('wash_bottle.glb', {'Wash_Glass': [glass], 'Wash_Contents': [fill], 'Wash_Solid': solid})

# 13. Hộp diêm hé mở, thấy đầu diêm
begin()
W, HH, DD, t = .054, .016, .036, .0008
p = [box('sl', (0, t / 2, 0), (W, t, DD), M['MatchBox'], C), box('sl', (0, HH - t / 2, 0), (W, t, DD), M['MatchBox'], C)]
p += [box('st', (0, HH / 2, s * (DD / 2 - t / 2)), (W, HH, t), M['Striker'], C) for s in (-1, 1)]
ox = .013
p += [box('tr', (ox, .0014, 0), (W - .001, .0008, DD - .0025), M['MatchCard'], C)]
p += [box('tr', (ox, .0068, s * (DD / 2 - .0018)), (W - .001, .0118, .0008), M['MatchCard'], C) for s in (-1, 1)]
p += [box('tr', (ox + s * (W / 2 - .001), .0068, 0), (.0008, .0118, DD - .0025), M['MatchCard'], C) for s in (-1, 1)]
random.seed(5)
for i in range(22):
    y, z = .003 + .0024 * (i // 11), -.0145 + .0029 * (i % 11)
    x1 = ox + W / 2 - .0025 - random.uniform(0, .0015)
    p.append(box('m', (x1 - .021, y + .0008, z), (.042, .0015, .0015), M['MatchCard'], C, rot=(0, random.uniform(-.02, .02), 0)))
    p.append(sphere('mh', (x1 - .0005, y + .0008, z), .0014, M['MatchHead'], C, (1.4, 1, 1), 8))
p.append(quad('MatchArt', (0, HH + .0003, 0), W * .96, DD * .94, '+z', make_mat('Mat_Art_Match', (.6, .1, .05), .6), C))
p[-1].data.transform(Matrix.Translation((0, 0, HH + .0003)) @ Matrix.Rotation(-math.pi / 2, 4, 'X') @ Matrix.Translation((0, 0, -HH - .0003)))
finish('matchbox.glb', {'Matchbox_Solid': p}, 512, .02)

# 14. Ghế xoay
begin()
finish('stool.glb', {'Stool_Solid': build_stool(C)}, 512, .25)

# 15. Kính hiển vi
begin()
parts, pivots = build_microscope(C)
finish('microscope.glb', parts, 512, .07, pivots)

# 16. Tiêu bản: lam kính + lamen + mẫu vật (Mat_Contents, tô màu lúc chạy) + nhãn
begin()
lam = box('lam', (0, .0005, 0), (.076, .001, .026), M['BoroGlass'], C, .0002)
cover = box('cov', (.008, .00115, 0), (.02, .0002, .02), M['BoroGlass'], C)
spec = lathe('spec', [(0, .00104), (.0062, .00104), (.0066, .00102), (0, .00102)], M['Contents'], C, (.008, 0, 0), 20)
lab = box('lab', (-.028, .00103, 0), (.017, .0001, .024), M['Label'], C)
finish('slide.glb', {'Slide_Glass': [lam, cover], 'Slide_Contents': [spec], 'Slide_Solid': [lab]}, 128, .01)

# 17. Khay gỗ hai ngăn đựng tiêu bản
begin()
TW, TD = .182, .042
p = [box('b', (0, .002, 0), (TW, .004, TD), M['RackWood'], C, .001)]
p += [box('w', (0, .005, sz * (TD / 2 - .002)), (TW, .007, .004), M['RackWood'], C, .001) for sz in (-1, 1)]
p += [box('w', (sx * (TW / 2 - .002), .005, 0), (.004, .007, TD), M['RackWood'], C, .001) for sx in (-1, 1)]
p += [box('d', (0, .0048, 0), (.004, .0056, TD - .006), M['RackWood'], C)]
finish('slide_tray.glb', {'Tray_Solid': p}, 256, .03)

# 18. Tấm sứ trắng lót dưới bình để nhìn rõ màu dung dịch
begin()
finish('white_tile.glb', {'Tile_Solid': [box('t', (0, .003, 0), (.56, .006, .15), M['Ceramic'], C, .0018)]}, 128, .02)

# 19. Khăn lau gấp ba lớp: mép bo tròn, mặt hơi nhăn; AO nướng vào khe giữa các lớp gấp
begin()
CW, CD, CT = .108, .082, .0036


def cloth_layer(i):
    """Một lớp khăn: tấm dày bo mép, mặt gợn nhẹ, mỗi lớp lệch một chút như gấp tay."""
    nx, nz = 36, 28
    w, d = CW - .003 * i, CD - .0025 * i
    dx, dz = (.0, .0016, -.0012)[i], (.0, -.0011, .0014)[i]
    bm = bmesh.new()
    grids = []
    for top in (0, 1):
        g = []
        for a in range(nx + 1):
            row = []
            for b in range(nz + 1):
                u, v = 2 * a / nx - 1, 2 * b / nz - 1
                edge = min(1, min(1 - abs(u), (1 - abs(v)) * d / w) * w / 2 / (CT * .7))
                puff = math.sqrt(max(0, 1 - (1 - edge) ** 2))          # tiết diện mép tròn như nếp gấp
                wave = .0005 * math.sin(u * 5 + i * 2 + v * 2.3) + .00035 * math.sin(v * 7.1 - u * 3 + i)
                corner = 1 - .035 * (abs(u) * abs(v)) ** 6              # góc bo
                y = CT * (i + .5) + (CT * .5 * puff if top else -CT * .5 * puff) + (wave * puff if top or i else 0)
                row.append(bm.verts.new((u * w / 2 * corner + dx, y, v * d / 2 * corner + dz)))
            g.append(row)
        grids.append(g)
    for t, g in enumerate(grids):
        for a in range(nx):
            for b in range(nz):
                q = (g[a][b], g[a][b + 1], g[a + 1][b + 1], g[a + 1][b])
                bm.faces.new(q if t else q[::-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    ob = to_obj(bm, 'cloth', M['Cloth'], C)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


finish('cloth.glb', {'Cloth_Solid': [cloth_layer(i) for i in range(3)]}, 256, .02)
