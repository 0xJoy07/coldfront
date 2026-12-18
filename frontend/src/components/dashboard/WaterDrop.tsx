import { useLayoutEffect, useRef } from 'react'

export default function WaterDrop({ path }: { path: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const drop = ref.current!
    const nav = drop.parentElement!
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]')!
    function place(animate: boolean) {
      const from = drop.getBoundingClientRect()
      drop.getAnimations().forEach(animation => animation.cancel())
      Object.assign(drop.style, {
        left: active.offsetLeft+'px', top: active.offsetTop+'px',
        width: active.offsetWidth+'px', height: active.offsetHeight+'px',
      })
      if (!animate || !from.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const to = drop.getBoundingClientRect()
      const x = from.left - to.left + (from.width - to.width)/2
      const y = from.top - to.top + (from.height - to.height)/2
      const distance = Math.hypot(x,y)
      if (distance < 1) return
      // Keep the drop continuous when a second click interrupts a glide.
      drop.animate([
        {transform: `translate(${x}px,${y}px) scale(${from.width/to.width},${from.height/to.height})`},
        {transform: `translate(${x*.52}px,${y*.52}px) scale(${x ? .68 : .54},${1+Math.min(1.45,Math.abs(y)/150)})`, borderRadius:'50%', offset:.48},
        {transform:'translate(0,0) scale(1.02,.91)',offset:.88},
        {transform:'none'},
      ], {duration:420+Math.min(distance,340)*.8,easing:'cubic-bezier(.55,0,.22,1)'})
    }
    place(true)
    const observer = new ResizeObserver(() => {
      if (drop.offsetLeft !== active.offsetLeft || drop.offsetTop !== active.offsetTop ||
          drop.offsetWidth !== active.offsetWidth || drop.offsetHeight !== active.offsetHeight) place(false)
    })
    observer.observe(nav)
    observer.observe(active)
    return () => observer.disconnect()
  }, [path])

  return <span ref={ref} aria-hidden className="pointer-events-none absolute rounded-2xl border border-white/25 bg-linear-to-br from-sky-100/30 to-sky-300/10 shadow-[inset_0_1px_3px_#ffffff40,0_3px_10px_#10223820]" />
}
