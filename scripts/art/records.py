"""The records on the public Pricing page (doc 26 §4.8), modelled and rendered in Blender: one record is
one song taken apart, so a plan is a row of them. Their covers are our own drawings, without words.

    blender -b --factory-startup -P scripts/art/records.py -- <png dir> [name ...] [--quick]
    python scripts/art/webp.py <png dir> apps/web/public/art/records

`plus` is a row of fifteen, Plus's full analyses a month when this was drawn (doc 23 §2).
"""

import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402, F403

SLEEVE, THICK = 315, 4.2
N = 1024


# --- covers --------------------------------------------------------------------------------------


def paper(color):
    return np.broadcast_to(np.array(srgb(color)[:3]), (N, N, 3)).copy()


def ink(art, inside, color):
    """Prints a colour where `inside` (a signed distance in cover widths, negative within) says so."""
    a = np.clip(0.5 - inside * N, 0, 1)[..., None]
    art += (np.array(srgb(color)[:3]) - art) * a


Y, X = np.mgrid[0:N, 0:N] / N  # from the lower left corner


def disc(cx, cy, r):
    return np.hypot(X - cx, Y - cy) - r


def ring(cx, cy, r, w):
    return np.abs(disc(cx, cy, r)) - w / 2


def polygon(points):
    """A convex shape, its corners anticlockwise."""
    d = np.full((N, N), -9.0)
    for (x0, y0), (x1, y1) in zip(points, [*points[1:], points[0]]):
        n = math.hypot(x1 - x0, y1 - y0)
        d = np.maximum(d, ((X - x0) * (y1 - y0) - (Y - y0) * (x1 - x0)) / n)
    return d


def wave(y, high, times, phase, w):
    return np.abs(Y - y - high * np.sin(TAU * (X * times + phase))) - w / 2


def boats():
    """The invented song of the public pages, as its sleeve is drawn there."""
    art = paper("0f4157")
    ink(art, disc(0.7, 0.7, 0.13), "e6bd62")
    ink(art, polygon([(0.33, 0.2), (0.67, 0.2), (0.8, 0.4), (0.2, 0.4)]), "f4f1ea")
    ink(art, polygon([(0.26, 0.45), (0.48, 0.45), (0.48, 0.77)]), "f4f1ea")
    ink(art, wave(0.125, 0.016, 4, 0.1, 0.03), "5fa3a0")
    return art


def strings():
    art = paper("0c6b66")
    for i, c in enumerate(("f39ac0", "f4f1ea", "e6bd62", "b79cf0", "8fd0f2")):
        fan = (i - 2) * 0.17 * np.clip((X - 0.12) / 0.88, 0, 1) ** 1.6
        y = 0.5 + fan + 0.05 * np.sin(TAU * (X * 1.1 + 0.05)) * (1 - 0.5 * X)
        ink(art, np.abs(Y - y) - 0.011, c)
    return art


def arcs():
    art = paper("f0a7c0")
    for r, c in ((0.92, "c8347a"), (0.74, "f4d9c6"), (0.56, "7a2c5a"), (0.38, "f0b24a"), (0.2, "f4f1ea")):
        ink(art, disc(0, 0, r), c)
    return art


COVERS = {"boats": boats, "strings": strings, "arcs": arcs}
# The sleeves behind show little more than their edges, so they are plain colours.
PLAIN = ["d9a441", "6a4fb0", "e8e2d4", "c8347a", "2f7fb0", "7f9c35", "26333c", "d8692f", "8fc3dd", "b79cf0", "efc9d6", "1f7a72"]


def printed(name):
    """A sleeve with one of the covers on it."""
    image = bpy.data.images.new(name, N, N, float_buffer=True)
    image.colorspace_settings.name = "Linear Rec.709"
    image.pixels.foreach_set(np.dstack([COVERS[name](), np.ones((N, N))]).astype(np.float32).ravel())
    m = Mat(name, rough=0.42, coat=0.3, coat_rough=0.22)
    t = m.node("ShaderNodeTexImage", image=image, extension="EXTEND")
    side = SLEEVE * MM
    m.link(m.coords((1 / side, 1 / side, 1 / side)), t.inputs["Vector"])
    return card(m, t.outputs["Color"])


def card(m, color):
    """Printed board: a fine tooth, and ink that is never quite even."""
    m.base(m.mix(color, m.ramp(m.noise(m.coords((1.1, 1.1, 1.1)), 1, 4), [(0.3, "dcdad6"), (0.65, "ffffff")]), 0.5))
    return m.bump(m.noise(m.coords((55, 55, 55)), 1, 2), 0.12, 0.002)


# --- records -------------------------------------------------------------------------------------


def sleeve(mat, parent):
    """A cover standing on its lower edge, its lower left corner at the parent's origin, facing -y."""
    turned = empty((0, 0, 0), (TAU / 4, 0, 0), parent)
    return plate([rounded(0, 0, SLEEVE, SLEEVE, 1.4)], -THICK, 0, mat, 1.5, turned)


def vinyl(x, parent):
    """The disc, half out of its sleeve."""
    black = Mat("vinyl", "08080a", rough=0.26, coat=0.25, coat_rough=0.2, Anisotropic=0.9)
    tangent = black.node("ShaderNodeTangent", direction_type="RADIAL", axis="Z")
    black.link(tangent.outputs[0], black.b.inputs["Tangent"])
    far = black.node("ShaderNodeVectorMath", operation="LENGTH")
    black.link(black.coords((1, 1, 1)), far.inputs[0])
    groove = black.node("ShaderNodeTexNoise", noise_dimensions="1D", Scale=46.0, Detail=6.0)
    black.link(far.outputs["Value"], groove.inputs["W"])
    black.bump(groove.outputs["Fac"], 0.5, 0.006)
    disc_ = empty((x, THICK / 2, SLEEVE / 2), (TAU / 4, 0, 0), parent)
    # The rim, the grooves, the gaps between the songs and the smooth run-out by the label.
    face = [(3.6, 1), (52, 1), (57, 0.75)]
    for a, b in ((60, 82), (84, 107), (109, 130), (132, 146)):
        face += [(a, 0.75), (a + 0.6, 0.95), (b - 0.6, 0.95), (b, 0.75)]
    face += [(148, 1.1), (150.4, 0.9), (151, 0), (150.4, -0.9), (148, -1.1), (3.6, -1)]
    lathe(face, black, parent=disc_, n=360, sharp=20)
    for r0, r1, z, c in ((3.6, 50, 1.15, "e6bd62"), (30, 31.2, 1.2, "0f4157"), (44, 45.2, 1.2, "0f4157")):
        lathe([(r0, z), (r1, z)], Mat("label", c, rough=0.55), parent=disc_, n=180)


def row(count, front, gap, seed):
    """Records one behind another, as straight as a hand leaves them."""
    chance = random.Random(seed)
    plain = [card(Mat("cover", rough=0.45, coat=0.3, coat_rough=0.25), c) for c in PLAIN]
    y = 0
    for i in range(count):
        x = chance.uniform(-5, 5) if i else 0
        turn = math.radians(chance.uniform(-1.6, 1.6) if i else 0)
        at = empty((x - SLEEVE / 2, y, 0.2), (0, 0, turn))
        sleeve(printed(front) if i == 0 else plain[(i * 5 + i // 12) % len(plain)], at)
        y += gap + chance.uniform(-3, 3)


# --- pictures ------------------------------------------------------------------------------------


def room(middle, tall, lens=85):
    """The same corner of a table for each of them, so a longer row looks longer."""
    x, y, z = middle
    far = tall * lens / 36
    turn, up = math.radians(-33), math.radians(24)
    at = (x + far * math.sin(turn) * math.cos(up), y - far * math.cos(turn) * math.cos(up), z + far * math.sin(up))
    camera(at, middle, lens, "Z")
    catcher((0, 0, 0))
    world(0.42, bottom="565a62", axis="Z")
    area((x - 900, y - 900, 1500), middle, (900, 900), 2300, "fff4e6")
    area((x + 1100, y - 700, 700), middle, (260, 1100), 760, "eaf1ff")
    area((x + 200, y + 1100, 1300), middle, (1200, 500), 700)


def free():
    at = empty((-SLEEVE / 2 - 60, 0, 0.2))
    sleeve(printed("boats"), at)
    vinyl(SLEEVE - 18, at)
    room((14, 0, 146), 580)


def plus():
    row(15, "strings", 25, 3)
    room((2, 165, 142), 640)


def ultra():
    row(90, "arcs", 25, 8)
    room((-10, 270, 118), 640)


PICTURES = {"free": free, "plus": plus, "ultra": ultra}
out, names, quick = arguments(PICTURES)
for name in names:
    render(PICTURES[name], f"{out}/{name}.png", 1200, 900, quick)
