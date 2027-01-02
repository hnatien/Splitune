import { createFileRoute } from '@tanstack/react-router'
import { AboutSettings } from '@/features/settings/about-settings'

// About (27 §3.9): the version, the models by what they do, the fonts, the policies.
export const Route = createFileRoute('/_app/_home/settings/about')({ component: AboutSettings })
