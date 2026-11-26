"""Render exercise demos from the solved joints that export.ts writes.

    blender -b --factory-startup -P scripts/demos/render.py -- \
        --poses poses.json --out frames/ [--size 500] [--samples 24] [--ids squat ...]

One clay figure built from metaballs, so joints blend like a sculpted mannequin.
The app's 2D poses lie in a plane: side views in the sagittal plane (x forward),
front views in the frontal plane (x to the side). Near limbs sit one hip-width
towards the camera, far limbs one hip-width away. Each pose is a PNG with a
transparent background and a soft floor shadow, named <id>/loop-00.png,
<id>/mistake-0.png.
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Euler, Quaternion, Vector

# figure units to metres: a thigh of 24 is about 45 cm
U = 0.019
CLAY = (0.74, 0.72, 0.68)
STEEL = (0.62, 0.64, 0.66)
PLATE = (0.10, 0.11, 0.12)
ACCENT = (0.77, 0.97, 0.31)   # Milo lime, sRGB

# body colour, roughness, tapered limbs, flat shading with outlines
LOOKS = {
    'clay': {'body': CLAY, 'rough': 0.55, 'taper': False, 'flat': False},
    'flat': {'body': (0.90, 0.92, 0.93), 'rough': 1.0, 'taper': False, 'flat': True},
    'graphite': {'body': (0.46, 0.48, 0.52), 'rough': 0.45, 'taper': True, 'flat': False},
}
LOOK = LOOKS['clay']

# which body parts light up for each muscle
REGIONS = {
    'quads': {'thigh'}, 'hamstrings': {'thigh'}, 'glutes': {'glute'}, 'calves': {'shin'},
    'chest': {'chest'}, 'back': {'chest', 'girdle'}, 'traps': {'girdle'}, 'shoulders': {'girdle'},
    'biceps': {'upper'}, 'triceps': {'upper'}, 'forearms': {'fore'}, 'core': {'belly'},
}
LIT = set()
SEE_THROUGH = False


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument('--poses', required=True)
    p.add_argument('--out', required=True)
    p.add_argument('--size', type=int, default=500)
    p.add_argument('--samples', type=int, default=24)
    p.add_argument('--ids', nargs='*', default=[])
    p.add_argument('--look', choices=list(LOOKS), default='clay')
    p.add_argument('--cam', choices=['angle', 'side'], default='angle')
    p.add_argument('--glow', nargs='*', default=[], help='muscles to light up, e.g. quads glutes core')
    p.add_argument('--only', nargs='*', default=[], help='just these shots, e.g. loop-00 loop-12')
    return p.parse_args(sys.argv[sys.argv.index('--') + 1:])


def linear(srgb):
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb) + (1.0,)


def material(name, color, roughness, metallic=0.0, sheen=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = linear(color)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Sheen Weight'].default_value = sheen
    return mat


def body_material():
    if not LOOK['flat']:
        return material('body', LOOK['body'], LOOK['rough'], sheen=0.3)
    # mostly its own colour, a little shading so the limbs still read as round
    mat = material('body', LOOK['body'], 1.0)
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Emission Color'].default_value = linear(LOOK['body'])
    bsdf.inputs['Emission Strength'].default_value = 0.55
    return mat


def glow_material():
    tint = tuple(b + (a - b) * 0.6 for a, b in zip(ACCENT, LOOK['body']))
    mat = material('lit', tint, LOOK['rough'])
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Emission Color'].default_value = linear(tint)
    bsdf.inputs['Emission Strength'].default_value = 0.55 if LOOK['flat'] else 0.12
    return mat


# ---------- the scene ----------

def scene(size, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x = size
    sc.render.resolution_y = round(size / 1.25)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    if LOOK['flat']:
        sc.render.use_freestyle = True
        sc.render.line_thickness_mode = 'ABSOLUTE'
        sc.render.line_thickness = 1.6 * size / 500
        fs = sc.view_layers[0].freestyle_settings
        if not fs.linesets:
            fs.linesets.new('outline')
        # every line set needs a style; the empty factory scene has none
        for ls in fs.linesets:
            ls.select_by_visibility = True
            ls.linestyle = ls.linestyle or bpy.data.linestyles.new('outline')
            ls.linestyle.color = (0.05, 0.06, 0.07)
            ls.linestyle.thickness = 1.6 * size / 500
    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.5, 0.5, 0.5, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.15
    sc.world = world

    bpy.ops.mesh.primitive_plane_add(size=2000)
    floor = bpy.context.object
    floor.is_shadow_catcher = True

    def light(name, energy, size_, loc):
        data = bpy.data.lights.new(name, 'AREA')
        data.energy = energy
        data.size = size_
        obj = bpy.data.objects.new(name, data)
        obj.location = loc
        obj.rotation_euler = (Vector((0, 0, 0.9)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(obj)

    light('key', 110, 2.0, (2.4, -2.2, 3.0))
    light('fill', 30, 4.0, (-2.6, -2.4, 1.4))
    light('rim', 90, 1.2, (-1.2, 2.6, 2.4))

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc, cam


# ---------- the figure ----------

class Figure:
    """Metaball elements re-placed for every pose."""

    def __init__(self):
        self.balls = {}
        for name, mat in (('body', body_material()), ('lit', glow_material())):
            mb = bpy.data.metaballs.new(name)
            mb.resolution = 0.012
            mb.render_resolution = 0.006
            mb.threshold = 0.3
            obj = bpy.data.objects.new(name, mb)
            obj.data.materials.append(mat)
            bpy.context.scene.collection.objects.link(obj)
            self.balls[name] = mb
        self.mb = self.balls['body']

    def clear(self):
        for mb in self.balls.values():
            mb.elements.clear()

    def part(self, region):
        """the parts after this call go to the lit body when their region is working"""
        self.mb = self.balls['lit' if region in LIT else 'body']

    def ball(self, at, r):
        e = self.mb.elements.new(type='BALL')
        e.co = at
        e.radius = r
        e.stiffness = 4.0

    def limb(self, a, b, r1, r2):
        """a limb, thicker at a when the look tapers"""
        if not LOOK['taper']:
            return self.capsule(a, b, (r1 + r2) / 2)
        a, b = Vector(a), Vector(b)
        n = 14
        for k in range(n + 1):
            t = k / n
            e = self.mb.elements.new(type='BALL')
            e.co = a.lerp(b, t)
            e.radius = (r1 + (r2 - r1) * t) * 1.15
            e.stiffness = 2.0

    def capsule(self, a, b, r):
        a, b = Vector(a), Vector(b)
        d = b - a
        e = self.mb.elements.new(type='CAPSULE')
        e.co = (a + b) / 2
        e.radius = r
        e.size_x = max(d.length / 2, 1e-4)
        e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized()) if d.length > 1e-6 else Quaternion()
        e.stiffness = 4.0


class Gear:
    """Equipment, rebuilt for every pose from the anchors the exporter worked out."""

    def __init__(self):
        self.steel = material('steel', STEEL, 0.3, metallic=1.0)
        self.plate = material('plate', PLATE, 0.45)
        self.ring = material('ring', (0.30, 0.31, 0.33), 0.4)  # lime is kept for the working muscle
        self.ghost = material('ghost', PLATE, 0.45)
        self.ghost.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.16
        self.pad = material('pad', (0.16, 0.17, 0.19), 0.7)
        self.wood = material('wood', (0.55, 0.42, 0.30), 0.6)
        self.band = material('band', (0.80, 0.42, 0.22), 0.5)
        self.skin = body_material()
        self.objs = []

    def clear(self):
        for o in self.objs:
            bpy.data.objects.remove(o, do_unlink=True)
        self.objs = []

    def _keep(self, mat, smooth=True):
        o = bpy.context.object
        if smooth:
            bpy.ops.object.shade_smooth()
        o.data.materials.append(mat)
        self.objs.append(o)
        return o

    def rod(self, a, b, r, mat, vertices=32):
        """a cylinder from point a to point b"""
        d = b - a
        if d.length < 1e-6:
            return
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, location=(a + b) / 2, vertices=vertices)
        self._keep(mat).rotation_mode = 'QUATERNION'
        bpy.context.object.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())

    def ball(self, at, r, mat):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=at, segments=32, ring_count=16)
        self._keep(mat)

    def block(self, lo, hi, mat, bevel=0.15):
        """an axis-aligned box between two corners, edges softened"""
        lo, hi = Vector(lo), Vector(hi)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(lo + hi) / 2)
        o = self._keep(mat, smooth=False)
        o.scale = hi - lo
        mod = o.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel * min(hi - lo)
        mod.segments = 3

    def slab(self, a, b, width, thick, mat):
        """a flat pad lying along a to b, width across the body"""
        d = b - a
        if d.length < 1e-6:
            return
        bpy.ops.mesh.primitive_cube_add(size=1, location=(a + b) / 2)
        o = self._keep(mat, smooth=False)
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = Vector((1, 0, 0)).rotation_difference(d.normalized())
        o.scale = (d.length, width, thick)
        mod = o.modifiers.new('bevel', 'BEVEL')
        mod.width = 0.3 * thick
        mod.segments = 3

    def barbell(self, at, plate_r):
        across = Vector((0, 1, 0))
        self.rod(at - across * 57 * U, at + across * 57 * U, 0.6 * U, self.steel)
        for s in (-1, 1):
            c = at + across * s * 33 * U
            # the near plate would hide the body, so it is see-through
            near = s < 0 and SEE_THROUGH
            self.rod(c - across * 1.6 * U, c + across * 1.6 * U, plate_r * U, self.ghost if near else self.plate, 48)
            if near:
                continue
            ring = c + across * s * 1.7 * U
            self.rod(ring - across * 0.2 * U, ring + across * 0.2 * U, plate_r * 0.55 * U, self.ring, 48)

    def dumbbell(self, at, r):
        across = Vector((0, 1, 0))
        self.rod(at - across * 6 * U, at + across * 6 * U, 0.8 * U, self.steel)
        for s in (-1, 1):
            c = at + across * s * 6.5 * U
            self.rod(c - across * 2 * U, c + across * 2 * U, r * U, self.plate, 6)

    def kettlebell(self, hand, r):
        self.ball(hand + Vector((0, 0, -(r + 2.5) * U)), r * U, self.plate)
        self.rod(hand + Vector((0, 0, -2.5 * U)), hand, 0.8 * U, self.steel)


def build_gear(gear, view, b, wrists):
    """Everything in the poses' gear list. wrists are the 3D hands, near then far."""
    P = lambda p, lat=0.0: to3d(view, p, lat)
    side = view == 'side'
    for g in b.get('gear', []):
        k, pt = g['k'], P(g['pt'])
        if k in ('bb', 'smith', 'ez', 'trap'):
            gear.barbell(pt, 9.5 if k == 'ez' else 11.5)
            if k == 'smith':
                for s in (-1, 1):
                    gear.rod(P((g['pt'][0] - 3, 0), s * 40), P((g['pt'][0] - 3, -130), s * 40), 1.2 * U, gear.steel)
        elif k == 'db':
            r = g.get('r', 4.8)
            if g.get('at'):
                gear.dumbbell(pt if not side else P(g['pt'], -(SHOULDER + 1)), r)
            else:
                for w in wrists:
                    gear.dumbbell(w, r)
        elif k == 'kb':
            r = g.get('r', 5.6)
            if g.get('at') and g['at'] not in ('wr', 'wrF'):
                gear.ball(pt, r * U, gear.plate)
            else:
                if side and not g.get('w') and not g.get('at'):
                    # one bell, both hands round the handle
                    gear.kettlebell((wrists[0] + wrists[1]) / 2, r)
                else:
                    for w in (wrists[:1] if g.get('w') or g.get('at') else wrists):
                        gear.kettlebell(w, r)
        elif k == 'pad':
            if 'x2' in g:
                a, z = (g.get('x', 0), g.get('y', 0)), (g['x2'], g.get('y2', 0))
            else:
                half = g.get('l', 20) / 2
                ang = math.radians(g.get('a', 90))
                d = (math.sin(ang) * half, math.cos(ang) * half)
                a, z = (g['pt'][0] - d[0], g['pt'][1] - d[1]), (g['pt'][0] + d[0], g['pt'][1] + d[1])
            A, Z = P(a), P(z)
            gear.slab(A, Z, 15 * U, 3 * U, gear.pad)
            if g.get('h'):
                ts = (0.12, 0.88) if g['h'] == 2 else (0.5,)
                for t in ts:
                    m = (a[0] + (z[0] - a[0]) * t, a[1] + (z[1] - a[1]) * t)
                    gear.rod(P((m[0], m[1] + 2.5)), P((m[0], 0)), 1.4 * U, gear.steel)
        elif k == 'roller':
            r = g.get('r', 3.6)
            across = Vector((0, 1, 0))
            gear.rod(pt - across * 12 * U, pt + across * 12 * U, r * U, gear.pad)
        elif k == 'frame':
            gear.rod(P((g.get('x', 0), g.get('y', 0))), P((g.get('x2', 0), g.get('y2', 0))), 1.3 * U, gear.steel)
        elif k == 'box':
            x, h, w = g.get('x', 0), g.get('h', 20), g.get('w', 20)
            lo, hi = P((x, 0), -16), P((x + w, -h), 16)
            gear.block((min(lo.x, hi.x), min(lo.y, hi.y), 0), (max(lo.x, hi.x), max(lo.y, hi.y), hi.z), gear.wood, 0.06)
        elif k == 'pullbar':
            across = Vector((0, 1, 0))
            if side:
                gear.rod(pt - across * 34 * U, pt + across * 34 * U, 1.0 * U, gear.steel)
            else:
                # the bar runs across the screen, 16 past each hand
                l, r = sorted(w.y for w in wrists)
                gear.rod(Vector((pt.x, l - 16 * U, pt.z)), Vector((pt.x, r + 16 * U, pt.z)), 1.0 * U, gear.steel)
        elif k == 'wall':
            x = g.get('x', 0)
            gear.block(P((x, 0), -40) + Vector((0, 0, 0)), P((x + 2, -112), 40), gear.pad, 0.02)
        elif k == 'cable':
            x, y = g.get('x', 30), g.get('y', -60)
            top = min(y, -70) - 8
            # from the front the stack stands behind the body
            depth = (-5, 5) if side else (16, 26)
            gear.block(P((x - 4, 0), depth[0]), P((x + 4, top), depth[1]), gear.pad, 0.08)
            pulley = P((x, y))
            gear.ball(pulley, 2.4 * U, gear.steel)
            gear.rod(pulley, pt if g.get('at') else wrists[0], 0.35 * U, gear.steel, 12)
            if side and g.get('w'):
                gear.rod(pulley, wrists[1], 0.35 * U, gear.steel, 12)
            if not side and g.get('w'):
                x2 = 2 * b['hip'][0] - x
                gear.block(P((x2 - 4, 0), depth[0]), P((x2 + 4, top), depth[1]), gear.pad, 0.08)
                gear.ball(P((x2, y)), 2.4 * U, gear.steel)
                gear.rod(P((x2, y)), wrists[1], 0.35 * U, gear.steel, 12)
        elif k == 'band':
            src = P(g['from']) if g.get('from') else P((g.get('x', 0), g.get('y', 0)))
            if not g.get('from'):
                gear.rod(P((g.get('x', 0) + 2, 0)), P((g.get('x', 0) + 2, -118)), 1.3 * U, gear.steel)
            gear.rod(src, pt if g.get('at') else wrists[0], 0.6 * U, gear.band, 12)
        elif k == 'lm':
            # a bar from a floor pivot through the hands, a plate on the end
            pivot, hand = P((g.get('x', 60), -2)), P(g['pt'])
            d = (hand - pivot).normalized()
            gear.rod(pivot, hand + d * 5 * U, 1.0 * U, gear.steel)
            c = hand + d * g.get('l', 10) * U
            gear.rod(c - d * 1.6 * U, c + d * 1.6 * U, g.get('r', 9) * U, gear.plate, 48)
        elif k == 'wheel':
            across = Vector((0, 1, 0))
            gear.rod(pt - across * 10 * U, pt + across * 10 * U, 0.7 * U, gear.steel)
            gear.rod(pt - across * 2.5 * U, pt + across * 2.5 * U, g.get('r', 5.5) * U, gear.plate, 48)
        elif k == 'sled':
            x, y = g['pt']
            for lat in (-10, 10):
                gear.rod(P((x, y), lat), P((x + 10, -16), lat), 1.0 * U, gear.steel)
                gear.rod(P((x + 2, -1.5), lat), P((x + 38, -1.5), lat), 1.0 * U, gear.steel)
            gear.block(P((x + 6, -3), -12), P((x + 34, -16), 12), gear.plate, 0.05)
        elif k == 'rower':
            x0, x1 = g.get('x', -40), g.get('x2', 50)
            gear.slab(P((x0, -6)), P((x1, -6)), 8 * U, 2 * U, gear.pad)
            gear.rod(P((x0, -5)), P((x0, 0)), 1.2 * U, gear.steel)
            fly = P((x1 + 6, -16))
            gear.rod(fly - Vector((0, 4 * U, 0)), fly + Vector((0, 4 * U, 0)), 10 * U, gear.plate, 48)
            hands = (wrists[0] + wrists[1]) / 2
            gear.rod(P((x1 + 2, -18)), hands, 0.35 * U, gear.steel, 12)
            gear.rod(wrists[0], wrists[1], 0.8 * U, gear.steel)
            hip = b['hip']
            gear.slab(P((hip[0] - 6, hip[1] + 5.5)), P((hip[0] + 6, hip[1] + 5.5)), 12 * U, 2 * U, gear.pad)
            gear.slab(P((x1 - 16, -20)), P((x1 - 13, -6)), 14 * U, 1.5 * U, gear.pad)
        elif k == 'bike':
            cx, hip = g.get('x', 26), b['hip']
            fan = P((cx, -20))
            gear.rod(fan - Vector((0, 3 * U, 0)), fan + Vector((0, 3 * U, 0)), 18 * U, gear.plate, 64)
            post = (cx - 14, -24)
            gear.rod(P((hip[0], hip[1] + 6)), P(post), 1.5 * U, gear.steel)
            gear.rod(P(post), P((post[0], 0)), 1.5 * U, gear.steel)
            gear.slab(P((post[0] - 6, 0)), P((post[0] + 20, 0)), 16 * U, 1.5 * U, gear.steel)
            gear.slab(P((hip[0] - 6, hip[1] + 6)), P((hip[0] + 6, hip[1] + 6)), 12 * U, 2.5 * U, gear.pad)
            gear.ball(P(post), 2.6 * U, gear.steel)
            for w in wrists:
                gear.rod(w, P((cx - 6, -26), (w.y / U) * 0.5), 1.0 * U, gear.steel)
        elif k == 'tread':
            rise = g.get('h', 7)
            gear.slab(P((-36, -0.5)), P((36, -0.5 - rise)), 32 * U, 2 * U, gear.pad)
            for lat in (-16, 16):
                gear.rod(P((36, -0.5 - rise), lat), P((40, -62), lat), 1.3 * U, gear.steel)
                gear.rod(P((40, -62), lat), P((26, -66), lat), 1.3 * U, gear.steel)
            gear.rod(P((40, -62), -16), P((40, -62), 16), 1.3 * U, gear.steel)
        elif k == 'rope':
            # a loop from hand to hand, under the feet at the start of the turn, over the head halfway
            low = max(b['toe'][0][1], b['heel'][0][1], b['toe'][1][1], b['heel'][1][1]) + 4
            y = low + (b['head'][1] - 12 - low) * b['p']
            a, z = wrists
            ya = -(a.z + z.z) / 2 / U
            yc = (y - 0.25 * ya) / 0.75
            spread = 13 * U
            mid_x = (a.x + z.x) / 2
            c1 = Vector((mid_x, a.y - spread, -yc * U))
            c2 = Vector((mid_x, z.y + spread, -yc * U))
            pts = []
            for i in range(25):
                t = i / 24
                pts.append(a * (1 - t) ** 3 + c1 * 3 * (1 - t) ** 2 * t + c2 * 3 * (1 - t) * t * t + z * t ** 3)
            for p0, p1 in zip(pts, pts[1:]):
                gear.rod(p0, p1, 0.45 * U, gear.band, 8)
        elif k == 'hand':
            # the hand bends at the wrist with a dumbbell in it
            ang = math.radians(b['fa'][0] + g.get('a', 60) * (b['p'] * 2 - 1))
            w = wrists[0]
            tip = w + Vector((math.sin(ang) * U, 0, -math.cos(ang) * U)) * g.get('l', 5)
            gear.rod(w, tip, 2.0 * U, gear.skin)
            gear.dumbbell(tip, 4.6)
        elif k == 'belt':
            low = P((g['pt'][0], min(-7, g['pt'][1] + 26)))
            gear.rod(pt, low, 0.5 * U, gear.steel, 12)
            gear.rod(low - Vector((0, 1.5 * U, 0)), low + Vector((0, 1.5 * U, 0)), 6.5 * U, gear.plate, 48)
        elif k == 'dip':
            for s in (-1, 1):
                gear.rod(P(g['pt'], s * 12), P((g['pt'][0], g['pt'][1] + 34), s * 12), 1.2 * U, gear.steel)


def to3d(view, p, lateral=0.0):
    """2D figure point to 3D; lateral is figure units towards the far side (-near, +far)."""
    x, y = p
    if view == 'side':
        return Vector((x * U, lateral * U, -y * U))
    return Vector((-lateral * U, x * U, -y * U))


def ik(root, target, l1, l2, pole):
    """Two bones from root to target, the middle joint pushed towards pole."""
    d = target - root
    reach = min(max(d.length, abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4)
    axis = d.normalized()
    along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach)
    h = math.sqrt(max(l1 * l1 - along * along, 0))
    side = pole - axis * pole.dot(axis)
    if side.length < 1e-6:
        side = Vector((0, 0, -1)) - axis * -axis.z
    return root + axis * along + side.normalized() * h


# how far apart the hands sit for each place a bar can rest, in figure units from the midline
GRIP = {'back': 22, 'rack': 12, 'wr': 17}
SHOULDER, HIP = 9.0, 5.5


def build(fig, gear, view, b):
    fig.clear()
    gear.clear()
    side_view = view == 'side'
    P = lambda p, lat=0.0: to3d(view, p, lat)

    hip, neck = Vector(b['hip']), Vector(b['neck'])
    # the spine bows towards the back by cv
    front = math.radians(b['t'] - 90)
    back = Vector((-math.sin(front), -math.cos(front)))
    mid = (hip + neck) / 2 + back * b.get('cv', 0) * 0.8
    chest = mid + (neck - mid) * 0.45

    if side_view:
        sh = [P(b['sh'][0], -SHOULDER), P(b['sh'][1], SHOULDER)]
        hp = [P(b['hp'][0], -HIP), P(b['hp'][1], HIP)]
    else:
        sh = [P(b['sh'][0]), P(b['sh'][1])]
        hp = [P(b['hp'][0]), P(b['hp'][1])]

    big = 1.1 if LOOK['taper'] else 1.0
    # from the side the glutes are their own mass behind the hips; from the front, the pelvis
    fig.part('pelvis' if side_view else 'glute')
    fig.capsule(hp[0], hp[1], 5.4 * U)
    if side_view:
        fig.part('glute')
        for p in hp:
            fig.ball(p + to3d(view, back * 3.2), 4.6 * U)
    fig.part('belly')
    fig.capsule(P(hip), P(mid), 5.6 * U)
    fig.part('chest')
    fig.capsule(P(mid), P(chest), 6.4 * U * big)
    fig.ball(P(chest), 7.2 * U * big)
    fig.part('girdle')
    fig.capsule(sh[0], sh[1], 4.2 * U * big)
    fig.capsule(P(chest), (sh[0] + sh[1]) / 2, 5.0 * U * big)
    fig.part('head')
    fig.capsule(P(neck), P(b['head']), 2.5 * U)
    fig.ball(P(b['head']), (5.8 if LOOK['taper'] else 6.4) * U)

    held = [g for g in b.get('gear', []) if g['k'] in ('bb', 'smith', 'ez', 'trap')]
    wrists = []
    for i in (0, 1):
        lat = (-1, 1)[i]
        if side_view:
            two_hands = any(g['k'] == 'kb' and not g.get('w') and not g.get('at') for g in b.get('gear', []))
            grip = GRIP.get(b.get('bar_at') or 'wr', 17) if held else 3 if two_hands else SHOULDER + 1
            wr = P(b['wr'][i], lat * grip)
            # a bar on the back wants the elbows down; otherwise follow the 2D elbow
            pole = Vector((0, 0, -1)) if b.get('bar_at') == 'back' else P(b['el'][i], lat * (SHOULDER + 2)) - (sh[i] + wr) / 2
            el = ik(sh[i], wr, 17 * U, 15 * U, pole)
            kn, an = P(b['kn'][i], lat * HIP), P(b['an'][i], lat * HIP)
            heel, toe = P(b['heel'][i], lat * HIP), P(b['toe'][i], lat * HIP)
        else:
            el, wr = P(b['el'][i]), P(b['wr'][i])
            kn, an, heel, toe = P(b['kn'][i]), P(b['an'][i]), P(b['heel'][i]), P(b['toe'][i])
        fig.part('upper')
        fig.limb(sh[i], el, 3.5 * U, 2.6 * U)
        fig.part('fore')
        fig.limb(el, wr, 2.8 * U, 2.1 * U)
        fig.part('hand')
        fig.ball(wr, 2.7 * U)
        wrists.append(wr)
        fig.part('thigh')
        fig.limb(hp[i], kn, 5.6 * U, 3.7 * U)
        fig.part('shin')
        fig.limb(kn, an, 3.9 * U, 2.6 * U)
        fig.part('foot')
        fig.capsule(heel, toe, 2.2 * U)

    build_gear(gear, view, b, wrists)


def frame_camera(cam, view, poses, side_on=False):
    """Aim a 3/4 orthographic camera at everything the loop covers."""
    pts = []
    for b in poses:
        for k in ('hip', 'neck', 'head'):
            pts.append(to3d(view, b[k]))
        for k in ('wr', 'an', 'toe', 'heel', 'kn', 'el'):
            for i, lat in enumerate((-12, 12)):
                pts.append(to3d(view, b[k][i], lat))
        for g in b.get('gear', []):
            if g['k'] in ('bb', 'smith', 'ez', 'trap'):
                for s in (-1, 1):
                    for z in (-12, 12):
                        pts.append(to3d(view, g['pt']) + Vector((0, s * 36 * U, z * U)))
            elif g['k'] in ('pad', 'box', 'roller', 'frame', 'pullbar', 'dip', 'db', 'kb'):
                pts.append(to3d(view, g['pt']))
                if 'x2' in g:
                    pts.append(to3d(view, (g['x2'], g.get('y2', 0))))
                if 'x' in g and g['k'] != 'cable':
                    pts.append(to3d(view, (g['x'], g.get('y', 0))))
            # the big machines: the points that bound them
            x, x2 = g.get('x', 0), g.get('x2', 0)
            extra = {
                'lm': [(x, -2), (g['pt'][0], g['pt'][1] - 10)],
                'sled': [(g['pt'][0] + 38, -16), (g['pt'][0] + 38, 0)],
                'rower': [(g.get('x', -40), 0), (g.get('x2', 50) + 16, -26)],
                'bike': [(g.get('x', 26) + 18, -38), (g.get('x', 26) + 18, 0), (g.get('x', 26) - 18, -2)],
                'tread': [(-36, 0), (40, -66)],
                'wheel': [(g['pt'][0], g['pt'][1] + 5.5)],
            }.get(g['k'], [])
            pts += [to3d(view, q) for q in extra]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre = (lo + hi) / 2
    # side views look from the near side (-y), turned a little towards the front (+x),
    # so the figure still faces right as in the app; front views look from +x, turned a little
    el = math.radians(4 if side_on else 9)
    a = math.radians(0 if side_on else 48 if view == 'side' else 24)
    flat = Vector((math.sin(a), -math.cos(a), 0)) if view == 'side' else Vector((math.cos(a), -math.sin(a), 0))
    d = (flat * math.cos(el) + Vector((0, 0, math.sin(el)))).normalized()
    cam.location = centre + d * 10
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    # fit: project the corners onto the camera plane
    rot = cam.rotation_euler.to_matrix()
    right, up = rot.col[0], rot.col[1]
    xs, ys = [], []
    for p in pts:
        v = p - centre
        xs.append(v.dot(right))
        ys.append(v.dot(up))
    w = (max(xs) - min(xs)) * 1.05
    h = (max(ys) - min(ys)) * 1.05
    cam.data.ortho_scale = max(w, h * 1.25)
    # nudge so the figure is centred in the frame
    cam.location += right * (max(xs) + min(xs)) / 2 + up * (max(ys) + min(ys)) / 2


def main():
    global LOOK, SEE_THROUGH
    args = parse_args()
    LOOK = LOOKS[args.look]
    SEE_THROUGH = args.cam == 'side'
    data = json.load(open(args.poses))
    if args.ids:
        data = [d for d in data if d['id'] in args.ids]
    sc, cam = scene(args.size, args.samples)
    fig, gear = Figure(), Gear()
    for ex in data:
        out = os.path.join(args.out, ex['id'])
        os.makedirs(out, exist_ok=True)
        LIT.clear()
        for m in args.glow or [ex.get('muscle')]:
            LIT.update(REGIONS.get(m, ()))
        frame_camera(cam, ex['view'], ex['loop'] + ex['mistakes'], args.cam == 'side')
        shots = [(f'loop-{i:02d}', b) for i, b in enumerate(ex['loop'])]
        shots += [(f'mistake-{i}', b) for i, b in enumerate(ex['mistakes'])]
        if args.only:
            shots = [x for x in shots if x[0] in args.only]
        for name, b in shots:
            build(fig, gear, ex['view'], b)
            sc.render.filepath = os.path.join(out, name + '.png')
            bpy.ops.render.render(write_still=True)
        print(f'rendered {ex["id"]}: {len(shots)} poses', flush=True)


main()
