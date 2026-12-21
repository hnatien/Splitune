import {
  CheckIcon,
  CircleCheckIcon,
  CloudOffIcon,
  CopyIcon,
  InfoIcon,
  RotateCwIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { canAddToHomeScreen, usePlaybackActive, usePwa } from '@/lib/app-state'
import { isInAppBrowser } from '@/lib/capabilities'
import { m } from '@/lib/i18n'
import { track } from '@/lib/track'
import { useOnline } from '@/lib/use-online'
import { cn } from '@/lib/utils'
import { Button } from '@/ui/button'
import { Banner } from '@/ui/status-message'

const INSTALL_HINT_KEY = 'splitune.install-hint'

// Page-level notices every shell shows under its bar (27 §3.11, s47 direction §1). "A new version
// is ready" is held back while audio plays, so a reload never cuts into practice. Each is one
// quiet line, never a tinted bar. The UA is read only for the in-app banner (24 §4), after
// hydration so server and client markup match.
export function SystemBanners({
  installHint = false,
  fill = false,
}: {
  installHint?: boolean
  /** A full-bleed screen (Practice): the banners take its gutters, not the page's column. */
  fill?: boolean
}) {
  const online = useOnline()
  const [inApp, setInApp] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [copied, setCopied] = useState(false)
  const [addToHome, setAddToHome] = useState(false)
  const updateReady = usePwa((s) => s.updateReady)
  const applyUpdate = usePwa((s) => s.applyUpdate)
  const playing = usePlaybackActive((s) => s.active)

  useEffect(() => setInApp(isInAppBrowser(navigator.userAgent)), [])
  useEffect(() => {
    if (installHint) setAddToHome(canAddToHomeScreen() && !storedFlag(INSTALL_HINT_KEY))
  }, [installHint])

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      track('in_app_browser_opened_external', {})
    } catch {
      setCopied(false)
    }
  }

  return (
    <div
      data-slot="system-banners"
      className={cn(
        'flex w-full flex-col empty:hidden',
        fill ? 'px-3 sm:px-4' : 'mx-auto max-w-page px-4 sm:px-6 lg:px-8',
      )}
    >
      {!online && (
        <Banner tone="warning" icon={<CloudOffIcon aria-hidden />} title={m['system.offline']()} />
      )}
      {updateReady && !playing && (
        <Banner
          tone="info"
          icon={<CircleCheckIcon aria-hidden />}
          title={m['system.update_ready']()}
          actions={
            <Button variant="outline" size="sm" onClick={applyUpdate}>
              <RotateCwIcon aria-hidden />
              {m['system.reload']()}
            </Button>
          }
        />
      )}
      {addToHome && !inApp && (
        <Banner
          tone="info"
          icon={<InfoIcon aria-hidden />}
          title={m['system.install_ios']()}
          dismiss={{
            label: m['system.dismiss'](),
            onDismiss: () => {
              setFlag(INSTALL_HINT_KEY)
              setAddToHome(false)
            },
          }}
        />
      )}
      {inApp && !dismissed && (
        <Banner
          tone="warning"
          icon={<TriangleAlertIcon aria-hidden />}
          title={m['system.in_app_browser']()}
          description={m['system.in_app_browser_hint']()}
          actions={
            <Button variant="outline" size="sm" onClick={copyLink}>
              {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
              {copied ? m['system.link_copied']() : m['system.copy_link']()}
            </Button>
          }
          dismiss={{ label: m['system.dismiss'](), onDismiss: () => setDismissed(true) }}
        />
      )}
    </div>
  )
}

function storedFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function setFlag(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Not remembered: the hint comes back on the next visit.
  }
}
