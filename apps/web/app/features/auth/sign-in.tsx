import { Link } from '@tanstack/react-router'
import { EyeIcon, EyeOffIcon } from 'lucide-react'
import type * as React from 'react'
import { useId, useRef, useState } from 'react'
import { z } from 'zod'
import { authClient, PASSWORD_MIN, USERNAME_MAX, USERNAME_MIN } from '@/lib/auth-client'
import { m } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { Button, buttonVariants } from '@/ui/button'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/ui/field'
import { Input } from '@/ui/input'
import { InlineError } from '@/ui/status-message'
import { ARROW_LINK, CARD, LinkArrow } from '../marketing/page-kit'
import { ExampleLink } from '../onboarding/example-link'

// Sign in and create an account (27 §3.4, 25 personal mode): a username and a password, nothing
// to confirm by email, so nothing can reset a password either. The same form serves the auth
// pages and "Save your progress?".

export type AuthMode = 'sign-in' | 'sign-up'

// Better Auth's username plugin: letters, digits, dots and underscores (apps/api/src/auth.ts).
const Username = z
  .string()
  .min(USERNAME_MIN)
  .max(USERNAME_MAX)
  .regex(/^[a-zA-Z0-9_.]+$/)

const PASSWORD_MAX = 128

/** Signs in, or creates the account and signs in; the problem's copy, if any. */
export async function authenticate(
  mode: AuthMode,
  username: string,
  password: string,
): Promise<string | undefined> {
  // Sign-up goes through $fetch: the server derives the account's email from the username.
  const { error } =
    mode === 'sign-in'
      ? await authClient.signIn.username({ username, password })
      : await authClient.$fetch('/sign-up/email', {
          method: 'POST',
          body: { username, password, name: '' },
        })
  if (!error) return undefined
  if (error.status === 429) return m['error.rate_limited']({ seconds: '60' })
  const { code } = error as { code?: unknown }
  if (code === 'INVALID_USERNAME_OR_PASSWORD') return m['auth.wrong_credentials']()
  if (code === 'USERNAME_IS_ALREADY_TAKEN') return m['auth.username_taken']()
  return m['system.error']()
}

// The fields are as tall as the button under them, so the card's controls share one height.
const FIELD = 'min-h-12'

interface Problems {
  username?: string | undefined
  password?: string | undefined
  /** The answer names both fields ("That username and password don't match"). */
  both?: boolean | undefined
}

function check(mode: AuthMode, username: string, password: string): Problems {
  if (mode === 'sign-in') {
    return {
      username: username ? undefined : m['auth.username_missing'](),
      password: password ? undefined : m['auth.password_missing'](),
    }
  }
  return {
    username: Username.safeParse(username).success ? undefined : m['auth.username_invalid'](),
    password: password.length >= PASSWORD_MIN ? undefined : m['auth.password_invalid'](),
  }
}

/** Which field a server answer belongs under (27 §3.4: errors under the field, with an icon). */
function problemsFor(problem: string): Problems | undefined {
  // Either could be wrong, so both fields are marked; the words sit under the last of them.
  if (problem === m['auth.wrong_credentials']()) return { password: problem, both: true }
  if (problem === m['auth.username_taken']()) return { username: problem }
  return undefined
}

/**
 * Username and password, then a full load of `next` signed in (every cached query starts over).
 * `idPrefix` keeps the ids unique when two forms could share a page. The fields are uncontrolled
 * and read on submit: text typed before hydration stays in the field and is what gets sent (a
 * controlled field would be reset to its empty state on the first render after hydration).
 * Submit is never disabled in advance; on submit focus moves to the first field with a problem
 * (s47 direction §6), and while the request runs the button keeps its label beside a spinner.
 * The password can be shown: a mistyped one cannot be reset.
 */
export function CredentialsForm({
  mode,
  next,
  idPrefix = 'auth',
}: {
  mode: AuthMode
  next: string
  idPrefix?: string
}) {
  const usernameField = useRef<HTMLInputElement>(null)
  const passwordField = useRef<HTMLInputElement>(null)
  const [problems, setProblems] = useState<Problems>({})
  const [failure, setFailure] = useState<string | undefined>()
  const [sending, setSending] = useState(false)
  const [shown, setShown] = useState(false)
  const errorId = useId()
  const usernameId = `${idPrefix}-username`
  const passwordId = `${idPrefix}-password`
  const usernameErrorId = `${errorId}-username`
  const passwordErrorId = `${errorId}-password`
  const usernameHintId = `${errorId}-username-hint`
  const passwordHintId = `${errorId}-password-hint`
  const signUp = mode === 'sign-up'
  const usernameInvalid = Boolean(problems.username || problems.both)

  const show = (found: Problems) => {
    setProblems(found)
    if (found.username || found.both) usernameField.current?.focus()
    else if (found.password) passwordField.current?.focus()
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    const name = usernameField.current?.value.trim() ?? ''
    const password = passwordField.current?.value ?? ''
    const found = check(mode, name, password)
    setFailure(undefined)
    show(found)
    if (found.username || found.password) return
    setSending(true)
    const problem = await authenticate(mode, name, password)
    if (problem) {
      setSending(false)
      const answer = problemsFor(problem)
      if (answer) show(answer)
      else setFailure(problem)
      return
    }
    window.location.assign(next)
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-label={signUp ? m['auth.sign_up_title']() : m['auth.sign_in_title']()}
      className="flex flex-col gap-4"
    >
      <Field data-invalid={usernameInvalid || undefined}>
        <FieldLabel htmlFor={usernameId}>{m['auth.username_label']()}</FieldLabel>
        <Input
          ref={usernameField}
          id={usernameId}
          className={FIELD}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={USERNAME_MAX}
          aria-invalid={usernameInvalid || undefined}
          aria-describedby={
            problems.username
              ? usernameErrorId
              : problems.both
                ? passwordErrorId
                : signUp
                  ? usernameHintId
                  : undefined
          }
          onChange={() => setProblems((p) => ({ ...p, username: undefined, both: undefined }))}
        />
        {signUp && !problems.username && (
          <FieldDescription id={usernameHintId}>{m['auth.username_hint']()}</FieldDescription>
        )}
        {problems.username && <FieldError id={usernameErrorId}>{problems.username}</FieldError>}
      </Field>
      <Field data-invalid={problems.password ? true : undefined}>
        <FieldLabel htmlFor={passwordId}>{m['auth.password_label']()}</FieldLabel>
        <div className="relative">
          <Input
            ref={passwordField}
            id={passwordId}
            className={cn(FIELD, 'pr-13')}
            type={shown ? 'text' : 'password'}
            autoComplete={signUp ? 'new-password' : 'current-password'}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={PASSWORD_MAX}
            aria-invalid={problems.password ? true : undefined}
            aria-describedby={
              problems.password ? passwordErrorId : signUp ? passwordHintId : undefined
            }
            onChange={() => setProblems((p) => ({ ...p, password: undefined, both: undefined }))}
          />
          <Button
            type="button"
            variant="quiet"
            size="icon-sm"
            aria-label={m['auth.show_password']()}
            aria-pressed={shown}
            onClick={() => setShown((now) => !now)}
            className="absolute top-1/2 right-0.5 -translate-y-1/2"
          >
            {shown ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
          </Button>
        </div>
        {signUp && !problems.password && (
          <FieldDescription id={passwordHintId}>{m['auth.password_hint']()}</FieldDescription>
        )}
        {problems.password && <FieldError id={passwordErrorId}>{problems.password}</FieldError>}
      </Field>
      {failure && <InlineError title={failure} />}
      <Button type="submit" variant="primary" size="lg" block loading={sending}>
        {signUp ? m['auth.submit_sign_up']() : m['auth.submit_sign_in']()}
      </Button>
    </form>
  )
}

// The terms keep the small print's colour; the underline marks them as links.
const SMALL_LINK = 'underline underline-offset-4 hover:text-foreground'

/** What continuing agrees to: under the form's button wherever an account can be made. */
export function SmallPrint({ className }: { className?: string }) {
  return (
    <p className={cn('text-center text-caption text-pretty text-muted-foreground', className)}>
      {m['auth.small_print']()}{' '}
      <Link to="/legal/$page" params={{ page: 'terms' }} className={SMALL_LINK}>
        {m['legal.terms_title']()}
      </Link>{' '}
      {m['auth.and']()}{' '}
      <Link to="/legal/$page" params={{ page: 'privacy' }} className={SMALL_LINK}>
        {m['legal.privacy_title']()}
      </Link>{' '}
      {m['auth.small_print_end']()}
    </p>
  )
}

/** The answer's own padding, so it stands a word's space after the question. */
export const OTHER_LINK = 'px-1'

/** The way to the other mode: the question, then `children`, the link or button that answers it. */
export function OtherMode({ mode, children }: { mode: AuthMode; children: React.ReactNode }) {
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-1 text-body-sm text-muted-foreground">
      {mode === 'sign-up' ? m['auth.have_account']() : m['auth.new_here']()}
      {children}
    </p>
  )
}

/**
 * The sign-in or sign-up page (27 §3.4; the pattern is claude.ai's sign-in page,
 * design_reference/claude-com/sign-in.md): a promise and its line, then one card that holds every
 * way in, in one order: Google when configured, the fields, the one filled control, what
 * continuing agrees to and, under a hairline, the way to the other mode. Under the card, the
 * example song for whoever wants no account yet. Nothing here moves on arrival: the form is
 * what the visitor came for. `failure` is what went wrong before this page loaded.
 */
export function AuthScreen({
  mode,
  next,
  google,
  failure,
}: {
  mode: AuthMode
  next: string
  google: boolean
  failure?: string | undefined
}) {
  const signUp = mode === 'sign-up'
  const [problem, setProblem] = useState(failure)
  const [leaving, setLeaving] = useState(false)

  const withGoogle = async () => {
    setProblem(undefined)
    setLeaving(true)
    // A sign-in that Google or the visitor ends comes back to this page, which says so.
    const { error } = await authClient.signIn.social({
      provider: 'google',
      callbackURL: next,
      errorCallbackURL: `/auth/${mode}?next=${encodeURIComponent(next)}`,
    })
    if (!error) return
    setLeaving(false)
    setProblem(m['auth.google_failed']())
  }

  return (
    <div
      className={cn(
        'my-auto flex flex-col items-center gap-7 py-6 sm:gap-8 sm:py-10',
        // Under 60rem of height (1440×900, 1024×768) the whole card, Google and the hints
        // included, stays on the first screen.
        '[@media(max-height:60rem)]:gap-4 [@media(max-height:60rem)]:py-2',
      )}
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-chapter text-balance">
          {signUp ? m['auth.sign_up_head']() : m['auth.sign_in_head']()}
        </h1>
        <p className="max-w-[36ch] text-deck text-balance text-muted-foreground">
          {signUp ? m['auth.sign_up_lead']() : m['auth.sign_in_lead']()}
          {signUp && (
            <>
              {' '}
              <span>{m['auth.no_email']()}</span>
            </>
          )}
        </p>
      </div>
      <div
        data-slot="auth-card"
        className={cn(
          CARD,
          'flex w-full max-w-md flex-col gap-4 p-5 sm:p-7 [@media(max-height:60rem)]:p-5',
        )}
      >
        {problem && <InlineError title={problem} className="py-0" />}
        {google && (
          <>
            <Button variant="outline" size="lg" block loading={leaving} onClick={withGoogle}>
              {m['auth.google']()}
            </Button>
            <p className="text-center text-label-sm text-muted-foreground">{m['auth.or']()}</p>
          </>
        )}
        <CredentialsForm mode={mode} next={next} />
        <SmallPrint />
        <div className="border-t border-border pt-2">
          <OtherMode mode={mode}>
            <Link
              to={signUp ? '/auth/sign-in' : '/auth/sign-up'}
              search={{ next }}
              className={cn(buttonVariants({ variant: 'link', size: 'sm' }), OTHER_LINK)}
            >
              {signUp ? m['auth.sign_in_title']() : m['auth.sign_up_title']()}
            </Link>
          </OtherMode>
        </div>
      </div>
      <p className="flex flex-wrap items-center justify-center gap-x-2 text-body-sm text-muted-foreground">
        {m['auth.example_lead']()}
        <ExampleLink className={cn(ARROW_LINK, 'text-foreground')}>
          {m['home.cta_example']()}
          <LinkArrow />
        </ExampleLink>
      </p>
    </div>
  )
}
