import { useState } from 'react'
import Navbar from '@/components/landingPage/Hero/Navbar'
import { motion, useReducedMotion } from 'framer-motion'
import Frost from '@/components/landingPage/Hero/Frost'
import Roles from '@/components/landingPage/Hero/Roles'

export default function Hero() {
  const reduce = useReducedMotion()
  const [guide, setGuide] = useState<string | null>(null)
  function word(text: string, delay: number) {
    return <span className="shrink-0 py-2 [clip-path:inset(0_-0.15em)] md:first:-translate-x-[0.07em]">
      <motion.span className="block" initial={reduce ? false : { y: '110%' }}
        animate={{ y: 0 }} transition={{ delay, duration: .9, ease: [.22,1,.36,1] }}>
        {text}
      </motion.span>
    </span>
  }

  return <section className="mx-auto flex min-h-svh max-w-[1650px] flex-col px-[5vw] py-4 md:py-9">
    <Navbar onSelect={setGuide} />
    <div className="flex flex-1 flex-col items-center justify-center py-4">
      <h1 aria-label="Share Warmth" className="flex flex-col items-center justify-center text-[16vw] leading-none font-hero tracking-[-.035em] md:flex-row md:text-[min(7.1vw,115px)]">
        {word('Share', .05)}
        <Frost />
        {word('Warmth', .18)}
      </h1>
      <p className="mt-5 max-w-[47ch] text-center text-base text-balance text-slate-600 md:text-lg">
        COLDFRONT matches donated blankets and jackets with nearby shelter requests. Volunteers make the trip from pickup to delivery.
      </p>
      <Roles guide={guide} setGuide={setGuide} />
    </div>
  </section>
}



