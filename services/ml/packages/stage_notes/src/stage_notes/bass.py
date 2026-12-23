"""`notes.bass` stage module (see stage_notes.stage)."""

from .stage import bind, warmer

describe, run = bind("bass")
warm = warmer("bass")
