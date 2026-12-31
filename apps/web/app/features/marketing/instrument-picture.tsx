import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import type { Part } from './benchmarks-data'

/**
 * An instrument on its plate (26 §4.8): a render of our own model from scripts/art, whole or from up
 * close, that fills its box from the top. Its ground is transparent, so the plate is the theme's.
 */
export function InstrumentPicture({
  part,
  close = false,
  sizes,
  lazy = false,
  className,
  style,
}: {
  part: Part
  close?: boolean
  sizes: string
  lazy?: boolean
  className?: string
  style?: CSSProperties
}) {
  const file = (width: number) => `/art/instruments/${part}${close ? '-close' : ''}-${width}.webp`
  return (
    <img
      alt=""
      src={file(800)}
      srcSet={[480, 800, 1200].map((width) => `${file(width)} ${width}w`).join(', ')}
      sizes={sizes}
      width={1200}
      height={close ? 1500 : 2100}
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      className={cn('absolute inset-0 size-full object-cover object-top', className)}
      style={style}
    />
  )
}
