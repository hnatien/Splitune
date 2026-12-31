"""The tuning fork on the public Accuracy page (doc 26 §4.8), modelled and rendered in Blender: what a
player checks a note against, so it stands for recordings whose notes are already known.

    blender -b --factory-startup -P scripts/art/fork.py -- <png dir> [name ...] [--quick]
    python scripts/art/webp.py <png dir> apps/web/public/art/fork

An A fork of the usual size on its sounding box, in millimetres. It carries its pitch and no maker's mark.
"""

import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402, F403

APART = 9.2  # the middle of a prong from the middle of the fork
PRONG = 108  # from the top of the bend to the tips


def steel():
    m = Mat("steel", "d3d6dc", 1.0, 0.16, Anisotropic=0.5)
    return m.bump(m.noise(m.coords((60, 60, 1.2)), 1, 3), 0.05, 0.002)


def bar(path, wide, deep, mat, parent):
    """A square bar with eased edges bent along a path in the x-z plane, its ends closed."""
    path, n = np.array(path, float), len(path)
    along = np.gradient(path, axis=0)
    along /= np.linalg.norm(along, axis=1)[:, None]
    outline = rounded(-0.5, -0.5, 0.5, 0.5, 0.001, 1)  # the four corners, scaled to each place
    verts, faces = [], []
    for at, t, w in zip(path, along, wide):
        for a, b in np.sign(outline):
            verts.append((at[0] - t[1] * a * w / 2, b * deep / 2, at[1] + t[0] * a * w / 2))
    for j in range(n - 1):
        for i in range(4):
            k = (i + 1) % 4
            faces.append((j * 4 + i, j * 4 + k, (j + 1) * 4 + k, (j + 1) * 4 + i))
    faces += [(3, 2, 1, 0), tuple(range((n - 1) * 4, n * 4))]
    ob = mesh(verts, faces, mat, parent)
    edge = ob.modifiers.new("edge", "BEVEL")
    edge.width, edge.segments, edge.harden_normals = 1.1 * MM, 5, True
    ob.data.set_sharp_from_angle(angle=math.radians(40))
    return ob


def fork(parent):
    """The fork upright, the foot of its stem at the parent's origin, seen from -y with both prongs apart."""
    metal, foot = steel(), 47
    top = foot + APART
    bend = [(APART * math.cos(a), top + APART * math.sin(a)) for a in np.linspace(math.pi, TAU, 49)]
    legs = np.linspace(PRONG, 1, 40)
    path = [(-APART, top + z) for z in legs] + bend + [(APART, top + z) for z in legs[::-1]]
    # The bend is heavier than the prongs, as a forged fork is.
    low = [max(0.0, 1 - (z - foot + 3) / 34) for _, z in path]
    bar(path, [7.4 + 3.2 * v**1.5 for v in low], 12.5, metal, parent)
    stem = [(0.001, 0), (4.2, 0), (4.2, 22), (4.9, 34), (6, 44), (6, foot - 1), (0.001, foot)]
    lathe(eased(stem, 5), metal, parent=parent)
    mark = bpy.data.curves.new("pitch", "FONT")
    mark.body, mark.size, mark.align_x, mark.align_y = "A  440", 5.6 * MM, "CENTER", "CENTER"
    mark.extrude = 0.02 * MM
    ob = add(bpy.data.objects.new("pitch", mark), Mat("struck", "1b1d21", 0.6, 0.6), parent)
    ob.location = (APART * MM, -6.27 * MM, (top + 26) * MM)
    ob.rotation_euler = (TAU / 4, -TAU / 4, 0)
    return ob


def sounding_box(parent):
    """Four thin boards round an open end, on felt feet: 178 long, 88 wide, 50 high."""
    brown = [(0.2, "3a2210"), (0.42, "5c3a1c"), (0.6, "744c26"), (0.8, "8d6233")]
    grain = wood("top", brown, 30, 0.35, "Y", coat=0.6, rough=0.45, coat_rough=0.12)
    side = wood("side", brown, 26, 0.35, "Y", coat=0.6, rough=0.45, coat_rough=0.12)
    long, w, h, t = 178, 44, 50, 5
    at = empty((0, 0, 3), parent=parent)
    box(-w, -long / 2, h - t, w, long / 2, h, grain, 0.7, at)
    box(-w, -long / 2, 0, w, long / 2, t, grain, 0.7, at)
    for x in (-w, w - t):
        box(x + 0.4 * (x < 0), -long / 2 + 0.5, t, x + t - 0.4 * (x > 0), long / 2 - 0.5, h - t, side, 0.3, at)
    box(-w + t, long / 2 - t, t, w - t, long / 2 - 0.6, h - t, side, 0.3, at)
    felt = Mat("felt", "2b2624", rough=1)
    for x in (-w + 10, w - 10):
        for y in (-long / 2 + 12, long / 2 - 12):
            lathe([(0.001, -3), (6, -3), (6, 0), (0.001, 0)], felt, (x, y, 0), parent=at, n=48)
    brass = Mat("brass", "d9a94e", 1.0, 0.22)
    lathe(eased([(0.001, 0), (10, 0), (10, 1.8), (6.4, 2.6), (6.4, 7), (4.3, 7)], 0.7), brass, (0, 0, h), parent=at)
    return h + 3


def room(middle, tall, turn, up, lens=85):
    """The corner of a table the records stand on (records.py), brought down to a fork's size."""
    x, y, z = middle
    far = tall * lens / 36
    turn, up = math.radians(turn), math.radians(up)
    at = (x + far * math.sin(turn) * math.cos(up), y - far * math.cos(turn) * math.cos(up), z + far * math.sin(up))
    camera(at, middle, lens, "Z")
    catcher((0, 0, 0))
    world(0.42, bottom="22252b", axis="Z")
    area((x - 460, y - 480, 720), middle, (420, 420), 640, "fff1dc")
    area((x + 520, y - 330, 330), middle, (110, 560), 330, "eaf1ff")
    area((x - 380, y - 60, 260), middle, (60, 520), 150, "ffffff")
    area((x + 100, y + 560, 640), middle, (600, 260), 190)


def standing():
    turn = empty((0, 0, 0), (0, 0, math.radians(-8)))
    top = sounding_box(turn)
    fork(empty((0, 0, top + 3), (0, 0, math.radians(4)), turn))
    room((4, 0, 98), 318, -30, 17)


def lying():
    down = empty((0, 0, 6.4), (0, 0, math.radians(222)))
    fork(empty((0, -88, 0), (-TAU / 4, 0, 0), down))
    room((0, 0, 4), 152, -12, 44)


PICTURES = {"standing": (standing, 1200, 1200), "lying": (lying, 1200, 900)}
out, names, quick = arguments(PICTURES)
for name in names:
    build, width, height = PICTURES[name]
    render(build, f"{out}/{name}.png", width, height, quick)
