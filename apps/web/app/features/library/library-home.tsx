import { useNavigate } from '@tanstack/react-router'
import { createContext, type ReactNode, useContext, useState } from 'react'
import { LibraryPage, type LibrarySearch } from './library-page'

const LibrarySearchContext = createContext<LibrarySearch>({})

/**
 * The library, and what opens over it. `search` is undefined while the address is a dialog's
 * (`/settings/*`): the library then keeps the filters it had.
 */
export function LibraryHome({
  search,
  children,
}: {
  search: (LibrarySearch & { add?: unknown }) | undefined
  children: ReactNode
}) {
  const [kept, setKept] = useState(search)
  if (search && search !== kept) setKept(search)
  const { add: _add, ...filters } = search ?? kept ?? {}
  return (
    <LibrarySearchContext value={filters}>
      <LibraryPage search={filters} />
      {children}
    </LibrarySearchContext>
  )
}

/** Goes back to the library as it stands behind the dialog, its filters and scroll unchanged. */
export function useBackToLibrary() {
  const navigate = useNavigate()
  const search = useContext(LibrarySearchContext)
  return () => void navigate({ to: '/library', search, replace: true })
}
