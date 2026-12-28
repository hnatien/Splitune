// Doc 26 §12.1, the segmented bar: one of a few, on a track. Shared by ToggleGroup, Tabs
// `segmented` and the public pages' switches, so they stay one control. `--box` is the target's
// height (§8), set on the track; the 32 px track is drawn inside it, and a segment fills the
// track's height and corners so none of the track shows around the chosen one.

/** The track the segments lie in. */
export const SEGMENT_TRACK =
  'relative isolate before:pointer-events-none before:absolute before:inset-x-0 before:inset-y-[calc((var(--box)-2rem)/2)] before:-z-10 before:rounded-field before:bg-segment-track'

/** The chosen segment as an element. Its edge is a quiet grey line, and the ink once contrast is increased (§4.5). */
export const SEGMENT = 'bg-segment inset-ring-[1.5px] inset-ring-segment-edge'

/** One choice: the box is the whole target, its face (and focus outline) the segment inside it. */
export const SEGMENT_BOX =
  'relative min-h-(--box) outline-none before:absolute before:inset-x-0 before:inset-y-[calc((var(--box)-2rem)/2)] before:-z-10 before:rounded-field before:transition-[background-color,box-shadow] before:duration-(--duration-fast) before:ease-standard focus-visible:before:outline-(length:--focus-width) focus-visible:before:outline-ring focus-visible:before:outline-solid focus-visible:before:-outline-offset-2'

// The Select's look (26 §12.1), shared with a menu that chooses one of a few the same way
// (Practice's part switcher, whose list also holds an action, so it is no listbox).

/** The trigger: a filled 32 px face inside the whole target. */
export const SELECT_FACE = `${SEGMENT_BOX} isolate flex max-w-full items-center justify-between gap-2 pr-2.5 pl-3 text-body-sm whitespace-nowrap select-none [--box:var(--control-size)] before:bg-segment-track hover:before:bg-hover data-popup-open:before:bg-hover`

/** One row of the list: 28 px on fine pointers, the whole target on coarse ones. */
export const SELECT_ROW =
  'min-h-7 rounded-field py-1 pr-10 pl-3 text-body-sm select-none pointer-coarse:min-h-control'
