"""The five instruments on the public Home and Instruments pages (doc 26 §4.8), rendered in Blender.

    blender -b --factory-startup -P scripts/art/instruments.py -- <png dir> [name ...] [--quick]
    python scripts/art/webp.py <png dir> apps/web/public/art/instruments

Every shape is built here from real measurements in millimetres, so nothing is traced from a photograph
or taken from a model library, and no maker's headstock, logo or badge is copied. Each picture has a
transparent ground and keeps its own shadow, so one file stands on its plate in both themes.
"""

import math
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

MM = 0.01  # 1 Blender unit is 100 mm
TAU = math.tau
ASPECT = 7 / 4


# --- materials -----------------------------------------------------------------------------------


def srgb(hexa):
    parts = [int(hexa[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return (*[c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in parts], 1)


class Mat:
    """A Principled surface, with a few words for the textures the instruments need."""

    def __init__(self, name, color="808080", metal=0.0, rough=0.4, coat=0.0, coat_rough=0.03, **more):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.b = next(n for n in self.t.nodes if n.type == "BSDF_PRINCIPLED")
        for key, value in {
            "Base Color": srgb(color),
            "Metallic": metal,
            "Roughness": rough,
            "Coat Weight": coat,
            "Coat Roughness": coat_rough,
            **more,
        }.items():
            self.b.inputs[key].default_value = value

    def node(self, kind, **values):
        n = self.t.nodes.new(kind)
        for key, value in values.items():
            if hasattr(n, key):
                setattr(n, key, value)
            else:
                n.inputs[key].default_value = value
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def coords(self, scale, kind="Object", rotate=(0, 0, 0)):
        c, mp = self.node("ShaderNodeTexCoord"), self.node("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = scale
        mp.inputs["Rotation"].default_value = rotate
        self.link(c.outputs[kind], mp.inputs["Vector"])
        return mp.outputs["Vector"]

    def ramp(self, fac, stops):
        r = self.node("ShaderNodeValToRGB")
        e = r.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for el, (at, color) in zip(e, stops):
            el.position, el.color = at, srgb(color)
        self.link(fac, r.inputs["Fac"])
        return r.outputs["Color"]

    def noise(self, vector, scale=1.0, detail=6.0, rough=0.55, distort=0.0):
        n = self.node("ShaderNodeTexNoise", Scale=scale, Detail=detail, Roughness=rough, Distortion=distort)
        self.link(vector, n.inputs["Vector"])
        return n.outputs["Fac"]

    def mix(self, a, b, fac, mode="MULTIPLY"):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=mode)
        if isinstance(fac, float):
            n.inputs[0].default_value = fac
        else:
            self.link(fac, n.inputs[0])
        for socket, value in ((n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(value, str):
                socket.default_value = srgb(value)
            else:
                self.link(value, socket)
        return n.outputs[2]

    def base(self, color):
        self.link(color, self.b.inputs["Base Color"])
        return self

    def bump(self, height, strength=0.1, distance=0.01, coat=False):
        n = self.node("ShaderNodeBump", Strength=strength, Distance=distance)
        self.link(height, n.inputs["Height"])
        self.link(n.outputs["Normal"], self.b.inputs["Normal"])
        if coat:
            self.link(n.outputs["Normal"], self.b.inputs["Coat Normal"])
        return self


def wood(name, stops, across=34.0, along=0.5, axis="Y", pores=0.0, coat=1.0, rough=0.42, coat_rough=0.04):
    """Straight grain along one axis: broad figure, fine lines, and pores in an open-grained wood."""
    m = Mat(name, rough=rough, coat=coat, coat_rough=coat_rough)
    s = {
        "X": (along, across, across),
        "Y": (across, along, across),
        "Z": (across, across, along),
    }[axis]
    fine = m.noise(m.coords(s), 1.0, 4, 0.6, 0.15)
    wide = m.noise(m.coords(tuple(v * 0.16 for v in s)), 1.0, 5, 0.55, 0.6)
    both = m.node("ShaderNodeMath", operation="MULTIPLY_ADD")
    both.inputs[1].default_value = 0.5
    half = m.node("ShaderNodeMath", operation="MULTIPLY")
    half.inputs[1].default_value = 0.5
    m.link(wide, half.inputs[0])
    m.link(fine, both.inputs[0])
    m.link(half.outputs[0], both.inputs[2])
    color = m.ramp(both.outputs[0], stops)
    if pores:
        dark = m.noise(m.coords(tuple(v * (3.4 if v == across else 5.0) for v in s)), 1.0, 2, 0.5)
        color = m.mix(color, m.ramp(dark, [(0.34, "1c100a"), (0.47, "ffffff")]), pores)
    return m.base(color)


def chrome(rough=0.09):
    return Mat("chrome", "e4e6ea", 1.0, rough)


# --- shapes --------------------------------------------------------------------------------------


def add(ob, mat=None, parent=None):
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        ob.data.materials.append(mat.m if isinstance(mat, Mat) else mat)
    if parent:
        ob.parent = parent
    return ob


def empty(at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    e = add(bpy.data.objects.new("group", None), parent=parent)
    e.location = [v * MM for v in at]
    e.rotation_euler = rot
    return e


def smooth(points, soft=0.0, n=720):
    """A closed outline through the points (Catmull-Rom), evened out and softened by `soft` mm."""
    p = np.array(points, float)
    k = len(p)
    out = []
    for i in range(k):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % k], p[(i + 2) % k]
        for t in np.linspace(0, 1, 40, endpoint=False):
            out.append(
                0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
            )
    q = np.array(out)
    step = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0, append=q[:1]), axis=1))]
    at = np.linspace(0, step[-1], n, endpoint=False)
    q = np.c_[[np.interp(at, step, np.r_[q[:, i], q[0, i]]) for i in (0, 1)]].T
    if soft:
        w = soft / (step[-1] / n)
        r = int(3 * w) + 1
        g = np.exp(-0.5 * (np.arange(-r, r + 1) / w) ** 2)
        g /= g.sum()
        q = np.c_[[np.convolve(np.r_[q[-r:, i], q[:, i], q[:r, i]], g, "valid") for i in (0, 1)]].T
    return q


def inset(q, by):
    """The outline moved inwards (outwards when negative) along its normals."""
    q = np.array(q, float)
    d = np.roll(q, -1, 0) - np.roll(q, 1, 0)
    normal = np.c_[-d[:, 1], d[:, 0]] / np.linalg.norm(d, axis=1)[:, None]
    area = np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
    return q + normal * by * (1 if area > 0 else -1)


def circle(x, y, r, n=96):
    a = np.linspace(0, TAU, n, endpoint=False)
    return np.c_[x + r * np.cos(a), y + r * np.sin(a)]


def rounded(x0, y0, x1, y1, r, n=10):
    out = []
    for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 1), (x0 + r, y0 + r, 2), (x1 - r, y0 + r, 3)):
        for t in np.linspace(0, 1, n):
            a = (a0 + t) * TAU / 4
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return np.array(out)


def plate(loops, z0, z1, mat, edge=0.0, parent=None):
    """Outlines cut from a sheet between two heights: the loops after the first are holes."""
    c = bpy.data.curves.new("plate", "CURVE")
    c.dimensions, c.fill_mode = "2D", "BOTH"
    edge = min(edge, (z1 - z0) / 2 - 1e-3)
    c.extrude = ((z1 - z0) / 2 - max(edge, 0)) * MM
    if edge > 0:
        c.bevel_depth, c.bevel_resolution, c.offset = edge * MM, 5, -edge * MM
    for loop in loops:
        s = c.splines.new("POLY")
        s.points.add(len(loop) - 1)
        s.points.foreach_set("co", np.c_[np.array(loop) * MM, np.zeros(len(loop)), np.ones(len(loop))].ravel())
        s.use_cyclic_u = True
        s.use_smooth = True
    ob = add(bpy.data.objects.new("plate", c), mat, parent)
    ob.location.z = (z0 + z1) / 2 * MM
    return ob


def mesh(verts, faces, mat, parent=None, flat=False):
    me = bpy.data.meshes.new("mesh")
    me.from_pydata([[v * MM for v in p] for p in verts], [], faces)
    me.validate()
    if not flat:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    return add(bpy.data.objects.new("mesh", me), mat, parent)


def lathe(profile, mat, at=(0, 0, 0), rot=(0, 0, 0), n=128, parent=None, sharp=35):
    """A profile of (radius, height) turned about its own z axis."""
    verts, faces = [], []
    for r, z in profile:
        for i in range(n):
            a = TAU * i / n
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n
            faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    ob = mesh(verts, faces, mat, parent)
    ob.data.set_sharp_from_angle(angle=math.radians(sharp))
    ob.location = [v * MM for v in at]
    ob.rotation_euler = rot
    return ob


def eased(profile, by, n=6):
    """The same profile with its corners rounded by up to `by` mm."""
    p = [np.array(v, float) for v in profile]
    out = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        d0, d1 = np.linalg.norm(a - b), np.linalg.norm(c - b)
        s_, e = b + (a - b) * min(by / d0, 0.48), b + (c - b) * min(by / d1, 0.48)
        out += [(1 - t) ** 2 * s_ + 2 * t * (1 - t) * b + t**2 * e for t in np.linspace(0, 1, n)]
    return [tuple(v) for v in [*out, p[-1]]]


def rod(a, b, r, mat, parent=None, r2=None, n=32):
    """A round bar from one point to another, with closed ends."""
    a, b = Vector(a), Vector(b)
    d = b - a
    e = min(r, r2 or r) * 0.18
    ob = lathe(
        [(0.001, 0), (r - e, 0), (r, e), (r2 or r, d.length - e), ((r2 or r) - e, d.length), (0.001, d.length)],
        mat,
        n=n,
        parent=parent,
    )
    ob.matrix_local = Matrix.Translation(a * MM) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    return ob


def wire(points, r, mat, parent=None, closed=False, curved=True, res=6):
    c = bpy.data.curves.new("wire", "CURVE")
    c.dimensions = "3D"
    c.bevel_depth, c.bevel_resolution = r * MM, res
    s = c.splines.new("NURBS" if curved else "POLY")
    s.points.add(len(points) - 1)
    s.points.foreach_set("co", np.c_[np.array(points, float) * MM, np.ones(len(points))].ravel())
    s.use_cyclic_u = closed
    if curved:
        s.order_u, s.use_endpoint_u, s.resolution_u = 4, True, 12
    c.use_fill_caps = True
    return add(bpy.data.objects.new("wire", c), mat, parent)


def box(x0, y0, z0, x1, y1, z1, mat, edge=1.0, parent=None, seg=4):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = mesh(v, f, mat, parent)
    if edge:
        b = ob.modifiers.new("edge", "BEVEL")
        b.width, b.segments, b.harden_normals = edge * MM, seg, True
        ob.data.set_sharp_from_angle(angle=math.radians(40))
    return ob


def blob(at, size, mat, parent=None, power=2.6, n=40):
    """A rounded button: a superellipsoid."""
    verts, faces = [], []
    e = 2 / power
    f = lambda v: math.copysign(abs(v) ** e, v)
    for j in range(n + 1):
        u = math.pi * (j / n - 0.5)
        for i in range(2 * n):
            a = math.pi * i / n
            verts.append(
                [
                    at[0] + size[0] / 2 * f(math.cos(u)) * f(math.cos(a)),
                    at[1] + size[1] / 2 * f(math.cos(u)) * f(math.sin(a)),
                    at[2] + size[2] / 2 * f(math.sin(u)),
                ]
            )
    for j in range(n):
        for i in range(2 * n):
            k = (i + 1) % (2 * n)
            faces.append((j * 2 * n + i, j * 2 * n + k, (j + 1) * 2 * n + k, (j + 1) * 2 * n + i))
    return mesh(verts, faces, mat, parent)


# --- the studio ----------------------------------------------------------------------------------


def area(at, to, size, power, color="ffffff", roll=0.0):
    d = bpy.data.lights.new("softbox", "AREA")
    d.shape, d.size, d.size_y = "RECTANGLE", size[0] * MM, size[1] * MM
    d.energy, d.color = power, srgb(color)[:3]
    ob = add(bpy.data.objects.new("softbox", d))
    ob.location = [v * MM for v in at]
    ob.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    ob.rotation_euler.rotate_axis("Z", roll)
    return ob


def world(strength, top="ffffff", bottom="6f7480", axis="Y"):
    w = bpy.data.worlds.new("room")
    bpy.context.scene.world = w
    w.use_nodes = True
    t = w.node_tree
    bg = next(n for n in t.nodes if n.type == "BACKGROUND")
    bg.inputs["Strength"].default_value = strength
    c, s, r = (t.nodes.new(k) for k in ("ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeMapRange"))
    ramp = t.nodes.new("ShaderNodeValToRGB")
    r.inputs["From Min"].default_value = -0.8
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = srgb(bottom), srgb(top)
    t.links.new(c.outputs["Generated"], s.inputs[0])
    t.links.new(s.outputs[axis], r.inputs["Value"])
    t.links.new(r.outputs[0], ramp.inputs[0])
    t.links.new(ramp.outputs[0], bg.inputs["Color"])


def catcher(at, rot=(0, 0, 0), size=6000):
    ob = box(-size, -size, -1, size, size, 0, Mat("wall", "9a9a9a", rough=1), 0)
    ob.location = [v * MM for v in at]
    ob.rotation_euler = rot
    ob.is_shadow_catcher = True
    return ob


def camera(at, to, lens, up="Y", shift=(0, 0), focus=None, fstop=None, roll=0.0):
    d = bpy.data.cameras.new("camera")
    ob = add(bpy.data.objects.new("camera", d))
    ob.location = [v * MM for v in at]
    look = Vector(to) - Vector(at)
    if up == "Y":
        ob.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    else:
        z = -look.normalized()
        x = Vector((0, 0, 1)).cross(z).normalized()
        ob.rotation_euler = Matrix((x, z.cross(x), z)).transposed().to_euler()
    ob.rotation_euler.rotate_axis("Z", math.radians(roll))
    d.sensor_fit, d.sensor_height, d.lens = "VERTICAL", 36, lens
    d.clip_end = 1000
    d.shift_x, d.shift_y = shift
    if focus:
        d.dof.use_dof = True
        d.dof.focus_distance = (Vector(focus) - Vector(at)).length * MM
        d.dof.aperture_fstop = fstop
    bpy.context.scene.camera = ob
    return ob


def hung(height, middle, far=6500, wall=-110):
    """An instrument hanging on its plate, seen square on through a long lens."""
    camera((0, middle, far), (0, middle, 0), 36 * far / height)
    catcher((0, 0, wall))
    world(0.42)
    top = middle + height / 2
    area((-1500, top + 500, 1900), (0, middle, 0), (1100, 1500), 1900, "fff4e6")
    area((1700, middle - 100, 1100), (0, middle, 0), (240, 2200), 420, "eaf1ff")
    # Its reflection is the streak across the lacquer.
    area((-330, middle + 60, 5200), (0, middle, 0), (230, 3400), 280, roll=-0.42)


# --- parts the guitar and the bass share -----------------------------------------------------------


def fretted(nut, scale, frets, w0, w1, end, z, wood_, neck, dots, g, wide=2.4):
    """A fingerboard from the nut down to `end`, its frets, dots and the neck under it."""
    half = lambda y: (w0 + (w1 - w0) * (nut - y) / (nut - end)) / 2
    board = [(-half(end), end), (half(end), end), (w0 / 2, nut), (-w0 / 2, nut)]
    plate([board], z - 6, z, wood_, 0.8, g)
    plate([inset(board, 0.4)], z - 24, z - 6, neck, 5, g)
    metal = Mat("fret", "d9d6cc", 1, 0.16)
    at = lambda n: nut - scale * (1 - 2 ** (-n / 12))
    for n in range(1, frets + 1):
        y = at(n)
        w = half(y) - 0.5
        f = blob((0, y, z), (2 * w, wide, 2.6), metal, g, 5, 12)
        f.name = "fret"
    pearl = Mat("pearl", "efeae0", rough=0.22, coat=0.6)
    for n in dots:
        y = (at(n) + at(n - 1)) / 2
        for x in (-half(y) * 0.5, half(y) * 0.5) if n == 12 else (0,):
            plate([circle(x, y, 3.2)], z - 1, z + 0.12, pearl, 0, g)
    bone = Mat("bone", "ece3cf", rough=0.3, coat=0.3)
    box(-w0 / 2, nut, z - 6, w0 / 2, nut + 5, z + 2.2, bone, 0.9, g)
    return half, at


# --- the acoustic guitar -------------------------------------------------------------------------


def guitar():
    nut, scale, saddle = 863, 645, 218
    g = empty()
    side = [(62, 3), (128, 27), (176, 78), (198.5, 148), (188, 218), (160, 272), (140, 318), (138, 360)]
    side += [(146, 408), (139, 455), (108, 490), (56, 503)]
    body = smooth([(0, 0), *side, (0, 505), *[(-x, y) for x, y in reversed(side)]], 9)

    spruce = wood(
        "spruce",
        [(0.3, "cf9654"), (0.46, "e2b071"), (0.56, "eabd80"), (0.7, "f0cb95")],
        across=150,
        along=0.35,
        rough=0.38,
        coat_rough=0.05,
    )
    # The top is braced from inside and domes a little, so a light slides across it.
    dome = spruce.node("ShaderNodeTexGradient", gradient_type="QUADRATIC_SPHERE")
    spruce.link(spruce.coords((0.36, 0.3, 0)), dome.inputs[0])
    dome_map = spruce.t.nodes[-1]
    dome_map.inputs["Location"].default_value = (0, -0.3 * 1.9, 0)
    spruce.bump(dome.outputs["Fac"], 1.0, 0.16, coat=True)
    rose = [(0.32, "22110b"), (0.46, "3e2016"), (0.56, "5a3020"), (0.7, "744430")]
    rosewood = wood("rosewood", rose, 26, 0.6, pores=0.7)
    dry = wood("fingerboard", [(0.3, "1d110d"), (0.5, "35211a"), (0.7, "4c3127")], 40, 0.8, pores=0.8, coat=0.15, rough=0.5)
    mahogany = wood("mahogany", [(0.3, "4a2415"), (0.5, "6d3a22"), (0.7, "8a4d2e")], 40, 0.7, pores=0.5)
    cream = Mat("binding", "eadfc4", rough=0.3, coat=0.8)
    black = Mat("black", "0d0c0c", rough=0.3, coat=0.8)
    hole = circle(0, 360, 50.5)

    plate([body, inset(body, 5)], -106, -3, rosewood, 1, g)
    inside = wood("inside", rose, 26, 0.6, coat=0, rough=0.9)
    plate([inset(body, 1)], -108, -103, inside, 1.5, g)
    plate([inset(body, 0.6), hole], -3, 0, spruce, 0, g)
    plate([body, inset(body, 3)], -7, 0.25, cream, 0.5, g)
    for i, (a, b) in enumerate(((3, 3.9), (3.9, 4.7), (4.7, 5.6), (5.6, 7.6), (7.6, 8.4))):
        plate([inset(body, a), inset(body, b)], -1, 0.12, black if i % 2 == 0 else cream, 0, g)
    for a, b, m in ((54, 55, black), (55, 56, cream), (56, 57, black), (59, 60, black), (60, 66, dry), (66, 67, black), (67, 68, cream), (68, 69, black)):
        plate([circle(0, 360, b), circle(0, 360, a)], -1, 0.12, m, 0, g)
    plate([circle(0, 360, 65), circle(0, 360, 61)], -1, 0.16, Mat("shell", "a9c7bd", 0.35, 0.18, coat=1), 0, g)

    shell = Mat("tortoise", "2a120a", rough=0.12, coat=1)
    shell.base(shell.ramp(shell.noise(shell.coords((3.4, 3.4, 3.4)), 1, 3, 0.6, 1.2), [(0.36, "120805"), (0.5, "3a170b"), (0.62, "7a3514")]))
    guard = smooth([(36, 398), (62, 384), (74, 352), (93, 316), (110, 280), (102, 256), (76, 257), (54, 280), (42, 303), (54, 325), (58.5, 352), (54, 378)], 2.4)
    plate([guard], 0, 1.3, shell, 0.5, g)

    ebony = wood("bridge", [(0.3, "150d0a"), (0.5, "2a1a14"), (0.7, "40291f")], 40, 0.9, axis="X", pores=0.6, coat=0.2)
    bridge = smooth([(-78, 219), (-76, 228), (-40, 232), (0, 232.5), (40, 232), (76, 228), (78, 219), (76, 210), (44, 205), (24, 197), (0, 194.5), (-24, 197), (-44, 205), (-76, 210)], 1.6)
    plate([bridge], 0, 9, ebony, 3, g)
    bone = Mat("saddle", "f0e8d6", rough=0.28, coat=0.3)
    tilt = box(-37, -1.5, 6, 37, 1.5, 12.6, bone, 1, g)
    tilt.location.y, tilt.rotation_euler.z = saddle * MM, -0.035

    half, at = fretted(nut, scale, 20, 43.5, 57, 421, 7.2, dry, mahogany, (3, 5, 7, 9, 12, 15, 17), g)
    # Where the neck meets the body.
    plate([[(-28, 500), (28, 500), (25, 540), (-25, 540)]], -70, 0, mahogany, 6, g)

    head = empty((0, nut + 4, 1.5), (-math.radians(12), 0, 0), g)
    outline = [(-22.5, 0), (-24, 12), (-33, 32), (-35, 60), (-37, 110), (-39.5, 160), (-38, 178), (-20, 184), (0, 179)]
    outline += [(-x, y) for x, y in reversed(outline[:-1])]
    shape = smooth(outline, 2.0)
    plate([shape], -15, -2.4, mahogany, 1.4, head)
    plate([inset(shape, 0.3)], -2.4, 0, rosewood, 0.5, head)
    plate([inset(shape, 0.2), inset(shape, 1.5)], -2.3, 0.1, cream, 0, head)
    metal = chrome()
    posts = []
    for i in range(3):
        for s in (-1, 1):
            x, y = s * (22.5 + i * 1.6), 46 + i * 45
            posts.append((x, y))
            lathe([(0, 1.6), (6.2, 1.6), (7.4, 0.8), (7.4, 0)], metal, (x, y, 0), parent=head)
            lathe([(3.1, 0), (3.1, 5), (2.5, 6.4), (2.5, 8), (3.1, 9.4), (3.1, 12), (2.6, 12.6), (0, 12.6)], metal, (x, y, 0), parent=head)
            edge = s * (36.5 + i * 1.8)
            rod((edge - s * 6, y, -9), (edge + s * 11, y, -9), 2.2, metal, head)
            lathe([(3.6, 0), (4.6, 1), (4.6, 3), (3.4, 4.6)], metal, (edge + s * 1.5, y, -9), (0, s * TAU / 4, 0), parent=head)
            blob((edge + s * 18, y, -9), (15, 19, 8.5), metal, head, 2.7)
            box(edge - s * 14 if s > 0 else edge - 2, y - 9, -21, edge + 2 if s > 0 else edge + 14, y + 9, -15, metal, 2, head)

    bronze = Mat("bronze", "c98a4b", 1, 0.26)
    steel = Mat("steel", "dfe1e4", 1, 0.18)
    order = [(0, 0), (0, 1), (0, 2), (1, 2), (1, 1), (1, 0)]
    pin = Mat("pin", "f2ecde", rough=0.25, coat=0.5)
    for i, (sd, row) in enumerate(order):
        x0, x1 = -17.6 + i * 7.04, -27 + i * 10.8
        r = (0.78, 0.62, 0.5, 0.38, 0.27, 0.22)[i]
        m = bronze if i < 4 else steel
        z0, z1 = 9.8, 13.2
        px, py = posts[row * 2 + sd]
        turn = math.radians(12)
        local = Vector((px + (2.6 if sd == 0 else -2.6), py, 7))
        post = Vector((local.x, nut + 4 + local.y * math.cos(turn) + local.z * math.sin(turn), 1.5 - local.y * math.sin(turn) + local.z * math.cos(turn)))
        wire([(x1, 206.5, 8), (x1, 209, 10), (x1, saddle, z1), (x0, nut + 2.5, z0), post], r, m, g, curved=False)
        for k in range(4):
            c = [(px + 2.9 * math.cos(a), py + 2.9 * math.sin(a), 6.2 + k * 1.05 * max(r, 0.5) * 1.6) for a in np.linspace(0, TAU, 24, endpoint=False)]
            wire(c, r, m, head, True)
        lathe([(0, 14), (1.8, 13.8), (3.3, 12.6), (3.6, 11.2), (2.9, 9.6), (2.5, 8)], pin, (x1, 206, 0), parent=g)
        lathe([(0, 14.15), (1.1, 14.05), (1.2, 13.5)], black, (x1, 206, 0), parent=g)
    hung(1150, 520)


# --- the electric bass ---------------------------------------------------------------------------


def bass():
    nut, scale, saddle = 966, 864, 102
    g = empty()
    body = smooth(
        [(8, 0), (84, 7), (138, 38), (165, 92), (164, 150), (144, 205), (127, 250), (123, 295), (131, 345), (142, 392), (144, 434)]
        + [(131, 463), (112, 464), (95, 442), (79, 416), (59, 402), (36, 400), (-36, 405), (-59, 414), (-77, 442), (-93, 488)]
        + [(-110, 526), (-131, 540), (-150, 524), (-157, 478), (-150, 415), (-137, 350), (-129, 292), (-132, 242), (-147, 196)]
        + [(-164, 148), (-165, 92), (-142, 36), (-84, 4)],
        6,
    )
    # A burst: amber wood in the middle, red, then near black at the edge.
    burst = Mat("burst", rough=0.3, coat=1, coat_rough=0.02)
    grain = burst.ramp(burst.noise(burst.coords((13, 0.7, 13)), 1, 6, 0.6, 0.5), [(0.3, "b96a1f"), (0.5, "e09a3c"), (0.7, "f0b95c")])
    mesh_edge = burst.node("ShaderNodeAttribute", attribute_name="edge")
    shade = burst.ramp(mesh_edge.outputs["Fac"], [(0.0, "0b0605"), (0.2, "1a0906"), (0.42, "8a2410"), (0.68, "f0a860"), (1.0, "ffffff")])
    burst.base(burst.mix(grain, shade, 1.0))
    top = plate([body], -44, 0, burst, 9, g)
    # How far each point is from the edge, for the burst.
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(top.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    fine = bpy.data.objects.new("body", me)
    add(fine, parent=g)
    fine.location = top.location
    bpy.data.objects.remove(top)
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(me)
    flat = [f for f in bm.faces if abs(f.normal.z) > 0.999]
    bmesh.ops.delete(bm, geom=flat, context="FACES")
    bm.to_mesh(me)
    ring = np.array(body)
    grid = np.arange(-170, 171, 3.0)
    ys = np.arange(-3, 546, 3.0)
    # The faces of the top as a lattice clipped by the outline, so the colour has points to live on.
    cap = plate([inset(body, 8.9)], -0.02, 0, burst, 0, g)
    cap.data.resolution_u = 1
    bpy.context.view_layer.update()
    cm = bpy.data.meshes.new_from_object(cap.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(cap)
    bm2 = bmesh.new()
    bm2.from_mesh(cm)
    bmesh.ops.delete(bm2, geom=[f for f in bm2.faces if f.normal.z < 0.9], context="FACES")
    for v, axis in ((grid, 0), (ys, 1)):
        for c in v:
            co, no = [0, 0, 0], [0, 0, 0]
            co[axis], no[axis] = c * MM, 1
            bmesh.ops.bisect_plane(bm2, geom=bm2.verts[:] + bm2.edges[:] + bm2.faces[:], plane_co=co, plane_no=no)
    for v in bm2.verts:
        v.co.z = 0
    bm2.to_mesh(cm)
    lid = add(bpy.data.objects.new("lid", cm), parent=g)
    for m_ in (me, cm):
        co = np.empty(len(m_.vertices) * 3)
        m_.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)[:, :2] / MM
        d = np.array([np.min(np.hypot(*(ring - p).T)) for p in co])
        attr = m_.attributes.new("edge", "FLOAT", "POINT")
        attr.data.foreach_set("value", np.clip(d / 95, 0, 1))
        m_.polygons.foreach_set("use_smooth", [True] * len(m_.polygons))
        if not m_.materials:
            m_.materials.append(burst.m)

    tort = Mat("guard", rough=0.14, coat=1)
    tort.base(tort.ramp(tort.noise(tort.coords((2.6, 2.6, 2.6)), 1, 3, 0.62, 1.6), [(0.36, "150604"), (0.5, "4a130a"), (0.6, "8d2f14"), (0.72, "b5562a")]))
    white = Mat("ply", "e9e4d6", rough=0.3)
    guard = smooth(
        [(-40, 392), (-64, 404), (-84, 438), (-99, 480), (-114, 492), (-127, 468), (-122, 410), (-108, 345), (-97, 292), (-78, 262), (-34, 240)]
        + [(30, 178), (58, 128), (88, 82), (118, 74), (132, 98), (126, 148), (108, 200), (98, 250), (99, 300), (108, 350), (119, 398)]
        + [(118, 430), (104, 432), (88, 406), (66, 390), (36, 386), (0, 385)],
        3,
    )
    plate([guard], 0, 1.0, white, 0, g)
    plate([inset(guard, 0.9)], 0.9, 2.2, tort, 0.6, g)
    metal = chrome()
    screws = [(-113, 476), (-112, 400), (-98, 322), (-74, 267), (-68, 416), (107, 418), (101, 330), (102, 222), (120, 104), (62, 134)]
    for x, y in screws:
        lathe([(0, 1.0), (1.4, 0.9), (2.6, 0.2), (2.9, -0.3)], metal, (x, y, 2.3), parent=g)

    maple = wood("maple", [(0.3, "b97b3c"), (0.5, "d59c58"), (0.7, "e3b478")], 30, 0.6)
    dark = wood("fingerboard", [(0.3, "24130d"), (0.5, "43281c"), (0.7, "5e3a29")], 40, 0.8, pores=0.8, coat=0.15, rough=0.5)
    fretted(nut, scale, 20, 41, 62.5, 368, 14, dark, maple, (3, 5, 7, 9, 12, 15, 17, 19), g, 2.7)

    # Two half pickups, side by side and staggered.
    cover = Mat("cover", "0c0c0d", rough=0.34, coat=0.25)
    pole = Mat("pole", "b9bcc2", 1, 0.3)
    xs = [-28.5, -9.5, 9.5, 28.5]
    for cx, cy in ((-21, 262), (21, 236)):
        plate([rounded(cx - 28, cy - 13.5, cx + 28, cy + 13.5, 4)], 2, 12, cover, 1.6, g)
        for s in (-1, 1):
            plate([circle(cx + s * 31, cy, 5)], 2, 5.5, cover, 1.2, g)
            lathe([(0, 1.2), (1.6, 1), (2.6, 0.2)], metal, (cx + s * 31, cy, 5.5), parent=g)
    for i, x in enumerate(xs):
        for s in (-4.6, 4.6):
            lathe([(0, 0.9), (2.0, 0.8), (2.4, 0.2), (2.4, 0)], pole, (x * 0.98 + s, 262 if i < 2 else 236, 12), parent=g)

    # The bridge: a bent plate and four barrel saddles on springs.
    box(-41, 66, 0, 41, 122, 2.4, metal, 0.8, g)
    box(-41, 64, 0, 41, 67.5, 13, metal, 1, g)
    for i, x in enumerate(xs):
        lathe([(0, 0), (4.2, 0), (4.6, 0.5), (4.6, 16.5), (4.2, 17), (0, 17)], metal, (x - 8.5, saddle, 8), (0, TAU / 4, 0), parent=g)
        rod((x, 60, 8), (x, saddle, 8), 1.5, metal, g)
        coil = [(x + 2.7 * math.cos(a), 69 + (saddle - 75) * a / (TAU * 9), 8 + 2.7 * math.sin(a)) for a in np.linspace(0, TAU * 9, 200)]
        wire(coil, 0.42, metal, g, curved=False)
        for s in (-5.4, 5.4):
            rod((x + s, saddle, 3), (x + s, saddle, 14.4), 1.5, metal, g, n=16)
    for x in (-30, -10, 10, 30):
        lathe([(0, 1.6), (2.2, 1.4), (3.4, 0.2)], metal, (x, 116, 2.4), parent=g)

    # Two knobs and the jack.
    for x, y in ((92, 176), (108, 134)):
        knob = [(0, 19), (8, 19), (9.2, 18.2), (9.6, 17)]
        lathe([*knob, (9.8, 3), (9.4, 2.2)], metal, (x, y, 0), n=160, parent=g)
        for k in range(48):
            a = TAU * k / 48
            rod((x + 9.75 * math.cos(a), y + 9.75 * math.sin(a), 3.4), (x + 9.65 * math.cos(a), y + 9.65 * math.sin(a), 16.8), 0.34, metal, g, n=6)
    lathe([(4.4, 0), (4.4, 4), (6.4, 4), (7, 3.2), (7, 0)], metal, (117, 96, 2.2), n=6, parent=g)
    lathe([(0, 1), (4.3, 1)], cover, (117, 96, 2.2), parent=g)

    # A paddle headstock of our own, tuners along its bass side.
    head = empty((0, nut + 4, 0), (0, 0, 0), g)
    shape = smooth(
        [(-20.5, -2), (-23, 12), (-36, 30), (-41, 54), (-43, 100), (-46, 150), (-46, 186), (-32, 204), (-8, 207), (14, 196)]
        + [(24, 172), (22, 130), (24, 90), (27, 52), (24, 20), (20.5, -2)],
        3,
    )
    plate([shape], -11, 3, maple, 2, head)
    winding = Mat("wound", "c9c6bf", 1, 0.3)
    r = (1.3, 1.05, 0.85, 0.65)
    for i in range(4):
        px, py = -23 + i * 3.4, 46 + i * 43
        lathe([(0, 1.6), (9, 1.6), (10.4, 0.6), (10.4, 0)], metal, (px, py, 3), parent=head)
        lathe([(6, 0), (6, 4), (4.6, 6.5), (4.6, 10), (6, 12.5), (6, 15), (5.4, 15.8), (3.2, 15.8), (3, 13), (0, 13)], metal, (px, py, 3), parent=head)
        edge = -42 - i * 1.6
        rod((edge + 8, py, -14), (edge - 16, py, -14), 3, metal, head)
        lathe([(4, 0), (6, 1), (6, 5), (4, 7)], metal, (edge, py, -14), (0, -TAU / 4, 0), parent=head)
        # A clover key: three lobes on a flat blade.
        key = smooth([(0, -5), (-6, -8), (-10, -14), (-20, -14.5), (-23, -8), (-27, -7), (-30, 0), (-27, 7), (-23, 8), (-20, 14.5), (-10, 14), (-6, 8), (0, 5)], 1)
        k = plate([key + np.array([edge - 13, py])], -16.6, -11.4, metal, 2.4, head)
        k.name = "key"
        x0, x1 = -15.6 + i * 10.4, xs[i]
        wire([(x1, 66, 8), (x1, saddle - 3, 13), (x1, saddle, 13.8), (x0, nut + 2.5, 17)], r[i], winding, g, curved=False)
        tip = Vector((px + 5.4, nut + 4 + py - 1, 10))
        bend = [(x0, nut + 2.5, 17), tip]
        if i > 1:
            bend.insert(1, (x0 + (tip.x - x0) * 0.45, nut + 4 + 62, 8.4))
        wire(bend, r[i] * 0.94, winding, g, curved=False)
        for t in range(3):
            c = [(px + (5.2 + r[i] * 0.3) * math.cos(a), py + (5.2 + r[i] * 0.3) * math.sin(a), 9.6 + t * r[i] * 2 - 1) for a in np.linspace(0, TAU, 28, endpoint=False)]
            wire(c, r[i], winding, head, True)
    lathe([(0, 6.2), (4, 6), (6, 5), (6, 4), (2.6, 3.4), (2.6, 0)], metal, (4.5, 62, 3), parent=head)
    hung(1260, 574)


# --- the piano -----------------------------------------------------------------------------------


def piano():
    """The keyboard from its low end, running away from the player's left hand."""
    ivory = Mat("white key", "f1ede3", rough=0.16, coat=0.7, coat_rough=0.05)
    side = wood("key wood", [(0.3, "b98a55"), (0.5, "d2a871"), (0.7, "e2bf8c")], 20, 0.8, axis="Y", coat=0)
    ebony = Mat("black key", "0b0b0c", rough=0.24, coat=0.8, coat_rough=0.09)
    lacquer = Mat("lacquer", "050506", rough=0.18, coat=1, coat_rough=0.008)
    felt = Mat("felt", "6e1019", rough=1, **{"Sheen Weight": 0.6})
    w = 23.5
    count = 52
    names = "ABCDEFG"
    lift = random.Random(4)
    for i in range(count):
        x = i * w
        z = lift.uniform(-0.12, 0.12)
        box(x + 0.45, 0, z - 20, x + w - 0.45, 152, z - 2.4, side, 0.4)
        box(x + 0.4, -1.5, z - 2.6, x + w - 0.4, 152, z, ivory, 0.9)
        box(x + 0.4, -1.5, z - 18, x + w - 0.4, 0.2, z - 1, ivory, 0.7)
        name = names[i % 7]
        if name in "ACDFG" and i < count - 1:
            # Blacks sit a little apart in their twos and threes.
            c = x + w + {"C": -2.4, "D": 2.4, "F": -3.2, "G": 0, "A": 3.2}[name]
            v = []
            for yy, zz, hw in ((50, -4, 5.6), (50.5, 6, 5.5), (56, 11.6, 4.7), (152, 12.4, 4.7), (152, -4, 5.6)):
                v += [(c - hw, yy, zz), (c + hw, yy, zz)]
            f = [(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6), (6, 7, 9, 8), (8, 9, 1, 0), (0, 2, 4, 6, 8), (1, 9, 7, 5, 3)]
            k = mesh(v, f, ebony)
            b = k.modifiers.new("edge", "BEVEL")
            b.width, b.segments, b.harden_normals = 1.7 * MM, 5, True
            k.data.set_sharp_from_angle(angle=math.radians(60))
    end = count * w
    box(-60, 150, -30, end + 60, 156, 3.4, felt, 1)
    # The fallboard leans back behind the keys; the rail in front of them and the block at each end.
    board = [(156, -20), (156, 14), (163, 36), (182, 116), (186, 138), (196, 148), (236, 148), (236, -20)]
    v = [(x, y, z) for x in (-90, end + 90) for y, z in board]
    n = len(board)
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    fall = mesh(v, f, lacquer)
    b = fall.modifiers.new("edge", "BEVEL")
    b.width, b.segments, b.harden_normals = 5 * MM, 6, True
    fall.data.set_sharp_from_angle(angle=math.radians(50))
    box(-90, -34, -60, end + 90, -5, -5, lacquer, 5)
    for x0, x1 in ((-90, -3), (end + 3, end + 90)):
        box(x0, -34, -60, x1, 160, 26, lacquer, 7)
    world(0.5, bottom="50545c", axis="Z")
    area((500, -900, 900), (500, 60, 0), (1500, 700), 1350, "fff4e6")
    area((1500, 500, 1300), (650, 60, 0), (900, 900), 1250, "eef3ff")
    area((-500, 300, 900), (300, 60, 0), (500, 500), 120, "fff4e6")
    camera((-180, 60, 600), (556, 88, 0), 43, "Z", focus=(330, 70, 0), fstop=0.9)


# --- the drum kit --------------------------------------------------------------------------------


def drums():
    metal = chrome(0.1)
    shell = wood("shell", [(0.3, "7d3414"), (0.46, "a94f20"), (0.56, "bd6229"), (0.7, "d28243")], 26, 0.5, axis="Z", rough=0.35, coat_rough=0.02)
    coated = Mat("coated head", "e9e8e3", rough=0.6)
    coated.bump(coated.noise(coated.coords((60, 60, 60)), 1, 3), 0.06, 0.004)
    rubber = Mat("rubber", "141416", rough=0.7)
    ink = Mat("dark", "0a0a0b", rough=0.9)
    brass = Mat("bronze", "d9a441", 1, 0.24, Anisotropic=0.75)
    # Lathe rings, and the hammering under them.
    at = brass.coords((1, 1, 1))
    ln = brass.node("ShaderNodeVectorMath", operation="LENGTH")
    brass.link(at, ln.inputs[0])
    groove = brass.node("ShaderNodeTexNoise", noise_dimensions="1D", Scale=30.0, Detail=5.0)
    brass.link(ln.outputs["Value"], groove.inputs["W"])
    brass.base(brass.mix(brass.ramp(groove.outputs["Fac"], [(0.3, "b9812c"), (0.55, "dcaa4c"), (0.75, "efc76c")]), brass.ramp(brass.noise(at, 1.4, 4), [(0.3, "c9b08c"), (0.6, "ffffff")]), 0.6))
    brass.bump(groove.outputs["Fac"], 0.28, 0.012)
    tangent = brass.node("ShaderNodeTangent", direction_type="RADIAL", axis="Z")
    brass.link(tangent.outputs[0], brass.b.inputs["Tangent"])

    def hoop(r, z, up, parent):
        s = 1 if up else -1
        lathe([(r + 1, z - s * 7), (r + 7, z - s * 7), (r + 8.4, z - s * 5.4), (r + 7, z - s * 4), (r + 3.6, z - s * 3), (r + 3, z + s * 3), (r + 3, z + s * 7), (r + 5.4, z + s * 8.6), (r + 4.4, z + s * 10), (r + 1, z + s * 9.4), (r, z + s * 7), (r, z)], metal, parent=parent)

    def drum(d, h, lugs, parent, phase=0.0):
        r = d / 2
        lathe([(r, 4), (r, h - 4)], shell, parent=parent, n=192)
        for z, up in ((h, True), (0, False)):
            s = 1 if up else -1
            lathe([(0, z + s * 2), (r - 6, z + s * 2), (r - 1.5, z + s * 1.2), (r + 1, z - s * 3)], coated, parent=parent)
            hoop(r, z, up, parent)
        for i in range(lugs):
            a = TAU * (i + phase) / lugs
            c, s_ = math.cos(a), math.sin(a)
            lug = empty((r * c, r * s_, h / 2), (0, 0, a), parent)
            for s in (-1, 1):
                zz = s * (h / 2 - 40)
                blob((5, 0, zz), (16, 17, 40), metal, lug, 3.4)
                rod((8.4, 0, zz + s * 12), (8.4, 0, s * (h / 2 + 1)), 2.6, metal, lug, n=16)
                rod((8.4, 0, s * (h / 2 - 9)), (8.4, 0, s * (h / 2 + 9)), 4.2, metal, lug, n=6)
            rod((4, 0, -h / 2 + 50), (4, 0, h / 2 - 50), 3, metal, lug)
        vent = empty((r * math.cos(TAU * (0.5 + phase) / lugs), r * math.sin(TAU * (0.5 + phase) / lugs), h / 2), (0, TAU / 4, 0), parent)
        lathe([(3, 1), (6, 1.4), (7.4, 0)], metal, parent=vent)

    # The bass drum lies on its side, its front head to us.
    kr, kz, depth = 279, 292, 430
    kick = empty((0, 0, kz), (TAU / 4, 0, 0))
    lathe([(kr, -depth), (kr, 0)], shell, parent=kick, n=256)
    lathe([(0, 6), (kr - 18, 6), (kr - 7, 5), (kr, 1)], coated, parent=kick, n=256)
    hoopwood = wood("hoop", [(0.3, "6f2c10"), (0.5, "984719"), (0.7, "b5622b")], 9, 0.7, axis="X", rough=0.35, coat_rough=0.02)
    for z in (-8, -depth - 30):
        lathe([(kr + 1, z), (kr + 12, z), (kr + 14, z + 2), (kr + 14, z + 36), (kr + 12, z + 38), (kr + 3, z + 38), (kr + 1, z + 36), (kr + 1, z)], hoopwood, parent=kick, n=256)
    lathe([(kr - 7, 5.4), (kr + 1.5, 8), (kr + 1.5, 4)], metal, parent=kick, n=256)
    # A port off centre, with its ring.
    lathe([(0, 6.6), (60, 6.6)], ink, (118, -108, 0), parent=kick)
    lathe([(60, 6.4), (61, 9), (65, 10), (69, 9), (70, 6.2)], rubber, (118, -108, 0), parent=kick)
    for i in range(10):
        a = TAU * (i + 0.5) / 10
        claw = empty((0, 0, 0), (0, 0, a), kick)
        blob((kr + 9, 0, 20), (22, 26, 26), metal, claw, 4)
        box(kr - 5, -9, 28, kr + 21, 9, 33, metal, 2, claw)
        rod((kr + 22, 0, 34), (kr + 22, 0, -120), 3, metal, claw, n=16)
        blob((kr + 22, 0, 37), (12, 26, 8), metal, claw, 3)
        blob((kr + 9, 0, -135), (20, 22, 62), metal, claw, 3.4)
    for s in (-1, 1):
        rod((s * 268, 100, 200), (s * 420, -80, 4), 7, metal)
        rod((s * 416, -75, 9), (s * 424, -85, 0), 11, rubber)

    # Two toms on arms from the bass drum.
    for s, d, h in ((-1, 330, 230), (1, 305, 205)):
        t = empty((s * 186, 150, 640), (math.radians(17), s * math.radians(6), 0))
        drum(d, h, 6, t, 0.5 if s > 0 else 0.0)
        rod((s * 44, 190, 560), (s * 44, 190, 800), 12.5, metal)
        rod((s * 44, 190, 752), (s * 120, 170, 752), 9, metal)
        blob((s * 44, 190, 752), (44, 44, 44), metal, power=3.5)
    lathe([(34, 0), (34, 10), (22, 16), (0, 16)], metal, (0, 190, kz + kr - 4))
    blob((0, 190, 575), (124, 46, 26), metal, power=4)

    # The floor tom and the snare stand to either side, behind.
    floor = empty((-520, 300, 190))
    drum(406, 380, 8, floor, 0.5)
    for a in (-2.1, -1.0, 1.6):
        x, y = -520 + 218 * math.cos(a), 300 + 218 * math.sin(a)
        rod((x, y, 6), (x, y, 470), 6, metal)
        rod((x, y, 0), (x, y, 26), 12, rubber)
    snare = empty((500, 330, 560), (math.radians(4), 0, 0))
    steel = Mat("snare shell", "d7dade", 1, 0.16)
    keep, shell_ = shell, steel
    drum_shell = shell
    shell = shell_
    drum(356, 140, 10, snare, 0.5)
    shell = drum_shell
    rod((500, 330, 20), (500, 330, 555), 13, metal)

    def cymbal(x, y, z, d, tilt, stand=True):
        r = d / 2
        c = empty((x, y, z), tilt)
        prof = [(4, 24), (16, 23), (r * 0.17, 15), (r * 0.21, 7), (r * 0.25, 4)]
        prof += [(r * k, 4 - 20 * ((k - 0.25) / 0.75) ** 1.7) for k in np.linspace(0.3, 0.995, 22)]
        prof += [(r, prof[-1][1] - 0.6), (r * 0.99, prof[-1][1] - 1.6)]
        under = [(a, b - 1.7) for a, b in reversed(prof[:-2])]
        lathe([*prof, *under], brass, parent=c, n=256, sharp=60)
        lathe([(4, 25), (15, 25), (16, 28), (15, 36), (4, 36)], Mat("felt", "c9c4ba", rough=1), parent=c)
        lathe([(0, 56), (4, 55), (5, 50), (8, 40), (8, 36), (0, 36)], metal, parent=c)
        for s in (-1, 1):
            blob((s * 11, 0, 47), (16, 5, 14), metal, c, 2.4)
        lathe([(4, 2), (15, 2), (15, -6), (4, -6)], rubber, parent=c)
        if stand:
            rod((0, 0, -90), (0, 0, 52), 4, metal, c)
        return c

    cymbal(-330, 330, 1235, 457, (math.radians(17), math.radians(9), 0))
    cymbal(352, 330, 1330, 406, (math.radians(19), -math.radians(10), 0))
    for x, z in ((-330, 1235), (352, 1330)):
        s = 1 if x > 0 else -1
        lean = 20 * s
        rod((x + lean, 352, z - 86), (x + lean, 372, 760), 8, metal)
        rod((x + lean, 372, 770), (x + lean, 380, 20), 11, metal)
        blob((x + lean, 353, z - 84), (30, 30, 34), metal, power=3)
        rod((x + lean - 26, 353, z - 84), (x + lean + 26, 353, z - 84), 5, metal)
        blob((x + lean, 372, 768), (38, 38, 40), metal, power=3.4)
        rod((x + lean, 372, 768), (x + lean + 34, 372, 768), 5, metal)
        blob((x + lean + 38, 372, 768), (10, 34, 14), metal, power=2.4)
    catcher((0, 0, 0))
    world(0.4, bottom="4a4e57", axis="Z")
    area((-1700, -2000, 2300), (0, 100, 600), (1200, 1200), 5600, "fff4e6")
    area((1900, -1100, 1300), (0, 100, 700), (300, 1900), 700, "eaf1ff")
    area((300, 1500, 2500), (0, 100, 800), (1600, 700), 1600)
    camera((0, -6200, 1050), (0, 100, 712), 36 * 6300 / 1500, "Z")


# --- the microphone ------------------------------------------------------------------------------


def vocals():
    g = empty((-26, 0, 0), (0, 0, math.radians(-11)))
    turned = empty((0, 0, 0), (-TAU / 4, 0, 0), g)  # its own z runs up the microphone
    paint = Mat("enamel", "3a3d42", 0.7, 0.4)
    paint.bump(paint.noise(paint.coords((90, 90, 90)), 1, 2), 0.1, 0.002)
    silver = Mat("silver", "c9ccd1", 1, 0.24)
    steel = Mat("grille", "d3d5d9", 1, 0.22)
    foam = Mat("foam", "0b0b0c", rough=1)
    metal = chrome()
    black = Mat("plastic", "101113", rough=0.45)
    # The handle: 162 mm from its foot to the top of the ball.
    body = [(0, 0), (10.6, 0), (11.6, 0.8), (11.8, 3), (11.8, 9), (12.4, 11), (16.4, 78), (18.6, 99), (18.9, 103), (18.4, 104.5), (17.4, 105)]
    lathe(eased(body, 1.4), paint, parent=turned)
    lathe(eased([(17, 104.6), (20.2, 104.8), (20.6, 111), (22, 113), (22, 116.4), (18.6, 116.6)], 1.1), silver, parent=turned)
    ball, cy = 25.6, 136.4
    lathe([(ball * math.cos(a) * 0.955, cy + ball * math.sin(a) * 0.955) for a in np.linspace(-1.02, TAU / 4 - 0.01, 60)], foam, parent=turned)
    lathe([(ball - 0.5 + 1.5 * math.cos(a) ** 0.6, cy + 3.1 * math.sin(a)) for a in np.linspace(-1.5, 1.5, 28)], silver, parent=turned, sharp=80)
    # Woven wire: two families of hoops that pass over and under each other.
    mesh_ = empty((0, 0, 0), (0, 0, 0), turned)
    step = math.radians(3.1)
    for fam in (0, 1):
        for k in range(-28, 29):
            a = k * step
            line = []
            for j in range(0, 181):
                b = math.radians(j - 90) * 0.985
                over = 0.23 * math.sin(math.pi * (b / step + k + fam))
                r = ball + over
                p = Vector((math.sin(a) * math.cos(b), math.sin(b), math.cos(a) * math.cos(b)))
                if fam:
                    p = Vector((p.y, p.x, p.z))
                q = Vector(((p.x - p.y) * 0.7071, (p.x + p.y) * 0.7071, p.z))
                # The weave faces the camera, which looks down the turned group's -y.
                line.append((q.x * r, -q.z * r, cy + q.y * r))
            wire([v for v in line if v[2] > cy - 21.8], 0.29, steel, mesh_, curved=False, res=2)
    # The plug and its cable, which swings away and down.
    lathe(eased([(0, -46), (4.4, -46), (6.4, -42), (7.6, -30), (9.4, -24), (9.6, -2), (9, 0)], 2.4), silver, parent=turned)
    lathe([(4.6, -62), (5.6, -58), (6.6, -44), (6.6, -40)], black, parent=turned)
    jacket = Mat("cable", "141518", rough=0.55)
    wire([(0, -52, 0), (0, -70, 0), (-1, -92, 2), (6, -116, 8), (26, -130, 12), (40, -146, 6), (34, -168, 0), (8, -184, -4), (-20, -204, 0), (-30, -240, 4)], 3.1, jacket, g)
    # The clip and its stand, behind.
    y0, y1 = 28, 62
    ring = lambda r: [(r * math.sin(a), y, -r * math.cos(a)) for y in (y0, y1) for a in np.linspace(-1.95, 1.95, 60)]
    inner, outer = ring(14.6), ring(18.4)
    n = 60
    f = []
    for i in range(n - 1):
        f += [(2 * n + i, 2 * n + i + 1, 3 * n + i + 1, 3 * n + i), (i, n + i, n + i + 1, i + 1), (i, i + 1, 2 * n + i + 1, 2 * n + i), (n + i, 3 * n + i, 3 * n + i + 1, n + i + 1)]
    f += [(0, 2 * n, 3 * n, n), (n - 1, 2 * n - 1, 4 * n - 1, 3 * n - 1)]
    clip = mesh(inner + outer, f, black, g)
    b = clip.modifiers.new("edge", "BEVEL")
    b.width, b.segments = 0.9 * MM, 3
    clip.data.set_sharp_from_angle(angle=math.radians(50))
    pivot = g.matrix_basis @ Vector((0, 40 * MM, -24 * MM)) / MM
    box(-6, 34, -30, 6, 50, -16, black, 2, g)
    px, py = pivot.x, pivot.y
    blob((px, py - 6, -30), (22, 26, 20), black, power=3)
    rod((px - 15, py - 4, -30), (px + 15, py - 4, -30), 4.4, metal)
    blob((px + 18, py - 4, -30), (7, 18, 12), black, power=2.6)
    rod((px, py - 34, -30), (px, py - 14, -30), 8.4, metal)
    rod((px, py - 52, -30), (px, py - 34, -30), 11, Mat("nut", "c6c9ce", 1, 0.3))
    rod((px, -420, -30), (px, py - 50, -30), 7.6, metal)

    height, middle = 268, 48
    camera((0, middle, 1900), (0, middle, 0), 36 * 1900 / height)
    catcher((0, 0, -62))
    world(0.4)
    area((-330, 330, 420), (0, 90, 0), (260, 320), 62, "fff4e6")
    area((330, 60, 160), (0, 60, 0), (60, 460), 26, "eaf1ff")
    area((-300, 20, 60), (0, 40, 0), (70, 420), 26, "eaf1ff")


# --- render --------------------------------------------------------------------------------------

WIDTH = 1200
MODELS = {"guitar": guitar, "bass": bass, "piano": piano, "drums": drums, "vocals": vocals}

# The same five from up close, for Home's posters: a slip of notation covers the lower third of each.
CLOSE_ASPECT = 5 / 4
CLOSE = {
    "guitar": lambda: camera((170, 0, 400), (2, 300, 0), 50, focus=(0, 350, 5), fstop=0.5, roll=-6),
    "bass": lambda: camera((190, 780, 460), (-4, 1012, 0), 60, focus=(-15, 1090, 10), fstop=0.6, roll=-6),
    "piano": lambda: camera((1330, -270, 470), (1075, 32, 0), 50, "Z", focus=(1090, 60, 0), fstop=0.6),
    "drums": lambda: camera((-900, -1500, 2000), (-110, 120, 820), 62, "Z", focus=(-200, 150, 880), fstop=0.5),
    "vocals": lambda: camera((90, 40, 560), (5, 98, 0), 128, focus=(0, 134, 24), fstop=0.9, roll=-26),
}


def render(name, out, quick):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    part, _, close = name.partition("-")
    MODELS[part]()
    if close:
        CLOSE[part]()
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    c = s.cycles
    c.device = "GPU"
    c.samples = 128 if quick else 512
    c.adaptive_threshold = 0.03 if quick else 0.01
    c.use_denoising, c.denoiser = True, "OPENIMAGEDENOISE"
    c.max_bounces, c.glossy_bounces, c.diffuse_bounces = 10, 6, 4
    c.sample_clamp_indirect = 6
    s.render.film_transparent = True
    s.view_settings.view_transform = "AgX"
    s.view_settings.look = "AgX - Medium High Contrast"
    s.view_settings.exposure = 0.55
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.render.resolution_x = 700 if quick else WIDTH
    s.render.resolution_y = round(s.render.resolution_x * (CLOSE_ASPECT if close else ASPECT))
    s.render.filepath = f"{out}/{name}.png"
    bpy.ops.render.render(write_still=True)
    print("rendered", name, flush=True)


args = sys.argv[sys.argv.index("--") + 1 :]
quick = "--quick" in args
out, *names = [a for a in args if not a.startswith("--")]
for name in names or [*MODELS, *(f"{part}-close" for part in CLOSE)]:
    render(name, out, quick)
