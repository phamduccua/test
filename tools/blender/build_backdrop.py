"""Render phong cảnh ngoài cửa sổ (cọ, cây tán rộng, trời sáng) thành một ảnh nền cho Three.js.
Chạy: blender -b --factory-startup -P tools/blender/build_backdrop.py -- [--samples 40]"""
import argparse
import math
import os
import random
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from labkit import *

ap = argparse.ArgumentParser()
ap.add_argument('--samples', type=int, default=40)
ap.add_argument('--width', type=int, default=2048)
args = ap.parse_args(script_args())
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
random.seed(11)
src = bpy.data.collections.new('src')                          # nguồn để nhân bản, không render trực tiếp


def leaf_mat(name, c):
    m = make_mat(name, c, .55)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Transmission Weight'].default_value = 0
    b.inputs['Subsurface Weight'].default_value = .0
    nt = m.node_tree                                           # mỗi cụm lá lệch màu một chút
    info, hsv = nt.nodes.new('ShaderNodeObjectInfo'), nt.nodes.new('ShaderNodeHueSaturation')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = .55, 1.5
    hsv.inputs['Color'].default_value = (*c, 1)
    nt.links.new(info.outputs['Random'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], hsv.inputs['Value'])
    nt.links.new(hsv.outputs['Color'], b.inputs['Base Color'])
    return m


LEAVES = [leaf_mat('leafA', (.10, .20, .035)), leaf_mat('leafB', (.06, .14, .03)), leaf_mat('leafC', (.18, .24, .05)), leaf_mat('leafD', (.30, .17, .05))]
bark = make_mat('bark', (.13, .09, .06), .9)


def clump(name, mat, n=260, leaf=.085):
    bm = bmesh.new()
    for _ in range(n):
        d = Vector((random.gauss(0, 1), random.gauss(0, 1) * .7, random.gauss(0, 1))).normalized()
        p = d * random.uniform(.35, 1) * .5
        q = Vector((0, 0, 1)).rotation_difference((d + Vector((random.uniform(-.8, .8), random.uniform(.1, 1), random.uniform(-.8, .8)))).normalized())
        s = leaf * random.uniform(.7, 1.4)
        a = random.random() * 6.28
        pts = [(0, -1), (.42, -.3), (.36, .4), (0, 1), (-.36, .4), (-.42, -.3)]
        bm.faces.new([bm.verts.new(p + q @ Vector(((x * math.cos(a) - y * math.sin(a)) * s, (x * math.sin(a) + y * math.cos(a)) * s, 0))) for x, y in pts])
    return to_obj(bm, name, mat, src).data


CL = [clump(f'c{i}', LEAVES[(0, 1, 2, 0, 1, 3, 2, 1)[i]]) for i in range(8)]


def inst(me, p, s, rot):
    o = bpy.data.objects.new('i', me)
    o.matrix_world = THREE_TO_BLENDER @ Matrix.Translation(p) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Scale(s, 4) @ THREE_TO_BLENDER.inverted()
    sc.collection.objects.link(o)


def tree(x, y, z, h, r, kind):
    """Tán nhiều thuỳ chồng nhau để không ra hình cầu đều."""
    cyl('t', (x, y - 3, z), (x, y + h * .75, z), .14, bark, sc.collection, 8, .07)
    for _ in range(random.randint(6, 9)):
        lobe = Vector((x + random.gauss(0, .5) * r, y + h * random.uniform(.5, 1.02), z + random.gauss(0, .4) * r))
        lr = r * random.uniform(.38, .68)
        for _ in range(int(34 * lr)):
            d = Vector((random.gauss(0, 1), random.gauss(.15, .8), random.gauss(0, 1))).normalized() * random.uniform(.5, 1.12)
            me = CL[kind] if random.random() < .8 else CL[random.randrange(8)]
            inst(me, (lobe.x + d.x * lr, lobe.y + d.y * lr * .7, lobe.z + d.z * lr), random.uniform(.45, 1.0),
                 (random.uniform(-.5, .5), random.random() * 6.28, random.uniform(-.4, .4)))


def frond():
    bm = bmesh.new()
    n = 70
    for i in range(n):
        t = (i + 1) / n
        c = Vector((2.3 * t, .75 * math.sin(t * 2.1) - 1.05 * t * t, 0))
        ln = .75 * math.sin(math.pi * min(1, .12 + t * .86)) + .06
        for s in (-1, 1):
            tip = c + Vector((.38 * ln, -.42 * ln, s * ln))
            bm.faces.new([bm.verts.new(v) for v in (c + Vector((-.03, 0, 0)), c + Vector((.03, 0, 0)), tip)])
    return to_obj(bm, 'frond', leaf_mat('palm', (.13, .21, .05)), src).data


FR = frond()


def palm(x, y, z, h, s=1.0):
    cyl('pt', (x, y - 3, z), (x + .2, y + h, z), .16 * s, bark, sc.collection, 10, .1 * s)
    for i in range(44):
        inst(FR, (x + .2, y + h, z), s * random.uniform(.8, 1.1), (0, i * 2.4, random.uniform(-.95, .8)))


# Camera ở trong phòng nhìn ra; mặt đất thấp hơn (phòng ở tầng 2)
box('ground', (0, -4.2, -40), (160, .2, 100), leaf_mat('grass', (.12, .17, .05)), sc.collection)
for x in range(-30, 31, 2):
    tree(x + random.uniform(-1, 1), -4, -25 + random.uniform(-3, 3), random.uniform(5.2, 8.8), random.uniform(2.4, 3.8), random.randrange(4))
for x in (-16, -13, -10.4, -8.2, -6.1, -4.2, -2, .4, 2.6, 4.7, 7.2, 9.4, 12, 15):
    tree(x + random.uniform(-.6, .6), -4, -13 + random.uniform(-1.6, 1.6), random.uniform(3.6, 5.4), random.uniform(1.5, 2.2), random.randrange(4))
for x in (-10, -8, -6.2, -4.4, -2.7, -1, .8, 2.4, 4.2, 6, 8, 10):
    tree(x, -4, -8.6 + random.uniform(-.6, .6), random.uniform(1.4, 3.0), random.uniform(1.2, 1.9), random.randrange(3))
for x, z, h in ((-10.5, -15, 7.6), (-6.2, -17, 8.4), (-1.2, -15.5, 6.6), (3.8, -14.5, 7.4), (8.8, -17, 8.6), (13, -15, 7.2)):
    palm(x, -4, z, h, 1.15)

w = bpy.data.worlds.new('w')
sc.world = w
w.use_nodes = True
nt = w.node_tree
bg = nt.nodes['Background']
tc, sep, ramp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
nt.links.new(tc.outputs['Generated'], sep.inputs[0])
nt.links.new(sep.outputs['Z'], ramp.inputs[0])
ramp.color_ramp.elements[0].color = (1, .93, .82, 1)
ramp.color_ramp.elements[1].color = (.55, .74, .95, 1)
ramp.color_ramp.elements[1].position = .55
nt.links.new(ramp.outputs[0], bg.inputs[0])
bg.inputs[1].default_value = 1.15
sd = bpy.data.lights.new('s', 'SUN')
sd.energy, sd.color, sd.angle = 4.2, (1, .86, .66), .03
so = bpy.data.objects.new('s', sd)
sc.collection.objects.link(so)
so.rotation_euler = (math.radians(52), 0, math.radians(38))
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
cam.location, cam.rotation_euler = (0, 0, 1.4), (math.radians(90), 0, 0)
cam.data.sensor_width, cam.data.lens = 36, 18                  # góc ngang 90 độ
cam.data.dof.use_dof = True
cam.data.dof.focus_distance, cam.data.dof.aperture_fstop = 4, .55
sc.camera = cam
cycles(args.samples)
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 4
sc.render.resolution_x, sc.render.resolution_y = args.width, args.width // 2
sc.view_settings.view_transform = 'Standard'
sc.render.image_settings.file_format, sc.render.image_settings.quality = 'WEBP', 86
sc.render.filepath = os.path.abspath('public/models/outdoor.webp')
bpy.ops.render.render(write_still=True)
print('[backdrop]', os.path.getsize('public/models/outdoor.webp') // 1024, 'KB', flush=True)
