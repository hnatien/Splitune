"""`notes.vocals` stage module (see stage_notes.stage)."""

from .stage import bind, warmer

describe, run = bind("vocals")
warm = warmer("vocals")
