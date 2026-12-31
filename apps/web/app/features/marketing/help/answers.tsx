import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { m } from '@/lib/i18n'

// What Help answers (27 §3.2). An answer another page gives is that page's own string, so the two
// cannot come to disagree. `also` holds the words people type for it.

export type Answer = { id: string; q: string; a: string; also?: string; more?: ReactNode }
export type Topic = { id: string; title: string; hint: string; answers: Answer[] }

export const LINK =
  'inline-flex min-h-target items-center rounded-media text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'

/** Settings has an address of its own, which only someone signed in can open. */
export function topics(signedIn: boolean): Topic[] {
  const tests = (
    <Link to="/accuracy" className={LINK}>
      {m['home.scores_link']()}
    </Link>
  )
  const display = signedIn && (
    <Link to="/settings/display" className={LINK}>
      {m['help.open_settings']()}
    </Link>
  )
  return [
    {
      id: 'songs',
      title: m['help.songs'](),
      hint: m['help.songs_hint'](),
      answers: [
        {
          id: 'what-to-add',
          q: m['help.q_what'](),
          a: m['help.a_what'](),
          also: m['help.also_what'](),
        },
        {
          id: 'best-recordings',
          q: m['help.q_best'](),
          a: m['help.a_best'](),
          also: m['help.also_best'](),
          more: tests,
        },
        {
          id: 'link-fails',
          q: m['help.q_link'](),
          a: m['help.a_link'](),
          also: m['help.also_link'](),
        },
        {
          id: 'upload-stops',
          q: m['help.q_upload'](),
          a: m['help.a_upload'](),
          also: m['help.also_upload'](),
        },
        {
          id: 'still-waiting',
          q: m['help.q_waiting'](),
          a: m['help.a_waiting'](),
          also: m['help.also_waiting'](),
        },
        {
          id: 'analysis-fails',
          q: m['help.q_failed'](),
          a: m['help.a_failed'](),
          also: m['help.also_failed'](),
        },
      ],
    },
    {
      id: 'sound',
      title: m['help.sound'](),
      hint: m['help.sound_hint'](),
      answers: [
        {
          id: 'no-sound',
          q: m['help.q_silent'](),
          a: m['help.a_silent'](),
          also: m['help.also_silent'](),
        },
        {
          id: 'sound-delay',
          q: m['help.q_late'](),
          a: m['help.a_late'](),
          also: m['help.also_late'](),
          more: display,
        },
        {
          id: 'sound-stops',
          q: m['help.q_stops'](),
          a: m['help.a_stops'](),
          also: m['help.also_stops'](),
        },
        {
          id: 'rough-track',
          q: m['help.q_rough'](),
          a: m['help.a_rough'](),
          also: m['help.also_rough'](),
        },
      ],
    },
    {
      id: 'practising',
      title: m['help.practice'](),
      hint: m['help.practice_hint'](),
      answers: [
        { id: 'loop', q: m['help.q_loop'](), a: m['help.a_loop'](), also: m['help.also_loop']() },
        {
          id: 'slow-down',
          q: m['help.q_slow'](),
          a: m['help.a_slow'](),
          also: m['help.also_slow'](),
        },
        {
          id: 'outlines',
          q: m['help.q_marks'](),
          a: m['help.a_marks'](),
          also: m['help.also_marks'](),
          more: tests,
        },
        {
          id: 'wrong-note',
          q: m['help.q_wrong'](),
          a: m['help.a_wrong'](),
          also: m['help.also_wrong'](),
        },
        {
          id: 'switch-instrument',
          q: m['how.q_switch'](),
          a: m['how.a_switch'](),
          also: m['help.also_switch'](),
        },
        {
          id: 'left-handed',
          q: m['instruments.q_left'](),
          a: m['instruments.a_left'](),
          also: m['help.also_left'](),
          more: display,
        },
        {
          id: 'print',
          q: m['how.q_print'](),
          a: m['how.a_print'](),
          also: m['help.also_print'](),
        },
      ],
    },
    {
      id: 'devices',
      title: m['help.devices'](),
      hint: m['help.devices_hint'](),
      answers: [
        {
          id: 'which-devices',
          q: m['help.q_devices'](),
          a: m['help.a_devices'](),
          also: m['help.also_devices'](),
        },
        {
          id: 'home-screen',
          q: m['help.q_home'](),
          a: m['help.a_home'](),
          also: m['help.also_home'](),
        },
        {
          id: 'offline',
          q: m['help.q_offline'](),
          a: m['help.a_offline'](),
          also: m['help.also_offline'](),
        },
        {
          id: 'note-size',
          q: m['help.q_size'](),
          a: m['help.a_size'](),
          also: m['help.also_size'](),
          more: display,
        },
      ],
    },
    {
      id: 'account',
      title: m['help.account'](),
      hint: m['help.account_hint'](),
      answers: [
        {
          id: 'need-an-account',
          q: m['home.q_account'](),
          a: m['home.a_account'](),
          also: m['help.also_account'](),
        },
        {
          id: 'password',
          q: m['help.q_forgot'](),
          a: m['help.a_forgot'](),
          also: m['help.also_forgot'](),
        },
        {
          id: 'charged',
          q: m['pricing.page_q_charge'](),
          a: m['pricing.page_a_charge'](),
          also: m['help.also_charge'](),
        },
        {
          id: 'run-out',
          q: m['pricing.page_q_out'](),
          a: m['pricing.page_a_out'](),
          also: m['help.also_out'](),
          more: (
            <Link to="/pricing" className={LINK}>
              {m['help.compare_plans']()}
            </Link>
          ),
        },
        {
          id: 'private',
          q: m['how.q_private'](),
          a: m['how.a_private'](),
          also: m['help.also_private'](),
          more: (
            <Link to="/legal/$page" params={{ page: 'privacy' }} className={LINK}>
              {m['help.read_privacy']()}
            </Link>
          ),
        },
        {
          id: 'your-data',
          q: m['help.q_data'](),
          a: m['help.a_data'](),
          also: m['help.also_data'](),
          more: signedIn && (
            <Link to="/settings/account" className={LINK}>
              {m['help.open_account']()}
            </Link>
          ),
        },
      ],
    },
  ]
}
