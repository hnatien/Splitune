import { cn } from '@/lib/utils'

/** "Tien Hoang" → "TH", "Ana" → "A". */
function initials(name: string): string {
  const words = name
    .trim()
    .split(/[\s@._-]+/)
    .filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[1]] : [words[0]]
  return letters
    .map((word) => (word ? Array.from(word)[0] : ''))
    .join('')
    .toLocaleUpperCase()
}

/** The initials in a hairline circle: a picture of the account, painted from an attribute. */
export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    // The initials are a picture of the account, not its label (WCAG 2.5.3): painted from an
    // attribute so the trigger's only text is its name.
    <span
      aria-hidden
      data-initials={initials(name)}
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full text-label-sm text-foreground inset-ring inset-ring-border-strong before:content-[attr(data-initials)]',
        className,
      )}
    />
  )
}
