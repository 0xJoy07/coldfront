import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'

export default function Snow() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const still = useReducedMotion()
  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx) return
    const banks = Array.from(document.querySelectorAll('main > section, main article:not(:last-child), footer, [data-snow]'),
      node => ({ node, depth: [] as number[], radius: 0 }))
    let width = 0, height = 0, frame = 0, last = performance.now()
    const flakes = Array.from({ length: Math.min(160, Math.ceil(innerWidth / 8)) }, () => ({
      x: Math.random()*innerWidth, y: Math.random()*innerHeight, r: .8 + Math.random()*2.1,
      phase: Math.random()*6.28,
    }))
    function resize() {
      width = innerWidth
      height = innerHeight
      const scale = Math.min(devicePixelRatio, 2)
      el.width = width*scale
      el.height = height*scale
      ctx!.setTransform(scale,0,0,scale,0,0)
      for (const bank of banks) {
        const {depth,node} = bank
        bank.radius = parseFloat(getComputedStyle(node).borderBottomLeftRadius) || 0
        for (let i = depth.length; i <= width/5+2; i++) depth.push(5 + Math.random()*3)
      }
    }
    resize()
    let pointerX = -100, pointerY = -100
    function brush(e: PointerEvent) {
      pointerX = e.clientX
      pointerY = e.clientY
    }
    function leave() { pointerX = -100 }
    const draw = (now: number) => {
      const dt = Math.min(.06,(now-last)/1000)
      last = now
      ctx.clearRect(0,0,width,height)
      ctx.fillStyle = '#ffffffed'
      ctx.strokeStyle = '#87b1dd88'
      for (const {node,depth,radius} of banks) {
        const rect = node.getBoundingClientRect()
        const y = rect.bottom
        if (y < 0 || y > height+24) continue
        ctx.save()
        ctx.beginPath()
        ctx.roundRect(rect.left,rect.top,rect.width,rect.height,radius)
        ctx.clip()
        ctx.beginPath()
        ctx.moveTo(rect.left,y)
        for (let i=0; i<=Math.ceil(rect.width/5); i++) {
          const x = Math.min(rect.right,rect.left+i*5)
          const cap = 12+4*Math.sin(i*.15)+2*Math.sin(i*.39)
          if (Math.abs(pointerY-y)<38 && Math.abs(x-pointerX)<46) {
            depth[i] = Math.min(depth[i], Math.max(0,Math.abs(x-pointerX)-32))
          } else if (!still) depth[i] = Math.min(cap,depth[i]+dt*.65)
          ctx.lineTo(x,y-depth[i])
        }
        ctx.stroke()
        ctx.lineTo(rect.right,y)
        ctx.lineTo(rect.left,y)
        ctx.fill()
        ctx.restore()
      }
      if (still) return
      ctx.beginPath()
      for (const f of flakes) {
        f.y += dt*(17+f.r*15)
        f.x += dt*16*Math.sin(now*.001+f.phase)
        if (f.y>height+5 || Math.hypot(f.x-pointerX,f.y-pointerY)<38) {
          f.y = -5
          f.x = Math.random()*width
        }
        ctx.moveTo(f.x+f.r,f.y)
        ctx.arc(f.x,f.y,f.r,0,Math.PI*2)
      }
      ctx.stroke()
      ctx.fill()
      frame = requestAnimationFrame(draw)
    }
    const refresh = () => { if (still) draw(performance.now()) }
    const onResize = () => { resize(); refresh() }
    draw(last)
    window.addEventListener('resize',onResize)
    window.addEventListener('scroll',refresh)
    document.addEventListener('pointermove',brush)
    document.addEventListener('pointerleave',leave)
    document.addEventListener('pointermove',refresh)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize',onResize)
      window.removeEventListener('scroll',refresh)
      document.removeEventListener('pointermove',brush)
      document.removeEventListener('pointerleave',leave)
      document.removeEventListener('pointermove',refresh)
    }
  }, [still])
  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-30 h-full w-full" />
}
