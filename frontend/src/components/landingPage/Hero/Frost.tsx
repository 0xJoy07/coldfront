import { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import { MathUtils, Vector3 } from 'three'

function crystal() {
  const random = Math.random
  const angle = random() * 2 * Math.PI
  const z = random() * 2 - 1
  const radius = Math.sqrt(1 - z*z) * (1 - .45 * random() ** 6 + .04 * random())
  const x = radius * Math.cos(angle)
  const y = radius * Math.sin(angle)
  const heart = new Vector3(x, .88*y + .56*Math.abs(x)**.65 - .24, z*.5)
  const arm = Math.round(angle / (Math.PI/3)) * Math.PI/3
  const branch = random() < .55 ? 0 : random() * .27
  const along = branch ? (random() < .5 ? .4 : .68) + branch*.6 : random()
  const across = Math.sign(Math.sin(angle-arm))*branch + (random()-.5)*.09
  const flake = new Vector3(along*Math.cos(arm)-across*Math.sin(arm),
    along*Math.sin(arm)+across*Math.cos(arm), z*.08)
  return { heart, flake, phase: random()*6.28, size: .002 + random()**3*.008, dx: 0, dy: 0 }
}

export default function Frost() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()
  const clock = useRef(0)
  const cloud = useRef<ReturnType<typeof crystal>[] | null>(null)

  useEffect(() => {
    const el = canvas.current!
    const ctx = el.getContext('2d')
    if (!ctx) return
    const particles = cloud.current ??= Array.from({length: innerWidth < 768 ? 9500 : 19000}, crystal)
    const point = new Vector3()
    const axis = new Vector3(0,1,0)
    let last = performance.now()
    let frame = 0
    let visible = false
    let px = 0, py = 0, speed = 0
    function swipe(event: PointerEvent) {
      const rect = el.getBoundingClientRect()
      px = (event.clientX - rect.left - rect.width/2)/(rect.width*.405)
      py = -(event.clientY - rect.top - rect.height/2)/(rect.height*.405)
      speed = Math.min(1, Math.hypot(event.movementX, event.movementY)/9)
    }
    const draw = (now: number) => {
      const dt = Math.min(.05, Math.max(0,(now-last)/1000))
      last = now
      if (!reduce && visible) clock.current += dt
      const t = reduce ? 2 : clock.current
      const morph = MathUtils.smootherstep(t%11,4,6) - MathUtils.smootherstep(t%11,8,10)
      const scatter = 1 - MathUtils.smootherstep(t,0,1.3)
      const tilt = .36*Math.sin(t*.85)
      const heal = Math.exp(-dt*3)
      const w = el.width
      ctx.setTransform(1,0,0,1,0,0)
      ctx.clearRect(0,0,w,w)
      ctx.translate(w/2,w/2)
      ctx.scale(w*.405,-w*.405)
      ctx.rotate(.09 + .07*Math.sin(t) + morph*.4)
      for (const p of particles) {
        point.lerpVectors(p.heart,p.flake,morph).applyAxisAngle(axis,tilt)
        const phase = t+p.phase
        const drift = scatter*.95 + .012 + (p.phase > 6 ? .135 : 0)
        const x = point.x + drift*Math.sin(phase)
        const y = point.y + drift*Math.cos(phase*1.4)
        if (!reduce) {
          p.dx *= heal
          p.dy *= heal
          if (speed > .01) {
            const a = .09 + .07*Math.sin(t) + morph*.4
            const dx = x - px*Math.cos(a) - py*Math.sin(a)
            const dy = y + px*Math.sin(a) - py*Math.cos(a)
            const d = Math.hypot(dx,dy)
            if (d < .24) {
              const push = speed*(.24-d)/Math.max(.001,d)
              p.dx = dx*push
              p.dy = dy*push
            }
          }
        }
        const light = point.z + .32*y - .22*x + p.phase*.09
        const glint = Math.sin(phase*3) > .986 && p.size > .007
        ctx.fillStyle = glint ? '#ffffff' : light > .78 ? '#c3e5ff' :
          light > .5 ? '#83adfa' : light > .22 ? '#5479d8' : '#283f98'
        ctx.globalAlpha = .68 - scatter*.55
        const s = p.size
        ctx.fillRect(x+p.dx,y+p.dy,s,s)
        if (glint) {
          ctx.fillRect(x+p.dx-s*2,y+p.dy,s*5,s*.45)
          ctx.fillRect(x+p.dx,y+p.dy-s*2,s*.45,s*5)
        }
      }
      speed *= .56
      if (visible && !reduce) frame = requestAnimationFrame(draw)
    }
    function refresh() {
      cancelAnimationFrame(frame)
      const size = Math.round(el.clientWidth*Math.min(devicePixelRatio,2))
      el.width = el.height = size
      last = performance.now()
      draw(last)
    }
    const resize = new ResizeObserver(refresh)
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      refresh()
    })
    resize.observe(el)
    view.observe(el)
    el.addEventListener('pointermove', swipe)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      view.disconnect()
      el.removeEventListener('pointermove', swipe)
    }
  }, [reduce])

  return <canvas ref={canvas} aria-hidden className="art aspect-square shrink-0" />
}


