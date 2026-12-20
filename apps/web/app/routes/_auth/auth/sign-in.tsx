import { createFileRoute, redirect } from '@tanstack/react-router'
import { useEffect } from 'react'
import { z } from 'zod'
import { AuthScreen } from '@/features/auth/sign-in'
import { m } from '@/lib/i18n'
import { safeNext } from '@/lib/next-path'
import { getAuthOptions } from '@/server/auth-options'

export const Route = createFileRoute('/_auth/auth/sign-in')({
  // `error` is what a Google sign-in that did not finish comes back with (Better Auth).
  validateSearch: z.object({ next: z.string().optional(), error: z.string().optional() }),
  beforeLoad: ({ context, search }) => {
    if (context.me) throw redirect({ href: safeNext(search.next) })
  },
  loader: () => getAuthOptions(),
  head: () => ({ meta: [{ title: m['meta.page']({ page: m['auth.sign_in_title']() }) }] }),
  component: SignIn,
})

function SignIn() {
  const { next, error } = Route.useSearch()
  const { google } = Route.useLoaderData()
  const navigate = Route.useNavigate()
  // Said once: a reload or a shared link does not bring the failure back.
  useEffect(() => {
    if (error) void navigate({ search: { next }, replace: true })
  }, [error, next, navigate])
  return (
    <AuthScreen
      mode="sign-in"
      next={safeNext(next)}
      google={google}
      failure={error ? m['auth.google_failed']() : undefined}
    />
  )
}
