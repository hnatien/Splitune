/** Whether a page is the section's own or one under it. */
export const isCurrent = (pathname: string, section: string) =>
  pathname === section || pathname.startsWith(`${section}/`)
