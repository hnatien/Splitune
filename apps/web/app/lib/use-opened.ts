import { useState } from 'react'

/** True from the first time `open` is true, so an overlay keeps its closing animation. */
export function useOpened(open: boolean): boolean {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  return opened
}
