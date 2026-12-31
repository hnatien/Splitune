import { m } from '@/lib/i18n'

/** The keys Help prints, as they are pressed (keys.test.ts holds them to the app's own map, 12 §8). */
export const KEYS: { caps: () => string[]; press: string[]; does: () => string }[] = [
  { caps: () => [m['help.key_space']()], press: [' '], does: () => m['help.key_play']() },
  {
    caps: () => ['←', '→'],
    press: ['ArrowLeft', 'ArrowRight'],
    does: () => m['help.key_bars'](),
  },
  { caps: () => ['L'], press: ['l'], does: () => m['help.key_loop']() },
  {
    caps: () => ['1', '2', '4', '8'],
    press: ['1', '2', '4', '8'],
    does: () => m['help.key_length'](),
  },
  { caps: () => [',', '.'], press: [',', '.'], does: () => m['help.key_speed']() },
  { caps: () => ['C', 'N'], press: ['c', 'n'], does: () => m['help.key_pass']() },
  { caps: () => ['I'], press: ['i'], does: () => m['help.key_count']() },
  { caps: () => ['T'], press: ['t'], does: () => m['help.key_click']() },
  { caps: () => ['M'], press: ['m'], does: () => m['help.key_mute']() },
  { caps: () => ['V'], press: ['v'], does: () => m['help.key_view']() },
  { caps: () => ['B'], press: ['b'], does: () => m['help.key_part']() },
  { caps: () => ['?'], press: ['?'], does: () => m['help.key_all']() },
]
