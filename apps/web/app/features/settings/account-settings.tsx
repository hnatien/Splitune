import type { Level, UpdateMeInput } from '@splitune/contracts'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import type { z } from 'zod'
import { client } from '@/lib/api'
import { m } from '@/lib/i18n'
import { INSTRUMENTS, type InstrumentName, instrumentLabel } from '@/lib/instruments'
import { type MeData, meQuery } from '@/lib/session'
import { Button } from '@/ui/button'
import { Input } from '@/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/ui/select'
import { Avatar } from '../shell/avatar'
import { useSignOut } from '../shell/use-sign-out'
import { type DeleteStep, PrivacySettings } from './privacy-settings'
import { SegmentSetting, SettingRow, SettingRows, SettingsPage } from './setting-row'
import { useSaveState } from './use-save-state'

// Settings → Account (27 §3.9): who is signed in, with the way out beside them, then the profile's
// questions, then Privacy and data with the permanent action last. The old Profile and Privacy URLs
// land on the section anchors (#profile, #privacy; Google re-authentication returns to #leave, the
// delete row). The main instrument is a menu, since six segments would wrap on a phone.

type Patch = z.infer<typeof UpdateMeInput>

export function useUpdateMe() {
  const queryClient = useQueryClient()
  return async (patch: Patch) => {
    queryClient.setQueryData(meQuery.queryKey, await client.me.update(patch))
  }
}

const LEVELS: z.infer<typeof Level>[] = ['just_started', 'few_songs', 'returning']

function levelLabel(level: z.infer<typeof Level>) {
  if (level === 'few_songs') return m['settings.level_few_songs']()
  if (level === 'returning') return m['settings.level_returning']()
  return m['settings.level_just_started']()
}

export function AccountSettings({
  me,
  deleteDialog,
}: {
  me: MeData
  /** Opens "Delete my account" at this step (Google re-authentication returns to confirm). */
  deleteDialog?: DeleteStep | undefined
}) {
  return (
    <SettingsPage title={m['settings.account']()}>
      <Profile me={me} />
      <PrivacySettings me={me} deleteDialog={deleteDialog} />
    </SettingsPage>
  )
}

/** Whose account this is: the picture, the name as saved and what they sign in with. */
function Identity({ me }: { me: MeData }) {
  const signOut = useSignOut()
  const signIn = me.username ?? me.email
  const name = me.display_name ?? signIn
  return (
    <div data-slot="identity" className="flex items-center gap-4 pb-5">
      <Avatar name={name} className="size-14 bg-hover text-title" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="truncate text-heading">{name}</p>
        <p className="truncate text-body-sm text-muted-foreground">
          {m['settings.signs_in_as']({ name: signIn })}
        </p>
      </div>
      <Button variant="outline" size="sm" className="-mx-(--pad)" onClick={signOut}>
        {m['nav.sign_out']()}
      </Button>
    </div>
  )
}

function Profile({ me }: { me: MeData }) {
  const current = useQuery({ ...meQuery, initialData: me }).data ?? me
  const update = useUpdateMe()
  const name = useSaveState()
  const instrument = useSaveState()
  const [displayName, setDisplayName] = useState(current.display_name ?? '')
  const nameId = useId()
  const instrumentId = useId()
  return (
    // The name is the group's visible head, so its heading is for assistive tech alone.
    <section id="profile" aria-labelledby="profile-title" className="-mt-5 scroll-mt-24">
      <h2 id="profile-title" className="sr-only">
        {m['settings.profile']()}
      </h2>
      <Identity me={current} />
      <SettingRows className="border-t border-border">
        <SettingRow
          label={m['settings.name']()}
          hint={m['settings.name_hint']()}
          htmlFor={nameId}
          state={name.state}
        >
          <Input
            id={nameId}
            className="sm:w-76"
            value={displayName}
            maxLength={100}
            autoComplete="name"
            onChange={(event) => setDisplayName(event.target.value)}
            onBlur={() => {
              const value = displayName.trim()
              if (value === (current.display_name ?? '')) return
              void name.run(() => update({ display_name: value || null }))
            }}
          />
        </SettingRow>
        <SettingRow
          label={m['settings.instrument']()}
          htmlFor={instrumentId}
          state={instrument.state}
        >
          <Select
            value={current.primary_instrument ?? 'guitar'}
            onValueChange={(value) =>
              void instrument.run(() => update({ primary_instrument: value as InstrumentName }))
            }
          >
            <SelectTrigger id={instrumentId}>
              <SelectValue>{(value: InstrumentName) => instrumentLabel(value)}</SelectValue>
            </SelectTrigger>
            <SelectContent align="end" aria-label={m['settings.instrument']()}>
              {INSTRUMENTS.map((value) => (
                <SelectItem key={value} value={value}>
                  {instrumentLabel(value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SegmentSetting
          label={m['settings.level']()}
          value={current.level ?? 'just_started'}
          options={LEVELS.map((value) => ({ value, label: levelLabel(value) }))}
          onChange={(value) => update({ level: value })}
        />
      </SettingRows>
    </section>
  )
}
