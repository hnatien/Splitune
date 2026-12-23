"""`notes.piano` stage module (see stage_notes.stage)."""

from .stage import bind, warmer

describe, run = bind("piano")
warm = warmer("piano")
