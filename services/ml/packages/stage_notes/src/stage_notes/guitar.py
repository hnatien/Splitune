"""`notes.guitar` stage module (see stage_notes.stage)."""

from .stage import bind, warmer

describe, run = bind("guitar")
warm = warmer("guitar")
