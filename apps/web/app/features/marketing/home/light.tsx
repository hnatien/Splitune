import { PauseIcon, PlayIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { m } from '@/lib/i18n'
import { Button } from '@/ui/button'
import { Strings } from '../site'
import { LIGHT_FRAGMENT, LIGHT_VERTEX } from './light-shader'
import { useStill } from './use-still'

// The light on Home's close (27 §3.1, 26 §10). Decoration: it is drawn only near the screen, has a
// pause of its own, holds one frame under reduced motion, and without WebGL is the house drawing.

/** The most pixels drawn in a frame: a full-width strip at twice the density, no more. */
const MOST_PIXELS = 2_600_000

type Draw = (seconds: number) => void

/** Compiles the light into the canvas; undefined where the browser can't. */
function light(canvas: HTMLCanvasElement): Draw | undefined {
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  })
  const program = gl?.createProgram()
  if (!gl || !program) return
  for (const [type, source] of [
    [gl.VERTEX_SHADER, LIGHT_VERTEX],
    [gl.FRAGMENT_SHADER, LIGHT_FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  // biome-ignore lint/correctness/useHookAtTopLevel: WebGL's own call, not a React hook
  gl.useProgram(program)
  // One triangle that covers the canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const corner = gl.getAttribLocation(program, 'corner')
  gl.enableVertexAttribArray(corner)
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)
  const size = gl.getUniformLocation(program, 'size')
  const time = gl.getUniformLocation(program, 'time')
  return (seconds) => {
    const { clientWidth, clientHeight } = canvas
    const density = Math.min(
      window.devicePixelRatio,
      2,
      Math.sqrt(MOST_PIXELS / Math.max(1, clientWidth * clientHeight)),
    )
    const width = Math.round(clientWidth * density)
    const height = Math.round(clientHeight * density)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      gl.viewport(0, 0, width, height)
    }
    gl.uniform2f(size, width, height)
    gl.uniform1f(time, seconds)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
}

export function Light({ held = false }: { held?: boolean }) {
  const still = useStill() || held
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<Draw | undefined>(undefined)
  const time = useRef(0)
  const [playing, setPlaying] = useState(false)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (still) time.current = 0
    setPlaying(!still)
  }, [still])

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let near = false
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      // A tab that slept wakes where it was, not where it would have been.
      if (last) time.current += Math.min(0.1, (now - last) / 1000)
      last = now
      draw.current?.(time.current)
      frame = requestAnimationFrame(tick)
    }
    const run = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (!near) return
      draw.current ??= light(element)
      if (!draw.current) setMissing(true)
      else if (playing) frame = requestAnimationFrame(tick)
      else draw.current(time.current)
    }
    // Compiled only as the visitor gets near, so the page's first seconds don't pay for it.
    const observer = new IntersectionObserver(
      ([entry]) => {
        near = entry?.isIntersecting ?? false
        run()
      },
      { rootMargin: '300px 0px' },
    )
    observer.observe(element)
    const resize = new ResizeObserver(() => {
      if (near && !playing) draw.current?.(time.current)
    })
    resize.observe(element)
    // A phone can take the GPU away from a page in the background, and give it back.
    const lost = (event: Event) => {
      event.preventDefault()
      cancelAnimationFrame(frame)
      draw.current = undefined
    }
    element.addEventListener('webglcontextlost', lost)
    element.addEventListener('webglcontextrestored', run)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      resize.disconnect()
      element.removeEventListener('webglcontextlost', lost)
      element.removeEventListener('webglcontextrestored', run)
    }
  }, [playing])

  if (missing) return <Strings coloured phase={1.2} className="my-10 h-44 sm:h-72" />
  return (
    <div className="relative h-72 sm:h-96 lg:h-112" data-slot="light">
      <canvas ref={canvas} aria-hidden className="block size-full" />
      <Button
        variant="quiet"
        size="icon"
        aria-label={playing ? m['home.light_pause']() : m['home.light_play']()}
        onClick={() => setPlaying(!playing)}
        className="absolute right-3 bottom-0 bg-stage text-foreground sm:right-6 xl:right-14"
      >
        {playing ? <PauseIcon aria-hidden /> : <PlayIcon aria-hidden />}
      </Button>
    </div>
  )
}
