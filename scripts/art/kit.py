"""What the pictures in this folder share: millimetres, materials, shapes, light and the render.

Blender runs one script at a time, so each of them puts this folder on the path and imports from here.
"""

import math
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

MM = 0.01  # 1 Blender unit is 100 mm
TAU = math.tau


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


# --- render --------------------------------------------------------------------------------------


def render(build, path, width, height, quick):
    """Builds a scene and saves it as a picture with a transparent ground."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    build()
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
    s.render.resolution_x = 700 if quick else width
    s.render.resolution_y = round(s.render.resolution_x * height / width)
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print("rendered", path, flush=True)


def arguments(names):
    """The folder to write to, the pictures asked for (all of them if none is named) and --quick."""
    args = sys.argv[sys.argv.index("--") + 1 :]
    out, *asked = [a for a in args if not a.startswith("--")]
    return out, asked or list(names), "--quick" in args
