import { useCurrentSection } from './use-current-section'

/** A long page's sections by name, beside them from 1024 px, with the one being read marked. */
export function Rail({
  label,
  sections,
}: {
  label: string
  sections: { id: string; title: string }[]
}) {
  const current = useCurrentSection(sections.map((section) => section.id))
  return (
    <nav aria-label={label} data-slot="rail" className="sticky top-28">
      <ol className="flex flex-col border-l border-border">
        {sections.map(({ id, title }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={current === id ? 'location' : undefined}
              className="-ml-px flex min-h-11 items-center rounded-media border-l-2 border-transparent pl-6 text-label text-muted-foreground transition-colors duration-(--duration-fast) hover:text-foreground aria-[current]:border-selected aria-[current]:text-foreground"
            >
              {title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
