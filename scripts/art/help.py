"""The pictures on the public Help page (doc 26 §4.8), modelled and rendered in Blender: a guitar lead
pulled out, the same lead plugged in, and a page-turner pedal.

    blender -b --factory-startup -P scripts/art/help.py -- <png dir> [name ...] [--quick]
    python scripts/art/webp.py <png dir> apps/web/public/art/help

Everything is its usual size, in millimetres, and carries no maker's mark.
"""

import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402, F403

LEAD = 3.3  # the lead's radius
BARREL = 7.4  # the plug's


def nickel():
    return Mat("nickel", "dcdee2", 1.0, 0.13)


def braid(length):
    """A woven jacket: charcoal threads crossed by pale ones, by the lead's own length and girth."""
    m = Mat("braid", rough=0.8)
    m.b.inputs["Sheen Weight"].default_value = 0.25
    uv = m.node("ShaderNodeSeparateXYZ")
    m.link(m.node("ShaderNodeTexCoord").outputs["UV"], uv.inputs[0])
    strands = 7
    waves = []
    for way in (1, -1):
        lean = m.node("ShaderNodeMath", operation="MULTIPLY")
        lean.inputs[1].default_value = way * strands * length / (TAU * LEAD) * 0.8
        m.link(uv.outputs[0], lean.inputs[0])
        turn = m.node("ShaderNodeMath", operation="MULTIPLY_ADD")
        turn.inputs[1].default_value = strands
        m.link(uv.outputs[1], turn.inputs[0])
        m.link(lean.outputs[0], turn.inputs[2])
        wave = m.node("ShaderNodeMath", operation="PINGPONG")
        wave.inputs[1].default_value = 0.5
        m.link(turn.outputs[0], wave.inputs[0])
        waves.append(wave)
    both = m.node("ShaderNodeMath", operation="MULTIPLY")
    m.link(waves[0].outputs[0], both.inputs[0])
    m.link(waves[1].outputs[0], both.inputs[1])
    m.base(m.ramp(both.outputs[0], [(0.0, "1d1f24"), (0.1, "2b2e34"), (0.13, "d9cdb4"), (0.25, "efe5cf")]))
    return m.bump(both.outputs[0], 0.35, 0.004)


def plug(at, turn, parent=None):
    """A quarter-inch plug lying down, its tip pointing away from where the lead enters it."""
    g = empty(at, (TAU / 4, 0, math.radians(turn)), parent)
    metal, black = nickel(), Mat("black", "0d0e10", rough=0.35)
    grip = [(0.001, 0), (4.6, 0), (5.2, 3), (6.2, 12), (BARREL, 15), (BARREL, 46), (6.3, 50), (5, 51), (0.001, 51)]
    lathe(eased(grip, 1), metal, parent=g)
    for z in np.arange(19, 34, 2.2):
        lathe([(BARREL - 0.5, z - 0.6), (BARREL + 0.12, z - 0.35), (BARREL + 0.12, z + 0.35), (BARREL - 0.5, z + 0.6)], black, parent=g)
    shaft = [(0.001, 50), (3.17, 50), (3.17, 72.5), (0.001, 72.5)]
    lathe(eased(shaft, 0.3), metal, parent=g)
    lathe([(0.001, 72.3), (3.17, 72.3), (3.17, 73.7), (0.001, 73.7)], black, parent=g)
    tip = [(0.001, 73.5), (3.17, 73.5), (3.17, 75.5), (2.3, 77.2), (2.3, 77.8), (3.05, 79.2), (2.6, 80.8), (1.1, 83), (0.001, 83.4)]
    lathe(eased(tip, 0.6), metal, parent=g)
    # The spring that keeps the lead from kinking.
    turns = np.linspace(0, TAU * 9, 400)
    wire([(4 * math.cos(a), 4 * math.sin(a), -a / TAU * 2.1 + 1) for a in turns], 0.75, metal, g)
    return g


def lead(points):
    long = sum(math.dist(a, b) for a, b in zip(points, points[1:]))
    wire(points, LEAD, braid(long), res=10)


def along(points, n=60):
    """A path eased through the points given (Catmull–Rom), in space."""
    p = np.array(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.linspace(0, 1, n, endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return [tuple(v) for v in [*out, p[-2]]]


def heading(turn):
    a = math.radians(turn)
    return np.array((math.sin(a), -math.cos(a), 0))


def room(middle, tall, turn, up, lens=85):
    """The corner of a table the records and the tuning fork stand on (fork.py)."""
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


def unplugged():
    """A lead put down in loose coils, one plug lying in front and the other inside them."""
    turn, foot = 38, np.array((-20, -92, BARREL + 0.2))
    d = heading(turn)
    plug(tuple(foot), turn)
    path = [foot, foot - d * 16, foot - d * 40 + (0, 0, -2.8)]
    for i in range(1, 15 * 2 + 8):
        a, n = math.radians(250) - i * TAU / 15, i / 15
        r = 78 + 4 * math.sin(n * 4.1) - 3.4 * n
        rise = LEAD + 0.3 + n * 5.2
        path.append(np.array((r * 1.08 * math.cos(a), 30 + r * math.sin(a), rise)))
    other, back = 52, np.array((-26, 40, BARREL + 0.2))
    e = heading(other)
    path += [np.array((46, 80, 13)), np.array((14, 82, 7)), np.array((-24, 76, 4)), np.array((-49, 64, 3.8)), back - e * 15 + (0, 0, -1.2), back]
    plug(tuple(back), other)
    lead(along(path, 24))
    room((-8, -16, 4), 292, -14, 42)


def plugged():
    """The same lead in a jack: a plate let into the end of a walnut block, as on the side of a guitar."""
    brown = [(0.2, "3a2210"), (0.42, "5c3a1c"), (0.6, "744c26"), (0.8, "8d6233")]
    block = wood("block", brown, 30, 0.35, "X", coat=0.7, rough=0.42, coat_rough=0.08)
    turn = -24
    wall = empty((0, 0, 0), (0, 0, math.radians(turn)))
    # Its face looks along -y, the way the plug comes from; the jack is at the parent's x and z.
    box(-88, 0, 0, 88, 66, 84, block, 5, wall, 8)
    metal, high = nickel(), 40
    face = empty((0, 0, high), (TAU / 4, 0, 0), wall)
    plate([rounded(-24, -17, 24, 17, 7), circle(0, 0, 6)], 0, 1.8, metal, 0.7, face)
    lathe(eased([(0.001, 1), (3.4, 1), (3.4, 5), (5.4, 5), (5.4, 1)], 0.4), metal, parent=face)
    nut = [(9.2 * math.cos(a), 9.2 * math.sin(a)) for a in np.arange(6) * TAU / 6 + 0.3]
    plate([np.array(nut), circle(0, 0, 5)], 1.6, 4, metal, 0.4, face)
    slot = Mat("slot", "16171a", rough=0.7)
    for x in (-18, 18):
        lathe(eased([(0.001, 3), (2.6, 2.7), (3.6, 1.6), (0.001, 1.6)], 0.4), metal, (x, 0, 0), parent=face)
        for size in ((2.3, 0.4), (0.4, 2.3)):
            box(x - size[0], -size[1], 2.6, x + size[0], size[1], 3.05, slot, 0, face)
    # The barrel stops at the nut; what is past it is inside.
    a = math.radians(turn)
    out = np.array((math.sin(a), -math.cos(a), 0))
    foot = out * 55.5 + (0, 0, high)
    plug(tuple(foot), turn + 180)
    lead(along([
        foot, foot + out * 14, foot + out * 34 + (0, 0, -3), foot + out * 58 + (-4, 0, -16), foot + out * 78 + (0, 6, -31),
        foot + out * 88 + (20, 16, -36.4), foot + (6, -56, -36.4), foot + (66, -30, -36.4), foot + (122, -46, -36.4), foot + (200, -40, -36.4), foot + (330, -60, -36.4),
    ], 24))
    room((2, -52, 36), 212, 34, 20)


def pedal():
    """Two treadles on a metal foot, as wide apart as two feet of the same shoe: left again, right go."""
    dark = Mat("body", "45464a", 0.7, 0.4)
    dark.bump(dark.noise(dark.coords((900, 900, 900)), 1, 2), 0.12, 0.002)
    rubber = Mat("rubber", "17181b", rough=0.55)
    turn = empty((0, 0, 0), (0, 0, math.radians(-10)))
    plate([rounded(-104, -56, 104, 56, 16)], 2, 17, dark, 4, turn)
    for x in (-88, 88):
        for y in (-40, 40):
            lathe([(0.001, 0), (8, 0), (8, 3), (0.001, 3)], rubber, (x, y, 0), parent=turn, n=48)
    for side in (-1, 1):
        tread = empty((side * 50, 40, 23), (math.radians(5), 0, 0), turn)
        plate([rounded(-43, -88, 43, 8, 11)], 0, 8, dark, 2.4, tread)
        plate([rounded(-37, -82, 37, -8, 7)], 7.6, 9.4, rubber, 0.7, tread)
        for y in np.arange(-74, -12, 7.2):
            plate([rounded(-31, y, 31, y + 2.8, 1.39)], 9, 10.6, rubber, 0.6, tread)
    glow = Mat("light", "7fe0d0", rough=0.3)
    glow.b.inputs["Emission Color"].default_value = srgb("5fe3cf")
    glow.b.inputs["Emission Strength"].default_value = 2.5
    lathe(eased([(0.001, 19), (2.2, 18.6), (2.6, 17), (0.001, 17)], 0.4), glow, (0, 44, 0), parent=turn, n=48)
    room((0, -4, 14), 196, -8, 46)


PICTURES = {
    "unplugged": (unplugged, 1200, 1400),
    "plugged": (plugged, 1200, 900),
    "pedal": (pedal, 1200, 900),
}
out, names, quick = arguments(PICTURES)
for name in names:
    build, width, height = PICTURES[name]
    render(build, f"{out}/{name}.png", width, height, quick)
