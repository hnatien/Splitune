"""allin1 segments onto the beat grid: labels, downbeat snapping, collapsed and short segments."""

from __future__ import annotations

from stage_sections import snap
from stage_sections.snap import RawSegment

# A downbeat every 2 s from 0.5 s (bars of 4 beats at 120 BPM).
DOWNBEATS = [0.5 + 2 * k for k in range(20)]
DURATION = 41.0


def conf(t: float) -> float:
    return round(t / 100, 4)


def build(raw: list[RawSegment], min_bars: int = 1) -> list[dict[str, object]]:
    return snap.build(raw, DOWNBEATS, DURATION, min_bars=min_bars, confidence=conf)


def test_maps_every_allin1_label() -> None:
    for label in ("intro", "verse", "chorus", "bridge", "solo", "inst", "outro", "break"):
        assert snap.section_label(label) == label
    assert snap.section_label("prechorus") == "unknown"  # allin1 never emits it
    assert snap.section_label("whatever") == "unknown"


def test_snaps_boundaries_to_the_nearest_downbeat_and_covers_the_song() -> None:
    segments = build(
        [
            RawSegment(0.0, 0.4, "start"),
            RawSegment(0.4, 8.3, "intro"),
            RawSegment(8.3, 24.9, "verse"),
            RawSegment(24.9, 39.4, "chorus"),
            RawSegment(39.4, 41.0, "end"),
        ]
    )
    assert segments == [
        {"id": "s0000", "t0": 0.0, "t1": 8.5, "label": "intro", "boundary_confidence": 1.0},
        {"id": "s0001", "t0": 8.5, "t1": 24.5, "label": "verse", "boundary_confidence": 0.083},
        {
            "id": "s0002",
            "t0": 24.5,
            "t1": DURATION,
            "label": "chorus",
            "boundary_confidence": 0.249,
        },
    ]
    assert all(s["t0"] in DOWNBEATS for s in segments[1:])


def test_ties_go_to_the_earlier_downbeat() -> None:
    assert snap.nearest_downbeat(9.5, DOWNBEATS) == 8.5
    assert snap.nearest_downbeat(9.6, DOWNBEATS) == 10.5
    assert snap.nearest_downbeat(-3.0, DOWNBEATS) == 0.5
    assert snap.nearest_downbeat(99.0, DOWNBEATS) == DOWNBEATS[-1]


def test_a_segment_that_snaps_to_nothing_gives_way_to_the_next() -> None:
    segments = build(
        [
            RawSegment(0.0, 10.4, "verse"),
            RawSegment(10.4, 10.9, "break"),  # both of its boundaries snap to 10.5
            RawSegment(10.9, 30.0, "chorus"),
            RawSegment(30.0, 41.0, "outro"),
        ]
    )
    assert [(s["t0"], s["label"]) for s in segments] == [
        (0.0, "verse"),
        (10.5, "chorus"),
        (30.5, "outro"),
    ]
    # The surviving boundary keeps the stronger of the two activations.
    assert segments[1]["boundary_confidence"] == conf(10.9)


def test_short_segments_join_their_neighbours() -> None:
    raw = [
        RawSegment(0.0, 2.6, "intro"),  # 1 bar after snapping: joins the next
        RawSegment(2.6, 20.4, "verse"),
        RawSegment(20.4, 22.4, "break"),  # 1 bar: joins the verse
        RawSegment(22.4, 41.0, "chorus"),
    ]
    assert [s["label"] for s in build(raw)] == ["intro", "verse", "break", "chorus"]
    joined = build(raw, min_bars=2)
    assert [(s["t0"], s["label"], s["boundary_confidence"]) for s in joined] == [
        (0.0, "verse", 1.0),
        (22.5, "chorus", conf(22.4)),
    ]


def test_edge_and_empty_inputs() -> None:
    assert build([]) == []
    assert build([RawSegment(0, 2, "start"), RawSegment(2, 41, "end")]) == []
    one = build([RawSegment(0.0, 41.0, "verse")])
    assert one == [
        {"id": "s0000", "t0": 0.0, "t1": DURATION, "label": "verse", "boundary_confidence": 1.0}
    ]
    # Segments after the song's end are dropped; the last one runs to the end.
    late = build([RawSegment(0, 30, "verse"), RawSegment(30, 50, "outro"), RawSegment(50, 60, "x")])
    assert [(s["label"], s["t1"]) for s in late] == [("verse", 30.5), ("outro", DURATION)]
