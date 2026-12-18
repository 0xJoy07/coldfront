import { lazy, Suspense, useRef } from 'react'
import { useInView, useScroll } from 'framer-motion'
import { Check } from 'lucide-react'

const BlanketStack = lazy(() => import('@/components/landingPage/Blankets/BlanketStack'))

const journey = [
  ['Collection points', 'Bundle the warmth', 'A collection point counts donated blankets and jackets, groups them into bundles and gives each bundle a unique ID.',
    'List the item type, quantity and pickup location.', 'Check the bundle ID with the volunteer at pickup.'],
  ['Shelters', 'Find the right home', 'Shelters publish what they need and where to bring it. A priority level helps volunteers decide which trip to make first.',
    'Request blankets and jackets separately so counts stay clear.', 'Update the quantity as needs change, even when a delivery is underway.'],
  ['Volunteers', 'Make the delivery', 'Choose a nearby bundle that fits a shelter request. Claiming it reserves the pickup so another volunteer won’t make the same trip.',
    'Confirm pickup once you have the bundle in hand.', 'Confirm delivery after handing it to the shelter team.'],
]

export default function Blankets() {
  const section = useRef<HTMLElement>(null)
  const visible = useInView(section, { once: true, margin: '400px' })
  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] })
  return <section ref={section} aria-label="From shelf to shelter" className="mx-auto grid max-w-[1550px] px-[6vw] md:grid-cols-[56%_1fr] md:gap-[5vw]">
    <div className="sticky top-0 z-10 grid h-[42svh] place-items-center self-start max-md:bg-linear-to-b max-md:from-[#eef4ff] max-md:via-[#eef4ff] max-md:to-transparent md:h-svh">
      <div className="relative aspect-4/3 w-full max-w-[54svh] md:max-w-[112svh]">
        <div className="absolute inset-[12%] rounded-full bg-white/70 blur-3xl" />
        {visible && <Suspense><BlanketStack progress={scrollYProgress} /></Suspense>}
      </div>
    </div>
    <div>
      {journey.map(([role, title, copy, ...steps], i) =>
        <article key={role} id={role.toLowerCase().replace(' ', '-')} className="flex min-h-[58svh] scroll-mt-[42svh] flex-col justify-center py-12 md:min-h-svh md:scroll-mt-0">
          <p className="flex items-center gap-4 text-xs font-semibold uppercase tracking-[.2em] text-blue-900">
            0{i+1} <span className="h-px w-12 bg-blue-900/40" /> {role}
          </p>
          <h2 className="my-6 font-hero text-5xl leading-tight text-balance lg:text-7xl">{title}</h2>
          <p className="max-w-md text-lg leading-relaxed text-slate-700">{copy}</p>
          <ul className="mt-6 max-w-md space-y-3 border-t border-blue-900/15 pt-5">
            {steps.map(step => <li key={step} className="flex gap-3">
              <Check aria-hidden size={18} className="mt-1 shrink-0 text-blue-800" />{step}
            </li>)}
          </ul>
        </article>)}
    </div>
  </section>
}
