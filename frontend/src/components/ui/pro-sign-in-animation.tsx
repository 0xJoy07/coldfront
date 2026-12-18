import { motion, useReducedMotion, useSpring } from 'framer-motion'
import { useEffect } from 'react'

export default function SignInAnimation() {
  const reduce = useReducedMotion()
  const x = useSpring(0)
  const y = useSpring(0)
  useEffect(() => {
    if (reduce) return
    function move(event: PointerEvent) {
      x.set((.5 - event.clientX / innerWidth) * 32)
      y.set((.5 - event.clientY / innerHeight) * 24)
    }
    window.addEventListener('pointermove', move)
    return () => window.removeEventListener('pointermove', move)
  }, [reduce, x, y])

  return <motion.svg aria-hidden viewBox="-1000 -1000 2000 2000" style={{ x, y }}
    className="pointer-events-none absolute size-[max(120vw,1200px)] fill-none">
    <defs>
      <linearGradient id="ice" x2="1" y2="1">
        <stop stopColor="white" /><stop offset=".55" stopColor="#64b8ef" /><stop offset="1" stopColor="#637fd0" />
      </linearGradient>
    </defs>
    {[300,372,452,542,644,758,884,1000].map((r,i) =>
      <g key={r}>
        <circle r={r} stroke="#6888cd" strokeOpacity=".21" />
        <circle r={r} pathLength="100" strokeDasharray="14 86" stroke="url(#ice)" strokeWidth="3"
          className="origin-center motion-safe:animate-spin"
          style={{animationDuration: 38+i*10+'s', animationDirection:i%2?'reverse':'normal', animationDelay:-i*7+'s'}} />
      </g>
    )}
  </motion.svg>
}
