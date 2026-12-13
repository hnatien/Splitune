import { createFileRoute, Outlet } from '@tanstack/react-router'

// Focus shell routes (onboarding, practice, edit) render their own FocusShell with the page's
// status bar content.
export const Route = createFileRoute('/_focus')({ component: FocusLayout })

// The empty box is where a song's waveform lands when it is opened from the library (styles.css,
// "song-open"): the place of Practice's song map. It belongs to the layout because the browser
// drops a running view transition as soon as an element it animates leaves the page, and
// Practice swaps its loading screen for the song within that time.
function FocusLayout() {
  return (
    <>
      <span
        aria-hidden
        data-slot="song-wave-place"
        className="pointer-events-none fixed inset-x-4 top-15.5 h-8 sm:h-17.5"
      />
      <Outlet />
    </>
  )
}
