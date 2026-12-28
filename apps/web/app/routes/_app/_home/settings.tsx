import { createFileRoute, Outlet } from '@tanstack/react-router'
import { useBackToLibrary } from '@/features/library/library-home'
import { SettingsDialog } from '@/features/settings/settings-dialog'
import { m } from '@/lib/i18n'

// Settings (27 §3.9): a dialog over the library, with the section list and the selected section.
export const Route = createFileRoute('/_app/_home/settings')({
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['settings.title']() }) }] }),
  component: Settings,
})

function Settings() {
  const close = useBackToLibrary()
  return (
    <SettingsDialog onClosed={close}>
      <Outlet />
    </SettingsDialog>
  )
}
