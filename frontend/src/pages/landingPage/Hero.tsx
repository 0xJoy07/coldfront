import { useState } from 'react'
import Navbar from '@/components/landingPage/Hero/Navbar'
import { motion, useReducedMotion } from 'framer-motion'
import Frost from '@/components/landingPage/Hero/Frost'
import Roles from '@/components/landingPage/Hero/Roles'
import { SnowKenBurns } from '@/components/ui/snow-effect-hero-section'
import img1 from '@/components/landingPage/Hero/images/image1.jpg'
import img2 from '@/components/landingPage/Hero/images/image2.jpg'
import img3 from '@/components/landingPage/Hero/images/image3.jpg'

const img4 = 'https://images.unsplash.com/photo-1517299321609-52687d1bc55a?w=1600&q=80'

const HERO_IMAGES = [img4, img1, img2, img3]

export default function Hero() {
  const reduce = useReducedMotion()
  const [guide, setGuide] = useState<string | null>(null)

  function word(text: string, delay: number) {
    return (
      <span className="shrink-0 py-2 [clip-path:inset(0_-0.15em)] md:first:-translate-x-[0.07em]">
        <motion.span
          className="block"
          initial={reduce ? false : { y: '110%' }}
          animate={{ y: 0 }}
          transition={{ delay, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        >
          {text}
        </motion.span>
      </span>
    )
  }

  return (
    <SnowKenBurns
      images={HERO_IMAGES}
      interval={8000}
      fadeDuration={1800}
      zoom={1.15}
      snowCount={320}
      snowSpeed={0.55}
      wind={0.3}
      parallax={true}
      overlayOpacity={0.52}
      className="min-h-svh w-full"
    >
      {/* All existing hero content sits above the backdrop via relative stacking */}
      <div className="relative z-10 mx-auto flex min-h-svh max-w-[1650px] flex-col px-[5vw] py-4 md:py-9">
        <Navbar onSelect={setGuide} />
        <div className="flex flex-1 flex-col items-center justify-center py-4">
          <h1
            aria-label="Share Warmth"
            className="flex flex-col items-center justify-center text-[16vw] leading-none font-hero tracking-[-.035em] text-white md:flex-row md:text-[min(7.1vw,115px)]"
          >
            {word('Share', 0.05)}
            <Frost />
            {word('Warmth', 0.18)}
          </h1>
          <p className="mt-5 max-w-[47ch] text-center text-base text-balance text-white/70 md:text-lg">
            COLDFRONT matches donated blankets and jackets with nearby shelter
            requests. Volunteers make the trip from pickup to delivery.
          </p>
          <Roles guide={guide} setGuide={setGuide} />
        </div>
      </div>
    </SnowKenBurns>
  )
}
