import { useNavigate, useRouterState } from '@tanstack/react-router'
import { lazy, Suspense, useState } from 'react'
import type { MeData } from '@/lib/session'
import type { AddTab } from '../import/add-song-state'

const AddSongDialog = lazy(() => import('../import/add-song-dialog'))

// `/library?add=file|link|record` opens Add song over the library (27 §1, §3.6). The dialog loads on
// first use; closing it drops `add` and leaves the rest of the library's URL as it was.
export function AddSongHost({ me }: { me: MeData }) {
  const navigate = useNavigate()
  const location = useRouterState({ select: (state) => state.location })
  const inLibrary = location.pathname === '/library'
  const add = inLibrary ? (location.search as { add?: AddTab }).add : undefined
  // The tab it opened on, kept until it has faded out (26 §10). Another page drops it at once.
  const [shown, setShown] = useState(add)
  if (add ? !shown : shown && !inLibrary) setShown(add)
  const tab = add ?? (inLibrary ? shown : undefined)
  if (!tab) return null
  const close = () => {
    const { add: _closed, ...rest } = location.search as Record<string, unknown>
    void navigate({ to: '/library', search: rest, replace: true })
  }
  return (
    <Suspense>
      <AddSongDialog
        me={me}
        tab={tab}
        open={add !== undefined}
        onClose={close}
        onClosed={() => setShown(undefined)}
      />
    </Suspense>
  )
}
