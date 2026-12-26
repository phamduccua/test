"""Dựng phòng thí nghiệm theo ảnh mẫu (anh_phong.jpg), nướng AO + ánh sáng gián tiếp bằng Cycles, xuất GLB.

  LabRoom_Static : mọi bề mặt đục. UV0 theo mét (texture lặp), UV1 = atlas nướng.
                   AO -> occlusionTexture trong GLB; lightmap -> public/models/lab_room_light.webp
  LabRoom_Glass / _Glow / _GlowMainLamp / _Art : kính, đèn, tranh - không nướng.

Chạy: blender -b --factory-startup -P tools/blender/build_room.py -- [--size 2048] [--samples 48] [--no-light]
"""
import argparse
import json
import math
import os
import random
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from labkit import *

ap = argparse.ArgumentParser()
ap.add_argument('--size', type=int, default=2048)
ap.add_argument('--samples', type=int, default=48)
ap.add_argument('--no-light', action='store_true')
ap.add_argument('--out', default='public/models/lab_room.glb')
args = ap.parse_args(script_args())

L = json.load(open('src/lab/data/layout.json', encoding='utf8'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
random.seed(7)


def coll(n):
    c = bpy.data.collections.new(n)
    scene.collection.children.link(c)
    return c


S, G, E, A, OCC = coll('Static'), coll('Glass'), coll('Glow'), coll('Art'), coll('Occluders')
ELAMP = coll('GlowMainLamp')   # vòng đèn bàn chính: đèn thời gian thực (đổ bóng dụng cụ) nên không nướng

# ---------- Vật liệu (tên khoá để roomTextures.ts gắn texture) ----------
terrazzo = make_mat('Mat_Terrazzo', (.62, .60, .57), .35)
plaster = make_mat('Mat_Plaster', (.80, .78, .75), .9)
ceiling = make_mat('Mat_Ceiling', (.78, .77, .75), .95)
brick = make_mat('Mat_WhiteBrick', (.78, .77, .74), .35)
oak = make_mat('Mat_Oak', (.46, .27, .13), .5)
oak_ceil = make_mat('Mat_OakCeiling', (.40, .22, .10), .55)
stone = make_mat('Mat_BlackStone', (.022, .023, .026), .3)
navy = make_mat('Mat_NavyLacquer', (.017, .035, .095), .38)
coral = make_mat('Mat_CoralTrim', (.55, .10, .05), .4)
white = make_mat('Mat_WhiteLacquer', (.80, .80, .79), .35)
grey = make_mat('Mat_GreyCabinet', (.36, .37, .38), .4)
frame = make_mat('Mat_WindowFrame', (.045, .038, .033), .4, .3)
black = make_mat('Mat_BlackPlastic', (.022, .023, .026), .42)
chrome = make_mat('Mat_Chrome', (.8, .82, .85), .16, 1)
steel = make_mat('Mat_Steel', (.55, .56, .57), .34, 1)
duct = make_mat('Mat_Duct', (.62, .62, .61), .5)
bronze = make_mat('Mat_SignBronze', (.10, .062, .035), .38, .6)
hoodin = make_mat('Mat_HoodInner', (.70, .72, .73), .45)
blueui = make_mat('Mat_HoodPanel', (.05, .09, .2), .35)
red = make_mat('Mat_SafetyRed', (.5, .03, .02), .35)
yellow = make_mat('Mat_SafetyYellow', (.75, .45, .03), .4)
amber = make_mat('Mat_AmberBottle', (.16, .06, .015), .12)
leaf = make_mat('Mat_Leaf', (.05, .17, .035), .5)
labelm = make_mat('Mat_Label', (.8, .79, .75), .7)
cglass = make_mat('Mat_WindowGlass', (.9, .97, 1), .03, alpha=.08)
pglass = make_mat('Mat_PartitionGlass', (.75, .9, .87), .03, alpha=.12)
dglass = make_mat('Mat_DecorGlass', (.88, .96, 1), .04, alpha=.22)
acryl = make_mat('Mat_Acrylic', (.9, .96, 1), .05, alpha=.2)
orange_l = make_mat('Mat_LiquidOrange', (.75, .22, .03), .1, alpha=.85)
blue_l = make_mat('Mat_LiquidBlue', (.05, .25, .7), .1, alpha=.8)
led = make_mat('Mat_LED', (1, .93, .83), .5, emission=9)
ringled = make_mat('Mat_RingLED', (1, .95, .88), .5, emission=7)
cove = make_mat('Mat_Cove', (1, .72, .42), .5, emission=5)
art = {k: make_mat('Mat_Art_' + k, (.05, .05, .05), .4) for k in ('Screen', 'Periodic', 'Safety', 'Exit', 'Rules', 'Cell', 'HoodUI', 'Prep')}

R = L['room']
X0, X1, Z0, Z1, H, PX, GZ = R['x0'], R['x1'], R['z0'], R['z1'], R['h'], R['prepX1'], R['glassZ0']
D, ZM = Z1 - Z0, (Z0 + Z1) / 2


# ---------- 1. Vỏ phòng ----------
box('Floor', ((X0 + PX) / 2, -.05, ZM), (PX - X0, .1, D), terrazzo, S)
box('Ceiling', ((X0 + PX) / 2, H + .05, ZM), (PX - X0, .1, D), ceiling, S)
box('WallFront', (1.35, H / 2, Z0 - .08), (PX - X0 + .3, H, .16), plaster, S)
box('WallBack', (1.35, H / 2, Z1 + .08), (PX - X0 + .3, H, .16), brick, S)            # tường gạch men trắng
box('WallRight', (X1 + .06, H / 2, (Z0 + GZ) / 2), (.12, H, GZ - Z0), brick, S)      # tường gạch sau tủ hút
box('PrepWall', (PX + .06, H / 2, (GZ + Z1) / 2), (.12, H, Z1 - GZ), plaster, S)
box('PrepSide', ((X1 + PX) / 2 + .06, H / 2, GZ - .06), (PX - X1 - .12, H, .12), plaster, S)
box('GlassHeader', (X1, H - .17, (GZ + Z1) / 2), (.16, .34, Z1 - GZ), plaster, S)
for n, c, s in (('BF', (0, .05, Z0 + .012), (X1 - X0, .1, .024)), ('BB', (0, .05, Z1 - .012), (X1 - X0, .1, .024)),
                ('BR', (X1 - .012, .05, (Z0 + GZ) / 2), (.024, .1, GZ - Z0))):
    box('Base' + n, c, s, frame, S)

# Tường trái: cửa sổ kính lớn suốt sàn-trần, khung nhôm nâu đen
box('LeftSill', (X0 - .1, .06, ZM), (.24, .12, D), plaster, S)
box('LeftBeam', (X0 - .1, H - .14, ZM), (.24, .28, D), plaster, S)
box('BlindBox', (X0 + .09, H - .33, 1.9), (.12, .1, 7.4), white, S, .01)
BAYS = [(-4.6, -1.75), (-1.2, 2.1), (2.1, 5.45)]
for a, b in ((Z0, -4.6), (-1.75, -1.2), (5.45, Z1)):
    box('LeftPier', (X0 - .03, H / 2, (a + b) / 2), (.4, H, b - a), plaster, S)
WY0, WY1 = .12, H - .28
for a, b in BAYS:
    n = max(2, round((b - a) / 1.12))
    for y in (WY0 + .035, 1.02, 2.42, WY1 - .035):
        box('MullH', (X0 - .06, y, (a + b) / 2), (.1, .07, b - a), frame, S, .004)
    for i in range(n + 1):
        z = a + (b - a) * i / n
        box('MullV', (X0 - .06, (WY0 + WY1) / 2, z), (.11, WY1 - WY0, .075), frame, S, .004)
    for i in range(n):
        z = a + (b - a) * (i + .5) / n
        quad('Pane', (X0 - .06, (WY0 + WY1) / 2, z), (b - a) / n, WY1 - WY0, '+x', cglass, G)
        if i % 2 == 0:
            box('Latch', (X0 + .01, 1.1, z + .12), (.03, .02, .14), black, S, .004)

# ---------- 2. Trần: hai mảng lam gỗ, đèn tuyến tính, điều hoà âm trần, ống kỹ thuật ----------
for sx in (-1, 1):
    x0, x1 = .98 * sx, 3.72 * sx
    xc, xw = (x0 + x1) / 2, abs(x1 - x0)
    n = 62
    for i in range(n):
        z = -5.1 + 10.2 * i / (n - 1)
        box('Slat', (xc, 3.12, z), (xw, .1, .042), oak_ceil, S)
    for t in (.08, .36, .64, .92):
        box('Carrier', (x0 + (x1 - x0) * t, 3.2, 0), (.045, .06, 10.3), oak_ceil, S)
    for zz in (-4.4, -2.7, -1, .9, 2.9, 4.6):
        w = 1.75
        box('LedBody', (xc, 3.085, zz), (w + .04, .05, .075), white, S)
        box('LedStrip', (xc, 3.056, zz), (w, .012, .055), led, E)
for z in (2.0, -2.9):
    box('ACBody', (0, 3.3, z), (.78, .3, .78), white, S, .02)
    box('ACPanel', (0, 3.12, z), (.98, .05, .98), white, S, .018)
    box('ACGrille', (0, 3.09, z), (.52, .012, .52), black, S)
    for k in range(9):
        box('ACFin', (0, 3.082, z - .24 + .06 * k), (.52, .012, .012), grey, S)
    for dx, dz, sx, sz in ((.36, 0, .055, .6), (-.36, 0, .055, .6), (0, .36, .6, .055), (0, -.36, .6, .055)):
        box('ACVane', (dx, 3.092, z + dz), (sx, .012, sz), grey, S)
    cyl('ACPipe', (.39, 3.32, z), (.85, 3.32, z), .035, duct, S, 12)
    cyl('ACDrop', (.7, 3.32, z), (.7, 3.45, z), .035, duct, S, 12)
box('DuctMain', (0, 3.38, -.5), (.36, .2, 3.9), duct, S, .01)
for x, r in ((-.62, .035), (-.5, .022), (.55, .028)):
    cyl('Pipe', (x, 3.42, Z0), (x, 3.42, Z1), r, duct, S, 12)
for z in (-4.6, -1.6, .6, 3.6):
    cyl('PipeX', (-.95, 3.44, z), (.95, 3.44, z), .025, duct, S, 10)

# ---------- 3. Tường giảng dạy: chữ nổi, màn hình, vách lam gỗ, khe đèn hắt ----------
box('TeachPanel', (0, 1.72, Z0 + .05), (3.5, 3.0, .1), white, S, .006)
for sx in (-1, 1):
    x0, x1 = 1.86 * sx, 3.62 * sx
    box('SlatBack', ((x0 + x1) / 2, 1.55, Z0 + .03), (abs(x1 - x0), 3.1, .06), oak, S)
    n = 26
    for i in range(n):
        box('WSlat', (x0 + (x1 - x0) * (i + .5) / n, 1.55, Z0 + .08), (.038, 3.1, .045), oak, S)
    box('CoveV', (1.79 * sx, 1.72, Z0 + .035), (.035, 2.96, .03), cove, E)
box('CoveTop', (0, 3.25, Z0 + .035), (3.4, .03, .03), cove, E)
FONT = next(p for p in ('C:/Windows/Fonts/seguisb.ttf', 'C:/Windows/Fonts/arialbd.ttf',
                        '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf') if os.path.exists(p))
text3d('Sign1', 'PHÒNG THÍ NGHIỆM HÓA - SINH', (0, 2.86, Z0 + .125), .215, .035, bronze, S, FONT)
text3d('Sign2', 'STEM LAB & RESEARCH CENTER', (0, 2.61, Z0 + .12), .165, .028, bronze, S, FONT)
box('TV', (0, 1.72, Z0 + .135), (2.02, 1.16, .06), black, S, .008)
quad('TVArt', (0, 1.72, Z0 + .167), 1.96, 1.1, '+z', art['Screen'], A)

K = L['desk']
dx, dz, dw, dd, dh = K['x'], K['z'], K['w'], K['d'], K['h']
bulge = lambda t: .2 * (1 - t * t)
outline = lambda e: [(dw / 2 * t * (1 + e), dd / 2 + bulge(t) + e * .6) for t in [i / 12 - 1 for i in range(25)]] + [(dw / 2 * (1 + e), -dd / 2), (-dw / 2 * (1 + e), -dd / 2)]
prism('DeskBody', outline(-.02), dx, dz, .08, dh - .05, navy, S)
prism('DeskPlinth', outline(-.06), dx, dz, 0, .08, black, S)
prism('DeskTop', outline(.035), dx, dz, dh - .05, dh, stone, S, .006)
for i in range(58):
    t = (i + .5) / 29 - 1
    a = math.atan2(-.4 * t, dw / 2)
    box('DSlat', (dx + dw / 2 * .985 * t, .51, dz + dd / 2 + bulge(t) - .012), (.026, .86, .03), oak, S, rot=(0, -a, 0))
box('MonStand', (-.72, dh + .1, dz), (.05, .2, .04), black, S, .004)
box('MonFoot', (-.72, dh + .008, dz), (.24, .016, .17), black, S, .004)
box('Monitor', (-.72, dh + .29, dz), (.52, .32, .03), black, S, .006, rot=(-.08, 0, 0))
box('Keyboard', (-.72, dh + .01, dz - .24), (.42, .018, .13), black, S, .004)
for px in (.5, 1.02):
    box('AcrPost', (px, dh + .19, dz + .1), (.014, .38, .014), chrome, S)
quad('AcrScreen', (.76, dh + .2, dz + .1), .5, .34, '+z', acryl, G)


# ---------- 4. Bàn đảo bát giác ----------
def slat_run(p0, p1, y0, y1, pitch=.044):
    """Lam gỗ dọc theo cạnh p0->p1 (x,z)."""
    p0, p1 = Vector((p0[0], 0, p0[1])), Vector((p1[0], 0, p1[1]))
    v = p1 - p0
    n = max(1, int(v.length / pitch))
    a = math.atan2(-v.z, v.x)
    nrm = Vector((-v.z, 0, v.x)).normalized()
    for i in range(n):
        p = p0 + v * ((i + .5) / n) + nrm * .008
        box('TSlat', (p.x, (y0 + y1) / 2, p.z), (.026, y1 - y0, .03), oak, S, rot=(0, a, 0))


def faucet(x, y, z, turn=0.0, mat=black, h=.27, reach=.15):
    d = lambda r: (x + r * math.sin(turn), z + r * math.cos(turn))
    cyl('FBase', (x, y, z), (x, y + .035, z), .024, mat, S)
    pts = [(x, y + .03, z), (x, y + h - .07, z)]
    for k in range(1, 9):
        a = math.pi * k / 8
        px, pz = d(reach / 2 * (1 - math.cos(a)))
        pts.append((px, y + h - .07 + .07 * math.sin(a), pz))
    px, pz = d(reach)
    pts.append((px, y + h - .13, pz))
    tube('FNeck', pts, .0105, mat, S)
    lx, lz = x + .055 * math.cos(turn), z - .055 * math.sin(turn)
    cyl('FLever', (x, y + .05, z), (lx, y + .075, lz), .006, mat, S, 10)


def sink(cx, cz, w, d, top):
    y0, h = top - .19, .195                                   # thành chậu sát mép đá, che kín lớp trang trí dưới mặt bàn
    yc = top - .0015 - h / 2
    for n, c, s in (('B', (cx, y0, cz), (w, .012, d)), ('L', (cx - w / 2, yc, cz), (.012, h, d)), ('R', (cx + w / 2, yc, cz), (.012, h, d)),
                    ('F', (cx, yc, cz + d / 2), (w, h, .012)), ('K', (cx, yc, cz - d / 2), (w, h, .012))):
        box('Sink' + n, c, s, stone, S)
    lathe('Drain', [(0, .001), (.03, .001), (.034, .004), (.026, .004), (.022, .0025), (0, .0025)], chrome, S, (cx, y0 + .006, cz), 20)


FLASK = [(0, 0), (.036, 0), (.042, .006), (.04, .02), (.0155, .1), (.0155, .135), (.0185, .139)]
BEAK = [(0, 0), (.032, 0), (.036, .005), (.036, .092), (.039, .096)]
def flask(x, y, z, s=1.0, liq=None):
    lathe('DFlask', [(r * s, h * s) for r, h in FLASK], dglass, G, (x, y, z), 20)
    if liq:
        lathe('DLiq', [(0, .003 * s), (.034 * s, .003 * s), (.039 * s, .008 * s), (.037 * s, .02 * s), (.026 * s, .06 * s), (0, .06 * s)], liq, G, (x, y, z), 20)
def beaker(x, y, z, s=1.0, liq=None):
    lathe('DBeaker', [(r * s, h * s) for r, h in BEAK], dglass, G, (x, y, z), 20)
    if liq:
        lathe('DLiq', [(0, .004 * s), (.033 * s, .004 * s), (.033 * s, .05 * s), (0, .05 * s)], liq, G, (x, y, z), 20)
def tuberack(x, y, z, n=8, liq=()):
    """Giá ống nghiệm mica như trong ảnh."""
    w = n * .036 + .03
    for yy in (.01, .075, .135):
        box('RackPlate', (x, y + yy, z), (w, .006, .07), acryl, G)
    for sx in (-1, 1):
        box('RackEnd', (x + sx * w / 2, y + .075, z), (.006, .15, .07), acryl, G)
    for i in range(n):
        tx = x + (i - (n - 1) / 2) * .036
        lathe('DTube', [(0, 0), (.007, .003), (.0095, .01), (.0095, .17), (.0115, .172)], dglass, G, (tx, y + .014, z), 12)
        if i < len(liq) and liq[i]:
            lathe('DTubeL', [(0, .002), (.0082, .01), (.0082, .06), (0, .06)], liq[i], G, (tx, y + .014, z), 10)
def bottle(x, y, z, s=1.0, body=amber, col=S):
    lathe('RBottle', [(0, 0), (.034 * s, 0), (.036 * s, .004), (.036 * s, .1 * s), (.014 * s, .135 * s), (.014 * s, .15 * s), (0, .15 * s)], body, col, (x, y, z), 14)
    cyl('RCap', (x, y + .148 * s, z), (x, y + .175 * s, z), .018 * s, black, S, 12)
    lathe('RLabel', [(.0366 * s, .02 * s), (.0366 * s, .08 * s)], labelm, S, (x, y, z), 14)


def microscope_shadow(at):
    """Kính hiển vi thật là microscope.glb; ở đây chỉ để in bóng và AO lên mặt bàn."""
    objs = [o for part in build_microscope(OCC)[0].values() for o in part]
    m = THREE_TO_BLENDER @ Matrix.Translation((at['x'], L['table']['topY'], at['z'])) @ Matrix.Rotation(at['turn'], 4, 'Y') @ THREE_TO_BLENDER.inverted()
    for o in objs:
        o.data.transform(m)


def dna(x, y, z, h=.42, r=.055):
    """Mô hình chuỗi xoắn kép ADN trên đế."""
    cyl('DnaBase', (x, y, z), (x, y + .015, z), .07, white, S, 32)
    cyl('DnaRod', (x, y, z), (x, y + h + .03, z), .004, chrome, S, 10)
    n = 26
    pair = ((red, navy), (yellow, leaf), (navy, red), (leaf, yellow))
    for i in range(n):
        a, yy = i * .36, y + .04 + h * i / n
        p = [Vector((x + s_ * r * math.cos(a), yy, z + s_ * r * math.sin(a))) for s_ in (1, -1)]
        c = Vector((x, yy, z))
        for q, m in zip(p, pair[i % 4]):
            sphere('DnaP', q, .0115, labelm if q is p[0] else grey, S, seg=12)
            cyl('DnaB', c, q, .0045, m, S, 8)


def plant(x, y, z, s=1.0, seed=1):
    rnd = random.Random(seed)
    lathe('Pot', [(0, 0), (.05 * s, 0), (.068 * s, .1 * s), (.073 * s, .1 * s), (.073 * s, .115 * s), (.062 * s, .115 * s), (.06 * s, .1 * s), (0, .1 * s)], white, S, (x, y, z), 32)
    for i in range(30):
        a, tilt = i * 2.4, rnd.uniform(.25, 1.25)
        ln = s * rnd.uniform(.13, .26)
        d = Vector((math.cos(a), 0, math.sin(a)))
        side = Vector((-math.sin(a), 0, math.cos(a)))
        bm = bmesh.new()
        rows = []
        for k in range(7):
            t = k / 6
            c = Vector((x, y + .1 * s, z)) + d * (ln * math.sin(tilt) * t) + Vector((0, ln * (math.cos(tilt) * t + .35 * t - .55 * t * t * tilt), 0))
            w = .024 * s * math.sin(math.pi * min(1, .08 + t * .92)) + .0008
            rows.append((bm.verts.new(c - side * w + Vector((0, w * .35, 0))), bm.verts.new(c), bm.verts.new(c + side * w + Vector((0, w * .35, 0)))))
        for p0, p1 in zip(rows, rows[1:]):
            for j in (0, 1):
                bm.faces.new((p0[j], p0[j + 1], p1[j + 1], p1[j]))
        g = bmesh.ops.duplicate(bm, geom=bm.faces[:])['geom']            # mặt dưới của lá
        bmesh.ops.reverse_faces(bm, faces=[f for f in g if isinstance(f, bmesh.types.BMFace)])
        to_obj(bm, 'Leaf', leaf, S, smooth=True)


def molecule(x, y, z, seed):
    rnd = random.Random(seed)
    white_b, red_b, blk_b = labelm, red, black
    pts = []
    for i in range(6):
        a = i * math.pi / 3
        pts.append(Vector((x + .055 * math.cos(a), y + .05 + .014 * (i % 2), z + .045 * math.sin(a))))
    for i, p in enumerate(pts):
        sphere('Atom', p, .017, red_b if i % 3 == 0 else blk_b, S, seg=14)
        cyl('Bond', p, pts[(i + 1) % 6], .004, chrome, S, 8)
        q = p + Vector((math.cos(i * math.pi / 3) * .035, rnd.choice((-.028, .035)), math.sin(i * math.pi / 3) * .03))
        sphere('AtomH', q, .012, white_b, S, seg=12)
        cyl('BondH', p, q, .0035, chrome, S, 8)


def pipettes(x, y, z):
    box('PipBase', (x, y + .01, z), (.2, .02, .12), white, S, .006)
    box('PipBack', (x, y + .12, z - .03), (.18, .22, .012), acryl, G)
    box('PipRail', (x, y + .2, z), (.19, .014, .035), white, S, .004)
    for i in range(5):
        px = x - .072 + .036 * i
        cyl('PipBody', (px, y + .11, z + .015), (px, y + .24, z), .0095, white, S, 12)
        cyl('PipTip', (px, y + .02, z + .03), (px, y + .11, z + .015), .003, navy, S, 10, .008)
        cyl('PipBtn', (px, y + .24, z), (px, y + .262, z), .007, navy, S, 10)


def table(idx, t):
    T = L['table']
    x, z, w, d, cut, top = t['x'], t['z'], T['w'], T['d'], T['cut'], T['topY']
    main = t.get('main', False)
    sk = L['mainSink' if main else 'sink']
    sx, sz = x + sk['x'], z + sk['z']
    hole = (sx - sk['w'] / 2, sx + sk['w'] / 2, sz - sk['d'] / 2, sz + sk['d'] / 2)
    o = octagon(w, d, cut)
    prism('TopStone', o, x, z, top - T['topT'], top, stone, S, .006, hole)                      # mặt bàn đá
    prism('TopApron', octagon(w - .1, d - .1, cut - .02), x, z, top - .11, top - T['topT'], coral, S, hole=hole)
    body = octagon(w - .26, d - .26, cut - .05)
    prism('Body', body, x, z, .09, top - .11, navy, S, hole=hole)
    prism('Plinth', octagon(w - .4, d - .4, cut - .08), x, z, 0, .09, black, S)
    n = len(body)
    for i in range(n):
        p0, p1 = body[i], body[(i + 1) % n]
        a, b = (x + p0[0], z + p0[1]), (x + p1[0], z + p1[1])
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        f = lambda k: (a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k)
        ang = math.atan2(-(b[1] - a[1]), b[0] - a[0])
        if i in (0, 4):                                   # mặt dài trước/sau: lam gỗ
            slat_run(f(.02), f(.98), .1, top - .125)
            m = f(.5)
            nz = .012 if i == 0 else -.012
            box('UnderLed', (m[0], top - .118, m[1] + nz * 2), (ln * .94, .01, .012), cove, E)
        else:                                             # các mặt còn lại: cánh tủ navy, khe và tay nắm
            k = 1 if ln < .7 else 2
            nr = Vector((-(b[1] - a[1]), 0, b[0] - a[0])).normalized()
            for j in range(k):
                m = f((j + .5) / k)
                c = Vector((m[0], .435, m[1])) + nr * .008
                box('Door', c, (ln / k - .014, .655, .018), navy, S, .003, (0, ang, 0))
                h = f((j + (.85 if j == 0 else .15)) / k)
                hc = Vector((h[0], .64, h[1])) + nr * .03
                box('Pull', hc, (.012, .13, .014), steel, S, .003, (0, ang, 0))
    sink(sx, sz, sk['w'], sk['d'], top)
    r = L['mainRiser' if main else 'riser']
    rx, rz, ry = x + r['x'], z + r['z'], top + r['h']
    prism('Riser', octagon(r['w'], r['d'], r['cut']), rx, rz, top, ry, white, S, .008)          # bục trắng
    for k in (-.25, 0, .25):
        box('Socket', (rx + k * r['w'], top + .075, rz + r['d'] / 2 + .002), (.09, .055, .006), labelm, S, .002)
        for e in (-.018, .018):
            box('Hole', (rx + k * r['w'] + e, top + .075, rz + r['d'] / 2 + .0055), (.016, .022, .002), black, S)
    # Cột kỹ thuật thả trần + vòng đèn
    for dx in (-.09, .09):
        for dzz in (-.09, .09):
            cyl('SvcRod', (x + dx, 2.62, z + dzz), (x + dx, H, z + dzz), .009, white, S, 8)
    box('SvcCore', (x, 3.0, z), (.13, 1.0, .13), white, S, .006)
    box('SvcPlate', (x, 3.06, z), (.3, .03, .3), white, S, .006)
    box('SvcBox', (x, 2.56, z), (.24, .2, .24), white, S, .014)
    box('SvcBox2', (x, 2.43, z), (.32, .07, .32), white, S, .012)
    for dx in (-.06, .06):
        cyl('SvcPort', (x + dx, 2.56, z + .12), (x + dx, 2.56, z + .135), .02, yellow if dx < 0 else steel, S, 12)
    lathe('RingBody', [(.36, 0), (.47, 0), (.485, .012), (.485, .05), (.47, .062), (.36, .062), (.35, .05), (.35, .012)], white, S, (x, 2.3, z), 56, closed=True)
    lathe('RingGlow', [(.375, 0), (.455, 0)], ringled, ELAMP if main else E, (x, 2.2985, z), 56)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        cyl('RingArm', (x + .13 * math.cos(a), 2.41, z + .13 * math.sin(a)), (x + .37 * math.cos(a), 2.35, z + .37 * math.sin(a)), .01, white, S, 8)

    if main:
        faucet(sx, top, hole[2] - .035, 0)
        sh = L['mainShelf']                              # kệ hoá chất 2 tầng trên bục
        cx, cz = x + sh['x'], z + sh['z']
        box('ShelfPlate', (cx, sh['y'] - sh['t'] / 2, cz), (sh['w'], sh['t'], sh['d']), oak, S, .003)
        for px in (-1, 0, 1):
            box('ShelfPost', (cx + px * (sh['w'] / 2 - .02), (ry + sh['y']) / 2, cz - sh['d'] / 2 + .012), (.018, sh['y'] - ry, .018), steel, S, .002)
        cyl('ShelfRail', (cx - sh['w'] / 2, sh['y'] + .02, cz + sh['d'] / 2 - .004), (cx + sh['w'] / 2, sh['y'] + .02, cz + sh['d'] / 2 - .004), .003, chrome, S, 8)
        cyl('RiserRail', (cx - .6, ry + .02, rz + r['d'] / 2 - .012), (cx + .6, ry + .02, rz + r['d'] / 2 - .012), .003, chrome, S, 8)
        for px in (-.6, 0, .6):
            cyl('RailPin', (cx + px, ry, rz + r['d'] / 2 - .012), (cx + px, ry + .02, rz + r['d'] / 2 - .012), .003, chrome, S, 8)
        for px in (-.55, 0, .55):
            cyl('RailPin', (cx + px, sh['y'], cz + sh['d'] / 2 - .004), (cx + px, sh['y'] + .02, cz + sh['d'] / 2 - .004), .003, chrome, S, 8)
        return
    faucet(sx + .02, top, hole[2] - .035, 0)
    lq = [None, orange_l, None, blue_l, orange_l, None, None, orange_l]
    tuberack(rx - .2, ry, rz - .08, 8, lq)
    tuberack(rx + .16, ry, rz + .06, 7, lq[2:])
    flask(rx + .38, ry, rz - .06, .9, orange_l)
    sgn = 1 if x > 0 else -1
    if t.get('bio'):                                      # bàn Sinh học: chừa chỗ trước-trái cho kính hiển vi
        plant(x + .72, top, z - .3, 1.15, 3)
        dna(x - .78, top, z - .3)
        flask(x + .62, top, z + .36, 1.0)
        beaker(x + .76, top, z + .28, 1.0, blue_l)
        pipettes(x + .48, top, z + .5)
        return
    flask(x + .55 * sgn, top, z + .4, 1.1, orange_l)
    flask(x + .66 * sgn, top, z + .3, .8)
    beaker(x + .42 * sgn, top, z + .52, 1.0, blue_l if idx == 2 else None)
    pipettes(x - .62 * sgn, top, z + .32)
    if idx == 3:
        molecule(x - .74, top, z + .02, 1)
        molecule(x - .84, top, z - .2, 2)


for i, t in enumerate(L['tables']):
    table(i, t)                                               # ghế dời được nên không nướng bóng ghế vào sàn

for at in L['microscopes']:
    microscope_shadow(at)
plant(-1.05, L['desk']['h'], L['desk']['z'] - .05, 1.0, 9)
plant(3.75, 0, 4.9, 3.2, 5)

# ---------- 5. Tủ hút, vòi khẩn cấp, biển an toàn ----------
hd = L['hood']
for t in L['hoods']:
    x, z, w, d, dy, hh = t['x'], t['z'], hd['w'], hd['d'], hd['deckY'], hd['h']
    fx = x - d / 2
    box('HoodBase', (x + .02, dy / 2 - .02, z), (d - .04, dy - .04, w - .02), navy, S, .004)
    for sz in (-1, 1):
        box('HoodDoor', (fx + .03, .45, z + sz * w * .245), (.02, .72, w * .47), navy, S, .003)
        box('HoodPull', (fx + .005, .66, z + sz * .07), (.02, .13, .012), steel, S, .003)
        box('HoodSide', (x, (dy + hh) / 2, z + sz * (w / 2 - .045)), (d, hh - dy, .09), white, S, .006)
    box('HoodDeck', (x - .01, dy - .02, z), (d + .02, .04, w), stone, S, .005)
    box('HoodBack', (x + d / 2 - .03, (dy + hh) / 2, z), (.04, hh - dy, w - .18), hoodin, S)
    box('HoodBaffle', (x + d / 2 - .075, 1.45, z), (.012, .7, w - .3), hoodin, S)
    box('HoodHead', (x, hh - .2, z), (d, .4, w), white, S, .008)
    box('HoodUIb', (fx - .004, hh - .2, z), (.012, .2, w * .7), blueui, S, .003)
    quad('HoodUI', (fx - .0115, hh - .2, z), w * .66, .17, '-x', art['HoodUI'], A)
    box('HoodGlow', (x - .05, hh - .41, z), (.08, .015, w * .7), led, E)
    quad('Sash', (fx + .03, 1.68, z), w - .18, .72, '-x', pglass, G)
    box('SashBar', (fx + .03, 1.31, z), (.03, .035, w - .18), steel, S, .004)
    cyl('HoodDuct', (x + .05, hh, z), (x + .05, H, z), .14, duct, S, 24)
    faucet(x + .22, dy, z - .4, -math.pi / 2, chrome, .22, .1)
    bottle(x + .1, dy, z + .35)
    bottle(x + .2, dy, z + .24, .85)
    flask(x - .06, dy, z + .05, 1.2, blue_l)
    beaker(x + .02, dy, z - .12, 1.1)

z = -1.75
tube('Shower', [(X1 - .04, 2.28, z), (X1 - .5, 2.28, z), (X1 - .58, 2.26, z), (X1 - .6, 2.2, z)], .017, chrome, S)
lathe('ShowerHead', [(0, .07), (.02, .07), (.04, .045), (.12, .01), (.12, 0), (0, 0)], chrome, S, (X1 - .6, 2.13, z), 28)
cyl('ShowerPipe', (X1 - .06, .02, z), (X1 - .06, 2.32, z), .02, chrome, S)
cyl('ShowerPull', (X1 - .34, 1.75, z), (X1 - .34, 2.28, z), .005, chrome, S, 8)
torus('ShowerRing', (X1 - .34, 1.72, z), .035, .005, chrome, S, 20, 6)
lathe('EyeBowl', [(0, 0), (.05, .005), (.13, .05), (.15, .08), (.143, .08), (.12, .05), (.04, .012), (0, .01)], steel, S, (X1 - .24, .92, z), 28)
cyl('EyeArm', (X1 - .06, .95, z), (X1 - .24, .925, z), .014, chrome, S)
for sz in (-1, 1):
    cyl('EyeJet', (X1 - .24, .95, z + sz * .05), (X1 - .24, 1.03, z + sz * .035), .012, yellow, S, 12)
box('ExtBox', (X1 - .09, 1.45, -1.32), (.16, .62, .26), steel, S, .008)
quad('SafetyArt', (X1 - .006, 1.62, -1.0), .3, .46, '-x', art['Exit'], A)
cyl('Extinguisher', (X1 - .16, .1, -1.05), (X1 - .16, .55, -1.05), .075, red, S, 24)
cyl('ExtNeck', (X1 - .16, .55, -1.05), (X1 - .16, .64, -1.05), .03, black, S, 14, .02)

# ---------- 6. Vách kính + phòng chuẩn bị ----------
for a, b, m in ((GZ, 1.3, 1), (1.3, 3.4, 1), (3.4, Z1, 1)):
    quad('Partition', (X1, (H - .34) / 2 + .03, (a + b) / 2), b - a - .012, H - .4, '-x', pglass, G)
for z in (1.3, 3.4):
    for y in (.09, 1.2, 2.6):
        box('GlassClamp', (X1, y, z), (.03, .07, .09), steel, S, .004)
box('GlassRail', (X1, .02, (GZ + Z1) / 2), (.05, .04, Z1 - GZ), frame, S)
box('GlassTop', (X1, H - .35, (GZ + Z1) / 2), (.05, .05, Z1 - GZ), frame, S)
box('GlassJamb', (X1, (H - .34) / 2, GZ + .02), (.06, H - .34, .04), frame, S)
cyl('GlassHandle', (X1 - .05, .85, 3.55), (X1 - .05, 1.45, 3.55), .012, steel, S)
bx = PX - .32
box('PrepBase', (bx, .45, 2.6), (.6, .8, 5.6), grey, S, .003)
box('PrepKick', (bx + .03, .03, 2.6), (.54, .06, 5.6), black, S)
box('PrepTop', (bx - .01, .88, 2.6), (.64, .045, 5.6), stone, S, .004)
for i in range(9):
    z = .11 + i * .622
    box('PrepDoor', (bx - .305, .45, z), (.018, .74, .604), grey, S, .003)
    box('PrepPull', (bx - .32, .76, z + .22), (.014, .012, .13), steel, S)
    box('UpBody', (PX - .17, 2.02, z), (.32, .72, .604), grey, S, .003)
    box('UpInner', (PX - .325, 2.02, z), (.008, .6, .5), black, S)
    quad('UpGlass', (PX - .333, 2.02, z), .5, .6, '-x', pglass, G)
    for k in range(4):
        bottle(PX - .36 + .02, 1.735 + (.3 if k > 1 else 0), z - .12 + .2 * (k % 2), .8, amber if (i + k) % 3 else white)
box('PrepLed', (PX - .3, 1.648, 2.6), (.03, .012, 5.4), cove, E)
box('PrepSplash', (PX - .004, 1.28, 2.6), (.012, .74, 5.6), white, S)
for z in (1.2, 2.9):
    faucet(PX - .16, .9, z, -math.pi / 2, chrome, .3, .16)
for z in (.4, .7, 2.0, 3.8, 4.3):
    flask(bx - .05, .9, z, 1.3, orange_l if z in (.7, 3.8) else None)
for zz in (.6, 2.8, 4.8):
    box('PrepLight', (5.5, H - .015, zz), (1.1, .02, .5), led, E)
box('Bin', (5.9, .2, 1.0), (.3, .4, .3), white, S, .02)

# ---------- 7. Tường sau: tủ hoá chất, bảng tuần hoàn, cửa ----------
fz = Z1 - .42
box('CabBack', (-2.75, 1.1, Z1 - .02), (2.2, 2.2, .03), oak, S)
for x in (-3.85, -2.75, -1.65):
    box('CabSide', (x, 1.1, Z1 - .21), (.03, 2.2, .42), oak, S, .002)
for y in (.05, .82, 1.27, 1.72, 2.19):
    box('CabShelf', (-2.75, y, Z1 - .21), (2.2, .028, .41), oak, S, .002)
for i in range(4):
    x = -3.575 + i * .55
    box('CabDoor', (x, .43, fz), (.535, .74, .02), navy, S, .003)
    box('CabPull', (x + (.2 if i % 2 == 0 else -.2), .62, fz - .02), (.012, .13, .014), steel, S, .002)
    quad('CabGlass', (x, 1.5, fz), .535, 1.34, '-z', cglass, G)
for r_, y in enumerate((.834, 1.284, 1.734)):
    for i in range(17):
        x = -3.74 + i * .124 + (.03 if i > 8 else 0)
        if random.random() < .88:
            bottle(x, y, Z1 - .24 + random.uniform(-.04, .06), random.uniform(.85, 1.15), random.choice((amber, amber, white, grey)))
box('PerFrame', (-.35, 1.85, Z1 - .015), (2.02, 1.32, .03), frame, S, .004)
quad('PerArt', (-.35, 1.85, Z1 - .032), 1.94, 1.235, '-z', art['Periodic'], A)
box('CellFrame', (1.17, 1.85, Z1 - .015), (.92, 1.32, .03), frame, S, .004)
quad('CellArt', (1.17, 1.85, Z1 - .032), .86, 1.235, '-z', art['Cell'], A)
quad('RulesArt', (2.0, 1.75, Z1 - .006), .56, .8, '-z', art['Rules'], A)
box('DoorFrame', (3.1, 1.08, Z1 - .02), (1.16, 2.16, .06), frame, S, .004)
box('DoorLeaf', (3.1, 1.05, Z1 - .05), (1.02, 2.06, .03), oak, S, .003)
box('DoorHandle', (2.68, 1.02, Z1 - .09), (.12, .02, .02), chrome, S, .004)

# ---------- 8. Nướng ----------
static = join(list(S.objects), 'LabRoom_Static')
glow = join(list(E.objects), 'LabRoom_Glow')
lamp = join(list(ELAMP.objects), 'LabRoom_GlowMainLamp')
glass = join(list(G.objects), 'LabRoom_Glass')
arts = join(list(A.objects), 'LabRoom_Art')
print(f'[room] static {len(static.data.polygons)} mặt; mở UV...', flush=True)
unwrap_bake_uv(static, 1.6 / args.size)
glass.hide_render = arts.hide_render = lamp.hide_render = True

print('[room] nướng AO...', flush=True)
ao = bake_ao(static, args.size, 12, .55)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def bake_light(name, filt):
    img = bpy.data.images.new(name, args.size, args.size, alpha=False, float_buffer=True)
    set_bake_target(static, img)
    bpy.ops.object.select_all(action='DESELECT')
    static.select_set(True)
    bpy.context.view_layer.objects.active = static
    bpy.ops.object.bake(type='DIFFUSE', pass_filter=filt)
    clear_bake_target(static)
    return pixels(img)[..., :3].copy()


def denoise(rgb):
    """Khử nhiễu lightmap bằng OpenImageDenoise qua compositor."""
    h, w = rgb.shape[:2]
    src = bpy.data.images.new('dn', w, h, float_buffer=True)
    src.pixels.foreach_set(np.dstack([rgb, np.ones((h, w), np.float32)]).ravel())
    path = os.path.join(bpy.app.tempdir, 'dn_src.exr')
    src.filepath_raw, src.file_format = path, 'OPEN_EXR'
    src.save()
    src = bpy.data.images.load(path)
    sc = bpy.data.scenes.new('dn')
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth = 'OPEN_EXR', '32'
    sc.use_nodes = True
    sc.camera = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    sc.collection.objects.link(sc.camera)
    nt = sc.node_tree
    nt.nodes.clear()
    i, d, o = (nt.nodes.new(t) for t in ('CompositorNodeImage', 'CompositorNodeDenoise', 'CompositorNodeComposite'))
    i.image = src
    nt.links.new(i.outputs[0], d.inputs[0])
    nt.links.new(d.outputs[0], o.inputs[0])
    sc.render.filepath = os.path.join(bpy.app.tempdir, 'dn_out.exr')
    bpy.ops.render.render(write_still=True, scene=sc.name)
    return pixels(bpy.data.images.load(sc.render.filepath))[..., :3].copy()


if not args.no_light:
    cycles(args.samples)
    scene.cycles.max_bounces = 6
    scene.cycles.sample_clamp_indirect = 4
    # Bầu trời qua cửa sổ: đèn vùng đặt ngay ngoài kính (ít nhiễu hơn chiếu bằng world)
    skyl = []
    for a, b in BAYS:
        ld = bpy.data.lights.new('Sky', 'AREA')
        ld.shape, ld.size, ld.size_y = 'RECTANGLE', b - a, WY1 - WY0
        ld.energy, ld.color = 34 * (b - a), (.86, .94, 1)
        ob = bpy.data.objects.new('Sky', ld)
        scene.collection.objects.link(ob)
        p = Vector((X0 - .25, (WY0 + WY1) / 2, (a + b) / 2))
        ob.matrix_world = THREE_TO_BLENDER @ Matrix.Translation(p) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')
        skyl.append(ob)
    print('[room] nướng ánh sáng trời + đèn...', flush=True)
    base = bake_light('LM_base', {'DIRECT', 'INDIRECT'})
    # Nắng: phần trực tiếp do Three.js tính thời gian thực, ở đây chỉ lấy ánh dội
    for o in skyl:
        o.hide_render = True
    glow.hide_render = True
    sd = bpy.data.lights.new('Sun', 'SUN')
    sd.energy, sd.color, sd.angle = 5.0, (1, .84, .64), .01
    so = bpy.data.objects.new('Sun', sd)
    scene.collection.objects.link(so)
    dirv = THREE_TO_BLENDER.to_3x3() @ Vector(L['sunDir'])
    so.rotation_mode = 'QUATERNION'
    so.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(dirv.normalized())
    print('[room] nướng nắng dội...', flush=True)
    bounce = bake_light('LM_sun', {'INDIRECT'})
    lm = denoise(base) + denoise(bounce)
    scale = float(np.percentile(lm[lm.sum(-1) > 0], 99.7))
    v = np.clip(lm / scale, 0, 1)
    srgb = np.where(v <= .0031308, v * 12.92, 1.055 * np.power(np.maximum(v, 1e-8), 1 / 2.4) - .055)
    out = bpy.data.images.new('LM_out', args.size, args.size, alpha=False)
    out.pixels.foreach_set(np.dstack([srgb, np.ones(srgb.shape[:2])]).astype(np.float32).ravel())
    out.filepath_raw, out.file_format = os.path.abspath(args.out.replace('.glb', '_light.webp')), 'WEBP'
    out.save(quality=92)
    json.dump({'scale': round(scale, 4), 'median': round(float(np.median(lm[lm.sum(-1) > 0])), 4)}, open(args.out.replace('.glb', '_light.json'), 'w'))
    print('[room] lightmap scale', scale, 'median', np.median(lm), flush=True)

attach_ao(static, ao)
glass.hide_render = arts.hide_render = glow.hide_render = lamp.hide_render = False
export_glb(args.out, [static, glow, lamp, glass, arts])
