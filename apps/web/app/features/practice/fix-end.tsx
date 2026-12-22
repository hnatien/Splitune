import { CheckIcon } from 'lucide-react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { EmptyState } from '@/ui/empty-state'
import { type FixSession, useFix } from './fix-session'

// Where the queue ends (27 §3.8), and a part with nothing unsure: what was done in one line, and
// the one thing to do next.

export function FixEnd({ session, onBack }: { session: FixSession; onBack: () => void }) {
  const { done, open } = session
  const left = open.length
  const worked = done.kept + done.changed > 0
  const back = (
    <Button variant={left > 0 ? 'outline' : 'primary'} size="lg" onClick={onBack}>
      {m['fix.back_to_practice']()}
    </Button>
  )
  if (left > 0) {
    return (
      <Frame>
        <EmptyState
          icon={<CheckIcon aria-hidden />}
          title={left === 1 ? m['fix.end_left_one']() : m['fix.end_left']({ count: String(left) })}
          description={[worked ? summary(done) : '', m['fix.end_left_hint']()]
            .filter(Boolean)
            .join(' ')}
          action={
            <Button variant="primary" size="lg" onClick={session.goThroughSkipped}>
              {left === 1
                ? m['fix.go_through_one']()
                : m['fix.go_through']({ count: String(left) })}
            </Button>
          }
          secondaryAction={back}
          className="py-8"
        />
      </Frame>
    )
  }
  return (
    <Frame>
      <EmptyState
        icon={<CheckIcon aria-hidden />}
        title={worked ? m['fix.end_title']() : m['fix.empty_title']()}
        description={worked ? `${summary(done)} ${m['fix.end_hint']()}` : m['fix.empty_hint']()}
        action={back}
        {...(worked
          ? {
              secondaryAction: (
                <Button
                  variant="quiet"
                  size="lg"
                  onClick={() => useFix.setState({ dialog: 'edits' })}
                >
                  {m['fix.see_edits']()}
                </Button>
              ),
            }
          : {})}
        className="py-8"
      />
    </Frame>
  )
}

const summary = ({ kept, changed }: FixSession['done']) => {
  if (changed === 0) return m['fix.end_kept']({ kept: String(kept) })
  if (kept === 0) return m['fix.end_changed']({ changed: String(changed) })
  return m['fix.end_summary']({ kept: String(kept), changed: String(changed) })
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-slot="fix-end"
      role="status"
      className="flex min-h-0 shrink-0 flex-col justify-center overflow-y-auto border-t border-border bg-panel pb-[env(safe-area-inset-bottom)] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-(--duration-base)"
    >
      {children}
    </div>
  )
}
