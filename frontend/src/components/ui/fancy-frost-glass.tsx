// FrostGlass adapted from fancy-ui-react 0.8.0, MIT © 2025 RamaHerbin.
import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'

export function FrostGlass({ coverage = .22 }: { coverage?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const blur = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()

  useEffect(() => {
    const el = canvas.current!
    const root = el.parentElement!
    let disposed = false
    let engine: import('./frost/frost-glass-core').FrostGlassEngine | null = null
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      import('./frost/frost-glass-core').then(({ createFrostGlass }) => {
        if (disposed) return
        engine = createFrostGlass({ canvas: el, root, blurLayer: blur.current }, {
          coverage, growth: 1.8, refreeze: 4, sparkle: 0,
          reducedMotion: !!reduced, releaseContext: false,
        })
        if (engine) el.dataset.ready = ''
      })
    })
    observer.observe(root)
    return () => {
      disposed = true
      observer.disconnect()
      engine?.destroy()
      delete el.dataset.ready
    }
  }, [coverage, reduced])

  return <>
    <div ref={blur} className="ice-blur" aria-hidden />
    <canvas ref={canvas} aria-hidden className="ice-crystals" />
  </>
}

export default FrostGlass
